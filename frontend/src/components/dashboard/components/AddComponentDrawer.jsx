import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Plus, Loader2, Hash, Layers, FileText, Link, ToggleLeft, Ruler, Save, Trash2, Store } from 'lucide-react';
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
import { useApi } from '../../../hooks/useApi';
import { useHardwareStore } from '../../../hooks/useHardwareStore';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const FIELD_ICONS = {
  select: <Layers size={14} />,
  file: <FileText size={14} />,
  url: <Link size={14} />,
  unit: <Ruler size={14} />,
  boolean: <ToggleLeft size={14} />,
  vendor: <Store size={14} />,
  pricing_tiers: <Layers size={14} />,
};

const getFieldIcon = (type) => FIELD_ICONS[type] || <Hash size={14} />;

const BASE_UNITS = ['Ohm', 'Farad', 'Henry', 'Volt', 'Ampere', 'Watt', 'Hertz', 'Siemens', 'Weber', 'Tesla', 'Candela', 'Lumen', 'Newton', 'Pascal', 'Joule', 'Coulomb', 'Decibel', 'Percent', 'Celsius'];

const ALL_PREFIXES = ['', 'G', 'M', 'K', 'm', 'U', 'n', 'p', 'f'];

const PACKAGE_SUGGESTIONS = [
  '0402', '0603', '0805', '1206', '1210', '1812',
  'SOT-23', 'SOT-223', 'SOT-89', 'SOT-363',
  'SOIC-8', 'SOIC-14', 'SOIC-16', 'SOIC-20',
  'TSSOP-8', 'TSSOP-14', 'TSSOP-16', 'TSSOP-20',
  'QFN-16', 'QFN-24', 'QFN-32', 'QFN-48',
  'LQFP-32', 'LQFP-48', 'LQFP-64', 'LQFP-100',
  'BGA-48', 'BGA-64', 'BGA-100', 'BGA-256',
  'DIP-8', 'DIP-14', 'DIP-16', 'DIP-20', 'DIP-40',
  'TO-92', 'TO-220', 'TO-247', 'TO-3P',
  'AXIAL', 'RADIAL', 'SMD', 'THT',
];

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.04 },
  },
};

