# S26-BB · Revisión de toda la web antes del lanzamiento

Marc, 28-12-2026. Rama `work/S26-BB` desde `66a38e7`. Sin migración.

## Qué cambia
- **Traders**: quien quita sus skins desaparece al momento. La clasificación se recuerda como mucho 2 minutos y los de la página y el propio usuario se leen siempre en vivo.
- **Barra de arriba**: letra del logo y corte inclinado. Los títulos que repetían el menú quedan solo para lectores de pantalla; cada página empieza con sus pestañas y acciones (`.pagebar`).
- **Publicar varias**: opciones siempre visibles a la izquierda y lista a la derecha, con un solo scroll. «Dejar fuera» por valor, sin precio o tipo.
- **Selección**: aspa grande a la izquierda del todo.
- **Intercambios**: tarjetas a la misma altura.
- **Un solo estilo**: aspas, esquinas, buscadores, pestañas y precios iguales en ventanas, avisos y salas; modo claro con piezas que se distinguen del fondo; aviso de Valve separado.
- **Saltos al cargar en móvil** quitados en portada, Traders e Intercambios.

## Evidencia
API en PostgreSQL 271/271, web 152/152, tipos y lint limpios, recorrido automático completo. Rastreo de 21 páginas en 4 tamaños, 2 idiomas y claro/oscuro: sin fallos de accesibilidad ni desbordes. Carga en `docs/launch/PERFORMANCE_REPORT.md`. Todo con la demo y datos ficticios: no acredita una cuenta real de Steam.

## Siguiente paso
OK de Marc para publicar. Conocido: el panel de Moderación sigue en inglés (solo lo ven los moderadores).
