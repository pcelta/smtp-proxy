import {
  SMTPServer as SMTPServerLib,
  SMTPServerSession,
  SMTPServerAuthentication,
  SMTPServerAuthenticationResponse
} from 'smtp-server';
import { Mailer } from '../mailers/Mailer';
import { SMTPConfig } from '../config/config';
import { logger } from '../utils/logger';
import { SessionHandler } from './SessionHandler';

export class SMTPServer {
  private server: SMTPServerLib;
  private mailer: Mailer;
  private config: SMTPConfig;

  constructor(mailer: Mailer, config: SMTPConfig) {
    this.mailer = mailer;
    this.config = config;

    this.server = new SMTPServerLib({
      authOptional: !config.authRequired,
      secure: config.secure,
      disabledCommands: ['STARTTLS'],
      onConnect: this.handleConnect.bind(this),
      onAuth: config.authRequired ? this.handleAuth.bind(this) : undefined,
      onMailFrom: this.handleMailFrom.bind(this),
      onRcptTo: this.handleRcptTo.bind(this),
      onData: this.handleData.bind(this),
      onClose: this.handleClose.bind(this),
    });

    this.server.on('error', this.handleError.bind(this));
  }

  private handleConnect(session: SMTPServerSession, callback: (err?: Error) => void): void {
    logger.info('Client connected', {
      remoteAddress: session.remoteAddress,
      clientHostname: session.clientHostname,
    });
    callback();
  }

  private handleAuth(
    auth: SMTPServerAuthentication,
    _session: SMTPServerSession,
    callback: (err: Error | null | undefined, response?: SMTPServerAuthenticationResponse) => void
  ): void {
    const { username, password } = auth;

    logger.error('DEBUG AUTHENTICATION', [this.config.authUser, this.config.authUser]);
    if (!this.config.authUser || !this.config.authPass) {
      logger.error('Authentication credentials not configured');
      return callback(new Error('Authentication not configured'));
    }

    if (!username || !password) {
      logger.warn('Authentication failed: missing credentials');
      return callback(new Error('Username and password required'));
    }

    if (username === this.config.authUser && password === this.config.authPass) {
      logger.info('Authentication successful', { username });
      callback(null, { user: username });
    } else {
      logger.warn('Authentication failed', { username });
      callback(new Error('Invalid username or password'));
    }
  }

  private handleMailFrom(
    address: { address: string },
    _session: SMTPServerSession,
    callback: (err?: Error) => void
  ): void {
    logger.debug('MAIL FROM', { address: address.address });
    callback();
  }

  private handleRcptTo(
    address: { address: string },
    _session: SMTPServerSession,
    callback: (err?: Error) => void
  ): void {
    logger.debug('RCPT TO', { address: address.address });
    callback();
  }

  private handleData(
    stream: NodeJS.ReadableStream,
    session: SMTPServerSession,
    callback: (err?: Error) => void
  ): void {
    const handler = new SessionHandler(this.mailer);
    handler.processData(stream, session, callback);
  }

  private handleClose(session: SMTPServerSession): void {
    logger.info('Client disconnected', {
      remoteAddress: session.remoteAddress,
    });
  }

  private handleError(error: Error): void {
    logger.error('SMTP server error', {
      error: error.message,
      stack: error.stack,
    });
  }

  start(): void {
    this.server.listen(this.config.port, this.config.host, () => {
      logger.info('SMTP server started', {
        host: this.config.host,
        port: this.config.port,
        secure: this.config.secure,
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve) => {
      this.server.close(() => {
        logger.info('SMTP server stopped');
        resolve();
      });
    });
  }
}
