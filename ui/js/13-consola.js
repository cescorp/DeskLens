// ---------- consola: ejecutar archivos y pruebas ----------
const noAsk = new Set(); // "no volver a preguntar" (hasta cerrar DeskLens)
const runsUI = [];
let curRun = null;
const fmtDur = s => s.toFixed(1).replace('.', ',') + ' s';

// Confirmación antes de ejecutar: la orden (editable para las pruebas), la carpeta y «no volver a preguntar».
function runDialog(title, comando, carpeta, editable, note = '') {
  const d = $('#dlg');
  d.innerHTML = `<b></b><label class="fld">Comando <input id="rCmd" spellcheck="false"></label><p class="ok"></p>
    <p class="warn">⚠ Un script puede modificar o borrar archivos.</p>
    <label class="frow"><input type="checkbox" id="rSkip"> No volver a preguntar (hasta cerrar DeskLens)</label>
    <div class="exp-actions"><button class="primary" id="rOk">Ejecutar</button><button id="rNo">Cancelar</button></div>`;
  d.className = 'wide'; d.oninput = d.onchange = null;
  d.querySelector('b').textContent = title;
  d.querySelector('p.ok').textContent = (note ? note + '\n' : '') + 'Carpeta: ' + carpeta;
  $('#rCmd').value = comando; $('#rCmd').readOnly = !editable;
  return new Promise(res => {
    $('#rOk').onclick = () => { const v = { comando: $('#rCmd').value.trim(), skip: $('#rSkip').checked }; d.close(); res(v.comando ? v : null); };
    $('#rNo').onclick = () => d.close();
    d.onclose = () => res(null);
    d.showModal(); (editable ? $('#rCmd') : $('#rOk')).focus();
  });
}

// ▶ Ejecutar el archivo: guarda antes si hay cambios, confirma (salvo «no volver a preguntar») y lo lanza en la consola.
async function runFile(path, f, dbg = false) {
  const ed = edits.get(path);
  if (ed && isDirty(ed)) {
    if (await ask('Cambios sin guardar', `Guarda "${f.nombre}" antes de ejecutarlo.`, ['Guardar y ejecutar', 'Cancelar']) !== 'Guardar y ejecutar') return;
    await save(path); if (isDirty(ed)) return;
  }
  if (dbg) return debugFile(path, f, ed ? ed.text : f.texto);
  if (!noAsk.has(path)) {
    const r = await runDialog('Ejecutar ' + f.nombre, f.ejecutar.texto, f.ejecutar.carpeta, false);
    if (!r) return;
    if (r.skip) noAsk.add(path);
  }
  const again = () => api('/api/ejecutar', { ruta: path });
  launch(again, f.nombre, f.ejecutar.texto, f.ejecutar.carpeta, path);
}

// Ejecutar las pruebas del proyecto con el comando detectado o el guardado (se recuerda el que se confirme).
async function runTests(path, name) {
  const t = await api('/api/pruebas?ruta=' + encodeURIComponent(path));
  let comando = t.comando;
  if (!comando || !noAsk.has('pruebas:' + path)) {
    const note = t.guardado ? '' : comando ? 'Comando detectado: corrígelo si hace falta. Se recordará para este proyecto.'
      : 'No se detectó un comando de pruebas. Escríbelo (por ejemplo: php artisan test). Se recordará.';
    const r = await runDialog('Ejecutar pruebas · ' + name, comando, path, true, note);
    if (!r) return;
    comando = r.comando;
    if (r.skip) noAsk.add('pruebas:' + path);
  }
  launch(() => api('/api/pruebas', { ruta: path, comando }), 'Pruebas · ' + name, comando, path, path);
}

