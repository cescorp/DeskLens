// ---------- edición ----------
const norm = t => t.replace(/\r\n/g, '\n'); // el editor trabaja con \n; el servidor restaura CRLF al guardar
// Entra en edición de texto: el texto queda en `edits` (sobrevive a cambiar de pestaña) con su original para saber si hay cambios.
function startEdit(path, f) {
  const at = path === cur ? readPos() : null; // dónde estaba leyendo: el editor se abre en esa línea
  edits.set(path, { f, text: norm(f.texto), orig: norm(f.texto), shown: false });
  preview = false;
  (path === cur ? render() : Promise.resolve()).then(() => {
    if (at && editorCM) setTimeout(() => {
      const cm = editorCM, last = cm.lineCount() - 1, top = Math.min(at.top, last), line = Math.min(at.line ?? at.top, last);
      const sp = posGet(path); // la misma línea que dejaste: también su columna
      cm.scrollTo(null, cm.heightAtLine(top, 'local')); cm.setCursor(line, sp && sp.l === line ? sp.c || 0 : 0); cm.focus();
    });
    staleOthers(path); // primero este lado: el otro se enlaza a su editor
  });
}
// Posición en el visor de código: la primera línea visible y la línea elegida (seleccionada, o pulsada si sigue a la vista)
function readPos() {
  const V = $('#view'), C = V?.querySelector('.code'); if (!C) return null;
  const vr = V.getBoundingClientRect(), rows = [...C.querySelectorAll('.cl')], shown = r => r && !r.classList.contains('hid');
  const inView = r => { const b = r.getBoundingClientRect(); return b.bottom > vr.top + 2 && b.top < vr.bottom - 2; };
  const first = rows.find(r => shown(r) && r.getBoundingClientRect().bottom > vr.top + 2);
  const sel = getSelection(), sr = sel.rangeCount && !sel.isCollapsed ? sel.anchorNode?.parentElement?.closest?.('.cl') : null;
  const picked = C.dataset.pick != null ? rows[+C.dataset.pick] : null;
  const line = sr && C.contains(sr) ? +sr.dataset.i : shown(picked) && inView(picked) ? +picked.dataset.i : null;
  return { top: first ? +first.dataset.i : 0, line };
}
// «✎ línea 12: …texto…»: la primera línea distinta entre dos versiones
function textDesc(a, b) {
  const x = a.split('\n'), y = b.split('\n');
  let i = 0; while (i < x.length && i < y.length && x[i] === y[i]) i++;
  const line = (y[i] ?? x[i] ?? '').trim();
  return `✎ Línea ${i + 1}` + (line ? `: ${line.slice(0, 60)}` : y.length < x.length ? ' (borrada)' : '');
}
// Vista previa en vivo (el otro lado edita el archivo): fn se llama 300 ms después de cada pausa al escribir, mientras V
// siga enseñando esta vista; la posición de lectura se mantiene.
function livePreview(ed, V, fn) {
  // la marca de la barra dice si esta vista sigue ahí (la barra se rehace al redibujar el lado; el contenido no sirve:
  // cada puesta al día lo sustituye)
  const tag = Object.assign(document.createElement('span'), { className: 'livetag', textContent: '● Vista previa en vivo', title: 'El otro lado edita este archivo: aquí se ve cómo queda mientras escribes' });
  $('#bar').insertBefore(tag, $('#bar').querySelector('button.primary') || null);
  let t = 0;
  (ed.live ??= new Set()).add(function upd() {
    if (!tag.isConnected) return ed.live.delete(upd);
    clearTimeout(t); t = setTimeout(() => { const y = V.scrollTop; fn(); V.scrollTop = y; }, 300);
  });
}
// ---------- historial de una línea: 💾 ediciones en disco (pasos del historial) y ⎇ commits de git ----------
// [💾N ⎇N] al borde derecho de la línea bajo el ratón (o, sin ratón encima, la del cursor). Los contadores se piden
// 300 ms después de parar en una línea y se guardan por número + texto de la línea (si cambia, se vuelven a pedir).
function lineHistBadge(cm, path) {
  const w = cm.getWrapperElement(), b = Object.assign(document.createElement('button'), { className: 'lhbadge', hidden: true });
  w.append(b);
  const cache = new Map();
  let line = -1, hoverL = -1, t = 0;
  const counts = l => {
    const k = l + '\x01' + cm.getLine(l);
    if (!cache.has(k)) cache.set(k, Promise.all(['disco', 'git'].map(f => api('/api/hist/linea', { ruta: path, texto: cm.getValue(), linea: l + 1, fuente: f })
      .then(r => r.versiones.length, () => 0))));
    return cache.get(k);
  };
  const place = () => {
    if (line < 0 || line >= cm.lineCount() || !b.textContent) return b.hidden = true;
    const top = cm.heightAtLine(line, 'local') - cm.getScrollInfo().top;
    b.hidden = top < 0 || top > w.clientHeight - 16; b.style.top = top + 'px';
  };
  const want = () => {
    const l = hoverL >= 0 ? hoverL : cm.getCursor().line;
    if (l === line && !b.hidden) return place();
    line = l; b.hidden = true; b.textContent = ''; clearTimeout(t);
    t = setTimeout(async () => {
      const [d, g] = await counts(l);
      if (l !== line || !w.isConnected) return;
      b.innerHTML = (d ? `<span class="lhd">💾${d}</span>` : '') + (g ? `<span class="lhg">⎇${g}</span>` : '');
      b.title = `Historial de la línea ${l + 1}: ${d} edicion${d === 1 ? '' : 'es'} en disco · ${g} commit${g === 1 ? '' : 's'} de git`;
      place();
    }, 300);
  };
  cm.on('cursorActivity', want); cm.on('scroll', place); cm.on('change', () => cache.clear());
  cm.lhReset = () => { cache.clear(); line = -1; want(); }; // tras cada paso nuevo del historial
  w.addEventListener('mousemove', e => { if (e.target === b || b.contains(e.target)) return; const l = cm.coordsChar({ left: e.clientX, top: e.clientY }, 'window').line; if (l !== hoverL) { hoverL = l; want(); } });
  w.addEventListener('mouseleave', () => { hoverL = -1; want(); });
  b.onmousedown = e => e.preventDefault(); // no mueve el cursor del editor
  b.onclick = () => lineHistDialog({ path, n: line + 1, texto: cm.getValue(), cm });
}
// Modal del historial de una línea: pestañas 💾 (azul) y ⎇ (morado), lista a la izquierda y antes/después a la derecha.
// st: { path, n, texto, cm, tab, i } — se conserva para que «← Volver» deje la misma pestaña y versión.
async function lineHistDialog(st) {
  const d = $('#dlg'), rel = crumbParts(st.path).slice(1).join('/') || st.path.split(/[\\/]/).pop();
  st.tab ??= LS('desklens.lineahist') || 'disco'; st.i ??= 0;
  d.className = 'sets lhist'; d.oninput = d.onchange = null; d.onclose = null;
  const now = st.texto.split('\n')[st.n - 1] ?? '';
  d.innerHTML = `<header><b>Historial de la línea ${st.n}</b><span class="gc">${esc(rel)}</span><span class="sp"></span>
      <button class="small" data-ctx>⤢ Ver en su contexto</button><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="lhnow">Ahora: <code>${esc(now) || '<i>(vacía)</i>'}</code></div>
    <div class="lhtabs"><button data-t="disco" class="lhd">💾 Ediciones en disco <span>⏳</span></button><button data-t="git" class="lhg">⎇ Commits de git <span>⏳</span></button></div>
    <div class="lhbody"><nav></nav><section></section></div>`;
  if (!d.open) d.showModal();
  d.querySelector('[data-x]').onclick = () => d.close();
  st.data ??= {};
  const load = f => st.data[f] ??= api('/api/hist/linea', { ruta: st.path, texto: st.texto, linea: st.n, fuente: f }).catch(e => ({ versiones: [], error: e.message }));
  const nav = d.querySelector('nav'), det = d.querySelector('section');
  const tabs = d.querySelectorAll('.lhtabs button');
  const draw = async () => {
    tabs.forEach(b => b.classList.toggle('on', b.dataset.t === st.tab));
    d.querySelector('.lhbody').className = 'lhbody ' + (st.tab === 'disco' ? 'lhd' : 'lhg');
    nav.innerHTML = '<p class="gc">Cargando…</p>'; det.innerHTML = '';
    const tab = st.tab, r = await load(tab);
    if (tab !== st.tab || !d.classList.contains('lhist')) return;
    const vs = r.versiones;
    if (!vs.length) {
      nav.innerHTML = ''; d.querySelector('[data-ctx]').disabled = true;
      det.innerHTML = `<p class="gc lhempty">${esc(r.error || (tab === 'disco' ? 'Esta línea no se ha editado aquí (o su historial ya se borró).'
        : r.git === false ? 'El archivo no está en git.' : r.sin_commit ? 'Esta línea aún no está en ningún commit.' : 'Sin commits que toquen esta línea.'))}</p>`;
      return;
    }
    d.querySelector('[data-ctx]').disabled = false;
    st.i = Math.min(st.i, vs.length - 1);
    nav.innerHTML = vs.map((v, i) => `<a data-i="${i}" class="${i === st.i ? 'on' : ''}">${tab === 'disco'
      ? `<b>💾 ${esc(lhWhen(v))}</b><span>${v.id === 'ahora' ? 'sin guardar' : v.antes == null ? 'aquí empieza' : v.guardado ? 'guardado' : 'paso'} · línea ${v.linea}</span>`
      : `<b>⎇ ${esc(lhWhen(v))} · ${esc(v.autor)}</b><span>«${esc(v.mensaje)}»${v.antes == null ? ' · creada' : ''}</span>`}</a>`).join('');
    nav.querySelectorAll('a').forEach(a => a.onclick = () => { st.i = +a.dataset.i; draw(); });
    const v = vs[st.i];
    await loadMerge().catch(() => {}); // diff_match_patch, para pintar las palabras exactas
    det.innerHTML = `<p class="lhhead">${tab === 'disco' ? `💾 ${esc(lhWhen(v))} · ${v.id === 'ahora' ? 'sin guardar' : esc(v.desc || 'paso')} · línea ${v.linea}`
        : `⎇ <code>${v.hash.slice(0, 7)}</code> <button class="small" data-copyh title="Copiar el hash">⧉</button> · ${esc(v.autor)} · ${esc(lhWhen(v))} · línea ${v.linea}<br><b>«${esc(v.mensaje)}»</b>`}</p>
      <div class="lhdiff">${lhDiff(v.antes, v.texto)}</div>
      <p class="gc lhfoot">${tab === 'disco' ? `Solo en esta PC · el historial se borra a los ${AJ.historial_dias || 7} días sin editar el archivo (⚙ Ajustes)` : esc(v.rel)}</p>
      <div class="exp-actions">${tab === 'disco' ? '<button data-back>↩ Volver a esta versión</button>' : '<button data-commit>⇆ Ver el commit entero</button>'}
        <button data-copy>⧉ Copiar</button><button data-ctx2>⤢ Ver en su contexto</button></div>`;
    det.querySelector('[data-copy]').onclick = () => copyText(v.texto, 'Línea copiada');
    det.querySelector('[data-ctx2]').onclick = () => lineHistContext(st, vs);
    det.querySelector('[data-copyh]')?.addEventListener('click', () => copyText(v.hash, 'Hash copiado'));
    det.querySelector('[data-commit]')?.addEventListener('click', () => lineHistCommit(st, v));
    det.querySelector('[data-back]')?.addEventListener('click', () => {
      const cm = st.cm, i = st.n - 1;
      if (!cm?.getWrapperElement().isConnected || cm.getLine(i) !== now) return ask('Volver a esta versión', 'El editor cambió desde que abriste el historial: vuelve a abrirlo.', ['Entendido']);
      cm.replaceRange(v.texto, { line: i, ch: 0 }, { line: i, ch: now.length }); d.close(); cm.focus();
      flash(`✓ Línea ${st.n} como en ${lhWhen(v)} · sin guardar`);
    });
  };
  tabs.forEach(b => b.onclick = () => { st.tab = b.dataset.t; st.i = 0; LS('desklens.lineahist', st.tab); draw(); });
  d.querySelector('[data-ctx]').onclick = async () => { const r = await load(st.tab); if (r.versiones.length) lineHistContext(st, r.versiones); };
  for (const f of ['disco', 'git']) load(f).then(r => { const s = d.querySelector(`.lhtabs [data-t=${f}] span`); if (s) s.textContent = r.versiones.length; });
  draw();
}
const lhWhen = v => typeof v.fecha === 'number' ? `${dayKey(v.fecha)} ${hhmm(v.fecha)}` : v.id === 'ahora' ? 'Ahora' : (() => { const t = Date.parse(v.fecha.replace(' ', 'T')) / 1000; return t ? `${dayKey(t)} ${hhmm(t)}` : v.fecha; })();
// antes → después de una línea, con las palabras exactas pintadas (diff_match_patch si está; si no, las líneas enteras)
function lhDiff(a, b) {
  if (a == null) return `<div class="lhadd">+ ${esc(b)}</div><p class="gc">La línea se creó aquí.</p>`;
  if (typeof diff_match_patch !== 'function') return `<div class="lhdel">− ${esc(a)}</div><div class="lhadd">+ ${esc(b)}</div>`;
  const dmp = new diff_match_patch(), ds = dmp.diff_main(a, b); dmp.diff_cleanupSemantic(ds);
  const side = keep => ds.filter(([op]) => op !== -keep).map(([op, s]) => op ? `<mark>${esc(s)}</mark>` : esc(s)).join('');
  return `<div class="lhdel">− ${side(-1)}</div><div class="lhadd">+ ${side(1)}</div>`;
}
// «Ver en su contexto»: el archivo entero en esa versión, la línea resaltada y lo demás atenuado; ◀ ▶ entre versiones
async function lineHistContext(st, vs) {
  const d = $('#dlg'), v = vs[st.i], git = st.tab === 'git';
  d.className = 'sets lhist lhctx ' + (git ? 'lhg' : 'lhd');
  d.innerHTML = `<header><button class="small" data-back>← Volver al historial de la línea</button><b>Línea ${v.linea} en «${esc(git ? v.mensaje : lhWhen(v))}»</b>
      <span class="gc">${git ? `⎇ ${v.hash.slice(0, 7)} · ${esc(v.autor)} · ${esc(lhWhen(v))}` : '💾 ' + esc(lhWhen(v))}</span><span class="sp"></span>
      <button class="small" data-p ${st.i >= vs.length - 1 ? 'disabled' : ''} title="Versión anterior de la línea">◀ anterior</button>
      <button class="small" data-n ${st.i <= 0 ? 'disabled' : ''} title="Versión siguiente de la línea">siguiente ▶</button><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="lhcode"><p class="gc" style="padding:16px">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-back]').onclick = () => lineHistDialog(st);
  d.querySelector('[data-p]').onclick = () => { st.i++; lineHistContext(st, vs); };
  d.querySelector('[data-n]').onclick = () => { st.i--; lineHistContext(st, vs); };
  let text;
  try {
    text = git ? (await api(`/api/git/version?ruta=${encodeURIComponent(st.path)}&hash=${v.hash}&rel=${encodeURIComponent(v.rel)}`)).texto
      : v.id === 'ahora' ? st.texto : await (await fetch(histUrl(st.path, v.id))).text();
  } catch (e) { d.querySelector('.lhcode').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  if (!d.classList.contains('lhctx') || vs[st.i] !== v) return;
  const html = hlLines(norm(text), kind(st.path).lang), at = v.linea - 1;
  const box = d.querySelector('.lhcode');
  box.innerHTML = `<div class="code"><pre class="nums">${html.map((_, i) => `<div class="${i === at ? 'on' : ''}">${i + 1}</div>`).join('')}</pre>`
    + `<pre><code class="hljs">${html.map((l, i) => `<div class="${i === at ? 'on' : ''}">${l || ' '}</div>`).join('')}</code></pre></div>`;
  const row = box.querySelector('code .on'); if (row) box.scrollTop = row.offsetTop - box.clientHeight / 2;
}
// «⇆ Ver el commit entero»: mensaje, autor y archivos del commit, con ← Volver al historial de la línea
async function lineHistCommit(st, v) {
  const d = $('#dlg');
  d.className = 'sets lhist lhctx lhg';
  d.innerHTML = `<header><button class="small" data-back>← Volver al historial de la línea</button><b>⎇ ${v.hash.slice(0, 7)} · «${esc(v.mensaje)}»</b>
      <span class="gc">${esc(v.autor)} · ${esc(lhWhen(v))}</span><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="lhcode" style="padding:12px 20px"><p class="gc">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-back]').onclick = () => lineHistDialog(st);
  let r;
  try { r = await api(`/api/git/archivos?ruta=${encodeURIComponent(st.path)}&hash=${v.hash}`); }
  catch (e) { d.querySelector('.lhcode').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  if (!d.classList.contains('lhctx')) return;
  d.querySelector('.lhcode').innerHTML = `<p class="gc">${r.archivos.length} archivo${r.archivos.length === 1 ? '' : 's'}</p><table class="gdtab"><thead><tr><th>Estado</th><th>Archivo</th><th class="num">+</th><th class="num">−</th></tr></thead><tbody>`
    + r.archivos.map(f => `<tr class="${f.rel === v.rel ? 'lhme' : ''}"><td><span class="gst" data-s="${esc(f.estado)}">${esc(f.estado)}</span></td><td class="gn">${esc(f.rel)}</td>`
      + (f.mas == null ? '<td class="num gc" colspan="2">binario</td>' : `<td class="num"><i>+${f.mas}</i></td><td class="num"><em>−${f.menos}</em></td>`) + '</tr>').join('') + '</tbody></table>';
}
// Editor CodeMirror del texto en edición: modo por extensión, buscar de DeskLens, copia de recuperación al
// escribir y un paso del historial tras cada pausa.
function editorView(V, ed, name, path) {
  V.className = 'flush';
  const cm = CodeMirror(V, { value: ed.text, lineNumbers: true, matchBrackets: true, indentUnit: AJ.editor_tab || 4, tabSize: AJ.editor_tab || 4, lineWrapping: wrapOn(),
    theme: isDark() ? 'material-darker' : 'default', foldGutter: true, styleActiveLine: { nonEmpty: false }, gutters: ['cm-bp', 'CodeMirror-linenumbers', 'CodeMirror-foldgutter'],
    foldOptions: { rangeFinder: foldFinder, widget: '⋯', minFoldSize: 1 },
    // se SUMAN a los de siempre (mover/duplicar línea, cursores, Ctrl+D, Esc, Alt+Z…): un extraKeys propio reemplaza
    // CodeMirror.defaults.extraKeys entero, y así se perdieron entre v1.96 y v1.136
    extraKeys: { ...CodeMirror.defaults.extraKeys, 'Shift-Ctrl-[': 'fold', 'Shift-Ctrl-]': 'unfold' } });
  // el otro lado edita el mismo archivo: este usa un documento enlazado al suyo (lo escrito sale en los dos, un solo
  // ↶; cada lado con su cursor y su desplazamiento)
  const twin = panes.find((p, i) => i !== active && p.cur === path && p.editorCM?.getWrapperElement().isConnected)?.editorCM;
  if (twin) cm.swapDoc(twin.getDoc().linkedDoc({ sharedHist: true }));
  // cursor y desplazamiento donde los dejaste (también tras cerrar la pestaña o DeskLens); si vienes de leer, startEdit
  // lo pone después en la línea que mirabas. Se guardan al moverte (posSave espera a que te quedes quieto).
  const sp = posGet(path), last = cm.lineCount() - 1;
  if (sp) { cm.setCursor(Math.min(sp.l ?? sp.t ?? 0, last), sp.c || 0); cm.scrollTo(null, cm.heightAtLine(Math.min(sp.t ?? 0, last), 'local')); }
  const posAqui = () => { const c = cm.getCursor(); posSave(path, { l: c.line, c: c.ch, t: cm.lineAtHeight(cm.getScrollInfo().top, 'local') }); };
  cm.on('cursorActivity', posAqui); cm.on('scroll', posAqui);
  // plegado: se guarda al plegar o desplegar; al abrir, se recupera cuando el modo ya cargó (lo usa para encontrar el bloque)
  const foldList = () => cm.getAllMarks().filter(m => m.__isFold).map(m => m.find()?.from.line).filter(l => l != null).map(l => [l, cm.getLine(l).trim()]);
  let foldReady = false; const foldKeep = () => { if (foldReady && !isUntitled(path)) foldSave(path, foldList()); };
  cm.on('fold', foldKeep); cm.on('unfold', foldKeep);
  setTimeout(() => { const lines = cm.getValue().split('\n');
    for (const sv of foldStore()[path] || []) { const l = foldAnchor(lines, sv); if (l >= 0) cm.foldCode(CodeMirror.Pos(l, 0), null, 'fold'); }
    foldReady = true; }, 500);
  foldButtons(() => { cm.operation(() => CodeMirror.commands.foldAll(cm)); foldKeep(); }, () => { cm.operation(() => CodeMirror.commands.unfoldAll(cm)); foldKeep(); });
  const symLang = kind(name.toLowerCase().endsWith('.blade.php') ? 'x.html' : name).lang;
  let syms = codeSymbols(cm.getValue().split('\n'), symLang), symT = 0;
  const symUpd = symBar(name, () => syms, n => { cm.setCursor(n, 0); cm.scrollIntoView(null, 120); cm.focus(); });
  cm.on('cursorActivity', () => symUpd(cm.getCursor().line));
  cm.on('change', () => { clearTimeout(symT); symT = setTimeout(() => { syms = codeSymbols(cm.getValue().split('\n'), symLang); symUpd(cm.getCursor().line); }, 400); });
  symUpd(0);
  if (!isUntitled(path)) { bpEditor(cm, path); lineHistBadge(cm, path); }
  if (dbgAt?.path.toLowerCase() === path.toLowerCase()) setTimeout(() => dbgPaint({ path: dbgAt.path, line: dbgAt.line }));
  const info = CodeMirror.findModeByFileName(name.toLowerCase().endsWith('.blade.php') ? 'x.php' : name);
  if (info) { cm.setOption('mode', info.mime || info.mimes?.[0]); CodeMirror.autoLoadMode(cm, info.mode); }
  editorCM = cm;
  cm.on('cursorActivity', () => {
    sel = { path, start: cm.indexFromPos(cm.getCursor('from')), end: cm.indexFromPos(cm.getCursor('to')) };
    iaRefresh();
  });
  // historial: un paso cada vez que se deja de escribir (ponytail: guarda el texto entero; los .md y .py pesan poco)
  const fresh = ed.histLast === undefined;
  if (fresh) ed.histLast = ed.orig;
  const flush = async () => {
    clearTimeout(ed.histT); ed.histT = 0;
    if (ed.text === ed.histLast) return;
    const desc = textDesc(ed.histLast, ed.text);
    ed.histLast = ed.text; await histStep(path, desc, ed.text);
    cm.lhReset?.(); // [💾N ⎇N]: hay un paso más
  };
  if (!isUntitled(path)) histUse(path, async id => {
    const t = await (await fetch(histUrl(path, id))).text();
    ed.histLast = t; ed.restoring = true; ed.text = t;
    if (editorCM === cm) cm.setValue(t);
    ed.restoring = false; ed.shown = isDirty(ed); renderTabs();
  }, fresh).then(h => h.flush = flush);
  cm.on('change', () => {
    ed.text = cm.getValue(); ed.live?.forEach(fn => fn());
    if (!ed.restoring && !isUntitled(path)) { clearTimeout(ed.histT); ed.histT = setTimeout(flush, (AJ.historial_pausa_seg || 2) * 1000); }
    backupSoon(path); // copia de recuperación (como Notepad++)
    pinTab(path); // modificar fija la pestaña
    if (isDirty(ed) !== ed.shown) { ed.shown = isDirty(ed); renderTabs(); }
  });
  findAttach(cmFind(cm));
  if (!findSt.get(path)?.open) cm.focus();
}

