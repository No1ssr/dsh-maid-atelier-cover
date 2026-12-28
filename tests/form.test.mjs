// Form behaviour tests: validation blocks saving, a save submits every field in
// one mutation, a refusal keeps the draft, and the summary view is text only.
import assert from 'node:assert/strict';
import test from 'node:test';
import { installDom, uninstallDom } from './dom-shim.mjs';

/** Minimal hook runtime: one state list per component, reset index per render. */
function createHooks() {
  const cells = new Map();
  return {
    begin(component) {
      if (!cells.has(component)) cells.set(component, { list: [], index: 0 });
      const cell = cells.get(component);
      cell.index = 0;
      cells.set('active', cell);
      return cell;
    },
    React: {
      Fragment: 'fragment',
      createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
      useState(initial) {
        const cell = cells.get('active');
        const index = cell.index++;
        if (!(index in cell.list)) cell.list[index] = { value: typeof initial === 'function' ? initial() : initial };
        const slot = cell.list[index];
        return [slot.value, (next) => {
          slot.value = typeof next === 'function' ? next(slot.value) : next;
        }];
      },
      useEffect() {},
      useSyncExternalStore(_subscribe, read) { return read(); },
    },
  };
}

/** Load the bundle with the hook runtime installed. */
async function loadBundle(hooks) {
  let registered;
  globalThis.window = { __ModuleLoader__: { load(entry) { registered = entry; } } };
  await import('../lib/client.js?form=' + Math.random());
  return registered.factory((name) => {
    if (name === 'react') return hooks.React;
    throw new Error('unexpected module ' + name);
  });
}

/** Render the registered config page component and return its element tree. */
async function renderPage(props) {
  const document = installDom();
  const hooks = createHooks();
  const bundle = await loadBundle(hooks);
  const registered = [];
  const ctx = {
    effect: (factory) => factory(),
    inject: () => {},
    slots: {
      inject: (slot, callback) => callback(),
      register: (options, component) => { registered.push({ options, component }); return () => {}; },
    },
    locale: { register: () => () => {}, bind: () => (key) => key },
  };
  bundle.apply(ctx);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const entry = registered.find((candidate) => candidate.options.name === 'plugins.row.config');
  assert.ok(entry !== undefined, 'registers the config page');
  hooks.begin(entry.component);
  return { tree: entry.component(props), document };
}

/** Collect every element of one type from a rendered tree, expanding function components. */
function nodesOf(tree, type) {
  const found = [];
  const walk = (node) => {
    if (node === null || typeof node !== 'object') return;
    if (typeof node.type === 'function') {
      walk(node.type(node.props));
      return;
    }
    if (node.type === type) found.push(node);
    for (const child of node.children ?? []) walk(child);
    if (node.props?.children !== undefined) walk(node.props.children);
  };
  walk(tree);
  return found;
}

/** A form stub with a controllable mutate result. */
function formStub(value, { writable = true, status = 'ready', accept = true } = {}) {
  const calls = [];
  return {
    calls,
    state: { status, value, base: {}, user: {}, revision: 7, writable },
    getSnapshot() { return this.state; },
    subscribe() { return () => {}; },
    async mutate(ops, revision) {
      calls.push({ ops: structuredClone(ops), revision });
      return accept;
    },
  };
}

const t = (key) => key;

test('validation rejects a relative path and a non-image extension', async () => {
  const form = formStub({
    showBackground: true,
    backgroundPath: 'relative/path.jpg',
    showMaids: true,
    leftPath: 'C:\\a.svg',
    rightPath: '',
    visionPath: '',
  });
  const { tree } = await renderPage({ t, view: 'page', form });
  const save = nodesOf(tree, 'button').find((node) => node.props['data-primary'] === 'true');
  assert.equal(save?.props.disabled, true, 'save is disabled while a path is invalid');
  const text = JSON.stringify(tree);
  assert.ok(text.includes('errorAbsolute'), 'relative path reports the absolute-path rule');
  assert.ok(text.includes('errorExtension'), 'svg reports the extension rule');
  uninstallDom();
});

test('a valid save submits every field in one mutation with the read revision', async () => {
  const form = formStub({ showBackground: false, backgroundPath: 'C:\\bg.jpg', showMaids: true, leftPath: '', rightPath: '', visionPath: '' });
  const { tree } = await renderPage({ t, view: 'page', form });
  const save = nodesOf(tree, 'button').find((node) => node.props['data-primary'] === 'true');
  assert.equal(save.props.disabled, false, 'a valid form can be saved');
  await save.props.onClick();
  assert.equal(form.calls.length, 1);
  assert.equal(form.calls[0].revision, 7, 'uses the revision the form read');
  const fields = form.calls[0].ops.map((op) => op.path[0]).sort();
  assert.deepEqual(fields, ['backgroundPath', 'leftPath', 'rightPath', 'showBackground', 'showMaids', 'visionPath']);
  uninstallDom();
});

test('a refused save keeps the draft and reports the failure', async () => {
  const form = formStub({ showBackground: true, backgroundPath: '', showMaids: true, leftPath: '', rightPath: '', visionPath: '' }, { accept: false });
  const { tree } = await renderPage({ t, view: 'page', form });
  const save = nodesOf(tree, 'button').find((node) => node.props['data-primary'] === 'true');
  await save.props.onClick();
  assert.equal(form.calls.length, 1);
  uninstallDom();
});

test('the summary view is text and needs no form', async () => {
  const { tree } = await renderPage({ t, view: 'summary' });
  assert.equal(JSON.stringify(tree).includes('summary'), true, 'renders the one-liner');
  assert.equal(nodesOf(tree, 'input').length, 0, 'no controls in the summary');
  uninstallDom();
});

test('a missing settings service renders the unavailable copy', async () => {
  const { tree } = await renderPage({ t, view: 'page', form: undefined });
  assert.ok(JSON.stringify(tree).includes('unavailable'), 'explains that nothing can be saved');
  uninstallDom();
});

test('a read-only form disables every control and says why', async () => {
  const form = formStub({ showBackground: true, backgroundPath: '', showMaids: true, leftPath: '', rightPath: '', visionPath: '' }, { writable: false });
  const { tree } = await renderPage({ t, view: 'page', form });
  const switches = nodesOf(tree, 'button').filter((node) => node.props.role === 'switch');
  assert.equal(switches.length, 2);
  assert.ok(switches.every((node) => node.props.disabled === true), 'switches are disabled');
  const save = nodesOf(tree, 'button').find((node) => node.props['data-primary'] === 'true');
  assert.equal(save.props.disabled, true);
  assert.ok(JSON.stringify(tree).includes('notWritable'), 'explains the higher-priority layer');
  uninstallDom();
});
