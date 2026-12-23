import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { polygonLabelAnchor, snapPoint } from '../engine/geometry';
import type {
  BedDraggingHandle,
  FixtureDraggingHandle,
} from '../components/canvas/handleStyles';
import type { CanvasViewportController } from './useCanvasViewport';
import type { ProjectDispatch } from '../state/projectModel';
import type {
  GardenBed,
  Point,
  SiteBase,
  SlopeZone,
} from '../types/domain';
import { normalizeDegrees } from '../utils/exif';

export type DragState =
  | { type: 'pan'; lastClientX: number; lastClientY: number }
  | { type: 'photo-pin'; photoId: string }
  | { type: 'photo-rotate'; photoId: string }
  | { type: 'plant-placement'; placementId: string }
  | { type: 'calibration-point'; which: 'p1' | 'p2' }
  | { type: 'lot-vertex'; index: number }
  | { type: 'obs-vertex'; obstacleId: string; index: number }
  | { type: 'slope-vertex'; zoneId: string; index: number }
  | { type: 'existing-feature'; featureId: string }
  | { type: 'obs-label'; obstacleId: string; startWorld: Point; startOffset: Point }
  | { type: 'feature-label'; featureId: string; startWorld: Point; startOffset: Point }
  | {
      type: 'bed-vertex';
      bedId: string;
      index: number;
      startClientX: number;
      startClientY: number;
      moved: boolean;
    }
  | {
      type: 'cutout-vertex';
      bedId: string;
      cutoutIndex: number;
      vertexIndex: number;
    };

export interface UseCanvasDragOptions {
  svgRef: React.RefObject<SVGSVGElement | null>;
  viewport: CanvasViewportController;
  site: SiteBase;
  snapToGrid: boolean;
  effectiveSnapStepFt: number;
  fineSnapStepFt: number;
  clampToLot: (pt: Point) => Point;
  selectedBed: GardenBed | null;
  selectedSlopeZone: SlopeZone | null;
  dispatch: ProjectDispatch;
  onDragStateChange?: (dragging: boolean) => void;
  onDragStarted?: () => void;
}

