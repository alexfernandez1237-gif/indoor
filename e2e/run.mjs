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
const fieldError = (text) => page.getByRole('alert').filter({ hasText: text }).first().waitFor({ timeout: 5000 });
const toast = (text) => page.getByRole('status').filter({ hasText: text }).first().waitFor({ timeout: 5000 });
const row = (text) => page.locator('li[data-row-id]', { hasText: text }).first();
async function rowAction(locator, action) {
  await locator.getByRole('button', { name: 'Acciones' }).first().click();
  await page.getByRole('menuitem', { name: action }).click();
}
async function confirmDialog(label) {
  await dialog().getByRole('button', { name: label, exact: true }).click();
}
async function nav(label) {
  await page.getByRole('navigation').getByRole('link', { name: new RegExp(`^${label}`) }).click();
  await page.waitForLoadState('networkidle');
}
async function tab(name) {
  await page.getByRole('tab', { name: new RegExp(`^${name}`) }).click();
}
async function state() {
  return (await page.request.get(`${BASE}/api/state`)).json();
}
const byName = (s, name) => s.equipment.find((e) => e.name === name);

console.log(`\nIndoor Manager · prueba E2E contra ${BASE}\n`);

await step('Carga el dashboard vacío', async () => {
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
  await page.getByText('Empezá a armar tu lista de equipamiento').waitFor();
});

await step('Crea un segundo proyecto con presupuesto', async () => {
  await nav('Proyectos');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await page.locator('#pr-name').fill('Equipamiento DWC');
  await page.locator('#pr-budget').fill('600.000');
  await confirmDialog('Crear proyecto');
  await toast('Proyecto creado');
  const s = await state();
  assert(s.projects.some((p) => p.name === 'Equipamiento DWC' && p.budget === 600000), 'proyecto con presupuesto');
});

await step('Agregado rápido valida y anota lo que falta', async () => {
  await nav('Equipamiento');
  await tab('Me falta');
  await page.getByRole('button', { name: 'Agregar', exact: true }).last().click();
  await fieldError('El nombre es obligatorio');
  await page.getByLabel('Nombre del equipo que te falta').fill('Filtro de carbón');
  await page.getByRole('button', { name: 'Agregar', exact: true }).last().click();
  await fieldError('Elegí una categoría');
  const quick = async (name, cat, price) => {
    await page.getByLabel('Nombre del equipo que te falta').fill(name);
    await page.locator('form', { has: page.locator('#quick-add-name') }).getByRole('combobox', { name: 'Categoría' }).selectOption({ label: cat });
    await page.getByLabel('Precio unitario (opcional)').fill(price);
    await page.getByRole('button', { name: 'Agregar', exact: true }).last().click();
    await toast(`${name} agregado a lo que te falta`);
  };
  await quick('Filtro de carbón', 'Filtrado de aire', '95.000');
  await quick('Medidor de EC', 'Instrumentos de medición', '32000');
  await quick('Bomba de aire', 'Bombas de aire', '');
  await row('Medidor de EC').waitFor();
  const s = await state();
  assert(byName(s, 'Filtro de carbón').price === 95000 && !byName(s, 'Filtro de carbón').owned, 'precio y estado del agregado rápido');
  assert(byName(s, 'Bomba de aire').price === 0, 'el precio vacío queda en 0');
});

await step('Formulario completo: algo que ya tengo, con foto y detalles', async () => {
  await page.getByRole('button', { name: 'Agregar', exact: true }).first().click();
  await dialog().getByRole('radio', { name: /Ya lo tengo/ }).click();
  await page.locator('#f-name').fill('Panel LED 240W');
  await page.selectOption('#f-category', { label: 'Iluminación' });
  await page.selectOption('#f-project', { label: 'Indoor principal' });
  await page.locator('#f-qty').fill('2');
  await page.locator('#f-price').fill('125.000');
  await dialog().getByText('$ 250.000').waitFor();
  await dialog().getByRole('button', { name: /Más detalles/ }).click();
  await page.locator('#f-detail').fill('Samsung LM301H');
  await page.locator('#f-supplier').fill('Grow Shop Palermo');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNk+M/AwMDAxMDAwMDAAAAMBQEC7l5x6QAAAABJRU5ErkJggg==', 'base64');
  await page.setInputFiles('input[aria-label="Elegir foto"]', { name: 'panel.png', mimeType: 'image/png', buffer: png });
  await dialog().getByRole('img', { name: 'Vista previa' }).waitFor();
  await confirmDialog('Agregar');
  await toast('Agregado a lo que tenés');
  const s = await state();
  const led = byName(s, 'Panel LED 240W');
  assert(led.owned && led.hasPhoto && led.quantity === 2 && led.acquiredAt, 'equipo con foto, cantidad y fecha');
  assert(s.suppliers.some((x) => x.name === 'Grow Shop Palermo'), 'proveedor creado automáticamente');
});

