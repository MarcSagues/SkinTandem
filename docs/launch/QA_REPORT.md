# SkinTandem · Informe de QA

2026-12-24. **Comprobado** quiere decir probado en local con cuentas ficticias o en el navegador; **en vivo**, visto en skintandem.com; **sin probar**, que nadie lo ha confirmado y no se debe dar por bueno.

| Flujo | Estado | Evidencia o hueco |
| --- | --- | --- |
| Entrar con Steam, registro, salir, sesiones | Comprobado; en vivo con al menos dos cuentas | Pruebas de API; errores con texto propio |
| Perfiles y privacidad | Comprobado | Enlace a Steam ocultable, salir de Traders, descargar y borrar datos |
| Sincronizar inventario | Comprobado; en vivo | 511 anuncios reales. Público, privado, límite de Steam, cola llena: 40 inventarios de 1.000 objetos a la vez, 20 entran y 20 reciben «inténtalo luego» |
| Float, patrón, desgaste, fases | En vivo | 318 de 511 con float (el resto son objetos sin él) |
| Pegatinas y amuletos | En vivo | 56 con pegatinas y 6 con amuleto |
| **Sticker Slabs** | Sin probar | No hay ninguno en los inventarios vistos |
| Precios | En vivo, solo Skinport | 501 de 511 con precio, siempre marcado «est.». Más de 24 h sin actualizar: dejan de salir |
| **CSFloat** | No funciona | Rechaza al servidor. No se rodea; hace falta su permiso |
| Publicar, editar, retirar, de una en una y 1.000 a la vez | Comprobado | |
| Mercado: buscar, filtrar, ordenar, páginas | Comprobado | Probado con 100.000 anuncios |
| Objetos que ya no están | Comprobado | Se vuelve a mirar al ofertar y al aceptar |
| Busco | Comprobado | |
| Ofertas, contraofertas, aceptar, rechazar, retirar, cancelar | Comprobado | Dos personas a la vez sobre la misma skin: gana una |
| Caducidad | Comprobado | Nuevo: 14 días sin respuesta |
| **Rechazo o cancelación en Steam** | Comprobado con la extensión y Steam simulado | Con extensión, el acuerdo deja de estar «en Steam» y se puede cancelar. **Sin extensión SkinTandem no se entera**: quedan los plazos de 24 y 48 h. Nunca se marca completado por eso |
| Completar | Comprobado; en vivo una vez | Hacen falta la palabra de uno y los dos inventarios, o la de los dos |
| Reputación | Parcial, a propósito | Solo contaría lo verificado por Steam, y hoy no hay fuente autorizada (ADR-001, ADR-016): no se enseña ninguna |
| Moderación, sanciones, apelaciones | Comprobado | **Hacen falta dos moderadores reales** |
| Avisos del navegador | Comprobado con el navegador real | Sin probar: la entrega de Google, Mozilla y Apple |
| Móvil, tablet, ordenador | Comprobado | 11 pantallas × 3 tamaños × 2 idiomas, sin desbordes; axe sin fallos en las revisadas |
| Safari en iPhone | Visto por Marc | Solo el perfil |

## Pruebas automáticas

CI en cada PR: tipos, pruebas de API, web, extensión, precios y Steam, las mismas de API contra PostgreSQL, recorrido completo en Chromium, los contenedores de producción y la restauración de una copia. `test()` en el código: 278 de API y paquetes y 123 de web.

Nuevas en esta fase: `security-surface`, `market-index`, `launch-metrics`, `web-push`, `auto-list`, caída de la base en una transacción, caducidad de ofertas y las trampas de penalización.
