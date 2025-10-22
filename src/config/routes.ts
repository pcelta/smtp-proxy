import { Router } from 'express';
import { HealthController } from '../controllers/HealthController';
import { Mailer } from '../mailers/Mailer';

export function setupRoutes(mailer: Mailer): Router {
  const router = Router();
  const healthController = new HealthController(mailer);

  router.get('/health/check', healthController.healthCheck.bind(healthController));

  return router;
}