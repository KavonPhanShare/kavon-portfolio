// Client-side Private Browser Sandbox for the Universal Database Migration Tool.
// Runs 100% in the visitor's browser — never touches server APIs or exposes Admin transfers.

export interface SandboxColumn {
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

export interface SandboxTable {
  name: string;
  schema_name?: string;
  columns: SandboxColumn[];
  primary_keys: string[];
  estimated_row_count: number;
}

export interface SandboxSchema {
  database_name: string;
  engine_type: string;
  schemas: string[];
  tables: SandboxTable[];
}

export interface SandboxDataset {
  tables: SandboxTable[];
  rowsByTable: Record<string, Record<string, any>[]>;
}

export interface SandboxExportFile {
  filename: string;
  size_bytes: number;
  modified_at: string;
  download_url: string;
  content: string;
  mime_type: string;
}

export const GUEST_MIGRATION_STORAGE_KEYS = {
  profiles: 'guest_migration_profiles',
  jobs: 'guest_migration_jobs',
};

const SOURCE_NATIVE_TYPE_MAP: Record<string, Record<string, string>> = {
  mssql: {
    INTEGER: 'INT',
    BIGINT: 'BIGINT',
    VARCHAR: 'NVARCHAR',
    TEXT: 'NVARCHAR(MAX)',
    DECIMAL: 'DECIMAL',
    FLOAT: 'FLOAT',
    DATETIME: 'DATETIME2',
    BOOLEAN: 'BIT',
    JSON: 'NVARCHAR(MAX)',
  },
  postgresql: {
    INTEGER: 'INTEGER',
    BIGINT: 'BIGINT',
    VARCHAR: 'VARCHAR',
    TEXT: 'TEXT',
    DECIMAL: 'NUMERIC',
    FLOAT: 'DOUBLE PRECISION',
    DATETIME: 'TIMESTAMP',
    BOOLEAN: 'BOOLEAN',
    JSON: 'JSONB',
  },
  mysql: {
    INTEGER: 'INT',
    BIGINT: 'BIGINT',
    VARCHAR: 'VARCHAR',
    TEXT: 'TEXT',
    DECIMAL: 'DECIMAL',
    FLOAT: 'DOUBLE',
    DATETIME: 'DATETIME',
    BOOLEAN: 'TINYINT(1)',
    JSON: 'JSON',
  },
  snowflake: {
    INTEGER: 'NUMBER(38,0)',
    BIGINT: 'NUMBER(38,0)',
    VARCHAR: 'VARCHAR',
    TEXT: 'VARCHAR(16777216)',
    DECIMAL: 'NUMBER',
    FLOAT: 'FLOAT',
    DATETIME: 'TIMESTAMP_NTZ',
    BOOLEAN: 'BOOLEAN',
    JSON: 'VARIANT',
  },
  sqlite: {
    INTEGER: 'INTEGER',
    BIGINT: 'INTEGER',
    VARCHAR: 'TEXT',
    TEXT: 'TEXT',
    DECIMAL: 'REAL',
    FLOAT: 'REAL',
    DATETIME: 'TEXT',
    BOOLEAN: 'INTEGER',
    JSON: 'TEXT',
  },
  mongodb: {
    INTEGER: 'Int32',
    BIGINT: 'Int64',
    VARCHAR: 'String',
    TEXT: 'String',
    DECIMAL: 'Decimal128',
    FLOAT: 'Double',
    DATETIME: 'ISODate',
    BOOLEAN: 'Boolean',
    JSON: 'Document',
  },
  csv: {
    INTEGER: 'CSV_INT',
    BIGINT: 'CSV_INT',
    VARCHAR: 'CSV_TEXT',
    TEXT: 'CSV_TEXT',
    DECIMAL: 'CSV_NUMBER',
    FLOAT: 'CSV_NUMBER',
    DATETIME: 'CSV_TIMESTAMP',
    BOOLEAN: 'CSV_BOOL',
    JSON: 'CSV_JSON',
  },
};

function formatSourceType(engine: string, col: Omit<SandboxColumn, 'original_type'>): string {
  const map = SOURCE_NATIVE_TYPE_MAP[engine.toLowerCase()] || SOURCE_NATIVE_TYPE_MAP.postgresql;
  const base = map[col.data_type] || col.data_type;
  if (col.data_type === 'VARCHAR' && col.length && ['NVARCHAR', 'VARCHAR'].includes(base)) {
    return `${base}(${col.length})`;
  }
  if (col.data_type === 'DECIMAL' && col.precision && ['DECIMAL', 'NUMERIC', 'NUMBER'].includes(base)) {
    return `${base}(${col.precision},${col.scale ?? 2})`;
  }
  return base;
}

export function getDefaultSandboxDataset(sourceEngine: string): SandboxDataset {
  const schemaName = sourceEngine === 'mssql' ? 'dbo' : sourceEngine === 'postgresql' ? 'public' : 'main';

  const rawTables: {
    name: string;
    estimated_row_count: number;
    primary_keys: string[];
    columns: Omit<SandboxColumn, 'original_type'>[];
  }[] = [
    {
      name: 'customers',
      estimated_row_count: 1420,
      primary_keys: ['customer_id'],
      columns: [
        { name: 'customer_id', data_type: 'INTEGER', nullable: false, primary_key: true, auto_increment: true },
        { name: 'full_name', data_type: 'VARCHAR', length: 120, nullable: false, primary_key: false },
        { name: 'email', data_type: 'VARCHAR', length: 255, nullable: false, primary_key: false },
        { name: 'country_code', data_type: 'VARCHAR', length: 8, nullable: true, primary_key: false },
        { name: 'is_active', data_type: 'BOOLEAN', nullable: false, primary_key: false },
        { name: 'preferences', data_type: 'JSON', nullable: true, primary_key: false },
        { name: 'created_at', data_type: 'DATETIME', nullable: false, primary_key: false },
      ],
    },
    {
      name: 'orders',
      estimated_row_count: 4850,
      primary_keys: ['order_id'],
      columns: [
        { name: 'order_id', data_type: 'BIGINT', nullable: false, primary_key: true, auto_increment: true },
        { name: 'customer_id', data_type: 'INTEGER', nullable: false, primary_key: false },
        { name: 'order_number', data_type: 'VARCHAR', length: 32, nullable: false, primary_key: false },
        { name: 'status', data_type: 'VARCHAR', length: 24, nullable: false, primary_key: false },
        { name: 'total_amount', data_type: 'DECIMAL', precision: 12, scale: 2, nullable: false, primary_key: false },
        { name: 'ordered_at', data_type: 'DATETIME', nullable: false, primary_key: false },
      ],
    },
    {
      name: 'products',
      estimated_row_count: 320,
      primary_keys: ['sku'],
      columns: [
        { name: 'sku', data_type: 'VARCHAR', length: 40, nullable: false, primary_key: true },
        { name: 'product_name', data_type: 'VARCHAR', length: 180, nullable: false, primary_key: false },
        { name: 'category', data_type: 'VARCHAR', length: 64, nullable: true, primary_key: false },
        { name: 'unit_price', data_type: 'DECIMAL', precision: 10, scale: 2, nullable: false, primary_key: false },
        { name: 'stock_qty', data_type: 'INTEGER', nullable: false, primary_key: false },
        { name: 'in_catalog', data_type: 'BOOLEAN', nullable: false, primary_key: false },
        { name: 'specs_json', data_type: 'JSON', nullable: true, primary_key: false },
      ],
    },
    {
      name: 'audit_events',
      estimated_row_count: 2640,
      primary_keys: ['event_id'],
      columns: [
        { name: 'event_id', data_type: 'BIGINT', nullable: false, primary_key: true, auto_increment: true },
        { name: 'actor_email', data_type: 'VARCHAR', length: 180, nullable: false, primary_key: false },
        { name: 'event_type', data_type: 'VARCHAR', length: 64, nullable: false, primary_key: false },
        { name: 'payload', data_type: 'JSON', nullable: true, primary_key: false },
        { name: 'recorded_at', data_type: 'DATETIME', nullable: false, primary_key: false },
      ],
    },
  ];

  const tables: SandboxTable[] = rawTables.map((t) => ({
    name: t.name,
    schema_name: schemaName,
    estimated_row_count: t.estimated_row_count,
    primary_keys: t.primary_keys,
    columns: t.columns.map((c) => ({
      ...c,
      original_type: formatSourceType(sourceEngine, c),
    })),
  }));

  const rowsByTable: Record<string, Record<string, any>[]> = {
    customers: [
      { customer_id: 101, full_name: 'Nadia Sterling', email: 'nadia@example.com', country_code: 'JM', is_active: true, preferences: '{"currency":"USD","alerts":true}', created_at: '2026-02-14T09:15:00Z' },
      { customer_id: 102, full_name: 'Marcus Vance', email: 'marcus@example.com', country_code: 'CA', is_active: true, preferences: '{"currency":"CAD","alerts":false}', created_at: '2026-03-02T14:22:00Z' },
      { customer_id: 103, full_name: 'Elena Morales', email: 'elena@example.com', country_code: 'US', is_active: true, preferences: '{"currency":"USD","alerts":true}', created_at: '2026-04-19T18:05:00Z' },
      { customer_id: 104, full_name: 'Devon Reid', email: 'devon@example.com', country_code: 'UK', is_active: false, preferences: '{"currency":"GBP","alerts":false}', created_at: '2026-05-11T11:40:00Z' },
      { customer_id: 105, full_name: 'Simone Clarke', email: 'simone@example.com', country_code: 'JM', is_active: true, preferences: '{"currency":"JMD","alerts":true}', created_at: '2026-06-28T16:50:00Z' },
    ],
    orders: [
      { order_id: 50001, customer_id: 101, order_number: 'ORD-2026-0001', status: 'completed', total_amount: 1249.50, ordered_at: '2026-08-01T10:05:00Z' },
      { order_id: 50002, customer_id: 102, order_number: 'ORD-2026-0002', status: 'shipped', total_amount: 489.00, ordered_at: '2026-08-04T15:30:00Z' },
      { order_id: 50003, customer_id: 103, order_number: 'ORD-2026-0003', status: 'processing', total_amount: 2180.75, ordered_at: '2026-08-07T08:45:00Z' },
      { order_id: 50004, customer_id: 105, order_number: 'ORD-2026-0004', status: 'completed', total_amount: 315.20, ordered_at: '2026-08-09T19:12:00Z' },
      { order_id: 50005, customer_id: 101, order_number: 'ORD-2026-0005', status: 'completed', total_amount: 875.00, ordered_at: '2026-08-12T12:00:00Z' },
    ],
    products: [
      { sku: 'HW-RPI5-8G', product_name: 'ARM64 Edge Compute Node 8GB', category: 'Hardware', unit_price: 89.99, stock_qty: 42, in_catalog: true, specs_json: '{"cores":4,"ram_gb":8}' },
      { sku: 'SW-ETL-PRO', product_name: 'Cross-Engine Schema Migrator License', category: 'Software', unit_price: 499.00, stock_qty: 999, in_catalog: true, specs_json: '{"tier":"enterprise"}' },
      { sku: 'NET-SFP-10G', product_name: '10GbE Fiber Transceiver Module', category: 'Networking', unit_price: 64.50, stock_qty: 18, in_catalog: true, specs_json: '{"wavelength_nm":850}' },
      { sku: 'STR-NVME-2T', product_name: 'NVMe Gen4 Enterprise SSD 2TB', category: 'Storage', unit_price: 189.00, stock_qty: 27, in_catalog: true, specs_json: '{"tbw":1400}' },
      { sku: 'PWR-UPS-900', product_name: 'Rackmount Sinewave UPS 900VA', category: 'Power', unit_price: 245.00, stock_qty: 9, in_catalog: false, specs_json: '{"va":900}' },
    ],
    audit_events: [
      { event_id: 9001, actor_email: 'ops@example.com', event_type: 'SCHEMA_SNAPSHOT', payload: '{"tables":4,"status":"ok"}', recorded_at: '2026-08-10T04:00:00Z' },
      { event_id: 9002, actor_email: 'nadia@example.com', event_type: 'ORDER_EXPORT', payload: '{"format":"csv","rows":4850}', recorded_at: '2026-08-11T13:20:00Z' },
      { event_id: 9003, actor_email: 'ops@example.com', event_type: 'INDEX_REBUILD', payload: '{"table":"orders","ms":142}', recorded_at: '2026-08-12T02:15:00Z' },
      { event_id: 9004, actor_email: 'marcus@example.com', event_type: 'API_SYNC', payload: '{"batch_size":5000}', recorded_at: '2026-08-13T17:44:00Z' },
    ],
  };

  return { tables, rowsByTable };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function inferColumnType(values: string[]): { data_type: string; length?: number | null; precision?: number | null; scale?: number | null } {
  const nonEmpty = values.filter((v) => v !== '' && v.toLowerCase() !== 'null');
  if (nonEmpty.length === 0) return { data_type: 'VARCHAR', length: 255 };
  if (nonEmpty.every((v) => /^(true|false)$/i.test(v))) return { data_type: 'BOOLEAN' };
  if (nonEmpty.every((v) => /^-?\d+$/.test(v))) return { data_type: 'INTEGER' };
  if (nonEmpty.every((v) => /^-?\d+(\.\d+)?$/.test(v))) return { data_type: 'DECIMAL', precision: 18, scale: 2 };
  if (nonEmpty.every((v) => /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2})?/.test(v))) return { data_type: 'DATETIME' };
  const maxLen = Math.max(...nonEmpty.map((v) => v.length), 32);
  if (maxLen > 255) return { data_type: 'TEXT' };
  return { data_type: 'VARCHAR', length: Math.min(255, Math.ceil(maxLen / 32) * 32) };
}

