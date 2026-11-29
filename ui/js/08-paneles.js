// ---------- (i) información del archivo ----------
const META_NAMES = { creator: 'Autor', lastModifiedBy: 'Modificado por', title: 'Título', subject: 'Asunto', created: 'Creado',
  modified: 'Modificado', revision: 'Revisión', Title: 'Título', Author: 'Autor', Creator: 'Programa', Producer: 'Generado con',
  CreationDate: 'Creado', ModDate: 'Modificado' };
const IDX_NAMES = { ok: 'indexado', binario: 'solo el nombre (archivo binario)', pdf_pendiente: 'PDF pendiente de leer',
  pdf_sin_texto: 'PDF sin texto (¿escaneado?)', error: 'error al leerlo', pendiente: 'aún no indexado' };
// Modal ⓘ Información del archivo (/api/info): datos del disco, del texto, de git y propiedades del documento.
async function infoDialog(path) {
  let m;
  try { m = await api('/api/info?ruta=' + encodeURIComponent(path)); } catch (e) { return ask('Información', e.message, ['Entendido']); }
  const fd = t => new Date(t * 1000).toLocaleString(), iso = v => /^\d{4}-\d\d-\d\dT/.test(v) ? new Date(v).toLocaleString() : v;
  const rows = list => '<dl>' + list.filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join('') + '</dl>';
  const g = m.git, dot = `<span class="gd" data-g="${g.estado}"></span>`;
  let html = `<b>Información · ${esc(m.nombre)}</b><h4>${m.carpeta ? 'Carpeta' : 'Archivo'}</h4>` + rows([
    ['Ruta', esc(m.ruta)],
    ['Tamaño', fmtSize(m.tam) + (m.lineas ? ` · ${m.lineas} líneas · ${m.palabras} palabras` : '')],
    ['Tipo', esc((m.extension || '(sin extensión)') + (m.codificacion ? ` · ${m.codificacion} · ${m.eol}` : ''))],
    ['Creado', fd(m.creado)], ['Modificado', fd(m.modificado)], ['Último acceso', fd(m.accedido)],
    ['Atributos', esc(m.atributos.join(', '))]]);
  const doc = Object.entries(m.documento);
  if (doc.length) html += `<h4>${m.carpeta ? 'Contenido' : 'Documento'}</h4>` + rows(doc.map(([k, v]) => [META_NAMES[k] || k, esc(String(iso(v)))]));
  html += '<h4>Git</h4>' + rows([
    ['Estado', `${dot} ${esc(g.texto)}`], ['Repositorio', g.repositorio && esc(g.repositorio)], ['Rama', g.rama && esc(g.rama)],
    ['Último commit', g.ultimo && esc(`${g.ultimo.hash} · ${g.ultimo.autor} · ${g.ultimo.fecha}`) + `<br><i>${esc(g.ultimo.mensaje || '')}</i>`],
    [m.carpeta ? 'Commits de la carpeta' : 'Commits del archivo', g.repositorio && esc(g.commits)],
    ['Añadido por', g.creado_por && esc(`${g.creado_por.autor} · ${g.creado_por.fecha}`)]]);
  html += '<h4>Índice de búsqueda</h4>' + rows([['Estado', esc(IDX_NAMES[m.indice.estado] || m.indice.estado)],
    ['Páginas leídas', m.indice.paginas], ['Indexado', m.indice.fecha && fd(m.indice.fecha)]]);
  const d = $('#dlg');
  d.className = 'wide info'; d.oninput = d.onchange = null; d.onclose = null;
  // solo lectura: copiar, mostrar en carpeta y comparar están en el menú del (i)
  d.innerHTML = html + '<div class="infoacts"><div class="exp-actions"></div></div>';
  d.querySelector('.exp-actions').append(Object.assign(button('Cerrar', () => d.close()), { className: 'primary' }));
  d.showModal();
}

// ---------- índice: estado abajo a la izquierda, modal con detalles y lectura de PDFs en segundo plano ----------
let idxInfo = null;
const pdfWork = { actual: '', pagina: 0, total: 0 };
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
// Pregunta al servidor por el índice cada 2 s mientras trabaja y cada 15 s si está quieto, para la barra de estado.
async function idxPoll() {
  try { idxInfo = await api('/api/indice'); } catch { idxInfo = null; }
  drawIdx();
  setTimeout(idxPoll, idxInfo?.fase === 'indexando' || pdfWork.actual ? 2000 : 15000);
}
// Texto de la barra de estado sobre el índice: «Indexando N / M», el PDF que se está leyendo o «✓ Índice al día».
function drawIdx() {
  const E = $('#idx');
  if (!idxInfo) { E.textContent = ''; return; }
  const busy = idxInfo.fase === 'indexando' || pdfWork.actual;
  const text = idxInfo.fase === 'indexando' ? `Indexando ${idxInfo.hechos} / ${idxInfo.total}`
    : pdfWork.actual ? `Leyendo PDF · ${pdfWork.actual.split(/[\\/]/).pop()} · pág. ${pdfWork.pagina} / ${pdfWork.total}`
    : idxInfo.fase === 'error' ? 'Índice: error' : idxInfo.fase === 'esperando' ? 'Índice: preparando…'
    : `Índice al día · ${idxInfo.archivos} archivos`;
  E.innerHTML = `<span class="${busy ? 'spin' : ''}">${busy ? '⟳' : '✓'}</span> <span></span>`;
  E.lastChild.textContent = text;
  if ($('#dlg').open && $('#dlg').dataset.kind === 'idx') fillIdx();
}
$('#idx').onclick = () => {
  const d = $('#dlg');
  d.className = 'ix'; d.oninput = d.onchange = null; d.dataset.kind = 'idx';
  d.onclose = () => { d.dataset.kind = ''; };
  fillIdx(); d.showModal();
};
// Errores del índice en español (el original va entre paréntesis)
const IDX_ERR = [[/missing pdf/i, 'No se encontró el PDF'], [/invalid pdf/i, 'PDF dañado'], [/not a zip/i, 'No es un Word válido o está dañado'],
  [/permission|acceso denegado/i, 'Sin permiso para leerlo'], [/no such file|cannot find|no se encuentra/i, 'Ya no existe'], [/password/i, 'Tiene contraseña']];
// Grupos de la barra «Qué hay en el índice»: estado → [color, nombre, explicación]
const IDX_GRP = [['ok', '#2f9e44', 'Con texto', 'se encuentran por nombre y por contenido'],
  ['binario', 'var(--navy)', 'Solo el nombre', 'imágenes y otros binarios: no tienen texto que leer'],
  ['pdf_pendiente', '#c08a00', 'PDF por leer', 'se leen aparte, página a página'],
  ['pdf_sin_texto', '#8a8a8a', 'PDF sin texto', '¿escaneado? solo se encuentra por el nombre'],
  ['pendiente', '#b8b8b8', 'Aún sin indexar', ''],
  ['error', '#d33', 'Con error al leerlos', 'ver abajo']];
