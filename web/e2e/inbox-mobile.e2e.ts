import { expect, test, type Page } from '@playwright/test';

// The regular account created by the API seeders that `make dev` runs.
const member = { email: 'user@example.com', password: 'secret' };

async function openInbox(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto('/login');
  await page.getByLabel('Email').fill(member.email);
  await page.getByLabel('Password', { exact: true }).fill(member.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/console(?:[/?]|$)/, { timeout: 20_000 });
  await expect(page.getByRole('listbox').first()).toBeVisible({ timeout: 20_000 });
}

for (const width of [320, 390, 768, 1023]) {
  test(`the inbox is a single list without page-level horizontal overflow at ${String(width)}px`, async ({
    page,
  }) => {
    await openInbox(page, width);
    await expect(page.getByRole('searchbox').first()).toBeVisible();
    const overflow = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(overflow.scroll).toBeLessThanOrEqual(overflow.client);
    // On phones the subject and snippet sit on separate lines.
    const subject = page.locator('[role="option"] .max-lg\\:block').first();
    if (await subject.count()) {
      const [first, second] = await page
        .locator('[role="option"]')
        .first()
        .locator('.max-lg\\:block')
        .all();
      const a = await first.boundingBox();
      const b = await second?.boundingBox();
      if (a && b) expect(b.y).toBeGreaterThan(a.y);
    }
  });
}

for (const width of [1024, 1440]) {
  test(`the desktop rows keep subject and snippet on one line at ${String(width)}px`, async ({
    page,
  }) => {
    await openInbox(page, width);
    const blocks = page.locator('[role="option"]').first().locator('.max-lg\\:block');
    const count = await blocks.count();
    if (count > 1) {
      const a = await blocks.nth(0).boundingBox();
      const b = await blocks.nth(1).boundingBox();
      if (a && b) expect(Math.abs(b.y - a.y)).toBeLessThan(4);
    }
  });
}
