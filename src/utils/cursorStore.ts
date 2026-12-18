import type { Point } from '../types/domain';

export interface CursorStore {
  getSnapshot: () => Point | null;
  subscribe: (listener: () => void) => () => void;
  set: (pt: Point | null) => void;
}

export function createCursorStore(): CursorStore {
  let current: Point | null = null;
  const listeners = new Set<() => void>();

  return {
    getSnapshot: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    set: (pt) => {
      if (pt === null && current === null) return;
      if (pt !== null && current !== null && pt.x === current.x && pt.y === current.y) return;
      current = pt;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}
