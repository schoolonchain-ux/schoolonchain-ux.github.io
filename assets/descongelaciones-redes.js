/* Zona 5 · pestaña «Descongelaciones»: la parte de varias redes. Una tabla con TRON, Ethereum, Cosmos Hub, Avalanche y Solana y, debajo, el detalle de cada una.
   Lee data/descongelaciones-redes.json (lo prepara el PC con servicios públicos sin clave; ver tools/equipoia/descongelaciones-redes/README.md) y data/desbloqueos-trx.json (TRON, que ya existía).
   Cada red dice de cuándo es su lectura y de dónde sale cada cifra. Cada red «sale» de una forma distinta y la tabla lo rotula (cola de salida, fin de bloqueo, enfriamiento):
   no se mezclan como si fueran lo mismo. La parte de TRON con su detalle sigue en herramientas.js. */
(function () {
  const { el, n } = C;
  const raiz = document.getElementById('descongelaciones-redes-raiz');
  if (!raiz) return;
  const fh = (t) => new Date(t).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  const cuando = (h) => (h < 1 ? 'hace menos de 1 hora' : h < 48 ? 'hace ' + n(Math.round(h)) + ' horas' : 'hace ' + n(Math.round(h / 24)) + ' días');
  const cant = (x, s) => (Math.abs(x) >= 1e8 ? n(x / 1e6, 0) + ' M ' + s : Math.abs(x) >= 1e6 ? n(x / 1e6, 2) + ' M ' + s : n(Math.round(x)) + ' ' + s);
  const usd = (x) => (x == null ? '—' : Math.abs(x) >= 1e9 ? n(x / 1e9, 2) + ' mil M $' : Math.abs(x) >= 1e6 ? n(x / 1e6, 1) + ' M $' : n(Math.round(x)) + ' $');
  const pc = (x, d = 2) => n(x, d) + ' %';
  const ext = (href, texto) => el('a', { class: 'lnk', href, target: '_blank', rel: 'noopener', title: 'Se abre en otra pestaña' }, texto);
  const caja = (titulo, ...k) => el('div', { class: 'card', style: 'margin:12px 0' }, titulo ? el('h3', null, titulo) : null, ...k);
  const irA = (nodo) => { if (!nodo) return; nodo.scrollIntoView({ behavior: 'smooth', block: 'start' }); nodo.classList.add('flash'); setTimeout(() => nodo.classList.remove('flash'), 1800); };
  const kp = (l, v, s, accion, pista) => { const t = el('div', { class: 'kpi' + (accion ? ' clk' : ''), role: accion ? 'button' : null, tabindex: accion ? '0' : null }, el('div', { class: 'kl' }, l), el('div', { class: 'kv' }, v), el('div', { class: 'kn' }, s), accion ? el('div', { class: 'ko' }, (pista || 'Ver de dónde sale') + ' →') : null); if (accion) { t.addEventListener('click', accion); t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); accion(); } }); } return t; };
  const traer = (u) => fetch(u + '?v=' + Math.floor(Date.now() / 600000), { signal: AbortSignal.timeout(15000) }).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  const lectura = (iso, extra, heredado) => { const h = (Date.now() - Date.parse(iso)) / 3600000; return el('div', { class: 'res-head ' + (h > 14 || heredado ? 'warn' : '') }, el('div', { class: 'sub2' }, el('b', null, 'Lectura del ' + fh(Date.parse(iso))), ' (' + cuando(h) + '). ' + (heredado ? 'Esta red no se pudo leer en la última pasada: se enseña su lectura anterior. ' : '') + (extra || ''))); };
  const TIPOS = { cola: 'Cola de salida', bloqueo: 'Fin de bloqueo fijo', enfriamiento: 'En enfriamiento' };
  const curl = (s) => el('code', { style: 'word-break:break-all;display:block;margin:4px 0' }, s);
  const FUENTES = {
    ethA: 'https://ethereum-beacon-api.publicnode.com/eth/v1/beacon/states/head/validators?status=active_exiting', ethB: 'https://lodestar-mainnet.chainsafe.io/eth/v1/beacon/states/head/validators?status=active_exiting',
    ethPos: 'https://ethereum-beacon-api.publicnode.com/eth/v1/beacon/states/head/validators?status=withdrawal_possible', ethDoc: 'https://ethereum.github.io/beacon-APIs/#/Beacon/getStateValidators', ethStaking: 'https://ultrasound.money/api/v2/fees/supply-parts',
    cosPool: 'https://cosmos-rest.publicnode.com/cosmos/staking/v1beta1/pool', cosVal: 'https://cosmos-rest.publicnode.com/cosmos/staking/v1beta1/validators?pagination.limit=1000', cosPar: 'https://cosmos-rest.publicnode.com/cosmos/staking/v1beta1/params',
    solDoc: 'https://solana.com/docs/rpc/http/getaccountinfo', precios: 'https://coins.llama.fi/prices/current/coingecko:ethereum,coingecko:avalanche-2,coingecko:cosmos,coingecko:solana,coingecko:tron',
  };
  const RPC_AVAX = 'curl -s -X POST https://avalanche-p-chain-rpc.publicnode.com -H "content-type: application/json" -d \'{"jsonrpc":"2.0","id":1,"method":"platform.getCurrentValidators","params":{}}\'';
  const RPC_SOL = 'curl -s https://api.mainnet-beta.solana.com -X POST -H "content-type: application/json" -d \'{"jsonrpc":"2.0","id":1,"method":"getAccountInfo","params":["SysvarStakeHistory1111111111111111111111111",{"encoding":"jsonParsed"}]}\'';

  // ---------- TRON (de su fichero de siempre) pasado al mismo formato que las demás ----------
  function bloqueTron(T, precio) {
    const diaLect = new Date(Date.parse(T.leidoEn)).toISOString().slice(0, 10), cal = (T.calendario && T.calendario.porFecha) || [];
    const fin = (k) => new Date(Date.parse(diaLect + 'T00:00:00Z') + k * 86400000).toISOString().slice(0, 10);
    const vent = (k) => { const v = cal.filter((c) => c.dia >= diaLect && c.dia < fin(k)); return { cantidad: v.reduce((s, c) => s + c.trx, 0), entradas: v.reduce((s, c) => s + c.cuentas, 0) }; };
    const stake = T.tendencia && T.tendencia.stakeTrx, tot = T.total && T.total.fechadoTrx, ya = T.calendario && T.calendario.yaDisponible ? T.calendario.yaDisponible.trx : 0;
    if (!(stake > 0) || !(tot >= 0) || !(ya >= 0) || ya > tot) return null;
    const espera = tot - ya;   // igual que en las demás redes: «saliendo» es lo que aún espera; lo que ya está libre sin retirar va aparte
    return { id: 'tron', nombre: 'TRON', simbolo: 'TRX', tipo: 'cola', leidoEn: T.leidoEn, precioUsd: precio || null, enStaking: stake, saliendo: { cantidad: espera, entradas: null, unidad: 'cuentas', pctStaking: (espera / stake) * 100 }, yaLibres: T.calendario && T.calendario.yaDisponible ? { cantidad: T.calendario.yaDisponible.trx, entradas: T.calendario.yaDisponible.cuentas } : null, ventanas: { d7: vent(7), d14: vent(14), d30: vent(30) }, propia: true };
  }

  // ---------- tabla de arriba ----------
  function tablaComparacion(bloques) {
    const filas = bloques.map((b) => ({ id: b.id, red: b.nombre + (b.heredado ? ' (lectura anterior)' : ''), s: b.simbolo, tipo: TIPOS[b.tipo], staking: b.enStaking, cola: b.saliendo ? b.saliendo.cantidad : null, pct: b.saliendo ? b.saliendo.pctStaking : null, libres: b.yaLibres ? b.yaLibres.cantidad : null, d7: b.ventanas ? b.ventanas.d7.cantidad : null, d14: b.ventanas ? b.ventanas.d14.cantidad : null, valor: b.saliendo && b.precioUsd ? b.saliendo.cantidad * b.precioUsd : null }));   // ya libres: sin retirar
    const v = (x, s) => (x == null ? '—' : cant(x, s));
    return UI.tabla({ pp: 8, buscar: false, rows: filas, orden: [4, -1], csv: 'descongelaciones-por-red', vacio: 'Sin lecturas.',
      onRow: (r) => irA(r.id === 'tron' ? document.getElementById('desbloqueos-tron-titulo') : document.getElementById('desbloqueos-red-' + r.id)),
      cols: [{ t: 'Red', v: (r) => el('span', null, el('b', null, r.red), el('div', { class: 'cs', style: 'margin:0;white-space:nowrap' }, r.tipo)), o: (r) => r.red, csv: (r) => r.red + ' (' + r.tipo + ')' }, { t: 'En staking', v: (r) => cant(r.staking, r.s), o: (r) => r.staking, num: true, csv: (r) => r.staking },
        { t: 'Saliendo', v: (r) => v(r.cola, r.s), o: (r) => r.cola || 0, num: true, csv: (r) => r.cola }, { t: '% del staking', v: (r) => (r.pct == null ? '—' : pc(r.pct)), o: (r) => r.pct || 0, num: true, csv: (r) => r.pct },
        { t: 'Valor', v: (r) => usd(r.valor), o: (r) => r.valor || 0, num: true, csv: (r) => r.valor }, { t: 'Ya libres', v: (r) => v(r.libres, r.s), o: (r) => r.libres || 0, num: true, csv: (r) => r.libres }, { t: 'En 7 días', v: (r) => v(r.d7, r.s), o: (r) => r.d7 || 0, num: true, csv: (r) => r.d7 }, { t: 'En 14 días', v: (r) => v(r.d14, r.s), o: (r) => r.d14 || 0, num: true, csv: (r) => r.d14 }] });
  }

  // ---------- calendario con gráfico y tabla (Ethereum, Cosmos Hub, Avalanche) ----------
  function calendario(b, cajaFuentes) {
    const cal = b.calendario.slice(), fil = cal.map((c) => ({ ...c }));
    if (b.masTarde) fil.push({ dia: 'desde ' + b.masTarde.desde, cantidad: b.masTarde.cantidad, entradas: b.masTarde.entradas, resto: true });
    const etq = b.tipo === 'bloqueo' ? 'Termina el bloqueo' : (b.id === 'ethereum' ? 'Puede retirar desde' : 'Queda libre');
    const cv = el('canvas'), estado = el('p', { class: 'cs', style: 'margin:0 0 8px' });
    const tabla = UI.tabla({ pp: 10, buscar: false, rows: fil, orden: [0, 1], csv: 'descongelaciones-' + b.id, cols: [{ t: etq, v: (r) => r.dia, o: (r) => r.dia }, { t: b.simbolo, v: (r) => cant(r.cantidad, b.simbolo), o: (r) => r.cantidad, num: true, csv: (r) => r.cantidad }, { t: 'Entradas', v: (r) => n(r.entradas), o: (r) => r.entradas, num: true }, { t: 'Valor', v: (r) => usd(b.precioUsd ? r.cantidad * b.precioUsd : null), o: (r) => r.cantidad, num: true }] });
    const mostrar = (d) => { tabla.cambiar(d ? fil.filter((r) => r.dia === d) : fil); estado.replaceChildren(d ? el('span', null, 'Mostrando el día ' + d + '. ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); mostrar(null); } }, 'Ver todos')) : ''); irA(cajaTabla); };
    const cajaTabla = caja('Por fecha: la serie de la que sale el gráfico', el('p', { style: 'margin:0 0 8px' }, 'Cada día suma lo que se libera ese día (UTC), leído en la fecha de la lectura. Fuentes: ', cajaFuentes), estado, tabla);
    const grafico = caja('Cuánto se libera cada día (' + b.simbolo + ')', el('div', { class: 'cs' }, 'Cada barra es un día UTC. Pulsa una barra para ver ese día en la tabla.'), el('div', { class: 'cv', style: 'height:280px' }, cv));
    C.chartDefaults();
    new Chart(cv, UI.clicable({ type: 'bar', data: { labels: fil.map((r) => (r.resto ? 'más tarde' : r.dia.slice(5))), datasets: [{ label: b.simbolo, data: fil.map((r) => r.cantidad), backgroundColor: fil.map((r) => (r.resto ? C.pal[2] : C.pal[1])), borderRadius: 3 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { title: (it) => fil[it[0].dataIndex].dia, label: (c) => ' ' + cant(c.parsed.y, b.simbolo) + (b.precioUsd ? ' · ' + usd(c.parsed.y * b.precioUsd) : '') + ' · ' + n(fil[c.dataIndex].entradas) + ' entradas' } } }, scales: { x: { grid: { display: false }, ticks: { maxRotation: 70, autoSkip: true, maxTicksLimit: 30 } }, y: { ticks: { callback: (v) => cant(v, '') }, grid: { color: C.css('--line') } } } } }, (e) => mostrar(fil[e.index].dia)));
    return [grafico, cajaTabla];
  }
  function titulares(b, cajaT) {
    if (!b.principales || !b.principales.length) return null;
    return caja('Quién está saliendo: los 10 mayores', el('div', { class: 'cs' }, b.id === 'ethereum' ? 'Se agrupan los validadores por la dirección donde recibirán el dinero. Una misma entidad puede usar varias direcciones.' : 'Direcciones con más moneda en desvinculación.'),
      UI.tabla({ pp: 10, buscar: false, rows: b.principales.map((r) => ({ ...r })), csv: 'descongelaciones-' + b.id + '-principales', cols: [{ t: 'Dirección', v: (r) => (r.url ? el('a', { class: 'lnk', href: r.url, target: '_blank', rel: 'noopener', title: 'Se abre en otra pestaña' }, r.id) : r.id), o: (r) => r.id, csv: (r) => r.id }, { t: b.simbolo, v: (r) => cant(r.cantidad, b.simbolo), o: (r) => r.cantidad, num: true, csv: (r) => r.cantidad }, { t: 'Entradas', v: (r) => n(r.entradas), o: (r) => r.entradas, num: true }, { t: '% de lo que sale', v: (r) => pc((r.cantidad / b.saliendo.cantidad) * 100, 1), o: (r) => r.cantidad, num: true }] }));
  }
  const ayuda = (items) => el('div', { class: 'ayuda' }, items.map((i) => el('div', { class: 'ai' }, i.k ? el('b', null, i.k + '. ') : null, i.n ? i.n : el('span', { html: i.v }))));

  function pintarEthereum(b) {
    const S = b.saliendo, cuerpo = el('div'), cal = b.calendario, cajasCal = calendario(b, el('span', null, ext(FUENTES.ethA, 'nodo público de Ethereum (validadores con salida pedida)'), ' · ', ext(FUENTES.ethB, 'segundo nodo, independiente'), ' · ', ext(FUENTES.ethStaking, 'total en staking (ultrasound.money)'), '.'));
    cuerpo.append(el('h3', { class: 'red-sec', id: 'desbloqueos-red-ethereum' }, 'Ethereum'), lectura(b.leidoEn, 'Los datos de la cola son los de ese momento.', b.heredado));
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, cant(S.cantidad, 'ETH') + ' han pedido salir del staking'), el('div', { class: 'sub2' }, 'Son ' + n(S.entradas) + ' validadores' + (b.precioUsd ? ', unos ' + usd(S.cantidad * b.precioUsd) : '') + ', el ' + pc(S.pctStaking, 1) + ' de los ' + cant(b.enStaking, 'ETH') + ' que hay en staking. Quedan en condiciones de retirar entre el ' + (cal[0] ? cal[0].dia : '—') + ' y el ' + (cal.length ? cal[cal.length - 1].dia : '—') + '. Una salida pedida no se puede cancelar.')));
    cuerpo.append(el('div', { class: 'kpis2' }, kp('En cola de salida', cant(S.cantidad, 'ETH'), n(S.entradas) + ' validadores', () => irA(cajasCal[1]), 'Ver el calendario y su fuente'), kp('Valor', usd(b.precioUsd ? S.cantidad * b.precioUsd : null), 'a ' + (b.precioUsd ? n(b.precioUsd, 0) + ' $ por ETH' : 'precio no leído'), null),
      kp('Libre en 7 días', cant(b.ventanas.d7.cantidad, 'ETH'), n(b.ventanas.d7.entradas) + ' validadores', () => irA(cajasCal[1]), 'Ver el calendario y su fuente'), kp('Ya pueden retirar', cant(b.yaLibres.cantidad, 'ETH'), n(b.yaLibres.entradas) + ' validadores pendientes del barrido', () => irA(cajasCal[1]), 'Ver de dónde sale')));
    cuerpo.append(...cajasCal);
    const t = titulares(b); if (t) cuerpo.append(t);
    const c = b.contraste;
    cuerpo.append(ayuda([
      { k: 'Cómo se lee', v: 'Cuando un validador pide salir, la red le asigna una fecha en la que podrá retirar su saldo (el día de la tabla). Después el dinero lo paga el <b>barrido automático</b> de la red, por turnos, así que el cobro real puede llegar unos días más tarde. «Ya pueden retirar» son los que han pasado esa fecha y aún tienen saldo.' },
      { n: el('span', null, el('b', null, 'Comprobación. '), c ? 'Se ha leído la cola en dos nodos independientes: ' + n(c.nodoA.cuentas) + ' validadores y ' + cant(c.nodoA.eth, 'ETH') + ' en el primero, ' + n(c.nodoB.cuentas) + ' y ' + cant(c.nodoB.eth, 'ETH') + ' en el segundo (diferencia ' + pc(Math.abs(c.difPct), 2) + '). Si pasa del 1 % la lectura no se publica.' : 'Esta lectura no se pudo contrastar con un segundo nodo.') },
      { n: el('span', null, el('b', null, 'Para comprobarlo tú. '), 'La lista cruda (unos 30 MB): ', ext(FUENTES.ethA, 'validadores con salida pedida'), ' y ', ext(FUENTES.ethPos, 'los que ya pueden retirar'), '. Cada validador trae su «withdrawable_epoch» (la época en que puede retirar: se convierte en fecha con ' + 'inicio de la cadena + época × 384 segundos). ', ext(FUENTES.ethDoc, 'Qué significa cada campo'), '.') }]));
    return cuerpo;
  }

  function pintarCosmos(b) {
    const S = b.saliendo, cuerpo = el('div'), cal = b.calendario, cajasCal = calendario(b, el('span', null, ext(FUENTES.cosVal, 'lista de validadores'), ' y la lista de desvinculaciones de cada uno (ver «Para comprobarlo tú») · ', ext(FUENTES.cosPool, 'total en staking'), '.'));
    cuerpo.append(el('h3', { class: 'red-sec', id: 'desbloqueos-red-cosmos' }, 'Cosmos Hub'), lectura(b.leidoEn, null, b.heredado));
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, cant(S.cantidad, 'ATOM') + ' en desvinculación'), el('div', { class: 'sub2' }, n(S.entradas) + ' entradas' + (b.precioUsd ? ', unos ' + usd(S.cantidad * b.precioUsd) : '') + ', el ' + pc(S.pctStaking, 1) + ' de los ' + cant(b.enStaking, 'ATOM') + ' en staking. ' + b.plazo)));
    cuerpo.append(el('div', { class: 'kpis2' }, kp('En desvinculación', cant(S.cantidad, 'ATOM'), n(S.entradas) + ' entradas', () => irA(cajasCal[1]), 'Ver el calendario y su fuente'), kp('Valor', usd(b.precioUsd ? S.cantidad * b.precioUsd : null), b.precioUsd ? 'a ' + n(b.precioUsd, 3) + ' $ por ATOM' : 'precio no leído', null),
      kp('Libre en 7 días', cant(b.ventanas.d7.cantidad, 'ATOM'), n(b.ventanas.d7.entradas) + ' entradas', () => irA(cajasCal[1]), 'Ver el calendario y su fuente'), kp('Libre en 14 días', cant(b.ventanas.d14.cantidad, 'ATOM'), n(b.ventanas.d14.entradas) + ' entradas', () => irA(cajasCal[1]), 'Ver el calendario y su fuente')));
    cuerpo.append(...cajasCal);
    const t = titulares(b); if (t) cuerpo.append(t);
    cuerpo.append(ayuda([{ k: 'Cómo se lee', v: 'Quien retira su stake en Cosmos Hub espera un plazo fijo antes de poder usarlo (en la lectura, ' + (b.plazo.match(/\d+ días/) || ['el de la red'])[0] + '); mientras tanto no cobra recompensas. Se suman todas las desvinculaciones de todos los validadores (los activos y los que no) y cada una cuenta en su fecha de fin.' },
      { n: el('span', null, el('b', null, 'Para comprobarlo tú. '), 'Plazo de la red: ', ext(FUENTES.cosPar, 'parámetros'), '. Desvinculaciones de un validador (cambia la dirección «cosmosvaloper…» por la de cada uno de ', ext(FUENTES.cosVal, 'esta lista'), '):', curl('curl -s "https://cosmos-rest.publicnode.com/cosmos/staking/v1beta1/validators/cosmosvaloper…/unbonding_delegations?pagination.limit=500"')) }]));
    return cuerpo;
  }

  function pintarAvalanche(b) {
    const cuerpo = el('div'), D = b.detalle, cajasCal = calendario(b, el('span', null, 'la lista de validadores del nodo público y, para cada validador con delegadores, la lista de sus delegaciones (ver «Para comprobarlo tú»).'));
    const sig = b.calendario.slice(0, 7);
    cuerpo.append(el('h3', { class: 'red-sec', id: 'desbloqueos-red-avalanche' }, 'Avalanche'), lectura(b.leidoEn, null, b.heredado));
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, cant(b.ventanas.d7.cantidad, 'AVAX') + ' terminan su bloqueo en los próximos 7 días'), el('div', { class: 'sub2' }, n(b.ventanas.d7.entradas) + ' bloqueos' + (b.precioUsd ? ', unos ' + usd(b.ventanas.d7.cantidad * b.precioUsd) : '') + ', el ' + pc((b.ventanas.d7.cantidad / b.enStaking) * 100, 1) + ' de los ' + cant(b.enStaking, 'AVAX') + ' en staking. ' + b.plazo)));
    cuerpo.append(el('div', { class: 'kpis2' }, kp('Libre en 7 días', cant(b.ventanas.d7.cantidad, 'AVAX'), n(b.ventanas.d7.entradas) + ' bloqueos', () => irA(cajasCal[1]), 'Ver el calendario y su fuente'), kp('Libre en 30 días', cant(b.ventanas.d30.cantidad, 'AVAX'), n(b.ventanas.d30.entradas) + ' bloqueos', () => irA(cajasCal[1]), 'Ver el calendario y su fuente'),
      kp('En staking', cant(b.enStaking, 'AVAX'), cant(D.propio, 'AVAX') + ' de validadores y ' + cant(D.delegado, 'AVAX') + ' delegados', null), kp('Validadores', n(D.validadores), 'en la red principal', null)));
    cuerpo.append(...cajasCal);
    cuerpo.append(ayuda([{ k: 'Cómo se lee', v: 'En Avalanche no hay cola: el stake queda bloqueado por un tiempo que se fija al empezar (en los validadores de esta lectura, de ' + n(D.duracionMinDias, 0) + ' a ' + n(D.duracionMaxDias, 0) + ' días) y, al acabar, queda libre. Lo que ves es el <b>fin de cada bloqueo</b>, no una salida confirmada: muchos validadores y delegadores lo renuevan o lo vuelven a delegar. Por eso aquí no se habla de «saliendo» y la tabla de arriba lo deja en blanco.' },
      { n: el('span', null, el('b', null, 'Para comprobarlo tú. '), 'Lista de validadores (cada uno con su «endTime», en segundos desde 1970, y su peso en nAVAX, es decir, AVAX × 1.000.000.000):', curl(RPC_AVAX), 'Para ver las delegaciones de un validador se añade «"params":{"nodeIDs":["NodeID-…"]}».') }]));
    return cuerpo;
  }

  function pintarSolana(b) {
    const S = b.saliendo, cuerpo = el('div'), H = b.historia, cv = el('canvas');
    cuerpo.append(el('h3', { class: 'red-sec', id: 'desbloqueos-red-solana' }, 'Solana'), lectura(b.leidoEn, 'Última época cerrada: ' + n(S.epoca) + '.', b.heredado));
    cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, cant(S.cantidad, 'SOL') + ' en enfriamiento'), el('div', { class: 'sub2' }, 'El ' + pc(S.pctStaking, 2) + ' de los ' + cant(b.enStaking, 'SOL') + ' en staking' + (b.precioUsd ? ', unos ' + usd(S.cantidad * b.precioUsd) : '') + '. ' + b.plazo)));
    cuerpo.append(el('div', { class: 'kpis2' }, kp('En enfriamiento', cant(S.cantidad, 'SOL'), 'época ' + n(S.epoca), null), kp('% del staking', pc(S.pctStaking, 2), 'de lo que hay en staking', null), kp('Activándose', cant(H[H.length - 1].activando, 'SOL'), 'stake que entra, en esa época', null), kp('Una época dura', n(b.duracionEpocaH, 1) + ' h', 'medido en las últimas 10', null)));
    cuerpo.append(caja('Stake en enfriamiento por época (millones de SOL)', el('div', { class: 'cs' }, 'Cada barra es una época (cerca de ' + n(b.duracionEpocaH, 0) + ' horas). Las fechas son aproximadas. Verde: se enfría (sale). Línea: se está activando (entra).'), el('div', { class: 'cv', style: 'height:260px' }, cv)));
    C.chartDefaults();
    new Chart(cv, { data: { labels: H.map((h) => h.fecha.slice(5)), datasets: [{ type: 'bar', label: 'En enfriamiento', data: H.map((h) => h.desactivando / 1e6), backgroundColor: C.pal[1], borderRadius: 3 }, { type: 'line', label: 'Activándose', data: H.map((h) => h.activando / 1e6), borderColor: C.pal[0], backgroundColor: C.pal[0], pointRadius: 0, tension: 0.2 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { tooltip: { callbacks: { title: (it) => 'Época ' + H[it[0].dataIndex].epoca + ' · ' + H[it[0].dataIndex].fecha + ' (aprox.)', label: (c) => ' ' + c.dataset.label + ': ' + n(c.parsed.y, 2) + ' M SOL' } } }, scales: { x: { grid: { display: false }, ticks: { autoSkip: true, maxTicksLimit: 20 } }, y: { ticks: { callback: (v) => n(v, 1) + ' M' }, grid: { color: C.css('--line') } } } } });
    cuerpo.append(caja('Las 60 últimas épocas, en tabla', UI.tabla({ pp: 10, buscar: false, rows: H.slice().reverse(), csv: 'descongelaciones-solana-epocas', cols: [{ t: 'Época', v: (r) => n(r.epoca), o: (r) => r.epoca }, { t: 'Fecha aprox.', v: (r) => r.fecha, o: (r) => r.fecha }, { t: 'En enfriamiento (SOL)', v: (r) => cant(r.desactivando, 'SOL'), o: (r) => r.desactivando, num: true, csv: (r) => r.desactivando }, { t: 'Activándose (SOL)', v: (r) => cant(r.activando, 'SOL'), o: (r) => r.activando, num: true, csv: (r) => r.activando }, { t: 'En staking (SOL)', v: (r) => cant(r.efectivo, 'SOL'), o: (r) => r.efectivo, num: true, csv: (r) => r.efectivo }] })));
    cuerpo.append(ayuda([{ k: 'Qué se ve y qué no', v: 'Solana solo publica, por época, los totales de stake que se activa, que se enfría y que está activo; <b>no hay una lista barata por cuenta</b>, así que aquí no se puede decir quién sale ni dar un calendario por días como en las otras redes. Los 60 puntos de la tabla salen de ese historial.' },
      { n: el('span', null, el('b', null, 'Para comprobarlo tú. '), 'El historial de stake de la red (cada cantidad en lamports: 1 SOL = 1.000.000.000 lamports). ', ext(FUENTES.solDoc, 'Qué hace getAccountInfo'), ':', curl(RPC_SOL)) }]));
    return cuerpo;
  }

  function pintar(D, TRON) {
    const cuerpo = el('div'), bl = {}; for (const r of D.redes) bl[r.id] = r;
    const bt = TRON ? bloqueTron(TRON, D.precios && D.precios.tron) : null;
    const orden = [bt, bl.ethereum, bl.cosmos, bl.avalanche, bl.solana].filter(Boolean);
    cuerpo.append(el('details', { class: 'como' }, el('summary', null, 'En pocas palabras: ¿qué es esto y cómo funciona?'),
      el('p', { html: 'Quien pone su moneda a trabajar en una red (<b>staking</b>) no puede usarla hasta que la saca, y sacarla tarda. Esa espera es lo que se mide aquí: <b>cuánta moneda está saliendo y cuándo queda libre</b>. Ojo: cada red lo hace a su manera. En unas hay una <b>cola</b> de salidas (Ethereum, Cosmos Hub, TRON), en otras cada bloqueo tiene una <b>fecha de fin</b> fijada de antemano (Avalanche) y en Solana solo se ve el total que se está <b>enfriando</b>. La tabla lo rotula red por red y no las mezcla como si fueran lo mismo.' })));
    cuerpo.append(lectura(D.leidoEn, 'Cada red lleva debajo su propia fecha.', false));
    const cola = orden.filter((b) => b.saliendo && b.precioUsd).map((b) => ({ red: b.nombre, v: b.saliendo.cantidad * b.precioUsd }));
    if (cola.length) { const tot = cola.reduce((s, x) => s + x.v, 0), m = cola.slice().sort((a, b) => b.v - a.v)[0]; cuerpo.append(el('div', { class: 'res-head' }, el('div', { class: 'big' }, 'Hay unos ' + usd(tot) + ' esperando salir del staking en ' + n(cola.length) + ' redes'), el('div', { class: 'sub2' }, m.red + ' concentra el ' + pc((m.v / tot) * 100, 0) + '. ' + cola.map((x) => x.red + ' ' + usd(x.v)).join(' · ') + '. Es lo que aún espera: no incluye lo que ya está libre sin retirar ni Avalanche (no tiene cola de salida).'))); }
    cuerpo.append(caja('Red por red', el('div', { class: 'cs' }, 'Pulsa una fila para ver el detalle de esa red más abajo. «Saliendo» es lo que todavía espera; «Ya libres» es lo que ya pasó su fecha y sigue sin cobrarse; «En 7 / 14 días», lo que queda libre en ese plazo. «Valor» multiplica por el precio leído a la vez que los datos (' + (D.precios ? fh(D.precios.leidoEn) : 'sin precio') + '; ', ext(FUENTES.precios, 'de dónde sale el precio'), '). En Avalanche, «En 7 / 14 días» es el fin de los bloqueos, no una salida segura; en Solana no hay fechas.'), tablaComparacion(orden)));
    if (bl.ethereum) cuerpo.append(pintarEthereum(bl.ethereum));
    if (bl.cosmos) cuerpo.append(pintarCosmos(bl.cosmos));
    if (bl.avalanche) cuerpo.append(pintarAvalanche(bl.avalanche));
    if (bl.solana) cuerpo.append(pintarSolana(bl.solana));
    raiz.replaceChildren(cuerpo);
  }

  document.addEventListener('DOMContentLoaded', () => {
    Promise.all([traer('data/descongelaciones-redes.json'), traer('data/desbloqueos-trx.json').catch(() => null)]).then(([D, T]) => {
      if (!D || D.version !== 1 || !Array.isArray(D.redes)) throw new Error('formato inesperado');
      pintar(D, T && T.calendario ? T : null);
    }).catch((e) => raiz.replaceChildren(el('div', { class: 'res-head warn' }, el('div', { class: 'big' }, 'Todavía no hay datos de otras redes'), el('div', { class: 'sub2' }, 'No se pudo cargar la lectura (' + String(e.message).slice(0, 40) + '). La parte de TRON sigue más abajo.'))));
  });
})();
