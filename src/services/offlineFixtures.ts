import type { VisionSiteContext } from './providerTransport';
import type { SitePhotoAnalysisOutput, VisionExtractionOutput } from './visionSchemas';

export function buildOfflineFixtureExtraction(
  siteContext?: VisionSiteContext,
): VisionExtractionOutput {
  const photos = siteContext?.sitePhotoIds ?? [];
  const photo1Id = photos[0]?.id ?? 'photo-1';
  const photo2Id = photos[1]?.id ?? photos[0]?.id ?? 'photo-2';
  const photo3Id = photos[2]?.id ?? photos[0]?.id ?? 'photo-3';

  return {
    coordinateSpace: 'feet',
    propertyName: siteContext?.propertyName?.trim() || '742 Maplewood Residence (Survey Extracted)',
    address: siteContext?.address?.trim() || '742 Maplewood Dr, Raleigh, NC 27607',
    latitude: 35.78,
    longitude: -78.64,
    usdaZone: 8,
    usdaSubzone: 'a',
    lotWidthFt: 80,
    lotHeightFt: 110,
    northAngleDeg: 18,
    calibration: {
      p1: { x: 4, y: 102 },
      p2: { x: 76, y: 102 },
      knownDistanceFt: 72,
    },
    lotBoundary: [
      { x: 4, y: 4 },
      { x: 76, y: 4 },
      { x: 76, y: 106 },
      { x: 4, y: 106 },
    ],
    obstacles: [
      {
        id: 'obs-extracted-house',
        name: 'Main Residence (2-Story)',
        kind: 'house',
        points: [
          { x: 18, y: 34 },
          { x: 56, y: 34 },
          { x: 56, y: 66 },
          { x: 18, y: 66 },
        ],
        heightFt: 24,
        castsShadow: true,
        isFoundation: true,
      },
      {
        id: 'obs-extracted-porch',
        name: 'Covered Front Porch',
        kind: 'porch',
        points: [
          { x: 25, y: 66 },
          { x: 45, y: 66 },
          { x: 45, y: 73 },
          { x: 25, y: 73 },
        ],
        heightFt: 11,
        castsShadow: true,
        isFoundation: true,
      },
      {
        id: 'obs-extracted-patio',
        name: 'Flagstone Back Patio',
        kind: 'hardscape',
        points: [
          { x: 24, y: 21 },
          { x: 48, y: 21 },
          { x: 48, y: 34 },
          { x: 24, y: 34 },
        ],
        heightFt: 0,
        castsShadow: false,
        isHardscape: true,
      },
      {
        id: 'obs-extracted-driveway',
        name: 'Concrete Driveway',
        kind: 'hardscape',
        points: [
          { x: 56, y: 40 },
          { x: 72, y: 40 },
          { x: 72, y: 106 },
          { x: 56, y: 106 },
        ],
        heightFt: 0,
        castsShadow: false,
        isHardscape: true,
      },
      {
        id: 'obs-extracted-fence-west',
        name: 'West Privacy Fence',
        kind: 'fence',
        points: [
          { x: 4, y: 4 },
          { x: 5.2, y: 4 },
          { x: 5.2, y: 64 },
          { x: 4, y: 64 },
        ],
        heightFt: 6,
        castsShadow: true,
      },
    ],
    existingFeatures: [
      {
        id: 'feat-extracted-maple',
        name: 'Mature Red Maple',
        kind: 'tree',
        stratum: 'Tree',
        center: { x: 18, y: 86 },
        canopyRadiusFt: 14,
        trunkRadiusFt: 1.5,
        heightFt: 34,
        transmission: 'Dappled',
        sourcePhotoId: photo1Id,
        notes: 'Extracted from Property Survey & Site Photo canopy silhouette.',
      },
      {
        id: 'feat-extracted-holly',
        name: 'Foundation Burford Holly',
        kind: 'shrub',
        stratum: 'Shrub',
        center: { x: 22, y: 71 },
        canopyRadiusFt: 3.5,
        trunkRadiusFt: 0.4,
        heightFt: 7,
        transmission: 'Full Shade',
        sourcePhotoId: photo1Id,
        notes: 'Photo-detected evergreen foundation shrub.',
      },
      {
        id: 'feat-extracted-cypress',
        name: 'West Screening Cypress',
        kind: 'tree',
        stratum: 'Tree',
        center: { x: 9, y: 42 },
        canopyRadiusFt: 7.5,
        trunkRadiusFt: 0.8,
        heightFt: 26,
        transmission: 'Full Shade',
        sourcePhotoId: photo2Id,
        notes: 'Detected along west fence line.',
      },
      {
        id: 'feat-extracted-hydrangea',
        name: 'Existing Oakleaf Hydrangea',
        kind: 'shrub',
        stratum: 'Shrub',
        center: { x: 50, y: 27 },
        canopyRadiusFt: 3.2,
        trunkRadiusFt: 0.3,
        heightFt: 5.5,
        transmission: 'Dappled',
        sourcePhotoId: photo3Id,
        notes: 'Photo-detected patio corner shrub.',
      },
    ],
    slopeZones: [
      {
        id: 'slope-extracted-front',
        name: 'Front Yard Street Grade',
        points: [
          { x: 4, y: 74 },
          { x: 76, y: 74 },
          { x: 76, y: 106 },
          { x: 4, y: 106 },
        ],
        steepness: 'Gentle',
        drainage: 'Average',
        flowAngleDeg: 180,
        notes: 'Survey grade arrows indicate gentle drainage toward street.',
      },
      {
        id: 'slope-extracted-rear',
        name: 'Rear Swale Pocket',
        points: [
          { x: 4, y: 4 },
          { x: 76, y: 4 },
          { x: 76, y: 24 },
          { x: 4, y: 24 },
        ],
        steepness: 'Moderate',
        drainage: 'Wet',
        flowAngleDeg: 10,
        notes: 'Low rear corner holds runoff after heavy rain.',
      },
    ],
    strippedClutter: [
      '10 ft Utility & Drainage Easement',
      '25 ft Front Building Setback Line',
      'Registered Land Surveyor Stamp & Seal',
      'Metes & Bounds Bearing Labels (N18°14\'E)',
      '2 ft Topographic Contour Lines',
    ],
  };
}

