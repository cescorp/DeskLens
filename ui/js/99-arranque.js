// ---------- arranque ----------
// cinta de iconos y herramientas de la barra lateral
// ▯ de las pestañas y Ctrl+B: dentro de un proyecto (Contenedor), su árbol; si no, la barra lateral. toggleSide sigue siendo
// solo la barra lateral (la usan 📁 Explorador, 🔍 y ⎇ Git)
const togglePanelDer = () => { // ▯ derecho y Ctrl+J: en un proyecto, ⓘ Información; si no, el panel de IA
  if (!window.orgPanelDer?.activo()) return setIA(!document.body.classList.contains('ia'));
  window.orgPanelDer.alternar(); renderTabs(); editorCM?.refresh();
};
const togglePanelIzq = () => {
  if (!window.orgPanelIzq?.activo()) return toggleSide();
  window.orgPanelIzq.alternar(); renderTabs(); editorCM?.refresh();
};
const toggleSide = () => {
  document.body.classList.toggle('noside');
  try { localStorage.setItem('desklens.noside', document.body.classList.contains('noside') ? '1' : ''); } catch {}
  renderTabs(); editorCM?.refresh();
};
addEventListener('keydown', e => { // Ctrl+B: barra lateral · Ctrl+Alt+B: panel de IA
  if (!e.ctrlKey || e.key.toLowerCase() !== 'b' || maxZone) return;
  e.preventDefault();
  e.altKey ? setIA(!document.body.classList.contains('ia')) : togglePanelIzq();
});
// Ctrl+J: panel de IA (como el panel inferior de VS Code). Ctrl+G: ir a la línea. En captura: antes que el editor,
// que las descargas del navegador (Ctrl+J) y que su «buscar siguiente» (Ctrl+G).
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (!e.ctrlKey || e.altKey || e.shiftKey || (k !== 'j' && k !== 'g') || modalOpen()) return;
  e.preventDefault(); e.stopPropagation();
  if (k === 'g') return goToLine();
  if (!maxZone) togglePanelDer();
}, true);
// Ir a la línea N: en el editor, con el cuadro de CodeMirror («línea» o «línea:columna»); en la vista de código
// numerada, se pide el número y se desplaza hasta ella marcándola un momento. En otras vistas avisa.
async function goToLine() {
  if (editorCM) return editorCM.execCommand('jumpToLine');
  const code = $('#view .code'), nums = code?.querySelector('.nums');
  if (!nums) return flash('Ir a la línea: solo en archivos de texto con líneas numeradas');
  const total = code.querySelectorAll('.cl').length;
  const v = await ask('Ir a la línea', `Número de línea (1–${total}):`, ['Ir', 'Cancelar'], { input: '', numeric: true });
  const n = Math.min(total, Math.max(1, parseInt(v, 10) || 0));
  if (!v || !n) return;
  code.unfoldTo?.(n - 1);
  const row = code.querySelector(`.cl[data-i="${n - 1}"]`), y = row.offsetTop, lh = row.offsetHeight;
  const V = $('#view'), mark = document.createElement('div');
  V.scrollTop = code.offsetTop + y - V.clientHeight / 3;
  mark.className = 'linemark'; mark.style.top = y + 'px'; mark.style.height = lh + 'px';
  code.append(mark); setTimeout(() => mark.remove(), 1500);
}
try { if (localStorage.getItem('desklens.noside')) document.body.classList.add('noside'); } catch {}
if (LS('desklens.bak')) document.body.classList.add('showbak');
$('#ribbon').append(
  iconBtn('info', 'Novedades y versión de DeskLens', newsDialog),
  Object.assign(document.createElement('small'), { className: 'rver' }),
  ...[['e', 'folder', 'Explorador (otro clic: ocultar la barra)'], ['b', 'search', 'Buscar en nombres y contenido · Ctrl+Shift+F (otro clic: ocultar la barra)'],
    ['g', 'git', 'Git: cambios, commit, ramas, pull y push · Ctrl+Shift+G (otro clic: ocultar la barra)']]
    .map(([v, ic, t]) => { const b = iconBtn(ic, t, () => sideView(v)); b.dataset.v = v; return b; }),
  iconBtn('terminal', 'Mostrar u ocultar consola', () => showPanel($('#panel').hidden)),
  (b => { b.dataset.st = 'off'; return b; })(iconBtn('sparkles', 'Panel de IA', () => setIA(!document.body.classList.contains('ia')))),
  Object.assign(document.createElement('div'), { className: 'sp' }),
  iconBtn('settings', 'Ajustes', settingsDialog));
