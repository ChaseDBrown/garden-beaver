import type { UnitSystem } from '../types/domain';

export const FT_TO_M = 0.3048;
export const SQFT_TO_SQM = FT_TO_M * FT_TO_M;
export const CUFT_TO_CUM = FT_TO_M * FT_TO_M * FT_TO_M;

export function feetToMeters(feet: number): number {
  return feet * FT_TO_M;
}

export function metersToFeet(meters: number): number {
  return meters / FT_TO_M;
}

export function feetToInches(feet: number): number {
  return feet * 12;
}

export function inchesToFeet(inches: number): number {
  return inches / 12;
}

export function formatLength(feet: number, units: UnitSystem, decimals = 1): string {
  if (units === 'metric') {
    const meters = feetToMeters(feet);
    return `${meters.toFixed(decimals)} m`;
  }
  return `${feet.toFixed(decimals)} ft`;
}

export function formatShortLength(feet: number, units: UnitSystem): string {
  if (units === 'metric') {
    const meters = feetToMeters(feet);
    if (Math.abs(meters) > 0 && Math.abs(meters) < 1) {
      return `${Math.round(meters * 100)} cm`;
    }
    return `${meters.toFixed(2)} m`;
  }

  if (Math.abs(feet) > 0 && Math.abs(feet) < 1) {
    return `${Math.round(feetToInches(feet))} in`;
  }
  return `${feet.toFixed(1)} ft`;
}

export function formatFeetInches(feet: number): string {
  const sign = feet < 0 ? '-' : '';
  const totalInches = Math.round(Math.abs(feet) * 12);
  const wholeFeet = Math.floor(totalInches / 12);
  const remInches = totalInches % 12;
  if (wholeFeet === 0) {
    return `${sign}${remInches}"`;
  }
  return `${sign}${wholeFeet}' ${remInches}"`;
}

export function formatArea(sqFt: number, units: UnitSystem): string {
  if (units === 'metric') {
    return `${(sqFt * SQFT_TO_SQM).toFixed(1)} m²`;
  }
  return `${Math.round(sqFt)} sq ft`;
}

export function formatMulchBulk(cuFt: number, units: UnitSystem): string {
  if (units === 'metric') {
    return `${(cuFt * CUFT_TO_CUM).toFixed(2)} m³`;
  }
  return `${(cuFt / 27).toFixed(1)} cu yd`;
}

export function formatMulchDepth(depthInches: number, units: UnitSystem): string {
  if (units === 'metric') {
    return `${(depthInches * 2.54).toFixed(1)} cm`;
  }
  return `${Number.isInteger(depthInches) ? depthInches : depthInches.toFixed(1)}"`;
}
