// ---------- Git a pantalla completa (⤢): proyectos y ramas · grafo con entrantes y salientes · detalle · cambios ----------
// La columna derecha es la propia vista Git (#gitv), que se muda aquí mientras dura y vuelve a la barra al salir.
const gitFullOn = () => document.body.classList.contains('gitfull');
let gfGraph = null, gfKey = '', gfSel = null, gitvHome = null;
// Disposición de la pantalla de Git, que se recuerda: anchos de las columnas, alto del detalle, paneles ocultos, panel
// ampliado y, por repositorio, el commit elegido y el scroll del historial. (Aquí aún no existe LS: va más abajo.)
const GF_DEF = { izq: 220, der: 330, alto: 300 };
const GF_ANGOSTA = 1000; // por debajo (ancho de #gitfull), historial y commit · cambios comparten columna con pestañas
let gfL = (() => { try { return { ...GF_DEF, sel: {}, scroll: {}, ...JSON.parse(localStorage.getItem('desklens.git.disposicion') || '{}') }; }
  catch { return { ...GF_DEF, sel: {}, scroll: {} }; } })(), gfRestore = false;
const gfSave = () => LS('desklens.git.disposicion', JSON.stringify(gfL));
// Aplica gfL: columnas (ocultas = 0), clases de lo oculto o ampliado, alto del detalle y el estado de los botones
function gitfullLayout(save = true) {
  const G = $('#gitfull'), B = G.querySelector('.gfbody'); if (!B) return;
  const m = gfL.max, L = !gfL.sinIzq && !m, R = !gfL.sinDer && !m;
  // Angosta: dos columnas; la segunda enseña el historial o commit · cambios según la pestaña (gfL.lado)
  const ang = R && G.clientWidth > 0 && G.clientWidth < GF_ANGOSTA, cambios = ang && gfL.lado === 'cambios';
  B.style.gridTemplateColumns = ang ? `${L ? Math.min(gfL.izq, 200) + 'px 5px' : '0 0'} minmax(0,1fr) 0 0`
    : `${L ? gfL.izq + 'px 5px' : '0 0'} minmax(0,1fr) ${R ? '5px ' + gfL.der + 'px' : '0 0'}`;
  G.classList.toggle('nol', !L); G.classList.toggle('nor', !R);
  G.classList.toggle('gfang', ang); G.classList.toggle('gfvcam', cambios);
  G.querySelectorAll('.gflados button').forEach(b => b.classList.toggle('on', (b.dataset.lado === 'cambios') === cambios));
  G.classList.toggle('nod', m === 'hist' || gfL.tab === 'ign' || gfL.tab === 'est' || (gfL.sinDet && m !== 'det')); G.classList.toggle('maxd', m === 'det');
  G.style.setProperty('--gfD', gfL.alto + 'px');
  G.querySelectorAll('.gfpanes button').forEach(b => b.classList.toggle('on', !m && !gfL[b.dataset.k]));
  G.querySelectorAll('[data-gfmax]').forEach(b => { const on = m === b.dataset.gfmax;
    b.innerHTML = svg(on ? 'min' : 'max'); b.title = on ? 'Volver a como estaba (Esc)' : `Ampliar ${b.dataset.gfmax === 'hist' ? 'el historial' : 'el detalle'} a toda la pantalla de Git`; });
  if (save) gfSave();
}
function gitfullMaxBtn(z) { const b = iconBtn('max', '', () => { gfL.max = gfL.max === z ? null : z; gitfullLayout(); }); b.dataset.gfmax = z; return b; }
// Borde que se arrastra (ancho izquierdo, derecho o alto del detalle); doble clic: tamaño original
function gitfullGrip(h, key, calc) {
  h.title = 'Arrastra para cambiar el tamaño · doble clic: el original';
  h.onmousedown = e => {
    e.preventDefault(); const x0 = e.clientX, y0 = e.clientY, v0 = gfL[key];
    h.classList.add('drag'); document.body.classList.add('dragging');
    const mv = ev => { gfL[key] = Math.round(calc(v0, ev.clientX - x0, ev.clientY - y0)); gitfullLayout(false); };
    addEventListener('mousemove', mv);
    addEventListener('mouseup', () => { removeEventListener('mousemove', mv); h.classList.remove('drag'); document.body.classList.remove('dragging'); gfSave(); }, { once: true });
  };
  h.ondblclick = () => { gfL[key] = GF_DEF[key]; gitfullLayout(); };
}
// Se recuerda si Git quedó a pantalla completa o en el panel (predeterminado: panel). keep: cierre de paso (abrir un
// archivo, ir a otra vista), que no cambia lo recordado.
function gitFullOpen() {
  if (!gst || (gst.error && !gst.ruta)) return flash('Elige primero un proyecto');
  if (gitFullOn()) gitFullClose(true); // ya abierta: devolver #gitv a su sitio antes de rehacerla, o se pierde con el innerHTML
  LS('desklens.git.full', '1');
  const G = $('#gitfull');
  G.innerHTML = `<div class="gfptabs" id="gfTabs"><div class="gfpts"></div><button class="ic gfptm" title="Todos los proyectos, también los que no usan git">▾</button></div>
    <div class="gfbar"><b>Git</b><span class="gft" id="gfTitle"></span><span class="sp"></span>
      <label title="Ver también las demás ramas locales y remotas"><input type="checkbox" id="gfAll"> Todas las ramas</label>
      <span class="gfsync" id="gfSync"></span>
      <button class="small gfa" id="gfPull"><span>⇣ Traer</span><small>[pull]</small></button><button class="small gfa" id="gfPush"><span>⇡ Subir</span><small>[push]</small></button>
      <button class="small gfa" id="gfFetch"><span>⟳ Comprobar</span><small>[fetch]</small></button><button class="small gfa" id="gfMerge"><span>⤵ Fusionar</span><small>[merge]</small></button>
      <span class="gfsep"></span>
      <button class="small gfa" id="gfStash"><span>📦 Apartar</span><small>[stash]</small></button><button class="small gfa" id="gfTag"><span>🏷 Guardar versión</span><small>[tag]</small></button>
      <button class="small gfa" id="gfBranch"><span>⎇ Nueva rama</span><small>[branch]</small></button></div>
    <div class="gfbody"><div class="gfside"><h4>Estás en</h4><button class="gfrepo" id="gfRepo" title="Elegir otro proyecto"></button><div class="gfst" id="gfSt"></div>
      <h4 id="gfBrH">Ramas</h4><div id="gfBr"></div><div id="gfMore"></div></div><div class="gfrs l"></div>
      <div class="gfmain"><div class="gfgraph" id="gfGraph"></div><div class="gfrs d"></div><div class="gfdetail" id="gfDetail"></div></div>
      <div class="gfrs r"></div><div class="gfright"></div></div>`;
  // ◧ ⬓ ◨: ocultar o mostrar proyectos y ramas, el detalle del commit y la columna de commit y cambios
  const panes = Object.assign(document.createElement('span'), { className: 'gfpanes' });
  for (const [k, ic, t] of [['sinIzq', 'panelLeft', 'proyectos y ramas'], ['sinDet', 'panelBottom', 'el detalle del commit'], ['sinDer', 'panelRight', 'commit y cambios']])
    { const b = iconBtn(ic, `Mostrar u ocultar ${t}`, () => { gfL[k] = !gfL[k]; gfL.max = null; gitfullLayout(); }); b.dataset.k = k; panes.append(b); }
  G.querySelector('.gft').after(panes);
  const lados = Object.assign(document.createElement('span'), { className: 'gflados', role: 'tablist' }); // solo en pantalla angosta
  for (const [k, t] of [['hist', 'Historial'], ['cambios', 'Commit · Cambios']])
  { const b = Object.assign(document.createElement('button'), { textContent: t, onclick: () => { gfL.lado = k; gitfullLayout(); } });
    b.dataset.lado = k; b.setAttribute('role', 'tab'); lados.append(b); }
  panes.after(lados);
  gitfullGrip(G.querySelector('.gfrs.l'), 'izq', (v, dx) => Math.max(150, Math.min(500, v + dx)));
  gitfullGrip(G.querySelector('.gfrs.r'), 'der', (v, dx) => Math.max(240, Math.min(600, v - dx)));
  gitfullGrip(G.querySelector('.gfrs.d'), 'alto', (v, dx, dy) => Math.max(100, Math.min(innerHeight - 200, v - dy)));
  let st; // el scroll del historial se guarda al pararse (no en cada píxel)
  G.querySelector('#gfGraph').onscroll = e => { clearTimeout(st); st = setTimeout(() => { if (gst && !gfRestore && gfL.tab !== 'ign') { gfL.scroll[gst.ruta] = e.target.scrollTop; gfSave(); } }, 300); };
  G.querySelector('.gfbar').append(Object.assign(iconBtn('min', 'Salir de la pantalla completa (Esc)', () => gitFullClose()), { id: 'gfClose' }));
  gitvHome ||= { parent: $('#gitv').parentNode, next: $('#gitv').nextSibling };
  G.querySelector('.gfright').append($('#gitv'));
  { const mv = Object.assign(document.createElement('div'), { className: 'gfmv' }); // los mismos botones de la barra, debajo del commit
    mv.append($('#gfPull'), $('#gfPush'), $('#gfMerge')); $('#gitv .gcommit').after(mv); }
  $('#gfAll').checked = LS('desklens.git.todas') === '1';
  $('#gfAll').onchange = e => { LS('desklens.git.todas', e.target.checked ? '1' : ''); gfKey = ''; gitFullDraw(); };
  $('#gfPull').onclick = () => mergeOneDialog('pull'); $('#gfPush').onclick = gitPush; $('#gfFetch').onclick = () => gitLong('fetch');
  $('#gfMerge').onclick = gitMergeBtn; $('#gfStash').onclick = () => gitStashDialog(); $('#gfTag').onclick = gitTagDialog; $('#gfBranch').onclick = gitNewBranch;
  G.querySelector('.gfptm').onclick = e => { e.stopPropagation(); gitRepoMenu(e.currentTarget); };
  G.querySelector('.gfpts').onwheel = e => { if (!e.deltaY || e.shiftKey) return; e.preventDefault(); e.currentTarget.scrollLeft += e.deltaY; }; // rueda = de lado
  document.body.classList.add('gitfull', 'vgit');
  gitfullLayout(false);
  gfKey = ''; gfSel = gfL.sel[gst.ruta] || null; gfRestore = true; gitFullDraw();
}
addEventListener('resize', () => { if (gitFullOn()) gitfullLayout(false); }); // cruzar GF_ANGOSTA cambia de 3 a 2 columnas
function gitFullClose(keep = false) {
  if (!keep) LS('desklens.git.full', '');
  document.querySelector('#gitv .gfmv')?.remove(); // Traer · Subir · Fusionar vuelven a nacer con la pantalla completa
  if (gitvHome) gitvHome.parent.insertBefore($('#gitv'), gitvHome.next);
  document.body.classList.remove('gitfull'); $('#gitfull').innerHTML = '';
}
// Dibuja título, proyectos, ramas y (si cambió la punta de la rama o de su remota) el grafo
async function gitFullDraw() {
  if (!gitFullOn() || !gst) return;
  gitProjTabs();
  if (gst.error) return gitSetupDraw(); // sin git: asistente (y nada del proyecto anterior se queda a la vista)
  $('#gfTitle').textContent = `⎇ ${gst.rama}` + (gst.remota ? ` ↔ ${gst.remota}` : ' (sin remota)'); // el proyecto lo dice su pestaña
  gitBarDraw();
  gitFullSide();
  const todas = $('#gfAll').checked, key = `${gst.ruta}|${gst.punta}|${todas}`;
  if (key === gfKey) { $('#gfGraph').style.opacity = ''; gfRestore = false; return; }
  gfKey = key;
  try { gfGraph = await api(`/api/git/grafo?ruta=${encodeURIComponent(gst.ruta)}&todas=${todas ? 1 : 0}`); }
  catch (e) { $('#gfGraph').innerHTML = `<p class="gfmore">${esc(e.message)}</p>`; $('#gfGraph').style.opacity = ''; return; }
  gitGraphDraw();
}
// ---------- proyecto sin git: asistente (① empezar · ② conectar con un servidor, opcional · ③ iniciar sesión, opcional) ----------
let gfIdent = null; // nombre y correo de git ya configurados en este equipo, para rellenar
async function gitSetupDraw() {
  $('#gfTitle').textContent = 'sin git';
  ['#gfPull', '#gfPush', '#gfFetch', '#gfMerge', '#gfStash', '#gfTag', '#gfBranch'].forEach(id => { if ($(id)) $(id).disabled = true; }); $('#gfSync').textContent = '';
  $('#gfRepo').innerHTML = `<b>${esc(projLabel(gst.ruta))}</b><span>▾</span>`;
  $('#gfRepo').onclick = e => { e.stopPropagation(); gitRepoMenu(e.currentTarget); };
  $('#gfSt').textContent = 'Este proyecto no usa git'; $('#gfBrH').textContent = 'Ramas'; $('#gfBr').innerHTML = ''; $('#gfMore').innerHTML = ''; $('#gfBr').classList.remove('gfwait');
  $('#gfDetail').innerHTML = ''; $('#gfConn')?.remove();
  const G = $('#gfGraph'); G.style.opacity = '';
  // la vista Git se refresca sola cada 5 s: si el asistente de este proyecto ya está, no se rehace (borraría lo escrito)
  if (G.querySelector('.gsetup')?.dataset.ruta === gst.ruta) return;
  gfIdent ||= await api('/api/git/identidad').catch(() => ({ nombre: '', correo: '' }));
  if (!gst?.error) return; // mientras tanto se eligió otro proyecto
  G.innerHTML = `<div class="gsetup" data-ruta="${esc(gst.ruta)}">
    <h3>«${esc(projLabel(gst.ruta))}» todavía no usa git</h3>
    <p class="ok">Git guarda versiones de tus archivos <b>en tu PC</b>: commits, historial, ramas y comparar versiones funcionan sin servidor.
      Conectar con GitHub (u otro, o una carpeta de la red) es <b>opcional</b>: sirve para tener copia fuera y compartir, y se puede hacer después.</p>
    <section class="gstep"><h4>① Empezar a usar git aquí</h4>
      <div class="gform"><label>Tu nombre <input id="gsN" value="${esc(gfIdent.nombre)}" placeholder="p. ej. Cesar"></label>
        <label>Tu correo <input id="gsC" value="${esc(gfIdent.correo)}" placeholder="p. ej. tu@correo.com"></label>
        <label>Rama <input id="gsR" value="main"></label></div>
      <p class="ok">El nombre y el correo salen en cada commit; se guardan solo para este proyecto.</p>
      <label class="gchk"><input type="checkbox" id="gsI" checked> Crear un <code>.gitignore</code> con lo habitual (node_modules, vendor, .env, logs…) para no subir lo que no toca</label>
      <div class="gsact"><button class="primary" id="gsGo">Empezar</button><code id="gsCmd"></code></div></section>
    <section class="gstep off"><h4>② Conectar con un servidor <small>(opcional, después)</small></h4>
      <p class="ok">GitHub, GitLab, un servidor propio o una carpeta de la red (<code>\\\\servidor\\repos\\proyecto.git</code>). Aparecerá al empezar.</p></section>
    <section class="gstep off"><h4>③ Iniciar sesión <small>(opcional, después)</small></h4>
      <p class="ok">La primera vez que subas, Windows abre la ventana oficial del servidor para entrar (Git Credential Manager, viene con Git). DeskLens no ve ni guarda tu contraseña.</p></section></div>`;
  const cmd = () => { $('#gsCmd').textContent = `git init -b ${$('#gsR').value.trim() || 'main'} · git add -A · git commit -m "Primer commit"`; };
  $('#gsR').oninput = cmd; cmd();
  $('#gsGo').onclick = async () => {
    const b = $('#gsGo'); b.disabled = true; b.textContent = '⏳ Preparando…';
    try {
      const ov = await api('/api/git/iniciar', { ruta: gst.ruta, nombre: $('#gsN').value, correo: $('#gsC').value, rama: $('#gsR').value, gitignore: $('#gsI').checked });
      gst = { ...ov, ruta: gst.ruta }; gfKey = ''; gfIdent = null;
      flash('✓ Git listo: primer commit hecho'); gitDraw(); loadSide();
    } catch (e) { b.disabled = false; b.textContent = 'Empezar'; ask('Empezar a usar git', e.message, ['Entendido']); }
  };
}
// Mientras el repositorio no tenga remoto: recuadro opcional para conectarlo (y subir); «✕ Ahora no» lo esconde para ese proyecto
function gitConnectBox() {
  const want = !gst.remotos.length && !(gfL.sinServidor || []).includes(gst.ruta), old = $('#gfConn');
  if (old && want && old.dataset.ruta === gst.ruta) return; // ya está: el refresco de 5 s no lo rehace (ni le quita el foco)
  old?.remove();
  if (!want) return;
  const box = Object.assign(document.createElement('div'), { id: 'gfConn', className: 'gconn' }); box.dataset.ruta = gst.ruta;
  box.innerHTML = `<b>② Conectar con un servidor</b> <small>(opcional)</small>
    <input id="gcU" placeholder="https://github.com/usuario/proyecto.git" title="GitHub, GitLab, un servidor propio o una carpeta de la red (\\\\servidor\\repos\\proyecto.git)">
    <div class="gsact"><button class="primary small" id="gcGo">Conectar y subir</button><button class="small" id="gcNo" title="Seguir solo con git en este PC (se puede conectar luego desde aquí al volver a mostrarlo: menú ⋯)">Ahora no</button></div>
    <p class="ok">③ Al subir, si hace falta entrar, se abre la ventana del servidor. DeskLens no ve la contraseña.</p>`;
  $('#gfSt').after(box);
  $('#gcGo').onclick = async () => {
    const url = $('#gcU').value.trim(); if (!url) return $('#gcU').focus();
    if (await gitDo('conectar', [], { mensaje: url })) { flash('✓ Conectado: subiendo…'); gitLong('push'); }
  };
  $('#gcNo').onclick = () => { gfL.sinServidor = [...(gfL.sinServidor || []), gst.ruta]; gfSave(); box.remove(); flash('Seguirás solo con git en este PC'); };
}
// Columna izquierda: el proyecto en un desplegable, su estado en palabras y una fila por rama que junta la local y la
// remota del mismo nombre, con dónde está: al día, por subir/traer, solo en tu PC o solo en el remoto (GitHub…).
function gitFullSide() {
  const web = gst.servicio || 'el remoto', n = (k, s, p) => `${k} ${k === 1 ? s : p}`;
  $('#gfRepo').innerHTML = `<b>${esc(projLabel(gst.ruta))}</b><span>▾</span>`;
  $('#gfRepo').onclick = e => { e.stopPropagation(); gitRepoMenu(e.currentTarget); };
  const sinCommit = gst.preparados.length + gst.cambios.length + gst.conflictos.length;
  const st = [gst.atras && `↓ ${n(gst.atras, 'commit', 'commits')} por traer`, gst.adelante && `↑ ${n(gst.adelante, 'commit', 'commits')} por subir`,
    sinCommit && n(sinCommit, 'archivo sin commit', 'archivos sin commit')].filter(Boolean);
  $('#gfSt').innerHTML = `⎇ ${esc(gst.rama)} · ` + (st.length ? esc(st.join(' · ')) : gst.remota ? `<span class="gbok">✓ Todo al día con ${esc(web)}</span>` : 'sin remoto');
  gitConnectBox();
  const info = new Map((gst.ramas_info || []).map(x => [x.rama, x])), localOf = r => r.split('/').slice(1).join('/');
  const remoteOnly = [...new Set(gst.ramas_remotas.map(localOf))].filter(b => !gst.ramas.includes(b)).sort();
  // orden fijo (alfabético): la actual no sube arriba, así nada se mueve bajo el ratón al cambiar de rama
  const rows = [...gst.ramas].sort().concat(remoteOnly).filter((b, i, a) => b && a.indexOf(b) === i);
  if (gst.rama && !rows.includes(gst.rama)) rows.unshift(gst.rama); // HEAD suelta o rama sin commits
  const otra = gst.en_otra_carpeta || {}, carpetaDe = b => otra[b].split(/[\\/]/).filter(Boolean).pop();
  const state = b => {
    if (otra[b]) return ['gbelse', `📂 abierta en ${carpetaDe(b)}`, `Abierta en ${otra[b]} (otra carpeta de este repositorio). Doble clic: ir allí`];
    if (!gst.ramas.includes(b)) return ['gbweb', 'solo en el servidor', `Doble clic: traerla de ${web} y cambiar a ella`];
    const i = info.get(b);
    if (i?.borrada) return ['gbpc', 'ya no está en el servidor', `La rama que seguía (${i.remota}) se borró en ${web}`];
    if (!i?.remota) return gst.ramas_remotas.some(r => localOf(r) === b) ? ['gbpc', 'sin enlazar', `Existe en ${web} con el mismo nombre, pero esta no la sigue`]
      : ['gbpc', 'solo en tu PC', `Aún no está en ${web} (se publica con Subir / Push)`];
    const t = [i.adelante && `↑${i.adelante} por subir`, i.atras && `↓${i.atras} por traer`].filter(Boolean);
    return t.length ? ['gbmove', t.join(' · '), `Comparada con ${i.remota}`] : ['gbok', '✓ al día', `Igual que ${i.remota}`];
  };
  // Panel «Dónde estoy» en cajas: cada sección es una caja con su banda de título (icono, nombre, número, ⓘ con la
  // ayuda y sus botones); dentro, filas como las del explorador con el estado en una columna alineada a la derecha
  // (✓ al día, ↑ por subir, ↓ por traer, 💻 solo en tu PC, ☁ en el servidor, 📂 abierta en otra carpeta). Un clic en
  // la banda pliega la caja (se recuerda). Las ramas con «/» van en una carpeta plegable (desklens.git.carpetas).
  const shut = gitSideFold(), saveShut = () => LS('desklens.git.secciones', JSON.stringify(shut));
  const box = (into, k, icon, title, n, help, extra) => {
    const b = Object.assign(document.createElement('div'), { className: 'gfbox' + (shut[k] ? ' fold' : '') });
    const h = Object.assign(document.createElement('div'), { className: 'gfbh', title: help + '\nClic: plegar o desplegar' });
    h.innerHTML = `<span class="tw">${shut[k] ? '▸' : '▾'}</span><span class="gfbi">${icon}</span><span class="gfbt">${title}</span>`
      + `<span class="gfbn">${n}</span><span class="sp"></span><span class="gfbq">ⓘ</span>`;
    if (extra) h.append(extra);
    h.onclick = e => { if (e.target.closest('button')) return; shut[k] = !shut[k]; saveShut(); gitFullSide(); };
    const body = Object.assign(document.createElement('div'), { className: 'gfbb' });
    b.append(h, body); into.append(b);
    return shut[k] ? null : body;
  };
  const enWeb = b => gst.ramas_remotas.some(r => localOf(r) === b), hasWeb = gst.remotos.length > 0;
  // símbolos de la columna de estado y su explicación
  const sym = b => {
    const cloud = enWeb(b) ? '<i class="s-off">☁</i>' : '';
    if (otra[b]) return '<i class="s-else">📂</i>';
    if (!gst.ramas.includes(b)) return '<i class="s-web">☁</i>';
    if (!hasWeb) return '';
    const i = info.get(b);
    if (!i?.remota || i.borrada) return '<i class="s-off">💻</i>' + cloud;
    return (i.adelante ? `<i class="s-up">↑${i.adelante}</i>` : '') + (i.atras ? `<i class="s-down">↓${i.atras}</i>` : '')
      + (!i.adelante && !i.atras ? '<i class="s-ok">✓</i>' : '') + cloud;
  };
  const B = $('#gfBr'); B.innerHTML = ''; B.classList.remove('gfwait'); $('#gfBrH').style.display = 'none'; // el título va en la banda de la caja
  const more = Object.assign(button('⋯', e => { e.stopPropagation(); gitBranchMenu(e.currentTarget); }),
    { className: 'ic gfbm', title: `Traer, Subir, Fusionar y más para «${gst.rama}»` });
  const RB = box(B, 'ramas', '⎇', 'Ramas', rows.length, 'Líneas de trabajo.\nClic: cambiar a esa rama · doble clic: compararla con la tuya · clic derecho: más opciones (ver su último commit, fusionar…)', more);
  if (RB) {
    if (rows.length > 10) { // muchas ramas: filtro (lo escrito se conserva al refrescar); filtrando, sin carpetas
      const q = Object.assign(document.createElement('input'), { className: 'gffilt', placeholder: 'Filtrar ramas…', value: gitBrQ, spellcheck: false });
      q.oninput = () => { gitBrQ = q.value; gitFullSide(); setTimeout(() => { const n = $('#gfBr .gffilt'); n?.focus(); n?.setSelectionRange(n.value.length, n.value.length); }); };
      RB.append(q);
    }
    const brRow = (b, label, into, sub) => {
      const [, txt, tip] = state(b), cur = b === gst.rama, tipHash = gst.puntas?.[b] || gst.puntas?.[gst.ramas_remotas.find(r => localOf(r) === b)];
      const r = Object.assign(document.createElement('div'), { className: 'node gfb' + (cur ? ' on' : '') + (sub ? ' gfin' : ''),
        title: `${b}\n${tip}\n` + (cur ? 'Estás en esta rama · clic derecho: más opciones' : 'Clic: cambiar a esta rama · doble clic: compararla con la tuya · clic derecho: más opciones') });
      r.dataset.rama = b;
      r.innerHTML = `<span class="gbd">${cur ? '●' : '○'}</span><span class="gbn">${esc(label)}</span><span class="gbst">${sym(b)}</span>`;
      let wait; // clic: cambiar (tras 250 ms, por si es un doble clic) · doble clic: comparar
      r.onclick = () => { if (cur) return; clearTimeout(wait); wait = setTimeout(() => gitSwitchAsk(b), 250); };
      r.ondblclick = () => { clearTimeout(wait); if (!cur) gitCompareDialog(b); };
      r.oncontextmenu = e => { e.preventDefault(); const at = { x: e.clientX, y: e.clientY }; cur ? gitBranchMenu(at) : gitOtherBranchMenu(at, b, txt); };
      into.append(r);
    };
    const shown = rows.filter(b => !gitBrQ || fold(b).includes(fold(gitBrQ)));
    if (gitBrQ) shown.forEach(b => brRow(b, b, RB));
    else {
      const dirs = (() => { try { return new Set(JSON.parse(LS('desklens.git.carpetas') || '[]')); } catch { return new Set(); } })();
      const groups = new Map(); // «claude/x» → carpeta «claude»
      for (const b of shown) { const i = b.indexOf('/'); if (i > 0) (groups.get(b.slice(0, i)) || groups.set(b.slice(0, i), []).get(b.slice(0, i))).push(b); }
      const done = new Set();
      for (const b of shown) {
        const i = b.indexOf('/');
        if (i <= 0) { brRow(b, b, RB); continue; }
        const g = b.slice(0, i); if (done.has(g)) continue; done.add(g);
        const list = groups.get(g), open = dirs.has(g) || list.includes(gst.rama);
        const d = Object.assign(document.createElement('div'), { className: 'node gfb gfdir', title: `Ramas que empiezan por «${g}/»\nClic: abrir o cerrar` });
        d.innerHTML = `<span class="gbd">${open ? '▾' : '▸'}</span><span class="gbn">📁 ${esc(g)}</span><span class="gbst"><i class="s-off">${list.length}</i></span>`;
        d.onclick = () => { open ? dirs.delete(g) : dirs.add(g); LS('desklens.git.carpetas', JSON.stringify([...dirs])); gitFullSide(); };
        RB.append(d);
        if (open) list.forEach(x => brRow(x, x.slice(i + 1), RB, true));
      }
    }
  }
  const M = $('#gfMore'); M.innerHTML = '';
  const row = (into, html, title, click, menu) => {
    const r = Object.assign(document.createElement('div'), { className: 'node gfb gfx', title, innerHTML: html });
    r.onclick = click; r.oncontextmenu = e => { e.preventDefault(); menu?.({ x: e.clientX, y: e.clientY }); }; into.append(r);
  };
  const none = (into, t) => into.insertAdjacentHTML('beforeend', `<p class="gfnone">${t}</p>`);
  const SB = box(M, 'guardados', '📦', 'Guardados aparte', gst.stashes.length,
    'Cambios a medias que apartas sin hacer commit (git stash), para cambiar de rama y recuperarlos después.\nClic: ver sus archivos · clic derecho: recuperar o borrar');
  if (SB && !gst.stashes.length) none(SB, 'Ninguno');
  if (SB) for (const s of gst.stashes) {
    const m = s.mensaje.match(/^(?:WIP on|On) ([^:]+): (.*)$/) || [, '', s.mensaje], txt = m[2].replace(/^[0-9a-f]{7,} /, '');
    row(SB, `<span class="gbd">📦</span><span class="gbn">${esc(txt)}</span><span class="gbst"><i class="s-off">${m[1] ? `${esc(m[1])} · ` : ''}${fmtRel(+s.fecha)}</i></span>`,
      `${s.id} · ${s.mensaje}\nClic: ver sus archivos y recuperarlo · clic derecho: recuperar o borrar`,
      () => { if (s.hash) gitStashShow(s); },
      at => openMenu(at, [{ head: '📦 ' + txt },
        ['↩  Recuperar', () => gitStashRecover(s, true), { title: 'Vuelven a tus archivos y el guardado desaparece (git stash pop)' }],
        ['↩  Recuperar y dejar copia', () => gitStashRecover(s, false), { title: 'Vuelven a tus archivos y el guardado se queda (git stash apply)' }],
        '-', ['🗑  Borrar…', () => gitStashDrop(s), { danger: true }]]));
    SB.lastChild.dataset.stash = s.id; if (gfSel === s.hash) SB.lastChild.classList.add('son');
  }
  const tags = gst.etiquetas || [];
  const TB = box(M, 'versiones', '🏷', 'Versiones <span class="gfterm">[tags]</span>', tags.length,
    'Versiones marcadas: un nombre fijo («v1.0») puesto a un commit. No se mueve aunque sigas trabajando: sirve para saber qué está en producción o volver a una versión.\nClic: ver ese commit en el historial');
  if (TB && !tags.length) none(TB, 'Ninguna');
  if (TB) for (const t of tags)
    row(TB, `<span class="gbd s-tag">${(t.nota || '').match(/^(✅|🧩|📦|🚀|💾|✎)/)?.[1] || '🏷'}</span><span class="gbn">${esc(t.nombre)}</span><span class="gbst"><i class="s-off">${t.fecha ? esc(dayKey(t.fecha)) : ''}</i></span>`,
      `${t.nombre} · ${t.hash.slice(0, 7)}${t.nota && t.nota !== t.nombre ? `\n${t.nota}` : ''}\nClic: ver ese commit en el historial`,
      () => gitShowCommit(t.hash), at => openMenu(at, [{ head: '🏷 ' + t.nombre }, ['⧉  Copiar el nombre', () => copyText(t.nombre, 'Nombre copiado')]]));
}
let gitBrQ = ''; // lo escrito en «Filtrar ramas…»
const gitSideFold = () => { try { return JSON.parse(LS('desklens.git.secciones') || '{}'); } catch { return {}; } };
// Nombre corto de una rama de %D: sin «HEAD -> » ni el remoto («origin/jeanr» y «jeanr» van juntas)
const branchKey = f => { f = f.replace(/^HEAD -> /, ''); const r = (gst?.remotos || []).find(x => f.startsWith(x + '/')); return r ? f.slice(r.length + 1) : f; };
// Rama que entró en un merge: la del mensaje (git, GitHub, GitLab) o, si no, la etiqueta del commit fusionado
function mergeName(c, by) {
  const m = c.mensaje.match(/^Merge (?:remote-tracking )?branch '([^']+)'|^Merge pull request #\d+ from [^/\s]+\/(\S+)|^Merge branch "?([^"\s]+)/);
  if (m) return branchKey(m[1] || m[2] || m[3]);
  const r = by.get(c.padres[1])?.refs.find(f => !f.startsWith('tag: ') && !/(^|\/)HEAD$/.test(f));
  return r ? branchKey(r) : '';
}
const LANE_COLORS = ['#7c5cdb', '#2f7fd8', '#2e8b57', '#c08a00', '#d0508a', '#1aa3a3', '#d35400'];
let gfOpen = new Set(), gfLine = null; // merges desplegados en la vista sencilla · su estructura (para ir a un commit)
// Vista sencilla (sin «Todas las ramas»): la línea principal, el 1.er padre desde HEAD y desde su remota. Cada merge
// agrupa lo que trajo; se recorren del más viejo al más nuevo y cada commit es del primero que lo alcanza, así un merge
// solo muestra lo que entró con él (lo mismo que `git log p1..p2`, sin pedirlo a git).
function gitMainLine(cs) {
  const by = new Map(cs.map(c => [c.hash, c])), main = new Set(), side = new Map(), claimed = new Set();
  for (const tip of (gst.punta || '').split(':')) for (let h = tip; h && by.has(h) && !main.has(h); h = by.get(h).padres[0]) main.add(h);
  for (const c of [...cs].reverse()) {
    if (!main.has(c.hash) || c.padres.length < 2) continue;
    const got = new Set(), stack = c.padres.slice(1);
    while (stack.length) { const h = stack.pop(); if (!by.has(h) || main.has(h) || claimed.has(h)) continue; claimed.add(h); got.add(h); stack.push(...by.get(h).padres); }
    side.set(c.hash, cs.filter(x => got.has(x.hash)));
  }
  return { by, side, owner: new Map([...side].flatMap(([m, l]) => l.map(x => [x.hash, m]))), top: cs.filter(c => !claimed.has(c.hash)) };
}
// Vista con «Todas las ramas»: una columna por rama, con nombre y color fijos. Cada rama reclama su 1.er padre desde su
// punta (primero main/master, luego la actual, luego el resto); lo que entró por un merge de una rama ya borrada toma el
// nombre del mensaje del merge; lo que quede, «(otras)».
function gitColumns(cs) {
  const by = new Map(cs.map(c => [c.hash, c])), col = new Map(), names = [];
  const claim = (tip, name) => { let j = names.indexOf(name);
    for (let h = tip; h && by.has(h) && !col.has(h); h = by.get(h).padres[0]) { if (j < 0) j = names.push(name) - 1; col.set(h, j); } };
  const rank = n => /^(main|master)$/.test(n) ? 0 : n === gst.rama ? 1 : 2, tips = [];
  for (const c of cs) for (const f of c.refs) { const n = branchKey(f); if (!f.startsWith('tag: ') && n !== 'HEAD' && !n.endsWith('/HEAD')) tips.push([n, c.hash]); }
  tips.sort((a, b) => rank(a[0]) - rank(b[0])).forEach(([n, h]) => claim(h, n));
  for (const c of cs) c.padres.slice(1).forEach(p => claim(p, mergeName(c, by) || 'rama fusionada'));
  for (const c of cs) claim(c.hash, '(otras)');
  return { col, names };
}
// Una fila del historial: lead = lo que va antes del hash (grafo o icono); msg = HTML del mensaje
function gitRow(c, lead, msg, cls = '') {
  const refs = c.refs.map(f => { const h = f.startsWith('HEAD -> '), n = h ? f.slice(8) : f;
    return `<span class="gref${h ? ' head' : ''}${n.includes('/') && !h ? ' rem' : ''}">${esc(n.replace(/^tag: /, '🏷 '))}</span>`; }).join('');
  const row = Object.assign(document.createElement('div'), { className: 'gfrow' + cls + (gfSel === c.hash ? ' on' : ''), title: `${c.corto} · ${c.autor} · ${c.fecha}\n\n${c.mensaje}` });
  row.dataset.lado = c.lado; row.dataset.hash = c.hash;
  row.innerHTML = lead + `<span class="gl">${c.lado === 'entrante' ? '↓' : c.lado === 'saliente' ? '↑' : ''}</span>${refs}`
    + `<span class="gm">${msg ?? esc(c.mensaje)}</span>`
    + (c.n ? `<span class="gfn" title="${c.n} archivo${c.n === 1 ? '' : 's'} cambiado${c.n === 1 ? '' : 's'}">📄 ${c.n}</span>` : '')
    + `<span class="ga">${esc(c.autor)}</span><span class="gfdate" title="${esc(c.fecha)}">${esc(fmtWhen(c.ts))}</span>`;
  row.onclick = () => {
    gfSel = gfL.sel[gst.ruta] = c.hash; gfL.sinDet = false; gitfullLayout(); // elegir un commit vuelve a mostrar su detalle
    $('#gfGraph').querySelectorAll('.gfrow.on').forEach(e => e.classList.remove('on')); row.classList.add('on'); gitCommitDetail(c);
  };
  return row;
}
// ---------- pestaña 🙈 Ignorados: lo que git ignora, en árbol, con tamaños y la regla de .gitignore que lo ignora ----------
// La lista llega enseguida; el tamaño de cada carpeta ignorada se pide aparte (3 a la vez) y la tabla se rellena sola.
// Las carpetas ignoradas se despliegan pidiendo su contenido al abrirlas.
let gfIgn = null; // { ruta, data, sizes: Map(ruta → {archivos, tam}|null), kids: Map(ruta → items), open: Set, closedV: Set, q, solo }
const ignQueue = []; let ignBusy = 0, ignTimer = 0;
function gitTabsHtml() {
  const t = gfIgn?.ruta === gst?.ruta && gfIgn.data ? ignTotal() : null;
  return `<button class="gftab${!['ign', 'est'].includes(gfL.tab) ? ' on' : ''}" data-tab="hist">Historial</button>`
    + `<button class="gftab${gfL.tab === 'ign' ? ' on' : ''}" data-tab="ign" title="Archivos y carpetas que git no sigue por un .gitignore">🙈 Ignorados${
      t ? ` · ${t.n.toLocaleString()} · ${fmtSize(t.tam)}${t.pend ? '…' : ''}` : ''}</button>`
    + `<button class="gftab${gfL.tab === 'est' ? ' on' : ''}" data-tab="est" title="Quién envía más, cuándo se trabaja y horas estimadas, por autor y por rama">📊 Estadística</button>`;
}
function gitTabsBind(h4) { h4.onclick = e => { const t = e.target.closest('[data-tab]')?.dataset.tab; if (t && t !== (gfL.tab || 'hist')) gitTab(t); }; }
function gitTab(t) {
  gfL.tab = t; gitfullLayout();
  if (t === 'ign') gitIgnoredDraw(); else if (t === 'est') gitStatsDraw(); else { gfKey = ''; gitFullDraw(); }
}
function ignSize(ruta) {
  if (gfIgn.sizes.has(ruta)) return;
  gfIgn.sizes.set(ruta, null); ignQueue.push([gfIgn, ruta]); ignPump();
}
function ignPump() {
  while (ignBusy < 3 && ignQueue.length) {
    const [ctx, r] = ignQueue.shift(); if (ctx !== gfIgn) continue;
    ignBusy++;
    api('/api/carpeta/tam?ruta=' + encodeURIComponent(r)).then(s => ctx.sizes.set(r, s)).catch(() => ctx.sizes.set(r, { archivos: 0, tam: 0, error: true }))
      .finally(() => { ignBusy--; ignPump(); if (ctx === gfIgn) { clearTimeout(ignTimer); ignTimer = setTimeout(gitIgnRender, 120); } });
  }
}
// Árbol a partir de las rutas: las carpetas intermedias que no están ignoradas enteras son «virtuales» (solo agrupan)
function ignTree() {
  const root = { virt: true, dir: true, kids: new Map() };
  for (const it of gfIgn.data.ignorados) {
    const parts = it.rel.split('/'); let n = root, rel = '';
    for (const p of parts.slice(0, -1)) {
      rel += (rel ? '/' : '') + p;
      if (!n.kids.has(p)) n.kids.set(p, { name: p, rel, virt: true, dir: true, kids: new Map() });
      n = n.kids.get(p);
    }
    n.kids.set(parts.at(-1), { ...it, name: parts.at(-1) });
  }
  return root;
}
const ignKids = n => n.virt ? [...n.kids.values()] : (gfIgn.kids.get(n.ruta) || []).map(k => ({ name: k.nombre, ruta: k.ruta, dir: k.dir, tam: k.tam, rel: n.rel + '/' + k.nombre }));
function ignStats(n) {
  if (!n.dir) return { n: 1, tam: n.tam || 0, pend: false };
  if (!n.virt) { const s = gfIgn.sizes.get(n.ruta); return s ? { n: s.archivos, tam: s.tam, pend: false } : { n: 0, tam: 0, pend: true }; }
  return ignKids(n).map(ignStats).reduce((a, s) => ({ n: a.n + s.n, tam: a.tam + s.tam, pend: a.pend || s.pend }), { n: 0, tam: 0, pend: false });
}
const ignTotal = () => ignStats(ignTree());
async function gitIgnoredDraw() {
  const G = $('#gfGraph'); G.style.opacity = '';
  if (gfIgn?.ruta !== gst.ruta) gfIgn = { ruta: gst.ruta, data: null, sizes: new Map(), kids: new Map(), open: new Set(), closedV: new Set(), q: '', solo: false };
  G.innerHTML = `<h4>${gitTabsHtml()}<span class="gitot" id="giTot"></span><span class="sp"></span></h4>
    <div class="gitool"><input id="giQ" placeholder="Filtrar por nombre o ruta…" value="${esc(gfIgn.q)}">
      <label><input type="checkbox" id="giSolo"${gfIgn.solo ? ' checked' : ''}> Solo carpetas</label></div>
    <table class="gitab"><thead><tr><th>Nombre</th><th class="num">Archivos</th><th class="num">Tamaño</th><th>Ignorado por</th></tr></thead><tbody id="giBody"></tbody></table>
    <div id="giWarn"></div>`;
  const h4 = G.querySelector('h4'); h4.append(gitfullMaxBtn('hist')); gitTabsBind(h4); gitfullLayout(false);
  $('#giQ').oninput = e => { gfIgn.q = e.target.value; gitIgnRender(); };
  $('#giSolo').onchange = e => { gfIgn.solo = e.target.checked; gitIgnRender(); };
  if (!gfIgn.data) {
    const ctx = gfIgn; $('#giBody').innerHTML = '<tr><td colspan="4" class="gc">Buscando lo que git ignora…</td></tr>';
    try { ctx.data = await api('/api/git/ignorados?ruta=' + encodeURIComponent(ctx.ruta)); }
    catch (e) { if (ctx === gfIgn) $('#giBody').innerHTML = `<tr><td colspan="4" class="gc">⚠️ ${esc(e.message)}</td></tr>`; return; }
    if (ctx !== gfIgn || gfL.tab !== 'ign') return;
    ctx.data.ignorados.filter(x => x.dir).forEach(x => ignSize(x.ruta));
  }
  gitIgnRender();
}
function gitIgnRender() {
  const B = $('#giBody'); if (!B || !gfIgn?.data) return;
  const tot = ignTotal(), plain = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(), words = plain(gfIgn.q).split(/\s+/).filter(Boolean);
  $('#giTot').textContent = `${tot.n.toLocaleString()} archivo${tot.n === 1 ? '' : 's'} · ${fmtSize(tot.tam)}${tot.pend ? ' · calculando…' : ''}`;
  const tab = $('#gfGraph h4 [data-tab=ign]'); if (tab) tab.outerHTML = gitTabsHtml().split('</button>')[1] + '</button>';
  const rows = [], bySize = (a, b) => ignStats(b).tam - ignStats(a).tam || a.name.localeCompare(b.name);
  const walk = (nodes, depth) => { for (const n of nodes.sort(bySize)) {
    if (gfIgn.solo && !n.dir) continue;
    const open = n.virt ? !gfIgn.closedV.has(n.rel) : gfIgn.open.has(n.ruta);
    if (words.length) { if (words.every(w => plain(n.rel).includes(w))) rows.push([n, 0, true]); }
    else rows.push([n, depth, open]);
    if (n.dir && (open || words.length)) walk(ignKids(n), depth + 1);
  } };
  walk(ignKids(ignTree()), 0);
  B.replaceChildren(...rows.map(([n, depth, open]) => {
    const s = ignStats(n), tr = document.createElement('tr'), r = n.regla;
    tr.className = n.dir ? 'gidir' : '';
    tr.innerHTML = `<td><span class="gin" style="padding-left:${depth * 16}px">${n.dir ? `<span class="gitg">${open && !words.length ? '▾' : '▸'}</span>📁` : '<span class="gitg"></span>📄'} `
      + `<bdi>${esc(words.length ? n.rel : n.name)}${n.dir ? '/' : ''}</bdi></span></td>`
      + `<td class="num gc">${s.pend ? '…' : n.dir ? s.n.toLocaleString() : ''}</td><td class="num">${s.pend ? '<span class="gc">calculando…</span>' : fmtSize(s.tam)}</td>`
      + `<td class="gc">${r ? `<a href="#" data-r title="Abrir ${esc(r.archivo)}">${esc(r.archivo)}:${r.linea}</a> <code>${esc(r.patron)}</code>` : n.regla === null && n.dir ? 'todo lo que contiene está ignorado' : ''}</td>`;
    tr.onclick = async e => {
      if (e.target.closest('[data-r]')) { e.preventDefault(); return ignOpenRule(r); }
      if (!n.dir) { gitFullClose(true); return openTab(n.ruta, true); }
      if (n.virt) { gfIgn.closedV.has(n.rel) ? gfIgn.closedV.delete(n.rel) : gfIgn.closedV.add(n.rel); return gitIgnRender(); }
      if (gfIgn.open.has(n.ruta)) { gfIgn.open.delete(n.ruta); return gitIgnRender(); }
      gfIgn.open.add(n.ruta);
      if (!gfIgn.kids.has(n.ruta)) {
        gfIgn.kids.set(n.ruta, []); gitIgnRender();
        try { const ks = (await api('/api/carpeta/lista?ruta=' + encodeURIComponent(n.ruta))).items; gfIgn.kids.set(n.ruta, ks); ks.filter(k => k.dir).forEach(k => ignSize(k.ruta)); }
        catch (err) { flash('⚠️ ' + err.message); }
      }
      gitIgnRender();
    };
    tr.oncontextmenu = e => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY }, [
      ...(n.virt ? [] : [['📁  Mostrar en carpeta', () => api('/api/mostrar', { ruta: n.ruta }).catch(err => ask('Mostrar en carpeta', err.message, ['Entendido']))]]),
      ['⧉  Copiar ruta', () => copyText(n.ruta || n.rel, 'Ruta copiada')]]); };
    return tr;
  }));
  if (!rows.length) B.innerHTML = `<tr><td colspan="4" class="gc">${gfIgn.data.ignorados.length ? 'Nada coincide.' : 'Git no ignora nada en este proyecto.'}</td></tr>`;
  // en .gitignore pero git ya los seguía: el .gitignore no les afecta (error frecuente)
  const sg = gfIgn.data.seguidos;
  $('#giWarn').innerHTML = sg.length ? `<p class="giwarn">⚠ En .gitignore, pero git ya los seguía de antes: el .gitignore no les afecta y siguen subiéndose
      (para que dejen de seguirse: <code>git rm --cached archivo</code>).</p><table class="gitab"><tbody>${sg.map((x, i) => `<tr data-i="${i}"><td>📄 <bdi>${esc(x.rel)}</bdi></td>
      <td class="num">${x.tam == null ? '' : fmtSize(x.tam)}</td><td class="gc">${x.regla ? `<a href="#" data-r>${esc(x.regla.archivo)}:${x.regla.linea}</a> <code>${esc(x.regla.patron)}</code>` : ''}</td></tr>`).join('')}</tbody></table>` : '';
  $('#giWarn').onclick = e => { const tr = e.target.closest('tr[data-i]'); if (!tr) return; e.preventDefault(); const x = sg[+tr.dataset.i];
    if (e.target.closest('[data-r]')) ignOpenRule(x.regla); else { gitFullClose(true); openTab(x.ruta, true); } };
}
// Abre el .gitignore (o .git/info/exclude, o el global) que tiene la regla
function ignOpenRule(r) {
  const p = /^([a-zA-Z]:|[\\/])/.test(r.archivo) ? r.archivo : gfIgn.data.repositorio + '\\' + r.archivo.replace(/\//g, '\\');
  gitFullClose(true); openTab(p, true); flash(`La regla «${r.patron}» está en la línea ${r.linea}`);
}
// ---------- pestaña 📊 Estadística: quién envía más, cuándo se trabaja y cuántas horas (≈), por autor y por rama ----------
// El servidor da cada commit (autor, hora, rama, líneas por archivo); aquí se filtra por fechas, rama y autor y se agrupa.
// Las líneas se calculan una vez por commit: mientras falten, se vuelve a pedir y la pantalla dice cuántos quedan.
// Colores: paleta categórica validada (8 tonos; claro y oscuro), fija por entidad (por su total de siempre, no por el
// filtro), y un 8.º «Otros» gris. Horas ≈ por sesiones: commits de un autor con menos de «pausa» entre sí son una sesión;
// a cada sesión se suma el tiempo previo al primer commit (⚙ Ajustes › Git).
const EST_CAT = { light: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6'],
  dark: ['#3987e5', '#d95926', '#199e70', '#c98500', '#d55181', '#008300', '#9085e9'] };
const EST_SEQ = ['#cde2fb', '#9ec5f4', '#6da7ec', '#3987e5', '#256abf', '#184f95', '#0d366b']; // azul, de poco a mucho
const EST_OTHER = '#8f8f8f';
// archivos que no son trabajo escrito a mano: no suman líneas
const EST_SKIP = /(^|\/)(package-lock\.json|composer\.lock|yarn\.lock|pnpm-lock\.yaml|[^/]+\.min\.(js|css))$|(^|\/)(vendor|node_modules|dist|build)\//i;
const DAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
let gfSt = null; // { ruta, data, commits, err }
const estDark = isDark;
const estDay = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const estParse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const estMonday = d => { const x = new Date(d); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
function estPreset(p) {
  const t = new Date(), y = t.getFullYear();
  const from = p === 'hoy' ? t : p === 'semana' ? estMonday(t) : p === 'mes' ? new Date(y, t.getMonth(), 1)
    : p === 'anio' ? new Date(y, 0, 1) : new Date(Math.min(...(gfSt?.commits || []).map(c => c.ts * 1000), t.getTime()));
  return { desde: estDay(from), hasta: estDay(t), preset: p };
}
const estF = () => (gfL.est ||= { ...estPreset('mes'), grupo: 'semana', rama: '', autor: '', ver: 'commits', serie: 'autor' });
const fmtH = h => h < 1 ? `${Math.round(h * 60)} min` : `${(h < 10 ? Math.round(h * 10) / 10 : Math.round(h)).toLocaleString()} h`;
const fmtN = n => n.toLocaleString();
// horas ≈ por sesiones de cada autor
function estHours(cs) {
  const pausa = (AJ?.est_pausa_min ?? 120) * 60, previo = (AJ?.est_previo_min ?? 30) * 60, by = new Map();
  for (const c of cs) (by.get(c.autor) || by.set(c.autor, []).get(c.autor)).push(c.ts);
  let secs = 0;
  for (const ts of by.values()) {
    ts.sort((a, b) => a - b);
    let s0 = ts[0], last = ts[0];
    for (const t of ts.slice(1)) { if (t - last > pausa) { secs += last - s0 + previo; s0 = t; } last = t; }
    secs += last - s0 + previo;
  }
  return secs / 3600;
}
// un archivo cuenta si es escrito a mano: ni generado (lock, .min, vendor…), ni binario, ni más de 5.000 líneas de golpe
// en un commit (una librería pegada o un volcado, no trabajo escrito)
const estOk = ([f, ad]) => !EST_SKIP.test(f) && ad >= 0 && ad <= 5000;
const estLines = c => (c.files || []).reduce((a, x) => estOk(x) ? [a[0] + x[1], a[1] + x[2]] : a, [0, 0]);
const estWords = c => (c.files || []).reduce((a, x) => estOk(x) ? a + (x[3] || 0) : a, 0);
// Palabras por hora: la de ⚙ Ajustes › Git o, con 0, calibrada con todo el historial del proyecto (palabras ÷ horas por
// tiempo). Un ritmo fijo de tecleo no sirve cuando parte del código se genera o se pega (en homeshape daba 9.840 h
// frente a 181 h por tiempo); calibrado, «por cambios» reparte las horas reales según cuánto se escribió.
function estRitmo() {
  if (AJ?.est_ritmo > 0) return AJ.est_ritmo;
  if (gfSt.ritmo == null) { const w = gfSt.commits.filter(c => !c.merge).reduce((a, c) => a + estWords(c), 0), h = estHours(gfSt.commits);
    gfSt.ritmo = w && h ? w / h : 200; }
  return gfSt.ritmo;
}
// Proyectos de la estadística: el actual o, si se eligieron varios en «Proyectos», todos esos juntos (unificados)
const estRutas = () => { const sel = (gfL.estProy || []).filter(r => side?.proyectos?.some(p => p.ruta === r));
  return sel.length > 1 ? sel : [gst.ruta]; };
const estUnion = () => estRutas().length > 1;
// «Unir autores»: personas con sus firmas de git (config.json › personas); se aplica al cargar y al cambiarlo
let gfPersonas = null;
const estAlias = n => { for (const p of gfPersonas || []) if (p.firmas.includes(n)) return p.nombre; return n; };
function estApplyAlias() {
  for (const c of gfSt.commits) c.autor = estAlias(c.autor0);
  const rankOf = key => { const n = new Map(); gfSt.commits.forEach(c => !c.merge && n.set(c[key], (n.get(c[key]) || 0) + 1));
    return new Map([...n].sort((a, b) => b[1] - a[1]).map(([k], i) => [k, i])); };
  gfSt.rank = { autor: rankOf('autor'), rama: rankOf('rama'), proy: rankOf('proy') }; // color fijo según sus commits de siempre
}
async function gitStatsDraw() {
  const G = $('#gfGraph'); G.style.opacity = '';
  const rutas = estRutas(), key = rutas.join('|') + '|' + gst.punta;
  if (gfSt?.key !== key) gfSt = { key, rutas, data: null };
  if (!gfPersonas) gfPersonas = (await api('/api/personas').catch(() => ({ personas: [] }))).personas;
  G.innerHTML = `<h4>${gitTabsHtml()}<span class="sp"></span></h4><div class="est" id="est"></div>`;
  const h4 = G.querySelector('h4'); h4.append(gitfullMaxBtn('hist')); gitTabsBind(h4); gitfullLayout(false);
  if (!gfSt.data) {
    const ctx = gfSt, faltan = new Map(), total = new Map();
    $('#est').innerHTML = `<p class="gfmore">Leyendo los commits de ${rutas.length > 1 ? `${rutas.length} proyectos` : 'todas las ramas'}…</p>`;
    // cada proyecto: se pide hasta que no le quede nada por contar (líneas y palabras se calculan una vez y se guardan)
    const load = async ruta => { for (;;) {
      let r; try { r = await api('/api/git/estadistica?ruta=' + encodeURIComponent(ruta)); }
      catch (e) { if (rutas.length === 1) throw e; flash(`${projLabel(ruta)}: ${e.message}`); return { commits: [], repositorio: ruta, pendientes: 0 }; } // p. ej. sin git: se salta
      if (ctx !== gfSt) return null;
      faltan.set(ruta, r.pendientes); total.set(ruta, r.commits.length);
      if (!r.pendientes) return r;
      const n = [...faltan.values()].reduce((a, b) => a + b, 0), t = [...total.values()].reduce((a, b) => a + b, 0);
      if (gfL.tab === 'est') $('#est').innerHTML = `<p class="gfmore">Contando las líneas y palabras de cada commit (solo la primera vez; después es al instante): faltan ${n} de ${t}…</p>`;
    } };
    let res; try { res = await Promise.all(rutas.map(load)); }
    catch (e) { if (ctx === gfSt) $('#est').innerHTML = `<p class="gfmore">⚠️ ${esc(e.message)}</p>`; return; }
    if (ctx !== gfSt || gfL.tab !== 'est' || res.includes(null)) return;
    const multi = rutas.length > 1;
    ctx.data = res; ctx.commits = [];
    res.forEach((r, i) => { const proy = projLabel(rutas[i]);
      for (const [h, autor, ts, rama, merge, files] of r.commits)
        ctx.commits.push({ h, autor0: autor, autor, ts, rama: multi ? `${proy} · ${rama}` : rama, merge, files, proy, repo: r.repositorio }); });
    estApplyAlias();
  }
  estRender();
}
const estColor = (key, name) => { const i = gfSt.rank[key].get(name); return i != null && i < 7 ? EST_CAT[estDark() ? 'dark' : 'light'][i] : EST_OTHER; };
function estRender() {
  const E = $('#est'); if (!E || !gfSt?.commits) return;
  if ($('#estTip')) $('#estTip').hidden = true; // el globo del gráfico anterior
  const G = $('#gfGraph'), keepTop = G.scrollTop; // al cambiar de fechas cada bloque se redibuja en su sitio
  const f = estF(), all = gfSt.commits;
  const t0 = estParse(f.desde).getTime() / 1000, t1 = estParse(f.hasta).getTime() / 1000 + 86400;
  if (!estUnion()) f.proy = '';
  const pick = (a, b) => all.filter(c => c.ts >= a && c.ts < b && (!f.rama || c.rama === f.rama) && (!f.autor || c.autor === f.autor) && (!f.proy || c.proy === f.proy));
  const cs = pick(t0, t1), work = cs.filter(c => !c.merge), prev = pick(t0 - (t1 - t0), t0).filter(c => !c.merge);
  const lines = work.reduce((a, c) => { const [x, y] = estLines(c); return [a[0] + x, a[1] + y]; }, [0, 0]);
  const files = new Set(work.flatMap(c => (c.files || []).map(x => x[0])));
  const days = new Set(cs.map(c => estDay(new Date(c.ts * 1000)))), nDays = Math.round((t1 - t0) / 86400);
  const words = work.reduce((a, c) => a + estWords(c), 0), hoursW = words / estRitmo();
  const hours = cs.length ? estHours(cs) : 0, diff = prev.length ? Math.round((work.length - prev.length) / prev.length * 100) : null;
  const opts = (key, label) => `<option value="">${label}</option>` + [...gfSt.rank[key].keys()].map(n => `<option ${f[key] === n ? 'selected' : ''}>${esc(n)}</option>`).join('');
  E.innerHTML = `<div class="estbar">
      <label>Desde <input type="date" id="esD" value="${f.desde}"></label><label>Hasta <input type="date" id="esH" value="${f.hasta}"></label>
      <span class="seg">${[['hoy', 'Hoy'], ['semana', 'Esta semana'], ['mes', 'Este mes'], ['anio', 'Este año'], ['todo', 'Todo']].map(([k, n]) => `<button data-p="${k}" class="${f.preset === k ? 'on' : ''}">${n}</button>`).join('')}</span>
      <select id="esR">${opts('rama', 'Todas las ramas')}</select><select id="esA">${opts('autor', 'Todos los autores')}</select>
      <button class="estproj" id="esP" title="Ver juntos varios proyectos (unificar)">📁 ${estUnion() ? `${estRutas().length} proyectos` : esc(projLabel(gst.ruta))} ▾</button>
      <button class="estproj" id="esU" title="Nombres distintos de la misma persona (p. ej. «jramos» y «Jean Ramos»)">👥 Unir autores…</button></div>
    ${estBlocks(f, `<div class="esttiles">
      <div class="tile"><small>Commits</small><b>${fmtN(work.length)}</b><span>${diff == null ? '' : `${diff >= 0 ? '↑' : '↓'} ${Math.abs(diff)} % que el periodo anterior`}${cs.length - work.length ? ` · ${cs.length - work.length} merge${cs.length - work.length === 1 ? '' : 's'}` : ''}</span></div>
      <div class="tile"><small>Archivos</small><b>${fmtN(files.size)}</b><span>distintos</span></div>
      <div class="tile" title="Sin archivos generados (lock, .min, vendor, node_modules) ni binarios"><small>Líneas</small><b><i>+${fmtN(lines[0])}</i> <em>−${fmtN(lines[1])}</em></b><span>sin generados ni binarios</span></div>
      <div class="tile" title="Palabras añadidas en archivos escritos a mano: sin generados (lock, .min, vendor, node_modules, dist, build), binarios ni archivos con más de 5.000 líneas de golpe"><small>Palabras</small><b>${fmtN(words)}</b><span>escritas ⓘ</span></div>
      <div class="tile hrs" title="Dos estimados (git no guarda cuánto se trabajó):
· por tiempo: commits de un autor con menos de ${AJ?.est_pausa_min ?? 120} min entre sí son una sesión, y a cada una se suman ${AJ?.est_previo_min ?? 30} min previos;
· por cambios: palabras escritas ÷ ${fmtN(Math.round(estRitmo()))} por hora (${AJ?.est_ritmo > 0 ? 'fijado en Ajustes' : 'calibrado con todo el historial del proyecto'}).
Si se parecen, el número es fiable. Se ajustan en ⚙ Ajustes › Git."><small>Horas ≈</small><b>${fmtH(hours)}</b><span>por tiempo ⓘ</span><b class="h2">${fmtH(hoursW)}</b><span>por cambios · ${fmtN(Math.round(estRitmo()))} pal/h</span></div>
      <div class="tile"><small>Días activos</small><b>${days.size}</b><span>de ${nDays}</span></div></div>`)}`;
  const set = o => { Object.assign(f, o); gfSave(); estRender(); };
  E.querySelector('#esD').onchange = e => e.target.value && set({ desde: e.target.value, preset: '' });
  E.querySelector('#esH').onchange = e => e.target.value && set({ hasta: e.target.value, preset: '' });
  E.querySelector('#esR').onchange = e => set({ rama: e.target.value });
  E.querySelector('#esA').onchange = e => set({ autor: e.target.value });
  E.querySelector('#esP').onclick = e => { e.stopPropagation(); estProjMenu(e.currentTarget); };
  E.querySelector('#esU').onclick = e => { e.stopPropagation(); estAliasDialog(); };
  E.onclick = e => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.fold) { const pl = new Set(gfL.estPleg || []); pl.has(b.dataset.fold) ? pl.delete(b.dataset.fold) : pl.add(b.dataset.fold); gfL.estPleg = [...pl]; gfSave(); return estRender(); }
    if (b.dataset.reset != null) { gfL.estOrden = null; gfL.estPleg = []; gfSave(); return estRender(); }
    if (b.dataset.p) set(estPreset(b.dataset.p)); else if (b.dataset.g) set({ grupo: b.dataset.g });
    else if (b.dataset.s) set({ serie: b.dataset.s }); else if (b.dataset.v) set({ ver: b.dataset.v }); };
  // solo los bloques desplegados se dibujan
  if ($('#esChart')) estChart(work, f, t0, t1);
  if ($('#esHeat')) estHeat(work); // sin merges, como el recuadro «Commits» del resumen
  if ($('#esAut')) estTable('#esAut', 'autor', cs, f);
  if ($('#esRam')) estTable('#esRam', 'rama', cs, f);
  if ($('#esPro')) estTable('#esPro', 'proy', cs, f);
  if ($('#esFiles')) estFiles(work);
  E.onmousedown = estDragStart;
  G.scrollTop = keepTop;
}
// Bloques de la Estadística: se mueven arrastrando ⠿ y se pliegan con ▾; el orden y lo plegado se guardan (gfL)
const EST_ORDER = ['resumen', 'grafico', 'horas', 'autores', 'proyectos', 'ramas', 'archivos'];
const estOrder = () => { const all = EST_ORDER.filter(k => k !== 'proyectos' || estUnion()), o = (gfL.estOrden || []).filter(k => all.includes(k));
  return [...o, ...all.filter(k => !o.includes(k))]; };
