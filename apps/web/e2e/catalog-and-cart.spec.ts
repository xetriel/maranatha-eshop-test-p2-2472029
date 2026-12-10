import { expect, test } from '@playwright/test';
import { gotoReady, waitForHydration } from './helpers';

test.describe('Katalog & Cart', () => {
	test('home dan halaman produk menampilkan kartu produk (SSR)', async ({ page, request }) => {
		// Verifikasi HTML SSR dari server sudah memuat konten produk sebelum JS jalan
		const homeHtml = await (await request.get('/')).text();
		expect(homeHtml).toContain('Produk Terbaru');
		expect(homeHtml).toContain('/products/');

		const productsHtml = await (await request.get('/products')).text();
		expect(productsHtml).toContain('Semua Produk');
		expect(productsHtml).toContain('/products/');

		// Verifikasi tampilan di browser
		await gotoReady(page, '/');
		await expect(page.getByRole('heading', { name: 'Produk Terbaru' })).toBeVisible();
		const homeCards = page.locator('main a[href^="/products/"]');
		expect(await homeCards.count()).toBeGreaterThan(0);
		await expect(homeCards.first()).toContainText('Rp');

		await page.getByRole('link', { name: 'Produk', exact: true }).click();
		await expect(page).toHaveURL(/\/products$/);
		await expect(page.getByRole('heading', { name: 'Semua Produk' })).toBeVisible();
		const productCards = page.locator('main a[href^="/products/"]');
		expect(await productCards.count()).toBeGreaterThan(0);
		await expect(productCards.first()).toContainText('Rp');
	});

	test('tambah ke cart menambah badge dan qty tersimpan setelah reload', async ({ page }) => {
		await gotoReady(page, '/products');

		const firstCard = page.locator('main a[href^="/products/"]').first();
		const productName = (await firstCard.locator('h3').textContent())?.trim() ?? '';
		expect(productName.length).toBeGreaterThan(0);

		await firstCard.click();
		await expect(page).toHaveURL(/\/products\/\d+$/);

		const qtyInput = page.getByLabel('Jumlah');
		await qtyInput.fill('2');
		await page.getByRole('button', { name: 'Tambah ke Cart' }).click();

		const badge = page.getByTestId('cart-badge');
		await expect(badge).toBeVisible();
		await expect(badge).toHaveText('2');

		// Reload halaman — qty harus tetap tersimpan di localStorage
		await page.reload();
		await waitForHydration(page);
		await expect(badge).toBeVisible();
		await expect(badge).toHaveText('2');

		// Buka halaman cart — produk & qty harus sesuai
		await page.getByRole('link', { name: /Cart/ }).click();
		await expect(page).toHaveURL(/\/cart$/);
		await expect(page.getByText(productName)).toBeVisible();
		await expect(page.locator('input[type="number"]').first()).toHaveValue('2');
	});
});
