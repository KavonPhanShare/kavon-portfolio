import base64
import hashlib
import hmac
import logging
import os
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Deque, Dict, List, Optional
from urllib.parse import urlparse

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from auth import (
    JWT_SECRET,
    create_jwt_token,
    get_client_ip,
    is_https_request,
    revoke_jwt_payload,
    verify_auth_token,
    verify_jwt_token,
)

logger = logging.getLogger("kavon_vault")

DB_FILE = os.path.join(os.path.dirname(__file__), "projects.db")

VAULT_HTTPS_SESSION_COOKIE = "__Host-kavon_vault_session"
VAULT_HTTP_SESSION_COOKIE = "kavon_vault_session"
VAULT_HTTPS_CSRF_COOKIE = "__Host-kavon_vault_csrf"
VAULT_HTTP_CSRF_COOKIE = "kavon_vault_csrf"

# Crockford-style unambiguous alphabet (32 chars => 5 bits/char, 16 chars => 80 bits entropy)
PASSCODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
MEMBER_ACTIVE_WINDOW_SECONDS = 45

ALLOWED_CATEGORIES = (
    "Email & Workspace",
    "Cloud & Hosting",
    "Database",
    "Social & Marketing",
    "Finance & Billing",
    "API & Keys",
    "Other",
)

# Strict brute-force rate limiting for vault unlock attempts
_join_attempts: Dict[str, Deque[float]] = defaultdict(deque)
JOIN_RATE_LIMIT_MAX = 5
JOIN_RATE_LIMIT_WINDOW = 60

# Hourly passcode rotation state & active presence in RAM
_rotation_epoch: int = 0
_manual_salt: str = ""
_active_members: Dict[str, dict] = {}

router = APIRouter(prefix="/api/vault", tags=["Team Password Vault"])


# --- AES-256-GCM ENCRYPTION AT REST ---
def _load_vault_aes_key() -> bytes:
    env_hex = os.environ.get("VAULT_ENCRYPTION_KEY", "").strip()
    if env_hex:
        try:
            raw = bytes.fromhex(env_hex)
            if len(raw) == 32:
                return raw
        except ValueError:
            pass
    logger.warning(
        "VAULT_ENCRYPTION_KEY missing or invalid (expected 64 hex chars). "
        "Deriving key from JWT_SECRET — set VAULT_ENCRYPTION_KEY in .env for dedicated key separation."
    )
    return hashlib.sha256(f"kavon_vault_aes256:{JWT_SECRET}".encode("utf-8")).digest()


_AESGCM = AESGCM(_load_vault_aes_key())


def encrypt_field(plaintext: str) -> str:
    """Encrypt a UTF-8 string using AES-256-GCM with a unique 96-bit random nonce."""
    if not plaintext:
        return ""
    nonce = secrets.token_bytes(12)
    ct = _AESGCM.encrypt(nonce, plaintext.encode("utf-8"), None)
    return "v1$" + base64.b64encode(nonce).decode("ascii") + "$" + base64.b64encode(ct).decode("ascii")


def decrypt_field(ciphertext: str) -> str:
    """Decrypt an AES-256-GCM v1 ciphertext back to UTF-8 plaintext."""
    if not ciphertext:
        return ""
    if not ciphertext.startswith("v1$"):
        return ""
    parts = ciphertext.split("$", 2)
    if len(parts) != 3:
        return ""
    try:
        nonce = base64.b64decode(parts[1])
        ct = base64.b64decode(parts[2])
        return _AESGCM.decrypt(nonce, ct, None).decode("utf-8")
    except Exception:
        logger.error("Failed to decrypt vault field — check VAULT_ENCRYPTION_KEY consistency.")
        return ""


def _get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn


def _init_vault_db() -> None:
    conn = _get_db()
    conn.execute("""
        CREATE TABLE IF NOT EXISTS vault_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'Other',
            account_enc TEXT NOT NULL DEFAULT '',
            password_enc TEXT NOT NULL DEFAULT '',
            url TEXT NOT NULL DEFAULT '',
            notes_enc TEXT NOT NULL DEFAULT '',
            created_by TEXT NOT NULL DEFAULT '',
            updated_by TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
    """)
    conn.commit()
    conn.close()


