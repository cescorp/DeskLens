// ---------- barra lateral ----------
// ruta → ¿abierta? Se recuerda entre sesiones (syncFold la guarda tras cada cambio): DeskLens se abre tal cual se dejó.
const tree = new Map((() => { try { return JSON.parse(localStorage.getItem('desklens.arbol') || '[]').map(r => [r, true]); } catch { return []; } })());
let side = { proyectos: [], sueltos: [] };
// Árbol de la barra lateral: proyectos (con sus avisos: sin reglas, sin bitácora…) y archivos sueltos.
// Las carpetas que estaban abiertas (mapa `tree`) se vuelven a desplegar antes de marcar el archivo actual.
async function loadSide() {
  const st = side = await api('/api/estado');
  if (st.reiniciar && !loadSide.warned) { loadSide.warned = true; restartServer(); } // una vez por sesión
  const P = $('#projects'); P.innerHTML = '';
  if (!st.proyectos.length) P.innerHTML = '<p class="ok" style="margin:0 8px">Pulsa + para añadir una carpeta.</p>';
  const pending = [];
  for (const p of st.proyectos) {
    const box = document.createElement('div'); box.className = 'proj';
    const root = nodeEl(p.nombre, p.ruta, true, p.ruta, undefined, { n: p.n }); box.append(root);
    if (p.lugar) root.querySelector('.n').after(Object.assign(document.createElement('span'), { className: 'plug', textContent: p.lugar }));
    if (p.nombre !== p.carpeta) root.title += `\n(en DeskLens: «${p.nombre}»; la carpeta se llama «${p.carpeta}»)`;
    const b = document.createElement('div'); b.className = 'badges';
    if (!p.avisos.length && st.avisar_memoria) b.innerHTML = '<span class="ok">✅ En orden</span>';
    for (const a of p.avisos) {
      const s = button('⚠️ ' + a, () =>
        a === 'Bitácora grande' ? archiveDialog(p) : a === 'No encontrado' ? removeMissing(p) : templateDialog(p));
      s.className = 'badge'; b.append(s);
    }
    box.append(b, Object.assign(document.createElement('div'), { className: 'kids' }));
    P.append(box);
    if (tree.get(p.ruta)) pending.push(expand(box.querySelector('.node')));
  }
  const L = $('#loose'); L.innerHTML = '';
  if (!st.sueltos.length) L.innerHTML = '<p class="ok" style="margin:0 8px">Pulsa + o arrastra archivos a la ventana.</p>';
  for (const s of st.sueltos) {
    const el = nodeEl(s.nombre, s.ruta, false, s.ruta, s.git);
    if (!s.existe) { el.classList.add('missing'); el.title = 'Ya no existe: ' + s.ruta; }
    L.append(el);
  }
  await Promise.all(pending); // espera también las carpetas desplegadas (para poder llegar al archivo abierto)
  markActive();
}

// nombre largo… .docx: se recorta el nombre, nunca la extensión
function setName(el, name, file = true, before = '', after = '') {
  const m = file && name.match(/^(.+?)(\.[^.\s]{1,8})$/);
  el.classList.add('nm'); el.textContent = '';
  el.append(Object.assign(document.createElement('span'), { className: 'b', textContent: before + (m ? m[1] : name) }));
  if (m || after) el.append(Object.assign(document.createElement('span'), { className: 'e', textContent: (m ? m[2] : '') + after }));
}
const GIT_TXT = { limpio: 'Git: sin cambios', modificado: 'Git: modificado', nuevo: 'Git: nuevo (sin commit)',
  conflicto: 'Git: conflicto', ignorado: 'Git: ignorado (.gitignore)', sin_git: 'No está en git' };
