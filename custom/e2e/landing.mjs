// End-to-end check of the start page and the library.
// Usage: CHROME=... PLAYWRIGHT=... node landing.mjs <portal-root-url> <document-link>
const { chromium } = await import(process.env.PLAYWRIGHT);
const [root, docLink] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME });
const ctx = await b.newContext({ viewport: { width: 1300, height: 850 }, permissions: ['clipboard-read', 'clipboard-write'] });
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
const heading = () => page.getByRole('heading', { name: 'Annotate a document' }).waitFor();
const openText = async (text, waitFor) => {
  await page.goto(root); await heading();
  await page.locator('#src').fill(text);
  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page.getByText(waitFor).waitFor(); await page.waitForTimeout(1500);
};
const exportAnnotations = async () => {
  await page.getByText('Options').click();
  await page.getByText('Export', { exact: true }).click();
  await page.getByRole('button', { name: /^Annotations/ }).click();
  await page.getByRole('button', { name: /Copy/ }).last().click();
};

// 1. paste, annotate, reload
await page.goto(root); await heading();
check('start page shows an agent prompt', (await page.locator('pre').innerText()).includes('zlib.compressobj'));
await openText('# Pasted\n\nParagraph from the paste box.\n', 'Paragraph from the paste box');
await page.mouse.click(822, 163);
await page.getByPlaceholder('Add a global comment...').fill('pasted doc comment');
await page.getByRole('button', { name: 'Add', exact: true }).click();
await page.waitForTimeout(1200);
await page.reload();
await page.getByText('Paragraph from the paste box').waitFor(); await page.waitForTimeout(1500);
check('pasted document and its comment survive a reload', (await page.locator('body').innerText()).includes('pasted doc comment'));

// 2. a link opens a second document; the library lists both
await page.getByText('Open another').click(); await heading();
await page.locator('#src').fill(docLink);
await page.getByRole('button', { name: 'Open', exact: true }).click();
await page.getByText('First paragraph').waitFor(); await page.waitForTimeout(1500);
await page.getByText('Open another').click(); await heading();
const list = await page.getByRole('region', { name: 'Your documents' }).innerText();
check('library lists the pasted and the linked document', list.includes('Pasted') && list.includes('Big report'));
check('library shows the annotation count', list.includes('1 annotation'));

// 3. reopening from the library restores annotations
await page.getByRole('button', { name: /Pasted/ }).first().click();
await page.getByText('Paragraph from the paste box').waitFor(); await page.waitForTimeout(1500);
check('reopened entry has its comment', (await page.locator('body').innerText()).includes('pasted doc comment'));

// 4. exporting marks it; Cancel keeps it
await exportAnnotations();
await page.getByRole('button', { name: 'Clear', exact: true }).waitFor({ timeout: 5000 }).catch(() => {});
check('after the first copy the dialog offers Keep and Clear in the page', await page.getByRole('button', { name: 'Clear', exact: true }).isVisible());
await page.getByRole('button', { name: 'Keep', exact: true }).click();
await page.goto(root); await heading();
check('exported entry is marked and kept (Keep)', (await page.getByRole('region', { name: 'Your documents' }).innerText()).includes('exported'));

// 5. exporting a second document and accepting clears it
await openText('# Throwaway\n\nTemporary words.\n', 'Temporary words');
await exportAnnotations();
await page.getByRole('button', { name: 'Clear', exact: true }).click();
await heading();
const after = await page.getByRole('region', { name: 'Your documents' }).innerText();
check('Clear removes the saved copy', !after.includes('Throwaway'));

// 6. manual delete asks first
await page.getByRole('button', { name: /Remove Big report/ }).click();
check('remove asks inside the page first', await page.getByRole('group', { name: /Confirm removing Big report/ }).isVisible());
await page.getByRole('group', { name: /Confirm removing Big report/ }).getByRole('button', { name: 'Remove', exact: true }).click();
check('manual remove works', !(await page.getByRole('region', { name: 'Your documents' }).innerText()).includes('Big report'));

// 7. ?url= form, and a Drive link is explained with a clickable link
await page.goto(root + '?url=' + encodeURIComponent(docLink));
await page.getByText('First paragraph').waitFor();
check('?url= opens a document', true);
await page.goto(root); await heading();
await page.locator('#src').fill('https://drive.google.com/file/d/abc/view');
await page.getByRole('button', { name: 'Open', exact: true }).click();
check('a Drive link gets an explanation with a clickable link', await page.getByRole('alert').getByRole('link').isVisible());
await b.close();
process.exit(failed ? 1 : 0);
