import os
import sqlite3
import platform
import hashlib
import psutil
from datetime import datetime
from fastapi import FastAPI, HTTPException, Header, Depends
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import List, Optional

DB_FILE = os.path.join(os.path.dirname(__file__), "projects.db")
BACKUP_DIR = os.path.join(os.path.dirname(__file__), "backups")

app = FastAPI(title="Kavon Portfolio API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def hash_password(password: str) -> str:
    return hashlib.sha256(f"kavon_salt_{password}".encode('utf-8')).hexdigest()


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
    conn.commit()

    # Seed admin user if not present
    cursor.execute("SELECT id FROM users WHERE username = ?", ("admin",))
    if not cursor.fetchone():
        admin_hash = hash_password("testing123")
        cursor.execute("INSERT INTO users (username, password_hash) VALUES (?, ?)", ("admin", admin_hash))
        conn.commit()

    # Seed initial projects if table is empty
    cursor.execute("SELECT COUNT(*) FROM projects")
    count = cursor.fetchone()[0]
    if count == 0:
        initial_projects = [
            (
                "Price Compare Pro",
                "Crowdsourced retail price comparison platform featuring a dual-framework Python backend (FastAPI for high-concurrency client APIs; Flask for administration tools) and an offline-first Android client with Celery & Redis task architecture.",
                "",
                "https://github.com/kavonxcampbell"
            ),
            (
                "Warehouse Works",
                "Secure role-based enterprise web application deployed for Kingston Wharves Limited (KWL) using Flask, SQLAlchemy, and MS SQL Server to automate daily cargo tracking and labor logging across shipping terminals.",
                "",
                "https://github.com/kavonxcampbell"
            ),
            (
                "Motor Vehicle Interchange System",
                "High-throughput full-stack logistics portal transforming paper-based logs into digital vehicle asset inspection workflows with Active Directory authentication and Fernet encryption.",
                "",
                "https://github.com/kavonxcampbell"
            ),
            (
                "Asterisk Telephony Analytics Engine",
                "Automated ETL and telephony analytics pipeline ingesting, cleaning, and normalizing over six months of Asterisk PBX Call Detail Records (CDRs) into interactive Pandas & Plotly dashboards.",
                "",
                "https://github.com/kavonxcampbell"
            )
        ]
        cursor.executemany(
            "INSERT INTO projects (title, description, image_url, project_url) VALUES (?, ?, ?, ?)",
            initial_projects
        )
        conn.commit()
    conn.close()

    # Create initial startup backup snapshot
    try:
        create_database_backup()
    except Exception as e:
        print(f"[BACKUP INIT ERROR] {e}")


init_db()


# Models
class LoginRequest(BaseModel):
    username: str
    password: str


class LoginResponse(BaseModel):
    status: str
    token: str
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


# Authentication Endpoint
@app.post("/api/auth/login", response_model=LoginResponse)
def login(credentials: LoginRequest):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT id, username, password_hash FROM users WHERE username = ?", (credentials.username,))
    user = cursor.fetchone()
    conn.close()

    if not user or user["password_hash"] != hash_password(credentials.password):
        raise HTTPException(status_code=401, detail="Invalid username or password")

    return {
        "status": "success",
        "token": f"kavon-token-{hash_password(credentials.username)}",
        "username": user["username"]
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


# Database Backup Endpoints
@app.post("/api/admin/backup")
def trigger_backup():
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
def list_backups():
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
def create_project(project: ProjectCreate):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO projects (title, description, image_url, project_url) VALUES (?, ?, ?, ?)",
        (project.title, project.description, project.image_url, project.project_url)
    )
    conn.commit()
    new_id = cursor.lastrowid
    conn.close()

    # Trigger backup on new project creation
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
def update_project(project_id: int, project: ProjectCreate):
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
def delete_project(project_id: int):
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
