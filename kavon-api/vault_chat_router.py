import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Deque, Dict, List, Optional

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

VAULT_HTTPS_SESSION_COOKIE = "__Host-kavon_vault_session"
VAULT_HTTP_SESSION_COOKIE = "kavon_vault_session"
VAULT_HTTPS_CSRF_COOKIE = "__Host-kavon_vault_csrf"
VAULT_HTTP_CSRF_COOKIE = "kavon_vault_csrf"

# Crockford-style unambiguous alphabet (32 chars => 5 bits/char, 16 chars => 80 bits entropy)
PASSCODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
MEMBER_ACTIVE_WINDOW_SECONDS = 25
MAX_STORED_MESSAGES = 200
ALLOWED_TTL_MINUTES = (1, 5, 15, 60)

# Rate limiting for room join attempts (strict brute-force defense)
_join_attempts: Dict[str, Deque[float]] = defaultdict(deque)
JOIN_RATE_LIMIT_MAX = 5
JOIN_RATE_LIMIT_WINDOW = 60

# Ephemeral RAM-ONLY room state (NEVER written to SQLite or backups)
_rotation_epoch: int = 0
_manual_salt: str = ""
_messages: List[dict] = []
_next_msg_id: int = 1
_active_members: Dict[str, dict] = {}  # member_id -> {id, display_name, joined_at, last_seen}

router = APIRouter(prefix="/api/vault-chat", tags=["Ephemeral Secret Chat"])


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
    """
    Deterministically derive a high-entropy 16-character passcode (XXXX-XXXX-XXXX-XXXX)
    that automatically rotates every UTC hour, or immediately when rotated by Admin.
    """
    bucket = _current_hour_bucket()
    msg = f"vault_chat_hourly:{bucket}:epoch:{_rotation_epoch}:{_manual_salt}".encode("utf-8")
    digest = hmac.new(JWT_SECRET.encode("utf-8"), msg, hashlib.sha256).digest()
    chars = [PASSCODE_ALPHABET[b & 31] for b in digest[:16]]
    raw = "".join(chars)
    return f"{raw[0:4]}-{raw[4:8]}-{raw[8:12]}-{raw[12:16]}"


def _normalize_passcode(code: str) -> str:
    cleaned = "".join(ch for ch in (code or "").upper() if ch.isalnum())
    return cleaned


def _prune_ephemeral_state() -> None:
    """Purge expired messages and inactive members from RAM."""
    now = time.time()
    global _messages
    _messages = [m for m in _messages if m["expires_ts"] > now]

    stale_ids = [
        mid
        for mid, info in _active_members.items()
        if (now - info["last_seen"]) > MEMBER_ACTIVE_WINDOW_SECONDS
    ]
    for mid in stale_ids:
        _active_members.pop(mid, None)


