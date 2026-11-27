// End-to-end check of the notes-only link: for a document opened from a link it reopens the document with the
// notes on it, in a fresh browser; for pasted text it explains there is no document.
// Usage: CHROME=... PLAYWRIGHT=... node answers.mjs <portal-root-url> <document-path-on-portal> <text on that document>
const { chromium } = await import(process.env.PLAYWRIGHT);
const [root, docPath, docText] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME });
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };
const answersLinkOf = async (page) => {
  await page.getByText('Options').click(); await page.getByText('Export', { exact: true }).click(); await page.waitForTimeout(1000);
  const values = await page.locator('textarea').evaluateAll((els) => els.map((e) => e.value));
  return values.find((v) => v.includes('/#'));
};
const comment = async (page, text) => {
  await page.mouse.click(822, 163);
  await page.getByPlaceholder('Add a global comment...').fill(text);
  await page.getByRole('button', { name: 'Add', exact: true }).click(); await page.waitForTimeout(800);
};

// reviewer: opens a document from a link and comments
const reviewer = await (await b.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
await reviewer.goto(root + docPath);
await reviewer.getByText(docText).waitFor(); await reviewer.waitForTimeout(1500);
await comment(reviewer, 'answers-only comment');
const link = await answersLinkOf(reviewer);
check('the dialog offers a notes-only link', !!link);
check('the link is short', !!link && link.length < 600);
console.log('    length', link && link.length);

// sender: a fresh browser opens the link and gets the document with the notes
const sender = await (await b.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
sender.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await sender.goto(link);
await sender.getByText(docText).waitFor();
await sender.waitForTimeout(1500);
check('the link reopens the document with the notes on it', (await sender.locator('body').innerText()).includes('answers-only comment'));

// pasted text has no address: the link explains instead of showing nothing
const p2 = await (await b.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
await p2.goto(root);
await p2.locator('#src').fill('# Pasted\n\nPasted words.\n');
await p2.getByRole('button', { name: 'Open', exact: true }).click();
await p2.getByText('Pasted words').waitFor(); await p2.waitForTimeout(1500);
await comment(p2, 'pasted note');
const link2 = await answersLinkOf(p2);
const p3 = await (await b.newContext({ viewport: { width: 1300, height: 850 } })).newPage();
await p3.goto(link2); await p3.waitForTimeout(2500);
check('a notes-only link without a document says so', (await p3.locator('body').innerText()).includes('review notes only'));
console.log('LINK2 ' + link2);
await b.close();
process.exit(failed ? 1 : 0);
