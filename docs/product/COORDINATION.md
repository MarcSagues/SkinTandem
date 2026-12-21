# SkinTandem · Trabajo compartido entre Claude y Codex

Marc dirige el producto. El objetivo de la beta es pasar de «tengo esta skin» a un intercambio acordado sin tener que venderla ni buscar a cada trader fuera de la web. El intercambio se ejecuta manualmente en Steam. La interfaz sigue en inglés.

Este tablero en la rama principal recoge las prioridades y el estado actual. Cada fila deriva de un ticket del [plan original](backlog.json). Sus estados de 2026 son históricos. El código de la rama de trabajo y sus pruebas muestran lo que falta por integrar. Una conversación privada o una copia local antigua no actualiza el tablero.

## Primera sesión

1. Lee [AGENTS.md](../../AGENTS.md), consulta la rama remota y revisa cambios locales, ramas y PR abiertos. Ejecuta `git fetch origin --prune`, `git status --short --branch` y `git log -1 --oneline origin/main`. Si tienes solo conector de GitHub, consulta el SHA de main y los archivos en ese SHA. No sobrescribas trabajo local.
2. Lee el tablero de `origin/main` y ejecuta `node scripts/work.mjs` en la copia actualizada. Si no tienes el repositorio, pide acceso antes de asumir que ves el mismo código.
3. En una sesión nueva, Claude empieza por **S10-A** y Codex por **S08-B** si siguen disponibles. Ambos trabajan en los mismos problemas de inventario y precio desde capas distintas. El propietario implementa y el otro revisa. Marc puede reasignar una fila. Una asignación no significa que haya una sesión ejecutándose.

## Tablero

