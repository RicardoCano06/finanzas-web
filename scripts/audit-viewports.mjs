import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';

const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const URL = process.env.AUDIT_URL || 'http://localhost:4173';
const OUT = 'C:\\Users\\ricar\\AppData\\Local\\Temp\\opencode\\audit';
mkdirSync(OUT, { recursive: true });

const sizes = [
  { w: 360, h: 800, name: '360x800' },
  { w: 390, h: 844, name: '390x844' },
  { w: 1440, h: 900, name: '1440x900' },
];

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const results = [];
for (const s of sizes) {
  const page = await browser.newPage();
  const consoleErrors = [];
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  page.on('pageerror', (err) => consoleErrors.push(String(err)));
  await page.setViewport({ width: s.w, height: s.h, deviceScaleFactor: 2, isMobile: s.w < 600, hasTouch: s.w < 600 });
  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 30000 });
  await new Promise((r) => setTimeout(r, 800));
  const m = await page.evaluate(() => ({
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    scrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    overflowX: document.documentElement.scrollWidth > window.innerWidth + 1,
    scrollY: document.documentElement.scrollHeight,
    title: document.title,
    lang: document.documentElement.lang,
    hasH1: !!document.querySelector('h1'),
  }));
  await page.screenshot({ path: OUT + '\\' + s.name + '.png', fullPage: true });
  results.push({ size: s.name, ...m, consoleErrors });
  await page.close();
}
await browser.close();
console.log(JSON.stringify(results, null, 2));
