from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field
from abc import ABC, abstractmethod
import decimal
import datetime
import uuid
import json


class ColumnAST(BaseModel):
    name: str
    data_type: str  # Standardized AST data type: INTEGER, BIGINT, VARCHAR, TEXT, DECIMAL, FLOAT, DATETIME, BOOLEAN, BLOB, JSON
    original_type: str  # Raw database engine data type
    length: Optional[int] = None
    precision: Optional[int] = None
    scale: Optional[int] = None
    nullable: bool = True
    primary_key: bool = False
    auto_increment: bool = False
    default_value: Optional[str] = None


class IndexAST(BaseModel):
    name: str
    columns: List[str]
    is_unique: bool = False


class ForeignKeyAST(BaseModel):
    constraint_name: str
    column: str
    foreign_table: str
    foreign_column: str


class TableAST(BaseModel):
    name: str
    schema_name: Optional[str] = "dbo"
    columns: List[ColumnAST]
    primary_keys: List[str] = Field(default_factory=list)
    indexes: List[IndexAST] = Field(default_factory=list)
    foreign_keys: List[ForeignKeyAST] = Field(default_factory=list)
    estimated_row_count: int = 0


class SchemaAST(BaseModel):
    database_name: str
    engine_type: str  # mssql, snowflake, mongodb, postgresql, mysql, sqlite, csv
    schemas: List[str] = Field(default_factory=list)
    tables: List[TableAST] = Field(default_factory=list)


class ConnectionConfig(BaseModel):
    engine_type: str  # mssql, snowflake, mongodb, postgresql, mysql, sqlite, csv
    host: Optional[str] = "localhost"
    port: Optional[int] = None
    user: Optional[str] = None
    password: Optional[str] = None
    database: Optional[str] = None
    schema: Optional[str] = None
    # Special engine fields
    warehouse: Optional[str] = None  # Snowflake
    account: Optional[str] = None    # Snowflake
    role: Optional[str] = None       # Snowflake
    connection_string: Optional[str] = None  # Custom fallback URI
    sqlite_file_path: Optional[str] = None   # SQLite / CSV


class TableMigrationStatus(BaseModel):
    table_name: str
    total_rows: int = 0
    migrated_rows: int = 0
    status: str = "pending"  # pending, in_progress, completed, failed
    error_message: Optional[str] = None


class JobProgress(BaseModel):
    job_id: str
    source_engine: str
    target_engine: str
    status: str = "pending"  # pending, extracting_schema, creating_tables, migrating_data, completed, completed_with_errors, failed, cancelled
    total_tables: int = 0
    completed_tables: int = 0
    failed_tables: int = 0
    total_rows: int = 0
    migrated_rows: int = 0
    progress_percentage: float = 0.0
    rows_per_second: float = 0.0
    elapsed_seconds: float = 0.0
    table_statuses: Dict[str, TableMigrationStatus] = Field(default_factory=dict)
    logs: List[str] = Field(default_factory=list)
    created_at: str = ""
    error_summary: Optional[str] = None
    target_artifacts: List[str] = Field(default_factory=list)


def sanitize_json_value(v: Any) -> Any:
    """Convert any database driver value into a JSON-serializable representation for preview responses."""
    if v is None or isinstance(v, (bool, int, float, str)):
        return v
    if isinstance(v, decimal.Decimal):
        return float(v)
    if isinstance(v, (datetime.datetime, datetime.date, datetime.time)):
        return v.isoformat()
    if isinstance(v, (bytes, bytearray, memoryview)):
        raw = bytes(v)
        preview = raw[:32].hex()
        return f"<binary {len(raw)} bytes: 0x{preview}{'...' if len(raw) > 32 else ''}>"
    if isinstance(v, uuid.UUID):
        return str(v)
    if isinstance(v, dict):
        return {str(k): sanitize_json_value(val) for k, val in v.items()}
    if isinstance(v, (list, tuple, set)):
        return [sanitize_json_value(item) for item in v]
    return str(v)


