import { useOutletContext, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Edit3, Trash2, Filter, ChevronDown, Search, Download, Loader2, ExternalLink } from 'lucide-react';
import { useState, useRef, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import AddComponentDrawer from './AddComponentDrawer';
import { useApi } from '../../../hooks/useApi';
import { useHardwareStore } from '../../../hooks/useHardwareStore';
import { useToastContext } from '../../../hooks/useToastContext';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const normalizeLink = (value) => {
  if (!value) return '';
  return value.startsWith('http://') || value.startsWith('https://') ? value : `https://${value}`;
};

const PREFIX_MAP = { p: 1e-12, n: 1e-9, u: 1e-6, 'µ': 1e-6, m: 1e-3, '': 1, k: 1e3, M: 1e6, G: 1e9 };
const UNIT_MAP = { f: 'farad', r: 'ohm', ohm: 'ohm', h: 'henry' };

function getEquivalents(query) {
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

const ComponentList = () => {
  const { filter, onClearFilter, onViewLibrary } = useOutletContext();
  const navigate = useNavigate();
  const { callApi, downloadBlob } = useApi();
  const { addToast } = useToastContext();
  const queryClient = useQueryClient();
  const { types } = useHardwareStore();

  const [showAddDrawer, setShowAddDrawer] = useState(false);
  const [editComponent, setEditComponent] = useState(null);
  const [showFilterDropdown, setShowFilterDropdown] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestedLabel, setSuggestedLabel] = useState(null);
  const [exporting, setExporting] = useState(false);
  const filterRef = useRef();
  const searchRef = useRef();

  const { data: components = [], isLoading } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => callApi('/components/'),
  });

  const deleteMutation = useMutation({
    mutationFn: (id) =>
      callApi(`/components/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
    },
  });

  useEffect(() => {
    const handleClick = (e) => {
      if (filterRef.current && !filterRef.current.contains(e.target)) {
        setShowFilterDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  // Recursively extract all string leaves from any value (handles nested objects/arrays)
  const flatten = (val) => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'object') {
      return Object.values(val).map(flatten).join(' ');
    }
    return String(val);
  };

  const matchComponent = (c, query) => {
    const attrs = c.attributes || {};
    const code = (c.display_code || '').toLowerCase();
    const type = (c.type_name || '').toLowerCase();
    const vendor = (c.preferred_vendor_name || '').toLowerCase();
    const attrText = Object.entries(attrs)
      .map(([k, v]) => `${k} ${flatten(v)}`)
      .join(' ')
      .toLowerCase();
    return code.includes(query) || type.includes(query) || vendor.includes(query) || attrText.includes(query);
  };

  const directComponents = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    let list = filter
      ? components.filter((c) => c.type_name === filter)
      : components;
    return list.filter((c) => matchComponent(c, q));
  }, [components, filter, searchQuery]);

  const equivalents = useMemo(() => {
    if (!searchQuery.trim() || directComponents.length > 0) return [];
    const eqs = getEquivalents(searchQuery);
    if (eqs.length === 0) return [];
    let list = filter
      ? components.filter((c) => c.type_name === filter)
      : components;
    for (const eq of eqs) {
      const matches = list.filter((c) => matchComponent(c, eq));
      if (matches.length > 0) return matches;
    }
    return [];
  }, [components, filter, searchQuery, directComponents]);

  const filteredComponents = useMemo(() => {
    if (!searchQuery.trim()) {
      return filter
        ? components.filter((c) => c.type_name === filter)
        : components;
    }
    return directComponents.length > 0 ? directComponents : equivalents;
  }, [components, filter, searchQuery, directComponents, equivalents]);

  useEffect(() => {
    if (searchQuery.trim() && directComponents.length === 0 && equivalents.length > 0) {
      setSuggestedLabel(`Showing results equivalent to "${searchQuery}"`);
    } else {
      setSuggestedLabel(null);
    }
  }, [searchQuery, directComponents, equivalents]);

  const handleDelete = (e, component) => {
    e.stopPropagation();
    if (window.confirm(`Delete component "${component.attributes?.['Identifier / Name'] || component.id}"? This cannot be undone.`)) {
      deleteMutation.mutate(component.id);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const blob = await downloadBlob('/export/inventory/xlsx');
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'inventory_export.xlsx';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      addToast(`Export failed: ${err.message}`, 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleEdit = (e, component) => {
    e.stopPropagation();
    setEditComponent(component);
  };

  return (
    <div className="w-full">
      {/* 0. FILTER BADGE LAYER */}
      <AnimatePresence>
        {filter && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="mb-8"
          >
            <div className="flex items-center gap-3 bg-blue-50/50 border border-blue-100 px-4 py-2 rounded-sm w-fit">
              <span className="text-[10px] font-bold text-blue-600 uppercase tracking-widest flex items-center gap-2">
                Filter: <span className="text-blue-800">{filter}</span>
              </span>
              <button
                onClick={onClearFilter}
                className="text-[10px] font-black text-blue-400 hover:text-blue-600 uppercase tracking-widest ml-2 border-l border-blue-100 pl-3"
              >
                Clear All
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-ink-muted shrink-0">
          {filter ? `Filtered: ${filter}` : 'Component Inventory'}
        </div>
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {/* FILTER DROPDOWN */}
          <div className="relative" ref={filterRef}>
            <button
              onClick={() => setShowFilterDropdown((p) => !p)}
              className="flex items-center gap-1.5 border border-border text-ink-secondary px-3 py-2.5 rounded-sm text-[10px] font-bold uppercase tracking-widest hover:bg-overlay hover:border-slate-300 transition-all"
            >
              <Filter size={14} /> <span className="hidden sm:inline">Filter</span> <ChevronDown size={12} />
            </button>
            <AnimatePresence>
              {showFilterDropdown && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="absolute right-0 mt-2 w-48 bg-surface-raised border border-border rounded-sm shadow-lg z-50 py-1"
                >
                  {types?.length > 0 ? (
                    types.map((t) => (
                      <button
                        key={t.id}
                        onClick={() => {
                          onViewLibrary(t);
                          setShowFilterDropdown(false);
                        }}
                        className="w-full text-left px-4 py-2.5 text-xs font-medium text-ink-secondary hover:bg-overlay hover:text-accent transition-colors"
                      >
                        {t.name}
                      </button>
                    ))
                  ) : (
                    <p className="px-4 py-2.5 text-xs text-ink-muted italic">No types available</p>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* SEARCH */}
          <div className="relative flex-1 sm:flex-none min-w-0">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search components..."
              className="w-full sm:w-64 bg-surface-raised border border-border pl-9 pr-3 py-2.5 rounded-sm text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all"
            />
          </div>

          {/* EXPORT XLSX */}
          <button
            onClick={handleExport}
            disabled={exporting}
            title="Export as Excel (grouped by type)"
            className="flex items-center gap-1.5 px-3 sm:px-4 py-2.5 border border-border text-ink-secondary hover:border-emerald-400/60 hover:text-emerald-600 text-[10px] font-bold uppercase tracking-widest rounded-sm transition-all disabled:opacity-50"
          >
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
            <span className="hidden sm:inline">XLSX</span>
          </button>

          {/* ADD COMPONENT BUTTON */}
          <button
            onClick={() => setShowAddDrawer(true)}
            className="flex items-center gap-1.5 bg-accent text-white px-4 sm:px-5 py-2.5 rounded-sm text-[10px] font-bold uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20 active:scale-[0.97]"
          >
            <Plus size={14} strokeWidth={3} /> <span className="hidden sm:inline">Add Component</span>
          </button>
        </div>
      </div>

      {/* 2. COMPONENT LIST — card on mobile, table on desktop */}
      {/* Desktop table */}
      <div className="hidden sm:block bg-surface-raised border border-border rounded-xl shadow-panel">
        <div className="overflow-x-auto">
        <div className="flex items-center px-6 py-4 bg-overlay/80 border-b border-border text-xs font-bold uppercase tracking-[0.2em] text-ink-muted">
          <div className="w-[22%] px-1">Identifier / Name</div>
          <div className="w-[11%] px-1">Category</div>
          <div className="w-[12%] text-center px-1">Package</div>
          <div className="w-[13%] text-center px-1">Vendor</div>
          <div className="w-[12%] text-center px-1">Code</div>
          <div className="w-[13%] text-center px-1">Available Qty</div>
          <div className="w-[7%] text-center px-1">Status</div>
          <div className="w-[10%] text-right px-1">Actions</div>
        </div>
        <div className="divide-y divide-border min-h-[140px]">
          {isLoading ? (
            <div className="py-20 text-center text-ink-muted">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em]">Loading...</p>
            </div>
          ) : filteredComponents.length > 0 ? (
            <>
              {suggestedLabel && (
                <div className="px-6 py-3 bg-amber-50 border-b border-amber-200/60 flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-200/60 px-2 py-0.5 rounded-sm">Suggested</span>
                  <span className="text-xs text-amber-800/80">{suggestedLabel}</span>
                </div>
              )}
              <AnimatePresence>
              {filteredComponents.map((item) => {
                const attrs = item.attributes || {};
                const name = attrs['Identifier / Name'] || 'Unnamed';
                const pkg = attrs['Package'] || '—';
                const qty = Number(attrs['Available Qty'] || 0);
                return (
                  <motion.div key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                    exit={{ opacity: 0, height: 0, overflow: 'hidden' }} transition={{ duration: 0.2 }}
                    onClick={() => navigate(`/inventory/${item.id}`)}
                    className="group flex items-center px-6 py-5 hover:bg-accent/5 transition-all cursor-pointer active:bg-overlay"
                  >
                    <div className="w-[22%] px-1">
                      <div className="text-base font-bold text-ink-primary font-mono tracking-tight group-hover:text-accent transition-colors truncate">{name}</div>
                      {item.display_code && <div className="text-[10px] font-mono text-ink-muted mt-0.5">{item.display_code}</div>}
                    </div>
                    <div className="w-[11%] px-1 text-base text-ink-secondary italic truncate">{item.type_name || '—'}</div>
                    <div className="w-[12%] text-center px-1">
                      <span className="text-sm font-mono bg-overlay px-2 py-1 rounded-md text-ink-secondary border border-border/80">{pkg}</span>
                    </div>
                    <div className="w-[13%] text-center px-1">
                      {item.preferred_vendor_name ? <p className="text-sm font-semibold text-ink-primary truncate">{item.preferred_vendor_name}</p>
                        : <span className="text-xs text-ink-muted italic">—</span>}
                    </div>
                    <div className="w-[12%] text-center px-1">
                      {item.preferred_vendor_part_number ? <span className="text-sm font-mono font-semibold text-ink-primary">{item.preferred_vendor_part_number}</span>
                        : <span className="text-xs text-ink-muted italic">—</span>}
                    </div>
                    <div className={`w-[13%] text-center px-1 text-base font-bold font-mono ${qty === 0 ? 'text-red-500' : 'text-ink-primary'}`}>{qty.toLocaleString()}</div>
                    <div className="w-[7%] flex justify-center items-center px-1">
                      <div className={`w-3 h-3 rounded-full ${qty === 0 ? 'bg-red-500 animate-pulse' : 'bg-emerald-500'}`} />
                    </div>
                    <div className="w-[10%] flex justify-end items-center gap-1 px-1">
                      {item.preferred_part_link ? (
                        <a href={normalizeLink(item.preferred_part_link)} target="_blank" rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()} className="p-2 rounded-sm text-ink-muted hover:text-accent hover:bg-accent/5 transition-all" title="Open vendor product page">
                          <ExternalLink size={16} />
                        </a>
                      ) : (
                        <span className="p-2 rounded-sm text-ink-muted cursor-not-allowed" title="No vendor link"><ExternalLink size={16} /></span>
                      )}
                      <button onClick={(e) => handleEdit(e, item)} className="p-2 rounded-sm text-ink-muted hover:text-accent hover:bg-accent/10 transition-all" title="Edit"><Edit3 size={16} /></button>
                      <button onClick={(e) => handleDelete(e, item)} disabled={deleteMutation.isPending} className="p-2 rounded-sm text-ink-muted hover:text-red-500 hover:bg-red-50 transition-all" title="Delete"><Trash2 size={16} /></button>
                    </div>
                  </motion.div>
                );
              })}
              </AnimatePresence>
            </>
          ) : (
            <div className="py-16 text-center">
              <p className="text-xs font-semibold text-ink-muted">No components found</p>
              {searchQuery && <p className="text-[10px] text-ink-muted/60 mt-1">Try a different search term or clear the filter.</p>}
            </div>
          )}
        </div>
        </div>
      </div>

      {/* Mobile cards */}
      <div className="block sm:hidden space-y-3">
        {isLoading ? (
          <div className="py-16 text-center text-ink-muted">
            <p className="text-[10px] font-bold uppercase tracking-[0.2em]">Loading...</p>
          </div>
        ) : filteredComponents.length > 0 ? (
          <>
            {suggestedLabel && (
              <div className="px-4 py-2.5 bg-amber-50 border border-amber-200/60 rounded-lg flex items-center gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-200/60 px-2 py-0.5 rounded-sm">Suggested</span>
                <span className="text-xs text-amber-800/80">{suggestedLabel}</span>
              </div>
            )}
            <AnimatePresence>
            {filteredComponents.map((item) => {
              const attrs = item.attributes || {};
              const name = attrs['Identifier / Name'] || 'Unnamed';
              const pkg = attrs['Package'] || '—';
              const qty = Number(attrs['Available Qty'] || 0);
              return (
                <motion.div key={item.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                  onClick={() => navigate(`/inventory/${item.id}`)}
                  className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-ink-primary font-mono truncate">{name}</div>
                      <div className="flex items-center gap-2 mt-0.5">
                        {item.display_code && <span className="text-[10px] font-mono text-ink-muted">{item.display_code}</span>}
                        <span className="text-[10px] text-ink-muted/50">·</span>
                        <span className="text-[10px] text-ink-secondary italic">{item.type_name || '—'}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {item.preferred_part_link ? (
                        <a href={normalizeLink(item.preferred_part_link)} target="_blank" rel="noopener noreferrer"
                          onClick={e => e.stopPropagation()} className="p-1.5 rounded-md text-ink-muted hover:text-accent hover:bg-accent/10 transition-all" title="Open vendor product page">
                          <ExternalLink size={14} />
                        </a>
                      ) : null}
                      <button onClick={(e) => handleEdit(e, item)} className="p-1.5 rounded-md text-ink-muted hover:text-accent hover:bg-accent/10 transition-all" title="Edit"><Edit3 size={14} /></button>
                      <button onClick={(e) => handleDelete(e, item)} disabled={deleteMutation.isPending} className="p-1.5 rounded-md text-ink-muted hover:text-red-500 hover:bg-red-50 transition-all" title="Delete"><Trash2 size={14} /></button>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 mt-3 pt-3 border-t border-border-light">
                    <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                      <span className="text-[10px] font-medium uppercase">Package</span>
                      <span className="font-mono font-semibold text-ink-primary bg-overlay px-1.5 py-0.5 rounded border border-border/80">{pkg}</span>
                    </div>
                    {item.preferred_vendor_part_number && (
                      <div className="flex items-center gap-1.5 text-xs text-ink-muted">
                        <span className="text-[10px] font-medium uppercase">Code</span>
                        <span className="font-mono font-semibold text-ink-primary">{item.preferred_vendor_part_number}</span>
                      </div>
                    )}
                    <div className="ml-auto flex items-center gap-2">
                      <span className={`text-sm font-bold font-mono ${qty === 0 ? 'text-red-500' : 'text-ink-primary'}`}>{qty.toLocaleString()}</span>
                      <div className={`w-2.5 h-2.5 rounded-full ${qty === 0 ? 'bg-red-500 animate-pulse' : 'bg-emerald-500'}`} />
                    </div>
                  </div>
                  {item.preferred_vendor_name && (
                    <div className="mt-1.5 text-[10px] text-ink-muted/70 truncate">
                      via {item.preferred_vendor_name}
                    </div>
                  )}
                </motion.div>
              );
            })}
            </AnimatePresence>
          </>
        ) : (
          <div className="py-16 text-center">
            <p className="text-xs font-semibold text-ink-muted">No components found</p>
            {searchQuery && <p className="text-[10px] text-ink-muted/60 mt-1">Try a different search term or clear the filter.</p>}
          </div>
        )}
      </div>

      {/* 4. QUICK LOOK FOOTER */}
      <div className="mt-8 p-5 border border-border rounded-xl flex justify-between items-center bg-surface-raised shadow-panel">
        <div className="text-xs font-medium text-ink-secondary">
          {searchQuery ? (
            <>Search: <span className="font-semibold text-ink-primary">"{searchQuery}"</span> · </>
          ) : null}
          Showing <span className="font-bold text-ink-primary">{filteredComponents.length}</span> component{filteredComponents.length !== 1 ? 's' : ''}
          {suggestedLabel && (
            <><span className="mx-1.5">·</span><span className="text-amber-700 font-semibold">suggested equivalents</span></>
          )}
        </div>
      </div>

      {/* ADD / EDIT DRAWER */}
      <AnimatePresence>
        {showAddDrawer && (
          <AddComponentDrawer onClose={() => setShowAddDrawer(false)} />
        )}
        {editComponent && (
          <AddComponentDrawer
            editComponent={editComponent}
            onClose={() => setEditComponent(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default ComponentList;
