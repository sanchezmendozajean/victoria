# 03 · Herramientas

La **sensación de Illustrator** es el requisito principal. Esta spec describe el comportamiento esperado con detalle. Cada herramienta es una máquina de estados en `src/renderer/tools/<nombre>.ts`.

Convenciones: **Mayús** = restringir (45°, proporción), **Alt** = desde el centro / duplicar / alternar, **Ctrl** = selección temporal, **Espacio** = mano temporal (y, mientras se dibuja, mover lo que se está creando).

## Lista y prioridad

| Grupo | Herramienta | Tecla | v |
|---|---|---|---|
| Selección | Selección | V | 1 |
| | Selección directa | A | 1 |
| | Selección de grupos | (en grupo de A) | 1 |
| | Varita mágica | Y | 2 |
| | Lazo | Q | 1 |
| Dibujo | Pluma | P | 1 |
| | Añadir punto de ancla | + | 1 |
| | Eliminar punto de ancla | − | 1 |
| | Convertir punto de ancla | Mayús+C | 1 |
| | Curvatura | Mayús+~ | 1 |
| | Lápiz | N | 1 |
| | Suavizar | (grupo N) | 2 |
| | Borrador de trazado | (grupo N) | 2 |
| | Unir | (grupo N) | 2 |
| | Pincel de manchas (Blob) | Mayús+B | 2 |
| Formas | Rectángulo | M | 1 |
| | Rectángulo redondeado | — | 1 |
| | Elipse | L | 1 |
| | Polígono | — | 1 |
| | Estrella | — | 1 |
| | Segmento de línea | \ | 1 |
| | Arco | — | 2 |
| | Espiral | — | 2 |
| Texto | Texto | T | 1 |
| | Texto de área | — | 1 |
| | Texto en trazado | — | 1 |
| | Retocar texto | Mayús+T | 2 |
| Construcción | **Creador de formas** | Mayús+M | 1 |
| | Tijeras | C | 1 |
| | Cuchilla | — | 2 |
| | Borrador | Mayús+E | 2 |
| Transformar | Rotar | R | 1 |
| | Reflejar | O | 1 |
| | Escala | S | 1 |
| | Distorsionar (Shear) | — | 2 |
| | Transformación libre | E | 1 |
| Color | Cuentagotas | I | 1 |
| | Degradado | G | 1 |
| Mesas | Mesa de trabajo | Mayús+O | 1 |
| Vista | Mano | H | 1 |
| | Zoom | Z | 1 |
| | Rotar vista | Mayús+H | 2 |

Herramientas agrupadas se muestran como en Illustrator: triángulo en la esquina inferior derecha; mantener clic (300 ms) abre el desplegable; Alt+clic rota entre las del grupo.

---

## Selección (V)

