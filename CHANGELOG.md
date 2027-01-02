# Changelog

## 1.3.0 — Cursor sobre objetos seleccionables
- **Cursor**: sobre un trazado u objeto seleccionable, la flecha muestra un punto en su muesca inferior (Selección y Selección directa).

## 1.2.11 — Arrastre fluido de calcos y recortes
- **Selección**: mover un calco u otro objeto con miles de trazados ya no congela la interfaz; durante el arrastre se desplaza una imagen del objeto y al soltar se redibuja.
- **Paneles y cuadro delimitador**: dejan de recalcularse objeto por objeto en cada movimiento.
- **Máscara de recorte**: usar un grupo o un grupo de recorte como máscara ya no deja la forma en blanco; recorta con su contorno.
- **Apariencia**: sobre el indicador de color el cursor es la flecha, no la mano.
- **Selección por marco**: ya no selecciona un recorte al pasar por la parte que la máscara oculta.
- **Cursor**: se quitó el resaltado del contorno al pasar sobre un objeto.

## 1.2.10 — Alineación de texto y ajuste al duplicar
- **Selección › Alt+arrastrar**: la copia se ajusta también a los nodos del original y el cursor se vuelve blanco sobre ellos.
- **Texto › Alineación**: cambiar la alineación de un texto de punto ya no mueve el objeto; las líneas se alinean dentro de su caja.

## 1.2.9 — Trazados compuestos y centro de rotación
- **Rotar, Reflejar y Escala**: el centro se puede arrastrar, y se ajusta a nodos, guías y guías inteligentes. Sin centro fijado, una forma asimétrica ya no se desplaza mientras gira.
- **Pluma**: en un trazado compuesto seleccionado, el clic sobre un segmento o un nodo vuelve a añadir o eliminar el ancla. Antes empezaba un trazado nuevo encima.
- **Tijeras y «Cortar en ancla»**: funcionan también en trazados compuestos; las partes cortadas siguen dentro del compuesto.
- **Eliminar punto de ancla**: quitar nodos de una parte de un trazado compuesto ya no borra el compuesto entero.

## 1.2.8 — Lint y tipos sin errores
- **Mantenimiento**: corregidos los errores de lint y de tipos que detenían la integración continua. Sin cambios visibles en la aplicación.

## 1.2.7 — Espacio en los diálogos y campos alineados
- **Propiedades › Apariencia**: los campos de grosor y opacidad quedan juntos a sus botones, alineados a la izquierda.
- **Diálogos**: la barra espaciadora pulsa el botón que tiene el foco. Antes se reservaba siempre para la herramienta Mano, también con un diálogo abierto.

## 1.2.6 — Exportación fiel de trazos, Inclinar y Extensión de sombras
- **Exportar e imprimir**: los trazos de objetos escalados salen con el grosor que se ve en el lienzo (PDF, SVG, PNG e impresión). Antes se reducían o ampliaban con la escala del objeto; un borde de 6 pt en un logo al 16 % salía de 1 pt. Al abrir un SVG con objetos escalados, el grosor del trazo se toma también como medida de la página.
- **Relleno y trazo**: el cuadradito de «por defecto» ahora muestra el **último color usado** y al hacer clic pinta con él el relleno o trazo activo. Los colores por defecto siguen en la tecla **D**.
- **Sombra paralela y Resplandor exterior**: nuevo parámetro **Extensión** (como el *spread* de CSS), que engorda la silueta antes del desenfoque.
- **Transformación libre**: la caja que dejan la perspectiva, la distorsión libre y la inclinación se conserva mientras sigas en la herramienta; vuelve a ser rectangular al salir de ella.
- **Transformación libre › Inclinar** (nuevo, quinto botón): arrastrar un lado superior o inferior inclina en horizontal; uno lateral, en vertical.
- **Texto**: el doble clic en el círculo a la derecha de un texto vuelve a convertirlo entre texto de punto y de área. Antes, el primer clic seleccionaba lo que había detrás.
- **Efectos en objetos escalados**: el desplazamiento y el desenfoque de sombras, resplandores y desenfoque gaussiano son ahora medidas reales de la página, como el grosor del trazo. Antes se reducían o ampliaban con la escala del objeto. La sombra incluye el trazo con su grosor completo. «Escalar trazos y efectos» los escala. En documentos ya guardados con objetos escalados, las sombras cambian de tamaño.
- **Grupos**: la sombra paralela o el resplandor de un grupo entero se proyecta una sola vez y por debajo de todo (contenido y trazo). Antes, si quedaba por encima de «Contenido», oscurecía el propio grupo.
- **Modificadores**: al volver a abrir un efecto aplicado a un relleno o a un trazo (por ejemplo, una sombra bajo el Trazo) el diálogo muestra sus valores; antes cargaba los valores por defecto y los escribía encima de los tuyos.

## 1.2.5 — Contornear trazo sin hendiduras y lienzo sin franjas
- **Lienzo**: al desplazarte o alejar el zoom en documentos pesados ya no queda una franja vacía en el borde mientras dura el gesto; lo que entra en pantalla se pinta al momento.
- **Contornear trazo y Desplazar trazado**: las esquinas redondeadas ya no salen con bultos ni hendiduras donde el arco se une a los lados rectos; el reajuste a Béziers conserva los arcos.

## 1.2.4 — Prefijo de exportación por Espacio
- **Exportar**: el prefijo de los nombres de archivo es ahora **por Espacio**: con varios Espacios en la exportación, cada uno tiene su propio campo (los que lo dejan vacío se nombran «Documento-Espacio-Mesa»). El prefijo único guardado en versiones anteriores no se conserva.

## 1.2.3 — Impresión sin costuras, ajuste a punto y cursores de Illustrator
- **Imprimir (Windows)**: la impresión directa envía a la impresora el mismo PDF que escribe Exportar (con SumatraPDF, vía `pdf-to-printer`), no el que Chromium hace desde el SVG. Antes, dos formas que se tocaban mostraban una línea clara en la costura.
- **Ajustar a punto**: al arrastrar un objeto con Selección, o un nodo (o un objeto agarrado por un nodo, como con Ctrl) con Selección directa, el cursor se vuelve blanco sobre un nodo de otro objeto y el punto agarrado queda exactamente allí, aunque las guías inteligentes estén desactivadas (con ellas activas se sigue mostrando la etiqueta «ancla»). Mayús lo desactiva. También cuentan los nodos de las máscaras de recorte, y un objeto nunca se ajusta a sus propias esquinas de origen.
- **Cursores**: Selección usa la punta de flecha negra con borde blanco y Selección directa la blanca con borde negro, copiadas píxel a píxel de las de Illustrator. En Selección directa, sobre un nodo lleva un cuadradito.
- **Selección**: si sueltas Ctrl a mitad de un arrastre por un nodo, el cursor vuelve a la flecha de Selección y el objeto sigue moviéndose desde ese nodo.
- **Selección directa**: con un grupo de recorte seleccionado solo se dibujan los nodos de la máscara; los del contenido aparecen al pasar el cursor por el objeto (como en Illustrator).
- **Rendimiento**: arrastrar un objeto agarrándolo por un nodo, cuando todos sus nodos están elegidos, lo traslada con una sola transformación en vez de reescribir los nodos de cada trazado en cada movimiento. Mucho más fluido en patrones grandes.
- **Copiar con Alt**: Alt + arrastrar un grupo de recorte con todos los nodos elegidos duplica el grupo. Antes clonaba cada trazado de su interior: las copias quedaban bajo la máscara, recortadas e invisibles, pero seleccionadas.

## 1.2.2 — Restablecer cuadro delimitador en el clic derecho
- **Menú contextual**: el clic derecho sobre el lienzo incluye **Restablecer cuadro delimitador**, con el mismo comportamiento que Objeto › Transformar.

## 1.2.1 — Esquinas redondeadas al redimensionar
- **Rectángulos**: al redimensionar, la escala pasa al ancho y alto y las esquinas redondeadas siguen siendo circulares (antes se estiraban en elipses y deformaban los tiradores).
- **Polígonos y estrellas**: una escala uniforme pasa al radio; un estiramiento no uniforme los convierte en trazado con esquinas circulares editables. Los trazados con esquinas redondeadas también conservan su forma al escalar.
- **Restablecer cuadro delimitador** funciona con rectángulos: con giros de 90° siguen siendo rectángulos editables; con otros ángulos pasan a trazado.

## 1.2.0 — Mover…, mesa activa al hacer clic
- **Mover…**: con una selección, Enter abre el diálogo Mover como en Illustrator (Posición con Horizontal, Vertical, Distancia y Ángulo con dial; Rotación; Opciones; Previsualizar, Duplicar con copias, Copiar, Cancelar y Aceptar). Antes abría un diálogo combinado de transformación.
- **Mover…**: corregidas las copias con un número par, el ángulo con distancia 0 y el cierre inmediato del diálogo al abrirlo con Enter.
- **Mesas**: un clic sobre una mesa la activa con cualquier herramienta, no solo con la herramienta Mesas de trabajo.
- **Selección**: el cursor de los tiradores sigue el giro del cuadro al redimensionar, y las guías inteligentes funcionan en objetos girados 90°, 180° o 270°.

## 1.1.1 — Impresora recordada, progreso de actualización
- **Imprimir**: el diálogo recuerda la última impresora (o «Guardar como PDF») elegida, en cualquier documento y entre sesiones.
- **Barra de estado**: mientras se descarga una actualización se muestra una barra de progreso con el porcentaje.
- **Formas**: las herramientas de formas muestran las guías inteligentes al pasar el cursor, como la pluma.

## 1.1.0 — Mesas de Illustrator, prefijo al exportar
- **Exportar con prefijo**: campo «Prefijo» en Exportar como… y Exportar para pantallas…; los archivos se llaman `[prefijo][nombre de mesa]` (sin prefijo, `Documento-Mesa` como antes). Se recuerda entre sesiones.
- **Aviso antes de reemplazar**: al exportar a una carpeta se comprueba qué archivos ya existen y se muestra la lista (máximo 30, luego «N archivos más») para confirmar o cancelar.
- **Anclas de formas vivas**: los campos X/Y de la barra de control y las flechas del teclado (Mayús = 10) ya funcionan sobre las anclas de un rectángulo, elipse, etc.; la forma pasa a trazado en el mismo paso de historial (si se mueven todas sus anclas, la forma se desplaza y sigue viva).
- **EPS/AI de Illustrator con varias mesas de trabajo**: al abrirlos se crean todas las mesas, cada una con su nombre, tamaño y posición (antes solo se usaba el tamaño de la página). Los objetos fuera de las mesas se conservan en su sitio.
- **Arreglo de la lectura de datos nativos de Illustrator**: el decodificador ASCII85 reservaba poco espacio cuando el flujo contenía `z` (cuatro ceros en un carácter) y truncaba los últimos bytes, con lo que la descompresión Zstandard fallaba en silencio y se perdía la información de las mesas.

## 1.0.1 — Abrir archivos desde el sistema
- **Doble clic en un `.vict`** (asociación de archivos) abre el documento en Victoria, también cuando ya está en ejecución (se añade como pestaña).
- **Arrastrar y soltar**: un `.vict`, `.eps` o `.ai` soltado en la bienvenida, las pestañas o cualquier panel se abre como pestaña; el lienzo sigue colocando solo imágenes.

## 1.0.0 — Primera versión mayor
- **Texto distorsionado editable**: la distorsión libre y la perspectiva convierten el texto en un grupo que recuerda su origen y se edita desde un diálogo; «Quitar distorsión» devuelve el texto vivo.
- **Arreglo de cuadrados al abrir archivos**: el resultado de los modificadores calculado mientras cargaban las fuentes ya no se queda guardado.
- **Mesas de trabajo**: Nueva y Eliminar pasan a íconos y se añade «Invertir alto y ancho» junto a las medidas.
- **Paneles**: Carácter y Párrafo muestran solo la indicación cuando no hay texto; la columna de paneles arranca bajo la barra de título.
- **Pantalla de inicio**: combo de Unidades recordado entre sesiones; los documentos nuevos nacen con esa unidad.
- **Modo aislado**: lo pegado o colocado dentro de un grupo (o recorte) aislado entra en él.
- Además: aislar muestra solo los objetos aislados, orientación de impresión horizontal, decimales con punto y Enter acepta diálogos, apertura de EPS grandes unas 5 veces más rápida.

## 0.3.3 — Arreglo del CI
- La comprobación de tipos del CI vuelve a pasar: las pruebas de `core` que usan APIs de Node (`Buffer`, `node:zlib`) ya no entran en la configuración web, y una prueba del selector de color estrecha el tipo antes de leer `appearance`.

## 0.3.2 — Sombras y desenfoques en PDF, menú de mesas
- **Panel Mesas de trabajo**: Duplicar, Enviar a un Espacio y los ajustes a ilustración/selección pasan a un menú contextual (clic derecho sobre una mesa, que además la activa). En la barra inferior queda el botón de alternancia global «Mover/copiar ilustración con la mesa», con el mismo aspecto que en la barra de control.
- **Exportar a PDF** conserva ahora las sombras, resplandores y desenfoques: se convierten en imágenes transparentes (resolución elegible en el diálogo, 150 ppp por defecto; mismo filtro que el SVG) colocadas en su sitio, y el objeto sigue encima como vector. Antes se omitían con un aviso. `writePdf` recibe un `rasterizeEffect` opcional del anfitrión; sin él, se mantiene el aviso.

## 0.3.1 — Mesas de trabajo: arrastrar al final
- **Panel Mesas de trabajo**: se quitan los botones de subir y bajar; el orden se cambia arrastrando las filas, y ahora también se puede soltar en el espacio vacío bajo la lista para mandar la mesa al final. La fila que se arrastra se atenúa.

