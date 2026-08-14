import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search, Plus, Minus, Loader2, Package,
  ArrowRight, User, FileText, AlertTriangle,
  Save, Store, Clock, Calendar, Building2,
  Box, Cpu, RefreshCw, Undo2, Layers
} from 'lucide-react';
import { useApi } from '../../../hooks/useApi';
import { getEquivalents } from '../../../utils/valueEquivalents';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';


const getApplicableTier = (qty, pricingTiers) => {
  if (!pricingTiers || !Array.isArray(pricingTiers) || pricingTiers.length === 0) return null;
  const tiers = pricingTiers.map(t => ({
    from: Number(t.from),
    to: t.to != null ? Number(t.to) : null,
    price: t.price !== '' && t.price != null ? Number(t.price) : null,
  }));
  const match = tiers.reduce((best, t) => {
    if (t.from <= qty && (t.to === null || qty <= t.to) && t.from >= (best?.from ?? -1)) {
      return t;
    }
    return best;
  }, null);
  return match?.price != null ? match : null;
};

const formatTierLabel = (tier) => {
  if (!tier) return '';
  const to = tier.to;
  if (to === null) return `${tier.from}+ qty`;
  return `${tier.from}\u2013${to} qty`;
};

const inferTxReason = (tx, vendorMap, cvMap) => {
  const isIn = tx.type === 'IN';
  const absQty = Math.abs(tx.quantity_change);
  const hasVendor = !!(tx.vendor_id || tx.vendor_name);
  const hasPerson = !!tx.person_name;
  const note = tx.note || '';
  const isProduction = !isIn && note.includes('for product:');
  const isRestock = isIn && hasVendor;
  const isReturn = isIn && !hasVendor && hasPerson;
  const isRnd = !isIn && !isProduction;
  const vendorName = tx.vendor_name || (tx.vendor_id && vendorMap[tx.vendor_id]?.name) || null;

  let tierInfo = null;
  if (isIn && tx.vendor_id && cvMap[tx.vendor_id]) {
    const cv = cvMap[tx.vendor_id];
    const rawTiers = typeof cv.pricing_tiers === 'string' ? JSON.parse(cv.pricing_tiers) : cv.pricing_tiers;
    tierInfo = getApplicableTier(absQty, rawTiers);
  }
  const tierLabel = tierInfo ? formatTierLabel(tierInfo) : null;

  let label, icon, description;
  if (isRestock) {
    label = 'Restocked';
    icon = <RefreshCw size={12} />;
    const priceStr = tx.unit_price != null ? ` at \u20B9${Number(tx.unit_price).toFixed(4)}` : '';
    const tierStr = tierLabel ? ` (break: ${tierLabel})` : '';
    description = `${absQty} units from ${vendorName}${priceStr}${tierStr}`;
  } else if (isReturn) {
    label = 'Returned';
    icon = <Undo2 size={12} />;
    const byStr = tx.person_name ? ` by ${tx.person_name}` : '';
    const noteStr = note ? ` \u2014 ${note}` : '';
    description = `${absQty} units${byStr}${noteStr}`;
  } else if (isProduction) {
    label = 'Issued to Production';
    icon = <Box size={12} />;
    const productMatch = note.match(/for product:\s*(.+?)(?:\s*\||$)/);
    const productName = productMatch ? productMatch[1].trim() : null;
    const cleanNote = note.replace(/\s*\|\s*for product:.*$/, '').trim();
    const parts = [`${absQty} units`];
    if (productName) parts.push(`for ${productName}`);
    if (cleanNote) parts.push(`(${cleanNote})`);
    description = parts.join(' ');
  } else if (isRnd) {
    label = 'Issued to R&D';
    icon = <Cpu size={12} />;
    const byStr = tx.person_name ? ` by ${tx.person_name}` : '';
    const noteStr = note ? ` \u2014 ${note}` : '';
    description = `${absQty} units${byStr}${noteStr}`;
  } else {
    label = isIn ? 'Stock In' : 'Stock Out';
    icon = null;
    description = `${absQty} units`;
  }

  return { isIn, label, icon, description, vendorName, tierLabel, absQty };
};

