# SkinTandem — Plan de producto e implementación con agentes IA

> Para el estado de trabajo y los relevos entre agentes, consulta el [tablero operativo](COORDINATION.md). Este documento conserva la propuesta original.
**Versión:** 1.0 · 19 de diciembre de 2026 · Nombre provisional
**Responsable de producto y arquitectura:** Marc
**Objetivo:** una beta privada con negociación web completa e intercambio bilateral manual en Steam.

## 1. Visión y alcance acordado
La web funciona como punto de encuentro de jugadores de CS2: publicar skins intercambiables, encontrar interesados, negociar múltiples objetos por múltiples objetos y formalizar un acuerdo. Steam ejecuta el intercambio directamente entre jugadores. El servicio nunca recibe, transfiere, almacena ni liquida objetos o dinero de los usuarios.

### MVP (P0)
- Inicio de sesión oficial Steam OpenID; perfiles Steam vinculados.
- Configurar enlace de intercambio de Steam; inventario público mediante una integración permitida; estados de privacidad, error y antigüedad.
- Ofertas de intercambio de una o varias skins, búsqueda, filtros, perfil y listado de inventarios publicados.
- Valor estimado en EUR, referencia temporal y origen; comparación de lotes, sin garantía de precio o derecho de cobro.
- Una sala de negociación privada por operación: propuestas y contraofertas versionadas, mensajes, aceptación por ambos lados, cancelación, resumen de objetos y diferencias.
- Una vez acordada la misma versión, mostrar instrucciones, enlace de Steam del destinatario y lista de objetos para revisar; el emisor crea la oferta manualmente y los usuarios la confirman en Steam.
- Vincular el identificador de oferta de Steam con el acuerdo; seguimiento de estados solo mediante evidencia autorizada. En particular, si Steam confirma un rechazo, cerrar el acuerdo como rechazado en Steam y notificar a ambos.
- Si no existe acceso autorizado para verificar un trade, permitir reportes separados de verificación oficial y estados transparentes (pendiente/no verificable); nunca presentar autocertificación como dato de Steam.
- Historial de actividad, bandeja de notificaciones, avisos de reversiones verificadas y mecanismo de disputa; distinguir reversiones de cancelaciones.
- Moderación, reportes, seguridad, privacidad, métricas básicas, pruebas y despliegue beta.

### P1 (después de demostrar el flujo)
- Wishlist, matching por compatibilidad y valor; alertas.
- Reputación basada en cobertura y eventos verificados; filtros neutrales, sin etiquetas injustificadas.
- Promociones gratuitas de prueba; posteriormente venta de visibilidad de skins, inventario o perfil como servicio publicitario, no como medio de compensar trades.
- Mejoras de precio (float, fase, pattern, stickers cuando haya fuente legítima y cobertura suficiente), idiomas y búsqueda avanzada.

### P2 / fuera del MVP
- Extensión Chrome, envío o aceptación automática de ofertas: **no implementar ni activar ahora**. Reabrir solo tras autorización y revisión de políticas.
- Custodia de dinero o skins, saldo, compra/venta, pagos entre participantes, crypto, bots, API keys personales, sesiones de Steam en el servidor: fuera del alcance.
- Subscriptions Premium, comisiones por trade, apuestas, cajas y préstamos: fuera del alcance.
- No replicar visualmente ningún marketplace existente. Inspiración funcional, diseño propio.

## 2. Riesgos de Steam y decisiones de validación (Gate G0)
La autenticación OpenID verifica SteamID; no delega acceso a inventarios privados, historial u operaciones. Steam documenta GetTradeOffer/GetTradeOffers y GetTradeHistory/GetTradeStatus, pero estos exigen autorización adecuada; no asumir que la clave de la plataforma otorga acceso a trades de usuarios, ni que una clave de publisher cubre CS2. Las condiciones de Steam restringen automatización no autorizada. Priorizar APIs documentadas/permisos, no endpoints internos, cookies, credenciales ni técnicas de evasión.

