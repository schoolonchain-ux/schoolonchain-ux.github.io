'use strict';
// LECTOR de «Cuánto cuesta vender» para las redes distintas de TRON (Ethereum, Base, Arbitrum, BNB Chain y Solana).
// Uso: node liquidez-redes.cjs <salida.json>
// Para cada moneda de redes.json pide, para 13 importes (de 100 $ a 10 M$), cuánto devolvería venderla por la moneda estable de la red a dos agregadores públicos independientes
// (ParaSwap y KyberSwap en las redes EVM; Jupiter en Solana, el único agregador libre que cubre Solana) y se queda con la mejor cotización de cada importe, anotando también la otra.
// El importe se valora al precio de referencia de DefiLlama. Solo lectura de servicios públicos sin clave: no envía transacciones. NO decide si algo se publica (eso lo hace decidir.cjs).
// Cada fuente va a su ritmo (con pausa entre peticiones y, en KyberSwap, dos consultas a la vez porque a veces tarda 3-9 s en contestar); las fuentes entre sí, en paralelo.
// Si una fuente falla 8 veces seguidas o se pasa de su tiempo (KyberSwap 10 min, las demás 12), el resto de sus importes queda «sin leer» (no como «no cabe»): la lectura cuenta,
// por red y fuente, cuántas consultas respondieron (campo «lecturas») y decidir.cjs decide si basta con la otra fuente.
// Poda: si una fuente dice que un importe de 10.000 $ o más no se puede vender (pérdida de más del 90 %, ruta inexistente o por encima de su máximo), a esa fuente no se le preguntan los
// importes mayores de esa moneda (se anotan como «sin ruta», inferidos): vender más no puede salir mejor, y con las monedas sin mercado ahorra mucho tiempo.
const fs = require('fs'); const path = require('path');
const URLS = require('./urls.js'), F = require('./fuentes.cjs'), C = require('./curvas.cjs');

const FALLOS_SEGUIDOS = 8;
const MIN_POR_FUENTE = Number(process.env.LIQR_MINUTOS || 12);
const MIN_FUENTE = { KyberSwap: Number(process.env.LIQR_MINUTOS_KYBER || 12) };   // el resto usa MIN_POR_FUENTE
const CONCURRENCIA = { KyberSwap: 2 };   // consultas a la vez por carril (por defecto 1); la pausa entre peticiones es común a toda la fuente
const CARRILES = { KyberSwap: true };   // una cola por red, todas a la vez (así una red lenta no corta ni retrasa a las demás)
const PODA_DESDE_USD = 10000;
const PAUSA_MS = { ParaSwap: 450, KyberSwap: 600, Jupiter: 550, DefiLlama: 300 };
const INTENTOS = { KyberSwap: 8 };

