import React from 'react';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type { Point, PropertySurvey, UnitSystem } from '../../types/domain';
import type { ViewBox } from '../../engine/viewport';
import { FT_TO_M } from '../../utils/units';

export interface GridAndSurveyLayerProps {
  lotBoundary: readonly Point[];
  lotWidthFt: number;
  lotHeightFt: number;
  viewBox: ViewBox;
  units: UnitSystem;
  propertySurvey?: PropertySurvey;
  surveyAssetUrl?: string;
  showSurveyUnderlay?: boolean;
}

function pointsToAttr(points: readonly Point[]): string {
  return points.map((p) => `${p.x},${p.y}`).join(' ');
}

export const GridAndSurveyLayer: React.FC<GridAndSurveyLayerProps> = ({
  lotBoundary,
  lotWidthFt,
  lotHeightFt,
  viewBox,
  units,
  propertySurvey,
  surveyAssetUrl,
  showSurveyUnderlay = false,
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;

  // Calibrated Coordinate Grid spacing:
  // Imperial: 2 ft minor, 10 ft major; Metric: 1 m minor, 5 m major (converted to feet world units)
  const minorStepFt = units === 'imperial' ? 2 : 1 / FT_TO_M;
  const majorStepFt = units === 'imperial' ? 10 : 5 / FT_TO_M;
  const unitLabel = units === 'imperial' ? 'ft' : 'm';

  const startX = Math.floor(viewBox.x / minorStepFt) * minorStepFt;
  const endX = Math.ceil((viewBox.x + viewBox.width) / minorStepFt) * minorStepFt;
  const startY = Math.floor(viewBox.y / minorStepFt) * minorStepFt;
  const endY = Math.ceil((viewBox.y + viewBox.height) / minorStepFt) * minorStepFt;

  const verticalLines: { x: number; isMajor: boolean }[] = [];
  for (let i = Math.round(startX / minorStepFt); i <= Math.round(endX / minorStepFt); i++) {
    const x = i * minorStepFt;
    const isMajor = i % 5 === 0;
    verticalLines.push({ x, isMajor });
  }

  const horizontalLines: { y: number; isMajor: boolean }[] = [];
  for (let i = Math.round(startY / minorStepFt); i <= Math.round(endY / minorStepFt); i++) {
    const y = i * minorStepFt;
    const isMajor = i % 5 === 0;
    horizontalLines.push({ y, isMajor });
  }

  const majorTicksX: { x: number; label: string }[] = [];
  const startMajorX = Math.ceil(0 / majorStepFt);
  const endMajorX = Math.floor(lotWidthFt / majorStepFt);
  for (let k = startMajorX; k <= endMajorX; k++) {
    const val = units === 'imperial' ? k * 10 : k * 5;
    majorTicksX.push({ x: k * majorStepFt, label: `${val}${unitLabel}` });
  }

  const majorTicksY: { y: number; label: string }[] = [];
  const startMajorY = Math.ceil(0 / majorStepFt);
  const endMajorY = Math.floor(lotHeightFt / majorStepFt);
  for (let k = startMajorY; k <= endMajorY; k++) {
    const val = units === 'imperial' ? k * 10 : k * 5;
    majorTicksY.push({ y: k * majorStepFt, label: `${val}${unitLabel}` });
  }

  return (
    <g data-layer="grid-and-survey">
      {/* Outer Botanical Linen canvas backdrop */}
      <rect
        x={viewBox.x - 40}
        y={viewBox.y - 40}
        width={viewBox.width + 80}
        height={viewBox.height + 80}
        fill={canvas.backdrop}
      />

      {/* Property lot lawn fill */}
      {lotBoundary.length >= 3 && (
        <polygon points={pointsToAttr(lotBoundary)} fill={canvas.lawn} />
      )}

      {/* Toggleable Property Survey underlay (Site Review) */}
      {showSurveyUnderlay && propertySurvey?.visible && surveyAssetUrl && (
        <image
          data-layer="property-survey-underlay"
          href={surveyAssetUrl}
          x={0}
          y={0}
          width={lotWidthFt}
          height={lotHeightFt}
          preserveAspectRatio="xMidYMid meet"
          opacity={propertySurvey.opacity}
          pointerEvents="none"
        />
      )}

      {/* Minor Coordinate Grid lines */}
      <g stroke={canvas.gridMinor} strokeWidth={0.06} strokeOpacity={0.35} pointerEvents="none">
        {verticalLines
          .filter((l) => !l.isMajor)
          .map((l, idx) => (
            <line key={`vx-${idx}`} x1={l.x} y1={viewBox.y - 20} x2={l.x} y2={viewBox.y + viewBox.height + 20} />
          ))}
        {horizontalLines
          .filter((l) => !l.isMajor)
          .map((l, idx) => (
            <line key={`hy-${idx}`} x1={viewBox.x - 20} y1={l.y} x2={viewBox.x + viewBox.width + 20} y2={l.y} />
          ))}
      </g>

      {/* Major Coordinate Grid lines */}
      <g stroke={canvas.gridMajor} strokeWidth={0.12} strokeOpacity={0.48} pointerEvents="none">
        {verticalLines
          .filter((l) => l.isMajor)
          .map((l, idx) => (
            <line key={`MVx-${idx}`} x1={l.x} y1={viewBox.y - 20} x2={l.x} y2={viewBox.y + viewBox.height + 20} />
          ))}
        {horizontalLines
          .filter((l) => l.isMajor)
          .map((l, idx) => (
            <line key={`MHy-${idx}`} x1={viewBox.x - 20} y1={l.y} x2={viewBox.x + viewBox.width + 20} y2={l.y} />
          ))}
      </g>

      {/* Calibrated axis tick labels */}
      <g
        fill={canvas.gridLabel}
        fontFamily="var(--font-mono)"
        fontSize={1.55}
        fontWeight={500}
        pointerEvents="none"
      >
        {majorTicksX.map((t) => (
          <text
            key={`tx-${t.x}`}
            x={t.x + 0.6}
            y={2.4}
            paintOrder="stroke"
            stroke={canvas.labelHalo}
            strokeWidth={0.35}
          >
            {t.label}
          </text>
        ))}
        {majorTicksY
          .filter((t) => t.y > 0)
          .map((t) => (
            <text
              key={`ty-${t.y}`}
              x={0.6}
              y={t.y - 0.6}
              paintOrder="stroke"
              stroke={canvas.labelHalo}
              strokeWidth={0.35}
            >
              {t.label}
            </text>
          ))}
      </g>
    </g>
  );
};
