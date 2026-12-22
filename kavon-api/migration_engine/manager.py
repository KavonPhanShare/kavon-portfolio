import time
import uuid
import threading
from datetime import datetime
from typing import Dict, List, Optional, Tuple
from migration_engine.core import (
    ConnectionConfig,
    SchemaAST,
    TableAST,
    JobProgress,
    TableMigrationStatus,
    BaseDatabaseDriver,
)
from migration_engine.drivers.sqlite_driver import SQLiteDriver
from migration_engine.drivers.mssql_driver import SQLServerDriver
from migration_engine.drivers.snowflake_driver import SnowflakeDriver
from migration_engine.drivers.mongodb_driver import MongoDBDriver
from migration_engine.drivers.postgres_driver import PostgreSQLDriver
from migration_engine.drivers.mysql_driver import MySQLDriver
from migration_engine.drivers.csv_driver import CSVDriver


class MigrationManager:
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(MigrationManager, cls).__new__(cls)
            cls._instance.jobs: Dict[str, JobProgress] = {}
            cls._instance.active_threads: Dict[str, threading.Thread] = {}
            cls._instance.cancel_flags: Dict[str, bool] = {}
        return cls._instance

    @staticmethod
    def get_driver(config: ConnectionConfig) -> BaseDatabaseDriver:
        engine = (config.engine_type or "").lower()
        if engine == "sqlite":
            return SQLiteDriver(config)
        elif engine == "mssql":
            return SQLServerDriver(config)
        elif engine == "snowflake":
            return SnowflakeDriver(config)
        elif engine == "mongodb":
            return MongoDBDriver(config)
        elif engine in ("postgresql", "postgres"):
            return PostgreSQLDriver(config)
        elif engine == "mysql":
            return MySQLDriver(config)
        elif engine == "csv":
            return CSVDriver(config)
        else:
            raise ValueError(f"Unsupported database engine: '{config.engine_type}'")

    def test_connection(self, config: ConnectionConfig, role: str = "source") -> Tuple[bool, Optional[str]]:
        driver = self.get_driver(config)
        try:
            success = driver.test_connection(role=role)
            err = getattr(driver, "last_error", None)
            return success, err
        finally:
            driver.close()

    def inspect_schema(self, config: ConnectionConfig) -> SchemaAST:
        driver = self.get_driver(config)
        try:
            return driver.inspect_schema()
        finally:
            driver.close()

    def start_migration(
        self,
        source_config: ConnectionConfig,
        target_config: ConnectionConfig,
        selected_tables: Optional[List[str]] = None,
        table_ast_overrides: Optional[List[TableAST]] = None,
        drop_existing: bool = False,
        batch_size: int = 5000
    ) -> JobProgress:
        safe_batch_size = max(1, min(int(batch_size or 5000), 100000))
        job_id = f"mig_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{str(uuid.uuid4())[:6]}"

        job = JobProgress(
            job_id=job_id,
            source_engine=source_config.engine_type,
            target_engine=target_config.engine_type,
            status="pending",
            created_at=datetime.now().isoformat()
        )
        self.jobs[job_id] = job
        self.cancel_flags[job_id] = False

        thread = threading.Thread(
            target=self._run_migration_worker,
            args=(job_id, source_config, target_config, selected_tables, table_ast_overrides, drop_existing, safe_batch_size),
            daemon=True
        )
        self.active_threads[job_id] = thread
        thread.start()

        return job

    def _log(self, job: JobProgress, message: str):
        timestamp = datetime.now().strftime("%H:%M:%S")
        job.logs.append(f"[{timestamp}] {message}")

    def _run_migration_worker(
        self,
        job_id: str,
        source_config: ConnectionConfig,
        target_config: ConnectionConfig,
        selected_tables: Optional[List[str]],
        table_ast_overrides: Optional[List[TableAST]],
        drop_existing: bool,
        batch_size: int
    ):
        job = self.jobs[job_id]
        start_time = time.time()

        source_driver = None
        target_driver = None

        try:
            job.status = "extracting_schema"
            self._log(job, f"Connecting to source ({source_config.engine_type}) and target ({target_config.engine_type})...")

            source_driver = self.get_driver(source_config)
            target_driver = self.get_driver(target_config)

            source_driver.connect()
            if getattr(source_driver, "last_error", None):
                raise RuntimeError(f"Source connection failed: {source_driver.last_error}")

            target_driver.connect()
            if getattr(target_driver, "last_error", None):
                raise RuntimeError(f"Target connection failed: {target_driver.last_error}")

            self._log(job, "Inspecting source schema catalog...")
            schema_ast = source_driver.inspect_schema()

            all_tables = schema_ast.tables
            if selected_tables is not None and len(selected_tables) > 0:
                selected_set = set(selected_tables)
                tables_to_migrate = [t for t in all_tables if t.name in selected_set]
            else:
                tables_to_migrate = list(all_tables)

            if not tables_to_migrate and table_ast_overrides:
                tables_to_migrate = list(table_ast_overrides)

            if not tables_to_migrate:
                raise RuntimeError("No tables selected or discovered in source database.")

            # Apply any column/AST overrides provided by the UI mapping step
            if table_ast_overrides:
                override_dict = {t.name: t for t in table_ast_overrides}
                for i, t in enumerate(tables_to_migrate):
                    if t.name in override_dict:
                        override = override_dict[t.name]
                        # Preserve source schema_name if override omitted it
                        if not override.schema_name:
                            override.schema_name = t.schema_name
                        # Recompute primary_keys from column flags so PK edits take effect
                        pk_list = [c.name for c in override.columns if c.primary_key]
                        override.primary_keys = pk_list
                        tables_to_migrate[i] = override

            job.total_tables = len(tables_to_migrate)

            # Count total rows across selected tables
            total_rows_all = 0
            for t in tables_to_migrate:
                cnt = source_driver.count_table_rows(t.name, t.schema_name)
                t.estimated_row_count = cnt
                total_rows_all += cnt
                job.table_statuses[t.name] = TableMigrationStatus(
                    table_name=t.name,
                    total_rows=cnt,
                    status="pending"
                )

            job.total_rows = total_rows_all
            self._log(job, f"Targeting {job.total_tables} table(s) with {total_rows_all:,} total rows (batch_size={batch_size}).")

            # Create target tables/collections and stream data per table with per-table error isolation
            migrated_rows_all = 0
            table_errors: List[str] = []

            for idx, t in enumerate(tables_to_migrate):
                if self.cancel_flags.get(job_id, False):
                    job.status = "cancelled"
                    self._log(job, "Migration cancelled by user.")
                    return

                t_status = job.table_statuses[t.name]
                t_status.status = "in_progress"

                try:
                    job.status = "creating_tables"
                    self._log(job, f"Preparing target structure for '{t.name}' (drop_existing={drop_existing})...")
                    target_driver.create_table(t, drop_if_exists=drop_existing)

                    job.status = "migrating_data"
                    self._log(job, f"Starting data streaming for '{t.name}' ({t.estimated_row_count:,} rows)...")

                    offset = 0
                    table_migrated = 0

                    while True:
                        if self.cancel_flags.get(job_id, False):
                            t_status.status = "failed"
                            t_status.error_message = "Cancelled by user"
                            job.status = "cancelled"
                            self._log(job, f"Migration cancelled during table '{t.name}'.")
                            return

                        batch_rows = source_driver.extract_data_batch(
                            table_name=t.name,
                            schema_name=t.schema_name,
                            offset=offset,
                            limit=batch_size
                        )

                        if not batch_rows:
                            break

                        inserted_cnt = target_driver.insert_data_batch(t, batch_rows)

                        table_migrated += inserted_cnt
                        migrated_rows_all += inserted_cnt
                        offset += len(batch_rows)

                        t_status.migrated_rows = table_migrated
                        job.migrated_rows = migrated_rows_all

                        elapsed = max(time.time() - start_time, 0.1)
                        job.elapsed_seconds = round(elapsed, 1)
                        job.rows_per_second = round(migrated_rows_all / elapsed, 1)
                        if job.total_rows > 0:
                            job.progress_percentage = min(round((migrated_rows_all / job.total_rows) * 100, 1), 100.0)
                        else:
                            job.progress_percentage = round(((idx + 1) / max(job.total_tables, 1)) * 100, 1)

                        if len(batch_rows) < batch_size:
                            break

                    # Run post-table finalization hook (e.g., single CSV email dispatch)
                    note = target_driver.finalize_table(t)
                    if note:
                        self._log(job, note)

                    artifact = target_driver.get_output_artifact(t)
                    if artifact and artifact not in job.target_artifacts:
                        job.target_artifacts.append(artifact)

                    t_status.status = "completed"
                    job.completed_tables += 1
                    if job.total_rows == 0:
                        job.progress_percentage = round(((idx + 1) / max(job.total_tables, 1)) * 100, 1)
                    self._log(job, f"Completed table '{t.name}' ({table_migrated:,} rows inserted).")

                except Exception as table_err:
                    t_status.status = "failed"
                    t_status.error_message = str(table_err)
                    job.failed_tables += 1
                    err_msg = f"Table '{t.name}' failed: {str(table_err)}"
                    table_errors.append(err_msg)
                    self._log(job, f"ERROR: {err_msg}")

            # Finalize Job
            elapsed = max(time.time() - start_time, 0.1)
            job.elapsed_seconds = round(elapsed, 1)
            job.rows_per_second = round(migrated_rows_all / elapsed, 1) if migrated_rows_all > 0 else 0.0

            if job.failed_tables == 0:
                job.status = "completed"
                job.progress_percentage = 100.0
                self._log(
                    job,
                    f"SUCCESS: Migration completed in {job.elapsed_seconds}s ({job.completed_tables}/{job.total_tables} tables, {migrated_rows_all:,} rows)."
                )
            elif job.completed_tables > 0:
                job.status = "failed"
                job.error_summary = f"{job.failed_tables} of {job.total_tables} tables failed: " + "; ".join(table_errors[:3])
                self._log(job, f"ERROR: Migration finished with {job.failed_tables} failed table(s).")
            else:
                job.status = "failed"
                job.error_summary = "; ".join(table_errors[:3])
                self._log(job, "ERROR: All selected tables failed to migrate.")

        except Exception as e:
            job.status = "failed"
            job.error_summary = str(e)
            elapsed = max(time.time() - start_time, 0.1)
            job.elapsed_seconds = round(elapsed, 1)
            self._log(job, f"ERROR: Migration failed with exception: {str(e)}")
        finally:
            if source_driver:
                source_driver.close()
            if target_driver:
                target_driver.close()

    def get_job(self, job_id: str) -> Optional[JobProgress]:
        return self.jobs.get(job_id)

    def list_jobs(self) -> List[JobProgress]:
        return sorted(list(self.jobs.values()), key=lambda j: j.created_at, reverse=True)

    def cancel_job(self, job_id: str) -> bool:
        if job_id in self.jobs:
            self.cancel_flags[job_id] = True
            return True
        return False
