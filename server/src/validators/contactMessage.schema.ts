import { z } from 'zod';

/** Statuses an admin may view/set (REPLIED exists in DB but is unused here). */
export const adminStatusEnum = z.enum(['NEW', 'READ', 'ARCHIVED']);

/** GET /api/admin/contact-messages query: pagination + optional status filter. */
export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  status: adminStatusEnum.optional(),
});

/** :id path param (Prisma cuid). */
export const idParamSchema = z.object({
  id: z.string().min(1).max(40),
});

/** PATCH .../:id/status body. */
export const updateStatusSchema = z.object({
  status: adminStatusEnum,
});

export type ListQuery = z.infer<typeof listQuerySchema>;
export type AdminStatus = z.infer<typeof adminStatusEnum>;