await step('Marca como conseguido con un clic y ajusta el precio pagado', async () => {
  await tab('Me falta');
  await row('Medidor de EC').getByRole('checkbox').click();
  await page.getByRole('status').filter({ hasText: '¡Medidor de EC conseguido!' }).getByRole('button', { name: 'Ajustar precio' }).click();
  await page.locator('#pp-price').fill('29.500');
  await confirmDialog('Guardar');
  await toast('Precio actualizado');
  const s = await state();
  const ec = byName(s, 'Medidor de EC');
  assert(ec.owned && ec.price === 29500 && ec.acquiredAt, 'marcado como conseguido con precio real');
  await tab('Lo tengo');
  await row('Medidor de EC').waitFor();
});

await step('Desmarca y deshace', async () => {
  await row('Medidor de EC').getByRole('checkbox').click();
  await page.getByRole('status').filter({ hasText: 'volvió a "me falta"' }).getByRole('button', { name: 'Deshacer' }).click();
  await page.waitForTimeout(400);
  assert(byName(await state(), 'Medidor de EC').owned, 'deshacer vuelve a "lo tengo"');
});

await step('Edita y registra cambios de precio', async () => {
  await tab('Me falta');
  await row('Filtro de carbón').click();
  await page.locator('#f-price').fill('99.000');
  await dialog().getByRole('radio', { name: 'Urgente' }).click();
  await confirmDialog('Guardar');
  await toast('Cambios guardados');
  await rowAction(row('Filtro de carbón'), 'Historial de precios');
  await dialog().getByText('Actualización del precio').waitFor();
  await page.locator('#h-price').fill('97.000');
  await page.locator('#h-note').fill('Oferta');
  await dialog().getByRole('button', { name: 'Registrar precio' }).click();
  await toast('Precio registrado');
  await dialog().getByRole('button', { name: 'Cerrar' }).first().click();
  const s = await state();
  const f = byName(s, 'Filtro de carbón');
  assert(f.price === 97000 && f.priority === 'urgente', 'precio y prioridad actualizados');
  assert(s.priceHistory.filter((h) => h.equipmentId === f.id).length === 3, '3 registros de precio');
});

await step('Duplica y elimina', async () => {
  await rowAction(row('Bomba de aire'), 'Duplicar');
  await toast('Equipo duplicado');
  await rowAction(row('Bomba de aire (copia)'), 'Eliminar');
  await confirmDialog('Eliminar');
  await toast('Equipo eliminado');
  await page.locator('li[data-row-id]', { hasText: '(copia)' }).waitFor({ state: 'detached' });
});

await step('Filtros, búsqueda, orden y vista en lista', async () => {
  await tab('Todo');
  await page.getByRole('combobox', { name: 'Categoría' }).last().selectOption({ label: 'Iluminación' });
  assert((await page.locator('li[data-row-id]').count()) === 1, 'filtro por categoría');
  await page.getByRole('combobox', { name: 'Categoría' }).last().selectOption('all');
  await page.getByPlaceholder('Buscar…').fill('samsung');
  assert((await page.locator('li[data-row-id]').count()) === 1, 'búsqueda por marca');
  await page.getByPlaceholder('Buscar…').fill('');
  await page.getByRole('button', { name: 'Agrupado' }).click();
  await page.getByRole('combobox', { name: 'Ordenar' }).selectOption('price-desc');
  const first = await page.locator('li[data-row-id]').first().innerText();
  assert(first.includes('Panel LED'), 'orden por precio en vista lista');
  await page.getByRole('button', { name: 'Lista' }).click();
});