// pedir = { ParaSwap, KyberSwap, Jupiter, DefiLlama }: una función async (url) → {status, json, texto} por servicio (en las pruebas son de mentira).
async function leer(cfg, pedir, opciones = {}) {
  const { ahora = Date.now, minPorFuente = MIN_POR_FUENTE, log = () => {} } = opciones;
  const t0 = ahora(), generado = new Date(t0).toISOString();
  const estado = {}, trabajos = {};
  for (const red of cfg.redes) {
    const e = { errores: [], precios: null, matriz: {} }; estado[red.id] = e;
    try { e.precios = await F.leerPrecios(pedir.DefiLlama, red); } catch (err) { e.errores.push('precios de referencia: ' + err.message); continue; }
    for (const tok of red.tokens) {
      const info = e.precios.get(tok.direccion.toLowerCase());
      if (!info) { e.errores.push('sin precio de referencia para ' + tok.simbolo); continue; }
      e.matriz[tok.simbolo] = {};
      for (const usd of cfg.tamanosUsd) {
        const bruto = C.brutoDe(usd, info.precio, info.decimales), slot = { bruto, resultados: {} }; e.matriz[tok.simbolo][usd] = slot;
        for (const f of red.fuentes) (trabajos[f] = trabajos[f] || []).push({ red, tok: { direccion: tok.direccion, decimales: info.decimales }, usd, bruto, slot });
      }
    }
  }
  async function correr(f, lista) {
    const minutos = (opciones.minPorFuente != null ? minPorFuente : (MIN_FUENTE[f] || minPorFuente));
    let enviadas = 0, podadas = 0; const sinRutaDesde = new Map();   // moneda → menor importe sin ruta
    // Una fuente lenta o cargada en UNA red (KyberSwap en Ethereum) no debe retrasar ni cortar las demás: cada red va por su propio carril, a la vez, con su propio tope de tiempo y su propia cuenta de fallos seguidos.
    // La pausa entre peticiones es común a todos los carriles de la fuente (la reserva de turno de fuentes.cjs), así que el ritmo total no sube.
    const carriles = new Map();
    for (const j of lista) { const k = CARRILES[f] ? j.red.id : ''; if (!carriles.has(k)) carriles.set(k, []); carriles.get(k).push(j); }
    const caidasTxt = [];
    async function carril(k, jobs) {
      let seguidos = 0, siguiente = 0, caida = null; const limite = ahora() + minutos * 60000;
      async function trabajador() {
        while (siguiente < jobs.length) {
          const j = jobs[siguiente++];
          if (!caida && ahora() > limite) caida = 'se agotaron los ' + minutos + ' minutos';
          if (caida) { j.slot.resultados[f] = { estado: 'error', motivo: 'fuente caída: ' + caida }; continue; }
          const clave = j.red.id + ':' + j.tok.direccion.toLowerCase();
          if (sinRutaDesde.has(clave) && j.usd > sinRutaDesde.get(clave)) { j.slot.resultados[f] = { estado: 'sinruta', motivo: 'inferido: con ' + sinRutaDesde.get(clave) + ' $ ya no había ruta', inferido: true }; podadas++; continue; }
          enviadas++;
          const resp = await pedir[f](URLS.FUENTES[f](j.red, j.tok, j.bruto), { intentos: INTENTOS[f] });
          const r = F.LECTORES[f](resp, j.red); j.slot.resultados[f] = r;
          if (r.estado === 'error') { seguidos++; if (seguidos >= FALLOS_SEGUIDOS) caida = r.motivo; } else seguidos = 0;
          if (r.estado === 'sinruta' && j.usd >= PODA_DESDE_USD) sinRutaDesde.set(clave, Math.min(sinRutaDesde.has(clave) ? sinRutaDesde.get(clave) : Infinity, j.usd));
        }
      }
      await Promise.all(Array.from({ length: CONCURRENCIA[f] || 1 }, trabajador));
      if (caida) caidasTxt.push((k ? k + ': ' : '') + caida);
    }
    await Promise.all([...carriles].map(([k, jobs]) => carril(k, jobs)));
    log(f + ': ' + enviadas + ' consultas hechas, ' + podadas + ' ahorradas por poda, de ' + lista.length + (caidasTxt.length ? ' (CAÍDA: ' + caidasTxt.join('; ') + ')' : ''));
  }
  await Promise.all(Object.entries(trabajos).map(([f, lista]) => correr(f, lista)));

  const redes = [];
  for (const red of cfg.redes) {
    const e = estado[red.id], tokens = [];
    if (e.precios) for (const tok of red.tokens) { const info = e.precios.get(tok.direccion.toLowerCase()); if (info) tokens.push(C.armarToken(tok, info, cfg.tamanosUsd, e.matriz[tok.simbolo], red.fuentes)); }
    // cuántas consultas de cada fuente respondieron (ok), dijeron «sin ruta» o fallaron; una fuente sin una sola respuesta útil en esta red cuenta como caída
    const lecturas = {}; for (const f of red.fuentes) lecturas[f] = { ok: 0, sinruta: 0, error: 0, total: 0 };
    for (const porTam of Object.values(e.matriz)) for (const slot of Object.values(porTam)) for (const f of red.fuentes) { const r = slot.resultados[f]; if (!r) continue; lecturas[f].total++; lecturas[f][r.estado]++; }
    const fuentesCaidas = red.fuentes.filter((f) => lecturas[f].total > 0 && lecturas[f].ok + lecturas[f].sinruta === 0);
    redes.push({ id: red.id, nombre: red.nombre, chainId: red.chainId, llama: red.llama, estable: red.estable, explorador: red.explorador, fuentes: red.fuentes, fuentesCaidas, lecturas, generado, tokens, errores: e.errores });
  }
  return { version: 2, generado, tamanosUsd: cfg.tamanosUsd, redes, segundos: Math.round((ahora() - t0) / 100) / 10 };
}

module.exports = { leer };

if (require.main === module) {
  const salida = process.argv[2]; if (!salida) { console.error('Uso: node liquidez-redes.cjs <salida.json>'); process.exit(2); }
  const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, 'redes.json'), 'utf8'));
  const cliente = (n) => F.crearCliente({ esperaMs: PAUSA_MS[n], cabeceras: F.CABECERAS[n] });
  const base = { ParaSwap: cliente('ParaSwap'), KyberSwap: cliente('KyberSwap'), Jupiter: cliente('Jupiter'), DefiLlama: cliente('DefiLlama') };
  const pedir = {}; for (const n of Object.keys(base)) pedir[n] = (url, o) => base[n](url, Object.assign({}, o && o.timeoutMs ? { timeoutMs: o.timeoutMs } : null, o && o.intentos ? { intentos: o.intentos } : null));
  leer(cfg, pedir, { log: (t) => console.log(t) }).then((d) => {
    const tmp = salida + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(d)); fs.renameSync(tmp, salida);
    for (const r of d.redes) console.log(r.id.padEnd(9), r.tokens.length + ' monedas', r.errores.length ? 'ERRORES: ' + r.errores.join(' | ') : '', r.fuentesCaidas.length ? 'CAÍDAS: ' + r.fuentesCaidas.join(',') : '', r.tokens.filter((t) => t.sinLeer.length).map((t) => t.simbolo + ' sin leer ' + t.sinLeer.join('/')).join('; '));
    console.log('listo en ' + d.segundos + ' s → ' + salida);
  }).catch((e) => { console.error('FALLO: ' + (e && e.stack || e)); process.exit(1); });
}
