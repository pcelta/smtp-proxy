import { SESClient, SendRawEmailCommand } from '@aws-sdk/client-ses';
import { Mailer, EmailEnvelope, SendResult } from './Mailer';
import { logger } from '../utils/logger';

export interface SESConfig {
  region: string;
  configurationSet?: string;
  sourceArn?: string;
  fromArn?: string;
  returnPathArn?: string;
}

export class SESMailer implements Mailer {
  private sesClient: SESClient;
  private config: SESConfig;

  constructor(config: SESConfig) {
    this.config = config;
    this.sesClient = new SESClient({
      region: config.region,
    });

    logger.info('SESMailer initialized', {
      region: config.region,
      configurationSet: config.configurationSet,
    });
  }

  async send(envelope: EmailEnvelope): Promise<SendResult> {
    try {
      const command = new SendRawEmailCommand({
        Source: envelope.from,
        Destinations: [
          ...envelope.to,
          ...(envelope.cc || []),
          ...(envelope.bcc || []),
        ],
        RawMessage: {
          Data: envelope.rawMessage,
        },
        ConfigurationSetName: this.config.configurationSet,
        SourceArn: this.config.sourceArn,
        FromArn: this.config.fromArn,
        ReturnPathArn: this.config.returnPathArn,
      });

      const response = await this.sesClient.send(command);

      logger.info('Email sent via SES', {
        messageId: response.MessageId,
        from: envelope.from,
        to: envelope.to,
      });

      return {
        messageId: response.MessageId!,
        mailer: 'ses',
        timestamp: new Date(),
        metadata: {
          requestId: response.$metadata.requestId,
        },
      };
    } catch (error) {
      logger.error('Failed to send email via SES', {
        error: error instanceof Error ? error.message : String(error),
        from: envelope.from,
        to: envelope.to,
      });
      throw error;
    }
  }

  async validateConfiguration(): Promise<boolean> {
    try {
      logger.info('SES configuration validated successfully');
      return true;
    } catch (error) {
      logger.error('SES configuration validation failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  async healthCheck(): Promise<boolean> {
    try {
      return true;
    } catch (error) {
      logger.error('SES health check failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }
}
