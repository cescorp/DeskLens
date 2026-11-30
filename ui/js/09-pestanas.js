// ---------- pestañas ----------
let tabs = [], cur = null, showSrc = false, preview = false;
const edits = new Map(); // ruta → { f, text, orig, shown }: pestañas en modo edición (sobreviven al cambiar de pestaña)
const isDirty = e => e.text !== e.orig;
// Pestaña de vista previa (como VS Code): un clic abre el archivo en una pestaña en cursiva que el siguiente
// clic reemplaza. Se fija (deja de reemplazarse) con doble clic o en cuanto se modifica.
let previewTab = null;
// Pestañas de ESTA ventana en sessionStorage (cada ventana tiene las suyas y sobreviven a recargarla); la última que
// cambia también las deja en localStorage para la próxima vez que se abra DeskLens. ?nueva: otra ventana pedida con
// «Abrir otra ventana» (⚙ Ajustes) empieza vacía, solo con los archivos que la abrieron.
const NEW_WIN = new URLSearchParams(location.search).has('nueva');
const tabStore = k => { try { return sessionStorage.getItem(k) ?? (NEW_WIN ? null : localStorage.getItem(k)); } catch { return null; } };
// Grupos de pestañas (como Chrome), por lado: grp = id → { nombre, color, plegado }; tg = ruta → id del grupo hecho a mano
// ('' = sacada a propósito de su grupo automático). Sin entrada en tg, la pestaña va al grupo de su proyecto (id 'p:' + ruta).
let grp = {}, tg = {};
try { ({ tabs, cur, previewTab = null, grp = {}, tg = {} } = JSON.parse(tabStore('desklens.tabs')) || { tabs: [], cur: null }); } catch {}

// ---------- vista dividida ----------
// panes[i]: estado de cada lado. tabs/cur/previewTab (y editorCM, curFile, pdfCtl, findP) son siempre los del
// lado activo: activatePane() los guarda en su pane y carga los del otro sin volver a dibujar ninguno.
const panes = [{ el: paneEl }];
let active = 0, savedSplit = null; // savedSplit: se lee antes de que el arranque vuelva a guardar las pestañas
try { savedSplit = JSON.parse(tabStore('desklens.split') || 'null'); } catch {}
const syncPane = () => {
  Object.assign(panes[active], { tabs, cur, previewTab, grp, tg });
  try { Object.assign(panes[active], { editorCM, curFile, pdfCtl, findP }); } catch {} // aún sin declarar mientras carga el script
};
const otherShows = path => panes.some((p, i) => i !== active && p.cur === path);
const openElsewhere = path => panes.some((p, i) => i !== active && p.tabs?.includes(path)); // la misma pestaña en el otro lado
// Lo de un archivo cambió (entra o sale de edición): el otro lado, si lo enseña, se vuelve a dibujar ya (editor
// enlazado, vista previa en vivo o lectura) y se vuelve al lado donde se estaba
async function staleOthers(path) {
  const back = active;
  for (const i of panes.keys()) if (i !== back && panes[i].cur === path) { activatePane(i); await render(); activatePane(back); editorCM?.focus(); }
}
// Dirección de la vista dividida: «h» lado a lado, «v» uno encima del otro (se recuerda, igual que el tamaño de cada una)
const splitDir = d => { document.body.classList.toggle('splitv', d === 'v'); LS('desklens.splitDir', d); };
try { document.body.classList.toggle('splitv', localStorage.getItem('desklens.splitDir') === 'v'); } catch {} // LS aún no existe aquí
// ◫ Duplicar a la derecha · ⊟ Duplicar abajo: la misma pestaña también en el otro lado (si no está dividida, se divide)
function dupTab(path, d) {
  splitDir(d);
  if (!panes[1]) return setSplit(true, path);
  activatePane(1 - active); openTab(path, true);
}
const dupItems = path => [['◫  Duplicar a la derecha', () => dupTab(path, 'h'), { title: 'La misma pestaña también en un lado a la derecha (lo escrito sale en los dos)' }],
  ['⊟  Duplicar abajo', () => dupTab(path, 'v'), { title: 'La misma pestaña también en un lado debajo (lo escrito sale en los dos)' }]];
const persist = () => {
  syncPane();
  const st = p => ({ tabs: p.tabs, cur: p.cur, previewTab: p.previewTab, grp: p.grp, tg: p.tg });
  const t = JSON.stringify(st(panes[0])), sp = panes[1] ? JSON.stringify({ ...st(panes[1]), active }) : '';
  // esta ventana · la próxima vez que se abra DeskLens (una ventana nueva aún vacía no borra lo guardado por otra)
  for (const store of [() => sessionStorage, ...(NEW_WIN && !tabs.length ? [] : [() => localStorage])])
    try { store().setItem('desklens.tabs', t); store().setItem('desklens.split', sp); } catch {}
};
// Cambia el lado activo de la vista dividida: guarda tabs/cur/previewTab y el estado de su vista en su
// pane y carga los del otro, sin volver a dibujar (cada lado conserva su DOM). Si el lado mostraba un
// Word, imagen o PDF en edición cuyo estado ya es de otro archivo, ese lado se vuelve a dibujar.
function activatePane(i) {
  if (i === active || !panes[i]) return;
  syncPane();
  panes[active].el.classList.remove('on');
  active = i; paneEl = panes[i].el; paneEl.classList.add('on');
  ({ tabs, cur, previewTab, grp = {}, tg = {} } = panes[i]);
  editorCM = panes[i].editorCM || null; curFile = panes[i].curFile || null; pdfCtl = panes[i].pdfCtl || null;
  sel = null;
  const F = document.getElementById('find'); // el cuadro de buscar sigue al lado activo
  if (F && F.parentElement !== paneEl) { F.hidden = true; paneEl.append(F); }
  findP = panes[i].findP || null;
  // un Word/imagen/PDF que se editaba aquí y cuyo estado global pasó a otro archivo: se vuelve a dibujar
  const stale = (paneEl.querySelector('.wediting') && wedit?.path !== cur) || (paneEl.querySelector('.iedit') && iedit?.path !== cur)
    || (paneEl.querySelector('.ppage') && pedit?.path !== cur);
  persist(); markActive(); iaOnFile(); histBar();
  if (stale || panes[i].stale) { panes[i].stale = false; render(); }
}
// El DOM de un lado nuevo: sus #tabs, #bar y #view (los ids se repiten; $() busca primero en el activo).
function newPaneEl() {
  const el = document.createElement('div');
  el.className = 'pane';
  el.innerHTML = '<div id="tabs"></div><div id="bar"></div><div id="view"></div>';
  paneWire(el);
  return el;
}
// Un clic en cualquier parte de un lado lo activa antes de que el clic llegue a su destino.
// Soltar una pestaña del otro lado sobre la barra de pestañas la mueve aquí.
function paneWire(el) {
  el.addEventListener('pointerdown', () => activatePane(panes.findIndex(p => p.el === el)), true);
  const T = el.querySelector('#tabs');
  const from = e => e.dataTransfer.types.includes('text/desklens-pane') && +e.dataTransfer.getData('text/desklens-pane');
  T.addEventListener('dragover', e => {
    if (!e.dataTransfer.types.includes('text/desklens-pane')) return;
    e.preventDefault(); T.classList.add('dropin');
  });
  T.addEventListener('dragleave', () => T.classList.remove('dropin'));
  T.addEventListener('drop', e => {
    T.classList.remove('dropin');
    const src = from(e), path = e.dataTransfer.getData('text/desklens-path'), dst = panes.findIndex(p => p.el === el);
    if (src === false || src === dst || !path) return;
    e.preventDefault();
    moveTab(path, src, dst);
  });
}
paneWire(paneEl);
// la caja (y su iframe) de una pestaña web que se cierra o cambia de lado
function dropWebBox(path, el) { [...el.children].find(b => b.classList.contains('webbox') && b.dataset.path === path)?.remove(); }
// Pasa una pestaña de un lado al otro. Si era la que se veía, el origen muestra otra y termina de
// dibujarse antes de cambiar de lado; si no, el origen no se toca (una web abierta allí no se recarga).
async function moveTab(path, src, dst) {
  activatePane(src);
  if (!await askUnsaved(path)) return; // Word/imagen/PDF en edición: guardar o descartar antes de cambiar de lado
  endEdit([wedit, iedit, pedit].find(st => st?.path === path));
  dropWebBox(path, paneEl); // un iframe no se puede mover sin recargarse: en el otro lado se crea de nuevo
  const i = tabs.indexOf(path);
  tabs.splice(i, 1);
  if (previewTab === path) previewTab = null;
  if (cur === path) { // se iba la que se veía: el origen muestra otra, y termina de dibujarse antes de cambiar de lado
    cur = tabs[Math.min(i, tabs.length - 1)] ?? null;
    await render();
  } else { persist(); renderTabs(); } // lo que se veía en el origen no se toca (una web no se recarga)
  activatePane(dst);
  openTab(path, true);
}
// Divide o junta. Al dividir, lo que se ve se queda y el lado nuevo se lleva la pestaña vista justo antes
// (o empieza vacío). Al juntar, las pestañas del segundo lado pasan al primero.
function setSplit(on, dup = null) {
  if (on === !!panes[1]) return;
  if (on) {
    const grip = Object.assign(document.createElement('div'), { id: 'splitGrip', title: 'Arrastra para cambiar el tamaño · doble clic: mitad y mitad' });
    const el = newPaneEl();
    $('#panes').append(grip, el);
    gripWire(grip);
    document.body.classList.add('split');
    // lo que se ve se queda donde está (sin recargar: una web conserva por dónde ibas); el lado nuevo se lleva
    // la pestaña vista justo antes, o cualquier otra; con una sola pestaña empieza vacío
    const move = [...hist].reverse().find(p => p !== cur && tabs.includes(p)) || tabs.find(p => p !== cur) || null;
    panes.push({ el, tabs: [], cur: null, previewTab: null, grp: {}, tg: {} });
    if (dup) { renderTabsOf(0); activatePane(1); openTab(dup, true); return; } // duplicar: el lado nuevo enseña lo mismo
    if (move) { moveTab(move, active, 1); return; }
    renderTabsOf(0); activatePane(1); render();
  } else {
    activatePane(0);
    for (const p of panes[1].tabs) if (!tabs.includes(p)) tabs.push(p);
    Object.assign(grp, panes[1].grp); Object.assign(tg, panes[1].tg); // sus grupos vienen con ellas
    panes[1].el.remove(); document.getElementById('splitGrip')?.remove();
    panes.pop();
    document.body.classList.remove('split');
    persist(); render();
  }
}
// Redibuja la barra de pestañas de un lado que no es el activo (sus botones dependen de cuántos lados hay).
function renderTabsOf(i) {
  if (i === active) return renderTabs();
  syncPane();
  const keep = { tabs, cur, previewTab, grp, tg, paneEl, active };
  ({ tabs, cur, previewTab, grp = {}, tg = {} } = panes[i]); paneEl = panes[i].el; active = i;
  renderTabs();
  ({ tabs, cur, previewTab, grp, tg, paneEl, active } = keep);
}
// El borde entre los dos lados: arrastrar cambia el reparto (15 %–85 %) y se recuerda (el ancho lado a lado y el alto
// arriba/abajo, cada uno el suyo); doble clic, mitad y mitad.
function gripWire(grip) {
  const P = $('#panes'), v = () => document.body.classList.contains('splitv'), key = () => v() ? 'splitT' : 'splitL';
  grip.onpointerdown = e => {
    grip.setPointerCapture(e.pointerId); grip.classList.add('drag');
    grip.onpointermove = m => {
      const r = P.getBoundingClientRect(), f = Math.min(.85, Math.max(.15, v() ? (m.clientY - r.top) / r.height : (m.clientX - r.left) / r.width));
      P.style.setProperty('--' + key(), (f / (1 - f)).toFixed(3) + 'fr');
    };
    grip.onpointerup = () => {
      grip.onpointermove = null; grip.classList.remove('drag');
      LS('desklens.' + key(), P.style.getPropertyValue('--' + key()));
    };
  };
  grip.ondblclick = () => { P.style.removeProperty('--' + key()); LS('desklens.' + key(), ''); };
  for (const k of ['splitL', 'splitT']) { const w = LS('desklens.' + k); if (w) P.style.setProperty('--' + k, w); }
}
addEventListener('keydown', e => { // Ctrl+\: dividir o juntar
  if (e.ctrlKey && !e.altKey && e.key === '\\') { e.preventDefault(); setSplit(!panes[1]); }
});

