// End-to-end check of the Export dialog: a short link for small documents, plain text for big ones, no outside requests.
// Usage: CHROME=... PLAYWRIGHT=... node export.mjs <portal-root-url>
const { chromium } = await import(process.env.PLAYWRIGHT);
const root = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.CHROME });
const ctx = await b.newContext({ viewport: { width: 1300, height: 850 }, permissions: ['clipboard-read', 'clipboard-write'] });
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };
const origin = new URL(root).origin;
const outside = [];
const open = async (text, waitFor) => {
  const page = await ctx.newPage();
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(root);
  await page.locator('#src').fill(text);
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByText(waitFor).waitFor(); await page.waitForTimeout(1500);
  return page;
};
const openExport = async (page) => { await page.getByText('Options').click(); await page.getByText('Export', { exact: true }).click(); await page.waitForTimeout(800); };

// small document: Share tab has a link on this site
let page = await open('# Small\n\nShort text.\n', 'Short text');
await openExport(page);
let values = await page.locator('textarea').evaluateAll((els) => els.map((e) => e.value));
check('small document: the link is on this site', values.some((v) => v.startsWith(origin + '/#')));
check('small document: no short-link button', (await page.getByText('Create short link').count()) === 0);
await page.close();

// big document: no link, the annotations text is offered
const big = '# Big\n\nBig text.\n\n' + Array.from({ length: 400 }, (_, i) => `Line ${i} ${Math.random().toString(36).slice(2)} ${Math.random().toString(36).slice(2)}`).join('\n\n');
page = await open(big, 'Big text');
await openExport(page);
check('big document: opens on the Annotations tab', await page.getByRole('button', { name: /Copy/ }).last().isVisible());
await page.getByRole('button', { name: /^Share/ }).click(); await page.waitForTimeout(500);
const dialog = await page.locator('.fixed.inset-0').last().innerText();
check('big document: Share explains it is too long', dialog.includes('too long for most messaging apps'));
values = await page.locator('textarea').evaluateAll((els) => els.map((e) => e.value));
check('big document: no link is offered', !values.some((v) => v.startsWith(origin + '/#')));
await page.getByRole('button', { name: 'Open Annotations' }).click();
check('big document: Open Annotations switches tab', await page.getByRole('button', { name: /Copy/ }).last().isVisible());
await page.close();

check('no request left this site', outside.length === 0);
if (outside.length) console.log(outside.slice(0, 5));
await b.close();
process.exit(failed ? 1 : 0);
