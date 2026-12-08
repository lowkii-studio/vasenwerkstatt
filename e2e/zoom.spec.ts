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
