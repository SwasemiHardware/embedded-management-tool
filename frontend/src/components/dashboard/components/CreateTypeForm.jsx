import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Trash2, Plus, ArrowLeft, Info, Loader2, HelpCircle, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useComponentTypes } from '../../../hooks/useComponentTypes';
import { useApi } from '../../../hooks/useApi';
import { useToastContext } from '../../../hooks/useToastContext';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const FIELD_DESCRIPTIONS = {
    string: "Simple text for names, manufacturers, or serial numbers.",
    number: "Raw numeric data for counts or simple identifiers.",
    boolean: "Yes/No toggles for compliance (e.g., RoHS, Active).",
    value: "Values with unit suffixes (e.g., 10KOhm, 3.3V, 100uF).",
    file: "Storage for PDF datasheets, footprint images, or certificates.",
    select: "Pre-defined dropdown options to prevent data entry errors.",
    url: "Clickable links to supplier pages or manufacturer portals.",
    vendor: "Vendor selector — shows a dropdown of all registered vendors when adding a component.",
    pricing_tiers: "Quantity-break pricing — lets you enter prices for different order quantity ranges (e.g. 1–10, 10–50, 50+).",
};

const PREDEFINED_FIELDS = [
    { name: 'Identifier / Name', type: 'string', required: true, isPredefined: true },
    { name: 'Package', type: 'string', required: false, isPredefined: true },
    { name: 'Available Qty', type: 'number', required: false, isPredefined: true },
];

const FIELD_SUGGESTIONS = [
    { name: 'Resistance', type: 'value' },
    { name: 'Tolerance', type: 'value' },
    { name: 'Power Rating', type: 'value' },
    { name: 'Voltage Rating', type: 'value' },
    { name: 'Current Rating', type: 'value' },
    { name: 'Capacitance', type: 'value' },
    { name: 'Inductance', type: 'value' },
    { name: 'Frequency', type: 'value' },
    { name: 'Operating Temperature', type: 'value' },
    { name: 'Forward Voltage', type: 'value' },
    { name: 'Reverse Voltage', type: 'value' },
    { name: 'Breakdown Voltage', type: 'value' },
    { name: 'Supply Voltage', type: 'value' },
    { name: 'Power Dissipation', type: 'value' },
    { name: 'Leakage Current', type: 'value' },
    { name: 'Impedance', type: 'value' },
    { name: 'ESR', type: 'value' },
    { name: 'RDS(on)', type: 'value' },
    { name: 'Gain (hFE)', type: 'number' },
    { name: 'Bandwidth', type: 'value' },
    { name: 'Slew Rate', type: 'value' },
    { name: 'Number of Pins', type: 'number' },
    { name: 'Length', type: 'value' },
    { name: 'Width', type: 'value' },
    { name: 'Height', type: 'value' },
    { name: 'Weight', type: 'value' },
    { name: 'Technology', type: 'select' },
    { name: 'Mounting Type', type: 'select' },
    { name: 'Polarity', type: 'select' },
    { name: 'Material', type: 'string' },
    { name: 'Series', type: 'string' },
    { name: 'Manufacturer', type: 'string' },
    { name: 'MPN', type: 'string' },
    { name: 'RoHS', type: 'boolean' },
    { name: 'Datasheet', type: 'url' },
    { name: 'Description', type: 'string' },
];

