import hmac
import os
import re
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from datetime import datetime, timezone
from typing import Deque, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from auth import (
    JWT_EXPIRATION_SECONDS,
    create_jwt_token,
    get_client_ip,
    hash_password,
    is_https_request,
    revoke_jwt_payload,
    verify_jwt_token,
    verify_password,
)

DB_FILE = os.path.join(os.path.dirname(__file__), "projects.db")

SOCIAL_HTTPS_SESSION_COOKIE = "__Host-kavon_social_session"
SOCIAL_HTTP_SESSION_COOKIE = "kavon_social_session"
SOCIAL_HTTPS_CSRF_COOKIE = "__Host-kavon_social_csrf"
SOCIAL_HTTP_CSRF_COOKIE = "kavon_social_csrf"

ONLINE_THRESHOLD_SECONDS = 90
USERNAME_RE = re.compile(r"^[a-z0-9_]{3,24}$")

_social_auth_attempts: Dict[str, Deque[float]] = defaultdict(deque)
SOCIAL_AUTH_LIMIT_MAX = 10
SOCIAL_AUTH_LIMIT_WINDOW = 60

router = APIRouter(prefix="/api/social", tags=["Bare-Bones Social"])


def _get_db() -> sqlite3.Connection:
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _parse_iso_ts(val: Optional[str]) -> float:
    if not val:
        return 0.0
    try:
        return datetime.strptime(val, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    except Exception:
        return 0.0


def _is_online(last_seen_at: Optional[str]) -> bool:
    ts = _parse_iso_ts(last_seen_at)
    return ts > 0 and (time.time() - ts) <= ONLINE_THRESHOLD_SECONDS


def _enforce_social_auth_rate_limit(request: Request) -> None:
    ip = get_client_ip(request)
    now = time.time()
    q = _social_auth_attempts[ip]
    cutoff = now - SOCIAL_AUTH_LIMIT_WINDOW
    while q and q[0] < cutoff:
        q.popleft()
    if len(q) >= SOCIAL_AUTH_LIMIT_MAX:
        retry_after = max(1, int(SOCIAL_AUTH_LIMIT_WINDOW - (now - q[0])))
        raise HTTPException(
            status_code=429,
            detail="Too many authentication attempts. Please wait a moment.",
            headers={"Retry-After": str(retry_after)},
        )
    q.append(now)


def _set_social_cookies(response: Response, request: Request, jwt_token: str) -> str:
    secure = is_https_request(request)
    session_name = SOCIAL_HTTPS_SESSION_COOKIE if secure else SOCIAL_HTTP_SESSION_COOKIE
    csrf_name = SOCIAL_HTTPS_CSRF_COOKIE if secure else SOCIAL_HTTP_CSRF_COOKIE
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


def _clear_social_cookies(response: Response, request: Request) -> None:
    secure = is_https_request(request)
    for name in (
        SOCIAL_HTTPS_SESSION_COOKIE,
        SOCIAL_HTTP_SESSION_COOKIE,
        SOCIAL_HTTPS_CSRF_COOKIE,
        SOCIAL_HTTP_CSRF_COOKIE,
    ):
        is_host = name.startswith("__Host-")
        response.delete_cookie(
            key=name,
            path="/",
            secure=True if is_host else secure,
            samesite="lax",
        )


def _init_social_db() -> None:
    conn = _get_db()
    cur = conn.cursor()

    cur.execute("""
        CREATE TABLE IF NOT EXISTS social_users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            display_name TEXT NOT NULL,
            bio TEXT DEFAULT '',
            location TEXT DEFAULT '',
            password_hash TEXT NOT NULL,
            last_seen_at TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS social_friendships (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            requester_id INTEGER NOT NULL,
            addressee_id INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(requester_id, addressee_id),
            FOREIGN KEY(requester_id) REFERENCES social_users(id) ON DELETE CASCADE,
            FOREIGN KEY(addressee_id) REFERENCES social_users(id) ON DELETE CASCADE
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS social_posts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            author_id INTEGER NOT NULL,
            content TEXT NOT NULL,
            visibility TEXT NOT NULL DEFAULT 'public',
            created_at TEXT NOT NULL,
            FOREIGN KEY(author_id) REFERENCES social_users(id) ON DELETE CASCADE
        )
    """)

    cur.execute("""
        CREATE TABLE IF NOT EXISTS social_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            sender_id INTEGER NOT NULL,
            recipient_id INTEGER NOT NULL,
            body TEXT NOT NULL,
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY(sender_id) REFERENCES social_users(id) ON DELETE CASCADE,
            FOREIGN KEY(recipient_id) REFERENCES social_users(id) ON DELETE CASCADE
        )
    """)

    conn.commit()

    # Seed lightweight community members & sample public posts on first startup (random non-guessable passwords)
    cur.execute("SELECT COUNT(*) FROM social_users")
    if cur.fetchone()[0] == 0:
        now_iso = _utc_now_iso()
        seed_users = [
            ("alex", "Alex Rivera", "Systems builder and minimalist web enthusiast.", "Kingston"),
            ("nadia", "Nadia Sterling", "Reading, coffee, and clean typography.", "Toronto"),
            ("marcus", "Marcus Vance", "Self-hosting everything on ARM single-board computers.", "London"),
        ]
        user_ids: Dict[str, int] = {}
        for uname, dname, bio, loc in seed_users:
            cur.execute(
                """
                INSERT INTO social_users (username, display_name, bio, location, password_hash, last_seen_at, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (uname, dname, bio, loc, hash_password(secrets.token_urlsafe(24)), "", now_iso),
            )
            user_ids[uname] = int(cur.lastrowid)

        # Connect seeded friends
        cur.execute(
            """
            INSERT INTO social_friendships (requester_id, addressee_id, status, created_at, updated_at)
            VALUES (?, ?, 'accepted', ?, ?)
            """,
            (user_ids["alex"], user_ids["nadia"], now_iso, now_iso),
        )
        cur.execute(
            """
            INSERT INTO social_friendships (requester_id, addressee_id, status, created_at, updated_at)
            VALUES (?, ?, 'accepted', ?, ?)
            """,
            (user_ids["alex"], user_ids["marcus"], now_iso, now_iso),
        )

        # Sample public posts
        seed_posts = [
            (user_ids["alex"], "Welcome to LiteSocial! No algorithms, no clutter, no profile photos required — just friends, posts, and messages that wait for you when you're offline.", "public"),
            (user_ids["nadia"], "Just finished a clean minimalist redesign today. Sometimes simple text, crisp borders, and fast page loads beat everything else.", "public"),
            (user_ids["marcus"], "Running a full social feed and persistent offline chat engine cleanly on a Raspberry Pi with SQLite. Low memory footprint feels great.", "public"),
        ]
        for author_id, content, vis in seed_posts:
            cur.execute(
                "INSERT INTO social_posts (author_id, content, visibility, created_at) VALUES (?, ?, ?, ?)",
                (author_id, content, vis, now_iso),
            )
        conn.commit()

    conn.close()


_init_social_db()


# --- AUTH DEPENDENCY (STRICTLY ISOLATED FROM PORTFOLIO ADMIN SESSION) ---
def get_current_social_user(request: Request) -> dict:
    raw_token = request.cookies.get(SOCIAL_HTTPS_SESSION_COOKIE) or request.cookies.get(SOCIAL_HTTP_SESSION_COOKIE)
    if not raw_token:
        raise HTTPException(status_code=401, detail="Please sign in to access LiteSocial.")

    try:
        payload = verify_jwt_token(raw_token.strip())
    except Exception:
        raise HTTPException(status_code=401, detail="Your session has expired. Please sign in again.")

    if payload.get("role") != "social_user" or not payload.get("uid"):
        raise HTTPException(status_code=401, detail="Invalid social session.")

    if request.method.upper() in ("POST", "PUT", "DELETE", "PATCH"):
        csrf_cookie = (
            request.cookies.get(SOCIAL_HTTPS_CSRF_COOKIE)
            or request.cookies.get(SOCIAL_HTTP_CSRF_COOKIE)
            or ""
        )
        csrf_header = (request.headers.get("x-csrf-token") or "").strip()
        if not csrf_cookie or not csrf_header or not hmac.compare_digest(csrf_cookie, csrf_header):
            raise HTTPException(status_code=403, detail="CSRF validation failed.")

    conn = _get_db()
    cur = conn.cursor()
    cur.execute(
        "SELECT id, username, display_name, bio, location, last_seen_at, created_at FROM social_users WHERE id = ?",
        (int(payload["uid"]),),
    )
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=401, detail="Account not found.")

    now_iso = _utc_now_iso()
    cur.execute("UPDATE social_users SET last_seen_at = ? WHERE id = ?", (now_iso, row["id"]))
    conn.commit()
    conn.close()

    user = dict(row)
    user["last_seen_at"] = now_iso
    user["is_online"] = True
    user["_jwt_payload"] = payload
    return user


def _get_friend_ids(cur: sqlite3.Cursor, user_id: int) -> List[int]:
    cur.execute(
        """
        SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END AS friend_id
        FROM social_friendships
        WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'
        """,
        (user_id, user_id, user_id),
    )
    return [int(r["friend_id"]) for r in cur.fetchall()]


def _are_friends(cur: sqlite3.Cursor, uid_a: int, uid_b: int) -> bool:
    cur.execute(
        """
        SELECT id FROM social_friendships
        WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))
          AND status = 'accepted'
        """,
        (uid_a, uid_b, uid_b, uid_a),
    )
    return cur.fetchone() is not None


# --- PYDANTIC SCHEMAS ---
class SocialRegisterRequest(BaseModel):
    username: str
    display_name: str
    password: str
    bio: Optional[str] = ""
    location: Optional[str] = ""


class SocialLoginRequest(BaseModel):
    username: str
    password: str


class SocialProfileUpdate(BaseModel):
    display_name: str
    bio: Optional[str] = ""
    location: Optional[str] = ""


class SocialPostCreate(BaseModel):
    content: str
    visibility: Optional[str] = "public"  # 'public' or 'friends'


class SocialMessageCreate(BaseModel):
    body: str


# --- AUTH ENDPOINTS ---
# TODO(security): Consider adding optional MFA or OAuth sign-in for production multi-user deployments.
@router.post("/auth/register", status_code=201)
def register_social_user(req: SocialRegisterRequest, request: Request, response: Response):
    _enforce_social_auth_rate_limit(request)

    username = (req.username or "").strip().lower()
    display_name = (req.display_name or "").strip()
    password = req.password or ""

    if not USERNAME_RE.match(username):
        raise HTTPException(
            status_code=400,
            detail="Username must be 3-24 characters using only lowercase letters, numbers, and underscores.",
        )
    if not display_name or len(display_name) > 60:
        raise HTTPException(status_code=400, detail="Display name must be between 1 and 60 characters.")
    if len(password) < 8 or len(password) > 128:
        raise HTTPException(status_code=400, detail="Password must be between 8 and 128 characters.")

    bio = (req.bio or "").strip()[:280]
    location = (req.location or "").strip()[:80]
    now_iso = _utc_now_iso()

    conn = _get_db()
    cur = conn.cursor()
    cur.execute("SELECT id FROM social_users WHERE username = ?", (username,))
    if cur.fetchone():
        conn.close()
        raise HTTPException(status_code=409, detail="That username is already taken.")

    pw_hash = hash_password(password)
    cur.execute(
        """
        INSERT INTO social_users (username, display_name, bio, location, password_hash, last_seen_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (username, display_name, bio, location, pw_hash, now_iso, now_iso),
    )
    new_uid = int(cur.lastrowid)

    # Connect new user with seeded community host 'alex' and drop a welcome offline message
    cur.execute("SELECT id FROM social_users WHERE username = ?", ("alex",))
    alex_row = cur.fetchone()
    if alex_row and int(alex_row["id"]) != new_uid:
        alex_id = int(alex_row["id"])
        cur.execute(
            """
            INSERT OR IGNORE INTO social_friendships (requester_id, addressee_id, status, created_at, updated_at)
            VALUES (?, ?, 'accepted', ?, ?)
            """,
            (alex_id, new_uid, now_iso, now_iso),
        )
        cur.execute(
            """
            INSERT INTO social_messages (sender_id, recipient_id, body, is_read, created_at)
            VALUES (?, ?, ?, 0, ?)
            """,
            (
                alex_id,
                new_uid,
                f"Hey {display_name}! Welcome to LiteSocial. Send a message anytime — even when friends are offline, messages wait here until they log in.",
                now_iso,
            ),
        )

    conn.commit()
    conn.close()

    token = create_jwt_token({"sub": username, "uid": new_uid, "role": "social_user"})
    _set_social_cookies(response, request, token)

    return {
        "status": "success",
        "user": {
            "id": new_uid,
            "username": username,
            "display_name": display_name,
            "bio": bio,
            "location": location,
            "is_online": True,
            "created_at": now_iso,
        },
    }


