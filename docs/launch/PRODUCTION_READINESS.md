# SkinTandem · Preparación para producción

Fase 1 del lanzamiento del **12 de enero de 2027**. Encargo de Marc del 2026-12-24. Informes hermanos: [seguridad](SECURITY_AUDIT.md), [QA](QA_REPORT.md), [rendimiento](PERFORMANCE_REPORT.md), [checklist](LAUNCH_CHECKLIST.md) e [incidencias](INCIDENT_RESPONSE.md).

## Estado inicial (auditoría del 2026-12-24)

En vivo, sin sesión, sobre `aee0c2b`: 511 anuncios, 501 con precio, unos 60 ms por página del mercado, HTTPS con HSTS y CSP con nonce, `/metrics`, `/docs` y `/.env` responden 404.

Ya estaba bien y no se toca: contenedores sin privilegios y con memoria limitada, solo Caddy publicado, base de datos sin salida a internet, copias diarias con restauración ensayada en la CI, migraciones transaccionales, sesiones, CSRF, límites por dirección y por cuenta, moderación con apelación, registros sin datos personales.

## Problemas y plan

| ID | Prioridad | Problema | Evidencia | Tarea |
| --- | --- | --- | --- | --- |
| R1 | P0 | El mercado solo ve 5.000 anuncios y cada visita los lee todos | 200 personas activas: 7,4 s de mediana y 700 MB, con un límite de 768 MB | S26-A |
| R2 | P0 | La API entera se cae si PostgreSQL se corta durante una transacción | Prueba de caída en local: 0 procesos vivos | S26-A |
| R3 | P0 | Nadie se entera si la web o los precios fallan | Hay reglas de alerta, pero ningún servicio las lee | S26-B |
| R4 | P0 | Las copias viven en el mismo disco que la base | `compose.prod.yaml`, volumen `backups` | Marc |
| R5 | P1 | No se mide visitas, registros, usuarios activos ni el efecto de la campaña | Solo hay contadores técnicos sin leer | S26-B |
| R6 | P1 | Sin mapa del sitio, URL canónica ni página que explique el producto y la seguridad | `/sitemap.xml`, `/security` y `/help` responden 404 | S26-C |
| R7 | P1 | Las ofertas sin respuesta no caducan nunca | Ningún proceso cierra `SENT` ni `COUNTERED` | S26-A |
| R8 | P1 | El ranking de traders y el buscador de objetos recorren todos los inventarios | 3,3 s y 2,1 s con 600.000 objetos | S26-A |
| R9 | P1 | CSFloat rechaza al servidor: todos los precios salen de Skinport | 0 de 511 precios de CSFloat | Marc, con el proveedor |
| R10 | P1 | Textos legales sin revisar por un profesional; penalizaciones automáticas | ADR-017 | Marc |
| R11 | P2 | Una sola API en memoria: no se puede repartir entre varios servidores | `rate-limit.ts`, `market-index.ts` | Tras el lanzamiento |
| R12 | P2 | Leer inventarios de Steam va de uno en uno: unos 2.000 traders con anuncios al día | `trade-completion.ts` | Tras el lanzamiento |
| R13 | P3 | App de iPhone | ADR y ficha listas | Tras el lanzamiento |
