# Business MCP — El Rincón de Ébano

Servidor MCP local (stdio) para operar el catálogo desde Codex, Claude Code u
OpenCode. **No escribe JSON ni ejecuta git por su cuenta**: es un cliente de la
API del Content Manager, que sigue siendo el único escritor del catálogo.

```
Cliente MCP (Codex / Claude Code / OpenCode)
        │ stdio
        ▼
admin/business-mcp  ──HTTP──►  Content Manager (127.0.0.1:3000)
                                    ├── ProductService / change-sets
                                    ├── publicaciones + jobs
                                    └── git pull / push-pending
```

## Requisitos

- Node 24.x (`engines: >=24 <25`).
- Content Manager corriendo en modo operador:

  ```bash
  npm run admin:dev        # o npm run admin:start
  # ADMIN_MODE=operator para permitir escrituras
  ```

- GitHub CLI autenticado (`gh auth login`) solo si vas a usar `merge_pr`.

## Compilar

```bash
npm run mcp:build        # tsc → admin/business-mcp/dist
npm run mcp:validate     # lint + typecheck + test + build
```

El binario queda en `admin/business-mcp/dist/index.js`. Usa **ruta absoluta**
en la configuración del cliente: el proceso MCP puede arrancar desde otro
directorio.

## Variables de entorno

| Variable                   | Default                 | Uso                                                                  |
| -------------------------- | ----------------------- | -------------------------------------------------------------------- |
| `EBANO_ADMIN_URL`          | `http://127.0.0.1:3000` | Origen del admin (sin `/api/v1`).                                    |
| `EBANO_ADMIN_CREDENTIAL`   | —                       | Credencial para un admin no loopback (`x-admin-credential`).         |
| `EBANO_ALLOW_WRITES`       | `0`                     | `1` habilita las tools de escritura. Sin esto, todo es solo lectura. |
| `EBANO_ALLOW_REMOTE_ADMIN` | `0`                     | `1` permite un admin remoto; exige `https`.                          |
| `EBANO_TIMEOUT_MS`         | `30000`                 | Timeout HTTP (1000–120000).                                          |
| `EBANO_JOB_WAIT_MS`        | `30000`                 | Espera máxima de jobs; `0` devuelve el job sin esperar.              |
| `EBANO_GH_BIN`             | `gh`                    | Binario de GitHub CLI.                                               |
| `EBANO_GH_REPO`            | —                       | `owner/repo` explícito para `merge_pr` (recomendado).                |

## Configuración por cliente

### Codex

`~/.codex/config.toml` (o `.codex/config.toml` del proyecto):

```toml
[mcp_servers.ebano]
command = "node"
args = ["<repo>/admin/business-mcp/dist/index.js"]
cwd = "<repo>"
startup_timeout_sec = 20
tool_timeout_sec = 120
default_tools_approval_mode = "writes"   # pide aprobación para tools no read-only
enabled = true

[mcp_servers.ebano.env]
EBANO_ALLOW_WRITES = "1"
EBANO_GH_REPO = "cortega26/elrincondeebano"
```

Con `default_tools_approval_mode = "writes"`, Codex usa `readOnlyHint` para
distinguir lecturas de escrituras. Deja `EBANO_ALLOW_WRITES` sin definir para
una sesión de consulta.

### Claude Code

Comando:

```bash
claude mcp add --transport stdio ebano -- \
  node <repo>/admin/business-mcp/dist/index.js
```

O `.mcp.json` en la raíz del repo:

```json
{
  "mcpServers": {
    "ebano": {
      "type": "stdio",
      "command": "node",
      "args": ["<repo>/admin/business-mcp/dist/index.js"],
      "env": {
        "EBANO_ALLOW_WRITES": "1",
        "EBANO_GH_REPO": "cortega26/elrincondeebano"
      }
    }
  }
}
```

### OpenCode

`opencode.jsonc` (global o del proyecto), bajo `mcp.servers`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "ebano": {
        "type": "local",
        "command": ["node", "<repo>/admin/business-mcp/dist/index.js"],
        "cwd": "<repo>",
        "environment": {
          "EBANO_ALLOW_WRITES": "1",
          "EBANO_GH_REPO": "cortega26/elrincondeebano",
        },
      },
    },
  },
}
```

También puedes usar el CLI:

```bash
opencode mcp add ebano --env EBANO_ALLOW_WRITES=1 -- \
  node <repo>/admin/business-mcp/dist/index.js
