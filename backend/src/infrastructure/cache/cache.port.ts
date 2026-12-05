import { Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { loadEnv } from '../../config/env.schema';
import { logger } from '../../common/logger';

export interface CachePort {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  delByPrefix(prefix: string): Promise<void>;
  getMode(): 'redis' | 'memory';
}

interface CacheEntry {
  value: string;
  expiresAt: number;
}

@Injectable()
export class CacheService implements CachePort, OnModuleDestroy {
  private readonly memory = new Map<string, CacheEntry>();
  private redis: Redis | null = null;
  private mode: 'redis' | 'memory' = 'memory';

  constructor() {
    const env = loadEnv();
    if (env.REDIS_URL) {
      try {
        this.redis = new Redis(env.REDIS_URL, { lazyConnect: true, maxRetriesPerRequest: 2 });
        this.mode = 'redis';
      } catch (err) {
        logger.warn({ err: (err as Error).message }, 'Redis init failed, falling back to MemoryCache');
        this.redis = null;
        this.mode = 'memory';
      }
    }
  }

  getMode(): 'redis' | 'memory' {
    return this.mode;
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.redis) {
      try {
        const raw = await this.redis.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        // graceful fallback to memory
      }
    }
    const hit = this.memory.get(key);
    if (!hit) return null;
    if (Date.now() > hit.expiresAt) {
      this.memory.delete(key);
      return null;
    }
    return JSON.parse(hit.value) as T;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const serialized = JSON.stringify(value);
    if (this.redis) {
      try {
        await this.redis.set(key, serialized, 'EX', ttlSeconds);
        return;
      } catch {
        // fallback to memory
      }
    }
    this.memory.set(key, { value: serialized, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async del(key: string): Promise<void> {
    if (this.redis) {
      try {
        await this.redis.del(key);
      } catch {
        // ignore
      }
    }
    this.memory.delete(key);
  }

  async delByPrefix(prefix: string): Promise<void> {
    for (const k of Array.from(this.memory.keys())) {
      if (k.startsWith(prefix)) this.memory.delete(k);
    }
    if (this.redis) {
      try {
        const keys = await this.redis.keys(`${prefix}*`);
        if (keys.length > 0) await this.redis.del(...keys);
      } catch {
        // ignore
      }
    }
  }

  async onModuleDestroy(): Promise<void> {
    this.memory.clear();
    if (this.redis) {
      await this.redis.quit().catch(() => undefined);
    }
  }
}