// Contenido del modal del índice (se rehace con cada sondeo: se conserva el scroll y «Cómo funciona» abierto o cerrado).
// Arriba la tarjeta de estado; en medio, con su propio scroll, lo que hay y los errores; abajo «Cerrar» siempre a la vista.
function fillIdx() {
  const i = idxInfo || {}, d = $('#dlg'), n = x => (+x || 0).toLocaleString('es');
  const fd = t => { if (!t) return '—'; const x = new Date(t * 1000); return (x.toDateString() === new Date().toDateString() ? 'hoy ' : x.toLocaleDateString('es') + ' ') + x.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }); };
  const est = i.por_estado || {}, total = i.archivos || 0, busy = i.fase === 'indexando';
  const scroll = d.querySelector('.ixbody')?.scrollTop || 0, how = d.querySelector('.ixhow')?.open ?? false;
  const dur = i.inicio && i.fin && i.fin >= i.inicio ? Math.round((i.fin - i.inicio) / 60) : null;
  const next = i.fin && !busy ? fd(i.fin + (AJ.indice_repaso_min || 5) * 60) : null;
  const card = busy
    ? `<div class="ixcard busy"><b><span class="spin">⟳</span> Indexando ${n(i.hechos)} / ${n(i.total)}</b>
        <progress max="${i.total || 1}" value="${i.hechos || 0}"></progress><small title="${esc(i.actual || '')}">${esc(i.actual || '')}</small></div>`
    : i.fase === 'error' ? `<div class="ixcard err"><b>⚠️ El índice se detuvo por un error</b><small>${esc(i.actual || '')}</small></div>`
    : i.fase === 'esperando' ? `<div class="ixcard"><b>⏳ Preparando el índice…</b><small>Empieza en unos segundos.</small></div>`
    : `<div class="ixcard ok"><b>✓ Al día · ${n(total)} archivos</b>
        <small>Última pasada: ${fd(i.inicio)}${dur !== null ? `, duró ${dur < 1 ? 'menos de 1 min' : dur + ' min'}` : ''}${next ? ` · próxima hacia las ${next.replace(/^hoy /, '')}` : ''}</small></div>`;
  const grp = IDX_GRP.filter(([k]) => est[k]), other = Object.keys(est).filter(k => !IDX_GRP.some(g => g[0] === k));
  const bar = grp.map(([k, c, t]) => `<i style="flex:${est[k]};background:${c}" title="${t}: ${n(est[k])}"></i>`).join('');
  const legend = grp.map(([k, c, t, why]) => `<div><i style="background:${c}"></i><b>${n(est[k])}</b><span>${t}${why ? ` <small>· ${why}</small>` : ''}</span></div>`).join('')
    + other.map(k => `<div><i></i><b>${n(est[k])}</b><span>${esc(IDX_NAMES[k] || k)}</span></div>`).join('');
  const tipos = i.por_tipo || [], top = Math.max(1, ...tipos.map(t => t[1]));
  const errs = i.errores || [];
  d.innerHTML = `<header><b>Índice de búsqueda</b><span class="sp"></span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="ixbody">${card}
      <p class="ixcpu">Usa como máximo el ${AJ.indice_cpu || 20} % del procesador · repasa cada ${AJ.indice_repaso_min || 5} min · <a data-sets>⚙ Ajustes</a></p>
      <details class="ixhow"${how ? ' open' : ''}><summary>Cómo funciona</summary><ol>
        <li>Recorre tus proyectos y archivos sueltos (sin la carpeta interna <code>.git</code>).</li>
        <li>Lee el texto de cada archivo y lo guarda en <code>historial\\indice.db</code>. Los PDF los lee la ventana aparte, página a página.</li>
        <li>🔍 Buscar y el filtro del explorador usan lo guardado: no abren los archivos al buscar, por eso son rápidos.</li></ol>
        <p>Cada ${AJ.indice_repaso_min || 5} minutos repasa solo lo que cambió (por fecha y tamaño), y el vigilante avisa al momento de lo que cambias con otros programas. Si cierras DeskLens, sigue donde se quedó.</p></details>
      <h4>Qué hay en el índice</h4><div class="ixbar">${bar}</div><div class="ixleg">${legend}</div>
      <h4>PDF</h4><p class="ixpdf">${n(i.pdf_paginas)} páginas leídas · ${n(est.pdf_pendiente)} pendientes · ${pdfWork.actual ? `leyendo ${esc(pdfWork.actual.split(/[\\/]/).pop())} (pág. ${pdfWork.pagina} / ${pdfWork.total})` : 'ninguno en lectura ahora'}</p>
      ${tipos.length ? `<h4>Por tipo</h4><div class="ixtipos">${tipos.map(([k, v]) => `<div><span>${esc(k)}</span><b>${n(v)}</b><i style="width:${Math.max(1, v / top * 100)}%"></i></div>`).join('')}</div>` : ''}
      ${errs.length ? `<h4>Errores (${errs.length}${errs.length >= 30 ? ', los últimos' : ''})</h4><div class="ixerrs">${errs.map(([p, e]) => {
        const msg = IDX_ERR.find(([re]) => re.test(e || ''))?.[1], pr = side.proyectos.find(x => under(p, x.ruta));
        const where = pr ? [projLabel(pr.ruta), ...relPath(p).split(/[\\/]/).slice(0, -1)] : [p.replace(/[\\/][^\\/]*$/, '')];
        return `<div><b title="${esc(p)}">⚠ ${esc(p.split(/[\\/]/).pop())}</b><button class="ic" data-show="${esc(p)}" title="Mostrar en carpeta">📁</button>
          <small title="${esc(p)}">${esc(where.join(' › '))}</small>
          <span>${msg ? `${msg} <small>(${esc(e)})</small>` : esc(e || '')}</span></div>`; }).join('')}</div>` : ''}
    </div>
    <footer><small>${fmtSize(i.tam_db || 0)} · historial\\indice.db</small><span class="sp"></span><button class="primary" data-x>Cerrar</button></footer>`;
  d.querySelectorAll('[data-x]').forEach(b => b.onclick = () => d.close());
  d.querySelector('[data-sets]').onclick = () => { d.dataset.kind = ''; settingsDialog(); };
  d.querySelectorAll('[data-show]').forEach(b => b.onclick = () => api('/api/mostrar', { ruta: b.dataset.show }).catch(e => ask('Mostrar en carpeta', e.message, ['Entendido'])));
  d.querySelector('.ixbody').scrollTop = scroll;
}
// Los PDF los lee la ventana con pdf.js (Python no puede sin instalar nada), uno a uno y sin acaparar
async function pdfWorker() {
  for (;;) {
    let next = null, lib = null;
    try { next = await api('/api/indice/pdf'); lib = next.ruta && await loadPdfJs(); } catch { next = null; }
    if (!next?.ruta || !lib) { pdfWork.actual = ''; await sleep(60000); continue; }
    Object.assign(pdfWork, { actual: next.ruta, pagina: 0, total: 0 });
    const paginas = []; let error = null;
    try {
      const doc = await lib.getDocument(raw(next.ruta)).promise;
      pdfWork.total = doc.numPages;
      for (let n = 1; n <= doc.numPages; n++) {
        pdfWork.pagina = n;
        if (n % 5 === 1) drawIdx();
        const t0 = performance.now();
        const tc = await (await doc.getPage(n)).getTextContent();
        paginas.push({ n, texto: tc.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('') });
        // mismo freno que el indexador: con «Uso máximo del procesador» al 20 %, 1 de trabajo y 4 de descanso
        const pct = AJ.indice_cpu || 20;
        await sleep(Math.max(15, (performance.now() - t0) * (100 - pct) / pct));
      }
      doc.destroy();
    } catch (e) { error = String(e?.message || e).slice(0, 300); }
    await api('/api/indice/pdf', { ruta: next.ruta, mtime: next.mtime, paginas, error }).catch(() => {});
    pdfWork.actual = ''; drawIdx();
  }
}

