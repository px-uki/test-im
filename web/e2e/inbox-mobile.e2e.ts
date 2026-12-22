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
    const row = page.locator('[role="option"]').first();
    const parts = row.locator('.max-lg\\:block');
    await expect(parts).toHaveCount(2);
    await expect(parts.nth(0)).toBeVisible();
    await expect(parts.nth(1)).toBeVisible();
    const a = await parts.nth(0).boundingBox();
    const b = await parts.nth(1).boundingBox();
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(b!.y).toBeGreaterThan(a!.y);
    // Quick actions are shown without hover and sit below the time, not over it.
    const group = row.getByRole('group');
    if (await group.count()) {
      const t = await row.locator('time').boundingBox();
      const g = await group.first().boundingBox();
      expect(g!.y).toBeGreaterThanOrEqual(t!.y + t!.height - 1);
    }
  });
}

for (const width of [1024, 1440]) {
  test(`the desktop rows keep subject and snippet on one line at ${String(width)}px`, async ({
    page,
  }) => {
    await openInbox(page, width);
    const blocks = page.locator('[role="option"]').first().locator('.max-lg\\:block');
    await expect(blocks).toHaveCount(2);
    const a = await blocks.nth(0).boundingBox();
    const b = await blocks.nth(1).boundingBox();
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(Math.abs(b!.y - a!.y)).toBeLessThan(4);
  });
}
