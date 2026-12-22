from typing import Dict
from migration_engine.core import ColumnAST

CANONICAL_TYPES = [
    "INTEGER", "BIGINT", "VARCHAR", "TEXT",
    "DECIMAL", "FLOAT", "DATETIME", "BOOLEAN", "BLOB", "JSON"
]

# Raw DB Type to Canonical AST Type Mapping
RAW_TO_CANONICAL: Dict[str, Dict[str, str]] = {
    "mssql": {
        "int": "INTEGER",
        "smallint": "INTEGER",
        "tinyint": "INTEGER",
        "bigint": "BIGINT",
        "varchar": "VARCHAR",
        "nvarchar": "VARCHAR",
        "char": "VARCHAR",
        "nchar": "VARCHAR",
        "uniqueidentifier": "VARCHAR",
        "text": "TEXT",
        "ntext": "TEXT",
        "xml": "TEXT",
        "decimal": "DECIMAL",
        "numeric": "DECIMAL",
        "money": "DECIMAL",
        "smallmoney": "DECIMAL",
        "float": "FLOAT",
        "real": "FLOAT",
        "datetime": "DATETIME",
        "datetime2": "DATETIME",
        "smalldatetime": "DATETIME",
        "datetimeoffset": "DATETIME",
        "date": "DATETIME",
        "time": "DATETIME",
        "bit": "BOOLEAN",
        "varbinary": "BLOB",
        "binary": "BLOB",
        "image": "BLOB",
        "geography": "TEXT",
        "geometry": "TEXT"
    },
    "snowflake": {
        "number": "DECIMAL",
        "numeric": "DECIMAL",
        "decimal": "DECIMAL",
        "int": "INTEGER",
        "integer": "INTEGER",
        "smallint": "INTEGER",
        "tinyint": "INTEGER",
        "bigint": "BIGINT",
        "varchar": "VARCHAR",
        "text": "TEXT",
        "string": "VARCHAR",
        "char": "VARCHAR",
        "character": "VARCHAR",
        "float": "FLOAT",
        "float4": "FLOAT",
        "float8": "FLOAT",
        "double": "FLOAT",
        "double precision": "FLOAT",
        "real": "FLOAT",
        "timestamp_ntz": "DATETIME",
        "timestamp_ltz": "DATETIME",
        "timestamp_tz": "DATETIME",
        "timestamp": "DATETIME",
        "datetime": "DATETIME",
        "date": "DATETIME",
        "time": "DATETIME",
        "boolean": "BOOLEAN",
        "binary": "BLOB",
        "varbinary": "BLOB",
        "variant": "JSON",
        "object": "JSON",
        "array": "JSON"
    },
    "postgresql": {
        "integer": "INTEGER",
        "int": "INTEGER",
        "int4": "INTEGER",
        "smallint": "INTEGER",
        "int2": "INTEGER",
        "serial": "INTEGER",
        "bigserial": "BIGINT",
        "int8": "BIGINT",
        "bigint": "BIGINT",
        "character varying": "VARCHAR",
        "character": "VARCHAR",
        "varchar": "VARCHAR",
        "char": "VARCHAR",
        "uuid": "VARCHAR",
        "text": "TEXT",
        "citext": "TEXT",
        "numeric": "DECIMAL",
        "decimal": "DECIMAL",
        "money": "DECIMAL",
        "double precision": "FLOAT",
        "float8": "FLOAT",
        "real": "FLOAT",
        "float4": "FLOAT",
        "timestamp without time zone": "DATETIME",
        "timestamp with time zone": "DATETIME",
        "timestamp": "DATETIME",
        "timestamptz": "DATETIME",
        "date": "DATETIME",
        "time without time zone": "DATETIME",
        "time with time zone": "DATETIME",
        "boolean": "BOOLEAN",
        "bool": "BOOLEAN",
        "bytea": "BLOB",
        "json": "JSON",
        "jsonb": "JSON"
    },
    "mysql": {
        "int": "INTEGER",
        "integer": "INTEGER",
        "smallint": "INTEGER",
        "mediumint": "INTEGER",
        "bigint": "BIGINT",
        "varchar": "VARCHAR",
        "char": "VARCHAR",
        "enum": "VARCHAR",
        "set": "VARCHAR",
        "tinytext": "TEXT",
        "text": "TEXT",
        "mediumtext": "TEXT",
        "longtext": "TEXT",
        "decimal": "DECIMAL",
        "numeric": "DECIMAL",
        "double": "FLOAT",
        "float": "FLOAT",
        "datetime": "DATETIME",
        "timestamp": "DATETIME",
        "date": "DATETIME",
        "time": "DATETIME",
        "tinyint": "BOOLEAN",
        "bit": "BOOLEAN",
        "boolean": "BOOLEAN",
        "binary": "BLOB",
        "varbinary": "BLOB",
        "blob": "BLOB",
        "mediumblob": "BLOB",
        "longblob": "BLOB",
        "json": "JSON"
    },
    "sqlite": {
        "integer": "INTEGER",
        "int": "INTEGER",
        "smallint": "INTEGER",
        "tinyint": "INTEGER",
        "bigint": "BIGINT",
        "text": "TEXT",
        "varchar": "VARCHAR",
        "char": "VARCHAR",
        "clob": "TEXT",
        "real": "FLOAT",
        "double": "FLOAT",
        "float": "FLOAT",
        "numeric": "DECIMAL",
        "decimal": "DECIMAL",
        "boolean": "BOOLEAN",
        "bool": "BOOLEAN",
        "datetime": "DATETIME",
        "timestamp": "DATETIME",
        "date": "DATETIME",
        "blob": "BLOB",
        "json": "JSON"
    }
}


