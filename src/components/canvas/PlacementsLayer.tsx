import React from 'react';
import { STRATUM_ORDER } from '../../data/plantCatalog';
import { pointInBed } from '../../engine/geometry';
import { evaluateCanopySunExposure } from '../../engine/solarEngine';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type {
  ClearanceSettings,
  GardenBed,
  PlacementDiagnostics,
  PlantColorMode,
  PlantPlacement,
  PlantSpecies,
  Point,
  SunMapGrid,
  ViolationSeverity,
  WorkflowTab,
} from '../../types/domain';
import { getPlantColor } from '../../utils/plantColors';

export type CanopyViewMode = 'mature' | 'year-1';

export interface PlacementsLayerProps {
  placements: readonly PlantPlacement[];
  gardenBeds: readonly GardenBed[];
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  diagnosticsById: Readonly<Record<string, PlacementDiagnostics>>;
  clearanceSettings?: ClearanceSettings;
  colorMode: PlantColorMode;
  canopyViewMode: CanopyViewMode;
  activeTab: WorkflowTab;
  showPlantLabels?: boolean;
  hoveredPlacementId?: string | null;
  selectedPlacementId: string | null;
  draggingPlacementId: string | null;
  armedSpecies: PlantSpecies | null;
  hoverWorld: Point | null;
  sunMapGrid?: SunMapGrid;
  onStartPlacementDrag: (placementId: string, e: React.PointerEvent<SVGGElement>) => void;
  onHoverPlacement: (placementId: string | null, clientX: number, clientY: number) => void;
}

