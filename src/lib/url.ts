function normalizeBase(): string {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

export function assetUrl(path: string): string {
  if (!path) return '';
  if (/^(https?:|data:|blob:)/i.test(path)) return path;
  return `${normalizeBase()}${path.replace(/^\/+/, '')}`;
}

export function appUrl(path: string): string {
  return `${window.location.origin}${normalizeBase()}${path.replace(/^\/+/, '')}`;
}
