// Static servers and proxies resolve "..", "%2F" and "\", routers match the path
// as it came. Whichever reading we pick, the other side may open a different
// page, so a path that can be read both ways is refused.

// "GET http://host/admin HTTP/1.1" is legal, and routers drop the host
const FULL_URL = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * "//Admin/%75sers/?x=1" -> ["admin", "users"].
 *
 * Drops the query and hash, decodes %xx, skips empty segments and lowercases
 * (routers ignore case by default).
 *
 * Returns null, and callers deny the path, when it has broken encoding ("%zz"),
 * a "." or ".." segment, a "\" or an encoded slash, or when it's a full URL.
 */
export function splitPath(path: string): string[] | null {
  const withoutQuery = String(path).split(/[?#]/, 1)[0];
  if (FULL_URL.test(withoutQuery)) return null;
  const segments: string[] = [];

  for (const piece of withoutQuery.split('/')) {
    const segment = decode(piece);
    if (segment === null || segment === '.' || segment === '..') return null;
    // we've already split by "/", so one that's still here came from "%2F"
    if (/[/\\]/.test(segment)) return null;
    if (segment !== '') segments.push(segment.toLowerCase());
  }
  return segments;
}

/**
 * The path as the checks see it: "/Posts//42/?tab=1" -> "/posts/42".
 * Never throws: a path the checks refuse is shown undecoded. Handy for debugging rules.
 */
export function normalizePath(path: string): string {
  const segments = splitPath(path);
  if (segments) return '/' + segments.join('/');

  const withoutQuery = String(path).split(/[?#]/, 1)[0];
  return '/' + withoutQuery.split('/').filter(Boolean).join('/').toLowerCase();
}

function decode(piece: string): string | null {
  try {
    return decodeURIComponent(piece);
  } catch {
    return null;
  }
}
