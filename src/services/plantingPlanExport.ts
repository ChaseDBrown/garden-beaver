import { buildPlantSchedule, formatScheduleSpacing } from '../engine/plantSchedule';
import {
  computeRulerMetrics,
  formatRulerReadout,
  resolveRulerDisplayLabel,
} from '../engine/rulers';
import { BOTANICAL_ATLAS_THEME } from '../theme/botanicalAtlas';
import type { DesignScenario, PlantSpecies, SiteBase, UnitSystem } from '../types/domain';
import { formatLength, formatMulchBulk } from '../utils/units';

export interface RenderPlantingPlanPngOptions {
  site: SiteBase;
  scenario: DesignScenario;
  speciesMap: ReadonlyMap<string, PlantSpecies>;
  units: UnitSystem;
  targetWidthPx?: number;
}

/**
 * Serializes the architectural SVG with standalone XML namespace and resolved CSS tokens
 * so it rasterizes cleanly via Image -> Canvas without external stylesheet dependencies.
 */
export function serializeArchitecturalSvg(svgElement: SVGSVGElement): string {
  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  const raw = new XMLSerializer().serializeToString(clone);
  return raw
    .replace(/var\(--font-mono\)/g, "'JetBrains Mono', ui-monospace, monospace")
    .replace(/var\(--font-serif\)/g, "'Fraunces', Georgia, serif")
    .replace(/var\(--font-sans\)/g, "'Plus Jakarta Sans', sans-serif")
    .replace(/var\(--accent\)/g, BOTANICAL_ATLAS_THEME.tokens.accent)
    .replace(/var\(--ink-primary\)/g, BOTANICAL_ATLAS_THEME.tokens.inkPrimary);
}

/**
 * Builds a clean filename for an exported Planting Plan PNG.
 */
export function buildPlantingPlanPngFileName(propertyName: string, scenarioName: string): string {
  const slug = `${propertyName}-${scenarioName}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${slug || 'planting-plan'}.png`;
}

/**
 * Rasterizes the architectural Planting Plan SVG plus property title block and schedule
 * summary strip onto a high-resolution HTMLCanvasElement and returns a PNG Blob.
 */
