export const VISION_SETTINGS_STORAGE_KEY = 'gardenbeaver.visionSettings.v1';
export const CANVAS_VIEW_PREFS_STORAGE_KEY = 'gardenbeaver.canvasViewPrefs.v1';
export const WELCOME_PREFS_STORAGE_KEY = 'gardenbeaver.welcomePrefs.v1';

export type StorageKey =
  | typeof VISION_SETTINGS_STORAGE_KEY
  | typeof CANVAS_VIEW_PREFS_STORAGE_KEY
  | typeof WELCOME_PREFS_STORAGE_KEY;
