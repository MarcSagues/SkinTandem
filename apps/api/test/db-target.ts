// Test database target. Default: in-process PGlite (memory://).
// With TEST_DATABASE_URL (a role allowed to CREATE DATABASE on a disposable server), every call
// creates an isolated database on a real PostgreSQL server. They are dropped once the test file ends,
// when every pool has been closed. Never point TEST_DATABASE_URL at a shared or production server.
import { after } from 'node:test';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';
import type { Config } from '../src/db.ts';

const adminUrl = process.env.TEST_DATABASE_URL;
const created: string[] = [];
export const usingRealPostgres = Boolean(adminUrl);

// Registered at import time, so it belongs to the file-level suite and runs after all tests in the file.
if (adminUrl) after(dropCreated);

export async function testConfig(extra: Partial<Config> = {}): Promise<Config> {
  if (!adminUrl) return { demo: true, dataDir: 'memory://', ...extra };
  const name = 'skintandem_test_' + randomBytes(6).toString('hex');
  await withAdmin(admin => admin.query(`CREATE DATABASE ${name}`));
  created.push(name);
  const url = new URL(adminUrl);
  url.pathname = '/' + name;
  return { demo: true, databaseUrl: url.toString(), ...extra };
}

async function withAdmin<T>(fn: (admin: Client) => Promise<T>): Promise<T> {
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  try { return await fn(admin); } finally { await admin.end(); }
}

async function dropCreated() {
  await withAdmin(async admin => {
    for (const name of created.splice(0)) {
      try { await admin.query(`DROP DATABASE IF EXISTS ${name}`); }
      catch { console.warn(`Test database ${name} still in use; left for manual cleanup.`); }
    }
  });
}
