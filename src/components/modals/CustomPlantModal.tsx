import React, { useEffect, useId, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useLightDismissDialog } from '../../hooks/useLightDismissDialog';
import {
  lookupPlantSpeciesSpecs,
  lookupPlantSpeciesWithAi,
  type PlantSpeciesDraft,
} from '../../services/plantLookup';
import { loadVisionSettings, type VisionSettings } from '../../services/appPrefs';
import type { FoliageType, MoistureLevel, PlantSpecies, VerticalStratum } from '../../types/domain';

export interface CustomPlantModalProps {
  isOpen: boolean;
  visionSettings?: VisionSettings;
  existingCodes?: readonly string[];
  /** Saved custom Plant Species in the project, checked before Starter Catalog and external lookup. */
  customSpecies?: readonly PlantSpecies[];
  /** When provided, the modal edits this existing Plant Species instead of creating one. */
  initialSpecies?: PlantSpecies;
  /** Validates 3-letter code uniqueness across starter + custom species. */
  isCodeTaken?: (code: string) => boolean;
  /** Number of existing Plant Placements this species is used across (all Design Scenarios). */
  placementCount?: number;
  onClose: () => void;
  onSave: (species: PlantSpecies) => void;
}

function draftFromSpecies(species: PlantSpecies): PlantSpeciesDraft {
  return {
    code: species.code,
    commonName: species.commonName,
    botanicalName: species.botanicalName,
    stratum: species.stratum,
    foliage: species.foliage,
    matureWidthFt: species.matureWidthFt,
    yearOneWidthFt: species.yearOneWidthFt,
    matureHeightFt: species.matureHeightFt,
    sunMinHours: species.sunMinHours,
    sunMaxHours: species.sunMaxHours,
    zoneMin: species.zoneMin,
    zoneMax: species.zoneMax,
    moisture: [...species.moisture],
    bloomSeason: species.bloomSeason,
    bloomColor: species.bloomColor || '#D46A8E',
    foliageColor: species.foliageColor || '#4E7D48',
    notes: species.notes,
  };
}

const INITIAL_DRAFT: PlantSpeciesDraft = {
  code: 'CUS',
  commonName: '',
  botanicalName: '',
  stratum: 'Perennial',
  foliage: 'Deciduous',
  matureWidthFt: 2.5,
  yearOneWidthFt: 1.2,
  matureHeightFt: 2.5,
  sunMinHours: 4,
  sunMaxHours: 8,
  zoneMin: 5,
  zoneMax: 8,
  moisture: ['Medium'],
  bloomSeason: 'Summer',
  bloomColor: '#D46A8E',
  foliageColor: '#4E7D48',
  notes: '',
};

const MOISTURE_OPTIONS: readonly MoistureLevel[] = ['Dry', 'Medium', 'Wet'];

type NumericDraftKey =
  | 'matureWidthFt'
  | 'yearOneWidthFt'
  | 'matureHeightFt'
  | 'sunMinHours'
  | 'sunMaxHours'
  | 'zoneMin'
  | 'zoneMax';

type NumericDraftStrings = Record<NumericDraftKey, string>;

function numericStringsFromDraft(d: PlantSpeciesDraft): NumericDraftStrings {
  return {
    matureWidthFt: String(d.matureWidthFt),
    yearOneWidthFt: String(d.yearOneWidthFt),
    matureHeightFt: String(d.matureHeightFt),
    sunMinHours: String(d.sunMinHours),
    sunMaxHours: String(d.sunMaxHours),
    zoneMin: String(d.zoneMin),
    zoneMax: String(d.zoneMax),
  };
}

