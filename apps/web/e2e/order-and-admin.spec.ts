import { expect, test, type Page } from '@playwright/test';
import { gotoReady } from './helpers';

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'admin123';

async function createOrderViaUI(page: Page): Promise<string> {
	await gotoReady(page, '/products');
	await page.locator('main a[href^="/products/"]').first().click();
	await expect(page).toHaveURL(/\/products\/\d+$/);

	await page.getByRole('button', { name: 'Tambah ke Cart' }).click();
	await expect(page.getByTestId('cart-badge')).toHaveText('1');

	await page.getByRole('link', { name: /Cart/ }).click();
	await expect(page).toHaveURL(/\/cart$/);
	await page.getByRole('link', { name: 'Lanjut ke Checkout' }).click();
	await expect(page).toHaveURL(/\/checkout$/);

	await page.getByLabel('Nama').fill('Pembeli E2E');
	await page.getByLabel('Email').fill('pembeli.e2e@maranatha.test');
	await page.getByLabel('Telepon').fill('081234567890');
	await page.getByLabel('Alamat Pengiriman').fill('Jl. Surya Sumantri No. 65, Bandung');
	await page.getByRole('button', { name: 'Buat Pesanan' }).click();

	await expect(page).toHaveURL(/\/order\/ORD-[A-Z0-9]+$/);
	const match = page.url().match(/\/order\/(ORD-[A-Z0-9]+)$/);
	expect(match).not.toBeNull();
	return match![1]!;
}

test.describe('Checkout & Admin Approve', () => {
	test('checkout order redirect ke /order/:code dengan status pending dan instruksi transfer', async ({
		page
	}) => {
		const orderCode = await createOrderViaUI(page);

		await expect(page.getByRole('heading', { name: `Pesanan ${orderCode}` })).toBeVisible();
		await expect(page.getByText('Menunggu Pembayaran')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Instruksi Pembayaran' })).toBeVisible();
		await expect(page.getByText(/Transfer/)).toBeVisible();
		await expect(page.getByTestId('cart-badge')).toHaveCount(0);
	});

	test('login admin lalu approve order mengubah status halaman order menjadi paid', async ({
		page
	}) => {
		const orderCode = await createOrderViaUI(page);
		await expect(page.getByText('Menunggu Pembayaran')).toBeVisible();

		await gotoReady(page, '/admin');
		await page.getByLabel('Password Admin').fill(ADMIN_PASSWORD);
		await page.getByRole('button', { name: 'Masuk' }).click();

		const orderRow = page.locator('div.p-4', { hasText: orderCode });
		await expect(orderRow).toBeVisible();
		await orderRow.getByRole('button', { name: 'Approve' }).click();
		await expect(orderRow).toHaveCount(0);

		await gotoReady(page, `/order/${orderCode}`);
		await expect(page.getByText('Sudah Dibayar')).toBeVisible();
		await expect(page.getByText(/Pembayaran diterima/)).toBeVisible();
	});
});
