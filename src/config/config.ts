import { config as dotenvConfig } from 'dotenv';
import { MailerType } from '../mailers/MailerFactory';
import { SESConfig } from '../mailers/SESMailer';
import { MailHogConfig } from '../mailers/MailHogMailer';

dotenvConfig();

export interface SMTPConfig {
  host: string;
  port: number;
  secure: boolean;
  authRequired: boolean;
  authUser?: string;
  authPass?: string;
}

export interface HTTPConfig {
  host: string;
  port: number;
}

export interface AppConfig {
  mailerType: MailerType;
  smtp: SMTPConfig;
  http: HTTPConfig;
  ses?: SESConfig;
  mailhog?: MailHogConfig;
}

export function loadConfig(): AppConfig {
  const mailerType = (process.env.MAILER_TYPE || 'mailhog') as MailerType;

  const config: AppConfig = {
    mailerType,
    smtp: {
      host: process.env.SMTP_HOST || '0.0.0.0',
      port: parseInt(process.env.SMTP_PORT || '2525', 10),
      secure: process.env.SMTP_SECURE === 'true',
      authRequired: process.env.SMTP_AUTH_REQUIRED === 'true',
      authUser: process.env.SMTP_AUTH_USER,
      authPass: process.env.SMTP_AUTH_PASS,
    },
    http: {
      host: process.env.HTTP_HOST || '0.0.0.0',
      port: parseInt(process.env.HTTP_PORT || '3000', 10),
    },
  };

  if (mailerType === 'ses') {
    config.ses = {
      region: process.env.AWS_REGION || 'us-east-1',
      configurationSet: process.env.SES_CONFIGURATION_SET,
      sourceArn: process.env.SES_SOURCE_ARN,
      fromArn: process.env.SES_FROM_ARN,
      returnPathArn: process.env.SES_RETURN_PATH_ARN,
    };
  } else if (mailerType === 'mailhog') {
    config.mailhog = {
      host: process.env.MAILHOG_HOST || 'localhost',
      port: parseInt(process.env.MAILHOG_PORT || '1025', 10),
      secure: false,
    };
  }

  return config;
}
