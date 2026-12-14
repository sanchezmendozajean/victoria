import { expect, test } from '@playwright/test';
import path from 'node:path';
import { launchApp } from './launch';

test('Enter on a selection opens the Mover dialog and keeps it open', async () => {
  const ctx = await launchApp();
  const { page } = ctx;
  await ctx.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, path.join(__dirname, '../../samples/demo.vict'));
  await page.keyboard.press('Control+o');
  await page.waitForTimeout(800);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await expect(page.getByTestId('transform-dialog')).toBeVisible();
  await expect(page.getByTestId('move-h')).toBeFocused();
  await ctx.app.close();
});
