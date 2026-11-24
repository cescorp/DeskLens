// ---------- IA: un solo chat. DeskLens prepara el contexto con Python, sin gastar tokens ----------
let iaState = { ias: [], pref: { limite: 2000, carga: {} } }, rulesInfo = null, sel = null, curFile = null, editorCM = null;
let conv = null, ctx = [], manual = [], consoleCtx = null;
let dropped = []; // soltados desde el Explorador de Windows: solo su contenido (sin ruta, solo lectura)
const seeImg = new Set(), IMG_TOK = 1600; // 👁 imágenes que la IA ve (JPEG ≤ 1568 px ≈ 1.600 tokens)
const extFiles = new Map(); // imágenes soltadas desde Windows: para meterlas en un Word aunque no tengan ruta
const removed = new Set(), textCache = new Map();
const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v ?? ''); } catch {} };
const plainTxt = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const srcText = () => edits.get(cur)?.text ?? norm(curFile?.texto ?? '');
const errEl = t => Object.assign(document.createElement('div'), { className: 'err', textContent: t });
const mdEl = t => Object.assign(document.createElement('div'), { className: 'md', innerHTML: DOMPurify.sanitize(marked.parse(t)) });
function actions(card, list) {
  const a = document.createElement('div'); a.className = 'acts';
  for (const [t, fn, primary] of list) a.append(Object.assign(button(t, fn), { className: primary ? 'primary' : '' }));
  card.querySelector('.body').append(a);
  return a;
}

function setIA(on) {
  document.body.classList.toggle('ia', on);
  LS('desklens.ia', on ? '1' : '');
  if (on) iaOnFile();
  renderTabs(); editorCM?.refresh();
}
// Estado de las IA (instalada, sesión, versión) para el selector del chat; refresh: volver a comprobarlo.
async function loadIA(refresh = false) {
  iaState = await api('/api/ia' + (refresh ? '?refrescar=1' : ''));
  const S = $('#iaSel'), prev = S.value;
  S.innerHTML = '';
  for (const a of iaState.ias) {
    const o = new Option(`${a.instalada ? (a.sesion ? '●' : '⚠') : '○'} ${a.nombre}`, a.id);
    o.disabled = !a.instalada; S.append(o);
  }
  const def = iaState.ias.find(a => a.id === (prev || iaState.pref.predeterminada) && a.instalada) || iaState.ias.find(a => a.instalada);
  if (def) S.value = def.id;
  else { S.prepend(new Option('Ninguna IA instalada · pulsa Conectar', '')); S.value = ''; }
  const d = iaState.ias.find(a => a.id === iaState.pref.predeterminada);
  $('#ribbon [data-st]')?.setAttribute('data-st', d?.instalada ? (d.sesion ? 'ok' : 'warn') : 'off');
  convEst();
}
$('#iaSel').onchange = convEst;
$('#iaConnect').onclick = () => connectDialog();

// Al cambiar de archivo: reglas de su proyecto (siempre se envían si existen) y contexto
async function iaOnFile() {
  if (!document.body.classList.contains('ia')) return;
  syncConvToTab(); // 🔗: el chat sigue a la pestaña
  const R = $('#iaRules'), path = cur;
  rulesInfo = null;
  if (path) { try { rulesInfo = await api('/api/reglas?ruta=' + encodeURIComponent(path)); } catch {} }
  if (path !== cur) return;
  R.innerHTML = '';
  if (!path) R.textContent = 'Abre un archivo del proyecto para que la IA use sus reglas.';
  else if (!rulesInfo?.proyecto) R.textContent = 'Archivo suelto: sin proyecto, no hay reglas.';
  else if (!rulesInfo.reglas) R.append('⚠️ Sin reglas en ' + rulesInfo.proyecto.nombre + ' ', button('Crear', () => templateDialog(rulesInfo.proyecto)));
  else {
    const t = rulesInfo.reglas.texto || '', n = (t.match(/^\s*[-*+]\s+\S/gm) || []).length, tok = Math.ceil(t.length / 4);
    const s = document.createElement('span'); s.className = 'link';
    s.textContent = `📜 Reglas: ${rulesInfo.proyecto.nombre} · ${n} regla${n === 1 ? '' : 's'} · ≈ ${tok} tokens (se envían)`;
    if (tok > (AJ.reglas_aviso_tokens || 300)) s.classList.add('warn');
    s.title = 'Ver y editar las reglas'; s.onclick = rulesDialog;
    R.append(s);
  }
  iaRefresh();
}

// ---------- contexto automático: archivo abierto, archivos nombrados, páginas, selección ----------
document.addEventListener('selectionchange', () => {
  if (editorCM) return; // en el editor la selección la da CodeMirror
  const s = getSelection();
  if (!s.rangeCount || !$('#view').contains(s.anchorNode)) return;
  sel = { path: cur, text: s.toString() };
  iaRefresh();
});
function selectedText() {
  if (!sel || sel.path !== cur) return '';
  return (sel.start !== undefined ? srcText().slice(sel.start, sel.end) : sel.text || '').trim();
}
// "página 40", "páginas 27 a 35", "pág. 27-30", "página 27 en adelante" (10 páginas). Numeración del visor de PDF.
function parsePages(t) {
  const m = plainTxt(t).match(/\bpag(?:ina)?s?\.?\s*(\d+)(?:\s*(?:a|al|hasta|-|–|y)\s*(?:la\s+)?(?:pag(?:ina)?\.?\s*)?(\d+)|\s+(en adelante))?/);
  if (!m) return null;
  const a = +m[1], b = m[2] ? +m[2] : m[3] ? a + (AJ.ia_pdf_en_adelante || 10) - 1 : a, lo = Math.min(a, b);
  return [lo, Math.min(Math.max(a, b), lo + (AJ.ia_pdf_max_paginas || 50) - 1)];
}
const rkey = c => c.ruta || c.nombre;
const sentKey = (nombre, desc, tokens) => kind(nombre).ext === 'pdf' ? `${nombre}|${desc}` : `${nombre}|${desc}|${tokens}`;
const cachedText = ruta => {
  if (!textCache.has(ruta)) textCache.set(ruta, api('/api/extraer?ruta=' + encodeURIComponent(ruta)).catch(e => ({ error: e.message })));
  return textCache.get(ruta);
};

