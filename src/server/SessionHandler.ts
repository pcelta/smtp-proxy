import { SMTPServerSession } from 'smtp-server';
import { simpleParser } from 'mailparser';
import { Mailer, EmailEnvelope } from '../mailers/Mailer';
import { logger } from '../utils/logger';

export class SessionHandler {
  private mailer: Mailer;

  constructor(mailer: Mailer) {
    this.mailer = mailer;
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
            from: (session.envelope.mailFrom && typeof session.envelope.mailFrom !== 'boolean'
              ? session.envelope.mailFrom.address
              : ''),
            to: session.envelope.rcptTo.map((addr) => addr.address),
            rawMessage,
            headers: this.parseHeaders(parsed.headers),
          };

          const result = await this.mailer.send(envelope);

          logger.info('Email forwarded successfully', {
            messageId: result.messageId,
            mailer: result.mailer,
            from: envelope.from,
            to: envelope.to,
          });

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
