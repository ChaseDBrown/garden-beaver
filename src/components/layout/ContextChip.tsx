import React from 'react';
import type { DesignScenario, SiteBase } from '../../types/domain';

export interface ContextChipProps {
  site: SiteBase;
  scenarios: readonly DesignScenario[];
  activeScenarioId: string;
  onSelectScenario: (scenarioId: string) => void;
}

export const ContextChip: React.FC<ContextChipProps> = ({
  site,
  scenarios,
  activeScenarioId,
  onSelectScenario,
}) => {
  return (
    <div className="rail-context-chip" data-hud="context-chip">
      <span className="rail-prop">{site.propertyName}</span>
      <span className="chip-divider" aria-hidden="true" />
      <label htmlFor="active-scenario-select" className="visually-hidden">
        Active Design Scenario
      </label>
      <select
        id="active-scenario-select"
        className="scenario-select"
        value={activeScenarioId}
        onChange={(e) => onSelectScenario(e.target.value)}
      >
        {scenarios.map((scenario) => (
          <option key={scenario.id} value={scenario.id}>
            {scenario.name}
          </option>
        ))}
      </select>
      <span className="zone-badge mono-val" title={`USDA Hardiness Zone ${site.usdaZone}${site.usdaSubzone}`}>
        Z{site.usdaZone}
        {site.usdaSubzone}
      </span>
    </div>
  );
};
