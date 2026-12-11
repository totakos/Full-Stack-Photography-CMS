import 'express';

/**
 * Augments Express's Request with the authenticated admin, populated by the
 * requireAdmin middleware. Never contains tokens or secrets.
 */
declare global {
  namespace Express {
    interface Request {
      admin?: {
        id: string;
        email: string;
        name: string | null;
        role: string;
      };
    }
  }
}

export {};