export async function parseBrowserCsvToSandboxDataset(file: File): Promise<SandboxDataset> {
  const text = await file.text();
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .filter((l) => l.trim().length > 0);

  if (lines.length < 1) {
    throw new Error('CSV file is empty.');
  }

  const headers = parseCsvLine(lines[0]).map((h, idx) => (h || `col_${idx + 1}`).replace(/[^a-zA-Z0-9_]/g, '_'));
  const dataLines = lines.slice(1);
  const parsedRows: Record<string, any>[] = dataLines.slice(0, 500).map((line) => {
    const vals = parseCsvLine(line);
    const row: Record<string, any> = {};
    headers.forEach((h, idx) => {
      row[h] = vals[idx] ?? '';
    });
    return row;
  });

  const tableName = file.name.replace(/\.csv$/i, '').replace(/[^a-zA-Z0-9_]/g, '_') || 'uploaded_csv';
  const columns: SandboxColumn[] = headers.map((h, idx) => {
    const sampleVals = parsedRows.slice(0, 50).map((r) => String(r[h] ?? ''));
    const inferred = inferColumnType(sampleVals);
    const isPk = idx === 0 && (h.toLowerCase() === 'id' || h.toLowerCase().endsWith('_id'));
    return {
      name: h,
      data_type: inferred.data_type,
      original_type: `CSV_${inferred.data_type}`,
      length: inferred.length ?? null,
      precision: inferred.precision ?? null,
      scale: inferred.scale ?? null,
      nullable: !isPk,
      primary_key: isPk,
    };
  });

  const table: SandboxTable = {
    name: tableName,
    schema_name: 'csv',
    columns,
    primary_keys: columns.filter((c) => c.primary_key).map((c) => c.name),
    estimated_row_count: dataLines.length,
  };

  return {
    tables: [table],
    rowsByTable: { [tableName]: parsedRows },
  };
}

