// ---------- nuevo archivo / nueva carpeta (en la carpeta elegida, o la del archivo abierto, o el primer proyecto) ----------
let selDir = null;
const targetDir = () => selDir || (cur && !isVirtual(cur) ? cur.replace(/[\\/][^\\/]*$/, '') : null) || side.proyectos[0]?.ruta || null;
// «Nuevo archivo / Nueva carpeta» escrito dentro del propio árbol, en la carpeta elegida: Enter crea,
// Esc cancela. Si el nombre ya existe, avisa y deja corregirlo.
async function newInline(type, dir = targetDir()) {
  if (!dir) return ask('Nuevo', 'Añade primero un proyecto: lo nuevo se crea dentro de él.', ['Entendido']);
  if (document.body.classList.contains('noside')) toggleSide();
  if (document.body.classList.contains('tfilt')) treeFilterClose(); // lo nuevo se escribe en el árbol normal
  document.body.classList.remove('vsearch', 'vgit'); LS('desklens.vista', '');
  tree.set(dir, true); await loadSide();
  const all = [...document.querySelectorAll('#projects .node')];
  const node = all.find(n => n.dataset.path === dir) || all.find(n => n.dataset.chain?.split('|').includes(dir)); // carpeta compacta
  const kids = node && kidsOf(node);
  if (!kids) return ask('Nuevo', 'Esa carpeta no está dentro de un proyecto de DeskLens.', ['Entendido']);
  const row = document.createElement('div'); row.className = 'node newrow';
  const def = type === 'archivo' ? 'nuevo' : 'nueva carpeta';
  const input = Object.assign(document.createElement('input'), { value: def, spellcheck: false });
  row.append(Object.assign(document.createElement('span'), { className: 'chev', textContent: type === 'archivo' ? '+' : '›' }), input);
  const sel = [...kids.children].find(n => n.dataset.path === cur); // el archivo elegido: lo nuevo aparece justo encima
  sel ? sel.before(row) : kids.prepend(row); row.scrollIntoView({ block: 'nearest' });
  input.focus(); input.select();
  let done = false;
  const finish = async ok => {
    if (done) return; done = true;
    const nombre = input.value.trim(); row.remove();
    if (!ok || !nombre) return;
    try {
      if (type === 'carpeta') {
        const r = await api('/api/carpeta', { carpeta: dir, nombre });
        selDir = r.ruta; tree.set(r.ruta, true); dirCache.clear(); await loadSide(); return;
      }
      const html = /\.docx$/i.test(nombre) ? '<p></p>' : undefined;
      const r = await api('/api/crear', { carpeta: dir, nombre, texto: '', html }); dirCache.clear();
      await loadSide();
      const f = await api('/api/abrir?ruta=' + encodeURIComponent(r.ruta));
      openTab(r.ruta, true);
      if (f.texto !== null && !f.truncado) startEdit(r.ruta, f); // texto: directo a edición
    } catch (e) { ask('No se pudo crear', e.message, ['Entendido']); }
  };
  input.onkeydown = e => { if (e.key === 'Enter') finish(true); if (e.key === 'Escape') finish(false); };
  input.onblur = () => finish(input.value.trim() !== def); // clic fuera sin cambiar el nombre: no se crea nada
}
// El archivo de la pestaña actual siempre a la vista: despliega sus carpetas y se desplaza hasta él
async function reveal(path) {
  if (!path || isVirtual(path) || AJ.revelar_en_arbol === false || document.body.matches('.vsearch, .vgit')) return;
  const low = path.toLowerCase();
  const p = side.proyectos.find(x => under(low, x.ruta));
  if (p) {
    let acc = p.ruta.replace(/[\\/]$/, ''), changed = false;
    const dirs = [p.ruta, ...path.slice(acc.length).split(/[\\/]/).filter(Boolean).slice(0, -1).map(x => acc = pjoin(acc, x))];
    for (const d of dirs) if (!tree.get(d)) { tree.set(d, true); changed = true; }
    if (changed) await loadSide();
  }
  [...document.querySelectorAll('aside .node')].find(n => n.dataset.path === path)?.scrollIntoView({ block: 'nearest' });
}