export const PlacementsLayer: React.FC<PlacementsLayerProps> = React.memo(({
  placements,
  gardenBeds,
  speciesMap,
  diagnosticsById,
  clearanceSettings,
  colorMode,
  canopyViewMode,
  activeTab,
  showPlantLabels = false,
  hoveredPlacementId = null,
  selectedPlacementId,
  draggingPlacementId,
  armedSpecies,
  hoverWorld,
  sunMapGrid,
  onStartPlacementDrag,
  onHoverPlacement,
}) => {
  if (activeTab === 'site-review') return null;

  const { canvas } = BOTANICAL_ATLAS_THEME;
  const interactive = activeTab === 'planting';

  const sortedPlacements = [...placements].sort((a, b) => {
    const spA = speciesMap.get(a.speciesId);
    const spB = speciesMap.get(b.speciesId);
    const orderA = spA ? STRATUM_ORDER[spA.stratum] : 99;
    const orderB = spB ? STRATUM_ORDER[spB.stratum] : 99;
    return orderA - orderB;
  });

  const placementById = new Map(placements.map((p) => [p.id, p]));
  const selectedPlacement = selectedPlacementId
    ? placementById.get(selectedPlacementId)
    : undefined;
  const selectedDiagnostics = selectedPlacement
    ? diagnosticsById[selectedPlacement.id]
    : undefined;

  const violationTargets: { other: PlantPlacement; severity: ViolationSeverity }[] = [];
  if (interactive && selectedPlacement && selectedDiagnostics) {
    const seen = new Map<string, number>();
    for (const v of selectedDiagnostics.violations) {
      if (v.kind === 'spacing' && v.relatedPlacementId) {
        const existingIdx = seen.get(v.relatedPlacementId);
        if (existingIdx !== undefined) {
          const existing = violationTargets[existingIdx];
          if (existing && v.severity === 'warning') {
            existing.severity = 'warning';
          }
          continue;
        }
        const other = placementById.get(v.relatedPlacementId);
        if (other) {
          seen.set(v.relatedPlacementId, violationTargets.length);
          violationTargets.push({ other, severity: v.severity });
        }
      }
    }
  }

  return (
    <g
      data-layer="plant-placements"
      opacity={interactive ? 1 : 0.72}
      pointerEvents={interactive ? 'auto' : 'none'}
    >
      {sortedPlacements.map((pl) => {
        const species = speciesMap.get(pl.speciesId);
        if (!species) return null;

        const matureRadius = Math.max(0.45, species.matureWidthFt / 2);
        const yearOneRadius = Math.max(0.32, species.yearOneWidthFt / 2);
        const displayRadius = canopyViewMode === 'year-1' ? yearOneRadius : matureRadius;
        const swatch = getPlantColor(species, colorMode);
        const isTree = species.stratum === 'Tree';
        const isSelected = interactive && selectedPlacementId === pl.id;
        const isHovered = hoveredPlacementId === pl.id;
        const showLabel = showPlantLabels || isSelected || isHovered;
        const isDragging = draggingPlacementId === pl.id;
        const diag = diagnosticsById[pl.id];
        const hasWarning = diag?.violations.some((v) => v.severity === 'warning') ?? false;
        const hasInfo = !hasWarning && (diag?.violations.some((v) => v.severity === 'info') ?? false);
        const activeBufferFt =
          clearanceSettings && !pl.allowOverhang
            ? Math.max(
                clearanceSettings.foundationBufferFt,
                isTree ? 0 : clearanceSettings.hardscapeBufferFt,
                clearanceSettings.lotLineBufferFt,
              )
            : 0;
        const showBufferRing = (isSelected || isHovered) && activeBufferFt > 0;

        const badgeAngle = -Math.PI / 4;
        const badgeR = Math.max(displayRadius, 0.75);
        const badgeX = pl.x + Math.cos(badgeAngle) * badgeR;
        const badgeY = pl.y + Math.sin(badgeAngle) * badgeR;

        return (
          <g
            key={pl.id}
            data-placement-id={pl.id}
            style={{
              cursor: interactive ? (isDragging ? 'grabbing' : 'grab') : undefined,
            }}
            onPointerDown={(e) => {
              if (!interactive) return;
              onStartPlacementDrag(pl.id, e);
            }}
            onPointerEnter={(e) => {
              if (!interactive) return;
              onHoverPlacement(pl.id, e.clientX, e.clientY);
            }}
            onPointerMove={(e) => {
              if (!interactive) return;
              onHoverPlacement(pl.id, e.clientX, e.clientY);
            }}
            onPointerLeave={() => {
              if (!interactive) return;
              onHoverPlacement(null, 0, 0);
            }}
          >
            {/* Year 1 mode dashed mature outer footprint */}
            {canopyViewMode === 'year-1' && (
              <circle
                data-year1-ring="true"
                cx={pl.x}
                cy={pl.y}
                r={matureRadius}
                fill={swatch.fill}
                fillOpacity={0.08}
                stroke={swatch.stroke}
                strokeOpacity={0.55}
                strokeWidth={0.22}
                strokeDasharray="0.9 0.7"
                pointerEvents="none"
              />
            )}

            {/* Lightweight soft ground shadow behind movable placement */}
            <circle
              cx={pl.x}
              cy={pl.y + 0.25}
              r={displayRadius + 0.08}
              fill="#1C3429"
              fillOpacity={0.14}
              pointerEvents="none"
            />

            {/* Tight white outer halo hugging the true canopy edge */}
            <circle
              cx={pl.x}
              cy={pl.y}
              r={displayRadius + 0.08}
              fill="none"
              stroke={canvas.plantHalo}
              strokeWidth={0.22}
              pointerEvents="none"
            />

            {/* Subtle dashed clearance/buffer ring on hover or selection */}
            {showBufferRing && (
              <circle
                data-clearance-ring="true"
                cx={pl.x}
                cy={pl.y}
                r={matureRadius + activeBufferFt}
                fill="none"
                stroke="#6B7280"
                strokeOpacity={0.55}
                strokeWidth={0.18}
                strokeDasharray="0.7 0.55"
                pointerEvents="none"
              />
            )}

            {/* Main canopy symbol */}
            <circle
              cx={pl.x}
              cy={pl.y}
              r={displayRadius}
              fill={swatch.fill}
              fillOpacity={isTree ? 0.36 : 0.84}
              stroke={isSelected ? 'var(--accent)' : swatch.stroke}
              strokeWidth={isSelected ? 0.55 : 0.28}
            />

            {/* Evergreen (solid) vs Deciduous (dashed) inner structural ring */}
            {displayRadius >= 0.7 && (
              <circle
                cx={pl.x}
                cy={pl.y}
                r={Math.max(0.28, displayRadius * 0.72)}
                fill="none"
                stroke={isTree ? swatch.stroke : swatch.textColor}
                strokeOpacity={isTree ? 0.45 : 0.38}
                strokeWidth={0.14}
                strokeDasharray={species.foliage === 'Deciduous' ? '0.6 0.45' : undefined}
                pointerEvents="none"
              />
            )}

            {/* Selection accent ring */}
            {isSelected && (
              <circle
                cx={pl.x}
                cy={pl.y}
                r={displayRadius + 0.38}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={0.28}
                strokeDasharray="1.1 0.6"
                pointerEvents="none"
              />
            )}

            {/* 3-letter architectural species code */}
            {showLabel && (
              <text
                x={pl.x}
                y={pl.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily="var(--font-mono)"
                fontSize={Math.max(0.7, Math.min(1.25, displayRadius * 0.62))}
                fontWeight={700}
                fill={isTree ? '#0C4223' : swatch.textColor}
                paintOrder={isTree ? 'stroke' : undefined}
                stroke={isTree ? '#FFFFFF' : undefined}
                strokeWidth={isTree ? 0.32 : undefined}
                pointerEvents="none"
              >
                {species.code}
              </text>
            )}

            {/* Non-blocking soft warning (!) or mixed-sun info (i) rim badge */}
            {(hasWarning || hasInfo) && (
              <g pointerEvents="none" data-badge={hasWarning ? 'warning' : 'info'}>
                <circle
                  cx={badgeX}
                  cy={badgeY}
                  r={0.68}
                  fill={hasWarning ? '#D44527' : '#1A65B0'}
                  stroke="#FFFFFF"
                  strokeWidth={0.22}
                />
                <text
                  x={badgeX}
                  y={badgeY}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fill="#FFFFFF"
                  fontSize={0.85}
                  fontWeight={800}
                >
                  {hasWarning ? '!' : 'i'}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Dashed violation connector lines when a placement with spacing violations is selected */}
      {selectedPlacement &&
        violationTargets.map(({ other, severity }) => (
          <line
            key={`violation-${selectedPlacement.id}-${other.id}`}
            data-violation-line="true"
            data-violation-severity={severity}
            x1={selectedPlacement.x}
            y1={selectedPlacement.y}
            x2={other.x}
            y2={other.y}
            stroke={severity === 'warning' ? '#D44527' : '#2563EB'}
            strokeWidth={0.36}
            strokeDasharray="1.1 0.7"
            pointerEvents="none"
          />
        ))}

      {/* Live armed-plant ghost preview with mature canopy & Canopy Sun Exposure */}
      {interactive && armedSpecies && hoverWorld && (
        <g data-layer="armed-plant-ghost" pointerEvents="none">
          {(() => {
            const matureR = Math.max(0.5, armedSpecies.matureWidthFt / 2);
            const yearOneR = Math.max(0.35, armedSpecies.yearOneWidthFt / 2);
            const insideBed = gardenBeds.some((b) => pointInBed(hoverWorld, b));
            const placementAllowed = armedSpecies.stratum === 'Tree' || insideBed;
            const sunExp = sunMapGrid
              ? evaluateCanopySunExposure(sunMapGrid, hoverWorld, armedSpecies.matureWidthFt)
              : null;
            const ringColor = placementAllowed ? '#1B7A43' : '#D44527';

            return (
              <>
                <circle
                  cx={hoverWorld.x}
                  cy={hoverWorld.y}
                  r={matureR}
                  fill={ringColor}
                  fillOpacity={0.18}
                  stroke={ringColor}
                  strokeWidth={0.32}
                  strokeDasharray="1.1 0.7"
                />
                {canopyViewMode === 'year-1' && (
                  <circle
                    cx={hoverWorld.x}
                    cy={hoverWorld.y}
                    r={yearOneR}
                    fill={ringColor}
                    fillOpacity={0.34}
                    stroke="#FFFFFF"
                    strokeWidth={0.25}
                  />
                )}
                <text
                  x={hoverWorld.x}
                  y={hoverWorld.y - matureR - 1.0}
                  textAnchor="middle"
                  fontSize={1.2}
                  fontWeight={700}
                  fontFamily="var(--font-mono)"
                  fill={placementAllowed ? '#10542C' : '#9E260E'}
                  paintOrder="stroke"
                  stroke="#FFFFFF"
                  strokeWidth={0.4}
                >
                  {armedSpecies.code}
                  {sunExp ? ` · ${sunExp.avgHours.toFixed(1)}h ${sunExp.primaryBand}` : ''}
                </text>
              </>
            );
          })()}
        </g>
      )}
    </g>
  );
});
