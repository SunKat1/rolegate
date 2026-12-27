// The guard and the real Express router have to agree on where a request goes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { guardRoutes } from '../../src/express/index.js';
import { allTricks, harmlessPaths, tricky } from '../helpers/pathTricks.js';
import { rawGet } from '../helpers/rawGet.js';

for (const mount of ['/', '/api']) {
  test(`guard mounted at "${mount}": the admin section stays closed`, async (t) => {
    const app = express();
    app.use(mount, guardRoutes(tricky, { getRoles: (req: express.Request) => req.get('x-role') }));
    app.get('/api/posts/:id', (_req, res) => void res.send('post'));
    app.get('/api/admin/users/:id', (_req, res) => void res.send('admin'));
    app.get('/api/admin/*rest', (_req, res) => void res.send('admin'));
    app.get('/files/*rest', (_req, res) => void res.send('file'));

    const server = app.listen(0, '127.0.0.1');
    t.after(() => server.close());
    await new Promise((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;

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
}
