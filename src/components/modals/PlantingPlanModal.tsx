import React, { useId, useMemo, useRef, useState } from 'react';
import { Download, Printer, X } from 'lucide-react';
import { STRATUM_ORDER } from '../../data/plantCatalog';
import {
  bedToSvgPath,
  computeSiteBounds,
  pointInPolygon,
  pointsToAttr,
  polygonCentroid,
  polygonLabelAnchor,
  sampleBedOutline,
} from '../../engine/geometry';
import { useLightDismissDialog } from '../../hooks/useLightDismissDialog';
import {
  buildPlantingPlanPngFileName,
  renderPlantingPlanPngBlob,
} from '../../services/plantingPlanExport';
import { triggerBlobDownload } from '../../services/projectArchive';
import {
  BOTANICAL_ATLAS_THEME,
  getObstacleFill,
  getReadableInkForFill,
} from '../../theme/botanicalAtlas';
import type {
  DesignScenario,
  PlantColorMode,
  PlantSpecies,
  SiteBase,
  UnitSystem,
} from '../../types/domain';
import {
  computeFeatureLabelMaxWidthFt,
  computeObstacleLabelMaxWidthFt,
  wrapLabelLines,
} from '../../utils/labelLayout';
import { getPlantColor, STRATUM_COLORS, SUN_NEED_COLORS } from '../../utils/plantColors';
import { formatLength, FT_TO_M } from '../../utils/units';
import { PlantSchedulePanel } from '../overlays/PlantSchedulePanel';

export interface PlantingPlanModalProps {
  isOpen: boolean;
  site: SiteBase;
  scenario: DesignScenario;
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  units: UnitSystem;
  plantColorMode: PlantColorMode;
  onClose: () => void;
  onDownloadPng?: (svg: SVGSVGElement) => void | Promise<void>;
  onPrint?: () => void;
}

