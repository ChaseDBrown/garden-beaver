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
});
