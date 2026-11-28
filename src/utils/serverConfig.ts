const SERVER_URL_STORAGE_KEY = 'altili_server_url_v1';

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  const isLocalOrIp = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+)(:\d+)?$/i.test(
    trimmed,
  );
  return `${isLocalOrIp ? 'http' : 'https'}://${trimmed}`;
}

export function isNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return window.location.protocol === 'capacitor:';
}

export function getSavedServerUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    const stored = localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (stored) return normalizeServerUrl(stored);
  } catch {
    // ignore storage access issues
  }
  const envUrl =
    (import.meta as { env?: Record<string, string> }).env?.VITE_SERVER_URL ?? '';
  return normalizeServerUrl(envUrl);
}

export function saveServerUrl(raw: string): string {
  const normalized = normalizeServerUrl(raw);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
      } else {
        localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      }
    } catch {
      // ignore
    }
  }
  return normalized;
}

export function buildApiUrl(path: string, customBase?: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = customBase !== undefined ? normalizeServerUrl(customBase) : getSavedServerUrl();
  if (!base) {
    return cleanPath;
  }
  return `${base}${cleanPath}`;
}

export function buildWsUrl(path: string, customBase?: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const base = customBase !== undefined ? normalizeServerUrl(customBase) : getSavedServerUrl();
  if (base) {
    const wsBase = base.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
    return `${wsBase}${cleanPath}`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}${cleanPath}`;
}
