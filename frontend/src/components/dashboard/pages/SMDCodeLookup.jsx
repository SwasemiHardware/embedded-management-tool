import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { Search, X, ArrowRightLeft, Info, ChevronDown, ChevronUp, Scale, Package } from 'lucide-react';
import { lookupResistor, detectSystem, findCodesForValue, SYSTEMS, PACKAGE_INFO } from '../../../data/smdCodes';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const CLR = {
  '3-digit E24':  { bg:'bg-amber-500/10', tx:'text-amber-500', bd:'border-amber-500/20', dot:'bg-amber-500' },
  '4-digit E96':  { bg:'bg-blue-500/10',  tx:'text-blue-500',  bd:'border-blue-500/20',  dot:'bg-blue-500' },
  'EIA-96':       { bg:'bg-violet-500/10',tx:'text-violet-500',bd:'border-violet-500/20',dot:'bg-violet-500' },
  'E192':         { bg:'bg-pink-500/10',  tx:'text-pink-500',  bd:'border-pink-500/20',  dot:'bg-pink-500' },
  'R-series':     { bg:'bg-emerald-500/10',tx:'text-emerald-500',bd:'border-emerald-500/20',dot:'bg-emerald-500' },
  'Jumper':       { bg:'bg-gray-500/10',  tx:'text-gray-500',  bd:'border-gray-500/20',  dot:'bg-gray-500' },
};

function fv(v) {
  if (v === 0) return '0Ω';
  if (v >= 1e9)  return `${+(v / 1e9).toPrecision(4)} GΩ`;
  if (v >= 1e6)  return `${+(v / 1e6).toPrecision(4)} MΩ`;
  if (v >= 1e3)  return `${+(v / 1e3).toPrecision(4)} kΩ`;
  if (v >= 1)    return `${+v.toPrecision(4)} Ω`;
  if (v >= 0.001) return `${+(v * 1e3).toPrecision(4)} mΩ`;
  return `${+(v * 1e6).toPrecision(4)} µΩ`;
}