// Historial ← → de archivos visitados
const hist = [];
let hi = -1;

// Abre (o enseña) una pestaña en el lado activo. Sin fijar, reemplaza a la de vista previa (como VS Code);
// fijada, se queda. fromHist: viene de ← →, no se añade al historial de navegación.
// Pestaña abierta desde la pantalla completa de Git: al cerrarla se vuelve a ella (si se sigue en la vista Git)
let gitReturn = null;
function openTab(path, pin = false, fromHist = false) {
  // el organizador decide antes: dentro de un proyecto, un archivo que no es suyo sale del proyecto y se abre en DeskLens normal
  if (window.tabGuard && window.tabGuard(path, pin) === false) return;
  if (gitFullOn()) { gitFullClose(true); gitReturn = path; } // la pantalla completa tapa las pestañas: se sale para ver el archivo
  const usePreview = AJ.pestanas_vista_previa !== false, nuevo = !tabs.includes(path);
  if (!tabs.includes(path)) {
    const i = usePreview ? tabs.indexOf(previewTab) : -1;
    if (i >= 0) { if (!openElsewhere(previewTab)) edits.delete(previewTab); dropWebBox(previewTab, paneEl); tabs[i] = path; } else tabs.push(path); // la vista previa se sustituye
    previewTab = pin || !usePreview ? null : path;
  } else if (pin && previewTab === path) previewTab = null;
  if (!fromHist && hist[hi] !== path) { hist.splice(hi + 1); hist.push(path); hi = hist.length - 1; }
  const g = groupOf(path); if (g && grp[g]?.plegado) grp[g].plegado = false; // en un grupo plegado: se despliega (como Chrome)
  cur = path; showSrc = preview = false; persist(); render();
  if (nuevo && !fromHist && esDeFuera(path)) setTimeout(() => exploreHasta(path), 250); // de fuera: el Explorador en su carpeta, con él marcado
}
function pinTab(path) {
  if (previewTab === path) { previewTab = null; persist(); renderTabs(); }
}
// Un archivo de fuera: ni de un proyecto de la barra, ni de 📌 Sueltos, ni de una ficha del organizador (aprobado 2026-11-22)
const esDeFuera = p => !isVirtual(p) && !side.proyectos.some(x => under(p, x.ruta)) && !side.sueltos.some(x => x.ruta === p)
  && !window.orgDentro?.(p) && !window.orgEnProyecto?.();
// 📌 Doble clic en el título de la pestaña: la fija y, si el archivo es de fuera, lo ancla en «Sueltos» (ya no se anclan solos)
async function anclarSiFuera(p) {
  if (!esDeFuera(p)) return;
  try {
    const r = await api('/api/anclar_suelto', { ruta: p });
    if (r.anclado) { await loadSide(); markActive(); revealInTree?.(p); flash(`📌 «${tabName(p)}» añadido a Sueltos`); }
  } catch (e) { flash('⚠ ' + e.message); }
}
// Juegos de pestañas: el organizador guarda las de DeskLens normal al entrar en un proyecto y pone las de ese proyecto
// (y al salir, al revés). Lo escrito sin guardar no se pierde: vive en `edits`, aparte de las pestañas.
function tabSetGet() {
  syncPane();
  const st = x => ({ tabs: [...(x.tabs || [])], cur: x.cur ?? null, previewTab: x.previewTab ?? null, grp: { ...(x.grp || {}) }, tg: { ...(x.tg || {}) } });
  return { panes: panes.map(st), active };
}
async function tabSetPut(set) {
  const vacio = { tabs: [], cur: null, previewTab: null, grp: {}, tg: {} };
  set = set?.panes?.length ? set : { panes: [vacio], active: 0 };
  syncPane();
  for (const [i, x] of panes.entries()) for (const t of x.tabs || []) if (!set.panes[i]?.tabs?.includes(t)) dropWebBox(t, x.el);
  if (set.panes.length > 1 && !panes[1]) { // hacía falta la vista dividida
    const grip = Object.assign(document.createElement('div'), { id: 'splitGrip', title: 'Arrastra para cambiar el tamaño · doble clic: mitad y mitad' });
    const el = newPaneEl(); $('#panes').append(grip, el); gripWire(grip); document.body.classList.add('split');
    panes.push({ el, ...vacio });
  } else if (set.panes.length < 2 && panes[1]) { // sobraba: se quita sin juntar sus pestañas (son de otro juego)
    panes[1].el.remove(); document.getElementById('splitGrip')?.remove(); panes.pop(); document.body.classList.remove('split');
  }
  for (const [i, x] of set.panes.entries()) Object.assign(panes[i], JSON.parse(JSON.stringify({ ...vacio, ...x })), { editorCM: null, curFile: null, pdfCtl: null, findP: null });
  const quiere = Math.min(set.active || 0, panes.length - 1);
  for (const i of [...panes.keys()].reverse().sort((a, b) => (a === quiere) - (b === quiere))) { // cada lado se dibuja; el activo, el último
    panes.forEach((x, k) => x.el.classList.toggle('on', k === i));
    active = i; paneEl = panes[i].el; ({ tabs, cur, previewTab, grp = {}, tg = {} } = panes[i]);
    editorCM = null; curFile = null; pdfCtl = null; findP = null; sel = null;
    await render();
  }
  persist(); markActive();
}
// Explorador de DeskLens en la carpeta de un archivo, con él marcado (para un archivo de fuera recién abierto)
async function exploreHasta(ruta) {
  exFiles.clear(); $('#exp').hidden = false;
  await explore(ruta.replace(/[\\/][^\\/]*$/, '') || ruta);
  if (!ex) return;
  $('#expFind').value = '';
  const k = exShown().findIndex(i => i.ruta.toLowerCase() === ruta.toLowerCase());
  if (k >= 0) exCur = k;
  drawExList(); $('#expList').focus();
  $('#expList .cur')?.classList.add('foco');
}
function nav(step) {
  const j = hi + step;
  if (j < 0 || j >= hist.length) return;
  hi = j; openTab(hist[hi], false, true);
}
// «X» tiene cambios sin guardar → Guardar | No guardar | Cancelar. true = se puede seguir (guardado o descartado)
async function askUnsaved(path) {
  const e = edits.get(path), st = [wedit, iedit, pedit].find(s => s?.path === path && s.dirty);
  if (!(e && isDirty(e)) && !st) return true;
  const c = await ask('Cambios sin guardar', `«${tabName(path)}» tiene cambios sin guardar.`, ['Guardar', 'No guardar', 'Cancelar']);
  if (c === 'No guardar') return true;
  if (c !== 'Guardar') return false;
  if (st) { await (st === wedit ? wordSave() : st === iedit ? imageSave() : pdfSave()); return !st.dirty; }
  await save(path); // si falla o hay conflicto, ya avisa y la pestaña sigue abierta
  const after = edits.get(path);
  return tabs.includes(path) && !(after && isDirty(after)); // un «nuevo N» guardado ya es otra pestaña: no se cierra
}
const endEdit = st => { if (st === wedit) wedit = null; if (st === iedit) iedit = null; if (st === pedit) pedit = null; };
// Cierra una pestaña (pregunta si hay cambios), libera su web o su edición y muestra la pestaña de al lado.
async function closeTab(path) {
  const still = openElsewhere(path); // sigue abierta en el otro lado: sus cambios y su edición se quedan allí
  if (!still && !await askUnsaved(path)) return;
  dropWebBox(path, paneEl);
  const e = edits.get(path);
  if (!still) {
    if (pedit?.path === path) pedit = null;
    if (wedit?.path === path) wedit = null;
    if (iedit?.path === path) iedit = null;
    if (e) dropBackup(path);
    edits.delete(path);
  }
  if (previewTab === path) previewTab = null;
  const i = tabs.indexOf(path); tabs.splice(i, 1);
  if (cur === path) cur = tabs[Math.min(i, tabs.length - 1)] ?? null;
  persist(); render();
  if (path === gitReturn) { // vino de la pantalla completa de Git: se vuelve, salvo que mientras tanto se fuera a otra vista
    gitReturn = null;
    if (document.body.classList.contains('vgit') && LS('desklens.git.full') === '1' && !gitFullOn()) gitFullOpen();
  }
}

