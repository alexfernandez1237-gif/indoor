# Indoor Manager

Administrador de **equipamiento, compras, presupuesto y producción** para un espacio de cultivo indoor.
Sirve para anotar qué equipos tenés y cuáles te faltan, ir marcándolos a medida que los conseguís, planear upgrades, controlar el presupuesto y estimar cuánto te deja cada tanda.

> No es una app de seguimiento de plantas ni de instrucciones de cultivo: es una herramienta de gestión de equipos, compras y números.

Todos los importes se manejan en **pesos argentinos (ARS)**.

## Funcionalidades

| Sección | Qué hace |
| --- | --- |
| **Dashboard** | % completado (anillo de progreso), lo que tengo / lo que falta, compras realizadas, valor del equipamiento, dinero necesario para completar, invertido, upgrades planeados, avance por categoría, próximo a conseguir (marcable desde ahí), metas de upgrade, ganancia estimada de la última tanda, gráficos de inversión y avance por proyecto. |
| **Equipamiento** | Una sola lista con pestañas **Me falta / Lo tengo / Upgrades / Todo**. Agregado rápido (nombre + categoría + precio opcional), y un círculo para marcar cada cosa cuando la conseguís (con aviso para cargar lo que pagaste o deshacer). Agrupado por categoría con su avance, filtros, búsqueda, orden por precio y exportación CSV. Detalles opcionales en "Más detalles": marca/modelo, tienda, link, foto y notas. |
| **Metas de upgrade** | A cada equipo que ya tenés le podés poner la mejora que querés (p. ej. LED 240 W → 480 W) con precio y prioridad. Al completarla se registra lo que pagaste y el equipo nuevo reemplaza al anterior (se puede deshacer). |
| **Producción** | Calculadora por tanda: plantas × rendimiento (o producción total), precio por g/kg/unidad, consumo eléctrico por equipo (W × horas × días × precio del kWh), insumos, amortización del equipamiento. Muestra ganancia, margen, ganancia mensual, costo por unidad, punto de equilibrio, escenarios conservador/esperado/optimista, tandas para recuperar la inversión y comparación con el resultado real. |
| **Presupuesto** | Presupuesto máximo por proyecto, gastos adicionales, lo invertido, disponible, lo que falta, opción de incluir los upgrades, comparación disponible vs. necesario, plan de compras por prioridad y cambios de precios. |
| **Historial de compras** | Todas las compras (equipos y gastos) con filtros por tipo, período y categoría, gráfico mensual y exportación CSV. |
| **Proyectos** | Proyectos independientes (p. ej. Indoor principal, DWC, Ventilación, Eléctrica), cada uno con su inventario, lista de compras, presupuesto y % de avance. |
| **Categorías** | 12 categorías predeterminadas + categorías personalizadas con icono y color. |
| **Proveedores** | Registro de tiendas con contacto, total comprado y pendientes. Se crean automáticamente al escribir una tienda nueva en un formulario. |
| **Notas** | Notas generales o por proyecto, con fijado. |
| **Ajustes** | Tema oscuro/claro, copia de seguridad completa (JSON con fotos), restauración, copias automáticas diarias, exportación CSV y borrado total. |

Extras: buscador global (<kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd>), filtros por categoría y prioridad, ordenamiento por precio, historial de precios por producto, diseño responsive (celular y computadora), modo oscuro predeterminado.

## Versión web (GitHub Pages)

La app también se publica sola en GitHub Pages en cada push (`.github/workflows/pages.yml`), en
`https://<usuario>.github.io/indoor/`. Esa versión no necesita servidor: **los datos se guardan en el navegador** de cada
dispositivo (IndexedDB). Para pasar datos de un dispositivo a otro, o desde la versión con servidor, usá
**Ajustes → Descargar copia** y después **Restaurar desde archivo** en el otro.

Para activarla (una sola vez): el repositorio tiene que ser público (o tener GitHub Pro) y en
**Settings → Pages → Build and deployment → Source** elegir **GitHub Actions**.

Compilarla localmente: `VITE_STORAGE=local VITE_BASE=./ npm run build:web` (genera `dist-web/`).

