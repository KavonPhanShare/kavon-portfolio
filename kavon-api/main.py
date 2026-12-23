import os
import time
import socket
import json
import sqlite3
import platform
import hashlib
import hmac
import base64
import subprocess
import urllib.request
import http.client
import psutil
from datetime import datetime
from fastapi import FastAPI, HTTPException, Header, Depends, Request, Response
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional
from auth import (
    JWT_ALGORITHM,
    hash_password,
    verify_password,
    create_jwt_token,
    verify_jwt_token,
    verify_auth_token,
    revoke_jwt_payload,
    set_auth_cookies,
    clear_auth_cookies,
    enforce_login_rate_limit,
    check_write_rate_limit,
)

DB_FILE = os.path.join(os.path.dirname(__file__), "projects.db")
BACKUP_DIR = os.path.join(os.path.dirname(__file__), "backups")

app = FastAPI(
    title="Kavon Portfolio API",
    version="1.0.0",
    docs_url=None,
    redoc_url=None,
    openapi_url=None,
)

from migration_router import router as migration_router
from construction_router import router as construction_router
from social_router import router as social_router
from vault_chat_router import router as vault_chat_router
app.include_router(migration_router)
app.include_router(construction_router)
app.include_router(social_router)
app.include_router(vault_chat_router)

ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "ALLOWED_ORIGINS",
        "https://leecamtech.com,https://www.leecamtech.com,http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Auth-Token"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    # Rate-limit all mutating API requests to mitigate automated abuse/spam
    if request.method.upper() in ("POST", "PUT", "DELETE", "PATCH") and request.url.path.startswith("/api/"):
        retry_after = check_write_rate_limit(request)
        if retry_after is not None:
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please slow down."},
                headers={"Retry-After": str(retry_after)},
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"

    sensitive_prefixes = ("/api/auth", "/api/admin", "/api/system", "/api/migration", "/api/accounting", "/api/social", "/api/vault-chat")
    if any(request.url.path.startswith(p) for p in sensitive_prefixes):
        response.headers["Cache-Control"] = "no-store"

    return response


def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn


def create_database_backup() -> str:
    os.makedirs(BACKUP_DIR, exist_ok=True)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    target_file = os.path.join(BACKUP_DIR, f"projects_backup_{timestamp}.db")
    source = sqlite3.connect(DB_FILE)
    dest = sqlite3.connect(target_file)
    with dest:
        source.backup(dest)
    source.close()
    dest.close()
    return target_file


