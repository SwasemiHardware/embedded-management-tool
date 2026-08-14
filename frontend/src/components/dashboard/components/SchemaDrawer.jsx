import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Hash, Layers, FileText, Link, ToggleLeft, Ruler, Edit3, Trash2, Plus, Check, Copy, RotateCcw, Loader2, GripVertical } from 'lucide-react';
import { useQueryClient, useMutation } from '@tanstack/react-query';
import { useComponentTypes } from '../../../hooks/useComponentTypes';
import { useApi } from '../../../hooks/useApi';
import { useToastContext } from '../../../hooks/useToastContext';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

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

const SchemaDrawer = ({ schema, onClose }) => {
  const { deleteType, isDeleting } = useComponentTypes();
  const { callApi } = useApi();
  const queryClient = useQueryClient();
  const { addToast } = useToastContext();

  const [isEditing, setIsEditing] = useState(false);
  const [editForm, setEditForm] = useState(null);
  const [loadingFull, setLoadingFull] = useState(false);
  const [draggedIndex, setDraggedIndex] = useState(null);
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
    const updated = [...editForm.field_definitions];
    updated[index] = {
      ...updated[index],
      name: suggestion.name,
      type: suggestion.type,
      options: suggestion.type === 'select' ? [] : (updated[index].options || []),
    };
    setEditForm({ ...editForm, field_definitions: updated });
    setSuggestFieldIndex(null);
  };

  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragOver = (e, overIndex) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === overIndex) return;

    const updated = [...editForm.field_definitions];
    const draggedItem = updated[draggedIndex];
    updated.splice(draggedIndex, 1);
    updated.splice(overIndex, 0, draggedItem);

    setDraggedIndex(overIndex);
    setEditForm({ ...editForm, field_definitions: updated });
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
  };

  // Fetch full type data (with attributes) when a new schema is selected
  useEffect(() => {
    if (!schema) return;
    setLoadingFull(true);
    callApi(`/component-types/${schema.id}`)
      .then((data) => {
        const dbFields = (data.attributes || []).map((a) => ({
          name: a.display_name,
          type: a.data_type,
          required: a.is_required,
          options: a.options || [],
          default_unit: '',
        }));
        const predefinedNames = PREDEFINED_FIELDS.map(f => f.name);
        const customFields = dbFields.filter(f => !predefinedNames.includes(f.name));
        setEditForm({
          id: data.id,
          name: data.name,
          field_definitions: [
            ...PREDEFINED_FIELDS,
            ...customFields,
          ],
        });
        setIsEditing(false);
      })
      .catch(() => {
        setEditForm({ ...schema, field_definitions: [] });
      })
      .finally(() => setLoadingFull(false));
  }, [schema?.id]);

  const duplicateMutation = useMutation({
    mutationFn: async () => {
      const created = await callApi('/component-types/', {
        method: 'POST',
        body: JSON.stringify({ name: `${editForm?.name || schema?.name} (copy)` }),
      });
      const fields = (editForm?.field_definitions || [])
        .filter(f => !f.isPredefined)
        .map((f) => ({
        name: f.name,
        type: f.type,
        required: f.required,
        options: f.options || [],
      }));
      await callApi(`/component-types/${created.id}/sync`, {
        method: 'PUT',
        body: JSON.stringify({ name: created.name, field_definitions: fields }),
      });
      return created;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['component_types'] });
      onClose();
    },
  });

  const syncMutation = useMutation({
    mutationFn: (payload) =>
      callApi(`/component-types/${payload.id}/sync`, {
        method: 'PUT',
        body: JSON.stringify({
          name: payload.name,
          field_definitions: payload.field_definitions,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['component_types'] });
      setIsEditing(false);
    },
  });

  if (!schema || !editForm) return null;

  // --- EDITING LOGIC ---
  const addField = () => {
    setEditForm({
      ...editForm,
      field_definitions: [
        ...(editForm.field_definitions || []),
        { name: '', type: 'string', required: false, options: [] },
      ],
    });
  };

  const removeField = (index) => {
    const updated = editForm.field_definitions.filter((_, i) => i !== index);
    setEditForm({ ...editForm, field_definitions: updated });
  };

  const updateField = (index, key, value) => {
    const updated = [...editForm.field_definitions];
    updated[index][key] = value;
    if (key === 'type' && value !== 'select') updated[index].options = [];
    setEditForm({ ...editForm, field_definitions: updated });
  };

  const addOption = (fieldIndex, optValue) => {
    if (!optValue.trim()) return;
    const updated = [...editForm.field_definitions];
    const opts = updated[fieldIndex].options || [];
    if (!opts.includes(optValue)) {
      updated[fieldIndex].options = [...opts, optValue.trim()];
      setEditForm({ ...editForm, field_definitions: updated });
    }
  };

  const removeOption = (fieldIndex, optIdx) => {
    const updated = [...editForm.field_definitions];
    updated[fieldIndex].options = updated[fieldIndex].options.filter((_, i) => i !== optIdx);
    setEditForm({ ...editForm, field_definitions: updated });
  };

  const handleSave = () => {
    const customFields = (editForm.field_definitions || []).filter(f => !f.isPredefined);
    syncMutation.mutate({
      id: editForm.id,
      name: editForm.name,
      field_definitions: customFields,
    });
  };

  const handleDelete = async () => {
    if (window.confirm(`Are you sure you want to delete the "${schema.name}" type? This action cannot be undone.`)) {
      try {
        await deleteType(schema.id);
        queryClient.invalidateQueries({ queryKey: ['component_types'] });
        onClose();
      } catch (error) {
        addToast(error.message, 'error');
      }
    }
  };

  // Icon mapping helper
  const getIcon = (type) => {
    switch (type) {
      case 'select': return <Layers size={14} />;
      case 'file': return <FileText size={14} />;
      case 'url': return <Link size={14} />;
      case 'value': return <Ruler size={14} />;
      case 'boolean': return <ToggleLeft size={14} />;
      default: return <Hash size={14} />;
    }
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
          className="w-full max-w-4xl max-h-[85vh] bg-surface-raised rounded-2xl shadow-card flex flex-col border border-border overflow-hidden pointer-events-auto transition-colors duration-200"
        >

        {/* HEADER */}
        <header className="p-4 sm:p-8 border-b border-border-light flex justify-between items-center bg-surface-raised sticky top-0 z-10 gap-3">
          <div className="min-w-0 flex-1">
            {isEditing ? (
              <input
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                className="text-lg sm:text-2xl font-bold tracking-tight text-ink-primary border-b border-accent outline-none w-full bg-overlay px-2 py-1"
              />
            ) : (
              <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-ink-primary truncate">{schema.name}</h2>
            )}
            <p className="text-[8px] sm:text-[10px] font-bold text-ink-muted uppercase tracking-widest mt-0.5 sm:mt-1">
              {isEditing ? 'Editing Blueprint' : 'Full Type Definition'}
            </p>
          </div>
          <button onClick={onClose} className="p-1.5 sm:p-2 hover:bg-overlay rounded-full transition-colors group shrink-0">
            <X size={16} className="sm:size-[20px] text-ink-muted group-hover:text-accent" />
          </button>
        </header>

        {/* SCROLLABLE CONTENT AREA */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 space-y-4 bg-surface-raised custom-scrollbar">
          {loadingFull ? (
            <div className="flex items-center justify-center py-20">
              <Loader2 size={24} className="animate-spin text-accent" />
            </div>
          ) : (
          <>
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end gap-3 sm:gap-0 border-b border-border-light pb-3 sm:pb-4 mb-4 sm:mb-6">
            <p className="text-[9px] sm:text-[10px] font-bold text-ink-muted uppercase tracking-[0.2em]">
              {isEditing ? 'Modify Attributes' : 'Technical Attributes'}
            </p>
            {isEditing && (
              <button
                onClick={addField}
                className="text-[10px] sm:text-xs font-bold text-accent uppercase tracking-widest flex items-center gap-1.5 sm:gap-2 hover:text-accent/80 transition-colors bg-accent/5 px-3 sm:px-5 py-2 sm:py-2.5 rounded-sm border border-accent/20 hover:bg-accent/10"
              >
                <Plus size={13} className="sm:size-[16px]" strokeWidth={3} /> Add Field
              </button>
            )}
          </div>

          <AnimatePresence mode="popLayout">
            {editForm.field_definitions?.map((field, idx) => {
              const isItemDragged = draggedIndex === idx;
              return (
                <motion.div
                  key={idx}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95 }}
                  draggable={isEditing && !field.isPredefined}
                  onDragStart={(e) => handleDragStart(e, idx)}
                  onDragOver={(e) => handleDragOver(e, idx)}
                  onDragEnd={handleDragEnd}
                  className={`group flex flex-col py-2 sm:py-3 border-b border-border px-2 sm:px-3 transition-all rounded-xl ${
                    isEditing ? 'bg-overlay hover:bg-overlay/70 mb-2 cursor-grab active:cursor-grabbing' : ''
                  } ${isItemDragged ? 'opacity-40 border-dashed border-accent/40 bg-accent/5' : ''}`}
                >
                  <div className="flex items-start sm:items-center justify-between gap-2 sm:gap-6 w-full">
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      {isEditing && !field.isPredefined && (
                        <div className="text-ink-muted cursor-grab shrink-0 p-1.5 hover:text-accent">
                          <GripVertical size={18} />
                        </div>
                      )}
                      <div className="text-ink-muted group-hover:text-accent transition-colors shrink-0">
                        {getIcon(field.type)}
                      </div>

                    {isEditing && !field.isPredefined ? (
                      <div className="flex-1 relative">
                        <input
                          value={field.name}
                          onChange={(e) => {
                            updateField(idx, 'name', e.target.value);
                            setSuggestFieldIndex(idx);
                          }}
                          onFocus={() => setSuggestFieldIndex(idx)}
                          placeholder="Attribute Name"
                          className="w-full bg-transparent border-b border-transparent focus:border-accent outline-none text-sm sm:text-base font-semibold text-ink-primary py-1.5 sm:py-2"
                        />
                        {suggestFieldIndex === idx && field.name && (
                          <div ref={suggestRef} className="absolute z-50 top-full mt-1 left-0 right-0 bg-surface-raised border border-border rounded-sm shadow-card max-h-48 overflow-y-auto custom-scrollbar">
                            {FIELD_SUGGESTIONS
                              .filter((s) => s.name.toLowerCase().includes(field.name.toLowerCase()))
                              .map((s) => (
                                <button
                                  key={s.name}
                                  type="button"
                                  onClick={() => applySuggestion(idx, s)}
                                  className="w-full text-left px-3 py-2 text-sm font-medium text-ink-secondary hover:bg-accent/5 hover:text-accent transition-colors flex items-center justify-between"
                                >
                                  <span>{s.name}</span>
                                  <span className="text-[9px] font-bold uppercase tracking-wider text-ink-muted italic">{s.type}</span>
                                </button>
                              ))}
                            {FIELD_SUGGESTIONS.filter((s) => s.name.toLowerCase().includes(field.name.toLowerCase())).length === 0 && (
                              <div className="px-3 py-2 text-xs text-ink-muted italic">No suggestions</div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-base font-semibold text-ink-primary tracking-tight flex items-center gap-3">
                        {field.name}
                        {field.required && <span className="text-red-400 ml-1 font-bold">*</span>}
                        {field.isPredefined && (
                          <span className="text-[10px] font-black text-ink-muted uppercase tracking-widest border border-border px-2 py-0.5 rounded-xs">Base</span>
                        )}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
                    {isEditing && !field.isPredefined ? (
                      <>
                        <select
                          value={field.type}
                          onChange={(e) => updateField(idx, 'type', e.target.value)}
                          className="bg-surface-raised border border-border px-2 sm:px-5 py-1.5 sm:py-2.5 rounded-xs text-[9px] sm:text-xs font-bold uppercase tracking-wider text-ink-secondary outline-none cursor-pointer hover:border-border transition-colors"
                        >
                          <option value="string">String</option>
                          <option value="number">Number</option>
                          <option value="boolean">Boolean</option>
                          <option value="value">Value</option>
                          <option value="file">File</option>
                          <option value="select">Select</option>
                          <option value="url">URL</option>
                          <option value="vendor">Vendor</option>
                          <option value="pricing_tiers">Pricing Tiers</option>
                        </select>
                        <button
                          onClick={() => updateField(idx, 'required', !field.required)}
                          className={`px-2 sm:px-4 py-1.5 sm:py-2.5 rounded-sm text-[9px] sm:text-xs font-bold uppercase tracking-wider transition-all border ${
                            field.required ? 'bg-ink-primary border-ink-primary text-white' : 'border-border text-ink-secondary hover:border-border'
                          }`}
                        >
                          {field.required ? 'Req' : 'Opt'}
                        </button>
                        <button
                          onClick={() => removeField(idx)}
                          className="p-1.5 sm:p-2.5 border border-border rounded-sm text-ink-muted hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-all"
                        >
                          <Trash2 size={14} className="sm:size-[18px]" />
                        </button>
                      </>
                    ) : isEditing && field.isPredefined ? (
                      <>
                        <span className="text-[9px] sm:text-xs font-bold uppercase tracking-widest text-ink-muted italic text-center">
                          {field.type}
                        </span>
                        <span className={`px-2 sm:px-4 py-1 sm:py-2.5 rounded-xs text-[9px] sm:text-xs font-bold uppercase tracking-wider border text-center ${
                          field.required ? 'bg-ink-primary border-ink-primary text-white' : 'border-border text-ink-muted'
                        }`}>
                          {field.required ? 'Req' : 'Opt'}
                        </span>
                      </>
                    ) : (
                      <span className="text-[9px] sm:text-xs font-bold text-ink-muted uppercase tracking-wider italic">
                        {field.type}
                      </span>
                    )}
                  </div>
                </div>

                {/* NESTED OPTIONS (SELECT TYPE) */}
                {field.type === 'select' && (
                  <div className="mt-3 ml-8">
                    <div className="flex flex-wrap gap-1.5">
                      {field.options?.map((opt, oIdx) => (
                        <span key={oIdx} className="px-2 py-0.5 bg-surface-raised border border-border-light text-[10px] font-medium text-ink-secondary rounded-xs flex items-center gap-2 group/opt">
                          {opt}
                          {isEditing && (
                            <button onClick={() => removeOption(idx, oIdx)} className="text-ink-muted hover:text-red-500 transition-colors">
                              <X size={10} />
                            </button>
                          )}
                        </span>
                      ))}
                      {isEditing && (
                        <input
                          placeholder="Add option..."
                          className="bg-transparent border-b border-dashed border-border text-[10px] font-medium text-accent outline-none pb-0.5 min-w-[80px]"
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              addOption(idx, e.target.value);
                              e.target.value = '';
                            }
                          }}
                        />
                      )}
                    </div>
                  </div>
                )}


              </motion.div>
            )})}
          </AnimatePresence>
          </>
          )}
        </div>

        {/* FOOTER */}
        <footer className="p-4 sm:p-8 border-t border-border-light bg-surface-raised flex flex-col gap-3 sm:gap-4">
          {syncMutation.isError && (
            <div className="p-4 bg-red-50 border border-red-100 rounded-sm">
              <p className="text-xs font-bold text-red-600 leading-relaxed">
                Failed: {syncMutation.error?.message || 'Could not save type'}
              </p>
            </div>
          )}
          {duplicateMutation.isError && (
            <div className="p-4 bg-red-50 border border-red-100 rounded-sm">
              <p className="text-xs font-bold text-red-600 leading-relaxed">
                Failed: {duplicateMutation.error?.message || 'Could not duplicate type'}
              </p>
            </div>
          )}
          {isEditing ? (
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <button
                onClick={() => setIsEditing(false)}
                disabled={syncMutation.isPending}
                className="flex-1 border border-border text-ink-secondary py-3 sm:py-5 font-bold text-[10px] sm:text-xs uppercase tracking-widest hover:bg-overlay transition-all rounded-sm disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <RotateCcw size={14} className="sm:size-[16px]" /> Cancel
              </button>
              <button
                onClick={handleSave}
                disabled={syncMutation.isPending}
                className="flex-1 bg-accent text-white py-3 sm:py-5 font-bold text-[10px] sm:text-xs uppercase tracking-widest hover:bg-accent/90 transition-all rounded-sm shadow-lg shadow-accent/20 disabled:bg-overlay disabled:shadow-none flex items-center justify-center gap-2"
              >
                {syncMutation.isPending ? <Loader2 size={14} className="sm:size-[16px] animate-spin" /> : <Check size={14} className="sm:size-[16px]" />} 
                {syncMutation.isPending ? "Saving..." : "Save Changes"}
              </button>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row gap-3 sm:gap-4">
              <button
                onClick={() => setIsEditing(true)}
                className="flex-1 bg-ink-primary text-white py-3 sm:py-5 font-bold text-[10px] sm:text-xs uppercase tracking-widest hover:bg-accent transition-all rounded-sm shadow-lg shadow-slate-900/10 flex items-center justify-center gap-2"
              >
                <Edit3 size={14} className="sm:size-[16px]" /> Edit Type
              </button>
              <button
                onClick={() => duplicateMutation.mutate()}
                disabled={duplicateMutation.isPending}
                className="flex-1 border border-border text-ink-secondary py-3 sm:py-5 font-bold text-[10px] sm:text-xs uppercase tracking-widest hover:border-accent/30 hover:text-accent hover:bg-accent/5 transition-all rounded-sm flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {duplicateMutation.isPending ? <Loader2 size={14} className="sm:size-[16px] animate-spin" /> : <Copy size={14} className="sm:size-[16px]" />}
                {duplicateMutation.isPending ? 'Duplicating...' : 'Duplicate'}
              </button>
              <button 
                onClick={handleDelete}
                disabled={isDeleting}
                className="sm:px-6 border border-border text-ink-muted py-3 sm:py-5 hover:text-red-500 hover:border-red-200 hover:bg-red-50 transition-all rounded-sm disabled:opacity-50 flex items-center justify-center"
              >
                {isDeleting ? <Loader2 size={16} className="sm:size-[18px] animate-spin" /> : <Trash2 size={16} className="sm:size-[18px]" />}
              </button>
            </div>
          )}
        </footer>
        </motion.div>
      </div>
    </>,
    document.body
  );
};

export default SchemaDrawer;