// Una fila del árbol: nombre (con la extensión siempre visible), 🔒 si es sensible, punto de git que
// cambia a (i) al pasar el ratón y ⋮/✕ para proyectos y sueltos. Clic: abrir · doble clic: fijar · arrastrar: al chat.
// it: lo que trae /api/dir (n = [carpetas, archivos] dentro, tam, fecha) para el contador y el título
function nodeEl(name, path, isDir, removable, git, it = {}) {
  const el = document.createElement('div');
  const k = kind(name);
  el.className = 'node' + (isDir && tree.get(path) ? ' open' : ''); el.dataset.path = path; el.dataset.dir = isDir ? '1' : '';
  el.title = path + (it.fecha ? `\n${isDir ? '' : fmtSize(it.tam || 0) + ' · '}modificado ${new Date(it.fecha * 1000).toLocaleString('es')}` : '')
    + (it.n ? `\n${it.n[0]} carpeta${it.n[0] === 1 ? '' : 's'} · ${it.n[1]} archivo${it.n[1] === 1 ? '' : 's'}` : '');
  if (isDir) { // lo que ocupa: solo si el ratón se queda encima (al recorrer el árbol no se pide nada)
    el.onmouseenter = () => { clearTimeout(dirTamTimer); dirTamTimer = setTimeout(() => dirTamTitle(el), 700); };
    el.onmouseleave = () => clearTimeout(dirTamTimer);
  }
  el.innerHTML = `<span class="chev">${isDir ? '›' : ''}</span>${fileIcon(name, isDir)}<span class="n"></span>` +
    (k.lock && !isDir ? '<span title="Archivo sensible">🔒</span>' : '') + (isDir ? dirCount(it.n) : '') +
    // archivos: punto con el estado de git; al pasar el ratón se cambia por (i) = información
    (!isDir ? `<span class="gd" data-g="${git || 'sin_git'}" title="${GIT_TXT[git || 'sin_git']}"></span><button class="ib" title="Información del archivo">i</button>` : '');
  setName(el.querySelector('.n'), name, !isDir);
  if (k.lock && !isDir) el.classList.add('lock');
  if (!isDir && /\.bak$/i.test(name)) el.classList.add('bak');
  el.oncontextmenu = e => {
    e.preventDefault();
    if (tsel.size > 1 && tsel.has(path)) return selMenu({ x: e.clientX, y: e.clientY }); // sobre la selección: menú del grupo
    if (tsel.size) { tsel.clear(); treeMarks(); }
    nodeMenu({ x: e.clientX, y: e.clientY }, path, isDir, git, [], removable);
  };
  el.onmousedown = e => (e.shiftKey || e.ctrlKey) && e.preventDefault(); // Shift+clic no selecciona texto
  el.onclick = e => {
    if (e.target.tagName === 'INPUT') return; // escribiendo el nombre nuevo (F2)
    if ((e.shiftKey || e.ctrlKey) && !e.target.closest('.ib')) return treeSelect(el, e.shiftKey ? 'tramo' : 'uno');
    tsel.clear(); tanchor = path;
    kcur = path; treeMarks(); // el cursor del teclado sigue al clic
    if (e.target.classList.contains('ib')) return nodeMenu(e.target, path, isDir, git);
    if (isDir) { selDir = path; markActive(); return toggle(el); } // la carpeta elegida recibe lo nuevo
    selDir = null; // elegido un archivo: lo nuevo va en su carpeta (targetDir), no en la última carpeta pulsada
    openTab(path);
  };
  if (!isDir) {
    el.ondblclick = e => !e.target.classList.contains('ib') && openTab(path, true); // doble clic: pestaña fija
    el.draggable = true; // arrastrar al chat = adjuntar
    el.ondragstart = e => { e.dataTransfer.setData('text/desklens-path', path); e.dataTransfer.effectAllowed = 'copy'; };
  }
  return el;
}
// Iconos del árbol: una hoja con el color de su familia y un dibujo dentro (texto, código, tabla, imagen…); carpetas, abierta o cerrada
const FI_FAM = [
  ['doc', '#d93025', 'pdf'], ['doc', '#3b82f6', 'md markdown'], ['doc', '#7b8794', 'txt log nfo'],
  ['doc', '#2b579a', 'doc docx odt rtf'], ['tab', '#217346', 'xls xlsx xlsm ods csv tsv'], ['doc', '#d24726', 'ppt pptx odp'],
  ['img', '#0f9d8a', 'png jpg jpeg gif webp bmp ico svg tif tiff heic'], ['zip', '#8d6e63', 'zip rar 7z gz tar bz2 xz'],
  ['media', '#c2185b', 'mp3 wav ogg flac m4a aac mp4 mkv avi mov webm'],
  ['code', '#3572a5', 'py pyw ipynb'], ['code', '#c99a00', 'js mjs cjs jsx'], ['code', '#3178c6', 'ts tsx'],
  ['code', '#e44d26', 'html htm vue'], ['code', '#2965f1', 'css scss sass less'], ['code', '#8a6d00', 'json yaml yml toml xml ini cfg conf env'],
  ['code', '#777bb4', 'php'], ['code', '#b0632a', 'sql db sqlite'], ['code', '#4d8a4d', 'sh bat cmd ps1 psm1'],
  ['code', '#6d6d6d', 'java c cpp h hpp cs go rs rb kt swift vb lua r dart'],
];
const FI = Object.fromEntries(FI_FAM.flatMap(([f, c, exts]) => exts.split(' ').map(x => [x, [f, c]])));
const FI_IN = { // dibujo dentro de la hoja (viewBox 16×16)
  doc: '<path d="M5.5 8h5M5.5 10.2h5M5.5 12.4h3"/>', code: '<path d="m6.6 8.3-1.9 2 1.9 2M9.4 8.3l1.9 2-1.9 2"/>',
  tab: '<path d="M5 8h6v4.6H5zM5 10.3h6M8 8v4.6"/>', img: '<path d="m4.8 12.6 2.3-2.8 1.6 1.8 1-1.1 1.6 2.1z" fill="currentColor" stroke="none"/><circle cx="10.2" cy="7.6" r=".9" fill="currentColor" stroke="none"/>',
  zip: '<path d="M8 3v1.2M8 5.4v1.2M8 7.8V9"/><rect x="7" y="9.6" width="2" height="2.6" rx=".4"/>',
  media: '<path d="M6.6 8v4.6l3.8-2.3z" fill="currentColor" stroke="none"/>',
};
function fileIcon(name, isDir) {
  if (isDir) return '<i class="fi dir"><svg viewBox="0 0 16 16"><path class="shut" d="M1.5 4.5v8.5h13v-7H8L6.5 4.5z"/><path class="open" d="M1.5 13V4h4.3L7.3 5.5H12.5v1.8M1.5 13l2.1-5.6h11l-2.1 5.6z"/></svg></i>';
  const [fam, col] = FI[kind(name).ext] || ['', '#8a94a3'];
  return `<i class="fi" style="color:${col}"><svg viewBox="0 0 16 16"><path class="hoja" d="M3.5 1.5h6l3 3v10h-9z"/>${FI_IN[fam] || ''}</svg></i>`;
}
// Contador como YouTube: 999 tal cual; desde mil, 1 K · 1,5 K · 12 K; desde un millón, 1,2 M (se trunca, no se redondea)
const fmtCount = n => {
  if (n < 1000) return String(n);
  const [v, u] = n < 1e6 ? [n / 1e3, 'K'] : [n / 1e6, 'M'];
  return (v < 10 ? Math.floor(v * 10) / 10 : Math.floor(v)).toLocaleString('es') + ' ' + u;
};
const MINI = { d: '<svg viewBox="0 0 16 16"><path d="M1.5 4.5v8.5h13v-7H8L6.5 4.5z"/></svg>', f: '<svg viewBox="0 0 16 16"><path d="M3.5 1.5h6l3 3v10h-9z"/></svg>' };
// «3 📁 12 📄» al final de la fila de una carpeta (se oculta con la barra estrecha: ver @container en el CSS)
function dirCount(n) {
  if (!n) return '';
  if (!n[0] && !n[1]) return '<span class="dcnt">vacía</span>';
  return `<span class="dcnt">${n[0] ? fmtCount(n[0]) + MINI.d : ''}${n[1] ? fmtCount(n[1]) + MINI.f : ''}</span>`;
}
// Lo que ocupa una carpeta (con subcarpetas) se añade a su título la primera vez que se pasa el ratón; se recuerda 1 min
// Una petición a la vez y cortada a 1,5 s en el servidor: recorrer una carpeta enorme (node_modules) tardaba segundos
// y llenaba las 6 conexiones del navegador, así que abrir carpetas esperaba detrás.
const dirTam = new Map();
let dirTamTimer, dirTamBusy = false;
async function dirTamTitle(el) {
  const p = el.dataset.path, c = dirTam.get(p);
  if (el.dataset.tam || dirTamBusy) return;
  let s = c && Date.now() - c.t < 60000 ? c.s : null;
  if (!s) {
    dirTamBusy = true;
    try { s = await api('/api/carpeta/tam?seg=1.5&ruta=' + encodeURIComponent(p)); dirTam.set(p, { s, t: Date.now() }); } catch { return; }
    finally { dirTamBusy = false; }
  }
  el.dataset.tam = '1';
  const mas = s.parcial ? 'más de ' : '';
  el.title += `\nOcupa ${mas}${fmtSize(s.tam)} (${mas}${fmtCount(s.archivos)} archivo${s.archivos === 1 ? '' : 's'} con las subcarpetas)`;
}

