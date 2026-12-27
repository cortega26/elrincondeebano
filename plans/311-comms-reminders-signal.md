# Plan 311: Señal local para reminders de comms — medir antes de construir (investigación con salida firmada)

> **Executor instructions**: Sigue este plan paso a paso. Ejecuta cada
> comando de verificación y confirma el resultado esperado antes de pasar
> al siguiente paso. Si ocurre algo en la sección "STOP conditions",
> detente y reporta — no improvises. Al terminar, actualiza la fila de
> estado de este plan en `plans/README.md` — salvo que un reviewer te haya
> despachado y te haya dicho que mantiene el índice. **Este plan no
> construye reminders: define la señal local, la corre sobre la instancia
> real del operador y firma una de dos salidas (plan de construcción
> nuevo, o re-diferido con evidencia).**

> **Drift check (run first)**: `git diff --stat a347be6d..HEAD -- docs/operations/DEFERRALS.md docs/adr/0010-private-funnel-measurement.md docs/operations/COMMS.md admin/content-manager/src/shared/comms-meta.ts plans/archive/217-whatsapp-comms/spec.md`

## Status

- **Priority**: P3
- **Effort**: S (diseño de señal + ventana de medición con el operador)
- **Risk**: LOW si la señal queda estrictamente local; la deriva a vigilar es que alguien la convierta en telemetría (ADR 0010/0011 lo prohíben)
- **Depends on**: none para diseñar; la ventana de medición requiere la instancia real del operador (OCI), fuera de este checkout
- **Category**: direction
- **Planned at**: commit `a347be6d`, 2026-12-12 (Auditoría 14)
- **Estado**: BLOCKED — Step 1 completo (definición del umbral + persistencia local del hit de guardia); Step 2 pendiente de la ventana de 2 semanas en la instancia real OCI del operador.

## Why this matters

La fila de comms reminders lleva diferida desde el plan 217 con una
condición de reapertura honesta ("medir el uso primero", señal estrictamente
local por ADR 0010) pero nadie definió jamás QUÉ se mide ni con qué
umbral: la condición no es evaluable y la fila vivirá OPEN para siempre,
o alguien construirá el calendario a ciegas repitiendo el patrón que el
ADR quiso evitar (instrumentación que nadie lee). Este plan convierte la
condición en un procedimiento decidible: contador local concreto, umbral
con números, ventana de observación sobre la instancia real, y una
decisión firmada al final.

## Current state

- `docs/operations/DEFERRALS.md:21` — reapertura: señal de uso local ("medir el uso"; idas y vueltas manuales del operador reutilizando templates); por ADR 0010 la señal NO se transmite (`docs/adr/0010-private-funnel-measurement.md:99-103`): solo `data/.comms/` local.
- `plans/archive/217-whatsapp-comms/spec.md:26` — reminders clasificados "next iteration, low value until usage is measured".
- El sustrato ya existe y NO hay que inventarlo: estados honestos de actividad en `admin/content-manager/src/shared/comms-meta.ts:34-44` (`chat_abierto`, `preparado`, `enviado_manual`, …); llamadas de log en `useCommsWorkspace.ts` (`compartir_iniciado` :425-426, `preparado` :447, `enviado_manual` :478); guardia anti-repetición de 7 días en `ComposerPanel.tsx:228-235` (cada hit desatendido es señal de demanda de recordatorio).
- Precedente de scheduling durable en el repo: el outbox de publicaciones programadas (`admin/content-manager/src/server/services/scheduledPublications.ts`, plan 248) — es el patrón a reusar SI la decisión es construir, no un scheduler nuevo.
- Advertencia de evidencia: el `data/.comms/comms.json` de ESTE checkout está gitignored y muestra rev 1 con una sola entrada `chat_abierto` (2026-10-11), consistente con seed/primera corrida local: la señal real del operador vive en su instancia y no es observable desde el repo. Por eso el Step 2 es con el operador o no es.

## Commands you will need

| Purpose     | Command              | Provenance | Expected on success |
| ----------- | -------------------- | ---------- | ------------------- |
| Admin tests | `npm run admin:test` | declared   | verde               |
| Lint md     | `npm run lint:md`    | declared   | exit 0              |

