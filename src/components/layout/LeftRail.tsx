import React from 'react';
import { CheckCircle2, Flower2, HelpCircle, Leaf, Map as MapIcon, Sun } from 'lucide-react';
import type { UnitSystem, WorkflowTab } from '../../types/domain';

export interface LeftRailProps {
  activeTab: WorkflowTab;
  siteReviewComplete: boolean;
  units: UnitSystem;
  onSelectTab: (tab: WorkflowTab) => void;
  onToggleUnits: () => void;
  onOpenHelp?: () => void;
}

export const LeftRail: React.FC<LeftRailProps> = ({
  activeTab,
  siteReviewComplete,
  units,
  onSelectTab,
  onToggleUnits,
  onOpenHelp,
}) => {
  return (
    <aside className="left-rail" data-hud="left-rail" aria-label="Workspace navigation rail">
      <div className="brand-mark" title="GardenBeaver">
        <Leaf size={18} aria-hidden="true" />
      </div>

      <nav className="rail-nav" aria-label="Primary workspace modes">
        {!siteReviewComplete && (
          <button
            type="button"
            className={activeTab === 'site-review' ? 'rail-btn active' : 'rail-btn'}
            onClick={() => onSelectTab('site-review')}
            aria-pressed={activeTab === 'site-review'}
            title="Site Review"
          >
            <MapIcon size={18} aria-hidden="true" />
            <span>Site</span>
          </button>
        )}

        <button
          type="button"
          className={activeTab === 'sun-beds' ? 'rail-btn active' : 'rail-btn'}
          onClick={() => onSelectTab('sun-beds')}
          aria-pressed={activeTab === 'sun-beds'}
          title="Sun Map & Garden Beds"
        >
          <Sun size={18} aria-hidden="true" />
          <span>Sun</span>
        </button>

        <button
          type="button"
          className={activeTab === 'planting' ? 'rail-btn active' : 'rail-btn'}
          onClick={() => onSelectTab('planting')}
          aria-pressed={activeTab === 'planting'}
          title="Plant Placement"
        >
          <Flower2 size={18} aria-hidden="true" />
          <span>Plants</span>
        </button>
      </nav>

      <div className="rail-bottom">
        {siteReviewComplete && (
          <button
            type="button"
            className={activeTab === 'site-review' ? 'rail-util active' : 'rail-util'}
            onClick={() => onSelectTab(activeTab === 'site-review' ? 'sun-beds' : 'site-review')}
            aria-pressed={activeTab === 'site-review'}
            title="Site Review (Completed)"
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Site</span>
          </button>
        )}

        {onOpenHelp && (
          <button
            type="button"
            className="rail-util"
            onClick={onOpenHelp}
            aria-label="Open Welcome & Quick Tour"
            title="Welcome & Quick Tour"
          >
            <HelpCircle size={15} aria-hidden="true" />
            <span>Help</span>
          </button>
        )}

        <button
          type="button"
          className="rail-util unit-pill mono-val"
          onClick={onToggleUnits}
          aria-label={`Switch measurement units (currently ${
            units === 'imperial' ? 'Imperial ft/in' : 'Metric m/cm'
          })`}
          title="Switch Imperial (ft/in) / Metric (m/cm)"
        >
          {units === 'imperial' ? 'ft' : 'm'}
        </button>
      </div>
    </aside>
  );
};
