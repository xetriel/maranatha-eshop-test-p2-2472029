import { expect, test } from '@playwright/test';
import { gotoReady } from './helpers';

test.describe('Autentikasi Member', () => {
	test('register member, logout, login kembali, lalu logout', async ({ page }) => {
		const uniqueEmail = `member-${Date.now()}@maranatha.test`;
		const name = 'Budi E2E';
		const password = 'password123';

		// Register
		await gotoReady(page, '/register');
		await page.getByLabel('Nama').fill(name);
		await page.getByLabel('Email').fill(uniqueEmail);
		await page.getByLabel(/Password/).fill(password);
		await page.getByRole('button', { name: 'Daftar' }).click();

		await expect(page).toHaveURL(/\/$/);
		const nav = page.locator('header nav');
		await expect(nav.getByText(name)).toBeVisible();
		await expect(nav.getByRole('button', { name: 'Logout' })).toBeVisible();

		// Logout setelah register
		await nav.getByRole('button', { name: 'Logout' }).click();
		await expect(nav.getByRole('link', { name: 'Login' })).toBeVisible();
		await expect(nav.getByText(name)).toHaveCount(0);

		// Login kembali dengan akun yang baru dibuat
		await nav.getByRole('link', { name: 'Login' }).click();
		await expect(page).toHaveURL(/\/login$/);
		await page.getByLabel('Email').fill(uniqueEmail);
		await page.getByLabel('Password').fill(password);
		await page.getByRole('button', { name: 'Login' }).click();

		await expect(page).toHaveURL(/\/$/);
		await expect(nav.getByText(name)).toBeVisible();
		await expect(nav.getByRole('button', { name: 'Logout' })).toBeVisible();

		// Logout akhir
		await nav.getByRole('button', { name: 'Logout' }).click();
		await expect(nav.getByRole('link', { name: 'Login' })).toBeVisible();
	});
});