// ---------- grupos de pestañas (como Chrome) ----------
// Cada pestaña de un proyecto va sola al grupo de su proyecto (⚙ «Agrupar las pestañas por proyecto»); además se pueden
// hacer grupos a mano, que mandan sobre el automático. Las del mismo grupo van siempre juntas (groupOrder).
const GCOL = [['Azul marino', '#1f4e79'], ['Verde', '#2e7d32'], ['Ámbar', '#b7791f'], ['Rojo', '#c0392b'],
  ['Gris', '#6b7280'], ['Turquesa', '#0f8b8d'], ['Café', '#8d6e63'], ['Rosa', '#c2185b']];
function groupOf(p) {
  if (p in tg) { const g = tg[p]; return g && (g.startsWith('p:') || grp[g]) ? g : null; } // a mano, o sacada a propósito ('')
  if (AJ.pestanas_por_proyecto === false || isVirtual(p)) return null;
  const pr = side.proyectos.find(x => under(p, x.ruta));
  // el grupo de un proyecto aparece solo con GRUPO_MIN o más pestañas suyas abiertas en este lado (una o dos, sueltas)
  return pr && tabs.filter(q => !(q in tg) && !isVirtual(q) && under(q, pr.ruta)).length >= GRUPO_MIN ? 'p:' + pr.ruta : null;
}
const GRUPO_MIN = 3;
// nombre, color y si está plegado; los de proyecto salen del proyecto (color fijo según su ruta) hasta que se cambian
function gInfo(id) {
  const g = grp[id] || {};
  let nombre = g.nombre || 'Grupo', color = g.color || GCOL[0][1];
  if (id.startsWith('p:')) {
    const r = id.slice(2); let h = 0; for (const ch of r.toLowerCase()) h = (h * 31 + ch.codePointAt(0)) % 9973;
    nombre = g.nombre || projLabel(r); color = g.color || GCOL[h % GCOL.length][1];
  }
  return { nombre, color, plegado: !!g.plegado };
}
const gSet = (id, o) => { grp[id] = { ...grp[id], ...o }; persist(); renderTabs(); };
const gFolded = p => { const g = groupOf(p); return !!g && gInfo(g).plegado; };
// Junta las de cada grupo donde está la primera de ellas (en su orden). true si cambió algo.
function groupOrder() {
  const seen = new Set(), out = [];
  for (const p of tabs) {
    const g = groupOf(p);
    if (!g) { out.push(p); continue; }
    if (!seen.has(g)) { seen.add(g); out.push(...tabs.filter(q => groupOf(q) === g)); }
  }
  if (out.every((p, i) => p === tabs[i])) return false;
  tabs.splice(0, tabs.length, ...out); return true;
}
// Plegar con la pestaña que se ve dentro: se pasa a otra de fuera (como Chrome); si no hay, se pliega igual
function gFold(id, fold) {
  const other = fold && groupOf(cur) === id && tabs.find(p => groupOf(p) !== id && !gFolded(p));
  grp[id] = { ...grp[id], plegado: fold };
  other ? openTab(other) : (persist(), renderTabs());
}
// Nombre que se propone al agrupar: la carpeta que todas comparten dentro de su proyecto · el proyecto · el tipo de
// archivo · «Grupo N» (el primero libre)
function gSugerido(ps) {
  const dirs = ps.map(p => p.split(/[\\/]/).slice(0, -1)), comun = [];
  for (let i = 0; dirs.every(d => i < d.length && d[i].toLowerCase() === dirs[0][i].toLowerCase()); i++) comun.push(dirs[0][i]);
  const proys = ps.map(p => side.proyectos.find(x => under(p, x.ruta))), pr = proys[0];
  if (pr && proys.every(x => x === pr)) {
    const hondo = comun.length > pr.ruta.split(/[\\/]/).filter(Boolean).length; // la común está por debajo de la raíz del proyecto
    return hondo ? comun[comun.length - 1] : pr.nombre;
  }
  const ext = ps.map(p => (p.match(/\.([^.\\/]+)$/) || [])[1]?.toLowerCase());
  if (ext[0] && ext.every(x => x === ext[0])) return { md: 'Markdown', pdf: 'PDF', docx: 'Word', xlsx: 'Excel', js: 'JavaScript', py: 'Python', php: 'PHP', css: 'CSS', html: 'HTML' }[ext[0]] || ext[0].toUpperCase();
  const usados = new Set(Object.keys(grp).map(id => gInfo(id).nombre));
  let i = 1; while (usados.has('Grupo ' + i)) i++;
  return 'Grupo ' + i;
}
async function gNew(...ps) { // una pestaña (clic derecho) o varias (marcadas o selección del árbol)
  const fila = p => { const g = groupOf(p), r = (isUntitled(p) || isWeb(p) ? [] : crumbParts(p).slice(0, -1)).join(' › ');
    return `<tr><td>${esc(tabName(p))}</td><td>${esc(r) || '—'}</td><td>${g ? esc(gInfo(g).nombre) : '—'}</td></tr>`; };
  const tabla = `<p class="askxt">Van a este grupo (${ps.length}):</p><div class="askxs"><table class="askxtab"><thead><tr><th>Pestaña</th><th>Carpeta</th><th>Grupo hoy</th></tr></thead><tbody>${ps.map(fila).join('')}</tbody></table></div>`;
  const n = await ask('Agrupar pestañas', 'Nombre del grupo', ['Agrupar', 'Cancelar'], { input: gSugerido(ps), html: tabla });
  if (n == null) return;
  const used = new Set(Object.keys(grp).map(id => gInfo(id).color)), id = 'm' + Date.now().toString(36);
  grp[id] = { nombre: n.trim() || 'Grupo', color: (GCOL.find(([, c]) => !used.has(c)) || GCOL[0])[1] };
  ps.forEach(p => tg[p] = id); persist(); renderTabs();
}
// Opciones de grupo en el clic derecho de una pestaña
function gTabItems(p) {
  const mine = groupOf(p), others = [...new Set(tabs.map(groupOf))].filter(g => g && g !== mine);
  const join = g => () => { tg[p] = g; persist(); renderTabs(); };
  return [['▣  Añadir a un grupo nuevo…', () => gNew(p), { title: 'Un grupo con nombre y color, como en Chrome' }],
    ...others.map(g => [`▣  Añadir a «${gInfo(g).nombre}»`, join(g)]),
    ...(mine ? [['⊟  Quitar del grupo', () => { tg[p] = ''; persist(); renderTabs(); }, { title: `Sale de «${gInfo(mine).nombre}» y se queda abierta` }]] : []), '-'];
}
// Clic derecho en la etiqueta del grupo
function gMenu(at, id) {
  const g = gInfo(id), mem = () => tabs.filter(p => groupOf(p) === id);
  openMenu(at, [{ head: g.nombre },
    ['✎  Cambiar nombre…', async () => {
      const n = await ask('Nombre del grupo', 'Cómo se ve este grupo en la barra de pestañas.', ['Guardar', 'Cancelar'], { input: g.nombre });
      if (n?.trim()) gSet(id, { nombre: n.trim() });
    }],
    '-', { head: 'Color' },
    ...GCOL.map(([n, c]) => [n, () => gSet(id, { color: c }), { html: `<span class="gdot" style="background:${c}"></span>${c === g.color ? '<b>' + n + ' ✓</b>' : n}` }]),
    '-',
    ...(panes[1] ? [['⇆  Mover el grupo al otro lado', () => gMove(id), { title: 'Sus pestañas pasan al otro lado de la vista dividida, en el mismo grupo' }]] : []),
    ['⊟  Desagrupar', () => { for (const p of mem()) tg[p] = ''; persist(); renderTabs(); }, { title: 'Las pestañas se quedan abiertas, sin grupo' }],
    ['✕  Cerrar el grupo', async () => {
      const list = mem(), ok = `Cerrar ${list.length} pestaña${list.length === 1 ? '' : 's'}`;
      if (await ask('Cerrar grupo', `¿Seguro de cerrar el grupo «${g.nombre}»?\n\n${list.map(p => '• ' + tabName(p)).join('\n')}`,
        [ok, 'Cancelar'], { danger: true }) !== ok) return; // Esc o Cancelar: no se cierra nada
      for (const p of list) { await closeTab(p); if (tabs.includes(p)) return; }
    },
      { title: 'Cierra sus pestañas (si alguna tiene cambios sin guardar, pregunta)' }]]);
}
async function gMove(id) {
  const src = active, dst = 1 - active, info = grp[id];
  for (const p of tabs.filter(q => groupOf(q) === id)) {
    const t = tg[p];
    await moveTab(p, src, dst); // deja activo el otro lado
    if (active === dst && t !== undefined) tg[p] = t;
  }
  if (active === dst && info) gSet(id, { ...info });
}