// ---------- buscar y reemplazar (como VS Code): uno por pestaña, flota arriba a la derecha de la vista ----------
// Cada vista da un «proveedor»: editor (CodeMirror, con reemplazar), PDF (todas las páginas) o el texto de la vista en lectura.
const findSt = new Map(); // ruta → { q, r, c: Aa, w: palabra, x: regex, a: sin tildes, p: conservar mayúsculas, s: en selección, sel, open, repl }
let findP = null, findN = 0, findI = -1, findSeq = 0;
const FIND_MAX = 20000; // ponytail: tope de coincidencias; más allá se cuenta «20000+» y no se marcan
const foldCh = c => c.normalize('NFD').replace(/[̀-ͯ]/g, '');
const findState = () => { if (!findSt.has(cur)) findSt.set(cur, { q: '', r: '' }); return findSt.get(cur); };
function findRe(st) { // null: nada que buscar · undefined: expresión regular mal escrita
  if (!st.q) return null;
  const lit = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // v: «varias palabras» (al abrir un resultado del buscador de la izquierda): cada palabra por su cuenta, no la frase
  let src = st.x ? st.q : st.v ? st.q.trim().split(/\s+/).map(lit).join('|') : lit(st.q);
  if (st.a) src = foldCh(src);
  if (st.w) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
  try { return new RegExp(src, 'gmu' + (st.c ? '' : 'i')); } catch { return undefined; }
}
// Coincidencias [{s, e, m}] en posiciones del texto original (con «á» se busca sobre el texto sin tildes)
function findIn(text, re, st, from = 0, to = text.length) {
  let t = text, map = null;
  if (st.a) {
    map = []; t = '';
    for (let i = 0; i < text.length; i++) { const f = foldCh(text[i]); for (let k = 0; k < f.length; k++) map.push(i); t += f; }
    map.push(text.length);
  }
  const out = []; let m; re.lastIndex = 0;
  while ((m = re.exec(t)) && out.length < FIND_MAX) {
    if (!m[0].length) { re.lastIndex++; continue; }
    const s = map ? map[m.index] : m.index, e = map ? map[m.index + m[0].length - 1] + 1 : m.index + m[0].length;
    if (s >= from && e <= to) out.push({ s, e, m });
  }
  return out;
}
// Texto de reemplazo: $1 $& en modo .*, y «AB» copia mayúsculas (TODO, todo o Primera) de lo encontrado
function findRepl(st, h, orig) { // ponytail: con «á», $1 lleva el grupo sin tildes
  let r = st.r || '';
  if (st.x) r = r.replace(/\$(\$|&|\d+)/g, (_, g) => g === '$' ? '$' : g === '&' ? orig : h.m[+g] ?? '').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
  if (st.p && r && /\p{L}/u.test(orig)) {
    if (orig === orig.toUpperCase()) r = r.toUpperCase();
    else if (orig === orig.toLowerCase()) r = r.toLowerCase();
    else if (orig[0] === orig[0].toUpperCase()) r = r[0].toUpperCase() + r.slice(1);
  }
  return r;
}
// Rangos del DOM para el texto de `root` (un <br> cuenta como salto de línea): lectura y capa de texto del PDF
function domHits(root, re, st) {
  const segs = [], W = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n =>
    n.nodeType === 3 ? 1 : n.tagName === 'BR' ? 1 : n.matches('script,style,#find,.itools,.pthumbs,.nums') ? 2 : 3 });
  let text = '';
  for (let n; (n = W.nextNode());) { const t = n.nodeType === 3 ? n.data : '\n'; segs.push({ n, at: text.length, len: t.length }); text += t; }
  const seg = pos => { let lo = 0, hi = segs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; segs[m].at <= pos ? lo = m : hi = m - 1; } return segs[lo]; };
  const out = findIn(text, re, st).map(h => {
    const r = new Range(), a = seg(h.s), b = seg(h.e - 1);
    a.n.nodeType === 3 ? r.setStart(a.n, h.s - a.at) : r.setStartBefore(a.n);
    b.n.nodeType === 3 ? r.setEnd(b.n, h.e - b.at) : r.setEndAfter(b.n);
    r._s = h.s; // posición en el texto: para ctxPick
    return r;
  });
  out.text = text;
  return out;
}
// Índice de la coincidencia que cae en el fragmento del buscador (ctx, con [[marcas]]), o -1. Se buscan unas palabras
// alrededor de la primera marca separadas por lo que sea (puntuación, **, saltos), sin tildes ni mayúsculas; la primera
// y la última del fragmento se saltan porque pueden venir cortadas.
function ctxPick(text, starts, ctx) {
  const W = /[\p{L}\p{N}]+/gu, words = ctx.replace(/\[\[|\]\]/g, '').match(W) || [];
  const before = (ctx.slice(0, ctx.indexOf('[[')).match(W) || []).length;
  const a = Math.max(before ? 1 : 0, before - 3), core = words.slice(a, Math.min(words.length - 1, a + 8));
  if (core.length < 2) return -1;
  const at = findIn(text, new RegExp(core.map(foldCh).join('[^\\p{L}\\p{N}]+'), 'giu'), { a: true })[0]?.s;
  return at == null ? -1 : starts.findIndex(s => s >= at);
}
// Rayas al borde derecho de la vista de lectura: una por coincidencia (la actual más marcada); clic, salta a ella.
// ponytail: se colocan al buscar y al saltar; si la ventana cambia de tamaño se recolocan con la siguiente búsqueda.
function findTicks(V, hits, cur, go) {
  document.getElementById('fticks')?.remove();
  if (!hits.length) return;
  const R = V.getBoundingClientRect(), B = Object.assign(document.createElement('div'), { id: 'fticks' });
  Object.assign(B.style, { top: R.top + 'px', height: V.clientHeight + 'px', left: R.left + V.clientWidth - 10 + 'px' });
  hits.forEach((r, i) => {
    const y = (r.getBoundingClientRect().top - R.top + V.scrollTop) / V.scrollHeight * V.clientHeight;
    const t = Object.assign(document.createElement('i'), { className: i === cur ? 'on' : '', title: `${i + 1} de ${hits.length}` });
    t.style.top = Math.min(y, V.clientHeight - 3) + 'px'; t.onclick = () => go(i); B.append(t);
  });
  document.body.append(B);
}
const hlSet = (name, ranges) => ranges?.length ? CSS.highlights.set(name, new Highlight(...ranges)) : CSS.highlights.delete(name);
function scrollToRange(r, V = $('#view')) {
  const a = r.getBoundingClientRect(), R = V.getBoundingClientRect();
  if (a.top < R.top + 60 || a.bottom > R.bottom - 20) V.scrollTop += a.top - R.top - V.clientHeight / 3;
}
function domFind(V) { // vista en lectura: solo buscar
  let hits = [];
  const go = i => { findI = i; P.show(i); findCount(); };
  const P = {
    search(re, st) { hits = domHits(V, re, st); hlSet('fall', hits); findTicks(V, hits, -1, go); return hits.length; },
    near() { const top = V.getBoundingClientRect().top; const i = hits.findIndex(r => r.getBoundingClientRect().top >= top); return Math.max(i, 0); },
    pick: ctx => ctxPick(hits.text || '', hits.map(r => r._s), ctx),
    show(i) { hlSet('fcur', [hits[i]]); scrollToRange(hits[i], V); findTicks(V, hits, i, go); },
    clear() { hits = []; hlSet('fall'); hlSet('fcur'); findTicks(V, []); }
  };
  return P;
}
function cmFind(cm) { // editor: marcas, rayas en la barra de scroll y reemplazar
  let hits = [], marks = [], t = 0;
  const ann = cm.annotateScrollbar?.({ className: 'cm-fbar' }), pos = i => cm.posFromIndex(i);
  cm.on('changes', () => { if (findP?.cm === cm && findState().open && !$('#find').hidden) { clearTimeout(t); t = setTimeout(() => findRun(false, true), 250); } });
  const P = {
    cm, replace: true,
    search(re, st) {
      const text = cm.getValue(), [a, b] = st.s && st.sel || [0, text.length];
      hits = findIn(text, re, st, a, b);
      cm.operation(() => { marks.forEach(m => m.clear()); marks = hits.slice(0, 3000).map(h => cm.markText(pos(h.s), pos(h.e), { className: 'cm-fmatch' })); });
      ann?.update(hits.map(h => ({ from: pos(h.s), to: pos(h.e) })));
      return hits.length;
    },
    near() { const c = cm.indexFromPos(cm.getCursor('from')); const i = hits.findIndex(h => h.s >= c); return i < 0 ? 0 : i; },
    pick: ctx => ctxPick(cm.getValue(), hits.map(h => h.s), ctx),
    show(i) { const h = hits[i]; cm.setSelection(pos(h.s), pos(h.e)); cm.scrollIntoView({ from: pos(h.s), to: pos(h.e) }, 80); },
    selText: () => cm.getSelection(),
    selRange: () => cm.somethingSelected() ? [cm.indexFromPos(cm.getCursor('from')), cm.indexFromPos(cm.getCursor('to'))] : null,
    replaceOne(i, st) { const h = hits[i]; if (h) cm.replaceRange(findRepl(st, h, cm.getRange(pos(h.s), pos(h.e))), pos(h.s), pos(h.e), '+find'); },
    replaceAll(st) { // un solo cambio: un solo Ctrl+Z
      if (!hits.length) return 0;
      const text = cm.getValue(), a = hits[0].s, b = hits.at(-1).e;
      let out = '', at = a;
      for (const h of hits) { out += text.slice(at, h.s) + findRepl(st, h, text.slice(h.s, h.e)); at = h.e; }
      cm.replaceRange(out, pos(a), pos(b), '+find');
      return hits.length;
    },
    clear() { cm.operation(() => marks.forEach(m => m.clear())); marks = []; hits = []; ann?.update([]); }
  };
  return P;
}
CodeMirror.commands.desklensFind = cm => cm === editorCM ? findOpen(false) : cm.execCommand('find');
CodeMirror.commands.desklensReplace = cm => cm === editorCM ? findOpen(true) : cm.execCommand('replace');
CodeMirror.commands.desklensEsc = cm => {
  if (cm.listSelections().length > 1) return cm.execCommand('singleSelection');
  if (cm === editorCM && !$('#find').hidden) return findClose();
  return CodeMirror.Pass;
};
Object.assign(CodeMirror.defaults.extraKeys ||= {}, { 'Ctrl-F': 'desklensFind', 'Ctrl-H': 'desklensReplace', Esc: 'desklensEsc', 'Alt-Z': () => toggleWrap() });

