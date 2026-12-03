import puppeteer from 'puppeteer-core';
import { writeFileSync } from 'node:fs';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const tmp = 'C:\\Users\\ricar\\AppData\\Local\\Temp\\opencode\\backup-export.json';
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));
// capturar blobs de exportación
await page.evaluateOnNewDocument(() => {
  // @ts-ignore
  window.__exports = [];
  const orig = URL.createObjectURL.bind(URL);
  // @ts-ignore
  URL.createObjectURL = (blob) => { blob.text().then((t) => window.__exports.push(t)); return orig(blob); };
});
await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
await page.goto('http://localhost:4173', { waitUntil: 'networkidle2', timeout: 30000 });
await page.waitForSelector('input[type="email"]', { timeout: 15000 });
await page.type('input[type="email"]', 'ricardo@example.com');
await page.type('input[type="password"]', 'TestPass123!');
await page.click('button[type="submit"]');
await page.waitForFunction(() => document.body.textContent.includes('Saldo disponible'), { timeout: 20000 });
await page.evaluate(() => { const b=[...document.querySelectorAll('nav button')]; b.find(b=>b.textContent.includes('Ajustes'))?.click(); });
await page.waitForFunction(() => document.body.textContent.includes('Respaldo'), { timeout: 8000 });
// EXPORTAR JSON
await page.evaluate(() => { const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Exportar JSON')); b.click(); });
await new Promise((r) => setTimeout(r, 800));
const exportedStr = await page.evaluate(() => window.__exports?.[0] || null);
let exportInfo = null;
if (exportedStr) {
  const e = JSON.parse(exportedStr);
  exportInfo = { schemaVersion: e.schemaVersion, keys: Object.keys(e).sort(), accounts: e.accounts?.length, categories: e.categories?.length, goals: e.savings_goals?.length, shortcuts: e.quick_shortcuts?.length, hasExportedAt: !!e.exportedAt };
  writeFileSync(tmp, exportedStr, 'utf8');
}
// IMPORTAR el mismo JSON
let imported = false, importErr = false;
if (exportedStr) {
  const fileInput = await page.$('input[type="file"]');
  await fileInput.uploadFile(tmp);
  imported = await page.waitForFunction(() => document.body.textContent.includes('Respaldo importado.'), { timeout: 15000 }).then(() => true).catch(() => false);
  importErr = await page.evaluate(() => document.body.textContent.includes('Respaldo inválido'));
}
console.log(JSON.stringify({ exportCaptured: !!exportedStr, exportInfo, imported, importErr, consoleErrors }, null, 2));
await browser.close();
