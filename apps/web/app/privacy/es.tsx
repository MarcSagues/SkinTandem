import {Operator} from '../components/LegalPage';
export default function Spanish(){return <>
 <Operator lang="es"/>
 <h2>Qué guardamos y para qué</h2>
 <div className="legal-table" tabIndex={0} role="group"><table><thead><tr><th>Datos</th><th>Para qué</th><th>Cuánto tiempo</th></tr></thead><tbody>
  <tr><td>Tu SteamID público, confirmado por Steam cuando entras</td><td>Saber que la cuenta es tuya y enlazar tu perfil de Steam</td><td>Hasta que borres tu cuenta</td></tr>
  <tr><td>Tu nombre y avatar públicos de Steam, leídos de tu perfil como máximo una vez al día cuando usas la web</td><td>Que otros traders te reconozcan</td><td>Hasta que borres tu cuenta</td></tr>
  <tr><td>Tu Trade URL de Steam. Su código privado se guarda cifrado</td><td>Que quien te envía una oferta acordada pueda hacerlo</td><td>Hasta que la quites o borres tu cuenta</td></tr>
  <tr><td>Tu inventario público de CS2, leído de Steam cuando lo sincronizas o cuando alguien te hace una oferta</td><td>Mostrar, valorar y cruzar skins</td><td>Hasta que borres tu cuenta; los objetos de intercambios pasados siguen en el historial sin tu nombre</td></tr>
  <tr><td>Si activas los avisos del navegador, la dirección que nos da tu navegador para despertarlo. Google, Mozilla, Apple o Microsoft entregan una señal vacía: no ven de qué trata</td><td>Avisarte de ofertas, mensajes y plazos</td><td>Hasta que los apagues, cierres sesión o borres tu cuenta</td></tr>
  <tr><td>Si rompiste un acuerdo y borras la cuenta, una marca cifrada hecha con tu SteamID y la fecha</td><td>Que borrar la cuenta no borre las penalizaciones</td><td>90 días desde la penalización</td></tr>
  <tr><td>Anuncios, búsquedas, ofertas y mensajes del chat</td><td>Negociar intercambios</td><td>Hasta que borres tu cuenta; la otra persona conserva el historial del intercambio</td></tr>
  <tr><td>Cuánta gente entra cada día y desde qué enlace, sin nada que la identifique. Al registrarte, qué enlace te trajo, y los días que usas la web</td><td>Saber si la web le sirve a la gente</td><td>El enlace, hasta que borres tu cuenta; los días, 60 días</td></tr>
  <tr><td>Denuncias, disputas y decisiones de moderación</td><td>Seguridad</td><td>Lo necesario para gestionar el caso y evitar abusos</td></tr>
  <tr><td>Registros técnicos: ruta, resultado y duración, sin tu identidad</td><td>Mantener y proteger el servicio</td><td>Se renuevan automáticamente</td></tr>
 </tbody></table></div>
 <p>Tu dirección IP se usa en memoria para limitar abusos y no se escribe en los registros de la aplicación. Nunca vemos tu contraseña de Steam, tu clave de API ni tus códigos de Steam Guard, y no usamos rastreadores de publicidad ni de analítica.</p>
 <h2>Qué ven los demás</h2>
 <p>Cualquiera, sin entrar, puede ver las skins que publicas en el Mercado: el objeto, su desgaste, patrón y pegatinas, su precio y lo que aceptas. No ve quién las tiene. Aun así, con los datos exactos de una skin alguien podría buscar a su dueño en otras webs que indexan inventarios públicos de Steam.</p>
 <p>Los traders que han entrado pueden ver tu nombre y avatar de Steam, un enlace a tu perfil de Steam (puedes ocultarlo en Ajustes), tus anuncios y búsquedas, y las skins intercambiables de tu inventario público cuando lo has sincronizado. La página Traders enseña además el valor total estimado de tu inventario público; puedes salir de ella en <strong>Ajustes › Cuenta</strong>. Tu Trade URL solo se enseña a quien debe enviarte una oferta acordada. El chat lo ven los dos traders y, si se denuncia, los moderadores.</p>
 <h2>Cookies y datos en tu navegador</h2>
 <p>Una cookie de sesión imprescindible (30 días) y, mientras entras, otra que protege el acceso (10 minutos). Tu tema de color y tu idioma se guardan en tu navegador. Nada más, por eso no hay aviso de cookies.</p>
 <h2>Servicios que intervienen</h2>
 <p>Steam confirma tu acceso y sirve perfiles, inventarios e imágenes; al cargar una imagen, la red de imágenes de Steam recibe tu dirección IP. Los precios de referencia vienen de CSFloat y Skinport, que reciben nombres de objetos y nunca nada sobre ti. Si el titular activa los detalles de fase, los códigos de inspección públicos de tus objetos se envían al proveedor que los descifra cuando tú lo pides. El servidor lo aloja un proveedor por cuenta del titular.</p>
 <h2>La extensión del navegador</h2>
 <p>SkinTandem Helper es opcional. Mientras tengas un intercambio acordado pendiente, y con Chrome abierto, lee cada pocos minutos tu propia página de ofertas de Steam y envía a SkinTandem solo el código del intercambio, el número de oferta, el estado y la hora de las ofertas de esos intercambios. Usa una clave propia que solo sirve para eso; guardamos solo su huella (hash) y la borramos cuando cierras sesión, la desactivas o eliminas tu cuenta. No lee tu contraseña de Steam, tus cookies ni tus otras ofertas. Puedes desactivarla en la página de la extensión.</p>
 <p>Cuando un trader dice que el intercambio está hecho, SkinTandem vuelve a leer los dos inventarios públicos de Steam para comprobar que los objetos acordados han cambiado de manos.</p>
 <h2>Tus derechos</h2>
 <p>En <strong>Ajustes › Tus datos</strong> puedes descargar tus datos y borrar tu cuenta cuando quieras. También puedes pedir que corrijamos o limitemos su uso, u oponerte, escribiendo a la dirección de contacto, y reclamar ante tu autoridad de protección de datos (en España, la <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">AEPD</a>). Tratamos tus datos para prestarte el servicio que pides y, en seguridad y moderación, por nuestro interés legítimo en proteger a los traders.</p>
</>}