@router.post("/auth/login")
def login_social_user(req: SocialLoginRequest, request: Request, response: Response):
    _enforce_social_auth_rate_limit(request)

    username = (req.username or "").strip().lower()
    password = req.password or ""

    conn = _get_db()
    cur = conn.cursor()
    cur.execute(
        "SELECT id, username, display_name, bio, location, password_hash, created_at FROM social_users WHERE username = ?",
        (username,),
    )
    row = cur.fetchone()
    if not row or not verify_password(password, row["password_hash"]):
        conn.close()
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    now_iso = _utc_now_iso()
    cur.execute("UPDATE social_users SET last_seen_at = ? WHERE id = ?", (now_iso, row["id"]))
    conn.commit()
    conn.close()

    token = create_jwt_token({"sub": row["username"], "uid": int(row["id"]), "role": "social_user"})
    _set_social_cookies(response, request, token)

    return {
        "status": "success",
        "user": {
            "id": int(row["id"]),
            "username": row["username"],
            "display_name": row["display_name"],
            "bio": row["bio"],
            "location": row["location"],
            "is_online": True,
            "created_at": row["created_at"],
        },
    }


@router.post("/auth/logout")
def logout_social_user(
    request: Request,
    response: Response,
    current_user: dict = Depends(get_current_social_user),
):
    # Mark offline immediately on explicit sign-out
    conn = _get_db()
    conn.execute("UPDATE social_users SET last_seen_at = '' WHERE id = ?", (current_user["id"],))
    conn.commit()
    conn.close()

    revoke_jwt_payload(current_user["_jwt_payload"])
    _clear_social_cookies(response, request)
    return {"status": "success"}