loadNews().then(([n]) => { // número de versión bajo ⓘ; sin novedades.md, solo el icono
  if (!n) return;
  $('#ribbon .rver').textContent = n.v;
  $('#ribbon .rver').previousElementSibling.title = `DeskLens ${n.v} · ${newsDay(n.fecha)} · Novedades`;
}).catch(() => {});
$('#phTools').append(maxBtn('con'), iconBtn('down', 'Ocultar consola', () => showPanel(false)));
$('#ia > header').append(maxBtn('ia'), iconBtn('panelRight', 'Ocultar panel de IA (✦ en la cinta lo vuelve a mostrar)', () => { setMax(null); setIA(false); }));
drawSearchToggles();
gitInit();
$('#sbtns').append(
  Object.assign(iconBtn('collapse', 'Plegar todo', () => {
    const fs = searchFolds(), fold = searchOpen();
    fs.forEach(f => { f.classList.toggle('fold', fold); const p = f.firstChild.dataset.path; fold ? sfold.add(p) : sfold.delete(p); });
    syncFold();
  }), { id: 'searchFold' }),
  iconBtn('refresh', 'Repetir la búsqueda', sideSearch),
  iconBtn('x', 'Limpiar la búsqueda', () => { $('#sideQ').value = ''; sideSearch(); $('#sideQ').focus(); }));
if (LS('desklens.vista') === 'b') document.body.classList.add('vsearch');
if (LS('desklens.vista') === 'g') { // tras cargar el árbol (side); a pantalla completa si así se dejó
  document.body.classList.add('vgit');
  if (LS('desklens.git.full') === '1') { $('#gitfull').innerHTML = '<p class="gc" style="padding:24px">Cargando Git…</p>'; document.body.classList.add('gitfull'); }
  setTimeout(gitEnter, 600); // tras cargar el árbol (side): gitRepoPath lo necesita
}
drawResults();
$('#sidetools').append(
  iconBtn('filePlus', 'Nuevo archivo (en la carpeta elegida) · Ctrl+N: "nuevo 1" sin guardar', () => newInline('archivo')),
  iconBtn('folderPlus', 'Nueva carpeta (en la carpeta elegida)', () => newInline('carpeta')),
  iconBtn('plus', 'Añadir proyecto o archivos sueltos', openExplorer),
  iconBtn('search', 'Filtrar el árbol por nombre (también dentro de carpetas cerradas) · Ctrl+F con el árbol enfocado',
    () => $('#tfbox').hidden ? treeFilterOpen() : treeFilterClose()),
  Object.assign(iconBtn('collapse', 'Plegar todo', () => treeOpen() ? (tree.clear(), loadSide()) : treeExpandAll()), { id: 'treeFold' }),
  (b => { b.className = 'ic bakbtn'; b.textContent = '.bak'; return b; })(iconBtn('', 'Mostrar u ocultar las copias de seguridad (.bak)', () => {
    LS('desklens.bak', document.body.classList.toggle('showbak') ? '1' : '');
  })));
// «▾ PROYECTOS» y «▾ SUELTOS»: clic en la barra (no en sus botones) pliega o despliega la sección; se recuerda
for (const k of (LS('desklens.secciones') || '').split('')) document.body.classList.add('fold' + k);
document.querySelectorAll('aside h2.tsec').forEach(h => h.onclick = e => {
  if (e.target.closest('button')) return;
  document.body.classList.toggle('fold' + h.dataset.fold);
  LS('desklens.secciones', ['P', 'L'].filter(k => document.body.classList.contains('fold' + k)).join(''));
});
addEventListener('keydown', e => {
  if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); nav(-1); }
  if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); nav(1); }
});

