/**
 * Prueba end-to-end de Indoor Manager desde la interfaz.
 * Requiere el servidor en marcha con una base de datos VACÍA:
 *   PORT=3100 DB_PATH=/tmp/indoor-e2e.db npm start
 *   BASE_URL=http://localhost:3100 npm run test:e2e
 * Necesita Playwright con Chromium instalado.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const SHOTS = process.env.SHOTS_DIR ?? 'e2e/screenshots';
mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => {
  if (m.type() === 'error' && !m.text().includes('status of 4')) errors.push(`console: ${m.text()}`);
});

let stepNo = 0;
async function step(name, fn) {
  stepNo++;
  const t = Date.now();
  try {
    await fn();
    console.log(`  ✓ ${String(stepNo).padStart(2)}. ${name} (${Date.now() - t} ms)`);
  } catch (err) {
    console.log(`  ✗ ${String(stepNo).padStart(2)}. ${name}`);
    await page.screenshot({ path: join(SHOTS, `fallo-${stepNo}.png`), fullPage: true }).catch(() => {});
    console.error(err);
    await browser.close();
    process.exit(1);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Falla: ${msg}`);
}

const dialog = () => page.getByRole('dialog');
const fieldError = (text) => dialog().getByRole('alert').filter({ hasText: text }).first().waitFor({ timeout: 5000 });
const toast = (text) => page.getByRole('status').filter({ hasText: text }).first().waitFor({ timeout: 5000 });
const row = (text) => page.locator('tr', { hasText: text }).first();
async function rowAction(text, action) {
  await row(text).getByRole('button', { name: 'Acciones' }).click();
  await page.getByRole('menuitem', { name: action }).click();
}
async function confirmDialog(label) {
  await dialog().getByRole('button', { name: label, exact: true }).click();
}
async function nav(label) {
  await page.getByRole('navigation').getByRole('link', { name: label }).click();
  await page.waitForLoadState('networkidle');
}
async function state() {
  return (await page.request.get(`${BASE}/api/state`)).json();
}

console.log(`\nIndoor Manager · prueba E2E contra ${BASE}\n`);

await step('Carga el dashboard vacío', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  await page.getByText('Empezá a registrar tu instalación').waitFor();
  const s = await state();
  assert(s.categories.length === 12, 'deben existir 12 categorías predeterminadas');
});

await step('Crea un proyecto nuevo con presupuesto', async () => {
  await nav('Proyectos');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.locator('#pr-name').fill('Equipamiento DWC');
  await page.locator('#pr-budget').fill('600.000');
  await confirmDialog('Crear proyecto');
  await toast('Proyecto creado');
  await page.getByRole('heading', { name: 'Equipamiento DWC' }).waitFor();
});

await step('Valida el formulario de equipo vacío', async () => {
  await nav('Mi equipamiento');
  await page.getByRole('button', { name: 'Agregar equipo' }).first().click();
  await page.locator('#f-price').fill('');
  await confirmDialog('Agregar equipo');
  await fieldError('El nombre es obligatorio');
  await fieldError('Elegí una categoría');
  await fieldError('Ingresá un importe válido');
  await page.locator('#f-qty').fill('0');
  await confirmDialog('Agregar equipo');
  await fieldError('La cantidad mínima es 1');
});

await step('Agrega un equipo con foto', async () => {
  await page.locator('#f-name').fill('Panel LED Quantum 240W');
  await page.selectOption('#f-category', { label: 'Iluminación' });
  await page.selectOption('#f-project', { label: 'Indoor principal' });
  await page.locator('#f-brand').fill('Samsung');
  await page.locator('#f-model').fill('LM301H');
  await page.locator('#f-qty').fill('2');
  await page.locator('#f-price').fill('125.000');
  await page.locator('#f-location').fill('Carpa 120x120');
  await page.locator('#f-supplier').fill('Grow Shop Palermo');
  // PNG 2x2 válido
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNk+M/AwMDAxMDAwMDAAAAMBQEC7l5x6QAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('input[aria-label="Elegir foto"]', { name: 'panel.png', mimeType: 'image/png', buffer: png });
  await dialog().getByRole('img', { name: 'Vista previa' }).waitFor();
  await dialog().getByText('$ 250.000').waitFor(); // total calculado
  await confirmDialog('Agregar equipo');
  await toast('Equipo agregado');
  await row('Panel LED Quantum 240W').getByText('$ 250.000').waitFor();
  const s = await state();
  const item = s.items.find((i) => i.name === 'Panel LED Quantum 240W');
  assert(item?.hasPhoto, 'la foto debe guardarse');
  assert(s.suppliers.some((x) => x.name === 'Grow Shop Palermo'), 'el proveedor nuevo debe crearse automáticamente');
});

await step('Agrega más equipos', async () => {
  const add = async (name, cat, price, condition = 'Nuevo') => {
    await page.getByRole('button', { name: 'Agregar equipo' }).first().click();
    await page.locator('#f-name').fill(name);
    await page.selectOption('#f-category', { label: cat });
    await page.selectOption('#f-project', { label: 'Indoor principal' });
    await page.locator('#f-price').fill(price);
    await page.selectOption('#f-condition', { label: condition });
    await confirmDialog('Agregar equipo');
    await toast('Equipo agregado');
  };
  await add('Carpa 120x120x200', 'Carpas y estructuras', '180.000');
  await add('Medidor de pH digital', 'Instrumentos de medición', '25.000', 'Usado');
});

await step('Duplica y elimina un equipo', async () => {
  await rowAction('Carpa 120x120x200', 'Duplicar');
  await toast('Equipo duplicado');
  await row('Carpa 120x120x200 (copia)').waitFor();
  await rowAction('Carpa 120x120x200 (copia)', 'Eliminar');
  await confirmDialog('Eliminar');
  await toast('Equipo eliminado');
  await page.locator('tr', { hasText: '(copia)' }).waitFor({ state: 'detached' });
});

await step('Edita un equipo', async () => {
  await row('Medidor de pH digital').click();
  await page.locator('#f-price').fill('27.500');
  await confirmDialog('Guardar cambios');
  await toast('Equipo actualizado');
  await row('Medidor de pH digital').getByText('$ 27.500').first().waitFor();
});

await step('Filtra y ordena el inventario', async () => {
  await page.getByRole('combobox', { name: 'Categoría' }).selectOption({ label: 'Iluminación' });
  assert((await page.locator('tbody tr').count()) === 1, 'el filtro por categoría debe dejar 1 fila');
  await page.getByRole('combobox', { name: 'Categoría' }).selectOption('all');
  await page.getByRole('combobox', { name: 'Ordenar' }).selectOption('price-asc');
  const first = await page.locator('tbody tr').first().innerText();
  assert(first.includes('Medidor'), 'orden por precio ascendente: el medidor primero');
  await page.getByPlaceholder('Buscar por nombre, marca, ubicación…').fill('samsung');
  assert((await page.locator('tbody tr').count()) === 1, 'la búsqueda por marca debe dejar 1 fila');
  await page.getByPlaceholder('Buscar por nombre, marca, ubicación…').fill('');
});

await step('Exporta el inventario a CSV', async () => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar CSV' }).click()]);
  const content = readFileSync(await download.path(), 'utf8');
  assert(content.includes('Nombre;Categoría;Proyecto'), 'el CSV debe tener encabezados');
  assert(content.includes('Panel LED Quantum 240W'), 'el CSV debe incluir los equipos');
});

await step('Valida y agrega pendientes', async () => {
  await nav('Pendientes');
  await page.getByRole('button', { name: 'Agregar pendiente' }).first().click();
  await page.locator('#p-url').fill('esto no es una url');
  await confirmDialog('Agregar pendiente');
  await fieldError('El nombre del producto es obligatorio');
  await fieldError('Ingresá una URL válida (https://...)');
  await page.locator('#p-name').fill('Extractor en línea 6"');
  await page.locator('#p-desc').fill('Con regulador de velocidad');
  await page.selectOption('#f-category', { label: 'Ventilación y extracción' });
  await page.selectOption('#f-project', { label: 'Indoor principal' });
  await page.locator('#p-qty').fill('2');
  await page.locator('#p-price').fill('80000');
  await page.selectOption('#p-priority', { label: 'Alta' });
  await page.locator('#p-url').fill('https://tienda.example.com/extractor');
  await page.locator('#f-supplier').fill('Grow Shop Palermo');
  await dialog().getByText('$ 160.000').waitFor();
  await confirmDialog('Agregar pendiente');
  await toast('Agregado a la lista de compras');

  const add = async (name, cat, qty, price, prio, project = 'Indoor principal') => {
    await page.getByRole('button', { name: 'Agregar pendiente' }).first().click();
    await page.locator('#p-name').fill(name);
    await page.selectOption('#f-category', { label: cat });
    await page.selectOption('#f-project', { label: project });
    await page.locator('#p-qty').fill(qty);
    await page.locator('#p-price').fill(price);
    await page.selectOption('#p-priority', { label: prio });
    await confirmDialog('Agregar pendiente');
    await toast('Agregado a la lista de compras');
  };
  await add('Filtro de carbón activado', 'Filtrado de aire', '1', '95.000', 'Urgente');
  await add('Bomba de aire 4 salidas', 'Bombas de aire', '1', '35.000', 'Media', 'Equipamiento DWC');
  await add('Balde DWC 20 L', 'Hidroponía / DWC', '4', '12.000', 'Baja', 'Equipamiento DWC');
  await row('Filtro de carbón').waitFor();
  const first = await page.locator('tbody tr').first().innerText();
  assert(first.includes('Filtro de carbón'), 'orden por prioridad: urgente primero');
});

await step('Registra cambios de precio', async () => {
  await row('Extractor en línea').click();
  await page.locator('#p-price').fill('90.000');
  await confirmDialog('Guardar cambios');
  await toast('Pendiente actualizado');
  await rowAction('Extractor en línea', 'Historial de precios');
  await dialog().getByText('Actualización del precio estimado').waitFor();
  await page.locator('#h-price').fill('85.000');
  await page.locator('#h-note').fill('Oferta en otra tienda');
  await dialog().getByRole('button', { name: 'Registrar precio' }).click();
  await toast('Precio registrado');
  await dialog().getByText('Oferta en otra tienda').waitFor();
  await dialog().getByRole('button', { name: 'Cerrar' }).first().click();
  const s = await state();
  const p = s.pending.find((x) => x.name.startsWith('Extractor'));
  assert(p.estimatedUnitPrice === 85000, 'el estimado debe actualizarse a 85.000');
  assert(s.priceHistory.filter((h) => h.pendingId === p.id).length === 3, 'deben quedar 3 registros de precio');
});

await step('Marca un pendiente como comprado (compra parcial)', async () => {
  await rowAction('Extractor en línea', 'Marcar como comprado');
  await page.locator('#b-price').fill('82.000');
  await page.locator('#b-qty').fill('1');
  await page.locator('#b-location').fill('Carpa 120x120');
  await dialog().getByText('Mantener 1 unidad restante como pendiente').waitFor();
  await confirmDialog('Registrar compra');
  await toast('Compra registrada');
  const s = await state();
  const bought = s.pending.find((x) => x.name.startsWith('Extractor') && x.status === 'comprado');
  const rest = s.pending.find((x) => x.name.startsWith('Extractor') && x.status === 'pendiente');
  assert(bought && bought.actualUnitPrice === 82000, 'el pendiente comprado debe tener el precio real');
  assert(rest && rest.quantity === 1, 'debe quedar 1 unidad pendiente');
  assert(s.items.some((i) => i.pendingId === bought.id && i.unitPrice === 82000), 'debe transferirse al inventario');
});

await step('Marca como comprado desde el botón de la fila', async () => {
  await row('Filtro de carbón').getByRole('button', { name: /Marcar .* como comprado/ }).click();
  await confirmDialog('Registrar compra');
  await toast('Compra registrada y agregada a Mi equipamiento');
  await page.getByRole('tab', { name: /Comprados/ }).click();
  await row('Filtro de carbón').waitFor();
});

await step('Revierte una compra', async () => {
  await rowAction('Filtro de carbón', 'Revertir compra');
  await confirmDialog('Revertir compra');
  await toast('Compra revertida');
  const s = await state();
  assert(!s.items.some((i) => i.name.startsWith('Filtro de carbón')), 'el equipo creado por la compra debe eliminarse');
  assert(s.pending.find((p) => p.name.startsWith('Filtro')).status === 'pendiente', 'debe volver a pendiente');
});

await step('Descarta y restaura un pendiente', async () => {
  await page.getByRole('tab', { name: /Pendientes/ }).click();
  await rowAction('Balde DWC', 'Descartar');
  await toast('Marcado como descartado');
  await page.getByRole('tab', { name: /Descartados/ }).click();
  await rowAction('Balde DWC', 'Restaurar a pendiente');
  await toast('Vuelve a estar pendiente');
  await page.getByRole('tab', { name: /Pendientes/ }).click();
});

await step('Filtra pendientes por prioridad', async () => {
  await page.getByRole('combobox', { name: 'Prioridad' }).selectOption('urgente');
  assert((await page.locator('tbody tr').count()) === 1, 'filtro de prioridad urgente');
  await page.getByRole('combobox', { name: 'Prioridad' }).selectOption('all');
  await page.getByRole('combobox', { name: 'Ordenar' }).selectOption('price-desc');
  const first = await page.locator('tbody tr').first().innerText();
  assert(first.includes('Filtro de carbón'), 'orden por precio total descendente');
});

await step('Define presupuestos y registra un gasto', async () => {
  await nav('Presupuesto');
  await page.getByLabel('Presupuesto de Indoor principal').fill('700.000');
  await page.locator('form', { has: page.getByLabel('Presupuesto de Indoor principal') }).getByRole('button', { name: 'Guardar' }).click();
  await toast('Presupuesto de “Indoor principal” actualizado');
  await page.getByRole('button', { name: 'Registrar gasto' }).click();
  await page.locator('#e-desc').fill('Envío de la carpa');
  await page.locator('#e-amount').fill('8.500');
  await page.selectOption('#f-project', { label: 'Indoor principal' });
  await confirmDialog('Registrar gasto');
  await toast('Gasto registrado');
  await page.getByText('Envío de la carpa').waitFor();
});

await step('Verifica los cálculos de presupuesto', async () => {
  const s = await state();
  const invested = s.items.filter((i) => i.countsAsPurchase).reduce((a, i) => a + i.unitPrice * i.quantity, 0) + s.expenses.reduce((a, e) => a + e.amount, 0);
  // 250.000 + 180.000 + 27.500 + 82.000 + 8.500
  assert(invested === 548000, `invertido esperado 548.000, obtenido ${invested}`);
  await page.getByText('$ 1.300.000').first().waitFor(); // 700.000 + 600.000
  await page.getByText('$ 548.000').first().waitFor();
});

await step('Historial de compras', async () => {
  await nav('Historial de compras');
  for (const t of ['Panel LED Quantum 240W', 'Extractor en línea', 'Envío de la carpa']) await row(t).waitFor();
  await row('Extractor en línea').getByText('Desde la lista').waitFor();
  await page.getByRole('combobox', { name: 'Tipo' }).selectOption('gasto');
  assert((await page.locator('tbody tr').count()) === 1, 'filtro por gastos');
  await page.getByRole('combobox', { name: 'Tipo' }).selectOption('all');
});

await step('Cambia de proyecto con el selector', async () => {
  await page.getByRole('button', { name: /Proyecto Todos los proyectos/ }).click();
  await page.getByRole('option', { name: 'Equipamiento DWC' }).click();
  await nav('Dashboard');
  await page.getByText('Proyecto: Equipamiento DWC').waitFor();
  await page.getByText('0 de 2 elementos').waitFor();
  await nav('Pendientes');
  await row('Balde DWC').waitFor();
  assert((await page.locator('tbody tr').count()) === 2, 'el proyecto DWC tiene 2 pendientes');
  await page.getByRole('button', { name: /Proyecto Equipamiento DWC/ }).click();
  await page.getByRole('option', { name: 'Todos los proyectos' }).click();
});

await step('Buscador global (Ctrl+K)', async () => {
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Buscar equipos, pendientes, proveedores, notas…').fill('bomba');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/pendientes/);
  await dialog().getByRole('heading', { name: 'Editar pendiente' }).waitFor();
  await page.keyboard.press('Escape');
});

await step('Categorías personalizadas', async () => {
  await nav('Categorías');
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  await page.locator('#c-name').fill('Riego automático');
  await dialog().getByRole('radio', { name: 'Timer' }).click();
  await confirmDialog('Crear categoría');
  await toast('Categoría creada');
  await row('Riego automático').waitFor();
  await rowAction('Riego automático', 'Eliminar');
  await confirmDialog('Eliminar');
  await toast('Categoría eliminada');
});

await step('Proveedores', async () => {
  await nav('Proveedores');
  await row('Grow Shop Palermo').waitFor();
  await page.getByRole('button', { name: 'Nuevo proveedor' }).click();
  await page.locator('#s-name').fill('Mercado Indoor');
  await page.locator('#s-email').fill('correo-invalido');
  await confirmDialog('Agregar proveedor');
  await fieldError('Ingresá un email válido');
  await page.locator('#s-email').fill('ventas@mercadoindoor.example');
  await page.locator('#s-web').fill('https://mercadoindoor.example');
  await confirmDialog('Agregar proveedor');
  await toast('Proveedor agregado');
});

await step('Notas generales', async () => {
  await nav('Notas');
  await page.getByRole('button', { name: 'Nueva nota' }).first().click();
  await page.locator('#n-title').fill('Medidas del espacio');
  await page.locator('#n-content').fill('Placard de 1,30 x 1,30 x 2,10 m.\nToma de 220V a la izquierda.');
  await dialog().getByText('Fijar nota').click();
  await confirmDialog('Crear nota');
  await toast('Nota creada');
  await page.getByText('Toma de 220V a la izquierda.').waitFor();
});

await step('Persistencia tras recargar', async () => {
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('Medidas del espacio').waitFor();
  await nav('Mi equipamiento');
  await row('Panel LED Quantum 240W').waitFor();
});

await step('Dashboard con datos', async () => {
  await nav('Dashboard');
  await page.getByText('Equipamiento completado').waitFor();
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(SHOTS, 'dashboard.png'), fullPage: true });
});

await step('Copias de seguridad: crear, descargar y restaurar', async () => {
  await nav('Ajustes y copias');
  await page.getByRole('button', { name: 'Crear copia ahora' }).click();
  await toast('Copia creada');
  const backup = await (await page.request.get(`${BASE}/api/backup`)).text();
  const file = join(tmpdir(), `indoor-backup-${Date.now()}.json`);
  writeFileSync(file, backup);
  // Borrar todo
  await page.getByRole('button', { name: 'Borrar todos los datos' }).click();
  await confirmDialog('Borrar todo');
  await toast('Datos borrados');
  let s = await state();
  assert(s.items.length === 0 && s.projects.length === 1, 'los datos deben borrarse');
  // Restaurar desde archivo
  await page.setInputFiles('input[aria-label="Archivo de copia"]', file);
  await confirmDialog('Restaurar');
  await toast('Datos restaurados correctamente');
  s = await state();
  assert(s.items.length === 4 && s.projects.length === 2 && s.notes.length === 1, 'los datos deben restaurarse');
  assert(s.items.some((i) => i.hasPhoto), 'las fotos deben restaurarse');
});

await step('Tema claro', async () => {
  await page.getByRole('button', { name: 'Claro', exact: true }).click();
  assert(!(await page.evaluate(() => document.documentElement.classList.contains('dark'))), 'debe cambiar a tema claro');
  await nav('Dashboard');
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(SHOTS, 'dashboard-claro.png'), fullPage: true });
  await page.getByRole('button', { name: 'Modo oscuro' }).click();
});

await step('Capturas de secciones', async () => {
  for (const [label, file] of [
    ['Mi equipamiento', 'equipamiento'],
    ['Pendientes', 'pendientes'],
    ['Presupuesto', 'presupuesto'],
    ['Historial de compras', 'historial'],
    ['Proyectos', 'proyectos'],
  ]) {
    await nav(label);
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(SHOTS, `${file}.png`), fullPage: true });
  }
});

await step('Vista móvil', async () => {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const m = await mobile.newPage();
  m.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
  await m.goto(BASE, { waitUntil: 'networkidle' });
  await m.waitForTimeout(800);
  await m.screenshot({ path: join(SHOTS, 'movil-dashboard.png'), fullPage: false });
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert(!overflow, 'no debe haber scroll horizontal en móvil');
  await m.getByRole('button', { name: 'Abrir menú' }).click();
  await m.waitForTimeout(300);
  await m.screenshot({ path: join(SHOTS, 'movil-menu.png') });
  await m.getByRole('link', { name: /Pendientes/ }).click();
  await m.getByText('Extractor en línea').first().waitFor();
  await m.waitForTimeout(500);
  await m.screenshot({ path: join(SHOTS, 'movil-pendientes.png'), fullPage: false });
  const overflow2 = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert(!overflow2, 'no debe haber scroll horizontal en la lista de pendientes');
  await mobile.close();
});

await browser.close();

if (errors.length) {
  console.error('\nErrores en consola del navegador:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`\nTodo OK · ${stepNo} pasos · capturas en ${SHOTS}\n`);
