// Vista dividida: los dos lados repiten ids (#tabs, #bar, #view, #rpg…); $() busca primero en el lado activo.
let paneEl = document.querySelector('.pane');
const $ = s => paneEl.querySelector(s) || document.querySelector(s);
const H = { 'X-DeskLens': '1' };
const api = (url, body) => fetch(url, body === undefined ? { headers: H } :
  { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(async r => {
    const d = await r.json();
    // ruta que el servidor no conoce: la ventana es más nueva que el servidor que sigue en marcha
    if (r.status === 404 && d.error === 'no existe' && url.startsWith('/api/')) throw new Error(RESTART);
    if (!r.ok) throw Object.assign(new Error(d.error), { data: d }); return d; // data: código y detalles del servidor
  });
const RESTART = 'DeskLens se actualizó y el servidor que sigue en marcha es el anterior. Cierra todas las ventanas de DeskLens, espera unos segundos y vuelve a abrirlo.';
// «Reiniciar ahora»: el servidor viejo se cierra y lanza el nuevo (/api/reiniciar); la ventana espera a que responda
// el nuevo (sin el aviso de reinicio) y se recarga. Un servidor anterior a esta función responde 404: queda el texto.
async function restartServer() {
  const corriendo = runsUI.some(r => !r.fin);
  if (await ask('Hay que reiniciar DeskLens', 'DeskLens se actualizó y el servidor que sigue en marcha es el anterior. ' +
    '«Reiniciar ahora» lo cambia por el nuevo y recarga esta ventana (unos segundos).' + (corriendo ? ' Se detendrán los programas que se están ejecutando en la consola.' : ''),
    ['Reiniciar ahora', 'Más tarde']) !== 'Reiniciar ahora') return;
  try { await api('/api/reiniciar', {}); } catch (e) { return ask('Hay que reiniciar DeskLens', e.message, ['Entendido']); }
  flash('Reiniciando DeskLens…');
  for (let i = 0; i < 40; i++) { // hasta ~20 s
    await new Promise(r => setTimeout(r, 500));
    try { const st = await (await fetch('/api/estado', { headers: H })).json(); if (!st.reiniciar) return location.reload(); } catch {}
  }
  ask('Hay que reiniciar DeskLens', 'El servidor nuevo no respondió. Cierra todas las ventanas de DeskLens y vuelve a abrirlo.', ['Entendido']);
}
const sepOf = p => /^[A-Za-z]:|^\\\\/.test(p) ? '\\' : '/'; // C:\… o \\servidor → \ ; /home/… → /
const pjoin = (dir, name) => dir.replace(/[\\/]+$/, '') + sepOf(dir) + name;
const under = (path, dir) => { // ¿path está dentro de dir (o es dir)? sin distinguir mayúsculas ni separador
  const a = path.toLowerCase(), d = dir.toLowerCase().replace(/[\\/]+$/, '');
  return a === d || a.startsWith(d + '\\') || a.startsWith(d + '/');
};
const rawPath = u => { const r = u.split('/').map(decodeURIComponent); return r.join(sepOf(r[0]) === '\\' ? '\\' : '/'); }; // /raw/… → ruta
const raw = p => '/raw/' + p.split(/[\\/]/).map(encodeURIComponent).join('/');
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const set = s => new Set(s.split(' '));

// ---------- iconos (trazos simples, 24×24) ----------
const I = {
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  foldAll: '<path d="m7 20 5-5 5 5M7 4l5 5 5-5"/>', unfoldAll: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  terminal: '<path d="m5 7 5 5-5 5"/><path d="M12 19h7"/>',
  git: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="7" r="2"/><path d="M6 7v10M18 9c0 5-6 4-11 8"/>',
  sparkles: '<path d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8z"/><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  folderPlus: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M12 10v6M9 13h6"/>',
  filePlus: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M12 11v6M9 14h6"/>',
  collapse: '<path d="m7 20 5-5 5 5M7 4l5 5 5-5"/>',
  expand: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
  split: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
  unsplit: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16" stroke-dasharray="2 3"/>',
  left: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  right: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  book: '<path d="M2 5h6a4 4 0 0 1 4 4v11a3 3 0 0 0-3-3H2zM22 5h-6a4 4 0 0 0-4 4v11a3 3 0 0 1 3-3h7z"/>',
  pencil: '<path d="M17 3l4 4L8 20H4v-4z"/>',
  more: '<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M7 4v16l13-8z"/>',
  bug: '<rect x="8" y="6" width="8" height="14" rx="4"/><path d="M12 10v10M4 13h4M16 13h4M5 7l3 2M19 7l-3 2M5 19l3-2M19 19l-3-2M10 6l-1-2M14 6l1-2"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  panelLeft: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  panelRight: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  panelBottom: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>',
  max: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  min: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
  lines: '<path d="M4 6h16M4 10h16M4 14h12M4 18h9"/>',
  file: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/>',
  link: '<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const svg = name => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[name]}</svg>`;
// Botón de icono (SVG de I) con su texto de ayuda también como aria-label, para lectores de pantalla.
function iconBtn(name, title, fn, disabled = false) {
  const b = button('', fn);
  b.className = 'ic'; b.title = title; b.disabled = disabled; b.setAttribute('aria-label', title);
  b.innerHTML = svg(name);
  return b;
}

// ---------- tipos (ver formatos_desklens.md) ----------
const IMG = set('jpg jpeg jpe png gif bmp dib webp avif ico svg'), AUD = set('mp3 wav flac aac m4a ogg oga opus'),
  VID = set('mp4 m4v webm ogv mov'), FONT = set('ttf otf woff woff2'), MD = set('md markdown mdx rmd'),
  HTML = set('html htm xhtml'), TABLE = { csv: ',', tsv: '\t', psv: '|' },
  LOCK = set('env pem key asc crt cer csr p12 pfx gpg pgp der p7b p7c ppk jks keystore kdbx ovpn'),
  LOCK_NAMES = set('.npmrc .pypirc .netrc .htpasswd .git-credentials id_rsa id_dsa id_ecdsa id_ed25519 credentials credentials.json secrets.json secrets.yml secrets.yaml wp-config.php auth.json service-account.json .dockercfg');
const LANG = { phtml: 'php', php3: 'php', php4: 'php', php5: 'php', pyw: 'python', pyx: 'python', ps1: 'powershell',
  psm1: 'powershell', psd1: 'powershell', bat: 'dos', cmd: 'dos', sh: 'bash', zsh: 'bash', fish: 'bash', mjs: 'javascript',
  cjs: 'javascript', jsx: 'javascript', tsx: 'typescript', vue: 'xml', svelte: 'xml', astro: 'xml', xhtml: 'xml',
  xsd: 'xml', xsl: 'xml', xslt: 'xml', svg: 'xml', kml: 'xml', gpx: 'xml', ovf: 'xml', yml: 'yaml', jsonc: 'json',
  json5: 'json', ipynb: 'json', geojson: 'json', cfg: 'ini', conf: 'ini', properties: 'ini', env: 'ini', toml: 'ini',
  editorconfig: 'ini', gitattributes: 'ini', gitignore: 'bash', md: 'markdown', markdown: 'markdown', mdx: 'markdown',
  rmd: 'markdown', csx: 'csharp', cs: 'csharp', vb: 'vbnet', vbs: 'vbscript', bas: 'vbscript', cls: 'vbscript',
  frm: 'vbscript', vba: 'vbscript', rs: 'rust', rb: 'ruby', rake: 'ruby', pl: 'perl', pm: 'perl', kt: 'kotlin',
  kts: 'kotlin', h: 'cpp', hh: 'cpp', hpp: 'cpp', cc: 'cpp', cxx: 'cpp', fs: 'fsharp', fsx: 'fsharp', fsi: 'fsharp',
  hs: 'haskell', lhs: 'haskell', ex: 'elixir', exs: 'elixir', erl: 'erlang', hrl: 'erlang', clj: 'clojure',
  cljs: 'clojure', m: 'matlab', mm: 'objectivec', jl: 'julia', sc: 'scala', gradle: 'groovy', tex: 'latex', bib: 'latex',
  proto: 'protobuf', asm: 'x86asm', s: 'x86asm', ino: 'arduino', psql: 'sql', pgsql: 'sql', mk: 'makefile',
  cmake: 'cmake', gql: 'graphql', tf: 'hcl', tfvars: 'hcl', hcl: 'hcl', patch: 'diff', log: 'plaintext', txt: 'plaintext', text: 'plaintext' };

// Tipo de un archivo por su nombre: extensión, lenguaje para colorear el código y si es sensible (🔒).
function kind(name) {
  const lower = name.toLowerCase(), ext = lower.includes('.') ? lower.split('.').pop() : '';
  const lang = lower.endsWith('.blade.php') ? 'xml' : lower === 'makefile' ? 'makefile' : lower === 'dockerfile' ? 'dockerfile'
    : LANG[ext] || ext;
  return { ext, lang, lock: LOCK.has(ext) || LOCK_NAMES.has(lower) || lower.startsWith('.env') };
}

