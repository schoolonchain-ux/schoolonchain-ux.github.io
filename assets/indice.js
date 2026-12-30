/* Índice de funciones (indice.html): pinta las tarjetas de data/indice.json, con buscador y filtros.
   El índice va por TEMAS (de qué trata cada cosa), no por la página donde vive. El orden, los títulos, las frases, la red de cada función
   y lo que trae están escritos a mano en tools/equipoia/indice-temas.json; data/indice.json sale de ahí con tools/equipoia/indice-construir.cjs.
   · Buscar: sin tildes ni mayúsculas; todas las palabras a la vez.
   · «Red»: TRON, Ethereum, Otras redes o Mercado en general (una a la vez; una función puede ser de varias).
   · «Qué trae»: gráfico, tabla, metes datos, informe (si marcas varios, salen las que lo traen todo a la vez).
   Cada botón dice cuántas funciones quedarían si lo pulsas y se apaga si no quedaría ninguna; cada tema dice «N de M».
   Sin filtros, la página es la de siempre (por temas). Lo elegido queda en la dirección (?q=…&red=…&trae=…) para compartirlo.
   Cada tarjeta dice de qué red es y qué trae; la que entró hace menos de 30 días (campo «alta») dice «Nueva».
   Una tarjeta lleva imagen solo si el propietario le ha puesto una (campo «imagen»); si no, es de texto. Las investigaciones llevan su portada. */
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a || {})) { if (x === 'class') e.className = v; else if (x.startsWith('on')) e.addEventListener(x.slice(2), v); else e.setAttribute(x, v); } e.append(...k.filter((c) => c !== null && c !== undefined && c !== '' && c !== false)); return e; };
  const ICONO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7"/><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/></svg>';
  const LUPA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>';
  const REDES = [['tron', 'TRON'], ['eth', 'Ethereum'], ['otras', 'Otras redes'], ['mercado', 'Mercado en general']];
  const TRAE = [['grafico', 'Gráfico'], ['tabla', 'Tabla'], ['datos', 'Metes datos'], ['informe', 'Informe']];
  const NOMBRE_TRAE = Object.fromEntries(TRAE);
  // «Nueva»: la función entró en el Índice hace menos de 30 días (así la marca no se queda puesta para siempre)
  const nueva = (c) => { const d = c.alta ? Date.parse(c.alta + 'T00:00:00Z') : NaN; return Number.isFinite(d) && Date.now() - d < 30 * 864e5; };
  const norm = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  function tostada(titulo, enlace) {
    let o = $('.ix-tostada'); if (!o) { o = el('div', { class: 'ix-tostada', role: 'status' }); document.body.append(o); }
    o.textContent = ''; o.append(el('b', {}, titulo), el('span', {}, enlace)); o.classList.add('on'); clearTimeout(tostada.t); tostada.t = setTimeout(() => o.classList.remove('on'), 3200);
  }
  function compartir(u, titulo) {
    const b = el('button', { class: 'ix-comp', type: 'button', title: 'Copiar el enlace directo', 'aria-label': 'Copiar el enlace directo a: ' + titulo, onclick: async (ev) => {
      ev.preventDefault(); ev.stopPropagation(); const abs = new URL(u, location.href).href;
      try { await navigator.clipboard.writeText(abs); b.classList.add('ok'); setTimeout(() => b.classList.remove('ok'), 1500); tostada('Enlace copiado · ' + titulo, abs); } catch (x) { tostada('No se pudo copiar solo; este es el enlace:', abs); }
    } });
    b.innerHTML = ICONO + '<span>Compartir</span>'; return b;
  }
  // la línea de arriba de cada tarjeta: de qué red es y qué trae
  const etiquetas = (c) => el('div', { class: 'ix-et' }, c.red ? el('span', { class: 'ix-red' }, c.red) : null,
    ...(c.trae || []).filter((x) => x !== 'informe').map((x) => el('span', { class: 'ix-tr' }, NOMBRE_TRAE[x])), nueva(c) ? el('span', { class: 'ix-nueva' }, 'Nueva') : null);
  const tarjeta = (t) => el('article', { class: 'ix-c' + (t.imagen ? ' con-im' : '') },
    t.imagen ? el('div', { class: 'im' }, el('img', { src: t.imagen, alt: '', loading: 'lazy', decoding: 'async' })) : null,
    el('div', { class: 'tx' }, etiquetas(t), el('a', { class: 'ti', href: t.u }, t.t), t.desc ? el('p', {}, t.desc) : null),
    el('div', { class: 'pie' }, t.et ? el('span', { class: 'lugar' }, t.et) : null, compartir(t.u, t.t)));
  const investigacion = (i) => el('article', { class: 'ix-c inv' },
    i.portada ? el('div', { class: 'im' }, el('img', { src: i.portada, alt: '', loading: 'lazy', decoding: 'async' })) : null,
    el('div', { class: 'tx' }, etiquetas(i), el('a', { class: 'ti', href: i.u }, i.titulo), i.resumen ? el('p', {}, i.resumen) : null),
    el('div', { class: 'pie' }, el('span', { class: 'lugar sin' }, 'Investigación'), compartir(i.u, i.titulo)));

  const items = [], temas = []; let total = 0;
  const estado = { q: '', red: '', trae: [] };

  function pasa(it, palabras, red, trae) {
    return (!red || it.redes.includes(red)) && trae.every((x) => it.trae.includes(x)) && palabras.every((w) => it.txt.includes(w));
  }
  const palabrasDe = (q) => norm(q).split(/\s+/).filter(Boolean);
  const cuenta = (palabras, red, trae) => items.filter((it) => pasa(it, palabras, red, trae)).length;

  function ponBoton(b, n, pulsado) {
    b.setAttribute('aria-pressed', pulsado ? 'true' : 'false'); b.querySelector('i').textContent = n; b.disabled = !n && !pulsado;
  }
  function filtrar(apuntar) {
    const pal = palabrasDe(estado.q), hay = pal.length || estado.red || estado.trae.length;
    let vistas = 0;
    for (const it of items) { it.ok = pasa(it, pal, estado.red, estado.trae); it.art.hidden = !it.ok; if (it.ok) vistas++; }
    for (const t of temas) {
      const n = t.items.filter((x) => x.ok).length; t.sec.hidden = !n; t.chip.hidden = !n; t.chip.querySelector('b').textContent = n;
      t.nm.textContent = hay ? n + ' de ' + t.items.length : '';
      for (const g of t.grupos) { const ng = g.items.filter((x) => x.ok).length; g.rej.hidden = !ng; if (g.sub) g.sub.hidden = !ng; }
    }
    for (const b of document.querySelectorAll('#ix-red button')) { const r = b.dataset.r; ponBoton(b, cuenta(pal, r, estado.trae), estado.red === r); }
    for (const b of document.querySelectorAll('#ix-trae button')) { const x = b.dataset.t, on = estado.trae.includes(x); ponBoton(b, cuenta(pal, estado.red, on ? estado.trae : [...estado.trae, x]), on); }
    $('#ix-n').textContent = hay ? vistas + ' de ' + total + ' funciones' : total + ' funciones';
    $('#ix-quitar').hidden = !hay; $('#ix-nada').hidden = !!vistas;
    if (apuntar) { const u = new URL(location.href); for (const k of ['q', 'red', 'trae']) u.searchParams.delete(k);
      if (estado.q.trim()) u.searchParams.set('q', estado.q.trim()); if (estado.red) u.searchParams.set('red', estado.red); if (estado.trae.length) u.searchParams.set('trae', estado.trae.join(','));
      try { history.replaceState(null, '', u.pathname + u.search + u.hash); } catch (e) { /* ok */ } }
  }

  function filtros() {
    const q = el('input', { id: 'ix-q', type: 'search', placeholder: 'Busca: bloqueos, quema, ethereum, liquidez…', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Buscar una función' });
    let tq; q.addEventListener('input', () => { clearTimeout(tq); tq = setTimeout(() => { estado.q = q.value; filtrar(true); }, 120); });
    const lupa = el('span', { class: 'ix-lupa' }); lupa.innerHTML = LUPA;
    const boton = (attr, v, txt, onclick) => el('button', { type: 'button', [attr]: v, 'aria-pressed': 'false', onclick }, txt + ' ', el('i', {}, ''));
    const redB = REDES.map(([r, txt]) => boton('data-r', r, txt, () => { estado.red = estado.red === r ? '' : r; filtrar(true); }));
    const traeB = TRAE.map(([x, txt]) => boton('data-t', x, txt, () => { estado.trae = estado.trae.includes(x) ? estado.trae.filter((y) => y !== x) : [...estado.trae, x]; filtrar(true); }));
    const quitar = el('button', { type: 'button', id: 'ix-quitar', class: 'ix-quitar', onclick: () => { estado.q = ''; estado.red = ''; estado.trae = []; q.value = ''; filtrar(true); q.focus(); } }, 'Quitar filtros');
    return el('section', { class: 'ix-fil', 'aria-label': 'Buscar y filtrar' },
      el('label', { class: 'ix-q' }, lupa, q),
      el('div', { class: 'ix-fila' }, el('span', { class: 'ix-fn' }, 'Red'), el('div', { class: 'ix-bs', id: 'ix-red', role: 'group', 'aria-label': 'Red' }, ...redB)),
      el('div', { class: 'ix-fila' }, el('span', { class: 'ix-fn' }, 'Qué trae'), el('div', { class: 'ix-bs', id: 'ix-trae', role: 'group', 'aria-label': 'Qué trae' }, ...traeB)),
      el('div', { class: 'ix-cuenta' }, el('span', { id: 'ix-n', role: 'status' }), quitar));
  }

  function pintar(d) {
    const todo = $('#ix-todo'), nav = $('#ix-pags'); todo.textContent = ''; nav.textContent = '';
    nav.before(filtros());
    let nInv = 0;
    (d.temas || []).forEach((t) => {
      const inv = t.investigaciones || []; if (!t.grupos.some((g) => g.tarjetas.length) && !inv.length) return;
      const nm = el('span', { class: 'ix-nm' });
      const T = { sec: el('section', { class: 'ix-pag', id: t.id }, el('h2', {}, t.nombre, nm), t.desc ? el('p', { class: 'ix-de' }, t.desc) : null), nm, items: [], grupos: [] };
      T.chip = el('a', { href: '#' + t.id }, t.nombre, el('b', {}, '')); nav.append(T.chip);
      const meter = (c, art, G) => { const it = { art, redes: c.redes || [], trae: c.trae || [], txt: norm([c.t || c.titulo, c.desc || c.resumen, c.red, c.et, t.nombre, ...(c.trae || []).map((x) => NOMBRE_TRAE[x])].join(' ')) }; items.push(it); T.items.push(it); G.items.push(it); };
      t.grupos.forEach((g) => {
        const G = { sub: g.nombre ? el('div', { class: 'ix-sub' }, g.nombre) : null, rej: el('div', { class: 'ix-rej' }), items: [] };
        if (G.sub) T.sec.append(G.sub);
        g.tarjetas.forEach((c) => { const a = tarjeta(c); G.rej.append(a); meter(c, a, G); total++; });
        T.sec.append(G.rej); T.grupos.push(G);
      });
      if (inv.length) { const G = { sub: null, rej: el('div', { class: 'ix-rej inv' }), items: [] }; inv.forEach((i) => { const a = investigacion(i); G.rej.append(a); meter(i, a, G); total++; nInv++; }); T.sec.append(G.rej); T.grupos.push(G); }
      todo.append(T.sec); temas.push(T);
    });
    todo.append(el('div', { id: 'ix-nada', class: 'ix-nada', hidden: '' }, el('p', {}, 'Ninguna función cumple todo eso a la vez.'), el('button', { type: 'button', class: 'ix-quitar', onclick: () => $('#ix-quitar').click() }, 'Quitar filtros')));
    $('#ix-resumen').textContent = (total - nInv) + ' funciones y ' + nInv + ' investigaciones, ordenadas por tema. Busca o filtra por red y por lo que trae; pulsa una tarjeta para abrirla justo ahí, o «Compartir» para copiar su enlace directo.';
    const p = new URLSearchParams(location.search);
    estado.q = p.get('q') || ''; $('#ix-q').value = estado.q;
    estado.red = REDES.some(([r]) => r === p.get('red')) ? p.get('red') : '';
    estado.trae = (p.get('trae') || '').split(',').filter((x) => NOMBRE_TRAE[x]);
    filtrar(false);
  }

  fetch('data/indice.json', { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(pintar)
    .catch((e) => { $('#ix-todo').textContent = ''; $('#ix-todo').append(el('p', { class: 'muted' }, 'No se pudo cargar el índice (' + e.message + '). Mientras tanto, todo sigue en Herramientas, Mercado y la portada.')); });
})();
