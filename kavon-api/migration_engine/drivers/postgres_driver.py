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


class PostgreSQLDriver(BaseDatabaseDriver):
    def __init__(self, config: ConnectionConfig):
        super().__init__(config)
        self.conn = None
        self.last_error = None

    def connect(self):
        try:
            import psycopg2
            if self.config.connection_string:
                self.conn = psycopg2.connect(self.config.connection_string, connect_timeout=5)
            else:
                self.conn = psycopg2.connect(
                    host=self.config.host or "localhost",
                    port=self.config.port or 5432,
                    user=self.config.user or "postgres",
                    password=self.config.password or "",
                    dbname=self.config.database or "postgres",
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
                raise RuntimeError(self.last_error or "Unable to connect to PostgreSQL database.")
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
        schema_filter = self.config.schema or "public"
        db_name = self.config.database or "postgres"

        if not self.conn:
            raise RuntimeError(
                f"Could not connect to PostgreSQL database '{db_name}' at {self.config.host}:{self.config.port or 5432}: {self.last_error}"
            )

        import psycopg2.extras
        cursor = self.conn.cursor(cursor_factory=psycopg2.extras.DictCursor)
        cursor.execute(
            """
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = %s AND table_type = 'BASE TABLE'
            ORDER BY table_name;
            """,
            (schema_filter,)
        )
        tbl_rows = cursor.fetchall()

        tables: List[TableAST] = []
        for trow in tbl_rows:
            table_name = trow["table_name"]

            # Fetch primary key columns
            cursor.execute(
                """
                SELECT kcu.column_name
                FROM information_schema.table_constraints tc
                JOIN information_schema.key_column_usage kcu
                  ON tc.constraint_name = kcu.constraint_name
                 AND tc.table_schema = kcu.table_schema
                WHERE tc.constraint_type = 'PRIMARY KEY'
                  AND tc.table_schema = %s
                  AND tc.table_name = %s
                ORDER BY kcu.ordinal_position;
                """,
                (schema_filter, table_name)
            )
            pks = [r["column_name"] for r in cursor.fetchall()]
            pk_set = set(pks)

            cursor.execute(
                """
                SELECT column_name, data_type, character_maximum_length,
                       numeric_precision, numeric_scale, is_nullable, column_default
                FROM information_schema.columns
                WHERE table_schema = %s AND table_name = %s
                ORDER BY ordinal_position;
                """,
                (schema_filter, table_name)
            )
            col_rows = cursor.fetchall()

            columns: List[ColumnAST] = []
            for col in col_rows:
                c_name = col["column_name"]
                raw_type = col["data_type"]
                length = col["character_maximum_length"]
                prec = col["numeric_precision"]
                scale = col["numeric_scale"]
                nullable = col["is_nullable"] == "YES"
                default_val = col["column_default"]
                is_auto = bool(default_val and "nextval(" in str(default_val).lower())

                canonical_type = TypeTranslator.raw_to_canonical("postgresql", raw_type)
                columns.append(ColumnAST(
                    name=c_name,
                    data_type=canonical_type,
                    original_type=raw_type,
                    length=length if length and length > 0 else None,
                    precision=prec if prec and prec > 0 else None,
                    scale=scale if scale is not None and scale >= 0 else None,
                    nullable=nullable,
                    primary_key=(c_name in pk_set),
                    auto_increment=is_auto,
                    default_value=str(default_val) if default_val is not None else None
                ))

            try:
                row_cnt = self.count_table_rows(table_name, schema_filter)
            except Exception:
                self.conn.rollback()
                row_cnt = 0

            tables.append(TableAST(
                name=table_name,
                schema_name=schema_filter,
                columns=columns,
                primary_keys=pks,
                estimated_row_count=row_cnt
            ))

        return SchemaAST(
            database_name=db_name,
            engine_type="postgresql",
            schemas=[schema_filter],
            tables=tables
        )

    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = schema_name or self.config.schema or "public"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_name, "double")
        cursor.execute(f"SELECT COUNT(*) FROM {q_schema}.{q_table};")
        return cursor.fetchone()[0]

    def extract_data_batch(self, table_name: str, schema_name: Optional[str] = None, offset: int = 0, limit: int = 5000) -> List[Dict[str, Any]]:
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = schema_name or self.config.schema or "public"
        import psycopg2.extras
        cursor = self.conn.cursor(cursor_factory=psycopg2.extras.DictCursor)
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_name, "double")
        cursor.execute(
            f"SELECT * FROM {q_schema}.{q_table} ORDER BY ctid LIMIT %s OFFSET %s;",
            (limit, offset)
        )
        return [dict(r) for r in cursor.fetchall()]

    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        if not self.conn:
            self.connect()
        if not self.conn:
            raise RuntimeError(f"Not connected: {self.last_error}")
        schema = self.config.schema or "public"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_ast.name, "double")

        try:
            if schema and schema.lower() != "public":
                cursor.execute(f"CREATE SCHEMA IF NOT EXISTS {q_schema};")

            if drop_if_exists:
                cursor.execute(f"DROP TABLE IF EXISTS {q_schema}.{q_table} CASCADE;")

            pk_cols = table_ast.primary_keys or [c.name for c in table_ast.columns if c.primary_key]
            col_defs = []
            for col in table_ast.columns:
                target_type = TypeTranslator.canonical_to_target("postgresql", col)
                null_str = " NOT NULL" if (not col.nullable or col.name in pk_cols) else ""
                col_defs.append(f"{quote_sql_ident(col.name, 'double')} {target_type}{null_str}")

            if pk_cols:
                pk_joined = ", ".join([quote_sql_ident(k, "double") for k in pk_cols])
                col_defs.append(f"PRIMARY KEY ({pk_joined})")

            query = f"CREATE TABLE IF NOT EXISTS {q_schema}.{q_table} (\n  " + ",\n  ".join(col_defs) + "\n);"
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

        import psycopg2.extras
        schema = self.config.schema or "public"
        cursor = self.conn.cursor()
        q_schema = quote_sql_ident(schema, "double")
        q_table = quote_sql_ident(table_ast.name, "double")

        col_map = {col.name: col for col in table_ast.columns}
        col_names = [col.name for col in table_ast.columns if any(col.name in r for r in rows[:5])]
        if not col_names:
            col_names = [col.name for col in table_ast.columns] or list(rows[0].keys())

        cols_str = ", ".join([quote_sql_ident(c, "double") for c in col_names])
        query = f"INSERT INTO {q_schema}.{q_table} ({cols_str}) VALUES %s"

        param_list = []
        for r in rows:
            row_vals = []
            for c in col_names:
                c_type = col_map[c].data_type if c in col_map else "TEXT"
                row_vals.append(coerce_value_for_canonical(r.get(c), c_type, "postgresql"))
            param_list.append(tuple(row_vals))

        try:
            psycopg2.extras.execute_values(cursor, query, param_list, page_size=500)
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
