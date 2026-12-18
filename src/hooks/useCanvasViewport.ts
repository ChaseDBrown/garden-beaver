import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Point } from '../types/domain';
import type { SiteBounds } from '../engine/geometry';
import {
  clientToWorld,
  computeFitViewBox,
  computeZoomAtCursor,
  panViewBox,
  type ViewBox,
  type ViewportRect,
} from '../engine/viewport';

export interface CanvasViewportController {
  containerRef: React.RefObject<HTMLDivElement | null>;
  containerSize: { width: number; height: number };
  viewBox: ViewBox;
  zoom: number;
  fitToView: () => void;
  zoomByFactor: (factor: number, clientPoint?: Point) => void;
  panByPixels: (deltaX: number, deltaY: number) => void;
  clientToWorldPoint: (clientX: number, clientY: number) => Point;
  refreshRect: () => void;
}

export function useCanvasViewport(
  bounds: SiteBounds,
  leftInsetPx = 0,
): CanvasViewportController {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerSize, setContainerSize] = useState<{ width: number; height: number }>({
    width: 1200,
    height: 820,
  });

  const baseViewBox = useMemo(
    () =>
      computeFitViewBox(
        bounds,
        containerSize.width,
        containerSize.height,
        undefined,
        leftInsetPx,
      ),
    [bounds, containerSize.width, containerSize.height, leftInsetPx],
  );

  const [zoom, setZoom] = useState<number>(1);
  const [viewBox, setViewBox] = useState<ViewBox>(baseViewBox);
  const hasInteractedRef = useRef(false);
  const rectRef = useRef<ViewportRect | null>(null);

  const refreshRect = useCallback(() => {
    const el = containerRef.current;
    if (!el) {
      rectRef.current = null;
      return;
    }
    const rect = el.getBoundingClientRect();
    rectRef.current = rect.width > 0 && rect.height > 0 ? rect : null;
  }, []);

  // Measure workspace container and keep initial un-panned view centered on resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        rectRef.current = rect;
        setContainerSize((prev) =>
          prev.width === rect.width && prev.height === rect.height
            ? prev
            : { width: rect.width, height: rect.height },
        );
      } else {
        rectRef.current = null;
      }
    };

    const invalidateRect = () => {
      rectRef.current = null;
    };

    updateSize();
    window.addEventListener('scroll', invalidateRect, { capture: true, passive: true });
    window.addEventListener('resize', updateSize);
    if (typeof ResizeObserver === 'undefined') {
      return () => {
        window.removeEventListener('scroll', invalidateRect, { capture: true });
        window.removeEventListener('resize', updateSize);
      };
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', invalidateRect, { capture: true });
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  useEffect(() => {
    if (!hasInteractedRef.current) {
      setViewBox(baseViewBox);
      setZoom(1);
    }
  }, [baseViewBox]);

  const getRect = useCallback((): ViewportRect => {
    const cached = rectRef.current;
    if (cached && cached.width > 0 && cached.height > 0) {
      return cached;
    }
    const el = containerRef.current;
    if (!el) return { left: 0, top: 0, width: containerSize.width, height: containerSize.height };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { left: 0, top: 0, width: containerSize.width, height: containerSize.height };
    }
    rectRef.current = rect;
    return rect;
  }, [containerSize.height, containerSize.width]);

  const fitToView = useCallback(() => {
    hasInteractedRef.current = false;
    setZoom(1);
    setViewBox(baseViewBox);
  }, [baseViewBox]);

  const zoomByFactor = useCallback(
    (factor: number, clientPoint?: Point) => {
      hasInteractedRef.current = true;
      const rect = getRect();
      const fracX = clientPoint
        ? Math.max(0, Math.min(1, (clientPoint.x - rect.left) / rect.width))
        : 0.5;
      const fracY = clientPoint
        ? Math.max(0, Math.min(1, (clientPoint.y - rect.top) / rect.height))
        : 0.5;

      setViewBox((prev) => {
        const currentZoom = baseViewBox.width / prev.width;
        const result = computeZoomAtCursor(
          prev,
          baseViewBox.width,
          baseViewBox.height,
          currentZoom * factor,
          fracX,
          fracY,
        );
        setZoom(result.zoom);
        return result.viewBox;
      });
    },
    [baseViewBox.height, baseViewBox.width, getRect],
  );

  const panByPixels = useCallback(
    (deltaX: number, deltaY: number) => {
      hasInteractedRef.current = true;
      const rect = getRect();
      setViewBox((prev) => panViewBox(prev, deltaX, deltaY, rect.width, rect.height));
    },
    [getRect],
  );

  const clientToWorldPoint = useCallback(
    (clientX: number, clientY: number): Point => {
      return clientToWorld(clientX, clientY, getRect(), viewBox);
    },
    [getRect, viewBox],
  );

  return useMemo(
    () => ({
      containerRef,
      containerSize,
      viewBox,
      zoom,
      fitToView,
      zoomByFactor,
      panByPixels,
      clientToWorldPoint,
      refreshRect,
    }),
    [
      containerSize,
      viewBox,
      zoom,
      fitToView,
      zoomByFactor,
      panByPixels,
      clientToWorldPoint,
      refreshRect,
    ],
  );
}
