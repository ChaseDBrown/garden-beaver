import { buildPlantSchedule } from '../engine/plantSchedule';
import { BOTANICAL_ATLAS_THEME } from '../theme/botanicalAtlas';
import type { DesignScenario, PlantSpecies, SiteBase, UnitSystem } from '../types/domain';
import { formatMulchBulk } from '../utils/units';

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

  const headerHeight = 148;
  const footerHeight = 120;
  const pad = 48;
  const drawingWidth = targetWidthPx - pad * 2;
  const drawingHeight = Math.round(drawingWidth * (vbH / vbW));
  const canvasWidth = targetWidthPx;
  const canvasHeight = headerHeight + drawingHeight + footerHeight + pad;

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

    // Footer Plant Schedule summary strip
    const schedule = buildPlantSchedule(site, scenario, speciesMap);
    const footerTop = headerHeight + drawingHeight + 24;
    ctx.fillStyle = '#f7f5ee';
    ctx.fillRect(pad, footerTop, drawingWidth, footerHeight - 28);
    ctx.strokeStyle = '#d5cfc0';
    ctx.lineWidth = 2;
    ctx.strokeRect(pad, footerTop, drawingWidth, footerHeight - 28);

    ctx.fillStyle = '#1c3429';
    ctx.font = '700 22px sans-serif';
    const mulchText = `${formatMulchBulk(schedule.totalMulchCuFt, units)} (${schedule.totalMulchBags2CuFt} × 2 cu ft bags)`;
    ctx.fillText(
      `Plant Schedule: ${schedule.totalPlants} plants (${schedule.rows.length} species)  ·  Bulk Mulch: ${mulchText}`,
      pad + 20,
      footerTop + 36,
    );

    ctx.fillStyle = '#4a5950';
    ctx.font = '500 19px sans-serif';
    const topSpecies = schedule.rows
      .slice(0, 6)
      .map((r) => `${r.species.code} ×${r.quantity} ${r.species.commonName}`)
      .join('  |  ');
    const removeNote =
      schedule.removedExistingFeatures.length > 0
        ? `   ·   Remove: ${schedule.removedExistingFeatures.map((f) => f.name).join(', ')}`
        : '';
    ctx.fillText(`${topSpecies}${removeNote}`, pad + 20, footerTop + 70, drawingWidth - 40);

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
