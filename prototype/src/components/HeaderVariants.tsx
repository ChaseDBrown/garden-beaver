import React, { useEffect } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flower2,
  Leaf,
  Map as MapIcon,
  Sun,
} from 'lucide-react';
import { DesignScenario, SiteBase, UnitSystem, WorkflowTab } from '../types';

export type HeaderVariantId = 'A' | 'B' | 'C' | 'D';

export interface HeaderVariantMeta {
  id: HeaderVariantId;
  name: string;
  summary: string;
}

export const HEADER_VARIANTS: HeaderVariantMeta[] = [
  {
    id: 'A',
    name: 'Classic 3-Zone Bar',
    summary: 'Full-width bar · Brand left · Modes center · Scenario & Site Review right',
  },
  {
    id: 'B',
    name: 'Floating Top Islands',
    summary: 'No solid bar · 100% full-bleed map with 3 light glass pills along the top edge',
  },
  {
    id: 'C',
    name: 'Slim 40px Breadcrumb Ribbon',
    summary: 'Compact CAD ribbon · Inline breadcrumb scenario picker · Underline mode tabs',
  },
  {
    id: 'D',
    name: 'Left Vertical Rail',
    summary: 'Slim 56px side icon rail · Zero top bar · Maximizes vertical height for tall lots',
  },
];

export interface HeaderSharedProps {
  site: SiteBase;
  scenarios: DesignScenario[];
  activeScenario: DesignScenario;
  activeTab: WorkflowTab;
  siteReviewComplete: boolean;
  units: UnitSystem;
  onSelectScenario: (id: string) => void;
  onSwitchTab: (tab: WorkflowTab) => void;
  onToggleUnits: () => void;
}

/* ============================================================================
   VARIANT A — Classic 3-Zone Full-Width Bar
   ============================================================================ */
export const HeaderClassic: React.FC<HeaderSharedProps> = ({
  site,
  scenarios,
  activeScenario,
  activeTab,
  siteReviewComplete,
  units,
  onSelectScenario,
  onSwitchTab,
  onToggleUnits,
}) => (
  <header className="topbar">
    <div className="brand-group">
      <div className="brand-mark">
        <Leaf size={17} />
      </div>
      <div>
        <div className="brand-title-row">
          <span className="brand-name">GardenBeaver</span>
        </div>
        <span className="brand-subtitle">
          {site.propertyName} · Zone {site.usdaZone}
          {site.usdaSubzone}
        </span>
      </div>
    </div>

    <nav className="workflow-tabs" aria-label="Primary workspace modes">
      {!siteReviewComplete && (
        <button
          type="button"
          className={activeTab === 'site-review' ? 'wf-tab active' : 'wf-tab'}
          onClick={() => onSwitchTab('site-review')}
        >
          <MapIcon size={15} />
          <span>Site Review</span>
        </button>
      )}
      <button
        type="button"
        className={activeTab === 'sun-beds' ? 'wf-tab active' : 'wf-tab'}
        onClick={() => onSwitchTab('sun-beds')}
      >
        <Sun size={15} />
        <span>Sun &amp; Beds</span>
      </button>
      <button
        type="button"
        className={activeTab === 'planting' ? 'wf-tab active' : 'wf-tab'}
        onClick={() => onSwitchTab('planting')}
      >
        <Flower2 size={15} />
        <span>Planting</span>
      </button>
    </nav>

    <div className="topbar-controls">
      <div className="scenario-picker">
        <label htmlFor="sc-a" className="sr-only">Active Design Scenario</label>
        <select
          id="sc-a"
          value={activeScenario.id}
          onChange={(e) => onSelectScenario(e.target.value)}
        >
          {scenarios.map((sc) => (
            <option key={sc.id} value={sc.id}>
              {sc.name}
            </option>
          ))}
        </select>
      </div>

      {siteReviewComplete && (
        <button
          type="button"
          className={activeTab === 'site-review' ? 'utility-btn active' : 'utility-btn'}
          onClick={() => onSwitchTab(activeTab === 'site-review' ? 'planting' : 'site-review')}
        >
          <CheckCircle2 size={13} /> Site Review
        </button>
      )}

      <button
        type="button"
        className="tool-pill mono-val"
        onClick={onToggleUnits}
        title="Switch Imperial (ft) / Metric (m)"
      >
        {units === 'imperial' ? 'ft' : 'm'}
      </button>
    </div>
  </header>
);

/* ============================================================================
   VARIANT B — Floating Top Islands (No solid header bar — 100% full-bleed map!)
   ============================================================================ */
