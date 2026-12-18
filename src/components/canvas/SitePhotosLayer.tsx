import React from 'react';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type { SitePhoto } from '../../types/domain';
import { normalizeDegrees } from '../../utils/exif';
import { HandleCenterDot } from './HandleMarks';
import { getHandleFillOpacity, getHandleStrokeOpacity } from './handleStyles';

export interface SitePhotosLayerProps {
  sitePhotos: readonly SitePhoto[];
  selectedPhotoId: string | null;
  rotatingPhotoId?: string | null;
  worldUnitsPerPixel?: number;
  onSelectPhoto: (photoId: string) => void;
  onPinPointerDown: (photoId: string, e: React.PointerEvent<SVGGElement>) => void;
  onRotatePointerDown?: (photoId: string, e: React.PointerEvent<SVGElement>) => void;
  onNudgeHeading?: (photoId: string, deltaDeg: number) => void;
}

const DEG_TO_RAD = Math.PI / 180;

function computeFovEndpoints(
  cx: number,
  cy: number,
  headingDeg: number,
  fovDeg: number,
  radiusFt: number,
) {
  const halfFov = Math.max(12, Math.min(60, fovDeg / 2));
  const startRad = (headingDeg - halfFov) * DEG_TO_RAD;
  const endRad = (headingDeg + halfFov) * DEG_TO_RAD;

  const x1 = cx + Math.sin(startRad) * radiusFt;
  const y1 = cy - Math.cos(startRad) * radiusFt;
  const x2 = cx + Math.sin(endRad) * radiusFt;
  const y2 = cy - Math.cos(endRad) * radiusFt;
  const largeArc = halfFov * 2 > 180 ? 1 : 0;

  return { x1, y1, x2, y2, largeArc };
}

function buildFovConePath(
  cx: number,
  cy: number,
  headingDeg: number,
  fovDeg: number,
  radiusFt: number,
): string {
  const { x1, y1, x2, y2, largeArc } = computeFovEndpoints(
    cx,
    cy,
    headingDeg,
    fovDeg,
    radiusFt,
  );
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radiusFt} ${radiusFt} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

function buildFovArcPath(
  cx: number,
  cy: number,
  headingDeg: number,
  fovDeg: number,
  radiusFt: number,
): string {
  const { x1, y1, x2, y2, largeArc } = computeFovEndpoints(
    cx,
    cy,
    headingDeg,
    fovDeg,
    radiusFt,
  );
  return `M ${x1} ${y1} A ${radiusFt} ${radiusFt} 0 ${largeArc} 1 ${x2} ${y2}`;
}

