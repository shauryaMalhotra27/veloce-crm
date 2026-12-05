import { Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Resend } from 'resend';
import { loadEnv } from '../../config/env.schema';
import { logger } from '../../common/logger';

export interface SendMailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
  organizationId: string;
  draftId: string;
}

export interface SendMailResult {
  providerMode: 'resend' | 'sandbox';
  providerMessageId: string;
}

@Injectable()
export class MailerService {
  private readonly resend: Resend | null;
  private readonly fromAddress: string;
  private readonly outboxDir: string;

  constructor() {
    const env = loadEnv();
    this.fromAddress = env.EMAIL_FROM;
    this.resend = env.RESEND_API_KEY ? new Resend(env.RESEND_API_KEY) : null;
    this.outboxDir = path.resolve(process.cwd(), env.LOCAL_STORAGE_DIR, 'outbox');
    fs.mkdirSync(this.outboxDir, { recursive: true });
  }

  async sendEmail(input: SendMailInput): Promise<SendMailResult> {
    if (this.resend) {
      const response = await this.resend.emails.send({
        from: this.fromAddress,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      });
      if (response.data?.id) {
        return {
          providerMode: 'resend',
          providerMessageId: response.data.id,
        };
      }
      logger.warn({ error: response.error }, 'Resend failed, writing to local sandbox outbox');
    }

    const msgId = `sandbox_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
    const outboxFile = path.join(this.outboxDir, `${msgId}.json`);
    fs.writeFileSync(
      outboxFile,
      JSON.stringify(
        {
          providerMessageId: msgId,
          from: this.fromAddress,
          to: input.to,
          subject: input.subject,
          text: input.text,
          organizationId: input.organizationId,
          draftId: input.draftId,
          sentAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
    return {
      providerMode: 'sandbox',
      providerMessageId: msgId,
    };
  }
}