@router.get("/auth/me")
def get_social_me(current_user: dict = Depends(get_current_social_user)):
    uid = int(current_user["id"])
    conn = _get_db()
    cur = conn.cursor()

    friend_ids = _get_friend_ids(cur, uid)
    online_friends = 0
    if friend_ids:
        placeholders = ",".join("?" for _ in friend_ids)
        cur.execute(f"SELECT last_seen_at FROM social_users WHERE id IN ({placeholders})", friend_ids)
        online_friends = sum(1 for r in cur.fetchall() if _is_online(r["last_seen_at"]))

    cur.execute(
        "SELECT COUNT(*) AS cnt FROM social_messages WHERE recipient_id = ? AND is_read = 0",
        (uid,),
    )
    unread_messages = int(cur.fetchone()["cnt"])

    cur.execute(
        "SELECT COUNT(*) AS cnt FROM social_friendships WHERE addressee_id = ? AND status = 'pending'",
        (uid,),
    )
    pending_requests = int(cur.fetchone()["cnt"])

    cur.execute("SELECT COUNT(*) AS cnt FROM social_posts WHERE author_id = ?", (uid,))
    post_count = int(cur.fetchone()["cnt"])
    conn.close()

    return {
        "authenticated": True,
        "user": {
            "id": uid,
            "username": current_user["username"],
            "display_name": current_user["display_name"],
            "bio": current_user["bio"],
            "location": current_user["location"],
            "is_online": True,
            "created_at": current_user["created_at"],
        },
        "stats": {
            "friends_count": len(friend_ids),
            "online_friends_count": online_friends,
            "unread_messages_count": unread_messages,
            "pending_requests_count": pending_requests,
            "posts_count": post_count,
        },
    }