// ---------- buscador de la barra lateral (índice: nombre y contenido) ----------
let sideTimer = 0;
const pdfPage = new Map(); // ruta → página a la que saltar al abrir (resultado de búsqueda en un PDF)
$('#sideQ').oninput = () => { const b = $('#stog .sborrar'); if (b) b.hidden = !$('#sideQ').value; clearTimeout(sideTimer); sideTimer = setTimeout(sideSearch, 250); };
// Aa · 📄 nombre · ≡ contenido (se recuerdan; nombre y contenido nunca se apagan los dos a la vez)
const sopt = (() => { try { return { nombre: true, contenido: true, exacto: false, ...JSON.parse(localStorage.getItem('desklens.buscar')) }; } catch { return { nombre: true, contenido: true, exacto: false }; } })();
// Botones Aa (exacto), 📄 nombre y ≡ contenido del buscador lateral; nombre y contenido nunca quedan los dos apagados.
function drawSearchToggles() {
  const T = $('#stog'); T.innerHTML = '';
  const tog = (key, label, title, other) => {
    const b = button(label, () => {
      sopt[key] = !sopt[key];
      if (other && !sopt[key] && !sopt[other]) sopt[other] = true;
      try { localStorage.setItem('desklens.buscar', JSON.stringify(sopt)); } catch {}
      drawSearchToggles(); sideSearch();
    });
    b.className = sopt[key] ? 'on' : ''; b.title = title + (sopt[key] ? ' (activado)' : ' (desactivado)');
    b.setAttribute('aria-pressed', sopt[key]);
    return b;
  };
  const borrar = button('✕', () => { $('#sideQ').value = ''; sideSearch(); $('#sideQ').focus(); });
  borrar.title = 'Borrar lo escrito (Esc)'; borrar.className = 'sborrar'; borrar.hidden = !$('#sideQ').value;
  T.append(borrar, tog('exacto', 'Aa', 'Mayúsculas y tildes exactas'),
    Object.assign(tog('nombre', '', 'Buscar en el nombre del archivo', 'contenido'), { innerHTML: svg('file') }),
    Object.assign(tog('contenido', '', 'Buscar dentro de los archivos', 'nombre'), { innerHTML: svg('lines') }));
  $('#sideQ').placeholder = sopt.nombre && sopt.contenido ? 'Buscar…' : sopt.nombre ? 'Nombre…' : 'Contenido…';
  $('#sideQ').title = 'Cómo se busca dentro de los archivos:\n'
    + '• palabra de Dios → esa frase seguida, aunque esté incompleta por los extremos: «bra de Dios» encuentra «palabra de Dios»\n'
    + '• "bra de Dios" "brazos" → varias frases, cada una entre comillas: salen solo los archivos que tienen TODAS\n'
    + '• una sola palabra → esa palabra o las que empiezan así («salv» → salvación)\n'
    + 'Los nombres de archivo: todas las palabras, en cualquier orden. Sin mayúsculas ni tildes, salvo con Aa.\n'
    + 'Esc o ✕: borrar.';
}
// «En:» dónde busca: en todos los proyectos, en los marcados o en el del archivo abierto (se recuerda).
const sscope = (() => { try { return { modo: 'todos', lista: [], ...JSON.parse(LS('desklens.buscar.en') || '{}') }; } catch { return { modo: 'todos', lista: [] }; } })();
const scopeAll = () => [...(side?.proyectos || []).map(p => [p.ruta, p.nombre + (p.lugar ? ` · ${p.lugar}` : '')]), ['sueltos', 'Archivos sueltos']];
const scopeName = r => scopeAll().find(a => a[0] === r)?.[1] || r;
// Raíces que se envían al servidor; null = en todo. Un proyecto quitado de DeskLens deja de contar.
// [] = ninguno marcado (con «Todo» se puede quitar todo; no se busca hasta marcar alguno)
function scopeRoots() {
  if (sscope.modo === 'actual') return !cur || isVirtual(cur) ? null : [side?.proyectos.find(p => under(cur, p.ruta))?.ruta || 'sueltos'];
  if (sscope.modo === 'ninguno') return [];
  const ok = sscope.lista.filter(r => scopeAll().some(a => a[0] === r));
  return sscope.modo === 'lista' && ok.length ? ok : null;
}
const proyActual = () => !cur || isVirtual(cur) ? null : side?.proyectos.find(p => under(cur, p.ruta))?.ruta || 'sueltos';
function drawScope() {
  const B = $('#sScope'), r = scopeRoots();
  B.textContent = sscope.modo === 'actual' ? 'Solo ' + (r ? tabCorto(scopeName(r[0])) : 'el del archivo abierto')
    : !r ? 'Todos los proyectos' : !r.length ? 'Ningún proyecto' : r.length === 1 ? tabCorto(scopeName(r[0])) : `${r.length} proyectos`;
  B.classList.toggle('on', !!r); B.title = 'Dónde se busca: ' + (r?.length === 1 ? scopeName(r[0]) : B.textContent);
}
function setScope(modo, lista = []) {
  if (modo === 'lista' && lista.length === scopeAll().length) modo = 'todos'; // marcados todos = «Todos»
  if (modo === 'lista' && !lista.length) modo = 'ninguno';
  Object.assign(sscope, { modo, lista: modo === 'lista' ? lista : [] });
  LS('desklens.buscar.en', JSON.stringify(sscope)); drawScope(); sideSearch();
}
// Menú de «En:» (aprobado 2026-11-30): arriba «Todo» (marca o quita todos) y «Solo <proyecto del archivo abierto>»;
// debajo, una casilla por proyecto (el menú sigue abierto) con «solo» al lado. Nombres a 24 caracteres (entero en el título).
function scopeMenu(anchor) {
  const all = scopeAll(), rows = [];
  const marked = () => new Set(scopeRoots() || all.map(a => a[0]));
  const todoTxt = () => { const n = marked().size; return `${n === all.length ? '☑' : n ? '▣' : '☐'} Todo   (${n} de ${all.length})`; };
  const refresh = () => { const m = marked(); rows.forEach(([r, b]) => b.textContent = (m.has(r) ? '☑ ' : '☐ ') + tabCorto(scopeName(r))); todo.textContent = todoTxt(); };
  const items = all.map(([r]) => {
    const el = document.createElement('div'); el.className = 'vrow';
    const b = button('', () => { const m = marked(); m.has(r) ? m.delete(r) : m.add(r); setScope('lista', [...m]); refresh(); });
    b.title = scopeName(r) + ' · marcar o desmarcar';
    const solo = button('solo', () => { closeMenu(); setScope('lista', [r]); });
    solo.className = 'vexp'; solo.title = 'Buscar solo aquí';
    el.append(b, solo); rows.push([r, b]);
    return { el, btn: b };
  });
  const tEl = document.createElement('div'); tEl.className = 'vrow';
  const todo = button('', () => { setScope(marked().size === all.length ? 'ninguno' : 'todos'); refresh(); });
  todo.title = 'Marcar todos o quitar todos'; tEl.append(todo);
  const pa = proyActual(), soloEl = document.createElement('div'); soloEl.className = 'vrow';
  const soloB = button((sscope.modo === 'actual' ? '◉ ' : '○ ') + 'Solo ' + (pa ? tabCorto(scopeName(pa)) : 'el proyecto del archivo abierto'), () => { closeMenu(); setScope('actual'); });
  Object.assign(soloB, { disabled: !pa, title: pa ? `Solo en «${scopeName(pa)}»; sigue al archivo que tengas abierto` : 'Abre un archivo de un proyecto' });
  soloEl.append(soloB);
  openMenu(anchor, [{ el: tEl, btn: todo }, { el: soloEl, btn: soloB }, '-', ...items]);
  refresh();
}
$('#sScope').onclick = e => { e.stopPropagation(); scopeMenu(e.currentTarget); };
$('#sideQ').onkeydown = e => {
  if (e.key === 'Escape') { $('#sideQ').value = ''; sideSearch(); }
  if (e.key === 'ArrowDown') { e.preventDefault(); $('#results .sr')?.focus(); }
};
// 📁 Explorador · 🔍 Buscar · ⎇ Git; clic en la vista que ya se ve = ocultar la barra (como VS Code)
function sideView(v, keep) {
  // desde la pantalla completa de Git: ⎇ vuelve al panel (y se recuerda); otra vista solo la cierra por ahora
  if (gitFullOn()) { gitFullClose(v !== 'g'); if (v === 'g') return; }
  const B = document.body.classList, hidden = B.contains('noside'), now = B.contains('vsearch') ? 'b' : B.contains('vgit') ? 'g' : 'e';
  if (now === 'b' && (v !== 'b' || !hidden && !keep)) squitados.clear(); // se sale del buscador: vuelven los proyectos quitados
  if (!hidden && v === now && !keep) return toggleSide();
  if (hidden) toggleSide();
  B.toggle('vsearch', v === 'b'); B.toggle('vgit', v === 'g'); LS('desklens.vista', v === 'e' ? '' : v);
  if (v === 'b') { $('#sideQ').focus(); $('#sideQ').select(); if (!sres) sideSearch(); else drawResults(); } // vuelven los quitados
  else if (v === 'g') gitEnter();
  else reveal(cur);
}
// ⎇ Git como se dejó. En pantalla completa se entra directo: con el estado que ya se tenía (y se actualiza ya abierta)
// o, la primera vez, con «Cargando Git…» en su sitio. Antes se veía el panel pequeño ~1 s, hasta que llegaba el estado.
function gitEnter() {
  const full = LS('desklens.git.full') === '1';
  if (full && !gitFullOn()) {
    if (gst && gst.ruta === gitRepoPath()) gitFullOpen();
    else { $('#gitfull').innerHTML = '<p class="gc" style="padding:24px">Cargando Git…</p>'; document.body.classList.add('gitfull', 'vgit'); }
  }
  return gitLoad().then(() => full && LS('desklens.git.full') === '1' && !$('#gfGraph') && gitFullOpen()); // aún con «Cargando…»: ahora sí
}

