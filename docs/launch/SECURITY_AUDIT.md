# SkinTandem · Auditoría de seguridad

2026-12-24, sobre `main` con S26-C. Autor: Claude, el mismo que ha escrito buena parte del código: **no es una auditoría independiente ni una prueba de intrusión**. Se ha hecho en local y con lecturas públicas de skintandem.com, sin atacar producción. Riesgos y controles de base en [threat-model.md](../security/threat-model.md).

## Resultado

Sin fallos críticos conocidos. `pnpm audit`: 0 vulnerabilidades. Sin claves en el historial de Git (búsqueda por patrones).

| Área (OWASP) | Qué se ha comprobado | Cómo |
| --- | --- | --- |
| Control de acceso, IDOR | Todas las rutas piden sesión salvo una lista escrita de 19. Una cuenta normal no entra en moderación. Un intercambio ajeno responde igual que uno que no existe | `security-surface.test.ts` recorre toda la API; una ruta nueva abierta por error lo rompe |
| CSRF y origen | Ninguna escritura funciona sin el token ni desde otra web | Ídem |
| Inyección SQL y entradas | Nueve valores hostiles en cada ruta: ningún error de servidor. Consultas con parámetros; lo que se interpola son constantes del código | Ídem, y lectura |
| XSS | React escapa todo; no hay `dangerouslySetInnerHTML`; el chat no convierte enlaces; CSP con nonce sin scripts de terceros | Lectura y cabeceras en vivo |
| SSRF | El servidor solo llama a Steam, CSFloat, Skinport, BCE y los cuatro servicios de avisos de navegador; sin redirecciones | `web-push.test.ts`, `trading-setup.test.ts` |
| Sesión | Cookie `HttpOnly`, `Secure`, `SameSite=Strict`, 30 días, en la base solo su huella; «cerrar en todas partes» | `session.test.ts` |
| Acceso con Steam | OpenID verificado con Steam, un solo uso, atado al navegador | `steam-login*.test.ts` |
| Límites | Por dirección y por cuenta; mercado público 120/min | `rate-limit.test.ts` |
| Secretos | Solo en `.env.production` (600). Trade URL cifrado (AES-256-GCM) y solo visible para quien envía un acuerdo | `trading-setup.test.ts` |
| Suplantación | Nombres como «SkinTandem», «Steam Support» o «moderator» se cambian por uno neutro; se quitan caracteres invisibles | `steam-profile.test.ts` |
| Enlaces de Steam falsos | Trade URL con dirección, ruta y cuenta exactas; se comprueba que es del SteamID que entró | `trading-setup.test.ts` |
| Precios e inventarios | Nadie puede escribir un precio ni un objeto: salen de proveedores y de Steam, y se comprueban otra vez al aceptar | `offer-holding.test.ts` |
| Rutas privadas en vivo | `/metrics`, `/docs` y `/.env` responden 404; HSTS, `X-Frame-Options`, `nosniff` | Lectura de skintandem.com |

## Corregido en esta fase

- Reabrir un acuerdo, pedir el cierre antes de tiempo o borrar la cuenta ya no libran de la penalización (S25-C).
- Un «ya tengo mis skins» falso o un número de oferta inventado no retienen las skins del otro (S25-C).
- La API no se cae al perder la base de datos en una transacción (S26-A).

## Riesgos que quedan

| Riesgo | Prioridad | Qué hacer |
| --- | --- | --- |
| **Spam de ofertas:** como mucho 5 sin responder a la misma persona (`unanswered-cap.test.ts`), sin límite de personas; además, 300 escrituras por minuto. Una cuenta aún puede escribir a mucha gente | P2 | Bloquear, denunciar y sancionar |
| **Avistamientos de la extensión falsificables:** los envía el navegador de cada uno | P2 | No crean reputación ni completan un intercambio solos (ADR-016) |
| **Rechazar en Steam lo acordado** no se penaliza: no se ve si la oferta era la acordada | P2 | Denuncia y moderación |
| **Acceso al servidor:** segundo factor en Hetzner y cortafuegos `web-y-ssh` (22, 80, 443 y ping) desde el 24-12. Falta confirmar SSH solo con clave y el segundo factor en GitHub y Cloudflare | P2 | Marc |
| **Sin auditoría externa** | P2 | Valorarla si crece; mientras, `/.well-known/security.txt` da un contacto |
| **CSP con estilos en línea** (`unsafe-inline` solo en estilos) | P3 | Aceptado |
