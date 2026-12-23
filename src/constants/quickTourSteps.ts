import type { WorkflowTab } from '../types/domain';

export interface QuickTourStep {
  id: string;
  tab: WorkflowTab;
  targetSelector: string;
  fallbackSelector?: string;
  title: string;
  description: string;
}

export const QUICK_TOUR_STEPS: readonly QuickTourStep[] = [
  {
    id: 'site-review',
    tab: 'site-review',
    targetSelector: '[data-hud="site-review-drawer"]',
    fallbackSelector: '[data-hud="left-rail"]',
    title: 'Site Review',
    description:
      'Upload a Property Survey and Site Photos, calibrate real-world scale and compass North, and verify Obstacles and Existing Features.',
  },
  {
    id: 'sun-beds',
    tab: 'sun-beds',
    targetSelector: '[data-hud="bottom-dock"]',
    title: 'Sun Map & Garden Beds',
    description:
      'Inspect estimated daily sunlight hours on the Sun Map across seasons, paint manual overrides, and draw curved or polygonal Garden Beds.',
  },
  {
    id: 'planting',
    tab: 'planting',
    targetSelector: '[data-hud="bottom-dock"]',
    title: 'Planting & Clearances',
    description:
      'Browse Plant Species, place plants inside Garden Beds, and review Canopy Sun Exposure and Clearance Violations.',
  },
  {
    id: 'scenarios-export',
    tab: 'planting',
    targetSelector: '[data-hud="context-chip"]',
    title: 'Design Scenarios & Export',
    description:
      'Switch or duplicate Design Scenarios to compare ideas, then export your Planting Plan and Plant Schedule.',
  },
];