_init_vault_db()


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _current_hour_bucket() -> int:
    return int(time.time() // 3600)


def _seconds_until_next_hour() -> int:
    now = time.time()
    next_hour = (int(now // 3600) + 1) * 3600
    return max(1, int(next_hour - now))


def _next_hour_iso() -> str:
    next_hour = (int(time.time() // 3600) + 1) * 3600
    return datetime.fromtimestamp(next_hour, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def get_current_hourly_passcode() -> str:
    """Derive a high-entropy 16-char passcode (XXXX-XXXX-XXXX-XXXX) rotating every UTC hour."""
    bucket = _current_hour_bucket()
    msg = f"vault_hourly:{bucket}:epoch:{_rotation_epoch}:{_manual_salt}".encode("utf-8")
    digest = hmac.new(JWT_SECRET.encode("utf-8"), msg, hashlib.sha256).digest()
    chars = [PASSCODE_ALPHABET[b & 31] for b in digest[:16]]
    raw = "".join(chars)
    return f"{raw[0:4]}-{raw[4:8]}-{raw[8:12]}-{raw[12:16]}"


def _normalize_passcode(code: str) -> str:
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())


def _prune_active_members() -> None:
    now = time.time()
    stale = [
        mid
        for mid, info in _active_members.items()
        if (now - info["last_seen"]) > MEMBER_ACTIVE_WINDOW_SECONDS
    ]
    for mid in stale:
        _active_members.pop(mid, None)


def _validate_url(raw_url: Optional[str]) -> str:
    url = (raw_url or "").strip()
    if not url:
        return ""
    if len(url) > 500:
        raise HTTPException(status_code=400, detail="URL is too long (max 500 characters).")
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise HTTPException(status_code=400, detail="Login URL must start with http:// or https://")
    return url


def _enforce_join_rate_limit(request: Request) -> None:
    ip = get_client_ip(request)
    now = time.time()
    q = _join_attempts[ip]
    cutoff = now - JOIN_RATE_LIMIT_WINDOW
    while q and q[0] < cutoff:
        q.popleft()
    if len(q) >= JOIN_RATE_LIMIT_MAX:
        retry_after = max(1, int(JOIN_RATE_LIMIT_WINDOW - (now - q[0])))
        raise HTTPException(
            status_code=429,
            detail="Too many access code attempts. Please wait a minute before trying again.",
            headers={"Retry-After": str(retry_after)},
        )
    q.append(now)


def _set_vault_cookies(response: Response, request: Request, jwt_token: str, max_age: int) -> str:
    secure = is_https_request(request)
    session_name = VAULT_HTTPS_SESSION_COOKIE if secure else VAULT_HTTP_SESSION_COOKIE
    csrf_name = VAULT_HTTPS_CSRF_COOKIE if secure else VAULT_HTTP_CSRF_COOKIE
    csrf_token = secrets.token_hex(32)

    response.set_cookie(
        key=session_name,
        value=jwt_token,
        max_age=max_age,
        httponly=True,
        secure=secure,
        samesite="lax",
        path="/",
    )
    response.set_cookie(
        key=csrf_name,
        value=csrf_token,
        max_age=max_age,
        httponly=False,
        secure=secure,
        samesite="lax",
        path="/",
    )
    return csrf_token


def _clear_vault_cookies(response: Response, request: Request) -> None:
    secure = is_https_request(request)
    for name in (
        VAULT_HTTPS_SESSION_COOKIE,
        VAULT_HTTP_SESSION_COOKIE,
        VAULT_HTTPS_CSRF_COOKIE,
        VAULT_HTTP_CSRF_COOKIE,
    ):
        is_host = name.startswith("__Host-")
        response.delete_cookie(
            key=name,
            path="/",
            secure=True if is_host else secure,
            samesite="lax",
        )


def get_current_vault_member(request: Request) -> dict:
    """Validate ephemeral hourly vault session cookie, hour bucket, rotation epoch, and CSRF."""
    raw_token = request.cookies.get(VAULT_HTTPS_SESSION_COOKIE) or request.cookies.get(VAULT_HTTP_SESSION_COOKIE)
    if not raw_token:
        raise HTTPException(status_code=401, detail="Enter the hourly access code to unlock the Password Vault.")

    try:
        payload = verify_jwt_token(raw_token.strip())
    except Exception:
        raise HTTPException(status_code=401, detail="Vault session expired. Enter the current hourly access code.")

    if payload.get("role") != "vault_member":
        raise HTTPException(status_code=401, detail="Invalid vault session.")

    if payload.get("hour_bucket") != _current_hour_bucket() or payload.get("epoch") != _rotation_epoch:
        raise HTTPException(
            status_code=401,
            detail="The hourly vault access code has rotated. Please enter the new code from the Admin Portal.",
        )

    if request.method.upper() in ("POST", "PUT", "DELETE", "PATCH"):
        csrf_cookie = (
            request.cookies.get(VAULT_HTTPS_CSRF_COOKIE)
            or request.cookies.get(VAULT_HTTP_CSRF_COOKIE)
            or ""
        )
        csrf_header = (request.headers.get("x-csrf-token") or "").strip()
        if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_cookie, csrf_header):
            raise HTTPException(status_code=403, detail="CSRF validation failed.")

    member_id = str(payload.get("member_id") or "")
    display_name = str(payload.get("display_name") or "Member")
    now = time.time()
    existing = _active_members.get(member_id)
    _active_members[member_id] = {
        "id": member_id,
        "display_name": display_name,
        "joined_at": existing["joined_at"] if existing else _utc_now_iso(),
        "last_seen": now,
    }
    return {
        "member_id": member_id,
        "display_name": display_name,
        "_jwt_payload": payload,
    }


def _row_to_entry_dict(row: sqlite3.Row) -> dict:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "category": row["category"],
        "account_identifier": decrypt_field(row["account_enc"]),
        "password": decrypt_field(row["password_enc"]),
        "url": row["url"],
        "notes": decrypt_field(row["notes_enc"]),
        "created_by": row["created_by"],
        "updated_by": row["updated_by"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


# --- PYDANTIC SCHEMAS ---
class VaultUnlockRequest(BaseModel):
    display_name: str
    passcode: str


class VaultEntryCreate(BaseModel):
    name: str
    category: Optional[str] = "Other"
    account_identifier: str
    password: str
    url: Optional[str] = ""
    notes: Optional[str] = ""


# --- VAULT ACCESS ENDPOINTS ---
@router.post("/unlock")
def unlock_vault(req: VaultUnlockRequest, request: Request, response: Response):
    _enforce_join_rate_limit(request)
    _prune_active_members()

    display_name = (req.display_name or "").strip()
    if len(display_name) < 2 or len(display_name) > 40:
        raise HTTPException(status_code=400, detail="Your name must be between 2 and 40 characters.")

    submitted = _normalize_passcode(req.passcode)
    expected = _normalize_passcode(get_current_hourly_passcode())
    if not submitted or not hmac.compare_digest(submitted, expected):
        raise HTTPException(status_code=401, detail="Invalid or expired hourly access code.")

    bucket = _current_hour_bucket()
    ttl_seconds = _seconds_until_next_hour()
    member_id = secrets.token_hex(8)
    now = time.time()

    token = create_jwt_token(
        {
            "sub": member_id,
            "member_id": member_id,
            "display_name": display_name,
            "role": "vault_member",
            "hour_bucket": bucket,
            "epoch": _rotation_epoch,
            "exp": int(now + ttl_seconds + 5),
        }
    )
    _set_vault_cookies(response, request, token, max_age=ttl_seconds + 5)

    _active_members[member_id] = {
        "id": member_id,
        "display_name": display_name,
        "joined_at": _utc_now_iso(),
        "last_seen": now,
    }

    return {
        "status": "unlocked",
        "member": {"id": member_id, "display_name": display_name},
        "expires_at": _next_hour_iso(),
        "seconds_remaining": ttl_seconds,
    }


@router.post("/lock")
def lock_vault(
    request: Request,
    response: Response,
    member: dict = Depends(get_current_vault_member),
):
    _active_members.pop(member["member_id"], None)
    revoke_jwt_payload(member["_jwt_payload"])
    _clear_vault_cookies(response, request)
    return {"status": "locked"}


# --- VAULT CREDENTIAL CRUD (AES-256-GCM ENCRYPTED AT REST) ---
@router.get("/entries")
def list_vault_entries(member: dict = Depends(get_current_vault_member)):
    _prune_active_members()
    conn = _get_db()
    rows = conn.execute("SELECT * FROM vault_entries ORDER BY updated_at DESC, id DESC").fetchall()
    conn.close()

    return {
        "authenticated": True,
        "member": {"id": member["member_id"], "display_name": member["display_name"]},
        "expires_at": _next_hour_iso(),
        "seconds_remaining": _seconds_until_next_hour(),
        "active_members_count": len(_active_members),
        "categories": list(ALLOWED_CATEGORIES),
        "entries": [_row_to_entry_dict(r) for r in rows],
    }


@router.post("/entries", status_code=201)
def create_vault_entry(
    req: VaultEntryCreate,
    member: dict = Depends(get_current_vault_member),
):
    name = (req.name or "").strip()
    account_id = (req.account_identifier or "").strip()
    password = req.password or ""
    if not name or len(name) > 120:
        raise HTTPException(status_code=400, detail="Account name must be between 1 and 120 characters.")
    if not account_id or len(account_id) > 255:
        raise HTTPException(status_code=400, detail="Email / username is required (max 255 characters).")
    if not password or len(password) > 1000:
        raise HTTPException(status_code=400, detail="Password is required (max 1,000 characters).")

    category = req.category if req.category in ALLOWED_CATEGORIES else "Other"
    url = _validate_url(req.url)
    notes = (req.notes or "").strip()[:2000]
    now_iso = _utc_now_iso()

    conn = _get_db()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO vault_entries (
            name, category, account_enc, password_enc, url, notes_enc,
            created_by, updated_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            name,
            category,
            encrypt_field(account_id),
            encrypt_field(password),
            url,
            encrypt_field(notes),
            member["display_name"],
            member["display_name"],
            now_iso,
            now_iso,
        ),
    )
    entry_id = int(cur.lastrowid)
    conn.commit()
    row = conn.execute("SELECT * FROM vault_entries WHERE id = ?", (entry_id,)).fetchone()
    conn.close()

    return {"status": "created", "entry": _row_to_entry_dict(row)}


@router.put("/entries/{entry_id}")
def update_vault_entry(
    entry_id: int,
    req: VaultEntryCreate,
    member: dict = Depends(get_current_vault_member),
):
    name = (req.name or "").strip()
    account_id = (req.account_identifier or "").strip()
    password = req.password or ""
    if not name or len(name) > 120:
        raise HTTPException(status_code=400, detail="Account name must be between 1 and 120 characters.")
    if not account_id or len(account_id) > 255:
        raise HTTPException(status_code=400, detail="Email / username is required (max 255 characters).")
    if not password or len(password) > 1000:
        raise HTTPException(status_code=400, detail="Password is required (max 1,000 characters).")

    category = req.category if req.category in ALLOWED_CATEGORIES else "Other"
    url = _validate_url(req.url)
    notes = (req.notes or "").strip()[:2000]
    now_iso = _utc_now_iso()

    conn = _get_db()
    existing = conn.execute("SELECT id FROM vault_entries WHERE id = ?", (entry_id,)).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail="Vault entry not found.")

    conn.execute(
        """
        UPDATE vault_entries
        SET name = ?, category = ?, account_enc = ?, password_enc = ?, url = ?, notes_enc = ?,
            updated_by = ?, updated_at = ?
        WHERE id = ?
        """,
        (
            name,
            category,
            encrypt_field(account_id),
            encrypt_field(password),
            url,
            encrypt_field(notes),
            member["display_name"],
            now_iso,
            entry_id,
        ),
    )
    conn.commit()
    row = conn.execute("SELECT * FROM vault_entries WHERE id = ?", (entry_id,)).fetchone()
    conn.close()

    return {"status": "updated", "entry": _row_to_entry_dict(row)}


@router.delete("/entries/{entry_id}")
def delete_vault_entry(
    entry_id: int,
    member: dict = Depends(get_current_vault_member),
):
    conn = _get_db()
    existing = conn.execute("SELECT id FROM vault_entries WHERE id = ?", (entry_id,)).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail="Vault entry not found.")
    conn.execute("DELETE FROM vault_entries WHERE id = ?", (entry_id,))
    conn.commit()
    conn.close()
    return {"status": "deleted", "id": entry_id}


# --- ADMIN PORTAL ENDPOINTS (STRICTLY ADMIN-ONLY) ---
@router.get("/admin/status")
def get_vault_admin_status(current_user: dict = Depends(verify_auth_token)):
    _prune_active_members()
    conn = _get_db()
    entry_count = int(conn.execute("SELECT COUNT(*) FROM vault_entries").fetchone()[0])
    conn.close()
    return {
        "passcode": get_current_hourly_passcode(),
        "hour_bucket": _current_hour_bucket(),
        "rotation_epoch": _rotation_epoch,
        "expires_at": _next_hour_iso(),
        "seconds_remaining": _seconds_until_next_hour(),
        "active_members_count": len(_active_members),
        "active_members": [info["display_name"] for info in _active_members.values()],
        "entries_count": entry_count,
    }


@router.post("/admin/rotate")
def force_rotate_vault_passcode(current_user: dict = Depends(verify_auth_token)):
    """Immediately rotate the hourly passcode and expire active vault sessions (stored entries remain intact)."""
    global _rotation_epoch, _manual_salt
    _rotation_epoch += 1
    _manual_salt = secrets.token_hex(8)
    _active_members.clear()
    return {
        "status": "rotated",
        "passcode": get_current_hourly_passcode(),
        "rotation_epoch": _rotation_epoch,
        "expires_at": _next_hour_iso(),
        "seconds_remaining": _seconds_until_next_hour(),
    }
