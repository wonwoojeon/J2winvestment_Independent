import { expect, test } from '@playwright/test';

test.describe('Terminal shell layout', () => {
  test('desktop keeps the daily verse in normal document flow', async ({ page }, testInfo) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('floating-verse-ticker')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Google로 시작하기' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('landing-desktop.png'), fullPage: true, animations: 'disabled' });
  });

  test('mobile landing has no horizontal overflow', async ({ browser }, testInfo) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    });
    const page = await context.newPage();
    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByTestId('floating-verse-ticker')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('landing-mobile.png'), fullPage: true, animations: 'disabled' });
    await context.close();
  });
});
