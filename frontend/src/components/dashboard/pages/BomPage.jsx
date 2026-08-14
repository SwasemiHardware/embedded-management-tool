import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { useApi } from '../../../hooks/useApi';
import { useHardwareStore } from '../../../hooks/useHardwareStore';
import { useToastContext } from '../../../hooks/useToastContext';
import { FileStack, Plus, Loader2, ArrowLeft, Save, Trash2, AlertTriangle, CheckCircle2, Search, Download, X, ExternalLink, Edit3, Check, PenTool } from 'lucide-react';
import DesignatorInput from '../components/DesignatorInput';
import { getEquivalents } from '../../../utils/valueEquivalents';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const normalizeLink = (value) => {
    if (!value) return '';
    return value.startsWith('http://') || value.startsWith('https://') ? value : `https://${value}`;
};

const getTieredPrice = (tiers, qty) => {
    if (!Array.isArray(tiers) || tiers.length === 0 || !qty) return null;
    const match = tiers.reduce((best, t) => {
        const from = Number(t.from);
        const to = t.to != null ? Number(t.to) : null;
        if (from <= qty && (to === null || qty < to || qty === to) && from >= (best?.from ?? -1)) {
            return t;
        }
        return best;
    }, null);
    const price = match?.price;
    return (price != null && price !== '') ? parseFloat(price) : null;
};