- Clic sobre relleno o trazo selecciona el objeto (o grupo completo). Clic en vacío deselecciona.
- Mayús+clic añade/quita. Arrastre en vacío = marco de selección (toca = selecciona). De un recorte solo cuenta lo visible: lo que oculta la máscara no se toca.
- **Cuadro delimitador** con 8 tiradores: arrastrar escala; Mayús = proporcional; Alt = desde el centro. Fuera de una esquina (cursor curvo) = rotar; Mayús = pasos de 45°.
- Arrastrar objeto = mover; Mayús restringe a 45°; **Alt+arrastrar = duplicar**. Si el punto agarrado pasa sobre un nodo, cae exactamente en él y el cursor se vuelve blanco; al duplicar cuentan también los nodos del original. Ctrl+D = repetir última transformación.
- La caja delimitadora gira con el objeto. **Objeto › Transformar › Restablecer cuadro delimitador** la vuelve a alinear con la página sin mover ni cambiar el objeto: la rotación pasa de su transformación a su contenido (anclas de trazados y trazados compuestos, transformaciones de los hijos de un grupo); queda una escala uniforme del mismo área para que los trazos conserven su grosor. Una línea viva se convierte en trazado en el mismo paso. Formas vivas (rectángulo, elipse…), texto e imágenes no cambian.
- Doble clic en un objeto = **modo aislamiento** (barra gris flotante sobre la esquina superior izquierda del lienzo, junto a las reglas, con ruta "Capa 1 › Grupo"; Esc o doble clic fuera para salir). Vale para grupos (la unidad de selección pasa a ser su hijo) y, como en Illustrator, para un trazado, trazado compuesto o forma viva sueltos (la unidad es el propio objeto). El texto no se aísla: el doble clic lo edita. En un **trazado compuesto aislado**, la herramienta Selección trata cada subtrazado como un objeto independiente: clic lo selecciona (internamente, todas sus anclas), Mayús+clic añade o quita, el marco toma los subtrazados que toca, y la caja delimitadora (recta) mueve, escala y rota solo los elegidos; las flechas los desplazan. Alt+arrastrar los duplica dentro del mismo compuesto: cada copia queda justo encima de su original y es la que se mueve (Alt puede pulsarse o soltarse a mitad del arrastre; un solo paso de deshacer). Solo los subtrazados elegidos se contornean. Mientras haya subtrazados elegidos, también son lo que transforman los botones de reflejo y los campos del panel Transformar y de la barra de control (que muestran su caja), los diálogos Rotar/Escala/Reflejar/Mover, Ctrl+D y las herramientas Rotar, Reflejar y Escala (Alt copia dentro del compuesto). Mientras dura, todo lo demás se atenúa y ninguna herramienta de selección lo alcanza: Selección, Selección directa (anclas reveladas, clics, marco) y Lazo solo ven el objeto aislado. El botón **Aislar objeto** de la barra de control y de Propiedades hace lo mismo con el objeto seleccionado.
- Flechas: mover 1 pt (configurable); Mayús+flecha = 10 pt.
- Widgets de forma viva visibles (círculos de radio de esquina) y "Widget de tarta" en elipses.
- Pasar el cursor sobre un objeto **no** lo resalta (ninguna herramienta dibuja contorno al pasar). Lo que sí cambia es el cursor: sobre un trazado u objeto que un clic seleccionaría, la flecha lleva un **punto** bajo la punta, en su muesca abierta (Selección y Selección directa; sobre un nodo, Selección directa muestra el cuadro).
- Arrastrar para mover un documento pesado desplaza una imagen de los objetos movidos (con lo de debajo y lo de encima en su sitio); al soltar se redibuja. No aplica a objetos dentro de un grupo.

## Selección directa (A)

- Clic sobre un nodo lo selecciona (cuadro relleno); los demás del trazado se muestran huecos.
- **Al pasar el cursor sobre un nodo** (de cualquier trazado visible y desbloqueado, esté seleccionado o no) se muestra un cuadro algo mayor (8 px, relleno si ya está seleccionado): es el que tomará el clic, que lo selecciona directamente sin seleccionar antes el trazado.
- Clic sobre un segmento selecciona el segmento y muestra manejadores de sus nodos extremos.
- **Arrastrar un segmento curvo lo deforma** (reshape) moviendo ambos manejadores proporcionalmente, como Illustrator.
- Arrastrar un manejador:
  - nodo suave: el manejador opuesto gira para mantenerse colineal (conserva su longitud);
  - **Alt+arrastrar manejador** rompe la simetría → nodo de esquina;
  - Mayús restringe ángulo a 45°.
- Marco de selección directa selecciona nodos dentro.
- **Widgets de esquina viva**: al seleccionar nodos de esquina aparece un círculo pequeño; arrastrar redondea (todas las esquinas seleccionadas). Alt+clic en el widget cicla redonda → invertida → chaflán.
- Barra de control contextual con: convertir a esquina / a suave, mostrar/ocultar manejadores, eliminar nodos, cortar trazado en nodo, unir extremos (Ctrl+J), promediar (Alt+Ctrl+J).
- Al aplicar sobre una forma viva: aviso y conversión a trazado. Si **todas** las anclas de una forma viva están seleccionadas (por ejemplo, con un marco que la abarca entera), arrastrarlas solo la desplaza: se mueve entera, sigue siendo viva y no hay aviso; el aviso queda para cuando se mueven solo algunas de sus anclas. **Excepción: la línea** (Segmento de línea) se convierte sin aviso, en el mismo paso de deshacer que el movimiento, porque no tiene parámetros que perder (su longitud es la distancia entre sus dos anclas).

## Pluma (P) — comportamiento exacto

Estados: `idle` → `placing` → (`draggingHandle`) → `placing` … → `done`.