## Requisitos

- **Node.js 22.13 o superior** (usa la base de datos SQLite integrada en Node, sin dependencias nativas).

## Uso

```bash
npm install
npm run build
npm start
```

Abrí <http://localhost:3000>. El servidor también muestra la dirección de tu red local (por ejemplo `http://192.168.0.10:3000`) para abrir la app desde el celular conectado al mismo Wi-Fi.

### Modo desarrollo

```bash
npm run dev
```

Levanta la API en el puerto 3000 y la interfaz con recarga en caliente en <http://localhost:5173>.

### Variables de entorno (opcionales)

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `PORT` | `3000` | Puerto del servidor |
| `HOST` | `0.0.0.0` | Interfaz de red. Usá `127.0.0.1` para que sólo sea accesible desde tu computadora. |
| `DB_PATH` | `data/indoor.db` | Archivo de la base de datos SQLite |
| `BACKUPS_DIR` | `data/backups` | Carpeta de copias automáticas |

## Datos y copias de seguridad

- Los datos se guardan en `data/indoor.db` (SQLite). Esa carpeta no se sube a git.
- El servidor crea una copia automática por día y otra antes de cada restauración o borrado (se conservan las últimas 30) en `data/backups/`.
- Desde **Ajustes** podés descargar una copia completa en JSON (incluye fotos) y restaurarla en cualquier momento o en otra computadora.
- Si venías usando la versión anterior (inventario y lista de pendientes separados), la base y las copias viejas se convierten solas al formato nuevo: el inventario pasa a "Lo tengo" y los pendientes a "Me falta".

## Cómo se calculan los valores

- **Valor del equipamiento** = Σ (precio × cantidad) de lo que tenés hoy.
- **Dinero invertido** = equipos que tenés (o tuviste, si los reemplazó un upgrade) marcados para sumar a lo invertido + gastos registrados.
- **Necesario para completar** = Σ (precio estimado × cantidad) de lo que te falta. **Upgrades planeados** = Σ (precio de la meta × cantidad del equipo).
- **Disponible** = presupuesto − invertido. **Te falta / te sobraría** = presupuesto − invertido − necesario (opcionalmente − upgrades).
- **% completado** = lo que tengo ÷ (lo que tengo + lo que falta). También se muestra el avance por inversión: invertido ÷ (invertido + necesario).

### Producción por tanda

- **Producción** = plantas × rendimiento por planta (o la producción total que cargues).
- **Ingreso** = producción × precio por unidad (g, kg o unidades).
- **Electricidad** = Σ (watts × horas por día) × días de la tanda ÷ 1000 × precio del kWh.
- **Amortización** (opcional) = dinero invertido en el proyecto ÷ cantidad de tandas en que lo repartís.
- **Ganancia** = ingreso − electricidad − insumos − amortización. **Margen** = ganancia ÷ ingreso.
- **Punto de equilibrio** = costos ÷ precio por unidad. **Recupero** = invertido ÷ (ingreso − electricidad − insumos).
- **Escenarios**: producción ± el porcentaje de variación que elijas.

## Tests

```bash
npm test          # tests de API y cálculos (Vitest)
npm run typecheck # verificación de tipos
```

Prueba end-to-end de la interfaz (opcional, requiere [Playwright](https://playwright.dev) con Chromium instalado y el servidor corriendo sobre una base vacía):

```bash
PORT=3100 DB_PATH=/tmp/indoor-e2e.db npm start
BASE_URL=http://localhost:3100 npm run test:e2e
```

## Tecnología

- **Frontend:** React 19 + TypeScript + Tailwind CSS 4, React Router, iconos Lucide, gráficos con Recharts.
- **Backend:** Express 5 + SQLite (`node:sqlite`), validación con Zod (los mismos esquemas se usan en el navegador y en el servidor).

```
shared/   Esquemas de validación, tipos y cálculos (compartidos)
server/   API REST, base de datos y copias de seguridad
src/      Interfaz: páginas, componentes reutilizables, formularios y gráficos
tests/    Tests de API, cálculos, producción y migración
e2e/      Prueba end-to-end de la interfaz
```