// La etiqueta de color de un grupo: clic pliega/despliega · clic derecho: nombre, color, mover, desagrupar, cerrar ·
// arrastrarla mueve el grupo entero · soltar una pestaña encima la mete en el grupo
function groupChip(id, gi, T) {
  const n = tabs.filter(p => groupOf(p) === id).length, c = document.createElement('div');
  c.className = 'tgchip' + (gi.plegado ? ' fold' : ''); c.style.setProperty('--g', gi.color);
  c.innerHTML = `<span></span>${gi.plegado ? `<small>${n}</small>` : ''}`; c.firstChild.textContent = gi.nombre;
  c.title = `${gi.nombre} · ${n} pestaña${n === 1 ? '' : 's'}\nClic: ${gi.plegado ? 'mostrar' : 'ocultar'} sus pestañas · clic derecho: nombre, color, cerrar…\nArrastrar: mover el grupo entero`;
  c.onclick = () => gFold(id, !gi.plegado);
  c.oncontextmenu = e => { e.preventDefault(); gMenu({ x: e.clientX, y: e.clientY }, id); };
  c.draggable = true;
  c.ondragstart = e => { dragGroup = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); };
  c.ondragend = () => { dragGroup = null; T.querySelectorAll('.dl,.dr').forEach(t => t.classList.remove('dl', 'dr')); };
  c.ondragover = e => { if ((dragTab && groupOf(dragTab) !== id) || (dragGroup && dragGroup !== id)) { e.preventDefault(); c.classList.add('dl'); } };
  c.ondragleave = () => c.classList.remove('dl');
  c.ondrop = e => {
    if (!dragTab && !dragGroup) return;
    e.preventDefault(); e.stopPropagation(); c.classList.remove('dl');
    const first = tabs.find(p => groupOf(p) === id), moving = dragGroup ? tabs.filter(q => groupOf(q) === dragGroup) : dragVarias || [dragTab];
    if (dragTab) moving.forEach(q => tg[q] = id); // pestaña (o las marcadas): entran en el grupo, al principio
    if (dragVarias) tMarca.clear();
    for (const q of moving) tabs.splice(tabs.indexOf(q), 1);
    tabs.splice(tabs.indexOf(first), 0, ...moving); // grupo: se pone delante de este
    dragTab = dragGroup = dragVarias = null; persist(); renderTabs();
  };
  return c;
}

