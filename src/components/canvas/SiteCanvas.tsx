import React, { useRef, useState } from 'react';
import { snapPoint } from '../../engine/geometry';
import type { CanvasViewportController } from '../../hooks/useCanvasViewport';
import type {
  CanvasTool,
  DesignScenario,
  Point,
  SiteBase,
  UnitSystem,
  WorkflowTab,
} from '../../types/domain';
import { FT_TO_M } from '../../utils/units';
import { CompassRose, ZoomHud } from './CanvasHud';
import { FixturesLayer } from './FixturesLayer';
import { GridAndSurveyLayer } from './GridAndSurveyLayer';

export interface SiteCanvasProps {
  site: SiteBase;
  activeScenario: DesignScenario;
  activeTab: WorkflowTab;
  units: UnitSystem;
  snapToGrid: boolean;
  gridStepFt: number;
  canvasTool: CanvasTool;
  viewport: CanvasViewportController;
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
  onCursorMove,
}) => {
  const [isPanning, setIsPanning] = useState(false);
  const lastPanPosRef = useRef<Point | null>(null);

  const effectiveSnapStepFt = units === 'imperial' ? gridStepFt : 0.5 / FT_TO_M;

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
    }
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
    onCursorMove(snapped);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isPanning) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      setIsPanning(false);
      lastPanPosRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    if (!isPanning) {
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
        />

        <FixturesLayer
          lotBoundary={site.lotBoundary}
          obstacles={site.obstacles}
          existingFeatures={site.existingFeatures}
          featureStatuses={activeScenario.featureStatuses}
          activeTab={activeTab}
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
