import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { loadEnv } from '../config/env.schema';
import { PrismaClient } from '../generated/prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private pgliteClient: PGlite | null = null;
  private pgPool: Pool | null = null;
  public readonly dbEngine: 'pglite' | 'postgres';

  constructor() {
    const env = loadEnv();
    if (env.DATABASE_URL.startsWith('pglite://')) {
      const target = env.DATABASE_URL.replace('pglite://', '');
      let pglite: PGlite;
      if (target === 'memory') {
        pglite = new PGlite();
      } else {
        const dataDir = path.resolve(process.cwd(), target);
        fs.mkdirSync(dataDir, { recursive: true });
        pglite = new PGlite(dataDir);
      }
      const adapter = new PrismaPGlite(pglite);
      super({ adapter });
      this.pgliteClient = pglite;
      this.dbEngine = 'pglite';
    } else {
      const pool = new Pool({ connectionString: env.DATABASE_URL });
      const adapter = new PrismaPg(pool);
      super({ adapter });
      this.pgPool = pool;
      this.dbEngine = 'postgres';
    }
  }

  async onModuleInit(): Promise<void> {
    if (this.pgliteClient) {
      await this.pgliteClient.waitReady;
    }
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    if (this.pgliteClient) {
      await this.pgliteClient.close();
    }
    if (this.pgPool) {
      await this.pgPool.end();
    }
  }

  async execRawSql(sql: string): Promise<void> {
    if (this.pgliteClient) {
      await this.pgliteClient.waitReady;
      await this.pgliteClient.exec(sql);
      return;
    }
    await this.$executeRawUnsafe(sql);
  }
}