await step('Exporta el equipamiento a CSV', async () => {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Exportar CSV/ }).click()]);
  const content = readFileSync(await download.path(), 'utf8');
  assert(content.includes('Nombre;Estado;Categoría'), 'encabezados del CSV');
  assert(content.includes('Panel LED 240W;Lo tengo'), 'filas del CSV');
});

await step('Meta de upgrade desde un equipo', async () => {
  await tab('Lo tengo');
  await rowAction(row('Panel LED 240W'), 'Meta de upgrade');
  await page.locator('#u-name').fill('Panel LED 480W');
  await page.locator('#u-price').fill('300.000');
  await dialog().getByRole('radio', { name: 'Alta' }).click();
  await dialog().getByText('$ 600.000').waitFor(); // 2 unidades
  await confirmDialog('Agregar meta');
  await toast('Meta de upgrade agregada');
  await row('Panel LED 240W').getByText('Panel LED 480W').waitFor();
});

await step('Completa el upgrade y lo deshace', async () => {
  await tab('Upgrades');
  await page.getByRole('button', { name: 'Completar' }).click();
  await page.locator('#cu-price').fill('290.000');
  await confirmDialog('Completar');
  await toast('¡Upgrade completado!');
  let s = await state();
  assert(byName(s, 'Panel LED 240W').retired, 'el anterior queda reemplazado');
  assert(byName(s, 'Panel LED 480W').owned && byName(s, 'Panel LED 480W').price === 290000, 'el nuevo equipo existe');
  await page.getByText('Upgrades completados').waitFor();
  await page.screenshot({ path: join(SHOTS, 'upgrades.png'), fullPage: true });
  await rowAction(page.locator('li', { hasText: 'Completado el' }).first(), 'Deshacer upgrade');
  await confirmDialog('Deshacer');
  await toast('Upgrade deshecho');
  s = await state();
  assert(!byName(s, 'Panel LED 240W').retired && !byName(s, 'Panel LED 480W'), 'deshacer restaura el equipo');
});

await step('Calculadora de producción: valida y guarda una tanda', async () => {
  await nav('Producción');
  await page.getByRole('button', { name: 'Nueva tanda' }).first().click();
  await page.waitForURL(/\/produccion\/nueva/);
  await page.getByRole('button', { name: 'Guardar tanda' }).click();
  await fieldError('Ingresá el rendimiento estimado');
  await page.locator('#b-name').fill('Tanda de prueba');
  await page.locator('#b-plants').fill('4');
  await page.locator('#b-ypp').fill('100');
  await page.locator('#b-price').fill('3.000');
  await page.locator('#b-kwh').fill('120');
  await page.getByLabel('Watts de Iluminación').fill('240');
  await page.getByLabel('Horas por día de Iluminación').fill('12');
  await page.getByLabel('Watts de Extracción y ventilación').fill('50');
  await page.getByLabel('Importe de Sustrato / medio').fill('30.000');
  await page.getByLabel('Importe de Nutrientes y aditivos').fill('40.000');
  // 12 semanas = 84 días · (240×12 + 50×24) × 84 / 1000 = 342,72 kWh × 120 = 41.126
  await page.getByText('$ 41.126').first().waitFor();
  // ingreso 400 g × 3.000 = 1.200.000 − 41.126 − 70.000 = 1.088.874
  await page.getByText('$ 1.088.874').first().waitFor();
  await page.getByRole('button', { name: 'Guardar tanda' }).click();
  await toast('Tanda creada');
  await page.waitForURL(/\/produccion\/bat-/);
  const s = await state();
  assert(s.batches.length === 1 && s.batches[0].powerLines.length === 2, 'tanda guardada con sus consumos');
});

