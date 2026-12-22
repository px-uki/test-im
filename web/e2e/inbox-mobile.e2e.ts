import { expect, test, type Page } from '@playwright/test';

// The regular account created by the API seeders that `make dev` runs. The inbox needs an
// organization with at least two mailboxes that hold mail, so the row shows the mailbox filter.
const member = { email: 'user@example.com', password: 'secret' };

async function openInbox(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/login');
  await page.getByLabel('Email').fill(member.email);
  await page.getByLabel('Password', { exact: true }).fill(member.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/console(?:[/?]|$)/, { timeout: 20_000 });
  await page.goto('/console/mailboxes');
  await expect(page.getByRole('option').first()).toBeVisible({ timeout: 30_000 });
}

function firstRow(page: Page) {
  return page
    .locator('li')
    .filter({ has: page.getByRole('option') })
    .first();
}

for (const width of [320, 390, 768, 1023]) {
  test(`the inbox is a single list without page-level horizontal overflow at ${String(width)}px`, async ({
    page,
  }, testInfo) => {
    await openInbox(page, width);
    await expect(page.getByRole('searchbox').first()).toBeVisible();
    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(overflow.scroll).toBeLessThanOrEqual(overflow.client);

    const li = firstRow(page);
    const row = li.getByRole('option');
    // Subject and snippet sit on separate lines.
    const parts = row.locator('.max-lg\\:block');
    await expect(parts).toHaveCount(2);
    const a = (await parts.nth(0).boundingBox())!;
    const b = (await parts.nth(1).boundingBox())!;
    expect(b.y).toBeGreaterThan(a.y);

    // Quick actions are always shown, 44px touch targets, below the time and not over it.
    const group = li.getByRole('group');
    await expect(group).toBeVisible();
    const t = (await row.locator('time').boundingBox())!;
    const g = (await group.boundingBox())!;
    expect(g.y).toBeGreaterThanOrEqual(t.y + t.height - 1);
    const buttons = group.getByRole('button');
    expect(await buttons.count()).toBeGreaterThanOrEqual(3);
    for (const box of await buttons.evaluateAll(els =>
      els.map(el => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height, right: r.right };
      })
    )) {
      expect(box.w).toBeGreaterThanOrEqual(44);
      expect(box.h).toBeGreaterThanOrEqual(44);
      expect(box.right).toBeLessThanOrEqual(width);
    }

    // The mailbox filter has its own space: below the actions, inside the row, 44px tall.
    const filter = li.getByRole('button', { name: /@mail\.localhost/u });
    await expect(filter).toBeVisible();
    const f = (await filter.boundingBox())!;
    expect(f.height).toBeGreaterThanOrEqual(44);
    expect(f.y).toBeGreaterThanOrEqual(g.y + g.height - 1);
    const l = (await li.boundingBox())!;
    expect(f.y + f.height).toBeLessThanOrEqual(l.y + l.height + 1);
    expect(f.x + f.width).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath(`inbox-${String(width)}.png`) });
  });
}

for (const width of [1024, 1440]) {
  test(`the desktop rows keep their layout at ${String(width)}px`, async ({ page }, testInfo) => {
    await openInbox(page, width);
    const li = firstRow(page);
    const row = li.getByRole('option');
    const blocks = row.locator('.max-lg\\:block');
    await expect(blocks).toHaveCount(2);
    const a = (await blocks.nth(0).boundingBox())!;
    const b = (await blocks.nth(1).boundingBox())!;
    expect(Math.abs(b.y - a.y)).toBeLessThan(4);

    // Quick actions stay a hover overlay with 24px buttons, and the filter stays on the row's
    // bottom edge, as before the mobile work.
    const group = li.getByRole('group');
    expect(await group.evaluate(el => getComputedStyle(el).position)).toBe('absolute');
    expect(await group.evaluate(el => getComputedStyle(el).opacity)).toBe('0');
    const sizes = await group.getByRole('button').evaluateAll(els =>
      els.map(el => {
        const r = el.getBoundingClientRect();
        return [r.width, r.height];
      })
    );
    for (const [w, h] of sizes) {
      expect(w).toBe(24);
      expect(h).toBe(24);
    }
    const filter = li.getByRole('button', { name: /@mail\.localhost/u });
    expect(await filter.evaluate(el => getComputedStyle(el).position)).toBe('absolute');
    const rowBox = (await row.boundingBox())!;
    const f = (await filter.boundingBox())!;
    expect(f.height).toBeLessThan(24);
    expect(f.y).toBeGreaterThan(rowBox.y + rowBox.height - 28);
    await page.screenshot({ path: testInfo.outputPath(`inbox-${String(width)}.png`) });
  });
}

