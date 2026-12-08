import { expect, type Page } from '@playwright/test';

export async function open(page: Page, hash = ''): Promise<void> {
  await page.goto('./' + hash);
  await expect(page.locator('.view3d-canvas')).toBeVisible();
  await page.waitForTimeout(800); // erste Analyse
}
