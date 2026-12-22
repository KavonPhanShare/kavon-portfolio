import os
import re
import csv
import zipfile
from datetime import datetime
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from auth import verify_auth_token
from fastapi.responses import FileResponse
from pydantic import BaseModel
from migration_engine.core import (
    ConnectionConfig,
    TableAST,
    sanitize_json_value,
)
from migration_engine.manager import MigrationManager
from migration_engine.type_translator import TypeTranslator, CANONICAL_TYPES

router = APIRouter(
    prefix="/api/migration",
    tags=["Universal Database Migration"],
    dependencies=[Depends(verify_auth_token)],
)
manager = MigrationManager()

EXPORT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "exports"))
MAX_CSV_UPLOAD_BYTES = 25 * 1024 * 1024  # 25 MB limit
ALLOWED_EXPORT_EXTENSIONS = (".csv", ".db", ".sqlite", ".sqlite3")


def _resolve_export_path(filename: str) -> tuple[str, str]:
    """Sanitize a filename and verify the resolved path stays strictly inside EXPORT_DIR."""
    os.makedirs(EXPORT_DIR, exist_ok=True)
    base = os.path.basename((filename or "").replace("\\", "/")).strip()
    if not base or base in (".", ".."):
        raise HTTPException(status_code=400, detail="Invalid filename.")
    resolved = os.path.abspath(os.path.join(EXPORT_DIR, base))
    if not resolved.startswith(EXPORT_DIR + os.sep):
        raise HTTPException(status_code=400, detail="Access denied: invalid file path.")
    return base, resolved


class TestConnectionRequest(BaseModel):
    config: ConnectionConfig
    role: Optional[str] = "source"  # 'source' or 'target'


class InspectSchemaRequest(BaseModel):
    config: ConnectionConfig


class PreviewTransformationRequest(BaseModel):
    source_config: ConnectionConfig
    target_engine: str
    selected_tables: Optional[List[str]] = None
    sample_rows_limit: Optional[int] = 5


class StartMigrationRequest(BaseModel):
    source_config: ConnectionConfig
    target_config: ConnectionConfig
    selected_tables: Optional[List[str]] = None
    table_ast_overrides: Optional[List[TableAST]] = None
    drop_existing: bool = False
    batch_size: int = 5000


@router.post("/test-connection")
def test_connection(req: TestConnectionRequest):
    """Test connectivity to source or target database."""
    try:
        role = (req.role or "source").lower()
        success, last_err = manager.test_connection(req.config, role=role)
        if success:
            msg = "Connection succeeded!"
        else:
            msg = (
                f"Failed to connect: {last_err}"
                if last_err
                else "Failed to connect to database. Please check host, credentials, or network permissions."
            )
        return {
            "success": success,
            "engine": req.config.engine_type,
            "message": msg
        }
    except Exception as e:
        return {
            "success": False,
            "engine": req.config.engine_type,
            "message": f"Connection error: {str(e)}"
        }