await step('Edita, amortiza y duplica la tanda', async () => {
  await page.getByText('Descontar amortización del equipamiento').click();
  await page.locator('#b-amo').fill('5');
  await page.getByRole('button', { name: 'Guardar cambios' }).first().click();
  await toast('Tanda guardada');
  await page.getByRole('button', { name: 'Duplicar' }).click();
  await toast('Tanda duplicada');
  await nav('Producción');
  await page.getByRole('heading', { name: 'Tanda de prueba (copia)' }).waitFor();
  await page.locator('.card-surface', { has: page.getByRole('heading', { name: 'Tanda de prueba (copia)' }) }).getByRole('button', { name: 'Acciones' }).click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  await confirmDialog('Eliminar');
  await toast('Tanda eliminada');
  const s = await state();
  assert(s.batches.length === 1 && s.batches[0].name === 'Tanda de prueba', 'se elimina sólo la copia');
  assert(s.batches[0].amortize && s.batches[0].amortizeBatches === 5, 'amortización guardada');
});

await step('Presupuesto con y sin upgrades + gasto', async () => {
  // La meta de upgrade deshecha antes vuelve a estar pendiente: 2 × 300.000
  await nav('Presupuesto');
  await page.getByLabel('Presupuesto de Indoor principal').fill('900.000');
  await page.locator('form', { has: page.getByLabel('Presupuesto de Indoor principal') }).getByRole('button', { name: 'Guardar' }).click();
  await toast('Presupuesto de “Indoor principal” actualizado');
  // Necesario sin upgrades = filtro 97.000 + bomba 0
  const needed = page.locator('.card-surface', { has: page.getByText('Necesario', { exact: true }) });
  await needed.getByText('$ 97.000').waitFor();
  await page.getByText('Incluir metas de upgrade en el cálculo').click();
  await needed.getByText('$ 697.000').waitFor();
  await page.getByRole('button', { name: 'Registrar gasto' }).click();
  await page.locator('#e-desc').fill('Envío de la carpa');
  await page.locator('#e-amount').fill('8.500');
  await page.selectOption('#f-project', { label: 'Indoor principal' });
  await confirmDialog('Registrar gasto');
  await toast('Gasto registrado');
});

await step('Historial de compras', async () => {
  await nav('Historial de compras');
  await page.locator('tr', { hasText: 'Panel LED 240W' }).waitFor();
  await page.locator('tr', { hasText: 'Envío de la carpa' }).waitFor();
  const s = await state();
  const invested = s.equipment.filter((e) => e.owned && e.countsAsPurchase).reduce((a, e) => a + e.price * e.quantity, 0) + s.expenses.reduce((a, e) => a + e.amount, 0);
  assert(invested === 250000 + 29500 + 8500, `invertido esperado 288.000, obtenido ${invested}`);
  await page.getByText('$ 288.000').first().waitFor();
});

await step('Selector de proyecto', async () => {
  await page.getByRole('button', { name: /Proyecto Todos los proyectos/ }).click();
  await page.getByRole('option', { name: 'Equipamiento DWC' }).click();
  await nav('Dashboard');
  await page.getByText('Proyecto: Equipamiento DWC').waitFor();
  await page.getByText('0 de 0 conseguidos').waitFor();
  await page.getByRole('button', { name: /Proyecto Equipamiento DWC/ }).click();
  await page.getByRole('option', { name: 'Todos los proyectos' }).click();
});

await step('Buscador global (Ctrl+K)', async () => {
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Buscar equipos, pendientes, proveedores, notas…').fill('tanda de prueba');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/produccion\/bat-/);
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Buscar equipos, pendientes, proveedores, notas…').fill('filtro');
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/equipamiento/);
  await dialog().getByRole('heading', { name: 'Editar equipo' }).waitFor();
  await page.keyboard.press('Escape');
});

