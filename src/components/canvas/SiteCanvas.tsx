import React, { useEffect, useRef, useState } from 'react';
import { distance, snapPoint } from '../../engine/geometry';
import type { CanvasViewportController } from '../../hooks/useCanvasViewport';
import type {
  CanvasTool,
  DesignScenario,
  Point,
  SiteBase,
  SitePhoto,
  UnitSystem,
  WorkflowTab,
} from '../../types/domain';
import { FT_TO_M } from '../../utils/units';
import { BedHandlesLayer, BedsLayer } from './BedsLayer';
import { CompassRose, ZoomHud } from './CanvasHud';
import { FixturesLayer } from './FixturesLayer';
import { GridAndSurveyLayer } from './GridAndSurveyLayer';
import { SitePhotosLayer } from './SitePhotosLayer';

export interface SiteCanvasProps {
  site: SiteBase;
  activeScenario: DesignScenario;
  activeTab: WorkflowTab;
  units: UnitSystem;
  snapToGrid: boolean;
  gridStepFt: number;
  canvasTool: CanvasTool;
  viewport: CanvasViewportController;
  surveyAssetUrl?: string;
  selectedPhotoId?: string | null;
  onSelectPhoto?: (photoId: string | null) => void;
  onUpdatePhoto?: (photoId: string, patch: Partial<SitePhoto>) => void;
  selectedBedId: string | null;
  activeVertexIndex: number | null;
  draftPoints: readonly Point[];
  onCursorMove: (pt: Point | null) => void;
  onSelectBed: (bedId: string | null) => void;
  onSelectVertex: (index: number | null) => void;
  onAddDraftPoint: (pt: Point) => void;
  onFinishDraft: () => void;
  onCancelDraft: () => void;
  onMoveBedVertex: (bedId: string, index: number, pt: Point) => void;
  onToggleBedVertexSmooth: (bedId: string, index: number) => void;
  onInsertBedVertex: (bedId: string, afterIndex: number, pt: Point) => void;
  onDeleteBedVertex: (bedId: string, index: number) => void;
  onMoveBedCutoutVertex: (
    bedId: string,
    cutoutIndex: number,
    vertexIndex: number,
    pt: Point,
  ) => void;
  onDeleteBedCutout: (bedId: string, cutoutIndex: number) => void;
}

type DragState =
  | { type: 'pan'; lastClientX: number; lastClientY: number }
  | { type: 'photo-pin'; photoId: string }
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

