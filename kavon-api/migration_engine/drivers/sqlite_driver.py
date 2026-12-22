import os
import re
import sqlite3
from typing import List, Dict, Any, Optional
from migration_engine.core import (
    BaseDatabaseDriver,
    ConnectionConfig,
    SchemaAST,
    TableAST,
    ColumnAST,
    coerce_value_for_canonical,
    quote_sql_ident,
)
from migration_engine.type_translator import TypeTranslator

API_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
EXPORT_DIR = os.path.abspath(os.path.join(API_ROOT, "exports"))


class SQLiteDriver(BaseDatabaseDriver):
    def __init__(self, config: ConnectionConfig):
        super().__init__(config)
        os.makedirs(EXPORT_DIR, exist_ok=True)
        raw_path = (config.sqlite_file_path or config.database or "projects.db").strip()
        self.db_path, self.artifact_name = self._resolve_safe_path(raw_path)
        self.conn = None
        self.last_error = None

    def _resolve_safe_path(self, raw_path: str):
        """
        Resolve a SQLite database file safely within kavon-api or kavon-api/exports,
        blocking directory traversal sequences.
        """
        safe_name = os.path.basename(raw_path.replace("\\", "/")) or "projects.db"
        if not safe_name.lower().endswith((".db", ".sqlite", ".sqlite3")):
            safe_name = f"{safe_name}.db"

        # Prefer existing DB in API_ROOT (e.g. projects.db) or EXPORT_DIR
        api_candidate = os.path.abspath(os.path.join(API_ROOT, safe_name))
        export_candidate = os.path.abspath(os.path.join(EXPORT_DIR, safe_name))

        if api_candidate.startswith(API_ROOT + os.sep) and os.path.exists(api_candidate):
            return api_candidate, None
        if export_candidate.startswith(EXPORT_DIR + os.sep) and os.path.exists(export_candidate):
            return export_candidate, safe_name

        # New target SQLite databases are created inside EXPORT_DIR so they can also be downloaded
        return export_candidate, safe_name

    def connect(self):
        try:
            parent = os.path.dirname(self.db_path)
            if parent:
                os.makedirs(parent, exist_ok=True)
            self.conn = sqlite3.connect(self.db_path, check_same_thread=False)
            self.conn.row_factory = sqlite3.Row
            self.last_error = None
        except Exception as e:
            self.last_error = str(e)
            self.conn = None

    def test_connection(self, role: str = "source") -> bool:
        try:
            if role == "source":
                if not os.path.exists(self.db_path):
                    self.last_error = f"SQLite source file not found: '{os.path.basename(self.db_path)}'"
                    return False
            self.connect()
            if not self.conn:
                raise RuntimeError(self.last_error or f"Unable to open SQLite file '{os.path.basename(self.db_path)}'")
            cursor = self.conn.cursor()
            cursor.execute("SELECT 1;")
            cursor.fetchone()
            return True
        except Exception as e:
            if not self.last_error:
                self.last_error = str(e)
            return False
        finally:
            self.close()

    @staticmethod
    def _parse_type_params(raw_type: str):
        length, prec, scale = None, None, None
        match = re.search(r"\((\d+)(?:\s*,\s*(\d+))?\)", raw_type or "")
        if match:
            first = int(match.group(1))
            if match.group(2) is not None:
                prec = first
                scale = int(match.group(2))
            else:
                length = first
        return length, prec, scale

    def inspect_schema(self) -> SchemaAST:
        if not os.path.exists(self.db_path):
            raise RuntimeError(f"SQLite source file '{os.path.basename(self.db_path)}' does not exist.")
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(self.last_error or f"Could not open SQLite database '{os.path.basename(self.db_path)}'")

        cursor = self.conn.cursor()
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name;")
        table_rows = cursor.fetchall()

        tables: List[TableAST] = []
        for trow in table_rows:
            table_name = trow["name"]
            q_table = quote_sql_ident(table_name, "double")

            cursor.execute(f"PRAGMA table_info({q_table});")
            col_rows = cursor.fetchall()

            columns: List[ColumnAST] = []
            pk_pairs = []
            for c in col_rows:
                c_name = c["name"]
                c_type_raw = c["type"] or "TEXT"
                pk_order = int(c["pk"] or 0)
                is_pk = pk_order > 0
                if is_pk:
                    pk_pairs.append((pk_order, c_name))

                length, prec, scale = self._parse_type_params(c_type_raw)
                canonical_type = TypeTranslator.raw_to_canonical("sqlite", c_type_raw)
                columns.append(ColumnAST(
                    name=c_name,
                    data_type=canonical_type,
                    original_type=c_type_raw,
                    length=length,
                    precision=prec,
                    scale=scale,
                    nullable=not bool(c["notnull"]),
                    primary_key=is_pk,
                    default_value=str(c["dflt_value"]) if c["dflt_value"] is not None else None
                ))

            pk_pairs.sort(key=lambda x: x[0])
            pks = [name for _, name in pk_pairs]

            cursor.execute(f"SELECT COUNT(*) as cnt FROM {q_table};")
            count = cursor.fetchone()["cnt"]

            tables.append(TableAST(
                name=table_name,
                schema_name="main",
                columns=columns,
                primary_keys=pks,
                estimated_row_count=count
            ))

        return SchemaAST(
            database_name=os.path.basename(self.db_path),
            engine_type="sqlite",
            schemas=["main"],
            tables=tables
        )

    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(self.last_error or "Not connected to SQLite")
        cursor = self.conn.cursor()
        q_table = quote_sql_ident(table_name, "double")
        cursor.execute(f"SELECT COUNT(*) as cnt FROM {q_table};")
        return cursor.fetchone()["cnt"]

    def extract_data_batch(self, table_name: str, schema_name: Optional[str] = None, offset: int = 0, limit: int = 5000) -> List[Dict[str, Any]]:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(self.last_error or "Not connected to SQLite")
        cursor = self.conn.cursor()
        q_table = quote_sql_ident(table_name, "double")
        try:
            cursor.execute(f"SELECT * FROM {q_table} ORDER BY rowid LIMIT ? OFFSET ?;", (limit, offset))
        except sqlite3.OperationalError:
            # Fallback for WITHOUT ROWID tables
            cursor.execute(f"SELECT * FROM {q_table} LIMIT ? OFFSET ?;", (limit, offset))
        rows = cursor.fetchall()
        return [dict(r) for r in rows]

    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(self.last_error or "Not connected to SQLite")
        cursor = self.conn.cursor()

        q_table = quote_sql_ident(table_ast.name, "double")
        if drop_if_exists:
            cursor.execute(f"DROP TABLE IF EXISTS {q_table};")

        pk_cols = table_ast.primary_keys or [c.name for c in table_ast.columns if c.primary_key]
        single_pk = len(pk_cols) == 1

        col_defs = []
        for col in table_ast.columns:
            target_type = TypeTranslator.canonical_to_target("sqlite", col)
            is_this_pk = col.name in pk_cols
            pk_str = " PRIMARY KEY" if (is_this_pk and single_pk) else ""
            # SQLite only allows AUTOINCREMENT on an INTEGER PRIMARY KEY column
            auto_str = " AUTOINCREMENT" if (col.auto_increment and is_this_pk and single_pk and target_type == "INTEGER") else ""
            null_str = " NOT NULL" if (not col.nullable and not (is_this_pk and single_pk)) else ""
            col_defs.append(f"{quote_sql_ident(col.name, 'double')} {target_type}{pk_str}{auto_str}{null_str}")

        if len(pk_cols) > 1:
            pk_joined = ", ".join([quote_sql_ident(k, "double") for k in pk_cols])
            col_defs.append(f"PRIMARY KEY ({pk_joined})")

        query = f"CREATE TABLE IF NOT EXISTS {q_table} (\n  " + ",\n  ".join(col_defs) + "\n);"
        cursor.execute(query)
        self.conn.commit()

    def insert_data_batch(self, table_ast: TableAST, rows: List[Dict[str, Any]]) -> int:
        if not rows:
            return 0
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(self.last_error or "Not connected to SQLite")

        cursor = self.conn.cursor()
        q_table = quote_sql_ident(table_ast.name, "double")

        col_map = {col.name: col for col in table_ast.columns}
        col_names = [col.name for col in table_ast.columns if any(col.name in r for r in rows[:5])]
        if not col_names:
            col_names = [col.name for col in table_ast.columns] or list(rows[0].keys())

        cols_str = ", ".join([quote_sql_ident(c, "double") for c in col_names])
        placeholders = ", ".join(["?"] * len(col_names))
        query = f"INSERT INTO {q_table} ({cols_str}) VALUES ({placeholders});"

        param_list = []
        for r in rows:
            row_vals = []
            for c in col_names:
                c_type = col_map[c].data_type if c in col_map else "TEXT"
                row_vals.append(coerce_value_for_canonical(r.get(c), c_type, "sqlite"))
            param_list.append(row_vals)

        try:
            cursor.executemany(query, param_list)
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise
        return len(rows)

    def get_output_artifact(self, table_ast: TableAST) -> Optional[str]:
        if self.artifact_name and os.path.exists(self.db_path):
            return self.artifact_name
        return None

    def close(self):
        if self.conn:
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None
