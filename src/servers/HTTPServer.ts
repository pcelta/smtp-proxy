import express, { Application } from 'express';
import { HTTPConfig } from '../config/config';
import { logger } from '../utils/logger';
import { setupRoutes } from '../config/routes';
import { Mailer } from '../mailers/Mailer';

export class HTTPServer {
  private app: Application;
  private config: HTTPConfig;
  private server?: ReturnType<typeof express.application.listen>;

  constructor(mailer: Mailer, config: HTTPConfig) {
    this.config = config;
    this.app = express();

    this.app.use(express.json());
    this.app.use(setupRoutes(mailer));
  }

  start(): void {
    this.server = this.app.listen(this.config.port, this.config.host, () => {
      logger.info('HTTP server started', {
        host: this.config.host,
        port: this.config.port,
      });
    });
  }

  stop(): Promise<void> {
    return new Promise((resolve, reject) => {
      if (!this.server) {
        resolve();
        return;
      }

      this.server.close((error) => {
        if (error) {
          logger.error('Error stopping HTTP server', {
            error: error.message,
          });
          reject(error);
        } else {
          logger.info('HTTP server stopped');
          resolve();
        }
      });
    });
  }
}