let ctxTimer = 0, ctxSeq = 0;
function iaRefresh() { clearTimeout(ctxTimer); ctxTimer = setTimeout(buildContext, 350); }
// «Se enviará»: el archivo abierto, los nombrados en el mensaje, las páginas pedidas de un PDF, la selección
// y lo soltado, con sus tokens. Las peticiones que llegan tarde (otro mensaje ya escrito) se descartan.
async function buildContext(msgText) { // msgText: al enviar, el cuadro ya está vacío
  if (!document.body.classList.contains('ia')) return ctx;
  const seq = ++ctxSeq, msg = msgText ?? $('#convQ').value, pages = parsePages(msg), items = [];
  const add = it => { if (!items.some(i => i.ruta === it.ruta)) items.push(it); };
  if (curFile?.ruta) add({ ruta: curFile.ruta, nombre: curFile.nombre, abierto: true });
  if (msg.trim()) for (const f of await api('/api/contexto', { mensaje: msg, ruta: curFile?.ruta || conv?.proyecto || '' }).catch(() => [])) add(f);
  manual.forEach(add);
  const sent = new Set((conv?.adjuntos || []).map(a => sentKey(a.nombre, a.desc, a.tokens))), out = [];
  const selTxt = selectedText();
  if (selTxt && curFile) out.push({ nombre: 'Texto seleccionado', desc: curFile.nombre, texto: selTxt, tokens: Math.ceil(selTxt.length / 4) });
  for (const it of items) {
    const k = kind(it.nombre), c = { ...it, desc: '', tokens: 0 };
    if (k.lock && AJ.ia_permitir_sensibles === false) c.aviso = '🔒 sensible: desactivado en ⚙ Ajustes';
    else if (k.ext === 'pdf') {
      // un PDF soltado trae sus páginas; si no, las del mensaje; si no se nombran, la que se ve en pantalla
      const pg = it.pages || pages || (it.abierto && [pdfAt(it.ruta), pdfAt(it.ruta)]);
      if (!pg) c.aviso = 'di qué páginas: «página 40» o «páginas 27 a 35»';
      else Object.assign(c, { pages: pg, desc: pg[0] === pg[1] ? `pág. ${pg[0]}` : `págs. ${pg[0]}–${pg[1]}`, tokens: (pg[1] - pg[0] + 1) * 600, aprox: true });
    } else if (it.abierto && curFile.texto !== null) {
      c.texto = srcText(); c.tokens = Math.ceil(c.texto.length / 4);
    } else {
      const r = await cachedText(it.ruta);
      if (r.error) c.aviso = r.error;
      else Object.assign(c, { texto: r.texto, tokens: r.tokens, ref: r.ref, imagen: r.imagen, desc: r.ref ? 'referencia' : '' });
    }
    if (c.imagen && seeImg.has(rkey(c))) Object.assign(c, { ver: true, tokens: c.tokens + IMG_TOK });
    if (!c.aviso && sent.has(sentKey(c.nombre, c.desc, c.tokens))) c.enviado = true;
    if (removed.has(rkey(c))) c.quitado = true;
    out.push(c);
  }
  if (seq !== ctxSeq) return ctx;
  ctx = out; drawCtx();
  return ctx;
}
const toSendList = () => [...ctx.filter(c => !c.aviso && !c.enviado && !c.quitado), ...dropped, ...(consoleCtx ? [consoleCtx] : [])];
// Dibuja «Se enviará»: cada adjunto con sus tokens, ✕ para quitarlo, 👁 en imágenes y los avisos con su nombre.
function drawCtx() {
  const C = $('#ctx'); C.innerHTML = '';
  const all = [...ctx, ...dropped, ...(consoleCtx ? [consoleCtx] : [])];
  if (all.length) C.append(Object.assign(document.createElement('span'), { className: 'ok', textContent: 'Se enviará:' }));
  for (const c of all) {
    const d = document.createElement('div'); d.className = 'att';
    const toggle = !c.aviso && !c.enviado;
    d.innerHTML = `<span>${c.aviso ? '⚠️' : c.enviado ? '✓' : c.imagen ? '🖼' : '📄'}</span><span class="n"></span><span class="ok"></span>` +
      (c.imagen && toggle && !c.quitado ? `<i class="eye${c.ver ? ' on' : ''}" title="${c.ver ? 'Enviar solo el nombre' : `Que la IA vea la imagen (≈ ${IMG_TOK} tokens; solo Claude)`}">👁</i>` : '') +
      (toggle ? `<b title="${c.quitado ? 'Volver a incluir' : 'No enviar'}">${c.quitado ? '↺' : '✕'}</b>` : '');
    d.querySelector('.n').textContent = c.nombre + (c.desc ? ' · ' + c.desc : '') + (c.ver ? ' · la IA la ve' : '') + (c.abierto ? ' (abierto)' : '');
    d.querySelector('.ok').textContent = c.quitado ? 'no se envía' : c.enviado ? 'ya en la conversación' : c.aviso ? '' : `≈ ${c.tokens} tok`;
    if (c.aviso) d.append(Object.assign(document.createElement('div'), { className: 'aviso warn', textContent: c.aviso }));
    if (c.quitado) d.style.opacity = '.5';
    d.querySelector('.eye')?.addEventListener('click', () => {
      if (!dropped.includes(c)) return seeImg.has(rkey(c)) ? seeImg.delete(rkey(c)) : seeImg.add(rkey(c)), buildContext();
      c.ver = !c.ver; c.tokens += c.ver ? IMG_TOK : -IMG_TOK; drawCtx();
    });
    d.querySelector('b')?.addEventListener('click', () => {
      if (c === consoleCtx) consoleCtx = null;
      else if (dropped.includes(c)) dropped = dropped.filter(x => x !== c);
      else removed.has(rkey(c)) ? removed.delete(rkey(c)) : removed.add(rkey(c));
      buildContext();
    });
    C.append(d);
  }
  const more = button('+ Otro archivo', e => addOther(e)); more.className = 'small';
  C.append(more);
  convEst();
}
// "+ Otro archivo": pestañas abiertas y archivos de la carpeta del proyecto (con buscador)
async function addOther(e) {
  e.stopPropagation();
  const anchor = e.currentTarget, folder = conv?.proyecto || rulesInfo?.proyecto?.ruta || curFile?.ruta.replace(/[\\/][^\\/]*$/, '');
  const paths = new Set(tabs);
  if (folder) for (const i of await api('/api/dir?ruta=' + encodeURIComponent(folder)).catch(() => [])) if (!i.dir) paths.add(i.ruta);
  const items = [...paths].filter(p => AJ.ia_permitir_sensibles !== false || !kind(p.split(/[\\/]/).pop()).lock)
    .map(p => [p.split(/[\\/]/).pop(), () => { manual.push({ ruta: p, nombre: p.split(/[\\/]/).pop() }); removed.delete(p); buildContext(); }]);
  if (!items.length) return ask('Otro archivo', 'Abre un archivo o un proyecto para ver qué se puede añadir.', ['Entendido']);
  openMenu(anchor, items);
}