| Validación | Evidencia necesaria | Decisión |
|---|---|---|
| Inicio de sesión | Callback OpenID validado en un entorno de prueba | Si falla, bloquear registro real |
| Inventario | Fuente permitida + acceso a inventarios públicos, paginación, límites y privacidad | Si falla, catálogo simulado para desarrollo; no prometer sincronización real |
| Enlace Trade URL | Abre destinatario correcto en Steam; confirmar cómo seleccionar los objetos | Si no precarga ítems, el usuario los selecciona manualmente |
| Correlación de oferta | Evidencia autorizada de offer ID, pareja de SteamIDs, objetos de ambas partes, estado y hora | Si no hay acceso, solicitud de ID + estado no verificado |
| Rechazo Steam | Oferta exacta observada como rechazada; diferenciar cancelación por emisor, expiración e invalidación | Notificación automática solo si hay evidencia |
| Reversión | Evidencia legítima de trade revertido, y si existe, iniciador confirmado por fuente fiable | Nunca atribuir por una restricción de 30 días solamente |
| Precios e imágenes | Contrato/licencia de uso comercial, tasa, moneda, calidad, coste y atribución | Proveedor configurable y fixtures sin assets de terceros para pruebas |
| Comercialización | Revisar Steam API Terms/Subscriber Agreement, imágenes/marcas, privacidad y términos propios | Revisión humana antes de beta pública o cobro |

**G0 aprobado no significa que todo sea posible.** Puede aprobarse un MVP manual con seguimiento no verificable, mientras se bloquea la afirmación de verificación automática. Si la detección fiable de rechazos es requisito obligatorio de Marc, la beta real queda bloqueada hasta resolverla. Crear ADR-001 con resultados, fecha, fuentes, limitaciones, alternativas y decisión de Marc. No ejecutar trades reales como tests automáticos; un humano autoriza y realiza pruebas con dos cuentas de prueba y objetos de valor bajo.

## 3. UX: páginas y estados
| Ruta | Funcionalidad principal |
|---|---|
| / | Propuesta de valor, explorar ofertas, iniciar sesión |
| /market | Listado, filtros arma/tipo/desgaste/valor/tradable, búsqueda, ofertas destacadas claramente etiquetadas |
| /listings/:id | Lote ofrecido, fotos autorizadas, desglose de precios, preferencias, perfil y botón negociar |
| /inventory | Inventario privado del usuario, sincronización, seleccionar objetos y publicar |
| /profile/:steamId | Perfil, lotes, actividad pública limitada y reputación con cobertura visible |
| /trades | Entrantes, salientes, en negociación, acordados, pendientes en Steam, históricos |
| /trades/:id | Dos columnas entregas/recepciones, versiones, diferencia estimada, mensajes, aceptar/contraofertar |
| /notifications | Inbox persistente, leído/no leído, enlace a trade |
| /settings | SteamID, Trade URL, preferencias de notificación, privacidad, baja de cuenta |
| /admin | Moderación, integraciones degradadas, disputas y evidencia con acceso RBAC |

### Historia central (dos usuarios)
1. A publica M9 y busca guantes. B crea propuesta ofreciendo dos skins. Se guarda una versión inmutable.
2. A responde en la sala y crea otra versión. Las aceptaciones anteriores quedan invalidadas.
3. A y B aceptan la versión vigente. El servidor valida inventarios/propiedad/listado, reserva los assets **solo dentro de la web** para evitar dos acuerdos simultáneos y congela lotes/hash.
4. La sala muestra destinatario, resumen y advertencia de comprobar objetos/identidad en Steam. Un único emisor, acordado de antemano, abre el Trade URL.
5. A envía la oferta desde Steam y vuelve a la web; vincula la oferta mediante ID/enlace válido o fuente autorizada. No asumir que el enlace precarga objetos.
6. Si un observador autorizado confirma que el destinatario rechaza esa oferta exacta, el backend transiciona a STEAM_DECLINED, libera reservas, registra un evento auditado, y genera una notificación a cada usuario: «La oferta #… ha sido rechazada en Steam». La sala permite crear una nueva negociación, nunca reabre el acuerdo congelado automáticamente.
7. Si la oferta se acepta y coincide con el acuerdo, se muestra PROTECTED durante el periodo de protección; tras 7 días, FINALIZED solo con evidencia suficiente. Si se revierte, REVERSED; si no sabemos quién la inició, no asignar culpa.
8. Si nadie puede verificar Steam, presentar «Pendiente de verificación», ofrecer un estado reportado por usuario/contraparte, y cierre por expiración web con texto explícito. No enviar notificaciones haciéndolas pasar por Steam.