class TypeTranslator:
    @staticmethod
    def raw_to_canonical(engine_type: str, raw_type: str) -> str:
        """Convert engine raw data type to standardized Canonical AST type."""
        normalized_engine = engine_type.lower()
        if normalized_engine == "postgres":
            normalized_engine = "postgresql"
        cleaned_raw = (raw_type or "text").lower().split("(")[0].strip()

        if normalized_engine in RAW_TO_CANONICAL:
            mapping = RAW_TO_CANONICAL[normalized_engine]
            if cleaned_raw in mapping:
                return mapping[cleaned_raw]

        # Fallbacks based on substrings
        if "bigint" in cleaned_raw or "int8" in cleaned_raw:
            return "BIGINT"
        if "int" in cleaned_raw:
            return "INTEGER"
        if "json" in cleaned_raw or "variant" in cleaned_raw:
            return "JSON"
        if "char" in cleaned_raw or "str" in cleaned_raw or "uuid" in cleaned_raw:
            return "VARCHAR"
        if "date" in cleaned_raw or "time" in cleaned_raw:
            return "DATETIME"
        if "dec" in cleaned_raw or "num" in cleaned_raw or "money" in cleaned_raw:
            return "DECIMAL"
        if "float" in cleaned_raw or "double" in cleaned_raw or "real" in cleaned_raw:
            return "FLOAT"
        if "bool" in cleaned_raw or "bit" in cleaned_raw:
            return "BOOLEAN"
        if "blob" in cleaned_raw or "binary" in cleaned_raw or "bytea" in cleaned_raw:
            return "BLOB"

        return "TEXT"

    @staticmethod
    def canonical_to_target(target_engine: str, col: ColumnAST) -> str:
        """Generate SQL/target data type declaration for target database engine."""
        engine = target_engine.lower()
        if engine == "postgres":
            engine = "postgresql"
        c_type = (col.data_type or "TEXT").upper()
        length = col.length if (col.length and col.length > 0) else 255
        prec = col.precision if (col.precision and col.precision > 0) else 18
        scale = col.scale if (col.scale is not None and col.scale >= 0) else 2
        if scale > prec:
            scale = min(2, prec)

        if engine == "mssql":
            if c_type == "INTEGER":
                return "INT"
            if c_type == "BIGINT":
                return "BIGINT"
            if c_type == "VARCHAR":
                if col.primary_key:
                    return f"NVARCHAR({min(length, 450)})"
                return f"NVARCHAR({length if length <= 4000 else 'MAX'})"
            if c_type == "TEXT":
                return "NVARCHAR(450)" if col.primary_key else "NVARCHAR(MAX)"
            if c_type == "DECIMAL":
                return f"DECIMAL({min(prec, 38)},{scale})"
            if c_type == "FLOAT":
                return "FLOAT"
            if c_type == "DATETIME":
                return "DATETIME2"
            if c_type == "BOOLEAN":
                return "BIT"
            if c_type == "BLOB":
                return "VARBINARY(MAX)"
            if c_type == "JSON":
                return "NVARCHAR(MAX)"
            return f"NVARCHAR({min(length, 450) if col.primary_key else (length if length <= 4000 else 'MAX')})"

        elif engine == "snowflake":
            if c_type in ("INTEGER", "BIGINT"):
                return "NUMBER(38,0)"
            if c_type == "VARCHAR":
                return f"VARCHAR({min(length, 16777216)})"
            if c_type == "TEXT":
                return "VARCHAR(16777216)"
            if c_type == "DECIMAL":
                return f"NUMBER({min(prec, 38)},{scale})"
            if c_type == "FLOAT":
                return "FLOAT"
            if c_type == "DATETIME":
                return "TIMESTAMP_NTZ"
            if c_type == "BOOLEAN":
                return "BOOLEAN"
            if c_type == "BLOB":
                return "BINARY"
            if c_type == "JSON":
                return "VARIANT"
            return "VARCHAR"

        elif engine == "postgresql":
            if c_type == "INTEGER":
                return "INTEGER"
            if c_type == "BIGINT":
                return "BIGINT"
            if c_type == "VARCHAR":
                return f"VARCHAR({min(length, 10485760)})" if col.length and col.length > 0 else "TEXT"
            if c_type == "TEXT":
                return "TEXT"
            if c_type == "DECIMAL":
                return f"NUMERIC({min(prec, 1000)},{scale})"
            if c_type == "FLOAT":
                return "DOUBLE PRECISION"
            if c_type == "DATETIME":
                return "TIMESTAMP"
            if c_type == "BOOLEAN":
                return "BOOLEAN"
            if c_type == "BLOB":
                return "BYTEA"
            if c_type == "JSON":
                return "JSONB"
            return "TEXT"

        elif engine == "mysql":
            if c_type == "INTEGER":
                return "INT"
            if c_type == "BIGINT":
                return "BIGINT"
            if c_type == "VARCHAR":
                if col.primary_key:
                    return f"VARCHAR({min(length, 255)})"
                return f"VARCHAR({length})" if length <= 2000 else "TEXT"
            if c_type == "TEXT":
                return "VARCHAR(255)" if col.primary_key else "LONGTEXT"
            if c_type == "DECIMAL":
                return f"DECIMAL({min(prec, 65)},{min(scale, 30)})"
            if c_type == "FLOAT":
                return "DOUBLE"
            if c_type == "DATETIME":
                return "DATETIME"
            if c_type == "BOOLEAN":
                return "TINYINT(1)"
            if c_type == "BLOB":
                return "LONGBLOB"
            if c_type == "JSON":
                return "JSON"
            return "VARCHAR(255)"

        elif engine == "sqlite":
            if c_type in ("INTEGER", "BIGINT", "BOOLEAN"):
                return "INTEGER"
            if c_type in ("VARCHAR", "TEXT", "DATETIME", "JSON"):
                return "TEXT"
            if c_type in ("DECIMAL", "FLOAT"):
                return "REAL"
            if c_type == "BLOB":
                return "BLOB"
            return "TEXT"

        elif engine == "mongodb":
            return "BSON"

        elif engine == "csv":
            return "CSV (UTF-8)"

        return "VARCHAR(255)"