let dragTab = null, dragGroup = null, dragVarias = null; // pestaña o grupo (su etiqueta) que se está arrastrando
// Pestañas marcadas (Ctrl+clic, Mayús+clic) del lado activo: se agrupan, cierran o arrastran juntas. Al cambiar de lado
// se vacía (cada lado tiene la suya); marcadas() solo da las que siguen abiertas, en el orden de la barra.
let tMarca = new Set(), tMarcaLado = -1, tMarcaAncla = null;
const marcadas = () => (tMarcaLado === active ? tabs.filter(p => tMarca.has(p)) : []);
function marcarTab(p, tramo) {
  if (tMarcaLado !== active) { tMarca = new Set(); tMarcaLado = active; }
  if (tramo) { // del ancla (o la activa) hasta esta, sin las de grupos plegados
    const vis = tabs.filter(q => q === cur || !gFolded(q)), a = vis.indexOf(tMarcaAncla && vis.includes(tMarcaAncla) ? tMarcaAncla : cur), b = vis.indexOf(p);
    tMarca = new Set(vis.slice(Math.min(a, b), Math.max(a, b) + 1));
  } else {
    if (!tMarca.size && cur && cur !== p) tMarca.add(cur); // la primera Ctrl+clic suma también la que estás viendo
    tMarca.has(p) ? tMarca.delete(p) : tMarca.add(p); tMarcaAncla = p;
  }
  renderTabs();
}
const desmarcarTabs = () => { if (!tMarca.size) return false; tMarca.clear(); tMarcaAncla = null; renderTabs(); return true; };
function marcaMenu(xy, ps) { // clic derecho sobre una marcada: lo de la selección
  const n = ps.length, others = [...new Set(tabs.map(groupOf))].filter(Boolean);
  const meter = g => { ps.forEach(q => tg[q] = g); desmarcarTabs(); persist(); renderTabs(); };
  openMenu(xy, [{ head: `${n} pestañas marcadas` },
    ['▣  Agrupar en un grupo nuevo…', async () => { await gNew(...ps); desmarcarTabs(); }, { title: 'Un grupo con nombre y color con todas las marcadas' }],
    ...others.map(g => [`▣  Añadir a «${gInfo(g).nombre}»`, () => meter(g)]),
    ...(ps.some(groupOf) ? [['⊟  Quitar de su grupo', () => meter(''), { title: 'Se quedan abiertas, sin grupo' }]] : []),
    '-',
    ['✕  Cerrar las ' + n + ' pestañas', async () => { desmarcarTabs(); for (const q of ps) await closeTab(q); }, { danger: true, title: 'Si alguna tiene cambios sin guardar, se pregunta' }]]);
}
addEventListener('keydown', e => { // Esc: fuera la selección de pestañas (si no hay un menú o una ventana que lo use antes)
  if (e.key === 'Escape' && tMarca.size && !modalOpen() && !document.getElementById('menu')) desmarcarTabs();
});
// Ctrl+W cierra la pestaña activa · Ctrl+Tab / Ctrl+Shift+Tab: la siguiente / anterior en el orden de la barra
// (sin las de grupos plegados)
addEventListener('keydown', e => {
  if (!e.ctrlKey || e.altKey || !cur || modalOpen()) return;
  if (e.key === 'Tab') {
    e.preventDefault(); e.stopPropagation();
    const vis = tabs.filter(p => p === cur || !gFolded(p)), i = vis.indexOf(cur);
    if (vis.length > 1) openTab(vis[(i + (e.shiftKey ? -1 : 1) + vis.length) % vis.length]);
  }
  else if (!e.shiftKey && e.key.toLowerCase() === 'w') { e.preventDefault(); e.stopPropagation(); closeTab(cur); }
}, true);
// Barra de pestañas del lado activo: nombre (con ● si hay cambios), cerrar, menú del archivo, arrastrar para
// reordenar, al chat o al otro lado, y los botones de barra lateral, dividir y panel de IA en los extremos.
// Nombre de pestaña de 24 caracteres como mucho, recortado por el centro y con la extensión siempre a la vista
// («guia-paso-0…aracion.md»); el nombre entero, en el título. Aprobado 2026-11-30 (opción A).
const TAB_MAX = 24;
function tabCorto(name) {
  const s = [...name]; if (s.length <= TAB_MAX) return name;
  const m = name.match(/^(.+?)(\.[^.\s]{1,8})$/), ext = m ? [...m[2]] : [], base = m ? [...m[1]] : s;
  const cabe = TAB_MAX - ext.length - 1, ini = Math.ceil(cabe * .6);
  return base.slice(0, ini).join('') + '…' + base.slice(base.length - (cabe - ini)).join('') + ext.join('');
}
// ▾ Todas las pestañas del lado: nombre entero y carpeta; la activa marcada; con buscador
function tabsLista(anchor) {
  const r = anchor.getBoundingClientRect();
  openMenu({ x: Math.max(8, r.right - 320), y: r.bottom }, [{ head: `Pestañas abiertas (${tabs.length})` },
    ...tabs.map(p => { const n = tabName(p), carp = isVirtual(p) ? '' : crumbParts(p).slice(0, -1).join(' › ');
      return [(p === cur ? '● ' : '　') + n, () => openTab(p), { title: p, html: `${p === cur ? '<b>● ' : '<span style="opacity:.0">●</span> '}${esc(n)}${p === cur ? '</b>' : ''}${carp ? ` <small style="color:var(--faint)">${esc(carp)}</small>` : ''}` }]; })], { search: true });
}
// La barra de pestañas (aprobado 2026-11-30, opción A): una fila que se desplaza (.tabsrol) con las pestañas y las
// etiquetas de grupo; fuera de ella, siempre a la vista, ▯ a la izquierda y ‹ › ▾ ＋ ⫼ ▯ a la derecha. La activa se
// desplaza sola hasta verse. ‹ › solo salen si no caben todas; ▾ lista todas con un buscador.
function renderTabs() {
  const T0 = $('#tabs'), antes = T0.querySelector('.tabsrol')?.scrollLeft || 0; T0.innerHTML = '';
  const T = Object.assign(document.createElement('div'), { className: 'tabsrol' }); T0.append(T); T.scrollLeft = antes;
  T.onwheel = e => { if (e.deltaY && !e.shiftKey) { e.preventDefault(); T.scrollLeft += e.deltaY; } }; // rueda: de lado
  window.orgTabActiva?.(cur); // el ⓘ del proyecto sigue a la pestaña que se ve
  if (groupOrder()) persist();
  let lastG = null;
  for (const p of tabs) {
    const g = groupOf(p), gi = g && gInfo(g);
    if (g && g !== lastG) T.append(groupChip(g, gi, T)); // la etiqueta, delante de la primera del grupo
    lastG = g;
    if (gi?.plegado) continue;
    const name = tabCorto(tabName(p)), el = document.createElement('div');
    el.className = 'tab' + (p === cur ? ' on' : '') + (p === previewTab ? ' pre' : '') + (g ? ' ing' : '') + (tMarcaLado === active && tMarca.has(p) ? ' marc' : ''); el.dataset.path = p;
    if (g) el.style.setProperty('--g', gi.color);
    el.title = tabName(p) + '\n' + p + (p === previewTab ? '\nVista previa: doble clic para fijarla' : '');
    el.innerHTML = `<span></span><b title="Cerrar">✕</b>`;
    const e = edits.get(p);
    setName(el.firstChild, name, true, kind(name).lock ? '🔒 ' : '', e && isDirty(e) ? ' ●' : '');
    el.onclick = e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return marcarTab(p, e.shiftKey); // marcar sin abrir
      const habia = tMarca.size; tMarca.clear(); tMarcaAncla = null;
      if (p !== cur) openTab(p); else if (habia) renderTabs();
    };
    el.ondblclick = () => { pinTab(p); anclarSiFuera(p); }; // fija; si es de fuera, además a 📌 Sueltos
    el.querySelector('b').onclick = e => { e.stopPropagation(); closeTab(p); };
    el.onauxclick = e => e.button === 1 && closeTab(p);
    el.oncontextmenu = e => { // las opciones del archivo, con las de la pestaña arriba
      e.preventDefault();
      const ms = marcadas(); if (ms.length > 1 && ms.includes(p)) return marcaMenu({ x: e.clientX, y: e.clientY }, ms);
      // agrupado como el del explorador: lo de la pestaña y lo del grupo en submenús ▸, cerrar al final
      const cierre = [['✕  Cerrar pestaña', () => closeTab(p), { title: 'También con clic central en la pestaña' }],
        ['✕  Cerrar las demás', async () => { for (const q of tabs.filter(q => q !== p)) await closeTab(q); }, { disabled: tabs.length < 2 }]];
      const pest = [...(isWeb(p) ? [] : [['✎  Cambiar nombre…', () => renameTab(p), { key: 'Ctrl+F2', title: isUntitled(p) ? 'Solo el nombre en DeskLens (aún no está guardado); la extensión decide los colores' : 'Renombra el archivo en el disco' }]]),
        ...dupItems(p)];
      const medio = [['🗂  Pestaña', null, { sub: pest }],
        ['▣  Grupo', null, { sub: gTabItems(p).filter(x => x !== '-').map(([t, fn, o]) => [t.replace(/^[▣⊟]\s*/, ''), fn, o]) }]];
      if (isVirtual(p)) return openMenu({ x: e.clientX, y: e.clientY }, [{ head: name }, ...medio, '-', ...cierre]);
      nodeMenu({ x: e.clientX, y: e.clientY }, p, false, null, [], null, { modulo: 'pestana', medio, cierre });
    };
    // arrastrar: sobre otra pestaña = reordenar (la raya marca dónde cae) · al chat = adjuntar
    el.draggable = true;
    el.ondragstart = e => {
      dragTab = p; const ms = marcadas(); dragVarias = ms.length > 1 && ms.includes(p) ? ms : null; // marcada: van todas las marcadas
      e.dataTransfer.effectAllowed = 'copyMove'; e.dataTransfer.setData(isVirtual(p) ? 'text/plain' : 'text/desklens-path', isVirtual(p) ? '' : p);
      if (panes[1] && !isUntitled(p)) e.dataTransfer.setData('text/desklens-pane', String(active));
      if (isWeb(p) && panes[1]) e.dataTransfer.setData('text/desklens-path', p); // una web también cambia de lado // soltar en el otro lado la mueve allí
    };
    el.ondragend = () => { dragTab = null; dragVarias = null; T.querySelectorAll('.dl,.dr').forEach(t => t.classList.remove('dl', 'dr')); };
    const dropOk = () => (dragTab || dragGroup) && dragTab !== p && !dragVarias?.includes(p) && !(dragGroup && dragGroup === g) && T.closest('.pane').classList.contains('on');
    el.ondragover = e => {
      if (!dropOk()) return; // en el otro lado: lo recoge su barra
      e.preventDefault(); e.dataTransfer.dropEffect = 'move';
      const r = el.getBoundingClientRect(), after = e.clientX > r.left + r.width / 2;
      el.classList.toggle('dr', after); el.classList.toggle('dl', !after);
    };
    el.ondragleave = () => el.classList.remove('dl', 'dr');
    // soltar una pestaña junto a otra: se pone ahí y entra en su grupo (o sale del suyo si la otra no tiene);
    // soltar la etiqueta de un grupo: el grupo entero se pone ahí
    el.ondrop = e => {
      if (!dropOk()) return;
      e.preventDefault(); e.stopPropagation();
      const after = el.classList.contains('dr'), moving = dragGroup ? tabs.filter(q => groupOf(q) === dragGroup) : dragVarias || [dragTab];
      if (dragTab) for (const q of moving) if (groupOf(q) !== g) tg[q] = g || '';
      for (const q of moving) tabs.splice(tabs.indexOf(q), 1);
      tabs.splice(tabs.indexOf(p) + after, 0, ...moving);
      if (dragVarias) tMarca.clear();
      dragTab = dragGroup = dragVarias = null; persist(); renderTabs();
    };
    T.append(el);
  }
  // «+»: menú con lo que se puede crear o abrir (un + suelto se confundía con «archivo nuevo»; antes eran + y 🌐)
  const plus = iconBtn('plus', 'Nuevo: archivo, pestaña web o añadir proyecto', () => openMenu((r => ({ x: r.left, y: r.bottom }))(plus.getBoundingClientRect()), [ // hacia la derecha del +, como Chrome
    ['📄  Archivo nuevo', () => newUntitled(), { key: 'Ctrl+N', title: '«nuevo 1» sin guardar; al guardar eliges nombre y carpeta' }],
    ['🌐  Pestaña web', () => webOpen('')],
    '-',
    ['📁  Añadir proyecto o archivos…', openExplorer, { title: 'Una carpeta como proyecto, o archivos sueltos' }]]));
  // fijos a la derecha: ‹ › (si no caben) · ▾ todas las pestañas · ＋ · dividir · panel derecho
  const fijos = Object.assign(document.createElement('div'), { className: 'tabsfijos' });
  const izq = Object.assign(document.createElement('button'), { className: 'ic tabnav', textContent: '‹', title: 'Pestañas a la izquierda' });
  const der = Object.assign(document.createElement('button'), { className: 'ic tabnav', textContent: '›', title: 'Pestañas a la derecha' });
  izq.onclick = () => T.scrollBy({ left: -T.clientWidth * .7, behavior: 'smooth' }); der.onclick = () => T.scrollBy({ left: T.clientWidth * .7, behavior: 'smooth' });
  const lista = Object.assign(document.createElement('button'), { className: 'ic tabnav', textContent: '▾', title: `Todas las pestañas (${tabs.length})` });
  lista.onclick = e => { e.stopPropagation(); tabsLista(lista); };
  fijos.append(izq, der, lista, plus);
  T0.append(fijos);
  const navs = () => { const hay = T.scrollWidth > T.clientWidth + 2; izq.hidden = der.hidden = !hay; izq.disabled = T.scrollLeft <= 1; der.disabled = T.scrollLeft + T.clientWidth >= T.scrollWidth - 1; };
  T.onscroll = navs; new ResizeObserver(navs).observe(T);
  // conmutadores de paneles en los extremos, siempre visibles (como en VS Code / Obsidian)
  // con la vista dividida: barra lateral a la izquierda del primer lado; dividir/juntar e IA a la derecha del último
  const side = window.orgPanelIzq?.activo() ? window.orgPanelIzq.oculto() : document.body.classList.contains('noside'), ia = document.body.classList.contains('ia');
  const first = active === 0, last = active === panes.length - 1;
  if (first) T0.prepend(iconBtn('panelLeft', (side ? 'Mostrar' : 'Ocultar') + (window.orgPanelIzq?.activo() ? ' el árbol del proyecto' : ' barra lateral') + ' (Ctrl+B)', togglePanelIzq));
  // la activa, a la vista (sin mover si ya se ve); después, ‹ › según quepan
  requestAnimationFrame(() => {
    const on = T.querySelector('.tab.on');
    // .tabsrol es relative: offsetLeft cuenta desde ella
    if (on) { const a = on.offsetLeft, b = a + on.offsetWidth; if (a < T.scrollLeft + 8) T.scrollLeft = a - 24; else if (b > T.scrollLeft + T.clientWidth - 8) T.scrollLeft = b - T.clientWidth + 24; }
    navs();
  });
  if (last) fijos.append(iconBtn(panes[1] ? 'unsplit' : 'split', panes[1] ? 'Juntar en un solo lado (Ctrl+\\)' : 'Dividir: dos pestañas lado a lado (Ctrl+\\)',
    () => setSplit(!panes[1])), window.orgPanelDer?.activo() // en un proyecto (Contenedor): ⓘ Información; si no, el panel de IA
      ? iconBtn('panelRight', (window.orgPanelDer.abierto() ? 'Ocultar' : 'Mostrar') + ' ⓘ Información (Ctrl+J)', togglePanelDer)
      : iconBtn('panelRight', (ia ? 'Ocultar' : 'Mostrar') + ' panel de IA (Ctrl+J)', () => setIA(!ia)));
}

