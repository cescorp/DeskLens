// ---------- pestaña web ----------
// Un <iframe> con sandbox sin allow-top-navigation: la web no puede sacar a DeskLens de su página.
// Antes de cargar, /api/web/permite mira X-Frame-Options y frame-ancestors; si la web no se deja mostrar,
// se ofrece abrirla en el navegador. La dirección no sigue a los enlaces dentro de la web (el iframe es de otro
// origen y no se puede leer); ← → usan el historial de la ventana, contando solo las cargas de este iframe.
// buscador de ⚙ Ajustes (web_buscador); igu=1: con ese parámetro Google se deja mostrar en un iframe
const SEARCHERS = { google: 'https://www.google.com/search?igu=1&q=', bing: 'https://www.bing.com/search?q=',
  yahoo: 'https://search.yahoo.com/search?p=', wikipedia: 'https://es.wikipedia.org/w/index.php?search=',
  duckduckgo: 'https://duckduckgo.com/?q=', ecosia: 'https://www.ecosia.org/search?q=', brave: 'https://search.brave.com/search?q=' };
const WEB_SEARCH = q => (SEARCHERS[AJ.web_buscador] || SEARCHERS.google) + encodeURIComponent(q);
const webFavs = () => { try { return JSON.parse(LS('desklens.favoritos') || '[]'); } catch { return []; } };
function webUrl(t) { // lo escrito en la barra: dirección, dominio suelto o búsqueda
  t = t.trim();
  if (!t) return '';
  if (/^https?:\/\//i.test(t)) return t;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(t)) return 'http://' + t;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(t) && !/\s/.test(t)) return 'https://' + t;
  return WEB_SEARCH(t);
}
function webOpen(t) { // nueva pestaña web (o la de inicio si no hay dirección)
  const u = webUrl(t || '');
  openTab('web:' + u, true);
}
// Cada pestaña web vive en su .webbox, hija directa de su .pane y encima de #view (misma celda de la rejilla).
// Al cambiar de pestaña la caja se oculta, no se borra: el iframe conserva la página, el scroll y lo escrito.
// Sacar un iframe del DOM o moverlo lo recarga; por eso la caja nunca se mueve (al cambiar de lado sí se recarga).
async function webView(V, B, path) {
  V.className = 'flush';
  const kept = [...paneEl.children].find(b => b.classList.contains('webbox') && b.dataset.path === path);
  if (kept) { kept.hidden = false; B.append(...kept._bar, maxBtn('doc')); return; }
  const box = Object.assign(document.createElement('div'), { className: 'webbox' });
  box.dataset.path = path; paneEl.append(box);
  let url = path.slice(4);
  // nav: posición en las cargas de este iframe. urls[pos]: la dirección de esa carga si la puso DeskLens (barra o
  // favoritos); null si se llegó con un enlace de dentro, que no se puede leer. going: ±1 si la pidió ← →;
  // expect: 'nuevo' (DeskLens cambió src, la dirección es pending) o 'recarga' (misma posición).
  const nav = { pos: 0, max: 0, going: 0, urls: [], expect: null, pending: '' };
  const HINT = 'Escribe una dirección o lo que quieras buscar';
  const go = Object.assign(document.createElement('input'), { className: 'waddr', value: url, placeholder: HINT, spellcheck: false });
  const lastKnown = () => { for (let i = nav.pos; i >= 0; i--) if (nav.urls[i]) return nav.urls[i]; return url; };
  function showState() { // dirección conocida: como un navegador · desconocida: se dice, y ⟳ vuelve al inicio
    const here = nav.urls[nav.pos], inside = !!frame && frame.dataset.loaded && !here;
    go.classList.toggle('winside', inside);
    if (here) setUrl(here);
    if (inside) { go.value = ''; go.placeholder = `↪ Navegaste dentro de la web · empezó en ${lastKnown()}`; }
    else go.placeholder = HINT;
    reload.textContent = inside ? '⌂' : '⟳';
    reload.title = inside ? `Volver al inicio: ${lastKnown()}` : 'Recargar';
    const note = inside ? ` (dirección inicial: ${lastKnown()})` : '';
    ext.title = 'Abrir en el navegador' + note; paintStar(); star.title += note;
  }
  const back = iconBtn('left', 'Atrás', () => {
    if (frame?.hidden) { frame.hidden = false; box.querySelector('.wblock')?.remove(); return; } // del aviso de bloqueo a la página de antes
    if (nav.pos > 0) { nav.going = -1; history.back(); }
  }, true);
  const fwd = iconBtn('right', 'Adelante', () => { if (nav.pos < nav.max) { nav.going = 1; history.forward(); } }, true);
  const reload = button('⟳', () => { // dentro de la web no se puede recargar «la de ahora»: se vuelve a la última conocida
    if (!frame) return render();
    const here = nav.urls[nav.pos];
    if (here) { nav.expect = 'recarga'; frame.src = here; } else navigate(lastKnown());
  });
  reload.className = 'small'; reload.title = 'Recargar';
  const isFav = () => webFavs().some(f => f.url === url);
  const star = button('☆', () => {
    if (!url) return;
    const favs = webFavs(), i = favs.findIndex(f => f.url === url);
    i >= 0 ? favs.splice(i, 1) : favs.push({ url, nombre: webHost(url) });
    LS('desklens.favoritos', JSON.stringify(favs)); paintStar();
  });
  star.className = 'small';
  const paintStar = () => { star.textContent = isFav() ? '★' : '☆'; star.title = isFav() ? 'Quitar de favoritos' : 'Añadir a favoritos'; };
  const favMenu = button('▾', e => {
    const favs = webFavs();
    openMenu(e.currentTarget, favs.length ? [{ head: 'Favoritos' }, ...favs.map(f => [f.nombre, () => navigate(f.url), { title: f.url }])]
      : [{ head: 'Sin favoritos: ☆ añade la página actual' }]);
  });
  favMenu.className = 'small'; favMenu.title = 'Favoritos';
  const ext = button('↗', () => url && window.open(lastKnown(), '_blank', 'noopener')); ext.className = 'small'; ext.title = 'Abrir en el navegador';
  box._bar = [back, fwd, reload, go, star, favMenu, ext]; // la barra se vuelve a poner al volver a esta pestaña
  B.append(...box._bar, maxBtn('doc'));
  paintStar();
  let frame = null;
  const setUrl = u => { // la pestaña pasa a llamarse como la nueva dirección (sin volver a dibujar); vale aunque esté oculta
    url = u; go.value = u; paintStar();
    const old = box.dataset.path, p = 'web:' + u, k = panes.findIndex(x => x.el.contains(box));
    if (k < 0 || p === old) return;
    const pn = panes[k], list = k === active ? tabs : pn.tabs, i = list.indexOf(old);
    if (i < 0 || list.includes(p)) return;
    list[i] = p; box.dataset.path = p;
    if (k === active) { if (cur === old) cur = p; if (previewTab === old) previewTab = p; }
    else { if (pn.cur === old) pn.cur = p; if (pn.previewTab === old) pn.previewTab = p; }
    persist(); renderTabsOf(k);
  };
  async function navigate(u) {
    u = webUrl(u);
    if (!u) return;
    const r = await api('/api/web/permite?url=' + encodeURIComponent(u)).catch(e => ({ permitido: false, motivo: e.message, url: u }));
    if (!box.isConnected) return; // se cerró la pestaña mientras se comprobaba
    setUrl(r.url || u);
    if (!r.permitido) { if (frame) frame.hidden = true; return blocked(r); } // oculto, no quitado: ← vuelve a la anterior
    box.querySelector('.wblock, .wstart')?.remove();
    if (frame) frame.hidden = false;
    if (!frame) { // un solo iframe por pestaña: así su historial sirve para ← →
      frame = Object.assign(document.createElement('iframe'), { className: 'wframe', referrerPolicy: 'no-referrer' });
      frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads');
      frame.onload = () => {
        const known = nav.expect === 'nuevo' ? nav.pending : null;
        if (nav.expect === 'recarga') { /* misma posición */ }
        else if (nav.going) { nav.pos += nav.going; nav.going = 0; }
        else if (frame.dataset.loaded) { nav.pos++; nav.max = nav.pos; nav.urls.length = nav.pos; nav.urls[nav.pos] = known; }
        else nav.urls[0] = known; // primera carga
        nav.expect = null; frame.dataset.loaded = 1;
        back.disabled = nav.pos <= 0; fwd.disabled = nav.pos >= nav.max;
        showState();
      };
      Object.assign(nav, { expect: 'nuevo', pending: r.url || u });
      frame.src = r.url || u; // antes de insertarlo: si no, carga about:blank y esa carga contaría como página
      return box.append(frame);
    }
    Object.assign(nav, { expect: 'nuevo', pending: r.url || u });
    frame.src = r.url || u;
  }
  function blocked(r) {
    box.querySelector('.wblock, .wstart')?.remove();
    const card = document.createElement('div'); card.className = 'card wblock';
    card.innerHTML = '<b>🔒 Esta página no se puede mostrar aquí</b><p></p><p class="ok">Las webs pueden prohibir que se las muestre dentro de otra página (GitHub, YouTube, bancos…). Ábrela en el navegador.</p>';
    card.querySelector('p').textContent = r.motivo;
    const b = button('↗ Abrir en el navegador', () => window.open(r.url, '_blank', 'noopener')); b.className = 'primary';
    card.append(b); box.append(card);
    back.disabled = !frame; // hay una página anterior a la que volver
  }
  function start() { // pestaña nueva: la barra de dirección y los favoritos
    const card = document.createElement('div'); card.className = 'wstart';
    card.innerHTML = '<p>Escribe una dirección o lo que quieras buscar en la barra de arriba.</p>';
    const favs = webFavs();
    if (favs.length) {
      const L = document.createElement('div'); L.className = 'wfavs';
      L.append(...favs.map(f => Object.assign(button(f.nombre, () => navigate(f.url)), { title: f.url })));
      card.append(Object.assign(document.createElement('h4'), { textContent: 'Favoritos' }), L);
    }
    box.append(card);
    setTimeout(() => go.focus());
  }
  go.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); navigate(go.value); } if (e.key === 'Escape') go.value = go.classList.contains('winside') ? '' : url; };
  go.onfocus = () => go.select();
  url ? navigate(url) : start();
}
// ---------- comparar dos archivos cualesquiera ----------
// MergeView de CodeMirror (el mismo que el comparador de git): izquierda = A (solo lectura), derecha = B.
// Si B es texto, la derecha se edita y las flechas ➜ copian un cambio de A a B; Guardar escribe B.
// Word, Excel y PowerPoint se comparan por su texto; PDF por el texto de sus páginas (hasta 500).
const otherPath = () => panes[1] ? panes[active === 0 ? 1 : 0].cur : null;
// «⇆ Comparar con…»: menú con buscador; primero las pestañas abiertas de los dos lados, luego la carpeta del archivo.
async function comparePick(anchor, path) {
  const folder = path.replace(/[\\/][^\\/]*$/, ''), seen = new Set([path]), items = [];
  const add = p => { if (!seen.has(p) && !isVirtual(p)) { seen.add(p); items.push([p.split(/[\\/]/).pop(), () => compareFiles(path, p), { title: p }]); } };
  panes.forEach(p => (p === panes[active] ? tabs : p.tabs).forEach(add)); // primero las pestañas abiertas
  for (const i of await api('/api/dir?ruta=' + encodeURIComponent(folder)).catch(() => [])) if (!i.dir) add(i.ruta);
  if (!items.length) return ask('Comparar', 'No hay otros archivos en esa carpeta ni pestañas abiertas con los que comparar.', ['Entendido']);
  openMenu(anchor, [{ head: `Comparar «${path.split(/[\\/]/).pop()}» con…` }, ...items], { search: 'Buscar archivo…' });
}
// Texto de un archivo para el comparador: lo que hay en el editor si se está editando; Word, Excel y PowerPoint
// por su texto; PDF por el texto de sus páginas. `f` (para guardar) solo si es texto y no está truncado.
async function cmpText(path) {
  const name = path.split(/[\\/]/).pop(), ext = kind(path).ext, ed = edits.get(path);
  if (ed) return { text: ed.text, f: ed.f };
  if (ext === 'pdf') {
    const doc = await (await loadPdfJs()).getDocument(raw(path)).promise;
    return { text: await pdfText(doc, 1, Math.min(doc.numPages, 500)) };
  }
  if (/^(docx|xlsx|xlsm|pptx)$/.test(ext)) return { text: norm((await api('/api/extraer?ruta=' + encodeURIComponent(path))).texto) };
  const f = await api('/api/abrir?ruta=' + encodeURIComponent(path));
  if (f.texto === null) throw new Error(`«${name}» no es un archivo de texto: no se puede comparar`);
  return { text: norm(f.texto), f: f.truncado ? null : f }; // f: se puede editar y guardar
}
// Modal del comparador de dos archivos (MergeView): ↑↓ entre cambios, «Ocultar líneas iguales», ⇄ invertir
// y, si B es texto, flechas ➜ para copiar cambios de A y Guardar.
async function compareFiles(a, b) {
  const d = $('#dlg'), nameA = a.split(/[\\/]/).pop(), nameB = b.split(/[\\/]/).pop();
  let A, B;
  try { [A, B] = await Promise.all([cmpText(a), cmpText(b), loadMerge()]); }
  catch (e) { return ask('Comparar', e.message, ['Entendido']); }
  const editable = !!B.f;
  d.className = 'fcmp'; d.oninput = d.onchange = null;
  d.innerHTML = `<header><b></b><button class="small" data-a="swap" title="Poner cada archivo en el otro lado">⇄ Invertir</button>
      <button class="ic" data-a="x" title="Cerrar (Esc)">✕</button></header>
    <div class="fheads"><span title="${esc(a)}">${esc(nameA)}</span><span title="${esc(b)}">${esc(nameB)}${editable ? '' : ' · solo lectura'}</span></div>
    <div class="fmerge"></div>
    <footer><button data-a="prev" title="Cambio anterior (Alt+↑)">↑</button><button data-a="next" title="Cambio siguiente (Alt+↓)">↓</button>
      <span class="ok" id="finfo"></span><label class="ok"><input type="checkbox" id="ffold"> Ocultar líneas iguales</label>
      <span class="ok cleg"><i class="del"></i> solo en ${esc(nameA)} <i class="add"></i> solo en ${esc(nameB)}</span>
      ${editable ? '<button class="primary small" data-a="save" disabled title="Guardar los cambios del lado derecho">Guardar</button>' : ''}</footer>`;
  d.querySelector('header b').textContent = `Comparar · ${nameA} ⇆ ${nameB}`;
  let mv = null;
  const build = () => {
    const info = CodeMirror.findModeByFileName(nameB), box = d.querySelector('.fmerge');
    const text = mv ? mv.editor().getValue() : B.text; // al plegar/desplegar se conserva lo editado
    box.innerHTML = '';
    mv = CodeMirror.MergeView(box, { value: text, origLeft: A.text, lineNumbers: true, readOnly: !editable, revertButtons: editable,
      highlightDifferences: true, connect: 'align', collapseIdentical: $('#ffold').checked ? 3 : false, lineWrapping: true,
      mode: info?.mime || info?.mimes?.[0], theme: isDark() ? 'material-darker' : 'default' });
    if (info) CodeMirror.autoLoadMode(mv.editor(), info.mode);
    const count = () => {
      const n = mv.leftChunks()?.length || 0;
      $('#finfo').textContent = n ? `${n} cambio${n === 1 ? '' : 's'}` : 'Son iguales';
      const s = d.querySelector('[data-a=save]'); if (s) s.disabled = mv.editor().getValue() === B.text;
    };
    mv.editor().on('changes', () => setTimeout(count, 50)); // MergeView recalcula los cambios después del evento
    [mv.leftOriginal(), mv.editor()].forEach(c => c.refresh());
    count();
  };
  d.onclick = async e => {
    const act = e.target.closest('[data-a]')?.dataset.a;
    if (act === 'x') d.close();
    if (act === 'swap') { d.close(); compareFiles(b, a); }
    if (act === 'prev' || act === 'next') CodeMirror.commands[act === 'next' ? 'goNextDiff' : 'goPrevDiff'](mv.editor());
    if (act === 'save') {
      const texto = mv.editor().getValue();
      try {
        const r = await api('/api/guardar', { ruta: b, texto, codificacion: B.f.codificacion, eol: B.f.eol, mtime: B.f.mtime });
        Object.assign(B, { text: texto }); B.f.mtime = r.mtime;
        const ed = edits.get(b); if (ed) { ed.text = ed.orig = texto; ed.f.mtime = r.mtime; }
        flash(`✓ Guardado ${nameB}` + (r.bak ? ' · respaldo: ' + r.bak.split(/[\\/]/).pop() : ''));
        e.target.disabled = true;
        if (panes.some(p => (p === panes[active] ? cur : p.cur) === b) && cur === b) render();
      } catch (err) { ask('No se guardó', err.message, ['Entendido']); }
    }
  };
  d.onkeydown = e => { // Alt+↑ / Alt+↓ antes que CodeMirror (que los usaría para mover líneas)
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); e.stopPropagation(); d.querySelector(`[data-a=${e.key === 'ArrowDown' ? 'next' : 'prev'}]`).click();
  };
  $('#ffold').checked = LS('desklens.fcmpfold') === '1';
  $('#ffold').onchange = e => { LS('desklens.fcmpfold', e.target.checked ? '1' : ''); build(); };
  d.onclose = () => { d.onkeydown = d.onclick = null; };
  d.showModal();
  build();
}
async function editPath(path) { // abre la pestaña y entra en edición según el tipo
  await openTab(path, true);
  const ext = kind(path).ext;
  if (ext === 'docx') return wordEdit(path);
  if (EDIT_IMG.has(ext)) return imageEdit(path);
  if (ext === 'pdf') return pdfEdit(path);
  const f = await api('/api/abrir?ruta=' + encodeURIComponent(path));
  if (f.texto === null || f.truncado) return flash('Este archivo no se puede editar en DeskLens');
  if (!edits.has(path)) startEdit(path, f);
}