1. **Clic** = nodo de esquina sin manejadores (segmento recto).
2. **Clic y arrastrar** = nodo suave; el arrastre define el manejador de salida, el de entrada es simétrico.
3. Durante el arrastre:
   - **Alt** rompe el manejador: a partir de ahí solo se mueve el de salida.
   - **Espacio** mueve el nodo que se está colocando.
   - **Mayús** restringe a 45°.
4. **Clic sobre el último nodo colocado** retrae su manejador de salida (el siguiente segmento sale recto). **Arrastrar desde el último nodo** crea un nuevo manejador de salida independiente.
5. **Banda elástica**: previsualización del siguiente segmento siguiendo el cursor (activada por defecto).
6. **Cerrar**: al pasar sobre el primer nodo el cursor muestra "○"; clic cierra; clic+arrastrar cierra con curva.
7. **Terminar abierto**: Esc, Enter, Ctrl+clic en vacío, o cambiar de herramienta.
8. **Continuar un trazado**: pasar sobre el extremo de un trazado abierto (cursor "/") y hacer clic continúa ese trazado. Clic en el extremo de *otro* trazado abierto los une.
9. **Auto añadir/eliminar**: sobre un segmento del trazado seleccionado el cursor cambia a "+" y añade nodo; sobre un nodo cambia a "−" y lo elimina (desactivable en Preferencias).
10. **Ctrl** mantenido = Selección directa temporal. **Alt** sobre un nodo existente = Convertir punto de ancla temporal.
11. Cursores: pluma con "*" (nuevo trazado), "/" (continuar), "○" (cerrar), "+", "−", "^" (convertir).
12. **Nodo existente bajo la pluma**: al pasar sobre un nodo de cualquier objeto visible y desbloqueado (seleccionado o no), el nodo se resalta (cuadrado relleno más grande). Un clic coloca un ancla nueva exactamente encima: no selecciona ni modifica el objeto existente. Mientras el nodo está resaltado no se muestran las guías de alineación. Las acciones de arriba tienen prioridad: cerrar, continuar un extremo, y auto añadir/eliminar sobre el trazado seleccionado.

## Curvatura (Mayús+~)

Como Illustrator: cada clic coloca un nodo y la curva pasa *suavemente* por todos los puntos; doble clic o Alt+clic = nodo de esquina; doble clic sobre nodo alterna suave/esquina; arrastrar un nodo existente lo mueve y la curva se recalcula. Previsualización en vivo del segmento siguiente.

## Convertir punto de ancla (Mayús+C)

Clic en nodo suave → esquina (retrae manejadores). Arrastrar desde nodo de esquina → suave. Arrastrar un manejador → lo mueve independiente.

## Lápiz (N)

Trazo a mano alzada simplificado con el algoritmo de ajuste de curvas de Schneider (fidelidad configurable 1–5, como Illustrator: "Precisión ↔ Suavizado"). Cerrar si el final queda a < N px del inicio (Alt fuerza cerrar). Editar trazado seleccionado si se empieza cerca de él.

## Formas (M, L, poligono, estrella, línea)

- Arrastrar define tamaño desde una esquina; **Alt** desde el centro; **Mayús** proporción 1:1; **Espacio** mueve mientras se dibuja.
- **Clic sin arrastrar** abre diálogo con dimensiones exactas.
- Polígono: flechas ↑/↓ durante el arrastre cambian lados; estrella: ↑/↓ puntas, Ctrl mantiene radio interno.
- Todas crean **formas vivas** (panel Propiedades › Forma muestra sus parámetros).
- Elipse: sus dos controles de sector (ángulo inicial y final) cuelgan **18 px por fuera** del contorno, unidos a él por un trazo corto, para no quedar bajo los tiradores laterales de la caja delimitadora (a 0°, 90°, 180° y 270° coincidían y redimensionar cambiaba el ángulo).

## Texto (T), Texto de área, Texto en trazado

Ver `07-texto.md`. Resumen:
- T + clic en vacío = texto de punto. T + arrastre = texto de área (caja). T sobre un trazado cerrado = texto de área dentro de esa forma. T sobre un trazado abierto = texto en trazado.
- Esc sale de edición y deja el objeto seleccionado con Selección.

## Creador de formas (Mayús+M) — imprescindible

