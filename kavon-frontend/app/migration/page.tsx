'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  Database,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Play,
  StopCircle,
  Server,
  Layers,
  Table as TableIcon,
  Zap,
  Activity,
  ChevronRight,
  FileCode,
  Box,
  Sliders,
  Terminal,
  Check,
  X,
  Search,
  ArrowLeft,
  Cloud,
  FileSpreadsheet,
  Bookmark,
  Trash2,
  Download,
  Archive,
  History,
  RotateCcw,
  Eye,
  Key,
  Lock,
  User,
  LogOut
} from 'lucide-react';

interface ColumnAST {
  name: string;
  data_type: string;
  original_type: string;
  length?: number | null;
  precision?: number | null;
  scale?: number | null;
  nullable: boolean;
  primary_key: boolean;
  auto_increment?: boolean;
  default_value?: string | null;
}

interface TableAST {
  name: string;
  schema_name?: string;
  columns: ColumnAST[];
  primary_keys: string[];
  estimated_row_count: number;
}

interface SchemaAST {
  database_name: string;
  engine_type: string;
  schemas: string[];
  tables: TableAST[];
}

interface ConnectionConfig {
  engine_type: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  schema?: string;
  warehouse?: string;
  account?: string;
  role?: string;
  connection_string?: string;
  sqlite_file_path?: string;
}

interface SavedConnectionProfile {
  id: string;
  name: string;
  config: ConnectionConfig;
  created_at: string;
}

interface TableMigrationStatus {
  table_name: string;
  total_rows: number;
  migrated_rows: number;
  status: 'pending' | 'in_progress' | 'completed' | 'failed';
  error_message?: string;
}

interface JobProgress {
  job_id: string;
  source_engine: string;
  target_engine: string;
  status: 'pending' | 'extracting_schema' | 'creating_tables' | 'migrating_data' | 'completed' | 'failed' | 'cancelled';
  total_tables: number;
  completed_tables: number;
  failed_tables?: number;
  total_rows: number;
  migrated_rows: number;
  progress_percentage: number;
  rows_per_second: number;
  elapsed_seconds: number;
  table_statuses: Record<string, TableMigrationStatus>;
  logs: string[];
  created_at: string;
  error_summary?: string;
  target_artifacts?: string[];
}

interface PreviewTable {
  table_name: string;
  schema_name?: string;
  estimated_row_count?: number;
  columns: {
    name: string;
    canonical_type: string;
    source_raw_type: string;
    target_mapped_type: string;
    length?: number | null;
    precision?: number | null;
    scale?: number | null;
    nullable: boolean;
    primary_key: boolean;
  }[];
  sample_rows: Record<string, any>[];
}

const CANONICAL_TYPES = [
  'INTEGER',
  'BIGINT',
  'VARCHAR',
  'TEXT',
  'DECIMAL',
  'FLOAT',
  'DATETIME',
  'BOOLEAN',
  'BLOB',
  'JSON'
];

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://kavon-api:8100';
};

const getCsrfToken = (): string => {
  if (typeof document === 'undefined') return '';
  const cookies = document.cookie.split('; ');
  for (const name of ['__Host-kavon_csrf', 'kavon_csrf']) {
    const match = cookies.find((c) => c.startsWith(`${name}=`));
    if (match) return decodeURIComponent(match.split('=').slice(1).join('='));
  }
  return '';
};

const authFetch = (url: string, init: RequestInit = {}) => {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) headers.set('X-CSRF-Token', csrf);
  }
  return fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });
};

/** Client-side mirror of TypeTranslator.canonical_to_target so Step 3 edits show live DDL immediately. */
function computeTargetDdlType(
  targetEngine: string,
  canonicalType: string,
  col: { length?: number | null; precision?: number | null; scale?: number | null; primary_key?: boolean }
): string {
  const engine = targetEngine.toLowerCase();
  const cType = (canonicalType || 'TEXT').toUpperCase();
  const length = col.length && col.length > 0 ? col.length : 255;
  const prec = col.precision && col.precision > 0 ? col.precision : 18;
  const scale = col.scale !== null && col.scale !== undefined && col.scale >= 0 ? col.scale : 2;
  const isPk = !!col.primary_key;

  if (engine === 'mssql') {
    if (cType === 'INTEGER') return 'INT';
    if (cType === 'BIGINT') return 'BIGINT';
    if (cType === 'VARCHAR') return isPk ? `NVARCHAR(${Math.min(length, 450)})` : `NVARCHAR(${length <= 4000 ? length : 'MAX'})`;
    if (cType === 'TEXT') return isPk ? 'NVARCHAR(450)' : 'NVARCHAR(MAX)';
    if (cType === 'DECIMAL') return `DECIMAL(${Math.min(prec, 38)},${scale})`;
    if (cType === 'FLOAT') return 'FLOAT';
    if (cType === 'DATETIME') return 'DATETIME2';
    if (cType === 'BOOLEAN') return 'BIT';
    if (cType === 'BLOB') return 'VARBINARY(MAX)';
    if (cType === 'JSON') return 'NVARCHAR(MAX)';
    return `NVARCHAR(${length})`;
  }
  if (engine === 'snowflake') {
    if (cType === 'INTEGER' || cType === 'BIGINT') return 'NUMBER(38,0)';
    if (cType === 'VARCHAR') return `VARCHAR(${Math.min(length, 16777216)})`;
    if (cType === 'TEXT') return 'VARCHAR(16777216)';
    if (cType === 'DECIMAL') return `NUMBER(${Math.min(prec, 38)},${scale})`;
    if (cType === 'FLOAT') return 'FLOAT';
    if (cType === 'DATETIME') return 'TIMESTAMP_NTZ';
    if (cType === 'BOOLEAN') return 'BOOLEAN';
    if (cType === 'BLOB') return 'BINARY';
    if (cType === 'JSON') return 'VARIANT';
    return 'VARCHAR';
  }
  if (engine === 'postgresql' || engine === 'postgres') {
    if (cType === 'INTEGER') return 'INTEGER';
    if (cType === 'BIGINT') return 'BIGINT';
    if (cType === 'VARCHAR') return col.length && col.length > 0 ? `VARCHAR(${length})` : 'TEXT';
    if (cType === 'TEXT') return 'TEXT';
    if (cType === 'DECIMAL') return `NUMERIC(${Math.min(prec, 1000)},${scale})`;
    if (cType === 'FLOAT') return 'DOUBLE PRECISION';
    if (cType === 'DATETIME') return 'TIMESTAMP';
    if (cType === 'BOOLEAN') return 'BOOLEAN';
    if (cType === 'BLOB') return 'BYTEA';
    if (cType === 'JSON') return 'JSONB';
    return 'TEXT';
  }
  if (engine === 'mysql') {
    if (cType === 'INTEGER') return 'INT';
    if (cType === 'BIGINT') return 'BIGINT';
    if (cType === 'VARCHAR') return isPk ? `VARCHAR(${Math.min(length, 255)})` : length <= 2000 ? `VARCHAR(${length})` : 'TEXT';
    if (cType === 'TEXT') return isPk ? 'VARCHAR(255)' : 'LONGTEXT';
    if (cType === 'DECIMAL') return `DECIMAL(${Math.min(prec, 65)},${Math.min(scale, 30)})`;
    if (cType === 'FLOAT') return 'DOUBLE';
    if (cType === 'DATETIME') return 'DATETIME';
    if (cType === 'BOOLEAN') return 'TINYINT(1)';
    if (cType === 'BLOB') return 'LONGBLOB';
    if (cType === 'JSON') return 'JSON';
    return 'VARCHAR(255)';
  }
  if (engine === 'sqlite') {
    if (cType === 'INTEGER' || cType === 'BIGINT' || cType === 'BOOLEAN') return 'INTEGER';
    if (cType === 'VARCHAR' || cType === 'TEXT' || cType === 'DATETIME' || cType === 'JSON') return 'TEXT';
    if (cType === 'DECIMAL' || cType === 'FLOAT') return 'REAL';
    if (cType === 'BLOB') return 'BLOB';
    return 'TEXT';
  }
  if (engine === 'mongodb') return 'BSON';
  if (engine === 'csv') return 'CSV (UTF-8)';
  return 'VARCHAR(255)';
}

const DB_ENGINES = [
  { id: 'mssql', name: 'SQL Server', icon: Server, defaultPort: 1433, desc: 'Enterprise T-SQL Database' },
  { id: 'snowflake', name: 'Snowflake', icon: Cloud, defaultPort: 443, desc: 'Cloud Data Warehouse' },
  { id: 'mongodb', name: 'MongoDB', icon: Box, defaultPort: 27017, desc: 'NoSQL Document Database' },
  { id: 'postgresql', name: 'PostgreSQL', icon: Database, defaultPort: 5432, desc: 'Object-Relational DBMS' },
  { id: 'mysql', name: 'MySQL', icon: Database, defaultPort: 3306, desc: 'Relational Database Engine' },
  { id: 'sqlite', name: 'SQLite', icon: FileSpreadsheet, defaultPort: 0, desc: 'Local Embedded File Engine' },
  { id: 'csv', name: 'CSV File', icon: FileCode, defaultPort: 0, desc: 'Flat CSV Data File' }
];

