/* v8 ignore start */
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { SMTPConfig } from '../types/index.js';
import { EMAIL_REGEX } from '../utils/registry.js';
/* v8 ignore stop */

export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface SendEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export class MailerService {
  private transporter?: Transporter;

  constructor(
    private config?: SMTPConfig | null,
    transporter?: Transporter
  ) {
    if (transporter) {
      this.transporter = transporter;
    }
  }

  isConfigured(): boolean {
    if (!this.config) return false;
    return Boolean(
      this.config.host &&
      this.config.host.trim().length > 0 &&
      typeof this.config.port === 'number' &&
      this.config.port > 0 &&
      this.config.user &&
      this.config.user.trim().length > 0 &&
      this.config.pass &&
      this.config.pass.trim().length > 0 &&
      this.config.from &&
      this.config.from.trim().length > 0
    );
  }

  async sendEmail(options: SendEmailOptions): Promise<SendEmailResult> {
    if (!this.isConfigured()) {
      return {
        success: false,
        error: 'SMTP is not configured. Please provide valid SMTP configuration in config.',
      };
    }

    const to = options.to?.trim() ?? '';
    if (!to || !EMAIL_REGEX.test(to)) {
      return {
        success: false,
        error: `Invalid recipient email address: "${options.to}"`,
      };
    }

    try {
      const transporter = this.getOrCreateTransporter();
      const info = await transporter.sendMail({
        from: this.config!.from,
        to,
        subject: options.subject,
        text: options.text,
        html: options.html,
      });

      return {
        success: true,
        messageId: info.messageId || `msg-${Date.now()}`,
      };
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  private getOrCreateTransporter(): Transporter {
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: this.config!.host,
        port: this.config!.port,
        secure: this.config!.port === 465,
        auth: {
          user: this.config!.user,
          pass: this.config!.pass,
        },
      });
    }
    return this.transporter;
  }
}
