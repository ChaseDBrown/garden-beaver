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

  it('hides Structure and Existing Feature labels by default and reveals them on hover, selection, or toggle', () => {
    const { rerender } = render(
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

    expect(screen.queryByText('Main Residence (2-Story)')).not.toBeInTheDocument();
    expect(screen.queryByText(/Mature Red Maple · Fixed/i)).not.toBeInTheDocument();

    // Hover reveals only the hovered entity's label
    rerender(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="sun-beds"
          hoveredObstacleId="house-main"
          hoveredFeatureId="front-red-maple"
        />
      </svg>,
    );
    expect(screen.getByText('Main Residence (2-Story)')).toBeInTheDocument();
    expect(screen.getByText(/Mature Red Maple · Fixed/i)).toBeInTheDocument();

    // Toggling labels on shows all labels (still excluding fences)
    rerender(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="sun-beds"
          showStructureLabels
          showPlantLabels
        />
      </svg>,
    );
    expect(screen.getByText('Main Residence (2-Story)')).toBeInTheDocument();
    expect(screen.getByText('Flagstone Back Patio')).toBeInTheDocument();
    expect(screen.getByText(/Mature Red Maple · Fixed/i)).toBeInTheDocument();
  });

  it('applies custom labelOffset, word-wraps into tspan lines, and drags selected labels without dragging the feature itself', () => {
    const onStartObstacleLabelDrag = vi.fn();
    const onStartExistingFeatureLabelDrag = vi.fn();
    const onStartExistingFeatureDrag = vi.fn();
    const obs = {
      ...INITIAL_SITE_BASE.obstacles[0]!,
      name: 'Main Residence Two Story Wing',
      points: [
        { x: 10, y: 10 },
        { x: 22, y: 10 },
        { x: 22, y: 20 },
        { x: 10, y: 20 },
      ],
      labelOffset: { x: 4, y: -3 },
      wrapLabel: true,
    };
    const feat = {
      ...INITIAL_SITE_BASE.existingFeatures[0]!,
      canopyRadiusFt: 6,
      labelOffset: { x: -2, y: 5 },
      wrapLabel: true,
    };

    const { container, rerender } = render(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={[obs]}
          existingFeatures={[feat]}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          canvasTool="select"
          selectedSiteItem={{ kind: 'obstacle', id: obs.id }}
          onStartObstacleLabelDrag={onStartObstacleLabelDrag}
          onStartExistingFeatureLabelDrag={onStartExistingFeatureLabelDrag}
          onStartExistingFeatureDrag={onStartExistingFeatureDrag}
        />
      </svg>,
    );

    const obsLabel = container.querySelector(`[data-obstacle-label="${obs.id}"]`)!;
    expect(obsLabel).toHaveAttribute('x', '20'); // centroid 16 + offset 4
    expect(obsLabel).toHaveAttribute('y', '12'); // centroid 15 - offset 3
    expect(obsLabel.querySelectorAll('tspan').length).toBeGreaterThanOrEqual(2);

    const obsBox = container.querySelector(`[data-obstacle-label-box="${obs.id}"]`)!;
    fireEvent.pointerDown(obsBox, { clientX: 50, clientY: 50 });
    expect(onStartObstacleLabelDrag).toHaveBeenCalledWith(obs.id, expect.any(Object));

    // Select Existing Feature -> dragging its label does not drag the feature itself
    rerender(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={[obs]}
          existingFeatures={[feat]}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          canvasTool="select"
          selectedSiteItem={{ kind: 'existing', id: feat.id }}
          showStructureLabels
          onStartObstacleLabelDrag={onStartObstacleLabelDrag}
          onStartExistingFeatureLabelDrag={onStartExistingFeatureLabelDrag}
          onStartExistingFeatureDrag={onStartExistingFeatureDrag}
        />
      </svg>,
    );

    // Unselected obstacle label has pointer-events="none"
    expect(container.querySelector(`[data-obstacle-label="${obs.id}"]`)).toHaveAttribute(
      'pointer-events',
      'none',
    );
    expect(container.querySelector(`[data-obstacle-label-box="${obs.id}"]`)).not.toBeInTheDocument();

    const featLabel = container.querySelector(`[data-feature-label="${feat.id}"]`)!;
    expect(featLabel.querySelectorAll('tspan').length).toBeGreaterThanOrEqual(2);
    expect(featLabel).toHaveAttribute('x', String(feat.center.x - 2));
    fireEvent.pointerDown(featLabel, { clientX: 60, clientY: 60 });
    expect(onStartExistingFeatureLabelDrag).toHaveBeenCalledWith(feat.id, expect.any(Object));
    expect(onStartExistingFeatureDrag).not.toHaveBeenCalled();
  });

  it('renders translucent lot corner, obstacle vertex, and midpoint (+) handles with center dots and active-drag opacity', () => {
    const selectedObs = INITIAL_SITE_BASE.obstacles[0]!;
    const { container, rerender } = render(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          canvasTool="select"
          selectedSiteItem={{ kind: 'obstacle', id: selectedObs.id }}
          draggingHandle={null}
        />
      </svg>,
    );

    const lotCorner1 = screen.getByRole('button', { name: /Lot corner 1/i });
    expect(lotCorner1).toHaveAttribute('fill-opacity', '0.16');
    expect(lotCorner1).toHaveAttribute('stroke-opacity', '0.55');
    expect(lotCorner1).not.toHaveAttribute('data-dragging');

    const obsVertex1 = screen.getByRole('button', { name: /Obstacle vertex 1/i });
    expect(obsVertex1).toHaveAttribute('fill-opacity', '0.16');
    expect(obsVertex1).toHaveAttribute('stroke-opacity', '0.55');
    expect(obsVertex1).not.toHaveAttribute('data-dragging');

    const obsHalo1 = container.querySelector('[data-layer="obstacle-handles"] [data-handle-halo="true"]')!;
    expect(obsHalo1).toHaveAttribute('stroke-opacity', '0.3');

    const obsCenter1 = container.querySelector('[data-layer="obstacle-handles"] [data-handle-center="true"]')!;
    expect(obsCenter1).toHaveAttribute('fill-opacity', '0.5');

    const midpoint1 = screen.getByRole('button', { name: /Insert obstacle vertex on edge 1/i });
    const midpointCircle = midpoint1.querySelector('circle')!;
    expect(midpointCircle).toHaveAttribute('fill-opacity', '0.16');
    expect(midpointCircle).toHaveAttribute('stroke-opacity', '0.55');

    // Center dots render for each lot corner and selected obstacle vertex
    expect(container.querySelectorAll('[data-handle-center="true"]').length).toBe(
      INITIAL_SITE_BASE.lotBoundary.length + selectedObs.points.length,
    );

    // Active drag lowers handle fill, stroke, outer halo, and center dot opacities
    rerender(
      <svg>
        <FixturesLayer
          lotBoundary={INITIAL_SITE_BASE.lotBoundary}
          obstacles={INITIAL_SITE_BASE.obstacles}
          existingFeatures={INITIAL_SITE_BASE.existingFeatures}
          featureStatuses={INITIAL_SCENARIOS[0]!.featureStatuses}
          activeTab="site-review"
          canvasTool="select"
          selectedSiteItem={{ kind: 'obstacle', id: selectedObs.id }}
          draggingHandle={{ kind: 'obstacle', obstacleId: selectedObs.id, index: 0 }}
        />
      </svg>,
    );

    const draggedVertex = screen.getByRole('button', { name: /Obstacle vertex 1/i });
    expect(draggedVertex).toHaveAttribute('fill-opacity', '0.08');
    expect(draggedVertex).toHaveAttribute('stroke-opacity', '0.35');
    expect(draggedVertex).toHaveAttribute('data-dragging', 'true');
    expect(
      container.querySelector('[data-layer="obstacle-handles"] [data-handle-halo="true"]'),
    ).toHaveAttribute('stroke-opacity', '0.18');
    expect(
      container.querySelector('[data-layer="obstacle-handles"] [data-handle-center="true"]'),
    ).toHaveAttribute('fill-opacity', '0.32');
  });
});
