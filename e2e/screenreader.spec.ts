// Funde aus dem VoiceOver-Test vom 08.12.2026, soweit maschinell prüfbar.
import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('Rückgängig und Wiederholen sind per Tab erreichbar, auch ohne Verlauf', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab');
  await expect(page.locator('[data-act=undo]')).toBeFocused();
  await expect(page.locator('[data-act=undo]')).toHaveAttribute('aria-disabled', 'true');
});

test('Punkte folgen von oben nach unten', async ({ page }) => {
  await open(page);
  const labels = await page.locator('.handle').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')!));
  expect(labels[0]).toContain('Rand');
  expect(labels.at(-1)).toContain('Boden');
});

test('Zu steile Stelle wird am Punkt angesagt', async ({ page }) => {
  await open(page);
  const h = page.locator('.handle').nth(1);
  await h.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await expect(page.locator('.point-live')).toContainText('Stützen nötig');
});

test('Schritt wählen setzt den Fokus in den Inhalt; Profil führt zu den Punkten', async ({ page }) => {
  await open(page);
  await page.locator('.steps a', { hasText: 'Profil' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#h-2')).toBeFocused();
  await expect(page.locator('#h-2')).toHaveAttribute('aria-describedby', 'lead-h-2');
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAccessibleName(/Links in der Vorschau formst du/);
  await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
  await expect(page.locator('.handle').first()).toBeFocused();
});

test('Auswahlgruppen nennen Überschrift und Frage', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('radiogroup', { name: /Wofür\? Was soll die Vase können\?/ })).toBeVisible();
});

test('„Datei laden“ ist ein Knopf und öffnet die Dateiauswahl', async ({ page }) => {
  await open(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Datei laden' }).focus();
  await page.keyboard.press('Enter');
  await chooser;
});

test('Legende steht vor den Knöpfen der Vorschau', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => !!(document.querySelector('#view3d-legend')!.compareDocumentPosition(document.querySelector('.view3d-bar')!) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
});

test('Anleitung und Prüfergebnis sind per Tab erreichbare Blöcke mit vollem Text', async ({ page }) => {
  await open(page);
  const names: string[] = [];
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const f = page.locator(':focus');
    const cls = await f.getAttribute('class');
    if (cls === 'guide') {
      await expect(f).toHaveAccessibleName(/Ziehe die Punkte.*Pfeil hoch und runter.*3D-Seite/);
      expect((await f.boundingBox())!.height).toBeGreaterThan(40); // bei Fokus sichtbar
      names.push('guide');
    }
    if (cls === 'result') { await expect(f).toHaveAccessibleName(/150 mm hoch.*ml.*Steht sicher.*Stützen/); names.push('result'); break; }
  }
  expect(names).toEqual(['guide', 'result']);
});

test('Druckangaben sind ein Block per Tab, Materialkürzel werden buchstabiert', async ({ page }) => {
  await open(page);
  const block = page.locator('#sheet .read', { has: page.locator('.summary') });
  await expect(block).toHaveAttribute('tabindex', '0');
  await expect(block).toHaveAccessibleName(/Drucken & Herunterladen.*Außenmaße.*mm.*Fassungsvermögen.*Filament.*P L A/);
  await expect(page.getByRole('radio', { name: 'P L A', exact: true })).toBeChecked();
  await block.focus();
  await page.keyboard.press('Tab');
  await expect(page.locator(':focus')).toHaveAttribute('name', 'material');
});