## 4. Arquitectura recomendada
Monorepo pnpm + Turborepo (o pnpm workspaces sin Turbo inicialmente), TypeScript estricto. Next.js App Router, React, Tailwind con componentes propios/accesibles; TanStack Query para estado remoto. NestJS REST + OpenAPI, PostgreSQL + Prisma; Redis/BullMQ para sincronización/consultas y reintentos, no como única fuente de verdad. Vitest/Jest, Playwright, Docker Compose dev, GitHub Actions. Un monolito modular, no microservicios ni Kubernetes.

```text
apps/
  web/                 # UX y rutas Next
  api/                 # NestJS
packages/
  contracts/           # schemas/DTO, tipos, enums, OpenAPI
  trade-domain/        # máquina de estados, invariantes puras
  steam-adapter/       # interfaz + mock + adaptador autorizado
  pricing/             # contrato de proveedores y valoración
  ui/                  # design system
  test-fixtures/       # usuarios/items/estados sintéticos
prisma/                # esquema y migraciones, propietario data/backend
docs/                  # ADR, API, threat model, privacidad, runbook
infra/                 # compose y deployment
.github/workflows/
AGENTS.md
```

La API es fuente de verdad; web no decide reputación ni transiciones. Evitar duplicar lógica business en frontend. Jobs con outbox transaccional, idempotencia, leases, backoff con jitter y límites por usuario/proveedor. Persistir observaciones de fuente/fecha mínimas; comprobar otra vez un trade antes de avanzar su estado. Reconciliación manual/admin para conflictos, jamás inventar el estado. SSE o polling autenticado para refrescar mensajes y notificaciones; WebSockets solo si hacen falta.

### Dominios
auth/users, inventory, listings, pricing, negotiation, trades, steam integration, reputation, notifications, moderation, promotion (posterior), telemetry. Cada módulo con servicio/aplicación, repositorio, DTO y adaptador externo.

## 5. Datos e invariantes
SteamID64, assetId, offerId, tradeId: **strings** (uint64 puede superar Number de JS). Cantidades enteras, valores en céntimos (Decimal o integer), moneda ISO 4217, fechas UTC. Identidad de objeto en un snapshot: owner SteamID + appId + contextId + assetId. No confundir classId con una instancia; el assetId puede cambiar al transferirse. Separar snapshots antes y después; no deducir transacción solo de inventarios.

| Tabla | Campos esenciales / restricciones |
|---|---|
| users | id, steamId64 UNIQUE, displayName, avatar, status, timestamps |
| steam_preferences | userId UNIQUE, Trade URL validado, consent/scopes; acceso solo a interesados autorizados |
| inventory_snapshots | id, userId, fetchedAt, source, status, cursor/partial |
| inventory_items | snapshotId, appId, contextId, assetId, classId, instanceId, catalogKey, tradable, availableAt?, wear?, float?, phase?, properties; UNIQUE snapshot/asset tuple |
| price_quotes | catalogKey, provider, amountMinor, currency, sampledAt, quality, estimateKind |
| listings/listing_items | ownerId, status, wantedPreferences, snapshot item refs, timestamp |
| negotiations | id, partyA, partyB, currentRevision, status, initiator, deadline, version |
| proposal_revisions/proposal_items | revision, proposer, owner, side, item snapshot refs, value snapshot, currency, hash; immutable |
| proposal_acceptances | revisionId, userId, acceptedAt; UNIQUE(revisionId,userId) |
| trades | negotiationId UNIQUE, agreedRevisionId, senderId, offerId?, tradeId?, status, steamStatus?, evidenceQuality, protectedUntil?, lastObservedAt, version |
| trade_asset_reservations | tradeId, original asset identity, expiresAt, releasedAt; partial UNIQUE for active reservations |
| steam_observations | tradeId, source, observedAt, externalStatus, identifiers, item agreement match, confidence; dedupe fingerprint |
| trade_events | aggregateId, seq, actor, previousState, newState, reasonCode, source, observationId?, recordedAt; append-only with retention/redaction process |
| messages | negotiationId, senderId, sanitized text, createdAt, moderation status |
| notifications | userId, eventId, type, link, readAt; UNIQUE(userId,eventId,type) |
| disputes | tradeId, reporter, reason, status, assignedModerator, decision |
| reputation_events | tradeId, userId?, kind, evidenceLevel, confidence, eventGroupId?, timestamp; dedupe |
| outbox | eventId UNIQUE, type, payload, attempts, nextAt, deliveredAt |
| promotion_campaigns (P1) | targetType, targetId, startsAt, endsAt, status, priceMinor?, currency, paymentRef?; no balance |

