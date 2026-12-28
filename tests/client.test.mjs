// Client-half tests: the takeover starts only inside the skin scope, writes the
// right attributes and `src` values, and retracts every write on the way out.
import assert from 'node:assert/strict';
import test from 'node:test';
import { installDom, uninstallDom, addPortrait, addStage } from './dom-shim.mjs';

/** Load the bundle's factory with the module table the page would provide. */
async function loadBundle() {
  let registered;
  globalThis.window = {
    __ModuleLoader__: {
      load(entry) {
        registered = entry;
      },
    },
  };
  const React = {
    Fragment: 'fragment',
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    useState: (initial) => [initial, () => {}],
    useRef: (initial) => ({ current: initial }),
    useEffect: () => {},
  };
  await import('../lib/client.js?test=' + Math.random());
  assert.equal(registered.id, 'dsh-maid-atelier-cover');
  return registered.factory((name) => {
    if (name === 'react') return React;
    throw new Error('unexpected module ' + name);
  });
}

/** Minimal context: records effects and lets the test drive them. */
function makeContext(configForms) {
  const effects = [];
  const injections = [];
  const slots = [];
  const ctx = {
    effect(factory, label) {
      const disposer = factory();
      effects.push({ label, disposer });
      return () => disposer?.();
    },
    inject(deps, callback) {
      injections.push(deps);
      callback({
        get: (name) => (name === 'configForms' ? configForms : undefined),
        effect: (factory, label) => ctx.effect(factory, label),
      });
    },
    slots: {
      inject(slot, callback) {
        slots.push(slot);
        callback();
      },
      register: (options) => options,
    },
    locale: {
      register: () => () => {},
      bind: () => (key) => key,
    },
  };
  return { ctx, effects, injections, slots };
}

/** A config form stub whose value the test can replace. */
function formStub(initial, status = 'ready') {
  const listeners = new Set();
  const state = { status, value: initial, base: undefined, user: undefined, revision: 1, writable: true };
  return {
    getSnapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    mutate: async () => true,
    push(value) {
      state.value = value;
      for (const listener of listeners) listener();
    },
    setStatus(next) {
      state.status = next;
      for (const listener of listeners) listener();
    },
  };
}

