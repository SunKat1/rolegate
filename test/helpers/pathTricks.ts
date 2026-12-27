// Requests that a router sends to /api/admin/..., but that turn into
// /api/posts/1 for anyone who resolves "..", "%2F" or "\" on the way.
import { createRouteAccess } from '../../src/index.js';

/** The user may read posts. "almostAll" checks that a deny can't be dodged either. */
export const tricky = createRouteAccess({
  roles: {
    user: { allow: ['/api/posts/:id', '/files/*'] },
    almostAll: { allow: ['*'], deny: ['/api/admin/*', '/api/users/:id/settings/secret', '/api/posts/top'] },
  },
});

/** These survive `new URL()`, so they work against Fetch-based frameworks too. */
export const encodedTricks = [
  '/api/admin/users/42%2F..%2F..%2F..%2Fposts%2F1',
  '/api/admin/users/42%2f%2e%2e%2f%2e%2e%2f%2e%2e%2fposts%2f1',
  '/api/admin/users/42%5C..%5C..%5C..%5Cposts%5C1',
  '/api/admin/users/42%5c%2e%2e%5c%2e%2e%5c%2e%2e%5cposts%5c1',
];

/** `new URL()` resolves these by itself, but Express and Fastify get them untouched. */
export const rawTricks = [
  '/api/admin/users/../../posts/1',
  '/api/admin/users/%2e%2e/%2E%2E/posts/1',
  '/api/admin/users/42\\..\\..\\..\\posts\\1',
];

export const allTricks = [...encodedTricks, ...rawTricks];

/** Fastify lets ":id" be empty here, while the check skips empty segments and sees a shorter path. */
export const emptyIdPaths = ['/api/users//settings', '/api/posts/'];

/** With useSemicolonDelimiter Fastify cuts these at the ";" and opens /api/posts/top. */
export const semicolonTricks = ['/api/posts/top;x', '/api/posts/top;x/y'];

/** Ordinary paths with something unusual in them. All of them fit "/files/*". */
export const harmlessPaths = [
  '/files/report.pdf',
  '/files/v1.2..v1.3',
  '/files/.env.example',
  '/files/...',
  '/files/hello%20world',
  '/files/%D0%BF%D1%80%D0%B8%D0%B2%D0%B5%D1%82',
  '/files/100%25',
  '/files/a%252Fb',
  '/files/a%3Fb%23c',
  '/files/user@example.com',
  '/files/a;v=1',
  '/files/a%3Bb',
  '/files//a/',
  '/files/a?next=/x/../y%2Fz',
];
