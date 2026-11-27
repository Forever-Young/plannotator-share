// End-to-end check that settings which need a backend are not offered.
// Usage: CHROME=... PLAYWRIGHT=... node settings.mjs <portal-root-url> <document-path-on-portal> <text on that document>
const { chromium } = await import(process.env.PLAYWRIGHT);
const [root, docPath, docText] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: process.env.CHROME });
const page = await (await b.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
let failed = 0;
const check = (name, ok) => { console.log(ok ? 'ok  ' : 'FAIL', name); if (!ok) failed++; };
await page.goto(root + docPath);
await page.getByText(docText).waitFor(); await page.waitForTimeout(1200);
await page.getByText('Options').click(); await page.getByText('Settings', { exact: true }).click(); await page.waitForTimeout(800);
const dlg = page.locator('.fixed.inset-0').last();
const text = async () => await dlg.innerText();
const first = await text();
for (const gone of ['Saving', 'Hooks', 'Files', 'Obsidian', 'Bear', 'Octarine', 'Notion', 'INTEGRATIONS']) {
  check(`no "${gone}" in the settings`, !new RegExp(`(^|\\n)${gone}(\\n|$)`).test(first) && !first.includes(gone + 'Obsidian'));
}
check('General has no Auto-close Tab', !first.includes('Auto-close Tab'));
check('General has no repository-owner setting', !first.includes('repository owner'));
check('the useful tabs are still there', ['General', 'Theme', 'Display', 'Labels', 'Vim', 'Shortcuts'].every((t) => first.includes(t)));
await dlg.getByRole('button', { name: 'Shortcuts', exact: true }).first().click(); await page.waitForTimeout(300);
const sc = await text();
check('Shortcuts do not list saving or submitting', !sc.includes('Save to notes app') && !sc.includes('Submit / Approve') && !sc.includes('Send annotations'));
check('Shortcuts still list the useful ones', sc.includes('Print'));
await b.close();
process.exit(failed ? 1 : 0);