export const HeaderFloatingIslands: React.FC<HeaderSharedProps> = ({
  site,
  scenarios,
  activeScenario,
  activeTab,
  siteReviewComplete,
  units,
  onSelectScenario,
  onSwitchTab,
  onToggleUnits,
}) => (
  <div className="floating-header-row" role="banner">
    {/* Top-Left Brand + Scenario Island */}
    <div className="hdr-island left">
      <div className="brand-mark sm">
        <Leaf size={14} />
      </div>
      <span className="island-brand">GardenBeaver</span>
      <span className="island-div" />
      <label htmlFor="sc-b" className="sr-only">Active Design Scenario</label>
      <select
        id="sc-b"
        className="island-select"
        value={activeScenario.id}
        onChange={(e) => onSelectScenario(e.target.value)}
      >
        {scenarios.map((sc) => (
          <option key={sc.id} value={sc.id}>
            {sc.name}
          </option>
        ))}
      </select>
      <span className="island-zone mono-val">
        Z{site.usdaZone}
        {site.usdaSubzone}
      </span>
    </div>

    {/* Top-Center Mode Switcher Island */}
    <nav className="hdr-island center" aria-label="Primary workspace modes">
      {!siteReviewComplete && (
        <button
          type="button"
          className={activeTab === 'site-review' ? 'island-tab active' : 'island-tab'}
          onClick={() => onSwitchTab('site-review')}
        >
          <MapIcon size={14} /> Site Review
        </button>
      )}
      <button
        type="button"
        className={activeTab === 'sun-beds' ? 'island-tab active' : 'island-tab'}
        onClick={() => onSwitchTab('sun-beds')}
      >
        <Sun size={14} /> Sun &amp; Beds
      </button>
      <button
        type="button"
        className={activeTab === 'planting' ? 'island-tab active' : 'island-tab'}
        onClick={() => onSwitchTab('planting')}
      >
        <Flower2 size={14} /> Planting
      </button>
    </nav>

    {/* Top-Right Quiet Utility Island */}
    <div className="hdr-island right">
      {siteReviewComplete && (
        <button
          type="button"
          className={activeTab === 'site-review' ? 'island-util active' : 'island-util'}
          onClick={() => onSwitchTab(activeTab === 'site-review' ? 'planting' : 'site-review')}
        >
          <CheckCircle2 size={13} /> Site Review
        </button>
      )}
      <button
        type="button"
        className="island-util mono-val"
        onClick={onToggleUnits}
        title="Switch Imperial (ft) / Metric (m)"
      >
        {units === 'imperial' ? 'ft' : 'm'}
      </button>
    </div>
  </div>
);

/* ============================================================================
   VARIANT C — Ultra-Slim 40px CAD Breadcrumb Ribbon
   ============================================================================ */
export const HeaderSlimRibbon: React.FC<HeaderSharedProps> = ({
  site,
  scenarios,
  activeScenario,
  activeTab,
  siteReviewComplete,
  units,
  onSelectScenario,
  onSwitchTab,
  onToggleUnits,
}) => (
  <header className="slim-ribbon">
    <div className="ribbon-breadcrumbs">
      <span className="ribbon-brand">
        <Leaf size={14} /> GardenBeaver
      </span>
      <span className="crumb-sep">/</span>
      <span className="crumb-prop">{site.propertyName}</span>
      <span className="crumb-sep">/</span>
      <label htmlFor="sc-c" className="sr-only">Active Design Scenario</label>
      <select
        id="sc-c"
        className="crumb-select"
        value={activeScenario.id}
        onChange={(e) => onSelectScenario(e.target.value)}
      >
        {scenarios.map((sc) => (
          <option key={sc.id} value={sc.id}>
            {sc.name}
          </option>
        ))}
      </select>
      <span className="crumb-zone mono-val">
        Zone {site.usdaZone}
        {site.usdaSubzone}
      </span>
    </div>

    <div className="ribbon-right">
      <nav className="underline-tabs" aria-label="Primary workspace modes">
        {!siteReviewComplete && (
          <button
            type="button"
            className={activeTab === 'site-review' ? 'u-tab active' : 'u-tab'}
            onClick={() => onSwitchTab('site-review')}
          >
            <MapIcon size={13} /> Site Review
          </button>
        )}
        <button
          type="button"
          className={activeTab === 'sun-beds' ? 'u-tab active' : 'u-tab'}
          onClick={() => onSwitchTab('sun-beds')}
        >
          <Sun size={13} /> Sun &amp; Beds
        </button>
        <button
          type="button"
          className={activeTab === 'planting' ? 'u-tab active' : 'u-tab'}
          onClick={() => onSwitchTab('planting')}
        >
          <Flower2 size={13} /> Planting
        </button>
      </nav>

      <span className="ribbon-div" />

      {siteReviewComplete && (
        <button
          type="button"
          className={activeTab === 'site-review' ? 'ribbon-util active' : 'ribbon-util'}
          onClick={() => onSwitchTab(activeTab === 'site-review' ? 'planting' : 'site-review')}
        >
          <CheckCircle2 size={12} /> Site Review
        </button>
      )}
      <button type="button" className="ribbon-util mono-val" onClick={onToggleUnits}>
        {units === 'imperial' ? 'ft' : 'm'}
      </button>
    </div>
  </header>
);

