import app from './app';
import { env } from './config/env';
import { prisma } from './lib/prisma';

const server = app.listen(env.port, () => {
  console.log(`[server] listening on http://localhost:${env.port} (${env.nodeEnv})`);
});

// Graceful shutdown so the process exits cleanly under tsx watch/containers.
function shutdown(signal: string): void {
  console.log(`\n[server] ${signal} received, shutting down...`);
  server.close(() => {
    void prisma.$disconnect().finally(() => {
      console.log('[server] closed');
      process.exit(0);
    });
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
