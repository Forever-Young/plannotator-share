// End-to-end check: a link straight to an image or a PDF opens it read-only, pasted or typed into the address.
// Usage: CHROME=... PLAYWRIGHT=... node single.mjs <portal-root-url> <image-path-on-portal> <pdf-path-on-portal> <image-url-to-paste>
const { chromium } = await import(process.env.PLAYWRIGHT);
const [root, imgPath, pdfPath, imgUrl] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME });
const page = await (await b.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };
await page.goto(root + imgPath);
await page.locator('img').first().waitFor(); await page.waitForTimeout(800);
check('image path shows the image', await page.locator('img').first().evaluate((i) => i.naturalWidth > 0));
await page.goto(root + pdfPath); await page.waitForTimeout(800);
check('pdf path shows a frame', (await page.locator('iframe').count()) === 1);
await page.goto(root);
await page.locator('#src').fill(imgUrl);
await page.getByRole('button', { name: 'Open', exact: true }).click();
await page.locator('img').first().waitFor(); await page.waitForTimeout(800);
check('pasting an image link on the start page shows the image', await page.locator('img').first().evaluate((i) => i.naturalWidth > 0));
await b.close();
process.exit(failed ? 1 : 0);
