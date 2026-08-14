import { useState, useRef } from 'react';
import { useRecoilValue } from 'recoil';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { useApi } from '../../../hooks/useApi';
import { useToastContext } from '../../../hooks/useToastContext';
import { accessTokenAtom } from '../../../state/atoms';
import {
    Package, Plus, Loader2, FileText, Upload, Download,
    Trash2, Clock, User, Edit3, ArrowLeft, CheckCircle2, X,
    Folder, ChevronRight, ChevronDown, CircuitBoard, Cpu, Cog
} from 'lucide-react';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const STATUS_OPTIONS = ['Not Started', 'In Progress', 'Review', 'Completed'];
const STATUS_COLORS = {
    'Not Started': 'bg-slate-100 text-slate-500',
    'In Progress': 'bg-amber-50 text-amber-600',
    'Review': 'bg-blue-50 text-blue-600',
    'Completed': 'bg-emerald-50 text-emerald-600',
};

const initFormData = (product = null) => ({
    name: product?.name || '',
    description: product?.description || '',
    product_type: product?.attributes?.product_type || '',
    work_name: product?.attributes?.work_name || '',
    status_schematic: product?.attributes?.status_schematic || 'Not Started',
    status_pcb: product?.attributes?.status_pcb || 'Not Started',
    status_fab: product?.attributes?.status_fab || 'Not Started',
});