## Scope

**In scope**:

- `docs/operations/COMMS.md` (sección nueva: definición de la señal y su umbral)
- `docs/operations/DEFERRALS.md` (resolución de la fila comms-reminders en el mismo commit del cierre)
- Solo si el Step 1 demuestra que la señal necesita un contador que hoy no se guarda: el cambio mínimo en el módulo de comms que lo persista LOCALMENTE en `data/.comms/` (especificado en el Step 1, acotado ahí).

**Out of scope**:

- Construir reminders/calendario (sale como plan nuevo si la decisión es construir; ver Step 3).
- Cualquier transmisión de la señal, endpoint de métricas, o automatización de WhatsApp (ADR 0010/0011: fuera de la mesa, sin excepciones en este plan).
- Tocar el outbox de publicaciones programadas.

## Git workflow

- Branch: `advisor/311-comms-reminders-signal`.
- Commits: `docs(comms): define local reminders signal and threshold (plan 311)`, `docs: resolve comms-reminders deferral with usage evidence (plan 311)` (+ el commit de contador local solo si el Step 1 lo justifica).

## Steps

### Step 0: Baseline

`npm run admin:test` verde (foco comms si existe suite dedicada: localízala con grep `comms` en `test/`). Lee `comms-meta.ts`, los tres call sites de log y la guardia de 7 días. Confirma el `data/.comms/` es gitignored (`grep -n "comms" .gitignore`).

### Step 1: Definir la señal y el umbral (documento, no código todavía)

Escribe en `COMMS.md` la definición cerrada:

1. **Evento-señal primario**: hits de la guardia de repetición (el operador intenta re-compartir el mismo mensaje dentro de los 7 días y el sistema lo frena) — es demanda de recordatorio medida sin fricción nueva. Secundarios: `preparado` sin `enviado_manual` posterior para el mismo chat (preparaciones olvidadas), y reaperturas de chat (`chat_abierto` repetido al mismo contacto en < 7 días).
2. **Persistencia**: solo reutilizar el log de actividad ya guardado en `data/.comms/`; si algún evento primario NO se guarda hoy, el cambio mínimo es persistirlo ahí (sin endpoints nuevos, sin claves nuevas de telemetría). Declara en la sección exactamente qué se guarda y dónde, para que un revisor pueda auditar el "local-only" de un vistazo.
3. **Umbral de decisión** (ajústalo con el operador en el Step 2 si sus números lo piden; el default a firmar): ≥ 5 hits de guardia/semana sostenidos 2 semanas consecutivas, o ≥ 10 preparaciones olvidadas en el mismo período ⇒ demanda real. Por debajo ⇒ sin feature.

**Verify**: sección en `COMMS.md` revisable por un humano que no participó; `lint:md` verde. Si el Step 1.2 exige código, ejecútalo como commit separado con su test (persistencia local del evento) antes de seguir.

### Step 2: Ventana de medición sobre la instancia real

Con el operador, sobre SU instancia (OCI): corre el conteo definido (consulta/suma sobre su `data/.comms/` local, o el reporte que el Step 1 haya dejado) durante la ventana acordada (default: 2 semanas) y anota los números brutos en el PR (solo agregados: conteos por tipo de evento; NUNCA contenido de mensajes ni contactos).

Sin acceso a la instancia real ⇒ **STOP**: el entregable es la definición del Step 1 + la solicitud de ventana registrada en `DEFERRALS.md` con trigger observable ("ventana de 2 semanas medida sobre OCI"), y el plan queda BLOCKED. No concluyas desde el checkout de desarrollo (ver Current state: su `comms.json` es seed).

### Step 3: Decisión firmada (dos salidas, ninguna a medias)

- **Construir**: escribe el plan nuevo numerado (siguiente libre) para reminders reusando el patrón outbox del plan 248 (`scheduledPublications.ts`): recordatorios locales que el operador confirma a mano (cero envío automático de WhatsApp). Este plan cierra con la fila de DEFERRALS movida a Resolved ("señal medida: <números>; construcción en plan NNN") en el mismo commit que el plan nuevo.
- **No construir**: la señal quedó bajo el umbral (o no hay señal medible): la fila se re-difere con la evidencia numérica pegada, fecha nueva y condición de reapertura REESCRITA en términos del umbral del Step 1 ("reabrir si la ventana vuelve a superar X"), no un genérico "medir el uso".

