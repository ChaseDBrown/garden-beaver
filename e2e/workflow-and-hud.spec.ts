import { expect, test } from '@playwright/test';
import {
  assertHudLayout,
  assertNoSvgFocusOutline,
  assertStableCanvasOnHover,
  setupOfflinePage,
  worldToClient,
} from './hudGuardrails';

const VIEWPORTS = [
  { name: '1440×900', width: 1440, height: 900 },
  { name: '1024×768', width: 1024, height: 768 },
] as const;

test.describe('GardenBeaver Core-Loop E2E Smoke Test', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('exercises Site Review -> Sun & Beds -> Planting -> Plant Schedule & Planting Plan with zero errors', async ({
    page,
  }) => {
    const errors = await setupOfflinePage(page);
    await page.goto('/');

    await expect(page.locator('svg[data-canvas="site-svg"]')).toBeVisible();
    const welcomeModal = page.locator('[data-hud="welcome-modal"]');
    await expect(welcomeModal).toBeVisible();
    await welcomeModal.getByRole('button', { name: /Explore Sample Property/i }).click();
    await expect(welcomeModal).toBeHidden();
    await expect(page.locator('[data-hud="context-chip"]')).toContainText(
      '742 Maplewood Residence',
    );

    // -----------------------------------------------------------------------
    // 1. Site Review: run offline deterministic extraction, edit Obstacle,
    //    customize color, complete Site Review to lock Site Base fixtures.
    // -----------------------------------------------------------------------
    const leftRail = page.locator('[data-hud="left-rail"]');
    await leftRail.getByRole('button', { name: 'Site' }).click();

    const siteDrawer = page.locator('[data-hud="site-review-drawer"]');
    await expect(siteDrawer).toBeVisible();
    await expect(page.locator('[data-layer="obstacles"]')).toHaveAttribute(
      'data-interactive',
      'true',
    );

    // Verify deterministic offline fixture provider and run extraction
    await siteDrawer.getByRole('button', { name: /Configure Vision Provider/i }).click();
    const visionDialog = page.locator('dialog[open]');
    await expect(visionDialog).toBeVisible();
    const offlineRadio = visionDialog.getByRole('radio', {
      name: /Offline Deterministic Fixture/i,
    });
    await offlineRadio.check();
    await visionDialog.getByRole('button', { name: /Save Settings/i }).click();
    await expect(visionDialog).toBeHidden();

    await siteDrawer.getByRole('button', { name: /Extract Survey Geometry/i }).click();
    await expect(page.locator('[data-feature-id="feat-extracted-holly"]')).toBeVisible();

    // Select the extracted house Obstacle, edit its name & customize its fill color
    const houseObstacle = page.locator('[data-obstacle-id="obs-extracted-house"]');
    await expect(houseObstacle).toBeVisible();
    await houseObstacle.locator('polygon').first().click({ force: true });

    const fixtureInspector = page.locator('[data-hud="inspector-popup"]');
    await expect(fixtureInspector).toBeVisible();
    await expect(fixtureInspector).toContainText('Edit Structure / Obstacle');

    const fixtureNameInput = fixtureInspector.getByLabel('Fixture Name');
    await fixtureNameInput.fill('Main Residence');
    await expect(page.getByText('Main Residence', { exact: true }).first()).toBeVisible();

    await fixtureInspector.getByRole('button', { name: 'Set color to Charcoal' }).click();
    await expect(
      page.locator('[data-obstacle-id="obs-extracted-house"] text').first(),
    ).toHaveAttribute('fill', '#ffffff');

    // Complete Site Review -> locks fixtures and returns to Sun & Beds
    await siteDrawer.getByRole('button', { name: /Done/i }).click();
    await expect(siteDrawer).toBeHidden();
    await expect(page.locator('[data-layer="obstacles"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );
    await expect(page.locator('[data-layer="existing-features"]')).toHaveAttribute(
      'data-interactive',
      'false',
    );

    // -----------------------------------------------------------------------
    // 2. Sun & Beds: toggle existing tree Keep/Remove, scrub solar months,
    //    draw & edit a curved Garden Bed, and adjust mulch depth.
    // -----------------------------------------------------------------------
    await page.getByRole('button', { name: 'Existing Features & Heights' }).click();
    const treesPopover = page.locator('[data-hud="trees-popover"]');
    await expect(treesPopover).toBeVisible();

    const mapleRow = treesPopover.getByTestId('feature-row-feat-extracted-maple');
    await mapleRow.getByRole('button', { name: 'Remove' }).click();
    await page.getByRole('button', { name: 'Layers', exact: true }).click();
    const layersPopover = page.locator('[data-hud="layers-popover"]');
    await expect(layersPopover).toBeVisible();
    await layersPopover.getByLabel('Plants').check();
    await expect(page.getByText(/Mature Red Maple · Removed/i)).toBeVisible();
    await layersPopover.getByLabel('Plants').uncheck();

    // Open Sun Map controls (mutually exclusive with trees-popover) and scrub timeframe
    await page.getByRole('button', { name: 'Sun Map controls' }).click();
    await expect(treesPopover).toBeHidden();
    const sunPopover = page.locator('[data-hud="sun-popover"]');
    await expect(sunPopover).toBeVisible();

    const timeframeSlider = sunPopover.getByLabel(/Sun timeframe/i);
    await timeframeSlider.fill('3');
    await expect(page.locator('[data-layer="sun-map"]')).toHaveAttribute(
      'data-timeframe',
      'june-solstice',
    );
    await timeframeSlider.fill('7');
    await expect(page.locator('[data-layer="sun-map"]')).toHaveAttribute(
      'data-timeframe',
      'october',
    );
    await sunPopover.getByRole('button', { name: /Close/i }).click();
    await expect(sunPopover).toBeHidden();

    // Draw a new curved Garden Bed on the open lawn east of the patio
    await page.getByRole('button', { name: 'New Garden Bed' }).click();
    const bedWorldPoints: [number, number][] = [
      [54, 12],
      [68, 12],
      [68, 26],
      [54, 26],
    ];
    for (const [wx, wy] of bedWorldPoints) {
      const pt = await worldToClient(page, wx, wy);
      await page.mouse.click(pt.x, pt.y);
    }
    await expect(page.getByText(/4 placed/i)).toBeVisible();
    await page.getByRole('button', { name: 'Finish' }).click();

    const bedInspector = page.locator('[data-hud="inspector-popup"]');
    await expect(bedInspector).toBeVisible();
    await bedInspector.getByLabel('Bed Name').fill('East Lawn Curve');

    // Toggle vertex #1 from curved to sharp to verify editing
    const vertex1 = page.getByRole('button', { name: /Bed vertex 1 \(curved\)/i });
    const vBox = await vertex1.boundingBox();
    expect(vBox).not.toBeNull();
    await page.mouse.click(vBox!.x + vBox!.width / 2, vBox!.y + vBox!.height / 2);
    await expect(page.getByRole('button', { name: /Bed vertex 1 \(sharp\)/i })).toBeVisible();

    // Adjust mulch depth from 3" to 4"
    await bedInspector.getByRole('button', { name: 'Increase mulch depth' }).click();
    await bedInspector.getByRole('button', { name: 'Increase mulch depth' }).click();
    await expect(bedInspector.locator('.depth-readout')).toHaveText('4"');

    // -----------------------------------------------------------------------
    // 3. Planting: place a plant from the catalog, drag it, inspect on-hover
    //    warning tooltip, open Plant Schedule drawer & Planting Plan dialog.
    // -----------------------------------------------------------------------
    await leftRail.getByRole('button', { name: 'Plants' }).click();
    await expect(page.locator('[data-hud="color-legend"]')).toBeVisible();
    await expect(page.locator('[data-hud="status-pill"]')).toBeVisible();

    await page.getByRole('button', { name: 'Add Plant' }).click();
    const catalogPopup = page.locator('[data-hud="catalog-popup"]');
    await expect(catalogPopup).toBeVisible();
    await expect(page.locator('[data-hud="status-pill"]')).toBeHidden();

    // Search and arm Eastern Redbud (wide canopy ensures a Clearance Violation near house)
    await catalogPopup.getByLabel(/Search Plant Species/i).fill('Eastern Redbud');
    await catalogPopup.getByRole('button', { name: /Place Eastern Redbud/i }).click();
    await expect(page.locator('[data-hud="armed-pill"]')).toBeVisible();

    const beforeIds = await page
      .locator('[data-placement-id]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-placement-id')!));

    // Place Eastern Redbud right beside the east side of the house foundation (x=57, y=35)
    const placePt = await worldToClient(page, 57, 35);
    await page.mouse.click(placePt.x, placePt.y);

    await expect(page.locator('[data-placement-id]')).toHaveCount(beforeIds.length + 1);
    const afterIds = await page
      .locator('[data-placement-id]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('data-placement-id')!));
    const newPlacementId = afterIds.find((id) => !beforeIds.includes(id));
    expect(newPlacementId).toBeTruthy();

    // Disarm placement mode and close catalog so canvas is completely unobstructed
    await page.locator('[data-hud="armed-pill"]').getByRole('button', { name: 'Done' }).click();
    await expect(page.locator('[data-hud="armed-pill"]')).toBeHidden();
    await catalogPopup.getByRole('button', { name: /Close/i }).click();
    await expect(catalogPopup).toBeHidden();

    // Drag the newly placed plant slightly northeast (still flagged for Clearance Violation)
    const placedGroup = page.locator(`[data-placement-id="${newPlacementId}"]`);
    const beforeCircle = await placedGroup
      .locator('circle')
      .first()
      .evaluate((c) => ({
        cx: Number(c.getAttribute('cx')),
        cy: Number(c.getAttribute('cy')),
      }));
    const dragStart = await worldToClient(page, beforeCircle.cx, beforeCircle.cy);
    const dragEnd = await worldToClient(page, beforeCircle.cx + 3, beforeCircle.cy - 2);
    await page.mouse.move(dragStart.x, dragStart.y);
    await page.mouse.down();
    await page.mouse.move(dragEnd.x, dragEnd.y, { steps: 6 });
    await page.mouse.up();

    const afterCircle = await placedGroup
      .locator('circle')
      .first()
      .evaluate((c) => ({
        cx: Number(c.getAttribute('cx')),
        cy: Number(c.getAttribute('cy')),
      }));
    expect(afterCircle.cx).not.toBe(beforeCircle.cx);

    // Hover the placed plant and verify on-hover diagnostic tooltip displays a warning
    const hoverPt = await worldToClient(page, afterCircle.cx, afterCircle.cy);
    await page.mouse.move(hoverPt.x - 10, hoverPt.y - 10);
    await page.mouse.move(hoverPt.x, hoverPt.y);
    const tooltip = page.locator('[data-hud="hover-tooltip"]');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Eastern Redbud');
    await expect(tooltip.locator('li.warn').first()).toBeVisible();

    // Open Plant Schedule drawer and verify mutual exclusion + contents
    await page.getByRole('button', { name: 'Plant Schedule' }).click();
    const scheduleDrawer = page.locator('[data-hud="schedule-drawer"]');
    await expect(scheduleDrawer).toBeVisible();
    await expect(scheduleDrawer).toContainText('Total Bulk Mulch');
    await expect(scheduleDrawer.getByRole('table')).toBeVisible();
    await expect(page.locator('[data-hud="inspector-popup"]')).toBeHidden();
    await expect(page.locator('[data-hud="color-legend"]')).toBeHidden();

    // Open Planting Plan <dialog>
    await page.locator('[data-hud="bottom-dock"]').getByRole('button', { name: 'Planting Plan' }).click();
    const planDialog = page.locator('dialog.gb-dialog-wide[open]');
    await expect(planDialog).toBeVisible();
    await expect(planDialog.locator('svg[data-canvas="planting-plan-svg"]')).toBeVisible();
    await expect(planDialog.getByRole('table')).toBeVisible();
    await planDialog.getByRole('button', { name: /Close Planting Plan/i }).click();
    await expect(planDialog).toBeHidden();

    errors.assertNoErrors();
  });
});

