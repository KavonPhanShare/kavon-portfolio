import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from collections import defaultdict, deque
from typing import Deque, Dict, Optional

from fastapi import Depends, Header, HTTPException, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

logger = logging.getLogger("kavon_auth")

# --- JWT & SESSION CONFIGURATION ---
# Never hardcode a fallback secret in source code.
def _load_jwt_secret() -> str:
    env_secret = os.environ.get("JWT_SECRET", "").strip()
    if env_secret and len(env_secret) >= 32:
        return env_secret
    logger.warning(
        "JWT_SECRET environment variable is missing or shorter than 32 chars. "
        "Generating an ephemeral instance-isolated secret! Set JWT_SECRET in .env."
    )
    return secrets.token_hex(32)


JWT_SECRET = _load_jwt_secret()
JWT_ALGORITHM = "HS256"
JWT_EXPIRATION_SECONDS = 60 * 60 * 24  # 24 hours

HTTPS_SESSION_COOKIE = "__Host-kavon_session"
HTTP_SESSION_COOKIE = "kavon_session"
HTTPS_CSRF_COOKIE = "__Host-kavon_csrf"
HTTP_CSRF_COOKIE = "kavon_csrf"

security_bearer = HTTPBearer(auto_error=False)

# In-memory revoked token JTIs (maps jti -> exp timestamp for pruning)
_revoked_jtis: Dict[str, float] = {}

# In-memory sliding-window rate limiters (IP -> deque of timestamps)
_login_attempts: Dict[str, Deque[float]] = defaultdict(deque)
_write_attempts: Dict[str, Deque[float]] = defaultdict(deque)

LOGIN_RATE_LIMIT_MAX = 5
LOGIN_RATE_LIMIT_WINDOW = 60  # seconds
API_WRITE_RATE_LIMIT_MAX = 60
API_WRITE_RATE_LIMIT_WINDOW = 60  # seconds