// Migas: "proyecto / carpeta / archivo" (o "carpeta / archivo" para sueltos)
function crumbParts(path) {
  if (isUntitled(path)) return [tabName(path) + ' (sin guardar)'];
  const low = path.toLowerCase(), parts = path.split(/[\\/]/).filter(Boolean);
  const p = side.proyectos.find(x => under(low, x.ruta));
  if (!p) return parts.slice(-2);
  return [p.nombre, ...path.slice(p.ruta.replace(/[\\/]$/, '').length).split(/[\\/]/).filter(Boolean)];
}
// items: [texto, fn, {title, disabled}] · '-' = separador · {head: 'texto'} = cabecera
// · [texto, null, {sub: [items]}] = submenú ▸ (se abre al pasar el ratón, con → o Intro; ← o Esc lo cierran)
// anchor: un elemento, o {x, y} (clic derecho)
function openMenu(anchor, items, { search } = {}) {
  closeMenu();
  const m = document.createElement('div'); m.className = 'menu'; m.id = 'menu';
  m.addEventListener('click', e => e.stopPropagation()); // un clic dentro (p. ej. en el buscador) no lo cierra
  const btns = [], rows = [], parts = items.map(it => { // rows: lo que el buscador muestra u oculta
    if (it === '-') return Object.assign(document.createElement('hr'), { className: 'msep' });
    if (it.head) return Object.assign(document.createElement('div'), { className: 'mhead', textContent: it.head });
    if (it.el) { btns.push(it.btn); rows.push(it.el); it.el._btn = it.btn; return it.el; } // fila propia (p. ej. commit con ▸ archivos)
    if (it[2]?.sub) { const b = subMenu(m, it[0], it[2]); btns.push(b); rows.push(b); return b; }
    const [t, fn, o = {}] = it, b = button(t, () => { closeMenu(); fn(); });
    if (o.html) b.innerHTML = o.html; // fila con formato (ya escapado por quien llama); el buscador sigue usando el texto
    Object.assign(b, { title: o.title || '', disabled: !!o.disabled });
    if (o.danger) b.classList.add('mdanger'); // borra o envía a la papelera: en rojo
    if (o.key) b.append(Object.assign(document.createElement('kbd'), { className: 'mkey', textContent: o.key })); // atajo, a la derecha
    btns.push(b); rows.push(b); return b;
  });
  m.addEventListener('keydown', e => { // ↑ ↓ entre opciones
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || e.target.closest('.msub')) return;
    const live = btns.filter(b => !b.hidden && !b.disabled && !b.closest('[hidden]')), i = live.indexOf(document.activeElement);
    e.preventDefault(); live[(i + (e.key === 'ArrowDown' ? 1 : -1) + live.length) % live.length]?.focus();
  });
  if (search || btns.length > 8 && !items.some(it => it === '-' || it.head)) { // listas largas (no menús de acciones): buscador ("word", ".pdf", varias palabras)
    const plain = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const q = Object.assign(document.createElement('input'), { className: 'msearch', placeholder: typeof search === 'string' ? search : 'Buscar… (ej.: samuel .docx)' });
    const none = Object.assign(document.createElement('span'), { className: 'ok', textContent: 'Sin resultados', hidden: true });
    q.oninput = () => {
      const words = plain(q.value).split(/\s+/).filter(Boolean);
      let shown = 0;
      for (const b of rows) { b.hidden = !words.every(w => plain(b.textContent).includes(w)); shown += !b.hidden; }
      none.hidden = shown > 0;
      m.querySelectorAll('.msep,.mhead').forEach(x => x.hidden = !!words.length);
    };
    q.onkeydown = e => { if (e.key === 'Enter') { const r = rows.find(b => !b.hidden); (r?._btn || r)?.click(); } };
    m.append(q, none);
    setTimeout(() => q.focus());
  } else setTimeout(() => btns.find(b => !b.disabled)?.focus({ preventScroll: true }));
  m.append(...parts);
  m.addEventListener('mouseover', e => { // pasar a una fila normal cierra el submenú abierto
    const b = e.target.closest?.('button');
    if (b?.parentElement === m && !b.classList.contains('msubb')) { m.querySelectorAll('.msub').forEach(x => x.hidden = true); m.querySelectorAll('.msubb.on').forEach(x => x.classList.remove('on')); }
  });
  (document.querySelector('dialog[open]') || document.body).append(m); // dentro de un modal abierto, o quedaría debajo
  // m.place(): colocar (también de nuevo si el contenido cambia de tamaño con el menú abierto, p. ej. la lista de proyectos
  // de Git cuando llega su estado: al ensancharse, pegada por la derecha, se salía por la izquierda de la ventana)
  m.place = () => {
    m.style.left = m.style.right = '';
    const r = anchor.getBoundingClientRect?.() || { top: anchor.y, bottom: anchor.y, left: anchor.x, right: anchor.x }, h = m.offsetHeight;
    // si no cabe debajo (botón cerca del borde inferior), se abre hacia arriba
    m.style.top = Math.max(4, r.bottom + 4 + h > innerHeight ? r.top - h - 4 : r.bottom + 4) + 'px';
    if (r.right - m.offsetWidth < 4 || !anchor.getBoundingClientRect) m.style.left = Math.max(4, Math.min(r.left, innerWidth - m.offsetWidth - 4)) + 'px'; // a la izquierda no cabe: se abre hacia la derecha
    else m.style.right = Math.max(4, innerWidth - r.right) + 'px';
  };
  m.place();
  // Se cierra con un clic fuera, con Esc, o al pulsar dentro de un PDF/HTML (ese clic no llega a DeskLens: la ventana pierde el foco)
  menuOff = new AbortController();
  const opt = { signal: menuOff.signal };
  setTimeout(() => {
    addEventListener('click', closeMenu, opt);
    addEventListener('blur', closeMenu, opt);
    addEventListener('keydown', e => e.key === 'Escape' && closeMenu(), opt);
  });
}
// Fila «texto ▸» de openMenu y su menú hijo (.msub, dentro de m: el clic fuera y closeMenu lo cierran con él).
// Se abre a la derecha de la fila (o a la izquierda si no cabe); solo uno abierto a la vez.
function subMenu(m, t, o) {
  const b = Object.assign(document.createElement('button'), { className: 'msubb', title: o.title || '' });
  b.append(t, Object.assign(document.createElement('span'), { className: 'msubf', textContent: '▸' }));
  const s = document.createElement('div'); s.className = 'menu msub'; s.hidden = true;
  const sb = [];
  for (const it of o.sub) {
    if (it === '-') { s.append(Object.assign(document.createElement('hr'), { className: 'msep' })); continue; }
    if (it.head) { s.append(Object.assign(document.createElement('div'), { className: 'mhead', textContent: it.head })); continue; }
    if (it.el) { s.append(it.el); sb.push(it.btn); continue; }
    const [tt, fn, oo = {}] = it, x = button(tt, () => { closeMenu(); fn(); });
    Object.assign(x, { title: oo.title || '', disabled: !!oo.disabled });
    if (oo.danger) x.classList.add('mdanger');
    if (oo.key) x.append(Object.assign(document.createElement('kbd'), { className: 'mkey', textContent: oo.key }));
    s.append(x); sb.push(x);
  }
  m.append(s);
  let t0;
  const abrir = foco => {
    clearTimeout(t0); m.querySelectorAll('.msub').forEach(x => { if (x !== s) x.hidden = true; });
    m.querySelectorAll('.msubb.on').forEach(x => x !== b && x.classList.remove('on'));
    s.hidden = false; b.classList.add('on');
    const r = b.getBoundingClientRect(), w = s.offsetWidth, h = s.offsetHeight;
    s.style.left = (r.right + w + 2 > innerWidth ? Math.max(4, r.left - w - 2) : r.right + 2) + 'px';
    s.style.top = Math.max(4, Math.min(r.top - 5, innerHeight - h - 4)) + 'px';
    if (foco) sb.find(x => !x.disabled)?.focus();
  };
  const cerrar = () => { s.hidden = true; b.classList.remove('on'); };
  const luego = () => { clearTimeout(t0); t0 = setTimeout(() => { if (!s.matches(':hover') && !b.matches(':hover')) cerrar(); }, 250); };
  b.onmouseenter = () => abrir(false); b.onmouseleave = luego;
  s.onmouseenter = () => clearTimeout(t0); s.onmouseleave = luego;
  b.onclick = () => abrir(true);
  b.onkeydown = e => { if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); abrir(true); } };
  s.addEventListener('keydown', e => {
    const live = sb.filter(x => !x.disabled), i = live.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); live[(i + (e.key === 'ArrowDown' ? 1 : -1) + live.length) % live.length]?.focus(); }
    else if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrar(); b.focus(); }
  });
  return b;
}
addEventListener('keydown', e => { // Ctrl+P: la impresión de DeskLens (hoja, márgenes, ajuste de imágenes) en vez de la del navegador
  if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'p' && cur && !modalOpen() && $('#exp').hidden) { e.preventDefault(); printDialog(cur); }
});
// Clic derecho: menú propio con lo básico en vez del del navegador (Mayús + clic derecho = el del navegador)
addEventListener('contextmenu', e => {
  if (e.shiftKey || e.target.closest?.('aside .node, #tabs .tab, [data-menu-propio]')) return; // el árbol, las pestañas y lo marcado (organizador) tienen su menú
  e.preventDefault();
  const t = e.target, cm = t.closest?.('.CodeMirror')?.CodeMirror;
  const field = !cm && t.matches?.('input, textarea') && t.selectionStart != null ? t : null;
  const ce = !cm && !field ? t.closest?.('[contenteditable="true"], [contenteditable=""]') : null;
  const editable = cm ? !cm.getOption('readOnly') : field ? !field.readOnly && !field.disabled : !!ce;
  const sel = getSelection(), range = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
  const text = cm ? cm.getSelection() : field ? field.value.slice(field.selectionStart, field.selectionEnd) : String(sel);
  const back = () => { // el foco vuelve a donde estaba (el menú se lo quitó), con la misma selección
    if (cm) return cm.focus();
    (field || ce)?.focus();
    if (ce && range) { sel.removeAllRanges(); sel.addRange(range); }
  };
  const put = s => { // escribir donde estaba el cursor (pegar) o borrar lo seleccionado (cortar)
    back();
    if (cm) return cm.replaceSelection(s);
    if (field) { field.setRangeText(s, field.selectionStart, field.selectionEnd, 'end'); return field.dispatchEvent(new Event('input', { bubbles: true })); }
    document.execCommand(s ? 'insertText' : 'delete', false, s.replace(/\s*\n\s*/g, ' ')); // Word en edición: sin párrafos nuevos
  };
  const hist = c => { back(); cm ? cm[c]() : document.execCommand(c); };
  const items = [];
  if (editable) items.push(['Deshacer', () => hist('undo'), { key: 'Ctrl+Z' }], ['Rehacer', () => hist('redo'), { key: 'Ctrl+Y' }], '-',
    ['Cortar', () => copyText(text, 'Cortado').then(() => put('')), { key: 'Ctrl+X', disabled: !text }]);
  items.push(['Copiar', () => copyText(text), { key: 'Ctrl+C', disabled: !text }]);
  if (editable) items.push(['Pegar', async () => {
    try { put(await navigator.clipboard.readText()); } catch { flash('No se pudo leer el portapapeles: usa Ctrl+V'); }
  }, { key: 'Ctrl+V' }]);
  items.push('-', ['Seleccionar todo', () => {
    if (cm) { cm.focus(); return cm.execCommand('selectAll'); }
    if (field) { field.focus(); return field.select(); }
    sel.selectAllChildren(ce || t.closest?.('dialog, #view, #convLog, #out, .iacard') || document.body);
  }, { key: 'Ctrl+A' }]);
  if (cur && t.closest?.('#view, #bar') && !wedit && !iedit && !pedit) items.push('-', ['🔍  Buscar en el archivo', () => findOpen(false), { key: 'Ctrl+F' }]);
  openMenu({ x: e.clientX, y: e.clientY }, items);
}, true);
let menuOff = null;
function closeMenu() { $('#menu')?.remove(); menuOff?.abort(); menuOff = null; }

