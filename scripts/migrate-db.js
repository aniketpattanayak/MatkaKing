// Idempotent column migrations for the Turso (prod) / local SQLite database.
// Prisma's datasource points at a local file, so `prisma db push` can't reach Turso.
// This script adds any missing columns directly and is safe to run on every build.
//
//   node scripts/migrate-db.js            -> uses TURSO_DATABASE_URL/TURSO_AUTH_TOKEN, else prisma/dev.db
//   MIGRATE_DB_URL=file:prisma/dev.db node scripts/migrate-db.js   -> force a specific db

// Loaded via import() so we get the ESM build, which scripts/patch-migrations.js patches for Turso

// Tables that may be missing on older databases (DDL copied from `prisma db push` output)
const TABLES = [
  `CREATE TABLE IF NOT EXISTS "Retailer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "userId" TEXT,
    "commissionPct" INTEGER NOT NULL DEFAULT 10,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "totalSales" INTEGER NOT NULL DEFAULT 0,
    "totalCommission" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Retailer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Retailer_phone_key" ON "Retailer"("phone")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Retailer_code_key" ON "Retailer"("code")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Retailer_userId_key" ON "Retailer"("userId")`,
];

const COLUMNS = [
  // table,        column,               definition
  ['User',       'mustChangePassword', 'BOOLEAN NOT NULL DEFAULT false'],
  ['LotteryBet', 'customerName',       'TEXT'],
  ['LotteryBet', 'customerPhone',      'TEXT'],
  ['LotteryBet', 'commission',         'INTEGER NOT NULL DEFAULT 0'],
  ['LotteryBet', 'prizePaidAt',        'DATETIME'],
  ['LotterySeries', 'profitPct',       'INTEGER NOT NULL DEFAULT 30'],
  ['LotteryBet', 'groupToken',         'TEXT'],
  ['MatkaMarket', 'profitPct',         'INTEGER NOT NULL DEFAULT 30'],
  ['MatkaBet',   'retailerId',         'TEXT'],
  ['MatkaBet',   'customerName',       'TEXT'],
  ['MatkaBet',   'customerPhone',      'TEXT'],
  ['MatkaBet',   'commission',         'INTEGER NOT NULL DEFAULT 0'],
  ['MatkaBet',   'groupToken',         'TEXT'],
  ['MatkaBet',   'prizePaidAt',        'DATETIME'],
];

// Indexes on columns added above (created after COLUMNS run)
const INDEXES = [
  `CREATE INDEX IF NOT EXISTS "LotteryBet_groupToken_idx" ON "LotteryBet"("groupToken")`,
  `CREATE INDEX IF NOT EXISTS "MatkaBet_retailerId_idx" ON "MatkaBet"("retailerId")`,
  `CREATE INDEX IF NOT EXISTS "MatkaBet_groupToken_idx" ON "MatkaBet"("groupToken")`,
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
  const existing = new Set((await db.execute("SELECT name FROM sqlite_master WHERE type IN ('table','index')")).rows.map((r) => r.name));
  for (const sql of TABLES) {
    const name = sql.match(/(?:TABLE|INDEX) IF NOT EXISTS "(\w+)"/)[1];
    if (existing.has(name)) continue;
    await db.execute(sql);
    console.log(`[migrate-db] created ${name}`);
  }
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
  for (const sql of INDEXES) {
    const name = sql.match(/INDEX IF NOT EXISTS "(\w+)"/)[1];
    if (existing.has(name)) continue;
    await db.execute(sql);
    console.log(`[migrate-db] created ${name}`);
  }
  console.log('[migrate-db] done');
}

main().catch((e) => {
  console.error('[migrate-db] FAILED:', e.message);
  process.exit(1);
});
