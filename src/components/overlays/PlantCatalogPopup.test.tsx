import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { STARTER_PLANT_CATALOG } from '../../data/plantCatalog';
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
    expect(listedCount()).toBe(hardy.length);
  });

  it('shows every species with All zones and narrows when another zone is picked', () => {
    renderPopup(7);
    const select = screen.getByLabelText('Hardiness Zone');
    fireEvent.change(select, { target: { value: 'All' } });
    expect(listedCount()).toBe(STARTER_PLANT_CATALOG.length);

    fireEvent.change(select, { target: { value: '2' } });
    const zone2 = STARTER_PLANT_CATALOG.filter((s) => s.zoneMin <= 2 && 2 <= s.zoneMax);
    expect(listedCount()).toBe(zone2.length);
  });

  it('starts on All zones when no site zone is provided', () => {
    renderPopup();
    expect((screen.getByLabelText('Hardiness Zone') as HTMLSelectElement).value).toBe('All');
  });
});
