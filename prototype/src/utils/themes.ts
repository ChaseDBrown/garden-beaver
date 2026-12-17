import { VerticalStratum } from '../types';

export type ThemeId =
  | 'botanical-atlas'
  | 'botanical-linen'
  | 'nordic-slate'
  | 'dark-cartographer'
  | 'meadow-editorial'
  | 'field-atlas';

export type FontPairingId =
  | 'editorial-botanical'
  | 'architectural-sans'
  | 'warm-studio'
  | 'technical-cad';

export interface ColorTheme {
  id: ThemeId;
  name: string;
  tagline: string;
  defaultFont: FontPairingId;
  isDark: boolean;
  previewSwatches: [string, string, string, string];
  cssVars: Record<string, string>;
  canvas: {
    backdrop: string;
    lawn: string;
    gridMajor: string;
    gridMinor: string;
    gridLabel: string;
    lotStroke: string;
    bedFill: string;
    bedStroke: string;
    houseFill: string;
    porchFill: string;
    hardscapeFill: string;
    fenceFill: string;
    structureStroke: string;
    structureText: string;
    fixedTreeStroke: string;
    fixedTreeText: string;
    labelHalo: string;
    plantHalo: string;
  };
  stratumColors: Record<VerticalStratum, { fill: string; stroke: string }>;
}

export interface FontPairing {
  id: FontPairingId;
  name: string;
  summary: string;
  headingFont: string;
  bodyFont: string;
  monoFont: string;
}

export const FONT_PAIRINGS: FontPairing[] = [
  {
    id: 'editorial-botanical',
    name: 'Editorial Botanical',
    summary: 'Fraunces + Plus Jakarta Sans + JetBrains Mono',
    headingFont: "'Fraunces', Georgia, serif",
    bodyFont: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
  },
  {
    id: 'architectural-sans',
    name: 'Architectural Sans',
    summary: 'Space Grotesk + Inter + IBM Plex Mono',
    headingFont: "'Space Grotesk', -apple-system, sans-serif",
    bodyFont: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
    monoFont: "'IBM Plex Mono', ui-monospace, monospace",
  },
  {
    id: 'warm-studio',
    name: 'Warm Garden Studio',
    summary: 'Bitter Slab + DM Sans + JetBrains Mono',
    headingFont: "'Bitter', Georgia, serif",
    bodyFont: "'DM Sans', -apple-system, sans-serif",
    monoFont: "'JetBrains Mono', ui-monospace, monospace",
  },
  {
    id: 'technical-cad',
    name: 'Precision Drafting',
    summary: 'Outfit + IBM Plex Sans + IBM Plex Mono',
    headingFont: "'Outfit', -apple-system, sans-serif",
    bodyFont: "'IBM Plex Sans', -apple-system, sans-serif",
    monoFont: "'IBM Plex Mono', ui-monospace, monospace",
  },
];

