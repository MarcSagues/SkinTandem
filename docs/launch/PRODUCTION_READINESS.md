# SkinTandem · Preparación para producción

Fase 1 del lanzamiento, previsto primero para el 12 de enero y adelantado por Marc al **29 de diciembre de 2026** (25-12). Encargo de Marc del 2026-12-24. Informes hermanos: [seguridad](SECURITY_AUDIT.md), [QA](QA_REPORT.md), [rendimiento](PERFORMANCE_REPORT.md), [checklist](LAUNCH_CHECKLIST.md) e [incidencias](INCIDENT_RESPONSE.md).

## Estado inicial (auditoría del 2026-12-24)

En vivo, sin sesión, sobre `aee0c2b`: 511 anuncios, 501 con precio, unos 60 ms por página del mercado, HTTPS con HSTS y CSP con nonce, `/metrics`, `/docs` y `/.env` responden 404.

Ya estaba bien y no se toca: contenedores sin privilegios y con memoria limitada, solo Caddy publicado, base de datos sin salida a internet, copias diarias con restauración ensayada en la CI, migraciones transaccionales, sesiones, CSRF, límites por dirección y por cuenta, moderación con apelación, registros sin datos personales.

## Problemas encontrados y cómo están

| ID | Prioridad | Problema | Estado |
| --- | --- | --- | --- |
| R1 | P0 | El mercado solo veía 5.000 anuncios y cada visita los leía todos: 7,4 s con 200 personas activas | Corregido (#93) |
| R2 | P0 | La API entera se caía si PostgreSQL se cortaba durante una transacción | Corregido (#93) |
| R3 | P0 | Nadie se enteraba si la web o los precios fallaban | Corregido (#94); el correo y Discord dependen de Marc |
| R4 | P0 | Las copias viven en el mismo disco que la base | **Abierto, Marc** |
| R5 | P1 | No se medía el lanzamiento | Corregido (#94) |
| R6 | P1 | Sin explicación pública, mapa del sitio ni dirección canónica | Corregido (#95) |
| R7 | P1 | Las ofertas sin respuesta no caducaban | Corregido (#93), 14 días |
| R8 | P1 | Ranking de traders y buscador recorrían todos los inventarios | Corregido (#93) |
| R9 | P1 | CSFloat rechaza al servidor: todos los precios son de Skinport | **Abierto**: necesita permiso del proveedor |
| R10 | P1 | Textos legales sin revisión profesional | **Abierto, Marc**. S26-K quita las penalizaciones automáticas (sin desplegar) |
| R14 | P1 | Trampas para librarse de la penalización o retener skins | Corregido (#92) |
| R15 | P1 | Moderadores | Marc es el único y Forsa, su reserva (25-12). Hace falta S26-K desplegada; hasta entonces, Forsa ve toda la moderación |
| R16 | P1 | `www.skintandem.com` no responde | Corregido (24-12), redirige al dominio sin www |
| R17 | P1 | Spam de ofertas sin tope propio | Corregido (S26-G): 5 ofertas sin responder por destinatario |
| R11 | P2 | Una sola API en memoria | Tras el lanzamiento; aguanta unas 200 peticiones/s |
| R12 | P2 | Inventarios de Steam de uno en uno: unos 2.400 traders con anuncios al día | S26-E sube el tope a unos 9.600, si Steam lo permite (sin comprobar a ese ritmo) |
| R13 | P3 | App de iPhone | Tras el lanzamiento |

## Infraestructura

| Punto | Estado |
| --- | --- |
| HTTPS y certificado | Caddy, automático. En vivo con HSTS. `uptime.yml` avisa dos semanas antes de que caduque |
| Staging y producción | Compose, base y claves distintas. Staging es local, no un segundo servidor |
| Salud y reinicio | `live`, `ready` y `public/status`; `restart: unless-stopped` en todo |
| Copias | Diarias, 14 días, restauración probada en la CI. **Mismo disco** |
| Migraciones | En una transacción, al arrancar, solo añaden |
| Conexiones | 10 por proceso, con tiempos máximos |
| Memoria y registros | Límite por contenedor; registros de 5 × 10 MB |
| Apagado | 1,4 s con carga |
| Despliegue y vuelta atrás | `scripts/deploy.sh <sha>` en el servidor: copia, imágenes anteriores etiquetadas, y vuelta atrás automática si no arranca. Unos 5 s de corte |
| Caída del servidor | Vuelve solo al encender. Perderlo entero depende de R4 |

## iPhone, más adelante

La app existente (`apps/ios`) abre la web, así que hereda todo. La API está versionada (`/api/v1`) y tiene contratos en `packages/contracts`. Para una app nativa faltarían: acceso con un token propio (hoy es una cookie), enlaces que abran la app, avisos por Apple y una regla escrita de compatibilidad entre versiones. Nada de eso afecta a la web.

## Costes adicionales

Ninguno obligatorio en software. Opcional: copias de Hetzner (en torno al 20 % del servidor), un plan mayor si se llega al límite y la revisión legal.

## Decisión: CONDITIONAL GO

El producto aguanta el tráfico esperable de un lanzamiento pequeño o mediano, los fallos graves encontrados están corregidos y probados, y hay forma de enterarse y de volver atrás. **No es GO** porque lo que falta no se arregla con código y puede hacer daño de verdad.

Se cumple cuando estén las cuatro cosas:

1. `main` desplegado y funcionando en producción antes del 29 de diciembre.
2. Copias fuera del servidor y `.env.production` a salvo.
3. Un moderador real, Marc, y un reserva para sus propios casos.
4. Un intercambio real completo y otro rechazado en Steam con esa versión.

Sin la 2, un fallo de disco borra a todos los traders captados: ahí sería **NO-GO**. La revisión legal no la puedo valorar yo; recomiendo tenerla antes de invertir en publicidad.

**Lo que no se ha podido probar:** carga sobre el servidor real, avisos entregados por Google y Apple, Sticker Slabs, precios de CSFloat y cualquier acción real en Steam.

## Después del lanzamiento

1. Tablón «Doy / Busco» y avisos cuando aparezca lo que buscas: es lo que más hace volver.
2. Última actividad visible en cada anuncio.
3. Redis y dos API si se pasa de 200 peticiones/s.
4. App de iPhone con avisos propios.