export async function renderPlantingPlanPngBlob(
  svgElement: SVGSVGElement,
  options: RenderPlantingPlanPngOptions,
): Promise<Blob> {
  const { site, scenario, speciesMap, units, targetWidthPx = 2200 } = options;
  const viewBox = svgElement.viewBox.baseVal;
  const vbW = viewBox && viewBox.width > 0 ? viewBox.width : Math.max(40, site.lotWidthFt + 12);
  const vbH = viewBox && viewBox.height > 0 ? viewBox.height : Math.max(40, site.lotHeightFt + 12);

  const schedule = buildPlantSchedule(site, scenario, speciesMap);

  const headerHeight = 148;
  const pad = 48;
  const drawingWidth = targetWidthPx - pad * 2;
  const drawingHeight = Math.round(drawingWidth * (vbH / vbW));

  const scheduleGap = 28;
  const hasRemoved = schedule.removedExistingFeatures.length > 0;
  const hasRulers = schedule.rulers.length > 0;
  const summaryBandHeight = 68 + (hasRemoved ? 36 : 0) + (hasRulers ? 36 : 0);
  const tableHeaderHeight = 44;
  const tableRowHeight = 38;
  const tableBodyHeight = Math.max(1, schedule.rows.length) * tableRowHeight;
  const scheduleSectionHeight = summaryBandHeight + tableHeaderHeight + tableBodyHeight + 16;

  const canvasWidth = targetWidthPx;
  const canvasHeight = headerHeight + drawingHeight + scheduleGap + scheduleSectionHeight + pad;

  const svgMarkup = serializeArchitecturalSvg(svgElement);
  const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize Planting Plan SVG.'));
      image.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Unable to acquire 2D canvas context for PNG export.');
    }

    // Paper sheet background
    ctx.fillStyle = '#fcfbf7';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Outer architectural border
    ctx.strokeStyle = '#1c3429';
    ctx.lineWidth = 3;
    ctx.strokeRect(24, 24, canvasWidth - 48, canvasHeight - 48);

    // Title block
    ctx.fillStyle = '#1c3429';
    ctx.font = '700 40px Georgia, serif';
    ctx.fillText(`Planting Plan — ${site.propertyName}`, pad, 82);

    ctx.fillStyle = '#4a5950';
    ctx.font = '500 24px sans-serif';
    ctx.fillText(
      `Design Scenario: ${scenario.name}  ·  USDA Zone ${site.usdaZone}${site.usdaSubzone}  ·  North ${Math.round(site.northAngleDeg)}°  ·  ${site.address}`,
      pad,
      120,
    );

    // Architectural SVG plan
    ctx.drawImage(img, pad, headerHeight, drawingWidth, drawingHeight);

    // Embedded full Plant Schedule section
    const sectionTop = headerHeight + drawingHeight + scheduleGap;
    ctx.fillStyle = '#f7f5ee';
    ctx.fillRect(pad, sectionTop, drawingWidth, scheduleSectionHeight);
    ctx.strokeStyle = '#d5cfc0';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, sectionTop, drawingWidth, scheduleSectionHeight);

    const innerLeft = pad + 20;
    const innerWidth = drawingWidth - 40;

    ctx.fillStyle = '#1c3429';
    ctx.font = '700 24px Georgia, serif';
    const mulchText = `${formatMulchBulk(schedule.totalMulchCuFt, units)} (${schedule.totalMulchBags2CuFt} × 2 cu ft bags)`;
    ctx.fillText(
      `Plant Schedule: ${schedule.totalPlants} plants (${schedule.rows.length} species)  ·  Bulk Mulch: ${mulchText}`,
      innerLeft,
      sectionTop + 38,
      innerWidth,
    );

    let nextNoteY = sectionTop + 74;
    if (schedule.removedExistingFeatures.length > 0) {
      ctx.fillStyle = '#9e260e';
      ctx.font = '600 18px sans-serif';
      const removedNames = schedule.removedExistingFeatures.map((f) => f.name).join(', ');
      ctx.fillText(`Remove Existing Features: ${removedNames}`, innerLeft, nextNoteY, innerWidth);
      nextNoteY += 34;
    }

    if (schedule.rulers.length > 0) {
      ctx.fillStyle = '#1c3429';
      ctx.font = '600 17px ui-monospace, monospace';
      const rulerSummary = schedule.rulers
        .map((ruler, idx) => {
          const metrics = computeRulerMetrics(ruler, scenario.plantPlacements, speciesMap);
          return `${resolveRulerDisplayLabel(ruler, idx)}: ${formatRulerReadout(metrics, units)}`;
        })
        .join('  ·  ');
      ctx.fillText(`Spacing Measurements: ${rulerSummary}`, innerLeft, nextNoteY, innerWidth);
    }

    // Column layout (Code, Plant, Stratum, Qty, Spread, Spacing, Sun, Beds)
    const columns = [
      { label: 'Code', x: 0, width: Math.round(innerWidth * 0.06) },
      { label: 'Plant', x: Math.round(innerWidth * 0.06), width: Math.round(innerWidth * 0.27) },
      { label: 'Stratum', x: Math.round(innerWidth * 0.33), width: Math.round(innerWidth * 0.11) },
      { label: 'Qty', x: Math.round(innerWidth * 0.44), width: Math.round(innerWidth * 0.05) },
      { label: 'Spread', x: Math.round(innerWidth * 0.49), width: Math.round(innerWidth * 0.09) },
      { label: 'Spacing', x: Math.round(innerWidth * 0.58), width: Math.round(innerWidth * 0.12) },
      { label: 'Sun', x: Math.round(innerWidth * 0.70), width: Math.round(innerWidth * 0.09) },
      { label: 'Beds', x: Math.round(innerWidth * 0.79), width: Math.round(innerWidth * 0.21) },
    ] as const;

    const tableHeaderTop = sectionTop + summaryBandHeight;
    ctx.fillStyle = '#ece8dc';
    ctx.fillRect(pad + 2, tableHeaderTop, drawingWidth - 4, tableHeaderHeight);
    ctx.fillStyle = '#1c3429';
    ctx.font = '700 17px sans-serif';
    for (const col of columns) {
      ctx.fillText(col.label, innerLeft + col.x, tableHeaderTop + 28, col.width - 10);
    }
    ctx.fillStyle = '#b8b19f';
    ctx.fillRect(pad + 2, tableHeaderTop + tableHeaderHeight - 1, drawingWidth - 4, 2);

    const rowsTop = tableHeaderTop + tableHeaderHeight;
    if (schedule.rows.length === 0) {
      ctx.fillStyle = '#6c776f';
      ctx.font = '500 17px sans-serif';
      ctx.fillText('No plants placed in this Design Scenario.', innerLeft, rowsTop + 25, innerWidth);
    } else {
      schedule.rows.forEach((row, idx) => {
        const rowTop = rowsTop + idx * tableRowHeight;
        if (idx % 2 === 1) {
          ctx.fillStyle = '#fcfbf7';
          ctx.fillRect(pad + 2, rowTop, drawingWidth - 4, tableRowHeight);
        }
        const textY = rowTop + 25;
        ctx.fillStyle = '#1c3429';
        ctx.font = '700 16px ui-monospace, monospace';
        ctx.fillText(row.species.code, innerLeft + columns[0].x, textY, columns[0].width - 10);

        ctx.font = '600 16px sans-serif';
        const plantLabel = row.species.botanicalName
          ? `${row.species.commonName} (${row.species.botanicalName})`
          : row.species.commonName;
        ctx.fillText(plantLabel, innerLeft + columns[1].x, textY, columns[1].width - 12);

        ctx.fillStyle = '#4a5950';
        ctx.font = '500 16px sans-serif';
        ctx.fillText(row.species.stratum, innerLeft + columns[2].x, textY, columns[2].width - 10);

        ctx.font = '600 16px ui-monospace, monospace';
        ctx.fillText(String(row.quantity), innerLeft + columns[3].x, textY, columns[3].width - 10);
        ctx.fillText(
          formatLength(row.species.matureWidthFt, units, 1),
          innerLeft + columns[4].x,
          textY,
          columns[4].width - 10,
        );
        ctx.fillText(
          formatScheduleSpacing(row, units),
          innerLeft + columns[5].x,
          textY,
          columns[5].width - 10,
        );
        ctx.fillText(
          `${row.species.sunMinHours}–${row.species.sunMaxHours}h`,
          innerLeft + columns[6].x,
          textY,
          columns[6].width - 10,
        );

        ctx.font = '500 15px sans-serif';
        ctx.fillText(row.bedNames.join(', '), innerLeft + columns[7].x, textY, columns[7].width - 10);

        ctx.fillStyle = '#d5cfc0';
        ctx.fillRect(pad + 2, rowTop + tableRowHeight - 1, drawingWidth - 4, 1);
      });
    }

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Canvas failed to produce PNG image.'));
          }
        },
        'image/png',
        1,
      );
    });

    return pngBlob;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