const ComponentListItem = ({ comp, isActive, onSelect, editMinStock }) => {
  const name = comp.attributes?.['Identifier / Name'] || 'Unnamed';
  const qty = Number(comp.attributes?.['Available Qty'] || 0);
  const minQty = Number(comp.attributes?.['Min Stock Qty'] || 0);
  const isLow = minQty > 0 && qty < minQty;
  return (
    <button
      onClick={() => onSelect(comp.id)}
      className={`w-full text-left px-3 sm:px-4 py-2.5 sm:py-3 transition-all hover:bg-overlay border-b border-border-light last:border-b-0 ${
        isActive ? 'bg-accent/[0.04] shadow-[inset_3px_0_0_0] shadow-accent' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {isLow && <AlertTriangle size={10} className="text-red-500 shrink-0" />}
            <p className={`text-[12px] sm:text-[13px] font-semibold truncate ${isActive ? 'text-accent' : 'text-ink-primary'}`}>
              {name}
            </p>
          </div>
          <p className="text-[8px] sm:text-[9px] font-mono font-medium text-ink-muted mt-0.5">
            {comp.display_code || '\u2014'}
            {comp.type_name ? ` \u00b7 ${comp.type_name}` : ''}
          </p>
        </div>
        <div className="flex items-baseline gap-1 shrink-0">
          <span className={`text-sm font-bold font-mono tabular-nums ${qty === 0 || isLow ? 'text-red-500' : 'text-ink-primary'}`}>
            {qty.toLocaleString()}
          </span>
          {minQty > 0 && (
            <span className="text-[8px] text-ink-muted/60 font-mono">/ {minQty}</span>
          )}
        </div>
      </div>
    </button>
  );
};

const TransactionCard = ({ tx, info, vendorMap, cvMap }) => {
  const date = new Date(tx.created_at);
  const dateF = date.toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
  });
  const timeF = date.toLocaleTimeString('en-US', {
    hour: '2-digit', minute: '2-digit'
  });
  return (
    <div className="relative pl-8 sm:pl-9 pb-3 sm:pb-4 group">
      <div className="absolute left-[10px] sm:left-[11px] top-3 bottom-0 w-px bg-border-light last:hidden" />
      <div className={`absolute left-0 top-1 w-5 h-5 sm:w-[22px] sm:h-[22px] rounded-full border-2 border-white flex items-center justify-center shadow-sm ${
        info.isIn ? 'bg-emerald-500' : 'bg-red-500'
      }`}>
        {info.icon && <span className="text-white scale-[0.8] sm:scale-100">{info.icon}</span>}
      </div>
      <div className="px-3 sm:px-4 py-2.5 sm:py-3 rounded-lg border border-border hover:border-accent/20 hover:shadow-sm transition-all bg-surface-base">
        <div className="flex items-start justify-between gap-2 sm:gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <p className="text-[12px] sm:text-[13px] font-bold text-ink-primary">{info.label}</p>
              <span className={`text-[8px] sm:text-[9px] font-bold uppercase tracking-wider px-1 py-0.5 rounded-sm ${
                info.isIn ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
              }`}>
                {info.isIn ? 'IN' : 'OUT'}
              </span>
            </div>
            <p className="text-[10px] sm:text-[11px] text-ink-secondary mt-1 leading-relaxed">{info.description}</p>
            <p className="text-[9px] sm:text-[10px] text-ink-muted/60 flex items-center gap-1.5 mt-1.5">
              <Calendar size={8} /> {dateF} {'\u00b7'} {timeF}
            </p>
          </div>
          <div className="shrink-0 text-right pt-0.5">
            <p className="text-[8px] sm:text-[9px] text-ink-muted/50 uppercase tracking-wider font-medium">Balance</p>
            <p className={`text-sm sm:text-base font-bold font-mono tabular-nums ${info.isIn ? 'text-emerald-600' : 'text-red-600'}`}>
              {tx.resulting_quantity}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

const StockLedgerPage = () => {
  const { callApi } = useApi();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [suggestedLabel, setSuggestedLabel] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [txType, setTxType] = useState('IN');
  const [txQty, setTxQty] = useState('');
  const [txPerson, setTxPerson] = useState('');
  const [txReason, setTxReason] = useState('');
  const [txVendorId, setTxVendorId] = useState('');
  const [txUnitPrice, setTxUnitPrice] = useState('');
  const [editMinStock, setEditMinStock] = useState('');
  const [inReason, setInReason] = useState('restock');
  const [returnedBy, setReturnedBy] = useState('');
  const [outReason, setOutReason] = useState('production');
  const [productId, setProductId] = useState('');

  const { data: components = [], isLoading: loadingComp } = useQuery({
    queryKey: ['components-ledger'],
    queryFn: () => callApi('/components/'),
  });

  const { data: allVendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => callApi('/vendors/'),
  });

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: () => callApi('/products/'),
  });

  const { data: componentVendors = [] } = useQuery({
    queryKey: ['component-vendors', selectedId],
    queryFn: () => callApi(`/vendors/component/${selectedId}`),
    enabled: !!selectedId,
  });

  const { data: transactions = [], isLoading: loadingTxns } = useQuery({
    queryKey: ['transactions-ledger', selectedId],
    queryFn: () => callApi(`/inventory-transactions/${selectedId}`),
    enabled: !!selectedId,
  });

  const txnMutation = useMutation({
    mutationFn: (payload) =>
      callApi('/inventory-transactions/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['transactions-ledger', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['components-ledger'] });
      queryClient.invalidateQueries({ queryKey: ['component', selectedId] });
      queryClient.invalidateQueries({ queryKey: ['transactions', selectedId] });
      setTxQty(''); setTxPerson(''); setTxReason(''); setTxVendorId(''); setTxUnitPrice('');
      setReturnedBy(''); setInReason('restock'); setOutReason('production'); setProductId('');
    },
  });

  const flatten = (val) => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'object') return Object.values(val).map(flatten).join(' ');
    return String(val);
  };

  const matchComponent = (c, query) => {
    const attrs = c.attributes || {};
    const name = (attrs['Identifier / Name'] || '').toLowerCase();
    const code = (c.display_code || '').toLowerCase();
    const type = (c.type_name || '').toLowerCase();
    const attrText = Object.entries(attrs)
      .map(([k, v]) => `${k} ${flatten(v)}`)
      .join(' ')
      .toLowerCase();
    return name.includes(query) || code.includes(query) || type.includes(query) || attrText.includes(query);
  };

  const directComponents = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase();
    return components.filter((c) => matchComponent(c, q));
  }, [components, searchQuery]);

  const equivalents = useMemo(() => {
    if (!searchQuery.trim() || directComponents.length > 0) return [];
    const eqs = getEquivalents(searchQuery);
    for (const eq of eqs) {
      const matches = components.filter((c) => matchComponent(c, eq));
      if (matches.length > 0) return matches;
    }
    return [];
  }, [components, searchQuery, directComponents]);

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return components;
    return directComponents.length > 0 ? directComponents : equivalents;
  }, [components, searchQuery, directComponents, equivalents]);

  useEffect(() => {
    if (searchQuery.trim() && directComponents.length === 0 && equivalents.length > 0) {
      setSuggestedLabel(`Showing results equivalent to "${searchQuery}"`);
    } else {
      setSuggestedLabel(null);
    }
  }, [searchQuery, directComponents, equivalents]);

  const updateMinMutation = useMutation({
    mutationFn: ({ id, attributes }) =>
      callApi(`/components/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ attributes }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['components-ledger'] });
    },
  });

  const selected = selectedId ? components.find((c) => c.id === selectedId) : null;
  const currentStock = Number(selected?.attributes?.['Available Qty'] || 0);
  const minStock = Number(selected?.attributes?.['Min Stock Qty'] || 0);
  const isLowStock = minStock > 0 && currentStock < minStock;

  const getVendorPriceAuto = useCallback((vendorId, qty) => {
    const cv = componentVendors.find(entry => String(entry.vendor_id) === String(vendorId));
    if (!cv) return '';
    const tiers = typeof cv.pricing_tiers === 'string' ? JSON.parse(cv.pricing_tiers) : (cv.pricing_tiers || []);
    if (qty > 0 && tiers.length > 0) {
      const tier = getApplicableTier(qty, tiers);
      if (tier?.price != null) return String(tier.price);
    }
    if (cv.unit_price != null) return String(cv.unit_price);
    if (tiers.length > 0) {
      const first = tiers.find(t => t.price != null && t.price !== '');
      if (first) return String(first.price);
    }
    return '';
  }, [componentVendors]);

  const prevId = useRef(selectedId);
  useEffect(() => {
    if (selectedId && selectedId !== prevId.current) {
      prevId.current = selectedId;
      setTxType('IN'); setInReason('restock'); setReturnedBy(''); setTxPerson('');
      setTxQty(''); setTxReason(''); setOutReason('production'); setProductId('');
      const preferred = componentVendors.find(entry => entry.is_preferred);
      const vid = preferred?.vendor_id || '';
      setTxVendorId(vid);
      const parsedQty = parseInt(txQty, 10);
      setTxUnitPrice(getVendorPriceAuto(vid, parsedQty > 0 ? parsedQty : 0));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, componentVendors]);

  const vendorMap = useMemo(() => {
    const map = {};
    allVendors.forEach(v => { map[v.id] = v; });
    return map;
  }, [allVendors]);

  const cvMap = useMemo(() => {
    const map = {};
    componentVendors.forEach(cv => {
      map[cv.vendor_id] = cv;
    });
    return map;
  }, [componentVendors]);

  const handleSubmit = () => {
    if (!selectedId || !txQty || parseInt(txQty) <= 0) return;
    const qty = parseInt(txQty, 10);
    const change = txType === 'OUT' ? -qty : qty;
    const isRestock = txType === 'IN' && inReason === 'restock';
    const isReturn = txType === 'IN' && inReason === 'return';
    const isProduction = txType === 'OUT' && outReason === 'production';
    const isRnd = txType === 'OUT' && outReason === 'rnd';
    const noteParts = [];
    if (txReason) noteParts.push(txReason);
    if (isProduction && productId) {
      const prod = products.find(p => p.id === productId);
      if (prod) noteParts.push(`for product: ${prod.name || prod.display_code || productId}`);
    }
    txnMutation.mutate({
      component_id: selectedId,
      quantity_change: change,
      note: noteParts.join(' | ') || null,
      vendor_id: isRestock ? (txVendorId || null) : null,
      unit_price: isRestock ? (txUnitPrice ? parseFloat(txUnitPrice) : null) : null,
      person_name: isRestock ? null : ((isReturn ? (returnedBy || null) : null) || (isRnd ? (txPerson || null) : null) || null),
    });
  };

  return (
    <div className="px-4 sm:px-6 pb-10 space-y-6">
      <div>
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-accent mb-1">
          <span className="w-1.5 h-1.5 rounded-full bg-accent" />
          Inventory
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-primary">Stock Ledger</h1>
      </div>

      <div className="flex flex-col lg:flex-row gap-5 lg:min-h-0 lg:h-[calc(100vh-14rem)]">
        {/* LEFT — Component List */}
        <div className="w-full lg:w-[22rem] shrink-0 border border-border rounded-xl flex flex-col overflow-hidden bg-surface-raised max-h-[35vh] sm:max-h-[40vh] lg:max-h-none">
          <div className="p-2.5 sm:p-3 border-b border-border-light">
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search components..."
                className="w-full bg-surface-base border border-border pl-8 pr-2.5 py-2 rounded-sm text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto custom-scrollbar">
            {loadingComp ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 size={18} className="animate-spin text-accent" />
              </div>
            ) : filtered.length > 0 ? (
              <>
              {suggestedLabel && (
                <div className="px-4 py-2 bg-amber-50 border-b border-amber-200/60 flex items-center gap-2">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-200/60 px-1.5 py-0.5 rounded-sm">Suggested</span>
                  <span className="text-[10px] text-amber-800/80">{suggestedLabel}</span>
                </div>
              )}
              {filtered.map((comp) => (
                <ComponentListItem
                  key={comp.id}
                  comp={comp}
                  isActive={comp.id === selectedId}
                  onSelect={(id) => { setSelectedId(id); setEditMinStock(String(comp.attributes?.['Min Stock Qty'] || '')); }}
                />
              ))}
            </>) : (
              <div className="py-12 text-center text-ink-muted">
                <Package size={20} className="mx-auto mb-2 text-ink-muted" />
                <p className="text-xs font-semibold">
                  {searchQuery ? 'No matches' : 'No components'}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT — Detail */}
        <div className="flex-1 border border-border rounded-xl flex flex-col overflow-hidden bg-surface-raised">
          {selected ? (
            <>
              {/* Component Header */}
              <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-border-light flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-0 bg-overlay/30">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-bold tracking-tight text-ink-primary truncate">
                      {selected.attributes?.['Identifier / Name'] || 'Unnamed'}
                    </h2>
                    <span className="text-[9px] font-mono font-bold text-accent uppercase border border-accent/20 px-1.5 py-0.5 rounded-xs shrink-0">
                      {selected.display_code || '\u2014'}
                    </span>
                  </div>
                  <p className="text-[9px] font-medium text-ink-muted mt-0.5">
                    {selected.type_name || '\u2014'}
                  </p>
                </div>

                <div className="flex items-center gap-4 sm:gap-6 shrink-0 sm:ml-4">
                  <div className="text-right">
                    <div className="flex items-center gap-1 justify-end">
                      <span className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider">Min</span>
                      <input
                        type="number"
                        value={editMinStock}
                        onChange={(e) => setEditMinStock(e.target.value)}
                        min="0"
                        placeholder="0"
                        className="w-10 sm:w-12 border border-border px-1 py-0.5 rounded-sm text-[10px] sm:text-xs font-mono font-bold text-ink-primary text-right outline-none focus:border-accent transition-all"
                      />
                      <button
                        onClick={() => {
                          const attrs = { ...selected.attributes, 'Min Stock Qty': parseInt(editMinStock) || 0 };
                          updateMinMutation.mutate({ id: selected.id, attributes: attrs });
                        }}
                        disabled={updateMinMutation.isPending}
                        className="p-1 rounded-sm text-ink-muted hover:text-accent hover:bg-accent/10 transition-all"
                        title="Save min stock"
                      >
                        <Save size={11} />
                      </button>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider">Stock</p>
                    <div className="flex items-center gap-1 justify-end">
                      <span className={`text-base sm:text-xl font-bold font-mono tabular-nums ${currentStock === 0 || isLowStock ? 'text-red-500' : 'text-ink-primary'}`}>
                        {currentStock.toLocaleString()}
                      </span>
                      {(currentStock === 0 || isLowStock) && (
                        <AlertTriangle size={12} className="text-red-500" />
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto custom-scrollbar">
                {/* Transaction Form */}
                <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-4 sm:pb-5 border-b border-border-light">
                  <div className="flex items-center gap-2 mb-4 sm:mb-5">
                    <div className="p-1 sm:p-1.5 rounded-md bg-accent/10 text-accent">
                      <ArrowRight size={12} className="sm:size-[14px]" />
                    </div>
                    <div>
                      <p className="text-[11px] sm:text-xs font-bold text-ink-primary">Record Transaction</p>
                      <p className="text-[8px] sm:text-[9px] text-ink-muted hidden sm:block">Log stock movement for this component</p>
                    </div>
                  </div>

                  {/* Type + Qty row */}
                  <div className="flex items-end gap-2 sm:gap-3 mb-4">
                    <div className="flex-1 sm:w-28 sm:flex-none min-w-0">
                      <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1.5">Direction</label>
                      <div className="flex rounded-sm overflow-hidden border border-border">
                        <button
                          onClick={() => { setTxType('IN'); setInReason('restock'); setReturnedBy(''); setTxPerson(''); setProductId(''); }}
                          className={`flex-1 py-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider transition-all ${
                            txType === 'IN' ? 'bg-emerald-600 text-white' : 'text-ink-muted hover:bg-overlay bg-surface-raised'
                          }`}
                        >
                          <Plus size={10} className="inline mr-0.5 -mt-0.5" /> In
                        </button>
                        <button
                          onClick={() => { setTxType('OUT'); setOutReason('production'); setTxVendorId(''); setTxUnitPrice(''); setReturnedBy(''); setTxPerson(''); setProductId(''); setTxReason(''); }}
                          className={`flex-1 py-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider transition-all ${
                            txType === 'OUT' ? 'bg-red-600 text-white' : 'text-ink-muted hover:bg-overlay bg-surface-raised'
                          }`}
                        >
                          <Minus size={10} className="inline mr-0.5 -mt-0.5" /> Out
                        </button>
                      </div>
                    </div>
                    <div className="w-20 sm:w-24 sm:max-w-[180px] flex-1 sm:flex-none">
                      <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1.5">Qty</label>
                      <input
                        type="number"
                        value={txQty}
                        onChange={(e) => {
                          setTxQty(e.target.value);
                          const parsedQty = parseInt(e.target.value, 10);
                          if (txVendorId && parsedQty > 0) {
                            setTxUnitPrice(getVendorPriceAuto(txVendorId, parsedQty));
                          }
                        }}
                        placeholder="0"
                        min="1"
                        className="w-full border border-border px-2 sm:px-3 py-2 rounded-sm text-sm font-mono font-semibold text-ink-primary outline-none focus:border-accent transition-all bg-surface-base"
                      />
                    </div>
                  </div>

                  {/* Reason & conditional fields */}
                  <div className="space-y-3">
                    {/* IN reason toggle */}
                    {txType === 'IN' && (
                      <div>
                        <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1.5">Reason</label>
                        <div className="flex gap-1.5 sm:gap-2 flex-wrap">
                          <button type="button" onClick={() => { setInReason('restock'); setReturnedBy(''); }}
                            className={`px-2.5 sm:px-4 py-1.5 sm:py-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider rounded-sm border transition-all flex items-center gap-1 sm:gap-1.5 ${
                              inReason === 'restock'
                                ? 'border-emerald-600 bg-emerald-600/10 text-emerald-700'
                                : 'border-border text-ink-muted hover:border-emerald-300 bg-surface-base'
                            }`}>
                            <RefreshCw size={10} className="sm:size-[12px]" /> Restock
                          </button>
                          <button type="button" onClick={() => { setInReason('return'); setTxVendorId(''); setTxUnitPrice(''); }}
                            className={`px-2.5 sm:px-4 py-1.5 sm:py-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider rounded-sm border transition-all flex items-center gap-1 sm:gap-1.5 ${
                              inReason === 'return'
                                ? 'border-amber-600 bg-amber-600/10 text-amber-700'
                                : 'border-border text-ink-muted hover:border-amber-300 bg-surface-base'
                            }`}>
                            <Undo2 size={10} className="sm:size-[12px]" /> Return
                          </button>
                        </div>
                      </div>
                    )}

                    {/* IN — Restock fields */}
                    {txType === 'IN' && inReason === 'restock' && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2 sm:gap-3">
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 flex sm:mb-1.5 items-center gap-1">
                            <Store size={8} className="sm:size-[10px]" /> Vendor
                          </label>
                          <select
                            value={txVendorId}
                            onChange={(e) => {
                              const vid = e.target.value;
                              setTxVendorId(vid);
                              const parsedQty = parseInt(txQty, 10);
                              setTxUnitPrice(getVendorPriceAuto(vid, parsedQty > 0 ? parsedQty : 0));
                            }}
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary outline-none focus:border-accent transition-all bg-surface-base"
                          >
                            <option value="">Select vendor</option>
                            {allVendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                          </select>
                        </div>
                        <div className="w-full sm:w-36">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5">Price</label>
                          <div className="relative">
                            <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[9px] sm:text-[10px] font-semibold text-ink-muted">{'\u20B9'}</span>
                            <input
                              type="number" min="0" step="0.0001"
                              value={txUnitPrice}
                              onChange={(e) => setTxUnitPrice(e.target.value)}
                              placeholder="0.0000"
                              className="w-full border border-border pl-6 sm:pl-7 pr-2 sm:pr-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-mono text-ink-primary outline-none focus:border-accent transition-all bg-surface-base"
                            />
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5">Note</label>
                          <input
                            type="text"
                            value={txReason}
                            onChange={(e) => setTxReason(e.target.value)}
                            placeholder="optional"
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all bg-surface-base"
                          />
                        </div>
                      </div>
                    )}

                    {/* IN — Return fields */}
                    {txType === 'IN' && inReason === 'return' && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2 sm:gap-3">
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5 flex items-center gap-1">
                            <User size={8} className="sm:size-[10px]" /> Returned By
                          </label>
                          <input
                            type="text"
                            value={returnedBy}
                            onChange={(e) => setReturnedBy(e.target.value)}
                            placeholder="e.g. John Doe"
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all bg-surface-base"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5">Note</label>
                          <input
                            type="text"
                            value={txReason}
                            onChange={(e) => setTxReason(e.target.value)}
                            placeholder="optional"
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all bg-surface-base"
                          />
                        </div>
                      </div>
                    )}

                    {/* OUT reason toggle */}
                    {txType === 'OUT' && (
                      <div>
                        <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1.5">Reason</label>
                        <div className="flex gap-1.5 sm:gap-2 flex-wrap">
                          <button type="button" onClick={() => { setOutReason('production'); setTxPerson(''); setTxReason(''); }}
                            className={`px-2.5 sm:px-4 py-1.5 sm:py-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider rounded-sm border transition-all flex items-center gap-1 sm:gap-1.5 ${
                              outReason === 'production'
                                ? 'border-blue-600 bg-blue-600/10 text-blue-700'
                                : 'border-border text-ink-muted hover:border-blue-300 bg-surface-base'
                            }`}>
                            <Box size={10} className="sm:size-[12px]" /> Production
                          </button>
                          <button type="button" onClick={() => { setOutReason('rnd'); setProductId(''); setTxReason(''); }}
                            className={`px-2.5 sm:px-4 py-1.5 sm:py-2 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider rounded-sm border transition-all flex items-center gap-1 sm:gap-1.5 ${
                              outReason === 'rnd'
                                ? 'border-purple-600 bg-purple-600/10 text-purple-700'
                                : 'border-border text-ink-muted hover:border-purple-300 bg-surface-base'
                            }`}>
                            <Cpu size={10} className="sm:size-[12px]" /> R&D
                          </button>
                        </div>
                      </div>
                    )}

                    {/* OUT — Production fields */}
                    {txType === 'OUT' && outReason === 'production' && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2 sm:gap-3">
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5 flex items-center gap-1">
                            <Layers size={8} className="sm:size-[10px]" /> Product
                          </label>
                          <select
                            value={productId}
                            onChange={(e) => setProductId(e.target.value)}
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary outline-none focus:border-accent transition-all bg-surface-base"
                          >
                            <option value="">Select product</option>
                            {products.map(p => (
                              <option key={p.id} value={p.id}>{p.name || p.display_code || p.id}</option>
                            ))}
                          </select>
                        </div>
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5">Note</label>
                          <input
                            type="text"
                            value={txReason}
                            onChange={(e) => setTxReason(e.target.value)}
                            placeholder="optional"
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all bg-surface-base"
                          />
                        </div>
                      </div>
                    )}

                    {/* OUT — R&D fields */}
                    {txType === 'OUT' && outReason === 'rnd' && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2 sm:gap-3">
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5 flex items-center gap-1">
                            <User size={8} className="sm:size-[10px]" /> Person
                          </label>
                          <input
                            type="text"
                            value={txPerson}
                            onChange={(e) => setTxPerson(e.target.value)}
                            placeholder="Name"
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all bg-surface-base"
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <label className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-wider block mb-1 sm:mb-1.5">Note</label>
                          <input
                            type="text"
                            value={txReason}
                            onChange={(e) => setTxReason(e.target.value)}
                            placeholder="e.g. prototype testing"
                            className="w-full border border-border px-2 sm:px-2.5 py-1.5 sm:py-2 rounded-sm text-[11px] sm:text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent transition-all bg-surface-base"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Submit */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mt-5 pt-4 border-t border-border-light">
                    {txnMutation.isError && (
                      <p className="text-[10px] font-semibold text-red-600 flex items-center gap-1.5 order-2 sm:order-1">
                        <AlertTriangle size={11} />
                        {txnMutation.error?.message || 'Transaction failed'}
                      </p>
                    )}
                    <button
                      onClick={handleSubmit}
                      disabled={txnMutation.isPending || !txQty || parseInt(txQty) <= 0}
                      className={`w-full sm:w-auto px-5 sm:px-6 py-2.5 sm:py-2 rounded-sm text-[10px] font-bold uppercase tracking-widest text-white transition-all disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 order-1 sm:order-2 ${
                        txType === 'IN'
                          ? 'bg-emerald-600 hover:bg-emerald-700 shadow-sm shadow-emerald-600/20'
                          : 'bg-red-600 hover:bg-red-700 shadow-sm shadow-red-600/20'
                      }`}
                    >
                      {txnMutation.isPending ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <>
                          {txType === 'IN'
                            ? (inReason === 'restock' ? <RefreshCw size={13} /> : <Undo2 size={13} />)
                            : (outReason === 'production' ? <Box size={13} /> : <Cpu size={13} />)
                          }
                          {txType === 'IN' ? (inReason === 'restock' ? 'Restock' : 'Return') : (outReason === 'production' ? <><span className="hidden sm:inline">Issue to </span>Production</> : <><span className="hidden sm:inline">Issue to </span>R&D</>)}
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Transaction History */}
                <div className="px-4 sm:px-6 py-4 sm:py-5">
                  <div className="flex items-center gap-2 mb-4 sm:mb-5">
                    <div className="p-1 sm:p-1.5 rounded-md bg-overlay text-ink-muted">
                      <Clock size={12} className="sm:size-[14px]" />
                    </div>
                    <div>
                      <p className="text-[11px] sm:text-xs font-bold text-ink-primary">History</p>
                      <p className="text-[8px] sm:text-[9px] text-ink-muted">{transactions.length} transaction{transactions.length !== 1 ? 's' : ''}</p>
                    </div>
                  </div>

                  {loadingTxns ? (
                    <div className="flex items-center justify-center py-16">
                      <Loader2 size={18} className="animate-spin text-accent" />
                    </div>
                  ) : transactions.length > 0 ? (
                    <div className="space-y-1">
                      {transactions.map((tx) => {
                        const info = inferTxReason(tx, vendorMap, cvMap);
                        return (
                          <TransactionCard key={tx.id} tx={tx} info={info} vendorMap={vendorMap} cvMap={cvMap} />
                        );
                      })}
                    </div>
                  ) : (
                    <div className="py-16 text-center">
                      <div className="w-10 h-10 rounded-full bg-overlay flex items-center justify-center mx-auto mb-3">
                        <Clock size={16} className="text-ink-muted" />
                      </div>
                      <p className="text-sm font-semibold text-ink-primary">No transactions yet</p>
                      <p className="text-[10px] text-ink-muted mt-1">Use the form above to record stock movement.</p>
                    </div>
                  )}
                </div>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center max-w-xs">
                <div className="w-12 h-12 rounded-full bg-overlay flex items-center justify-center mx-auto mb-4">
                  <Package size={20} className="text-ink-muted" />
                </div>
                <p className="text-sm font-bold text-ink-primary">Select a component</p>
                <p className="text-[10px] text-ink-muted mt-1 leading-relaxed">
                  Choose a component from the left panel to view and manage its stock ledger.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default StockLedgerPage;