await step('Categorías, proveedores y notas', async () => {
  await nav('Categorías');
  await page.getByRole('button', { name: 'Nueva categoría' }).click();
  await page.locator('#c-name').fill('Riego automático');
  await confirmDialog('Crear categoría');
  await toast('Categoría creada');
  await page.locator('tr', { hasText: 'Riego automático' }).getByRole('button', { name: 'Acciones' }).click();
  await page.getByRole('menuitem', { name: 'Eliminar' }).click();
  await confirmDialog('Eliminar');
  await toast('Categoría eliminada');

  await nav('Proveedores');
  await page.locator('tr', { hasText: 'Grow Shop Palermo' }).waitFor();
  await page.getByRole('button', { name: 'Nuevo proveedor' }).click();
  await page.locator('#s-name').fill('Mercado Indoor');
  await page.locator('#s-email').fill('correo-invalido');
  await confirmDialog('Agregar proveedor');
  await fieldError('Ingresá un email válido');
  await page.locator('#s-email').fill('ventas@mercadoindoor.example');
  await confirmDialog('Agregar proveedor');
  await toast('Proveedor agregado');

  await nav('Notas');
  await page.getByRole('button', { name: 'Nueva nota' }).first().click();
  await page.locator('#n-title').fill('Medidas del espacio');
  await page.locator('#n-content').fill('Placard de 1,30 x 1,30 x 2,10 m.');
  await confirmDialog('Crear nota');
  await toast('Nota creada');
});

await step('Persistencia tras recargar', async () => {
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByText('Medidas del espacio').waitFor();
  await nav('Equipamiento');
  await tab('Todo');
  await row('Panel LED 240W').waitFor();
});

await step('Copias de seguridad: borrar todo y restaurar', async () => {
  await nav('Ajustes y copias');
  await page.getByRole('button', { name: 'Crear copia ahora' }).click();
  await toast('Copia creada');
  const backup = await (await page.request.get(`${BASE}/api/backup`)).text();
  const file = join(tmpdir(), `indoor-backup-${Date.now()}.json`);
  writeFileSync(file, backup);
  await page.getByRole('button', { name: 'Borrar todos los datos' }).click();
  await confirmDialog('Borrar todo');
  await toast('Datos borrados');
  let s = await state();
  assert(s.equipment.length === 0 && s.batches.length === 0, 'los datos deben borrarse');
  await page.setInputFiles('input[aria-label="Archivo de copia"]', file);
  await confirmDialog('Restaurar');
  await toast('Datos restaurados correctamente');
  s = await state();
  assert(s.equipment.length === 4 && s.upgrades.length === 1 && s.batches.length === 1 && s.notes.length === 1, 'los datos deben restaurarse');
  assert(s.equipment.some((e) => e.hasPhoto), 'las fotos deben restaurarse');
});

await step('Capturas (tema oscuro y claro)', async () => {
  const shots = [
    ['Dashboard', 'dashboard'],
    ['Equipamiento', 'equipamiento'],
    ['Producción', 'produccion'],
    ['Presupuesto', 'presupuesto'],
  ];
  for (const [label, file] of shots) {
    await nav(label);
    await page.waitForTimeout(900);
    await page.screenshot({ path: join(SHOTS, `${file}.png`), fullPage: true });
  }
  await page.goto(`${BASE}/produccion/${(await state()).batches[0].id}`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(SHOTS, 'tanda.png'), fullPage: true });
  await nav('Ajustes y copias');
  await page.getByRole('button', { name: 'Claro', exact: true }).click();
  await nav('Dashboard');
  await page.waitForTimeout(900);
  await page.screenshot({ path: join(SHOTS, 'dashboard-claro.png'), fullPage: true });
  await page.getByRole('button', { name: 'Modo oscuro' }).click();
});

await step('Vista móvil sin scroll horizontal', async () => {
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const m = await mobile.newPage();
  m.on('pageerror', (e) => errors.push(`mobile pageerror: ${e.message}`));
  const batchId = (await state()).batches[0].id;
  for (const [path, file] of [
    ['/', 'movil-dashboard'],
    ['/equipamiento', 'movil-equipamiento'],
    [`/produccion/${batchId}`, 'movil-tanda'],
  ]) {
    await m.goto(BASE + path, { waitUntil: 'networkidle' });
    await m.waitForTimeout(800);
    await m.screenshot({ path: join(SHOTS, `${file}.png`) });
    const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert(!overflow, `no debe haber scroll horizontal en ${path}`);
  }
  await m.getByRole('button', { name: 'Abrir menú' }).click();
  await m.getByRole('link', { name: /^Equipamiento/ }).click();
  await m.getByText('Conseguido').first().waitFor();
  await mobile.close();
});

await browser.close();

if (errors.length) {
  console.error('\nErrores en consola del navegador:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`\nTodo OK · ${stepNo} pasos · capturas en ${SHOTS}\n`);
