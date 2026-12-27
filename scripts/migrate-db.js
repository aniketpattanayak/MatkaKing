// Idempotent column migrations for the Turso (prod) / local SQLite database.
// Prisma's datasource points at a local file, so `prisma db push` can't reach Turso.
// This script adds any missing columns directly and is safe to run on every build.
//
//   node scripts/migrate-db.js            -> uses TURSO_DATABASE_URL/TURSO_AUTH_TOKEN, else prisma/dev.db
//   MIGRATE_DB_URL=file:prisma/dev.db node scripts/migrate-db.js   -> force a specific db

// Loaded via import() so we get the ESM build, which scripts/patch-migrations.js patches for Turso

const COLUMNS = [
  // table,        column,               definition
  ['User',       'mustChangePassword', 'BOOLEAN NOT NULL DEFAULT false'],
  ['LotteryBet', 'customerName',       'TEXT'],
  ['LotteryBet', 'customerPhone',      'TEXT'],
  ['LotteryBet', 'commission',         'INTEGER NOT NULL DEFAULT 0'],
  ['LotteryBet', 'prizePaidAt',        'DATETIME'],
];

async function main() {
  const { createClient } = await import('@libsql/client');
  const forced = process.env.MIGRATE_DB_URL;
  if (!forced && process.env.VERCEL_ENV === 'production' && !process.env.TURSO_DATABASE_URL) {
    throw new Error('TURSO_DATABASE_URL is not available to the production build — refusing to deploy without migrating the live database');
  }
  const url = forced || process.env.TURSO_DATABASE_URL || 'file:prisma/dev.db';
  const authToken = forced ? undefined : process.env.TURSO_AUTH_TOKEN;
  const target = url.startsWith('file:') ? url : url.replace(/\/\/.*@/, '//').split('?')[0];
  console.log(`[migrate-db] target: ${target}`);

  const db = createClient(authToken ? { url, authToken } : { url });
  const cache = {};
  for (const [table, column, def] of COLUMNS) {
    if (!cache[table]) {
      const r = await db.execute(`PRAGMA table_info("${table}")`);
      if (r.rows.length === 0) { console.log(`[migrate-db] table ${table} missing — skipping (fresh db?)`); cache[table] = new Set(['*']); }
      else cache[table] = new Set(r.rows.map((row) => row.name));
    }
    if (cache[table].has('*') || cache[table].has(column)) continue;
    await db.execute(`ALTER TABLE "${table}" ADD COLUMN "${column}" ${def}`);
    cache[table].add(column);
    console.log(`[migrate-db] added ${table}.${column}`);
  }
  console.log('[migrate-db] done');
}

main().catch((e) => {
  console.error('[migrate-db] FAILED:', e.message);
  process.exit(1);
});
