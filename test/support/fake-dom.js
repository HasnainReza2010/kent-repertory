// @ts-check
/**
 * Minimal DOM shim for node:test interaction tests. It implements only the
 * DOM APIs used by public/js (no HTML parser, no layout, no network).
 */

export class FakeNode {
  /** @param {string} tag @param {string | null} [namespace] */
  constructor(tag, namespace = null) {
    this.tagName = String(tag).toUpperCase();
    this.nodeName = this.tagName;
    this.namespaceURI = namespace;
    this.children = [];
    this.parentNode = null;
    this.attributes = new Map();
    this.dataset = {};
    this.id = '';
    this.listeners = new Map();
    this.disabled = false;
    this.hidden = false;
    this.selected = false;
    this.checked = false;
    this.required = false;
    this.value = '';
    this.tabIndex = 0;
    this.isFragment = false;

    // Real SVGElement.className is a readonly SVGAnimatedString. In strict mode
    // (ES modules) assigning to it throws, so the fake must do the same.
    if (namespace) {
      Object.defineProperty(this, 'className', {
        get() {
          const value = this.getAttribute('class') ?? '';
          return { baseVal: value, animVal: value };
        },
        set() {
          throw new TypeError('Cannot set property className of #<SVGElement> which has only a getter');
        },
        configurable: true,
      });
    } else {
      Object.defineProperty(this, 'className', {
        get() {
          return this.getAttribute('class') ?? '';
        },
        set(value) {
          this.setAttribute('class', String(value));
        },
        configurable: true,
      });
    }
  }

  get firstChild() {
    return this.children[0] ?? null;
  }

  get childNodes() {
    return this.children;
  }

  get textContent() {
    return this.children.map((child) => child.textContent).join('');
  }

  set textContent(value) {
    this.children = [];
    const text = String(value ?? '');
    if (text) this.appendChild(new FakeText(text));
  }

  /** @param {FakeNode} child */
  appendChild(child) {
    if (child.isFragment) {
      for (const grandchild of [...child.children]) this.appendChild(grandchild);
      child.children = [];
      return child;
    }
    if (child.parentNode) child.remove();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  /**
   * @param {FakeNode} newNode
   * @param {FakeNode | null} referenceNode
   */
  insertBefore(newNode, referenceNode) {
    if (!referenceNode) return this.appendChild(newNode);
    if (newNode.parentNode) newNode.remove();
    const index = this.children.indexOf(referenceNode);
    if (index < 0) return this.appendChild(newNode);
    newNode.parentNode = this;
    this.children.splice(index, 0, newNode);
    return newNode;
  }

  /** @param {...any} items */
  append(...items) {
    for (const item of items.flat(Infinity)) {
      if (item === null || item === undefined || item === false || item === true) continue;
      if (typeof item === 'string' || typeof item === 'number') {
        this.appendChild(new FakeText(String(item)));
      } else {
        this.appendChild(item);
      }
    }
  }

  /** @param {...any} items */
  replaceChildren(...items) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.append(...items);
  }

  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
  }

  /** @param {string} name @param {unknown} value */
  setAttribute(name, value) {
    this.attributes.set(name, String(value));
    if (name === 'id') this.id = String(value);
  }

  /** @param {string} name */
  getAttribute(name) {
    if (name === 'id') return this.id || null;
    return this.attributes.has(name) ? this.attributes.get(name) : null;
  }

  /** @param {string} name */
  hasAttribute(name) {
    return this.getAttribute(name) !== null;
  }

  /** @param {string} name */
  removeAttribute(name) {
    this.attributes.delete(name);
  }

  /** @param {string} type @param {Function} fn */
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  /** @param {string} type @param {Function} fn */
  removeEventListener(type, fn) {
    const list = this.listeners.get(type) ?? [];
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  }

  /** @param {string} type @param {Record<string, any>} [init] */
  dispatch(type, init = {}) {
    const event = {
      type,
      target: this,
      currentTarget: this,
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true;
      },
      stopPropagation() {},
      ...init,
    };
    for (const fn of [...(this.listeners.get(type) ?? [])]) fn(event);
    return event;
  }

  focus() {
    if (globalThis.document) globalThis.document.activeElement = this;
  }

  /** @param {string} selector */
  matches(selector) {
    selector = selector.trim();
    if (selector === '*') return true;
    if (selector.startsWith('.')) {
      return (this.getAttribute('class') ?? '').split(/\s+/).includes(selector.slice(1));
    }
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    const attr = /^\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(selector);
    if (attr) {
      const value = this.getAttribute(attr[1]);
      return attr[2] === undefined ? value !== null : value === attr[2];
    }
    const tagAttr = /^([a-zA-Z0-9-]+)\[([^=\]]+)(?:="([^"]*)")?\]$/.exec(selector);
    if (tagAttr) {
      if (this.tagName !== tagAttr[1].toUpperCase()) return false;
      const value = this.getAttribute(tagAttr[2]);
      return tagAttr[3] === undefined ? value !== null : value === tagAttr[3];
    }
    return this.tagName === selector.toUpperCase();
  }

  /** @param {string} selector */
  querySelectorAll(selector) {
    const selectors = selector.split(',').map((part) => part.trim());
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (!(child instanceof FakeText) && selectors.some((sel) => child.matches(sel))) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }

  /** @param {string} selector */
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}

class FakeText extends FakeNode {
  /** @param {string} data */
  constructor(data) {
    super('#text');
    this.data = String(data);
    this.nodeType = 3;
  }

  get textContent() {
    return this.data;
  }

  set textContent(value) {
    this.data = String(value ?? '');
  }
}

class FakeFragment extends FakeNode {
  constructor() {
    super('#fragment');
    this.isFragment = true;
  }
}

/** Install document/Node globals for a test and return the fake document. */
export function installFakeDom() {
  /** @type {FakeNode[]} */
  const created = [];
  const documentElement = new FakeNode('html');
  const body = new FakeNode('body');
  documentElement.appendChild(body);
  const document = {
    activeElement: /** @type {FakeNode | null} */ (null),
    documentElement,
    body,
    /** @param {string} tag */
    createElement(tag) {
      const node = new FakeNode(tag);
      created.push(node);
      return node;
    },
    /** @param {string} ns @param {string} tag */
    createElementNS(ns, tag) {
      const node = new FakeNode(tag, ns);
      created.push(node);
      return node;
    },
    /** @param {string} text */
    createTextNode(text) {
      return new FakeText(text);
    },
    createDocumentFragment() {
      return new FakeFragment();
    },
    /** @param {string} id */
    getElementById(id) {
      return [...created].reverse().find((node) => node.id === id) ?? null;
    },
    /** @param {string} selector */
    querySelector(selector) {
      return created.find((node) => node.matches(selector)) ?? null;
    },
    /** @param {string} selector */
    querySelectorAll(selector) {
      return created.filter((node) => node.matches(selector));
    },
  };
  globalThis.Node = FakeNode;
  globalThis.document = document;
  return document;
}