def coerce_value_for_canonical(value: Any, canonical_type: str, target_engine: str) -> Any:
    """
    Coerce a source value (including strings from CSV or engine-specific types like Decimal/date/UUID/dict)
    into a clean Python value accepted by the target database driver.
    """
    if value is None:
        return None

    c_type = (canonical_type or "TEXT").upper()
    engine = (target_engine or "").lower()

    # Handle empty strings coming from CSV or loose inputs for non-string columns
    if isinstance(value, str):
        stripped = value.strip()
        if stripped == "" and c_type not in ("VARCHAR", "TEXT"):
            return None

    # Handle memoryview / bytearray
    if isinstance(value, memoryview):
        value = value.tobytes()

    # Convert UUID to string universally (all targets accept string representation safely)
    if isinstance(value, uuid.UUID):
        value = str(value)

    # Type-specific normalization for string inputs (commonly CSV -> DB)
    if isinstance(value, str) and c_type in ("INTEGER", "BIGINT", "DECIMAL", "FLOAT", "BOOLEAN", "JSON"):
        stripped = value.strip()
        if c_type in ("INTEGER", "BIGINT"):
            try:
                value = int(stripped)
            except ValueError:
                try:
                    value = int(float(stripped))
                except ValueError:
                    pass
        elif c_type == "FLOAT":
            try:
                value = float(stripped)
            except ValueError:
                pass
        elif c_type == "DECIMAL":
            try:
                value = decimal.Decimal(stripped)
            except Exception:
                pass
        elif c_type == "BOOLEAN":
            low = stripped.lower()
            if low in ("true", "1", "yes", "y", "t"):
                value = True
            elif low in ("false", "0", "no", "n", "f"):
                value = False
        elif c_type == "JSON":
            if engine == "mongodb":
                try:
                    value = json.loads(stripped)
                except Exception:
                    pass

    # Target-engine specific driver compatibility
    if engine == "sqlite":
        if isinstance(value, bool):
            return 1 if value else 0
        if isinstance(value, decimal.Decimal):
            return float(value)
        if isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
            return value.isoformat()
        if isinstance(value, (dict, list)):
            return json.dumps(value, default=str)
        if isinstance(value, bytearray):
            return bytes(value)
        return value

    if engine == "mongodb":
        if isinstance(value, decimal.Decimal):
            return float(value)
        if isinstance(value, datetime.date) and not isinstance(value, datetime.datetime):
            return datetime.datetime(value.year, value.month, value.day)
        if isinstance(value, datetime.time):
            return value.isoformat()
        if isinstance(value, bytearray):
            return bytes(value)
        if isinstance(value, dict):
            return {str(k): coerce_value_for_canonical(v, "TEXT", "mongodb") for k, v in value.items()}
        if isinstance(value, list):
            return [coerce_value_for_canonical(v, "TEXT", "mongodb") for v in value]
        return value

    if engine == "mssql":
        if isinstance(value, bool):
            return 1 if value else 0
        if isinstance(value, (dict, list)):
            return json.dumps(value, default=str)
        if isinstance(value, bytearray):
            return bytes(value)
        return value

    if engine in ("postgresql", "postgres"):
        if isinstance(value, (dict, list)):
            return json.dumps(value, default=str)
        if isinstance(value, bytearray):
            return bytes(value)
        return value

    if engine == "mysql":
        if isinstance(value, bool):
            return 1 if value else 0
        if isinstance(value, (dict, list)):
            return json.dumps(value, default=str)
        if isinstance(value, bytearray):
            return bytes(value)
        return value

    if engine == "snowflake":
        if isinstance(value, (dict, list)):
            return json.dumps(value, default=str)
        if isinstance(value, bytearray):
            return bytes(value)
        return value

    if engine == "csv":
        if isinstance(value, (dict, list)):
            return json.dumps(value, default=str)
        if isinstance(value, (bytes, bytearray)):
            return value.hex()
        if isinstance(value, (datetime.datetime, datetime.date, datetime.time)):
            return value.isoformat()
        return value

    return value


def quote_sql_ident(name: str, style: str = "double") -> str:
    """Safely quote SQL identifiers to prevent syntax errors or identifier injection."""
    clean = str(name or "").replace("\x00", "")
    if style == "bracket":
        return "[" + clean.replace("]", "]]") + "]"
    if style == "backtick":
        return "`" + clean.replace("`", "``") + "`"
    return '"' + clean.replace('"', '""') + '"'


class BaseDatabaseDriver(ABC):
    def __init__(self, config: ConnectionConfig):
        self.config = config
        self.last_error: Optional[str] = None

    @abstractmethod
    def connect(self):
        """Establish database connection"""
        pass

    @abstractmethod
    def test_connection(self, role: str = "source") -> bool:
        """Test connectivity and auth"""
        pass

    @abstractmethod
    def inspect_schema(self) -> SchemaAST:
        """Inspect all catalog tables and columns"""
        pass

    @abstractmethod
    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        """Count total rows in a given table"""
        pass

    @abstractmethod
    def extract_data_batch(
        self,
        table_name: str,
        schema_name: Optional[str] = None,
        offset: int = 0,
        limit: int = 5000
    ) -> List[Dict[str, Any]]:
        """Extract chunk of rows as dicts"""
        pass

    @abstractmethod
    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        """Create target table/collection based on AST"""
        pass

    @abstractmethod
    def insert_data_batch(self, table_ast: TableAST, rows: List[Dict[str, Any]]) -> int:
        """Bulk insert rows into target database"""
        pass

    def finalize_table(self, table_ast: TableAST) -> Optional[str]:
        """Optional hook called once after all batches for a table are inserted. Returns optional log note."""
        return None

    def get_output_artifact(self, table_ast: TableAST) -> Optional[str]:
        """Optional hook returning a downloadable filename/artifact path generated for this table."""
        return None

    @abstractmethod
    def close(self):
        """Close connections"""
        pass
