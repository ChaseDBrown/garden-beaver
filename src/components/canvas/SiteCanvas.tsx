import React, { useRef, useState } from 'react';
import { snapPoint } from '../../engine/geometry';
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
  onCursorMove: (pt: Point | null) => void;
}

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
  onCursorMove,
}) => {
  const [isPanning, setIsPanning] = useState(false);
  const lastPanPosRef = useRef<Point | null>(null);
  const draggingPhotoIdRef = useRef<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const effectiveSnapStepFt = units === 'imperial' ? gridStepFt : 0.5 / FT_TO_M;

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
      setIsPanning(true);
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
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
    draggingPhotoIdRef.current = photoId;
    onSelectPhoto?.(photoId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;

    if (isPanning && lastPanPosRef.current) {
      const dx = e.clientX - lastPanPosRef.current.x;
      const dy = e.clientY - lastPanPosRef.current.y;
      lastPanPosRef.current = { x: e.clientX, y: e.clientY };
      viewport.panByPixels(dx, dy);
    }

    const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
    const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);

    if (draggingPhotoIdRef.current && onUpdatePhoto) {
      onUpdatePhoto(draggingPhotoIdRef.current, { position: clampToLot(snapped) });
    }

    onCursorMove(snapped);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingPhotoIdRef.current) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      draggingPhotoIdRef.current = null;
    }
    if (isPanning) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      setIsPanning(false);
      lastPanPosRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    if (!isPanning && !draggingPhotoIdRef.current) {
      onCursorMove(null);
    }
  };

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