| ID | Prioridad | Estado | Responsable | Depende | Archivos de trabajo | Resultado verificable |
| --- | --- | --- | --- | --- | --- | --- |
| S08-A | P0 | VERIFY | Codex | - | packages/pricing/, apps/api/src/pricing/, scripts/start-staging.ps1 | Confirmar en staging que el estado separa BCE y CSFloat. Obtener un precio EUR de tres anuncios válidos o identificar el bloqueo exacto sin exponer claves. |
| S07-A | P0 | VERIFY | Codex | - | packages/steam-adapter/, apps/api/src/inventory-sync.ts | Resincronizar un arma conocida con amuleto. Verificar su nombre o icono en la tarjeta y la revisión. Un amuleto suelto no cuenta. |
| S10-A | P0 | DONE | Claude | - | apps/web/app/components/ItemPreview.tsx, apps/web/app/components/market-inventory.css, apps/web/test/artwork.test.ts | Probar a 375 y 1440 px un arma con cuatro stickers repetidos y un amuleto, otra con cinco y otra sin accesorios. No tapar el botón, conservar el zoom y el foco al cerrar. Adjuntar capturas con datos ficticios. |
| S08-B | P0 | DONE | Claude | - | apps/api/src/pricing/, packages/pricing/, apps/api/test/pricing-queue.test.ts | Evitar que una variante inválida bloquee las siguientes. Probar tres variantes, la primera falla y las otras reciben cotización. Un 401, 403 o 429 detiene el lote y respeta la pausa global. |
| S08-C | P0 | DONE | Claude | - | packages/pricing/src/csfloat.ts, apps/api/src/pricing/csfloat.ts, apps/api/test/inventory-safety.test.ts, apps/api/test/price-tiers.test.ts, apps/api/src/inventory-sync.ts, apps/api/src/service.ts, infra/db/migrations/016_price_tiers.sql, apps/api/test/pricing-queue.test.ts, apps/web/app/pricing-status.ts | Todo ítem intercambiable (armas, stickers, agentes, cajas, grafitis…) con precio al menos una vez al día. Prioridad: anunciados, reservados y en negociación cada 13 min; el resto cada 6 h; un error se reintenta en 30 min. El precio CSFloat vale 26 h. Motivo por ítem sin precio (pendiente, menos de 3 anuncios, error, sin fase). Guardar y mostrar la cuota de CSFloat de las cabeceras x-ratelimit y frenar antes de agotarla. |
| S10-B | P0 | DONE | Claude | - | apps/web/app/components/Inventory.tsx, apps/web/app/pricing-status.ts, apps/web/test/pricing-status.test.ts | Revisar mensajes con cotización parcial, error BCE, falta de acceso, límite y fase desconocida. Dar una acción clara sin pedir claves a jugadores. Mantener el subtotal solo de ítems con precio. |
| S14-A | P0 | DONE | Claude | - | apps/api/test/trade-journey.test.ts | Probar propuesta, contraoferta y doble aceptación concurrente con las mismas skins. Solo una reserva gana. Las otras propuestas quedan sustituidas sin penalización. |
| S24-A | P1 | DONE | Claude | - | apps/web/app/components/LookingFor.tsx, apps/web/test/requests.test.ts | Auditar solicitudes Any, Any knife y Any glove. Verificar coincidencia en ambos sentidos y que Make offer precarga el ítem correcto en móvil. |
| S17-A | P1 | DONE | Claude | S14-A | apps/web/app/components/TradeRoom.tsx, apps/web/app/globals.css, apps/web/app/trade-view.ts, apps/web/app/api-types.ts, apps/web/app/page.tsx, apps/web/test/handoff.test.ts, apps/web/test/trade-view.test.ts | Revisar entrega manual en Steam, lista exacta de objetos y avisos. Nunca presentar un cierre declarado como rechazo de Steam. |
| S18-A | P1 | WAIT | Codex | S07-A, S08-A, S10-A, S10-B, S08-B | docs/qa/inventory.md | Recorrer dos usuarios, inventarios, anuncios y propuestas. Documentar cobertura de precios, fase y amuleto, caducidad y fallos de terceros sin identificadores. |
| S23-A | P1 | WAIT | Codex | S14-A, S17-A, S18-A, S24-A | docs/qa/beta.md | Revisar seguridad, privacidad, métricas y rollback antes de recomendar la beta a Marc. Sin despliegue automático. |
| S16-A | P2 | BLOCKED | Codex | - | docs/adr/ | Hace falta una fuente autorizada para observar un rechazo, acreditar oferta, actores e ítems y notificarlo. No inferirlo por desaparición del inventario. |
| S10-C | P0 | DONE | Claude | - | apps/web/app/components/Inventory.tsx, apps/web/test/inventory-actions.test.ts | Unificar «Sync with Steam» y «Refresh inventory» en un único botón. Mismo resultado y mensajes de S10-B. Sin cambios de API. |
| S10-D | P0 | DONE | Claude | - | apps/web/app/preview.ts, apps/web/app/components/ItemPreview.tsx, apps/web/test/item-details.test.ts | El botón de inspeccionar en el juego no funciona. Steam entrega `steam://run/730//+csgo_econ_action_preview%20<hex>` y la web lo reescribe a otro formato. Reproducir, corregir y explicar los 29 ítems sin enlace. |
| S07-B | P0 | DONE | Claude | - | packages/steam-adapter/src/stickers.ts, packages/steam-adapter/test/inventory.test.ts, apps/web/app/components/Market.tsx | Los amuletos no aparecen con la cuenta de Marc aunque los stickers sí. Solo 1 de 143 ítems guarda amuleto (USP-S Printstream). Encontrar qué amuletos faltan o no se muestran y corregir importación o presentación. |
| S07-C | P0 | DONE | Claude | - | docs/adr/, packages/steam-adapter/src/certificate.ts, packages/steam-adapter/src/inventory.ts, packages/steam-adapter/test/certificate.test.ts | Decisión de Marc: decodificar el enlace de inspección que ya entrega el inventario público (paint_index, seed, stickers con posición, amuletos). Sin endpoints privados ni servidores de inspección. Con paint_index, la fase Doppler y Gamma Doppler sale del catálogo de acabados, nunca del seed ni del float. |
| S07-D | P1 | DONE | Claude | - | apps/web/app/fade.ts, apps/web/test/fade.test.ts, apps/web/app/api-types.ts, THIRD_PARTY_NOTICES.md | Porcentaje de Fade para armas y cuchillos Fade (incluidos Amber y Acid Fade) desde el paint seed que ya entrega Steam. Documentar el algoritmo y su licencia. Sin seed, mostrar «Fade % no disponible». |
| S07-F | P0 | DONE | Claude | S08-C | packages/steam-adapter/src/inventory.ts, packages/contracts/src/index.ts, apps/api/src/inventory-sync.ts, infra/db/migrations/017_item_categories.sql, apps/web/app/request-target.ts, apps/web/app/components/Market.tsx, apps/web/app/api-types.ts | Categorías reales en lugar de «other»: sticker, agente, amuleto, caja o cápsula, grafiti, kit de música, parche, herramienta; Zeus como arma. Filtros y solicitudes «Any sticker», «Any agent»… Sin float, patrón ni inspect donde no aplica. Revisar SMG, escopeta y ametralladora en contracts. |
| S07-E | P1 | DONE | Claude | S07-F | apps/web/app/components/ItemPreview.tsx, apps/web/app/components/Market.tsx, apps/web/app/components/market-inventory.css, apps/web/app/accessories.ts, apps/web/app/api-types.ts, packages/steam-adapter/src/stickers.ts, packages/steam-adapter/src/certificate.ts, packages/steam-adapter/src/inventory.ts, apps/api/src/pricing/csfloat.ts, apps/api/src/service.ts, infra/db/migrations/018_accessory_prices.sql | Tooltip de sticker y amuleto como CSFloat: nombre, desgaste %, slot (del certificado, S07-C), patrón del amuleto y precio de referencia (refresco cada 24 h). Si el número de stickers no cuadra, solo el nombre. |
| S07-G | P0 | DONE | Claude | - | apps/web/test/categories.test.ts, apps/api/test/item-categories.test.ts | Hotfix: la imagen Docker de la web solo contiene apps/web y su build comprueba tipos de las pruebas; una prueba de S07-F importaba packages/contracts y rompió el build del staging. Mover esa comprobación a las pruebas de la API. |
| S07-H | P0 | DONE | Claude | - | packages/steam-adapter/src/stickers.ts, packages/steam-adapter/test/inventory.test.ts | Bug (Marc, 2026-12-21): el AWP Chromatic Aberration tiene 4 stickers y no aparecen. El nombre «THUNDERdOWNUNDER (Holo, Ranked)» lleva una coma dentro del paréntesis y el parser partía la lista en 8 y la descartaba. |
| S09-A | P1 | DONE | Claude | - | packages/contracts/src/index.ts, apps/api/src/service.ts, infra/db/migrations/019_listing_terms.sql, apps/web/app/listing-terms.ts, apps/web/app/components/Inventory.tsx, apps/web/app/components/Market.tsx, apps/web/app/components/TradeRoom.tsx, apps/web/app/globals.css, apps/api/test/listing-pricing.test.ts, apps/web/test/listing-terms.test.ts | Precio de anuncio = estimación × (1 + margen %). Descuento máximo opcional por anuncio. Decisión de Marc (2026-12-21): nunca bloquear; si la oferta queda por debajo del mínimo o tiene ítems sin precio, avisar siempre a comprador y vendedor, mostrando el valor de referencia de stickers y amuletos aplicados (no incluido en la estimación). Por defecto: margen 8 %, sin mínimo. |
| S10-E | P1 | WAIT | Claude | S09-A | apps/web/app/components/Inventory.tsx, apps/web/app/components/BulkList.tsx, apps/web/test/bulk-list.test.ts | Seleccionar todo o parte del inventario y anunciarlo de golpe con el margen % por defecto, sin poner el precio de cada arma. Mostrar precio resultante y mínimo aceptado antes de confirmar. |
| S24-B | P0 | READY | Claude | - | apps/web/app/components/LookingFor.tsx, apps/web/app/request-target.ts, apps/web/test/requests.test.ts | Petición de Marc (2026-12-21, captura de «New request»): en el desplegable «Skin I want» cada Doppler y Gamma Doppler aparece con su fase entre paréntesis («★ M9 Bayonet Doppler (Phase 2)», «Ruby», «Sapphire», «Black Pearl», «Gamma Doppler (Emerald)») y con su imagen. Se quita el campo «Phase» de debajo. Al editar una solicitud existente con fase, se muestra seleccionada la opción con paréntesis. |
| S06-A | P2 | READY | Claude | - | apps/web/app/components/Settings.tsx, apps/web/app/theme.ts, apps/web/app/globals.css | Página de ajustes: modo oscuro, claro y varios temas de color, sin romper la identidad visual ni el contraste AA; margen y descuento por defecto (los usa S09-A y S10-E). |
| S10-F | P2 | WAIT | Claude | S07-C | apps/web/app/components/ItemPreview.tsx, apps/web/app/components/market-inventory.css | Vista grande horizontal con los stickers en su posición real. Si S07-C no da posiciones fiables, quitar la vista grande y dejar la tira de accesorios. |
| S10-G | P0 | REVIEW | Claude | - | apps/web/app/card-facts.ts, apps/web/test/card-facts.test.ts, apps/web/test/browser-smoke.py, apps/web/app/components/Market.tsx, apps/web/app/components/ItemPreview.tsx, apps/web/app/globals.css, apps/web/app/components/market-inventory.css | Marc (2026-12-21): tarjetas del mercado con menos información. Quitar la línea de stickers y amuleto (ya salen en la imagen) y el usuario de Steam; en lugar de «Wants», un botón «Offer». Al pulsar la tarjeta se abre un pop-up con lo que pide y el usuario. La imagen del AK-47 con stickers se ve muy pequeña frente a las demás. |
| S10-H | P0 | READY | Claude | - | apps/web/app/components/Inventory.tsx, apps/web/app/components/Market.tsx, apps/web/app/globals.css | Marc (2026-12-21): la tarjeta de Mi inventario es demasiado larga. Compactarla con el mismo criterio que S10-G. |