// PDF: el texto de las páginas pedidas se extrae aquí con pdf.js (nunca el libro entero)
let pdfjsReady = null;
const loadPdfJs = () => pdfjsReady ||= new Promise((ok, fail) => {
  const s = document.createElement('script');
  s.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'; ok(pdfjsLib); };
  s.onerror = () => { pdfjsReady = null; fail(new Error('No se pudo cargar el lector de PDF (¿sin internet?)')); };
  document.head.append(s);
});
async function pdfPages(ruta, a, b) {
  return pdfText(await (await loadPdfJs()).getDocument(raw(ruta)).promise, a, b);
}
async function pdfText(doc, a, b) { // doc: PDF ya abierto (de una ruta de DeskLens o de un archivo soltado)
  if (a > doc.numPages) throw new Error(`El PDF solo tiene ${doc.numPages} páginas`);
  let out = '';
  for (let i = a; i <= Math.min(b, doc.numPages); i++) {
    const tc = await (await doc.getPage(i)).getTextContent();
    out += `\n\n[Página ${i}]\n` + tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+\n/g, '\n');
  }
  if (!out.replace(/\[Página \d+\]/g, '').trim()) throw new Error('Esas páginas del PDF no tienen texto (¿es escaneado?)');
  return out.trim();
}

// ---------- conversación (se guarda en disco; con Claude continúa su sesión) ----------
// 🔗 Chat vinculado a la pestaña (predeterminado): cada archivo tiene su conversación, que reaparece al volver.
// Apagado: un chat general que no cambia con la pestaña. El estado se recuerda.
let linked = LS('desklens.vincular') !== '0', convTab;
const convMap = () => { try { return JSON.parse(LS('desklens.convPorPestana') || '{}'); } catch { return {}; } };
// '' = el usuario pidió un chat nuevo (vacío) para esa pestaña; sin entrada = se usa la conversación más reciente
const setConvMap = (tab, id) => { const m = convMap(); m[tab] = id || ''; LS('desklens.convPorPestana', JSON.stringify(m)); };
const sameTab = (a, b) => (a || '').toLowerCase() === (b || '').toLowerCase();
const draftKey = () => linked && cur ? 'desklens.borrador:' + recKey(cur) : 'desklens.borrador'; // borrador por pestaña

// Selector de conversaciones: con 🔗, las de la pestaña actual; si no, todas. Elige la indicada o la más reciente.
async function loadConvList(selectId) {
  const all = await api('/api/conv').catch(() => []), S = $('#convSel');
  const list = linked ? all.filter(c => cur && sameTab(c.vinculo, cur)) : all;
  if (selectId === undefined) selectId = list[0]?.id || ''; // la más reciente de esa pestaña (la lista viene ordenada)
  S.innerHTML = '';
  S.append(new Option(linked ? (cur ? '— Chat nuevo de esta pestaña —' : '— Abre un archivo —') : '— Nueva conversación —', ''));
  for (const c of list) S.append(new Option(`${c.titulo} · ${c.fecha} · ${c.n / 2} turno${c.n === 2 ? '' : 's'}`
    + (!linked && c.vinculo ? ' · 🔗 ' + tabName(c.vinculo) : ''), c.id));
  S.value = list.some(c => c.id === selectId) ? selectId : '';
  if ((conv?.id || '') !== S.value) await openConv(S.value);
  else drawConv();
  drawLink();
}
// Abre una conversación (o ninguna = chat nuevo) y recuerda cuál es la de esta pestaña o la general.
async function openConv(id) {
  conv = id ? await api('/api/conv?id=' + id).catch(() => null) : null;
  if (!linked) LS('desklens.conv', conv?.id || '');
  else if (cur) setConvMap(cur, conv?.id || '');
  drawConv(); buildContext();
}
// Al cambiar de pestaña: su conversación (o un chat vacío si nunca tuvo) y su borrador
async function syncConvToTab(force = false) {
  if (!linked || (!force && convTab !== undefined && sameTab(convTab, cur))) return;
  convTab = cur;
  $('#convQ').value = LS(draftKey()) || '';
  await loadConvList(cur ? convMap()[cur] : ''); // undefined → la más reciente de la pestaña
}
// Botón 🔗: chat vinculado a la pestaña (cada archivo su conversación) o chat general.
function drawLink() {
  const B = $('#convLink');
  B.classList.toggle('on', linked);
  B.querySelector('span').textContent = linked ? (cur ? tabName(cur) : 'sin pestaña') : 'General';
  B.title = linked ? `Chat vinculado a la pestaña «${cur ? tabName(cur) : 'ninguna'}». Clic: chat general`
    : 'Chat general: no cambia con la pestaña. Clic: vincular a la pestaña';
}
$('#convLink').onclick = async () => {
  linked = !linked; LS('desklens.vincular', linked ? '1' : '0'); convTab = undefined;
  $('#convQ').value = LS(draftKey()) || '';
  await loadConvList(linked ? (cur ? convMap()[cur] : '') : LS('desklens.conv'));
  if (linked) convTab = cur;
};
$('#convSel').onchange = () => openConv($('#convSel').value);
$('#convNew').onclick = () => { $('#convSel').value = ''; openConv(''); $('#convQ').focus(); };
$('#convDel').onclick = async () => {
  if (!conv || await ask('Borrar conversación', `¿Borrar «${conv.titulo}»? No se puede deshacer.`, ['Borrar', 'Cancelar'], { danger: true }) !== 'Borrar') return;
  await api('/api/conv/borrar', { id: conv.id }); conv = null;
  if (linked && cur) setConvMap(cur, '');
  loadConvList('');
};
// La conversación: mensajes del usuario y respuestas de la IA con sus acciones (aplicar, deshacer, crear archivo…).
function drawConv() {
  const L = $('#convLog'); L.innerHTML = '';
  if (!conv) L.innerHTML = '<p class="ok" style="padding:4px">Escribe lo que necesitas. Si nombras un archivo del proyecto o unas páginas del PDF abierto, DeskLens los adjunta solo (míralo en «Se enviará»). La conversación se recuerda.</p>';
  let abierto = '';
  (conv?.mensajes || []).forEach((m, i) => {
    if (m.rol === 'tu') { abierto = m.abierto || ''; L.append(userMsg(m.texto, m.adjuntos)); }
    else L.append(iaMsg(m, abierto, i));
  });
  L.scrollTop = L.scrollHeight;
}
function userMsg(texto, adjuntos = []) {
  const d = document.createElement('div'); d.className = 'msgtu'; d.textContent = texto;
  if (adjuntos?.length) d.append(Object.assign(document.createElement('small'), { textContent: '📎 ' + adjuntos.join(', ') }));
  return d;
}

