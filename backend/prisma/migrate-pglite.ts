import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';

export async function runPgliteMigrations(databaseUrl?: string): Promise<void> {
  const url = databaseUrl ?? process.env.DATABASE_URL ?? 'pglite://./data/veloce-pglite';
  if (!url.startsWith('pglite://')) {
    console.log('DATABASE_URL is not pglite://; use `npx prisma migrate deploy` for managed PostgreSQL.');
    return;
  }

  const dataDir = path.resolve(process.cwd(), url.replace('pglite://', ''));
  fs.mkdirSync(dataDir, { recursive: true });

  const pglite = new PGlite(dataDir);
  await pglite.waitReady;

  try {
    await pglite.exec(`
      CREATE TABLE IF NOT EXISTS "_veloce_migrations" (
        "name" TEXT PRIMARY KEY,
        "applied_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const migrationsDir = path.resolve(process.cwd(), 'prisma/migrations');
    if (!fs.existsSync(migrationsDir)) {
      throw new Error(`Migrations directory not found at ${migrationsDir}`);
    }

    const dirs = fs
      .readdirSync(migrationsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    const appliedRes = await pglite.query<{ name: string }>(`SELECT "name" FROM "_veloce_migrations"`);
    const applied = new Set(appliedRes.rows.map((r) => r.name));

    for (const dir of dirs) {
      if (applied.has(dir)) continue;
      const sqlPath = path.join(migrationsDir, dir, 'migration.sql');
      if (!fs.existsSync(sqlPath)) continue;
      const sql = fs.readFileSync(sqlPath, 'utf8').replace(/^\uFEFF/, '');
      await pglite.exec(sql);
      await pglite.query(`INSERT INTO "_veloce_migrations" ("name") VALUES ($1)`, [dir]);
      console.log(`Applied migration: ${dir}`);
    }
  } finally {
    await pglite.close();
  }
}

if (require.main === module) {
  runPgliteMigrations()
    .then(() => {
      console.log('PGlite migrations complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
