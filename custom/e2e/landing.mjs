// End-to-end check of the start page: paste text, open it, annotate, reload; then paste a link.
// Usage: CHROME=... PLAYWRIGHT=... node landing.mjs <portal-root-url> <document-link>
const { chromium } = await import(process.env.PLAYWRIGHT);
const [root, docLink] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME });
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };

// 1. paste text
let page = await b.newPage({ viewport: { width: 1300, height: 850 } });
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await page.goto(root);
await page.getByRole('heading', { name: 'Annotate a document' }).waitFor();
check('landing shows an agent prompt', (await page.locator('pre').innerText()).includes('zlib.compressobj'));
await page.locator('#src').fill('# Pasted\n\nParagraph from the paste box.\n');
await page.getByRole('button', { name: 'Open', exact: true }).click();
await page.getByText('Paragraph from the paste box').waitFor();
await page.waitForTimeout(1500);
await page.mouse.click(822, 163);
await page.getByPlaceholder('Add a global comment...').fill('pasted doc comment');
await page.getByRole('button', { name: 'Add', exact: true }).click();
await page.waitForTimeout(1200);
await page.reload();
await page.getByText('Paragraph from the paste box').waitFor();
await page.waitForTimeout(1500);
check('pasted document and its comment survive a reload', (await page.locator('body').innerText()).includes('pasted doc comment'));

// 2. "Open another" returns to the start page; a link opens the remote document
await page.getByText('Open another').click();
await page.getByRole('heading', { name: 'Annotate a document' }).waitFor();
await page.locator('#src').fill(docLink);
await page.getByRole('button', { name: 'Open', exact: true }).click();
await page.getByText('First paragraph').waitFor();
check('a pasted link opens the remote document', true);

// 3. a Google Drive link is explained, not fetched
await page.goto(root + '?new');
await page.locator('#src').fill('https://drive.google.com/file/d/abc/view');
await page.getByRole('button', { name: 'Open', exact: true }).click();
check('a Drive link gets an explanation', await page.getByRole('alert').isVisible());
await b.close();
process.exit(failed ? 1 : 0);
