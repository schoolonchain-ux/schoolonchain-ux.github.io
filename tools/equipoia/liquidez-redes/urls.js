/* Direcciones de las consultas públicas de «Cuánto cuesta vender» en las redes distintas de TRON. UMD: las usa el lector del PC (require) y la página (window.LIQURL),
   para que el enlace «compruébalo tú» abra EXACTAMENTE la misma consulta que hizo el lector. La copia que ve la web es assets/liquidez-redes-urls.js (una prueba comprueba que son idénticas). */
(function (raiz, fabrica) { if (typeof module === 'object' && module.exports) module.exports = fabrica(); else raiz.LIQURL = fabrica(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KYBER = { 1: 'ethereum', 8453: 'base', 42161: 'arbitrum', 56: 'bsc' };   // nombre de cada red en la API de KyberSwap
  // red = {chainId, llama, estable:{direccion, decimales}}, tok = {direccion, decimales}, bruto = cantidad en la unidad mínima del token (texto)
  const paraswap = (red, tok, bruto) => 'https://api.paraswap.io/prices?srcToken=' + tok.direccion + '&destToken=' + red.estable.direccion + '&amount=' + bruto + '&srcDecimals=' + tok.decimales + '&destDecimals=' + red.estable.decimales + '&side=SELL&network=' + red.chainId + '&maxImpact=90';
  const kyber = (red, tok, bruto) => 'https://aggregator-api.kyberswap.com/' + KYBER[red.chainId] + '/api/v1/routes?tokenIn=' + tok.direccion + '&tokenOut=' + red.estable.direccion + '&amountIn=' + bruto;
  const jupiter = (red, tok, bruto) => 'https://lite-api.jup.ag/swap/v1/quote?inputMint=' + tok.direccion + '&outputMint=' + red.estable.direccion + '&amount=' + bruto + '&slippageBps=50';
  const precios = (red, direcciones) => 'https://coins.llama.fi/prices/current/' + direcciones.map((d) => red.llama + ':' + d).join(',');
  const FUENTES = { ParaSwap: paraswap, KyberSwap: kyber, Jupiter: jupiter };
  return { paraswap, kyber, jupiter, precios, FUENTES, KYBER };
});
