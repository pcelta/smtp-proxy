import { loadConfig } from './config/config';
import { MailerFactory } from './mailers/MailerFactory';
import { SMTPServer } from './servers/SMTPServer';
import { HTTPServer } from './servers/HTTPServer';
import { S3AttachmentHandler } from './services/S3AttachmentHandler';
import { MailService } from './services/MailService';
import { logger } from './utils/logger';

async function main() {
  try {
    logger.info('Starting Notification Proxy');

    const config = loadConfig();
    logger.info('Configuration loaded', {
      mailerType: config.mailerType,
      smtpPort: config.smtp.port,
      httpPort: config.http.port,
    });

    const mailer = MailerFactory.create({
      type: config.mailerType,
      ses: config.ses,
      mailhog: config.mailhog,
    });

    const isHealthy = await mailer.healthCheck();
    if (!isHealthy) {
      logger.warn('Mailer health check failed, but continuing anyway');
    }

    // Initialize S3 attachment handler if configured
    let s3Handler: S3AttachmentHandler | undefined;
    if (config.s3Attachments?.enabled) {
      s3Handler = new S3AttachmentHandler(config.s3Attachments);
      logger.info('S3 attachment offloading enabled', {
        bucket: config.s3Attachments.bucket,
        sizeThreshold: config.s3Attachments.sizeThresholdBytes,
      });
    }

    // Initialize mail service with mailer and optional S3 handler
    const mailService = new MailService(mailer, s3Handler);

    const smtpServer = new SMTPServer(mailService, config.smtp);
    smtpServer.start();

    const httpServer = new HTTPServer(mailer, config.http);
    httpServer.start();

    process.on('SIGTERM', async () => {
      logger.info('SIGTERM received, shutting down gracefully');
      await Promise.all([
        smtpServer.stop(),
        httpServer.stop(),
      ]);
      process.exit(0);
    });

    process.on('SIGINT', async () => {
      logger.info('SIGINT received, shutting down gracefully');
      await Promise.all([
        smtpServer.stop(),
        httpServer.stop(),
      ]);
      process.exit(0);
    });
  } catch (error) {
    logger.error('Failed to start Notification Proxy', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    });
    process.exit(1);
  }
}

main();
