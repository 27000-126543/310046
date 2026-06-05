import { Router } from 'express';
import { orderController } from '../controllers/order.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();

router.post('/assess-risk', authMiddleware, orderController.assessRiskBeforePurchase.bind(orderController));
router.post('/', authMiddleware, orderController.createOrder.bind(orderController));
router.post('/confirm-payment', authMiddleware, orderController.confirmPayment.bind(orderController));
router.post('/refund', authMiddleware, orderController.requestRefund.bind(orderController));
router.get('/my', authMiddleware, orderController.getUserOrders.bind(orderController));
router.get('/:id', authMiddleware, orderController.getOrderById.bind(orderController));

export default router;