/* ============================================================================
   VARIANT D — Slim 56px Left Vertical Rail + Compact Floating Title Chip
   ============================================================================ */
export const HeaderLeftRail: React.FC<HeaderSharedProps> = ({
  site,
  scenarios,
  activeScenario,
  activeTab,
  siteReviewComplete,
  units,
  onSelectScenario,
  onSwitchTab,
  onToggleUnits,
}) => (
  <>
    <aside className="left-rail" aria-label="Workspace navigation rail">
      <div className="brand-mark" title="GardenBeaver">
        <Leaf size={18} />
      </div>

      <nav className="rail-nav" aria-label="Primary workspace modes">
        {!siteReviewComplete && (
          <button
            type="button"
            className={activeTab === 'site-review' ? 'rail-btn active' : 'rail-btn'}
            onClick={() => onSwitchTab('site-review')}
            title="Site Review"
          >
            <MapIcon size={18} />
            <span>Site</span>
          </button>
        )}
        <button
          type="button"
          className={activeTab === 'sun-beds' ? 'rail-btn active' : 'rail-btn'}
          onClick={() => onSwitchTab('sun-beds')}
          title="Sun Map & Garden Beds"
        >
          <Sun size={18} />
          <span>Sun</span>
        </button>
        <button
          type="button"
          className={activeTab === 'planting' ? 'rail-btn active' : 'rail-btn'}
          onClick={() => onSwitchTab('planting')}
          title="Plant Placement"
        >
          <Flower2 size={18} />
          <span>Plants</span>
        </button>
      </nav>

      <div className="rail-bottom">
        {siteReviewComplete && (
          <button
            type="button"
            className={activeTab === 'site-review' ? 'rail-util active' : 'rail-util'}
            onClick={() => onSwitchTab(activeTab === 'site-review' ? 'planting' : 'site-review')}
            title="Site Review (Completed)"
          >
            <CheckCircle2 size={16} />
            <span>Site</span>
          </button>
        )}
        <button
          type="button"
          className="rail-util mono-val"
          onClick={onToggleUnits}
          title="Switch Imperial (ft) / Metric (m)"
        >
          {units === 'imperial' ? 'ft' : 'm'}
        </button>
      </div>
    </aside>

    {/* Minimal floating property + scenario badge next to rail */}
    <div className="rail-context-chip">
      <span className="rail-prop">{site.propertyName}</span>
      <span className="island-div" />
      <label htmlFor="sc-d" className="sr-only">Active Design Scenario</label>
      <select
        id="sc-d"
        className="island-select"
        value={activeScenario.id}
        onChange={(e) => onSelectScenario(e.target.value)}
      >
        {scenarios.map((sc) => (
          <option key={sc.id} value={sc.id}>
            {sc.name}
          </option>
        ))}
      </select>
      <span className="island-zone mono-val">
        Z{site.usdaZone}
        {site.usdaSubzone}
      </span>
    </div>
  </>
);

/* ============================================================================
   High-Contrast Prototype Header Layout Switcher (URL-synced ?header=A|B|C|D)
   ============================================================================ */
interface HeaderVariantSwitcherProps {
  current: HeaderVariantId;
  onChange: (id: HeaderVariantId) => void;
}

export const HeaderVariantSwitcher: React.FC<HeaderVariantSwitcherProps> = ({
  current,
  onChange,
}) => {
  const idx = HEADER_VARIANTS.findIndex((v) => v.id === current);
  const meta = HEADER_VARIANTS[idx] ?? HEADER_VARIANTS[0];

  const cycle = (delta: number) => {
    const next = HEADER_VARIANTS[(idx + delta + HEADER_VARIANTS.length) % HEADER_VARIANTS.length];
    onChange(next.id);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        cycle(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        cycle(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [idx]);

  return (
    <div className="header-switcher-card" role="region" aria-label="Header layout prototype switcher">
      <div className="hs-top">
        <span className="hs-tag">HEADER OPTIONS</span>
        <div className="hs-arrows">
          <button type="button" onClick={() => cycle(-1)} aria-label="Previous header option">
            <ChevronLeft size={14} />
          </button>
          <div className="hs-pills">
            {HEADER_VARIANTS.map((v) => (
              <button
                key={v.id}
                type="button"
                className={v.id === current ? 'hs-pill active' : 'hs-pill'}
                onClick={() => onChange(v.id)}
              >
                {v.id}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => cycle(1)} aria-label="Next header option">
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
      <div className="hs-meta">
        <strong>
          {meta.id}: {meta.name}
        </strong>
        <small>{meta.summary}</small>
      </div>
    </div>
  );
};