const abrir = new URLSearchParams(location.search).get('abrir');
if (abrir) { abrir.split('|').forEach(p => tabs.includes(p) || tabs.push(p)); cur = abrir.split('|')[0]; persist(); history.replaceState(null, '', '/'); }
else if (NEW_WIN) { persist(); history.replaceState(null, '', '/'); } // ventana nueva vacía: sus pestañas (ninguna) quedan en ella
if (cur) { hist.push(cur); hi = 0; }
try { if (localStorage.getItem('desklens.ia')) document.body.classList.add('ia'); } catch {}
// render después: las migas necesitan los proyectos; antes, ajustes y lo que haya que recuperar
loadSide().finally(async () => {
  await loadSettings(); await recoverAll(); await render();
  const mz = LS('desklens.max'); if (mz === 'doc' || (mz === 'ia' && document.body.classList.contains('ia'))) setMax(mz); // zona ampliada de la última vez
  const sp = savedSplit; // vista dividida de la última vez
  if (sp?.tabs) {
    const grip = Object.assign(document.createElement('div'), { id: 'splitGrip', title: 'Arrastra para cambiar el tamaño · doble clic: mitad y mitad' });
    const el = newPaneEl();
    $('#panes').append(grip, el); gripWire(grip);
    document.body.classList.add('split');
    panes.push({ el, tabs: sp.tabs, cur: sp.cur, previewTab: sp.previewTab || null, grp: sp.grp || {}, tg: sp.tg || {} });
    activatePane(1); await render();
    renderTabsOf(0); // con dos lados, el botón de dividir pasa al segundo
    activatePane(sp.active === 1 ? 1 : 0);
  }
});
if (!linked && !$('#convQ').value) $('#convQ').value = LS('desklens.borrador') || ''; // lo que se escribía en el chat
$('#convQ').addEventListener('input', () => LS(draftKey(), $('#convQ').value));
$('#convLink').insertAdjacentHTML('afterbegin', svg('link'));
$('#convDel').innerHTML = svg('trash');
idxPoll(); pdfWorker();
loadIA().catch(() => {}).finally(() => linked ? syncConvToTab(true) : loadConvList(LS('desklens.conv')));
const ping = () => fetch('/api/ping', { method: 'POST' }).catch(() => {});
setInterval(ping, 20000); ping();
addEventListener('focus', ping); document.addEventListener('visibilitychange', ping); // al volver a la ventana, ya
setInterval(async () => { // ponytail: sondeo cada 1,5 s (una petición local vacía); un canal de eventos si algún día pesa
  if (document.hidden && !document.hasFocus()) return; // ventana minimizada: se recoge al volver
  let r; try { r = await api('/api/pendientes'); } catch { return; }
  for (const p of r.ia || []) iaPedido(p);
  if (!r.rutas.length) return;
  await loadSide(); r.rutas.forEach((p, i) => openTab(p, i === r.rutas.length - 1));
  flash(r.rutas.length === 1 ? `Abierto desde Windows: ${r.rutas[0].split(/[\\/]/).pop()}` : `${r.rutas.length} archivos abiertos desde Windows`);
}, 1500);
// 🤖 pedido de desklens_ia.py (una IA de fuera): copiar, mover, crear o agregar carpeta se confirma aquí con un clic
// (⚙ Ajustes › IA puede quitar cada confirmación: entonces llega ya hecho, «auto»); abrir, sin preguntar.
// Hecho: el archivo se abre en una pestaña si DeskLens lo ve; una carpeta agregada recarga 🗂 Proyectos.
let iaCola = Promise.resolve();
const iaPedido = p => { iaCola = iaCola.then(async () => {
  const corta = r => { const s = String(r || '').split(/[\\/]/).filter(Boolean); return s.length > 3 ? s[0] + '\\…\\' + s.slice(-2).join('\\') : r; };
  p = { ...p, carpeta: corta(p.carpeta), origen: corta(p.origen), ruta: corta(p.ruta) }; // rutas largas: unidad…\padre\carpeta (caben en el aviso)
  const nom = p.destino.split(/[\\/]/).pop(), verbo = { copiar: 'Copiar', mover: 'Mover', crear: 'Crear', abrir: 'Abrir', carpeta: 'Agregar' }[p.accion];
  const hecho = { Abrir: 'Abierto', Crear: 'Creado', Mover: 'Movido', Copiar: 'Copiado', Agregar: 'Carpeta agregada' }[verbo];
  let s;
  if (p.auto) s = { estado: 'hecho', destino: p.destino, abre: p.abre };
  else {
    if (p.accion !== 'abrir') {
      const txt = p.accion === 'carpeta' ? `Agregar la carpeta ${p.ruta} a «${p.carpeta}», con su ancla (no se mueve nada).`
        : p.accion === 'crear' ? `Crear «${nom}» en ${p.carpeta}` : `${verbo} «${nom}» desde ${p.origen} a ${p.carpeta}${p.conflicto === 'reemplazar' ? ' (reemplaza el que ya hay)' : ''}.`;
      const b = await ask(`🤖 La IA pide: ${verbo.toLowerCase()} en «${p.proyecto}»`, txt, [verbo, 'Cancelar'], { danger: p.accion === 'mover' || p.conflicto === 'reemplazar' });
      if (b !== verbo) { api('/api/ia/responder', { id: p.id, si: false }).catch(() => {}); return flash('🤖 Pedido de la IA cancelado'); }
    }
    try { s = await api('/api/ia/responder', { id: p.id, si: true }); } catch (e) { return flash('🤖 ' + (e.message || 'No se pudo')); }
    if (s.estado !== 'hecho') return ask('🤖 No se pudo', s.error || 'Algo falló.', ['Entendido']);
  }
  if (p.accion === 'carpeta') { window.orgRecargar?.(); return flash(`🤖 ${hecho} a «${p.proyecto}» › ${p.carpeta}: ${nom}`); }
  if (s.abre) { await loadSide(); openTab(s.destino, true); }
  flash(`🤖 ${hecho}: ${nom}${s.abre ? '' : ' (DeskLens no abre este tipo: ábrelo con su programa)'}`);
}).catch(() => {}); };
addEventListener('pagehide', () => navigator.sendBeacon('/api/adios'));
// Copia en el disco de lo que la ventana guarda (desklens.*): con ella DeskLens estrena su perfil propio del navegador
// sin perder pestañas ni preferencias, y sobrevive a que se borre el perfil. Al abrir, cada 2 min y al cerrar.
const lsBackup = keepalive => {
  if (!lsOk) return;
  const d = {}; try { for (const k of Object.keys(localStorage)) if (k.startsWith('desklens.')) d[k] = localStorage.getItem(k); } catch { return; }
  fetch('/api/ventana/datos', { method: 'POST', keepalive, headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(d) }).catch(() => {});
};
setTimeout(() => lsBackup(false), 3000); setInterval(() => lsBackup(false), 120000);
addEventListener('pagehide', () => lsBackup(true));
// Gestos del navegador que en DeskLens no pintan nada o sacan de él: F5 recargar, F3/Ctrl+G buscar del navegador, F7
// cursor de navegación, Ctrl+D/H/J/U/O/T, Ctrl+Mayús+N/T/B/O/Supr, Alt+Inicio, Alt+←/→ (volver atrás en el navegador) y el
// zoom de Edge (Ctrl+rueda, Ctrl + / − / 0). Va al final y en burbuja: lo que DeskLens ya usa (F5 al depurar, Ctrl+N,
// el zoom del PDF y de la imagen…) llega antes y lo marca con preventDefault. Ctrl+R se deja: recarga DeskLens a propósito.
const BROWSER_KEYS = new Set(['F3', 'F5', 'F7', 'c:d', 'c:h', 'c:j', 'c:u', 'c:o', 'c:t', 'c:g', 'c:n', 'c:=', 'c:+', 'c:-', 'c:0',
  'cs:n', 'cs:t', 'cs:b', 'cs:o', 'cs:delete', 'cs:g', 'cs:+', 'cs:=', 'a:home', 'a:arrowleft', 'a:arrowright']);
