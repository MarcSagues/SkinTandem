# S26-AD · Relevo

- **ID:** S26-AD · **Estado:** REVIEW · **Autor:** Claude · **Siguiente responsable:** Marc (dar el visto bueno) · **Rama:** `work/S26-AD` · **Base:** `4283d07`

**Idea:** el logo son dos piezas que encajan con un corte inclinado. El corte sale solo donde se juntan dos lados. Gris es lo que ofreces y el color de acento, lo que recibes. Todo está en `apps/web/app/cut.css`.

- **Portada:** un intercambio que se puede tocar, con skins del Mercado (o tres de ejemplo, sin precio, si hay menos de cuatro). Entrar ya no va en una caja y los pasos no llevan círculos.
- **Balance:** las dos piezas se empujan según el valor de cada lado.
- **Tarjetas:** lo que pide el dueño a un lado del corte y «Oferta» al otro.
- **Vacíos:** el logo separado en sus dos piezas.
- **Perfil y menú:** menos cajas.

**Fallos corregidos:** la vista en lista del Mercado mostraba la foto gigante (ya estaba en main); «Con bloqueo» salía cortado; las tarjetas al elegir skins se estiraban.

Sin cambios en la API, los datos ni la tipografía. La PR 113 mueve `MarketNow` a otro archivo: al unirlas hay que llevar allí `useMarketNow`.