def init_db():
    conn = get_db()
    cursor = conn.cursor()
    
    # 1. Projects Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS projects (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            image_url TEXT,
            project_url TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    
    # 2. Users Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 3. Finance Settings Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS finance_settings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            currency TEXT DEFAULT '$',
            monthly_salary_baseline REAL DEFAULT 4500.0,
            savings_goal REAL DEFAULT 15000.0,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 4. Finance Budgets Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS finance_budgets (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            category TEXT UNIQUE NOT NULL,
            allocated_amount REAL NOT NULL
        )
    """)

    # 5. Finance Transactions Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS finance_transactions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            amount REAL NOT NULL,
            category TEXT NOT NULL,
            date TEXT NOT NULL,
            notes TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 6. Accounting Invoices Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS accounting_invoices (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            invoice_number TEXT UNIQUE NOT NULL,
            status TEXT DEFAULT 'draft',
            issue_date TEXT NOT NULL,
            due_date TEXT NOT NULL,
            client_name TEXT NOT NULL,
            client_company TEXT DEFAULT '',
            client_email TEXT DEFAULT '',
            currency TEXT DEFAULT 'USD',
            total_amount REAL DEFAULT 0.0,
            balance_due REAL DEFAULT 0.0,
            payment_instructions TEXT DEFAULT '',
            items_json TEXT DEFAULT '[]',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 7. Accounting Profiles Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS accounting_profiles (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            title TEXT DEFAULT '',
            company TEXT DEFAULT '',
            email TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            address TEXT DEFAULT '',
            bank_name TEXT DEFAULT '',
            account_name TEXT DEFAULT '',
            account_number TEXT DEFAULT '',
            routing_number TEXT DEFAULT '',
            swift_bic TEXT DEFAULT '',
            payment_link TEXT DEFAULT '',
            default_hourly_rate REAL DEFAULT 75.0,
            enable_default_deposit INTEGER DEFAULT 0,
            default_deposit_amount REAL DEFAULT 0.0,
            notes_default TEXT DEFAULT '',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    try:
        cursor.execute("ALTER TABLE accounting_profiles ADD COLUMN enable_default_deposit INTEGER DEFAULT 0")
    except Exception:
        pass
    try:
        cursor.execute("ALTER TABLE accounting_profiles ADD COLUMN default_deposit_amount REAL DEFAULT 0.0")
    except Exception:
        pass
    try:
        cursor.execute("ALTER TABLE accounting_profiles ADD COLUMN notes_default TEXT DEFAULT ''")
    except Exception:
        pass

    # 8. Accounting Clients Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS accounting_clients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            client_id TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            company TEXT DEFAULT '',
            email TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            address TEXT DEFAULT '',
            tax_id TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 9. Conveyancing Consultations Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS conveyancing_consultations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            case_number TEXT UNIQUE NOT NULL,
            full_name TEXT NOT NULL,
            email TEXT NOT NULL,
            phone TEXT DEFAULT '',
            diaspora_country TEXT DEFAULT '',
            parish TEXT DEFAULT '',
            service_needed TEXT DEFAULT '',
            volume_folio TEXT DEFAULT '',
            estimated_budget TEXT DEFAULT '',
            notes TEXT DEFAULT '',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 10. Remote PC Management Config Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS pc_config (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            target_ip TEXT DEFAULT '192.168.1.150',
            target_mac TEXT DEFAULT 'd8:43:ae:9f:3b:59',
            ssh_user TEXT DEFAULT 'kavon',
            ssh_port INTEGER DEFAULT 22,
            ssh_key_path TEXT DEFAULT '/app/keys/id_rsa',
            ssh_passphrase TEXT DEFAULT '',
            os_type TEXT DEFAULT 'linux',
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()

    # Seed default client if empty
    cursor.execute("SELECT COUNT(*) FROM accounting_clients")
    if cursor.fetchone()[0] == 0:
        cursor.execute("""
            INSERT INTO accounting_clients (client_id, name, company, email, phone, address, tax_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (
            "client-1",
            "Marcus Vance",
            "Apex Digital Solutions Inc.",
            "accounting@apexdigital.io",
            "+1 (416) 555-0192",
            "Suite 400, 150 King St West, Toronto, ON M5H 1J9, Canada",
            "CA-981249-HST"
        ))
        conn.commit()

    # Seed default PC config if empty
    cursor.execute("SELECT COUNT(*) FROM pc_config")
    if cursor.fetchone()[0] == 0:
        cursor.execute("""
            INSERT INTO pc_config (target_ip, target_mac, ssh_user, ssh_port, ssh_key_path, ssh_passphrase, os_type)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, ('192.168.100.65', 'd8:43:ae:9f:3b:59', 'coolk', 22, '/app/keys/id_rsa', '', 'windows'))
        conn.commit()

    # Seed admin user only if ADMIN_INITIAL_PASSWORD env var is explicitly supplied
    cursor.execute("SELECT id FROM users WHERE username = ?", ("admin",))
    if not cursor.fetchone():
        initial_pw = os.environ.get("ADMIN_INITIAL_PASSWORD", "").strip()
        if len(initial_pw) >= 12:
            admin_hash = hash_password(initial_pw)
            cursor.execute("INSERT INTO users (username, password_hash) VALUES (?, ?)", ("admin", admin_hash))
            conn.commit()

    # Seed default finance settings if empty
    cursor.execute("SELECT COUNT(*) FROM finance_settings")
    if cursor.fetchone()[0] == 0:
        cursor.execute(
            "INSERT INTO finance_settings (currency, monthly_salary_baseline, savings_goal) VALUES (?, ?, ?)",
            ("$", 4500.0, 15000.0)
        )
        conn.commit()

    # Seed default category budgets if empty
    cursor.execute("SELECT COUNT(*) FROM finance_budgets")
    if cursor.fetchone()[0] == 0:
        default_budgets = [
            ("Housing & Rent", 1200.0),
            ("Food & Groceries", 600.0),
            ("Utilities & Internet", 300.0),
            ("Transportation", 250.0),
            ("Tech & Software", 200.0),
            ("Entertainment & Leisure", 250.0)
        ]
        cursor.executemany("INSERT INTO finance_budgets (category, allocated_amount) VALUES (?, ?)", default_budgets)
        conn.commit()

    # Seed initial transactions if empty
    cursor.execute("SELECT COUNT(*) FROM finance_transactions")
    if cursor.fetchone()[0] == 0:
        default_tx = [
            ("income", "Monthly Salary", 4500.0, "Salary", "2026-08-01", "Primary software engineering salary"),
            ("expense", "Apartment Rent", 1200.0, "Housing & Rent", "2026-08-01", "Monthly rent payment"),
            ("expense", "Grocery Restock", 240.0, "Food & Groceries", "2026-08-05", "Supermarket shopping"),
            ("expense", "High-Speed Fiber Internet", 89.0, "Utilities & Internet", "2026-08-10", "ISP monthly bill"),
            ("expense", "Homelab Server SSD Upgrade", 149.0, "Tech & Software", "2026-08-12", "NVMe SSD drive")
        ]
        cursor.executemany(
            "INSERT INTO finance_transactions (type, title, amount, category, date, notes) VALUES (?, ?, ?, ?, ?, ?)",
            default_tx
        )
        conn.commit()

    # Seed initial projects if table is empty or update to keep only live apps
    initial_live_projects = [
        (
            "QuickBooks Online Accounting",
            "Open cloud accounting suite featuring Double-Entry General Ledger, Profit & Loss reports, CSV statement import, and bank remittance security protection.",
            "/projects/accounting-hero.jpg",
            "/accounting"
        ),
        (
            "Client Invoicing Tool",
            "Generate, track, print, and export PDF invoices for software engineering, cloud migrations, and freelance consulting clients.",
            "/projects/invoice-hero.jpg",
            "/invoice"
        ),
        (
            "Universal Database Migration System",
            "Heterogeneous cross-database schema AST translator & streaming migration engine supporting SQL Server, Snowflake, MongoDB, PostgreSQL, MySQL, SQLite, and CSV files.",
            "/projects/migration-hero.jpg",
            "/migration"
        ),
        (
            "Financial Management Application",
            "Personal financial dashboard for logging salary income, tracking purchase deductions, establishing category budget thresholds, and configuring target savings goals.",
            "/projects/finance-hero.jpg",
            "/finance"
        ),
        (
            "Homelab Systems & Network Monitor",
            "Real-time Raspberry Pi hardware metrics, Docker container monitoring matrix, network interface bandwidth rates, and external DNS latency pinger.",
            "/projects/monitor-hero.jpg",
            "/monitor"
        ),
        (
            "Jamaican Conveyancing & Property Law",
            "Legal fee calculator, statutory stamp duty estimator, and parish title search suite for Jamaican real estate transactions and Diaspora purchasers.",
            "/projects/conveyancing-hero.jpg",
            "/conveyancing"
        ),
        (
            "Construction Inventory & Quotation Engine",
            "Material inventory tracker, Bill of Materials (BOM) builder for construction assemblies, automated project cost quotation engine, and atomic stock deduction upon order fulfillment.",
            "/projects/construction-hero.jpg",
            "/construction"
        ),
        (
            "LiteSocial — Bare-Bones Social Platform",
            "Lightweight social network with user profiles, friends & public feeds, friend requests, online/offline presence, and persistent direct messaging that queues messages for offline friends.",
            "/projects/social-hero.jpg",
            "/social"
        ),
        (
            "Team Secret Chat Room",
            "RAM-only ephemeral team chat sandbox for sharing passwords and secrets with an hourly rotating access passcode managed from the Admin Portal, masked secret messages, and auto-expiring TTLs.",
            "/projects/vault-chat-hero.jpg",
            "/vault-chat"
        ),
        (
            "Interactive Developer Resume",
            "Interactive engineering resume highlighting full-stack web applications, microservices architecture, system security, and technical milestones.",
            "/projects/resume-hero.jpg",
            "/resume"
        )
    ]

    cursor.execute("SELECT COUNT(*) FROM projects")
    count = cursor.fetchone()[0]
    if count == 0:
        cursor.executemany(
            "INSERT INTO projects (title, description, image_url, project_url) VALUES (?, ?, ?, ?)",
            initial_live_projects
        )
        conn.commit()
    else:
        # Ensure all core live projects exist in table and update missing image URLs
        for title, desc, img, url in initial_live_projects:
            cursor.execute("SELECT id, image_url FROM projects WHERE project_url = ?", (url,))
            row = cursor.fetchone()
            if not row:
                cursor.execute(
                    "INSERT INTO projects (title, description, image_url, project_url) VALUES (?, ?, ?, ?)",
                    (title, desc, img, url)
                )
                conn.commit()
            else:
                # Update image_url and description if empty or missing image
                if not row["image_url"] or row["image_url"].strip() == "":
                    cursor.execute(
                        "UPDATE projects SET image_url = ?, description = ? WHERE id = ?",
                        (img, desc, row["id"])
                    )
                    conn.commit()

    conn.close()

    try:
        create_database_backup()
    except Exception as e:
        print(f"[BACKUP INIT ERROR] {e}")


init_db()

# --- DOCKER UNIX SOCKET HELPER (MONITORING) ---
class DockerUnixHTTPConnection(http.client.HTTPConnection):
    def __init__(self, socket_path: str = "/var/run/docker.sock", timeout: float = 5.0):
        super().__init__("localhost", timeout=timeout)
        self.socket_path = socket_path

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self.socket_path)


# Models
class LoginRequest(BaseModel):
    username: str
    password: str


class LoginResponse(BaseModel):
    status: str
    token: str
    access_token: Optional[str] = None
    token_type: Optional[str] = "bearer"
    username: str


class ProjectCreate(BaseModel):
    title: str
    description: str
    image_url: Optional[str] = ""
    project_url: Optional[str] = ""


class ProjectResponse(BaseModel):
    id: int
    title: str
    description: str
    image_url: Optional[str] = ""
    project_url: Optional[str] = ""


class TransactionCreate(BaseModel):
    type: str  # 'income' or 'expense'
    title: str
    amount: float
    category: str
    date: Optional[str] = ""
    notes: Optional[str] = ""


class BudgetCreate(BaseModel):
    category: str
    allocated_amount: float


class SettingsUpdate(BaseModel):
    currency: str
    monthly_salary_baseline: float
    savings_goal: float


class AccountingInvoiceCreate(BaseModel):
    invoice_number: str
    status: Optional[str] = "draft"
    issue_date: str
    due_date: str
    client_name: str
    client_company: Optional[str] = ""
    client_email: Optional[str] = ""
    currency: Optional[str] = "USD"
    total_amount: float
    balance_due: float
    payment_instructions: Optional[str] = ""
    items_json: Optional[str] = "[]"


class AccountingClientCreate(BaseModel):
    client_id: Optional[str] = ""
    name: str
    company: Optional[str] = ""
    email: Optional[str] = ""
    phone: Optional[str] = ""
    address: Optional[str] = ""
    tax_id: Optional[str] = ""


class AccountingProfileUpdate(BaseModel):
    name: str
    title: Optional[str] = ""
    company: Optional[str] = ""
    email: Optional[str] = ""
    phone: Optional[str] = ""
    address: Optional[str] = ""
    bank_name: Optional[str] = ""
    account_name: Optional[str] = ""
    account_number: Optional[str] = ""
    routing_number: Optional[str] = ""
    swift_bic: Optional[str] = ""
    payment_link: Optional[str] = ""
    default_hourly_rate: Optional[float] = 75.0
    enable_default_deposit: Optional[bool] = False
    default_deposit_amount: Optional[float] = 0.0
    notes_default: Optional[str] = ""


class ConveyancingConsultationCreate(BaseModel):
    full_name: str
    email: str
    phone: Optional[str] = ""
    diaspora_country: Optional[str] = ""
    parish: Optional[str] = ""
    service_needed: Optional[str] = ""
    volume_folio: Optional[str] = ""
    estimated_budget: Optional[str] = ""
    notes: Optional[str] = ""


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


# Authentication Endpoints
# TODO(security): Consider adding OAuth/MFA (e.g. Cloudflare Access) and leaked-password detection for admin login.
@app.post("/api/auth/login", response_model=LoginResponse)
def login(credentials: LoginRequest, request: Request, response: Response):
    enforce_login_rate_limit(request)

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, username, password_hash FROM users WHERE username = ?", (credentials.username,))
    user = cursor.fetchone()
    conn.close()

    if not user or not verify_password(credentials.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    jwt_token = create_jwt_token({
        "sub": user["username"],
        "username": user["username"],
        "role": "admin"
    })
    set_auth_cookies(response, request, jwt_token)

    return {
        "status": "success",
        "token": jwt_token,
        "access_token": jwt_token,
        "token_type": "bearer",
        "username": user["username"]
    }


@app.get("/api/auth/me")
def get_auth_me(current_user: dict = Depends(verify_auth_token)):
    return {
        "authenticated": True,
        "username": current_user.get("username") or current_user.get("sub"),
        "role": current_user.get("role", "admin"),
    }


@app.post("/api/auth/logout")
def logout(request: Request, response: Response, current_user: dict = Depends(verify_auth_token)):
    revoke_jwt_payload(current_user)
    clear_auth_cookies(response, request)
    return {"status": "success", "message": "Logged out."}


@app.post("/api/auth/change-password")
def change_password(
    req: ChangePasswordRequest,
    request: Request,
    response: Response,
    current_user: dict = Depends(verify_auth_token),
):
    if len(req.new_password) < 12 or len(req.new_password) > 128:
        raise HTTPException(
            status_code=400,
            detail="New password must be between 12 and 128 characters.",
        )

    username = current_user.get("username") or current_user.get("sub")
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, password_hash FROM users WHERE username = ?", (username,))
    user = cursor.fetchone()
    if not user or not verify_password(req.current_password, user["password_hash"]):
        conn.close()
        raise HTTPException(status_code=401, detail="Current password is incorrect.")

    new_hash = hash_password(req.new_password)
    cursor.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, user["id"]))
    conn.commit()
    conn.close()

    # Invalidate current session token after password rotation
    revoke_jwt_payload(current_user)
    clear_auth_cookies(response, request)
    return {"status": "success", "message": "Password updated. Please sign in again."}


# JWKS / Key Discovery Endpoints
@app.get("/.well-known/jwks.json")
@app.get("/api/auth/jwks.json")
def get_jwks():
    return {
        "keys": [
            {
                "kty": "oct",
                "use": "sig",
                "alg": "HS256",
                "kid": "kavon-homelab-key-1"
            }
        ]
    }


# Health & System Status Endpoints
@app.get("/")
def read_root():
    return {"status": "online", "service": "kavon-api"}


@app.get("/api/system-status")
def get_system_status():
    try:
        cpu = round(psutil.cpu_percent(interval=None), 1)
        ram = round(psutil.virtual_memory().percent, 1)
        os_name = platform.system() or "Linux"
        return {
            "cpu_usage": cpu,
            "ram_usage": ram,
            "os": os_name
        }
    except Exception as e:
        return {
            "cpu_usage": 0.0,
            "ram_usage": 0.0,
            "os": "Linux",
            "error": str(e)
        }


# --- FINANCIAL MANAGEMENT ENDPOINTS ---
@app.get("/api/finance/settings")
def get_finance_settings():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT currency, monthly_salary_baseline, savings_goal FROM finance_settings ORDER BY id DESC LIMIT 1")
    row = cursor.fetchone()
    conn.close()

    if row:
        return dict(row)
    return {"currency": "$", "monthly_salary_baseline": 4500.0, "savings_goal": 15000.0}


@app.post("/api/finance/settings")
def update_finance_settings(settings: SettingsUpdate):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM finance_settings")
    cursor.execute(
        "INSERT INTO finance_settings (currency, monthly_salary_baseline, savings_goal) VALUES (?, ?, ?)",
        (settings.currency, settings.monthly_salary_baseline, settings.savings_goal)
    )
    conn.commit()
    conn.close()
    return {"status": "success", "settings": settings}


@app.get("/api/finance/summary")
def get_finance_summary():
    conn = get_db()
    cursor = conn.cursor()
    
    # Settings
    cursor.execute("SELECT currency, monthly_salary_baseline, savings_goal FROM finance_settings ORDER BY id DESC LIMIT 1")
    st_row = cursor.fetchone()
    settings = dict(st_row) if st_row else {"currency": "$", "monthly_salary_baseline": 4500.0, "savings_goal": 15000.0}

    # Transactions Total
    cursor.execute("SELECT type, SUM(amount) as total FROM finance_transactions GROUP BY type")
    tx_totals = {row["type"]: row["total"] or 0.0 for row in cursor.fetchall()}
    
    total_income = tx_totals.get("income", 0.0)
    total_expense = tx_totals.get("expense", 0.0)
    net_balance = round(total_income - total_expense, 2)

    # Category Spent breakdown
    cursor.execute("SELECT category, SUM(amount) as spent FROM finance_transactions WHERE type = 'expense' GROUP BY category")
    spent_by_category = {row["category"]: row["spent"] for row in cursor.fetchall()}

    # Budgets Allocation
    cursor.execute("SELECT category, allocated_amount FROM finance_budgets")
    budgets_rows = cursor.fetchall()
    conn.close()

    budgets_breakdown = []
    for b in budgets_rows:
        cat = b["category"]
        allocated = b["allocated_amount"]
        spent = spent_by_category.get(cat, 0.0)
        percentage = round((spent / allocated) * 100, 1) if allocated > 0 else 0.0
        budgets_breakdown.append({
            "category": cat,
            "allocated": allocated,
            "spent": spent,
            "remaining": round(allocated - spent, 2),
            "percentage": percentage
        })

    return {
        "currency": settings["currency"],
        "monthly_salary_baseline": settings["monthly_salary_baseline"],
        "savings_goal": settings["savings_goal"],
        "total_income": round(total_income, 2),
        "total_expense": round(total_expense, 2),
        "net_balance": net_balance,
        "savings_progress_pct": round(min((net_balance / settings["savings_goal"]) * 100, 100), 1) if settings["savings_goal"] > 0 else 0.0,
        "category_budgets": budgets_breakdown
    }


@app.get("/api/finance/transactions")
def get_finance_transactions():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, type, title, amount, category, date, notes, created_at FROM finance_transactions ORDER BY date DESC, id DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/finance/transactions", status_code=201)
def create_finance_transaction(tx: TransactionCreate):
    conn = get_db()
    cursor = conn.cursor()
    tx_date = tx.date if tx.date else datetime.now().strftime("%Y-%m-%d")
    cursor.execute(
        "INSERT INTO finance_transactions (type, title, amount, category, date, notes) VALUES (?, ?, ?, ?, ?, ?)",
        (tx.type, tx.title, tx.amount, tx.category, tx_date, tx.notes or "")
    )
    conn.commit()
    new_id = cursor.lastrowid
    conn.close()

    try:
        create_database_backup()
    except Exception:
        pass

    return {"status": "success", "id": new_id}


@app.delete("/api/finance/transactions/{tx_id}")
def delete_finance_transaction(tx_id: int):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM finance_transactions WHERE id = ?", (tx_id,))
    conn.commit()
    conn.close()

    try:
        create_database_backup()
    except Exception:
        pass

    return {"status": "success", "id": tx_id}


@app.get("/api/finance/budgets")
def get_finance_budgets():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, category, allocated_amount FROM finance_budgets ORDER BY id ASC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/finance/budgets")
def create_or_update_budget(b: BudgetCreate):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM finance_budgets WHERE category = ?", (b.category,))
    existing = cursor.fetchone()
    if existing:
        cursor.execute("UPDATE finance_budgets SET allocated_amount = ? WHERE category = ?", (b.allocated_amount, b.category))
    else:
        cursor.execute("INSERT INTO finance_budgets (category, allocated_amount) VALUES (?, ?)", (b.category, b.allocated_amount))
    conn.commit()
    conn.close()
    return {"status": "success"}


# --- ONLINE ACCOUNTING & QUICKBOOKS ALTERNATIVE ENDPOINTS ---
@app.get("/api/accounting/summary")
def get_accounting_summary():
    conn = get_db()
    cursor = conn.cursor()

    # Total Income & Expense from transactions
    cursor.execute("SELECT type, SUM(amount) as total FROM finance_transactions GROUP BY type")
    tx_rows = cursor.fetchall()
    total_income = 0.0
    total_expenses = 0.0
    for r in tx_rows:
        if r["type"] == "income":
            total_income = float(r["total"] or 0.0)
        elif r["type"] == "expense":
            total_expenses = float(r["total"] or 0.0)

    # Outstanding Invoice Balances
    cursor.execute("SELECT SUM(balance_due) as unpaid FROM accounting_invoices WHERE status != 'paid'")
    unpaid_row = cursor.fetchone()
    unpaid_invoices = float(unpaid_row["unpaid"] or 0.0) if unpaid_row and unpaid_row["unpaid"] else 0.0

    conn.close()

    net_income = total_income - total_expenses

    return {
        "status": "success",
        "total_revenue": total_income,
        "total_expenses": total_expenses,
        "net_income": net_income,
        "unpaid_invoices": unpaid_invoices,
        "currency": "$"
    }


@app.get("/api/accounting/invoices")
def get_accounting_invoices(current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM accounting_invoices ORDER BY id DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/accounting/invoices")
def save_accounting_invoice(inv: AccountingInvoiceCreate, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM accounting_invoices WHERE invoice_number = ?", (inv.invoice_number,))
    existing = cursor.fetchone()

    if existing:
        cursor.execute("""
            UPDATE accounting_invoices SET
                status = ?, issue_date = ?, due_date = ?, client_name = ?,
                client_company = ?, client_email = ?, currency = ?, total_amount = ?,
                balance_due = ?, payment_instructions = ?, items_json = ?
            WHERE invoice_number = ?
        """, (
            inv.status, inv.issue_date, inv.due_date, inv.client_name,
            inv.client_company, inv.client_email, inv.currency, inv.total_amount,
            inv.balance_due, inv.payment_instructions, inv.items_json, inv.invoice_number
        ))
    else:
        cursor.execute("""
            INSERT INTO accounting_invoices (
                invoice_number, status, issue_date, due_date, client_name,
                client_company, client_email, currency, total_amount, balance_due,
                payment_instructions, items_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            inv.invoice_number, inv.status, inv.issue_date, inv.due_date, inv.client_name,
            inv.client_company, inv.client_email, inv.currency, inv.total_amount, inv.balance_due,
            inv.payment_instructions, inv.items_json
        ))

    conn.commit()
    conn.close()
    return {"status": "success", "invoice_number": inv.invoice_number}