export const SitePhotosLayer: React.FC<SitePhotosLayerProps> = React.memo(({
  sitePhotos,
  selectedPhotoId,
  rotatingPhotoId = null,
  worldUnitsPerPixel = 0.15,
  onSelectPhoto,
  onPinPointerDown,
  onRotatePointerDown,
  onNudgeHeading,
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;
  const scale = Math.max(0.04, Math.min(2.5, worldUnitsPerPixel));
  const hitRadius = 16 * scale;
  const pinRadiusBase = 11 * scale;
  const pinRadiusSelected = 13 * scale;
  const fontSize = 9.5 * scale;
  const strokeWidth = 2.4 * scale;
  const stemLen = 22 * scale;
  const coneRadius = Math.max(28 * scale, Math.min(40, 80 * scale));
  const knobRadius = 5.5 * scale;

  const orderedEntries = sitePhotos
    .map((photo, index) => ({ photo, index }))
    .sort((a, b) => {
      if (a.photo.id === selectedPhotoId && b.photo.id !== selectedPhotoId) return 1;
      if (b.photo.id === selectedPhotoId && a.photo.id !== selectedPhotoId) return -1;
      return a.index - b.index;
    });

  return (
    <g data-layer="site-photos">
      {orderedEntries.map(({ photo, index }) => {
        const isSelected = photo.id === selectedPhotoId;
        const isRotating = isSelected && rotatingPhotoId === photo.id;
        const pinColor = isSelected
          ? '#b85d3b'
          : photo.exifDetected
            ? '#1a65b0'
            : '#4a5950';
        const coneFill = isSelected
          ? 'rgba(184, 93, 59, 0.28)'
          : photo.exifDetected
            ? 'rgba(26, 101, 176, 0.16)'
            : 'rgba(74, 89, 80, 0.14)';

        const headingRad = photo.headingDeg * DEG_TO_RAD;
        const sinHeading = Math.sin(headingRad);
        const cosHeading = Math.cos(headingRad);
        const dirX = photo.position.x + sinHeading * stemLen;
        const dirY = photo.position.y - cosHeading * stemLen;
        const tipX = photo.position.x + sinHeading * coneRadius;
        const tipY = photo.position.y - cosHeading * coneRadius;
        const arcPath = buildFovArcPath(
          photo.position.x,
          photo.position.y,
          photo.headingDeg,
          photo.fovDeg,
          coneRadius,
        );
        const normalizedHeading = Math.round(normalizeDegrees(photo.headingDeg)) % 360;

        return (
          <g
            key={photo.id}
            data-photo-id={photo.id}
            className="site-photo-pin"
            role="button"
            tabIndex={0}
            aria-label={`Site Photo ${index + 1}: ${photo.title} (${
              photo.exifDetected ? 'EXIF GPS & compass' : 'Manual pin'
            })`}
            aria-pressed={isSelected}
            onClick={(e) => {
              e.stopPropagation();
              onSelectPhoto(photo.id);
            }}
            onPointerDown={(e) => onPinPointerDown(photo.id, e)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelectPhoto(photo.id);
              }
            }}
            style={{ cursor: 'grab' }}
          >
            {/* Directional FOV cone */}
            <path
              d={buildFovConePath(
                photo.position.x,
                photo.position.y,
                photo.headingDeg,
                photo.fovDeg,
                coneRadius,
              )}
              fill={coneFill}
              stroke={pinColor}
              strokeOpacity={isSelected ? 0.65 : 0.35}
              strokeWidth={1.1 * scale}
              strokeDasharray={photo.exifDetected ? undefined : `${5 * scale} ${4 * scale}`}
              pointerEvents="none"
            />

            {/* Short heading vector stem */}
            <line
              x1={photo.position.x}
              y1={photo.position.y}
              x2={dirX}
              y2={dirY}
              stroke={pinColor}
              strokeWidth={2 * scale}
              strokeLinecap="round"
              pointerEvents="none"
            />

            {/* Generous screen-consistent invisible hit target */}
            <circle
              cx={photo.position.x}
              cy={photo.position.y}
              r={hitRadius}
              fill="transparent"
              data-pin-hit-target="true"
            />

            {/* Numbered Site Photo pin marker */}
            <circle
              cx={photo.position.x}
              cy={photo.position.y}
              r={isSelected ? pinRadiusSelected : pinRadiusBase}
              fill={pinColor}
              stroke={canvas.plantHalo}
              strokeWidth={strokeWidth}
            />
            <text
              x={photo.position.x}
              y={photo.position.y}
              textAnchor="middle"
              dominantBaseline="central"
              fill="#ffffff"
              fontFamily="var(--font-mono)"
              fontSize={fontSize}
              fontWeight={700}
              pointerEvents="none"
            >
              {index + 1}
            </text>

            {/* Draggable outer FOV arc border and tip rotation knob when selected */}
            {isSelected && (
              <g data-photo-rotate-controls={photo.id}>
                <path
                  d={arcPath}
                  fill="none"
                  stroke={pinColor}
                  strokeOpacity={getHandleStrokeOpacity(isRotating)}
                  strokeWidth={2 * scale}
                  strokeLinecap="round"
                  pointerEvents="none"
                />
                <path
                  d={arcPath}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14 * scale}
                  strokeLinecap="round"
                  data-photo-rotate-arc={photo.id}
                  style={{ cursor: isRotating ? 'grabbing' : 'grab' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onRotatePointerDown?.(photo.id, e);
                  }}
                  onClick={(e) => e.stopPropagation()}
                />
                <circle
                  cx={tipX}
                  cy={tipY}
                  r={knobRadius}
                  fill="#F7F5EE"
                  fillOpacity={getHandleFillOpacity(isRotating)}
                  stroke={pinColor}
                  strokeOpacity={getHandleStrokeOpacity(isRotating)}
                  strokeWidth={2.2 * scale}
                  pointerEvents="all"
                  data-photo-rotate-handle={photo.id}
                  data-dragging={isRotating ? 'true' : undefined}
                  role="slider"
                  tabIndex={0}
                  aria-label={`Rotate Site Photo ${index + 1} facing direction`}
                  aria-valuemin={0}
                  aria-valuemax={359}
                  aria-valuenow={normalizedHeading}
                  style={{ cursor: isRotating ? 'grabbing' : 'grab' }}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    onRotatePointerDown?.(photo.id, e);
                  }}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                      e.preventDefault();
                      e.stopPropagation();
                      onNudgeHeading?.(photo.id, 1);
                    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                      e.preventDefault();
                      e.stopPropagation();
                      onNudgeHeading?.(photo.id, -1);
                    }
                  }}
                />
                <HandleCenterDot
                  cx={tipX}
                  cy={tipY}
                  color={pinColor}
                  r={1.6 * scale}
                  isDragging={isRotating}
                />
                {isRotating && (
                  <g pointerEvents="none" data-photo-rotate-readout={photo.id}>
                    <rect
                      x={photo.position.x + sinHeading * (coneRadius + 16 * scale) - 16 * scale}
                      y={photo.position.y - cosHeading * (coneRadius + 16 * scale) - 9 * scale}
                      width={32 * scale}
                      height={18 * scale}
                      rx={4 * scale}
                      fill="#1C3429"
                      fillOpacity={0.92}
                    />
                    <text
                      x={photo.position.x + sinHeading * (coneRadius + 16 * scale)}
                      y={photo.position.y - cosHeading * (coneRadius + 16 * scale)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill="#FFFFFF"
                      fontFamily="var(--font-mono)"
                      fontSize={9 * scale}
                      fontWeight={700}
                    >
                      {normalizedHeading}°
                    </text>
                  </g>
                )}
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
});