1. Requiere ≥ 1 objeto seleccionado. Calcula la **disposición plana** (planar arrangement) de todas las regiones y aristas formadas por los contornos seleccionados.
2. Hover: la región bajo el cursor se resalta con una malla gris (patrón de puntos) y su contorno en el color de la capa. Una región es un área conectada: si un contorno se toca a sí mismo en un punto (por ejemplo, un círculo tangente a dos lados de un rectángulo deja su esquina unida al resto solo por ese punto), cada parte es una región propia (`core/geometry/pinch.ts`, tolerancia 0,001 pt). Igual en Buscatrazos › Dividir.
3. **Clic** en una región = la convierte en forma independiente.
4. **Arrastrar** a través de varias regiones = las **une** (se dibuja una línea roja de recorrido).
5. **Alt + clic/arrastrar** = **elimina** regiones o aristas (cursor con "−"). Alt sobre una arista abierta elimina ese segmento.
6. El color del resultado: el de la región de origen (por defecto) o la muestra activa (opción).
7. Opciones (doble clic en el ícono): detección de huecos, considerar trazados abiertos como cerrados, modo de color, resaltar trazado al editar.
8. Implementación: `core/geometry/planar.ts` — aplanar curvas con tolerancia adaptativa solo para *detectar intersecciones*; los resultados deben conservar Béziers originales (dividir curvas en los parámetros t de intersección, no poligonizar).

### Reglas añadidas en la Fase 8
- Las regiones son la **disposición plana** de las hojas con contorno de la selección (Dividir de `core/commands/pathfinder.ts`); cada región recuerda qué objetos la cubren y toma el aspecto del más alto.
- **Clic** en una región: toda la selección se convierte en sus regiones (cada una, un objeto independiente) en un paso de deshacer. **Arrastrar** por varias: las une en una (la primera región da el aspecto) y el resto quedan sueltas. **Alt + clic/arrastrar**: elimina las regiones tocadas.
- El resultado de cada edición queda seleccionado y la disposición se recalcula con él, así que se puede seguir editando.
- Resaltado: región bajo el cursor con trama de puntos grises y contorno en el acento; durante el arrastre, las regiones visitadas y la línea roja del recorrido (Alt: contorno rojo).
- **Pendiente**: opciones de la herramienta (huecos, trazados abiertos como cerrados, modo de color), eliminar aristas abiertas con Alt, y elegir como color la muestra activa.

## Tijeras (C)

Clic sobre un segmento o nodo divide el trazado ahí (dos nodos superpuestos).

## Rotar (R), Reflejar (O), Escala (S)

- Clic = fijar punto de origen (cruz azul); la cruz también se puede arrastrar. El origen se ajusta a los nodos (también los de la selección), las guías y las guías inteligentes, y con estas herramientas un clic sobre una guía no la mueve. Arrastrar fuera de la cruz = transformar, alrededor de un punto que no cambia durante el gesto. **Alt+clic** = origen + diálogo numérico. **Enter** o doble clic en la herramienta = diálogo con "Copiar" y "Previsualizar".
- Mayús restringe a 45° / proporcional.

## Transformación libre (E)

Mismo cuadro que Selección más widget lateral con modos: restringir, transformación libre, distorsión de perspectiva, distorsión libre (estas dos últimas producen geometría real, no modificador) e inclinar.