// ---------- teclado en el árbol (como VS Code y el Explorador de Windows) ----------
// ↑↓ mover · → abrir carpeta / bajar a su primer hijo · ← cerrar / subir a la carpeta madre · Inicio/Fin · AvPág/RePág
// Enter abrir (pestaña fija) · F2 renombrar · Supr a la papelera · escribir letras: salta al nombre que empieza así · Ctrl+F filtrar
let kcur = null, typed = '', typedAt = 0;
const SS = $('.sidescroll');
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// filas que se ven ahora (las carpetas cerradas, los .bak ocultos y la vista filtrada cuentan)
const treeRows = () => [...document.querySelectorAll(document.body.classList.contains('tfilt') ? '#tfilt .node' : '#projects .node, #loose .node')]
  .filter(n => n.offsetParent && !n.classList.contains('newrow'));
const isProject = p => side.proyectos.some(x => x.ruta === p);
// Fila del cursor (con el árbol enfocado) y la línea guía de su nivel en azul marino; sin foco, la del archivo abierto
function treeMarks() {
  document.querySelectorAll('aside .kcur, aside .kact').forEach(x => x.classList.remove('kcur', 'kact'));
  const rows = treeRows(), focused = document.activeElement === SS;
  const k = (focused && rows.find(n => n.dataset.path === kcur)) || rows.find(n => n.dataset.path === cur) || rows.find(n => n.dataset.path === kcur);
  if (k && k.dataset.path === kcur) k.classList.add('kcur');
  k?.closest('.kids')?.classList.add('kact');
  document.querySelectorAll('aside .tsel').forEach(x => x.classList.remove('tsel'));
  if (tsel.size) rows.forEach(n => tsel.has(n.dataset.path) && n.classList.add('tsel'));
}
// ---------- selección múltiple: Shift+clic (tramo), Ctrl+clic (uno más o uno menos), Shift+↑↓ ----------
// Cada sección (Proyectos, Sueltos, la vista filtrada) selecciona por su cuenta: un tramo no salta de una a otra.
// tanchor: el último clic normal o Ctrl+clic, desde donde se cuenta el tramo.
const tsel = new Set();
let tanchor = null;
const secOf = n => n.closest('#loose') ? 'L' : n.closest('#tfilt') ? 'F' : 'P';
function treeSelect(el, modo) {
  const rows = treeRows().filter(n => secOf(n) === secOf(el)), p = el.dataset.path, paths = rows.map(n => n.dataset.path);
  if (!paths.includes(tanchor)) { tanchor = null; tsel.clear(); }
  if (modo === 'tramo') {
    const a = paths.indexOf(tanchor ?? p), b = paths.indexOf(p);
    tsel.clear(); paths.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => tsel.add(x));
  } else {
    if (!tsel.size && tanchor) tsel.add(tanchor); // Ctrl+clic suma al que ya estaba elegido
    tsel.has(p) ? tsel.delete(p) : tsel.add(p); tanchor = p;
  }
  kcur = p; SS.focus(); treeMarks();
}
const rowOf = p => document.querySelector(`aside .node[data-path="${CSS.escape(p)}"]`);
const listNames = ps => ps.slice(0, 12).map(p => '• ' + p.split(/[\\/]/).pop()).join('\n') + (ps.length > 12 ? `\n… y ${ps.length - 12} más` : '');
const plural = (n, s = 's') => n === 1 ? '' : s;
// Clic derecho sobre la selección: lo que se puede hacer con todos a la vez
function selMenu(at) {
  const all = [...tsel], n = all.length, suelto = p => side.sueltos.find(s => s.ruta === p);
  const files = all.filter(p => rowOf(p)?.dataset.dir !== '1' && suelto(p)?.existe !== false); // los tachados ya no existen
  const loose = all.filter(suelto), disk = all.filter(p => !isProject(p) && suelto(p)?.existe !== false);
  const noFiles = files.length ? {} : { disabled: true, title: 'En la selección solo hay carpetas' };
  const fin = fn => () => { tsel.clear(); treeMarks(); fn(); }; // abrir: la selección ya cumplió
  openMenu(at, [{ head: `${n} elementos seleccionados` },
    [`📂  Abrir todos en pestañas (${files.length})`, fin(() => files.forEach(p => openTab(p, true))), noFiles],
    ['🗂  Abrir en grupo de pestañas nuevo…', fin(() => { files.forEach(p => openTab(p, true)); gNew(...files); }), noFiles],
    ...(loose.length ? [[`✕  Quitar de archivos sueltos (${loose.length})`, () => selUnloose(loose), { title: 'Salen de la lista; no se borra nada del disco' }]] : []),
    '-',
    ['⧉  Copiar rutas', () => copyText(all.join('\n'), `${n} rutas copiadas`), { title: 'Una por línea' }],
    ['⧉  Copiar a carpeta…', () => selMoveCopy(disk, true), disk.length ? { title: 'Elegir la carpeta; los originales se quedan' } : { disabled: true }],
    ['📁  Mover a carpeta…', () => selMoveCopy(disk, false), disk.length ? { title: 'Elegir la carpeta; nunca se sobrescribe nada' } : { disabled: true }],
    '-',
    [`🗑  Eliminar a la papelera (${disk.length})`, () => selTrash(disk), disk.length ? { danger: true, title: 'Pregunta antes; se puede recuperar desde la papelera' } : { disabled: true }]]);
}
async function selUnloose(ps) {
  if (await ask('Quitar de archivos sueltos', `¿Quitar ${ps.length} archivo${plural(ps.length)} de Sueltos? No se borra nada del disco.\n\n${listNames(ps)}`,
    ['Quitar', 'Cancelar'], { danger: true }) !== 'Quitar') return;
  await api('/api/quitar', { rutas: ps }); tsel.clear(); await loadSide();
  flash(`✕ ${ps.length} quitado${plural(ps.length)} de Sueltos`);
}
// Cierra las pestañas de lo que va a cambiar de sitio o a la papelera; false si se canceló al guardar
async function closeUnder(ps) {
  for (const t of tabs.filter(t => ps.some(p => under(t, p)))) { await closeTab(t); if (tabs.includes(t)) return false; }
  return true;
}
async function selTrash(ps) {
  if (!ps.length) return;
  if (await ask('Eliminar', `¿Enviar ${ps.length} elemento${plural(ps.length)} a la papelera de reciclaje? Las carpetas van con todo lo que contienen. Se puede recuperar desde la papelera.\n\n${listNames(ps)}`,
    ['Enviar a la papelera', 'Cancelar'], { danger: true }) !== 'Enviar a la papelera') return;
  if (!await closeUnder(ps)) return;
  const fail = [];
  for (const p of ps) await api('/api/papelera', { ruta: p }).catch(e => fail.push(p.split(/[\\/]/).pop() + ': ' + e.message)); // uno a uno: cada uno toca config.json
  if (selDir && ps.some(p => under(selDir, p))) selDir = null;
  tsel.clear(); dirCache.clear(); await loadSide();
  flash(`🗑 ${ps.length - fail.length} en la papelera`);
  if (fail.length) ask('No se pudo eliminar todo', fail.join('\n'), ['Entendido']);
}
async function selMoveCopy(ps, copy) {
  const dest = await pickFolder(ps[0].replace(/[\\/][^\\/]+$/, '')); if (!dest) return;
  const was = copy ? [] : tabs.filter(t => ps.some(p => under(t, p))); // se cierran y se reabren en su sitio nuevo
  if (!copy && !await closeUnder(ps)) return;
  let r;
  try { r = await api(copy ? '/api/copiar' : '/api/mover', { rutas: ps, destino: dest }); }
  catch (e) { return ask(copy ? 'No se pudo copiar' : 'No se pudo mover', e.message, ['Entendido']); }
  tsel.clear(); dirCache.clear(); await loadSide();
  for (const t of was) {
    const p = ps.find(p => under(t, p)), to = pjoin(dest, p.split(/[\\/]/).pop());
    openTab(r.hechos.includes(to) ? to + t.slice(p.length) : t, true); // lo saltado sigue donde estaba
  }
  flash(`✓ ${r.hechos.length} ${copy ? 'copiado' : 'movido'}${plural(r.hechos.length)} a «${dest.split(/[\\/]/).filter(Boolean).pop()}»`);
  if (r.saltados.length) ask(copy ? 'Copiar a carpeta' : 'Mover a carpeta', `Se ${r.saltados.length === 1 ? 'saltó 1' : `saltaron ${r.saltados.length}`}: en el destino ya hay uno con ese nombre, o es la carpeta de un proyecto.\n\n${r.saltados.map(s => '• ' + s).join('\n')}`, ['Entendido']);
}
SS.tabIndex = 0;
SS.onfocus = SS.onblur = () => treeMarks();
SS.addEventListener('keydown', async e => {
  if (e.target !== SS || document.body.matches('.vsearch, .vgit') || e.altKey || e.metaKey) return;
  if (e.ctrlKey) { if (!e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); treeFilterOpen(); } return; }
  const rows = treeRows(); if (!rows.length) return;
  const i = rows.findIndex(n => n.dataset.path === kcur), el = rows[i], isDir = el?.dataset.dir === '1';
  const go = j => {
    const n = rows[Math.max(0, Math.min(rows.length - 1, j))];
    if (e.shiftKey) { tanchor ??= kcur; treeSelect(n, 'tramo'); } // Shift+↑↓ (Inicio, Fin, AvPág…): amplía el tramo
    else { tsel.clear(); tanchor = kcur = n.dataset.path; treeMarks(); }
    n.scrollIntoView({ block: 'nearest' });
  };
  const page = Math.max(1, Math.floor(SS.clientHeight / (rows[0].offsetHeight || 24)) - 1);
  const keys = {
    ArrowDown: () => go(i < 0 ? 0 : i + 1), ArrowUp: () => go(i < 0 ? 0 : i - 1),
    Home: () => go(0), End: () => go(rows.length - 1), PageDown: () => go(i + page), PageUp: () => go(i - page),
    ArrowRight: () => !el ? go(0) : !isDir ? 0 : !el.classList.contains('open') ? toggle(el)
      : kidsOf(el)?.contains(rows[i + 1]) && go(i + 1), // abierta: al primer hijo (si tiene)
    ArrowLeft: () => {
      if (!el) return go(0);
      if (isDir && el.classList.contains('open')) return toggle(el);
      let up = el.closest('.kids')?.previousElementSibling; if (up?.classList.contains('badges')) up = up.previousElementSibling;
      if (up?.classList.contains('node')) go(rows.indexOf(up));
    },
    Enter: () => el && (isDir ? toggle(el) : openTab(el.dataset.path, true)),
    F2: () => el && renameInline(el),
    Delete: async () => {
      if (tsel.size > 1) { await selTrash([...tsel].filter(p => !isProject(p) && !rowOf(p)?.classList.contains('missing'))); return SS.focus(); }
      if (!el || isProject(el.dataset.path)) return;
      await trashPath(el.dataset.path, isDir);
      const r = treeRows(); kcur = r[Math.min(i, r.length - 1)]?.dataset.path; treeMarks(); SS.focus();
    },
    Escape: () => { typed = ''; tsel.clear(); treeMarks(); },
  };
  if (keys[e.key]) { e.preventDefault(); e.stopPropagation(); return keys[e.key](); }
  if (e.key.length !== 1 || (e.key === ' ' && !typed)) return;
  // escribir para saltar: «sca» → la siguiente fila cuyo nombre empieza así (sin tildes ni mayúsculas)
  e.preventDefault(); e.stopPropagation();
  typed = (Date.now() - typedAt < 800 ? typed : '') + e.key; typedAt = Date.now();
  const want = fold(typed), from = typed.length === 1 ? i + 1 : Math.max(i, 0);
  for (let k = 0; k < rows.length; k++) {
    const n = rows[(from + k) % rows.length];
    if (fold(n.querySelector('.n').textContent).startsWith(want)) return go(rows.indexOf(n));
  }
});
// F2: el nombre se escribe en la misma fila (Enter guarda, Esc cancela; clic fuera guarda si cambió). Las pestañas
// abiertas de lo renombrado se cierran (si hay cambios sin guardar, pregunta) y se reabren con la ruta nueva.
// La carpeta de un proyecto no se renombra en el disco: se cambia su nombre en DeskLens.
async function renameInline(el) {
  const path = el.dataset.path;
  if (isProject(path)) return renameProject(path);
  const old = path.split(/[\\/]/).pop(), n = el.querySelector('.n');
  const input = Object.assign(document.createElement('input'), { value: old, spellcheck: false, className: 'rnin' });
  n.replaceWith(input); input.focus();
  const dot = el.dataset.dir ? -1 : old.lastIndexOf('.'); input.setSelectionRange(0, dot > 0 ? dot : old.length); // sin la extensión
  let done = false;
  const back = () => { input.replaceWith(n); SS.focus(); };
  const finish = async ok => {
    if (done) return; done = true;
    const nombre = input.value.trim();
    if (!ok || !nombre || nombre === old) return back();
    const r = await renameOnDisk(path, nombre);
    if (!r) return back();
    kcur = r; SS.focus();
  };
  input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finish(e.key === 'Enter'); } };
  input.onblur = () => finish(true);
}
// Renombra un archivo o carpeta en el disco (F2 del árbol y Ctrl+F2 de la pestaña). Sus pestañas abiertas se cierran
// (si hay cambios sin guardar, pregunta) y se reabren con la ruta nueva. Devuelve la ruta nueva, o null si no se hizo.
async function renameOnDisk(path, nombre) {
  const old = path.split(/[\\/]/).pop(), open = tabs.filter(t => under(t, path)), was = cur;
  for (const t of open) { await closeTab(t); if (tabs.includes(t)) return null; } // canceló al guardar
  let r;
  try { r = (await api('/api/renombrar', { ruta: path, nombre })).ruta; }
  catch (err) { for (const t of open) openTab(t, true); ask('No se pudo renombrar', err.message, ['Entendido']); return null; }
  const to = t => r + t.slice(path.length); // la misma ruta, con el nombre nuevo
  for (const [k, v] of [...tree]) if (under(k, path)) { tree.delete(k); tree.set(to(k), v); } // sus carpetas abiertas siguen abiertas
  if (selDir && under(selDir, path)) selDir = to(selDir);
  dirCache.clear(); await loadSide();
  for (const t of [...open.filter(t => t !== was), ...open.filter(t => t === was)]) openTab(to(t), true); // la que veías, al final
  flash(`✓ «${old}» ahora se llama «${nombre}»`);
  dispatchEvent(new CustomEvent('desklens:renombrado', { detail: { de: path, a: r } })); // p. ej. el árbol del organizador
  return r;
}
// ✎ Cambiar nombre de una pestaña (clic derecho o Ctrl+F2): se escribe en la propia pestaña. «nuevo N» sin guardar solo
// cambia de nombre en DeskLens (pestaña, migas, colores por la extensión, recuperación y «Guardar»); un archivo guardado
// se renombra en el disco. Las web no tienen nombre propio.
function renameTab(p) {
  if (isWeb(p)) return;
  const el = [...$('#tabs').querySelectorAll('.tab')].find(t => t.dataset.path === p); if (!el) return;
  const span = el.firstChild, old = tabName(p);
  const input = Object.assign(document.createElement('input'), { value: old, spellcheck: false, className: 'tabren' });
  span.replaceWith(input); el.draggable = false; input.focus();
  const dot = old.lastIndexOf('.'); input.setSelectionRange(0, dot > 0 ? dot : old.length); // sin la extensión
  let done = false;
  const finish = async ok => {
    if (done) return; done = true;
    const nombre = input.value.trim();
    if (!ok || !nombre || nombre === old) return renderTabs();
    if (!isUntitled(p)) return renameOnDisk(p, nombre).then(r => r || renderTabs());
    if (/[\\/:*?"<>|]/.test(nombre)) { renderTabs(); return ask('Nombre no válido', 'No puede llevar \\ / : * ? " < > |', ['Entendido']); }
    const ed = edits.get(p); ed.f.nombre = nombre; backupNow(p); // la recuperación guarda el nombre (titulo)
    if (p !== cur) return renderTabs();
    // la que se ve: se vuelve a dibujar (colores según la extensión nueva) sin perder ↶ ni el cursor
    const h = editorCM?.getHistory(), c = editorCM?.getCursor();
    await render();
    if (h && editorCM) { editorCM.setHistory(h); editorCM.setCursor(c); editorCM.focus(); }
  };
  // preventDefault: el Enter que confirma no debe llegar al editor (se enfoca al volver a dibujar y metía un salto de línea)
  input.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); finish(e.key === 'Enter'); } };
  input.onclick = e => e.stopPropagation();
  input.onblur = () => finish(true);
}
addEventListener('keydown', e => { // Ctrl+F2: cambiar el nombre de la pestaña que se ve
  if (e.ctrlKey && !e.altKey && !e.shiftKey && e.key === 'F2' && cur && !modalOpen()) { e.preventDefault(); e.stopPropagation(); renameTab(cur); }
}, true);

