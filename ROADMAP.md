# Mándalo — Estado del proyecto

> Este archivo es el estado operativo: qué está listo, qué está roto, qué falta construir.
> Para reglas de negocio y arquitectura estable, ver `CLAUDE.md` (fuente de verdad).
> Última actualización: 21 de diciembre de 2026. El saludo de WhatsApp y el inicio de `/app` solo muestran categorías con al menos una tienda `activa`. Con Peke's pausada no sale Abarrotes; el número 1 es la primera categoría que sí tiene tienda. Si el cliente nombra una categoría vacía, se le dice y se le ofrecen las demás. La URL `/app/categoria/abarrotes` sigue avisando que no hay tienda activa. No se tocó Supabase, no se llamó a OpenAI, no se mandó WhatsApp y no está mergeado ni desplegado. Aparte, en `main` ya fallan `scripts/check-order-loss.ts` (7 pedidos de Peke's: la lista dice «¿Están bien estos productos?» y no trae envío ni servicio) y `c-ribeye` en `scripts/check-order-intake.ts`. No se tocaron en este cambio.
> Actualización anterior: 16 de diciembre de 2026. Conversaciones #249 y #248: un saludo o «puedo hacer un pedido» ya no contesta «No entendí»; un mensaje con el pedido en camino dice el estado y se lo pasa al admin y al repartidor por el outbox. «Me agregas…, Tia roja» no parte el verbo ni la marca. Cartera, paquete y kilo conservan la cantidad. «Quita», «quítale», «ya no quiero» y «sin» quitan, sin confundir «sin lactosa». La app guarda el teléfono como `521`, igual que WhatsApp; el cierre junta los dos chats. El reporte del lunes ya no usa el RPC que choca con la columna `valor`, no borra las métricas si no encoló, y el log ya no dice `[object Object]`. La hora al cliente no lleva doble punto y el admin ve la hora de México. `CONTEXTO.md` dice envío $15 y servicio $10. El SQL `supabase/migrations/20261216_fix_read_and_reset_metricas.sql` y `scripts/merge-customer-phones.ts` no se corrieron. No se llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase. No está mergeado ni desplegado.
> Actualización anterior: 28 de noviembre de 2026. Historial: al cerrar un pedido se copia a `pedidos_historial` (pedido, tiendas, productos, estado y motivo) y después se borra la fila viva. El SQL `supabase/migrations/20261128_pedidos_historial.sql` no está aplicado. El backfill `scripts/backfill-pedidos-historial.ts` no se corrió. Embudo: una pregunta del modelo ya no se usa como búsqueda (se acabó «No encontré Tipo Nescafe» / «No encontré Tamano Quieres»); si el modelo no llama herramientas y hay dos o más líneas de producto, entra el parser; «Camselar» pregunta si se cancela. Un solo «¿Seguimos con tu pedido?» a los 10 min, solo en selección de productos, detrás de `BUILDING_NUDGE` apagado. `capture_snapshot` guarda step, stepAt, reprompts, nudgedAt y lastCustomerAt. La cancelación a las 3 h sigue. No se llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase. No está mergeado ni desplegado.
> Actualización anterior: 26 de octubre de 2026, noche. Precio de tienda: `1,049` y `1.049` valen 1049, no $1.05. Si el monto queda debajo de $10 o muy abajo del menú, se le pide a la tienda que lo confirme y no se le manda al cliente. Si la tienda contesta un pedido que ya venció y está en el archivo, se le dice que se canceló por tiempo. La tienda tiene 20 min (aviso a los 11, quedan 9). El teléfono de la app `52` + 10 se manda a WhatsApp como `521` + 10; el SÍ de WhatsApp y el botón de la app confirman el mismo pedido. No hay migración. Va en el PR borrador, sin merge y sin deploy. No se llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase.
> Actualización anterior: 26 de octubre de 2026. Dirección en WhatsApp: se aceptan el pin, calle y número (libramiento o carretera a Cuquío incluidos), links de Maps y plus codes dentro del radio de 1.5 km. Si el cliente no puede mandar GPS, se pide la calle. A los 2 intentos fallidos se guarda el texto con «dirección por confirmar» para la tienda y el repartidor. Fuera de Ixtlahuacán del Río no se guarda. En Peke's, condón, preservativo y los typos (xico, precerbativos) ofrecen Sico, no Condones Premier. El saludo ofrece pedir por WhatsApp o en la app (https://mandalo1.vercel.app/app) y deja las tres categorías al final. Va en un PR borrador, sin merge y sin deploy. No se llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase. No cambia el esquema.
> Actualización anterior: 24 de octubre de 2026, noche. Ajuste visual: botones de 52px, íconos gruesos, monograma en el header y ficha de tienda con tarjeta y botón +. La lógica no cambió. La app se acerca al estilo de Uber Eats: bienvenida, tres tarjetas (Tienda, Restaurantes, Carnicería) y luego la tienda. Peke's se parte en anaqueles por palabras clave, sin IA y sin escribir la columna. Los extras y la salsa solo salen en restaurantes. La dirección se busca con OpenStreetMap y Nominatim, sin API key. Google queda apagado salvo `NEXT_PUBLIC_MAP_PROVIDER=google` y la llave. Sigue en el PR borrador. La migración no está aplicada. No se llamó a OpenAI, no se mandó WhatsApp, no se envió push real y no se escribió en Supabase.
> Actualización anterior: 24 de octubre de 2026. Primera versión de la app web PWA en `/app` y `/api/app/*`, en un PR borrador. No está mergeada. La migración `supabase/migrations/20261024_app_pwa_usuarios_push.sql` es propuesta y no está aplicada. El catálogo es solo lectura. El pedido entra al flujo de WhatsApp que ya usan la tienda y el repartidor. El push se engancha al cambio de estado sin cambiar el comportamiento del bot. No se llamó a OpenAI, no se mandó WhatsApp, no se envió push real y no se escribió en Supabase. El detalle vive en `docs/app-pwa.md`.
> Actualización anterior: 22 de octubre de 2026. Pedir de Peke's: no duplica líneas ni preguntas del mismo producto, limpia «no contamos con», las opciones traen el sustantivo y el pie de QUITAR, y acepta quitar/cancelar con dedo sin confundir canela. La tienda (las tres) tiene 15 min para confirmar, recordatorio único a los 8; el cliente ve que tarda unos 15 minutos o menos. No se llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase. No está mergeado ni desplegado.
> Actualización anterior: 20 de octubre de 2026. Reparto de Mándalo de 8:00 a 23:30.
> El 5213314705434 se llama Moy (antes Roberto): 8:00–23:30 todos los días
> menos sábado. Mateo también cierra a las 23:30 (sábado 8:00–23:30).
> Cada tienda conserva su horario. George (tienda 5) y La Central (tienda 6)
> confirman con `ORDEN #N CONFIRMO` antes del repartidor; abarrotes sigue
> cotizando con `ORDEN #N PRECIO`. Las tres pueden quitar productos con
> `ORDEN #N NO HAY producto` (varios, separados por coma): el cliente ve el
> pedido sin eso, envío $15 y servicio $10, y responde sí o no. El SQL
> `supabase/migrations/20261020_moy_horario_2330.sql` no está aplicado.
> No se llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase.
> Actualización anterior: 19 de octubre de 2026, noche. Cargo al cliente:
> $15 de envío para el repartidor y $10 de servicio para Mándalo, $25
> más los productos. El resumen muestra siempre `🛵 *Envío: $15*` y
> debajo `servicio $10`. En `pedidos`, `servicio_repartidor` es 15 y
> `servicio_mandalo` es 10. Va en un PR borrador aparte de los arreglos.
> No está mergeado ni desplegado. La migración
> `supabase/migrations/20261019_cargo_cliente_25.sql` solo cambia los
> defaults y no está aplicada; no toca totales ya guardados. Los
> arreglos de las pruebas del 18 de octubre ya están en `main` (PR #55).
> No se llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase.
> En Peke's sigue una pregunta y un producto por mensaje. Una frase
> con varias opciones («una Pepsi y una manzana», «el 2 y el 4») anota
> una línea por opción. `queso crema`, `leche condensada` y `crema de
> cacahuate` no se confunden con queso, leche o crema; en Peke's
> «queso crema» alcanza Philadelphia. Una tienda sin lista encola las
> dudas y no las pierde. «Agrega 2, Mirindas» es cantidad 2; «Mar y
> Tierra» no se parte; «una orden de dos de queso» es 1 Dedos de Queso.
> «otro/otra» suma 1 si el producto ya está. «meriendas» llega a
> Mirinda. «7 Up 1.5 Lt» se queda en ese producto. Quitar («quítame»,
> «saca») no agrega. En La Central la medida contestada se queda en el
> corte que se preguntó. «sin verdura» es nota, no un producto.
> «hamburguesa de res» sin tamaño pregunta chica o grande; «de pollo»
> sigue en la chica; «otra» también pregunta. Una dirección floja
> («manzana», «lote») solo cuenta en la fase de ubicación. Cancelar
> por inactividad archiva el chat y marca `pedido_tiendas` en
> cancelado; si la tabla de archivo no está, el cierre sigue.
> Pruebas: `npm run check` ok (restaurante 127/127, pedido anclado
> 104/104, Peke's 22 + el pedido real, flujo 349, pérdida 24, intake
> 64). `check-pekes-broad` 300×3: semilla 20261017 quedó 899/900
> (99.9%), el mismo fallo de juicio de «7 Up 1.5 Lt» de antes (sí se
> anota el de 1.5); semilla 20261018 quedó 900/900. George 34
> productos del menú, 11,790 frases de dos palabras, cola, quitar y
> medida de La Central ok. `tsc` y `next build` ok.
> Actualización anterior: 17 de octubre de 2026, tarde. En Peke's
> (tienda 7) cada mensaje trae una sola pregunta y un solo producto,
> en el orden en que el cliente los pidió. Lo exacto se anota sin
> volver a preguntar. Si hay opciones, salen numeradas solo de ese
> producto, con un avance breve («Producto 2 de 4»). Si no está, se
> nombra: «Perdón, no contamos con X». Al terminar las dudas se muestra
> el carrito y se pide el sí; un sí con charla («Sí, qué tal…») pasa a
> la ubicación. Una marca de varias palabras no se parte («member, Mark»
> y «Member's Mark» siguen siendo el agua). «2 l y medio» es 2.5 L.
> «un paquete de aguas» pregunta, no elige una caja. Chile y salsa se
> tratan como el mismo tipo cuando también va el nombre (Costa Brava).
> La bienvenida de Peke's, George y La Central explica cómo pedir,
> agregar, quitar y corregir. George y La Central no cambian su lógica
> de pedido. El último turno de la tarde usó gpt-4o-mini porque el
> agente arranca en ese modelo y solo salta a gpt-4.1-mini después de
> 2 fallas de validación; en ese turno `finish_cart` salió a la primera.
> No es el fallback de `openaiClient`. No se cambió el modelo.
> Actualización anterior: 17 de octubre de 2026. En Peke's un pedido
> de varios renglones ya no junta pedazos ni anota lo que sobró.
> «Dos.» suelto se pega al renglón de abajo. Cada cosa que entra al
> carrito pasa por el validador y tiene que ser del mismo tipo que
> pidió el cliente: «cajitas» no es Kellogg's. Si hay duda, salen
> todas las preguntas juntas, cada una con opciones numeradas; si no
> hay opciones, se dice que no contamos con eso. «Cuáles tienes?»
> vuelve a listar las opciones sin llamar al modelo. La búsqueda
> entiende diminutivos y tamaños en general (vasitos → vaso, cuarto
> = 1/4 = 250 ml = 8 oz, medio litro = 500 ml) y no recorta troncos
> cortos («sanitas» no es «sana»). No hay sinónimos por producto.
> El pedido real (grenetina, lechera, Clavel, queso crema, vasitos de
> cuarto) pregunta grenetina y lechera con opciones, anota Clavel y
> el queso crema de 190 g, y dice que no hay vasitos de cuarto. No
> entra Kellogg's. La migración
> `20261017_lista_diminutivos_tamanos.sql` NO está aplicada: reemplaza
> la función amplia, conserva la palabra completa y agrega esos
> diminutivos y tamaños. El tope sigue en 5 opciones. Una falta no
> anota sola: pregunta, y si la familia es grande dice que se puede
> escribir otro tamaño o sabor. Abreviaturas ET/CJ/PZ, mayúsculas y
> el número del nombre («7 Up», «ET 4») no parten el producto ni se
> vuelven cantidad. Una palabra o frase ambigua que coincide con
> varios productos o con varios tipos (sabor, color o marca suelta:
> «naranja», «fresa», «marlboro», «chinita») no se anota: salen
> opciones numeradas reales, con presentación, agrupadas por tipo
> (el más común primero). Solo se anota cuando nombre y presentación
> identifican un único producto. «chinita» ofrece Sal China y La
> Chinita; «jugo manzana boda» y «jugo fresa boda» incluyen Jugo Bida;
> «jugo cosecha para» incluye Cosecha Pura Naranja; «speed cool stcke»
> ofrece Speed Stick Cool. Una palabra de tipo («jugo») no descarta
> una opción cuyo nombre no la trae si la marca o el sabor coinciden.
> `scripts/check-pekes-loose.ts` toma las 50 palabras que aparecen en
> más productos de tipos distintos: ninguna anotó directo y todas
> dieron opciones numeradas. `scripts/check-pekes-broad.ts` (300
> productos, las 97 categorías, tres formas de pedirlo) quedó en 899
> de 900 (99.9%) con la semilla 20261017 y en 900 de 900 (100%) con
> la semilla 20261018. No hubo productos de otro tipo en el carrito
> ni preguntas sin opciones. El único fallo es el juicio de falta
> sobre el nombre exacto «7 Up 1.5 Lt» (el nombre no tiene una palabra
> de 4 letras, así que la falta generada es el propio nombre): el
> producto sí se anotó, 1 pieza. George y La Central siguen igual.
> No está mergeado. No se llamó a OpenAI, no se mandó WhatsApp y no
> se escribió en Supabase.
> Actualización anterior del mismo día: la búsqueda de Peke's
> se prueba contra el catálogo completo (12,865 filas,
> `scripts/fixtures/pekes-catalogo-completo.json.gz`). Si el cliente
> escribe nombre y presentación de un solo producto, se anota:
> «Sanitas 100 Toallas» y «coca 600». Si es vago o viene mal escrito
> y hay varias opciones reales, se numeran: «sanitas» ofrece Sanitas
> y Sanitas 100 Toallas; «cocacola», «jabon zote», «servilletas» y
> «papel petalo» preguntan. «un nito» sigue en Nito 62g y «una caja
> de nito» en la caja. Servilletas y papel Pétalo sí están (Petalo,
> Lys, Hig Petalo). «algo de limpieza» ofrece Fabuloso, Pinol y cloro;
> «refresco» ofrece Coca y las otras marcas. Lo que no existe
> (kombucha) dice «no contamos con X. ¿Deseas quitarlo de la lista?».
> La ventana de 200 prioriza la palabra completa. Con 12,865 productos
> no hace falta un índice nuevo: ya están `productos_tienda_tienda_idx`
> y, si se corrió `20261015`, el GIN de `mandalo_fold`. La migración
> `20261017_lista_palabra_completa.sql` queda en el PR y NO está
> aplicada: puntúa 8 la palabra exacta y 2 el pedazo, pega «600 ml»
> con «600ml», y ordena la exacta primero. Si más de 200 filas traen
> la misma palabra (fresa), el tope se llena con esas. «algo de
> limpieza» y «refresco» mandan también fabuloso/pinol/cloro y
> coca/sprite/pepsi/mirinda para que no se queden fuera del tope.
> Prueba: `scripts/check-pekes-search.ts`. George y La Central siguen
> igual. No se tocó nada después del sí. No está mergeado. No se
> llamó a OpenAI, no se mandó WhatsApp y no se escribió en Supabase.
> Actualización anterior: 16 de octubre de 2026. La toma del pedido
> (antes del sí) tiene una sola salida: el modelo busca y arma el
> carrito con ids reales, y el código valida y pinta las plantillas.
> Ya no se borra lo que el modelo anotó para rehacer la pregunta.
> `finish_cart` no es el sí: el resumen se vuelve a mostrar y la
> ubicación espera a que el cliente confirme. «pawer» cae en Powerade,
> «Pepe si» en Pepsi y Halls Menta gana a Mentas Menta. Un kilo que no
> existe (frijol) se dice y no se cambia por lata. El carrito guarda
> `producto_id` y el modelo recibe búsqueda, carrito, pregunta pendiente
> e historial (`scripts/check-order-intake.ts`). `scripts/real-smoke.ts`
> queda listo para una conversación por tienda con OpenAI real; no se
> corrió. Sigue en draft, sin merge ni deploy, sin WhatsApp ni Supabase.
> Actualización anterior: 16 de octubre de 2026. Si el cliente no dice
> tamaño ni caja, el abarrotes anota la pieza estándar: nombre base,
> sin caja ni modificadores, en el tamaño que más se repite. Pregunta
> solo cuando en ese mismo tamaño hay varios sabores, aromas o
> variantes. «un nito» queda en Nito 62g (id 4034); caja, duo, funk y
> hotkis solo si los nombran. El mensaje de Víctor en Peke's hace una
> sola pregunta (los aromas de Fabuloso de 1 L). «una coca» queda en
> Coca 355ml; «leche» sigue preguntando porque varias marcas comparten
> el litro. Sigue en el draft #50, sin merge ni deploy, sin OpenAI.
> Actualización anterior: 16 de octubre de 2026. El agente lee el mensaje
> completo y no suelta un producto en silencio: queda en el carrito, se
> dice «No tenemos…», o es la única pregunta abierta. Las opciones son
> de esa categoría, sin repetir, y un «1», «ese» o un nombre parcial
> contestan esa pregunta. «fuste» cae en Fuzetea y «donado» / «bonafon»
> en Bonafont. George y La Central cierran con precio y $35 a la
> primera (la marinada pregunta solo si existen las dos). Peke's lista
> sin precio de producto. La caja no se anota si no la pidieron. Al
> elegir una tienda cerrada se dice su horario y que se puede programar.
> `scripts/check-order-loss.ts` entra en `npm run check` y falla si se
> pierde un producto o el pedido pasa de 2 preguntas. Los mensajes de
> Víctor (Peke's y George) y los kilos/gramos de La Central salen bien
> a la primera con el modelo mock. El SQL
> `supabase/migrations/20261016_lista_sinonimos_faltas.sql` no está
> aplicado: el ranking de TypeScript ya expande esos sinónimos. No está
> mergeado ni desplegado. No se llamó a OpenAI.
> Actualización anterior: 16 de octubre de 2026. Sigue en el draft #49, sin
> merge ni deploy. Peke's cotiza (opciones sin monto; la tienda manda
> ORDEN #x PRECIO). Carnicería y restaurante siguen con precio fijo.
> Un pin dentro del círculo de 1.5 km se acepta; uno de afuera se rechaza
> y el chat se queda pidiendo otra ubicación, la dirección o cancelar.
> Un pin vacío ya no se lee como 0,0 (eso caía fuera de la cabecera).
> Si Whapi manda grados, un entero ×1e7 o un link de Maps, se usan esas
> coordenadas. El bbox equivalente está propuesto en `geo.ts`
> (`PROPOSED_CABECERA_BBOX`) y no está activo. Si nadie acepta el pedido,
> la tienda también recibe el aviso de cancelación. Cambiar de tienda con carrito pregunta si se cancela.
> El repartidor ya no lee «contacta al administrador».
> Actualización anterior del mismo día: una queja o «quiero hablar
> con alguien» se atiende en el chat, sin avisar al admin y sin prometer
> que alguien va a llamar. Cancelar, en cualquier fase, pregunta «¿Quieres
> cancelar el pedido? Sí o No»: el sí borra el pedido y vuelve al saludo;
> el no sigue donde iba. Si la tienda o el repartidor ya tenían el pedido,
> el aviso les llega directo por WhatsApp. Timeouts, alerta operativa y
> sin repartidor no cambian.
> Actualización anterior: 16 de octubre de 2026. Las pruebas de pareo usan
> el export real: George 56, La Central 19 y 1,278 filas de Peke's
> (`scripts/fixtures/george-catalogo.json`, `lacentral-catalogo.json`,
> `pekes-real.json`), con marca, presentación y alias vacíos. Ya no hay
> ids de muestra 91000+. El mismo caso corre con el ranking de TypeScript
> y con el orden actual de `buscar_lista_productos_tienda_amplia`
> (`pekes-search.json`), así que no anota la caja ni cierra el pedido
> aunque la migración de orden no esté aplicada. Tortas, sincronizadas,
> quesadillas y alitas vienen en el export de George con `disponible`
> false y el bot no las vende. Prueba offline:
> `scripts/check-order-matching.ts`. No está mergeado ni desplegado.
> Actualización anterior: 16 de octubre de 2026. El agente ya no anota un
> id que no salió de `search_products` ni cierra con «¿Están bien?» si
> falta un producto o la misma llamada falló dos veces. El tamaño se lee
> del nombre cuando marca y presentación vienen vacías: un Nito pregunta
> (62 g, Duo o caja) y una caja sí elige la caja. «está mala» no se
> escala; «solo una pieza» cambia la línea. El orden de la búsqueda
> amplia (palabra exacta antes que el pedazo) está en
> `supabase/migrations/20261016_lista_productos_orden_exacto.sql` y no
> está aplicado.
> Actualización anterior: 16 de octubre de 2026. Abarrotes con lista
> pregunta un producto por mensaje (máximo 5 opciones reales) y guarda
> la cola en `pendingAsk`. En George, un sí de la lista («sí», «así está
> bien», «ok sí», «1») pide la ubicación aunque haya un pending viejo;
> fuera de horario ese mensaje dice que el pedido se programa. Antes de
> borrar el pedido se copia el chat a `conversaciones_archivo`
> (`supabase/migrations/20261016_conversaciones_archivo.sql`, Víctor lo
> corre en el SQL Editor; si no está, el cierre sigue). Prueba offline:
> `scripts/check-order-agent.ts`. No está mergeado ni desplegado.
> Actualización anterior: 16 de octubre de 2026. La prueba en vivo de
> Víctor (15 de octubre, 9:20–9:27 pm) en Mini Super Peke's y George,
> con `ORDER_AGENT=on`, se salió al bot viejo, anotó productos que no
> pidió, soltó Fabuloso y chicles, no mandó la foto del menú y se quedó
> callado en un «Ok». Este borrador deja el pedido en el agente para
> abarrotes, carnicería, restaurante y tienda sin lista. El buscador
> de la lista rankea sinónimos y tokens parciales en TypeScript; hay
> una función SQL nueva (`buscar_lista_productos_tienda_amplia`) que
> no está aplicada. No está mergeado ni desplegado.
> Actualización anterior: 16 de octubre de 2026. La prueba en vivo de
> Abarrotes Agua Santa (15 de octubre, 6:47–6:52 pm) no preguntó marca
> ni tamaño, armó nombres como «2 2 Queso Crema», soltó la leche y, al
> confirmar, volvió a preguntar maíz o harina hasta quedarse en silencio.
> El borrador corrige eso: con lista (Peke's) hay que buscar antes de
> anotar y preguntar las opciones reales; sin lista, lo genérico pregunta
> marca, tipo o tamaño y lo específico se anota. Litros, marca y
> presentación se guardan. El sí de un carrito del agente pide la
> ubicación. Un número o un «está bien» contestan la pregunta pendiente.
> Si el mismo aviso se bloquea en 60 s, sale un texto distinto una vez.
> Prueba offline: `scripts/check-order-agent.ts`. No está mergeado ni
> desplegado.
> Actualización anterior: 15 de octubre de 2026. Auditoría previa al
> deploy, en el mismo borrador del PR #44, sin merge y sin deploy.
> Un eco del aviso a la tienda (trae `PRECIO 150` y `NO_DISPONIBLE
> nombre del producto`) ya no se cotiza ni se marca como faltante.
> Lo mismo un eco de la oferta al repartidor. «ok» o «recibido» de
> tienda o repartidor no reciben otra guía. El cliente que reenvía un
> texto nuestro (saludo, ejemplo, error, ubicación en tiempo real) no
> se vuelve a procesar, aunque el proceso no tenga memoria del envío.
> Prueba offline: `scripts/check-outbound-loops.ts`.
> Actualización anterior: 15 de octubre de 2026. El PR #43, ya en `main`,
> contestaba los eventos `system`/`unknown` de Whapi (sin texto y sin
> adjunto) como si fueran un archivo. Cada respuesta generaba otro
> evento igual y el bot se quedaba en bucle. Producción se regresó al
> PR #42. Este arreglo está en borrador: no se mergea y no se despliega.
> Esos eventos se ignoran. «Solo texto» solo sale ante audio, voz,
> video, imagen, sticker, documento, contacto o gif. Además, el mismo
> texto no se le manda dos veces al mismo número en 60 segundos, y hay
> un tope de 6 mensajes distintos por número en ese minuto. El pin y la
> ubicación en tiempo real se quedan como en el #43. Prueba offline:
> `scripts/check-flow-router.ts`.
> Actualización anterior: 15 de octubre de 2026. Revisión de Víctor sobre
> el borrador de atajos (PR #43), sin merge y sin deploy. Si ya hay
> productos y piden otra tienda, se pregunta antes de borrar. Un pedido
> es de una tienda a la vez. La dirección escrita vuelve a valer, igual
> que el pin; la ubicación en tiempo real no. Audio, video, imagen,
> sticker, documento, contacto u otro adjunto piden texto y repiten el
> paso. Prueba offline: `scripts/check-flow-router.ts`.
> Actualización anterior: 15 de octubre de 2026. Auditoría de atajos del
> flujo, en borrador, sin merge y sin deploy. Un cambio de tienda usa
> el mismo aviso que el menú. El agente solo entra en pedido o en una
> corrección. Preguntas, saludos, medios y la dirección escrita no
> cambian la fase. Prueba offline: `scripts/check-flow-router.ts`.
> Actualización anterior: 15 de octubre de 2026. Atajos del pedido en borrador
> (sin merge y sin deploy). La fase queda categoría → tienda → ejemplo →
> pedido → ubicación → resumen. Antes de elegir tienda con un match
> determinista, el bot general no contesta el pedido ni pega
> `business_name`. Una frase larga con la categoría suelta la tienda
> cerrada y muestra la lista fija. Nombres parecidos (Pekes, Penes,
> Peques, peke) eligen Mini Super Peke's. Cancelar, también por timeout,
> manda el aviso y el menú de categorías. En el resumen, «no pedí X» /
> «es Y» no agregan el producto negado. Con `ORDER_AGENT=on` el agente
> es el único camino de pedido. Prueba offline:
> `scripts/check-order-shortcuts.ts`. Falta WhatsApp real.
> Actualización anterior: 15 de octubre de 2026. Hay un agente de pedido
> con herramientas en `src/lib/orderAgent/`. Está apagado:
> `ORDER_AGENT=off` es el default y producción sigue el flujo de
> siempre. Se prende con `ORDER_AGENT=on`. El modelo es
> `OPENAI_ORDER_MODEL` (default `gpt-4o-mini`). Si un turno falla la
> validación dos veces, ese turno sigue con
> `OPENAI_ORDER_ESCALATION_MODEL` (default `gpt-4.1-mini`, aunque el
> catálogo viejo use otro default). Cada turno se anota en
> `pedido_eventos` con `tipo_evento` `agent_turn`. No hay migración:
> esa columna ya es texto. Los arreglos de cambio de tienda, respuesta
> corta y pregunta inventada van prendidos aunque el agente esté
> apagado. No está mergeado ni desplegado. Falta la prueba en
> WhatsApp real con el interruptor prendido.
> Actualización anterior: 15 de octubre de 2026. La lista de abarrotes ya no
> se corta en 1000 filas. Mini Super Peke's (tienda 7, unos 12,865
> productos) se busca en el servidor: a lo más 80 candidatos por el
> mensaje, y `matchLista` corre sobre esos. Agua Santa, con 1000 o
> menos, sigue trayendo la lista completa. El SQL no está aplicado y
> no se despliega todavía: `supabase/migrations/20261015_productos_lista_trgm.sql`
> (extensión `pg_trgm`, índice GIN en `nombre_producto` y la función
> `buscar_lista_productos_tienda`). No borra filas. Sin esa función,
> una tienda grande se queda sin lista en el turno en vez de matchear
> contra las primeras 1000. El motor de George y La Central no se tocó.
> Actualización anterior: 15 de octubre de 2026. Fotos nuevas de menú, sin
> cambiar precios. `public/menus/carniceria-la-central.png` es la de
> Carnicería La Central. George se manda desde `public/menus/george.png`
> (el bot la prefiere) y, si esa no entra al despliegue, desde
> `public/menus/george.b64.NN`, regenerados con la misma foto. La foto
> nueva no imprime un monto de envío. La Central coincide en los 19
> precios. El catálogo de George ya no trae tortas, sincronizadas,
> quesadillas (incluido el ingrediente extra) ni alitas. Si las piden,
> el bot dice que no las manejamos y sugiere lo más cercano: el boneless,
> esa hamburguesa, o una hamburguesa. Los precios de lo que sí está no
> cambiaron. No hay semilla SQL de George en el repo. Sin merge y sin
> deploy.
> Actualización anterior: 15 de octubre de 2026. Horario de reparto 8am–9pm
> (hora de México) y oferta del pedido a todos los repartidores en su
> horario semanal. Mateo (tardes, sábado completo) y Roberto (todos los
> días menos sábado) son los activos; Paul no se toca. El SQL de la
> columna es `supabase/migrations/20261015_repartidores_horario_json.sql`
> y el de los datos es
> `supabase/data-fixes/20261015_repartidores_mateo_roberto.sql`.
> Ninguno se aplicó. Hay que correrlos antes de desplegar: sin
> `horario_json` el despacho no encuentra repartidor y cancela con el
> aviso al admin. No se borra ninguna fila. Hueco ya existente, fuera
> de este cambio: el recordatorio y la cancelación de timeout usan la
> misma llave de outbox para cliente y tienda, así que el aviso a la
> tienda de esa cancelación no se encola. El aviso a cada repartidor
> sí lleva su propia llave. El cargo al cliente es **$35 de envío y
> servicio** (`servicio_mandalo` 0 + `servicio_repartidor` 35), una sola
> línea. Reemplaza el $25 del 5 de octubre de 2026. No se parte en $10 + $25.
> La foto anterior de La Central imprimía $25 en el pie; el ticket no
> lee ese número.
> Actualización anterior: 15 de octubre de 2026. El cron de timeouts fallaba
> al reclamar el outbox (`PGRST203`): en la base hay dos funciones
> `claim_admin_notificaciones_batch` y el worker no mandaba `p_pedido_id`
> ni `p_tipo`. Ahora los dos llamados los mandan siempre. Sin pedido ni
> tipo van `null`. En la función de 5 argumentos (migración `20260805`)
> null no filtra: `p_pedido_id is null or an.pedido_id = p_pedido_id`,
> igual para el tipo. Sin migración, sin merge y sin deploy.
> Actualización anterior: 15 de octubre de 2026. Arreglos de confiabilidad
> en un PR en borrador, sin merge y sin deploy. Un pedido que se queda
> armando más de 3 horas se cancela en silencio (`inactivo`). Un saludo
> después de 2 horas empieza de cero. Si no hay repartidor, se avisa al
> momento y se cancela con ese motivo. La tienda que escribe texto libre
> recibe el formato, y un precio suelto se acepta si solo hay un pedido
> abierto. El outbox reintenta dentro del cron de timeouts, hasta 5 veces.
> En George y La Central el primer SÍ, ya con precios y $25, es el último;
> la tienda recibe "Prepáralo" después de ese SÍ. "Abarrotes Agua Santa
> (PRUEBA)" sigue activa y visible. El SQL apaga ZAGU (`activa = false`)
> sin borrarla; Abarrotes Peques no se crea hasta que lleguen sus datos.
> El archivo es `supabase/data-fixes/20261015_reliability_audit_fixes.sql`
> y no se aplicó. No se borra ninguna tabla.
> Actualización anterior: 10 de octubre de 2026. El motor de catálogo
> usa `gpt-4o-mini` (temperatura 0) por defecto. `gpt-5.5` (esfuerzo
> none, sin temperature) entra solo en ese turno si mini falla: error
> o corte de la API, JSON ilegible o fuera de esquema, nada usable
> cuando el mensaje sí traía contenido, o una corrección (quitar sin
> mover el carrito, cambio de una parte con el total distinto, o nombre
> exacto / parecido). `OPENAI_ORDER_ESCALATION_MODEL` vacío apaga el
> salto. Si el salto también falla, sigue el lector de respaldo. El bot
> general no cambia. No está mergeado ni desplegado. La base no se tocó.
> Actualización anterior del mismo día: la evaluación en vivo
> de `0f1d4e1` (`gpt-5.5`, esfuerzo none) dejó el corpus en 182–183/185
> sin graves. El guardia del nombre exacto convertía «bistec de res
> marinado» en la fila sin marinar: si el mensaje dice marin*, no se
> toca, y solo se corrigen líneas nuevas. Quesadilla no se cambia por
> sincronizada. «la de X no» pide una corrección si el carrito no se
> movió. Un doridogo o «de arrachera» después del Clásico lo reemplaza
> (en el prompt). Un corte de 8 s se reintenta 5 s antes del respaldo.
> «seis kilos y tres cuartos» son 6.75, y la pregunta del respaldo
> conserva la cantidad. «boneles» no termina en «No le entendí».
> Actualización anterior del mismo día: el menú cerrado que ya está en
> producción (PR #33, `0abd169`) se simplifica en un PR nuevo. El modelo
> devuelve el carrito completo. Cada llamada lleva el paso, el menú de
> esa tienda y el carrito; no lleva historial ni otras tiendas.
> `CATALOG_ENGINE=v1` vuelve al motor anterior. `CATALOG_ENGINE=legacy`
> lo apaga.
> Actualización anterior del mismo día: segunda evaluación (commit
> `0f7c1d6`). El monto se queda en su línea, los cientos en palabras se
> leen, y lo que sí está en el menú no se pierde. Replay de esas
> grabaciones: corpus 185/185, held-out 30/30 y 40 casos nuevos 40/40.
> Actualización anterior del mismo día: el lector quedó en
> `gpt-4.1-mini` (`OPENAI_ORDER_MODEL`; `gpt-5.5` se puede elegir y no
> manda temperature). El validador ya no acepta un tamaño, tipo o sabor
> que el cliente no dijo, y un cambio reemplaza la línea.
> Actualización anterior del mismo día: motor de pedido contra menú
> cerrado para George (tienda 5) y Carnicería La Central (tienda 6), en
> rama y PR en borrador. Sin `OPENAI_API_KEY` en el entorno del agente,
> el corpus de 185 pasa en simulado y con el lector de respaldo.
> Actualización anterior: 8 de octubre de 2026. Solo cambió cómo se ven los
> mensajes de WhatsApp: títulos, nombre de la tienda, productos, precios,
> la línea de $25 y las instrucciones van en *negrita*; cada producto o
> opción va en su propia línea, con una línea en blanco entre varios.
> El pedido, el parser y el cargo no cambian. Si el cliente copia una
> línea con palomita, el bot lee el producto y no el adorno. El texto
> completo de muestra está en `docs/mensajes-muestra.txt`. Sin merge y
> sin deploy. Escenarios en `scripts/check-product-ordering.ts`: 47
> abarrotes, 29 George, 28 La Central (104/104). El 103 anterior sigue
> adentro y pasa. En el modo viejo, el mismo archivo da 37/104.
> Actualización anterior: 8 de octubre de 2026. Pedido 102 (Abarrotes Agua Santa):
> una Coca y una Maruchan no se juntan en una sola línea. «Quítame…» borra
> solo la línea que coincide y no se vuelve producto. «Mal», «aparte» y
> «error» no se guardan como marca. El pedido de abarrotes pide cada
> producto aparte, con el ejemplo de Coca, Pinol y tortillas. Al listar
> («OK, pediste…») se dice cómo quitar, cambiar o agregar. «Reiniciar» o
> «cancelar» se ofrecen solo si dos correcciones seguidas no mueven la
> lista, y sí reinician el pedido. Maruchan sigue reconociéndose. El cargo
> sigue en $25. Sin merge y sin deploy. Escenarios en
> `scripts/check-product-ordering.ts`: 46 abarrotes, 29 George, 28 La Central
> (103/103). En el modo viejo, el mismo archivo da 36/103. La pasada anterior
> (89 escenarios) sigue adentro y pasa.
> Actualización anterior: 7 de octubre de 2026. Fase de productos, tercera pasada:
> el modelo puede ayudar a reconocer jerga, voz a texto y faltas, pero no
> agrega lo que el cliente no pidió. Si la lectura no es segura, pregunta
> «¿te refieres a X?». Antes del sí se puede quitar, sumar otra pieza, cambiar
> cantidad o tamaño, o cambiar un producto por otro; después se vuelve a
> listar. Un sí mezclado con un cambio no avanza. El cargo sigue en $25.
> Sin merge y sin deploy. Escenarios en `scripts/check-product-ordering.ts`:
> 34 abarrotes, 28 George, 27 La Central (89/89). La pasada anterior, en el
> mismo archivo, era 27 + 20 + 20 = 67/67.
> Actualización anterior: 7 de octubre de 2026. Fase de productos, segunda pasada:
> George y La Central se probaron como pedido hablado (kilo y medio, medio,
> gramos, $100 de chorizo, marinado o no, lo que no está en el menú). Un sí
> sucio (ok pero, ajá, emoji, pregunta) no pasa a la ubicación ni a la tienda.
> Las coordenadas que invente el modelo no cuentan como pin. Coquita, chesco,
> papel de baño, jabón zote, tortillinas y sabritas no se tiran. El cargo sigue
> en $25. Sin merge y sin deploy. Escenarios en
> `scripts/check-product-ordering.ts` (27 abarrotes, 20 George, 20 La Central:
> 67/67). La pasada anterior, en el mismo archivo, era 23 + 8 + 8.
> Actualización anterior: 6 de octubre de 2026. Carnicería La Central abre
> lunes a sábado de 8am a 5pm, cierra los jueves, y el domingo de 8am a 3pm.
> El domingo no cabe en la ventana única: va en `tiendas.horario_por_dia`
> (día 0, abre/cierra). El resto de las tiendas no trae esa columna llena y
> sigue igual. El SQL que hay que correr antes de desplegar este código es
> `supabase/migrations/20261006_tiendas_horario_por_dia.sql` (si el select
> pide la columna y no existe, fallan las lecturas de tiendas). Teléfono de
> La Central en ese SQL: 5213318527050. El cargo sigue en $25. Sin merge y
> sin deploy de este cambio.
> Actualización anterior: 5 de octubre de 2026. El cargo al cliente es **$25 de
> envío y servicio** (`servicio_mandalo` 0 + `servicio_repartidor` 25). El
> ticket de WhatsApp no lo parte y no usa el $35 anterior. Las notas viejas de
> este archivo que dicen $35 describen la regla de antes de hoy.
> Tercer filtro **Carnicerías**: el saludo ofrece Abarrotes, Restaurantes y
> Carnicerías. Elegir Carnicerías lista solo a Carnicería La Central
> (`usa_catalogo_fijo`, mismo confirmar / corregir / SÍ / GPS que George).
> Menú impreso de 19 productos, sin pollo. Incluye Pulpa de puerco ($115/kg)
> y Carne de puerco al pastor ($120/kg). El carbón se guarda como **Carbón
> fino** ($75/kg); firo, fino y carbón apuntan a ese nombre. La foto oficial
> está en `public/menus/carniceria-la-central.png`. El pie del arte dice $25;
> coincide con el cargo y no se editó la imagen.
> El SQL de la tienda está en `supabase/migrations/20261005_carniceria_la_central.sql`
> y el default del cargo en `supabase/migrations/20261005_cargo_cliente_25.sql`.
> Teléfono y horario de La Central quedaron en el párrafo del 6 de octubre.
> Actualización anterior del mismo día: Pedido #85 (George, menú fijo):
> «quiero una hamburguesa de res, unas papas gajo, una Pepsi y una manzanita»
> anota las cuatro líneas (Papas Gajo aunque el menú diga 315g o 1 pieza;
> lo mismo con salchi locos). Si el menú tiene dos tamaños, se pregunta solo
> el de la hamburguesa. «una Pepsi y una manzanita» son dos refrescos.
> «Y te faltaron unas papas gajo» en la lista corrige y vuelve a listar; no
> avisa al admin. Fuera de la captura, «faltaron» sigue siendo queja. Los
> $35 y el teléfono de admin no cambian. Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: Pedido #83 (George, menú fijo):
> «una hawaiana, una cubana, Salchi locos, 3 dogos clásicos y 3 refrescos:
> 1 Pepsi y 2 manzanitas» anota las seis líneas. Si el menú pide tamaño y no
> lo dijeron, se pregunta solo eso. «Sí, pero te faltaron…» en la lista
> corrige y vuelve a listar; no avisa al admin como queja. Una queja de
> verdad (no llegó, hablar con alguien) sigue escalando. Los $35 no cambian.
> Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: Pedido #81: «Sí, solamente te
> faltó…», «agrega», «añade» o «también quiero» no es el SÍ del GPS. Cualquier
> alta o cambio deja los productos sin confirmar y vuelve a mandar «OK,
> pediste… ¿Están bien?», también si ya se estaba pidiendo la ubicación. Dos
> papeles (Sanitas y Sam's) no se fusionan, y «Agregar» no se guarda como
> marca. El saludo, los $35, el horario, el repartidor y el «No» pelado no
> cambian. Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: una respuesta corta cierra el dato
> que se acaba de preguntar (blanca, morada, jalapeño, Nutrioli, FUD) aunque
> no repitan el producto. «Sí, nomás que…» corrige y vuelve a listar antes
> del GPS; «pásame la lista» reenvía los productos. Un 1/4 de jamón (o un
> aceite con cantidad) no se pierde al armar el mandado. El saludo, los $35,
> el horario y el repartidor no cambian. Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: después de aclarar marca o
> tamaño, y antes del GPS, el bot lista los productos («OK, pediste…
> ¿Están bien estos productos?»). Un SÍ sigue a la ubicación; un «No» o
> «no está correcto» en esa lista o en el primer resumen cancela el pedido.
> «un kilo de azúcar dos Tanks de horchata…» queda en líneas separadas, y
> «Si quieres valle» se anota como Verde Valle. El saludo, los $35, el
> horario y el repartidor no cambian. Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: antes del SÍ, «OK, pero te
> equivocaste…» corrige y vuelve a mostrar el resumen; no despacha. En
> abarrotes, caja o paquete de una marca conocida (Sanitas, Sam's) ya alcanza
> para cotizar, sin pedir rollos. «Son genéricas» cierra la marca. Una
> corrección no duplica líneas ni pega «Lentejas» como marca del frijol, ni
> deja el Fusi como refresco y como frutos rojos a la vez. En George, sumar o
> quitar en la confirmación actualiza el pedido. El saludo, los $35, el
> horario y el repartidor no cambian. Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: en tiendas que cotizan, «una caja
> de Sanitas, también un paquete de arroz higiénico de la marca Sam's, y un
> litro de Pinol» queda en tres líneas. «arroz higiénico» pegado no se guarda
> como arroz; arroz y papel por separado sí son dos.
> Actualización anterior: 4 de octubre de 2026. En la confirmación del cliente
> (pedido #73), «quiero unas galletas» ya no reenvía el mismo resumen: se
> queda el mismo pedido y el resumen trae lo que ya estaba más lo nuevo. En
> tiendas que cotizan, «1 l», «de un litro» y un «1» cuando la pregunta abierta
> es de litros cierran la leche (también si la unidad guardada era «l»). Un
> «1» no se vuelve litros si la pregunta es marca, tipo, piezas o ml. Código
> en rama, sin merge y sin deploy.
> Actualización anterior: 3 de octubre de 2026. En George, «una de mar y tierra»
> anota la hamburguesa y 1 pieza, sin inventar chica, y pregunta solo el
> tamaño. Si después suman Pepsi y dogo de arrachera, entran al pedido y no
> se reenvía la foto. Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: si el cliente ya iba en un abarrotes
> (ZAGU) y acepta restaurantes, se suelta esa tienda: con un solo restaurante
> se cambia solo y se le pasa el menú; con varios, se ofrece la lista y el
> menú sale al elegir o al nombrar el restaurante. Ya no se queda contestando
> que ZAGU no tiene menú. El menú no espera un "¿quieres que te lo pase?".
> Código en rama, sin merge y sin deploy.
> Actualización anterior del mismo día: en un solo mensaje de abarrotes
> ("dos mayonesas, un kilo de papas y 2 kilos de jitomate") cada cantidad se
> queda en su producto: la mayonesa pide marca y frasco, la papa queda en 1
> kilo y el jitomate en 2. En el menú fijo (George) "dos
> hamburguesas" ya no se cobra como una: el ticket de después de la ubicación
> muestra la cantidad y el precio de las dos, más el mismo cargo de $35 de envío y servicio ($25 para el repartidor y $10 para Mándalo). Agregar "dos
> dogos" no aplasta lo que ya estaba. En tiendas que cotizan (sin menú fijo,
> por ejemplo ZAGU) cualquier producto pide solo lo que falta: marca,
> presentación que cambia lo que se baja del anaquel, y cantidad. La verdura
> suelta (jitomate, cebolla) no inventa marca: kilos, y tipo solo si cambia
> el producto. "Del que sea" / "la que sea" / "cualquiera" / "la más barata"
> cierran ese hueco y no se vuelven a preguntar. Antes del primer SÍ el cliente
> ve la línea concreta; la tienda recibe la misma (marca, tamaño, cantidad).
> Abarrotes siguen sin precio en ese paso y el cargo al cliente es un solo $35 de envío y servicio ($25 para el repartidor y $10 para Mándalo). Víctor confirmó ese desglose en una prueba en vivo el 2026-10-03; reemplaza el servicio fijo de $20.
> George (tienda 5) y su foto de menú no entran en estas preguntas. Código en
> rama, sin merge y sin deploy.
> Actualización anterior: 2 de octubre de 2026. En tiendas que cotizan (sin menú
> fijo) una línea vaga ya no se cierra: el bot pregunta solo lo que falta
> (marca, tipo o presentación) con ejemplos, en un mensaje. "Del que sea",
> "la que sea", "cualquiera" y "la más barata" se anotan y no se vuelven a
> preguntar. George y el cargo de $35 de envío y servicio ($25 para el repartidor y $10 para Mándalo) siguen igual. La foto del menú de George que sale
> en WhatsApp es la nueva (trozos `public/menus/george.b64.NN`; el PNG suelto a
> veces no entra al despliegue). Si el cliente ya trae productos y agrega otro
> ("y también dos dogos"), el bot no vuelve a mandar la foto; "pásame el menú" /
> "qué venden" sí la mandan. El menú se manda al elegirlo o al pedirlo; ya no hay
> filtro de categoría. Cambiar de ZAGU a George suelta la tienda anterior. El
> recibo antes del SÍ trae el precio de cada producto de catálogo más el envío
> y servicio de $35 ($25 para el repartidor y $10 para Mándalo).
> Última actualización anterior: 12 de septiembre de 2026. **Bug grave corregido: la
> IA podía inventar un `business_id` que no existe, tumbando el pedido en
> silencio total** — confirmado con logs reales de Vercel (violación de
> foreign key al crear `pedido_tiendas`, sin ningún error visible para el
> cliente). Ver último bloque del 2026-09-12; incluye también un respaldo
> genérico en el webhook para que ningún error futuro deje al cliente sin
> respuesta. **Fix de alucinación de
> menú**: la IA inventaba productos/precios al responder "¿qué tienes?" en
> una tienda de catálogo (con los 56 productos reales enfrente). Ahora el
> contexto se escalona: categorías reales primero (`productos_tienda.categoria`,
> nueva columna, sin precios), productos reales de la categoría solo cuando
> el cliente la nombra. Ver último bloque del 2026-09-10, incluye el SQL de
> backfill para George. **El bot ya menciona horario completo (apertura,
> cierre, días cerrados) y muestra el menú de una tienda de catálogo aunque
> esté cerrada** — antes decía "no tiene horario de cierre registrado" / "no
> tengo su menú". Ver bloque anterior del 2026-09-10. **Dato manual corrupto
> en George**: `hora_apertura`/`hora_cierre`
> quedaron en formato 12h ("7:00pm"/"12:00am") en la BD — NO fue el código
> (no hay ninguna escritura a `tiendas` en todo `src/`), fue una edición
> manual. Pendiente que Víctor lo corrija a "19:00"/"00:00" (SQL abajo, el
> sistema ya tolera ambos formatos igual). **Cierre por día de la semana**
> (`tiendas.dias_cerrado`) — ver primer bloque del 2026-09-09. **Tiendas con
> catálogo de precios fijos** (`tiendas.usa_catalogo_fijo`) — ver bloque del
> 2026-09-07. **Pendiente que Víctor corra las dos migraciones y dé los
> datos de la tienda que cierra lunes antes de probar esa feature en vivo.**
> **Base de datos limpia**:
> Víctor borró las 15 tablas huérfanas confirmadas sin uso (5 `*_legacy_20260805`
> + 10 de un intento de arquitectura previo al de agosto) — quedan 13 tablas
> reales en Supabase, ver bloque del 2026-09-07 abajo. Código: trabajo directo
> sobre `main` (decisión de Víctor desde el 2026-08-24 en adelante: sin rama
> aparte ni Preview). **Timeout de repartidor (10 min sin #CONFIRMO) corregido** —
> nunca se armaba porque dependía de una ruta (`dispatch-worker`) sin ningún
> cron/webhook real que la disparara. **Producto de reemplazo en
> `ajuste_producto` ya no se guarda como texto crudo del cliente** — ahora se
> extrae con IA y se confirma antes de aplicarse. **Tercera "confirmación
> fantasma" corregida** (pedido #40: la IA dijo "tu pedido está confirmado"
> una noche entera sin que el pedido llegara nunca a `confirmacion_cliente`,
> por un hueco en el match de zona de cobertura) — ver bloque del 2026-09-06
> abajo. **Deduplicación de WhatsApp confirmada resuelta** (`NOTIFY pgrst,
> 'reload schema'` era la causa real). **Bug de items perdidos (causa raíz:
> alias "nombre" no reconocido) también resuelto** — ver bloque del
> 2026-09-02 abajo. Pendiente de una prueba en vivo de punta a punta antes de
> dar el flujo de captura por completamente sano.
> `fix/zod-items-schema-mismatch` mergeada a `main` el 2026-08-24 (validada en
> vivo antes de mergear) — `feature/mandalo-24-7-pedidos-programados` mergeada
> el mismo día, commit `2f54558` — `fix/confirmacion-pregunta-vs-si` mergeada
> el mismo día, commit `d9c8c2a` — `fix/refinamientos-post-produccion` mergeada
> el mismo día, commit `b566216`, sin Preview, validada en vivo por Víctor.
> `fix/cotizacion-tienda-y-pendientes` mergeada desde el 2026-08-20, commit
> `fa1de26`, también validada en vivo.

## 🚧 Bloque 2026-10-03 — faltante de tienda en español natural

Código en rama, **sin merge y sin deploy**.

Mientras cotiza, la tienda puede marcar un producto con el número de orden y el nombre, en cualquier combinación de mayúsculas, con o sin guion bajo: `no disponible`, `no_disponible`, `no hay`, `no está` / `no esta`. Ejemplos: `ORDEN #12 no disponible mayonesa`, `orden 12 no hay coca`, `ORDEN #12 No está la leche`. Sin número de orden (`no hay coca`, `No está la leche` solo, o una charla) no se cancela nada. Si el texto no coincide con una línea, la tienda recibe las líneas y un ejemplo; al cliente no se le escribe. Si coincide, el cliente sigue viendo el nombre de la tienda, el `nombreProducto` guardado entre comillas, y la opción de quitarlo o cambiarlo. Precio, SÍ del cliente, comandos del repartidor, menú de George y el cargo de $35 no cambian.

El saludo sigue la hora (buenos días, buenas tardes, buenas noches) y termina en las dos opciones. Ya no dice "Pícale al número o al nombre."

## 🚧 Bloque 2026-10-02 — UX de WhatsApp (filtros, $35 junto, menú de catálogo)

Código en rama, **sin merge y sin deploy**. Decisiones de Víctor aplicadas en copy y plantillas deterministas (`src/lib/customerUx.ts`):

- Al cliente el cargo era una sola línea de **$35 de envío y servicio** ($25 repartidor + $10 Mándalo), confirmado en vivo el 2026-10-03. **Quedó reemplazado el 5 de octubre de 2026:** el cliente pagaba **$25** (`MANDALO_SERVICE_FEE = 0`, `MANDALO_DELIVERY_FEE = 25`). Desde el 15 de octubre de 2026 el cargo vigente es **$35**. Ver el encabezado de este archivo.
- Después del saludo: filtro **Abarrotes** / **Restaurantes** / **Carnicerías**, luego la lista de ese nicho (abiertas y cerradas, para no romper `esperando_apertura_tienda`). Nichos nuevos se agregan en `CUSTOMER_STORE_NICHES` y con `tiendas.categoria` (alias o `nicho:<id>`). Una tienda con categoría que no mapea (hoy, por ejemplo, `taqueria`) **no sale en esos filtros** hasta que se agregue el nicho o se le cambie la categoría. Carnicerías lista a Carnicería La Central cuando su `categoria` es Carnicerías y `usa_catalogo_fijo` está activo.
- George (o cualquier tienda con `usa_catalogo_fijo` y productos) responde categorías y menú con precios reales desde la base, sin esperar a que la IA “vea” el catálogo al turno siguiente. Si la IA dice que el menú no está cargado y sí hay productos, ese texto se reemplaza.
- Los saltos de línea de WhatsApp ya no se aplastan en `normalizeWhatsAppText` / `sanitizeCustomerReply`.

**Pendiente de Víctor antes de darlo por cerrado en vivo:** confirmar que `tiendas.categoria` de ZAGU cae en abarrotes y la de George en restaurantes (o `nicho:abarrotes` / `nicho:restaurantes`). No hace falta migración nueva: la columna ya existe.

## ✅ Completo y confirmado en producción

- **Fase 1 — esquema aditivo** (2026-08-04): tablas definitivas (`tiendas`, `clientes`, `repartidores`, `productos_tienda`, `pedidos`, `pedido_tiendas`, `pedido_items`) creadas en paralelo al esquema legacy, con backfill de datos maestros. `supabase/migrations/20260804_fase1_esquema_definitivo.sql`.
- **Fase 2 — reescritura de código** (merge 2026-08-07): capa de datos y lógica de negocio reescritas sobre el esquema definitivo, outbox general vía `admin_notificaciones` con claim atómico (`FOR UPDATE SKIP LOCKED`).
- **Fase 3 — corte de tablas** (2026-08-07): tablas nuevas renombradas a sus nombres finales, legacy renombradas a `*_legacy_20260805` (no borradas).
- **Cobertura geográfica**: validación Haversine (centro 20.865831,-103.240017, radio 1.5km) antes de crear cualquier registro. Radio **provisional**, pendiente de calibrar con direcciones reales (ver CLAUDE.md Sección 14).
- **Entrega de mensajes (outbox)**: trigger `pg_net` en `admin_notificaciones` dispara `/api/internal/admin-outbox` en cada INSERT.
- **Fix de captura conversacional** (merge 2026-08-08, commit `5809027`): la IA responde con lenguaje natural mientras falta información; `items` se fusionan entre turnos; saludo inicial según hora del día. **Confirmado en vivo** durante las pruebas de este bloque (pedidos #7-#10) — ya no es un punto abierto.

## 🚧 Bloque de trabajo 2026-08-12 → 2026-08-20 (rama `fix/cotizacion-tienda-y-pendientes`, validado en vivo, pendiente de mergear)

Punchlist completo del brief, los 14 puntos de la sección 7 — código listo, compila y buildea limpio (`npx tsc --noEmit`, `eslint`, `next build`), **y probado en vivo de punta a punta contra un Preview Deployment con WhatsApp real** (pedidos de prueba #7 a #10; el #10 corrió el flujo completo sin fricción: tienda, productos, ubicación, cotización, precio, repartidor, entrega).

1. **Cotización a tienda nunca se disparaba (bug raíz)** — `validationEngine.validateBusiness` daba por válida la tienda con solo el nombre en texto libre, sin exigir el ID real resuelto contra `tiendas`. Cuando el nombre no calzaba (typo, acento, nombre parcial), el pedido llegaba a `confirmacion_cliente` sin fila en `pedido_tiendas` — sin teléfono al que mandar la cotización — y se quedaba varado para siempre al confirmar. Fix en dos capas: `validateBusiness` ahora exige `businessId != null`; red de seguridad en `handleEsperandoConfirmacionInicial` que regresa a `seleccion_productos` si la tienda no se encuentra al confirmar, en vez de dejar el pedido sin salida.
2. **Timeouts unificados de 10 min + recordatorio a los 5** — `orderTimeoutWorker.ts` cubre los tres casos (tienda sin cotizar, cliente sin confirmar precio final, repartidor sin aceptar) vía **pg_cron** cada minuto (no vía Database Webhook — nada cambia en la BD cuando "pasa el tiempo"). Reemplaza y borra el worker huérfano `courierTimeoutWorker.ts` (5 min, reintentaba con otro repartidor); la nueva regla cancela directo y avisa a cliente/tienda. **Necesita que Víctor corra `supabase/migrations/20260812_order_timeout_worker_cron.sql`** (reemplazar placeholders de URL y `CRON_SECRET`) — sin eso, el reloj no arranca.
3. **Precio final combinado al cliente** — ya estaba bien (`handleTiendaMessage`), solo verificado.
4. **Dispatch al repartidor con datos de tienda** — `getPedidoById` no traía `tiendas.direccion`; el mensaje al repartidor solo tenía la dirección de entrega, nunca la de recogida. Agregada.
5. **Notificaciones de estado al cliente** (recogido/en camino/entregado) — ya estaba bien (`handleRepartidorMessage`), solo verificado.
6. **Retención + reinicio de conversación** — `pedidoRepositoryV2.deletePedido`/`finalizePedidoRetention` (borra el pedido, cascada a `pedido_tiendas`/`pedido_items`/`pedido_eventos`, reinicia `clientes.metadata_json.chat_history`). Conectado en los tres puntos donde un pedido cierra: `cancelOpenPedido`, `#ENTREGADO`, `handleOrderTimeoutExpired` — siempre después de encolar cualquier mensaje final sobre ese pedido.
7. **Claim atómico de repartidor** — `handleCourierConfirm` ahora hace `UPDATE ... WHERE id = ? AND estado = 'dispatch_repartidor_pendiente'` condicional. Dos `#CONFIRMO` casi simultáneos: solo el primero gana, el segundo recibe "ya fue tomado".
8. **Validación de horario** — Mándalo (8am-8pm fijo, `businessHours.ts`) bloquea pedidos nuevos fuera de horario (no bloquea seguimiento de un pedido ya en curso). Tiendas (`hora_apertura`/`hora_cierre`) se filtran de la lista que ve la IA y de `resolveTiendaStrictByName` — si el cliente nombra una tienda cerrada, se le avisa explícito con el horario. Repartidores no tienen columna de horario en el esquema (ni la pedía CLAUDE.md); su disponibilidad ya se gobierna por `disponible`/`activo`.
9. **Bug de retención — `getOpenPedidoByCustomerPhone` no filtraba por estado** — ahora filtra explícitamente `estado not in (entregado, cancelado)`, además de que el punto 6 ya evita que existan esas filas.
10. **Folio corto visible por pedido** — `#<id>` agregado a todos los mensajes de seguimiento al cliente que no lo traían (antes solo aparecía en mensajes a tienda/repartidor).
11. **Admin en BD + escalamiento de quejas** — tabla `configuracion` (clave/valor) con fallback a `MANDALO_ADMIN_PHONE` si no está cargada (`configRepository.getAdminPhone`). Detector de queja (`isComplaintMessage`) con prioridad más alta que el hard-reset: escala directo al admin con el teléfono del cliente, sin tocar el flujo normal. **Migración `20260812_configuracion_admin_telefono.sql` es opcional** — el sistema sigue funcionando con la variable de entorno si Víctor no la corre.
12. **Worker de reporte semanal** — tabla `metricas_semanales` (contadores agregados, no guarda nada de un pedido individual) + RPCs `increment_metrica`/`read_and_reset_metricas`, incrementados en los mismos tres puntos de cierre del punto 6. `weeklyReportWorker.ts` vía pg_cron semanal (lunes 9am). **Cambio estructural nuevo (tabla nueva) — señalado explícitamente a Víctor, no asumido en silencio.** Necesita `supabase/migrations/20260812_metricas_semanales.sql`.
13. **Prompt reescrito con personalidad de sección 2** — `mandaloPrompt.ts`: framing de "encargado de confianza de tienda de pueblo", reglas de estilo (frases cortas, cero muletillas de IA, resúmenes como recibo), bloque nuevo de conocimiento de mercado mexicano (sinónimos regionales, marcas, unidades). El contrato JSON funcional (BLOQUE 3-7) no se tocó.
14. **Separación de pedidos de dos tiendas** — regla a nivel de prompt (no de backend): si el cliente pide de 2 tiendas en un mensaje, la IA arma `order_state` solo con la primera y le dice al cliente que serán dos pedidos consecutivos. No hay mecanismo de "pedido en cola" — el cliente vuelve a escribir para el segundo cuando el primero se entregue (ya funciona solo, por el reinicio de conversación del punto 6). Decisión de alcance: el esquema (`pedido_tiendas`) sigue soportando solo una tienda por pedido; no se construyó tracking real de multi-tienda porque el brief ya no lo pide.

**`CLAUDE.md` actualizado en este bloque** (confirmado con Víctor, 2026-08-12): Sección 8 ahora documenta los timeouts unificados de 10 min y la cancelación directa de repartidor (ya no reasignación en cadena); Sección 4 documenta `clientes.metadata_json`.

**Nota sobre `handleCourierReassignmentQueued`/`handleCourierReassignmentFailed`** (`stateTransitionService.ts`): quedaron sin llamador tras retirar el worker viejo. No se borraron — son la base ya construida para el futuro comando explícito de "cambio de repartidor" (CLAUDE.md Sección 14, nombre pendiente; caso real: repartidor que ya aceptó y no puede completar a medio pedido). Si ese comando nunca se construye, vale la pena revisar si siguen valiendo la pena o se retiran en una limpieza futura.

## ✅ Reversión de configuración temporal de Preview (cerrado 2026-08-20/21)

Todo lo usado para probar en vivo contra Preview quedó revertido y confirmado por Víctor: trigger `trg_admin_notificaciones_dispatch_fn` de vuelta a producción, `ADMIN_OUTBOX_DRY_RUN` de vuelta a `true` en Preview, webhook de Whapi.cloud de vuelta a la URL de producción. Nota operativa aprendida en el camino (relevante para cualquier cambio futuro de variables "Sensitive" en Vercel): no se pueden releer una vez guardadas — ni por dashboard ni por `vercel env pull` (que puede quedarse con un valor viejo sin avisar). La única forma confiable de verificar o corregir una es rotarla a un valor nuevo conocido y redesplegar. También: una variable sin scope de rama específico se comparte entre Production y Preview como una sola entrada — borrarla "solo de Preview" puede borrarla de ambos si nunca se había separado antes.

Durante el primer intento de prueba real en producción (post-merge) aparecieron dos problemas de configuración *en producción*, distintos de los de Preview, también ya resueltos: `MANDALO_WEBHOOK_SECRET` y `CRON_SECRET` de producción rotados a valores nuevos (el deployment de producción llevaba 12 días sin redeploy, así que corría con secretos desactualizados frente a lo último editado en Vercel) y `ADMIN_OUTBOX_DRY_RUN` de producción, que había quedado en `true` por accidente al restaurarla tras el incidente de la variable compartida — se confirmó y corrigió a `false` (producción sí debe enviar mensajes reales, a diferencia de Preview).

## ⚪ Migraciones opcionales aún sin correr

- Opcional: correr `supabase/migrations/20260812_configuracion_admin_telefono.sql` (permite cambiar el número de admin sin redeploy).

## ✅ Bloque de trabajo 2026-08-22 → 2026-08-24 (`fix/refinamientos-post-produccion`, mergeado a `main` commit `b566216`, validado en vivo)

Cuatro ajustes reportados por Víctor tras la validación en vivo en producción — con esto, Mándalo queda al 100% del plan original:

1. **Reconocimiento de producto sin nombre exacto** — `mandaloPrompt.ts` BLOQUE 4: nueva regla explícita para que la IA nunca invente un nombre comercial cuando el cliente da una descripción en vez de un nombre ("un té con tapa morada, no sé cómo se llama"). La IA debe usar la descripción tal cual como `nombre_producto`, confirmarla con el cliente, y mandarla así a la tienda — la tienda identifica el producto real, no la IA. `validationEngine.ts` ya aceptaba esto sin cambios (un producto genérico con descripción en `notas`/`presentacion` ya pasaba la validación); el problema era puramente de comportamiento del prompt.
2. **Dirección escrita sin GPS obligatorio** — se detectó que la validación de texto ya aceptaba una dirección sin GPS si tenía suficiente detalle (calle+número+referencia), **sin que el chequeo Haversine de Regla de oro #1 se ejecutara nunca** para ese camino (`isWithinCoverageArea` solo se llama si el cliente comparte GPS ese turno). Ampliar la aceptación de texto sin resolver esto habría ensanchado ese hueco. Solución acordada con Víctor (opción C de tres presentadas): tabla nueva `zonas_cobertura` (lista blanca de calles/colonias confirmadas dentro del radio de 1.5km, `supabase/migrations/20260823_zonas_cobertura.sql`, sembrada con 11 entradas iniciales). Se inyecta al prompt igual que `NEGOCIOS DISPONIBLES`; la IA normaliza la dirección escrita del cliente contra esa lista y regresa el nombre exacto de la zona reconocida en `order_state.address_zone`. El backend (`validationEngine.validateAddress`) verifica ese valor con match exacto normalizado contra la tabla real — mismo patrón que `resolveTiendaStrictByName` con el nombre de tienda: la IA sugiere, la base de datos real decide. Una dirección de texto ahora es válida solo si la zona coincide con la lista **y** trae un número o una referencia — ya no basta con "sonar como una dirección completa". GPS sigue funcionando exactamente igual que antes (Haversine, sin tocar).
3. **Cancelación en lenguaje natural** — `messages.isCancelIntent` nueva, cubre frases como "cancelar", "ya no lo quiero", "anular pedido" (antes solo la frase exacta "pedido nuevo"/"reiniciar" disparaba algo). Al ampliar esto, se detectó que el hard-reset ya existente cancelaba un pedido en **cualquier** estado, incluyendo con repartidor ya en camino físico — contradice CLAUDE.md Sección 5 ("cancelación gratuita solo antes de que la tienda confirme el precio"). Se corrigió para ambas frases (la nueva y la vieja): antes de `confirmado_tiendas` cancela y borra normal; de `confirmado_tiendas` en adelante, ya no se autocancela — se escala al admin (mismo mecanismo que `isComplaintMessage`) y se le dice al cliente que el equipo lo va a contactar.
4. **Silencio tras elegir tienda** ("¡Entendido! Dame un momento" y luego nada) — causa raíz confirmada en código: `max_tokens: 600` en la llamada a OpenAI se quedaba corto justo cuando el JSON de respuesta crece de golpe (debe repetir tienda completa + todos los items). Cuando la IA se quedaba sin espacio, a veces omitía la clave `customer_reply` por completo (JSON válido pero incompleto), y el default del schema Zod rellenaba con un texto de relleno sin ninguna pregunta real, dejando al cliente sin nada que responder. Fix: `max_tokens` subido a 900, y `getLLMResponse` ahora trata una `customer_reply` faltante como cadena vacía (no como el relleno del schema) para que cada llamador use su propio mensaje de respaldo real — el flujo de captura ya caía a `captureEngine.customerMessage`; el modo conversación no tenía respaldo propio, se le agregó uno.

**Cómo agregar zonas de cobertura nuevas** (para que Víctor lo haga solo, sin ayuda): un `insert` directo en el SQL Editor de Supabase, sin ningún deploy de código —
```sql
insert into public.zonas_cobertura (nombre) values ('Calle Nueva');
```
El bot la lee fresca de la tabla en cada turno. Para desactivar una zona sin borrarla: `update public.zonas_cobertura set activa = false where nombre = 'Calle X';`.

Confirmado en vivo por Víctor (2026-08-24): un pedido con dirección escrita a mano, sin GPS, corrió completo hasta la entrega. En esa misma prueba salieron dos ajustes más, ya resueltos en el mismo bloque:

5. **Link de mapa a 0,0 cuando no había GPS real** — bug real en `geo.ts:resolveMapsLink`, no solo un caso sin cubrir: `Number(null)` da `0` en JavaScript, y `0` sí es finito, así que un pedido con `latitud`/`longitud` en `null` (dirección de texto, sin coordenadas) pasaba el chequeo `Number.isFinite` de todas formas y generaba un link de Google Maps a `0,0` — un punto en el océano. Se corrigió comprobando `typeof === "number"` antes de `Number.isFinite`, y de paso se quitó el fallback que antes generaba un link "de búsqueda" geocodificado a partir del texto de la dirección (impreciso) — pedido explícito de Víctor: sin GPS real, el repartidor recibe solo la dirección de texto, sin ningún link de mapa.
6. **GPS ofrecido activamente como opción más fácil** — antes el bot pedía "una dirección más completa (o comparte tu ubicación GPS)" como algo secundario. Se invirtió el orden en el prompt (`mandaloPrompt.ts` BLOQUE 5) y en el mensaje estructurado de respaldo (`captureEngine.buildCustomerMessage`): ahora ofrece GPS primero como la opción más fácil, pero deja explícito que la dirección escrita también es válida — sin insistir en GPS si el cliente ya está escribiendo.

Este bloque se mergeó directo a `main` el 2026-08-24 (commit `b566216`) **sin pasar por Preview** — decisión de Víctor de ir por el plan más simple. Confirmado en vivo en producción: el bot ofrece GPS primero (punto 6), el link de mapa sale con coordenadas reales en vez de 0,0 (punto 5), y el timeout de 10 minutos canceló correctamente un pedido cuando la tienda no respondió.

## ✅ Bloque de trabajo 2026-08-24 (`fix/confirmacion-pregunta-vs-si`, mergeado a `main` commit `d9c8c2a`)

Bug nuevo encontrado por Víctor en esa misma ronda de pruebas en producción:

7. **Una pregunta en el paso de confirmación se trataba como un "SÍ"** — en el punto donde el bot pide confirmar el pedido con *SÍ*, Víctor respondió "antes de confirmar, hasta dónde tienes servicio" (una pregunta, no una confirmación) y el bot avanzó el pedido de todas formas. Causa raíz: `messages.isYesConfirmation` usaba un regex que solo busca si alguna de estas palabras aparece **en cualquier parte** del mensaje (`si|sí|ok|va|confirmo|confirmar|dale|de acuerdo|visto bueno`) — el mensaje de Víctor contiene literalmente la palabra "confirmar", así que el regex lo marcaba como un sí aunque fuera evidentemente una pregunta. Se corrigió agregando un chequeo previo: si el mensaje trae "?"/"¿" o una palabra interrogativa acentuada (qué, cómo, cuándo, dónde, cuál, cuánto, quién — se revisa el texto ORIGINAL sin quitar acentos, porque el acento es justo lo que distingue la forma interrogativa de la palabra común en español, p. ej. "cómo" vs "como"), nunca cuenta como confirmación, sin importar qué otras palabras traiga. De paso se encontró y corrigió el mismo defecto duplicado en `isRedundantConfirmationMessage` (mandaloFlow.ts), que tenía su propio `includes("confirmar")` aparte — ahora delega en `isYesConfirmation` en vez de repetir la lógica. El mensaje de respaldo (repetir el resumen y pedir SÍ de nuevo) no se tocó — ya cumplía con "pedir aclaración sin avanzar el pedido"; no se intentó que el bot conteste la pregunta en sí, porque este paso puntual del flujo no pasa por la IA (es una decisión de diseño existente, no algo a resolver aquí).

## ✅ Bloque de trabajo 2026-08-24 (rama `feature/mandalo-24-7-pedidos-programados`, mergeada a `main` commit `2f54558`)

Feature nueva pedida por Víctor tras validar los bloques anteriores: Mándalo pasa a operar 24/7. Diseñada con `EnterPlanMode` (plan revisado y aprobado con Víctor antes de escribir código, incluyendo 3 preguntas de negocio confirmadas explícitamente — ver detalle abajo).

1. **Se quita el horario fijo de Mándalo (8am-8pm)** — el bot ya no rechaza pedidos nuevos fuera de un rango de horas general. `isMandaloOpenNow`/`formatMandaloHours`/`MANDALO_OPEN_HOUR`/`MANDALO_CLOSE_HOUR` retirados de `businessHours.ts` (código muerto, sin otros llamadores). El horario por tienda (`hora_apertura`/`hora_cierre`, `checkTiendaSchedule`) no cambia — sigue validándose normal.
2. **Pedido programado si la tienda elegida está cerrada** — antes, si el cliente nombraba una tienda cerrada, el bot rechazaba el pedido de plano. Ahora el pedido se arma igual (items, dirección) y se programa: en cuanto la tienda abre, la cotización se dispara sola, sin que el cliente tenga que volver a escribir. Tres decisiones de negocio confirmadas explícitamente con Víctor antes de programar:
   - **Tiempo máximo de espera: 48 horas.** Si la tienda no abre en ese plazo, se cancela sola, se notifica al cliente y se avisa al admin.
   - **Aviso al cliente: antes de confirmar**, no después — el resumen que pide "responde SÍ" ya dice que la tienda está cerrada y a qué hora se enviará.
   - **Aviso a la tienda: solo hasta que abre** — no hay mensaje adelantado, la tienda se entera exactamente igual que en un pedido normal.

**Cómo quedó construido:**
- **Nuevo estado `esperando_apertura_tienda`** en la máquina de estados (`orderStateMachine.ts` + migración `ALTER TYPE` standalone, `20260824_esperando_apertura_tienda_estado.sql` — Postgres no deja usar un valor de enum recién agregado en la misma transacción en que se agrega, así que esta migración va sola y **antes** de cualquier otra). Alcanzable desde `confirmacion_cliente` (en vez de `pendiente_tiendas` directo, cuando la tienda está cerrada al confirmar); transiciona a `pendiente_tiendas` cuando la tienda abre, exactamente como un pedido normal a partir de ahí. Sigue dentro de la ventana de cancelación gratuita (CLAUDE.md Sección 5) — no se agregó a `PAST_FREE_CANCEL_WINDOW`, la tienda todavía no vio el pedido.
- **`resolveTiendaRow`/`TiendaResolution`** (`mandaloFlow.ts`): la variante `"closed"` ahora también trae `id`/`telefono` (antes solo nombre y horario) — hacen falta para seguir armando el pedido contra esa tienda. El call site que antes rechazaba de plano ahora completa `business_id/name/phone` igual que una tienda abierta; el aviso de "está cerrada" se mueve al resumen de confirmación.
- **`handleEsperandoConfirmacionInicial`** reescrito: el `getPedidoById` (antes solo se pedía tras el SÍ) se mueve a antes de checar `isYesConfirmation`, para poder avisar en el resumen si la tienda está cerrada, y decidir tras el SÍ si se despacha ya o se programa.
- **`storeDispatch.ts`** (nuevo): la lógica de "mandar cotización a la tienda" se extrajo de `mandaloFlow.ts` a un módulo compartido (`dispatchCotizacionToStore`) para poder llamarla también desde el worker nuevo. De paso se corrigió el orden de las operaciones a un claim atómico (`UPDATE ... WHERE estado = ...` condicional antes de encolar el mensaje, mismo patrón que `stateTransitionService.handleCourierConfirm`) — el worker recorre varios pedidos con awaits entre cada uno, así que había una ventana real para que una cancelación del cliente se cruzara a la mitad; el flujo en vivo (una sola request) no tenía ese riesgo pero queda protegido igual.
- **`scheduledDispatchWorker.ts`** (nuevo) + ruta `/api/internal/scheduled-dispatch-worker` + migración de cron `20260824_scheduled_dispatch_worker_cron.sql` (mismo patrón que `order-timeout-worker`: pg_cron cada minuto, no Database Webhook, porque nada cambia en la BD en el instante exacto en que una tienda abre). Revisa cada pedido en `esperando_apertura_tienda`: si la tienda ya está dentro de su horario, despacha; si pasaron 48h sin que abriera, cancela (reusa `stateTransitionService.handleOrderTimeoutExpired` con un `reasonCode` nuevo, `"store_never_opened"`).
- **`getPedidoById`** (`pedidoRepositoryV2.ts`) ahora trae `hora_apertura`/`hora_cierre` de la tienda — cambio de una línea en el sub-select, sin restructurar nada.
- **Caso límite documentado, no completamente resuelto:** si `dispatchCotizacionToStore` falla porque la tienda no tiene teléfono registrado (mismo caso raro que ya existía en el flujo en vivo), el worker no puede pedirle al cliente que reintente como hace la rama en vivo (no hay turno de conversación) — deja el pedido en espera y alerta al admin una sola vez (flag `store_phone_missing_alerted_at` en `metadata_json`, para no re-alertar en cada tick).

**CLAUDE.md actualizado**: Sección 5 (regla de oro nueva: horario 24/7), Sección 7 (estado `esperando_apertura_tienda` en la máquina de estados), Sección 8 (fila de "tienda fuera de horario" actualizada, fila nueva del límite de 48h).

**Pendiente antes de desplegar (sigue abierto tras el merge):**
- Correr `supabase/migrations/20260824_esperando_apertura_tienda_estado.sql` **primero, sola, confirmada** — antes de desplegar cualquier código de esta rama.
- Correr `supabase/migrations/20260824_scheduled_dispatch_worker_cron.sql` (reemplazar placeholders de URL y `CRON_SECRET`) — sin esto, los pedidos programados nunca se disparan solos.
- **Prueba en vivo del 2026-08-24 encontró una regresión seria** (ver bloque de abajo, `fix/zod-items-schema-mismatch`) en el flujo de captura general — no específica de esta feature, pero bloqueó la prueba antes de llegar a ejercitar `esperando_apertura_tienda` de punta a punta. Falta repetir la prueba completa (tienda cerrada → aviso antes del SÍ → `esperando_apertura_tienda` → disparo real al abrir) una vez que `fix/zod-items-schema-mismatch` esté validado en vivo.

## ✅ Bloque de trabajo 2026-08-24 (rama `fix/zod-items-schema-mismatch`, mergeada a `main`)

Víctor reportó una "regresión seria" probando la feature 24/7 en vivo: dos problemas graves en la misma conversación de prueba. Instrucción explícita: arreglar ambos antes de seguir probando pedidos programados.

1. **Bucle infinito pidiendo "el negocio" sin parar (causa raíz confirmada por logs de producción)** — `src/lib/llmResponseSchema.ts` exigía `order_state.items[].name` como string obligatorio, sin `.passthrough()` en el objeto de cada item. El prompt real (`mandaloPrompt.ts`) y el consumidor real (`captureEngine.extractCandidateItems`) usan `nombre_producto`/`marca`/`presentacion`/`cantidad`/`unidad`/`notas` — `name`/`qty`/`details` eran alias legacy que ya nadie manda. Cada turno en que la IA repetía la lista de productos con `nombre_producto` (lo que se le pide hacer, y es obligatorio repetir cada turno una vez que hay items — BLOQUE 4 del prompt), `mandaloAgentResponseSchema.safeParse` fallaba, y el fallback de `getLLMResponse` borraba **todo** el `order_state` (tienda, dirección, items) a `{stage: "collecting", items: []}`. Confirmado con `vercel logs` de producción: 40 fallos de Zod (`invalid_type` en `items[].name`, "received undefined") en los ~11 minutos de la prueba, arrancando exactamente en el turno donde empezó el bucle reportado ("si de referencia es una casa cafe..."). Fix: ningún campo de item es obligatorio ahora, se reconocen los nombres reales de campo, y el objeto tiene `.passthrough()` igual que `order_state` — `extractCandidateItems` ya descartaba de forma segura cualquier item sin nombre usable, así que relajar Zod aquí no abre la puerta a items vacíos. Este bug es anterior a la feature 24/7 (no lo introdujo ese bloque) — llevaba latente, pero necesitaba una conversación larga con items ya capturados para manifestarse así de mal.
2. **"Abarrotes Agua Santa" no aparece en la lista de tiendas que ofrece el bot — confirmado por Víctor: no era un bug.** Verificado con `select ... from tiendas where nombre ilike '%agua santa%'`: la tienda cierra a las 7:00pm y la prueba fue entre 9:59-10:08pm hora Ixtlahuacán — de verdad estaba cerrada. Comportamiento existente e intencional (tiendas cerradas no se ofrecen proactivamente).

## ✅ Bloque de trabajo 2026-08-24 (commit `eeb08d0`, directo sobre `main` — sin rama aparte ni Preview, decisión explícita de Víctor desde este punto en adelante)

Al repetir la prueba después del fix de arriba, Víctor encontró un problema real y separado, más allá del falso positivo del punto 2: nombrar una tienda **cerrada** de forma explícita ("abarrotes agua santa") hacía que el bot respondiera "solo tengo registrada Tacos el grillo" — como si Agua Santa no existiera, en vez de reconocerla y ofrecer programar el pedido (justo el comportamiento que la feature 24/7 debía dar).

3. **Tienda cerrada nombrada explícitamente era invisible para la IA (causa raíz).** `getLLMResponse` (`mandaloFlow.ts`) excluía las tiendas fuera de horario **por completo** de la consulta que arma el contexto de la IA — ni en la lista legible (`NEGOCIOS DISPONIBLES`) ni en el JSON crudo. La resolución por nombre contra la tabla real (`resolveTiendaStrictByName`, rama `"closed"`) y el flujo de pedido programado (`esperando_apertura_tienda`) ya estaban bien construidos desde la feature 24/7 — nunca se disparaban porque dependen de que la IA primero mencione `business_name` en su `order_state`, y la IA no podía hacerlo: Agua Santa cerrada no estaba en ningún dato al que tuviera acceso ese turno, así que ni siquiera sabía que existía. Fix: las tiendas cerradas ya no se filtran fuera — se separan en una lista nueva, `NEGOCIOS CERRADOS AHORA` (con su hora de apertura), que la IA puede reconocer si el cliente la nombra mas no ofrece por iniciativa propia. Regla nueva en el prompt (BLOQUE 4, `mandaloPrompt.ts`): si el cliente nombra una tienda de esa lista, reconocerla, avisar que está cerrada y a qué hora abre, y seguir armando el pedido normal ahí — el resto del flujo (aviso pre-SÍ, `esperando_apertura_tienda`, disparo automático al abrir) ya estaba construido y no se tocó.
4. **Confirmación a la tienda al recibir su precio** — `handleTiendaMessage` notificaba al cliente el total pero nunca le contestaba nada a la tienda que mandó `#PRECIO` (a diferencia del flujo de repartidor, que sí manda un ack). El dueño se quedaba sin saber si su mensaje se procesó. Se agregó un mensaje corto de confirmación ("Recibido, gracias — ya le avisé al cliente el total del pedido #...") justo después de notificar al cliente.

**Pendiente:** repetir la prueba en vivo completa de la feature 24/7 con una tienda cerrada nombrada explícitamente — confirmar que ahora sí reconoce el nombre, avisa el horario, y programa el pedido en `esperando_apertura_tienda` en vez de rechazarlo. Sigue pendiente también correr las dos migraciones de esa feature (`20260824_esperando_apertura_tienda_estado.sql` y `20260824_scheduled_dispatch_worker_cron.sql`) antes de que cualquiera de estos flujos pueda dispararse en producción real.

## ✅ Bloque de trabajo 2026-08-24 (commit `6db4f8a`, directo sobre `main`, sin rama aparte ni Preview)

Cinco ajustes pedidos por Víctor tras la ronda de pruebas anterior:

1. **Lista de tiendas por categoría al preguntar genérico** ("qué tiendas tienes") — antes la IA solo veía las tiendas abiertas (`NEGOCIOS DISPONIBLES AHORA`) y podía llegar a decir "no hay tiendas disponibles" si todas estaban cerradas en ese momento, aunque `NEGOCIOS CERRADOS AHORA` (agregado en el bloque anterior) sí tuviera algo. `tiendasCerradas_text` ahora también trae la categoría de cada tienda (antes solo el nombre y el horario), y el prompt (BLOQUE 4, `mandaloPrompt.ts`) tiene una regla nueva: ante una pregunta genérica de tiendas, si hay más de una categoría entre ambas listas, primero pregunta cuál busca (usando las categorías reales que ve, nunca inventadas); luego muestra TODOS los negocios de esa categoría — abiertos primero, cerrados marcados con horario y la opción de programar. Si solo hay una categoría, no pregunta, muestra la lista directo.
2. **Comando `#NO_DISPONIBLE` de tienda + lógica real de `ajuste_producto`** — el estado existía en la máquina de estados desde el esquema original (CLAUDE.md Sección 6 paso 5) pero nunca tuvo lógica detrás; el comando ya estaba mencionado en el prompt (BLOQUE 1: "...responde #NO_DISPONIBLE") pero tampoco estaba implementado. Ahora: la tienda escribe `ORDEN #<id> NO_DISPONIBLE <producto>` mientras cotiza (antes de `#PRECIO`); `ordenes.extraerNoDisponible` parsea el comando, `pedidoRepositoryV2.findPedidoItemByText` resuelve el producto por coincidencia difusa (exacta, luego parcial) contra los items reales del pedido — mismo patrón "exacto, luego ILIKE" que `resolveTiendaStrictByName`. El item se marca `disponible=false` (columna que ya existía en el esquema desde Fase 1, sin usarse hasta ahora), el pedido pasa a `ajuste_producto` (con el mismo mecanismo unificado de timeout de 10 min/recordatorio a los 5 que los otros tres puntos de espera — nuevo `OrderTimeoutKind` `"product_adjustment"`, nueva entrada en `orderTimeoutWorker.ts`), y el cliente recibe aviso para decidir. `messages.isDropProductIntent` distingue "sin él/quítalo" (continuar sin el producto — si era el único, se cancela el pedido completo) de cualquier otro texto (se toma como el producto de reemplazo). En ambos casos se reusa `dispatchCotizacionToStore` para volver a `pendiente_tiendas` y pedirle a la tienda que vuelva a cotizar con el pedido actualizado. `pedido_tiendas.estado_tienda` (ya era un enum con el valor `ajuste_producto` desde Fase 1) ahora también se actualiza correctamente en las transiciones de ida y vuelta. No hizo falta ninguna migración nueva — todo el esquema (columna `disponible`, enum `pedido_tienda_estado`) ya estaba listo desde Fase 1, solo faltaba el código.
3. **Formato más profesional en mensajes de totales/ubicación** — mensaje de precio al cliente reordenado como recibo con el total en negritas; mensaje de dispatch al repartidor reestructurado (folio, tienda, recoger/entregar en líneas separadas, "Cobrar" resaltado); nuevo helper `ordenes.formatMoney` (enteros sin decimales, `$150`; con centavos, `$150.50`) reemplaza la interpolación directa de `$${valor}` en ambos mensajes, evitando artefactos de punto flotante. Se corrigió también un bug real de duplicación: `buildAddressTextFromCoords` metía el link crudo de Google Maps dentro del texto de dirección, que luego se repetía una segunda vez en la línea "🗺️ Mapa" del mensaje al repartidor — ahora la dirección por GPS solo dice "Ubicación compartida por GPS 📍" y el link vive una sola vez, en la línea de mapa (que ya se calcula aparte, directo de lat/lng). `buildResumenPedido` (recordatorio de confirmación) ahora también incluye la lista de productos — antes solo mostraba tienda y dirección, sin decir qué se estaba confirmando.
4. **Explicación de cómo escribir la dirección a mano** — la primera vez que se pide dirección en la conversación, el prompt (BLOQUE 5) ahora incluye el formato esperado si el cliente prefiere no usar GPS: calle y número, colonia o una referencia clara, con ejemplo. Mismo ajuste en el mensaje de respaldo estático de `captureEngine.buildCustomerMessage` (el que se usa si la respuesta de la IA viene vacía ese turno), para que la guía no dependa de que la IA la genere bien cada vez.
5. **Tono general: específico y amable** — regla nueva en BLOQUE 1 del prompt: contestar siempre con datos reales del contexto (nombres, horarios, productos) en vez de frases vagas tipo "tenemos varias opciones" sin decir cuáles.

**Validado en vivo (2026-08-25):** en una primera prueba, al pedir "algo de la tienda" (categoría abarrotes) el bot mostró Agua Santa Y Tacos el Grillo mezclados en la lista de cerradas, en vez de filtrar solo abarrotes — el filtrado por categoría es 100% responsabilidad de la IA (el backend no filtra nada, solo anota la categoría junto a cada nombre). Valores reales confirmados: `categoria` = "Abarrotes" (Agua Santa) / "taqueria" (Tacos el Grillo) — lo bastante distintos como para que no hiciera falta ningún mapeo de sinónimos. Repetido en el pedido real #22: mostró solo Agua Santa al pedir "de una tienda", sin mezclar — la regla genérica que ya traía este bloque (sin cambios de código adicionales) resultó suficiente; el primer intento mezclado parece haber sido variabilidad puntual del modelo, no un hueco de diseño. Sin acción pendiente por ahora — si vuelve a mezclar categorías de forma repetible, retomar la idea del mapeo explícito de sinónimos.

## ✅ Bloque de trabajo 2026-08-25 (commit `10d2711`, directo sobre `main`)

Bug de zona horaria encontrado por Víctor en la misma prueba en vivo: un pedido confirmado a las 8:05am mostró "llegará aproximadamente a las 2:25 p.m." — desfase de casi 6 horas (exactamente UTC-6, la diferencia con `America/Mexico_City`). Causa: `formatEstimatedArrival` (`mandaloFlow.ts`) usaba `toLocaleTimeString` sin `timeZone` explícito, así que tomaba la zona del servidor (Vercel corre en UTC) — mismo tipo de bug ya corregido antes en el cron del reporte semanal. La función vecina `buildSaludoInicial`, un renglón abajo en el mismo archivo, ya lo hacía bien (si sirve de referencia para futuras funciones de fecha/hora en este archivo). Fix: agregar `timeZone: "America/Mexico_City"` a las opciones de formato. Revisado el resto del código (`grep` de `toLocaleTimeString`/`toLocaleDateString`/`hour12`) — no se encontró ningún otro punto con el mismo problema.

## ✅ Bloque de trabajo 2026-08-25 (commit `7355ca2`, directo sobre `main`)

Cuatro ajustes más, encontrados por Víctor en la misma ronda de pruebas en vivo:

1. **Regresión: el link de mapa desapareció por completo** — al arreglar el bug de link duplicado (bloque `6db4f8a`), `buildAddressTextFromCoords` se quedó sin ningún link en vez de dejar solo uno; el resumen de confirmación y el recibo inicial dejaron de mostrarlo del todo cuando el cliente compartía GPS. Fix: el link se calcula aparte de `addressText` (vía `resolveMapsLink`, directo de lat/lng) en los dos lugares que arman el texto de dirección al cliente (`mandaloFlow.buildResumenPedido` y `captureEngine.formatAddress`) — aparece una sola vez, ya no duplicado ni ausente.
2. **Normalización de productos** — regla nueva en el prompt (BLOQUE 4): un producto real (no una descripción sin nombre) se entiende igual sin importar el orden de las palabras o errores menores ("tomate kilo" = "kilo de tomate"), separando bien `nombre_producto`/`cantidad`/`unidad` y con el nombre limpio y capitalizado antes de mandarlo a la tienda.
3. **Mensajes menos saturados** — regla más estricta en BLOQUE 1 (máximo 3-4 emojis por mensaje, nunca repetir la misma idea dos veces). Limpieza de las plantillas propias: el mensaje de dispatch a repartidor tenía 6 emojis distintos, uno por línea — bajó a 1; se quitaron los `✅` duplicados en el resumen de confirmación y en el mensaje de total de la tienda.
4. **Mensaje de lista de tiendas por categoría, reescrito con formato fijo** — la regla anterior dejaba la redacción libre a la IA, y en la práctica salía redundante (nombre de tienda y categoría repetidos varias veces en el mismo mensaje). Ahora el prompt exige un formato corto y fijo: "Tengo estas tiendas disponibles: - Nombre1 - Nombre2 (cerrada, abre a las HH:MM). ¿De cuál quieres pedir?" — sin repetir el nombre ni la categoría después de la lista.

**Pendiente:** probar en vivo los cuatro puntos — especialmente confirmar que el link de mapa vuelve a aparecer (una sola vez) en un pedido con GPS real.

## ✅ Bloque de trabajo 2026-08-25 (commit `d81a31a`, directo sobre `main`) — auditoría de huecos de notificación

Víctor pidió una auditoría completa de solo análisis (sin tocar código) buscando casos donde una acción de un lado del sistema (cliente cancela, timeout, etc.) debería notificar a otro lado (tienda, repartidor, admin) y no lo hace. Reporte completo entregado y discutido antes de tocar nada — resumen de severidad:

- 🔴 Crítico: `cancelOpenPedido` nunca avisaba a la tienda al cancelar en `pendiente_tiendas`/`ajuste_producto` — **arreglado en este bloque**, ver punto 1 abajo.
- 🟠 Alto: repartidor con comando para un pedido cuyo estado ya cambió recibía silencio total — **arreglado en este bloque**, ver punto 2 abajo.
- 🟡 Medio: no hay timeout para `confirmacion_cliente` (antes de que la tienda se entere) — **pospuesto explícitamente por Víctor**, no urgente para hoy.
- 🟢 Bajo (sin resolver, no bloquean nada): mensajes de escalamiento a admin (queja, cancelación tardía) no incluyen teléfono/nombre de tienda o repartidor ya asignado; `dispatchCotizacionToStore` colapsa `no_store_phone`/`not_claimed` en un solo mensaje genérico al cliente; código huérfano sin llamador (`handleCourierTimeout`, y ya documentados antes `handleCourierReassignmentQueued`/`Failed`).

**Arreglado hoy, antes de que Víctor presente Mándalo a una tienda nueva:**

1. **Aviso a la tienda al cancelar (`cancelOpenPedido`, mandaloFlow.ts)** — nuevo bloque que, solo si `pedido.estado` es `pendiente_tiendas` o `ajuste_producto` (los únicos estados donde la tienda ya tiene el pedido antes de `confirmado_tiendas`, que ya no pasa por esta función — ver `PAST_FREE_CANCEL_WINDOW`), encola un aviso a la tienda usando el teléfono/id ya guardados en `snapshot.businessPhone`/`businessId` — mismo mecanismo de outbox (`cotizacion_tienda`/`negocio`) que el resto del flujo. Si el snapshot no tuviera el teléfono (no debería pasar a estas alturas del flujo), se registra el error y se deja pasar la cancelación igual — nunca bloquea el flujo del cliente por esto. Mismo hueco afectaba la rama nueva de `handleAjusteProducto` que cancela el pedido cuando el cliente quita su único producto — se resuelve con el mismo cambio, sin tocar ese archivo aparte.
2. **El repartidor ya no recibe silencio (`courierCommandParser.ts`)** — `handleCourierConfirm`/`PickedUp`/`Delivered` (stateTransitionService.ts) exigen un estado previo específico y truenan si el pedido ya no está ahí; esa excepción nunca se atrapaba entre este archivo y el webhook, así que un repartidor con un comando tardío (pedido ya tomado por otro, ya cancelado, ya entregado, o un `#RECOGI`/`#ENTREGADO` repetido) no recibía ninguna respuesta, ni de éxito ni de error. Las tres transiciones ahora están en try/catch: si truenan, se relee el estado real del pedido y se arma un mensaje específico (`buildStaleOrderMessage`) según lo que pasó realmente, en vez de dejarlo sin saber si su mensaje llegó.

**Pendiente:** probar ambos casos en vivo antes de la reunión de hoy — cancelar un pedido con la tienda ya cotizando, y mandar un `#CONFIRMO` tardío desde un segundo repartidor de prueba.

## ✅ Bloque de trabajo 2026-08-25 (commit `8e61e97`, directo sobre `main`)

Dos bugs reportados por Víctor, arreglados antes de presentar Mándalo a una tienda nueva:

1. **(Crítico) Cliente atorado al rechazar el precio final** — responder cualquier cosa que no fuera "SÍ" en `confirmado_tiendas` (incluyendo un "No" clarísimo) repetía "Procesando tu pedido..." para siempre, sin cancelar ni avanzar. Nueva función `messages.isNoConfirmation` (simétrica a `isYesConfirmation`, excluye frases de duda como "no sé"/"dame un momento" para no cancelar de más) distingue un rechazo claro de una respuesta ambigua: rechazo → cancela gratis y avisa; ambiguo → repite el total y pide de nuevo en vez de un filler vacío.
   - **Corrección de regla de negocio de paso:** el corte de la cancelación gratuita estaba mal puesto en el código — se ponía en cuanto la TIENDA cotizaba (`confirmado_tiendas` ya estaba en `PAST_FREE_CANCEL_WINDOW`, escalando al admin), no en cuanto el CLIENTE confirmaba, que es la regla real. Se corrigió: `confirmado_tiendas` sale de `PAST_FREE_CANCEL_WINDOW` (ya no escala al admin) y entra a `TIENDA_NOTIFIABLE_CANCEL_STATES` en `cancelOpenPedido` (la tienda se entera si el cliente rechaza el precio después de ya haber cotizado). **CLAUDE.md Sección 5 ganó una regla nueva (#7, "Cancelación gratuita")** — antes se citaba como si ya existiera ahí desde varios bloques de trabajo atrás (ver notas de agosto 22), pero nunca se había escrito realmente; ahora sí queda explícita.
2. **Comisiones (histórico de agosto 2026; el cargo vigente es $35, ver el encabezado. Del 5 al 15 de octubre de 2026 fue $25):** el desglose de entonces era $35 ($25 repartidor + $10 Mándalo) — pedido de Víctor de una sesión anterior que nunca se aplicó. Causa raíz real: `mandaloFlow.ts` tenía sus **propias constantes duplicadas** (`MANDALO_SERVICE_FEE`/`MANDALO_DELIVERY_FEE`) además de las de `ordenes.ts` — cualquier cambio a un archivo dejaba al otro con los valores viejos, y de hecho el total (`calculateFinalPrice`, en `ordenes.ts`) y la columna `servicio_repartidor` guardada en BD (con la constante duplicada de `mandaloFlow.ts`) habrían quedado **inconsistentes entre sí** si solo se hubiera tocado un archivo. Se eliminaron las duplicadas — `mandaloFlow.ts` ahora importa de `ordenes.ts`, única fuente de verdad. El cargo al cliente quedó en **$35 de envío y servicio**: **$25** para el repartidor y **$10** para Mándalo. Víctor confirmó ese desglose en vivo el 2026-10-03. Se reemplazó la mención anterior de un servicio fijo de $20.

**Pendiente:** probar en vivo antes de la reunión de hoy — responder "No" a un precio final real y confirmar que cancela con el mensaje correcto (no más "procesando" infinito), y un pedido de prueba de punta a punta para confirmar que el cargo al cliente ya sale en $35 de envío y servicio ($25 para el repartidor y $10 para Mándalo). Ese desglose lo confirmó Víctor en vivo el 2026-10-03.

## ✅ Bloque de trabajo 2026-08-26 (commit `7fe9973`, directo sobre `main`)

Víctor confirmó con una foto real del mensaje que recibe la tienda al pedir cotización: solo mostraba cómo responder el precio (`ORDEN #29 PRECIO 150`), sin ninguna mención de que también existe `#NO_DISPONIBLE` (construido en el bloque del 2026-08-24, pero nunca se avisó de su existencia en el mensaje real que ve la tienda). Agregada la instrucción en los dos mensajes que invitan a cotizar: el envío inicial (`storeDispatch.dispatchCotizacionToStore`) y el recordatorio de los 5 minutos (`orderTimeoutWorker.ts`). `scheduledDispatchWorker.ts` (pedidos programados que se disparan al abrir la tienda) ya queda cubierto porque reusa la misma función de dispatch.

## ✅ Bloque de trabajo 2026-08-26 (commit `bf04ccd`, directo sobre `main`)

**Reintroducción de horario fijo, pero distinto al que se quitó en la fase 24/7:** Víctor pidió que Mándalo opere de 3pm a 8pm — la ventana real en la que el repartidor está disponible — y que fuera de eso NO se rechace el pedido, sino que se use el mismo mecanismo de "programar pedido" ya construido para tiendas cerradas (`esperando_apertura_tienda` + `scheduledDispatchWorker.ts`). El bot sigue platicando y armando pedidos 24/7 sin cambios — lo único que ahora tiene ventana es el despacho real.

**Cómo quedó:** `businessHours.checkMandaloSchedule()` (nuevo, reusa `checkTiendaSchedule` con los valores fijos `MANDALO_HORA_APERTURA`/`MANDALO_HORA_CIERRE` = "15:00"/"20:00", sin duplicar la lógica de horario cruzando medianoche/fail-open). `handleEsperandoConfirmacionInicial` ahora calcula `puedeDespacharAhora = tienda abierta Y Mándalo dentro de su ventana` — si cualquiera de las dos falla, se programa igual que antes (mismo estado `esperando_apertura_tienda`, mismo aviso antes del SÍ, misma confirmación después). Nuevo helper `describeWhyWaiting` arma el mensaje correcto según cuál condición (o ambas) esté fallando — no intenta calcular una hora conjunta exacta cuando ambas fallan, ya que `scheduledDispatchWorker.ts` revisa las dos condiciones en cada tick de todos modos y despacha en cuanto se cumplen, sin importar qué tan preciso sea el texto mostrado. Mismo dual-check aplicado al mensaje de seguimiento mientras el pedido espera, y al worker (solo despacha si tienda Y Mándalo dan abierto; el límite de 48h sigue igual, ahora disparado por cualquiera de las dos sin resolverse).

Prompt (`mandaloPrompt.ts`) ganó un contexto nuevo (`HORARIO DE REPARTO DE MÁNDALO`) y una regla en BLOQUE 4, para que la IA conteste bien si le preguntan directamente por el horario y no prometa una entrega inmediata fuera de la ventana.

**CLAUDE.md actualizado:** Sección 5 regla 6 (ya no dice "24/7 sin ventana" — ahora distingue "el bot platica 24/7" de "el reparto tiene ventana fija 3pm-8pm"); Sección 7 (`esperando_apertura_tienda` ahora cubre dos condiciones, no solo horario de tienda); Sección 8 (tabla de casos límite, dos filas nuevas/actualizadas).

**Alcance deliberado, no tocado:** la lista `NEGOCIOS DISPONIBLES AHORA`/`NEGOCIOS CERRADOS AHORA` que arma `getLLMResponse` sigue basada solo en el horario de cada tienda — no se mezcló con el horario de Mándalo en esa lista, para no complicar esa lógica con dos conceptos de horario distintos al mismo tiempo.

**Pendiente:** probar en vivo antes de dar esto por cerrado — pedir fuera de 3pm-8pm con una tienda abierta (debe programar solo por Mándalo), pedir de una tienda cerrada dentro del horario de Mándalo (debe programar solo por la tienda, sin cambios), y confirmar que a las 3pm en punto se dispara automáticamente un pedido en espera.

## 🚧 Bloque de trabajo 2026-08-26 (commit `fe40758`, directo sobre `main`) — bug crítico de reintentos de Whapi

Víctor probó un pedido (Agua Ciel + Takis Fuego, Abarrotes Agua Santa) dentro del horario de Mándalo y nunca llegó a la tienda — el bot conversó con normalidad turno a turno pero nunca mostró el recibo formal ni asignó folio. Investigado con `vercel logs` de la ventana exacta (26 ago 7:40-7:50pm):

**Causa raíz confirmada, no especulada:** cada uno de los 7 mensajes reales de esa conversación se procesó **exactamente 16 veces** (112 llamadas totales a `processMandaloWebhook` para 7 turnos) — Whapi reintenta la entrega del webhook cuando no le llega respuesta a tiempo, y el bot no tenía ninguna protección contra reprocesar el mismo mensaje. Cada reprocesamiento volvía a leer el pedido, llamar a la IA y escribir el snapshot sin ningún bloqueo entre esas escrituras concurrentes — la última en llegar ganaba, y los productos ya capturados se perdían una y otra vez (confirmado en logs: `[captureEngine] pedido: { pedidoId: 31, itemCount: 0, ... }` se repitió así, sin nunca subir, durante toda la conversación). Por eso el pedido #31 nunca avanzó de `seleccion_productos` y nunca llegó a la tienda, aunque la IA sí generaba una respuesta conversacional coherente en cada intento — de ahí que la transcripción se viera "casi normal" pero sin el formato de recibo real (ese solo aparece al llegar a `confirmacion_cliente`, algo que nunca pasó).

**Dos fixes:**
1. **Deduplicación de mensajes entrantes** (`src/app/api/webhook/route.ts`) — mismo patrón que ya usa el lado de salida (`outboxRepository` con `idempotencyKey` desde el día uno), aplicado ahora también a la entrada: claim atómico por `message_id` de WhatsApp vía unique constraint antes de procesar; si choca, ya se procesó, se ignora sin tocar nada más. Nueva tabla `whatsapp_mensajes_procesados`.
2. **`maxDuration=60`** en la ruta del webhook (antes sin configurar, corría con el límite de 10s por defecto de Vercel) — probable causa raíz de por qué Whapi reintentaba tanto: una llamada a OpenAI más varias consultas secuenciales a Supabase pueden superar 10s fácilmente bajo mala red o carga. 60s es el máximo permitido en el plan Hobby.

**Migración corrida por Víctor el 2026-08-27** — ver bloque de abajo, el bug persistió pese a la migración, investigación continúa ahí.

## ✅ Bloque de trabajo 2026-08-27 — la deduplicación no bloqueaba los reintentos pese a migración y constraint confirmados (resuelto)

Víctor corrió la migración y repitió la prueba dentro de horario (Leche Lala + Conchas Bimbo, Abarrotes Agua Santa) — **mismo síntoma exacto**: nunca llegó a la tienda, sin recibo formal ni folio.

**Confirmado con logs de esta segunda prueba** (`vercel logs`, ventana 27 ago 7:22-7:43pm): el mismo `message_id` de WhatsApp se procesó hasta **60 veces** (peor que las 16 de la vez pasada) — cero coincidencias de `"DUPLICATE_MESSAGE"` en toda la ventana, es decir, la deduplicación no bloqueó ni un solo reintento. Mismo síntoma de fondo: pedido #33 atorado en `itemCount: 0` toda la conversación.

**Se descartó, con evidencia dura, que el problema fuera:**
- Falta de constraint en BD — Víctor verificó `pg_constraint`: el primary key `whatsapp_mensajes_procesados_pkey` sí existe (`contype = 'p'`).
- Código desplegado desactualizado — el deployment de producción (18:57:27 del 27 ago) es posterior al push de Víctor y anterior a su prueba (7:23pm).
- `message_id` distinto entre reintentos — se compararon los 60 payloads completos byte por byte del mismo mensaje: idénticos.
- Bug en el manejo del error 23505 en `claimInboundMessage` — revisado línea por línea, la lógica es correcta.

**Hipótesis actual, sin confirmar todavía:** posible caché de esquema de PostgREST desactualizada tras crear la tabla/constraint fuera del flujo normal del SQL Editor (síntoma conocido de Supabase: el insert nunca reporta conflicto pese a que el constraint existe en Postgres). Se le pidió a Víctor correr `NOTIFY pgrst, 'reload schema';` como primer intento de fix, de bajo riesgo.

**Instrumentación agregada mientras tanto** (commit `bae72f3`) — log temporal en `claimInboundMessage` que ahora captura `data`/`status`/`error` completo (`code`, `message`, `details`, `hint`) de cada intento de insert, para tener evidencia directa en la próxima prueba en vez de seguir descartando hipótesis a ciegas. **Retirar este log en cuanto se confirme la causa real.**

**✅ Resuelto — confirmado con logs de una tercera prueba (27 ago 8:21-8:22pm):** `NOTIFY pgrst, 'reload schema';` era la causa real. El log de diagnóstico (`[Webhook][dedupe] resultado del insert`) mostró cada `message_id` insertado **exactamente una vez** (`status: 201`, `error: null`, sin ningún reintento) — la caché de esquema de PostgREST efectivamente estaba desactualizada tras crear la tabla/constraint fuera del flujo normal, tal como se sospechaba. El log temporal de `claimInboundMessage` se deja por ahora (bajo costo, útil si vuelve a fallar) — retirar en un futuro cleanup si ya no hace falta.

**Pendiente de esta parte:** limpiar los pedidos atorados de pruebas anteriores (#31, #33 y el nuevo #34 de esta última prueba) — todos quedaron en `seleccion_productos` para siempre por el bug de items de abajo, no por reintentos.

## ✅ Bloque de trabajo 2026-08-27 (commit `87244bd`) — bug distinto: items no llegan a order_state sin ningún error (resuelto, ver bloque 2026-09-02)

Con la deduplicación ya confirmada resuelta, Víctor repitió la prueba una tercera vez (Leche Lala + Conchas Bimbo) y **el síntoma de fondo siguió exactamente igual**: sin recibo formal, sin folio, terminó en "Pedido confirmado: ... En breve te aviso cuando esté en camino." en vez del flujo real de confirmación.

**Confirmado con logs de esta prueba (pedido #34):** en el turno donde el cliente especificó marca y cantidad completas ("leche Lala... conchas... Bimbo... paquete... dos piezas... vainilla"), la IA respondió conversacionalmente de forma correcta (su `customer_reply` describe los productos bien) — pero `[captureEngine] pedido:` siguió mostrando `itemCount: 0`, y esta vez **sin ningún error de validación de Zod** (a diferencia del bug del bucle infinito de hace unos días, donde sí había errores `invalid_type` visibles). El JSON de la IA pasa el schema, pero algo en `order_state.items` no coincide con lo que `captureEngine.extractCandidateItems` espera — sin ningún error que lo delate, porque `nombre_producto` es opcional en el schema desde el fix del bucle infinito (para evitar que un item mal formado tumbe todo el `order_state`), así que un item sin el campo correcto simplemente se descarta en silencio en vez de fallar visiblemente.

**Hipótesis a confirmar:** la IA podría estar mandando los items con un nombre de campo distinto al esperado (`nombre_producto`/`name`), o con el campo vacío, en ese turno específico — posiblemente relacionado con la regla de normalización de productos agregada el 2026-08-25 (BLOQUE 4 del prompt, "separa correctamente nombre_producto, cantidad y unidad").

**Instrumentación agregada** (commit `87244bd`): `getLLMResponse` ahora loguea el `order_state` crudo tal como lo manda la IA, antes de cualquier merge — `[getLLMResponse] order_state crudo de la IA: ...`. Retirar en cuanto se confirme la causa.

**✅ Causa raíz confirmada y resuelta el 2026-09-02** — ver bloque de abajo.

## ✅ Bloque de trabajo 2026-09-02 (commit `51fd2fb`, directo sobre `main`) — causa raíz confirmada: alias "nombre" + IA alucinando envío de cotización

Con el log de `order_state` crudo (`87244bd`) ya en producción, Víctor repitió la prueba (pedido #36, Coca-Cola + Leche Lala) y encontró algo revelador: el bot le mostró A ÉL (el cliente) un mensaje "COTIZAR. Pedido para Abarrotes Agua Santa: ..." — el formato que debería ir solo al número real de la tienda — y luego afirmó "Ya envié tu pedido para cotizar", pero la tienda nunca recibió nada.

**Causa raíz confirmada con logs (no especulada):**
1. La IA mandaba cada item con la clave `"nombre"` en vez de `"nombre_producto"`/`"name"` — confirmado en **las 360 apariciones** de items de toda la conversación, 0 veces con `nombre_producto`. `extractCandidateItems` no reconocía ese alias, así que cada item se descartaba en silencio (sin error de Zod, porque el campo es opcional desde el fix del bucle infinito de hace unos días). `itemCount` se quedó en 0 durante los ~30 turnos completos — el pedido #36 nunca salió de `seleccion_productos`.
2. Sin items capturados, `readyForConfirmation` nunca fue `true`, así que el pedido nunca llegó a `confirmacion_cliente` ni disparó `handleEsperandoConfirmacionInicial`/`dispatchCotizacionToStore` (el mecanismo real de envío a tienda). Cada "Si"/"Ya cotízalo" del cliente seguía cayendo en el flujo genérico de captura, donde la IA — sin ninguna validación real de por medio — generó el texto "COTIZAR..." dentro de `customer_reply` (el campo que sí ve el cliente, en vez de `dispatch.business_message`, que nunca se usa en el código) y afirmó falsamente haberlo enviado. Confirmado con logs de Waapi: el mensaje se mandó al número del **cliente** (`5213310184790`), nunca al número real de la tienda (`5213326195371`) — ese número no aparece ni una sola vez como destinatario en toda la conversación.

**Dos fixes:**
1. `"nombre"` agregado como alias reconocido en `captureEngine.extractCandidateItems` y documentado explícitamente en el schema de Zod (`llmResponseSchema.ts`).
2. `mandaloPrompt.ts`: BLOQUE 6 aclara que `dispatch.business_message` es un campo interno que el cliente nunca ve, prohibido copiarlo a `customer_reply`. BLOQUE 7 (regla de veracidad) prohíbe explícitamente escribir "COTIZAR." o afirmar un envío dentro de `customer_reply` — si el cliente pregunta si ya se mandó, debe responder neutral ("sigo armando tu pedido") en vez de inventar una confirmación.

**Pendiente:**
- Prueba en vivo de punta a punta (mismo tipo de pedido, marca+cantidad completas en un mensaje) para confirmar que el pedido ahora sí llega a `confirmacion_cliente` → dispatch real a la tienda.
- Limpiar los pedidos de prueba atorados (#31, #33, #34, #36) — todos en `seleccion_productos`/estados intermedios sin timeout, van a seguir ahí hasta que se borren manualmente.
- El log temporal `[getLLMResponse] order_state crudo de la IA:` (commit `87244bd`) sigue en el código — bajo costo, se puede dejar por ahora como red de diagnóstico para el próximo bug de este tipo, o retirarse en un cleanup futuro.

## ✅ Bloque de trabajo 2026-08-27 (commit `bc84ac4`, directo sobre `main`)

Dos ajustes de Víctor a la ventana de reparto introducida el 2026-08-26:
1. **Horario ampliado de 3pm-8pm a 3pm-9pm** — `MANDALO_HORA_CIERRE` en `businessHours.ts` de `"20:00"` a `"21:00"`.
2. **Tono "por ahora"** — todos los mensajes que explican el horario al cliente (prompt BLOQUE 4, y los tres mensajes de `esperando_apertura_tienda` en `mandaloFlow.ts` vía `describeWhyWaiting`) cambiaron de "Mándalo reparte de X a Y" a "por ahora operamos de X a Y" — deja explícito que es el horario vigente, no una regla fija para siempre. `CLAUDE.md` Sección 5 regla 6 actualizada con el mismo tono y horario nuevo.

## ✅ Bloque de trabajo 2026-09-05 (directo sobre `main`) — timeout de repartidor nunca se armaba: dispatch-worker es código huérfano

Confirmado con datos reales de producción (pedido #39, atorado en `dispatch_repartidor_pendiente` desde el 2 de septiembre a las 23:48, `repartidor_id` NULL, más de 3 días sin cancelarse pese al timeout de 10 min de CLAUDE.md Sección 8).

**Causa raíz confirmada con 4 queries a Supabase (no logs de Vercel, no especulación):**
1. `pedidos.metadata_json` del #39 traía `store_quote_deadline_at`, `final_confirmation_deadline_at`, `product_adjustment_deadline_at` — pero **nunca** `courier_confirmation_deadline_at`.
2. `admin_notificaciones` confirma que el mensaje de dispatch al repartidor sí se mandó de verdad (23:52:30, `estado_envio = 'enviada'`, sin error).
3. `pedido_eventos` no tiene ningún `dispatch_repartidor_ack` ni `dispatch_failed_final` — la secuencia se corta justo después del evento `dispatch_repartidor` que arma `mandaloFlow.ts` al transicionar el estado (no un ack de envío).
4. `cron.job_run_details` confirma que `mandalo_order_timeout_worker` corrió sin fallas cada minuto durante toda la ventana — el cron nunca tuvo nada que encontrar.

`courier_confirmation_deadline_at` solo se escribía dentro de `stateTransitionService.handleDispatchAck` (rama `dispatch_repartidor`), llamada únicamente desde `dispatchWorker.ts`, invocado únicamente por la ruta `/api/internal/dispatch-worker`. Esa ruta **no tiene ningún cron ni Database Webhook que la dispare** — ninguna de las 30+ migraciones de Supabase la referencia. El mensaje real al repartidor sale por otro camino: el trigger genérico `trg_admin_notificaciones_dispatch` (`20260806_fase2_admin_outbox_webhook.sql`, dispara en cada INSERT a `admin_notificaciones` sin filtrar por `tipo`) → `/api/internal/admin-outbox` → `adminOutboxWorker.processAdminOutboxBatch`, que manda el WhatsApp directo vía Waapi y nunca toca `stateTransitionService`. El deadline no se escribía nunca, para ningún pedido — no era una condición de carrera ni un caso raro del #39.

**Fix aplicado** (`mandaloFlow.ts`, bloque de dispatch a repartidor, ~línea 833): el deadline y los campos `current_courier_id/name/phone` + `courier_assignment_attempt: 1` ahora se fijan directo en el mismo `setPedidoEstado` que transiciona a `dispatch_repartidor_pendiente` — mismo patrón que `storeDispatch.ts` ya usaba para `store_quote_deadline_at`. El timeout ya no depende de un ack de envío que nunca llega.

**Efecto secundario descubierto de paso:** `courierCommandParser.ts` (validación de `#CONFIRMO`) también lee `current_courier_id`/`current_courier_phone` de metadata para verificar que el repartidor que confirma es el asignado — esos campos tampoco se escribían nunca por el mismo motivo, así que esa validación también estaba degradada para todo pedido. El fix de arriba corrige ambos huecos a la vez.

**Código huérfano documentado, no retirado — pendiente de decisión de Víctor:**
- `src/app/api/internal/dispatch-worker/route.ts`, `dispatchWorker.ts`, y la rama `dispatch_repartidor` de `handleDispatchAck`/`handleDispatchFailure` en `stateTransitionService.ts` — nunca se invocan en producción, ningún cron/webhook los conecta. Bien escritos, sin llamador real. Opciones para después: (a) retirarlos, (b) conectarlos con un Database Webhook real sobre `pedidos` — pero competirían con el trigger genérico de `admin_notificaciones` por la misma fila (mismo RPC de claim atómico), así que conectar el webhook por sí solo no resuelve nada sin además excluir `dispatch_repartidor` del claim genérico de `adminOutboxWorker`.
- La misma pregunta aplica en teoría a `cotizacion_tienda` (también pasa por el trigger genérico) — pero ese caso no depende de un ack para su timeout (`storeDispatch.ts` ya fija `store_quote_deadline_at` al encolar), así que este hueco específico no lo afecta.

**Pendiente:**
- Decidir si se retira `dispatch-worker`/`handleDispatchAck` o se conecta de verdad (ver arriba).
- El pedido #39 sigue atorado en producción — el fix no lo repara retroactivamente (su metadata ya existe sin el deadline). Preguntar a Víctor si se cancela manualmente o se espera a una futura reconciliación.
- Prueba en vivo pendiente: confirmar que un pedido nuevo que llega a `dispatch_repartidor_pendiente` sí se cancela solo si el repartidor no confirma en 10 min.

## ✅ Bloque de trabajo 2026-09-05 (directo sobre `main`) — producto de reemplazo en `ajuste_producto` se guardaba como texto crudo del cliente

Confirmado con datos reales (pedido #39, mismo pedido del bloque de arriba): la tienda marcó "Coca-Cola litros x2" como `#NO_DISPONIBLE`, el cliente respondió *"ok no pasa nada, entonces nomás la pura coca"* (quería un reemplazo, no quitar el producto), y el item quedó guardado en `pedido_items` con `nombre_producto = "OK, no pasa nada, entonces la pura coca"` — la frase conversacional completa, tal cual, viajó a la re-cotización de la tienda y al mensaje de dispatch al repartidor como si fuera el nombre del producto.

**Causa raíz (código, no requirió más datos):** `handleAjusteProducto` (`mandaloFlow.ts`) solo tenía dos caminos — `isDropProductIntent` (allowlist de frases tipo "sin él"/"quítalo") o, si no matcheaba, `const nuevoTexto = String(mensaje ?? "").trim()` guardado **directo** como `nombre_producto` vía `replacePedidoItemText`. Sin ningún paso de extracción ni de confirmación — viola CLAUDE.md Sección 5 regla 5 ("la IA siempre confirma el producto entendido antes de continuar"), regla que sí se respeta en la captura inicial pero no se reusaba aquí.

**Fix aplicado:**
1. `extractReplacementProduct` (nuevo, `mandaloFlow.ts`): llamada a OpenAI acotada solo al mensaje del cliente (no el prompt conversacional completo — evita reintroducir los bugs de alucinación ya vistos), pide extraer `nombre_producto`/`marca`/`presentacion`/`cantidad`/`unidad` ignorando muletillas. El resultado pasa por `extractCandidateItems` (`captureEngine.ts`) — el mismo normalizador que ya usa la captura inicial, así se heredan gratis sus alias de campo conocidos.
2. El producto extraído ya no se aplica directo: se guarda como propuesta pendiente en `pedidos.metadata_json.product_adjustment_pending_replacement` (atado a `itemId`, para que una propuesta vieja sin confirmar nunca se aplique a un item distinto si el pedido vuelve a pasar por `ajuste_producto`) y se le pregunta al cliente "Entendí que quieres... ¿es correcto?". Solo con un `SÍ` (`isYesConfirmation`) se llama a `replacePedidoItemText`. Un `NO` limpia la propuesta y vuelve a preguntar; cualquier otro texto se toma como un nuevo intento de aclarar.
3. `pedidoRepositoryV2.replacePedidoItemText` ahora acepta un tercer parámetro opcional `cantidad` — si la IA detectó una cantidad nueva, se actualiza junto con el nombre; si no, se conserva la que ya tenía el item.

Compila limpio (`tsc --noEmit`, `eslint`, `next build`).

**Pendiente:**
- Prueba en vivo: marcar un producto `#NO_DISPONIBLE` y responder con una frase conversacional con relleno, confirmar que el bot propone el producto limpio y solo lo aplica tras el "SÍ".
- El item 134 del pedido #39 (ya cancelado en el bloque de arriba) quedó con el nombre crudo — no se corrige retroactivamente, es un pedido cerrado.

## ✅ Bloque de trabajo 2026-09-06 (directo sobre `main`) — tercera "confirmación fantasma": zona de cobertura compuesta bloqueaba `readyForConfirmation` para siempre

Reportado por Víctor con transcripción completa (pedido #40, WhatsApp real, 5-6 de septiembre). A las 11:20pm, tras dar tienda (Abarrotes Agua Santa, cerrada) + productos (queso, pan) + dirección por texto ("san jose pino 1 45260" → "casa color café al lado del kínder, número 3310184790"), el cliente confirmó con "sí" DOS VECES y el bot respondió ambas veces con lenguaje de confirmación total ("Pedido listo...", "Tu pedido está confirmado... En cuanto quede listo te aviso") — sin folio, sin el formato de recibo real. A la mañana siguiente, con un mensaje nuevo, el mismo pedido sí llegó al resumen real (`🧾 Este es tu pedido...`) y al `✅ Pedido #40 programado` con folio, combinando los productos de la noche anterior con uno nuevo.

**Causa raíz confirmada sin necesitar logs — la propia transcripción ya lo prueba:** ninguna de las dos plantillas deterministas (`captureEngine.buildCustomerMessage` ni el mensaje final con folio) apareció en toda la conversación nocturna — todo lo que sonó a "confirmado" fue texto libre de la IA (`customer_reply`), nunca el mecanismo real. Es la misma familia del bug de items perdidos del 2026-09-02 (`51fd2fb`): la IA puede afirmar que el pedido quedó confirmado sin que el backend haya llegado de verdad a `confirmacion_cliente`.

**Disparador técnico esta vez:** `validationEngine.validateAddress` — sin GPS, la única vía a `isValid` es `zoneMatch && hasMinimalDetail`, y `zoneMatch` exigía que `address_zone` (UN solo campo) coincidiera EXACTO con una sola fila de `zonas_cobertura`. El cliente mencionó dos zonas en el mismo mensaje ("san jose pino") — el propio bot lo reconoce ("Veo que mencionas San José y Pino, que son zonas que cubro") — así que ningún valor de un solo campo podía calzar exacto con una sola fila, y `readyForConfirmation` se quedó en `false` toda la noche sin importar cuántos detalles más diera el cliente.

**Tres fixes aplicados (los tres pedidos por Víctor explícitamente):**
1. **`validationEngine.ts` (`validateAddress`):** el match de zona ahora acepta que cualquier zona conocida aparezca DENTRO de lo capturado (`includes`, no igualdad exacta de cadena completa) — "San José y Pino" ahora sí calza porque contiene "Pino". Verificado con la dirección real del pedido #40 corriendo la función directo (sin BD): `isValid` pasa de `false` a `true`.
2. **`mandaloPrompt.ts` (BLOQUE 7, regla de veracidad):** nueva regla explícita — la IA nunca decide que un pedido quedó confirmado; solo el backend lo hace, entregándole el resumen formal o el mensaje con folio. Aunque el cliente ya haya dicho "sí", sin ese texto exacto la IA debe seguir hablando en tono de "sigo armando tu pedido", nunca "confirmado"/"listo".
3. **Respaldo determinista (`messages.ts` + `mandaloFlow.ts`):** confiar solo en que la IA obedezca el prompt ya falló dos veces antes. `containsFalseConfirmationClaim` (nuevo, `messages.ts`) detecta frases tipo "pedido está confirmado"/"pedido listo" en el texto libre de la IA; cuando `!readyForConfirmation` y la IA de todos modos sonó así, el mensaje completo se reemplaza por uno neutral real ("Voy anotando tu pedido...") en vez de mandarlo tal cual.

Compila limpio (`tsc --noEmit`, `eslint`, `next build`).

**Pendiente:**
- Prueba en vivo: repetir un pedido con dirección de texto que mencione dos zonas conocidas a la vez, confirmar que ahora sí llega a `confirmacion_cliente` sin necesitar GPS.
- El pedido #40 ya se resolvió solo (llegó a folio real la mañana siguiente) — no requiere intervención manual, a diferencia del #39.

## ✅ Bloque de trabajo 2026-09-07 (Víctor, vía SQL Editor de Supabase) — limpieza de 15 tablas huérfanas

Auditoría pedida por Víctor: comparar la lista completa de tablas de Supabase contra lo que el código realmente usa (grep de `.from("...")` en `src/` + rastreo de origen en `supabase/migrations/`). Resultado completo entregado antes de tocar nada (regla de oro de `mandalo-ops-safety`: primero diagnóstico/SELECT de verificación, Víctor corre el borrado él mismo).

**15 tablas confirmadas sin ningún uso en código y borradas por Víctor:**
- Las 5 renombradas en el corte de Fase 3 (`20260805_fase3_corte.sql`) como red de seguridad reversible: `pedidos_legacy_20260805`, `pedido_items_legacy_20260805`, `clientes_legacy_20260805`, `negocios_legacy_20260805`, `repartidores_legacy_20260805`. Más de 4 semanas de operación real sobre el esquema nuevo — la red de seguridad ya cumplió su función.
- 10 tablas de un intento de arquitectura previo incluso a la migración de agosto (`20260609_bloque7_modelo_profesional.sql`, 9 de junio, abandonado antes de Fase 1-3): `catalogo_productos`, `cliente_direcciones`, `historial_clientes`, `negocio_productos` (la que `productos_tienda` reemplazó formalmente en Fase 1), `pedido_mensajes`, `pedido_pagos`, `pedidos_v2`, `reporte_movimientos`, `reportes_semanales`, `sugerencias_sustitucion`. La propia migración de Fase 3 ya marcaba `pedidos_v2` como huérfana "desde la Fase 2", pendiente de "limpieza final (Fase 6)" — esto fue esa limpieza.
- Verificado antes de borrar: `pedido_eventos` y `admin_notificaciones` (tablas vivas) originalmente tenían FK hacia `pedidos_v2` (venían del mismo bloque de junio), pero ya habían sido repunteadas explícitamente a `pedidos` en migraciones posteriores (`20260805_fase2_pedidos_metadata.sql`, `20260805_fase2_outbox_general.sql`) — sin dependencia real al momento del borrado. Los únicos FK que quedaban eran internos entre las propias 15 candidatas.

**No se tocó `productos_tienda`** — es la tabla definitiva de CLAUDE.md Sección 4 (con datos reales, backfill ya hecho en Fase 1), pero **no se usa en código todavía**: la feature de catálogo por tienda nunca se conectó al bot (hoy siempre usa inferencia genérica de IA). No es basura de una migración vieja, es esquema vigente al que le falta el código — ver "No construido todavía" abajo.

**Tablas finales en Supabase tras el borrado (13):** `admin_notificaciones`, `clientes`, `configuracion`, `metricas_semanales`, `pedido_eventos`, `pedido_items`, `pedido_tiendas`, `pedidos`, `productos_tienda`, `repartidores`, `tiendas`, `whatsapp_mensajes_procesados`, `zonas_cobertura`.

## 🚧 Bloque de trabajo 2026-09-07 (directo sobre `main`) — tiendas con catálogo de precios fijos (usa_catalogo_fijo)

Pedido de Víctor: una tienda nueva (hot dogs/hamburguesas) con menú de precios fijos, para la que el bot calcule el subtotal directo sin pedirle cotización manual a la tienda — a diferencia de todas las tiendas actuales. Diseño discutido y acordado con Víctor antes de programar (tres decisiones explícitas: sí integrar el catálogo también en la captura, no solo al despachar; producto fuera del menú se trata como `#NO_DISPONIBLE` automático; `#NO_DISPONIBLE` después de la auto-confirmación queda fuera de alcance por ahora).

**Diseño:**
1. **Esquema** (`20260907_tiendas_catalogo_fijo.sql`): `tiendas.usa_catalogo_fijo boolean not null default false`. Flag explícito, no "detectar por si tiene filas en `productos_tienda`" — una tienda podría tener catálogo cargado sin estar lista para saltarse la revisión humana.
2. **Captura** (`getLLMResponse`, `mandaloFlow.ts`): si la tienda ya elegida en el pedido (`currentOrderState.businessId`, persistido desde el turno anterior) tiene `usa_catalogo_fijo=true`, se inyecta su menú (`productos_tienda` activos) al prompt de la IA — nueva sección de contexto + regla nueva en BLOQUE 4 de `mandaloPrompt.ts` (usar los nombres exactos del menú, decir el precio real desde que lo piden, ofrecer las opciones reales si piden algo fuera del menú). Un turno de rezago inevitable: recién al turno siguiente de elegir la tienda se conoce `businessId` desde el snapshot persistido — no afecta el flujo real.
3. **Despacho** (`storeDispatch.ts`): dos funciones nuevas compartidas, extraídas de lo que antes vivía inline en `mandaloFlow.ts` — `finalizeStoreQuote` (la transición `pendiente_tiendas → confirmado_tiendas`, usada tanto por el `#PRECIO` manual como por el camino automático) y `flagItemUnavailable` (la transición a `ajuste_producto`, usada tanto por `#NO_DISPONIBLE` manual como por un producto que no matchea contra el catálogo). `dispatchCotizacionToStore` ahora hace el claim atómico de siempre y luego bifurca: si `pedido.tienda.usaCatalogoFijo`, resuelve cada producto contra `productos_tienda` (exacto → difuso, mismo patrón que ya usaba `findPedidoItemByText`); si falta alguno, `flagItemUnavailable` (mismo resultado que si la tienda hubiera escrito `#NO_DISPONIBLE`, sin que la tienda tenga que escribir nada); si todos matchean, `subtotal = Σ precio × cantidad` → `finalizeStoreQuote`. La tienda igual recibe un WhatsApp informativo ("ya cobrado automático, prepáralo"), sin pedirle que responda nada.
4. **`#NO_DISPONIBLE` manual**: sin cambios de código — sigue funcionando igual mientras `pendiente_tiendas`, que con catálogo fijo dura un instante (se entra y sale atómico en el mismo cálculo).
5. **`orderStateMachine.ts`**: sin cambios — el camino de catálogo fijo pasa por los mismos estados/transiciones que el manual, nunca introduce un estado nuevo.

Compila limpio (`tsc --noEmit`, `eslint`, `next build`).

**Fuera de alcance para v1 (decisión de Víctor):** `#NO_DISPONIBLE` después de `confirmado_tiendas` (ej. "se me acabó la salchicha" tras la auto-confirmación) — si hace falta en la práctica, se agrega después.

**Pendiente:**
- Víctor corre `supabase/migrations/20260907_tiendas_catalogo_fijo.sql`.
- Falta el `INSERT` de la tienda nueva (nombre, teléfono, dirección, horario, categoría) y su catálogo real (`productos_tienda`: nombre + precio) — pendiente de que Víctor dé los datos.
- Prueba en vivo de punta a punta: pedir de la tienda de catálogo fijo, confirmar que el bot da el precio directo sin esperar a nadie, y que un producto fuera del menú dispara el flujo de `ajuste_producto` sin involucrar a la tienda.

## 🚧 Bloque de trabajo 2026-09-12 (directo sobre `main`) — la IA alucinaba business_id y tumbaba el pedido en silencio total

Víctor probó de nuevo y encontró dos síntomas: (1) tanto ZAGU como George respondían "no tiene categorías de catálogo definidas" al preguntar qué hay; (2) después de responder "Seguro", el bot dejó de contestar por completo. **Diagnosticado con logs reales de Vercel** (`vercel logs <deployment-url>`, no especulación) — ambos comparten la misma causa raíz.

**Causa raíz confirmada en el log exacto del turno "Seguro":**
```
[getLLMResponse] order_state crudo de la IA: {"businessId":2,"businessName":"Hamburguesas Hotdogs George", ...}
[Webhook Error] processMandaloWebhook: { code: '23503', details: 'Key (tienda_id)=(2) is not present in table "tiendas".', message: 'insert or update on table "pedido_tiendas" violates foreign key constraint "pedido_tiendas_tienda_id_fkey"' }
```
La IA mandó `businessId: 2` — un id que no existe para NINGÚN negocio real. `mandaloFlow.ts` (línea ~1464, antes de este fix) solo resolvía el id por nombre contra la tabla real cuando la IA **no** mandaba ningún número — si mandaba cualquier número, se confiaba ciegamente, aunque fuera inventado. El INSERT a `pedido_tiendas` con ese `tienda_id` falso truena por la foreign key, la excepción sube hasta el catch de `route.ts`, que **solo logueaba el error y nunca le contestaba nada al cliente** — silencio total, no un error visible.

El síntoma (1) es un efecto secundario del mismo bug: el `business_id` alucinado quedó persistido en el snapshot de turnos anteriores, así que `getProductosTiendaActivos` buscaba el catálogo de un id equivocado (o inexistente) → categorías vacías → la IA, viendo "(no aplica)", verbalizó la etiqueta interna en vez de actuar como una tienda normal.

**Fix (dos partes):**
1. **`mandaloFlow.ts`**: la resolución por nombre contra `tiendas` (`resolveTiendaStrictByName`) ahora corre **siempre** que la IA mande un `business_name`, sin importar si también mandó un id — el id de la IA nunca se usa directo para nada que toque la base de datos. Si el nombre no resuelve contra ninguna fila real, se limpian explícitamente `business_id`/`businessId`/`business_phone`/`businessPhone` (las dos variantes de cada clave — `captureEngine.mergeSnapshot` revisa ambas, dejar viva la que no se tocó reabriría el mismo hueco). Mismo principio ya aplicado dos veces antes en esta sesión (confirmación fantasma, menú alucinado): no basta con que el prompt le pida a la IA que no invente, hay que dejar de confiar en el dato del todo.
2. **`route.ts` (webhook)**: red de seguridad genérica — si `processMandaloWebhook` truena por cualquier motivo (este bug u otro futuro), el cliente ahora recibe un WhatsApp de disculpa ("tuve un problema, intenta de nuevo") en vez de silencio total. No sustituye arreglar la causa real de cada error, es el piso mínimo para que ningún bug futuro deje al cliente sin ninguna respuesta.

Compila limpio (`tsc`, `eslint`, `next build`).

**Pendiente:** prueba en vivo — pedir de George de nuevo de punta a punta, confirmar que el `business_id` que se persiste es el real y que "¿qué tienes?" ya muestra las categorías (asumiendo que la migración/backfill de `productos_tienda.categoria` del bloque anterior ya se corrió).

## 🚧 Bloque de trabajo 2026-09-10 (directo sobre `main`) — la IA inventaba productos/precios de George al preguntar "¿qué tienes?"

Víctor probó George de nuevo y encontró algo más grave que el bug anterior: al preguntar "que tienes" con una tienda ya identificada, el bot mostró un "menú" con 4 productos y precios **completamente inventados** ("Hamburguesa sencilla $50", "Hotdog especial $60"...) que no existen en el catálogo real de 56. Confirmado que el catálogo real SÍ estaba en el contexto de la IA todo el tiempo — la resolución final de pedido ("un dogo de pollo" → $45 real; "hotdog especial de pollo" → rechazado correctamente) usa el mismo dato y funcionó bien. La IA tenía las 56 líneas reales enfrente y aun así, al pedirle "no lo vuelques entero, da 3-4 ejemplos" (regla agregada en el bloque anterior), inventó un menú "resumido" en vez de copiar líneas reales — misma familia de bug que la confirmación fantasma y el "COTIZAR" en `customer_reply`: pedirle a la IA que se contenga con una instrucción de prompt no basta.

**Fix — controlar qué datos ve la IA, no confiar en que resuma bien:**
1. **`productos_tienda.categoria text`** (migración nueva) — dato real cargado a mano por producto, NO derivado por keyword en el código (decisión explícita de Víctor: vienen más tiendas de catálogo con productos variados, prefiere categoría real desde el principio en vez de una tabla de keywords que mantener a mano).
2. **Contexto escalonado en `getLLMResponse`**: sin categoría mencionada → solo se inyectan los NOMBRES de categoría (`categoriasTienda`, sin precios ni productos — nada que inventar). Con una categoría mencionada (matcheada contra el mensaje + últimos 4 turnos, incluidos los del bot) → se inyectan los productos reales de ESA categoría (`menuTiendaCatalogo`), no las 56 de golpe.
3. **`mandaloPrompt.ts`**: se quitó la instrucción "da 3-4 ejemplos" que causó la alucinación. Reglas nuevas: "¿qué tienes?" genérico responde ÚNICAMENTE con los nombres de categoría reales, prohibido inventar; con categoría ya mencionada, usa EXACTAMENTE los productos/precios de `menuTiendaCatalogo`.
4. `matchCategoriasEnTexto` (nuevo, `mandaloFlow.ts`): matching simple por substring/singular, sin tolerancia a typos — si no matchea (ej. "un dogo" en vez de "hotdogs"), el peor caso es mostrar solo categorías y preguntar cuál, nunca inventar. Trade-off aceptado explícitamente: no hay lista de sinónimos por categoría.

La resolución final de pedido (`storeDispatch.ts`/`matchProductoTienda`) no se tocó — ya revalidaba contra el catálogo completo sin importar qué se mostró en el chat, y eso seguía funcionando bien.

Compila limpio (`tsc`, `eslint`, `next build`). Verificado con datos de prueba: agrupado por categoría y detección de categoría mencionada funcionan; typos caen al fallback seguro (solo categorías) en vez de inventar.

**Pendiente:**
- Víctor corre la migración `20260910_productos_tienda_categoria.sql` y el backfill de los 56 productos de George (SQL entregado en la conversación — usa `ILIKE` por keyword una sola vez para no tipear categoría producto por producto, con `SELECT` de verificación para corregir a mano lo que caiga en "otros").
- Cualquier tienda de catálogo futura debe cargar `categoria` en cada producto desde el alta — ya no hay derivación automática.
- Prueba en vivo: "qué tienes" → debe listar categorías reales sin precios; "quiero hamburguesas" → debe listar hamburguesas reales con precio.

## 🚧 Bloque de trabajo 2026-09-10 (directo sobre `main`) — el bot no surfaceaba horario completo ni menú de tienda cerrada

Víctor probó George en vivo un jueves 9:31am (cerrada, abre 7pm) y encontró: el bot decía "no tiene horario de cierre registrado", "no tengo su menú" (aunque hay 56 productos), "no tiene días cerrados registrados" (aunque `dias_cerrado=[1]`), y en general solo mencionaba la hora de apertura. También detectó que `hora_apertura`/`hora_cierre` de George en la BD quedaron en formato 12h ("7:00pm"/"12:00am") en vez de 24h.

**(a) Sobre el dato corrupto:** revisé todo `src/` — **no hay ni una escritura (`update`/`insert`/`upsert`) a la tabla `tiendas`**, solo `select`. Ninguna migración escribe horas de tienda salvo el seed de Fase 1 (que no toca a George). El código **no pudo** haber escrito ese formato — fue una edición manual (al dar de alta la tienda, o un "arreglo" posterior copiando lo que mostraba el bot). El sistema ya tolera ambos formatos (`parseHourToMinutes` acepta "7:00pm" y "19:00" igual; `describeHorarioTienda` produce el mismo texto con cualquiera de los dos). Aun así conviene normalizarlo — SQL en la conversación.

**(b) Los síntomas 1–4 NO los causaba el dato corrupto** — los causaba que la info no llegaba a la IA:
- Para tiendas ABIERTAS, la lista que ve la IA era `"- Nombre (cat) [tel]"` — sin horas.
- Para tiendas CERRADAS, solo `"cerrada ahora, abre hoy a las 7pm"` — sin cierre, sin días.
- El menú (`resolveMenuCandidatoTiendaId`) solo miraba tiendas ABIERTAS — George cerrada nunca calificaba.

**Fix:**
- `businessHours.describeHorarioTienda(...)` (nueva): "todos los días menos el lunes, de 7pm a 12am" / "todos los días, de 8am a 8pm". Va en ambas listas de tiendas del prompt (abiertas y cerradas) como anotación "horario: ...".
- `resolveMenuCandidatoTienda` (reemplaza a `...TiendaId`): ahora considera tiendas abiertas Y cerradas; matchea nombres contra los últimos 4 mensajes (incluidos los del bot — "Solo hay X para comida preparada" es señal); última opción = la única tienda de catálogo activa. Devuelve el `TiendaRow` (ya trae `usa_catalogo_fijo`, se quitó una query extra).
- `mandaloPrompt.ts`: regla nueva de "preguntas de horario" (responder apertura + cierre + días desde la anotación "horario:", nunca "no tiene ... registrado"); la regla de "¿qué tienen?" y la de menú ahora dicen explícitamente que aplican aunque la tienda esté cerrada.

Compila limpio (`tsc`, `eslint`, `next build`). Verificado con casos directos (`describeHorarioTienda` con datos 24h y 12h corruptos da el mismo texto; el schedule sigue OK con datos 12h).

**Pendiente:** Víctor corrige el dato de George; re-probar en vivo las 4 preguntas.

## 🚧 Bloque de trabajo 2026-09-09 (directo sobre `main`) — fix: el menú de catálogo fijo no se inyectaba al preguntar "¿qué tienes?"

Víctor probó la tienda de catálogo fijo en vivo (Hamburguesas Hotdogs George, `usa_catalogo_fijo=true`, 56 productos con `disponible=true`). Al preguntar "qué tienes" / "qué tiene George", el bot contestó genérico ("tiene hamburguesas y hotdogs") — sin productos ni precios reales, pese a que el diseño decía que el menú se inyecta al prompt.

**Causa raíz:** la inyección del menú (`getLLMResponse`) dependía solo de `currentOrderState.businessId`, que se guarda en el snapshot **después** de que la IA compromete `business_name` en `order_state` — cosa que la IA hace cuando el cliente *elige* la tienda, no cuando solo *pregunta* qué hay. Huevo-y-gallina: el menú aparecía justo después del turno en que el cliente lo pedía. Y aunque se inyectara, la regla del prompt solo cubría "cotizar cuando el cliente pide algo", no "listar el menú al preguntar qué hay".

**Fix:**
1. `resolveMenuCandidatoTiendaId` (nueva, `mandaloFlow.ts`): el candidato para inyectar el menú ya no es solo `businessId` del snapshot — también resuelve por "hay una sola tienda abierta" (el caso de George) o "el cliente nombró una tienda abierta en el mensaje o los últimos 2 turnos".
2. `mandaloPrompt.ts`: regla nueva — si el cliente pregunta qué hay/qué venden y hay MENÚ, responder con productos reales y precio, nunca categoría genérica. Si el menú es largo (>~6 ítems), dar 3–4 ejemplos con precio y preguntar qué se le antoja, no volcarlo entero. La sección de contexto se renombró de "DE LA TIENDA ELEGIDA" a "de la tienda de la que el cliente está por pedir".

Compila limpio (`tsc`, `eslint`, `next build`). Verificado con casos directos de `resolveMenuCandidatoTiendaId` (una sola tienda → resuelve aunque la pregunta sea genérica; snapshot con businessId → lo usa; 2 tiendas nombrando una → matchea; 2 tiendas sin pista → null, sin menú).

**Tradeoff conocido:** con George como única tienda abierta, su menú de 56 ítems se inyecta en casi todos los turnos de toda conversación (~600–800 tokens de overhead). Aceptable con 1 tienda de catálogo; si crecen, habrá que acotar (ej. inyectar solo en `seleccion_productos` sin items aún).

**Pendiente:** re-probar en vivo el "¿qué tienes?" con George.

## 🚧 Bloque de trabajo 2026-09-09 (directo sobre `main`) — cierre por día de la semana (tiendas.dias_cerrado)

Pedido de Víctor: una tienda nueva que cierra los lunes (abre martes a domingo, 7pm–12am). El sistema de horarios (`checkTiendaSchedule`) solo manejaba un rango de horas diario idéntico todos los días — nada de día de la semana. Diseño discutido y acordado con Víctor antes de programar (tres decisiones: calcular el próximo momento exacto de apertura en los mensajes; aprovechar para pasar también las horas de tienda a formato 12h; arreglar de paso el cierre a medianoche exacta).

**Esquema** (`20260909_tiendas_dias_cerrado.sql`): `tiendas.dias_cerrado smallint[] not null default '{}'` + CHECK (valores 0–6, domingo=0). Vacío = abierta todos los días → cero cambios para las tiendas existentes.

**`businessHours.ts`:**
- `weekdayInMandalo(now)` — día 0–6 en zona horaria de México (ancla a mediodía UTC para no correrse de día).
- `describeProximaApertura(...)` — texto "abre hoy a las 7pm" / "abre mañana a las 7pm" / "abre el martes a las 7pm": recorre los próximos 7 días buscando el primer día de operación, y para hoy checa si ya pasó la hora de apertura. Todo en 12h.
- `checkTiendaSchedule` recibe `diasCerrado?: number[]`. El resultado "cerrada" ahora carga `closedReason: "hora" | "dia"`, `diasCerrado`, y un campo listo `abreTexto` (= `describeProximaApertura`), así los mensajes no recalculan.
- Fix de medianoche: `"00:00"` como hora de cierre se interpreta como fin del día (1440), no como "cruza a las 12am" — antes el instante exacto de medianoche se comportaba raro.
- `formatHour12` ahora se apoya en `parseHourToMinutes`, así tolera los mismos formatos de entrada ("8", "08:00", "20:00", "8 pm"…).

**Mensajes** — los 4 lugares que decían "abre a las HH:MM" (lista de tiendas cerradas que ve la IA, las dos ramas de tienda en `describeWhyWaiting`, y la instrucción de BLOQUE 4 en `mandaloPrompt.ts`) pasan a usar `schedule.abreTexto`. **Cambio visible también en tiendas cerradas SIN día de descanso**: de `"abre a las 08:00"` (24h, ambiguo si ya cerró) a `"abre mañana a las 8am"` (12h, correcto). Las ramas de **Mándalo** en `describeWhyWaiting` no se tocaron (siguen con "Por ahora operamos de 3pm a 9pm…").

**Types/selects** — `dias_cerrado` agregado a los 3 selects (`getLLMResponse`, `TIENDA_RESOLUTION_SELECT`, `getPedidoById`) y sus types. `TiendaResolution` cerrada se simplificó (ya no cargaba `horaApertura`/`horaCierre` — nadie los leía).

**Worker** (`scheduledDispatchWorker.ts`): solo pasa `diasCerrado`. Sin cambios de lógica — un pedido hecho un lunes espera solo hasta el martes 7pm; el tope de 48h no cambia.

Compila limpio (`tsc --noEmit`, `eslint`, `next build`). Verificado con casos de prueba directos (lunes cerrado → "abre mañana a las 7pm"; martes 8pm → abierta; medianoche exacta → cerrada; etc.).

**Caso límite documentado, no bloquea:** una tienda con horario que cruce medianoche Y día cerrado (ej. hipotética "10pm–4am cerrada lunes") tiene ambigüedad en "¿la 1am del martes es la sesión del lunes?". Regla simple: el chequeo de día usa el día de pared actual. No aplica a la tienda real (7pm–12am no cruza con el fix de medianoche).

**Pendiente:**
- Víctor corre `supabase/migrations/20260909_tiendas_dias_cerrado.sql`.
- Falta el `INSERT` de la tienda nueva (nombre, teléfono, dirección, `hora_apertura`/`hora_cierre`, categoría, `dias_cerrado = '{1}'`) — pendiente de que Víctor dé los datos.
- Opcional: `CLAUDE.md` Sección 4 (`tiendas`) y Sección 8 ("Tienda fuera de horario") podrían mencionar `dias_cerrado` — decisión de Víctor, no lo toqué.
- Prueba en vivo: pedir un lunes de la tienda que cierra lunes, confirmar que se programa para el martes.

## ⚪ No construido todavía (fuera del punchlist del brief)

- **Comando explícito de "cambio de repartidor"** (nombre exacto pendiente de definir, CLAUDE.md Sección 14) — infraestructura reservada (ver nota arriba), falta el comando en sí.
- **Multi-tienda real / recargo de `servicio_repartidor` por tienda adicional** — deliberadamente no construido, ver punto 14 arriba.
- **Radio de cobertura definitivo** — el valor de 1.5km sigue provisional.
- **Catálogo por tienda (`productos_tienda`)** — tabla definitiva ya creada y con datos (Fase 1), pero el bot nunca la consulta; siempre usa inferencia genérica de IA para productos (CLAUDE.md Sección 4). Confirmado en la auditoría de tablas del 2026-09-07.

## Cómo mantener esto al día

Cuando termines un ciclo de trabajo (una fase, un fix, una feature), actualiza este archivo antes de cerrar la sesión: mueve el ítem a "Completo" o bórralo de "No construido", y anota cualquier bug nuevo que hayas descubierto en el camino. Si el cambio es de arquitectura/reglas de negocio (no de estado operativo), va en `CLAUDE.md`, no aquí.
