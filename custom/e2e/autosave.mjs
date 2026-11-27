// End-to-end check: load a document from a source URL, add a global comment, reload, comment must come back.
// Usage: CHROME=<headless shell> PLAYWRIGHT=<path to playwright-core index.mjs> node autosave.mjs <portal-url>
const { chromium } = await import(process.env.PLAYWRIGHT);
const url = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.CHROME });
const page = await b.newPage({ viewport: { width: 1300, height: 850 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(url);
await page.getByText(process.env.WAITTEXT || 'First paragraph').waitFor();
await page.waitForTimeout(1500);
await page.mouse.click(822, 163); // the page-level (global) Comment button
await page.getByPlaceholder('Add a global comment...').fill('autosave check comment');
await page.getByRole('button', { name: 'Add', exact: true }).click();
await page.waitForTimeout(1200);
const before = await page.locator('body').innerText();
console.log('comment visible before reload:', before.includes('autosave check comment'));
await page.reload();
await page.getByText(process.env.WAITTEXT || 'First paragraph').waitFor();
await page.waitForTimeout(1500);
const after = await page.locator('body').innerText();
console.log('comment visible after reload:', after.includes('autosave check comment'));
if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2 });
await b.close();
process.exit(after.includes('autosave check comment') ? 0 : 1);
