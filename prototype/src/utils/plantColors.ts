import { PlantColorMode, PlantSpecies, VerticalStratum } from '../types';
import { ColorTheme } from './themes';

export const STRATUM_COLORS: Record<VerticalStratum, { fill: string; stroke: string; label: string }> = {
  Tree: { fill: '#1F6F4A', stroke: '#134730', label: 'Tree' },
  Shrub: { fill: '#247B8C', stroke: '#164F5B', label: 'Shrub' },
  Perennial: { fill: '#CC5E3E', stroke: '#873A23', label: 'Perennial' },
  Groundcover: { fill: '#C6921E', stroke: '#7D5B0E', label: 'Groundcover' },
};

export const SUN_NEED_COLORS = [
  { key: 'shade', label: 'Shade (<3h)', fill: '#3E588F', stroke: '#25375E' },
  { key: 'part-shade', label: 'Part Shade (3–4.5h)', fill: '#37828D', stroke: '#20545C' },
  { key: 'part-sun', label: 'Part Sun (4.5–6h)', fill: '#D4922A', stroke: '#8A5B12' },
  { key: 'full-sun', label: 'Full Sun (6+h)', fill: '#DFB634', stroke: '#8E6F12' },
] as const;

export function getPlantColor(
  species: PlantSpecies,
  mode: PlantColorMode,
  theme?: ColorTheme,
): { fill: string; stroke: string } {
  if (mode === 'stratum') {
    if (theme) {
      return theme.stratumColors[species.stratum];
    }
    const s = STRATUM_COLORS[species.stratum];
    return { fill: s.fill, stroke: s.stroke };
  }
  if (mode === 'bloom') {
    return { fill: species.bloomColor, stroke: theme?.isDark ? '#E8ECEA' : '#26332C' };
  }
  const mid = (species.sunMinHours + species.sunMaxHours) / 2;
  if (mid < 3.2) return { fill: SUN_NEED_COLORS[0].fill, stroke: SUN_NEED_COLORS[0].stroke };
  if (mid < 4.8) return { fill: SUN_NEED_COLORS[1].fill, stroke: SUN_NEED_COLORS[1].stroke };
  if (mid < 6.5) return { fill: SUN_NEED_COLORS[2].fill, stroke: SUN_NEED_COLORS[2].stroke };
  return { fill: SUN_NEED_COLORS[3].fill, stroke: SUN_NEED_COLORS[3].stroke };
}