### Reglas añadidas en la Fase 11 (etapa 11.2)
- **Widget**: columna de cinco botones a la derecha de la caja (Restringir, Transformación libre, Distorsión de perspectiva, Distorsión libre, Inclinar). El modo se recuerda mientras la ventana siga abierta; empieza en Transformación libre. Los botones son glifos dibujados sobre el lienzo; al pasar el cursor, el nombre aparece en la etiqueta de medida.
- **Inclinar**: solo los lados son asas; arrastrar el superior o el inferior inclina en horizontal y uno lateral en vertical, con el lado opuesto fijo (cada lado se desliza sobre su propia línea). Es una transformación afín: formas vivas, texto e imágenes se conservan.
- **La caja se recuerda**: tras perspectiva, distorsión libre o inclinación mantiene su forma y el siguiente arrastre parte de ella (la distorsión se recalcula desde los originales). Sigue a los objetos si se mueven y vuelve con Deshacer; se pierde al salir de la herramienta, cambiar la selección o editar los objetos de otra forma. Cada modo tiene la suya.
- **Mover, escalar y rotar** son los de Selección (la herramienta delega en ella). En *Restringir* cualquier asa escala en proporción, como si se mantuviera Mayús.
- **Transformación libre**: Ctrl sobre un lado = **sesgo** (el lado opuesto no se mueve, el arrastrado se desliza a lo largo de sí mismo; es una transformación, la forma viva se conserva); Ctrl sobre una esquina = **distorsión libre** de esa esquina; Ctrl+Alt+Mayús sobre una esquina = **perspectiva**. La distorsión con Ctrl solo funciona con la caja sin girar.
- **Distorsión libre**: una esquina sigue al puntero (Mayús = 45°); un lado arrastra sus dos esquinas. El mapa es bilineal.
- **Distorsión de perspectiva**: solo las esquinas son asas; una esquina se mueve a lo largo de una arista (la dirección dominante del arrastre) y la vecina de esa arista se mueve al revés, de modo que queda un trapecio simétrico. El mapa es proyectivo (homografía); más allá de la línea de fuga los puntos se mantienen finitos.
- **Resultado**: las formas vivas y las esquinas vivas pasan a trazados normales, los grupos y trazados compuestos se distorsionan por dentro con sus transformaciones, y los manejadores se mueven con las anclas (aproximación de las curvas; no se añaden anclas). **Texto e imágenes no se pueden distorsionar**: aviso y sin cambios.
- Cada arrastre se calcula siempre desde los objetos tal como estaban al empezar (no se acumulan errores), es **un solo paso de deshacer** y Esc lo revierte.

## Mezcla (Objeto › Mezcla)

Interpola entre dos o más objetos: genera objetos intermedios que pasan gradualmente de la forma y el aspecto de uno a los del siguiente (como Objeto › Mezcla de Illustrator). **Esta primera versión es solo por menú; la herramienta Mezcla (W) y la mezcla por «eje» (espina) quedan pendientes.**

- **Crear (Alt+Ctrl+B)**: con al menos dos trazados o formas vivas de un solo contorno seleccionados (texto, imágenes, grupos y trazados compuestos se ignoran). Los objetos se toman de abajo arriba en el orden de apilado. El resultado es **un grupo** que contiene los objetos clave (copias, con la geometría ya aplicada) y, entre cada par consecutivo, los pasos intermedios; ocupa el lugar del objeto de más arriba. Abre el **modal «Opciones de mezcla»** con la mezcla ya creada como vista previa: cambiar los *Pasos* la actualiza al instante, **Aceptar** (Intro) la conserva y **Cancelar** (Esc) la deshace por completo. 
- **Pasos**: número de objetos intermedios entre cada par (1–1000, por defecto 5; se recuerda para las próximas mezclas). **Opciones de mezcla…** (con una mezcla seleccionada) abre el mismo modal sin Cancelar: cada valor se aplica al instante (un paso de deshacer por valor).
- **Equidistantes** (casilla del modal; por defecto desactivada y recordada): por defecto los pasos se reparten a partes iguales de la interpolación, de modo que si los objetos crecen el espacio *entre* ellos cambia. Con *Equidistantes* se colocan los pasos para que el hueco entre cada objeto y el siguiente sea el mismo, medido sobre la recta que une los centros de los dos objetos clave (la extensión de cada objeto sobre esa recta crece linealmente de un extremo al otro). Si no es posible (mismo centro, o los objetos crecen más deprisa de lo que avanzan) se usan pasos iguales. Se guarda en `blend.equidistant`.
- **Forma**: se igualan los números de anclas dividiendo por la mitad el tramo más largo del contorno que tiene menos; en contornos cerrados se invierte el sentido si es distinto y se elige el ancla de partida que mejor alinea ambos contornos. Posición de anclas y manejadores se interpolan linealmente. Si uno es abierto y el otro cerrado, la mezcla es abierta.
- **Aspecto**: relleno, trazo (color, grosor), opacidad del elemento y opacidad del objeto se interpolan; los colores en RGB. Lo que no se puede interpolar (degradados, pilas de aspecto distintas) toma el valor del extremo más cercano.
- **Mezcla viva**: el grupo guarda cuáles son sus objetos clave (`GroupNode.blend`) y **reacciona a ellos**: al mover, deformar, recolorear o cambiar el trazo de un objeto clave (con Selección directa, o con Selección aislando el grupo con doble clic), los pasos se regeneran solos **en el mismo paso de deshacer** de esa edición. La regeneración la hace `DocumentSession.run` tras cada comando, comparando una huella de los objetos clave (`blend.sig`); los pasos conservan sus ids. Mover, girar o escalar el grupo entero lo transforma sin regenerar.
- **Los pasos no son objetos independientes**: un clic sobre un paso selecciona la mezcla entera; con el grupo aislado solo se pueden seleccionar los objetos clave (también con marco), y Selección directa solo muestra y edita las anclas de los objetos clave.
- Si se elimina un objeto clave (quedan menos de dos), la mezcla deja de ser viva: queda un grupo normal con los objetos clave que sobrevivan.
- **Expandir**: la mezcla deja de ser viva; el grupo y todos los objetos se conservan.
- **Liberar (Alt+Mayús+Ctrl+B)**: desaparecen los pasos y vuelven los objetos clave como trazados separados (las formas vivas pasan a trazados).
- Copiar o duplicar una mezcla viva conserva su condición de viva.