// Lo que se está mirando, para los subtítulos: «del 01/11/26 al 05/11/26 · rama publico · autor Ana · sin merges»
function estFiltro(f) {
  const d = s => s ? s.split('-').reverse().map((x, i) => i === 2 ? x.slice(2) : x).join('/') : '';
  return [`del ${d(f.desde)} al ${d(f.hasta)}`, f.rama && `rama ${f.rama}`, f.autor && `autor ${f.autor}`, f.proy && `proyecto ${f.proy}`, 'sin merges']
    .filter(Boolean).map(esc).join(' · ');
}
function estBlocks(f, tiles) {
  const seg = (attr, cur, list) => `<span class="seg sm">${list.map(([k, n]) => `<button data-${attr}="${k}" class="${cur === k ? 'on' : ''}">${n}</button>`).join('')}</span>`;
  const B = {
    resumen: ['Resumen', '', tiles],
    grafico: ['Commits por', seg('g', f.grupo, [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']]) + ' ' + seg('s', f.serie, [['autor', 'por autor'], ['rama', 'por rama']]), '<div id="esChart"></div>'],
    horas: ['¿Cuándo se trabaja?', `<small>commits por día de la semana y hora · ${estFiltro(f)}</small>`, '<div id="esHeat"></div>'],
    autores: ['Quién envía más', '<small>todas las ramas, también las remotas</small> ' + seg('v', f.ver, [['commits', 'Commits'], ['lineas', 'Líneas'], ['palabras', 'Palabras'], ['horas', 'Horas']]), '<div id="esAut"></div>'],
    ramas: ['Por rama', '<small>cada commit en la rama donde se hizo (aproximado)</small>', '<div id="esRam"></div>'],
    proyectos: ['Por proyecto', '<small>cuánto se trabajó en cada uno y quién</small>', '<div id="esPro"></div>'],
    archivos: ['Archivos más cambiados', '', '<div id="esFiles"></div>'] };
  const pleg = new Set(gfL.estPleg || []);
  return `<div class="estblocks">${estOrder().map(k => { const p = pleg.has(k);
    return `<section data-k="${k}" class="${p ? 'pleg' : ''}"><h5><span class="grip" title="Arrastra para mover el bloque">⠿</span>`
      + `<button class="fold" data-fold="${k}" title="${p ? 'Desplegar' : 'Plegar'}">${p ? '▸' : '▾'}</button>${B[k][0]} ${p ? '' : B[k][1]}</h5>${p ? '' : B[k][2]}</section>`; }).join('')}</div>
    <p class="estreset"><button data-reset title="Volver al orden de siempre y desplegar todo">↺ Orden original</button></p>`;
}
// Arrastrar un bloque por su asa ⠿: una línea marca dónde caerá (antes o después del bloque bajo el ratón); cerca del
// borde de la columna, la página se desplaza sola. Con el ratón, no con arrastrar del navegador: así no copia texto.
function estDragStart(e) {
  const grip = e.target.closest('.grip'); if (!grip || e.button !== 0) return;
  e.preventDefault();
  const sec = grip.closest('section'), G = $('#gfGraph'), key = sec.dataset.k;
  let target = null, after = false, scroll = 0;
  sec.classList.add('dragging'); document.body.classList.add('dragging');
  const clear = () => document.querySelectorAll('.estblocks .dropb, .estblocks .dropa').forEach(x => x.classList.remove('dropb', 'dropa'));
  const tick = setInterval(() => scroll && (G.scrollTop += scroll), 16);
  const mv = ev => {
    const g = G.getBoundingClientRect(); scroll = ev.clientY < g.top + 40 ? -12 : ev.clientY > g.bottom - 40 ? 12 : 0;
    const over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.estblocks section');
    clear(); target = null;
    if (!over || over === sec) return;
    const r = over.getBoundingClientRect(); after = ev.clientY > r.top + r.height / 2; target = over.dataset.k;
    over.classList.add(after ? 'dropa' : 'dropb');
  };
  addEventListener('mousemove', mv);
  addEventListener('mouseup', () => {
    removeEventListener('mousemove', mv); clearInterval(tick); clear();
    sec.classList.remove('dragging'); document.body.classList.remove('dragging');
    if (!target) return;
    const o = estOrder().filter(k => k !== key); o.splice(o.indexOf(target) + (after ? 1 : 0), 0, key);
    gfL.estOrden = o; gfSave(); estRender();
  }, { once: true });
}
// «📁 Proyectos»: marcar varios los une en una sola estadística; con uno solo, sigue al proyecto actual de Git
function estProjMenu(anchor) {
  const sel = new Set(estUnion() ? estRutas() : [gst.ruta]);
  const ps = side?.proyectos || [];
  openMenu(anchor, [{ head: 'Ver juntos (unificar)' }, ...ps.map(p => [`${sel.has(p.ruta) ? '☑' : '☐'}  ${projLabel(p.ruta)}`, () => {
    sel.has(p.ruta) ? sel.delete(p.ruta) : sel.add(p.ruta);
    gfL.estProy = [...sel]; gfL.est && (gfL.est.rama = '', gfL.est.proy = ''); gfSave(); gitStatsDraw().then(() => estProjMenu($('#esP')));
  }, { title: p.ruta }]), '-', ['Solo el proyecto actual', () => { gfL.estProy = []; gfSave(); gitStatsDraw(); }, sel.size > 1 ? {} : { disabled: true }]]);
}
// «👥 Unir autores»: una fila por persona y una columna por proyecto; en cada casilla, el nombre con que firma ahí.
// Se une arrastrando un nombre a otra fila (o clic en él: «Mover a…»); el nombre a mostrar se escribe. Al abrir, los
// nombres sin persona se juntan con el que se parece (💡: mayúsculas, tildes, números o uno que empieza como otro).
// Se guarda en config.json (/api/personas): sobrevive a cerrar DeskLens y a cambiar de navegador.
const estNorm = n => n.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const estSimilar = (a, b) => { const x = estNorm(a), y = estNorm(b); return x && (x === y || (x.length >= 4 && y.length >= 4 && (x.startsWith(y) || y.startsWith(x)))); };
function estAliasDialog() {
  const info = new Map(); // firma → { n, proy: Map(proyecto → commits), ramas: Set, ultimo }
  for (const c of gfSt.commits) {
    const i = info.get(c.autor0) || info.set(c.autor0, { n: 0, proy: new Map(), ramas: new Set(), ultimo: 0 }).get(c.autor0);
    i.n++; i.proy.set(c.proy, (i.proy.get(c.proy) || 0) + 1); i.ramas.add(c.rama); i.ultimo = Math.max(i.ultimo, c.ts);
  }
  const projs = gfSt.rutas.map(r => projLabel(r));
  // personas guardadas + las firmas nuevas (sugeridas con la más parecida o como persona propia)
  let people = (gfPersonas || []).map(p => ({ nombre: p.nombre, firmas: [...p.firmas], sug: new Set() }));
  const owner = f => people.find(p => p.firmas.includes(f));
  for (const f of [...info.keys()].sort((a, b) => info.get(b).n - info.get(a).n)) {
    if (owner(f)) continue;
    const like = people.find(p => p.firmas.some(g => info.has(g) && estSimilar(f, g)));
    if (like) { like.firmas.push(f); like.sug.add(f); } else people.push({ nombre: f, firmas: [f], sug: new Set() });
  }
  const d = $('#dlg'); d.className = 'sets win uni'; d.oninput = d.onchange = null; d.onclose = null;
  const commitsOf = p => p.firmas.reduce((a, f) => a + (info.get(f)?.n || 0), 0);
  const draw = () => {
    people = people.filter(p => p.firmas.length);
    const shown = people.filter(p => p.firmas.some(f => info.has(f))).sort((a, b) => commitsOf(b) - commitsOf(a));
    d.innerHTML = `<header><b>Unir autores</b></header><div class="wbody">
      <p class="ok">Cada fila es una persona. En cada proyecto, el nombre con el que firma en git. <b>Arrastra un nombre a otra fila</b> si es la misma persona
        (o haz clic en él para elegir). Escribe a la izquierda cómo quieres verla en la Estadística.</p>
      <div class="unitab"><table class="esttab"><thead><tr><th>Persona <small>(se muestra como)</small></th>${projs.map(n => `<th>${esc(n)}</th>`).join('')}</tr></thead>
      <tbody>${shown.map(p => `<tr data-i="${people.indexOf(p)}"><td><input class="uname" value="${esc(p.nombre)}" data-i="${people.indexOf(p)}"></td>${projs.map(pr =>
        `<td>${p.firmas.filter(f => info.get(f)?.proy.has(pr)).map(f => { const i = info.get(f);
          return `<span class="chip${p.sug.has(f) ? ' sug' : ''}" data-f="${esc(f)}" title="${esc(f)} en ${esc(pr)}: ${i.proy.get(pr)} commit${i.proy.get(pr) === 1 ? '' : 's'} · último ${esc(fmtWhen(i.ultimo))}\nRamas: ${esc([...i.ramas].slice(0, 6).join(', '))}${p.sug.has(f) ? '\n💡 Junto por parecido: si no es la misma persona, arrástralo a «otra persona»' : ''}\nArrastra a otra fila o haz clic para moverlo">${p.sug.has(f) ? '💡 ' : ''}${esc(f)}</span>`; }).join('')}</td>`).join('')}</tr>`).join('')}
      <tr data-new class="unew"><td colspan="${projs.length + 1}">＋ Suelta aquí un nombre para separarlo como otra persona</td></tr></tbody></table></div>
      ${projs.length < 2 ? '<p class="ok">Solo se ve el proyecto actual: para ver aquí todos, elige varios en «📁 Proyectos».</p>' : ''}</div>
      <footer><span class="ok">${shown.length} persona${shown.length === 1 ? '' : 's'} · ${info.size} nombre${info.size === 1 ? '' : 's'} en ${projs.length} proyecto${projs.length === 1 ? '' : 's'} · se guarda en config.json</span><div class="exp-actions"></div></footer>`;
    d.querySelectorAll('.uname').forEach(i => i.oninput = () => { people[+i.dataset.i].nombre = i.value; });
    d.querySelector('.exp-actions').append(Object.assign(button('Guardar', async () => {
      try { gfPersonas = (await api('/api/personas', { personas: people.map(p => ({ nombre: p.nombre.trim() || p.firmas[0], firmas: p.firmas })) })).personas; }
      catch (e) { return ask('Unir autores', e.message, ['Entendido']); }
      d.close(); estApplyAlias(); if (gfL.est) gfL.est.autor = ''; estRender(); flash('✓ Autores unidos (guardado)');
    }), { className: 'primary' }), button('Cancelar', () => d.close()));
  };
  const move = (f, to) => { // to: índice de persona, o 'new'
    const from = owner(f); if (!from) return;
    from.firmas = from.firmas.filter(x => x !== f); from.sug.delete(f);
    if (to === 'new') people.push({ nombre: f, firmas: [f], sug: new Set() }); else people[to].firmas.push(f);
    draw();
  };
  // arrastrar un nombre con el ratón (como los bloques: sin el arrastrar del navegador); sin moverse = clic → menú
  d.onmousedown = e => {
    const chip = e.target.closest('.chip'); if (!chip || e.button !== 0) return;
    e.preventDefault();
    const f = chip.dataset.f, x0 = e.clientX, y0 = e.clientY; let ghost = null, over = null;
    const mv = ev => {
      if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
      ghost ||= document.body.appendChild(Object.assign(document.createElement('span'), { className: 'chip ghost', textContent: f }));
      Object.assign(ghost.style, { left: ev.clientX + 8 + 'px', top: ev.clientY + 6 + 'px' });
      over?.classList.remove('drop'); over = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.unitab tbody tr'); over?.classList.add('drop');
    };
    addEventListener('mousemove', mv);
    addEventListener('mouseup', () => {
      removeEventListener('mousemove', mv); over?.classList.remove('drop');
      if (!ghost) return openMenu(chip, [{ head: `«${f}» es de…` }, ...people.filter(p => !p.firmas.includes(f) && p.firmas.some(g => info.has(g)))
        .map(p => [p.nombre, () => move(f, people.indexOf(p))]), '-', ['＋ Otra persona', () => move(f, 'new')]]);
      ghost.remove();
      if (over?.dataset.new != null) move(f, 'new'); else if (over?.dataset.i != null && people[+over.dataset.i] !== owner(f)) move(f, +over.dataset.i);
    }, { once: true });
  };
  draw(); d.showModal();
}
// tooltip compartido de los gráficos
function estTip(el, html) {
  let T = $('#estTip'); if (!T) T = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'estTip', className: 'esttip' }));
  el.onmousemove = e => { T.innerHTML = html; T.hidden = false; T.style.left = Math.min(e.clientX + 12, innerWidth - T.offsetWidth - 8) + 'px'; T.style.top = (e.clientY + 14) + 'px'; };
  el.onmouseleave = () => { T.hidden = true; };
}
// barras apiladas por periodo (día, semana o mes), una capa por autor o rama (7 + «Otros»)
function estChart(work, f, t0, t1) {
  const C = $('#esChart'), key = f.serie, keyOf = d => f.grupo === 'dia' ? estDay(d) : f.grupo === 'semana' ? estDay(estMonday(d)) : estDay(d).slice(0, 7);
  const buckets = [];
  for (let d = estParse(f.desde); d.getTime() / 1000 < t1; d.setDate(d.getDate() + 1)) { const k = keyOf(d); if (buckets.at(-1) !== k) buckets.push(k); }
  if (buckets.length > 400) return C.innerHTML = '<p class="gfmore">Demasiados días para verlos uno a uno: agrupa por semana o mes.</p>';
  const series = [...new Set(work.map(c => c[key]))].sort((a, b) => (gfSt.rank[key].get(a) ?? 99) - (gfSt.rank[key].get(b) ?? 99));
  const shown = series.slice(0, 7), label = n => shown.includes(n) ? n : 'Otros';
  const grid = new Map(buckets.map(b => [b, new Map()]));
  for (const c of work) { const m = grid.get(keyOf(new Date(c.ts * 1000))); if (m) m.set(label(c[key]), (m.get(label(c[key])) || 0) + 1); }
  const names = [...shown, ...(series.length > 7 ? ['Otros'] : [])], max = Math.max(1, ...[...grid.values()].map(m => [...m.values()].reduce((a, b) => a + b, 0)));
  const W = Math.max(300, C.clientWidth || 600), H = 180, L = 34, B = 22, slot = (W - L) / buckets.length, bw = Math.min(24, Math.max(3, slot - 2));
  const step = max <= 5 ? 1 : max <= 10 ? 2 : max <= 25 ? 5 : max <= 50 ? 10 : Math.ceil(max / 5 / 10) * 10, top = Math.ceil(max / step) * step;
  const y = v => H - B - (v / top) * (H - B - 8);
  let svg = '';
  for (let v = 0; v <= top; v += step) svg += `<line x1="${L}" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${L - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v}</text>`;
  const fmtB = b => f.grupo === 'mes' ? new Date(b + '-01T00:00').toLocaleDateString([], { month: 'short', year: '2-digit' })
    : estParse(b).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const every = Math.ceil(buckets.length / Math.max(1, Math.floor((W - L) / 64)));
  buckets.forEach((b, i) => {
    const x = L + i * slot + (slot - bw) / 2, m = grid.get(b);
    let acc = 0;
    names.forEach((n, j) => {
      const v = m.get(n) || 0; if (!v) return;
      const last = !names.slice(j + 1).some(k => m.get(k)), y0 = y(acc), y1 = y(acc + v) + (last ? 0 : 2); acc += v; // 2 px de aire entre capas
      const hgt = Math.max(1, y0 - y1), r = last ? Math.min(4, bw / 2, hgt) : 0;
      svg += `<path data-b="${i}" data-n="${esc(n)}" fill="${n === 'Otros' ? EST_OTHER : estColor(key, n)}" d="M${x} ${y0}V${y1 + r}${r ? `q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}` : `h${bw}`}V${y0}Z"/>`;
    });
    if (i % every === 0) svg += `<text x="${L + i * slot + slot / 2}" y="${H - 6}" class="ax" text-anchor="middle">${esc(fmtB(b))}</text>`;
  });
  C.innerHTML = (names.length > 1 ? `<div class="estleg">${names.map(n => `<span><i style="background:${n === 'Otros' ? EST_OTHER : estColor(key, n)}"></i>${esc(n)}</span>`).join('')}</div>` : '')
    + `<svg width="${W}" height="${H}" class="estsvg">${svg}</svg>`;
  C.querySelectorAll('path').forEach(p => { const b = buckets[+p.dataset.b], m = grid.get(b), tot = [...m.values()].reduce((a, v) => a + v, 0);
    estTip(p, `<b>${esc(fmtB(b))}</b> · ${tot} commit${tot === 1 ? '' : 's'}<br>${[...m].sort((a, c) => c[1] - a[1]).map(([n, v]) => `${n === p.dataset.n ? '<b>' : ''}${esc(n)}: ${v}${n === p.dataset.n ? '</b>' : ''}`).join('<br>')}`); });
}
// mapa de calor día de la semana × hora
function estHeat(cs) {
  const H = $('#esHeat'), m = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const c of cs) { const d = new Date(c.ts * 1000); m[(d.getDay() + 6) % 7][d.getHours()]++; }
  const max = Math.max(0, ...m.flat());
  if (!max) return H.innerHTML = '<p class="gfmore">Sin commits en este periodo.</p>';
  let best = [0, 0]; m.forEach((r, i) => r.forEach((v, j) => { if (v > m[best[0]][best[1]]) best = [i, j]; }));
  // de poco a mucho: en claro, de claro a oscuro; en oscuro al revés (lo poco se acerca al fondo, lo mucho resalta)
  const seq = estDark() ? [...EST_SEQ].reverse() : EST_SEQ;
  const cell = v => v ? seq[Math.min(seq.length - 1, Math.floor(v / max * (seq.length - 0.01)))] : 'transparent';
  H.innerHTML = `<div class="heat"><span></span>${Array.from({ length: 24 }, (_, h) => `<span class="hx">${h % 3 ? '' : h + 'h'}</span>`).join('')}
    ${m.map((r, i) => `<span class="hy">${DAYS_ES[i]}</span>${r.map((v, h) => `<i data-d="${i}" data-h="${h}" style="background:${cell(v)}"${v ? '' : ' class="z"'}></i>`).join('')}`).join('')}</div>
    <p class="esthint">Hora con más trabajo: <b>${DAYS_ES[best[0]].toLowerCase()} de ${best[1]} a ${best[1] + 1} h</b> (${m[best[0]][best[1]]} commits) · más intenso = más commits</p>`;
  H.querySelectorAll('i').forEach(i => { const v = m[i.dataset.d][i.dataset.h]; estTip(i, `<b>${DAYS_ES[i.dataset.d]} ${i.dataset.h}:00–${+i.dataset.h + 1}:00</b><br>${v} commit${v === 1 ? '' : 's'}`); });
}
// tabla con barra de %: por autor o por rama; «ver» elige si el % es de commits, líneas u horas; clic: filtrar
function estTable(sel, key, cs, f) {
  const by = new Map();
  for (const c of cs) (by.get(c[key]) || by.set(c[key], []).get(c[key])).push(c);
  const rows = [...by].map(([n, list]) => { const w = list.filter(c => !c.merge), l = w.reduce((a, c) => { const [x, y] = estLines(c); return [a[0] + x, a[1] + y]; }, [0, 0]);
    const pal = w.reduce((a, c) => a + estWords(c), 0);
    const share = k => { const m = new Map(); w.forEach(c => m.set(c[k], (m.get(c[k]) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1]); };
    const otras = key === 'proy' ? share('autor').map(([a, v]) => `${a} ${Math.round(v / (w.length || 1) * 100)} %`)
      : key === 'autor' && estUnion() ? share('proy').map(([p, v]) => `${p} ${v}`)
      : key === 'autor' ? [...new Set(w.map(c => c.rama))] : [...new Set(w.map(c => c.autor))];
    return { n, commits: w.length, mas: l[0], menos: l[1], pal, horasC: pal / estRitmo(), horas: estHours(list), ultimo: Math.max(...list.map(c => c.ts)), otras }; });
  const val = r => f.ver === 'lineas' ? r.mas + r.menos : f.ver === 'palabras' ? r.pal : f.ver === 'horas' ? r.horas : r.commits, tot = rows.reduce((a, r) => a + val(r), 0) || 1;
  rows.sort((a, b) => val(b) - val(a));
  const T = $(sel);
  if (!rows.length) return T.innerHTML = '<p class="gfmore">Sin commits en este periodo.</p>';
  T.innerHTML = `<table class="esttab"><thead><tr><th>${{ autor: 'Autor', rama: 'Rama', proy: 'Proyecto' }[key]}</th><th class="pc">% de ${f.ver === 'lineas' ? 'líneas' : f.ver}</th><th class="num">Commits</th><th class="num">+líneas</th><th class="num">−líneas</th><th class="num">Palabras</th><th class="num" title="por tiempo · por cambios">Horas ≈ <small>tiempo · cambios</small></th><th>Último</th><th>${key === 'proy' ? 'Autores' : key === 'autor' ? (estUnion() ? 'Proyectos' : 'Ramas') : 'Autores'}</th></tr></thead><tbody>${rows.map(r => {
    const pc = val(r) / tot * 100;
    return `<tr data-n="${esc(r.n)}" class="${f[key] === r.n ? 'on' : ''}" title="Clic: ver solo «${esc(r.n)}» (otra vez: quitar el filtro)"><td><i class="sw" style="background:${estColor(key, r.n)}"></i>${esc(r.n)}</td>
      <td class="pc"><span class="pcn">${pc < 1 && pc > 0 ? '<1' : Math.round(pc)} %</span><span class="pcbar"><i style="width:${pc}%;background:${estColor(key, r.n)}"></i></span></td>
      <td class="num">${fmtN(r.commits)}</td><td class="num add">+${fmtN(r.mas)}</td><td class="num del">−${fmtN(r.menos)}</td><td class="num">${fmtN(r.pal)}</td><td class="num">${fmtH(r.horas)} · ${fmtH(r.horasC)}</td>
      <td class="gc">${esc(fmtWhen(r.ultimo))}</td><td class="gc ot" title="${esc(r.otras.join(' · '))}">${esc(r.otras.slice(0, 4).join(' · '))}${r.otras.length > 4 ? '…' : ''}</td></tr>`; }).join('')}</tbody></table>`;
  T.querySelector('tbody').onclick = e => { const tr = e.target.closest('tr'); if (!tr) return; f[key] = f[key] === tr.dataset.n ? '' : tr.dataset.n; gfSave(); estRender(); };
}
function estFiles(work) {
  const n = new Map();
  const multi = estUnion(), where = new Map();
  for (const c of work) for (const x of c.files || []) if (!EST_SKIP.test(x[0])) {
    const k = multi ? `${c.proy} · ${x[0]}` : x[0]; n.set(k, (n.get(k) || 0) + 1); where.set(k, c.repo + '\\' + x[0].replace(/\//g, '\\')); }
  const top = [...n].sort((a, b) => b[1] - a[1]).slice(0, 10), max = top[0]?.[1] || 1, F = $('#esFiles');
  F.innerHTML = top.length ? `<table class="esttab"><tbody>${top.map(([p, v]) => `<tr data-p="${esc(p)}" title="Clic: abrir ${esc(p)}"><td class="fp"><bdi>${esc(p)}</bdi></td>
    <td class="pc"><span class="pcbar"><i style="width:${v / max * 100}%;background:${EST_CAT[estDark() ? 'dark' : 'light'][0]}"></i></span></td><td class="num">${v} ${v === 1 ? 'vez' : 'veces'}</td></tr>`).join('')}</tbody></table>`
    : '<p class="gfmore">Sin commits en este periodo.</p>';
  F.onclick = e => { const tr = e.target.closest('tr[data-p]'); if (!tr) return; gitFullClose(true); openTab(where.get(tr.dataset.p), true); };
}
// keep: solo se redibuja la lista (desplegar un merge), sin volver a pedir el detalle ni mover el scroll
function gitGraphDraw(keep = false) {
  if (gfL.tab === 'ign') return gitIgnoredDraw(); // las pestañas 🙈 y 📊 ocupan el sitio del historial
  if (gfL.tab === 'est') return gitStatsDraw();
  const G = $('#gfGraph'), cs = gfGraph.commits, top = G.scrollTop; G.innerHTML = ''; G.style.opacity = '';
  if (!cs.length) return G.innerHTML = '<p class="gfmore">Este repositorio aún no tiene commits.</p>';
  const nIn = cs.filter(c => c.lado === 'entrante').length, nOut = cs.filter(c => c.lado === 'saliente').length;
  G.insertAdjacentHTML('beforeend', `<h4>${gitTabsHtml()}${gfGraph.remota ? ` · <span style="color:#2f7fd8">↓ ${nIn} por traer</span> · <span style="color:var(--accent)">↑ ${nOut} por subir</span>` : ''}<span class="sp"></span></h4>`);
  G.querySelector('h4').append(gitfullMaxBtn('hist')); gitTabsBind(G.querySelector('h4')); gitfullLayout(false);
  const head = c => c.refs.some(f => f.startsWith('HEAD'));
  if (!$('#gfAll').checked) {
    gfLine = gitMainLine(cs);
    for (const c of gfLine.top) {
      const sub = gfLine.side.get(c.hash);
      if (!sub) { G.append(gitRow(c, `<span class="gi${head(c) ? ' head' : ''}">${head(c) ? '○' : '●'}</span>`)); continue; }
      const open = gfOpen.has(c.hash), name = mergeName(c, gfLine.by);
      const row = gitRow(c, '<span class="gi">⤵</span>', `<button class="gtog" title="${open ? 'Ocultar' : 'Ver'} los commits que entraron">${open ? '▾' : '▸'}</button>`
        + ` Fusionó ${name ? `<b>«${esc(name)}»</b>` : 'otra rama'} · ${sub.length} commit${sub.length === 1 ? '' : 's'}`, ' merge');
      row.querySelector('.gtog').onclick = e => { e.stopPropagation(); open ? gfOpen.delete(c.hash) : gfOpen.add(c.hash); gitGraphDraw(true); };
      G.append(row);
      if (open) sub.forEach(s => G.append(gitRow(s, '<span class="gi">·</span>', null, ' sub')));
    }
  } else {
    gfLine = null;
    const { col, names } = gitColumns(cs), W = 20, H = 28, X = j => 10 + j * W, Y = k => k * H + H / 2, idx = new Map(cs.map((c, k) => [c.hash, k]));
    const color = j => LANE_COLORS[j % LANE_COLORS.length], width = X(names.length - 1) + 10;
    let svg = '';
    cs.forEach((c, k) => {
      const j = col.get(c.hash);
      c.padres.forEach((p, n) => {
        const kp = idx.get(p), jp = col.get(p);
        if (kp == null) svg += `<path d="M${X(j)} ${Y(k)} V${cs.length * H}" stroke="${color(j)}"/>`; // el padre está más abajo de lo cargado
        else if (jp === j) svg += `<path d="M${X(j)} ${Y(k)} V${Y(kp)}" stroke="${color(j)}"/>`;
        else if (n > 0) svg += `<path d="M${X(j)} ${Y(k)} L${X(jp)} ${Math.min(Y(k) + H, Y(kp))} V${Y(kp)}" stroke="${color(jp)}"/>`; // merge: va a la rama que entró y baja por ella
        else svg += `<path d="M${X(j)} ${Y(k)} V${Math.max(Y(k), Y(kp) - H)} L${X(jp)} ${Y(kp)}" stroke="${color(j)}"/>`; // rama que nace de p
      });
    });
    cs.forEach((c, k) => { const j = col.get(c.hash);
      svg += `<circle cx="${X(j)}" cy="${Y(k)}" r="${head(c) ? 5 : 4}" fill="${head(c) ? 'var(--bg)' : color(j)}" stroke="${color(j)}" stroke-width="${head(c) ? 2.5 : 1}"/>`; });
    G.insertAdjacentHTML('beforeend', `<div class="gfcols" style="width:${width}px">${names.map((n, j) =>
      `<span style="left:${X(j) - 7}px;color:${color(j)}" title="${esc(n)}">${esc(n)}</span>`).join('')}</div>`);
    const wrap = Object.assign(document.createElement('div'), { className: 'gfwrap' });
    wrap.innerHTML = `<svg width="${width}" height="${cs.length * H}" fill="none" stroke-width="2">${svg}</svg>`;
    cs.forEach(c => wrap.append(gitRow(c, `<span style="width:${width}px;flex:none"></span>`)));
    G.append(wrap);
  }
  if (gfGraph.mas) G.insertAdjacentHTML('beforeend', '<p class="gfmore">Se muestran los 300 commits más recientes.</p>');
  if (keep) return G.scrollTop = top;
  G.scrollTop = gfRestore ? gfL.scroll[gst.ruta] || 0 : top; gfRestore = false;
  const sel = gfSel && cs.find(c => c.hash === gfSel); if (sel) gitCommitDetail(sel); else $('#gfDetail').innerHTML = '';
}
// Detalle de un commit: cabecera completa (mensaje entero, hash con copiar, autor y email, fecha absoluta y relativa,
// padres que llevan a su fila del grafo, ramas y etiquetas que lo contienen, totales) y la tabla de archivos, que se
// ordena por columnas (se recuerda) y se filtra. «Ver»: comparador en texto, imágenes antes/después lado a lado.
const IMG_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'ico']);
// Commits para personas: el día («Hoy», «Ayer», «lunes 2 nov», «2 nov 2025»), la hora o «hace N min», y el mensaje
// partido en título (lo que va antes de «: », si es corto) y detalle. ts: segundos (author time de git).
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'], MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
function dayKey(ts) {
  const d = new Date(ts * 1000), t = new Date(), n = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  return n === 0 ? 'Hoy' : n === 1 ? 'Ayer' : `${n < 7 ? DIAS[d.getDay()] + ' ' : ''}${d.getDate()} ${MESES[d.getMonth()]}${d.getFullYear() !== t.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
const hhmm = ts => new Date(ts * 1000).toTimeString().slice(0, 5);
function fmtWhen(ts) {
  if (!ts) return '';
  const m = (Date.now() / 1000 - ts) / 60, k = dayKey(ts);
  return m < 1 ? 'ahora' : m < 60 ? `hace ${Math.round(m)} min` : k === 'Hoy' ? hhmm(ts) : k === 'Ayer' ? 'ayer ' + hhmm(ts) : k;
}
const msgParts = m => { const i = m.indexOf(': '); return i > 0 && i <= 50 ? [m.slice(0, i), m.slice(i + 2)] : [m, '']; };
const fmtRel = t => { const m = Math.round((Date.now() / 1000 - t) / 60); return m < 1 ? 'ahora' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h`
  : m < 2880 ? 'ayer' : m < 43200 ? `hace ${Math.round(m / 1440)} días` : m < 525600 ? `hace ${Math.round(m / 43200)} meses` : `hace ${Math.round(m / 525600)} años`; };
let gdSort = (() => { try { return JSON.parse(LS('desklens.git.orden') || 'null') || { col: 'rel', dir: 1 }; } catch { return { col: 'rel', dir: 1 }; } })();
async function gitCommitDetail(c) {
  const D = $('#gfDetail'); D.classList.toggle('gdst', !!c.guardado); // guardado aparte: su propia cabecera (gitStashShow)
  D.innerHTML = `<div class="gdh"><b>${esc(c.mensaje)}</b></div><p class="gfmore">Cargando…</p>`;
  let r, info;
  try {
    [r, info] = await Promise.all([api(`/api/git/archivos?ruta=${encodeURIComponent(gst.ruta)}&hash=${c.hash}`),
      api(`/api/git/commit?ruta=${encodeURIComponent(gst.ruta)}&hash=${c.hash}`)]);
  } catch (e) { D.lastChild.textContent = e.message; return; }
  if (gfSel !== c.hash) return;
  const [titulo, ...resto] = info.mensaje.split('\n'), cuerpo = resto.join('\n').trim();
  const fecha = new Date(info.fecha * 1000), files = r.archivos.map(f => {
    const name = f.rel.split('/').pop(), dir = f.rel.slice(0, -name.length - 1);
    return { ...f, name, dir, ext: name.includes('.') ? name.split('.').pop().toLowerCase() : '', tam: info.tamanos[f.rel] ?? null };
  });
  const mas = files.reduce((a, f) => a + (f.mas || 0), 0), menos = files.reduce((a, f) => a + (f.menos || 0), 0), bin = files.filter(f => f.mas == null).length;
  const chips = [...info.ramas.map(b => `<span class="gref${b.includes('/') ? ' rem' : ''}">${esc(b)}</span>`), ...info.etiquetas.map(t => `<span class="gref">🏷 ${esc(t)}</span>`)].join('');
  // cabecera en dos líneas fijas (título; autor · fecha · rama · archivos) y el resto plegado (desklens.git.detalle,
  // plegado por defecto): mensaje completo, email, padres, quién lo aplicó y todas las ramas/etiquetas
  const rama = info.ramas.find(b => !b.includes('/')) || info.ramas[0], lineas = cuerpo ? cuerpo.split('\n').length : 0;
  D.innerHTML = `<div class="gdh"><div class="gdt"><button class="small gdtog" data-tog></button><b title="${esc(titulo)}">${esc(titulo)}</b><span class="sp"></span>
      <button class="small" data-copy title="Copiar el hash completo\n${esc(info.hash)}">⧉ ${esc(info.hash.slice(0, 7))}</button><button class="small" data-more title="Más acciones">⋯</button><span data-pane></span></div>
    <div class="gdm gdtot">👤 ${esc(info.autor)} · <span title="${esc(fecha.toLocaleString())}">${fecha.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })} (${fmtRel(info.fecha)})</span>
      ${rama ? ` · ⎇ ${esc(rama)}` : ''} · ${files.length} archivo${files.length === 1 ? '' : 's'} <i>+${mas}</i> <em>−${menos}</em>${bin ? ` · ${bin} binario${bin === 1 ? '' : 's'}` : ''}
      ${c.lado ? ` · <b class="${c.lado}">${c.lado === 'entrante' ? '↓ por traer' : '↑ por subir'}</b>` : ''}</div>
    <div class="gdmore">${cuerpo ? `<pre class="gdbody">${esc(cuerpo)}</pre>` : ''}
    <div class="gdm"><span class="mail">${esc(info.email)}</span>${info.aplico ? ` · aplicado por ${esc(info.aplico)}` : ''} · ${info.padres.length ? `padre${info.padres.length > 1 ? 's' : ''} ${info.padres.map(p => `<a href="#" data-p="${p}">${p.slice(0, 7)}</a>`).join(' + ')}` : 'primer commit'}</div>
    ${chips ? `<div class="gdm">En: ${chips}</div>` : ''}</div></div>
    <div class="gdfil"><input type="search" placeholder="Filtrar archivos…" spellcheck="false"></div>
    <table class="gdtab"><thead><tr></tr></thead><tbody></tbody></table>`;
  const tog = D.querySelector('[data-tog]'), more = D.querySelector('.gdmore');
  const setOpen = open => {
    more.hidden = !open; tog.classList.toggle('on', open);
    tog.textContent = open ? '▾ Ocultar detalle' : `▸ Ver detalle${lineas ? ` · ${lineas} línea${lineas === 1 ? '' : 's'}` : ''}`;
    tog.title = open ? 'Plegar el mensaje completo, email, padres y ramas' : 'Mensaje completo, email, padres y ramas';
  };
  tog.onclick = () => { const open = more.hidden; LS('desklens.git.detalle', open ? '1' : '0'); setOpen(open); };
  setOpen(LS('desklens.git.detalle') === '1');
  D.querySelector('[data-copy]').onclick = () => copyText(info.hash, 'Hash copiado');
  D.querySelector('[data-pane]').replaceWith(gitfullMaxBtn('det'), iconBtn('x', 'Ocultar el detalle (vuelve al elegir un commit)', () => { gfL.sinDet = true; if (gfL.max === 'det') gfL.max = null; gitfullLayout(); }));
  gitfullLayout(false);
  D.querySelector('[data-more]').onclick = e => gitCommitMenu(e.currentTarget, c, info);
  D.querySelectorAll('[data-p]').forEach(a => a.onclick = e => { e.preventDefault(); gitSelectCommit(a.dataset.p); });
  const cols = [['', ''], ['estado', 'Estado'], ['rel', 'Archivo'], ['dir', 'Carpeta'], ['ext', 'Tipo'], ['mas', '+'], ['menos', '−'], ['tam', 'Tamaño']];
  const head = D.querySelector('thead tr'), body = D.querySelector('tbody'), q = D.querySelector('input');
  const draw = () => {
    head.innerHTML = cols.map(([k, t]) => `<th data-k="${k}" class="${k && gdSort.col === k ? 'on' : ''}${['mas', 'menos', 'tam'].includes(k) ? ' num' : ''}">${t}${k ? `<span>${gdSort.col === k ? (gdSort.dir > 0 ? ' ▲' : ' ▼') : ''}</span>` : ''}</th>`).join('');
    head.querySelectorAll('th[data-k]:not([data-k=""])').forEach(th => th.onclick = () => {
      gdSort = { col: th.dataset.k, dir: gdSort.col === th.dataset.k ? -gdSort.dir : 1 }; LS('desklens.git.orden', JSON.stringify(gdSort)); draw();
    });
    const w = q.value.trim().toLowerCase(), k = gdSort.col === 'rel' ? 'name' : gdSort.col;
    const list = files.filter(f => !w || f.rel.toLowerCase().includes(w)).sort((a, b) => {
      const x = a[k] ?? -1, y = b[k] ?? -1;
      return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'es', { numeric: true })) * gdSort.dir;
    });
    body.innerHTML = '';
    for (const f of list) {
      const tr = document.createElement('tr'); tr.title = f.ruta + (f.antes ? `\n(antes: ${f.antes})` : '');
      tr.innerHTML = `<td class="gact2"></td><td><span class="gst" data-s="${esc(f.estado)}">${esc(f.estado)}</span></td>`
        + `<td class="gn">${esc(f.name)}${f.antes ? ` <small>← ${esc(f.antes.split('/').pop())}</small>` : ''}</td><td class="gc">${esc(f.dir || '·')}</td><td class="gc">${esc(f.ext)}</td>`
        + (f.mas == null ? '<td class="num gc" colspan="2">binario</td>' : `<td class="num"><i>+${f.mas}</i></td><td class="num"><em>−${f.menos}</em></td>`)
        + `<td class="num gc">${f.tam == null ? '—' : fmtSize(f.tam)}</td>`;
      const img = IMG_EXT.has(f.ext), canSee = f.mas != null || img;
      // «Ver»: a la izquierda el archivo tal como está ahora en el disco, a la derecha este commit (pedido del usuario);
      // si son iguales, a la izquierda el padre (`antes`, ver compareDialog)
      const ver = button('Ver', () => img ? gitImageCompare(f, c) : compareDialog(f.ruta, { cols: 2, picks: [
        { id: 'disco', label: '💾 Disco (actual)', title: '' },
        { id: f.hash || c.hash, label: `${msgParts(c.mensaje)[0]} · ${fmtWhen(c.ts)}`, title: `${c.corto} · ${c.mensaje}` }], // f.hash: archivo nuevo de un guardado
        antes: c.padres[0] && f.estado !== 'A' ? { id: c.padres[0], label: `Antes de este commit · ${c.padres[0].slice(0, 7)}`, title: `Padre de ${c.corto}` } : null,
        antesRel: f.antes || f.rel }));
      ver.className = 'small'; ver.disabled = !canSee; ver.title = img ? 'Imagen antes y después, lado a lado' : canSee ? 'Disco (actual) ↔ este commit; si son iguales, antes ↔ después del commit' : 'Archivo binario: no se compara como texto';
      const abrir = button('Abrir', () => openTab(f.ruta, true)); // openTab sale de la pantalla completa y vuelve al cerrar
      abrir.className = 'small'; abrir.disabled = f.estado === 'D' || c.lado === 'entrante'; // entrante: aún no está en tu disco
      abrir.title = abrir.disabled ? 'No está en tu disco (borrado o aún sin traer)' : 'Abrir el archivo tal como está ahora';
      tr.firstChild.append(ver, abrir); body.append(tr);
    }
    if (!list.length) body.innerHTML = `<tr><td colspan="8" class="gc">${files.length ? 'Ningún archivo coincide.' : D.classList.contains('gdst') ? 'Este guardado no tiene archivos.' : 'Este commit no cambia archivos.'}</td></tr>`;
  };
  q.oninput = draw; draw();
}
// Lleva a un commit del grafo (p. ej. un padre): lo marca, lo enseña y muestra su detalle
// Panel «Dónde estoy»: la punta de otra rama o una versión marcada puede no estar en el historial de la rama actual;
// entonces se enciende «Todas las ramas» (y se recuerda) antes de marcarla.
async function gitShowCommit(hash) {
  if (!gfGraph?.commits.some(x => x.hash === hash) && $('#gfAll') && !$('#gfAll').checked) {
    $('#gfAll').checked = true; LS('desklens.git.todas', '1'); gfKey = ''; await gitFullDraw();
  }
  gitSelectCommit(hash);
}
function gitSelectCommit(hash) {
  if (!gfGraph?.commits.some(x => x.hash === hash)) return flash('Ese commit no está en el historial que se ve (prueba «Todas las ramas»)');
  const m = gfLine?.owner.get(hash); if (m && !gfOpen.has(m)) { gfOpen.add(m); gitGraphDraw(true); } // está dentro de un merge plegado
  const row = $('#gfGraph').querySelector(`.gfrow[data-hash="${hash}"]`); row?.click(); row?.scrollIntoView({ block: 'center' });
}
// ⋯ del commit: copiar hash, crear una rama aquí, revertir
function gitCommitMenu(anchor, c, info) {
  openMenu(anchor, [{ head: msgParts(c.mensaje)[0] },
    ['⧉  Copiar el hash', () => copyText(info.hash, 'Hash copiado')],
    ['⎇  Crear una rama aquí…', async () => {
      const rama = await ask('Crear una rama aquí', `Nueva rama que empieza en ${c.corto} («${c.mensaje}»). No se cambia a ella.`, ['Crear', 'Cancelar'], { input: '' });
      if (rama?.trim() && await gitDo('rama_desde', [], { rama: rama.trim(), mensaje: info.hash })) flash(`✓ Rama «${rama.trim()}» creada en ${c.corto}`);
    }],
    ['↶  Revertir este commit…', async () => {
      if (await ask('Revertir este commit', `Se crea un commit nuevo en «${gst.rama}» que deshace los cambios de ${c.corto} («${c.mensaje}»). El historial no se borra.`,
        ['Revertir', 'Cancelar'], { danger: true }) === 'Revertir' && await gitDo('revertir', [], { mensaje: info.hash })) flash('✓ Commit revertido');
    }]]);
}
// Imagen antes y después lado a lado (la del commit anterior y la de este); si una no existe, se dice
function gitImageCompare(f, c) {
  const src = (h, rel) => `/api/git/blob?ruta=${encodeURIComponent(gst.ruta)}&hash=${h}&rel=${encodeURIComponent(rel)}`;
  const before = c.padres[0] && f.estado !== 'A' ? src(c.padres[0], f.antes || f.rel) : null, after = f.estado !== 'D' ? src(c.hash, f.rel) : null;
  const d = $('#dlg'); d.className = 'imgcmp'; d.onclose = null;
  const fig = (url, t) => `<figure><figcaption>${t}</figcaption>${url ? `<img src="${url}" alt="">` : '<p class="gfmore">No existe en esta versión</p>'}</figure>`;
  d.innerHTML = `<header><b>${esc(f.rel)}</b><span class="ok">${esc(c.corto)} · ${esc(c.mensaje)}</span><button class="ic" data-x title="Cerrar (Esc)">✕</button></header>
    <div class="imgcmp-b">${fig(before, 'Antes')}${fig(after, 'Después')}</div>`;
  d.querySelector('[data-x]').onclick = () => d.close();
  d.querySelectorAll('img').forEach(i => i.onload = () => i.insertAdjacentHTML('afterend', `<small class="ok">${i.naturalWidth} × ${i.naturalHeight} px</small>`));
  d.showModal();
}
// Botones y avisos de la vista Git (se llama al arrancar, cuando ya existen button/iconBtn)
function gitInit() {
  $('#gRepo').onclick = e => { e.stopPropagation(); gitRepoMenu(e.currentTarget); };
  $('#gBranch').onclick = e => { e.stopPropagation(); gitBranchMenu(e.currentTarget); };
  $('#gSyncBtn').onclick = gitSync; $('#gMergeBtn').onclick = gitMergeBtn;
  $('#gCommit').onclick = gitCommit;
  $('#gMsg').onkeydown = e => { if (e.ctrlKey && e.key === 'Enter') { e.preventDefault(); gitCommit(); } };
  $('#gbtns').append(iconBtn('refresh', 'Actualizar', () => gitLoad()), iconBtn('max', 'Git a pantalla completa: historial, ramas y proyectos', gitFullOpen));
  addEventListener('keydown', e => { if (e.key === 'Escape' && gitFullOn() && !modalOpen() && !$('#menu')) { e.preventDefault(); if (gfL.max) { gfL.max = null; gitfullLayout(); } else gitFullClose(); } });
  // al volver a la ventana y cada 5 s con la vista visible (no durante una acción, un menú o una pregunta)
  addEventListener('focus', () => gitOn() && gitLoad());
  setInterval(() => { if (gitOn() && !document.hidden && !gbusy && !$('#menu') && !modalOpen()) gitLoad(); }, 5000);
}
addEventListener('keydown', e => { // Ctrl+Shift+F: vista Buscar · Ctrl+Shift+G: vista Git
  if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f') { // lleva lo que se buscaba con Ctrl+F o lo seleccionado
    e.preventDefault();
    // lo seleccionado en la pantalla manda; si no hay nada, lo escrito en Ctrl+F (antes, con Ctrl+F abierto, ganaba siempre este)
    const fq = $('#fq'), sel = e.target === fq ? '' : String(selectedText() || '').trim(), q = (sel || (!$('#find').hidden || e.target === fq ? fq.value : '')).trim();
    sideView('b', true);
    if (q && !q.includes('\n') && q !== $('#sideQ').value.trim()) { $('#sideQ').value = q; sideSearch(); }
  }
  if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'g') { e.preventDefault(); sideView('g', true); }
});
// Resultados: proyecto › archivo › fragmentos. Un archivo sale una vez aunque coincida por nombre y por contenido.
let sres = null, sfilt = '', sfold = new Set();
// proyectos quitados de los resultados con su clic derecho: siguen fuera en las búsquedas siguientes, hasta salir del
// buscador (sideView los vuelve a poner). No cambian «En:»: es solo para dejar de verlos mientras buscas.
const squitados = new Set();
let sBuscaN = 0; // número de la última búsqueda lanzada (el aviso «Buscando…» es solo de esa)
// Búsqueda en el índice (nombres y contenido) con las opciones del buscador; descarta la respuesta si ya se escribió otra cosa.
async function sideSearch() {
  const q = $('#sideQ').value.trim();
  const bb = $('#stog .sborrar'); if (bb) bb.hidden = !$('#sideQ').value;
  if (Array.isArray(scopeRoots()) && !scopeRoots().length) { sres = null; return drawResults('Ningún proyecto marcado en «En:».'); }
  if (!q) { sres = null; return drawResults(); }
  const roots = scopeRoots(), scope = JSON.stringify(roots);
  const qs = `q=${encodeURIComponent(q)}&nombre=${+sopt.nombre}&contenido=${+sopt.contenido}&exacto=${+sopt.exacto}`
    + (roots ? '&raices=' + encodeURIComponent(roots.join('|')) : '');
  // «Buscando…» si tarda más de 150 ms (con un puntito que gira); se quita al llegar la respuesta que vale
  const yo = ++sBuscaN, aviso = setTimeout(() => { if (yo === sBuscaN) { $('#sinfo').innerHTML = '<span class="sbusca"><i></i>Buscando…</span>'; $('#results').classList.add('sbuscando'); } }, 150);
  const r = await api('/api/buscar?' + qs).catch(e => ({ nombres: [], contenido: [], error: e.message }));
  clearTimeout(aviso);
  if (yo === sBuscaN) $('#results').classList.remove('sbuscando');
  if (q !== $('#sideQ').value.trim() || scope !== JSON.stringify(scopeRoots())) return; // ya se escribió o se eligió otra cosa
  const files = new Map(), get = x => files.get(x.ruta) || files.set(x.ruta, { ...x, hits: [], byName: false }).get(x.ruta);
  r.nombres.forEach(x => get(x).byName = true);
  r.contenido.forEach(x => get(x).hits.push(x));
  if (sres?.q !== q) sfold = new Set();
  sres = { q, scope, files: [...files.values()], error: r.error };
  if (!sres.files.some(f => kind(f.nombre).ext === sfilt)) sfilt = '';
  drawResults();
}
// Resultados del buscador lateral agrupados por proyecto, con chips por tipo de archivo para filtrar y el total de coincidencias.
function drawResults(aviso) {
  const R = $('#results'), C = $('#schips');
  R.innerHTML = C.innerHTML = $('#sinfo').textContent = '';
  if (!sres) return R.innerHTML = `<p class="sempty">${aviso ? esc(aviso) : 'Escribe para buscar en los nombres y dentro de los archivos de tus proyectos.<br>Lo escrito se busca como una frase seguida («bra de Dios» encuentra «palabra de Dios»).<br>Varias frases: cada una entre comillas; salen los archivos que tienen todas.'}</p>`;
  const all = sres.files.filter(f => !squitados.has(f.raiz)), n = all.reduce((a, f) => a + f.hits.length, 0);
  if (squitados.size) { // aviso de lo quitado, con «Mostrar» para devolverlo
    const q = document.createElement('p'); q.className = 'squit';
    q.innerHTML = `${squitados.size} proyecto${squitados.size === 1 ? '' : 's'} quitado${squitados.size === 1 ? '' : 's'} de los resultados · `;
    const b = button('Mostrar', () => { squitados.clear(); drawResults(); }); b.className = 'link'; b.title = [...squitados].map(projLabel).join('\n'); q.append(b); R.append(q);
  }
  if (!all.length) return R.insertAdjacentHTML('beforeend', `<p class="sempty">${esc(sres.error || (sres.files.length ? 'Todo lo encontrado está en proyectos quitados.' : 'Sin resultados.'))}${idxInfo?.fase === 'indexando' ? ' El índice aún se está creando.' : ''}</p>`);
  $('#sinfo').textContent = `${all.length} archivo${all.length === 1 ? '' : 's'}` + (n ? ` · ${n} fragmento${n === 1 ? '' : 's'}` : '');
  // chips por extensión (solo si hay más de un tipo)
  const exts = new Map(); all.forEach(f => { const e = kind(f.nombre).ext || '(sin)'; exts.set(e, (exts.get(e) || 0) + 1); });
  if (exts.size > 1) for (const [e, k] of [['', all.length], ...[...exts].sort((a, b) => b[1] - a[1])]) {
    const b = button('', () => { sfilt = sfilt === e ? '' : e; drawResults(); });
    b.innerHTML = `${esc(e || 'Todos')}<b>${k}</b>`; b.className = sfilt === e ? 'on' : '';
    b.title = e ? `Ver solo .${e}` : 'Ver todos los tipos';
    C.append(b);
  }
  const shown = sfilt ? all.filter(f => (kind(f.nombre).ext || '(sin)') === sfilt) : all;
  const projs = new Map(); shown.forEach(f => (projs.get(f.raiz) || projs.set(f.raiz, []).get(f.raiz)).push(f));
  for (const [raiz, list] of projs) {
    const P = document.createElement('div'); P.className = 'sproj' + (sfold.has(raiz) ? ' fold' : '');
    const h = rowEl(projLabel(raiz), list.length, raiz); // el nombre en DeskLens, no el de la carpeta
    h.onclick = () => { foldKey(raiz); P.classList.toggle('fold'); syncFold(); };
    h.oncontextmenu = e => { // aprobado 2026-11-30
      e.preventDefault(); e.stopPropagation();
      const enLista = scopeRoots(), todas = scopeAll().map(a => a[0]);
      openMenu({ x: e.clientX, y: e.clientY }, [{ head: projLabel(raiz) },
        ['✕  Quitar de resultados', () => { squitados.add(raiz); drawResults(); }, { title: 'Deja de verse mientras sigas en el buscador; vuelve al salir de él' }],
        ['◉  Buscar solo en este proyecto', () => setScope('lista', [raiz])],
        ['☐  No buscar más aquí', () => setScope('lista', (enLista || todas).filter(r => r !== raiz)), { title: 'Lo desmarca en «En:» (se recuerda)', disabled: !todas.includes(raiz) }]]);
    };
    const K = document.createElement('div'); K.className = 'spk';
    list.forEach(f => K.append(fileResult(f)));
    P.append(h, K); R.append(P);
  }
  markActive();
}
const foldKey = k => sfold.has(k) ? sfold.delete(k) : sfold.add(k);
function rowEl(name, count, title) { // fila plegable de proyecto
  const el = document.createElement('div'); el.className = 'node sr'; el.tabIndex = -1; el.title = title;
  el.innerHTML = `<span class="chev">›</span><span class="n"></span><span class="cnt">${count}</span>`;
  el.querySelector('.n').textContent = name;
  return el;
}
// Un archivo en los resultados: nombre, carpeta, número de coincidencias, «nombre» si coincide por el nombre y,
// desplegados, los fragmentos; clic en un fragmento: abre el archivo con esa palabra en el buscador (y en su página, si es PDF).
function fileResult(f) {
  const F = document.createElement('div'); F.className = 'sfile' + (sfold.has(f.ruta) ? ' fold' : '');
  const el = document.createElement('div'); el.className = 'node res sr'; el.tabIndex = -1; el.dataset.path = f.ruta; el.title = f.ruta;
  const rel = f.ruta.slice(f.raiz.length).replace(/^[\\/]/, ''), folder = rel.replace(/[\\/]?[^\\/]*$/, '');
  el.innerHTML = `<span class="chev">${f.hits.length ? '›' : ''}</span><div class="rb"><span class="n"></span></div>` +
    (f.hits.length > 1 ? `<span class="cnt">${f.hits.length}</span>` : '') + (f.byName ? '<span class="stag" title="Coincide en el nombre del archivo">nombre</span>' : '');
  setName(el.querySelector('.n'), f.nombre || rel); // la extensión siempre a la vista, como en el Explorador
  if (folder) el.querySelector('.rb').append(Object.assign(document.createElement('small'), { textContent: folder }));
  el.onclick = e => {
    if (e.target.classList.contains('chev') && f.hits.length) { foldKey(f.ruta); F.classList.toggle('fold'); return syncFold(); }
    openHit(f, f.hits[0]);
  };
  el.ondblclick = () => openTab(f.ruta, true);
  el.oncontextmenu = e => { e.preventDefault(); nodeMenu({ x: e.clientX, y: e.clientY }, f.ruta, false); };
  F.append(el);
  if (f.hits.length) {
    const H = document.createElement('div'); H.className = 'shits';
    for (const x of f.hits) {
      const r = document.createElement('div'); r.className = 'shit sr'; r.tabIndex = -1;
      r.innerHTML = (x.pagina ? `<span class="pg">pág. ${x.pagina}</span>` : '') +
        `<span class="sn">${esc(x.fragmento.replace(/\s+/g, ' ')).replace(/\[\[/g, '<mark>').replace(/\]\]/g, '</mark>')}</span>`;
      r.onclick = () => openHit(f, x);
      r.ondblclick = () => openTab(f.ruta, true);
      H.append(r);
    }
    F.append(H);
  }
  return F;
}
// Abre el archivo y deja el buscador de la pestaña en lo encontrado (en un PDF, desde esa página)
// Todas las palabras marcadas del fragmento («mujer», «divorciada»), cada una por su cuenta; ctx: el fragmento, para
// empezar en esa coincidencia y no en la primera del documento.
function openHit(f, x) {
  const words = [...new Set([...(x?.fragmento || '').matchAll(/\[\[(.+?)\]\]/g)].map(m => m[1].trim()).filter(Boolean))];
  if (x?.pagina) pdfPage.set(f.ruta, x.pagina);
  if (words.length) findSt.set(f.ruta, { r: '', ...findSt.get(f.ruta), q: words.join(' '), v: words.length > 1, ctx: x.fragmento,
    c: sopt.exacto, a: !sopt.exacto, w: false, x: false, open: true });
  openTab(f.ruta);
}
$('#results').onkeydown = e => { // ↑↓ recorrer · Enter abrir · ← → plegar
  const rows = [...$('#results').querySelectorAll('.sr')].filter(r => r.offsetParent), i = rows.indexOf(document.activeElement);
  if (i < 0) return;
  const row = rows[i], box = row.parentElement, foldable = box.classList.contains('sproj') || (box.classList.contains('sfile') && box.querySelector('.shits'));
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (rows[i + (e.key === 'ArrowDown' ? 1 : -1)] || (e.key === 'ArrowUp' ? $('#sideQ') : row)).focus(); }
  else if (e.key === 'Enter') { e.preventDefault(); row.click(); }
  else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && foldable && box.classList.contains('fold') === (e.key === 'ArrowRight')) {
    e.preventDefault(); foldKey(box.classList.contains('sproj') ? row.title : row.dataset.path); box.classList.toggle('fold'); syncFold();
  }
};

