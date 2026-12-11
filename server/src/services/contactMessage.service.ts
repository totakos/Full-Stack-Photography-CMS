import { ContactStatus, Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma';
import { ApiError } from '../middleware/errorHandler';
import type { AdminStatus, ListQuery } from '../validators/contactMessage.schema';

/** Who performed an action — recorded in the audit log. */
export interface AdminActor {
  id: string;
  email: string;
}

// Only safe, needed fields are ever selected/returned (no soft-deleted rows).
const messageSelect = {
  id: true,
  name: true,
  email: true,
  message: true,
  status: true,
  createdAt: true,
} satisfies Prisma.ContactMessageSelect;

export interface PaginatedMessages {
  items: Prisma.ContactMessageGetPayload<{ select: typeof messageSelect }>[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

/** Newest-first, paginated, optionally filtered by status. Excludes deleted. */
export async function listMessages(query: ListQuery): Promise<PaginatedMessages> {
  const { page, pageSize, status } = query;

  const where: Prisma.ContactMessageWhereInput = { deletedAt: null };
  if (status) where.status = status as ContactStatus;

  const [items, total] = await Promise.all([
    prisma.contactMessage.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: messageSelect,
    }),
    prisma.contactMessage.count({ where }),
  ]);

  return {
    items,
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

/** Single message by id (excludes deleted). 404 if missing. */
export async function getMessage(id: string) {
  const message = await prisma.contactMessage.findFirst({
    where: { id, deletedAt: null },
    select: messageSelect,
  });
  if (!message) throw new ApiError(404, 'Message not found');
  return message;
}

/** Change status + write an audit entry. */
export async function updateStatus(id: string, status: AdminStatus, actor: AdminActor) {
  const existing = await prisma.contactMessage.findFirst({
    where: { id, deletedAt: null },
    select: { id: true, status: true },
  });
  if (!existing) throw new ApiError(404, 'Message not found');

  const updated = await prisma.contactMessage.update({
    where: { id },
    data: { status: status as ContactStatus },
    select: messageSelect,
  });

  await writeAudit(actor, 'CONTACT_MESSAGE_STATUS_CHANGED', id, {
    from: existing.status,
    to: status,
  });

  return updated;
}

/** Soft delete (sets deletedAt) + write an audit entry. */
export async function softDeleteMessage(id: string, actor: AdminActor): Promise<void> {
  const existing = await prisma.contactMessage.findFirst({
    where: { id, deletedAt: null },
    select: { id: true },
  });
  if (!existing) throw new ApiError(404, 'Message not found');

  await prisma.contactMessage.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  await writeAudit(actor, 'CONTACT_MESSAGE_DELETED', id, {});
}

async function writeAudit(
  actor: AdminActor,
  action: string,
  entityId: string,
  metadata: Record<string, unknown>,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      action,
      entityType: 'ContactMessage',
      entityId,
      metadata: { ...metadata, adminId: actor.id, adminEmail: actor.email } as Prisma.InputJsonValue,
    },
  });
}