// ---------- avisos: plantillas, archivar bitácora, proyecto no encontrado ----------
const OPTIONAL_IA = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md'];
// Aviso «Sin reglas / Sin bitácora»: crea reglas.md y bitacora.md (y AGENTS/CLAUDE/GEMINI.md si se marcan)
// desde plantillas/, con la descripción y la tecnología del proyecto ya rellenas.
async function templateDialog(p) {
  const info = await api('/api/plantilla?ruta=' + encodeURIComponent(p.ruta));
  const d = $('#dlg');
  d.innerHTML = `<b></b>
    <label class="fld">Descripción <input id="tDesc" placeholder="Una frase: qué es el proyecto"></label>
    <label class="fld">Tecnología <input id="tTec"></label>
    <div id="tFiles"></div><pre id="tPrev"></pre><p id="tNote" class="ok"></p>
    <div class="exp-actions"><button class="primary" id="tOk"></button><button id="tNo">Cancelar</button></div>`;
  d.className = 'wide';
  d.querySelector('b').textContent = 'Crear desde plantilla · ' + info.proyecto;
  $('#tTec').value = info.tecnologia;
  const F = $('#tFiles');
  for (const a of info.archivos) {
    // AGENTS.md / CLAUDE.md / GEMINI.md: opcionales, solo sirven si se usa esa IA directamente en la carpeta del proyecto
    const optional = OPTIONAL_IA.includes(a.nombre);
    const note = a.existe ? 'ya existe → no se toca' : optional ? 'opcional: solo si usas esa IA dentro de la carpeta' : 'se creará';
    F.insertAdjacentHTML('beforeend', `<label class="frow"><input type="checkbox" value="${a.nombre}" ${a.existe ? 'disabled' : optional ? '' : 'checked'}>` +
      `<span>${a.nombre}</span><span class="ok">${note}</span></label>`);
  }
  $('#tNote').textContent = 'DeskLens solo necesita reglas.md y bitacora.md.';
  const fill = t => t.replaceAll('{{proyecto}}', info.proyecto)
    .replaceAll('{{descripcion}}', $('#tDesc').value.trim() || '(descripción)')
    .replaceAll('{{tecnologia}}', $('#tTec').value.trim() || 'sin definir')
    .replaceAll('{{fecha}}', new Date().toLocaleDateString('sv'));
  const selected = () => {
    const sel = [...F.querySelectorAll('input:checked')].map(i => i.value);
    $('#tPrev').hidden = !sel.length;
    if (sel.length) $('#tPrev').textContent = `Vista previa de ${sel[0]}:\n\n` + fill(info.plantillas[sel[0]]);
    $('#tOk').textContent = `Crear ${sel.length} archivo${sel.length === 1 ? '' : 's'}`;
    $('#tOk').disabled = !sel.length;
    return sel;
  };
  d.oninput = d.onchange = selected; selected();
  d.onclose = null;
  $('#tNo').onclick = () => d.close();
  $('#tOk').onclick = async () => {
    const r = await api('/api/plantilla', { ruta: p.ruta, archivos: selected(), descripcion: $('#tDesc').value, tecnologia: $('#tTec').value });
    d.close(); await loadSide();
    const first = r.creados.includes('reglas.md') ? 'reglas.md' : r.creados[0];
    if (first) openTab(pjoin(p.ruta, first), true);
  };
  d.showModal(); $('#tDesc').focus();
}
// Aviso «Bitácora grande»: explica qué entradas se mueven a bitacora/AAAA.md y lo hace si se acepta.
async function archiveDialog(p) {
  const a = await api('/api/archivar?ruta=' + encodeURIComponent(p.ruta));
  const years = Object.entries(a.mover), total = years.reduce((s, [, n]) => s + n, 0);
  if (!total) return ask('Archivar bitácora', `bitacora.md tiene ${a.lineas} líneas, pero no hay entradas fechadas que mover: se conservan las ${a.quedan} más recientes.`, ['Entendido']);
  const msg = `bitacora.md tiene ${a.lineas} líneas.\nSe quedan las ${a.quedan} entradas más recientes.\nSe mueven ${total} entradas antiguas:\n` +
    years.map(([y, n]) => `   → bitacora/${y}.md   ${n} entrada${n === 1 ? '' : 's'}`).join('\n') + '\n\nSi esos archivos existen, se añaden. Nada se borra.';
  if (await ask('Archivar bitácora · ' + p.nombre, msg, ['Archivar', 'Cancelar']) !== 'Archivar') return;
  await api('/api/archivar', { ruta: p.ruta }); loadSide();
}
async function removeMissing(p) {
  if (await ask('Proyecto no encontrado', `${p.ruta} ya no existe o el disco no está conectado.`, ['Quitar de DeskLens', 'Cancelar']) === 'Quitar de DeskLens')
    api('/api/quitar', { ruta: p.ruta }).then(loadSide);
}

