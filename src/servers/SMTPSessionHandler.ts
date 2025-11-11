import { SMTPServerSession } from 'smtp-server';
import { simpleParser } from 'mailparser';
import { EmailEnvelope } from '../mailers/Mailer';
import { MailService } from '../services/MailService';
import { logger } from '../utils/logger';

export class SMTPSessionHandler {
  private mailService: MailService;

  constructor(mailService: MailService) {
    this.mailService = mailService;
  }

  async processData(
    stream: NodeJS.ReadableStream,
    session: SMTPServerSession,
    callback: (err?: Error) => void
  ): Promise<void> {
    try {
      const chunks: Buffer[] = [];

      stream.on('data', (chunk: Buffer) => {
        chunks.push(chunk);
      });

      stream.on('end', async () => {
        try {
          const rawMessage = Buffer.concat(chunks);
          const parsed = await simpleParser(rawMessage);

          const envelope: EmailEnvelope = {
            from:
              session.envelope.mailFrom && typeof session.envelope.mailFrom !== 'boolean'
                ? session.envelope.mailFrom.address
                : '',
            to: session.envelope.rcptTo.map((addr) => addr.address),
            rawMessage,
            headers: this.parseHeaders(parsed.headers),
          };

          // MailService handles both attachment processing and sending
          await this.mailService.send(envelope);

          callback();
        } catch (error) {
          logger.error('Failed to process email', {
            error: error instanceof Error ? error.message : String(error),
          });
          callback(error instanceof Error ? error : new Error(String(error)));
        }
      });

      stream.on('error', (error: Error) => {
        logger.error('Stream error', { error: error.message });
        callback(error);
      });
    } catch (error) {
      logger.error('Error processing data', {
        error: error instanceof Error ? error.message : String(error),
      });
      callback(error instanceof Error ? error : new Error(String(error)));
    }
  }

  private parseHeaders(headers: Map<string, any>): Record<string, string> {
    const result: Record<string, string> = {};
    headers.forEach((value, key) => {
      result[key] = Array.isArray(value) ? value.join(', ') : String(value);
    });
    return result;
  }
}
