import React, { useEffect, useRef, useState } from 'react';
import { Printer, Sparkles, X } from 'lucide-react';
import {
  DesignScenario,
  FoliageType,
  MoistureLevel,
  PlantSpecies,
  SiteBase,
  UnitSystem,
  VerticalStratum,
} from '../types';
import { bedToSvgPath, polygonToSvgPath } from '../engine/geometry';
import { getPlantColor } from '../utils/plantColors';
import { PlantSchedulePanel } from './PlantSchedulePanel';

/**
 * Progressive-enhancement light-dismiss helper for browsers without native dialog `closedby`.
 */
function useLightDismissDialog(
  dialogRef: React.RefObject<HTMLDialogElement | null>,
  open: boolean,
  onClose: () => void,
) {
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [dialogRef, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose();
    };
    dialog.addEventListener('close', handleClose);

    // Fallback for browsers without closedby="any"
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e);
      };
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) dialog.close();
      };
      dialog.addEventListener('pointerdown', onDown);
      dialog.addEventListener('pointerup', onUp);
      return () => {
        dialog.removeEventListener('close', handleClose);
        dialog.removeEventListener('pointerdown', onDown);
        dialog.removeEventListener('pointerup', onUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
    };
  }, [dialogRef, onClose]);
}

interface CustomPlantModalProps {
  open: boolean;
  onClose: () => void;
  onAddPlant: (species: PlantSpecies) => void;
}

