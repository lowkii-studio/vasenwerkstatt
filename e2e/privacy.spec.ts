// A6 (keine Dritten, kein Browser-Speicher) und A7 (kein Entwickler-Jargon)
import { expect, test } from '@playwright/test';
import { open } from './helpers';

test('A6: nur eigene Requests, Speicher und Cookies bleiben leer', async ({ page, context, baseURL }) => {
  const urls: string[] = [];
  page.on('request', (r) => urls.push(r.url()));
  await open(page);
  await page.locator('input[name=pattern][value=welle]').check({ force: true });
  await page.locator('input[name=purpose][value=schnittblumen]').check({ force: true });
  await page.locator('.colorpick summary').click();
  await page.locator('.swatch-choice[title=Salbei]').click();
  const dl = page.waitForEvent('download'); await page.locator('[data-act=save-draft]').click(); await dl;
  await page.waitForTimeout(1500);
  const own = new URL("./", baseURL).href;
  const foreign = urls.filter((u) => !u.startsWith(own) && !/^(data:|blob:)/.test(u));
  expect(foreign).toEqual([]);
  const store = await page.evaluate(async () => ({ ls: localStorage.length, ss: sessionStorage.length, cookie: document.cookie, idb: (await indexedDB.databases()).length }));
  expect(store).toEqual({ ls: 0, ss: 0, cookie: '', idb: 0 });
  expect(await context.cookies()).toEqual([]);
});

const JARGON = /\b(mesh|vertex|vertices|parameter|manifold|watertight|json|hash|undefined|NaN|null|exception|zod|stacktrace|bug|debug|api|cdn|webgl|three\.?js|tessellat\w*)\b/i;
test('A7: kein Entwickler-Jargon in den sichtbaren Texten', async ({ page }) => {
  await open(page);
  const grab = async () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('body *')]
    .filter((e) => !e.children.length && e.textContent!.trim() && getComputedStyle(e).display !== 'none' && !e.closest('script, style')).map((e) => e.textContent!.trim()).concat([...document.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label')!)));
  const texts = new Set<string>();
  for (const step of [
    async () => {},
    async () => page.locator('[data-tool=draw]').click(),
    async () => page.locator('[data-tool=twist]').click(),
    async () => page.locator('input[name=purpose][value=orchidee]').check({ force: true }),
    async () => page.locator('input[name=surface][value=kawung]').check({ force: true }),
    async () => page.locator('input[name=material][value=abs]').check({ force: true }),
    async () => page.locator('details.precise summary').first().click(),
  ]) {
    await step(); await page.waitForTimeout(1200);
    (await grab()).forEach((t) => texts.add(t));
  }
  const bad = [...texts].filter((t) => JARGON.test(t));
  expect(bad).toEqual([]);
});
