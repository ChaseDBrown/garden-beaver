import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';

if (typeof globalThis.PointerEvent === 'undefined' && typeof globalThis.MouseEvent !== 'undefined') {
  globalThis.PointerEvent = globalThis.MouseEvent as unknown as typeof PointerEvent;
}

if (typeof globalThis.localStorage?.getItem !== 'function') {
  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
}

// jsdom does not implement navigation; blob download anchors would log "Not implemented: navigation".
const originalAnchorClick = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
  if (this.href.startsWith('blob:')) return;
  originalAnchorClick.call(this);
};

// Guard against accidental live network requests in Vitest; tests that need fetch should mock it.
const blockedTestFetch: typeof fetch = async (input) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  throw new Error(`Unmocked network fetch in Vitest: ${url}`);
};
globalThis.fetch = blockedTestFetch;

afterEach(() => {
  globalThis.localStorage?.clear?.();
  globalThis.fetch = blockedTestFetch;
});