**Estados**. READY admite reserva. ACTIVE tiene un único autor. REVIEW espera revisión cruzada. VERIFY tiene código y necesita validación en el entorno indicado. WAIT espera las dependencias DONE. BLOCKED necesita una decisión o recurso externo. DONE requiere integración y evidencia de aceptación. Si no puedes ejecutar una comprobación, anota el motivo.

## Cómo compartir una tarea sin perder trabajo

- Una rama remota por fila, por ejemplo `work/S10-A`. Antes de tocar archivos, mira `git ls-remote --heads origin refs/heads/work/S10-A` y las PR. Si ya existe, lee su último cambio y su relevo. Si está ocupada, revisa sin editar o elige otra fila.
- Para una tarea nueva usa una copia separada, por ejemplo `git worktree add -b work/S10-A ../SkinTandem-S10-A origin/main`. En esa copia cambia solo la fila a ACTIVE, registra el SHA base y el alcance en el relevo de la rama y publica la reserva con un commit y `git push -u origin work/S10-A`. Si el remoto ha avanzado, vuelve a leerlo. No uses push forzado. El tablero de main puede seguir diciendo READY hasta integrar. La reserva remota tiene prioridad. La CI comprueba los IDs, dependencias, ciclos y solapamientos de archivos de tareas ACTIVE dentro de cada versión del tablero. Los cambios sin publicar y el trabajo en otras ramas requieren comprobación aparte.
- Para repartir un mismo ticket crea filas hermanas con archivos disjuntos, como S10-A y S10-B. Pacta antes tipos, campos opcionales, errores y fixtures. Solo un autor modifica cada migración, contrato, archivo compartido o lockfile a la vez. Si el alcance cambia, actualiza primero la reserva.
- Para continuar exactamente donde paró el otro agente, este publica el trabajo parcial y registra el relevo con el próximo responsable. El nuevo autor parte de la punta de la misma rama y comprueba su SHA antes de escribir. Si dos sesiones siguen activas, mantén un solo escritor. No copies el proyecto entre chats.
- Al acabar, actualiza solo tu fila y el relevo, abre una PR si procede y enlaza las pruebas. El otro agente revisa el diff frente a main y anota defectos reproducibles. Actualiza la base antes de integrar, conserva las filas de otros y sigue las reglas de integración de AGENTS.md. La revisión de una PR propia no sustituye la revisión externa.

