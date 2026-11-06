// Captura rápida de pantallas: node e2e/shot.mjs <url> <ruta-salida> [ancho] [alto] [tema]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [url, out, w = '1440', h = '900', theme = 'dark'] = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: Number(w), height: Number(h) }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.addInitScript((t) => localStorage.setItem('im-theme', t), theme);
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(900);
await page.screenshot({ path: out, fullPage: true });
if (errors.length) console.log('ERRORES:', errors);
await browser.close();
