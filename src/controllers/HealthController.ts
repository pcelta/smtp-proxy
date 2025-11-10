import { Request, Response } from 'express';
import { Mailer } from '../mailers/Mailer';
import { logger } from '../utils/logger';

export class HealthController {
  private mailer: Mailer;

  constructor(mailer: Mailer) {
    this.mailer = mailer;
  }

  async healthCheck(_req: Request, res: Response): Promise<void> {
    try {
      const mailerHealthy = await this.mailer.healthCheck();

      const health = {
        status: mailerHealthy ? 'healthy' : 'degraded',
        timestamp: new Date().toISOString(),
        checks: {
          mailer: mailerHealthy ? 'ok' : 'failed',
        },
      };

      const statusCode = mailerHealthy ? 200 : 503;

      logger.debug('Health check', health);
      res.status(statusCode).json(health);
    } catch (error) {
      logger.error('Health check failed', {
        error: error instanceof Error ? error.message : String(error),
      });

      res.status(503).json({
        status: 'unhealthy',
        timestamp: new Date().toISOString(),
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