// ---------- Ctrl+F en el árbol: filtrar por nombre, también dentro de carpetas cerradas ----------
// La lista sale del disco (/api/arbol/filtro) y se dibuja aparte (#tfilt) con sus carpetas abiertas; el árbol normal
// no se toca y vuelve tal cual al cerrar el filtro (Esc).
let tfTimer, tfSeq = 0;
const plainW = s => fold(s).match(/[a-z0-9]+/g) || [];
function treeFilterOpen() {
  if (document.body.matches('.vsearch, .vgit')) return;
  $('#tfbox').hidden = false; const q = $('#tfq'); q.focus(); q.select();
}
function treeFilterClose() {
  $('#tfq').value = ''; $('#tfx').hidden = true; $('#tfbox').hidden = true; $('#tfn').textContent = '';
  document.body.classList.remove('tfilt'); $('#tfilt').innerHTML = ''; SS.focus(); treeMarks();
}
async function treeFilterRun() {
  const q = $('#tfq').value.trim(), seq = ++tfSeq, F = $('#tfilt'), N = $('#tfn');
  if (!q) { document.body.classList.remove('tfilt'); F.innerHTML = ''; N.textContent = ''; return treeMarks(); }
  N.textContent = 'Buscando…';
  let r;
  try { r = await api('/api/arbol/filtro?q=' + encodeURIComponent(q) + '&raices=' + encodeURIComponent(side.proyectos.map(p => p.ruta).join('|'))); }
  catch (e) { N.textContent = '⚠️ ' + e.message; return; }
  if (seq !== tfSeq) return; // ya se escribió otra cosa
  const words = plainW(q), loose = side.sueltos.filter(s => { const p = plainW(s.nombre).join(' '); return words.every(w => p.includes(w)); });
  const box = document.createElement('div');
  for (const p of side.proyectos) {
    const mine = r.items.filter(x => x.raiz === p.ruta); if (!mine.length) continue;
    const root = { ruta: p.ruta, kids: new Map() };
    for (const x of mine) { // cada resultado cuelga de sus carpetas (que se ven abiertas)
      let n = root;
      for (const part of x.ruta.slice(p.ruta.replace(/[\\/]$/, '').length + 1).split(/[\\/]/)) {
        if (!n.kids.has(part)) n.kids.set(part, { nombre: part, ruta: pjoin(n.ruta, part), dir: true, kids: new Map() });
        n = n.kids.get(part);
      }
      Object.assign(n, { dir: x.dir, git: x.git, hit: true });
    }
    const draw = (n, into) => {
      for (const c of sortItems([...n.kids.values()], n.ruta)) {
        const el = nodeEl(c.nombre, c.ruta, c.dir, undefined, c.git); if (c.hit) el.classList.add('hit');
        into.append(el);
        if (c.dir && c.kids.size) { el.classList.add('open'); const k = Object.assign(document.createElement('div'), { className: 'kids' }); into.append(k); draw(c, k); }
      }
    };
    const pr = document.createElement('div'); pr.className = 'proj';
    const top = nodeEl(p.nombre, p.ruta, true); top.classList.add('open');
    const k = Object.assign(document.createElement('div'), { className: 'kids' });
    pr.append(top, k); draw(root, k); box.append(pr);
  }
  if (loose.length) {
    box.append(Object.assign(document.createElement('h2'), { textContent: '📌 Sueltos' }));
    for (const s of loose) { const el = nodeEl(s.nombre, s.ruta, false, undefined, s.git); el.classList.add('hit'); box.append(el); }
  }
  const total = r.items.length + loose.length;
  N.textContent = !total ? 'Nada con ese nombre' : `${total}${r.mas ? '+' : ''} resultado${total === 1 ? '' : 's'}` + (r.mas ? ' · hay más: escribe algo más concreto' : '') + ' · Esc: cerrar';
  F.replaceChildren(...box.childNodes); document.body.classList.add('tfilt'); markActive();
}
$('#tfq').oninput = () => { $('#tfx').hidden = !$('#tfq').value; clearTimeout(tfTimer); tfTimer = setTimeout(treeFilterRun, 150); };
$('#tfx').onclick = () => { const q = $('#tfq'); q.value = ''; q.oninput(); q.focus(); }; // ✕: vacía el campo y vuelve el árbol entero
$('#tfq').onkeydown = e => {
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); treeFilterClose(); }
  if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); SS.focus(); kcur = treeRows()[0]?.dataset.path; treeMarks(); } // a la lista, con el teclado
};
// Carpetas compactas (⚙ Ajustes): una carpeta con una sola subcarpeta (y ningún archivo) se dibuja junto a ella,
// «a / b / c», como en VS Code. La fila es la carpeta más honda; data-chain guarda las de en medio.
async function compactChain(i) {
  const names = [i.nombre], chain = [i.ruta];
  while (i.n?.[0] === 1 && i.n[1] === 0 && names.length < 8) {
    const sub = (await api('/api/dir?ruta=' + encodeURIComponent(i.ruta)).catch(() => []))[0];
    if (!sub?.dir) break;
    i = sub; names.push(i.nombre); chain.push(i.ruta);
  }
  return { ...i, nombre: names.join(' / '), chain };
}

