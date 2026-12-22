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


class MySQLDriver(BaseDatabaseDriver):
    def __init__(self, config: ConnectionConfig):
        super().__init__(config)
        self.conn = None
        self.last_error = None

    def connect(self):
        try:
            import pymysql
            self.conn = pymysql.connect(
                host=self.config.host or "localhost",
                port=self.config.port or 3306,
                user=self.config.user or "root",
                password=self.config.password or "",
                database=self.config.database or "mysql",
                charset="utf8mb4",
                cursorclass=pymysql.cursors.DictCursor,
                connect_timeout=5
            )
            self.last_error = None
        except Exception as e:
            self.last_error = str(e)
            self.conn = None

    def test_connection(self, role: str = "source") -> bool:
        try:
            self.connect()
            if not self.conn:
                raise RuntimeError(self.last_error or "Unable to connect to MySQL database.")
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

    def inspect_schema(self) -> SchemaAST:
        if not self.conn:
            self.connect()
        db_name = self.config.database or "mysql"

        if not self.conn:
            raise RuntimeError(
                f"Could not connect to MySQL database '{db_name}' at {self.config.host}:{self.config.port or 3306}: {self.last_error}"
            )

        cursor = self.conn.cursor()
        cursor.execute(
            """
            SELECT TABLE_NAME AS table_name
            FROM information_schema.tables
            WHERE table_schema = %s AND table_type = 'BASE TABLE'
            ORDER BY TABLE_NAME;
            """,
            (db_name,)
        )
        tbl_rows = cursor.fetchall()

        tables: List[TableAST] = []
        for trow in tbl_rows:
            table_name = trow["table_name"] if isinstance(trow, dict) else trow[0]
            cursor.execute(
                """
                SELECT COLUMN_NAME AS column_name,
                       DATA_TYPE AS data_type,
                       CHARACTER_MAXIMUM_LENGTH AS character_maximum_length,
                       NUMERIC_PRECISION AS numeric_precision,
                       NUMERIC_SCALE AS numeric_scale,
                       IS_NULLABLE AS is_nullable,
                       COLUMN_KEY AS column_key,
                       EXTRA AS extra,
                       COLUMN_DEFAULT AS column_default
                FROM information_schema.columns
                WHERE table_schema = %s AND table_name = %s
                ORDER BY ORDINAL_POSITION;
                """,
                (db_name, table_name)
            )
            col_rows = cursor.fetchall()

            columns: List[ColumnAST] = []
            pks: List[str] = []
            for col in col_rows:
                c_name = col["column_name"]
                raw_type = col["data_type"]
                length = col["character_maximum_length"]
                prec = col["numeric_precision"]
                scale = col["numeric_scale"]
                nullable = col["is_nullable"] == "YES"
                is_pk = (col.get("column_key") or "").upper() == "PRI"
                is_auto = "auto_increment" in (col.get("extra") or "").lower()
                if is_pk:
                    pks.append(c_name)

                canonical_type = TypeTranslator.raw_to_canonical("mysql", raw_type)
                columns.append(ColumnAST(
                    name=c_name,
                    data_type=canonical_type,
                    original_type=raw_type,
                    length=int(length) if length and int(length) > 0 else None,
                    precision=int(prec) if prec and int(prec) > 0 else None,
                    scale=int(scale) if scale is not None and int(scale) >= 0 else None,
                    nullable=nullable,
                    primary_key=is_pk,
                    auto_increment=is_auto,
                    default_value=str(col["column_default"]) if col.get("column_default") is not None else None
                ))

            try:
                row_cnt = self.count_table_rows(table_name, db_name)
            except Exception:
                row_cnt = 0

            tables.append(TableAST(
                name=table_name,
                schema_name=db_name,
                columns=columns,
                primary_keys=pks,
                estimated_row_count=row_cnt
            ))

        return SchemaAST(
            database_name=db_name,
            engine_type="mysql",
            schemas=[db_name],
            tables=tables
        )

    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        db = schema_name or self.config.database or "mysql"
        cursor = self.conn.cursor()
        q_db = quote_sql_ident(db, "backtick")
        q_table = quote_sql_ident(table_name, "backtick")
        cursor.execute(f"SELECT COUNT(*) AS cnt FROM {q_db}.{q_table};")
        res = cursor.fetchone()
        return res["cnt"] if isinstance(res, dict) else res[0]

    def extract_data_batch(self, table_name: str, schema_name: Optional[str] = None, offset: int = 0, limit: int = 5000) -> List[Dict[str, Any]]:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        db = schema_name or self.config.database or "mysql"
        cursor = self.conn.cursor()
        q_db = quote_sql_ident(db, "backtick")
        q_table = quote_sql_ident(table_name, "backtick")
        cursor.execute(f"SELECT * FROM {q_db}.{q_table} LIMIT %s OFFSET %s;", (limit, offset))
        return list(cursor.fetchall())

    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        db = self.config.database or table_ast.schema_name or "mysql"
        cursor = self.conn.cursor()
        q_db = quote_sql_ident(db, "backtick")
        q_table = quote_sql_ident(table_ast.name, "backtick")

        try:
            if drop_if_exists:
                cursor.execute(f"DROP TABLE IF EXISTS {q_db}.{q_table};")

            pk_cols = table_ast.primary_keys or [c.name for c in table_ast.columns if c.primary_key]
            col_defs = []
            for col in table_ast.columns:
                target_type = TypeTranslator.canonical_to_target("mysql", col)
                null_str = " NOT NULL" if (not col.nullable or col.name in pk_cols) else ""
                col_defs.append(f"{quote_sql_ident(col.name, 'backtick')} {target_type}{null_str}")

            if pk_cols:
                pk_joined = ", ".join([quote_sql_ident(k, "backtick") for k in pk_cols])
                col_defs.append(f"PRIMARY KEY ({pk_joined})")

            query = (
                f"CREATE TABLE IF NOT EXISTS {q_db}.{q_table} (\n  "
                + ",\n  ".join(col_defs)
                + "\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;"
            )
            cursor.execute(query)
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise

    def insert_data_batch(self, table_ast: TableAST, rows: List[Dict[str, Any]]) -> int:
        if not rows:
            return 0
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")

        db = self.config.database or table_ast.schema_name or "mysql"
        cursor = self.conn.cursor()
        q_db = quote_sql_ident(db, "backtick")
        q_table = quote_sql_ident(table_ast.name, "backtick")

        col_map = {col.name: col for col in table_ast.columns}
        col_names = [col.name for col in table_ast.columns if any(col.name in r for r in rows[:5])]
        if not col_names:
            col_names = [col.name for col in table_ast.columns] or list(rows[0].keys())

        cols_str = ", ".join([quote_sql_ident(c, "backtick") for c in col_names])
        placeholders = ", ".join(["%s"] * len(col_names))
        query = f"INSERT INTO {q_db}.{q_table} ({cols_str}) VALUES ({placeholders});"

        param_list = []
        for r in rows:
            row_vals = []
            for c in col_names:
                c_type = col_map[c].data_type if c in col_map else "TEXT"
                row_vals.append(coerce_value_for_canonical(r.get(c), c_type, "mysql"))
            param_list.append(row_vals)

        try:
            cursor.executemany(query, param_list)
            self.conn.commit()
        except Exception:
            self.conn.rollback()
            raise
        return len(rows)

    def close(self):
        if self.conn:
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None
