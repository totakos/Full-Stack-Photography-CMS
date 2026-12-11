import { env } from '../config/env';
import { getAdminFromSession } from '../services/auth.service';
import { asyncHandler, ApiError } from './errorHandler';

/**
 * Gate for admin-only routes. Reads the opaque session cookie, resolves the
 * admin server-side, and attaches it to req.admin. Responds 401 otherwise.
 * No tokens or secrets are ever exposed to the client.
 */
export const requireAdmin = asyncHandler(async (req, _res, next) => {
  const rawSessionToken = req.cookies?.[env.cookieName] as string | undefined;

  if (!rawSessionToken) {
    throw new ApiError(401, 'Authentication required.');
  }

  const admin = await getAdminFromSession(rawSessionToken);
  if (!admin) {
    throw new ApiError(401, 'Invalid or expired session.');
  }

  req.admin = admin;
  next();
});
