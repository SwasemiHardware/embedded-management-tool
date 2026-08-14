import { useState, useCallback, useRef, useEffect } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useRecoilValue } from 'recoil';
import { accessTokenAtom } from '../../../state/atoms';
import {
    ArrowLeft, History, Settings, FileText, Edit3,
    Plus, Minus, Hash, Layers, Link, Ruler, Loader2,
    Store, Star, StarOff, Trash2, Globe, Mail, ExternalLink,
    CircuitBoard, Cpu, Box, Upload, Download, X, Eye,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';


const API_BASE = 'http://localhost:8000';
const PROMINENT_SPECS = ['Available Qty', 'Identifier / Name'];
import { useApi } from '../../../hooks/useApi';
import { useToastContext } from '../../../hooks/useToastContext';
import AddComponentDrawer from '../components/AddComponentDrawer';
import StepViewer from './StepViewer';

const FIELD_ICONS = {
  select: <Layers size={14} />,
  file: <FileText size={14} />,
  url: <Link size={14} />,
  unit: <Ruler size={14} />,
  boolean: <Hash size={14} />,
};
const getIcon = (type) => FIELD_ICONS[type] || <Hash size={14} />;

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

const FILE_CATEGORIES = [
    { key: 'symbol',   label: 'Symbol',   icon: CircuitBoard, accept: '.SchLib,.IntLib' },
    { key: 'footprint', label: 'Footprint', icon: Cpu,         accept: '.PcbLib,.IntLib' },
    { key: '3d_model', label: '3D Model',  icon: Box,          accept: '.step,.stp,.stl,.obj,.3dm' },
];

const formatFileSize = (bytes) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

const ComponentDetailPage = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const { callApi } = useApi();
    const { addToast } = useToastContext();
    const queryClient = useQueryClient();

    const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') === 'design' ? 'design' : 'specs');
    const [isAdjusting, setIsAdjusting] = useState(false);
    const [adjustmentType, setAdjustmentType] = useState('out');
    const [adjustQty, setAdjustQty] = useState('');
    const [adjustNote, setAdjustNote] = useState('');
    const [adjustVendorId, setAdjustVendorId] = useState('');
    const [adjustUnitPrice, setAdjustUnitPrice] = useState('');
    const [inReason, setInReason] = useState('restock');
    const [returnedBy, setReturnedBy] = useState('');

    const [editComponent, setEditComponent] = useState(null);
    const [fetchingData, setFetchingData] = useState(false);
    const [fetchStatus, setFetchStatus] = useState(() => {
        const cached = queryClient.getQueryData(['component', id]);
        return cached?.attributes?.Scraped_Specs || cached?.attributes?.Datasheet_URL ? 'success' : null;
    });
    const [scrapedSpecs, setScrapedSpecs] = useState(null);
    const [datasheetUrl, setDatasheetUrl] = useState('');

    const updateComponentMutation = useMutation({
        mutationFn: (newAttrs) => {
            const currentAttrs = component?.attributes || {};
            return callApi(`/components/${id}`, {
                method: 'PUT',
                body: JSON.stringify({ attributes: { ...currentAttrs, ...newAttrs } }),
            });
        },
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['component', id] });
        },
    });

    const DEFAULT_VENDOR_TIERS = [
        { from: 1, to: 10, price: '' },
        { from: 10, to: 50, price: '' },
        { from: 50, to: 100, price: '' },
        { from: 100, to: null, price: '' },
    ];

    const EMPTY_VENDOR_FORM = {
        vendor_id: '', vendor_part_number: '', part_link: '',
        currency: 'INR', min_order_qty: 1, lead_time_days: '', notes: '',
        pricing_tiers: DEFAULT_VENDOR_TIERS,
        is_preferred: false,
    };

    // Vendor pricing form state
    const [showVendorForm, setShowVendorForm] = useState(false);
    const [editingVendorId, setEditingVendorId] = useState(null);
    const [vendorForm, setVendorForm] = useState(EMPTY_VENDOR_FORM);

    const { data: component, isLoading: loadingComp } = useQuery({
        queryKey: ['component', id],
        queryFn: () => callApi(`/components/${id}`),
        enabled: !!id,
    });

    const { data: typeDef } = useQuery({
        queryKey: ['type-def', component?.type_id],
        queryFn: () => callApi(`/component-types/${component.type_id}`),
        enabled: !!component?.type_id,
    });

    const { data: transactions = [], isLoading: loadingTx } = useQuery({
        queryKey: ['transactions', id],
        queryFn: () => callApi(`/inventory-transactions/${id}`),
        enabled: !!id,
    });

    const { data: componentVendors = [], isLoading: loadingVendors } = useQuery({
        queryKey: ['component-vendors', id],
        queryFn: () => callApi(`/vendors/component/${id}`),
        enabled: !!id,
    });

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

    const { data: syncData, isLoading: loadingFiles } = useQuery({
        queryKey: ['altium-sync', id],
        queryFn: () => callApi(`/altium/sync-preview/${id}`),
        enabled: !!id,
    });
    const componentFiles = syncData?.files || [];

    const [previewModal, setPreviewModal] = useState(null);

    const deleteFileMutation = useMutation({
        mutationFn: (fileId) => callApi(`/component-files/${fileId}`, { method: 'DELETE' }),
        onSuccess: () => queryClient.invalidateQueries({ queryKey: ['altium-sync', id] }),
    });

    const { data: allVendors = [] } = useQuery({
        queryKey: ['vendors'],
        queryFn: () => callApi('/vendors/'),
    });

    const txMutation = useMutation({
        mutationFn: (payload) =>
            callApi('/inventory-transactions/', {
                method: 'POST',
                body: JSON.stringify(payload),
            }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['transactions', id] });
            queryClient.invalidateQueries({ queryKey: ['component', id] });
            setIsAdjusting(false);
            setAdjustQty('');
            setAdjustNote('');
            setAdjustVendorId('');
            setAdjustUnitPrice('');
        },
    });

    const resetVendorForm = () => {
        setVendorForm(EMPTY_VENDOR_FORM);
        setEditingVendorId(null);
        setShowVendorForm(false);
    };

    const addVendorMutation = useMutation({
        mutationFn: (payload) => callApi(`/vendors/component/${id}`, { method: 'POST', body: JSON.stringify(payload) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['component-vendors', id] });
            queryClient.invalidateQueries({ queryKey: ['component', id] });
            queryClient.invalidateQueries({ queryKey: ['components'] });
            queryClient.invalidateQueries({ queryKey: ['vendors'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
            resetVendorForm();
        },
    });

    const updateVendorMutation = useMutation({
        mutationFn: ({ entryId, payload }) => callApi(`/vendors/component-entry/${entryId}`, { method: 'PUT', body: JSON.stringify(payload) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['component-vendors', id] });
            queryClient.invalidateQueries({ queryKey: ['component', id] });
            queryClient.invalidateQueries({ queryKey: ['components'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
            resetVendorForm();
        },
    });

    const startEditVendor = (cv) => {
        setEditingVendorId(cv.id);
        setShowVendorForm(true);
        setVendorForm({
            vendor_id: cv.vendor_id,
            vendor_part_number: cv.vendor_part_number || '',
            part_link: cv.part_link || '',
            currency: cv.currency || 'INR',
            min_order_qty: cv.min_order_qty || 1,
            lead_time_days: cv.lead_time_days != null ? String(cv.lead_time_days) : '',
            notes: cv.notes || '',
            pricing_tiers: normalizeVendorTiers(cv.pricing_tiers || DEFAULT_VENDOR_TIERS),
            is_preferred: !!cv.is_preferred,
        });
    };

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

    const saveVendorForm = (overrides, entryIdOverride) => {
        const formData = entryIdOverride ? overrides : { ...vendorForm, ...overrides };
        const targetEntryId = entryIdOverride || editingVendorId;
        const payload = {
            vendor_part_number: formData.vendor_part_number || null,
            part_link: formData.part_link || null,
            currency: formData.currency || 'INR',
            min_order_qty: formData.min_order_qty ? parseInt(formData.min_order_qty, 10) : 1,
            lead_time_days: formData.lead_time_days ? parseInt(formData.lead_time_days, 10) : null,
            notes: formData.notes || null,
            pricing_tiers: normalizeVendorTiers(formData.pricing_tiers),
            is_preferred: formData.is_preferred,
        };
        if (targetEntryId) {
            updateVendorMutation.mutate({ entryId: targetEntryId, payload: { ...payload, vendor_id: formData.vendor_id } });
        } else {
            if (!formData.vendor_id) return;
            addVendorMutation.mutate({ ...payload, vendor_id: formData.vendor_id });
        }
    };

    const submitVendorForm = (e) => {
        e.preventDefault();
        saveVendorForm();
    };

    const handleFetchData = async () => {
        const formLink = vendorForm.part_link?.trim();
        const prefVendor = componentVendors.find((cv) => cv.is_preferred && cv.part_link);
        const prefLink = prefVendor?.part_link?.trim();

        const urlsToScrape = [];
        if (formLink) urlsToScrape.push({ url: formLink });
        if (prefLink && prefLink !== formLink) urlsToScrape.push({ url: prefLink });

        if (urlsToScrape.length === 0) {
            addToast('No vendor link available to fetch data from', 'error');
            return;
        }

        setFetchingData(true);
        setFetchStatus(null);
        setScrapedSpecs(null);
        setDatasheetUrl('');

        try {
            const results = await Promise.all(
                urlsToScrape.map(({ url }) =>
                    callApi('/scraper/price', {
                        method: 'POST',
                        body: JSON.stringify({ url, refresh: true }),
                    })
                )
            );

            let mergedSpecs = {};
            let mergedDatasheet = '';
            let formUpdates = {};

            for (const result of results) {
                if (result.scraped_specs && Object.keys(result.scraped_specs).length > 0) {
                    mergedSpecs = { ...mergedSpecs, ...result.scraped_specs };
                }

                if (result.datasheet_url && !mergedDatasheet) {
                    mergedDatasheet = result.datasheet_url;
                }

                const sku = result.sku || result.mpn || '';
                const scrapedTiers = result.tiered_pricing || [];
                const price = result.price;

                if (sku) formUpdates.vendor_part_number = sku;

                let tiers = scrapedTiers;
                if (price != null && tiers.length === 0) {
                    tiers = [{ min_qty: 1, max_qty: null, price }];
                }
                if (tiers.length > 0) {
                    formUpdates.pricing_tiers = tiers.map((t) => ({
                        from: t.min_qty ?? 1,
                        to: t.max_qty ?? null,
                        price: t.price != null ? String(t.price) : '',
                    }));
                }
            }

            setVendorForm((prev) => ({ ...prev, ...formUpdates }));
            setScrapedSpecs(mergedSpecs);
            setDatasheetUrl(mergedDatasheet);

            if (Object.keys(mergedSpecs).length > 0 || mergedDatasheet) {
                const updatePayload = {};
                if (Object.keys(mergedSpecs).length > 0) updatePayload.Scraped_Specs = mergedSpecs;
                if (mergedDatasheet) updatePayload.Datasheet_URL = mergedDatasheet;
                await updateComponentMutation.mutateAsync(updatePayload);
            }

            // Save scraped vendor data — both buttons use same path
            if (vendorForm.vendor_id) {
                saveVendorForm(formUpdates);
            } else if (prefVendor) {
                const fullUpdates = {
                    vendor_id: prefVendor.vendor_id || vendorForm.vendor_id,
                    vendor_part_number: prefVendor.vendor_part_number || '',
                    part_link: prefVendor.part_link || vendorForm.part_link || '',
                    currency: prefVendor.currency || 'INR',
                    min_order_qty: prefVendor.min_order_qty || 1,
                    lead_time_days: prefVendor.lead_time_days != null ? String(prefVendor.lead_time_days) : '',
                    notes: prefVendor.notes || '',
                    pricing_tiers: normalizeVendorTiers(prefVendor.pricing_tiers || DEFAULT_VENDOR_TIERS),
                    is_preferred: !!prefVendor.is_preferred,
                    ...formUpdates,
                };
                saveVendorForm(fullUpdates, prefVendor.id);
            }

            setFetchStatus('success');
            addToast('Product data fetched successfully', 'success');
        } catch (e) {
            setFetchStatus('failed');
            addToast(`Fetch failed: ${e.message}`, 'error');
        } finally {
            setFetchingData(false);
        }
    };

    const deleteVendorEntryMutation = useMutation({
        mutationFn: (entryId) => callApi(`/vendors/component-entry/${entryId}`, { method: 'DELETE' }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['component-vendors', id] });
            queryClient.invalidateQueries({ queryKey: ['component', id] });
            queryClient.invalidateQueries({ queryKey: ['components'] });
            queryClient.invalidateQueries({ queryKey: ['vendors'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
        },
    });

    const setPreferredMutation = useMutation({
        mutationFn: (entryId) => callApi(`/vendors/component-entry/${entryId}`, { method: 'PUT', body: JSON.stringify({ is_preferred: true }) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['component-vendors', id] });
            queryClient.invalidateQueries({ queryKey: ['component', id] });
            queryClient.invalidateQueries({ queryKey: ['components'] });
            queryClient.invalidateQueries({ queryKey: ['inventory'] });
        },
    });

    const handleAdjust = () => {
        const qty = parseInt(adjustQty, 10);
        if (!qty || qty <= 0) return;
        const change = adjustmentType === 'OUT' ? -qty : qty;

        const isRestock = adjustmentType === 'IN' && inReason === 'restock';
        const isReturn = adjustmentType === 'IN' && inReason === 'return';

        txMutation.mutate({
            component_id: id,
            quantity_change: change,
            note: adjustNote || null,
            vendor_id: isRestock ? (adjustVendorId || null) : null,
            unit_price: isRestock ? (adjustUnitPrice ? parseFloat(adjustUnitPrice) : null) : null,
            person_name: isReturn ? (returnedBy || null) : null,
        });
    };

    const compAttrs = component?.attributes || {};
    const displaySpecs = scrapedSpecs || compAttrs?.Scraped_Specs || null;
    const displayDatasheet = datasheetUrl || compAttrs?.Datasheet_URL || '';
    const attrMap = {};
    (typeDef?.attributes || []).forEach((a) => {
        attrMap[a.slug] = a;
    });

    const normalizeLink = (value) => {
        if (!value) return '';
        return value.startsWith('http://') || value.startsWith('https://') ? value : `https://${value}`;
    };

    if (loadingComp) {
        return (
            <div className="px-6 pb-10 flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 size={28} className="animate-spin text-accent" />
                    <p className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">Loading component...</p>
                </div>
            </div>
        );
    }

    if (!component) {
        return (
            <div className="px-6 pb-10">
                <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-ink-muted hover:text-accent transition-colors mb-8">
                    <ArrowLeft size={18} /> <span className="text-[10px] font-bold uppercase tracking-widest">Back</span>
                </button>
                <p className="text-lg font-semibold text-ink-muted">Component not found</p>
            </div>
        );
    }

    const name = compAttrs['Identifier / Name'] || 'Unnamed';
    const pkg = compAttrs['Package'] || '';
    const qty = Number(compAttrs['Available Qty'] || 0);
    const desc = compAttrs.description || compAttrs.Description || '';

    return (
        <div className="px-6 pb-10 transition-colors duration-300">
            {/* BREADCRUMB */}
            <nav className="flex items-center gap-4 mb-8">
                <button
                    onClick={() => navigate(-1)}
                    className="p-2 hover:bg-overlay rounded-full transition-colors group"
                >
                    <ArrowLeft size={20} className="text-ink-muted group-hover:text-accent" />
                </button>
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-muted">
                    <span>Inventory</span>
                    <span>/</span>
                    <span className="text-ink-primary">{component.type_name || 'Component'}</span>
                    {component.display_code && <><span>/</span><span className="text-accent">{component.display_code}</span></>}
                </div>
            </nav>

            {/* HERO HEADER */}
            <header className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 mb-12">
                <div>
                    <div className="flex items-center gap-3 mb-2">
                        {pkg && (
                            <span className="bg-blue-50 text-accent text-[9px] font-black uppercase tracking-widest px-2 py-1 rounded-xs border border-blue-100">
                                {pkg}
                            </span>
                        )}
                        <span className="text-[9px] font-black text-ink-muted uppercase tracking-widest px-2 py-1 rounded-xs border border-border font-mono">
                            {component.display_code || '—'}
                        </span>
                    </div>
                    <h1 className="text-5xl font-bold tracking-tightest text-ink-primary">{name}</h1>
                </div>

                {/* STOCK CONTROL */}
                <div className="flex items-center gap-4 bg-surface-raised p-2 rounded-xl border border-border shadow-panel transition-colors duration-300">
                    <div className="px-4 border-r border-border">
                        <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-1">Current Stock</p>
                        <p className={`text-2xl font-mono font-bold leading-none ${qty === 0 ? 'text-red-500 animate-pulse' : 'text-ink-primary'}`}>
                            {qty.toLocaleString()}
                        </p>
                    </div>
                    <div className="flex gap-1 pr-1">
                        <button
                            onClick={() => { setAdjustmentType('OUT'); setAdjustNote(''); setIsAdjusting(true); }}
                            className="p-3 bg-surface-raised border border-border hover:border-red-200 text-ink-muted hover:text-red-500 transition-all rounded-sm active:scale-90"
                            title="Remove Stock"
                        >
                            <Minus size={18} strokeWidth={2.5} />
                        </button>
                        <button
                            onClick={() => {
                                setAdjustmentType('IN');
                                setInReason('restock');
                                setReturnedBy('');
                                setAdjustNote('');
                                const preferred = componentVendors.find(entry => entry.is_preferred);
                                const vid = preferred?.vendor_id || '';
                                setAdjustVendorId(vid);
                                const parsedQty = parseInt(adjustQty, 10);
                                setAdjustUnitPrice(getVendorPriceAuto(vid, parsedQty > 0 ? parsedQty : 0));
                                setIsAdjusting(true);
                            }}
                            className="p-3 bg-surface-raised border border-border hover:border-emerald-200 text-ink-muted hover:text-emerald-500 transition-all rounded-sm active:scale-90"
                            title="Add Stock"
                        >
                            <Plus size={18} strokeWidth={2.5} />
                        </button>
                    </div>
                    <button
                        onClick={() => setEditComponent(component)}
                        className="p-3 bg-surface-raised border border-border hover:border-accent/30 text-ink-muted hover:text-accent transition-all rounded-sm active:scale-90"
                        title="Edit Component"
                    >
                        <Edit3 size={18} />
                    </button>
                </div>
            </header>

            {/* TABS */}
            <div className="flex gap-4 sm:gap-12 border-b border-border mb-6 sm:mb-12 overflow-x-auto whitespace-nowrap">
                {[
                    { id: 'specs', label: 'Technical Specs', icon: <Settings size={18} /> },
                    { id: 'vendors', label: 'Vendors & Pricing', icon: <Store size={14} /> },
                    { id: 'history', label: 'Stock Ledger', icon: <History size={14} /> },
                    { id: 'design', label: 'Design Files', icon: <CircuitBoard size={14} /> },
                ].map((tab) => (
                    <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`flex items-center gap-1.5 sm:gap-2 py-3 sm:py-4 text-[10px] font-bold uppercase tracking-[0.2em] transition-all relative shrink-0 ${
                            activeTab === tab.id ? 'text-accent' : 'text-ink-muted hover:text-ink-secondary'
                        }`}
                    >
                        {tab.icon} {tab.label}
                        {activeTab === tab.id && (
                            <motion.div layoutId="activeTab" className="absolute bottom-0 left-0 right-0 h-0.5 bg-accent" />
                        )}
                    </button>
                ))}
            </div>

            <main className="pb-24">
                <AnimatePresence mode="wait">
                {/* VENDORS TAB */}
                {activeTab === 'vendors' && (
                    <motion.div key="vendors" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="max-w-5xl space-y-6">

                        {/* Add Vendor Pricing Panel */}
                        <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-6 transition-colors duration-300">
                            <div className="flex items-center justify-between mb-5">
                                <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest">Add Vendor / Pricing</p>
                                <button
                                    onClick={() => showVendorForm ? resetVendorForm() : setShowVendorForm(true)}
                                    className="flex items-center gap-1.5 text-accent hover:text-accent/80 text-[10px] font-bold uppercase tracking-widest transition-colors"
                                >
                                    {showVendorForm ? 'Cancel' : <><Plus size={12} /> Add Vendor</>}
                                </button>
                            </div>

                            {showVendorForm && (
                                <form onSubmit={submitVendorForm} className="border-t border-border-light pt-5 space-y-4">
                                    <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest">
                                        {editingVendorId ? 'Edit Vendor / Pricing' : 'New Vendor / Pricing'}
                                    </p>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                        <div>
                                            <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Vendor *</label>
                                            <select
                                                required
                                                value={vendorForm.vendor_id}
                                                onChange={e => {
                                                    const nextVendorId = e.target.value;
                                                    const matchedEntry = componentVendors.find((entry) => String(entry.vendor_id) === String(nextVendorId));

                                                    setVendorForm((prev) => ({
                                                        ...prev,
                                                        vendor_id: nextVendorId,
                                                        vendor_part_number: matchedEntry?.vendor_part_number || prev.vendor_part_number || '',
                                                        part_link: matchedEntry?.part_link || prev.part_link || '',
                                                        currency: matchedEntry?.currency || prev.currency || 'INR',
                                                        min_order_qty: matchedEntry?.min_order_qty || prev.min_order_qty || 1,
                                                        lead_time_days: matchedEntry?.lead_time_days != null ? String(matchedEntry.lead_time_days) : prev.lead_time_days || '',
                                                        notes: matchedEntry?.notes || prev.notes || '',
                                                        is_preferred: matchedEntry?.is_preferred ?? prev.is_preferred ?? false,
                                                    }));
                                                }}
                                                className="w-full bg-overlay border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans disabled:opacity-60"
                                            >
                                                <option value="">Select vendor...</option>
                                                {allVendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                                            </select>
                                            {allVendors.length === 0 && <p className="text-[10px] text-amber-500 mt-1">No vendors yet — <a href="/vendors" className="underline">create one first</a></p>}
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Vendor Part Number</label>
                                            <input type="text" value={vendorForm.vendor_part_number} onChange={e => setVendorForm({...vendorForm, vendor_part_number: e.target.value})} placeholder="e.g. 581-BC847B" className="w-full bg-overlay border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans" />
                                        </div>
                                        <div className="md:col-span-2">
                                            <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Part Link</label>
                                            <div className="flex gap-2">
                                                <input type="url" value={vendorForm.part_link} onChange={e => setVendorForm({...vendorForm, part_link: e.target.value})} placeholder="https://vendor.com/product/..." className="flex-1 bg-overlay border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans" />
                                                <button
                                                    type="button"
                                                    onClick={handleFetchData}
                                                    disabled={fetchingData}
                                                    className="px-3 py-2.5 bg-accent hover:bg-accent/90 text-white text-[10px] font-bold uppercase tracking-widest rounded-sm transition-all disabled:opacity-50 shrink-0 flex items-center gap-1.5"
                                                >
                                                    {fetchingData ? <Loader2 size={13} className="animate-spin" /> : 'Fetch Data'}
                                                    {!fetchingData && fetchStatus === 'success' && <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />}
                                                    {!fetchingData && fetchStatus === 'failed' && <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                                        <div>
                                            <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Currency</label>
                                            <select value={vendorForm.currency} onChange={e => setVendorForm({...vendorForm, currency: e.target.value})} className="w-full bg-overlay border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans">
                                                {['INR','USD','EUR','GBP','CNY','JPY'].map(c => <option key={c} value={c}>{c}</option>)}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Min Order Qty</label>
                                            <input type="number" min="1" value={vendorForm.min_order_qty} onChange={e => setVendorForm({...vendorForm, min_order_qty: e.target.value})} className="w-full bg-overlay border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans" />
                                        </div>
                                        <div>
                                            <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Lead Time (Days)</label>
                                            <input type="number" min="0" value={vendorForm.lead_time_days} onChange={e => setVendorForm({...vendorForm, lead_time_days: e.target.value})} placeholder="7" className="w-full bg-overlay border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans" />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Notes</label>
                                        <input type="text" value={vendorForm.notes} onChange={e => setVendorForm({...vendorForm, notes: e.target.value})} placeholder="e.g. Tape & Reel, Bulk pricing available" className="w-full bg-overlay border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans" />
                                    </div>

                                    <div className="border border-border-light rounded-lg p-4 bg-overlay/60 space-y-3">
                                        <div className="flex items-center justify-between gap-3">
                                            <div>
                                                <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest">Price Tiers</p>
                                                <p className="text-[10px] text-ink-muted">Quantity-break prices for this vendor</p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => setVendorForm((prev) => ({
                                                    ...prev,
                                                    pricing_tiers: [...normalizeVendorTiers(prev.pricing_tiers), { from: (normalizeVendorTiers(prev.pricing_tiers).slice(-1)[0]?.to ?? 100), to: null, price: '' }],
                                                }))}
                                                className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-accent hover:text-accent/80"
                                            >
                                                <Plus size={11} /> Add Tier
                                            </button>
                                        </div>
                                        <div className="grid grid-cols-[90px_90px_120px_32px] gap-2 text-[9px] font-bold text-ink-muted uppercase tracking-widest px-1">
                                            <span>From Qty</span>
                                            <span>To Qty</span>
                                            <span>Unit Price</span>
                                            <span />
                                        </div>
                                        {normalizeVendorTiers(vendorForm.pricing_tiers).map((tier, idx) => (
                                            <div key={`${tier.from}-${idx}`} className="grid grid-cols-[90px_90px_120px_32px] gap-2 items-center">
                                                <input
                                                    type="number" min="0"
                                                    value={tier.from ?? ''}
                                                    onChange={(e) => setVendorForm((prev) => ({
                                                        ...prev,
                                                        pricing_tiers: normalizeVendorTiers(prev.pricing_tiers).map((item, itemIdx) => itemIdx === idx ? { ...item, from: e.target.value === '' ? '' : Number(e.target.value) } : item),
                                                    }))}
                                                    className="bg-surface-raised border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent"
                                                />
                                                <input
                                                    type="number" min="0"
                                                    value={tier.to ?? ''}
                                                    onChange={(e) => setVendorForm((prev) => ({
                                                        ...prev,
                                                        pricing_tiers: normalizeVendorTiers(prev.pricing_tiers).map((item, itemIdx) => itemIdx === idx ? { ...item, to: e.target.value === '' ? null : Number(e.target.value) } : item),
                                                    }))}
                                                    placeholder="∞"
                                                    className="bg-surface-raised border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent"
                                                />
                                                <input
                                                    type="number" min="0" step="0.0001"
                                                    value={tier.price ?? ''}
                                                    onChange={(e) => setVendorForm((prev) => ({
                                                        ...prev,
                                                        pricing_tiers: normalizeVendorTiers(prev.pricing_tiers).map((item, itemIdx) => itemIdx === idx ? { ...item, price: e.target.value } : item),
                                                    }))}
                                                    placeholder="0.0000"
                                                    className="bg-surface-raised border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent"
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => setVendorForm((prev) => ({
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
                                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                                        <label className="flex items-center gap-2 text-xs font-semibold text-ink-secondary cursor-pointer">
                                            <input type="checkbox" checked={vendorForm.is_preferred} onChange={e => setVendorForm({...vendorForm, is_preferred: e.target.checked})} className="accent-accent" />
                                            Preferred vendor
                                        </label>
                                        <button
                                            type="submit"
                                            disabled={(addVendorMutation.isPending || updateVendorMutation.isPending) || (!editingVendorId && !vendorForm.vendor_id)}
                                            className="min-w-[120px] px-6 py-3 bg-accent hover:bg-accent/90 text-white text-[10px] font-bold uppercase tracking-widest rounded-sm transition-all disabled:opacity-50"
                                        >
                                            {(addVendorMutation.isPending || updateVendorMutation.isPending) ? 'Saving...' : (editingVendorId ? 'Save Changes' : 'Add Vendor')}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>

                        {/* Vendor Pricing Table */}
                        {loadingVendors ? (
                            <div className="flex justify-center py-16"><Loader2 size={22} className="animate-spin text-accent" /></div>
                        ) : componentVendors.length === 0 ? (
                            <div className="py-16 text-center text-ink-muted">
                                <Store size={32} className="mx-auto mb-3 text-ink-muted" />
                                <p className="text-sm font-semibold">No vendors linked yet</p>
                                <p className="text-[10px] mt-1">Add a vendor above to start tracking pricing.</p>
                            </div>
                        ) : (
                            <div className="bg-surface-raised border border-border rounded-xl shadow-panel overflow-hidden transition-colors duration-300">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-overlay border-b border-border text-[10px] font-bold text-ink-muted uppercase tracking-widest">
                                            <th className="p-4">Vendor</th>
                                            <th className="p-4">Part Number</th>
                                            <th className="p-4 text-right">Unit Price</th>
                                            <th className="p-4 text-center">MOQ</th>
                                            <th className="p-4 text-center">Lead Time</th>
                                            <th className="p-4">Notes</th>
                                            <th className="p-4 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {componentVendors.map(cv => (
                                            <tr key={cv.id} className={`border-b border-border-light hover:bg-overlay transition-colors ${cv.is_preferred ? 'bg-emerald-50/40' : ''}`}>
                                                <td className="p-4">
                                                    <div className="flex items-center gap-2">
                                                        {cv.is_preferred && <Star size={12} className="text-amber-400 fill-amber-400 shrink-0" />}
                                                        <div>
                                                            <p className="text-sm font-bold text-ink-primary">{cv.vendor_name}</p>
                                                            {cv.vendor_website && (
                                                                <a href={normalizeLink(cv.vendor_website)} target="_blank" rel="noopener noreferrer" className="text-[10px] text-accent hover:underline flex items-center gap-1">
                                                                    <Globe size={10} /> {cv.vendor_website.replace(/^https?:\/\//, '').split('/')[0]}
                                                                </a>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="p-4 font-mono text-xs text-ink-secondary">{cv.vendor_part_number || '—'}</td>
                                                <td className="p-4 text-right">
                                                    {cv.unit_price != null ? (
                                                        <span className="text-sm font-bold text-ink-primary">
                                                            {cv.currency === 'INR' ? '₹' : cv.currency} {parseFloat(cv.unit_price).toFixed(4)}
                                                        </span>
                                                    ) : <span className="text-ink-muted">—</span>}
                                                </td>
                                                <td className="p-4 text-center text-sm text-ink-secondary">{cv.min_order_qty || 1}</td>
                                                <td className="p-4 text-center">
                                                    {cv.lead_time_days != null ? (
                                                        <span className="text-xs font-medium text-ink-secondary">{cv.lead_time_days}d</span>
                                                    ) : <span className="text-ink-muted text-xs">—</span>}
                                                </td>
                                                <td className="p-4 text-xs text-ink-secondary max-w-[160px] truncate">{cv.notes || '—'}</td>
                                                <td className="p-4">
                                                    <div className="flex items-center justify-end gap-1">
                                                        {cv.part_link ? (
                                                            <a href={normalizeLink(cv.part_link)} target="_blank" rel="noopener noreferrer" title="Open product link" className="p-1.5 text-ink-muted hover:text-accent transition-colors">
                                                                <ExternalLink size={14} />
                                                            </a>
                                                        ) : null}
                                                        <button title="Edit" onClick={() => startEditVendor(cv)} className="p-1.5 text-ink-muted hover:text-accent transition-colors">
                                                            <Edit3 size={14} />
                                                        </button>
                                                        {!cv.is_preferred && (
                                                            <button title="Set as Preferred" onClick={() => setPreferredMutation.mutate(cv.id)} className="p-1.5 text-ink-muted hover:text-amber-400 transition-colors">
                                                                <StarOff size={14} />
                                                            </button>
                                                        )}
                                                        <button title="Delete" onClick={() => { if (window.confirm('Remove this vendor pricing?')) deleteVendorEntryMutation.mutate(cv.id); }} className="p-1.5 text-ink-muted hover:text-red-500 transition-colors">
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </motion.div>
                )}

                {/* SPECS TAB — bento grid layout */}
                {activeTab === 'specs' && (
                    <motion.div key="specs" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="space-y-8">
                        {desc && (
                            <div className="bg-surface-raised border border-border p-6 rounded-xl shadow-panel transition-colors duration-300">
                                <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-2">General Description</p>
                                <p className="text-sm text-ink-secondary leading-relaxed max-w-3xl">{desc}</p>
                            </div>
                        )}

                        {(() => {
                            const prefVendor = componentVendors.find((cv) => cv.is_preferred && cv.part_link);
                            const hasPrefLink = !!prefVendor;
                            return hasPrefLink && (
                                <div className="flex items-center justify-end">
                                    <button
                                        onClick={handleFetchData}
                                        disabled={fetchingData}
                                        className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-widest border border-border px-4 py-2 rounded-sm text-ink-secondary hover:bg-overlay hover:border-accent/40 transition-all disabled:opacity-50"
                                    >
                                        {fetchingData ? <Loader2 size={14} className="animate-spin" /> : <ExternalLink size={14} />}
                                        {fetchingData ? 'Fetching...' : 'Fetch Data'}
                                        {!fetchingData && fetchStatus === 'success' && <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />}
                                        {!fetchingData && fetchStatus === 'failed' && <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />}
                                    </button>
                                </div>
                            );
                        })()}

                        {(() => {
                            const entries = Object.entries(compAttrs).filter(([slug, value]) => {
                                if (!value && value !== 0) return false;
                                if (['vendor_part_number', 'vendor_unit_price', 'vendor_currency', 'vendor_min_order_qty', 'vendor_lead_time_days', 'vendor_notes', 'part_link', 'vendor_pricing_tiers', 'Scraped_Specs'].includes(slug)) return false;
                                if (!value && value !== 0) return false;
                                return true;
                            });

                            const coreSlugs = ['Identifier / Name', 'Available Qty', 'Package'];
                            const coreEntries = entries.filter(([slug]) => coreSlugs.includes(slug));
                            const specEntries = entries.filter(([slug]) => !coreSlugs.includes(slug));

                            const renderCard = ([slug, value], span = '') => {
                                const def = attrMap[slug];
                                const dataType = def?.data_type;

                                if (dataType === 'url') {
                                    const href = String(value).startsWith('http') ? value : `https://${value}`;
                                    return (
                                        <div key={slug} className={`${span || 'sm:col-span-2'} group bg-surface-raised border border-border p-6 rounded-xl shadow-panel hover:shadow-card hover:border-accent/40 transition-all duration-300`}>
                                            <div className="flex justify-between items-start mb-2">
                                                <p className="text-[9px] font-bold text-ink-muted uppercase tracking-widest">{def?.display_name || slug}</p>
                                                <div className="p-1.5 bg-overlay text-ink-muted rounded-xs"><Link size={14} /></div>
                                            </div>
                                            <a href={href} target="_blank" rel="noopener noreferrer" className="text-sm font-bold text-accent hover:underline flex items-center gap-1.5 break-all">
                                                <ExternalLink size={12} /> {value}
                                            </a>
                                        </div>
                                    );
                                }

                                if (dataType === 'pricing_tiers') {
                                    let tiers = value;
                                    if (typeof tiers === 'string') { try { tiers = JSON.parse(tiers); } catch { tiers = []; } }
                                    if (!Array.isArray(tiers) || tiers.length === 0) return null;
                                    return (
                                        <div key={slug} className="col-span-full bg-surface-raised border border-border p-6 rounded-xl shadow-panel">
                                            <p className="text-[9px] font-bold text-ink-muted uppercase tracking-widest mb-4">{def?.display_name || slug}</p>
                                            <div className="grid grid-cols-3 gap-2 text-[9px] font-bold text-ink-muted uppercase tracking-widest mb-2 px-1">
                                                <span>From Qty</span><span>To Qty</span><span>Unit Price</span>
                                            </div>
                                            {tiers.map((t, i) => (
                                                <div key={i} className="grid grid-cols-3 gap-2 px-1 py-1.5 border-b border-border-light last:border-0">
                                                        <span className="text-sm font-mono text-ink-primary">{t.from ?? 0}</span>
                                                            <span className="text-sm font-mono text-ink-primary">{t.to ?? '∞'}</span>
                                                    <span className="text-sm font-bold font-mono text-emerald-700">{t.price ? `₹ ${parseFloat(t.price).toFixed(4)}` : '—'}</span>
                                                </div>
                                            ))}
                                        </div>
                                    );
                                }

                                if (dataType === 'vendor') {
                                    const vendorObj = allVendors.find((v) => String(v.id) === String(value));
                                    const vendorEntry = componentVendors.find((entry) => String(entry.vendor_id) === String(value));
                                    const displayVal = vendorObj?.name || value;
                                    const priceLabel = vendorEntry?.unit_price != null
                                        ? `${vendorEntry.currency === 'INR' ? '₹' : (vendorEntry.currency || '₹')} ${parseFloat(vendorEntry.unit_price).toFixed(4)}`
                                        : null;
                                    return (
                                        <div key={slug} className="sm:col-span-2 lg:col-span-2 group bg-surface-raised border border-border p-6 rounded-xl shadow-panel hover:shadow-card hover:border-accent/40 transition-all duration-300">
                                            <div className="flex justify-between items-start mb-2">
                                                <p className="text-[9px] font-bold text-ink-muted uppercase tracking-widest">{def?.display_name || slug}</p>
                                                <div className="p-1.5 bg-overlay text-ink-muted rounded-xs"><Store size={14} /></div>
                                            </div>
                                            <span className="text-xl font-bold text-ink-primary tracking-tight">{displayVal}</span>
                                            {vendorObj?.website && (
                                                <a href={normalizeLink(vendorObj.website)} target="_blank" rel="noopener noreferrer" className="block text-[10px] text-accent hover:underline mt-1">{vendorObj.website.replace(/^https?:\/\//, '')}</a>
                                            )}
                                            {vendorEntry?.vendor_part_number && (
                                                <p className="text-[10px] text-ink-secondary mt-1">Part number: {vendorEntry.vendor_part_number}</p>
                                            )}
                                            {priceLabel && (
                                                <p className="text-[10px] font-bold text-emerald-600 font-mono mt-1">{priceLabel}</p>
                                            )}
                                            {vendorEntry?.min_order_qty && (
                                                <p className="text-[10px] text-ink-muted mt-1">MOQ {vendorEntry.min_order_qty}</p>
                                            )}
                                            {vendorEntry?.part_link && (
                                                <a href={normalizeLink(vendorEntry.part_link)} target="_blank" rel="noopener noreferrer" className="block text-[10px] text-accent hover:underline mt-1 flex items-center gap-1">
                                                    <ExternalLink size={10} /> Product link
                                                </a>
                                            )}
                                            {vendorEntry?.pricing_tiers && Array.isArray(vendorEntry.pricing_tiers) && vendorEntry.pricing_tiers.length > 0 && (
                                                <div className="mt-3 pt-3 border-t border-border-light">
                                                    <p className="text-[9px] font-bold text-ink-muted uppercase tracking-widest mb-2">Pricing Tiers</p>
                                                    <div className="grid grid-cols-3 gap-2 text-[8px] font-bold text-ink-muted uppercase mb-1 px-0.5">
                                                        <span>From</span><span>To</span><span>Price</span>
                                                    </div>
                                                    {vendorEntry.pricing_tiers.map((t, i) => (
                                                        <div key={i} className="grid grid-cols-3 gap-2 px-0.5 py-1">
                                                            <span className="text-xs font-mono text-ink-primary">{t.from ?? 0}</span>
                                                            <span className="text-xs font-mono text-ink-primary">{t.to ?? '∞'}</span>
                                                            <span className="text-xs font-bold font-mono text-emerald-700">
                                                                {t.price ? `${vendorEntry.currency === 'INR' ? '₹' : (vendorEntry.currency || '₹')} ${parseFloat(t.price).toFixed(4)}` : '—'}
                                                            </span>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    );
                                }

                                return (
                                    <div key={slug} className={`${span} group bg-surface-raised border border-border p-6 rounded-xl shadow-panel hover:shadow-card hover:border-accent/40 transition-all duration-300`}>
                                        <div className="flex justify-between items-start mb-2">
                                            <p className="text-[9px] font-bold text-ink-muted uppercase tracking-widest">{def?.display_name || slug}</p>
                                            <div                                                 className="p-1.5 bg-overlay text-ink-muted rounded-xs group-hover:text-accent transition-colors">
                                                {getIcon(dataType)}
                                            </div>
                                        </div>
                                        <div className="flex items-baseline gap-2">
                                            <span className="text-xl font-bold text-ink-primary tracking-tight break-all">
                                                {typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value)}
                                            </span>
                                            {def?.default_unit && (
                                                <span className="text-[10px] font-black text-ink-muted uppercase italic">{def.default_unit}</span>
                                            )}
                                        </div>
                                    </div>
                                );
                            };

                            return (
                                <>
                                    {/* CORE — big bento grid */}
                                    {coreEntries.length > 0 && (
                                        <div>
                                            <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-4">General</p>
                                            <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-2 gap-4">
                                                {coreEntries.map((entry) => renderCard(entry, 'sm:col-span-1'))}
                                            </div>
                                        </div>
                                    )}

                                    {/* SPECS — compact grid */}
                                    {specEntries.length > 0 && (
                                        <div>
                                            <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-4">Specifications</p>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                                                {specEntries.map((entry) => {
                                                    const def = attrMap[entry[0]];
                                                    const dt = def?.data_type;
                                                    const isWide = dt === 'vendor' || dt === 'url';
                                                    return renderCard(entry, isWide ? 'sm:col-span-2 lg:col-span-2' : '');
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* SCRAPED SPECS — from distributor page */}
                                    {displaySpecs && Object.keys(displaySpecs).length > 0 && (
                                        <div>
                                            <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-4">Scraped Product Specs</p>
                                            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                                                {Object.entries(displaySpecs).map(([key, val]) => {
                                                    const displayVal = typeof val === 'object' && val !== null ? JSON.stringify(val) : String(val);
                                                    const isUrl = String(val).startsWith('http') && (String(val).includes('.pdf') || String(val).includes('.jpg'));
                                                    return (
                                                        <div key={key} className="group bg-surface-raised border border-border p-4 rounded-xl shadow-panel hover:shadow-card hover:border-accent/40 transition-all duration-300">
                                                            <p className="text-[9px] font-bold text-ink-muted uppercase tracking-widest mb-1.5 truncate">{key}</p>
                                                            {isUrl ? (
                                                                <a href={String(val)} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-accent hover:underline flex items-center gap-1 break-all">
                                                                    <ExternalLink size={10} /> {displayVal}
                                                                </a>
                                                            ) : (
                                                                <p className="text-xs font-semibold text-ink-primary break-words">{displayVal}</p>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    {/* DATASHEET LINK */}
                                    {displayDatasheet && (
                                        <div className="bg-gradient-to-r from-accent/5 to-accent/5 border border-accent/20 p-5 rounded-xl shadow-panel">
                                            <div className="flex items-center justify-between">
                                                <div>
                                                    <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-1">Datasheet</p>
                                                    <p className="text-xs text-ink-secondary">Product technical reference document</p>
                                                </div>
                                                <a

                                                    href={displayDatasheet}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="flex items-center gap-2 bg-accent text-white px-5 py-2.5 rounded-sm text-[10px] font-bold uppercase tracking-widest hover:bg-accent/90 transition-all shadow-lg shadow-accent/20 active:scale-[0.97]"
                                                >
                                                    <FileText size={14} strokeWidth={2.5} /> View Datasheet
                                                </a>
                                            </div>
                                        </div>
                                    )}
                                </>
                            );
                        })()}
                    </motion.div>
                )}

                {/* HISTORY TAB */}
                {activeTab === 'history' && (
                    <motion.div key="history" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} className="max-w-4xl">
                        {loadingTx ? (
                            <div className="flex items-center justify-center py-20"><Loader2 size={22} className="animate-spin text-accent" /></div>
                        ) : transactions.length > 0 ? (
                            <div className="space-y-8 relative before:absolute before:inset-0 before:left-[11px] before:w-[1px] before:bg-slate-200 before:content-['']">
                                {transactions.map((log, i) => {
                                    const absQty = Math.abs(log.quantity_change);
                                    let tierLabel = null;
                                    if (log.quantity_change > 0 && log.vendor_id) {
                                        const cv = componentVendors.find(entry => String(entry.vendor_id) === String(log.vendor_id));
                                        if (cv) {
                                            const rawTiers = typeof cv.pricing_tiers === 'string' ? JSON.parse(cv.pricing_tiers) : cv.pricing_tiers;
                                            const tier = getApplicableTier(absQty, rawTiers);
                                            if (tier) {
                                                const to = tier.to;
                                                tierLabel = to === null ? `${tier.from}+ qty` : `${tier.from}–${to} qty`;
                                            }
                                        }
                                    }
                                    return (
                                    <div key={log.id || i} className="relative pl-10 group">
                                        <div className={`absolute left-0 top-1 w-6 h-6 rounded-full border-4 border-white z-10 shadow-sm transition-colors ${
                                            log.quantity_change > 0 ? 'bg-emerald-500' : 'bg-red-500'
                                        }`} />
                                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 bg-surface-raised border border-border rounded-xl shadow-panel transition-colors duration-300">
                                            <div>
                                                <div className="flex items-center gap-3 mb-1">
                                                    <span className="text-[10px] font-black uppercase tracking-widest text-ink-muted">
                                                        {new Date(log.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                    </span>
                                                    <span className={`text-[9px] font-bold px-2 py-0.5 rounded-xs uppercase tracking-tighter ${
                                                        log.quantity_change > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                                                    }`}>
                                                        {log.type === 'IN' ? 'Stock In' : log.type === 'OUT' ? 'Stock Out' : 'Adjustment'}
                                                    </span>
                                                </div>
                                                <p className="text-sm font-semibold text-ink-primary leading-relaxed">
                                                    {log.quantity_change > 0
                                                        ? `Restocked ${absQty} units`
                                                        : `Issued ${absQty} units`}
                                                    {log.vendor_name && ` from ${log.vendor_name}`}
                                                    {log.unit_price != null && ` at ₹${Number(log.unit_price).toFixed(4)}/unit`}
                                                    {tierLabel && <span className="text-[10px] bg-accent/5 text-accent px-1.5 py-0.5 rounded-sm font-medium ml-1">break: {tierLabel}</span>}
                                                    {log.note && ` — ${log.note}`}
                                                    {log.person_name && ` (by ${log.person_name})`}
                                                </p>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <div className={`text-xl font-mono font-bold ${log.quantity_change > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                                                    {log.quantity_change > 0 ? `+${log.quantity_change}` : log.quantity_change}
                                                </div>
                                                <div className="text-[10px] font-black text-ink-muted uppercase tracking-widest">
                                                    Total: {log.resulting_quantity}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                            </div>
                        ) : (
                            <div className="py-20 text-center text-ink-muted">
                                <History size={24} className="mx-auto mb-3 text-ink-muted" />
                                <p className="text-sm font-semibold">No transactions recorded</p>
                                <p className="text-[10px] mt-1">Use the stock controls above to log movement.</p>
                            </div>
                        )}
                    </motion.div>
                )}
                {/* DESIGN FILES TAB */}
                {activeTab === 'design' && (
                    <motion.div key="design" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} className="max-w-5xl space-y-6">
                        {componentFiles.length > 0 && (
                            <div className="flex items-center justify-end">
                                <a href={`${API_BASE}/component-files/download-zip/${id}`} download
                                    className="flex items-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-accent border border-accent/30 hover:bg-accent/10 rounded-sm transition-colors">
                                    <Download size={12} /> Download all as ZIP
                                </a>
                            </div>
                        )}
                        {loadingFiles ? (
                            <div className="flex items-center justify-center py-20"><Loader2 size={22} className="animate-spin text-accent" /></div>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {FILE_CATEGORIES.map(cat => {
                                    const all = componentFiles.filter(f => f.file_category === cat.key);
                                    const seen = new Set();
                                    const files = all.filter(f => { const k = f.file_name; return seen.has(k) ? false : seen.add(k); });
                                    const file = files[0] || null;
                                    return (
                                        <DesignFileCard
                                            key={cat.key}
                                            category={cat}
                                            file={file}
                                            allFiles={files}
                                            componentId={id}
                                            onDelete={(fileId) => deleteFileMutation.mutate(fileId)}
                                            onShowPreview={() => {
                                                const allC = [];
                                                componentFiles.forEach(f => {
                                                    if (f.preview?.components) allC.push(...f.preview.components);
                                                });
                                                const stepFile = componentFiles.find(f => f.file_category === '3d_model' && f.download_url);
                                                setPreviewModal({
                                                    file_name: stepFile?.file_name || 'Preview',
                                                    components: allC,
                                                    step_url: stepFile ? `${API_BASE}${stepFile.download_url}` : null,
                                                    step_name: stepFile?.file_name || null,
                                                });
                                            }}
                                        />
                                    );
                                })}
                            </div>
                        )}
                        {componentFiles.filter(f => !FILE_CATEGORIES.some(c => c.key === f.file_category)).length > 0 && (
                            <div className="bg-surface-raised border border-border rounded-xl shadow-panel overflow-hidden">
                                <div className="px-6 py-3 bg-overlay border-b border-border">
                                    <span className="text-[10px] font-bold text-ink-muted uppercase tracking-widest">Other Files</span>
                                </div>
                                <div className="divide-y divide-border/50">
                                    {componentFiles.filter(f => !FILE_CATEGORIES.some(c => c.key === f.file_category)).map((f, i) => (
                                        <div key={f.file_id || i} className="flex items-center justify-between px-6 py-3">
                                            <div className="flex items-center gap-3">
                                                <FileText size={14} className="text-ink-muted" />
                                                <span className="text-sm text-ink-primary">{f.file_name}</span>
                                                <span className="text-[10px] text-ink-muted">{f.file_size ? formatFileSize(f.file_size) : ''}</span>
                                            </div>
                                            <div className="flex items-center gap-2">
                                                <a href={`${API_BASE}${f.download_url}`} download className="p-1.5 text-ink-muted hover:text-accent transition-colors">
                                                    <Download size={14} />
                                                </a>
                                                <button onClick={() => { if (window.confirm('Delete this file?')) deleteFileMutation.mutate(f.file_id); }} className="p-1.5 text-ink-muted hover:text-red-500 transition-colors">
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </motion.div>
                )}
                </AnimatePresence>
            </main>

            {/* ALTIUM PREVIEW MODAL */}
            {previewModal && (
                <>
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setPreviewModal(null)}
                        className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[110]" />
                    <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
                        className="fixed inset-4 md:inset-10 z-[120] bg-surface-raised border border-border rounded-2xl shadow-2xl flex flex-col overflow-hidden">
                        {previewModal.is_file_list ? (
                            <>
                                <div className="flex items-center justify-between px-6 py-4 border-b border-border">
                                    <div>
                                        <h3 className="text-lg font-bold text-ink-primary">{previewModal.category_label}</h3>
                                        <p className="text-[10px] text-ink-muted">{previewModal.all_files.length} files</p>
                                    </div>
                                    <button onClick={() => setPreviewModal(null)}
                                        className="p-2 hover:bg-overlay rounded-full transition-colors">
                                        <X size={20} className="text-ink-muted" />
                                    </button>
                                </div>
                                <div className="flex-1 overflow-auto p-6">
                                    <div className="flex flex-col gap-2">
                                        {previewModal.all_files.map((f, idx) => (
                                            <div key={idx} className="flex items-center justify-between bg-overlay border border-border rounded-lg px-4 py-3">
                                                <div className="flex items-center gap-3 min-w-0">
                                                    <FileText size={14} className="text-ink-muted shrink-0" />
                                                    <span className="text-xs font-medium text-ink-primary truncate">{f.file_name}</span>
                                                    {f.file_size && (
                                                        <span className="text-[10px] text-ink-muted/60 shrink-0">{formatFileSize(f.file_size)}</span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    <a href={`${API_BASE}${f.download_url}`} download
                                                        className="flex items-center gap-1 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-widest text-accent border border-accent/20 hover:bg-accent/5 rounded transition-colors">
                                                        <Download size={10} /> Download
                                                    </a>
                                                    <button onClick={() => { if (window.confirm(`Delete "${f.file_name}"?`)) deleteFileMutation.mutate(f.file_id); }}
                                                        className="flex items-center gap-1 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-widest text-red-500 border border-red-200 hover:bg-red-50 rounded transition-colors">
                                                        <Trash2 size={10} /> Delete
                                                    </button>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
                                    <div>
                                        <h3 className="text-lg font-bold text-ink-primary">{previewModal.file_name}</h3>
                                        <p className="text-[10px] text-ink-muted">
                                            {previewModal.step_url ? '3D Model + ' : ''}
                                            {previewModal.components.length} component{previewModal.components.length !== 1 ? 's' : ''}
                                        </p>
                                    </div>
                                    <button onClick={() => setPreviewModal(null)}
                                        className="p-2 hover:bg-overlay rounded-full transition-colors">
                                        <X size={20} className="text-ink-muted" />
                                    </button>
                                </div>
                                <div className="flex-1 overflow-auto p-6">
                                    <div className="flex flex-col gap-6" style={{ maxWidth: '100%' }}>
                                        {previewModal.step_url && (
                                            <div className="bg-overlay border border-border rounded-xl overflow-hidden shrink-0">
                                                <div className="flex items-center gap-2 px-4 py-2 bg-overlay border-b border-border">
                                                    <Box size={14} className="text-ink-muted" />
                                                    <span className="text-[10px] font-bold text-ink-muted uppercase tracking-widest">3D Model: {previewModal.step_name || 'STEP'}</span>
                                                </div>
                                                <div style={{ height: '50vh', minHeight: '350px' }}>
                                                    <StepViewer url={previewModal.step_url} />
                                                </div>
                                            </div>
                                        )}
                                        {previewModal.components.map((comp, idx) => (
                                            <div key={idx} className="bg-overlay border border-border rounded-xl p-6 space-y-4">
                                                <p className="text-base font-bold text-ink-primary">{comp.name}</p>
                                                {comp.description && (
                                                    <p className="text-xs text-ink-muted">{comp.description}</p>
                                                )}
                                                <div className="bg-white rounded-lg border border-border" style={{ height: '60vh' }}>
                                                    <SvgPreview svg={comp.svg} />
                                                </div>
                                            </div>
                                        ))}
                                        {!previewModal.step_url && previewModal.components.length === 0 && (
                                            <div className="flex flex-col items-center justify-center py-20 text-center">
                                                <Box size={40} className="text-ink-muted/30 mb-4" />
                                                <p className="text-sm text-ink-muted">No preview available</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </>
                        )}
                    </motion.div>
                </>
            )}

            {/* ADJUSTMENT DRAWER */}
            {isAdjusting && (
                <>
                    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} onClick={() => setIsAdjusting(false)} className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-[110]" />
                    <motion.div initial={{ x: '100%' }} animate={{ x: 0 }} className="fixed inset-y-0 right-0 w-full max-w-md bg-surface-raised z-[120] shadow-2xl p-10 flex flex-col transition-colors duration-300">
                        <header className="mb-10">
                            <h3 className="text-2xl font-bold text-ink-primary tracking-tight">
                                {adjustmentType === 'IN' ? (inReason === 'restock' ? 'Restock Inventory' : 'Return Stock') : 'Issue Components'}
                            </h3>
                            <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest mt-1">
                                Adjusting {name}
                            </p>
                        </header>

                        <div className="space-y-8 flex-1">
                            <div>
                                <label className="text-[10px] font-black text-ink-muted uppercase tracking-widest block mb-4">
                                    Quantity to {adjustmentType === 'IN' ? 'Add' : 'Remove'}
                                </label>
                                <div className="flex items-center gap-6">
                                    <input
                                        type="number"
                                        autoFocus
                                        value={adjustQty}
                                        onChange={(e) => {
                                          setAdjustQty(e.target.value);
                                          const parsedQty = parseInt(e.target.value, 10);
                                          if (adjustVendorId && parsedQty > 0) {
                                            setAdjustUnitPrice(getVendorPriceAuto(adjustVendorId, parsedQty));
                                          }
                                        }}
                                        className="text-6xl font-bold text-ink-primary outline-none w-full bg-transparent border-b-2 border-border-light focus:border-accent transition-colors py-2"
                                        placeholder="0"
                                    />
                                    <span className="text-xl font-bold text-ink-muted uppercase italic">Units</span>
                                </div>
                            </div>

                            {adjustmentType === 'IN' && (
                                <>
                                    <div className="space-y-3">
                                        <label className="text-[10px] font-black text-ink-muted uppercase tracking-widest block">Reason</label>
                                        <div className="flex gap-2">
                                            <button type="button" onClick={() => setInReason('restock')}
                                                className={`flex-1 py-3 text-[10px] font-bold uppercase tracking-widest rounded-sm border transition-all ${
                                                    inReason === 'restock'
                                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                                        : 'bg-surface-raised text-ink-muted border-border hover:border-emerald-300'
                                                }`}>
                                                Restock
                                            </button>
                                            <button type="button" onClick={() => setInReason('return')}
                                                className={`flex-1 py-3 text-[10px] font-bold uppercase tracking-widest rounded-sm border transition-all ${
                                                    inReason === 'return'
                                                        ? 'bg-amber-600 text-white border-amber-600'
                                                        : 'bg-surface-raised text-ink-muted border-border hover:border-amber-300'
                                                }`}>
                                                Return
                                            </button>
                                        </div>
                                    </div>

                                    {inReason === 'restock' ? (
                                        <div className="space-y-4 p-4 bg-overlay border border-border-light rounded-sm">
                                            <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest">Vendor & Pricing</p>
                                            <div>
                                                <label className="text-[9px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Vendor</label>
                                                <select
                                                    value={adjustVendorId}
                                                    onChange={(e) => {
                                                        const vid = e.target.value;
                                                        setAdjustVendorId(vid);
                                                        const parsedQty = parseInt(adjustQty, 10);
                                                        setAdjustUnitPrice(getVendorPriceAuto(vid, parsedQty > 0 ? parsedQty : 0));
                                                    }}
                                                    className="w-full bg-surface-raised border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans"
                                                >
                                                    <option value="">No vendor (misc. stock)</option>
                                                    {allVendors.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                                                </select>
                                            </div>
                                            <div>
                                                <label className="text-[9px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Unit Price ({component?.attributes?.currency || 'INR'})</label>
                                                <input
                                                    type="number" min="0" step="0.0001"
                                                    value={adjustUnitPrice}
                                                    onChange={(e) => setAdjustUnitPrice(e.target.value)}
                                                    placeholder="0.0000"
                                                    className="w-full bg-surface-raised border border-border px-3 py-2.5 rounded-sm text-sm font-mono text-ink-primary outline-none focus:border-accent"
                                                />
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-3 p-4 bg-overlay border border-border-light rounded-sm">
                                            <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest">Return Details</p>
                                            <div>
                                                <label className="text-[9px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5">Returned By</label>
                                                <input type="text" value={returnedBy}
                                                    onChange={(e) => setReturnedBy(e.target.value)}
                                                    placeholder="e.g. John Doe"
                                                    className="w-full bg-surface-raised border border-border text-sm p-2.5 rounded-sm outline-none focus:border-accent font-sans" />
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}

                            <div>
                                <label className="text-[10px] font-black text-ink-muted uppercase tracking-widest block mb-4">
                                    Transaction Note / Reason
                                </label>
                                <textarea
                                    rows={4}
                                    value={adjustNote}
                                    onChange={(e) => setAdjustNote(e.target.value)}
                                    placeholder={adjustmentType === 'IN' ? "e.g., Supplier Restock, Return from Lab..." : "e.g., Issued for Project X, Damaged during assembly..."}
                                                    className="w-full bg-overlay border border-border-light p-4 text-sm font-medium text-ink-primary outline-none focus:border-accent rounded-sm resize-none"
                                />
                            </div>

                            {adjustmentType === 'OUT' && (
                                <div className="p-4 bg-red-50 border border-red-100 rounded-xl shadow-sm">
                                    <p className="text-[10px] text-red-600 font-bold leading-relaxed">
                                        Caution: Removing stock will immediately update available quantity across all production BOMs.
                                    </p>
                                </div>
                            )}

                            {txMutation.isError && (
                                <div className="p-4 bg-red-50 border border-red-100 rounded-sm">
                                    <p className="text-[10px] font-bold text-red-600">
                                        Failed: {txMutation.error?.message || 'Could not record transaction'}
                                    </p>
                                </div>
                            )}
                        </div>

                        <footer className="flex gap-3 mt-auto pt-10 border-t border-border">
                            <button
                                onClick={() => setIsAdjusting(false)}
                                className="flex-1 py-4 text-[10px] font-bold uppercase tracking-widest text-ink-muted border border-border-light hover:bg-overlay transition-all rounded-sm"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={handleAdjust}
                                disabled={txMutation.isPending || !adjustQty || parseInt(adjustQty) <= 0}
                                className={`flex-1 py-4 text-[10px] font-bold uppercase tracking-widest text-white transition-all shadow-lg rounded-sm disabled:opacity-50 ${
                                    adjustmentType === 'IN' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-slate-900 hover:bg-accent'
                                }`}
                            >
                                {txMutation.isPending ? (
                                    <><Loader2 size={14} className="animate-spin inline mr-2" /> Processing...</>
                                ) : (
                                    'Confirm Transaction'
                                )}
                            </button>
                        </footer>
                    </motion.div>
                </>
            )}

            {/* EDIT COMPONENT DRAWER */}
            <AnimatePresence>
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

const SvgPreview = ({ svg }) => {
    const containerRef = useRef(null);
    const [scale, setScale] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [dragging, setDragging] = useState(false);
    const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
    const [offsetStart, setOffsetStart] = useState({ x: 0, y: 0 });

    const zoom = useCallback((factor, cx, cy) => {
        setScale(prev => {
            const next = Math.max(0.25, Math.min(prev * factor, 10));
            if (!containerRef.current) return next;
            const rect = containerRef.current.getBoundingClientRect();
            const mx = (cx ?? rect.left + rect.width / 2) - rect.left;
            const my = (cy ?? rect.top + rect.height / 2) - rect.top;
            setOffset(o => ({
                x: mx - (mx - o.x) * (next / prev),
                y: my - (my - o.y) * (next / prev),
            }));
            return next;
        });
    }, []);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const handler = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 0.9, e.clientX, e.clientY); };
        el.addEventListener('wheel', handler, { passive: false });
        return () => el.removeEventListener('wheel', handler);
    }, [zoom]);

    const handleMouseDown = useCallback((e) => {
        if (e.button !== 0) return;
        setDragging(true);
        setDragStart({ x: e.clientX, y: e.clientY });
        setOffsetStart(prev => ({ ...prev, ...offset }));
    }, [offset]);

    const handleMouseMove = useCallback((e) => {
        if (!dragging) return;
        setOffset({
            x: offsetStart.x + (e.clientX - dragStart.x),
            y: offsetStart.y + (e.clientY - dragStart.y),
        });
    }, [dragging, dragStart, offsetStart]);

    const handleMouseUp = useCallback(() => setDragging(false), []);
    const reset = useCallback(() => { setScale(1); setOffset({ x: 0, y: 0 }); }, []);

    return (
        <div
            ref={containerRef}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            className="relative w-full h-full bg-white rounded-lg overflow-hidden cursor-grab active:cursor-grabbing select-none"
        >
            <div style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
                transformOrigin: '0 0',
                width: 800, height: 800,
            }}
                dangerouslySetInnerHTML={{ __html: svg }}
            />
            <div className="absolute bottom-3 right-3 flex items-center gap-1 bg-white/90 border border-border rounded-lg shadow-sm px-2 py-1.5 z-10 select-none">
                <button onClick={() => zoom(0.8)} className="p-1 hover:bg-overlay rounded text-ink-muted hover:text-ink-primary transition-colors" title="Zoom out">
                    <Minus size={14} />
                </button>
                <button onClick={reset} className="px-2 text-[10px] font-bold text-ink-muted hover:text-ink-primary transition-colors" title="Reset zoom">
                    {Math.round(scale * 100)}%
                </button>
                <button onClick={() => zoom(1.25)} className="p-1 hover:bg-overlay rounded text-ink-muted hover:text-ink-primary transition-colors" title="Zoom in">
                    <Plus size={14} />
                </button>
            </div>
        </div>
    );
};

const DesignFileCard = ({ category, file, allFiles = [], componentId, onDelete, onShowPreview }) => {
    const { addToast } = useToastContext();
    const queryClient = useQueryClient();
    const token = useRecoilValue(accessTokenAtom);
    const [uploading, setUploading] = useState(false);
    const fileInputRef = useRef(null);
    const extraCount = allFiles.length - 1;

    const handleUpload = async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        setUploading(true);
        let ok = 0;
        let failed = 0;
        try {
            for (const f of files) {
                const formData = new FormData();
                formData.append('component_id', componentId);
                formData.append('file', f);
                formData.append('category', category.key);
                try {
                    const res = await fetch(`${API_BASE}/component-files/upload`, {
                        method: 'POST',
                        headers: token ? { Authorization: `Bearer ${token}` } : {},
                        body: formData,
                    });
                    if (!res.ok) {
                        const err = await res.json().catch(() => ({}));
                        throw new Error(err.detail || 'Upload failed');
                    }
                    ok++;
                } catch (err) {
                    failed++;
                    console.warn(`Upload failed for ${f.name}: ${err.message}`);
                }
            }
            if (ok > 0 && failed === 0) {
                addToast(`${ok} ${category.label} file${ok > 1 ? 's' : ''} uploaded`, 'success');
            } else if (ok > 0 && failed > 0) {
                addToast(`${ok} uploaded, ${failed} failed`, 'warning');
            } else {
                addToast(`Upload failed: ${files.length} file${files.length > 1 ? 's' : ''} not uploaded`, 'error');
            }
            queryClient.invalidateQueries({ queryKey: ['altium-sync', componentId] });
        } catch (err) {
            addToast(`Upload failed: ${err.message}`, 'error');
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const preview = file?.preview;
    const hasSvgPreview = preview?.components?.length > 0;

    return (
        <div className="bg-surface-raised border border-border rounded-xl shadow-panel overflow-hidden transition-colors duration-300">
            <div className="p-6 flex flex-col items-center gap-3 text-center">
                <div>
                    <p className="text-sm font-bold text-ink-primary">{category.label}</p>
                    <p className="text-[10px] text-ink-muted">{file ? file.file_name : 'Not available'}</p>
                    {extraCount > 0 && (
                        <p className="text-[9px] text-ink-muted/60 mt-1">+{extraCount} more</p>
                    )}
                </div>
                {hasSvgPreview && (
                    <div className="w-full mt-2 space-y-3">
                        {preview.components.slice(0, 1).map((comp, idx) => (
                            <div key={idx} className="bg-overlay border border-border rounded-lg p-3 text-left">
                                <p className="text-xs font-bold text-ink-primary truncate mb-1">{comp.name}</p>
                                <div dangerouslySetInnerHTML={{ __html: comp.svg }}
                                    className="w-full min-h-[180px] bg-white rounded" />
                            </div>
                        ))}
                        {preview.components.length > 1 && (
                            <button onClick={() => onShowPreview?.()}
                                className="text-[10px] font-bold text-accent hover:underline">
                                +{preview.components.length - 1} more
                            </button>
                        )}
                    </div>
                )}
                {!hasSvgPreview && file && category.key === '3d_model' && file.download_url && (
                    <div className="w-full mt-2 bg-overlay border border-border rounded-lg overflow-hidden" style={{ height: '200px' }}>
                        <StepViewer url={`${API_BASE}${file.download_url}`} containerStyle={{ borderRadius: '0' }} />
                    </div>
                )}
            </div>
            <div className="border-t border-border p-4 flex flex-wrap justify-center gap-2">
                <input ref={fileInputRef} type="file" accept={category.accept} multiple className="hidden"
                    onChange={handleUpload} />
                <button onClick={() => fileInputRef.current?.click()} disabled={uploading}
                    className="flex items-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-white bg-accent hover:bg-accent/90 rounded-sm transition-colors disabled:opacity-50">
                    {uploading ? <Loader2 size={12} className="animate-spin" /> : <Upload size={12} />}
                    {uploading ? 'Uploading...' : `Upload ${category.label}`}
                </button>
                {file && (
                    <>
                        {(hasSvgPreview || category.key === '3d_model') && (
                            <button onClick={() => onShowPreview?.()}
                                className="flex items-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-emerald-600 border border-emerald-200 hover:bg-emerald-50 rounded-sm transition-colors">
                                <Eye size={12} /> Preview
                            </button>
                        )}
                        <a href={`${API_BASE}${file.download_url}`} download
                            className="flex items-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-accent border border-accent/30 hover:bg-accent/5 rounded-sm transition-colors">
                            <Download size={12} /> Download
                        </a>
                        <button onClick={() => { if (window.confirm('Delete this file?')) onDelete(file.file_id); }}
                            className="flex items-center gap-1.5 px-3 py-2 text-[10px] font-bold uppercase tracking-widest text-red-500 border border-red-200 hover:bg-red-50 rounded-sm transition-colors">
                            <Trash2 size={12} /> Delete
                        </button>
                    </>
                )}
            </div>
            {extraCount > 0 && (
                <div className="border-t border-border px-4 py-2 bg-overlay/50">
                    <button onClick={() => onShowPreview?.({
                        all_files: allFiles,
                        category_label: category.label,
                        is_file_list: true,
                    })}
                        className="text-[10px] font-bold text-accent hover:underline w-full text-center">
                        View all {allFiles.length} files
                    </button>
                </div>
            )}
        </div>
    );
};

export default ComponentDetailPage;