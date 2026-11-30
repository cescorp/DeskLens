# Bitácora de DeskLens
Entradas nuevas arriba. Formato: `## AAAA-MM-DD · título` + 2–4 líneas (qué, por qué, pendiente).

## 2026-11-30 · Comparador: buscar el cambio e historia de una línea (v1.193)
- `git_pickaxe` (`/api/git/buscar`): `git log --follow -G <texto escapado> -p -U0`; por commit cuenta líneas +/− con el texto y la 1.ª línea. Con `-S` no salía el commit que solo cambia la línea (el texto aparece las mismas veces).
- `line_history_git(…, desde, rel_desde)`: con una columna en un commit viejo, la línea se busca en ese commit y `git log -L` arranca de él (antes solo en HEAD → «sin commit»).
- `04-comparar-versiones.js`: pestaña 🔍 en el panel izquierdo + botón en la cabecera; `goTo` pone [versión anterior, commit(, disco)] y `focusLine` centra la línea con el texto (si se quitó, en la izquierda); clic derecho en las columnas; `pairHover` marca la misma altura en las otras columnas (`connect:'align'`); `keepTop` se toma al empezar `build()` (al volver a colocar la columna vieja su scroll pasa a 0); `coverGutterNextToScrollbar` + fondo del filler.
- Probado en la copia aislada (repo con 3 commits sobre una línea).

## 2026-11-30 · Flujo: el peine congelaba Cytoscape (v1.192)
- Síntoma (otra PC): tras desplegar, nodos invisibles y al desplazar solo se movía el SVG del peine. Causa probable: una excepción dentro de `cy.batch()` en `peineCapa` dejaba a Cytoscape en lote y sin repintar. Arreglo: sin `cy.batch`, y `seguro()` envuelve `pintar()`: ante un error lo registra (`console.warn('peine')`), quita el SVG y devuelve las líneas. No se reprodujo aquí: si vuelve a pasar, mirar la consola.

## 2026-11-30 · Flujo: líneas en «peine» para lo desplegado (v1.191)
`organizador.js › peineCapa(cy, cont)` (solo en Flujo, junto a `notasCapa`/`pendCapa`): un `<svg class="opeine">` delante del contenido de `#cyA`, con z-index 0, debajo de los lienzos de Cytoscape. Su `<g>` sigue `pan`/`zoom`. Se repinta en `requestAnimationFrame` con `viewport position add remove class`. Por cada `node.abierta` con 2 o más hijos visibles: lado de las filas según la mediana de y; filas agrupando por y (±12 px); vale una fila con 2 o más, o la más lejana aunque tenga uno; un suelto conserva su línea recta. Trazo: de la carpeta sube a la raya más cercana; el tronco va por la izquierda (`x1` mínimo − 14) de esa a la más lejana; cada fila, raya de `tx` a su último hijo (la cercana llega hasta la carpeta) y un trocito a cada nodo. No sale nada de lado a la altura de la carpeta, porque ahí están sus hermanas. Las `edge.sub` dibujadas así quedan con `line-opacity: 0` (bypass marcado con `scratch('_peine')`) y siguen sirviendo para clics, foco y plegar. Color `--faint` con trazo discontinuo, `vector-effect: non-scaling-stroke`, y opacidad 0,15 si la carpeta está fuera del 🎯 foco. CSS en `organizador.css`. Se descartaron las curvas porque Cytoscape no esquiva nodos y solo movían el cruce de sitio. Probado en la copia aislada (12 hijos en 3 filas, raíz con dos hermanas, arrastrar uno fuera y volver; Red sin SVG).

## 2026-11-30 · Buscador: la frase seguida tardaba 10 s (arreglado)
Medido con el índice real del usuario (solo lectura, `scratchpad/medir.py`): «on request» 10,6 s y «request» 0,1 s. Causas en `search_frase`: `_pliega` del texto entero, carácter a carácter en Python, en cada página candidata; `\w*` delante en la expresión (~4 veces más lenta); y 4 veces más candidatos de los necesarios con una sola frase. Ahora: sin Aa, cada letra es una clase con sus tildes (`_TILDES`) + `re.IGNORECASE` sobre el texto tal cual; el principio de la palabra se amplía a mano tras el acierto; candidatos por tandas de 400 (`offset`) solo mientras falten resultados, con tope de 4.000 páginas o 1 s; `limit*4` solo con varias frases. Resultado: «on request» 0,26 s, «palabra de Dios» 0,38 s, dos frases 0,73 s, «jehova dijo» 1,1 s (pocos aciertos: llega al tope de 1 s). `test_desklens.py` en OK.
Nombres con la misma regla (pedido del usuario con «function.php»): `frase_rx` (compartida con el contenido) y `search_nombres` (candidatos SQL con la palabra más larga de cada frase; todas las frases en el nombre). Todo lo que no sea una sola palabra sin signos va por frases, también `function.php` en el contenido (antes: «function» y «php» sueltos). Tabla de `test_desklens.py` al día («arca.md» sí; «arca .md» y «notas.md» no). Con el índice real: «function.php» 0,7 s → function.php, CSSFunction.php, CalcFunction.php…

## 2026-11-30 · Buscador: una sola forma (frases), varias entre comillas, nombres por palabras, «Buscando…»
El usuario no quiso dos modos (frase / palabras sueltas). `search`: sin comillas, todo es una frase seguida (`search_frase`); cada `"…"` es otra frase y el archivo debe tenerlas todas (intersección de rutas; los fragmentos de cada frase). Una sola palabra: como antes (palabra o prefijo, FTS). **Nombres** de archivo: como siempre, todas las palabras en cualquier orden (con la frase, «arca .md» ya no encontraba «notas arca.md»: lo cazó `test_desklens.py`). `test_desklens.py` al día: «ca de jehova vol», «jehova filisteos» (no seguidas: nada), dos frases (sí) y 1 de 2 (no). Ventana: `#sideQ.title` en una línea («Busca la frase seguida · "frase 1" "frase 2": archivos con todas»; el usuario pidió quitar la explicación larga, estorbaba); «Buscando…» (`.sbusca`, puntito que gira, resultados atenuados) si tarda más de 150 ms, solo de la última búsqueda (`sBuscaN`).

## 2026-11-30 · Buscador: frase seguida, «En:» con Todo/Solo, quitar proyectos, ✕ y selección
`desklens.pyw › search_frase` (`search` la llama con 2+ palabras sin comillas): patrón `\w*w1\s+w2…\s+wN\w*` sobre el texto plegado (`_pliega`: minúsculas y sin tildes con la misma longitud, para marcar en el original) o tal cual con Aa. FTS5 da candidatos con las palabras de en medio enteras y la última como prefijo (`AND` en mayúsculas: en minúsculas es una palabra más y no salía nada); fragmento propio de ±70 caracteres con `[[…]]`. Nombres: misma comprobación. Una palabra y `"` como antes.
`05-nuevo-buscador.js`: `scopeMenu` con «Todo (n de m)» (todos ↔ ninguno: modo `ninguno`, no busca) y «Solo <proyecto>» arriba; nombres con `tabCorto`. ✕ `.sborrar` en `#stog`. `07-git-completo.js`: `squitados` (Set) filtra `drawResults` con aviso «N quitados · Mostrar»; se vacía en `sideView` al salir del buscador. Clic derecho en el título de un proyecto: quitar, solo aquí, no buscar más aquí (`setScope`). Ctrl+Shift+F: lo seleccionado manda sobre lo escrito en Ctrl+F (antes, con Ctrl+F abierto, ganaba este). Ctrl+F ya tomaba lo seleccionado.
Probado en copia aislada (`servidor_ob.py` ahora llama a `m.idx_pass()` para tener índice): «bra de Dios», «zos de Dios», «de DIOS es», «xx de Dios», Aa; menú, quitar/Mostrar/salir, ✕, Ctrl+Shift+F y Ctrl+F con teclas reales.

## 2026-11-30 · 🔁 Traspaso: estado al cierre para seguir con otra IA
Complementa el traspaso del 2026-11-29 (justo debajo de las entradas de hoy) y los del 22 y 24: todo sigue valiendo.
**Estado de git.**
- Rama **`privado`** en `ee6c8b2`, solo en este PC y **nunca se sube**. Árbol limpio. `publico` no se tocó.
- Commits desde el traspaso anterior (`c9c1ada`), de esta sesión y de la de «Paso A» a la vez:
  - `0c70b1d` · Árbol del proyecto: arrastrar carpetas entre partes; las etapas de Entornos solo se reordenan entre ellas y conservan su etiqueta (v1.179).
  - `2c3b094` / `8dae95d` / `12528c1` · Pestañas: marcar varias, «Agrupar pestañas» con tabla, clic derecho en submenús (v1.180–182, otra sesión).
  - `cb37691` · Alt+Z también en el código en lectura (`codeWrap`); posición por archivo en `localStorage` «desklens.cursor» (`posStore/posGet/posSave`: cursor `l,c`, línea arriba `t`, desplazamiento `sy`); grupo automático de proyecto solo con 3+ pestañas (`GRUPO_MIN`) (v1.183–184).
  - `c360085` · Flujo y Red: la misma carpeta en dos sitios ya no se confunde (v1.185, otra sesión).
  - `4cbac31` · Enlaces del Markdown dentro de DeskLens (nada fuera: web → pestaña web) y ⋮ › 🔗 Revisar enlaces (`/api/md/web`, con `certifi`) (v1.186).
  - `ee6c8b2` · Barra de pestañas opción A: nombre a 24 con extensión (`tabCorto`), activa a la vista, ‹ › ▾ ＋ ⫼ ▯ fijos; archivo de la pestaña marcado en el árbol del proyecto (`revelarEnArbol`) (v1.187).
- Pruebas: `test_desklens.py` y `test_organizador.py` en OK tras el último cambio.

**Decisiones del usuario hoy (respetarlas).**
- Enlaces de las notas: **solo dentro de DeskLens**, sin opción de abrir fuera.
- Pestañas: opción **A** (una fila con desplazamiento), **24** caracteres, extensión siempre visible.
- Grupo automático del proyecto: desde **3** pestañas suyas.
- Lo que se recuerda por archivo vale para **todos** los de texto y las vistas en lectura (no el HTML en marco, ni el PDF, que ya recuerda su página).

**Repaso de atajos de texto (pedido por el usuario):** con teclas reales (CDP) en la copia aislada funcionan todos los del editor de `KEYS › Editor`; solo fallaba Alt+Z en lectura (arreglado). Ctrl+Shift+[ / ] no se puede mandar con la herramienta (keyCode 0): se probó con un evento con keyCode 219/221.

**Avisos.**
- Copia aislada de esta sesión: `scratchpad/servidor_ia.py` (proyecto «Prueba IA») o `servidor_ob.py` (el mismo con el vault de prueba como proyecto), puerto `8797`; datos en `…\scratchpad\datos-ia`. Arrancarla de nuevo (se paró al terminar).
- En este Python `urlopen` a HTTPS falla con la lista de certificados de Windows («unable to get local issuer certificate»); usar `certifi`.
- `ui/js/09-pestanas.js` está entero con LF en la carpeta (git lo normaliza); el resto de `ui/js` va con CRLF.
- Un `//` en mitad de una línea editada se come el resto de la línea: pasar siempre `node --check`.

**Después del traspaso (mismo día):** buscador (Ctrl+Shift+F) rehecho: frase seguida, varias "frases" entre comillas que deben estar todas, nombres por palabras, «En:» con Todo/Solo, quitar proyectos de los resultados hasta salir del buscador, ✕, Ctrl+Shift+F con lo seleccionado y «Buscando…» → `a9a877c`, `2724885` (v1.188–189) y `78c0bfd` (ayuda en una línea). Luego: `a330953` (v1.190), la frase tardaba 10 s con «on request» y ahora ~0,3 s (`frase_rx` con clases de tildes, candidatos por tandas con tope de 1 s), y los **nombres de archivo** siguen la misma regla (`search_nombres`: «function.php» → CSSFunction.php sí, functionsList.php no). Nueva regla del usuario en `reglas.md` (`71ef588`): **al cerrar una tarea con su ok del 100 %, actualizar esta bitácora** sin esperar a que lo pida. `privado` queda en `a330953`; `test_desklens.py` y `test_organizador.py` en OK. El usuario **no quiere** dos modos de búsqueda ni textos de ayuda largos. Para medir búsquedas con su índice real (solo lectura): `python -I …\scratchpad\medir.py "consulta"`.

**Lo que sigue** (lo elige el usuario; dibujar antes y esperar su «ok»): `## Pendientes › ▶ Próximos pasos detallados` → **B** · responsive teléfono, **C** · trabajo en red, **D** · fallo `gitStatsDraw`; además 10 · respaldo de BD y 12 · buscador global. Idea sin pedir aún: que la IA lleve siempre al proyecto al abrir.
## 2026-11-30 · Barra de pestañas (opción A) y archivo marcado en el árbol del proyecto
`09-pestanas.js › renderTabs`: `#tabs` ya no se desplaza entero; dentro, `.tabsrol` (pestañas y etiquetas de grupo, `position:relative`, sin barra visible, rueda vertical → lateral) y fuera, fijos: ▯ a la izquierda y `.tabsfijos` (‹ › solo si no caben, ▾ `tabsLista` con `openMenu({search})`, ＋, dividir, panel derecho). La activa se desplaza a la vista en un `requestAnimationFrame` (sin mover si ya se ve). `tabCorto`: `TAB_MAX` = 24, corte por el centro (60 % delante) con la extensión entera; título = nombre + ruta. CSS en `04-pestanas.css`.
`organizador.js › revelarEnArbol(r)`: desde `orgTabActiva` (si la pestaña es del proyecto) y 600 ms después de dibujar el árbol; abre con `abrirCarpeta` la carpeta más honda del camino que siga cerrada, hasta llegar a la fila, que lleva `.oactivo` y `scrollIntoView({block:'nearest'})`. Probado en copia aislada: 9 pestañas (la activa a la vista, fijos visibles, ▾), `ya.txt` dentro de `mat1` plegada → marcada. Ojo al editar: un comentario `//` en mitad de una línea se come el resto (pasó aquí; `node --check` lo cazó).

## 2026-11-30 · Enlaces del Markdown dentro de DeskLens y 🔗 Revisar enlaces
Antes `page()` ponía `target=_blank` a todo. Ahora `enlaces(d, dir)` (`10-editor.js`): `#x` → `irSeccion` (id o título con `slugTit`, sin tildes); `http(s)` → `openTab('web:'+url)` (el usuario pidió **nada fuera de DeskLens**); rutas locales → `/api/md/enlaces` (como `[[nota]]`, misma caché `obCache`) y clic → `abrirEnSeccion(ruta, frag)` (espera la página y baja al título; un `wheel` corta la restauración de `vistaScroll`); lo no encontrado, `.oblink.falta`. `mailto:` y similares, igual que antes.
`mdRevisar(path, texto)` (⋮ de un .md): tarjeta `.rtoast` como la de lo recuperado (no se cierra sola): enlace · tipo (archivo, nota, incrustado, sección, web) · estado; clic abre. Web: `POST /api/md/web` → `md_web` (HEAD y, si 403/405/501, GET sin leer cuerpo; 8 a la vez; 6 s; hasta 100). **Certificados:** en este Python `urlopen` falla con «unable to get local issuer certificate» también con la lista de Windows; con `certifi` (instalado) funciona, así que se usa si está. Solo sale a internet al pulsar el botón. Probado en copia aislada con `vault/notas/guia.md`: los 8 tipos (✓ 200, ✗ 404, ✗ dominio, ✗ archivo), clics y sección.

## 2026-11-29 · Flujo y Red: la misma carpeta en dos sitios (v1.185)
Caso real: en homeshape `H:\Curriculos - Homeshape\2do Grado - Ecuador` está anclada en Material y además cuelga de `H:\Curriculos - Homeshape` (Documentos). Doble clic en la de Curriculos → `enfocar(ruta)` → `raizDe` (la carpeta del proyecto más honda) = la de Material: se abría abajo. Además todo lo desplegado iba por ruta: `ya` (plegar) cogía lo abierto en el otro sitio, los ids `s:<ruta>` chocaban al abrir la misma subcarpeta en los dos, y `O.adm.exp` (por ruta) reabría el primero que encontrara.
`organizador.js`: `enfocar(f, cy, ruta, {nodo, raiz})`: con `nodo` (doble clic y los enlaces del camino `.ofoco`, `data-i` → `tramos[i]`) va a ese nodo; con `raiz` (🗂 Explorador: la `.onodo.raiz` de la que cuelga la fila) baja desde ella, y al bajar toma la hija por `edge.sub` del nodo actual. `desplegar`: `ya` por aristas desde el nodo; ids `idDe(pre, r)` = `s:<ruta>` si `raizDe(r)` es la carpeta de la que cuelga la rama (`anclaDe`), si no `…@<id del ancla>` (sin repetidas no cambia nada: posiciones guardadas intactas); `nuevosN` por aristas. `O.adm.expId[vista]` = {id del nodo abierto → ruta} (en `guardarVista`; al plegar se quitan el nodo y lo de dentro y la ruta sigue en `exp` si está abierta en otro sitio; «Plegar todo» lo vacía); `desplegarEnLote` abre primero por `expId` (de arriba abajo) y lo que solo está por ruta (lo guardado antes) en el primer nodo, como antes.
Probado en copia aislada propia (`scratchpad\srv_dup.py`, puerto 8796, proyecto «Duplicada»): doble clic arriba → foco y despliegue arriba; las dos abiertas a la vez y tras recargar; `temas` abierta en los dos (`temas` y `temas@p`, cada `tema1.md` bajo su padre); plegar la de arriba deja la de abajo; Explorador: fila bajo Curriculos → nodo de arriba, fila bajo Material → nodo de Material. Sin errores en consola. Falta la ventana real (basta recargar: solo cambia `organizador.js`).

## 2026-11-29 · Scroll de las vistas en lectura; grupo de proyecto desde 3 pestañas
`09-pestanas.js › vistaScroll(V, path, seq)` (lo llama `render` antes de imagen, audio, vídeo, fuente, Word, Markdown, tabla y notebook): guarda `sy` en `posStore` al desplazarse y lo pone al abrir; reintenta cada 150 ms durante 3 s (imágenes y Word alargan la página) salvo que muevas tú (rueda, tecla, clic), y mientras restaura no guarda (evita guardar una posición recortada). No actúa si la vista es `.code` (recuerda su línea), `iframe.full` (HTML/PDF de Edge, aislados) o el editor. `groupOf`: el grupo automático del proyecto solo con `GRUPO_MIN` = 3 pestañas suyas (sin grupo a mano) en ese lado; texto del ajuste `pestanas_por_proyecto` al día. Probado en copia aislada: 1, 2 y 3 pestañas del vault (grupo solo con 3); `largo.md` a 1500 px → cerrar y reabrir, y recargar la ventana → 1500.

## 2026-11-29 · Alt+Z en lectura y posición del cursor por archivo
Fallo: Alt+Z cambiaba `desklens.wrap` y avisaba «activado», pero `codeView` (código en lectura) nunca lo aplicaba; el editor y el comparador sí. `10-editor.js`: `codeWrap` (como `cmpWrap`) lo llama `toggleWrap`; `codeView` pone `.code.wrap` y da a cada `.nl` el alto de su `.cl` (se mide todo y luego se escribe; `ResizeObserver` si cambia el ancho). CSS en `05-vistas.css`.
Repaso con teclas reales (CDP) en la copia aislada, todo bien: Alt+↑/↓, Shift+Alt+↓, Ctrl+Shift+K, Ctrl+D, Ctrl+Alt+↓, Esc, Ctrl+Z, Ctrl+Shift+L, Ctrl+F (+F3, Esc), Ctrl+H, Ctrl+G, Ctrl+A, Ctrl+S, Alt+Z en el editor. Ctrl+Shift+[ / ] no se puede mandar con la herramienta (keyCode 0); con un evento con keyCode 219/221 pliega y despliega.
Posición: `posStore/posGet/posSave` (`localStorage` «desklens.cursor»: ruta → `{l, c, t, u}`, 500 más recientes; los cambios pendientes se juntan y se guardan a los 400 ms o al cerrar, `pagehide`). `editorView` la recupera al crear el editor (también al volver a una pestaña en edición) y la guarda en `cursorActivity`/`scroll`; `codeView` desplaza a `t` y deja `l` como línea elegida para «Editar»; `startEdit` usa la columna guardada si es la misma línea. Probado: lectura (cerrar y reabrir la pestaña), editor (cambiar de pestaña y volver: 65:8) y recargar la ventana → «Editar» en 65:8.

## 2026-11-29 · Menú de la pestaña agrupado (v1.182)
`02-barra.js › nodeMenu`: en archivos, `ctx.medio` (antes de ⇆ Comparar) y `ctx.cierre` (al final, antes de Eliminar). `09-pestanas.js` (clic derecho de la pestaña): `nodeMenu(…, { modulo: 'pestana', medio: [🗂 Pestaña ▸ (Cambiar nombre, Duplicar a la derecha / abajo), ▣ Grupo ▸ (gTabItems sin separadores ni el icono)], cierre: [Cerrar pestaña, Cerrar las demás] })`; las virtuales (web, sin guardar) llevan solo esos dos submenús y cerrar. El explorador no cambia. Probado en la copia aislada.

## 2026-11-29 · «Agrupar pestañas» con tabla y nombre propuesto (v1.181)
`10-editor.js › ask()`: opción `html` (bloque ya escapado bajo el cuadro de texto, `.askx`; con él `dialog#ask` pasa a 640 px, CSS en `06-editor.css`). `09-pestanas.js`: `gNew` pregunta «Agrupar pestañas» / «Nombre del grupo» / [Agrupar, Cancelar] con la tabla Pestaña · Carpeta (`crumbParts` sin el archivo) · Grupo hoy; `gSugerido(ps)`: carpeta común por debajo de la raíz del proyecto → nombre del proyecto (todas del mismo) → tipo por extensión → «Grupo N» libre. Sirve para una pestaña, las marcadas y la selección del árbol. Probado en la copia aislada (sugiere «src» con dos de `src`, Intro crea el grupo).

## 2026-11-29 · Pestañas: marcar varias y agruparlas (v1.180)
`09-pestanas.js`: `tMarca` (Set) + `tMarcaLado` (la selección es del lado activo; al cambiar de lado se vacía) + `tMarcaAncla`; `marcarTab(p, tramo)` (Ctrl+clic suma o quita; la primera suma también la activa; Mayús+clic: del ancla o la activa hasta esa, sin las de grupos plegados), `marcadas()`, `desmarcarTabs()`, `marcaMenu(xy, ps)` (grupo nuevo con `gNew(...ps)`, añadir a cada grupo, quitar del grupo, cerrar todas en rojo). Clic normal y Esc desmarcan. Arrastre: `dragVarias` (las marcadas si la arrastrada lo está) en el `drop` de otra pestaña (entran en su grupo o salen del suyo) y de la etiqueta de un grupo. CSS `.tab.marc`. KEYS: «Ctrl+clic / Mayús+clic en pestañas». La barra es la misma en DeskLens y en un proyecto, así que vale en los dos. Probado en la copia aislada (marcar, tramo, menú, grupo nuevo, arrastre a etiqueta y a otra posición, Esc).

## 2026-11-29 · Árbol del proyecto: arrastrar carpetas entre partes y reordenar Entornos
`organizador.js › arrastrePartes(f, T)` (lo llama `arbol`): las `.onodo.raiz[data-j]` salvo la principal son `draggable`. Carpeta de una parte → soltar en `.oparten[data-parte]` (o en una carpeta de esa parte) de otra parte que no sea Entornos → `ficha/mover_carpeta` (ya existía). Etapa de Entornos → solo sobre otra etapa de la misma parte, raya antes/después según la mitad → `ficha/ordenar_carpetas` (nuevo en `organizador.py › ordenar_carpetas`: misma lista de anclas reordenada; cada carpeta conserva su `etapa`; versión y `MAPA.md`). `dragover`/`drop` cortan la propagación (sin «Soltar aquí no hace nada»); ⏳ en el nodo hasta que responde y `cargar()`. CSS: `.oarr`, `.odrop`, `.odropAntes/.odropDespues`. Probado en copia aislada con eventos simulados: Material → Documentos y vuelta, rechazos (a una etapa, etapa a otra parte, a la misma parte), Calidad antes de Pruebas con etiquetas intactas. Falta el ratón en la ventana real.

## 2026-11-29 · 🔁 Traspaso: estado al cierre para seguir con otra IA
Complementa los traspasos del 2026-11-22 y 24 (más abajo: datos, pruebas, copia aislada, reglas del usuario y trampas; todo sigue valiendo).
**Estado de git.**
- Rama de trabajo **`privado`**, en `620f3bd`, solo en este PC y **nunca se sube**. Árbol limpio. `publico` no se tocó.
- Commits de hoy (encima de `076d57e`), de dos sesiones a la vez:
  - `f19c7b0` · ＋ Añadir carpetas arrastrando en «Así queda» (v1.168).
  - `93c7697` · Ctrl + arrastrar mueve el nodo con toda su rama, Flujo y Red (v1.169).
  - `bfd57d7` · Responsive parte 2, pantallas angostas: **paso A hecho** (v1.170).
  - `e5d65e9` · `desklens_ia.py`: una IA de fuera agrega, crea o abre archivos en un proyecto (v1.171).
  - `b51d5d1` · 🗂 Abrir como proyecto desde la barra lateral (v1.172).
  - `96d60c7` / `7da0598` · Menú único del clic derecho con submenús; Información de carpetas; el mismo menú en el árbol del proyecto (v1.173–174).
  - `2b32800` · Markdown estilo Obsidian: `![[imagen]]` y `[[nota]]` al verlo (v1.175).
  - `416eda1` · Flujo y Red recuerdan lo desplegado (`O.adm.subpos`); doble clic en archivo lo abre (v1.176).
  - `0888761` · Proyectos al día al volver el foco (`/api/org/firma`); `agregar-carpeta`; confirmación por ajuste ⚙ `ia_fuera_*` (v1.177).
  - `620f3bd` · Desplegar una carpeta no recoloca lo puesto a mano (v1.178). Parte de este arreglo entró ya en `0888761` (las dos sesiones editaban `organizador.js`).
- Pruebas: `test_desklens.py` y `test_organizador.py` en OK tras los últimos cambios.

