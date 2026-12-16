'use strict';
// De las respuestas de los agregadores a la curva «coste de vender frente al tamaño» de cada moneda. Funciones puras (sin red): se prueban con respuestas guardadas.
// Convención (la misma que la de TRON): el importe en dólares se valora al precio de referencia (DefiLlama); lo que se recibe es lo que devuelve el agregador en la moneda estable
// de la red; coste = lo que falta para recibir el importe entero (comisión + deslizamiento + lo que cobren las rutas); si se recibe más, el coste se muestra como 0.

const redondea = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

// Cantidad de token (unidad mínima, texto sin notación científica) equivalente a «usd» dólares al precio dado.
function brutoDe(usd, precio, decimales) {
  const unidades = usd / precio, k = Math.min(decimales, 12);
  return (BigInt(Math.round(unidades * 10 ** k)) * 10n ** BigInt(Math.max(0, decimales - k))).toString();
}

// resultados = { NombreFuente: { estado, salida, partes, usdEntrada }, ... } para UN tamaño; fuentes = lista de fuentes configuradas para la red.
// ok si alguna fuente cotiza (gana la que más da); «sin ruta» solo si TODAS dicen definitivamente que no cabe; cualquier otra mezcla = null (no leído).
function puntoDe(usd, bruto, resultados, fuentes) {
  const lista = fuentes.map((n) => [n, resultados[n] || { estado: 'error', motivo: 'sin lectura' }]);
  const oks = lista.filter(([, r]) => r.estado === 'ok');
  if (oks.length) {
    oks.sort((a, b) => b[1].salida - a[1].salida);
    const [nombre, r] = oks[0], otras = {};
    for (const [n, x] of lista) if (n !== nombre) otras[n] = x.estado === 'ok' ? redondea(x.salida, 2) : null;
    return { usd, bruto, salidaUsdt: redondea(r.salida, 2), costePct: Math.max(0, redondea((1 - r.salida / usd) * 100, 3)), ruta: 'agregador', fuente: nombre, otras, partes: r.partes || [] };
  }
  if (lista.every(([, r]) => r.estado === 'sinruta')) return { usd, bruto, salidaUsdt: null, costePct: null, ruta: null, motivo: 'sin ruta' };
  return null;
}

// matriz = { [usd]: { bruto, resultados } }. Devuelve la ficha del token lista para el fichero.
const UMBRAL_REFERENCIA = 0.25;   // si el valor en dólares que dan los propios agregadores difiere más de un 25 % del de DefiLlama, la referencia es dudosa
function armarToken(tok, info, tamanos, matriz, fuentes) {
  const curva = [], sinLeer = [];
  for (const usd of tamanos) { const m = matriz[usd]; const p = m ? puntoDe(usd, m.bruto, m.resultados, fuentes) : null; if (p) curva.push(p); else sinLeer.push(usd); }
  const p1000 = curva.find((p) => p.usd === 1000);
  const sinMercado = !(p1000 && p1000.salidaUsdt != null && p1000.costePct < 10);   // sin mercado = no admite vender 1.000 $ con menos de un 10 % de coste (la misma condición que en TRON)
  // contraste de la referencia: los agregadores valoran por su cuenta lo que entregas (ParaSwap: srcUSD; KyberSwap: amountInUsd)
  let referenciaDudosa = false, desvio = null;
  const m1000 = matriz[1000];
  if (m1000) { const v = fuentes.map((n) => m1000.resultados[n]).filter((r) => r && r.estado === 'ok' && r.usdEntrada > 0).map((r) => r.usdEntrada / 1000); if (v.length) { desvio = Math.max(...v.map((x) => Math.abs(x - 1))); referenciaDudosa = desvio > UMBRAL_REFERENCIA; } }
  return { simbolo: tok.simbolo, direccion: tok.direccion, decimales: info.decimales, precioReferencia: info.precio, curva, sinLeer, sinMercado, referenciaDudosa, desvioReferencia: desvio == null ? null : redondea(desvio, 4) };
}

module.exports = { brutoDe, puntoDe, armarToken, redondea, UMBRAL_REFERENCIA };
