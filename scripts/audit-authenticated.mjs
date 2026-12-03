import puppeteer from 'puppeteer-core';
const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const page = await browser.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
page.on('pageerror', (e) => consoleErrors.push(String(e)));
page.on('requestfailed', (r) => consoleErrors.push('requestfailed ' + r.url() + ' ' + (r.failure()?.errorText || '')));
await page.setViewport({ width: 360, height: 800, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
await page.goto('http://localhost:4173', { waitUntil: 'networkidle2', timeout: 30000 });
// login
await page.waitForSelector('input[type="email"]', { timeout: 15000 });
await page.type('input[type="email"]', 'ricardo@example.com');
await page.type('input[type="password"]', 'TestPass123!');
await page.click('button[type="submit"]');
// dashboard autenticado
const dashOk = await page.waitForFunction(() => document.body.textContent.includes('Saldo disponible'), { timeout: 20000 }).then(() => true).catch(() => false);
const dashboardOverflow = await page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth, overflowX: document.documentElement.scrollWidth > window.innerWidth + 1, hasBalance: document.body.textContent.includes('Saldo disponible'), hasXiaomi: document.body.textContent.includes('Xiaomi POCO F8 Pro'), hasWallets: document.body.textContent.includes('Banco / QR') }));
// abrir modal +
const fab = await page.$('button[aria-label="Nuevo movimiento"]');
await fab.click();
await page.waitForSelector('dialog[open]', { timeout: 8000 });
// expandir gasto compartido
await page.evaluate(() => { const cb = document.querySelector('dialog[open] input[type="checkbox"]'); if (cb && !cb.checked) cb.click(); });
await new Promise((r) => setTimeout(r, 400));
const modal = await page.evaluate(() => {
  const d = document.querySelector('dialog[open]');
  const save = [...d.querySelectorAll('button[type="submit"]')][0];
  const sr = save ? save.getBoundingClientRect() : null;
  const dr = d.getBoundingClientRect();
  return {
    dialogOpen: !!d.open,
    scrollHeight: d.scrollHeight, clientHeight: d.clientHeight, scrollable: d.scrollHeight > d.clientHeight,
    horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    bodyOverflowX: document.body.scrollWidth > window.innerWidth + 1,
    saveRect: sr ? { top: Math.round(sr.top), bottom: Math.round(sr.bottom), height: Math.round(sr.height) } : null,
    dialogRect: { top: Math.round(dr.top), bottom: Math.round(dr.bottom) },
    viewportH: window.innerHeight,
    hasSharedFields: d.textContent.includes('Mi parte') && d.textContent.includes('Parte prestada') && d.textContent.includes('Quién debe'),
  };
});
// scrollear el contenido del dialog al fondo y verificar que el boton de guardado queda alcanzable
const afterScroll = await page.evaluate(() => {
  const d = document.querySelector('dialog[open]');
  const scroller = d.querySelector('.overflow-y-auto') || d;
  scroller.scrollTop = scroller.scrollHeight;
  return { scrolled: scroller.scrollTop, maxScroll: scroller.scrollHeight - scroller.clientHeight };
});
console.log(JSON.stringify({ dashOk, dashboardOverflow, modal, afterScroll, consoleErrors }, null, 2));
await browser.close();
