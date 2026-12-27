# S26-AZ · Relevo

- **ID:** S26-AZ · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc · **Rama:** `work/S26-AZ` · **Base:** `work/S26-BA` (publicar S26-BA antes)

## Qué cambia
- Fuera los subtítulos y notas que repetían lo que ya se ve, en Ajustes, Mercado, Inventario, Busco, Intercambios, Traders, la sala y la extensión.
- Lo útil pasa a `components/Info.tsx`: un botón «i» junto al título. Se cierra con Escape, al pulsar fuera o al bajar la página. Dentro de una ventana, Escape cierra primero la información. No debe ir nunca dentro de un `<label>`.
- Más cortos los avisos de seguridad del chat y de la ayuda.
- Siguen a la vista: consecuencias de cancelar o borrar, permisos y consentimientos, textos legales y de mayoría de edad al entrar, y los avisos de la extensión sobre Valve y la lectura de ofertas.

## Pruebas
Tipos, pruebas de la web (152) y recorrido de Chrome. Información abierta y cerrada en ordenador y móvil, sin salirse de la pantalla. Solo con datos ficticios.