## Cuentagotas (I)

Clic sobre objeto: copia apariencia (relleno, trazo, opacidad, atributos de texto) al seleccionado. Alt+clic: aplica la apariencia del seleccionado al clicado. Mayús+clic: solo color de la parte clicada.

## Degradado (G)

Barra anotadora sobre el objeto: arrastrar define dirección; puntos de color editables en el lienzo (doble clic abre selector; Alt+arrastrar un punto deja el original y mueve una copia del mismo color); el cursor dice qué se puede hacer: mano sobre paradas, puntos medios, extremo y relación de aspecto (puño al arrastrar), mover sobre el origen, flecha con + sobre el eje (un clic añade parada) y cruz en el resto (arrastrar define un degradado nuevo); con las guías activas, el inicio de un degradado nuevo, el origen y el extremo se ajustan a guías, cuadrícula, mesas y guías inteligentes (bordes, centros y anclas, también los del propio objeto); con Mayús el extremo va a pasos de 45° sin ajustarse; paradas, puntos medios y relación de aspecto no se ajustan (se deslizan sobre una línea fija); arrastrar el extremo cuadrado = longitud; círculo = rotación; en radial, el punto punteado = relación de aspecto.

## Mesa de trabajo (Mayús+O)

Ver `04-espacios-y-mesas.md`.

## Mano (H / Espacio) y Zoom (Z)

- Espacio mantenido en cualquier herramienta (salvo editando texto) = mano.
- Zoom: clic acerca, Alt+clic aleja, arrastrar = zoom animado (scrubby) o marco. Alt+rueda = zoom en cursor; rueda = desplazamiento vertical; Ctrl+rueda (o Mayús+rueda) = horizontal. Rango 3 %–64 000 %.
- Ctrl+0 ajustar mesa, Alt+Ctrl+0 ajustar todo, Ctrl+1 100 %.

## Guías inteligentes (Ctrl+U)

Imprescindibles para la sensación Illustrator:
- Etiquetas magenta: "ancla", "trazado", "centro", "intersección", "alinear".
- Líneas de alineación con otros objetos (bordes y centros), guías de ángulo (0, 45, 90…), etiquetas de medida (Δx, Δy, ancho, alto, ángulo) junto al cursor.
- Ajuste a punto (snap) con tolerancia de 4 px de pantalla.
- **También al redimensionar**: al arrastrar un tirador de la caja de selección (o de una mesa de trabajo), el borde o la esquina arrastrados se ajustan a guías, cuadrícula, mesas y a bordes y centros de otros objetos, solo en los ejes que mueve ese tirador, y se dibujan las líneas y etiquetas. Con la caja girada no hay ajuste. Una mesa no se ajusta a sus propios bordes anteriores.
- **También al arrastrar anclas y manejadores** (Selección directa): el ancla (o el manejador) bajo el cursor se ajusta a guías, cuadrícula, mesas, bordes y centros de otros objetos y, además, a las **anclas** de los demás objetos y a las anclas **del propio trazado que no se mueven** (etiqueta «ancla»; en un trazado compuesto, también las de sus otros subtrazados), en los dos ejes; si un ancla queda a menos de la tolerancia **como punto**, el punto arrastrado cae **exactamente sobre ella** (prioridad sobre el ajuste eje por eje, que lo dejaría al lado si otro borde o centro estuviera más cerca en un eje); el resto de anclas seleccionadas sigue la corrección. Con Mayús (restricción de ángulo del manejador) el manejador no se ajusta. **A trazados**: si no hay otro ajuste, el punto arrastrado se pega al trazado más cercano de otro objeto **o a un segmento del propio trazado que no cambia** (ninguna de sus dos anclas se mueve; en un trazado compuesto, también los segmentos de sus otros subtrazados) (etiqueta «trazado»); si ya se alineó en un eje con una guía, una ancla, etc., se desliza hasta donde un trazado cruza esa alineación (etiqueta «intersección»). Se ajusta al vector del trazado (el centro del trazo), no a su grosor; texto y pasos generados de una mezcla viva no cuentan. Los puntos de ajuste se calculan una vez al empezar el arrastre.
- Indicadores de espaciado igual entre objetos (flechas rosas) — v2.

