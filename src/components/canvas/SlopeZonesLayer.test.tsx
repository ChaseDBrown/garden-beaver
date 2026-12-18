import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { INITIAL_SITE_BASE } from '../../data/sampleSite';
import { SlopeZoneHandlesLayer, SlopeZonesCuesLayer, SlopeZonesLayer } from './SlopeZonesLayer';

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

  it('renders translucent Slope Zone vertex and midpoint (+) handles with active-drag opacity', () => {
    const zone = INITIAL_SITE_BASE.slopeZones[0]!;
    const { container, rerender } = render(
      <svg viewBox="0 0 100 120">
        <SlopeZoneHandlesLayer selectedZone={zone} interactive draggingVertexIndex={null} />
      </svg>,
    );

    const vertex1 = screen.getByRole('button', { name: /Slope zone vertex 1/i });
    expect(vertex1).toHaveAttribute('fill-opacity', '0.16');
    expect(vertex1).toHaveAttribute('stroke-opacity', '0.55');
    expect(vertex1).not.toHaveAttribute('data-dragging');
    expect(container.querySelector('[data-handle-halo="true"]')).toHaveAttribute(
      'stroke-opacity',
      '0.3',
    );
    expect(container.querySelector('[data-handle-center="true"]')).toHaveAttribute(
      'fill-opacity',
      '0.5',
    );

    const midpoint1 = screen.getByRole('button', { name: /Insert slope zone vertex on edge 1/i });
    const midpointCircle = midpoint1.querySelector('circle')!;
    expect(midpointCircle).toHaveAttribute('fill-opacity', '0.16');
    expect(midpointCircle).toHaveAttribute('stroke-opacity', '0.55');
    expect(container.querySelectorAll('[data-handle-center="true"]').length).toBe(
      zone.points.length,
    );

    rerender(
      <svg viewBox="0 0 100 120">
        <SlopeZoneHandlesLayer selectedZone={zone} interactive draggingVertexIndex={0} />
      </svg>,
    );

    const draggedVertex = screen.getByRole('button', { name: /Slope zone vertex 1/i });
    expect(draggedVertex).toHaveAttribute('fill-opacity', '0.08');
    expect(draggedVertex).toHaveAttribute('stroke-opacity', '0.35');
    expect(draggedVertex).toHaveAttribute('data-dragging', 'true');
    expect(container.querySelector('[data-handle-halo="true"]')).toHaveAttribute(
      'stroke-opacity',
      '0.18',
    );
    expect(container.querySelector('[data-handle-center="true"]')).toHaveAttribute(
      'fill-opacity',
      '0.32',
    );
  });
});
