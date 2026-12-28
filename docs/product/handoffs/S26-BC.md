# S26-BC · Discord, precio en Busco y espera al abrir una oferta

Marc, 28-12-2026. Rama `work/S26-BC` desde main tras S26-BB.

- La invitación está en `DISCORD_URL` (`apps/web/app/site.ts`). Es pública. Vacía o mal escrita, no sale ningún enlace.
- Sale en el pie de todas las páginas, en la ventana de ayuda («?») y al final de «Cómo funciona», en español e inglés.
- Invitación permanente al canal #rules, comprobada el 28-12-2026 en la API pública de Discord (sin fecha de caducidad).
- **Busco › Nueva búsqueda**: cada skin que quieres enseña su precio estimado, también al elegir el estado. Sin estado, «desde» el más barato. Sale de `GET /catalog/prices?title&phase`: mismas fuentes, caducidad y regla de fases que el inventario. Sin dato, no sale nada.
- **Abrir una oferta**: en vez de la línea verde, el logo sobre la página oscurecida mientras Steam responde. Si tarda menos de 0,15 s no se ve.

Evidencia (precio con respuesta simulada en la web y prueba en PostgreSQL de la consulta): pruebas web 153/153, tipos y lint limpios; visto en ordenador y móvil sin desbordes. No probado en la app de iPhone.
