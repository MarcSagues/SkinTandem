# S26-AC · Relevo

- **ID:** S26-AC · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc · **Rama:** `work/S26-AC` · **Base:** `8c084be`

Marc quiere marcar a los traders con buena reputación y que la gente pueda verlos aparte.

**Cómo va:** el trader pulsa «Pedir la marca» en su perfil. En Moderación, pestaña «Traders confirmados», el moderador abre su ficha de CSGO-Rep o su perfil de Steam y dice sí o no. Con un sí, «Trader confirmado» sale en su perfil, en la ficha de sus anuncios y en Traders, donde se puede filtrar por ellos.

**Decisiones de Marc:** los requisitos no se enseñan y decide caso por caso.

**Decisiones de la tarea:**
- La marca no nombra CSGO-Rep: como no siempre se mira lo mismo, podría ser falso. Dice cuándo se miró y que no garantiza nada.
- No se lee ninguna web ajena desde el servidor ni se guarda lo que se miró. Solo la respuesta.
- En Traders solo sale quien lo activó. Un confirmado que no lo haya activado tampoco sale con el filtro.
- Un moderador no puede pedirla, porque nadie se la da a sí mismo. Tras un no, dos semanas de espera.
- No caduca sola: el moderador la quita desde la misma pestaña.

Sustituye a la PR 120. Migración 036, solo añade una tabla. En la PR 113 las suyas pasan a 037 y 038.

**Sin probar:** una cuenta real de Steam.

**Revisión completa de la web (2026-12-26):** todas las pantallas en español e inglés, de 320 px a escritorio, en claro y oscuro; la petición, la decisión y el filtro de principio a fin; 17.464 peticiones a la API con datos corruptos o desde otras cuentas; 12.000 acciones al azar a la vez; cuentas con 1.000 skins y nombres largos.

**Sin explicar:** en una de nueve pasadas del recorrido automático, la ficha de un anuncio se quedó abierta en modo de desarrollo. No se ha vuelto a repetir. Por si acaso, una respuesta tardía ya no puede reabrir una ficha cerrada (`Market.tsx`).
