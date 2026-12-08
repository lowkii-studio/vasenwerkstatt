// 200 % Zoom am Rechner = niedriges Fenster: Zeichenfläche bleibt groß, nichts liegt darüber.
import { expect, test } from '@playwright/test';
import { open } from './helpers';

for (const [w, h] of [[840, 500], [1024, 540], [1280, 600]] as const) {
  test(`Zeichnen bei ${w} × ${h}`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    await page.locator('[data-tool=draw]').click();
    const fig = page.locator('.editor-fig');
    await fig.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const f = (await fig.boundingBox())!;
    expect(f.height).toBeGreaterThanOrEqual(380);
    // Oben, Mitte und unten gehört die Fläche wirklich der Zeichnung (kein Kopf, kein Fuß darüber).
    for (const y of [0.05, 0.5, 0.95]) {
      expect(await page.evaluate(([x, py]) => !!document.elementFromPoint(x!, py!)?.closest('.editor-fig'), [f.x + f.width / 2, Math.min(h - 2, f.y + f.height * y)])).toBe(true);
    }
    await page.screenshot({ path: test.info().outputPath('zoom.png') });
  });
}

// 200 % Zoom in Safari am iPhone = rund 200 px breit.
for (const zoomFirst of [true, false]) {
  test(`Zeichnen bei 200 px Breite, ${zoomFirst ? 'Zoom vor' : 'Zoom nach'} dem Reiterwechsel`, async ({ page }) => {
    await page.setViewportSize({ width: zoomFirst ? 201 : 402, height: 700 });
    await open(page);
    await page.locator('[data-tool=draw]').click();
    await page.setViewportSize({ width: 201, height: 700 });
    const fig = page.locator('.editor-fig');
    await expect(fig).toHaveClass(/half/);
    await fig.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    const f = (await fig.boundingBox())!;
    expect(f.height).toBeGreaterThanOrEqual(220);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(201);
    // Nichts legt sich über den Text: keine schwebende Miniatur, Sprunglink ganz außerhalb des Bildes
    await expect(page.locator('.view3d-host.mini')).toHaveCount(0);
    expect(await page.locator('.skip').evaluate((e) => e.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
    // Werkzeugbeschriftungen werden nicht abgeschnitten
    expect(await page.locator('.tool').evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth))).toBe(true);
    await page.mouse.move(f.x + f.width * 0.65, f.y + f.height * 0.85);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(f.x + f.width * (0.65 + 0.15 * Math.sin(i / 3)), f.y + f.height * (0.85 - i * 0.09));
    await page.mouse.up();
    await expect(page.locator('[data-draw=done]')).toBeVisible();
    // Zurück zum Anfassen: die Knöpfe der Vorschau bleiben im Fenster
    await page.locator('[data-draw=done]').click();
    const g = (await fig.boundingBox())!;
    for (const b of await page.locator('.view3d-bar .btn:visible').all()) expect((await b.boundingBox())!.x).toBeGreaterThanOrEqual(g.x);
    await page.screenshot({ path: test.info().outputPath('narrow.png'), fullPage: true });
  });
}