### Relevo mínimo por rama

Usa `docs/product/handoffs/<ID>.md` si la tarea continúa en otra sesión. Una PR puede enlazar ese archivo. Identifica el último commit de código antes del commit de documentación.

- ID, estado, autor, siguiente responsable, rama, SHA base y último SHA de código.
- Archivos modificados y cambios de contrato. Qué se comprobó y qué falla.
- Comandos exactos, resultados y enlace a CI. Separa fixtures, navegador y staging real.
- Bloqueo, pasos para reproducir sin secretos y siguiente acción concreta.

## Relevo inicial · Base 7ad224a

- **S08-A**. Marc vio «CSFloat · Access denied» en la versión 0.19. Dos dependencias compartían el mismo error. La migración 015 añade etapa, HTTP y estado de clave sin registrar el secreto. Hay pruebas con 403 del BCE y de CSFloat, reintento con clave y pausa tras rechazo autenticado. Falta observar la etapa en Docker Desktop. Si es el BCE, no cambiar credenciales. Si CSFloat deniega la consulta anónima, seguir la [guía del operador](../staging.md#csfloat-and-item-previews-019).
- **S07-A**. Faltaba un amuleto aplicado. El importador admite un bloque keychain_info con imagen CDN aunque no incluya la etiqueta inglesa. Prueba sintética con imagen sin nombre y stickers malformados. Falta resincronizar el arma de Marc. Si persiste, documentar una muestra mínima sin identificadores. No inventar el nombre del amuleto.
- **S10-A**. Claude puede probar la presentación con datos ficticios desde ahora, sin pedir acceso a Steam. El componente Artwork consume stickers y attachments. Los iconos sin URL usan iniciales. La imagen de catálogo no certifica la posición de los accesorios.
- **S08-B**. Codex puede reproducir un lote que falla fuera del bucle de variantes en apps/api/src/pricing/csfloat.ts. Aislar solo errores propios de un ítem y conservar límites globales. Revisar la regla de tres comparables y no cambiar su semántica.

## Peticiones de Marc · 2026-12-20

Marc pidió estas filas y que Claude las ordene. Diagnóstico de solo lectura en su staging (`main` 7712be1, 143 ítems):

- **Precios:** CSFloat respondía 403 sin API key. Marc la configuró con `-ConfigureCSFloat` y ya hay 109 cotizaciones; 115 de 143 ítems tienen precio.
- **Doppler y Gamma Doppler:** 3 ítems (M9 Doppler, Butterfly y Glock Gamma Doppler) con seed y float pero sin `paint_index`, así que no hay fase. El enlace de inspección del inventario contiene esos datos codificados, pero leerlo necesita la decisión S07-C.
- **Fade:** M4A1-S y MP7 Fade tienen seed (436 y 298). El porcentaje se puede calcular (S07-D).
- **Accesorios:** 32 ítems con stickers y 1 con amuleto (S07-B).
- **Inspección:** 114 ítems con enlace `steam://run/730//+csgo_econ_action_preview%20<hex>` y 29 sin enlace (S10-D).

Orden: S10-C → S10-D → S07-B → (S07-C si Marc lo aprueba) → S07-D → S08-C → S07-F → S07-E → S17-A → S09-A → S07-H → S10-G → S10-H → S24-B (adelantadas por Marc, 2026-12-21) → S09-A → S10-E → S24-B → S06-A → S10-F.

## Contratos para este ciclo

- [API](../api.md) y [staging](../staging.md) contienen el detalle. El inventario se sincroniza manualmente. El worker de precios es independiente. Las consultas de estado nunca fuerzan llamadas externas.
- Precios en céntimos EUR. Un precio desconocido se muestra como pendiente o no disponible. El precio base no incluye la prima de accesorios. Nunca mezclar fases ni sustituir CSFloat silenciosamente.
- Conservar varias propuestas con un mismo activo. La primera aceptación válida de la revisión actual reserva el activo. El proponente nunca acepta su propia revisión. Un cambio de accesorios requiere revisión nueva.
- Sin custodia, acciones de Steam automáticas, claves de jugadores ni secretos en Git, mensajes o capturas. Los pagos, préstamos y promociones de pago quedan fuera del ciclo.

## Pruebas y próxima decisión

Ejecuta `pnpm test:steam`, `pnpm test:pricing` o `pnpm test:web` según el alcance. Para integración usa `pnpm typecheck`, `pnpm test:all` y `pnpm build`. La CI ejecuta además `pnpm test:pg` con PostgreSQL independiente. Si falla un proveedor real, guarda solo la etapa, el código HTTP y la hora. Para un amuleto ausente basta una muestra saneada de la descripción y el nombre del arma. Marca VERIFY hasta comprobar la corrección.

El objetivo de beta es que dos personas encuentren una oferta compatible, acuerden la misma revisión y abran el intercambio manual sin perder el control de sus skins. Marc decide el lanzamiento tras S23-A.
