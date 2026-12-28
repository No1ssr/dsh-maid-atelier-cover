// Route-level tests for the Host half. They exercise `apply()` against a stub
// context that records the registered route, so the real route table of a
// running Harness is not needed.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { apply, Config, ROUTE_PREFIX } from '../lib/index.js';

/** Minimal PNG header; the route only checks the extension, never the bytes. */
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');

/** Build the fake config references one apply() call receives. */
function fakeConfig(initial) {
  const values = { ...initial };
  const refs = {};
  for (const key of Object.keys(values)) refs[key] = { get: () => values[key] };
  return { values, refs };
}

/**
 * Mount apply() on a disposable HTTP server.
 * @returns the origin, the registered routes, and a disposer.
 */
async function mount(config) {
  const registered = [];
  const disposers = [];
  const ctx = {
    inject(deps, callback) {
      assert.deepEqual(deps, ['webServer']);
      callback({
        get: (name) => (name === 'webServer' ? { register: (route) => {
          registered.push(route);
          const dispose = () => {};
          disposers.push(dispose);
          return dispose;
        } } : undefined),
        effect: (factory) => {
          const disposer = factory();
          disposers.push(disposer);
          return disposer;
        },
      });
    },
  };
  apply(ctx, config.refs);
  assert.equal(registered.length, 1);
  const route = registered[0];
  assert.equal(route.kind, 'prefix');
  assert.equal(route.path, ROUTE_PREFIX);

  const server = createServer((req, res) => {
    route.handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    origin: `http://127.0.0.1:${port}`,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      for (const dispose of disposers) dispose();
    },
  };
}