## 0.3.0 — Semitono, EPS de Illustrator y selector de color
- **Diálogos: se enfoca siempre el primer control activo** (por ejemplo «Horizontal» en Transformar → Mover), con el texto de un campo numérico seleccionado, listo para escribir. Vale para todos los diálogos que usan la cabecera común; el selector de color, que es un popover, no roba el foco.
- **Selector de color con dos pestañas, «Color» y «Muestras»**: la segunda muestra el color actual, las muestras del documento (con selector de grupo cuando hay varios) y los colores recientes; un clic toma el color en vivo. Se abre en la última pestaña usada y sirve también en los campos de color de los modificadores.
- **Semitono: los puntos ya no se deforman** cuando se redimensiona el objeto (antes salían como elipses): se calculan en el espacio de la página y mantienen su radio y separación; al estirar el objeto cambia la cantidad de puntos, no su forma.
- **Un solo selector de color**: el color de los modificadores (Sombra, Resplandor…) y el color del lienzo en las propiedades del Espacio usaban el selector nativo del navegador; ahora abren el mismo selector de Victoria (nuevo componente `ColorField`), por encima de los diálogos, con cambios en vivo y «Agregar a Muestras».
- **Selector de color: botón «Agregar a Muestras»** que añade el color que se edita a las muestras del documento sin cerrar el selector. Cancelar deshace el color pero conserva las muestras añadidas.
- **Contornear trazo** en trazados compuestos con subtrazados abiertos y cerrados que se cruzan (por ejemplo una malla «low-poly»): ya no quedan caras rellenas de negro ni trozos de banda que faltan. Cada contorno se resuelve por separado y luego se unen todas las regiones; probado con la geometría real del documento (240 de 240 puntos sobre las líneas rellenos y ninguna cara rellena).
- **Pluma: el nodo existente se resalta** al pasar por encima (de cualquier objeto visible, esté seleccionado o no); un clic coloca un ancla nueva justo encima sin seleccionar ni tocar el objeto. Con el nodo resaltado ya no aparecen las guías de alineación.
- **EPS de Illustrator: la mesa de trabajo conserva su tamaño y la ilustración su posición.** Se leen los datos nativos que Illustrator guarda dentro del EPS (Zstandard; nuevo decodificador `core/io/zstd.ts`, sin dependencias). Antes la mesa tomaba el rectángulo de la ilustración.
- **EPS de Illustrator: se recuperan los trazados sin relleno ni trazo** (por ejemplo los contornos de plantilla de una camiseta), que el PostScript no dibuja pero los datos nativos sí guardan. Se ven en modo contorno o al seleccionarlos.
- **Abrir EPS de Illustrator con degradados**: el lector entiende los `shfill` axiales y radiales (muestras ASCII85, `level3{…}if`) y los importa como relleno degradado; antes las cadenas ASCII85 desordenaban el resto del archivo y avisaba «operadores no admitidos». Los fuentes incrustados ya no se ejecutan. El texto sigue sin leerse (aviso «texto»).
- **Modificador › Convertir en forma › Semitono (degradado de puntos)**: convierte el relleno en una rejilla de puntos cuyo tamaño crece a lo largo de una rampa (lineal con ángulo, o radial desde el centro). Parámetros propios: rejilla (tresbolillo o cuadrada), separación, ángulo de la rejilla, ángulo/perfil de la rampa, inicio y fin (%), radio al inicio y al final, y si el punto debe caer entero dentro del contorno. Para que el color siga al degradado, pinta el relleno con el mismo degradado. Tope de 20 000 puntos (la separación crece si se supera). Nuevo ícono `halftone`.

## 0.2.3 — Transparencia de degradados en PDF
- **Exportar a PDF** conserva ahora la transparencia de los degradados (rellenos y trazos, lineales y radiales) mediante máscaras suaves; antes el degradado salía sólido. Se quita el aviso correspondiente.
- Diálogo «Exportar como…»: la opción «Todas las mesas en un solo PDF» solo aparece cuando el alcance incluye varias mesas, y las casillas llevan más separación.

## 0.2.2 — Enviar mesas a otro Espacio
- **Mesas de trabajo › Enviar a un Espacio…**: nuevo botón en el panel con «Mover a Espacio» y «Copiar a Espacio» (cualquier otro Espacio o uno nuevo). Lleva también la ilustración de la mesa si «Mover/copiar ilustración con la mesa» está activo. Un solo paso de deshacer; el último tablero de un Espacio no se puede mover.
- Diálogo de modificadores: todos los campos (números y opciones) tienen el mismo ancho y las filas llevan separación.

## 0.2.1 — Apariencia de grupos y selección directa
- **Un grupo tiene relleno y trazo propios**, como en Illustrator: nace sin ellos; los que se añaden en Apariencia se pintan sobre la silueta unida de su contenido (también en SVG, PDF e impresión) y los hijos conservan su apariencia. La fila **Contenido** marca qué se pinta detrás del contenido y qué delante, y se arrastra como las demás. Antes, las filas Relleno y Trazo de un grupo eran decorativas: no se dibujaban.
- Añadir un relleno o trazo con un grupo seleccionado lo añade al grupo (antes se aplicaba a cada hijo sin aparecer en la lista). Los paneles Relleno y Trazo siguen cambiando los hijos.
- Se quita la zona «Todo el objeto» de la lista de Apariencia; los modificadores de objeto se listan al final y se arrastran al espacio libre para aplicarlos a todo.
- Formato de archivo 3: al abrir un archivo anterior se descartan el relleno y el trazo que cada grupo llevaba sin pintarse (los grupos con Buscatrazos en vivo se respetan).
- **Corrección**: mover un objeto dentro de un grupo girado, reflejado o escalado (por ejemplo al entrar en un grupo girado 180°) lo desplazaba al revés o con otra escala. Mover, duplicar con Alt, alinear, distribuir y las demás transformaciones usan ahora el espacio del grupo.
- **Selección con Ctrl**: al soltar Ctrl (selección directa temporal) las anclas dejan de estar seleccionadas y de pintarse; los objetos siguen seleccionados. Si se suelta Ctrl a mitad de un arrastre, se limpian al soltar el ratón.
- **Alt en la selección directa**: al arrastrar un objeto por un ancla con todas sus anclas seleccionadas (por ejemplo con Ctrl desde la herramienta Selección), pulsar Alt, incluso a mitad del arrastre, deja el original y arrastra una copia; soltar Alt la deshace. Con solo algunas anclas seleccionadas no copia.
- **Limitaciones conocidas**: los grupos de recorte (máscara) no tienen aún relleno y trazo propios; el modo Contorno no dibuja la silueta del grupo; no se ha comprobado a mano en la aplicación ni corrido `pnpm test` completo (Vitest no arrancaba en este entorno: se validaron las pruebas con un ejecutor propio).

## 0.2.0 — Buscatrazos compuestos, objetos sin pintura y memoria de exportación
- **Buscatrazos › Unir** deja un solo trazado compuesto cuando el resultado tiene partes separadas (antes quedaba un objeto por cada parte). Menos Frente, Intersecar, Excluir y Menos Fondo hacen lo mismo cuando alguna entrada ya era un trazado compuesto.
- **Mesa de trabajo**: pulsar Alt a mitad del arrastre también duplica la mesa (la original vuelve a su sitio y se arrastra la copia, con su contenido si «Mover con contenido» está activo).
- **Objetos sin relleno ni trazo**: se resaltan al pasar el cursor por su trazado y se pueden seleccionar con un clic, aunque haya algo pintado encima. Con varios objetos seleccionados, un clic en uno de ellos (también en el interior de uno invisible) lo convierte en objeto clave de la alineación, y el hover de los seleccionados se dibuja más grueso y en el color de acento.
- **Exportar** recuerda los últimos valores (formato, qué exportar, resolución, fondo, sangrado, calidad JPG, formatos de «Exportar para pantallas», etc.); se guardan al pulsar Exportar, en las preferencias de usuario.
- `CLAUDE.md`: las respuestas de Claude al usuario son siempre en español.
- **Limitaciones conocidas**: ninguna prueba cubre aún Unir con formas separadas; cualquier trazado sin apariencia (no solo los invisibles a propósito) se resalta y se puede clicar por su borde.

## 0.1.10 — Selección directa con Ctrl
- Con la herramienta Selección, al mantener Ctrl (selección directa temporal) quedan seleccionadas todas las anclas de los objetos seleccionados.

## 0.1.9 — Actualizaciones automáticas y modo SVG
- **Victoria se actualiza sola** (instalador de Windows y AppImage de Linux): busca una versión nueva poco después de iniciar, la descarga en segundo plano y ofrece *Reiniciar ahora* o instalarla al cerrar. Reiniciar sigue el cierre normal, así que antes pregunta por los cambios sin guardar. La versión portátil, el `.deb` y el `.rpm` no se actualizan solos.
- **Ayuda › Buscar actualizaciones…** busca a demanda y siempre responde. Preferencias › Archivos: «Buscar actualizaciones al iniciar» (activa por defecto).
- Los Releases incluyen ahora `latest.yml`, `latest-linux.yml` y los `.blockmap`, que las copias instaladas necesitan para ver la versión nueva. Dependencia nueva: `electron-updater`.
- **Limitaciones conocidas**: la primera versión con esta función no puede actualizarse desde una anterior (hay que instalarla a mano una vez); los instaladores siguen sin firmar, así que no se verifica al editor; no se ha probado la actualización de punta a punta con un Release real.

- **Editar un SVG en su propio archivo**: al abrir un `.svg` sin nada que Victoria no pueda representar, el documento conserva su ruta y **Guardar** reescribe el SVG (antes siempre se importaba a un documento nuevo). Si el SVG usa algo no soportado (máscaras, filtros, motivos, `<textPath>`, texto con letras sueltas o giradas…) se abre como antes, como copia, con un aviso que lo explica, y el archivo no se toca.
- **Lo que un SVG no puede guardar se bloquea con su motivo**: modificadores vivos, Mezcla, sombras, resplandores y desenfoque, trazos interiores/exteriores, perfiles de ancho, flechas, esquinas vivas, Calco vivo, varios rellenos o trazos por objeto, rellenos ocultos, texto de área y en trazado, y más de una mesa o Espacio. Un validador en la sesión (`DocumentSession.setGuard`, `svgGuard`) rechaza cualquier comando que lo añada y la barra de estado dice por qué; la barra de herramientas y los menús muestran desactivado, con tooltip, lo más visible. La herramienta Texto crea solo texto de punto.
- **Guardar como documento Victoria…** convierte el documento en `.vict` con todas las funciones y deja el SVG original intacto. **Guardar el texto como contornos** (Archivo, solo en SVG) guarda ese archivo con el texto en curvas. Antes del primer guardado de cada sesión se avisa de lo que la reescritura pierde (identificadores, clases, comentarios, metadatos, orden del XML); se puede desactivar en Preferencias.
- **Exportación semántica**: `writeSvg` con `structure: 'semantic'` escribe `<g>`, `<rect>`, `<circle>` y `<ellipse>` en lugar de curvas, y el texto de punto como `<text>` (`liveText`). Exportar, PNG, PDF e impresión no cambian. El importador lee ahora `letter-spacing`, subrayado, tachado, posiciones de línea, interlineado y alineación del texto, y avisa (código `text-layout`) de lo que antes ignoraba en silencio.
- **Limitaciones conocidas**: las capas no se escriben como `<g>`; el autoguardado de un documento SVG se recupera como documento Victoria sin archivo asociado; el interlineado leído de SVG de otros programas con tamaños mezclados en una línea puede diferir ligeramente.

## 0.1.8 — Impresión y exportación fieles
- **Imágenes en SVG, vista previa de impresión e impresión**: las imágenes se dibujaban a su tamaño natural en píxeles (ampliadas y recortadas) porque el SVG las colocaba con `<use width height>` sobre un `<image>` sin tamaño; ahora van dentro de un `<symbol>` que se estira a la caja del objeto. Los SVG exportados antes con imágenes tienen el defecto: conviene volver a exportarlos.
- **Trazado de recorte**: su relleno y su trazo se dibujan también en SVG, impresión, vista previa y PDF (detrás y encima del contenido, como en el lienzo). Un trazado de recorte nuevo empieza sin relleno ni trazo, como en Illustrator; en documentos anteriores, una máscara con relleno o trazo por defecto ahora se ve y se quita seleccionándola con el grupo aislado.

## 0.1.7 — Pestañas de documento
- La marca de documento modificado de la pestaña siempre ocupa su sitio (solo cambia su alfa), de modo que el nombre ya no se parte en dos líneas al aparecer. El nombre de la pestaña nunca se corta: la pestaña crece hasta mostrarlo entero.

## 0.1.6 — Corrección de CI
- La prueba e2e que lista la API que el preload expone al renderer incluye las funciones nuevas de 0.1.5 (`showInFolder`, `pathForFile`); sin ellas el CI de 0.1.5 fallaba en Windows y Linux. Sin cambios en la aplicación.

## 0.1.5 — Desplazar trazado, recorte y vínculos de imagen
- **Desplazar trazado**: ya no deja puntas ni astillas en zonas cóncavas o estrechas (los lazos del contorno que quedaban más cerca del original que el desplazamiento se descartan, igual que los restos diminutos); el ajuste a Béziers ya no redondea esquinas vivas (`fitPolygon` también detecta esquinas por longitud de arista y, si el ajuste se aleja del polígono, conserva el polígono).
- **Trazado de recorte**: con el grupo de recorte aislado se puede seleccionar por su contorno y darle relleno y trazo; el relleno se pinta detrás del contenido y el trazo encima.
- **Atajos**: Traer al frente es Mayús+Ctrl+8 y Enviar al fondo Mayús+Ctrl+9. Los atajos con Mayús y un dígito no respondían (con Mayús `event.key` es el símbolo): ahora los dígitos se comparan también por tecla física.
- **Diseño**: la barra de herramientas empieza bajo la barra de menú y la barra de control queda a su derecha.
- **Paneles flotantes**: cada panel recuerda su tamaño y se conserva al reiniciar (antes era uno solo, solo en memoria).
- **Archivo › Ir a la carpeta del archivo** y la misma opción en el clic derecho de la pestaña.
- **Imágenes vinculadas**: arrastrar y soltar respeta «Colocar imágenes vinculadas» (se pasa la ruta real del archivo); una imagen vinculada o con el vínculo roto seleccionada muestra las diagonales de su marco; el clic derecho ofrece Incrustar, Reubicar o Desincrustar.
- **Calco de imagen**: cada forma resultante es un trazado simple; solo las formas con agujeros son trazados compuestos.