// Respuesta: texto + archivos pedidos (<<<ARCHIVO …ARCHIVO>>>) + cambios al archivo abierto (BUSCAR/REEMPLAZAR)
const FILE_RE = /<<<ARCHIVO[ \t]+([^\n]+)\n([\s\S]*?)\n?ARCHIVO>>>/g;
const EDIT_RE = /<<<<<<< BUSCAR\n[\s\S]*?>>>>>>> REEMPLAZAR\n?/g;
const replyFiles = t => [...t.matchAll(FILE_RE)].map(x => ({ nombre: x[1].trim(), texto: x[2] }));
const DOCX_RE = /<<<DOCX\s*([\s\S]*?)\s*DOCX>>>/g;
const replyClean = t => t.replace(FILE_RE, (_, n) => `\n📄 **${n.trim()}**\n`).replace(EDIT_RE, '').replace(DOCX_RE, '').trim();
// Cambios para un Word: <<<DOCX {"buscar": "...", "color": "rojo"} DOCX>>> (un objeto o una lista por bloque)
function replyDocx(t) {
  const ops = [];
  for (const m of t.matchAll(DOCX_RE)) {
    try { const v = JSON.parse(m[1]); ops.push(...(Array.isArray(v) ? v : [v])); } catch { ops.push({ error: m[1] }); }
  }
  return ops;
}
// Texto legible de un cambio propuesto para Word, p. ej. «Título»: color rojo, negrita · 🖼 portada.png después de «…».
function describeOp(o) {
  if (o.error) return `⚠ bloque ilegible: ${o.error.slice(0, 60)}`;
  if (o.imagen) return `🖼 ${String(o.imagen).split(/[\\/]/).pop()} ${o.posicion === 'antes' ? 'antes de' : 'después de'} «${o.buscar}»` + (o.ancho_cm ? ` · ${o.ancho_cm} cm` : '');
  const parts = [];
  if (o.reemplazar !== undefined) parts.push(`texto → «${o.reemplazar}»`);
  if (o.color) parts.push(`color ${o.color}`);
  for (const [k, n] of [['negrita', 'negrita'], ['cursiva', 'cursiva'], ['subrayado', 'subrayado']]) if (k in o) parts.push((o[k] ? '' : 'sin ') + n);
  if (o.tamano) parts.push(`${o.tamano} pt`);
  if (o.resaltado) parts.push(`resaltado ${o.resaltado}`);
  if (o.fuente) parts.push(`fuente ${o.fuente}`);
  return `«${o.buscar}»${o.todas ? ' (todas)' : ''}: ${parts.join(', ') || 'sin cambios'}`;
}
async function applyDocx(ruta, ops, mtime) { // mtime: edición a mano (falla si el Word cambió en disco mientras tanto)
  if (!mtime && wedit?.path === ruta && wedit.dirty) { // la IA no pisa lo que estás editando
    ask('No se aplicó', 'Estás editando este Word a mano: guarda o descarta tus cambios y vuelve a pulsar Aplicar.', ['Entendido']);
    return null;
  }
  try {
    for (const o of ops) { // imagen soltada desde Windows (sin ruta): se manda su contenido
      const f = o.imagen && extFiles.get(String(o.imagen).split(/[\\/]/).pop());
      if (f) o.datos = await b64(f);
    }
    const r = await api('/api/docx', { ruta, ops, mtime });
    textCache.delete(ruta); // el texto para la IA también cambió
    if (cur === ruta) await render(); // el visor se recarga y se ve el cambio
    flash(`✓ ${r.cambios} cambio${r.cambios === 1 ? '' : 's'} en el Word` + (r.bak ? ' · respaldo: ' + r.bak.split(/[\\/]/).pop() : ''));
    return r;
  } catch (e) { ask('No se aplicó', e.message, ['Entendido']); return null; }
}
// «↩ Deshacer» de un cambio de la IA en un Word: vuelve a la copia de antes y lo marca como deshecho.
async function undoDocx(ruta, key, st) {
  try {
    await api('/api/docx/deshacer', { ruta, id: st.deshacer });
    textCache.delete(ruta); markApplied(key, { ...st, deshecho: true });
    if (cur === ruta) await render();
    drawConv(); flash('↩ Cambio deshecho');
  } catch (e) { ask('No se pudo deshacer', e.message, ['Entendido']); }
}
// Tarjeta de respuesta de la IA: Markdown, tokens usados y, según lo que proponga, «Aplicar al Word»,
// «Aplicar al archivo», crear archivos, verificar citas o guardar como nuevo; con su estado (aplicado, deshecho).
function iaMsg(m, abierto, i) {
  const key = (conv?.id || '') + ':' + i, st = applied()[key];
  const c = document.createElement('div'); c.className = 'iacard';
  c.innerHTML = '<div class="meta"></div><div class="body"></div>';
  const name = iaState.ias.find(a => a.id === m.ia)?.nombre || m.ia || '';
  c.querySelector('.meta').textContent = name + (m.tokens ? ` · ${m.tokens.entrada + m.tokens.salida} tokens (entrada ${m.tokens.entrada} · salida ${m.tokens.salida})` : '');
  const body = c.querySelector('.body'), clean = replyClean(m.texto), blocks = parseBlocks(m.texto), dops = replyDocx(m.texto);
  if (clean) body.append(mdEl(clean));
  if (dops.length) {
    const target = abierto && /\.docx$/i.test(abierto) ? abierto : '';
    const D = document.createElement('div'); D.className = 'diff';
    D.append(Object.assign(document.createElement('div'), { className: 'add', textContent: `Cambios en ${target ? target.split(/[\\/]/).pop() : '(no había un Word abierto)'}:` }));
    for (const o of dops) D.append(Object.assign(document.createElement('div'), { textContent: '• ' + describeOp(o) }));
    body.append(D);
    if (target && !dops.some(o => o.error)) {
      if (st && !st.deshecho) {
        const a = actions(c, st.deshacer ? [['↩ Deshacer', () => undoDocx(target, key, st)]] : []);
        a.prepend(Object.assign(document.createElement('span'), { className: 'ok', textContent: '✓ Aplicado al Word' }));
      } else {
        actions(c, [[st?.deshecho ? 'Volver a aplicar' : 'Aplicar al Word', async () => {
          const r = await applyDocx(target, dops);
          if (r) { markApplied(key, { deshacer: r.deshacer }); drawConv(); }
        }, true]]);
      }
    }
  }
  for (const f of replyFiles(m.texto)) {
    const row = document.createElement('div'); row.className = 'acts';
    row.append(Object.assign(button(`📄 Abrir ${f.nombre}`, () => makeFile(f, false)), { className: 'primary' }));
    body.append(row);
  }
  if (blocks.length) {
    const D = document.createElement('div'); D.className = 'diff';
    blocks.forEach(([s, r], i) => {
      if (i) D.append(document.createElement('hr'));
      for (const l of s.split('\n')) D.append(Object.assign(document.createElement('div'), { className: 'del', textContent: '- ' + l }));
      for (const l of r.split('\n')) D.append(Object.assign(document.createElement('div'), { className: 'add', textContent: '+ ' + l }));
    });
    body.append(D);
    if (st?.texto) body.append(Object.assign(document.createElement('div'), { className: 'ok', textContent: '✓ Aplicado en el editor · Ctrl+S guarda · Ctrl+Z deshace' }));
    else actions(c, [[`Aplicar a ${abierto ? abierto.split(/[\\/]/).pop() : 'el archivo'}`, async () => {
      if (await applyEditBlocks(abierto, blocks)) { markApplied(key, { texto: true }); drawConv(); }
    }, true]]);
  }
  const list = [['Copiar', () => navigator.clipboard.writeText(clean)], ['Guardar como archivo…', () => saveAsNew(clean)]];
  if (conv?.verificador) list.unshift(['✓ Verificar citas', () => verifyCites(m.texto), true]);
  actions(c, list);
  return c;
}
// Crea el archivo que propone la IA (<<<ARCHIVO …>>>) en la carpeta del proyecto, sin pisar uno existente (nombre-2…).
async function makeFile(f, auto) {
  const folder = conv?.proyecto || curFile?.ruta.replace(/[\\/][^\\/]*$/, '');
  if (!folder) return ask('Crear archivo', 'Abre un archivo del proyecto: el nuevo se crea en su carpeta.', ['Entendido']);
  const base = f.nombre.replace(/[\\/:*?"<>|]/g, '_');
  let name = base;
  for (let i = 2; i < 50; i++) {
    try {
      // .docx y .pdf: se envía también el HTML del Markdown; DeskLens los genera sin IA
      const conv2 = /\.(docx|pdf)$/i.test(name) ? DOMPurify.sanitize(marked.parse(f.texto)) : undefined;
      const r = await api('/api/crear', { carpeta: folder, nombre: name, texto: f.texto, html: conv2 });
      await loadSide(); openTab(r.ruta, true);
      return r.ruta;
    } catch (e) {
      if (!/Ya existe/.test(e.message)) return ask('No se pudo crear', e.message, ['Entendido']);
      if (!auto) return openTab(pjoin(folder, name), true); // ya existe: se abre
      name = base.replace(/(\.[^.]+)?$/, ` (${i})$1`); // nunca se sobrescribe
    }
  }
}
// Aplica bloques BUSCAR/REEMPLAZAR de la IA al archivo abierto en el editor (sin guardar: se revisa y se guarda).
async function applyEditBlocks(ruta, blocks) {
  if (!ruta) { ask('Aplicar cambios', 'Este mensaje no tenía un archivo abierto al que aplicar los cambios.', ['Entendido']); return false; }
  if (cur !== ruta) openTab(ruta, true);
  if (!edits.has(ruta)) startEdit(ruta, await api('/api/abrir?ruta=' + encodeURIComponent(ruta)));
  const ed = edits.get(ruta), out = applyBlocks(ed.text, blocks.map(([s, r]) => [norm(s), norm(r)]));
  if (out === null) { ask('No se pudo aplicar', 'El texto a buscar no aparece exactamente una vez en el archivo (¿cambió desde entonces?).', ['Entendido']); return false; }
  ed.text = out; pinTab(ruta); backupSoon(ruta);
  if (cur === ruta) await render();
  flash('Cambio aplicado · guarda con Ctrl+S');
  return true;
}
function parseBlocks(t) {
  return [...norm(t).matchAll(/<<<<<<< BUSCAR\n([\s\S]*?)\n?=======\n([\s\S]*?)\n?>>>>>>> REEMPLAZAR/g)].map(m => [m[1], m[2]]);
}
// Cada BUSCAR debe aparecer exactamente una vez; si no, null y no se cambia nada (todo o nada).
function applyBlocks(text, blocks) {
  let out = text;
  for (const [s, r] of blocks) {
    const i = out.indexOf(s);
    if (!s || i < 0 || out.indexOf(s, i + 1) >= 0) return null;
    out = out.slice(0, i) + r + out.slice(i + s.length);
  }
  return out;
}
// «Guardar como nuevo» desde una respuesta de la IA: pide el nombre y lo crea en la carpeta del proyecto.
async function saveAsNew(texto) {
  const folder = conv?.proyecto || curFile?.ruta.replace(/[\\/][^\\/]*$/, '');
  if (!folder) return ask('Guardar como', 'Abre primero un archivo: el nuevo se crea en su carpeta.', ['Entendido']);
  const name = await ask('Guardar como', `Nombre del archivo nuevo, en ${folder}:`, ['Guardar', 'Cancelar'], { input: /^\s*<(!doctype|html)/i.test(texto) ? 'nuevo.html' : 'nuevo.md' });
  if (name) makeFile({ nombre: name, texto }, false);
}

// tokens aproximados del próximo turno (Claude con sesión: lo anterior ya está en su caché)
function convEst(msgText) {
  const ia = $('#iaSel').value, resumes = conv?.session && ia === 'claude';
  let t = Math.ceil((msgText ?? $('#convQ').value).length / 4) + toSendList().reduce((s, c) => s + c.tokens, 0);
  if (!resumes) {
    t += 300 + Math.ceil((rulesInfo?.reglas?.texto || '').length / 4) + (conv?.adjuntos || []).reduce((s, a) => s + a.tokens, 0)
      + Math.ceil((conv?.mensajes || []).reduce((s, m) => s + m.texto.length, 0) / 4);
  }
  t += iaState.pref.carga?.[ia] || 0;
  const E = $('#convEst');
  E.textContent = `≈ ${t} tokens` + (resumes ? ' (lo anterior va en caché de Claude)' : '') + (ctx.some(c => c.aprox && !c.quitado) ? ' · PDF estimado' : '');
  E.className = t > iaState.pref.limite ? 'warn' : 'ok';
  return t;
}
$('#convQ').oninput = iaRefresh;
$('#convQ').onkeydown = e => { if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); convSend(); } };
$('#convSend').onclick = () => convSend();

