import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { INITIAL_SITE_BASE } from '../../data/sampleSite';
import { SlopeZonesCuesLayer, SlopeZonesLayer } from './SlopeZonesLayer';

describe('SlopeZonesLayer and SlopeZonesCuesLayer', () => {
  it('renders drainage/steepness metadata, directional arrows, and toggles Area labels cleanly', () => {
    const { container, rerender } = render(
      <svg viewBox="0 0 100 120">
        <SlopeZonesLayer slopeZones={INITIAL_SITE_BASE.slopeZones} />
        <SlopeZonesCuesLayer slopeZones={INITIAL_SITE_BASE.slopeZones} />
      </svg>,
    );

    const frontSlope = container.querySelector('[data-slope-zone-id="front-lawn-grade"]');
    expect(frontSlope).toHaveAttribute('data-steepness', 'Gentle');
    expect(frontSlope).toHaveAttribute('data-drainage', 'Average');

    const rearSwale = container.querySelector('[data-slope-zone-id="rear-swale"]');
    expect(rearSwale).toHaveAttribute('data-steepness', 'Moderate');
    expect(rearSwale).toHaveAttribute('data-drainage', 'Wet');

    expect(container.querySelectorAll('[data-slope-arrow]').length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText('Front Slope to Street')).not.toBeInTheDocument();

    // Hovering a zone reveals its name and Slope summary
    rerender(
      <svg viewBox="0 0 100 120">
        <SlopeZonesLayer slopeZones={INITIAL_SITE_BASE.slopeZones} />
        <SlopeZonesCuesLayer
          slopeZones={INITIAL_SITE_BASE.slopeZones}
          hoveredSlopeZoneId="rear-swale"
        />
      </svg>,
    );
    expect(screen.getByText('Backyard Drainage Swale')).toBeInTheDocument();
    expect(screen.getByText(/Slope: Moderate · Wet/i)).toBeInTheDocument();
    expect(screen.queryByText('Front Slope to Street')).not.toBeInTheDocument();

    // Enabling showAreaLabels reveals all zone labels
    rerender(
      <svg viewBox="0 0 100 120">
        <SlopeZonesLayer slopeZones={INITIAL_SITE_BASE.slopeZones} />
        <SlopeZonesCuesLayer slopeZones={INITIAL_SITE_BASE.slopeZones} showAreaLabels />
      </svg>,
    );
    expect(screen.getByText('Front Slope to Street')).toBeInTheDocument();
    expect(screen.getByText(/Slope: Gentle · Average/i)).toBeInTheDocument();
  });
});