export const CustomPlantModal: React.FC<CustomPlantModalProps> = ({
  open,
  onClose,
  onAddPlant,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useLightDismissDialog(dialogRef, open, onClose);

  const [commonName, setCommonName] = useState('');
  const [botanicalName, setBotanicalName] = useState('');
  const [code, setCode] = useState('');
  const [stratum, setStratum] = useState<VerticalStratum>('Perennial');
  const [foliage, setFoliage] = useState<FoliageType>('Deciduous');
  const [matureWidthFt, setMatureWidthFt] = useState(3);
  const [matureHeightFt, setMatureHeightFt] = useState(3);
  const [sunMinHours, setSunMinHours] = useState(4);
  const [sunMaxHours, setSunMaxHours] = useState(8);
  const [moisture, setMoisture] = useState<MoistureLevel>('Medium');
  const [bloomColor, setBloomColor] = useState('#D46C8C');

  const handleSimulatedLookup = () => {
    setCommonName(commonName || 'Carolina Allspice');
    setBotanicalName('Calycanthus floridus');
    setCode('CAL');
    setStratum('Shrub');
    setFoliage('Deciduous');
    setMatureWidthFt(6);
    setMatureHeightFt(6);
    setSunMinHours(3);
    setSunMaxHours(8);
    setMoisture('Medium');
    setBloomColor('#7B2C38');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commonName.trim()) return;
    const cleanCode =
      code.trim().toUpperCase().slice(0, 3) ||
      commonName
        .replace(/[^A-Za-z]/g, '')
        .slice(0, 3)
        .toUpperCase();

    onAddPlant({
      id: `custom-${Date.now()}`,
      code: cleanCode || 'PLT',
      commonName: commonName.trim(),
      botanicalName: botanicalName.trim() || 'Custom Cultivar',
      stratum,
      foliage,
      matureWidthFt,
      yearOneWidthFt: Math.max(0.8, Number((matureWidthFt * 0.45).toFixed(1))),
      matureHeightFt,
      sunMinHours,
      sunMaxHours,
      zoneMin: 5,
      zoneMax: 9,
      moisture: [moisture],
      bloomSeason: 'Summer',
      bloomColor,
      foliageColor: '#4D7E52',
      isCustom: true,
      notes: 'Custom plant added by designer.',
    });
    setCommonName('');
    setBotanicalName('');
    setCode('');
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="custom-plant-title"
      className="gb-dialog"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="custom-plant-title">Add Custom Plant Species</h1>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close modal">
          <X size={18} />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="dialog-body">
        <div className="lookup-row">
          <p className="panel-hint">
            Enter specs manually or simulate AI plant lookup (powered by your local/BYOK model in
            production).
          </p>
          <button type="button" className="btn-secondary" onClick={handleSimulatedLookup}>
            <Sparkles size={14} /> Mock AI Fill
          </button>
        </div>

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor="cp-name" className="control-label">Common Name *</label>
            <input
              id="cp-name"
              type="text"
              required
              autoFocus
              placeholder="e.g. Carolina Allspice"
              value={commonName}
              onChange={(e) => setCommonName(e.target.value)}
            />
          </div>
          <div className="control-row">
            <label htmlFor="cp-code" className="control-label">3-Letter Code</label>
            <input
              id="cp-code"
              type="text"
              maxLength={3}
              placeholder="CAL"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
            />
          </div>
        </div>

        <div className="control-row">
          <label htmlFor="cp-botanical" className="control-label">Botanical Name</label>
          <input
            id="cp-botanical"
            type="text"
            placeholder="Calycanthus floridus"
            value={botanicalName}
            onChange={(e) => setBotanicalName(e.target.value)}
          />
        </div>

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor="cp-stratum" className="control-label">Vertical Stratum</label>
            <select
              id="cp-stratum"
              value={stratum}
              onChange={(e) => setStratum(e.target.value as VerticalStratum)}
            >
              <option value="Groundcover">Groundcover</option>
              <option value="Perennial">Perennial</option>
              <option value="Shrub">Shrub</option>
              <option value="Tree">Tree</option>
            </select>
          </div>
          <div className="control-row">
            <label htmlFor="cp-foliage" className="control-label">Foliage</label>
            <select
              id="cp-foliage"
              value={foliage}
              onChange={(e) => setFoliage(e.target.value as FoliageType)}
            >
              <option value="Deciduous">Deciduous</option>
              <option value="Evergreen">Evergreen</option>
            </select>
          </div>
          <div className="control-row">
            <label htmlFor="cp-moisture" className="control-label">Moisture</label>
            <select
              id="cp-moisture"
              value={moisture}
              onChange={(e) => setMoisture(e.target.value as MoistureLevel)}
            >
              <option value="Dry">Dry</option>
              <option value="Medium">Medium</option>
              <option value="Wet">Wet</option>
            </select>
          </div>
        </div>

        <div className="inline-inputs">
          <div className="control-row">
            <label htmlFor="cp-width" className="control-label">Mature Width (ft)</label>
            <input
              id="cp-width"
              type="number"
              min={0.5}
              max={40}
              step={0.5}
              value={matureWidthFt}
              onChange={(e) => setMatureWidthFt(parseFloat(e.target.value) || 2)}
            />
          </div>
          <div className="control-row">
            <label htmlFor="cp-height" className="control-label">Mature Height (ft)</label>
            <input
              id="cp-height"
              type="number"
              min={0.2}
              max={60}
              step={0.5}
              value={matureHeightFt}
              onChange={(e) => setMatureHeightFt(parseFloat(e.target.value) || 2)}
            />
          </div>
          <div className="control-row">
            <label htmlFor="cp-sun-min" className="control-label">Sun Min–Max (hrs)</label>
            <div className="dual-num">
              <input
                id="cp-sun-min"
                type="number"
                min={0}
                max={12}
                step={0.5}
                value={sunMinHours}
                onChange={(e) => setSunMinHours(parseFloat(e.target.value) || 0)}
              />
              <span>–</span>
              <input
                aria-label="Sun maximum hours"
                type="number"
                min={1}
                max={14}
                step={0.5}
                value={sunMaxHours}
                onChange={(e) => setSunMaxHours(parseFloat(e.target.value) || 8)}
              />
            </div>
          </div>
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary">
            Add to Catalog
          </button>
        </div>
      </form>
    </dialog>
  );
};

interface PlantingPlanModalProps {
  open: boolean;
  onClose: () => void;
  site: SiteBase;
  scenario: DesignScenario;
  catalog: PlantSpecies[];
  units: UnitSystem;
}

