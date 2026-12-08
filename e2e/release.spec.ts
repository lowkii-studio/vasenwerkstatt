// Pflichtprüfungen vor Veröffentlichung (accessibility-testing-guide §3). Live: BASE_URL=https://…/vasenwerkstatt/ npm run e2e
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
}

test('axe mit aufgeklappten Bereichen', async ({ page }) => {
  await open(page);
  expect(await axe(page)).toEqual([]);
  // Legende erscheint nur bei Stützenbedarf: hier zum Prüfen eingeblendet.
  await page.evaluate(() => { document.querySelector<HTMLElement>('#view3d-legend')!.hidden = false; document.querySelectorAll('details').forEach((d) => { d.open = true; }); });
  expect(await axe(page)).toEqual([]);
});

for (const seite of ['impressum.html', 'datenschutz.html']) {
  test(`${seite}: axe, 320 px, Tastaturfokus, Klickflächen`, async ({ page }) => {
    await page.goto('./' + seite);
    expect(await axe(page)).toEqual([]);
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).not.toBe('none');
    // WCAG 2.5.8: 24 px, Links im Fließtext sind ausgenommen.
    const small = await page.evaluate(() => [...document.querySelectorAll('main > p:first-child a, .fuss a')].filter((a) => a.getBoundingClientRect().height < 24).map((a) => a.textContent));
    expect(small).toEqual([]);
  });
}