/** Let queued microtasks and observer callbacks settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('does nothing until the skin scope attribute appears', async () => {
  const document = installDom();
  try {
    const bundle = await loadBundle();
    const form = formStub({ showBackground: false, backgroundPath: 'C:\\bg.png', showMaids: true, leftPath: '', rightPath: '', visionPath: '' });
    const { ctx, effects } = makeContext({ get: () => form });
    bundle.apply(ctx);
    await settle();

    const html = document.documentElement;
    assert.equal(html.hasAttribute('data-maid-cover-bg'), false, 'writes nothing outside the skin');
    assert.equal(html.hasAttribute('data-maid-cover-maids'), false);

    document.body.setAttribute('data-dsh-maid-atelier', '');
    addStage(document);
    await settle();
    assert.equal(html.getAttribute('data-maid-cover-bg'), 'off', 'takes over once the skin mounts');

    for (const { disposer } of effects) disposer?.();
    assert.equal(html.hasAttribute('data-maid-cover-bg'), false, 'retracts on unload');
  } finally {
    uninstallDom();
  }
});

test('rewrites the backdrop and both portraits, then restores them', async () => {
  const document = installDom();
  try {
    document.body.setAttribute('data-dsh-maid-atelier', '');
    const stage = addStage(document);
    const left = addPortrait(document, 'left', 'skin-assets/left.webp');
    const right = addPortrait(document, 'right', 'skin-assets/right.webp');
    stage.append(left, right);

    const bundle = await loadBundle();
    const form = formStub({
      showBackground: true,
      backgroundPath: 'C:\\pics\\backdrop.jpg',
      showMaids: true,
      leftPath: 'D:\\pics\\left.png',
      rightPath: '',
      visionPath: '',
    });
    const { ctx, effects } = makeContext({ get: () => form });
    bundle.apply(ctx);
    await settle();

    const html = document.documentElement;
    assert.equal(html.getAttribute('data-maid-cover-bg'), 'on');
    assert.equal(html.style.getPropertyValue('--maid-cover-backdrop'), 'url("maid-cover/bg.jpg")');
    assert.equal(left.getAttribute('src'), 'maid-cover/left.png');
    assert.equal(right.getAttribute('src'), 'skin-assets/right.webp', 'an empty path leaves the skin image');

    for (const { disposer } of effects) disposer?.();
    assert.equal(left.getAttribute('src'), 'skin-assets/left.webp', 'restores the original src');
    assert.equal(right.getAttribute('src'), 'skin-assets/right.webp');
    assert.equal(html.style.getPropertyValue('--maid-cover-backdrop'), '');
  } finally {
    uninstallDom();
  }
});

test('turning the maids off hides all three slots and leaves the backdrop alone', async () => {
  const document = installDom();
  try {
    document.body.setAttribute('data-dsh-maid-atelier', '');
    const stage = addStage(document);
    stage.append(
      addPortrait(document, 'left', 'a.webp'),
      addPortrait(document, 'right', 'b.webp'),
      addPortrait(document, 'vision', 'c.webp'),
    );

    const bundle = await loadBundle();
    const form = formStub({ showBackground: true, backgroundPath: 'C:\\bg.png', showMaids: false, leftPath: 'C:\\l.png', rightPath: 'C:\\r.png', visionPath: '' });
    const { ctx, effects } = makeContext({ get: () => form });
    bundle.apply(ctx);
    await settle();

    const html = document.documentElement;
    assert.equal(html.getAttribute('data-maid-cover-maids'), 'off');
    assert.equal(html.getAttribute('data-maid-cover-bg'), 'on');
    assert.equal(document.querySelector('[data-maid-character="right"]').getAttribute('src'), 'b.webp', 'hidden slots keep the skin image');

    for (const { disposer } of effects) disposer?.();
  } finally {
    uninstallDom();
  }
});

test('a live config change repaints without a reload', async () => {
  const document = installDom();
  try {
    document.body.setAttribute('data-dsh-maid-atelier', '');
    addStage(document);

    const bundle = await loadBundle();
    const form = formStub({ showBackground: true, backgroundPath: '', showMaids: true, leftPath: '', rightPath: '', visionPath: '' });
    const { ctx, effects } = makeContext({ get: () => form });
    bundle.apply(ctx);
    await settle();

    const html = document.documentElement;
    assert.equal(html.hasAttribute('data-maid-cover-bg'), false, 'no path means the skin keeps its own backdrop');

    form.push({ showBackground: false, backgroundPath: '', showMaids: false, leftPath: '', rightPath: '', visionPath: '' });
    await settle();
    assert.equal(html.getAttribute('data-maid-cover-bg'), 'off');
    assert.equal(html.getAttribute('data-maid-cover-maids'), 'off');

    form.push({ showBackground: true, backgroundPath: 'C:\\x.webp', showMaids: true, leftPath: '', rightPath: '', visionPath: '' });
    await settle();
    assert.equal(html.getAttribute('data-maid-cover-bg'), 'on');
    assert.equal(html.hasAttribute('data-maid-cover-maids'), false);

    for (const { disposer } of effects) disposer?.();
  } finally {
    uninstallDom();
  }
});

test('a portrait that fails to load reverts to the skin image', async () => {
  const document = installDom();
  try {
    document.body.setAttribute('data-dsh-maid-atelier', '');
    const stage = addStage(document);
    const left = addPortrait(document, 'left', 'skin-assets/left.webp');
    stage.append(left);

    const bundle = await loadBundle();
    const form = formStub({ showBackground: true, backgroundPath: '', showMaids: true, leftPath: 'C:\\missing.png', rightPath: '', visionPath: '' });
    const { ctx, effects } = makeContext({ get: () => form });
    bundle.apply(ctx);
    await settle();
    assert.equal(left.getAttribute('src'), 'maid-cover/left.png');

    left.dispatch('error');
    await settle();
    assert.equal(left.getAttribute('src'), 'skin-assets/left.webp', 'falls back on a broken file');

    for (const { disposer } of effects) disposer?.();
  } finally {
    uninstallDom();
  }
});

test('a re-rendered portrait is patched again by the stage observer', async () => {
  const document = installDom();
  try {
    document.body.setAttribute('data-dsh-maid-atelier', '');
    const stage = addStage(document);
    const first = addPortrait(document, 'left', 'skin-assets/left.webp');
    stage.append(first);

    const bundle = await loadBundle();
    const form = formStub({ showBackground: true, backgroundPath: '', showMaids: true, leftPath: 'C:\\l.png', rightPath: '', visionPath: '' });
    const { ctx, effects } = makeContext({ get: () => form });
    bundle.apply(ctx);
    await settle();
    assert.equal(first.getAttribute('src'), 'maid-cover/left.png');

    first.remove();
    const second = addPortrait(document, 'left', 'skin-assets/left.webp');
    stage.append(second);
    await settle();
    assert.equal(second.getAttribute('src'), 'maid-cover/left.png', 'new node is patched');

    // Repeating the same sync must not keep rewriting (no write loop).
    const snapshot = second.getAttribute('src');
    await settle();
    assert.equal(second.getAttribute('src'), snapshot);

    for (const { disposer } of effects) disposer?.();
  } finally {
    uninstallDom();
  }
});

test('an unavailable settings service leaves the skin untouched', async () => {
  const document = installDom();
  try {
    document.body.setAttribute('data-dsh-maid-atelier', '');
    const stage = addStage(document);
    const left = addPortrait(document, 'left', 'skin-assets/left.webp');
    stage.append(left);

    const bundle = await loadBundle();
    const form = formStub(undefined, 'unavailable');
    const { ctx, effects } = makeContext({ get: () => form });
    bundle.apply(ctx);
    await settle();

    const html = document.documentElement;
    assert.equal(html.hasAttribute('data-maid-cover-bg'), false);
    assert.equal(left.getAttribute('src'), 'skin-assets/left.webp');

    for (const { disposer } of effects) disposer?.();
  } finally {
    uninstallDom();
  }
});

test('registers the config page under the bundle-and-row key', async () => {
  const document = installDom();
  try {
    const bundle = await loadBundle();
    const form = formStub({});
    const { ctx, slots } = makeContext({ get: () => form });
    const registered = [];
    ctx.slots.register = (options) => {
      registered.push(options);
      return () => {};
    };
    bundle.apply(ctx);
    await settle();

    assert.deepEqual(slots.filter((slot) => slot === 'plugins.row.config'), ['plugins.row.config']);
    const page = registered.find((options) => options.name === 'plugins.row.config');
    assert.equal(page.key, 'dsh-maid-atelier-cover#maid-atelier-cover');
  } finally {
    uninstallDom();
  }
});
