/**
 * PostgreSQL persistence — Rhemito UI.
 *
 * When `DATABASE_URL` is configured (e.g., Render Postgres), this module persists
 * the full Rhemito application snapshot (users synced on read from Staging FURP,
 * money requests, invoices, payout accounts, saved senders, send-money transactions,
 * campaigns, OTPs, and sequences) in a `rhemito_app_state` JSONB table and provides
 * a `connect-pg-simple` session store so logins and records survive deploys/restarts.
 *
 * When `DATABASE_URL` is absent (local dev / Vitest), every function is a safe no-op
 * and the app falls back to `.dev-state/auth-snapshot.json` + `FileSessionStore`.
 */

import { Pool } from "pg";
import connectPgSimple from "connect-pg-simple";
import type session from "express-session";
import { reviveSnapshot, type DevSnapshot } from "./devPersistence";

const STATE_KEY = "main";

let pool: Pool | null = null;
let tableReady: Promise<void> | null = null;
let writeTimer: NodeJS.Timeout | null = null;
let pendingSnapshot: DevSnapshot | null = null;
let inFlightWrite: Promise<void> = Promise.resolve();
let shutdownHookRegistered = false;

export function isPostgresConfigured(): boolean {
  if (process.env.NODE_ENV === "test" || Boolean(process.env.VITEST)) return false;
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

function shouldUseSsl(connectionString: string): boolean {
  if (/sslmode=disable/i.test(connectionString)) return false;
  if (/sslmode=require|render\.com/i.test(connectionString)) return true;
  return process.env.NODE_ENV === "production";
}

export function getPgPool(): Pool | null {
  if (!isPostgresConfigured()) return null;
  if (!pool) {
    const connectionString = process.env.DATABASE_URL!.trim();
    pool = new Pool({
      connectionString,
      ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : undefined,
      max: 5,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (err) => {
      console.warn("[pgPersistence] pool error:", err.message);
    });
  }
  return pool;
}

export async function ensurePgTables(): Promise<boolean> {
  const p = getPgPool();
  if (!p) return false;
  if (!tableReady) {
    tableReady = (async () => {
      await p.query(
        `CREATE TABLE IF NOT EXISTS rhemito_app_state (
          key TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )`,
      );
      await p.query(
        `CREATE TABLE IF NOT EXISTS "user_sessions" (
          "sid" varchar NOT NULL COLLATE "default",
          "sess" json NOT NULL,
          "expire" timestamp(6) NOT NULL,
          CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("sid")
        )`,
      );
      await p.query(
        `CREATE INDEX IF NOT EXISTS "IDX_user_sessions_expire" ON "user_sessions" ("expire")`,
      );
    })().catch((err) => {
      tableReady = null;
      throw err;
    });
  }
  await tableReady;
  return true;
}

export async function loadPgSnapshot(): Promise<DevSnapshot | null> {
  if (!isPostgresConfigured()) return null;
  try {
    await ensurePgTables();
    const p = getPgPool();
    if (!p) return null;
    const res = await p.query<{ payload: Partial<DevSnapshot> }>(
      "SELECT payload FROM rhemito_app_state WHERE key = $1",
      [STATE_KEY],
    );
    if (!res.rows[0]?.payload) return null;
    return reviveSnapshot(res.rows[0].payload);
  } catch (err) {
    console.warn("[pgPersistence] snapshot load failed (falling back):", err instanceof Error ? err.message : err);
    return null;
  }
}

async function persistNow(snapshot: DevSnapshot): Promise<void> {
  if (!isPostgresConfigured()) return;
  try {
    await ensurePgTables();
    const p = getPgPool();
    if (!p) return;
    await p.query(
      `INSERT INTO rhemito_app_state (key, payload, updated_at)
       VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE
       SET payload = EXCLUDED.payload, updated_at = NOW()`,
      [STATE_KEY, JSON.stringify(snapshot)],
    );
  } catch (err) {
    console.warn("[pgPersistence] snapshot write failed:", err instanceof Error ? err.message : err);
  }
}

function registerShutdownFlush(): void {
  if (shutdownHookRegistered) return;
  shutdownHookRegistered = true;
  const flush = () => {
    if (writeTimer) {
      clearTimeout(writeTimer);
      writeTimer = null;
    }
    if (pendingSnapshot) {
      const snap = pendingSnapshot;
      pendingSnapshot = null;
      void persistNow(snap);
    }
  };
  process.once("SIGTERM", flush);
  process.once("SIGINT", flush);
}

export function queuePgPersist(snapshot: DevSnapshot): void {
  if (!isPostgresConfigured()) return;
  registerShutdownFlush();
  pendingSnapshot = snapshot;
  if (writeTimer) return;
  writeTimer = setTimeout(() => {
    writeTimer = null;
    const snap = pendingSnapshot;
    pendingSnapshot = null;
    if (!snap) return;
    inFlightWrite = inFlightWrite.then(() => persistNow(snap));
  }, 300);
  writeTimer.unref?.();
}

export function createPgSessionStore(sessionModule: typeof session): session.Store | undefined {
  const p = getPgPool();
  if (!p) return undefined;
  const PgStore = connectPgSimple(sessionModule);
  return new PgStore({
    pool: p,
    tableName: "user_sessions",
    // Table & index are created in SQL via ensurePgTables() so bundled dist/index.cjs
    // never tries to read connect-pg-simple's table.sql from __dirname.
    createTableIfMissing: false,
    errorLog: (err: unknown) => {
      console.warn("[pgPersistence] session store warning:", err instanceof Error ? err.message : String(err));
    },
  });
}
