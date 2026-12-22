import datetime
import decimal
import uuid
from urllib.parse import quote_plus
from typing import List, Dict, Any, Optional
from migration_engine.core import (
    BaseDatabaseDriver,
    ConnectionConfig,
    SchemaAST,
    TableAST,
    ColumnAST,
    coerce_value_for_canonical,
)


class MongoDBDriver(BaseDatabaseDriver):
    def __init__(self, config: ConnectionConfig):
        super().__init__(config)
        self.client = None
        self.db = None
        self.last_error = None

    def connect(self):
        try:
            import pymongo
            if self.config.connection_string:
                uri = self.config.connection_string
            elif self.config.user and self.config.password:
                u = quote_plus(self.config.user)
                p = quote_plus(self.config.password)
                uri = f"mongodb://{u}:{p}@{self.config.host or 'localhost'}:{self.config.port or 27017}"
            else:
                uri = f"mongodb://{self.config.host or 'localhost'}:{self.config.port or 27017}"

            self.client = pymongo.MongoClient(uri, serverSelectionTimeoutMS=5000)
            self.db = self.client[self.config.database or "app_db"]
            self.client.admin.command("ping")
            self.last_error = None
        except Exception as e:
            self.last_error = str(e)
            self.db = None

    def test_connection(self, role: str = "source") -> bool:
        try:
            self.connect()
            if self.db is None:
                raise RuntimeError(self.last_error or "Unable to connect to MongoDB instance.")
            return True
        except Exception as e:
            if not self.last_error:
                self.last_error = str(e)
            return False
        finally:
            self.close()

    @staticmethod
    def _infer_mongo_type(v: Any) -> str:
        # IMPORTANT: bool is a subclass of int in Python, so check bool FIRST
        if isinstance(v, bool):
            return "BOOLEAN"
        if isinstance(v, int):
            return "BIGINT" if abs(v) > 2147483647 else "INTEGER"
        if isinstance(v, (float, decimal.Decimal)):
            return "FLOAT"
        if isinstance(v, (datetime.datetime, datetime.date)):
            return "DATETIME"
        if isinstance(v, (bytes, bytearray)):
            return "BLOB"
        if isinstance(v, (dict, list)):
            return "JSON"
        return "VARCHAR"

    def inspect_schema(self) -> SchemaAST:
        if self.db is None:
            self.connect()
        db_name = self.config.database or "MongoDatabase"

        if self.db is None:
            raise RuntimeError(f"Could not connect to MongoDB database '{db_name}': {self.last_error}")

        collections = sorted(self.db.list_collection_names())
        tables: List[TableAST] = []
        for coll_name in collections:
            # Sample up to 50 documents to build a realistic union of fields
            sample_docs = list(self.db[coll_name].find().limit(50))
            field_types: Dict[str, tuple] = {}

            for doc in sample_docs:
                for k, v in doc.items():
                    if v is None and k in field_types:
                        continue
                    c_type = self._infer_mongo_type(v) if v is not None else "VARCHAR"
                    raw_t = type(v).__name__
                    if k not in field_types:
                        field_types[k] = (c_type, raw_t)
                    else:
                        prev_c, prev_raw = field_types[k]
                        if prev_c != c_type and v is not None:
                            # Promote mixed numeric or fallback to TEXT/JSON
                            if {prev_c, c_type} <= {"INTEGER", "BIGINT"}:
                                field_types[k] = ("BIGINT", prev_raw)
                            elif {prev_c, c_type} <= {"INTEGER", "BIGINT", "FLOAT"}:
                                field_types[k] = ("FLOAT", prev_raw)
                            elif "JSON" in (prev_c, c_type):
                                field_types[k] = ("JSON", prev_raw)
                            else:
                                field_types[k] = ("TEXT", prev_raw)

            columns: List[ColumnAST] = []
            if field_types:
                for k, (c_type, raw_t) in field_types.items():
                    columns.append(ColumnAST(
                        name=k,
                        data_type=c_type,
                        original_type=raw_t,
                        nullable=(k != "_id"),
                        primary_key=(k == "_id")
                    ))
            else:
                columns.append(ColumnAST(name="_id", data_type="VARCHAR", original_type="ObjectId", nullable=False, primary_key=True))

            count = self.db[coll_name].count_documents({})
            tables.append(TableAST(
                name=coll_name,
                schema_name="default",
                columns=columns,
                primary_keys=["_id"],
                estimated_row_count=count
            ))

        return SchemaAST(
            database_name=db_name,
            engine_type="mongodb",
            schemas=["default"],
            tables=tables
        )

    def count_table_rows(self, table_name: str, schema_name: Optional[str] = None) -> int:
        if self.db is None:
            self.connect()
        if self.db is None:
            raise RuntimeError(f"Not connected: {self.last_error}")
        return self.db[table_name].count_documents({})

    def extract_data_batch(self, table_name: str, schema_name: Optional[str] = None, offset: int = 0, limit: int = 5000) -> List[Dict[str, Any]]:
        if self.db is None:
            self.connect()
        if self.db is None:
            raise RuntimeError(f"Not connected: {self.last_error}")
        cursor = self.db[table_name].find().sort("_id", 1).skip(offset).limit(limit)
        results = []
        for doc in cursor:
            if "_id" in doc:
                doc["_id"] = str(doc["_id"])
            results.append(doc)
        return results

    def create_table(self, table_ast: TableAST, drop_if_exists: bool = False):
        if self.db is None:
            self.connect()
        if self.db is None:
            raise RuntimeError(f"Not connected: {self.last_error}")
        coll_name = table_ast.name
        existing = self.db.list_collection_names()
        if drop_if_exists and coll_name in existing:
            self.db[coll_name].drop()
            existing = [c for c in existing if c != coll_name]
        if coll_name not in existing:
            self.db.create_collection(coll_name)

    def insert_data_batch(self, table_ast: TableAST, rows: List[Dict[str, Any]]) -> int:
        if not rows:
            return 0
        if self.db is None:
            self.connect()
        if self.db is None:
            raise RuntimeError(f"Not connected: {self.last_error}")

        import pymongo
        from pymongo.errors import BulkWriteError

        coll_name = table_ast.name
        col_map = {c.name: c for c in table_ast.columns}
        pk_cols = table_ast.primary_keys or [c.name for c in table_ast.columns if c.primary_key]
        primary_col = pk_cols[0] if pk_cols else None

        documents = []
        for r in rows:
            doc: Dict[str, Any] = {}
            for k, v in r.items():
                c_type = col_map[k].data_type if k in col_map else "TEXT"
                doc[str(k)] = coerce_value_for_canonical(v, c_type, "mongodb")

            if primary_col and primary_col in doc and doc[primary_col] is not None and "_id" not in doc:
                doc["_id"] = str(doc[primary_col])
            elif "_id" not in doc or doc["_id"] is None:
                doc["_id"] = str(uuid.uuid4())
            documents.append(doc)

        try:
            result = self.db[coll_name].insert_many(documents, ordered=False)
            return len(result.inserted_ids)
        except BulkWriteError:
            # Fallback to idempotent upserts if appending over existing _ids
            ops = [pymongo.ReplaceOne({"_id": d["_id"]}, d, upsert=True) for d in documents]
            res = self.db[coll_name].bulk_write(ops, ordered=False)
            return res.upserted_count + res.modified_count + res.matched_count

    def close(self):
        if self.client:
            try:
                self.client.close()
            except Exception:
                pass
            self.client = None
            self.db = None
