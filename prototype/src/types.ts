export type UnitSystem = 'imperial' | 'metric';

export type WorkflowTab = 'site-review' | 'sun-beds' | 'planting';

export type PlantColorMode = 'stratum' | 'bloom' | 'sun';

export type VerticalStratum = 'Groundcover' | 'Perennial' | 'Shrub' | 'Tree';

export type SpacingMode = 'Strict' | 'Natural Touch' | 'Massing Drift';

export type FoliageType = 'Evergreen' | 'Deciduous';

export type MoistureLevel = 'Dry' | 'Medium' | 'Wet';

export type Steepness = 'Flat' | 'Gentle' | 'Moderate' | 'Steep';

export type SunBand = 'Full Shade' | 'Part Shade' | 'Part Sun' | 'Full Sun';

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

export interface Point {
  x: number; // feet from property west edge
  y: number; // feet from property north edge (canvas Y down)
}

export interface BedVertex {
  x: number;
  y: number;
  smooth: boolean;
}

export interface PolygonObstacle {
  id: string;
  name: string;
  kind: 'house' | 'porch' | 'hardscape' | 'fence';
  points: Point[];
  heightFt: number;
  castsShadow: boolean;
  isFoundation?: boolean;
  isHardscape?: boolean;
  color?: string;
}

export interface ExistingFeature {
  id: string;
  name: string;
  kind: 'tree' | 'shrub' | 'perennial' | 'existing-bed';
  stratum: VerticalStratum;
  center: Point;
  canopyRadiusFt: number;
  trunkRadiusFt: number;
  heightFt: number;
  transmission: LightTransmission;
  sourcePhotoId?: string;
  color?: string;
  notes: string;
}

export interface SlopeZone {
  id: string;
  name: string;
  points: Point[];
  steepness: Steepness;
  drainage: MoistureLevel;
  flowAngleDeg: number; // direction water/grade slopes downward
  notes: string;
}

export interface SitePhoto {
  id: string;
  title: string;
  position: Point;
  headingDeg: number; // compass direction camera faces (0 = up/north-screen, 90 = right)
  fovDeg: number;
  exifDetected: boolean;
  capturedNote: string;
  extractedInsights: string[];
  sceneKey: 'front-maple' | 'west-fence' | 'front-walk' | 'back-swale';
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
  northAngleDeg: number; // degrees clockwise from top-of-screen (0 = North is straight up)
  calibration: ScaleCalibration;
  lotBoundary: Point[];
  obstacles: PolygonObstacle[];
  existingFeatures: ExistingFeature[];
  slopeZones: SlopeZone[];
  sitePhotos: SitePhoto[];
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
  code: string; // 3-letter architectural code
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
  spacingMode?: SpacingMode; // optional override over bed default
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

export interface DesignScenario {
  id: string;
  name: string;
  description: string;
  featureStatuses: Record<string, FeatureStatus>;
  gardenBeds: GardenBed[];
  plantPlacements: PlantPlacement[];
  sunOverrides: SunOverrideStroke[];
}

export interface SunMapGrid {
  widthCells: number;
  heightCells: number;
  cellSizeFt: number;
  hours: Float32Array; // daily direct sun hours per 1ft cell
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
}

export interface PlacementDiagnostics {
  placementId: string;
  sunExposure: CanopySunExposure;
  violations: ClearanceViolation[];
  effectiveSpacingMode: SpacingMode;
}