**Cambios en los datos reales del usuario (pedidos por él).**
- El vault de Obsidian `H:\Mi Baul\MisIdeas` está añadido como **proyecto** de DeskLens (`config.json › proyectos`).
- homeshape › Material tiene `H:\TodosLosArchivos_Drive_md` (la agregó otra IA importando `organizador.py`; ancla y `MAPA.md` bien).

**Para una IA de fuera (nuevo).**
- `python G:\Atril\desklens_ia.py opciones "<proyecto>" <parte> [--archivo …]` → carpetas a, b, c… para preguntar; luego `copiar | mover | crear | abrir | agregar-carpeta`. `MAPA.md` lo explica. **No editar fichas ni anclas a mano** ni importar `organizador.py`: ir siempre por el servidor.
- Copiar, mover, crear y agregar carpeta se confirman en la ventana salvo que el usuario lo apague en ⚙ Ajustes › IA.
- El usuario **no quiso** añadir esta guía a su `CLAUDE.md` / `AGENTS.md` globales: basta con `MAPA.md`.

**Comprobado en la ventana real (reiniciada a las 05:17):** el servidor sirve todo lo de hoy; `opciones` responde con las carpetas reales de homeshape; el usuario dio «todo ok». Las pruebas a mano en la ventana son suyas (no dejar pestañas abiertas en su DeskLens).

**Avisos.**
- Copias aisladas: `127.0.0.1:8799` es de la otra sesión y tiene un servidor viejo (pide reiniciar). La de esta sesión era `8797` (`scratchpad/servidor_ia.py`, datos en `scratchpad/datos-ia`, proyecto «Prueba IA» con carpetas de `scratchpad/demo-ia`); hay que arrancarla de nuevo.
- Los trabajos en segundo plano de PowerShell no sobreviven entre llamadas: para esperar una confirmación de la ventana, lanzar `desklens_ia.py` con Bash en segundo plano.
- Si dos sesiones editan el mismo archivo, hacer commit solo de los propios y mirar el `git diff` antes (`@@` de cada trozo).

**Lo que sigue** (el usuario elige el orden; antes de construir, dibujar y esperar su «ok»): `## Pendientes › ▶ Próximos pasos detallados` → **B** · responsive teléfono, **C** · trabajo en red, **D** · fallo `gitStatsDraw`; además 10 · respaldo de BD y 12 · buscador global. Ideas que salieron hoy sin pedir aún: que la IA lleve siempre al proyecto al abrir (hoy se abre donde estés).
## 2026-11-29 · Flujo y Red: desplegar no recoloca lo puesto a mano (v1.178)
Fallo: doble clic en una carpeta (`enfocar` → `desplegar`) llamaba a `ordenarRama` desde el ancla (la raíz) y recolocaba toda la rama, también lo que el usuario había movido; al plegar, igual. `organizador.js`: `aMano(f, vk)` (hay `O.adm.subpos[vk]` o `f.posiciones[vk]`) → `desplegar` con `quieto` no llama a `ordenarRama` ni al desplegar (lo nuevo queda en su abanico junto a la carpeta) ni al plegar (solo `ladosRed`), y guarda en `subpos` lo recién desplegado para que al volver al proyecto salga igual. Sin nada colocado a mano, el orden automático sigue. El 🎯 foco sigue plegando las hermanas. Nota: `aMano`/`quieto` entraron en el commit 0888761 de otra sesión (mismo archivo); este commit lleva el guardado en `subpos`. Probado en la copia aislada (Red y Flujo, y tras recargar).

## 2026-11-29 · Proyectos al día al volver el foco; agregar-carpeta; confirmación por ajuste
Motivo: otra IA agregó `H:\TodosLosArchivos_Drive_md` a homeshape importando `organizador.py` en un proceso aparte: ficha y ancla bien, pero la ventana no recargaba y `MAPA.md` quedó viejo (`mapa_luego` murió con ese proceso).
`organizador.py`: `firma()` = nº de fichas + mtime más reciente de `proyectos/*.json` y `anclas.json` (solo `stat`); si cambió respecto a la última vista por este proceso → `mapa_luego()`. `GET /api/org/firma` y `firma` en `/api/org/estado`. `organizador.js`: `blur` toma la firma de referencia (lo guardado desde la ventana no cuenta), `focus`/`visibilitychange` la compara y, si cambió, `cargar()` (redibuja donde estés; no en Jerarquía, Arranque ni con un diálogo abierto). Sin temporizadores. `window.orgRecargar` para la ventana.
`ia_validar`/`ia_ejecutar`: acción `carpeta` (parte por nombre o tipo, no Entornos ni un disco entero ni repetida) → `anadir_carpetas`. `desklens_ia.py agregar-carpeta`. ⚙ `ia_fuera_carpeta/copiar/mover/crear` (por defecto sí): apagado → `/api/ia/pedir` lo hace ya (estado `aviso`, sin exigir ventana abierta) y la ventana solo abre/avisa. `MAPA.md` lo explica y pide no editar fichas ni anclas a mano.
 Probado en copia aislada: agregar con confirmación, sin confirmar, repetida, parte no válida, cambio desde otro proceso → al volver el foco aparece y `MAPA.md` se rehace; foco sin cambios = 2 peticiones `firma` y nada más. Falta la ventana real.

## 2026-11-29 · Organizador: posiciones de lo desplegado y doble clic en archivos
`organizador.js`: el `dragfree` de la pizarra guarda también los nodos `.sub`/`.mas` en `O.adm.subpos[vk]` (vista guardada del proyecto en `localStorage`, no en la ficha: no crea versiones), sumando a lo anterior para que lo de una carpeta plegada vuelva al desplegarla. `subPosiciones(cy, vk, nodos)` los recoloca al final de `desplegarEnLote` y en `desplegar` (sin animar `ordenarRama` cuando hay sitio guardado: la animación los movería después). «Ordenar» borra también `subpos` de esa vista. Doble clic en un nodo que no es carpeta → `abrirEnContenedor` (antes `enfocar`, que no abría nada). Probado en copia aislada: Flujo y Red, salir a Contenedor y volver, recargar la ventana, doble clic en `ya.txt`. Falta la ventana real.

## 2026-11-29 · Markdown estilo Obsidian: `![[imagen]]` y `[[nota]]`, al verlo
`10-editor.js › page()` llama a `obsidian(d, dir)`: recorre los nodos de texto (fuera de `pre`, `code` y `a`) y cambia `![[x.png|300]]` / `|300x200` por `img.obimg`, y `[[Nota|texto]]` / `![[nota]]` por `a.oblink` (`↪` si era incrustada; no se incrusta). `POST /api/md/enlaces {dir, nombres}` → `md_enlaces` (`desklens.pyw`): junto al .md → adjuntos (`.obsidian/app.json › attachmentFolderPath`, solo lectura; `./` relativo a la nota) → por nombre en el vault (la carpeta con `.obsidian/`) o el proyecto: índice (`files.name`) y, si no, `os.walk` acotado a 30 000 archivos; `[[Nota]]` sin extensión prueba `.md`. Solo rutas con `allowed()`. Caché en la ventana por carpeta+nombre; lo no encontrado se reintenta a los 20 s (vista previa en vivo sin peticiones a cada tecla). CSS en `05-vistas.css`. Probado en copia aislada con un vault de prueba: adjuntos, otra carpeta, ancho y alto, no encontrada, enlaces (clic abre la nota), no encontrado en gris, código intacto. Falta: ventana real y el vault de verdad (`H:\Mi Baul\MisIdeas` debe estar añadido como proyecto o ser carpeta de una ficha para que DeskLens lo sirva).

## 2026-11-29 · 🤖 desklens_ia.py: una IA de fuera agrega, crea o abre archivos en un proyecto
`organizador.py`: `ia_opciones` (proyecto y parte por nombre sin tildes, exacto o «contiene»; si no queda claro, la lista para elegir; carpetas `ok/movida` con letra y nº de archivos), `ia_validar` (la carpeta tiene que ser de esa ficha; `existe` si hay choque) y `ia_ejecutar` (vuelve a validar; `copy2`/`move`/`open('x')`; `actividad('ia', …)`). `desklens.pyw`: `/api/ia/opciones`, `/api/ia/pedir` (409 si la ventana no hizo ping en 60 s o hay choque), `/api/ia/responder`, `GET /api/ia/estado`; los pedidos en `ia_pedidos` (en memoria) llegan a la ventana por el sondeo de `/api/pendientes` (campo `ia`). `abre_aqui()` = `VISOR_EXT` o texto legible. Ventana (`99-arranque.js › iaPedido`): `ask()` en cola (abrir sin preguntar; mover y reemplazar en rojo) y `openTab`. `MAPA.md` explica la orden a la IA. Probado en copia aislada (puerto 8797, carpetas temporales): opciones, proyecto/parte inexistentes, carpeta ajena, mismo archivo, choque, copiar+abrir, mover .psd (no se abre: aviso), cancelar, crear con contenido. Falta: la ventana real (reiniciar DeskLens) y con una IA de verdad.

## 2026-11-29 · Árbol del proyecto con el menú de la barra (v1.174)
`02-barra.js › nodeMenu(…, ctx)`: `ctx.modulo` ('barra' por defecto, 'proyecto'; queda en `#menu[data-modulo]`), `ctx.info`/`ctx.abrir` sustituyen ⓘ y Abrir, `ctx.raiz` (no se elimina), `ctx.fin` (opciones del módulo al final). Fuera de la barra no salen ＋ Nuevo (escribe en el árbol de la barra), ⇅ Ordenar, Abrir como proyecto, ✎ Nombre ni Quitar de DeskLens. `organizador.js › T.oncontextmenu` (árbol del Contenedor): para lo que está en este equipo llama a `nodeMenu(…, { modulo: 'proyecto', info: infoMostrar en ⓘ, abrir: abrirArchivo, raiz, fin: propias })`; las remotas y las grises siguen con su menú corto. «Mover a» pasa a submenú (`menuMover` sin el separador ni la cabecera). Probado en la copia aislada: raíz, subcarpeta y archivo del árbol del proyecto, y el menú de la barra sin cambios.

## 2026-11-29 · Menú único del clic derecho con submenús (v1.173)
`09-pestanas.js`: `openMenu` acepta `[texto, null, {sub: [items]}]` → `subMenu(m, t, o)`: fila `.msubb` «texto ▸» y menú hijo `.menu.msub` fijo, dentro de `m` (closeMenu y el clic fuera lo cierran); se abre al pasar el ratón (cierra con 250 ms de gracia), con clic, → o Intro; ← o Esc vuelven a la fila; pasar a una fila normal cierra el abierto. CSS en `04-pestanas.css`. `02-barra.js`: fuera el ⋮/✕ de `nodeEl` (y su CSS `.node .x`); `nodeMenu(anchor, path, isDir, git, extra, quitar)` es el único menú: carpeta → Abrir como proyecto (raíz) · ⓘ · ＋ Nuevo ▸ · ⧉ Copiar ▸ · ⇅ Ordenar ▸ (el orden es del proyecto) · Mostrar · Terminal · ✎ Nombre (raíz) · Quitar de DeskLens (raíz o suelta) / 🗑 Eliminar (no raíz); archivo → Abrir · Abrir con ▸ · Editar · ⓘ · ⇆ Comparar ▸ · Adjuntar · Imprimir · Copiar ▸ · Mostrar · Quitar (suelto) · Eliminar. Fuera `runTests` (13-consola.js; la ruta `/api/pruebas` del servidor sigue). `desklens.pyw › file_meta`: con carpeta no llama a `read_text` (daba «[Errno 13] Permission denied»): `tam` total, «Archivos»/«Carpetas» en `documento` (recorrido sin `.git`, tope 3 s → «o más»), `carpeta: true`, git de la propia carpeta; `infoDialog` titula «Carpeta»/«Contenido». Probado en la copia aislada (menús de carpeta raíz y archivo, submenú con ratón y teclado, Información de carpeta). Falta la ventana real (reiniciar DeskLens).

## 2026-11-29 · 🗂 Abrir como proyecto desde el ⋮ de la barra (v1.172)
`organizador.js`: `window.orgComoProyecto(ruta)` abre 🗂 (o recarga el estado); si `fichaDe(ruta)` no da ficha, POST `/api/org/convertir` (la carpeta entera como parte 💻 Código, con ancla; sin preguntar, como pidió el usuario) y `cargar()`; después `adminAbrir(f)`. Aviso con `flash` (y 📋 Actividad desde el servidor). `ui/js/02-barra.js`: en el ⋮ de los proyectos, «🗂 Abrir como proyecto» o «🗂 Ir al proyecto» según `window.orgDentro` (solo si el estado del organizador ya está cargado; si no, sale «Abrir como» y, al pulsarlo, igual entra sin duplicar). Probado en la copia aislada: crea la ficha y entra; la segunda vez entra sin crear otra. Sin probar en la ventana real (reiniciar DeskLens).

## 2026-11-29 · Responsive, parte 2: pantallas angostas (v1.170)
Paso **A** de `Pendientes › ▶ Próximos pasos detallados`. **Raíz:** `main` sin columnas (`04-pestanas.css`) dejaba que `.obarra` (con textos, 1531 px) lo ensanchara: ahora `grid-template-columns:minmax(0,1fr)` y `min-width:0` en `#org`, `.oadmbody`, `.opiz`, `.opizcuerpo`. **`organizador.css`** (bloque «Pantallas angostas» al final; fuera el `@media (max-width:1250px)`): `.oadmbody` es contenedor `oadm`; `@container` < 1520 acciones solo icono, < 1100 también pestañas y vistas, < 800 la barra se desplaza de lado (`overflow-x:auto`, sin el `opistat`); < 1200 `.oinfo` y `.onotas` flotan (`absolute`, sombra; `.opizcuerpo` relativo); < 900 `.oadm` a una columna y `.oarbol` como cajón encima a la izquierda (▯/Ctrl+B siguen usando `sinarbol`). Cabecera: `.oadmbar` sin saltar de fila, barra de avance fuera < 1100 px (queda el %), `#aG` recortado con elipsis (110/90 px). Tablero < 900: `.ocards` a una columna. `dialog#orgDlg|#dlg|#dlg2`: `max-width:calc(100vw - 32px)`. **Git** (`07-git-completo.js › gitfullLayout`): `GF_ANGOSTA` = 1000 px de `#gitfull` → clase `gfang`, columnas `izq(≤200) 5px 1fr 0 0`, pestañas `.gflados` (Historial | Commit · Cambios, `gfL.lado`, se recuerda) y `gfvcam` pone `.gfright` en la columna 3; `resize` vuelve a aplicar la disposición. **Ctrl+F** (`06-editor.css`): `#find` con `max-width:calc(100% - 30px)` y `.fbox` flexible (mín. 110 px): con el panel estrecho ya no se salía por la izquierda sobre el árbol.
Probado en la copia aislada (datos de prueba propios, `scratchpad\srv.py`) a 1366, 1024, 960 y 800 px: botones fuera de la pantalla = 0 en tablero, Contenedor, Flujo, Red (con y sin ⓘ), DeskLens normal y Git; Git cambia de 3 a 2 columnas y vuelve al ensanchar. **Diferencias con lo dibujado:** < 800 px la barra se desplaza en vez del menú «⋯ Más ▾», «⎇ master · 1 cambio» se recorta en vez de pasar a «⎇ 1» y 📂 VS ✦ >_ no van a un ⋯: las tres piden tocar `organizador.js`, que esta vez no se tocó. Tampoco la barra del tablero en dos filas (a 800 px ya cabe en una). Sin probar en la ventana real (reiniciar DeskLens).

## 2026-11-29 · Organizador: Ctrl + arrastrar mueve la rama entera
`organizador.js › dibujar`: con Ctrl al pulsar (`pointerdown` en captura sobre el contenedor), el `grab` de un nodo recoge por anchura sus descendientes por aristas `edge.jer`/`edge.sub` (sin fantasmas) y su desplazamiento respecto a él; `drag` los recoloca en `cy.batch`; `free` recalcula `ladosRed` en Red. Vale para Flujo y Red (no en solo lectura: comparador). Se guarda con el `dragfree` de siempre (todas las posiciones de la vista); lo desplegado (`.sub`) no se guarda y se recoloca junto a su carpeta al abrir. Atajo en `KEYS`. Probado en la copia aislada con eventos simulados (con y sin Ctrl); falta con el ratón en la ventana real. Contenedor es una lista de archivos, no un dibujo: ahí no aplica.

## 2026-11-24 · ＋ Añadir carpetas: arrastrar y soltar en «Así queda»
`organizador.js › nuevoProyecto`: en el Árbol, una fila del explorador se suelta sobre una parte (Material, Otro…) y entra con ese tipo; si estaba marcada, van todas las marcadas. Las filas nuevas del Árbol se arrastran a otra parte (cambia su tipo) o al explorador (se quitan de la lista). Mientras se arrastra salen las partes que faltan («suelta aquí»). Entornos fuera (pide etapa); lo que ya estaba en el proyecto no se mueve aquí. El `drop` corta la propagación para que no salga el aviso general «Soltar aquí no hace nada». Probado en la copia aislada con eventos simulados; falta con el ratón en la ventana real (reiniciar DeskLens).

## 2026-11-24 · 🔁 Traspaso: estado al cierre para seguir con otra IA
Complementa el traspaso del 2026-11-22 (más abajo: datos, pruebas, copia aislada, reglas del usuario y trampas, todo sigue valiendo).
**Estado de git.**
- Rama de trabajo **`privado`**, en `076d57e`, solo en este PC y **nunca se sube**. Encima de `41c70c8` lleva dos commits:
  - `8860431`: 🖧 parte 2, abrir por la red.
  - `076d57e`: index.html separado en `ui/`.
- `publico` = `origin/publico` = `41c70c8`; no se tocó.
- Antes de trabajar, `git switch privado`: la sesión empezó en `publico` por error.
- Árbol de trabajo limpio salvo esta bitácora.

**Hecho en esta sesión (2026-11-22 a 24).**
- **Vista del proyecto:**
  - 3 pestañas en una fila.
  - ▯ y Ctrl+B ocultan el árbol.
  - ⓘ a la derecha (Ctrl+J), con los commits del archivo y el comparador.
  - Arreglos de la cinta.
- **🖧 parte 2:** abrir por la red las carpetas de otro equipo (ver la entrada del 2026-11-23).
- **Diseño del 🛢 Respaldo de BD:** punto 10, en pendientes, esperando el ok.
- **Ramas:** quedaron solo `publico` y `privado`.
- **Análisis responsive:**
  - Medido a 1366, 1024 y 800 px.
  - Se partió en 3 partes y la **parte 1** (separar el index) está hecha.

**Dónde está el código de la ventana (nuevo).**
- `index.html` (203 líneas: cabecera y HTML).
- `ui/estilos/01-base … 07-ventanas.css`.
- `ui/js/01-base.js … 15-ventana.js` + `99-arranque.js`.
- `desklens.pyw › ui_unido()` los une por orden de nombre y los sirve en `/ui/app.css` y `/ui/app.js`: el navegador recibe **un solo script**, como antes.
- Para buscar una función: `grep -n "function nombre" ui/js/*.js`.
- Un error de la consola en `app.js:NNNN`: el comentario `/* ===== ui/js/… ===== */` de encima dice de qué archivo viene.
- `organizador/` no cambió de sitio.

**Lo que sigue, detallado y en un solo bloque:** `## Pendientes › ▶ Próximos pasos detallados` (A · responsive angostas, B · responsive teléfono, C · trabajo en red, D · fallo `gitStatsDraw`). El usuario elige el orden. Lo último que vio dibujado y le pareció bien es **A**; no ha dicho cuál toca.

**Avisos.**
- **La ventana real de DeskLens necesita cerrarse y abrirse** para cargar `ui/`: su servidor viejo no conoce `/ui/`. Si recarga antes, sale un aviso a pantalla completa.
- La copia aislada (`127.0.0.1:8799`) usa la carpeta común simulada `…\scratchpad\red\DeskLens` de la sesión anterior, con los equipos PC-CASA (`pc: localhost`, comparte `C$`) y PC-APAGADA.
- Los `Sueltos` de la config copiada son archivos **reales** del usuario, algunos con datos privados: no abrirlos para probar; usar las carpetas de `demo`.
- Los PDF de `demo` son de 2 a 4 bytes (falsos); para el visor hay uno válido, `demo\nuevo\docs_tienda\prueba-visor.pdf`.
- **Trampas nuevas al editar:**
  - `ui/js/*.js`, `index.html` y `organizador.js` van con CRLF.
  - Los scripts de parche escritos con el editor de archivos también quedan con CRLF: normalizar con `.replace("\r\n", "\n")` antes de buscar texto de varias líneas.

## 2026-11-24 · index.html separado en `ui/` (responsive, parte 1)
Corte mecánico, sin cambiar una sola línea: el `<style>` (1306 líneas) → `ui/estilos/01-base … 07-ventanas.css` y el `<script>` grande (8922 líneas) → `ui/js/01-base … 15-ventana.js` + `99-arranque.js`, cortados en los títulos `// ---------- …` (en el CSS, siempre fuera de cualquier bloque). `index.html` queda en 203 líneas: cabecera, HTML y `<link href="/ui/app.css">` / `<script src="/ui/app.js">` en el mismo sitio. `desklens.pyw`: `ui_unido(carpeta)` une los archivos por orden de nombre con un comentario `/* ===== ui/js/NN-….js ===== */` delante de cada uno, servido por `send_texto` sin caché. **El navegador sigue recibiendo un solo script**, así que las funciones se ven entre archivos igual que antes (no hay riesgo de orden de arranque); un archivo nuevo entra solo por su nombre (el número marca el orden). Si `/ui/app.js` no carga (servidor viejo sin la ruta), el `onerror` del `<script>` tapa la ventana con «ciérralo y vuelve a abrirlo».
Comprobado: la unión de los trozos = el index.html anterior, carácter por carácter (839 286); `node --check` de cada archivo y de la unión; `test_desklens.py` (lee las funciones del chat de `ui_unido("js")`) y `test_organizador.py` en OK; copia aislada sin errores nuevos en consola: novedades, Explorador, buscar, Git y Git a pantalla completa (Ignorados, Estadística, Historial, commit), consola, IA, ⚙ Ajustes, 🗂 Proyectos, editor y Ctrl+F, ⇆ comparador de 2 y 3 columnas, visor PDF, imagen, vista dividida. Único error visto: `gitStatsDraw` (ya existía; en pendientes). **La ventana real necesita reiniciar DeskLens** (su servidor no tiene la ruta `/ui/`).

