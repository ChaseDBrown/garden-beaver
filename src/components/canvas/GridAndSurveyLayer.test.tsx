import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FT_TO_M } from '../../utils/units';
import { GridAndSurveyLayer } from './GridAndSurveyLayer';

const LOT_BOUNDARY = [
  { x: 0, y: 0 },
  { x: 80, y: 0 },
  { x: 80, y: 100 },
  { x: 0, y: 100 },
];

describe('GridAndSurveyLayer', () => {
  it('renders minor/major grid lines and formatted tick labels in imperial and metric units', () => {
    const { container, rerender } = render(
      <svg>
        <GridAndSurveyLayer
          lotBoundary={LOT_BOUNDARY}
          lotWidthFt={80}
          lotHeightFt={100}
          viewBox={{ x: 0, y: 0, width: 80, height: 100 }}
          units="imperial"
          gridStepFt={2}
          showGrid
        />
      </svg>,
    );

    const texts = Array.from(container.querySelectorAll('text')).map((el) => el.textContent);
    expect(texts).toContain('0ft');
    expect(texts).toContain('10ft');
    expect(texts).toContain('20ft');
    expect(container.querySelectorAll('path')).toHaveLength(2);

    rerender(
      <svg>
        <GridAndSurveyLayer
          lotBoundary={LOT_BOUNDARY}
          lotWidthFt={80}
          lotHeightFt={100}
          viewBox={{ x: 0, y: 0, width: 80, height: 100 }}
          units="metric"
          gridStepFt={0.5 / FT_TO_M}
          showGrid
        />
      </svg>,
    );

    const metricTexts = Array.from(container.querySelectorAll('text')).map((el) => el.textContent);
    expect(metricTexts).toContain('0m');
    expect(metricTexts).toContain('2.5m');
    expect(metricTexts).toContain('5m');
  });

  it('omits grid lines and tick labels when showGrid is false while preserving lawn and backdrop', () => {
    const { container } = render(
      <svg>
        <GridAndSurveyLayer
          lotBoundary={LOT_BOUNDARY}
          lotWidthFt={80}
          lotHeightFt={100}
          viewBox={{ x: 0, y: 0, width: 80, height: 100 }}
          units="imperial"
          gridStepFt={2}
          showGrid={false}
        />
      </svg>,
    );

    expect(container.querySelector('rect')).toBeInTheDocument();
    expect(container.querySelector('polygon')).toBeInTheDocument();
    expect(container.querySelectorAll('path')).toHaveLength(0);
    expect(container.querySelectorAll('text')).toHaveLength(0);
  });

  it('renders 1 ft grid distinctly from 2 ft on wide viewports when cells are at least 4px', () => {
    const { container, rerender } = render(
      <svg>
        <GridAndSurveyLayer
          lotBoundary={LOT_BOUNDARY}
          lotWidthFt={80}
          lotHeightFt={100}
          viewBox={{ x: -50, y: -10, width: 180, height: 120 }}
          units="imperial"
          gridStepFt={1}
          worldUnitsPerPixel={0.18}
          showGrid
        />
      </svg>,
    );

    const texts1ft = Array.from(container.querySelectorAll('text')).map((el) => el.textContent);
    expect(texts1ft).toContain('5ft');
    expect(texts1ft).toContain('10ft');
    expect(texts1ft).toContain('15ft');

    rerender(
      <svg>
        <GridAndSurveyLayer
          lotBoundary={LOT_BOUNDARY}
          lotWidthFt={80}
          lotHeightFt={100}
          viewBox={{ x: -50, y: -10, width: 180, height: 120 }}
          units="imperial"
          gridStepFt={2}
          worldUnitsPerPixel={0.18}
          showGrid
        />
      </svg>,
    );

    const texts2ft = Array.from(container.querySelectorAll('text')).map((el) => el.textContent);
    expect(texts2ft).not.toContain('5ft');
    expect(texts2ft).toContain('10ft');
    expect(texts2ft).not.toContain('15ft');
  });

  it('coarsens grid when minor cells drop below 4px or fallback exceeds 300 lines', () => {
    const { container, rerender } = render(
      <svg>
        <GridAndSurveyLayer
          lotBoundary={LOT_BOUNDARY}
          lotWidthFt={80}
          lotHeightFt={100}
          viewBox={{ x: -50, y: -10, width: 180, height: 120 }}
          units="imperial"
          gridStepFt={1}
          worldUnitsPerPixel={0.35}
          showGrid
        />
      </svg>,
    );

    const coarsenedPxTexts = Array.from(container.querySelectorAll('text')).map(
      (el) => el.textContent,
    );
    expect(coarsenedPxTexts).not.toContain('5ft');
    expect(coarsenedPxTexts).toContain('10ft');

    rerender(
      <svg>
        <GridAndSurveyLayer
          lotBoundary={LOT_BOUNDARY}
          lotWidthFt={80}
          lotHeightFt={100}
          viewBox={{ x: -100, y: -50, width: 350, height: 220 }}
          units="imperial"
          gridStepFt={1}
          showGrid
        />
      </svg>,
    );

    const coarsenedFallbackTexts = Array.from(container.querySelectorAll('text')).map(
      (el) => el.textContent,
    );
    expect(coarsenedFallbackTexts).not.toContain('5ft');
    expect(coarsenedFallbackTexts).toContain('10ft');
  });
});