// ---------- explorador para añadir proyectos y sueltos ----------
// Solo lista nombres; el contenido sigue siendo legible únicamente dentro de lo añadido.
// Tres columnas: lugares | lista de la carpeta (filtro, teclado) | qué se añade como proyecto y qué como sueltos.
let ex = null, exSel = null, exCur = 0;
const exFiles = new Map(); // ruta → elemento marcado (se conserva aunque se cambie de carpeta)
// Explorador «Añadir»: carga una carpeta (sin ruta: la última usada) y lo dibuja.
async function explore(ruta) {
  try { ex = await api('/api/explorar' + (ruta === undefined ? '' : '?ruta=' + encodeURIComponent(ruta))); }
  catch (e) { return ask('No se puede abrir esa carpeta', e.message, ['Entendido']); }
  exSel = null; exCur = 0; $('#expFind').value = ''; drawExplorer();
}
// Lo que se añadiría como proyecto: la carpeta seleccionada o, si no hay, la carpeta en la que se está
const exTarget = () => exSel || (ex.ruta ? { ruta: ex.ruta, nombre: ex.migas.at(-1)?.nombre, tipo: ex.tipo, avisos: ex.avisos, estado: ex.estado } : null);
const lowPath = r => r.toLowerCase().replace(/[\\/]+$/, '');
const projOf = r => ex.proyectos.filter(p => under(r, p.ruta)).sort((a, b) => b.ruta.length - a.ruta.length)[0];
const exShown = () => { const q = plainTxt($('#expFind').value.trim()); return ex.items.filter(i => !q || plainTxt(i.nombre).includes(q)); };
const EXT_TYPE = { xlsx: ['📊', 'Excel'], xls: ['📊', 'Excel'], csv: ['📊', 'CSV'], docx: ['📝', 'Word'], doc: ['📝', 'Word'],
  pdf: ['📕', 'PDF'], pptx: ['📽', 'PowerPoint'], png: ['🖼', 'Imagen'], jpg: ['🖼', 'Imagen'], jpeg: ['🖼', 'Imagen'],
  webp: ['🖼', 'Imagen'], gif: ['🖼', 'Imagen'], md: ['📄', 'Markdown'], txt: ['📄', 'Texto'], json: ['📄', 'JSON'],
  py: ['🐍', 'Python'], pyw: ['🐍', 'Python'], js: ['📄', 'JavaScript'], html: ['📄', 'HTML'], php: ['📄', 'PHP'],
  sql: ['📄', 'SQL'], bat: ['⚙', 'Script'], ps1: ['⚙', 'Script'], zip: ['🗜', 'Comprimido'] };
// Volver al árbol con el proyecto (y las carpetas hasta la ruta) desplegado
function revealInTree(ruta) {
  const p = projOf(ruta); if (!p) return;
  tree.set(p.ruta, true);
  let acc = p.ruta.replace(/[\\/]+$/, '');
  for (const part of ruta.slice(acc.length).split(/[\\/]/).filter(Boolean)) tree.set(acc = pjoin(acc, part), true);
  closeExplorer(); loadSide();
}

// Migas, lista y panel lateral del explorador «Añadir».
function drawExplorer() {
  const C = $('#crumbs'); C.innerHTML = '';
  C.append(button('Este equipo', () => explore('')));
  for (const m of ex.migas) { C.insertAdjacentHTML('beforeend', '<span>›</span>'); C.append(button(m.nombre.replace(/\\$/, ''), () => explore(m.ruta))); }
  C.scrollLeft = C.scrollWidth; // en rutas largas se ve el final
  $('#expUp').disabled = ex.padre === null;
  $('#expUp').onclick = () => explore(ex.padre);

  const P = $('#expPlaces'), here = lowPath(ex.ruta);
  const place = (icon, p) => { const a = document.createElement('a'); a.textContent = `${icon} ${p.nombre}`; a.title = p.ruta;
    a.classList.toggle('here', lowPath(p.ruta) === here); a.onclick = () => explore(p.ruta); return a; };
  P.innerHTML = '<h4>Lugares</h4>';
  P.append(...ex.lugares.map((p, n) => place(['🏠', '🖥', '📄', '⬇'][n] || '📁', p)));
  P.insertAdjacentHTML('beforeend', '<h4>Unidades</h4><div class="units"></div>');
  P.lastChild.append(...ex.unidades.map(u => button(u.replace('\\', ''), () => explore(u))));
  if (ex.proyectos.length) { P.insertAdjacentHTML('beforeend', '<h4>Proyectos en DeskLens</h4>'); P.append(...ex.proyectos.map(p => place('📁', p))); }

  drawExList(); drawExSide();
}

// Lista del explorador: carpetas y archivos con tipo y estado (añadido, dentro de un proyecto); la fila activa se mueve con el teclado.
function drawExList() {
  const L = $('#expList'), shown = exShown(), q = $('#expFind').value.trim();
  exCur = Math.min(exCur, Math.max(shown.length - 1, 0));
  L.innerHTML = '<div class="ehead"><span></span><span></span><span>Nombre</span><span>Tipo</span><span>Estado</span></div>';
  if (!shown.length) L.insertAdjacentHTML('beforeend', `<p class="ok" style="padding:8px">${ex.items.length ? `Nada coincide con «${esc(q)}» en esta carpeta.` : 'Carpeta vacía.'}</p>`);
  shown.forEach((i, n) => {
    const r = document.createElement('div'), [icon, type] = i.dir ? ['📁', i.tipo.join(' · ')] : kind(i.nombre).lock ? ['🔒', 'Sensible'] : EXT_TYPE[kind(i.nombre).ext] || ['📄', kind(i.nombre).ext.toUpperCase()];
    r.className = 'erow' + (i.atenuada ? ' dim' : '') + (exSel === i ? ' sel' : '') + (exFiles.has(i.ruta) ? ' chk' : '') + (n === exCur ? ' cur' : '');
    const state = i.estado === 'añadido' ? (i.dir ? 'proyecto' : 'suelto') : i.estado === 'dentro' ? 'en proyecto' : '';
    r.innerHTML = `${i.dir ? '<span></span>' : `<input type="checkbox" tabindex="-1" ${exFiles.has(i.ruta) ? 'checked' : ''}>`}<span>${icon}</span>
      <span class="n"></span><span class="et">${esc(type || '')}</span><span class="es">${state ? `<i>●</i> ${state}` : ''}</span>`;
    r.querySelector('.n').textContent = i.nombre;
    r.title = i.dir ? 'Un clic: elegir como proyecto · doble clic: entrar' : i.ruta;
    r.onclick = () => { exCur = n; exPick(i); };
    if (i.dir) r.ondblclick = () => explore(i.ruta);
    L.append(r);
  });
  L.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
}
// Carpeta: elegirla como proyecto. Archivo: marcarlo o desmarcarlo como suelto.
function exPick(i) {
  if (i.dir) exSel = exSel === i ? null : i;
  else exFiles.has(i.ruta) ? exFiles.delete(i.ruta) : exFiles.set(i.ruta, i);
  drawExList(); drawExSide();
}