// Envía el mensaje: sale del cuadro al momento, se arma «Se enviará» (páginas de PDF incluidas), se avisa si
// pasa del límite de tokens y, con la respuesta, se crean archivos y se aplican cambios si así está en Ajustes.
async function convSend() {
  const msg = $('#convQ').value.trim();
  if (!msg) return $('#convQ').focus();
  const ia = $('#iaSel').value;
  if (!ia) return connectDialog();
  // sale del cuadro al instante y aparece en el chat; si algo falla, vuelve al cuadro
  $('#convQ').value = ''; LS(draftKey(), '');
  const restore = () => { if (!$('#convQ').value) { $('#convQ').value = msg; LS(draftKey(), msg); } };
  const L = $('#convLog'), wait = Object.assign(document.createElement('div'), { className: 'iacard', textContent: 'Preparando…' });
  if (!conv) L.innerHTML = '';
  let bubble = userMsg(msg);
  L.append(bubble, wait); L.scrollTop = L.scrollHeight;
  $('#convSend').disabled = true;
  clearTimeout(ctxTimer); await buildContext(msg);
  const list = toSendList(), t = convEst(msg);
  if (t > iaState.pref.limite && await ask('Límite de tokens', `Este mensaje ≈ ${t} tokens y tu límite es ${iaState.pref.limite}. ¿Enviar igual?`, ['Enviar', 'Cancelar']) !== 'Enviar') {
    bubble.remove(); wait.remove(); restore(); $('#convSend').disabled = false; return;
  }
  const withFiles = userMsg(msg, list.map(c => c.nombre + (c.desc ? ' · ' + c.desc : '')));
  bubble.replaceWith(withFiles); bubble = withFiles;
  try {
    const adjuntos = [];
    for (const c of list) {
      if (c.pages) wait.textContent = `Leyendo ${c.nombre} · ${c.desc}…`;
      const a = { nombre: c.nombre, desc: c.desc, texto: c.pages ? await pdfPages(c.ruta, ...c.pages) : c.texto };
      if (c.ver) a.imagen = await imageForAI(c.file || c.ruta);
      adjuntos.push(a);
    }
    wait.textContent = 'Pensando…';
    conv = await api('/api/conv/enviar', { id: conv?.id || null, ia, mensaje: msg, adjuntos, vinculo: linked ? cur || '' : '',
      ruta: curFile?.ruta || conv?.proyecto || '', abierto: curFile?.ruta || '' }); // se guarda en disco antes de responder
    manual = []; dropped = []; consoleCtx = null; removed.clear(); seeImg.clear();
    if (linked && cur) setConvMap(cur, conv.id); else LS('desklens.conv', conv.id);
    await loadConvList(conv.id);
    for (const f of replyFiles(conv.mensajes.at(-1).texto)) await makeFile(f, true); // "muéstramelo en un .md"
    await autoApply(conv.mensajes.length - 1);
  } catch (e) {
    wait.textContent = ''; wait.append(errEl(e.message)); restore(); // lo escrito vuelve al cuadro
  } finally { $('#convSend').disabled = false; buildContext(); }
}