@app.delete("/api/accounting/invoices/{invoice_number}")
def delete_accounting_invoice(invoice_number: str, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM accounting_invoices WHERE invoice_number = ?", (invoice_number,))
    conn.commit()
    conn.close()
    return {"status": "success", "invoice_number": invoice_number}


@app.get("/api/accounting/profile")
def get_accounting_profile(current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM accounting_profiles ORDER BY id DESC LIMIT 1")
    row = cursor.fetchone()
    conn.close()
    if row:
        d = dict(row)
        return {
            "name": d.get("name") or "Kavon A. Campbell",
            "title": d.get("title") or "Full Stack Developer & Systems Engineer",
            "company": d.get("company") or "Kavon Campbell Engineering",
            "email": d.get("email") or "kavonxcampbell@gmail.com",
            "phone": d.get("phone") or "(876) 374-0515",
            "address": d.get("address") or "Spanish Town, St. Catherine, Jamaica",
            "taxId": d.get("tax_id") or "TRN-284-918-341",
            "website": d.get("website") or "https://kavoncampbell.dev",
            "defaultHourlyRate": d.get("default_hourly_rate") or 75.0,
            "enableDefaultDeposit": bool(d.get("enable_default_deposit")),
            "defaultDepositAmount": d.get("default_deposit_amount") or 0.0,
            "bankName": d.get("bank_name") or "National Commercial Bank (NCB)",
            "accountName": d.get("account_name") or "Kavon Campbell",
            "accountNumber": d.get("account_number") or "402-991-8842",
            "routingNumber": d.get("routing_number") or "NCBJJMKN",
            "swiftBic": d.get("swift_bic") or "NCBJJMKNXXX",
            "paymentLink": d.get("payment_link") or "https://paypal.me/kavoncampbell",
            "notesDefault": d.get("notes_default") or "Payment is due within specified terms."
        }
    return {
        "name": "Kavon A. Campbell",
        "title": "Full Stack Developer & Systems Engineer",
        "company": "Kavon Campbell Engineering",
        "email": "kavonxcampbell@gmail.com",
        "phone": "(876) 374-0515",
        "address": "Spanish Town, St. Catherine, Jamaica",
        "taxId": "TRN-284-918-341",
        "website": "https://kavoncampbell.dev",
        "defaultHourlyRate": 75.0,
        "enableDefaultDeposit": False,
        "defaultDepositAmount": 0.0,
        "bankName": "National Commercial Bank (NCB)",
        "accountName": "Kavon Campbell",
        "accountNumber": "402-991-8842",
        "routingNumber": "NCBJJMKN",
        "swiftBic": "NCBJJMKNXXX",
        "paymentLink": "https://paypal.me/kavoncampbell",
        "notesDefault": "Payment is due within specified terms."
    }


@app.post("/api/accounting/profile")
def update_accounting_profile(p: AccountingProfileUpdate, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM accounting_profiles")
    cursor.execute("""
        INSERT INTO accounting_profiles (
            name, title, company, email, phone, address, bank_name,
            account_name, account_number, routing_number, swift_bic, payment_link,
            default_hourly_rate, enable_default_deposit, default_deposit_amount, notes_default
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        p.name, p.title or "", p.company or "", p.email or "", p.phone or "", p.address or "",
        p.bank_name or "", p.account_name or "", p.account_number or "", p.routing_number or "",
        p.swift_bic or "", p.payment_link or "", p.default_hourly_rate or 75.0,
        1 if p.enable_default_deposit else 0, p.default_deposit_amount or 0.0, p.notes_default or ""
    ))
    conn.commit()
    conn.close()
    return {"status": "success"}


@app.get("/api/conveyancing/consultations")
def get_conveyancing_consultations():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM conveyancing_consultations ORDER BY id DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/conveyancing/consultations")
def create_conveyancing_consultation(c: ConveyancingConsultationCreate):
    conn = get_db()
    cursor = conn.cursor()
    case_num = f"JAM-CONV-{int(time.time() * 1000) % 90000 + 10000}"
    cursor.execute("""
        INSERT INTO conveyancing_consultations (
            case_number, full_name, email, phone, diaspora_country, parish,
            service_needed, volume_folio, estimated_budget, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        case_num, c.full_name, c.email, c.phone or "", c.diaspora_country or "",
        c.parish or "", c.service_needed or "", c.volume_folio or "",
        c.estimated_budget or "", c.notes or ""
    ))
    conn.commit()
    conn.close()
    return {"status": "success", "case_number": case_num}


@app.get("/api/accounting/clients")
def get_accounting_clients(current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT client_id as id, client_id, name, company, email, phone, address, tax_id as taxId FROM accounting_clients ORDER BY id DESC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(r) for r in rows]


@app.post("/api/accounting/clients")
def save_accounting_client(c: AccountingClientCreate, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    c_id = c.client_id or f"client-{int(time.time() * 1000)}"
    
    cursor.execute("SELECT id FROM accounting_clients WHERE client_id = ? OR (email != '' AND email = ?)", (c_id, c.email))
    existing = cursor.fetchone()

    if existing:
        cursor.execute("""
            UPDATE accounting_clients SET
                name = ?, company = ?, email = ?, phone = ?, address = ?, tax_id = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (c.name, c.company or "", c.email or "", c.phone or "", c.address or "", c.tax_id or "", existing["id"]))
    else:
        cursor.execute("""
            INSERT INTO accounting_clients (client_id, name, company, email, phone, address, tax_id)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (c_id, c.name, c.company or "", c.email or "", c.phone or "", c.address or "", c.tax_id or ""))

    conn.commit()
    conn.close()

    try:
        create_database_backup()
    except Exception:
        pass

    return {
        "status": "success",
        "client": {
            "id": c_id,
            "client_id": c_id,
            "name": c.name,
            "company": c.company or "",
            "email": c.email or "",
            "phone": c.phone or "",
            "address": c.address or "",
            "taxId": c.tax_id or ""
        }
    }


@app.delete("/api/accounting/clients/{client_id}")
def delete_accounting_client(client_id: str, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("DELETE FROM accounting_clients WHERE client_id = ? OR id = ?", (client_id, client_id))
    conn.commit()
    conn.close()

    try:
        create_database_backup()
    except Exception:
        pass

    return {"status": "success", "client_id": client_id}


@app.get("/api/accounting/reports/pnl")
def get_pnl_report():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT category, type, SUM(amount) as cat_total FROM finance_transactions GROUP BY category, type")
    rows = cursor.fetchall()
    conn.close()

    income_by_category = {}
    expense_by_category = {}
    total_inc = 0.0
    total_exp = 0.0

    for r in rows:
        cat = r["category"]
        amt = float(r["cat_total"] or 0.0)
        if r["type"] == "income":
            income_by_category[cat] = amt
            total_inc += amt
        else:
            expense_by_category[cat] = amt
            total_exp += amt

    return {
        "gross_revenue": total_inc,
        "total_operating_expenses": total_exp,
        "net_operating_income": total_inc - total_exp,
        "income_breakdown": income_by_category,
        "expense_breakdown": expense_by_category
    }


# --- MONITORING ENDPOINTS ---
def get_cpu_temp() -> float:
    try:
        thermal_path = "/sys/class/thermal/thermal_zone0/temp"
        if os.path.exists(thermal_path):
            with open(thermal_path, "r") as f:
                temp_milli = float(f.read().strip())
                return round(temp_milli / 1000.0, 1)
        
        temps = psutil.sensors_temperatures()
        if temps:
            for sensor_name, entries in temps.items():
                if entries:
                    return round(entries[0].current, 1)
    except Exception:
        pass
    return 42.5


@app.get("/api/monitor/system")
def get_monitor_system():
    try:
        mem = psutil.virtual_memory()
        disk = psutil.disk_usage('/')
        boot = psutil.boot_time()
        uptime = round(time.time() - boot)
        
        return {
            "cpu_usage": round(psutil.cpu_percent(interval=None), 1),
            "cpu_cores": [round(c, 1) for c in psutil.cpu_percent(interval=None, percpu=True)],
            "ram_total_mb": round(mem.total / (1024 * 1024), 1),
            "ram_used_mb": round(mem.used / (1024 * 1024), 1),
            "ram_free_mb": round(mem.available / (1024 * 1024), 1),
            "ram_percent": round(mem.percent, 1),
            "disk_total_gb": round(disk.total / (1024 ** 3), 1),
            "disk_used_gb": round(disk.used / (1024 ** 3), 1),
            "disk_free_gb": round(disk.free / (1024 ** 3), 1),
            "disk_percent": round(disk.percent, 1),
            "cpu_temp_c": get_cpu_temp(),
            "uptime_seconds": uptime,
            "os": platform.system() or "Linux",
            "architecture": platform.machine() or "arm64"
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/monitor/network")
def get_monitor_network():
    try:
        net_io = psutil.net_io_counters()
        per_nic = psutil.net_io_counters(pernic=True)
        if_addrs = psutil.net_if_addrs()

        interfaces = []
        for nic, io in per_nic.items():
            ipv4 = ""
            if nic in if_addrs:
                for addr in if_addrs[nic]:
                    if str(addr.family) in ["AddressFamily.AF_INET", "2", "10"]:
                        ipv4 = addr.address
                        break

            interfaces.append({
                "interface": nic,
                "ip": ipv4 or "N/A",
                "bytes_sent_mb": round(io.bytes_sent / (1024 * 1024), 1),
                "bytes_recv_mb": round(io.bytes_recv / (1024 * 1024), 1),
                "packets_sent": io.packets_sent,
                "packets_recv": io.packets_recv,
                "errors": io.errin + io.errout,
                "drops": io.dropin + io.dropout
            })

        probes = [
            {"name": "Google DNS", "host": "8.8.8.8", "port": 53},
            {"name": "Cloudflare DNS", "host": "1.1.1.1", "port": 53}
        ]

        external_probes = []
        for probe in probes:
            start_t = time.time()
            status = "offline"
            latency_ms = 0.0
            try:
                s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
                s.settimeout(2.0)
                s.connect((probe["host"], probe["port"]))
                s.close()
                status = "online"
                latency_ms = round((time.time() - start_t) * 1000, 1)
            except Exception:
                latency_ms = round((time.time() - start_t) * 1000, 1)

            external_probes.append({
                "name": probe["name"],
                "target": probe["host"],
                "status": status,
                "latency_ms": latency_ms
            })

        return {
            "total_bytes_sent_mb": round(net_io.bytes_sent / (1024 * 1024), 1),
            "total_bytes_recv_mb": round(net_io.bytes_recv / (1024 * 1024), 1),
            "total_packets_sent": net_io.packets_sent,
            "total_packets_recv": net_io.packets_recv,
            "interfaces": interfaces,
            "external_probes": external_probes
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/monitor/containers")
def get_monitor_containers():
    sock_path = "/var/run/docker.sock"
    if not os.path.exists(sock_path):
        return {"status": "unavailable", "containers": []}

    try:
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        s.settimeout(3.0)
        s.connect(sock_path)
        s.sendall(b"GET /containers/json?all=1 HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        
        response = b""
        while True:
            data = s.recv(4096)
            if not data:
                break
            response += data
        s.close()

        parts = response.split(b"\r\n\r\n", 1)
        if len(parts) > 1:
            body = parts[1]
            lines = body.split(b"\r\n")
            clean_body = b""
            for line in lines:
                if len(line) > 0 and not (len(line) <= 8 and all(c in b"0123456789abcdefABCDEF" for c in line)):
                    clean_body += line
            
            raw_data = json.loads(clean_body.decode("utf-8", errors="ignore"))
            containers = []
            for item in raw_data:
                names = [n.lstrip("/") for n in item.get("Names", [])]
                ports = []
                for p in item.get("Ports", []):
                    if "PublicPort" in p:
                        ports.append(f"{p['PublicPort']}:{p['PrivatePort']}")
                
                containers.append({
                    "id": item.get("Id", "")[:12],
                    "name": names[0] if names else "unknown",
                    "image": item.get("Image", ""),
                    "status": item.get("Status", ""),
                    "state": item.get("State", ""),
                    "ports": ", ".join(ports) if ports else "Internal"
                })
            return {"status": "success", "containers": containers}
    except Exception as e:
        return {"status": "error", "message": str(e), "containers": []}


@app.get("/api/monitor/services")
def get_monitor_services():
    services_to_check = [
        {"name": "Portainer Web UI", "url": "http://portainer:9000"},
        {"name": "Kavon Frontend (Next.js)", "url": "http://kavon-web:3000"},
        {"name": "Kavon API (FastAPI)", "url": "http://127.0.0.1:8100/"}
    ]

    results = []
    for svc in services_to_check:
        start_time = time.time()
        status = "offline"
        latency_ms = 0.0
        try:
            req = urllib.request.Request(svc["url"], headers={"User-Agent": "HomelabMonitor/1.0"})
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                status_code = resp.getcode()
                if status_code in [200, 301, 302]:
                    status = "online"
                else:
                    status = f"HTTP {status_code}"
            latency_ms = round((time.time() - start_time) * 1000, 1)
        except Exception:
            latency_ms = round((time.time() - start_time) * 1000, 1)
            status = "offline"

        results.append({
            "name": svc["name"],
            "url": svc["url"],
            "status": status,
            "latency_ms": latency_ms
        })

    return {"services": results}


# Database Backup Endpoints
@app.post("/api/admin/backup")
def trigger_backup(current_user: dict = Depends(verify_auth_token)):
    try:
        target_file = create_database_backup()
        return {
            "status": "success",
            "filename": os.path.basename(target_file),
            "size_bytes": os.path.getsize(target_file),
            "created_at": datetime.now().isoformat()
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Backup failed: {str(e)}")


@app.get("/api/admin/backups")
def list_backups(current_user: dict = Depends(verify_auth_token)):
    if not os.path.exists(BACKUP_DIR):
        return {"backups": []}
    
    files = []
    for fname in sorted(os.listdir(BACKUP_DIR), reverse=True):
        if fname.endswith(".db"):
            fpath = os.path.join(BACKUP_DIR, fname)
            files.append({
                "filename": fname,
                "size_bytes": os.path.getsize(fpath),
                "modified_at": datetime.fromtimestamp(os.path.getmtime(fpath)).isoformat()
            })
    return {"backups": files}


# Project Endpoints
@app.get("/api/projects/", response_model=List[ProjectResponse])
def get_projects():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, title, description, image_url, project_url FROM projects ORDER BY id ASC")
    rows = cursor.fetchall()
    conn.close()
    return [dict(row) for row in rows]


@app.post("/api/projects/", response_model=ProjectResponse, status_code=201)
def create_project(project: ProjectCreate, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO projects (title, description, image_url, project_url) VALUES (?, ?, ?, ?)",
        (project.title, project.description, project.image_url, project.project_url)
    )
    conn.commit()
    new_id = cursor.lastrowid
    conn.close()

    try:
        create_database_backup()
    except Exception:
        pass

    return {
        "id": new_id,
        "title": project.title,
        "description": project.description,
        "image_url": project.image_url,
        "project_url": project.project_url
    }


@app.put("/api/projects/{project_id}", response_model=ProjectResponse)
def update_project(project_id: int, project: ProjectCreate, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM projects WHERE id = ?", (project_id,))
    if not cursor.fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    cursor.execute(
        "UPDATE projects SET title = ?, description = ?, image_url = ?, project_url = ? WHERE id = ?",
        (project.title, project.description, project.image_url, project.project_url, project_id)
    )
    conn.commit()
    conn.close()

    try:
        create_database_backup()
    except Exception:
        pass

    return {
        "id": project_id,
        "title": project.title,
        "description": project.description,
        "image_url": project.image_url,
        "project_url": project.project_url
    }


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: int, current_user: dict = Depends(verify_auth_token)):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id FROM projects WHERE id = ?", (project_id,))
    if not cursor.fetchone():
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    cursor.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()

    try:
        create_database_backup()
    except Exception:
        pass

    return {"message": "Project deleted successfully", "id": project_id}