Invariantes: actor pertenece a negociación; X != Y; cada lado no vacío y solo CS2; items pertenecían al propietario, no duplicados; revisión atómica con optimistic locking; nuevas revisiones invalidan aceptaciones viejas; las aceptaciones simultáneas crean solo un trade; restricciones/restricciones de privacidad se revalidan; si queda inconsistente se bloquea con explicación, no se fuerza. Reserva de plataforma no inmoviliza skins en Steam. Nunca aceptar cambios en Steam como nueva versión acordada sin nueva negociación explícita.

## 6. Máquina de estados y notificaciones
Negociación: OPEN → COUNTERED (cada versión) → AGREED (dos aceptaciones vigentes) → trade creado. Alternativas: WITHDRAWN, DECLINED_WEB, EXPIRED_WEB. Mensajes no cambian estados. El rechazo en web no se confunde con Steam.

| Estado de trade | Entrada | Mensaje al usuario / acción |
|---|---|---|
| AWAITING_STEAM_OFFER | Acuerdo bilateral válido | Crear oferta en Steam; instrucciones y contador |
| AWAITING_VERIFICATION | ID/enlace reportado, sin observación autorizada | Pendiente de verificación; no afirmar estado externo |
| STEAM_PENDING | Oferta exacta observada por fuente autorizada | Esperando confirmación del destinatario/Steam Guard |
| STEAM_DECLINED | Fuente confirma rechazo de oferta exacta | Notificar a ambos; liberar reserva; archivo (nuevo trade opcional) |
| STEAM_CANCELED | Fuente confirma que emisor canceló | Notificar; sujeto a revisión de evidencia |
| STEAM_EXPIRED | Fuente confirma expiración | Notificar; liberar |
| STEAM_INVALID / MISMATCH | Fuente confirma objetos inválidos o no coinciden con acuerdo | Bloquear, mostrar inconsistencia, revisión |
| PROTECTED | Intercambio aceptado, objetos coinciden, observado | Mostrar fecha estimada de finalización 7 días tras confirmación |
| FINALIZED | Protección expirada y validación suficiente | Notificar, computar trade finalizado |
| REVERSED | Observación de reversión válida | Notificar a ambos, revisar atribución antes de impactar reputación |
| VERIFICATION_UNAVAILABLE | Error prolongado/acceso no disponible | Mostrar última comprobación; no convertir en rechazo |
| CLOSED_UNVERIFIED | Vencimiento web o cierre consensuado sin evidencia | Liberar reserva; no computar como hecho Steam |

Implementar tabla de transiciones explícita, validación de monotonicidad y manejo de eventos fuera de orden/duplicados. La calidad de verificación es un eje separado, no se confía en un campo enviado por cliente. Si hay observación tardía y contradictoria para un cierre no verificado, reconciliar mediante evento auditado y actualizar notificaciones. Contraoferta Steam fuera del acuerdo no equivale a aceptación. Si estado externo retorna desconocido, conservar el último verificado y marcar stale.