def _append_system_notice(text: str) -> None:
    global _next_msg_id
    now = time.time()
    _messages.append(
        {
            "id": _next_msg_id,
            "kind": "system",
            "sender_id": "system",
            "sender_name": "System",
            "body": text,
            "is_secret": False,
            "created_at": _utc_now_iso(),
            "expires_ts": now + 900,  # 15 min
            "expires_at": datetime.fromtimestamp(now + 900, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
    )
    _next_msg_id += 1
    if len(_messages) > MAX_STORED_MESSAGES:
        del _messages[:-MAX_STORED_MESSAGES]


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
            detail="Too many passcode attempts. Please wait a minute before trying again.",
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
    """Validate ephemeral vault room cookie, active hour bucket, rotation epoch, and CSRF."""
    raw_token = request.cookies.get(VAULT_HTTPS_SESSION_COOKIE) or request.cookies.get(VAULT_HTTP_SESSION_COOKIE)
    if not raw_token:
        raise HTTPException(status_code=401, detail="Please enter the hourly room code to join.")

    try:
        payload = verify_jwt_token(raw_token.strip())
    except Exception:
        raise HTTPException(status_code=401, detail="Room session expired. Please enter the current hourly code.")

    if payload.get("role") != "vault_member":
        raise HTTPException(status_code=401, detail="Invalid room session.")

    # Automatically invalidate room sessions when the hour rotates or Admin forces rotation
    if payload.get("hour_bucket") != _current_hour_bucket() or payload.get("epoch") != _rotation_epoch:
        raise HTTPException(
            status_code=401,
            detail="The hourly room passcode has rotated. Please enter the new code from the Admin Portal.",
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


# --- PYDANTIC MODELS ---
class VaultJoinRequest(BaseModel):
    display_name: str
    passcode: str


class VaultMessageCreate(BaseModel):
    body: str
    is_secret: Optional[bool] = False
    ttl_minutes: Optional[int] = 15


# --- ROOM MEMBER ENDPOINTS ---
@router.post("/join")
def join_vault_chat(req: VaultJoinRequest, request: Request, response: Response):
    _enforce_join_rate_limit(request)
    _prune_ephemeral_state()

    display_name = (req.display_name or "").strip()
    if len(display_name) < 2 or len(display_name) > 40:
        raise HTTPException(status_code=400, detail="Display name must be between 2 and 40 characters.")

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
    _append_system_notice(f"{display_name} joined the room.")

    return {
        "status": "success",
        "member": {"id": member_id, "display_name": display_name},
        "expires_at": _next_hour_iso(),
        "seconds_remaining": ttl_seconds,
    }


@router.post("/leave")
def leave_vault_chat(
    request: Request,
    response: Response,
    member: dict = Depends(get_current_vault_member),
):
    _active_members.pop(member["member_id"], None)
    _append_system_notice(f"{member['display_name']} left the room.")
    revoke_jwt_payload(member["_jwt_payload"])
    _clear_vault_cookies(response, request)
    return {"status": "success"}


@router.get("/state")
def get_vault_chat_state(member: dict = Depends(get_current_vault_member)):
    _prune_ephemeral_state()
    now = time.time()

    members_list = sorted(
        [
            {
                "id": info["id"],
                "display_name": info["display_name"],
                "is_me": info["id"] == member["member_id"],
                "joined_at": info["joined_at"],
            }
            for info in _active_members.values()
        ],
        key=lambda m: (0 if m["is_me"] else 1, m["display_name"].lower()),
    )

    msg_list = [
        {
            "id": m["id"],
            "kind": m["kind"],
            "sender_id": m["sender_id"],
            "sender_name": m["sender_name"],
            "from_me": m["sender_id"] == member["member_id"],
            "body": m["body"],
            "is_secret": m["is_secret"],
            "created_at": m["created_at"],
            "expires_at": m["expires_at"],
            "seconds_left": max(0, int(m["expires_ts"] - now)),
        }
        for m in _messages
    ]

    return {
        "authenticated": True,
        "member": {"id": member["member_id"], "display_name": member["display_name"]},
        "expires_at": _next_hour_iso(),
        "seconds_remaining": _seconds_until_next_hour(),
        "members": members_list,
        "messages": msg_list,
    }


@router.post("/messages", status_code=201)
def send_vault_message(
    req: VaultMessageCreate,
    member: dict = Depends(get_current_vault_member),
):
    global _next_msg_id
    _prune_ephemeral_state()

    body = (req.body or "").strip()
    if not body:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    if len(body) > 4000:
        raise HTTPException(status_code=400, detail="Message cannot exceed 4,000 characters.")

    ttl_min = req.ttl_minutes if req.ttl_minutes in ALLOWED_TTL_MINUTES else 15
    now = time.time()
    expires_ts = now + (ttl_min * 60)

    msg = {
        "id": _next_msg_id,
        "kind": "message",
        "sender_id": member["member_id"],
        "sender_name": member["display_name"],
        "body": body,
        "is_secret": bool(req.is_secret),
        "created_at": _utc_now_iso(),
        "expires_ts": expires_ts,
        "expires_at": datetime.fromtimestamp(expires_ts, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    _next_msg_id += 1
    _messages.append(msg)
    if len(_messages) > MAX_STORED_MESSAGES:
        del _messages[:-MAX_STORED_MESSAGES]

    return {
        "status": "success",
        "message": {
            "id": msg["id"],
            "kind": msg["kind"],
            "sender_id": msg["sender_id"],
            "sender_name": msg["sender_name"],
            "from_me": True,
            "body": msg["body"],
            "is_secret": msg["is_secret"],
            "created_at": msg["created_at"],
            "expires_at": msg["expires_at"],
            "seconds_left": ttl_min * 60,
        },
    }


@router.delete("/messages/{msg_id}")
def burn_vault_message(
    msg_id: int,
    member: dict = Depends(get_current_vault_member),
):
    _prune_ephemeral_state()
    for idx, m in enumerate(_messages):
        if m["id"] == msg_id:
            if m["sender_id"] != member["member_id"]:
                raise HTTPException(status_code=403, detail="You can only delete your own messages.")
            _messages.pop(idx)
            return {"status": "deleted", "id": msg_id}
    raise HTTPException(status_code=404, detail="Message not found or already expired.")


# --- ADMIN PORTAL ENDPOINTS (STRICTLY PROTECTED BY ADMIN AUTH) ---
@router.get("/admin/status")
def get_vault_admin_status(current_user: dict = Depends(verify_auth_token)):
    _prune_ephemeral_state()
    return {
        "passcode": get_current_hourly_passcode(),
        "hour_bucket": _current_hour_bucket(),
        "rotation_epoch": _rotation_epoch,
        "expires_at": _next_hour_iso(),
        "seconds_remaining": _seconds_until_next_hour(),
        "active_members_count": len(_active_members),
        "active_members": [info["display_name"] for info in _active_members.values()],
        "active_messages_count": sum(1 for m in _messages if m["kind"] == "message"),
    }


@router.post("/admin/rotate")
def force_rotate_vault_passcode(current_user: dict = Depends(verify_auth_token)):
    global _rotation_epoch, _manual_salt
    _rotation_epoch += 1
    _manual_salt = secrets.token_hex(8)
    _active_members.clear()
    _messages.clear()
    return {
        "status": "rotated",
        "passcode": get_current_hourly_passcode(),
        "rotation_epoch": _rotation_epoch,
        "expires_at": _next_hour_iso(),
        "seconds_remaining": _seconds_until_next_hour(),
    }


@router.post("/admin/clear")
def clear_vault_messages(current_user: dict = Depends(verify_auth_token)):
    _messages.clear()
    _append_system_notice("An administrator cleared all messages in this room.")
    return {"status": "cleared"}
