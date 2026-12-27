// How request paths are read before any rule sees them, and the tricks
// people use to get around a check: "..", percent-encoding, odd casing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouteAccess, normalizePath } from '../../src/index.js';
import { allTricks, harmlessPaths, tricky } from '../helpers/pathTricks.js';

const pages = createRouteAccess({
  roles: {
    user: { allow: ['/public/*', '/files/:name'], deny: ['/public/secret'] },
  },
});

test('the query, hash, slashes and case are ignored', () => {
  assert.equal(normalizePath('/Posts/42/?tab=comments#top'), '/posts/42');
  assert.equal(normalizePath('//admin//users'), '/admin/users');
  assert.equal(normalizePath('posts/'), '/posts');
  assert.equal(normalizePath(''), '/');
});

test('"." and ".." are shown as they came, not resolved', () => {
  assert.equal(normalizePath('/public/./a/../b'), '/public/./a/../b');
  assert.equal(normalizePath('/a%2F..%2Fb'), '/a%2f..%2fb');
});

test('broken percent-encoding never makes normalizePath throw', () => {
  assert.equal(normalizePath('/a/%zz'), '/a/%zz');
});

test('".." can not walk out of an allowed section', () => {
  assert.equal(pages.can('user', '/public/../admin/secret.html'), false);
  assert.equal(pages.can('user', '/public/%2e%2e/admin/secret.html'), false);
  assert.equal(pages.can('user', '/public/%2E%2E%2Fadmin'), false);
  assert.equal(pages.can('user', '/public/..%5Cadmin'), false);
});

test('"." and ".." are denied even inside an allowed section', () => {
  // a static server resolves them, a router doesn't, and we can't tell who is next
  assert.equal(pages.can('user', '/public/a/../b'), false);
  assert.equal(pages.can('user', '/public/./a'), false);
  assert.equal(pages.can('user', '/public/%2e/a'), false);
});

test('a path that reads differently for the router is denied, whatever the role', () => {
  const everything = createRouteAccess({ roles: { all: { allow: ['*'] } } });
  for (const path of allTricks) {
    assert.equal(tricky.can('user', path), false, path);
    assert.equal(tricky.can('almostAll', path), false, path);
    assert.equal(everything.can('all', path), false, path);
  }
});

test('a full URL is not a path', () => {
  // "GET http://host/api/admin HTTP/1.1" is legal, and routers drop the host
  assert.equal(tricky.can('almostAll', 'http://host/api/admin/users'), false);
  assert.equal(tricky.can('almostAll', 'HTTPS://host/api/admin/users'), false);
  // a URL further down is just a segment
  assert.equal(tricky.can('user', '/files/http://host/x'), true);
});

test('ordinary paths with dots, spaces and encoded characters still pass', () => {
  for (const path of harmlessPaths) assert.equal(tricky.can('user', path), true, path);
});

test('encoding or casing can not dodge a deny', () => {
  assert.equal(pages.can('user', '/public/secret'), false);
  assert.equal(pages.can('user', '/public/%73ecret'), false);
  assert.equal(pages.can('user', '/public/SECRET'), false);
  assert.equal(pages.can('user', '/public/x/../secret'), false);
});

test('an encoded slash or a backslash is denied', () => {
  assert.equal(pages.can('user', '/files/report.pdf'), true);
  assert.equal(pages.can('user', '/files/a%2Fb'), false);
  assert.equal(pages.can('user', '/public/a%2Fb'), false);
  assert.equal(pages.can('user', '/public/a%5Cb'), false);
  assert.equal(pages.can('user', '/public/a\\b'), false);
});

test('a path with broken percent-encoding is always denied', () => {
  assert.equal(pages.can('user', '/public/%zz'), false);
  const everything = createRouteAccess({ roles: { all: { allow: ['*'] } } });
  assert.equal(everything.can('all', '/%E0%A4%A'), false);
});
