// config.js — single source of truth for frontend runtime configuration.
//
// API base URL resolution order:
//   1. window.__API_BASE_URL__  (lets ops override per-deploy without editing JS,
//      e.g. <script>window.__API_BASE_URL__='https://api.example.com/api'</script>)
//   2. the default below (local development)
//
// Note: the backend listens on PORT from its .env (default 4000). Change the
// port here (or via the window override) to match your backend.

const DEFAULT_API_BASE_URL = 'http://localhost:4000/api';

export const API_BASE_URL =
  (typeof window !== 'undefined' && window.__API_BASE_URL__) || DEFAULT_API_BASE_URL;

// When true, contentService falls back to the local data/*.json files if the
// API is unreachable, so the page still renders during backend downtime/dev.
export const ENABLE_LOCAL_FALLBACK = true;