// Sin «Pedir confirmación» (⚙ Ajustes, predeterminado), los cambios de la IA se aplican al llegar; queda «Deshacer»
const applied = () => { try { return JSON.parse(LS('desklens.aplicados') || '{}'); } catch { return {}; } };
const markApplied = (key, v) => { const a = applied(); a[key] = v; LS('desklens.aplicados', JSON.stringify(a)); };
// Sin «Pedir confirmación» (Ajustes), aplica al llegar lo que propone la respuesta i: cambios de Word o de texto.
async function autoApply(i) {
  if (AJ.ia_confirmar_aplicar || !conv) return;
  const m = conv.mensajes[i], abierto = conv.mensajes[i - 1]?.abierto || '', key = conv.id + ':' + i;
  const dops = replyDocx(m.texto), blocks = parseBlocks(m.texto);
  if (dops.length && /\.docx$/i.test(abierto) && !dops.some(o => o.error)) {
    const r = await applyDocx(abierto, dops);
    if (r) markApplied(key, { deshacer: r.deshacer });
  }
  if (blocks.length && abierto && !/\.docx$/i.test(abierto) && await applyEditBlocks(abierto, blocks)) markApplied(key, { texto: true });
  drawConv();
}

// ---------- arrastrar al chat para adjuntar ----------
// Desde el árbol o una pestaña: ruta real (queda vinculado: la IA puede proponer cambios).
// Desde el Explorador de Windows: el navegador no da la ruta, solo el contenido → solo lectura.
function askPages(nombre, total) {
  const d = $('#dlg');
  d.className = 'wide'; d.oninput = d.onchange = null;
  d.innerHTML = `<b>Páginas de ${esc(nombre)}</b><p class="ok">El PDF tiene ${total} páginas (numeración del visor). Nunca se envía entero.</p>
    <div class="frow">De <input id="pgA" type="number" min="1" max="${total}" value="1" style="width:80px;font:inherit;padding:4px">
    a <input id="pgB" type="number" min="1" max="${total}" value="${Math.min(total, 10)}" style="width:80px;font:inherit;padding:4px"></div>
    <div class="exp-actions"><button class="primary" id="pgOk">Adjuntar</button><button id="pgNo">Cancelar</button></div>`;
  return new Promise(res => {
    $('#pgOk').onclick = () => {
      const a = Math.max(1, Math.min(total, +$('#pgA').value || 1)), b = Math.max(a, Math.min(total, +$('#pgB').value || a));
      d.close(); res([a, b]);
    };
    $('#pgNo').onclick = () => d.close();
    d.onclose = () => res(null);
    d.showModal(); $('#pgA').focus(); $('#pgA').select();
  });
}
const sensitiveBlocked = nombre => kind(nombre).lock && AJ.ia_permitir_sensibles === false;
// Adjuntar al chat un archivo de DeskLens (arrastrado del árbol o de una pestaña); de un PDF pregunta qué páginas.
async function dropPath(path) {
  if (isWeb(path)) return ask('Adjuntar', 'Una pestaña web no se puede adjuntar: copia el texto de la página y pégalo en el mensaje.', ['Entendido']);
  const nombre = path.split(/[\\/]/).pop();
  if (sensitiveBlocked(nombre)) return ask('Adjuntar', '🔒 El envío a la IA de archivos sensibles está desactivado en ⚙ Ajustes.', ['Entendido']);
  let pages = null;
  if (kind(nombre).ext === 'pdf' && !parsePages($('#convQ').value)) {
    const doc = await (await loadPdfJs()).getDocument(raw(path)).promise;
    pages = await askPages(nombre, doc.numPages);
    if (!pages) return;
  }
  manual = manual.filter(m => m.ruta !== path);
  manual.push({ ruta: path, nombre, pages });
  removed.delete(path); buildContext();
}
const b64 = blob => new Promise((ok, fail) => {
  const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => fail(r.error); r.readAsDataURL(blob);
});
// 👁: la imagen reducida a JPEG ≤ 1568 px (lo que Claude aprovecha; más grande solo gasta tokens)
async function imageForAI(src) {
  const img = new Image(); img.src = src instanceof Blob ? URL.createObjectURL(src) : raw(src);
  try { await img.decode(); } catch { throw new Error('No se pudo abrir la imagen para enviarla a la IA'); }
  const s = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
  const cv = Object.assign(document.createElement('canvas'), { width: Math.round(img.naturalWidth * s), height: Math.round(img.naturalHeight * s) });
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  return { media: 'image/jpeg', data: cv.toDataURL('image/jpeg', .85).split(',')[1] };
}
// Adjuntar un archivo soltado desde el Explorador (sin ruta): PDF por páginas, Word con mammoth, texto
// tal cual y el resto (imágenes, Excel, binarios) por el servidor; muy grandes, solo como referencia.
async function dropExternal(file) {
  const nombre = file.name, ext = kind(nombre).ext;
  if (sensitiveBlocked(nombre)) return ask('Adjuntar', `🔒 ${nombre}: el envío a la IA de archivos sensibles está desactivado en ⚙ Ajustes.`, ['Entendido']);
  let texto, desc = 'desde Windows · solo lectura', extra = {};
  try {
    if (ext === 'pdf') {
      const doc = await (await loadPdfJs()).getDocument({ data: await file.arrayBuffer() }).promise;
      const pages = parsePages($('#convQ').value) || await askPages(nombre, doc.numPages);
      if (!pages) return;
      texto = await pdfText(doc, ...pages);
      desc = (pages[0] === pages[1] ? `pág. ${pages[0]}` : `págs. ${pages[0]}–${pages[1]}`) + ' · ' + desc;
    } else if (ext === 'docx') {
      texto = (await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })).value;
    } else if (!IMG.has(ext) && !/^(xlsx|xlsm|pptx)$/.test(ext) && !new Uint8Array(await file.slice(0, 8192).arrayBuffer()).includes(0)) {
      texto = await file.text();
    } else if (file.size > 25e6) { // no se sube entera solo para saber su nombre y tamaño
      texto = `[Archivo «${nombre}» · ${(file.size / 1e6).toFixed(1)} MB · soltado desde Windows, sin ruta. No es de texto: solo recibes su nombre.]`;
      desc = 'referencia · ' + desc;
    } else { // imágenes, .xlsx, .pptx, binarios: el servidor da su texto o una referencia
      const r = await api('/api/extraer', { nombre, datos: await b64(file) });
      texto = r.texto;
      if (r.ref) desc = 'referencia · ' + desc;
      if (r.imagen) { extra = { imagen: true, file }; extFiles.set(nombre, file); }
    }
  } catch (e) { return ask('No se pudo leer', `${nombre}: ${e.message || e}`, ['Entendido']); }
  dropped = dropped.filter(x => x.nombre !== nombre);
  dropped.push({ nombre, desc, texto, tokens: Math.ceil(texto.length / 4), externo: true, ...extra });
  drawCtx();
}
{
  const P = $('#ia'), carries = e => [...e.dataTransfer.types].some(t => ['text/desklens-path', 'Files', 'text/uri-list'].includes(t));
  P.addEventListener('dragover', e => {
    if (!carries(e)) return;
    e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; P.classList.add('dropping');
  });
  P.addEventListener('dragleave', e => { if (!P.contains(e.relatedTarget)) P.classList.remove('dropping'); });
  P.addEventListener('drop', async e => {
    e.preventDefault(); e.stopPropagation(); P.classList.remove('dropping');
    const uri = e.dataTransfer.getData('text/uri-list'), own = uri.match(/^https?:\/\/[^/]+\/raw\/(.+)$/); // p. ej. una imagen del visor
    const path = e.dataTransfer.getData('text/desklens-path') || (own ? rawPath(own[1]) : '');
    if (path) return dropPath(path);
    const entries = [...e.dataTransfer.items].map(i => i.webkitGetAsEntry?.());
    if (entries.some(x => x?.isDirectory)) return ask('Adjuntar', 'Arrastra archivos, no carpetas (para no enviar cientos de archivos sin querer).', ['Entendido']);
    if (!e.dataTransfer.files.length) return ask('Adjuntar', 'Eso no se puede adjuntar: arrastra un archivo desde el explorador de DeskLens, una pestaña o el Explorador de Windows.', ['Entendido']);
    for (const f of [...e.dataTransfer.files]) await dropExternal(f);
  });
}

