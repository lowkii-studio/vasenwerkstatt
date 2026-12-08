// Lupe beim Ziehen mit dem Finger: erscheint über dem Finger, nicht bei der Maus, verschwindet beim Loslassen.
import { expect, test } from '@playwright/test';
import { open } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('Lupe nur beim Finger', async ({ page }, info) => {
  await open(page);
  const h = page.locator('.handle').nth(1); // zweiter von oben
  await h.scrollIntoViewIfNeeded();
  const b = (await h.boundingBox())!;
  const at = { clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, pointerId: 7, bubbles: true };
  const loupe = page.locator('.loupe');

  await h.dispatchEvent('pointerdown', { ...at, pointerType: 'mouse' });
  await expect(loupe).toBeHidden();
  await h.dispatchEvent('pointerup', { ...at, pointerType: 'mouse' });

  await h.dispatchEvent('pointerdown', { ...at, pointerType: 'touch' });
  await h.dispatchEvent('pointermove', { ...at, clientX: at.clientX + 25, pointerType: 'touch' });
  await expect(loupe).toBeVisible();
  await expect(loupe).toContainText(/Stützen|Grenzbereich/);
  const l = (await loupe.boundingBox())!;
  expect(l.y + l.height).toBeLessThan(at.clientY);
  expect(l.x).toBeGreaterThanOrEqual(0);
  expect(l.x + l.width).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('lupe.png') });
  await h.dispatchEvent('pointerup', { ...at, pointerType: 'touch' });
  await expect(loupe).toBeHidden();
});

test('Keine automatische Korrektur, solange der Finger aufliegt', async ({ page }) => {
  await open(page);
  const h = page.locator('.handle').nth(1); // zweiter von oben
  await h.scrollIntoViewIfNeeded();
  const b = (await h.boundingBox())!;
  const at = { clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, pointerId: 7, pointerType: 'touch', bubbles: true };
  const shape = () => page.locator('.handle').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')).join('|'));
  await h.dispatchEvent('pointerdown', at);
  await h.dispatchEvent('pointermove', { ...at, clientX: at.clientX + 25 });
  const held = await shape();
  await page.waitForTimeout(2000);
  expect(await shape()).toBe(held);
  await h.dispatchEvent('pointerup', at);
  await expect.poll(shape).not.toBe(held); // nach dem Loslassen darf korrigiert werden
});

test('Lupe springt nicht, wenn sich die Bewertung ändert', async ({ page }) => {
  await open(page);
  const h = page.locator('.handle').nth(1); // zweiter von oben
  await h.scrollIntoViewIfNeeded();
  const b = (await h.boundingBox())!;
  const at = { clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, pointerId: 7, pointerType: 'touch', bubbles: true };
  await h.dispatchEvent('pointerdown', at);
  const seen: { text: string; y: number }[] = [];
  for (const [dx, text] of [[0, /^ohne/], [60, /°/]] as const) {
    await h.dispatchEvent('pointermove', { ...at, clientX: at.clientX + dx });
    await expect(page.locator('.loupe-text')).toHaveText(text);
    seen.push({ text: (await page.locator('.loupe-text').textContent())!, y: (await page.locator('.loupe-glass').boundingBox())!.y });
  }
  expect(seen[1]!.text).not.toBe(seen[0]!.text);
  expect(seen[1]!.y).toBe(seen[0]!.y);
});

test('Zeichnen am Handy: Fläche reicht bis knapp unter den Boden, ganzer Strich zählt', async ({ page }, info) => {
  await open(page);
  const fig = page.locator('.editor-fig');
  const before = (await fig.boundingBox())!.height;
  await page.locator('[data-tool=draw]').click();
  await fig.scrollIntoViewIfNeeded();
  const f = (await fig.boundingBox())!;
  const base = await page.locator('.base-line').evaluate((l) => l.getBoundingClientRect().top);
  expect(f.height).toBeLessThan(before);
  expect(f.y + f.height - base).toBeLessThan(f.height * 0.18); // unter dem Boden nur noch das Maß
  await page.mouse.move(f.x + f.width * 0.65, base - 1); await page.mouse.down();
  await page.mouse.move(f.x + f.width * 0.8, f.y + f.height * 0.45, { steps: 12 });
  await page.mouse.move(f.x + f.width * 0.65, f.y + f.height * 0.12, { steps: 12 });
  await page.mouse.up();
  await expect(page.locator('.draw-actions')).toBeVisible();
  const stage = (await page.locator('#stage-draw').boundingBox())!;
  const ruhig = (await page.locator('.smooth-ends span').last().boundingBox())!;
  expect(ruhig.x + ruhig.width).toBeLessThanOrEqual(stage.x + stage.width);
  await page.screenshot({ path: info.outputPath('zeichnen.png') });
  await page.locator('[data-draw=done]').click();
  expect((await fig.boundingBox())!.height).toBe(before);
});

test('Farbe wählen: Auswahl bleibt offen, bis der Tipp angekommen ist', async ({ page }) => {
  await open(page);
  await page.locator('.colorpick summary').tap();
  const salbei = page.locator('.swatch-choice[title=Salbei]');
  await salbei.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
  await page.waitForTimeout(200); // am iPhone liegt der Klick erst nach diesem Moment
  await expect(page.locator('.colorpick')).toHaveAttribute('open', '');
  await salbei.tap();
  await expect(page.locator('input[name=color][value=salbei]')).toBeChecked();
  await expect(page.locator('.colorpick')).not.toHaveAttribute('open', '');
});
