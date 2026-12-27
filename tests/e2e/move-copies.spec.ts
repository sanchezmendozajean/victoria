import { expect, test } from '@playwright/test';
import path from 'node:path';
import { launchApp } from './launch';

test('Mover with Duplicar previews every copy count, even or odd', async () => {
  const ctx = await launchApp();
  const { page } = ctx;
  await ctx.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, path.join(__dirname, '../../samples/demo.vict'));
  await page.keyboard.press('Control+o');
  await page.waitForTimeout(800);
  await page.keyboard.press('Control+a');
  const read = async () => Number.parseFloat((await page.getByTestId('field-x').inputValue()).replace(',', '.'));
  const x0 = await read();
  await page.keyboard.press('Enter');
  await page.getByTestId('move-h').fill('20');
  await page.getByTestId('move-h').press('Tab');
  await page.getByTestId('transform-duplicate').check();
  let step = 0;
  for (const n of [1, 2, 3, 4]) {
    await page.getByTestId('transform-copies').fill(String(n));
    await page.getByTestId('transform-copies').press('Tab');
    await page.waitForTimeout(200);
    // The last copy is selected: it sits n steps from the original.
    const x = await read();
    if (n === 1) step = x - x0;
    expect(step, 'preview moved').toBeGreaterThan(0.1);
    expect(x - x0, `copies=${n}`).toBeCloseTo(n * step, 2);
  }
  await ctx.app.close();
});

test('Mover: the angle set first is kept when the distance is typed afterwards', async () => {
  const ctx = await launchApp();
  const { page } = ctx;
  await ctx.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, path.join(__dirname, '../../samples/demo.vict'));
  await page.keyboard.press('Control+o');
  await page.waitForTimeout(800);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Enter');
  await page.getByTestId('move-angle').fill('90');
  await page.getByTestId('move-angle').press('Tab');
  await expect(page.getByTestId('move-angle')).toHaveValue(/^90/);
  await page.getByTestId('move-distance').fill('20');
  await page.getByTestId('move-distance').press('Tab');
  await expect(page.getByTestId('move-h')).toHaveValue(/^0/);
  await expect(page.getByTestId('move-v')).toHaveValue(/^-20/);
  await ctx.app.close();
});

test('Mover: Rotación turns the selection about its centre', async () => {
  const ctx = await launchApp();
  const { page } = ctx;
  await ctx.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, path.join(__dirname, '../../samples/demo.vict'));
  await page.keyboard.press('Control+o');
  await page.waitForTimeout(800);
  await page.keyboard.press('Control+a');
  const read = async (id: string) => Number.parseFloat((await page.getByTestId(id).inputValue()).replace(',', '.'));
  const [w, h] = [await read('field-w'), await read('field-h')];
  await page.keyboard.press('Enter');
  await page.getByTestId('move-rotation').fill('90');
  await page.getByTestId('move-rotation').press('Tab');
  await page.getByTestId('transform-ok').click();
  await expect(page.getByTestId('transform-dialog')).toHaveCount(0);
  expect(await read('field-w')).toBeCloseTo(h, 1);
  expect(await read('field-h')).toBeCloseTo(w, 1);
  await ctx.app.close();
});

test('Mover: Space presses the focused button', async () => {
  const ctx = await launchApp();
  const { page } = ctx;
  await ctx.app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, path.join(__dirname, '../../samples/demo.vict'));
  await page.keyboard.press('Control+o');
  await page.waitForTimeout(800);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Enter');
  await page.getByTestId('transform-ok').focus();
  await page.keyboard.press(' ');
  await expect(page.getByTestId('transform-dialog')).toHaveCount(0);
  await ctx.app.close();
});