export const SiteCanvas: React.FC<SiteCanvasProps> = ({
  site,
  activeScenario,
  activeTab,
  units,
  snapToGrid,
  gridStepFt,
  canvasTool,
  viewport,
  surveyAssetUrl,
  selectedPhotoId = null,
  onSelectPhoto,
  onUpdatePhoto,
  selectedBedId,
  activeVertexIndex,
  draftPoints,
  onCursorMove,
  onSelectBed,
  onSelectVertex,
  onAddDraftPoint,
  onFinishDraft,
  onCancelDraft,
  onMoveBedVertex,
  onToggleBedVertexSmooth,
  onInsertBedVertex,
  onDeleteBedVertex,
  onMoveBedCutoutVertex,
  onDeleteBedCutout,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverWorld, setHoverWorld] = useState<Point | null>(null);

  const effectiveSnapStepFt = units === 'imperial' ? gridStepFt : 0.5 / FT_TO_M;
  const fineSnapStepFt = units === 'imperial' ? Math.min(gridStepFt, 0.5) : 0.25 / FT_TO_M;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrag(null);
        if (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout') {
          onCancelDraft();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canvasTool, onCancelDraft]);

  const clampToLot = (pt: Point): Point => ({
    x: Math.round(Math.max(0, Math.min(site.lotWidthFt, pt.x)) * 10) / 10,
    y: Math.round(Math.max(0, Math.min(site.lotHeightFt, pt.y)) * 10) / 10,
  });

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    viewport.zoomByFactor(factor, { x: e.clientX, y: e.clientY });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const wantsPan = canvasTool === 'pan' || e.button === 1 || e.shiftKey;
    if (wantsPan) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      setDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY });
      return;
    }

    if (activeTab === 'sun-beds' && (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout')) {
      const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      if (draftPoints.length >= 3 && distance(snapped, draftPoints[0]!) < 2.2) {
        onFinishDraft();
      } else {
        onAddDraftPoint(snapped);
      }
      return;
    }

    if (activeTab === 'sun-beds' && canvasTool === 'select') {
      onSelectBed(null);
      onSelectVertex(null);
      return;
    }

    if (activeTab === 'site-review' && e.target === e.currentTarget) {
      onSelectPhoto?.(null);
    }
  };

  const handlePinPointerDown = (photoId: string, e: React.PointerEvent<SVGGElement>) => {
    if (canvasTool === 'pan' || e.button === 1 || e.shiftKey) return;
    e.stopPropagation();
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'photo-pin', photoId });
    onSelectPhoto?.(photoId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;

    if (drag?.type === 'pan') {
      const dx = e.clientX - drag.lastClientX;
      const dy = e.clientY - drag.lastClientY;
      setDrag({ type: 'pan', lastClientX: e.clientX, lastClientY: e.clientY });
      viewport.panByPixels(dx, dy);
    }

    const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
    const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
    setHoverWorld(snapped);
    onCursorMove(snapped);

    if (drag?.type === 'photo-pin' && onUpdatePhoto) {
      onUpdatePhoto(drag.photoId, { position: clampToLot(snapped) });
    } else if (drag?.type === 'bed-vertex') {
      const moved =
        drag.moved ||
        Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) > 2;
      if (!drag.moved && moved) {
        setDrag({ ...drag, moved: true });
      }
      const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveBedVertex(drag.bedId, drag.index, vertexPt);
    } else if (drag?.type === 'cutout-vertex') {
      const vertexPt = snapPoint(rawWorld, snapToGrid, fineSnapStepFt);
      onMoveBedCutoutVertex(drag.bedId, drag.cutoutIndex, drag.vertexIndex, vertexPt);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drag) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      if (drag.type === 'bed-vertex') {
        onSelectVertex(drag.index);
        if (!drag.moved) {
          onToggleBedVertexSmooth(drag.bedId, drag.index);
        }
      }
      setDrag(null);
    }
  };

  const handlePointerLeave = () => {
    if (!drag) {
      setHoverWorld(null);
      onCursorMove(null);
    }
  };

  const startVertexDrag = (bedId: string, index: number, e: React.PointerEvent) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({
      type: 'bed-vertex',
      bedId,
      index,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    });
  };

  const startCutoutDrag = (
    bedId: string,
    cutoutIndex: number,
    vertexIndex: number,
    e: React.PointerEvent,
  ) => {
    svgRef.current?.setPointerCapture?.(e.pointerId);
    setDrag({ type: 'cutout-vertex', bedId, cutoutIndex, vertexIndex });
  };

  const selectedBed =
    activeScenario.gardenBeds.find((b) => b.id === selectedBedId) ?? null;

  const isPanning = drag?.type === 'pan';
  const svgClasses = [
    'site-svg',
    canvasTool === 'pan' ? 'pan-mode' : '',
    isPanning ? 'panning' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="canvas-shell" ref={viewport.containerRef}>
      <svg
        ref={svgRef}
        data-canvas="site-svg"
        className={svgClasses}
        viewBox={`${viewport.viewBox.x} ${viewport.viewBox.y} ${viewport.viewBox.width} ${viewport.viewBox.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={`${site.propertyName} calibrated property canvas`}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      >
        <GridAndSurveyLayer
          lotBoundary={site.lotBoundary}
          lotWidthFt={site.lotWidthFt}
          lotHeightFt={site.lotHeightFt}
          viewBox={viewport.viewBox}
          units={units}
          propertySurvey={site.propertySurvey}
          surveyAssetUrl={surveyAssetUrl}
          showSurveyUnderlay={activeTab === 'site-review'}
        />

        <BedsLayer
          gardenBeds={activeScenario.gardenBeds}
          selectedBedId={selectedBedId}
          activeTab={activeTab}
          canvasTool={canvasTool}
          units={units}
          onSelectBed={(id) => {
            onSelectBed(id);
            onSelectVertex(null);
          }}
        />

        <FixturesLayer
          lotBoundary={site.lotBoundary}
          obstacles={site.obstacles}
          existingFeatures={site.existingFeatures}
          featureStatuses={activeScenario.featureStatuses}
          activeTab={activeTab}
        />

        {activeTab === 'site-review' && (
          <SitePhotosLayer
            sitePhotos={site.sitePhotos}
            selectedPhotoId={selectedPhotoId}
            onSelectPhoto={(photoId) => onSelectPhoto?.(photoId)}
            onPinPointerDown={handlePinPointerDown}
          />
        )}

        <BedHandlesLayer
          selectedBed={selectedBed}
          activeTab={activeTab}
          canvasTool={canvasTool}
          draftPoints={draftPoints}
          hoverWorld={hoverWorld}
          activeVertexIndex={activeVertexIndex}
          onStartVertexDrag={startVertexDrag}
          onInsertBedVertex={onInsertBedVertex}
          onDeleteBedVertex={(bedId, index) => {
            onDeleteBedVertex(bedId, index);
            onSelectVertex(null);
          }}
          onStartCutoutDrag={startCutoutDrag}
          onDeleteBedCutout={onDeleteBedCutout}
        />
      </svg>

      <CompassRose northAngleDeg={site.northAngleDeg} />

      <ZoomHud
        zoom={viewport.zoom}
        onZoomIn={() => viewport.zoomByFactor(1.2)}
        onZoomOut={() => viewport.zoomByFactor(1 / 1.2)}
        onFitToView={viewport.fitToView}
      />
    </div>
  );
};
