import { expect, test } from '@playwright/test';
import { axeViolations } from './axe';

test('join page loads and has no axe violations', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Join or create a room');
  expect(await axeViolations(page)).toEqual([]);
  expect(errors).toEqual([]);
});