const ProductsPage = () => {
    const { callApi, downloadBlob } = useApi();
    const { addToast } = useToastContext();
    const queryClient = useQueryClient();
    const accessToken = useRecoilValue(accessTokenAtom);
    const [view, setView] = useState('list');
    const [selectedProduct, setSelectedProduct] = useState(null);
    const [uploadingCat, setUploadingCat] = useState(null);
    const [uploadProgress, setUploadProgress] = useState(null);
    const uploadCancelRef = useRef(false);
    const hardwareRef = useRef(null);
    const firmwareRef = useRef(null);
    const mechanicalRef = useRef(null);
    const hardwareFileRef = useRef(null);
    const firmwareFileRef = useRef(null);
    const mechanicalFileRef = useRef(null);
    const [expandedDirs, setExpandedDirs] = useState({});
    const [formData, setFormData] = useState(initFormData());
    const [isAddingType, setIsAddingType] = useState(false);
    const [newTypeInput, setNewTypeInput] = useState('');
    const [localTypes, setLocalTypes] = useState([]);
    const [productionQty, setProductionQty] = useState('');
    const [exportingRun, setExportingRun] = useState(false);
    const [exportingProc, setExportingProc] = useState(false);

    const { data: products = [], isLoading } = useQuery({
        queryKey: ['products'],
        queryFn: () => callApi('/products/'),
    });

    const { data: boms = [] } = useQuery({
        queryKey: ['boms'],
        queryFn: () => callApi('/boms/'),
    });

    const createMutation = useMutation({
        mutationFn: (payload) =>
            callApi('/products/', { method: 'POST', body: JSON.stringify(payload) }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['products'] });
            queryClient.invalidateQueries({ queryKey: ['boms'] });
            setView('list');
            setFormData(initFormData());
            setIsAddingType(false);
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, payload }) =>
            callApi(`/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
    onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['products'] });
        queryClient.invalidateQueries({ queryKey: ['product', selectedProduct?.id] });
        queryClient.invalidateQueries({ queryKey: ['boms'] });
        setView('detail');
    },
    });

    const deleteMutation = useMutation({
        mutationFn: (id) => callApi(`/products/${id}`, { method: 'DELETE' }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['products'] });
            setSelectedProduct(null);
            setView('list');
        },
    });

    const { data: productDetail } = useQuery({
        queryKey: ['product', selectedProduct?.id],
        queryFn: () => callApi(`/products/${selectedProduct.id}`),
        enabled: view === 'detail' && !!selectedProduct?.id,
    });

    const { data: productFiles = [], isLoading: loadingFiles } = useQuery({
        queryKey: ['product-files', selectedProduct?.id],
        queryFn: () => callApi(`/products/${selectedProduct.id}/files`),
        enabled: view === 'detail' && !!selectedProduct?.id,
    });

    const deleteFileMutation = useMutation({
        mutationFn: (fileId) =>
            callApi(`/products/files/${fileId}`, { method: 'DELETE' }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['product-files', selectedProduct?.id] });
        },
    });

    const deleteFolderMutation = useMutation({
        mutationFn: ({ category, directory }) => {
            const params = new URLSearchParams();
            if (directory) params.set('directory', directory);
            return callApi(`/products/${selectedProduct.id}/files/${category}?${params.toString()}`, { method: 'DELETE' });
        },
        onSuccess: (data) => {
            queryClient.invalidateQueries({ queryKey: ['product-files', selectedProduct?.id] });
            addToast(`Deleted ${data.count} file(s)`, 'success');
        },
        onError: (err) => {
            addToast(`Delete failed: ${err.message}`, 'error');
        },
    });

    const handleProcurement = async () => {
        if (!selectedProduct) return;
        const qty = Math.max(1, parseInt(productionQty) || 1);
        setExportingProc(true);
        try {
            const blob = await downloadBlob(`/export/product/${selectedProduct.id}/procurement?quantity=${qty}`);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${selectedProduct.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_x${qty}_procurement.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            addToast('Procurement list exported successfully', 'success');
        } catch (err) {
            addToast(`Export failed: ${err.message}`, 'error');
        } finally {
            setExportingProc(false);
        }
    };

    const handleProductionRun = async () => {
        if (!selectedProduct) return;
        const qty = Math.max(1, parseInt(productionQty) || 1);
        setExportingRun(true);
        try {
            const blob = await downloadBlob(`/export/product/${selectedProduct.id}/production-run?quantity=${qty}`);
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${selectedProduct.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_x${qty}_production_run.xlsx`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.URL.revokeObjectURL(url);
            addToast('Production run exported successfully', 'success');
        } catch (err) {
            addToast(`Export failed: ${err.message}`, 'error');
        } finally {
            setExportingRun(false);
        }
    };

    const handleUpload = async (category, files) => {
        if (!files?.length || !selectedProduct) return;
        uploadCancelRef.current = false;
        setUploadingCat(category);
        const total = files.length;
        setUploadProgress({ current: 0, total, fileName: '' });
        let success = 0, fail = 0, cancelled = false;
        for (let i = 0; i < total; i++) {
            if (uploadCancelRef.current) { cancelled = true; break; }
            const file = files[i];
            const dir = (file.webkitRelativePath || '').replace(file.name, '').replace(/\/$/, '').replace(/\\$/, '');
            setUploadProgress({ current: i + 1, total, fileName: file.name });
            try {
                const fd = new FormData();
                fd.append('file', file);
                if (dir) fd.append('directory', dir);
                const resp = await fetch(`http://localhost:8000/products/${selectedProduct.id}/files/upload/${category}`, {
                    method: 'POST',
                    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
                    body: fd,
                });
                if (!resp.ok) throw new Error(resp.statusText);
                success++;
            } catch (err) {
                fail++;
            }
        }
        queryClient.invalidateQueries({ queryKey: ['product-files', selectedProduct?.id] });
        if (cancelled) addToast(`Cancelled — ${success} uploaded, ${fail} failed`, 'warning');
        else if (fail === 0) addToast(`Uploaded ${success} file(s) to ${category}`, 'success');
        else addToast(`${success} uploaded, ${fail} failed`, 'error');
        setUploadingCat(null);
        setUploadProgress(null);
    };

    const buildPayload = () => {
        const { name, description, product_type, work_name, status_schematic, status_pcb, status_fab } = formData;
        return {
            name,
            description,
            attributes: { product_type, work_name, status_schematic, status_pcb, status_fab },
        };
    };

    const handleCreate = (e) => {
        e.preventDefault();
        if (!formData.name.trim()) return;
        createMutation.mutate(buildPayload());
    };

    const handleUpdate = (e) => {
        e.preventDefault();
        if (!formData.name.trim()) return;
        updateMutation.mutate({ id: selectedProduct.id, payload: buildPayload() });
    };

    const openDetail = (product) => {
        setSelectedProduct(product);
        setView('detail');
    };

    const attrs = (d) => d?.attributes || {};

    if (view === 'add' || view === 'edit') {
        const isEdit = view === 'edit';
        const handleSubmit = isEdit ? handleUpdate : handleCreate;
        const mutation = isEdit ? updateMutation : createMutation;

        return (
            <div className="px-4 sm:px-6 pb-10 transition-colors duration-200">
                <div className="flex items-center gap-4 mb-6 sm:mb-8">
                    <button onClick={() => { setView(isEdit ? 'detail' : 'list'); setFormData(initFormData()); setIsAddingType(false); }} className="p-2 hover:bg-overlay rounded-full transition-colors group">
                        <ArrowLeft size={20} className="text-ink-muted group-hover:text-accent" />
                    </button>
                    <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-muted">
                        <span>Products</span>
                        <span>/</span>
                        <span className="text-ink-primary">{isEdit ? 'Edit' : 'New Product'}</span>
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-start gap-4 mb-8 sm:mb-12">
                    <div>
                        <h1 className="text-3xl sm:text-5xl font-bold tracking-tightest text-ink-primary">
                            {isEdit ? selectedProduct.name : 'New Product'}
                        </h1>
                        <p className="text-sm text-ink-muted mt-2 font-medium">
                            {isEdit ? 'Update product details' : 'Create a new product entry'}
                        </p>
                    </div>
                    <button
                        onClick={handleSubmit}
                        disabled={mutation.isPending || !formData.name.trim()}
                        className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 bg-accent text-white text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-accent/90 transition-all shadow-lg active:scale-95 disabled:opacity-50"
                    >
                        {mutation.isPending ? <Loader2 size={14} className="animate-spin" /> : null}
                        {mutation.isPending ? 'Saving...' : 'Save Product'}
                    </button>
                </div>

                <div className="max-w-5xl space-y-8">
                    <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8">
                        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-6">General Information</p>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div>
                                <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Product Name</label>
                                <input type="text" autoFocus value={formData.name}
                                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                                    placeholder="e.g. Smart Sensor v2"
                                    className="w-full bg-surface-raised border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all" />
                            </div>
                            <div>
                                <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight flex items-center justify-between mb-2">
                                    <span>Product Type</span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setIsAddingType(!isAddingType);
                                            setNewTypeInput('');
                                        }}
                                        className="text-accent hover:text-accent/80 flex items-center gap-1 font-bold font-sans"
                                    >
                                        {isAddingType ? <X size={12} strokeWidth={3} /> : <Plus size={12} strokeWidth={3} />}
                                        {isAddingType ? 'Cancel' : 'Add Type'}
                                    </button>
                                </label>
                                {isAddingType ? (
                                    <div className="flex flex-col sm:flex-row gap-2">
                                        <input
                                            type="text"
                                            autoFocus
                                            value={newTypeInput}
                                            onChange={(e) => setNewTypeInput(e.target.value)}
                                            placeholder="Enter custom product type..."
                                            className="flex-1 bg-surface-raised border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all font-sans"
                                            onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    if (newTypeInput.trim()) {
                                                        setLocalTypes(prev => [...prev, newTypeInput.trim()]);
                                                        setFormData({ ...formData, product_type: newTypeInput.trim() });
                                                    }
                                                    setIsAddingType(false);
                                                }
                                            }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => {
                                                if (newTypeInput.trim()) {
                                                    setLocalTypes(prev => [...prev, newTypeInput.trim()]);
                                                    setFormData({ ...formData, product_type: newTypeInput.trim() });
                                                }
                                                setIsAddingType(false);
                                            }}
                                            className="px-4 py-3 bg-slate-900 hover:bg-accent text-white text-xs font-bold uppercase tracking-widest rounded-sm transition-all"
                                        >
                                            OK
                                        </button>
                                    </div>
                                ) : (
                                    <select value={formData.product_type}
                                        onChange={(e) => setFormData({ ...formData, product_type: e.target.value })}
                                        className="w-full bg-surface-raised border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all font-sans">
                                        <option value="">Select type...</option>
                                        {Array.from(new Set([
                                            ...products.map(p => p.attributes?.product_type).filter(Boolean),
                                            ...localTypes,
                                            formData.product_type
                                        ].filter(Boolean))).map(pt => (
                                            <option key={pt} value={pt}>{pt}</option>
                                        ))}
                                    </select>
                                )}
                            </div>
                            <div>
                                <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Product Work Name</label>
                                <input type="text" value={formData.work_name}
                                    onChange={(e) => setFormData({ ...formData, work_name: e.target.value })}
                                    placeholder="e.g. Indoor Sensor Node"
                                    className="w-full bg-surface-raised border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all" />
                            </div>
                        </div>
                        <div className="mt-6">
                            <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Description</label>
                            <textarea rows={4} value={formData.description}
                                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                                placeholder="Product description, specifications, notes..."
                                className="w-full bg-surface-raised border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all resize-none" />
                        </div>
                    </div>

                    <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-8">
                        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-6">Development Status</p>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            {[
                                { key: 'status_schematic', label: 'Schematic' },
                                { key: 'status_pcb', label: 'PCB Layout' },
                                { key: 'status_fab', label: 'Fabrication' },
                            ].map(({ key, label }) => (
                                <div key={key}>
                                    <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-3">{label}</label>
                                    <div className="flex flex-wrap gap-2">
                                        {STATUS_OPTIONS.map((opt) => (
                                            <button key={opt} type="button"
                                                onClick={() => setFormData({ ...formData, [key]: opt })}
                                                className={`text-[9px] font-bold uppercase tracking-widest px-3 py-2 rounded-sm border transition-all ${
                                                    formData[key] === opt
                                                        ? 'bg-accent text-white border-accent'
                                                        : 'bg-surface-raised text-ink-muted border-border hover:border-slate-300'
                                                }`}
                                            >
                                                {opt === 'Completed' ? <CheckCircle2 size={10} className="inline mr-1" /> : null}
                                                {opt}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {mutation.isError && (
                        <div className="p-4 bg-red-50 border border-red-100 rounded-sm">
                            <p className="text-[10px] font-bold text-red-600">Failed: {mutation.error?.message || 'Something went wrong'}</p>
                        </div>
                    )}

                    {isEdit && (
                        <div className="flex justify-end">
                            <button type="button" onClick={() => { if (window.confirm('Delete this product permanently?')) { deleteMutation.mutate(selectedProduct.id); } }}
                                disabled={deleteMutation.isPending}
                                className="text-[10px] font-bold text-red-500 hover:text-red-700 uppercase tracking-widest transition-colors">
                                Delete Product
                            </button>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (view === 'detail' && selectedProduct) {
        const a = attrs(productDetail);
        return (
            <div className="px-4 sm:px-6 pb-10 transition-colors duration-200">
                <div className="flex items-center gap-4 mb-6 sm:mb-8">
                    <button onClick={() => { setSelectedProduct(null); setView('list'); }} className="p-2 hover:bg-overlay rounded-full transition-colors group">
                        <ArrowLeft size={20} className="text-ink-muted group-hover:text-accent" />
                    </button>
                    <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-muted">
                        <span>Products</span>
                        <span>/</span>
                        <span className="text-ink-primary">{selectedProduct.name}</span>
                    </div>
                </div>

                <div className="max-w-5xl space-y-8">
                    <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8">
                        <div className="flex justify-between items-start mb-6">
                            <div>
                                <h1 className="text-2xl sm:text-4xl font-bold tracking-tightest text-ink-primary mb-2">{productDetail?.name}</h1>
                                {a.work_name && (
                                    <p className="text-sm text-ink-secondary font-medium">{a.work_name}</p>
                                )}
                            </div>
                            <button onClick={() => { setFormData(initFormData(productDetail)); setView('edit'); }}
                                    className="p-2 text-ink-muted hover:text-accent transition-colors" title="Edit Product">
                                <Edit3 size={16} />
                            </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 mb-6">
                            {a.product_type && (
                                <div>
                                    <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-1">Type</p>
                                    <p className="text-sm font-semibold text-ink-primary">{a.product_type}</p>
                                </div>
                            )}
                            <div>
                                <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-1">Created</p>
                                <p className="text-sm font-semibold text-ink-primary">{new Date(productDetail?.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</p>
                            </div>
                            {a.bom_refs?.length > 0 && (
                                <div>
                                    <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-1">BOMs ({a.bom_refs.length})</p>
                                    <div className="space-y-1">
                                        {a.bom_refs.map(bomId => {
                                            const linked = boms.find(b => b.id === bomId);
                                            return linked ? (
                                                <div key={bomId} className="bg-overlay rounded-sm px-2.5 py-1.5">
                                                    <p className="text-sm font-semibold text-ink-primary">{linked.name}</p>
                                                    <p className="text-[10px] text-ink-muted">v{linked.version}</p>
                                                </div>
                                            ) : (
                                                <p key={bomId} className="text-sm font-semibold text-ink-muted italic">BOM not found</p>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </div>
                        {productDetail?.description && (
                            <div className="bg-overlay rounded-sm p-4">
                                <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-2">Description</p>
                                <p className="text-sm text-ink-secondary leading-relaxed">{productDetail.description}</p>
                            </div>
                        )}
                    </div>

                    <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8">
                        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-6">Development Status</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                            {[
                                { key: 'status_schematic', label: 'Schematic' },
                                { key: 'status_pcb', label: 'PCB Layout' },
                                { key: 'status_fab', label: 'Fabrication' },
                            ].map(({ key, label }) => {
                                const val = a[key] || 'Not Started';
                                return (
                                    <div key={key} className="bg-overlay rounded-sm p-4 text-center">
                                        <p className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-3">{label}</p>
                                        <span className={`inline-block text-[10px] font-bold px-3 py-1.5 rounded-xs uppercase tracking-wider ${STATUS_COLORS[val] || STATUS_COLORS['Not Started']}`}>
                                            {val === 'Completed' && <CheckCircle2 size={10} className="inline mr-1" />}
                                            {val}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="space-y-6">
                        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest">Upload Files</p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                            {[
                                { cat: 'hardware', icon: CircuitBoard, label: 'Hardware', color: 'text-blue-500', ref: hardwareRef, fileRef: hardwareFileRef },
                                { cat: 'firmware', icon: Cpu, label: 'Firmware', color: 'text-emerald-500', ref: firmwareRef, fileRef: firmwareFileRef },
                                { cat: 'mechanical', icon: Cog, label: 'Mechanical', color: 'text-amber-500', ref: mechanicalRef, fileRef: mechanicalFileRef },
                            ].map(({ cat, icon: Icon, label, color, ref, fileRef }) => (
                                <div key={cat}
                                    className="border-2 border-dashed border-border rounded-xl p-6 bg-surface-raised"
                                >
                                    <input ref={fileRef} type="file" multiple onChange={(e) => handleUpload(cat, e.target.files)} className="hidden" />
                                    <input ref={ref} type="file" {...{webkitdirectory: ''}} onChange={(e) => handleUpload(cat, e.target.files)} className="hidden" />
                                    <div className={`w-12 h-12 rounded-full bg-overlay border border-border-light flex items-center justify-center mx-auto mb-3 ${color}`}>
                                        {uploadingCat === cat ? <Loader2 size={20} className="animate-spin" /> : <Icon size={20} />}
                                    </div>
                                    <p className="text-sm font-bold text-center text-ink-secondary mb-3">{label}</p>
                                    {uploadingCat === cat ? (
                                        <p className="text-xs text-center text-accent font-semibold">Uploading...</p>
                                    ) : (
                                        <div className="flex gap-2">
                                            <button onClick={() => fileRef.current?.click()}
                                                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-accent/10 text-accent text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-accent/20 transition-all active:scale-95"
                                            >
                                                <FileText size={12} /> Files
                                            </button>
                                            <button onClick={() => ref.current?.click()}
                                                className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 bg-overlay text-ink-secondary text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-accent/10 hover:text-accent transition-all active:scale-95"
                                            >
                                                <Folder size={12} /> Folder
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>

                        {uploadProgress && (
                            <div className="bg-surface-raised border border-border rounded-xl p-4 space-y-2">
                                <div className="flex items-center justify-between text-[10px] font-bold text-ink-muted uppercase tracking-widest">
                                    <span>Uploading {uploadProgress.current} of {uploadProgress.total}</span>
                                    <span>{Math.round((uploadProgress.current / uploadProgress.total) * 100)}%</span>
                                </div>
                                <div className="w-full h-2 bg-overlay rounded-full overflow-hidden">
                                    <div className="h-full bg-accent rounded-full transition-all duration-300"
                                        style={{ width: `${(uploadProgress.current / uploadProgress.total) * 100}%` }}
                                    />
                                </div>
                                <div className="flex items-center justify-between gap-3">
                                    <p className="text-[10px] text-ink-muted truncate flex-1">{uploadProgress.fileName}</p>
                                    <button onClick={() => { uploadCancelRef.current = true; }}
                                        className="text-[9px] font-bold text-red-500 hover:text-red-400 uppercase tracking-widest shrink-0"
                                    >
                                        Cancel
                                    </button>
                                </div>
                            </div>
                        )}

                        {loadingFiles ? (
                            <div className="flex items-center justify-center py-16"><Loader2 size={20} className="animate-spin text-accent" /></div>
                        ) : productFiles.length > 0 ? (
                            <div className="space-y-6">
                                <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest flex items-center gap-2">
                                    <FileText size={12} /> Attached Files ({productFiles.length})
                                </p>
                                {['hardware', 'firmware', 'mechanical'].map((cat) => {
                                    const files = productFiles.filter(f => (f.file_category || '') === cat);
                                    if (!files.length) return null;
                                    // Build folder tree
                                    const tree = {};
                                    files.forEach(f => {
                                        const dir = (f.file_directory || '').split('/').filter(Boolean);
                                        let node = tree;
                                        dir.forEach(part => { if (!node[part]) node[part] = {}; node = node[part]; });
                                        if (!node._files) node._files = [];
                                        node._files.push(f);
                                    });
                                    const catMeta = { hardware: { icon: CircuitBoard, label: 'Hardware', color: 'text-blue-500' }, firmware: { icon: Cpu, label: 'Firmware', color: 'text-emerald-500' }, mechanical: { icon: Cog, label: 'Mechanical', color: 'text-amber-500' } };
                                    const { icon: CatIcon, label: catLabel, color } = catMeta[cat];
                                    const renderTree = (node, depth = 0, parentPath = []) => {
                                        const folders = Object.keys(node).filter(k => k !== '_files');
                                        return (
                                            <>
                                                {folders.map(folder => {
                                                    const key = `${cat}-${folder}-${depth}`;
                                                    const isOpen = expandedDirs[key] ?? false;
                                                    const fullPath = [...parentPath, folder].join('/');
                                                    return (
                                                        <div key={key} className="group">
                                                            <div className="flex items-center gap-2 py-2 px-3">
                                                                <button onClick={() => setExpandedDirs(p => ({ ...p, [key]: !isOpen }))}
                                                                    className="flex items-center gap-2 flex-1 text-left hover:bg-overlay rounded-sm transition-all text-xs font-bold text-ink-secondary"
                                                                >
                                                                    {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                                                    <Folder size={14} className="text-accent" />
                                                                    {folder}
                                                                </button>
                                                                <button onClick={() => {
                                                                    if (window.confirm(`Delete folder "${fullPath}" and all its files?`))
                                                                        deleteFolderMutation.mutate({ category: cat, directory: fullPath });
                                                                }}
                                                                    disabled={deleteFolderMutation.isPending}
                                                                    className="p-1.5 rounded-sm text-ink-muted hover:text-red-500 hover:bg-red-50 transition-all opacity-0 group-hover:opacity-100" title="Delete folder"
                                                                >
                                                                    <Trash2 size={11} />
                                                                </button>
                                                            </div>
                                                            {isOpen && <div className="ml-4 border-l border-border pl-2">{renderTree(node[folder], depth + 1, [...parentPath, folder])}</div>}
                                                        </div>
                                                    );
                                                })}
                                                {(node._files || []).map(f => (
                                                    <motion.div key={f.id} layout initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                                                        className="group flex items-center justify-between px-4 py-3 ml-4 bg-surface-raised border border-border rounded-lg hover:shadow-card hover:border-accent/30 transition-all"
                                                    >
                                                        <div className="flex items-center gap-3 min-w-0 flex-1">
                                                            <div className="w-8 h-8 rounded-lg bg-overlay border border-border-light flex items-center justify-center shrink-0">
                                                                <FileText size={14} className="text-ink-muted" />
                                                            </div>
                                                            <div className="min-w-0">
                                                                <p className="text-sm font-semibold text-ink-primary truncate">{f.file_name}</p>
                                                                <div className="flex items-center gap-2 text-[10px] text-ink-muted mt-0.5">
                                                                    <span>{f.file_size_display || '—'}</span>
                                                                    <span className="flex items-center gap-1"><Clock size={10} />{new Date(f.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="flex items-center gap-1 shrink-0 ml-3">
                                                            <a href={`http://localhost:8000${f.download_url}`} target="_blank" rel="noopener noreferrer"
                                                                className="p-2 rounded-sm text-ink-muted hover:text-accent hover:bg-overlay transition-all" title="Download">
                                                                <Download size={13} />
                                                            </a>
                                                            <button onClick={() => { if (window.confirm(`Delete "${f.file_name}"?`)) deleteFileMutation.mutate(f.id); }}
                                                                disabled={deleteFileMutation.isPending}
                                                                className="p-2 rounded-sm text-ink-muted hover:text-red-500 hover:bg-red-50 transition-all" title="Delete">
                                                                <Trash2 size={13} />
                                                            </button>
                                                        </div>
                                                    </motion.div>
                                                ))}
                                            </>
                                        );
                                    };
                                    return (
                                        <div key={cat} className="space-y-1">
                                            <p className={`text-[10px] font-bold uppercase tracking-widest flex items-center gap-2 ${color} mb-2`}>
                                                <CatIcon size={14} /> {catLabel} ({files.length})
                                            </p>
                                            {renderTree(tree)}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="py-16 text-center text-ink-muted">
                                <FileText size={28} className="mx-auto mb-3 text-ink-muted" />
                                <p className="text-sm font-semibold">No files attached</p>
                                <p className="text-[10px] mt-1">Upload a datasheet, manual, or any related document.</p>
                            </div>
                        )}
                    </div>

                    <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8">
                        <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest mb-6">Production Run Export</p>
                        <p className="text-sm text-ink-secondary mb-4">
                            Generate a consolidated BOM from all linked BOMs with quantities multiplied by your desired production count.
                        </p>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3 sm:gap-4">
                            <div className="w-full sm:flex-1 sm:max-w-xs">
                                <label className="text-[9px] font-black text-ink-muted uppercase tracking-widest mb-1.5 block">Quantity to build</label>
                                <input type="number" min="1" placeholder="1"
                                    value={productionQty}
                                    onChange={e => setProductionQty(e.target.value)}
                                    onBlur={e => { const v = parseInt(e.target.value); if (isNaN(v) || v < 1) setProductionQty(''); }}
                                    className="w-full px-4 py-2.5 bg-overlay border border-border rounded-sm text-sm font-semibold text-ink-primary focus:outline-none focus:ring-2 focus:ring-accent/30 focus:border-accent transition-all"
                                />
                            </div>
                            <button onClick={handleProductionRun} disabled={exportingRun || !a.bom_refs?.length}
                                className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 bg-accent text-white text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg active:scale-95">
                                {exportingRun ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                                {exportingRun ? 'Exporting...' : 'Prod Run'}
                            </button>
                            <button onClick={handleProcurement} disabled={exportingProc || !a.bom_refs?.length}
                                className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg active:scale-95">
                                {exportingProc ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                                {exportingProc ? 'Exporting...' : 'Procurement'}
                            </button>
                        </div>
                        {!a.bom_refs?.length && (
                            <p className="text-[10px] text-amber-600 mt-3 font-semibold">No BOMs linked to this product.</p>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="px-4 sm:px-6 pb-10 transition-colors duration-200">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 sm:mb-12">
                <div>
                    <h1 className="text-3xl sm:text-5xl font-bold tracking-tightest text-ink-primary">Products</h1>
                    <p className="text-sm text-ink-muted mt-2 font-medium">{products.length} product{products.length !== 1 ? 's' : ''} registered</p>
                </div>
                <button
                    onClick={() => { setFormData(initFormData()); setView('add'); setIsAddingType(false); setNewTypeInput(''); }}
                    className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 bg-accent text-white text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-accent/90 transition-all shadow-lg active:scale-95"
                >
                    <Plus size={14} /> New Product
                </button>
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center py-32"><Loader2 size={28} className="animate-spin text-accent" /></div>
            ) : products.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {products.map((product) => {
                        const a = attrs(product);
                        return (
                            <motion.button key={product.id} onClick={() => openDetail(product)}
                                initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                                className="group text-left bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-6 hover:shadow-card hover:border-accent/40 transition-all duration-300 active:scale-[0.98]"
                            >
                                <div className="flex items-center justify-between mb-4">
                                    <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-overlay border border-border-light flex items-center justify-center group-hover:bg-accent/5 group-hover:border-accent/20 transition-all">
                                        <Package size={18} className="sm:hidden text-ink-muted group-hover:text-accent transition-colors" />
                                        <Package size={22} className="hidden sm:block text-ink-muted group-hover:text-accent transition-colors" />
                                    </div>
                                    {a.product_type && (
                                        <span className="text-[9px] font-bold text-ink-muted uppercase tracking-widest px-2 py-1 rounded-xs border border-border">
                                            {a.product_type}
                                        </span>
                                    )}
                                </div>
                                <h3 className="text-base sm:text-lg font-bold text-ink-primary mb-0.5 group-hover:text-accent transition-colors">{product.name}</h3>
                                {a.work_name && <p className="text-xs text-ink-muted mb-2">{a.work_name}</p>}
                                {product.description && <p className="text-sm text-ink-secondary line-clamp-2">{product.description}</p>}
                                <div className="flex items-center gap-3 mt-4 text-[10px] text-ink-muted font-bold uppercase tracking-widest">
                                    <span>{new Date(product.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                                </div>
                            </motion.button>
                        );
                    })}
                </div>
            ) : (
                <div className="py-32 text-center text-ink-muted">
                    <Package size={40} className="mx-auto mb-4 text-ink-muted" />
                    <p className="text-lg font-semibold">No products yet</p>
                    <p className="text-sm mt-1">Click "New Product" to add your first product.</p>
                </div>
            )}
        </div>
    );
};

export default ProductsPage;
