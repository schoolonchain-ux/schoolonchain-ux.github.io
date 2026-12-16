/* Zona 3 · pestaña «Recuperar de préstamos»: la parte de varias redes. Para cada mercado de préstamo (Aave, Kamino, Compound, Venus, Spark…): cuánto hay depositado, cuánto está prestado y cuánta CAJA queda,
   que es lo que de verdad podrían retirar los depositantes. Es SOLO la primera capa del panel de JustLend (caja); las otras tres (venta en un DEX, salida oficial, poderes del emisor del token) se miraron a mano
   para JustLend y no se pueden repetir en cientos de mercados sin inventar. La página lo dice.
   Lee data/recuperar-redes.json (lo prepara el PC con servicios públicos sin clave; ver tools/equipoia/recuperar-redes/README.md) y data/justlend-panel.json (TRON: JustLend, que ya existía y se lee en cadena).
   Cada cifra lleva su enlace de origen. No mezcla JustLend con lo demás sin decirlo: la tabla marca de dónde sale cada fila. */
(function () {
  const { el, n } = C;
  const raiz = document.getElementById('recuperar-redes-raiz');
  if (!raiz) return;
  const fh = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const cuando = (h) => (h < 1 ? 'hace menos de 1 hora' : h < 48 ? 'hace ' + n(Math.round(h)) + ' horas' : 'hace ' + n(Math.round(h / 24)) + ' días');
  const usd = (x) => (x == null ? '—' : Math.abs(x) >= 1e9 ? n(x / 1e9, 2) + ' mil M $' : Math.abs(x) >= 1e6 ? n(x / 1e6, 1) + ' M $' : n(Math.round(x)) + ' $');
  const pc = (x, d = 1) => n(x, d) + ' %';
  const ext = (href, texto) => el('a', { class: 'lnk', href, target: '_blank', rel: 'noopener', title: 'Se abre en otra pestaña' }, texto);
  const caja = (titulo, ...k) => el('div', { class: 'card', style: 'margin:12px 0' }, titulo ? el('h3', null, titulo) : null, ...k);
  const irA = (nodo) => { if (!nodo) return; nodo.scrollIntoView({ behavior: 'smooth', block: 'start' }); nodo.classList.add('flash'); setTimeout(() => nodo.classList.remove('flash'), 1800); };
  const kp = (l, v, s, accion, pista) => { const t = el('div', { class: 'kpi' + (accion ? ' clk' : ''), role: accion ? 'button' : null, tabindex: accion ? '0' : null }, el('div', { class: 'kl' }, l), el('div', { class: 'kv' }, v), el('div', { class: 'kn' }, s), accion ? el('div', { class: 'ko' }, (pista || 'Ver de dónde sale') + ' →') : null); if (accion) { t.addEventListener('click', accion); t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); accion(); } }); } return t; };
  const traer = (u) => fetch(u + '?v=' + Math.floor(Date.now() / 600000), { signal: AbortSignal.timeout(15000) }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  const lectura = (partes) => { const viejo = partes.some((p) => (Date.now() - Date.parse(p.iso)) / 3600000 > 8); return el('div', { class: 'res-head ' + (viejo ? 'warn' : '') }, el('div', { class: 'sub2' }, partes.map((p, i) => el('span', null, i ? ' · ' : '', el('b', null, p.que + ': lectura del ' + fh(Date.parse(p.iso))), ' (' + cuando((Date.now() - Date.parse(p.iso)) / 3600000) + ')')))); };
  const curl = (s) => el('code', { style: 'word-break:break-all;display:block;margin:4px 0' }, s);
  const ayuda = (items) => el('div', { class: 'ayuda' }, items.map((i) => el('div', { class: 'ai' }, i.k ? el('b', null, i.k + '. ') : null, i.n ? i.n : el('span', { html: i.v }))));
  const FUENTE = 'https://yields.llama.fi/poolsBorrow', DOC = 'https://defillama.com/docs/api';
  const AAVE_URL = 'https://api.v3.aave.com/graphql';
  const CURL_FUENTE = 'curl -s ' + FUENTE;
  const CURL_AAVE = 'curl -s ' + AAVE_URL + ' -H "content-type: application/json" -d \'{"query":"{ markets(request:{chainIds:[1]}){ name reserves{ underlyingToken{symbol address} borrowInfo{ availableLiquidity{usd} } } } }"}\'';

  /* ---------- el semáforo de la primera capa, con TU importe ---------- */
  const ESTADOS = { ok: { t: 'Cabe de sobra', c: 'ok', o: 3 }, med: { t: 'Cabe justo', c: 'med', o: 2 }, mal: { t: 'No cabe', c: 'mal', o: 1 }, sin: { t: 'Sin caja', c: 'des', o: 0 } };
  const estadoDe = (r, imp) => (!(r.caja > 0) ? ESTADOS.sin : imp > r.caja ? ESTADOS.mal : imp > r.caja / 10 ? ESTADOS.med : ESTADOS.ok);   // misma regla de «una décima parte de la caja» del panel de JustLend

  /* ---------- filas: lo de DefiLlama + JustLend (TRON, leído en cadena) ---------- */
  function filasDe(D, J) {
    const f = D.mercados.map((m) => ({ red: m.red, proto: m.protocolo, pn: (D.protocolos.find((p) => p.protocolo === m.protocolo) || {}).nombre || m.protocolo, url: (D.protocolos.find((p) => p.protocolo === m.protocolo) || {}).url || null, tok: m.simbolo, meta: m.meta, dep: m.depositado, pre: m.prestado, caja: m.caja, cob: m.cobertura, origen: 'https://defillama.com/yields/pool/' + m.id, origenT: 'DefiLlama', jl: false }));
    if (J && Array.isArray(J.mercados)) for (const m of J.mercados) {
      if (!(m.reclamoUSD >= 1e6)) continue;
      f.push({ red: 'TRON', proto: 'justlend', pn: 'JustLend', url: 'https://justlend.org/', tok: m.token || m.simbolo, meta: m.simbolo, dep: Math.round(m.reclamoUSD), pre: Math.round(m.prestadoUSD), caja: Math.round(m.cajaUSD), cob: m.reclamoUSD > 0 ? Math.round(m.cajaUSD / m.reclamoUSD * 10000) / 10000 : 0, origen: 'https://tronscan.org/#/contract/' + m.jToken, origenT: 'Cadena (TronScan)', jl: true });
    }
    return f;
  }
  function agrupar(filas, clave, extra) {
    const m = new Map();
    for (const r of filas) { const k = r[clave]; const a = m.get(k) || { k, mercados: 0, dep: 0, pre: 0, caja: 0, redes: new Set(), protos: new Set(), url: r.url, pn: r.pn }; a.mercados++; a.dep += r.dep; a.pre += r.pre; a.caja += r.caja; a.redes.add(r.red); a.protos.add(r.pn); m.set(k, a); }
    return [...m.values()].map((a) => ({ ...a, cob: a.dep > 0 ? a.caja / a.dep : 0, nRedes: a.redes.size, nProtos: a.protos.size, redesT: [...a.redes].sort().join(', ') }));
  }

  function pintar(D, J) {
    const filas = filasDe(D, J), cuerpo = el('div'), jl = filas.some((r) => r.jl);
    let importe = 10000, filtro = { red: null, proto: null };
    const tot = filas.reduce((s, r) => ({ dep: s.dep + r.dep, pre: s.pre + r.pre, caja: s.caja + r.caja }), { dep: 0, pre: 0, caja: 0 });
    const porProto = agrupar(filas, 'proto'), porRed = agrupar(filas, 'red');
    const nRedes = porRed.length, nProtos = porProto.length;
    const partes = [{ que: 'Mercados de otras redes', iso: D.leidoEn }]; if (jl && J && J.generado) partes.push({ que: 'TRON (JustLend)', iso: J.generado });

    cuerpo.append(el('details', { class: 'como' }, el('summary', null, 'En pocas palabras: ¿qué es esto y cómo funciona?'),
      el('p', { html: 'En un préstamo descentralizado, la gente <b>deposita</b> y otros <b>piden prestado</b> con esos depósitos. Lo depositado que no está prestado es la <b>caja</b>: lo que puede retirar quien quiera salir <i>en ese momento</i>. Si casi todo está prestado, la caja es pequeña y quien llega tarde espera a que se devuelva algo. Aquí ves, mercado a mercado, cuánta hay.' }),
      el('p', { html: 'Ojo: es <b>solo la primera capa</b> de lo que mira el panel de JustLend de abajo (caja, venta en un DEX, salida oficial, poderes del emisor del token). Las otras tres se estudiaron a mano para JustLend y <b>no se pueden repetir en cientos de mercados sin inventar</b>: que algo salga «cabe de sobra» aquí no quiere decir que sea seguro.' })));
    cuerpo.append(lectura(partes));
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, 'Hay ' + usd(tot.caja) + ' de caja en ' + n(filas.length) + ' mercados de ' + n(nProtos) + ' protocolos en ' + n(nRedes) + ' redes'),
      el('div', { class: 'sub2' }, 'Es el ' + pc(tot.dep > 0 ? tot.caja / tot.dep * 100 : 0, 0) + ' de los ' + usd(tot.dep) + ' depositados; el resto (' + usd(tot.pre) + ') está prestado. La caja es lo máximo que podrían retirar, todos juntos, quienes quisieran salir en esa lectura.')));
    const mayorRed = porRed.slice().sort((a, b) => b.dep - a.dep)[0];
    cuerpo.append(el('div', { class: 'kpis2' },
      kp('Depositado', usd(tot.dep), n(filas.length) + ' mercados', null),
      kp('Prestado', usd(tot.pre), pc(tot.dep > 0 ? tot.pre / tot.dep * 100 : 0, 0) + ' de lo depositado', null),
      kp('En caja', usd(tot.caja), 'lo que se podría retirar', () => irA(tablaMercados.cont), 'Ver los mercados'),
      kp('Red con más dinero', mayorRed.k, usd(mayorRed.dep) + ' depositados', () => { filtrar({ red: mayorRed.k }); }, 'Ver sus mercados')));

    // ---- Mi importe ----
    const resumenImp = el('p', { class: 'cs', style: 'margin:8px 0 0' });
    const inp = el('input', { type: 'text', inputmode: 'decimal', value: '10000', 'aria-label': 'Importe en dólares', style: 'max-width:160px', oninput: (e) => { const v = Number(String(e.target.value).replace(/\s/g, '').replace(/\./g, '').replace(',', '.')); importe = v > 0 ? v : 0; repinta(); } });
    const cajaImp = caja('Mi importe', el('p', { class: 'cs', style: 'margin:0 0 8px' }, 'Escribe cuánto querrías retirar de un mercado y la tabla de abajo marca en cuáles cabe. Misma regla que el panel de JustLend: «cabe de sobra» si es menos de una décima parte de la caja; «cabe justo» si es más pero entra; «no cabe» si supera la caja.'),
      el('label', null, 'Importe en dólares ', inp), resumenImp);

    // ---- gráfico: qué parte está en caja por red ----
    const top = porRed.filter((r) => r.dep >= 1e6).sort((a, b) => b.dep - a.dep).slice(0, 12), cv = el('canvas');
    const cajaGraf = caja('Qué parte de lo depositado está en caja, por red', el('div', { class: 'cs' }, 'Las 12 redes con más dinero depositado. Cuanto más alta la barra, más fácil es retirar; una barra baja quiere decir que casi todo está prestado. Pulsa una barra para ver los mercados de esa red.'), el('div', { class: 'cv', style: 'height:300px' }, cv));

    // ---- tablas ----
    const estadoFiltro = el('p', { class: 'cs', style: 'margin:0 0 8px' });
    const sel = () => filas.filter((r) => (!filtro.red || r.red === filtro.red) && (!filtro.proto || r.proto === filtro.proto));
    const colsM = [
      { t: 'Protocolo', v: (r) => el('span', null, r.url ? el('a', { class: 'lnk', href: r.url, target: '_blank', rel: 'noopener', 'data-propio': '1', title: 'Se abre en otra pestaña' }, r.pn) : r.pn, el('div', { class: 'cs', style: 'margin:0;white-space:nowrap' }, r.red)), o: (r) => r.pn + ' ' + r.red, csv: (r) => r.pn + ' · ' + r.red },
      { t: 'Token', v: (r) => el('span', null, el('b', null, r.tok), r.meta && r.meta !== r.tok ? el('div', { class: 'cs', style: 'margin:0' }, r.meta) : null), o: (r) => r.tok, csv: (r) => r.tok + (r.meta ? ' (' + r.meta + ')' : '') },
      { t: 'Depositado', v: (r) => usd(r.dep), o: (r) => r.dep, num: true, csv: (r) => r.dep },
      { t: 'Prestado', v: (r) => usd(r.pre), o: (r) => r.pre, num: true, csv: (r) => r.pre },
      { t: 'En caja', v: (r) => usd(r.caja), o: (r) => r.caja, num: true, csv: (r) => r.caja },
      { t: '% caja', v: (r) => pc(r.cob * 100, 0), o: (r) => r.cob, num: true, csv: (r) => Math.round(r.cob * 10000) / 100 },
      { t: 'Mi importe', v: (r) => { const e = estadoDe(r, importe); return el('span', { class: 'rr-est ' + e.c }, e.t); }, o: (r) => estadoDe(r, importe).o, csv: (r) => estadoDe(r, importe).t },
      { t: 'Origen', v: (r) => el('a', { class: 'lnk', href: r.origen, target: '_blank', rel: 'noopener', 'data-propio': '1', title: 'La cifra, en su fuente' }, r.origenT), o: (r) => r.origenT, csv: (r) => r.origen }];
    const tablaMercados = { cont: null };
    const tabM = UI.tabla({ pp: 15, buscar: true, ph: 'Buscar red, protocolo o token…', rows: sel(), orden: [4, -1], csv: 'recuperar-prestamos-por-mercado', cols: colsM, vacio: 'Ningún mercado con ese filtro.',
      onRow: (r) => { if (r.jl) irA(document.getElementById('recuperar-tron-titulo')); } });
    tablaMercados.cont = el('div', { id: 'recuperar-mercados' });
    function filtrar(f) { filtro = { red: f.red || null, proto: f.proto || null }; tabM.cambiar(sel()); actualizaFiltro(); irA(tablaMercados.cont); }
    function actualizaFiltro() {
      const hay = filtro.red || filtro.proto;
      estadoFiltro.replaceChildren(hay ? el('span', null, 'Mostrando ' + [filtro.proto ? (porProto.find((p) => p.k === filtro.proto) || {}).pn : null, filtro.red].filter(Boolean).join(' en ') + ' (' + n(sel().length) + ' mercados). ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); filtro = { red: null, proto: null }; tabM.cambiar(sel()); actualizaFiltro(); } }, 'Quitar el filtro')) : 'Pulsa una fila de las tablas de arriba (o una barra del gráfico) para ver solo sus mercados. Pulsa el título de una columna para ordenar.');
    }
    const num = (t, f, csv) => ({ t, v: (r) => f(r), o: (r) => csv(r), num: true, csv });
    const tabP = UI.tabla({ pp: 10, buscar: false, rows: porProto, orden: [3, -1], csv: 'recuperar-prestamos-por-protocolo', vacio: 'Sin datos.', onRow: (r) => filtrar({ proto: r.k }),
      cols: [{ t: 'Protocolo', v: (r) => el('b', null, r.pn), o: (r) => r.pn, csv: (r) => r.pn }, { t: 'Redes', v: (r) => (r.nRedes > 3 ? r.nRedes + ' redes' : r.redesT), o: (r) => r.nRedes, csv: (r) => r.redesT }, num('Mercados', (r) => n(r.mercados), (r) => r.mercados),
        num('Depositado', (r) => usd(r.dep), (r) => r.dep), num('Prestado', (r) => usd(r.pre), (r) => r.pre), num('En caja', (r) => usd(r.caja), (r) => r.caja), num('% caja', (r) => pc(r.cob * 100, 0), (r) => r.cob)] });
    const tabR = UI.tabla({ pp: 10, buscar: false, rows: porRed, orden: [3, -1], csv: 'recuperar-prestamos-por-red', vacio: 'Sin datos.', onRow: (r) => filtrar({ red: r.k }),
      cols: [{ t: 'Red', v: (r) => el('b', null, r.k), o: (r) => r.k, csv: (r) => r.k }, { t: 'Protocolos', v: (r) => n(r.nProtos), o: (r) => r.nProtos, num: true, csv: (r) => r.nProtos }, num('Mercados', (r) => n(r.mercados), (r) => r.mercados),
        num('Depositado', (r) => usd(r.dep), (r) => r.dep), num('Prestado', (r) => usd(r.pre), (r) => r.pre), num('En caja', (r) => usd(r.caja), (r) => r.caja), num('% caja', (r) => pc(r.cob * 100, 0), (r) => r.cob)] });
    function repinta() {
      for (const r of filas) delete r.__t;
      const cnt = { ok: 0, med: 0, mal: 0, sin: 0 }; for (const r of filas) { const e = estadoDe(r, importe); cnt[Object.keys(ESTADOS).find((k) => ESTADOS[k] === e)]++; }
      resumenImp.textContent = importe > 0 ? 'Con ' + usd(importe) + ': cabe de sobra en ' + n(cnt.ok) + ' mercados, cabe justo en ' + n(cnt.med) + ' y no cabe en ' + n(cnt.mal + cnt.sin) + ' (de ' + n(filas.length) + ').' : 'Escribe un importe mayor que cero.';
      tabM.cambiar(sel());
    }

    cuerpo.append(cajaImp);
    cuerpo.append(caja('Protocolo por protocolo', el('div', { class: 'cs' }, 'Pulsa una fila para ver sus mercados. «% caja» es la caja dividida por lo depositado.'), tabP));
    cuerpo.append(cajaGraf);
    cuerpo.append(caja('Red por red', tabR));
    tablaMercados.cont.append(caja('Mercado por mercado', estadoFiltro, tabM));
    cuerpo.append(tablaMercados.cont);
    C.chartDefaults();
    new Chart(cv, UI.clicable({ type: 'bar', data: { labels: top.map((r) => r.k), datasets: [{ label: '% en caja', data: top.map((r) => Math.round(r.cob * 1000) / 10), backgroundColor: C.pal[1], borderRadius: 3 }] },
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', axis: 'x', intersect: false }, scales: { x: { grid: { display: false } }, y: { min: 0, max: 100, ticks: { callback: (v) => v + ' %' }, grid: { color: C.css('--line') } } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => ' ' + n(c.parsed.y, 1) + ' % en caja', afterLabel: (c) => usd(top[c.dataIndex].caja) + ' de ' + usd(top[c.dataIndex].dep) + ' depositados' } } } } }, (e) => filtrar({ red: top[e.index].k })));
    actualizaFiltro(); repinta();

    // ---- cómo se comprueba y qué falta ----
    const dsc = D.descartados || {}, c = D.contraste;
    const tabC = c ? UI.tabla({ pp: 8, buscar: false, rows: c.mercados.map((m) => ({ ...m, dif: m.aave > 0 ? (m.nuestra / m.aave - 1) * 100 : 0 })), vacio: 'Sin contraste.',
      cols: [{ t: 'Token (Aave v3 en Ethereum)', v: (r) => r.simbolo, o: (r) => r.simbolo }, { t: 'Caja según la fuente', v: (r) => usd(r.nuestra), o: (r) => r.nuestra, num: true }, { t: 'Caja según Aave', v: (r) => usd(r.aave), o: (r) => r.aave, num: true }, { t: 'Diferencia', v: (r) => (r.dif >= 0 ? '+' : '−') + n(Math.abs(r.dif), 1) + ' %', o: (r) => r.dif, num: true }] }) : null;
    cuerpo.append(caja('Cómo se comprueba y qué no hace',
      c ? el('p', { class: 'cs', html: '<b>Contraste.</b> Se compara la caja de los ' + n(c.mercados.length) + ' mayores mercados de Aave v3 en Ethereum con la que dice la propia API de Aave: en esta lectura se separan un ' + n(Math.abs(c.difPct), 1) + ' %. Si la diferencia pasara del ' + n(25, 0) + ' % la lectura no se publicaría (la fuente iría atrasada). Esto comprueba que la fuente está al día; <b>no</b> demuestra que cada uno de los demás protocolos esté bien.' }) : el('p', { class: 'cs', html: '<b>Sin contraste en esta lectura.</b> No se pudo consultar la API de Aave, así que no se pudo comprobar que la fuente esté al día.' }),
      tabC,
      ayuda([
        { k: 'Qué es la caja', v: 'Depositado menos prestado, calculado aquí. <b>No</b> se usa el «tvl» que trae la fuente (cada protocolo lo cuenta de una manera). Si el «tvl» no cuadra con depositado − prestado, el mercado se descarta (' + n(dsc.incoherentes || 0) + ' en esta lectura) en vez de elegir una de las dos cifras.' },
        { k: 'Qué no se mira', v: 'Solo la caja. No se mira si se puede <b>vender</b> lo retirado sin perder valor, ni si hay una <b>salida oficial</b> más barata, ni qué puede hacer el <b>emisor del token</b> (congelarlo, pausarlo). Esas tres capas se estudiaron a mano para JustLend (panel de abajo). Tampoco se mira si el protocolo ha pausado retiradas ni los límites de retirada de cada mercado.' },
        { k: 'Mercados que se dejan fuera', v: 'Se descartan: los de menos de <b>1 M$</b> depositado (' + n(dsc.pequenos || 0) + '); los que la fuente cuenta por <b>garantía y deuda</b> y no por lo que prestan los depositantes (' + n(dsc.cdp || 0) + (dsc.cdpProtocolos && dsc.cdpProtocolos.length ? ', de ' + dsc.cdpProtocolos.join(', ') : '') + '): ahí «depositado − prestado» no significa nada; y JustLend (' + n(dsc.justlend || 0) + '), que se lee en cadena en el panel de abajo y entra en las tablas desde ahí. <b>Morpho</b>, el segundo mayor, queda fuera por ese motivo: su API propia sí da la caja de cada mercado, pero cualquiera puede crear mercados, y entre los mayores salen algunos con cifras absurdas (decenas de miles de millones con todo prestado) que habría que filtrar uno a uno antes de publicarlos.' },
        { k: 'Para comprobarlo tú', n: el('span', null, 'La fuente es la lista de mercados de préstamo de DefiLlama (una sola petición). ', ext(DOC, 'Documentación de DefiLlama'), ':', curl(CURL_FUENTE), 'Y la comprobación con Aave: ', ext('https://aave.com/docs/aave-v3/getting-started/api', 'API de Aave'), ':', curl(CURL_AAVE), 'Cada fila de la tabla enlaza a su mercado en DefiLlama (o a su contrato en TronScan, si es de JustLend).') }])));
    raiz.replaceChildren(cuerpo);
  }

  document.addEventListener('DOMContentLoaded', () => {
    Promise.all([traer('data/recuperar-redes.json'), traer('data/justlend-panel.json').catch(() => null)]).then(([D, J]) => {
      if (!D || D.version !== 1 || !Array.isArray(D.mercados) || !Array.isArray(D.protocolos)) throw new Error('formato inesperado');
      pintar(D, J && Array.isArray(J.mercados) ? J : null);
    }).catch((e) => raiz.replaceChildren(el('div', { class: 'res-head warn' }, el('div', { class: 'big' }, 'Todavía no hay datos de otras redes'), el('div', { class: 'sub2' }, 'No se pudo cargar la lectura (' + String(e.message).slice(0, 80) + '). El panel de JustLend de abajo funciona por separado.'))));
  });
})();
