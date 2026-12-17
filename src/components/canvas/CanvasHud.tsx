import React from 'react';
import { Maximize2, Minus, Plus } from 'lucide-react';
import { BOTANICAL_ATLAS_THEME } from '../../theme/botanicalAtlas';

export interface CompassRoseProps {
  northAngleDeg: number;
}

export const CompassRose: React.FC<CompassRoseProps> = ({ northAngleDeg }) => {
  const { canvas } = BOTANICAL_ATLAS_THEME;
  return (
    <div
      className="compass-overlay"
      data-hud="compass-rose"
      aria-label={`Compass North ${northAngleDeg} degrees clockwise`}
    >
      <svg
        viewBox="0 0 64 64"
        width="48"
        height="48"
        role="img"
        aria-label={`North arrow rotated ${northAngleDeg} degrees clockwise`}
      >
        <circle
          cx="32"
          cy="32"
          r="28"
          fill={canvas.backdrop}
          fillOpacity="0.94"
          stroke={canvas.lotStroke}
          strokeWidth="1.5"
        />
        <g transform={`rotate(${northAngleDeg} 32 32)`}>
          <polygon points="32,8 37,32 32,27 27,32" fill="var(--accent)" />
          <polygon points="32,56 37,32 32,37 27,32" fill={canvas.gridMajor} />
          <text
            x="32"
            y="21"
            textAnchor="middle"
            fontSize="9"
            fontWeight="700"
            fill="var(--ink-primary)"
            fontFamily="var(--font-mono)"
          >
            N
          </text>
        </g>
      </svg>
      <span className="compass-deg">{northAngleDeg}°</span>
    </div>
  );
};

export interface ZoomHudProps {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToView: () => void;
}

export const ZoomHud: React.FC<ZoomHudProps> = ({
  zoom,
  onZoomIn,
  onZoomOut,
  onFitToView,
}) => {
  return (
    <div className="zoom-hud" data-hud="zoom-hud" role="group" aria-label="Canvas zoom controls">
      <button type="button" onClick={onZoomIn} aria-label="Zoom in" title="Zoom in">
        <Plus size={15} aria-hidden="true" />
      </button>
      <span className="zoom-pct" aria-live="off">
        {Math.round(zoom * 100)}%
      </span>
      <button type="button" onClick={onZoomOut} aria-label="Zoom out" title="Zoom out">
        <Minus size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onFitToView}
        aria-label="Fit property to view"
        title="Fit property to view"
      >
        <Maximize2 size={14} aria-hidden="true" />
      </button>
    </div>
  );
};
