import type { HelmetOptions } from 'helmet';
import { env } from './env';

type CspDirectives = Record<string, string[] | null>;

function originFromUrl(value: string): string | null {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

const connectSources = Array.from(
  new Set(
    ["'self'", 'https://res.cloudinary.com', ...env.corsOrigins, originFromUrl(env.apiBaseUrl)].filter(
      Boolean,
    ) as string[],
  ),
);

const directives: CspDirectives = {
  defaultSrc: ["'self'"],
  baseUri: ["'self'"],
  objectSrc: ["'none'"],
  frameAncestors: ["'none'"],
  scriptSrc: ["'self'", 'https://cdnjs.cloudflare.com', 'https://unpkg.com'],
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
  imgSrc: ["'self'", 'data:', 'blob:', 'https:', 'https://res.cloudinary.com'],
  mediaSrc: ["'self'", 'blob:', 'https:', 'https://res.cloudinary.com'],
  connectSrc: connectSources,
};

if (!env.isProduction) {
  // Avoid forcing local HTTP development URLs to HTTPS.
  directives.upgradeInsecureRequests = null;
}

export const helmetOptions: HelmetOptions = {
  contentSecurityPolicy: {
    useDefaults: true,
    directives,
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
};
