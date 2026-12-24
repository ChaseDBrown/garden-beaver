/**
 * Canonical domain types for GardenBeaver.
 * All type names and string literals follow GLOSSARY.md.
 */

export type UnitSystem = 'imperial' | 'metric';

export type WorkflowTab = 'site-review' | 'sun-beds' | 'planting';

export type PlantColorMode = 'stratum' | 'bloom' | 'sun';

export type VerticalStratum = 'Groundcover' | 'Perennial' | 'Shrub' | 'Tree';

export type SpacingMode = 'Strict' | 'Natural Touch' | 'Massing Drift';

export type FoliageType = 'Evergreen' | 'Deciduous';

export type MoistureLevel = 'Dry' | 'Medium' | 'Wet';

export type SlopeDrainage = 'Dry' | 'Average' | 'Wet';

export type Steepness = 'Flat' | 'Gentle' | 'Moderate' | 'Steep';

export type SunBand = 'Full Shade' | 'Part Shade' | 'Part Sun' | 'Full Sun';

export type SunDisplayMode = 'continuous' | 'bands';

export type FeatureStatus = 'Keep' | 'Remove';

export type LightTransmission = 'Full Shade' | 'Dappled';

export type SunTimeframe =
  | 'growing-season'
  | 'april'
  | 'may'
  | 'june-solstice'
  | 'july'
  | 'august'
  | 'september'
  | 'october';

export type CanvasTool =
  | 'select'
  | 'pan'
  | 'sun-brush'
  | 'draw-bed'
  | 'draw-cutout'
  | 'draw-obstacle'
  | 'draw-slope-zone'
  | 'add-existing';

export type SelectedSiteItem =
  | { kind: 'obstacle'; id: string }
  | { kind: 'existing'; id: string }
  | { kind: 'slope-zone'; id: string };

export interface Point {
  /** Real-world feet east of the property's west origin. */
  x: number;
  /** Real-world feet south of the property's north origin (SVG Y down). */
  y: number;
}

export interface BedVertex {
  x: number;
  y: number;
  smooth: boolean;
}

export type ObstacleKind = 'house' | 'porch' | 'hardscape' | 'fence';

export interface Obstacle {
  id: string;
  name: string;
  kind: ObstacleKind;
  points: Point[];
  heightFt: number;
  castsShadow: boolean;
  isFoundation?: boolean;
  isHardscape?: boolean;
  color?: string;
  /** Relative offset (ft) from the fixture's default label anchor. */
  labelOffset?: Point;
  /** When true, wraps the fixture label across multiple lines to fit its width. */
  wrapLabel?: boolean;
}

export type ExistingFeatureKind = 'tree' | 'shrub' | 'perennial' | 'existing-bed';

export interface ExistingFeature {
  id: string;
  name: string;
  kind: ExistingFeatureKind;
  stratum: VerticalStratum;
  center: Point;
  canopyRadiusFt: number;
  trunkRadiusFt: number;
  heightFt: number;
  transmission: LightTransmission;
  sourcePhotoId?: string;
  color?: string;
  notes: string;
  /** Relative offset (ft) from the fixture's default label anchor. */
  labelOffset?: Point;
  /** When true, wraps the fixture label across multiple lines to fit its width. */
  wrapLabel?: boolean;
}

export interface SlopeZone {
  id: string;
  name: string;
  points: Point[];
  steepness: Steepness;
  drainage: SlopeDrainage;
  /** Compass angle (degrees clockwise from screen top) toward which grade slopes downward. */
  flowAngleDeg: number;
  notes: string;
}

export interface ExtractionRunMetadata {
  provider: string;
  model: string;
  method?: 'extract' | 'refine';
  cadSnapped?: boolean;
  scaleSource?: string;
  scaleText?: string;
  extractedAt: string;
}

export interface PropertySurvey {
  assetId: string;
  pdfAssetId?: string;
  croppedAssetId?: string;
  fileName: string;
  mimeType: string;
  sourceType: 'image' | 'pdf';
  pageCount: number;
  selectedPage: number;
  widthPx: number;
  heightPx: number;
  pdfRenderScale?: number;
  croppedWidthPx?: number;
  croppedHeightPx?: number;
  underlayOffsetXFt?: number;
  underlayOffsetYFt?: number;
  underlayWidthFt?: number;
  underlayHeightFt?: number;
  opacity: number;
  visible: boolean;
  lastExtraction?: ExtractionRunMetadata;
}

