# App de iPhone y TestFlight

La app (`apps/ios`) es Swift nativo y pequeño: abre la web de SkinTandem ya desplegada. Por eso **cada cambio en la web llega a la app sin subir otra versión**. Solo hace falta una build nueva si cambia algo dentro de `apps/ios`.

Lo que añade a la web: sesión guardada, dirección real siempre a la vista al entrar con Steam, enlaces de Steam en su app o en Safari, deslizar para actualizar, pantalla sin conexión y descargas por la hoja de compartir. No inyecta código en las páginas de Steam ni lee lo que se escribe en ellas.

## Antes de la primera build (una sola vez)

La web tiene que estar en internet con su dominio. El workflow lo comprueba y se para si no responde.

1. **App ID**: en developer.apple.com › Identifiers, crea uno explícito, por ejemplo `com.skintandem.app`, con la capacidad **Push Notifications**.
2. **Perfil**: en Profiles, crea uno de tipo *App Store Connect* para ese App ID con tu certificado de distribución de siempre. Descárgalo.
3. **Ficha**: en App Store Connect › Apps › +, crea «SkinTandem» con ese Bundle ID.
4. En GitHub › SkinTandem › Settings › Secrets and variables › Actions:

| Tipo | Nombre | Valor |
| --- | --- | --- |
| Variable | `SKINTANDEM_HOST` | Solo el dominio, p. ej. `skintandem.com` |
| Variable | `IOS_BUNDLE_ID` | El del paso 1 |
| Variable | `IOS_PROFILE_NAME` | El nombre del perfil del paso 2 |
| Secreto | `IOS_PROVISIONING_PROFILE_BASE64` | El perfil del paso 2 en base64 |
| Secreto | `IOS_DIST_CERTIFICATE_BASE64`, `IOS_DIST_CERTIFICATE_PASSWORD` | Los mismos que en Piqo |
| Secreto | `APPLE_TEAM_ID` | El mismo que en Piqo |
| Secreto | `APPSTORE_API_KEY_BASE64`, `APPSTORE_API_KEY_ID`, `APPSTORE_API_ISSUER_ID` | Los mismos que en Piqo |

GitHub no deja leer los secretos de otro repositorio: hay que pegarlos otra vez desde tus originales. Para pasar un archivo a base64 en PowerShell y dejarlo en el portapapeles:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$HOME\Downloads\SkinTandem.mobileprovision")) | Set-Clipboard
```

El repositorio es público: estos valores van solo en Secrets, nunca en un archivo, un issue ni un chat.

## Cada build

GitHub › Actions › **iOS TestFlight** › Run workflow › versión. Tarda unos 10 minutos y otros 10 en aparecer en TestFlight. El número de build sube solo.

- **Pruebas internas** (hasta 100 personas de tu equipo de App Store Connect): sin revisión de Apple.
- **Pruebas externas** (enlace público, hasta 10 000): Apple revisa la primera build.

## Avisos

Hacen falta dos cosas, una sola vez:

1. **La app**: el App ID con **Push Notifications** y un perfil creado *después* de activarlo. Al cambiar las capacidades, el perfil anterior deja de valer: hay que volver a generarlo, descargarlo y cambiar `IOS_PROVISIONING_PROFILE_BASE64`. Si no, la build falla en «Archive».
2. **El servidor**: una clave de Apple con el servicio **APNs** (developer.apple.com › Keys). Sirve la misma para todas tus apps si es *Team Scoped (All topics)*. No es la de App Store Connect, aunque el archivo también se llame `AuthKey_….p8`. Desde PowerShell, sin pegarla en ningún sitio:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\ruta\AuthKey_XXXXXXXXXX.p8")) | ssh root@skintandem.com 'cd /opt/skintandem && sh scripts/iphone-push.sh XXXXXXXXXX EQUIPO'
```

`sh scripts/iphone-push.sh status` dice si está puesta y `off` la quita. Apple recibe el tipo de aviso y el número interno del intercambio, nada más ([ADR-020](adr/020-iphone-notifications.md)).

## Entrar antes del lanzamiento

Mientras la web enseña la cuenta atrás, la app añade abajo el botón **«Entrar con mi enlace»**. Desaparece solo cuando la web abre.

1. Saca el enlace en el servidor: `sh scripts/site.sh link`.
2. Pásalo a tu iPhone (Notas, Mensajes…) y cópialo.
3. Abre la app, pulsa «Entrar con mi enlace» y permite pegar.

Dura 60 días en ese iPhone. Con `site.sh newlink` hay que repetirlo. La app solo usa el código del enlace y siempre contra tu dominio.

## Probar en el primer iPhone

- [ ] Entrar con Steam: arriba se ve `steamcommunity.com`; al acabar, vuelve a SkinTandem.
- [ ] Cerrar la app del todo y abrirla: la sesión sigue.
- [ ] «Abrir oferta en Steam» abre la app de Steam o Safari, no la propia app.
- [ ] Ajustes › Dispositivo › Avisos en este iPhone: Guardar, permitir, y llega la prueba. Al tocar un aviso se abre su intercambio, también con la app cerrada.
- [ ] Modo avión: sale «Sin conexión» y «Reintentar» funciona.
- [ ] Descargar mis datos abre la hoja de compartir.

## Lo que puede preguntar Apple

- **Cuenta de prueba**: el revisor necesita entrar. Prepara una cuenta de Steam solo para eso, con inventario público y sin nada de valor.
- **Norma 4.2 (funciones mínimas)**: Apple puede rechazar en la App Store una app que solo muestra una web. En TestFlight interno no se aplica. Lo que más ayuda son los avisos nativos: ya están en la app, pero hay que activarlos (arriba, «Avisos»).
- **Norma 4.8 (inicio de sesión)**: usar solo Steam se defiende porque la app es un cliente de ese servicio y sin cuenta de Steam no hay skins que intercambiar.
- **Norma 1.2 (contenido de usuarios)**: denunciar, bloquear, moderación y borrar la cuenta ya están. El correo de contacto está en las páginas legales.
- **Privacidad**: declara «ID de usuario», «ID del dispositivo» (la dirección de los avisos) y «mensajes», vinculados a la persona, para el funcionamiento de la app y sin seguimiento. Coincide con `PrivacyInfo.xcprivacy`.
- Las marcas de Valve no deben salir en el nombre, el icono ni las capturas como si fuera una app oficial.

## Desarrollo

Cada PR que toca `apps/ios` compila la app y la abre en el simulador con la demo (`ios-check.yml`); las capturas quedan como artefacto. Con un Mac: `pnpm dev:api`, `pnpm dev:web` y abrir `apps/ios/SkinTandem.xcodeproj`.
