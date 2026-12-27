# 05 · Modificadores

Equivalente a **Efectos de Illustrator** (menú Efecto › secciones de Illustrator). **No** se incluyen los efectos tipo Photoshop.

## Concepto

Un **Modificador** es una operación no destructiva añadida a la apariencia de un objeto, de un relleno o de un trazo concreto. Se evalúa en cada render (con caché). Se puede:

- **Activar/desactivar** (ojo), **reordenar** (arrastrar), **editar** (doble clic abre su diálogo con Previsualizar), **duplicar**, **eliminar**.
- **Aplicar**: vuelve permanente el resultado (como "Expandir apariencia") y elimina el modificador.
- Guardar como **preajuste** del documento.

### Tipos

| Tipo | Afecta estructura | Ejemplo | Al aplicar |
|---|---|---|---|
| **Estructural** | Sí: produce nueva geometría | Redondear esquinas, Desplazar trazado, Zigzag | Reemplaza los nodos del objeto |
| **De apariencia** | No: solo cómo se pinta | Sombra paralela, Resplandor | Se rasteriza a imagen o se separa en objetos (sombra → objeto aparte) |

Cada modificador declara en su registro `affectsGeometry: boolean`. La UI lo indica con un ícono distinto en el panel Apariencia (nodo ◇ para estructural, gota/halo para apariencia).

### Contrato

```ts
interface ModifierDef<P> {
  id: string;                     // 'round-corners'
  name: string;                   // clave i18n
  icon: string;                   // id del catálogo de íconos
  category: 'path' | 'distort' | 'convert' | 'pathfinder' | 'stylize' | 'warp';
  affectsGeometry: boolean;
  defaults: P;
  schema: ParamSchema<P>;         // genera el diálogo automáticamente
  apply(input: Geometry, params: P, ctx: ModifierContext): Geometry | AppearanceOutput;
}
```

- `Geometry` = lista de trazados Bézier (más fillRule).
- Funciones **puras y deterministas** (los aleatorios usan `seed` guardado en los parámetros).
- Caché por `(objectVersion, modifierStackHash)`.
- Los modificadores estructurales se evalúan antes que los de apariencia, respetando el orden dentro de cada grupo.
- La caja delimitadora mostrada con Selección puede usar geometría **original** o **evaluada** (Preferencia "Usar límites de previsualización", igual que Illustrator).

## Catálogo

### Trazado (Path)
| Modificador | Parámetros | Estructural | v |
|---|---|---|---|
| Desplazar trazado (Offset) | distancia, unión, límite de inglete | Sí | 1 |
| Contornear trazo (Outline stroke) | — | Sí | 1 |
| Contornear objeto | — | Sí | 2 |

### Buscatrazos vivo (Pathfinder)
Sobre un **grupo**: Unir, Menos frente, Intersecar, Excluir, Dividir, Recortar, Combinar, Cortar, Contorno, Menos detrás. Parámetro: precisión. Estructural. v1 (Unir, Menos frente, Intersecar, Excluir); resto v2.

### Distorsionar y transformar
| Modificador | Parámetros | Estructural | v |
|---|---|---|---|
| Redondear esquinas | radio | Sí | 1 |
| Zigzag | tamaño (abs/rel), crestas por segmento, suave/esquina | Sí | 1 |
| Fruncir y engordar (Pucker & Bloat) | −200…200 % | Sí | 1 |
| Retorcer (Twist) | ángulo | Sí | 2 |
| Hacer áspero (Roughen) | tamaño, detalle, suave/esquina, semilla | Sí | 1 |
| Transformar | escala, mover, rotar, reflejar, copias, punto de origen | Sí | 1 |
| Distorsión libre | 4 esquinas | Sí | 2 |
| Pintar con trazos (Scribble) | — | Sí | 2 |

### Deformar (Warp)
Arco, Arco inferior, Arco superior, Arcada, Abultar, Concha inferior, Concha superior, Bandera, Onda, Pez, Ascenso, Ojo de pez, Inflar, Apretar, Torcer. Parámetros: horizontal/vertical, curvatura, distorsión H y V. Estructural. v1: Arco, Bandera, Onda, Inflar; resto v2.

### Convertir en forma
Rectángulo, Rectángulo redondeado, Elipse (tamaño absoluto o relativo). Estructural. v2.

### Semitono (degradado de puntos)
Categoría Convertir. Estructural, v1. Sustituye los contornos cerrados por una rejilla de círculos cuyo radio sigue una rampa; es el «degradado de bolitas». Tiene **parámetros de dibujado propios** (no lee el `Paint` del relleno): para que el color acompañe, se pinta el relleno con el mismo degradado.

| Parámetro | Valores | Defecto |
|---|---|---|
| Rejilla | tresbolillo (filas desplazadas medio paso, distancia entre vecinos = separación) / cuadrada | tresbolillo |
| Separación | pt, ≥ 0,5 | 12 |
| Ángulo de la rejilla | −180…180° | 0 |
| Degradado | lineal (a lo largo del ángulo; 0° = izquierda→derecha, 90° = arriba→abajo) / radial (desde el centro de la caja) | lineal |
| Ángulo | −180…180° (solo lineal) | 90 |
| Inicio / Fin | 0–100 % de la rampa entre los que el radio pasa del inicial al final | 0 / 100 |
| Radio al inicio / al final | pt; invertirlos invierte el sentido | 0,5 / 5 |
| Puntos en el borde | centro dentro del contorno / punto entero dentro | centro dentro |

