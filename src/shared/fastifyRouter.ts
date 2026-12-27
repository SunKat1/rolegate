// Two things only Fastify's router does. Used by the Fastify and Nest bindings.

import type { RouteAccess } from '../routes/types.js';
import type { Roles } from './roles.js';

/** access.can(), but "no" when Fastify's router could have read the path differently. */
export function canOpenRoute(access: RouteAccess, roles: Roles, path: string, method: string, params: unknown): boolean {
  if (hasEmptyParam(params) || !access.can(roles, path, method)) return false;

  // with useSemicolonDelimiter "/admin;x" opens "/admin". We can't see that option
  // from here, so both readings have to be allowed
  const beforeSemicolon = path.split(/[?#;]/, 1)[0];
  return path[beforeSemicolon.length] !== ';' || access.can(roles, beforeSemicolon, method);
}

/**
 * "/users//settings" opens "/users/:id/settings" with an empty id, but the
 * check skips empty segments and sees "/users/settings". An empty "*" is fine:
 * the section itself belongs to the wildcard anyway.
 */
function hasEmptyParam(params: unknown): boolean {
  return Object.entries(params ?? {}).some(([name, value]) => value === '' && name !== '*');
}
