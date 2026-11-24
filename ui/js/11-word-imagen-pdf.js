// ---------- editar un Word a mano: texto y formato básico sobre la vista; se guarda como cambios por párrafo ----------
// Cada <p> del visor se empareja con su w:p del archivo (mismo texto, en orden); los que no casan (encabezados,
// tabulaciones, campos) quedan de solo lectura. Al guardar, el texto cambiado y los B/I/U/color van a /api/docx.
let wedit = null; // { path, mtime, node (paso del historial que se ve; null = el archivo), ps: [{ el, i, base }], dirty }
const WCOLORS = [['Rojo', 'FF0000'], ['Azul', '0070C0'], ['Verde', '00B050'], ['Naranja', 'FFA500'], ['Morado', '7030A0'], ['Negro', '000000']];
function wordEdit(path) { pinTab(path); wedit = { path, node: null, fresh: true, dirty: false }; render(); }
// empareja cada <p> del visor con su w:p (mismo texto, en orden); los que no casan quedan fuera
async function docxMap(box, path, node) {
  const { parrafos, mtime } = node ? { parrafos: await api(`/api/hist/parrafos?ruta=${encodeURIComponent(path)}&id=${node}`) }
    : await api('/api/docx/parrafos?ruta=' + encodeURIComponent(path)), ps = [], fuera = [];
  let j = 0;
  for (const el of box.querySelectorAll('section.docx p')) {
    if (el.closest('header, footer')) continue;
    const t = el.textContent.normalize('NFC');
    let k = -1;
    for (let x = j; x < Math.min(parrafos.length, j + (t ? 8 : 1)); x++) if (parrafos[x] === t) { k = x; break; }
    if (k < 0) { fuera.push(el); continue; }
    j = k + 1;
    ps.push({ el, i: k, base: t });
  }
  return { ps, fuera, mtime };
}
// Convierte los párrafos emparejados en editables (contentEditable) y conecta: historial (un paso tras
// cada pausa), Enter bloqueado (párrafos nuevos → IA), pegar solo texto y Ctrl+B/I/U.
async function wordEditable(box, path) {
  const { ps, fuera, mtime } = await docxMap(box, path, wedit.node);
  Object.assign(wedit, { ps }, wedit.node ? {} : { mtime });
  const h = await histUse(path, async id => { // ↶ ↷: se vuelve a dibujar el Word de ese paso
    const hh = hists.get(path);
    Object.assign(wedit, { node: id, dirty: id !== hh.disco, saved: false }); render();
  }, wedit.fresh);
  wedit.fresh = false; h.flush = wordStep;
  for (const el of fuera) { el.classList.add('wro'); el.title = 'Este párrafo no se puede editar aquí (pídeselo a la IA)'; }
  for (const { el } of ps) { el.contentEditable = 'true'; el.spellcheck = true; el.classList.add('wed'); }
  box.classList.add('wediting');
  box.addEventListener('input', () => { wordDirty(); clearTimeout(wedit.t); wedit.t = setTimeout(wordStep, (AJ.historial_pausa_seg || 2) * 1000); });
  box.addEventListener('keydown', e => {
    const key = e.ctrlKey && !e.altKey && { b: 'negrita', i: 'cursiva', u: 'subrayado' }[e.key.toLowerCase()];
    if (e.key === 'Enter') { e.preventDefault(); flash('Párrafos nuevos: pídeselo a la IA'); }
    if (key) { e.preventDefault(); e.stopPropagation(); wordFormat(key); } // Ctrl+B aquí es negrita, no la barra lateral
  });
  box.addEventListener('paste', e => { // solo texto, en una línea
    e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' '));
  });
  if (!wedit.ps.length) flash('Ningún párrafo de este Word se puede editar aquí');
}
function wordFlush() { // el texto tecleado → cambios {parrafo, desde, buscar, reemplazar}
  const ops = [];
  for (const p of wedit.ps) {
    const now = p.el.textContent.normalize('NFC'), old = p.base;
    if (now === old) continue;
    if (!old) ops.push({ parrafo: p.i, agregar: now });
    else {
      let a = 0, s = 0;
      while (a < old.length && a < now.length && old[a] === now[a]) a++;
      while (s < old.length - a && s < now.length - a && old[old.length - 1 - s] === now[now.length - 1 - s]) s++;
      if (a + s === old.length) a ? a-- : s--; // solo se añadió texto: se incluye un carácter vecino para poder buscarlo
      ops.push({ parrafo: p.i, desde: a, buscar: old.slice(a, old.length - s), reemplazar: now.slice(a, now.length - s) });
    }
    p.base = now;
  }
  return ops;
}
// lo escrito desde el último paso → un paso del historial
function wordStep() {
  if (!wedit) return Promise.resolve();
  clearTimeout(wedit.t);
  const path = wedit.path, ops = wordFlush();
  if (!ops.length) return hists.get(path)?.cola || Promise.resolve();
  const p = wedit.ps.find(x => x.i === ops[0].parrafo), t = p ? p.base.trim().slice(0, 50) : '';
  return histStep(path, `✎ Texto${t ? ': ' + t : ''}`, b64txt(JSON.stringify(ops)));
}
// Negrita, cursiva, subrayado o color sobre la selección (dentro de un párrafo): se ve al momento con
// execCommand y queda como paso del historial {parrafo, desde, buscar, …} que el servidor aplica al guardar.
function wordFormat(key, color) {
  const s = getSelection();
  if (!s.rangeCount || s.isCollapsed) return flash('Selecciona primero el texto');
  const r = s.getRangeAt(0), p = wedit?.ps.find(x => x.el.contains(r.startContainer));
  if (!p || !p.el.contains(r.endContainer)) return flash('Selecciona texto dentro de un mismo párrafo');
  wordStep();
  const pre = document.createRange(); pre.setStart(p.el, 0); pre.setEnd(r.startContainer, r.startOffset);
  const cmd = { negrita: 'bold', cursiva: 'italic', subrayado: 'underline', color: 'foreColor' }[key];
  const op = { parrafo: p.i, desde: pre.toString().normalize('NFC').length, buscar: r.toString().normalize('NFC') };
  op[key] = color ?? !document.queryCommandState(cmd);
  const nom = { negrita: '𝐁 Negrita', cursiva: '𝐼 Cursiva', subrayado: 'U̲ Subrayado', color: '🎨 Color' }[key];
  histStep(wedit.path, `${nom}${typeof op[key] === 'boolean' && !op[key] ? ' (quitar)' : ''}${color ? ' ' + (WCOLORS.find(c => c[1] === color)?.[0] || color) : ''}: «${op.buscar.slice(0, 40)}»`,
    b64txt(JSON.stringify([op])));
  document.execCommand('styleWithCSS', false, true); document.execCommand(cmd, false, color && '#' + color); // se ve al momento
  wordDirty();
}
function wordDirty() { // el botón dice siempre en qué estado está el Word
  wedit.dirty = true; wedit.saved = false;
  const b = $('#wsave'); if (b) Object.assign(b, { disabled: false, textContent: 'Guardar ●' });
}
// Soltar una imagen (del árbol, una pestaña, el visor o Windows) sobre un párrafo: va antes o después según la mitad
function docxDrop(box, path) {
  const target = e => e.target.closest?.('section.docx p:not(header p):not(footer p)');
  const mark = (p, after) => { box.querySelectorAll('.pdrop-a,.pdrop-d').forEach(x => x.classList.remove('pdrop-a', 'pdrop-d')); p?.classList.add(after ? 'pdrop-d' : 'pdrop-a'); };
  const half = (p, e) => { const r = p.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
  const skip = e => fromOutside(e) && wedit?.path !== path; // desde fuera solo se inserta en edición; si no, se abre en pestaña
  box.addEventListener('dragover', e => {
    const p = target(e); if (!p || skip(e)) return;
    e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; mark(p, half(p, e));
  });
  box.addEventListener('dragleave', e => { if (!box.contains(e.relatedTarget)) mark(null); });
  box.addEventListener('drop', async e => {
    const p = target(e); mark(null);
    if (skip(e)) return; // sigue hasta document.ondrop: se abre en pestaña
    e.preventDefault(); e.stopPropagation();
    if (!p) return flash('Suelta la imagen sobre un párrafo del documento');
    const uri = e.dataTransfer.getData('text/uri-list'), own = uri.match(/^https?:\/\/[^/]+\/raw\/(.+)$/);
    const ruta = e.dataTransfer.getData('text/desklens-path') || (own ? rawPath(own[1]) : '');
    const file = !ruta && e.dataTransfer.files[0], nombre = ruta ? ruta.split(/[\\/]/).pop() : file?.name || '';
    if (!/\.(png|jpe?g|gif|bmp)$/i.test(nombre)) return ask('Insertar imagen', nombre
      ? `«${nombre}» no es una imagen que Word admita: suelta un .png, .jpg, .gif o .bmp.` : 'Suelta un archivo de imagen (.png, .jpg, .gif o .bmp).', ['Entendido']);
    const op = { imagen: ruta || nombre, posicion: half(p, e) ? 'despues' : 'antes', buscar: '' };
    if (file) op.datos = await b64(file);
    if (wedit?.path === path) { // editando: la imagen es un paso más (se guarda con Guardar)
      const w = wedit.ps.find(x => x.el === p);
      if (!w) return ask('Insertar imagen', 'Ese párrafo no se puede usar aquí: suéltala sobre otro.', ['Entendido']);
      await wordStep();
      const id = await histStep(path, `🖼 Imagen ${op.posicion === 'antes' ? 'antes de' : 'después de'} «${w.base.trim().slice(0, 30)}»: ${nombre}`,
        b64txt(JSON.stringify([{ ...op, parrafo: w.i }])));
      if (id) { wordDirty(); hists.get(path).restore(id); }
      return;
    }
    const { ps, mtime } = await docxMap(box, path), w = ps.find(x => x.el === p);
    if (!w) return ask('Insertar imagen', 'Ese párrafo no se puede usar aquí: suéltala sobre otro.', ['Entendido']);
    await applyDocx(path, [{ ...op, parrafo: w.i }], mtime);
  });
}
// Guardar = escribir en el archivo el Word del paso actual del historial (aunque sea uno de antes de otro guardado)
async function wordSave() {
  const path = wedit.path;
  await wordStep();
  const h = hists.get(path);
  if (!h?.actual || h.actual === h.disco) return flash('No hay cambios');
  try {
    const r = await api('/api/hist/escribir', { ruta: path, id: h.actual, mtime: wedit.mtime });
    Object.assign(h, { nodos: r.nodos, disco: r.disco });
    Object.assign(wedit, { node: null, mtime: r.mtime, dirty: false, saved: true, last: r.deshacer });
    textCache.delete(path); histBar(); render();
    flash('✓ Guardado en el Word' + (r.bak ? ' · respaldo: ' + r.bak.split(/[\\/]/).pop() : ''));
  } catch (e) { ask('No se guardó', e.message, ['Entendido']); }
}
async function wordLeave() {
  if (wedit && await askUnsaved(wedit.path)) { wedit = null; render(); }
}
// ---------- editar una imagen: cada paso es un lienzo nuevo y queda en el historial (PNG + brillo y contraste) ----------
const EDIT_IMG = set('png jpg jpeg webp');
let iedit = null; // { path, mtime, cv, b, c, dirty, saved, last }
function imageEdit(path) { pinTab(path); iedit = { path, fresh: true, b: 100, c: 100, dirty: false }; render(); }
// Editor de imagen: barra (girar, voltear, recortar, ancho, brillo, contraste) y el lienzo. Cada cambio es
// un lienzo nuevo y un paso del historial (PNG + brillo y contraste); brillo y contraste se aplican al guardar.
async function imageEditView(V, f) {
  const s = curSeq();
  if (!iedit.cv) { // primera vez: la imagen del disco en un lienzo
    const img = new Image(); img.src = raw(f.ruta) + '?v=' + f.mtime;
    try { await img.decode(); } catch { iedit = null; return ask('Editar imagen', 'No se pudo abrir la imagen.', ['Entendido']); }
    iedit.cv = canvasOf(img, img.naturalWidth, img.naturalHeight); iedit.mtime = f.mtime;
  }
  await histUse(f.ruta, async id => { // ↶ ↷: la imagen de ese paso con su brillo y contraste
    const img = new Image(); img.src = histUrl(f.ruta, id);
    await img.decode();
    const n = histNode(hists.get(f.ruta), id);
    Object.assign(iedit, { cv: canvasOf(img, img.naturalWidth, img.naturalHeight), b: n?.b ?? 100, c: n?.c ?? 100,
      dirty: id !== hists.get(f.ruta).disco, saved: false });
    render();
  }, iedit.fresh);
  iedit.fresh = false;
  if (!live(s)) return;
  V.insertAdjacentHTML('beforeend', `<div class="iedit"><div class="itools">
    <button data-a="l" title="Girar a la izquierda">⟲</button><button data-a="r" title="Girar a la derecha">⟳</button>
    <button data-a="h" title="Voltear horizontal">↔</button><button data-a="v" title="Voltear vertical">↕</button>
    <button data-a="crop" title="Recortar: arrastra sobre la imagen">✂ Recortar</button>
    <label title="Ancho en píxeles (el alto se ajusta solo)">Ancho <input type="number" min="1" id="iw"> px</label>
    <label>☀ <input type="range" min="0" max="200" id="ib"></label><label>◐ <input type="range" min="0" max="200" id="ic"></label>
    <span class="ok" id="iinfo"></span></div>
    <div class="istage"><div class="iwrap"></div></div></div>`);
  const T = V.querySelector('.itools'), W = V.querySelector('.iwrap');
  const show = () => {
    W.innerHTML = ''; W.append(iedit.cv);
    iedit.cv.style.filter = `brightness(${iedit.b}%) contrast(${iedit.c}%)`;
    $('#iw').value = iedit.cv.width; $('#ib').value = iedit.b; $('#ic').value = iedit.c;
    $('#iinfo').textContent = `${iedit.cv.width} × ${iedit.cv.height} px`;
  };
  const record = desc => histStep(iedit.path, desc, iedit.cv.toDataURL('image/png').split(',')[1], { b: iedit.b, c: iedit.c });
  const step = (cv, desc) => { iedit.cv = cv; imageDirty(); show(); record(desc); };
  const turn = (w, h, fn) => { const cv = canvasOf(null, w, h), g = cv.getContext('2d'); fn(g); g.drawImage(iedit.cv, 0, 0); return cv; };
  T.onclick = e => {
    const a = e.target.dataset?.a, { width: w, height: h } = iedit.cv;
    if (a === 'l') step(turn(h, w, g => { g.translate(0, w); g.rotate(-Math.PI / 2); }), '⟲ Girar a la izquierda');
    if (a === 'r') step(turn(h, w, g => { g.translate(h, 0); g.rotate(Math.PI / 2); }), '⟳ Girar a la derecha');
    if (a === 'h') step(turn(w, h, g => { g.translate(w, 0); g.scale(-1, 1); }), '↔ Voltear horizontal');
    if (a === 'v') step(turn(w, h, g => { g.translate(0, h); g.scale(1, -1); }), '↕ Voltear vertical');
    if (a === 'crop') cropMode(W, rect => step(canvasOf(iedit.cv, rect.w, rect.h, rect), `✂ Recortar a ${rect.w} × ${rect.h} px`));
  };
  $('#iw').onchange = e => {
    const nw = Math.round(+e.target.value), { width: w, height: h } = iedit.cv;
    if (!(nw >= 1 && nw <= 20000)) return show();
    const nh = Math.max(1, Math.round(h * nw / w));
    if (nw !== w) step(canvasOf(iedit.cv, nw, nh), `⤢ Tamaño ${w} × ${h} → ${nw} × ${nh} px`);
  };
  // brillo y contraste: se ve al mover; el paso se guarda al soltar
  $('#ib').oninput = e => { iedit.b = +e.target.value; imageDirty(); show(); };
  $('#ic').oninput = e => { iedit.c = +e.target.value; imageDirty(); show(); };
  $('#ib').onchange = () => record(`☀ Brillo ${iedit.b} %`); $('#ic').onchange = () => record(`◐ Contraste ${iedit.c} %`);
  $('#ib').ondblclick = () => { iedit.b = 100; show(); record('☀ Brillo 100 %'); }; $('#ic').ondblclick = () => { iedit.c = 100; show(); record('◐ Contraste 100 %'); };
  show();
}
// lienzo con src (imagen o lienzo) dibujado a w×h; crop: {x, y, w, h} de src que se toma
function canvasOf(src, w, h, crop) {
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h });
  if (src) {
    const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high';
    crop ? g.drawImage(src, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h) : g.drawImage(src, 0, 0, w, h);
  }
  return cv;
}
// Recortar: se arrastra un rectángulo sobre el lienzo (en píxeles reales de la imagen) y ✓ lo aplica.
function cropMode(W, done) {
  const cv = iedit.cv, box = Object.assign(document.createElement('div'), { className: 'icrop' });
  const bar = Object.assign(document.createElement('div'), { className: 'icropbar', innerHTML: '<span>Arrastra para elegir la zona · </span>' });
  let r = null;
  const end = () => { box.remove(); bar.remove(); cv.onpointerdown = cv.onpointermove = null; };
  const ok = button('✓ Recortar', () => { if (r && r.w > 1 && r.h > 1) { end(); done(r); } else flash('Arrastra primero sobre la imagen'); });
  const no = button('Cancelar', end);
  ok.className = 'primary small'; no.className = 'small'; bar.append(ok, no);
  W.append(box); W.closest('.iedit').querySelector('.itools').after(bar);
  cv.onpointerdown = e => {
    const k = cv.width / cv.getBoundingClientRect().width, o = cv.getBoundingClientRect();
    const x0 = (e.clientX - o.left) * k, y0 = (e.clientY - o.top) * k;
    cv.setPointerCapture(e.pointerId);
    cv.onpointermove = m => {
      const x1 = Math.min(cv.width, Math.max(0, (m.clientX - o.left) * k)), y1 = Math.min(cv.height, Math.max(0, (m.clientY - o.top) * k));
      r = { x: Math.round(Math.min(x0, x1)), y: Math.round(Math.min(y0, y1)), w: Math.round(Math.abs(x1 - x0)), h: Math.round(Math.abs(y1 - y0)) };
      Object.assign(box.style, { left: r.x / k + 'px', top: r.y / k + 'px', width: r.w / k + 'px', height: r.h / k + 'px', display: 'block' });
      bar.firstChild.textContent = `${r.w} × ${r.h} px · `;
    };
    cv.onpointerup = () => { cv.onpointermove = null; };
  };
}
function imageDirty() {
  iedit.dirty = true; iedit.saved = false;
  const b = $('#isave'); if (b) Object.assign(b, { disabled: false, textContent: 'Guardar ●' });
}
// Guarda la imagen en su formato con brillo y contraste aplicados (JPEG sobre fondo blanco) y marca el paso como guardado.
async function imageSave() {
  if (!iedit?.dirty) return flash('No hay cambios');
  const ext = kind(iedit.path).ext, type = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  const out = canvasOf(null, iedit.cv.width, iedit.cv.height), g = out.getContext('2d');
  if (type === 'image/jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, out.width, out.height); } // JPEG no tiene transparencia
  g.filter = `brightness(${iedit.b}%) contrast(${iedit.c}%)`; g.drawImage(iedit.cv, 0, 0);
  try {
    const blob = await new Promise(ok => out.toBlob(ok, type, .92));
    const r = await api('/api/binario', { ruta: iedit.path, datos: await b64(blob), mtime: iedit.mtime });
    // lo guardado pasa a ser el punto de partida (brillo y contraste ya van dentro)
    Object.assign(iedit, { cv: out, b: 100, c: 100, dirty: false, saved: true, last: r.deshacer, mtime: r.mtime });
    await histSaved(iedit.path); // 💾 en el historial
    textCache.delete(iedit.path); render();
    flash('✓ Imagen guardada' + (r.bak ? ' · respaldo: ' + r.bak.split(/[\\/]/).pop() : ''));
  } catch (e) { ask('No se guardó', e.message, ['Entendido']); }
}
// ---------- visor de PDF propio (pdf.js): DeskLens sabe en qué página estás; el visor de Edge no lo dice ----------
const edgePdf = new Set(); // PDFs que se ven con el visor de Edge (⋮), hasta cerrar DeskLens
let pdfAtMap = null;
function pdfAt(path, n) { // última página vista de cada PDF (se recuerda entre sesiones)
  pdfAtMap ||= (() => { try { return JSON.parse(LS('desklens.pdfpag') || '{}'); } catch { return {}; } })();
  if (n === undefined) return pdfAtMap[path] || 1;
  if (pdfAtMap[path] !== n) { pdfAtMap[path] = n; LS('desklens.pdfpag', JSON.stringify(pdfAtMap)); if (path === cur) iaRefresh(); } // la IA recibe la página que se ve
}
// Página que se ve (la que ocupa el centro de la vista): búsqueda binaria, sirve con miles
function pdfTrack(V, getEls, path, onPage) { // getEls: las páginas cambian con el zoom o al mover páginas
  let busy = false;
  V.onscroll = () => busy || (busy = true, requestAnimationFrame(() => {
    busy = false;
    if (V.dataset.jump) return delete V.dataset.jump; // el salto de «ir a la página» ya dejó la página puesta
    const els = getEls(), lim = V.getBoundingClientRect().top + V.clientHeight / 2;
    let lo = 0, hi = els.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; els[m].getBoundingClientRect().top <= lim ? lo = m : hi = m - 1; }
    pdfAt(path, lo + 1); onPage?.(lo + 1);
  }));
}
// Dibuja solo las páginas cercanas y suelta las lejanas (un PDF de 1.000 páginas no agota la memoria)
function pdfLazy(V, draw, undraw) {
  const near = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && !e.target.dataset.done && draw(e.target)), { root: V, rootMargin: '800px' });
  const far = new IntersectionObserver(es => es.forEach(e => !e.isIntersecting && e.target.dataset.done && undraw(e.target)), { root: V, rootMargin: '4000px' });
  return { watch: el => { near.observe(el); far.observe(el); }, stop: () => { near.disconnect(); far.disconnect(); } };
}
const pdfCanvas = async (page, vp) => {
  const dpr = devicePixelRatio || 1, cv = Object.assign(document.createElement('canvas'), { width: Math.round(vp.width * dpr), height: Math.round(vp.height * dpr) });
  await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
  return cv;
};
let pdfCtl = null; // el PDF en lectura de la pestaña actual: teclas AvPág/RePág/Inicio/Fin y Ctrl + / −
const PDF_ZOOMS = [50, 75, 90, 100, 110, 125, 150, 200];
// Visor de PDF propio (pdf.js): páginas perezosas, capa de texto seleccionable, miniaturas, zoom, ir a
// página y buscar; recuerda la página de cada PDF. Sin pdf.js (sin internet), el visor de Edge.
async function pdfReadView(V, f) {
  const s = curSeq(), path = f.ruta;
  let doc;
  try { doc = await (await loadPdfJs()).getDocument(raw(f.ruta) + '?v=' + f.mtime).promise; }
  catch (e) { // sin internet o PDF raro: el visor de Edge
    if (live(s)) { V.className = 'flush'; V.append(frame(raw(f.ruta) + '#page=' + pdfAt(path))); flash('Visor de Edge: ' + (e.message || e)); }
    return;
  }
  if (!live(s)) return doc.destroy();
  const N = doc.numPages;
  V.className = 'flush';
  // ◧ | ‹ pág › | − zoom + ↔ ▯ | ⟲ | 🔍
  V.insertAdjacentHTML('beforeend', `<div class="pedit pread"><div class="itools">
    <button data-a="thumbs" title="Miniaturas de las páginas">◧</button><i class="sep"></i>
    <button data-a="prev" title="Página anterior (RePág)">‹</button>
    <label title="Ir a la página"><input type="number" id="rpg" min="1" max="${N}"> / ${N}</label>
    <button data-a="next" title="Página siguiente (AvPág)">›</button><i class="sep"></i>
    <button data-a="zo" title="Alejar (Ctrl −)">−</button><select id="rzoom" title="Zoom (Ctrl + rueda)"></select><button data-a="zi" title="Acercar (Ctrl +)">+</button>
    <button data-a="fit" title="Ajustar al ancho">↔ Ancho</button><button data-a="page" title="Ver la página entera">▯ Página</button><i class="sep"></i>
    <button data-a="rot" title="Girar la vista (el archivo no cambia)">⟲</button></div>
    <div class="pwrap"><nav class="pthumbs" hidden></nav><div class="ppages"></div></div></div>`);
  const T = V.querySelector('.itools'), P = V.querySelector('.ppages'), TH = V.querySelector('.pthumbs');
  const first = await doc.getPage(1);
  let zoom = +(LS('desklens.pdfzoom') || 1), rot = 0, els = [], lazy = null, thumbs = [], tlazy = null;
  const vpOf = (page, scale) => page.getViewport({ scale, rotation: (page.rotate + rot) % 360 });
  const baseW = () => Math.min(1000, P.clientWidth - 32);
  const goTo = n => { n = Math.min(N, Math.max(1, n | 0)); V.dataset.jump = 1; els[n - 1]?.scrollIntoView({ block: 'start' }); pdfAt(path, n); onPage(n); };
  const onPage = n => {
    if (document.activeElement !== $('#rpg')) $('#rpg').value = n;
    TH.querySelector('.cur')?.classList.remove('cur');
    const t = thumbs[n - 1]; if (t) { t.classList.add('cur'); if (!TH.hidden) t.scrollIntoView({ block: 'nearest' }); }
  };
  // ---- búsqueda: se cuenta en todas las páginas; se marca en las que están dibujadas ----
  const raws = new Map(), layers = new Map(); // n → texto de la página tal como lo deja la capa de texto · n → rangos marcados
  let hits = [], want = null, cre = null, cst = null;
  const pageRaw = async n => {
    if (!raws.has(n)) raws.set(n, (await (await doc.getPage(n)).getTextContent()).items.map(i => i.str + (i.hasEOL ? '\n' : '')).join(''));
    return raws.get(n);
  };
  const hlAll = () => hlSet('fall', [...layers.values()].flat());
  const markLayer = (n, tl) => {
    if (!cre) return;
    layers.set(n, domHits(tl, cre, cst)); hlAll();
    if (want?.[0] === n) { const r = layers.get(n)[want[1]] || layers.get(n)[0]; want = null; if (r) { hlSet('fcur', [r]); scrollToRange(r, V); } }
  };
  const provider = {
    async search(re, st, seq) {
      cre = re; cst = st; hits = [];
      for (let n = 1; n <= N; n++) {
        if (seq !== findSeq) return 0;
        if (n % 20 === 0) $('#fcount').textContent = `Buscando… ${n}/${N}`;
        const k = findIn(await pageRaw(n), re, st).length;
        for (let j = 0; j < k && hits.length < FIND_MAX; j++) hits.push([n, j]);
      }
      layers.clear(); els.forEach(el => { const tl = el.querySelector('.textLayer'); if (tl) markLayer(+el.dataset.n, tl); });
      return hits.length;
    },
    near() { const at = pdfAt(path), i = hits.findIndex(h => h[0] >= at); return Math.max(i, 0); },
    show(i) {
      const [n, j] = hits[i], r = layers.get(n)?.[j];
      if (r) { hlSet('fcur', [r]); scrollToRange(r, V); pdfAt(path, n); onPage(n); }
      else { want = [n, j]; goTo(n); }
    },
    clear() { cre = null; hits = []; layers.clear(); hlSet('fall'); hlSet('fcur'); }
  };
  // ---- páginas ----
  function layout() {
    const at = pdfAt(path), W = baseW() * zoom, v1 = vpOf(first, 1);
    lazy?.stop(); P.innerHTML = ''; layers.clear();
    const z = Math.round(zoom * 100);
    $('#rzoom').innerHTML = [...new Set([...PDF_ZOOMS, z])].sort((a, b) => a - b).map(p => `<option value="${p}">${p} %</option>`).join('')
      + '<option value="ancho">Ajustar al ancho</option><option value="pagina">Página entera</option>';
    $('#rzoom').value = z;
    els = [...Array(N)].map((_, i) => {
      const el = Object.assign(document.createElement('div'), { className: 'pbody rpage' });
      el.dataset.n = i + 1; Object.assign(el.style, { width: W + 'px', height: Math.round(W * v1.height / v1.width) + 'px' });
      return el;
    });
    P.append(...els);
    lazy = pdfLazy(V, async el => {
      el.dataset.done = 1;
      const page = await doc.getPage(+el.dataset.n), vp = vpOf(page, W / vpOf(page, 1).width);
      Object.assign(el.style, { width: vp.width + 'px', height: vp.height + 'px' });
      const cv = await pdfCanvas(page, vp);
      if (!el.dataset.done) return; // se alejó mientras se dibujaba
      const tl = Object.assign(document.createElement('div'), { className: 'textLayer' }); // texto seleccionable encima
      tl.style.setProperty('--scale-factor', vp.scale);
      el.replaceChildren(cv, tl);
      await pdfjsLib.renderTextLayer({ textContentSource: await page.getTextContent(), container: tl, viewport: vp }).promise;
      markLayer(+el.dataset.n, tl);
    }, el => { delete el.dataset.done; layers.delete(+el.dataset.n); el.replaceChildren(); });
    els.forEach(lazy.watch);
    goTo(at);
  }
  // ---- miniaturas (◧): se dibujan solo las que se ven en la columna ----
  function drawThumbs() {
    tlazy?.stop(); TH.innerHTML = '';
    TH.style.height = V.clientHeight - T.offsetHeight + 'px'; TH.style.top = T.offsetHeight + 'px';
    if (TH.hidden) return;
    const v1 = vpOf(first, 1);
    thumbs = [...Array(N)].map((_, i) => {
      const t = Object.assign(document.createElement('a'), { className: 'pthumb', title: `Página ${i + 1}` });
      t.dataset.n = i + 1; t.innerHTML = `<div style="height:${Math.round(110 * v1.height / v1.width)}px"></div><span>${i + 1}</span>`;
      t.onclick = () => goTo(i + 1);
      return t;
    });
    TH.append(...thumbs);
    tlazy = pdfLazy(TH, async t => {
      t.dataset.done = 1;
      const page = await doc.getPage(+t.dataset.n), cv = await pdfCanvas(page, vpOf(page, 110 / vpOf(page, 1).width));
      if (t.dataset.done) t.firstChild.replaceChildren(cv);
    }, t => { delete t.dataset.done; t.firstChild.replaceChildren(); });
    thumbs.forEach(tlazy.watch);
    onPage(pdfAt(path));
  }
  const setZoom = z => { zoom = Math.min(4, Math.max(.25, Math.round(z * 100) / 100)); LS('desklens.pdfzoom', zoom); layout(); };
  const fitPage = () => { const v1 = vpOf(first, 1); setZoom((V.clientHeight - T.offsetHeight - 36) * v1.width / v1.height / baseW()); };
  const fitWidth = () => setZoom((P.clientWidth - 32) / baseW());
  T.onclick = e => {
    const a = e.target.closest('[data-a]')?.dataset.a, n = pdfAt(path);
    if (a === 'zo') setZoom(zoom - .1); if (a === 'zi') setZoom(zoom + .1); if (a === 'fit') fitWidth(); if (a === 'page') fitPage();
    if (a === 'prev') goTo(n - 1); if (a === 'next') goTo(n + 1);
    if (a === 'rot') { rot = (rot + 270) % 360; layout(); if (!TH.hidden) drawThumbs(); }
    if (a === 'thumbs') { TH.hidden = !TH.hidden; LS('desklens.pdfthumbs', TH.hidden ? '' : '1'); e.target.classList.toggle('on', !TH.hidden); drawThumbs(); layout(); }
  };
  $('#rzoom').onchange = e => { const v = e.target.value; v === 'ancho' ? fitWidth() : v === 'pagina' ? fitPage() : setZoom(v / 100); };
  $('#rpg').onchange = e => goTo(+e.target.value);
  V.onwheel = e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(zoom + (e.deltaY < 0 ? .1 : -.1)); };
  pdfCtl = { goTo, at: () => pdfAt(path), N, zoomBy: d => setZoom(d ? zoom + d : 1) };
  if (LS('desklens.pdfthumbs')) { TH.hidden = false; T.querySelector('[data-a=thumbs]').classList.add('on'); }
  layout(); drawThumbs();
  pdfTrack(V, () => els, path, onPage);
  findAttach(provider);
  // el ancho del lado cambia (dividir, mover el borde, barra lateral): las páginas se recalculan para ese ancho
  let lastW = P.clientWidth;
  const ro = new ResizeObserver(() => {
    if (!P.isConnected) return ro.disconnect(); // la vista se volvió a dibujar
    if (Math.abs(P.clientWidth - lastW) > 24) { lastW = P.clientWidth; requestAnimationFrame(layout); } // al siguiente cuadro: sin bucle de ResizeObserver
  });
  ro.observe(P);
}
addEventListener('keydown', e => { // PDF en lectura: AvPág/RePág/Inicio/Fin por páginas, Ctrl + / − / 0 zoom
  if (!pdfCtl || e.target.closest?.('input, textarea, select, #ia, #panel') || modalOpen() || !$('#exp').hidden) return;
  const go = { PageDown: 1, PageUp: -1 }[e.key], z = e.ctrlKey && { '+': .1, '=': .1, '-': -.1, '0': 0 }[e.key];
  if (go && !e.ctrlKey) { e.preventDefault(); pdfCtl.goTo(pdfCtl.at() + go); }
  else if ((e.key === 'Home' || e.key === 'End') && !e.ctrlKey) { e.preventDefault(); pdfCtl.goTo(e.key === 'Home' ? 1 : pdfCtl.N); }
  else if (z !== false && z !== undefined) { e.preventDefault(); pdfCtl.zoomBy(z); }
});

