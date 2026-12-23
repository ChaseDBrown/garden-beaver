import React from 'react';
import { pointsToAttr } from '../../engine/geometry';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type { Point, PropertySurvey, UnitSystem } from '../../types/domain';
import type { ViewBox } from '../../engine/canvasInteraction';
import { FT_TO_M } from '../../utils/units';

export interface GridAndSurveyLayerProps {
  lotBoundary: readonly Point[];
  lotWidthFt: number;
  lotHeightFt: number;
  viewBox: ViewBox;
  units: UnitSystem;
  gridStepFt?: number;
  worldUnitsPerPixel?: number;
  showGrid?: boolean;
  propertySurvey?: PropertySurvey;
  surveyAssetUrl?: string;
  showSurveyUnderlay?: boolean;
  surveyComparisonMode?: 'overlay' | 'original-survey' | 'extracted-base';
}

function formatGridTickLabel(value: number, unitLabel: string): string {
  const rounded = Number(value.toFixed(2));
  return `${Object.is(rounded, -0) ? 0 : rounded}${unitLabel}`;
}

export const GridAndSurveyLayer: React.FC<GridAndSurveyLayerProps> = React.memo(({
  lotBoundary,
  lotWidthFt,
  lotHeightFt,
  viewBox,
  units,
  gridStepFt,
  worldUnitsPerPixel,
  showGrid = true,
  propertySurvey,
  surveyAssetUrl,
  showSurveyUnderlay = false,
  surveyComparisonMode = 'overlay',
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;

  // Calibrated Coordinate Grid spacing (adaptive multiplier for large lots):
  const defaultMinorStepFt = units === 'imperial' ? 2 : 1 / FT_TO_M;
  const baseMinorStepFt =
    gridStepFt !== undefined && Number.isFinite(gridStepFt) && gridStepFt > 0
      ? gridStepFt
      : defaultMinorStepFt;
  const unitLabel = units === 'imperial' ? 'ft' : 'm';

  const maxSpan = Math.max(1, viewBox.width, viewBox.height);
  const multipliers = [1, 2, 5, 10, 20, 50, 100];
  const hasPixelScale =
    worldUnitsPerPixel !== undefined &&
    Number.isFinite(worldUnitsPerPixel) &&
    worldUnitsPerPixel > 0;
  const MIN_CELL_PX = 4;
  const MAX_GRID_LINES_FALLBACK = 300;
  const stepMult =
    multipliers.find((m) =>
      hasPixelScale
        ? (baseMinorStepFt * m) / worldUnitsPerPixel >= MIN_CELL_PX
        : maxSpan / (baseMinorStepFt * m) <= MAX_GRID_LINES_FALLBACK,
    ) ?? 100;

  const minorStepFt = baseMinorStepFt * stepMult;
  const majorStepFt = minorStepFt * 5;
  const strokeScale = Math.max(1, maxSpan / 240);

  let minorPath = '';
  let majorPath = '';
  const majorTicksX: { x: number; label: string }[] = [];
  const majorTicksY: { y: number; label: string }[] = [];

  if (showGrid) {
    const startX = Math.floor(viewBox.x / minorStepFt) * minorStepFt;
    const endX = Math.ceil((viewBox.x + viewBox.width) / minorStepFt) * minorStepFt;
    const startY = Math.floor(viewBox.y / minorStepFt) * minorStepFt;
    const endY = Math.ceil((viewBox.y + viewBox.height) / minorStepFt) * minorStepFt;

    const yMin = viewBox.y - 20 * strokeScale;
    const yMax = viewBox.y + viewBox.height + 20 * strokeScale;
    const xMin = viewBox.x - 20 * strokeScale;
    const xMax = viewBox.x + viewBox.width + 20 * strokeScale;

    for (let i = Math.round(startX / minorStepFt); i <= Math.round(endX / minorStepFt); i++) {
      const x = i * minorStepFt;
      const seg = `M${x} ${yMin}V${yMax}`;
      if (i % 5 === 0) {
        majorPath += seg;
      } else {
        minorPath += seg;
      }
    }
    for (let i = Math.round(startY / minorStepFt); i <= Math.round(endY / minorStepFt); i++) {
      const y = i * minorStepFt;
      const seg = `M${xMin} ${y}H${xMax}`;
      if (i % 5 === 0) {
        majorPath += seg;
      } else {
        minorPath += seg;
      }
    }

    const majorDisplayStep =
      units === 'imperial' ? majorStepFt : majorStepFt * FT_TO_M;

    const startMajorX = Math.ceil(0 / majorStepFt);
    const endMajorX = Math.floor(lotWidthFt / majorStepFt);
    for (let k = startMajorX; k <= endMajorX; k++) {
      majorTicksX.push({
        x: k * majorStepFt,
        label: formatGridTickLabel(k * majorDisplayStep, unitLabel),
      });
    }

    const startMajorY = Math.ceil(0 / majorStepFt);
    const endMajorY = Math.floor(lotHeightFt / majorStepFt);
    for (let k = startMajorY; k <= endMajorY; k++) {
      majorTicksY.push({
        y: k * majorStepFt,
        label: formatGridTickLabel(k * majorDisplayStep, unitLabel),
      });
    }
  }

  return (
    <g data-layer="grid-and-survey">
      {/* Outer Botanical Linen canvas backdrop */}
      <rect
        x={viewBox.x - 40 * strokeScale}
        y={viewBox.y - 40 * strokeScale}
        width={viewBox.width + 80 * strokeScale}
        height={viewBox.height + 80 * strokeScale}
        fill={canvas.backdrop}
      />

      {/* Property lot lawn fill */}
      {lotBoundary.length >= 3 && (
        <polygon points={pointsToAttr(lotBoundary)} fill={canvas.lawn} />
      )}

      {/* Toggleable Property Survey underlay (Site Review) */}
      {showSurveyUnderlay && propertySurvey?.visible && surveyAssetUrl && (() => {
        const useAlignedUnderlay =
          surveyComparisonMode === 'overlay' &&
          propertySurvey.underlayWidthFt !== undefined &&
          propertySurvey.underlayHeightFt !== undefined;
        return (
          <image
            data-layer="property-survey-underlay"
            href={surveyAssetUrl}
            x={useAlignedUnderlay ? (propertySurvey.underlayOffsetXFt ?? 0) : 0}
            y={useAlignedUnderlay ? (propertySurvey.underlayOffsetYFt ?? 0) : 0}
            width={useAlignedUnderlay ? propertySurvey.underlayWidthFt! : lotWidthFt}
            height={useAlignedUnderlay ? propertySurvey.underlayHeightFt! : lotHeightFt}
            preserveAspectRatio="xMidYMid meet"
            opacity={propertySurvey.opacity}
            pointerEvents="none"
          />
        );
      })()}

      {/* Minor Coordinate Grid lines */}
      {minorPath && (
        <path
          d={minorPath}
          fill="none"
          stroke={canvas.gridMinor}
          strokeWidth={0.06 * strokeScale}
          strokeOpacity={0.35}
          pointerEvents="none"
        />
      )}

      {/* Major Coordinate Grid lines */}
      {majorPath && (
        <path
          d={majorPath}
          fill="none"
          stroke={canvas.gridMajor}
          strokeWidth={0.12 * strokeScale}
          strokeOpacity={0.48}
          pointerEvents="none"
        />
      )}

      {/* Calibrated axis tick labels */}
      {showGrid && (
        <g
          fill={canvas.gridLabel}
          fontFamily="var(--font-mono)"
          fontSize={1.55 * strokeScale}
          fontWeight={500}
          pointerEvents="none"
        >
          {majorTicksX.map((t) => (
            <text
              key={`tx-${t.x}`}
              x={t.x + 0.6 * strokeScale}
              y={2.4 * strokeScale}
              paintOrder="stroke"
              stroke={canvas.labelHalo}
              strokeWidth={0.35 * strokeScale}
            >
              {t.label}
            </text>
          ))}
          {majorTicksY
            .filter((t) => t.y > 0)
            .map((t) => (
              <text
                key={`ty-${t.y}`}
                x={0.6 * strokeScale}
                y={t.y - 0.6 * strokeScale}
                paintOrder="stroke"
                stroke={canvas.labelHalo}
                strokeWidth={0.35 * strokeScale}
              >
                {t.label}
              </text>
            ))}
        </g>
      )}
    </g>
  );
});
