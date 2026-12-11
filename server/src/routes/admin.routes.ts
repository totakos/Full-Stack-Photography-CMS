import { Router } from 'express';
import { requireAdmin } from '../middleware/requireAdmin';
import { issueAdminCsrfToken, requireAdminCsrf } from '../middleware/csrf';
import * as albums from '../controllers/album.controller';
import * as albumMedia from '../controllers/albumMedia.controller';
import * as contactMessages from '../controllers/contactMessage.controller';
import * as homeContent from '../controllers/homeContent.controller';
import * as media from '../controllers/media.controller';
import * as photos from '../controllers/photo.controller';
import * as videos from '../controllers/video.controller';
import * as threeDAssets from '../controllers/threeDAsset.controller';
import { uploadSingleMediaFile } from '../middleware/mediaUpload';
import { uploadLimiter } from '../middleware/rateLimiter';

const router = Router();

// All admin routes require an authenticated session.
router.use(requireAdmin);

// Protected test endpoint: returns the authenticated admin's info.
router.get('/me', (req, res) => {
  res.json({ admin: req.admin });
});
router.get('/csrf-token', issueAdminCsrfToken);

// Unsafe admin methods must carry the per-session CSRF token.
router.use(requireAdminCsrf);

// ---- Home content + site settings ----
router.get('/home-content', homeContent.getHomeContent);
router.put('/home-content', homeContent.updateHomeContent);

// ---- Albums ----
router.get('/albums', albums.list);
router.post('/albums', albums.create);
router.patch('/albums/reorder', albums.reorder);
router.get('/albums/:id', albums.getOne);
router.put('/albums/:id', albums.update);
router.delete('/albums/:id', albums.remove);

// ---- Album background media ----
router.get('/albums/:albumId/background-media', albumMedia.list);
router.post('/albums/:albumId/background-media', albumMedia.add);
router.patch('/albums/:albumId/background-media/reorder', albumMedia.reorder);
router.delete('/album-background-media/:id', albumMedia.remove);

// ---- Album photos ----
router.get('/albums/:albumId/photos', photos.list);
router.post('/albums/:albumId/photos', photos.add);
router.patch('/albums/:albumId/photos/reorder', photos.reorder);
router.put('/photos/:photoId', photos.update);
router.delete('/photos/:photoId', photos.remove);

// ---- Videos / Films ----
router.get('/videos', videos.list);
router.post('/videos', videos.create);
router.patch('/videos/reorder', videos.reorder);
router.get('/videos/:id', videos.getOne);
router.put('/videos/:id', videos.update);
router.delete('/videos/:id', videos.remove);

// ---- 3D assets ----
router.get('/three-d-assets', threeDAssets.list);
router.post('/three-d-assets', threeDAssets.create);
router.patch('/three-d-assets/:id/activate', threeDAssets.activate);
router.put('/three-d-assets/:id', threeDAssets.update);
router.delete('/three-d-assets/:id', threeDAssets.remove);

// ---- Media library ----
router.get('/media', media.list);
router.post('/media/upload', uploadLimiter, uploadSingleMediaFile, media.upload);
router.delete('/media/:id', media.remove);

// ---- Contact messages ----
router.get('/contact-messages', contactMessages.list);
router.get('/contact-messages/:id', contactMessages.getOne);
router.patch('/contact-messages/:id/status', contactMessages.updateStatus);
router.delete('/contact-messages/:id', contactMessages.remove);

export default router;
