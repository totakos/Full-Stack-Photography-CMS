import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import { corsOptions } from './config/cors';
import { env } from './config/env';
import { helmetOptions } from './config/helmet';
import { errorHandler } from './middleware/errorHandler';
import { notFound } from './middleware/notFound';
import { rateLimiter } from './middleware/rateLimiter';
import adminRoutes from './routes/admin.routes';
import authRoutes from './routes/auth.routes';
import healthRoutes from './routes/health.routes';
import publicRoutes from './routes/public.routes';

const app = express();

// Trust the first proxy in production so secure cookies + req.ip work behind
// a reverse proxy / load balancer.
if (env.isProduction) {
  app.set('trust proxy', 1);
}

// ---------- Security & infrastructure middleware ----------
app.use(helmet(helmetOptions));
app.use(cors(corsOptions));
app.use(express.json({ limit: env.jsonBodyLimit }));
app.use(cookieParser());
app.use(morgan(env.isProduction ? 'combined' : 'dev'));
app.use(rateLimiter);

// ---------- Routes ----------
app.use('/api/health', healthRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

// ---------- 404 + centralized error handling (must be last) ----------
app.use(notFound);
app.use(errorHandler);

export default app;