// ---------- editar un PDF: texto y resaltado encima, girar/mover/borrar páginas; se escribe con pdf-lib al guardar ----------
// Las notas se guardan en coordenadas del PDF (pdf.js las convierte con el viewport, también en páginas giradas).
let pedit = null; // { path, mtime, doc (pdf.js), pages: [{ src, rot }], notes: { src: [nota] }, undo, tool, dirty, saved, last }
let pdfLibReady = null;
const loadPdfLib = () => pdfLibReady ||= new Promise((ok, fail) => {
  const s = Object.assign(document.createElement('script'), { src: 'https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js' });
  s.onload = () => ok(window.PDFLib);
  s.onerror = () => { pdfLibReady = null; fail(new Error('No se pudo cargar pdf-lib (¿sin internet?)')); };
  document.head.append(s);
});
// baseId: paso del historial cuya copia del PDF se está editando (null = el archivo en disco)
function pdfEdit(path) { pinTab(path); pedit = { path, fresh: true, baseId: null, tool: 'texto', color: '000000', size: 12, dirty: false }; render(); }
// después de cada cambio: páginas y notas al historial (pag: la página tocada, para la vista previa)
const pdfStep = (desc, pag) => { pdfDirty(); histStep(pedit.path, desc, b64txt(JSON.stringify({ pages: pedit.pages, notes: pedit.notes })), { pag }); };
function pdfDirty() {
  pedit.dirty = true; pedit.saved = false;
  const b = $('#isave'); if (b) Object.assign(b, { disabled: false, textContent: 'Guardar ●' });
}
// Editor de PDF: texto y resaltado encima de cada página (en coordenadas del PDF), girar, mover y borrar
// páginas. Cada cambio es un paso del historial (JSON de páginas y notas sobre la copia de partida).
async function pdfEditView(V, f) {
  const s = curSeq();
  if (!pedit.doc) {
    try { pedit.doc = await (await loadPdfJs()).getDocument(raw(f.ruta) + '?v=' + f.mtime).promise; }
    catch (e) { pedit = null; return ask('Editar PDF', e.message || 'No se pudo abrir el PDF', ['Entendido']); }
    Object.assign(pedit, { mtime: f.mtime, pages: [...Array(pedit.doc.numPages).keys()].map(src => ({ src, rot: 0 })), notes: {} });
  }
  await histUse(f.ruta, async id => { // ↶ ↷: páginas y notas de ese paso, sobre la copia del PDF de la que partía
    const h = hists.get(f.ruta), n = histNode(h, id);
    let b = n; while (!b.base && b.padre) b = histNode(h, b.padre);
    const st = n.base ? null : JSON.parse(await (await fetch(histUrl(f.ruta, id))).text());
    if (b.id !== pedit.baseId) Object.assign(pedit, { doc: await (await loadPdfJs()).getDocument(histUrl(f.ruta, b.id, 'base')).promise, baseId: b.id });
    Object.assign(pedit, { pages: st?.pages || [...Array(pedit.doc.numPages).keys()].map(src => ({ src, rot: 0 })), notes: st?.notes || {},
      dirty: id !== h.disco, saved: false });
    render();
  }, pedit.fresh);
  pedit.fresh = false;
  if (!live(s)) return;
  V.className = 'flush';
  V.insertAdjacentHTML('beforeend', `<div class="pedit"><div class="itools">
    <label title="Clic en la página para escribir"><input type="radio" name="ptool" value="texto"> T Texto</label>
    <label title="Arrastra sobre la página"><input type="radio" name="ptool" value="resaltar"> ▭ Resaltar</label>
    <select id="pcolor" title="Color del texto">${WCOLORS.map(([n, c]) => `<option value="${c}">${n}</option>`).join('')}</select>
    <select id="psize" title="Tamaño del texto">${[8, 10, 12, 14, 18, 24, 36].map(n => `<option>${n}</option>`).join('')}</select>
    <span class="ok" id="pinfo"></span></div><div class="ppages"></div></div>`);
  const T = V.querySelector('.itools'), P = V.querySelector('.ppages');
  T.querySelector(`[value=${pedit.tool}]`).checked = true;
  $('#pcolor').value = pedit.color; $('#psize').value = pedit.size;
  T.onchange = e => { if (e.target.name === 'ptool') pedit.tool = e.target.value; pedit.color = $('#pcolor').value; pedit.size = +$('#psize').value; };
  let io = null, pels = [];
  const first = await pedit.doc.getPage(1), fit = Math.min(900, V.clientWidth - 48);
  function drawPages() {
    io?.stop(); P.innerHTML = '';
    io = pdfLazy(V, drawPdfPage, el => { delete el.dataset.done; el.querySelector('.pbody').replaceChildren(); });
    const n = pedit.pages.length;
    $('#pinfo').textContent = `${n} página${n === 1 ? '' : 's'}`;
    pedit.pages.forEach((pg, i) => {
      const el = document.createElement('div'); el.className = 'ppage'; el.dataset.i = i;
      const vp = first.getViewport({ scale: 1, rotation: (first.rotate + pg.rot) % 360 }); // tamaño provisional hasta dibujarla
      el.innerHTML = `<div class="phead"><span>Página ${i + 1}${pg.src !== i ? ` <span class="ok">(era la ${pg.src + 1})</span>` : ''}</span><span style="flex:1"></span>
        <button data-a="l" title="Girar a la izquierda">⟲</button><button data-a="r" title="Girar a la derecha">⟳</button>
        <button data-a="up" title="Subir" ${i ? '' : 'disabled'}>↑</button><button data-a="down" title="Bajar" ${i < n - 1 ? '' : 'disabled'}>↓</button>
        <button data-a="del" title="Borrar la página" ${n > 1 ? '' : 'disabled'}>🗑</button></div>
        <div class="pbody" style="width:${fit}px;height:${Math.round(fit * vp.height / vp.width)}px"></div>`;
      el.querySelector('.phead').onclick = e => {
        const a = e.target.dataset?.a; if (!a) return;
        if (a === 'l' || a === 'r') pg.rot = (pg.rot + (a === 'r' ? 90 : 270)) % 360;
        if (a === 'up' || a === 'down') { const j = a === 'up' ? i - 1 : i + 1; [pedit.pages[i], pedit.pages[j]] = [pedit.pages[j], pedit.pages[i]]; }
        if (a === 'del') pedit.pages.splice(i, 1);
        drawPages();
        pdfStep({ l: `⟲ Girar la página ${i + 1}`, r: `⟳ Girar la página ${i + 1}`, up: `↑ Subir la página ${i + 1}`, down: `↓ Bajar la página ${i + 1}`,
          del: `🗑 Borrar la página ${i + 1}` }[a], pg.src);
      };
      P.append(el); io.watch(el);
    });
    pels = [...P.children];
  }
  async function drawPdfPage(el) {
    el.dataset.done = 1;
    const pg = pedit.pages[+el.dataset.i], page = await pedit.doc.getPage(pg.src + 1), rotation = (page.rotate + pg.rot) % 360;
    const vp = page.getViewport({ scale: fit / page.getViewport({ scale: 1, rotation }).width, rotation });
    const body = el.querySelector('.pbody'), dpr = devicePixelRatio || 1;
    const cv = Object.assign(document.createElement('canvas'), { width: Math.round(vp.width * dpr), height: Math.round(vp.height * dpr) });
    Object.assign(body.style, { width: vp.width + 'px', height: vp.height + 'px' });
    await page.render({ canvasContext: cv.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
    const notes = () => pedit.notes[pg.src] ||= [];
    const draw = () => {
      body.innerHTML = ''; body.append(cv);
      notes().forEach((nt, k) => {
        const d = document.createElement('div');
        if (nt.t === 'resaltar') {
          const [x1, y1, x2, y2] = vp.convertToViewportRectangle([nt.x, nt.y, nt.x + nt.w, nt.y + nt.h]);
          Object.assign(d.style, { left: Math.min(x1, x2) + 'px', top: Math.min(y1, y2) + 'px', width: Math.abs(x2 - x1) + 'px', height: Math.abs(y2 - y1) + 'px' });
          d.className = 'pnote phl';
        } else {
          const [x, y] = vp.convertToViewportPoint(nt.x, nt.y);
          Object.assign(d.style, { left: x + 'px', top: y + 'px', fontSize: nt.size * vp.scale + 'px', color: '#' + nt.color });
          d.className = 'pnote ptx'; d.textContent = nt.text;
        }
        const x = Object.assign(document.createElement('b'), { textContent: '✕', title: 'Quitar' });
        x.onpointerdown = e => {
          e.stopPropagation(); notes().splice(k, 1); draw();
          pdfStep(`✕ Quitar ${nt.t === 'resaltar' ? 'resaltado' : `«${nt.text.slice(0, 30)}»`} (pág. ${+el.dataset.i + 1})`, pg.src);
        };
        d.append(x); body.append(d);
      });
    };
    body.onpointerdown = async e => {
      const o = body.getBoundingClientRect(), x0 = e.clientX - o.left, y0 = e.clientY - o.top;
      if (pedit.tool === 'texto') {
        const text = await ask('Añadir texto al PDF', 'Se coloca donde hiciste clic.', ['Añadir', 'Cancelar'], { input: '' });
        if (!text?.trim()) return;
        const [x, y] = vp.convertToPdfPoint(x0, y0);
        notes().push({ t: 'texto', x, y, text: text.trim(), size: pedit.size, color: pedit.color, rot: rotation }); draw();
        return pdfStep(`T «${text.trim().slice(0, 40)}» (pág. ${+el.dataset.i + 1})`, pg.src);
      }
      const box = Object.assign(document.createElement('div'), { className: 'pnote phl' }); body.append(box);
      body.setPointerCapture(e.pointerId);
      let x1 = x0, y1 = y0;
      body.onpointermove = m => {
        x1 = Math.min(o.width, Math.max(0, m.clientX - o.left)); y1 = Math.min(o.height, Math.max(0, m.clientY - o.top));
        Object.assign(box.style, { left: Math.min(x0, x1) + 'px', top: Math.min(y0, y1) + 'px', width: Math.abs(x1 - x0) + 'px', height: Math.abs(y1 - y0) + 'px' });
      };
      body.onpointerup = () => {
        body.onpointermove = body.onpointerup = null; box.remove();
        if (Math.abs(x1 - x0) < 3 || Math.abs(y1 - y0) < 3) return;
        const [a, b] = [vp.convertToPdfPoint(x0, y0), vp.convertToPdfPoint(x1, y1)];
        notes().push({ t: 'resaltar', x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), w: Math.abs(a[0] - b[0]), h: Math.abs(a[1] - b[1]) }); draw();
        pdfStep(`▭ Resaltar (pág. ${+el.dataset.i + 1})`, pg.src);
      };
    };
    draw();
  }
  drawPages();
  pels[Math.min(pdfAt(pedit.path), pels.length) - 1]?.scrollIntoView({ block: 'start' }); // la página que se estaba leyendo
  pdfTrack(V, () => pels, pedit.path);
}
// Escribe el PDF con pdf-lib a partir de su copia de partida: dibuja notas y resaltados, y reordena, gira o
// quita páginas sin rehacer el documento (conserva marcadores y enlaces de las que quedan).
async function pdfSave() {
  if (!pedit?.dirty) return flash('No hay cambios');
  try {
    const L = await loadPdfLib();
    // se parte de la copia que se está editando (si se volvió a un paso de antes de otro guardado, no es la del disco)
    const bytes = await (await fetch(pedit.baseId ? histUrl(pedit.path, pedit.baseId, 'base') : raw(pedit.path), { cache: 'no-store' })).arrayBuffer();
    let doc;
    try { doc = await L.PDFDocument.load(bytes); }
    catch (e) { throw new Error(/encrypt/i.test(e.message) ? 'Este PDF está protegido (cifrado): DeskLens no puede modificarlo.' : e.message); }
    const font = await doc.embedFont(L.StandardFonts.Helvetica), pages = doc.getPages();
    const rgb = h => L.rgb(...[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
    for (const [src, list] of Object.entries(pedit.notes)) for (const n of list) {
      if (n.t === 'resaltar') pages[src].drawRectangle({ x: n.x, y: n.y, width: n.w, height: n.h, color: L.rgb(1, .9, 0), opacity: .35 });
      else {
        try { pages[src].drawText(n.text, { x: n.x, y: n.y, size: n.size, font, color: rgb(n.color), rotate: L.degrees(n.rot) }); }
        catch { throw new Error(`«${n.text}» tiene caracteres que esta letra del PDF no admite (emojis, otros alfabetos…)`); }
      }
    }
    if (pedit.pages.length !== pages.length || pedit.pages.some((p, i) => p.src !== i || p.rot)) { // orden, giro o páginas borradas
      for (let i = pages.length - 1; i >= 0; i--) doc.removePage(i);
      for (const p of pedit.pages) {
        if (p.rot) pages[p.src].setRotation(L.degrees((pages[p.src].getRotation().angle + p.rot) % 360));
        doc.addPage(pages[p.src]);
      }
    }
    const r = await api('/api/binario', { ruta: pedit.path, datos: await b64(new Blob([await doc.save()])), mtime: pedit.mtime });
    // se vuelve a leer del disco: lo guardado es el nuevo punto de partida
    Object.assign(pedit, { doc: null, baseId: null, dirty: false, saved: true, last: r.deshacer });
    await histSaved(pedit.path); // 💾: lo guardado es la copia de partida de los pasos siguientes
    textCache.delete(pedit.path); render();
    flash('✓ PDF guardado' + (r.bak ? ' · respaldo: ' + r.bak.split(/[\\/]/).pop() : ''));
  } catch (e) { ask('No se guardó', e.message, ['Entendido']); }
}
