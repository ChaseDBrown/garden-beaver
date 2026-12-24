import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { STARTER_PLANT_CATALOG } from '../../data/plantCatalog';
import type { PlantSpecies } from '../../types/domain';
import { PlantCatalogPopup } from './PlantCatalogPopup';

function renderPopup(siteZone?: number) {
  return render(
    <PlantCatalogPopup
      speciesCatalog={STARTER_PLANT_CATALOG}
      armedSpeciesId={null}
      units="imperial"
      siteZone={siteZone}
      onArmSpecies={vi.fn()}
      onOpenCustomModal={vi.fn()}
      onClose={vi.fn()}
    />,
  );
}

function listedCount(): number {
  return screen.getAllByRole('listitem').length;
}

describe('PlantCatalogPopup zone filter', () => {
  it('defaults to the site zone and only lists species hardy there', () => {
    renderPopup(7);
    const select = screen.getByLabelText('Hardiness Zone') as HTMLSelectElement;
    expect(select.value).toBe('7');
    const hardy = STARTER_PLANT_CATALOG.filter((s) => s.zoneMin <= 7 && 7 <= s.zoneMax);
    const expectedCaption =
      hardy.length === STARTER_PLANT_CATALOG.length
        ? `${STARTER_PLANT_CATALOG.length} curated & custom Plant Species`
        : `${hardy.length} of ${STARTER_PLANT_CATALOG.length} Plant Species`;
    expect(screen.getByText(expectedCaption)).toBeInTheDocument();
    expect(listedCount()).toBe(Math.min(80, hardy.length));
  });

  it('shows every species with All zones and narrows when another zone is picked', () => {
    renderPopup(7);
    const select = screen.getByLabelText('Hardiness Zone');
    fireEvent.change(select, { target: { value: 'All' } });
    expect(
      screen.getByText(`${STARTER_PLANT_CATALOG.length} curated & custom Plant Species`),
    ).toBeInTheDocument();
    expect(listedCount()).toBe(80);
    fireEvent.click(screen.getByRole('button', { name: /Show 80 more/i }));
    expect(listedCount()).toBe(160);

    fireEvent.change(select, { target: { value: '2' } });
    const zone2 = STARTER_PLANT_CATALOG.filter((s) => s.zoneMin <= 2 && 2 <= s.zoneMax);
    expect(listedCount()).toBe(Math.min(80, zone2.length));
  });

  it('starts on All zones when no site zone is provided', () => {
    renderPopup();
    expect((screen.getByLabelText('Hardiness Zone') as HTMLSelectElement).value).toBe('All');
  });
});

describe('PlantCatalogPopup placement toggle and custom species actions', () => {
  it('toggles Place/Placing wording and aria-labels when a species is armed', () => {
    const target = STARTER_PLANT_CATALOG[0]!;
    const onArmSpecies = vi.fn();
    const props = {
      speciesCatalog: STARTER_PLANT_CATALOG,
      units: 'imperial' as const,
      onArmSpecies,
      onOpenCustomModal: vi.fn(),
      onClose: vi.fn(),
    };

    const { rerender } = render(<PlantCatalogPopup {...props} armedSpeciesId={null} />);
    const placeBtn = screen.getByRole('button', { name: `Place ${target.commonName}` });
    expect(placeBtn).toHaveTextContent('Place');
    fireEvent.click(placeBtn);
    expect(onArmSpecies).toHaveBeenCalledWith(target.id);

    rerender(<PlantCatalogPopup {...props} armedSpeciesId={target.id} />);
    const armedBtn = screen.getByRole('button', { name: `Stop placing ${target.commonName}` });
    expect(armedBtn).toHaveTextContent('Placing');
    fireEvent.click(armedBtn);
    expect(onArmSpecies).toHaveBeenLastCalledWith(null);
  });

  it('shows Edit and Delete actions only for custom species', () => {
    const custom: PlantSpecies = {
      ...STARTER_PLANT_CATALOG[0]!,
      id: 'custom-elderberry',
      commonName: 'Test Elderberry',
      code: 'TEL',
      isCustom: true,
    };
    const onEditSpecies = vi.fn();
    const onDeleteSpecies = vi.fn();
    render(
      <PlantCatalogPopup
        speciesCatalog={[custom]}
        armedSpeciesId={null}
        units="imperial"
        onArmSpecies={vi.fn()}
        onOpenCustomModal={vi.fn()}
        onEditSpecies={onEditSpecies}
        onDeleteSpecies={onDeleteSpecies}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit Test Elderberry' }));
    expect(onEditSpecies).toHaveBeenCalledWith(custom);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Test Elderberry' }));
    expect(onDeleteSpecies).toHaveBeenCalledWith(custom);

    // Starter species never get edit/delete actions
    renderPopup(7);
    const starter = STARTER_PLANT_CATALOG[0]!;
    expect(screen.queryByRole('button', { name: `Edit ${starter.commonName}` })).toBeNull();
    expect(screen.queryByRole('button', { name: `Delete ${starter.commonName}` })).toBeNull();
  });
});
