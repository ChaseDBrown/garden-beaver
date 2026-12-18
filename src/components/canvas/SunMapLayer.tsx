import React, { useId, useMemo } from 'react';
import { sunHoursToRgba } from '../../engine/solarEngine';
import type { Point, SunDisplayMode, SunMapGrid, SunTimeframe } from '../../types/domain';

export interface SunMapLayerProps {
  grid: SunMapGrid;
  lotBoundary: readonly Point[];
  displayMode: SunDisplayMode;
  timeframe: SunTimeframe;
  opacity: number;
}

function buildSunMapDataUrl(grid: SunMapGrid, displayMode: SunDisplayMode): string | null {
  if (typeof document === 'undefined') return null;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = grid.widthCells;
  canvas.height = grid.heightCells;
  const ctx = canvas.getContext?.('2d');
  if (!ctx) return null;

  const imgData = ctx.createImageData(grid.widthCells, grid.heightCells);
  const data = imgData.data;
  for (let i = 0; i < grid.hours.length; i++) {
    const [r, g, b, a] = sunHoursToRgba(grid.hours[i] ?? 0, displayMode, 225);
    const offset = i * 4;
    data[offset] = r;
    data[offset + 1] = g;
    data[offset + 2] = b;
    data[offset + 3] = a;
  }
  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
}

export const SunMapLayer: React.FC<SunMapLayerProps> = React.memo(({
  grid,
  lotBoundary,
  displayMode,
  timeframe,
  opacity,
}) => {
  const clipId = useId();
  const dataUrl = useMemo(() => buildSunMapDataUrl(grid, displayMode), [grid, displayMode]);

  const widthFt = grid.widthCells * grid.cellSizeFt;
  const heightFt = grid.heightCells * grid.cellSizeFt;
  const hasClip = lotBoundary.length >= 3;

  return (
    <g
      data-layer="sun-map"
      data-mode={displayMode}
      data-timeframe={timeframe}
      opacity={opacity}
      pointerEvents="none"
    >
      {hasClip && (
        <defs>
          <clipPath id={clipId}>
            <polygon points={lotBoundary.map((p) => `${p.x},${p.y}`).join(' ')} />
          </clipPath>
        </defs>
      )}
      {dataUrl && (
        <image
          data-testid="sun-map-image"
          x={0}
          y={0}
          width={widthFt}
          height={heightFt}
          href={dataUrl}
          preserveAspectRatio="none"
          clipPath={hasClip ? `url(#${clipId})` : undefined}
        />
      )}
    </g>
  );
});
