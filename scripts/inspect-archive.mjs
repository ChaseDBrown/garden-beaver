#!/usr/bin/env node
import fs from 'node:fs';
import { strFromU8, unzipSync } from 'fflate';

const archivePath = process.argv[2];
if (!archivePath) {
  console.error('Usage: npm run inspect:archive -- <path-to-file.gardenbeaver>');
  process.exit(1);
}

const bytes = new Uint8Array(fs.readFileSync(archivePath));
const entries = unzipSync(bytes);
const projectEntry = entries['project.json'];
if (!projectEntry) {
  console.error(`Missing project.json inside ${archivePath}`);
  process.exit(1);
}

const archive = JSON.parse(strFromU8(projectEntry));
const site = archive.site ?? {};
const survey = site.propertySurvey ?? null;

console.log(`Property: ${site.propertyName ?? '(unnamed)'}`);
console.log(`Address:  ${site.address ?? '(none)'}`);
console.log(`Lat/Lon:  ${site.latitude}, ${site.longitude} (USDA ${site.usdaZone ?? '?'}${site.usdaSubzone ?? ''})`);
console.log(`Lot:      ${site.lotWidthFt} ft x ${site.lotHeightFt} ft · North: ${site.northAngleDeg}°`);

if (Array.isArray(site.lotBoundary) && site.lotBoundary.length >= 3) {
  const xs = site.lotBoundary.map((p) => p.x);
  const ys = site.lotBoundary.map((p) => p.y);
  const w = (Math.max(...xs) - Math.min(...xs)).toFixed(1);
  const h = (Math.max(...ys) - Math.min(...ys)).toFixed(1);
  console.log(`Boundary: ${site.lotBoundary.length} pts (${w} ft x ${h} ft)`);
}

if (survey) {
  console.log(
    `Survey:   ${survey.fileName} (${survey.sourceType}, ${survey.widthPx}x${survey.heightPx}px, pdfRenderScale=${survey.pdfRenderScale ?? 'n/a'})`,
  );
  if (survey.lastExtraction) {
    const le = survey.lastExtraction;
    console.log(
      `Extract:  provider=${le.provider} model=${le.model} method=${le.method ?? 'n/a'} cadSnapped=${Boolean(le.cadSnapped)} scale=${le.scaleSource ?? 'n/a'}`,
    );
  }
}

const obstacles = Array.isArray(site.obstacles) ? site.obstacles : [];
console.log(`\nObstacles (${obstacles.length}):`);
for (const [idx, obs] of obstacles.entries()) {
  console.log(
    `  #${idx} [${obs.kind}] ${obs.name} (${obs.points?.length ?? 0} pts, h=${obs.heightFt}ft, shadow=${obs.castsShadow})`,
  );
}

const features = Array.isArray(site.existingFeatures) ? site.existingFeatures : [];
const slopes = Array.isArray(site.slopeZones) ? site.slopeZones : [];
const photos = Array.isArray(site.sitePhotos) ? site.sitePhotos : [];
console.log(`\nExisting Features: ${features.length} | Slope Zones: ${slopes.length} | Site Photos: ${photos.length}`);
