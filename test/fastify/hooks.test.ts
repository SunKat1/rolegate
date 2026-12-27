// Fastify bindings against a real Fastify app, via app.inject().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import Fastify from 'fastify';
import { guardRoutes, requirePermission } from '../../src/fastify/index.js';
import { apiAccess, rbac } from '../helpers/fixtures.js';
import { allTricks, emptyIdPaths, harmlessPaths, semicolonTricks, tricky } from '../helpers/pathTricks.js';
import { rawGet } from '../helpers/rawGet.js';

declare module 'fastify' {
  interface FastifyRequest {
    user?: { id: number; roles: string[] } | null;
  }
}

/** A stand-in for real auth: the role comes from a header. */
function makeApp() {
  const app = Fastify();
  app.decorateRequest('user', null);
  app.addHook('onRequest', async (req) => {
    const role = req.headers['x-role'];
    req.user = typeof role === 'string' ? { id: 1, roles: [role] } : null;
  });
  return app;
}

test('requirePermission: 401, 403, and the handler when allowed', async () => {
  const app = makeApp();
  app.delete<{ Params: { authorId: string } }>(
    '/posts/:authorId',
    { preHandler: requirePermission(rbac, 'posts', 'delete', { getContext: (req) => ({ userId: 1, authorId: Number(req.params.authorId) }) }) },
    async () => ({ ok: true }),
  );

  assert.equal((await app.inject({ method: 'DELETE', url: '/posts/1' })).statusCode, 401);
  const forbidden = await app.inject({ method: 'DELETE', url: '/posts/1', headers: { 'x-role': 'viewer' } });
  assert.equal(forbidden.statusCode, 403);
  assert.deepEqual(forbidden.json(), { error: 'Forbidden', resource: 'posts', action: 'delete' });
  // the editor may delete only their own post
  assert.equal((await app.inject({ method: 'DELETE', url: '/posts/2', headers: { 'x-role': 'editor' } })).statusCode, 403);
  const ok = await app.inject({ method: 'DELETE', url: '/posts/1', headers: { 'x-role': 'editor' } });
  assert.equal(ok.statusCode, 200);
  assert.deepEqual(ok.json(), { ok: true });
});

test('guardRoutes: checks the real path and method of every request', async () => {
  const app = makeApp();
  app.addHook('preHandler', guardRoutes(apiAccess, { skipMethods: ['options'] }));
  app.get('/api/posts/:id', async () => 'post');
  app.put('/api/posts/:id', async () => 'saved');
  app.options('/api/posts/:id', async () => 'preflight');

  const as = (role: string | undefined, method: 'GET' | 'PUT' | 'OPTIONS', url: string) =>
    app.inject({ method, url, headers: role ? { 'x-role': role } : {} });

  assert.equal((await as(undefined, 'GET', '/api/posts/1')).statusCode, 401);
  assert.equal((await as('viewer', 'GET', '/api/posts/1?tab=x')).statusCode, 200);
  assert.equal((await as('viewer', 'PUT', '/api/posts/1')).statusCode, 403);
  assert.equal((await as('editor', 'PUT', '/api/posts/1')).statusCode, 200);
  assert.equal((await as(undefined, 'OPTIONS', '/api/posts/1')).statusCode, 200);
});

test('guardRoutes: a path trick does not get past the guard', async () => {
  const app = makeApp();
  app.addHook('preHandler', guardRoutes(apiAccess));
  app.get('/*', async () => 'anything');
  const res = await app.inject({ method: 'GET', url: '/api/posts/%2e%2e/%2e%2e/admin', headers: { 'x-role': 'viewer' } });
  assert.equal(res.statusCode, 403);
});

test('guardRoutes: what the router sends to the admin section stays closed', async (t) => {
  const app = makeApp();
  app.addHook('preHandler', guardRoutes(tricky));
  app.get('/api/posts/:id', async () => 'post');
  app.get('/api/admin/users/:id', async () => 'admin');
  app.get('/api/admin/*', async () => 'admin');
  app.get('/files/*', async () => 'file');

  // a real socket: inject() resolves ".." before the app sees it
  await app.listen({ port: 0, host: '127.0.0.1' });
  t.after(() => app.close());
  const { port } = app.server.address() as AddressInfo;

  for (const role of ['user', 'almostAll']) {
    for (const path of ['/api/admin/users/42', ...allTricks, 'http://host/api/admin/users/42']) {
      assert.equal((await rawGet(port, path, role)).status, 403, `${role} ${path}`);
    }
  }
  assert.deepEqual(await rawGet(port, '/api/posts/1', 'user'), { status: 200, body: 'post' });
  for (const path of harmlessPaths) {
    assert.deepEqual(await rawGet(port, path, 'user'), { status: 200, body: 'file' }, path);
  }
});

test('guardRoutes: an empty :id is refused, an empty wildcard is fine', async () => {
  const app = makeApp();
  app.addHook('preHandler', guardRoutes(tricky));
  app.get('/api/posts/:id', async () => 'post');
  app.get('/api/users/:id/settings', async () => 'settings');
  app.get('/files/*', async () => 'file');
  const get = async (url: string) => (await app.inject({ url, headers: { 'x-role': 'almostAll' } })).statusCode;

  for (const path of emptyIdPaths) assert.equal(await get(path), 403, path);
  assert.equal(await get('/api/users/7/settings'), 200);
  assert.equal(await get('/files/'), 200);
});

test('guardRoutes: a ";" can not hide a denied route, whatever useSemicolonDelimiter is', async () => {
  for (const useSemicolonDelimiter of [true, false]) {
    const app = Fastify({ useSemicolonDelimiter });
    app.decorateRequest('user', null);
    app.addHook('onRequest', async (req) => void (req.user = { id: 1, roles: ['almostAll'] }));
    app.addHook('preHandler', guardRoutes(tricky));
    app.get('/api/posts/*', async () => 'post');

    for (const url of ['/api/posts/top', ...semicolonTricks]) {
      assert.equal((await app.inject({ url })).statusCode, 403, `${useSemicolonDelimiter} ${url}`);
    }
    assert.equal((await app.inject({ url: '/api/posts/1;v=2' })).statusCode, 200);
    assert.equal((await app.inject({ url: '/api/posts/1?sort=a;b' })).statusCode, 200);
  }
});