// Panel derecho del explorador: añadir la carpeta como proyecto o los archivos marcados como sueltos.
function drawExSide() {
  const S = $('#expSide'), t = exTarget();
  const proj = document.createElement('section');
  proj.innerHTML = '<h4>Como proyecto</h4>';
  if (!t) proj.insertAdjacentHTML('beforeend', '<p class="ok">Elige una carpeta: un clic la selecciona, doble clic entra en ella.</p>');
  else {
    proj.insertAdjacentHTML('beforeend', `<div class="path">📁 ${esc(t.ruta)}</div>${t.tipo?.length ? `<p class="ok">${esc(t.tipo.join(' · '))}</p>` : ''}`);
    if (t.estado) {
      const p = projOf(t.ruta);
      proj.insertAdjacentHTML('beforeend', `<p>${t.estado === 'añadido' ? '✅ Ya es proyecto de DeskLens.' : `Está dentro del proyecto <b>${esc(p?.nombre || '')}</b>.`}</p>`);
      proj.append(button('Mostrar en el árbol', () => revealInTree(t.ruta)));
    } else if (isDriveRoot(t.ruta)) { // un disco entero no es un proyecto: indexaría y vigilaría todo el disco
      proj.insertAdjacentHTML('beforeend', `<p>⚠️ <b>Un disco entero no se añade como proyecto.</b> DeskLens leería e indexaría
        todo su contenido y vigilaría cada carpeta.</p><p class="ok">Sí puede usarse para <b>buscar anclas</b>: solo se recorren
        los nombres de las carpetas, sin indexar ni abrir archivos.</p>`);
      proj.append(Object.assign(button('💽 Usar para buscar anclas', () => addAnchorDisk(t.ruta)), { className: 'primary' }));
    } else {
      proj.insertAdjacentHTML('beforeend', `<p class="ok">${t.avisos.length ? t.avisos.map(a => '⚠️ ' + esc(a)).join('<br>') : '✅ Quedará en orden.'}</p>`);
      if (systemFolder(t.ruta)) proj.insertAdjacentHTML('beforeend', '<p>⚠️ Es una carpeta del sistema o muy grande: indexarla puede tardar mucho.</p>');
      proj.append(Object.assign(button('Añadir proyecto', addProject), { className: 'primary' }));
    }
  }
  const files = [...exFiles.values()], fresh = files.filter(f => !f.estado), known = files.length - fresh.length;
  const loose = document.createElement('section');
  loose.innerHTML = `<h4>Archivos sueltos${files.length ? ` (${files.length})` : ''}</h4>`;
  if (!files.length) loose.insertAdjacentHTML('beforeend', '<p class="ok">Marca archivos de la lista para añadirlos sin su carpeta.</p>');
  else {
    const ul = document.createElement('ul'); ul.className = 'efiles';
    for (const f of files) {
      const li = document.createElement('li');
      li.innerHTML = `<span title="${esc(f.ruta)}"></span><b title="Quitar">✕</b>`;
      li.firstChild.textContent = f.nombre;
      li.lastChild.onclick = () => { exFiles.delete(f.ruta); drawExList(); drawExSide(); };
      ul.append(li);
    }
    loose.append(ul);
    if (known) loose.insertAdjacentHTML('beforeend', `<p class="ok">ⓘ ${known === files.length ? (known > 1 ? 'Ya están' : 'Ya está') : `${known} ya está${known > 1 ? 'n' : ''}`} en DeskLens: se ${known > 1 ? 'abren' : 'abre'}, no se ${known > 1 ? 'añaden' : 'añade'}.</p>`);
    const s = n => n > 1 ? 's' : '';
    loose.append(Object.assign(button(fresh.length ? `Añadir ${fresh.length} suelto${s(fresh.length)}` : `Abrir ${files.length} archivo${s(files.length)}`, addLoose), { className: 'primary' }));
  }
  S.replaceChildren(proj, loose);
}

// «C:\», «D:\»… (o «/»): discos enteros, que el «+» no añade como proyecto (el servidor también lo impide).
const isDriveRoot = r => /^[A-Za-z]:\\?$/.test(r) || r === '/';
// Carpetas de sistema o enormes: se pueden añadir, pero antes se avisa (indexarlas tarda mucho).
const systemFolder = r => /^[A-Za-z]:\\(Users|Windows|Program Files( \(x86\))?|ProgramData)\\?$/i.test(r) || /\\AppData(\\|$)/i.test(r);
// Disco entero → lista de discos para buscar anclas del organizador (sin índice ni vigilante).
async function addAnchorDisk(ruta) {
  try {
    const { discos } = await api('/api/org/discos');
    const d = discos.find(x => x.letra.toUpperCase() === (ruta.replace(/\\?$/, '\\')).toUpperCase());
    if (!d) return flash('No encuentro ese disco');
    await api('/api/org/disco', { serie: d.serie, activo: true });
    flash(`💽 ${d.letra} se usará para buscar anclas (sin indexar)`); closeExplorer();
  } catch (e) { flash(e.message); }
}
// Añade la carpeta elegida como proyecto y la deja desplegada en el árbol.
async function addProject() {
  const t = exTarget();
  if (systemFolder(t.ruta) && await ask('Carpeta del sistema', `«${t.ruta}» es una carpeta del sistema o muy grande. Indexarla puede tardar mucho y ocupar espacio. ¿Añadirla igual?`, ['Añadir igual', 'Cancelar']) !== 'Añadir igual') return;
  await api('/api/agregar', { tipo: 'proyectos', rutas: [t.ruta], ultima: ex.ruta });
  tree.set(t.ruta, true); closeExplorer(); loadSide();
}
// Añade los archivos marcados como sueltos (los que ya lo eran no se repiten) y los abre en pestañas.
async function addLoose() {
  const files = [...exFiles.values()], fresh = files.filter(f => !f.estado).map(f => f.ruta);
  if (fresh.length) await api('/api/agregar', { tipo: 'sueltos', rutas: fresh, ultima: ex.ruta });
  closeExplorer(); await loadSide(); files.forEach(f => openTab(f.ruta, true));
}

const openExplorer = () => { exFiles.clear(); $('#exp').hidden = false; explore().then(() => $('#expList').focus()); };
const closeExplorer = () => { $('#exp').hidden = true; };
$('#expClose').onclick = $('#expCancel').onclick = closeExplorer;
$('#expFind').oninput = () => { exCur = 0; drawExList(); };
addEventListener('keydown', e => {
  if ($('#exp').hidden) return;
  const find = $('#expFind'), inFind = e.target === find;
  if (e.key === 'Escape') { if (inFind && find.value) { find.value = ''; drawExList(); } else closeExplorer(); return; }
  if (inFind && !['ArrowUp', 'ArrowDown', 'Enter'].includes(e.key)) return;
  const shown = exShown(), i = shown[exCur];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); exCur = Math.max(0, Math.min(shown.length - 1, exCur + (e.key === 'ArrowDown' ? 1 : -1))); drawExList(); }
  else if (e.key === 'Enter' && i) { e.preventDefault(); i.dir ? explore(i.ruta) : exPick(i); }
  else if (e.key === ' ' && i && e.target.id === 'expList') { e.preventDefault(); exPick(i); }
  else if (e.key === 'Backspace' && ex.padre !== null && e.target.id === 'expList') { e.preventDefault(); explore(ex.padre); }
  else if (e.key.length === 1 && !e.ctrlKey && !e.altKey && e.target.id === 'expList') find.focus(); // la letra cae en el filtro
});