// Arranca un proceso en el servidor y crea su pestaña en la consola; poll() va trayendo la salida.
async function launch(start, label, cmd, cwd, ruta, onDone = null) {
  let res;
  try { res = await start(); } catch (e) { return e.handled || ask('No se pudo ejecutar', e.message, ['Entendido']); } // handled: ya lo explicó quien llamó
  const r = { id: res.id, label, cmd, cwd, ruta, onDone, again: start, trozos: [], fin: false, codigo: null, dur: 0 };
  runsUI.push(r); curRun = r;
  // como mucho N pestañas (⚙ Ajustes › Consola): se quitan las terminadas más antiguas (las que siguen corriendo, nunca)
  while (runsUI.length > (AJ.consola_max_pestanas || 5)) { const old = runsUI.find(x => x.fin && x !== r); if (!old) break; runsUI.splice(runsUI.indexOf(old), 1); }
  showPanel(true); drawRuns(); poll(r);
  return r;
}
// Trae la salida nueva de un proceso cada 300 ms hasta que termina; al final llama a onDone (p. ej. «Explicar error»).
async function poll(r) {
  while (!r.fin) {
    try {
      const d = await api(`/api/salida?id=${r.id}&desde=${r.trozos.length}`);
      if (r.dbg?.auto) for (const t of d.trozos) t[1] = t[1].replace(/\(bat \d+\) (?=[\s\S])/g, ''); // batch: sin los avisos ya pasados
      r.trozos.push(...d.trozos); Object.assign(r, { fin: d.fin, codigo: d.codigo, dur: d.dur });
      if (r.dbg) dbgOut(r, d.trozos);
      if (r === curRun) { appendOut(d.trozos); drawRunBar(); }
      if (r.fin) drawRunTabs();
    } catch { r.fin = true; drawRuns(); }
    if (!r.fin) await new Promise(ok => setTimeout(ok, 300));
  }
  r.onDone?.(r);
}
// Pestañas de la consola: una por ejecución, con ✓/✗ según el código de salida.
function drawRunTabs() {
  const T = $('#runtabs'); T.innerHTML = '';
  for (const r of runsUI) {
    const el = document.createElement('div');
    el.className = 'rtab' + (r === curRun ? ' on' : '') + (r.fin ? (r.codigo === 0 ? ' okr' : ' bad') : '');
    el.innerHTML = '<span></span><b title="Cerrar">✕</b>';
    el.firstChild.textContent = `${r.fin ? (r.codigo === 0 ? '✓' : '✗') : '●'} ${r.label}`;
    el.onclick = () => { curRun = r; drawRuns(); };
    el.querySelector('b').onclick = e => { e.stopPropagation(); closeRun(r); };
    T.append(el);
  }
  T.append(Object.assign(button('＋ Terminal', () => openTerminal()), { className: 'rnew', title: 'Abrir una terminal en la carpeta del proyecto para escribir órdenes' }));
}
function closeRun(r) {
  if (!r.fin) api('/api/detener', { id: r.id });
  runsUI.splice(runsUI.indexOf(r), 1);
  if (curRun === r) curRun = runsUI.at(-1) ?? null;
  drawRuns();
}
// La consola de la ejecución elegida: la orden, la carpeta y toda su salida.
function drawRuns() {
  drawRunTabs();
  const O = $('#out'); O.innerHTML = '';
  if (!curRun) O.innerHTML = '<span class="cmd">Aquí aparece la salida. Usa ▶ en un archivo ejecutable o "Ejecutar pruebas" en el ⋮ de un proyecto.</span>';
  else { O.append(Object.assign(document.createElement('span'), { className: 'cmd', textContent: `$ ${curRun.cmd}   (${curRun.cwd})\n` })); appendOut(curRun.trozos); }
  drawRunBar();
}
// Añade salida a la consola; solo baja al final si ya se estaba al final (no mueve a quien está leyendo arriba).
function appendOut(trozos) {
  const O = $('#out'), stick = O.scrollHeight - O.scrollTop - O.clientHeight < 40;
  for (const [k, t] of trozos) O.append(Object.assign(document.createElement('span'), { className: k === 'out' ? '' : k, textContent: t.replace(/\x08/g, '') })); // \b (node inspect borra su «debug>» así) salía como ⌫
  if (stick) O.scrollTop = O.scrollHeight;
}
// Barra de la consola: estado y duración, Repetir, Detener, Limpiar, Abrir en una terminal y 🤖 Explicar error.
function drawRunBar() {
  const B = $('#runbar'), r = curRun; B.innerHTML = '';
  $('#inrow').hidden = !r || r.fin;
  $('#stdin').placeholder = r?.dbg ? r.dbg.hint
    : r?.term ? 'Escribe una orden y pulsa Enter · pega varias líneas para ejecutarlas en orden · ↑↓ anteriores'
    : 'Escribe aquí y pulsa Enter (para pause, S/N, input())';
  if (!r) return;
  if (r.dbg && !r.fin) B.append(...DBG_KEYS.filter(x => !r.dbg.keys || r.dbg.keys.includes(x[1])).map(([t, k, key, tip]) => Object.assign(button(t, () => dbgKey(r, k)), { title: `${tip} (${key})`, className: 'dbgb' })));
  B.append(Object.assign(document.createElement('span'), { className: 'rstate',
    textContent: r.fin ? `${r.codigo === 0 ? '✓' : '✗'} código ${r.codigo} · ${fmtDur(r.dur)}` : `● En ejecución · ${fmtDur(r.dur)}` }));
  B.append(r.fin ? button('↻ Repetir', () => launch(r.again, r.label, r.cmd, r.cwd, r.ruta)) : button('■ Detener', () => api('/api/detener', { id: r.id })),
    button('Limpiar', () => closeRun(r)),
    button('Abrir en una terminal', () => api('/api/consola', { id: r.id }).catch(e => ask('Abrir en una terminal', e.message, ['Entendido']))),
    Object.assign(button('🤖 Explicar error', () => explainError(r)),
      { disabled: !r.fin || r.codigo === 0, title: 'Envía a la IA solo las últimas ~40 líneas y el comando' }));
}
function showPanel(v) {
  if (!v && maxZone === 'con') setMax(null);
  $('#panel').hidden = !v; if (v && !runsUI.length) drawRuns();
}
$('#inrow').onsubmit = e => {
  e.preventDefault();
  const t = $('#stdin').value.replace(/\s+$/, ''); $('#stdin').value = ''; stdinFit();
  if (!curRun || curRun.fin) return;
  if (curRun.term) { if (t) { curRun.hist = [...(curRun.hist || []).filter(x => x !== t), t].slice(-100); } curRun.hi = null; }
  else appendOut([['in', t + '\n']]);
  api('/api/entrada', { id: curRun.id, texto: t });
};
const stdinFit = () => { const s = $('#stdin'); s.style.height = 'auto'; s.style.height = s.scrollHeight + 'px'; };
$('#stdin').addEventListener('input', stdinFit);
$('#stdin').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); return $('#inrow').requestSubmit(); }
  // ↑ ↓: órdenes anteriores de esta terminal (solo con el cuadro de una línea, para no estorbar al editar varias)
  const r = curRun; if (!r?.term || !r.hist?.length || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || $('#stdin').value.includes('\n')) return;
  e.preventDefault();
  r.hi = Math.max(0, Math.min(r.hist.length, (r.hi ?? r.hist.length) + (e.key === 'ArrowUp' ? -1 : 1)));
  $('#stdin').value = r.hist[r.hi] ?? ''; stdinFit();
});
// ---------- 🐞 depurar paso a paso (Python con pdb, JavaScript con node inspect: vienen con ellos) ----------
// Los ● puntos de parada se ponen con clic en el margen del editor y se recuerdan por archivo (localStorage
// «desklens.paradas»: ruta → [[línea, texto]], como lo plegado). La consola se agranda mientras se depura; la línea
// donde está parado se resalta en el editor o en la lectura (sale de lo que escribe pdb: «> C:\…\x.py(12)f()»).
const DBG_KEYS = [['▶ Continuar', 'c', 'F5', 'Hasta el siguiente punto de parada'], ['⤼ Paso', 'n', 'F10', 'Siguiente línea, sin entrar en funciones'],
  ['↘ Entrar', 's', 'F11', 'Entrar en la función de esta línea'], ['↗ Salir', 'o', 'Mayús+F11', 'Terminar la función actual y volver']];
