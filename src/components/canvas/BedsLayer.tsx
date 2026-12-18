import React from 'react';
import {
  bedAreaSqFt,
  bedToSvgPath,
  polygonCentroid,
  sampleBedOutline,
} from '../../engine/geometry';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type {
  CanvasTool,
  GardenBed,
  Point,
  UnitSystem,
  WorkflowTab,
} from '../../types/domain';
import { formatArea } from '../../utils/units';

export interface BedsLayerProps {
  gardenBeds: readonly GardenBed[];
  selectedBedId: string | null;
  activeTab: WorkflowTab;
  canvasTool: CanvasTool;
  units: UnitSystem;
  showAreaLabels?: boolean;
  hoveredBedId?: string | null;
  onSelectBed: (bedId: string) => void;
}

export const BedsLayer: React.FC<BedsLayerProps> = ({
  gardenBeds,
  selectedBedId,
  activeTab,
  canvasTool,
  units,
  showAreaLabels = false,
  hoveredBedId = null,
  onSelectBed,
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;
  const canSelect = activeTab === 'sun-beds' && canvasTool === 'select';

  return (
    <g data-layer="garden-beds" pointerEvents={canSelect ? 'auto' : 'none'}>
      <defs>
        <pattern
          id="mulch-stipple"
          width="3.2"
          height="3.2"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="0.7" cy="0.9" r="0.18" fill={canvas.bedStroke} fillOpacity={0.22} />
          <circle cx="2.2" cy="1.7" r="0.22" fill={canvas.bedStroke} fillOpacity={0.18} />
          <circle cx="1.3" cy="2.6" r="0.16" fill={canvas.bedStroke} fillOpacity={0.2} />
        </pattern>
      </defs>

      {gardenBeds.map((bed) => {
        const isSelected = activeTab === 'sun-beds' && selectedBedId === bed.id;
        const pathD = bedToSvgPath(bed.vertices, bed.cutouts);
        if (!pathD) return null;

        const sampled = sampleBedOutline(bed.vertices);
        const centroid = polygonCentroid(sampled.length > 0 ? sampled : bed.vertices);
        const area = bedAreaSqFt(bed);

        return (
          <g key={bed.id} data-bed-id={bed.id}>
            <path
              d={pathD}
              fill={canvas.bedFill}
              fillOpacity={0.52}
              fillRule="evenodd"
              stroke={isSelected ? 'var(--accent)' : canvas.bedStroke}
              strokeWidth={isSelected ? 0.58 : 0.34}
              style={{ cursor: canSelect ? 'pointer' : undefined }}
              onPointerDown={(e) => {
                if (canSelect) {
                  e.stopPropagation();
                  onSelectBed(bed.id);
                }
              }}
            />
            <path
              d={pathD}
              fill="url(#mulch-stipple)"
              fillRule="evenodd"
              pointerEvents="none"
            />

            {(showAreaLabels || isSelected || hoveredBedId === bed.id) && (
              <g pointerEvents="none">
                <text
                  x={centroid.x}
                  y={centroid.y - 0.55}
                  textAnchor="middle"
                  fontSize={1.45}
                  fontWeight={700}
                  fill="#3B2B1C"
                  paintOrder="stroke"
                  stroke={canvas.labelHalo}
                  strokeWidth={0.45}
                >
                  {bed.name}
                </text>
                <text
                  x={centroid.x}
                  y={centroid.y + 1.25}
                  textAnchor="middle"
                  fontSize={1.15}
                  fontWeight={600}
                  fontFamily="var(--font-mono)"
                  fill="#5E4631"
                  paintOrder="stroke"
                  stroke={canvas.labelHalo}
                  strokeWidth={0.4}
                >
                  {formatArea(area, units)}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
};

export interface BedHandlesLayerProps {
  selectedBed: GardenBed | null;
  activeTab: WorkflowTab;
  canvasTool: CanvasTool;
  draftPoints: readonly Point[];
  hoverWorld: Point | null;
  activeVertexIndex: number | null;
  onStartVertexDrag: (bedId: string, index: number, e: React.PointerEvent) => void;
  onInsertBedVertex: (bedId: string, afterIndex: number, point: Point) => void;
  onDeleteBedVertex: (bedId: string, index: number) => void;
  onStartCutoutDrag: (
    bedId: string,
    cutoutIndex: number,
    vertexIndex: number,
    e: React.PointerEvent,
  ) => void;
  onDeleteBedCutout: (bedId: string, cutoutIndex: number) => void;
}

export const BedHandlesLayer: React.FC<BedHandlesLayerProps> = ({
  selectedBed,
  activeTab,
  canvasTool,
  draftPoints,
  hoverWorld,
  activeVertexIndex,
  onStartVertexDrag,
  onInsertBedVertex,
  onDeleteBedVertex,
  onStartCutoutDrag,
  onDeleteBedCutout,
}) => {
  if (activeTab !== 'sun-beds') return null;

  const isDrawing = canvasTool === 'draw-bed' || canvasTool === 'draw-cutout';

  return (
    <g data-layer="bed-handles">
      {/* Editable vertex, midpoint (+), and cutout handles for the selected Garden Bed */}
      {selectedBed && canvasTool === 'select' && (
        <g data-layer="selected-bed-handles">
          {/* Cutout outlines & draggable corner handles */}
          {selectedBed.cutouts.map((cutout, cIdx) => {
            if (cutout.length < 3) return null;
            return (
              <g key={`cutout-${cIdx}`}>
                <polygon
                  points={cutout.map((p) => `${p.x},${p.y}`).join(' ')}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={0.28}
                  strokeDasharray="1.1 0.7"
                  pointerEvents="none"
                />
                {cutout.map((pt, vIdx) => (
                  <rect
                    key={`cutout-${cIdx}-v-${vIdx}`}
                    x={pt.x - 0.85}
                    y={pt.y - 0.85}
                    width={1.7}
                    height={1.7}
                    fill="#F7F5EE"
                    stroke="var(--accent)"
                    strokeWidth={0.28}
                    style={{ cursor: 'move' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Cutout ${cIdx + 1} corner ${vIdx + 1}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartCutoutDrag(selectedBed.id, cIdx, vIdx, e);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onDeleteBedCutout(selectedBed.id, cIdx);
                    }}
                  />
                ))}
              </g>
            );
          })}

          {/* Edge (+) midpoint handles and outer vertex handles */}
          {selectedBed.vertices.map((v, idx) => {
            const next = selectedBed.vertices[(idx + 1) % selectedBed.vertices.length]!;
            const mx = (v.x + next.x) / 2;
            const my = (v.y + next.y) / 2;
            const isActive = activeVertexIndex === idx;

            return (
              <React.Fragment key={`bed-v-${idx}`}>
                {/* Edge (+) midpoint insert handle */}
                <g
                  transform={`translate(${mx}, ${my})`}
                  style={{ cursor: 'copy' }}
                  role="button"
                  tabIndex={0}
                  aria-label={`Insert vertex on edge ${idx + 1}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onInsertBedVertex(selectedBed.id, idx, { x: mx, y: my });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onInsertBedVertex(selectedBed.id, idx, { x: mx, y: my });
                    }
                  }}
                >
                  <circle
                    r={0.95}
                    fill="#F7F5EE"
                    stroke="#B85D3B"
                    strokeWidth={0.22}
                    opacity={0.92}
                  />
                  <line x1={-0.45} y1={0} x2={0.45} y2={0} stroke="#B85D3B" strokeWidth={0.22} />
                  <line x1={0} y1={-0.45} x2={0} y2={0.45} stroke="#B85D3B" strokeWidth={0.22} />
                </g>

                {/* Outer vertex handle: circle = smooth curved, square = sharp straight */}
                {v.smooth ? (
                  <circle
                    cx={v.x}
                    cy={v.y}
                    r={isActive ? 1.45 : 1.2}
                    fill="#B85D3B"
                    stroke={isActive ? '#1C3429' : '#F7F5EE'}
                    strokeWidth={isActive ? 0.38 : 0.32}
                    style={{ cursor: 'move' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Bed vertex ${idx + 1} (curved)`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartVertexDrag(selectedBed.id, idx, e);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onDeleteBedVertex(selectedBed.id, idx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Delete' || e.key === 'Backspace') {
                        e.preventDefault();
                        onDeleteBedVertex(selectedBed.id, idx);
                      }
                    }}
                  />
                ) : (
                  <rect
                    x={v.x - (isActive ? 1.25 : 1.05)}
                    y={v.y - (isActive ? 1.25 : 1.05)}
                    width={isActive ? 2.5 : 2.1}
                    height={isActive ? 2.5 : 2.1}
                    fill="#1C3429"
                    stroke={isActive ? '#B85D3B' : '#F7F5EE'}
                    strokeWidth={isActive ? 0.38 : 0.32}
                    style={{ cursor: 'move' }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Bed vertex ${idx + 1} (sharp)`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      onStartVertexDrag(selectedBed.id, idx, e);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onDeleteBedVertex(selectedBed.id, idx);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Delete' || e.key === 'Backspace') {
                        e.preventDefault();
                        onDeleteBedVertex(selectedBed.id, idx);
                      }
                    }}
                  />
                )}
              </React.Fragment>
            );
          })}
        </g>
      )}

      {/* Draft polygon preview for new bed or cutout */}
      {isDrawing && draftPoints.length > 0 && (
        <g data-layer="draft-polygon" pointerEvents="none">
          <polyline
            points={[
              ...draftPoints,
              ...(hoverWorld ? [hoverWorld] : []),
            ]
              .map((p) => `${p.x},${p.y}`)
              .join(' ')}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={0.4}
            strokeDasharray="1.4 0.9"
          />
          {draftPoints.length >= 3 && (
            <polygon
              points={draftPoints.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={canvasTool === 'draw-cutout' ? '#FFFFFF' : 'var(--accent)'}
              fillOpacity={canvasTool === 'draw-cutout' ? 0.35 : 0.16}
              stroke="none"
            />
          )}
          {draftPoints.map((pt, idx) => (
            <circle
              key={`draft-${idx}`}
              cx={pt.x}
              cy={pt.y}
              r={idx === 0 ? 1.1 : 0.85}
              fill={idx === 0 ? 'var(--accent)' : '#F7F5EE'}
              stroke={idx === 0 ? '#FFFFFF' : 'var(--accent)'}
              strokeWidth={0.28}
            />
          ))}
          {draftPoints.length >= 3 && draftPoints[0] && (
            <circle
              cx={draftPoints[0].x}
              cy={draftPoints[0].y}
              r={2.2}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={0.24}
              strokeDasharray="0.7 0.5"
            />
          )}
        </g>
      )}
    </g>
  );
};
