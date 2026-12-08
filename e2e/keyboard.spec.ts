// A2: Alles per Tastatur bedienbar, sichtbarer Fokus, logische Reihenfolge
import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('Tab-Reihenfolge: Sprunglink zuerst, dann Kopf, Zeichnung, Ansicht, Blatt; Fokus immer sichtbar', async ({ page }) => {
  await open(page);
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement; if (!a || a === document.body) return null;
      const cs = getComputedStyle(a), r = a.getBoundingClientRect();
      const visible = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' || !!a.closest('label')?.matches(':has(:focus-visible)');
      const wrap = a.closest('label'); const wrapCs = wrap ? getComputedStyle(wrap) : null;
      return { name: (a.getAttribute('aria-label') || a.textContent || (a as HTMLInputElement).name || a.id || a.tagName).trim().slice(0, 30), visible: visible || (!!wrapCs && wrapCs.outlineStyle !== 'none'), onScreen: r.width > 0 };
    });
    if (info) { seen.push(info.name); expect(info.visible, `Fokus unsichtbar bei: ${info.name}`).toBe(true); }
  }
  expect(seen[0]).toMatch(/Werkstattblatt/); // Sprunglink
  expect(seen.length).toBeGreaterThan(20);
});

test('Profilpunkt per Pfeiltaste bewegen, Punkt per Taste einfügen und entfernen', async ({ page }) => {
  await open(page);
  const handles = page.locator('.handle');
  const n0 = await handles.count();
  const h = handles.nth(2); await h.focus();
  const before = await h.getAttribute('aria-label');
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  expect(await h.getAttribute('aria-label')).not.toBe(before);
  await page.keyboard.press('+');
  await expect(handles).toHaveCount(n0 + 1);
  await page.keyboard.press('Delete');
  await expect(handles).toHaveCount(n0);
});

test('Punkt per Schaltfläche einfügen (Genau einstellen)', async ({ page }) => {
  await open(page);
  const n0 = await page.locator('.handle').count();
  await page.locator('details:has([data-act=add-pt]) > summary').focus(); await page.keyboard.press('Enter');
  const btn = page.locator('[data-act=add-pt]'); await btn.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.handle')).toHaveCount(n0 + 1);
});

test('3D-Ansicht per Tastatur drehen', async ({ page }) => {
  await open(page);
  await page.locator('button[data-view="3d"]').click();
  const canvas = page.locator('.view3d-canvas'); await canvas.focus();
  const a = await canvas.screenshot();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  const b = await canvas.screenshot();
  expect(Buffer.compare(a, b)).not.toBe(0);
  await page.keyboard.press('Home'); await page.waitForTimeout(300);
});

test('Vorschlag für den Fuß per Tastatur auslösen', async ({ page }) => {
  await open(page);
  await page.locator('input[name=tpl][value=zylinder]').check({ force: true });
  const set = async (k: string, v: number) => page.evaluate(([key, val]) => { const el = document.querySelector<HTMLInputElement>(`input[type=range][data-k="${key}"]`)!; el.value = String(val); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, [k, v] as const);
  await set('H', 250); await set('width', 40);
  const btn = page.locator('[data-act=set-width]');
  await expect(btn).toBeVisible({ timeout: 10_000 });
  await btn.focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.chip.ok strong').first()).toContainText('Steht sicher', { timeout: 10_000 });
});

test('Export per Tastatur', async ({ page }) => {
  await open(page);
  const btn = page.locator('[data-act=export]'); await btn.focus();
  const dl = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  const d = await dl;
  expect(d.suggestedFilename()).toMatch(/\.3mf$/);
});

test('Ansicht: geteilt als Start, Symbole per Tastatur, aktiver Zustand', async ({ page }) => {
  await open(page);
  const fig = page.locator('.editor-fig');
  await expect(fig).toHaveAttribute('data-view', 'split');
  await expect(page.locator('.stage .tools [data-tool=grab]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('button[data-view="3d"]').focus(); await page.keyboard.press('Enter');
  await expect(page.locator('.handle').first()).toBeHidden();
  await expect(page.locator('button[data-view="3d"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('button[data-view=draw]').click();
  await expect(page.locator('.view3d-canvas')).toBeHidden();
});

test('Zeichnen auf der linken Seite zeigt den Strich dort und kehrt danach zur geteilten Ansicht zurück', async ({ page }) => {
  await open(page);
  await page.locator('[data-tool=draw]').click();
  const fig = page.locator('.editor-fig'); await expect(fig).toHaveAttribute('data-view', 'draw');
  await expect(page.locator('.stage-bar')).toBeHidden();
  await fig.scrollIntoViewIfNeeded();
  const b = (await fig.boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.8); await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.25, b.y + b.height * 0.5, { steps: 8 });
  const ink = (await page.locator('.ink').boundingBox())!;
  expect(ink.x + ink.width).toBeLessThan(b.x + b.width / 2);
  await page.mouse.move(b.x + b.width * 0.35, b.y + b.height * 0.15, { steps: 8 }); await page.mouse.up();
  await page.locator('[data-draw=done]').click();
  await expect(fig).toHaveAttribute('data-view', 'split');
});

test('Fenster bleibt in allen Ansichten und für andere Maße gleich groß', async ({ page }) => {
  await open(page);
  const fig = page.locator('.editor-fig');
  const size = async () => { const b = (await fig.boundingBox())!; return [Math.round(b.width), Math.round(b.height)]; };
  const start = await size();
  for (const v of ['3d', 'draw', 'split']) { await page.locator(`button[data-view="${v}"]`).click(); expect(await size()).toEqual(start); }
  await page.locator('input[name=tpl]').nth(1).check({ force: true });
  await page.waitForTimeout(600);
  expect(await size()).toEqual(start);
});

test('Proportional: Höhe und Breite ändern sich zusammen', async ({ page }) => {
  await open(page);
  const h = page.locator('#f-H'), w = page.locator('#f-width');
  const [h0, w0] = [Number(await h.inputValue()), Number(await w.inputValue())];
  await page.locator('input[name=ratio]').focus(); await page.keyboard.press('Space');
  await h.focus(); for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowRight');
  expect(Number(await h.inputValue())).toBe(h0 + 20);
  expect(Number(await w.inputValue()) / w0).toBeCloseTo((h0 + 20) / h0, 1);
});