// Ajuste de línea (Alt+Z, como VS Code): editor y comparador; se recuerda
// Windows (indicador del cursor, dictado, teclado táctil, asas de selección) pone su marca donde está el cursor del
// cuadro de texto invisible de CodeMirror. Ese cuadro vive en un contenedor de 3 px con overflow:hidden que el
// navegador desplaza para «mostrar» lo que se escribe, y el desplazamiento se queda: el cuadro (y la marca) acababa a
// la izquierda y arriba del cursor visible, más cuanto más se escribía. En todos los editores se deja siempre en 0.
CodeMirror.defineInitHook(cm => {
  const w = cm.getInputField().parentNode, pin = () => { if (w.scrollLeft || w.scrollTop) { w.scrollLeft = 0; w.scrollTop = 0; } };
  w.addEventListener('scroll', pin); cm.on('cursorActivity', pin); cm.on('change', pin);
});
const wrapOn = () => LS('desklens.wrap') === '1';
let cmpWrap = null; // el comparador abierto se vuelve a dibujar con el ajuste nuevo
let codeWrap = null; // el visor de código en lectura (codeView) también parte las líneas
function toggleWrap() {
  const on = !wrapOn(); LS('desklens.wrap', on ? '1' : '');
  editorCM?.setOption('lineWrapping', on); cmpWrap?.(); codeWrap?.();
  flash(`Ajuste de línea ${on ? 'activado' : 'desactivado'} (Alt+Z)`);
}
addEventListener('keydown', e => { // fuera del editor (p. ej. en el comparador); dentro, ya lo hizo CodeMirror
  if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'z' && !e.defaultPrevented && !e.target.closest?.('input, textarea')) { e.preventDefault(); toggleWrap(); }
});

// La vista nueva trae su proveedor (null: se oculta); si la pestaña tenía el buscador abierto, vuelve con lo mismo
function findAttach(p) {
  findP?.clear(); findP = p; findN = 0; findI = -1;
  if (p && findSt.get(cur)?.open) { findDraw(); findRun(true); } else $('#find').hidden = true;
}
// Abre la barra de buscar (repl: también reemplazar) con lo seleccionado; false si la pestaña no se puede buscar (web).
function findOpen(repl) {
  if (!cur || isWeb(cur)) return false; // web de otro origen: no se puede leer; Ctrl+F sigue al buscador del navegador
  const st = findState();
  if (repl && !findP?.replace && curFile?.texto != null && !curFile.truncado && !edits.has(cur) && kind(curFile.nombre).ext !== 'pdf') { // en lectura: Ctrl+H pasa a edición
    Object.assign(st, { open: true, repl: true }); startEdit(cur, curFile); return true;
  }
  if (!findP && curFile && !wedit && !iedit && !pedit) findP = domFind($('#view')); // pulsado antes de que la vista enganchara el suyo
  if (!findP) return false;
  const s = findP.selText?.() ?? String(getSelection());
  if (s && !s.includes('\n') && s.length < 200) st.q = s;
  Object.assign(st, { open: true, repl: !!repl && !!findP.replace });
  findDraw(); $('#fq').focus(); $('#fq').select(); findRun(true);
  return true;
}
function findClose() {
  const st = findSt.get(cur); if (st) st.open = false;
  $('#find').hidden = true; findP?.clear(); findN = 0; findI = -1;
  findP?.cm?.focus();
}
// Coloca la barra de buscar bajo la cabecera de la vista y refleja sus opciones (Aa, palabra, .*, á).
function findDraw() {
  const F = $('#find'), st = findState(), V = $('#view');
  F.hidden = false;
  F.style.top = V.offsetTop + 8 + (V.querySelector('.itools')?.offsetHeight || 0) + 'px';
  F.classList.toggle('repl', !!st.repl && !!findP?.replace);
  F.classList.toggle('norepl', !findP?.replace);
  F.classList.toggle('nosel', !findP?.selRange);
  $('#fq').value = st.q; $('#fr').value = st.r;
  F.querySelectorAll('[data-o]').forEach(b => b.classList.toggle('on', !!st[b.dataset.o]));
}
// Busca con lo escrito y marca las coincidencias; near: salta a la más cercana a lo que se ve.
// quieto: al escribir en el editor con la barra abierta solo se recuentan y repintan las marcas; mover la selección a la
// coincidencia llevaba el cursor allí y la siguiente letra la sobrescribía.
async function findRun(near, quieto = false) {
  const st = findState(), seq = ++findSeq, re = findRe(st);
  $('#find').classList.toggle('bad', re === undefined);
  if (!re) { findP?.clear(); findN = 0; findI = -1; return findCount(); }
  const n = await findP.search(re, st, seq);
  if (seq !== findSeq) return;
  findN = n; findI = n ? (near || quieto || findI < 0 ? findP.near() : Math.min(findI, n - 1)) : -1;
  if (quieto) return findCount(); // «N de M»: la siguiente desde el cursor, sin moverlo
  if (n && st.ctx) { const k = findP.pick?.(st.ctx) ?? -1; if (k >= 0) findI = k; st.ctx = null; } // recién abierto desde el buscador
  if (findI >= 0) findP.show(findI);
  findCount();
}
function findCount() {
  const st = findState();
  $('#fcount').textContent = !st.q ? '' : !findN ? 'Sin resultados' : `${findI + 1} de ${findN}${findN >= FIND_MAX ? '+' : ''}`;
  $('#find').classList.toggle('none', !!st.q && !findN);
}
function findGo(d) {
  if (!findN) return;
  findI = (findI + d + findN) % findN; findP.show(findI); findCount();
}
function findReplace(all) {
  const st = findState();
  if (!findP?.replace || !findN) return;
  if (all) { const n = findP.replaceAll(st); flash(`⇄ ${n} reemplazo${n === 1 ? '' : 's'}`); }
  else findP.replaceOne(findI, st);
  findRun(false); // la siguiente coincidencia ocupa el mismo número
}
{ // el cuadro: se crea una vez y sirve a todas las pestañas
  const F = document.createElement('div');
  F.id = 'find'; F.hidden = true;
  F.innerHTML = `<button class="ftog" title="Mostrar u ocultar reemplazar (Ctrl+H)">›</button>
    <div class="frow"><div class="fbox"><input id="fq" placeholder="Buscar" aria-label="Buscar" autocomplete="off">
      <button data-o="c" title="Coincidir mayúsculas y minúsculas (Alt+C)">Aa</button><button data-o="w" title="Solo palabras completas (Alt+W)"><u>ab</u></button><button data-o="x" title="Expresión regular (Alt+R)">.*</button><button data-o="a" title="No distinguir tildes: á = a">á</button></div>
      <span id="fcount"></span><button data-f="prev" title="Anterior (Mayús+Enter · Mayús+F3)">↑</button><button data-f="next" title="Siguiente (Enter · F3)">↓</button><button data-o="s" class="fsel" title="Buscar en la selección (Alt+L)">≡</button><button data-f="close" title="Cerrar (Esc)">✕</button></div>
    <div class="frow frep"><div class="fbox"><input id="fr" placeholder="Reemplazar" aria-label="Reemplazar" autocomplete="off">
      <button data-o="p" title="Conservar mayúsculas">AB</button></div>
      <button data-f="one" title="Reemplazar (Enter · Ctrl+Mayús+1)">⇄</button><button data-f="all" title="Reemplazar todo (Ctrl+Alt+Enter)">⇄⇄</button></div>`;
  paneEl.append(F);
  const toggle = o => {
    const st = findState();
    if (o === 's') { st.sel = st.s ? null : findP?.selRange?.(); st.s = !!st.sel; if (!st.sel) return; }
    else st[o] = !st[o];
    findDraw(); findRun(true);
  };
  F.onmousedown = e => e.target.closest('button') && e.preventDefault(); // pulsar no quita el foco ni la selección
  F.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.o) return toggle(b.dataset.o);
    if (b.classList.contains('ftog')) { const st = findState(); st.repl = !st.repl; findDraw(); return (st.repl ? $('#fr') : $('#fq')).focus(); }
    ({ prev: () => findGo(-1), next: () => findGo(1), close: findClose, one: () => findReplace(false), all: () => findReplace(true) })[b.dataset.f]?.();
  };
  $('#fq').oninput = () => { Object.assign(findState(), { q: $('#fq').value, v: false }); findRun(true); }; // escrito a mano: la frase tal cual
  $('#fr').oninput = () => { findState().r = $('#fr').value; };
  F.addEventListener('keydown', e => {
    const k = e.key.toLowerCase(), alt = e.altKey && !e.ctrlKey && { c: 'c', w: 'w', r: 'x', l: 's' }[k];
    if (alt) { e.preventDefault(); toggle(alt); }
    else if (e.key === 'Escape') findClose();
    else if (e.key === 'Enter' && e.ctrlKey && e.altKey) findReplace(true);
    else if (e.key === 'Enter' && e.target.id === 'fr') findReplace(false);
    else if (e.key === 'Enter') findGo(e.shiftKey ? -1 : 1);
    else if (e.ctrlKey && e.shiftKey && e.code === 'Digit1') findReplace(false);
    else if (e.ctrlKey && !e.shiftKey && (k === 'f' || k === 'h')) { findOpen(k === 'h'); } // Ctrl+Shift+F sigue: va a Buscar
    else if (e.key === 'F3') findGo(e.shiftKey ? -1 : 1);
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  addEventListener('keydown', e => { // fuera del cuadro (lectura, PDF; en el editor llegan por CodeMirror)
    if (modalOpen() || !$('#exp').hidden || e.defaultPrevented || e.target.closest?.('#find, #ia, #panel')) return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey && !e.altKey && !e.shiftKey && (k === 'f' || k === 'h')) { if (findOpen(k === 'h')) e.preventDefault(); }
    else if (e.key === 'F3' && findP) { e.preventDefault(); findSt.get(cur)?.open ? findGo(e.shiftKey ? -1 : 1) : findOpen(false); }
    else if (e.key === 'Escape' && !$('#find').hidden && !e.target.closest?.('input, textarea')) { e.stopImmediatePropagation(); findClose(); }
  });
}
// Ctrl+A nunca selecciona toda la ventana: en la consola, su salida; en el panel de IA, la conversación; en el resto
// (lectura, árbol, pestañas…), el documento del lado activo sin números de línea. En cuadros de texto, editores
// (CodeMirror, Word) y modales manda el navegador/CodeMirror. Sin texto (imagen, vídeo, ficha): no selecciona nada.
// Límites: PDF, solo el texto de las páginas ya dibujadas; HTML con formato va aislado (iframe sin same-origin):
// se selecciona con Ctrl+A tras hacer clic dentro.
let lastDown = null; // un clic en la consola o el chat (sin foco propio) deja el foco en body: vale dónde se pulsó
addEventListener('pointerdown', e => lastDown = e.target, true);
addEventListener('keydown', e => {
  if (!e.ctrlKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'a' || e.defaultPrevented || modalOpen()) return;
  const t = e.target === document.body && lastDown?.isConnected ? lastDown : e.target;
  if (t.closest?.('input, textarea, select, [contenteditable=""], [contenteditable=true], .CodeMirror')) return;
  e.preventDefault();
  const pick = el => { getSelection().removeAllRanges(); if (!el) return; const r = document.createRange(); r.selectNodeContents(el); getSelection().addRange(r); };
  if (t.closest?.('#panel')) return pick(document.getElementById('out'));
  if (t.closest?.('#ia')) return pick(document.getElementById('convLog'));
  const V = $('#view');
  const cm = V?.querySelector('.CodeMirror')?.CodeMirror; // editor visible sin foco: todo su texto
  if (cm) { cm.focus(); return cm.execCommand('selectAll'); }
  // por prioridad (no en orden del documento): código, Word, Markdown/texto/cuaderno, páginas del PDF, tabla
  pick(V && (['.code code.hljs', '.docx-wrapper', '.page', '.md'].map(s => V.querySelector(s)).find(Boolean)
    || V.querySelector('.textLayer')?.closest('[data-n]')?.parentElement || V.querySelector('table')));
});
// Seleccionar texto sombrea todas sus apariciones (como VS Code): de 2 a 200 caracteres y en una sola línea, tal cual
// (distingue mayúsculas). En los editores lo hace el addon de CodeMirror (con rayas en la barra de scroll); en
// lectura y comparaciones, CSS Custom Highlight sobre el bloque donde está la selección, sin tocar el HTML.
// Sin sombreado: HTML/SVG con formato (iframe aislado) y PDF (capas de texto por página).
CodeMirror.defaults.highlightSelectionMatches = { minChars: 2, showToken: false, delay: 150, annotateScrollbar: true };
let selTimer;
document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(selMatches, 150); });
function selMatches() {
  if (!window.Highlight || !CSS.highlights) return;
  CSS.highlights.delete('dlsel');
  const s = getSelection(), q = s.rangeCount ? s.toString() : '';
  if (q.length < 2 || q.length > 200 || q.includes('\n') || !q.trim()) return;
  const a = s.anchorNode?.nodeType === 1 ? s.anchorNode : s.anchorNode?.parentElement;
  if (!a || a.closest('.CodeMirror, input, textarea, [contenteditable=""], [contenteditable=true], .textLayer')) return;
  const root = a.closest('code.hljs, .mgcode, .docx-wrapper, .page, .md, #view, #out, #convLog');
  if (!root) return;
  // texto seguido del bloque (los números de línea <i> de las comparaciones no cuentan) y dónde empieza cada nodo
  const nodes = [], starts = []; let text = '';
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('i, script, style') ? 2 : 1 });
  for (let n; (n = w.nextNode());) { nodes.push(n); starts.push(text.length); text += n.data; }
  const at = p => { let lo = 0, hi = nodes.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; starts[m] <= p ? lo = m : hi = m - 1; } return [nodes[lo], p - starts[lo]]; };
  const ranges = [];
  for (let i = text.indexOf(q); i >= 0 && ranges.length < 2000; i = text.indexOf(q, i + q.length)) {
    const r = new Range(); r.setStart(...at(i)); r.setEnd(...at(i + q.length - 1)); r.setEnd(r.endContainer, r.endOffset + 1);
    ranges.push(r);
  }
  if (ranges.length > 1) CSS.highlights.set('dlsel', new Highlight(...ranges));
}
CodeMirror.commands.save = () => cur && (edits.has(cur) ? save(cur) : wedit?.path === cur ? wordSave() : iedit?.path === cur ? imageSave() : pedit?.path === cur && pdfSave());
addEventListener('keydown', e => {
  // si el foco está en el editor, CodeMirror ya lo gestionó (defaultPrevented): evita guardar dos veces
  if (e.ctrlKey && e.key.toLowerCase() === 's' && !e.defaultPrevented) { e.preventDefault(); CodeMirror.commands.save(); }
  if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); newUntitled(); } // Ctrl+N: "nuevo 1"
});
// Al cerrar: lo pendiente de copiar se guarda ya; solo se pregunta si quedaba algo por copiar
addEventListener('beforeunload', e => { if (flushBackups()) e.preventDefault(); });