export default function UniversalMigrationPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);

  const [currentStep, setCurrentStep] = useState<1 | 2 | 3 | 4>(1);
  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [showJobsModal, setShowJobsModal] = useState(false);
  const [recentJobs, setRecentJobs] = useState<JobProgress[]>([]);

  const showBanner = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusBanner({ text, type });
    setTimeout(() => setStatusBanner(null), 6000);
  };

  // Source Connection Config
  const [sourceConfig, setSourceConfig] = useState<ConnectionConfig>({
    engine_type: 'sqlite',
    sqlite_file_path: 'projects.db',
    database: 'projects.db'
  });

  // Target Connection Config
  const [targetConfig, setTargetConfig] = useState<ConnectionConfig>({
    engine_type: 'csv',
    database: 'portfolio_export.csv',
    sqlite_file_path: 'portfolio_export.csv',
    user: ''
  });

  // Saved Connection Profiles State
  const [savedProfiles, setSavedProfiles] = useState<SavedConnectionProfile[]>([]);
  const [savingTarget, setSavingTarget] = useState<'source' | 'target' | null>(null);
  const [profileNameInput, setProfileNameInput] = useState('');
  const [selectedSourceProfileId, setSelectedSourceProfileId] = useState('');
  const [selectedTargetProfileId, setSelectedTargetProfileId] = useState('');
  const [availableExports, setAvailableExports] = useState<{ filename: string; size_bytes: number; modified_at: string; download_url: string }[]>([]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const raw = localStorage.getItem('saved_db_connections');
      if (raw) {
        try {
          setSavedProfiles(JSON.parse(raw));
        } catch (e) {}
      }
    }
    const verifySession = async () => {
      try {
        const res = await authFetch(`${getApiBaseUrl()}/api/auth/me`);
        if (res.ok) {
          setIsAuthenticated(true);
          fetchRecentJobs();
        }
      } catch {
        // Not authenticated
      } finally {
        setIsCheckingAuth(false);
      }
    };
    verifySession();
  }, []);

  const handleMigrationLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsSubmittingLogin(true);
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput, password: passwordInput })
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setPasswordInput('');
        setIsAuthenticated(true);
        fetchRecentJobs();
      } else {
        setLoginError(data.detail || 'Invalid username or password.');
      }
    } catch {
      setLoginError('Could not reach authentication server.');
    } finally {
      setIsSubmittingLogin(false);
    }
  };

  const handleMigrationLogout = async () => {
    try {
      await authFetch(`${getApiBaseUrl()}/api/auth/logout`, { method: 'POST' });
    } catch {}
    setIsAuthenticated(false);
    window.location.href = '/migration';
  };

  const fetchRecentJobs = async () => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/migration/jobs`);
      if (res.ok) {
        const data = await res.json();
        setRecentJobs(data.jobs || []);
      }
    } catch (e) {}
  };

  const saveConnectionProfile = (target: 'source' | 'target') => {
    if (!profileNameInput.trim()) return;
    const configToSave = target === 'source' ? sourceConfig : targetConfig;
    const newProfile: SavedConnectionProfile = {
      id: `prof_${Date.now()}`,
      name: profileNameInput.trim(),
      config: JSON.parse(JSON.stringify(configToSave)),
      created_at: new Date().toISOString()
    };
    const updated = [newProfile, ...savedProfiles];
    setSavedProfiles(updated);
    if (typeof window !== 'undefined') {
      localStorage.setItem('saved_db_connections', JSON.stringify(updated));
    }
    setProfileNameInput('');
    setSavingTarget(null);
    showBanner(`Saved connection profile "${newProfile.name}".`);
  };

  const deleteConnectionProfile = (id: string) => {
    const updated = savedProfiles.filter(p => p.id !== id);
    setSavedProfiles(updated);
    if (selectedSourceProfileId === id) setSelectedSourceProfileId('');
    if (selectedTargetProfileId === id) setSelectedTargetProfileId('');
    if (typeof window !== 'undefined') {
      localStorage.setItem('saved_db_connections', JSON.stringify(updated));
    }
    showBanner('Removed saved connection profile.');
  };

  const fetchExportedFiles = async () => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/migration/exports`);
      if (res.ok) {
        const data = await res.json();
        setAvailableExports(data.files || []);
      }
    } catch (e) {}
  };

  const handleDeleteExport = async (filename: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      await authFetch(`${getApiBaseUrl()}/api/migration/exports/${encodeURIComponent(filename)}`, { method: 'DELETE' });
      fetchExportedFiles();
    } catch (err) {}
  };

  const handleClearAllExports = async () => {
    try {
      await authFetch(`${getApiBaseUrl()}/api/migration/exports`, { method: 'DELETE' });
      fetchExportedFiles();
    } catch (err) {}
  };

  // Connection Test States
  const [testingSource, setTestingSource] = useState(false);
  const [testingTarget, setTestingTarget] = useState(false);
  const [sourceTestResult, setSourceTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [targetTestResult, setTargetTestResult] = useState<{ success: boolean; message: string } | null>(null);

  // Step 2 Schema Inspection State
  const [inspectingSchema, setInspectingSchema] = useState(false);
  const [schemaAST, setSchemaAST] = useState<SchemaAST | null>(null);
  const [selectedTables, setSelectedTables] = useState<string[]>([]);
  const [searchTableQuery, setSearchTableQuery] = useState('');
  const [dropExisting, setDropExisting] = useState(true);
  const [batchSize, setBatchSize] = useState(5000);

  // Step 3 Type Mapping State
  const [tableASTOverrides, setTableASTOverrides] = useState<TableAST[]>([]);
  const [previewingTransform, setPreviewingTransform] = useState(false);
  const [previewData, setPreviewData] = useState<PreviewTable[]>([]);
  const [expandedSampleTables, setExpandedSampleTables] = useState<Record<string, boolean>>({});

  // Step 4 Execution State
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [jobProgress, setJobProgress] = useState<JobProgress | null>(null);
  const [isStartingJob, setIsStartingJob] = useState(false);
  const logTerminalRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (currentStep === 4 || jobProgress?.status === 'completed') {
      fetchExportedFiles();
      fetchRecentJobs();
    }
  }, [currentStep, jobProgress?.status]);

  // Poll Active Migration Job
  useEffect(() => {
    let interval: NodeJS.Timeout | undefined;
    if (activeJobId && currentStep === 4) {
      const poll = async () => {
        try {
          const res = await authFetch(`${getApiBaseUrl()}/api/migration/jobs/${activeJobId}`);
          if (res.ok) {
            const data: JobProgress = await res.json();
            setJobProgress(data);
            if (data.status === 'completed' || data.status === 'failed' || data.status === 'cancelled') {
              if (interval) clearInterval(interval);
              fetchExportedFiles();
              fetchRecentJobs();
            }
          }
        } catch (e) {}
      };
      poll();
      interval = setInterval(poll, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [activeJobId, currentStep]);

  useEffect(() => {
    if (logTerminalRef.current) {
      logTerminalRef.current.scrollTop = logTerminalRef.current.scrollHeight;
    }
  }, [jobProgress?.logs]);

  const [uploadingCsv, setUploadingCsv] = useState(false);

  const applyPresetDemo = (scenario: 'sqlite-csv' | 'sqlite-postgres' | 'mssql-snowflake' | 'mssql-mongo' | 'mssql-csv' | 'csv-sqlite') => {
    setSourceTestResult(null);
    setTargetTestResult(null);
    if (scenario === 'sqlite-csv') {
      setSourceConfig({
        engine_type: 'sqlite',
        sqlite_file_path: 'projects.db',
        database: 'projects.db'
      });
      setTargetConfig({
        engine_type: 'csv',
        database: 'export.csv',
        sqlite_file_path: 'export.csv',
        user: ''
      });
    } else if (scenario === 'csv-sqlite') {
      setSourceConfig({
        engine_type: 'csv',
        database: 'Users.csv',
        sqlite_file_path: 'Users.csv'
      });
      setTargetConfig({
        engine_type: 'sqlite',
        sqlite_file_path: 'imported_csv.db',
        database: 'imported_csv.db'
      });
    } else if (scenario === 'mssql-snowflake') {
      setSourceConfig({
        engine_type: 'mssql',
        host: 'mssql-prod.company.local',
        port: 1433,
        user: 'migration_admin',
        password: '',
        database: 'ERP_Production',
        schema: 'dbo'
      });
      setTargetConfig({
        engine_type: 'snowflake',
        account: 'org_acct.us-east-2',
        warehouse: 'MIGRATION_WH',
        user: 'SNOWFLAKE_INGEST',
        password: '',
        database: 'RAW_INGESTION_DB',
        schema: 'PUBLIC',
        role: ''
      });
    } else if (scenario === 'mssql-mongo') {
      setSourceConfig({
        engine_type: 'mssql',
        host: 'mssql-prod.company.local',
        port: 1433,
        user: 'sa',
        password: '',
        database: 'CustomerPortal',
        schema: 'dbo'
      });
      setTargetConfig({
        engine_type: 'mongodb',
        host: 'mongo-cluster.company.local',
        port: 27017,
        user: 'mongo_admin',
        password: '',
        database: 'customer_documents_db'
      });
    } else if (scenario === 'mssql-csv') {
      setSourceConfig({
        engine_type: 'mssql',
        host: 'mssql-prod.company.local',
        port: 1433,
        user: 'migration_admin',
        password: '',
        database: 'ERP_Production',
        schema: 'dbo'
      });
      setTargetConfig({
        engine_type: 'csv',
        database: 'Customer_Export.csv',
        sqlite_file_path: 'Customer_Export.csv',
        user: ''
      });
    } else {
      setSourceConfig({
        engine_type: 'sqlite',
        sqlite_file_path: 'projects.db',
        database: 'projects.db'
      });
      setTargetConfig({
        engine_type: 'postgresql',
        host: 'kavon-postgres',
        port: 5432,
        user: 'kavon',
        password: 'postgrespassword',
        database: 'your_db_name',
        schema: 'public'
      });
    }
  };

  const handleCsvFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingCsv(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await authFetch(`${getApiBaseUrl()}/api/migration/upload-csv`, {
        method: 'POST',
        body: formData
      });

      const data = await res.json();
      if (res.ok && data.success && data.filepath) {
        setSourceConfig({
          ...sourceConfig,
          engine_type: 'csv',
          database: data.filepath,
          sqlite_file_path: data.filepath
        });
        setSourceTestResult({ success: true, message: `Uploaded '${data.filename}' (${round(data.size_bytes / 1024)} KB)` });
        showBanner(`Uploaded '${data.filename}' successfully. Ready to inspect schema.`);
      } else {
        showBanner(data.detail || data.message || 'CSV upload failed.', 'error');
      }
    } catch (err: any) {
      showBanner('Failed to upload CSV file: ' + (err.message || 'Unknown error'), 'error');
    } finally {
      setUploadingCsv(false);
    }
  };

  const handleTestConnection = async (type: 'source' | 'target') => {
    const isSource = type === 'source';
    if (isSource) setTestingSource(true);
    else setTestingTarget(true);

    try {
      const config = isSource ? { ...sourceConfig } : { ...targetConfig };
      if (config.host && (config.host.startsWith('http://') || config.host.startsWith('https://'))) {
        config.host = config.host.replace(/^https?:\/\//i, '');
      }

      const res = await authFetch(`${getApiBaseUrl()}/api/migration/test-connection`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, role: type })
      });
      const data = await res.json();
      if (isSource) setSourceTestResult(data);
      else setTargetTestResult(data);
    } catch (e: any) {
      const errRes = { success: false, message: e.message || 'Connection failed' };
      if (isSource) setSourceTestResult(errRes);
      else setTargetTestResult(errRes);
    } finally {
      if (isSource) setTestingSource(false);
      else setTestingTarget(false);
    }
  };

  const handleInspectSchema = async () => {
    setInspectingSchema(true);
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/migration/inspect-schema`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: sourceConfig })
      });
      const data = await res.json();
      if (res.ok && data.success && data.schema) {
        setSchemaAST(data.schema);
        setSelectedTables(data.schema.tables.map((t: TableAST) => t.name));
        setTableASTOverrides(JSON.parse(JSON.stringify(data.schema.tables)));
        setCurrentStep(2);
      } else {
        showBanner(data.detail || data.message || 'Failed to inspect source schema.', 'error');
      }
    } catch (e) {
      showBanner('Failed to inspect source schema. Please verify host and credentials.', 'error');
    } finally {
      setInspectingSchema(false);
    }
  };

  const handleFetchPreview = async () => {
    setPreviewingTransform(true);
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/migration/preview-transformation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_config: sourceConfig,
          target_engine: targetConfig.engine_type,
          selected_tables: selectedTables,
          sample_rows_limit: 5
        })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        const previews: PreviewTable[] = data.previews || [];
        setPreviewData(previews);
        // Ensure tableASTOverrides is synchronized with selected tables
        if (schemaAST) {
          setTableASTOverrides(prev => {
            const existingMap = new Map(prev.map(t => [t.name, t]));
            return schemaAST.tables
              .filter(t => selectedTables.includes(t.name))
              .map(t => existingMap.get(t.name) || JSON.parse(JSON.stringify(t)));
          });
        }
        setCurrentStep(3);
      } else {
        showBanner(data.detail || 'Failed to generate transformation preview.', 'error');
      }
    } catch (e) {
      showBanner('Failed to fetch transformation preview.', 'error');
    } finally {
      setPreviewingTransform(false);
    }
  };

  // Interactive Step 3 Override Handlers
  const handleOverrideColumn = (
    tableName: string,
    colName: string,
    updates: Partial<Pick<ColumnAST, 'data_type' | 'nullable' | 'primary_key'>>
  ) => {
    setTableASTOverrides(prev =>
      prev.map(tbl => {
        if (tbl.name !== tableName) return tbl;
        const nextCols = tbl.columns.map(c => (c.name === colName ? { ...c, ...updates } : c));
        const nextPks = nextCols.filter(c => c.primary_key).map(c => c.name);
        return { ...tbl, columns: nextCols, primary_keys: nextPks };
      })
    );

    setPreviewData(prev =>
      prev.map(tbl => {
        if (tbl.table_name !== tableName) return tbl;
        return {
          ...tbl,
          columns: tbl.columns.map(col => {
            if (col.name !== colName) return col;
            const nextCanonical = updates.data_type ?? col.canonical_type;
            const nextPk = updates.primary_key ?? col.primary_key;
            const nextNullable = updates.nullable ?? col.nullable;
            return {
              ...col,
              canonical_type: nextCanonical,
              primary_key: nextPk,
              nullable: nextNullable,
              target_mapped_type: computeTargetDdlType(targetConfig.engine_type, nextCanonical, {
                length: col.length,
                precision: col.precision,
                scale: col.scale,
                primary_key: nextPk
              })
            };
          })
        };
      })
    );
  };

  const handleStartMigration = async () => {
    setIsStartingJob(true);
    try {
      const selectedOverrides = tableASTOverrides.filter(t => selectedTables.includes(t.name));
      const res = await authFetch(`${getApiBaseUrl()}/api/migration/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source_config: sourceConfig,
          target_config: targetConfig,
          selected_tables: selectedTables,
          table_ast_overrides: selectedOverrides,
          drop_existing: dropExisting,
          batch_size: batchSize
        })
      });
      const data = await res.json();
      if (res.ok && data.success && data.job_id) {
        setJobProgress(null);
        setActiveJobId(data.job_id);
        setCurrentStep(4);
      } else {
        showBanner(data.detail || 'Failed to start migration execution.', 'error');
      }
    } catch (e) {
      showBanner('Failed to start migration execution.', 'error');
    } finally {
      setIsStartingJob(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJobId) return;
    try {
      await authFetch(`${getApiBaseUrl()}/api/migration/jobs/${activeJobId}/cancel`, { method: 'POST' });
    } catch (e) {}
  };

  const handleResetWizard = () => {
    setActiveJobId(null);
    setJobProgress(null);
    setCurrentStep(1);
  };

  const filteredTables =
    schemaAST?.tables.filter(t => t.name.toLowerCase().includes(searchTableQuery.toLowerCase())) || [];

  const totalSelectedRows =
    schemaAST?.tables
      .filter(t => selectedTables.includes(t.name))
      .reduce((acc, t) => acc + (t.estimated_row_count || 0), 0) || 0;

  const inputClass =
    'w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25';

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] flex items-center justify-center text-sm text-[#6c757d]">
        Checking admin session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] flex flex-col">
        <nav className="bg-[#212529] text-white border-b border-[#343a40]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
            <Link href="/" className="text-base font-semibold text-white inline-flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0dcaf0]" />
              Universal Database Migration
            </Link>
            <Link href="/" className="text-sm text-white/80 hover:text-white inline-flex items-center gap-1.5">
              <ArrowLeft className="w-4 h-4" /> Back to Portfolio
            </Link>
          </div>
        </nav>

        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0d6efd]" />
              <h1 className="text-base font-semibold text-[#212529]">Admin Sign-In Required</h1>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-[#6c757d]">
                The Universal Database Migration Engine connects to live database servers and requires an authenticated admin session.
              </p>

              {loginError && (
                <div className="rounded border border-[#f5c2c7] bg-[#f8d7da] text-[#842029] px-3.5 py-2.5 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <form onSubmit={handleMigrationLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#212529] mb-1">Username</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6c757d] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      required
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      placeholder="admin"
                      className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#212529] mb-1">Password</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6c757d] absolute left-3 top-2.5" />
                    <input
                      type="password"
                      required
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="Enter admin password"
                      className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingLogin}
                  className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-60 text-white text-sm font-medium rounded cursor-pointer"
                >
                  {isSubmittingLogin ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529] pb-16">
      {/* Bootstrap Dark Navbar */}
      <nav className="bg-[#212529] text-white border-b border-[#343a40]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Portfolio
            </Link>
            <span className="text-white/30">|</span>
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#0dcaf0]" />
              <h1 className="text-base font-semibold text-white">Universal Database Migration</h1>
            </div>
            <span className="px-2 py-0.5 text-xs bg-[#6c757d] text-white rounded hidden sm:inline">
              v2.5
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleMigrationLogout}
              className="px-2.5 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
            <button
              type="button"
              onClick={() => {
                fetchRecentJobs();
                setShowJobsModal(true);
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <History className="w-3.5 h-3.5" />
              Jobs ({recentJobs.length})
            </button>

            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) {
                  applyPresetDemo(e.target.value as any);
                  e.target.value = '';
                }
              }}
              className="bg-white text-[#212529] border border-[#ced4da] text-xs rounded px-2.5 py-1.5 focus:outline-none cursor-pointer"
            >
              <option value="" disabled>-- Load Migration Preset --</option>
              <option value="sqlite-csv">SQLite (projects.db) &rarr; CSV Export</option>
              <option value="sqlite-postgres">SQLite (projects.db) &rarr; PostgreSQL (Homelab)</option>
              <option value="csv-sqlite">CSV File &rarr; SQLite Database</option>
              <option value="mssql-snowflake">SQL Server &rarr; Snowflake</option>
              <option value="mssql-mongo">SQL Server &rarr; MongoDB</option>
              <option value="mssql-csv">SQL Server &rarr; CSV Export</option>
            </select>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Flash Status Alert */}
        {statusBanner && (
          <div
            className={`px-4 py-3 rounded border flex items-center justify-between text-sm ${
              statusBanner.type === 'success'
                ? 'bg-[#d1e7dd] border-[#badbcc] text-[#0f5132]'
                : 'bg-[#f8d7da] border-[#f5c2c7] text-[#842029]'
            }`}
          >
            <div className="flex items-center gap-2">
              {statusBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusBanner.text}</span>
            </div>
            <button onClick={() => setStatusBanner(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Step Navigation Bar */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { step: 1, title: 'Connections', icon: Server, desc: 'Source & Target DB' },
            { step: 2, title: 'Scope & Schema', icon: Layers, desc: 'Table Selection' },
            { step: 3, title: 'Type Mapping', icon: Sliders, desc: 'AST & Sample Preview' },
            { step: 4, title: 'Execution', icon: Activity, desc: 'Live Stream & Exports' }
          ].map((s) => {
            const isActive = currentStep === s.step;
            const isDone = currentStep > s.step;
            return (
              <div
                key={s.step}
                className={`p-3.5 rounded-md border bg-white ${
                  isActive
                    ? 'border-[#0d6efd] ring-1 ring-[#0d6efd]/25'
                    : isDone
                    ? 'border-[#198754]'
                    : 'border-[#dee2e6]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-8 h-8 rounded flex items-center justify-center font-semibold text-sm shrink-0 ${
                      isActive
                        ? 'bg-[#0d6efd] text-white'
                        : isDone
                        ? 'bg-[#198754] text-white'
                        : 'bg-[#e9ecef] text-[#6c757d]'
                    }`}
                  >
                    {isDone ? <Check className="w-4 h-4" /> : s.step}
                  </div>
                  <div>
                    <h3 className={`text-sm font-semibold ${isActive ? 'text-[#0d6efd]' : 'text-[#212529]'}`}>
                      {s.title}
                    </h3>
                    <p className="text-xs text-[#6c757d]">{s.desc}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* STEP 1: Connections Setup */}
        {currentStep === 1 && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* SOURCE DB CARD */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-[#0d6efd] text-white text-xs font-semibold rounded">
                      Source
                    </span>
                    <h2 className="text-base font-semibold text-[#212529]">Source Database</h2>
                  </div>

                  {sourceConfig.engine_type !== 'csv' && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={selectedSourceProfileId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setSelectedSourceProfileId(id);
                          const prof = savedProfiles.find(p => p.id === id);
                          if (prof) {
                            setSourceConfig(JSON.parse(JSON.stringify(prof.config)));
                            setSourceTestResult(null);
                          }
                        }}
                        className="bg-white text-[#212529] border border-[#ced4da] text-xs rounded px-2 py-1 focus:outline-none cursor-pointer max-w-[160px]"
                      >
                        <option value="">Load Saved...</option>
                        {savedProfiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.config.engine_type.toUpperCase()})
                          </option>
                        ))}
                      </select>

                      {selectedSourceProfileId && (
                        <button
                          type="button"
                          onClick={() => deleteConnectionProfile(selectedSourceProfileId)}
                          className="p-1 text-[#dc3545] hover:bg-[#f8d7da] border border-[#f5c2c7] rounded cursor-pointer"
                          title="Delete selected profile"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setProfileNameInput('');
                          setSavingTarget('source');
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-[#e9ecef] text-[#0d6efd] border border-[#ced4da] rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5" /> Save
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {DB_ENGINES.map((eng) => {
                      const Icon = eng.icon;
                      const isSelected = sourceConfig.engine_type === eng.id;
                      return (
                        <button
                          key={eng.id}
                          type="button"
                          onClick={() => {
                            setSourceConfig({
                              ...sourceConfig,
                              engine_type: eng.id,
                              port: eng.defaultPort,
                              schema: eng.id === 'mssql' ? 'dbo' : eng.id === 'snowflake' ? 'PUBLIC' : eng.id === 'postgresql' ? 'public' : sourceConfig.schema
                            });
                            setSourceTestResult(null);
                          }}
                          className={`p-2.5 rounded border text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#cfe2ff]/50 border-[#0d6efd] text-[#084298]'
                              : 'bg-white border-[#dee2e6] hover:bg-[#f8f9fa] text-[#495057]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-semibold text-xs">
                            <Icon className={`w-4 h-4 ${isSelected ? 'text-[#0d6efd]' : 'text-[#6c757d]'}`} />
                            <span>{eng.name}</span>
                          </div>
                          <div className="text-[11px] text-[#6c757d] mt-0.5 truncate">{eng.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-3">
                    {sourceConfig.engine_type === 'csv' ? (
                      <div className="space-y-3">
                        <div>
                          <label className="block text-xs font-medium text-[#495057] mb-1">Upload CSV File (Max 25 MB)</label>
                          <input
                            type="file"
                            accept=".csv"
                            onChange={handleCsvFileUpload}
                            disabled={uploadingCsv}
                            className="w-full bg-white border border-[#ced4da] text-xs text-[#212529] rounded p-1.5 file:mr-3 file:py-1 file:px-3 file:rounded file:border-0 file:text-xs file:font-medium file:bg-[#0d6efd] file:text-white hover:file:bg-[#0b5ed7] cursor-pointer"
                          />
                          {uploadingCsv && <p className="text-xs text-[#0d6efd] mt-1">Uploading CSV file...</p>}
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#495057] mb-1">CSV File Name (in exports/)</label>
                          <input
                            type="text"
                            value={sourceConfig.sqlite_file_path || sourceConfig.database || ''}
                            onChange={(e) => setSourceConfig({ ...sourceConfig, sqlite_file_path: e.target.value, database: e.target.value })}
                            placeholder="data_export.csv"
                            className={inputClass}
                          />
                        </div>
                      </div>
                    ) : sourceConfig.engine_type === 'sqlite' ? (
                      <div>
                        <label className="block text-xs font-medium text-[#495057] mb-1">SQLite Database File Name</label>
                        <input
                          type="text"
                          value={sourceConfig.sqlite_file_path || ''}
                          onChange={(e) => setSourceConfig({ ...sourceConfig, sqlite_file_path: e.target.value, database: e.target.value })}
                          placeholder="projects.db"
                          className={inputClass}
                        />
                        <p className="text-[11px] text-[#6c757d] mt-1">
                          Resolves existing SQLite files from the API folder (e.g. <code>projects.db</code>) or <code>exports/</code>.
                        </p>
                      </div>
                    ) : sourceConfig.engine_type === 'snowflake' ? (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Account Identifier</label>
                            <input
                              type="text"
                              value={sourceConfig.account || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, account: e.target.value })}
                              placeholder="org-account.region"
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Warehouse</label>
                            <input
                              type="text"
                              value={sourceConfig.warehouse || 'COMPUTE_WH'}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, warehouse: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Username</label>
                            <input
                              type="text"
                              value={sourceConfig.user || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, user: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Password</label>
                            <input
                              type="password"
                              value={sourceConfig.password || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, password: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Database</label>
                            <input
                              type="text"
                              value={sourceConfig.database || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, database: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Schema</label>
                            <input
                              type="text"
                              value={sourceConfig.schema || 'PUBLIC'}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, schema: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Role (Optional)</label>
                            <input
                              type="text"
                              value={sourceConfig.role || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, role: e.target.value })}
                              placeholder="Default role"
                              className={inputClass}
                            />
                          </div>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-2">
                            <label className="block text-xs font-medium text-[#495057] mb-1">Host / Server Name</label>
                            <input
                              type="text"
                              value={sourceConfig.host || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, host: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Port</label>
                            <input
                              type="number"
                              value={sourceConfig.port || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, port: e.target.value ? parseInt(e.target.value) : 0 })}
                              placeholder="1433"
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Username</label>
                            <input
                              type="text"
                              value={sourceConfig.user || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, user: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Password</label>
                            <input
                              type="password"
                              value={sourceConfig.password || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, password: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Database Name</label>
                            <input
                              type="text"
                              value={sourceConfig.database || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, database: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          {sourceConfig.engine_type !== 'mongodb' && sourceConfig.engine_type !== 'mysql' && (
                            <div>
                              <label className="block text-xs font-medium text-[#495057] mb-1">Schema</label>
                              <input
                                type="text"
                                value={sourceConfig.schema || (sourceConfig.engine_type === 'mssql' ? 'dbo' : 'public')}
                                onChange={(e) => setSourceConfig({ ...sourceConfig, schema: e.target.value })}
                                className={inputClass}
                              />
                            </div>
                          )}
                        </div>

                        {(sourceConfig.engine_type === 'mongodb' || sourceConfig.engine_type === 'postgresql') && (
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">
                              Connection URI (Optional override, e.g. Atlas / Cloud URI)
                            </label>
                            <input
                              type="text"
                              value={sourceConfig.connection_string || ''}
                              onChange={(e) => setSourceConfig({ ...sourceConfig, connection_string: e.target.value })}
                              placeholder={sourceConfig.engine_type === 'mongodb' ? 'mongodb+srv://user:pass@cluster...' : 'postgresql://user:pass@host:5432/db'}
                              className={`${inputClass} font-mono text-xs`}
                            />
                          </div>
                        )}
                      </>
                    )}

                    <div className="pt-2 border-t border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
                      <button
                        onClick={() => handleTestConnection('source')}
                        disabled={testingSource}
                        className="px-3 py-1.5 bg-white hover:bg-[#e9ecef] text-[#212529] rounded text-xs font-medium inline-flex items-center gap-1.5 border border-[#ced4da] transition-colors cursor-pointer"
                      >
                        {testingSource ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Zap className="w-3.5 h-3.5 text-[#0d6efd]" />
                        )}
                        Test Source Connection
                      </button>

                      {sourceTestResult && (
                        <span
                          className={`text-xs font-medium flex items-center gap-1 ${
                            sourceTestResult.success ? 'text-[#198754]' : 'text-[#dc3545]'
                          }`}
                        >
                          {sourceTestResult.success ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0" />
                          )}
                          <span>{sourceTestResult.message}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* TARGET DB CARD */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 bg-[#198754] text-white text-xs font-semibold rounded">
                      Target
                    </span>
                    <h2 className="text-base font-semibold text-[#212529]">Destination Database</h2>
                  </div>

                  {targetConfig.engine_type !== 'csv' && (
                    <div className="flex items-center gap-1.5">
                      <select
                        value={selectedTargetProfileId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setSelectedTargetProfileId(id);
                          const prof = savedProfiles.find(p => p.id === id);
                          if (prof) {
                            setTargetConfig(JSON.parse(JSON.stringify(prof.config)));
                            setTargetTestResult(null);
                          }
                        }}
                        className="bg-white text-[#212529] border border-[#ced4da] text-xs rounded px-2 py-1 focus:outline-none cursor-pointer max-w-[160px]"
                      >
                        <option value="">Load Saved...</option>
                        {savedProfiles.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.config.engine_type.toUpperCase()})
                          </option>
                        ))}
                      </select>

                      {selectedTargetProfileId && (
                        <button
                          type="button"
                          onClick={() => deleteConnectionProfile(selectedTargetProfileId)}
                          className="p-1 text-[#dc3545] hover:bg-[#f8d7da] border border-[#f5c2c7] rounded cursor-pointer"
                          title="Delete selected profile"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          setProfileNameInput('');
                          setSavingTarget('target');
                        }}
                        className="px-2.5 py-1 bg-white hover:bg-[#e9ecef] text-[#198754] border border-[#ced4da] rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Bookmark className="w-3.5 h-3.5" /> Save
                      </button>
                    </div>
                  )}
                </div>

                <div className="p-4 space-y-5">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {DB_ENGINES.map((eng) => {
                      const Icon = eng.icon;
                      const isSelected = targetConfig.engine_type === eng.id;
                      return (
                        <button
                          key={eng.id}
                          type="button"
                          onClick={() => {
                            setTargetConfig({
                              ...targetConfig,
                              engine_type: eng.id,
                              port: eng.defaultPort,
                              schema: eng.id === 'mssql' ? 'dbo' : eng.id === 'snowflake' ? 'PUBLIC' : 'public'
                            });
                            setTargetTestResult(null);
                          }}
                          className={`p-2.5 rounded border text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#d1e7dd]/50 border-[#198754] text-[#0f5132]'
                              : 'bg-white border-[#dee2e6] hover:bg-[#f8f9fa] text-[#495057]'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 font-semibold text-xs">
                            <Icon className={`w-4 h-4 ${isSelected ? 'text-[#198754]' : 'text-[#6c757d]'}`} />
                            <span>{eng.name}</span>
                          </div>
                          <div className="text-[11px] text-[#6c757d] mt-0.5 truncate">{eng.desc}</div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-3">
                    {targetConfig.engine_type === 'csv' ? (
                      <div className="space-y-3">
                        <div className="p-3 bg-[#cff4fc] border border-[#b6effb] rounded text-xs text-[#055160] flex items-start gap-2">
                          <FileSpreadsheet className="w-4 h-4 shrink-0 mt-0.5" />
                          <div>
                            <div className="font-semibold mb-0.5">Multi-Table CSV Export Mode</div>
                            <p className="leading-relaxed">
                              All selected tables are exported as UTF-8 <code>.csv</code> files available for direct download or bulk <code>.ZIP</code> archive in Step 4.
                            </p>
                          </div>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#495057] mb-1">
                            Recipient Email Address (Optional SMTP Dispatch)
                          </label>
                          <input
                            type="email"
                            value={targetConfig.user || ''}
                            onChange={(e) => setTargetConfig({ ...targetConfig, user: e.target.value })}
                            placeholder="admin@company.com (requires SMTP_HOST env var)"
                            className={inputClass}
                          />
                        </div>
                      </div>
                    ) : targetConfig.engine_type === 'snowflake' ? (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Account Identifier</label>
                            <input
                              type="text"
                              value={targetConfig.account || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, account: e.target.value })}
                              placeholder="org-account.region"
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Warehouse Name</label>
                            <input
                              type="text"
                              value={targetConfig.warehouse || 'COMPUTE_WH'}
                              onChange={(e) => setTargetConfig({ ...targetConfig, warehouse: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Username</label>
                            <input
                              type="text"
                              value={targetConfig.user || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, user: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Password</label>
                            <input
                              type="password"
                              value={targetConfig.password || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, password: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Database Name</label>
                            <input
                              type="text"
                              value={targetConfig.database || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, database: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Schema</label>
                            <input
                              type="text"
                              value={targetConfig.schema || 'PUBLIC'}
                              onChange={(e) => setTargetConfig({ ...targetConfig, schema: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Role (Optional)</label>
                            <input
                              type="text"
                              value={targetConfig.role || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, role: e.target.value })}
                              placeholder="Default role"
                              className={inputClass}
                            />
                          </div>
                        </div>
                      </>
                    ) : targetConfig.engine_type === 'sqlite' ? (
                      <div>
                        <label className="block text-xs font-medium text-[#495057] mb-1">
                          Target SQLite Output File Name
                        </label>
                        <input
                          type="text"
                          value={targetConfig.sqlite_file_path || 'migrated_target.db'}
                          onChange={(e) => setTargetConfig({ ...targetConfig, sqlite_file_path: e.target.value, database: e.target.value })}
                          className={inputClass}
                        />
                        <p className="text-[11px] text-[#6c757d] mt-1">
                          Created inside <code>exports/</code> and available for direct download in Step 4.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-3">
                          <div className="col-span-2">
                            <label className="block text-xs font-medium text-[#495057] mb-1">Host / Server Name</label>
                            <input
                              type="text"
                              value={targetConfig.host || ''}
                              onChange={(e) => {
                                const val = e.target.value.replace(/^https?:\/\//i, '');
                                setTargetConfig({ ...targetConfig, host: val });
                              }}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Port</label>
                            <input
                              type="number"
                              value={targetConfig.port || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, port: e.target.value ? parseInt(e.target.value) : 0 })}
                              placeholder={`${DB_ENGINES.find(e => e.id === targetConfig.engine_type)?.defaultPort || 1433}`}
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Username</label>
                            <input
                              type="text"
                              value={targetConfig.user || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, user: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Password</label>
                            <input
                              type="password"
                              value={targetConfig.password || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, password: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">Database Name</label>
                            <input
                              type="text"
                              value={targetConfig.database || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, database: e.target.value })}
                              className={inputClass}
                            />
                          </div>
                          {targetConfig.engine_type !== 'mongodb' && targetConfig.engine_type !== 'mysql' && (
                            <div>
                              <label className="block text-xs font-medium text-[#495057] mb-1">Schema</label>
                              <input
                                type="text"
                                value={targetConfig.schema || (targetConfig.engine_type === 'mssql' ? 'dbo' : 'public')}
                                onChange={(e) => setTargetConfig({ ...targetConfig, schema: e.target.value })}
                                className={inputClass}
                              />
                            </div>
                          )}
                        </div>

                        {(targetConfig.engine_type === 'mongodb' || targetConfig.engine_type === 'postgresql') && (
                          <div>
                            <label className="block text-xs font-medium text-[#495057] mb-1">
                              Connection URI (Optional override)
                            </label>
                            <input
                              type="text"
                              value={targetConfig.connection_string || ''}
                              onChange={(e) => setTargetConfig({ ...targetConfig, connection_string: e.target.value })}
                              placeholder={targetConfig.engine_type === 'mongodb' ? 'mongodb+srv://user:pass@cluster...' : 'postgresql://user:pass@host:5432/db'}
                              className={`${inputClass} font-mono text-xs`}
                            />
                          </div>
                        )}
                      </>
                    )}

                    <div className="pt-2 border-t border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
                      <button
                        onClick={() => handleTestConnection('target')}
                        disabled={testingTarget}
                        className="px-3 py-1.5 bg-white hover:bg-[#e9ecef] text-[#212529] rounded text-xs font-medium inline-flex items-center gap-1.5 border border-[#ced4da] transition-colors cursor-pointer"
                      >
                        {testingTarget ? (
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Zap className="w-3.5 h-3.5 text-[#198754]" />
                        )}
                        Test Target Connection
                      </button>

                      {targetTestResult && (
                        <span
                          className={`text-xs font-medium flex items-center gap-1 ${
                            targetTestResult.success ? 'text-[#198754]' : 'text-[#dc3545]'
                          }`}
                        >
                          {targetTestResult.success ? (
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                          ) : (
                            <AlertCircle className="w-4 h-4 shrink-0" />
                          )}
                          <span>{targetTestResult.message}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Proceed Button */}
            <div className="flex justify-end">
              <button
                onClick={handleInspectSchema}
                disabled={inspectingSchema}
                className="px-5 py-2.5 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium text-sm rounded inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {inspectingSchema ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Inspecting Source Schema...
                  </>
                ) : (
                  <>
                    Inspect Catalog &amp; Continue
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: Scope & Table Selector */}
        {currentStep === 2 && schemaAST && (
          <div className="space-y-5">
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#212529]">
                    Inspected Database: <span className="text-[#0d6efd]">{schemaAST.database_name}</span>
                  </h2>
                  <p className="text-xs text-[#6c757d]">
                    {selectedTables.length} of {schemaAST.tables.length} tables selected ({totalSelectedRows.toLocaleString()} estimated rows).
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#6c757d] absolute left-2.5 top-2" />
                    <input
                      type="text"
                      placeholder="Filter tables..."
                      value={searchTableQuery}
                      onChange={(e) => setSearchTableQuery(e.target.value)}
                      className="bg-white border border-[#ced4da] rounded pl-8 pr-3 py-1.5 text-xs text-[#212529] focus:outline-none focus:border-[#86b7fe] w-56"
                    />
                  </div>
                  <button
                    onClick={() => {
                      if (selectedTables.length === schemaAST.tables.length) setSelectedTables([]);
                      else setSelectedTables(schemaAST.tables.map(t => t.name));
                    }}
                    className="text-xs bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] px-3 py-1.5 rounded font-medium cursor-pointer"
                  >
                    {selectedTables.length === schemaAST.tables.length ? 'Deselect All' : 'Select All'}
                  </button>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {filteredTables.length === 0 ? (
                  <p className="text-sm text-[#6c757d] text-center py-6">
                    No tables found matching &ldquo;{searchTableQuery}&rdquo;.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredTables.map((t) => {
                      const isChecked = selectedTables.includes(t.name);
                      return (
                        <div
                          key={t.name}
                          onClick={() => {
                            if (isChecked) setSelectedTables(selectedTables.filter(name => name !== t.name));
                            else setSelectedTables([...selectedTables, t.name]);
                          }}
                          className={`p-3.5 rounded border cursor-pointer transition-colors ${
                            isChecked
                              ? 'bg-[#cfe2ff]/35 border-[#0d6efd]'
                              : 'bg-white border-[#dee2e6] hover:bg-[#f8f9fa]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {}}
                              className="mt-1 accent-[#0d6efd]"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-sm text-[#212529] flex items-center gap-1.5 truncate">
                                <TableIcon className="w-3.5 h-3.5 text-[#0d6efd] shrink-0" />
                                <span className="truncate">{t.name}</span>
                              </div>
                              <div className="text-xs text-[#6c757d] mt-0.5">
                                {t.columns.length} Columns &middot; {t.estimated_row_count.toLocaleString()} Rows
                              </div>
                              {t.primary_keys && t.primary_keys.length > 0 && (
                                <div className="text-[11px] text-[#495057] font-mono mt-1 flex items-center gap-1 truncate">
                                  <Key className="w-3 h-3 text-[#6c757d] shrink-0" />
                                  PK: {t.primary_keys.join(', ')}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Migration Execution Options */}
                <div className="bg-[#f8f9fa] border border-[#dee2e6] rounded p-4 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                  <div className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      id="dropExisting"
                      checked={dropExisting}
                      onChange={(e) => setDropExisting(e.target.checked)}
                      className="mt-0.5 accent-[#0d6efd]"
                    />
                    <label htmlFor="dropExisting" className="text-xs text-[#495057] cursor-pointer">
                      <span className="font-semibold block text-[#212529]">
                        Drop &amp; Recreate Target Tables / Collections
                      </span>
                      Uncheck to preserve existing target structures and append new rows.
                    </label>
                  </div>

                  <div className="flex items-center gap-2 md:justify-end">
                    <label className="text-xs font-medium text-[#495057]">Batch Size (rows/chunk):</label>
                    <select
                      value={batchSize}
                      onChange={(e) => setBatchSize(parseInt(e.target.value))}
                      className="bg-white border border-[#ced4da] text-[#212529] text-xs rounded px-2.5 py-1.5 focus:outline-none"
                    >
                      <option value={500}>500 rows</option>
                      <option value={1000}>1,000 rows</option>
                      <option value={5000}>5,000 rows (Optimal)</option>
                      <option value={10000}>10,000 rows</option>
                      <option value={25000}>25,000 rows</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Step Navigation */}
            <div className="flex justify-between">
              <button
                onClick={() => setCurrentStep(1)}
                className="px-4 py-2 bg-[#6c757d] hover:bg-[#5c636a] text-white rounded text-sm font-medium transition-colors cursor-pointer"
              >
                Back to Connections
              </button>
              <button
                onClick={handleFetchPreview}
                disabled={selectedTables.length === 0 || previewingTransform}
                className="px-5 py-2 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium text-sm rounded inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {previewingTransform ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Generating Type Mappings...
                  </>
                ) : (
                  <>
                    Preview Type Mappings &amp; Sample Data
                    <ChevronRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: Universal Type Mapping Matrix (Editable + Sample Rows) */}
        {currentStep === 3 && (
          <div className="space-y-5">
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[#212529]">
                    Universal Data Type Mapping &amp; Sample Preview ({previewData.length} tables)
                  </h2>
                  <p className="text-xs text-[#6c757d]">
                    Customize canonical AST types, primary keys, or nullability below before transferring from{' '}
                    <strong>{sourceConfig.engine_type.toUpperCase()}</strong> to{' '}
                    <strong>{targetConfig.engine_type.toUpperCase()}</strong>.
                  </p>
                </div>

                <span className="text-xs bg-[#e9ecef] text-[#495057] px-2.5 py-1 rounded font-mono font-semibold">
                  Target: {targetConfig.engine_type.toUpperCase()}
                </span>
              </div>

              <div className="p-5 space-y-5">
                {previewData.map((tablePrev) => {
                  const showSample = !!expandedSampleTables[tablePrev.table_name];
                  return (
                    <div key={tablePrev.table_name} className="border border-[#dee2e6] rounded overflow-hidden">
                      <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-sm text-[#212529] flex items-center gap-2">
                          <TableIcon className="w-4 h-4 text-[#0d6efd]" />
                          {tablePrev.table_name}
                          <span className="text-xs font-normal text-[#6c757d]">
                            ({tablePrev.columns.length} columns)
                          </span>
                        </div>
                        {tablePrev.sample_rows && tablePrev.sample_rows.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSampleTables(prev => ({
                                ...prev,
                                [tablePrev.table_name]: !prev[tablePrev.table_name]
                              }))
                            }
                            className="text-xs text-[#0d6efd] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {showSample ? 'Hide Sample Rows' : `Preview ${tablePrev.sample_rows.length} Sample Rows`}
                          </button>
                        )}
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#f8f9fa] text-[#495057] uppercase border-b border-[#dee2e6] font-semibold">
                            <tr>
                              <th className="px-4 py-2">Column Name</th>
                              <th className="px-4 py-2">Source Raw Type</th>
                              <th className="px-4 py-2">Canonical AST Type (Editable)</th>
                              <th className="px-4 py-2 text-center">PK</th>
                              <th className="px-4 py-2 text-center">Nullable</th>
                              <th className="px-4 py-2">Target Mapped DDL</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#dee2e6]">
                            {tablePrev.columns.map((col) => (
                              <tr key={col.name} className="odd:bg-white even:bg-[#f8f9fa]">
                                <td className="px-4 py-2 font-semibold text-[#212529] font-mono">{col.name}</td>
                                <td className="px-4 py-2 text-[#664d03] font-mono">{col.source_raw_type}</td>
                                <td className="px-4 py-2">
                                  <select
                                    value={col.canonical_type}
                                    onChange={(e) =>
                                      handleOverrideColumn(tablePrev.table_name, col.name, {
                                        data_type: e.target.value
                                      })
                                    }
                                    className="bg-white border border-[#ced4da] rounded px-2 py-1 text-xs font-mono text-[#084298] focus:outline-none focus:border-[#86b7fe]"
                                  >
                                    {CANONICAL_TYPES.map((ct) => (
                                      <option key={ct} value={ct}>
                                        {ct}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-4 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={!!col.primary_key}
                                    onChange={(e) =>
                                      handleOverrideColumn(tablePrev.table_name, col.name, {
                                        primary_key: e.target.checked,
                                        nullable: e.target.checked ? false : col.nullable
                                      })
                                    }
                                    className="accent-[#0d6efd]"
                                  />
                                </td>
                                <td className="px-4 py-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={!!col.nullable}
                                    disabled={!!col.primary_key}
                                    onChange={(e) =>
                                      handleOverrideColumn(tablePrev.table_name, col.name, {
                                        nullable: e.target.checked
                                      })
                                    }
                                    className="accent-[#0d6efd]"
                                  />
                                </td>
                                <td className="px-4 py-2 text-[#0f5132] font-mono font-semibold">
                                  {col.target_mapped_type}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Collapsible Sample Data Rows */}
                      {showSample && tablePrev.sample_rows && tablePrev.sample_rows.length > 0 && (
                        <div className="border-t border-[#dee2e6] bg-[#f8f9fa] p-3">
                          <div className="text-[11px] font-semibold uppercase text-[#6c757d] mb-2">
                            Sample Data ({tablePrev.sample_rows.length} rows)
                          </div>
                          <div className="overflow-x-auto border border-[#dee2e6] rounded bg-white">
                            <table className="w-full text-left text-[11px] font-mono">
                              <thead className="bg-[#e9ecef] text-[#495057] border-b border-[#dee2e6]">
                                <tr>
                                  {tablePrev.columns.map(c => (
                                    <th key={c.name} className="px-2.5 py-1.5 whitespace-nowrap">
                                      {c.name}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#dee2e6]">
                                {tablePrev.sample_rows.map((r, rIdx) => (
                                  <tr key={rIdx} className="odd:bg-white even:bg-[#f8f9fa]">
                                    {tablePrev.columns.map(c => {
                                      const val = r[c.name];
                                      const display =
                                        val === null || val === undefined
                                          ? 'NULL'
                                          : typeof val === 'object'
                                          ? JSON.stringify(val)
                                          : String(val);
                                      return (
                                        <td
                                          key={c.name}
                                          className={`px-2.5 py-1.5 max-w-[200px] truncate ${
                                            val === null || val === undefined ? 'text-[#6c757d] italic' : 'text-[#212529]'
                                          }`}
                                          title={display}
                                        >
                                          {display}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step Navigation */}
            <div className="flex justify-between">
              <button
                onClick={() => setCurrentStep(2)}
                className="px-4 py-2 bg-[#6c757d] hover:bg-[#5c636a] text-white rounded text-sm font-medium transition-colors cursor-pointer"
              >
                Back to Scope Selection
              </button>
              <button
                onClick={handleStartMigration}
                disabled={isStartingJob}
                className="px-5 py-2 bg-[#198754] hover:bg-[#157347] text-white font-medium text-sm rounded inline-flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {isStartingJob ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Starting Migration...
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4" />
                    Execute Migration
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Execution Dashboard */}
        {currentStep === 4 && (
          <div className="space-y-5">
            {/* Error Summary Banner if job failed */}
            {jobProgress?.error_summary && (
              <div className="px-4 py-3 rounded border bg-[#f8d7da] border-[#f5c2c7] text-[#842029] text-sm flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Migration Error Summary</div>
                  <div className="text-xs mt-0.5">{jobProgress.error_summary}</div>
                </div>
              </div>
            )}

            {/* Top Overview Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
                <div className="text-xs text-[#6c757d] uppercase font-semibold mb-1">Overall Status</div>
                <div className="flex items-center justify-between">
                  <span
                    className={`inline-block px-2.5 py-1 rounded text-xs font-semibold uppercase ${
                      jobProgress?.status === 'completed'
                        ? 'bg-[#d1e7dd] text-[#0f5132]'
                        : jobProgress?.status === 'failed' || jobProgress?.status === 'cancelled'
                        ? 'bg-[#f8d7da] text-[#842029]'
                        : 'bg-[#cfe2ff] text-[#084298]'
                    }`}
                  >
                    {jobProgress?.status || 'INITIALIZING'}
                  </span>
                  <span className="text-xs text-[#6c757d] font-mono">
                    {jobProgress?.completed_tables || 0}/{jobProgress?.total_tables || 0} tables
                  </span>
                </div>
              </div>

              <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
                <div className="text-xs text-[#6c757d] uppercase font-semibold mb-1">Total Rows Migrated</div>
                <div className="text-xl font-bold text-[#212529] font-mono">
                  {jobProgress?.migrated_rows.toLocaleString() || 0} / {jobProgress?.total_rows.toLocaleString() || 0}
                </div>
              </div>

              <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
                <div className="text-xs text-[#6c757d] uppercase font-semibold mb-1">Throughput</div>
                <div className="text-xl font-bold text-[#0d6efd] font-mono">
                  {jobProgress?.rows_per_second.toLocaleString() || 0}{' '}
                  <span className="text-xs text-[#6c757d] font-sans font-normal">rows/sec</span>
                </div>
              </div>

              <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
                <div className="text-xs text-[#6c757d] uppercase font-semibold mb-1">Elapsed Duration</div>
                <div className="text-xl font-bold text-[#212529] font-mono">
                  {jobProgress?.elapsed_seconds || 0}s
                </div>
              </div>
            </div>

            {/* Overall Progress Bar */}
            <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                <span className="font-semibold text-sm text-[#212529]">
                  Migration Execution Progress
                  {activeJobId && <span className="ml-2 text-xs font-mono text-[#6c757d]">({activeJobId})</span>}
                </span>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-sm font-bold text-[#0d6efd]">
                    {jobProgress?.progress_percentage || 0}%
                  </span>
                  {(jobProgress?.status === 'completed' || jobProgress?.status === 'failed' || jobProgress?.status === 'cancelled') && (
                    <button
                      onClick={handleResetWizard}
                      className="px-3 py-1 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Start New Migration
                    </button>
                  )}
                </div>
              </div>
              <div className="w-full bg-[#e9ecef] rounded h-4 overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    jobProgress?.status === 'failed'
                      ? 'bg-[#dc3545]'
                      : jobProgress?.status === 'completed'
                      ? 'bg-[#198754]'
                      : 'bg-[#0d6efd]'
                  }`}
                  style={{ width: `${jobProgress?.progress_percentage || 0}%` }}
                />
              </div>
            </div>

            {/* Table Breakdowns & Log Console */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Table Status Breakdown */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
                  <h3 className="font-semibold text-sm text-[#212529] flex items-center gap-2">
                    <TableIcon className="w-4 h-4 text-[#0d6efd]" />
                    Per-Table Migration Status
                  </h3>
                </div>

                <div className="p-4 space-y-3 max-h-[350px] overflow-y-auto">
                  {jobProgress &&
                    Object.values(jobProgress.table_statuses).map((tbl) => (
                      <div key={tbl.table_name} className="bg-[#f8f9fa] border border-[#dee2e6] rounded p-3">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="font-semibold text-[#212529] font-mono">{tbl.table_name}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                              tbl.status === 'completed'
                                ? 'bg-[#d1e7dd] text-[#0f5132]'
                                : tbl.status === 'failed'
                                ? 'bg-[#f8d7da] text-[#842029]'
                                : tbl.status === 'in_progress'
                                ? 'bg-[#cfe2ff] text-[#084298]'
                                : 'bg-[#e9ecef] text-[#495057]'
                            }`}
                          >
                            {tbl.status}
                          </span>
                        </div>
                        <div className="w-full bg-[#e9ecef] rounded h-2 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${
                              tbl.status === 'failed'
                                ? 'bg-[#dc3545]'
                                : tbl.status === 'completed'
                                ? 'bg-[#198754]'
                                : 'bg-[#0d6efd]'
                            }`}
                            style={{
                              width: `${
                                tbl.total_rows > 0
                                  ? Math.min((tbl.migrated_rows / tbl.total_rows) * 100, 100)
                                  : tbl.status === 'completed'
                                  ? 100
                                  : 0
                              }%`
                            }}
                          />
                        </div>
                        <div className="flex justify-between text-xs text-[#6c757d] mt-1 font-mono">
                          <span>
                            {tbl.migrated_rows.toLocaleString()} / {tbl.total_rows.toLocaleString()} rows
                          </span>
                          <span>
                            {tbl.total_rows > 0 ? round((tbl.migrated_rows / tbl.total_rows) * 100) : tbl.status === 'completed' ? 100 : 0}%
                          </span>
                        </div>
                        {tbl.error_message && (
                          <div className="mt-2 p-2 rounded bg-[#f8d7da] border border-[#f5c2c7] text-[#842029] text-[11px] font-mono">
                            {tbl.error_message}
                          </div>
                        )}
                      </div>
                    ))}
                </div>
              </div>

              {/* Real-time Log Console */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden flex flex-col">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                  <h3 className="font-semibold text-sm text-[#212529] flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[#495057]" />
                    Execution Log Output
                  </h3>

                  {jobProgress?.status !== 'completed' && jobProgress?.status !== 'failed' && jobProgress?.status !== 'cancelled' && (
                    <button
                      onClick={handleCancelJob}
                      className="px-2.5 py-1 bg-[#dc3545] hover:bg-[#bb2d3b] text-white rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <StopCircle className="w-3.5 h-3.5" />
                      Stop
                    </button>
                  )}
                </div>

                <div
                  ref={logTerminalRef}
                  className="bg-[#f8f9fa] p-4 font-mono text-xs text-[#212529] h-[300px] overflow-y-auto space-y-1"
                >
                  {jobProgress?.logs.map((log, idx) => (
                    <div key={idx} className="leading-relaxed">
                      {log.includes('SUCCESS') ? (
                        <span className="text-[#198754] font-semibold">{log}</span>
                      ) : log.includes('ERROR') ? (
                        <span className="text-[#dc3545] font-semibold">{log}</span>
                      ) : log.includes('Starting') ? (
                        <span className="text-[#0d6efd]">{log}</span>
                      ) : (
                        log
                      )}
                    </div>
                  ))}
                  {!jobProgress && <div className="text-[#6c757d]">Connecting to migration worker...</div>}
                </div>
              </div>
            </div>

            {/* Exported File Downloads (CSV and SQLite target outputs) */}
            {(targetConfig.engine_type === 'csv' ||
              sourceConfig.engine_type === 'csv' ||
              targetConfig.engine_type === 'sqlite' ||
              (jobProgress?.target_artifacts && jobProgress.target_artifacts.length > 0)) && (
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between flex-wrap gap-3">
                  <div className="flex items-center gap-2">
                    <FileCode className="w-4 h-4 text-[#198754]" />
                    <div>
                      <h4 className="font-semibold text-sm text-[#212529]">Exported Files &amp; Downloads</h4>
                      <p className="text-xs text-[#6c757d]">
                        Download exported CSV tables, bulk ZIP archive, or generated SQLite database files.
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {availableExports.some(f => f.filename.toLowerCase().endsWith('.csv')) && (
                      <a
                        href={`${getApiBaseUrl()}/api/migration/download-all-zip`}
                        target="_blank"
                        download
                        className="px-3 py-1.5 bg-[#198754] hover:bg-[#157347] text-white font-medium text-xs rounded inline-flex items-center gap-1.5"
                      >
                        <Archive className="w-3.5 h-3.5" /> Download All CSVs (.ZIP)
                      </a>
                    )}
                    {availableExports.length > 0 && (
                      <button
                        onClick={handleClearAllExports}
                        className="px-3 py-1.5 bg-white hover:bg-[#f8d7da] text-[#dc3545] border border-[#f5c2c7] text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Clear Exports
                      </button>
                    )}
                    <button
                      onClick={fetchExportedFiles}
                      className="px-3 py-1.5 bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" /> Refresh
                    </button>
                  </div>
                </div>

                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  {availableExports.length > 0 ? (
                    availableExports.map((file) => (
                      <div
                        key={file.filename}
                        className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded flex items-center justify-between gap-2"
                      >
                        <a
                          href={`${getApiBaseUrl()}${file.download_url}`}
                          target="_blank"
                          download
                          className="flex items-center gap-2 overflow-hidden flex-1"
                        >
                          {file.filename.toLowerCase().endsWith('.csv') ? (
                            <FileSpreadsheet className="w-4 h-4 text-[#198754] shrink-0" />
                          ) : (
                            <Database className="w-4 h-4 text-[#0d6efd] shrink-0" />
                          )}
                          <div className="truncate">
                            <div className="text-xs font-semibold text-[#212529] truncate">{file.filename}</div>
                            <div className="text-[11px] text-[#6c757d]">{round(file.size_bytes / 1024)} KB</div>
                          </div>
                        </a>
                        <div className="flex items-center gap-1">
                          <a
                            href={`${getApiBaseUrl()}${file.download_url}`}
                            target="_blank"
                            download
                            className="p-1 text-[#0d6efd] hover:bg-[#e9ecef] rounded"
                            title="Download File"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                          <button
                            onClick={(e) => handleDeleteExport(file.filename, e)}
                            className="p-1 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                            title="Delete File"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-[#6c757d] italic">No exported files currently available.</div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Save Connection Profile Modal */}
      {savingTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">
                Save {savingTarget === 'source' ? 'Source' : 'Target'} Profile
              </h3>
              <button
                onClick={() => setSavingTarget(null)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveConnectionProfile(savingTarget);
              }}
              className="p-4 space-y-4"
            >
              <div>
                <label className="block text-sm font-medium text-[#212529] mb-1">Profile Name</label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Production SQL Server"
                  value={profileNameInput}
                  onChange={(e) => setProfileNameInput(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setSavingTarget(null)}
                  className="px-3 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 text-sm font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded cursor-pointer"
                >
                  Save Profile
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Recent Jobs History Modal */}
      {showJobsModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden max-h-[85vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529] flex items-center gap-2">
                <History className="w-4 h-4 text-[#0d6efd]" /> Recent Migration Jobs
              </h3>
              <button
                onClick={() => setShowJobsModal(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">
              {recentJobs.length === 0 ? (
                <p className="text-sm text-[#6c757d] text-center py-8">No migration jobs recorded in this session.</p>
              ) : (
                <div className="overflow-x-auto border border-[#dee2e6] rounded">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#f8f9fa] border-b border-[#dee2e6] text-[#495057] uppercase font-semibold">
                      <tr>
                        <th className="px-3 py-2">Job ID</th>
                        <th className="px-3 py-2">Route</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2 text-right">Rows</th>
                        <th className="px-3 py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#dee2e6]">
                      {recentJobs.map(j => (
                        <tr key={j.job_id} className="odd:bg-white even:bg-[#f8f9fa]">
                          <td className="px-3 py-2 font-mono text-[#212529]">{j.job_id}</td>
                          <td className="px-3 py-2 uppercase font-mono">
                            {j.source_engine} &rarr; {j.target_engine}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded font-semibold uppercase text-[10px] ${
                                j.status === 'completed'
                                  ? 'bg-[#d1e7dd] text-[#0f5132]'
                                  : j.status === 'failed' || j.status === 'cancelled'
                                  ? 'bg-[#f8d7da] text-[#842029]'
                                  : 'bg-[#cfe2ff] text-[#084298]'
                              }`}
                            >
                              {j.status}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono">
                            {j.migrated_rows.toLocaleString()} / {j.total_rows.toLocaleString()}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <button
                              onClick={() => {
                                setActiveJobId(j.job_id);
                                setJobProgress(j);
                                setCurrentStep(4);
                                setShowJobsModal(false);
                              }}
                              className="text-[#0d6efd] hover:underline font-medium cursor-pointer"
                            >
                              Inspect
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div className="px-5 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end">
              <button
                onClick={() => setShowJobsModal(false)}
                className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function round(val: number) {
  return Math.round(val);
}
