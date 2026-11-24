// ---------- columnas redimensionables y pantalla completa ----------
const WIDTH = { min: 180, max: 600, doc: 300 }; // límites en px; el documento nunca baja de 300
function setWidth(v, px) {
  document.documentElement.style.setProperty(v, px + 'px');
  try { localStorage.setItem('desklens' + v, px); } catch {}
}
for (const h of document.querySelectorAll('.rs')) {
  const v = h.dataset.var, sign = v === '--iaW' ? -1 : 1; // la IA crece hacia la izquierda
  h.onmousedown = e => {
    e.preventDefault();
    const x0 = e.clientX, w0 = h.parentElement.offsetWidth;
    const other = (v === '--iaW' ? $('aside') : $('#ia')).offsetWidth; // 0 si está oculto
    const max = Math.min(WIDTH.max, innerWidth - 44 - other - WIDTH.doc);
    h.classList.add('drag'); document.body.classList.add('dragging');
    const mv = ev => setWidth(v, Math.max(WIDTH.min, Math.min(max, w0 + sign * (ev.clientX - x0))));
    addEventListener('mousemove', mv);
    addEventListener('mouseup', () => { removeEventListener('mousemove', mv); h.classList.remove('drag'); document.body.classList.remove('dragging'); editorCM?.refresh(); }, { once: true });
  };
  h.ondblclick = () => { setWidth(v, +h.dataset.def); editorCM?.refresh(); };
  try { const w = localStorage.getItem('desklens' + v); if (w) document.documentElement.style.setProperty(v, w + 'px'); } catch {}
}

// ⤢ amplía una zona (doc, ia, con) a toda la ventana; ⤡ o Esc vuelve a como estaba justo antes
let maxZone = null;
const ZONE_NAME = { doc: 'el documento', ia: 'el panel de IA', con: 'la consola' };
function maxBtn(zone) {
  const b = iconBtn('max', '', () => setMax(maxZone === zone ? null : zone));
  b.dataset.zone = zone; paintMax(b);
  return b;
}
function paintMax(b) {
  const on = maxZone === b.dataset.zone;
  b.innerHTML = svg(on ? 'min' : 'max');
  b.title = on ? 'Volver a como estaba (Esc)' : `Ampliar ${ZONE_NAME[b.dataset.zone]} a toda la ventana`;
}
// ⤢ Pantalla completa de una zona (documento, IA o consola); Esc vuelve. CodeMirror necesita refresh al cambiar de tamaño.
function setMax(zone) {
  maxZone = zone;
  LS('desklens.max', zone === 'con' ? '' : zone); // la consola no: al abrir DeskLens no hay nada ejecutándose
  document.body.classList.remove('max-doc', 'max-ia', 'max-con');
  if (zone) document.body.classList.add('max-' + zone);
  document.querySelectorAll('button[data-zone]').forEach(paintMax);
  editorCM?.refresh(); // CodeMirror no se entera solo de que cambió el tamaño de su caja
}
addEventListener('keydown', e => {
  if (e.key === 'Escape' && maxZone && !modalOpen() && $('#exp').hidden && !$('#menu')) setMax(null);
});

// ---------- arrastrar archivos ----------
// Desde fuera (Explorador de Windows, Finder): se abren en pestañas. El navegador no da su ruta real; el servidor
// la busca por nombre, tamaño y fecha. Excepciones: sobre el panel de IA se adjuntan y sobre un Word en edición se insertan.
// Del Explorador solo llega 'Files'; una imagen arrastrada desde el visor de DeskLens trae también uri-list/html
const fromOutside = e => { const t = e.dataTransfer.types; return t.includes('Files') && !['text/desklens-path', 'text/uri-list', 'text/html'].some(x => t.includes(x)); };
document.ondragover = e => e.preventDefault();
document.ondrop = e => {
  e.preventDefault();
  if (dragTab) return; // una pestaña soltada fuera de la barra: no pasa nada
  if (fromOutside(e)) return openDropped(e.dataTransfer);
  ask('Soltar aquí no hace nada', 'Para meter una imagen en un Word, ponlo en edición y suéltala sobre un párrafo. Para adjuntar algo a la IA, suéltalo sobre el panel de IA.', ['Entendido']);
};
async function openDropped(dt) {
  const files = [...dt.files].filter((f, i) => !dt.items[i]?.webkitGetAsEntry?.()?.isDirectory); // las carpetas no se abren
  if (!files.length) return ask('Abrir', 'Suelta archivos, no carpetas: para añadir una carpeta usa + «Añadir proyecto».', ['Entendido']);
  let r;
  try { r = await api('/api/soltados', { archivos: files.map(f => ({ nombre: f.name, tam: f.size, fecha: f.lastModified })) }); }
  catch (e) { return ask('No se pudieron abrir', e.message, ['Entendido']); }
  const ok = r.filter(x => x.ruta), miss = r.filter(x => !x.ruta);
  if (ok.length) { await loadSide(); ok.forEach(x => openTab(x.ruta, true)); }
  if (miss.length) ask('No encontré dónde está', `No pude saber la ruta de ${miss.map(x => `«${x.nombre}»`).join(', ')}. ` +
    'Ábrelo con + de «Sueltos» o arrástralo desde una ventana del Explorador.', ['Entendido']);
}