## 0.1.4 — Aislamiento, subtrazados y anclas
- **Aislar cualquier objeto**: doble clic con la herramienta Selección sobre un trazado, trazado compuesto o forma viva lo aísla, como en Illustrator (antes solo los grupos); el resto se atenúa y no se puede seleccionar. En aislamiento, Selección directa y Lazo solo revelan, toman y enmarcan anclas del objeto aislado. El botón «Aislar objeto» (barra de control y Propiedades) vale para cualquier objeto que no sea texto.
- **Barra de aislamiento flotante**: flota sobre el lienzo, en la esquina superior izquierda junto a las reglas, en lugar de ocupar una franja propia.
- **Subtrazados como objetos**: en un trazado compuesto aislado, la herramienta Selección elige cada subtrazado como si fuera un objeto independiente (clic, Mayús+clic, marco) y lo mueve, escala, rota o desplaza con flechas por separado; Alt+arrastrar los duplica dentro del mismo compuesto. Reflejar (botones del panel Transformar, diálogo y herramienta), rotar, escalar, Ctrl+D y los campos X/Y/An/Al actúan solo sobre los subtrazados elegidos.
- **Selección directa**: al pasar sobre un ancla de cualquier trazado visible (seleccionado o no) se dibuja un cuadro algo mayor y un clic la selecciona directamente (antes, en un trazado sin seleccionar, hacía falta un segundo clic).
- **Ajuste de anclas**: un ancla (o manejador) a menos de 4 px de pantalla de otra ancla cae exactamente sobre ella (antes se alineaba eje por eje y podía quedarse al lado). El ancla arrastrada se pega también a los segmentos de su propio trazado que no se mueven y a los de los otros subtrazados de un trazado compuesto, como en Illustrator; y las anclas de esos otros subtrazados ahora atraen. `snapToSegments` en `core/snap/snap.ts`.
- **Unir (Ctrl+J) en trazados compuestos**: no hacía nada con extremos de subtrazados; ahora une dos subtrazados dentro del compuesto (o uno con otro trazado) y cierra un subtrazado si se eligen sus dos extremos.
- **Creador de formas**: una esquina unida al resto de un rectángulo solo por el punto de tangencia de un círculo se resaltaba (y se unía) aunque el cursor no pasara por ella. Ahora un contorno que se toca a sí mismo en un punto se parte en regiones separadas (`splitPinchedContour` en `core/geometry/pinch.ts`); lo mismo en Buscatrazos › Dividir.
- **Objeto › Transformar › Restablecer cuadro delimitador** (como Illustrator): la caja de un objeto girado vuelve a quedar alineada con la página sin mover ni cambiar el objeto. Trazados, trazados compuestos, grupos y líneas; un paso de deshacer. Ícono nuevo `reset-bbox`.
- **Formas vivas con Selección directa**: arrastrar todas las anclas de una forma viva la mueve entera sin pedir convertirla; el aviso solo aparece si se mueven algunas. Las **líneas** se convierten en trazado sin preguntar al mover uno de sus extremos.
- **Redondeo de esquinas**: en un rectángulo vivo con anclas seleccionadas, solo las esquinas de esas anclas muestran su control de redondeo y solo esas se redondean (Alt, solo la arrastrada).

## 0.1.3 — Recientes, unir trazados y ajustes de paneles
- **Archivo › Abrir recientes** decía siempre «Sin documentos recientes» (era una entrada fija). Ahora muestra la misma lista que la pantalla de inicio, leída de nuevo cada vez que se abre el menú Archivo, y abre el documento elegido; si dos documentos se llaman igual, cada uno lleva el nombre de su carpeta.
- **Pantalla de inicio**: bajo el nombre de cada documento reciente se muestra la ruta del archivo (cortada con «…» si no cabe; el tooltip la tiene entera).
- **Objeto › Unir (Ctrl+J)** con dos anclas de trazados distintos (o con varios trazados abiertos) ignoraba la transformación de cada trazado: al unir un trazado con una copia movida (Alt+arrastrar), las anclas de la copia caían sobre el original y parecía que uno de los dos desaparecía. Ahora las anclas del otro trazado se pasan al marco del que se queda (`anchorsInFrame` en `core/geometry/anchors.ts`) y los extremos más cercanos se miden en la página. Lo mismo al terminar un trazo de lápiz sobre otro trazado.
- **Elipse**: los controles de ángulo (sector) estaban sobre su contorno; a 0° coincidían con el tirador lateral derecho de la caja delimitadora y, al intentar redimensionar, se cambiaba el ángulo. Ahora cuelgan 18 px por fuera, unidos al contorno por un trazo corto, y el tirador de tamaño queda libre.
- **Panel Mesas de trabajo**: selector de **Unidades** (px, mm, cm, pt, in) arriba, que cambia las unidades del documento como el de Propiedades; un paso de deshacer.
- **Panel Alineación**: el selector **Alinear a** y «Usar límites de previsualización» están bajo el título **Alinear objetos**, encima de sus botones (antes en una sección propia al final).
- **CI**: la prueba e2e del clic sobre texto grande espera al repintado y a la barra de control, y hace clic sobre la tinta de una letra (fallaba a veces en Windows).

## 0.1.2 — Degradado: duplicar paradas con Alt, cursor y guías inteligentes
- **Alt+arrastrar** una parada de color (en la barra del panel Degradado o en el anotador de la herramienta Degradado) deja la original en su sitio y mueve una copia con el mismo color y opacidad, como Illustrator; Alt vale pulsado antes de empezar o durante el arrastre (la original vuelve a su sitio); un solo paso de deshacer. Arrastrar hacia abajo en el panel quita la copia. `dragGradientStop` en `core/model/gradient.ts`.
- Panel Degradado: tipo, ángulo y relación de aspecto comparten una fila, con los íconos de ángulo y de relación de aspecto fuera de su campo (antes el de relación de aspecto iba dentro).
- Los botones de solo ícono de los paneles son siempre cuadrados (22×22) y no se encogen en una fila llena; los paneles flotantes tienen un ancho mínimo de 270 px (antes 220), para que la fila del degradado quepa entera.
- Herramienta Degradado: el cursor cambia sobre el anotador: mano sobre lo que se puede arrastrar (paradas, puntos medios, extremo, relación de aspecto), mover sobre el origen, flecha con + sobre el eje; antes era siempre la cruz.
- Herramienta Degradado: el inicio de un degradado nuevo, el origen y el extremo del anotador reaccionan a las guías inteligentes (y a guías, cuadrícula y mesas) y muestran sus líneas; con Mayús el extremo se restringe a 45° sin ajustarse.
- CI: la prueba e2e del clic sobre texto grande ya no depende del tamaño de pantalla (fallaba en Ubuntu); xvfb corre a 1440×900.
- Al arrastrar una parada que pasa por encima de otra, se seguía moviendo la que quedaba en su índice anterior (la vecina): ahora la parada arrastrada es siempre la misma.

## 0.1.1 — CI en verde y fuente por defecto en Linux
- **Texto nuevo en Linux**: la familia inicial era siempre «Arial», que casi ningún Linux tiene, así que el texto nuevo se dibujaba (y exportaba) con glifos de caja. Al terminar de listar las fuentes del sistema, si la familia por defecto no está instalada se usa la primera disponible entre Arial, Helvetica, Liberation Sans, DejaVu Sans, Noto Sans, Segoe UI y Ubuntu.
- **Pruebas e2e al día**: barra de herramientas de 33 px, Selección como herramienta inicial, `openPrinterPreferences` en la API, Alt+rueda para el zoom (specs/03), el trazo se pica por su vector, barra de título de Windows a todo el ancho. Las suites que cuentan píxeles fijan el zoom al 100 % (los runners tienen pantallas de 1024×768) y las de texto esperan a la lista de fuentes. `E2E_SIZE=1024x728` reproduce la ventana de CI.
- **CI en Linux**: xvfb corre con un gestor de ventanas (openbox) para que maximizar funcione.

## Desagrupar y máscaras de recorte
- **Objeto › Desagrupar** queda deshabilitado cuando la selección no contiene grupos normales (por ejemplo, un grupo de recorte): una máscara de recorte se deshace con *Máscara de recorte › Liberar*.

## EPS de Illustrator 11+
- Abrir un EPS guardado por Illustrator reciente («AI11EPS», con los procedimientos `Adobe_AGM_*`) ya no falla con «stack underflow»: se ignoran su prólogo, su preparación y sus inyecciones, y se traducen los operadores cortos de Adobe (`np mo li cv cp clp f cmyk…`). El texto sigue sin leerse (aviso). Los errores de lectura ahora incluyen los últimos operadores ejecutados. Probado con un EPS real de 1,1 MB (74 trazados + 19 compuestos).

## Guías inteligentes al arrastrar anclas
- Con las guías inteligentes activas, arrastrar un ancla con Selección directa también se alinea con las **anclas** de otros objetos y con las anclas fijas de su propio trazado (antes solo con bordes y centros de otros objetos), y los **manejadores** se ajustan igual. Las líneas se muestran con la etiqueta «ancla». También se ajusta a **trazados** de otros objetos («trazado») y a la **intersección** de un trazado con la alineación ya encontrada («intersección»). Reglas en `specs/03-herramientas.md`.

## Mezcla
- **Objeto › Mezcla** (Crear Alt+Ctrl+B, Liberar Alt+Mayús+Ctrl+B, Expandir y Opciones de mezcla…): genera pasos intermedios entre dos o más trazados o formas, interpolando contorno (anclas y manejadores, igualando su número) y aspecto (colores, grosor, opacidad). Crear abre un modal con vista previa para elegir el número de pasos (Aceptar/Cancelar). El resultado es una mezcla viva (`GroupNode.blend`): al editar un objeto clave (mover, deformar, recolorear) los pasos se regeneran solos en el mismo paso de deshacer; los pasos no se pueden seleccionar ni editar por separado. Opción **Equidistantes**: el mismo hueco entre cada objeto generado y el siguiente. Pendiente: herramienta Mezcla (W) y mezcla por eje. Reglas en `specs/03-herramientas.md`.

## Trazado compuesto
- **Objeto › Trazado compuesto › Crear (Ctrl+8)** y **Liberar (Alt+Mayús+Ctrl+8)** ya funcionan (tenían menú y atajo pero ninguna acción). Crear junta los contornos de los objetos seleccionados en un solo objeto con el aspecto del de más atrás, en el lugar del de más arriba, con regla par-impar (lo que se solapa hace hueco); Liberar devuelve trazados separados con el aspecto del compuesto. Una entrada de historial cada uno. `makeCompoundPath` / `releaseCompoundPaths` en `core/commands/pathfinder.ts`.

## Guías inteligentes al redimensionar
- Con las guías inteligentes activas, escalar con los tiradores de la caja de selección (y la Transformación libre, que los reutiliza) ajusta el borde o la esquina arrastrados a guías, cuadrícula, mesas y a los bordes y centros de otros objetos, y dibuja las líneas con su etiqueta; solo en los ejes que mueve el tirador y solo con la caja sin girar. El tirador sigue al puntero por la distancia recorrida, así que el borde cae exactamente en lo que se ajusta. Lo mismo al redimensionar una mesa de trabajo (sin ajustarse a sus propios bordes). `snapDraggedEdges` en `tools/shared.ts`.

## Clic en el texto solo dentro de su caja
- El área de clic del texto eran sus cajas de línea (de ascendente a descendente), mucho mayores que la caja de selección que se dibuja (la tinta de los glifos): con texto grande se seleccionaba y arrastraba el texto al hacer clic lejos de su caja. Ahora las cajas de línea se recortan a la tinta, así que se pica donde se ve la caja, con el mismo margen de unos píxeles que un trazo para que el texto pequeño siga siendo fácil de clicar. El texto de área (marco) y el texto sobre trazado no cambian.

## Lista de fuentes sobre los paneles
- La lista del selector de fuentes (panel Carácter) se cortaba por el borde del panel que la contenía. Ahora se dibuja en el `body` con posición fija, por encima de todos los paneles y ventanas flotantes: se abre bajo el botón si cabe, si no hacia arriba, con la altura ajustada al espacio libre y dentro de la ventana; se cierra al desplazar el panel o al hacer clic fuera. En una ventana flotante ya no la cierra su propio clic fuera.

## Calcar con ajustes
- El botón **Calcar** del panel Propiedades es ahora un botón dividido: la flecha abre un menú con los 11 ajustes (Alta y Baja fidelidad, 3, 6 y 16 colores, Tonos de gris, Blanco y negro, Logotipo, Silueta, Arte lineal, Dibujo técnico). Elegir uno calca de inmediato con ese ajuste y lo deja como el que usa el botón (`tracePreset` en las preferencias, por defecto 16 colores); el ajuste sigue pudiéndose cambiar después en el selector «Ajuste» del calco vivo. Los menús abiertos desde un panel flotante ya no lo cierran.

## Carpeta recordada y SVG sin pintura
- **Última carpeta**: todos los diálogos de archivo (Abrir, Colocar imágenes, Guardar, Exportar, Exportar para pantallas y el PDF de impresión) empiezan donde terminó el anterior, también tras reiniciar (`last-folder.json` en la carpeta de datos). Guardar como de un documento que ya tiene archivo empieza en su propia carpeta. Si la carpeta ya no existe, vuelve a Documentos (Imágenes para colocar). Lógica en `main/lastDir.ts`.
- **SVG con formas sin pintura**: el importador descartaba las formas sin relleno ni trazo y un archivo de Illustrator con solo `fill:none` (clase CSS) se abría vacío con el aviso «dibujo vacío». Ahora se importan como trazados sin pintura (como hace Illustrator); solo se descarta `display:none`.

## Iconos de la aplicación y sitio web
- **Iconos**: `build/icon.png` (512 px) y `build/icon.ico` salen de `design/Icono para la app/` y se usan en el ejecutable y el instalador de Windows (NSIS: instalador, desinstalador y cabecera), en la asociación de archivos `.vict`, en los paquetes de Linux y en la ventana (`BrowserWindow.icon`, con `extraResources` en producción). El logotipo de la barra de título pasa a la forma del icono nuevo. Se elimina el icono provisional (`build/icon.svg`) y el script que lo generaba (`npm run icon:app`).
- **Sitio web** en `site/` para GitHub Pages: portada con capturas y descargas, y documentación generada desde `docs/` y `specs/` (manual, instalación, herramientas, Espacios y mesas, modificadores, paneles, texto, imágenes e impresión, atajos y novedades), con navegación lateral, índice de cada página, tema claro/oscuro y vista móvil. Tiene su propio `package.json` (solo `marked`, dependencia de desarrollo del sitio) para no tocar las dependencias de la aplicación. El flujo `pages.yml` lo publica; hay que activar *Settings › Pages › Source: GitHub Actions* una vez.

