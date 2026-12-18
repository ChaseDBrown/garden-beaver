import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INITIAL_SCENARIOS, INITIAL_SITE_BASE } from '../../data/sampleSite';
import { ContextChip } from './ContextChip';

describe('ContextChip Design Scenario CRUD', () => {
  it('switches, creates, duplicates, renames, and deletes Design Scenarios from the context chip', () => {
    const onSelectScenario = vi.fn();
    const onCreateScenario = vi.fn();
    const onDuplicateScenario = vi.fn();
    const onRenameScenario = vi.fn();
    const onDeleteScenario = vi.fn();

    render(
      <ContextChip
        site={INITIAL_SITE_BASE}
        scenarios={INITIAL_SCENARIOS}
        activeScenarioId={INITIAL_SCENARIOS[0]!.id}
        onSelectScenario={onSelectScenario}
        onCreateScenario={onCreateScenario}
        onDuplicateScenario={onDuplicateScenario}
        onRenameScenario={onRenameScenario}
        onDeleteScenario={onDeleteScenario}
      />,
    );

    // Switch scenario directly via <select>
    fireEvent.change(screen.getByLabelText('Active Design Scenario'), {
      target: { value: INITIAL_SCENARIOS[1]!.id },
    });
    expect(onSelectScenario).toHaveBeenCalledWith(INITIAL_SCENARIOS[1]!.id);

    // Open scenario management popover
    fireEvent.click(screen.getByRole('button', { name: /Manage Design Scenarios/i }));

    // Create a new scenario
    fireEvent.change(screen.getByLabelText(/New Design Scenario name/i), {
      target: { value: 'Shade Woodland' },
    });
    fireEvent.click(screen.getByRole('button', { name: /^Create$/i }));
    expect(onCreateScenario).toHaveBeenCalledWith('Shade Woodland');

    // Duplicate active scenario
    fireEvent.click(screen.getByRole('button', { name: /Duplicate active scenario/i }));
    expect(onDuplicateScenario).toHaveBeenCalledWith(INITIAL_SCENARIOS[0]!.id);

    // Rename active scenario
    const renameInput = screen.getByLabelText(/Rename active Design Scenario/i);
    fireEvent.change(renameInput, { target: { value: 'Pollinator Border v2' } });
    fireEvent.click(screen.getByRole('button', { name: /^Rename$/i }));
    expect(onRenameScenario).toHaveBeenCalledWith(
      INITIAL_SCENARIOS[0]!.id,
      'Pollinator Border v2',
    );

    // Delete active scenario
    const deleteBtn = screen.getByRole('button', { name: /Delete active scenario/i });
    expect(deleteBtn).toBeEnabled();
    fireEvent.click(deleteBtn);
    expect(onDeleteScenario).toHaveBeenCalledWith(INITIAL_SCENARIOS[0]!.id);
  });

  it('disables Delete when only one Design Scenario remains', () => {
    render(
      <ContextChip
        site={INITIAL_SITE_BASE}
        scenarios={[INITIAL_SCENARIOS[0]!]}
        activeScenarioId={INITIAL_SCENARIOS[0]!.id}
        onSelectScenario={vi.fn()}
        onCreateScenario={vi.fn()}
        onDuplicateScenario={vi.fn()}
        onRenameScenario={vi.fn()}
        onDeleteScenario={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Manage Design Scenarios/i }));
    expect(screen.getByRole('button', { name: /Delete active scenario/i })).toBeDisabled();
  });

  it('requires inline confirmation before creating a New Blank Site', () => {
    const onCreateBlankSite = vi.fn();
    render(
      <ContextChip
        site={INITIAL_SITE_BASE}
        scenarios={INITIAL_SCENARIOS}
        activeScenarioId={INITIAL_SCENARIOS[0]!.id}
        onSelectScenario={vi.fn()}
        onCreateScenario={vi.fn()}
        onDuplicateScenario={vi.fn()}
        onRenameScenario={vi.fn()}
        onDeleteScenario={vi.fn()}
        onCreateBlankSite={onCreateBlankSite}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Manage Design Scenarios/i }));
    fireEvent.click(screen.getByRole('button', { name: /New Blank Site/i }));

    expect(screen.getByRole('alertdialog', { name: /Confirm new blank site/i })).toBeInTheDocument();
    expect(onCreateBlankSite).not.toHaveBeenCalled();

    // Cancel dismisses confirmation without calling callback
    fireEvent.click(screen.getByRole('button', { name: /^Cancel$/i }));
    expect(screen.queryByRole('alertdialog', { name: /Confirm new blank site/i })).not.toBeInTheDocument();
    expect(onCreateBlankSite).not.toHaveBeenCalled();

    // Confirm triggers callback and closes popover
    fireEvent.click(screen.getByRole('button', { name: /New Blank Site/i }));
    fireEvent.click(screen.getByRole('button', { name: /Create Blank Site/i }));
    expect(onCreateBlankSite).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region', { name: /Design Scenario management/i })).not.toBeInTheDocument();
  });

  it('exposes full property and long Design Scenario names via title tooltips', () => {
    const longName =
      'Native Pollinator Meadow With Drought-Tolerant Perennials and Autumn Border';
    render(
      <ContextChip
        site={INITIAL_SITE_BASE}
        scenarios={[
          {
            ...INITIAL_SCENARIOS[0]!,
            name: longName,
          },
        ]}
        activeScenarioId={INITIAL_SCENARIOS[0]!.id}
        onSelectScenario={vi.fn()}
        onCreateScenario={vi.fn()}
        onDuplicateScenario={vi.fn()}
        onRenameScenario={vi.fn()}
        onDeleteScenario={vi.fn()}
      />,
    );

    expect(screen.getByText(INITIAL_SITE_BASE.propertyName)).toHaveAttribute(
      'title',
      INITIAL_SITE_BASE.propertyName,
    );
    expect(screen.getByLabelText('Active Design Scenario')).toHaveAttribute('title', longName);
  });
});
