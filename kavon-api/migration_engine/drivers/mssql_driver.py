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


class SQLServerDriver(BaseDatabaseDriver):
    def __init__(self, config: ConnectionConfig):
        super().__init__(config)
        self.conn = None
        self.driver_kind: str = "pymssql"
        self.last_error = None

    @property
    def _placeholder(self) -> str:
        return "?" if self.driver_kind == "pyodbc" else "%s"

    def connect(self):
        errs = []
        if not self.config.connection_string:
            try:
                import pymssql
                kwargs = {
                    "server": self.config.host or "localhost",
                    "user": self.config.user or "",
                    "password": self.config.password or "",
                    "database": self.config.database or "master",
                    "as_dict": False,
                    "login_timeout": 5
                }
                if self.config.port and self.config.port != 0:
                    kwargs["port"] = str(self.config.port)

                self.conn = pymssql.connect(**kwargs)
                self.driver_kind = "pymssql"
                self.last_error = None
                return
            except Exception as e:
                errs.append(f"pymssql error: {str(e)}")

        try:
            import pyodbc
            if self.config.connection_string:
                conn_str = self.config.connection_string
            else:
                port_str = f",{self.config.port}" if (self.config.port and self.config.port != 0) else ""
                conn_str = (
                    f"DRIVER={{ODBC Driver 17 for SQL Server}};"
                    f"SERVER={self.config.host}{port_str};"
                    f"DATABASE={self.config.database or 'master'};"
                    f"UID={self.config.user};PWD={self.config.password}"
                )
            self.conn = pyodbc.connect(conn_str, timeout=5)
            self.driver_kind = "pyodbc"
            self.last_error = None
            return
        except Exception as e:
            errs.append(f"pyodbc error: {str(e)}")

        self.last_error = " | ".join(errs)
        self.conn = None

    def test_connection(self, role: str = "source") -> bool:
        try:
            self.connect()
            if not self.conn:
                raise RuntimeError(self.last_error or "Unable to connect to SQL Server database.")
            cursor = self.conn.cursor()
            cursor.execute("SELECT 1 AS test;")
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
        if not self.conn:
            raise RuntimeError(
                f"Could not connect to SQL Server database '{self.config.database}' at {self.config.host}:{self.config.port or 1433}: {self.last_error}"
            )

        cursor = self.conn.cursor()
        schema_filter = self.config.schema or "dbo"
        ph = self._placeholder

        # Aggregate partitions so partitioned tables are not duplicated
        query_tables = f"""
            SELECT
                t.name AS table_name,
                s.name AS schema_name,
                SUM(p.rows) AS estimated_rows
            FROM sys.tables t
            INNER JOIN sys.schemas s ON t.schema_id = s.schema_id
            INNER JOIN sys.indexes i ON t.object_id = i.object_id AND i.index_id < 2
            INNER JOIN sys.partitions p ON i.object_id = p.object_id AND i.index_id = p.index_id
            WHERE s.name = {ph}
            GROUP BY t.name, s.name
            ORDER BY t.name;
        """
        cursor.execute(query_tables, (schema_filter,))
        tbl_rows = cursor.fetchall()

        tables: List[TableAST] = []
        for trow in tbl_rows:
            table_name = trow["table_name"] if isinstance(trow, dict) else trow[0]
            est_rows = int((trow["estimated_rows"] if isinstance(trow, dict) else trow[2]) or 0)

            # Inspect primary keys
            pk_query = f"""
                SELECT kcu.COLUMN_NAME
                FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS tc
                JOIN INFORMATION_SCHEMA.KEY_COLUMN_USAGE kcu
                  ON tc.CONSTRAINT_NAME = kcu.CONSTRAINT_NAME
                 AND tc.TABLE_SCHEMA = kcu.TABLE_SCHEMA
                WHERE tc.CONSTRAINT_TYPE = 'PRIMARY KEY'
                  AND tc.TABLE_SCHEMA = {ph}
                  AND tc.TABLE_NAME = {ph}
                ORDER BY kcu.ORDINAL_POSITION;
            """
            cursor.execute(pk_query, (schema_filter, table_name))
            pks = [r[0] if not isinstance(r, dict) else r["COLUMN_NAME"] for r in cursor.fetchall()]
            pk_set = set(pks)

            col_query = f"""
                SELECT
                    c.COLUMN_NAME,
                    c.DATA_TYPE,
                    c.CHARACTER_MAXIMUM_LENGTH,
                    c.NUMERIC_PRECISION,
                    c.NUMERIC_SCALE,
                    c.IS_NULLABLE,
                    c.COLUMN_DEFAULT
                FROM INFORMATION_SCHEMA.COLUMNS c
                WHERE c.TABLE_SCHEMA = {ph} AND c.TABLE_NAME = {ph}
                ORDER BY c.ORDINAL_POSITION;
            """
            cursor.execute(col_query, (schema_filter, table_name))
            col_rows = cursor.fetchall()

            columns: List[ColumnAST] = []
            for c in col_rows:
                c_name = c["COLUMN_NAME"] if isinstance(c, dict) else c[0]
                raw_type = c["DATA_TYPE"] if isinstance(c, dict) else c[1]
                length = c["CHARACTER_MAXIMUM_LENGTH"] if isinstance(c, dict) else c[2]
                prec = c["NUMERIC_PRECISION"] if isinstance(c, dict) else c[3]
                scale = c["NUMERIC_SCALE"] if isinstance(c, dict) else c[4]
                nullable = (c["IS_NULLABLE"] if isinstance(c, dict) else c[5]) == "YES"
                default_val = c["COLUMN_DEFAULT"] if isinstance(c, dict) else c[6]

                canonical_type = TypeTranslator.raw_to_canonical("mssql", raw_type)
                columns.append(ColumnAST(
                    name=c_name,
                    data_type=canonical_type,
                    original_type=raw_type,
                    length=int(length) if length and int(length) > 0 else None,
                    precision=int(prec) if prec and int(prec) > 0 else None,
                    scale=int(scale) if scale is not None and int(scale) >= 0 else None,
                    nullable=nullable,
                    primary_key=(c_name in pk_set),
                    default_value=str(default_val) if default_val is not None else None
                ))

            tables.append(TableAST(
                name=table_name,
                schema_name=schema_filter,
                columns=columns,
                primary_keys=pks,
                estimated_row_count=est_rows
            ))

        return SchemaAST(
            database_name=self.config.database or "SQLServerDB",
            engine_type="mssql",
            schemas=[schema_filter],
            tables=tables
        )

    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = schema_name or self.config.schema or "dbo"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "bracket")
        q_table = quote_sql_ident(table_name, "bracket")
        cursor.execute(f"SELECT COUNT(*) AS total_count FROM {q_schema}.{q_table};")
        res = cursor.fetchone()
        if isinstance(res, dict):
            return int(res.get("total_count", 0))
        return int(res[0]) if res else 0

    def extract_data_batch(self, table_name: str, schema_name: Optional[str] = None, offset: int = 0, limit: int = 5000) -> List[Dict[str, Any]]:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = schema_name or self.config.schema or "dbo"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "bracket")
        q_table = quote_sql_ident(table_name, "bracket")
        ph = self._placeholder
        query = (
            f"SELECT * FROM {q_schema}.{q_table} "
            f"ORDER BY (SELECT NULL) OFFSET {ph} ROWS FETCH NEXT {ph} ROWS ONLY;"
        )
        cursor.execute(query, (int(offset), int(limit)))
        rows = cursor.fetchall()
        if not rows:
            return []
        if isinstance(rows[0], dict):
            return rows
        cols = [col[0] for col in cursor.description]
        return [dict(zip(cols, r)) for r in rows]

    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = self.config.schema or "dbo"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "bracket")
        q_table = quote_sql_ident(table_ast.name, "bracket")
        obj_literal = f"{q_schema}.{q_table}".replace("'", "''")

        try:
            if schema and schema.lower() != "dbo":
                safe_schema_lit = schema.replace("'", "''")
                cursor.execute(
                    f"IF NOT EXISTS (SELECT * FROM sys.schemas WHERE name = N'{safe_schema_lit}') "
                    f"EXEC('CREATE SCHEMA {q_schema}');"
                )

            if drop_if_exists:
                cursor.execute(f"IF OBJECT_ID(N'{obj_literal}', 'U') IS NOT NULL DROP TABLE {q_schema}.{q_table};")

            pk_cols = table_ast.primary_keys or [c.name for c in table_ast.columns if c.primary_key]
            single_pk = len(pk_cols) == 1

            col_defs = []
            for col in table_ast.columns:
                target_type = TypeTranslator.canonical_to_target("mssql", col)
                is_this_pk = col.name in pk_cols
                pk_str = " PRIMARY KEY" if (is_this_pk and single_pk) else ""
                null_str = " NOT NULL" if (not col.nullable or is_this_pk) else " NULL"
                col_defs.append(f"{quote_sql_ident(col.name, 'bracket')} {target_type}{pk_str}{null_str}")

            if len(pk_cols) > 1:
                pk_joined = ", ".join([quote_sql_ident(k, "bracket") for k in pk_cols])
                col_defs.append(f"PRIMARY KEY ({pk_joined})")

            query = (
                f"IF OBJECT_ID(N'{obj_literal}', 'U') IS NULL CREATE TABLE {q_schema}.{q_table} (\n  "
                + ",\n  ".join(col_defs)
                + "\n);"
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

        schema = self.config.schema or "dbo"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "bracket")
        q_table = quote_sql_ident(table_ast.name, "bracket")

        col_map = {col.name: col for col in table_ast.columns}
        col_names = [col.name for col in table_ast.columns if any(col.name in r for r in rows[:5])]
        if not col_names:
            col_names = [col.name for col in table_ast.columns] or list(rows[0].keys())

        cols_str = ", ".join([quote_sql_ident(c, "bracket") for c in col_names])
        placeholders = ", ".join([self._placeholder] * len(col_names))
        query = f"INSERT INTO {q_schema}.{q_table} ({cols_str}) VALUES ({placeholders});"

        param_list = []
        for r in rows:
            row_vals = []
            for c in col_names:
                c_type = col_map[c].data_type if c in col_map else "TEXT"
                row_vals.append(coerce_value_for_canonical(r.get(c), c_type, "mssql"))
            param_list.append(tuple(row_vals))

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