// ---------- imprimir: vista previa con hoja, orientación y márgenes; imágenes ajustables; el PDF va al diálogo de Edge ----------
// Se imprime con window.print(): un #printArea con lo que va al papel y @page con la hoja elegida (lo demás se oculta al imprimir).
const PAPERS = { A4: [210, 297], Carta: [216, 279], Oficio: [216, 330], Legal: [216, 356], A3: [297, 420], A5: [148, 210] };
const MARGINS = [[0, 'Ninguno'], [6, 'Estrechos (6 mm)'], [15, 'Normales (15 mm)'], [25, 'Anchos (25 mm)']];
const canPrint = path => { const e = kind(path).ext; return !(AUD.has(e) || VID.has(e) || FONT.has(e)); };
function printPdf(path) { // el PDF tal cual, con el diálogo de impresión de Edge (páginas, copias…)
  const fr = Object.assign(document.createElement('iframe'), { src: raw(path) });
  fr.style.cssText = 'position:fixed;left:-9999px;width:10px;height:10px;border:0';
  fr.onload = () => setTimeout(() => {
    try { fr.contentWindow.focus(); fr.contentWindow.print(); }
    catch { edgePdf.add(path); openTab(path, true); flash('Imprime con el botón 🖨 del visor de Edge'); }
  }, 400);
  document.body.append(fr); setTimeout(() => fr.remove(), 120000);
  flash('Abriendo la impresión del PDF…');
}
// Código con colores en una tabla de líneas (número | línea): se puede partir en líneas largas sin desalinear los números.
// hljs deja <span> que cruzan saltos de línea: se cierran al final de cada línea y se vuelven a abrir en la siguiente.
function hlLines(text, lang) {
  const html = text.length < 500000 && hljs.getLanguage(lang) ? hljs.highlight(text, { language: lang }).value : esc(text);
  const lines = [], open = []; let line = '';
  for (const part of html.split(/(<span[^>]*>|<\/span>|\n)/)) {
    if (part === '\n') { lines.push(line + '</span>'.repeat(open.length)); line = open.join(''); }
    else { if (part.startsWith('<span')) open.push(part); else if (part === '</span>') open.pop(); line += part; }
  }
  lines.push(line);
  return lines.map(l => /[^]/.test(l.replace(/<[^>]*>/g, '')) ? l : l + ' '); // sin texto visible (p. ej. <span…></span>): un espacio, o la fila se aplasta
}
function codeLines(text, lang) {
  const lines = hlLines(text, lang);
  const t = document.createElement('table'); t.className = 'pcode hljs';
  t.innerHTML = lines.map((l, i) => `<tr><td class="pn">${i + 1}</td><td class="pl">${l || ' '}</td></tr>`).join('');
  return t;
}
async function printContent(type, path, f, text) { // lo que se imprime, una vez; la vista previa y el papel usan copias
  const box = document.createElement('div'), k = kind(path), dir = path.replace(/[\\/][^\\/]*$/, '');
  if (type === 'img') { const img = new Image(); img.src = raw(path) + '?v=' + Date.now(); await img.decode().catch(() => {}); box.append(img); return box; }
  if (type === 'docx') { await docxView(box, f); return box; }
  if (MD.has(k.ext)) box.append(page(DOMPurify.sanitize(marked.parse(text)), dir));
  else if (HTML.has(k.ext)) box.append(page(DOMPurify.sanitize(text), dir)); // sin scripts
  else if (k.ext in TABLE) tableView(box, text, TABLE[k.ext]);
  else if (k.ext === 'ipynb') notebookView(box, text, dir);
  else box.append(codeLines(text, k.lang));
  return box;
}
// Imprimir: PDF con el diálogo del navegador; el resto se maqueta en una página aparte (texto, código con
// colores, Markdown, Word con su aspecto o imagen) con papel, orientación, márgenes y cómo encajar.
async function printDialog(path) {
  const name = path.split(/[\\/]/).pop(), k = kind(path);
  if (!canPrint(path)) return ask('Imprimir', `«${name}» no se puede imprimir desde DeskLens.`, ['Entendido']);
  if (k.ext === 'pdf') return printPdf(path);
  const ed = edits.get(path), type = IMG.has(k.ext) ? 'img' : k.ext === 'docx' ? 'docx' : 'text';
  let f = ed?.f;
  if (type !== 'img' && !f) { try { f = await api('/api/abrir?ruta=' + encodeURIComponent(path)); } catch (e) { return ask('Imprimir', e.message, ['Entendido']); } }
  if (type === 'text' && f.texto == null) return ask('Imprimir', `«${name}» no es un documento que DeskLens sepa mostrar, así que no se puede imprimir.`, ['Entendido']);
  const content = await printContent(type, path, f, ed ? ed.text : f?.texto); // en edición: lo que hay en el editor
  let st = { paper: 'A4', orient: 'v', margin: 15, fit: 'ajustar', mm: 120, center: true, nums: true, wrap: true };
  try { Object.assign(st, JSON.parse(LS('desklens.print') || '{}')); } catch {}
  // la hoja: tamaño, márgenes (el Word trae los suyos) y el contenido colocado según los ajustes
  const sheet = () => {
    const [a, b] = PAPERS[st.paper] || PAPERS.A4, [pw, ph] = st.orient === 'h' ? [b, a] : [a, b];
    const m = type === 'docx' ? 0 : st.margin, W = pw - 2 * m, H = ph - 2 * m - 0.5; // 0,5 mm: que no salte a otra hoja
    const wrap = document.createElement('div');
    wrap.className = `pdoc p${type}${st.nums ? '' : ' nonums'}${st.wrap ? ' wrap' : ''}`;
    wrap.append(...content.cloneNode(true).childNodes);
    if (type === 'img') {
      const img = wrap.querySelector('img'), nat = content.querySelector('img').naturalWidth;
      wrap.style.cssText = `width:${W}mm;height:${H}mm;display:flex;overflow:hidden;` + (st.center ? 'align-items:center;justify-content:center' : '');
      img.style.cssText = { ajustar: `max-width:${W}mm;max-height:${H}mm`, llenar: `width:${W}mm;height:${H}mm;object-fit:cover`,
        real: `width:${nat}px;flex:none`, mm: `width:${st.mm}mm;flex:none` }[st.fit];
    } else if (type === 'text') wrap.style.width = W + 'mm';
    return { wrap, pw, ph, m };
  };
  const d = $('#dlg');
  d.className = 'prt'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<header><b>Imprimir · ${esc(name)}</b><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="prbody"><form class="pset">
      <h4>Hoja</h4>
      <label>Tamaño <select name="paper">${Object.entries(PAPERS).map(([n, [a, b]]) => `<option value="${n}">${n} · ${a}×${b} mm</option>`).join('')}</select></label>
      <div class="pseg" role="radiogroup" aria-label="Orientación"><label><input type="radio" name="orient" value="v"> ▯ Vertical</label><label><input type="radio" name="orient" value="h"> ▭ Horizontal</label></div>
      ${type === 'docx' ? '<p class="ok">Márgenes: los del propio Word.</p>' : `<label>Márgenes <select name="margin">${MARGINS.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label>`}
      ${type === 'img' ? `<h4>Imagen</h4>
        <label class="pr"><input type="radio" name="fit" value="ajustar"> Ajustar a la hoja</label>
        <label class="pr"><input type="radio" name="fit" value="llenar"> Llenar la hoja (recorta lo que sobre)</label>
        <label class="pr"><input type="radio" name="fit" value="real"> Tamaño real (${content.querySelector('img').naturalWidth}×${content.querySelector('img').naturalHeight} px)</label>
        <label class="pr"><input type="radio" name="fit" value="mm"> Ancho <input type="number" name="mm" min="10" max="1000" step="5"> mm <span class="ok">(el alto sigue la proporción)</span></label>
        <label class="pr"><input type="checkbox" name="center"> Centrar en la hoja</label>` : ''}
      ${type === 'text' && !(MD.has(k.ext) || HTML.has(k.ext) || k.ext in TABLE || k.ext === 'ipynb') ? `<h4>Código</h4>
        <label class="pr"><input type="checkbox" name="nums"> Números de línea</label>
        <label class="pr"><input type="checkbox" name="wrap"> Partir las líneas largas</label>` : ''}
      ${ed && isDirty(ed) ? '<p class="ok">Se imprime lo que hay en el editor (aún sin guardar).</p>' : ''}
    </form><div class="ppreview"><div class="pholder"></div><p class="ok pinfo"></p></div></div>
    <footer><span class="ok">Se recuerda lo último elegido</span><div class="exp-actions"><button data-x>Cancelar</button><button class="primary" data-go>🖨 Imprimir</button></div></footer>`;
  const F = d.querySelector('form');
  for (const [n, v] of Object.entries(st)) { const els = F.elements[n]; if (!els) continue;
    if (els instanceof RadioNodeList) els.value = v; else if (els.type === 'checkbox') els.checked = v; else els.value = v; }
  const preview = () => {
    const { wrap, pw, ph, m } = sheet(), P = d.querySelector('.ppreview'), mm = 96 / 25.4;
    const s = Math.min((P.clientWidth - 40) / (pw * mm), (P.clientHeight - 56) / (ph * mm));
    const sh = document.createElement('div'); sh.className = 'psheet';
    sh.style.cssText = `width:${pw}mm;height:${ph}mm;padding:${m}mm;transform:scale(${s})`;
    sh.append(wrap);
    const H = d.querySelector('.pholder'); H.style.cssText = `width:${pw * mm * s}px;height:${ph * mm * s}px`; H.replaceChildren(sh);
    d.querySelector('.pinfo').textContent = `${st.paper} ${st.orient === 'h' ? 'horizontal' : 'vertical'} · ${pw}×${ph} mm` +
      (type === 'docx' ? '' : ` · márgenes ${m} mm`) + (type === 'img' ? '' : ' · se ve la primera hoja');
  };
  F.oninput = F.onchange = () => {
    const v = n => F.elements[n];
    st = { ...st, paper: v('paper').value, orient: v('orient').value, ...(v('margin') && { margin: +v('margin').value }),
      ...(v('fit') && { fit: v('fit').value, mm: +v('mm').value || 120, center: v('center').checked }),
      ...(v('nums') && { nums: v('nums').checked, wrap: v('wrap').checked }) };
    LS('desklens.print', JSON.stringify(st)); preview();
  };
  d.querySelectorAll('[data-x]').forEach(b => b.onclick = () => d.close());
  d.querySelector('[data-go]').onclick = async () => {
    const { wrap, pw, ph, m } = sheet(), pa = Object.assign(document.createElement('div'), { id: 'printArea' });
    const css = Object.assign(document.createElement('style'), { textContent: `@page{size:${pw}mm ${ph}mm;margin:${m}mm}` });
    pa.append(wrap); document.head.append(css); document.body.append(pa); d.close();
    await Promise.all([...pa.querySelectorAll('img')].map(i => i.complete ? 0 : new Promise(r => i.onload = i.onerror = r)));
    const done = () => { pa.remove(); css.remove(); removeEventListener('afterprint', done); };
    addEventListener('afterprint', done);
    window.print();
  };
  d.showModal(); preview();
}