// 🤖 Explicar error (consola): solo las últimas ~40 líneas y el comando
function explainError(r) {
  const out = r.trozos.map(t => t[1]).join('').split('\n').slice(-(AJ.ia_explicar_lineas || 40)).join('\n');
  const texto = `Comando: ${r.cmd}\nCarpeta: ${r.cwd}\nCódigo de salida: ${r.codigo}\nÚltimas líneas de la salida:\n${out}`;
  setIA(true);
  consoleCtx = { nombre: 'Salida de la consola', desc: r.label, texto, tokens: Math.ceil(texto.length / 4) };
  $('#convQ').value = 'Explica este error y cómo solucionarlo.';
  convSend();
}

// ✓ Verificar citas: extrae las referencias, las ejecuta con verificar_citas.py y deja el resultado listo para enviar
function findRefs(t) {
  const out = new Set(), book = '(?:[123] )?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+';
  for (const m of t.matchAll(new RegExp(`(${book}) (\\d+):(\\d+)(?:[-–](\\d+))?((?:,\\s*\\d+(?:[-–]\\d+)?)*)`, 'g'))) {
    const [, b, ch, v1, v2, more] = m;
    out.add(`${b} ${ch}:${v1}${v2 ? '-' + v2 : ''}`);
    for (const x of more.matchAll(/(\d+)(?:[-–](\d+))?/g)) out.add(`${b} ${ch}:${x[1]}${x[2] ? '-' + x[2] : ''}`);
  }
  return [...out];
}
// ✓ Verificar citas: ejecuta verificar_citas.py del proyecto con las referencias bíblicas de la respuesta (editables).
function verifyCites(texto) {
  const d = $('#dlg');
  d.className = 'wide'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<b>Verificar citas con verificar_citas.py</b><p class="ok">Una referencia por línea. Corrige o añade las que falten (formato: 1 Samuel 4:4 o 1 Samuel 4:1-3).</p>
    <textarea id="vRefs" spellcheck="false"></textarea>
    <div class="exp-actions"><button class="primary" id="vOk">Verificar</button><button id="vNo">Cancelar</button></div>`;
  $('#vRefs').value = findRefs(texto).join('\n');
  $('#vNo').onclick = () => d.close();
  $('#vOk').onclick = () => {
    const refs = $('#vRefs').value.split('\n').map(s => s.trim()).filter(Boolean);
    d.close();
    if (!refs.length) return;
    const script = conv.verificador, dir = script.replace(/[\\/][^\\/]*$/, '');
    launch(() => api('/api/ejecutar', { ruta: script, args: refs }), 'verificar_citas.py',
      'python verificar_citas.py ' + refs.map(r => `"${r}"`).join(' '), dir, script, r => {
        const out = r.trozos.map(x => x[1]).join('').trim();
        $('#convQ').value = `Resultado de verificar_citas.py (RVR60):\n${out}\n\nUsa solo este texto en las citas y corrige las que no coincidan o salgan como NO ENCONTRADA.`;
        iaRefresh(); $('#convQ').focus();
        flash('Verificación lista en el chat: revísala y pulsa Enviar');
      });
  };
  d.showModal();
}

// ---------- Conectar IA ----------
async function connectDialog(refresh = false) {
  try { await loadIA(refresh); } catch (e) { return ask('Conectar IA', e.message, ['Entendido']); }
  const d = $('#dlg');
  d.className = 'wide'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<b>Conectar IA</b><p class="ok">DeskLens usa los programas oficiales de cada IA con tu propia sesión. No guarda contraseñas ni claves.</p>
    <div id="cRows"></div><div id="cHelp" class="ok"></div>
    <div class="frow">IA predeterminada <select id="cDef"></select> · Límite por petición
      <input id="cLim" type="number" min="100" step="100" style="width:90px;font:inherit;padding:3px 6px"> tokens</div>
    <div class="exp-actions"><button id="cRef">Comprobar</button><button class="primary" id="cOk">Cerrar</button></div>`;
  const help = (t, cmd) => { $('#cHelp').textContent = t; if (cmd) $('#cHelp').append(Object.assign(document.createElement('code'), { textContent: cmd }), ' ', button('Copiar', () => navigator.clipboard.writeText(cmd))); };
  for (const a of iaState.ias) {
    const row = document.createElement('div'); row.className = 'crow';
    const carga = iaState.pref.carga?.[a.id];
    row.innerHTML = `<span></span><span class="ok"></span><span></span>`;
    row.children[0].textContent = `${a.instalada ? (a.sesion ? '●' : '⚠') : '○'} ${a.nombre}`;
    row.children[1].innerHTML = esc(a.instalada ? (a.sesion ? 'conectada' : 'sin sesión') : 'no instalada') +
      `<small>${esc(a.version)}${carga ? ' · carga fija medida ≈ ' + carga + ' tokens' : ''}</small>`;
    const acts = [];
    if (!a.instalada) acts.push(button('Cómo instalar', () => help('Ejecuta en una terminal (DeskLens no instala nada por su cuenta):\n', a.instalar)));
    else if (!a.sesion) acts.push(button('Iniciar sesión', () => { api('/api/ia/login', { ia: a.id }); help('Completa el inicio de sesión en la consola que se abrió y pulsa "Comprobar".'); }));
    // "Probar" también sin sesión detectada: el CLI puede estar autenticado de otra forma (p. ej. clave API)
    if (a.instalada) acts.push(button('Probar', async () => {
          if (await ask(`Probar ${a.nombre}`, `Envía «Responde solo: OK» a ${a.nombre} y mide los tokens que añade el programa. Gasta unos pocos tokens.`, ['Probar', 'Cancelar']) !== 'Probar') return;
          help(`Probando ${a.nombre}…`);
          try { const r = await api('/api/ia/probar', { ia: a.id }); help(r.tokens ? `${a.nombre} respondió. Carga fija ≈ ${r.tokens.entrada} tokens de entrada por petición.` : `${a.nombre} respondió, pero no informa del consumo de tokens.`); connectDialog(); }
          catch (e) { help('Error: ' + e.message); }
        }));
    row.children[2].append(...acts);
    $('#cRows').append(row);
  }
  for (const a of iaState.ias) $('#cDef').append(new Option(a.nombre, a.id));
  $('#cDef').value = iaState.pref.predeterminada; $('#cLim').value = iaState.pref.limite;
  const savePref = async () => { iaState.pref = await api('/api/ia/pref', { predeterminada: $('#cDef').value, limite: $('#cLim').value }); loadIA(); };
  $('#cDef').onchange = $('#cLim').onchange = savePref;
  $('#cRef').onclick = () => connectDialog(true);
  $('#cOk').onclick = () => d.close();
  if (!d.open) d.showModal();
}