export function useCanvasDrag(options: UseCanvasDragOptions) {
  const {
    svgRef,
    viewport,
    selectedBed,
    selectedSlopeZone,
    onDragStateChange,
  } = options;

  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pendingDragClientRef = useRef<{ clientX: number; clientY: number } | null>(null);
  const dragRafIdRef = useRef<number | null>(null);
  const lastDragDispatchKeyRef = useRef<string | null>(null);
  const wasDraggingRef = useRef(false);

  const latestRef = useRef(options);
  latestRef.current = options;

  const isDragging = drag !== null;
  useEffect(() => {
    if (wasDraggingRef.current !== isDragging) {
      wasDraggingRef.current = isDragging;
      onDragStateChange?.(isDragging);
    }
  }, [isDragging, onDragStateChange]);

  const cancelPendingDragRaf = useCallback(() => {
    if (dragRafIdRef.current !== null) {
      window.cancelAnimationFrame(dragRafIdRef.current);
      dragRafIdRef.current = null;
    }
    pendingDragClientRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingDragRaf();
      if (wasDraggingRef.current) {
        wasDraggingRef.current = false;
        onDragStateChange?.(false);
      }
    };
  }, [cancelPendingDragRaf, onDragStateChange]);

  const flushPendingDrag = useCallback(() => {
    dragRafIdRef.current = null;
    const pending = pendingDragClientRef.current;
    pendingDragClientRef.current = null;
    const activeDrag = dragRef.current;
    if (!pending || !activeDrag) return;
    const { clientX, clientY } = pending;
    const cur = latestRef.current;

    if (activeDrag.type === 'pan') {
      const dx = clientX - activeDrag.lastClientX;
      const dy = clientY - activeDrag.lastClientY;
      activeDrag.lastClientX = clientX;
      activeDrag.lastClientY = clientY;
      if (dx !== 0 || dy !== 0) {
        cur.viewport.panByPixels(dx, dy);
      }
      return;
    }

    const rawWorld = cur.viewport.clientToWorldPoint(clientX, clientY);
    const snapped = snapPoint(rawWorld, cur.snapToGrid, cur.effectiveSnapStepFt);

    if (activeDrag.type === 'photo-pin') {
      const pt = cur.clampToLot(snapped);
      const key = `${pt.x},${pt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'UPDATE_SITE_PHOTO',
        photoId: activeDrag.photoId,
        patch: {
          position: pt,
          manualPosition: true,
          exifClamped: false,
        },
      });
    } else if (activeDrag.type === 'photo-rotate') {
      const photo = cur.site.sitePhotos.find((p) => p.id === activeDrag.photoId);
      if (photo) {
        const dx = rawWorld.x - photo.position.x;
        const dy = rawWorld.y - photo.position.y;
        if (Math.hypot(dx, dy) > 0.01) {
          const deg = Math.round(normalizeDegrees((Math.atan2(dx, -dy) * 180) / Math.PI)) % 360;
          const key = `${deg}`;
          if (lastDragDispatchKeyRef.current === key) return;
          lastDragDispatchKeyRef.current = key;
          cur.dispatch({
            type: 'UPDATE_SITE_PHOTO',
            photoId: activeDrag.photoId,
            patch: { headingDeg: deg },
          });
        }
      }
    } else if (activeDrag.type === 'plant-placement') {
      const plantPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${plantPt.x},${plantPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'MOVE_PLANT_PLACEMENT',
        placementId: activeDrag.placementId,
        point: plantPt,
      });
    } else if (activeDrag.type === 'calibration-point') {
      const calPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${calPt.x},${calPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'MOVE_CALIBRATION_POINT',
        which: activeDrag.which,
        point: calPt,
      });
    } else if (activeDrag.type === 'lot-vertex') {
      const key = `${snapped.x},${snapped.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'MOVE_LOT_VERTEX',
        index: activeDrag.index,
        point: snapped,
      });
    } else if (activeDrag.type === 'obs-vertex') {
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'MOVE_OBSTACLE_VERTEX',
        obstacleId: activeDrag.obstacleId,
        index: activeDrag.index,
        point: vertexPt,
      });
    } else if (activeDrag.type === 'slope-vertex') {
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'MOVE_SLOPE_ZONE_VERTEX',
        zoneId: activeDrag.zoneId,
        index: activeDrag.index,
        point: vertexPt,
      });
    } else if (activeDrag.type === 'existing-feature') {
      const featPt = cur.clampToLot(snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt));
      const key = `${featPt.x},${featPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'UPDATE_EXISTING_FEATURE',
        featureId: activeDrag.featureId,
        patch: { center: featPt },
      });
    } else if (activeDrag.type === 'obs-label') {
      const obs = cur.site.obstacles.find((o) => o.id === activeDrag.obstacleId);
      if (obs) {
        const anchor = polygonLabelAnchor(obs.points);
        const candidate = {
          x: anchor.x + activeDrag.startOffset.x + (rawWorld.x - activeDrag.startWorld.x),
          y: anchor.y + activeDrag.startOffset.y + (rawWorld.y - activeDrag.startWorld.y),
        };
        const clamped = cur.clampToLot(candidate);
        const nextOffset = {
          x: Math.round((clamped.x - anchor.x) * 10) / 10,
          y: Math.round((clamped.y - anchor.y) * 10) / 10,
        };
        const key = `${nextOffset.x},${nextOffset.y}`;
        if (lastDragDispatchKeyRef.current === key) return;
        lastDragDispatchKeyRef.current = key;
        cur.dispatch({
          type: 'UPDATE_OBSTACLE',
          obstacleId: activeDrag.obstacleId,
          patch: { labelOffset: nextOffset },
        });
      }
    } else if (activeDrag.type === 'feature-label') {
      const feat = cur.site.existingFeatures.find((f) => f.id === activeDrag.featureId);
      if (feat) {
        const anchor = {
          x: feat.center.x,
          y: feat.center.y + feat.canopyRadiusFt + 1.65,
        };
        const candidate = {
          x: anchor.x + activeDrag.startOffset.x + (rawWorld.x - activeDrag.startWorld.x),
          y: anchor.y + activeDrag.startOffset.y + (rawWorld.y - activeDrag.startWorld.y),
        };
        const clamped = cur.clampToLot(candidate);
        const nextOffset = {
          x: Math.round((clamped.x - anchor.x) * 10) / 10,
          y: Math.round((clamped.y - anchor.y) * 10) / 10,
        };
        const key = `${nextOffset.x},${nextOffset.y}`;
        if (lastDragDispatchKeyRef.current === key) return;
        lastDragDispatchKeyRef.current = key;
        cur.dispatch({
          type: 'UPDATE_EXISTING_FEATURE',
          featureId: activeDrag.featureId,
          patch: { labelOffset: nextOffset },
        });
      }
    } else if (activeDrag.type === 'bed-vertex') {
      if (
        !activeDrag.moved &&
        Math.hypot(clientX - activeDrag.startClientX, clientY - activeDrag.startClientY) > 2
      ) {
        activeDrag.moved = true;
      }
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'MOVE_BED_VERTEX',
        bedId: activeDrag.bedId,
        index: activeDrag.index,
        point: vertexPt,
      });
    } else if (activeDrag.type === 'cutout-vertex') {
      const vertexPt = snapPoint(rawWorld, cur.snapToGrid, cur.fineSnapStepFt);
      const key = `${vertexPt.x},${vertexPt.y}`;
      if (lastDragDispatchKeyRef.current === key) return;
      lastDragDispatchKeyRef.current = key;
      cur.dispatch({
        type: 'MOVE_BED_CUTOUT_VERTEX',
        bedId: activeDrag.bedId,
        cutoutIndex: activeDrag.cutoutIndex,
        vertexIndex: activeDrag.vertexIndex,
        point: vertexPt,
      });
    }
  }, []);

  const beginDrag = useCallback(
    (nextDrag: DragState, pointerId?: number) => {
      cancelPendingDragRaf();
      viewport.refreshRect();
      if (pointerId !== undefined) {
        svgRef.current?.setPointerCapture?.(pointerId);
      }
      lastDragDispatchKeyRef.current = null;
      dragRef.current = nextDrag;
      setDrag(nextDrag);
      latestRef.current.onDragStarted?.();
    },
    [cancelPendingDragRaf, svgRef, viewport],
  );

  const scheduleDragMove = useCallback(
    (clientX: number, clientY: number) => {
      pendingDragClientRef.current = { clientX, clientY };
      if (dragRafIdRef.current === null) {
        dragRafIdRef.current = window.requestAnimationFrame(flushPendingDrag);
      }
    },
    [flushPendingDrag],
  );

  const finishDrag = useCallback((): DragState | null => {
    const activeDrag = dragRef.current;
    if (!activeDrag) return null;
    if (dragRafIdRef.current !== null) {
      window.cancelAnimationFrame(dragRafIdRef.current);
      dragRafIdRef.current = null;
    }
    flushPendingDrag();
    dragRef.current = null;
    lastDragDispatchKeyRef.current = null;
    setDrag(null);
    return activeDrag;
  }, [flushPendingDrag]);

  const cancelDrag = useCallback(() => {
    cancelPendingDragRaf();
    dragRef.current = null;
    lastDragDispatchKeyRef.current = null;
    setDrag(null);
  }, [cancelPendingDragRaf]);

  const draggingLabel = useMemo(
    () =>
      drag?.type === 'obs-label'
        ? ({ kind: 'obstacle', id: drag.obstacleId } as const)
        : drag?.type === 'feature-label'
          ? ({ kind: 'existing', id: drag.featureId } as const)
          : null,
    [drag],
  );

  const fixtureDraggingHandle = useMemo<FixtureDraggingHandle>(() => {
    if (drag?.type === 'lot-vertex') {
      return { kind: 'lot', index: drag.index };
    }
    if (drag?.type === 'obs-vertex') {
      return { kind: 'obstacle', obstacleId: drag.obstacleId, index: drag.index };
    }
    return null;
  }, [drag]);

  const bedDraggingHandle = useMemo<BedDraggingHandle>(() => {
    if (drag?.type === 'bed-vertex' && selectedBed && drag.bedId === selectedBed.id) {
      return { kind: 'bed-vertex', index: drag.index };
    }
    if (drag?.type === 'cutout-vertex' && selectedBed && drag.bedId === selectedBed.id) {
      return {
        kind: 'cutout-vertex',
        cutoutIndex: drag.cutoutIndex,
        vertexIndex: drag.vertexIndex,
      };
    }
    return null;
  }, [drag, selectedBed]);

  const slopeDraggingVertexIndex =
    drag?.type === 'slope-vertex' && selectedSlopeZone && drag.zoneId === selectedSlopeZone.id
      ? drag.index
      : null;

  return {
    drag,
    dragRef,
    beginDrag,
    scheduleDragMove,
    finishDrag,
    cancelDrag,
    draggingLabel,
    fixtureDraggingHandle,
    bedDraggingHandle,
    slopeDraggingVertexIndex,
  };
}
