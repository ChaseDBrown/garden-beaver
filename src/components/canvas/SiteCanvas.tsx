import React, { useRef, useState } from 'react';
import { distance, snapPoint } from '../../engine/geometry';
import { sunHoursToRgba } from '../../engine/solarEngine';
import type { CanvasViewportController } from '../../hooks/useCanvasViewport';
import type {
  CanvasTool,
  DesignScenario,
  Point,
  SiteBase,
  SunDisplayMode,
  SunMapGrid,
  SunTimeframe,
  UnitSystem,
  WorkflowTab,
} from '../../types/domain';
import { FT_TO_M } from '../../utils/units';
import { CompassRose, ZoomHud } from './CanvasHud';
import { FixturesLayer } from './FixturesLayer';
import { GridAndSurveyLayer } from './GridAndSurveyLayer';
import { SlopeZonesLayer } from './SlopeZonesLayer';
import { SunMapLayer } from './SunMapLayer';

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
  sunMapGrid?: SunMapGrid;
  showSunMap?: boolean;
  sunDisplayMode?: SunDisplayMode;
  sunTimeframe?: SunTimeframe;
  sunMapOpacity?: number;
  showSlopeZones?: boolean;
  brushRadiusFt?: number;
  brushHours?: number;
  onPaintSunBrush?: (pt: Point) => void;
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
  sunMapGrid,
  showSunMap = true,
  sunDisplayMode = 'continuous',
  sunTimeframe = 'growing-season',
  sunMapOpacity = 0.62,
  showSlopeZones = true,
  brushRadiusFt = 6,
  brushHours = 6,
  onPaintSunBrush,
}) => {
  const [isPanning, setIsPanning] = useState(false);
  const [isPaintingBrush, setIsPaintingBrush] = useState(false);
  const [brushCursorWorld, setBrushCursorWorld] = useState<Point | null>(null);
  const lastPanPosRef = useRef<Point | null>(null);
  const lastBrushPtRef = useRef<Point | null>(null);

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
      return;
    }

    if (activeTab === 'sun-beds' && canvasTool === 'sun-brush' && e.button === 0 && onPaintSunBrush) {
      e.preventDefault();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const rawWorld = viewport.clientToWorldPoint(e.clientX, e.clientY);
      const snapped = snapPoint(rawWorld, snapToGrid, effectiveSnapStepFt);
      setIsPaintingBrush(true);
      lastBrushPtRef.current = snapped;
      setBrushCursorWorld(snapped);
      onPaintSunBrush(snapped);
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

    if (activeTab === 'sun-beds' && canvasTool === 'sun-brush') {
      setBrushCursorWorld(snapped);
      if (isPaintingBrush && onPaintSunBrush) {
        const minStep = Math.max(1, brushRadiusFt * 0.35);
        if (!lastBrushPtRef.current || distance(lastBrushPtRef.current, snapped) >= minStep) {
          lastBrushPtRef.current = snapped;
          onPaintSunBrush(snapped);
        }
      }
    } else if (brushCursorWorld !== null) {
      setBrushCursorWorld(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (isPanning) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      setIsPanning(false);
      lastPanPosRef.current = null;
    }
    if (isPaintingBrush) {
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      setIsPaintingBrush(false);
      lastBrushPtRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    if (!isPanning && !isPaintingBrush) {
      onCursorMove(null);
      setBrushCursorWorld(null);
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

        {showSunMap && sunMapGrid && activeTab !== 'site-review' && (
          <SunMapLayer
            grid={sunMapGrid}
            lotBoundary={site.lotBoundary}
            displayMode={sunDisplayMode}
            timeframe={sunTimeframe}
            opacity={sunMapOpacity}
          />
        )}

        {showSlopeZones && activeTab === 'sun-beds' && (
          <SlopeZonesLayer slopeZones={site.slopeZones} />
        )}

        <FixturesLayer
          lotBoundary={site.lotBoundary}
          obstacles={site.obstacles}
          existingFeatures={site.existingFeatures}
          featureStatuses={activeScenario.featureStatuses}
          activeTab={activeTab}
        />

        {activeTab === 'sun-beds' && canvasTool === 'sun-brush' && brushCursorWorld && (
          <g data-layer="sun-brush-cursor" pointerEvents="none">
            {(() => {
              const [r, g, b] = sunHoursToRgba(brushHours, sunDisplayMode);
              return (
                <>
                  <circle
                    cx={brushCursorWorld.x}
                    cy={brushCursorWorld.y}
                    r={brushRadiusFt}
                    fill={`rgba(${r}, ${g}, ${b}, 0.25)`}
                    stroke="#1c3429"
                    strokeWidth={0.28}
                    strokeDasharray="1.2 0.8"
                  />
                  <circle
                    cx={brushCursorWorld.x}
                    cy={brushCursorWorld.y}
                    r={brushRadiusFt * 0.65}
                    fill="none"
                    stroke="#1c3429"
                    strokeOpacity={0.45}
                    strokeWidth={0.18}
                    strokeDasharray="0.7 0.7"
                  />
                </>
              );
            })()}
          </g>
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
