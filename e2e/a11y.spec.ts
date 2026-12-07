// A1 (axe) und A3 (Schrift, Klickflächen)
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { open } from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];
async function axe(page: import('@playwright/test').Page) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
}

test.describe('A1 axe', () => {
  test('Startzustand', async ({ page }) => { await open(page); expect(await axe(page)).toEqual([]); });
  test('Zeichenmodus leer und nach einem Strich', async ({ page }) => {
    await open(page);
    await page.locator('[data-tool=draw]').click();
    expect(await axe(page)).toEqual([]);
    const b = (await page.locator('svg.drawing').boundingBox())!;
    await page.mouse.move(b.x + b.width * 0.6, b.y + b.height * 0.9); await page.mouse.down();
    for (let i = 1; i <= 20; i++) await page.mouse.move(b.x + b.width * (0.6 + 0.1 * Math.sin((i / 20) * Math.PI)), b.y + b.height * (0.9 - 0.8 * (i / 20)));
    await page.mouse.up(); await page.waitForTimeout(800);
    expect(await axe(page)).toEqual([]);
  });
  test('Zweck Orchidee, Material ABS', async ({ page }) => {
    await open(page);
    await page.locator('input[name=purpose][value=orchidee]').check({ force: true });
    await page.waitForTimeout(2500);
    await page.locator('input[name=material][value=abs]').check({ force: true });
    expect(await axe(page)).toEqual([]);
  });
});

test.describe('A3 Schrift und Klickflächen', () => {
  test('Schriftgrößen', async ({ page }) => {
    await open(page);
    const r = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement).fontSize, inline = document.documentElement.getAttribute('style');
      const body = getComputedStyle(document.body).fontSize;
      const small: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement!; if (!n.textContent!.trim() || el.closest('.sr-only, script, style, [hidden], svg')) continue;
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        if (parseFloat(cs.fontSize) < 16 - 0.01) small.push(`${el.tagName}.${el.className}: ${cs.fontSize} "${n.textContent!.trim().slice(0, 30)}"`);
      }
      return { root, inline, body, small };
    });
    expect(r.root).toBe('16px'); expect(r.inline).toBeNull();
    expect(r.body).toBe('18px');
    expect(r.small).toEqual([]);
  });
  test('Klickflächen mindestens 48 px', async ({ page }) => {
    await open(page);
    const small = await page.evaluate(() => {
      const out: string[] = [];
      document.querySelectorAll<HTMLElement>('button, input, select, summary, label.choice, label.btn, label.swatch-choice, a[href]').forEach((el) => {
        if (el.closest('.sr-only') || el.matches('.skip')) return;
        const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || el.hidden || el.closest('[hidden]')) return;
        if (el instanceof HTMLInputElement && (el.type === 'radio' || el.type === 'checkbox' || el.type === 'file')) return; // Etikett ist die Klickfläche
        const r = el.getBoundingClientRect();
        if (r.width && (r.height < 47.5 || r.width < 47.5)) out.push(`${el.tagName}.${el.className} ${Math.round(r.width)}×${Math.round(r.height)}`);
      });
      return out;
    });
    expect(small).toEqual([]);
  });
});
