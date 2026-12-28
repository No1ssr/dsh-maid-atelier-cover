// A tiny DOM good enough for the client half's takeover logic: attribute and
// childList observers, attribute queries by name, and image `src` resolution.
// Keeping it here means the tests need no browser and no extra dependency.

const BASE = 'http://localhost/';

/** Observers by target, so a mutation on a node notifies exactly those watching it. */
const registry = new Set();

class MutationObserver {
  constructor(callback) {
    this.callback = callback;
    this.target = undefined;
    this.options = undefined;
  }

  observe(target, options) {
    this.target = target;
    this.options = options ?? {};
    registry.add(this);
  }

  disconnect() {
    registry.delete(this);
  }

  takeRecords() {
    return [];
  }
}

/** Deliver one mutation record to every observer watching this node. */
function notify(target, record) {
  for (const observer of [...registry]) {
    if (observer.target !== target) continue;
    if (record.type === 'attributes') {
      const filter = observer.options.attributeFilter;
      if (Array.isArray(filter) && !filter.includes(record.attributeName)) continue;
      if (observer.options.attributes !== true) continue;
    }
    if (record.type === 'childList' && observer.options.childList !== true) continue;
    observer.callback([record], observer);
  }
}

class Style {
  constructor() {
    this.properties = new Map();
  }

  setProperty(name, value) {
    this.properties.set(name, value);
  }

  removeProperty(name) {
    this.properties.delete(name);
  }

  getPropertyValue(name) {
    return this.properties.get(name) ?? '';
  }
}

class Node {
  constructor(ownerDocument, tagName) {
    this.ownerDocument = ownerDocument;
    this.tagName = tagName.toUpperCase();
    this.children = [];
    this.parentElement = null;
    this.attributes = new Map();
    this.dataset = {};
    this.style = new Style();
    this.listeners = new Map();
    this.textContent = '';
  }

  get isConnected() {
    let node = this;
    while (node.parentElement !== null) node = node.parentElement;
    return node === this.ownerDocument || node === this.ownerDocument.documentElement;
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      this.dataset[key] = String(value);
    }
    notify(this, { type: 'attributes', target: this, attributeName: name });
  }

  getAttribute(name) {
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  hasAttribute(name) {
    return this.attributes.has(name);
  }

  removeAttribute(name) {
    this.attributes.delete(name);
    if (name.startsWith('data-')) {
      const key = name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      delete this.dataset[key];
    }
    notify(this, { type: 'attributes', target: this, attributeName: name });
  }

  append(...nodes) {
    for (const child of nodes) {
      if (child.parentElement !== null) child.remove();
      child.parentElement = this;
      this.children.push(child);
    }
    notify(this, { type: 'childList', target: this, addedNodes: nodes, removedNodes: [] });
  }

  remove() {
    if (this.parentElement === null) return;
    const parent = this.parentElement;
    parent.children = parent.children.filter((child) => child !== this);
    this.parentElement = null;
    notify(parent, { type: 'childList', target: parent, addedNodes: [], removedNodes: [this] });
  }

  addEventListener(type, listener) {
    const bucket = this.listeners.get(type) ?? [];
    bucket.push(listener);
    this.listeners.set(type, bucket);
  }

  removeEventListener(type, listener) {
    const bucket = this.listeners.get(type) ?? [];
    this.listeners.set(type, bucket.filter((candidate) => candidate !== listener));
  }

  dispatch(type) {
    const bucket = [...(this.listeners.get(type) ?? [])];
    this.listeners.set(type, bucket.filter((candidate) => !candidate.once));
    for (const listener of bucket) listener({ type, target: this });
  }

  /** Selector matching for the simple forms the client half uses: tag, attribute, or both. */
  matches(selector) {
    const match = /^([a-zA-Z][a-zA-Z0-9-]*)?(?:\[([a-zA-Z-]+)(?:="([^"]*)")?\])?$/.exec(selector.trim());
    if (match === null || (match[1] === undefined && match[2] === undefined)) {
      throw new Error('unsupported selector: ' + selector);
    }
    const [, tag, name, value] = match;
    if (tag !== undefined && this.tagName !== tag.toUpperCase()) return false;
    if (name === undefined) return true;
    if (!this.hasAttribute(name)) return false;
    return value === undefined || this.getAttribute(name) === value;
  }

  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

/** An image: `src` resolves like the browser's, `getAttribute` stays raw. */
class HTMLImageElement extends Node {
  constructor(ownerDocument) {
    super(ownerDocument, 'img');
    this.resolved = '';
  }

  set src(value) {
    this.resolved = value === '' ? '' : new URL(value, BASE).href;
    this.attributes.set('src', value);
  }

  get src() {
    return this.resolved;
  }
}

class Document {
  constructor() {
    this.documentElement = new Node(this, 'html');
    this.head = new Node(this, 'head');
    this.body = new Node(this, 'body');
    this.documentElement.append(this.head);
    this.documentElement.append(this.body);
  }

  createElement(tagName) {
    if (tagName === 'img') return new HTMLImageElement(this);
    return new Node(this, tagName);
  }

  querySelectorAll(selector) {
    return this.documentElement.querySelectorAll(selector);
  }

  querySelector(selector) {
    return this.documentElement.querySelector(selector);
  }
}

/** Install the globals the client bundle expects and return the document. */
export function installDom() {
  const document = new Document();
  globalThis.document = document;
  globalThis.MutationObserver = MutationObserver;
  globalThis.HTMLImageElement = HTMLImageElement;
  globalThis.Node = Node;
  return document;
}

/** Remove the globals once a test finishes. */
export function uninstallDom() {
  registry.clear();
  delete globalThis.document;
  delete globalThis.MutationObserver;
  delete globalThis.HTMLImageElement;
  delete globalThis.Node;
}

export { MutationObserver, Node, HTMLImageElement };

/** Build the img the skin would have mounted inside its stage. */
export function addPortrait(document, slot, original) {
  const image = document.createElement('img');
  image.setAttribute('data-maid-character', slot);
  image.setAttribute('src', original);
  image.src = original;
  return image;
}

/** Build the stage element the skin owns. */
export function addStage(document) {
  const stage = new Node(document, 'div');
  stage.setAttribute('data-skin-chrome', 'character-stage');
  document.body.append(stage);
  return stage;
}