// Cada depurador: sus órdenes, su aviso de «esperando orden», dónde dice que está, cómo avisa que el programa acabó y
// cómo se cierra. start: lo que se manda al primer aviso (las ● en node; en Python van en la orden, con -c).
const DBG = {
  py: { run: 'python -m pdb', cmd: { c: 'c', n: 'n', s: 's', o: 'r' }, prompt: /\(Pdb\) $/, at: /^> (?<p>.+?)\((?<l>\d+)\)/gm,
    end: 'The program finished and will be restarted', quit: 'q',
    hint: 'Orden de pdb y Enter · p variable (ver su valor) · l (ver el código) · w (dónde estás) · b 20 (parar en la línea 20)' },
  js: { run: 'node inspect', cmd: { c: 'cont', n: 'next', s: 'step', o: 'out' }, prompt: /debug> $/, at: /\bin (?<p>\S+):(?<l>\d+)\n/g,
    end: 'Waiting for the debugger to disconnect', quit: '.exit', start: ls => [...ls.map(n => `sb(${n})`), ...(ls.length ? ['cont'] : [])],
    hint: 'Orden de node y Enter · exec variable (ver su valor) · list(5) (ver el código) · bt (dónde estás) · sb(20) (parar en la línea 20)' },
  // batch, imitado: el servidor ejecuta una copia que para antes de cada línea (Enter vacío = seguir); Continuar va
  // dando Enter solo hasta llegar a una ●. Sin funciones: no hay Entrar ni Salir.
  bat: { run: 'cmd /c', cmd: { c: '', n: '' }, keys: ['c', 'n'], auto: true, prompt: /\(bat \d+\) $/, at: /\(bat (?<l>\d+)\) $/g,
    hint: 'Orden de cmd y Enter · echo %variable% (ver su valor) · set (todas las variables) · Enter vacío: un paso' },
};
// ruta que escribe el depurador → ruta completa (node la da relativa a la carpeta del archivo, o como file:///)
function dbgPath(p, dir) {
  if (/^file:\/\/\//i.test(p)) p = decodeURI(p.slice(8)).replace(/\//g, '\\');
  if (!/^([A-Za-z]:|\\\\|\/)/.test(p)) p = dir + '\\' + p;
  const out = []; for (const x of p.split(/[\\/]/)) { if (x === '..') out.pop(); else if (x !== '.') out.push(x); }
  return out.join('\\');
}
const bpStore = () => { try { return JSON.parse(LS('desklens.paradas') || '{}'); } catch { return {}; } };
function bpSave(path, list) { const all = bpStore(); delete all[path]; if (list.length) all[path] = list; LS('desklens.paradas', JSON.stringify(all)); }
const bpMark = () => Object.assign(document.createElement('span'), { className: 'bp', textContent: '●', title: 'Punto de parada (clic: quitar)' });
function bpEditor(cm, path) { // en el editor: margen de ●, clic para poner o quitar
  const keep = () => { const l = []; cm.eachLine(h => { if (h.gutterMarkers?.['cm-bp']) l.push([cm.getLineNumber(h), h.text.trim()]); }); bpSave(path, l); };
  const lines = cm.getValue().split('\n');
  for (const sv of bpStore()[path] || []) { const l = foldAnchor(lines, sv); if (l >= 0) cm.setGutterMarker(l, 'cm-bp', bpMark()); }
  cm.on('gutterClick', (_, l, g) => { if (g !== 'cm-bp' && g !== 'CodeMirror-linenumbers') return;
    cm.setGutterMarker(l, 'cm-bp', cm.lineInfo(l).gutterMarkers?.['cm-bp'] ? null : bpMark()); keep(); });
  cm.on('change', () => { clearTimeout(cm.bpT); cm.bpT = setTimeout(keep, 1000); }); // las ● se mueven con lo escrito
}
let dbgAt = null; // { path, line } donde está parado el depurador
async function debugFile(path, f, text) {
  const lines = text.split('\n'), paradas = (bpStore()[path] || []).map(sv => foldAnchor(lines, sv)).filter(l => l >= 0).map(l => l + 1);
  const P = $('#panel'), h0 = P.style.height, lang = /\.pyw?$/i.test(path) ? 'py' : /\.(bat|cmd)$/i.test(path) ? 'bat' : 'js';
  const r = await launch(() => api('/api/ejecutar', { ruta: path, depurar: true, paradas }), '🐞 ' + f.nombre,
    `${DBG[lang].run} ${f.nombre}` + (paradas.length ? `   · paradas: ${paradas.join(', ')}` : '   · sin paradas: empieza en la primera línea'),
    f.ejecutar.carpeta, path, () => { dbgPaint(null); P.style.height = h0; });
  if (!r?.id) return;
  Object.assign(r, { dbg: DBG[lang], tail: '', paradas, dir: f.ejecutar.carpeta, going: !!DBG[lang].auto && paradas.length > 0 }); drawRunBar();
  P.style.height = Math.max(P.offsetHeight, Math.round(innerHeight * 0.55)) + 'px'; // más alto para ver el paso a paso
}
function dbgSend(r, cmd, quiet = false) { if (r.fin) return; if (!quiet) appendOut([['in', cmd + '\n']]); api('/api/entrada', { id: r.id, texto: cmd }); }
const dbgKey = (r, k) => { if (!(k in r.dbg.cmd)) return; if (k === 'c' && r.dbg.auto) r.going = true; dbgSend(r, r.dbg.cmd[k]); };
function dbgOut(r, trozos) {
  if (!trozos.length) return; // nada nuevo: ya se atendió
  r.tail = (r.tail + trozos.map(t => t[1]).join('')).slice(-4000);
  const D = r.dbg;
  if (D.end && r.tail.includes(D.end)) { r.tail = ''; return dbgSend(r, D.quit); } // el programa terminó: cerrar el depurador
  if (!D.prompt.test(r.tail)) return; // aún corriendo
  if (D.start && !r.started) { r.started = true; const c = D.start(r.paradas); if (c.length) dbgSend(r, c.join('\n')); }
  const m = [...r.tail.matchAll(D.at)].filter(m => !m.groups.p?.startsWith('node:')).at(-1); if (!m) return;
  const at = { path: m.groups.p ? dbgPath(m.groups.p, r.dir) : r.ruta, line: +m.groups.l - 1 };
  if (r.going) { r.tail = ''; if (!r.paradas.includes(at.line + 1)) { // Continuar: hasta una ● (el aviso de esta línea no se muestra)
    const last = r.trozos.at(-1); if (last) last[1] = last[1].replace(D.at, '');
    if (r === curRun && $('#out').lastChild) $('#out').lastChild.textContent = $('#out').lastChild.textContent.replace(D.at, '');
    return dbgSend(r, '', true); } r.going = false; }
  if (at.path.toLowerCase() !== cur?.toLowerCase()) openTab(at.path);
  setTimeout(() => { if (!r.fin) dbgPaint(at); }, 300); // si ya terminó, onDone lo limpió: no volver a marcar
}
function dbgPaint(at) {
  if (dbgAt?.cm) dbgAt.cm.removeLineClass(dbgAt.h, 'background', 'dbg-line');
  document.querySelectorAll('.code .cl.dbg').forEach(x => x.classList.remove('dbg'));
  dbgAt = at; if (!at || at.path.toLowerCase() !== cur?.toLowerCase()) return;
  if (editorCM) { at.cm = editorCM; at.h = editorCM.addLineClass(at.line, 'background', 'dbg-line'); editorCM.scrollIntoView({ line: at.line, ch: 0 }, 120); return; }
  const code = $('#view .code'); code?.unfoldTo?.(at.line);
  const row = code?.querySelector(`.cl[data-i="${at.line}"]`); if (!row) return;
  row.classList.add('dbg'); const V = $('#view'), y = row.getBoundingClientRect().top - V.getBoundingClientRect().top;
  if (y < 40 || y > V.clientHeight - 40) V.scrollTop += y - V.clientHeight / 3;
}
addEventListener('keydown', e => { // F5 F10 F11 Mayús+F11 mientras se depura (como VS Code)
  const r = curRun; if (!r?.dbg || r.fin || !/^F(5|10|11)$/.test(e.key)) return;
  e.preventDefault(); dbgKey(r, e.key === 'F5' ? 'c' : e.key === 'F10' ? 'n' : e.shiftKey ? 'o' : 's');
}, true);

// ＞ Terminal: cmd en la carpeta del proyecto (el del archivo abierto, el elegido en Git o el primero) para escribir órdenes
function termCwd() {
  const ps = side?.proyectos || [], inside = p => p && ps.find(x => p.toLowerCase().startsWith(x.ruta.toLowerCase() + '\\') || p.toLowerCase() === x.ruta.toLowerCase());
  return (inside(cur) || inside(gst?.ruta) || ps[0])?.ruta;
}
async function openTerminal(cwd = termCwd()) {
  if (!cwd) return flash('Añade primero un proyecto: la terminal se abre en su carpeta');
  const r = await launch(() => api('/api/terminal', { cwd }), '＞ Terminal · ' + cwd.split(/[\\/]/).pop(), 'terminal (cmd)', cwd, cwd);
  if (!r?.id) return; // no arrancó (el aviso ya salió)
  r.term = true; drawRunBar(); setTimeout(() => $('#stdin').focus(), 50);
}
$('#grip').onmousedown = e => {
  e.preventDefault();
  if (maxZone === 'con') return; // a pantalla completa no se cambia la altura
  const y0 = e.clientY, h0 = $('#panel').offsetHeight;
  const mv = ev => { $('#panel').style.height = Math.max(120, Math.min(innerHeight - 160, h0 + y0 - ev.clientY)) + 'px'; };
  document.body.classList.add('dragging');
  addEventListener('mousemove', mv);
  addEventListener('mouseup', () => { removeEventListener('mousemove', mv); document.body.classList.remove('dragging'); LS('desklens.conH', $('#panel').offsetHeight); }, { once: true });
};
try { const h = localStorage.getItem('desklens.conH'); if (h) $('#panel').style.height = h + 'px'; } catch {}