for (const vp of VIEWPORTS) {
  test.describe(`HUD Bounding-Box Collision Guardrails (${vp.name})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test(`zero floating HUD overlaps or viewport clipping across all modes at ${vp.name}`, async ({
      page,
    }) => {
      const errors = await setupOfflinePage(page);
      await page.goto('/');
      await expect(page.locator('svg[data-canvas="site-svg"]')).toBeVisible();
      const welcomeModal = page.locator('[data-hud="welcome-modal"]');
      await expect(welcomeModal).toBeVisible();
      await welcomeModal.getByRole('button', { name: /Explore Sample Property/i }).click();
      await expect(welcomeModal).toBeHidden();

      const leftRail = page.locator('[data-hud="left-rail"]');

      // --- Sun & Beds mode ---
      await assertHudLayout(page, 'Sun & Beds: default');

      await page.getByRole('button', { name: 'Sun Map controls' }).click();
      await expect(page.locator('[data-hud="sun-popover"]')).toBeVisible();
      await assertHudLayout(page, 'Sun & Beds: sun-popover (continuous)');

      await page
        .locator('[data-hud="sun-popover"]')
        .getByRole('button', { name: /Horticultural Bands/i })
        .click();
      await assertHudLayout(page, 'Sun & Beds: sun-popover (bands)');

      await page.getByRole('button', { name: 'Existing Features & Heights' }).click();
      await expect(page.locator('[data-hud="trees-popover"]')).toBeVisible();
      await assertHudLayout(page, 'Sun & Beds: trees-popover');

      await page.getByRole('button', { name: 'Layers', exact: true }).click();
      await expect(page.locator('[data-hud="layers-popover"]')).toBeVisible();
      await assertHudLayout(page, 'Sun & Beds: layers-popover');

      // Long Design Scenario name expands ContextChip without overlapping compass-rose
      await page.getByRole('button', { name: /Manage Design Scenarios/i }).click();
      await page
        .getByLabel(/Rename active Design Scenario/i)
        .fill('Native Pollinator Meadow With Drought-Tolerant Perennials and Shade Woodland Understory');
      await page.getByRole('button', { name: /^Rename$/i }).click();
      await page.getByRole('button', { name: /Close Design Scenario menu/i }).click();
      await assertHudLayout(page, 'Sun & Beds: long Design Scenario name in context-chip');

      await page.getByRole('button', { name: 'Manual Sun Override Brush' }).click();
      await expect(page.locator('[data-hud="trees-popover"]')).toBeHidden();
      await assertHudLayout(page, 'Sun & Beds: sun-brush chip bar');

      await page.getByRole('button', { name: 'New Garden Bed' }).click();
      await assertHudLayout(page, 'Sun & Beds: draw-bed chip bar');
      await page.getByRole('button', { name: 'Cancel' }).click();

      // Open Bed Inspector by clicking an existing Garden Bed
      const bedPt = await worldToClient(page, 48, 76);
      await page.mouse.click(bedPt.x, bedPt.y);
      await expect(page.locator('[data-hud="inspector-popup"]')).toBeVisible();
      await assertHudLayout(page, 'Sun & Beds: bed inspector-popup');

      // --- Site Review mode ---
      await leftRail.getByRole('button', { name: 'Site' }).click();
      await expect(page.locator('[data-hud="site-review-drawer"]')).toBeVisible();
      await assertHudLayout(page, 'Site Review: default (site-review-drawer)');

      // Open Obstacle inspector alongside site-review-drawer
      const house = page.locator('[data-obstacle-id="house-main"] polygon').first();
      await house.click({ force: true });
      await expect(page.locator('[data-hud="inspector-popup"]')).toBeVisible();
      await assertHudLayout(page, 'Site Review: drawer + obstacle inspector-popup');
      await assertNoSvgFocusOutline(page, 'Site Review: obstacle selected');

      // Activate + Structure chip bar alongside drawer + inspector
      await page.getByRole('button', { name: 'Add Structure' }).click();
      await assertHudLayout(page, 'Site Review: drawer + inspector + draw-obstacle chip bar');
      await page.getByRole('button', { name: 'Cancel' }).click();

      // Activate + Slope chip bar alongside drawer
      await page.getByRole('button', { name: 'Add Slope Zone' }).click();
      await assertHudLayout(page, 'Site Review: drawer + draw-slope-zone chip bar');
      await page.getByRole('button', { name: 'Cancel' }).click();

      // Select a Slope Zone alongside site-review-drawer
      const slopePt = await worldToClient(page, 42, 97);
      await page.mouse.click(slopePt.x, slopePt.y);
      await expect(page.locator('[data-hud="inspector-popup"]')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Edit Slope Zone' })).toBeVisible();
      await assertHudLayout(page, 'Site Review: drawer + slope-zone inspector-popup');

      // Switch inspector to a Site Photo pin
      await page
        .locator('[data-hud="site-review-drawer"]')
        .getByRole('button', { name: /Front Facade & Mature Maple/i })
        .click();
      await expect(page.locator('[data-hud="inspector-popup"]')).toBeVisible();
      await assertHudLayout(page, 'Site Review: drawer + photo inspector-popup');

      // Drag Site Photo rotation handle on canvas and verify facing direction updates
      const rotateHandle = page.locator('[data-photo-rotate-handle="photo-1"]');
      await expect(rotateHandle).toBeVisible();
      await assertNoSvgFocusOutline(page, 'Site Review: photo-1 selected');
      await assertStableCanvasOnHover(
        page,
        'Site Review: hover drawer -> canvas with long scenario',
        { x: 200, y: 300 },
        { x: 650, y: 400 },
      );
      const handleBox = await rotateHandle.boundingBox();
      expect(handleBox).not.toBeNull();
      const beforeHeading = await rotateHandle.getAttribute('aria-valuenow');
      await page.mouse.move(
        handleBox!.x + handleBox!.width / 2,
        handleBox!.y + handleBox!.height / 2,
      );
      await page.mouse.down();
      await page.mouse.move(
        handleBox!.x + handleBox!.width / 2 + 45,
        handleBox!.y + handleBox!.height / 2 + 25,
        { steps: 5 },
      );
      await page.mouse.up();
      const afterHeading = await rotateHandle.getAttribute('aria-valuenow');
      expect(afterHeading).not.toBe(beforeHeading);

      // Open Layers popover in Site Review (closes photo inspector, clears SiteReviewDrawer)
      await page.getByRole('button', { name: 'Layers', exact: true }).click();
      await expect(page.locator('[data-hud="layers-popover"]')).toBeVisible();
      await expect(page.locator('[data-hud="inspector-popup"]')).toBeHidden();
      await assertHudLayout(page, 'Site Review: drawer + layers-popover');

      // --- Planting mode ---
      await leftRail.getByRole('button', { name: 'Plants' }).click();
      const legend = page.locator('[data-hud="color-legend"]');
      await expect(legend).toBeVisible();
      await expect(page.locator('[data-hud="status-pill"]')).toBeVisible();

      for (const mode of ['Layer', 'Bloom', 'Sun'] as const) {
        await legend.getByRole('button', { name: mode }).click();
        await assertHudLayout(page, `Planting: default + ${mode} legend`);
      }

      // Open Plant Catalog across all 3 Color Code legend modes
      await page.getByRole('button', { name: 'Add Plant' }).click();
      const catalog = page.locator('[data-hud="catalog-popup"]');
      await expect(catalog).toBeVisible();
      for (const mode of ['Layer', 'Bloom', 'Sun'] as const) {
        await legend.getByRole('button', { name: mode }).click();
        await assertHudLayout(page, `Planting: catalog-popup + ${mode} legend`);
      }

      // Arm a Plant Species so armed-pill appears alongside catalog-popup
      await catalog.getByRole('button', { name: /^Place /i }).first().click();
      await expect(page.locator('[data-hud="armed-pill"]')).toBeVisible();
      await assertHudLayout(page, 'Planting: catalog-popup + armed-pill');

      // Select a starter placement while catalog and armed-pill are open
      const firstPlacement = page.locator('[data-placement-id]').first();
      await firstPlacement.locator('circle').first().click({ force: true });
      await expect(page.locator('[data-hud="inspector-popup"]')).toBeVisible();
      await assertHudLayout(page, 'Planting: catalog-popup + armed-pill + inspector-popup');

      // Close catalog while still armed so status-pill + armed-pill + inspector-popup appear
      await catalog.getByRole('button', { name: /Close/i }).click();
      await expect(page.locator('[data-hud="status-pill"]')).toBeVisible();
      await assertHudLayout(page, 'Planting: status-pill + armed-pill + inspector-popup');

      // Disarm, leaving status-pill + inspector-popup
      await page.locator('[data-hud="armed-pill"]').getByRole('button', { name: 'Done' }).click();
      await expect(page.locator('[data-hud="armed-pill"]')).toBeHidden();
      await assertHudLayout(page, 'Planting: status-pill + plant inspector-popup');

      // Open Buffers popover
      await page.getByRole('button', { name: 'Clearance Buffers' }).click();
      await expect(page.locator('[data-hud="buffers-popover"]')).toBeVisible();
      await assertHudLayout(page, 'Planting: buffers-popover');

      // Open Plant Schedule drawer
      await page.getByRole('button', { name: 'Plant Schedule' }).click();
      await expect(page.locator('[data-hud="schedule-drawer"]')).toBeVisible();
      await assertHudLayout(page, 'Planting: schedule-drawer');

      // Open Layers popover in Planting
      await page.getByRole('button', { name: 'Layers', exact: true }).click();
      await expect(page.locator('[data-hud="layers-popover"]')).toBeVisible();
      await assertHudLayout(page, 'Planting: layers-popover');

      errors.assertNoErrors();
    });
  });
}