export function buildCsvString(columns: string[], rows: Record<string, any>[]): string {
  const escape = (val: any) => {
    const s = val === null || val === undefined ? '' : String(val);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headerLine = columns.map(escape).join(',');
  const bodyLines = rows.map((row) => columns.map((c) => escape(row[c])).join(','));
  return [headerLine, ...bodyLines].join('\n') + '\n';
}

export function buildTargetDdlScript(
  tables: SandboxTable[],
  targetEngine: string,
  computeDdlType: (engine: string, canonicalType: string, col: SandboxColumn) => string
): string {
  const lines: string[] = [
    `-- Generated DDL Script for target engine: ${targetEngine.toUpperCase()}`,
    `-- Created in Private Browser Sandbox (${new Date().toISOString()})`,
    '',
  ];
  for (const tbl of tables) {
    lines.push(`CREATE TABLE ${tbl.name} (`);
    const colDefs = tbl.columns.map((c) => {
      const sqlType = computeDdlType(targetEngine, c.data_type, c);
      const nullability = c.nullable && !c.primary_key ? '' : ' NOT NULL';
      return `  ${c.name} ${sqlType}${nullability}`;
    });
    if (tbl.primary_keys.length > 0) {
      colDefs.push(`  PRIMARY KEY (${tbl.primary_keys.join(', ')})`);
    }
    lines.push(colDefs.join(',\n'));
    lines.push(');\n');
  }
  return lines.join('\n');
}
