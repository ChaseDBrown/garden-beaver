import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Maximize2, Minus, Plus } from 'lucide-react';
import {
  DesignScenario,
  GardenBed,
  PlacementDiagnostics,
  PlantColorMode,
  PlantSpecies,
  Point,
  SiteBase,
  SunMapGrid,
  UnitSystem,
  WorkflowTab,
} from '../types';
import {
  bedAreaSqFt,
  bedToSvgPath,
  distance,
  formatArea,
  formatLength,
  polygonCentroid,
  polygonToSvgPath,
} from '../engine/geometry';
import { classifySunBand, sampleSunAtPoint, sunHoursToRgb } from '../engine/solarEngine';
import { getPlantColor } from '../utils/plantColors';
import { ColorTheme } from '../utils/themes';
import { MockSurveyUnderlay } from './MockSurveyUnderlay';

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 130;
}

export type CanvasTool =
  | 'select'
  | 'pan'
  | 'sun-brush'
  | 'draw-bed'
  | 'draw-cutout'
  | 'draw-obstacle'
  | 'add-existing'
  | 'place-plant';

interface SiteCanvasProps {
  activeTab: WorkflowTab;
  theme: ColorTheme;
  site: SiteBase;
  scenario: DesignScenario;
  catalog: PlantSpecies[];
  sunMap: SunMapGrid;
  diagnostics: Record<string, PlacementDiagnostics>;
  units: UnitSystem;
  snapToGrid: boolean;
  // Site Review props
  surveyOpacity: number;
  aiCleaned: boolean;
  showCalibrationRuler: boolean;
  selectedPhotoId: string | null;
  onSelectPhoto: (id: string | null) => void;
  selectedSiteItem: { kind: 'obstacle' | 'existing'; id: string } | null;
  onSelectSiteItem: (item: { kind: 'obstacle' | 'existing'; id: string } | null) => void;
  onMoveObstacleVertex: (obstacleId: string, vertexIndex: number, pt: Point) => void;
  onInsertObstacleVertex: (obstacleId: string, afterIndex: number, pt: Point) => void;
  onMoveExistingFeature: (featureId: string, pt: Point) => void;
  onMoveLotVertex: (vertexIndex: number, pt: Point) => void;
  onMovePhotoPin: (photoId: string, pt: Point) => void;
  onAddExistingFeatureAt: (pt: Point) => void;
  onMoveCalibrationPoint: (which: 'p1' | 'p2', pt: Point) => void;
  // Sun & Beds props
  showSunMap: boolean;
  sunViewMode: 'heatmap' | 'bands';
  sunMapOpacity: number;
  showSlopeZones: boolean;
  canvasTool: CanvasTool;
  brushRadiusFt: number;
  brushHours: number;
  onAddSunStroke: (pt: Point) => void;
  selectedBedId: string | null;
  onSelectBed: (id: string | null) => void;
  onMoveBedVertex: (bedId: string, vertexIndex: number, pt: Point) => void;
  onToggleBedVertexSmooth: (bedId: string, vertexIndex: number) => void;
  onInsertBedVertex: (bedId: string, afterIndex: number, pt: Point) => void;
  draftPoints: Point[];
  onAddDraftPoint: (pt: Point) => void;
  onFinishDraft: () => void;
  // Planting props
  growthStage: 'mature' | 'year1';
  plantColorMode: PlantColorMode;
  armedSpeciesId: string | null;
  selectedPlacementId: string | null;
  onSelectPlacement: (id: string | null) => void;
  onPlacePlant: (pt: Point) => void;
  onMovePlacement: (placementId: string, pt: Point) => void;
  // Hover telemetry callback
  onCursorReadout: (readout: { x: number; y: number; sunHours: number; band: string } | null) => void;
}