addEventListener('keydown', e => {
  if (e.defaultPrevented) return;
  const k = e.key.toLowerCase(), id = (e.ctrlKey || e.metaKey) ? (e.shiftKey ? 'cs:' : 'c:') + k : e.altKey ? 'a:' + k : e.key;
  if (BROWSER_KEYS.has(id)) e.preventDefault();
});
addEventListener('wheel', e => { if (e.ctrlKey && !e.defaultPrevented) e.preventDefault(); }, { passive: false }); // ponytail: oyente no pasivo; si el scroll se resiente, limitarlo a #view

// Posición y tamaño de la ventana: se guardan al cambiar (el navegador no avisa al mover, así que se comprueba cada 2 s)
// y DeskLens abre la siguiente vez con ellos (--window-position / --window-size).
const bounds = () => ({ x: screenX, y: screenY, w: outerWidth, h: outerHeight });
let lastBounds = JSON.stringify(bounds());
setInterval(() => {
  if (window.pywebview) return; // ventana nativa: la guarda Python al cerrar (aquí outerWidth no cuenta el marco)
  const b = bounds(), s = JSON.stringify(b);
  if (s === lastBounds || b.w < 400 || b.h < 300) return; // minimizada u oculta: no se guarda
  lastBounds = s; LS('desklens.ventana', s);
  api('/api/ventana', b).catch(() => {});
}, 2000);
try { // por si Edge ignoró las opciones al abrir (pasa si ya había otra ventana de Edge)
  const saved = JSON.parse(LS('desklens.ventana') || 'null'), b = bounds();
  if (saved && (Math.abs(saved.w - b.w) > 30 || Math.abs(saved.h - b.h) > 30)) resizeTo(saved.w, saved.h);
  if (saved && (Math.abs(saved.x - b.x) > 30 || Math.abs(saved.y - b.y) > 30)) moveTo(saved.x, saved.y);
} catch {}