/** Fixture directory with one image of each extension and one oversized file. */
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'maid-cover-'));
  const files = {};
  for (const extension of ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif', '.bmp']) {
    files[extension] = join(dir, `image${extension}`);
    writeFileSync(files[extension], PNG);
  }
  const directory = join(dir, 'folder.png');
  mkdirSync(directory);
  return { dir, files, directory, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('serves every declared slot with its own content type', async () => {
  const fx = fixture();
  const config = fakeConfig({
    showBackground: true,
    backgroundPath: fx.files['.png'],
    showMaids: true,
    leftPath: fx.files['.webp'],
    rightPath: fx.files['.jpg'],
    visionPath: fx.files['.gif'],
  });
  const server = await mount(config);
  try {
    const expected = [
      ['bg.png', 'image/png'],
      ['left.webp', 'image/webp'],
      ['right.jpg', 'image/jpeg'],
      ['vision.gif', 'image/gif'],
    ];
    for (const [name, type] of expected) {
      const res = await fetch(`${server.origin}${ROUTE_PREFIX}/${name}`);
      assert.equal(res.status, 200, name);
      assert.equal(res.headers.get('content-type'), type, name);
      assert.equal(res.headers.get('cache-control'), 'no-cache', name);
      assert.ok(res.headers.get('etag') !== null, name);
      assert.equal(Buffer.from(await res.arrayBuffer()).length, PNG.length, name);
    }
  } finally {
    await server.close();
    fx.cleanup();
  }
});

test('rejects unconfigured slots, unknown names, traversal, and svg', async () => {
  const fx = fixture();
  const config = fakeConfig({
    showBackground: true,
    backgroundPath: fx.files['.png'],
    showMaids: true,
    leftPath: '',
    rightPath: '',
    visionPath: '',
  });
  const server = await mount(config);
  try {
    for (const name of ['left.png', 'right.png', 'vision.png', 'middle.png', 'bg.svg', 'bg', '..%2Fbg.png', 'bg.png.jpg']) {
      const res = await fetch(`${server.origin}${ROUTE_PREFIX}/${name}`);
      assert.equal(res.status, 404, name);
      await res.arrayBuffer();
    }
  } finally {
    await server.close();
    fx.cleanup();
  }
});

test('answers 405 for a non-GET method', async () => {
  const fx = fixture();
  const config = fakeConfig({
    showBackground: true,
    backgroundPath: fx.files['.png'],
    showMaids: true,
    leftPath: '',
    rightPath: '',
    visionPath: '',
  });
  const server = await mount(config);
  try {
    const res = await fetch(`${server.origin}${ROUTE_PREFIX}/bg.png`, { method: 'POST' });
    assert.equal(res.status, 405);
    assert.equal(res.headers.get('allow'), 'GET, HEAD');
    await res.arrayBuffer();
  } finally {
    await server.close();
    fx.cleanup();
  }
});

test('answers 404 for a directory, a missing file, and a stat failure', async () => {
  const fx = fixture();
  const config = fakeConfig({
    showBackground: true,
    backgroundPath: fx.directory,
    showMaids: true,
    leftPath: join(fx.dir, 'does-not-exist.png'),
    rightPath: '',
    visionPath: '',
  });
  const server = await mount(config);
  try {
    for (const name of ['bg.png', 'left.png']) {
      const res = await fetch(`${server.origin}${ROUTE_PREFIX}/${name}`);
      assert.equal(res.status, 404, name);
      await res.arrayBuffer();
    }
  } finally {
    await server.close();
    fx.cleanup();
  }
});

test('answers 413 above the size limit', async () => {
  const fx = fixture();
  const big = join(fx.dir, 'big.png');
  writeFileSync(big, Buffer.alloc(32 * 1024 * 1024 + 1));
  const config = fakeConfig({
    showBackground: true,
    backgroundPath: big,
    showMaids: true,
    leftPath: '',
    rightPath: '',
    visionPath: '',
  });
  const server = await mount(config);
  try {
    const res = await fetch(`${server.origin}${ROUTE_PREFIX}/bg.png`);
    assert.equal(res.status, 413);
    await res.arrayBuffer();
  } finally {
    await server.close();
    fx.cleanup();
  }
});

test('revalidates through the ETag and supports HEAD', async () => {
  const fx = fixture();
  const config = fakeConfig({
    showBackground: true,
    backgroundPath: fx.files['.png'],
    showMaids: true,
    leftPath: '',
    rightPath: '',
    visionPath: '',
  });
  const server = await mount(config);
  try {
    const first = await fetch(`${server.origin}${ROUTE_PREFIX}/bg.png`);
    const etag = first.headers.get('etag');
    await first.arrayBuffer();

    const revalidated = await fetch(`${server.origin}${ROUTE_PREFIX}/bg.png`, { headers: { 'if-none-match': etag } });
    assert.equal(revalidated.status, 304);
    await revalidated.arrayBuffer();

    const head = await fetch(`${server.origin}${ROUTE_PREFIX}/bg.png`, { method: 'HEAD' });
    assert.equal(head.status, 200);
    assert.equal(head.headers.get('content-length'), String(PNG.length));
    assert.equal((await head.arrayBuffer()).byteLength, 0);
  } finally {
    await server.close();
    fx.cleanup();
  }
});

test('reads the live config reference on every request', async () => {
  const fx = fixture();
  const config = fakeConfig({
    showBackground: true,
    backgroundPath: fx.files['.png'],
    showMaids: true,
    leftPath: '',
    rightPath: '',
    visionPath: '',
  });
  const server = await mount(config);
  try {
    const before = await fetch(`${server.origin}${ROUTE_PREFIX}/left.webp`);
    assert.equal(before.status, 404);
    await before.arrayBuffer();

    config.values.leftPath = fx.files['.webp'];
    const after = await fetch(`${server.origin}${ROUTE_PREFIX}/left.webp`);
    assert.equal(after.status, 200);
    assert.equal(after.headers.get('content-type'), 'image/webp');
    await after.arrayBuffer();
  } finally {
    await server.close();
    fx.cleanup();
  }
});

test('declares every config field as a volatile string or boolean', () => {
  const walk = (schema) => {
    for (const child of Object.values(schema.dict ?? {})) {
      assert.equal(child.meta.volatile, true, 'field is not volatile');
      assert.ok(child.type === 'string' || child.type === 'boolean', 'unexpected field type ' + child.type);
      walk(child);
    }
  };
  walk(Config);
  const names = Object.keys(Config.dict ?? {}).sort();
  assert.deepEqual(names, ['backgroundPath', 'leftPath', 'rightPath', 'showBackground', 'showMaids', 'visionPath']);
});