export const PlantingPlanModal: React.FC<PlantingPlanModalProps> = ({
  open,
  onClose,
  site,
  scenario,
  catalog,
  units,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  useLightDismissDialog(dialogRef, open, onClose);
  const speciesById = new Map(catalog.map((s) => [s.id, s]));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="plan-preview-title"
      className="gb-dialog wide"
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="dialog-header">
        <h1 id="plan-preview-title">Annotated 2D Planting Plan — Print / Export Preview</h1>
        <div className="tool-btn-row">
          <button type="button" className="btn-primary" onClick={() => window.print()}>
            <Printer size={14} /> Print / Save PDF
          </button>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close preview">
            <X size={18} />
          </button>
        </div>
      </div>

      <div className="plan-sheet">
        <div className="plan-sheet-header">
          <div>
            <h2>{site.propertyName}</h2>
            <p>
              {site.address} · USDA Zone {site.usdaZone}
              {site.usdaSubzone} · Scenario: <strong>{scenario.name}</strong>
            </p>
          </div>
          <div className="plan-scale-block">
            <div className="scale-bar-graphic">
              <span />
              <span />
            </div>
            <small className="mono-val">0 — 10 — 20 ft · N {site.northAngleDeg}°</small>
          </div>
        </div>

        {/* Clean architectural plan sheet SVG */}
        <svg
          viewBox={`0 0 ${site.lotWidthFt} ${site.lotHeightFt}`}
          className="plan-preview-svg"
          role="img"
          aria-label="Annotated 2D Planting Plan"
        >
          <rect width={site.lotWidthFt} height={site.lotHeightFt} fill="#FBF9F4" />
          <polygon
            points={site.lotBoundary.map((p) => `${p.x},${p.y}`).join(' ')}
            fill="#F4F7EE"
            stroke="#1C3429"
            strokeWidth={0.5}
            strokeDasharray="2.5 1.2"
          />
          {scenario.gardenBeds.map((bed) => (
            <path
              key={bed.id}
              d={`${bedToSvgPath(bed.vertices)} ${bed.cutouts.map((c) => polygonToSvgPath(c)).join(' ')}`}
              fill="#DFCEB7"
              fillOpacity={0.65}
              fillRule="evenodd"
              stroke="#6B5138"
              strokeWidth={0.35}
            />
          ))}
          {site.obstacles.map((obs) => (
            <polygon
              key={obs.id}
              points={obs.points.map((p) => `${p.x},${p.y}`).join(' ')}
              fill={
                obs.color ??
                (obs.kind === 'house' ? '#DDD6C7' : obs.kind === 'fence' ? '#7D6044' : '#E3E0D8')
              }
              stroke="#35403A"
              strokeWidth={0.35}
            />
          ))}
          {scenario.plantPlacements.map((pl) => {
            const sp = speciesById.get(pl.speciesId);
            if (!sp) return null;
            const r = sp.matureWidthFt / 2;
            const { fill, stroke } = getPlantColor(sp, 'stratum');
            return (
              <g key={pl.id} transform={`translate(${pl.x}, ${pl.y})`}>
                <circle
                  r={r}
                  fill={fill}
                  fillOpacity={0.72}
                  stroke={stroke}
                  strokeWidth={0.25}
                />
                <text
                  y={0.42}
                  textAnchor="middle"
                  fontSize={1.0}
                  fontWeight={700}
                  fill="#FFFFFF"
                  paintOrder="stroke"
                  stroke={stroke}
                  strokeWidth={0.3}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {sp.code}
                </text>
              </g>
            );
          })}
          {site.existingFeatures.map((feat) => {
            const kept = (scenario.featureStatuses[feat.id] ?? 'Keep') === 'Keep';
            return (
              <g key={feat.id} transform={`translate(${feat.center.x}, ${feat.center.y})`}>
                <circle
                  r={feat.canopyRadiusFt}
                  fill="none"
                  stroke={kept ? '#2A4E38' : '#A64B3A'}
                  strokeWidth={0.38}
                  strokeDasharray={kept ? '2 1' : '1 1'}
                />
                <text
                  y={feat.center.y - feat.canopyRadiusFt < 10 ? feat.canopyRadiusFt + 2.1 : -feat.canopyRadiusFt - 0.8}
                  x={feat.center.x < 16 ? -feat.canopyRadiusFt + 2 : feat.center.x > site.lotWidthFt - 22 ? feat.canopyRadiusFt - 2 : 0}
                  textAnchor={feat.center.x < 16 ? 'start' : feat.center.x > site.lotWidthFt - 22 ? 'end' : 'middle'}
                  fontSize={1.4}
                  fontWeight={600}
                  fill={kept ? '#2A4E38' : '#A64B3A'}
                  paintOrder="stroke"
                  stroke="#FBF9F4"
                  strokeWidth={0.4}
                >
                  {feat.name} ({kept ? 'Existing' : 'Remove'})
                </text>
              </g>
            );
          })}
        </svg>

        <PlantSchedulePanel
          site={site}
          scenario={scenario}
          catalog={catalog}
          units={units}
          compact
        />
      </div>
    </dialog>
  );
};
