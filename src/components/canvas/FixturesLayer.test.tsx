import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../../data/sampleSite';
import { FixturesLayer } from './FixturesLayer';

describe('FixturesLayer unlock/lock and vertex editing', () => {
  it('locks obstacles and existing features in sun-beds and planting modes, and unlocks them in site-review', () => {
    const { container, rerender } = render(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="sun-beds"
        />
      </svg>,
    );

    expect(container.querySelector('[data-layer="obstacles"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );
    expect(container.querySelector('[data-layer="existing-features"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );
    expect(screen.queryByRole('button', { name: /Lot corner 1/i })).not.toBeInTheDocument();

    rerender(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="planting"
        />
      </svg>,
    );
    expect(container.querySelector('[data-layer="obstacles"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );
    expect(container.querySelector('[data-layer="existing-features"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );

    rerender(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          canvasTool="select"
        />
      </svg>,
    );
    expect(container.querySelector('[data-layer="obstacles"]')).toHaveAttribute(
      'data-interactive',
      'true',
    );
    expect(container.querySelector('[data-layer="existing-features"]')).toHaveAttribute(
      'data-interactive',
      'true',
    );
    expect(screen.getByRole('button', { name: /Lot corner 1/i })).toBeInTheDocument();
  });

  it('renders obstacle vertex and midpoint insert handles when selected in Site Review and adapts label ink to custom color', () => {
    const onInsertObstacleVertex = vi.fn();
    const onDeleteObstacleVertex = vi.fn();
    const customObstacles = INITIAL_SITE_BASE.obstacles.map((obs, idx) =>
      idx === 0 ? { ...obs, color: '#545E5A' } : obs,
    );

    render(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={customObstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          canvasTool="select"
          selectedSiteItem={{ kind: 'obstacle', id: customObstacles[0]!.id }}
          onInsertObstacleVertex={onInsertObstacleVertex}
          onDeleteObstacleVertex={onDeleteObstacleVertex}
        />
      </svg>,
    );

    // Label ink adapts to white on dark charcoal custom obstacle fill (#545E5A)
    const houseLabel = screen.getByText('Main Residence (2-Story)');
    expect(houseLabel).toHaveAttribute('fill', '#ffffff');

    // Midpoint (+) handle inserts vertex
    const midpointBtn = screen.getByRole('button', { name: /Insert obstacle vertex on edge 1/i });
    fireEvent.click(midpointBtn);
    expect(onInsertObstacleVertex).toHaveBeenCalledWith(
      customObstacles[0]!.id,
      0,
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
    );

    // Delete key on vertex handle deletes vertex
    const vertexBtn = screen.getByRole('button', { name: /Obstacle vertex 2/i });
    fireEvent.keyDown(vertexBtn, { key: 'Delete' });
    expect(onDeleteObstacleVertex).toHaveBeenCalledWith(customObstacles[0]!.id, 1);
  });

  it('renders translucent obstacle fills while preserving crisp strokes in Property Survey overlay mode', () => {
    const { container, rerender } = render(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          translucentOverlay
        />
      </svg>,
    );

    const obstaclesLayer = container.querySelector('[data-layer="obstacles"]');
    expect(obstaclesLayer).toHaveAttribute('data-translucent', 'true');
    const firstPoly = container.querySelector('[data-obstacle-id] polygon');
    expect(firstPoly).toHaveAttribute('fill-opacity', '0.35');

    rerender(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          translucentOverlay={false}
        />
      </svg>,
    );

    expect(container.querySelector('[data-layer="obstacles"]')).not.toHaveAttribute(
      'data-translucent',
    );
    expect(container.querySelector('[data-obstacle-id] polygon')).toHaveAttribute(
      'fill-opacity',
      '1',
    );
  });
});