Eventos de dominio: ProposalCreated, ProposalRevised, ProposalAccepted, AgreementReached, SteamOfferLinked, SteamObservationRecorded, SteamOfferDeclined, SteamOfferCanceled, SteamOfferExpired, TradeMismatchDetected, TradeProtected, TradeFinalized, TradeReversed, VerificationDegraded, TradeClosedUnverified. Websocket/SSE/polling solo informa: no modifica estados. Idempotencia de notificaciones, fallback a inbox; email opt-in después.

## 7. Contratos REST iniciales
Versionar /api/v1. Todo ID sensible se autoriza por ownership/participación; listas con cursor, schema validation y errores estables (409 conflict, 422 invalid, 429 rate). Nunca publicar tokens Trade URL sin necesidad.

- GET /auth/steam/start, GET /auth/steam/callback, POST /auth/logout, GET /me
- GET/PATCH /me/preferences, POST /me/inventory/sync, GET /me/inventory
- GET/POST /listings, GET/PATCH/DELETE /listings/:id (solo propietario)
- GET /profiles/:steamId, GET /prices/quote?catalogKey=...
- POST /negotiations {listingId, offeredAssets[], requestedAssets[], message?, expectedListingVersion}
- GET /negotiations, GET /negotiations/:id
- POST /negotiations/:id/revisions {expectedRevision, offeredAssets[], requestedAssets[]}
- POST /negotiations/:id/accept {revisionId, expectedVersion}; Idempotency-Key
- POST /negotiations/:id/decline o /withdraw; razón opcional
- GET/POST /negotiations/:id/messages; rate limit, sin HTML no confiable
- GET /trades/:id; POST /trades/:id/steam-offer {offerIdOrValidatedLink}
- POST /trades/:id/report {reportedStatus, note?} (no modifica hechos verificados)
- POST /trades/:id/refresh (encola verificación autorizada; rate limit)
- GET /notifications, PATCH /notifications/:id/read
- POST /reports; GET /admin/disputes; POST /admin/disputes/:id/resolve (audit)
- GET /health/live, /health/ready

### Contrato Steam
```ts
type Evidence = 'AUTHORIZED_SOURCE' | 'USER_REPORTED' | 'UNAVAILABLE';
interface SteamObserver {
  capabilities(): Promise<{ inventory: boolean; offerStatus: boolean; tradeHistory: boolean; initiator: boolean }>;
  inventory(input: { steamId: string; cursor?: string }): Promise<InventoryPage>;
  observeOffer(input: { offerId: string; participants: readonly string[] }): Promise<OfferObservation>;
  observeTrade(input: { tradeId: string; participants: readonly string[] }): Promise<TradeObservation>;
}
```
Métodos mock con fixtures; real solo para capacidades aprobadas G0, sin cookies ni claves personales. Validar que la oferta correlaciona emisor/receptor y lotes exactos, no confiar en ID pegado. El adaptador retorna UNAVAILABLE si no tiene autorización o falla; el motor de dominio nunca toma una transición Steam verificada por testimonio de usuario. Para rechazo de una oferta no correlacionada, guardar incidencia sin cerrar el acuerdo. No exponer payloads crudos al cliente.

## 8. Reputación y reversiones
Steam protege los ítems CS2 recibidos durante 7 días, y al iniciar una reversión revierte los intercambios protegidos afectados y restringe al iniciador durante 30 días. No es una señal de estafa automática: puede haber un robo de cuenta.

Mostrar perfiles neutrales:
- «Trades finalizados verificados: N», «Trades con reversión observada: N», «Reversiones iniciadas confirmadas: N», «Periodo: últimos 90 días».
- Cobertura: X operaciones verificables de Y registradas en la plataforma. Cuenta nueva o sin capacidad: «Sin historial verificable», no «0 reversiones».
- Advertencia antes de aceptar únicamente sobre iniciación confirmada: «Este usuario tiene reversiones iniciadas verificadas en la plataforma». Diferenciar evento masivo de trades afectados; no atribuir al perjudicado.
- Si solo está confirmada la reversión pero no quién la inició, informar en la sala y excluir de advertencia atribuida. Un bloqueo de Steam de 30 días no prueba por sí solo quién inició un evento concreto.
- Nunca afirmar historial global de Steam; limitarlo a operaciones observadas de la plataforma. Rectificación, disputa, moderación, revisión humana y política de retención antes de beta.
- Rechazo previo al acuerdo no penaliza. Registrar rechazo posterior en actividad, con contexto y cobertura, sin confundirlo con reversión. No introducir Trust Score opaco ni permitir comprar reputación.

