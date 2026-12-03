import puppeteer from 'puppeteer-core';
import { readFileSync, writeFileSync } from 'node:fs';
const BASE = 'C:\\Users\\ricar\\Desktop\\web-finanza';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const b64 = readFileSync(BASE + '\\public\\logo.jpg').toString('base64');
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
async function draw(size, pad, bg) {
  return page.evaluate(async ({ b64, size, pad, bg }) => {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + b64; await img.decode();
    const canvas = document.createElement('canvas'); canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, size, size); }
    ctx.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
    return canvas.toDataURL('image/png');
  }, { b64, size, pad, bg });
}
const p192 = await draw(192, 0, null);
writeFileSync(BASE + '\\public\\icons\\icon-192.png', Buffer.from(p192.split(',')[1], 'base64'));
const p512 = await draw(512, 0, null);
writeFileSync(BASE + '\\public\\icons\\icon-512.png', Buffer.from(p512.split(',')[1], 'base64'));
const pmask = await draw(512, Math.round(512 * 0.1), '#0B0F17');
writeFileSync(BASE + '\\public\\icons\\icon-512-maskable.png', Buffer.from(pmask.split(',')[1], 'base64'));
console.log('icons generated');
await browser.close();