type DragState =
  | { type: 'pan'; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
  | { type: 'cal'; which: 'p1' | 'p2' }
  | { type: 'obs-vertex'; obstacleId: string; index: number }
  | { type: 'lot-vertex'; index: number }
  | { type: 'existing-feature'; featureId: string }
  | { type: 'photo-pin'; photoId: string }
  | { type: 'bed-vertex'; bedId: string; index: number; moved: boolean }
  | { type: 'placement'; placementId: string }
  | { type: 'brush' };

export const SiteCanvas: React.FC<SiteCanvasProps> = ({
  activeTab,
  theme,
  site,
  scenario,
  catalog,
  sunMap,
  diagnostics,
  units,
  snapToGrid,
  surveyOpacity,
  aiCleaned,
  showCalibrationRuler,
  selectedPhotoId,
  onSelectPhoto,
  selectedSiteItem,
  onSelectSiteItem,
  onMoveObstacleVertex,
  onInsertObstacleVertex,
  onMoveExistingFeature,
  onMoveLotVertex,
  onMovePhotoPin,
  onAddExistingFeatureAt,
  onMoveCalibrationPoint,
  showSunMap,
  sunViewMode,
  sunMapOpacity,
  showSlopeZones,
  canvasTool,
  brushRadiusFt,
  brushHours,
  onAddSunStroke,
  selectedBedId,
  onSelectBed,
  onMoveBedVertex,
  onToggleBedVertexSmooth,
  onInsertBedVertex,
  draftPoints,
  onAddDraftPoint,
  onFinishDraft,
  growthStage,
  plantColorMode,
  armedSpeciesId,
  selectedPlacementId,
  onSelectPlacement,
  onPlacePlant,
  onMovePlacement,
  onCursorReadout,
}) => {
  const shellRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [zoom, setZoom] = useState(1.0);
  const [pan, setPan] = useState<Point>({ x: -6, y: -4 });
  const [drag, setDrag] = useState<DragState | null>(null);
  const [hoverPt, setHoverPt] = useState<Point | null>(null);
  const [hoveredPlant, setHoveredPlant] = useState<{
    id: string;
    x: number;
    y: number;
  } | null>(null);
  const lastBrushPtRef = useRef<Point | null>(null);

  const speciesById = useMemo(() => new Map(catalog.map((s) => [s.id, s])), [catalog]);
  const armedSpecies = armedSpeciesId ? speciesById.get(armedSpeciesId) : undefined;

  // Render Sun Map bitmap offscreen into a data URL for crisp, fast layered rendering
  const sunMapDataUrl = useMemo(() => {
    if (!showSunMap) return '';
    const canvas = document.createElement('canvas');
    canvas.width = sunMap.widthCells;
    canvas.height = sunMap.heightCells;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const imgData = ctx.createImageData(sunMap.widthCells, sunMap.heightCells);
    const data = imgData.data;

    for (let i = 0; i < sunMap.hours.length; i++) {
      const h = sunMap.hours[i];
      const [r, g, b] = sunHoursToRgb(h, sunViewMode);
      const offset = i * 4;
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = h <= 0.01 ? 0 : 215;
    }
    ctx.putImageData(imgData, 0, 0);
    return canvas.toDataURL();
  }, [showSunMap, sunMap, sunViewMode]);

  const viewWidth = (site.lotWidthFt + 14) / zoom;
  const viewHeight = (site.lotHeightFt + 12) / zoom;
  const viewBox = `${pan.x.toFixed(2)} ${pan.y.toFixed(2)} ${viewWidth.toFixed(2)} ${viewHeight.toFixed(2)}`;

  const clientToWorld = (clientX: number, clientY: number): Point => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const world = pt.matrixTransform(ctm.inverse());
    return { x: world.x, y: world.y };
  };

  const maybeSnap = (pt: Point, step = 1): Point => {
    if (!snapToGrid) return pt;
    return {
      x: Math.round(pt.x / step) * step,
      y: Math.round(pt.y / step) * step,
    };
  };

  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.65, Math.min(4.0, zoom * factor));
    const worldBefore = clientToWorld(e.clientX, e.clientY);

    const nextViewW = (site.lotWidthFt + 14) / nextZoom;
    const nextViewH = (site.lotHeightFt + 12) / nextZoom;
    const rx = (worldBefore.x - pan.x) / viewWidth;
    const ry = (worldBefore.y - pan.y) / viewHeight;

    setZoom(nextZoom);
    setPan({
      x: worldBefore.x - rx * nextViewW,
      y: worldBefore.y - ry * nextViewH,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const world = clientToWorld(e.clientX, e.clientY);

    if (e.button === 1 || e.shiftKey || canvasTool === 'pan') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({
        type: 'pan',
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
      });
      return;
    }

    if (activeTab === 'sun-beds' && canvasTool === 'sun-brush') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ type: 'brush' });
      lastBrushPtRef.current = world;
      onAddSunStroke(world);
      return;
    }

    if (
      (activeTab === 'sun-beds' && (canvasTool === 'draw-bed' || canvasTool === 'draw-cutout')) ||
      (activeTab === 'site-review' && canvasTool === 'draw-obstacle')
    ) {
      const snapped = maybeSnap(world, 0.5);
      if (draftPoints.length >= 3 && distance(snapped, draftPoints[0]) < 2.2) {
        onFinishDraft();
      } else {
        onAddDraftPoint(snapped);
      }
      return;
    }

    if (activeTab === 'site-review' && canvasTool === 'add-existing') {
      const snapped = maybeSnap(world, 0.5);
      onAddExistingFeatureAt(snapped);
      return;
    }

    if (activeTab === 'planting' && canvasTool === 'place-plant' && armedSpeciesId) {
      const snapped = maybeSnap(world, 0.5);
      onPlacePlant(snapped);
      return;
    }

    if (e.target === svgRef.current || (e.target as SVGElement).dataset.bg === 'true') {
      if (activeTab === 'site-review') {
        onSelectPhoto(null);
        onSelectSiteItem(null);
      }
      if (activeTab === 'sun-beds') onSelectBed(null);
      if (activeTab === 'planting') onSelectPlacement(null);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const world = clientToWorld(e.clientX, e.clientY);
    setHoverPt(world);

    if (
      world.x >= 0 &&
      world.x <= site.lotWidthFt &&
      world.y >= 0 &&
      world.y <= site.lotHeightFt
    ) {
      const h = sampleSunAtPoint(sunMap, world.x, world.y);
      onCursorReadout({
        x: world.x,
        y: world.y,
        sunHours: h,
        band: classifySunBand(h),
      });
    } else {
      onCursorReadout(null);
    }

    if (!drag) return;

    if (drag.type === 'pan') {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const dxWorld = ((e.clientX - drag.startClientX) / rect.width) * viewWidth;
      const dyWorld = ((e.clientY - drag.startClientY) / rect.height) * viewHeight;
      setPan({ x: drag.startPanX - dxWorld, y: drag.startPanY - dyWorld });
      return;
    }

    if (drag.type === 'cal') {
      onMoveCalibrationPoint(drag.which, maybeSnap(world, 0.5));
      return;
    }

    if (drag.type === 'obs-vertex') {
      onMoveObstacleVertex(drag.obstacleId, drag.index, maybeSnap(world, 0.5));
      return;
    }

    if (drag.type === 'lot-vertex') {
      onMoveLotVertex(drag.index, maybeSnap(world, 0.5));
      return;
    }

    if (drag.type === 'existing-feature') {
      onMoveExistingFeature(drag.featureId, maybeSnap(world, 0.5));
      return;
    }

    if (drag.type === 'photo-pin') {
      onMovePhotoPin(drag.photoId, maybeSnap(world, 0.5));
      return;
    }

    if (drag.type === 'bed-vertex') {
      setDrag({ ...drag, moved: true });
      onMoveBedVertex(drag.bedId, drag.index, maybeSnap(world, 0.5));
      return;
    }

    if (drag.type === 'placement') {
      onMovePlacement(drag.placementId, maybeSnap(world, 0.5));
      return;
    }

    if (drag.type === 'brush') {
      const prev = lastBrushPtRef.current;
      if (!prev || distance(prev, world) >= brushRadiusFt * 0.45) {
        lastBrushPtRef.current = world;
        onAddSunStroke(world);
      }
    }
  };

  const handlePointerUp = () => {
    if (drag?.type === 'bed-vertex' && !drag.moved) {
      onToggleBedVertexSmooth(drag.bedId, drag.index);
    }
    setDrag(null);
    lastBrushPtRef.current = null;
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrag(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const resetView = () => {
    setZoom(1.0);
    setPan({ x: -6, y: -4 });
  };

  const majorStep = 10;
  const minorStep = 2;

  const cursorClass =
    canvasTool === 'pan' || drag?.type === 'pan'
      ? 'cursor-grab'
      : canvasTool === 'draw-bed' ||
          canvasTool === 'draw-cutout' ||
          canvasTool === 'draw-obstacle' ||
          canvasTool === 'add-existing' ||
          canvasTool === 'place-plant'
        ? 'cursor-crosshair'
        : canvasTool === 'sun-brush'
          ? 'cursor-none'
          : 'cursor-default';

  const bedFullPath = (bed: GardenBed) => {
    const outer = bedToSvgPath(bed.vertices);
    const holes = bed.cutouts.map((c) => polygonToSvgPath(c)).join(' ');
    return `${outer} ${holes}`;
  };

  const stratumOrder = { Groundcover: 1, Perennial: 2, Shrub: 3, Tree: 4 };
  const sortedPlacements = useMemo(() => {
    return [...scenario.plantPlacements].sort((a, b) => {
      const sa = speciesById.get(a.speciesId);
      const sb = speciesById.get(b.speciesId);
      return (sa ? stratumOrder[sa.stratum] : 0) - (sb ? stratumOrder[sb.stratum] : 0);
    });
  }, [scenario.plantPlacements, speciesById]);

  const selectedPlacement = scenario.plantPlacements.find((p) => p.id === selectedPlacementId);
  const selectedDiag = selectedPlacementId ? diagnostics[selectedPlacementId] : undefined;

  const hoveredPlacementObj =
    activeTab === 'planting' && hoveredPlant && !drag
      ? scenario.plantPlacements.find((p) => p.id === hoveredPlant.id)
      : undefined;
  const hoveredSpecies = hoveredPlacementObj
    ? speciesById.get(hoveredPlacementObj.speciesId)
    : undefined;
  const hoveredDiag = hoveredPlacementObj ? diagnostics[hoveredPlacementObj.id] : undefined;

  const updateHoveredPlantPos = (id: string, e: React.PointerEvent) => {
    const rect = shellRef.current?.getBoundingClientRect();
    if (!rect) return;
    setHoveredPlant({
      id,
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    });
  };

  return (
    <div ref={shellRef} className="canvas-shell">
      <svg
        ref={svgRef}
        className={`site-svg ${cursorClass}`}
        viewBox={viewBox}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => {
          setHoverPt(null);
          setHoveredPlant(null);
          onCursorReadout(null);
        }}
      >
        <defs>
          <filter id="plant-lift" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="0.35" stdDeviation="0.45" floodColor="#13241B" floodOpacity="0.28" />
          </filter>
          <pattern id="survey-house-hatch" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="2" stroke="#7A8179" strokeWidth="0.22" />
          </pattern>
          <pattern id="survey-easement-hatch" width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <line x1="0" y1="0" x2="0" y2="2.4" stroke="#A68757" strokeWidth="0.18" />
          </pattern>
          <pattern id="house-roof-hatch" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
            <line x1="0" y1="0" x2="0" y2="3" stroke="#C8C1B2" strokeWidth="0.3" />
          </pattern>
          <pattern id="fixed-tree-hatch" width="2.6" height="2.6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="2.6" stroke="#6E7872" strokeWidth="0.22" opacity="0.26" />
          </pattern>
          <pattern id="mulch-stipple" width="3" height="3" patternUnits="userSpaceOnUse">
            <circle cx="0.8" cy="0.9" r="0.22" fill="#6F533B" opacity="0.22" />
            <circle cx="2.2" cy="1.8" r="0.18" fill="#59402B" opacity="0.2" />
          </pattern>
          <pattern id="slope-wet-hatch" width="3.2" height="3.2" patternUnits="userSpaceOnUse" patternTransform="rotate(-30)">
            <line x1="0" y1="0" x2="0" y2="3.2" stroke="#2B7A8C" strokeWidth="0.26" opacity="0.3" />
          </pattern>
          <pattern id="slope-gentle-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(20)">
            <line x1="0" y1="0" x2="0" y2="4" stroke="#9B7538" strokeWidth="0.2" opacity="0.22" />
          </pattern>
        </defs>

        <rect data-bg="true" x={-120} y={-120} width={340} height={360} fill={theme.canvas.backdrop} />

        <polygon
          data-bg="true"
          points={site.lotBoundary.map((p) => `${p.x},${p.y}`).join(' ')}
          fill={theme.canvas.lawn}
          stroke="none"
        />

        {/* LAYER 1: Property Survey Underlay (Site Review only) */}
        {activeTab === 'site-review' && (
          <MockSurveyUnderlay opacity={surveyOpacity} showClutter={!aiCleaned} />
        )}

        {/* LAYER 2: 2.5D Hybrid Sun Map Bitmap */}
        {showSunMap && sunMapDataUrl && (
          <image
            href={sunMapDataUrl}
            x={0}
            y={0}
            width={site.lotWidthFt}
            height={site.lotHeightFt}
            opacity={sunMapOpacity}
            preserveAspectRatio="none"
            style={{ pointerEvents: 'none' }}
          />
        )}

        {/* LAYER 3: Calibrated Coordinate Grid */}
        <g pointerEvents="none" className="coord-grid">
          {Array.from({ length: Math.floor(site.lotWidthFt / minorStep) + 1 }).map((_, i) => {
            const x = i * minorStep;
            const isMajor = x % majorStep === 0;
            return (
              <line
                key={`gx-${x}`}
                x1={x}
                y1={0}
                x2={x}
                y2={site.lotHeightFt}
                stroke={isMajor ? theme.canvas.gridMajor : theme.canvas.gridMinor}
                strokeWidth={isMajor ? 0.12 : 0.06}
                opacity={isMajor ? 0.48 : 0.3}
              />
            );
          })}
          {Array.from({ length: Math.floor(site.lotHeightFt / minorStep) + 1 }).map((_, i) => {
            const y = i * minorStep;
            const isMajor = y % majorStep === 0;
            return (
              <line
                key={`gy-${y}`}
                x1={0}
                y1={y}
                x2={site.lotWidthFt}
                y2={y}
                stroke={isMajor ? theme.canvas.gridMajor : theme.canvas.gridMinor}
                strokeWidth={isMajor ? 0.12 : 0.06}
                opacity={isMajor ? 0.48 : 0.3}
              />
            );
          })}
          {Array.from({ length: Math.floor(site.lotWidthFt / majorStep) + 1 }).map((_, i) => {
            const x = i * majorStep;
            return (
              <text
                key={`tx-${x}`}
                x={x}
                y={-1.2}
                textAnchor="middle"
                fontSize={1.6}
                fill={theme.canvas.gridLabel}
                fontFamily="var(--font-mono)"
              >
                {formatLength(x, units, 0)}
              </text>
            );
          })}
          {Array.from({ length: Math.floor(site.lotHeightFt / majorStep) + 1 }).map((_, i) => {
            const y = i * majorStep;
            return (
              <text
                key={`ty-${y}`}
                x={-1.2}
                y={y + 0.6}
                textAnchor="end"
                fontSize={1.6}
                fill={theme.canvas.gridLabel}
                fontFamily="var(--font-mono)"
              >
                {formatLength(y, units, 0)}
              </text>
            );
          })}
        </g>

        {/* LAYER 4: Slope Zones (shown in Sun & Beds mode) */}
        {showSlopeZones && activeTab === 'sun-beds' && (
          <g pointerEvents="none">
            {site.slopeZones.map((sz) => {
              const xs = sz.points.map((p) => p.x);
              const ys = sz.points.map((p) => p.y);
              const labelX = Math.min(...xs) + 1.5;
              const labelY = Math.min(...ys) < 35 ? Math.min(...ys) + 2.2 : Math.max(...ys) - 1.6;
              const arrowOrigin = {
                x: Math.max(...xs) - 5.5,
                y: Math.max(...ys) - 3.2,
              };
              const rad = ((sz.flowAngleDeg - 90) * Math.PI) / 180;
              const ax = arrowOrigin.x + Math.cos(rad) * 3.6;
              const ay = arrowOrigin.y + Math.sin(rad) * 3.6;
              return (
                <g key={sz.id}>
                  <polygon
                    points={sz.points.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill={sz.drainage === 'Wet' ? 'url(#slope-wet-hatch)' : 'url(#slope-gentle-hatch)'}
                    stroke={sz.drainage === 'Wet' ? '#2B7A8C' : '#9B7538'}
                    strokeWidth={0.25}
                    strokeDasharray="1.4 0.8"
                  />
                  <line
                    x1={arrowOrigin.x - Math.cos(rad) * 1.6}
                    y1={arrowOrigin.y - Math.sin(rad) * 1.6}
                    x2={ax}
                    y2={ay}
                    stroke={sz.drainage === 'Wet' ? '#1E6170' : '#7D5C26'}
                    strokeWidth={0.35}
                    strokeLinecap="round"
                  />
                  <circle cx={ax} cy={ay} r={0.5} fill={sz.drainage === 'Wet' ? '#1E6170' : '#7D5C26'} />
                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor="start"
                    fontSize={1.4}
                    fontWeight={600}
                    fill={sz.drainage === 'Wet' ? '#174B57' : '#6A4C1E'}
                    paintOrder="stroke"
                    stroke="#E7EDE0"
                    strokeWidth={0.45}
                  >
                    Slope: {sz.steepness} · {sz.drainage}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* LAYER 5: Property Lot Boundary (corner vertices draggable in Site Review!) */}
        <polygon
          points={site.lotBoundary.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="none"
          stroke={theme.canvas.lotStroke}
          strokeWidth={0.4}
          strokeDasharray="2.8 1.2 0.5 1.2"
          pointerEvents="none"
        />
        {activeTab === 'site-review' && aiCleaned && canvasTool === 'select' && (
          <g className="lot-handles">
            {site.lotBoundary.map((pt, idx) => (
              <rect
                key={`lot-${idx}`}
                x={pt.x - 1.0}
                y={pt.y - 1.0}
                width={2.0}
                height={2.0}
                fill="#1C3429"
                stroke="#FFFFFF"
                strokeWidth={0.32}
                style={{ cursor: 'move' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  svgRef.current?.setPointerCapture(e.pointerId);
                  setDrag({ type: 'lot-vertex', index: idx });
                }}
              />
            ))}
          </g>
        )}

        {/* LAYER 6: Garden Beds */}
        {(aiCleaned || activeTab !== 'site-review') && (
          <g className="garden-beds">
            {scenario.gardenBeds.map((bed) => {
              const isSelected = selectedBedId === bed.id && activeTab === 'sun-beds';
              const centroid = polygonCentroid(bed.vertices);
              const area = bedAreaSqFt(bed);
              return (
                <g key={bed.id}>
                  <path
                    d={bedFullPath(bed)}
                    fill={theme.canvas.bedFill}
                    fillOpacity={showSunMap ? 0.34 : 0.52}
                    fillRule="evenodd"
                    stroke={isSelected ? 'var(--accent)' : theme.canvas.bedStroke}
                    strokeWidth={isSelected ? 0.58 : 0.34}
                    onClick={(e) => {
                      if (activeTab === 'sun-beds' && canvasTool === 'select') {
                        e.stopPropagation();
                        onSelectBed(bed.id);
                      }
                    }}
                    style={{ cursor: activeTab === 'sun-beds' && canvasTool === 'select' ? 'pointer' : undefined }}
                  />
                  <path
                    d={bedFullPath(bed)}
                    fill="url(#mulch-stipple)"
                    fillRule="evenodd"
                    pointerEvents="none"
                  />

                  {activeTab === 'sun-beds' && (
                    <g pointerEvents="none">
                      <text
                        x={centroid.x}
                        y={centroid.y - 0.5}
                        textAnchor="middle"
                        fontSize={1.5}
                        fontWeight={700}
                        fill="#3B2B1C"
                        paintOrder="stroke"
                        stroke="#F7F5EE"
                        strokeWidth={0.45}
                      >
                        {bed.name}
                      </text>
                      <text
                        x={centroid.x}
                        y={centroid.y + 1.3}
                        textAnchor="middle"
                        fontSize={1.2}
                        fill="#5E4631"
                        paintOrder="stroke"
                        stroke="#F7F5EE"
                        strokeWidth={0.4}
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {formatArea(area, units)}
                      </text>
                    </g>
                  )}

                  {isSelected && canvasTool === 'select' && (
                    <g>
                      {bed.vertices.map((v, idx) => {
                        const next = bed.vertices[(idx + 1) % bed.vertices.length];
                        const mx = (v.x + next.x) / 2;
                        const my = (v.y + next.y) / 2;
                        return (
                          <React.Fragment key={`v-${idx}`}>
                            <g
                              transform={`translate(${mx}, ${my})`}
                              style={{ cursor: 'copy' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onInsertBedVertex(bed.id, idx, { x: mx, y: my });
                              }}
                            >
                              <circle r={0.95} fill="#F7F5EE" stroke="#B85D3B" strokeWidth={0.22} opacity={0.9} />
                              <line x1={-0.45} y1={0} x2={0.45} y2={0} stroke="#B85D3B" strokeWidth={0.22} />
                              <line x1={0} y1={-0.45} x2={0} y2={0.45} stroke="#B85D3B" strokeWidth={0.22} />
                            </g>

                            {v.smooth ? (
                              <circle
                                cx={v.x}
                                cy={v.y}
                                r={1.2}
                                fill="#B85D3B"
                                stroke="#F7F5EE"
                                strokeWidth={0.32}
                                style={{ cursor: 'move' }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  svgRef.current?.setPointerCapture(e.pointerId);
                                  setDrag({ type: 'bed-vertex', bedId: bed.id, index: idx, moved: false });
                                }}
                              />
                            ) : (
                              <rect
                                x={v.x - 1.05}
                                y={v.y - 1.05}
                                width={2.1}
                                height={2.1}
                                fill="#1C3429"
                                stroke="#F7F5EE"
                                strokeWidth={0.32}
                                style={{ cursor: 'move' }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  svgRef.current?.setPointerCapture(e.pointerId);
                                  setDrag({ type: 'bed-vertex', bedId: bed.id, index: idx, moved: false });
                                }}
                              />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* LAYER 7: Immovable Site Structures & Obstacles */}
        {(aiCleaned || activeTab !== 'site-review') && (
          <g className="obstacles">
            {site.obstacles.map((obs) => {
              const c = polygonCentroid(obs.points);
              const defaultFill =
                obs.kind === 'house'
                  ? theme.canvas.houseFill
                  : obs.kind === 'porch'
                    ? theme.canvas.porchFill
                    : obs.kind === 'hardscape'
                      ? theme.canvas.hardscapeFill
                      : theme.canvas.fenceFill;
              const fill = obs.color ?? defaultFill;
              const stroke = theme.canvas.structureStroke;
              const labelColor = obs.color
                ? isDarkHex(obs.color)
                  ? '#F7F5EE'
                  : '#1C2822'
                : theme.canvas.structureText;
              const isSelectedObs =
                activeTab === 'site-review' &&
                selectedSiteItem?.kind === 'obstacle' &&
                selectedSiteItem.id === obs.id;
              return (
                <g key={obs.id}>
                  <polygon
                    points={obs.points.map((p) => `${p.x},${p.y}`).join(' ')}
                    fill={fill}
                    stroke={isSelectedObs ? 'var(--accent)' : stroke}
                    strokeWidth={isSelectedObs ? 0.65 : obs.kind === 'house' ? 0.5 : 0.28}
                    style={{
                      cursor:
                        activeTab === 'site-review' && canvasTool === 'select'
                          ? 'pointer'
                          : undefined,
                    }}
                    onClick={(e) => {
                      if (activeTab === 'site-review' && canvasTool === 'select') {
                        e.stopPropagation();
                        onSelectPhoto(null);
                        onSelectSiteItem({ kind: 'obstacle', id: obs.id });
                      }
                    }}
                  />
                  {obs.kind === 'house' && (
                    <>
                      <polygon
                        points={obs.points.map((p) => `${p.x},${p.y}`).join(' ')}
                        fill="url(#house-roof-hatch)"
                        pointerEvents="none"
                      />
                      <line
                        x1={obs.points[0].x + 2}
                        y1={(obs.points[0].y + obs.points[2].y) / 2}
                        x2={obs.points[1].x - 2}
                        y2={(obs.points[0].y + obs.points[2].y) / 2}
                        stroke="#8B918B"
                        strokeWidth={0.25}
                        strokeDasharray="1.5 0.8"
                        pointerEvents="none"
                      />
                    </>
                  )}
                  {(obs.kind === 'house' || obs.kind === 'porch' || obs.kind === 'hardscape') && (
                    <text
                      x={c.x}
                      y={c.y + 0.5}
                      textAnchor="middle"
                      fontSize={obs.kind === 'house' ? 1.85 : 1.28}
                      fontWeight={obs.kind === 'house' ? 600 : 500}
                      fill={labelColor}
                      paintOrder="stroke"
                      stroke={fill}
                      strokeWidth={0.45}
                      pointerEvents="none"
                    >
                      {obs.name}
                      {obs.heightFt > 0 && activeTab !== 'planting'
                        ? ` (${formatLength(obs.heightFt, units, 0)})`
                        : ''}
                    </text>
                  )}

                  {isSelectedObs && canvasTool === 'select' && (
                    <g>
                      {obs.points.map((pt, idx) => {
                        const next = obs.points[(idx + 1) % obs.points.length];
                        const mx = (pt.x + next.x) / 2;
                        const my = (pt.y + next.y) / 2;
                        return (
                          <React.Fragment key={`${obs.id}-v-${idx}`}>
                            <g
                              transform={`translate(${mx}, ${my})`}
                              style={{ cursor: 'copy' }}
                              onClick={(e) => {
                                e.stopPropagation();
                                onInsertObstacleVertex(obs.id, idx, { x: mx, y: my });
                              }}
                            >
                              <circle r={0.9} fill="#F7F5EE" stroke="var(--accent)" strokeWidth={0.22} opacity={0.92} />
                              <line x1={-0.42} y1={0} x2={0.42} y2={0} stroke="var(--accent)" strokeWidth={0.22} />
                              <line x1={0} y1={-0.42} x2={0} y2={0.42} stroke="var(--accent)" strokeWidth={0.22} />
                            </g>
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={1.2}
                              fill="var(--accent)"
                              stroke="#F7F5EE"
                              strokeWidth={0.32}
                              style={{ cursor: 'move' }}
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                svgRef.current?.setPointerCapture(e.pointerId);
                                setDrag({ type: 'obs-vertex', obstacleId: obs.id, index: idx });
                              }}
                            />
                          </React.Fragment>
                        );
                      })}
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* LAYER 8: EXISTING TREES & SHRUBS (Locked wireframe in Sun/Planting; unlocked & draggable in Site Review!) */}
        {(aiCleaned || activeTab !== 'site-review') && (
          <g
            className="existing-features"
            pointerEvents={activeTab === 'site-review' && canvasTool === 'select' ? 'auto' : 'none'}
          >
            {site.existingFeatures.map((feat) => {
              const status = scenario.featureStatuses[feat.id] ?? 'Keep';
              const isRemoved = status === 'Remove';
              const isSelectedFeat =
                activeTab === 'site-review' &&
                selectedSiteItem?.kind === 'existing' &&
                selectedSiteItem.id === feat.id;
              const isUnlocked = activeTab === 'site-review' && canvasTool === 'select';
              const nearTop = feat.center.y - feat.canopyRadiusFt < 10;
              const nearLeft = feat.center.x < 16;
              const labelY = nearTop ? feat.canopyRadiusFt + 2.0 : -feat.canopyRadiusFt - 1.0;
              const labelX = nearLeft ? -feat.canopyRadiusFt + 2 : 0;
              const anchor = nearLeft ? 'start' : 'middle';

              const featColor = feat.color ?? theme.canvas.fixedTreeStroke;
              const featLabelColor = feat.color ?? theme.canvas.fixedTreeText;
              return (
                <g
                  key={feat.id}
                  transform={`translate(${feat.center.x}, ${feat.center.y})`}
                  opacity={isRemoved && activeTab !== 'site-review' ? 0.36 : 1}
                  style={{ cursor: isUnlocked ? 'grab' : undefined }}
                  onPointerDown={(e) => {
                    if (isUnlocked) {
                      e.stopPropagation();
                      onSelectPhoto(null);
                      onSelectSiteItem({ kind: 'existing', id: feat.id });
                      svgRef.current?.setPointerCapture(e.pointerId);
                      setDrag({ type: 'existing-feature', featureId: feat.id });
                    }
                  }}
                >
                  <circle
                    r={feat.canopyRadiusFt}
                    fill={
                      isRemoved && activeTab !== 'site-review'
                        ? 'none'
                        : feat.color
                          ? feat.color
                          : 'url(#fixed-tree-hatch)'
                    }
                    fillOpacity={feat.color ? 0.1 : 1}
                    stroke={
                      isSelectedFeat
                        ? 'var(--accent)'
                        : isRemoved && activeTab !== 'site-review'
                          ? '#C85A44'
                          : featColor
                    }
                    strokeWidth={isSelectedFeat ? 0.55 : 0.34}
                    strokeDasharray={isSelectedFeat ? undefined : isRemoved ? '1.2 1.2' : '2.4 1.2'}
                  />
                  <circle
                    r={feat.trunkRadiusFt}
                    fill={isSelectedFeat ? 'var(--accent)' : isRemoved ? 'none' : theme.canvas.lawn}
                    stroke={isSelectedFeat ? '#FFFFFF' : isRemoved ? '#C85A44' : featColor}
                    strokeWidth={0.3}
                  />
                  {!isSelectedFeat && (
                    <>
                      <line
                        x1={-feat.trunkRadiusFt * 0.7}
                        y1={0}
                        x2={feat.trunkRadiusFt * 0.7}
                        y2={0}
                        stroke={isRemoved ? '#C85A44' : featColor}
                        strokeWidth={0.22}
                      />
                      <line
                        x1={0}
                        y1={-feat.trunkRadiusFt * 0.7}
                        x2={0}
                        y2={feat.trunkRadiusFt * 0.7}
                        stroke={isRemoved ? '#C85A44' : featColor}
                        strokeWidth={0.22}
                      />
                    </>
                  )}

                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor={anchor}
                    fontSize={feat.stratum === 'Tree' ? 1.25 : 1.0}
                    fontStyle="italic"
                    fontWeight={isSelectedFeat ? 700 : 500}
                    fill={
                      isSelectedFeat
                        ? 'var(--accent)'
                        : isRemoved && activeTab !== 'site-review'
                          ? '#C85A44'
                          : featLabelColor
                    }
                    paintOrder="stroke"
                    stroke={theme.canvas.labelHalo}
                    strokeWidth={0.42}
                  >
                    {activeTab === 'site-review'
                      ? `${feat.name.replace(/^Existing\s+/i, '')} (Editable)`
                      : isRemoved
                        ? `× ${feat.name.replace(/^Existing\s+/i, '')} (Removed)`
                        : `${feat.name.replace(/^Existing\s+/i, '')} · Fixed`}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* LAYER 9: MOVABLE, SELECTABLE, COLOR-CODED PLANT PLACEMENTS */}
        {activeTab !== 'site-review' && (
          <g className="plant-placements">
            {activeTab === 'planting' &&
              selectedPlacement &&
              selectedDiag?.violations
                .filter((v) => v.kind === 'spacing' && v.relatedPlacementId)
                .map((v) => {
                  const other = scenario.plantPlacements.find(
                    (p) => p.id === v.relatedPlacementId,
                  );
                  if (!other) return null;
                  return (
                    <line
                      key={v.id}
                      x1={selectedPlacement.x}
                      y1={selectedPlacement.y}
                      x2={other.x}
                      y2={other.y}
                      stroke="#C84B31"
                      strokeWidth={0.36}
                      strokeDasharray="0.9 0.55"
                      pointerEvents="none"
                    />
                  );
                })}

            {sortedPlacements.map((pl) => {
              const species = speciesById.get(pl.speciesId);
              if (!species) return null;
              const diag = diagnostics[pl.id];
              const warningCount =
                diag?.violations.filter((v) => v.severity === 'warning').length ?? 0;
              const hasMixedSunOnly =
                warningCount === 0 &&
                Boolean(diag?.violations.some((v) => v.kind === 'mixed-sun'));

              const isSelected = selectedPlacementId === pl.id && activeTab === 'planting';
              const isHovered = hoveredPlant?.id === pl.id && activeTab === 'planting';
              const isInteractive = activeTab === 'planting' && canvasTool === 'select';

              const matureR = species.matureWidthFt / 2;
              const displayR =
                growthStage === 'mature' ? matureR : species.yearOneWidthFt / 2;
              const { fill: fillColor, stroke: strokeColor } = getPlantColor(
                species,
                plantColorMode,
                theme,
              );

              const badgeAngle = -Math.PI / 4;
              const bx = Math.cos(badgeAngle) * displayR;
              const by = Math.sin(badgeAngle) * displayR;

              return (
                <g
                  key={pl.id}
                  transform={`translate(${pl.x}, ${pl.y})`}
                  opacity={activeTab === 'sun-beds' ? 0.42 : 1}
                  filter={activeTab === 'planting' ? 'url(#plant-lift)' : undefined}
                  style={{
                    cursor: isInteractive
                      ? drag?.type === 'placement' && drag.placementId === pl.id
                        ? 'grabbing'
                        : 'grab'
                      : undefined,
                  }}
                  onPointerEnter={(e) => {
                    if (activeTab === 'planting') updateHoveredPlantPos(pl.id, e);
                  }}
                  onPointerMove={(e) => {
                    if (activeTab === 'planting' && !drag) updateHoveredPlantPos(pl.id, e);
                  }}
                  onPointerLeave={() => {
                    if (hoveredPlant?.id === pl.id) setHoveredPlant(null);
                  }}
                  onPointerDown={(e) => {
                    if (isInteractive) {
                      e.stopPropagation();
                      onSelectPlacement(pl.id);
                      setHoveredPlant(null);
                      svgRef.current?.setPointerCapture(e.pointerId);
                      setDrag({ type: 'placement', placementId: pl.id });
                    }
                  }}
                >
                  {(isSelected || isHovered) && (
                    <circle
                      r={displayR + 0.55}
                      fill="none"
                      stroke={isSelected ? '#1C3429' : '#B85D3B'}
                      strokeWidth={isSelected ? 0.45 : 0.34}
                      opacity={0.95}
                    />
                  )}

                  {growthStage === 'year1' && (
                    <circle
                      r={matureR}
                      fill="none"
                      stroke={strokeColor}
                      strokeWidth={0.18}
                      strokeDasharray="0.65 0.55"
                      opacity={0.55}
                    />
                  )}

                  {/* Crisp outer halo + vibrant color-coded movable token */}
                  <circle
                    r={displayR}
                    fill={fillColor}
                    fillOpacity={species.stratum === 'Tree' ? 0.36 : 0.84}
                    stroke={theme.canvas.plantHalo}
                    strokeWidth={0.34}
                  />
                  <circle
                    r={displayR}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={isSelected ? 0.36 : 0.22}
                  />

                  <circle
                    r={Math.max(0.25, displayR * 0.76)}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeWidth={0.14}
                    strokeDasharray={species.foliage === 'Evergreen' ? undefined : '0.7 0.45'}
                    opacity={0.62}
                  />

                  {activeTab === 'planting' && (
                    <text
                      y={0.36}
                      textAnchor="middle"
                      fontSize={displayR >= 1.35 ? 1.05 : 0.82}
                      fontWeight={700}
                      fill="#FFFFFF"
                      paintOrder="stroke"
                      stroke={strokeColor}
                      strokeWidth={0.32}
                      fontFamily="JetBrains Mono, monospace"
                      pointerEvents="none"
                    >
                      {species.code}
                    </text>
                  )}

                  {activeTab === 'planting' && warningCount > 0 && (isSelected || isHovered) && (
                    <circle
                      r={matureR + 0.28}
                      fill="none"
                      stroke="#C84B31"
                      strokeWidth={0.32}
                      strokeDasharray="0.85 0.5"
                      pointerEvents="none"
                    />
                  )}

                  {/* Compact rim status dot (full warnings appear on hover!) */}
                  {activeTab === 'planting' && warningCount > 0 && (
                    <g transform={`translate(${bx}, ${by})`} pointerEvents="none">
                      <circle r={0.72} fill="#C84B31" stroke="#FFFFFF" strokeWidth={0.22} />
                      <text
                        y={0.34}
                        textAnchor="middle"
                        fontSize={0.95}
                        fontWeight={800}
                        fill="#FFFFFF"
                      >
                        !
                      </text>
                    </g>
                  )}

                  {activeTab === 'planting' && hasMixedSunOnly && (
                    <g transform={`translate(${bx}, ${by})`} pointerEvents="none">
                      <circle r={0.65} fill="#2B7A8C" stroke="#FFFFFF" strokeWidth={0.2} />
                      <text
                        y={0.32}
                        textAnchor="middle"
                        fontSize={0.85}
                        fontWeight={800}
                        fill="#FFFFFF"
                      >
                        i
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* LAYER 10: Draft Bed / Cutout Polygon in Progress */}
        {draftPoints.length > 0 && (
          <g pointerEvents="none">
            <polyline
              points={[...draftPoints, ...(hoverPt ? [hoverPt] : [])]
                .map((p) => `${p.x},${p.y}`)
                .join(' ')}
              fill="rgba(184, 93, 59, 0.16)"
              stroke="#B85D3B"
              strokeWidth={0.4}
              strokeDasharray="1.2 0.7"
            />
            {draftPoints.map((pt, i) => (
              <circle
                key={i}
                cx={pt.x}
                cy={pt.y}
                r={i === 0 ? 1.3 : 0.85}
                fill={i === 0 ? '#1C3429' : '#B85D3B'}
                stroke="#F7F5EE"
                strokeWidth={0.25}
              />
            ))}
          </g>
        )}

        {/* LAYER 11: Site Photo Pins & Directional FOV Cones (Site Review) */}
        {activeTab === 'site-review' && (
          <g className="photo-pins">
            {site.sitePhotos.map((photo, idx) => {
              const isSelected = selectedPhotoId === photo.id;
              const halfFov = (photo.fovDeg / 2) * (Math.PI / 180);
              const headingRad = ((photo.headingDeg - 90) * Math.PI) / 180;
              const coneLen = isSelected ? 15 : 9;
              const x1 = photo.position.x + Math.cos(headingRad - halfFov) * coneLen;
              const y1 = photo.position.y + Math.sin(headingRad - halfFov) * coneLen;
              const x2 = photo.position.x + Math.cos(headingRad + halfFov) * coneLen;
              const y2 = photo.position.y + Math.sin(headingRad + halfFov) * coneLen;

              return (
                <g
                  key={photo.id}
                  style={{ cursor: 'grab' }}
                  onPointerDown={(e) => {
                    if (canvasTool === 'select') {
                      e.stopPropagation();
                      onSelectSiteItem(null);
                      onSelectPhoto(photo.id);
                      svgRef.current?.setPointerCapture(e.pointerId);
                      setDrag({ type: 'photo-pin', photoId: photo.id });
                    }
                  }}
                >
                  <polygon
                    points={`${photo.position.x},${photo.position.y} ${x1},${y1} ${x2},${y2}`}
                    fill={isSelected ? '#B85D3B' : '#2C5C48'}
                    fillOpacity={isSelected ? 0.3 : 0.16}
                    stroke={isSelected ? '#B85D3B' : '#2C5C48'}
                    strokeWidth={0.2}
                    strokeDasharray="0.8 0.5"
                  />
                  <circle
                    cx={photo.position.x}
                    cy={photo.position.y}
                    r={isSelected ? 2.4 : 2.0}
                    fill={isSelected ? '#B85D3B' : '#1C3429'}
                    stroke="#F7F5EE"
                    strokeWidth={0.35}
                  />
                  <text
                    x={photo.position.x}
                    y={photo.position.y + 0.7}
                    textAnchor="middle"
                    fontSize={1.8}
                    fontWeight={700}
                    fill="#F7F5EE"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {idx + 1}
                  </text>
                </g>
              );
            })}
          </g>
        )}

        {/* LAYER 12: 2-Point Scale Calibration Ruler (Site Review) */}
        {activeTab === 'site-review' && showCalibrationRuler && (
          <g className="calibration-ruler">
            <line
              x1={site.calibration.p1.x}
              y1={site.calibration.p1.y}
              x2={site.calibration.p2.x}
              y2={site.calibration.p2.y}
              stroke="#B85D3B"
              strokeWidth={0.5}
              strokeDasharray="1.8 0.8"
            />
            <rect
              x={(site.calibration.p1.x + site.calibration.p2.x) / 2 - 7}
              y={(site.calibration.p1.y + site.calibration.p2.y) / 2 - 2.9}
              width={14}
              height={3.2}
              rx={0.7}
              fill="#1C3429"
            />
            <text
              x={(site.calibration.p1.x + site.calibration.p2.x) / 2}
              y={(site.calibration.p1.y + site.calibration.p2.y) / 2 - 0.8}
              textAnchor="middle"
              fontSize={1.7}
              fontWeight={600}
              fill="#F7F5EE"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatLength(site.calibration.knownDistanceFt, units, 0)}
            </text>
            {(['p1', 'p2'] as const).map((which) => {
              const pt = site.calibration[which];
              return (
                <circle
                  key={which}
                  cx={pt.x}
                  cy={pt.y}
                  r={1.55}
                  fill="#B85D3B"
                  stroke="#F7F5EE"
                  strokeWidth={0.4}
                  style={{ cursor: 'move' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    svgRef.current?.setPointerCapture(e.pointerId);
                    setDrag({ type: 'cal', which });
                  }}
                />
              );
            })}
          </g>
        )}

        {/* LAYER 13: Interactive Cursors */}
        {hoverPt && activeTab === 'sun-beds' && canvasTool === 'sun-brush' && (
          <g pointerEvents="none" transform={`translate(${hoverPt.x}, ${hoverPt.y})`}>
            <circle
              r={brushRadiusFt}
              fill="rgba(232, 197, 71, 0.25)"
              stroke="#1C3429"
              strokeWidth={0.35}
              strokeDasharray="1 0.6"
            />
            <text
              y={0.5}
              textAnchor="middle"
              fontSize={1.6}
              fontWeight={700}
              fill="#1C3429"
              fontFamily="JetBrains Mono, monospace"
            >
              {brushHours.toFixed(1)}h
            </text>
          </g>
        )}

        {hoverPt && activeTab === 'planting' && canvasTool === 'place-plant' && armedSpecies && (
          <g
            pointerEvents="none"
            transform={`translate(${maybeSnap(hoverPt, 0.5).x}, ${maybeSnap(hoverPt, 0.5).y})`}
          >
            <circle
              r={armedSpecies.matureWidthFt / 2}
              fill={getPlantColor(armedSpecies, plantColorMode).fill}
              fillOpacity={0.45}
              stroke="#1C3429"
              strokeWidth={0.35}
              strokeDasharray="0.9 0.5"
            />
            <circle r={0.3} fill="#1C3429" />
            <text
              y={-armedSpecies.matureWidthFt / 2 - 0.8}
              textAnchor="middle"
              fontSize={1.45}
              fontWeight={700}
              fill="#1C3429"
              paintOrder="stroke"
              stroke="#F7F5EE"
              strokeWidth={0.35}
              fontFamily="JetBrains Mono, monospace"
            >
              {armedSpecies.code} · {sampleSunAtPoint(sunMap, hoverPt.x, hoverPt.y).toFixed(1)}h
            </text>
          </g>
        )}
      </svg>

      {/* ON-HOVER PLANT DIAGNOSTIC & WARNING TOOLTIP */}
      {hoveredPlant && hoveredSpecies && hoveredDiag && (
        <div
          className="plant-hover-tooltip"
          style={{
            left: Math.min(
              hoveredPlant.x + 18,
              (shellRef.current?.clientWidth ?? 900) - 295,
            ),
            top: Math.max(
              14,
              Math.min(
                hoveredPlant.y - 16,
                (shellRef.current?.clientHeight ?? 650) - 210,
              ),
            ),
          }}
        >
          <div className="tooltip-head">
            <span
              className="species-dot"
              style={{ backgroundColor: getPlantColor(hoveredSpecies, plantColorMode, theme).fill }}
            />
            <div>
              <strong>{hoveredSpecies.commonName}</strong>
              <small>
                {hoveredSpecies.stratum} · {formatLength(hoveredSpecies.matureWidthFt, units, 1)} W · ☀{' '}
                {hoveredDiag.sunExposure.avgHours.toFixed(1)}h ({hoveredDiag.sunExposure.primaryBand})
              </small>
            </div>
          </div>

          {hoveredDiag.violations.length === 0 ? (
            <div className="tooltip-diag ok">
              <CheckCircle2 size={13} />
              <span>Sun, spacing &amp; clearances look great</span>
            </div>
          ) : (
            <div className="tooltip-diag-list">
              {hoveredDiag.violations.map((v) => (
                <div
                  key={v.id}
                  className={v.severity === 'warning' ? 'tooltip-diag warn' : 'tooltip-diag info'}
                >
                  {v.severity === 'warning' ? <AlertTriangle size={13} /> : <Info size={13} />}
                  <span>{v.message}</span>
                </div>
              ))}
            </div>
          )}

          <div className="tooltip-foot">Click to edit · Drag to move</div>
        </div>
      )}

      {/* Top-Right Compass North Rose Overlay */}
      <div className="compass-overlay" aria-label={`Compass North ${site.northAngleDeg} degrees clockwise`}>
        <svg viewBox="0 0 64 64" width="48" height="48">
          <circle cx="32" cy="32" r="28" fill={theme.canvas.backdrop} fillOpacity="0.92" stroke={theme.canvas.lotStroke} strokeWidth="1.5" />
          <g transform={`rotate(${site.northAngleDeg} 32 32)`}>
            <polygon points="32,8 37,32 32,27 27,32" fill="var(--accent)" />
            <polygon points="32,56 37,32 32,37 27,32" fill={theme.canvas.gridMajor} />
            <text x="32" y="21" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
              N
            </text>
          </g>
        </svg>
        <span className="compass-deg">{site.northAngleDeg}°</span>
      </div>

      {/* Bottom-Right Zoom HUD */}
      <div className="zoom-hud" role="group" aria-label="Canvas zoom controls">
        <button type="button" onClick={() => setZoom((z) => Math.min(4, z * 1.2))} aria-label="Zoom in">
          <Plus size={15} />
        </button>
        <span className="zoom-pct">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.max(0.65, z / 1.2))} aria-label="Zoom out">
          <Minus size={15} />
        </button>
        <button type="button" onClick={resetView} aria-label="Fit lot to view" title="Fit property">
          <Maximize2 size={14} />
        </button>
      </div>
    </div>
  );
};
