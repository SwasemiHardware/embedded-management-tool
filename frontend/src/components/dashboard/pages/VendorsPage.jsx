import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { useApi } from '../../../hooks/useApi';
import {
    Store, Plus, Loader2, ArrowLeft, Save, Trash2, Edit3,
    Globe, Mail, Phone, FileText, X, ChevronRight, Package
} from 'lucide-react';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const initVendorForm = (v = null) => ({
    name: v?.name || '',
    website: v?.website || '',
    contact_email: v?.contact_email || '',
    contact_phone: v?.contact_phone || '',
    notes: v?.notes || '',
});

const VendorsPage = () => {
    const { callApi } = useApi();
    const queryClient = useQueryClient();

    const [view, setView] = useState('list'); // 'list' | 'detail' | 'add'
    const [selected, setSelected] = useState(null);
    const [form, setForm] = useState(initVendorForm());
    const [isEditing, setIsEditing] = useState(false);

    const { data: vendors = [], isLoading } = useQuery({
        queryKey: ['vendors'],
        queryFn: () => callApi('/vendors/'),
    });

    const createMutation = useMutation({
        mutationFn: (p) => callApi('/vendors/', { method: 'POST', body: JSON.stringify(p) }),
        onSuccess: (newV) => {
            queryClient.invalidateQueries({ queryKey: ['vendors'] });
            setSelected(newV);
            setView('detail');
            setForm(initVendorForm());
        },
    });

    const updateMutation = useMutation({
        mutationFn: ({ id, payload }) => callApi(`/vendors/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
        onSuccess: (updated) => {
            queryClient.invalidateQueries({ queryKey: ['vendors'] });
            setSelected(updated);
            setIsEditing(false);
        },
    });

    const deleteMutation = useMutation({
        mutationFn: (id) => callApi(`/vendors/${id}`, { method: 'DELETE' }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['vendors'] });
            setView('list');
            setSelected(null);
        },
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!form.name.trim()) return;
        if (view === 'add') {
            createMutation.mutate(form);
        } else if (isEditing) {
            updateMutation.mutate({ id: selected.id, payload: form });
        }
    };

    const openEdit = (v) => {
        setSelected(v);
        setForm(initVendorForm(v));
        setIsEditing(true);
    };

    // ---- ADD / EDIT FORM ----
    if (view === 'add' || isEditing) {
        const isPending = createMutation.isPending || updateMutation.isPending;
        return (
            <div className="px-4 sm:px-6 pb-10 transition-colors duration-200">
                <button
                    onClick={() => { isEditing ? setIsEditing(false) : setView('list'); }}
                    className="mb-6 sm:mb-8 flex items-center gap-2 text-ink-muted hover:text-accent transition-colors"
                >
                    <ArrowLeft size={16} />
                    <span className="text-xs font-bold uppercase tracking-widest">
                        {isEditing ? 'Back to Vendor' : 'Back to Vendors'}
                    </span>
                </button>

                <div className="max-w-2xl">
                    <h1 className="text-3xl sm:text-4xl font-bold tracking-tightest text-ink-primary mb-2">
                        {isEditing ? `Edit ${selected.name}` : 'New Vendor'}
                    </h1>
                    <p className="text-sm text-ink-muted mb-8 sm:mb-10">
                        {isEditing ? 'Update vendor information' : 'Add a supplier or vendor to your system'}
                    </p>

                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8 space-y-6">
                            <p className="text-[10px] font-black text-ink-muted uppercase tracking-widest">Vendor Details</p>

                            <div>
                                <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Vendor / Supplier Name *</label>
                                <input
                                    type="text" autoFocus required
                                    value={form.name}
                                    onChange={e => setForm({ ...form, name: e.target.value })}
                                    placeholder="e.g. Mouser Electronics, LCSC, Digi-Key"
                                    className="w-full bg-overlay border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all font-sans"
                                />
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Website</label>
                                <div className="relative">
                                    <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                                    <input
                                        type="url"
                                        value={form.website}
                                        onChange={e => setForm({ ...form, website: e.target.value })}
                                        placeholder="https://www.mouser.com"
                                        className="w-full bg-overlay border border-border text-sm pl-9 pr-3 py-3 rounded-sm outline-none focus:border-accent transition-all font-sans"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Contact Email</label>
                                    <div className="relative">
                                        <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                                        <input
                                            type="email"
                                            value={form.contact_email}
                                            onChange={e => setForm({ ...form, contact_email: e.target.value })}
                                            placeholder="sales@vendor.com"
                                            className="w-full bg-overlay border border-border text-sm pl-9 pr-3 py-3 rounded-sm outline-none focus:border-accent transition-all font-sans"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Contact Phone</label>
                                    <div className="relative">
                                        <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
                                        <input
                                            type="tel"
                                            value={form.contact_phone}
                                            onChange={e => setForm({ ...form, contact_phone: e.target.value })}
                                            placeholder="+1 800 346 6873"
                                            className="w-full bg-overlay border border-border text-sm pl-9 pr-3 py-3 rounded-sm outline-none focus:border-accent transition-all font-sans"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div>
                                <label className="text-[10px] font-bold text-ink-secondary uppercase tracking-tight block mb-2">Notes</label>
                                <textarea
                                    rows={3}
                                    value={form.notes}
                                    onChange={e => setForm({ ...form, notes: e.target.value })}
                                    placeholder="Payment terms, shipping conditions, account number..."
                                    className="w-full bg-overlay border border-border text-sm p-3 rounded-sm outline-none focus:border-accent transition-all font-sans resize-none"
                                />
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={isPending || !form.name.trim()}
                            className="w-full flex items-center justify-center gap-2 bg-accent hover:bg-accent/90 text-white text-[10px] font-bold uppercase tracking-widest py-4 rounded-sm shadow-lg transition-all disabled:opacity-50"
                        >
                            {isPending ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                            {isEditing ? 'Save Changes' : 'Create Vendor'}
                        </button>
                    </form>
                </div>
            </div>
        );
    }

    // ---- DETAIL VIEW ----
    if (view === 'detail' && selected) {
        return (
            <div className="px-4 sm:px-6 pb-10 transition-colors duration-200">
                <div className="flex items-center gap-4 mb-6 sm:mb-8">
                    <button onClick={() => { setSelected(null); setView('list'); }} className="p-2 hover:bg-overlay rounded-full transition-colors group">
                        <ArrowLeft size={20} className="text-ink-muted group-hover:text-accent" />
                    </button>
                    <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-ink-muted">
                        <span>Vendors</span><span>/</span><span className="text-ink-primary">{selected.name}</span>
                    </div>
                </div>

                <div className="max-w-4xl space-y-6">
                    <div className="bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-8">
                        <div className="flex justify-between items-start mb-6">
                            <div>
                                <h1 className="text-2xl sm:text-4xl font-bold tracking-tightest text-ink-primary mb-1">{selected.name}</h1>
                                {selected.component_count != null && (
                                    <p className="text-sm text-ink-muted font-medium">{selected.component_count} component{selected.component_count !== 1 ? 's' : ''} sourced</p>
                                )}
                            </div>
                            <div className="flex gap-2">
                                <button onClick={() => openEdit(selected)} className="p-2 text-ink-muted hover:text-accent border border-border hover:border-slate-300 rounded-sm transition-all">
                                    <Edit3 size={16} />
                                </button>
                                <button onClick={() => { if (window.confirm('Delete this vendor?')) deleteMutation.mutate(selected.id); }} className="p-2 text-ink-muted hover:text-red-500 border border-border hover:border-red-200 rounded-sm transition-all">
                                    <Trash2 size={16} />
                                </button>
                            </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            {selected.website && (
                                <a href={selected.website} target="_blank" rel="noopener noreferrer"
                                    className="flex items-center gap-3 p-4 bg-overlay rounded-lg hover:bg-accent/5 transition-colors group">
                                    <Globe size={16} className="text-ink-muted group-hover:text-accent shrink-0" />
                                    <span className="text-sm font-medium text-ink-primary group-hover:text-accent truncate">{selected.website.replace(/^https?:\/\//, '')}</span>
                                </a>
                            )}
                            {selected.contact_email && (
                                <a href={`mailto:${selected.contact_email}`}
                                    className="flex items-center gap-3 p-4 bg-overlay rounded-lg hover:bg-accent/5 transition-colors group">
                                    <Mail size={16} className="text-ink-muted group-hover:text-accent shrink-0" />
                                    <span className="text-sm font-medium text-ink-primary group-hover:text-accent truncate">{selected.contact_email}</span>
                                </a>
                            )}
                            {selected.contact_phone && (
                                <a href={`tel:${selected.contact_phone}`}
                                    className="flex items-center gap-3 p-4 bg-overlay rounded-lg hover:bg-accent/5 transition-colors group">
                                    <Phone size={16} className="text-ink-muted group-hover:text-accent shrink-0" />
                                    <span className="text-sm font-medium text-ink-primary group-hover:text-accent">{selected.contact_phone}</span>
                                </a>
                            )}
                        </div>

                        {selected.notes && (
                            <div className="mt-6 p-4 bg-amber-50 border border-amber-100 rounded-lg">
                                <p className="text-[9px] font-black text-amber-600 uppercase tracking-widest mb-1">Notes</p>
                                <p className="text-sm text-amber-900">{selected.notes}</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        );
    }

    // ---- LIST VIEW ----
    return (
        <div className="px-4 sm:px-6 pb-10 transition-colors duration-200">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 sm:mb-12">
                <div>
                    <h1 className="text-3xl sm:text-5xl font-bold tracking-tightest text-ink-primary">Vendors</h1>
                    <p className="text-sm text-ink-muted mt-2 font-medium">Manage suppliers and pricing sources</p>
                </div>
                <button
                    onClick={() => { setForm(initVendorForm()); setView('add'); }}
                    className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-3 bg-accent text-white text-[10px] font-bold uppercase tracking-widest rounded-sm hover:bg-accent/90 transition-all shadow-lg active:scale-95"
                >
                    <Plus size={14} /> New Vendor
                </button>
            </div>

            {isLoading ? (
                <div className="flex items-center justify-center py-32"><Loader2 size={28} className="animate-spin text-accent" /></div>
            ) : vendors.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {vendors.map(v => (
                        <motion.button
                            key={v.id}
                            onClick={() => { setSelected(v); setView('detail'); }}
                            initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
                            className="group text-left bg-surface-raised border border-border rounded-xl shadow-panel p-4 sm:p-6 hover:shadow-card hover:border-accent/40 transition-all duration-300 active:scale-[0.98]"
                        >
                            <div className="flex items-start justify-between mb-4">
                                <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl bg-overlay border border-border-light flex items-center justify-center group-hover:bg-accent/5 group-hover:border-accent/20 transition-all">
                                    <Store size={18} className="sm:hidden text-ink-muted group-hover:text-accent transition-colors" />
                                    <Store size={22} className="hidden sm:block text-ink-muted group-hover:text-accent transition-colors" />
                                </div>
                                <ChevronRight size={16} className="text-ink-muted group-hover:text-accent mt-1 transition-colors" />
                            </div>
                            <h3 className="text-base sm:text-lg font-bold text-ink-primary mb-0.5 group-hover:text-accent transition-colors">{v.name}</h3>
                            {v.website && (
                                <p className="text-xs text-ink-muted mb-3 truncate">{v.website.replace(/^https?:\/\//, '')}</p>
                            )}
                            <div className="border-t border-border-light pt-3 flex items-center gap-2 text-[10px] text-ink-muted font-bold uppercase tracking-widest">
                                <Package size={11} />
                                <span>{v.component_count || 0} component{v.component_count !== 1 ? 's' : ''}</span>
                            </div>
                        </motion.button>
                    ))}
                </div>
            ) : (
                <div className="py-32 text-center text-ink-muted">
                    <Store size={40} className="mx-auto mb-4 text-ink-muted" />
                    <p className="text-lg font-semibold">No vendors yet</p>
                    <p className="text-sm mt-1">Add your first supplier to start tracking pricing.</p>
                </div>
            )}
        </div>
    );
};

export default VendorsPage;