## Otros ajustes

Ajustar a cuadrícula, ajustar a píxel (para íconos: alinear a la cuadrícula de píxeles), reglas (Ctrl+R) con guías arrastrables, guías bloqueables.

---

## Reglas añadidas en la Fase 5 (dibujo)

Reglas de comportamiento que la spec no cubría y que se implementaron como lo hace Illustrator, o por decisión explícita. Cada una tiene su prueba.

### Pluma

- El trazado vive en el documento desde el primer clic. **Cada ancla (con su arrastre de manejador) es un paso de deshacer**: Ctrl+Z quita el último punto y, con un solo punto, el trazado entero.
- **Alt durante el arrastre** congela el manejador de entrada donde estaba y lo mantiene congelado hasta soltar (el nodo pasa a esquina); no vuelve a ser simétrico si se suelta Alt.
- **Espacio** durante el arrastre mueve el ancla que se está colocando; el manejador conserva su distancia respecto a ella.
- **Mayús** en un clic restringe el ancla a 45° respecto al ancla anterior; en un arrastre restringe el manejador.
- **Cerrar**: clic sobre el primer ancla (cursor ○, con al menos 2 anclas) cierra y termina el trazado. Arrastrar al cerrar da al primer ancla manejadores simétricos (suave); con Alt solo gira el de salida. Cerrar es un solo paso de deshacer.
- **Terminar abierto**: Esc, Intro, Ctrl+clic en vacío o cambiar de herramienta. Un trazado de un solo ancla se descarta al terminar.
- **Continuar**: clic sobre el extremo de cualquier trazado abierto (visible y desbloqueado) lo continúa; si es su primer ancla, el trazado se invierte. Clic sobre el extremo de *otro* trazado abierto mientras se dibuja los **une** y termina.
- **Añadir/eliminar automático**: solo actúa sobre trazados **seleccionados**, incluidas las partes de un trazado compuesto (segmento: «+»; ancla: «−»). Si una parte queda con menos de dos anclas desaparece solo esa parte. Sobre una forma viva la convierte en trazado en el mismo paso. Opcional en Preferencias (Ctrl+K).
- **Ctrl** = Selección directa para ese clic; **Alt sobre un ancla** = Convertir punto de ancla para ese clic.
- Cursores: pluma plana mientras se dibuja; «*» (nuevo), «/» (continuar), «○» (cerrar), «+», «−», «^» (convertir; también al pasar sobre el último ancla).

### Añadir, eliminar y convertir ancla; Tijeras

- Estas herramientas actúan sobre cualquier trazado visible y desbloqueado bajo el cursor (los seleccionados tienen prioridad), no solo sobre los seleccionados.
- Sobre una **forma viva** convierten a trazado **sin aviso** y en el mismo paso de deshacer (el aviso de «convertir» es de Selección directa).
- Eliminar ancla conserva los manejadores de los vecinos (no «reajusta» la curva); un trazado que queda con menos de 2 anclas desaparece.
- Convertir: clic en ancla suave → esquina; arrastrar desde un ancla → suave con manejadores simétricos; arrastrar un manejador lo mueve de forma independiente y deja el ancla en esquina.
- Tijeras: un trazado abierto cortado en un ancla interior (o dentro de un segmento) da dos trazados con anclas coincidentes; uno cerrado da un trazado abierto con las dos anclas del corte. Cortar un ancla extremo no hace nada. En un trazado compuesto (con Tijeras o «Cortar en ancla») las partes cortadas siguen dentro del compuesto, que queda seleccionado.