export const CustomPlantModal: React.FC<CustomPlantModalProps> = ({
  isOpen,
  visionSettings,
  existingCodes,
  customSpecies,
  initialSpecies,
  isCodeTaken,
  placementCount = 0,
  onClose,
  onSave,
}) => {
  const titleId = useId();
  const isEditing = Boolean(initialSpecies);
  const [draft, setDraft] = useState<PlantSpeciesDraft>(INITIAL_DRAFT);
  const [numInputs, setNumInputs] = useState<NumericDraftStrings>(() =>
    numericStringsFromDraft(INITIAL_DRAFT),
  );
  const [lookupStatus, setLookupStatus] = useState<string | null>(null);
  const [canForceAiLookup, setCanForceAiLookup] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lookupGenRef = useRef(0);

  const { dialogRef, closeDialog } = useLightDismissDialog({
    isOpen,
    lightDismiss: true,
    onClose: () => onClose(),
  });

  useEffect(() => {
    lookupGenRef.current += 1;
    setIsLookingUp(false);
    if (isOpen) {
      const nextDraft = initialSpecies ? draftFromSpecies(initialSpecies) : INITIAL_DRAFT;
      setDraft(nextDraft);
      setNumInputs(numericStringsFromDraft(nextDraft));
      setLookupStatus(null);
      setCanForceAiLookup(false);
      setError(null);
    }
  }, [isOpen, initialSpecies]);

  const setNumericField = (key: NumericDraftKey, raw: string) => {
    setNumInputs((prev) => ({ ...prev, [key]: raw }));
    if (raw.trim() !== '') {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        setDraft((d) => ({ ...d, [key]: parsed }));
      }
    }
  };

  const handleAutoFill = async () => {
    if (!draft.commonName.trim()) {
      setError('Enter a Common Name first to auto-fill specs.');
      return;
    }
    const gen = ++lookupGenRef.current;
    setError(null);
    setCanForceAiLookup(false);
    setIsLookingUp(true);
    try {
      const activeSettings = visionSettings ?? loadVisionSettings();
      const hasAiConfigured =
        activeSettings.mode === 'local-openai' || activeSettings.mode === 'byok';
      const result = await lookupPlantSpeciesSpecs(draft.commonName, {
        visionSettings,
        existingCodes,
        customSpecies,
        excludeSpeciesId: initialSpecies?.id,
      });
      if (lookupGenRef.current !== gen) return;
      setDraft(result.draft);
      setNumInputs(numericStringsFromDraft(result.draft));
      const isShortCircuitedLocal =
        !result.warning &&
        (result.source === 'custom-species' ||
          result.source === 'catalog-match' ||
          result.source === 'horticultural-index');
      setCanForceAiLookup(hasAiConfigured && isShortCircuitedLocal);
      if (result.warning) {
        setLookupStatus(result.warning);
      } else if (result.source === 'ai-provider') {
        setLookupStatus('Auto-filled from configured AI provider.');
      } else if (result.source === 'custom-species') {
        setLookupStatus('Pre-filled from saved custom Plant Species.');
      } else if (result.source === 'catalog-match') {
        setLookupStatus('Pre-filled from matching North American catalog template.');
      } else if (result.source === 'horticultural-index') {
        setLookupStatus('Pre-filled from horticultural plant index.');
      } else if (result.source === 'botanical-api') {
        setLookupStatus(
          `Matched via ${result.apiSourceLabel ?? 'Wikipedia & Wikidata'} — review sun/spread.`,
        );
      } else {
        setLookupStatus('Pre-filled from offline botanical heuristics; review values below.');
      }
    } finally {
      if (lookupGenRef.current === gen) {
        setIsLookingUp(false);
      }
    }
  };

  const handleForceAiLookup = async () => {
    if (!draft.commonName.trim()) {
      setError('Enter a Common Name first to auto-fill specs.');
      return;
    }
    const gen = ++lookupGenRef.current;
    setError(null);
    setCanForceAiLookup(false);
    setIsLookingUp(true);
    try {
      const result = await lookupPlantSpeciesWithAi(draft.commonName, {
        visionSettings,
        existingCodes,
        customSpecies,
        excludeSpeciesId: initialSpecies?.id,
      });
      if (lookupGenRef.current !== gen) return;
      if (result.ok) {
        setDraft(result.draft);
        setNumInputs(numericStringsFromDraft(result.draft));
        setLookupStatus('Auto-filled from configured AI provider.');
      } else {
        setLookupStatus(result.warning);
      }
    } finally {
      if (lookupGenRef.current === gen) {
        setIsLookingUp(false);
      }
    }
  };

  const toggleMoisture = (level: MoistureLevel) => {
    setDraft((prev) => {
      const exists = prev.moisture.includes(level);
      if (exists && prev.moisture.length === 1) return prev;
      return {
        ...prev,
        moisture: exists ? prev.moisture.filter((m) => m !== level) : [...prev.moisture, level],
      };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = draft.commonName.trim();
    if (!trimmedName) {
      setError('Common Name is required.');
      return;
    }

    const cleanCode = draft.code.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3).padEnd(3, 'X');
    if (isCodeTaken?.(cleanCode)) {
      setError(`Code "${cleanCode}" is already used by another Plant Species.`);
      return;
    }
    const parseNum = (key: NumericDraftKey, fallback: number): number => {
      const raw = numInputs[key].trim();
      if (!raw) return fallback;
      const n = Number(raw);
      return Number.isFinite(n) ? n : fallback;
    };
    const matureWidthFt = Math.max(0.5, parseNum('matureWidthFt', 2) || 2);
    const yearOneWidthFt = Math.max(
      0.25,
      Math.min(matureWidthFt, parseNum('yearOneWidthFt', matureWidthFt * 0.5) || matureWidthFt * 0.5),
    );
    const matureHeightFt = Math.max(0.2, parseNum('matureHeightFt', 2) || 2);
    const sunMinHours = Math.max(0, Math.min(12, parseNum('sunMinHours', 0)));
    const sunMaxHours = Math.max(
      sunMinHours,
      Math.min(12, parseNum('sunMaxHours', sunMinHours)),
    );
    const zoneMin = Math.max(2, Math.min(11, Math.round(parseNum('zoneMin', 5) || 5)));
    const zoneMax = Math.max(
      zoneMin,
      Math.min(11, Math.round(parseNum('zoneMax', 8) || 8)),
    );

    const newSpecies: PlantSpecies = {
      ...draft,
      id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      code: cleanCode,
      commonName: trimmedName,
      botanicalName: draft.botanicalName.trim() || `${trimmedName} spp.`,
      matureWidthFt,
      yearOneWidthFt,
      matureHeightFt,
      sunMinHours,
      sunMaxHours,
      zoneMin,
      zoneMax,
      isCustom: true,
      notes: draft.notes.trim() || 'Custom Plant Species.',
    };

    if (isEditing && initialSpecies) {
      newSpecies.id = initialSpecies.id;
    }

    onSave(newSpecies);
    closeDialog('saved');
  };

  return (
    <dialog
      ref={dialogRef}
      className="gb-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <div>
          <h1 id={titleId} className="dialog-title">
            {isEditing ? 'Edit Custom Plant Species' : 'Add Custom Plant Species'}
          </h1>
          <p className="dialog-subtitle">
            {isEditing
              ? 'Changes apply to every placement of this Plant Species across all Design Scenarios.'
              : 'Define horticultural specs manually or auto-fill via AI, plant index, or Wikipedia & Wikidata.'}
          </p>
        </div>
        <button
          type="button"
          className="icon-close-btn"
          aria-label="Close custom plant dialog"
          onClick={() => closeDialog('cancel')}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <form className="dialog-form" onSubmit={handleSubmit}>
        <div className="dialog-lookup-row">
          <label className="control-row flex-1">
            <span className="control-label">Common Name</span>
            <input
              type="text"
              autoFocus
              required
              placeholder="e.g. Native Pawpaw or Coral Bells"
              value={draft.commonName}
              onChange={(e) => setDraft((d) => ({ ...d, commonName: e.target.value }))}
            />
          </label>
          <button
            type="button"
            className="btn-secondary dialog-autofill-btn"
            disabled={isLookingUp}
            onClick={() => void handleAutoFill()}
          >
            <Sparkles size={13} aria-hidden="true" />
            <span>{isLookingUp ? 'Looking up…' : 'Auto-Fill Specs'}</span>
          </button>
        </div>

        {lookupStatus && (
          <div className="drawer-banner info dialog-lookup-status">
            <span>{lookupStatus}</span>
            {canForceAiLookup && (
              <button
                type="button"
                className="btn-secondary dialog-force-ai-btn"
                disabled={isLookingUp}
                onClick={() => void handleForceAiLookup()}
              >
                Lookup with AI instead
              </button>
            )}
          </div>
        )}
        {error && <p className="drawer-banner warn">{error}</p>}

        <div className="inline-inputs">
          <label className="control-row">
            <span className="control-label">Botanical Name</span>
            <input
              type="text"
              placeholder="Genus species"
              value={draft.botanicalName}
              onChange={(e) => setDraft((d) => ({ ...d, botanicalName: e.target.value }))}
            />
          </label>
          <label className="control-row">
            <span className="control-label">3-Letter Code</span>
            <input
              type="text"
              maxLength={3}
              value={draft.code}
              onChange={(e) =>
                setDraft((d) => ({
                  ...d,
                  code: e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3),
                }))
              }
            />
          </label>
        </div>

        <div className="inline-inputs">
          <label className="control-row">
            <span className="control-label">Vertical Stratum</span>
            <select
              value={draft.stratum}
              onChange={(e) =>
                setDraft((d) => ({ ...d, stratum: e.target.value as VerticalStratum }))
              }
            >
              <option value="Tree">Tree</option>
              <option value="Shrub">Shrub</option>
              <option value="Perennial">Perennial</option>
              <option value="Groundcover">Groundcover</option>
            </select>
          </label>
          <label className="control-row">
            <span className="control-label">Foliage</span>
            <select
              value={draft.foliage}
              onChange={(e) => setDraft((d) => ({ ...d, foliage: e.target.value as FoliageType }))}
            >
              <option value="Deciduous">Deciduous</option>
              <option value="Evergreen">Evergreen</option>
            </select>
          </label>
        </div>

        <div className="dialog-triple-inputs">
          <label className="control-row">
            <span className="control-label">Mature Width (ft)</span>
            <input
              type="number"
              min={0.5}
              max={80}
              step="any"
              value={numInputs.matureWidthFt}
              onChange={(e) => setNumericField('matureWidthFt', e.target.value)}
            />
          </label>
          <label className="control-row">
            <span className="control-label">Year 1 Width (ft)</span>
            <input
              type="number"
              min={0.25}
              max={40}
              step="any"
              value={numInputs.yearOneWidthFt}
              onChange={(e) => setNumericField('yearOneWidthFt', e.target.value)}
            />
          </label>
          <label className="control-row">
            <span className="control-label">Mature Height (ft)</span>
            <input
              type="number"
              min={0.2}
              max={120}
              step="any"
              value={numInputs.matureHeightFt}
              onChange={(e) => setNumericField('matureHeightFt', e.target.value)}
            />
          </label>
        </div>

        <div className="dialog-quad-inputs">
          <label className="control-row">
            <span className="control-label">Sun Min (h)</span>
            <input
              type="number"
              min={0}
              max={12}
              step="any"
              value={numInputs.sunMinHours}
              onChange={(e) => setNumericField('sunMinHours', e.target.value)}
            />
          </label>
          <label className="control-row">
            <span className="control-label">Sun Max (h)</span>
            <input
              type="number"
              min={0}
              max={12}
              step="any"
              value={numInputs.sunMaxHours}
              onChange={(e) => setNumericField('sunMaxHours', e.target.value)}
            />
          </label>
          <label className="control-row">
            <span className="control-label">Zone Min</span>
            <input
              type="number"
              min={2}
              max={11}
              step={1}
              value={numInputs.zoneMin}
              onChange={(e) => setNumericField('zoneMin', e.target.value)}
            />
          </label>
          <label className="control-row">
            <span className="control-label">Zone Max</span>
            <input
              type="number"
              min={2}
              max={11}
              step={1}
              value={numInputs.zoneMax}
              onChange={(e) => setNumericField('zoneMax', e.target.value)}
            />
          </label>
        </div>

        <div className="dialog-moisture-row">
          <span className="control-label">Moisture Tolerance</span>
          <div className="dialog-checkbox-group">
            {MOISTURE_OPTIONS.map((m) => (
              <label key={m} className="checkbox-label">
                <input
                  type="checkbox"
                  checked={draft.moisture.includes(m)}
                  onChange={() => toggleMoisture(m)}
                />
                <span>{m}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="dialog-triple-inputs">
          <label className="control-row">
            <span className="control-label">Bloom Season</span>
            <input
              type="text"
              value={draft.bloomSeason}
              onChange={(e) => setDraft((d) => ({ ...d, bloomSeason: e.target.value }))}
            />
          </label>
          <label className="control-row">
            <span className="control-label">Bloom Color</span>
            <input
              type="color"
              value={draft.bloomColor}
              onChange={(e) => setDraft((d) => ({ ...d, bloomColor: e.target.value }))}
            />
          </label>
          <label className="control-row">
            <span className="control-label">Foliage Color</span>
            <input
              type="color"
              value={draft.foliageColor}
              onChange={(e) => setDraft((d) => ({ ...d, foliageColor: e.target.value }))}
            />
          </label>
        </div>

        {isEditing && placementCount > 0 && (
          <p className="edit-notice" role="status">
            Editing this Plant Species updates {placementCount} existing{' '}
            {placementCount === 1 ? 'Plant Placement' : 'Plant Placements'} across all Design
            Scenarios.
          </p>
        )}

        <label className="control-row">
          <span className="control-label">Horticultural Notes</span>
          <textarea
            rows={2}
            className="hud-textarea"
            value={draft.notes}
            onChange={(e) => setDraft((d) => ({ ...d, notes: e.target.value }))}
          />
        </label>

        <div className="dialog-actions">
          <button type="button" className="btn-ghost" onClick={() => closeDialog('cancel')}>
            Cancel
          </button>
          <button type="submit" className="btn-primary">
            {isEditing ? 'Save Changes' : 'Save Plant Species'}
          </button>
        </div>
      </form>
    </dialog>
  );
};
