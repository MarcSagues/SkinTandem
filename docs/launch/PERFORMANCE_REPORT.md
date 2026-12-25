# SkinTandem · Rendimiento y límites

2026-12-24. Medido **en local** (2 núcleos, 8 GB, compartidos entre la base, la API y quien genera la carga) con `scripts/load`. El servidor real no se ha sometido a carga: tómalo como orden de magnitud, no como promesa. Nada salió hacia Steam ni otros proveedores.

«Personas activas» son simultáneas y hacen algo cada 3 segundos de media, mucho más que alguien normal. No es lo mismo que registradas.

## Antes y después (mediana / percentil 95, en milisegundos)

| Escenario | Mercado antes | Mercado después | Memoria |
| --- | --- | --- | --- |
| 100 registrados, 2.000 anuncios, 50 activas | — | 14 / 34 | — |
| 1.000 registrados, 5.000 anuncios, 200 activas | 7.386 / 9.757 | 21 / 256 | 700 → 306 MB |
| 10.000 registrados, 100.000 anuncios, 200 activas | 4.108 / 8.299 ¹ | 32 / 1.074 | 613 → 573 MB |

¹ Con la primera mejora ya puesta. Antes de ella no se podían ver más de 5.000 anuncios.

## Picos

| Personas a la vez | Resultado |
| --- | --- |
| 500 activas (cada 3 s) | 200 peticiones/s, mercado 32 ms de mediana y 1,5 s en el percentil 95 |
| 1.000 activas (cada 3 s) | Saturado en unas 270 peticiones/s: 1,9 s de mediana, sin errores |
| 1.500 a ritmo más normal (cada 10 s), llegando todas en 3 s | 52 ms de mediana; 6 s en el percentil 95 durante la avalancha inicial |
| 300 visitantes sin cuenta | 1 ms de mediana, 7 ms en el percentil 99 |

## Caídas

| Qué falla | Qué pasa |
| --- | --- |
| PostgreSQL parado 6 s | 503 solo mientras está caído; se recupera sola. Antes se caía la API |
| Reinicio de la API con gente dentro | Cierra en 1,4 s y vuelve en unos 5 s |
| Steam no responde | Se conserva lo último leído; ofertar avisa de que no se ha podido comprobar |
| Proveedor de precios caído | Sirve lo guardado hasta 24 h; después, «sin precio» |
| 40 inventarios de 1.000 objetos a la vez | 20 entran (0,9 s sin contar a Steam) y 20 reciben «inténtalo luego» |

## Web

Móvil lento simulado (4G lento, procesador cuatro veces más lento): portada 2,9 s y mercado 2,7 s hasta ver lo principal (Google recomienda 2,5), sin saltos de contenido. En vivo, una página del mercado responde en unos 60 ms.

**S26-T (25-12), misma máquina y mismo móvil simulado (1,6 Mb/s, 150 ms, procesador cuatro veces más lento), mediana de 5:**

| Página | Antes | Después |
| --- | --- | --- |
| Portada, hasta ver lo principal | 2,60 s | 2,26 s |
| Portada, saltos de contenido (bueno: menos de 0,1) | 0,25 | 0,001 |
| Mercado sin cuenta, hasta ver lo principal | 3,24 s | 3,07 s |
| Código que baja un visitante | 258 KB | 210 KB |

Google recomienda 2,5 s: la portada ya cumple y el mercado todavía no.

## Límites reales y cuándo crecer

| Límite | Dónde está | Señal | Qué hacer |
| --- | --- | --- | --- |
| Peticiones | ~200/s cómodas | Aviso de memoria, mercado > 1 s | Subir de plan en Hetzner: es lo primero y lo más barato |
| Anuncios | Probado con 100.000 | Cada relectura > 2 s | Índices en PostgreSQL |
| Inventarios al día | Steam se lee de uno en uno, hasta 20 cada 3 minutos (S26-E): unos 9.600 traders con anuncios. Para si Steam falla dos veces seguidas. Steam no publica su límite: el real puede ser menor | Anuncios que desaparecen a las 24 h; aviso «steam» | Leer menos a quien no entra, o una segunda dirección con permiso de Steam |
| Una sola API | Límites, índice y avisos viven en su memoria | Un servidor grande no basta | Redis y varias API |
| Disco | Crece con intercambios y copias | Aviso al 85 % | Ampliar o limpiar imágenes de Docker |

## Repetirlo

```sh
createdb load1k            # PostgreSQL local; arranca la API en modo steam contra ella
DATABASE_URL=postgres://postgres@127.0.0.1/load1k node scripts/load/seed.mjs 1000 60 5
DATABASE_URL=… node scripts/load/run.mjs 200 25 mix
```