@router.post("/inspect-schema")
def inspect_schema(req: InspectSchemaRequest):
    """Inspect catalogs, tables, columns, primary keys, and data types of source connection."""
    try:
        schema_ast = manager.inspect_schema(req.config)
        return {
            "success": True,
            "schema": schema_ast
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to inspect database schema: {str(e)}")


@router.post("/preview-transformation")
def preview_transformation(req: PreviewTransformationRequest):
    """Preview how schema and sample data will transform from source to target engine."""
    driver = manager.get_driver(req.source_config)
    try:
        driver.connect()
        if getattr(driver, "last_error", None):
            raise RuntimeError(driver.last_error)
        schema_ast = driver.inspect_schema()

        tables = schema_ast.tables
        if req.selected_tables:
            selected_set = set(req.selected_tables)
            tables = [t for t in schema_ast.tables if t.name in selected_set]

        sample_limit = max(0, min(int(req.sample_rows_limit or 5), 25))
        previews = []
        for table in tables:
            target_cols = []
            for col in table.columns:
                target_type_sql = TypeTranslator.canonical_to_target(req.target_engine, col)
                target_cols.append({
                    "name": col.name,
                    "canonical_type": col.data_type,
                    "source_raw_type": col.original_type,
                    "target_mapped_type": target_type_sql,
                    "length": col.length,
                    "precision": col.precision,
                    "scale": col.scale,
                    "nullable": col.nullable,
                    "primary_key": col.primary_key
                })

            raw_sample = []
            if sample_limit > 0:
                try:
                    raw_sample = driver.extract_data_batch(
                        table.name,
                        table.schema_name,
                        offset=0,
                        limit=sample_limit
                    )
                except Exception:
                    raw_sample = []

            safe_sample = [
                {str(k): sanitize_json_value(v) for k, v in row.items()}
                for row in raw_sample
            ]

            previews.append({
                "table_name": table.name,
                "schema_name": table.schema_name,
                "estimated_row_count": table.estimated_row_count,
                "columns": target_cols,
                "sample_rows": safe_sample
            })

        return {
            "success": True,
            "target_engine": req.target_engine,
            "canonical_types": CANONICAL_TYPES,
            "previews": previews
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Transformation preview failed: {str(e)}")
    finally:
        driver.close()


@router.post("/start")
def start_migration(req: StartMigrationRequest):
    """Start asynchronous cross-database migration job."""
    try:
        job = manager.start_migration(
            source_config=req.source_config,
            target_config=req.target_config,
            selected_tables=req.selected_tables,
            table_ast_overrides=req.table_ast_overrides,
            drop_existing=req.drop_existing,
            batch_size=req.batch_size
        )
        return {
            "success": True,
            "job_id": job.job_id,
            "status": job.status,
            "message": f"Migration job '{job.job_id}' started successfully."
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to start migration: {str(e)}")


@router.get("/jobs")
def list_migration_jobs():
    """List all recent migration jobs."""
    return {
        "jobs": manager.list_jobs()
    }


@router.get("/jobs/{job_id}")
def get_migration_job(job_id: str):
    """Get status, live log feed, and throughput metrics for a migration job."""
    job = manager.get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found.")
    return job


@router.post("/jobs/{job_id}/cancel")
def cancel_migration_job(job_id: str):
    """Cancel active migration job."""
    success = manager.cancel_job(job_id)
    if not success:
        raise HTTPException(status_code=404, detail=f"Job '{job_id}' not found or cannot be cancelled.")
    return {
        "success": True,
        "job_id": job_id,
        "message": "Migration cancellation request submitted."
    }


@router.post("/upload-csv")
async def upload_csv(file: UploadFile = File(...)):
    """Upload CSV file for database migration (size-limited & validated)."""
    orig_name = file.filename or ""
    if not orig_name.lower().endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are supported.")

    os.makedirs(EXPORT_DIR, exist_ok=True)
    clean_base = os.path.basename(orig_name.replace("\\", "/"))
    clean_base = re.sub(r"[^a-zA-Z0-9._-]", "_", clean_base)
    if not clean_base.lower().endswith(".csv"):
        clean_base += ".csv"

    safe_filename, target_path = _resolve_export_path(clean_base)

    # Read up to MAX_CSV_UPLOAD_BYTES + 1 to enforce size cap safely
    content = await file.read(MAX_CSV_UPLOAD_BYTES + 1)
    if len(content) > MAX_CSV_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="CSV file exceeds maximum 25 MB upload limit.")
    if len(content) == 0:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")

    # Verify the uploaded file parses as valid text CSV with headers
    try:
        decoded_sample = content[:65536].decode("utf-8-sig")
        first_line_reader = csv.reader(decoded_sample.splitlines())
        headers = next(first_line_reader, None)
        if not headers or not any(h.strip() for h in headers):
            raise ValueError("Missing CSV header columns.")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid CSV content: {str(e)}")

    with open(target_path, "wb") as f:
        f.write(content)

    return {
        "success": True,
        "filename": safe_filename,
        "filepath": safe_filename,
        "size_bytes": len(content),
        "message": f"Uploaded '{safe_filename}' successfully."
    }


@router.get("/exports")
def list_exports():
    """List all available exported CSV and SQLite files for download."""
    os.makedirs(EXPORT_DIR, exist_ok=True)
    files = []
    for fname in os.listdir(EXPORT_DIR):
        if fname.lower().endswith(ALLOWED_EXPORT_EXTENSIONS):
            fpath = os.path.join(EXPORT_DIR, fname)
            if not os.path.isfile(fpath):
                continue
            stat = os.stat(fpath)
            files.append({
                "filename": fname,
                "size_bytes": stat.st_size,
                "modified_at": datetime.fromtimestamp(stat.st_mtime).isoformat(),
                "download_url": f"/api/migration/download/{fname}"
            })
    files.sort(key=lambda x: x["modified_at"], reverse=True)
    return {"files": files}


@router.get("/download/{filename}")
def download_export(filename: str):
    """Download an exported CSV or SQLite file securely from EXPORT_DIR."""
    safe_filename, file_path = _resolve_export_path(filename)

    if not os.path.exists(file_path):
        # Allow case-insensitive match or omitting .csv extension for convenience
        matched_file = None
        for f in os.listdir(EXPORT_DIR):
            if f.lower() == safe_filename.lower() or f.lower() == f"{safe_filename.lower()}.csv":
                matched_file = f
                break
        if matched_file:
            safe_filename, file_path = _resolve_export_path(matched_file)
        else:
            raise HTTPException(status_code=404, detail=f"Export file '{safe_filename}' not found.")

    if not safe_filename.lower().endswith(ALLOWED_EXPORT_EXTENSIONS):
        raise HTTPException(status_code=403, detail="File type is not allowed for download.")

    media_type = "text/csv" if safe_filename.lower().endswith(".csv") else "application/octet-stream"
    return FileResponse(
        path=file_path,
        media_type=media_type,
        filename=safe_filename,
        headers={"X-Content-Type-Options": "nosniff"}
    )


@router.get("/download-all-zip")
def download_all_zip():
    """Package all exported CSV files into a single ZIP archive for bulk download."""
    os.makedirs(EXPORT_DIR, exist_ok=True)
    csv_files = [f for f in os.listdir(EXPORT_DIR) if f.lower().endswith(".csv")]
    if not csv_files:
        raise HTTPException(status_code=404, detail="No exported CSV files available to package.")

    zip_filename = "all_exported_tables.zip"
    _, zip_filepath = _resolve_export_path(zip_filename)

    with zipfile.ZipFile(zip_filepath, "w", zipfile.ZIP_DEFLATED) as zipf:
        for fname in sorted(csv_files):
            _, fpath = _resolve_export_path(fname)
            if os.path.isfile(fpath):
                zipf.write(fpath, arcname=fname)

    return FileResponse(
        path=zip_filepath,
        media_type="application/zip",
        filename=zip_filename,
        headers={"X-Content-Type-Options": "nosniff"}
    )


@router.delete("/exports/{filename}")
def delete_export(filename: str):
    """Delete an exported CSV or SQLite file."""
    safe_filename, file_path = _resolve_export_path(filename)
    if not safe_filename.lower().endswith(ALLOWED_EXPORT_EXTENSIONS):
        raise HTTPException(status_code=403, detail="Cannot delete unsupported file type.")
    if os.path.exists(file_path):
        os.remove(file_path)
        return {"success": True, "message": f"Deleted export file '{safe_filename}'"}
    raise HTTPException(status_code=404, detail="File not found")


@router.delete("/exports")
def clear_all_exports():
    """Clear all exported CSV and SQLite files."""
    os.makedirs(EXPORT_DIR, exist_ok=True)
    count = 0
    for fname in os.listdir(EXPORT_DIR):
        if fname.lower().endswith(ALLOWED_EXPORT_EXTENSIONS):
            _, fpath = _resolve_export_path(fname)
            if os.path.isfile(fpath):
                os.remove(fpath)
                count += 1
    return {"success": True, "message": f"Cleared {count} export file(s)"}