## Panel Mesas de trabajo
- **Ajustes recordados**: el botón «Mover/copiar ilustración con la mesa» y los valores de Reorganizar mesas (dirección, columnas, espaciado, mover ilustración) se guardan entre sesiones en las preferencias del usuario (`moveArtworkWithArtboard`, `arrange`), ya no en el estado de la interfaz. Preferencias (Ctrl+K) tiene ahora la casilla «Mover/copiar la ilustración con la mesa» en una sección «Mesas de trabajo».
- **Pendientes cerrados**: las filas se reordenan arrastrando (línea de inserción); Duplicar y Alt+arrastrar copian la mesa **con su ilustración** cuando «Mover/copiar ilustración con la mesa» está activo (antes Alt+arrastrar la dejaba atrás, contra la spec) mediante `duplicateArtboard`/`copyArtboard` en el núcleo, y la copia conserva sangrado, fondo y marcas; el panel flotante ya no se cierra al usar un diálogo o popover abierto desde él.
- Lista numerada de las mesas del Espacio activo (nombre, tamaño en las unidades del documento y orientación), con clic para activar y centrar, doble clic para renombrar y botones: nueva, duplicar (sin ilustración), reorganizar, ajustar a la ilustración, ajustar a la selección, subir, bajar y eliminar. El orden es el de exportación e impresión.
- **Reorganizar mesas**: diálogo con dirección (filas ←/→, columnas), columnas, espaciado y mover la ilustración; una sola entrada de historial. Núcleo en `core/model/artboardLayout.ts` (`arrangeBoards`, `artworkOnBoard`, `artworkBounds`) y comandos `arrangeArtboards` / `fitArtboardToArtwork`; la herramienta Mesa de trabajo reutiliza ahora esas funciones.
- Pruebas: 8 de núcleo y un e2e del panel.

## Diálogos con el estilo de Imprimir
- Marco común para todos los modales (Exportar, Transformar, Formas, Preferencias, Atajos, Modificadores, Espacio, Muestras, Documento personalizado, Texto en trazado, selector de color y avisos): cabecera de 36 px con icono, título y botón de cerrar (`DialogTitle`), cuerpo con márgenes laterales, filas con etiqueta atenuada alineada, casillas de 12 px, títulos de sección en versalitas con separador, y pie con borde superior y botones con icono (Cancelar ✕ / Aceptar ✓). Los estilos viven en `components/DialogHost.css`.
- Nuevo icono de cerrar en cada diálogo (`dialog.close`). Los avisos (`DialogHost`) llevan icono de alerta o info según el tipo y icono en Cancelar, Guardar y Eliminar.

## Paneles flotantes redimensionables
- La ventana flotante de un panel de la franja se redimensiona arrastrando su borde izquierdo, el inferior o la esquina inferior izquierda (mínimo 220 × 120 px, limitada a la ventana). El tamaño se recuerda mientras la app siga abierta.

## Herramienta Mesa de trabajo
- **Clic sobre un objeto** (sin arrastrar) crea una mesa del tamaño de sus límites visibles: contorno + la mitad del ancho del trazo según su alineación (sin picos de inglete, así un rectángulo con borde encaja exacto). Los grupos se miden completos; en grupos de recorte, solo la máscara. Arrastrar en vacío o sobre una mesa sigue moviendo/dibujando.
- **Mover/copiar ilustración con la mesa**: botón de alternancia en la barra de control; desactivado, arrastrar una mesa la mueve sin su contenido (activo por defecto, no se recuerda entre sesiones).

## Cuentagotas en el selector de color
- Botón de cuentagotas junto al campo HEX del selector de color completo: un clic sobre el lienzo toma el color visible bajo el cursor, **incluidos mapas de bits** (lee la capa de contenido, sin selección ni guías; los píxeles transparentes se mezclan con el color del lienzo). Muestra una vista previa mientras se mueve; Esc o un clic fuera del lienzo lo desactivan. `CanvasApi.sampleColorAt`.

## Rediseño del diálogo Imprimir (design/rediseno-imprimir)
- **Estructura**: modal de tamaño fijo (cuerpo de 620 px) con vista previa a la izquierda y ajustes en cinco secciones (Impresora · Qué imprimir · Papel · Tamaño y posición · Marcas y sangrado); pie con advertencias, resumen y Cancelar / Imprimir. Enter imprime y Esc cierra (primero el popover de advertencias).
- **Impresora**: lista del sistema más «Guardar como PDF» (el proceso principal pregunta dónde y escribe el PDF; el renderer nunca elige la ruta), estado «Lista» según el sistema, «Preferencias…» (solo Windows, abre la ventana del controlador), copias con flechas, «Intercalar» solo con 2 o más copias y Color / Escala de grises.
- **Qué imprimir**: Mesa activa · Todas (N) · Rango. El rango se valida con mensajes bajo el campo («Escribe al menos una mesa.», token inválido, fuera de rango) y respeta el orden escrito.
- **Orientación Auto por mesa**: en un mismo trabajo una mesa apaisada sale en hoja horizontal y una vertical en vertical. El trabajo de impresión lleva ahora el tamaño de cada página; si hay varios tamaños se envían como trabajos consecutivos (y las copias intercaladas, copia a copia).
- **Geometría** (`core/export/print.ts`, §3 del README): la escala «Ajustar» y la posición se calculan sobre la mesa dejando sitio al sangrado y a las marcas (`max(sangrado, desplazamiento + 5 mm)`); las marcas miden 5 mm y empiezan a sangrado + 3 mm. La posición se desactiva cuando la mesa llena la hoja. El sangrado es editable (0–20 mm; inicial: el de la mesa, o 3 mm).
- **Advertencias** en un popover del pie: rango inválido, imágenes por debajo de 150 ppp (con el peor valor, recalculado con la escala; «Seleccionar imagen» cierra el diálogo y la selecciona), mesa que se sale del área imprimible y marcas que no caben (ambas con «Ajustar a la hoja»).
- Se recuerdan por documento: impresora, papel, orientación, escala, posición, marcas, sangrado y color (no copias ni rango).
- **Límites conocidos**: Electron no informa del margen no imprimible del controlador, así que se trata como 0 (la matemática y los avisos ya lo soportan: `UNPRINTABLE_MM`); todos los papeles se ofrecen siempre (no se filtran por impresora); «Escala de grises» la aplica el controlador al imprimir y la vista previa, pero un PDF guardado conserva el color.
- Pruebas: geometría, rango y marcas en `core/export/print.test.ts`, trabajos y tandas en `main/printJob.test.ts`, plan y advertencias en `renderer/print/pages.test.ts` y 4 e2e del diálogo.

## Fase 12 — Pulido (en revisión)

### 12.1 Preferencias
- **Edición › Preferencias…** (Ctrl+K): diálogo con efecto inmediato (sin Aceptar) y **Restablecer**. Primeras opciones: **añadir y eliminar puntos automáticamente con la Pluma** (antes una constante), **fidelidad del Lápiz 1–5** (de 5 px a 1 px de tolerancia; 3 es el 2,5 px de siempre) y **intervalo de autoguardado** (1–30 min; el manager lo lee en cada ciclo, así que el cambio vale para documentos ya abiertos).
- Se guardan por usuario en el almacenamiento del navegador (no en el documento) y lo leído se valida: un valor desconocido o fuera de rango vuelve al predeterminado (`renderer/prefs/preferences.ts`, con su almacén de Zustand para la interfaz y `getPreferences()` para herramientas y gestor).
- Pruebas: 3 unitarias de preferencias y autoguardado, 1 de la Pluma con la opción apagada y 1 e2e (abrir con Ctrl+K, cambiar, recargar y comprobar que se recuerda, Restablecer).

### 12.2 Espacios de trabajo y pantalla de inicio
- **Espacios de trabajo** (Esenciales, Íconos, Impresión, Texto): el selector de la barra de título deja de ser decorativo. Cada uno parte de su propio reparto de paneles (Texto abre Carácter y Párrafo; Impresión abre Mesas y Espacios; Íconos abre Alinear y Buscatrazos…), todos con los 16 paneles exactamente una vez. Al cambiar de espacio se guarda cómo dejaste el que abandonas y el nuevo vuelve como lo dejaste; *Restablecer paneles* vuelve al reparto original del espacio actual. El espacio y los repartos se recuerdan entre sesiones (lo guardado se valida panel por panel).
- **Pantalla de inicio**: cuando no hay ningún documento abierto (por ejemplo al cerrar el último, que ya no crea uno vacío) se ve «Nuevo documento» con tarjetas (A4, Carta, Ícono 24 px, Instagram) y la lista de **Recientes** con **Abrir…**. La lista la guarda el proceso principal (`recent.json` en la carpeta de datos, 12 como máximo, solo archivos `.vict` que siguen existiendo); el renderer solo puede abrir lo que está en esa lista. La recuperación del autoguardado sigue preguntándose al arrancar.
- Preferencia nueva «Mostrar la pantalla de inicio al abrir Victoria» (desactivada por defecto: Victoria sigue abriendo con un documento vacío).
- Pruebas: 3 de repartos (completos, distintos, almacenamiento corrupto rechazado), 2 de recientes en el proceso principal, 2 del gestor y 2 e2e (cambiar de espacio, conservar lo cambiado y recordarlo tras recargar; cerrar el último documento, abrir uno reciente y crear desde una tarjeta).

### 12.3 Rendimiento
- **Se midió antes de tocar**: con el documento de 10 000 objetos, el pan y el zoom ya iban a 60 fps (16,7 ms por cuadro) y el arranque a un lienzo listo tarda ~1 s, pero **operar sobre toda la selección era cuadrático**: mover los 10 000 objetos tardaba **143 s** y **Ctrl+A** tardaba **9,4 s** en la interfaz real (el perfil mostraba miles de búsquedas lineales por id).
- **Arreglo en el núcleo**: `locateNodes` y `framesOf` encuentran muchos ids en **un solo recorrido**, y mover, mostrar/ocultar, organizar, agrupar, duplicar, eliminar, alinear, medir la selección y leer sus rellenos (`transformNodes`, `setNodeProps`, `arrangeNodes`, `groupNodes`, `duplicateNodes`, `translateNodes`, `selectionBounds`, `pathsOfNodes`, `paintTargets`, `topLevelIds`) los usan. Quitar y duplicar reconstruyen cada lista una vez en vez de empalmar elemento a elemento (duplicar 10 000 objetos agotaba la memoria). Además, `locateNode` y `frameOf` responden desde un **índice por versión del Espacio** (solo cuando está congelado, tras 8 búsquedas simples), porque paneles, capa de superposición y herramientas consultan miles de ids por cuadro; la sesión congela el documento al crearse (todo cambio pasa por comandos).
- **Resultado con 10 000 objetos** (esta máquina): mover todo 143 s → **0,3 s**; deshacer y rehacer ~0,12 s; Ctrl+A 9,4 s → **0,2 s**; ocultar, rellenar, alinear, organizar, agrupar, duplicar y eliminar entre 0,04 y 0,4 s; guardar 0,17 s (89 KB) y abrir 0,2 s; escena de exportación 0,18 s y SVG 0,06 s; arranque 1 s.
- Pruebas que lo vigilan: `core/perf/operations.test.ts` (5 pruebas con presupuestos holgados que cazan un O(n²), no unos milisegundos) y un e2e con el documento de 10 000 objetos (seleccionar todo, mover, deshacer y agrupar responden en < 1,5 s) más el de arranque. Lo que ya existía (pan y zoom a 60 fps, repintado completo ~60 ms) sigue pasando.

### 12.4 Instalador y manual
- **Instalador de Windows verificado**: `electron-builder` genera `Victoria-Setup-0.1.0.exe` (NSIS) y la versión portátil, y la aplicación **empaquetada** arranca, dibuja un rectángulo y abre Preferencias sin errores de consola (`tests/e2e/packaged.spec.ts`, que solo corre con `VICTORIA_PACKAGED_EXE` y está en el paso de empaquetado de la CI de Windows). Confirmado que **sale sin firmar** (`NotSigned`).
- **Firma de código**: sin certificado por ahora; `docs/instalador.md` explica cómo firmar cuando exista (variables `CSC_LINK` y `CSC_KEY_PASSWORD` como secretos de CI, o Azure Trusted Signing), sin cambiar `electron-builder.yml`.
- **Linux**: la configuración (AppImage, deb, rpm, asociación de `.vict`) y el paso de humo en CI existen pero **no están verificados** en una máquina real; el paso de CI informa sin bloquear (`continue-on-error`) hasta que se verifiquen.
- **Manual breve de usuario** en español (`docs/manual-de-usuario.md`): conceptos, herramientas, imágenes y Calco, exportar e imprimir, espacios de trabajo y preferencias. README al día (estado, comandos de desarrollo, enlaces).
- Nota para construir en local: electron-builder necesita `pnpm` en el PATH.

### 12.5 Remates
- **Vincular al colocar**: preferencia «Colocar imágenes vinculadas al archivo (en vez de incrustarlas)» (apagada por defecto). Con ella, Archivo › Colocar crea imágenes vinculadas a la ruta elegida: el `.vict` no lleva sus píxeles y se leen del disco al abrir. Los archivos soltados sobre el lienzo siguen entrando incrustados (el navegador no da su ruta). e2e: colocar vinculada, comprobar que el `.vict` no tiene `images/`, cerrar, reabrir y ver que sigue vinculada.
- **Miniaturas en Recientes**: al guardar, el documento lleva una vista previa PNG de 256 px de la primera mesa (pintada con el mismo código que el lienzo; si no se puede dibujar, se guarda igual sin ella; el autoguardado no la escribe). La pantalla de inicio la lee del archivo por el proceso principal (solo de documentos de la lista) y la muestra junto al nombre.