export function buildOfflineFixturePhotoAnalysis(
  siteContext?: VisionSiteContext,
): SitePhotoAnalysisOutput {
  const photos = siteContext?.sitePhotoIds ?? [];
  const photo1Id = photos[0]?.id ?? 'photo-1';
  const photo2Id = photos[1]?.id ?? photo1Id;
  const summary = siteContext?.existingSiteSummary;
  const firstHouse = summary?.obstacles.find((obs) => obs.kind === 'house') ?? summary?.obstacles[0];
  const lotW = summary?.lotWidthFt ?? siteContext?.lotWidthFt ?? 80;
  const lotH = summary?.lotHeightFt ?? siteContext?.lotHeightFt ?? 100;

  return {
    heightUpdates: firstHouse
      ? [
          {
            obstacleId: firstHouse.id,
            heightFt: Math.max(firstHouse.heightFt, 24),
            notes: 'Confirmed 2-story eave/ridge height from Site Photo perspective.',
          },
        ]
      : [],
    newObstacles: [
      {
        id: 'obs-photo-side-fence',
        name: 'East Wood Privacy Fence',
        kind: 'fence',
        points: [
          { x: Math.max(6, Math.round((lotW - 5.2) * 10) / 10), y: 8 },
          { x: Math.max(7, Math.round((lotW - 4) * 10) / 10), y: 8 },
          { x: Math.max(7, Math.round((lotW - 4) * 10) / 10), y: Math.round(lotH * 0.55) },
          { x: Math.max(6, Math.round((lotW - 5.2) * 10) / 10), y: Math.round(lotH * 0.55) },
        ],
        heightFt: 6,
        castsShadow: true,
        isHardscape: false,
      },
    ],
    newExistingFeatures: [
      {
        id: 'feat-photo-dogwood',
        name: 'Flowering Dogwood',
        kind: 'tree',
        stratum: 'Tree',
        center: {
          x: Math.round(Math.min(lotW - 8, Math.max(8, lotW * 0.22)) * 10) / 10,
          y: Math.round(Math.min(lotH - 8, Math.max(8, lotH * 0.82)) * 10) / 10,
        },
        canopyRadiusFt: 9,
        trunkRadiusFt: 0.7,
        heightFt: 18,
        transmission: 'Dappled',
        sourcePhotoId: photo1Id,
        notes: 'Observed in front yard Site Photo.',
      },
      {
        id: 'feat-photo-azalea-bed',
        name: 'Foundation Azalea Bed',
        kind: 'shrub',
        stratum: 'Shrub',
        center: {
          x: Math.round(Math.min(lotW - 8, Math.max(8, lotW * 0.76)) * 10) / 10,
          y: Math.round(Math.min(lotH - 8, Math.max(8, lotH * 0.78)) * 10) / 10,
        },
        canopyRadiusFt: 4,
        trunkRadiusFt: 0.4,
        heightFt: 5,
        transmission: 'Dappled',
        sourcePhotoId: photo2Id,
        notes: 'Observed along front walk edge in Site Photo.',
      },
    ],
    newSlopeZones: [],
  };
}