// ---------- recuperación (como Notepad++): lo no guardado se copia a historial\recuperacion ----------
// El archivo original no se toca hasta Ctrl+S. Tras un cierre, cuelgue o reinicio, se reabre tal cual.
const backupTimers = new Map(); // ruta → { t, first }
const isUntitled = p => p.startsWith('nuevo:');
const isWeb = p => p.startsWith('web:'); // pestaña web: «web:» + dirección («web:» sola = página de inicio)
const isVirtual = p => isUntitled(p) || isWeb(p); // pestañas que no son un archivo del disco
const webHost = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
const tabName = p => isUntitled(p) ? edits.get(p)?.f.nombre || 'nuevo ' + p.slice(6) : isWeb(p) ? (p.length > 4 ? '🌐 ' + webHost(p.slice(4)) : '🌐 Nueva pestaña') : p.split(/[\\/]/).pop();
// Clave del archivo de recuperación: «nuevo-N» o un hash corto de la ruta (sin caracteres raros para el nombre de archivo).
function recKey(path) {
  if (isUntitled(path)) return 'nuevo-' + path.slice(6);
  let h = 5381; for (const ch of path.toLowerCase()) h = (h * 33 ^ ch.charCodeAt(0)) >>> 0;
  return 'f-' + h.toString(16);
}
// Programa la copia de recuperación: tras N s sin escribir, pero como mucho cada M s escribiendo seguido.
function backupSoon(path) {
  const now = Date.now(), b = backupTimers.get(path) || { first: now };
  clearTimeout(b.t);
  const wait = Math.min((AJ.recup_espera_seg || 2) * 1000, Math.max(0, b.first + (AJ.recup_max_seg || 10) * 1000 - now));
  b.t = setTimeout(() => backupNow(path), wait);
  backupTimers.set(path, b);
}
function backupBody(path) {
  const ed = edits.get(path);
  return ed && { clave: recKey(path), ruta: isUntitled(path) ? null : path, titulo: ed.f.nombre, texto: ed.text,
    mtime: ed.f.mtime, codificacion: ed.f.codificacion, eol: ed.f.eol };
}
// Copia de recuperación ya; sin cambios, se borra. keepalive: también si la ventana se está cerrando.
function backupNow(path, keepalive = false) {
  clearTimeout(backupTimers.get(path)?.t); backupTimers.delete(path);
  const ed = edits.get(path);
  if (!ed || (!isDirty(ed) && !isUntitled(path))) return dropBackup(path);
  return fetch('/api/recup/guardar', { method: 'POST', keepalive, headers: { ...H, 'Content-Type': 'application/json' },
    body: JSON.stringify(backupBody(path)) }).catch(() => {});
}
function dropBackup(path) {
  clearTimeout(backupTimers.get(path)?.t); backupTimers.delete(path);
  api('/api/recup/borrar', { clave: recKey(path) }).catch(() => {});
}
// Al cerrar la ventana: copia ya lo pendiente; true si había algo, para que el navegador pregunte antes de cerrar.
function flushBackups() {
  const pending = [...backupTimers.keys()];
  pending.forEach(p => backupNow(p, true));
  return pending.length > 0;
}
const untitledFile = n => ({ nombre: 'nuevo ' + n, ruta: 'nuevo:' + n, texto: '', codificacion: 'utf-8', eol: 'CRLF',
  mtime: null, tam: 0, fecha: Date.now() / 1000, truncado: false, ejecutar: null });
// Pestaña «nuevo N» sin archivo en disco (Ctrl+N), con el primer número libre.
function newUntitled(texto = '') {
  const used = tabs.filter(isUntitled).map(p => +p.slice(6));
  let n = 1; while (used.includes(n)) n++;
  const path = 'nuevo:' + n;
  edits.set(path, { f: untitledFile(n), text: texto, orig: '', shown: !!texto });
  openTab(path, true);
  backupNow(path);
  return path;
}
// Extensiones de texto para «Guardar» (las de TEXT_EXT del servidor); .docx y .pdf se convierten desde Markdown.
const SAVE_EXT = [['.txt', 'Texto'], ['.md', 'Markdown'], ['.csv', 'CSV'], ['.tsv', 'TSV'], ['.json', 'JSON'], ['.yaml', 'YAML'],
  ['.yml', 'YAML'], ['.xml', 'XML'], ['.html', 'HTML'], ['.htm', 'HTML'], ['.ini', 'INI'], ['.log', 'Log'], ['.py', 'Python'],
  ['.js', 'JavaScript'], ['.ts', 'TypeScript'], ['.php', 'PHP'], ['.sql', 'SQL'], ['.bat', 'Script'], ['.cmd', 'Script'],
  ['.ps1', 'PowerShell'], ['.rst', 'reStructuredText'], ['.tex', 'LaTeX'], ['.markdown', 'Markdown']];