export const PlantingPlanModal: React.FC<PlantingPlanModalProps> = ({
  isOpen,
  site,
  scenario,
  speciesMap,
  units,
  plantColorMode,
  onClose,
  onDownloadPng,
  onPrint,
}) => {
  const titleId = useId();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExportingPng, setIsExportingPng] = useState(false);

  const { dialogRef, closeDialog } = useLightDismissDialog({
    isOpen,
    lightDismiss: true,
    onClose: () => onClose(),
  });

  const bounds = useMemo(
    () => computeSiteBounds(site.lotWidthFt, site.lotHeightFt, site.lotBoundary),
    [site.lotBoundary, site.lotHeightFt, site.lotWidthFt],
  );

  const padX = 8;
  const padTop = 8;
  const padBottom = 14;
  const vbX = bounds.minX - padX;
  const vbY = bounds.minY - padTop;
  const vbWidth = bounds.width + padX * 2;
  const vbHeight = bounds.height + padTop + padBottom;

  // Calibrated scale bar in world units (20 ft imperial, 5 m metric)
  const scaleWorldLen = units === 'metric' ? 5 / FT_TO_M : 20;
  const scaleLabel = units === 'metric' ? '5 m' : '20 ft';
  const scaleX = bounds.minX + 2;
  const scaleY = bounds.maxY + 7.5;

  // North arrow positioned in top-right architectural margin
  const northX = bounds.maxX - 3;
  const northY = bounds.minY + 3;

  const sortedPlacements = useMemo(() => {
    return [...scenario.plantPlacements].sort((a, b) => {
      const spA = speciesMap.get(a.speciesId);
      const spB = speciesMap.get(b.speciesId);
      const orderA = spA ? STRATUM_ORDER[spA.stratum] : 99;
      const orderB = spB ? STRATUM_ORDER[spB.stratum] : 99;
      return orderA - orderB;
    });
  }, [scenario.plantPlacements, speciesMap]);

  const keptFeatures = useMemo(
    () =>
      site.existingFeatures.filter(
        (feat) => (scenario.featureStatuses[feat.id] ?? 'Keep') === 'Keep',
      ),
    [scenario.featureStatuses, site.existingFeatures],
  );
  const removedFeatures = useMemo(
    () =>
      site.existingFeatures.filter(
        (feat) => (scenario.featureStatuses[feat.id] ?? 'Keep') === 'Remove',
      ),
    [scenario.featureStatuses, site.existingFeatures],
  );

  const handleDownloadPng = async () => {
    const svg = svgRef.current;
    if (!svg) return;
    setExportError(null);
    if (onDownloadPng) {
      await onDownloadPng(svg);
      return;
    }
    setIsExportingPng(true);
    try {
      const blob = await renderPlantingPlanPngBlob(svg, {
        site,
        scenario,
        speciesMap,
        units,
      });
      triggerBlobDownload(blob, buildPlantingPlanPngFileName(site.propertyName, scenario.name));
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Unable to export PNG.');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handlePrint = () => {
    if (onPrint) {
      onPrint();
      return;
    }
    window.print();
  };

  const { canvas } = BOTANICAL_ATLAS_THEME;

  return (
    <dialog
      ref={dialogRef}
      className="gb-dialog gb-dialog-wide"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {isOpen && (
        <>
          <div className="dialog-header dialog-print-hide">
        <div>
          <h1 id={titleId} className="dialog-title">
            Architectural Planting Plan
          </h1>
          <p className="dialog-subtitle">
            Annotated 2D sheet ready for PNG raster export or Print / Save PDF.
          </p>
        </div>

        <div className="planting-plan-toolbar">
          <button
            type="button"
            className="btn-secondary"
            disabled={isExportingPng}
            onClick={() => void handleDownloadPng()}
          >
            <Download size={14} aria-hidden="true" />
            <span>{isExportingPng ? 'Rendering PNG…' : 'Download PNG'}</span>
          </button>
          <button type="button" className="btn-primary" onClick={handlePrint} autoFocus>
            <Printer size={14} aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Close Planting Plan"
            onClick={() => closeDialog('cancel')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="planting-plan-scroll">
        {exportError && <p className="drawer-banner warn dialog-print-hide">{exportError}</p>}

        <article className="planting-plan-sheet">
          {/* Property Title Block */}
          <header className="plan-title-block">
            <div className="plan-title-main">
              <div className="plan-eyebrow">GARDENBEAVER · PLANTING PLAN</div>
              <h2 className="plan-property-title">{site.propertyName}</h2>
              <p className="plan-address">{site.address}</p>
            </div>

            <dl className="plan-meta-grid">
              <div>
                <dt>Design Scenario</dt>
                <dd>{scenario.name}</dd>
              </div>
              <div>
                <dt>Hardiness</dt>
                <dd className="mono-val">
                  Zone {site.usdaZone}
                  {site.usdaSubzone}
                </dd>
              </div>
              <div>
                <dt>Lot &amp; North</dt>
                <dd className="mono-val">
                  {formatLength(site.lotWidthFt, units, 0)} ×{' '}
                  {formatLength(site.lotHeightFt, units, 0)} · {Math.round(site.northAngleDeg)}° N
                </dd>
              </div>
              <div>
                <dt>Color Key</dt>
                <dd>
                  {plantColorMode === 'stratum'
                    ? 'Vertical Stratum'
                    : plantColorMode === 'sun'
                      ? 'Sun Range'
                      : 'Bloom Color'}
                </dd>
              </div>
            </dl>
          </header>

          {/* Architectural 2D Sheet SVG */}
          <div className="plan-svg-frame">
            <svg
              ref={svgRef}
              data-canvas="planting-plan-svg"
              className="plan-svg"
              viewBox={`${vbX} ${vbY} ${vbWidth} ${vbHeight}`}
              role="img"
              aria-label={`Architectural Planting Plan for ${site.propertyName} — ${scenario.name}`}
            >
              <rect x={vbX} y={vbY} width={vbWidth} height={vbHeight} fill="#FCFBF7" />

              {/* Lot lawn and architectural boundary */}
              {site.lotBoundary.length >= 3 && (
                <>
                  <polygon
                    points={pointsToAttr(site.lotBoundary)}
                    fill="#F3F7EF"
                    stroke={canvas.lotStroke}
                    strokeWidth={0.42}
                    strokeDasharray="2.8 1.2 0.5 1.2"
                  />
                </>
              )}

              {/* Garden Beds */}
              {scenario.gardenBeds.map((bed) => {
                const pathD = bedToSvgPath(bed.vertices, bed.cutouts);
                if (!pathD) return null;
                const sampled = sampleBedOutline(bed.vertices);
                const centroid = polygonCentroid(sampled.length > 0 ? sampled : bed.vertices);
                return (
                  <g key={bed.id}>
                    <path
                      d={pathD}
                      fill="#DFCBB0"
                      fillOpacity={0.55}
                      fillRule="evenodd"
                      stroke={canvas.bedStroke}
                      strokeWidth={0.35}
                    />
                    <text
                      x={centroid.x}
                      y={centroid.y}
                      textAnchor="middle"
                      fontSize={1.35}
                      fontWeight={700}
                      fill="#4B3621"
                      paintOrder="stroke"
                      stroke="#FCFBF7"
                      strokeWidth={0.35}
                    >
                      {bed.name}
                    </text>
                  </g>
                );
              })}

              {/* Obstacles with custom fixture colors & adaptive contrast */}
              {site.obstacles.map((obs) => {
                const fill = getObstacleFill(obs);
                const anchor = polygonLabelAnchor(obs.points);
                const labelX = anchor.x + (obs.labelOffset?.x ?? 0);
                const labelY = anchor.y + (obs.labelOffset?.y ?? 0);
                const fontSize = obs.kind === 'house' ? 1.75 : 1.3;
                const labelInside = pointInPolygon({ x: labelX, y: labelY }, obs.points);
                const labelFill =
                  obs.color && labelInside ? getReadableInkForFill(obs.color) : canvas.structureText;
                const labelHalo = obs.color && labelInside ? obs.color : '#FCFBF7';
                const lines = obs.wrapLabel
                  ? wrapLabelLines(
                      obs.name,
                      computeObstacleLabelMaxWidthFt(obs.points, { x: labelX, y: labelY }),
                      fontSize,
                    )
                  : [obs.name];
                const lineHeight = fontSize * 1.18;
                const firstY = labelY - ((lines.length - 1) * lineHeight) / 2;

                return (
                  <g key={obs.id}>
                    <polygon
                      points={pointsToAttr(obs.points)}
                      fill={fill}
                      stroke={canvas.structureStroke}
                      strokeWidth={obs.kind === 'fence' ? 0.24 : 0.36}
                    />
                    {obs.kind !== 'fence' && (
                      <text
                        x={labelX}
                        y={labelY}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fill={labelFill}
                        fontSize={fontSize}
                        fontWeight={600}
                        paintOrder="stroke"
                        stroke={labelHalo}
                        strokeWidth={0.32}
                      >
                        {lines.length === 1
                          ? lines[0]
                          : lines.map((line, idx) => (
                              <tspan
                                key={idx}
                                x={labelX}
                                y={firstY + idx * lineHeight}
                                dominantBaseline="central"
                              >
                                {line}
                              </tspan>
                            ))}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Existing Features: Kept vs Removed architectural callouts */}
              {site.existingFeatures.map((feat) => {
                const isRemoved = (scenario.featureStatuses[feat.id] ?? 'Keep') === 'Remove';
                const strokeColor = isRemoved ? '#B83D24' : (feat.color ?? canvas.fixedTreeStroke);
                const calloutTag = isRemoved ? 'Remove' : 'Keep';
                const labelX = feat.center.x + (feat.labelOffset?.x ?? 0);
                const labelY = feat.center.y + feat.canopyRadiusFt + 1.6 + (feat.labelOffset?.y ?? 0);
                const fullText = `${feat.name} (${calloutTag})`;
                const fontSize = 1.2;
                const lines = feat.wrapLabel
                  ? wrapLabelLines(
                      fullText,
                      computeFeatureLabelMaxWidthFt(feat.canopyRadiusFt),
                      fontSize,
                    )
                  : [fullText];
                const lineHeight = fontSize * 1.18;
                const firstY = labelY - ((lines.length - 1) * lineHeight) / 2;

                return (
                  <g
                    key={feat.id}
                    data-callout={isRemoved ? 'remove' : 'keep'}
                    opacity={isRemoved ? 0.72 : 0.88}
                  >
                    <circle
                      cx={feat.center.x}
                      cy={feat.center.y}
                      r={feat.canopyRadiusFt}
                      fill={isRemoved ? '#FFEAE6' : '#EFECE2'}
                      fillOpacity={0.28}
                      stroke={strokeColor}
                      strokeWidth={0.3}
                      strokeDasharray={isRemoved ? '1.2 0.8' : '0.8 0.5'}
                    />
                    <circle
                      cx={feat.center.x}
                      cy={feat.center.y}
                      r={Math.max(0.35, feat.trunkRadiusFt)}
                      fill="#FCFBF7"
                      stroke={strokeColor}
                      strokeWidth={0.24}
                    />
                    <text
                      x={labelX}
                      y={labelY}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={fontSize}
                      fontWeight={700}
                      fill={isRemoved ? '#9E260E' : '#3E4B43'}
                      paintOrder="stroke"
                      stroke="#FCFBF7"
                      strokeWidth={0.35}
                    >
                      {lines.length === 1
                        ? lines[0]
                        : lines.map((line, idx) => (
                            <tspan
                              key={idx}
                              x={labelX}
                              y={firstY + idx * lineHeight}
                              dominantBaseline="central"
                            >
                              {line}
                            </tspan>
                          ))}
                    </text>
                  </g>
                );
              })}

              {/* Mature Color-Coded Plant Placements */}
              {sortedPlacements.map((pl) => {
                const species = speciesMap.get(pl.speciesId);
                if (!species) return null;
                const radius = Math.max(0.45, species.matureWidthFt / 2);
                const swatch = getPlantColor(species, plantColorMode);
                const isTree = species.stratum === 'Tree';
                return (
                  <g key={pl.id} data-plan-plant={pl.id}>
                    <circle
                      cx={pl.x}
                      cy={pl.y}
                      r={radius + 0.22}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeWidth={0.45}
                    />
                    <circle
                      cx={pl.x}
                      cy={pl.y}
                      r={radius}
                      fill={swatch.fill}
                      fillOpacity={isTree ? 0.38 : 0.86}
                      stroke={swatch.stroke}
                      strokeWidth={0.28}
                    />
                    {radius >= 0.7 && (
                      <circle
                        cx={pl.x}
                        cy={pl.y}
                        r={Math.max(0.28, radius * 0.72)}
                        fill="none"
                        stroke={isTree ? swatch.stroke : swatch.textColor}
                        strokeOpacity={0.38}
                        strokeWidth={0.14}
                        strokeDasharray={species.foliage === 'Deciduous' ? '0.6 0.45' : undefined}
                      />
                    )}
                    <text
                      x={pl.x}
                      y={pl.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontFamily="'JetBrains Mono', monospace"
                      fontSize={Math.max(0.68, Math.min(1.22, radius * 0.62))}
                      fontWeight={700}
                      fill={isTree ? '#0C4223' : swatch.textColor}
                      paintOrder={isTree ? 'stroke' : undefined}
                      stroke={isTree ? '#FFFFFF' : undefined}
                      strokeWidth={isTree ? 0.3 : undefined}
                    >
                      {species.code}
                    </text>
                  </g>
                );
              })}

              {/* Calibrated Scale Bar */}
              <g data-annotation="scale-bar" transform={`translate(${scaleX}, ${scaleY})`}>
                <rect x={-0.6} y={-2.2} width={scaleWorldLen + 5.2} height={4.6} rx={0.6} fill="#FCFBF7" fillOpacity={0.92} stroke="#D5CFC0" strokeWidth={0.18} />
                <line x1={0} y1={0} x2={scaleWorldLen} y2={0} stroke="#1C3429" strokeWidth={0.42} />
                <line x1={0} y1={-0.8} x2={0} y2={0.8} stroke="#1C3429" strokeWidth={0.35} />
                <line
                  x1={scaleWorldLen / 2}
                  y1={-0.5}
                  x2={scaleWorldLen / 2}
                  y2={0.5}
                  stroke="#1C3429"
                  strokeWidth={0.28}
                />
                <line
                  x1={scaleWorldLen}
                  y1={-0.8}
                  x2={scaleWorldLen}
                  y2={0.8}
                  stroke="#1C3429"
                  strokeWidth={0.35}
                />
                <text x={0} y={2} fontSize={1.25} fontWeight={700} fill="#1C3429" fontFamily="'JetBrains Mono', monospace">
                  0
                </text>
                <text
                  x={scaleWorldLen}
                  y={2}
                  textAnchor="end"
                  fontSize={1.25}
                  fontWeight={700}
                  fill="#1C3429"
                  fontFamily="'JetBrains Mono', monospace"
                >
                  {scaleLabel}
                </text>
              </g>

              {/* Architectural Compass North Arrow */}
              <g
                data-annotation="north-arrow"
                transform={`translate(${northX}, ${northY})`}
              >
                <circle r={4.2} fill="#FCFBF7" fillOpacity={0.94} stroke="#1C3429" strokeWidth={0.25} />
                <g transform={`rotate(${site.northAngleDeg})`}>
                  <polygon points="0,-3.2 1.1,1.5 0,0.6 -1.1,1.5" fill="#B85D3B" stroke="#1C3429" strokeWidth={0.18} />
                  <text
                    x={0}
                    y={3.1}
                    textAnchor="middle"
                    fontSize={1.4}
                    fontWeight={800}
                    fill="#1C3429"
                    fontFamily="'JetBrains Mono', monospace"
                  >
                    N
                  </text>
                </g>
              </g>
            </svg>
          </div>

          {/* Key & Existing Feature Callouts */}
          <section className="plan-legend-row" aria-label="Planting Plan legend and existing feature callouts">
            <div className="plan-key-group">
              <span className="section-label">Symbol Color Key</span>
              <div className="plan-swatches">
                {plantColorMode === 'stratum' &&
                  (Object.entries(STRATUM_COLORS) as [string, { fill: string; stroke: string }][]).map(
                    ([stratum, pair]) => (
                      <span key={stratum} className="legend-swatch-item">
                        <span
                          className="legend-swatch-dot"
                          style={{ background: pair.fill, borderColor: pair.stroke }}
                        />
                        <span>{stratum}</span>
                      </span>
                    ),
                  )}
                {plantColorMode === 'sun' &&
                  SUN_NEED_COLORS.map((band) => (
                    <span key={band.key} className="legend-swatch-item">
                      <span
                        className="legend-swatch-dot"
                        style={{ background: band.fill, borderColor: band.stroke }}
                      />
                      <span>{band.label}</span>
                    </span>
                  ))}
                {plantColorMode === 'bloom' && (
                  <span className="micro-caption">
                    Symbols colored by species bloom color; inner ring solid = Evergreen, dashed = Deciduous.
                  </span>
                )}
              </div>
            </div>

            <div className="plan-callout-group">
              <span className="section-label">Existing Features</span>
              <p className="micro-caption">
                <strong>Keep ({keptFeatures.length}):</strong>{' '}
                {keptFeatures.length > 0 ? keptFeatures.map((f) => f.name).join(', ') : 'None'}
              </p>
              {removedFeatures.length > 0 && (
                <p className="micro-caption plan-remove-note">
                  <strong>Remove ({removedFeatures.length}):</strong>{' '}
                  {removedFeatures.map((f) => f.name).join(', ')}
                </p>
              )}
            </div>
          </section>

          {/* Embedded Plant Schedule */}
          <PlantSchedulePanel
            site={site}
            scenario={scenario}
            speciesMap={speciesMap}
            units={units}
            variant="embedded"
          />
        </article>
      </div>
        </>
      )}
    </dialog>
  );
};