// ---------- ajustes (⚙ en la cinta; se guardan en config.json) ----------
let AJ = {};
// Lee ⚙ Ajustes en AJ y aplica los que son CSS (tamaño de letra de documentos y de código).
async function loadSettings() {
  try { AJ = (await api('/api/ajustes')).valores; } catch { AJ = {}; }
  if (AJ.tema) { applyTheme(AJ.tema); editorCM?.setOption('theme', isDark() ? 'material-darker' : 'default'); }
  const r = document.documentElement.style;
  r.setProperty('--docFont', (AJ.letra_documento || 18) + 'px');
  r.setProperty('--codeFont', (AJ.letra_codigo || 13) + 'px');
}
// Grupos a la izquierda, filas «nombre | valor | rango» a la derecha; filtro, ● = distinto del valor por defecto
// Ajustes › Abrir desde Windows: DeskLens en «Abrir con» de las extensiones elegidas y en el clic derecho del Explorador.
// Solo para este usuario (sin administrador); hacerlo predeterminado lo confirma el usuario en la ventana de Windows.
async function winDialog() {
  const st = await api('/api/windows').catch(e => ({ error: e.message }));
  if (!st.windows) return ask('Abrir desde Windows', st.error || 'Esto solo está disponible en Windows.', ['Entendido']);
  const d = $('#dlg'); d.className = 'sets win'; d.oninput = d.onchange = null; d.onclose = null;
  const draw = st => {
    const reg = new Set(st.registradas), on = st.registradas.length > 0 || st.menu;
    d.innerHTML = `<header><b>Abrir archivos con DeskLens desde Windows</b><button class="ic" data-x title="Cerrar (Esc)" style="margin-left:auto">✕</button></header>
      <div class="wbody"><p class="ok">Elige qué tipos de archivo pueden abrirse con DeskLens. Aparecerá en «Abrir con» del Explorador;
        para que sea el programa de siempre, pulsa «Hacer predeterminado…» y marca «Usar siempre esta aplicación».</p>
      <div class="wexts">${st.lista.map(e => `<label><input type="checkbox" value="${e}" ${reg.has(e) || (!on && ['.txt', '.md', '.log', '.json', '.csv'].includes(e)) ? 'checked' : ''}> ${e}</label>`).join('')}</div>
      <label class="wmenu"><input type="checkbox" id="wMenu" ${st.menu || !on ? 'checked' : ''}> «Abrir con DeskLens» en el clic derecho de cualquier archivo del Explorador</label>
      <p class="wstate">${on ? `✓ Registrado: ${st.registradas.join(' ') || 'ninguna extensión'}${st.menu ? ' · clic derecho' : ''}` : 'Aún no está registrado en Windows.'}</p>
      <p class="ok wcmd" title="Lo que Windows ejecuta al abrir un archivo con DeskLens">${esc(st.orden)}</p></div>
      <footer><span class="ok">Solo para tu usuario · se deshace con «Quitar de Windows»</span><div class="exp-actions"></div></footer>`;
    d.querySelector('[data-x]').onclick = () => d.close();
    const exts = () => [...d.querySelectorAll('.wexts input:checked')].map(i => i.value);
    const call = async (url, body, msg) => { try { const r = await api(url, body); if (msg) flash(msg); return r; } catch (e) { ask('Abrir desde Windows', e.message, ['Entendido']); } };
    d.querySelector('.exp-actions').append(
      Object.assign(button('Registrar en Windows', async () => { const r = await call('/api/windows/registrar', { exts: exts(), menu: $('#wMenu').checked }, '✓ DeskLens está en «Abrir con»'); r && draw(r); }), { className: 'primary' }),
      Object.assign(button('Hacer predeterminado…', e => {
        if (!reg.size) return flash('Registra primero alguna extensión');
        openMenu(e.currentTarget, [{ head: 'Elegir DeskLens para…' }, ...[...reg].map(x => [x, () => call('/api/windows/predeterminado', { ext: x },
          'En la ventana de Windows: elige DeskLens y marca «Usar siempre esta aplicación»')])]);
      }), { title: 'Abre la ventana «Abrir con» de Windows para esa extensión', disabled: !reg.size }),
      Object.assign(button('Quitar de Windows', async () => {
        if (await ask('Quitar de Windows', 'DeskLens deja de aparecer en «Abrir con» y en el clic derecho del Explorador.', ['Quitar', 'Cancelar'], { danger: true }) !== 'Quitar') return;
        const r = await call('/api/windows/quitar', {}, 'DeskLens ya no está en el Explorador'); r && draw(r);
      }), { disabled: !on }),
      button('Volver a Ajustes', () => settingsDialog()));
  };
  draw(st); if (!d.open) d.showModal();
}
// ⌨ Accesos por teclado (Ajustes): la lista de todos los atajos de DeskLens. REGLA: cada atajo nuevo se apunta aquí.
// Teclas: «+» une las de una combinación y « / » separa alternativas (para el + del teclado, «＋»).
const KEYS = [
  ['General', [['Ctrl+N', 'Archivo nuevo («nuevo 1» sin guardar)'], ['Ctrl+S', 'Guardar'], ['Ctrl+W', 'Cerrar la pestaña'],
    ['Ctrl+Tab / Ctrl+Shift+Tab', 'Pestaña siguiente / anterior (salta los grupos plegados)'], ['Ctrl+F2', 'Cambiar el nombre de la pestaña'], ['Ctrl+clic / Mayús+clic en pestañas', 'Marcar varias (o un tramo) para agruparlas, cerrarlas o arrastrarlas juntas; Esc desmarca'],
    ['Doble clic en el título de una pestaña', 'Fijarla; si el archivo es de fuera, además lo ancla en 📌 Sueltos'],
    ['Alt+← / Alt+→', 'Archivo anterior / siguiente de los que viste'], ['Ctrl+\\', 'Dividir en dos lados o juntar'],
    ['Ctrl+B', 'Mostrar u ocultar la barra lateral'], ['Ctrl+J / Ctrl+Alt+B', 'Mostrar u ocultar el panel de IA'],
    ['Ctrl+Shift+F', 'Buscar en los proyectos (lleva lo que buscabas o lo seleccionado)'], ['Ctrl+Shift+G', 'Vista Git'],
    ['Ctrl+P', 'Imprimir'], ['Ctrl+G', 'Ir a la línea'], ['Ctrl+A', 'Seleccionar solo el documento (no toda la ventana)'],
    ['Esc', 'Salir de la zona ampliada']]],
  ['Editor', [['Alt+↑ / Alt+↓', 'Mover la línea arriba / abajo'], ['Shift+Alt+↑ / Shift+Alt+↓', 'Duplicar la línea arriba / abajo'],
    ['Ctrl+Alt+↑ / Ctrl+Alt+↓', 'Añadir un cursor arriba / abajo'], ['Ctrl+D', 'Seleccionar la siguiente coincidencia (otro cursor)'],
    ['Ctrl+Shift+L', 'Seleccionar todas las coincidencias'], ['Ctrl+Shift+K', 'Borrar la línea'], ['Esc', 'Volver a un solo cursor'],
    ['Ctrl+F', 'Buscar en el archivo'], ['Ctrl+H', 'Buscar y reemplazar'], ['F3 / Shift+F3', 'Coincidencia siguiente / anterior'],
    ['Alt+Z', 'Ajuste de línea (también al leer y comparar)'], ['Ctrl+Shift+[ / Ctrl+Shift+]', 'Plegar / desplegar el bloque'],
    ['Ctrl+Z / Ctrl+Y', 'Deshacer / rehacer (también en Word, imagen y PDF)']]],
  ['Árbol de archivos', [['↑ / ↓', 'Moverse por las filas'], ['→', 'Abrir la carpeta o entrar en ella'], ['←', 'Cerrar la carpeta o subir a la de arriba'],
    ['Inicio / Fin', 'Primera / última fila'], ['AvPág / RePág', 'Una página abajo / arriba'], ['Enter', 'Abrir el archivo (pestaña fija)'],
    ['Letras', 'Saltar al nombre que empieza así («sca» → «SCAN…»)'], ['F2', 'Cambiar el nombre'], ['Supr', 'Enviar a la papelera (pregunta antes; también la selección)'],
    ['Ctrl+F', 'Filtrar el árbol por nombre'], ['Shift+clic', 'Seleccionar un tramo de filas'], ['Ctrl+clic', 'Añadir o quitar una fila de la selección'],
    ['Shift+↑ / Shift+↓', 'Ampliar la selección'], ['Esc', 'Quitar la selección']]],
  ['PDF', [['AvPág / RePág', 'Página siguiente / anterior'], ['Inicio / Fin', 'Primera / última página'], ['Ctrl+＋ / Ctrl+− / Ctrl+0', 'Acercar / alejar / tamaño inicial']]],
  ['Depurar', [['F5', 'Continuar'], ['F10', 'Paso por encima'], ['F11', 'Entrar en la función'], ['Shift+F11', 'Salir de la función']]],
  ['Git y chat', [['Ctrl+Enter', 'Hacer commit (en el mensaje del commit)'], ['Ctrl+Enter', 'Enviar (en el chat de IA)'], ['Esc', 'Salir de Git a pantalla completa']]],
];
const KEYS_G = '⌨ Accesos por teclado';
const kbdHtml = s => s.split(' / ').map(alt => alt.split('+').map(k => `<kbd>${esc(k)}</kbd>`).join('+')).join(' / ');
async function settingsDialog() {
  const s = await api('/api/ajustes'), d = $('#dlg'), reopen = d.open; // desde «Volver a Ajustes» el modal ya está abierto
  d.className = 'sets'; d.oninput = d.onchange = null; d.onclose = null;
  const groups = [...new Set(s.lista.map(a => a.grupo))];
  // las etiquetas largas llevan su aclaración entre paréntesis: va debajo, en pequeño
  const label = e => { const m = e.match(/^(.*?)\s*\((.+)\)$/); return m ? `${esc(m[1])}<small>${esc(m[2])}</small>` : esc(e); };
  d.innerHTML = `<header><b>Ajustes</b>
      <input type="search" class="sfind" placeholder="Filtrar ajustes…" aria-label="Filtrar ajustes">
      <label class="sonly"><input type="checkbox"> Solo cambiados</label><span class="scount"></span></header>
    <div class="sbody"><nav>${groups.map(g => `<a data-g="${esc(g)}">${esc(g)}<span></span></a>`).join('')}
      ${window.orgAjustes ? orgAjustes.nav() : ''}<a data-g="${KEYS_G}" class="kfirst">${KEYS_G}<span></span></a></nav>
    <div class="slist">${groups.map(g => `<section data-g="${esc(g)}"><h4>${esc(g)}</h4>${s.lista.filter(a => a.grupo === g).map(a => {
      const v = s.valores[a.clave], bool = typeof a.defecto === 'boolean', opts = typeof a.defecto === 'string' && a.min; // opts: [[valor, nombre]]
      const def = bool ? (a.defecto ? 'sí' : 'no') : opts ? opts.find(o => o[0] === a.defecto)?.[1] : a.defecto;
      return `<div class="srow" data-c="${a.clave}" data-t="${esc(plainTxt(a.etiqueta + ' ' + g))}">
        <label for="s_${a.clave}">${label(a.etiqueta)}</label>
        ${bool ? `<input type="checkbox" id="s_${a.clave}" data-k="${a.clave}" ${v ? 'checked' : ''}>`
          : opts ? `<select id="s_${a.clave}" data-k="${a.clave}">${opts.map(([o, n]) => `<option value="${esc(o)}" ${o === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>`
          : `<input type="number" id="s_${a.clave}" data-k="${a.clave}" value="${v}" min="${a.min}" max="${a.max}">`}
        <span class="shint">${bool || opts ? '' : `${a.min}–${a.max}`}</span>
        <button class="sreset" title="Volver al valor por defecto">↺ ${esc(String(def))}</button></div>`;
    }).join('')}</section>`).join('')}
    ${window.orgAjustes ? orgAjustes.seccion() : '' /* 🗂 Proyectos: lo pone el organizador (organizador/), si está */}
    <section data-g="${KEYS_G}" class="keys"><h4>${KEYS_G}</h4><table>${KEYS.map(([z, list]) => `<tbody><tr class="kzone"><th colspan="2">${esc(z)}</th></tr>
      ${list.map(([k, t]) => `<tr class="krow" data-t="${esc(plainTxt(`${k.replace(/\+/g, ' ')} ${t} ${z}`))}"><td>${kbdHtml(k)}</td><td>${esc(t)}</td></tr>`).join('')}</tbody>`).join('')}</table>
      <p class="ok">Solo para consultar: estos atajos no se cambian desde aquí.</p></section>
    <p class="snone"></p></div></div>
    <footer><span class="ok">Se guardan en config.json</span><div class="exp-actions"></div></footer>`;
  const inp = k => d.querySelector(`[data-k=${k}]`), find = d.querySelector('.sfind'), only = d.querySelector('.sonly input');
  const val = i => i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' ? i.value : +i.value;
  const values = () => Object.fromEntries([...d.querySelectorAll('[data-k]')].map(i => [i.dataset.k, val(i)]));
  const refresh = () => {
    const q = plainTxt(find.value.trim());
    let shown = 0, changed = 0;
    for (const a of s.lista) {
      const row = d.querySelector(`.srow[data-c=${a.clave}]`), mod = val(inp(a.clave)) !== a.defecto;
      row.classList.toggle('mod', mod); changed += mod;
      row.hidden = (q && !q.split(/\s+/).every(w => row.dataset.t.includes(w))) || (only.checked && !mod);
      shown += !row.hidden;
    }
    // atajos: el mismo buscador («ctrl d», «duplicar»); con «Solo cambiados» no salen (no se cambian)
    for (const r of d.querySelectorAll('.krow')) r.hidden = (q && !q.split(/\s+/).every(w => r.dataset.t.includes(w))) || only.checked;
    for (const b of d.querySelectorAll('.keys tbody')) b.hidden = ![...b.querySelectorAll('.krow')].some(r => !r.hidden);
    for (const sec of d.querySelectorAll('section')) {
      const rows = [...sec.querySelectorAll('.srow, .krow')], vis = rows.filter(r => !r.hidden).length;
      sec.hidden = !vis;
      const a = d.querySelector(`nav a[data-g="${CSS.escape(sec.dataset.g)}"]`);
      a.classList.toggle('off', !vis); a.classList.toggle('mod', rows.some(r => r.classList.contains('mod')));
      a.lastChild.textContent = vis;
    }
    d.querySelector('.scount').textContent = `${shown} de ${s.lista.length} · ${changed} cambiado${changed === 1 ? '' : 's'}`;
    d.querySelector('.snone').textContent = shown || d.querySelector('.krow:not([hidden])') ? '' : (q ? `Ningún ajuste coincide con «${find.value.trim()}».` : 'Todos los ajustes están en su valor por defecto.');
  };
  d.oninput = d.onchange = refresh;
  find.onkeydown = e => { if (e.key === 'Escape' && find.value) { e.preventDefault(); find.value = ''; refresh(); } };
  d.querySelector('nav').onclick = e => { const a = e.target.closest('a'); a && d.querySelector(`section[data-g="${CSS.escape(a.dataset.g)}"]`).scrollIntoView({ block: 'start', behavior: 'smooth' }); };
  d.querySelector('.slist').onclick = e => {
    const b = e.target.closest('.sreset'); if (!b) return;
    const a = s.lista.find(x => x.clave === b.parentNode.dataset.c), i = inp(a.clave);
    i.type === 'checkbox' ? i.checked = a.defecto : i.value = a.defecto; refresh();
  };
  d.lastChild.lastChild.append(
    Object.assign(button('🪟 Abrir desde Windows…', winDialog), { title: 'Que los .txt, .md… se abran con DeskLens desde el Explorador' }),
    button('Restablecer todo', () => { for (const a of s.lista) { const i = inp(a.clave); i.type === 'checkbox' ? i.checked = a.defecto : i.value = a.defecto; } refresh(); }),
    Object.assign(button('Guardar', async () => {
      const before = s.valores.puerto;
      AJ = (await api('/api/ajustes', values())).valores;
      await window.orgAjustes?.guardar(d); // los del organizador van a historial/organizador/ajustes.json
      d.close(); await loadSettings(); render();
      loadSide(); // avisos de los proyectos (p. ej. «Sin reglas/bitácora») según los ajustes nuevos
      flash('✓ Ajustes guardados' + (AJ.puerto !== before ? ' · el puerto se aplica al reabrir DeskLens' : ''));
    }), { className: 'primary' }),
    button('Cancelar', () => d.close()));
  window.orgAjustes?.enlazar(d); // rellena su apartado y vuelve a contar (d.oninput = refresh)
  refresh(); if (!reopen) d.showModal(); find.focus();
}
const copyText = (t, msg) => navigator.clipboard.writeText(t).catch(() => { // sin permiso del portapapeles: el método clásico
  const a = Object.assign(document.createElement('textarea'), { value: t, style: 'position:fixed;opacity:0' });
  (document.querySelector('dialog[open]') || document.body).append(a); a.select();
  const ok = document.execCommand('copy'); a.remove();
  if (!ok) throw new Error('sin portapapeles');
}).then(() => flash(msg || 'Copiado'), () => flash('No se pudo copiar: usa Ctrl+C'));

// ---------- ⓘ novedades: versión de esta copia ----------
// novedades.md (junto a desklens.pyw, viaja en el zip de empaquetar) es la fuente: «## vX · AAAA-MM-DD · título»
// y debajo el detalle en Markdown; la primera entrada es la versión de esta copia. Se lee una vez por ventana.
let newsP = null;
const loadNews = () => newsP ||= fetch('/novedades.md').then(r => r.ok ? r.text() : Promise.reject(new Error('Falta novedades.md junto a desklens.pyw.')))
  .then(t => t.split(/^## /m).slice(1).map(b => {
    const [h, ...rest] = b.split('\n'), [v = '', fecha = '', ...tit] = h.split(' · ');
    return { v: v.trim(), fecha: fecha.trim(), titulo: tit.join(' · ').trim(), cuerpo: rest.join('\n').trim() };
  })).catch(e => { newsP = null; throw e; });
const newsDay = f => /^\d{4}-\d\d-\d\d$/.test(f) ? new Date(f + 'T12:00').toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' }) : f;
async function newsDialog() {
  const d = $('#dlg');
  d.className = 'sets news'; d.oninput = d.onchange = null; d.onclose = null;
  d.innerHTML = '<header><b>Novedades de DeskLens</b><span class="ok">Cargando…</span></header>'; // clic al instante
  if (!d.open) d.showModal();
  let list;
  try { list = await loadNews(); } catch (e) { d.close(); return ask('Novedades', e.message, ['Entendido']); }
  if (!d.open || !d.classList.contains('news')) return;
  if (!list.length) { d.close(); return ask('Novedades', 'novedades.md no tiene ninguna versión («## vX · fecha · título»).', ['Entendido']); }
  const tag = `DeskLens ${list[0].v} · ${newsDay(list[0].fecha)}`;
  d.innerHTML = `<header><b>Novedades de DeskLens</b><span>Esta copia: <b>${esc(list[0].v)}</b> · ${esc(newsDay(list[0].fecha))}</span>
      <button class="small" data-copy title="Copia «${esc(tag)}» para compararla con la de otro equipo">⧉ Copiar</button>
      <input type="search" class="sfind" placeholder="Filtrar versiones…" aria-label="Filtrar versiones"><span class="scount">${list.length} versiones</span></header>
    <div class="sbody"><nav>${list.map((n, i) => `<a data-i="${i}" data-t="${esc(plainTxt(`${n.v} ${n.titulo} ${n.cuerpo}`))}">
      <b>${esc(n.v)}</b><em>${esc(n.titulo)}</em><span>${esc(newsDay(n.fecha).replace(/ \d{4}$/, ''))}</span></a>`).join('')}</nav><div class="ndet"></div></div>
    <footer><span class="ok">Si otro equipo muestra otro número, una de las dos copias no está al día.</span><div class="exp-actions"><button class="primary" data-x>Entendido</button></div></footer>`;
  const nav = d.querySelector('nav'), det = d.querySelector('.ndet');
  const show = i => {
    const n = list[i];
    nav.querySelectorAll('a').forEach(a => a.classList.toggle('on', +a.dataset.i === i));
    det.replaceChildren(Object.assign(document.createElement('p'), { className: 'ok', textContent: `${n.v} · ${newsDay(n.fecha)}${i ? '' : ' · esta copia'}` }),
      Object.assign(document.createElement('h2'), { textContent: n.titulo }), n.cuerpo ? mdEl(n.cuerpo) : Object.assign(document.createElement('p'), { className: 'ok', textContent: 'Sin más detalle.' }));
  };
  nav.onclick = e => { const a = e.target.closest('a'); if (a) show(+a.dataset.i); };
  d.querySelector('.sfind').oninput = e => { const q = plainTxt(e.target.value.trim()); nav.querySelectorAll('a').forEach(a => a.hidden = !!q && !a.dataset.t.includes(q)); };
  d.querySelector('[data-copy]').onclick = () => copyText(tag, `Copiado: ${tag}`);
  d.querySelector('[data-x]').onclick = () => d.close();
  show(0);
}

