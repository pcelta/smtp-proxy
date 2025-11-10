import { loadConfig } from './config/config';
import { MailerFactory } from './mailers/MailerFactory';
import { SMTPServer } from './servers/SMTPServer';
import { HTTPServer } from './servers/HTTPServer';
import { S3AttachmentService } from './services/S3AttachmentService';
import { MailService } from './services/MailService';
import { logger } from './utils/logger';
import { AttachmentService } from './services/AttachmentService';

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

    const s3AttachmentService: S3AttachmentService = new S3AttachmentService(config.s3Attachments);
    const attachmentService: AttachmentService = new AttachmentService(config.mail.attachmentSizeThresholdBytes);

    // Initialize mail service with mailer and optional S3 handler
    const mailService = new MailService(mailer, attachmentService, s3AttachmentService);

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
