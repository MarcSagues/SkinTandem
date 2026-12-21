# Revisión de las PR 1–26 · 21 de diciembre de 2026

Base b392f86 de main, árbol 47c7f01a63d2789459f6be2c4a8967de15a689f7. El acceso Git directo falló por TLS. Se contrastó el árbol completo con el conector de GitHub. Revisión retrospectiva por riesgo sobre el resultado integrado y los 23 relevos, sin cambiar su autoría ni las decisiones históricas. Las correcciones siguientes son propuestas independientes, todavía fuera de esta base.

## Evidencia reproducible

- En la base, `node scripts/work.mjs Codex` y `pnpm test:all`. 254 correctas, 8 omitidas por dependencias del entorno, cero fallos. [CI con PostgreSQL 16 y build](https://github.com/MarcSagues/SkinTandem/actions/runs/50768466476) y [smoke de demo](https://github.com/MarcSagues/SkinTandem/actions/runs/50768466612) en #27, que no modifica el código de ejecución del producto.
- `node --test infra/db/review-014-020.mjs` en esta rama. Base efímera, 001 a 020. Comprueba en cada paso nombres, tipos y orden de la vista y casos de accesorios. Un caso pasado.
- Aplicados localmente los cambios de código y pruebas de #27–31 sobre la misma base, sin fusionar ramas remotas. `node --import tsx --test apps/api/test/price-tiers.test.ts apps/api/test/pricing-queue.test.ts packages/pricing/test/csfloat.test.ts packages/steam-adapter/test/*.test.ts apps/web/test/themes.test.ts apps/web/test/isolation.test.ts`. 71 correctas sin omisiones. Los totales se solapan con los anteriores.

## Datos y sincronización

014 aporta 32 columnas. 016 añade price_state y quote_listings. 018 añade accessory_prices. Se mantiene el origen único seleccionado, comparación exacta de nombre y variante, paint index para fases, exclusión de Doppler sin fase, valores de demo y desconocido separado del cero. La unión adicional con la cotización respeta la clave única. Cambio intencionado de CSFloat de 15 minutos a 26 horas con margen futuro de 60 segundos. Skinport conserva 24 horas, sin sustitución automática. El último intento fallido no se presenta como un precio anterior válido.

accessory_market_names controla tipos de colección, elimina duplicados y omite nombres vacíos, demasiado largos y el marcador Applied charm. El carácter 15 de Sticker Slab seguido de dos puntos y espacio inicia el nombre. La vista no añade primas al valor del arma. Se presupone el contrato del parser para los nombres individuales, ya que el operador SQL de texto también convierte JSON escalar. La migración 017 amplía categorías. En inventory-sync la única reclasificación permitida para el mismo activo parte de other. Otras identidades incompatibles producen UNAVAILABLE antes de escribir los artículos. La 019 limita el margen entre −90 y 500 con 8 por defecto y descuento opcional entre 0 y 95. La 020 separa preferencias por usuario.

## Certificado

ADR-011 permite decodificación local del campo 6 del propio activo. Se requiere una sola entrada y al menos seed o float externo al certificado. Si están ambos deben coincidir, comparando float32. La fase exige índice conocido. El final opaco no autentica propiedad ni resultado de intercambio. Se reprodujo truncamiento de enteros demasiado anchos. S07-I, #28, comprueba los rangos y desgaste inválido.

placeDecorations ordena slots únicos y compara cantidad y estructura de repeticiones antes de asignar slot y desgaste. Con un amuleto y un registro se admite el patrón. Una permutación de stickers todos distintos no se distingue solo por esa estructura. Se depende del orden de Steam. No se infieren coordenadas en un modelo 3D.

## Cola y anuncios

Anunciados, reservados o en negociación cada 13 minutos. Resto cada 6 horas. Accesorios aplicados cada 24 horas. Los fallos por variante deben esperar 30 minutos incluso con alta prioridad. #29, S08-D, corrige el solapamiento y prueba los minutos 29 y 30 y el ciclo vacío sano. Una respuesta con pocos comparables es distinta de un error. Los fallos del BCE y los 401, 403 y 429 globales interrumpen el lote. #31, S08-E, protege el máximo entre 2 y el 5 % redondeado hacia arriba si desaparecen cabeceras, cambia el proceso o el reset llega en milisegundos. Sin una primera observación no se conoce el saldo externo.

POST /listings/bulk valida la entrada antes del bucle, hasta 200 activos únicos. Solo ApiError con ASSET_UNAVAILABLE, ASSET_RESERVED o INVALID_ASSETS entra en skipped. TRADE_URL_REQUIRED, restricciones de cuenta, errores de validación y errores inesperados se propagan. La operación usa una transacción por anuncio. Los éxitos previos permanecen si falla uno posterior. Refrescar el inventario antes de reintentar.

## Temas y regresiones

Los pares de tokens no cubrían los literales CSS con respaldo. En el hover primario el contraste era 1,49 a 1 y varias superficies oscuras habían cambiado respecto de d6b0e78. S06-B, #30, restaura valores y comprueba pares adicionales en cuatro acentos. Quedan la comparación visual de pantallas completas y la auditoría AA de estados no cubiertos.

inventory-safety prueba caducidad a 27 h y vigencia a 25 h. pricing-queue separa fallos por ítem y globales. requests conserva filtros amplios y edición por categoría. inventory-sync actualiza la categoría de Kilowatt Case a container de acuerdo con 017. browser-smoke admitía cero resultados. S14-B, #27, exige los cuatro anuncios, los tres traders y la marca del anuncio propio en demo limpia.

## Puertas abiertas

Sin observación nueva de Marc en staging no se cierran S07-A ni S08-A. S18-A y S23-A siguen condicionadas. S16-A permanece bloqueada. Inventario, precio o cierre manual no prueban rechazo, reversión ni culpabilidad. Sin despliegue, acciones externas en Steam ni acceso a credenciales.

## Ampliación (Claude, 2026-12-21)

- `infra/db/review-014-020.mjs` cubre ahora hasta 021 (S08-F). La vista conserva las mismas columnas y en el mismo orden; 021 cambia solo el cálculo (respaldo de Skinport y `main_price_feed()`).
- Las PR #38–#46 (S08-F, S10-I, S10-J, S07-L, S10-K, S10-L, S24-C, S10-M, S24-D) se integraron hoy con CI en verde. La revisión cruzada de esas PR queda pendiente para Codex en una fila nueva.