// "nuevo 1" → Guardar: nombre + extensión (.txt por defecto), carpeta con buscador o «Examinar…»; nunca sobrescribe.
// Una carpeta elegida con «Examinar…» fuera de los proyectos se manda como `libre` y el archivo queda como suelto.
async function saveUntitled(path) {
  const ed = edits.get(path), folders = [...new Set([targetDir(), ...side.proyectos.map(p => p.ruta)].filter(Boolean))];
  const d = $('#dlg');
  let dir = folders[0] || '', libre = false, act = 0;
  d.className = 'wide'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<b>Guardar "${esc(ed.f.nombre)}"</b>
    <div class="fld">Nombre<div class="uname"><input id="uName" value="nuevo" spellcheck="false"><select id="uExt">
      ${SAVE_EXT.map(([e, t]) => `<option value="${e}">${e}  ·  ${t}</option>`).join('')}
      <optgroup label="Se convierten desde Markdown"><option value=".docx">.docx  ·  Word</option><option value=".pdf">.pdf  ·  PDF</option></optgroup></select></div></div>
    <div class="fld">Carpeta<div class="udir"><div class="ucombo"><input id="uFind" placeholder="🔍 Buscar carpeta…" spellcheck="false"><div id="uList"></div></div>
      <button id="uBrowse">Examinar…</button></div></div>
    <p class="ok" id="uWhere"></p>
    <div class="exp-actions"><button class="primary" id="uOk">Guardar</button><button id="uNo">Cancelar</button></div>`;
  const name = () => $('#uName').value.trim() + $('#uExt').value;
  const where = () => {
    $('#uWhere').textContent = dir ? 'Se guardará como: ' + pjoin(dir, name()) + (libre ? '   (quedará añadido como suelto)' : '') : 'Elige una carpeta.';
    $('#uOk').disabled = !dir || !$('#uName').value.trim();
  };
  const shown = () => { const q = plainTxt($('#uFind').value.trim()); return folders.filter(f => !q || plainTxt(f).includes(q)); };
  const pick = f => { dir = f; libre = !side.proyectos.some(p => under(f, p.ruta)); list(); where(); }; // fuera de proyectos: se crea como suelto
  const list = () => {
    const L = $('#uList'), sh = shown(); act = Math.min(act, Math.max(sh.length - 1, 0));
    L.innerHTML = sh.length ? '' : '<div class="gc">Ninguna carpeta coincide: usa «Examinar…»</div>';
    sh.forEach((f, i) => {
      const r = document.createElement('div'); r.textContent = '📁 ' + f; r.title = f;
      r.classList.toggle('on', f === dir); r.classList.toggle('act', i === act);
      r.onclick = () => { act = i; pick(f); }; L.append(r);
    });
    L.querySelector('.act')?.scrollIntoView({ block: 'nearest' });
  };
  // Si escribe la extensión en el nombre («informe.md»), pasa al selector
  $('#uName').oninput = () => {
    const v = $('#uName').value, m = v.match(/\.[a-z0-9]+$/i), o = m && [...$('#uExt').options].find(o => o.value === m[0].toLowerCase());
    if (o) { $('#uExt').value = o.value; $('#uName').value = v.slice(0, -m[0].length); }
    where();
  };
  $('#uExt').onchange = where;
  $('#uFind').oninput = () => { act = 0; list(); };
  $('#uFind').onkeydown = e => {
    const sh = shown();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(0, Math.min(sh.length - 1, act + (e.key === 'ArrowDown' ? 1 : -1))); list(); }
    else if (e.key === 'Enter' && sh[act]) { e.preventDefault(); pick(sh[act]); }
  };
  $('#uBrowse').onclick = async () => {
    const r = await pickFolder(dir); if (!r) return;
    if (!folders.includes(r)) folders.unshift(r);
    $('#uFind').value = ''; act = folders.indexOf(r); pick(r);
  };
  $('#uNo').onclick = () => d.close();
  // renombrada antes de guardar (✎ / Ctrl+F2): ese nombre, con su extensión en el selector
  if (!/^nuevo \d+$/.test(ed.f.nombre)) { $('#uName').value = ed.f.nombre; $('#uName').oninput(); }
  $('#uOk').onclick = async () => {
    const nombre = name(), carpeta = dir;
    try {
      const html = /\.(docx|pdf)$/i.test(nombre) ? DOMPurify.sanitize(marked.parse(ed.text)) : undefined;
      const r = await api('/api/crear', { carpeta, nombre, texto: ed.text, html, libre });
      d.close(); dropBackup(path); edits.delete(path);
      api('/api/conv/revincular', { de: path, a: r.ruta }).catch(() => {}); // su chat pasa al archivo guardado
      const cid = convMap()[path]; if (cid) { setConvMap(r.ruta, cid); setConvMap(path, ''); }
      tabs[tabs.indexOf(path)] = r.ruta; if (cur === path) cur = r.ruta;
      persist(); await loadSide(); openTab(r.ruta, true);
      flash('✓ Guardado como ' + nombre);
    } catch (e) { ask('No se pudo guardar', e.message, ['Entendido']); }
  };
  list(); where();
  d.showModal(); $('#uName').select();
}
// «Examinar…»: explorador solo de carpetas (mismo /api/explorar que «Añadir»); devuelve la carpeta elegida o null.
function pickFolder(start) {
  return new Promise(done => {
    const d = dlg2(); d.className = 'pick';
    let chosen = null;
    d.onclose = () => { d.className = ''; d.onclose = null; done(chosen); };
    const go = async ruta => {
      let ex2;
      try { ex2 = await api('/api/explorar?ruta=' + encodeURIComponent(ruta)); } catch (e) { return ask('No se puede abrir esa carpeta', e.message, ['Entendido']); }
      const dirs = ex2.items.filter(i => i.dir), link = (icon, r, n) => `<a data-go="${esc(r)}" title="${esc(r)}">${icon} ${esc(n)}</a>`;
      d.innerHTML = `<header><b>Elegir carpeta</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
        <div class="pkbar"><button class="small" data-up ${ex2.padre === null ? 'disabled' : ''} title="Subir a la carpeta de arriba">↑ Subir</button><span class="pkpath">${esc(ex2.ruta || 'Este equipo')}</span></div>
        <div class="pkbody"><div class="pkside">${ex2.lugares.map(p => link('🏠', p.ruta, p.nombre)).join('')}
          ${ex2.proyectos.length ? '<h4>Proyectos</h4>' + ex2.proyectos.map(p => link('📁', p.ruta, p.nombre)).join('') : ''}
          <h4>Unidades</h4>${ex2.unidades.map(u => link('💽', u, u)).join('')}</div>
          <div class="pklist">${dirs.length ? dirs.map(i => link('📁', i.ruta, i.nombre)).join('') : '<p class="gc">No hay carpetas dentro.</p>'}</div></div>
        <footer><span class="sp"></span><button class="primary" data-ok ${ex2.ruta ? '' : 'disabled'}>Elegir esta carpeta</button><button data-x>Cancelar</button></footer>`;
      d.querySelectorAll('[data-go]').forEach(a => a.onclick = () => go(a.dataset.go));
      d.querySelectorAll('[data-x]').forEach(b => b.onclick = () => d.close());
      d.querySelector('[data-up]').onclick = () => go(ex2.padre);
      d.querySelector('[data-ok]').onclick = () => { chosen = ex2.ruta; d.close(); };
    };
    go(start || ''); d.showModal();
  });
}
// Al abrir DeskLens: reabre lo que no se llegó a guardar
async function recoverAll() {
  const list = await api('/api/recup').catch(() => []), found = []; // found: filas del aviso (recToast)
  const row = (path, e, nota = '') => found.push({ path, nombre: tabName(path), nota, fecha: e.fecha, tam: new Blob([e.texto || '']).size });
  for (const e of list) {
    if (!e.ruta) { // "nuevo N"
      const n = e.clave.slice(6), path = 'nuevo:' + n;
      edits.set(path, { f: { ...untitledFile(n), nombre: e.titulo || 'nuevo ' + n }, text: e.texto || '', orig: '', shown: !!e.texto }); // con el nombre que se le dio
      if (!tabs.includes(path)) tabs.push(path);
      if (e.texto) row(path, e);
      continue;
    }
    let f = null;
    try { f = await api('/api/abrir?ruta=' + encodeURIComponent(e.ruta)); } catch {}
    const name = e.ruta.split(/[\\/]/).pop(), ago = new Date(e.fecha * 1000).toLocaleString();
    if (!f) { // el archivo ya no existe: el texto se recupera como "nuevo N"
      dropBackup(e.ruta); row(newUntitled(e.texto), e, `${name} ya no existía: abierto como nuevo`); continue;
    }
    if (String(f.mtime) === String(e.mtime)) {
      edits.set(e.ruta, { f, text: e.texto, orig: norm(f.texto || ''), shown: true });
      if (!tabs.includes(e.ruta)) tabs.push(e.ruta);
      row(e.ruta, e);
      continue;
    }
    // cambió en disco desde la copia: se elige, nunca se mezcla
    const c = await ask('Recuperación con conflicto', `${name} cambió en disco después de la copia del ${ago}.`,
      ['Usar mi versión recuperada', 'Usar la del disco', 'Ver las dos']);
    if (c === 'Usar mi versión recuperada') {
      edits.set(e.ruta, { f, text: e.texto, orig: norm(f.texto || ''), shown: true });
      if (!tabs.includes(e.ruta)) tabs.push(e.ruta);
      row(e.ruta, e, 'versión recuperada (el disco había cambiado)');
    } else if (c === 'Ver las dos') {
      if (!tabs.includes(e.ruta)) tabs.push(e.ruta);
      dropBackup(e.ruta); row(newUntitled(e.texto), e, `versión recuperada de ${name}, en una pestaña nueva`);
    } else dropBackup(e.ruta);
  }
  if (found.length && (!cur || !tabs.includes(cur))) cur = tabs.find(p => edits.has(p)) || cur; // se ve lo recuperado
  persist();
  if (found.length) recToast(found);
}
// Aviso de lo recuperado: tarjeta arriba a la derecha que no bloquea. Tabla archivo · último cambio · peso; clic en una fila
// abre su pestaña. Se cierra con un clic en cualquier otro sitio, con ✕ o sola a los 10 s (la cuenta se para con el ratón encima).
function recToast(rows) {
  $('#recToast')?.remove();
  const n = rows.length, t = document.createElement('div'); t.id = 'recToast'; t.className = 'rtoast';
  const when = s => { const k = dayKey(s); return (k === 'Hoy' ? 'hoy' : k === 'Ayer' ? 'ayer' : k) + ' ' + hhmm(s); };
  const sub = r => [isVirtual(r.path) ? '' : relPath(r.path), r.nota].filter(Boolean).join(' · ');
  t.innerHTML = `<header><b>💾 ${n === 1 ? 'Recuperado 1 archivo' : `Recuperados ${n} archivos`} sin guardar</b><button class="ic" title="Cerrar">✕</button></header>
    <table><thead><tr><th>Archivo</th><th>Último cambio</th><th>Peso</th></tr></thead><tbody>${rows.map((r, i) => `<tr data-i="${i}" title="Abrir «${esc(r.nombre)}»">
      <td>${fileIcon(r.nombre, false)}<span><b>${esc(r.nombre)}</b>${sub(r) ? `<small>${esc(sub(r))}</small>` : ''}</span></td>
      <td>${r.fecha ? when(r.fecha) : ''}</td><td>${fmtSize(r.tam)}</td></tr>`).join('')}</tbody></table>
    <footer><span></span><i><i></i></i></footer>`;
  document.body.append(t);
  let left = 10, timer;
  const msg = t.querySelector('footer span'), bar = t.querySelector('footer i i');
  const tick = () => { msg.textContent = `Se cierra en ${left} s`; bar.style.width = left * 10 + '%'; };
  const run = () => { clearInterval(timer); timer = setInterval(() => { if (--left <= 0) close(); else tick(); }, 1000); };
  const away = e => { if (!t.contains(e.target)) close(); };
  const close = () => { clearInterval(timer); removeEventListener('pointerdown', away, true); t.remove(); };
  t.onmouseenter = () => { clearInterval(timer); msg.textContent = 'En pausa mientras el ratón está encima'; };
  t.onmouseleave = () => { tick(); run(); };
  t.querySelector('header button').onclick = close;
  t.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if (!tr) return; close(); openTab(rows[+tr.dataset.i].path, true); };
  addEventListener('pointerdown', away, true);
  tick(); run();
}

// 🔗 Revisar enlaces de una nota (⋮ de un .md): tarjeta como la de lo recuperado, con enlace · tipo · estado. Los locales
// se miran en el disco; los web, solo ahora (cabecera, sin descargar). Clic en una fila: lo abre en DeskLens. Se queda
// hasta ✕ o un clic fuera (la comprobación web tarda unos segundos).
async function mdRevisar(path, texto) {
  $('#recToast')?.remove();
  const dir = path.replace(/[\\/][^\\/]*$/, ''), tmp = document.createElement('div');
  tmp.innerHTML = DOMPurify.sanitize(marked.parse(texto));
  const filas = [], vistos = new Set();
  const add = (texto, href, tipo) => { const k = tipo + '|' + href; if (vistos.has(k)) return; vistos.add(k); filas.push({ texto: texto.trim() || href, href, tipo }); };
  tmp.querySelectorAll('a[href]').forEach(a => {
    const h = a.getAttribute('href').trim();
    if (h.startsWith('#')) add(a.textContent, h, 'sección');
    else if (/^https?:\/\//i.test(h)) add(a.textContent, h, 'web');
    else if (!/^[a-z][\w+.-]*:/i.test(h) || /^[a-z]:[\\/]/i.test(h)) add(a.textContent, h, 'archivo');
  });
  for (const m of texto.matchAll(/(!?)\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g)) add(m[3] || m[2], m[2].trim(), m[1] ? 'incrustado' : 'nota');
  const t = document.createElement('div'); t.id = 'recToast'; t.className = 'rtoast';
  const nom = path.split(/[\\/]/).pop();
  t.innerHTML = `<header><b>🔗 Enlaces de ${esc(nom)} (${filas.length})</b><button class="ic" title="Cerrar">✕</button></header>
    ${filas.length ? `<div style="max-height:min(420px,60vh);overflow:auto"><table><thead><tr><th>Enlace</th><th>Tipo</th><th>Estado</th></tr></thead><tbody>${filas.map((r, i) => `<tr data-i="${i}">
      <td><span><b>${esc(r.texto.slice(0, 80))}</b><small>${esc((() => { try { return decodeURIComponent(r.href); } catch { return r.href; } })())}</small></span></td><td>${r.tipo}</td><td class="est">…</td></tr>`).join('')}</tbody></table></div>`
      : '<p style="padding:6px 14px 12px;color:var(--muted)">Esta nota no tiene enlaces.</p>'}
    <footer><span>Clic en una fila: abrirlo en DeskLens</span></footer>`;
  document.body.append(t);
  const away = e => { if (!t.contains(e.target)) close(); };
  const close = () => { removeEventListener('pointerdown', away, true); t.remove(); };
  t.querySelector('header button').onclick = close; addEventListener('pointerdown', away, true);
  const est = (i, cls, txt, ruta) => { const td = t.querySelector(`tr[data-i="${i}"] .est`); if (td) { td.className = 'est ' + cls; td.textContent = txt; } if (ruta !== undefined) filas[i].ruta = ruta; };
  t.querySelector('tbody')?.addEventListener('click', e => {
    const tr = e.target.closest('tr'); if (!tr) return; const r = filas[+tr.dataset.i];
    if (r.tipo === 'web') { close(); openTab('web:' + r.href, true); }
    else if (r.tipo === 'sección') { close(); const pg = $('#view .page'); if (pg) irSeccion(pg, r.href.slice(1)); }
    else if (r.ruta) { close(); const [, frag] = r.href.split('#'); abrirEnSeccion(r.ruta, r.tipo === 'archivo' ? frag : ''); }
  });
  // secciones: en la propia página
  const pg = $('#view .page');
  filas.forEach((r, i) => { if (r.tipo === 'sección') { const ok = pg ? irSecExiste(pg, r.href.slice(1)) : null; est(i, ok ? 'enlok' : ok === false ? 'enlmal' : '', ok ? '✓ existe' : ok === false ? '✗ no hay ese título' : '—'); } });
  // archivos y notas: en el disco
  const loc = filas.map((r, i) => [r, i]).filter(([r]) => r.tipo !== 'web' && r.tipo !== 'sección');
  const nombre = r => { const n = r.tipo === 'archivo' ? r.href.split('#')[0] : r.href; try { return decodeURIComponent(n); } catch { return n; } };
  if (loc.length) api('/api/md/enlaces', { dir, nombres: [...new Set(loc.map(([r]) => nombre(r)))] })
    .then(m => loc.forEach(([r, i]) => { const ruta = m[nombre(r)]; est(i, ruta ? 'enlok' : 'enlmal', ruta ? '✓ existe' : '✗ no se encontró', ruta || null); }))
    .catch(() => loc.forEach(([, i]) => est(i, 'enlav', '⚠ no se pudo mirar')));
  // web: ahora, a internet (solo la cabecera)
  const web = filas.map((r, i) => [r, i]).filter(([r]) => r.tipo === 'web');
  web.forEach(([, i]) => est(i, '', 'comprobando…'));
  if (web.length) api('/api/md/web', { urls: web.map(([r]) => r.href) }).then(m => web.forEach(([r, i]) => {
    const x = m[r.href] || {}; const c = x.codigo;
    if (c >= 200 && c < 400) est(i, 'enlok', `✓ ${c}${x.final ? ' → redirige' : ''}`);
    else if (c) est(i, c === 401 || c === 403 ? 'enlav' : 'enlmal', `${c === 401 || c === 403 ? '⚠' : '✗'} ${c}${c === 404 ? ' no encontrada' : c === 401 || c === 403 ? ' pide acceso' : ''}`);
    else est(i, 'enlmal', '✗ ' + (/getaddrinfo|Name or service/i.test(x.error || '') ? 'el dominio no existe' : /timed out/i.test(x.error || '') ? 'no responde (6 s)' : /CERTIFICATE/i.test(x.error || '') ? 'certificado no válido' : x.error || 'no responde'));
  })).catch(() => web.forEach(([, i]) => est(i, 'enlav', '⚠ no se pudo mirar')));
}
const irSecExiste = (root, frag) => { const want = decodeURIComponent(frag || '').toLowerCase(), w2 = slugTit(want);
  return [...root.querySelectorAll('h1,h2,h3,h4,h5,h6,[id]')].some(x => x.id && (x.id.toLowerCase() === want || x.id.toLowerCase() === w2) || /^H\d$/.test(x.tagName) && slugTit(x.textContent) === w2); };

function flash(text) {
  const m = $('#msg'); if (!m) return;
  m.textContent = text; m.classList.remove('flash'); void m.offsetWidth; m.classList.add('flash'); // destello para que se vea
  setTimeout(() => m.textContent === text && (m.textContent = ''), 5000);
}
// Modal centrado para avisos y preguntas (en lugar de alert/confirm/prompt; ver reglas.md).
// Va en su propio <dialog>, encima de cualquier otro. Devuelve el botón pulsado, o null con Esc.
// { danger }: el primer botón borra o descarta (rojo) · { input: 'valor' }: pide un texto y devuelve ese texto (o null)
const modalOpen = () => !!document.querySelector('dialog[open]');
// numeric: el cuadro solo admite dígitos (lo demás se borra al escribirlo o pegarlo).
// html: un bloque más bajo el cuadro de texto (ya escapado por quien llama; p. ej. la tabla de «Agrupar pestañas»)
function ask(title, msg, buttons, { danger, input, numeric, html } = {}) {
  const d = $('#ask');
  d.innerHTML = '<b></b><p></p>' + (input !== undefined ? '<input spellcheck="false">' : '') + (html ? `<div class="askx">${html}</div>` : '') + '<div class="exp-actions"></div>';
  d.querySelector('b').textContent = title; d.querySelector('p').textContent = msg;
  const inp = d.querySelector('input'), acts = d.lastChild;
  return new Promise(res => {
    let done = false;
    const end = t => { if (done) return; done = true; d.close(); res(inp ? (t === buttons[0] ? inp.value : null) : t); };
    buttons.forEach((t, i) => acts.append(Object.assign(button(t, () => end(t)), { className: i ? '' : danger ? 'primary danger' : 'primary' })));
    d.oncancel = d.onclose = () => end(null); // Esc
    d.showModal();
    if (inp) {
      // con llaves: un on… que devuelve false anula la tecla (con «e.key === 'Enter' && …» no se podía escribir nada)
      inp.value = input; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); end(buttons[0]); } }; inp.focus(); inp.select();
      if (numeric) { inp.inputMode = 'numeric'; inp.oninput = () => { inp.value = inp.value.replace(/\D/g, ''); }; }
      // si algo le quita el foco al cuadro, lo que se escribe vuelve a él (y no se pierde)
      d.onkeydown = e => { if (e.target !== inp && e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) inp.focus(); };
    } else {
      d.onkeydown = null;
      acts.querySelector(danger ? 'button:not(.primary)' : '.primary')?.focus(); // borrar nunca queda a un Enter de distancia
    }
  });
}

// Guarda el texto en el archivo conservando codificación y saltos de línea. Si cambió fuera de DeskLens
// desde que se abrió (409), pregunta qué versión conservar. Marca el paso del historial como guardado.
// Los guardados de un mismo archivo van en fila: dos a la vez (Ctrl+S dos veces, Ctrl+S y ▶) salían con la misma fecha
// y el segundo chocaba con el primero («Conflicto… cambió a las», que era el propio guardado). diskPoll no mira mientras.
const saving = new Map(); // ruta → guardado en curso
async function save(path, force = false) {
  await saving.get(path)?.catch(() => {});
  const run = saveNow(path, force); saving.set(path, run);
  try { return await run; } finally { if (saving.get(path) === run) saving.delete(path); }
}
async function saveNow(path, force = false) {
  const ed = edits.get(path); if (!ed) return;
  if (isUntitled(path)) return saveUntitled(path);
  await hists.get(path)?.flush?.(); // lo último escrito entra en el historial antes de guardar
  const r = await fetch('/api/guardar', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ruta: path, texto: ed.text, codificacion: ed.f.codificacion, eol: ed.f.eol, mtime: ed.f.mtime, forzar: force }) });
  const d = await r.json();
  if (r.status === 409) {
    const c = await ask('Conflicto', `"${ed.f.nombre}" cambió fuera de DeskLens a las ${new Date(d.fecha * 1000).toLocaleTimeString()}. ` +
      '¿Qué versión quieres conservar?', ['Recargar su versión', 'Sobrescribir', 'Cancelar']);
    if (c === 'Sobrescribir') return saveNow(path, true); // (no save: ya está en la fila) su resultado (true si se guardó) es el de este
    if (c === 'Recargar su versión') startEdit(path, await api('/api/abrir?ruta=' + encodeURIComponent(path)));
    return;
  }
  if (!r.ok) return ask('No se guardó', d.error, ['Entendido']);
  ed.f.mtime = d.mtime; ed.orig = ed.text; ed.shown = false;
  if (ed.text === ed.histLast) histSaved(path); // 💾 en el historial
  dropBackup(path); // guardado: la copia de recuperación ya no hace falta
  renderTabs();
  flash('✓ Guardado' + (d.bak ? ' · respaldo: ' + d.bak.split(/[\\/]/).pop() : '') + (d.resuelto ? ' · conflicto resuelto' : ''));
  if (d.resuelto && gst?.ruta) gitLoad(); // la vista Git: un conflicto menos
  return true;
}
// Botón Guardar (y «Guardar» del ⋮): guarda y vuelve a lectura con la misma primera línea a la vista (en código; un
// documento con formato no tiene líneas). Si no se guardó, sigue en edición. Ctrl+S guarda sin salir.
async function saveAndRead(path) {
  if (isUntitled(path)) return save(path); // al ponerle nombre pasa a ser otro archivo: se queda en edición
  if (await save(path) !== true) return;
  await leaveEdit(path); // vuelve al visor en la misma línea
}
// ---------- el archivo abierto cambió en el disco (otro programa, la IA, git…): se recarga solo o se pregunta ----------
// ⚙ «Preguntar antes de recargar…» (predeterminado: no). Con cambios sin guardar aquí, siempre se pregunta.
const diskSkip = new Map(); // ruta → mtime que el usuario decidió no recargar (no se vuelve a preguntar por ese mismo cambio)
// Cada pocos segundos: si el archivo abierto cambió en disco (otro programa, la IA, git), lo recarga o avisa si hay cambios sin guardar.
async function diskPoll() {
  try {
    const path = cur, f = curFile;
    if (!path || !f?.mtime || isUntitled(path) || document.hidden || modalOpen() || saving.has(path)) return;
    const r = await api('/api/mtime?ruta=' + encodeURIComponent(path));
    const known = edits.get(path)?.f?.mtime || f.mtime;
    if (path !== cur || saving.has(path) || !r.mtime || r.mtime === known || diskSkip.get(path) === r.mtime) return; // guardando: la fecha nueva es la nuestra
    const ed = edits.get(path), st = [wedit, iedit, pedit].find(s => s?.path === path);
    const dirty = (ed && isDirty(ed)) || st?.dirty, name = path.split(/[\\/]/).pop();
    if (dirty && ed) { // otra fecha pero el mismo contenido que se guardó o se abrió (p. ej. una respuesta que se cruzó): no es un cambio
      const now = await api('/api/abrir?ruta=' + encodeURIComponent(path)).catch(() => null);
      if (now?.texto != null && norm(now.texto) === ed.orig) { ed.f.mtime = now.mtime; return; }
    }
    if (dirty || AJ.recargar_preguntar) {
      const ok = dirty ? 'Recargar (perder mis cambios)' : 'Recargar';
      const t = await ask('Cambió en el disco', dirty
        ? `«${name}» cambió fuera de DeskLens y aquí tienes cambios sin guardar.\nSi lo recargas, esos cambios se pierden.`
        : `«${name}» cambió fuera de DeskLens. ¿Recargarlo?`, dirty ? ['Mantener mis cambios', ok] : [ok, 'Ahora no']);
      if (t !== ok) { diskSkip.set(path, r.mtime); return; }
    }
    await reloadFromDisk(path);
  } catch {} finally { setTimeout(diskPoll, 3000); }
}
// Recarga el archivo abierto conservando el scroll (y, en edición, el cursor) sin salir de lo que se estaba haciendo.
async function reloadFromDisk(path) {
  const V = $('#view'), top = V.scrollTop, ed = edits.get(path), name = path.split(/[\\/]/).pop();
  let cm = null;
  if (ed) { // en edición: el texto nuevo, sin salir de edición
    const f = await api('/api/abrir?ruta=' + encodeURIComponent(path));
    if (editorCM && cur === path) cm = { c: editorCM.getCursor(), s: editorCM.getScrollInfo() };
    if (f.texto === null || f.truncado) edits.delete(path);
    else { const t = norm(f.texto); Object.assign(ed, { f, text: t, orig: t, histLast: t, shown: false }); dropBackup(path); }
  }
  const st = [wedit, iedit, pedit].find(s => s?.path === path);
  if (st) endEdit(st); // Word, imagen o PDF en edición (sin cambios): se vuelve a la vista con lo nuevo
  textCache.delete(path); diskSkip.delete(path);
  await render();
  setTimeout(() => { // donde estabas: cursor y scroll en el editor, scroll en lectura (el PDF recuerda su página solo)
    if (cur !== path) return;
    if (cm && editorCM) { editorCM.setCursor(cm.c); editorCM.scrollTo(cm.s.left, cm.s.top); } else V.scrollTop = top;
  }, 150);
  flash(`↻ «${name}» se actualizó desde el disco`);
}
setTimeout(diskPoll, 3000);

// Descartar cambios: vuelve al texto guardado y el historial al paso del archivo en disco.
async function discard(path) {
  const ed = edits.get(path);
  if (isDirty(ed) && await ask('Descartar cambios', `¿Volver a la última versión guardada de "${ed.f.nombre}"?`, ['Descartar', 'Cancelar']) !== 'Descartar') return;
  ed.text = ed.histLast = ed.orig; ed.shown = false; dropBackup(path);
  const h = hists.get(path); if (h) { clearTimeout(ed.histT); h.actual = h.disco; } // de vuelta al archivo en disco
  render();
}
// Sale de edición (📖) preguntando si hay cambios; un «nuevo N» solo sale guardándolo.
async function leaveEdit(path) {
  const ed = edits.get(path);
  if (isUntitled(path)) return save(path); // un "nuevo N" solo sale de edición guardándolo
  if (!await askUnsaved(path)) return;
  const top = path === cur && editorCM ? editorCM.lineAtHeight(editorCM.getScrollInfo().top, 'local') : -1; // el visor vuelve a esa línea
  dropBackup(path); edits.delete(path); preview = false;
  await render(); staleOthers(path); // primero este lado: los dos a la vez se pisan
  const row = cur === path && top > 0 && $('#view .code .cl[data-i="' + top + '"]');
  if (row) $('#view').scrollTop = row.closest('.code').offsetTop + row.offsetTop;
}
function frame(src) {
  // sandbox sin allow-same-origin: un HTML del usuario no puede tocar DeskLens
  const f = document.createElement('iframe'); f.className = 'full'; f.src = src;
  if (!/\.pdf(#|$)/i.test(src)) f.sandbox = 'allow-scripts allow-forms allow-modals allow-popups';
  return f;
}
// Documento en lectura (Markdown, notebook…): imágenes relativas desde la carpeta del archivo, enlaces en otra ventana y código coloreado.
function page(html, dir) {
  const d = document.createElement('div'); d.className = 'page'; d.innerHTML = html;
  // imágenes relativas del Markdown → se cargan desde la carpeta del archivo
  d.querySelectorAll('img[src]').forEach(i => { const s = i.getAttribute('src'); if (!/^[a-z]+:|^\//i.test(s)) i.src = raw(dir + '/' + decodeURI(s)); });
  d.querySelectorAll('pre code').forEach(c => hljs.highlightElement(c));
  enlaces(d, dir);
  if (dir) obsidian(d, dir);
  return d;
}
// Enlaces de un documento en lectura (aprobado 2026-11-30): todo se abre en DeskLens, nada fuera.
//  · #sección → baja a ese título en la misma página
//  · https://… → pestaña web de DeskLens
//  · archivo.md, docs/x.pdf, nota.md#sección → pestaña de DeskLens (buscado como [[nota]]); si no está, gris
// mailto: y similares se dejan como están.
const slugTit = t => String(t).trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').replace(/\s+/g, '-');
function irSeccion(root, frag) {
  const want = decodeURIComponent(frag || '').toLowerCase(), w2 = slugTit(want);
  const h = [...root.querySelectorAll('h1,h2,h3,h4,h5,h6,[id]')].find(x => x.id && (x.id.toLowerCase() === want || x.id.toLowerCase() === w2) || /^H\d$/.test(x.tagName) && slugTit(x.textContent) === w2);
  if (h) { h.scrollIntoView({ block: 'start' }); h.classList.add('obsalto'); setTimeout(() => h.classList.remove('obsalto'), 1400); }
  return !!h;
}
function enlaces(d, dir) {
  const locales = [];
  d.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href').trim();
    if (href.startsWith('#')) { a.onclick = e => { e.preventDefault(); irSeccion(d, href.slice(1)); }; return; }
    if (/^https?:\/\//i.test(href)) { a.title = href; a.onclick = e => { e.preventDefault(); openTab('web:' + href, true); }; return; }
    if (/^[a-z][\w+.-]*:/i.test(href) && !/^[a-z]:[\\/]/i.test(href)) return; // mailto:, tel:…
    if (!dir) return;
    const [ruta, frag] = href.split('#'); let nombre; try { nombre = decodeURIComponent(ruta); } catch { nombre = ruta; }
    a.classList.add('oblink'); a.dataset.ob = nombre; a.dataset.frag = frag || ''; locales.push(a);
    a.onclick = e => e.preventDefault(); // hasta saber dónde está
  });
  if (!locales.length) return;
  const k = n => dir + '|' + n, vale = c => c && (c.ruta || Date.now() - c.t < 20000);
  const poner = () => locales.forEach(a => {
    const ruta = obCache.get(k(a.dataset.ob))?.ruta;
    if (!ruta) { a.classList.add('falta'); a.title = `«${a.dataset.ob}» no se encontró (ni junto a este archivo ni en el resto del proyecto)`; return; }
    a.classList.remove('falta'); a.title = ruta + (a.dataset.frag ? ' › #' + a.dataset.frag : '');
    a.onclick = e => { e.preventDefault(); abrirEnSeccion(ruta, a.dataset.frag); };
  });
  const faltan = [...new Set(locales.map(a => a.dataset.ob).filter(n => !vale(obCache.get(k(n)))))];
  if (!faltan.length) return poner();
  api('/api/md/enlaces', { dir, nombres: faltan }).then(r => { for (const n of faltan) obCache.set(k(n), { ruta: r[n] || null, t: Date.now() }); poner(); }).catch(poner);
}
// otra nota y, si el enlace lo pide, su sección (cuando ya está dibujada; manda sobre la posición recordada)
function abrirEnSeccion(ruta, frag) {
  openTab(ruta, true);
  if (!frag) return;
  const t0 = Date.now(), iv = setInterval(() => {
    const V = $('#view'), pg = V?.querySelector('.page');
    if (cur === ruta && pg && irSeccion(pg, frag)) { V.dispatchEvent(new WheelEvent('wheel')); clearInterval(iv); }
    else if (Date.now() - t0 > 3000) clearInterval(iv);
  }, 120);
}
// Markdown estilo Obsidian, solo al verlo (el texto no cambia): ![[img.png|300]] → imagen; [[Nota|texto]] y ![[nota]] →
// enlace que abre la nota en una pestaña. El servidor busca cada nombre (junto al .md, adjuntos del vault, todo el vault
// o proyecto) y se recuerda por carpeta: la vista previa en vivo redibuja a cada tecla sin volver a preguntar.
const obCache = new Map(); // dir + '|' + nombre → ruta | null
function obsidian(d, dir) {
  const re = /(!?)\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g, nodos = [];
  const w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT, { acceptNode: n => n.parentElement.closest('pre, code, a') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
  while (w.nextNode()) if (w.currentNode.nodeValue.includes('[[')) nodos.push(w.currentNode);
  if (!nodos.length) return;
  const piezas = [];
  for (const t of nodos) {
    const frag = document.createDocumentFragment(); let ult = 0; const s = t.nodeValue;
    for (const m of s.matchAll(re)) {
      frag.append(s.slice(ult, m.index)); ult = m.index + m[0].length;
      const nombre = m[2].trim(), extra = (m[3] || '').trim(), ext = (nombre.split('.').pop() || '').toLowerCase();
      let el;
      if (m[1] && nombre.includes('.') && IMG.has(ext)) {
        el = document.createElement('img'); el.alt = nombre; el.className = 'obimg';
        const [wd, ht] = extra.split('x').map(Number);
        if (wd) el.width = wd; if (ht) el.height = ht;
      } else {
        el = document.createElement('a'); el.className = 'oblink'; el.href = '#';
        el.textContent = (m[1] ? '↪ ' : '') + (extra || nombre.replace(/\.md$/i, '').split('/').pop());
      }
      el.dataset.ob = nombre; frag.append(el); piezas.push(el);
    }
    frag.append(s.slice(ult)); t.replaceWith(frag);
  }
  const poner = (el, ruta) => {
    if (el.tagName === 'IMG') {
      if (ruta) el.src = raw(ruta);
      else el.replaceWith(Object.assign(document.createElement('span'), { className: 'obfalta', textContent: `🖼 ${el.dataset.ob} — no se encontró` }));
    } else if (ruta) { el.title = ruta; el.onclick = e => { e.preventDefault(); openTab(ruta, true); }; }
    else { el.classList.add('falta'); el.title = `«${el.dataset.ob}» no se encontró en esta carpeta, sus adjuntos ni el resto del vault o proyecto`; el.onclick = e => e.preventDefault(); }
  };
  // lo no encontrado se vuelve a buscar pasados 20 s (puede que acabes de pegar la imagen)
  const k = n => dir + '|' + n, vale = c => c && (c.ruta || Date.now() - c.t < 20000);
  const faltan = [...new Set(piezas.map(e => e.dataset.ob).filter(n => !vale(obCache.get(k(n)))))];
  const pintar = () => piezas.forEach(e => poner(e, obCache.get(k(e.dataset.ob))?.ruta));
  if (!faltan.length) return pintar();
  api('/api/md/enlaces', { dir, nombres: faltan }).then(r => { for (const n of faltan) obCache.set(k(n), { ruta: r[n] || null, t: Date.now() }); pintar(); })
    .catch(() => piezas.forEach(e => poner(e, null)));
}
// Código en lectura con números de línea y colores (sin colores por encima de 500 KB, para no bloquear la ventana).
// ---------- plegar bloques (funciones, clases, etiquetas, títulos) al leer y al editar ----------
// Bloques por la forma del texto, para cualquier lenguaje: llaves/corchetes/paréntesis (ignorando cadenas y
// comentarios), etiquetas (HTML/XML/SVG), títulos (Markdown) y, para Python/YAML o si no hay otra cosa, sangría.
// Lo plegado se recuerda por archivo (localStorage «desklens.pliegues»: ruta → [[línea, texto]]): al volver, cada
// bloque se busca por el texto de su primera línea cerca de donde estaba (el archivo pudo cambiar por fuera).
const FOLD_TAG = new Set(['xml', 'html', 'xhtml', 'svg', 'vue']);
const FOLD_INDENT = new Set(['python', 'yaml', 'coffeescript', 'nim', 'fsharp', 'haskell', 'elm']);
const FOLD_HASH = new Set(['python', 'ruby', 'bash', 'sh', 'shell', 'powershell', 'yaml', 'r', 'perl', 'makefile', 'dockerfile',
  'toml', 'ini', 'hcl', 'graphql', 'elixir', 'julia', 'nim', 'coffeescript', 'cmake']);
const FOLD_DASH = new Set(['sql', 'lua', 'haskell', 'elm']); // -- comentario
const FOLD_VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr', '!doctype']);
function foldRanges(lines, lang) {
  const out = new Map(), ind = l => l.match(/^\s*/)[0].replace(/\t/g, '    ').length, blank = l => !l.trim();
  const put = (s, end, keep) => { if (end > s && (!out.has(s) || out.get(s).end < end)) out.set(s, { end, keep }); };
  if (lines.length > 50000) return out;
  if (lang === 'markdown') {
    let fence = false; const H = lines.map(l => { if (/^\s*(```|~~~)/.test(l)) fence = !fence; return !fence && /^(#{1,6})\s/.test(l) ? l.match(/^#+/)[0].length : 0; });
    H.forEach((h, i) => { if (!h) return; let j = i + 1; while (j < lines.length && !(H[j] && H[j] <= h)) j++;
      let e = j - 1; while (e > i && blank(lines[e])) e--; put(i, e, false); });
    return out;
  }
  if (FOLD_TAG.has(lang)) {
    const st = []; let com = false;
    lines.forEach((raw, i) => {
      let l = raw;
      if (com) { const k = l.indexOf('-->'); if (k < 0) return; l = l.slice(k + 3); com = false; }
      l = l.replace(/<!--.*?-->/g, ''); const k = l.indexOf('<!--'); if (k >= 0) { l = l.slice(0, k); com = true; }
      for (const m of l.matchAll(/<(\/?)([A-Za-z!][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)) {
        const name = m[2].toLowerCase();
        if (m[1]) { const at = st.map(x => x.name).lastIndexOf(name); if (at < 0) continue; const o = st[at]; st.length = at; if (i > o.line) put(o.line, i, true); }
        else if (!m[4] && !FOLD_VOID.has(name)) st.push({ name, line: i });
      }
    });
  } else if (!FOLD_INDENT.has(lang)) {
    const st = []; let com = false;
    lines.forEach((raw, i) => {
      let l = raw;
      if (com) { const k = l.indexOf('*/'); if (k < 0) return; l = l.slice(k + 2); com = false; }
      l = l.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/g, '""').replace(/\/\*.*?\*\//g, '');
      const k = l.indexOf('/*'); if (k >= 0) { l = l.slice(0, k); com = true; }
      l = l.replace(FOLD_HASH.has(lang) ? /#.*$/ : FOLD_DASH.has(lang) ? /--.*$/ : /\/\/.*$/, '');
      for (const ch of l) {
        if ('{[('.includes(ch)) st.push(i);
        else if ('}])'.includes(ch) && st.length) {
          let o = st.pop();
          if (i > o) { if (/^\s*[{[(]\s*$/.test(lines[o]) && o > 0 && !blank(lines[o - 1])) o--; put(o, i, true); } // estilo Allman: la llave sola va con su cabecera
        }
      }
    });
  }
  if (!out.size || FOLD_INDENT.has(lang)) lines.forEach((l, i) => { // sangría: lo que sigue más adentro es su bloque
    if (blank(l) || out.has(i)) return;
    let j = i + 1; while (j < lines.length && blank(lines[j])) j++;
    if (j >= lines.length || ind(lines[j]) <= ind(l)) return;
    let e = j; for (let k = j; k < lines.length; k++) { if (blank(lines[k])) continue; if (ind(lines[k]) <= ind(l)) break; e = k; }
    put(i, e, false);
  });
  return out;
}
const foldStore = () => { try { return JSON.parse(localStorage.getItem('desklens.pliegues') || '{}'); } catch { return {}; } };
function foldSave(path, list) {
  const all = foldStore(); delete all[path]; if (list.length) all[path] = list; // lo último, al final
  const keys = Object.keys(all); for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete all[k];
  LS('desklens.pliegues', JSON.stringify(all));
}
// línea guardada → línea de ahora: la misma si su texto coincide, si no la más cercana con ese texto (o -1)
function foldAnchor(lines, [n, text]) {
  if ((lines[n] || '').trim() === text) return n;
  for (let d = 1; d < 500; d++) { if (n - d >= 0 && (lines[n - d] || '').trim() === text) return n - d; if ((lines[n + d] || '').trim() === text) return n + d; }
  return -1;
}
// Editor: el bloque según el modo (llaves, etiquetas, títulos…) o, si el modo no sabe, por sangría; y como en VS Code,
// una cabecera cuya «{» va sola en la línea siguiente (estilo Allman: PHP, C#…) pliega desde la cabecera
function foldFinder(cm, start) {
  const r = CodeMirror.fold.auto(cm, start) || CodeMirror.fold.indent(cm, start); if (r) return r;
  if (!/^\s*[{[]\s*$/.test(cm.getLine(start.line + 1) ?? '') || !cm.getLine(start.line).trim()) return;
  const b = CodeMirror.fold.brace(cm, CodeMirror.Pos(start.line + 1, 0));
  if (b) return { from: CodeMirror.Pos(start.line, cm.getLine(start.line).length), to: b.to };
}
// ---------- barra de migas del código: dónde estás (archivo › clase › función) y saltar a lo de al lado ----------
// Los símbolos salen de los bloques de foldRanges: de cada bloque, su primera línea da el nombre y el tipo (clase,
// función, etiqueta, título, clave…). Bloques sin nombre (if, for, listas) no son migas. ponytail: por patrones de
// texto, no por un analizador de cada lenguaje: una línea muy irregular puede no reconocerse (no sale como miga).
const SYM_ICON = { clase: '◆', funcion: 'ƒ', etiqueta: '‹›', titulo: '#', clave: '•', bloque: '▸' };
function symName(line, lang) {
  const t = line.trim(); let m;
  if (lang === 'markdown') return (m = t.match(/^#{1,6}\s+(.+)/)) && { name: m[1].replace(/[*_`]/g, ''), kind: 'titulo' };
  if (FOLD_TAG.has(lang)) {
    if (!(m = t.match(/^<([A-Za-z][\w:.-]*)((?:[^>"']|"[^"]*"|'[^']*')*)/))) return null;
    const id = m[2].match(/\bid\s*=\s*["']([^"']+)/), cls = m[2].match(/\bclass\s*=\s*["']([^"'\s]+)/);
    return { name: m[1] + (id ? '#' + id[1] : '') + (cls ? '.' + cls[1] : ''), kind: 'etiqueta' };
  }
  if ((m = t.match(/\b(?:class|interface|trait|enum|struct|record|namespace|module|impl|object|protocol|extension)\s+([A-Za-z_$][\w$\\.:<>]*)/) || t.match(/^type\s+(\w+)\s+(?:struct|interface)\b/))) return { name: m[1].replace(/:+$/, ''), kind: 'clase' };
  if ((m = t.match(/\b(?:function|def|fn|func|fun|sub|procedure|proc)\s+(?:\([^)]*\)\s*)?&?([A-Za-z_$][\w$.]*)/i))) return { name: m[1] + '()', kind: 'funcion' };
  if ((m = t.match(/^(?:resource|data|module|variable|output|provider)\s+"([^"]+)"(?:\s+"([^"]+)")?/))) return { name: m[1] + (m[2] ? '.' + m[2] : ''), kind: 'clase' };
  if ((m = t.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/))) return { name: m[1] + '()', kind: 'funcion' };
  if (/^(?:if|else|for|foreach|while|switch|case|try|catch|finally|do|return|elseif|elif|with)\b/.test(t)) return null;
  // método: «… nombre(args) …» con la llave al final o en la línea siguiente (Java, C#, PHP, Kotlin, JS de clase…)
  if ((m = t.match(/^(?:[\w<>\[\],?@]+\s+)*([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*(?::\s*[\w<>\[\]?, .]+)?\s*(?:throws [\w, .]+)?\s*\{?\s*$/)) && !/^(new|await|this|super)$/.test(m[1])) return { name: m[1] + '()', kind: 'funcion' };
  if ((m = t.match(/^([.#@:]?[\w-][^{]*?)\s*\{$/)) && /css|scss|less/.test(lang)) return { name: m[1], kind: 'bloque' }; // selector CSS
  if ((m = t.match(/^"?([\w$@.-][\w$@. -]*)"?\s*:/))) return { name: m[1], kind: 'clave' }; // JSON, YAML, objetos
  return null;
}
// símbolos con su padre (el bloque con nombre que lo contiene)
function codeSymbols(lines, lang) {
  const ranges = foldRanges(lines, lang), out = [], stack = [];
  for (const s of [...ranges.keys()].sort((a, b) => a - b)) {
    const n = symName(lines[s], lang); if (!n) continue;
    const sym = { s, e: ranges.get(s).end, ...n };
    while (stack.length && stack.at(-1).e < s) stack.pop();
    sym.parent = stack.at(-1) || null; out.push(sym); stack.push(sym);
  }
  return out;
}
// La barra: archivo › … › último ▾ (lista de lo que hay a su mismo nivel). update(línea) la pone al día; goto(línea)
// lo hace quien la usa (lectura: desplazar y desplegar; editor: mover el cursor).
function symBar(fileName, getSyms, goto) {
  const B = $('#bar'); paneEl.querySelector('#symbar')?.remove(); // solo la de este lado
  const bar = Object.assign(document.createElement('div'), { id: 'symbar' }); B.append(bar);
  let last = -2;
  const list = (anchor, items, head) => openMenu(anchor, [{ head }, ...items.map(x => [`${SYM_ICON[x.kind]}  ${x.name}`, () => goto(x.s), { title: `Línea ${x.s + 1}` }])]);
  return line => {
    const syms = getSyms(); if (!syms.length) { bar.hidden = true; return; }
    bar.hidden = false;
    const path = syms.filter(x => x.s <= line && line <= x.e), key = path.map(x => x.s).join(',') + '|' + syms.length;
    if (key === last) return; last = key; // sin cambios: no se rehace (es lo que se pinta al mover el cursor)
    const top = syms.filter(x => !x.parent), here = path.at(-1);
    bar.innerHTML = '';
    const crumb = (text, title, fn, cls = '') => bar.appendChild(Object.assign(button(text, fn), { className: 'sc ' + cls, title }));
    crumb('📄 ' + fileName + (path.length ? '' : ' ▾'), path.length ? 'Ir al principio' : 'Lo que hay en este archivo', e => path.length ? goto(0) : list(e.currentTarget, top, 'En este archivo'));
    path.forEach((x, i) => {
      bar.append(Object.assign(document.createElement('span'), { className: 'sep', textContent: '›' }));
      const lastOne = i === path.length - 1, sib = syms.filter(y => y.parent === x.parent);
      crumb(`${SYM_ICON[x.kind]} ${x.name}${lastOne ? ' ▾' : ''}`, lastOne ? `Saltar a otro al mismo nivel (${sib.length})` : `Ir a ${x.name} (línea ${x.s + 1})`,
        e => lastOne ? list(e.currentTarget, sib, x.parent ? `En ${x.parent.name}` : 'En este archivo') : goto(x.s), lastOne ? 'cur' : '');
    });
    if (here) { const kids = syms.filter(y => y.parent === here); if (kids.length) { // y lo que hay dentro, si hay
      bar.append(Object.assign(document.createElement('span'), { className: 'sep', textContent: '›' }));
      crumb(`… ${kids.length} ▾`, `Dentro de ${here.name}`, e => list(e.currentTarget, kids, `Dentro de ${here.name}`), 'in'); } }
  };
}
// ⊟ Plegar todo · ⊞ Desplegar todo en la barra del archivo, antes de 🔍
function foldButtons(all, none) {
  const B = $('#bar'), s = [...B.querySelectorAll('button.ic')].find(b => b.title.startsWith('Buscar'));
  B.insertBefore(iconBtn('foldAll', 'Plegar todo (funciones, clases, etiquetas…)', all), s || null);
  B.insertBefore(iconBtn('unfoldAll', 'Desplegar todo', none), s || null);
}
// Lectura: cada línea es un bloque (para poder ocultarla); ▾/▸ junto al número en las que abren un bloque
// Posición de cada archivo (cursor y primera línea a la vista), para volver a ella al abrirlo otra vez, aunque se haya
// cerrado la pestaña o DeskLens. localStorage «desklens.cursor»: ruta → {l, c, t, u}; se guardan las 500 más recientes.
const POS_MAX = 500;
const posStore = () => { try { return JSON.parse(LS('desklens.cursor') || '{}'); } catch { return {}; } };
const posGet = path => isUntitled(path) ? null : posStore()[path] || null;
const posTimers = {}, posPend = {};
function posSave(path, p) {
  if (!path || isUntitled(path)) return;
  posPend[path] = { ...(posPend[path] || {}), ...p }; // línea pulsada y desplazamiento llegan por separado: se juntan
  clearTimeout(posTimers[path]); posTimers[path] = setTimeout(() => { // a cada tecla o rueda no: una vez quieto
    const s = posStore(); s[path] = { ...(s[path] || {}), ...posPend[path], u: Date.now() }; delete posPend[path];
    const ks = Object.keys(s); if (ks.length > POS_MAX) ks.sort((a, b) => s[a].u - s[b].u).slice(0, ks.length - POS_MAX).forEach(k => delete s[k]);
    LS('desklens.cursor', JSON.stringify(s));
  }, 400);
}
// al cerrar DeskLens, lo que aún esperaba se guarda ya (va antes que la copia de localStorage al disco de 99-arranque)
addEventListener('pagehide', () => { for (const p of Object.keys(posPend)) { clearTimeout(posTimers[p]); const s = posStore(); s[p] = { ...(s[p] || {}), ...posPend[p], u: Date.now() }; LS('desklens.cursor', JSON.stringify(s)); } });
function codeView(V, text, lang, path) {
  text = text.replace(/\r\n?/g, '\n'); // CRLF: el \r sobrante hacía de cada línea dos filas
  const raw = text.split('\n'), html = hlLines(text, lang), d = document.createElement('div'), ranges = foldRanges(raw, lang);
  d.className = 'code';
  d.innerHTML = `<pre class="nums">${raw.map((_, i) => `<div class="nl${ranges.has(i) ? ' can' : ''}" data-i="${i}">${ranges.has(i) ? '<i class="fd"></i>' : ''}${i + 1}</div>`).join('')}</pre>`
    + `<pre><code class="hljs">${html.map((l, i) => `<div class="cl" data-i="${i}">${l || ' '}</div>`).join('')}</code></pre>`;
  const nl = d.querySelectorAll('.nl'), cl = d.querySelectorAll('.cl'), folded = new Set();
  // fila bajo el ratón: número y línea van en columnas distintas, así que se marcan los dos (.hov)
  let hov = -1;
  const hover = i => { if (i === hov) return; [nl[hov], cl[hov]].forEach(x => x?.classList.remove('hov')); hov = i; [nl[i], cl[i]].forEach(x => x?.classList.add('hov')); };
  d.onmouseover = e => { const r = e.target.closest?.('[data-i]'); if (r) hover(+r.dataset.i); };
  d.onmouseleave = () => hover(-1);
  const apply = () => {
    d.querySelectorAll('.hid').forEach(x => x.classList.remove('hid')); d.querySelectorAll('.fmk').forEach(x => x.remove()); d.querySelectorAll('.nl.off').forEach(x => x.classList.remove('off'));
    for (const s of [...folded].sort((a, b) => a - b)) {
      if (nl[s].classList.contains('hid')) continue; // dentro de otro plegado
      const r = ranges.get(s), last = r.keep ? r.end - 1 : r.end;
      for (let i = s + 1; i <= last; i++) { nl[i].classList.add('hid'); cl[i].classList.add('hid'); }
      nl[s].classList.add('off');
      cl[s].insertAdjacentHTML('beforeend', `<span class="fmk" data-s="${s}" title="Desplegar (${last - s} línea${last - s === 1 ? '' : 's'})">⋯</span>`);
    }
    if (path) foldSave(path, [...folded].map(s => [s, raw[s].trim()]));
  };
  const toggle = s => { folded.has(s) ? folded.delete(s) : folded.add(s); apply(); };
  d.onclick = e => { const n = e.target.closest('.nl.can'), m = e.target.closest('.fmk'); if (n) toggle(+n.dataset.i); else if (m) toggle(+m.dataset.s);
    const row = e.target.closest('[data-i]'); if (row && !m) { d.dataset.pick = row.dataset.i; posSave(path, { l: +row.dataset.i, c: 0 }); } }; // la línea pulsada: «Editar» abre ahí
  for (const sv of path ? foldStore()[path] || [] : []) { const s = foldAnchor(raw, sv); if (ranges.has(s)) folded.add(s); }
  if (folded.size) apply();
  V.className = 'flush'; V.append(d);
  // Alt+Z en lectura: las líneas largas se parten. Números y texto van en columnas distintas, así que cada número toma
  // el alto de su línea (se mide todo y luego se escribe, sin ir y venir); se rehace si cambia el ancho.
  const wrapAjuste = () => {
    const on = wrapOn(); d.classList.toggle('wrap', on);
    if (!on) { nl.forEach(n => { n.style.height = ''; }); return; }
    const hs = [...cl].map(c => c.offsetHeight); nl.forEach((n, i) => { n.style.height = hs[i] ? hs[i] + 'px' : ''; });
  };
  codeWrap = () => { if (d.isConnected) wrapAjuste(); };
  if (wrapOn()) wrapAjuste();
  let anchoAntes = 0; new ResizeObserver(() => { const w = d.clientWidth; if (w !== anchoAntes) { anchoAntes = w; if (wrapOn()) wrapAjuste(); } }).observe(d);
  if (ranges.size) foldButtons(() => { ranges.forEach((_, s) => folded.add(s)); apply(); }, () => { folded.clear(); apply(); });
  d.unfoldTo = n => { let ch = false; for (const s of [...folded]) { const r = ranges.get(s); if (n > s && n <= r.end) { folded.delete(s); ch = true; } } if (ch) apply(); };
  if (!path) return;
  const syms = codeSymbols(raw, lang), topLine = () => { // primera línea visible (las plegadas no cuentan)
    const y = V.getBoundingClientRect().top + 16 - cl[0].getBoundingClientRect().top + cl[0].offsetTop; let best = 0;
    for (const r of cl) { if (r.classList.contains('hid')) continue; if (r.offsetTop > y) break; best = +r.dataset.i; }
    return best;
  };
  const upd = symBar(path.split(/[\\/]/).pop(), () => syms, n => {
    d.unfoldTo(n); const r = cl[n]; V.scrollTop += r.getBoundingClientRect().top - V.getBoundingClientRect().top - 12; upd(n);
    r.classList.add('jump'); setTimeout(() => r.classList.remove('jump'), 1200);
  });
  // donde lo dejaste la última vez (aunque cerraras la pestaña o DeskLens): esa línea arriba y la elegida para «Editar»
  const sp = posGet(path);
  if (sp && cl[sp.t ?? 0]) { d.unfoldTo(sp.t); if (sp.l != null) d.dataset.pick = sp.l; V.scrollTop += cl[sp.t].getBoundingClientRect().top - V.getBoundingClientRect().top - 14; }
  let raf = 0; V.onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; const t = topLine(); upd(t); posSave(path, { t }); }); };
  upd(topLine());
}
// CSV/TSV a filas, con comillas y saltos de línea dentro de los campos ("" es una comilla).
function parseDelimited(t, sep) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && f === '') q = true;
    else if (c === sep) { row.push(f); f = ''; }
    else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
// Tabla en lectura: la primera fila como cabecera y hasta 2000 filas (avisa si hay más).
function tableView(V, text, sep) {
  const rows = parseDelimited(text, sep), max = 2000;
  const t = document.createElement('table'); t.className = 'grid';
  t.innerHTML = rows.slice(0, max).map((r, i) => `<tr>${r.map(c => i ? `<td title="${esc(c)}">${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('');
  if (rows.length > max) V.insertAdjacentHTML('beforeend', `<div class="warnbox">Se muestran ${max} de ${rows.length} filas.</div>`);
  V.append(t);
}
// Notebook de Jupyter en lectura: celdas Markdown, código coloreado y salidas (texto e imágenes).
function notebookView(V, text, dir) {
  let nb; try { nb = JSON.parse(text); } catch { return codeView(V, text, 'json'); }
  const lang = nb.metadata?.kernelspec?.language || 'python', src = s => Array.isArray(s) ? s.join('') : s || '';
  let html = '';
  for (const c of nb.cells || []) {
    if (c.cell_type === 'markdown') { html += `<div class="cell">${marked.parse(src(c.source))}</div>`; continue; }
    html += `<div class="cell"><pre><code class="language-${lang}">${esc(src(c.source))}</code></pre>`;
    for (const o of c.outputs || []) {
      const d = o.data || {};
      if (o.text) html += `<div class="out"><pre>${esc(src(o.text))}</pre></div>`;
      else if (d['image/png']) html += `<div class="out"><img src="data:image/png;base64,${src(d['image/png']).trim()}"></div>`;
      else if (d['text/html']) html += `<div class="out">${src(d['text/html'])}</div>`;
      else if (d['text/plain']) html += `<div class="out"><pre>${esc(src(d['text/plain']))}</pre></div>`;
      else if (o.ename) html += `<div class="out"><pre>${esc(o.ename + ': ' + o.evalue)}</pre></div>`;
    }
    html += '</div>';
  }
  V.append(page(DOMPurify.sanitize(html), dir));
}
// Word en lectura con docx-preview (colores, fuentes y páginas como en Word); sin internet, mammoth.
// Editando se dibuja el Word del paso actual del historial y se activan la edición y el soltar imágenes.
async function docxView(V, f) {
  const s = curSeq(); // si mientras convierte se abre otra cosa, no se añade encima
  try {
    const node = wedit?.path === f.ruta && wedit.node; // editando: el Word tal como está en ese paso del historial
    const buf = await (await fetch(node ? `/api/hist/docx?ruta=${encodeURIComponent(f.ruta)}&id=${node}` : raw(f.ruta), { cache: 'no-store' })).arrayBuffer();
    if (!live(s)) return;
    if (window.docx?.renderAsync) { // como en Word: colores, fuentes, tamaños y páginas
      const box = document.createElement('div'); box.className = 'docxbox';
      V.className = 'flush'; V.append(box);
      await docx.renderAsync(buf, box, null, { className: 'docx', inWrapper: true, breakPages: true,
        ignoreLastRenderedPageBreak: true, renderHeaders: true, renderFooters: true, experimental: true });
      docxDrop(box, f.ruta); // soltar una imagen sobre un párrafo la inserta ahí
      if (wedit?.path === f.ruta && live(s)) await wordEditable(box, f.ruta);
      return;
    }
    if (wedit?.path === f.ruta) { wedit = null; ask('Editar Word', 'Para editar hace falta el visor de Word, que se carga de internet. Sin conexión solo se puede leer.', ['Entendido']); }
    const { value } = await mammoth.convertToHtml({ arrayBuffer: buf }); // reserva sin internet: sin colores
    if (live(s)) V.append(page(DOMPurify.sanitize(value), ''));
  } catch (e) { if (live(s)) card(V, f); }
}
