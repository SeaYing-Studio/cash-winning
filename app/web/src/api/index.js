/** 统一 API 客户端：所有数据走后端，不再用 localStorage */
async function req(path, options = {}) {
  const opt = { ...options };
  if (opt.body && typeof opt.body !== 'string') {
    opt.body = JSON.stringify(opt.body);
    opt.headers = { 'Content-Type': 'application/json', ...(opt.headers || {}) };
  }
  const res = await fetch('/api' + path, opt);
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || '请求失败');
  return json.data;
}

export const api = {
  meta: () => req('/meta'),
  periods: (game, year, month) => req(`/periods?game=${game}&year=${year}&month=${month}`),
  tickets: () => req('/tickets'),
  addTicket: t => req('/tickets', { method: 'POST', body: t }),
  delTicket: id => req('/tickets/' + id, { method: 'DELETE' }),
  draws: () => req('/draws'),
  getDraw: (g, p) => req(`/draws/${g}/${p}`),
  saveDraw: d => req('/draws', { method: 'POST', body: d }),
  delDraw: id => req('/draws/' + id, { method: 'DELETE' }),
  query: (ticketId, period) => req('/query', { method: 'POST', body: { ticketId, period } }),
  preview: payload => req('/preview', { method: 'POST', body: payload }),
  queries: () => req('/queries'),
  decode: raw => req('/decode', { method: 'POST', body: { raw } }),
  scans: () => req('/scans'),
  addScan: s => req('/scans', { method: 'POST', body: s }),
  stats: () => req('/stats'),
  rules: () => req('/rules'),
  importData: data => req('/import', { method: 'POST', body: data }),
  clearAll: () => req('/clear', { method: 'POST', body: {} }),
  fetchSources: () => req('/fetch/sources'),
  fetchCheck: () => req('/fetch/check', { method: 'POST', body: {} }),
  fetchPeriod: (gameCode, period) => req('/fetch/period', { method: 'POST', body: { gameCode, period } }),
  fetchRecent: (gameCode, count) => req('/fetch/recent', { method: 'POST', body: { gameCode, count } }),
  fetchLogs: limit => req('/fetch/logs?limit=' + (limit || 50)),
  fetchSina: (gameCode, count) => req('/fetch/sina', { method: 'POST', body: { gameCode, count } }),
  trend: (game, limit) => req(`/trend?game=${game}&limit=${limit || 30}`),
  lucky: () => req('/lucky'),
  addLuckyNumber: (val, note) => req('/lucky/numbers', { method: 'POST', body: { val, note } }),
  delLuckyNumber: id => req('/lucky/numbers/' + id, { method: 'DELETE' }),
  saveLuckyRules: rules => req('/lucky/rules', { method: 'POST', body: { rules } }),
  generateLucky: payload => req('/lucky/generate', { method: 'POST', body: payload }),
  luckyGens: limit => req('/lucky/gens?limit=' + (limit || 10))
};
