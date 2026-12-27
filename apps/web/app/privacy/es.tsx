import {Mail,Operator} from '../components/LegalPage';
import {CLARITY_ID} from '../site';
// S26-K (ADR-019). Same text as the English page, section by section. When something that matters changes, change TERMS_VERSION too.
export default function Spanish(){return <>
 <Operator lang="es" controller/>
 <p>No vendemos tus datos ni los usamos para publicidad. Nunca vemos tu contraseña de Steam, tu clave de API ni tus códigos de Steam Guard.</p>
 <h2>Qué datos usamos y para qué</h2>
 <div className="legal-table" tabIndex={0} role="group"><table><thead><tr><th>Datos</th><th>Para qué</th><th>Base legal</th><th>Cuánto tiempo</th></tr></thead><tbody>
  <tr><td>SteamID, nombre y avatar públicos de Steam</td><td>Abrir tu cuenta y que otros traders te reconozcan</td><td>Contrato</td><td>Hasta que borres tu cuenta</td></tr>
  <tr><td>Fecha y versión de las condiciones que aceptaste, y tu confirmación de que tienes 18 años</td><td>Demostrar que las aceptaste</td><td>Interés legítimo</td><td>Hasta que borres tu cuenta</td></tr>
  <tr><td>Trade URL. Su código privado se guarda cifrado</td><td>Que quien tiene un acuerdo contigo pueda enviarte la oferta</td><td>Contrato</td><td>Hasta que la quites o borres tu cuenta</td></tr>
  <tr><td>Inventario público de CS2</td><td>Mostrar, valorar y comprobar skins</td><td>Contrato</td><td>Hasta que borres tu cuenta. Los objetos de intercambios pasados siguen en el historial sin tu nombre</td></tr>
  <tr><td>Anuncios, búsquedas, ofertas y chat</td><td>Negociar intercambios</td><td>Contrato</td><td>Hasta que borres tu cuenta. La otra persona conserva el historial sin tu nombre ni el texto de tus mensajes</td></tr>
  <tr><td>Las skins que guardas. Solo las ves tú</td><td>Enseñarte la lista y avisarte si bajan o desaparecen</td><td>Contrato</td><td>Hasta que las quites, se borre su anuncio o elimines tu cuenta</td></tr>
  <tr><td>Tu ficha en la página Traders, con las skins que tienes publicadas y su valor estimado. Sale mientras tengas skins publicadas; puedes apagarla en Ajustes</td><td>Que otros traders te encuentren</td><td>Interés legítimo</td><td>Mientras tengas skins publicadas, o hasta que la desactives</td></tr>
  <tr><td>Si pides ser trader confirmado: la petición, la respuesta y su fecha. Un moderador mira a mano tu reputación pública como trader con tu SteamID, por ejemplo en tu perfil de Steam o en csgo-rep.com, y decide. No copiamos lo que ve</td><td>Enseñar la marca en tu perfil, en tus anuncios y en Traders</td><td>Consentimiento</td><td>Hasta que la quites o borres tu cuenta. Si es que no, dos semanas</td></tr>
  <tr><td>Avisos dentro de la web</td><td>Informarte de ofertas, mensajes, plazos y de las skins que buscas o guardas</td><td>Contrato</td><td>90 días si los has leído, 365 como máximo</td></tr>
  <tr><td>Dirección que da tu navegador o tu iPhone para recibir avisos</td><td>Avisarte con la web o la app cerradas</td><td>Consentimiento</td><td>Hasta que los apagues, cierres sesión o borres tu cuenta</td></tr>
  <tr><td>Clave de la extensión, guardada como huella, y estado de las ofertas de tus acuerdos</td><td>Saber en qué punto está un intercambio</td><td>Contrato</td><td>La clave, 180 días o hasta que la desconectes. Los estados, hasta que borres tu cuenta</td></tr>
  <tr><td>Denuncias, disputas, pruebas, sanciones y apelaciones</td><td>Prevenir abusos y resolver conflictos</td><td>Interés legítimo. Obligación legal cuando la ley nos exige actuar</td><td>90 días desde que se cierra el caso o termina la sanción. Más si hay una reclamación abierta</td></tr>
  <tr><td>Si borras la cuenta con incumplimientos confirmados: huella hecha con tu SteamID y una clave secreta, referencia y fecha</td><td>Que borrar la cuenta no borre los incumplimientos</td><td>Interés legítimo</td><td>90 días desde la decisión</td></tr>
  <tr><td>Enlace que te trajo al registrarte y días en que usas la web</td><td>Saber si la web le sirve a la gente</td><td>Interés legítimo</td><td>El enlace, hasta que borres tu cuenta. Los días, 60 días</td></tr>
  <tr><td>Registros técnicos y errores del navegador, sin tu identidad</td><td>Mantener y proteger el servicio</td><td>Interés legítimo</td><td>Se sobrescriben al llegar a un tamaño máximo</td></tr>
  <tr><td>Correos que nos escribes</td><td>Contestarte</td><td>Interés legítimo</td><td>Hasta resolver tu consulta y las reclamaciones que puedan salir de ella</td></tr>
 </tbody></table></div>
 <p>Cuando la base es el interés legítimo, ese interés es proteger a los traders, evitar abusos y mantener y mejorar la web. Puedes oponerte.</p>
 <p>Sin tu SteamID no podemos abrirte una cuenta. Sin Trade URL ni inventario público no puedes intercambiar. Las copias de seguridad se borran a los 14 días.</p>
 <h2>De dónde salen los datos</h2>
 <p>Steam nos da tu SteamID, tu nombre, tu avatar y tu inventario público. Otros traders pueden aportar mensajes, denuncias e información sobre un acuerdo.</p>
 <p>Leemos tu inventario público de Steam en estos casos:</p>
 <ul><li>cuando lo sincronizas;</li>
  <li>cuando hay una oferta con tus skins;</li>
  <li>mientras tengas un intercambio acordado, para ver si ya está hecho: hasta cada 5 minutos las dos primeras horas, cada 15 el primer día y cada 3 horas después, 15 días como mucho;</li>
  <li>cuando uno de los dos dice que el intercambio está hecho, o cuando un acuerdo termina;</li>
  <li>mientras tengas skins publicadas, más o menos una vez al día;</li>
  <li>si activas la publicación automática, más o menos cada 6 horas.</li></ul>
 <h2>Qué ven los demás</h2>
 <ul><li><strong>Cualquiera, sin cuenta:</strong> las skins que publicas, con su desgaste, patrón, pegatinas, precio y lo que aceptas. No ve de quién son. Aun así, con los datos exactos de una skin alguien podría buscar a su dueño en webs que indexan inventarios públicos.</li>
  <li><strong>Los usuarios registrados:</strong> tu nombre y avatar de Steam, tus anuncios y búsquedas, y las skins intercambiables que has sincronizado. También un enlace a tu perfil de Steam, que puedes ocultar en Ajustes.</li>
  <li><strong>Los usuarios registrados, mientras tengas skins publicadas:</strong> tu ficha en la página Traders, con esas skins y su valor estimado. El resto de tu inventario no cuenta. Puedes quitarla cuando quieras en Ajustes y seguir intercambiando igual.</li>
  <li><strong>Quien tiene un acuerdo contigo:</strong> tu Trade URL, para poder enviarte la oferta.</li>
  <li><strong>Los moderadores:</strong> el mensaje que se denuncia y, en una disputa o al revisar un acuerdo roto, los datos y el chat de ese intercambio, hasta 200 mensajes. Son personas autorizadas por el responsable y obligadas a guardar el secreto.</li></ul>
 <p>No envíes por el chat documentos, claves ni datos sensibles.</p>
 <h2>Cookies y datos en tu navegador</h2>
 <ul><li>Una cookie protege el inicio de sesión con Steam. Dura 10 minutos.</li>
  <li>Otra mantiene tu sesión. Dura hasta que cierras el navegador, con un máximo de 7 días, o 180 días si marcas «Recordarme en este dispositivo», que en la app de iPhone viene marcado. Se borra al cerrar sesión.</li>
  <li>Tu navegador recuerda el idioma, los colores, la moneda, cómo miraste la última skin, los ajustes del visor 3D y qué mensajes de ayuda ya has visto. Durante la visita, también la página a la que volver y qué vista del inventario tenías abierta.</li></ul>
 <p>Puedes borrar todo esto desde tu navegador. No usamos cookies de publicidad{CLARITY_ID?', y de analítica solo si dices que sí':' ni de analítica'}.</p>
 {CLARITY_ID&&<p><strong>Microsoft Clarity, solo si dices que sí.</strong> Graba clics, desplazamientos y movimientos en la web para ver qué confunde. Guarda cookies en tu navegador y Microsoft recibe tu dirección IP, tu navegador y esas grabaciones, que pueden tratarse fuera de la Unión Europea. El texto de tu cuenta, tus chats y tus intercambios se oculta antes de salir de tu navegador. La base legal es tu consentimiento: puedes retirarlo en <strong>Ajustes › Cuenta</strong> o borrando los datos de esta web en tu navegador. Más en la <a href="https://www.microsoft.com/es-es/privacy/privacystatement" rel="noopener noreferrer" target="_blank">declaración de privacidad de Microsoft</a>.</p>}
 <h2>Cómo contamos las visitas</h2>
 <p>Para no contar dos veces a la misma persona, el servidor calcula una huella con tu dirección IP y tu navegador. Esa huella vive solo en la memoria del servidor, usa una clave que cambia cada día y no se guarda. Lo que guardamos es cuántas visitas llegan cada día desde cada enlace.</p>
 <p>Tu dirección IP también se usa en memoria para limitar abusos. No se escribe en los registros de la aplicación.</p>
 <h2>Quién interviene</h2>
 <div className="legal-table" tabIndex={0} role="group"><table><thead><tr><th>Quién</th><th>Qué hace</th><th>Qué recibe</th></tr></thead><tbody>
  <tr><td>Valve (Steam)</td><td>Confirma tu acceso y sirve perfiles, inventarios e imágenes</td><td>Tu SteamID en nuestras consultas y tu IP cuando tu navegador carga una imagen</td></tr>
  <tr><td>Hetzner, en Alemania</td><td>Aloja el servidor y la base de datos por cuenta nuestra</td><td>Los datos de la primera tabla</td></tr>
  <tr><td>Cloudflare</td><td>Gestiona el dominio y reenvía los correos de contacto por cuenta nuestra</td><td>Los correos que nos escribes. El tráfico de la web no pasa por su proxy</td></tr>
  <tr><td>El proveedor de nuestro buzón de correo</td><td>Guarda los correos de contacto</td><td>Los correos que nos escribes</td></tr>
  <tr><td>Google, Mozilla, Apple o Microsoft, según tu navegador</td><td>Entregan los avisos si los activas</td><td>Una señal vacía: no ven de qué trata</td></tr>
  <tr><td>Apple, si activas los avisos en la app de iPhone</td><td>Entrega los avisos en tu iPhone</td><td>El tipo de aviso, por ejemplo «oferta nueva» o «han publicado una skin que buscas», y el número interno del intercambio. Nunca nombres, skins, precios ni lo que dice un mensaje</td></tr>
  <tr><td>SkinHub, cuando inspeccionas un arma, cuchillo o guantes en 3D</td><td>Enseña la skin en 3D dentro de nuestra página</td><td>Tu dirección IP, tu navegador y que vienes de SkinTandem. También los datos de la skin: si has iniciado sesión, su código de inspección, que incluye el número del objeto en Steam; si no, una copia sin ese número. Nunca tu cuenta. Los trata según sus propias políticas</td></tr>
  <tr><td>Skinport y Banco Central Europeo</td><td>Nos dan precios de referencia y tipos de cambio</td><td>Nada sobre ti</td></tr>
 </tbody></table></div>
 <p>También podemos entregar datos a una autoridad cuando la ley nos obliga.</p>
 <h3>Datos fuera de Europa</h3>
 <p>Valve y los servicios de avisos pueden tratar datos en Estados Unidos como responsables propios, según sus políticas. Cloudflare puede hacerlo por cuenta nuestra, con el <a href="https://www.cloudflare.com/cloudflare-customer-dpa/" rel="noopener noreferrer" target="_blank">Marco de Privacidad de Datos UE-EE. UU. o las cláusulas contractuales tipo</a>. Escríbenos si quieres más información sobre estas garantías.</p>
 <h2>La extensión del navegador</h2>
 <p>SkinTandem Helper es opcional. Hace tres cosas:</p>
 <ul><li><strong>Añade los objetos acordados</strong> a la ventana de intercambio de Steam cuando pulsas «Abrir oferta en Steam».</li>
  <li><strong>Mira el estado de tus ofertas</strong> cuando pulsas «Comprobar en Steam» o abres tu página de ofertas de Steam. La página se examina en tu navegador, con tu sesión de Steam, para encontrar las ofertas de tus acuerdos.</li>
  <li><strong>Envía a SkinTandem</strong> el código del intercambio, el número de oferta, el estado y la hora de esas ofertas. Las demás ni se guardan ni se envían.</li></ul>
 <p>No lee tu contraseña ni tus cookies, y no consulta Steam en segundo plano. Con Chrome abierto, sí pregunta a SkinTandem si un intercambio ha terminado, para avisarte. Guarda en tu navegador una clave propia y los números de las ofertas enviadas con ella. Al desinstalarla se borran.</p>
 <h2>Decisiones y menores</h2>
 <p>El sistema puede marcar un caso, pero las sanciones las decide siempre una persona.</p>
 <p>SkinTandem es solo para mayores de 18 años. Si sabemos que una cuenta es de un menor, la cerramos y borramos sus datos.</p>
 <h2>Tus derechos</h2>
 <p>En <strong>Ajustes › Tus datos</strong> puedes descargar tus datos y borrar tu cuenta. Escribiendo a <Mail/> puedes pedir acceso, corrección, borrado, limitación o portabilidad, y oponerte a un uso. Contestamos en un mes como máximo, salvo que la ley permita ampliarlo.</p>
 <p>Puedes retirar un consentimiento cuando quieras. Eso no cambia lo que se hizo antes.</p>
 <p>Si una restricción, un intercambio abierto o tu papel de moderador no te deja borrar la cuenta, escríbenos y estudiaremos tu petición aunque el caso siga abierto. También puedes discutir una huella de incumplimiento después de haber borrado la cuenta.</p>
 <p>Si crees que no lo hacemos bien, puedes reclamar ante tu autoridad de protección de datos. En España es la <a href="https://www.aepd.es" rel="noopener noreferrer" target="_blank">AEPD</a>.</p>
 <h2>Cambios</h2>
 <p>Si cambiamos algo importante, te avisaremos en la web antes de aplicarlo.</p>
</>}
