import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import type { PlacementDiagnostics, PlantSpecies } from '../../types/domain';

export interface PlantHoverTooltipProps {
  species: PlantSpecies;
  diagnostics: PlacementDiagnostics | undefined;
  clientX: number;
  clientY: number;
  containerRect: DOMRect | null;
}

export const PlantHoverTooltip: React.FC<PlantHoverTooltipProps> = ({
  species,
  diagnostics,
  clientX,
  clientY,
  containerRect,
}) => {
  const width = 280;
  const approxHeight = 140;
  const leftOffset = containerRect ? clientX - containerRect.left + 14 : 16;
  const topOffset = containerRect ? clientY - containerRect.top + 14 : 16;

  const clampedLeft = containerRect
    ? Math.max(8, Math.min(containerRect.width - width - 8, leftOffset))
    : leftOffset;
  const clampedTop = containerRect
    ? Math.max(8, Math.min(containerRect.height - approxHeight - 8, topOffset))
    : topOffset;

  const violations = diagnostics?.violations ?? [];

  return (
    <div
      className="plant-hover-tooltip"
      data-hud="hover-tooltip"
      style={{ left: clampedLeft, top: clampedTop }}
      role="status"
    >
      <div className="tooltip-head">
        <strong>{species.commonName}</strong>
        <span className="mono-val tooltip-code">{species.code}</span>
      </div>
      <div className="tooltip-sub">
        {species.stratum} ·{' '}
        {diagnostics
          ? `${diagnostics.sunExposure.avgHours.toFixed(1)}h (${diagnostics.sunExposure.primaryBand})`
          : ''}
      </div>

      {violations.length === 0 ? (
        <div className="tooltip-row ok">
          <CheckCircle2 size={12} aria-hidden="true" />
          <span>Clear — no Clearance Violations</span>
        </div>
      ) : (
        <ul className="tooltip-violations">
          {violations.slice(0, 3).map((v) => (
            <li key={v.id} className={v.severity === 'warning' ? 'warn' : 'info'}>
              {v.severity === 'warning' ? (
                <AlertTriangle size={12} aria-hidden="true" />
              ) : (
                <Info size={12} aria-hidden="true" />
              )}
              <span>{v.message}</span>
            </li>
          ))}
          {violations.length > 3 && (
            <li className="info">+{violations.length - 3} more — click to inspect</li>
          )}
        </ul>
      )}
    </div>
  );
};