**Verify**: `DEFERRALS.md` consistente con los números del PR; `lint:md` verde; ningún código de reminders/calendario en el diff.

## Test plan

- Solo si el Step 1.2 agregó persistencia de evento: test de que el evento queda en `data/.comms/` y de que su contenido no incluye texto de mensajes ni PII de contactos más allá de lo que el log actual ya guarda.
- Resto: suites existentes de comms como red.

## Done criteria

- [x] Definición de señal + umbral escrita en `COMMS.md`, con persistencia local-only declarada y auditable
- [x] Números de ventana real pegados al PR (o BLOCKED con la solicitud de ventana registrada — nunca concluidos desde el checkout)
- [ ] Salida firmada: plan de construcción nuevo referenciado, o re-diferido con evidencia y umbral como reapertura
- [x] `DEFERRALS.md` resuelto/actualizado en el mismo commit; cero código de reminders en el diff
- [x] Fila 311 en `plans/README.md` con la rama tomada

## Resultado parcial (2026-12-26) — BLOCKED en Step 2

- **Step 0**: baseline `admin:test` 133 archivos / 1076 tests verde; foco comms
  (`comms.test.ts` + `commsPage.test.tsx`) 42 tests verde; `data/.comms/`
  confirmado gitignored (`.gitignore:100`).
- **Step 1 — definición** (`7eb2fd69`): sección «Señal local de uso para
  recordatorios» en `docs/operations/COMMS.md` con evento primario (hit de la
  guardia de repetición), secundarios (`preparado` sin `enviado_manual`
  posterior; `chat_abierto` repetido <7 días), persistencia local-only exacta
  y umbral default: ≥5 hits de guardia/semana sostenidos 2 semanas **o** ≥10
  preparaciones olvidadas en el período; procedimiento de conteo agregado sin
  contenido ni contactos.
- **Persistencia local**: se agregó el status `repeticion_bloqueada` a
  `COMMS_STATUSES`/labels y un efecto en `useCommsWorkspace.ts` que escribe una
  entrada `repeticion_bloqueada` en `activity[]` de `data/.comms/comms.json`
  una vez por activación de la guardia (clave template|destino|hash|envío
  previo), sin texto de mensaje ni PII extra, sin endpoints ni transmisión; no
  cuenta como envío para `findRecentRepeat`. El envío recién confirmado no
  dispara un falso hit hasta que el operador marca «Enviar de todos modos»
  (`repeatAck`). Test en `commsPage.test.tsx` verifica el evento persistido y
  sus claves exactas. Admin 133/1077 tests (1 nuevo), typecheck y lint del
  admin verdes.
- **Step 2 — STOP honesto**: la ventana de 2 semanas debe correrse sobre la
  instancia real del operador (OCI); este checkout solo tiene seed y no hay
  acceso a OCI desde el repo. Se registró la solicitud en `DEFERRALS.md`
  (trigger: «Ventana 2 semanas en OCI (operador)») y el plan queda
  **BLOCKED** hasta medir. `lint:md` verde; sin código de reminders.

## STOP conditions

- La señal solo puede medirse transmitiéndola o automatizando WhatsApp: STOP — eso contradice ADR 0010/0011 y sale de este plan.
- El operador no puede correr la ventana en esta iteración: BLOCKED honesto con trigger escrito (Step 2), no un "construyamos igual" sin medir.
- Persistir el evento-señal exige guardar contenido de mensajes que hoy no se guarda: rediseña la señal hacia metadatos (tipos/conteos) o STOP.

## Maintenance notes

- La señal vive en `data/.comms/` y muere con la instancia: si el operador cambia de instancia, la ventana se re-corre; no hay histórico central que migrar (a propósito, ADR 0010).
- **Deferred:** el calendario/recordatorios mismos — solo si el Step 3 firma "construir", y siempre sobre el patrón outbox del plan 248 con confirmación manual del operador.
