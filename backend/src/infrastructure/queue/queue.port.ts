import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { loadEnv } from '../../config/env.schema';
import { logger } from '../../common/logger';

export type JobHandler<T = unknown> = (payload: T) => Promise<void>;

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly handlers = new Map<string, JobHandler<unknown>>();
  private readonly bullQueues = new Map<string, Queue>();
  private readonly bullWorkers = new Map<string, Worker>();
  private readonly inFlight = new Set<Promise<void>>();
  private readonly redisUrl: string;

  constructor() {
    this.redisUrl = loadEnv().REDIS_URL;
  }

  getMode(): 'bullmq' | 'in-process' {
    return this.redisUrl ? 'bullmq' : 'in-process';
  }

  registerHandler<T>(queueName: string, handler: JobHandler<T>): void {
    this.handlers.set(queueName, handler as JobHandler<unknown>);

    if (this.redisUrl && !this.bullWorkers.has(queueName)) {
      const worker = new Worker(
        queueName,
        async (job) => {
          await handler(job.data as T);
        },
        { connection: { url: this.redisUrl } },
      );
      worker.on('failed', (job, err) => {
        logger.error({ queueName, jobId: job?.id, err: err.message }, 'BullMQ job failed');
      });
      this.bullWorkers.set(queueName, worker);
    }
  }

  async enqueue<T>(queueName: string, payload: T): Promise<void> {
    if (this.redisUrl) {
      let queue = this.bullQueues.get(queueName);
      if (!queue) {
        queue = new Queue(queueName, { connection: { url: this.redisUrl } });
        this.bullQueues.set(queueName, queue);
      }
      await queue.add(queueName, payload, {
        attempts: 3,
        backoff: { type: 'exponential', delay: 500 },
        removeOnComplete: 100,
      });
      return;
    }

    const handler = this.handlers.get(queueName);
    if (!handler) {
      throw new Error(`No handler registered for in-process queue: ${queueName}`);
    }

    const task = (async () => {
      try {
        await handler(payload);
      } catch (err) {
        logger.error({ queueName, err: (err as Error).message }, 'In-process queue job failed');
      }
    })();

    this.inFlight.add(task);
    void task.finally(() => this.inFlight.delete(task));
  }

  async drainInProcess(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.allSettled(Array.from(this.inFlight));
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.drainInProcess();
    for (const worker of this.bullWorkers.values()) {
      await worker.close().catch(() => undefined);
    }
    for (const queue of this.bullQueues.values()) {
      await queue.close().catch(() => undefined);
    }
  }
}
