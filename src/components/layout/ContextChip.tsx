import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  FilePlus2,
  FolderPlus,
  Pencil,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DesignScenario, SiteBase } from '../../types/domain';

export interface ContextChipProps {
  site: SiteBase;
  scenarios: readonly DesignScenario[];
  activeScenarioId: string;
  onSelectScenario: (scenarioId: string) => void;
  onCreateScenario: (name: string) => void;
  onDuplicateScenario: (scenarioId: string) => void;
  onRenameScenario: (scenarioId: string, name: string) => void;
  onDeleteScenario: (scenarioId: string) => void;
  onCreateBlankSite?: () => void;
  onExportArchive?: () => void | Promise<void>;
  onImportArchive?: (file: File) => void | Promise<void>;
  archiveError?: string | null;
  isArchiveBusy?: boolean;
}

export const ContextChip: React.FC<ContextChipProps> = ({
  site,
  scenarios,
  activeScenarioId,
  onSelectScenario,
  onCreateScenario,
  onDuplicateScenario,
  onRenameScenario,
  onDeleteScenario,
  onCreateBlankSite,
  onExportArchive,
  onImportArchive,
  archiveError = null,
  isArchiveBusy = false,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [renameInput, setRenameInput] = useState('');
  const [confirmBlankSite, setConfirmBlankSite] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const archiveInputRef = useRef<HTMLInputElement>(null);

  const activeScenario =
    scenarios.find((s) => s.id === activeScenarioId) ?? scenarios[0];

  useEffect(() => {
    if (activeScenario) {
      setRenameInput(activeScenario.name);
    }
  }, [activeScenario]);

  useEffect(() => {
    if (!menuOpen) {
      setConfirmBlankSite(false);
      return;
    }
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onCreateScenario(trimmed);
    setNewName('');
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeScenario) return;
    const trimmed = renameInput.trim();
    if (!trimmed) return;
    onRenameScenario(activeScenario.id, trimmed);
  };

  const handleArchiveFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportArchive) return;
    void onImportArchive(file);
  };

  return (
    <div className="rail-context-chip" data-hud="context-chip" ref={containerRef}>
      <span className="rail-prop" title={site.propertyName}>
        {site.propertyName}
      </span>
      <span className="chip-divider" aria-hidden="true" />
      <label htmlFor="active-scenario-select" className="visually-hidden">
        Active Design Scenario
      </label>
      <select
        id="active-scenario-select"
        className="scenario-select"
        title={activeScenario?.name}
        value={activeScenarioId}
        onChange={(e) => onSelectScenario(e.target.value)}
      >
        {scenarios.map((scenario) => (
          <option key={scenario.id} value={scenario.id}>
            {scenario.name}
          </option>
        ))}
      </select>

      <button
        type="button"
        className="chip-icon-btn"
        aria-label="Manage Design Scenarios"
        aria-expanded={menuOpen}
        title="Create, duplicate, rename, or delete Design Scenarios"
        onClick={() => setMenuOpen((prev) => !prev)}
      >
        <SlidersHorizontal size={14} aria-hidden="true" />
      </button>

      <span
        className="zone-badge mono-val"
        title={`USDA Hardiness Zone ${site.usdaZone}${site.usdaSubzone}`}
      >
        Z{site.usdaZone}
        {site.usdaSubzone}
      </span>

      {onImportArchive && (
        <input
          ref={archiveInputRef}
          type="file"
          accept=".gardenbeaver,application/zip"
          data-testid="import-archive-input"
          className="visually-hidden"
          aria-label="Import .gardenbeaver project archive"
          onChange={handleArchiveFileChange}
        />
      )}

      {menuOpen && activeScenario && (
        <div
          className="scenario-popover"
          role="region"
          aria-label="Design Scenario management"
        >
          <div className="scenario-popover-header">
            <span className="scenario-popover-title">Design Scenarios</span>
            <button
              type="button"
              className="chip-icon-btn"
              aria-label="Close Design Scenario menu"
              onClick={() => setMenuOpen(false)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
          <p className="scenario-popover-note">
            All scenarios share one calibrated Site Base.
          </p>

          <form className="scenario-form-row" onSubmit={handleCreateSubmit}>
            <label htmlFor="new-scenario-name" className="visually-hidden">
              New Design Scenario name
            </label>
            <input
              id="new-scenario-name"
              type="text"
              className="hud-input"
              placeholder="New Design Scenario name…"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button type="submit" className="hud-btn primary" disabled={!newName.trim()}>
              <FolderPlus size={13} aria-hidden="true" />
              <span>Create</span>
            </button>
          </form>

          <form className="scenario-form-row" onSubmit={handleRenameSubmit}>
            <label htmlFor="rename-scenario-name" className="visually-hidden">
              Rename active Design Scenario
            </label>
            <input
              id="rename-scenario-name"
              type="text"
              className="hud-input"
              value={renameInput}
              onChange={(e) => setRenameInput(e.target.value)}
            />
            <button
              type="submit"
              className="hud-btn"
              disabled={!renameInput.trim() || renameInput.trim() === activeScenario.name}
            >
              <Pencil size={13} aria-hidden="true" />
              <span>Rename</span>
            </button>
          </form>

          <div className="scenario-actions-row">
            <button
              type="button"
              className="hud-btn"
              aria-label="Duplicate active scenario"
              onClick={() => onDuplicateScenario(activeScenario.id)}
            >
              <Copy size={13} aria-hidden="true" />
              <span>Duplicate</span>
            </button>
            <button
              type="button"
              className="hud-btn danger"
              aria-label="Delete active scenario"
              disabled={scenarios.length <= 1}
              title={
                scenarios.length <= 1
                  ? 'At least one Design Scenario is required'
                  : `Delete ${activeScenario.name}`
              }
              onClick={() => onDeleteScenario(activeScenario.id)}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>

          {(onExportArchive || onImportArchive || onCreateBlankSite) && (
            <div className="scenario-archive-section">
              <span className="section-label">Project &amp; Archive (.gardenbeaver)</span>
              <p className="scenario-popover-note">
                Bundles shared Site Base, raw survey/Site Photo files, and all Design Scenarios.
              </p>
              {(onExportArchive || onImportArchive) && (
                <div className="scenario-archive-actions">
                  {onExportArchive && (
                    <button
                      type="button"
                      className="hud-btn"
                      disabled={isArchiveBusy}
                      onClick={() => void onExportArchive()}
                    >
                      <Download size={13} aria-hidden="true" />
                      <span>Export .gardenbeaver</span>
                    </button>
                  )}
                  {onImportArchive && (
                    <button
                      type="button"
                      className="hud-btn"
                      disabled={isArchiveBusy}
                      onClick={() => archiveInputRef.current?.click()}
                    >
                      <Upload size={13} aria-hidden="true" />
                      <span>Import .gardenbeaver</span>
                    </button>
                  )}
                </div>
              )}
              {onCreateBlankSite && !confirmBlankSite && (
                <button
                  type="button"
                  className="hud-btn danger scenario-blank-site-btn"
                  disabled={isArchiveBusy}
                  onClick={() => setConfirmBlankSite(true)}
                >
                  <FilePlus2 size={13} aria-hidden="true" />
                  <span>New Blank Site</span>
                </button>
              )}
              {onCreateBlankSite && confirmBlankSite && (
                <div className="scenario-confirm-box" role="alertdialog" aria-label="Confirm new blank site">
                  <p className="scenario-popover-note">
                    GardenBeaver stores one active project locally. This deletes and replaces the
                    current project (including custom Plant Species) unless you export a
                    .gardenbeaver archive first.
                  </p>
                  <div className="scenario-archive-actions">
                    <button
                      type="button"
                      className="hud-btn"
                      onClick={() => setConfirmBlankSite(false)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="hud-btn danger"
                      onClick={() => {
                        onCreateBlankSite();
                        setConfirmBlankSite(false);
                        setMenuOpen(false);
                      }}
                    >
                      Create Blank Site
                    </button>
                  </div>
                </div>
              )}
              {archiveError && (
                <p className="drawer-banner warn" role="alert">
                  {archiveError}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