# --- FEED & POSTS ---
@router.get("/feed")
def get_social_feed(
    scope: str = "friends",
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    conn = _get_db()
    cur = conn.cursor()

    friend_ids = _get_friend_ids(cur, uid)
    allowed_authors = [uid] + friend_ids
    placeholders = ",".join("?" for _ in allowed_authors)

    if scope == "public":
        cur.execute(
            f"""
            SELECT p.id, p.author_id, p.content, p.visibility, p.created_at,
                   u.username, u.display_name, u.last_seen_at
            FROM social_posts p
            JOIN social_users u ON u.id = p.author_id
            WHERE p.visibility = 'public' OR p.author_id IN ({placeholders})
            ORDER BY p.id DESC
            LIMIT 100
            """,
            allowed_authors,
        )
    else:
        cur.execute(
            f"""
            SELECT p.id, p.author_id, p.content, p.visibility, p.created_at,
                   u.username, u.display_name, u.last_seen_at
            FROM social_posts p
            JOIN social_users u ON u.id = p.author_id
            WHERE p.author_id IN ({placeholders})
            ORDER BY p.id DESC
            LIMIT 100
            """,
            allowed_authors,
        )

    posts = []
    for r in cur.fetchall():
        posts.append(
            {
                "id": int(r["id"]),
                "author_id": int(r["author_id"]),
                "author_username": r["username"],
                "author_display_name": r["display_name"],
                "author_is_online": _is_online(r["last_seen_at"]),
                "content": r["content"],
                "visibility": r["visibility"],
                "created_at": r["created_at"],
                "can_delete": int(r["author_id"]) == uid,
            }
        )
    conn.close()
    return {"posts": posts}


@router.post("/posts", status_code=201)
def create_social_post(
    req: SocialPostCreate,
    current_user: dict = Depends(get_current_social_user),
):
    content = (req.content or "").strip()
    if not content:
        raise HTTPException(status_code=400, detail="Post content cannot be empty.")
    if len(content) > 1000:
        raise HTTPException(status_code=400, detail="Post cannot exceed 1,000 characters.")

    visibility = (req.visibility or "public").strip().lower()
    if visibility not in ("public", "friends"):
        visibility = "public"

    now_iso = _utc_now_iso()
    conn = _get_db()
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO social_posts (author_id, content, visibility, created_at) VALUES (?, ?, ?, ?)",
        (current_user["id"], content, visibility, now_iso),
    )
    post_id = int(cur.lastrowid)
    conn.commit()
    conn.close()

    return {
        "status": "success",
        "post": {
            "id": post_id,
            "author_id": int(current_user["id"]),
            "author_username": current_user["username"],
            "author_display_name": current_user["display_name"],
            "author_is_online": True,
            "content": content,
            "visibility": visibility,
            "created_at": now_iso,
            "can_delete": True,
        },
    }