- **Tiradores de recorte en el lienzo**: «Recortar imagen» (y «Editar recorte en el lienzo» sobre un recorte existente) activa un modo en el que la ventana del recorte muestra 8 tiradores (esquinas y lados, siguiendo la rotación de la imagen) que se arrastran para mover sus bordes, con un paso de deshacer por arrastre; el resto del lienzo funciona como la herramienta de Selección (mover la imagen, etc.). Enter o Escape terminan el modo (Escape durante un arrastre lo deshace). La geometría del arrastre es pura (`tools/cropGeometry.ts`, 3 pruebas) y un e2e tira del tirador este con el ratón y comprueba los píxeles y el campo numérico.

- **Atajos de teclado reasignables** (Edición › Atajos de teclado…, y botón en Preferencias): lista de todas las acciones por secciones, con búsqueda por nombre o por tecla; «Cambiar» espera la combinación (nada llega al resto de la aplicación mientras tanto, Esc cancela); si la tecla ya es de otra acción se pregunta y **Intercambiar** le da a la otra la tecla que esta deja (nunca hay una tecla con dos acciones); restablecer uno o todos. Menús, tooltips y el manejador de teclado leen el mismo mapa vivo (`SHORTCUTS` = valores por defecto + cambios), así que todo se actualiza al instante. Los cambios se guardan con las preferencias y lo guardado se depura (acciones desconocidas, teclas inválidas y choques se descartan; un intercambio sí se conserva). Núcleo en `app/shortcuts.ts` (normalizar, validar, tecla → acelerador, conflictos); 11 pruebas unitarias, una que obliga a que **toda** acción tenga nombre en español, y 2 e2e (cambiar y recargar, intercambiar y restablecer).

- **Worker para el Buscatrazos grande**: las operaciones del panel Buscatrazos (unir, restar, intersecar, excluir, dividir, recortar…) se calculan en un **Web Worker** cuando los contornos suman más de 500 segmentos (spec 01); por debajo siguen en línea. La operación se divide en tres pasos puros (`planPathfinder` reúne los objetos, `computePieces` hace la geometría —lo único que se manda al Worker— y `finishPathfinder` arma el comando), de modo que el resultado es el mismo en ambos caminos. Mientras corre, la barra de estado muestra «Calculando el Buscatrazos…» con un botón para **cancelarlo** (termina el Worker al instante), y si el documento cambió mientras tanto el resultado se descarta. Pruebas: 2 unitarias (paridad en dos pasos con `pathfinder()`, conteo de segmentos) y 1 e2e que une dos formas de 400 segmentos y comprueba que se creó un Worker, que el resultado es un solo objeto y que deshacer devuelve las dos.

- **Vistas del Calco** (spec 08): el selector «Vista» del calco vivo muestra en el lienzo el **resultado**, el **resultado con contornos**, solo los **contornos** (el modo contorno de la vista, con el color de la capa), los **contornos sobre la imagen original** (atenuada) o la **imagen original**. Es solo cómo se ve (`TraceInfo.view`, un paso de deshacer cada cambio): el archivo y las exportaciones siguen usando los trazados, un nuevo calco conserva la vista y Expandir la olvida. Pruebas: 1 unitaria (la vista no cambia la escena de exportación, sobrevive a un nuevo calco y se deshace) y la e2e del Calco cambia de vista comprobando los píxeles (los contornos no dejan rojo; imagen y resultado sí).

- **Espacios de trabajo con nombre**: en el selector de la barra de título (y en Ventana › Espacio de trabajo) **Guardar espacio de trabajo…** pide un nombre y guarda el reparto actual de paneles; aparece junto a los cuatro de fábrica, se recuerda entre sesiones (hasta 20; el mismo nombre lo reemplaza) y **Eliminar «nombre»** lo borra (si estaba en uso vuelve a Esenciales). *Restablecer paneles* en uno propio vuelve a lo que se guardó. Lo guardado se valida panel por panel. Nueva utilidad `askText` (cuadro de una línea de texto).
- **Tarjeta «Personalizado»** en la pantalla de inicio: un cuadro pide ancho, alto y unidades y crea un documento con una mesa de ese tamaño (sin preajuste) y esas unidades de trabajo. Pruebas: 1 del gestor y e2e de ambos (guardar, cambiar, recargar y eliminar un espacio; crear un documento personalizado).

- **Calco: «Ajustar curvas a líneas» y «Trazos en lugar de rellenos»**: la primera deja rectos los giros de menos de 8° (los preajustes Arte lineal y Dibujo técnico la llevan activada); la segunda dibuja los contornos como trazos de 1 pt en el color, sin relleno. Ambas se cambian con el calco vivo (se vuelve a calcar). 2 pruebas unitarias.
- **Aviso de Linux (una sola vez)**: al primer arranque en Linux se explica que algunos gestores de ventanas (XFCE, KDE antiguo, i3…) usan Alt+arrastrar para mover la ventana y cómo resolverlo (cambiarlo a Super, duplicar con Pegar en el mismo lugar, o reasignar atajos). Nunca sale bajo las pruebas automáticas.

### Pendiente
- Calco: falta la lista de colores editable del panel (hoy el número de colores lo decide el cuantificador); las curvas no son las óptimas de potrace.
- Worker para booleanas: solo el panel Buscatrazos. El Buscatrazos *vivo* (modificador), «Desplazar trazado» y el Creador de formas siguen calculando en el hilo de la interfaz (se evalúan al dibujar y no se pueden esperar).
- Atajos en Linux: el aviso de Alt+arrastrar existe, pero **no se ha podido ver en una máquina Linux real**; las demás alternativas de la spec 09 (Ctrl+Alt+arrastrar para duplicar) no se implementaron: la reasignación permite resolver los choques a mano.
- Verificar fuera de esta máquina: instalación y desinstalación interactivas en Windows; AppImage, deb, rpm, asociación de archivos y Wayland en Linux; firma de código cuando haya certificado.
- Rendimiento: no se probó con muchas imágenes grandes ni con miles de textos.
- Pantalla de inicio: abrir con la pantalla de inicio por defecto cuando haya un instalador.
- Preferencias: faltan **Atajos** (reasignar, y las alternativas para los atajos que Linux reserva, spec 09), «usar barra de título del sistema» (exige recrear la ventana), unidades de los documentos nuevos y tamaño de la interfaz.

## Fase 11 — Imágenes, exportar, imprimir (en curso)

### 11.1 Colocar imágenes
- **Archivo › Colocar** (Mayús+Ctrl+P) abre el diálogo nativo (varias imágenes a la vez) y **soltar archivos sobre el lienzo** coloca PNG, JPEG y WebP incrustados, a su tamaño natural (la resolución del archivo o 72 ppp), centrados en la mesa o en el punto donde se soltaron. Un paso de deshacer por imagen.
- El lienzo **pinta las imágenes** (antes solo un marcador): decodificación asíncrona con caché por contenido.
- **Los bytes viajan en el `.vict`**: nuevo `ImageStore` por documento (SHA-256 propio, el core no tiene DOM); el gestor ya los conserva al guardar, abrir, autoguardar y recuperar (antes se descartaban).
- Lectura de cabeceras sin decodificar (`sniffImage`): formato, tamaño, ppp y orientación EXIF.
- Pruebas: 712 unitarias en total (la etapa añade 20) y 1 e2e (colocar, pintar, deshacer, rehacer). La prueba de la API expuesta incluye `openImages`.

### 11.2 Portapapeles, Transformación libre y Previsualizar píxeles
- **Portapapeles**: Edición › Copiar, Cortar y Pegar, Pegar por delante, por detrás, en el mismo lugar y en todas las mesas (Ctrl+C/X/V, Ctrl+F/B, Mayús+Ctrl+V, Alt+Mayús+Ctrl+V). Los objetos viajan en el portapapeles del sistema con su propio formato (`web application/x-victoria-clip`, un ZIP con `clip.json` e imágenes) junto con las muestras, degradados e imágenes que usan, así que también se pegan en otro documento. Una imagen copiada en otro programa se pega como imagen. Un paso de deshacer por pegado. Mientras se edita texto sigue mandando el portapapeles del campo de texto.
- **Transformación libre (E)** con el widget de cuatro modos junto al cuadro: *Restringir* (escala proporcional), *Transformación libre* (como Selección; Ctrl en un lado = sesgo, Ctrl en una esquina = distorsión libre, Ctrl+Alt+Mayús en una esquina = perspectiva), *Distorsión de perspectiva* y *Distorsión libre*. Las dos distorsiones cambian la geometría de verdad (las formas vivas pasan a trazado; el texto y las imágenes se rechazan con un aviso) y se calculan siempre desde el original, un paso de deshacer por arrastre; Esc lo revierte.
- **Previsualizar píxeles (Alt+Ctrl+Y)**: con zoom mayor del 100 % el dibujo se rasteriza a 72 ppp y se muestra con sus píxeles.
- Dependencias: ninguna. Núcleo nuevo: `core/clipboard`, `core/geometry/distort.ts`.
- Pruebas: 751 unitarias en total (la etapa añade 39) y 5 e2e nuevos (copiar/pegar con el portapapeles real del sistema, cortar y pegar en el lugar, imagen externa, distorsión desde el widget, píxeles).

### 11.3 Exportar
- **Archivo › Exportar…** (PNG, JPG, SVG, PDF; mesa activa, mesas del Espacio o todos los Espacios; PNG a 72/150/300 ppp o a medida con fondo transparente, blanco o el de la mesa; JPG con calidad; SVG minificado; PDF de todas las mesas en un archivo; sangrado opcional) y **Exportar para pantallas…** (lista de mesas con filtro por Espacio, varios formatos a la vez con escala 1x/2x/3x y sufijo, carpeta de destino, abrir la carpeta al terminar). Un archivo pasa por el diálogo de guardar; varios, por la carpeta elegida. «Guardar copia como PDF» es Exportar… › PDF › todos los Espacios. **Archivo › Guardar una copia…** escribe un `.vict` aparte sin tocar el documento.
- **Una sola escena** (`core/export/scene.ts`) con la geometría evaluada (modificadores, Contornear trazo, perfiles de ancho, puntas de flecha, guiones alineados, sombras y resplandores, grupos de recorte, imágenes, texto como contornos) que leen el escritor **SVG** (degradados en su espacio unitario, trazos dentro/fuera con recortes, efectos como filtros, imágenes incrustadas una vez) y el escritor **PDF** vectorial (`pdf-lib`: degradados como patrones de sombreado, opacidad y mezcla como estados gráficos, PNG y JPEG incrustados). PNG y JPG los pinta el mismo pintor del lienzo, con la resolución anotada en el archivo (`pHYs` / JFIF).
- Avisos tras exportar: sombras y resplandores no existen en PDF, la transparencia de los degradados no se conserva en PDF, una imagen WebP no cabe en un PDF, falta el archivo de una imagen. Un PNG por encima de 16 384 px por lado se rechaza con un mensaje.
- El proceso principal solo escribe en carpetas que el usuario eligió en un diálogo, con nombres de archivo simples; nombres seguros y únicos en Windows y Linux.
- Corregido por el camino: los mensajes de error y resultado quedaban **debajo** de los diálogos de formulario (ahora van por encima).
- Dependencia nueva: **pdf-lib 1.17.1** (MIT, JavaScript puro) para el PDF, como pide la spec 01.
- Pruebas: 782 unitarias en total (la etapa añade 31) y 7 e2e nuevos con archivos reales: PNG con su tamaño y ppp, SVG, PDF, exportar para pantallas, texto como contornos, copia `.vict` y **paridad**: el SVG exportado, dibujado por Chromium, coincide con el PNG pintado por el lienzo.

### 11.4 Importar SVG y PDF
- **Archivo › Abrir** acepta `.svg` (documento nuevo con una mesa del tamaño del dibujo) y `.pdf` (un **Espacio por página**, cada uno con su mesa; hasta 50 páginas). **Archivo › Colocar** y **soltar archivos** aceptan también SVG (un grupo con el nombre del archivo, centrado, un paso de deshacer) y PDF (su primera página).
- **SVG** (`core/io/svg`, lector XML propio porque el core no tiene DOM): trazados con todas sus órdenes (arcos y cuadráticas pasan a cúbicas), rectángulos y elipses como **formas vivas**, líneas y polígonos, grupos, `<use>`, transformaciones, atributos de presentación, `<style>` con selectores simples y `style=""`, colores (hex, `rgb()`, `hsl()`, nombres), degradados lineales y radiales (cajas o espacio de usuario, herencia por `href`, puntos medios), recortes como grupos de recorte, imágenes `data:` incrustadas, texto simple y unidades físicas (mm, cm, in). Lo que no entiende (filtros, máscaras, motivos, `textPath`, imágenes externas, selectores complejos) se avisa al terminar.
- **PDF** (`core/io/pdf` sobre las listas de operadores de **pdf.js**): trazados y trazados compuestos con relleno y trazo, recortes y cajas de formularios como grupos de recorte, degradados axiales y radiales, opacidad y modo de fusión, imágenes (convertidas a PNG) y texto como texto de punto sin la fuente original. El convertidor no depende de pdf.js (se prueba con listas sintéticas); `renderer/import/pdfjs.ts` lo conduce, con el *worker* como recurso aparte y carga perezosa.
- **Exportación**: un relleno y un trazo centrado del mismo contorno salen ahora como **un solo elemento** SVG (como en Illustrator o Inkscape), de modo que la ida y vuelta conserva un objeto por objeto.
- Dependencia nueva: **pdfjs-dist 6.4.299** (Apache-2.0), el lector de PDF de la spec 01.
- Pruebas: 849 unitarias en total (la etapa añade 67), con una **ida y vuelta real** exportar → importar para SVG y para PDF (con pdf.js), y 4 e2e en Electron: abrir SVG, exportar a PDF y reabrirlo (con el *worker* de pdf.js bajo la CSP y desde `file://`), colocar SVG y rechazar un SVG dañado. Encontró un error real: la lista de operadores de pdf.js **no** incluye la transformación de la vista (un rectángulo simétrico lo ocultaba).

