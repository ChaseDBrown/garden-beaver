import React from 'react';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';
import type { SitePhoto } from '../../types/domain';

export interface SitePhotosLayerProps {
  sitePhotos: readonly SitePhoto[];
  selectedPhotoId: string | null;
  worldUnitsPerPixel?: number;
  onSelectPhoto: (photoId: string) => void;
  onPinPointerDown: (photoId: string, e: React.PointerEvent<SVGGElement>) => void;
}

const DEG_TO_RAD = Math.PI / 180;

function buildFovConePath(
  cx: number,
  cy: number,
  headingDeg: number,
  fovDeg: number,
  radiusFt: number,
): string {
  const halfFov = Math.max(12, Math.min(60, fovDeg / 2));
  const startRad = (headingDeg - halfFov) * DEG_TO_RAD;
  const endRad = (headingDeg + halfFov) * DEG_TO_RAD;

  const x1 = cx + Math.sin(startRad) * radiusFt;
  const y1 = cy - Math.cos(startRad) * radiusFt;
  const x2 = cx + Math.sin(endRad) * radiusFt;
  const y2 = cy - Math.cos(endRad) * radiusFt;

  const largeArc = halfFov * 2 > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radiusFt} ${radiusFt} 0 ${largeArc} 1 ${x2} ${y2} Z`;
}

export const SitePhotosLayer: React.FC<SitePhotosLayerProps> = ({
  sitePhotos,
  selectedPhotoId,
  worldUnitsPerPixel = 0.15,
  onSelectPhoto,
  onPinPointerDown,
}) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;
  const scale = Math.max(0.04, Math.min(2.5, worldUnitsPerPixel));
  const hitRadius = 16 * scale;
  const pinRadiusBase = 11 * scale;
  const pinRadiusSelected = 13 * scale;
  const fontSize = 9.5 * scale;
  const strokeWidth = 2.4 * scale;
  const stemLen = 22 * scale;
  const coneRadius = Math.max(8, Math.min(40, 80 * scale));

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
        const dirX = photo.position.x + Math.sin(headingRad) * stemLen;
        const dirY = photo.position.y - Math.cos(headingRad) * stemLen;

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
          </g>
        );
      })}
    </g>
  );
};