@router.delete("/posts/{post_id}")
def delete_social_post(
    post_id: int,
    current_user: dict = Depends(get_current_social_user),
):
    conn = _get_db()
    cur = conn.cursor()
    cur.execute("SELECT author_id FROM social_posts WHERE id = ?", (post_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Post not found.")
    if int(row["author_id"]) != int(current_user["id"]):
        conn.close()
        raise HTTPException(status_code=403, detail="You can only delete your own posts.")

    cur.execute("DELETE FROM social_posts WHERE id = ?", (post_id,))
    conn.commit()
    conn.close()
    return {"status": "success", "id": post_id}


# --- PROFILES & FRIENDS ---
@router.get("/profile/{username}")
def get_social_profile(
    username: str,
    current_user: dict = Depends(get_current_social_user),
):
    target_uname = (username or "").strip().lower()
    viewer_id = int(current_user["id"])

    conn = _get_db()
    cur = conn.cursor()
    cur.execute(
        "SELECT id, username, display_name, bio, location, last_seen_at, created_at FROM social_users WHERE username = ?",
        (target_uname,),
    )
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="User not found.")

    target_id = int(row["id"])
    is_self = target_id == viewer_id
    friends = _get_friend_ids(cur, target_id)

    relationship = "self"
    pending_request_id = None
    if not is_self:
        cur.execute(
            """
            SELECT id, requester_id, addressee_id, status
            FROM social_friendships
            WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
            """,
            (viewer_id, target_id, target_id, viewer_id),
        )
        rel = cur.fetchone()
        if not rel:
            relationship = "none"
        elif rel["status"] == "accepted":
            relationship = "friends"
        elif int(rel["requester_id"]) == viewer_id:
            relationship = "outgoing_pending"
            pending_request_id = int(rel["id"])
        else:
            relationship = "incoming_pending"
            pending_request_id = int(rel["id"])

    if is_self or relationship == "friends":
        cur.execute(
            """
            SELECT id, author_id, content, visibility, created_at
            FROM social_posts
            WHERE author_id = ?
            ORDER BY id DESC
            LIMIT 50
            """,
            (target_id,),
        )
    else:
        cur.execute(
            """
            SELECT id, author_id, content, visibility, created_at
            FROM social_posts
            WHERE author_id = ? AND visibility = 'public'
            ORDER BY id DESC
            LIMIT 50
            """,
            (target_id,),
        )

    posts = [
        {
            "id": int(p["id"]),
            "author_id": target_id,
            "author_username": row["username"],
            "author_display_name": row["display_name"],
            "author_is_online": _is_online(row["last_seen_at"]),
            "content": p["content"],
            "visibility": p["visibility"],
            "created_at": p["created_at"],
            "can_delete": is_self,
        }
        for p in cur.fetchall()
    ]
    conn.close()

    return {
        "profile": {
            "id": target_id,
            "username": row["username"],
            "display_name": row["display_name"],
            "bio": row["bio"],
            "location": row["location"],
            "is_online": _is_online(row["last_seen_at"]),
            "last_seen_at": row["last_seen_at"],
            "created_at": row["created_at"],
            "friends_count": len(friends),
            "is_self": is_self,
            "relationship": relationship,
            "pending_request_id": pending_request_id,
        },
        "posts": posts,
    }


@router.put("/profile")
def update_social_profile(
    req: SocialProfileUpdate,
    current_user: dict = Depends(get_current_social_user),
):
    display_name = (req.display_name or "").strip()
    if not display_name or len(display_name) > 60:
        raise HTTPException(status_code=400, detail="Display name must be between 1 and 60 characters.")

    bio = (req.bio or "").strip()[:280]
    location = (req.location or "").strip()[:80]

    conn = _get_db()
    conn.execute(
        "UPDATE social_users SET display_name = ?, bio = ?, location = ? WHERE id = ?",
        (display_name, bio, location, current_user["id"]),
    )
    conn.commit()
    conn.close()

    return {
        "status": "success",
        "user": {
            "id": int(current_user["id"]),
            "username": current_user["username"],
            "display_name": display_name,
            "bio": bio,
            "location": location,
            "is_online": True,
            "created_at": current_user["created_at"],
        },
    }


@router.get("/people")
def list_social_people(
    q: Optional[str] = "",
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    search = (q or "").strip().lower()

    conn = _get_db()
    cur = conn.cursor()

    # Accepted friends
    cur.execute(
        """
        SELECT u.id, u.username, u.display_name, u.bio, u.location, u.last_seen_at
        FROM social_friendships f
        JOIN social_users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
        WHERE (f.requester_id = ? OR f.addressee_id = ?) AND f.status = 'accepted'
        ORDER BY u.display_name ASC
        """,
        (uid, uid, uid),
    )
    friends = [
        {
            "id": int(r["id"]),
            "username": r["username"],
            "display_name": r["display_name"],
            "bio": r["bio"],
            "location": r["location"],
            "is_online": _is_online(r["last_seen_at"]),
            "last_seen_at": r["last_seen_at"],
        }
        for r in cur.fetchall()
    ]

    # Incoming pending requests
    cur.execute(
        """
        SELECT f.id AS request_id, f.created_at, u.id, u.username, u.display_name, u.bio, u.last_seen_at
        FROM social_friendships f
        JOIN social_users u ON u.id = f.requester_id
        WHERE f.addressee_id = ? AND f.status = 'pending'
        ORDER BY f.id DESC
        """,
        (uid,),
    )
    incoming_requests = [
        {
            "request_id": int(r["request_id"]),
            "user_id": int(r["id"]),
            "username": r["username"],
            "display_name": r["display_name"],
            "bio": r["bio"],
            "is_online": _is_online(r["last_seen_at"]),
            "created_at": r["created_at"],
        }
        for r in cur.fetchall()
    ]

    # Outgoing pending requests
    cur.execute(
        """
        SELECT f.id AS request_id, f.created_at, u.id, u.username, u.display_name, u.bio, u.last_seen_at
        FROM social_friendships f
        JOIN social_users u ON u.id = f.addressee_id
        WHERE f.requester_id = ? AND f.status = 'pending'
        ORDER BY f.id DESC
        """,
        (uid,),
    )
    outgoing_requests = [
        {
            "request_id": int(r["request_id"]),
            "user_id": int(r["id"]),
            "username": r["username"],
            "display_name": r["display_name"],
            "bio": r["bio"],
            "is_online": _is_online(r["last_seen_at"]),
            "created_at": r["created_at"],
        }
        for r in cur.fetchall()
    ]

    # Discover users (exclude self, friends, and pending requests)
    excluded_ids = {uid}
    for f in friends:
        excluded_ids.add(f["id"])
    for r in incoming_requests:
        excluded_ids.add(r["user_id"])
    for r in outgoing_requests:
        excluded_ids.add(r["user_id"])

    placeholders = ",".join("?" for _ in excluded_ids)
    params: list = list(excluded_ids)
    sql = f"""
        SELECT id, username, display_name, bio, location, last_seen_at
        FROM social_users
        WHERE id NOT IN ({placeholders})
    """
    if search:
        sql += " AND (LOWER(username) LIKE ? OR LOWER(display_name) LIKE ?)"
        like = f"%{search}%"
        params.extend([like, like])
    sql += " ORDER BY display_name ASC LIMIT 30"

    cur.execute(sql, params)
    discover = [
        {
            "id": int(r["id"]),
            "username": r["username"],
            "display_name": r["display_name"],
            "bio": r["bio"],
            "location": r["location"],
            "is_online": _is_online(r["last_seen_at"]),
        }
        for r in cur.fetchall()
    ]
    conn.close()

    return {
        "friends": friends,
        "incoming_requests": incoming_requests,
        "outgoing_requests": outgoing_requests,
        "discover": discover,
    }


@router.post("/friends/request/{target_user_id}", status_code=201)
def send_friend_request(
    target_user_id: int,
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    if target_user_id == uid:
        raise HTTPException(status_code=400, detail="You cannot send a friend request to yourself.")

    conn = _get_db()
    cur = conn.cursor()
    cur.execute("SELECT id, username FROM social_users WHERE id = ?", (target_user_id,))
    target = cur.fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="User not found.")

    cur.execute(
        """
        SELECT id, requester_id, status FROM social_friendships
        WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
        """,
        (uid, target_user_id, target_user_id, uid),
    )
    existing = cur.fetchone()
    now_iso = _utc_now_iso()

    if existing:
        if existing["status"] == "accepted":
            conn.close()
            return {"status": "already_friends"}
        if int(existing["requester_id"]) == target_user_id:
            # Mutual request — auto-accept!
            cur.execute(
                "UPDATE social_friendships SET status = 'accepted', updated_at = ? WHERE id = ?",
                (now_iso, existing["id"]),
            )
            conn.commit()
            conn.close()
            return {"status": "accepted"}
        conn.close()
        return {"status": "already_pending"}

    cur.execute(
        """
        INSERT INTO social_friendships (requester_id, addressee_id, status, created_at, updated_at)
        VALUES (?, ?, 'pending', ?, ?)
        """,
        (uid, target_user_id, now_iso, now_iso),
    )
    req_id = int(cur.lastrowid)
    conn.commit()
    conn.close()
    return {"status": "pending", "request_id": req_id}


@router.post("/friends/accept/{request_id}")
def accept_friend_request(
    request_id: int,
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    conn = _get_db()
    cur = conn.cursor()
    cur.execute("SELECT id, addressee_id, status FROM social_friendships WHERE id = ?", (request_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Friend request not found.")
    if int(row["addressee_id"]) != uid:
        conn.close()
        raise HTTPException(status_code=403, detail="Only the recipient can accept this request.")

    cur.execute(
        "UPDATE social_friendships SET status = 'accepted', updated_at = ? WHERE id = ?",
        (_utc_now_iso(), request_id),
    )
    conn.commit()
    conn.close()
    return {"status": "accepted"}


@router.post("/friends/decline/{request_id}")
def decline_friend_request(
    request_id: int,
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    conn = _get_db()
    cur = conn.cursor()
    cur.execute("SELECT id, requester_id, addressee_id FROM social_friendships WHERE id = ?", (request_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Friend request not found.")
    if uid not in (int(row["requester_id"]), int(row["addressee_id"])):
        conn.close()
        raise HTTPException(status_code=403, detail="Not authorized to modify this request.")

    cur.execute("DELETE FROM social_friendships WHERE id = ?", (request_id,))
    conn.commit()
    conn.close()
    return {"status": "removed"}


@router.delete("/friends/{friend_user_id}")
def remove_friend(
    friend_user_id: int,
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    conn = _get_db()
    conn.execute(
        """
        DELETE FROM social_friendships
        WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)
        """,
        (uid, friend_user_id, friend_user_id, uid),
    )
    conn.commit()
    conn.close()
    return {"status": "removed"}


# --- PERSISTENT ONLINE / OFFLINE CHAT ---
@router.get("/chat/threads")
def get_chat_threads(current_user: dict = Depends(get_current_social_user)):
    uid = int(current_user["id"])
    conn = _get_db()
    cur = conn.cursor()

    cur.execute(
        """
        SELECT u.id, u.username, u.display_name, u.last_seen_at
        FROM social_friendships f
        JOIN social_users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
        WHERE (f.requester_id = ? OR f.addressee_id = ?) AND f.status = 'accepted'
        ORDER BY u.display_name ASC
        """,
        (uid, uid, uid),
    )
    friends = cur.fetchall()

    threads = []
    for f in friends:
        fid = int(f["id"])
        cur.execute(
            """
            SELECT id, sender_id, body, is_read, created_at
            FROM social_messages
            WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
            ORDER BY id DESC
            LIMIT 1
            """,
            (uid, fid, fid, uid),
        )
        last_msg = cur.fetchone()

        cur.execute(
            """
            SELECT COUNT(*) AS cnt
            FROM social_messages
            WHERE sender_id = ? AND recipient_id = ? AND is_read = 0
            """,
            (fid, uid),
        )
        unread = int(cur.fetchone()["cnt"])

        threads.append(
            {
                "friend_id": fid,
                "username": f["username"],
                "display_name": f["display_name"],
                "is_online": _is_online(f["last_seen_at"]),
                "last_seen_at": f["last_seen_at"],
                "unread_count": unread,
                "last_message": last_msg["body"] if last_msg else None,
                "last_message_at": last_msg["created_at"] if last_msg else None,
                "last_message_from_me": bool(last_msg and int(last_msg["sender_id"]) == uid),
            }
        )

    # Sort threads: unread first, then most recent message, then online, then alphabetical
    threads.sort(
        key=lambda t: (
            0 if t["unread_count"] > 0 else 1,
            -(_parse_iso_ts(t["last_message_at"]) if t["last_message_at"] else 0.0),
            0 if t["is_online"] else 1,
            t["display_name"].lower(),
        )
    )
    conn.close()
    return {"threads": threads}


@router.get("/chat/messages/{friend_id}")
def get_chat_messages(
    friend_id: int,
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    conn = _get_db()
    cur = conn.cursor()

    if not _are_friends(cur, uid, friend_id):
        conn.close()
        raise HTTPException(status_code=403, detail="You can only chat with accepted friends.")

    cur.execute(
        "SELECT id, username, display_name, last_seen_at FROM social_users WHERE id = ?",
        (friend_id,),
    )
    friend = cur.fetchone()
    if not friend:
        conn.close()
        raise HTTPException(status_code=404, detail="Friend not found.")

    # Mark incoming offline/unread messages from this friend as read
    cur.execute(
        "UPDATE social_messages SET is_read = 1 WHERE sender_id = ? AND recipient_id = ? AND is_read = 0",
        (friend_id, uid),
    )
    conn.commit()

    cur.execute(
        """
        SELECT id, sender_id, recipient_id, body, is_read, created_at
        FROM social_messages
        WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
        ORDER BY id ASC
        LIMIT 200
        """,
        (uid, friend_id, friend_id, uid),
    )
    messages = [
        {
            "id": int(m["id"]),
            "sender_id": int(m["sender_id"]),
            "recipient_id": int(m["recipient_id"]),
            "from_me": int(m["sender_id"]) == uid,
            "body": m["body"],
            "is_read": bool(m["is_read"]),
            "created_at": m["created_at"],
        }
        for m in cur.fetchall()
    ]
    conn.close()

    return {
        "friend": {
            "id": int(friend["id"]),
            "username": friend["username"],
            "display_name": friend["display_name"],
            "is_online": _is_online(friend["last_seen_at"]),
            "last_seen_at": friend["last_seen_at"],
        },
        "messages": messages,
    }


@router.post("/chat/messages/{friend_id}", status_code=201)
def send_chat_message(
    friend_id: int,
    req: SocialMessageCreate,
    current_user: dict = Depends(get_current_social_user),
):
    uid = int(current_user["id"])
    body = (req.body or "").strip()
    if not body:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")
    if len(body) > 2000:
        raise HTTPException(status_code=400, detail="Message cannot exceed 2,000 characters.")

    conn = _get_db()
    cur = conn.cursor()
    if not _are_friends(cur, uid, friend_id):
        conn.close()
        raise HTTPException(status_code=403, detail="You can only message accepted friends.")

    cur.execute("SELECT last_seen_at FROM social_users WHERE id = ?", (friend_id,))
    friend = cur.fetchone()
    if not friend:
        conn.close()
        raise HTTPException(status_code=404, detail="Recipient not found.")

    now_iso = _utc_now_iso()
    cur.execute(
        """
        INSERT INTO social_messages (sender_id, recipient_id, body, is_read, created_at)
        VALUES (?, ?, ?, 0, ?)
        """,
        (uid, friend_id, body, now_iso),
    )
    msg_id = int(cur.lastrowid)
    conn.commit()
    conn.close()

    recipient_online = _is_online(friend["last_seen_at"])
    return {
        "status": "success",
        "delivered_mode": "online" if recipient_online else "queued_offline",
        "message": {
            "id": msg_id,
            "sender_id": uid,
            "recipient_id": friend_id,
            "from_me": True,
            "body": body,
            "is_read": False,
            "created_at": now_iso,
        },
    }