export interface SitePhoto {
  id: string;
  title: string;
  position: Point;
  /** Heading in degrees clockwise from screen top (0 = up, 90 = right). */
  headingDeg: number;
  fovDeg: number;
  exifDetected: boolean;
  capturedNote: string;
  extractedInsights: string[];
  sceneKey?: string;
  assetId?: string;
  fileName?: string;
  mimeType?: string;
  exifLatitude?: number;
  exifLongitude?: number;
  exifHeadingDeg?: number;
  takenAt?: string;
  manualPosition?: boolean;
  exifClamped?: boolean;
}

export interface ScaleCalibration {
  p1: Point;
  p2: Point;
  knownDistanceFt: number;
}

export interface SiteBase {
  propertyName: string;
  address: string;
  latitude: number;
  longitude: number;
  usdaZone: number;
  usdaSubzone: 'a' | 'b';
  lotWidthFt: number;
  lotHeightFt: number;
  /** Degrees clockwise from screen top (0 = North is straight up). */
  northAngleDeg: number;
  calibration: ScaleCalibration;
  lotBoundary: Point[];
  obstacles: Obstacle[];
  existingFeatures: ExistingFeature[];
  slopeZones: SlopeZone[];
  sitePhotos: SitePhoto[];
  propertySurvey?: PropertySurvey;
}

export interface GardenBed {
  id: string;
  name: string;
  vertices: BedVertex[];
  cutouts: Point[][];
  mulchType: string;
  mulchDepthInches: number;
  moistureOverride?: MoistureLevel;
  defaultSpacingMode: SpacingMode;
}

export interface PlantSpecies {
  id: string;
  /** 3-letter architectural code for planting plans. */
  code: string;
  commonName: string;
  botanicalName: string;
  stratum: VerticalStratum;
  foliage: FoliageType;
  matureWidthFt: number;
  yearOneWidthFt: number;
  matureHeightFt: number;
  sunMinHours: number;
  sunMaxHours: number;
  zoneMin: number;
  zoneMax: number;
  moisture: MoistureLevel[];
  bloomSeason: string;
  bloomColor: string;
  foliageColor: string;
  isCustom?: boolean;
  notes: string;
}

export interface PlantPlacement {
  id: string;
  bedId: string;
  speciesId: string;
  x: number;
  y: number;
  spacingMode?: SpacingMode;
  /** Optional edge-to-edge canopy clearance override in feet (0 = touching, positive = gap, negative = overlap). */
  minClearanceFt?: number;
  /** When true, suppresses canopy overhang warnings against foundations, hardscape, and property boundaries. */
  allowOverhang?: boolean;
}

export interface SunOverrideStroke {
  id: string;
  x: number;
  y: number;
  radiusFt: number;
  hours: number;
}

export interface ClearanceSettings {
  foundationBufferFt: number;
  hardscapeBufferFt: number;
  lotLineBufferFt: number;
}

export interface MeasurementRuler {
  id: string;
  label?: string;
  p1: Point;
  p2: Point;
  /** Optional Plant Placement IDs when endpoints are snapped to plant centers. */
  startPlacementId?: string;
  endPlacementId?: string;
}

export interface DesignScenario {
  id: string;
  name: string;
  description: string;
  featureStatuses: Record<string, FeatureStatus>;
  gardenBeds: GardenBed[];
  plantPlacements: PlantPlacement[];
  sunOverrides: SunOverrideStroke[];
  obstacleHeightOverrides?: Record<string, number>;
  featureHeightOverrides?: Record<string, number>;
  rulers?: MeasurementRuler[];
}

export interface SunMapGrid {
  widthCells: number;
  heightCells: number;
  cellSizeFt: number;
  hours: Float32Array;
  minHours: number;
  maxHours: number;
}

export interface CanopySunExposure {
  avgHours: number;
  minHours: number;
  maxHours: number;
  primaryBand: SunBand;
  isMixedSun: boolean;
  bandsSpanned: SunBand[];
}

export type ViolationSeverity = 'warning' | 'info';

export type ViolationKind =
  | 'spacing'
  | 'foundation'
  | 'hardscape'
  | 'lot-line'
  | 'out-of-bed'
  | 'sunlight'
  | 'mixed-sun'
  | 'moisture'
  | 'hardiness';

export interface ClearanceViolation {
  id: string;
  placementId: string;
  relatedPlacementId?: string;
  kind: ViolationKind;
  severity: ViolationSeverity;
  message: string;
  /** Optional Canopy Gap / Overlap override (ft) that clears a spacing violation. */
  suggestedClearanceFt?: number;
}

export interface PlacementDiagnostics {
  placementId: string;
  sunExposure: CanopySunExposure;
  violations: ClearanceViolation[];
  effectiveSpacingMode: SpacingMode;
}