### 11.5 Imprimir
- **Archivo › Imprimir…** (Ctrl+P) con diálogo propio y **vista previa vectorial** de cada página (la dibuja el mismo código que imprime): impresora y copias; mesas (activa, del Espacio, de todos los Espacios) con **rango** («1-3, 5»); papel (A5, A4, A3, Carta, Oficio, Tabloide o medida propia) y orientación (automática según la mesa, vertical, horizontal); escala (**100 %**, ajustar a la página, personalizada); **posición** en una cuadrícula 3 × 3; **marcas de corte** (occidentales o japonesas, grosor y desplazamiento) y sangrado. Avisa cuando el dibujo no cabe en la página. Recuerda lo último elegido.
- **Cómo se imprime** (cambio respecto a la spec): cada página es un **SVG a tamaño real** (1 unidad = 1 pt) que una ventana oculta de Chromium muestra con `@page` del tamaño del papel y sin márgenes; de ahí sale a la impresora (`webContents.print`, silencioso, con el tamaño de página en micras), en Windows y en Linux (CUPS), con `lp -o fit-to-page=false` como respaldo en Linux. Se descartó el PDF de la spec 08 porque el visor de PDF de Chromium decide márgenes y escala y no se puede comprobar; así el resultado es **vectorial, con sombras y efectos**, y verificable.
- Maquetación pura en `core/export/print.ts` (papel, escala, posición, marcas, rango) con 12 pruebas; validación del trabajo y HTML en `main/printJob.ts` (22 pruebas con el resto del proceso principal). El proceso principal solo acepta impresoras que el sistema lista y trabajos de tamaño acotado.
- Punto de prueba: con `VICTORIA_PRINT_TO_PDF=<archivo>` no se imprime, se escribe el PDF que Chromium habría impreso (y se ofrece una «impresora» de pruebas), lo que permite verificar el tamaño en máquinas sin impresora.
- Pruebas: 878 unitarias en total (la etapa añade 29) y 3 e2e en Electron que **leen de vuelta el PDF que produce Chromium**: un cuadrado de 100 mm mide 100 mm en una página A4 al 100 % y está donde estaba en la mesa; las marcas y la posición desplazan el dibujo lo esperado; el diálogo valida el rango y avisa del desborde.

### 11.6 Recortar, vínculos y resolución
- **Recortar imagen** (Propiedades › Imagen): no destructivo. La imagen pasa a un grupo de recorte con una máscara rectangular que sigue su rotación y escala; los cuatro bordes se mueven con campos numéricos (en las unidades del documento) y cada cambio se puede deshacer. **Aplicar recorte** corta de verdad los píxeles (a píxeles enteros, sin remuestrear, PNG sin pérdida) y deja una imagen más pequeña en el mismo lugar y escala; **Quitar recorte** devuelve la imagen entera. Lo hace `core/commands/crop.ts`; el corte de píxeles es lo único que usa el lienzo (`renderer/canvas/cropBitmap.ts`).
- **Máscara de recorte** (Ctrl+7 / Alt+Ctrl+7) ya existía para cualquier objeto y se reutiliza.
- **Incrustar / Desincrustar / Reubicar** (`core/commands/link.ts`): Desincrustar guarda la imagen en un archivo elegido y la vincula a él; el `.vict` deja de llevar sus bytes (solo viaja lo que alguna imagen incrustada usa). Al abrir, las imágenes vinculadas se leen del disco (`readLinkedImage`: solo rutas absolutas de PNG/JPEG/WebP de tamaño razonable); si el archivo cambió se ve su contenido actual, y si falta se dibuja el marcador y se avisa una vez. Reubicar apunta todas las imágenes rotas con la misma ruta al nuevo archivo.
- **ppp efectivos** en Propiedades (en rojo por debajo de 150) y aviso en el diálogo de Imprimir con el número de imágenes que saldrían con menos de 150 ppp a la escala elegida.
- Sin dependencias nuevas. Pruebas: 8 unitarias de núcleo y 2 e2e (recortar → aplicar → deshacer → quitar; desincrustar → incrustar).

### 11.7 Calco de imagen
- **Propiedades › Calco de imagen**: con una imagen seleccionada, **Calcar** la convierte en un **grupo vivo** de trazados de colores planos, en el mismo lugar, tamaño, opacidad y modo de fusión (`GroupNode.trace` guarda la imagen de origen y los ajustes; no hace falta un tipo de objeto nuevo, así que lienzo, exportación, portapapeles e importación lo tratan como un grupo más). Con el grupo seleccionado se ven los ajustes: los 11 preestablecidos (Alta y Baja fidelidad, 3, 6 y 16 colores, Tonos de gris, Blanco y negro, Silueta, Arte lineal, Dibujo técnico, Logotipo), modo (color, grises, blanco y negro), colores (2–30), umbral, ruido, esquinas, ajuste de trazados, método (superpuesto o contiguo) e ignorar blanco. Cada cambio vuelve a calcar (un paso de deshacer). **Expandir** deja los trazados y corta el vínculo.
- **Worker con progreso y Cancelar**: el cálculo corre en un Web Worker (`renderer/trace`); la barra muestra el avance por capas y Cancelar lo detiene al instante. Las imágenes de más de 1 600 px se calcan desde una copia reducida y los trazados se escalan de vuelta.
- **Algoritmo propio en `core/trace`** (TypeScript puro, se prueba en Node): cuantización en Lab con k-means sembrado por puntos lejanos (determinista) → una máscara por color → contornos de los bordes de los píxeles, con agujeros y despeckle (ruido) → simplificación Ramer-Douglas-Peucker → curvas Bézier, con esquinas vivas o suavizadas según el umbral de esquinas. Los colores se apilan (sin huecos) o quedan contiguos.
- **Decisión sobre la dependencia**: la spec pedía potrace en WASM, pero potrace (y su portación a JS) es **GPL-2.0**, incompatible con distribuir Victoria con otra licencia; por eso no se añade ninguna dependencia y el trazador es propio. No reproduce las curvas óptimas de potrace (son algo menos compactas), pero cumple el criterio de aceptación con margen.
- Pruebas: 8 del trazador (disco, anillo con agujero, cuadrado con 4 esquinas y sin manijas, ruido, colores apilados y contiguos, transparencia y blanco, progreso y cancelación), 2 de comandos (reemplazo, nuevo calco, Expandir, ida y vuelta por `.vict`) y 1 e2e en Electron que ejecuta el Worker real bajo la CSP. **Un logotipo de 1 000 px se calca en ~1,1 s** (criterio: < 3 s).

### Pendiente
- Imprimir: **no hay verificación con una impresora física ni con el controlador del sistema** (solo con el PDF de Chromium): la regla «100 mm = 100 mm en papel» sigue siendo de comprobación manual en Windows y en Linux. Falta «Imprimir capas visibles e imprimibles / todas» (el modelo no tiene aún el atributo «imprimible» de las capas), «propiedades de la impresora» del sistema y fusionar varias mesas en un pliego.
- Colocar con clic o arrastre y cola de varias imágenes; Incrustar/Desincrustar y reubicar vínculos; miniaturas de Espacios con imágenes reales.
- Importar: texto en trazado (`textPath`), máscaras, filtros y motivos de SVG; en PDF, texto con su fuente real, máscaras de transparencia, motivos de mosaico y el operador `sh`; el texto de PDF llega como texto de punto negro con la fuente por defecto; imágenes de PDF solo tras decodificar con canvas (no verificado con PDFs reales de otros programas).
- Portapapeles: no se escriben todavía SVG ni PNG para otras aplicaciones; sin verificar en Wayland.
- Exportación: el PDF no lleva sombras ni transparencia de degradados; la paridad lienzo/SVG está probada con el documento de demostración, no con texto en trazado (la paridad de texto en PDF queda por comprobar con un visor); opacidad de grupo aproximada como en el lienzo (por forma, no como grupo); sin barra de progreso cancelable; sin perfiles de color (RGB).
- Transformación libre: los modos de distorsión usan la caja alineada con los ejes (con un objeto girado, Ctrl+esquina no distorsiona); las curvas se deforman moviendo anclas y manejadores (aproximación, como Illustrator); los botones del widget son glifos dibujados en el lienzo, sin tooltip propio (el nombre aparece en la etiqueta de medida).
- Etapas 11.3 a 11.7 (ver el plan). Sin verificar: Linux y el instalador de Windows.
- Ya fallaba antes de esta fase: el e2e «Ctrl+rueda hace zoom en el cursor» (canvas.spec.ts) no encuentra el píxel oscuro esperado tras el zoom.

## Fase 10 — Espacios, interfaz completa (en revisión)

### Añadido
- **Panel Espacios**: lista con miniatura (el renderizador del lienzo), color, nombre, número de mesas y objetos, ojo de exportación y atajo; clic para ir, doble clic para renombrar; Nuevo, Duplicar, Subir, Bajar y Eliminar.
- **Mover a Espacio** (Objeto, clic derecho en el lienzo y «Mover selección aquí» en la pestaña): conserva coordenadas, un solo paso de deshacer, y «Nuevo Espacio…» crea el destino en el mismo paso.
- **Menú contextual del lienzo** con Agrupar, Desagrupar, Traer al frente, Enviar al fondo y Mover a Espacio.
- **Barra de Espacios**: reordenar pestañas arrastrando. **Propiedades del Espacio**: cuadrícula (tamaño, subdivisiones) y color del lienzo.
- **Atajos**: Alt+1…9 (ir al Espacio n; Ctrl+Alt+2, 3 y 7 ya son de Illustrator) y Ctrl+Mayús+RePág/AvPág (Espacio anterior/siguiente, el mismo en Windows y Linux); Ventana › Espacios.
- **Alcance de exportación** en el núcleo (`exportTargets`: mesa activa, mesas del Espacio, todos los Espacios sin los excluidos); la interfaz de exportar e imprimir llega en la Fase 11.
- Pruebas: un documento de 3 Espacios guardado y reabierto, deshacer entre Espacios, mover a Espacio nuevo, alcance de exportación y e2e del panel, atajos, menús y propiedades.

### Pendiente
- Exportar/imprimir por Espacio solo existe como función del núcleo (Fase 11). Sin verificar: Linux y el instalador de Windows.

## Fase 9 — Modificadores (en revisión)

### Añadido
- **Registro de modificadores** (`core/modifiers`): funciones puras y deterministas (los aleatorios, con semilla guardada), un `schema` por modificador que genera su diálogo y una evaluación cacheada por nodo.
- **Catálogo v1 (17)**: Desplazar trazado, Contornear trazo, Buscatrazos vivo (Unir, Menos frente, Intersecar, Excluir), Redondear esquinas, Zigzag, Fruncir y engordar, Hacer áspero, Transformar, Arco, Bandera, Onda, Inflar, Sombra paralela y Resplandor exterior; el resto del menú Modificador aparece con la etiqueta «v2».
- **Panel Apariencia** (Mayús+F6): lista de relleno, trazo y modificadores con ojo, doble clic para editar, subir/bajar, duplicar, eliminar; botones de añadir trazo y relleno, **fx**, borrar apariencia y aplicar. Botón fx también en Propiedades.
- **Menú Modificador** funcional por categorías, **Aplicar último modificador** (Mayús+Ctrl+E) y **Último modificador…** (Alt+Mayús+Ctrl+E); **Objeto › Aplicar modificadores** (Alt+Ctrl+E).
- **Diálogo generado por esquema** con Previsualizar (un solo paso de deshacer; Cancelar lo revierte), rueda y expresiones aritméticas en los campos.
- **Buscatrazos vivo**: Alt+clic en un modo de forma del panel Buscatrazos; «Expandir» ya funciona.
- El pintado y la selección por clic usan la geometría evaluada; las sombras y resplandores se pintan en el lienzo; los modificadores se guardan en el `.vict`.
- Dependencias: `paper` ya estaba (Fase 8). Se probó `clipper2-js` para el desplazamiento y se descartó (resultados erróneos); el desplazamiento es propio sobre paper.js.
- Pruebas: instantáneas de geometría por modificador, órdenes, Aplicar, Buscatrazos vivo, persistencia y 4 e2e.

- **Zonas** (ajuste posterior): los modificadores se aplican a un relleno o trazo concreto (anidados bajo él) o a **Todo el objeto** (etiqueta bajo los rellenos), y se arrastran entre zonas; las sombras se proyectan desde el relleno y el contorno del objeto entero.

### Decisiones y aproximaciones (spec 05 · «Reglas añadidas en la Fase 9»)
- La caja delimitadora y la alineación usan los contornos originales; el pintado y la selección por clic, los evaluados.
- Fruncir/engordar, Hacer áspero, las deformaciones, la sombra (sin modo de fusión) y el resplandor son aproximaciones propias: la spec no da fórmulas, hay que compararlas con Illustrator a mano.
- Al aplicar, la sombra pasa a ser un objeto aparte **sin desenfoque** y el resplandor se pierde.

### Pendiente
- Preajustes de modificadores, preferencia de límites de previsualización, los modificadores v2 y Contornear objeto; exportación SVG/PDF de los efectos (Fase 11).
- Sin verificar: Linux y el instalador de Windows; rendimiento solo medido en Windows (modificadores con miles de objetos sin medir).

## Fase 8 — Construcción de formas (en revisión)

### Añadido
- **Panel Buscatrazos** (Mayús+Ctrl+F9): Unir, Menos frente, Intersecar, Excluir, Dividir, Recortar, Combinar, Cortar, Contorno y Menos detrás sobre la selección (grupos incluidos, objetos transformados), cada uno en un paso de deshacer.
- **Creador de formas (Mayús+M)**: regiones de la selección con resaltado de puntos, clic = regiones independientes, arrastrar = unir, Alt = eliminar.
- **Motor booleano** con **paper.js** en `core/geometry/booleans.ts`, que mantiene las curvas Bézier (unir dos círculos da 8 nodos, no un polígono; tres círculos dan las 7 regiones del diagrama de Venn).
- Dependencia nueva: `paper` 0.12 (MIT), ya prevista en el stack; el core sigue probándose en Node.
- Pruebas: 646 → 667 unitarias (la fase añade 21) y 3 e2e nuevos.

### Pendiente
- Buscatrazos vivo (Alt+clic) y «Expandir»: dependen de los modificadores (Fase 9); hoy Alt+clic aplica la operación normal.
- Contorno duplica los bordes compartidos; opciones del Creador de formas y eliminar aristas abiertas con Alt.
- Sin verificar: Linux y el instalador de Windows; el rendimiento solo se midió en Windows (20 círculos solapados → 111 regiones en ~0,2 s); con cientos de objetos puede notarse.

## Lector de EPS simples (entre las fases 7 y 8)

