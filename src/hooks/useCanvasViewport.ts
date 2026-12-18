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
  viewBox: ViewBox;
  zoom: number;
  fitToView: () => void;
  zoomByFactor: (factor: number, clientPoint?: Point) => void;
  panByPixels: (deltaX: number, deltaY: number) => void;
  clientToWorldPoint: (clientX: number, clientY: number) => Point;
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

  // Measure workspace container and keep initial un-panned view centered on resize
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setContainerSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!hasInteractedRef.current) {
      setViewBox(baseViewBox);
      setZoom(1);
    }
  }, [baseViewBox]);

  const getRect = useCallback((): ViewportRect => {
    const el = containerRef.current;
    if (!el) return { left: 0, top: 0, width: containerSize.width, height: containerSize.height };
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return { left: 0, top: 0, width: containerSize.width, height: containerSize.height };
    }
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

  return {
    containerRef,
    viewBox,
    zoom,
    fitToView,
    zoomByFactor,
    panByPixels,
    clientToWorldPoint,
  };
}
