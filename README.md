# Indoor Manager

Administrador de **equipamiento, lista de compras y presupuesto** para un espacio de cultivo indoor.
Sirve para saber qué equipos tenés, qué te falta comprar, cuánto cuesta y cuánto dinero te falta para completar la instalación.

> No es una app de seguimiento de plantas ni de instrucciones de cultivo: es una herramienta de gestión de materiales, equipos y compras.

Todos los importes se manejan en **pesos argentinos (ARS)**.

## Funcionalidades

| Sección | Qué hace |
| --- | --- |
| **Dashboard** | Total de elementos, equipamiento que tenés, pendientes, compras realizadas, valor del equipamiento, dinero necesario para completar, % completado con barra de progreso, inversión por categoría, gasto mensual, próximas compras y avance por proyecto. |
| **Mi equipamiento** | Inventario con nombre, categoría, marca, modelo, cantidad, precio pagado, fecha de adquisición, estado (Nuevo/Usado/Dañado), ubicación, foto opcional y observaciones. Agregar, editar, duplicar y eliminar. |
| **Pendientes** | Lista de compras con descripción, cantidad, precio estimado unitario, total automático, prioridad (Urgente/Alta/Media/Baja), estado (Pendiente/Comprado/Descartado), tienda, URL y notas. Al marcar como comprado se registra el precio real y el elemento pasa solo al inventario (con soporte de compras parciales y opción de revertir). |
| **Presupuesto** | Presupuesto máximo por proyecto, gastos adicionales, costo de lo pendiente, dinero invertido, disponible, faltante, comparación disponible vs. necesario, plan de compras por prioridad y cambios de precios. |
| **Historial de compras** | Todas las compras (equipos y gastos) con filtros por tipo, período y categoría, gráfico mensual y exportación CSV. |
| **Proyectos** | Proyectos independientes (p. ej. Indoor principal, DWC, Ventilación, Eléctrica), cada uno con su inventario, lista de compras, presupuesto y % de avance. |
| **Categorías** | 12 categorías predeterminadas + categorías personalizadas con icono y color. |
| **Proveedores** | Registro de tiendas con contacto, total comprado y pendientes. Se crean automáticamente al escribir una tienda nueva en un formulario. |
| **Notas** | Notas generales o por proyecto, con fijado. |
| **Ajustes** | Tema oscuro/claro, copia de seguridad completa (JSON con fotos), restauración, copias automáticas diarias, exportación CSV y borrado total. |

Extras: buscador global (<kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd>), filtros por categoría y prioridad, ordenamiento por precio, historial de precios por producto, diseño responsive (celular y computadora), modo oscuro predeterminado.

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

## Cómo se calculan los valores

- **Valor del equipamiento** = Σ (precio pagado × cantidad) de todo el inventario.
- **Dinero invertido** = equipos marcados como "compra" + gastos registrados (envíos, instalación, etc.).
- **Necesario para completar** = Σ (precio estimado × cantidad) de los pendientes en estado *Pendiente*.
- **Disponible** = presupuesto − invertido. **Te falta / te sobraría** = presupuesto − invertido − necesario.
- **% completado** = equipos en inventario ÷ (equipos + pendientes). También se muestra el avance por inversión: invertido ÷ (invertido + necesario).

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
tests/    Tests de API y cálculos
e2e/      Prueba end-to-end de la interfaz
```