const BomPage = () => {
    const navigate = useNavigate();
    const { callApi, downloadBlob } = useApi();
    const { types, loadingTypes } = useHardwareStore();
    const { addToast } = useToastContext();
    const queryClient = useQueryClient();
    
    const [view, setView] = useState('list'); // 'list', 'add_bom', 'detail'
    const [selectedBom, setSelectedBom] = useState(null);
    const [bomFormData, setBomFormData] = useState({ name: '', product_id: '', version: '1.0' });
    const [itemFormData, setItemFormData] = useState({ component_id: '', reference_designators: '', is_dnm: false });
    const [editingBom, setEditingBom] = useState(false);
    const [bomEditForm, setBomEditForm] = useState({ name: '', version: '', product_id: '' });
    const [bomSearch, setBomSearch] = useState('');
    const [selectedTypeId, setSelectedTypeId] = useState('');
    const [componentSearch, setComponentSearch] = useState('');
    const [suggestedLabel, setSuggestedLabel] = useState(null);

    // Helper: extract display name from component attributes
    const getCompName = (attrs = {}) =>
        attrs['Identifier / Name'] || attrs['Part Name'] || attrs['Name'] || attrs['part_name'] || '';

    // Fetch BOMs
    const { data: boms = [], isLoading: loadingBoms } = useQuery({
        queryKey: ['boms'],
        queryFn: () => callApi('/boms/')
    });

    // Fetch Products (for BOM creation)
    const { data: products = [] } = useQuery({
        queryKey: ['products'],
        queryFn: () => callApi('/products/')
    });

    // Fetch Components (for BOM items)
    const { data: components = [] } = useQuery({
        queryKey: ['components'],
        queryFn: () => callApi('/components/')
    });

    // Fetch Selected BOM Detail
    const { data: bomDetail, isLoading: loadingDetail, isError: detailError, error: detailErrObj } = useQuery({
        queryKey: ['bom', selectedBom?.id],
        queryFn: () => callApi(`/boms/${selectedBom.id}`),
        enabled: !!selectedBom?.id && view === 'detail',
        retry: 1,
    });

    // Filter components — type selected + search text required before showing results
    const flatten = (val) => {
        if (val === null || val === undefined) return '';
        if (typeof val === 'object') return Object.values(val).map(flatten).join(' ');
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
        if (!selectedTypeId || !componentSearch.trim()) return [];
        const q = componentSearch.toLowerCase();
        return components.filter((c) => c.type_id === selectedTypeId && matchComponent(c, q));
    }, [components, componentSearch, selectedTypeId]);

    const equivalents = useMemo(() => {
        if (!selectedTypeId || !componentSearch.trim() || directComponents.length > 0) return [];
        const eqs = getEquivalents(componentSearch);
        for (const eq of eqs) {
            const matches = components.filter((c) => c.type_id === selectedTypeId && matchComponent(c, eq));
            if (matches.length > 0) return matches;
        }
        return [];
    }, [components, componentSearch, selectedTypeId, directComponents]);

    const filteredComponents = useMemo(() => {
        if (!selectedTypeId || !componentSearch.trim()) return [];
        return directComponents.length > 0 ? directComponents : equivalents;
    }, [selectedTypeId, componentSearch, directComponents, equivalents]);

    useEffect(() => {
        if (componentSearch.trim() && directComponents.length === 0 && equivalents.length > 0) {
            setSuggestedLabel(`Showing results equivalent to "${componentSearch}"`);
        } else {
            setSuggestedLabel(null);
        }
    }, [componentSearch, directComponents, equivalents]);

    // Mutations
    const createBomMutation = useMutation({
        mutationFn: (payload) => callApi('/boms/', { method: 'POST', body: JSON.stringify(payload) }),
        onSuccess: (newBom) => {
            queryClient.invalidateQueries({ queryKey: ['boms'] });
            setSelectedBom(newBom);
            setView('detail');
            setBomFormData({ name: '', product_id: '', version: '1.0' });
        }
    });

    const deleteBomMutation = useMutation({
        mutationFn: (id) => callApi(`/boms/${id}`, { method: 'DELETE' }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['boms'] });
            setView('list');
            setSelectedBom(null);
        }
    });

    const updateBomMutation = useMutation({
        mutationFn: ({ id, payload }) => callApi(`/boms/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['boms'] });
            queryClient.invalidateQueries({ queryKey: ['bom', selectedBom.id] });
            setEditingBom(false);
        }
    });

    const addItemMutation = useMutation({
        mutationFn: (payload) => callApi(`/boms/${selectedBom.id}/items`, { method: 'POST', body: JSON.stringify(payload) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['bom', selectedBom.id] });
            setItemFormData({ component_id: '', reference_designators: '', is_dnm: false });
            setComponentSearch('');
        }
    });

    const deleteItemMutation = useMutation({
        mutationFn: (itemId) => callApi(`/boms/items/${itemId}`, { method: 'DELETE' }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['bom', selectedBom.id] });
        }
    });

    const [editingItemId, setEditingItemId] = useState(null);
    const [editForm, setEditForm] = useState({ quantity_required: 1, reference_designators: '', is_dnm: false });

    const updateItemMutation = useMutation({
        mutationFn: ({ itemId, payload }) => callApi(`/boms/items/${itemId}`, { method: 'PUT', body: JSON.stringify(payload) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['bom', selectedBom.id] });
            setEditingItemId(null);
        }
    });

    const handleCreateBom = (e) => {
        e.preventDefault();
        if (!bomFormData.name) return;
        const payload = { ...bomFormData };
        if (!payload.product_id) payload.product_id = null;
        createBomMutation.mutate(payload);
    };

    const handleAddItem = (e) => {
        e.preventDefault();
        if (!itemFormData.is_dnm && !itemFormData.component_id) return;
        const designators = (itemFormData.reference_designators || '')
            .split(',').map(t => t.trim()).filter(Boolean);
        const quantity = designators.length > 0 ? designators.length : 1;
        const selectedType = types?.find(t => t.id === selectedTypeId);
        const payload = {
            ...itemFormData,
            quantity_required: quantity,
            component_type_name: selectedType?.name || null,
        };
        addItemMutation.mutate(payload);
        setItemFormData({ component_id: '', reference_designators: '', is_dnm: false });
    };

    const [exporting, setExporting] = useState(false);

    const handleExport = async (bomId, bomName) => {
        if (!bomId) return;
        setExporting(true);
        try {
            const blob = await downloadBlob(`/export/bom/${bomId}/xlsx`);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `BOM_${(bomName || 'export').replace(/\s+/g, '_')}.xlsx`;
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

    const filteredBoms = useMemo(() => {
        const q = bomSearch.toLowerCase().trim();
        if (!q) return boms;
        return boms.filter(b =>
            b.name.toLowerCase().includes(q) ||
            (b.product_name || '').toLowerCase().includes(q) ||
            (b.version || '').toLowerCase().includes(q)
        );
    }, [boms, bomSearch]);

    if (view === 'add_bom') {
        return (
            <div className="px-4 sm:px-6 pb-10">
                <button onClick={() => setView('list')} className="mb-6 sm:mb-8 flex items-center gap-2 text-ink-muted hover:text-accent transition-colors">
                    <ArrowLeft size={14} className="sm:size-[16px]" /> <span className="text-[10px] sm:text-xs font-bold uppercase tracking-widest">Back to BOMs</span>
                </button>
                <div className="max-w-2xl bg-surface-raised p-4 sm:p-8 rounded-xl shadow-panel border border-border transition-colors duration-200">
                    <h2 className="text-xl sm:text-3xl font-bold tracking-tight text-ink-primary mb-4 sm:mb-6">Create New BOM</h2>
                    <form onSubmit={handleCreateBom} className="space-y-4 sm:space-y-6">
                        <div>
                            <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">BOM Name</label>
                            <input type="text" autoFocus required value={bomFormData.name} onChange={(e) => setBomFormData({...bomFormData, name: e.target.value})} placeholder="e.g. Base Board v1 BOM" className="w-full bg-surface-raised border border-border text-sm p-2.5 sm:p-3 rounded-sm outline-none focus:border-accent transition-all font-sans" />
                        </div>
                        <div>
                            <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">Linked Product (Optional)</label>
                            <select value={bomFormData.product_id} onChange={(e) => setBomFormData({...bomFormData, product_id: e.target.value})} className="w-full bg-surface-raised border border-border text-sm p-2.5 sm:p-3 rounded-sm outline-none focus:border-accent transition-all font-sans">
                                <option value="">Independent BOM (No Product)</option>
                                {products.map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">Version</label>
                            <input type="text" value={bomFormData.version} onChange={(e) => setBomFormData({...bomFormData, version: e.target.value})} className="w-full bg-surface-raised border border-border text-sm p-2.5 sm:p-3 rounded-sm outline-none focus:border-accent transition-all font-sans" />
                        </div>
                        <button type="submit" disabled={createBomMutation.isPending} className="w-full bg-accent hover:bg-accent/90 text-white font-bold text-[10px] sm:text-xs uppercase tracking-widest py-3 sm:py-4 rounded-sm shadow-lg transition-all disabled:opacity-50 flex items-center justify-center gap-2">
                            {createBomMutation.isPending ? <Loader2 size={14} className="sm:size-[16px] animate-spin" /> : <Save size={14} className="sm:size-[16px]" />}
                            Create BOM
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    if (view === 'detail' && selectedBom) {
        const isDetailLoading = loadingDetail || (!detailError && !bomDetail);
        return (
            <div className="px-4 sm:px-6 pb-10">
                <div className="flex items-center gap-2 sm:gap-4 mb-6 sm:mb-8">
                    <button onClick={() => { setView('list'); setSelectedBom(null); }} className="p-1.5 sm:p-2 hover:bg-overlay rounded-full transition-colors group">
                        <ArrowLeft size={16} className="sm:size-[20px] text-ink-muted group-hover:text-accent" />
                    </button>
                    <div className="flex items-center gap-1.5 sm:gap-2 text-[8px] sm:text-[10px] font-bold uppercase tracking-[0.2em] text-ink-muted min-w-0">
                        <span className="shrink-0">BOMs</span> <span className="shrink-0">/</span> <span className="text-ink-primary truncate">{selectedBom.name}</span>
                    </div>
                </div>

                {isDetailLoading ? (
                    <div className="flex items-center justify-center py-20 sm:py-32"><Loader2 size={20} className="sm:size-[28px] animate-spin text-accent" /></div>
                ) : detailError ? (
                    <div className="flex flex-col items-center justify-center py-20 sm:py-32 text-ink-muted gap-3 sm:gap-4 px-4">
                        <AlertTriangle size={24} className="sm:size-[32px] text-amber-500" />
                        <p className="text-[13px] sm:text-sm font-bold text-ink-primary text-center">Failed to load BOM</p>
                        <p className="text-[11px] sm:text-xs text-center">{(detailErrObj?.message || '').includes('500') ? 'Server error — check component stock quantities for invalid values.' : detailErrObj?.message || 'Unknown error'}</p>
                        <button onClick={() => { setView('list'); setSelectedBom(null); }}
                            className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-xs font-semibold text-accent border border-accent/30 hover:bg-accent/10 transition-all">
                            <ArrowLeft size={12} className="sm:size-[13px]" /> Back to BOMs
                        </button>
                    </div>
                ) : (
                    <div className="max-w-6xl space-y-6 sm:space-y-8">
                        {/* Header Panel */}
                        <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8 transition-colors duration-200">
                            {editingBom ? (
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-4 sm:gap-6">
                                    <div className="flex-1 space-y-3 sm:space-y-4">
                                        <div>
                                            <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">BOM Name</label>
                                            <input type="text" autoFocus value={bomEditForm.name}
                                                onChange={(e) => setBomEditForm(f => ({ ...f, name: e.target.value }))}
                                                className="w-full bg-overlay border border-border text-base sm:text-lg font-bold p-2.5 sm:p-3 rounded-sm outline-none focus:border-accent font-sans" />
                                        </div>
                                        <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
                                            <div className="flex-1">
                                                <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">Product</label>
                                                <select value={bomEditForm.product_id}
                                                    onChange={(e) => setBomEditForm(f => ({ ...f, product_id: e.target.value }))}
                                                    className="w-full bg-overlay border border-border text-sm p-2.5 sm:p-3 rounded-sm outline-none focus:border-accent font-sans">
                                                    <option value="">No linked product</option>
                                                    {products.map(p => (
                                                        <option key={p.id} value={p.id}>{p.name}</option>
                                                    ))}
                                                </select>
                                            </div>
                                            <div className="w-full sm:w-32">
                                                <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">Version</label>
                                                <input type="text" value={bomEditForm.version}
                                                    onChange={(e) => setBomEditForm(f => ({ ...f, version: e.target.value }))}
                                                    className="w-full bg-overlay border border-border text-sm p-2.5 sm:p-3 rounded-sm outline-none focus:border-accent font-sans" />
                                            </div>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 sm:pt-6">
                                        <button onClick={() => setEditingBom(false)}
                                            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 border border-border text-ink-secondary hover:text-ink-primary text-[9px] sm:text-[10px] font-bold uppercase tracking-widest rounded-sm transition-all">
                                            <X size={11} className="sm:size-[13px]" /> Cancel
                                        </button>
                                        <button onClick={() => {
                                            const payload = {};
                                            if (bomEditForm.name !== bomDetail.name) payload.name = bomEditForm.name;
                                            if (bomEditForm.version !== bomDetail.version) payload.version = bomEditForm.version;
                                            if (bomEditForm.product_id !== bomDetail.product_id) payload.product_id = bomEditForm.product_id || null;
                                            updateBomMutation.mutate({ id: bomDetail.id, payload });
                                        }} disabled={updateBomMutation.isPending}
                                            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 bg-accent hover:bg-accent/90 text-white text-[9px] sm:text-[10px] font-bold uppercase tracking-widest rounded-sm transition-all disabled:opacity-50">
                                            {updateBomMutation.isPending ? <Loader2 size={11} className="sm:size-[13px] animate-spin" /> : <Save size={11} className="sm:size-[13px]" />} Save
                                        </button>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-start gap-3 sm:gap-0">
                                    <div className="min-w-0">
                                        <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-ink-primary mb-1 sm:mb-2 truncate">{bomDetail.name}</h1>
                                        <p className="text-[12px] sm:text-sm text-ink-secondary font-medium">Product: <span className="text-ink-primary">{bomDetail.product_name || 'Unknown'}</span> &bull; Version: {bomDetail.version}</p>
                                    </div>
                                    <div className="flex items-center gap-1.5 sm:gap-2">
                                        <button onClick={() => {
                                            setBomEditForm({
                                                name: bomDetail.name,
                                                version: bomDetail.version,
                                                product_id: bomDetail.product_id || '',
                                            });
                                            setEditingBom(true);
                                        }} className="text-ink-muted hover:text-accent p-1.5 sm:p-2 rounded-sm transition-all" title="Edit BOM">
                                            <Edit3 size={15} className="sm:size-[18px]" />
                                        </button>
                                        <button
                                            onClick={() => handleExport(bomDetail.id, bomDetail.name)}
                                            disabled={exporting}
                                            title="Export as Excel (one sheet per type)"
                                            className="flex items-center gap-1 px-2 sm:px-4 py-1.5 sm:py-2 border border-border text-ink-secondary hover:border-emerald-400/60 hover:text-emerald-600 text-[9px] sm:text-[10px] font-bold uppercase tracking-widest rounded-sm transition-all disabled:opacity-50"
                                        >
                                            {exporting ? <Loader2 size={11} className="sm:size-[13px] animate-spin" /> : <Download size={11} className="sm:size-[13px]" />}
                                            <span className="hidden sm:inline">XLSX</span>
                                            <span className="sm:hidden">Excel</span>
                                        </button>
                                        <button onClick={() => { if (window.confirm("Delete this BOM?")) deleteBomMutation.mutate(bomDetail.id); }} className="text-red-500 hover:bg-red-50 p-1.5 sm:p-2 rounded-sm transition-all" title="Delete BOM">
                                            <Trash2 size={15} className="sm:size-[18px]" />
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* Add Item Panel */}
                        <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8 transition-colors duration-200">
                            <p className="text-[9px] sm:text-[10px] font-black text-ink-muted uppercase tracking-widest mb-4 sm:mb-6">Add Component to BOM</p>
                            <form onSubmit={handleAddItem} className="space-y-3 sm:space-y-4">
                                {/* Type selector — required before browsing components */}
                                <div>
                                    <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">
                                        Component Type <span className="text-red-400">*</span>
                                    </label>
                                    <select
                                        value={selectedTypeId}
                                        onChange={(e) => {
                                            setSelectedTypeId(e.target.value);
                                            setItemFormData({ ...itemFormData, component_id: '' });
                                            setComponentSearch('');
                                        }}
                                        className="w-full bg-overlay border border-border text-sm p-2.5 sm:p-3 rounded-sm outline-none focus:border-accent transition-all font-sans cursor-pointer"
                                    >
                                        <option value="">Select type...</option>
                                        {loadingTypes ? (
                                            <option disabled>Loading...</option>
                                        ) : (
                                            types?.map((t) => (
                                                <option key={t.id} value={t.id}>{t.name}</option>
                                            ))
                                        )}
                                    </select>
                                </div>

                                <div className="flex flex-col sm:flex-row items-stretch sm:items-start gap-3 sm:gap-4">
                                    {/* Component filter picker */}
                                    <div className="flex-1">
                                        <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">Component</label>
                                        <div className="relative">
                                            {/* Search box */}
                                            <div className="relative">
                                                <Search size={11} className="sm:size-[13px] absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                                                <input
                                                    type="text"
                                                    value={componentSearch}
                                                    onChange={(e) => {
                                                        setComponentSearch(e.target.value);
                                                        if (itemFormData.component_id) {
                                                            setItemFormData({ ...itemFormData, component_id: '' });
                                                        }
                                                    }}
                                                    placeholder={itemFormData.is_dnm ? 'DNM item — no component needed' : (selectedTypeId ? 'Search by name, UID, value, vendor…' : 'Select a type first…')}
                                                    disabled={!selectedTypeId || itemFormData.is_dnm}
                                                    className={`w-full bg-overlay border text-sm pl-8 sm:pl-9 pr-8 sm:pr-3 py-2.5 sm:py-3 rounded-sm outline-none transition-all font-sans ${
                                                        !selectedTypeId || itemFormData.is_dnm
                                                            ? 'border-border text-ink-muted cursor-not-allowed'
                                                            : itemFormData.component_id
                                                            ? 'border-accent bg-accent/10 text-ink-primary font-semibold'
                                                            : 'border-border focus:border-accent text-ink-primary'
                                                    }`}
                                                />
                                                {itemFormData.component_id && (
                                                    <button
                                                        type="button"
                                                        onClick={() => { setItemFormData({ ...itemFormData, component_id: '' }); setComponentSearch(''); }}
                                                        className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-accent transition-colors"
                                                    >
                                                        <X size={11} className="sm:size-[13px]" />
                                                    </button>
                                                )}
                                            </div>

                                            {/* Results list */}
                                            {selectedTypeId && componentSearch.trim() && !itemFormData.component_id && (
                                                <div className="mt-1 border border-border rounded-sm bg-surface-raised shadow-card overflow-hidden">
                                                    {filteredComponents.length === 0 ? (
                                                        <p className="px-3 sm:px-4 py-2.5 sm:py-3 text-[11px] sm:text-xs text-ink-muted italic">
                                                            No components match "{componentSearch}"
                                                        </p>
                                                    ) : (
                                                        <div>
                                                            {suggestedLabel && (
                                                                <div className="px-3 sm:px-4 py-1.5 sm:py-2 bg-amber-50 border-b border-amber-200/60 flex items-center gap-2">
                                                                    <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-200/60 px-1.5 py-0.5 rounded-sm">Suggested</span>
                                                                    <span className="text-[9px] sm:text-[10px] text-amber-800/80">{suggestedLabel}</span>
                                                                </div>
                                                            )}
                                                            <div className="max-h-48 sm:max-h-56 overflow-y-auto custom-scrollbar divide-y divide-border-light">
                                                            {filteredComponents.map(c => {
                                                                const name = getCompName(c.attributes || {});
                                                                const estQty = Math.max(1, (itemFormData.reference_designators || '').split(',').filter(t => t.trim()).length);
                                                                const tiers = c.preferred_pricing_tiers;
                                                                const tierPrice = getTieredPrice(tiers, estQty);
                                                                const fmt = (cur) => cur === 'INR' ? '₹' : (cur || '₹');
                                                                const price = tierPrice != null
                                                                    ? `${fmt(c.preferred_currency)} ${tierPrice.toFixed(4)}`
                                                                    : (c.preferred_unit_price != null
                                                                        ? `${fmt(c.preferred_currency)} ${parseFloat(c.preferred_unit_price).toFixed(4)}`
                                                                        : null);
                                                                return (
                                                                    <button
                                                                        key={c.id}
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setItemFormData({ ...itemFormData, component_id: c.id });
                                                                            setComponentSearch(name ? `${c.display_code} — ${name}` : c.display_code);
                                                                        }}
                                                                        className="w-full text-left px-3 sm:px-4 py-2 sm:py-2.5 hover:bg-accent/10 transition-colors flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-4 group"
                                                                    >
                                                                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                                                                            <span className="text-[9px] sm:text-[10px] font-black font-mono text-ink-muted group-hover:text-accent shrink-0">
                                                                                {c.display_code}
                                                                            </span>
                                                                            <span className="text-[12px] sm:text-sm font-semibold text-ink-primary truncate group-hover:text-accent">
                                                                                {name || '—'}
                                                                            </span>
                                                                            {c.attributes?.Package && (
                                                                                <span className="text-[9px] sm:text-[10px] font-mono bg-overlay px-1 sm:px-1.5 py-0.5 rounded text-ink-secondary shrink-0 hidden xs:inline-block">
                                                                                    {c.attributes.Package}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                        <div className="flex items-center gap-2 sm:gap-3 text-left sm:text-right flex-wrap">
                                                                            {c.preferred_vendor_name && (
                                                                                <span className="text-[9px] sm:text-[10px] text-ink-muted">{c.preferred_vendor_name}</span>
                                                                            )}
                                                                            {price && (
                                                                                <span className="text-[9px] sm:text-[10px] font-bold text-emerald-600 font-mono">{price}</span>
                                                                            )}
                                                                            <span className="text-[9px] sm:text-[10px] text-ink-muted italic">{c.type_name}</span>
                                                                        </div>
                                                                    </button>
                                                                );
                                                            })}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            )}
                                        </div>

                                        {/* hidden required validator */}
                                        <input type="text" required={!itemFormData.is_dnm} readOnly tabIndex={-1}
                                            value={itemFormData.component_id}
                                            className="sr-only"
                                            aria-hidden="true"
                                        />
                                    </div>
                                </div>

                                {/* Designators — full width with tag input */}
                                <div>
                                    <label className="text-[9px] sm:text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-1.5 sm:mb-2">Reference Designators</label>
                                    <DesignatorInput
                                        value={itemFormData.reference_designators}
                                        onChange={(val) => setItemFormData({...itemFormData, reference_designators: val})}
                                    />
                                </div>

                                <div className="flex items-center justify-between gap-3">
                                    <label className="flex items-center gap-1.5 sm:gap-2 cursor-pointer select-none">
                                        <input type="checkbox" checked={itemFormData.is_dnm}
                                            onChange={(e) => setItemFormData({...itemFormData, is_dnm: e.target.checked, component_id: e.target.checked ? '' : itemFormData.component_id})}
                                            className="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded border-border text-red-500 focus:ring-red-300 focus:ring-2 accent-red-500"
                                        />
                                        <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-red-600">Do Not Mount</span>
                                    </label>
                                </div>

                                <div className="flex justify-end">
                                    <button
                                        type="submit"
                                        disabled={addItemMutation.isPending}
                                        className="w-full sm:w-auto bg-accent hover:bg-accent/90 text-white font-bold text-[9px] sm:text-[10px] uppercase tracking-widest px-6 sm:px-8 py-2.5 sm:py-3 rounded-sm transition-all disabled:opacity-50"
                                    >
                                        {addItemMutation.isPending ? <Loader2 size={12} className="sm:size-[14px] animate-spin inline" /> : 'Add to BOM'}
                                    </button>
                                </div>
                            </form>
                        </div>

                        {/* BOM Items Table */}
                        <div className="bg-surface-raised border border-border rounded-xl shadow-panel transition-colors duration-200">
                            <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse min-w-[600px]">
                                <thead>
                                    <tr className="bg-overlay border-b border-border text-[9px] sm:text-[10px] font-bold text-ink-muted uppercase tracking-widest">
                                        <th className="p-2 sm:p-4">Component</th>
                                        <th className="p-2 sm:p-4">Designators</th>
                                        <th className="p-2 sm:p-4">Vendor / Price</th>
                                        <th className="p-2 sm:p-4 text-center">Req Qty</th>
                                        <th className="p-2 sm:p-4 text-center">In Stock</th>
                                        <th className="p-2 sm:p-4 text-center">Status</th>
                                        <th className="p-2 sm:p-4 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {bomDetail.items?.length === 0 ? (
                                        <tr><td colSpan="7" className="p-6 sm:p-8 text-center text-ink-muted text-[13px] sm:text-sm">No components in this BOM yet.</td></tr>
                                    ) : (
                                        bomDetail.items?.map(item => {
                                            const isEditing = editingItemId === item.id;
                                            const shortage = !item.is_dnm && item.quantity_in_stock < item.quantity_required;
                                            const designatorTags = item.reference_designators
                                                ? item.reference_designators.split(',').map(d => d.trim()).filter(Boolean)
                                                : [];
                                            const comp = components.find(c => c.id === item.component_id);
                                            return (
                                                <tr key={item.id} className="border-b border-border-light hover:bg-overlay transition-colors group">
                                                    <td className="p-2 sm:p-4">
                                                        <p className="text-[12px] sm:text-sm font-semibold text-ink-primary flex items-center gap-1.5 sm:gap-2">
                                                            {item.is_dnm ? 'DNM Item' : (getCompName(item.component_attributes) || item.display_code || '—')}
                                                            {item.is_dnm && (
                                                                <span className="text-[8px] sm:text-[9px] font-bold uppercase tracking-wider px-1 sm:px-1.5 py-0.5 rounded-xs bg-red-50 text-red-600 border border-red-100">DNM</span>
                                                            )}
                                                        </p>
                                                        <p className="text-[9px] sm:text-[10px] text-ink-secondary font-mono mt-0.5">
                                                            {item.component_type_name || ''}
                                                        </p>
                                                    </td>
                                                    <td className="p-2 sm:p-4 max-w-[160px] sm:max-w-[200px]">
                                                        {isEditing ? (
                                                            <DesignatorInput
                                                                value={editForm.reference_designators}
                                                                onChange={(val) => setEditForm(f => ({ ...f, reference_designators: val }))}
                                                            />
                                                        ) : designatorTags.length > 0 ? (
                                                            <div className="flex flex-wrap gap-0.5 sm:gap-1">
                                                                {designatorTags.map(d => (
                                                                    <span key={d} className="inline-block bg-accent/10 text-accent border border-accent/20 text-[8px] sm:text-[9px] font-bold font-mono px-1 sm:px-1.5 py-0.5 rounded-xs uppercase">
                                                                        {d}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        ) : (
                                                            <span className="text-ink-muted text-[11px] sm:text-xs">—</span>
                                                        )}
                                                    </td>
                                                    <td className="p-2 sm:p-4">
                                                        {comp?.preferred_vendor_name ? (
                                                            <div>
                                                                <div className="flex items-center gap-1 sm:gap-1.5">
                                                                    <p className="text-[11px] sm:text-xs font-semibold text-ink-primary">{comp.preferred_vendor_name}</p>
                                                                    {comp.preferred_part_link && (
                                                                        <a href={normalizeLink(comp.preferred_part_link)} target="_blank" rel="noopener noreferrer" className="text-accent hover:text-accent" title="Open product page">
                                                                            <ExternalLink size={10} className="sm:size-[11px]" />
                                                                        </a>
                                                                    )}
                                                                </div>
                                                                {(() => {
                                                                    const tiers = comp.preferred_pricing_tiers;
                                                                    const tierPrice = getTieredPrice(tiers, isEditing ? editForm.quantity_required : item.quantity_required);
                                                                    const fmt = (cur) => cur === 'INR' ? '₹' : (cur || '₹');
                                                                    const displayPrice = tierPrice != null
                                                                        ? `${fmt(comp.preferred_currency)} ${tierPrice.toFixed(4)}`
                                                                        : (comp.preferred_unit_price != null
                                                                            ? `${fmt(comp.preferred_currency)} ${parseFloat(comp.preferred_unit_price).toFixed(4)}`
                                                                            : null);
                                                                    return displayPrice ? (
                                                                        <p className="text-[9px] sm:text-[10px] text-emerald-600 font-bold font-mono">{displayPrice}</p>
                                                                    ) : null;
                                                                })()}
                                                            </div>
                                                        ) : (
                                                            <span className="text-ink-muted text-[11px] sm:text-xs">—</span>
                                                        )}
                                                    </td>
                                                    <td className="p-2 sm:p-4 text-center">
                                                        {isEditing ? (
                                                            <input type="number" min="1"
                                                                value={editForm.quantity_required}
                                                                onChange={(e) => setEditForm(f => ({ ...f, quantity_required: parseInt(e.target.value) || 1 }))}
                                                                className="w-16 sm:w-20 bg-overlay border border-border text-sm font-bold text-ink-primary p-1 sm:p-2 rounded-sm outline-none focus:border-accent text-center font-mono"
                                                            />
                                                        ) : (
                                                            <span className="text-[12px] sm:text-sm font-bold text-ink-primary">{item.quantity_required}</span>
                                                        )}
                                                    </td>
                                                    <td className="p-2 sm:p-4 text-center text-[12px] sm:text-sm font-medium text-ink-secondary">{item.is_dnm ? '—' : item.quantity_in_stock}</td>
                                                    <td className="p-2 sm:p-4 text-center">
                                                        {item.is_dnm ? (
                                                            <span className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 bg-red-50 text-red-600 text-[8px] sm:text-[10px] font-bold uppercase tracking-widest rounded-xs border border-red-100">DNM</span>
                                                        ) : shortage ? (
                                                            <span className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 bg-red-50 text-red-600 text-[8px] sm:text-[10px] font-bold uppercase tracking-widest rounded-xs border border-red-100">
                                                                <AlertTriangle size={8} className="sm:size-[10px]" /> Short
                                                            </span>
                                                        ) : (
                                                            <span className="inline-flex items-center gap-0.5 sm:gap-1 px-1.5 sm:px-2 py-0.5 sm:py-1 bg-emerald-50 text-emerald-600 text-[8px] sm:text-[10px] font-bold uppercase tracking-widest rounded-xs border border-emerald-100">
                                                                <CheckCircle2 size={8} className="sm:size-[10px]" /> Stocked
                                                            </span>
                                                        )}
                                                    </td>
                                                    <td className="p-2 sm:p-4 text-right">
                                                        {isEditing ? (
                                                            <div className="flex items-center justify-end gap-0.5 sm:gap-1">
                                                                <button onClick={() => setEditingItemId(null)}
                                                                    className="text-ink-muted hover:text-ink-primary transition-colors p-1 sm:p-2"
                                                                    title="Cancel">
                                                                    <X size={12} className="sm:size-[14px]" />
                                                                </button>
                                                                <button onClick={() => {
                                                                    const payload = {};
                                                                    if (editForm.quantity_required !== item.quantity_required) payload.quantity_required = editForm.quantity_required;
                                                                    if (editForm.reference_designators !== (item.reference_designators || '')) payload.reference_designators = editForm.reference_designators;
                                                                    if (Object.keys(payload).length > 0) updateItemMutation.mutate({ itemId: item.id, payload });
                                                                    else setEditingItemId(null);
                                                                }} disabled={updateItemMutation.isPending}
                                                                    className="text-emerald-600 hover:text-emerald-700 transition-colors p-1 sm:p-2"
                                                                    title="Save">
                                                                    {updateItemMutation.isPending ? <Loader2 size={12} className="sm:size-[14px] animate-spin" /> : <Check size={12} className="sm:size-[14px]" />}
                                                                </button>
                                                            </div>
                                                        ) : (
                                                            <div className="flex items-center justify-end gap-0.5 sm:gap-1">
                                                                {item.component_id && (
                                                                    <button onClick={() => navigate(`/inventory/${item.component_id}?tab=design`)}
                                                                        className="text-ink-muted hover:text-accent transition-colors p-1 sm:p-2"
                                                                        title="View symbol &amp; footprint libraries">
                                                                        <PenTool size={12} className="sm:size-[14px]" />
                                                                    </button>
                                                                )}
                                                                <button onClick={() => {
                                                                    setEditForm({
                                                                        quantity_required: item.quantity_required,
                                                                        reference_designators: item.reference_designators || '',
                                                                        is_dnm: item.is_dnm,
                                                                    });
                                                                    setEditingItemId(item.id);
                                                                }} className="text-ink-muted hover:text-accent transition-colors p-1 sm:p-2" title="Edit">
                                                                    <Edit3 size={12} className="sm:size-[14px]" />
                                                                </button>
                                                                <button onClick={() => { if(window.confirm('Remove component from BOM?')) deleteItemMutation.mutate(item.id); }} className="text-ink-muted hover:text-red-500 transition-colors p-1 sm:p-2">
                                                                    <Trash2 size={12} className="sm:size-[14px]" />
                                                                </button>
                                                            </div>
                                                        )}
                                                    </td>
                                                </tr>
                                            );
                                        })
                                            )}
                                        </tbody>
                                    </table>
                            </div>
                                </div>
                    </div>
                )}
            </div>
        );
    }

    return (
        <div className="px-4 sm:px-6 pb-10">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 sm:gap-0 mb-6 sm:mb-8">
                <div>
                    <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-ink-primary">Bills of Materials</h1>
                    <p className="text-[12px] sm:text-sm text-ink-muted mt-1 sm:mt-2 font-medium">Manage product assembly requirements</p>
                </div>
                <button
                    onClick={() => setView('add_bom')}
                    className="flex items-center justify-center gap-2 px-4 sm:px-5 py-2.5 sm:py-3 bg-accent text-white text-[9px] sm:text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-accent/90 transition-all shadow-lg active:scale-95"
                >
                    <Plus size={12} className="sm:size-[14px]" /> New BOM
                </button>
            </div>

            <div className="relative mb-6 sm:mb-8 max-w-md">
                <Search size={12} className="sm:size-[14px] absolute left-2.5 sm:left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
                <input type="text" value={bomSearch} onChange={(e) => setBomSearch(e.target.value)}
                    placeholder="Search BOMs by name, product, version..."
                    className="w-full bg-surface-raised border border-border text-sm pl-8 sm:pl-9 pr-8 sm:pr-3 py-2.5 sm:py-3 rounded-sm outline-none focus:border-accent transition-all font-sans text-ink-primary" />
                {bomSearch && (
                    <button onClick={() => setBomSearch('')} className="absolute right-2.5 sm:right-3 top-1/2 -translate-y-1/2 text-ink-muted hover:text-accent transition-colors">
                        <X size={12} className="sm:size-[14px]" />
                    </button>
                )}
            </div>

            {loadingBoms ? (
                <div className="flex items-center justify-center py-20 sm:py-32"><Loader2 size={20} className="sm:size-[28px] animate-spin text-accent" /></div>
            ) : filteredBoms.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                    {filteredBoms.map((bom) => (
                        <motion.button key={bom.id} onClick={() => { setSelectedBom(bom); setView('detail'); }}
                            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                            className="group text-left bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-6 hover:shadow-card hover:border-accent/40 transition-all duration-300 active:scale-[0.98]"
                        >
                            <div className="flex items-center justify-between mb-3 sm:mb-4">
                                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-overlay border border-border-light flex items-center justify-center group-hover:bg-accent/5 group-hover:border-accent/20 transition-all">
                                    <FileStack size={18} className="sm:size-[22px] text-ink-muted group-hover:text-accent transition-colors" />
                                </div>
                                <span className="text-[8px] sm:text-[9px] font-bold text-ink-muted uppercase tracking-widest px-1.5 sm:px-2 py-0.5 sm:py-1 rounded-xs border border-border">
                                    v{bom.version}
                                </span>
                            </div>
                            <h3 className="text-base sm:text-lg font-bold text-ink-primary mb-0.5 group-hover:text-accent transition-colors truncate">{bom.name}</h3>
                            <p className="text-[11px] sm:text-xs text-ink-muted mb-3 sm:mb-4 font-medium truncate">{bom.product_name || 'No linked product'}</p>
                            <div className="border-t border-border-light pt-3 sm:pt-4">
                                <span className="text-[9px] sm:text-[10px] font-bold text-ink-muted uppercase tracking-widest">
                                    {new Date(bom.created_at).toLocaleDateString()}
                                </span>
                            </div>
                        </motion.button>
                    ))}
                </div>
            ) : (
                <div className="py-20 sm:py-32 text-center text-ink-muted px-4">
                    <FileStack size={32} className="sm:size-[40px] mx-auto mb-3 sm:mb-4 text-ink-muted" />
                    <p className="text-base sm:text-lg font-semibold">No BOMs yet</p>
                    <p className="text-[12px] sm:text-sm mt-1">Create a Bill of Materials to start tracking product requirements.</p>
                </div>
            )}
        </div>
    );
};

export default BomPage;
