// ---------- comparar versiones (git): 2 o 3 columnas con el «merge» de CodeMirror; cada columna elige su versión ----------
let mergeReady = null, cmpKeys = null;
const gitFilesCache = new Map();
const loadMerge = () => mergeReady ||= (async () => {
  const js = src => new Promise((ok, fail) => document.head.append(Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => fail(new Error('No se pudo cargar el comparador (¿sin internet?)')) })));
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/merge/merge.min.css' }));
  await js('https://cdnjs.cloudflare.com/ajax/libs/diff_match_patch/20121119/diff_match_patch.js');
  await js('https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/addon/merge/merge.min.js');
})().catch(e => { mergeReady = null; throw e; });
// carry: al pasar a otro archivo desde los archivos de un commit, las mismas versiones por columna y cómo volver (←)
async function compareDialog(path, carry = null) {
  const name = path.split(/[\\/]/).pop(), dlg = $('#dlg');
  // se abre ya con «Cargando…» (regla del clic al instante): el historial del archivo y la librería tardan
  const early = !(dlg.open && dlg.classList.contains('cmp'));
  if (early) {
    dlg.className = 'cmp'; dlg.onclose = null;
    dlg.innerHTML = `<header><b>Comparar versiones · ${esc(name)}</b><span class="ok">buscando sus versiones…</span>
      <button class="ic" data-x title="Cerrar (Esc)">✕</button></header><div class="cheads"></div><div class="cbody"><p class="ok cload">Cargando…</p></div><footer></footer>`;
    dlg.querySelector('[data-x]').onclick = () => dlg.close();
    dlg.showModal();
  }
  let log;
  try { [log] = await Promise.all([api('/api/git/log?ruta=' + encodeURIComponent(path)), loadMerge()]); }
  catch (e) { if (early) dlg.close(); return ask('Comparar versiones', e.message, ['Entendido']); }
  if (early && !dlg.open) return; // lo cerró mientras cargaba
  if (!log.repositorio) { if (early) dlg.close(); return ask('Comparar versiones', `«${name}» no está en un repositorio git.`, ['Entendido']); }
  // versiones: lo que hay en el editor sin guardar, el disco y cada commit; si en una no existe el archivo, columna vacía
  const ed = edits.get(path), vers = [];
  const safe = (v, get) => async () => { try { return await get(); } catch { v.missing = true; return ''; } };
  const at = (v, hash, rel) => v.get = safe(v, async () => norm((await api(`/api/git/version?ruta=${encodeURIComponent(path)}&hash=${hash}&rel=${encodeURIComponent(rel)}`)).texto));
  if (ed && isDirty(ed)) vers.push({ id: 'editor', label: '✎ Editor (sin guardar)', get: async () => ed.text });
  const disk = { id: 'disco', label: '💾 Disco (actual)' };
  disk.get = safe(disk, async () => norm((await api('/api/abrir?ruta=' + encodeURIComponent(path))).texto ?? ''));
  vers.push(disk);
  for (const c of log.commits) {
    const v = { id: c.hash, c, label: `${msgParts(c.mensaje)[0]} · ${fmtWhen(c.ts)}`, title: `${c.corto} · ${c.autor} · ${c.fecha}\n${c.ruta}\n\n${c.mensaje}` };
    at(v, c.hash, c.ruta); vers.push(v);
  }
  // commits elegidos en el archivo anterior que no tocan este: se leen igual (el archivo tal como estaba en ese commit)
  for (const p of carry?.picks || []) if (/^[0-9a-f]{40}$/.test(p.id) && !vers.some(v => v.id === p.id)) {
    const v = { id: p.id, label: p.label, title: p.title + '\n\n(este commit no cambió este archivo)' }; at(v, p.id, log.rel); vers.push(v);
  }
  const cache = new Map(), text = v => cache.get(v.id) || cache.set(v.id, v.get()).get(v.id);
  const now = vers[0], c0 = vers.find(v => v.id === log.commits[0]?.hash), c1 = vers.find(v => v.id === log.commits[1]?.hash);
  let cols = carry?.cols || +(LS('desklens.cmpcols') || 2), pick = [c0 || now, now, now], hide = LS('desklens.cmpfold') === '1', mv = null;
  if (carry) pick = carry.picks.map(p => vers.find(v => v.id === p.id) || now);
  // «Ver» de un commit: si el disco es igual a ese commit (nada cambió después), disco ↔ commit saldría vacío;
  // a la izquierda va entonces el padre, para ver lo que cambió el commit
  if (carry?.antes && pick[0].id === 'disco' && pick[1] !== now && await text(pick[0]) === await text(pick[1])) {
    const a = carry.antes;
    let v = vers.find(x => x.id === a.id);
    if (!v) { v = { id: a.id, label: a.label, title: a.title }; at(v, a.id, carry.antesRel || log.rel); vers.push(v); }
    pick[0] = v;
  }
  const setCols = n => { cols = n; LS('desklens.cmpcols', n); pick = n === 2 ? [c0 || now, now] : [c1 || c0 || now, c0 || now, now]; build(); };
  const keep = () => ({ cols, picks: pick.slice(0, cols).map(v => ({ id: v.id, label: v.label, title: v.title || v.label })) });
  // «←» lleva siempre al archivo con el que se abrió el comparador (con lo que se tenía elegido entonces)
  const switchTo = ruta => compareDialog(ruta, { ...keep(), tab, origin: carry?.origin || { path, carry: { ...keep(), tab } } });

  const d = $('#dlg');
  // al pasar de archivo: la lista y las columnas actuales se quedan (atenuadas) mientras carga el nuevo
  const reuse = d.open && d.classList.contains('cmp');
  let oldList = reuse ? d.querySelector('.clist') : null, oldMerge = reuse ? d.querySelector('.cmerge') : null, oldMap = reuse ? d.querySelector('.cmap') : null;
  d.className = 'cmp'; d.oninput = d.onchange = null;
  d.onclose = () => { if (d.open) return; mv = null; cmpWrap = null; }; // un «close» tardío del modal anterior no cuenta
  const org = carry?.origin, orgName = org?.path.split(/[\\/]/).pop();
  d.innerHTML = `<header>${org ? `<button class="small" data-back title="Volver al archivo con el que abriste el comparador:\n${esc(org.path)}">← ${esc(orgName)}</button>` : ''}
      <b>Comparar versiones · ${esc(name)}</b><span class="ok">${log.commits.length} commit${log.commits.length === 1 ? '' : 's'} · ${esc(log.rel)}</span>
      <button class="small" data-busca title="¿Qué commit metió o quitó una línea? Escribe un texto de esa línea (o clic derecho en una línea: su historia)">🔍 Buscar el cambio</button>
      <span class="seg"><button data-c="2">2 columnas</button><button data-c="3">3 columnas</button></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="cheads"></div><div class="cbody"></div>
    <footer><button data-n="-1" title="Cambio anterior (Alt+↑)">↑</button><button data-n="1" title="Cambio siguiente (Alt+↓)">↓</button><span class="ok" id="cinfo"></span>
      <label class="ok"><input type="checkbox" id="cfold"> Ocultar líneas iguales</label>
      <label class="ok" title="Partir las líneas largas para verlas enteras (Alt+Z)"><input type="checkbox" id="cwrap"> Ajuste de línea</label>
      <label class="ok" title="Raya del color de cada autor y, al pasar el ratón por una línea, quién la escribió y cuándo"><input type="checkbox" id="cblame"> Autores</label>
      <span class="ok cleg"><i class="del"></i> quitado <i class="add"></i> añadido</span></footer>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-busca]').onclick = () => { tab = 'buscar'; const b = d.querySelector('.cbody'); if (!listShown) { listShown = true; listUi(); }
    b.querySelector('.ctabs [data-t=buscar]')?.click(); b.querySelector('.ctab[data-t=buscar] input')?.focus(); };
  d.querySelector('[data-back]')?.addEventListener('click', () => compareDialog(org.path, org.carry));
  d.querySelector('.seg').onclick = e => { const n = +e.target.dataset.c; if (n && n !== cols) setCols(n); };
  let chunks = [], curChunk = -1, jumpTo = () => {}, ro = null, buildSeq = 0;
  d.querySelector('footer').onclick = e => { const n = +e.target.dataset.n; if (n && chunks.length) jumpTo(curChunk < 0 ? (n > 0 ? 0 : chunks.length - 1) : Math.max(0, Math.min(chunks.length - 1, curChunk + n))); };
  let listShown = true; // al abrir, siempre visible; ◧ la oculta solo mientras el modal está abierto
  const listOn = () => listShown;
  const listBtn = iconBtn('panelLeft', 'Mostrar u ocultar la lista de cambios', () => {
    listShown = !listShown; listUi();
    mv && [mv.leftOriginal(), mv.editor(), mv.rightOriginal?.()].forEach(c => c?.refresh());
  });
  listBtn.id = 'clistb';
  const listUi = () => { listBtn.classList.toggle('on', listOn()); d.querySelector('.cbody').classList.toggle('nolist', !listOn()); };
  listUi();
  // Alt+↑ / Alt+↓: cambio anterior / siguiente (antes que CodeMirror, que los usaría para mover líneas)
  if (cmpKeys) d.removeEventListener('keydown', cmpKeys, true);
  d.addEventListener('keydown', cmpKeys = e => {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || !d.classList.contains('cmp')) return;
    e.preventDefault(); e.stopPropagation(); d.querySelector(`footer [data-n="${e.key === 'ArrowDown' ? 1 : -1}"]`).click();
  }, true);
  $('#cfold').checked = hide; $('#cfold').onchange = e => { hide = e.target.checked; LS('desklens.cmpfold', hide ? '1' : ''); build(); };
  $('#cwrap').checked = wrapOn(); $('#cwrap').onchange = () => toggleWrap();
  cmpWrap = () => { $('#cwrap').checked = wrapOn(); build(); };
  const blameUi = () => d.querySelector('.cbody').classList.toggle('noblame', !$('#cblame').checked);
  $('#cblame').checked = LS('desklens.cmpblame') !== '0';
  $('#cblame').onchange = e => { LS('desklens.cmpblame', e.target.checked ? '1' : '0'); blameUi(); };
  blameUi();

  async function build() {
    // la línea de arriba, antes de tocar nada (al volver a colocar la columna vieja, su scroll vuelve a 0)
    if (mv && !focusAfter) keepTop = mv.editor().lineAtHeight(mv.editor().getScrollInfo().top + 2, 'local'); // la línea de arriba
    d.querySelectorAll('.seg button').forEach(b => b.classList.toggle('on', +b.dataset.c === cols));
    const H = d.querySelector('.cheads'), body = d.querySelector('.cbody');
    H.replaceChildren(...pick.slice(0, cols).map((v, i) => {
      const h = document.createElement('div'); h.className = 'chead';
      const sel = Object.assign(button(v.label + (v.missing ? ' · no existe en esta versión' : '') + ' ▾', e => { e.stopPropagation(); openMenu(sel, versionItems(v, i), { search: 'Filtrar: mensaje, autor, fecha, hash o archivo desplegado' }); }),
        { className: 'cpick' + (v.missing ? ' missing' : ''), title: (v.title || v.label) + '\n\nClic: elegir otra versión' });
      const back = Object.assign(button('↩', () => restore(v)), { className: 'small', title: 'Restaurar esta versión: se copia al editor sin guardar, para revisarla antes de guardar' });
      h.append(sel, back); return h;
    }), listBtn);
    // mientras carga, la lista de la izquierda sigue (sin parpadeo ni salto de pestaña); solo el centro dice «Cargando…»
    body.style.setProperty('--clw', Math.max(160, Math.min(600, +(LS('desklens.cmplw') || 250))) + 'px'); // el ancho guardado ya, no al terminar de cargar
    const keepList = body.querySelector('.clist') || oldList, keepMerge = body.querySelector('.cmerge') || oldMerge, keepMap = body.querySelector('.cmap') || oldMap;
    oldList = oldMerge = oldMap = null;
    const loading = Object.assign(document.createElement('p'), { className: 'ok cload', textContent: 'Cargando…' });
    if (keepMerge) { keepMerge.classList.add('stale'); body.replaceChildren(...[keepList, keepMerge, keepMap].filter(Boolean), loading); loading.classList.add('over'); syncHeads(); }
    else { body.replaceChildren(...(keepList ? [keepList] : []), loading); syncHeads(); }
    const seq = ++buildSeq;
    let texts;
    try { texts = await Promise.all(pick.slice(0, cols).map(text)); }
    catch (e) { loading.textContent = '⚠️ ' + e.message; keepMerge?.classList.remove('stale'); return; }
    if (!d.open || seq !== buildSeq) return; // mientras cargaba se eligió otra cosa
    H.querySelectorAll('.cpick').forEach((b, i) => { const v = pick[i]; if (v?.missing) { b.classList.add('missing'); b.textContent = v.label + ' · no existe en esta versión ▾'; } });
    body.innerHTML = `<nav class="clist"><div class="ctabs"><button data-t="cambios">Cambios <span></span></button><button data-t="archivos">Archivos <span></span></button><button data-t="buscar" title="Buscar el cambio: qué commit metió o quitó una línea">🔍</button></div>
        <section class="ctab" data-t="cambios"><input type="search" placeholder="Filtrar cambios…" aria-label="Filtrar cambios"><div class="cl"></div></section>
        <section class="ctab" data-t="archivos"><input type="search" placeholder="Filtrar archivos…" aria-label="Filtrar archivos"><div class="cl"></div><p class="csum"></p></section>
        <section class="ctab" data-t="buscar"><input type="search" placeholder="Texto de la línea que buscas… (Intro)" aria-label="Buscar el cambio"><div class="cl"></div></section></nav>
      <div class="cmerge"></div><div class="cmap" title="Mapa de cambios: clic o arrastra para ir"><i class="cview"></i></div>`;
    const info = CodeMirror.findModeByFileName(name), dark = isDark();
    // 2 columnas: izquierda (origLeft) | derecha (value) · 3: izquierda | centro (value) | derecha (orig)
    body.querySelector('.cmerge').classList.add('fresh'); // aparece con un fundido corto
    mv = CodeMirror.MergeView(body.querySelector('.cmerge'), { value: texts[1], origLeft: texts[0], orig: cols === 3 ? texts[2] : null,
      gutters: ['cm-blame', 'CodeMirror-linenumbers'], // hueco de la raya de autores reservado: no empuja el texto al llegar
      lineNumbers: true, coverGutterNextToScrollbar: true, readOnly: true, revertButtons: false, highlightDifferences: true, connect: 'align', lineWrapping: wrapOn(),
      collapseIdentical: hide ? 3 : false, mode: info?.mime || info?.mimes?.[0], theme: dark ? 'material-darker' : 'default' });
    if (info) CodeMirror.autoLoadMode(mv.editor(), info.mode);
    const panes = [mv.leftOriginal(), mv.editor(), mv.rightOriginal?.()].filter(Boolean);
    panes.forEach(c => c.refresh()); // ya con la altura del modal: aparece el scroll
    pick.slice(0, cols).forEach((v, i) => blameOn(panes[i], v));
    changesUi(body);
    filesUi(body);
    resizers(body, panes);
    searchUi(body, panes);
    pairHover(panes);
    if (focusAfter) { const f = focusAfter; focusAfter = null; keepTop = null; focusLine(panes, f); }
    else if (keepTop != null) { const E = mv.editor(); E.scrollTo(null, E.heightAtLine(Math.min(keepTop, E.lineCount() - 1), 'local')); keepTop = null; }
  }
  // ---- 🔍 Buscar el cambio (git log -S) y 📜 historia de una línea (git log -L): resultados en la pestaña 🔍 ----
  let keepTop = null, focusAfter = null, found = null; // found: { titulo, filas: [{ hash, linea, texto, mas, menos, nota }] }
  const vacio = { id: 'vacio', label: '∅ Antes de existir', title: 'El archivo aún no existía', get: async () => '' };
  function goTo(hash, linea, needle) { // izquierda: la versión anterior del archivo; derecha (o centro): ese commit
    const k = log.commits.findIndex(c => c.hash === hash), after = vers.find(v => v.id === hash);
    if (!after) return flash('Ese commit no está en la lista de versiones de este archivo');
    const before = vers.find(v => v.id === log.commits[k + 1]?.hash) || vacio;
    pick = cols === 2 ? [before, after] : [before, after, now];
    focusAfter = { linea, needle }; build();
  }
  function focusLine(panes, { linea, needle }) { // baja a la línea con el texto (la más cercana a «linea») y la resalta
    const near = cm => { let best = -1; if (!needle) return linea ? Math.min(linea - 1, cm.lineCount() - 1) : -1;
      for (let l = 0; l < cm.lineCount(); l++) if (cm.getLine(l).includes(needle) && (best < 0 || Math.abs(l - (linea - 1)) < Math.abs(best - (linea - 1)))) best = l;
      return best; };
    for (const cm of [panes[1], panes[0]]) {
      const l = near(cm); if (l < 0) continue;
      cm.scrollTo(null, cm.heightAtLine(l, 'local') - cm.getScrollInfo().clientHeight / 2 + 20);
      cm.addLineClass(l, 'background', 'cm-flash'); setTimeout(() => cm.removeLineClass(l, 'background', 'cm-flash'), 1300);
      return;
    }
  }
  function searchUi(body, panes) {
    const box = body.querySelector('.ctab[data-t=buscar]'), L = box.querySelector('.cl'), q = box.querySelector('input');
    const draw = () => {
      if (!found) { L.innerHTML = '<p class="ok">Escribe un texto que esté (o estuvo) en la línea y pulsa Intro: salen los commits que la metieron o la quitaron.<br><br>O clic derecho en una línea de las columnas → 📜 Historia de esta línea.</p>'; return; }
      L.replaceChildren(Object.assign(document.createElement('div'), { className: 'fgroup', textContent: found.titulo }));
      if (found.aviso || !found.filas.length) return L.append(Object.assign(document.createElement('p'), { className: 'ok', textContent: found.aviso || 'Ningún commit.' }));
      for (const f of found.filas) {
        const c = log.commits.find(x => x.hash === f.hash), a = document.createElement('a');
        a.className = 'chg ' + (f.mas && f.menos ? 'mod' : f.menos ? 'del' : 'add');
        a.innerHTML = `<b></b><span></span><em></em><code></code>`;
        a.querySelector('span').textContent = c ? `${fmtWhen(c.ts)} · ${msgParts(c.mensaje)[0]}` : f.hash.slice(0, 7);
        a.querySelector('em').textContent = f.nota;
        a.querySelector('code').textContent = f.texto || '';
        a.title = c ? `${c.corto} · ${c.autor} · ${c.fecha}\n${c.mensaje}\n\nClic: comparar este commit con la versión anterior` : f.hash;
        a.onclick = () => { L.querySelector('.chg.cur')?.classList.remove('cur'); a.classList.add('cur'); goTo(f.hash, f.linea, f.needle); };
        L.append(a);
      }
    };
    q.value = found?.q || '';
    q.onkeydown = async e => {
      if (e.key !== 'Enter' || !q.value.trim()) return;
      const t = q.value; found = { q: t, titulo: `🔍 «${t}»`, filas: [] }; L.innerHTML = '<p class="ok">Buscando en los commits…</p>';
      let r; try { r = await api(`/api/git/buscar?ruta=${encodeURIComponent(path)}&texto=${encodeURIComponent(t)}`); }
      catch (err) { found.aviso = '⚠️ ' + err.message; return draw(); }
      found.filas = r.commits.map(x => ({ hash: x.hash, linea: x.linea, needle: t, texto: '',
        mas: x.mas, menos: x.menos, nota: x.mas && x.menos ? 'cambiada' : x.menos ? `quitada −${x.menos}` : `añadida +${x.mas}` }));
      if (!found.filas.length) found.aviso = 'Ningún commit metió ni quitó una línea con ese texto (mayúsculas y espacios cuentan).';
      if (box.isConnected) draw();
    };
    // clic derecho en una línea de cualquier columna
    panes.forEach((cm, i) => cm.getWrapperElement().addEventListener('contextmenu', e => {
      e.preventDefault();
      const ln = cm.coordsChar({ left: e.clientX, top: e.clientY }, 'window').line, t = cm.getLine(ln) ?? '';
      openMenu({ x: e.clientX, y: e.clientY }, [{ head: `Línea ${ln + 1}` },
        ['📜  Historia de esta línea', () => lineHist(cm, ln, pick[i]), { title: 'Cada commit que cambió esta línea, del más reciente al más viejo' }],
        ...(t.trim() ? [['🔍  Buscar el cambio de este texto', () => { found = null; showBuscar(); const i = d.querySelector('.ctab[data-t=buscar] input'); i.value = t.trim(); i.onkeydown({ key: 'Enter' }); }]] : []),
        '-', ['⧉  Copiar la línea', () => copyText(t, 'Línea copiada')]]);
    }));
    draw();
  }
  const showBuscar = () => { tab = 'buscar'; if (!listShown) { listShown = true; listUi(); } d.querySelector('.ctabs [data-t=buscar]')?.click(); };
  async function lineHist(cm, ln, v) { // v: la versión de esa columna (un commit: su historia va de él hacia atrás)
    showBuscar();
    const L = d.querySelector('.ctab[data-t=buscar] .cl'), corto = (cm.getLine(ln) || '').trim();
    found = { q: '', titulo: `📜 Línea ${ln + 1}: ${corto.slice(0, 60) || '(vacía)'}`, filas: [] }; L.innerHTML = '<p class="ok">Buscando su historia…</p>';
    let r; try { r = await api('/api/hist/linea', { ruta: path, texto: cm.getValue(), linea: ln + 1, fuente: 'git',
      ...(v?.c ? { desde: v.id, rel_desde: v.c.ruta } : /^[0-9a-f]{40}$/.test(v?.id) ? { desde: v.id, rel_desde: log.rel } : {}) }); }
    catch (err) { r = { versiones: [], error: err.message }; }
    if (r.error) found.aviso = '⚠️ ' + r.error;
    else if (r.sin_commit) found.aviso = 'Esta línea no está en el último commit: aún no tiene historia en git (elige «Disco» o un commit reciente en esa columna).';
    found.filas = (r.versiones || []).map(v => {
      const first = (v.texto || '').split('\n').find(x => x.trim()) || '';
      return { hash: v.hash, linea: v.linea, needle: first.trim() || null, texto: first.trim() || (v.antes != null ? '(se quitó)' : ''),
        mas: 1, menos: v.antes != null ? 1 : 0, nota: v.antes == null ? 'creada' : 'cambiada' };
    });
    const box = d.querySelector('.ctab[data-t=buscar]');
    if (box) searchUi(d.querySelector('.cbody'), []); // vuelve a pintar la lista (sin volver a poner los clics derechos)
  }
  // ---- al pasar el ratón por una línea, se marca también su pareja en las otras columnas (misma altura: van alineadas) ----
  function pairHover(panes) {
    let marks = [], raf = 0;
    const clear = () => { marks.forEach(([cm, l]) => cm.removeLineClass(l, 'background', 'cm-pair')); marks = []; };
    panes.forEach(cm => {
      const W = cm.getWrapperElement();
      W.addEventListener('mousemove', e => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
        clear();
        for (const o of panes) { const r = o.getWrapperElement().getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom) continue;
          const l = o.lineAtHeight(e.clientY, 'window'); const cc = l >= 0 && l < o.lineCount() && o.charCoords({ line: l, ch: 0 }, 'window'); if (cc && e.clientY >= cc.top - 1 && e.clientY <= cc.bottom + 1) { o.addLineClass(l, 'background', 'cm-pair'); marks.push([o, l]); } }
      }); });
      W.addEventListener('mouseleave', () => { cancelAnimationFrame(raf); clear(); });
    });
  }
  // ---- pestañas del panel izquierdo: Cambios | Archivos (los que tocó el commit de cada columna) ----
  let tab = carry?.tab || 'cambios'; // al pasar de archivo se sigue en la misma pestaña
  const filesOf = gitFilesCache; // hash → promesa de /api/git/archivos (un commit no cambia: vale para toda la sesión)
  function filesUi(body) {
    const T = body.querySelector('.ctabs'), showTab = t => {
      tab = t;
      T.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
      body.querySelectorAll('.ctab').forEach(s => s.hidden = s.dataset.t !== t);
    };
    T.onclick = e => { const b = e.target.closest('[data-t]'); if (b) showTab(b.dataset.t); };
    showTab(tab);
    const box = body.querySelector('.ctab[data-t=archivos]'), L = box.querySelector('.cl'), count = T.querySelector('[data-t=archivos] span');
    const commits = [...new Map(pick.slice(0, cols).filter(v => /^[0-9a-f]{40}$/.test(v.id)).map(v => [v.id, v])).values()];
    if (!commits.length) { L.innerHTML = '<p class="ok">Las columnas no tienen ningún commit elegido (Disco o Editor): elige uno en un combo de arriba.</p>'; count.textContent = ''; return; }
    L.innerHTML = '<p class="ok">Cargando archivos…</p>';
    Promise.all(commits.map(v => (filesOf.get(v.id) || filesOf.set(v.id, api(`/api/git/archivos?ruta=${encodeURIComponent(path)}&hash=${v.id}`)).get(v.id))
      .then(r => ({ v, r }), e => ({ v, err: e.message })))).then(groups => {
      if (!body.isConnected) return;
      const ST = { M: 'modificado', A: 'añadido', D: 'borrado', R: 'renombrado', C: 'copiado', T: 'cambió de tipo' }, types = {};
      let n = 0;
      L.replaceChildren(...groups.flatMap(({ v, r, err }) => {
        const head = Object.assign(document.createElement('div'), { className: 'fgroup', title: v.title || v.label });
        head.textContent = v.label;
        if (err) return [head, Object.assign(document.createElement('p'), { className: 'ok', textContent: '⚠️ ' + err })];
        n += r.archivos.length;
        return [head, ...r.archivos.map(f => {
          const ext = (f.rel.match(/\.([^./]+)$/)?.[1] || '—').toLowerCase().replace(/^php$/, f.rel.endsWith('.blade.php') ? 'blade' : 'php');
          types[ext] = (types[ext] || 0) + 1;
          const here = f.ruta.toLowerCase() === path.toLowerCase(), a = document.createElement('a');
          a.className = 'cfrow' + (here ? ' cur' : '') + (f.estado === 'D' ? ' del' : '');
          a.dataset.t = plainTxt(f.rel);
          a.title = `${ST[f.estado] || f.estado}: ${f.rel}${f.antes ? '\nantes: ' + f.antes : ''}${here ? '\n\nEs el archivo que estás viendo' : '\n\nClic: comparar este archivo con las mismas versiones'}`;
          a.innerHTML = `<i class="fext">${esc(ext.slice(0, 5))}</i><b class="st ${f.estado}">${f.estado}</b><span><bdi></bdi></span>`;
          a.querySelector('bdi').textContent = f.rel;
          if (!here) a.onclick = () => { L.querySelector('.cfrow.cur')?.classList.remove('cur'); a.classList.add('cur'); switchTo(f.ruta); }; // marcado ya, mientras carga
          return a;
        })];
      }));
      count.textContent = n;
      box.querySelector('.csum').textContent = Object.entries(types).sort((a, b) => b[1] - a[1]).map(([t, k]) => `${k} .${t}`).join(' · ');
    });
    box.querySelector('input').oninput = e => {
      const words = plainTxt(e.target.value.trim()).split(/\s+/).filter(Boolean);
      L.querySelectorAll('.cfrow').forEach(r => r.hidden = !words.every(w => r.dataset.t.includes(w)));
    };
  }
  // ---- anchos: lista de cambios (borde derecho) y columnas (el hueco entre ellas); doble clic = ancho original; se recuerdan ----
  function syncHeads() { // cada combo encima de su columna, midan lo que midan
    const H = d.querySelector('.cheads'), ps = d.querySelectorAll('.cmerge .CodeMirror-merge-pane'), heads = H.querySelectorAll('.chead');
    H.style.height = Math.max(40, ...[...heads].map(h => h.offsetHeight + 12)) + 'px'; // 6 px arriba y abajo
    const b = H.getBoundingClientRect();
    if (!ps.length) { // aún cargando: repartidos a partes iguales a la derecha de la lista
      const x0 = (d.querySelector('.clist')?.offsetWidth || 0) + 8, w = (b.width - x0 - 28) / heads.length;
      return heads.forEach((h, i) => Object.assign(h.style, { left: x0 + i * w + 'px', width: w - 12 + 'px' }));
    }
    // con la lista oculta la 1.ª columna empieza en el borde: su combo no puede quedar debajo del botón ▤
    const btn = H.querySelector('#clistb'), minL = btn ? btn.offsetLeft + btn.offsetWidth + 8 : 0;
    heads.forEach((h, i) => {
      const r = ps[i]?.getBoundingClientRect(); if (!r) return;
      const left = r.left - b.left, cut = Math.max(0, minL - left);
      Object.assign(h.style, { left: left + cut + 'px', width: r.width - cut + 'px' });
    });
  }
  function resizers(body, panes) {
    const drag = (e, move, done) => {
      e.preventDefault(); document.body.classList.add('dragging');
      const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); document.body.classList.remove('dragging'); done?.(); };
      addEventListener('mousemove', move); addEventListener('mouseup', up);
    };
    const refresh = () => { panes.forEach(c => c.refresh()); syncHeads(); };
    // lista de cambios
    const LW = () => +(LS('desklens.cmplw') || 250), setLW = w => { body.style.setProperty('--clw', Math.max(160, Math.min(600, w)) + 'px'); };
    setLW(LW());
    const g = Object.assign(document.createElement('div'), { className: 'clrs', title: 'Arrastra para cambiar el ancho · doble clic: ancho original' });
    body.querySelector('.clist').append(g);
    g.onmousedown = e => { const x0 = e.clientX, w0 = body.querySelector('.clist').offsetWidth;
      drag(e, ev => { setLW(w0 + ev.clientX - x0); refresh(); }, () => LS('desklens.cmplw', body.querySelector('.clist').offsetWidth)); };
    g.ondblclick = () => { LS('desklens.cmplw', 250); setLW(250); refresh(); };
    // columnas: el hueco entre dos columnas reparte el ancho entre esas dos
    const M = body.querySelector('.CodeMirror-merge'), ps = [...M.querySelectorAll('.CodeMirror-merge-pane')], key = 'desklens.cmpw' + cols;
    try { JSON.parse(LS(key) || 'null')?.forEach((w, i) => ps[i] && (ps[i].style.width = w + '%')); } catch {}
    M.querySelectorAll('.CodeMirror-merge-gap').forEach((gap, k) => {
      gap.title = 'Arrastra para cambiar el ancho de las columnas · doble clic: iguales';
      gap.onmousedown = e => {
        if (e.target.closest('.CodeMirror-merge-copy, .CodeMirror-merge-scrolllock')) return;
        const A = ps[k], B = ps[k + 1], W = M.clientWidth, a0 = A.offsetWidth, sum = a0 + B.offsetWidth, x0 = e.clientX;
        let raf = 0;
        drag(e, ev => {
          const a = Math.max(150, Math.min(sum - 150, a0 + ev.clientX - x0));
          A.style.width = a / W * 100 + '%'; B.style.width = (sum - a) / W * 100 + '%';
          cancelAnimationFrame(raf); raf = requestAnimationFrame(refresh);
        }, () => LS(key, JSON.stringify(ps.map(p => +(p.offsetWidth / W * 100).toFixed(2)))));
      };
      gap.ondblclick = () => { ps.forEach(p => p.style.width = ''); LS(key, ''); refresh(); };
    });
    ro?.disconnect(); (ro = new ResizeObserver(() => syncHeads())).observe(body.querySelector('.cmerge')); // ventana o lista cambian de ancho
    syncHeads();
  }
  // ---- lista de cambios y mapa: las coordenadas son las líneas de la columna «value» (derecha en 2, centro en 3) ----
  function changesUi(body) {
    const E = mv.editor(), L = body.querySelector('.ctab[data-t=cambios] .cl'), M = body.querySelector('.cmap'), view = M.querySelector('.cview');
    const lineText = (cm, a, b) => { for (let l = a; l < b; l++) { const t = cm.getLine(l)?.trim(); if (t) return t; } return ''; };
    // l: izquierda (más vieja) frente a value · r: value frente a derecha (más nueva)
    const info = (c, side) => {
      const orig = side === 'l' ? mv.leftOriginal() : mv.rightOriginal();
      const nw = side === 'l' ? [E, c.editFrom, c.editTo] : [orig, c.origFrom, c.origTo];
      const od = side === 'l' ? [orig, c.origFrom, c.origTo] : [E, c.editFrom, c.editTo];
      const add = nw[2] - nw[1], del = od[2] - od[1], type = add && del ? 'mod' : add ? 'add' : 'del';
      const all = ([cm, a, b]) => cm.getRange({ line: a, ch: 0 }, { line: b, ch: 0 }); // para el filtro: todas las líneas, de las dos versiones
      return { from: c.editFrom, to: c.editTo, orig, oFrom: c.origFrom, oTo: c.origTo, type, side,
        n: type === 'mod' ? `~${Math.max(add, del)}` : type === 'add' ? `+${add}` : `−${del}`,
        text: add ? lineText(...nw) : lineText(...od), full: all(nw) + '\n' + all(od) };
    };
    chunks = [...(mv.leftChunks() || []).map(c => info(c, 'l')), ...(cols === 3 ? (mv.rightChunks() || []).map(c => info(c, 'r')) : [])]
      .sort((a, b) => a.from - b.from);
    curChunk = -1;
    const TYPE = { add: 'añadido', del: 'quitado', mod: 'cambiado' }, SIDE = { l: 'izq. ↔ centro', r: 'centro ↔ der.' };
    L.innerHTML = chunks.length ? '' : '<p class="ok">Sin diferencias.</p>';
    chunks.forEach((c, i) => {
      const r = document.createElement('a');
      r.className = 'chg ' + c.type; r.dataset.t = plainTxt(`${c.from + 1} ${c.full}`);
      r.innerHTML = `<b data-n="${i + 1}"></b><span><i class="st ${c.type}">${{ add: '+', del: '−', mod: '~' }[c.type]}</i> L ${c.from + 1}${cols === 3 ? ` · ${SIDE[c.side]}` : ''}</span><em>${c.n}</em><code></code>`;
      r.querySelector('code').textContent = c.text || '(línea vacía)';
      r.title = `Cambio ${i + 1}: ${TYPE[c.type]} · línea ${c.from + 1}${c.to - c.from > 1 ? '–' + c.to : ''}\n${c.text}`;
      r.onclick = () => jumpTo(i);
      L.append(r);
    });
    body.querySelector('.ctabs [data-t=cambios] span').textContent = chunks.length;
    body.querySelector('.ctab[data-t=cambios] input').oninput = e => { // varias palabras: todas deben estar en el cambio; sin tildes ni mayúsculas
      const words = plainTxt(e.target.value.trim()).split(/\s+/).filter(Boolean);
      let shown = 0;
      L.querySelectorAll('.chg').forEach(r => { r.hidden = !words.every(w => r.dataset.t.includes(w)); shown += !r.hidden; });
      let none = L.querySelector('.cnone');
      if (!none) L.append(none = Object.assign(document.createElement('p'), { className: 'ok cnone' }));
      none.textContent = chunks.length && !shown ? `Ningún cambio contiene «${e.target.value.trim()}».` : '';
    };
    // mapa: una marca por cambio a su altura en el archivo, y el recuadro de lo que se ve
    const H = () => E.getScrollInfo().height, top = l => E.heightAtLine(l, 'local');
    M.querySelectorAll('.cmk').forEach(x => x.remove());
    chunks.forEach((c, i) => {
      const k = document.createElement('i'), h = H();
      k.className = 'cmk ' + c.type; k.title = `Cambio ${i + 1} · línea ${c.from + 1} · ${c.n} ${TYPE[c.type]}`;
      Object.assign(k.style, { top: top(c.from) / h * 100 + '%', height: `max(5px, ${(top(Math.max(c.to, c.from + 1)) - top(c.from)) / h * 100}%)` });
      M.append(k);
    });
    const track = () => {
      const s = E.getScrollInfo(), mid = s.top + s.clientHeight / 2;
      Object.assign(view.style, { top: s.top / s.height * 100 + '%', height: s.clientHeight / s.height * 100 + '%' });
      if (Date.now() < hold) return; // recién saltado: manda el cambio elegido, no el del centro
      // el cambio visible más cercano al centro; si no se ve ninguno, el último que quedó arriba
      let i = -1, best = Infinity;
      chunks.forEach((c, j) => { const y = top(c.from); if (y >= s.top && y <= s.top + s.clientHeight && Math.abs(y - mid) < best) { best = Math.abs(y - mid); i = j; } });
      if (i < 0) chunks.forEach((c, j) => { if (top(c.from) <= mid) i = j; });
      setCur(i);
    };
    let hold = 0;
    const setCur = i => {
      if (i !== curChunk) {
        curChunk = i;
        L.querySelector('.chg.cur')?.classList.remove('cur');
        const r = L.querySelectorAll('.chg')[i]; r?.classList.add('cur'); r?.scrollIntoView({ block: 'nearest' });
      }
      $('#cinfo').textContent = !chunks.length ? 'Sin diferencias' : `Cambio ${Math.max(curChunk, 0) + 1} de ${chunks.length}`;
    };
    E.on('scroll', track); track();
    const toY = e => { const r = M.getBoundingClientRect(), s = E.getScrollInfo(); E.scrollTo(null, (e.clientY - r.top) / r.height * s.height - s.clientHeight / 2); track(); };
    M.onmousedown = e => {
      e.preventDefault(); toY(e);
      const mv2 = ev => toY(ev), up = () => { removeEventListener('mousemove', mv2); removeEventListener('mouseup', up); };
      addEventListener('mousemove', mv2); addEventListener('mouseup', up);
    };
    jumpTo = i => { // baja al cambio, lo deja al centro y lo resalta un momento en las dos columnas
      const c = chunks[i]; if (!c) return;
      const s = E.getScrollInfo(); hold = Date.now() + 400; setCur(i);
      E.scrollTo(null, top(c.from) - s.clientHeight / 2 + 20);
      E.setCursor(c.from, 0);
      const flash = (cm, a, b) => { for (let l = a; l < Math.max(b, a + 1) && l < cm.lineCount(); l++) { cm.addLineClass(l, 'background', 'cm-flash'); setTimeout(() => cm.removeLineClass(l, 'background', 'cm-flash'), 1300); } };
      flash(E, c.from, c.to); flash(c.orig, c.oFrom, c.oTo);
    };
  }
  // ---- autoría (git blame): raya del color del autor junto al número y, al pasar el ratón, autor · fecha · commit al final de la línea ----
  const blames = new Map();
  const blameOf = v => blames.get(v.id) || blames.set(v.id, api('/api/git/blame', v.id === 'editor' ? { ruta: path, texto: ed.text }
    : v.id === 'disco' ? { ruta: path } : { ruta: path, hash: v.id, rel: log.commits.find(c => c.hash === v.id).ruta })).get(v.id);
  async function blameOn(cm, v) {
    let b; try { b = await blameOf(v); } catch { return; } // sin blame (archivo nuevo, binario…): la comparación sigue igual
    if (!d.open || !cm.getWrapperElement().isConnected) return;
    if (!cm.getOption('gutters').includes('cm-blame')) cm.setOption('gutters', ['cm-blame', ...cm.getOption('gutters')]);
    cm.operation(() => b.lineas.forEach((ci, ln) => {
      const c = b.commits[ci], m = document.createElement('div');
      m.className = 'cm-blamebar'; m.style.background = authorColor(c);
      cm.setGutterMarker(ln, 'cm-blame', m);
    }));
    // etiqueta flotante pegada al borde derecho, a la altura de la línea: no cambia el texto ni la altura de nada
    // y se ve aunque la línea sea más larga que la columna
    let shown = -1;
    const W = cm.getWrapperElement(), tag = document.createElement('div');
    tag.className = 'cm-blamei'; tag.hidden = true; W.append(tag);
    const clear = () => { tag.hidden = true; shown = -1; };
    W.addEventListener('mousemove', e => {
      if (e.target === tag) return;
      const ln = cm.coordsChar({ left: e.clientX, top: e.clientY }, 'window').line, c = b.commits[b.lineas[ln]];
      if (ln === shown) return;
      clear(); if (!c || !$('#cblame').checked) return;
      shown = ln;
      tag.style.setProperty('--ac', authorColor(c));
      tag.textContent = c.local ? '● Sin commit · cambio local' : `● ${c.autor} · ${fmtWhen(c.ts)} · ${msgParts(c.mensaje)[0]}`;
      tag.title = c.local ? 'Esta línea aún no está en ningún commit' : `${c.corto} · ${c.autor} · ${c.fecha}\n\n${c.mensaje}`;
      const top = cm.charCoords({ line: ln, ch: 0 }, 'window').top, bottom = cm.charCoords({ line: ln, ch: 0 }, 'window').bottom;
      tag.hidden = false;
      tag.style.top = top - W.getBoundingClientRect().top + (bottom - top - tag.offsetHeight) / 2 + 'px';
    });
    W.addEventListener('mouseleave', e => e.relatedTarget !== tag && clear());
    cm.on('scroll', clear);
    // la etiqueta está fuera de la zona que hace scroll: si la rueda cae sobre ella, se oculta y el desplazamiento pasa a la columna
    tag.addEventListener('wheel', e => { e.preventDefault(); clear(); cm.scrollTo(null, cm.getScrollInfo().top + (e.deltaMode === 1 ? e.deltaY * cm.defaultTextHeight() : e.deltaY)); }, { passive: false });
  }
  async function restore(v) {
    const t = await text(v);
    if (!edits.has(path)) startEdit(path, await api('/api/abrir?ruta=' + encodeURIComponent(path)));
    const e = edits.get(path);
    d.close();
    if (editorCM && cur === path) editorCM.setValue(t); else { e.text = t; await openTab(path, true); }
    flash('↩ Versión copiada al editor: revísala y pulsa Guardar');
  }
  // fila del combo: clic = esa versión; en un commit, ▸ despliega sus archivos y clic en uno = comparar ese archivo con las mismas versiones
  // Lista de versiones agrupada por día (Hoy, Ayer, …); al filtrar, los títulos de día se ocultan
  function versionItems(v, i) {
    const items = []; let day = null;
    for (const x of vers) {
      const k = x.c && dayKey(x.c.ts); if (k && k !== day) items.push({ head: (day = k)[0].toUpperCase() + k.slice(1) });
      items.push(versionRow(x, x === v, i));
    }
    return items;
  }
  // Fila de un commit en 2 líneas: «título · detalle … hora» y «autor … 📄 N archivos ▸» (despliega sus archivos).
  // El hash y la fecha completa van ocultos en la fila para que el filtro los siga encontrando.
  function versionRow(x, on, i) {
    const choose = () => { pick[i] = x; build(); };
    if (!/^[0-9a-f]{40}$/.test(x.id)) return [(on ? '✓ ' : '') + x.label, choose, { title: x.title || x.label }];
    const c = x.c, [t, det] = c ? msgParts(c.mensaje) : [x.label, ''];
    const row = document.createElement('div'); row.className = 'vrow' + (on ? ' on' : '');
    const main = Object.assign(button('', () => { closeMenu(); choose(); }), { title: x.title || x.label, className: 'vmain' });
    main.innerHTML = `<span class="vt"><b>${esc(t)}</b><span class="vd">${det ? '· ' + esc(det) : ''}</span>`
      + `<span class="vw">${c ? esc(dayKey(c.ts) === 'Hoy' ? fmtWhen(c.ts) : hhmm(c.ts)) : ''}</span></span>`
      + (c ? `<span class="va">${esc(c.autor)}</span><span class="vh">${esc(c.corto)} ${esc(c.fecha)}</span>` : '');
    const files = Object.assign(document.createElement('div'), { className: 'vfiles', hidden: true });
    const nTxt = n => n ? `📄 ${n} archivo${n === 1 ? '' : 's'}` : '📄 Archivos';
    const exp = Object.assign(button(nTxt(c?.n) + ' ▸', async e => {
      e.stopPropagation();
      files.hidden = !files.hidden; exp.textContent = nTxt(c?.n ?? +exp.dataset.n) + (files.hidden ? ' ▸' : ' ▾');
      if (files.hidden || files.dataset.done) return;
      files.dataset.done = 1; files.innerHTML = '<span class="ok">Cargando archivos…</span>';
      let r; try { r = await api(`/api/git/archivos?ruta=${encodeURIComponent(path)}&hash=${x.id}`); }
      catch (err) { files.innerHTML = `<span class="ok">⚠️ ${esc(err.message)}</span>`; return; }
      exp.dataset.n = r.archivos.length; exp.textContent = nTxt(r.archivos.length) + ' ▾';
      const ST = { M: 'modificado', A: 'añadido', D: 'borrado', R: 'renombrado', C: 'copiado', T: 'cambió de tipo' };
      files.replaceChildren(...r.archivos.map(f => {
        const a = button('', () => { closeMenu(); if (f.ruta.toLowerCase() !== path.toLowerCase()) switchTo(f.ruta); });
        a.className = 'vfile' + (f.estado === 'D' ? ' del' : ''); a.title = `${ST[f.estado] || f.estado}: ${f.rel}${f.antes ? '\nantes: ' + f.antes : ''}\n\nClic: comparar este archivo con las mismas versiones`;
        a.innerHTML = `<b class="st ${f.estado}">${f.estado}</b><span><bdi></bdi></span>${f.ruta.toLowerCase() === path.toLowerCase() ? '<i>● este</i>' : ''}`
          + (f.mas == null ? '' : `<small class="vn">${f.mas ? `<ins>+${f.mas}</ins>` : ''} ${f.menos ? `<del>−${f.menos}</del>` : ''}</small>`);
        a.querySelector('bdi').textContent = f.rel; // <bdi>: la ruta en su orden aunque se recorte por la izquierda
        return a;
      }));
    }), { className: 'vexp', title: 'Ver los archivos de este commit (clic en uno: compararlo con las mismas versiones)' });
    const head = Object.assign(document.createElement('div'), { className: 'vhead' }); head.append(main, exp);
    row.append(head, files);
    return { el: row, btn: main };
  }
  if (!d.open) d.showModal();
  carry ? build() : setCols(cols);
}

// Color fijo por autor (sale de su nombre): el mismo en todas las columnas y archivos; lo no confirmado, gris
function authorColor(c) {
  if (c.local) return 'var(--faint)';
  let h = 0; for (const ch of c.autor) h = (h * 31 + ch.codePointAt(0)) % 9973;
  const hue = [212, 338, 28, 152, 268, 188, 4, 52][h % 8]; // 8 tonos bien distintos entre sí
  return `hsl(${hue} 65% ${isDark() ? 68 : 42}%)`;
}

function toggle(el) {
  if (el.closest('#tfilt')) { kidsOf(el).hidden = !el.classList.toggle('open'); return; } // vista filtrada: solo se pliega lo que ya se ve
  tree.set(el.dataset.path, !tree.get(el.dataset.path)); tree.get(el.dataset.path) ? expand(el) : collapse(el); syncFold(); }
// Orden del árbol por proyecto (⋮ del proyecto): 'alfa-asc' | 'alfa-desc' | 'fecha-asc' | 'fecha-desc'; las carpetas siempre antes
const sortMap = () => { try { return JSON.parse(LS('desklens.orden') || '{}'); } catch { return {}; } };
function sortOf(ruta) {
  const low = ruta.toLowerCase(), p = side.proyectos.find(x => under(ruta, x.ruta));
  const o = (p && sortMap()[p.ruta]) || 'alfa-asc';
  return { alfa: 'alfa-asc', fecha: 'fecha-desc' }[o] || o; // valores de la primera versión
}
// Ordena una carpeta del árbol según su proyecto (alfabético natural en español o por fecha); carpetas siempre antes.
function sortItems(items, ruta) {
  const [by, dir] = sortOf(ruta).split('-'), k = dir === 'desc' ? -1 : 1;
  const cmp = by === 'fecha' ? (a, b) => (a.fecha || 0) - (b.fecha || 0) : (a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base', numeric: true });
  return [...items].sort((a, b) => (b.dir - a.dir) || k * cmp(a, b));
}
// Fila del menú: «✓ Alfabético  ↑ ↓»; clic en el nombre = su sentido habitual, en una flecha = ese sentido
function sortRow(label, by, cur, set, def, arrows) {
  const row = document.createElement('div'); row.className = 'msort';
  const main = button((cur.startsWith(by) ? '✓ ' : '\u2003 ') + label, () => { closeMenu(); set(`${by}-${def}`); });
  main.title = arrows.find(a => a[0] === def)[2];
  row.append(main, ...arrows.map(([d, ch, t]) => Object.assign(button(ch, () => { closeMenu(); set(`${by}-${d}`); }),
    { title: t, className: 'marrow' + (cur === `${by}-${d}` ? ' on' : '') })));
  return { el: row, btn: main };
}
function kidsOf(el) { // en un proyecto, entre el nodo y sus hijos están los avisos
  let k = el.nextElementSibling;
  return k?.classList.contains('badges') ? k.nextElementSibling : k;
}
function collapse(el) { kidsOf(el).innerHTML = ''; el.classList.remove('open'); }
const dirSig = items => items.map(i => i.nombre + (i.dir ? '/' + (i.n || '') : '') + ':' + (i.git || '')).join('|'); // qué hay, en qué orden y cuánto en cada carpeta
// Despliega una carpeta del árbol con su orden (por proyecto). `sig` guarda qué había, para que el repaso
// periódico (treePoll) solo vuelva a dibujarla si algo cambió.
// Lo último que se leyó de cada carpeta: al abrirla se dibuja al instante con eso y, cuando llega la lista del servidor
// (que en un repositorio grande puede tardar por git status), solo se redibuja si algo cambió.
const dirCache = new Map();
async function expand(el) {
  const kids = kidsOf(el), path = el.dataset.path, old = dirCache.get(path);
  el.classList.add('open');
  // se arma aparte y se cambia de una vez: al refrescar, las subcarpetas abiertas no parpadean
  const draw = async raw => {
    const items = sortItems(raw, path), box = document.createElement('div'), pending = [];
    for (let i of items) {
      if (i.dir && side.compactas) i = await compactChain(i);
      const n = nodeEl(i.nombre, i.ruta, i.dir, undefined, i.git, i); box.append(n);
      if (i.chain?.length > 1) n.dataset.chain = i.chain.join('|');
      if (i.dir) { box.append(Object.assign(document.createElement('div'), { className: 'kids' })); if (tree.get(i.ruta)) pending.push(expand(n)); }
    }
    await Promise.all(pending);
    if (!el.classList.contains('open')) return; // se cerró mientras llegaba
    el.dataset.sig = dirSig(items); kids.replaceChildren(...box.childNodes); markActive();
  };
  const fresh = async () => {
    try {
      const raw = await api('/api/dir?ruta=' + encodeURIComponent(path));
      dirCache.set(path, raw);
      if (!old || dirSig(raw) !== dirSig(old)) await draw(raw);
    } catch (e) { if (!old) kids.innerHTML = `<p class="ok">${esc(e.message)}</p>`; }
  };
  if (!old) return fresh();
  await draw(old); fresh(); // ya se ve; la puesta al día sigue sola (quien espera a expand no espera al servidor)
}
// El árbol se pone al día solo: cada 4 s mira las carpetas desplegadas y redibuja la que cambió
// (archivos nuevos, borrados, renombrados o con otro estado de git). Pausa con DeskLens oculto, un menú abierto o escribiendo en la barra.
// ponytail: sondeo (sin vigilar el disco); con cientos de carpetas abiertas, pasar a ReadDirectoryChangesW en el servidor
async function treePoll() {
  try {
    if (document.hidden || $('#menu') || document.activeElement?.closest?.('aside input')) return;
    for (const el of [...document.querySelectorAll('aside .node.open')]) {
      if (!el.isConnected || el.dataset.sig === undefined) continue; // ya redibujada con su carpeta madre
      let raw; try { raw = await api('/api/dir?ruta=' + encodeURIComponent(el.dataset.path)); } catch { continue; }
      if (dirSig(sortItems(raw, el.dataset.path)) !== el.dataset.sig && el.isConnected) { dirCache.set(el.dataset.path, raw); await expand(el); }
    }
  } finally { setTimeout(treePoll, 4000); }
}
setTimeout(treePoll, 4000);
// Negrita: tiene pestaña abierta · cursiva: pestaña de vista previa · fondo: la que estás viendo
function markActive() {
  document.querySelectorAll('aside .node').forEach(n => {
    const p = n.dataset.path;
    n.classList.toggle('on', p === cur);
    n.classList.toggle('tab-open', tabs.includes(p));
    n.classList.toggle('tab-pre', p === previewTab);
    n.classList.toggle('seldir', p === selDir);
  });
  syncFold(); scopeFollow(); treeMarks();
}
// «En: Archivo abierto»: al pasar a un archivo de otro proyecto, la búsqueda se repite allí.
function scopeFollow() {
  drawScope();
  if (sscope.modo === 'actual' && sres && sres.scope !== JSON.stringify(scopeRoots())) sideSearch();
}
// Botones «Plegar todo / Desplegar todo» del explorador y de Buscar: si queda algo abierto pliegan; si no, despliegan.
function setFoldBtn(b, open) {
  if (!b || b.dataset.open === String(open)) return;
  const t = open ? 'Plegar todo' : 'Desplegar todo';
  b.dataset.open = open; b.title = t; b.setAttribute('aria-label', t); b.innerHTML = svg(open ? 'collapse' : 'expand');
}
const treeOpen = () => [...tree.values()].some(Boolean);
const searchFolds = () => [...document.querySelectorAll('#results .sfile')].filter(f => f.querySelector('.shits'));
const searchOpen = () => searchFolds().some(f => !f.classList.contains('fold'));
function syncFold() {
  setFoldBtn($('#treeFold'), treeOpen()); setFoldBtn($('#searchFold'), searchOpen());
  LS('desklens.arbol', JSON.stringify([...tree].filter(([, v]) => v).map(([r]) => r))); // carpetas abiertas, para la próxima vez
}
// Desplegar todo en el explorador: cada proyecto y sus carpetas de primer nivel (no más hondo: proyectos grandes).
async function treeExpandAll() {
  for (const p of side.proyectos) {
    tree.set(p.ruta, true);
    try { for (const i of await api('/api/dir?ruta=' + encodeURIComponent(p.ruta))) if (i.dir) tree.set(i.ruta, true); } catch {}
  }
  await loadSide();
}

