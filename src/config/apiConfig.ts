/**
 * Cấu hình đường dẫn API Backend linh hoạt:
 * - Khi chạy cục bộ / Cloud Run (Express): VITE_API_BASE_URL để trống -> gọi cùng nguồn `/api/...`
 * - Khi triển khai bản tĩnh GitHub Pages + Cloudflare Worker:
 *   đặt biến môi trường `VITE_API_BASE_URL=https://xosovn-live-worker.<account>.workers.dev`
 */

function sanitizeApiBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isSafeHttps = parsed.protocol === 'https:';
    const isSafeLocal =
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
    if (!isSafeHttps && !isSafeLocal) return '';
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

const DEFAULT_GITHUB_PAGES_WORKER_URL = 'https://xosovn-live-worker.ngotran-tuvan.workers.dev';

function resolveApiBaseUrl(): string {
  const fromEnv = sanitizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('.github.io')) {
    return DEFAULT_GITHUB_PAGES_WORKER_URL;
  }
  return '';
}

const API_BASE_URL = resolveApiBaseUrl();

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export function isWorkerApiConfigured(): boolean {
  return API_BASE_URL.length > 0;
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}