const fieldVariants = {
  hidden: { opacity: 0, y: 12 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', damping: 22, stiffness: 300 } },
};

const BASE_FIELDS = [
  { slug: 'Identifier / Name', display_name: 'Identifier / Name', data_type: 'string', is_required: true },
  { slug: 'Package', display_name: 'Package', data_type: 'string', is_required: false },
  { slug: 'Available Qty', display_name: 'Available Qty', data_type: 'number', is_required: false },
];

const DEFAULT_CURRENCY = 'INR';

const DEFAULT_VENDOR_TIERS = [
  { from: 1, to: 10, price: '' },
  { from: 10, to: 50, price: '' },
  { from: 50, to: 100, price: '' },
  { from: 100, to: null, price: '' },
];

const EMPTY_VENDOR_META = {
  part_number: '',
  part_link: '',
  currency: DEFAULT_CURRENCY,
  min_order_qty: 1,
  lead_time_days: '',
  notes: '',
  pricing_tiers: DEFAULT_VENDOR_TIERS,
};

const AddComponentDrawer = ({ onClose, editComponent }) => {
  const { callApi } = useApi();
  const queryClient = useQueryClient();
  const { types, loadingTypes } = useHardwareStore();
  const isEditing = !!editComponent;

  const [typeId, setTypeId] = useState(editComponent?.type_id || '');
  const [typeName, setTypeName] = useState(editComponent?.type_name || '');
  const [fields, setFields] = useState([]);
  const [values, setValues] = useState({});
  const [loadingFields, setLoadingFields] = useState(false);
  const [initialLoadDone, setInitialLoadDone] = useState(false);
  const [compCount, setCompCount] = useState(null);
  const [vendorMeta, setVendorMeta] = useState(EMPTY_VENDOR_META);
  const [showPackageSuggest, setShowPackageSuggest] = useState(false);
  const packageSuggestRef = useRef(null);

  // Fetch all vendors for vendor-type fields
  const { data: allVendors = [] } = useQuery({
    queryKey: ['vendors'],
    queryFn: () => callApi('/vendors/'),
  });

  // Default pricing tier rows
  const DEFAULT_TIERS = [
    { from: 1, to: 10, price: '' },
    { from: 10, to: 50, price: '' },
    { from: 50, to: 100, price: '' },
    { from: 100, to: null, price: '' },
  ];

  const normalizeVendorTiers = (value) => {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string') {
      try {
        const parsed = JSON.parse(value);
        return Array.isArray(parsed) ? parsed : DEFAULT_VENDOR_TIERS;
      } catch {
        return DEFAULT_VENDOR_TIERS;
      }
    }
    return DEFAULT_VENDOR_TIERS;
  };

  const { data: editVendorEntries = [] } = useQuery({
    queryKey: ['component-vendors', editComponent?.id],
    queryFn: () => callApi(`/vendors/component/${editComponent.id}`),
    enabled: isEditing && !!editComponent?.id,
  });

  useEffect(() => {
    setInitialLoadDone(false);
    setVendorMeta(EMPTY_VENDOR_META);
  }, [editComponent?.id]);

  useEffect(() => {
    if (isEditing) return;
    callApi('/components/').then((list) => setCompCount(list?.length || 0)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!typeId) {
      setFields([]);
      setValues({});
      setTypeName('');
      setInitialLoadDone(false);
      return;
    }
    const t = types?.find((x) => x.id === typeId);
    setTypeName(t?.name || '');
    setLoadingFields(true);
    callApi(`/component-types/${typeId}`)
      .then((data) => {
        const dbAttrs = data.attributes || [];
        const baseSlugs = BASE_FIELDS.map(f => f.slug.toLowerCase());
        const merged = [
          ...BASE_FIELDS,
          ...dbAttrs.filter(a => !baseSlugs.includes(a.slug.toLowerCase())),
        ];
        setFields(merged);
        if (isEditing && editComponent?.attributes && !initialLoadDone) {
          const normalized = {};
          Object.entries(editComponent.attributes).forEach(([k, v]) => {
            if (Array.isArray(v)) {
              normalized[k] = JSON.stringify(v);
            } else if (v !== null && v !== undefined) {
              normalized[k] = String(v);
            }
          });
          setValues(normalized);
          setVendorMeta({
            part_number: normalized.vendor_part_number || '',
            part_link: normalized.part_link || '',
            currency: normalized.vendor_currency || DEFAULT_CURRENCY,
            min_order_qty: normalized.vendor_min_order_qty || 1,
            lead_time_days: normalized.vendor_lead_time_days != null ? String(normalized.vendor_lead_time_days) : '',
            notes: normalized.vendor_notes || '',
            pricing_tiers: normalizeVendorTiers(normalized.vendor_pricing_tiers || DEFAULT_VENDOR_TIERS),
          });
          setInitialLoadDone(true);
        } else if (!isEditing) {
          const abbrev = (t?.name || 'C').toUpperCase().slice(0, 4);
          const nextNum = (compCount ?? 0) + 1;
          setValues({ 'Identifier / Name': `${abbrev}${String(nextNum).padStart(4, '0')}` });
        }
      })
      .catch(() => setFields(BASE_FIELDS))
      .finally(() => setLoadingFields(false));
  }, [typeId, compCount]);

  useEffect(() => {
    if (!isEditing || editVendorEntries.length === 0) return;
    const preferred = editVendorEntries.find((v) => v.is_preferred) || editVendorEntries[0];
    if (!preferred) return;
    setVendorMeta((prev) => ({
      part_number: prev.part_number || preferred.vendor_part_number || '',
      part_link: prev.part_link || preferred.part_link || '',
      currency: prev.currency || preferred.currency || DEFAULT_CURRENCY,
      min_order_qty: prev.min_order_qty || preferred.min_order_qty || 1,
      lead_time_days: prev.lead_time_days || (preferred.lead_time_days != null ? String(preferred.lead_time_days) : ''),
      notes: prev.notes || preferred.notes || '',
      pricing_tiers: normalizeVendorTiers(preferred.pricing_tiers || prev.pricing_tiers || DEFAULT_VENDOR_TIERS),
    }));
  }, [isEditing, editVendorEntries]);

  useEffect(() => {
    const handleClick = (e) => {
      if (packageSuggestRef.current && !packageSuggestRef.current.contains(e.target)) {
        setShowPackageSuggest(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, []);

  const createMutation = useMutation({
    mutationFn: (payload) =>
      callApi('/components/', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['components'] });
      queryClient.invalidateQueries({ queryKey: ['component-types'] });
      onClose();
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload) =>
      callApi(`/components/${editComponent.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['inventory'] });
      queryClient.invalidateQueries({ queryKey: ['components'] });
      queryClient.invalidateQueries({ queryKey: ['component-vendors', editComponent.id] });
      queryClient.invalidateQueries({ queryKey: ['component-types'] });
      onClose();
    },
  });

  const mutation = isEditing ? updateMutation : createMutation;

  const setValue = (slug, val) => {
    setValues((prev) => ({ ...prev, [slug]: val }));
  };

  const hasVendorField = fields.some((f) => f.data_type === 'vendor');

  const handleSubmit = () => {
    if (!typeId) return;
    const cleaned = { ...values };
    Object.keys(cleaned).forEach((k) => {
      const v = cleaned[k];
      if (v === '' || v === null || v === undefined) {
        delete cleaned[k];
      }
      if (typeof v === 'string' && v.startsWith('[')) {
        try { cleaned[k] = JSON.parse(v); } catch { /* keep as-is */ }
      }
    });

    const vendorField = fields.find((f) => f.data_type === 'vendor');
    if (hasVendorField && vendorField && cleaned[vendorField.slug]) {
      if (vendorMeta.part_number) cleaned.vendor_part_number = vendorMeta.part_number;
      if (vendorMeta.part_link) cleaned.part_link = vendorMeta.part_link;
      if (vendorMeta.currency) cleaned.vendor_currency = vendorMeta.currency;
      if (vendorMeta.min_order_qty) cleaned.vendor_min_order_qty = vendorMeta.min_order_qty;
      if (vendorMeta.lead_time_days !== '') cleaned.vendor_lead_time_days = vendorMeta.lead_time_days;
      if (vendorMeta.notes) cleaned.vendor_notes = vendorMeta.notes;
      const tiers = normalizeVendorTiers(vendorMeta.pricing_tiers);
      if (tiers.some((tier) => tier.price !== '' || tier.from !== '' || tier.to !== null)) {
        cleaned.vendor_pricing_tiers = JSON.stringify(tiers);
        const firstPrice = tiers.find((t) => t.price !== '');
        if (firstPrice) {
          cleaned.vendor_unit_price = firstPrice.price;
        }
      }
    }

    if (isEditing) {
      mutation.mutate({ attributes: cleaned });
    } else {
      mutation.mutate({ type_id: typeId, attributes: cleaned });
    }
  };

  const renderField = (attr) => {
    const rawVal = values[attr.slug];
    const val = attr.data_type === 'vendor' ? String(rawVal || '') : (rawVal || '');

    // ── VENDOR field (full pricing block) ───────────────────────────────────
    if (attr.data_type === 'vendor') {
      const selected = allVendors.find((vendor) => String(vendor.id) === val);
      const handleVendorSelect = (nextVendorId) => {
        setValue(attr.slug, nextVendorId);

        const matchedEntry = (editVendorEntries || []).find(
          (entry) => String(entry.vendor_id) === String(nextVendorId)
        );

        if (!matchedEntry) return;

        setVendorMeta((prev) => ({
          ...prev,
          part_number: matchedEntry.vendor_part_number || prev.part_number || '',
          part_link: matchedEntry.part_link || prev.part_link || '',
          currency: matchedEntry.currency || prev.currency || DEFAULT_CURRENCY,
          min_order_qty: matchedEntry.min_order_qty || prev.min_order_qty || 1,
          lead_time_days: matchedEntry.lead_time_days != null ? String(matchedEntry.lead_time_days) : prev.lead_time_days || '',
          notes: matchedEntry.notes || prev.notes || '',
          pricing_tiers: normalizeVendorTiers(matchedEntry.pricing_tiers || prev.pricing_tiers),
        }));
      };

      return (
        <div className="space-y-4 p-4 border border-border rounded-lg bg-overlay/50">
          <select
            value={val}
            onChange={(e) => handleVendorSelect(e.target.value)}
            className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent transition-all cursor-pointer"
          >
            <option value="">Select vendor...</option>
            {allVendors.map((v) => (
              <option key={v.id} value={String(v.id)}>
                {v.name}{v.website ? ` — ${v.website.replace(/^https?:\/\//, '').split('/')[0]}` : ''}
              </option>
            ))}
          </select>
          {allVendors.length === 0 && (
            <p className="text-[10px] text-amber-500">
              No vendors yet — <a href="/vendors" className="underline font-bold">create one first</a>
            </p>
          )}
          {selected && (
            <div className="flex items-center gap-3 px-3 py-2 bg-surface-raised border border-border-light rounded-sm">
              <Store size={12} className="text-accent shrink-0" />
              <div className="text-xs text-ink-secondary">
                <span className="font-bold">{selected.name}</span>
                {selected.contact_email && <span className="text-ink-muted ml-2">{selected.contact_email}</span>}
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-[9px] font-bold text-ink-muted uppercase tracking-widest block mb-1.5">Vendor Part Number</label>
              <input
                type="text"
                value={vendorMeta.part_number}
                onChange={(e) => setVendorMeta({ ...vendorMeta, part_number: e.target.value })}
                placeholder="e.g. R136803"
                className="w-full bg-surface-raised border border-border px-4 py-2.5 rounded-sm text-sm outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="text-[9px] font-bold text-ink-muted uppercase tracking-widest block mb-1.5">Part Link</label>
              <input
                type="url"
                value={vendorMeta.part_link}
                onChange={(e) => setVendorMeta({ ...vendorMeta, part_link: e.target.value })}
                placeholder="https://vendor.com/product/..."
                className="w-full bg-surface-raised border border-border px-4 py-2.5 rounded-sm text-sm outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="text-[9px] font-bold text-ink-muted uppercase tracking-widest block mb-1.5">Currency</label>
              <select
                value={vendorMeta.currency}
                onChange={(e) => setVendorMeta({ ...vendorMeta, currency: e.target.value })}
                className="w-full bg-surface-raised border border-border px-4 py-2.5 rounded-sm text-sm outline-none focus:border-accent cursor-pointer"
              >
                {['INR', 'USD', 'EUR', 'GBP', 'CNY', 'JPY'].map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[9px] font-bold text-ink-muted uppercase tracking-widest block mb-1.5">Min Order Qty</label>
              <input
                type="number"
                min="1"
                value={vendorMeta.min_order_qty}
                onChange={(e) => setVendorMeta({ ...vendorMeta, min_order_qty: e.target.value })}
                className="w-full bg-surface-raised border border-border px-4 py-2.5 rounded-sm text-sm outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="text-[9px] font-bold text-ink-muted uppercase tracking-widest block mb-1.5">Lead Time (Days)</label>
              <input
                type="number"
                min="0"
                value={vendorMeta.lead_time_days}
                onChange={(e) => setVendorMeta({ ...vendorMeta, lead_time_days: e.target.value })}
                placeholder="7"
                className="w-full bg-surface-raised border border-border px-4 py-2.5 rounded-sm text-sm outline-none focus:border-accent"
              />
            </div>
          </div>
          <div>
            <label className="text-[9px] font-bold text-ink-muted uppercase tracking-widest block mb-1.5">Notes</label>
            <input
              type="text"
              value={vendorMeta.notes}
              onChange={(e) => setVendorMeta({ ...vendorMeta, notes: e.target.value })}
              placeholder="Tape & Reel, bulk pricing..."
              className="w-full bg-surface-raised border border-border px-4 py-2.5 rounded-sm text-sm outline-none focus:border-accent"
            />
          </div>
          <div className="border border-border rounded-lg p-4 bg-surface-raised space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest">Price Tiers</p>
                <p className="text-[10px] text-ink-muted">Quantity-break pricing for this vendor</p>
              </div>
              <button
                type="button"
                onClick={() => setVendorMeta((prev) => ({
                  ...prev,
                  pricing_tiers: [...normalizeVendorTiers(prev.pricing_tiers), { from: (normalizeVendorTiers(prev.pricing_tiers).slice(-1)[0]?.to ?? 100), to: null, price: '' }],
                }))}
                className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-accent hover:text-accent/80"
              >
                <Plus size={11} /> Add Tier
              </button>
            </div>
            <div className="grid grid-cols-[80px_80px_100px_32px] gap-2 text-[9px] font-bold text-ink-muted uppercase tracking-widest px-1">
              <span>From Qty</span>
              <span>To Qty</span>
              <span>Unit Price</span>
              <span />
            </div>
            {normalizeVendorTiers(vendorMeta.pricing_tiers).map((tier, idx) => (
              <div key={`${tier.from}-${idx}`} className="grid grid-cols-[80px_80px_100px_32px] gap-2 items-center">
                <input
                  type="number" min="0"
                  value={tier.from ?? ''}
                  onChange={(e) => setVendorMeta((prev) => ({
                    ...prev,
                    pricing_tiers: normalizeVendorTiers(prev.pricing_tiers).map((item, itemIdx) => itemIdx === idx ? { ...item, from: e.target.value === '' ? '' : Number(e.target.value) } : item),
                  }))}
                  className="bg-overlay border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent"
                />
                <input
                  type="number" min="0"
                  value={tier.to ?? ''}
                  onChange={(e) => setVendorMeta((prev) => ({
                    ...prev,
                    pricing_tiers: normalizeVendorTiers(prev.pricing_tiers).map((item, itemIdx) => itemIdx === idx ? { ...item, to: e.target.value === '' ? null : Number(e.target.value) } : item),
                  }))}
                  placeholder="∞"
                  className="bg-overlay border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent"
                />
                <input
                  type="number" min="0" step="0.0001"
                  value={tier.price ?? ''}
                  onChange={(e) => setVendorMeta((prev) => ({
                    ...prev,
                    pricing_tiers: normalizeVendorTiers(prev.pricing_tiers).map((item, itemIdx) => itemIdx === idx ? { ...item, price: e.target.value } : item),
                  }))}
                  placeholder="0.0000"
                  className="bg-overlay border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent"
                />
                <button
                  type="button"
                  onClick={() => setVendorMeta((prev) => ({
                    ...prev,
                    pricing_tiers: normalizeVendorTiers(prev.pricing_tiers).filter((_, itemIdx) => itemIdx !== idx),
                  }))}
                  className="p-1.5 text-ink-muted hover:text-red-500 rounded-sm hover:bg-red-50"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}
          </div>
          {vendorMeta.part_link && (
            <a
              href={vendorMeta.part_link.startsWith('http') ? vendorMeta.part_link : `https://${vendorMeta.part_link}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[10px] font-bold text-accent uppercase tracking-widest hover:underline"
            >
              <Link size={11} /> Preview Part Link
            </a>
          )}
        </div>
      );
    }

    // ── PRICING TIERS field ───────────────────────────────────────────────────
    if (attr.data_type === 'pricing_tiers') {
      // stored as JSON array: [{from,to,price}]
      let tiers;
      try {
        tiers = val ? (typeof val === 'string' ? JSON.parse(val) : val) : DEFAULT_TIERS;
      } catch {
        tiers = DEFAULT_TIERS;
      }
      if (!Array.isArray(tiers) || tiers.length === 0) tiers = DEFAULT_TIERS;

      const updateTier = (i, key, raw) => {
        const next = tiers.map((t, idx) =>
          idx === i ? { ...t, [key]: raw } : t
        );
        setValue(attr.slug, JSON.stringify(next));
      };

      const addTier = () => {
        const last = tiers[tiers.length - 1];
        const newFrom = last?.to ?? 100;
        const next = [...tiers, { from: newFrom, to: null, price: '' }];
        setValue(attr.slug, JSON.stringify(next));
      };

      const removeTier = (i) => {
        const next = tiers.filter((_, idx) => idx !== i);
        setValue(attr.slug, JSON.stringify(next));
      };

      return (
        <div className="space-y-2">
          {/* Header row */}
          <div className="grid grid-cols-[1fr_1fr_1fr_32px] gap-2 text-[9px] font-bold text-ink-muted uppercase tracking-widest px-1">
            <span>From Qty</span>
            <span>To Qty</span>
            <span>Unit Price</span>
            <span />
          </div>

          {tiers.map((tier, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_32px] gap-2 items-center">
              <input
                type="number" min="0"
                value={tier.from ?? ''}
                onChange={(e) => updateTier(i, 'from', e.target.value === '' ? '' : Number(e.target.value))}
                placeholder="0"
                className="bg-surface-raised border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent transition-all"
              />
              <input
                type="number" min="0"
                value={tier.to ?? ''}
                onChange={(e) => updateTier(i, 'to', e.target.value === '' ? null : Number(e.target.value))}
                placeholder="∞"
                className="bg-surface-raised border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent transition-all"
              />
              <div className="relative">
                <input
                  type="number" min="0" step="0.0001"
                  value={tier.price ?? ''}
                  onChange={(e) => updateTier(i, 'price', e.target.value)}
                  placeholder="0.0000"
                  className="w-full bg-surface-raised border border-border pl-3 pr-10 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent transition-all"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-bold text-ink-muted uppercase">{DEFAULT_CURRENCY}</span>
              </div>
              <button
                type="button"
                onClick={() => removeTier(i)}
                className="p-1.5 text-ink-muted hover:text-red-500 transition-colors rounded-sm hover:bg-red-50"
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}

          <button
            type="button"
            onClick={addTier}
            className="flex items-center gap-1.5 text-[10px] font-bold text-accent uppercase tracking-widest hover:text-accent/80 transition-colors mt-1"
          >
            <Plus size={11} strokeWidth={3} /> Add Tier
          </button>
        </div>
      );
    }

    if (attr.slug.toLowerCase() === 'identifier / name') {
      return (
        <div className="relative">
          <input
            type="text"
            value={val}
            onChange={(e) => setValue(attr.slug, e.target.value)}
            placeholder={isEditing ? 'Enter component name...' : 'Enter a custom component name...'}
            className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent transition-all pr-10"
          />
          {!isEditing && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[9px] font-bold text-ink-muted uppercase tracking-wider pointer-events-none">
              Name
            </span>
          )}
        </div>
      );
    }

    if (attr.data_type === 'boolean') {
      return (
        <select
          value={val}
          onChange={(e) => setValue(attr.slug, e.target.value)}
          className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent focus:bg-surface-raised transition-all cursor-pointer"
        >
          <option value="">--</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      );
    }

    if (attr.data_type === 'select' && attr.options?.length) {
      return (
        <select
          value={val}
          onChange={(e) => setValue(attr.slug, e.target.value)}
          className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent focus:bg-surface-raised transition-all cursor-pointer"
        >
          <option value="">Select...</option>
          {attr.options.map((opt) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      );
    }

    if (attr.data_type === 'url') {
      return (
        <div>
          <input
            type="url"
            value={val}
            onChange={(e) => setValue(attr.slug, e.target.value)}
            placeholder="https://..."
            className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent transition-all"
          />
          {val && (
            <a
              href={val.startsWith('http') ? val : `https://${val}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 mt-2 text-[10px] font-bold text-accent hover:underline"
            >
              <Link size={11} /> Open Link
            </a>
          )}
        </div>
      );
    }

    if (attr.data_type === 'number') {
      return (
        <input
          type="number"
          value={val}
          onChange={(e) => setValue(attr.slug, e.target.value)}
          placeholder={`Enter ${attr.display_name || attr.slug}...`}
          className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent focus:bg-surface-raised transition-all"
        />
      );
    }

    if (attr.slug.toLowerCase() === 'package') {
      const filtered = PACKAGE_SUGGESTIONS.filter((p) =>
        p.toLowerCase().includes(val.toLowerCase())
      );
      return (
        <div className="relative">
          <input
            type="text"
            value={val}
            onChange={(e) => { setValue(attr.slug, e.target.value); setShowPackageSuggest(true); }}
            onFocus={() => setShowPackageSuggest(true)}
            placeholder="e.g. 0603, SOT-23, LQFP-48..."
            className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent focus:bg-surface-raised transition-all"
          />
          {showPackageSuggest && val && filtered.length > 0 && (
            <div ref={packageSuggestRef} className="absolute z-20 top-full mt-1 left-0 right-0 bg-surface-raised border border-border rounded-sm shadow-card max-h-40 overflow-y-auto custom-scrollbar">
              {filtered.map((pkg) => (
                <button
                  key={pkg}
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); setValue(attr.slug, pkg); setShowPackageSuggest(false); }}
                  className="w-full text-left px-4 py-2 text-xs font-medium text-ink-secondary hover:bg-accent/5 hover:text-accent transition-colors"
                >
                  {pkg}
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }

    if (attr.data_type === 'value') {
      const comboOpts = BASE_UNITS.flatMap((u) =>
        [{ value: u, label: u }, ...ALL_PREFIXES.filter(Boolean).map((p) => ({ value: `${p}${u}`, label: `${p}${u}` }))]
      );

      let num = val;
      let selCombo = comboOpts[0]?.value || '';

      for (const c of [...comboOpts].sort((a, b) => b.value.length - a.value.length)) {
        if (val.toLowerCase().endsWith(c.value.toLowerCase())) {
          selCombo = c.value;
          num = val.slice(0, -c.value.length);
          break;
        }
      }

      return (
        <div className="flex gap-2">
          <input
            type="text"
            value={num}
            onChange={(e) => setValue(attr.slug, `${e.target.value}${selCombo}`)}
            placeholder="Value"
            className="flex-1 w-full bg-surface-raised border border-border px-4 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent transition-all"
          />
          <select
            value={selCombo}
            onChange={(e) => setValue(attr.slug, `${num}${e.target.value}`)}
            className="bg-surface-raised border border-border px-3 py-3 rounded-sm text-xs font-bold tracking-wider text-ink-secondary outline-none cursor-pointer hover:border-border transition-all min-w-[90px]"
          >
            {comboOpts.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
      );
    }

    return (
      <div className="relative">
        <input
          type="text"
          value={val}
          onChange={(e) => setValue(attr.slug, e.target.value)}
          placeholder={`Enter ${attr.display_name || attr.slug}...`}
          className="w-full bg-surface-raised border border-border px-5 py-3 rounded-sm text-sm font-medium text-ink-primary outline-none focus:border-accent focus:bg-surface-raised transition-all pr-10"
        />
        {attr.default_unit && val && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-ink-muted uppercase tracking-wider pointer-events-none">
            {attr.default_unit}
          </span>
        )}
      </div>
    );
  };

  return createPortal(
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[90]"
      />
      <div className="fixed inset-0 flex items-center justify-center z-[100] p-4 pointer-events-none">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: 'spring', damping: 25, stiffness: 350 }}
          className="w-full max-w-2xl max-h-[85vh] bg-surface-raised rounded-2xl shadow-card flex flex-col border border-border overflow-hidden pointer-events-auto transition-colors duration-200"
        >
          {/* HEADER */}
          <header className="p-8 border-b border-border-light flex justify-between items-center bg-surface-raised sticky top-0 z-10">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-2xl font-bold tracking-tight text-ink-primary">{isEditing ? 'Edit Component' : 'Add New Component'}</h2>
                {isEditing && editComponent?.display_code && (
                  <span className="text-[10px] font-black text-accent uppercase tracking-widest font-mono border border-accent/30 px-2 py-0.5 rounded-xs">
                    {editComponent.display_code}
                  </span>
                )}
              </div>
              <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest mt-1">
                {isEditing ? `Modify ${typeName || 'component'} details` : typeName ? `Register a new ${typeName}` : 'Select a type to begin'}
              </p>
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-overlay rounded-full transition-colors group"
            >
              <X size={20} className="text-ink-muted group-hover:text-accent" />
            </button>
          </header>

          {/* FORM */}
          <div className="flex-1 overflow-y-auto p-8 bg-surface-raised custom-scrollbar">
            {/* TYPE SELECTOR */}
            <div className="mb-8">
              <label className="text-[10px] font-bold text-ink-muted uppercase tracking-widest block mb-2">
                Component Type <span className="text-red-400">*</span>
              </label>
              <select
                value={typeId}
                onChange={(e) => setTypeId(e.target.value)}
                className="w-full bg-overlay border border-border px-5 py-3 rounded-sm text-sm font-semibold text-ink-primary outline-none focus:border-accent focus:bg-surface-raised transition-all cursor-pointer"
              >
                <option value="">Select type...</option>
                {loadingTypes ? (
                  <option disabled>Loading...</option>
                ) : (
                  types?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* DYNAMIC FIELDS */}
            {loadingFields && (
              <div className="flex items-center justify-center py-16">
                <Loader2 size={22} className="animate-spin text-accent" />
              </div>
            )}

            {!loadingFields && fields.length > 0 && (
              <motion.div
                variants={containerVariants}
                initial="hidden"
                animate="visible"
                className="space-y-6"
              >
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-accent" />
                  <p className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.2em]">
                    Type Attributes
                  </p>
                </div>

                <AnimatePresence mode="popLayout">
                  {fields.map((attr) => (
                    <motion.div
                      key={attr.id || attr.slug}
                      variants={fieldVariants}
                      layout
                      exit={{ opacity: 0, scale: 0.95 }}
                    >
                      <label className="text-[10px] font-bold text-ink-muted uppercase tracking-widest block mb-2 flex items-center gap-1.5">
                        {getFieldIcon(attr.data_type)}
                        {attr.display_name || attr.slug}
                        {attr.is_required && <span className="text-red-400">*</span>}
                        {attr.default_unit && (
                          <span className="text-ink-muted italic normal-case ml-0.5 font-normal">
                            ({attr.default_unit})
                          </span>
                        )}
                      </label>
                      {renderField(attr)}
                    </motion.div>
                  ))}
                </AnimatePresence>
              </motion.div>
            )}

            {!loadingFields && typeId && fields.length === 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="py-16 text-center"
              >
                <div className="w-12 h-12 rounded-xl bg-overlay border border-border-light flex items-center justify-center mx-auto mb-4">
                  <Hash size={20} className="text-ink-muted" />
                </div>
                <p className="text-sm font-semibold text-ink-muted">
                  No attributes defined for this type.
                </p>
                <p className="text-[10px] text-ink-muted mt-1">
                  Edit the type blueprint to add fields.
                </p>
              </motion.div>
            )}
          </div>

          {/* FOOTER */}
          <footer className="shrink-0 p-6 border-t border-border-light bg-surface-raised flex flex-col gap-3">
            {mutation.isError && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 bg-red-50 border border-red-100 rounded-sm"
              >
                <p className="text-[10px] font-bold text-red-600 leading-relaxed">
                  Failed: {mutation.error?.message || 'Could not create component'}
                </p>
              </motion.div>
            )}

            <div className="flex gap-3">
              <button
                onClick={onClose}
                disabled={mutation.isPending}
                className="flex-1 border border-border text-ink-muted py-4 font-bold text-[10px] uppercase tracking-widest hover:bg-overlay transition-all disabled:opacity-50 rounded-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmit}
                disabled={mutation.isPending || !typeId}
                className="flex-1 bg-accent text-white py-4 font-bold text-[10px] uppercase tracking-widest hover:bg-accent/90 transition-all flex items-center justify-center gap-2 shadow-lg shadow-accent/20 disabled:bg-overlay disabled:shadow-none rounded-sm"
              >
                {mutation.isPending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" /> Saving...
                  </>
                ) : isEditing ? (
                  <>
                    <Save size={14} /> Save Changes
                  </>
                ) : (
                  <>
                    <Plus size={14} strokeWidth={3} /> Add Component
                  </>
                )}
              </button>
            </div>
          </footer>
        </motion.div>
      </div>
    </>,
    document.body
  );
};

export default AddComponentDrawer;