## 9. Precios, búsqueda y matching
Proveedor autorizado con adaptador configurable. Usar precio estimado del mercado real relevante (no mezclar moneda del Steam Wallet y EUR efectivo como equivalentes); timestamps, moneda, calidad, fuente. Si falta float/pattern o sticker premium, advertir posible desviación y evitar precisión ficticia. Quote obsoleta o ausente: mostrar desconocido, no cero. Comparar valores en misma moneda/fecha razonable. Precio orientativo; no compensación monetaria.
P0 filtros indexados, wishlist simple opcional; P1 matching candidato por rango de valor configurable, preferencias de clase/arma, disponibilidad y cantidad, con top K y límite de combinaciones. No enumeración exponencial de inventarios ni recomendación basada solo en similitud de precio. Distinguir descuento/sobrevaloración y liquidez; los anuncios no alteran compatibilidad ni reputación.

## 10. Monetización (P1/P2)
Primero tráfico real. Boost de skin, lote/inventario o perfil, por duración definida; etiquetas «Patrocinado», máximo orientativo del 20% de resultados relevantes, rotación y frecuencia. Un anuncio nunca evita filtros del usuario. Mostrar impresiones/clics y caducidad; precio ilustrativo futuro 0,99€/24h skin, 2,99€/72h perfil (validar con usuarios). Usar checkout de un PSP que acepte la actividad, solo para servicio publicitario, sin saldo ni dinero entre usuarios. Verificar webhook firmado, idempotencia, reembolsos, baja/fraude, impuestos/facturación y términos antes de cobrar. No usar datos de extensión para anuncios personalizados. Empezar con boosts gratuitos administrados y medir su utilidad.

## 11. Equipo de agentes y propiedad
Marc decide alcance, G0 y seguridad; agente Coordinador integra, aprueba contratos y planifica olas. Máximo recomendado 3–4 agentes implementando simultáneamente al principio (más aumenta conflictos).

| Agente | Propiedad de archivos | Resultados |
|---|---|---|
| A0 Lead/arquitectura | raíz, contracts y trade-domain, docs/ADR, integración | contratos, arquitectura, orden de PR, revisión de cambios transversales |
| A1 Backend/Data | apps/api salvo módulos integration, prisma | endpoints, modelo, negociación, outbox, reputación, notificaciones |
| A2 Frontend/UX | apps/web, packages/ui | páginas, builder multiskin, chat, estados, revisión y accesibilidad |
| A3 Steam/Integraciones | packages/steam-adapter, integración API y docs/steam | G0, adaptador mock/permitido, inventarios, enlaces, correlación y seguimiento |
| A4 Pricing/Discovery | packages/pricing, módulos pricing/search asignados | precios, calidad, filtros, matching, tests |
| A5 QA/Security/DevOps | tests e2e, test-fixtures, infra, CI, docs/security | threat model, integración, pruebas, despliegue, regresiones |

No se necesitan agentes autónomos permanentemente; son roles que puedes asignar a sesiones/branches de Codex. Un agente no modifica esquema ni contratos sin ticket de A0/A1. QA revisa PRs por separado; no es autor único de todas las pruebas. No compartir sesión ni secrets reales con agentes.

## 12. Roadmap por olas (semanas orientativas)
Supuesto: Marc dispone de 8–12 h/semana para supervisar, revisar y validar, agentes desarrollan en paralelo. Las duraciones no prometen aprobación externa ni resolver capacidades Steam. Si G0 bloquea una capacidad, continuar mocks y MVP manual; no vender verificación inexistente.