const fmtSize = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + ' MB' : (n / 1073741824).toFixed(2) + ' GB';

let renderSeq = 0; // número único de cada render; cada lado guarda el último suyo (panes[i].seq)
// un render sigue vivo mientras sea el último de su lado: el del otro lado no lo cancela
const curSeq = () => panes[active].seq, live = s => panes.some(p => p.seq === s);
// Dibuja la pestaña activa del lado activo: cabecera (migas, editar, buscar, ⋮…) y el visor según el tipo o
// el editor si está en edición. Cada render tiene un número (seq): si mientras carga empieza otro en el
// mismo lado, este se abandona. Antes, si se deja un Word/imagen/PDF con cambios sin guardar, pregunta.
async function render() {
  // se fue del Word, imagen o PDF que estaba editando: sin cambios, se sale; con cambios, se queda y pregunta
  const away = [wedit, iedit, pedit].find(st => st && st.path !== cur && !otherShows(st.path)); // el otro lado puede seguir editándolo
  if (away && !away.dirty) endEdit(away);
  else if (away) {
    const to = cur;
    cur = away.path; persist(); renderTabs(); // la vista no se toca: lo que se estaba escribiendo sigue ahí
    if (await askUnsaved(away.path)) { endEdit(away); openTab(to); }
    return;
  }
  const seq = panes[active].seq = ++renderSeq;
  renderTabs(); markActive(); closeMenu();
  const V = $('#view'), B = $('#bar'), S = $('#stmain');
  V.className = ''; V.innerHTML = ''; V.onscroll = V.onwheel = null; B.innerHTML = ''; S.innerHTML = '<span id="msg"></span>';
  for (const b of paneEl.children) if (b.classList.contains('webbox')) b.hidden = true; // las webs de este lado siguen vivas, ocultas
  editorCM = null; sel = null; curFile = null; pdfCtl = null; findAttach(null);
  if (!cur) {
    iaOnFile();
    if (maxZone === 'doc') B.append(Object.assign(document.createElement('div'), { className: 'crumbs' }), maxBtn('doc'));
    V.innerHTML = '<div class="empty">Abre un archivo desde la barra lateral.<br>Un clic: vista previa · doble clic: pestaña fija.</div>';
    return;
  }
  if (isWeb(cur)) { iaOnFile(); return webView(V, B, cur); }
  const path = cur, ed = edits.get(path);
  let f = ed?.f;
  if (!f && isUntitled(path)) { closeTab(path); return; } // "nuevo N" sin contenido recuperado: ya no existe
  if (!f) {
    try { f = await api('/api/abrir?ruta=' + encodeURIComponent(path)); }
    catch (e) { if (live(seq)) V.innerHTML = `<div class="card"><b>No se puede abrir</b><p>${esc(e.message)}</p><p class="ok">${esc(path)}</p></div>`; return; }
    if (!live(seq)) return; // mientras cargaba empezó otro render (otra pestaña o el mismo archivo otra vez)
    if (panes[active].seq !== seq) { panes.find(p => p.seq === seq).stale = true; return; } // se cambió de lado: se dibuja al volver
  }
  curFile = f; iaOnFile(); reveal(path);
  const k = kind(f.nombre), canSrc = f.texto !== null && (MD.has(k.ext) || HTML.has(k.ext) || k.ext in TABLE || k.ext === 'svg' || k.ext === 'ipynb');
  // cabecera: ← → · migas · (Guardar) · ✎/📖 · ⋮
  const crumbs = document.createElement('div'); crumbs.className = 'crumbs';
  const parts = crumbParts(f.ruta);
  crumbs.textContent = parts.slice(0, -1).map(x => x + ' / ').join('');
  crumbs.append(Object.assign(document.createElement('b'), { textContent: parts.at(-1) }));
  crumbs.title = f.ruta;
  B.append(iconBtn('left', 'Atrás (Alt+←)', () => nav(-1), hi <= 0), iconBtn('right', 'Adelante (Alt+→)', () => nav(1), hi >= hist.length - 1), crumbs);
  const editable = f.texto !== null && !f.truncado, isDoc = MD.has(k.ext) || HTML.has(k.ext);
  const menu = [];
  if (ed) {
    B.append(Object.assign(button('Guardar', () => saveAndRead(path)), { className: 'primary small', title: 'Guardar y volver a lectura (Ctrl+S guarda sin salir)' }));
    if (!isUntitled(path)) histButtons(B, path);
    B.append(iconBtn('book', 'Volver a lectura', () => leaveEdit(path)));
    if (isDoc) menu.push([preview ? 'Editar código' : 'Vista previa', () => { preview = !preview; render(); }]);
    menu.push(['Guardar', () => saveAndRead(path)], ['Descartar cambios', () => discard(path)], ['Salir de edición', () => leaveEdit(path)]);
  }
  if (f.ejecutar) {
    const why = f.ejecutar.error;
    B.insertBefore(iconBtn('play', why ? 'No se puede ejecutar: ' + why : 'Ejecutar · ' + f.ejecutar.texto, () => runFile(path, f), !!why),
      B.querySelector('button.primary') || null);
    if (!why) menu.unshift(['Ejecutar', () => runFile(path, f)]);
    if (!why && f.ejecutar.depurar) {
      B.insertBefore(iconBtn('bug', 'Depurar paso a paso · ● puntos de parada: clic en el margen del editor', () => runFile(path, f, true)),
        B.querySelector('button.primary') || null);
      menu.splice(1, 0, ['Depurar paso a paso', () => runFile(path, f, true)]);
    }
  }
  if (!ed) {
    if (editable) { B.append(iconBtn('pencil', 'Editar', () => startEdit(path, f))); menu.push(['Editar', () => startEdit(path, f)]); }
    if (canSrc) menu.push([showSrc ? 'Ver documento' : 'Ver fuente', () => { showSrc = !showSrc; render(); }]);
  }
  if (k.ext === 'docx' && wedit?.path === path) { // editando un Word: Guardar · B I U · color · 📖
    const fb = (label, title, fn, style = '') => Object.assign(button(label, fn), { className: 'small wfmt', title, style,
      onmousedown: e => e.preventDefault() }); // pulsar no quita la selección del texto
    B.append(Object.assign(button(wedit.dirty ? 'Guardar ●' : wedit.saved ? '✓ Guardado' : 'Guardar', wordSave),
      { className: 'primary small', id: 'wsave', title: 'Ctrl+S', disabled: !wedit.dirty }));
    histButtons(B, path);
    B.append(fb('B', 'Negrita (Ctrl+B)', () => wordFormat('negrita'), 'font-weight:700'),
      fb('I', 'Cursiva (Ctrl+I)', () => wordFormat('cursiva'), 'font-style:italic'),
      fb('U', 'Subrayado (Ctrl+U)', () => wordFormat('subrayado'), 'text-decoration:underline'),
      fb('A▾', 'Color del texto', e => {
        const sv = getSelection().rangeCount ? getSelection().getRangeAt(0) : null;
        e.stopPropagation();
        openMenu(e.currentTarget, WCOLORS.map(([n, c]) => [n, () => { if (sv) { getSelection().removeAllRanges(); getSelection().addRange(sv); } wordFormat('color', c); }]));
      }, 'color:#c00'),
      iconBtn('book', 'Volver a lectura', wordLeave));
    menu.push(['Guardar', wordSave], ['Descartar cambios', () => { wedit.dirty = false; wordLeave(); }]);
    if (wedit.last && !wedit.dirty) menu.push(['↩ Deshacer el último guardado', async () => {
      try { await api('/api/docx/deshacer', { ruta: path, id: wedit.last }); wedit.last = null; textCache.delete(path); render(); flash('↩ Deshecho'); }
      catch (e) { ask('No se pudo deshacer', e.message, ['Entendido']); }
    }]);
  } else if (iedit?.path === path || pedit?.path === path) { // editando imagen o PDF: Guardar · 📖 (las herramientas van en la vista)
    const st = iedit?.path === path ? iedit : pedit, saveFn = st === iedit ? imageSave : pdfSave;
    const leave = async () => { if (await askUnsaved(path)) { endEdit(st); render(); } };
    B.append(Object.assign(button(st.dirty ? 'Guardar ●' : st.saved ? '✓ Guardado' : 'Guardar', saveFn),
      { className: 'primary small', id: 'isave', title: 'Ctrl+S', disabled: !st.dirty }));
    histButtons(B, path);
    B.append(iconBtn('book', 'Volver a vista', leave));
    menu.push(['Guardar', saveFn], ['Descartar cambios', () => { st.dirty = false; leave(); }]);
    if (st.last && !st.dirty) menu.push(['↩ Deshacer el último guardado', async () => {
      try { await api('/api/docx/deshacer', { ruta: path, id: st.last }); iedit = pedit = null; render(); flash('↩ Deshecho'); }
      catch (e) { ask('No se pudo deshacer', e.message, ['Entendido']); }
    }]);
  } else if (EDIT_IMG.has(k.ext) && !ed) {
    B.append(iconBtn('pencil', 'Editar la imagen: girar, voltear, recortar, tamaño, brillo y contraste', () => imageEdit(path)));
    menu.push(['Editar', () => imageEdit(path)]);
  } else if (k.ext === 'pdf') {
    B.append(iconBtn('pencil', 'Editar el PDF: añadir texto, resaltar, girar, mover y borrar páginas', () => pdfEdit(path)));
    menu.push(['Editar', () => pdfEdit(path)], [edgePdf.has(path) ? 'Volver al visor de DeskLens' : 'Abrir con el visor de Edge (imprimir…)',
      () => { edgePdf.has(path) ? edgePdf.delete(path) : edgePdf.add(path); render(); }]);
  } else if (k.ext === 'docx' && !ed) {
    B.append(iconBtn('pencil', 'Editar el Word: texto, negrita, cursiva, subrayado y color', () => wordEdit(path)));
    menu.push(['Editar', () => wordEdit(path)]);
  }
  if (canPrint(path)) menu.push(['🖨 Imprimir…', () => printDialog(path), { key: 'Ctrl+P' }]);
  if (MD.has(k.ext) && f.texto != null) menu.push(['🔗 Revisar enlaces', () => mdRevisar(path, edits.get(path)?.text ?? f.texto), { title: 'Si cada enlace de la nota lleva a algo: archivos, notas, secciones y páginas web' }]);
  if (!isUntitled(path)) menu.push(...openWithItems(f.ruta), ['Mostrar en carpeta', () => api('/api/mostrar', { ruta: f.ruta })],
    ['Información', () => infoDialog(f.ruta)], ['Comparar versiones (git)', () => compareDialog(f.ruta)],
    ['Copiar ruta', () => copyText(f.ruta, 'Ruta copiada'), { title: f.ruta }]);
  // 🔍 en todas las pestañas: buscar no necesita editar (reemplazar sí: Ctrl+H pasa a edición)
  if (!wedit && !iedit && !pedit) B.append(iconBtn('search', 'Buscar (Ctrl+F)', () => findOpen(false)));
  menu.push('-', ...dupItems(path));
  B.append(iconBtn('more', 'Más opciones', e => { e.stopPropagation(); openMenu(e.currentTarget, menu); }), maxBtn('doc'));
  S.insertAdjacentHTML('beforeend', `<span>${f.codificacion ? `${f.codificacion} · ${f.eol} · ` : ''}${fmtSize(f.tam)} · ${new Date(f.fecha * 1000).toLocaleString()}</span>`);
  if (k.lock) V.insertAdjacentHTML('beforeend', `<div class="warnbox">🔒 Archivo sensible (claves o contraseñas). ${AJ.ia_permitir_sensibles === false
    ? 'El envío a la IA está desactivado en ⚙ Ajustes.' : 'Solo se envía a la IA si lo abres, nombras o adjuntas en el chat.'}</div>`);
  if (f.truncado) V.insertAdjacentHTML('beforeend', `<div class="warnbox">Archivo grande: se muestran los primeros 2 MB (solo lectura).</div>`);
  const dir = f.ruta.replace(/[\\/][^\\/]*$/, '');
  // en lectura se busca en el texto de la vista (el editor y el PDF ponen su propio buscador); ponytail: 300 ms para lo que tarda en dibujarse
  if (!(k.ext === 'pdf' && !ed && !pedit && !edgePdf.has(path))) setTimeout(() => live(seq) && !findP && findAttach(domFind(V)), 300);

  if (ed) {
    const live = isDoc && panes.some((p, i) => i !== active && p.cur === path && p.editorCM?.getWrapperElement().isConnected);
    if ((preview || live) && MD.has(k.ext)) {
      let pg = V.appendChild(page(DOMPurify.sanitize(marked.parse(ed.text)), dir));
      if (live) livePreview(ed, V, () => { const n = page(DOMPurify.sanitize(marked.parse(ed.text)), dir); pg.replaceWith(n); pg = n; });
      return;
    }
    if ((preview || live) && HTML.has(k.ext)) {
      V.className = 'flush'; const fr = frame(''); fr.removeAttribute('src'); fr.srcdoc = ed.text; V.append(fr);
      if (live) livePreview(ed, V, () => { fr.srcdoc = ed.text; }); // ponytail: vuelve arriba (el marco está aislado: no se puede leer su desplazamiento)
      return;
    }
    return editorView(V, ed, f.nombre, path);
  }

  if (pedit?.path === path) return pdfEditView(V, f);
  if (k.ext === 'pdf') { // la página encontrada por el buscador manda sobre la última leída
    const pg = pdfPage.get(path); pdfPage.delete(path);
    if (pg) pdfAt(path, pg);
    if (edgePdf.has(path)) { V.className = 'flush'; return V.append(frame(raw(f.ruta) + '#page=' + pdfAt(path))); }
    return pdfReadView(V, f);
  }
  if (iedit?.path === path) return imageEditView(V, f);
  vistaScroll(V, path, seq);
  if (IMG.has(k.ext) && !showSrc) return V.insertAdjacentHTML('beforeend', `<div class="media"><img src="${raw(f.ruta)}" alt=""></div>`);
  if (AUD.has(k.ext)) return V.insertAdjacentHTML('beforeend', `<div class="media"><audio controls src="${raw(f.ruta)}"></audio></div>`);
  if (VID.has(k.ext)) return V.insertAdjacentHTML('beforeend', `<div class="media"><video controls src="${raw(f.ruta)}"></video></div>`);
  if (FONT.has(k.ext)) return fontView(V, f);
  if (k.ext === 'docx') return docxView(V, f);
  if (f.texto === null) return card(V, f);
  if (showSrc || !canSrc) return codeView(V, f.texto, k.lang, path);
  if (MD.has(k.ext)) return V.append(page(DOMPurify.sanitize(marked.parse(f.texto)), dir));
  if (HTML.has(k.ext)) { V.className = 'flush'; return V.append(frame(raw(f.ruta))); }
  if (k.ext in TABLE) return tableView(V, f.texto, TABLE[k.ext]);
  if (k.ext === 'ipynb') return notebookView(V, f.texto, dir);
}