## 2026-11-23 · Organizador: 🖧 parte 2, abrir por la red (camino mixto, fase 1)
`organizador.py`: `recurso_red`/`es_red` (UNC o unidad tipo 4 por `GetDriveTypeW`), `alcanzable(ruta)` (prueba el recurso en un hilo, `RED_ESPERA` 2 s, recuerda `RED_CACHE` 60 s; `olvidar_red`), `larga`/`corta` con `\\?\UNC\`, `leer_ancla` y `ubicar` no tocan lo que no responde (y sin ID de NTFS por la red), `_letras()` salta las Z: sin conexión. `compartidas_locales()` (registro `LanmanServer\Shares`, sin las `$`) y `pc` van en `equipos/<equipo>.json`; `anclas_de_otros` añade `red` = `ruta_en_red(ruta, pc, compartidas)` (la compartida más honda). `fichas()`: `_en_red` (misma ancla o, si es 🔗 por ruta, que exista; caché 30 s) → estado `ok` con `red`, `equipo`, `recurso` (`_marca_red`); si no responde, `otro_equipo` + `sin_conexion`. `_rutas_red` entra en `rutas_permitidas` (y `_resuelta` evita `resolve()` por la red). 💽: claves `R` + 8 hex para carpetas de red a mano (`anadir_red`, `quitar_red`, `letra_de_serie` devuelve su ruta → el recorrido funciona igual); rutas POST `disco/red`, `disco/red/quitar`, `red/reintentar`. Índice: lo de red, solo nombres.
`desklens.pyw`: `git_root` → `git_red_seguro(repo)` (añade `safe.directory` de ese repositorio por `GIT_CONFIG_COUNT/KEY_n/VALUE_n` del proceso, no la config global); en `post()` las rutas `/api/git/*` (menos blame) con ruta de red → 400 «solo se mira». `organizador.js`: «🌐 PC-X» (`.ored`) en tarjeta, árbol, ⓘ y ficha; «○ PC-X sin conexión»; `node[?red]` con borde punteado; 💽 con 🌐 Carpetas de red (＋ Añadir, ✕, ↻). Probado en la copia aislada por SMB de verdad (`\\localhost\C$`): PC-CASA simulado, abrir/guardar, commits en ⓘ, commit bloqueado, 403 fuera de lo comprobado, PC-APAGADA → ○ al instante; prueba nueva en `test_organizador.py`. Sin probar: equipos reales, un dueño distinto en git («dubious ownership» no sale con localhost).

## 2026-11-23 · Ramas: solo `publico` y `privado`
Para no confundirse con cuatro ramas: `organizador` → **`privado`** (renombrada; solo en este PC, nunca se sube a `origin`, que es público) y **`publico`** (GitHub, la que todos ven). Borrada `ventana-sin-edge` (estaba entera dentro de `privado`). `main` (foto del 2026-11-03 en un solo commit, sin historia en común) queda como marca **local** `respaldo-main` (no subirla: nada de `git push --tags`); se borra en GitHub cuando la rama principal del repositorio pase a ser `publico`.

## 2026-11-22 · 🔁 Traspaso: estado del módulo Proyectos para seguir con otra IA
**Dónde está todo.** Rama `privado` (antes `organizador`; solo en este PC, sin subir; contiene entera a `publico`). Módulo en `organizador/`: `organizador.py` (servidor, rutas `/api/org/…` vía `get()`/`post()`), `organizador.js` (tablero, vista del proyecto, Flujo/Red con Cytoscape 3.30.2 cargado al abrirlas, ventanas), `organizador.css`, `test_organizador.py`. La ventana de DeskLens ya no está toda en `index.html` (desde 2026-11-24): estilos en `ui/estilos/*.css` y código en `ui/js/*.js`, que el servidor une en orden en `/ui/app.css` y `/ui/app.js` (`ui_unido()`). Toca también el código de la ventana (pestañas por proyecto, hoy en `ui/js/09-pestanas.js`: `tabSetGet`/`tabSetPut`, `window.tabGuard`, `esDeFuera`, `anclarSiFuera`, `exploreHasta`) y `desklens.pyw` (`add_abiertos`, `anclar_suelto`, `allowed()` con `abiertos`).
**Documentos.** Qué se aprobó y cómo: `implementar_organizador.md` (cada pieza con «✅ … (ok y hecho fecha)»). Qué cambió para el usuario: `novedades.md` (lo posterior a v1.169 aún sin número de versión). Detalle técnico de cada cambio: las entradas de abajo en esta bitácora. **Lo que falta, detallado:** `## Pendientes › Módulo manejador de proyectos › Lo que falta del organizador`.
**Datos.** De cada equipo: `historial/organizador/` (`anclas.json`, `discos.json`, `ajustes.json`, `actividad.log`, `carpetas.db`, `pesos.json`, `MAPA.md/json`). Comunes (o en la carpeta compartida si 🖧 está activo): `proyectos/<id>.json`, `notas/`, `versiones/`, `quitados/`, `equipos/`, `entradas.json`. Variables `DATA` y `COMUN` en `organizador.py`. Los datos reales del usuario NO se tocan sin su permiso.
**Pruebas.** `python organizador/test_organizador.py` (rápida) y `python test_desklens.py` (varios minutos; mejor en segundo plano). Ambas deben terminar en «OK: …». `node --check organizador/organizador.js` para la sintaxis.
**Copia aislada para probar en el navegador** (nunca la ventana real del usuario): un script fuera del repo que carga `desklens.pyw`, copia `config.json` a una carpeta temporal y sirve en `127.0.0.1:8799`:
```python
spec = importlib.util.spec_from_file_location("desklens", r"G:\Atril\desklens.pyw"); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
tmp = Path(__file__).parent / "datos-prueba"; tmp.mkdir(exist_ok=True)
cfg = json.loads(m.CONFIG.read_text(encoding="utf-8-sig")); m.CONFIG = tmp / "config.json"; m.CONFIG.write_text(json.dumps(cfg), encoding="utf-8")
m.INDEX_DB = tmp / "indice.db"; m.WIN_DATA = tmp / "ventana_datos.json"; m.org.configurar(tmp / "organizador")
m.Server(("127.0.0.1", 8799), m.Handler).serve_forever()
```
Las fichas de prueba usan carpetas de prueba temporales (nunca anclar carpetas reales del usuario al probar). Reiniciar el script tras cambiar Python.
**Cómo trabaja el usuario (reglas que pidió, respetarlas):**
- Antes de construir, **dibujar en texto** cómo quedará y esperar su «ok». Si pregunta «¿es viable?», responder con el dibujo.
- Cada pieza aprobada se anota en `implementar_organizador.md`; cada cambio, en `novedades.md` (en llano) y en esta bitácora (técnico).
- Todo lo que cambia la vista o se pulsa se recuerda **por proyecto**. Las ventanas no bloquean (clic fuera o Esc cierran) salvo con cambios sin guardar.
- **Transparencia:** decir siempre qué pasa y dónde (📋 Actividad). No escribir nada en sus carpetas sin que lo sepa.
- Todo atajo va a Preferencias › KEYS (`KEYS.push` en `organizador.js`), por sección.
- Terminar cada entrega con un **flujo para probar por menús**. Commit solo cuando lo pide.
- Él decide el orden: los pendientes solo se sugieren, no se empiezan solos.
- Español de España sin «vosotros» («las dos ramas cambiaron», no «cambiasteis»).
- Probar el teclado de verdad (teclas reales); el panel del navegador a veces cambia de escala entre capturas: para clics fiables, buscar el elemento (referencias) y no fiarse de coordenadas de una captura vieja.
**Trampas conocidas al editar.**
- `organizador.js` va con LF y `organizador.py`/`.css` mezclan LF y CRLF: los parches con reemplazo de texto deben detectar el salto de línea del archivo.
- En heredocs de bash las barras invertidas se comen (`\\` → `\`, `\b`, `\r`…): escribir los scripts de parche con un editor de archivos, no con heredoc, cuando lleven `\`.
- En CSS, el carácter invisible LRM va escrito `content:"\200E"` (las rutas recortadas con `direction:rtl` lo necesitan para no salir como «\:G»).
- `abrirDlg` reutiliza el mismo `<dialog>`: lo que una ventana deja (estilos, `onclose`, variables CSS) hay que limpiarlo al cerrar; el `close` de la anterior puede llegar tarde (`if (d.open) return`).
- Los clics sobre lo que flota en la pizarra deben `aislar()` para que Cytoscape no los tome como «clic en el fondo».
**Últimos commits de la sesión** (los más nuevos primero): carpeta nueva (este) · tarjeta con solo lo necesario `7e11a1b` · carpetas 🔗 por ruta `95da561` · pestañas por proyecto y Sueltos `87dd530` · compartir entre equipos parte 1 `50d4416` · ☑ Pendientes `3eec60f` · 🚦 Ordenar entornos `a1caaf5` · filtro y fluidez `1313a81` · sin montarse `f149fb9` · foco/filtro/explorador `b0c6810`.
**Siguiente paso sugerido** (lo decide el usuario): ver el traspaso del 2026-11-24 (arriba) y `## Pendientes › ▶ Próximos pasos detallados`; además siguen 10 · respaldo de BD y 12 · buscador global.

## 2026-11-22 · Organizador: ⓘ a la derecha con los commits del archivo, y arreglos de la cinta
**Arreglos.** (1) La versión anterior metía el árbol del proyecto en `toggleSide`, que también usa `sideView` (📁 🔍 ⎇): con el proyecto, esos botones plegaban el árbol en vez de la barra. Ahora `toggleSide` vuelve a ser solo la barra y `togglePanelIzq` (▯ y Ctrl+B) decide; `orgPanelIzq.activo()` exige además `orgEnProyecto()`. (2) Clic en 📁/🔍/⎇ con el tablero abierto: el capturador de `#ribbon` cerraba y luego `sideView` lo tomaba como «otro clic en la vista que ya se ve» y ocultaba la barra (fallo de antes); ahora para el clic, cierra y llama `sideView(v, true)`. (3) `abrir()` con `O.pantalla === 'proyecto'` (se cerró dentro de un proyecto) no volvía a `entrarTabs`: salían las pestañas normales y `orgEnProyecto()` era falso.
**ⓘ en el Contenedor.** `#pI` deja de flotar: 4.ª columna `auto` de `.oadm`. `togglePanelDer` (▯ derecho y Ctrl+J) usa `window.orgPanelDer` (activo/abierto/alternar) o, fuera, `setIA`. `renderTabs` avisa con `window.orgTabActiva(cur)` (solo actúa si cambió la pestaña y es del proyecto). Clic en una carpeta del árbol con el panel abierto → `infoMostrar(carpeta)`. `infoArchivo` → `commitsArchivo(ruta)`: `/api/git/log`, 25 líneas + «… N más», clic → `compareDialog(ruta, {cols: 2, picks: [commit, disco]})`; «⇆ Comparar…» → `compareDialog(ruta)`. Ctrl+J en KEYS › Proyectos.

## 2026-11-22 · Organizador: ▯ / Ctrl+B ocultan el árbol del proyecto
En el Contenedor de un proyecto el ▯ de las pestañas cambiaba `body.noside` (la barra lateral de DeskLens, que ahí no se ve): no hacía nada. `index.html`: `toggleSide` y el título del ▯ en `renderTabs` preguntan antes a `window.orgPanelIzq` (`activo`/`oculto`/`alternar`, en `organizador.js`). `.oadm.sinarbol` oculta `.oarbol` y `.ores`; `O.adm.sinArbol` se guarda en la vista del proyecto. `adminArchivos` y `devolverPanes` llaman a `renderTabs` para que el título del ▯ diga «árbol del proyecto» o «barra lateral» según dónde estés. Ctrl+B anotado en KEYS › Proyectos.

## 2026-11-22 · Organizador: vista del proyecto con 3 pestañas en una fila
`organizador.js`: `TABS` = archivos · pendientes · proyecto (con icono + `<span>` que se oculta en ventana estrecha); `TAB_VIEJA` traslada la pestaña guardada (ficha/estado/historial → proyecto; git/notas → archivos). En Archivos, `admin()` mueve `nav.otabs` al principio de `.obarra` (Contenedor y pizarra la pintan antes de su primer `await`). `adminProyecto`: `<details class="osecc">` Datos (`fichaCampos(f, corto)` sin estado/avance/partes; `fichaDatos` solo manda estado/avance si están) · Partes y carpetas (`adminEstado`, con 🧩) · Historial (`adminHistorial`); abiertas en `O.adm.secc` (en `guardarVista`), carga perezosa. Quitados `adminFicha`, `adminGit`, `adminLuego`; `abrirGit(f)` desde el botón `#aG` («⎇ …» de la cabecera) pregunta antes de `/api/agregar`. CSS: `.obarra .otabs`, `.ogitchip`, `.oproy .osecc`.

## 2026-11-22 · Organizador: 🆕 carpeta nueva (punto 11, lo mínimo)
Se descartaron las plantillas (PHP, Python…: inventadas, no reflejan cómo trabaja el usuario). `organizador.py`: `crear_carpeta(ruta, git)` (nombre válido, la de arriba existe, nunca encima de una que ya está; `git init -b main`); en `_partes`, una carpeta con `crear` se crea antes de anclarla (con `fallos`, y `estricto` no deja la ficha a medias). `organizador.js`: botón 🆕 Carpeta nueva… y su formulario (revisa en vivo con `analizar`; 📁 Elegir… usa el explorador con «📍 Crear aquí»), fila «🆕 se creará al pulsar Crear», y la carpeta va con `crear`/`git` al crear o añadir.

## 2026-11-22 · Organizador: tarjeta con solo lo necesario
`organizador.py`: `pesos_proyectos()` suma el peso de las carpetas de cada ficha con `peso_carpeta` (3 a la vez) y lo guarda en `pesos.json` de este equipo un día (`PESO_DIA`); mientras falta algo devuelve `calculando` y lo de la última vez; `recalcular_peso()`; `registrar_entrada()` en `entradas.json` de la carpeta común (por equipo); `datos_tarjeta()` añade a `estado` las entradas y, compartiendo, los equipos (los de sus carpetas, este si tiene alguna aquí y los que entraron). Rutas GET `pesos`, POST `entrada`, `pesos/recalcular`. `organizador.js`: tarjeta nueva (ruta principal con `rutaPrincipal`, `pesoTxt`, `ultimaEntrada`/`cuandoFue`), lista con esas columnas, `cargarPesos()` (sondeo cada 2,5 s mientras calcula, solo cambia los `[data-peso]`), órdenes nuevos, ⋯ con Claude, terminal, web y Recalcular peso; 📂 y >_ usan la carpeta principal.

## 2026-11-22 · Organizador: carpetas sin ancla (🔗 por ruta) y no crear proyectos a medias
Caso real: «Google Drive - Mi Carolina» se creó vacío porque `H:\Google Drive - Mi Carolina` es el punto de montaje de Google Drive para escritorio (un junction a otro volumen) y en su raíz no se pueden crear archivos: el ancla falló («No such file or directory») y la ficha se creó con una parte vacía (el aviso solo salió en la barra y en 📋).
`organizador.py`: `puede_anclar(carpeta)` (prueba de verdad: crea y borra un temporal; motivo en llano: disco entero, raíz de Google Drive por «Mi unidad/My Drive/Otros ordenadores», nube, solo lectura); `analizar_ruta` da `anclable`, `motivo` y `sugerida` («Mi unidad»). Entradas `ruta:<id>` con `porruta: {ruta}` (`_ruta_fija()` para ellas y los accesos): `_partes`, `fichas()` (ok/falta/otro_equipo, git, nombre), `nombre_principal`, `rutas_permitidas`, `rutas_indice`, `_ancla_de_ruta`, `_usos_por_ruta`, `_instantanea`, `restaurar_version`, `DESTINO_RE`, recorrido (no se buscan), `publicar_equipo`. `_partes(…, fallos)`: `crear_ficha` con `estricto` (lo manda ＋ Nuevo proyecto) y `anadir_carpetas` no crean nada si una carpeta falla; el flujo de arranque (varias fichas) sigue saltando con aviso. `cambiar_modo_ancla()` + POST `ficha/modo_ancla` (ancla ↔ por ruta; cambia principal, uniones, posiciones, pendientes y notas; al quitar, borra el `.desklens-ancla` si ninguna otra ficha lo usa). `organizador.js`: fila en rojo con «🔗 Usar sin ancla · Elegir «Mi unidad» · 📁 Examinar dentro…», Crear bloqueado mientras quede una; 🔗 en el árbol, Flujo, Red y ⓘ; `itemModoAncla` en los clics derechos. Probado con una carpeta de prueba con «Mi unidad» dentro y escritura denegada (icacls).

## 2026-11-22 · Pestañas por proyecto y archivos de fuera sin anclar solos
`index.html`: `tabSetGet()` / `tabSetPut(set)` (juego de pestañas de los dos lados: tabs, cur, previewTab, grupos; crea o quita la vista dividida sin juntar pestañas; redibuja cada lado); `openTab` pregunta antes a `window.tabGuard` y, si el archivo es nuevo y de fuera (`esDeFuera`: ni de un proyecto, ni de Sueltos, ni de una ficha, ni dentro de un proyecto del organizador), abre el Explorador en su carpeta con él marcado (`exploreHasta`); doble clic en el título de la pestaña: `pinTab` + `anclarSiFuera`. `organizador.js`: `entrarTabs(id)` / `salirTabs()` en una cola (`desklens.org.tabsEn`, `…tabsNormal`, `…tabs.<id>`), al entrar y salir del proyecto y al cerrar el tablero; al arrancar, si DeskLens se cerró dentro de un proyecto y no vuelve a él, se ponen las normales; `tabGuard` (lo de otra ficha o de fuera: `adminSalir` + `cerrar` y se abre al terminar el cambio; lo soltado en `#panes` en los 15 s anteriores se queda; mientras se cambia de juego, lo pedido espera). Fuera «reabrir el último archivo». `desklens.pyw`: `add_abiertos()` (lista `abiertos` en config.json, 300 últimos) en vez de `add_paths("sueltos")` al soltar en la ventana, en `/api/abrir_fuera` y al arrancar con archivos; `allowed()` la incluye; `anclar_suelto()` + POST `/api/anclar_suelto` (no ancla lo que ya está en un proyecto, en Sueltos o en una ficha). Crear un archivo y mover/copiar siguen dejando sueltos (son acciones tuyas, no «abrir»). Sin probar aquí: soltar archivos del Explorador de Windows sobre las pestañas del proyecto (el panel de pruebas no simula ese arrastre).

## 2026-11-22 · Organizador: 🖧 compartir entre equipos, parte 1 (camino B)
`organizador.py`: `COMUN` (carpeta común o `DATA`) para `proyectos/`, `notas/`, `versiones/`, `quitados/`; `anclas.json`, discos, ajustes, actividad, MAPA y `carpetas.db` siguen en `DATA`. Ajustes `compartir`, `compartir_carpeta`, `equipo`; `_aplicar_compartir()` al cargar, en `configurar()` y al guardar ajustes. `publicar_equipo()` deja en `equipos/<equipo>.json` dónde ve este equipo cada ancla (solo las que están en su sitio), en cada cambio (con el mapa) y cada hora; `anclas_de_otros()`; en `fichas()` un ancla «falta/desconectado» aquí que otro equipo ve pasa a `otro_equipo` (+ `equipo`, `visto_equipo`), fuera de ⚠. `previo_compartir` / `activar_compartir` (sube fichas: iguales por anclas se quedan las de allí, mismo id distinto → id-2; copia notas, versiones y quitados que falten) / `desactivar_compartir` (copia de vuelta). `escribir_json` con temporal propio (dos equipos escriben a la vez). Rutas GET `compartir`, POST `compartir/previo|activar|desactivar`; `estado` lleva `compartir`. Prueba con dos equipos simulados (PC-A sube, PC-B se une y ve las carpetas de PC-A como «otro_equipo», sin alertas).
Pendiente (parte 2): encontrar esas carpetas por la red (\\PC\recurso o unidad) para abrirlas y verlas, no solo nombrarlas; parte 3: aviso si dos equipos cambian la misma ficha.

## 2026-11-22 · Organizador: ☑ Pendientes (punto 7, Fase 2)
`organizador.py`: `pendientes` en la ficha (`_limpiar`: id, texto hasta 4000 con saltos de línea, hecho + `hecho_en`, ancla opcional; vacíos fuera; 500 como mucho), `restaurar_version` lo conserva, MAPA.md lista los que faltan. `organizador.js`: pestaña `adminPendientes` (textarea grande para añadir y para editar en su sitio, Ctrl+Enter; casilla; arrastre con el puntero por ⠿; Alt+↑ ↓; ⋯ unir a una carpeta con buscador, quitar unión, borrar con pregunta), número en la pestaña, línea en la tarjeta, columna ☐ en la lista, `pendCapa` en Flujo/Red (☐ n en la carpeta unida; clic → la pestaña). Lo nuevo va al final de lo que falta.

## 2026-11-22 · Organizador: 🚦 Ordenar entornos
`organizador.js`: `ordenarEntornos(f)` sobre `abrirDlg`: lista de las carpetas de las partes Entornos (etapa vacía → `etapaSugerida` o Pruebas, marcada «sin etapa»), arrastre con el puntero (no con el arrastre del navegador: el de prueba no lo dispara y en WebView es irregular), ↑ ↓ / Alt+↑ ↓, ⋯ sacar a otro tipo o quitar, `↕ Ordenar por etapa` (estable). Guarda con `ficha/guardar` + partes completas: la primera parte Entornos con el orden, las demás Entornos vacías se quitan, lo sacado va a la primera parte de su tipo (o una nueva). `carpetaGuardar()` manda ancla, remota, `archivo.ruta` e icono propio. Arreglo: `editarFicha` no mandaba la ruta de los accesos ↗ (el servidor rechazaba la ficha).

## 2026-11-22 · Organizador: filtro siempre visible y pizarra más fluida
`organizador.js`: `filtroPizarra` crea el cuadro una vez (`.ofcab`) y `pintar()` solo rehace los tipos (antes rehacía todo y había que devolver el foco); los tipos se ven con `:focus-within` o `.fijo` (▾); `tabIndex -1` en la caja para que un clic dentro no los cierre. `aplicarFiltro` usa `cacheDir` (lo leído) y `desplegarEnLote` (marca `lote`: `desplegar` no ordena ni repinta; al final un `ordenarRama` por rama); también al volver al proyecto. Filtro de nombre: no esconde carpetas abiertas (ni en el explorador). Rueda: deltas acumulados y aplicados en `requestAnimationFrame`. Medido: filtrar 9–20 ms tras la pausa de 160 ms (antes, una lectura de disco y un reordenado por carpeta).

## 2026-11-22 · Organizador: lo desplegado sin montarse
`organizador.js`: `ordenarRama(cy, n, flujo, animar)` recoloca todo lo desplegado de la carpeta del proyecto de la que cuelga (`anclaDe`): Red en abanico con un hueco por carpeta proporcional a lo que tiene abierto (`desc`), Flujo en filas de 4 con el ancho de cada rama (`medir`/`colocar`). Luego `separar()` (cajas con su nombre; solo mueve `.sub`/`.mas`, en Flujo solo de lado) y otra pasada tras `ladosRed` porque los nombres cambian de lado. Anima desde donde estaban. Se llama al desplegar y al plegar. Red: `min-zoomed-font-size` en lo desplegado. Probado con 3 carpetas de 14 archivos + 6 documentos: 0 solapes en Red y en Flujo (antes, decenas).

## 2026-11-22 · Organizador: 🎯 foco, 🔍 filtro y 🗂 Explorador en el panel derecho
`organizador.js`: `enfocar(f, cy, ruta)` abre el camino con `desplegar` (desde `raizDe`), pliega los `.sub` abiertos fuera del camino y `marcarFoco` (clase `.fuera` en todo menos camino + contenido; sube por aristas sub/jer/etapa y por el bloque compuesto; camino `.ofoco` arriba). `quitarFoco` con clic en el fondo o Esc. Doble clic: foco (otra vez en el enfocado: pliega). Filtro: `CATS`/`catDe`/`pasaFiltro`; `desplegar` filtra antes del límite y guarda todo en `cy.scratch('todos')` para contar; `aplicarFiltro` vuelve a desplegar y re-marca el foco. Panel: `armarPanel` (pestañas, ancho), `explorarEnPanel` usa `arbol()` (ahora devuelve la promesa de su restauración: si no, marcaba antes de que terminara y se perdía) con sus propios clics; `marcarExplorador`, `filtrarExplorador`. `aislar()`: los clics del filtro y del camino no llegan a Cytoscape (contaban como «clic en el fondo» y quitaban el foco). Arreglos de paso: el nodo 'p' no se re-desplegaba al volver; en Flujo lo de dentro sigue el lado de su carpeta.

## 2026-11-22 · Organizador: «Contenedor con nombre» (raíz = nombre o ★)
`organizador.py`: campo `raiz_nombre` en la ficha (`_limpiar`; al encenderlo `nombre_sigue` = False y ya no se vuelve a poner al cambiar de ★), `restaurar_version` lo conserva, posiciones también en `flujo:nombre`/`red:nombre` (solo si llegan). Crear sin partes ya valía.
`organizador.js`: `modelo()` con `conNombre`: raíz 'p' = nombre (icono `etiqueta`), nodo compuesto `bloque:entornos` (las etapas llevan `parent`, cadena sin arista desde 'p'), las demás partes salen del bloque. `vistaPos()` separa las posiciones por modo; el bloque no se guarda ni se mueve a mano (su sitio sale de sus etapas). `cadenaDe` empieza en la primera etapa del bloque; `flujoBloque()` (breadthfirst del resto y encima la fila y el nombre); `radial()` centra el bloque y pone el nombre arriba. Árbol: rama propia con 🏷 nombre → Entornos → partes. `itemConNombre()` (fila `{el, btn}` de `openMenu`): el repintado cierra el menú (el visor pierde el foco), así que lo vuelve a abrir en su sitio. ★ Hacer principal queda desactivado con el modo nombre. Al probar: la pantalla emulada a 1280×800 cambiaba de escala entre capturas y un clic cayó en «Mover a › Entornos» (deshecho en la copia).

## 2026-11-22 · Organizador: la terminal sin salir del proyecto
`organizador.js`: `accion('terminal')`, «>_ Terminal aquí» del árbol y del panel ⓘ ya no llaman a `adminSalir(); cerrar()`: `#panel` está en `<main>` junto a `#org` (fila 1), así que la consola sale debajo de la vista del proyecto.

## 2026-11-22 · Organizador: el árbol del proyecto se entera de los renombrados
`index.html`: `renameOnDisk` emite `desklens:renombrado` {de, a}. `organizador.js`: `refrescarArbol(de, a)` cambia en `O.adm.abiertas` y `O.adm.ultimo` las rutas renombradas y vuelve a leer las carpetas desplegadas (`abrirCarpeta(n, T, true)`), conservando el desplazamiento; si lo renombrado es una carpeta del proyecto, `cargar()` (el ancla dice dónde está). También al volver a la ventana (`focus`), para lo renombrado fuera de DeskLens. Sin comprobar en la copia aislada: renombrar desde dentro una carpeta raíz (DeskLens no deja renombrar fuera de lo añadido).

## 2026-11-22 · Organizador: 🔍 en Examinar y bloques que se arrastran en ＋ Nuevo proyecto
`organizador.py`: `buscar_carpetas(en, q, archivos)` por niveles con `os.scandir`, clave `normalizar` (sin acentos ni separadores), salta `SALTAR_BUSCAR` y ocultas, para en 200 / 6 niveles / 4 s y lo dice en `motivo`; GET `buscar_carpetas`.
`organizador.js`: el explorador pinta la lista aparte (`lista()`) para filtrar sin perder el foco; `[data-esc]` hace que el Esc general de las ventanas (en captura) deje pasar el del buscador. Separadores `.onvsep` con un solo manejador delegado (AbortController al cerrar), tamaños en variables CSS (`--nvw` va con `min(…, 100% - 307px)`), ventana con `resize:both` y ResizeObserver. Al probar: el `close` de la ventana anterior llegaba tarde y borraba los tamaños de la nueva (ahora `if (d.open) return`); el LRM de las rutas recortadas en CSS (`content:"\200E"`) evita que `direction:rtl` dé la vuelta a «G:\».

## 2026-11-22 · Organizador: casillas en la vista Lista, quitar varios y ↶ Proyectos quitados
`organizador.py`: `quitar_ficha` guarda en la copia `_anclas` ({id: ruta}) y `_quitado`, y devuelve la ruta; `quitar_fichas(ids, borrar_anclas)` borra `.desklens-ancla` solo si el ancla está donde dice el registro y no la usa un proyecto que se queda; `quitados()`, `recuperar_quitados()` (vuelve a escribir el ancla con el mismo id si falta; no pisa una ficha que ya existe), `vaciar_quitados()`. Rutas GET `quitados`, POST `fichas/quitar`, `quitados/recuperar`, `quitados/vaciar`; `estado` y `ajustes` cuentan los quitados.
`organizador.js`: `O.marca` (no se guarda; se recorta a lo visible), `marcar()` con Mayús, `estadoVarios`, `quitarVarios` (sustituye al `ask` de un solo proyecto), `aviso()` con ↶ Deshacer, `quitadosDlg`. Al probar: la barra encima de la tabla empujaba las filas y el Mayús+clic caía en otra; ahora ocupa la cabecera de la tabla.

## 2026-11-22 · Organizador: ＋ Nuevo proyecto a mano y barra del tablero en una fila
`organizador.py`: `analizar_ruta` (existe, git, tipo y etapa sugeridos, en qué proyectos está, dentro de / contiene), `sugerencias` (LIKE sobre carpetas.db del último recorrido, sin recorrer nada), `anadir_carpetas` (a la parte de su tipo; «Mover aquí» quita de los otros con `_quitar_de_otros`), `crear_ficha` acepta `principal_ruta`; accesos a archivos con ancla `archivo:<id>` (sin archivo de ancla; estado ok/falta; fuera de la búsqueda de anclas). Rutas GET `analizar`, `sugerencias`, POST `ficha/anadir`.
`organizador.js`: `nuevoProyecto(f, tipo)` con lista, explorador dentro (mismo /api/explorar), autocompletar, sugerencias y «Así queda» en vivo (árbol propio; Flujo y Red con `dibujar` en solo lectura). Ctrl+N en fase de captura: el «nuevo archivo» de DeskLens lo atrapaba antes. `.omini` ya era el minimapa: el segmento se llama `.onvseg`.
Descartado: diálogo nativo de carpetas (la ventana propia corre en otro proceso) y soltar desde el Explorador (la página no recibe la ruta completa).

## 2026-11-21 · Organizador: Fase 1b (v1.169)
`organizador.py`: `guardar_version()` tras cada cambio de ficha o nota (gzip en `versiones/<id>/`, índice en `indice.json`, junta los automáticos de 5 min, no guarda si no cambió), `leer_version`, `restaurar_version` (guarda antes «antes de restaurar»), `commits_proyecto` (git log de la carpeta de código → versión de ese momento), notas `notas/<id>.md` con cabecera (proyecto, destino nodo:/parte:/conector:/caja:/proyecto). `_limpiar` valida conexiones, cajas y posiciones. `organizador.js`: `modelo()` común a las 3 vistas, `diferencias()` (nuevo/quitado/movido/cambiado, notas), `dibujar()` con Cytoscape (rueda propia: desplaza; Ctrl+rueda: zoom), `minimapa()` en canvas, `notasCapa()` (💬 sobre los nodos), `panelNotas()`, `compararArbol()`. Arreglos al probar: el dbltap de Cytoscape se dispara con dos toques en nodos distintos (doble clic propio), el menú general de DeskLens va en captura (`[data-menu-propio]` en index.html), guardar el diagrama no debe pisar las partes calculadas, el icono sugerido no cuenta como cambio.
Pendiente: historial de versiones de archivos por ancla + cuota por proyecto; Fase 2.
Después: «Mover a» en el clic derecho del árbol, Flujo y Red → `POST /api/org/ficha/mover_carpeta` (`mover_carpeta()`: primera parte del tipo o una nueva junto a la de origen, quita la vacía, etapa por nombre e inserción por orden de etapa en Entornos; una etapa remota solo puede estar en Entornos). Arreglo: `admin()` repintaba con `#panes` prestado dentro del HTML viejo y lo perdía (salía «null»): ahora `devolverPanes()` siempre antes de repintar. `O.adm.cmp` es siempre un objeto: «comparando» es `cmp.v`.
Panel ⓘ: `infoMostrar()` (con `infoTok` para cortar lo que llega tarde si eliges otra cosa) → `infoCarpeta` / `infoArchivo` / `infoResumen` / `infoRemota`; `migas()` (barra de ruta desde la carpeta anclada). Servidor: `info_carpeta`, `peso_carpeta` (hilo por carpeta, máx. 3, caché 5 min, `hijos` = peso de cada hijo directo, salta enlaces/uniones y la marca de ancla), `parar_peso`, `dentro_de_proyecto` (solo bajo carpetas ancladas). Subflujo/subred: `desplegar()` añade nodos `.sub`/`.mas` con `data(desde)`; no se guardan en `posiciones` (dragfree los excluye) y se reabren desde `O.adm.exp[vista]`.
Barra única: `pestanasVista()` + `grupoHistorial` + `cablearBarra()` en Contenedor y pizarra (fuera el `<select id="aV">` y `barraComparar`). Comparativo en ventana: `comparar(f, v)` sobre `abrirDlg` (`data-tipo="cmp"`, `oninput` anulado para que «Solo cambios» no cuente como cambio sin guardar), versiones + commits ordenados por fecha, `dibujar()` dos veces en solo lectura con viewport a la par, `arbolComparado()` para el Árbol, `diferencias()` con frases. Se quitaron `versionAntes`, `navegarCambios`, `compararArbol` y el ↑↓ global; `O.adm.cmp` guarda solo el estado de la ventana (versión, vista, solo cambios). Ojo: DeskLens oculta los `<aside>` con el tablero abierto (la lista de versiones es un `<div>`).
Arreglo: `adminArchivos` reabría `O.adm.ultimo` en cada repintado del Contenedor (al volver de Flujo/Red, una pestaña cerrada se abría sola). Ahora solo con `O.adm.reabrir` (puesto en `adminAbrir`, se gasta al primer Contenedor) y `closeTab` va envuelto: si la pestaña cerrada era `ultimo` (y no se canceló), se olvida.
Carpeta principal: `principal_de(f, ruta_de)` (elegida si sigue en la ficha; si no, Código con git → cualquiera con git → Código → la primera; nunca una remota), calculada en `fichas()` (`principal`, `principal_elegida`) y en `leer_version` (la de entonces; `calcular=False` al restaurar para no fijar la de por defecto). `nombre_sigue`: el proyecto se llama como la principal (se pone al crear si coinciden, se quita si le pones otro nombre, se pone al cambiar de principal si se llamaba como la vieja). `modelo()`: la principal es la raíz `'p'` (así siguen valiendo notas «proyecto», uniones y posiciones); sus notas `nodo:` se ven ahí (`principalActual` en `idDeDestino`); `carpetaEn`/`carpetasDe` para que `diferencias()` la siga viendo como carpeta. Etapas: `cadenaDe()`; `flujoCadena()` (breadthfirst sin la cadena y luego la fila) y `radial()` con un hueco a la derecha para la cadena. Iconos: `IC` (SVG propios 24×24), `svgI/icoT/icoE/icoC` en HTML y `icoUrl` (data URI con width/height, si no Cytoscape lo pinta diminuto) dentro de los nodos; en Flujo el ancho del nodo se mide con canvas (`anchoTexto`) porque los espacios iniciales se recortan al partir líneas. Árbol: `.orama` + `.ohijos`/`.ocont` y `marcarUltimos()` para el └─. Arreglo de paso: dos versiones guardadas en el mismo milisegundo tenían el mismo número y se pisaban (prueba que fallaba a ratos).
Red radial: `radial(cy)` sustituye a `cose` (al azar, amontonaba hijos y pisaba etiquetas): árbol por aristas `jer` (y `g:` de los fantasmas), ángulo de cada parte proporcional a sus carpetas, R1 ≥ 170 y R2 con ~46 px de arco entre carpetas; cajas en fila debajo. `ladosRed()` pone `data(lado)` (der/izq/arr/aba) según el ángulo respecto al proyecto (partes: de lado, para no caer sobre sus líneas) y se recalcula en `free`. Etiqueta `data(corto)` (30 caracteres por línea) con fondo; la entera va en el `title` al pasar el ratón.

## 2026-11-21 · Organizador: Fase 1a completa (v1.168)
Vista por proyecto en localStorage `desklens.org.vista.<id>` (tab, q, arbolW, scroll, abiertas, ultimo). Índice: `org.rutas_indice()` da (carpeta, modo) por tipo de parte; `idx_targets` las recorre y `IDX_MODO` decide en `idx_file` (estado «nombre» = solo nombre; si cambia el modo, se reindexa); `/api/org/ficha|fichas|convertir|ajustes` despiertan el índice. ⚙ Ajustes: `index.html` llama a `orgAjustes.nav/seccion/enlazar/guardar` (filas `.orow.krow` para el buscador). MAPA.md/MAPA.json con `mapa_luego()` (2 s tras cada cambio; `MAPA_AUTO` apagado en pruebas). Respaldo: `vigilante()` (hilo desde `main`) una vez al día a `<disco>\DeskLens-respaldo\organizador\<fecha>`, sin carpetas.db. Ctrl+E: `#orgPal` flotante, búsqueda de archivos con `/api/arbol/filtro`. Probado en la copia del puerto 8799.
Pendiente: Fase 1b (Flujo y Red en pizarra, historial de estructura y comparativo, notas en nodos).

## 2026-11-21 · Organizador: vista del proyecto, papelera y ventanas sin bloquear (v1.167)
Clic en una tarjeta → `admin()` en organizador.js: cabecera (estado, avance con clic en la barra, git, botones) y pestañas. En Archivos, `#panes` de DeskLens se mueve dentro de la vista (`panesHome`, como `#gitv` en Git a pantalla completa) y vuelve con `devolverPanes()` al salir o cambiar de pestaña; árbol con `/api/dir` (carpetas ancladas ya pasan `allowed`), búsqueda con `/api/arbol/filtro`, tamaños con `/api/carpeta/tam`. Git: si la carpeta de código no es proyecto de DeskLens ofrece añadirla (la vista Git trabaja con `side.proyectos`). Papelera: `ubicar()` distingue `$Recycle.Bin` (estado papelera, guarda la ruta de antes; vaciada → eliminada; restaurada → ok). `orgDlg` con `show()` en vez de `showModal()`: clic fuera o Esc cierra, solo pregunta si hubo `input`. Carpetas con espacio o punto final: `larga()` (\\?\). Probado en la copia del puerto 8799.
Pendiente: índice por tipo de parte, apartado en ⚙ Ajustes, MAPA.md (M1), Ctrl+E (M2), respaldo diario; luego Fase 1b.

## 2026-11-21 · Organizador de proyectos, Fase 1a (v1.167)
Módulo aparte en `organizador/` (plan aprobado pieza a pieza en `implementar_organizador.md`). `organizador.py`: anclas (`.desklens-ancla` = {id, creada}, oculto, a `.git/info/exclude`), registro `anclas.json` (ruta, serie del volumen = `st_dev`, ID de NTFS = `st_ino`), `ubicar()` (ruta → OpenFileById por ID de NTFS), `Recorrido` en hilo (solo `os.scandir` de carpetas; modo anclas para en cuanto aparecen; modo arranque guarda nombres en `carpetas.db`), exclusiones por disco con `*` por tramo, `relaciones()` por nombre normalizado (semillas: git/archivos de proyecto/hijas de contenedores como Webs o htdocs; genéricos fuera; homeshape_calidad se absorbe en homeshape), fichas en `proyectos/<id>.json` sin rutas, `actividad.log`. Enchufe en `desklens.pyw`: import protegido, `/api/org/*`, `/organizador/*.js|css`, `allowed()` acepta carpetas ancladas, `/api/agregar` rechaza discos enteros, `git_summary(rutas)`. `index.html`: solo dos etiquetas (css + js) y el aviso del «+». Pruebas: `organizador/test_organizador.py` (incluye mover por ID de NTFS y copiar a otro sitio) y casos nuevos en `test_desklens.py`; probado en una copia en el puerto 8799 con datos temporales (G: + H: en segundos: 47 propuestas, homeshape con 11 carpetas).
Pendiente (Fase 1a): vista de administración del proyecto (árbol unido + pestañas), índice por tipo de parte, apartado en ⚙ Ajustes, MAPA.md (M1), Ctrl+E (M2), pestaña Estado (M3), respaldo diario de `historial/organizador`. Luego Fase 1b.

## 2026-11-20 · Ventana propia con pywebview (v1.166)
El usuario no quiere que DeskLens se abra con Edge; eligió ventana nativa frente a Chrome en modo app. `open_window` lanza otro proceso (`desklens.pyw --ventana URL`, `own_window`) con pywebview + WebView2: título «DeskLens» (lo sigue encontrando `win_focus_window`), icono `desklens.ico`, AppUserModelID propio, `text_select=True` (pywebview lo apaga por defecto) y localStorage en `historial/ventana_propia` (se estrena desde `WIN_DATA`). Al cerrar, Python guarda x/y/ancho/alto (en WebView2 `outerWidth` no cuenta el marco: la ventana encogería; la página ya no los manda si existe `window.pywebview`) y envía `/api/adios`. Sin pywebview o si falla: `open_browser` (lo de antes). Ajuste «navegador»: nueva opción «propia», y «auto» la pone primero. Instalador: paso 3 ofrece `pip install --user pywebview`. De paso: `html_to_pdf` espera hasta 10 s al PDF (Edge salía antes de escribirlo y la prueba fallaba). Probado: ventana abierta contra un servidor de prueba (sin procesos nuevos de Edge, sí de WebView2), cierre limpio, test_desklens.py en verde.
Pendiente: usarla en el día a día (doble clic desde el Explorador con la ventana abierta, arrastrar archivos, atajos Ctrl+W/Ctrl+Tab).

## Cómo continuar (para la próxima IA)
- **Qué es DeskLens:** visor local con pestañas para leer, editar, ejecutar y buscar archivos de varios proyectos, con un chat de IA (Claude/Codex/Gemini por sus CLIs) que gasta pocos tokens. Diseño completo y decisiones en `implementacion_desklens.md`; formatos en `formatos_desklens.md`.
- **Archivos:** `desklens.pyw` (servidor Python, solo biblioteca estándar), `index.html` (toda la interfaz), `test_desklens.py` (prueba: `python test_desklens.py` → «OK: todas las pruebas pasan»), `plantillas/`. `config.json` e `historial/` (conversaciones, índice, recuperación) están fuera de git.
- **Arrancar:** doble clic en `desklens.pyw` (abre Edge en modo aplicación). Tras cambiar `desklens.pyw` hay que cerrar y reabrir DeskLens; tras cambiar solo `index.html`, basta Ctrl+R.
- **Cómo trabaja el usuario:** escribe en español. **Antes de construir algo nuevo, dibujarlo en texto y esperar su «ok».** No instalar nada sin acuerdo. Ahorrar tokens. Prefiere lo simple: rechazó un panel de IA con modos (ver 2026-11-02). Textos en español neutro: **nunca formas de «vosotros»** («cambiasteis» → «las dos ramas cambiaron»). Botones que dicen lo que hacen y debajo una frase con el resultado.
- **Cada cambio:** una versión nueva arriba en `novedades.md` (`## vX · fecha · título` + 1–3 líneas sencillas; el número sale en ⓘ de la cinta) y una entrada aquí. Ver `reglas.md`.
- **Para verificar sin tocar su DeskLens:** levantar `desklens.Handler` en el puerto 8799 con `CONFIG`, `CONV_DIR`, `RECOVERY_DIR`, `INDEX_DB` **y `HIST_DIR`** en una carpeta temporal (sin `HIST_DIR` los pasos del historial caen en su `historial/versiones`). Para git, el script crea un repositorio de ejemplo en esa carpeta (ramas `calidad`, `pruebas` sin conflictos pero con un cambio sin commit en `shape/vite.config.js` y un `notas.txt` sin seguimiento, `cesare` con conflictos de contenido y borrado/modificado, `vieja` sin nada que traer) y lo añade como único proyecto. Se prueba en el panel del navegador (Claude Browser) con `gitMerge('pruebas')` etc. y clics reales. Ojo: en Windows dos servidores pueden escuchar el mismo puerto sin error; si hay otra sesión probando, usa otro puerto.

## Estado al 2026-11-19 (para retomar)
- **Rama `publico`**, con commit hasta v1.158 (`b133b55`); hasta v1.163 en `31b981a`; v1.164 (guardados) y v1.165 (visor: líneas vacías y posición al editar) sin commit. La pestaña «✎ Cambios» se probó y se deshizo (ver 2026-11-18). Ojo: Edge sin ventana no crea PDF en este equipo ahora y `test_desklens.py` se corta ahí; salvo eso, pasa. Revisar con `git log origin/publico..publico` qué falta subir a GitHub.
- **Fusionar / Pull / Pull desde = pantalla única** (`mergeOneDialog` en index.html; servidor `git_merge_check` GET `/api/git/fusion`, `git_merge_file` GET `/api/git/fusion/archivo`, `git_merge_apply` POST `/api/git/fusion`). Lista solo problemas (conflicto, ambos, tuyo_nuevo, bloqueado) en una tabla ordenable con un desplegable por archivo (v1.126); las vistas previas van siempre en otro modal (`#dlg2`, `mergeTwoView`): pestañas por opción y dos columnas alineadas «lo que tienes ahora | así quedará» (`sideBySideRows`), barra de marcas (`mgMarks`). «Editar manualmente» se escribe en ese modal y viaja como `textos`.
- **Lo que sigue en pie de antes:** `gitMergeBanner` (fusión empezada fuera de DeskLens o con «Editar manualmente» sin texto), `mergeChooseDialog`/`mergeDiffView`/`mergeFinalDialog` para terminarla, y `gitMergeBlocked` solo para **Sincronizar** (pull+push), que aún no pasa por la pantalla única.
- **Pendiente / ideas:** medir el freno de CPU del índice con una carpeta grande (la medición se cortó); explorador: probar el teclado del árbol en Edge con el DeskLens real; el historial de un archivo no lo sigue al renombrarlo; explorador: arrastrar y soltar para mover archivos entre carpetas (aprobado «para después»; hoy arrastrar adjunta al chat, hay que distinguir el destino); Sincronizar por la pantalla única; «⇆ Comparar lado a lado» de tu versión y la que llega si el usuario lo echa en falta; archivos binarios en la vista previa (ahora se ven como texto vacío); `git_merge_check` hace un `git log` y un `merge-file` por archivo (con cientos de archivos con problemas puede tardar).

## 2026-11-20 · Visor de código: líneas vacías y posición al editar (v1.165)
Capturas del usuario con `G:\Biblia\INICIAR-API-BIBLIA.bat`: el visor tenía 19 líneas y el editor 21. El archivo estaba bien (CRLF, líneas 10 y 19 vacías de verdad). **Causa:** highlight.js (lenguaje `dos`) deja esas líneas como `<span class="hljs-comment"></span>`; `codeView` ponía `' '` solo si la línea era la cadena vacía, así que la fila no tenía texto y medía 0 px (los números van en otra columna y se desalineaban). **Arreglo:** `hlLines` añade un espacio a toda línea sin texto visible (también la usa `codeLines` al imprimir).
**Posición:** `codeView` guarda en `.code` `data-pick` la fila pulsada; `readPos()` da la primera visible y la elegida (selección o pulsada si sigue a la vista); `startEdit` la usa para `scrollTo` + `setCursor` en CodeMirror. `leaveEdit` hace lo de `saveAndRead` (vuelve al visor en la primera línea que se veía), así que también sin guardar. Probado en el 8799 con un .bat de 300 líneas: números iguales, pulsar la 250 → el editor con el cursor en la 250; ida y vuelta conserva la zona (±3 líneas por la barra fija de arriba del visor).

## 2026-11-19 · Guardados aparte: vista propia y recuperar con choques (v1.164)
Captura del usuario: el guardado se veía abajo igual que un commit. Preguntó qué pasa si al recuperar hay cambios o conflicto; se le explicaron los tres casos de git (cambios tuyos en el archivo → se niega; cambió en un commit → conflicto y el stash no se borra; nuevo que ya existe → se niega) y aprobó la propuesta, con «Hacer commit de mis cambios» / «Guardar los míos aparte».
- **Servidor:** `git_stash_files(path, id, solo_nuevos)` (diff `id^1..id` + `id^3` de los sin seguimiento) y GET `/api/git/guardado?id=`. `recuperar_stash`/`aplicar_stash`: si chocan (`diff --diff-filter=U`) devuelven el estado con `choque_guardado: {id, archivos}`; si git se niega, borra los nuevos que ya alcanzó a crear (**git restaura los sin seguimiento antes de negarse**: lo encontraron las pruebas) y explica en español. Acción `deshacer_recuperar` (reset de esos archivos, checkout HEAD o quitar los que creó). Pruebas en test_desklens.py.
- **Ventana:** `gitStashShow` (reusa `gitCommitDetail` para la tabla y cambia `.gdh` por la cabecera ámbar `.gdst`; desmarca el historial y marca `.son` en el panel), `gitStashRecover(s, pop)` (mira `/api/git/guardado` contra tus cambios → `gitStashClear`; el id se vuelve a buscar por hash porque apartar corre `stash@{n}`), `gfRecover` + `gitRecoverBanner` en #glist mientras haya conflictos, `gitRecoverUndo`, `gitRecoverDone` (ofrece borrar el guardado si era pop). `mergeChooseDialog` con `gfRecover`: título «recuperar «x»», «Dejar lo guardado», pie «✓ Listo» / «↶ Deshacer la recuperación»; `mergeFrom` = «lo guardado».
- **Después (captura del usuario):** un guardado con solo archivos nuevos salía sin archivos: `git_files` miraba el diff del commit del stash, y los sin seguimiento van en su tercer padre. Ahora, si el commit tiene 3 padres, añade los de `^3` como «A» con `hash` = ese padre, y «Ver» usa `f.hash || c.hash`. `gitCommitDetail` recibe `guardado: true` (la clase `.gdst` va antes de pintar: «Este guardado no tiene archivos»). Frase más corta.
- Probado en el 8799: vista del guardado, recuperar con choque → «Dejar lo guardado» → Listo → borrar guardado (a.txt con lo guardado), y recuperar con cambios propios en el mismo archivo → «Guardar los míos aparte» (quedan como «mis cambios · …») y se recupera.

## 2026-11-19 · Guardar versión: «¿Qué marca?» (v1.163)
El usuario preguntó de dónde salían los tres tipos: son de Versionado Semántico (semver.org, PATCH/MINOR/MAJOR); los textos en español son míos. Propuso marcar «versión funcional» o «fin de módulo»: es otra dimensión (el hito, no cuánto cambió) y se añadió aparte, sin quitar los números.
- **Servidor:** `git_overview` da `nota` de cada etiqueta (`%(contents:subject)`, quinto campo). Prueba en test_desklens.py.
- **Ventana:** `HITOS` (func ✅, mod 🧩 con campo «¿Qué módulo?», cli 📦, prod 🚀, resp 💾, otro ✎ con «¿Cuál?»); `msg()` = «icono hito[: módulo] · nota», que va al tag y al comando de «Avanzado». «Número» = los tres tipos (🔺 para cambio grande, porque 🚀 es «producción»); sin versión anterior, una sola opción «⭐ Primera versión → v1.0.0» (antes salían tres iguales). `.tagbox` con `min-height:250px` para que no salte el botón al cambiar de pestaña. El botón de la barra y la ventana se llaman «🏷 Guardar versión».
- **Panel:** el icono de la fila es el del hito (regex al principio de `nota`) y el `title` lleva la nota.
- **Después (capturas del usuario):** un commit con mensaje largo ensanchaba la ventana (el `<select>` toma el ancho de su opción más larga): `.tagbox select{width:100%;min-width:0}`, columnas `minmax(0,1fr)`, `overflow-wrap:anywhere` en el comando y `.swbody>*{min-width:0}`. Y «Traer», «Subir» y «Fusionar» se mudan (los mismos elementos, con su id) a `.gfmv` debajo de `.gcommit` al abrir la pantalla completa; `gitFullClose` quita `.gfmv` de #gitv. Los estilos `.gfa` dejan de depender de `.gfbar`.
- Probado en el 8799: primera versión con «Fin de un módulo: facturacion» → «🧩 v1.0.0» en el panel; la segunda ofrece v1.0.1 / v1.1.0 / v2.0.0; misma altura en las pestañas.

## 2026-11-19 · Git: ventana «Nueva versión» con pestañas (v1.162)
El usuario pidió mejorar «Versión» para muchos proyectos, para gente sin experiencia y profesionales; aprobó la ventana con pestañas, selects y cajas (le pareció cargada la versión con todo a la vista). `gitTagDialog` (en `#dlg` `sets swd tagd`): pide `/api/git/grafo?todas=0`; la última versión es la primera etiqueta (`refs` «tag: …») al bajar por el historial de la rama, y «Qué incluye» son los commits anteriores a ella. `next(k)` propone X.Y.Z según el formato de la última (`^(\D*)(\d+)(.\d+)?(.\d+)?$`; si no encaja, no propone y queda «Personalizado»). Pestañas `ver` / `inc` / `adv` dentro de `.tagbox`; el estado (tipo, nombre, nota, commit, subir) se conserva al cambiar de pestaña; `foot()` pone el botón y el aviso de nombre. Crea con la acción `etiqueta` (`modo` = hash elegido) y sube con `push_etiqueta`. No hizo falta tocar el servidor. Probado en el 8799: primera versión v1.0.0, dos commits nuevos → propone v1.0.1/v1.1.0/v2.0.0, «Usar como nota», Avanzado, nombre repetido apagado, crear v1.1.0. Después, a pedido del usuario, el botón y la ventana se llaman «🏷 Guardar versión» (botón interior «🏷 Guardar vX»). Siguiente, según el usuario: «las opciones de traer» (usar las versiones: comparar, volver, notas…).

## 2026-11-19 · Git: apartar solo los archivos elegidos (v1.161)
Pregunta del usuario: «¿por qué no me permites elegir qué archivos guardo aparte?». La acción `apartar` acepta `archivos` → `git stash push [-u] -m nombre -- rutas` (sin archivos, todo). `gitStashDialog(solo)` en `#dlg` (`sets swd`): tabla `.swtab.swsel` con casilla por fila (clic en la fila = casilla), «Todos» con estado intermedio, nombre ya puesto, línea que dice qué pasará y botón «Apartar N archivos» (apagado sin ninguno); si están todos marcados manda la lista vacía. Clic derecho en una fila de #gitv: menú con Abrir, Comparar versiones y «📦 Apartar este archivo…». `.gfsync.off` gris para «Sin servidor». Prueba en test_desklens.py (solo.md apartado, h.md sigue). Probado en el 8799: apartar 1 de 2 y el clic derecho. Después, a pedido del usuario: el nombre es obligatorio (`draw` apaga «Apartar» y lo pide si está vacío; `oninput` en el campo).

## 2026-11-19 · Git: acciones en la barra y columna de cambios en cajas (v1.160)
Captura del usuario de la columna derecha. Primero pidió una caja de acciones; luego, «todas las acciones arriba en la barra donde ya están», en español con el término de git entre [ ].
- **Servidor:** acciones `apartar` (stash con nombre; `modo: nuevos` = `-u`; error si no había nada) y `etiqueta` (tag anotado, `git_tag_name` con `check-ref-format refs/tags/`, sin espacios, error si ya existe; `modo` = hash opcional) y la larga `push_etiqueta` (`git push <remoto> refs/tags/<n>`). Pruebas en test_desklens.py.
- **Barra (`gitFullOpen`):** `#gfSync` + `#gfPull/#gfPush/#gfFetch/#gfMerge` + separador + `#gfStash/#gfTag/#gfBranch`, cada uno `<span>` + `<small>[git]</small>`; `gitBarDraw` (desde `gitFullDraw`) pone textos («Subir 2» `.up`, «Traer 3» `.down»), apagados y `title` con la razón. `gitStashDialog` (ask con nombre), `gitTagDialog` (en `#dlg` `sets swd`: nombre propuesto = siguiente número de la última etiqueta, nota, «subir»; crea con `gitDo` y sube con `gitLong('push_etiqueta')`), `gitNewBranch`. `.gfbar` con `flex-wrap` (si no, en 1024 px empujaba la columna derecha fuera) y sin los [ ] por debajo de 1400 px.
- **Columna (#gitv):** el commit en `.gcommit` con banda `.gcbh`; `.gsec` con borde y banda como las cajas de la izquierda; títulos con icono; «− Todos» / «＋ Todos» siempre (4.º elemento de `acts`); botón de commit que dice qué hará. En pantalla completa se ocultan `.gsyncrow` y `#gChecked` (están en la barra); en el panel pequeño siguen.
- **Probado** en el 8799 a 1024 y 1550 px: Versión v1.0 creada y subida al remoto de prueba, Apartar con nombre (luego se apaga solo), oscuro, panel pequeño.

## 2026-11-19 · Git: ventana «Cambiar de rama» con cambios sin commit (v1.159)
Captura del usuario: la pregunta de v1.158 era un bloque de texto con tres botones. Aprobó: archivos en tabla y opciones en una fila con poco texto; nombre para el guardado; «Llevarlos a «rama»»; y «Commit primero» con el mensaje en la misma ventana (nunca un commit automático: el mensaje es obligatorio).
- **Servidor:** `git_switch(repo, name, modo, nombre)`: con modo «apartar», el stash se llama `nombre` si se escribió (si no, el «DeskLens: cambios de…» de siempre); llega en `mensaje` de la acción `cambiar_rama`. `git_overview` vuelve a dar `mas`/`menos` por archivo (`git_add_lines` con `diff --numstat` y `--cached`; los nuevos cuentan sus líneas), que se había quitado al deshacer la pestaña «✎ Cambios». Pruebas: +/− y stash con nombre.
- **Ventana:** `gitSwitchAsk` en `#dlg` (`sets swd`, `height:fit-content`: con `auto` un dialog modal se estira a toda la altura): tabla `.cbt` en `.swtab` (cabecera fija), radios `.swops`, `.swfld` con el campo según la opción (Nombre / Mensaje; el botón se apaga sin mensaje) y la línea de ayuda. «Commit primero» = `gitDo('commit', {todo: true})` y, si sale bien, `gitSwitch`. `gitSwitch(rama, modo, nombre)`.
- **Ojo (encontrado al probar):** un `<input>` sin fondo propio sale blanco con letra clara en oscuro; `.swin input` lleva `background:var(--bg)`.
- Probado en el 8799 con clics y teclas reales: commit primero (commit en «calidad» y cambio a «pruebas»), guardar aparte con nombre escrito («notas a medias»), oscuro.

## 2026-11-19 · Git: clic = cambiar de rama, doble clic = comparar (v1.158)
El usuario no entendía qué hacía el clic en una rama (saltaba a su punta en el historial y a veces encendía «Todas las ramas» sin decirlo). Pidió clic = cambiar y eligió para el doble clic «Comparar con la mía» (de tres opciones; las otras, ver la punta y ficha de la rama, quedan en el clic derecho o sin hacer).
- **Servidor:** `git_compare(path, otra)` (GET `/api/git/comparar?otra=`, solo lee; nombre validado y `..` negado): `solo_suya`/`solo_mia` con `_merge_commits` (ahora acepta `rng`), `n_suya`/`n_mia` (`rev-list --count`), `archivos` = `diff HEAD otra` (name-status + numstat) con `en` = suya/tuya/las2 según `diff --name-only merge-base..cada punta`, y `cambiados_suya/mia` para los avisos por commit. Prueba en test_desklens.py.
- **Ventana:** `brRow`: clic espera 250 ms (si llega el doble clic se cancela) y llama a `gitSwitchAsk` (pregunta apartar/llevar si hay cambios sin commit; 📂 → `gitBranchElsewhere`); doble clic → `gitCompareDialog` en `#dlg` (`sets mg cmpb`): resumen, `.cbcols` (clic filtra la tabla, Ctrl+clic suma, `sel`), tabla `.cbt` ordenable con filtro, «Ver» → `gitCompareFile` (en `dlg2`, `mgSbs` tu punta | la otra) o `mergeCommitView` (antes | después del commit), «⇄ Al revés» invierte las columnas, pie con Fusionar (`gitMerge(ref)`) y Cambiar. `gitOtherBranchMenu` añade «⇆ Comparar…» y «👁 Ver su último commit en el historial», y su «Cambiar» usa `gitSwitchAsk`.
- **Probado** en el 8799 con ramas separadas (2 commits cada lado, un archivo cambiado en las 2): doble clic no cambia de rama, filtro por commit, las dos vistas «Ver», clic con un cambio sin commit → pregunta → «Guardarlos aparte y cambiar» (queda 1 guardado).

## 2026-11-19 · Git: panel izquierdo en cajas (v1.157)
Captura del usuario: el panel «se amontona» (cada rama con nombre, 💻☁, «estás aquí» y estado en 220 px saltaba de línea; ayudas y recuadros vacíos grandes). Rechazó una lista simple y un solo árbol; eligió la combinación: una caja por sección con filas de explorador. En `gitFullSide`, `box(into, clave, icono, título, n, ayuda, extra)` hace `.gfbox` con banda `.gfbh` (la ayuda va en su `title` y en ⓘ; clic pliega con `desklens.git.secciones`) y cuerpo `.gfbb`. Ramas: `brRow` = `.gbd` (●/○) + `.gbn` (con «…») + `.gbst` (`sym`: `s-ok` ✓, `s-up` ↑, `s-down` ↓, `s-off` 💻/☁, `s-web` ☁ solo servidor, `s-else` 📂); las de «a/b» van en `.gfdir` plegable (`desklens.git.carpetas`; abierta si contiene la actual) con sangría `.gfin`; con filtro (más de 10) la lista va plana. `#gfBrH` se oculta (el ⋯ pasa a la banda). Guardados y versiones usan las mismas filas; vacías, `.gfnone` «Ninguno». Colores: los de las pestañas de proyecto (morado ↑, azul ↓, verde ✓). Probado en el 8799 con ramas «feature/…», «claude/…», sin enlazar, solo servidor, ↑2, un stash y una etiqueta; claro y oscuro; doble clic cambia de rama.

## 2026-11-19 · Git: guardados y versiones siempre a la vista (v1.156)
Pedido del usuario tras explicarle qué son las etiquetas (nombre fijo a un commit: producción, volver, comparar entregas). En `gitFullSide` las secciones `guardados` y `versiones` se dibujan siempre; vacías llevan `.gfempty` (recuadro punteado con para qué sirven) y su título no lleva `.gfhelp` (`head` ya no pinta un `<p>` vacío). Título «Versiones marcadas <span class=gfterm>[tags]</span>». Sin acciones nuevas: crear stash/etiquetas, renombrar/borrar ramas y la sección Servidor quedan para después, en el panel derecho según el usuario. Probado en el 8799 vacío y con una etiqueta `v1.0`.

## 2026-11-18 · Probado y deshecho: pestaña «✎ Cambios» (iba a ser v1.156)
Se construyó una pestaña «✎ Cambios» al estilo GitHub Desktop (lista con casillas y commit a la izquierda, diff a la derecha, últimos commits debajo como VS Code) y se quitó la columna derecha. Al usuario no le gustó: «difícil de entender; las distribuciones de antes eran más sencillas». Se deshizo entero (opción B) antes del commit; la v1.155 se conserva.
**Lección:** su distribución de Git (historial en el centro, detalle debajo, cambios en una columna a la derecha) es la de GitKraken y le resulta clara; no partir el historial ni mover el commit a otra pestaña. Si se retoman mejoras del panel de cambios (casillas, +/−, «corregir el último commit», botón que dice qué hará, diff en el detalle de abajo), hacerlas dentro de esa columna derecha. La copia de lo hecho quedó en el scratchpad de la sesión (`antes_de_deshacer_v1156`), que puede borrarse.

## 2026-11-18 · Git: pestañas de proyectos (v1.155)
Pedido del usuario: pasar a pestañas el selector de proyecto sin perder el resumen de cada uno. `gitProjTabs` (fila `#gfTabs` encima de `.gfbar`; `#gitfull` pasa a 3 filas): un `.gfpt` por proyecto con git (y el abierto aunque no tenga), nombre + señales (`pt-down` ↓, `pt-up` ↑, `pt-ch` cambios, `pt-ok` ✓) y la rama debajo; `title` con todo. El abierto usa `gst` en vivo; los demás `gitSum` (`/api/git/resumen`, como mucho cada 15 s). Se rehace solo si cambia el HTML (`dataset.h`); la rueda mueve de lado; la abierta se centra solo al cambiar de proyecto (`dataset.now`), así el refresco de 5 s no deshace lo desplazado. ▾ `.gfptm` = `gitRepoMenu` (todos, también sin git). En pantalla completa se ocultan «Estás en» y `#gfRepo`; `#gfTitle` queda en «⎇ rama ↔ remota». Probado en el 8799 con 10 proyectos de prueba (cambios, por subir, por traer y uno sin git), claro y oscuro. Después, a pedido del usuario (no se notaba cuál estaba abierta), `.gfpt.on` con fondo al 16 % del acento, raya de 3 px arriba, `inset` de 2 px abajo y el nombre en acento.
También se anotó en «Pendientes» el inventario de lo propio de DeskLens en Git y el plan basado en Sourcetree; el usuario pidió después trabajar solo en lo que él diga (los pendientes, solo como sugerencia).

## 2026-11-18 · Menos «navegador»: perfil propio, gestos y icono (v1.154)
El usuario notaba DeskLens más lento y menos natural que Obsidian (Electron, con su propio Chromium), y el icono pixelado. Con la caché llena, la página carga en 0,08 s y el estado de git en 0,15–0,18 s. Lo que pesaba era el Edge de siempre: su perfil con extensiones, sincronización, traductor y barra lateral, y sus gestos.
- **Perfil propio** (`WIN_PROFILE` = historial/ventana, `APP_FLAGS`): se usa solo cuando ya existe o ya hay copia de localStorage en `WIN_DATA` (historial/ventana_datos.json). La ventana la manda con POST `/api/ventana/datos` (solo claves `desklens.*`, nunca una vacía) a los 3 s, cada 2 min y al cerrar. El script del `<head>` la recupera de forma síncrona si el perfil no tiene nada. `lsOk` impide que una ventana sin datos (recuperación fallida) pise la copia buena; el fallo apareció al probar.
- **Gestos:** `BROWSER_KEYS` y un `wheel` con Ctrl, al final y en burbuja, de modo que lo que DeskLens ya usa llega antes con `preventDefault`. Ctrl+R se deja a propósito.
- **Icono:** `icono/` contiene el SVG grande y uno simplificado para ≤32 px, rasterizados con Edge sin ventana (`--default-background-color=00000000`), más `desklens.ico` con PNG de 16 a 256. Se sirve en GET `/icono/*`. `instalar.ps1` pone `IconLocation` y `empaquetar.ps1` incluye `icono/`.
- **Pendiente:** las librerías en el disco (`vendor/`) y la carga perezosa de las de Word y PDF, que esperan el permiso del usuario para descargarlas.

## 2026-11-18 · Git: panel «Dónde estoy» (v1.153)
Primer panel de la mejora de Git basada en Sourcetree, «sin copiarlo». El orden acordado para los paneles es 2 Dónde estoy → 3 Historial → 4 Detalle → 5 Mis cambios → 1 Barra. Sourcetree repite las ramas en «Ramas» y «Remotos» y usa palabras de git sin explicarlas; aquí se usa una lista con 💻/☁ y títulos en español con una línea de ayuda.
- **Servidor (`git_overview`):** `stashes` añade `hash` y la `fecha` pasa a epoch (`%ct`; antes era `%cr`, en inglés). Nuevos `etiquetas` (`for-each-ref refs/tags`; `%(*objectname)` para las anotadas) y `puntas` ({rama corta: hash} de refs/heads y refs/remotes). `git_action` admite `aplicar_stash` (apply) y `borrar_stash` (drop), además de `recuperar_stash` (pop).
- **Ventana (`gitFullSide`):** las secciones se pliegan con `desklens.git.secciones` y llevan la ayuda en `.gfhelp`. Un clic lleva a `gitShowCommit`, que enciende «Todas las ramas» si la punta no se ve; el doble clic llama a `gitSwitch` o `gitBranchElsewhere`. Con más de 10 ramas sale el filtro `gitBrQ`. El guardado se ve con `gitCommitDetail` y `gfSel = hash`. Sin ningún remoto no se muestra el estado («solo en tu PC» en todas no decía nada).
- **Cambio de costumbre:** cambiar de rama era un clic y ahora es doble clic.

## 2026-11-18 · ⎇ directo a pantalla completa (v1.152)
Al entrar en Git con `desklens.git.full` se veía ~1 s el panel pequeño: `sideView('g')` esperaba a `gitLoad()` (el estado del servidor) antes de `gitFullOpen()`. Ahora `gitEnter()` abre la pantalla completa en el acto con el `gst` que ya se tenía (si es del mismo proyecto) y la refresca al llegar el estado. La primera vez pone «Cargando Git…» en `#gitfull` (body.gitfull) y abre al llegar. Al arrancar DeskLens con la vista Git se hace lo mismo. Comprobado con un MutationObserver: nunca queda `vgit` sin `gitfull`.
Siguiente, pedido por el usuario: mejorar Git tomando ideas de la distribución de Sourcetree.

## 2026-11-18 · Fusionar «Por commit» (v1.151)
Pedido: ver qué archivos llegan en cada commit, agrupando la lista de «Se fusionan sin problemas».
- **Servidor:** `_merge_commits(repo, target)` sustituye la `lista` de `git_merge_check`. Hace dos `git log -n 50 HEAD..target --no-renames` (uno con `--name-status`, otro con `--numstat`) y da a cada commit `hash`, `padre`, `union` y `archivos` (rel, estado, mas, menos). Las uniones de ramas no traen archivos. Ojo: `git_run` hace `strip()` y `\x1e`/`\x1f` cuentan como espacio en Python, así que el primer separador desaparece y los bloques vacíos se saltan.
- **Ventana:** interruptor «Ver: Por commit | Por archivo» (`desklens.fusion.vista`). `mergeByCommit` pinta cada commit como `details.mgc` con encabezado verde, y los archivos que chocan llevan ⚠ y `data-goto`, que lleva a la fila de la tabla (`.mgflash`). `mergeCommitView` (en `dlg2`, sin cerrar la pantalla) muestra el padre ↔ el commit con `mgSbs` y `/api/git/version`.

## 2026-11-18 · Falsos «Cambió en el disco» / «Conflicto» al guardar (v1.150)
El usuario los veía en `descargar_archivos.py` cada vez que guardaba. Ningún otro programa había escrito el archivo: en su historial, el «cambio de fuera» coincidía al segundo con su último paso de edición. Eran dos carreras con su propio guardado:
- **Revisión cada 3 s durante el guardado:** `diskPoll` leía la fecha nueva antes de que llegara la respuesta. `save_text` esperaba a `idx_update`, con el texto aún «sucio» (`orig` viejo), y salía el aviso.
- **Dos guardados a la vez** (Ctrl+S dos veces, Ctrl+S y ▶): ambos salían con la misma fecha y el segundo daba 409 con la hora del primero.

**Arreglo:**
- `save` pone en fila los guardados de cada ruta en el mapa `saving` y delega en `saveNow`; «Sobrescribir» llama a `saveNow` para no esperarse a sí mismo.
- `diskPoll` no mira mientras hay un guardado en curso. Con otra fecha y el texto «sucio», compara el disco con `ed.orig`: si coinciden, adopta la fecha y no avisa.
- `save_text` responde tras escribir y lanza `idx_update` en un hilo aparte.
- Probado: dos guardados a la vez sin aviso; cambiar solo la fecha no avisa; un cambio real sí avisa.

## 2026-11-18 · Ctrl+F abierto: escribir ya no salta a la coincidencia (v1.149)
Con la barra abierta, cada cambio del editor (`cmFind`, `changes` con espera de 250 ms) repetía `findRun(false)`, que acababa en `findP.show(findI)` → `cm.setSelection` sobre la coincidencia. El cursor saltaba allí y la siguiente letra la sobrescribía.
- `findRun(near, quieto)`: con `quieto` solo recuenta y repinta, y deja «N de M» en la siguiente desde el cursor (`near()`) sin mover nada. El `changes` del editor lo llama así. Reemplazar sigue saltando a la siguiente, como antes.
- Probado con tecleo real en el panel del navegador: el texto queda donde está el cursor.

## 2026-11-17 · Buscador → documento con todas las palabras (v1.148)
Al abrir un resultado de «mujer divorciada» solo se marcaba «mujer»: `openHit` tomaba la primera `[[marca]]` del fragmento y saltaba a su primera aparición.
- `openHit` junta todas las marcas distintas en `q` y añade `v: true` (varias palabras), que hace que `findRe` las busque una a una con `|`; si escribes a mano en la barra, `v` vuelve a false. También guarda `ctx` (el fragmento), y `findRun` lo usa una sola vez con `findP.pick`.
- `ctxPick(text, starts, ctx)` busca unas 8 palabras alrededor de la primera marca, separadas por `[^\p{L}\p{N}]+`, sin tildes y con `findIn`, así que sirve con el texto pintado y con el Markdown crudo (`**mujer**`). Lo usan `domFind` (cada Range lleva `_s` y `hits.text`) y `cmFind`. El PDF sigue con la página del fragmento.
- `findTicks` pinta la tira fija `#fticks` al borde derecho de la lectura, con la actual en naranja y un clic para saltar. El editor ya tenía `cm-fbar`. ponytail: no se recoloca al cambiar el tamaño de la ventana hasta la siguiente búsqueda.

## 2026-11-17 · Selección múltiple en el árbol (v1.147)
Pedido: Shift+clic para elegir varios y eliminar, copiar o quitar de Sueltos.
- **Ventana:** `tsel` (Set) + `tanchor` y `treeSelect(el, 'tramo'|'uno')`. Cada sección (Proyectos/Sueltos/filtro) tiene su propia selección. `treeMarks` pinta `.tsel`, y el `go` del teclado amplía con Shift.
- **Menú:** `selMenu` (clic derecho con 2+ marcados) llama a `selUnloose`, `selTrash` (uno a uno, tocan config.json), `selMoveCopy` (`pickFolder`; las pestañas movidas se reabren en la ruta nueva) y `closeUnder`. `gNew(...ps)` acepta varias pestañas. `openMenu` admite `{ danger: true }` (`.mdanger`, en rojo).
- **Servidor:** `move_copy(paths, dest, copy)` en POST `/api/mover` y `/api/copiar`. Nunca sobrescribe y lo que choca se devuelve en `saltados`. Un archivo que queda fuera de los proyectos pasa a suelto, como `create_file(libre)`. `/api/quitar` acepta `rutas`.
- **Descartado:** «Añadir a archivos sueltos» desde Proyectos no sirve, porque `sin_duplicar_sueltos` no deja un archivo de proyecto como suelto. «Mostrar en el Explorador» lo rechazó el usuario.

## 2026-11-17 · Aviso de recuperación sin bloquear (v1.146)
Al usuario le molestaba el `ask` «Recuperación» que bloqueaba la ventana al abrir DeskLens.

**Cambios:**
- `recoverAll` junta filas `{path, nombre, nota, fecha (de la copia), tam (bytes UTF-8 del texto)}` con `row()`.
- `recToast(rows)` muestra `#recToast.rtoast`: fijo arriba a la derecha (z-index 60) y sin modal.
- La tabla tiene Archivo (`fileIcon`, nombre, ruta relativa y nota), Último cambio (hoy/ayer + hora) y Peso; un clic en la fila hace `openTab` y cierra el aviso.
- Se cierra con `pointerdown` fuera (en captura), con ✕ o a los 10 s; la cuenta se para con el ratón encima.
- El `ask` de conflicto («cambió en disco después de la copia») sigue siendo modal, porque hay que decidir.

Probado en el 8799: dos «nuevo» recuperados tras recargar, cuenta atrás, pausa, clic fuera y clic en la fila.

## 2026-11-17 · Accesos por teclado en Ajustes (v1.145)
A pedido del usuario, una sección de solo consulta con todos los atajos.

**Datos:** `KEYS` en `index.html` (zona → [teclas, qué hace]); «+» une teclas, « / » separa alternativas y «＋» es la tecla +. `kbdHtml` dibuja cada tecla como `<kbd>`.

**Pantalla:** en `settingsDialog`, el enlace `nav a.kfirst` va separado al final y la `section.keys` es una tabla con un `tbody` por zona. El mismo `refresh` filtra los `.krow` por `data-t` (teclas sin «+», texto y zona), oculta las zonas vacías y no los muestra con «Solo cambiados». «Ningún ajuste coincide» solo sale si tampoco hay atajos.

Reunidos los 48 de los `keydown` del código y de `extraKeys`. Nueva regla en `reglas.md`: cada atajo nuevo va a `KEYS`; también se apuntó allí la de `extraKeys`. Probado en el 8799: lista completa y filtro «duplicar».

## 2026-11-17 · Cambiar el nombre de una pestaña con Ctrl+F2 (v1.144)
Pedido del usuario: renombrar una pestaña aunque no esté guardada, con Ctrl+F2.

**Funciones:**
- `renameTab(p)` cambia el `<span>` de la pestaña por un `input.tabren` (tiene `data-path`) y selecciona el nombre sin la extensión.
- Para «nuevo N», `edits.get(p).f.nombre = nombre`. `tabName` lo lee, `backupBody` lo guarda como `titulo` y `recoverAll` lo restaura. Si se ve, `render()` le pone el modo por la extensión y conserva `getHistory`/`setHistory` y el cursor.
- `saveUntitled` propone ese nombre (`oninput` pasa la extensión al selector).
- Un archivo guardado pasa por `renameOnDisk`, la parte de disco que antes estaba dentro de `renameInline` del árbol y ahora comparten los dos.
- Ctrl+F2: listener en captura. Clic derecho: «✎ Cambiar nombre…»; no aparece en las pestañas web.

**Fallo encontrado al probar:** el Enter que confirma llegaba al editor, que se enfoca al redibujar, y metía un salto de línea. Ahora hace `preventDefault` en Enter y Esc, también en F2 del árbol.

Probado en el 8799: nombre nuevo, colores de Python, texto intacto, ↶, recarga (recuperación), «Guardar» con «hola» + «.py» y renombrar calendario.md → agenda.md en el disco.

## 2026-11-17 · «+» de las pestañas con menú (v1.143)
El usuario creyó que el «+» de la barra de pestañas era «archivo nuevo», pero abría `openExplorer`. Eligió la opción B sin la palabra «Nuevo»: en `renderTabs`, un solo `iconBtn('plus')` que abre `openMenu` en el punto inferior izquierdo del botón (se despliega hacia la derecha, como Chrome) con «📄 Archivo nuevo» (`newUntitled`, Ctrl+N), «🌐 Pestaña web» (`webOpen('')`) y «📁 Añadir proyecto o archivos…» (`openExplorer`). El 🌐 suelto se quitó. Probado en el 8799: el menú se abre bajo el + y «Archivo nuevo» abre «nuevo 1».

## 2026-11-16 · Ventana del índice más clara (v1.142)
Pedido del usuario (captura): mejorar distribución, visualización y explicación, con «Cerrar» siempre abajo. Aprobó el dibujo. `fillIdx` rehecho con clase `ix` en `#dlg` (flex en columna: `header`, `.ixbody` con scroll, `footer` con el tamaño de la base y «Cerrar»). Tarjeta `.ixcard` (ok / busy / err / esperando; próxima pasada = `fin` + `indice_repaso_min`), línea con `indice_cpu` y enlace a Ajustes (pone `dataset.kind = ''` para que el sondeo no pise Ajustes), `details.ixhow`, barra apilada y leyenda (`IDX_GRP`), PDF, `.ixtipos` en dos columnas y `.ixerrs` (proyecto › carpetas con `projLabel`/`relPath`, 📁 → `/api/mostrar`, `IDX_ERR` traduce los mensajes). Como `drawIdx` lo rehace con cada sondeo, se conservan el scroll y «Cómo funciona» abierto. No hizo falta tocar el servidor. Probado en el 8799 con los números de su captura, en oscuro, claro, indexando y en ventana baja.

## 2026-11-16 · Filtro del árbol: sin esperas al cambiar el índice (v1.141)
Captura del usuario: «Buscando…» con «colosenses», y al final unos 7 s. **Causa:** `tf_names` (v1.139) rehacía la lista dentro de la petición cada vez que cambiaba `count(*)`/`max(indexed)` (~3 s con 219 000 archivos, más con el equipo ocupado). Y cambiaba a menudo: el vigilante (`watch_flush`) indexaba archivos de `.git` (FETCH_HEAD tras cada fetch de la vista Git) que `idx_targets` no recorre, y luego `idx_pass` los borraba. **Arreglo:** `watch_flush` salta rutas con `.git`; `tf_names` responde con la lista anterior y la rehace en otro hilo (`_tf_build`, una a la vez); solo la primera vez o con `wait=True` (al final de `idx_pass`) se espera. Medido con su índice real (solo lectura): con el índice recién cambiado, 0,18 s. Límite: lo recién creado fuera de DeskLens puede tardar unos segundos más en salir en el filtro.

## 2026-11-16 · Ctrl+Shift+F desde el buscador Ctrl+F (v1.140)
Captura del usuario: con el cuadro de Ctrl+F abierto, Ctrl+Shift+F no hacía nada. **Causa:** el keydown de `#find` tomaba `e.ctrlKey && k === 'f'` también con Mayús, reabría el cuadro y hacía `stopPropagation`, así que no llegaba al atajo global de la vista Buscar. **Arreglo:** `!e.shiftKey` en esa condición; el atajo global lleva a `#sideQ` el texto de `#fq` (si el foco está ahí o el cuadro está abierto) o `selectedText()` de una línea, y lanza `sideSearch`. Probado en el 8799 con teclas reales en lectura y en el editor (el archivo no cambia).

## 2026-11-16 · Filtro del árbol desde el índice, ✕ y nombre del proyecto (v1.139)
Pedido del usuario (captura): el filtro tardaba en responder. `tree_filter` recorría el disco en cada búsqueda (en homeshape, 4 s y cortado con «hay más»). Ahora `tf_names` arma desde `files` del índice, por raíz, la lista de archivos y de sus carpetas (sacadas de las rutas, sin lo que hay bajo HIDDEN/HEAVY) con el nombre plano; queda en memoria y se rehace solo si cambian `count(*)`/`max(indexed)` (con su índice real: 2,8 s la primera vez, que `idx_pass` hace al terminar; después 0,04 s). Búsquedas medidas en su índice: 0,08–0,4 s. Un resultado se comprueba con `os.path.exists` (lo borrado fuera tarda en salir del índice). Una raíz que no está en el índice (aún sin indexar o subcarpeta) sigue con el recorrido de antes. Límite: con el índice no salen las carpetas vacías. Además: ✕ `#tfx` en `#tfbox` (vacía y vuelve el árbol), espera de 250 → 150 ms, y `drawResults` usa `projLabel(raiz)` (antes el nombre de la carpeta; el filtro del árbol ya usaba el nombre en DeskLens). Probado en el 8799 con un proyecto renombrado «Mi Proyecto» y en test_desklens.py.

## 2026-11-15 · Guardar un «nuevo» más cómodo (v1.138)
`saveUntitled` rehecho: nombre + `<select>` de extensión (`SAVE_EXT`, las de `TEXT_EXT` del servidor; .txt por defecto), carpeta con buscador propio (`#uFind` + `#uList`) y «Examinar…» (`pickFolder`, en `#dlg2` con clase `pick`, usa `/api/explorar` y solo enseña carpetas). `create_file` acepta `libre=True`: crea en cualquier carpeta existente y el archivo queda como suelto; sin `libre` sigue negándose fuera de DeskLens. El cliente manda `libre` cuando la carpeta no está dentro de un proyecto.

## 2026-11-15 · Commits que llegan, numerados (v1.137)
El usuario pidió numerar también la lista de commits de Fusionar/Pull, como las de archivos (v1.128). Columna `.mgn` de 28px en una rejilla; 1 = el más reciente (orden de `git log`). La línea «… y N más» dice el rango que falta.

## 2026-11-15 · Vuelven los atajos de VS Code al editor (v1.136)
El usuario notó que ya no se podía mover ni duplicar líneas, ni poner varios cursores (hecho el 2026-11-03, v1.23).

**Causa:** el commit `dd438e1` (2026-11-05, plegar bloques) le dio a `editorView` su propio `extraKeys` (Ctrl+Mayús+[ / ]). En CodeMirror eso reemplaza entero `CodeMirror.defaults.extraKeys`, y con él se perdieron mover, duplicar, cursores, Ctrl+D, Ctrl+Shift+L, Ctrl+Shift+K, Esc (`desklensEsc`) y Alt+Z. Ctrl+F y Ctrl+H seguían funcionando por el atajo general de la ventana. El editor de Reglas no se vio afectado.

**Arreglo:** `extraKeys: { ...CodeMirror.defaults.extraKeys, … }`, el único `extraKeys` propio del código.

Probado en el 8799 con pulsaciones: Alt+↓, Shift+Alt+↓, Ctrl+Shift+K, Ctrl+Alt+↓ (2 cursores), Esc (1 cursor) y Ctrl+D (2 selecciones).

**Regla:** nunca pasar `extraKeys` a un CodeMirror sin sumar `CodeMirror.defaults.extraKeys`.

## 2026-11-15 · Git: la lista de proyectos se salía por la izquierda (v1.135)
Captura del usuario: solo la primera vez, la lista de proyectos de Git salía cortada.

**Causa:** `gitRepoMenu` abre el menú con `gitSum` aún sin datos (filas estrechas, «…»), y `openMenu` lo pega por la derecha al botón (`style.right`). Cuando llega `/api/git/resumen`, las filas se ensanchan hacia la izquierda y se salen de la ventana. La segunda vez `gitSum` ya está y se coloca bien.

**Arreglo:** la colocación de `openMenu` pasa a `m.place()` (borra left/right y vuelve a medir), y `gitRepoMenu` la llama tras poner las filas al día.

Probado en el 8799 con `gfL.izq` = 290: el menú se abrió en 66–321 px; al llegar el estado midió 355 px y quedó en 56–411 px (antes habría empezado en −34 px).

## 2026-11-15 · Cerrar grupo con confirmación (v1.134)
A pedido del usuario, «✕ Cerrar el grupo» (`gMenu`) hace `ask` con «¿Seguro de cerrar el grupo «X»?» y la lista de pestañas (• nombre). Solo cierra si se pulsa «Cerrar N pestañas»: Esc o Cancelar no cierran nada.

## 2026-11-15 · Grupos de pestañas como Chrome (v1.133)
El usuario eligió la opción A: grupos automáticos por proyecto y, además, grupos hechos a mano, plegables.

**Modelo:** cada lado guarda `grp` (id → `{nombre, color, plegado}`) y `tg` (ruta → id hecho a mano; `''` significa sacada a propósito) en `desklens.tabs`/`desklens.split`, junto a `tabs`. Los copian `syncPane`, `activatePane`, `renderTabsOf`, `setSplit` (al juntar se mezclan) y el arranque con `savedSplit`.

**Funciones:**
- `groupOf(p)`: primero `tg`; si no hay entrada y está activo `pestanas_por_proyecto` (ajuste nuevo, True), devuelve `'p:' + ruta del proyecto`.
- `gInfo`: lo de proyecto toma nombre `projLabel` y un color fijo por hash de la ruta en `GCOL`.
- `groupOrder()`: en `renderTabs`, junta cada grupo donde está su primera pestaña.
- `groupChip`: clic llama a `gFold` (si la visible está dentro, pasa a otra de fuera); el clic derecho abre `gMenu`; se puede arrastrar el grupo entero o soltar una pestaña encima.
- `gTabItems` en el menú de la pestaña.
- Al soltar una pestaña junto a otra, toma el grupo de esa otra.
- `openTab` despliega el grupo de la pestaña; Ctrl+Tab salta los plegados; `gMove` mueve con `moveTab` y conserva nombre y color.

Probado en el 8799 con la lista real de proyectos: agrupado, plegar (también con la visible dentro), desplegar al abrir desde el árbol, grupo a mano con color, recarga, mover al otro lado y juntar, claro y oscuro.

## 2026-11-14 · Explorador más ágil (v1.132)
El usuario notaba lento el explorador (teclado, clic para plegar y desplegar). Lo medí en el 8799 con una copia de su `config.json`. En el servidor, `/api/dir` tarda 1–4 ms con la caché de git, y la primera vez en homeshape unos 2 s por `git status`. En la ventana, con 699 filas, plegar tarda unos 12 ms, desplegar unos 27 ms y `markActive` 1 ms.

Causas encontradas:
1. `dirTamTitle` se lanzaba en cada `mouseenter`, y `folder_size` de homeshape (211 mil archivos) tarda 8 s. Recorrer el árbol con el ratón llenaba las 6 conexiones del navegador y los clics esperaban detrás.
2. `expand` esperaba al servidor antes de dibujar.
3. `::before`, de 400 px y con `isolation`, estaba en todas las filas, y la raya usaba un fondo `fixed`.

Arreglos:
1. El tamaño se pide tras 700 ms quieto (`dirTamTimer`), de uno en uno (`dirTamBusy`), con `?seg=1.5`: `folder_size(path, seconds)` devuelve `parcial` y el título dice «más de».
2. `dirCache` (ruta → lista en bruto): `expand` dibuja al instante desde la caché y pone al día en segundo plano, redibujando solo si cambió `dirSig`. `treePoll` llena la caché. Se vacía tras renombrar, eliminar o crear.
3. `::before` solo en `:hover`, `.on` y `.kcur`; el borde izquierdo sale de `--sangria`, 17 px por nivel de `.kids`, y la raya es un `box-shadow`, sin `fixed`.

## 2026-11-14 · El árbol con aspecto de explorador (v1.131)
El usuario quería «más de explorador y no de página web», cambiando solo colores y estilo. Aprobó los puntos 1–10 de la propuesta; el 11 (estado de git pintado en el nombre con M/U, como VS Code) quedó fuera porque solo respondió «ok».

Qué cambió:
- El `aside` usa Segoe UI.
- Las filas del árbol (`:is(#projects,#loose,#tfilt) .node`) miden 22 px, sin esquinas y con el nombre en `--ink`.
- El hover y el abierto se pintan en `::before`, que sale 400 px a la izquierda (lo recorta `.sidescroll`) para ir de borde a borde.
- La raya de 2 px del abierto es un degradado con `fixed`: depende de que el panel empiece a 44 px, tras la cinta.
- `.kcur` muestra líneas arriba y abajo; `seldir` va en azul marino.
- `#sidetools` ya no es una barra propia: está dentro de `h2#hP.tsec` y se ve con `aside:hover`.
- `h2.tsec` (`#hP`, `#hL`) es fija y plegable con `body.foldP`/`foldL`, guardado en `desklens.secciones`.
- La regla de las vistas Buscar/Git oculta `#hP` y `#hL`; el filtro oculta `#hL`.

Probado en el 8799, en claro y en oscuro.

## 2026-11-14 · Carpetas en azul marino (v1.130)
A pedido del usuario («más de DeskLens y no de explorador»), `.fi.dir` usa `var(--navy)` (claro #1f4e79 / oscuro #8fb3d9) con el relleno al 16 %, en lugar de #c99a3a. Los colores de los archivos por tipo no cambian.

## 2026-11-14 · Explorador: teclado, iconos, contador, F2, Supr y filtro (v1.129)
El usuario pidió un árbol más parecido al Explorador de Windows y a VS Code. Aprobó los puntos 1–9 y 12 de la propuesta numerada, descartó el 10 (Ctrl+C/V/X) y dejó para después el 11 (arrastrar para mover; hoy arrastrar = adjuntar al chat).

**Servidor (`desklens.pyw`):**
- `dir_counts` da `[carpetas, archivos]` sin contar HIDDEN.
- `list_dir` añade `n` a las carpetas y `tam` a los archivos; `estado()` añade `n` a cada proyecto y `compactas`.
- `tree_filter` responde GET `/api/arbol/filtro?q=&raices=a|b`. Recorre el disco, sin entrar en HEAVY, con un tope de 300 resultados o 4 s (`mas`).
- `rename_path` responde POST `/api/renombrar`. Nunca renombra la carpeta de un proyecto ni pisa algo existente (salvo un cambio solo de mayúsculas) y pone al día los sueltos.
- Nuevo ajuste `carpetas_compactas`, en False por defecto.

**Interfaz (`index.html`):**
- `fileIcon` (SVG por familia, `FI_FAM`), `fmtCount` (estilo YouTube, trunca), `dirCount` (`.dcnt`; `.cnt` ya existía en otra parte) y `dirTamTitle` (`/api/carpeta/tam` al pasar el ratón, caché de 1 min).
- Teclado: `.sidescroll` con tabindex 0 y su keydown (`treeRows`, `kcur`, `treeMarks` → `.kcur` y `.kact` en azul marino), `renameInline` (cierra las pestañas de lo renombrado y las reabre con la ruta nueva).
- Filtro: `#tfbox`/`#tfilt` + `treeFilterRun`. Se dibuja aparte; `toggle` en `#tfilt` solo pliega.
- `compactChain` + `data-chain`: `newInline` busca la carpeta por la cadena.

Probado en el 8799 con un «Curriculo» de ejemplo: flechas, «sca», F2, Supr (con Esc), filtro, compactas, barra a 210 px y títulos. Pendiente: no está probado con el teclado de Edge en la app real, y el historial de cambios de un archivo no sigue al renombrarlo.

## 2026-11-14 · Fusionar: barra verde «✓ Se fusionan sin problemas» (v1.128)
Captura del usuario: «Se unen solos» no se entendía. En `mergeOneDialog` el `summary` de `.mgsolos` es ahora una barra flex a todo lo ancho (fondo verde al 12 %, borde verde, ▸/▾ en verde; hover al 19 %; con la lista abierta, la lista queda enmarcada debajo) con «✓ Se fusionan sin problemas (N)» y «git los junta automáticamente: no hay nada que elegir»; el resumen de arriba dice «N se fusionan sin problemas». Probado en el 8799 (rama `cesare`) con clic real en el extremo derecho de la barra, claro y oscuro. Después, a pedido del usuario, `.mgtabs button.on` sin fondo verde (`var(--paper)`): solo borde y título en verde. También columna «#» en `mergeTable` (n.º en el orden que se ve, también al ordenar; los `nth-child` del CSS se corrieron uno) y en la lista de `.mgsolos` (`.mgfile` con una columna más). Luego: `mergeSoloView` deja la columna única (`mgCol`) y usa `mgSbs` (pieza nueva, también en `mergeTwoView`): base (tu último commit; estos archivos no tienen cambios sin commit) | resultado, con frase según A/D o `resultado == llega` (solo cambió la otra rama) o no (git junta las dos). `mgMarks`: barra a 30 px, raya `mod` (rojo|verde) para filas con las dos mitades, recuadro `.vp` del trozo visible (se mueve con el scroll) y clic/arrastre con pointer capture. Probado en el 8799 con un archivo de 300 líneas cambiado en las dos ramas (rama `larga` hecha a mano en el repositorio de prueba).

## 2026-11-14 · Fusionar: pestaña elegida en verde y «✓ Guardar y volver» (v1.127)
Captura del usuario: no se notaba qué pestaña estaba elegida. `.mgtabs button.on` en verde (#2f9e44: fondo al 16 %, borde y raya de 4 px; título en negrita y en una línea con «…»). En `mergeTwoView`, `draw` cambia `[data-back]` a «✓ Guardar y volver» con `.mgsave` (verde, más alto) si hay opción elegida y no se está editando; el «✓ Guardar y volver a la lista» del editor también usa `.mgsave`. Probado en el 8799 en claro y oscuro con clics reales.

## 2026-11-14 · Fusionar: tabla ordenable en vez de tarjetas (v1.126)
Pedido del usuario: la pantalla única estaba «muy cargada». En `mergeOneDialog` el aviso grande pasa a una línea (`.mgsum`), los commits van en `<details>` y cada archivo es una fila de `.mgtab` (estado, archivo, ubicación, qué pasa, `<select>` con `mergeOptions`, «Ver detalles» → `mergeTwoView`). Clic en un `th[data-sort]` ordena (`sk`/`sdir`, sobreviven a `redraw`); la ubicación usa `direction:rtl` para que una ruta larga muestre el final. «Falta decidir» va en `small.mgleft` (rojo, negrita) y «Fusionar» sigue deshabilitado hasta decidir todo. Las radios (`.mgradios`) ya no se usan aquí. Probado en un servidor de prueba (8824): orden, desplegables, aviso rojo, «Ver detalles» y vuelta; captura no disponible (ventana detrás).

## 2026-11-14 · Historial de cambios hechos fuera de DeskLens (v1.125)
Pedido del usuario: casi todo se edita fuera (otros programas, IA). `hist_external` añade un paso tipo «fuera» (archivo entero gzip, mtime) si no hay uno con el mtime del disco; si el archivo no tenía historial, antes un «📂 Antes» con el texto que tenía el índice (no hace falta copia inicial de 200 000 archivos); si solo cambió la fecha, actualiza el mtime del paso actual. Lo llama `idx_file(…, hist=True)` desde `idx_pass` y desde el vigilante; los guardados de DeskLens no (`idx_update` por defecto sin hist). Vigilante (solo Windows): `watch_sync` (en cada vuelta del indexador) lanza un hilo `watch_dir` por proyecto (recursivo) y por carpeta de sueltos (solo esos archivos) con ReadDirectoryChangesW vía ctypes; `watch_flush` reindexa lo que lleva `historial_fuera_seg` sin avisos; se ignora `historial/` (si no, el índice se avisaría a sí mismo). Disco: `_hist_thin` (todos en 1 h, uno por hora en 24 h, uno por día) y `hist_cleanup` pasa del tope borrando pasos sueltos de texto del más viejo al más nuevo (nunca el actual) antes que carpetas enteras; `_hist_drop` recuelga los hijos del padre. Se saltan `HIST_SKIP` (.git, node_modules, vendor, …) y > `historial_fuera_mb`. De paso, `idx_file` ya no hace `delete from docs` (recorre toda la tabla FTS5) en la primera indexación. Probado en test_desklens.py y en vivo: 5 escrituras seguidas → un paso con la última; suelto anotado; vigilante en reposo 0 s de CPU.
Ojo: otra sesión hizo `git stash` a mitad de este trabajo y se llevó también estos cambios; luego lo sacó. Pendiente: medir el freno de CPU del índice con una carpeta grande (la medición se cortó).

## 2026-11-14 · Git: menú de proyectos al instante y ramas en orden fijo (v1.124)
El menú «Proyecto» esperaba a `/api/git/resumen`, que hacía un `git_overview` completo (~13 procesos) por proyecto. Ahora `git_summary` hace un solo `git status` (se sacó `git_status_parse`, que también usa `git_overview`; mismo resultado, 0,6 s → 0,1 s con 8 proyectos) y `gitRepoMenu` abre con el último resumen (`gitSum`) y repinta las filas sin reordenarlas al llegar el nuevo. Elegir proyecto marca ⏳ y pone `#gfBr.gfwait` (sin clics) hasta redibujar; `gitPending` también. Ramas en orden alfabético, la actual ya no va primero. Sin probar en el navegador: la otra sesión tenía `test_desklens.py` a medias (falla en el historial «fuera»).

## 2026-11-14 · Índice con freno de CPU y sin vaciarse por un config.json perdido (v1.123)
En otra PC, al mover `config.json` e `historial` a una copia nueva, el DeskLens viejo seguía abierto en el 8765 (la copia nueva solo se asomaba a su ventana), se quedó sin config, guardó uno vacío y el indexador borró todo el índice (`idx_pass` quitaba lo que no estuviera en la lista). Ahora: sin proyectos ni sueltos no borra nada, ni lo de un proyecto de la lista cuya carpeta no se alcanza; `load_config` lee con utf-8-sig y si el JSON está roto copia `config.roto.json` antes de que alguien guarde encima. CPU (204 300 archivos en producción): ajuste `indice_cpu` (20 %), `idx_rest` duerme en proporción al trabajo (también al recorrer carpetas) e `idx_background` pone el hilo en THREAD_MODE_BACKGROUND_BEGIN (Windows); `pdfWorker` usa el mismo %. Probado en test_desklens.py.

## 2026-11-13 · Sombreado de coincidencias, cambios en «Editar manualmente» y barra más ancha (v1.122)
Pedido del usuario. `.mgbar` a 22 px y rayas de 7 px (`mgMarks` solo toca `.mgscroll>.mgbar`). «Editar manualmente»: `mgEditMarks` (diff_match_patch por líneas contra `v.tuya`, recalcula 250 ms tras escribir) pone `mgl-add` (fondo verde) y `mgl-del` (raya roja arriba) y su propia `.mgbar` dentro de `.mgedit` (clic → esa línea). Coincidencias: addon `match-highlighter` (CDN 5.65.16) vía `CodeMirror.defaults.highlightSelectionMatches` (todos los editores, rayas en la barra de scroll); fuera de editores, `selMatches` en `selectionchange` con CSS Custom Highlight (`::highlight(dlsel)`) sobre el bloque (`code.hljs`, `.mgcode`, `.page`, `.md`, `.docx-wrapper`, `#view`, `#out`, `#convLog`), saltando los `<i>` de números; 2–200 caracteres, una línea, distingue mayúsculas, máx. 2000. Sin sombreado: HTML/SVG en iframe y PDF. Probado en el 8799 con ratón real (comparación, editar a mano escribiendo, lectura .php, editor) y .md por código.

## 2026-11-13 · Fusionar: comparación en dos columnas «lo que tienes ahora | así quedará»
El usuario esperaba ver siempre dos columnas. `sideBySideRows` (diff_match_patch por líneas) alinea fila a fila: iguales enfrentadas, bloques cambiados emparejados (rojo izquierda, verde derecha) y huecos rayados en el lado corto; una sola caja con scroll, así se mueven juntas. «Dejar mi cambio» ya no es un texto suelto: aviso «✓ Tu archivo no cambia» y los dos archivos completos (sin atenuar). Clase de fila `.mgchg` (`.chg` ya era del comparador y metía márgenes). Probado en el 8799.

## 2026-11-13 · Fusionar: elegir versión en pestañas, comparado con lo que tienes ahora
Pedido del usuario. `mergeTwoView` pasa de tres columnas a pestañas (una por opción de `mergeOptions`; la activa es la elegida) y el contenido es `lineDiffRows(lo que tienes ahora, resultado de esa opción)`: «Dejar mi cambio» → «Tu archivo no cambia». Barra de marcas (`mgMarks`: rayas por bloque, clic salta). «Unificar cambios» (antes «Dejar los dos») y «Editar manualmente» siempre (antes se ocultaba si git unía solo). `#dlg2` a 80 % y colores `--navy/--navybg/--navyhov` (claro y oscuro) para pestañas y radios. Botón de fila «👁 Ver y elegir». Probado en el 8799 (unificar, mía, la que llega, editar con ratón real).

## 2026-11-13 · Fusionar: columnas que se eligen con un clic y «Editar manualmente» en la ventana
Pedido del usuario sobre «👁 Ver las dos». `mergeTwoView`: secciones `.pick` (hover y clic = opción mía/la que llega), cambios en negrita y contexto tenue, `mgCenter` centra el primer cambio. «Editar manualmente» (antes «Mezclar a mano») abre un CodeMirror en «Así quedará» con `mezcla` (git merge-file de tu versión y la que llega sobre el ancestro común); no deja guardar con marcas <<<<<<< ======= >>>>>>>; lo escrito queda en `txt[rel]` y viaja como `textos` a `git_merge_apply`, que lo escribe (con el salto de línea del archivo) y hace git add: la fusión ya no queda abierta. Cada fila lleva `.mgchip` con lo elegido; cerrar con ediciones pregunta. Nombres: «Dejar mi cambio», «Dejar cambio que llega», «Dejar los dos cambios», también en la pantalla de fusiones empezadas fuera. Probado en test_desklens.py y en el 8799 con ratón real (clic en columna, editar, guardar, fusionar; CRLF conservado).

## 2026-11-13 · Pantalla única de fusionar (⤵ Fusionar, Pull, Pull desde)
Captura del usuario: la vista previa decía «✅ sin problemas» (solo miraba commits) y al fusionar salía otra pantalla por un cambio sin commit en vite.config.js. Ahora una sola comprobación (`git_merge_check`, GET `/api/git/fusion`): fusión a medias, fetch en pull (`_merge_target`), historia común, `_merge_tree`, cambios sin commit cruzados con lo que llega («ambos»; `_merge_file` con git merge-file predice si «juntar» es limpio, con los saltos igualados a LF), archivos nuevos tuyos con el mismo nombre («tuyo_nuevo») y bloqueados en Windows (open 'ab'). `git_merge_apply` (POST): descarta lo «llega», commit de lo tuyo que se conserva, `merge --no-commit`, en cada archivo `checkout HEAD|MERGE_HEAD` (o rm) y commit; «mano» queda abierto y se abre en el editor. Ventana: `mergeOneDialog` (lista de problemas con radios y frase; la recomendada «Juntar las dos» ya marcada), `mergeTwoView`/`mergeSoloView` en `#dlg2` encima. Se quitó la vista previa anterior (`git_merge_preview`, `/api/git/previa`). Sincronizar sigue con el aviso de antes. Textos sin «vosotros» (pedido del usuario). Probado en test_desklens.py y en el 8799 (juntar, la mía/la que llega, borrar, mano → editor → guardar → confirmar).

## 2026-11-13 · Vista previa de la fusión: la respuesta primero
Captura del usuario: con 0 conflictos no entendía por qué salía la pantalla ni qué decía (tabla pequeña, «0 con conflicto» al final). Ahora `mergePreviewDialog` abre con una tarjeta grande (✅ sin problemas / ⚠️ N para elegir / ✅ nada que traer, con un solo «Cerrar»), los commits que llegan (`lista` en `git_merge_preview`: fecha, autor, mensaje, hasta 50) y los archivos en filas grandes con frase y «👁 Ver cambios»; el botón dice «Trae esos N commits a «rama»». Probado en el 8799 con los tres casos.

## 2026-11-13 · Fusionar: vista previa, conflictos explicados y resumen antes de confirmar
En otra PC «hay muchos conflictos» y no se entendía cuáles ni cómo resolverlos (la captura tenía 0 conflictos: solo faltaba el commit, pero el aviso decía «resuelve los conflictos»). Servidor: `git_merge_preview` (`/api/git/previa`, `merge-tree --write-tree -z --name-only`, Git 2.38+; tipo de conflicto por mensaje → `CONFLICT_WHAT`, `arbol` para ver el resultado y `destino_hash`), `git_conflict` (`/api/git/conflicto`: :2 mío, :3 suyo, archivo con marcas, tipo borrado_suyo/borrado_mio/contenido), `git_choose` (acción `elegir`: mio/suyo/conservar/borrar con checkout --ours/--theirs + add o rm; deshacer = `checkout -m`), `git_merge_name` (`fusion_de` de MERGE_MSG) y `git_mark_merged` (al guardar un archivo en conflicto sin marcas: git add).
Ventana: `gitMergeBanner` en la vista Git, `mergePreviewDialog` (⤵ Fusionar pasa por aquí; Git viejo → la pregunta de antes), `mergeChooseDialog` (dos botones por archivo con su frase), `mergeDiffView` (MI VERSIÓN | la de X | 👁 ASÍ QUEDARÁ, por sitios con `conflictHunks`; ✎ Mezclar a mano abre el editor), `mergeFinalDialog` (lo preparado con qué pasa y el commit) y `mergeFileView` (archivo entero antes → después con `lineDiffRows`). Probado en test_desklens.py (previa sin tocar nada, elegir, deshacer, mezclar a mano, commit con 2 padres) y en el 8799 de punta a punta. Pendiente: vista previa para pull (habría que traer antes).

## 2026-11-13 · Historial de una línea (💾 disco y ⎇ git)
Pedido del usuario, separando ediciones en disco y commits. Servidor: `/api/hist/linea` (POST: ruta, texto del editor, línea, fuente). `line_history_disk` recorre los pasos del actual hacia atrás (la rama del editor, como mucho 300) y sigue la línea con `line_map` (difflib por líneas; en un bloque reescrito, la misma posición); una versión cada vez que su texto cambia, «antes» None donde se creó. `line_history_git` busca la línea en `HEAD:archivo` (puede haberse movido) y usa `git log -L n,n:rel` (sigue renombres). Ojo: el separador del formato es \x01 porque `git_run` hace strip() y \x1e cuenta como espacio (se perdía el primer commit).
Ventana: `lineHistBadge` (botón absoluto en el editor, línea bajo el ratón o la del cursor, contadores a 300 ms con caché por línea+texto; `cm.lhReset` tras cada paso nuevo), `lineHistDialog` (pestañas, lista, `lhDiff` con diff_match_patch), `lineHistContext` (archivo entero en esa versión, línea resaltada, ◀ ▶, ← Volver con la misma pestaña y versión) y `lineHistCommit` (archivos del commit). Probado en test_desklens.py (pasos con línea insertada encima; git con la línea movida y sin commit) y en el 8799.

## 2026-11-13 · Fila sombreada, Guardar → lectura, Ctrl+A en casi todo
Pedido del usuario, en todos los formatos de texto. Lectura de código: `codeView` marca `.hov` en el número y la línea (columnas distintas) con mouseover; el segundo `pre` ocupa el ancho. Markdown/texto/cuaderno (`.page`): bloque bajo el ratón (párrafo, li más interno, título, cita, pre, fila, celda); tablas: la fila. Edición: addon `active-line` (CDN 5.65.16, `styleActiveLine`) para la línea del cursor y CSS sobre `.CodeMirror-code>div:hover` para la del ratón; en ambos el número en acento. HTML/SVG con formato van en iframe aislado: sin sombreado (con «ver fuente» sí).
Guardar (botón y ⋮): `saveAndRead` → `save` (ahora devuelve true si guardó) + `leaveEdit` y vuelve a la primera línea que se veía; Ctrl+S sigue sin salir; «nuevo N» se queda en edición. Ctrl+A: consola → `#out`, IA → `#convLog`, resto → documento; el foco en body (clic en un pre) se resuelve con el último `pointerdown`. Probado en el 8799 con teclas y ratón reales (hover lectura/edición, Guardar con CRLF, Ctrl+S, Ctrl+A en consola).

## 2026-11-13 · Ctrl+A en lectura: solo el documento
Captura del usuario: Ctrl+A en lectura seleccionaba toda la ventana (árbol, migas…). Un `keydown` global (fuera de input/textarea/contenteditable/CodeMirror, #panel, #ia, #find, aside y modales) selecciona el contenido del `#view` del lado activo, por prioridad: `.code code.hljs` (sin la columna de números), `.docx-wrapper`, `.page` (Markdown/texto), `.md`, las páginas del PDF (solo texto ya dibujado) o una tabla; si hay un editor visible sin foco, selecciona todo su texto; sin nada (imagen, vídeo, ficha), no selecciona. Probado en el 8799 con la tecla real: .sh (sin números), .md, y el buscador sigue seleccionando su texto.

## 2026-11-13 · ↶ Descartar por archivo en el aviso de fusionar
Pedido del usuario: descartar en esa misma pantalla, por archivo y no en lote. Cada fila de `gitMergeBlocked` lleva «↶ Descartar» (confirmación en rojo; con pestaña sin guardar, `askUnsaved`) → acción `descartar` con modo `preparado` (`git_discard(preparado=True)`: `restore --staged --worktree --source=HEAD`, porque un cambio solo preparado también impide fusionar; los nuevos a la papelera). La fila se quita; sin filas, se lanza la fusión otra vez. El descartar de la lista de cambios sigue igual (solo lo no preparado). Probado en test_desklens.py y en el 8799 (dos descartes → fusión con código 0).

## 2026-11-13 · Fusionar con cambios sin commit que chocan
En otra PC, `git merge --no-edit cesare` fallaba con «Your local changes… would be overwritten by merge» (.gitignore) sin explicar nada. Ahora fusionar, pull, pull desde y sincronizar comprueban antes de lanzar (`git_before_merge` → `git_merge_blockers`: cambios sin commit ∩ `diff --name-status merge-base..destino`) y responden 409 `fusion_bloqueada` con filas (tus +/−, mtime, tamaño, estado/+−/último commit en el destino). La ventana (`gitMergeBlocked`) muestra la tabla ordenable (`desklens.git.ordenBloq`) con Ver/Abrir y dos salidas: modo `commit` (commit solo de esos archivos y fusiona) o `apartar` (stash de esos archivos, fusiona y `&& git stash pop`; si chocan, «Conflictos» y el stash se conserva). `launch` no repite el aviso si quien llama ya lo explicó (`e.handled`).
Límite: en un pull se compara con la remota tal como se trajo la última vez; si el pull trae algo nuevo que choca, git lo dice en la consola como antes. Probado en test_desklens.py y en el 8799 con un repositorio como el de la captura.

## 2026-11-12 · Detalle del commit: cabecera en dos líneas y el resto plegado
Pedido del usuario: la cabecera ocupaba mucho sobre la tabla de archivos. `gitCommitDetail`: línea 1 = «▸ Ver detalle · N líneas» (botón de acento relleno; desplegado, contorno) + título en una línea con «…» + hash/⋯; línea 2 = autor · fecha · ⎇ rama (la primera local) · archivos +/− · por subir/traer. Plegado (`.gdmore`): cuerpo del mensaje, email, aplicado por, padres y todas las ramas/etiquetas; estado en `desklens.git.detalle` (plegado por defecto). «Filtrar archivos» baja encima de la tabla; Ver/Abrir en la primera columna. Probado en el 8799 en ancho y estrecho.

## 2026-11-12 · «✅ En orden» va con el mismo ajuste
Pedido del usuario: «En orden» es parte de la misma lógica. `/api/estado` trae `avisar_memoria` y la ventana solo pone «✅ En orden» si está activado; la fila de avisos vacía no ocupa sitio (`.badges:empty`). Probado en el 8799: apagado sin nada, encendido «✅ En orden», apagado otra vez sin nada.

## 2026-11-12 · «Sin reglas» y «Sin bitácora» por ajuste, apagado por defecto
Pedido del usuario: los avisos llenaban el árbol en proyectos que no se trabajan con IA. ⚙ Ajustes › Bitácora › «Avisar «Sin reglas» y «Sin bitácora»» (`avisar_memoria_ia`, no por defecto), con la explicación de para qué sirven los dos archivos. `status` solo los añade si está activado; «Bitácora grande» y «No encontrado» siguen siempre. Guardar Ajustes vuelve a cargar el árbol (`loadSide`). El aviso del panel de IA («Sin reglas en … Crear») no cambia.

## 2026-11-12 · ⓘ Novedades y número de versión
Para saber si una copia en otro equipo está al día (el zip no lleva .git ni la bitácora). `novedades.md` (en el zip) es la fuente: `## vX · AAAA-MM-DD · título` + detalle en Markdown; la primera es la versión de la copia. El servidor la sirve en `/novedades.md`; la ventana la lee una vez (`loadNews`), pone el número bajo ⓘ (arriba en la cinta) y `newsDialog` muestra versiones a la izquierda, detalle a la derecha, filtro y «⧉ Copiar». Empezó en v1.107: una versión por entrada con fecha de esta bitácora. Regla nueva en reglas.md: cada cambio añade una versión.

## 2026-11-11 · «Ver» de un commit salía vacío («0 cambios»)
En el detalle de un commit, «Ver» compara disco ↔ ese commit; si nada cambió después (el último commit, sin cambios locales), las dos columnas eran iguales. Ahora `compareDialog` recibe `antes` (el padre, como ya hacía `gitImageCompare`) y, si disco y commit coinciden, lo pone a la izquierda: se ve lo que cambió el commit. Archivo nuevo en el commit (A): sigue disco ↔ commit. Probado con bitacora.md en dd26a99 (copia en el 8799): izquierda = padre, 1 cambio.

## 2026-11-07 · Máximo de pestañas de consola en Ajustes
⚙ Ajustes › Consola › «Pestañas de consola como máximo» (`consola_max_pestanas`, 5 por defecto, 1–50); antes era un 7 fijo en `launch`. Al pasar del máximo se quitan las terminadas más antiguas; las que siguen corriendo, nunca. Se aplica sin recargar. Probado en la ventana: 8 ejecuciones seguidas dejan las 5 últimas; con 3, quedan 3.

## 2026-11-07 · El servidor se apagaba con la ventana abierta («Failed to fetch»)
El vigilante apagaba el servidor tras 5 min sin pings de la ventana. Al suspender el PC (o si el navegador dormía la ventana) los pings faltaban sin que la ventana se hubiera cerrado: al despertar, el vigilante veía horas sin aviso y apagaba antes de que la ventana pudiera avisar; después todo daba «Failed to fetch» y recargar, «no se encuentra la página». Ahora la falta de pings ya no apaga: solo cerrar la ventana (aviso «adiós» y 5 s de margen por si es una recarga). Si la ventana muere sin avisar, el servidor sigue (medido: ~100 MB, 0,1 % de CPU con ventana; sin ella, casi nada salvo el fetch de git y el índice) y el próximo DeskLens lo reutiliza abriendo otra ventana. La ventana avisa también al recibir el foco o volver a verse. Probado con un reloj simulado (casi 3 h sin avisos: sigue; «adiós»: apaga a los 5 s).

## 2026-11-05 · «Abrir con…» no abría la ventana de Windows
`rundll32 shell32.dll,OpenAs_RunDLL` no hace nada si la ruta lleva espacios (Python la pasa entre comillas y OpenAs_RunDLL no las entiende). Ahora `win_open_with` llama a `System32\OpenWith.exe <ruta>` (la ventana «¿Cómo quieres abrir este archivo?» de Windows 8+), y solo si no existe usa rundll32. Probado con rutas con espacios y acentos. Afecta también a «Elegir predeterminado» de Ajustes (su archivo de ejemplo «DeskLens - ejemplo.ext» lleva espacios).

## 2026-11-05 · Vista previa en vivo del .md/.html en el otro lado
Con la misma pestaña en los dos lados, si un lado edita un .md o .html, el otro enseña la vista previa y se pone al día 300 ms después de cada pausa al escribir (`livePreview`: callbacks en `ed.live` que llama el `change` del editor; se sueltan solos cuando su vista ya no está). Marca «● Vista previa en vivo» junto a Guardar. El .md conserva la posición de lectura; el .html vuelve arriba (el marco va aislado sin allow-same-origin: no se puede leer su desplazamiento). El código sigue con dos editores enlazados.
`staleOthers` ahora redibuja el otro lado al momento (antes, al volver a él) y siempre después del lado activo (`startEdit` y `leaveEdit` esperan a su `render`): los dos a la vez se pisaban porque `activatePane` cambia el lado activo de forma global.
Probado en la ventana: .md escrito con teclado real y visto al momento en el otro lado; .html; entrar y salir de edición con .md y .py (los dos lados quedan bien). Arreglado tras el aviso del usuario: solo se ponía al día una vez (comprobaba si seguía viva mirando el contenido, que cada puesta al día sustituye); ahora mira la marca de la barra. Probado con tres tandas separadas por 2 s.

## 2026-11-05 · Duplicar pestaña a la derecha o abajo (vista dividida en las dos direcciones)
⋮ del archivo y clic derecho en la pestaña: «◫ Duplicar a la derecha» y «⊟ Duplicar abajo» (`dupTab`): la misma pestaña también en el otro lado; sin dividir, divide (`setSplit(true, path)`); dividida, la abre en el otro lado y cambia la dirección si hace falta. Dirección en `body.splitv` (`desklens.splitDir`); el borde recuerda su reparto por dirección (`desklens.splitL` ancho, `desklens.splitT` alto); Ctrl+\ y el botón de dividir usan la última dirección.
El mismo archivo en edición en los dos lados: el segundo editor usa `linkedDoc({sharedHist:true})` del primero (lo escrito sale en los dos, un solo ↶, cada lado con su cursor y desplazamiento). Cerrar la pestaña en un lado no pregunta ni suelta sus cambios si sigue abierta en el otro (`openElsewhere`); entrar o salir de edición marca el otro lado para redibujarse al volver a él (`staleOthers`). Arreglado de paso: las migas de un lado borraban las del otro (`$` busca en todo el documento si no está en el lado activo).
Probado en la ventana: duplicar desde ⋮ y desde la pestaña, escribir con teclado real en un lado y verlo en el otro, ↶ desde el otro lado, cerrar un lado con cambios, arrastrar el borde arriba/abajo y recargar (dirección y alto recordados), volver a lado a lado con su ancho. Límite: Word/Excel/imagen/PDF en edición solo en un lado.

## 2026-11-05 · 🐞 Depurar paso a paso: Batch (.bat/.cmd), imitado
Batch no tiene depurador: `bat_debug_copy` escribe `.~dl_<nombre>.bat` en la misma carpeta (para que %~dp0 siga valiendo) con `@call :__dl N` antes de cada línea y al final una subrutina que espera con `set /p "(bat N) "`: una orden se ejecuta con `call` (echo %x%, set, dir… con las variables de ese momento) y Enter vacío sigue. No para tras una línea con ^, ni en las que empiezan con ) ni en etiquetas. Byte a byte (latin-1), sin tocar la codificación. La copia se borra al terminar el proceso (también con Detener). Solo en Windows.
En la ventana es la fila `bat` de `DBG`: solo ▶ Continuar y ⤼ Paso (no hay funciones; un `call :etiqueta` entra solo). Continuar = DeskLens da Enter solo hasta una ● (`r.going`) y quita de la consola los avisos de esas líneas. Límites: en un bloque ( … ) las %variables% valen lo del principio del bloque (como al ejecutarlo); %~n0 da el nombre de la copia; un .bat llamado con call se ejecuta de corrido.
Prueba en test_desklens.py (Windows): qué líneas no llevan parada, Enter, `echo x=%x%`, hasta el final. Probado en la ventana: Continuar hasta una ● dentro de `:saluda`, F10, `set n` escrito, F5 hasta el final (código 0, copia borrada).
Pendiente: los ● no se ven en la lectura (solo en el editor). Siguientes, uno a uno: PowerShell, Perl; TypeScript sería casi gratis (Node 22.6+ ejecuta .ts).

## 2026-11-05 · 🐞 Depurar paso a paso: JavaScript (node inspect)
.js/.mjs/.cjs con `node inspect --port=0` (puerto libre: dos depuraciones a la vez no chocan). Las ● se mandan al primer «debug>» como `sb(N)` + `cont` (Node para al empezar, en la primera instrucción). Cada depurador es una fila de `DBG` en index.html: órdenes de Continuar/Paso/Entrar/Salir (pdb: c n s r · node: cont next step out), su aviso de espera, dónde dice que está (pdb «> ruta(12)», node «break in venta.js:4», relativa a la carpeta: `dbgPath` la completa; `node:internal` se ignora), cómo avisa que acabó y cómo se cierra (pdb `q`, node `.exit`). Para añadir otro lenguaje: su fila en `DBG`, su extensión en `DEBUG_EXT` y su orden en `command_for`.
La consola ya no muestra los \b (retrocesos) con los que node borra su «debug>». Prueba en test_desklens.py (si hay node): sb(3), cont, exec y. Probado en la ventana: ● en el editor, Paso, `exec suma` escrito, F5 hasta el final (sale sola con código 0); desde la lectura F10, F11 entra y Mayús+F11 sale.

## 2026-11-05 · 🐞 Depurar paso a paso: Python (pdb)
Botón 🐞 junto al ▶ en los .py/.pyw (y «Depurar paso a paso» en el ⋮). Lanza `python -m pdb` en la consola con `-c "b N"` por cada ● y `-c continue` si hay alguna (sin ●, para en la primera línea). ● = clic en el margen o en el número de línea del editor; se recuerdan por archivo (localStorage `desklens.paradas`, [línea, texto] anclado con `foldAnchor`) y se mueven con lo escrito. Mientras depura: la consola sube al 55 % de la ventana (vuelve a su altura al terminar), botones ▶ Continuar (F5) · ⤼ Paso (F10) · ↘ Entrar (F11) · ↗ Salir (Mayús+F11) que mandan c/n/s/r, la caja de entrada acepta cualquier orden de pdb (p variable, l, w, b 20), y la línea donde está parado se resalta en amarillo en el editor o en la lectura (sale de «> ruta(12)» de pdb; si es otro archivo, lo abre). Al acabar el programa pdb diría «will be restarted»: DeskLens manda `q`.
Servidor: `command_for(path, paradas)` (paradas=None: ejecutar; lista: depurar), `run_info` dice `depurar`, `/api/ejecutar` acepta `depurar` y `paradas` (enteros). Prueba en test_desklens.py: parada en la línea 2, n, p y, c. Probado en la ventana con teclas reales (F10) desde el editor y desde la lectura (F11 entra en la función).

## 2026-11-05 · Migas del código: archivo › clase › función ▾ (parte 2 de plegar)
Debajo de la barra del archivo (`#symbar`, dentro de `#bar` con flex-wrap): 📄 archivo › ◆ clase › ƒ función ▾ › … N ▾. Cada miga salta a su línea; la última abre la lista de lo que hay a su mismo nivel y «… N» lo que hay dentro. En lectura sigue a la primera línea visible (al saltar despliega lo que la tapa y la resalta); en el editor sigue al cursor y se recalcula 400 ms después de escribir. Sin símbolos, no sale.
Los símbolos (`codeSymbols`) son los bloques de `foldRanges` cuya primera línea tiene nombre (`symName`, por patrones: class/interface/struct/type…, function/def/fn/func, métodos «nombre(args) {», flechas, recursos de Terraform, etiquetas con #id.clase, títulos de Markdown, claves JSON/YAML, selectores CSS); if/for/listas no son migas. Probado en la ventana (PHP: lectura, plegado + salto, editor) y en node con JS, Python, Java, C#, HTML, JSON, Markdown, CSS, YAML y Go.
Arreglado de la parte 1: en archivos CRLF el `\r` sobrante partía cada línea en dos filas en la lectura y descuadraba los números con lo plegado.

## 2026-11-05 · Tema en Ajustes y plegar bloques al leer y al editar (parte 1)
⚙ Ajustes › General › «Tema de la ventana»: Como Windows / Claro / Oscuro. `applyTheme` pone `data-theme` en <html> (en el <head>, con lo último guardado en localStorage, para no parpadear) y los dos bloques de colores oscuros valen para `:root:not([data-theme=light])` en el @media y para `:root[data-theme=dark]`; `isDark()` sustituye a las 6 consultas a `prefers-color-scheme` (tema de CodeMirror, Estadística, colores de autores).
Plegar: en el editor, addons de CodeMirror (foldcode/foldgutter + brace/xml/indent/markdown/comment) con `foldFinder` (modo → si no, sangría → y cabecera con «{» sola en la línea siguiente, estilo Allman, como VS Code). En la lectura, `codeView` pasa a una línea por bloque (`hlLines`, compartido con la impresión) y `foldRanges` detecta bloques por llaves/corchetes/paréntesis (sin contar cadenas ni comentarios; # en Python/Shell/YAML…, -- en SQL/Lua), etiquetas (HTML/XML/SVG, con comentarios y etiquetas vacías), títulos (Markdown, sin confundir # en bloques de código) y sangría (Python, YAML o si no hay otra cosa). ▾/▸ junto al número, «⋯» en la línea plegada (clic: desplegar), ⊟/⊞ Plegar/Desplegar todo en la barra del archivo, Ctrl+Mayús+[ / ] en el editor. Lo plegado se recuerda por archivo (`desklens.pliegues`: [línea, texto]; al volver se busca por el texto cerca de esa línea; hasta 300 archivos) y vale para lectura y edición. `goToLine` en lectura despliega lo que tapa la línea. Probado en la ventana (PHP: plegar, recargar, todo/nada; editor; tema claro/oscuro con recarga) y `foldRanges` con PHP, Python, HTML, Markdown, SQL y YAML.

## 2026-11-05 · Colores de código como VS Code, al leer y al editar
Pedido del usuario: colores en sus 39 extensiones (web, backend, SQL, VBA/VB/PowerShell, config, Batch/Shell, Markdown/LaTeX, Dockerfile, Terraform, SVG, GraphQL, Lua, R), al ver y al editar, «como en VS Code». Al leer (highlight.js) ya estaban todas; al editar (CodeMirror) faltaban 8: .psql, .bas/.vba y .dockerfile se asocian a modos que ya existían (`modeInfo`); Batch (.bat/.cmd), Terraform/HCL (.tf) y GraphQL (.graphql) llevan modos sencillos propios (`defineSimpleMode`, addon simple.js) y HCL también en highlight.js (`registerLanguage('hcl')`; antes se leía como .ini). La vista usaba el tema de GitHub y el editor otro: ahora una sola paleta, VS Code Light+ / Dark+ (variables `--tk-*`) para `.hljs-*` y `.cm-*`, con selectores un nivel más fuertes que los temas de origen. Probado: los 39 ejemplos con colores al editar y al leer (html, md y svg se leen renderizados: su código se ve con «ver fuente»), y PHP/Terraform comparados en claro y en oscuro.

## 2026-11-05 · La marca azul del cursor salía en otro sitio
Captura del usuario: un punto azul (marca de Windows sobre el cursor: indicador, dictado, teclado táctil o asas de selección) salía arriba y a la izquierda del cursor del editor, en todos los archivos. Causa medida: CodeMirror recibe el teclado en un cuadro de texto invisible dentro de un contenedor de 3 px con overflow:hidden; al escribir, el navegador desplaza ese contenedor para «mostrar» las letras y el desplazamiento se queda (20 px a la izquierda y 7 arriba tras 3 letras, más cuanto más se escribe). Windows pone su marca en el cursor de ese cuadro. Arreglo en `CodeMirror.defineInitHook` para todos los editores: el contenedor vuelve a scroll 0 en cada `scroll`, `cursorActivity` y `change`. Probado con teclado real: 34 letras, ↑ y otra palabra → desfase 0.

## 2026-11-05 · Proyecto sin git: empezar a usar git, conectar con un servidor (opcional) e iniciar sesión
Captura del usuario: al elegir «Curso Online - WordPartnerds» (sin git) en la pantalla completa, la izquierda y el título se quedaban con el proyecto anterior (gitDraw salía antes de avisar a la pantalla completa). Ahora sin git se ve un asistente: ① nombre, correo (de `git config --global`, guardados solo en el proyecto), rama y `.gitignore` con lo habitual → `git init -b`, `add -A`, «Primer commit» (`git_init`, `/api/git/iniciar`, solo en la carpeta de un proyecto). Git funciona entero sin servidor (pregunta del usuario): ② «Conectar con un servidor» es opcional, recuadro a la izquierda mientras no haya remoto («Ahora no» lo esconde; vuelve con «🔗 Conectar con un servidor…» del menú de la rama); acepta GitHub/GitLab (https, ssh, git@) o una carpeta de la red u otro disco (`REMOTE_URL`); conecta `origin` (acción `conectar`) y sube con `push -u`. ③ la sesión la lleva Git Credential Manager (ventana oficial en el primer push o con «🔑 Iniciar sesión / comprobar acceso» = `git ls-remote`); DeskLens no ve contraseñas. Desde el panel normal: «🌱 Empezar a usar git aquí…».
Ojo encontrado al probar: el refresco de la vista Git cada 5 s rehacía el formulario y el recuadro y borraba lo escrito; ahora, si ya están para ese proyecto, no se rehacen. Clase `.gact` ya existía (botones de 20 px): la nueva es `.gsact`. Probado con teclado y clics reales (carpeta de prueba → primer commit → conectar a un repositorio bare en carpeta → push → comprobar acceso) y en test_desklens.py. Sin probar: el inicio de sesión real en GitHub (ventana de Git Credential Manager).

## 2026-11-05 · Rama abierta en otra carpeta (worktree)
`homeshape_calidad` es un worktree de `homeshape`: el mismo repositorio en dos carpetas, cada una con su rama. Pedir desde una la rama abierta en la otra daba el error de git en inglés («already used by worktree»). Ahora el estado trae `en_otra_carpeta` (de `git worktree list --porcelain`), esas ramas salen marcadas «📂 abierta en …» y `git_switch` responde 409 `rama_en_otra_carpeta` antes de tocar nada; la ventana lo explica y, si esa carpeta es un proyecto, ofrece «Ir a …». Probado con las carpetas reales (solo lectura), un worktree de prueba en la ventana y en test_desklens.py.

## 2026-11-05 · Volver a Git a pantalla completa al cerrar el archivo
Abrir un archivo desde la pantalla completa de Git la cierra (tapa las pestañas). Ahora esa pestaña queda en `gitReturn` y, al cerrarla, se vuelve a la pantalla completa (mismo repositorio y commit seleccionado, que ya se recordaban), salvo que mientras tanto se haya ido a otra vista. «Abrir» del detalle del commit pasa por `openTab` para marcarse igual. Probado: abrir → cerrar vuelve; abrir → Explorador → cerrar no vuelve.

## 2026-11-05 · Instalador: «desbordamiento de la profundidad de llamada» con winget
En otro equipo sin Python, al aceptar instalarlo con winget, el instalador fallaba. La función se llamaba `Winget` y dentro ejecutaba `winget …`: PowerShell no distingue mayúsculas, así que se llamaba a sí misma sin fin. Ahora es `Usar-Winget` y llama a `winget.exe`. En este equipo no salía porque todo estaba instalado y nunca se llegaba ahí. Comprobado ejecutando la función con `winget show` (responde winget, sin bucle) y revisando que ninguna otra función del script se llame como un programa o cmdlet.

## Pendientes
### ▶ Próximos pasos detallados (2026-11-24): responsive y trabajo en red
Un solo bloque con todo lo que sigue en estos dos frentes (sustituye a las líneas sueltas que había). **El orden lo decide el usuario**: antes de cada parte, dibujarla en texto y esperar su «ok». Cada parte, con commit aparte en `privado` (solo cuando lo pide).

**A · Responsive, parte 2: pantallas angostas (800–1600 px)**, dibujada el 2026-11-24; **hecha el 2026-11-29 (v1.170)** salvo lo que dice cada punto. Medido en la copia aislada:

| Pantalla | 1366 px | 1024 px | 800 px |
|---|---|---|---|
| Vista del proyecto | ❌ mide 1527 px y se corta | ✔ solo con iconos | ✔, pero ⓘ ocupa la mitad |
| Tablero | ✔ | ✔ | ❌ mide 841 px |
| DeskLens normal | ✔ | ✔ | ✔ |
| Git a pantalla completa | ✔ | ✔ | ⚠ tres columnas ilegibles |

1. [x] **Arreglo de raíz.**
   - El `main{display:grid}` de `ui/estilos/04-pestanas.css` no define columnas: la barra del proyecto (`.obarra`, 1515 px con textos) lo ensancha a 1527 px.
   - Arreglo: `main{grid-template-columns:minmax(0,1fr)}`, y `min-width:0` en `#org`, `.oadmbody`, `.opiz`. Probado inyectado: la vista vuelve a 1322 px.
2. [x] **Barra del proyecto por *container queries*.** Falta el menú «⋯ Más ▾» (< 800 px la barra se desplaza de lado; pide `organizador.js`).
   - Hoy se adapta con `@media (max-width:1250px)` en `organizador.css`, que mira la ventana y no el espacio de la barra.
   - Con `container-type:inline-size` en la caja de la barra:
     - ≥ 1520 px: con texto.
     - 1100–1520 px: las acciones (Unir, Nota libre, Plegar, Ordenar, Comparar, Guardar versión) solo con icono.
     - 800–1100 px: también pestañas y vistas solo con icono.
     - < 800 px: las acciones van a un menú **⋯ Más ▾**.
   - El título sigue saliendo al pasar el ratón.
3. [x] **Panel ⓘ y árbol.**
   - ≥ 1200 px: columnas, como hoy.
   - 900–1200 px: ⓘ flota encima a la derecha, con sombra; Esc o ✕ lo cierran.
   - < 900 px: el archivo o la pizarra a todo lo ancho; ▯ y ⓘ abren cajones encima.
   - Se sigue recordando por proyecto (`O.adm.sinArbol`, `info.abierto`).
4. [x] **Cabecera del proyecto.** Falta «⎇ 1» y el ⋯ de 📂 VS ✦ >_ (hoy la rama se recorta; pide `organizador.js`).
   - La barra de avance se acorta y luego se oculta (queda el %).
   - «⎇ master · 1 cambio» pasa a «⎇ 1».
   - 📂 VS ✦ >_ van a un ⋯ si no caben.
5. [x] **Tablero < 900 px.** Una tarjeta por fila; la barra a 800 px aún cabe en una fila.
   - Una tarjeta por fila.
   - La barra en dos filas: el filtro y el orden abajo.
   - El aviso «N sin ficha» en una línea, con el botón debajo.
6. [x] **Git a pantalla completa < 1000 px** (`ui/js/07-git-completo.js`, `ui/estilos/03-git.css`): dos columnas, con «Historial» y «Commit · Cambios» como pestañas.
7. [x] **Ventanas** (＋ Nuevo, 💽 Discos, ⇆ Comparar, ⚙ Ajustes, `#dlg`, `#orgDlg`): `max-width:calc(100vw - 32px)`; las tablas se desplazan dentro de su caja.
8. [x] **De paso:** el cuadro de Ctrl+F del editor sale encima del árbol en la vista del proyecto (debería ir arriba a la derecha de su panel).
9. [x] **Probar** (1366, 1024, 960 y 800 px) en la copia aislada a 1600, 1366, 1280, 1024 y 800 px.
   - Script de medición: botones con `getBoundingClientRect().right > innerWidth` deben dar **0** en cada pantalla.
   - Capturas de Contenedor, Flujo y Red (con y sin ⓘ), tablero, Git y ventanas.

**B · Responsive, parte 3: todo hasta 375 px (tableta y teléfono)**
1. [ ] Una columna: árbol, ⓘ e IA como cajones; barra de navegación abajo (🗂 ☑ 💬 ⎇).
2. [ ] Tacto:
   - Botones de al menos 40 px.
   - Pulsación larga en lugar del clic derecho.
   - Lo que hoy sale al pasar el ratón, visible en ⓘ.
   - Cytoscape ya acepta el dedo.
3. [ ] En el teléfono:
   - Tablero, ☑ Pendientes, 💬 Notas, leer archivos, ver commits y estado de cada PC.
   - Solo lectura (o nada): editor de código serio, terminal, fusionar, editar Flujo/Red, arrastrar carpetas.
4. [ ] El diseño se prueba ya con el navegador a 375 px. **Usarlo desde el celular espera a C.6 (emparejar)**: hoy DeskLens solo acepta `127.0.0.1`.

**C · Trabajo en red (🖧 Compartir, camino mixto)**
- Meta: desde una PC (p. ej. PC-SISTEMAS) ver las 4 PC del proyecto, sus carpetas, notas y pendientes, y hacer commit/pull/push/merge en cualquiera, como en VS Code.
- Hecho: parte 1 (carpeta común, `50d4416`) y parte 2 (abrir por la red, `8860431`).

1. [ ] **Probar la parte 2 con las PC reales.**
   - Cada PC, con esta versión de DeskLens y la misma carpeta común (⚙ Ajustes › 🗂 Proyectos › 🖧).
   - En PC2, la carpeta del proyecto debe estar **dentro de una carpeta compartida de Windows**, con permiso de escritura para el usuario de PC1.
   - Comprobar en PC1:
     - Sale «🌐 PC2».
     - Abre, edita y guarda.
     - ⓘ muestra los commits.
     - Commit bloqueado con su aviso.
     - Con PC2 apagada: «○ PC2 sin conexión» al instante.
   - Mirar si git dice «dubious ownership» (con `\\localhost` no sale; el arreglo `git_red_seguro` ya está puesto).
2. [ ] **Decidir el índice de lo de red.** Hoy las 🌐 de otro equipo no entran al buscador, y las de una carpeta de red añadida en 💽 entran solo con nombres. ¿Entran también con nombres las de otro equipo?
3. [ ] **Alias y 👤 asignado a** (☑ Pendientes multiusuario, pedido el 2026-11-22).
   - Alias por DeskLens, «Ana · PC2», en ⚙ Ajustes y publicado en `equipos/<equipo>.json`.
   - En cada pendiente: «anotó», «hecho por» y **👤 asignado a** (los alias conocidos).
   - Filtro **«Mis pendientes»** y aviso al refrescar cuando te asignan uno.
4. [ ] **Parte 5 · Git con escritura en otra PC** (camino A, por la carpeta compartida).
   - Selector **[PC2 «Pruebas» ▾]** en ⎇ Git; commit, pull, push y merge sobre `\\PC2\…`, con git ejecutándose en tu PC.
   - Quitar el bloqueo de `post()` en `desklens.pyw` para lo elegido a propósito.
   - Conflictos con el ⇆ comparador.
   - Fila **🖥 Equipos** en 📋 Proyecto: PC, alias, ruta, rama y estado (✔ limpio · ✎ cambios · ↓ por bajar · ○ sin conexión).
5. [ ] **Parte 3 · Cambios a la vez.**
   - Sello de versión por ficha.
   - Si cambió en otro equipo mientras la tenías abierta: «Ver qué cambió» (⇆) · «Quedarme con lo de PC-X» · «Guardar lo mío».
   - Las notas 💬 se guardan una a una.
   - **Refresco en vivo**: mirar la carpeta común cada pocos segundos.
6. [ ] **Parte 6 · Emparejar DeskLens ↔ DeskLens** (camino B).
   - DeskLens escucha también en la red local (hoy `guard()` solo acepta Host `127.0.0.1`/`localhost`), solo para equipos emparejados.
   - Emparejamiento:
     - ⚙ › «Permitir que otro DeskLens me maneje» muestra un código de 6 cifras (5 min).
     - En la otra PC: 🖥 Equipos › ＋ Añadir PC › código.
     - Se guarda una clave por equipo.
   - Regla del Firewall solo para la red privada.
   - Las órdenes de git se ejecutan **en esa PC**, con sus credenciales: rápido y sirve para un VPS.
   - Nunca viajan contraseñas.
   - Abre la puerta al celular (B.4).
7. [ ] **Parte 4 · Filtro del tablero por equipo**: «Todos · Con algo aquí · PC-CASA · …».
8. [ ] **Opcional · Pasar de etapa con git** (dibujado el 2026-11-23, antes de elegir el camino mixto).
   - Un remoto por etapa (`pruebas`, `calidad`, `produccion`) y `receive.denyCurrentBranch updateInstead` en cada PC.
   - «Pasar a Calidad» envía **exactamente** el commit de Pruebas, con la lista de commits que entran.
   - Producción: aviso en rojo y una marca `prod-AAAA-MM-DD`.
   - Aviso de lo que no viaja: `.env`, `uploads/`, base de datos.

**D · Fallo encontrado (ya existía).**
- [ ] `gitStatsDraw` (`ui/js/07-git-completo.js`) hace `innerHTML` sobre null si la 📊 Estadística termina de cargar después de cambiar de pestaña o salir de Git a pantalla completa. Comprobar que su bloque sigue en la página antes de pintar.

### Otros pendientes generales
- [ ] Probar en la ventana real: lectura de PDF en el chat, números de página del PDF creado, panel 🔗 en uso diario.
- [ ] Medir la carga fija de Gemini y Codex cuando estén conectados.
- [ ] Probar en la ventana real la edición a mano de Word, imágenes y PDF (hecha el 2026-11-02).
- [ ] Decidir: aviso «⏳ Sin actividad», nivel 4 de formatos (LibreOffice/ffmpeg).
- [ ] Probar en el Explorador real «🪟 Abrir desde Windows» (hecho el 2026-11-04, probado solo en una clave de prueba).
- [ ] Nota de Obsidian sobre el modo mínimo de Claude: propuesta, pendiente de aprobación del usuario.

### Módulo manejador de proyectos (acordado el 2026-11-20)
Problema: cada proyecto está repartido entre G: (código), H: (material) y `C:\xampp\htdocs` (web). Decisión: no mover nada; DeskLens une las partes de cada proyecto (Opción B «Hub»). Módulo propio y desactivable, en su rama. Primero se resuelve que la ventana no se abra con Edge.

| # | Función | Acción concreta | Idea tomada de |
|---|---|---|---|
| 1 | Ficha por proyecto | `proyecto.json`: nombre, estado, %, partes (código, material, web, BD) | Dock (`projects.json`) |
| 2 | Proyecto con varias carpetas | Unir G:, H: y htdocs en un solo árbol | Workspaces de VS Code |
| 3 | Tablero de tarjetas | Una tarjeta por proyecto con estado y barra de % | Project Minder |
| 4 | Git de un vistazo | Rama, cambios pendientes y botón «Activar git» | Project Minder, CodeBoard |
| 5 | Botones rápidos | Abrir carpeta, VS Code, Claude, terminal, localhost | Dock, DevDock |
| 6 | Iniciar y detener servicios | XAMPP, API Biblia, bot WhatsApp | lpm |
| 7 | Pendientes simples | Lista `[ ]` dentro de la ficha (sin fechas ni responsables) | Hitos de Zoho, mínimo |
| 8 | Filtros | Activo / Pausado / Terminado / Archivo | Vistas de los PM |
| 9 | Detector de desorden | Carpetas sin proyecto, respaldos sueltos, `.rar` duplicados | Propia |
| 10 | Último respaldo de BD | Aviso si tiene más de N días | Propia (`respaldos_bd`) |
| 11 | Nuevo proyecto | Estructura, ficha, `.gitignore` (`_material/`) y git opcional | Plantillas de los PM |
| 12 | Buscador global | Buscar en todas las partes de todos los proyectos | Ya existe (FTS5) |

Fases: **1** → 1, 2, 3, 4, 5, 8 · **2** → 7, 9, 11 · **3** → 6, 10, 12.
Descartado: Gantt y dependencias, kanban de tareas, registro de horas, responsables y roles, chat de equipo, presupuesto, nube, instalar Vikunja/Plane/Focalboard, usar solo la extensión Project Manager de VS Code, notificaciones por correo.

#### Lo que falta del organizador (al 2026-11-22, rama `privado`)
Hecho hasta aquí: Fase 1 completa (1a y 1b), punto 7 de la Fase 2 (☑ Pendientes) y las partes 1 y 2 de 🖧 Compartir entre equipos (al 2026-11-24). El orden lo decide el usuario: esto es la lista, no un plan.

**Fase 2 · Orden**
- [ ] **9 · Detector de desorden** (botón 🧹 en el tablero, sobre `carpetas.db` del último recorrido; nunca borra ni mueve):
  - Carpetas de los discos con nombre parecido a un proyecto pero fuera de su ficha.
  - Respaldos sueltos (`.zip`, `.rar`, `.7z`, `.sql`, `.bak`) fuera de una parte 🗄 Respaldos o 🛢 Base de datos.
  - Comprimidos duplicados (mismo nombre y tamaño en sitios distintos).
  - Copias olvidadas: «copia de…», «- copia», «(1)», «_old», «_bk».
  - Proyectos de DeskLens sin ficha.
  - Por cada uno: ＋ Añadir a un proyecto · 📂 Abrir en el Explorador · Ignorar (se recuerda).
- [x] ~~**11 · Nuevo proyecto con estructura**~~: hecho lo mínimo el 2026-11-22 (🆕 Carpeta nueva con `git init` opcional); las plantillas se descartaron.
- [ ] **Notas ancladas** (aprobado el 2026-11-21; hoy solo hay notas en nodos y uniones de Flujo y Red, la pestaña Notas se quitó el 2026-11-22 y vuelve cuando existan):
  - Notas a una carpeta, un archivo, una página o un párrafo; ancla + ruta relativa + huella para reencontrar el punto si el archivo se mueve o cambia.
  - Pestaña Notas del proyecto con todas sus notas (filtrar, buscar, ir al destino).
- [ ] **Editor de notas al estilo Obsidian** (aprobado el 2026-11-21), por piezas:
  1. `[[carpeta/archivo]]` con buscador y resolución por ancla.
  2. Renombrar desde DeskLens actualiza los `[[ ]]` de las notas.
  3. Fuente / En vivo / Lectura / Lado a lado (CodeMirror 6; esfuerzo alto).
  4. `![[ ]]` de cualquier archivo, solo lectura, con los visores que ya existen.
  5. Imágenes: pegar, arrastrar y tamaño.
  6. Icono y cuadro flotante.
  7. Tablas como tablas (Tab, Shift+Tab, Enter; menú de filas y columnas; Markdown alineado al guardar).
- [ ] **Red de proyectos ↔ material ↔ notas del vault**: cada ficha dice qué notas del vault usa; solo lectura; un clic las abre en Obsidian (`obsidian://open`).

**Fase 3 · Extras**
- [ ] **6 · Iniciar y detener servicios** (XAMPP, API Biblia, bot WhatsApp): por proyecto, con estado ●, ▶ / ■ y la salida en la consola de DeskLens.
- [ ] **10 · 🛢 Respaldo de BD: copiar y avisar** (ampliado y dibujado el 2026-11-23; espera el ok para construirlo). XAMPP tiene `mysqldump`; bases propias hoy: `control_gastos`, `icfv`.
  - **📋 Proyecto › 🛢 Base de datos**: bases (las lee del MySQL), servidor `localhost:3306` · usuario `root`; contraseña **nunca en la ficha** (puede estar compartida en la red): «sin contraseña (XAMPP)» o «leerla del `.env` del proyecto» al copiar.
  - **Destino**: la carpeta de su 🗄 Respaldos (si no hay, se elige y se añade como 🗄); aviso si está en C: («se perdería al formatear»). Nombre `base_AAAA-MM-DD_HHMM.sql`; quedarse con N copias (10), solo borra las que hizo DeskLens.
  - **🛢 Respaldar ahora** (sección, ⋯ de la tarjeta, clic derecho en 🛢): salida de `mysqldump` en la consola, resultado en 📋 Actividad; si MySQL no responde, «enciende XAMPP» (encenderlo = punto 6). Lista de últimas copias con 📂 y ⇆ (comparar dos copias).
  - **Aviso**: «🛢 hace 23 días» en la tarjeta (naranja si pasa de N días, 7) y en ⚠ del tablero con [🛢 Respaldar ahora] / «nunca respaldada» [Configurar…]. **＋ Nuevo ▾ › 🛢 Respaldar todas**.
  - Fuera por ahora: ↶ Restaurar desde una copia (se dibuja aparte, con cuidado) y respaldo automático cada N días (opción, apagada).
- [ ] **12 · Buscador global por proyecto**: buscar en todas las partes de todos los proyectos (el índice FTS5 ya existe), con filtro por proyecto y por tipo de parte.

**🖧 Compartir entre equipos (camino B; parte 1 hecha)** — 3 o 4 equipos por proyecto, misma red, carpeta compartida de Windows como carpeta común. Ejemplo: pruebas en una carpeta de red, calidad en un equipo, producción en otro, material en otro.

Meta (2026-11-23): desde una sola PC (ej. PC-SISTEMAS) ver las 4 PC del proyecto, sus carpetas, notas y pendientes, y hacer commit/pull/push/merge en cualquiera de ellas, como en VS Code; varios programadores comparten el proyecto. **Camino elegido: mixto.** Carpetas compartidas (A) para ver y editar archivos y para la carpeta común; **DeskLens ↔ DeskLens** (B) para órdenes en otra PC y para un VPS. Orden por fases: parte 2 → alias y asignados → git con escritura en otra PC → emparejar → parte 3 y refresco en vivo.
- [x] **Parte 2 · Abrir por la red** (hecha 2026-11-23; falta probarla con los equipos reales): ruta del otro equipo → `\\PC\recurso\…` por sus carpetas compartidas, «🌐 PC-X», git solo de lectura, 💽 Discos › 🌐 Carpetas de red.
- Lo que sigue (pruebas con las PC reales, alias y asignados, partes 3 a 6, refresco en vivo): **`## Pendientes › ▶ Próximos pasos detallados › C`**.

**Aparte**
- [ ] **Historial de versiones de archivos por ancla** + ruta relativa (que no se pierda al mover una carpeta), con cuota por proyecto; hoy sigue el de DeskLens, por ruta.
- [ ] **Probar en la ventana real** lo hecho el 2026-11-22 (se probó en la copia aislada): fluidez de la rueda y el zoom en Red y Flujo; 🎯 foco con 🗂 Explorador y 🔍 filtro; 🚦 Ordenar entornos arrastrando; ☑ Pendientes; ＋ Nuevo proyecto con 🔍 Examinar y separadores; quitar y recuperar proyectos; «Contenedor con nombre».
- [ ] **«homeshape» en Entornos sin etapa** (sale «Etapa»): ordenarlo con 🚦 Ordenar entornos o sacarlo a Código.
- [ ] **Renombrar una carpeta raíz** del proyecto desde DeskLens y ver que el árbol la sigue: sin probar (en la copia aislada DeskLens no deja renombrar fuera de lo añadido).
- [ ] **Pasar lo de la rama `privado` a `publico`** (lo que se quiera publicar) y publicar versión (en `novedades.md` lo de después de v1.169 aún no tiene número).
- [ ] **Activar el respaldo diario del organizador**: elegir el disco en ⚙ Ajustes › 🗂 Proyectos (hoy sin disco: nunca ha copiado fichas, anclas, notas ni pendientes; están solo en `G:\Atril\historial`).
- [ ] **Borrar `main` en GitHub** cuando el usuario ponga `publico` como rama principal (Settings › Default branch); queda la marca local `respaldo-main`.

### Git mejorado tomando Sourcetree como base (acordado el 2026-11-18)
No copiarlo: quedarse con sus fortalezas y corregir sus debilidades. Sencillo, pero para profesionales. Cada punto se dibuja en detalle y espera el «ok» antes de construirlo. Orden: panel 2 → 3 → 4 → 5 → 1, y después lo general.

**Lo que ya es propio de DeskLens y no se pierde** (inventario del 2026-11-18; cada cambio debe conservarlo):
- **Pantalla:** panel pequeño en la barra lateral y pantalla completa (⤢, Ctrl+Shift+G, se recuerda); paneles que se ocultan, amplían y cambian de tamaño (`gfL`); elegir proyecto con su estado (rama, cambios, por subir); refresco cada 5 s y al volver a la ventana.
- **Pestañas del centro:** **Historial** · **🙈 Ignorados** (árbol de lo que git no sigue, tamaños por carpeta y la regla del .gitignore que lo ignora) · **📊 Estadística** (resumen, horas estimadas, palabras, días activos, commits por día/semana/mes, por autor o por rama, unir autores, filtros de fecha/rama/autor/proyecto).
- **Historial:** «solo mi rama» con las fusiones plegadas («Fusionó «x» · N commits», ▸ para ver lo que entró) o «todas las ramas» con carriles de colores y nombres arriba; ↓ por traer / ↑ por subir en cada fila y en el título; etiquetas de rama/🏷; 📄 nº de archivos; 300 commits; recuerda el commit elegido y el scroll.
- **Detalle del commit:** cabecera en dos líneas (resto plegado), hash con copiar, archivos con +/−, ver el diff, ⎇ crear una rama aquí, ↶ revertir este commit, ⧉ copiar hash.
- **Dónde estoy (v1.153):** ramas 💻/☁ con su estado frente al servidor (al día, ↑/↓, solo en tu PC, sin enlazar, ya no está en el servidor, abierta en otra carpeta = worktree), filtro con más de 10, clic = ver en el historial, doble clic = cambiar; guardados aparte (recuperar, recuperar dejando copia, borrar); etiquetas (ver, copiar).
- **Menú ⋯ de la rama actual:** Pull, Pull desde…, Push, Push a…, Fetch, Fusionar otra rama…, Nueva rama aquí…, Recuperar guardados…, Deshacer último commit (solo si no se subió), Conectar con un servidor…, Iniciar sesión / comprobar acceso, Archivos ignorados. **Otra rama:** cambiar a ella, fusionar en la actual, pull/push sin cambiarse.
- **Mis cambios (derecha):** lista con estado (M/U/D…), preparar/quitar/↶ descartar por archivo, mensaje y Commit (Ctrl+Enter), «Sin remoto» / Sincronizar, Fusionar…
- **Fusionar / Pull / Pull desde:** pantalla única (`mergeOneDialog`): comprobación previa, cambios sin commit que chocan (commit de esos archivos o 📦 apartar), tabla ordenable y numerada, vistas «Por archivo» y «Por commit», «✓ Se fusionan sin problemas», vista previa en dos columnas «lo que tienes ahora | así quedará» con barra de marcas, pestañas por opción, «Editar manualmente», fusiones empezadas fuera (`gitMergeBanner`), confirmar o cancelar la fusión.
- **Sin git:** asistente «Empezar a usar git aquí» (nombre, correo, rama, .gitignore habitual) → conectar con un servidor (opcional) → iniciar sesión con Git Credential Manager (DeskLens no ve la contraseña); recuadro «Conectar con un servidor» con «Ahora no» por proyecto.
- **Fuera de la vista Git:** punto de estado git en el árbol, «⇆ Comparar versiones (git)» de un archivo en 2 o 3 columnas, historial de una línea (💾 disco y ⎇ git), consola con la salida en vivo de pull/push/fetch/merge.

**Panel 2 · Dónde estoy** (v1.153 hizo la lista única de ramas 💻/☁, guardados y etiquetas)
- [ ] ＋ en cada sección; las secciones vacías se ven y dicen qué hacer (hoy guardados y etiquetas se esconden si no hay).
- [ ] ＋ Guardar cambios aparte (stash con nombre; casilla «incluir archivos nuevos»).
- [ ] ＋ Nueva etiqueta (nombre, en qué commit, nota, casilla «subirla al servidor»).
- [ ] Rama (clic derecho): ✎ Renombrar y 🗑 Borrar, avisando si tiene commits que no están en otra parte.
- [ ] Etiqueta (clic derecho): ver su commit, ⇡ subir al servidor, 🗑 borrar (en tu PC o también en el servidor).
- [ ] Sección «Servidor»: remotos con su dirección; copiar, abrir en el navegador, cambiar la dirección, quitar; ＋ = conectar.

**Panel 3 · Historial**
- [ ] Buscar en mensaje, autor, hash o archivo (lo que no coincide se atenúa).
- [ ] «Ver»: todas las ramas / solo la mía / solo locales (sustituye la casilla «Todas las ramas»); «Orden»: por fecha o por rama.
- [ ] Columnas con cabecera (Ramas, Descripción, 📄, Autor, Fecha, Commit): clic ordena, arrastrar cambia el ancho, se recuerda; fecha «hoy 10:42».
- [ ] Fila «✎ Cambios sin commit (N)» arriba; clic → panel 5.
- [ ] Menú del commit: copiar hash/mensaje, ⎇ crear rama aquí, 🏷 etiqueta aquí, ⇆ comparar con lo que tengo, ↶ deshacer este commit (revert), ⤵ traer solo este commit (cherry-pick), ⟲ volver mi rama aquí (reset, con aviso en rojo).
- [ ] «Cargar 300 más» al final, en vez de cortar.
- [ ] «Reordenar o juntar mis commits sin subir» (rebase interactivo) arrastrando, solo con commits aún no subidos.

**Panel 4 · Detalle**
- [ ] Archivos del commit con +/− y su diff al lado, sin abrir otra ventana.

**Panel 5 · Mis cambios**
- [ ] Preparar y descartar por bloque o por línea en el diff (la mayor fortaleza de Sourcetree).
- [ ] «Corregir el último commit» (amend), solo si aún no se subió.
- [ ] Ctrl+Enter hace el commit (comprobar que siga funcionando en todas partes).

**Panel 1 · Barra**
- [ ] Acciones más usadas con ↓↑ en vivo: Traer, Subir, Comprobar, Fusionar, Apartar, Etiqueta.
- [ ] Paleta de comandos de git (Ctrl+K) que dice qué hace cada uno.
- [ ] «↶ Deshacer la última acción» con el registro de git (reflog), mostrando antes qué se deshace.

**En toda la vista (contra las debilidades de Sourcetree)**
- [ ] Rendimiento en repos grandes: pedir solo lo que se ve, historial bajo demanda, nada que bloquee la ventana (medir con homeshape).
- [ ] Estabilidad: cada acción con su error explicado y sin dejar el repositorio a medias.
- [ ] Sin abrumar: mostrar solo lo que existe o hace falta; secciones plegables con una línea de ayuda.
- [ ] Palabras de git: nombre en español que dice lo que pasa + el término de git pequeño al lado.
- [ ] Acciones peligrosas (reset, force push, borrar): aviso en rojo con lo que se pierde y cómo deshacerlo.
- [ ] El comando de git de cada acción visible al pasar el ratón y en la consola.
- [ ] Teclado en toda la vista (moverse por el historial, preparar, commit) como Fork / Sublime Merge.
