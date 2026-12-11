import { Router } from 'express';
import * as authController from '../controllers/auth.controller';
import { requireAdminCsrf } from '../middleware/csrf';
import { requireAdmin } from '../middleware/requireAdmin';
import { adminTriggerLimiter, magicVerifyLimiter } from '../middleware/rateLimiter';

const router = Router();

// Start the magic-link flow (does NOT log in by itself).
router.post('/admin-trigger', adminTriggerLimiter, authController.adminTrigger);

// Verify a magic link and establish a session cookie.
router.get('/magic-link/verify', magicVerifyLimiter, authController.verifyMagicLink);

// Current admin / logout (require an active session).
router.get('/me', requireAdmin, authController.me);
router.post('/logout', requireAdmin, requireAdminCsrf, authController.logout);

export default router;
