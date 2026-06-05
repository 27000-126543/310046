import { Router } from 'express';
import { register, login, verifyIdentity, getProfile } from '../controllers/auth.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();

router.post('/register', register);
router.post('/login', login);
router.post('/verify', authMiddleware, verifyIdentity);
router.get('/profile', authMiddleware, getProfile);

export default router;
