import { expect, test } from '@playwright/test';
import { setupOfflinePage } from './hudGuardrails';

test.describe('GardenBeaver Mobile Responsive Layout', () => {
  test.use({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
  });

  test('renders bottom nav, hides StatusFooter, and opens Layers & Plant Catalog bottom sheets within viewport', async ({
    page,
  }) => {
    const errors = await setupOfflinePage(page);
    await page.goto('/');

    await expect(page.locator('svg[data-canvas="site-svg"]')).toBeVisible();
    const welcomeModal = page.locator('[data-hud="welcome-modal"]');
    await expect(welcomeModal).toBeVisible();
    await welcomeModal.getByRole('button', { name: /Explore Sample Property/i }).click();
    await expect(welcomeModal).toBeHidden();

    // 1. Bottom navigation bar is visible at the bottom of the viewport
    const leftRail = page.locator('[data-hud="left-rail"]');
    await expect(leftRail).toBeVisible();
    const railBox = await leftRail.boundingBox();
    expect(railBox).not.toBeNull();
    expect(railBox!.width).toBeGreaterThanOrEqual(380);
    expect(railBox!.y + railBox!.height).toBeGreaterThanOrEqual(840);

    // 2. StatusFooter is hidden on mobile
    await expect(page.locator('.status-bar')).toBeHidden();

    // 3. Bottom dock sits above the bottom nav bar and does not overflow horizontally
    const bottomDock = page.locator('[data-hud="bottom-dock"]');
    await expect(bottomDock).toBeVisible();
    const dockBox = await bottomDock.boundingBox();
    expect(dockBox).not.toBeNull();
    expect(dockBox!.x).toBeGreaterThanOrEqual(0);
    expect(dockBox!.x + dockBox!.width).toBeLessThanOrEqual(391);
    expect(dockBox!.y + dockBox!.height).toBeLessThanOrEqual(railBox!.y + 1);

    // 4. No horizontal overflow on document
    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(hasHorizontalOverflow).toBe(false);

    // 5. Open Layers bottom sheet and verify it fits within viewport
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    const layersPopover = page.locator('[data-hud="layers-popover"]');
    await expect(layersPopover).toBeVisible();
    const layersBox = await layersPopover.boundingBox();
    expect(layersBox).not.toBeNull();
    expect(layersBox!.x).toBeGreaterThanOrEqual(0);
    expect(layersBox!.x + layersBox!.width).toBeLessThanOrEqual(391);
    expect(layersBox!.y).toBeGreaterThanOrEqual(0);
    expect(layersBox!.y + layersBox!.height).toBeLessThanOrEqual(railBox!.y + 1);
    await layersPopover.getByRole('button', { name: /Close/i }).click();
    await expect(layersPopover).toBeHidden();

    // 6. Switch to Plants tab and open Plant Catalog bottom sheet
    await leftRail.getByRole('button', { name: 'Plants' }).click();
    await page.getByRole('button', { name: 'Add Plant' }).click();
    const catalogPopup = page.locator('[data-hud="catalog-popup"]');
    await expect(catalogPopup).toBeVisible();
    const catalogBox = await catalogPopup.boundingBox();
    expect(catalogBox).not.toBeNull();
    expect(catalogBox!.x).toBeGreaterThanOrEqual(0);
    expect(catalogBox!.x + catalogBox!.width).toBeLessThanOrEqual(391);
    expect(catalogBox!.y).toBeGreaterThanOrEqual(0);
    expect(catalogBox!.y + catalogBox!.height).toBeLessThanOrEqual(railBox!.y + 1);

    const overflowAfterSheet = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflowAfterSheet).toBe(false);

    errors.assertNoErrors();
  });
});
