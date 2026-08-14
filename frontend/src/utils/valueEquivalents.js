// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const PREFIX_MAP = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
const UNIT_MAP = { f: 'farad', r: 'ohm', ohm: 'ohm', h: 'henry' };

export function getEquivalents(query) {
  const m = query.match(/^([\d.]+)\s*([pnuµmkMG]?)\s*([a-z]+)$/i);
  if (!m) return [];
  const num = parseFloat(m[1]);
  const prefix = m[2] || '';
  const unit = m[3].toLowerCase();
  const multiplier = PREFIX_MAP[prefix.toLowerCase()];
  if (!multiplier || isNaN(num)) return [];
  const base = num * multiplier;
  const eqs = [];
  const fullUnit = UNIT_MAP[unit] || unit;
  for (const [p, mult] of Object.entries(PREFIX_MAP)) {
    if (!p || p === prefix.toLowerCase()) continue;
    const val = base / mult;
    if (val < 1e-12 || val > 1e12) continue;
    const formatted = val % 1 === 0 ? String(val) : val.toFixed(Math.min(Math.max(4 - Math.floor(Math.log10(Math.abs(val))), 0), 6)).replace(/\.?0+$/, '');
    eqs.push(formatted + p + unit);
    if (fullUnit !== unit) eqs.push(formatted + p + fullUnit);
    if (p === 'u') eqs.push(formatted + 'µ' + unit);
    if (p === 'u' && fullUnit !== unit) eqs.push(formatted + 'µ' + fullUnit);
  }
  return eqs;
}