const CreateTypeForm = ({ onBack }) => {
    const { createType } = useComponentTypes();
    const { callApi } = useApi();
    const { addToast } = useToastContext();
    const queryClient = useQueryClient();
    const [typeName, setTypeName] = useState("");
    const [fields, setFields] = useState(PREDEFINED_FIELDS);
    const [saving, setSaving] = useState(false);
    const [suggestFieldIndex, setSuggestFieldIndex] = useState(null);
    const suggestRef = useRef(null);

    useEffect(() => {
        const handleClick = (e) => {
            if (suggestRef.current && !suggestRef.current.contains(e.target)) {
                setSuggestFieldIndex(null);
            }
        };
        document.addEventListener('mousedown', handleClick);
        return () => document.removeEventListener('mousedown', handleClick);
    }, []);

    const applySuggestion = (index, suggestion) => {
        const newFields = [...fields];
        newFields[index] = {
            ...newFields[index],
            name: suggestion.name,
            type: suggestion.type,
            options: suggestion.type === 'select' ? [] : (newFields[index].options || []),
        };
        setFields(newFields);
        setSuggestFieldIndex(null);
    };

    const handleSave = async () => {
        if (!typeName) { addToast('Enter a type name', 'error'); return; }
        setSaving(true);
        try {
            const created = await createType({ name: typeName });
            const fieldDefinitions = fields.filter(f => f.name !== "" && !f.isPredefined);
            if (created?.id) {
                await callApi(`/component-types/${created.id}/sync`, {
                    method: 'PUT',
                    body: JSON.stringify({ name: typeName, field_definitions: fieldDefinitions }),
                });
                queryClient.invalidateQueries({ queryKey: ['component_types'] });
                queryClient.invalidateQueries({ queryKey: ['component-types'] });
            }
            onBack();
        } catch (error) {
            console.error("Save failed:", error);
        } finally {
            setSaving(false);
        }
    };

    const addField = () => setFields([...fields, { name: '', type: 'string', required: false, options: [] }]);
    const removeField = (index) => {
        setFields(fields.filter((_, i) => i !== index));
    };

    const updateField = (index, key, value) => {
        const newFields = [...fields];
        newFields[index][key] = value;
        if (key === 'type' && value !== 'select') newFields[index].options = [];
        setFields(newFields);
    };

    const addOption = (fieldIndex, optionValue) => {
        if (!optionValue.trim()) return;
        const newFields = [...fields];
        const currentOptions = newFields[fieldIndex].options || [];
        if (!currentOptions.includes(optionValue.trim())) {
            newFields[fieldIndex].options = [...currentOptions, optionValue.trim()];
            setFields(newFields);
        }
    };

    const removeOption = (fieldIndex, optionIndex) => {
        const newFields = [...fields];
        newFields[fieldIndex].options = newFields[fieldIndex].options.filter((_, i) => i !== optionIndex);
        setFields(newFields);
    };



    return (
        <div className="relative">
            <button onClick={onBack} className="absolute -top-16 left-0 flex items-center gap-2 text-ink-muted hover:text-accent transition-all group">
                <div className="w-8 h-8 rounded-full border border-border flex items-center justify-center group-hover:border-ink-muted transition-all"><ArrowLeft size={14} /></div>
                <span className="text-[10px] font-bold uppercase tracking-[0.2em]">Exit Editor</span>
            </button>

            <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} className="max-w-6xl mx-auto bg-surface-raised border border-border shadow-panel p-12 md:p-20 rounded-xl">
                <header className="mb-20">
                    <input
                        type="text" autoFocus value={typeName}
                        onChange={(e) => setTypeName(e.target.value)}
placeholder="Type Name (e.g. Microcontroller)"
                                                        className="text-5xl font-bold tracking-tightest text-ink-primary placeholder-ink-muted/30 outline-none w-full bg-transparent border-none p-0"
                    />
                </header>

                <section className="space-y-6">
                    <div className="flex justify-between items-end border-b border-border pb-4">
                        <div className="flex items-center gap-2 text-ink-muted uppercase text-xs font-bold tracking-[0.2em]"><Info size={14} /> Attribute Logic</div>
                        <button onClick={addField} className="text-xs font-bold text-accent uppercase tracking-widest flex items-center gap-2 hover:text-blue-700 transition-colors bg-accent/5 px-5 py-2.5 rounded-sm border border-accent/20 hover:bg-accent/10">
                            <Plus size={16} strokeWidth={3} /> Add Field
                        </button>
                    </div>

                    <div className="divide-y divide-border">
                        <AnimatePresence>
                            {fields.map((field, index) => (
                                <motion.div key={index} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="py-8 group">
                                    <div className="flex items-center gap-6 w-full">
                                        {field.isPredefined ? (
                                            <span className="flex-1 text-xl font-medium text-ink-muted flex items-center gap-3">
                                                {field.name}
                                                <span className="text-[10px] font-black text-ink-muted uppercase tracking-widest border border-border px-2 py-0.5 rounded-xs">Base</span>
                                            </span>
                                        ) : (
                                            <div className="flex-1 relative">
                                                <input
                                                    className="w-full text-xl font-medium text-ink-primary outline-none bg-transparent placeholder-ink-muted/30 focus:placeholder-ink-muted/50 transition-colors"
                                                    placeholder="Property Name"
                                                    value={field.name}
                                                    onChange={(e) => {
                                                        updateField(index, 'name', e.target.value);
                                                        setSuggestFieldIndex(index);
                                                    }}
                                                    onFocus={() => setSuggestFieldIndex(index)}
                                                />
                                                {suggestFieldIndex === index && field.name && (
                                                    <div ref={suggestRef} className="absolute z-50 top-full mt-1 left-0 right-0 bg-surface-raised border border-border rounded-sm shadow-card max-h-48 overflow-y-auto custom-scrollbar">
                                                        {FIELD_SUGGESTIONS
                                                            .filter((s) => s.name.toLowerCase().includes(field.name.toLowerCase()))
                                                            .map((s) => (
                                                                <button
                                                                    key={s.name}
                                                                    type="button"
                                                                    onClick={() => applySuggestion(index, s)}
                                                                    className="w-full text-left px-4 py-2.5 text-sm font-medium text-ink-secondary hover:bg-accent/10 hover:text-accent transition-colors flex items-center justify-between"
                                                                >
                                                                    <span>{s.name}</span>
                                                                    <span className="text-[9px] font-bold uppercase tracking-wider text-ink-muted italic">{s.type}</span>
                                                                </button>
                                                            ))}
                                                        {FIELD_SUGGESTIONS.filter((s) => s.name.toLowerCase().includes(field.name.toLowerCase())).length === 0 && (
                                                            <div className="px-4 py-2.5 text-xs text-ink-muted italic">No suggestions</div>
                                                        )}
                                                    </div>
                                                )}
                                            </div>
                                        )}

                                        <div className="flex items-center gap-3 relative shrink-0">
                                            {field.isPredefined ? (
                                                <span className="text-xs font-bold uppercase tracking-widest text-ink-muted italic min-w-[80px] text-center">
                                                    {field.type}
                                                </span>
                                            ) : (
                                                <>
                                                    <div className="group/info relative cursor-help">
                                                        <HelpCircle size={16} className="text-ink-muted hover:text-accent transition-colors" />
                                                        <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 w-48 p-3 bg-ink-primary text-white text-xs leading-relaxed rounded-sm opacity-0 group-hover/info:opacity-100 transition-opacity pointer-events-none z-50 shadow-xl">
                                                            {FIELD_DESCRIPTIONS[field.type]}
                                                            <div className="absolute top-full left-1/2 -translate-x-1/2 border-8 border-transparent border-t-slate-900"></div>
                                                        </div>
                                                    </div>

                                                    <select
                                                        value={field.type}
                                                        onChange={(e) => updateField(index, 'type', e.target.value)}
                                                        className="bg-overlay border border-border px-5 py-2.5 rounded-sm text-xs font-bold uppercase tracking-wider text-ink-secondary outline-none cursor-pointer hover:bg-surface-raised hover:border-ink-muted transition-all min-w-[160px]"
                                                    >
                                                        <option value="string">String</option>
                                                        <option value="number">Number</option>
                                                        <option value="boolean">Boolean</option>
                                                        <option value="value">Value</option>
                                                        <option value="file">File/Image</option>
                                                        <option value="select">Selection List</option>
                                                        <option value="url">URL Link</option>
                                                        <option value="vendor">Vendor</option>
                                                        <option value="pricing_tiers">Pricing Tiers</option>
                                                    </select>
                                                </>
                                            )}
                                        </div>

                                        {field.isPredefined ? (
                                            <span className={`min-w-[80px] px-4 py-2.5 rounded-xs text-xs font-bold uppercase tracking-wider border shrink-0 text-center ${field.required ? 'bg-ink-primary border-ink-primary text-white' : 'border-border text-ink-muted'
                                                }`}>
                                                {field.required ? 'Required' : 'Optional'}
                                            </span>
                                        ) : (
                                            <button
                                                onClick={() => updateField(index, 'required', !field.required)}
                                                className={`min-w-[80px] px-4 py-2.5 rounded-sm text-xs font-bold uppercase tracking-wider transition-all border shrink-0 ${field.required ? 'bg-ink-primary border-ink-primary text-white' : 'border-border text-ink-secondary hover:border-ink-muted'
                                                    }`}
                                            >
                                                {field.required ? 'Required' : 'Optional'}
                                            </button>
                                        )}

                                        {!field.isPredefined && (
                                            <button
                                                onClick={() => removeField(index)}
                                                className="p-2.5 border border-border rounded-sm text-ink-muted hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-all shrink-0"
                                            >
                                                <Trash2 size={18} />
                                            </button>
                                        )}
                                    </div>

                                    {/* SELECTION LIST CONFIGURATOR */}
                                    <AnimatePresence>
                                        {field.type === 'select' && (
                                            <motion.div
                                                initial={{ height: 0, opacity: 0 }}
                                                animate={{ height: 'auto', opacity: 1 }}
                                                exit={{ height: 0, opacity: 0 }}
                                                className="overflow-hidden"
                                            >
                                                <div className="mt-4 ml-2 p-6 bg-overlay/50 border-l-2 border-accent rounded-r-sm space-y-4">
                                                    <p className="text-[9px] font-black text-ink-muted uppercase tracking-[0.2em]">List Options</p>
                                                    <div className="flex flex-wrap gap-2">
                                                        {field.options?.map((opt, optIdx) => (
                                                            <span key={optIdx} className="bg-surface-raised border border-border pl-3 pr-2 py-1.5 text-[11px] font-bold text-ink-primary flex items-center gap-2 shadow-sm rounded-xs group/pill">
                                                                {opt}
                                                                <button onClick={() => removeOption(index, optIdx)} className="text-ink-muted hover:text-red-500 transition-colors">
                                                                    <X size={12} />
                                                                </button>
                                                            </span>
                                                        ))}
                                                        <input
                                                            placeholder="Add option + Enter"
                                                            className="bg-transparent outline-none text-[11px] font-bold text-accent placeholder-ink-muted min-w-[150px] border-b border-dashed border-border focus:border-accent pb-1"
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter') {
                                                                    e.preventDefault();
                                                                    addOption(index, e.target.value);
                                                                    e.target.value = '';
                                                                }
                                                            }}
                                                        />
                                                    </div>
                                                </div>
                                            </motion.div>
                                        )}
                                    </AnimatePresence>

                                </motion.div>
                            ))}
                        </AnimatePresence>
                    </div>
                </section>

                <footer className="mt-24 flex flex-col items-center gap-6">
                    <button
                        onClick={handleSave}
                        disabled={saving}
                        className="w-full md:w-auto bg-ink-primary hover:bg-ink-secondary text-white px-16 py-5 rounded-sm font-bold text-xs tracking-[0.3em] uppercase transition-all shadow-xl disabled:opacity-50"
                    >
                        {saving ? <Loader2 className="animate-spin inline mr-2" size={16} /> : "Finalize Type Template"}
                    </button>
                </footer>
            </motion.div>
        </div>
    );
};

export default CreateTypeForm;