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
