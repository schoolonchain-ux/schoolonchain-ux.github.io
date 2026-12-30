/* Zona 5 · pestaña «Quema y emisión»: la parte de varias redes. Una tabla con TRON, Ethereum y Solana (últimos 30 días) y, debajo, el detalle de cada una.
   Lee data/quema-redes.json (lo prepara el PC cada día con servicios públicos sin clave; ver tools/equipoia/quema-redes/README.md) y data/quema-trx.json (TRON, que ya existía).
   Cada red dice de cuándo es su lectura y de dónde sale cada cifra; si falta un fichero, lo dice y no inventa nada. La parte de TRON con su historia sigue en trx-cifras.js. */
(function () {
  const { el, n } = C;
  const raiz = document.getElementById('quema-redes-raiz');
  if (!raiz) return;
  const fh = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const cuando = (h) => (h < 1 ? 'hace menos de 1 hora' : h < 48 ? 'hace ' + n(Math.round(h)) + ' horas' : 'hace ' + n(Math.round(h / 24)) + ' días');
  const cant = (x, s) => (Math.abs(x) >= 1e8 ? n(x / 1e6, 0) + ' M ' + s : Math.abs(x) >= 1e6 ? n(x / 1e6, 1) + ' M ' + s : n(x) + ' ' + s);
  const con = (x) => (x >= 0 ? '+' : '−');
  const usd = (x) => (Math.abs(x) >= 1e9 ? n(x / 1e9, 2) + ' mil M $' : Math.abs(x) >= 1e6 ? n(x / 1e6, 1) + ' M $' : n(x) + ' $');
  const pc = (x, d = 2) => n(x, d) + ' %';
  const ext = (href, texto) => el('a', { class: 'lnk', href, target: '_blank', rel: 'noopener', title: 'Se abre en otra pestaña' }, texto);
  // un título puede llevar nombre fijo: caja({ id, t }, …). Así su enlace no depende del orden de la página (choca con las cajas de TRON).
  const caja = (titulo, ...k) => { const id = titulo && typeof titulo === 'object' ? titulo.id : null, t = id ? titulo.t : titulo; return el('div', { class: 'card', style: 'margin:12px 0' }, t ? el('h3', id ? { id } : null, t) : null, ...k); };
  const irA = (nodo) => { nodo.scrollIntoView({ behavior: 'smooth', block: 'start' }); nodo.classList.add('flash'); setTimeout(() => nodo.classList.remove('flash'), 1800); };
  const kp = (l, v, s, accion, pista) => { const t = el('div', { class: 'kpi' + (accion ? ' clk' : ''), role: accion ? 'button' : null, tabindex: accion ? '0' : null }, el('div', { class: 'kl' }, l), el('div', { class: 'kv' }, v), el('div', { class: 'kn' }, s), accion ? el('div', { class: 'ko' }, (pista || 'Ver de dónde sale') + ' →') : null); if (accion) { t.addEventListener('click', accion); t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); accion(); } }); } return t; };
  const traer = (u) => fetch(u + '?v=' + Math.floor(Date.now() / 600000), { signal: AbortSignal.timeout(15000) }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  const lectura = (iso, extra, heredado) => { const h = (Date.now() - Date.parse(iso)) / 3600000; return el('div', { class: 'res-head ' + (h > 36 || heredado ? 'warn' : '') }, el('div', { class: 'sub2' }, el('b', null, 'Lectura del ' + fh(Date.parse(iso))), ' (' + cuando(h) + '). ' + (heredado ? 'Esta red no se pudo leer en la última pasada: se enseña su lectura anterior. ' : '') + (extra || ''))); };
  const FUENTES = {
    ultraOferta: 'https://ultrasound.money/api/v2/fees/supply-over-time', ultraQuema: 'https://ultrasound.money/api/v2/fees/burn-sums',
    llamaEth: 'https://api.llama.fi/summary/fees/ethereum?dataType=dailyRevenue', llamaSol: 'https://api.llama.fi/summary/fees/solana?dataType=dailyRevenue',
    precioEth: 'https://coins.llama.fi/chart/coingecko:ethereum?start=1628000000&span=300&period=1d', precioSol: 'https://coins.llama.fi/chart/coingecko:solana?span=45&period=1d&start=' + Math.floor(Date.now() / 1000 - 45 * 86400),
    solSupply: 'https://explorer.solana.com/supply', solDocs: 'https://solana.com/docs/rpc/http/getinflationrate',
    ethDocs: 'https://ultrasound.money/#supply',
  };
  const RPC = 'curl -s https://api.mainnet-beta.solana.com -X POST -H "content-type: application/json" -d \'{"jsonrpc":"2.0","id":1,"method":"getInflationRate"}\'';

  function filaDe(b, nombre) {
    const A = b.actual; return { id: b.id, red: nombre || b.nombre, s: b.simbolo, oferta: A.oferta, emision: A.emision30d, quema: A.quema30d, neto: A.neto30d, anual: (A.neto30d / A.oferta) * (365 / 30) * 100, heredado: !!b.heredado };
  }
  function filaTron(T) {
    const A = T.actual; return { id: 'tron', red: 'TRON', s: 'TRX', oferta: A.ofertaTrx, emision: A.emision30d, quema: A.quema30d, neto: A.neto30d, anual: (A.neto30d / A.ofertaTrx) * (365 / 30) * 100 };
  }

  // Texto de la comprobación: todo sale de las cifras leídas (nada fijo que pueda quedar falso cuando cambien los datos)
  function textoComprobacion(b) {
    const por = (id) => b.contrastes.find((c) => c.id === id), lon = por('londres'), fus = por('fusion'), c7 = por('7d'), c30 = por('30d'), cd = por('30d-deducida');
    const partes = [];
    if (lon && fus) partes.push('Los dos totales (desde Londres y desde la fusión) son los que alimentan las tablas de arriba: la diferencia con la quema exacta de ultrasound.money es de ' + pc(Math.abs(lon.difPct)) + ' y ' + pc(Math.abs(fus.difPct)) + '.');
    if (c7) partes.push('La ventana de 7 días ' + (Math.abs(c7.difPct) <= 2 ? 'cuadra' : 'se separa') + ' (' + pc(Math.abs(c7.difPct), 1) + ' de diferencia).');
    if (c30) {
      if (Math.abs(c30.difPct) > 5) {
        partes.push('La de 30 días no cuadra: ultrasound.money cuenta ' + usd(c30.exacto) + ' y la suma de los 30 días cerrados de DefiLlama da ' + usd(c30.calculado) + '. No hemos podido explicar esa diferencia; por eso se enseña aquí en vez de esconderla.');
        if (cd && c30.exactoEth) {
          const dDef = Math.abs(cd.calculado - cd.exacto) / cd.exacto * 100, dUlt = Math.abs(c30.exactoEth - cd.exacto) / cd.exacto * 100;
          partes.push('Una tercera comprobación, deducida de cuánto subió la oferta y de la emisión que estima la propia fuente, da unos ' + cant(cd.exacto, 'ETH') + ': queda a ' + pc(dDef, 1) + ' de la cifra de DefiLlama (' + cant(cd.calculado, 'ETH') + ') y a ' + pc(dUlt, 1) + ' de la de ultrasound.money (' + cant(c30.exactoEth, 'ETH') + '), algo más cerca de ' + (dDef < dUlt ? 'DefiLlama' : 'ultrasound.money') + '; al ser una estimación no basta para decidir entre las dos.');
        }
      } else partes.push('La ventana de 30 días también cuadra (' + pc(Math.abs(c30.difPct), 1) + ').');
    }
    if (b.preciosRellenados) partes.push('La fuente de precios se salta algunos días (' + n(b.preciosRellenados) + ' en toda la serie): en esos se usa el precio del día anterior.');
    return partes.join(' ');
  }


  function pintarEthereum(b, cajas) {
    const A = b.actual, T = b.trimestres, cuerpo = el('div'), etq = (t) => t.q + (t.dias < 80 ? '*' : ''), cv = el('canvas'), crece = A.neto30d > 0;
    cuerpo.append(el('h3', { class: 'red-sec', id: 'quema-red-ethereum' }, 'Ethereum'));
    cuerpo.append(lectura(b.leidoEn, 'Serie diaria desde el ' + b.desde + ' hasta el ' + b.hasta + '.', b.heredado));
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, crece ? 'En los últimos 30 días se crea más ETH del que se quema: la oferta crece' : 'En los últimos 30 días se quema más ETH del que se crea: la oferta baja'),
      el('div', { class: 'sub2' }, cant(A.emision30d, 'ETH') + ' creados y ' + cant(A.quema30d, 'ETH') + ' quemados, neto ' + con(A.neto30d) + cant(Math.abs(A.neto30d), 'ETH') + ' (un ' + con(A.netoAnualPct) + pc(Math.abs(A.netoAnualPct)) + ' al año). El neto a 30 días es ' + (b.regimen.crece ? 'positivo' : 'negativo') + ' desde el ' + b.regimen.desde + '.')));
    const estadoTrim = el('p', { class: 'cs', style: 'margin:0 0 8px' }), filasTrim = T.map((t) => ({ ...t }));
    const tablaTrim = UI.tabla({ pp: 8, buscar: false, csv: 'quema-emision-eth-por-trimestre', rows: filasTrim, orden: [0, -1],
      cols: [{ t: 'Trimestre', v: (r) => etq(r), o: (r) => r.q }, { t: 'Días', v: (r) => n(r.dias), o: (r) => r.dias }, { t: 'Emisión', v: (r) => cant(r.emision, 'ETH'), o: (r) => r.emision, csv: (r) => r.emision }, { t: 'Quema', v: (r) => cant(r.quema, 'ETH'), o: (r) => r.quema, csv: (r) => r.quema },
        { t: 'Neto', v: (r) => con(r.neto) + cant(Math.abs(r.neto), 'ETH'), o: (r) => r.neto, csv: (r) => r.neto }, { t: 'Quema en dólares', v: (r) => usd(r.quemaUsd), o: (r) => r.quemaUsd, csv: (r) => r.quemaUsd }] });
    const mostrarTrim = (q) => { tablaTrim.cambiar(q ? filasTrim.filter((r) => r.q === q) : filasTrim); estadoTrim.replaceChildren(q ? el('span', null, 'Mostrando el trimestre ' + q + '. ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); mostrarTrim(null); } }, 'Ver todos')) : ''); irA(cajaTrim); };
    const cajaTrim = caja({ id: 'quema-ethereum-por-trimestre', t: 'Por trimestre: la serie de la que sale el gráfico' }, el('p', { style: 'margin:0 0 8px' }, 'Fuentes: ', ext(FUENTES.ultraOferta, 'oferta de cada día (ultrasound.money)'), ' y ', ext(FUENTES.llamaEth, 'quema de cada día en dólares (DefiLlama)'), ' dividida por ', ext(FUENTES.precioEth, 'el precio de ese día'), '. Cada trimestre suma sus días. * trimestre incompleto.'), estadoTrim, tablaTrim);
    cajas.eth = cuerpo;
    cuerpo.append(el('div', { class: 'kpis2' },
      kp('ETH que existen', cant(A.oferta, 'ETH'), 'al cierre del ' + A.dia, () => irA(cajaTrim), 'Ver la serie y su fuente'),
      kp('Emisión de 30 días', cant(A.emision30d, 'ETH'), 'lo que crea la red', () => irA(cajaTrim), 'Ver la serie y su fuente'),
      kp('Quema de 30 días', cant(A.quema30d, 'ETH'), 'comisiones destruidas', () => irA(cajaTrim), 'Ver la serie y su fuente'),
      kp('Neto de 30 días', con(A.neto30d) + cant(Math.abs(A.neto30d), 'ETH'), A.neto30d >= 0 ? 'la oferta creció' : 'la oferta bajó', () => irA(cajaTrim), 'Ver la serie y su fuente')));
    cuerpo.append(caja({ id: 'quema-ethereum-por-trimestre-grafico', t: 'Emisión y quema por trimestre (miles de ETH)' }, el('div', { class: 'cs' }, 'Barras: ETH creados (verde) y quemados (rojo). Línea: el neto. Por debajo de cero la oferta baja. Pulsa una barra para ver ese trimestre en la tabla. * trimestre incompleto (menos de 80 días de datos).'), el('div', { class: 'cv', style: 'height:300px' }, cv)));
    C.chartDefaults();
    new Chart(cv, UI.clicable({ data: { labels: T.map(etq), datasets: [
      { type: 'bar', label: 'Emisión', data: T.map((t) => t.emision / 1e3), backgroundColor: C.pal[1], borderRadius: 3 },
      { type: 'bar', label: 'Quema', data: T.map((t) => t.quema / 1e3), backgroundColor: C.pal[3], borderRadius: 3 },
      { type: 'line', label: 'Neto', data: T.map((t) => t.neto / 1e3), borderColor: C.pal[0], backgroundColor: C.pal[0], pointRadius: 2, tension: 0.2 }] },
    options: { responsive: true, maintainAspectRatio: false, scales: { x: { grid: { display: false }, ticks: { maxRotation: 60, autoSkip: true } }, y: { ticks: { callback: (v) => n(v) + ' mil' }, grid: { color: C.css('--line') } } },
      plugins: { tooltip: { callbacks: { label: (c) => ' ' + c.dataset.label + ': ' + n(c.parsed.y, 1) + ' mil ETH' } } } } }, (e) => mostrarTrim(T[e.index].q)));
    cuerpo.append(cajaTrim);
    cuerpo.append(caja({ id: 'quema-ethereum-por-ano', t: 'Por año' }, el('div', { class: 'cs' }, 'El primer año de la serie (desde el 6-ago-2021, cuando empezó la quema) y el actual están incompletos: la columna «Días» dice cuántos hay.'),
      UI.tabla({ pp: 8, buscar: false, rows: b.anios.map((r) => ({ ...r })), orden: [0, -1], csv: 'quema-emision-eth-por-anio',
        cols: [{ t: 'Año', v: (r) => r.y, o: (r) => r.y }, { t: 'Días', v: (r) => n(r.dias), o: (r) => r.dias }, { t: 'Emisión', v: (r) => cant(r.emision, 'ETH'), o: (r) => r.emision }, { t: 'Quema', v: (r) => cant(r.quema, 'ETH'), o: (r) => r.quema },
          { t: 'Neto', v: (r) => con(r.neto) + cant(Math.abs(r.neto), 'ETH'), o: (r) => r.neto, csv: (r) => r.neto }, { t: 'Quema en dólares', v: (r) => usd(r.quemaUsd), o: (r) => r.quemaUsd, csv: (r) => r.quemaUsd }] })));
    // comprobación contra la quema exacta de ultrasound.money
    const filasC = b.contrastes.map((c) => ({ ...c }));
    const c30 = b.contrastes.find((c) => c.id === '30d'), c7 = b.contrastes.find((c) => c.id === '7d'), cd = b.contrastes.find((c) => c.id === '30d-deducida');

    const unidad = (c, x) => (c.ventana ? usd(x) : cant(x, 'ETH'));
    cuerpo.append(caja('Cómo se comprueba', el('p', { style: 'margin:0 0 8px' }, 'La quema de cada día no la da ninguna fuente directamente en ETH: sale de los dólares quemados que cuenta DefiLlama (comisión base y «blobs») divididos por el precio de ese día. Se compara con la quema exacta en ETH que da ultrasound.money en los totales y, para las ventanas, en dólares:'),
      UI.tabla({ pp: 8, buscar: false, rows: filasC, cols: [{ t: 'Comprobación', v: (r) => r.nombre }, { t: 'Nuestro cálculo', v: (r) => unidad(r, r.calculado), o: (r) => r.calculado }, { t: 'Cifra de la comprobación', v: (r) => (r.estimada ? '≈ ' : '') + unidad(r, r.exacto), o: (r) => r.exacto }, { t: 'Diferencia', v: (r) => con(r.difPct) + pc(Math.abs(r.difPct)), o: (r) => r.difPct }] }),
      el('p', { class: 'hint', style: 'margin:8px 0 0' }, textoComprobacion(b))));
    cuerpo.append(el('div', { class: 'ayuda' }, [
      { k: 'Cómo se calcula', v: 'La <b>oferta</b> de cada día (a las 00:00 UTC) la da ultrasound.money. El <b>neto</b> de un día es lo que cambia la oferta de un día al siguiente. La <b>emisión</b> es ese neto más lo que se quemó ese día. Antes de la fusión (15-sep-2022) la emisión incluye la de los mineros; después, la de los validadores. Un día es un día UTC completo: el de la lectura no cuenta.' },
      { k: 'Una limitación de la fuente', v: 'ultrasound.money <b>revisa hacia atrás</b> los puntos de su serie de oferta: al leerla dos veces con 10 minutos de diferencia, 75 puntos cambiaron, hasta unos 1.350 ETH en un solo día. Por eso aquí no se enseña el neto ni la emisión de <b>un solo día</b>: las sumas de 30 días, de trimestres y de años solo dependen de dos puntos (el del principio y el del final) y casi no se mueven.' },
      { k: 'De dónde sale', v: 'Oferta: <a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.ultraOferta + '">ultrasound.money, serie «since_burn»</a>. Quema exacta acumulada: <a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.ultraQuema + '">ultrasound.money, «burn-sums»</a>. Dólares quemados por día: <a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.llamaEth + '">DefiLlama, ingresos de Ethereum</a>. Precio de ETH por día: <a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.precioEth + '">DefiLlama, precios</a>.' }].map((i) => el('div', { class: 'ai' }, el('b', null, i.k + '. '), el('span', { html: i.v })))));
    return cuerpo;
  }

  function pintarSolana(b) {
    const A = b.actual, cuerpo = el('div'), crece = A.neto30d > 0;
    cuerpo.append(el('h3', { class: 'red-sec', id: 'quema-red-solana' }, 'Solana'));
    cuerpo.append(lectura(b.leidoEn, 'Quema de los 30 días cerrados, del ' + b.desde + ' al ' + b.hasta + '.', b.heredado));
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, crece ? 'En los últimos 30 días se crea más SOL del que se quema: la oferta crece' : 'En los últimos 30 días se quema más SOL del que se crea: la oferta baja'),
      el('div', { class: 'sub2' }, cant(A.emision30d, 'SOL') + ' creados (estimación con la tasa de inflación del nodo, ' + pc(A.tasaInflacionPct, 2) + ' al año) y ' + cant(A.quema30d, 'SOL') + ' quemados, neto ' + con(A.neto30d) + cant(Math.abs(A.neto30d), 'SOL') + ' (un ' + con(A.netoAnualPct) + pc(Math.abs(A.netoAnualPct)) + ' al año).')));
    cuerpo.append(el('div', { class: 'kpis2' },
      kp('SOL que existen', cant(A.oferta, 'SOL'), 'oferta total del nodo', null),
      kp('Inflación al año', pc(A.tasaInflacionPct, 2), 'tasa de la época ' + n(A.epoca) + ', del nodo', null),
      kp('Emisión de 30 días', cant(A.emision30d, 'SOL'), 'estimada: oferta × tasa × 30/365', null),
      kp('Quema de 30 días', cant(A.quema30d, 'SOL'), 'comisiones destruidas', null)));
    cuerpo.append(caja('Qué se ve y qué no en Solana', el('p', { style: 'margin:6px 0' }, 'En Solana, DefiLlama cuenta como quemada la mitad de la comisión base de cada transacción, y la red crea moneda nueva según un calendario de inflación que va bajando cada año. La tasa vigente sí la da el nodo público con exactitud, pero no hay una serie pública gratuita de su oferta día a día, así que aquí solo se enseña la foto de los últimos 30 días y no la historia por trimestres.'),
      el('p', { class: 'hint', style: 'margin:6px 0 0' }, 'La emisión es una estimación (la tasa anual del nodo aplicada a la oferta de la lectura), no una suma de pagos real. La quema, en cambio, es la que cuenta DefiLlama cada día en dólares, convertida a SOL con el precio de ese día.')));
    cuerpo.append(el('div', { class: 'ayuda' }, [
      { k: 'De dónde sale', v: 'Oferta y tasa de inflación: el nodo público de Solana (<a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.solDocs + '">getInflationRate</a> y <a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.solSupply + '">getSupply, visible en el explorador</a>). Para comprobar la tasa tú mismo, en una terminal: <code style="word-break:break-all">' + RPC.replace(/</g, '&lt;') + '</code>. Quema: <a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.llamaSol + '">DefiLlama, ingresos de Solana</a>; precio: <a class="lnk" target="_blank" rel="noopener" href="' + FUENTES.precioSol + '">DefiLlama, precios</a>.' }].map((i) => el('div', { class: 'ai' }, el('b', null, i.k + '. '), el('span', { html: i.v })))));
    return cuerpo;
  }

  function pintar(D, TRON) {
    const cuerpo = el('div'), cajas = {};
    const eth = D.redes.find((r) => r.id === 'ethereum'), sol = D.redes.find((r) => r.id === 'solana');
    const filas = [];
    if (TRON) filas.push(filaTron(TRON));
    if (eth) filas.push(filaDe(eth)); if (sol) filas.push(filaDe(sol));
    cuerpo.append(el('details', { class: 'como' }, el('summary', null, 'En pocas palabras: ¿qué es esto y cómo funciona?'),
      el('p', { html: 'Cada red <b>crea moneda nueva</b> (la <b>emisión</b>: lo que paga a quienes la mantienen en marcha) y <b>destruye</b> parte de lo que la gente paga en comisiones (la <b>quema</b>). La diferencia es el <b>neto</b>: si es positivo hay más moneda que antes; si es negativo, menos. Aquí se comparan las redes con el mismo criterio y cada una explica su método y de dónde sale cada cifra. Para otras redes hay que ver primero si existe una fuente pública gratuita fiable.' })));
    cuerpo.append(lectura(D.leidoEn, 'Cada red lleva debajo su propia fecha.', false));
    const grow = filas.filter((f) => f.neto > 0);
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, grow.length === filas.length ? 'En las ' + (filas.length === 3 ? 'tres' : n(filas.length)) + ' redes la oferta crece en los últimos 30 días' : grow.length ? 'La oferta crece en ' + grow.map((f) => f.red).join(' y ') + ' y baja en el resto' : 'La oferta baja en todas las redes en los últimos 30 días'),
      el('div', { class: 'sub2' }, filas.map((f) => f.red + ' ' + con(f.anual) + pc(Math.abs(f.anual), 2) + ' al año').join(' · ') + '.')));
    const tabla = UI.tabla({ pp: 8, buscar: false, rows: filas, orden: [0, 1], csv: 'quema-emision-por-red-30-dias', vacio: 'Sin lecturas.',
      onRow: (r) => { const dest = r.id === 'tron' ? document.getElementById('quema-tron-titulo') : document.getElementById('quema-red-' + r.id); if (dest) irA(dest); },
      cols: [{ t: 'Red', v: (r) => r.red + (r.heredado ? ' (lectura anterior)' : ''), o: (r) => r.red }, { t: 'Existen', v: (r) => cant(r.oferta, r.s), o: (r) => r.oferta, num: true, csv: (r) => r.oferta },
        { t: 'Creadas en 30 días', v: (r) => cant(r.emision, r.s), o: (r) => r.emision, num: true, csv: (r) => r.emision }, { t: 'Quemadas en 30 días', v: (r) => cant(r.quema, r.s), o: (r) => r.quema, num: true, csv: (r) => r.quema },
        { t: 'Neto', v: (r) => con(r.neto) + cant(Math.abs(r.neto), r.s), o: (r) => r.neto, num: true, csv: (r) => r.neto }, { t: 'Neto al año', v: (r) => con(r.anual) + pc(Math.abs(r.anual), 2), o: (r) => r.anual, num: true, csv: (r) => r.anual }] });
    cuerpo.append(caja('Últimos 30 días, red por red', el('div', { class: 'cs' }, 'Pulsa una fila para ver el detalle de esa red más abajo. «Neto al año» es el neto de 30 días llevado a un año, sobre la oferta de cada red: sirve para comparar redes de tamaños muy distintos.' + (eth && eth.contrastes && eth.contrastes.some((c) => c.id === '30d' && Math.abs(c.difPct) > 5) ? ' Aviso: la quema de 30 días de Ethereum tiene una diferencia sin resolver entre dos fuentes (se explica en «Cómo se comprueba», dentro de Ethereum).' : '')), tabla));
    if (eth) cuerpo.append(pintarEthereum(eth, cajas));
    if (sol) cuerpo.append(pintarSolana(sol));
    raiz.replaceChildren(cuerpo);
  }

  document.addEventListener('DOMContentLoaded', () => {
    Promise.all([traer('data/quema-redes.json'), traer('data/quema-trx.json').catch(() => null)]).then(([D, T]) => {
      if (!D || D.version !== 1 || !Array.isArray(D.redes)) throw new Error('formato inesperado');
      pintar(D, T && T.actual ? T : null);
    }).catch((e) => raiz.replaceChildren(el('div', { class: 'res-head warn' }, el('div', { class: 'big' }, 'Todavía no hay datos de otras redes'), el('div', { class: 'sub2' }, 'No se pudo cargar la lectura (' + String(e.message).slice(0, 40) + '). La parte de TRON sigue más abajo.'))));
  });
})();