### Añadido
- **Archivo › Abrir** ahora lista también `.eps` / `.epsf`: un EPS simple se abre como documento nuevo sin guardar, con una mesa del tamaño de su `%%BoundingBox`. Lee trazados, colores (gris, RGB, CMYK), trazos y guiones, regla par-impar, recorte, transformaciones, procedimientos y flujo de control PostScript, el dialecto compacto de Illustrator AI3–AI8 (grupos, trazados compuestos, grupos de recorte) y la cabecera DOS EPS. Intérprete propio en `core/io/eps.ts`, sin dependencias nuevas.
- Lo que no entiende (texto, imágenes, degradados, motivos, `arc`) se omite y se avisa al abrir; un programa que no termina o es enorme se corta con límites de seguridad conservando lo dibujado.
- Pruebas: 12 del intérprete y 1 de apertura (el EPS se probó solo con archivos escritos a mano: **falta probarlo con EPS reales** de Illustrator, Inkscape y Cairo).

### Decisiones (spec 08)
- AI queda para mucho después; EPS exóticos y guardar EPS, para otra oportunidad; no se distribuye Ghostscript.
- Reglas del dialecto AI supuestas sin especificación (regla par-impar con `1 D`, tinte de color personalizado, subtrazados con `n`): verificar con archivos reales.

## Fase 7 — Texto (en revisión)

### Añadido
- **Herramientas de texto**: Texto (T, clic = punto, arrastre = área), Texto de área (clic en trazado cerrado) y Texto en trazado (clic en trazado abierto o cerrado). Se escribe en una entrada oculta del lienzo (acentos, IME y portapapeles funcionan); cursor parpadeante, selección por arrastre, doble clic = palabra, triple = párrafo, flechas / Inicio / Fin / Ctrl+flechas con Mayús, Alt+←→ tracking, Alt+↑↓ interlineado, Ctrl+Mayús+< > tamaño, copiar/cortar/pegar con estilo. Una ráfaga de escritura es un paso de deshacer; Esc vuelve a Selección.
- **Motor de texto** en `core/text`: layout (párrafos, ajuste de línea, kerning, tracking, escalas, versalitas, super/subíndice, subrayado, tachado, sangrías, espaciado, justificación), texto en trazado con los 5 efectos, alineación, espaciado y voltear, geometría compartida, **Crear contornos** (Mayús+Ctrl+O).
- **Fuentes del sistema**: listado en el proceso principal (tablas `name` de sfnt, fontconfig en Linux), carga bajo demanda con opentype.js; se resuelven por familia + estilo.
- **Paneles Carácter (Ctrl+T) y Párrafo (Alt+Ctrl+T)** con selector de fuente (búsqueda, vista previa en la propia fuente, favoritas y recientes), estilo, tamaño, interlineado, kerning, tracking, escalas, línea base, rotación, mayúsculas/versalitas/super/subíndice/subrayado/tachado, idioma, alineación y justificación, sangrías, espaciado y guionado. Valores mixtos en blanco.
- **Selección**: doble clic sobre texto lo edita; círculo de conversión punto ↔ área; tres corchetes del texto en trazado (inicio, fin, centro que desliza y voltea); escalar un texto de área cambia el marco, no la fuente.
- Menú Texto: Crear contornos y Opciones de texto en trazado (diálogo con efecto, alineación, espaciado y voltear).
- Pruebas: 633 unitarias en total (la fase añade 19 en el cliente y 40 en el core) y 5 e2e de texto con fuentes reales del sistema.

### Decisiones tomadas (detalladas en la spec 07 · «Reglas añadidas en la Fase 7»)
- El marco o trazado viaja dentro del objeto y sustituye al trazado original; un texto vacío se elimina; Esc vuelve a Selección.
- Se prefieren los nombres de fuente en inglés (Windows en español lista «Negreta»).
- Los paneles actúan sobre el rango editado, los siguientes caracteres (cursor sin selección), los textos seleccionados o los valores por defecto.

### Pendiente
- Opciones de texto de área (columnas, márgenes, alineación vertical): el menú está desactivado. Ligaduras. Diálogo «Buscar fuente» (solo hay resaltado rosa). Incrustar fuentes en `.vict`. Sección de texto en Propiedades. El guionado es una heurística simple.
- **Paridad con SVG y PDF**: los exportadores son de la Fase 11; hoy se verifica por geometría compartida (lienzo y contornos), no con archivos exportados.
- Sin verificar: Linux (listado con fontconfig y carga de fuentes), el instalador de Windows (`spawn EPERM`); rendimiento solo medido en Windows.

## Fase 6 — Color, trazo y paneles principales (en revisión)

### Añadido
- **Relleno y color**: superposición relleno/trazo (barra de herramientas y panel) con intercambiar, valores por defecto y los botones Color / Degradado / Ninguno (atajos D, X, Mayús+X, `,` `.` `/`); modelos RGB, HSB, CMYK y grises con deslizadores de su propio degradado, HEX, rampa de color, cuentagotas de pantalla, colores recientes, opacidad y modo de fusión; **selector de color completo** con vista previa en vivo y «solo colores web». Un arrastre de deslizador es un solo paso de deshacer.
- **Aspecto actual**: los objetos nuevos nacen con el relleno y el trazo actuales (las herramientas de dibujo y el diálogo de formas lo usan); la barra de control edita relleno, trazo, grosor y opacidad.
- **Valores mixtos**: todos los paneles muestran el valor compartido o dejan el campo vacío.
- **Muestras**: cuadrícula/lista, grupos, globales, nueva desde la selección, opciones, eliminar, importar `.gpl` y `.ase`, biblioteca básica (29).
- **Degradado**: panel con tipo, ángulo, relación de aspecto, barra de paradas (añadir, mover, quitar arrastrando hacia abajo, puntos medios), color y opacidad por parada, invertir; **herramienta Degradado (G)** con anotador sobre el objeto; el radial se pinta como elipse. Editar copia el degradado si lo comparten otros objetos.
- **Trazo completo**: grosor, extremos, esquinas, límite de inglete, alinear trazo, línea discontinua (6 valores y alineación a esquinas), 7 puntas de flecha (escala y alineación), 7 perfiles de ancho con voltear.
- **Alineación** (alinear, distribuir, objeto clave, mesa, límites de previsualización) y **Espaciado** (espacio exacto o auto, indicador, rejilla, ajustar a mesa con margen), con su geometría pura en `core/layout`.
- **Transformar** (X/Y/An/Al con punto de referencia, ángulo, distorsión, reflejar, «escalar trazos y efectos» en todo escalado) y parámetros de **formas vivas**; **Capas** (árbol con ojo, candado, nombre editable, destino, selección, arrastrar para reordenar, capa activa, máscaras de recorte, localizar, eliminar); **Propiedades** contextual; **Cuentagotas (I)**.
- Core: conversión entre modelos de color, lectura de valores mixtos, comandos de apariencia (`setPaint`, `patchStroke`, `editGradients`, `copyAppearance`, `scaleStrokeWidths`…), geometría de degradados, flechas, perfiles y recorte de trazos, importadores de paletas, `translateNodes`, `combineCommands`.
- Pruebas: 545 unitarias y 81 e2e en total (la fase añade 94 unitarias y 13 e2e).

### Decisiones tomadas (la spec no las cubría; detalladas en la spec 06 · «Reglas añadidas en la Fase 6»)
- El aspecto actual vive en la interfaz y adopta el del último objeto seleccionado.
- «Escalar trazos y efectos» desactivado por defecto (como Illustrator).
- Las paradas del anotador del degradado cuelgan 14 px bajo el eje para no tapar el origen y el final.
- Un perfil de ancho no se combina con guiones; las puntas de flecha recortan el trazo.
- Editar el color de un objeto que usa una muestra lo hace sólido.
- Se corrigió un fallo heredado de los campos numéricos: con 0 decimales los enteros acabados en cero perdían sus ceros («100» se veía «1»).

### Pendiente
- Degradado aplicado a lo largo o a través del trazo; los degradados de trazo usan una aproximación circular.
- Panel Apariencia (Fase 9), Carácter y Párrafo (Fase 7), Buscatrazos (Fase 8), Espacios y Mesas (Fase 10), Calco (Fase 11): sus pestañas siguen vacías.
- Miniaturas reales en Capas y arrastrar objetos dentro de grupos; «Aislar» y ajustes finos de la columna de paneles.
- Portapapeles, «Previsualizar píxeles» y Transformación libre siguen sin implementar.
- Lo no verificado de la Fase 1 (instalador de Windows, Linux) sigue sin verificar; el rendimiento solo se midió en Windows. La sensación de uso de los paneles frente a Illustrator es de revisión manual.

## Fase 5 — Dibujo (en revisión)

### Añadido
- **Pluma (P)** con los 11 puntos de la spec 03: clic = esquina, arrastre = suave simétrico, Alt (rompe y se mantiene roto), Espacio (mueve el ancla) y Mayús (45°) durante el arrastre; clic sobre el último ancla retrae el manejador y arrastrar crea uno independiente; banda elástica; cerrar con clic o arrastre; terminar con Esc, Intro o Ctrl+clic; continuar y unir trazados abiertos; añadir/eliminar automático sobre el trazado seleccionado; Ctrl = Selección directa y Alt sobre un ancla = Convertir; seis cursores con insignia. **Cada ancla es un paso de deshacer** (Ctrl+Z quita el último punto).
- **Añadir (+), Eliminar (−) y Convertir ancla (Mayús+C)**, **Curvatura (Mayús+~)** (spline Catmull-Rom en Béziers editables), **Lápiz (N)** (ajuste de curvas de Schneider; continúa y une trazados) y **Tijeras (C)**.
- **Formas vivas**: rectángulo (M), rectángulo redondeado, elipse (L), polígono, estrella y línea (\) con Alt/Mayús/Espacio, ↑/↓ (lados y puntas) y Ctrl (radio interior); un clic abre el diálogo de dimensiones exactas. Un arrastre es un único paso de deshacer.
- **Widgets**: círculos de esquina de rectángulos, polígonos y estrellas (todas las esquinas, Alt = una; Alt+clic cicla redonda/invertida/chaflán), tiradores de tarta de la elipse y **esquinas vivas de trazados** (`Anchor.cornerRadius`, aplicado a la geometría sin tocar las anclas).
- **Acciones sobre anclas**: Suprimir elimina las anclas seleccionadas; Unir (Ctrl+J: cerrar, unir dos extremos o encadenar); Promediar (Alt+Ctrl+J, con diálogo de eje); cortar en el ancla, convertir a esquina/suave y mostrar/ocultar manejadores en la barra de control.
- **Core** (`core/geometry/anchors.ts`, `fit.ts`): insertar, eliminar, convertir, cortar, unir, cerrar, invertir, promediar, curvatura, esquinas vivas y ajuste de curvas; comandos `editPaths`, `replaceNode(s)`, `joinPathNodes`, `setPathGeometry`, `redrawShape`; fábricas `createPolygon`, `createStar`, `createLine`.
- La barra de herramientas **recuerda si estaba en 1 o 2 columnas** entre sesiones (preferencia de interfaz en `localStorage`, nunca datos del documento).
- Pruebas: 447 unitarias y 67 e2e en total (la fase añade 121 unitarias y 8 e2e). La Pluma tiene pruebas de máquina de estados para cada regla; hay pruebas del corazón, la gota y el engranaje, y un e2e que dibuja el corazón con la Pluma.

### Decisiones tomadas (la spec no las cubría; detalladas en la spec 03 · «Reglas añadidas en la Fase 5»)
- Las herramientas de ancla convierten las formas vivas **sin aviso** (el aviso es de Selección directa).
- Fidelidad del Lápiz fija en 2,5 px de pantalla y añadir/eliminar automático de la Pluma siempre activo hasta que exista Preferencias.
- Promediar: «Horizontal» = misma Y, «Vertical» = misma X.
- Los objetos se crean en la capa del objeto seleccionado o, si no hay selección, en la capa visible y desbloqueada más alta (no hay aún «capa activa»; llegará con el panel Capas, Fase 6).
- Un widget de polígono o estrella gobierna todos los vértices con un solo círculo.

### Pendiente
- Dibujar dentro de un grupo aislado crea el objeto en la capa, no dentro del grupo.
- Lápiz: editar/redibujar el tramo central de un trazado; Suavizar, Borrador de trazado y Pincel de manchas (v2).
- Arco y Espiral (v2); Cuchilla (v2).
- Las esquinas vivas de trazados solo redondean anclas de esquina entre segmentos rectos.
- Preferencias (fidelidad del Lápiz, añadir/eliminar automático, paso de flechas).
- Portapapeles, «Previsualizar píxeles» y Transformación libre siguen sin implementar (Fases siguientes).
- Lo no verificado de la Fase 1 (instalador de Windows, Linux) sigue sin verificar; el rendimiento solo se midió en Windows. La prueba manual guiada (corazón, gota, engranaje «sin sorpresas para alguien habituado a Illustrator») es del usuario: lo automatizado cubre la mecánica, no la sensación.

## Fase 4 — Selección y transformación (en revisión)

### Añadido
- **Core**: evaluador aritmético sin `eval` (`+ - * / ^`, paréntesis, coma o punto decimal, unidades como `2 cm + 5 mm`), marcos y límites en coordenadas del mundo, consultas de marco y de lazo, matemática de manijas y segmentos (`moveHandle`, `reshapeSpan`), motor de imán (guías, cuadrícula, mesas, objetos y puntos de ancla con prioridad guía < ancla < borde/centro < mesa < cuadrícula) y modelo de selección de puntos de ancla. Comandos nuevos: `setPathAnchors`, `convertShapeToPath`, `duplicateNodes`, `setAllNodesProps`, `ungroupNodes`; `session.rollback()`.
- **Selección (V)**: clic, Mayús, marco (toca o contiene), mover con Mayús a 45°, Alt+arrastre duplica, flechas (Mayús = 10 pt), caja con escala y rotación, aislamiento de grupo con doble clic y barra de aislamiento, bloqueados y ocultos respetados.
- **Selección directa (A)** y **Lazo (Q)**: puntos de ancla, manijas con las reglas de Illustrator (suave conserva colinealidad y longitud, Alt rompe a esquina, Mayús a 45°), remodelar segmentos arrastrándolos, marco de anclas, y aviso de «convertir forma viva a trazado» como un solo paso de deshacer.
- **Rotar (R), Escala (S), Reflejar (O)** con origen por clic, Alt+clic abre el diálogo, Alt+arrastre copia, Mayús restringe; **Ctrl+D** repite la transformación; menú Objeto › Transformar (Mover, Rotar, Escala, Reflejar) con diálogo y vista previa.
- **Guías inteligentes e imán** con etiquetas (alinear, centro, ancla) y medidas.
- **Barra de control**: X/Y/An/Al reales con punto de referencia y proporciones enlazadas, ángulo, y campos de punto de ancla. Campos numéricos (`NumberInput`) con rueda, flechas y expresiones.
- Menú Objeto y Selección: agrupar, desagrupar, bloquear, ocultar, mostrar todo, desbloquear todo, organizar, seleccionar todo / nada / de nuevo / en la mesa.
- Pruebas: 326 unitarias y 59 e2e en total (la fase añade 134 unitarias y 7 e2e).

