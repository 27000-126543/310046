import { Router } from 'express';
import { ticketController } from '../controllers/ticket.controller';
import { authMiddleware, requireRoles } from '../middleware/auth.middleware';

const router = Router();

router.get('/my', authMiddleware, ticketController.getMyTickets.bind(ticketController));
router.get('/available', authMiddleware, ticketController.getAvailableTickets.bind(ticketController));
router.get('/:id', authMiddleware, ticketController.getTicketDetail.bind(ticketController));
router.get('/navigation/:ticketId', authMiddleware, ticketController.getNavigationGuide.bind(ticketController));
router.post('/transfer', authMiddleware, ticketController.transferTicket.bind(ticketController));
router.post(
  '/verify',
  authMiddleware,
  requireRoles('ADMIN', 'STAFF'),
  ticketController.verifyTicket.bind(ticketController)
);

export default router;
