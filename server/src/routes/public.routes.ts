import { Router } from 'express';
import * as publicController from '../controllers/public.controller';
import * as contactController from '../controllers/contact.controller';
import { contactLimiter } from '../middleware/rateLimiter';

const router = Router();

router.get('/home', publicController.getHome);
router.get('/albums', publicController.getAlbums);
router.get('/albums/:slug', publicController.getAlbumBySlug);
router.get('/videos', publicController.getVideos);

// Public contact form (also the covert admin-trigger entry point).
router.post('/contact', contactLimiter, contactController.submitContact);

export default router;