### Decisiones tomadas (la spec no las cubría)
- El cuadro de selección usa los límites geométricos (sin trazo); Alt+clic con herramientas de transformación fija el origen y abre el diálogo.
- El lazo selecciona puntos de ancla, no objetos completos.
- Un campo numérico no confirma dos veces al pulsar Intro (corregido durante la fase: el desenfoque repetía la orden).

### Pendiente
- Portapapeles (copiar/pegar) no implementado.
- Eliminar, convertir, cortar, unir y promediar anclas, y los widgets de esquina viva, pasan a la Fase 5; «Previsualizar píxeles» sigue sin implementar; la herramienta Transformación libre (E) queda inactiva.
- Opacidad de grupo aproximada (ver Fase 3).
- Lo no verificado de la Fase 1 (instalador de Windows, Linux) sigue sin verificar; el rendimiento solo se midió en Windows.

## Fase 3 — Lienzo (en revisión)

### Añadido
- **Geometría en el core** (`src/core/geometry`): formas vivas convertidas a contornos Bézier (rectángulo con esquinas redondas, chaflán o invertidas, elipse y sector, polígono, estrella, línea), extremos exactos de cada curva, aplanado con tolerancia, límites con trazo y con transformaciones, y caché por objeto inmutable.
- **Índice espacial** (`rbush`) por Espacio, reconstruido solo cuando el Espacio cambia, y **hit-testing**: relleno y contorno, huecos de trazados compuestos (par-impar y no cero), alineación del trazo (centro, dentro, fuera), tolerancia de 4 px, rotación y escala, grupos (devuelve la cadena de grupos y el objetivo de selección), máscaras de recorte, subcapas, y objetos ocultos o bloqueados excluidos. 10 000 objetos: construcción del índice < 500 ms y hit-test medio < 2 ms (prueba automatizada).
- **Viewport** (`src/core/viewport`): zoom en el cursor, desplazamiento, escalera de zoom de Illustrator, ajustar a un rectángulo, marco de zoom; 3 %–64 000 %.
- **Renderer Canvas 2D**: mesas con sombra, borde activo, sangrado, marcas de centro y seguridad de vídeo, nombre de mesa; rejilla con subdivisiones; relleno y trazo con extremos, uniones, discontinuas y alineación; degradados y muestras; opacidad y modos de fusión; grupos y máscaras de recorte; **modo Contorno** (Ctrl+Y) con el color de capa; HiDPI. Dos capas: contenido (se repinta si cambia algo) y superposición (guías, resaltado, vistas previas de herramientas).
- **Rendimiento**: recorte por visibilidad y `Path2D` en caché por objeto. Medido con 10 000 objetos visibles: repintado completo ≈ 36 ms; durante pan y zoom el lienzo reutiliza el último mapa de bits y repinta con precisión 110 ms después, con **16,7 ms por fotograma de media (p95 17,3 ms)** en pan y en zoom (prueba e2e automatizada).
- **Interacción**: rueda = desplazamiento vertical, Mayús+rueda = horizontal, Ctrl+rueda (o pellizco) = zoom en el cursor, Espacio = mano temporal, botón central = mano; herramientas **Mano** (H) y **Zoom** (Z: clic acerca, Alt+clic aleja, arrastre = marco); máquinas de estado con pruebas. Las herramientas de selección resaltan el objeto bajo el cursor con el color de su capa (la selección llega en la Fase 4).
- **Reglas** dibujadas en Canvas con origen en la mesa activa, en las unidades del documento (pt, px, mm, cm, in) y marcas 1·2·5; **guías**: se crean arrastrando desde una regla, se mueven, se borran al devolverlas a la regla, se pueden ocultar (Ctrl+;) y bloquear (Alt+Ctrl+;), y todo es deshacible. Cada Espacio guarda y restaura su propia vista y se abre ajustado la primera vez.
- **Menú Ver y atajos** funcionales: Contorno, acercar/alejar, ajustar mesa/todo, 100 %, reglas, guías, bloquear guías, cuadrícula, ocultar mesas. (Ajustar a cuadrícula, guías inteligentes y ocultar bordes guardan su estado pero actúan en la Fase 4; Previsualizar píxeles no está implementado.)
- **Barra de estado**: zoom editable y con la escalera de valores, navegador de mesas con lista, coordenadas del cursor en las unidades del documento.
- Documentos de ejemplo `samples/demo.vict` (4 mesas inspiradas en la maqueta) y `samples/stress-10k.vict`; `pnpm samples:gen` los regenera con el core.
- Pruebas: 192 unitarias y 52 e2e en total (la fase añade unas 56 unitarias y 18 e2e).

### Decisiones tomadas (la spec no las cubría)
- No se añadió `bezier-js`: el aplanado, los límites exactos y las distancias son unas decenas de líneas propias con pruebas. Se reconsidera para proyecciones en la Fase 5.
- Opacidad de grupo aproximada: se multiplica por hijo (los hijos que se solapan no se componen como una unidad). Se corrige con una capa fuera de pantalla cuando haga falta.
- Los degradados radiales con escalado no uniforme se aproximan (círculo en lugar de elipse).
- Convenciones geométricas, de color y de selección documentadas en la spec 02. El rango de colores `gray` es «% de negro».
- Color de la rejilla: gris medio translúcido para verse sobre la mesa blanca y sobre el lienzo en ambos temas.

### Pendiente
- Texto e imágenes no se dibujan (Fases 7 y 11; las imágenes muestran un marcador).
- Los modificadores no se evalúan al pintar (Fase 9).
- Lo no verificado de la Fase 1 (instalador de Windows, Linux) sigue sin verificar; el rendimiento solo se midió en Windows.

## Fase 2 — Core del documento (en revisión)

### Añadido
- **Modelo** (`src/core/model`): documento → Espacios → mesas, guías, cuadrícula y capas → nodos (trazado, compuesto, forma viva, grupo, máscara, texto, imagen), apariencia, recursos (muestras, degradados, imágenes, fuentes, preajustes). Presets de mesa en pt (1 px = 1 pt). Fábricas, consultas, clonado con ids nuevos y matrices.
- **Comandos con Immer** (`src/core/commands`): cada comando es un dato + receta; `DocumentSession` guarda parches e inversos, fusiona pasos con `mergeKey`, límite de historial configurable (200), selección por paso, `dirty` respecto al último guardado y notificación de cambios. Deshacer/rehacer cruza Espacios y trae al frente el Espacio de la acción (regla 4 de la spec 04). Cambiar de Espacio, zoom y desplazamiento no son pasos del historial.
- **Subcapas**: `Layer.children` admite objetos y capas en una sola lista ordenada en z (`Layer.type = 'layer'`). Comandos `addLayer` (con capa madre), `moveLayer` (sin ciclos), `reorderLayer`, `removeLayer` y `updateLayer` sobre cualquier nivel; los objetos, la selección, el clonado y las muestras recorren las subcapas. Formato `.vict` versión 2 con migración 1 → 2 (los archivos y autoguardados anteriores se abren). Spec 02 actualizada.
- 40 comandos: documento, Espacios (añadir, eliminar, renombrar, color, excluir, duplicar, reordenar, guías, cuadrícula), mesas, capas, objetos (añadir, eliminar, transformar, propiedades, apariencia, organizar, agrupar, mover a capa/Espacio) y recursos.
- **Selección** (`src/core/selection`): seleccionar, añadir, alternar, todo, poda de ids.
- **Formato `.vict`**: ZIP con `manifest.json`, `document.json`, imágenes, fuentes y miniatura; validación estructural con la ruta del error (ids únicos, números finitos, Espacio activo existente…), migraciones por versión y rechazo de archivos de versión futura.
- **Autoguardado**: política pura (60 s, solo con cambios) en el core; en main, escritura atómica (temporal + renombrado) en `<userData>/autosave/<docId>.vict`; se borra al guardar, al volver al estado guardado o al cerrar limpio; al arrancar se ofrece recuperar; al cerrar la ventana main espera a que el renderer vuelque los cambios pendientes.
- **Interfaz conectada a documentos reales**: pestañas de documento (nuevo, abrir, guardar, guardar como, cerrar con aviso de cambios), barra de Espacios (crear, seleccionar, renombrar en línea, color, excluir de exportación, duplicar, eliminar con confirmación si hay contenido), Deshacer/Rehacer con su etiqueta (Ctrl+Z, Mayús+Ctrl+Z), Ctrl+N/O/S/W, Ctrl+Alt+N, diálogos modales y marca de cambios sin guardar. Se eliminaron los datos de ejemplo de pestañas y Espacios.
- IPC tipado para abrir/guardar (solo se guarda sin diálogo en rutas elegidas antes por el usuario) y autoguardado (ids validados).
- Pruebas: 135 unitarias (incluye 5 semillas × 1000 operaciones aleatorias que vuelven al estado inicial, recorrido aleatorio del historial e ida y vuelta `.vict` sin pérdida) y 32 e2e.

### Decisiones tomadas (la spec no las cubría)
- Los comandos no tienen `do/undo` literales: son una receta de Immer y la sesión guarda `patches`/`inversePatches` (como recomienda la spec 02). Su `label` es una clave (`space.add`) que la UI traduce.
- Tipos aprobados por el usuario tal como están, con `GradientStop.midpoint` opcional añadido (punto medio de la spec 06) y `TextStyle` mínimo que crecerá en la Fase 7 con campos opcionales. Definidos aquí: `Gradient`, `Swatch`, `ModifierInstance`, `Guide`, `TextStyle` (familia, estilo, tamaño), `LineParams` (longitud), `FontResource`/`ImageResource`.
- Un documento nuevo es A4 en mm, con Espacio, mesa y capa de nombres en español; el diálogo de Nuevo documento llega en la Fase 12.
- Una mesa y una capa por Espacio como mínimo (como Illustrator); eliminar la última no hace nada.
- Al rehacer también se trae al frente el Espacio de la acción.
- Mover a Espacio, Propiedades de Espacio y reordenar pestañas arrastrando existen en el core o están desactivados en la UI; se completan en las Fases 4 y 10.

### Pendiente
- Lo no verificado de la Fase 1 (instalador de Windows, Linux) sigue sin verificar.
- Abrir un `.vict` desde el sistema (doble clic / argumento), Guardar una copia, miniatura dentro del `.vict` y el hash de imágenes/fuentes (los calculará quien coloque la imagen).


## Fase 1 — Esqueleto (en revisión)

### Añadido
- Proyecto Electron + Vite + React 18 + TypeScript estricto; `contextIsolation`, `sandbox`, sin `nodeIntegration`, CSP estricta por `<meta>`, permisos web denegados, navegación y ventanas nuevas bloqueadas.
- Ventana sin marco con barra de título propia: logotipo, nueve menús con íconos y atajos (`Menu` con submenús y teclado), selector de espacio de trabajo y tres variantes de marco: `native-overlay` (Windows, botones nativos), `custom` (Linux) y `system` (barra del sistema).
- Layout completo de la maqueta (pantalla 3): barra de control, barra de herramientas (grupos, desplegables por clic sostenido de 300 ms o clic derecho, Alt+clic rota, una o dos columnas), pestañas de documento, barra de Espacios con menú contextual, lienzo vacío con reglas, columna de paneles vacíos (pestañas, contraer/expandir, arrastrar entre grupos, tira de íconos con ventana flotante) y barra de estado.
- Tokens oscuro/claro (`src/renderer/styles/tokens.css`), Inter incluida con la app, tooltips con nombre y atajo (500 ms).
- `<Icon>` con los 307 íconos del catálogo de la maqueta (generado con `pnpm icons:gen`; los `custom:` son los de la maqueta).
- Atajos de la spec 09 en `app/shortcuts.ts` (Fase 1 enlaza herramientas y paneles).
- Capa `src/main/platform/` (win32, linux) tras la interfaz común; fuentes e impresión son stubs hasta las Fases 7 y 11.
- Cadenas en `i18n/es.json` (claves tipadas).
- CI con matriz `windows-latest` + `ubuntu-latest` (lint, pruebas, e2e con xvfb, empaquetado) y configuración de `electron-builder` (NSIS + portable; AppImage, deb, rpm).
- Pruebas: 37 unitarias (Vitest) y 22 e2e (Playwright + Electron).

### Pendiente de verificar (no se pudo en la máquina de desarrollo)
- `pnpm build:win`: el empaquetado se detiene con `spawn EPERM` en este entorno; ejecutar fuera del sandbox/antivirus.
- Linux (X11 y Wayland, GNOME/KDE), `pnpm build:linux` y CI: sin probar.

### Decisiones tomadas
- React 18 (CLAUDE.md) y TypeScript 6 (`typescript-eslint` aún no soporta 7).
- Íconos desde el catálogo de la maqueta; no se usa `lucide-react` en esta fase.
- Menús dibujados en HTML (necesitan íconos); sin menú nativo en Windows/Linux.
- Datos de documento/Espacios y valores de la barra de control son de ejemplo (`app/placeholder.ts`), se reemplazan en la Fase 2.
- `VICTORIA_CHROME` (solo desarrollo) fuerza una variante de marco; `VICTORIA_SYSTEM_TITLEBAR=1` activa la barra del sistema en Linux hasta que existan Preferencias.
- Conflicto de spec resuelto en la revisión: `Alt+Ctrl+E` es de «Aplicar modificadores» (maqueta 14); «Exportar para pantallas» queda sin atajo (specs 08 y 09 actualizadas). Las specs 05 y 06 ya no mencionan el arrastre scrubby en campos numéricos.
