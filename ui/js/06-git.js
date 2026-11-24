// ---------- vista Git: cambios, preparar (+), quitar (−), descartar (↶), commit, ramas, pull, push y merge ----------
// El servidor hace el trabajo (git_action); pull, push, fetch y merge salen en la consola con su salida en vivo.
let gst = null, gbusy = false; // último estado del repositorio que se ve · una acción en curso
const gfold = new Set(); // secciones plegadas
const gitOn = () => document.body.classList.contains('vgit') && (!document.body.classList.contains('noside') || gitFullOn());
// Repositorio que se ve: el elegido (se recuerda), el proyecto del archivo abierto o el primero
function gitRepoPath() {
  const ps = side?.proyectos || [], saved = LS('desklens.git.repo');
  return (ps.find(p => p.ruta === saved) || ps.find(p => cur && under(cur, p.ruta)) || ps[0])?.ruta || null;
}
async function gitLoad() {
  const ruta = gitRepoPath();
  $('#gRepo').textContent = ruta ? '▾ ' + projLabel(ruta) : 'Añade un proyecto';
  if (!ruta) { gst = null; return gitDraw(); }
  try { gst = await api('/api/git/estado?ruta=' + encodeURIComponent(ruta)); gst.ruta = ruta; }
  catch (e) { gst = { error: e.message, ruta }; }
  gitDraw();
}
const GST_TXT = { M: 'Modificado', A: 'Añadido', D: 'Borrado', R: 'Renombrado', C: 'Copiado', U: 'Nuevo, sin seguimiento', T: 'Cambió de tipo', '!': 'En conflicto' };
// Dibuja rama, ↓↑ y las listas Conflictos · Preparados · Cambios; cada fila y cada título llevan sus botones
function gitDraw() {
  const L = $('#glist'), ok = gst && !gst.error;
  for (const id of ['#gBranch', '#gCommit', '#gMsg', '#gSyncBtn']) $(id).disabled = !ok;
  $('#gBranch').textContent = ok ? '⎇ ' + gst.rama + ' ▾' : '⎇';
  gitSyncDraw(ok);
  L.innerHTML = '';
  if (!gst) return;
  if (gst.error) {
    L.innerHTML = `<p class="gnote">${esc(gst.error)}.<br>Elige otro proyecto arriba${gst.ruta && /repositorio git/.test(gst.error) ? ' o empieza a usar git aquí.' : '.'}</p>`;
    if (gst.ruta && /repositorio git/.test(gst.error)) L.append(Object.assign(button('🌱 Empezar a usar git aquí…', () => gitFullOpen()), { className: 'gsetbtn' }));
    if (gitFullOn()) gitFullDraw(); // si no, la pantalla completa se quedaba con el proyecto anterior
    return;
  }
  gst.stashes ||= []; // servidor anterior a esta función: sin cambios guardados que mostrar
  if (gst.stashes.length && !gitFullOn()) L.insertAdjacentHTML('beforeend', `<p class="gnote">📦 ${gst.stashes.length} cambio${gst.stashes.length === 1 ? '' : 's'} guardado${gst.stashes.length === 1 ? '' : 's'} aparte: ⎇ ▾ › «Recuperar cambios guardados».</p>`); // en pantalla completa ya están en «Guardados aparte»
  if (gst.fusionando) L.append(gitMergeBanner());
  if (gfRecover && gfRecover.ruta !== gst.ruta && gfRecover.ruta) gfRecover = null; // otro proyecto
  if (gfRecover) { gfRecover.ruta ||= gst.ruta; if (gst.conflictos.length) L.append(gitRecoverBanner()); else setTimeout(gitRecoverDone); }
  const sec = (key, title, list, acts) => {
    if (!list.length && key !== 'cambios') return;
    const S = document.createElement('div'); S.className = 'gsec' + (gfold.has(key) ? ' fold' : '');
    const h = document.createElement('div'); h.className = 'node';
    h.innerHTML = `<span class="chev">›</span><span class="n"></span><span class="gact"></span><span class="cnt">${list.length}</span>`;
    h.querySelector('.n').textContent = title;
    if (list.length) for (const [t, tip, fn, all] of acts) h.querySelector('.gact').append(Object.assign(button(all || t, e => { e.stopPropagation(); fn(list); }), { title: tip + ' (todos)' }));
    h.onclick = () => { S.classList.toggle('fold'); gfold.has(key) ? gfold.delete(key) : gfold.add(key); };
    const K = document.createElement('div'); K.className = 'gitems';
    for (const f of list) {
      const r = document.createElement('div'); r.className = 'node grow'; r.title = f.ruta + '\n' + (GST_TXT[f.estado] || f.estado);
      const name = f.rel.split('/').pop(), dir = f.rel.slice(0, -name.length - 1);
      r.innerHTML = `<span class="gst" data-s="${esc(f.estado)}">${esc(f.estado)}</span><div class="rb"><span class="n"></span>${dir ? `<small>${esc(dir)}</small>` : ''}</div><span class="gact"></span>`;
      r.querySelector('.n').textContent = name;
      for (const [t, tip, fn] of acts) r.querySelector('.gact').append(Object.assign(button(t, e => { e.stopPropagation(); fn([f]); }), { title: tip }));
      // modificado o borrado: último commit ↔ disco en el comparador; nuevo o en conflicto: se abre el archivo
      r.onclick = () => ['U', 'A', '!'].includes(f.estado) ? openTab(f.ruta, true) : compareDialog(f.ruta);
      r.oncontextmenu = e => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY }, [{ head: `${name} · ${GST_TXT[f.estado] || f.estado}` },
        ['📄  Abrir', () => openTab(f.ruta, true)],
        ...(['U', 'A', '!'].includes(f.estado) ? [] : [['⇆  Comparar versiones (git)…', () => compareDialog(f.ruta)]]),
        '-', ['📦  Apartar este archivo…', () => gitStashDialog(f.rel), { title: 'Guardarlo aparte (git stash) y quitarlo de tus cambios; los demás siguen' }]]); };
      K.append(r);
    }
    if (!list.length) K.innerHTML = '<p class="gnote" style="margin:4px 14px">Sin cambios.</p>';
    S.append(h, K); L.append(S);
  };
  sec('conflictos', '⚠ Conflictos', gst.conflictos, [['+', 'Marcar como resuelto (preparar)', fs => gitDo('preparar', fs), '＋ Todos']]);
  sec('preparados', '✓ Preparados', gst.preparados, [['−', 'Quitar de preparados', fs => gitDo('quitar', fs), '− Todos']]);
  sec('cambios', '✎ Cambios', gst.cambios, [['↶', 'Descartar los cambios', gitDiscard], ['+', 'Preparar para el commit', fs => gitDo('preparar', fs), '＋ Todos']]);
  { const n = gst.preparados.length, all = gst.cambios.length + gst.conflictos.length; // el botón dice qué hará
    $('#gCommit').textContent = n ? `✓ Commit de ${n} archivo${n === 1 ? '' : 's'} en «${gst.rama}»` : all ? `✓ Commit de todo (${all}) en «${gst.rama}»` : '✓ Commit'; }
  if (gitFullOn()) gitFullDraw();
}
// Botón Sincronizar: «⟳ Sincronizar ↓2 ↑13» en color si hay algo pendiente, «⇡ Publicar rama» si no tiene remota,
// «✓ Al día» si no (un clic comprueba). Debajo, cuándo se miró el remoto (fetch automático cada N min, ⚙ Ajustes).
function gitSyncDraw(ok) {
  const B = $('#gSyncBtn'), C = $('#gChecked'), pend = ok && gst.remota && (gst.atras || gst.adelante);
  B.classList.toggle('pending', !!(pend || (ok && !gst.remota && gst.remotos.length)));
  B.textContent = !ok ? '⟳ Sincronizar' : !gst.remotos.length ? 'Sin remoto' : !gst.remota ? '⇡ Publicar rama'
    : pend ? `⟳ Sincronizar  ↓${gst.atras}  ↑${gst.adelante}` : '✓ Al día';
  B.title = !ok ? '' : !gst.remotos.length ? 'Este repositorio no tiene remoto (git remote add origin <url>)'
    : !gst.remota ? `Subir «${gst.rama}» al remoto y enlazarla` : pend ? `${gst.atras} commit(s) por traer y ${gst.adelante} por subir (${gst.remota}): primero trae y luego sube`
    : `Sin nada por traer ni subir respecto a ${gst.remota}. Clic: comprobar ahora`;
  if (ok && !gst.remotos.length) B.disabled = true;
  const M = $('#gMergeBtn'), mid = ok && gst.fusionando;
  M.disabled = !ok || (!mid && !gitMergeable().length);
  M.classList.toggle('pending', !!mid);
  M.textContent = mid ? '⤵ Fusión en curso' : '⤵ Fusionar…';
  M.title = mid ? 'Hay una fusión a medias: termínala con commit o cancélala' : ok ? `Traer los cambios de otra rama a «${gst.rama}»` : '';
  const t = ok && gst.comprobado, m = t ? Math.round((Date.now() / 1000 - t) / 60) : null;
  C.textContent = !ok || !gst.remotos.length ? '' : m === null ? 'Remoto sin comprobar' : m < 1 ? 'Comprobado ahora' : m < 60 ? `Comprobado hace ${m} min`
    : `Comprobado ${new Date(t * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}`;
}
function gitMergeBtn(e) {
  e.stopPropagation();
  if (!gst.fusionando) return gitMergeMenu(e.currentTarget);
  const n = gst.conflictos.length;
  openMenu(e.currentTarget, [{ head: 'Fusión en curso' },
    n ? ['⚔  Ver y elegir (' + n + ')', mergeChooseDialog, { title: 'Elegir qué versión queda en cada archivo que no se pudo unir solo' }]
      : ['✓  Confirmar la fusión', mergeFinalDialog, { title: 'Ver cómo queda y hacer el commit de la fusión' }],
    ['✕  Cancelar la fusión', mergeCancel, { title: 'Deja todo como estaba antes de fusionar' }]]);
}
// ---------- fusión: vista previa, elegir versión en los conflictos, ver diferencias y confirmar ----------
// Todo dice qué va a pasar con palabras («Dejar mi cambio», «Se borra»…), nunca ours/theirs. Lo de la otra rama
// se nombra por su rama (gst.fusion_de, de MERGE_MSG). Nada se toca hasta pulsar un botón que lo diga.
const mergeFrom = () => gfRecover ? 'lo guardado' : gst.fusion_de || 'la otra rama';
const mergeChoices = new Map(); // rel → lo elegido en esta sesión («MI versión», «la de cesare»…), para el resumen
async function mergeCancel() {
  if (await ask('Cancelar la fusión', 'Todo vuelve a como estaba antes de fusionar. Se pierde lo que hayas elegido en los conflictos.',
    ['Cancelar la fusión', 'Seguir'], { danger: true }) !== 'Cancelar la fusión') return;
  if (await gitDo('cancelar_fusion')) { mergeChoices.clear(); $('#dlg').open && $('#dlg').classList.contains('mg') && $('#dlg').close(); flash('Fusión cancelada: todo como antes'); loadSide(); }
}
// Aviso de la vista Git durante una fusión: qué se fusiona, si hay conflictos y los botones con su frase
function gitMergeBanner() {
  const n = gst.conflictos.length, m = gst.preparados.length, el = document.createElement('div');
  el.className = 'gmb' + (n ? ' warn' : '');
  el.innerHTML = `<b>⤵ Fusionando «${esc(mergeFrom())}» en «${esc(gst.rama || '')}»</b>
    <p>${n ? `⚠ ${n} archivo${n === 1 ? '' : 's'} no se ${n === 1 ? 'pudo' : 'pudieron'} unir solo${n === 1 ? '' : 's'}.` : `✓ No hay conflictos. Faltan ${m} cambio${m === 1 ? '' : 's'} por confirmar.`}</p>`;
  const act = (label, sub, fn, cls = '') => { const w = document.createElement('div'); const b = Object.assign(button(label, fn), { className: 'small ' + cls }); w.append(b, Object.assign(document.createElement('small'), { textContent: sub })); el.append(w); };
  if (n) act(`⚔ Ver y elegir (${n})`, 'Te enseña cada archivo para que elijas qué versión queda.', mergeChooseDialog, 'primary');
  else act('✓ Confirmar la fusión', `Hace el commit «Fusión de ${mergeFrom()} en ${gst.rama}».`, mergeFinalDialog, 'primary');
  act('✕ Cancelar la fusión', 'Deja todo como estaba antes de fusionar.', mergeCancel);
  return el;
}
// Filas de diferencias línea a línea (a → b) del archivo entero, con números; las cambiadas en rojo/verde
function lineDiffRows(a, b) {
  const dmp = new diff_match_patch(), { chars1, chars2, lineArray } = dmp.diff_linesToChars_(a, b);
  const ds = dmp.diff_main(chars1, chars2, false); dmp.diff_charsToLines_(ds, lineArray);
  let na = 0, nb = 0, html = '';
  for (const [op, t] of ds) for (const l of t.replace(/\n$/, '').split('\n')) {
    const n = op < 0 ? ++na : op > 0 ? ++nb : (na++, ++nb);
    html += `<div class="ld${op < 0 ? ' del' : op > 0 ? ' add' : ''}"><i>${n}</i><span>${op < 0 ? '−' : op > 0 ? '+' : ' '}</span><code>${esc(l) || ' '}</code></div>`;
  }
  return html;
}
// Dos columnas alineadas fila a fila: a la izquierda `a` (lo que tienes ahora) y a la derecha `b` (así quedará).
// Las líneas iguales van enfrentadas; un bloque cambiado empareja quitadas (rojo, izquierda) con puestas (verde,
// derecha) y rellena con huecos el lado más corto. Una sola caja con scroll: las dos columnas se mueven juntas.
function sideBySideRows(a, b) {
  const dmp = new diff_match_patch(), { chars1, chars2, lineArray } = dmp.diff_linesToChars_(a, b);
  const ds = dmp.diff_main(chars1, chars2, false); dmp.diff_charsToLines_(ds, lineArray);
  const lines = t => t.replace(/\n$/, '').split('\n');
  const cell = (n, l, cls) => n == null ? `<div class="c gap"></div>` : `<div class="c ${cls}"><i>${n}</i><code>${esc(l) || ' '}</code></div>`;
  let na = 0, nb = 0, html = '', dels = [];
  const flush = adds => {
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) {
      const L = dels[k], R = adds[k];
      html += `<div class="sr mgchg">${L == null ? cell(null) : cell(++na, L, 'del')}${R == null ? cell(null) : cell(++nb, R, 'add')}</div>`;
    }
    dels = [];
  };
  for (const [op, t] of ds) {
    if (op < 0) { dels.push(...lines(t)); continue; }
    if (op > 0) { flush(lines(t)); continue; }
    flush([]);
    for (const l of lines(t)) html += `<div class="sr">${cell(++na, l, '')}${cell(++nb, l, '')}</div>`;
  }
  flush([]);
  return html;
}
// 👁 un archivo antes → después (vista previa, resumen): el archivo entero con lo que cambia pintado; ← Volver
async function mergeFileView(title, sub, get, back) {
  const d = $('#dlg');
  d.className = 'sets mg mgview';
  d.innerHTML = `<header><button class="small" data-back>← Volver</button><b>${esc(title)}</b><span class="gc">${esc(sub)}</span><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="mgcode"><p class="gc" style="padding:16px">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = () => d.close(); d.querySelector('[data-back]').onclick = back;
  let a, b;
  try { [[a, b]] = await Promise.all([get(), loadMerge()]); } catch (e) { d.querySelector('.mgcode').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  if (!d.classList.contains('mgview')) return;
  const box = d.querySelector('.mgcode'); box.innerHTML = lineDiffRows(norm(a ?? ''), norm(b ?? ''));
  const first = box.querySelector('.del, .add'); if (first) box.scrollTop = first.offsetTop - 80;
}
const repoFile = rel => gst.repositorio + '\\' + rel.replace(/\//g, '\\');
const gitText = (rel, hash) => api(`/api/git/version?ruta=${encodeURIComponent(repoFile(rel))}&hash=${hash}&rel=${encodeURIComponent(rel)}`).then(r => r.texto, () => '');
// 1. Pantalla única de fusionar (⤵ Fusionar, Pull, Pull desde): el servidor lo comprueba todo sin tocar nada
// (git_merge_check) y aquí solo se listan los problemas, cada uno con sus opciones y lo que hará cada una. Las vistas
// previas se abren siempre en otro modal encima (#dlg2); lo elegido allí se marca en la fila. «Fusionar» aplica todo
// de una vez (git_merge_apply); solo «Editar manualmente» sin texto deja la fusión abierta para terminarla en el editor.
function mergeOptions(f, from) {
  const t = f.tuyo, pm = (a, b) => a == null ? '' : `+${a} −${b}`;
  const hand = ['mano', 'Editar manualmente', 'Escribes tú cómo queda, combinando los dos cambios. Se guarda al volver a la lista.'];
  if (f.problema === 'ambos') return [
    ...(f.juntar ? [['juntar', 'Unificar cambios', `Recomendado: quedan tus cambios (${pm(t.mas, t.menos)}) y los de «${from}» (${pm(f.mas, f.menos)}).`]] : []),
    ['mia', 'Dejar mi cambio', `El archivo queda como lo tienes; lo de «${from}» no entra en él.`],
    ['llega', 'Dejar cambio que llega', 'Queda como en «' + from + '»; tus cambios sin commit en este archivo se pierden.'],
    hand]; // editar siempre se puede, aunque git sepa unificarlos (quizá quieras retocar el resultado)
  if (f.problema === 'tuyo_nuevo') return [['mia', 'Dejar mi archivo', 'Tu archivo queda; el que llega no entra.'], ['llega', 'Dejar archivo que llega', 'El tuyo va a la papelera.']];
  if (f.tipo === 'borrado_suyo') return [['conservar', 'Conservarlo', 'Se queda tu versión.'], ['borrar', 'Borrarlo', `Se borra, como en «${from}».`]];
  if (f.tipo === 'borrado_mio') return [['mia', 'Dejarlo borrado', 'Sigue borrado, como lo tienes tú.'], ['llega', 'Recuperarlo', `Vuelve con la versión de «${from}».`]];
  return [['mia', 'Dejar mi cambio', `El archivo queda como lo tienes tú; lo de «${from}» no entra.`],
    ['llega', 'Dejar cambio que llega', `Queda como en «${from}»; tu versión se pierde.`],
    ...(f.binario ? [] : [hand])];
}
// Qué se eligió en un archivo, para la marca de su fila: «✓ Dejar mi cambio» o «✎ Editado manualmente»
const mergeChosen = (f, from, dec, txt) => dec[f.rel] === 'mano' ? (txt[f.rel] != null ? '✎ Editado manualmente' : '')
  : dec[f.rel] ? '✓ ' + (mergeOptions(f, from).find(o => o[0] === dec[f.rel])?.[1] || '').replace(' (recomendado)', '') : '';
function mergeWhy(f, from) {
  const t = f.tuyo, sin = t ? ` Además tienes cambios sin commit en él${t.mtime ? ` (${fmtRel(t.mtime)})` : ''}.` : '';
  if (f.problema === 'bloqueado') return 'Está abierto en otro programa (Excel, Word, un servidor…) y Windows no deja cambiarlo. Ciérralo y pulsa ⟳ Comprobar otra vez.';
  if (f.problema === 'ambos') return `Tienes cambios sin commit${t.mtime ? ` (${fmtRel(t.mtime)})` : ''} y «${from}» también lo cambió.`;
  if (f.problema === 'tuyo_nuevo') return `Tienes un archivo nuevo con este nombre (sin commit) y «${from}» trae otro.`;
  if (f.tipo === 'borrado_suyo') return `Tú lo cambiaste y «${from}» lo borró.` + sin;
  if (f.tipo === 'borrado_mio') return `Tú lo borraste y «${from}» lo cambió.` + sin;
  return `Las dos ramas cambiaron las mismas líneas${f.binario ? ' (no es texto: no se puede editar manualmente)' : ''}.` + sin;
}
// dec: {ruta: opción}; txt: {ruta: texto} de «Editar manualmente» (solo en la ventana hasta «Fusionar»)
async function mergeOneDialog(accion, rama, dec = {}, txt = {}) {
  const d = $('#dlg'), pull = accion !== 'fusionar';
  d.className = 'sets mg mgone'; d.oninput = d.onchange = null; d.onclose = null;
  // cerrar con archivos editados a mano pregunta antes (lo escrito no está en el disco todavía)
  const leave = async () => {
    const n = Object.keys(txt).length;
    if (n && await ask('Cerrar', `Se perderá lo que editaste a mano en ${n} archivo${n === 1 ? '' : 's'}.`, ['Cerrar y perderlo', 'Seguir'], { danger: true }) !== 'Cerrar y perderlo') return;
    d.oncancel = null; d.close();
  };
  d.oncancel = e => { if (Object.keys(txt).length) { e.preventDefault(); leave(); } };
  d.innerHTML = `<header><b>${pull ? 'Traer cambios' : `Fusionar «${esc(rama)}» en «${esc(gst.rama)}»`}</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="mgbody"><p class="gc">${pull ? 'Trayendo lo último del remoto y comprobando…' : 'Comprobando…'}</p></div>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  if (!d.open) d.showModal();
  let c;
  try { c = await api(`/api/git/fusion?ruta=${encodeURIComponent(gst.ruta)}&accion=${accion}&rama=${encodeURIComponent(rama || '')}`); }
  catch (e) {
    d.close();
    if (await ask('Fusionar', `No se pudo comprobar (${e.message}).`, ['Entendido']));
    return;
  }
  if (!d.open || !d.classList.contains('mgone')) return;
  const from = c.destino || rama, items = c.filas;
  for (const f of items) if (!(f.rel in dec) && f.problema === 'ambos' && f.juntar) dec[f.rel] = 'juntar'; // la recomendada, ya marcada
  const pl = (n, s, p = s + 's') => `${n} ${n === 1 ? s : p}`;
  const recheck = () => mergeOneDialog(accion, rama, dec, txt);
  const done = f => dec[f.rel] && (dec[f.rel] !== 'mano' || txt[f.rel] != null);
  // Tabla de lo que hay que decidir: una fila por archivo, se ordena con un clic en el título de la columna
  let sk = '', sdir = 1;
  const dirOf = rel => rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
  const COLS = [['est', ''], ['nom', 'Archivo'], ['dir', 'Ubicación'], ['why', 'Qué pasa'], ['op', 'Quedará así']];
  const key = (f, k) => k === 'est' ? (f.problema === 'bloqueado' ? 0 : done(f) ? 2 : 1) : k === 'nom' ? f.rel.split('/').pop() : k === 'dir' ? dirOf(f.rel)
    : k === 'why' ? mergeWhy(f, from) : mergeChosen(f, from, dec, txt);
  const mergeTable = () => {
    const idx = items.map((_, i) => i);
    if (sk) idx.sort((a, b) => sdir * String(key(items[a], sk)).localeCompare(String(key(items[b], sk)), 'es', { numeric: true }));
    return `<table class="mgtab"><thead><tr><th>#</th>${COLS.map(([k, t]) => `<th data-sort="${k}" title="Ordenar">${t}${sk === k ? (sdir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}<th></th></tr></thead><tbody>${idx.map((i, k) => {
      const f = items[i], lock = f.problema === 'bloqueado', opts = mergeOptions(f, from), cur = dec[f.rel] || '';
      const sel = lock ? '<span class="gc">🔒 Ciérralo en el otro programa</span>'
        : `<select data-i="${i}" title="${esc(opts.find(o => o[0] === cur)?.[2] || 'Elige qué queda en este archivo')}">${cur ? '' : '<option value="">— elige —</option>'}${opts.map(([id, label, sub]) =>
          `<option value="${id}" title="${esc(sub)}"${cur === id ? ' selected' : ''}>${esc(id === 'mano' && txt[f.rel] != null ? '✎ Editado manualmente' : label)}</option>`).join('')}</select>`;
      return `<tr class="${lock ? 'lock' : done(f) ? 'ok' : 'todo'}"><td class="mgn">${k + 1}</td><td>${lock ? '🔒' : done(f) ? '✓' : '⚠'}</td><td title="${esc(f.rel)}"><b>${esc(f.rel.split('/').pop())}</b></td>
        <td class="mgdir" title="${esc(dirOf(f.rel))}"><span>${esc(dirOf(f.rel)) || '<span class="gc">(raíz)</span>'}</span></td><td class="gc">${esc(mergeWhy(f, from))}</td><td>${sel}</td>
        <td>${lock ? '' : `<button class="small" data-v="${i}">Ver detalles</button>`}</td></tr>`;
    }).join('')}</tbody></table>`;
  };
  const draw = () => {
    const locked = items.filter(f => f.problema === 'bloqueado'), todo = items.filter(f => f.problema !== 'bloqueado');
    const left = todo.filter(f => !done(f)).length;
    const BLOQ = {
      a_medias: ['⛔ Hay una fusión anterior sin terminar', 'Termínala o cancélala antes de empezar otra.', `<button class="primary" data-fin>Ver la fusión a medias</button><button data-cancel>✕ Cancelarla</button>`],
      sin_conexion: ['⛔ No se pudo traer del remoto', esc(c.motivo || ''), '<button class="primary" data-re>⟳ Reintentar</button><button data-login>🔑 Iniciar sesión / comprobar acceso</button>'],
      sin_historia: [`⛔ «${esc(from)}» y «${esc(gst.rama)}» no tienen nada en común`, 'Ningún commit es de las dos: casi siempre es la rama equivocada. Revisa cuál querías fusionar.', '<button class="primary" data-x2>Cerrar</button>'],
      al_dia: [`✅ Ya tienes todo lo de «${esc(from)}»`, 'No hay nada que traer.', '<button class="primary" data-x2>Cerrar</button>'],
    }[c.bloqueo];
    const card = BLOQ ? `<div class="mgcard ${c.bloqueo === 'al_dia' ? 'ok' : 'stop'}"><b>${BLOQ[0]}</b><p>${BLOQ[1]}</p><div class="mgcardacts">${BLOQ[2]}</div></div>`
      : items.length ? `<p class="mgsum">⚠ <b>${locked.length && !todo.length ? `Cierra ${pl(locked.length, 'archivo')}` : `${pl(items.length, 'archivo')} por decidir`}</b> · traes ${pl(c.commits, 'commit')} de «${esc(from)}» que ${c.commits === 1 ? 'cambia' : 'cambian'} ${pl(items.length + c.solos.length, 'archivo')}${c.solos.length ? ` (${pl(c.solos.length, 'se fusiona sin problemas', 'se fusionan sin problemas')})` : ''} · nada se toca hasta «${pull ? 'Traer' : 'Fusionar'}»</p>`
      : `<div class="mgcard ok"><b>✅ Se puede fusionar sin problemas</b><p>Traes ${pl(c.commits, 'commit')} de «${esc(from)}» que ${c.commits === 1 ? 'cambia' : 'cambian'} ${pl(c.solos.length, 'archivo')}. Nada choca con lo tuyo: git lo une solo.</p></div>`;
    // «Ver: Por commit | Por archivo» (desklens.fusion.vista): por commit, cada commit con sus archivos debajo
    const canGroup = !(c.bloqueo && c.bloqueo !== 'a_medias') && c.lista.some(x => x.archivos);
    const byCommit = canGroup && LS('desklens.fusion.vista') !== 'archivo';
    const viewBar = canGroup ? `<div class="mgview">Ver: <button class="small${byCommit ? ' on' : ''}" data-view="commit">Por commit</button><button class="small${byCommit ? '' : ' on'}" data-view="archivo">Por archivo</button></div>` : '';
    d.className = 'sets mg mgone';
    d.innerHTML = `<header><b>${pull ? `Traer «${esc(from)}» a «${esc(gst.rama)}»` : `Fusionar «${esc(from)}» en «${esc(gst.rama)}»`}</b><span class="sp"></span>
        <button class="small" data-re title="Vuelve a mirarlo todo (p. ej. tras cerrar un archivo en otro programa)">⟳ Comprobar otra vez</button><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
      <div class="mgbody">${card}${viewBar}
        ${byCommit ? mergeByCommit(c, from, items) : ''}
        ${byCommit || (c.bloqueo && c.bloqueo !== 'a_medias') ? '' : c.lista.length ? `<details class="mgcommits"${items.length ? '' : ' open'}><summary>Commits que llegan (${c.commits})</summary><div class="mglist">${c.lista.map((x, i) => `<div><span class="mgn">${i + 1}</span><span>⎇ <span class="gc">${esc(dayKey(x.fecha))} ${hhmm(x.fecha)} · ${esc(x.autor)} ·</span> «${esc(x.mensaje)}»</span></div>`).join('')}${c.commits > c.lista.length ? `<div class="gc"><span></span><span>… y ${c.commits - c.lista.length} más (del ${c.lista.length + 1} al ${c.commits})</span></div>` : ''}</div></details>` : ''}
        ${items.length ? `<h4>Debes decidir (${items.length}${todo.length - left ? ` · ${todo.length - left} listo${todo.length - left === 1 ? '' : 's'}` : ''})</h4>${mergeTable()}` : ''}
        ${!byCommit && c.solos.length ? `<details class="mgsolos"${items.length ? '' : ' open'}><summary><h4>✓ Se fusionan sin problemas (${c.solos.length})</h4><small>git los junta automáticamente: no hay nada que elegir</small></summary><div class="mglist">${c.solos.map((f, i) => `<div class="mgfile"><span class="mgn">${i + 1}</span><span class="ic2">${{ A: '➕', D: '🗑' }[f.estado] || '✓'}</span>
          <b title="${esc(f.rel)}">${esc(f.rel)}</b><span class="what">${esc({ A: `llega nuevo de «${from}»`, D: `se borra («${from}» lo borró)` }[f.estado] || `se actualiza con lo de «${from}»`)}</span>
          ${f.mas == null ? '<span class="gc">—</span>' : `<span class="pm"><i>+${f.mas}</i> <em>−${f.menos}</em></span>`}<button class="small" data-s="${i}">👁 Ver cambios</button></div>`).join('')}</div></details>` : ''}
      </div>
      <footer><div class="mgacts">${c.bloqueo ? '' : `<div><button class="primary" data-go ${left || locked.length ? 'disabled' : ''}>⤵ ${pull ? 'Traer' : 'Fusionar'}</button>
          <small${locked.length || left ? ' class="mgleft"' : ''}>${locked.length ? `Cierra ${pl(locked.length, 'archivo')} y pulsa ⟳ Comprobar otra vez.` : left ? `Falta decidir ${pl(left, 'archivo')}.` :`Trae ${c.commits === 1 ? 'el commit' : `los ${c.commits} commits`} y aplica lo que elegiste.`}</small></div>`}
        <div><button data-x3>Cancelar</button><small>No hace nada.</small></div></div></footer>`;
    d.querySelector('[data-x]').onclick = leave;
    d.querySelectorAll('[data-x2], [data-x3]').forEach(b => b.onclick = leave);
    d.querySelectorAll('[data-re]').forEach(b => b.onclick = recheck);
    d.querySelector('[data-fin]')?.addEventListener('click', () => gst.conflictos.length ? mergeChooseDialog() : mergeFinalDialog());
    d.querySelector('[data-cancel]')?.addEventListener('click', mergeCancel);
    d.querySelector('[data-login]')?.addEventListener('click', () => { d.close(); gitLong('probar'); });
    const redraw = () => { const y = d.querySelector('.mgbody').scrollTop; draw(); d.querySelector('.mgbody').scrollTop = y; };
    // «Editar manualmente» abre el editor; si se cancela sin guardar, la fila vuelve a lo que tenía
    d.querySelectorAll('.mgtab select').forEach(r => r.onchange = () => {
      const f = items[+r.dataset.i];
      if (r.value === 'mano' && txt[f.rel] == null) return mergeTwoView(f, from, c, dec, txt, redraw, true);
      dec[f.rel] = r.value; redraw();
    });
    d.querySelectorAll('[data-sort]').forEach(th => th.onclick = () => { const k = th.dataset.sort; sdir = sk === k ? -sdir : 1; sk = k; redraw(); });
    d.querySelectorAll('[data-v]').forEach(b => b.onclick = () => mergeTwoView(items[+b.dataset.v], from, c, dec, txt, redraw));
    d.querySelectorAll('[data-s]').forEach(b => b.onclick = () => mergeSoloView(c.solos[+b.dataset.s], from, c));
    d.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { LS('desklens.fusion.vista', b.dataset.view); redraw(); });
    d.querySelectorAll('[data-cf]').forEach(b => b.onclick = () => { const [i, j] = b.dataset.cf.split(':'); mergeCommitView(c.lista[i], c.lista[i].archivos[j], from); });
    d.querySelectorAll('[data-goto]').forEach(b => b.onclick = () => { // archivo que choca: a su fila de «Debes decidir»
      const tr = [...d.querySelectorAll('.mgtab tbody tr')].find(t => t.children[2]?.title === b.dataset.goto); if (!tr) return; // la tabla puede estar ordenada
      tr.scrollIntoView({ block: 'center' }); tr.classList.add('mgflash'); setTimeout(() => tr.classList.remove('mgflash'), 1200);
    });
    d.querySelector('[data-go]')?.addEventListener('click', async e => {
      const btn = e.currentTarget; btn.disabled = true; btn.textContent = '⏳ ' + (pull ? 'Trayendo…' : 'Fusionando…');
      try {
        const r = await api('/api/git/fusion', { ruta: gst.ruta, accion, rama: rama || '', decisiones: dec, textos: txt });
        d.oncancel = null; d.close(); mergeChoices.clear();
        for (const f of [...items, ...c.solos]) if (tabs.includes(f.ruta)) reloadFromDisk(f.ruta).catch(() => {});
        await gitLoad(); loadSide();
        if (r.hecho) return flash(`✓ ${pull ? 'Traído' : 'Fusionado'} «${from}» en «${gst.rama}»`);
        flash(`Falta editar manualmente ${pl(r.mano.length, 'archivo')}: deja una versión en cada sitio, borra las líneas <<<<<<< ======= >>>>>>> y guarda`);
        await openTab(r.mano[0], true);
        for (let i = 0; i < 20 && !(curFile && cur === r.mano[0]); i++) await new Promise(ok => setTimeout(ok, 100)); // la pestaña termina de cargar
        if (cur === r.mano[0] && curFile && !edits.has(cur)) startEdit(cur, curFile);
      } catch (err) { await ask('No se pudo fusionar', err.message, ['Entendido']); recheck(); }
    });
  };
  draw();
}
// Segundo modal (encima de la pantalla única) para las vistas previas; ✕ o «← Volver» lo cierran y se vuelve tal cual
function dlg2() {
  let d = document.getElementById('dlg2');
  if (!d) { d = Object.assign(document.createElement('dialog'), { id: 'dlg2' }); document.body.append(d); }
  d.onclose = null;
  return d;
}
// Dos columnas alineadas con su cabecera y la barra de marcas: lo que tienes ahora | así quedará (null = no existe)
const mgSbs = (now, res, label, same) => `<div class="mgscroll"><div class="mgcode sbs${same ? ' same' : ''}">
    <div class="sr hd"><div class="c">LO QUE TIENES AHORA${now == null ? ' · (no existe)' : ''}</div><div class="c">${label}${res == null ? ' · (no existe)' : ''}</div></div>
    ${sideBySideRows(norm(now ?? ''), norm(res ?? ''))}</div><div class="mgbar"></div></div>`;
const mgCol = (base, text, gone) => gone ? `<p class="gc mgnone">${gone}</p>` : `<div class="mgcode">${lineDiffRows(norm(base ?? ''), norm(text ?? ''))}</div>`;
// 👁 Ver un archivo con algo que elegir: una pestaña por opción y su contenido es el archivo tal como quedará,
// comparado con lo que tienes ahora en el disco (rojo: lo que se quita de tu archivo; verde: lo que se añade).
// Pulsar una pestaña la elige; «Editar manualmente» es un editor que empieza con los dos cambios juntos (marcas
// <<<<<<< donde chocan) y «Guardar y volver» deja el texto en txt[rel] (el disco no se toca hasta «Fusionar»).
async function mergeTwoView(f, from, c, dec, txt, back, editNow = false) {
  const d = dlg2();
  d.className = 'mgv';
  d.innerHTML = `<header><button class="small" data-back>← Volver a la lista</button><b>${esc(f.rel)}</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header><div class="mgvbody"><p class="gc" style="padding:16px">Cargando…</p></div>`;
  let v, cm = null, tab = editNow ? 'mano' : dec[f.rel] || null;
  const start = () => txt[f.rel] ?? v?.mezcla ?? v?.tuya ?? v?.llega ?? '';
  const close = async () => {
    if (tab === 'mano' && cm && cm.getValue() !== start() && await ask('Editar manualmente', 'Tienes cambios sin guardar en este archivo.', ['Descartarlos', 'Seguir editando'], { danger: true }) !== 'Descartarlos') return;
    d.onclose = null; d.oncancel = null; d.close(); back();
  };
  d.querySelector('[data-x]').onclick = d.querySelector('[data-back]').onclick = close;
  d.oncancel = e => { e.preventDefault(); close(); }; // Esc pasa por la misma pregunta
  if (!d.open) d.showModal();
  try { [v] = await Promise.all([api(`/api/git/fusion/archivo?ruta=${encodeURIComponent(gst.ruta)}&rel=${encodeURIComponent(f.rel)}&destino=${encodeURIComponent(from)}&arbol=${c.arbol}`), loadMerge()]); }
  catch (e) { d.querySelector('.mgvbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const opts = mergeOptions(f, from), ICON = { juntar: '⇄', mia: '◧', conservar: '◧', llega: '◨', borrar: '🗑', mano: '✎' };
  tab ??= opts[0][0];
  const now = v.tuya; // lo que tienes ahora en el disco (null: no existe)
  const result = id => id === 'juntar' ? v.juntado : id === 'mia' || id === 'conservar' ? v.tuya : id === 'borrar' ? null : id === 'llega' ? v.llega : txt[f.rel];
  const draw = () => {
    const chosen = dec[f.rel], editing = tab === 'mano' && (txt[f.rel] == null || d.dataset.edit === '1');
    const res = result(tab), same = res != null && now != null && norm(res) === norm(now);
    const label = esc(opts.find(o => o[0] === tab)[1]);
    // con una opción ya elegida, volver es guardar la elección (en «Editar manualmente» guarda su propio botón)
    const back = d.querySelector('[data-back]'), saved = !editing && chosen && (chosen !== 'mano' || txt[f.rel] != null);
    back.textContent = saved ? '✓ Guardar y volver' : '← Volver a la lista';
    back.classList.toggle('mgsave', !!saved);
    // siempre las dos columnas: lo que tienes ahora | así quedará (también si no cambia o se borra: se ve el archivo)
    const note = res == null && tab !== 'mano' ? (now == null ? '✓ Sigue borrado: tu archivo no cambia.' : '🗑 Con esta opción el archivo se borra.')
      : same ? '✓ Tu archivo no cambia: queda exactamente como lo tienes.' : '';
    const body = editing ? '<div class="mgedit"><div class="mgbar"></div></div>'
      : `${note ? `<p class="mgnote">${note}</p>` : ''}${mgSbs(now, res, `ASÍ QUEDARÁ CON «${label}»`, same)}`;
    d.querySelector('.mgvbody').innerHTML = `<nav class="mgtabs">${opts.map(([id, label, sub]) => `<button data-t="${id}" class="${tab === id ? 'on' : ''}${chosen === id && (id !== 'mano' || txt[f.rel] != null) ? ' chosen' : ''}">
        <b>${ICON[id] || ''} ${esc(label)}${chosen === id && (id !== 'mano' || txt[f.rel] != null) ? ' ✓' : ''}</b><small>${esc(sub)}</small></button>`).join('')}</nav>
      <p class="mglegend">${editing ? '<button class="small mgsave" data-save>✓ Guardar y volver a la lista</button>' + (/^<{7} /m.test(start())
          ? 'Escribe cómo debe quedar el archivo. Donde chocan los dos cambios hay unas líneas «&lt;&lt;&lt;&lt;&lt;&lt;&lt;», «=======» y «&gt;&gt;&gt;&gt;&gt;&gt;&gt;» que solo los separan: deja lo que quieras de cada uno y bórralas.'
          : 'Empieza con los dos cambios ya juntos: retoca lo que quieras.')
        : tab === 'mano' ? `Así queda con lo que escribiste. <button class="small" data-reedit>✎ Volver a editar</button>`
        : `A la izquierda tu archivo tal como está; a la derecha cómo queda con «${label}». En <span class="del">rojo</span> lo que se quita y en <span class="add">verde</span> lo que se añade.`}</p>
      ${body}`;
    d.querySelectorAll('[data-t]').forEach(b => b.onclick = () => {
      if (b.dataset.t === tab && b.dataset.t !== 'mano') return;
      tab = b.dataset.t; d.dataset.edit = '';
      if (tab !== 'mano') dec[f.rel] = tab; // la pestaña que ves es la que eliges
      draw();
    });
    d.querySelector('[data-reedit]')?.addEventListener('click', () => { d.dataset.edit = '1'; draw(); });
    d.querySelector('[data-save]')?.addEventListener('click', async () => {
      const t = cm.getValue();
      if (/^(<{7}|={7}|>{7})( |$)/m.test(t)) return ask('Editar manualmente', 'Todavía hay líneas <<<<<<<, ======= o >>>>>>>. Solo marcan dónde chocan los dos cambios: deja lo que quieras de cada uno y bórralas.', ['Seguir editando']);
      txt[f.rel] = t; dec[f.rel] = 'mano'; d.onclose = null; d.oncancel = null; d.close(); back();
    });
    cm = null;
    if (editing) {
      const box = d.querySelector('.mgedit');
      cm = CodeMirror(el => box.prepend(el), { value: start(), lineNumbers: true, lineWrapping: true, theme: isDark() ? 'material-darker' : 'default', styleActiveLine: true });
      mgEditMarks(cm, norm(now ?? ''), box.querySelector('.mgbar'));
      const info = CodeMirror.findModeByFileName(f.rel.split('/').pop());
      if (info) { cm.setOption('mode', info.mime || info.mimes?.[0]); CodeMirror.autoLoadMode(cm, info.mode); }
      const m = cm.getValue().split('\n').findIndex(l => l.startsWith('<<<<<<<'));
      setTimeout(() => { cm.refresh(); cm.focus(); if (m >= 0) { cm.setCursor(m, 0); cm.scrollIntoView({ line: m, ch: 0 }, cm.getScrollInfo().clientHeight / 2); } });
    }
    mgCenter(d); mgMarks(d);
  };
  draw();
}
// Cada vista de diferencias se abre con su primer cambio en el centro vertical
function mgCenter(root) {
  for (const box of root.querySelectorAll('.mgcode')) {
    const row = box.querySelector('.ld.del, .ld.add, .sr.mgchg');
    if (row) box.scrollTop = row.offsetTop - box.clientHeight / 2 + row.offsetHeight / 2;
  }
}
// Barra de marcas a la derecha (hace de barra de desplazamiento): una raya por cada bloque de cambios en su altura
// proporcional (roja: se quita; verde: se añade; mitad y mitad: una línea cambiada), el trozo que se ve como un
// recuadro, y clic o arrastre en cualquier punto lleva allí (centrado)
function mgMarks(root) {
  for (const bar of root.querySelectorAll('.mgscroll>.mgbar')) {
    const box = bar.previousElementSibling, H = box.scrollHeight || 1;
    let html = '', last = null;
    for (const r of box.querySelectorAll('.ld.del, .ld.add, .sr.mgchg')) {
      const top = r.offsetTop / H * 100, del = r.classList.contains('del') || !!r.querySelector('.c.del'), add = r.classList.contains('add') || !!r.querySelector('.c.add');
      const kind = del && add ? 'mod' : del ? 'del' : 'add';
      if (last && last.kind === kind && top - last.top < 0.6) continue; // líneas seguidas: una sola raya
      last = { top, kind }; html += `<i class="${kind}" style="top:${top.toFixed(2)}%"></i>`;
    }
    bar.innerHTML = html + '<b class="vp"></b>';
    const vp = bar.lastChild, show = () => { vp.style.top = box.scrollTop / H * 100 + '%'; vp.style.height = Math.min(100, box.clientHeight / H * 100) + '%'; };
    const go = e => { const y = (e.clientY - bar.getBoundingClientRect().top) / bar.clientHeight; box.scrollTop = y * H - box.clientHeight / 2; };
    bar.onpointerdown = e => { bar.setPointerCapture(e.pointerId); go(e); bar.onpointermove = go; };
    bar.onpointerup = bar.onpointercancel = () => bar.onpointermove = null;
    box.onscroll = show; show();
  }
}
// «Editar manualmente»: colorea las líneas que difieren de `base` (lo que tienes ahora) y pone sus rayas en la
// barra (clic → ese punto). Se recalcula al escribir, con una espera corta.
function mgEditMarks(cm, base, bar) {
  let marked = [], timer;
  const run = () => {
    cm.operation(() => {
      for (const [h, c] of marked) cm.removeLineClass(h, 'background', c);
      marked = [];
      const dmp = new diff_match_patch(), { chars1, chars2, lineArray } = dmp.diff_linesToChars_(base, norm(cm.getValue()));
      const ds = dmp.diff_main(chars1, chars2, false); dmp.diff_charsToLines_(ds, lineArray);
      let n = 0;
      const mark = (line, c) => { const h = cm.getLineHandle(Math.min(line, cm.lastLine())); if (h) { cm.addLineClass(h, 'background', c); marked.push([h, c]); } };
      for (const [op, t] of ds) {
        const k = t.replace(/\n$/, '').split('\n').length;
        if (op < 0) mark(n, 'mgl-del');
        else { if (op > 0) for (let i = 0; i < k; i++) mark(n + i, 'mgl-add'); n += k; }
      }
    });
    const total = cm.lineCount() || 1; let html = '', last = null;
    for (const [h, c] of marked) {
      const top = cm.getLineNumber(h) / total * 100, kind = c === 'mgl-del' ? 'del' : 'add';
      if (last && last.kind === kind && top - last.top < 0.6) continue;
      last = { top, kind }; html += `<i class="${kind}" style="top:${top.toFixed(2)}%"></i>`;
    }
    bar.innerHTML = html;
  };
  bar.onclick = e => { const line = Math.floor((e.clientY - bar.getBoundingClientRect().top) / bar.clientHeight * cm.lineCount()); cm.scrollIntoView({ line, ch: 0 }, cm.getScrollInfo().clientHeight / 2); cm.setCursor(line, 0); cm.focus(); };
  cm.on('changes', () => { clearTimeout(timer); timer = setTimeout(run, 250); });
  run();
}
// 👁 Ver cambios de un archivo que se une solo: así quedará, frente al último commit
// «Por commit»: cada commit que llega como encabezado verde (pliega y despliega) con sus archivos debajo, en filas
// como las de «Se fusionan sin problemas». El +/− es lo que cambió ese commit; un archivo que choca con lo tuyo
// lleva ⚠ y «Ir a decidir». Las uniones de ramas no traen archivos propios: salen plegadas.
function mergeByCommit(c, from, items) {
  const prob = new Set(items.map(f => f.rel)), WHAT = { A: `llega nuevo de «${from}»`, D: `se borra («${from}» lo borró)` };
  const rows = (x, i) => x.archivos.map((f, j) => `<div class="mgfile${prob.has(f.rel) ? ' warn' : ''}"><span class="mgn">${j + 1}</span>
      <span class="ic2">${prob.has(f.rel) ? '⚠' : { A: '➕', D: '🗑' }[f.estado] || '✓'}</span><b title="${esc(f.rel)}">${esc(f.rel)}</b>
      <span class="what">${prob.has(f.rel) ? 'choca con lo tuyo: decídelo en «Debes decidir»' : esc(WHAT[f.estado] || `se actualiza con lo de «${from}»`)}</span>
      ${f.mas == null ? '<span class="gc">—</span>' : `<span class="pm"><i>+${f.mas}</i> <em>−${f.menos}</em></span>`}
      ${prob.has(f.rel) ? `<button class="small" data-goto="${esc(f.rel)}">⚠ Ir a decidir</button>` : `<button class="small" data-cf="${i}:${j}" title="Lo que cambió este commit en el archivo">👁 Ver cambios</button>`}</div>`).join('');
  return `<details class="mgcommits mgbyc" open><summary>Commits que llegan (${c.commits})</summary>${c.lista.map((x, i) =>
    `<details class="mgc"${x.union ? '' : ' open'}><summary><span class="mgn">${i + 1}</span><span class="msg">⎇ <span class="gc">${esc(dayKey(x.fecha))} ${hhmm(x.fecha)} · ${esc(x.autor)} ·</span> «${esc(x.mensaje)}»</span>
      <small>${x.union ? 'unión de ramas: sin archivos propios' : `${x.archivos.length} archivo${x.archivos.length === 1 ? '' : 's'}`}</small></summary>
      ${x.archivos.length ? `<div class="mglist">${rows(x, i)}</div>` : ''}</details>`).join('')}
    ${c.commits > c.lista.length ? `<p class="gc">… y ${c.commits - c.lista.length} commits más (del ${c.lista.length + 1} al ${c.commits}): sus archivos están en «Por archivo».</p>` : ''}</details>`;
}
// 👁 Lo que cambió un commit en un archivo: antes del commit (su padre) | después
async function mergeCommitView(x, f, from) {
  const d = dlg2();
  d.className = 'mgv';
  d.innerHTML = `<header><button class="small" data-back>← Volver a la lista</button><b>${esc(f.rel)}</b><span class="gc">«${esc(x.mensaje)}» · ${esc(x.autor)} · ${esc(dayKey(x.fecha))} ${hhmm(x.fecha)}</span><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header><div class="mgvbody"><p class="gc" style="padding:16px">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = d.querySelector('[data-back]').onclick = () => d.close();
  if (!d.open) d.showModal();
  const ver = h => h ? api(`/api/git/version?ruta=${encodeURIComponent(pjoin(gst.ruta, '_'))}&hash=${h}&rel=${encodeURIComponent(f.rel)}`).then(r => r.texto) : null;
  let a, b;
  try { [a, b] = await Promise.all([f.estado === 'A' ? null : ver(x.padre), f.estado === 'D' ? null : ver(x.hash), loadMerge()]); }
  catch (e) { d.querySelector('.mgvbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  d.querySelector('.mgvbody').innerHTML = `<p class="mglegend">A la izquierda el archivo antes de este commit; a la derecha, después. En <span class="del">rojo</span> lo que quitó y en <span class="add">verde</span> lo que añadió.</p>
    ${mgSbs(a, b, `DESPUÉS DE ESTE COMMIT (${esc(x.hash.slice(0, 7))})`).replace('LO QUE TIENES AHORA', 'ANTES DE ESTE COMMIT')}`;
  mgCenter(d); mgMarks(d);
}
async function mergeSoloView(f, from, c) {
  const d = dlg2();
  d.className = 'mgv';
  d.innerHTML = `<header><button class="small" data-back>← Volver a la lista</button><b>${esc(f.rel)}</b><span class="gc">${f.estado === 'D' ? `se borra («${esc(from)}» lo borró)` : `así quedará con lo de «${esc(from)}»`}</span><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header><div class="mgvbody"><p class="gc" style="padding:16px">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = d.querySelector('[data-back]').onclick = () => d.close();
  if (!d.open) d.showModal();
  let v;
  try { [v] = await Promise.all([api(`/api/git/fusion/archivo?ruta=${encodeURIComponent(gst.ruta)}&rel=${encodeURIComponent(f.rel)}&destino=${encodeURIComponent(from)}&arbol=${c.arbol}`), loadMerge()]); }
  catch (e) { d.querySelector('.mgvbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  // lo que tienes ahora (tu último commit: estos archivos no tienen cambios tuyos sin commit) | así quedará
  const now = f.estado === 'A' ? null : v.base, res = f.estado === 'D' ? null : v.resultado;
  const what = f.estado === 'A' ? `➕ Llega nuevo de «${esc(from)}»: ahora no lo tienes.`
    : f.estado === 'D' ? `🗑 «${esc(from)}» lo borró: con la fusión se borra.`
    : norm(res ?? '') === norm(v.llega ?? '') ? `Solo «${esc(from)}» lo cambió: quedará como su versión.`
    : `Tú y «${esc(from)}» cambiaron partes distintas: git junta las dos.`;
  d.querySelector('.mgvbody').innerHTML = `<p class="mglegend"><b>${what}</b> A la izquierda tu archivo tal como está; a la derecha cómo queda. En <span class="del">rojo</span> lo que se quita y en <span class="add">verde</span> lo que se añade.</p>
    ${mgSbs(now, res, `ASÍ QUEDARÁ CON LO DE «${esc(from)}»`)}`;
  mgCenter(d); mgMarks(d);
}
// 2. Conflictos: un archivo por fila, dos botones grandes con lo que harán (según quién cambió o borró el archivo)
async function mergeChooseDialog() {
  const d = $('#dlg'), from = mergeFrom();
  d.className = 'sets mg'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<header><b>Elegir qué versión queda · fusión de «${esc(from)}» en «${esc(gst.rama)}»</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header><div class="mgbody"><p class="gc">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  if (!d.open) d.showModal();
  const info = await Promise.all(gst.conflictos.map(c => api('/api/git/conflicto?ruta=' + encodeURIComponent(c.ruta)).then(r => ({ ...c, ...r }), () => ({ ...c, tipo: 'contenido', choques: 0 }))));
  if (!d.open || !d.classList.contains('mg')) return;
  const done = [...mergeChoices].filter(([rel]) => !gst.conflictos.some(c => c.rel === rel));
  const OPTS = {
    contenido: f => [['mio', 'Dejar mi cambio', `Se queda el archivo como lo tienes tú, sin lo de «${from}».`, 'MI versión'],
      gfRecover ? ['suyo', 'Dejar lo guardado', `Se queda como estaba en «${gfRecover.nombre}»; se pierde lo de tu último commit.`, 'lo guardado']
        : ['suyo', 'Dejar cambio que llega', `Se queda como lo dejó «${from}»; se pierde lo tuyo.`, `la de «${from}»`]],
    borrado_suyo: () => [['mio', 'Conservar el archivo', 'Se queda con tus cambios.', 'conservarlo'], ['suyo', 'Borrar el archivo', `Se borra, como hizo «${from}».`, 'borrarlo']],
    borrado_mio: () => [['mio', 'Dejarlo borrado', 'Sigue borrado, como lo tenías.', 'dejarlo borrado'], ['suyo', `Recuperarlo con lo de «${from}»`, `Vuelve el archivo con los cambios de «${from}».`, 'recuperarlo']],
  };
  const WHAT = { contenido: f => `${gfRecover ? 'tu archivo y lo guardado cambiaron' : 'las dos ramas cambiaron'} las mismas líneas${f.choques ? ` (${f.choques} sitio${f.choques === 1 ? '' : 's'})` : ''}`,
    borrado_suyo: () => `tú lo cambiaste, «${from}» lo borró`, borrado_mio: () => `tú lo borraste, «${from}» lo cambió` };
  const total = info.length + done.length;
  const what = gfRecover ? `recuperar «${esc(gfRecover.nombre)}»` : `fusión de «${esc(from)}» en «${esc(gst.rama)}»`;
  d.innerHTML = `<header><b>Elegir qué versión queda · ${what}</b><span class="gc">${done.length} de ${total} listos</span><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="mgbody">${info.map((f, i) => `<section class="mgrow" data-i="${i}"><div class="mghead"><b>${esc(f.rel)}</b><span class="gc">· ${esc(WHAT[f.tipo](f))}</span><span class="sp"></span>
        <button class="small" data-diff="${i}">👁 Ver diferencias</button></div>
      <div class="mgopts">${OPTS[f.tipo](f).map(([modo, label, sub], k) => `<button data-c="${i}:${k}"><b>${esc(label)}</b><small>${esc(sub)}</small></button>`).join('')}</div></section>`).join('')}
      ${done.map(([rel, what]) => `<section class="mgrow ok"><div class="mghead"><b>✓ ${esc(rel)}</b><span class="gc">· elegiste: ${esc(what)}</span><span class="sp"></span>
        <button class="small" data-undo="${esc(rel)}" title="Vuelve a estar en conflicto para elegir otra vez">↶ Cambiar elección</button></div></section>`).join('')}
      ${!info.length && !done.length ? '<p class="gc">No queda ningún conflicto.</p>' : ''}</div>
    <footer><div class="mgacts"><div><button class="primary" data-ok ${info.length ? 'disabled' : ''}>${gfRecover ? '✓ Listo' : '✓ Confirmar la fusión'}</button><small>${info.length ? 'Se activa cuando todos estén listos.' : gfRecover ? 'Tus cambios recuperados quedan en tus archivos.' : 'Te enseña cómo queda y hace el commit.'}</small></div>
      <div><button data-cancel>${gfRecover ? '↶ Deshacer la recuperación' : '✕ Cancelar'}</button><small>${gfRecover ? 'Esos archivos vuelven a tu último commit; el guardado sigue ahí.' : 'Todo vuelve a como estaba.'}</small></div></div></footer>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-cancel]').onclick = gfRecover ? gitRecoverUndo : mergeCancel;
  d.querySelector('[data-ok]').onclick = gfRecover ? () => { d.close(); gitDraw(); } : mergeFinalDialog;
  d.querySelectorAll('[data-c]').forEach(btn => btn.onclick = async () => {
    const [i, k] = btn.dataset.c.split(':').map(Number), f = info[i], [modo, , , what] = OPTS[f.tipo](f)[k];
    btn.closest('.mgrow').classList.add('busy'); btn.querySelector('b').textContent = '⏳ ' + btn.querySelector('b').textContent;
    if (await gitDo('elegir', [f], { modo })) { mergeChoices.set(f.rel, what); if (tabs.includes(f.ruta)) reloadFromDisk(f.ruta).catch(() => {}); }
    mergeChooseDialog();
  });
  d.querySelectorAll('[data-undo]').forEach(btn => btn.onclick = async () => {
    btn.textContent = '⏳';
    if (await gitDo('elegir', [{ rel: btn.dataset.undo }], { modo: 'deshacer' })) mergeChoices.delete(btn.dataset.undo);
    mergeChooseDialog();
  });
  d.querySelectorAll('[data-diff]').forEach(btn => btn.onclick = () => mergeDiffView(info[+btn.dataset.diff], OPTS));
}
// Trozos en conflicto del archivo de trabajo (marcas <<<<<<< ||||||| ======= >>>>>>>) con 3 líneas de contexto
function conflictHunks(text) {
  const L = text.split('\n'), out = [];
  for (let i = 0; i < L.length; i++) {
    if (!L[i].startsWith('<<<<<<<')) continue;
    const h = { mio: [], suyo: [], antes: L.slice(Math.max(0, i - 3), i), linea: i + 1 }; let side = 'mio';
    for (i++; i < L.length && !L[i].startsWith('>>>>>>>'); i++) {
      if (L[i].startsWith('|||||||')) side = 'base'; else if (L[i].startsWith('=======')) side = 'suyo'; else if (side !== 'base') h[side].push(L[i]);
    }
    h.despues = L.slice(i + 1, i + 4).filter(l => !l.startsWith('<<<<<<<')); out.push(h);
  }
  return out;
}
// 3. Ver diferencias de un archivo en conflicto: MI VERSIÓN | la de la otra rama | 👁 ASÍ QUEDARÁ (según lo que elijas aquí)
async function mergeDiffView(f, OPTS, at = 0, pick = null) {
  const d = $('#dlg'), from = mergeFrom();
  const hunks = f.tipo === 'contenido' ? conflictHunks(f.trabajo || '') : [{ mio: (f.mio ?? '').split('\n'), suyo: (f.suyo ?? '').split('\n'), antes: [], despues: [], linea: 1, entero: true }];
  at = Math.max(0, Math.min(at, hunks.length - 1));
  const h = hunks[at], opts = OPTS[f.tipo](f), chosen = pick && opts.find(o => o[0] === pick);
  const col = (lines, gone) => gone ? '<p class="gc">(borrado)</p>' : [...h.antes.map(l => `<div class="ctx">${esc(l) || ' '}</div>`),
    ...lines.map(l => `<div class="hit">${esc(l) || ' '}</div>`), ...h.despues.map(l => `<div class="ctx">${esc(l) || ' '}</div>`)].join('');
  const result = !chosen ? `<p class="gc">⚔ Elige abajo y aquí verás cómo queda.</p>`
    : col(pick === 'mio' ? h.mio : h.suyo, pick === 'mio' ? f.mio == null : f.suyo == null) + `<p class="gc mgfrom">(de: ${pick === 'mio' ? 'MI versión' : `la de «${esc(from)}»`})</p>`;
  d.className = 'sets mg mgview';
  d.innerHTML = `<header><button class="small" data-back>← Volver a la lista</button><b>${esc(f.rel)}</b><span class="gc">${h.entero ? 'archivo entero' : `sitio ${at + 1} de ${hunks.length} · línea ${h.linea}`}</span><span class="sp"></span>
      ${hunks.length > 1 ? `<button class="small" data-p ${at ? '' : 'disabled'}>◀</button><button class="small" data-n ${at < hunks.length - 1 ? '' : 'disabled'}>▶</button>` : ''}<button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="mg3"><section><h4>MI VERSIÓN («${esc(gst.rama)}»)</h4><div class="mgcol">${col(h.mio, f.mio == null)}</div></section>
      <section><h4>VERSIÓN DE «${esc(from)}»</h4><div class="mgcol">${col(h.suyo, f.suyo == null)}</div></section>
      <section class="res"><h4>👁 ASÍ QUEDARÁ</h4><div class="mgcol">${result}</div></section></div>
    <footer><div class="mgacts">${opts.map(([modo, label, sub]) => `<div><button data-pk="${modo}" class="${pick === modo ? 'on' : ''}">${esc(label)}</button><small>${esc(sub)}</small></div>`).join('')}
      ${f.tipo === 'contenido' ? '<div><button data-hand>✎ Editar manualmente</button><small>Abre el archivo en el editor con las dos partes marcadas; al guardarlo sin marcas queda listo.</small></div>' : ''}
      ${chosen ? `<div><button class="primary" data-apply>✓ Aplicar y volver</button><small>${esc(chosen[2])}</small></div>` : ''}</div></footer>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelector('[data-back]').onclick = mergeChooseDialog;
  d.querySelector('[data-p]')?.addEventListener('click', () => mergeDiffView(f, OPTS, at - 1, pick));
  d.querySelector('[data-n]')?.addEventListener('click', () => mergeDiffView(f, OPTS, at + 1, pick));
  d.querySelectorAll('[data-pk]').forEach(b => b.onclick = () => mergeDiffView(f, OPTS, at, b.dataset.pk));
  d.querySelector('[data-apply]')?.addEventListener('click', async e => {
    e.currentTarget.textContent = '⏳ Aplicando…';
    if (await gitDo('elegir', [f], { modo: pick })) { mergeChoices.set(f.rel, chosen[3]); if (tabs.includes(f.ruta)) reloadFromDisk(f.ruta).catch(() => {}); }
    mergeChooseDialog();
  });
  d.querySelector('[data-hand]')?.addEventListener('click', async () => {
    d.close(); await openTab(f.ruta, true);
    for (let i = 0; i < 20 && !(curFile && cur === f.ruta); i++) await new Promise(ok => setTimeout(ok, 100)); // la pestaña termina de cargar
    if (cur === f.ruta && curFile && !edits.has(cur)) startEdit(cur, curFile);
    flash('Deja una sola versión en cada sitio, borra las líneas <<<<<<< ======= >>>>>>> y guarda: quedará resuelto');
  });
}
// 4. Antes de confirmar: cómo queda la rama (lo preparado frente al último commit) y el commit de la fusión
async function mergeFinalDialog() {
  const d = $('#dlg'), from = mergeFrom(), head = (gst.punta || '').split(':')[0];
  if (gst.conflictos.length) return mergeChooseDialog();
  const WHAT = { M: `cambia como en «${from}»`, A: `llega nuevo de «${from}»`, D: `se borra («${from}» lo borró)` };
  const rows = gst.preparados.map(f => ({ ...f, que: mergeChoices.has(f.rel) ? 'elegiste: ' + mergeChoices.get(f.rel) : WHAT[f.estado] || 'cambia' }));
  d.className = 'sets mg'; d.oninput = d.onchange = null; d.onclose = null;
  const draw = () => {
    d.className = 'sets mg';
    d.innerHTML = `<header><b>Antes de confirmar: así queda «${esc(gst.rama)}»</b><span class="gc">${rows.length} archivo${rows.length === 1 ? '' : 's'}</span><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
      <div class="mgbody"><table class="gdtab"><thead><tr><th>Estado</th><th>Archivo</th><th>Qué pasa</th><th></th></tr></thead><tbody>${rows.map((f, i) =>
        `<tr><td><span class="gst" data-s="${esc(f.estado)}">${esc(f.estado)}</span></td><td class="gn" title="${esc(f.rel)}">${esc(f.rel)}</td><td>${esc(f.que)}</td><td><button class="small" data-v="${i}" title="Ver el archivo: antes → después">👁</button></td></tr>`).join('')}</tbody></table>
        <label class="mgmsg">Mensaje del commit <input id="mgMsg" spellcheck="false" value="${esc(`Fusión de ${from} en ${gst.rama}`)}"></label></div>
      <footer><div class="mgacts"><div><button class="primary" data-ok>✓ Confirmar la fusión</button><small>Hace el commit con este mensaje; la fusión queda terminada.</small></div>
        <div><button data-back>← Seguir eligiendo</button><small>Vuelve a la lista de conflictos.</small></div>
        <div><button data-cancel>✕ Cancelar la fusión</button><small>Todo vuelve a como estaba.</small></div></div></footer>`;
    d.querySelector('[data-x]').onclick = () => d.close();
    d.querySelector('[data-back]').onclick = mergeChooseDialog;
    d.querySelector('[data-cancel]').onclick = mergeCancel;
    d.querySelector('[data-ok]').onclick = async e => {
      const m = $('#mgMsg').value.trim(); if (!m) return $('#mgMsg').focus();
      e.currentTarget.textContent = '⏳ Confirmando…'; e.currentTarget.disabled = true;
      if (await gitDo('commit', [], { mensaje: m })) { mergeChoices.clear(); d.close(); flash('✓ Fusión confirmada'); loadSide(); }
      else draw();
    };
    d.querySelectorAll('[data-v]').forEach(x => x.onclick = () => {
      const f = rows[+x.dataset.v];
      mergeFileView(f.rel, f.que, () => Promise.all([gitText(f.rel, head), f.estado === 'D' ? '' : api('/api/abrir?ruta=' + encodeURIComponent(f.ruta)).then(r => r.texto ?? '', () => '')]), draw);
    });
  };
  draw();
  if (!d.open) d.showModal();
}
// Barra de Git a pantalla completa: todas las acciones en español con su nombre de git entre [ ], y el estado del
// servidor. «Traer»/«Subir» se pintan y dicen cuántos cuando hay algo pendiente; lo que no se puede, apagado y con
// la razón al pasar el ratón.
function gitBarDraw() {
  const ok = gst && !gst.error, web = gst?.remota, rem = ok && gst.remotos.length > 0;
  const n = ok ? gst.preparados.length + gst.cambios.length + gst.conflictos.length : 0, mid = ok && gst.fusionando;
  const set = (id, label, dis, tip, cls = '') => { const b = $(id); if (!b) return;
    b.querySelector('span').textContent = label; b.disabled = !!dis; b.title = tip; b.className = 'small gfa' + (cls ? ' ' + cls : ''); };
  set('#gfPull', ok && web && gst.atras ? `⇣ Traer ${gst.atras}` : '⇣ Traer', !ok || !web,
    !ok ? '' : !rem ? 'Este proyecto no tiene servidor' : !web ? `«${gst.rama}» aún no está en el servidor: no hay de dónde traer` : `Traer los commits nuevos de ${web} (git pull)`, ok && gst.atras ? 'down' : '');
  set('#gfPush', ok && gst.adelante ? `⇡ Subir ${gst.adelante}` : '⇡ Subir', !rem,
    !ok ? '' : !rem ? 'Este proyecto no tiene servidor: Conectar con un servidor en el menú ⋯ de Ramas' : web ? `Subir tus commits a ${web} (git push)` : `Publicar «${gst.rama}» en el servidor (git push -u)`, ok && gst.adelante ? 'up' : '');
  set('#gfFetch', '⟳ Comprobar', !rem, rem ? 'Mirar si hay novedades en el servidor, sin tocar tus archivos (git fetch)' : 'Este proyecto no tiene servidor');
  set('#gfMerge', mid ? '⤵ Fusión en curso' : '⤵ Fusionar', !ok || (!mid && !gitMergeable().length),
    mid ? 'Hay una fusión a medias: termínala o cancélala' : ok ? `Traer los cambios de otra rama a «${gst.rama}» (git merge)` : '', mid ? 'up' : '');
  set('#gfStash', '📦 Apartar', !n, n ? `Guardar aparte tus ${n} cambios sin commit, con un nombre, y dejar la rama limpia (git stash)` : 'No hay cambios que apartar');
  set('#gfTag', '🏷 Guardar versión', !ok || !(gst.punta || '').split(':')[0], 'Ponerle un nombre fijo («v1.0») a tu último commit (git tag)');
  set('#gfBranch', '⎇ Nueva rama', !ok, ok ? `Crear una rama desde «${gst.rama}» y pasar a ella (git switch -c)` : '');
  const S = $('#gfSync'); if (!S) return;
  const t = ok && gst.comprobado, m = t ? Math.round((Date.now() / 1000 - t) / 60) : null, when = m === null ? '' : m < 1 ? ' · ahora' : m < 60 ? ` · hace ${m} min` : '';
  S.className = 'gfsync' + (ok && web && (gst.atras || gst.adelante) ? ' pend' : ok && !web ? ' off' : '');
  S.textContent = !ok ? '' : !rem ? 'Sin servidor' : !web ? 'Rama solo en tu PC' : gst.atras || gst.adelante
    ? [gst.atras && `↓${gst.atras} por traer`, gst.adelante && `↑${gst.adelante} por subir`].filter(Boolean).join(' · ') + when : `✓ Al día${when}`;
  S.title = ok && web ? `Comparado con ${web}` : '';
}
// ---------- guardados aparte (stash): verlos, recuperarlos y resolver si chocan ----------
// gfRecover: una recuperación que chocó y aún no se resolvió ({id, hash, nombre, archivos, pop}). Mientras haya
// conflictos se ve un aviso en la lista de cambios; al resolverlos todos, se ofrece borrar el guardado (si era «Recuperar»).
let gfRecover = null;
const stashName = s => (s.mensaje.match(/^(?:WIP on|On) [^:]+: (.*)$/)?.[1] || s.mensaje).replace(/^[0-9a-f]{7,} /, '');
// Clic en un guardado: abajo, sus archivos con una cabecera propia (banda ámbar, qué es y sus acciones), no como un commit
async function gitStashShow(s) {
  const txt = stashName(s), m = s.mensaje.match(/^(?:WIP on|On) ([^:]+):/), rama = m?.[1] || '';
  gfSel = s.hash;
  $('#gfGraph')?.querySelectorAll('.gfrow.on').forEach(e => e.classList.remove('on')); // ningún commit marcado
  document.querySelectorAll('#gfMore .gfx').forEach(r => r.classList.toggle('son', r.dataset.stash === s.id));
  gfL.sinDet = false; gitfullLayout(false);
  await gitCommitDetail({ hash: s.hash, mensaje: '📦 ' + txt, padres: [], corto: s.hash.slice(0, 7), ts: 0, guardado: true });
  const D = $('#gfDetail'); if (gfSel !== s.hash || !D.querySelector('.gdh')) return;
  D.classList.add('gdst');
  D.querySelector('.gdh').innerHTML = `<div class="gdt"><b>📦 Guardado aparte · «${esc(txt)}»</b><span class="sp"></span><span data-pane></span></div>
    <p class="gdsthelp">Cambios a medias${rama ? ` de «${esc(rama)}»` : ''}, apartados ${esc(fmtRel(+s.fecha))}. No es un commit.</p>
    <div class="gdstacts"><button class="small" data-r title="Vuelven a tus archivos y el guardado desaparece (git stash pop)">↩ Recuperar</button>
      <button class="small" data-a title="Vuelven a tus archivos y el guardado se queda (git stash apply)">↩ Recuperar y dejar copia</button>
      <button class="small danger" data-b>🗑 Borrar…</button></div>`;
  D.querySelector('[data-pane]').replaceWith(gitfullMaxBtn('det'), iconBtn('x', 'Ocultar el detalle', () => { gfL.sinDet = true; gitfullLayout(); }));
  D.querySelector('[data-r]').onclick = () => gitStashRecover(s, true);
  D.querySelector('[data-a]').onclick = () => gitStashRecover(s, false);
  D.querySelector('[data-b]').onclick = () => gitStashDrop(s);
}
async function gitStashDrop(s) {
  const txt = stashName(s);
  if (await ask('Borrar cambios guardados', `¿Borrar «${txt}»? Esos cambios a medias se pierden: no van a la papelera.`, ['Borrar', 'Cancelar'], { danger: true }) === 'Borrar'
    && await gitDo('borrar_stash', [], { rama: s.id })) { flash('🗑 Guardado borrado'); if (gfSel === s.hash) $('#gfDetail').innerHTML = ''; }
}
// Recuperar (pop) o recuperar dejando copia (apply). Antes mira si algún archivo del guardado tiene cambios tuyos
// ahora: git se negaría, así que se ofrece hacer commit de los tuyos o guardarlos aparte primero.
async function gitStashRecover(s, pop) {
  const txt = stashName(s);
  let files;
  try { files = (await api(`/api/git/guardado?ruta=${encodeURIComponent(gst.ruta)}&id=${encodeURIComponent(s.id)}`)).archivos; }
  catch (e) { return ask('Recuperar', e.message, ['Entendido']); }
  const mine = new Map([...gst.conflictos, ...gst.preparados, ...gst.cambios].map(f => [f.rel, f]));
  const clash = files.filter(f => mine.has(f)).map(f => mine.get(f));
  if (clash.length && !await gitStashClear(txt, clash)) return;
  const id = (gst.stashes.find(x => x.hash === s.hash) || s).id; // guardar los tuyos aparte corre los números (stash@{n})
  let r;
  try { r = await api('/api/git/accion', { ruta: gst.ruta, accion: pop ? 'recuperar_stash' : 'aplicar_stash', rama: id }); }
  catch (e) { gitLoad(); return ask('Recuperar', e.message, ['Entendido']); }
  gst = { ...r, ruta: gst.ruta };
  if (r.choque_guardado) gfRecover = { id, hash: s.hash, nombre: txt, archivos: files, pop };
  else { flash(pop ? '✓ Cambios recuperados' : '✓ Cambios recuperados; la copia sigue guardada'); if (gfSel === s.hash) $('#gfDetail').innerHTML = ''; }
  gitDraw(); loadSide();
  if (r.choque_guardado) mergeChooseDialog();
}
// Antes de recuperar: los archivos del guardado que tienen cambios tuyos ahora, y qué hacer con ellos
function gitStashClear(txt, clash) {
  return new Promise(done => {
    const d = $('#dlg'), n = clash.length, now = new Date().toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    let op = 'commit', msg = '', ok = false;
    d.className = 'sets swd'; d.oninput = d.onchange = null;
    d.onclose = () => done(ok);
    d.innerHTML = `<header><b>↩ Recuperar «${esc(txt)}»</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
      <div class="swbody"><p class="swn">⚠ ${n === 1 ? '1 archivo del guardado también tiene cambios tuyos ahora' : `${n} archivos del guardado también tienen cambios tuyos ahora`}</p>
        <div class="swtab"><table class="cbt"><thead><tr><th>#</th><th>Estado</th><th>Archivo</th><th>Carpeta</th><th>+</th><th>−</th></tr></thead><tbody>
          ${clash.map((f, i) => { const name = f.rel.split('/').pop(), dir = f.rel.slice(0, -name.length - 1);
            return `<tr><td class="mgn">${i + 1}</td><td><span class="gst" data-s="${esc(f.estado)}">${esc(f.estado)}</span></td><td class="cbf">${esc(name)}</td><td class="cbd">${esc(dir)}</td>`
              + `<td class="cbp">${f.mas == null ? '' : `+${f.mas}`}</td><td class="cbm2">${f.menos ? `−${f.menos}` : ''}</td></tr>`; }).join('')}</tbody></table></div>
        <div class="swops"><label><input type="radio" name="rcop" value="commit" checked> ✓ Hacer commit de mis cambios</label>
          <label><input type="radio" name="rcop" value="aparte"> 📦 Guardar los míos aparte</label></div>
        <div class="swfld"></div></div>
      <footer><span class="sp"></span><button data-x>Cancelar</button><button class="primary" data-go>Continuar y recuperar</button></footer>`;
    const F = d.querySelector('.swfld'), go = d.querySelector('[data-go]');
    const draw = () => {
      F.innerHTML = op === 'commit' ? `<label class="swin">Mensaje <input value="${esc(msg)}" spellcheck="true" placeholder="Qué cambiaste (obligatorio)"></label><p class="swhelp">Se guardan en la rama con un mensaje (commit de todos tus cambios) y después se recupera.</p>`
        : `<p class="swhelp">Quedan como otro guardado («mis cambios · ${esc(now)}») para recuperarlos después; luego se recupera «${esc(txt)}».</p>`;
      const inp = F.querySelector('input'); if (inp) { inp.oninput = () => { msg = inp.value; go.disabled = !msg.trim(); }; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } }; inp.focus(); }
      go.disabled = op === 'commit' && !msg.trim();
    };
    d.querySelectorAll('[name=rcop]').forEach(r => r.onchange = () => { op = r.value; draw(); });
    d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
    go.onclick = async () => {
      if (go.disabled) return;
      go.disabled = true;
      ok = op === 'commit' ? await gitDo('commit', [], { mensaje: msg.trim(), todo: true })
        : await gitDo('apartar', clash, { mensaje: `mis cambios · ${now}`, modo: 'nuevos' });
      d.close();
    };
    d.showModal(); draw();
  });
}
// Aviso en la lista de cambios mientras haya choques de una recuperación
function gitRecoverBanner() {
  const x = gfRecover, n = gst.conflictos.length, b = document.createElement('div');
  b.className = 'grecov';
  b.innerHTML = `<b>⚔ ${n === 1 ? '1 archivo chocó' : `${n} archivos chocaron`} al recuperar «${esc(x.nombre)}»</b>
    <small>${x.pop ? 'El guardado se conserva hasta que lo resuelvas.' : 'La copia sigue guardada.'}</small>
    <div><button class="small primary" data-v>⚔ Ver y elegir</button><button class="small" data-u>↶ Deshacer la recuperación</button></div>`;
  b.querySelector('[data-v]').onclick = () => mergeChooseDialog();
  b.querySelector('[data-u]').onclick = gitRecoverUndo;
  return b;
}
async function gitRecoverUndo() {
  const x = gfRecover; if (!x) return;
  if (await ask('Deshacer la recuperación', `Los archivos de «${x.nombre}» vuelven a como estaban en tu último commit. El guardado sigue ahí para recuperarlo cuando quieras.`, ['Deshacer', 'Cancelar']) !== 'Deshacer') return;
  gfRecover = null;
  if (await gitDo('deshacer_recuperar', x.archivos.map(rel => ({ rel })))) { flash('↶ Recuperación deshecha; el guardado sigue ahí'); $('#dlg').open && $('#dlg').classList.contains('mg') && $('#dlg').close(); }
}
// Todos los choques resueltos: el guardado (si era «Recuperar») ya no hace falta
async function gitRecoverDone() {
  const x = gfRecover; gfRecover = null;
  if (!x?.pop) return flash('✓ Choques resueltos');
  const s = gst.stashes.find(y => y.hash === x.hash);
  if (s && await ask('Guardado recuperado', `Ya resolviste los choques: tus cambios de «${x.nombre}» están en tus archivos.\n¿Borrar el guardado? Ya no hace falta.`, ['Borrar el guardado', 'Dejarlo']) === 'Borrar el guardado')
    gitDo('borrar_stash', [], { rama: s.id }).then(ok => { if (!ok) return; flash('✓ Guardado borrado'); if (gfSel === x.hash) $('#gfDetail').innerHTML = ''; });
}
// 📦 Apartar: tabla de los archivos con cambios, cada uno con su casilla (todos marcados; con `solo`, solo ese), y un
// nombre ya puesto. Se apartan los marcados (git stash push -- …); los demás siguen en la rama.
function gitStashDialog(solo = null) {
  const fs = [...gst.conflictos, ...gst.preparados, ...gst.cambios].filter((f, i, a) => a.findIndex(x => x.rel === f.rel) === i);
  if (!fs.length) return flash('No hay cambios que apartar');
  const now = new Date().toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const on = new Set(solo ? [solo] : fs.map(f => f.rel)), d = $('#dlg');
  d.className = 'sets swd'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<header><b>📦 Guardar cambios aparte [stash]</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="swbody"><label class="gcopt2" style="margin:0 0 8px"><input type="checkbox" data-all> Todos (${fs.length})</label>
      <div class="swtab swsel"><table class="cbt"><thead><tr><th></th><th>#</th><th>Estado</th><th>Archivo</th><th>Carpeta</th><th>+</th><th>−</th></tr></thead><tbody>
        ${fs.map((f, i) => { const name = f.rel.split('/').pop(), dir = f.rel.slice(0, -name.length - 1);
          return `<tr data-rel="${esc(f.rel)}"><td><input type="checkbox"${on.has(f.rel) ? ' checked' : ''}></td><td class="mgn">${i + 1}</td>`
            + `<td><span class="gst" data-s="${esc(f.estado)}" title="${esc(GST_TXT[f.estado] || f.estado)}">${esc(f.estado)}</span></td>`
            + `<td class="cbf" title="${esc(f.rel)}">${esc(name)}</td><td class="cbd" title="${esc(dir)}">${esc(dir)}</td>`
            + `<td class="cbp">${f.mas == null ? '' : `+${f.mas}`}</td><td class="cbm2">${f.menos ? `−${f.menos}` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      <label class="swin" style="margin-top:12px">Nombre <input data-n value="${esc(`${gst.rama} · ${now}`)}" spellcheck="false"></label>
      <p class="swhelp" data-h></p></div>
    <footer><span class="sp"></span><button data-x>Cancelar</button><button class="primary" data-go></button></footer>`;
  const all = d.querySelector('[data-all]'), go = d.querySelector('[data-go]'), H = d.querySelector('[data-h]');
  const pl = k => `${k} archivo${k === 1 ? '' : 's'}`;
  const draw = () => {
    const k = on.size, rest = fs.length - k;
    all.checked = k === fs.length; all.indeterminate = k > 0 && k < fs.length;
    const named = !!d.querySelector('[data-n]').value.trim(); // el nombre es obligatorio: sin él no se sabe qué es cada guardado
    go.textContent = k ? `📦 Apartar ${pl(k)}` : '📦 Apartar'; go.disabled = !k || !named;
    H.textContent = !k ? 'Marca al menos un archivo.' : !named ? 'Escribe un nombre para reconocerlo en «Guardados aparte».' : rest ? `Se apartan ${pl(k)}; ${rest === 1 ? 'el otro sigue' : `los otros ${rest} siguen`} en tu rama. Se recuperan en «Guardados aparte».`
      : 'Se apartan todos; la rama queda limpia. Se recuperan en «Guardados aparte».';
  };
  d.querySelectorAll('tbody tr').forEach(r => {
    const c = r.querySelector('input');
    c.onchange = () => { c.checked ? on.add(r.dataset.rel) : on.delete(r.dataset.rel); draw(); };
    r.onclick = e => { if (e.target !== c) { c.checked = !c.checked; c.onchange(); } }; // clic en la fila = la casilla
  });
  all.onchange = () => { fs.forEach(f => all.checked ? on.add(f.rel) : on.delete(f.rel)); d.querySelectorAll('tbody input').forEach(c => c.checked = all.checked); draw(); };
  d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
  go.onclick = async () => {
    if (go.disabled) return;
    const name = d.querySelector('[data-n]').value.trim(), todos = on.size === fs.length, sel = fs.filter(f => on.has(f.rel));
    d.close();
    if (await gitDo('apartar', todos ? [] : sel, { mensaje: name, modo: 'nuevos' }))
      flash(`📦 ${todos ? 'Cambios apartados' : `${pl(sel.length)} apartado${sel.length === 1 ? '' : 's'}`} como «${name}»`);
  };
  d.querySelector('[data-n]').oninput = draw;
  d.onkeydown = e => { if (e.key === 'Enter' && e.target.matches('[data-n]')) { e.preventDefault(); go.click(); } };
  d.showModal(); draw(); d.querySelector('[data-n]').focus();
}
// 🏷 Nueva versión, en tres pestañas: «Versión» (tipo → número propuesto, nombre, nota, subir), «Qué incluye» (commits
// desde la última versión de esta rama, con «Usar como nota») y «Avanzado» (en qué commit y el comando de git).
// El número sigue el formato de la última versión: X.Y.Z (corrección sube Z, mejora Y, cambio grande X).
async function gitTagDialog() {
  const d = $('#dlg'), rem = gst.remotos.length > 0, remote = gst.remotos.includes('origin') ? 'origin' : gst.remotos[0];
  const n = gst.preparados.length + gst.cambios.length + gst.conflictos.length;
  d.className = 'sets swd tagd'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<header><b>🏷 Guardar versión [tag]</b><span class="sp"></span><span class="gc">${esc(projLabel(gst.ruta))} · ⎇ ${esc(gst.rama)}</span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="swbody"><p class="gc">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.showModal();
  let cs = [];
  try { cs = (await api(`/api/git/grafo?ruta=${encodeURIComponent(gst.ruta)}&todas=0`)).commits; } catch {}
  if (!d.open) return;
  // la última versión de esta rama: la primera etiqueta que aparece al bajar por su historial
  const tagOf = c => (c.refs || []).filter(r => r.startsWith('tag: ')).map(r => r.slice(5));
  const li = cs.findIndex(c => tagOf(c).length), last = li >= 0 ? tagOf(cs[li])[0] : null, lastC = li >= 0 ? cs[li] : null;
  const since = li >= 0 ? cs.slice(0, li) : cs, names = new Set((gst.etiquetas || []).map(t => t.nombre));
  const m = last && last.match(/^(\D*)(\d+)(?:\.(\d+))?(?:\.(\d+))?$/);
  const next = k => { // k: 0 corrección, 1 mejora, 2 cambio grande
    if (!m) return last ? '' : ['v1.0.0', 'v1.0.0', 'v1.0.0'][k];
    const [, p, a, b = '0', c = '0'] = m, X = +a, Y = +b, Z = +c;
    return p + (k === 2 ? `${X + 1}.0.0` : k === 1 ? `${X}.${Y + 1}.0` : `${X}.${Y}.${Z + 1}`);
  };
  const TIPOS = [['🔧 Corrección', 'arreglos pequeños'], ['✨ Mejora', 'algo nuevo que no rompe'], ['🔺 Cambio grande', 'cambia cómo se usa']];
  // ¿Qué marca esta versión? (el hito): va al principio del mensaje y su icono se ve en el panel izquierdo
  const HITOS = [['func', '✅', 'Versión funcional', 'todo probado y funcionando'], ['mod', '🧩', 'Fin de un módulo', 'terminé una parte'],
    ['cli', '📦', 'Entrega al cliente', ''], ['prod', '🚀', 'Puesta en producción', ''], ['resp', '💾', 'Respaldo antes de un cambio grande', ''], ['otro', '✎', 'Otro', 'escribirlo']];
  let tipo = 0, name = next(0) || '', nota = '', at = cs[0]?.hash || '', tab = 'ver', up = rem, hito = 'func', extra = '';
  const msg = () => { const [k, ic, t] = HITOS.find(h => h[0] === hito);
    const head = k === 'mod' ? `${ic} Fin del módulo${extra.trim() ? ': ' + extra.trim() : ''}` : k === 'otro' ? `${ic} ${extra.trim() || 'Otro'}` : `${ic} ${t}`;
    return head + (nota.trim() ? ` · ${nota.trim()}` : ''); };
  const when = c => c ? fmtRel(c.ts) : '';
  d.querySelector('.swbody').innerHTML = `
    <p class="tagintro">Un nombre fijo para un punto de tu proyecto: no se mueve aunque sigas trabajando.
      <span class="gc">${last ? `Última: ${esc(last)} · ${esc(when(lastC))}` : 'Aún no hay versiones en esta rama'}</span></p>
    <div class="tagtabs"><button data-t="ver">Versión</button><button data-t="inc">Qué incluye (${since.length})</button><button data-t="adv">Avanzado</button></div>
    <div class="tagbox"></div>`;
  const B = d.querySelector('.tagbox'), go = Object.assign(document.createElement('button'), { className: 'primary' });
  d.insertAdjacentHTML('beforeend', `<footer><span class="sp"></span><button data-x>Cancelar</button></footer>`);
  d.querySelector('footer').append(go); d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
  const check = () => !name ? ['bad', 'Escribe un nombre'] : /\s/.test(name) ? ['bad', '⚠ sin espacios'] : names.has(name) ? ['bad', '⚠ ya existe'] : ['ok', '✓ libre'];
  const cmd = () => `git tag -a ${name || '…'} -m "${msg().replace(/"/g, '\\"')}" ${at.slice(0, 7)}` + (up && rem ? `\ngit push ${remote} ${name || '…'}` : '');
  const foot = () => { const [k] = check(); go.disabled = k === 'bad' || !at; go.textContent = `🏷 Guardar ${name || 'versión'}`;
    const st = B.querySelector('.tagst'); if (st) { const [c, t] = check(); st.className = 'tagst ' + c; st.textContent = t; }
    const cm = B.querySelector('.tagcmd code'); if (cm) cm.textContent = cmd(); };
  const draw = () => {
    d.querySelectorAll('.tagtabs button').forEach(b => b.classList.toggle('on', b.dataset.t === tab));
    if (tab === 'ver') {
      const custom = tipo === -1;
      const hx = hito === 'mod' || hito === 'otro';
      B.innerHTML = `<label class="swin">¿Qué marca? <select data-hito>${HITOS.map(([k, ic, t, w]) => `<option value="${k}"${k === hito ? ' selected' : ''}>${ic} ${t}${w ? `: ${w}` : ''}</option>`).join('')}</select></label>
        ${hx ? `<label class="swin">${hito === 'mod' ? '¿Qué módulo?' : '¿Cuál?'} <input data-x2 value="${esc(extra)}" spellcheck="true" placeholder="${hito === 'mod' ? 'p. ej. facturación' : 'p. ej. demo para la reunión'}"></label>` : ''}
        <label class="swin">Número <select data-tipo>${last ? TIPOS.map(([t, w], k) => `<option value="${k}"${k === tipo ? ' selected' : ''}${next(k) ? '' : ' disabled'}>${t}: ${w}${next(k) ? ` → ${next(k)}` : ''}</option>`).join('')
          : `<option value="0"${tipo === 0 ? ' selected' : ''}>⭐ Primera versión → v1.0.0</option>`}
          <option value="-1"${custom ? ' selected' : ''}>✎ Personalizado</option></select></label>
        <label class="swin">Nombre <span class="tagname"><input data-n value="${esc(name)}" spellcheck="false" placeholder="v1.0.0"><span class="tagst"></span></span></label>
        <label class="swin">Nota <input data-m value="${esc(nota)}" spellcheck="true" placeholder="Opcional: qué trae esta versión"></label>
        <label class="gcopt2"><input type="checkbox" data-up${up && rem ? ' checked' : ''}${rem ? '' : ' disabled'}> Subirla también al servidor${rem ? '' : ' (este proyecto no tiene servidor)'}</label>
        ${n ? `<p class="tagwarn">⚠ ${n} archivo${n === 1 ? '' : 's'} sin commit no entra${n === 1 ? '' : 'n'} en esta versión.</p>` : ''}
        ${at !== cs[0]?.hash ? `<p class="tagwarn">⚠ Se pone en otro commit (${esc(at.slice(0, 7))}): ver «Avanzado».</p>` : ''}`;
      B.querySelector('[data-hito]').onchange = e => { hito = e.target.value; draw(); B.querySelector('[data-x2]')?.focus(); };
      B.querySelector('[data-x2]')?.addEventListener('input', e => { extra = e.target.value; foot(); });
      B.querySelector('[data-tipo]').onchange = e => { tipo = +e.target.value; if (tipo >= 0) { name = next(tipo); B.querySelector('[data-n]').value = name; } foot(); };
      B.querySelector('[data-n]').oninput = e => { name = e.target.value.trim(); tipo = (last ? TIPOS : [0]).findIndex((_, k) => next(k) === name); B.querySelector('[data-tipo]').value = String(tipo); foot(); };
      B.querySelector('[data-m]').oninput = e => { nota = e.target.value; foot(); };
      B.querySelector('[data-up]').onchange = e => { up = e.target.checked; foot(); };
    } else if (tab === 'inc') {
      B.innerHTML = `<div class="taginch"><span>${last ? `Desde ${esc(last)}` : 'Primera versión: todo el historial'}: ${since.length} commit${since.length === 1 ? '' : 's'}</span><span class="sp"></span>`
        + `${since.length ? '<button class="small" data-use>📋 Usar como nota</button>' : ''}</div>`
        + (since.length ? `<div class="taglist">${since.map(c => `<div><span class="gm">● ${esc(c.mensaje)}</span><span class="gc">${esc(c.autor)} · ${esc(when(c))}</span></div>`).join('')}</div>`
          : '<p class="gc">No hay commits nuevos desde la última versión.</p>');
      B.querySelector('[data-use]')?.addEventListener('click', () => { nota = since.map(c => c.mensaje).join(' · ').slice(0, 300); tab = 'ver'; draw(); flash('📋 Nota escrita con los commits'); });
    } else {
      B.innerHTML = `<label class="swin">En el commit <select data-at>${cs.slice(0, 20).map((c, k) => `<option value="${c.hash}"${c.hash === at ? ' selected' : ''}>${k ? '' : `Último de «${esc(gst.rama)}» · `}${c.corto} · ${esc(c.mensaje.slice(0, 60))} · ${esc(when(c))}</option>`).join('')}</select></label>
        <div class="tagcmd"><span class="gc">Comando</span><code></code><button class="ic" data-copy title="Copiar el comando">⧉</button></div>`;
      B.querySelector('[data-at]').onchange = e => { at = e.target.value; foot(); };
      B.querySelector('[data-copy]').onclick = () => copyText(cmd(), 'Comando copiado');
    }
    foot();
  };
  d.querySelectorAll('.tagtabs button').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
  go.onclick = async () => {
    if (go.disabled) return;
    d.close();
    if (!await gitDo('etiqueta', [], { rama: name, mensaje: msg(), modo: at })) return;
    flash(`🏷 Versión «${name}» guardada`);
    if (up && rem) gitLong('push_etiqueta', { rama: name });
  };
  d.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox') { e.preventDefault(); go.click(); } };
  draw(); B.querySelector('[data-n]')?.focus(); B.querySelector('[data-n]')?.select();
}
async function gitNewBranch() {
  const rama = await ask('Nueva rama [branch]', `Se crea desde «${gst.rama}» y pasas a ella:`, ['Crear', 'Cancelar'], { input: '' });
  if (rama?.trim()) gitDo('nueva_rama', [], { rama: rama.trim() });
}
async function gitSync() {
  if (!gst.remota) return gitPush(); // publicar la rama
  if (!gst.atras && !gst.adelante) return gitLong('fetch'); // al día: comprobar ahora
  const n = (k, w) => `${k} commit${k === 1 ? '' : 's'} ${w}`;
  if (await ask('Sincronizar', `¿Sincronizar «${gst.rama}» con ${gst.remota}? ` +
    [gst.atras && n(gst.atras, 'por traer'), gst.adelante && n(gst.adelante, 'por subir')].filter(Boolean).join(' y ') + '.',
    ['Sincronizar', 'Cancelar']) === 'Sincronizar') gitLong('sincronizar');
}
// Acción rápida: el servidor la hace y devuelve el estado nuevo. Los archivos van por su ruta relativa al repositorio.
async function gitDo(accion, files = [], extra = {}) {
  if (gbusy) return false; gbusy = true;
  try { const r = await api('/api/git/accion', { ruta: gst.ruta, accion, archivos: files.map(f => f.rel), ...extra }); gst = { ...r, ruta: gst.ruta }; gitDraw(); return true; }
  catch (e) { ask('Git', e.message, ['Entendido']); return false; }
  finally { gbusy = false; }
}
// Cambiar de rama. Si git se niega porque perdería cambios sin commit, se explica en español y se ofrece, como
// VS Code: llevar los cambios a la otra rama (stash → cambiar → recuperarlos) o guardarlos aparte en el stash.
// La rama está abierta en otra carpeta del mismo repositorio (git worktree, p. ej. homeshape y homeshape_calidad):
// git no deja abrirla en dos carpetas a la vez. Se explica y, si esa carpeta es un proyecto de DeskLens, se ofrece ir.
async function gitBranchElsewhere(rama, carpeta) {
  const norm = p => p.replace(/[\\/]+$/, '').toLowerCase().replace(/\//g, '\\');
  const p = (side?.proyectos || []).find(x => norm(x.ruta) === norm(carpeta)), nombre = carpeta.split(/[\\/]/).filter(Boolean).pop();
  const msg = `La rama «${rama}» ya está abierta en la carpeta ${carpeta}.\n\n${gst.nombre} y ${nombre} son dos carpetas del mismo repositorio ` +
    '(git las llama «worktrees»): comparten historial y ramas, pero cada carpeta tiene su rama abierta. Git no deja abrir la misma ' +
    'rama en dos carpetas a la vez, para que lo que editas en una no pise a la otra.' +
    (p ? `\n\nPara trabajar en «${rama}», ve al proyecto ${p.nombre}.` : `\n\nPara verla aquí, añade ${carpeta} como proyecto.`);
  const ir = p && `Ir a ${p.nombre}`;
  if (await ask('Rama abierta en otra carpeta', msg, p ? [ir, 'Cancelar'] : ['Entendido']) === ir) { LS('desklens.git.repo', p.ruta); gitLoad(); }
  return false;
}
async function gitSwitch(rama, modo = '', nombre = '') {
  if (gbusy) return false; gbusy = true;
  gitPending(rama);
  try {
    const r = await api('/api/git/accion', { ruta: gst.ruta, accion: 'cambiar_rama', rama, modo, mensaje: nombre });
    gst = { ...r, ruta: gst.ruta }; gitDraw(); loadSide();
    flash(modo === 'apartar' ? `✓ En «${rama}» · tus cambios quedaron en «Guardados aparte»${nombre ? ` como «${nombre}»` : ''}` : modo === 'llevar' ? `✓ En «${rama}» con tus cambios` : `✓ En «${rama}»`);
    return true;
  } catch (e) {
    gbusy = false;
    if (e.data?.codigo === 'rama_en_otra_carpeta') return gitBranchElsewhere(e.data.rama, e.data.carpeta);
    if (e.data?.codigo !== 'cambios_locales') { await ask('Git', e.message, ['Entendido']); gitLoad(); return false; }
    const fs = e.data.archivos, lista = fs.slice(0, 8).map(f => '• ' + f).join('\n') + (fs.length > 8 ? `\n… y ${fs.length - 8} más` : '');
    const llevar = `Llevarlos a «${rama}»`, apartar = 'Guardarlos aparte y cambiar';
    const c = await ask(`Cambiar a «${rama}»`, `${e.message}\n\n${lista}\n\n` +
      `· Guardarlos aparte: cambias con la rama limpia; los recuperas luego en ⎇ › «Recuperar cambios guardados».\n` +
      `· Llevarlos: cambias y tus cambios siguen contigo (si chocan con «${rama}», quedan en conflicto para resolverlos).`,
      [apartar, llevar, 'Cancelar']); // como «Stash & Checkout» de VS Code: lo más seguro primero
    if (c !== llevar && c !== apartar) { gitDraw(); return false; } // cancelado: vuelve a como estaba
    return gitSwitch(rama, c === llevar ? 'llevar' : 'apartar');
  } finally { gbusy = false; }
}
// Respuesta inmediata al clic (regla de reglas.md): la rama elegida se marca con ⏳ y el grafo se atenúa mientras git
// trabaja; gitDraw/gitGraphDraw lo dejan como corresponde al llegar la respuesta.
function gitPending(rama) {
  $('#gBranch').textContent = '⏳ ' + rama;
  for (const n of document.querySelectorAll('#gfBr .gfb')) {
    const hit = n.dataset.rama === rama; n.classList.toggle('on', hit);
    if (hit) (n.querySelector('.gbs') || n.appendChild(Object.assign(document.createElement('span'), { className: 'gbs' }))).textContent = '⏳ cambiando…'; // sin servidor la fila no lleva estado
  }
  $('#gfBr')?.classList.add('gfwait'); // mientras git trabaja, sin clics (ni derechos) sobre filas que van a cambiar
  const g = $('#gfGraph'); if (g) g.style.opacity = '.45';
}
async function gitDiscard(files) {
  const nuevos = files.filter(f => f.estado === 'U').length;
  const what = files.length === 1 ? `«${files[0].rel}»` : `${files.length} archivos`;
  if (await ask('Descartar cambios', `¿Descartar los cambios de ${what}? Vuelven a como están en el último commit.` +
    (nuevos ? ` ${nuevos === 1 ? 'Uno es nuevo: se envía' : `${nuevos} son nuevos: se envían`} a la papelera.` : ''),
    ['Descartar', 'Cancelar'], { danger: true }) !== 'Descartar') return;
  for (const f of files) if (tabs.includes(f.ruta) && !await askUnsaved(f.ruta)) return;
  if (await gitDo('descartar', files)) files.forEach(f => tabs.includes(f.ruta) && reloadFromDisk(f.ruta).catch(() => {}));
}
async function gitCommit() {
  const mensaje = $('#gMsg').value.trim();
  if (!mensaje) { $('#gMsg').focus(); return flash('Escribe el mensaje del commit'); }
  let todo = false;
  if (!gst.preparados.length) {
    if (!gst.cambios.length) return flash('No hay cambios para el commit');
    if (await ask('Commit', 'No hay cambios preparados. ¿Preparar todos los cambios y hacer el commit?', ['Preparar todo y hacer commit', 'Cancelar']) !== 'Preparar todo y hacer commit') return;
    todo = true;
  }
  if (await gitDo('commit', [], { mensaje, todo })) { $('#gMsg').value = ''; flash('✓ Commit hecho'); loadSide(); }
}
// Fusionar (merge, pull, pull desde, sincronizar) pisaría cambios sin commit: tabla ordenable de esos archivos (tus +/−,
// fecha y tamaño en el disco, qué hizo la otra rama y su último commit) y dos salidas que no pierden nada:
// commit solo de esos archivos y fusionar, o guardarlos aparte (stash), fusionar y volver a ponerlos.
let mbSort = (() => { try { return JSON.parse(LS('desklens.git.ordenBloq') || 'null') || { col: 'rel', dir: 1 }; } catch { return { col: 'rel', dir: 1 }; } })();
function gitMergeBlocked(accion, extra, data) {
  const d = $('#dlg'), dest = data.destino;
  const files = data.filas.map(f => { const name = f.rel.split('/').pop(); return { ...f, name, dir: f.rel.slice(0, -name.length - 1) }; });
  const total = () => `${files.length} archivo${files.length === 1 ? '' : 's'} · <i>+${files.reduce((a, f) => a + (f.mas || 0), 0)}</i> <em>−${files.reduce((a, f) => a + (f.menos || 0), 0)}</em>`;
  const when = ts => ts ? `${dayKey(ts)} ${hhmm(ts)} <span class="gc">(${fmtRel(ts)})</span>` : '—';
  const pm = (a, b) => a == null ? '<span class="gc">binario o nuevo</span>' : `<i>+${a}</i> <em>−${b}</em>`;
  const que = accion === 'fusionar' ? 'fusionar' : 'traer';
  d.className = 'sets mblk'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<header><b>No se puede ${que} «${esc(dest)}» todavía</b><span class="scount">⎇ ${esc(gst.rama || '')} ← ⎇ ${esc(dest)}${data.commits ? ` (${data.commits} commit${data.commits === 1 ? '' : 's'})` : ''}</span></header>
    <div class="mbbody"><p class="mbmsg">${esc(data.error)}</p>
      <div class="gdfil"><input type="search" placeholder="Filtrar…" spellcheck="false"><span class="gc mbtot"></span></div>
      <table class="gdtab"><thead><tr></tr></thead><tbody></tbody></table>
      <h4>¿Qué hago con tus cambios?</h4>
      <div class="mbopts"><section><b>💾 Commit y ${que}</b><p>Hace un commit solo con ${files.length === 1 ? 'este archivo' : 'estos archivos'} y luego ${que}. Si las dos versiones chocan, salen en «Conflictos» para elegir.</p>
          <label>Mensaje <input id="mbMsg" spellcheck="false" value="${esc(`Cambios en ${files.length === 1 ? files[0].name : files.length + ' archivos'} antes de ${que} ${dest}`)}"></label></section>
        <section><b>📦 Guardar aparte y ${que}</b><p>Los guarda (stash), ${que} y los vuelve a poner. Si chocan, quedan en «Conflictos»; una copia sigue guardada por si acaso (⎇ › «Recuperar cambios guardados»).</p></section>
</div><p class="gc mbhint">¿Algún cambio no te sirve? «↶ Descartar» en su fila lo quita (solo ese archivo); cuando no queda ninguno, se ${que} sola.</p></div>
    <footer><span class="ok">No se ha tocado nada.</span><div class="exp-actions"></div></footer>`;
  const run = (modo, more = {}) => { d.close(); gitLong(accion, { ...extra, modo, archivos: files.map(f => f.rel), ...more }); };
  d.querySelector('.exp-actions').append(
    Object.assign(button(`💾 Commit y ${que}`, () => { const m = $('#mbMsg').value.trim(); if (!m) return $('#mbMsg').focus(); run('commit', { mensaje: m }); }), { className: 'primary' }),
    button(`📦 Guardar aparte y ${que}`, () => run('apartar')), button('Cancelar', () => d.close()));
  // ↶ de una fila: descarta solo ese archivo (también lo preparado); sin filas, ya no choca nada y se fusiona
  const discard = async (f, btn) => {
    if (await ask('Descartar cambios', `¿Descartar tus cambios en «${f.rel}»? Vuelve a como está en el último commit` +
      (f.estado === 'U' ? ' (es nuevo: va a la papelera)' : '') + ' y se queda lo de «' + dest + '». No se puede deshacer.',
      ['Descartar', 'Cancelar'], { danger: true }) !== 'Descartar') return;
    if (tabs.includes(f.ruta) && !await askUnsaved(f.ruta)) return;
    btn.disabled = true; btn.textContent = '⏳';
    if (!await gitDo('descartar', [f], { modo: 'preparado' })) { btn.disabled = false; btn.textContent = '↶ Descartar'; return; }
    if (tabs.includes(f.ruta)) reloadFromDisk(f.ruta).catch(() => {});
    files.splice(files.indexOf(f), 1);
    if (files.length) return draw();
    d.close(); flash(`✓ Descartado · ${que === 'fusionar' ? 'fusionando' : 'trayendo'} «${dest}»…`); gitLong(accion, extra);
  };
  const cols = [['', ''], ['estado', 'Estado'], ['rel', 'Archivo'], ['dir', 'Carpeta'], ['mas', 'Tus cambios'], ['mtime', 'Modificado'], ['tam', 'Tamaño'], ['otra_fecha', `En «${dest}»`]];
  const head = d.querySelector('thead tr'), body = d.querySelector('tbody'), q = d.querySelector('.gdfil input');
  const draw = () => {
    head.innerHTML = cols.map(([k, t]) => `<th data-k="${k}" class="${k && mbSort.col === k ? 'on' : ''}${['mas', 'tam'].includes(k) ? ' num' : ''}">${esc(t)}${k ? `<span>${mbSort.col === k ? (mbSort.dir > 0 ? ' ▲' : ' ▼') : ''}</span>` : ''}</th>`).join('');
    d.querySelector('.mbtot').innerHTML = total();
    head.querySelectorAll('th[data-k]:not([data-k=""])').forEach(th => th.onclick = () => {
      mbSort = { col: th.dataset.k, dir: mbSort.col === th.dataset.k ? -mbSort.dir : 1 }; LS('desklens.git.ordenBloq', JSON.stringify(mbSort)); draw();
    });
    const w = q.value.trim().toLowerCase(), k = mbSort.col === 'rel' ? 'name' : mbSort.col;
    const list = files.filter(f => !w || f.rel.toLowerCase().includes(w)).sort((a, b) => {
      const x = a[k] ?? -1, y = b[k] ?? -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true })) * mbSort.dir;
    });
    body.innerHTML = '';
    for (const f of list) {
      const tr = document.createElement('tr'); tr.title = f.ruta;
      tr.innerHTML = `<td class="gact2"></td><td><span class="gst" data-s="${esc(f.estado)}">${esc(f.estado)}</span></td><td class="gn">${esc(f.name)}</td>`
        + `<td class="gc">${esc(f.dir || '·')}</td><td class="num">${pm(f.mas, f.menos)}</td><td>${when(f.mtime)}</td>`
        + `<td class="num gc">${f.tam == null ? '—' : fmtSize(f.tam)}</td>`
        + `<td><span class="gst" data-s="${esc(f.otra_estado)}">${esc(f.otra_estado)}</span> ${pm(f.otra_mas, f.otra_menos)}`
        + `${f.otra_fecha ? `<br><span class="gc">${dayKey(f.otra_fecha)} ${hhmm(f.otra_fecha)} · ${esc(f.otra_autor)}</span>` : ''}</td>`;
      const ver = button('Ver', () => { d.close(); compareDialog(f.ruta); }), abrir = button('Abrir', () => { d.close(); openTab(f.ruta, true); });
      const tirar = button('↶ Descartar', () => discard(f, tirar));
      ver.className = abrir.className = 'small'; tirar.className = 'small mbdis'; ver.title = 'Tu versión sin commit ↔ el último commit'; ver.disabled = abrir.disabled = f.tam == null;
      tirar.title = 'Quitar tus cambios de este archivo (vuelve al último commit)';
      tr.firstChild.append(ver, abrir, tirar); body.append(tr);
    }
    if (!list.length) body.innerHTML = `<tr><td colspan="8" class="gc">Ningún archivo coincide.</td></tr>`;
  };
  q.oninput = draw; draw();
  d.showModal();
}
// pull, push, fetch y merge: en la consola (su salida en vivo); al terminar, la vista y el árbol se ponen al día
function gitLong(accion, extra = {}) {
  const ruta = gst.ruta;
  const [rm, rb] = String(extra.rama || '').split(/\/(.*)/);
  const cmd = { pull: 'git pull --no-rebase', push: 'git push', fetch: 'git fetch --prune', fusionar: 'git merge --no-edit ' + extra.rama,
    probar: 'git ls-remote --heads origin', push_etiqueta: `git push origin refs/tags/${extra.rama}`, pull_desde: `git pull --no-rebase ${rm} ${rb}`, push_a: `git push ${rm} HEAD:${rb}`, pull_rama: `git fetch (actualizar ${extra.rama})`, push_rama: `git push ${extra.rama}`,
    sincronizar: 'git pull --no-rebase' + (gst.adelante ? ' && git push' : '') }[accion];
  // la consola se ve mientras corre y, si terminó bien, se oculta sola (la ejecución queda en su pestaña ✓ para verla);
  // si falló, o si ya estaba abierta antes, se queda como está
  const wasOpen = !$('#panel').hidden;
  // si fusionar pisaría cambios sin commit, el servidor no lanza nada y la ventana enseña la tabla (gitMergeBlocked)
  const start = () => api('/api/git/accion', { ruta, accion, ...extra }).catch(e => {
    if (e.data?.codigo === 'fusion_bloqueada') { e.handled = true; gitMergeBlocked(accion, extra, e.data); }
    throw e;
  });
  launch(start, `git ${accion} · ${gst.nombre}`, cmd,
    gst.repositorio, ruta, r => {
      gitLoad(); loadSide();
      if (r.codigo !== 0) return flash(`✗ git ${accion} falló: mira la consola`);
      flash(`✓ git ${accion} terminado · los detalles, en la consola`);
      if (!wasOpen) setTimeout(() => { if (curRun === r && !runsUI.some(x => !x.fin) && maxZone !== 'con') showPanel(false); }, 1500);
    });
}
async function gitPush() {
  const n = gst.adelante;
  if (gst.remota && !n) return flash('No hay commits por subir');
  const what = gst.remota ? `${n} commit${n === 1 ? '' : 's'} de «${gst.rama}» a ${gst.remota}` : `la rama «${gst.rama}» al remoto (queda enlazada)`;
  if (await ask('Push', `¿Subir ${what}?`, ['Subir', 'Cancelar']) === 'Subir') gitLong('push');
}
// Menú de la rama: cambiar, crear, fusionar otra en esta, fetch y deshacer el último commit (si no está subido)
// Menú de la rama actual (botón ⎇ de la vista Git, ⋯ de «Ramas de X» y clic derecho sobre ella). Nombres cortos; lo que
// hace cada opción va en su title. Fuera de la pantalla completa empieza por la lista para cambiar de rama.
const gitWeb = () => gst.servicio || 'el remoto';
const gitNo = title => ({ disabled: true, title });
// Ramas que se pueden fusionar en la actual: las otras locales y las que solo están en el remoto
const gitMergeable = () => [...gst.ramas.filter(b => b !== gst.rama),
  ...gst.ramas_remotas.filter(r => !gst.ramas.includes(r.split('/').slice(1).join('/')))];
// Clic en una rama del panel: cambiar a ella. Con cambios sin commit, primero una ventana con esos archivos en tabla
// y tres salidas: 📦 guardarlos aparte (con nombre), 🧳 llevarlos a la otra rama, o ✓ commit primero (con mensaje)
// y después cambiar. Abierta en otra carpeta del repositorio: explica y ofrece ir allí.
async function gitSwitchAsk(b) {
  if (gst.en_otra_carpeta?.[b]) return gitBranchElsewhere(b, gst.en_otra_carpeta[b]);
  const fs = [...gst.conflictos, ...gst.preparados, ...gst.cambios].filter((f, i, a) => a.findIndex(x => x.rel === f.rel) === i);
  if (!fs.length) return gitSwitch(b);
  const d = $('#dlg'), from = gst.rama, n = fs.length;
  const now = new Date().toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  let op = 'apartar';
  d.className = 'sets swd'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = `<header><b>⎇ Cambiar de «${esc(from)}» a «${esc(b)}»</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="swbody"><p class="swn">${n} archivo${n === 1 ? '' : 's'} con cambios sin commit</p>
      <div class="swtab"><table class="cbt"><thead><tr><th>#</th><th>Estado</th><th>Archivo</th><th>Carpeta</th><th>+</th><th>−</th></tr></thead><tbody>
        ${fs.map((f, i) => { const name = f.rel.split('/').pop(), dir = f.rel.slice(0, -name.length - 1);
          return `<tr><td class="mgn">${i + 1}</td><td><span class="gst" data-s="${esc(f.estado)}" title="${esc(GST_TXT[f.estado] || f.estado)}">${esc(f.estado)}</span></td>`
            + `<td class="cbf" title="${esc(f.rel)}">${esc(name)}</td><td class="cbd" title="${esc(dir)}">${esc(dir)}</td>`
            + `<td class="cbp">${f.mas == null ? (f.estado === 'D' ? '' : '<span class="gc">—</span>') : `+${f.mas}`}</td><td class="cbm2">${f.menos ? `−${f.menos}` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>
      <div class="swops">
        <label><input type="radio" name="swop" value="apartar" checked> 📦 Guardarlos aparte</label>
        <label><input type="radio" name="swop" value="llevar"> 🧳 Llevarlos a «${esc(b)}»</label>
        <label><input type="radio" name="swop" value="commit"> ✓ Commit primero</label></div>
      <div class="swfld"></div></div>
    <footer><span class="sp"></span><button data-x>Cancelar</button><button class="primary" data-go></button></footer>`;
  const F = d.querySelector('.swfld'), go = d.querySelector('[data-go]'), names = { apartar: `${from} · ${now}`, commit: '' };
  const draw = () => {
    F.innerHTML = op === 'llevar' ? `<p class="swhelp">Siguen contigo en «${esc(b)}»; si «${esc(b)}» cambió los mismos archivos, quedan en conflicto para resolverlos.</p>`
      : `<label class="swin">${op === 'apartar' ? 'Nombre' : 'Mensaje'} <input value="${esc(names[op])}" spellcheck="${op === 'commit'}" placeholder="${op === 'commit' ? 'Qué cambiaste (obligatorio)' : ''}"></label>
         <p class="swhelp">${op === 'apartar' ? 'Llegas a la rama limpia; se recuperan en «Guardados aparte».' : `Se hace commit de ${n === 1 ? 'este archivo' : `los ${n} archivos`} en «${esc(from)}» y después cambias a «${esc(b)}».`}</p>`;
    const inp = F.querySelector('input');
    if (inp) { inp.oninput = () => { names[op] = inp.value; ready(); }; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); run(); } }; inp.focus(); inp.select(); }
    go.textContent = op === 'commit' ? `✓ Commit y cambiar a «${b}»` : `⎇ Cambiar a «${b}»`;
    ready();
  };
  const ready = () => { go.disabled = op === 'commit' && !names.commit.trim(); };
  const run = async () => {
    if (go.disabled) return;
    d.close();
    if (op === 'apartar') return gitSwitch(b, 'apartar', names.apartar.trim() || `${from} · ${now}`);
    if (op === 'llevar') return gitSwitch(b, 'llevar');
    if (await gitDo('commit', [], { mensaje: names.commit.trim(), todo: true })) { flash('✓ Commit hecho'); loadSide(); return gitSwitch(b); } // si falla, no se cambia
  };
  d.querySelectorAll('[name=swop]').forEach(r => r.onchange = () => { op = r.value; draw(); });
  d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
  go.onclick = run;
  d.onkeydown = e => { if (e.key === 'Enter' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'BUTTON') { e.preventDefault(); run(); } };
  d.showModal(); draw();
}
// ⇆ Comparar otra rama con la tuya (doble clic en una rama). Solo lee. Arriba, en dos columnas, los commits que solo
// tiene cada una (clic: ver solo sus archivos; Ctrl+clic: varios; otro clic: quitar); abajo, los archivos distintos
// («En»: dónde cambiaron desde que se separaron; «Ver»: dos columnas). Abajo, fusionar o cambiar a ella.
async function gitCompareDialog(b) {
  const localOf = r => r.split('/').slice(1).join('/');
  const ref = gst.ramas.includes(b) ? b : gst.ramas_remotas.find(r => localOf(r) === b) || b, mine = gst.rama;
  const d = $('#dlg'); d.className = 'sets mg cmpb'; d.oninput = d.onchange = null; d.onclose = null;
  const shell = body => `<header><b>⇆ Comparar «${esc(b)}» con tu rama «${esc(mine)}»</b><span class="sp"></span>
      <button class="small" data-rev title="Ver la comparación desde el otro lado">⇄ Al revés</button><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="mgbody">${body}</div>
    <footer><button class="primary" data-merge>⤵ Fusionar «${esc(b)}» en «${esc(mine)}»…</button><button data-sw>⎇ Cambiar a «${esc(b)}»</button><span class="sp"></span><button data-x>Cerrar</button></footer>`;
  d.innerHTML = shell('<p class="gc">Comparando…</p>');
  const bind = () => {
    d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
    d.querySelector('[data-merge]').onclick = () => { d.close(); gitMerge(ref); };
    d.querySelector('[data-sw]').onclick = () => { d.close(); gitSwitchAsk(b); };
  };
  bind(); if (!d.open) d.showModal();
  let c;
  try { c = await api(`/api/git/comparar?ruta=${encodeURIComponent(gst.ruta)}&otra=${encodeURIComponent(ref)}`); }
  catch (e) { d.querySelector('.mgbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  const pl = (k, s, p = s + 's') => `${k} ${k === 1 ? s : p}`, sel = new Set();
  const commits = new Map([...c.solo_suya.map(x => [x.hash, { ...x, lado: 'suya' }]), ...c.solo_mia.map(x => [x.hash, { ...x, lado: 'mia' }])]);
  const enSuya = new Set(c.cambiados_suya), enMia = new Set(c.cambiados_mia);
  let rev = false, q = '', sk = 'rel', sdir = 1;
  const files = () => {
    if (!sel.size) return c.archivos.map(f => ({ ...f }));
    const by = new Map();
    for (const h of sel) for (const f of commits.get(h).archivos) {
      const x = by.get(f.rel) || by.set(f.rel, { rel: f.rel, estado: f.estado, mas: 0, menos: 0, commit: commits.get(h), binario: false }).get(f.rel);
      if (f.mas == null) x.binario = true; else { x.mas += f.mas; x.menos += f.menos; }
      x.aviso = commits.get(h).lado === 'suya' ? enMia.has(f.rel) && '⚠ también en la tuya' : enSuya.has(f.rel) && `⚠ también en «${b}»`;
    }
    return [...by.values()].map(x => x.binario ? { ...x, mas: null, menos: null } : x);
  };
  const draw = () => {
    const top = d.querySelector('.mgbody')?.scrollTop || 0;
    const sum = !c.n_suya && !c.n_mia ? `✓ «${esc(b)}» y «${esc(mine)}» están en el mismo punto: no hay nada que comparar.`
      : [c.n_suya ? `«${esc(b)}» tiene ${pl(c.n_suya, 'commit')} que tú no` : `«${esc(b)}» ya está entera en tu rama`,
        c.n_mia ? `tú tienes ${c.n_mia} que «${esc(b)}» no` : `tu rama ya está entera en «${esc(b)}»`, pl(c.archivos.length, 'archivo distinto', 'archivos distintos')].join(' · ');
    const col = lado => {
      const list = lado === 'suya' ? c.solo_suya : c.solo_mia, n = lado === 'suya' ? c.n_suya : c.n_mia;
      const t = lado === 'suya' ? `↓ Solo en «${esc(b)}» (${n})` : `↑ Solo en «${esc(mine)}» · tuya (${n})`;
      return `<div class="cbcol ${lado}"><h5>${t}</h5><div class="cbl">${list.length ? list.map(x => `<div class="cbc${sel.has(x.hash) ? ' on' : ''}" data-h="${x.hash}" title="${esc(x.hash.slice(0, 7))} · ${esc(x.autor)} · ${esc(dayKey(x.fecha))} ${hhmm(x.fecha)}\n\n${esc(x.mensaje)}\nClic: ver solo sus archivos · Ctrl+clic: varios">`
        + `<span class="cbm">${x.union ? '⤵ ' : ''}${esc(x.mensaje)}</span><span class="cba">${esc(x.autor)} · ${esc(fmtRel(x.fecha))}</span><span class="cbn">📄 ${x.archivos.length}</span></div>`).join('')
        + (n > list.length ? `<p class="gc cbmore">… y ${n - list.length} más antiguos</p>` : '') : '<p class="gc cbmore">Ninguno</p>'}</div></div>`;
    };
    const fs = files().filter(f => !q || plainTxt(f.rel).includes(plainTxt(q)));
    const key = f => sk === 'mas' ? f.mas ?? -1 : sk === 'menos' ? f.menos ?? -1 : sk === 'en' ? f.en || '' : sk === 'estado' ? f.estado : sk === 'dir' ? f.rel.slice(0, f.rel.lastIndexOf('/') + 1) : f.rel.split('/').pop().toLowerCase();
    fs.sort((x, y) => (key(x) > key(y) ? 1 : key(x) < key(y) ? -1 : 0) * sdir);
    const EN = { suya: `«${esc(b)}»`, tuya: 'tuya', las2: 'las 2' };
    const one = sel.size === 1 ? commits.get([...sel][0]) : null;
    const ftitle = !sel.size ? `Archivos distintos (${fs.length})` : one ? `Archivos de «${esc(one.mensaje)}» (${fs.length})` : `Archivos de ${sel.size} commits (${fs.length})`;
    const th = (k, t) => `<th data-k="${k}"${sk === k ? ` class="on"` : ''}>${t}${sk === k ? (sdir > 0 ? ' ▴' : ' ▾') : ''}</th>`;
    d.querySelector('.mgbody').innerHTML = `<p class="mgsum cbsum">${sum}</p>
      <div class="cbcols">${(rev ? ['mia', 'suya'] : ['suya', 'mia']).map(col).join('')}</div>
      <div class="cbfh"><h4>${ftitle}</h4>${sel.size ? `<button class="small" data-all>✕ Ver todos (${c.archivos.length})</button>` : ''}<span class="sp"></span><input class="cbq" placeholder="🔍 Filtrar…" value="${esc(q)}" spellcheck="false"></div>
      ${fs.length ? `<table class="cbt"><thead><tr><th>#</th>${th('estado', 'Estado')}${th('rel', 'Archivo')}${th('dir', 'Carpeta')}${sel.size ? '<th></th>' : th('en', 'Cambió en')}${th('mas', '+')}${th('menos', '−')}<th></th></tr></thead><tbody>`
        + fs.map((f, i) => { const name = f.rel.split('/').pop(), dir = f.rel.slice(0, -name.length - 1);
          const warn = sel.size ? f.aviso : f.en === 'las2' && '⚠ cambió en las 2: puede chocar al fusionar';
          return `<tr${warn ? ' class="cbw"' : ''}><td class="mgn">${i + 1}</td><td><span class="gst" data-s="${esc(f.estado)}" title="${esc(sel.size ? GST_TXT[f.estado] || f.estado : { A: `Solo está en «${b}»`, D: `Solo está en tu rama «${mine}»`, M: 'Está en las dos, con contenido distinto' }[f.estado] || f.estado)}">${esc(f.estado)}</span></td><td class="cbf" title="${esc(f.rel)}">${esc(name)}</td>`
            + `<td class="cbd" title="${esc(dir)}">${esc(dir)}</td><td class="cben">${sel.size ? (warn ? esc(warn) : '') : `<span class="en-${f.en}"${warn ? ` title="${esc(warn)}"` : ''}>${warn ? '⚠ ' : ''}${EN[f.en]}</span>`}</td>`
            + `<td class="cbp">${f.mas == null ? '<span class="gc">bin.</span>' : `+${f.mas}`}</td><td class="cbm2">${f.menos ? `−${f.menos}` : ''}</td><td><button class="small" data-ver="${esc(f.rel)}">Ver</button></td></tr>`; }).join('') + '</tbody></table>'
        : `<p class="gc">${q ? 'Ningún archivo coincide con el filtro.' : 'No hay archivos distintos.'}</p>`}`;
    const B = d.querySelector('.mgbody'); B.scrollTop = top;
    B.querySelectorAll('.cbc').forEach(r => r.onclick = e => {
      const h = r.dataset.h;
      if (e.ctrlKey) sel.has(h) ? sel.delete(h) : sel.add(h);
      else if (sel.size === 1 && sel.has(h)) sel.clear(); else { sel.clear(); sel.add(h); }
      draw();
    });
    B.querySelector('[data-all]')?.addEventListener('click', () => { sel.clear(); draw(); });
    const qi = B.querySelector('.cbq'); qi.oninput = () => { q = qi.value; draw(); const n = d.querySelector('.cbq'); n.focus(); n.setSelectionRange(q.length, q.length); };
    B.querySelectorAll('th[data-k]').forEach(t => t.onclick = () => { if (sk === t.dataset.k) sdir = -sdir; else { sk = t.dataset.k; sdir = 1; } draw(); });
    B.querySelectorAll('[data-ver]').forEach(x => x.onclick = () => {
      const f = fs.find(y => y.rel === x.dataset.ver);
      if (sel.size && f.commit) return mergeCommitView(f.commit, f, b); // antes → después de ese commit
      gitCompareFile(f, c, b, mine);
    });
  };
  d.querySelector('[data-rev]').onclick = () => { rev = !rev; draw(); };
  draw();
}
// «Ver» un archivo en la comparación de ramas: tu rama | la otra, en dos columnas con su barra de marcas
async function gitCompareFile(f, c, b, mine) {
  const d = dlg2(); d.className = 'mgv';
  d.innerHTML = `<header><button class="small" data-back>← Volver a la lista</button><b>${esc(f.rel)}</b><span class="gc">«${esc(mine)}» ↔ «${esc(b)}»</span><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header><div class="mgvbody"><p class="gc" style="padding:16px">Cargando…</p></div>`;
  d.querySelector('[data-x]').onclick = d.querySelector('[data-back]').onclick = () => d.close();
  if (!d.open) d.showModal();
  const ver = h => api(`/api/git/version?ruta=${encodeURIComponent(pjoin(gst.ruta, '_'))}&hash=${h}&rel=${encodeURIComponent(f.rel)}`).then(r => r.texto);
  let a, z;
  try { [a, z] = await Promise.all([f.estado === 'A' ? null : ver(c.mia_hash), f.estado === 'D' ? null : ver(c.otra_hash), loadMerge()]); }
  catch (e) { d.querySelector('.mgvbody').innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  d.querySelector('.mgvbody').innerHTML = `<p class="mglegend">A la izquierda el archivo en tu rama «${esc(mine)}»; a la derecha, en «${esc(b)}». En <span class="del">rojo</span> lo que no está en «${esc(b)}» y en <span class="add">verde</span> lo que «${esc(b)}» tiene de más.</p>
    ${mgSbs(a, z, `EN «${esc(b)}»`).replace('LO QUE TIENES AHORA', `EN TU RAMA «${esc(mine)}»`)}`;
  mgCenter(d); mgMarks(d);
}
async function gitMerge(b) {
  mergeOneDialog('fusionar', b); // pantalla única: nada se toca hasta «⤵ Fusionar»
}
function gitMergeMenu(anchor) {
  const bs = gitMergeable();
  if (!bs.length) return flash('No hay otras ramas que fusionar');
  openMenu(anchor, [{ head: `Fusionar en «${gst.rama}»` }, ...bs.map(b => [b, () => gitMerge(b), { title: `Traer los cambios de «${b}» a «${gst.rama}»` }])]);
}
function gitBranchMenu(anchor) {
  const web = gitWeb(), up = gst.remota, rem = gst.ramas_remotas, hasRemote = gst.remotos.length > 0;
  const remoteList = (head, verb, fn) => openMenu(anchor, [{ head }, ...rem.map(r => [r, () => fn(r), { title: `${verb} ${r}` }])]);
  openMenu(anchor, [
    ...(gitFullOn() ? [{ head: `${gst.rama} · estás aquí` }]
      : [{ head: 'Cambiar de rama' }, ...gst.ramas.map(b => [(b === gst.rama ? '✓ ' : '  ') + b + (gst.en_otra_carpeta?.[b] ? ` · abierta en ${gst.en_otra_carpeta[b].split(/[\\/]/).filter(Boolean).pop()}` : ''),
        () => b === gst.rama ? null : gst.en_otra_carpeta?.[b] ? gitBranchElsewhere(b, gst.en_otra_carpeta[b]) : gitSwitch(b)]), '-']),
    ['⇣  Pull', () => mergeOneDialog('pull'), up ? { title: `Traer los cambios de ${up}` } : gitNo('La rama no está enlazada a una rama remota')],
    ['⇣  Pull desde…', () => remoteList(`Traer a «${gst.rama}» los cambios de…`, 'Traer a la rama actual los cambios de', async r => {
      mergeOneDialog('pull_desde', r); // la pantalla única ya pregunta y dice qué llega
    }), rem.length ? { title: `Traer los cambios de otra rama remota a «${gst.rama}»` } : gitNo('No hay ramas remotas')],
    ['⇡  Push', gitPush, hasRemote ? { title: up ? `Subir tus commits a ${up}` : `Publicar «${gst.rama}» en ${web}` } : gitNo('Este repositorio no tiene remoto')],
    ['⇡  Push a…', () => openMenu(anchor, [{ head: `Subir «${gst.rama}» a…` },
      ...rem.map(r => [r, async () => {
        if (await ask('Push a', `¿Subir «${gst.rama}» a ${r}?`, ['Subir', 'Cancelar']) === 'Subir') gitLong('push_a', { rama: r });
      }, { title: `Subir la rama actual a ${r}` }]),
      ['＋  Otra rama nueva…', async () => {
        const n = await ask('Push a', `Nombre de la rama nueva en ${web} (se sube «${gst.rama}» con ese nombre):`, ['Subir', 'Cancelar'], { input: '' });
        if (n?.trim()) gitLong('push_a', { rama: (gst.remotos.includes('origin') ? 'origin' : gst.remotos[0]) + '/' + n.trim() });
      }]]), hasRemote ? { title: `Subir «${gst.rama}» a otra rama remota` } : gitNo('Este repositorio no tiene remoto')],
    ...(hasRemote ? [] : [['🔗  Conectar con un servidor…', () => { gfL.sinServidor = (gfL.sinServidor || []).filter(r => r !== gst.ruta); gfSave();
      gitFullOn() ? gitFullDraw() : gitFullOpen(); }, { title: 'GitHub, GitLab, un servidor propio o una carpeta de la red (opcional)' }]]),
    ['🔑  Iniciar sesión / comprobar acceso', () => gitLong('probar'), hasRemote ? { title: `Si hace falta entrar en ${web}, se abre su ventana (Git Credential Manager); DeskLens no ve la contraseña` } : gitNo('Este repositorio no tiene remoto')],
    ['⟳  Fetch', () => gitLong('fetch'), hasRemote ? { title: `Ver si hay novedades en ${web}, sin traer nada` } : gitNo('Este repositorio no tiene remoto')],
    '-',
    ['⤵  Fusionar otra rama…', () => gitMergeMenu(anchor), gitMergeable().length ? { title: `Traer los cambios de otra rama a «${gst.rama}»` } : gitNo('No hay otras ramas')],
    ['＋  Nueva rama aquí…', async () => {
      const rama = await ask('Nueva rama', `Se crea desde «${gst.rama}» y pasas a ella:`, ['Crear', 'Cancelar'], { input: '' });
      if (rama?.trim()) gitDo('nueva_rama', [], { rama: rama.trim() });
    }, { title: `Crear una rama desde «${gst.rama}» y pasar a ella` }],
    ['📦  Recuperar guardados…', () => openMenu(anchor, [{ head: 'Cambios guardados aparte (stash)' }, ...gst.stashes.map(st =>
      [`${st.mensaje.replace(/^On [^:]+: /, '')} · ${fmtRel(+st.fecha)}`, async () => {
        if (await ask('Recuperar cambios guardados', `¿Poner de nuevo en «${gst.rama}» estos cambios?\n${st.mensaje.replace(/^On [^:]+: /, '')}`,
          ['Recuperar', 'Cancelar']) === 'Recuperar' && await gitDo('recuperar_stash', [], { rama: st.id })) flash('✓ Cambios recuperados');
      }, { title: st.id }])]), gst.stashes.length ? { title: 'Volver a poner cambios que se guardaron aparte (stash)' } : gitNo('No hay cambios guardados aparte')],
    ['↶  Deshacer último commit', async () => {
      if (await ask('Deshacer el último commit', 'El commit se quita y sus cambios vuelven a «Preparados». Solo se puede si aún no lo has subido.',
        ['Deshacer commit', 'Cancelar'], { danger: true }) === 'Deshacer commit') gitDo('deshacer_commit');
    }, { title: 'Quitar el último commit si aún no está subido; sus cambios vuelven a «Preparados»' }],
    ['🙈  Archivos ignorados', () => { if (gitFullOn()) return gitTab('ign'); gfL.tab = 'ign'; gfSave(); gitFullOpen(); },
      { title: 'Ver qué ignora git (por .gitignore), cuánto pesa y qué regla lo ignora' }]]);
}
// Clic derecho sobre otra rama del panel izquierdo: cambiar, fusionar en la actual, y Pull/Push sin cambiarse a ella
function gitOtherBranchMenu(anchor, b, estado) {
  const web = gitWeb(), local = gst.ramas.includes(b), i = (gst.ramas_info || []).find(x => x.rama === b);
  const src = local ? b : gst.ramas_remotas.find(r => r.split('/').slice(1).join('/') === b) || b; // solo remota: se fusiona origin/b
  const tip = gst.puntas?.[b] || gst.puntas?.[src];
  openMenu(anchor, [{ head: `${b} · ${estado}` },
    ['⎇  Cambiar a esta rama', () => gitSwitchAsk(b), { title: local ? `Pasar a trabajar en «${b}»` : `Traerla de ${web} y pasar a trabajar en ella` }],
    ['⇆  Comparar con «' + gst.rama + '»…', () => gitCompareDialog(b), { title: 'Qué commits y archivos tiene cada una (doble clic en la rama)' }],
    ['👁  Ver su último commit en el historial', () => tip && gitShowCommit(tip), tip ? {} : gitNo('No se encontró su último commit')],
    ['⤵  Fusionar en ' + gst.rama, () => gitMerge(src), { title: `Traer los cambios de «${b}» a «${gst.rama}» (la rama actual)` }],
    '-',
    ['⇣  Pull', () => gitLong('pull_rama', { rama: b }), !local ? gitNo(`Aún no está en tu PC: «Cambiar a esta rama» la trae`)
      : i?.remota ? { title: `Actualizar «${b}» con ${i.remota} sin cambiarte a ella` } : gitNo('No está enlazada a una rama remota: no hay de dónde traer')],
    ['⇡  Push', () => gitLong('push_rama', { rama: b }), !local ? gitNo(`Ya está solo en ${web}`) : !gst.remotos.length ? gitNo('Este repositorio no tiene remoto')
      : { title: i?.remota ? `Subir «${b}» a ${i.remota} sin cambiarte a ella` : `Aún no está en ${web}: se publica y queda enlazada` }]]);
}
// Estado de un proyecto en HTML: rama en gris · ↓ por traer en azul · ↑ por subir en morado · al día en verde ·
// cambios en ámbar · «sin git» atenuado (selector de repositorio y lista de proyectos a pantalla completa)
function repoInfoHtml(g) {
  if (!g) return ''; if (!g.rama) return '<span class="mr-off">sin git</span>';
  return `<span class="mr-br">⎇ ${esc(g.rama)}</span>` + (g.remota && g.atras ? `<span class="mr-down">↓ ${g.atras} por traer</span>` : '')
    + (g.remota && g.adelante ? `<span class="mr-up">↑ ${g.adelante} por subir</span>` : '') + (g.remota && !g.atras && !g.adelante ? '<span class="mr-ok">✓ al día</span>' : '')
    + (g.cambios ? `<span class="mr-ch">${g.cambios} cambio${g.cambios === 1 ? '' : 's'}</span>` : '');
}
// Selector de repositorio con el estado de cada proyecto: rama, ↓ por traer, ↑ por subir y cambios sin commit
// Se abre al instante con el último estado conocido (gitSum) y lo pone al día detrás sin mover las filas.
let gitSum = null;
async function gitRepoMenu(anchor) {
  const fresh = api('/api/git/resumen').then(s => gitSum = s).catch(() => null), had = gitSum;
  const info = r => gitSum ? repoInfoHtml(gitSum.find(x => x.ruta === r)) : '<span class="mr-off">…</span>';
  const ps = [...(side?.proyectos || [])].sort((a, b) => !had?.find(x => x.ruta === a.ruta)?.rama - !had?.find(x => x.ruta === b.ruta)?.rama);
  const html = p => { const mark = p.ruta === gst?.ruta ? '✓' : ' ';
    return `<span class="mr-mark">${mark}</span><b class="mr-name">${esc(p.nombre)}</b>${p.lugar ? `<span class="mr-off">${esc(p.lugar)}</span>` : ''}${info(p.ruta)}`; };
  openMenu(anchor, [{ head: 'Proyecto' }, ...ps.map(p => [p.nombre, () => {
    LS('desklens.git.repo', p.ruta); gfSel = gfL.sel[p.ruta] || null; gfRestore = true;
    if ($('#gfRepo')) $('#gfRepo').innerHTML = `<b>⏳ ${esc(p.nombre)}</b><span>▾</span>`; // respuesta inmediata al clic
    $('#gfBr')?.classList.add('gfwait'); const g = $('#gfGraph'); if (g) g.style.opacity = '.45';
    gitLoad();
  }, { title: p.ruta, html: html(p) }])]);
  const m = $('#menu');
  if (await fresh && $('#menu') === m) {
    m.querySelectorAll('button[title]').forEach(b => { const p = ps.find(x => x.ruta === b.title); if (p) b.innerHTML = html(p); });
    m.place(); // ahora es más ancha: se vuelve a colocar para que no se salga de la ventana
  }
}
// Pestañas de proyectos en Git a pantalla completa: nombre + señales (↓ por traer, ↑ por subir, cambios, ✓ al día) y la
// rama debajo; el título dice todo. El proyecto abierto usa su estado en vivo (gst); los demás, el resumen (gitSum),
// que se pide como mucho cada 15 s. Los proyectos sin git no tienen pestaña (salvo el abierto): van en ▾ con todos.
let gitSumAt = 0;
function gitProjTabs() {
  const T = $('#gfTabs'); if (!T) return;
  if (Date.now() - gitSumAt > 15000) { gitSumAt = Date.now(); api('/api/git/resumen').then(s => { gitSum = s; gitProjTabs(); }).catch(() => {}); }
  const sum = r => gitSum?.find(x => x.ruta === r), now = gst?.ruta;
  const live = g => g && !g.error ? { rama: g.rama, remota: g.remota, atras: g.atras, adelante: g.adelante,
    cambios: g.preparados.length + g.cambios.length + g.conflictos.length } : null;
  const ps = (side?.proyectos || []).filter(p => p.ruta === now || !gitSum || sum(p.ruta)?.rama);
  const html = ps.map(p => {
    const g = p.ruta === now ? live(gst) || sum(p.ruta) : sum(p.ruta), on = p.ruta === now;
    const sig = !g ? '' : !g.rama ? '<i class="pt-off">sin git</i>'
      : (g.remota && g.atras ? `<i class="pt-down">↓${g.atras}</i>` : '') + (g.remota && g.adelante ? `<i class="pt-up">↑${g.adelante}</i>` : '')
        + (g.cambios ? `<i class="pt-ch">${g.cambios}</i>` : '') + (g.remota && !g.atras && !g.adelante && !g.cambios ? '<i class="pt-ok">✓</i>' : '');
    const tip = [p.nombre, p.ruta, g?.rama ? `⎇ ${g.rama}` + (g.remota ? ` ↔ ${g.remota}` : ' · sin remoto') : '',
      g?.remota && g.atras ? `↓ ${g.atras} por traer` : '', g?.remota && g.adelante ? `↑ ${g.adelante} por subir` : '',
      g?.cambios ? `${g.cambios} cambio${g.cambios === 1 ? '' : 's'} sin commit` : '', g?.remota && !g.atras && !g.adelante ? '✓ al día con el servidor' : ''].filter(Boolean).join('\n');
    return `<button class="gfpt${on ? ' on' : ''}" data-ruta="${esc(p.ruta)}" title="${esc(tip)}"><span class="pt1"><b>${esc(p.nombre)}</b>${sig}</span>`
      + `<span class="pt2">${g?.rama ? '⎇ ' + esc(g.rama) : g ? '' : '…'}</span></button>`;
  }).join('');
  const box = T.querySelector('.gfpts');
  if (box.dataset.h !== html) {
    box.dataset.h = html; box.innerHTML = html;
    box.querySelectorAll('.gfpt').forEach(b => b.onclick = () => {
      if (b.classList.contains('on')) return;
      LS('desklens.git.repo', b.dataset.ruta); gfSel = gfL.sel[b.dataset.ruta] || null; gfRestore = true;
      box.querySelectorAll('.gfpt.on').forEach(x => x.classList.remove('on')); b.classList.add('on', 'wait'); // respuesta al clic
      $('#gfBr')?.classList.add('gfwait'); const g = $('#gfGraph'); if (g) g.style.opacity = '.45';
      gitLoad();
    });
  }
  const on = box.querySelector('.gfpt.on'); // al cambiar de proyecto, la abierta a la vista (el refresco no mueve lo desplazado a mano)
  if (box.dataset.now !== now) box.dataset.now = now; else return;
  if (on && (on.offsetLeft < box.scrollLeft || on.offsetLeft + on.offsetWidth > box.scrollLeft + box.clientWidth))
    box.scrollLeft = on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2;
}
