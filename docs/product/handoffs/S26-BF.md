# S26-BF · Moneda en la barra de arriba

Marc, 29-12-2026. Rama `work/S26-BF` desde main tras S26-BC.

- `CurrencyMenu` va junto a la cuenta, con y sin sesión: signo, código y lista con nombres. Sale del menú de la cuenta; en Ajustes sigue.
- En el móvil, solo el signo. Antes, sin sesión, la moneda no salía en pantallas de menos de 480 px.
- Pantallas estrechas: con 400 px o menos, el Mercado sin sesión enseña solo el logo, sin el nombre; con 340 o menos, también con sesión.
- Teclado: flechas, Inicio, Fin, Escape y una letra para saltar a su moneda.
- Los tipos de cambio se piden al abrir la lista. Elegir recarga la página, como antes.

Evidencia: tipos limpios; pruebas web 153/153; `browser-smoke.py` pasa dos veces en Chromium con el cambio de moneda incluido (tipos simulados); visto a 1440, 900 y 375 px, y medido sin desbordes a 320, 360 y 375. Sin probar: la app de iPhone y los tipos reales del BCE.

Siguiente paso, de Marc: fusionar. Se publica solo.
