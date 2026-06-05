import { Router } from 'express';
import { getPricingRecommendation, createEvent, getEvents, getEventById, updateEvent } from '../controllers/event.controller';
import { authMiddleware, requireRoles } from '../middleware/auth.middleware';

const router = Router();

router.post(
  '/pricing-recommendation',
  authMiddleware,
  requireRoles('ADMIN', 'ORGANIZER'),
  getPricingRecommendation
);

router.post(
  '/',
  authMiddleware,
  requireRoles('ADMIN', 'ORGANIZER'),
  createEvent
);

router.get('/', authMiddleware, getEvents);
router.get('/:id', authMiddleware, getEventById);
router.put(
  '/:id',
  authMiddleware,
  requireRoles('ADMIN', 'ORGANIZER'),
  updateEvent
);

export default router;
