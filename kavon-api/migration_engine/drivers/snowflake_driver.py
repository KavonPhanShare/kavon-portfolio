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


class SnowflakeDriver(BaseDatabaseDriver):
    def __init__(self, config: ConnectionConfig):
        super().__init__(config)
        self.conn = None
        self.last_error = None

    def connect(self):
        try:
            import snowflake.connector
            kwargs: Dict[str, Any] = {
                "user": self.config.user or "",
                "password": self.config.password or "",
                "account": self.config.account or "",
                "warehouse": self.config.warehouse or "",
                "database": self.config.database or "",
                "schema": self.config.schema or "PUBLIC",
                "login_timeout": 10
            }
            # Only pass role when explicitly configured by the user
            if self.config.role and self.config.role.strip():
                kwargs["role"] = self.config.role.strip()

            self.conn = snowflake.connector.connect(**kwargs)
            self.last_error = None
        except Exception as e:
            self.last_error = str(e)
            self.conn = None

    def test_connection(self, role: str = "source") -> bool:
        try:
            self.connect()
            if not self.conn:
                raise RuntimeError(self.last_error or "Unable to connect to Snowflake database.")
            cursor = self.conn.cursor()
            cursor.execute("SELECT CURRENT_VERSION();")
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
        schema_name = self.config.schema or "PUBLIC"
        db_name = self.config.database or "SNOWFLAKE_DW"

        if not self.conn:
            raise RuntimeError(
                f"Could not connect to Snowflake database '{db_name}' at account '{self.config.account}': {self.last_error}"
            )

        cursor = self.conn.cursor()
        q_db = quote_sql_ident(db_name, "double")
        q_schema = quote_sql_ident(schema_name, "double")
        cursor.execute(f"SHOW TABLES IN SCHEMA {q_db}.{q_schema};")
        tbl_rows = cursor.fetchall()

        tables: List[TableAST] = []
        for trow in tbl_rows:
            table_name = trow[1]
            est_rows = int(trow[5]) if len(trow) > 5 and trow[5] is not None else 0
            q_table = quote_sql_ident(table_name, "double")

            cursor.execute(f"DESCRIBE TABLE {q_db}.{q_schema}.{q_table};")
            col_rows = cursor.fetchall()

            columns: List[ColumnAST] = []
            pks: List[str] = []
            for col in col_rows:
                c_name = col[0]
                c_type_raw = col[1]
                nullable = col[3] == "Y"
                is_pk = len(col) > 5 and str(col[5]).upper() == "Y"
                if is_pk:
                    pks.append(c_name)

                canonical_type = TypeTranslator.raw_to_canonical("snowflake", c_type_raw)
                columns.append(ColumnAST(
                    name=c_name,
                    data_type=canonical_type,
                    original_type=c_type_raw,
                    nullable=nullable,
                    primary_key=is_pk
                ))

            tables.append(TableAST(
                name=table_name,
                schema_name=schema_name,
                columns=columns,
                primary_keys=pks,
                estimated_row_count=est_rows
            ))

        return SchemaAST(
            database_name=db_name,
            engine_type="snowflake",
            schemas=[schema_name],
            tables=tables
        )

    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = schema_name or self.config.schema or "PUBLIC"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_name, "double")
        cursor.execute(f"SELECT COUNT(*) FROM {q_schema}.{q_table};")
        return int(cursor.fetchone()[0])

    def extract_data_batch(self, table_name: str, schema_name: Optional[str] = None, offset: int = 0, limit: int = 5000) -> List[Dict[str, Any]]:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = schema_name or self.config.schema or "PUBLIC"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_name, "double")
        cursor.execute(f"SELECT * FROM {q_schema}.{q_table} LIMIT %s OFFSET %s;", (int(limit), int(offset)))
        cols = [col[0] for col in cursor.description]
        rows = cursor.fetchall()
        return [dict(zip(cols, row)) for row in rows]

    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = self.config.schema or "PUBLIC"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_ast.name, "double")

        cursor.execute(f"CREATE SCHEMA IF NOT EXISTS {q_schema};")
        if drop_if_exists:
            cursor.execute(f"DROP TABLE IF EXISTS {q_schema}.{q_table};")

        pk_cols = table_ast.primary_keys or [c.name for c in table_ast.columns if c.primary_key]
        col_defs = []
        for col in table_ast.columns:
            target_type = TypeTranslator.canonical_to_target("snowflake", col)
            null_str = " NOT NULL" if (not col.nullable or col.name in pk_cols) else ""
            col_defs.append(f"{quote_sql_ident(col.name, 'double')} {target_type}{null_str}")

        if pk_cols:
            pk_joined = ", ".join([quote_sql_ident(k, "double") for k in pk_cols])
            col_defs.append(f"PRIMARY KEY ({pk_joined})")

        query = f"CREATE TABLE IF NOT EXISTS {q_schema}.{q_table} (\n  " + ",\n  ".join(col_defs) + "\n);"
        cursor.execute(query)

    def insert_data_batch(self, table_ast: TableAST, rows: List[Dict[str, Any]]) -> int:
        if not rows:
            return 0
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")

        schema = self.config.schema or "PUBLIC"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_ast.name, "double")

        col_map = {col.name: col for col in table_ast.columns}
        col_names = [col.name for col in table_ast.columns if any(col.name in r for r in rows[:5])]
        if not col_names:
            col_names = [col.name for col in table_ast.columns] or list(rows[0].keys())

        cols_str = ", ".join([quote_sql_ident(c, "double") for c in col_names])
        placeholders = ", ".join(["%s"] * len(col_names))
        query = f"INSERT INTO {q_schema}.{q_table} ({cols_str}) VALUES ({placeholders});"

        param_list = []
        for row in rows:
            vals = []
            for c in col_names:
                c_type = col_map[c].data_type if c in col_map else "TEXT"
                vals.append(coerce_value_for_canonical(row.get(c), c_type, "snowflake"))
            param_list.append(tuple(vals))

        # Parameterized chunked executemany avoids SQL injection and Snowflake query size limits
        chunk_size = 500
        for i in range(0, len(param_list), chunk_size):
            cursor.executemany(query, param_list[i:i + chunk_size])

        return len(rows)

    def close(self):
        if self.conn:
            try:
                self.conn.close()
            except Exception:
                pass
            self.conn = None
