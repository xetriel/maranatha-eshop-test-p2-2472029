import { expect, type Page } from '@playwright/test';

/**
 * Navigasi ke path dan tunggu Svelte selesai hydrate di client.
 * Di +layout.svelte, link "Login" atau tombol "Logout" baru muncul setelah
 * $effect client menjalankan member.refresh(), sehingga menjadi penanda
 * hydration yang andal tanpa mengandalkan internal app.
 */
export async function gotoReady(page: Page, path: string) {
	await page.goto(path);
	await waitForHydration(page);
}

export async function waitForHydration(page: Page) {
	await expect(
		page.locator('header nav a[href="/login"], header nav button:has-text("Logout")')
	).toBeVisible();
}
