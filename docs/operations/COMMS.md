# Mensajes de WhatsApp (módulo privado del admin)

Decisión y límites: [ADR 0011](../adr/0011-private-whatsapp-comms-module.md) · Plan 217.

## Arranque

```bash
npm run admin:build        # una vez, o tras actualizar
ADMIN_MODE=operator npm run admin:start
# abrir http://127.0.0.1:3000/comms  (atajo: g, w)
```

Guardar plantillas o destinos requiere el modo `operator`. En loopback no
se pide credencial; en modo remoto (`ADMIN_REMOTE_ORIGIN`) toda petición
requiere `x-admin-credential`.

## Uso

**Responder a un vecino** (meta: 3 interacciones con contacto ya guardado):

1. Pestaña «Responder a vecino», escribe parte del tema (`/` enfoca el
   buscador) y pulsa **Enter**: se elige la primera coincidencia.
2. Elige el **Destino**, o «Pegar un número…» para un número nuevo; ese número
   no se guarda.
3. Pulsa **Abrir chat con mensaje** y luego **Enviar** dentro de WhatsApp.

Medido en E2E: buscar + Enter, elegir destino, abrir chat. Son 3 acciones,
más el Enviar obligatorio de WhatsApp. `{nombre}` se completa con el nombre
del contacto guardado.

**Promoción al grupo**:

1. Pestaña «Mensaje nuevo», plantilla «Promoción de producto».
2. Busca el producto del catálogo. El precio, la oferta, el enlace y la foto
   salen del catálogo real. Marca «Revisé que hay stock real»: es
   obligatorio, porque el stock del catálogo se edita a mano.
3. Destino: el grupo. Para el texto con imagen:
   - **Escritorio**: «Copiar imagen» → «Abrir WhatsApp y elegir el grupo» →
     elige el grupo → pega la imagen (Ctrl+V) → Enviar.
   - **Si el navegador admite compartir archivos**: «Compartir texto +
     imagen» → WhatsApp → grupo → Enviar.
   - Si el grupo no aparece en el selector: «Copiar mensaje» y pégalo en el
     grupo.
4. Después de enviar, pulsa «Sí, marcar como enviado». Solo así queda
   registrado como enviado.

Si el mismo texto ya fue al mismo destino en los últimos 7 días, el envío se
bloquea hasta que lo confirmes.

## Señal local de uso para recordatorios (plan 311)

Los recordatorios/calendario siguen diferidos hasta medir demanda real. Por
ADR 0010 la señal es estrictamente local (`data/.comms/`), sin transmisión ni
analítica nueva. Esta sección define qué se mide y con qué umbral para que la
condición de reapertura sea evaluable.

### Evento primario: hit de la guardia de repetición

- **Cuándo**: el compositor detecta el mismo `text_hash` + destino
  (`destination_id`, incluido `null` para número pegado) que un
  `enviado_manual` o `compartir_iniciado` de los últimos 7 días
  (`REPEAT_WINDOW_DAYS = 7`); muestra el aviso «Este mismo texto ya fue…» y
  bloquea hasta confirmar.
- **Persistencia local**: una entrada en `activity[]` de
  `data/.comms/comms.json` con `status: "repeticion_bloqueada"` y los campos
  que el log ya guarda: `id`, `at`, `template_id`, `template_title`,
  `destination_id`, `destination_alias`, `status`, `text_hash`. Se escribe una
  vez por activación de la guardia y borrador/destino/texto (clave
  `template|destino|hash|envío previo`), no en cada render. Un envío recién
  confirmado en la misma sesión no registra un falso hit hasta que el operador
  marca «Enviar de todos modos». No guarda el texto
  del mensaje ni teléfonos nuevos, no agrega endpoints ni envíos, y
  `data/.comms/` está gitignored. `repeticion_bloqueada` no es un envío para
  `findRecentRepeat` (no extiende la ventana de 7 días).
- **Medición**: contar entradas con `status: "repeticion_bloqueada"` por semana
  ISO dentro de la ventana.

### Señales secundarias (derivadas del mismo log, sin código nuevo)

- **Preparaciones olvidadas**: entradas `preparado` sin un `enviado_manual`
  posterior para el mismo `destination_id` + `template_id` + `text_hash`
  dentro de los 7 días siguientes.
- **Reaperturas de chat**: segunda o posterior entrada `chat_abierto` para el
  mismo `destination_id` en menos de 7 días.

### Umbral de decisión (default; el operador puede ajustarlo con números)

- **Construir reminders** si en una ventana de **2 semanas consecutivas**:
  ≥ 5 hits de guardia por semana sostenidos las 2 semanas, **o** ≥ 10
  preparaciones olvidadas en el mismo período.
- **Por debajo** del umbral: no construir; re-diferir con los números medidos
  y la misma condición numérica como disparador de reapertura (no un genérico
  «medir el uso»).

### Cómo medir la ventana (solo agregados)

1. En la instancia real del operador (OCI), leer localmente
   `data/.comms/comms.json`.
2. Contar por tipo las entradas de `activity[]` según las definiciones de
   arriba; agrupar los hits de guardia por semana.
3. Registrar en el PR solo conteos agregados (hits de guardia, preparaciones
   olvidadas, reaperturas; N y fechas de la ventana). Nunca copiar
   `destination_alias`, teléfonos, `template_title`, `text_hash` ni texto de
   mensajes.
4. La ventana default es de 2 semanas; sin acceso a la instancia real o sin
   ventana medida, la decisión queda **BLOCKED** (el `comms.json` de este
   checkout es seed y no sirve como evidencia).

## Qué NO hace (límites reales)

- No envía nada: WhatsApp siempre exige pulsar Enviar.
- No adjunta imágenes por enlace. `wa.me` solo lleva texto.
- No publica en el grupo por API (la Groups API no aplica; ver ADR).
- No sabe quién te escribió: el destinatario siempre lo eliges tú.
- Por defecto no funciona desde el teléfono: el admin escucha en 127.0.0.1.
  Con el despliegue remoto (`ADMIN_REMOTE_ORIGIN` detrás de Cloudflare
  Access, credencial en cada petición) sí; ver
  [ADR 0011](../adr/0011-private-whatsapp-comms-module.md).

## Datos, respaldo y privacidad

- Archivo: `data/.comms/comms.json` (gitignored, modo 0600). Guarda las
  últimas 10 versiones como `comms.json.backup_*` en la misma carpeta.
- **Exportar respaldo** (panel «Respaldo») descarga un JSON versionado
  (`format: rincon-comms-backup`). Incluye teléfonos: guárdalo fuera del repo.
- **Importar** valida el formato y los ids, y pide confirmación antes de
  reemplazar todo.
- Recuperar una versión anterior manualmente: detén el admin y copia el
  `comms.json.backup_<fecha>` deseado sobre `comms.json`.

## Rollback

Revertir el commit del plan 217. `data/.comms/` no afecta al catálogo ni al
storefront; puedes conservarlo o borrarlo.
