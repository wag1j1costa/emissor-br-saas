import fs from 'fs';
import path from 'path';
import { Pool, type PoolClient } from 'pg';
import { PGlite } from '@electric-sql/pglite';

export interface QueryResultRow {
  [key: string]: unknown;
}

export interface DbQueryResult<T extends QueryResultRow = QueryResultRow> {
  rows: T[];
  rowCount: number;
}

export interface DbClient {
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<void>;
}

export interface TenantContext {
  orgId: string;
  userId?: string;
  hasClinicalAccess: boolean;
}

let pgPool: Pool | null = null;
let pgliteInstance: PGlite | null = null;
let pgliteDataDir: string | null = null;
let migrationPromise: Promise<void> | null = null;
let pgliteQueue: Promise<unknown> = Promise.resolve();
let canAssumeAppUserRole: boolean | null = null;

function getDatabaseUrl(): string {
  return process.env.DATABASE_URL || 'pglite://./data/pgdata';
}

export function isPgliteMode(): boolean {
  return getDatabaseUrl().startsWith('pglite://');
}

async function getPglite(): Promise<PGlite> {
  const url = getDatabaseUrl();
  const target = url.replace(/^pglite:\/\//, '');
  if (pgliteInstance && pgliteDataDir === target) {
    return pgliteInstance;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
  if (target === 'memory' || target === ':memory:') {
    pgliteInstance = new PGlite();
  } else {
    const resolved = path.isAbsolute(target) ? target : path.resolve(process.cwd(), target);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    pgliteInstance = new PGlite(resolved);
  }
  pgliteDataDir = target;
  await pgliteInstance.waitReady;
  return pgliteInstance;
}

function getPgPool(): Pool {
  if (!pgPool) {
    const connStr = getDatabaseUrl();
    const isRemote = !connStr.includes('localhost') && !connStr.includes('127.0.0.1') && !connStr.includes('@postgres:');
    pgPool = new Pool({
      connectionString: connStr,
      max: 15,
      idleTimeoutMillis: 30000,
      ssl: isRemote || connStr.includes('sslmode=require') ? { rejectUnauthorized: false } : undefined,
    });
  }
  return pgPool;
}

function wrapPgClient(client: PoolClient): DbClient {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]) {
      const res = await client.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.rows.length };
    },
    async exec(sql: string) {
      await client.query(sql);
    },
  };
}

function wrapPglite(db: PGlite): DbClient {
  return {
    async query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]) {
      const res = await db.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string) {
      await db.exec(sql);
    },
  };
}

/**
 * Serializes transactions on PGlite (single-connection embedded Postgres)
 * so concurrent API requests never interleave BEGIN/SET LOCAL/COMMIT.
 */
async function enqueuePglite<T>(fn: (db: PGlite) => Promise<T>): Promise<T> {
  const run = pgliteQueue.then(async () => {
    const db = await getPglite();
    return fn(db);
  });
  pgliteQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export async function runMigrations(): Promise<void> {
  const migrationsDir = path.resolve(process.cwd(), 'migrations');
  if (!fs.existsSync(migrationsDir)) return;

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const apply = async (client: DbClient) => {
    await client.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const appliedRes = await client.query<{ version: string }>('SELECT version FROM schema_migrations');
    const applied = new Set(appliedRes.rows.map((r) => r.version));

    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      await client.exec(sql);
      await client.query('INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT DO NOTHING', [file]);
    }
  };

  if (isPgliteMode()) {
    await enqueuePglite(async (db) => apply(wrapPglite(db)));
  } else {
    const pool = getPgPool();
    const client = await pool.connect();
    try {
      await apply(wrapPgClient(client));
    } finally {
      client.release();
    }
  }
}

export async function ensureMigrated(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = runMigrations().catch((err) => {
      migrationPromise = null;
      throw err;
    });
  }
  return migrationPromise;
}

/**
 * Executes a transaction under PostgreSQL Row-Level Security (RLS)
 * using the non-superuser `app_user` role with `SET LOCAL app.current_org_id`
 * and `SET LOCAL app.has_clinical_access`.
 */
export async function withOrgContext<T>(
  ctx: TenantContext,
  fn: (db: DbClient) => Promise<T>,
): Promise<T> {
  await ensureMigrated();
  if (!ctx.orgId || typeof ctx.orgId !== 'string') {
    throw new Error('TenantContext.orgId é obrigatório para consultas isoladas.');
  }

  const runInTx = async (client: DbClient): Promise<T> => {
    // Verifica FORA da transação (1x por processo) se a role conectada é superuser/BYPASSRLS
    // Em PostgreSQL gerenciado (Render/Neon/Supabase), a role já é não-superuser e FORCE RLS atua nativamente.
    if (canAssumeAppUserRole === null) {
      try {
        const privRes = await client.query<{ needs_drop: boolean }>(
          'SELECT (rolsuper OR rolbypassrls) AS needs_drop FROM pg_roles WHERE rolname = current_user',
        );
        const needsDrop = Boolean(privRes.rows[0]?.needs_drop);
        if (needsDrop) {
          const existsRes = await client.query<{ ok: boolean }>(
            "SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname = 'app_user') AS ok",
          );
          canAssumeAppUserRole = Boolean(existsRes.rows[0]?.ok);
        } else {
          canAssumeAppUserRole = false;
        }
      } catch {
        canAssumeAppUserRole = false;
      }
    }

    await client.query('BEGIN');
    try {
      if (canAssumeAppUserRole) {
        await client.query('SET LOCAL ROLE app_user');
      }
      await client.query("SELECT set_config('app.system_bypass', 'false', true)");
      await client.query("SELECT set_config('app.current_org_id', $1, true)", [ctx.orgId]);
      await client.query("SELECT set_config('app.current_user_id', $1, true)", [ctx.userId ?? '']);
      await client.query("SELECT set_config('app.has_clinical_access', $1, true)", [
        ctx.hasClinicalAccess ? 'true' : 'false',
      ]);
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  };

  if (isPgliteMode()) {
    return enqueuePglite((db) => runInTx(wrapPglite(db)));
  }
  const pool = getPgPool();
  const client = await pool.connect();
  try {
    return await runInTx(wrapPgClient(client));
  } finally {
    client.release();
  }
}

/**
 * Executes a system-level transaction (auth lookup, migrations, seed, aggregated ops metrics).
 * NEVER use for tenant-scoped business queries without explicit authorization checks.
 */
export async function withSystemContext<T>(fn: (db: DbClient) => Promise<T>): Promise<T> {
  await ensureMigrated();
  const runInTx = async (client: DbClient): Promise<T> => {
    await client.query('BEGIN');
    try {
      // Habilita contexto de sistema apenas para esta transação (necessário em PostgreSQL gerenciado sem superuser, como Render)
      await client.query("SELECT set_config('app.system_bypass', 'true', true)");
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    }
  };

  if (isPgliteMode()) {
    return enqueuePglite((db) => runInTx(wrapPglite(db)));
  }
  const pool = getPgPool();
  const client = await pool.connect();
  try {
    return await runInTx(wrapPgClient(client));
  } finally {
    client.release();
  }
}

export async function resetDbForTests(): Promise<void> {
  migrationPromise = null;
  canAssumeAppUserRole = null;
  try {
    const { resetReferenceSeedCache } = await import('@/modules/references/service');
    resetReferenceSeedCache();
  } catch {
    // noop
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
    pgliteDataDir = null;
  }
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
}
