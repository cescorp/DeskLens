// ---------- historial de cambios: ↶ ↷, Ctrl+Z / Ctrl+Y y el modal; cada paso queda en disco (historial\versiones) ----------
// Es un árbol: deshacer y luego editar no borra nada (lo deshecho queda como «otra versión»).
const hists = new Map(); // ruta → { nodos, actual, disco, vino, restore, flush, cola }
const b64txt = t => btoa(unescape(encodeURIComponent(t))); // JSON con tildes → base64
const histUrl = (path, id, parte = 'dat') => `/api/hist/dato?ruta=${encodeURIComponent(path)}&id=${id}&parte=${parte}`;
const histNode = (h, id) => h.nodos.find(n => n.id === id);
const histKind = path => { const e = kind(path).ext; return e === 'docx' || e === 'pdf' ? e : EDIT_IMG.has(e) ? 'imagen' : 'texto'; };
// fresh: al entrar a editar se parte del archivo en disco; restore(id): el editor carga ese paso
async function histUse(path, restore, fresh = false) {
  let h = hists.get(path);
  if (!h || fresh) {
    const r = await api('/api/hist?ruta=' + encodeURIComponent(path)).catch(() => ({ nodos: [], disco: null }));
    h = { nodos: r.nodos, actual: r.disco, disco: r.disco, vino: null, cola: Promise.resolve() };
    hists.set(path, h);
  }
  h.restore = restore; histBar();
  return h;
}
function histStep(path, desc, datos, extra) { // en cola: cada paso cuelga del anterior
  const h = hists.get(path);
  if (!h) return Promise.resolve(null);
  return h.cola = h.cola.then(async () => {
    try {
      const r = await api('/api/hist/paso', { ruta: path, padre: h.actual, desc, datos, extra });
      Object.assign(h, { nodos: r.nodos, actual: r.id, disco: r.disco, vino: null });
    } catch (e) { flash('⚠ Historial: ' + e.message); }
    histBar();
    return h.actual;
  });
}
async function histSaved(path) { // el archivo ya tiene el estado del paso actual: 💾
  const h = hists.get(path);
  if (!h?.actual) return;
  await h.cola;
  try { const r = await api('/api/hist/guardado', { ruta: path, id: h.actual }); Object.assign(h, { nodos: r.nodos, disco: r.disco }); }
  catch (e) { flash('⚠ Historial: ' + e.message); }
  histBar();
}
const histUndoTo = h => h.actual ? histNode(h, h.actual)?.padre || null : null;
// Paso al que lleva ↷: el que se acaba de deshacer si es hijo del actual; si no, el hijo más reciente.
function histRedoTo(h, from = h.actual, vino = h.vino) {
  if (!from) return null;
  if (vino && histNode(h, vino)?.padre === from) return vino;
  return h.nodos.filter(n => n.padre === from).map(n => n.id).sort().at(-1) || null; // la más reciente
}
const histDirty = path => { const h = hists.get(path); return !!h?.actual && h.actual !== h.disco; };
// Va a un paso: el editor carga su estado y el servidor anota que es el actual. vino: de qué paso se venía, para ↷.
async function histGo(path, id, vino = null) {
  const h = hists.get(path);
  if (!h || !id) return;
  await h.flush?.(); await h.cola;
  try { await h.restore(id); } catch (e) { return ask('No se pudo', e.message || String(e), ['Entendido']); }
  Object.assign(h, { actual: id, vino });
  api('/api/hist/ir', { ruta: path, id }).catch(() => {});
  histBar();
}
async function histUndo(path) {
  const h = hists.get(path); if (!h) return;
  await h.flush?.(); await h.cola;
  const t = histUndoTo(h);
  t ? histGo(path, t, h.actual) : flash('Nada que deshacer');
}
async function histRedo(path) {
  const h = hists.get(path); if (!h) return;
  await h.flush?.(); await h.cola;
  const t = histRedoTo(h);
  t ? histGo(path, t, null) : flash('Nada que rehacer');
}
function histButtons(B, path) { // [↶|▾] [↷|▾]
  const mk = (id, txt, title, fn) => Object.assign(button(txt, fn), { id, className: 'small hb', title, disabled: true, onmousedown: e => e.preventDefault() });
  const grp = () => Object.assign(document.createElement('span'), { className: 'hgrp' });
  const u = grp(), r = grp();
  u.append(mk('hu', '↶', 'Deshacer (Ctrl+Z)', () => histUndo(path)), mk('hul', '▾', 'Historial para deshacer', () => histModal(path, 'deshacer')));
  r.append(mk('hr', '↷', 'Rehacer (Ctrl+Y)', () => histRedo(path)), mk('hrl', '▾', 'Historial para rehacer', () => histModal(path, 'rehacer')));
  B.append(u, r);
  histBar();
}
function histBar() {
  const h = cur && hists.get(cur), u = !!h && !!histUndoTo(h), r = !!h && !!histRedoTo(h);
  for (const [id, on] of [['hu', u], ['hul', !!h?.nodos.length], ['hr', r], ['hrl', r]]) { const b = $('#' + id); if (b) b.disabled = !on; }
}
const histFecha = f => `${f.slice(8, 10)}/${f.slice(5, 7)} ${f.slice(11)}`;
// Modal (estilo papelera): a la izquierda fecha y cambio; a la derecha la vista previa del paso elegido
async function histModal(path, modo) {
  const h = hists.get(path); if (!h) return;
  await h.flush?.(); await h.cola;
  const rows = [], chain = [], redo = [];
  for (let id = h.actual; id; id = histNode(h, id)?.padre) chain.push(histNode(h, id));
  for (let id = histRedoTo(h); id; id = histRedoTo(h, id, null)) redo.push(histNode(h, id));
  if (modo === 'deshacer') {
    chain.forEach((n, i) => {
      if (n.tipo === 'abierto') return rows.push({ sep: `📂 ${n.desc.replace(/^📂 /, '')} · ${histFecha(n.fecha)}` });
      if (n.guardado) rows.push({ sep: `💾 Guardado · ${histFecha(n.guardado)}` });
      rows.push({ n, to: n.padre, pasos: i + 1 });
    });
    const seen = new Set([...chain, ...redo].map(n => n.id)), otras = h.nodos.filter(n => !seen.has(n.id) && n.tipo !== 'abierto').reverse();
    if (otras.length) rows.push({ sep: '↪ Otras versiones (lo deshecho antes de seguir editando)' }, ...otras.map(n => ({ n, to: n.id, otra: true })));
  } else redo.forEach((n, i) => rows.push({ n, to: n.id, pasos: i + 1 }));
  const verbo = modo === 'deshacer' ? 'Deshacer' : 'Rehacer', d = $('#dlg');
  d.className = 'hist'; d.oninput = d.onchange = null;
  d.innerHTML = `<div class="hhead"><b></b><input type="search" placeholder="Filtrar…"><span class="ok"></span></div>
    <div class="hcols"><div class="hlist"></div><div class="hprev"><p class="ok">Elige un paso para ver qué cambió.</p></div></div>
    <div class="hfoot"><span class="ok"></span><button class="primary" disabled></button><button>Cancelar</button></div>`;
  d.querySelector('b').textContent = `${verbo} · ${tabName(path)}`;
  d.querySelector('.hhead .ok').textContent = `${h.nodos.filter(n => n.tipo !== 'abierto').length} pasos` +
    (h.nodos[0] ? ` · desde ${histFecha(h.nodos[0].fecha)}` : '') + ` · se borran ${AJ.historial_dias || 7} días después de dejar de editar`;
  const L = d.querySelector('.hlist'), Pv = d.querySelector('.hprev'), [info] = d.querySelectorAll('.hfoot .ok'), [go, no] = d.querySelectorAll('.hfoot button');
  go.textContent = verbo + ' hasta aquí';
  if (!rows.some(r => r.n)) L.innerHTML = `<p class="ok" style="padding:12px">Nada que ${verbo.toLowerCase()}.</p>`;
  let pick = null, seq = 0;
  for (const r of rows) {
    const el = document.createElement('div');
    if (r.sep) { el.className = 'hsep'; el.textContent = r.sep; L.append(el); continue; }
    el.className = 'hrow' + (r.otra ? ' otra' : ''); el.tabIndex = 0;
    el.innerHTML = '<span class="hf"></span><span class="hd"></span>';
    el.firstChild.textContent = histFecha(r.n.fecha); el.lastChild.textContent = r.n.desc; el.title = r.n.desc;
    el.onclick = async () => {
      L.querySelectorAll('.hrow').forEach(x => x.classList.remove('on', 'in'));
      if (!r.otra) [...L.querySelectorAll('.hrow:not(.otra)')].slice(0, r.pasos).forEach(x => x.classList.add('in')); // los pasos que se mueven
      el.classList.add('on'); pick = r; go.disabled = false;
      go.textContent = r.otra ? 'Ir a esta versión' : verbo + ' hasta aquí';
      info.textContent = r.otra ? `Se pasa a la versión del ${histFecha(r.n.fecha)} (lo de ahora sigue en el historial)`
        : `Se ${modo === 'deshacer' ? 'deshace' : 'rehace'}${r.pasos > 1 ? 'n' : ''} ${r.pasos} paso${r.pasos > 1 ? 's' : ''}`;
      const s = ++seq;
      Pv.innerHTML = '<p class="ok">Cargando…</p>';
      const box = await histPreview(path, h, r.n).catch(e => Object.assign(document.createElement('p'), { className: 'warn', textContent: e.message }));
      if (s === seq) Pv.replaceChildren(box);
    };
    el.ondblclick = () => go.click();
    L.append(el);
  }
  d.querySelector('.hhead input').oninput = e => {
    const q = plainTxt(e.target.value);
    L.querySelectorAll('.hrow').forEach(x => x.hidden = !!q && !plainTxt(x.textContent).includes(q));
  };
  return new Promise(res => {
    go.onclick = () => { d.close(); res(); histGo(path, pick.to, modo === 'deshacer' && !pick.otra ? pick.n.id : null); };
    no.onclick = () => d.close();
    d.onclose = () => res();
    d.showModal(); L.querySelector('.hrow')?.click();
  });
}
async function histPreview(path, h, n) { // qué cambió en ese paso
  const box = document.createElement('div'), k = histKind(path);
  box.append(Object.assign(document.createElement('p'), { className: 'hdesc', textContent: `${n.desc} · ${histFecha(n.fecha)}` }));
  if (k === 'texto' || k === 'docx') {
    const lines = await api(`/api/hist/cambio?ruta=${encodeURIComponent(path)}&id=${n.id}`);
    const pre = document.createElement('div'); pre.className = 'hdiff';
    if (!lines.length) pre.textContent = k === 'docx' ? 'El texto no cambió (una imagen u otro formato).' : 'Sin cambios de texto.';
    const word = n.desc.match(/«(.+)»/)?.[1];
    for (const l of lines) {
      const div = Object.assign(document.createElement('div'), { className: l[0] === '+' ? 'add' : l[0] === '-' ? 'del' : l.startsWith('@@') ? 'hunk' : '' });
      if (l[0] === '=') { // solo formato: el párrafo con lo cambiado marcado
        const at = word ? l.indexOf(word) : -1;
        div.append(l.slice(1, at < 0 ? undefined : at));
        if (at >= 0) div.append(Object.assign(document.createElement('mark'), { textContent: word }), l.slice(at + word.length));
      } else div.textContent = l.startsWith('@@') ? '…' : l;
      pre.append(div);
    }
    box.append(pre);
  } else if (k === 'imagen') {
    const fig = (src, t) => { const f = document.createElement('figure'); f.innerHTML = '<img alt=""><figcaption></figcaption>'; f.firstChild.src = src; f.lastChild.textContent = t; return f; };
    const two = document.createElement('div'); two.className = 'himgs';
    if (n.padre) two.append(fig(histUrl(path, n.padre), 'antes'));
    two.append(fig(histUrl(path, n.id), 'después' + (n.b && n.b !== 100 || n.c && n.c !== 100 ? ` · ☀ ${n.b ?? 100} % ◐ ${n.c ?? 100} %` : '')));
    box.append(two);
  } else if (k === 'pdf') box.append(await pdfThumb(path, h, n));
  return box;
}
async function pdfThumb(path, h, n) { // la página tocada con sus notas, pequeña
  let b = n; while (!b.base && b.padre) b = histNode(h, b.padre);
  const st = n.base ? null : JSON.parse(await (await fetch(histUrl(path, n.id))).text());
  const doc = await (await loadPdfJs()).getDocument(histUrl(path, b.id, 'base')).promise;
  const pages = st?.pages || [...Array(doc.numPages).keys()].map(src => ({ src, rot: 0 }));
  const src = n.pag ?? pages[0]?.src ?? 0, pg = pages.find(p => p.src === src) || { src, rot: 0 }, wrap = document.createElement('div');
  wrap.append(Object.assign(document.createElement('p'), { className: 'ok', textContent: `${pages.length} página${pages.length === 1 ? '' : 's'} · orden: ${pages.slice(0, 30).map(p => p.src + 1).join(', ')}${pages.length > 30 ? '…' : ''}` }));
  if (src >= doc.numPages) return wrap;
  const page = await doc.getPage(src + 1), rotation = (page.rotate + pg.rot) % 360;
  const vp = page.getViewport({ scale: 300 / page.getViewport({ scale: 1, rotation }).width, rotation });
  const cv = await pdfCanvas(page, vp), g = cv.getContext('2d'), k = (devicePixelRatio || 1);
  g.setTransform(k, 0, 0, k, 0, 0);
  for (const nt of st?.notes?.[src] || []) {
    if (nt.t === 'resaltar') {
      const [x1, y1, x2, y2] = vp.convertToViewportRectangle([nt.x, nt.y, nt.x + nt.w, nt.y + nt.h]);
      g.fillStyle = 'rgba(255,220,0,.4)'; g.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
    } else {
      const [x, y] = vp.convertToViewportPoint(nt.x, nt.y);
      g.fillStyle = '#' + nt.color; g.font = `${nt.size * vp.scale}px Helvetica,Arial`; g.fillText(nt.text, x, y);
    }
  }
  cv.className = 'hthumb'; wrap.append(cv);
  return wrap;
}
addEventListener('keydown', e => { // Ctrl+Z / Ctrl+Y en Word, imagen y PDF (en el editor de texto manda CodeMirror)
  if (!e.ctrlKey || e.altKey || !cur || !(wedit?.path === cur || iedit?.path === cur || pedit?.path === cur)) return;
  if (e.target.closest?.('input, textarea, select') || modalOpen()) return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); histUndo(cur); }
  if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); e.stopPropagation(); histRedo(cur); }
}, true);
// Fuente (.ttf, .otf, .woff) en lectura: se carga con FontFace y se muestra el alfabeto y una frase de prueba.
function fontView(V, f) {
  const fam = 'f' + Math.random().toString(36).slice(2), s = curSeq();
  new FontFace(fam, `url(${raw(f.ruta)})`).load().then(ff => {
    if (!live(s)) return;
    document.fonts.add(ff);
    V.insertAdjacentHTML('beforeend', `<div class="page font" style="font-family:${fam}">ABCDEFGHIJKLMNÑOPQRSTUVWXYZ<br>abcdefghijklmnñopqrstuvwxyz<br>0123456789 ¿?¡! áéíóú<br><span style="font-size:18px">El veloz murciélago hindú comía feliz cardillo y kiwi.</span></div>`);
  }).catch(() => card(V, f));
}
// Ficha de un archivo que DeskLens no sabe mostrar: tamaño, fecha y la sugerencia de abrirlo con su programa.
function card(V, f) {
  V.insertAdjacentHTML('beforeend', `<div class="card"><b></b><dl><dt>Tamaño</dt><dd>${fmtSize(f.tam)}</dd>
    <dt>Modificado</dt><dd>${new Date(f.fecha * 1000).toLocaleString()}</dd><dt>Tipo</dt><dd>Binario · sin vista previa en DeskLens</dd></dl>
    <p class="ok">Usa "Mostrar en carpeta" para abrirlo con su programa.</p></div>`);
  V.querySelector('.card b').textContent = f.nombre;
}

