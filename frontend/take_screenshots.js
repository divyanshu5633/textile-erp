import { chromium } from '@playwright/test';
import path from 'path';

const outDir = 'C:/Users/Hp/.gemini/antigravity-ide/brain/0e6bf816-d5c8-4119-b136-57ff8ce0a41a';

async function capture() {
  const browser = await chromium.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true
  });

  // Helper to log in
  async function login(page) {
    await page.goto('http://localhost:5173/login', { waitUntil: 'networkidle' });
    const emailInput = await page.$('input[type="email"], #email, .form-input');
    if (emailInput) {
      const submitBtn = await page.$('button[type="submit"], #login-btn');
      if (submitBtn) {
        await submitBtn.click();
        await page.waitForTimeout(1000);
      }
    }
  }

  // 1. Desktop (1440 x 900)
  const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const desktopPage = await desktopCtx.newPage();
  await login(desktopPage);
  await desktopPage.goto('http://localhost:5173/transactions/sale', { waitUntil: 'networkidle' });
  await desktopPage.screenshot({ path: path.join(outDir, 'desktop_1440px_sale_entry.png'), fullPage: false });

  await desktopPage.goto('http://localhost:5173/reports/trial-balance', { waitUntil: 'networkidle' });
  await desktopPage.screenshot({ path: path.join(outDir, 'desktop_1440px_trial_balance.png'), fullPage: false });
  await desktopCtx.close();
  console.log('Desktop screenshots saved!');

  // 2. Tablet (768 x 1024)
  const tabletCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
  const tabletPage = await tabletCtx.newPage();
  await login(tabletPage);
  await tabletPage.goto('http://localhost:5173/transactions/sale', { waitUntil: 'networkidle' });
  await tabletPage.screenshot({ path: path.join(outDir, 'tablet_768px_sale_entry.png'), fullPage: false });

  // Open drawer menu on tablet
  const menuBtn = await tabletPage.$('#mobile-menu-toggle');
  if (menuBtn) {
    await menuBtn.click();
    await tabletPage.waitForTimeout(400);
    await tabletPage.screenshot({ path: path.join(outDir, 'tablet_768px_drawer_open.png'), fullPage: false });
  }
  await tabletCtx.close();
  console.log('Tablet screenshots saved!');

  // 3. Mobile Phone (375 x 812)
  const mobileCtx = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const mobilePage = await mobileCtx.newPage();
  await login(mobilePage);
  await mobilePage.goto('http://localhost:5173/transactions/sale', { waitUntil: 'networkidle' });
  await mobilePage.screenshot({ path: path.join(outDir, 'mobile_375px_sale_entry.png'), fullPage: false });

  await mobilePage.goto('http://localhost:5173/reports/trial-balance', { waitUntil: 'networkidle' });
  await mobilePage.screenshot({ path: path.join(outDir, 'mobile_375px_trial_balance.png'), fullPage: false });
  await mobileCtx.close();
  console.log('Mobile screenshots saved!');

  await browser.close();
  console.log('ALL AUTHENTICATED SCREENSHOTS CAPTURED SUCCESSFULLY!');
}

capture().catch(err => {
  console.error('Capture error:', err);
  process.exit(1);
});
