import { Mailer } from './Mailer';
import { SESMailer, SESConfig } from './SESMailer';
import { MailHogMailer, MailHogConfig } from './MailHogMailer';
import { logger } from '../utils/logger';

export type MailerType = 'ses' | 'mailhog';

export interface MailerFactoryConfig {
  type: MailerType;
  ses?: SESConfig;
  mailhog?: MailHogConfig;
}

export class MailerFactory {
  static create(config: MailerFactoryConfig): Mailer {
    logger.info('Creating mailer', { type: config.type });

    switch (config.type) {
      case 'ses':
        if (!config.ses) {
          throw new Error('SES configuration is required when mailer type is "ses"');
        }
        return new SESMailer(config.ses);

      case 'mailhog':
        if (!config.mailhog) {
          throw new Error('MailHog configuration is required when mailer type is "mailhog"');
        }
        return new MailHogMailer(config.mailhog);

      default:
        throw new Error(`Unknown mailer type: ${config.type}`);
    }
  }
}
