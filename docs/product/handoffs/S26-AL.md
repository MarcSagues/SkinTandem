# S26-AL · Relevo

- **ID:** S26-AL · **Estado:** VERIFY · **Autor:** Claude · **Siguiente responsable:** Marc · **Rama:** `work/S26-AL` · **Base:** `0ac49a9`

Al inspeccionar un arma, cuchillo o guantes se abre el visor de SkinHub: **3D**, **En la mano** y **Foto**. Si falla, vuelve a la foto (ADR-021). Cajas, pegatinas y agentes siguen con la foto. Privacidad actualizada en los dos idiomas; `LEGAL_VERSION` no cambia porque la web aún no ha abierto con la versión del 29.

**Probado con el visor real** (direcciones como las que genera la web, en un iframe con el mismo sandbox, desde skinhub.gg): Karambit Fade, Sport Gloves Vice, AK-47 Redline en la mano y el certificado sintético M4A1-S Fade de los tests. Un nombre desconocido carga una AK-47 y avisa, y eso nos lleva a la foto.
**Probado en la demo** con un visor simulado: 1440 y 375 px, cambio de vista, fallo y cierre.

**Sin probar:** el visor real dentro de SkinTandem, con skins de un inventario real (pegatinas y amuleto), y en la app de iPhone. Las skins de la demo no llevan la ★ de Steam: sus cuchillos y guantes enseñan la foto.

**Saber:** con el foco dentro del visor, Escape no cierra la ventana; la × y pulsar fuera sí.
