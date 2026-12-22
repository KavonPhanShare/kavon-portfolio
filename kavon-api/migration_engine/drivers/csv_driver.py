import os
import re
import csv
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.mime.base import MIMEBase
from email import encoders
from typing import List, Dict, Any, Optional
from migration_engine.core import (
    BaseDatabaseDriver,
    ConnectionConfig,
    SchemaAST,
    TableAST,
    ColumnAST,
    coerce_value_for_canonical,
)

EXPORT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "exports"))


def _safe_csv_filename(name: str) -> str:
    base = os.path.basename((name or "export_data.csv").replace("\\", "/")).strip()
    base = re.sub(r"[^a-zA-Z0-9._-]", "_", base)
    if not base.lower().endswith(".csv"):
        base = f"{base}.csv"
    return base


class CSVDriver(BaseDatabaseDriver):
    def __init__(self, config: ConnectionConfig):
        super().__init__(config)
        os.makedirs(EXPORT_DIR, exist_ok=True)
        raw_name = config.sqlite_file_path or config.database or "export_data.csv"
        safe_name = _safe_csv_filename(raw_name)
        resolved = os.path.abspath(os.path.join(EXPORT_DIR, safe_name))
        if not resolved.startswith(EXPORT_DIR + os.sep):
            raise ValueError("Invalid CSV file path.")
        self.csv_path = resolved
        self.recipient_email = (config.user or "").strip()
        self.delimiter = ","
        self.last_error = None

    def connect(self):
        os.makedirs(EXPORT_DIR, exist_ok=True)
        self.last_error = None

    def test_connection(self, role: str = "source") -> bool:
        try:
            os.makedirs(EXPORT_DIR, exist_ok=True)
            if role == "source":
                if not os.path.exists(self.csv_path):
                    self.last_error = f"CSV source file not found in exports: '{os.path.basename(self.csv_path)}'. Please upload a CSV file first."
                    return False
                with open(self.csv_path, mode="r", encoding="utf-8-sig", errors="replace") as f:
                    reader = csv.reader(f, delimiter=self.delimiter)
                    headers = next(reader, None)
                    if not headers:
                        self.last_error = f"CSV file '{os.path.basename(self.csv_path)}' is empty or missing headers."
                        return False
                return True
            else:
                # Target CSV directory must be writable
                if not os.access(EXPORT_DIR, os.W_OK):
                    self.last_error = "Exports directory is not writable."
                    return False
                return True
        except Exception as e:
            self.last_error = str(e)
            return False

    def inspect_schema(self) -> SchemaAST:
        if not os.path.exists(self.csv_path):
            raise RuntimeError(
                f"CSV source file '{os.path.basename(self.csv_path)}' was not found. Upload a CSV file in Step 1 first."
            )

        table_name = os.path.splitext(os.path.basename(self.csv_path))[0] or "csv_import"
        columns: List[ColumnAST] = []
        est_rows = 0

        with open(self.csv_path, mode="r", encoding="utf-8-sig", errors="replace", newline="") as f:
            reader = csv.reader(f, delimiter=self.delimiter)
            headers = next(reader, None)
            if not headers:
                raise RuntimeError(f"CSV file '{os.path.basename(self.csv_path)}' has no header row.")

            sample_rows: List[List[str]] = []
            for row in reader:
                est_rows += 1
                if len(sample_rows) < 100:
                    sample_rows.append(row)

        for idx, h in enumerate(headers):
            col_name = h.strip() or f"column_{idx + 1}"
            col_values = [r[idx] for r in sample_rows if idx < len(r)]
            inferred_type, max_len, has_null = self._infer_column_type(col_values)

            columns.append(ColumnAST(
                name=col_name,
                data_type=inferred_type,
                original_type="CSV String",
                length=max(max_len, 255) if inferred_type == "VARCHAR" else None,
                nullable=has_null or (idx != 0),
                primary_key=(idx == 0 and not has_null)
            ))

        pks = [c.name for c in columns if c.primary_key]

        return SchemaAST(
            database_name=os.path.basename(self.csv_path),
            engine_type="csv",
            schemas=["default"],
            tables=[
                TableAST(
                    name=table_name,
                    schema_name="default",
                    columns=columns,
                    primary_keys=pks,
                    estimated_row_count=est_rows
                )
            ]
        )

    @staticmethod
    def _infer_single_value_type(val: str) -> str:
        v = val.strip()
        low = v.lower()
        if low in ("true", "false"):
            return "BOOLEAN"
        try:
            iv = int(v)
            return "BIGINT" if abs(iv) > 2147483647 else "INTEGER"
        except ValueError:
            pass
        try:
            float(v)
            return "DECIMAL"
        except ValueError:
            pass
        # ISO / common date-time patterns: YYYY-MM-DD or YYYY/MM/DD
        if re.match(r"^\d{4}[-/]\d{2}[-/]\d{2}([ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$", v):
            return "DATETIME"
        if len(v) > 500:
            return "TEXT"
        return "VARCHAR"

    def _infer_column_type(self, values: List[str]):
        non_empty = [v for v in values if v is not None and v.strip() != ""]
        has_null = len(non_empty) < len(values)
        max_len = max((len(v) for v in non_empty), default=0)

        if not non_empty:
            return "VARCHAR", 255, True

        seen_types = {self._infer_single_value_type(v) for v in non_empty}
        if len(seen_types) == 1:
            return next(iter(seen_types)), max_len, has_null
        if seen_types <= {"INTEGER", "BIGINT"}:
            return "BIGINT", max_len, has_null
        if seen_types <= {"INTEGER", "BIGINT", "DECIMAL"}:
            return "DECIMAL", max_len, has_null
        if "TEXT" in seen_types or max_len > 500:
            return "TEXT", max_len, has_null
        return "VARCHAR", max_len, has_null

    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        if not os.path.exists(self.csv_path):
            raise RuntimeError(f"CSV source file '{os.path.basename(self.csv_path)}' not found.")
        with open(self.csv_path, mode="r", encoding="utf-8-sig", errors="replace", newline="") as f:
            reader = csv.reader(f, delimiter=self.delimiter)
            next(reader, None)  # skip header
            return sum(1 for _ in reader)

    def extract_data_batch(self, table_name: str, schema_name: Optional[str] = None, offset: int = 0, limit: int = 5000) -> List[Dict[str, Any]]:
        if not os.path.exists(self.csv_path):
            return []

        results = []
        with open(self.csv_path, mode="r", encoding="utf-8-sig", errors="replace", newline="") as f:
            reader = csv.DictReader(f, delimiter=self.delimiter)
            for idx, row in enumerate(reader):
                if idx < offset:
                    continue
                if len(results) >= limit:
                    break
                # Clean up None keys from trailing commas and strip header names
                cleaned = {(k.strip() if isinstance(k, str) else f"col_{i}"): v for i, (k, v) in enumerate(row.items()) if k is not None}
                results.append(cleaned)
        return results

    def _target_file_for_table(self, table_ast: TableAST) -> str:
        fname = _safe_csv_filename(f"{table_ast.name}.csv")
        target = os.path.abspath(os.path.join(EXPORT_DIR, fname))
        if not target.startswith(EXPORT_DIR + os.sep):
            raise ValueError("Invalid target CSV path.")
        return target

    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        target_file = self._target_file_for_table(table_ast)

        if drop_if_exists or not os.path.exists(target_file) or os.path.getsize(target_file) == 0:
            headers = [c.name for c in table_ast.columns]
            with open(target_file, mode="w", newline="", encoding="utf-8") as f:
                writer = csv.writer(f)
                writer.writerow(headers)

    def insert_data_batch(self, table_ast: TableAST, rows: List[Dict[str, Any]]) -> int:
        if not rows:
            return 0
        target_file = self._target_file_for_table(table_ast)

        col_map = {c.name: c for c in table_ast.columns}
        headers = [c.name for c in table_ast.columns] or list(rows[0].keys())
        file_exists = os.path.exists(target_file) and os.path.getsize(target_file) > 0

        with open(target_file, mode="a", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            if not file_exists:
                writer.writerow(headers)
            for r in rows:
                out_row = []
                for h in headers:
                    c_type = col_map[h].data_type if h in col_map else "TEXT"
                    val = coerce_value_for_canonical(r.get(h), c_type, "csv")
                    out_row.append("" if val is None else val)
                writer.writerow(out_row)

        return len(rows)

    def finalize_table(self, table_ast: TableAST) -> Optional[str]:
        """Dispatch exported CSV by email once per table (if recipient configured and <= 10MB)."""
        target_file = self._target_file_for_table(table_ast)
        if not os.path.exists(target_file):
            return None

        if self.recipient_email and "@" in self.recipient_email:
            file_size_bytes = os.path.getsize(target_file)
            max_email_bytes = 10 * 1024 * 1024  # 10 MB
            if file_size_bytes > max_email_bytes:
                return (
                    f"Email skipped for '{os.path.basename(target_file)}' "
                    f"({round(file_size_bytes / (1024 * 1024), 2)} MB exceeds 10 MB attachment limit); use direct download."
                )
            ok, msg = self._send_email_attachment(target_file, self.recipient_email)
            return msg
        return None

    def get_output_artifact(self, table_ast: TableAST) -> Optional[str]:
        target_file = self._target_file_for_table(table_ast)
        if os.path.exists(target_file):
            return os.path.basename(target_file)
        return None

    def _send_email_attachment(self, file_path: str, recipient: str):
        """Send CSV attachment via configured SMTP server; report clearly if SMTP is unavailable."""
        smtp_host = os.environ.get("SMTP_HOST", "").strip()
        smtp_port = int(os.environ.get("SMTP_PORT", "587"))
        smtp_user = os.environ.get("SMTP_USER", "").strip()
        smtp_pass = os.environ.get("SMTP_PASSWORD", "").strip()
        smtp_from = os.environ.get("SMTP_FROM", smtp_user or "migration-system@portfolio.local")
        smtp_tls = os.environ.get("SMTP_USE_TLS", "true").lower() != "false"

        filename = os.path.basename(file_path)
        file_size_mb = round(os.path.getsize(file_path) / (1024 * 1024), 2)

        if not smtp_host:
            return False, (
                f"CSV '{filename}' saved for download. Email dispatch to '{recipient}' skipped "
                f"(configure SMTP_HOST/SMTP_USER/SMTP_PASSWORD env vars to enable outbound email)."
            )

        try:
            msg = MIMEMultipart()
            msg["From"] = smtp_from
            msg["To"] = recipient
            msg["Subject"] = f"Exported Database CSV: {filename} ({file_size_mb} MB)"
            body = (
                f"Hello,\n\nYour database export table '{filename}' ({file_size_mb} MB) "
                f"is attached to this email.\n\nUniversal DB Migration System"
            )
            msg.attach(MIMEText(body, "plain"))

            with open(file_path, "rb") as attachment:
                part = MIMEBase("application", "octet-stream")
                part.set_payload(attachment.read())
                encoders.encode_base64(part)
                part.add_header("Content-Disposition", f'attachment; filename="{filename}"')
                msg.attach(part)

            with smtplib.SMTP(smtp_host, smtp_port, timeout=10) as server:
                if smtp_tls:
                    server.starttls()
                if smtp_user and smtp_pass:
                    server.login(smtp_user, smtp_pass)
                server.sendmail(smtp_from, [recipient], msg.as_string())

            return True, f"Emailed '{filename}' ({file_size_mb} MB) to '{recipient}'."
        except Exception as e:
            return False, f"CSV '{filename}' saved for download, but SMTP dispatch to '{recipient}' failed: {str(e)}"

    def close(self):
        pass
