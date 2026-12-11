import { Router } from 'express';

const router = Router();

/** GET /api/health -> { status, timestamp } */
router.get('/', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

export default router;