- La rampa se mide sobre la caja de la geometría que recibe el modificador; la rejilla gira alrededor de su centro.
- Se descartan los puntos con radio < 0,05 pt y los contornos abiertos se ignoran (no producen puntos). La regla de relleno del objeto decide qué es «dentro» (los huecos quedan sin puntos).
- Los puntos se orientan igual y se pintan con regla `nonzero`: si el radio supera media separación, se funden.
- **No se deforma con la transformación del objeto**: los puntos se calculan en el espacio al que lleva la transformación propia del objeto (escala, inclinación, giro) y se devuelven a su espacio local, así que en la página son siempre círculos del radio y la separación indicados, aunque el objeto se redimensione sin proporción; al estirarlo cambia el número de puntos, no su forma. Los ángulos y la rampa también se miden sobre la página. (El `ModifierContext` lleva `transform`.) **Limitación**: solo cuenta la transformación del propio objeto, no la de los grupos que lo contienen.
- **Tope de 20 000 puntos**: si la rejilla lo supera, la separación crece lo justo para respetarlo (determinista).
- Aplicar modificadores deja los puntos como trazados reales (círculos de 4 nodos).

### Estilizar (apariencia)
| Modificador | Parámetros | Estructural | v |
|---|---|---|---|
| Sombra paralela | modo, opacidad, X, Y, desenfoque, extensión, color | No | 1 |
| Resplandor exterior | modo, color, opacidad, desenfoque | No | 1 |
| Resplandor interior | modo, color, opacidad, desenfoque, centro/borde | No | 2 |
| Desenfoque gaussiano | radio | No | 1 |
| Desvanecer (Feather) | radio | No | 2 |
| Añadir puntas de flecha | (heredado; preferir panel Trazo) | No | — |

El **Desenfoque gaussiano** es el único desenfoque propio: un solo parámetro (radio en pt; σ = radio / 2, igual que el desenfoque de la sombra). Desenfoca el propio objeto (o solo el relleno/trazo en el que se coloque), no una sombra. No hay variantes artísticas (movimiento, radial, etc.): ver «Qué NO hacer» en `CLAUDE.md`. Al «Aplicar modificadores» se pierde (no hay desenfoque en geometría vectorial) y el objeto queda nítido; en PDF no se aplica y el objeto se dibuja nítido con un aviso.

Los de apariencia se renderizan con `ctx.filter`/`shadowBlur` en Canvas y como `<filter>` en SVG; en PDF se rasterizan a 300 ppp.

## UI

- Menú **Modificador** en la barra de menú, con submenús por categoría (cada entrada con ícono) y arriba: "Aplicar último modificador" (Mayús+Ctrl+E) y "Último modificador…" (Alt+Mayús+Ctrl+E).
- Botón **fx** en panel Apariencia y en panel Propiedades.
- Diálogo generado por `schema`: campos numéricos con rueda del ratón y expresiones aritméticas (ver specs/10 · Comportamiento de los campos numéricos), deslizadores, casilla **Previsualizar** (activa por defecto), botones Cancelar/Aceptar.
- **Objeto › Aplicar modificadores** (equivale a Expandir apariencia).

## Reglas añadidas en la Fase 9

