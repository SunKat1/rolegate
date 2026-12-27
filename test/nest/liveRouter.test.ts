// The Nest guard inside real Nest apps, on both HTTP platforms.
import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { Controller, Get, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { FastifyAdapter } from '@nestjs/platform-fastify';
import { createNestGuard } from '../../src/nest/index.js';
import { allTricks, emptyIdPaths, harmlessPaths, semicolonTricks, tricky } from '../helpers/pathTricks.js';
import { rawGet } from '../helpers/rawGet.js';

class AppController {
  post() { return 'post'; }
  admin() { return 'admin'; }
  file() { return 'file'; }
  settings() { return 'settings'; }
}
class AppModule {}

// Nest needs TypeScript's legacy decorators and our tests compile to the
// standard ones, so they're applied by hand.
const route = (path: string, method: keyof AppController) =>
  Get(path)(AppController.prototype, method, Object.getOwnPropertyDescriptor(AppController.prototype, method)!);
route('api/posts/:id', 'post');
route('api/admin/users/:id', 'admin');
route('files/*', 'file');
route('api/users/:id/settings', 'settings');
Controller()(AppController);
Module({ controllers: [AppController] })(AppModule);

const platforms = {
  Express: () => new ExpressAdapter(),
  Fastify: () => new FastifyAdapter({ useSemicolonDelimiter: true }),
};

for (const [name, adapter] of Object.entries(platforms)) {
  test(`on ${name}: the admin section stays closed`, async (t) => {
    const { RolegateGuard } = createNestGuard({ access: tricky, getRoles: (req) => req.headers['x-role'] });
    const app = await NestFactory.create(AppModule, adapter(), { logger: false });
    app.useGlobalGuards(new RolegateGuard());
    await app.listen(0, '127.0.0.1');
    t.after(() => app.close());
    const { port } = app.getHttpServer().address() as AddressInfo;

    for (const role of ['user', 'almostAll']) {
      for (const path of ['/api/admin/users/42', ...allTricks, 'http://host/api/admin/users/42']) {
        const { status, body } = await rawGet(port, path, role);
        // Nest runs guards after routing, so a path without a route is a plain 404
        assert.ok(status === 403 || status === 404, `${role} ${path}: ${status} ${body}`);
      }
      assert.equal((await rawGet(port, '/api/admin/users/42%2F..%2F..%2F..%2Fposts%2F1', role)).status, 403);
    }
    for (const path of [...emptyIdPaths, ...semicolonTricks]) {
      assert.notEqual((await rawGet(port, path, 'almostAll')).status, 200, path);
    }
    assert.deepEqual(await rawGet(port, '/api/posts/1', 'user'), { status: 200, body: 'post' });
    assert.deepEqual(await rawGet(port, '/api/users/7/settings', 'almostAll'), { status: 200, body: 'settings' });
    for (const path of harmlessPaths) {
      assert.deepEqual(await rawGet(port, path, 'user'), { status: 200, body: 'file' }, path);
    }
  });
}