// ---------- reglas: Markdown a la izquierda, vista previa a la derecha ----------
function addRule(t, rule, sec) {
  const line = '- ' + rule;
  const m = sec && [...t.matchAll(/^## (.+)$/gm)].find(x => x[1].trim() === sec);
  if (!m) return t.replace(/\n*$/, '\n') + line + '\n';
  const after = m.index + m[0].length, next = t.slice(after).search(/^#{1,2} /m);
  const end = next < 0 ? t.length : after + next;
  return t.slice(0, end).replace(/\n*$/, '\n') + line + '\n' + (end < t.length ? '\n' + t.slice(end) : '');
}
// Modal de reglas.md: editor a la izquierda y vista previa a la derecha; se guarda en el proyecto.
function rulesDialog() {
  const info = rulesInfo?.reglas, proj = rulesInfo?.proyecto;
  if (!info) return;
  const d = $('#dlg');
  d.className = 'rules'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<b></b><div class="rgrid"><div id="rEd"></div><div id="rPrev" class="page"></div></div>
    <form class="frow" id="rAdd">+ Nueva regla: <input id="rNew" placeholder="Ej.: Usar Tailwind, no Bootstrap"><select id="rSec"></select><button>Añadir</button></form>
    <div class="iarow"><span id="rCount" class="ok"></span><div class="exp-actions"><button class="primary" id="rSave">Guardar</button><button id="rCancel">Cancelar</button></div></div>`;
  d.querySelector('b').textContent = 'Reglas · ' + proj.nombre;
  const orig = norm(info.texto || '');
  const cm = CodeMirror($('#rEd'), { value: orig, mode: 'markdown', lineWrapping: true,
    theme: isDark() ? 'material-darker' : 'default' });
  CodeMirror.autoLoadMode(cm, 'markdown');
  const upd = () => {
    const t = cm.getValue(), n = (t.match(/^\s*[-*+]\s+\S/gm) || []).length, tok = Math.ceil(t.length / 4);
    $('#rPrev').innerHTML = DOMPurify.sanitize(marked.parse(t));
    const long = tok > (AJ.reglas_aviso_tokens || 300);
    $('#rCount').textContent = `${n} regla${n === 1 ? '' : 's'} · ≈ ${tok} tokens por petición` + (long ? ' · conviene acortarlas' : '');
    $('#rCount').className = long ? 'warn' : 'ok';
    const S = $('#rSec'), keep = S.value;
    S.innerHTML = '';
    S.append(new Option('al final', ''), ...[...t.matchAll(/^## (.+)$/gm)].map(m => new Option('en ' + m[1].trim(), m[1].trim())));
    S.value = [...S.options].some(o => o.value === keep) ? keep : '';
  };
  cm.on('change', upd); upd();
  $('#rAdd').onsubmit = e => {
    e.preventDefault();
    const r = $('#rNew').value.trim(); if (!r) return;
    cm.setValue(addRule(cm.getValue(), r, $('#rSec').value)); $('#rNew').value = ''; $('#rNew').focus();
  };
  $('#rCancel').onclick = async () => { if (cm.getValue() === orig || await ask('Descartar cambios', '¿Descartar los cambios en las reglas?', ['Descartar', 'Seguir editando'], { danger: true }) === 'Descartar') d.close(); };
  $('#rSave').onclick = async () => {
    const r = await fetch('/api/guardar', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ruta: info.ruta, texto: cm.getValue(), codificacion: info.codificacion, eol: info.eol, mtime: info.mtime }) });
    const res = await r.json();
    if (r.status === 409) return ask('reglas.md cambió', 'Se modificó fuera de este diálogo. Cierra y vuelve a abrir las reglas para no perder ningún cambio.', ['Entendido']);
    if (!r.ok) return ask('No se pudo guardar', res.error, ['Entendido']);
    d.close(); iaOnFile();
    if (edits.has(info.ruta)) flash('Ojo: reglas.md también está abierto en edición');
  };
  d.showModal(); setTimeout(() => cm.refresh(), 0);
}