- **Dónde viven**: un modificador del objeto es un elemento `{ kind: 'modifier', mod }` de la lista de apariencia (orden = orden de ejecución); `ModifierInstance.params` solo guarda números, textos y booleanos (los colores, como `#rrggbb`; las longitudes, en pt). Un modificador puede actuar sobre **un solo relleno o trazo** (`item.modifiers`, anidado bajo esa fila) o sobre **todo el objeto** (entradas `kind: 'modifier'`, al final de la lista).
- **Motor**: `core/modifiers` (registro, `evaluateNode`, una función pura por modificador). Los estructurales corren primero y en orden sobre los contornos base; los de apariencia solo describen un efecto (sombra, resplandor). La evaluación se cachea por nodo (los nodos son inmutables).
- **Qué usa la geometría evaluada**: el pintado y la selección por clic. **La caja delimitadora que se muestra y la alineación usan los contornos originales** (como Illustrator sin «límites de previsualización»); los límites visibles incluyen modificadores y el margen de sombras y resplandores. Editar nodos con Selección directa edita el contorno original.
- **Catálogo v1 implementado** (17): Desplazar trazado, Contornear trazo, Buscatrazos vivo (Unir, Menos frente, Intersecar, Excluir), Redondear esquinas, Zigzag, Fruncir y engordar, Hacer áspero, Transformar, Arco, Bandera, Onda, Inflar, Sombra paralela y Resplandor exterior. Los v2 aparecen en el menú con la etiqueta «v2» y desactivados.
- **Aproximaciones** (la spec no fija la fórmula; verificar contra Illustrator): *Fruncir y engordar* mueve los nodos hacia/desde el centro un 40 % de la cantidad y hincha los manejadores un 80 %; *Hacer áspero* desplaza cada punto (cada 72/detalle pt) en la normal con una pequeña componente tangencial; las deformaciones se calculan sobre el recuadro del objeto subdividiendo cada tramo en 8; la *Sombra paralela* no distingue el modo de fusión (siempre normal) y el *Resplandor exterior* es una sombra sin desplazamiento.
- **Contornear trazo de varios contornos y de trazados abiertos que encierran caras** (un trazado compuesto tipo «low-poly», con subtrazados que se cruzan): cada contorno da su región (un trazado abierto que vuelve a su inicio o se cruza se resuelve con la regla no cero y sus caras quedan huecas; en las esquinas interiores la curva pasa por el vértice, como pivote), y después se **unen las regiones de todos los contornos**, de modo que la banda de un contorno que cruza la cara de otro se conserva. Un único contorno cerrado conserva su método (borde exterior más borde interior invertido).
- **Desplazar trazado y Contornear trazo**: se aplanan los contornos, se desplazan arista a arista con la unión elegida (inglete con límite, redonda, biselada), los cruces se resuelven con paper.js y el resultado se **reajusta a Béziers** (las esquinas se conservan; un círculo sigue siendo un puñado de nodos suaves). Las tangentes en los extremos de cada tramo se estiman con el círculo que pasa por sus tres primeros puntos, para que las uniones redondas sigan siendo arcos exactos. Contornear trazo ignora guiones y perfiles de ancho. Se probó clipper2-js primero y se descartó: devolvía polígonos erróneos para rectángulos simples.
- **Buscatrazos vivo**: Alt+clic en un modo de forma del panel agrupa la selección y añade el modificador al grupo, que se pinta como una sola forma con el aspecto del objeto superior; los originales siguen editables dentro del grupo. «Expandir» (y Aplicar modificadores) lo convierte en un trazado real.
- **Aplicar modificadores** (Alt+Ctrl+E, también en el panel): sustituye el objeto por su geometría evaluada sin modificadores. Contornear trazo deja un grupo (relleno + contorno del trazo relleno con su pintura); la sombra paralela pasa a ser un objeto propio debajo, **sin desenfoque** (no hay desenfoque en geometría vectorial); el resplandor se pierde. Rasterizar queda para la exportación (Fase 11).
- **Diálogo**: se genera del `schema`; «Previsualizar» (activa) aplica el modificador al instante en **un solo paso** de deshacer que el diálogo sigue editando; Cancelar lo revierte (`session.rollback`). Mayús+Ctrl+E repite el último con sus parámetros; Alt+Mayús+Ctrl+E abre su diálogo.
- **Panel Apariencia**: lista de arriba (lo último pintado) a abajo con ojo, ícono estructural/de apariencia, nombre, editar (doble clic), subir/bajar, duplicar, eliminar; añadir relleno, trazo o modificador (fx), borrar apariencia y aplicar. Con varios objetos seleccionados solo permite añadir.
- **Pendiente**: preajustes del documento (menú «Guardar como preajuste»), modificadores por relleno/trazo en la interfaz, límites de previsualización como preferencia, los modificadores v2, desenfoque real al aplicar sombra, exportación a SVG/PDF (Fase 11: sombras como filtro, estructurales ya son geometría).

### Zonas de un modificador (ajuste posterior a la Fase 9)
- **Zonas**: cada relleno o trazo lleva sus modificadores anidados debajo; bajo todos ellos se listan, sin etiqueta, los que actúan sobre el objeto entero, con su contorno. Se **arrastra** un modificador para cambiar a qué se aplica (soltarlo sobre un relleno o trazo lo limita a él; sobre el espacio libre de la lista o la fila «Contenido» de un grupo, lo extiende). Subir/bajar reordena dentro de la zona.
- **Orden de evaluación**: los modificadores de un relleno o trazo corren primero sobre los contornos base; los del objeto entero actúan después sobre el resultado. Cada relleno o trazo con modificadores propios se pinta con su geometría; los demás, con la del objeto.
- **Dónde se añade**: el botón fx del panel añade a la fila seleccionada (relleno, trazo o modificador → su zona) o, sin fila, al objeto entero; el menú Modificador siempre al objeto entero.
- **Efectos**: la sombra de un modificador de objeto se proyecta desde todos sus rellenos y trazos juntos (un objeto sin relleno proyecta su contorno); la de un relleno o trazo, solo desde él. En un grupo, la sombra o el resplandor del grupo entero va siempre por debajo de todo (esté encima o debajo de «Contenido») y la proyectan juntos el contenido, los rellenos y los trazos. Las distancias de los efectos (X, Y, desenfoque) se miden en la página, sin importar la matriz del objeto, igual que el grosor del trazo; solo «Escalar trazos y efectos» las cambia. La **Extensión** (sombra y resplandor) engorda la silueta esa distancia, con esquinas redondeadas, antes de desenfocar, como el *spread* de CSS.
- **Aplicar**: un objeto con modificadores en sus rellenos o trazos se divide en un objeto por relleno o trazo, en un grupo.
