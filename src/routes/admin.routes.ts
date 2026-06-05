import { Router } from 'express';
import { adminController } from '../controllers/admin.controller';
import { authMiddleware, requireRoles } from '../middleware/auth.middleware';
import { comboService } from '../services/combo.service';

const router = Router();

router.use(authMiddleware, requireRoles('ADMIN', 'ORGANIZER', 'VENUE_OWNER', 'STAFF'));

router.post('/venues', requireRoles('ADMIN'), adminController.createVenue.bind(adminController));
router.get('/venues', adminController.getVenues.bind(adminController));
router.get('/venues/:id', adminController.getVenueDetail.bind(adminController));

router.post('/zones', requireRoles('ADMIN', 'VENUE_OWNER'), adminController.createZone.bind(adminController));
router.post('/entrances', requireRoles('ADMIN', 'VENUE_OWNER'), adminController.createEntrance.bind(adminController));
router.post('/seats', requireRoles('ADMIN', 'VENUE_OWNER'), adminController.createSeats.bind(adminController));

router.post('/flow/record', adminController.recordFlow.bind(adminController));
router.get('/flow/:eventId', adminController.getFlowStatus.bind(adminController));
router.post('/flow/lift/:entranceId', adminController.liftEntranceRestriction.bind(adminController));

router.post('/settlement/calculate', adminController.calculateSettlement.bind(adminController));
router.post('/settlement/confirm/:settlementId', adminController.confirmSettlement.bind(adminController));
router.get('/settlement/event/:eventId', adminController.getSettlement.bind(adminController));
router.get('/settlement/venue/:venueId', adminController.getVenueSettlements.bind(adminController));

router.get('/dashboard/stats', adminController.getDashboardStats.bind(adminController));
router.get('/dashboard/performance', adminController.getEventPerformance.bind(adminController));
router.get('/dashboard/realtime/:eventId', adminController.getRealTimeUpdates.bind(adminController));
router.post('/dashboard/export', adminController.exportReport.bind(adminController));

router.get('/combos/check-conflicts', async (req: any, res: any) => {
  const { eventIds } = req.query;
  const conflicts = await comboService.checkTimeConflicts(
    (eventIds as string).split(',')
  );
  res.json({ success: true, data: conflicts });
});

router.get('/combos/available', async (req: any, res: any) => {
  const { venueId } = req.query;
  const combos = await comboService.getAvailableCombos(venueId);
  res.json({ success: true, data: combos });
});

export default router;
