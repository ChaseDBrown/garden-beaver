import type { Obstacle, VerticalStratum } from '../types/domain';

export const EDITORIAL_FONTS = {
  heading: "'Fraunces', Georgia, serif",
  body: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
} as const;

export interface StratumColorPair {
  fill: string;
  stroke: string;
}

export const BOTANICAL_ATLAS_THEME = {
  id: 'botanical-atlas',
  name: 'Botanical Atlas',
  tokens: {
    bgCanvas: '#efece2',
    bgSurface: '#f7f5ee',
    bgElevated: '#ffffff',
    bgSubtle: '#ece8dc',
    border: '#d5cfc0',
    borderStrong: '#b8b19f',
    inkPrimary: '#1c3429',
    inkSecondary: '#4a5950',
    inkMuted: '#6c776f',
    accent: '#b85d3b',
    accentHover: '#9f4d2e',
    accentSoft: '#f5e5dd',
    forest: '#1b7a43',
    forestSoft: '#daf3e3',
    floatingBg: 'rgba(255, 255, 255, 0.96)',
    floatingSurface: 'rgba(247, 245, 238, 0.94)',
    warnBg: '#ffeae6',
    warnBorder: '#d44527',
    warnInk: '#9e260e',
    infoBg: '#e6f3fc',
    infoBorder: '#1a65b0',
    infoInk: '#11477d',
    okBg: '#e2f6ea',
    okBorder: '#1b7a43',
    okInk: '#10542c',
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
  } satisfies Record<VerticalStratum, StratumColorPair>,
} as const;

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => `${c}${c}`)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function linearizeChannel(channel255: number): number {
  const s = channel255 / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex);
  return 0.2126 * linearizeChannel(r) + 0.7152 * linearizeChannel(g) + 0.0722 * linearizeChannel(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function pickReadableInk(backgroundHex: string): '#1c3429' | '#ffffff' {
  const darkInk = '#1c3429';
  const lightInk = '#ffffff';
  return contrastRatio(darkInk, backgroundHex) >= contrastRatio(lightInk, backgroundHex)
    ? darkInk
    : lightInk;
}

export function getObstacleFill(obstacle: Pick<Obstacle, 'kind' | 'color'>): string {
  if (obstacle.color) return obstacle.color;
  const { canvas } = BOTANICAL_ATLAS_THEME;
  switch (obstacle.kind) {
    case 'house':
      return canvas.houseFill;
    case 'porch':
      return canvas.porchFill;
    case 'hardscape':
      return canvas.hardscapeFill;
    case 'fence':
      return canvas.fenceFill;
  }
}

export function getReadableInkForFill(fillHex: string): '#1c3429' | '#ffffff' {
  const clean = fillHex.trim().replace(/^#/, '');
  if (!/^(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(clean)) {
    return '#1c3429';
  }
  return pickReadableInk(fillHex);
}