export default function SMDCodeLookup() {
  const [mode, setMode] = useState('code2val');
  const [query, setQuery] = useState('');
  const [tolFilter, setTolFilter] = useState('all');
  const [showInfo, setShowInfo] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => { inputRef.current?.focus(); }, [mode]);

  // ─── CODE → VALUE ────────────────────────────────────────────────────────
  const codeResults = useMemo(() => {
    if (mode !== 'code2val' || !query.trim()) return [];
    return lookupResistor(query.trim());
  }, [mode, query]);

  const detection = useMemo(() => {
    if (mode !== 'code2val' || !query.trim()) return null;
    return detectSystem(query.trim());
  }, [mode, query]);

  // ─── VALUE → CODE ────────────────────────────────────────────────────────
  const valueResults = useMemo(() => {
    if (mode !== 'val2code' || !query.trim()) return [];
    return findCodesForValue(query.trim());
  }, [mode, query]);

  // ─── FILTER ──────────────────────────────────────────────────────────────
  const results = useMemo(() => {
    const list = mode === 'code2val' ? codeResults : valueResults;
    if (tolFilter === 'all') return list;
    const t = parseFloat(tolFilter);
    return list.filter(r => r.tolPct === t);
  }, [codeResults, valueResults, mode, tolFilter]);

  const grouped = useMemo(() => {
    const g = {};
    for (const r of results) {
      if (!g[r.system]) g[r.system] = [];
      g[r.system].push(r);
    }
    return g;
  }, [results]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-ink-primary">SMD Resistor Calculator</h3>
          <p className="text-[10px] text-ink-muted mt-0.5">All systems — 3-digit, 4-digit, EIA-96, E192, R-series</p>
        </div>
        <button onClick={() => setShowInfo(!showInfo)}
          className="p-1.5 rounded-md text-ink-muted hover:text-accent hover:bg-accent/10 transition-all">
          <Info size={14} />
        </button>
      </div>

      {/* Info panel */}
      {showInfo && (
        <div className="p-3 rounded-lg bg-overlay border border-border space-y-2">
          <p className="text-[10px] font-bold text-ink-primary uppercase tracking-widest">All Marking Systems</p>
          <div className="space-y-1.5 text-[10px]">
            <div className="flex items-start gap-2"><div className="w-2 h-2 rounded-full mt-0.5 bg-amber-500 shrink-0" /><div><strong className="text-ink-primary">3-digit (E24)</strong> — 472 = 47 × 10² = 4.7kΩ, ±5%</div></div>
            <div className="flex items-start gap-2"><div className="w-2 h-2 rounded-full mt-0.5 bg-blue-500 shrink-0" /><div><strong className="text-ink-primary">4-digit (E96)</strong> — 4702 = 470 × 10² = 47kΩ, ±1%. Suffix B/D/E/F = temp coeff</div></div>
            <div className="flex items-start gap-2"><div className="w-2 h-2 rounded-full mt-0.5 bg-violet-500 shrink-0" /><div><strong className="text-ink-primary">EIA-96</strong> — 68X = 49.9 × 0.1 = 49.9Ω, ±1%</div></div>
            <div className="flex items-start gap-2"><div className="w-2 h-2 rounded-full mt-0.5 bg-pink-500 shrink-0" /><div><strong className="text-ink-primary">E192</strong> — E1003 = 100 × 10³ = 100kΩ, ±0.1%</div></div>
            <div className="flex items-start gap-2"><div className="w-2 h-2 rounded-full mt-0.5 bg-emerald-500 shrink-0" /><div><strong className="text-ink-primary">R-series</strong> — 4R7 = 4.7Ω, R1 = 0.1Ω, R001 = 1mΩ</div></div>
          </div>
        </div>
      )}

      {/* Mode toggle */}
      <div className="flex gap-1 p-1 bg-surface-base rounded-lg border border-border">
        {[
          { id:'code2val', icon: Search, label:'Code → Value' },
          { id:'val2code', icon: ArrowRightLeft, label:'Value → Code' },
        ].map(m => (
          <button key={m.id} onClick={() => { setMode(m.id); setQuery(''); }}
            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-md text-[10px] font-bold uppercase tracking-wider transition-all ${
              mode === m.id ? 'bg-accent/15 text-accent border border-accent/30' : 'text-ink-muted hover:text-ink-primary'
            }`}>
            <m.icon size={12} /> {m.label}
          </button>
        ))}
      </div>

      {/* Search */}
      <div className="relative">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
        <input ref={inputRef} type="text" value={query} onChange={e => setQuery(e.target.value)}
          placeholder={mode === 'code2val'
            ? 'Enter code — 472, 01A, 4R7, 1001B, E1003...'
            : 'Enter value — 4.7k, 100, 0.1, 1M, 4700...'}
          className="w-full bg-surface-raised border border-border pl-9 pr-10 py-2.5 rounded-lg text-xs font-medium text-ink-primary placeholder-ink-muted/50 outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all font-mono" />
        {query && <button onClick={() => { setQuery(''); inputRef.current?.focus(); }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-ink-muted hover:text-ink-primary transition-all"><X size={12} /></button>}
      </div>

      {/* Detection badge */}
      {detection && detection.system !== 'Unknown' && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-base border border-border">
          <div className={`w-2 h-2 rounded-full ${CLR[detection.system]?.dot || 'bg-ink-muted'}`} />
          <span className="text-[10px] font-bold text-ink-primary">{detection.system}</span>
          <span className="text-[10px] text-ink-muted">— {detection.desc}</span>
        </div>
      )}

      {/* Tolerance filter (val→code only) */}
      {mode === 'val2code' && results.length > 1 && (
        <div className="flex items-center gap-2">
          <span className="text-[9px] font-bold text-ink-muted uppercase">Tol:</span>
          {['all','5','1','0.1'].map(t => (
            <button key={t} onClick={() => setTolFilter(t)}
              className={`px-2 py-0.5 rounded text-[9px] font-bold transition-all ${
                tolFilter === t ? 'bg-accent/15 text-accent border border-accent/30' : 'text-ink-muted border border-transparent hover:border-border'
              }`}>{t === 'all' ? 'All' : `±${t}%`}</button>
          ))}
        </div>
      )}

      {/* No results */}
      {query.trim() && results.length === 0 && (
        <div className="py-8 text-center">
          <p className="text-xs text-ink-muted">No matches for "<span className="text-ink-primary font-semibold">{query}</span>"</p>
          <p className="text-[10px] text-ink-muted/60 mt-1">{mode === 'code2val' ? 'Try: 472, 01A, 4R7, 1001, E1003' : 'Try: 4.7k, 100, 0.1, 1M, 47'}</p>
        </div>
      )}

      {/* ─── CODE → VALUE RESULTS ─────────────────────────────────────────── */}
      {mode === 'code2val' && results.length > 0 && results.map((r, i) => {
        const c = CLR[r.system] || CLR['Jumper'];
        return (
          <div key={`${r.code}-${i}`} className="rounded-xl border border-border overflow-hidden">
            {/* Main */}
            <div className="flex items-center gap-4 px-4 py-3 bg-surface-raised">
              <div className={`shrink-0 flex items-center justify-center w-16 h-16 rounded-xl font-mono font-black text-base ${c.bg} ${c.tx} border ${c.bd}`}>
                {r.code}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-xl font-black text-ink-primary">{r.display}</div>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-bold ${c.bg} ${c.tx}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${c.dot}`} /> {r.system}
                  </span>
                  <span className="text-[10px] font-bold text-ink-primary">{r.tolerance}</span>
                  {r.tempCoeff && <span className="text-[9px] text-ink-muted">{r.tempCoeff}</span>}
                </div>
                {r.note && <p className="text-[9px] text-ink-muted mt-1">{r.note}</p>}
              </div>
              {/* Range */}
              {r.value > 0 && (
                <div className="text-right shrink-0">
                  <div className="text-[9px] font-bold text-ink-muted uppercase tracking-widest">Tolerance Range</div>
                  <div className="text-[10px] font-semibold text-ink-primary mt-0.5">{fv(r.min)} — {fv(r.max)}</div>
                </div>
              )}
            </div>
            {/* Tolerance bar */}
            {r.value > 0 && (
              <div className="px-4 py-2 bg-surface-base border-t border-border">
                <div className="relative h-1.5 rounded-full bg-overlay overflow-hidden">
                  <div className="absolute inset-0 flex">
                    <div className="w-1/2 bg-blue-400/20 rounded-l-full" />
                    <div className="w-1/2 bg-red-400/20 rounded-r-full" />
                  </div>
                  <div className="absolute top-0 bottom-0 left-1/2 w-px bg-ink-muted/30" />
                  <div className="absolute top-0 bottom-0 w-2 rounded bg-accent shadow-[0_0_6px_rgba(99,102,241,0.6)]" style={{ left:'50%', transform:'translateX(-50%)' }} />
                </div>
              </div>
            )}
          </div>
        );
      })}

      {/* ─── VALUE → CODE RESULTS ─────────────────────────────────────────── */}
      {mode === 'val2code' && Object.entries(grouped).map(([system, items]) => {
        const c = CLR[system] || CLR['Jumper'];
        const sys = SYSTEMS[system];
        const isOpen = expanded === system;
        return (
          <div key={system} className="space-y-1">
            <button onClick={() => setExpanded(isOpen ? null : system)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-surface-raised border border-border hover:border-border/80 transition-all">
              <div className={`w-2.5 h-2.5 rounded-full ${c.dot}`} />
              <span className="text-[10px] font-bold text-ink-primary uppercase tracking-wider">{system}</span>
              <span className="text-[9px] text-ink-muted">({sys?.tol})</span>
              <span className="ml-auto text-[9px] text-ink-muted/50">{items.length} codes</span>
              {isOpen ? <ChevronUp size={12} className="text-ink-muted" /> : <ChevronDown size={12} className="text-ink-muted" />}
            </button>
            {isOpen && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-1 pl-4">
                {items.map((r, i) => (
                  <div key={`${r.code}-${i}`}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-surface-base border border-border hover:border-border/80 transition-all">
                    <span className={`shrink-0 inline-flex items-center justify-center min-w-[2.5rem] px-1 py-0.5 rounded font-mono font-black text-[10px] ${c.bg} ${c.tx} border ${c.bd}`}>
                      {r.code}
                    </span>
                    <span className="text-[10px] font-semibold text-ink-primary truncate">{r.display}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {/* ─── EMPTY STATE ──────────────────────────────────────────────────── */}
      {!query.trim() && (
        <div className="space-y-5">
          <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest px-1">Quick Examples</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { code:'472',  val:'4.7 kΩ',  sys:'3-digit E24' },
              { code:'01A',  val:'100 Ω',   sys:'EIA-96' },
              { code:'4702', val:'47 kΩ',   sys:'4-digit E96' },
              { code:'4R7',  val:'4.7 Ω',   sys:'R-series' },
              { code:'103',  val:'10 kΩ',   sys:'3-digit E24' },
              { code:'68X',  val:'49.9 Ω',  sys:'EIA-96' },
              { code:'0R1',  val:'0.1 Ω',   sys:'R-series' },
              { code:'E1003',val:'100 kΩ',  sys:'E192' },
            ].map(ex => {
              const c = CLR[ex.sys] || CLR['Jumper'];
              return (
                <button key={ex.code} onClick={() => { setMode('code2val'); setQuery(ex.code); }}
                  className="flex flex-col items-center gap-1 px-3 py-3 rounded-lg bg-surface-raised border border-border hover:border-accent/30 transition-all">
                  <span className={`inline-flex items-center justify-center w-14 h-8 rounded font-mono font-black text-[10px] ${c.bg} ${c.tx} border ${c.bd}`}>{ex.code}</span>
                  <span className="text-[10px] font-bold text-ink-primary">{ex.val}</span>
                  <span className="text-[8px] text-ink-muted">{ex.sys}</span>
                </button>
              );
            })}
          </div>

          {/* System reference */}
          <div className="space-y-2">
            <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest px-1">System Reference</p>
            <div className="overflow-x-auto">
              <table className="w-full text-[10px]">
                <thead><tr className="text-ink-muted border-b border-border">
                  <th className="text-left py-1.5 px-2 font-bold">System</th>
                  <th className="text-left py-1.5 px-2 font-bold">Format</th>
                  <th className="text-right py-1.5 px-2 font-bold">Tolerance</th>
                  <th className="text-left py-1.5 px-2 font-bold">Example</th>
                </tr></thead>
                <tbody>
                  {[
                    ['3-digit E24','2 digits + multiplier','±5%','472 = 4.7kΩ'],
                    ['4-digit E96','3 digits + multiplier','±1%','4702 = 47kΩ'],
                    ['4-digit + TC','3 digits + mult + letter','±1%','4702D = 47kΩ, 25ppm/°C'],
                    ['EIA-96','2-digit base + letter mult','±1%','68X = 49.9Ω'],
                    ['E192','E prefix + 3 digits + mult','±0.1%','E1003 = 100kΩ'],
                    ['R-series','R = decimal point','±1-5%','4R7 = 4.7Ω'],
                  ].map(([sys, fmt, tol, ex]) => (
                    <tr key={sys} className="border-b border-border/50 hover:bg-overlay/50 transition-colors">
                      <td className="py-1.5 px-2 font-bold text-ink-primary">{sys}</td>
                      <td className="py-1.5 px-2 text-ink-muted">{fmt}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-ink-primary">{tol}</td>
                      <td className="py-1.5 px-2 font-mono text-ink-muted">{ex}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Package sizes */}
          <div className="space-y-2">
            <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest px-1 flex items-center gap-1.5">
              <Package size={10} /> Package Sizes
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-[10px]">
                <thead><tr className="text-ink-muted border-b border-border">
                  <th className="text-left py-1.5 px-2 font-bold">Imperial</th>
                  <th className="text-left py-1.5 px-2 font-bold">Metric</th>
                  <th className="text-left py-1.5 px-2 font-bold">Size (mm)</th>
                  <th className="text-right py-1.5 px-2 font-bold">Power</th>
                  <th className="text-right py-1.5 px-2 font-bold">Max V</th>
                </tr></thead>
                <tbody>
                  {Object.entries(PACKAGE_INFO).map(([pkg, info]) => (
                    <tr key={pkg} className="border-b border-border/50 hover:bg-overlay/50 transition-colors">
                      <td className="py-1.5 px-2 font-mono font-bold text-ink-primary">{pkg}</td>
                      <td className="py-1.5 px-2 font-mono text-ink-muted">{info.metric}</td>
                      <td className="py-1.5 px-2 text-ink-muted">{info.mm}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-ink-primary">{info.power}</td>
                      <td className="py-1.5 px-2 text-right font-mono text-ink-muted">{info.voltage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