| Ola | Duración | Tickets / agentes | Criterio de salida |
|---|---|---|---|
| 0 Validación | Semana 1 | S00 (A3), S01 (A0/A5), S02 (A0) | ADR-001 firmado, matriz capacidades, límites, mock y diseño |
| 1 Base | Semana 2 | S03 (A0/A1), S04 (A5), S05 (A3/A1), S06 (A2) | CI, compose, login mock/real según gate, sesión y UI |
| 2 Mercado | Semanas 3–4 | S07 (A3), S08 (A4), S09 (A1), S10 (A2) | Inventarios, listings, precios, búsqueda, demo publicada sin Steam real si falta fuente |
| 3 Negociación | Semanas 5–6 | S11 (A0/A1), S12 (A1), S13 (A2), S14 (A5) | propuestas/contraofertas/chat y dos aceptaciones atómicas |
| 4 Steam manual | Semanas 7–8 | S15 (A3), S16 (A1/A3), S17 (A2), S18 (A5) | enlace manual, correlación, rechazo y notificaciones verificadas en mock; real solo si G0 |
| 5 Confianza | Semana 9 | S19 (A1/A3), S20 (A2), S21 (A5) | 7 días, reversiones, no atribución falsa, disputas |
| 6 Beta | Semanas 10–11 | S22 (A5/A0), S23 (todos) | staging, feedback 10–20 usuarios, pruebas humanas, métricas; decisión de lanzamiento |
| 7 Crecimiento | +2–4 semanas | S24, S25, S26 | wishlist/matching, boosts gratuitos, pagos de promoción solo tras revisión |

Estimación conservadora 8–12 semanas para beta básica; negociación manual con mocks podría demostrarse al final de semana 5–6. Dependencias externas son de calendario desconocido. Una versión operativa con detección autorizada de rechazo depende de G0 y no tiene fecha garantizada.

## 13. Protocolo de trabajo de agentes
1. Colocar AGENTS.md en raíz. Inicializar repo privado; copiar PLANNING.md y backlog.json a docs/product/. No commitear secretos. A0 arranca con S00/S01/S02, no asignar todo a la vez.
2. Cada ticket tiene id, dependencias, ownership, entregable y aceptación en backlog.json. A0 decide READY tras G0 y padres. Usar branch feat/Sxx-nombre y worktree independiente desde main actualizado.
3. Agente lee docs, inspecciona el repo, declara archivos a tocar y plan breve. Implementa solo ticket + tests. Si necesita cambio de contrato, propone ADR y espera coordinación; no edita globalmente.
4. Entrega PR pequeño con objetivo, resumen, pruebas realmente ejecutadas y resultados, cambios API/DB, riesgos, capturas para UX, deuda, pasos de verificación. Si no puede ejecutar tests indicar BLOCKED, no inventar resultado.
5. A0 revisa contrato, integridad/funcionalidad y orden de merge. A5 revisa seguridad y E2E. Marc autoriza antes de contacto real con Steam, pagos o despliegue público. Primero merge de contratos/migraciones, segundo servicios, tercero UI, finalmente integración.
6. CI obligatorio: lint, typecheck, unit, integration, e2e smoke, build. Dependencias con lockfile y análisis de vulnerabilidades. Una PR por ticket, evitar cambios de estilo masivos. Resolver conflictos con rebase; no hacer push --force ni merge sin revisión.
7. Demo semanal con ambos usuarios y checklist de errores. Mantener docs/status.md con DONE/READY/BLOCKED/IN_PROGRESS, evidencia, issues y próximos tickets. Cualquier decisión de alcance relevante va a ADR o confirmación de Marc.