export const COLOR_THEMES: ColorTheme[] = [
  {
    id: 'botanical-atlas',
    name: 'Botanical Atlas (Hybrid)',
    tagline: 'Warm Botanical Linen canvas & UI with crisp Field Atlas map elements',
    defaultFont: 'editorial-botanical',
    isDark: false,
    previewSwatches: ['#EFECE2', '#1B7A43', '#1A65B0', '#D44527'],
    cssVars: {
      '--bg-canvas': '#efece2',
      '--bg-surface': '#f7f5ee',
      '--bg-elevated': '#ffffff',
      '--bg-subtle': '#ece8dc',
      '--border': '#d5cfc0',
      '--border-strong': '#b8b19f',
      '--ink-primary': '#1c3429',
      '--ink-secondary': '#4a5950',
      '--ink-muted': '#6c776f',
      '--accent': '#b85d3b',
      '--accent-hover': '#9f4d2e',
      '--accent-soft': '#f5e5dd',
      '--forest': '#1b7a43',
      '--forest-soft': '#daf3e3',
      '--floating-bg': 'rgba(255, 255, 255, 0.96)',
      '--floating-surface': 'rgba(247, 245, 238, 0.94)',
      '--warn-bg': '#ffeae6',
      '--warn-border': '#d44527',
      '--warn-ink': '#9e260e',
      '--info-bg': '#e6f3fc',
      '--info-border': '#1a65b0',
      '--info-ink': '#11477d',
      '--ok-bg': '#e2f6ea',
      '--ok-border': '#1b7a43',
      '--ok-ink': '#10542c',
    },
    canvas: {
      backdrop: '#EFECE2',
      lawn: '#E7F2E2',
      gridMajor: '#7E8E81',
      gridMinor: '#B8C4BA',
      gridLabel: '#3C4A40',
      lotStroke: '#1A2921',
      bedFill: '#CBB089',
      bedStroke: '#5E462B',
      houseFill: '#DBDFDC',
      porchFill: '#EAECEB',
      hardscapeFill: '#D4D8D5',
      fenceFill: '#6E5A46',
      structureStroke: '#2D3A33',
      structureText: '#222E27',
      fixedTreeStroke: '#59665E',
      fixedTreeText: '#3E4B43',
      labelHalo: '#EFECE2',
      plantHalo: '#FFFFFF',
    },
    stratumColors: {
      Tree: { fill: '#1B7A43', stroke: '#0C4223' },
      Shrub: { fill: '#1A65B0', stroke: '#0E3B69' },
      Perennial: { fill: '#D44527', stroke: '#7D2310' },
      Groundcover: { fill: '#BA810E', stroke: '#6B4804' },
    },
  },
  {
    id: 'botanical-linen',
    name: 'Botanical Linen',
    tagline: 'Warm drafting paper, deep pine ink & terracotta accents',
    defaultFont: 'editorial-botanical',
    isDark: false,
    previewSwatches: ['#EFECE2', '#1C3429', '#B85D3B', '#247B8C'],
    cssVars: {
      '--bg-canvas': '#efece2',
      '--bg-surface': '#f7f5ee',
      '--bg-elevated': '#ffffff',
      '--bg-subtle': '#ece8dc',
      '--border': '#d5cfc0',
      '--border-strong': '#b8b19f',
      '--ink-primary': '#1c3429',
      '--ink-secondary': '#4a5950',
      '--ink-muted': '#6c776f',
      '--accent': '#b85d3b',
      '--accent-hover': '#9f4d2e',
      '--accent-soft': '#f5e5dd',
      '--forest': '#244a38',
      '--forest-soft': '#dfece3',
      '--floating-bg': 'rgba(255, 255, 255, 0.96)',
      '--floating-surface': 'rgba(247, 245, 238, 0.94)',
      '--warn-bg': '#fdf1ed',
      '--warn-border': '#df9b86',
      '--warn-ink': '#9c3821',
      '--info-bg': '#edf5f7',
      '--info-border': '#8cbcc8',
      '--info-ink': '#1e5b6a',
      '--ok-bg': '#edf6ee',
      '--ok-border': '#98c79f',
      '--ok-ink': '#225934',
    },
    canvas: {
      backdrop: '#EFECE2',
      lawn: '#E7EDE0',
      gridMajor: '#8E9689',
      gridMinor: '#B7BDB0',
      gridLabel: '#677068',
      lotStroke: '#46524B',
      bedFill: '#C9B08F',
      bedStroke: '#7C6248',
      houseFill: '#DFD9CB',
      porchFill: '#EAE5D9',
      hardscapeFill: '#DAD7CF',
      fenceFill: '#8D7A67',
      structureStroke: '#545E58',
      structureText: '#5A635D',
      fixedTreeStroke: '#6F7872',
      fixedTreeText: '#5C655F',
      labelHalo: '#EFECE2',
      plantHalo: '#FFFFFF',
    },
    stratumColors: {
      Tree: { fill: '#1F6F4A', stroke: '#134730' },
      Shrub: { fill: '#247B8C', stroke: '#164F5B' },
      Perennial: { fill: '#CC5E3E', stroke: '#873A23' },
      Groundcover: { fill: '#C6921E', stroke: '#7D5B0E' },
    },
  },
  {
    id: 'nordic-slate',
    name: 'Nordic Studio',
    tagline: 'Crisp gallery white, cool slate & spruce teal',
    defaultFont: 'architectural-sans',
    isDark: false,
    previewSwatches: ['#F2F5F7', '#14232E', '#0F766E', '#D14D5E'],
    cssVars: {
      '--bg-canvas': '#eef2f5',
      '--bg-surface': '#f8fafb',
      '--bg-elevated': '#ffffff',
      '--bg-subtle': '#e6ecef',
      '--border': '#cfd9e0',
      '--border-strong': '#aebcc7',
      '--ink-primary': '#14232e',
      '--ink-secondary': '#445766',
      '--ink-muted': '#697c8a',
      '--accent': '#0f766e',
      '--accent-hover': '#0c5e58',
      '--accent-soft': '#ddf3f0',
      '--forest': '#0f766e',
      '--forest-soft': '#ddf3f0',
      '--floating-bg': 'rgba(255, 255, 255, 0.96)',
      '--floating-surface': 'rgba(248, 250, 251, 0.95)',
      '--warn-bg': '#fef0f2',
      '--warn-border': '#ebb0b9',
      '--warn-ink': '#a62639',
      '--info-bg': '#ebf4fb',
      '--info-border': '#9ac2e3',
      '--info-ink': '#195484',
      '--ok-bg': '#ebf8f1',
      '--ok-border': '#92d1b2',
      '--ok-ink': '#166341',
    },
    canvas: {
      backdrop: '#EEF2F5',
      lawn: '#E7F1EC',
      gridMajor: '#8EA1AE',
      gridMinor: '#BCCAD4',
      gridLabel: '#5C707E',
      lotStroke: '#384D5C',
      bedFill: '#D4C3AE',
      bedStroke: '#7A6855',
      houseFill: '#DDE3E8',
      porchFill: '#EAEFF2',
      hardscapeFill: '#D5DCE2',
      fenceFill: '#7D8B94',
      structureStroke: '#4D616F',
      structureText: '#495D6B',
      fixedTreeStroke: '#6D7F8C',
      fixedTreeText: '#556875',
      labelHalo: '#EEF2F5',
      plantHalo: '#FFFFFF',
    },
    stratumColors: {
      Tree: { fill: '#156A54', stroke: '#0D4536' },
      Shrub: { fill: '#2272A8', stroke: '#154A6E' },
      Perennial: { fill: '#D14D5E', stroke: '#8F2D3A' },
      Groundcover: { fill: '#D48A1C', stroke: '#8A580D' },
    },
  },
  {
    id: 'dark-cartographer',
    name: 'Midnight Blueprint',
    tagline: 'Dark CAD studio canvas with luminous color-coded canopies',
    defaultFont: 'technical-cad',
    isDark: true,
    previewSwatches: ['#151B1F', '#E6ECE8', '#E59A46', '#3FA9C4'],
    cssVars: {
      '--bg-canvas': '#13181b',
      '--bg-surface': '#1b2226',
      '--bg-elevated': '#232c31',
      '--bg-subtle': '#2a343b',
      '--border': '#344149',
      '--border-strong': '#495963',
      '--ink-primary': '#ebf1ed',
      '--ink-secondary': '#b5c2bc',
      '--ink-muted': '#879891',
      '--accent': '#e59a46',
      '--accent-hover': '#d18632',
      '--accent-soft': '#3b2e1e',
      '--forest': '#34a876',
      '--forest-soft': '#1c382d',
      '--floating-bg': 'rgba(30, 38, 43, 0.95)',
      '--floating-surface': 'rgba(25, 32, 36, 0.94)',
      '--warn-bg': '#3b2320',
      '--warn-border': '#8f4a3f',
      '--warn-ink': '#ffb09c',
      '--info-bg': '#1b313a',
      '--info-border': '#397387',
      '--info-ink': '#8fd7eb',
      '--ok-bg': '#1a3326',
      '--ok-border': '#377a58',
      '--ok-ink': '#8ee0b4',
    },
    canvas: {
      backdrop: '#13181B',
      lawn: '#1D2923',
      gridMajor: '#3D5048',
      gridMinor: '#283630',
      gridLabel: '#84968E',
      lotStroke: '#7B9489',
      bedFill: '#45392C',
      bedStroke: '#9E8264',
      houseFill: '#2C343A',
      porchFill: '#353F46',
      hardscapeFill: '#293036',
      fenceFill: '#78624D',
      structureStroke: '#75858F',
      structureText: '#B7C4CC',
      fixedTreeStroke: '#73857E',
      fixedTreeText: '#97A8A1',
      labelHalo: '#18211E',
      plantHalo: '#13181B',
    },
    stratumColors: {
      Tree: { fill: '#32A875', stroke: '#A8F0CE' },
      Shrub: { fill: '#3EA9C4', stroke: '#B0E8F7' },
      Perennial: { fill: '#E87556', stroke: '#FFD0C2' },
      Groundcover: { fill: '#E3B43C', stroke: '#FBE8AC' },
    },
  },
  {
    id: 'meadow-editorial',
    name: 'Heirloom Conservatory',
    tagline: 'Soft parchment ivory, muted olive & botanical plum',
    defaultFont: 'warm-studio',
    isDark: false,
    previewSwatches: ['#F6F1E7', '#2A2F26', '#884A66', '#4E724D'],
    cssVars: {
      '--bg-canvas': '#f4efe5',
      '--bg-surface': '#fbf8f2',
      '--bg-elevated': '#fffdf9',
      '--bg-subtle': '#ece5d8',
      '--border': '#d9d0c0',
      '--border-strong': '#beb29d',
      '--ink-primary': '#282d25',
      '--ink-secondary': '#545a4f',
      '--ink-muted': '#777c71',
      '--accent': '#884a66',
      '--accent-hover': '#6f3a52',
      '--accent-soft': '#f3e5ec',
      '--forest': '#486b47',
      '--forest-soft': '#e5eee3',
      '--floating-bg': 'rgba(255, 253, 249, 0.96)',
      '--floating-surface': 'rgba(251, 248, 242, 0.94)',
      '--warn-bg': '#fbf0ee',
      '--warn-border': '#dda195',
      '--warn-ink': '#97382c',
      '--info-bg': '#eff3f8',
      '--info-border': '#9fb5cf',
      '--info-ink': '#2e5178',
      '--ok-bg': '#edf4ea',
      '--ok-border': '#9ec197',
      '--ok-ink': '#2e592a',
    },
    canvas: {
      backdrop: '#F4EFE5',
      lawn: '#E8ECD9',
      gridMajor: '#979986',
      gridMinor: '#C3C2B2',
      gridLabel: '#6D7061',
      lotStroke: '#505649',
      bedFill: '#CCB59B',
      bedStroke: '#836A51',
      houseFill: '#E5DDD0',
      porchFill: '#EFE9DE',
      hardscapeFill: '#DDD8CE',
      fenceFill: '#917C69',
      structureStroke: '#62665B',
      structureText: '#5A5F54',
      fixedTreeStroke: '#7A7E72',
      fixedTreeText: '#62675B',
      labelHalo: '#F4EFE5',
      plantHalo: '#FFFDF9',
    },
    stratumColors: {
      Tree: { fill: '#3E6B42', stroke: '#254428' },
      Shrub: { fill: '#4A6E8C', stroke: '#2C465C' },
      Perennial: { fill: '#994E6E', stroke: '#632E45' },
      Groundcover: { fill: '#C8922D', stroke: '#825C15' },
    },
  },
  {
    id: 'field-atlas',
    name: 'Field Atlas (High Contrast)',
    tagline: 'Ultra-crisp daylight palette built for outdoor tablet/yard visibility',
    defaultFont: 'architectural-sans',
    isDark: false,
    previewSwatches: ['#FFFFFF', '#0D1612', '#1B7A43', '#D44527'],
    cssVars: {
      '--bg-canvas': '#f3f5f2',
      '--bg-surface': '#ffffff',
      '--bg-elevated': '#ffffff',
      '--bg-subtle': '#e6ebe6',
      '--border': '#bfc9c0',
      '--border-strong': '#8b998e',
      '--ink-primary': '#0d1612',
      '--ink-secondary': '#2c3d35',
      '--ink-muted': '#52635b',
      '--accent': '#1b7a43',
      '--accent-hover': '#135c32',
      '--accent-soft': '#daf3e3',
      '--forest': '#1b7a43',
      '--forest-soft': '#daf3e3',
      '--floating-bg': 'rgba(255, 255, 255, 0.98)',
      '--floating-surface': 'rgba(255, 255, 255, 0.96)',
      '--warn-bg': '#ffeae6',
      '--warn-border': '#d44527',
      '--warn-ink': '#9e260e',
      '--info-bg': '#e6f3fc',
      '--info-border': '#1a65b0',
      '--info-ink': '#11477d',
      '--ok-bg': '#e2f6ea',
      '--ok-border': '#1b7a43',
      '--ok-ink': '#10542c',
    },
    canvas: {
      backdrop: '#F3F5F2',
      lawn: '#E7F2E2',
      gridMajor: '#7E8E81',
      gridMinor: '#B8C4BA',
      gridLabel: '#3C4A40',
      lotStroke: '#1A2921',
      bedFill: '#CBB089',
      bedStroke: '#5E462B',
      houseFill: '#DBDFDC',
      porchFill: '#EAECEB',
      hardscapeFill: '#D4D8D5',
      fenceFill: '#6E5A46',
      structureStroke: '#2D3A33',
      structureText: '#222E27',
      fixedTreeStroke: '#59665E',
      fixedTreeText: '#3E4B43',
      labelHalo: '#F3F5F2',
      plantHalo: '#FFFFFF',
    },
    stratumColors: {
      Tree: { fill: '#1B7A43', stroke: '#0C4223' },
      Shrub: { fill: '#1A65B0', stroke: '#0E3B69' },
      Perennial: { fill: '#D44527', stroke: '#7D2310' },
      Groundcover: { fill: '#BA810E', stroke: '#6B4804' },
    },
  },
];

export function getThemeById(id: string | null): ColorTheme {
  return COLOR_THEMES.find((t) => t.id === id) ?? COLOR_THEMES[0];
}

export function getFontPairingById(id: string | null): FontPairing {
  return FONT_PAIRINGS.find((f) => f.id === id) ?? FONT_PAIRINGS[0];
}