// (i) y clic derecho: acciones del archivo o carpeta; las de copiar dicen en el título qué se copia
function relPath(path) { // al proyecto, o el nombre si es suelto
  const p = side.proyectos.find(x => under(path, x.ruta));
  return p ? path.slice(p.ruta.replace(/[\\/]$/, '').length + 1) : path.split(/[\\/]/).pop();
}
// Menú del clic derecho (árbol, pestañas, Git), agrupado en submenús ▸. git: estado conocido (árbol) o null si no se
// sabe (se mira en el árbol si está a la vista); extra: opciones de la pestaña; quitar: ruta con la que está en la lista de
// DeskLens (proyecto o suelto) → «Quitar de DeskLens».
// ctx: el mismo menú en otro módulo. modulo ('barra' por defecto, 'proyecto' en el árbol del organizador; queda en
// #menu[data-modulo] para distinguirlos), info / abrir (sustituyen a ⓘ y a Abrir), raiz (no se elimina; en la barra
// es la carpeta de un proyecto) y fin (opciones propias del módulo, al final). En 'proyecto' no salen lo que solo vale
// en la barra: ＋ Nuevo (escribe en el árbol de la barra), ⇅ Ordenar, Abrir como proyecto, ✎ Nombre y Quitar de DeskLens.
// Archivos: ctx.medio (antes de ⇆ Comparar; la pestaña pone ahí 🗂 Pestaña ▸ y ▣ Grupo ▸) y ctx.cierre (al final, antes de Eliminar).
function nodeMenu(anchor, path, isDir, git, extra = [], quitar = null, ctx = {}) {
  const modulo = ctx.modulo || 'barra', barra = modulo === 'barra';
  const abrirMenu = items => { openMenu(anchor, items); const m = document.getElementById('menu'); if (m) m.dataset.modulo = modulo; };
  const fin = ctx.fin?.length ? ['-', ...ctx.fin] : [];
  const name = path.split(/[\\/]/).pop() || path, rel = relPath(path);
  const g = git ?? document.querySelector(`aside .node[data-path="${CSS.escape(path)}"] .gd`)?.dataset.g ?? null;
  const raiz = ctx.raiz ?? (isDir && side.proyectos.some(p => p.ruta === path));
  if (!barra) quitar = null;
  const copiar = ['⧉  Copiar', null, { sub: [['Nombre', () => copyText(name, 'Nombre copiado'), { title: name }],
    ['Ruta', () => copyText(path, 'Ruta copiada'), { title: path }],
    ['Ruta relativa', () => copyText(rel, 'Ruta relativa copiada'), { title: rel }]] }];
  const mostrar = ['📁  Mostrar en carpeta', () => api('/api/mostrar', { ruta: path }).catch(e => ask('Mostrar en carpeta', e.message, ['Entendido'])), { title: 'Abrir el explorador de archivos con ' + (isDir ? 'la carpeta' : 'el archivo') + ' marcado' }];
  const info = ['ⓘ  Información…', ctx.info || (() => infoDialog(path))];
  const fuera = [];
  if (quitar) fuera.push(['✕  Quitar de DeskLens', async () => await ask('Quitar de DeskLens', `¿Quitar «${name}» de DeskLens?\nNo se borra nada del disco.`, ['Quitar', 'Cancelar'], { danger: true }) === 'Quitar' && api('/api/quitar', { ruta: quitar }).then(loadSide), { danger: true, title: 'Sale de la lista de DeskLens; no se borra nada del disco' }]);
  if (!raiz) fuera.push(['🗑  Eliminar (a la papelera)', () => trashPath(path, isDir), { danger: true, title: 'Enviar a la papelera de reciclaje: se puede recuperar desde allí' }]);
  if (isDir) {
    const o = sortOf(path), proy = side.proyectos.find(p => under(path, p.ruta));
    const setSort = m => { const all = sortMap(); all[proy.ruta] = m; LS('desklens.orden', JSON.stringify(all)); loadSide(); };
    const orden = proy && barra ? [['⇅  Ordenar', null, { sub: [{ head: 'Carpetas primero' },
      sortRow('Alfabético', 'alfa', o, setSort, 'asc', [['asc', '↑', 'Ascendente: de la A a la Z'], ['desc', '↓', 'Descendente: de la Z a la A']]),
      sortRow('Fecha modificación', 'fecha', o, setSort, 'desc', [['asc', '↑', 'Ascendente: lo más antiguo primero'], ['desc', '↓', 'Descendente: lo más reciente primero']])] }]] : [];
    const comoProy = barra && raiz && window.orgComoProyecto ? [[window.orgDentro?.(path) ? '🗂  Ir al proyecto' : '🗂  Abrir como proyecto', () => window.orgComoProyecto(path),
      { title: 'La carpeta entera pasa a ser un proyecto del organizador (o, si ya lo es, se abre)' }]] : [];
    return abrirMenu([{ head: name }, ...comoProy, info, '-',
      ...(barra ? [['＋  Nuevo', null, { sub: [['Archivo aquí', () => newInline('archivo', path)], ['Carpeta aquí', () => newInline('carpeta', path)]] }]] : []),
      copiar, ...orden, '-', mostrar, ['＞  Terminal aquí', () => openTerminal(path)],
      ...(barra && raiz ? [['✎  Nombre en DeskLens…', () => renameProject(path), { title: 'Cómo se ve este proyecto en DeskLens; la carpeta no cambia' }]] : []),
      ...fin, ...(fuera.length ? ['-', ...fuera] : [])]);
  }
  const otro = otherPath() && otherPath() !== path ? otherPath() : null;
  abrirMenu([{ head: g ? `${name} · ${GIT_TXT[g]}` : name }, ...extra,
    ['📄  Abrir', ctx.abrir || (() => openTab(path, true))],
    ['↗  Abrir con', null, { sub: openWithItems(path).map(([t, fn, o]) => [t.replace(/^↗\s*/, ''), fn, o]) }],
    ['✎  Editar', () => editPath(path)], info, '-', ...(ctx.medio || []),
    ['⇆  Comparar', null, { sub: [
      ['Versiones (git)…', () => compareDialog(path), g === 'sin_git' ? { disabled: true, title: 'Sin git: este archivo no está en un repositorio' } : { title: 'Ver y comparar sus commits' }],
      ['Con otro archivo…', () => comparePick(anchor, path), { title: 'Elegir otro archivo y ver sus diferencias en colores' }],
      ...(otro ? [['Con el otro lado', () => compareFiles(path, otro), { title: otro }]] : [])] }],
    ['📎  Adjuntar al chat', () => { setIA(true); dropPath(path); }, { title: 'Lo mismo que arrastrarlo al panel de IA' }],
    ['🖨  Imprimir…', () => printDialog(path), canPrint(path) ? { key: 'Ctrl+P' } : { disabled: true, title: 'Audio, vídeo y fuentes no se imprimen' }],
    '-', copiar, mostrar, ...fin, '-', ...(ctx.cierre || []), ...fuera]);
}
// Nombre de un proyecto en DeskLens (útil con dos carpetas que se llaman igual); vacío: el de la carpeta
async function renameProject(path) {
  const p = side.proyectos.find(x => x.ruta === path);
  const n = await ask('Nombre en DeskLens', `Cómo quieres ver «${p.carpeta}» en DeskLens (la carpeta no cambia).\nDéjalo vacío para usar el de la carpeta.\n${path}`,
    ['Guardar', 'Cancelar'], { input: p.nombre === p.carpeta ? '' : p.nombre });
  if (n == null) return;
  try { await api('/api/nombre_proyecto', { ruta: path, nombre: n }); } catch (e) { return ask('Nombre en DeskLens', e.message, ['Entendido']); }
  await loadSide(); render(); if (gitOn()) gitDraw();
}
// Nombre de un proyecto tal como se ve (nombre propio, y la carpeta que lo distingue si hay otro igual)
const projLabel = ruta => { const p = side?.proyectos?.find(x => x.ruta === ruta); return p ? p.nombre + (p.lugar ? ` · ${p.lugar}` : '') : ruta?.split(/[\\/]/).pop(); };
// ↗ Abrir con el programa que Windows tenga para ese tipo, o elegir otro en la ventana «Abrir con» de Windows
function openWithItems(path) {
  const run = modo => api('/api/abrir_con', { ruta: path, modo }).catch(e => ask('Abrir con', e.message, ['Entendido']));
  return [['↗  Abrir con el programa de Windows', () => run('windows'), { title: 'El programa que Windows usa para este tipo de archivo (Word, Excel, Bloc de notas…)' }],
    ['↗  Abrir con…', () => run('elegir'), { title: 'Elegir el programa en la ventana «Abrir con» de Windows' }]];
}
// «Eliminar»: pregunta, cierra sus pestañas (si hay cambios sin guardar, pregunta antes) y lo envía a la papelera.
async function trashPath(path, isDir) {
  const name = path.split(/[\\/]/).pop();
  if (await ask('Eliminar', `¿Enviar «${name}» a la papelera de reciclaje?` + (isDir ? ' Va la carpeta con todo lo que contiene.' : '') +
    ' Se puede recuperar desde la papelera.', ['Enviar a la papelera', 'Cancelar'], { danger: true }) !== 'Enviar a la papelera') return;
  for (const t of tabs.filter(t => under(t, path))) { await closeTab(t); if (tabs.includes(t)) return; } // canceló al guardar
  try { await api('/api/papelera', { ruta: path }); } catch (e) { return ask('No se pudo eliminar', e.message, ['Entendido']); }
  if (selDir && under(selDir, path)) selDir = null;
  dirCache.clear(); // sin lo borrado, ni un instante
  await loadSide(); flash(`🗑 «${name}» está en la papelera`);
}