```

## Tools

| Tool                   | Tipo      | Qué hace                                                                                        |
| ---------------------- | --------- | ----------------------------------------------------------------------------------------------- |
| `system_status`        | lectura   | Salud del admin, revisión del catálogo, rama y estado de git.                                   |
| `catalog_overview`     | lectura   | Activos, archivados, agotados, sin imagen y categorías.                                         |
| `product_search`       | lectura   | Búsqueda paginada con precio efectivo.                                                          |
| `product_get`          | lectura   | Detalle por id o SKU.                                                                           |
| `product_history`      | lectura   | Historial filtrado por producto.                                                                |
| `publish_preview`      | lectura   | Preflight y validaciones sin escribir.                                                          |
| `job_status`           | lectura   | Job por id o lista de jobs activos/recuperados.                                                 |
| `pricing_audit`        | lectura   | Auditoría privada de precios: costo, piso, margen, estado y advertencias.                       |
| `pricing_coverage`     | lectura   | Cobertura de costo/mapeo, estados y margen promedio sobre activos.                              |
| `pricing_product`      | lectura   | Detalle de precio/margen/ofertas de un producto por id o SKU.                                   |
| `pricing_settings`     | mixta     | Lee o actualiza la fórmula (markup 20% + $500, vigencia); update exige `EBANO_ALLOW_WRITES=1`.  |
| `pricing_map`          | escritura | Mapea competencia/precios (regular, promo, fin) y costo; `expected_rev` opcional.               |
| `pricing_record`       | escritura | Registra costo manual/puesto en tienda, pack/unidad y campos de competencia.                    |
| `pricing_unmap`        | escritura | Quita la competencia de un producto y conserva su costo manual.                                 |
| `pricing_promos`       | lectura   | Lista productos con promo/riesgo/oferta y las ofertas/outbox del dominio.                       |
| `pricing_apply_offer`  | escritura | Aplica un descuento al catálogo por la saga de oferta; exige `confirm: true`.                   |
| `pricing_revert_offer` | escritura | Revierte una oferta aplicada/expirada y restaura el descuento; exige `confirm: true`.           |
| `product_create`       | escritura | Crea un producto con `command_id` idempotente.                                                  |
| `product_update`       | escritura | Edita campos; reintenta una vez si hay `409`.                                                   |
| `product_image_upload` | escritura | Sube una imagen por el pipeline canónico del admin y devuelve `image_path` + `image_avif_path`. |
| `product_bulk_update`  | escritura | Preview/apply de cambios masivos (máx. 100; apply exige `confirm`).                             |
| `product_archive`      | escritura | `is_archived=true`.                                                                             |
| `product_restore`      | escritura | `is_archived=false`.                                                                            |
| `product_delete`       | escritura | Purga con `confirm: true`; exige archivado previo (sin bypass).                                 |
| `publish`              | escritura | Commit + push opcional; exige `confirm` y prohíbe push a `main`.                                |
| `git_sync`             | escritura | `git pull --rebase` por el admin; exige `confirm`.                                              |
| `git_push_pending`     | escritura | Empuja commits pendientes; `confirm` y prohíbe `main`/`master`.                                 |
| `merge_pr`             | escritura | Merge por `gh` con checks verdes y `--match-head-commit`; `confirm`.                            |

### Precios privados (plan 296 Fases 2 y 3a)

Costos, competencia, márgenes y ofertas viven **solo** en el dominio privado
del admin (`data/.pricing/pricing.json`, gitignored, `0600`); nunca se copian a
`data/product_data.json`, `dist/` ni al manifiesto de publicación. El MCP lee
la API (`pricing_audit`, `pricing_coverage`, `pricing_product`, `pricing_promos`)
y escribe solo con `EBANO_ALLOW_WRITES=1` (`pricing_map`, `pricing_record`,
`pricing_unmap`, `pricing_settings`, `pricing_apply_offer`,
`pricing_revert_offer`). `expected_rev` es opcional en las escrituras: si se
omite, el MCP lee la revisión actual y reintenta una vez ante `409`.
`pricing_apply_offer` y `pricing_revert_offer` además exigen `confirm: true`.

La fórmula confirmada es markup sobre costo:
`piso = ceil(costo × (1 + min_markup_percent/100)) + fixed_fee_clp` (default
20% + $500 CLP). La UI del admin está en `/pricing` (Auditoría, Mapeo, Ajustes)
y también funciona en modo read-only para consulta. `publish` y
`publish_preview` quedan bloqueados si una oferta venció y no se revirtió.

### Flujo recomendado

1. `system_status` — confirma que el admin responde y en qué rama estás.
2. `product_search` / `product_get` — lee antes de escribir.
3. `product_image_upload` — si el producto lleva foto, sube la imagen y usa los
   paths devueltos (`image_path`, `image_avif_path`).
4. `product_create` / `product_update` o `product_bulk_update` (`mode: "preview"` primero).
5. `publish_preview` — revisa checks y validaciones.
6. `publish` con `push: false` o en una rama de trabajo.
7. Abre un PR y usa `merge_pr` solo con checks verdes.

## Seguridad

- **Solo lectura por defecto.** `EBANO_ALLOW_WRITES=1` es obligatorio para
  cualquier tool que escriba.
- **Solo loopback por defecto.** Un admin remoto exige
  `EBANO_ALLOW_REMOTE_ADMIN=1` y `https`.
- **Sin secretos en logs.** La credencial se lee del entorno y nunca se
  devuelve en las respuestas.
- **Purga irreversible por API.** `DELETE /products/:id` no persiste el change
  set, así que `/change-sets/:id/undo` no puede revertirla. El snapshot `before`
  queda en el historial; los backups locales solo cuentan si se crearon aparte.
- **Sin push a `main`.** `publish` rechaza `push: true` en ramas protegidas y
  `git_push_pending` rechaza operar sobre `main`/`master`.
- **Merge disciplinado.** `merge_pr` exige PR abierto, `MERGEABLE`, `CLEAN`,
  sin cambios solicitados, checks verdes y fija el SHA del head. No usa
  `--force` ni `--admin`.
- **Precios privados y publish.** `publish`/`publish_preview` se bloquean (y las
  publicaciones programadas re-chequean al dispararse) si hay una oferta de
  precio vencida sin revertir; el error solo nombra `offer_id`/`product_id`.
- **Confirmación no es aprobación humana.** `confirm: true` evita accidentes,
  no prompt injection. Para operar con LLM en producción, usa la aprobación de
  escrituras del cliente (Codex `writes`, permisos de OpenCode/Claude).

## Pruebas

```bash
npm run mcp:test         # vitest, sin red
npm run mcp:test:coverage # umbrales de cobertura del workspace
npm run mcp:lint
npm run mcp:typecheck
npm run mcp:build
```

Los tests usan un `AdminApi` falso y transporte MCP en memoria; no requieren
el admin ni `gh`.

## Solución de problemas

| Síntoma                         | Causa / arreglo                                                                      |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `ADMIN_UNAVAILABLE`             | El admin no está corriendo o `EBANO_ADMIN_URL` apunta a otro puerto.                 |
| `WRITES_DISABLED`               | Falta `EBANO_ALLOW_WRITES=1` en el entorno **del servidor MCP** y reiniciar.         |
| `publish_preview` falla con 403 | El admin está en `read-only`; la ruta de preview es POST. Usa `ADMIN_MODE=operator`. |
| `CONFIRMATION_REQUIRED`         | La tool destructiva necesita `confirm: true`.                                        |
| `MERGE_BLOCKED`                 | Checks pendientes/rojos, PR en borrador o `reviewDecision` bloqueante.               |
| `GH_UNAVAILABLE`                | Instala `gh` y ejecuta `gh auth login`.                                              |
| `EBANO_GH_REPO` inválido        | Usa `owner/repo` o `host/owner/repo`.                                                |
| El cliente no ve tools          | Verifica la ruta absoluta a `dist/index.js` y que `npm run mcp:build` corrió.        |

Los diagnósticos del servidor van a **stderr**; stdout pertenece al protocolo
MCP y no debe contaminarse.