## 14. Tests mínimos y seguridad
Unit: precios y moneda; SteamIDs grandes; transición de estados + múltiples eventos; contraoferta invalida aceptación anterior; doble aceptación concurrente; atribución de reversión; ranking patrocinado separado.
Integration PostgreSQL: constraints/reservas, idempotencia, optimistic lock, outbox, rollback transaccional, permisos.
Contract: mocks con oferta pendiente, exacta aceptada, rechazo por Steam, cancelación por emisor, expiración, mismatch, ID ajeno, API down, privacidad, late event, reversión de autor desconocido y confirmada; timestamps y deduplicación.
E2E Playwright (dos contextos): iniciar sesión demo, publicar, negociar, chatear, contraoferta, aceptar ambos, abrir Steam (mock link), vincular ID, fixture rechazo → estado STEAM_DECLINED y notificaciones únicas a ambos; repetir callback no duplica; no verificar con testimonio; protección 7 días con reloj simulado; reversión neutral; permisos cruzados y error upstream. Ninguna prueba automatizada envía oferta real.

Threat model P0:
- OpenID callback firmado/validado contra OP fijo, realm/return URL, nonce anti-replay, CSRF, session cookies Secure HttpOnly SameSite, rotación; nada de contraseñas de Steam.
- Trade URLs parseadas contra host/ruta permitidos, partner corresponde al SteamID esperado, token solo a partes autorizadas, no redirect arbitrario/SSRF, no loguear tokens.
- IDs y objetos exactos; frontend malicioso no puede afirmar verificación ni enviar evidencia oficial. Ownership en cada endpoint, RBAC admin, no IDOR, rate limit, spam, XSS, sanitizar chat, CSP, reportar/bloquear.
- Secret manager/variables de entorno, redacción de logs, TLS, backups y restore probado; jobs con circuit breaker, límites, métricas y alertas.
- Reversiones/disputas: acceso a evidencias mínimo, rectificación, retention definida y derechos de privacidad; consultar asesoramiento legal sobre RGPD, moderación, uso de marcas y comercialización. No divulgar histórico privado, chats ni tokens.
- Precio no garantía financiera. CTA claro a steamcommunity.com y alerta de phishing; confirmar que se está operando con usuario y objetos correctos antes de aceptar.

## 15. Métricas, release y costes
Embudo: registro → inventario sincronizado → listing → propuesta → acuerdo → oferta verificada → aceptado → finalizado. Medir cobertura de verificación como porcentaje de acuerdos, tasa de discrepancias/rechazos, tiempo de estado, reversiones verificadas, latencia y rate limits proveedor, errores, reports, retención 7d; no usar chats como analítica. Antes de beta: 0 fallos críticos de seguridad conocidos, fixtures E2E verdes, backup/restore, límites, prueba humana A/B, checklist de G0 y privacidad.
Propuesta hosting inicial: API y worker contenedorizados, Next hosting compatible, PostgreSQL gestionado y Redis básico, staging separado; presupuestar ~30–120 €/mes inicialmente como hipótesis, excluyendo precios/datos, pagos, asesoría e impuestos. Medir antes de escalar.
Beta privada con invitaciones y soporte; no promocionar como automático si limitada la cobertura. Implementar feature flags per capability: live Steam auth, inventories, verified offer status, verified reversal status, promotions, checkout; defaults seguros. Kill switch desactiva integración degradada sin falsificar estados.

## 16. Fuentes y notas
Consultadas el 19/12/2026:
- Steamworks: autenticación (OpenID): https://partner.steamgames.com/doc/features/auth
- Steamworks: IEconService (autorización de consultas): https://partner.steamgames.com/doc/webapi/IEconService
- Steam Support: protección de intercambios CS2: https://help.steampowered.com/es/faqs/view/365F-4BEE-2AE2-7BDD
- Steam Subscriber Agreement (automatización y uso): https://store.steampowered.com/agreement/?l=english
- Steam Web API Terms: https://steamcommunity.com/dev/apiterms
- Chrome Web Store Limited Use (solo fase futura): https://developer.chrome.com/docs/webstore/program-policies/limited-use

Documento de planificación, no prueba de acceso autorizado. Los estimados, el nombre, las tecnologías específicas, esquema, endpoints y prioridades P1 son decisiones propuestas; Marc puede ajustarlos. No se ha ejecutado una oferta real ni verificado con credenciales Steam. El acceso a los datos del trade de terceros es principal riesgo y debe probarse antes de prometer detección automática de rechazos o reversiones.