// Desplazamiento de las vistas en lectura (Markdown, Word, tablas, notebooks…), por archivo y aunque cierres la pestaña o
// DeskLens («sy» en posStore). El código en lectura recuerda su línea (codeView) y el PDF su página: aquí no se tocan.
// Lo que carga tarde (imágenes, Word) alarga la página: se vuelve a poner durante 3 s salvo que ya te hayas movido.
function vistaScroll(V, path, seq) {
  if (isUntitled(path)) return;
  const sy = posGet(path)?.sy || 0, t0 = Date.now();
  let tuyo = false, iv = 0;
  const fuera = () => !live(seq) || V.querySelector('.code, iframe.full, .CodeMirror');
  const restaurando = () => sy && !tuyo && Date.now() - t0 < 3000;
  requestAnimationFrame(() => {
    if (fuera()) return;
    const poner = () => { if (restaurando() && !fuera()) { if (Math.abs(V.scrollTop - sy) > 2) V.scrollTop = sy; } else clearInterval(iv); };
    poner(); if (sy) iv = setInterval(poner, 150);
    V.onwheel = V.onkeydown = V.onpointerdown = () => { tuyo = true; };
    // mientras se restaura no se guarda (la página aún corta recortaría la posición)
    V.onscroll = () => { if (live(seq) && !restaurando()) posSave(path, { sy: Math.round(V.scrollTop) }); };
  });
}

const button = (t, fn) => Object.assign(document.createElement('button'), { textContent: t, onclick: fn });

