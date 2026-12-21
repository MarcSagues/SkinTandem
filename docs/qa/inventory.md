# S18-A · Inventarios y negociación · 21 de diciembre de 2026

**WAIT**. Base b392f86 y esquema 020_user_settings. Los resultados de la demo son reproducibles. Para cerrar la fila faltan S07-A y S08-A.

## Prueba de API con dos sesiones independientes

Ejecutar desde la raíz `node --import tsx --test docs/qa/inventory-demo.mjs`. Resultado 1/1 con API en loopback y PGlite efímero. Cada participante lee su inventario y anuncia un objeto sin listar. La contraparte encuentra el objeto con el ID de anuncio devuelto. El emisor no puede autoaceptar. El otro añade unos guantes al contraofertar. Se rechaza la aceptación obsoleta y se acepta la segunda revisión. Ambas sesiones ven la misma revisión y quedan reservados los tres objetos. Fin en Agreed, sin operación de Steam.

## Navegador y concurrencia

[Prueba en Chrome de #27](https://github.com/MarcSagues/SkinTandem/actions/runs/50768466612) pasada con semilla nueva. Repetir con la versión del smoke de #27, en tres terminales y desde la raíz. Usar un entorno aislado con Playwright y navegador disponibles.

1. `PGLITE_PATH=memory:// pnpm dev:api`
2. `pnpm dev:web`
3. `python apps/web/test/browser-smoke.py`

Cuatro anuncios y tres traders. Un borrador se descarta, Any glove produce coincidencia bidireccional, la misma skin se ofrece a dos contrapartes. Al acordar la revisión con una, la otra ve el cierre por reserva y la notificación. El salto a Steam está deshabilitado en demo. [Validación con PostgreSQL 16](https://github.com/MarcSagues/SkinTandem/actions/runs/50768466476) separada del recorrido de navegador. La carrera de aceptación se prueba en la API, no por el simple orden de clics.

## Cobertura complementaria

En `pnpm test:all` con fixtures, inventory-safety, pricing-queue, price-tiers y el adaptador cubren nombre y variante exactos, tres comparables válidos con conversión, fase Doppler desconocida, precio a 25 h y expirado a 27 h, amuleto aplicado y Slab. Un inventario privado o incompleto no sustituye al anterior ni mantiene la elegibilidad. Se separan fallos del BCE, errores aislados y pausa por acceso o cuota. Ninguno demuestra cobertura en una cuenta real. Repetir tras integrar #28, #29 y #31.

## Cierre en staging por el titular

- [ ] S08-A. Registrar estado del BCE y CSFloat, número con precio sobre el total y una referencia EUR respaldada por al menos tres anuncios comparables, o el bloqueo exacto. No confundir el precio del arma con el del accesorio.
- [ ] S07-A. Tras sincronizar, distinguir por separado nombre o icono de un charm aplicado y un Sticker Slab en tarjeta, detalles y, si ya existe, revisión. La primera respuesta de Marc señala una incidencia con el charm. Falta precisar qué campo y superficie. No cuenta un amuleto suelto.
- [ ] En un entorno autorizado con dos participantes que consientan, contrastar inventarios y visibilidad, estado de los anuncios, revisiones y reserva. Comprobar el aviso manual sin generar ofertas de Steam. Registrar solo resultados agregados y versión. No simular un rechazo de Steam por desaparición de activos.

La ventana de elegibilidad del inventario y la validez de la cotización son distintas. No esperar 26 horas ni provocar una avería externa para repetir el ensayo de caducidad en una cuenta.