# --- PASSWORD HASHING (MEMORY-HARD SCRYPT WITH UNIQUE SALT) ---
def hash_password(password: str) -> str:
    """Hash a password with scrypt and a unique 16-byte random salt."""
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt,
        n=16384,
        r=8,
        p=1,
        dklen=32,
    )
    return f"scrypt${salt.hex()}${dk.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    """Verify a password against a scrypt hash using constant-time comparison."""
    if not stored_hash or not plain_password:
        return False
    if stored_hash.startswith("scrypt$"):
        parts = stored_hash.split("$")
        if len(parts) != 3:
            return False
        _, salt_hex, expected_hex = parts
        try:
            salt = bytes.fromhex(salt_hex)
            expected = bytes.fromhex(expected_hex)
        except ValueError:
            return False
        dk = hashlib.scrypt(
            plain_password.encode("utf-8"),
            salt=salt,
            n=16384,
            r=8,
            p=1,
            dklen=32,
        )
        return hmac.compare_digest(dk, expected)
    return False


# --- BASE64URL & JWT HELPERS ---
def _base64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode("utf-8").rstrip("=")


def _base64url_decode(data: str) -> bytes:
    padding = "=" * (4 - (len(data) % 4)) if len(data) % 4 != 0 else ""
    return base64.urlsafe_b64decode(data + padding)


def _prune_revoked_jtis() -> None:
    now = time.time()
    expired = [jti for jti, exp in _revoked_jtis.items() if exp < now]
    for jti in expired:
        _revoked_jtis.pop(jti, None)


def revoke_jwt_payload(payload: dict) -> None:
    """Revoke a JWT by its jti until its natural expiration."""
    jti = payload.get("jti")
    exp = payload.get("exp")
    if jti and isinstance(exp, (int, float)):
        _prune_revoked_jtis()
        _revoked_jtis[str(jti)] = float(exp)


def create_jwt_token(payload: dict) -> str:
    header = {"alg": JWT_ALGORITHM, "typ": "JWT"}
    header_b64 = _base64url_encode(
        json.dumps(header, separators=(",", ":")).encode("utf-8")
    )

    now = int(time.time())
    payload_copy = dict(payload)
    payload_copy.setdefault("iat", now)
    payload_copy.setdefault("exp", now + JWT_EXPIRATION_SECONDS)
    payload_copy.setdefault("jti", secrets.token_hex(16))

    payload_b64 = _base64url_encode(
        json.dumps(payload_copy, separators=(",", ":")).encode("utf-8")
    )
    signature = hmac.new(
        JWT_SECRET.encode("utf-8"),
        f"{header_b64}.{payload_b64}".encode("utf-8"),
        hashlib.sha256,
    ).digest()
    sig_b64 = _base64url_encode(signature)
    return f"{header_b64}.{payload_b64}.{sig_b64}"


def verify_jwt_token(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 3:
        raise ValueError("Invalid JWT token format.")
    header_b64, payload_b64, sig_b64 = parts

    # Explicitly reject any algorithm other than hardcoded HS256 (blocks 'none' attacks)
    try:
        header = json.loads(_base64url_decode(header_b64).decode("utf-8"))
    except Exception:
        raise ValueError("Invalid JWT header.")
    if not isinstance(header, dict) or header.get("alg") != JWT_ALGORITHM:
        raise ValueError("Unsupported JWT algorithm.")

    expected_sig = _base64url_encode(
        hmac.new(
            JWT_SECRET.encode("utf-8"),
            f"{header_b64}.{payload_b64}".encode("utf-8"),
            hashlib.sha256,
        ).digest()
    )
    if not hmac.compare_digest(sig_b64, expected_sig):
        raise ValueError("Invalid JWT signature.")

    try:
        payload = json.loads(_base64url_decode(payload_b64).decode("utf-8"))
    except Exception:
        raise ValueError("Invalid JWT payload.")

    if not isinstance(payload, dict):
        raise ValueError("Invalid JWT payload.")

    exp = payload.get("exp")
    if not isinstance(exp, (int, float)) or exp < time.time():
        raise ValueError("JWT token has expired.")

    jti = payload.get("jti")
    if jti and str(jti) in _revoked_jtis:
        raise ValueError("JWT token has been revoked.")

    return payload


# --- COOKIE & CLIENT IP HELPERS ---
def is_https_request(request: Request) -> bool:
    forwarded_proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    if forwarded_proto == "https":
        return True
    if request.headers.get("cf-visitor"):
        try:
            visitor = json.loads(request.headers["cf-visitor"])
            if visitor.get("scheme") == "https":
                return True
        except Exception:
            pass
    return request.url.scheme == "https"


def set_auth_cookies(response: Response, request: Request, jwt_token: str) -> str:
    """Set hardened HttpOnly session cookie and Double-Submit CSRF cookie."""
    secure = is_https_request(request)
    session_name = HTTPS_SESSION_COOKIE if secure else HTTP_SESSION_COOKIE
    csrf_name = HTTPS_CSRF_COOKIE if secure else HTTP_CSRF_COOKIE
    csrf_token = secrets.token_hex(32)

    response.set_cookie(
        key=session_name,
        value=jwt_token,
        max_age=JWT_EXPIRATION_SECONDS,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        key=csrf_name,
        value=csrf_token,
        max_age=JWT_EXPIRATION_SECONDS,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
    )
    return csrf_token


def clear_auth_cookies(response: Response, request: Request) -> None:
    secure = is_https_request(request)
    for cookie_name in (HTTPS_SESSION_COOKIE, HTTP_SESSION_COOKIE, HTTPS_CSRF_COOKIE, HTTP_CSRF_COOKIE):
        is_host = cookie_name.startswith("__Host-")
        response.delete_cookie(
            key=cookie_name,
            path="/",
            secure=True if is_host else secure,
            samesite="lax",
        )


def get_client_ip(request: Request) -> str:
    cf_ip = request.headers.get("cf-connecting-ip")
    if cf_ip:
        return cf_ip.strip()
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def _check_sliding_window(bucket: Dict[str, Deque[float]], key: str, limit: int, window: int) -> Optional[int]:
    now = time.time()
    q = bucket[key]
    cutoff = now - window
    while q and q[0] < cutoff:
        q.popleft()
    if len(q) >= limit:
        retry_after = max(1, int(window - (now - q[0])))
        return retry_after
    q.append(now)
    return None


def enforce_login_rate_limit(request: Request) -> None:
    ip = get_client_ip(request)
    retry_after = _check_sliding_window(
        _login_attempts, ip, LOGIN_RATE_LIMIT_MAX, LOGIN_RATE_LIMIT_WINDOW
    )
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="Too many login attempts. Please try again shortly.",
            headers={"Retry-After": str(retry_after)},
        )


def check_write_rate_limit(request: Request) -> Optional[int]:
    ip = get_client_ip(request)
    return _check_sliding_window(
        _write_attempts, ip, API_WRITE_RATE_LIMIT_MAX, API_WRITE_RATE_LIMIT_WINDOW
    )


# --- FASTAPI AUTH DEPENDENCY ---
def verify_auth_token(
    request: Request,
    authorization: Optional[str] = Header(None),
    x_auth_token: Optional[str] = Header(None),
    bearer_creds: Optional[HTTPAuthorizationCredentials] = Depends(security_bearer),
) -> dict:
    """
    Authenticate requests via either:
      1. Authorization: Bearer <jwt> (or X-Auth-Token) for programmatic/API clients, OR
      2. Hardened HttpOnly session cookie (__Host-kavon_session / kavon_session)
         with mandatory Double-Submit CSRF verification on mutating methods.
    """
    raw_token: Optional[str] = None
    used_cookie = False

    if bearer_creds and bearer_creds.credentials:
        raw_token = bearer_creds.credentials
    elif authorization:
        if authorization.lower().startswith("bearer "):
            raw_token = authorization.split(" ", 1)[1].strip()
        else:
            raw_token = authorization.strip()
    elif x_auth_token:
        raw_token = x_auth_token.strip()
    else:
        cookie_token = request.cookies.get(HTTPS_SESSION_COOKIE) or request.cookies.get(HTTP_SESSION_COOKIE)
        if cookie_token:
            raw_token = cookie_token.strip()
            used_cookie = True

    if not raw_token:
        raise HTTPException(
            status_code=401,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = verify_jwt_token(raw_token)
    except Exception:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired authentication token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Enforce Double-Submit CSRF protection for cookie-authenticated state-changing requests
    if used_cookie and request.method.upper() in ("POST", "PUT", "DELETE", "PATCH"):
        csrf_cookie = request.cookies.get(HTTPS_CSRF_COOKIE) or request.cookies.get(HTTP_CSRF_COOKIE) or ""
        csrf_header = (request.headers.get("x-csrf-token") or "").strip()
        if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_cookie, csrf_header):
            raise HTTPException(
                status_code=403,
                detail="CSRF validation failed.",
            )

    return payload
