import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

type Param = string | number | null;

/** Anything that can run a query: a shared pool/client or a transaction. */
export type Runner = {
  query: (text: string, params?: Param[]) => Promise<{ rows: any[]; rowCount: number | null }>;
};

type DbInstance = {
  runner: Runner;
  transaction: <T>(fn: (run: Runner) => Promise<T>) => Promise<T>;
};

const numbered = (text: string) => {
  let n = 0;
  return text.replace(/\?/g, () => `$${++n}`);
};

async function applyPendingMigrations(runner: {
  query: (sql: string, params?: any[]) => Promise<any>;
  exec?: (sql: string) => Promise<any>;
}) {
  const createTrackingSql = `
    CREATE TABLE IF NOT EXISTS "_migrations" (
      "name" text PRIMARY KEY,
      "applied_at" text NOT NULL DEFAULT to_char(now() at time zone 'utc', 'YYYY-MM-DD HH24:MI:SS')
    );
  `;

  if (runner.exec) {
    await runner.exec(createTrackingSql);
  } else {
    await runner.query(createTrackingSql);
  }

  // If tables already existed before we added _migrations table, mark baseline migrations
  const checkSettings = await runner.query(
    "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'settings'",
  );
  if (checkSettings.rows.length > 0) {
    await runner.query(`
      INSERT INTO "_migrations" ("name") VALUES
        ('20261019183453_create_site_tables'),
        ('20261019183503_seed_starter_content')
      ON CONFLICT DO NOTHING
    `);
  }

  const migrationsDir = join(process.cwd(), "db", "migrations");
  let entries;
  try {
    entries = await readdir(migrationsDir, { withFileTypes: true });
  } catch {
    return;
  }

  const migrationFolders = entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();

  const appliedRows = await runner.query('SELECT name FROM "_migrations"');
  const appliedSet = new Set(appliedRows.rows.map((r: any) => r.name));

  for (const folder of migrationFolders) {
    if (appliedSet.has(folder)) continue;
    const filePath = join(migrationsDir, folder, "migration.sql");
    try {
      const sql = await readFile(filePath, "utf-8");
      if (runner.exec) {
        await runner.exec(sql);
      } else {
        await runner.query(sql);
      }
      await runner.query('INSERT INTO "_migrations" ("name") VALUES ($1)', [folder]);
    } catch (err) {
      console.error(`Failed to apply migration ${folder}:`, err);
      throw err;
    }
  }
}

async function initDb(): Promise<DbInstance> {
  const databaseUrl = process.env.DATABASE_URL;

  if (databaseUrl) {
    const pool = new pg.Pool({ connectionString: databaseUrl });
    await applyPendingMigrations({
      query: (sql: string, params?: any[]) => pool.query(sql, params),
    });

    const runner: Runner = {
      query: (text: string, params?: Param[]) => pool.query(text, params ?? []),
    };

    const transaction = async <T>(fn: (run: Runner) => Promise<T>): Promise<T> => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const res = await fn(client as Runner);
        await client.query("COMMIT");
        return res;
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    };

    return { runner, transaction };
  }

  // Local embedded Postgres using PGlite (persists in data/db)
  const dbDir = join(process.cwd(), "data", "db");
  const pglite = new PGlite(dbDir);
  await pglite.waitReady;

  await applyPendingMigrations({
    query: (sql: string, params?: any[]) => pglite.query(sql, params),
    exec: (sql: string) => pglite.exec(sql),
  });

  const runner: Runner = {
    query: async (text: string, params?: Param[]) => {
      const res = await pglite.query(text, (params ?? []) as any[]);
      return { rows: res.rows, rowCount: res.rowCount ?? (res as any).affectedRows ?? null };
    },
  };

  const transaction = async <T>(fn: (run: Runner) => Promise<T>): Promise<T> => {
    return await pglite.transaction(async (tx) => {
      const txRunner: Runner = {
        query: async (text: string, params?: Param[]) => {
          const res = await tx.query(text, (params ?? []) as any[]);
          return { rows: res.rows, rowCount: res.rowCount ?? (res as any).affectedRows ?? null };
        },
      };
      return await fn(txRunner);
    });
  };

  return { runner, transaction };
}

// Preserve connection across HMR in development
const g = globalThis as typeof globalThis & { __girliesDbInstance?: Promise<DbInstance> };
const getInstance = (): Promise<DbInstance> => (g.__girliesDbInstance ??= initDb());

export async function all<T>(text: string, params: Param[] = [], run?: Runner): Promise<T[]> {
  const runner = run ?? (await getInstance()).runner;
  return (await runner.query(numbered(text), params)).rows as T[];
}

export async function get<T>(text: string, params: Param[] = [], run?: Runner): Promise<T | undefined> {
  return (await all<T>(text, params, run))[0];
}

export async function exec(text: string, params: Param[] = [], run?: Runner): Promise<number> {
  const runner = run ?? (await getInstance()).runner;
  return (await runner.query(numbered(text), params)).rowCount ?? 0;
}

export async function transaction<T>(fn: (run: Runner) => Promise<T>): Promise<T> {
  const instance = await getInstance();
  return instance.transaction(fn);
}
