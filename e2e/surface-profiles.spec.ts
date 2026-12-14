// A8: Schritt 5 „Oberfläche“ und Profil-Downloads in Schritt 7 (axe, Tastatur, 48 px, 320 px / 200 % Zoom, A6/A7).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'];
async function axe(page: Page) {
  const r = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
}

test.describe('A8 Oberfläche & Druckprofile', () => {
  test('Schritt 5: gemeinsame Radiogruppe, dekorative SVGs, ausgeblendete Regler bei glatt, aria-valuetext & axe', async ({ page }) => {
    await open(page);
    const group = page.getByRole('radiogroup', { name: /Oberfläche.*Oberflächenstruktur der Außenwand/ });
    await expect(group).toBeVisible();
    const radios = group.locator('input[type=radio][name=surface]');
    await expect(radios).toHaveCount(13);
    await expect(group.locator('[role=radiogroup]')).toHaveCount(0); // keine verschachtelten radiogroups

    // Dekorative SVGs tragen aria-hidden="true"
    const unhiddenSvg = await group.locator('svg:not([aria-hidden="true"])').count();
    expect(unhiddenSvg).toBe(0);

    // Bei glatt sind Tiefe/Dichte ausgeblendet
    await expect(page.locator('.surf-controls')).toBeHidden();
    expect(await axe(page)).toEqual([]);

    // Per Tastatur ein Muster wählen -> Regler erscheinen mit aria-valuetext
    const glattRadio = radios.first();
    await glattRadio.focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(400);
    await expect(page.locator('.surf-controls')).toBeVisible();
    await expect(page.locator('#f-surf\\.depth')).toHaveAttribute('aria-valuetext', /Millimeter/);
    await expect(page.locator('#f-surf\\.density')).toHaveAttribute('aria-valuetext', /Wiederholungen/);
    expect(await axe(page)).toEqual([]);
  });

  test('Schritt 7: Profil-Downloads per Tastatur, aria-describedby, Statusmeldung, ABS-Warnung & axe', async ({ page }) => {
    await open(page);
    const dlGroup = page.locator('.profile-downloads');
    await expect(dlGroup).toHaveAttribute('aria-describedby', 'prof-dl-hint');

    for (const [act, pattern] of [
      ['dl-proc-020', /vasenwerkstatt-effizient-020mm\.process\.json$/],
      ['dl-proc-016', /vasenwerkstatt-feine-muster-016mm\.process\.json$/],
      ['dl-filament', /vasenwerkstatt-anycubic-pla\.filament\.json$/],
    ] as const) {
      const btn = page.locator(`[data-act="${act}"]`);
      await btn.focus();
      const dl = page.waitForEvent('download');
      await page.keyboard.press('Enter');
      const file = await dl;
      expect(file.suggestedFilename()).toMatch(pattern);
      await expect(page.locator('#prof-dl-status')).toContainText('heruntergeladen');
    }

    // ABS/ASA: kein Filamentprofil, sondern Warnhinweis mit PETG-Alternative
    await page.locator('input[name=material][value=abs]').check({ force: true });
    await page.waitForTimeout(300);
    await expect(page.locator('[data-act="dl-filament"]')).toHaveCount(0);
    await expect(dlGroup).toContainText(/P E T G|PETG/);
    expect(await axe(page)).toEqual([]);
  });

  test('Klickflächen ≥ 48 px, kein Überlauf bei 320 px und 200 % Zoom (mit aktivem Muster)', async ({ page }) => {
    await open(page);
    await page.locator('input[name=surface][value=kawung]').check({ force: true });
    await page.waitForTimeout(600);

    for (const [w, h] of [[320, 640], [640, 400]] as const) {
      await page.setViewportSize({ width: w, height: h });
      const check = await page.evaluate(() => {
        const sw = document.documentElement.scrollWidth;
        const iw = innerWidth;
        const small = [...document.querySelectorAll<HTMLElement>('.surfaces label.choice, .profile-downloads .btn')].filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && (r.height < 47.5 || r.width < 47.5);
        }).map((el) => `${el.className}: ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`);
        return { sw, iw, small };
      });
      expect(check.sw, `overflow at ${w}px`).toBeLessThanOrEqual(check.iw);
      expect(check.small, `small targets at ${w}px`).toEqual([]);
    }
  });
});
