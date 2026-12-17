import '@testing-library/jest-dom/vitest';
import 'fake-indexeddb/auto';

if (typeof globalThis.PointerEvent === 'undefined' && typeof globalThis.MouseEvent !== 'undefined') {
  globalThis.PointerEvent = globalThis.MouseEvent as unknown as typeof PointerEvent;
}