// Desktop appearance against the pre-change baseline (AC-2).
//
// Run the same spec against a build of the baseline commit and a build of the change, each with
// E2E_DESKTOP_CAPTURE_DIR set to its own empty directory (and E2E_WEB_URL pointing at its server),
// then run it once more against the change with E2E_DESKTOP_BASELINE_DIR set to the baseline's
// capture directory. Without the baseline variable the capture is only written. The time is fixed,
// animations are off and the fonts are loaded before every capture.
const capture = process.env.E2E_DESKTOP_CAPTURE_DIR;
const baseline = process.env.E2E_DESKTOP_BASELINE_DIR;

const regions = {
  sidebar: 'aside',
  list: '[role="listbox"]',
  separator: '[role="separator"]',
  toolbar: '[role="toolbar"]',
} as const;

for (const width of [1024, 1440]) {
  test(`the desktop panes match the baseline at ${String(width)}px`, async ({ page }) => {
    test.skip(!capture, 'set E2E_DESKTOP_CAPTURE_DIR to capture the desktop layout');
    await page.clock.setFixedTime(new Date('2026-06-20T12:00:00Z'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/login');
    await page.getByLabel('Email').fill(member.email);
    await page.getByLabel('Password', { exact: true }).fill(member.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL(/\/console(?:[/?]|$)/, { timeout: 20_000 });
    await page.goto('/console/mailboxes');
    await expect(page.getByRole('option').first()).toBeVisible({ timeout: 30_000 });
    await page.getByRole('option').first().click();
    await expect(page.getByRole('toolbar').first()).toBeVisible({ timeout: 15_000 });
    await page.addStyleTag({
      content:
        '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}',
    });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(0, 0);
    // The first paint after a cold start can differ by up to 2/255 in a few gradient pixels; a
    // throw-away frame settles it so the capture is repeatable.
    await page.screenshot({ animations: 'disabled', caret: 'hide' });
    await page.waitForTimeout(500);

    const measured = await page.evaluate(selectors => {
      const out: Record<string, unknown> = {};
      for (const [name, selector] of Object.entries(selectors)) {
        const el = document.querySelector(selector);
        if (!el) {
          out[name] = null;
          continue;
        }
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        out[name] = {
          rect: [r.x, r.y, r.width, r.height],
          style: [
            s.display,
            s.padding,
            s.borderRightWidth,
            s.borderRightColor,
            s.backgroundColor,
            s.fontSize,
            s.fontFamily,
          ],
        };
      }
      const row = document.querySelector('[role="option"]');
      if (row) {
        const rr = row.getBoundingClientRect();
        out.row = {
          rect: [rr.x, rr.y, rr.width, rr.height],
          parts: [...row.querySelectorAll('*')].map(e => {
            const r = e.getBoundingClientRect();
            return [e.tagName, r.x, r.y, r.width, r.height];
          }),
        };
      }
      out.page = [document.documentElement.scrollWidth, document.documentElement.clientWidth];
      return out;
    }, regions);
    for (const name of Object.keys(regions)) expect(measured[name], name).not.toBeNull();

    const png = await page.screenshot({ animations: 'disabled', caret: 'hide' });
    const { mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    mkdirSync(capture!, { recursive: true });
    writeFileSync(join(capture!, `desktop-${String(width)}.png`), png);
    writeFileSync(
      join(capture!, `desktop-${String(width)}.json`),
      JSON.stringify(measured, null, 2)
    );

    if (baseline) {
      const before = JSON.parse(
        readFileSync(join(baseline, `desktop-${String(width)}.json`), 'utf8')
      ) as unknown;
      expect(measured, 'layout geometry and styles equal the baseline').toEqual(before);
      const pixels = readFileSync(join(baseline, `desktop-${String(width)}.png`));
      // Compared in the page's canvas, so no image library is needed. Gradient edges may differ by
      // up to 2/255 between two runs of the same build; anything above that is a real change.
      const diff = await page.evaluate(
        async ([a, b]) => {
          const decode = async (base64: string) => {
            const bytes = Uint8Array.from(atob(base64), ch => ch.charCodeAt(0));
            const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const context = canvas.getContext('2d')!;
            context.drawImage(bitmap, 0, 0);
            return context.getImageData(0, 0, bitmap.width, bitmap.height);
          };
          const [x, y] = await Promise.all([decode(a), decode(b)]);
          if (x.width !== y.width || x.height !== y.height) return { sizeMismatch: true };
          let pixelsChanged = 0;
          let maxDelta = 0;
          for (let i = 0; i < x.data.length; i += 4) {
            let delta = 0;
            for (let k = 0; k < 4; k++)
              delta = Math.max(delta, Math.abs(x.data[i + k]! - y.data[i + k]!));
            if (delta > 0) pixelsChanged++;
            maxDelta = Math.max(maxDelta, delta);
          }
          return { sizeMismatch: false, pixelsChanged, maxDelta };
        },
        [png.toString('base64'), pixels.toString('base64')]
      );
      console.log(`desktop ${String(width)}px pixel diff vs baseline: ${JSON.stringify(diff)}`);
      expect(diff.sizeMismatch, 'screenshot size equals the baseline').toBe(false);
      expect(diff.maxDelta ?? 0, 'largest per-channel pixel difference').toBeLessThanOrEqual(2);
    }
  });
}

// Both returns put the list back where it was (R-2). Needs enough mail to scroll the list.
for (const width of [390, 768]) {
  test(`the page button and the browser's Back both return to the scrolled list at ${String(width)}px`, async ({
    page,
  }) => {
    await openInbox(page, width);
    const scroller = page.locator('[data-scroll-pane]');
    const listUrl = page.url();
    const historyLength = await page.evaluate(() => window.history.length);
    await scroller.evaluate(el => {
      el.scrollTop = Math.min(200, el.scrollHeight - el.clientHeight);
    });
    const before = await scroller.evaluate(el => el.scrollTop);
    expect(before, 'the list actually scrolled').toBeGreaterThan(0);

    for (const via of ['button', 'browser', 'button']) {
      await page.getByRole('option').nth(2).click();
      await expect(page).toHaveURL(/[?&]open=\d+/u);
      await expect(page.locator('[data-reading-pane]')).toBeVisible();
      if (via === 'button') await page.getByRole('button', { name: 'Back to list', exact: true }).click();
      else await page.goBack();
      await expect(page).toHaveURL(listUrl);
      await expect(page.getByRole('option').first()).toBeVisible();
      const after = await scroller.evaluate(el => el.scrollTop);
      expect(Math.abs(after - before)).toBeLessThanOrEqual(1);
    }
    // Three round trips added no history entries beyond the one the last visit removed.
    expect(await page.evaluate(() => window.history.length)).toBe(historyLength + 1);
  });
}

// A second tap on the same row before the address commits must not cost the history entry.
test('a quick double tap on a row adds one history entry and Back returns to the scrolled list at 390px', async ({
  page,
}) => {
  await openInbox(page, 390);
  const scroller = page.locator('[data-scroll-pane]');
  const listUrl = page.url();
  await scroller.evaluate(el => {
    el.scrollTop = Math.min(200, el.scrollHeight - el.clientHeight);
  });
  const before = await scroller.evaluate(el => el.scrollTop);
  expect(before, 'the list actually scrolled').toBeGreaterThan(0);
  const length = await page.evaluate(() => window.history.length);

  await page.getByRole('option').nth(2).dblclick();
  await expect(page).toHaveURL(/[?&]open=\d+/u);
  await expect(page.locator('[data-reading-pane]')).toBeVisible();
  expect(await page.evaluate(() => window.history.length)).toBe(length + 1);

  await page.goBack();
  await expect(page).toHaveURL(listUrl);
  await expect(page.getByRole('option').first()).toBeVisible();
  expect(Math.abs((await scroller.evaluate(el => el.scrollTop)) - before)).toBeLessThanOrEqual(1);
});
