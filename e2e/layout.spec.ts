// A4 (320 px, 200 % Zoom) und A5 (reduzierte Bewegung)
import { expect, test } from '@playwright/test';
import { open } from './helpers';

for (const [name, w, h] of [['320 px', 320, 640], ['200 Prozent Zoom bei 1280 px', 640, 400]] as const) {
  test(`A4: ${name} ohne Inhaltsverlust`, async ({ page }, info) => {
    await page.setViewportSize({ width: w, height: h });
    await open(page);
    const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth,
      wide: [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > innerWidth + 1 && getComputedStyle(e).position !== 'fixed' && !e.closest('.sr-only, svg'); }).map((e) => `${e.tagName}.${e.className} → ${Math.round(e.getBoundingClientRect().right)}`).slice(0, 8),
      clipped: [...document.querySelectorAll<HTMLElement>('button, .btn, .seg-btn, input, summary')].filter((e) => { const c = getComputedStyle(e); if (c.display === 'none' || e.closest('[hidden], .sr-only')) return false; const b = e.getBoundingClientRect(); return b.width > 0 && (b.right > innerWidth + 1 || b.left < -1); }).map((e) => e.className || e.tagName) }));
    expect(r.wide).toEqual([]);
    expect(r.sw).toBeLessThanOrEqual(r.iw);
    expect(r.clipped).toEqual([]);
    await page.screenshot({ path: info.outputPath(`${w}.png`), fullPage: true });
  });
}

test('A5: prefers-reduced-motion stoppt Animationen', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.locator('input[name=pattern][value=stern]').check({ force: true });
  const r = await page.evaluate(() => ({
    anims: document.getAnimations().length,
    moving: [...document.querySelectorAll('*')].filter((e) => { const c = getComputedStyle(e); return parseFloat(c.transitionDuration) > 0 || parseFloat(c.animationDuration) > 0; }).length,
    scroll: getComputedStyle(document.documentElement).scrollBehavior,
  }));
  expect(r.anims).toBe(0); expect(r.moving).toBe(0); expect(r.scroll).toBe('auto');
});
