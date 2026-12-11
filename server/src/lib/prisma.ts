import { PrismaClient } from '@prisma/client';
import { env } from '../config/env';

/**
 * Single shared PrismaClient instance.
 * Cached on globalThis in development so `tsx watch` hot-reloads don't open
 * a new connection pool on every restart.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.isProduction ? ['error'] : ['query', 'warn', 'error'],
  });

if (!env.isProduction) {
  globalForPrisma.prisma = prisma;
}