### Curvatura

- La curva es un spline Catmull-Rom uniforme expresado en Béziers (el trazado resultante es editable con Selección directa). Los extremos salen rectos hasta que hay tercer punto.
- Clic = suave, Alt+clic = esquina, doble clic sobre el último punto colocado = alterna suave/esquina sin añadir otro; clic sobre el primero cierra (≥ 3 puntos). Arrastrar un ancla del trazado seleccionado lo mueve y recalcula la curva; doble clic sobre un ancla alterna suave/esquina; clic sobre un segmento añade un punto.

### Lápiz

- Ajuste de Schneider con tolerancia **2,5 px de pantalla** (fidelidad 3 de Preferencias; 1–5 = 5, 3,5, 2,5, 1,75 y 1 px). Cierra si termina a menos de 8 px del inicio, o con Alt.
- Si el trazo **empieza** en el extremo de un trazado abierto lo continúa; si **termina** en el extremo de otro, los une. **Pendiente**: editar/redibujar el tramo central de un trazado.

### Formas

- Rectángulo (M), rectángulo redondeado (radio recordado, 12 pt), elipse (L), polígono, estrella y línea (\). Arrastrar crea una **forma viva** como un único paso de deshacer. Alt desde el centro, Mayús 1:1 (línea: 45°), Espacio la mueve mientras se arrastra, Esc la descarta.
- Polígono y estrella se dibujan **desde el centro**; el ángulo del arrastre las gira y Mayús las deja derechas. ↑/↓ cambian lados/puntas durante el arrastre; Ctrl en la estrella mantiene fijo el radio interior. Estrella: radio interior = 50 % del exterior.
- **Clic sin arrastrar** abre el diálogo de dimensiones exactas (rectángulo: ancho, alto y radio si es redondeado; elipse: ancho y alto; polígono: radio y lados; estrella: radios y puntas; línea: longitud y ángulo, positivo en sentido antihorario).
- La línea es un objeto solo con trazo.

### Widgets de forma viva y esquinas vivas

- Visibles con Selección y Selección directa sobre formas vivas seleccionadas (hasta 24 objetos). Rectángulo: un círculo por esquina; **arrastrar cambia las cuatro esquinas, Alt solo esa**. Si con Selección directa hay anclas seleccionadas del rectángulo, solo esas esquinas muestran su círculo y arrastrar redondea solo esas (Alt, solo la del círculo arrastrado); Alt+clic cicla redonda → invertida → chaflán (todo el rectángulo). Polígono y estrella: un widget en el vértice superior para todos los vértices. Elipse: dos tiradores de **tarta** (inicio y fin).
- En trazados, Selección directa muestra un widget en cada ancla de esquina seleccionada cuyos vecinos son segmentos rectos (`Anchor.cornerRadius`, ver spec 02). El radio se reduce hasta la mitad del segmento más corto.
- Un widget en reposo está a 14 px de pantalla de su esquina, y sigue al radio cuando este es mayor.

### Acciones sobre anclas (barra de control y menú Objeto)

- **Suprimir** con anclas seleccionadas elimina las anclas (un paso de deshacer, varios trazados a la vez); sin anclas, elimina los objetos.
- **Unir (Ctrl+J)**: con dos anclas extremo seleccionadas las une (del mismo trazado: lo cierra; también extremos de subtrazados de un trazado compuesto, que se unen dentro de él); con trazados abiertos seleccionados, uno solo se cierra y varios se encadenan por sus extremos más cercanos. Si los extremos no coinciden se añade un segmento recto. Las anclas se toman donde se ven en la página: cada trazado tiene su propia transformación (una copia movida conserva sus anclas locales), así que las del otro trazado se pasan al marco del que se queda antes de unir; también en el lápiz al terminar sobre otro trazado.
- **Promediar (Alt+Ctrl+J)** pregunta el eje: *Horizontal* alinea los puntos en la misma Y, *Vertical* en la misma X, *Ambos* los junta. Sin anclas seleccionadas actúa sobre todas las de los trazados seleccionados.
- **Cortar en el ancla**, **convertir a esquina/suave** y **mostrar/ocultar manejadores** están en la barra de control con Selección directa.
