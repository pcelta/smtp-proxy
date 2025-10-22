import nodemailer, { Transporter } from 'nodemailer';
import { Mailer, EmailEnvelope, SendResult } from './Mailer';
import { logger } from '../utils/logger';

export interface MailHogConfig {
  host: string;
  port: number;
  secure?: boolean;
}

export class MailHogMailer implements Mailer {
  private transporter: Transporter;
  private config: MailHogConfig;

  constructor(config: MailHogConfig) {
    this.config = config;
    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure || false,
      ignoreTLS: true,
    });

    logger.info('MailHogMailer initialized', {
      host: config.host,
      port: config.port,
    });
  }

  async send(envelope: EmailEnvelope): Promise<SendResult> {
    try {
      const info = await this.transporter.sendMail({
        envelope: {
          from: envelope.from,
          to: [
            ...envelope.to,
            ...(envelope.cc || []),
            ...(envelope.bcc || []),
          ],
        },
        raw: envelope.rawMessage,
      });

      logger.info('Email sent via MailHog', {
        messageId: info.messageId,
        from: envelope.from,
        to: envelope.to,
      });

      return {
        messageId: info.messageId,
        mailer: 'mailhog',
        timestamp: new Date(),
        metadata: {
          accepted: info.accepted,
          rejected: info.rejected,
          response: info.response,
          webUI: `http://${this.config.host}:8025`,
        },
      };
    } catch (error) {
      logger.error('Failed to send email via MailHog', {
        error: error instanceof Error ? error.message : String(error),
        from: envelope.from,
        to: envelope.to,
      });
      throw error;
    }
  }

  async validateConfiguration(): Promise<boolean> {
    try {
      await this.transporter.verify();
      logger.info('MailHog configuration validated successfully');
      return true;
    } catch (error) {
      logger.error('MailHog configuration validation failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      await this.transporter.verify();
      return true;
    } catch (error) {
      logger.error('MailHog health check failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
}
