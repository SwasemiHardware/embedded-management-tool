import { useOutletContext } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Plus, ArrowRight, Loader2, Settings, ListFilter } from 'lucide-react';
import { useComponentTypes } from '../../../hooks/useComponentTypes';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const ComponentTypeGrid = () => {
  const { onCreateNew, onSelect, onViewLibrary } = useOutletContext();
  const { types, isLoading, isError } = useComponentTypes();

  if (isLoading) return (
    <div className="h-64 flex flex-col items-center justify-center text-ink-muted gap-4">
      <Loader2 className="animate-spin text-accent" size={32} />
      <span className="text-[10px] font-bold uppercase tracking-widest">Syncing Types...</span>
    </div>
  );

  if (isError) return <div className="text-red-500">Failed to load types.</div>;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6 md:gap-8">
      <button 
        onClick={onCreateNew}
        className="relative min-h-[16rem] border-2 border-dashed border-border rounded-2xl flex flex-col items-center justify-center gap-4 hover:bg-overlay/50 hover:border-accent/30 transition-all group overflow-hidden order-first p-6"
      >
        <div className="absolute inset-0 opacity-[0.02] pointer-events-none bg-[radial-gradient(#2563eb_1px,transparent_1px)] [background-size:16px_16px] group-hover:opacity-[0.05] transition-opacity"></div>
        <div className="w-12 h-12 rounded-full border border-border flex items-center justify-center text-ink-muted group-hover:border-accent group-hover:text-accent transition-all group-hover:scale-110">
          <Plus size={24} strokeWidth={1.5} />
        </div>
        <div className="text-center px-6">
          <span className="block text-[11px] font-bold text-ink-muted uppercase tracking-[0.2em] group-hover:text-accent transition-colors">Define New Type</span>
          <span className="block text-[10px] text-ink-muted mt-1 font-medium italic">Add a new category blueprint.</span>
        </div>
      </button>

      {types.map((type, i) => {
        const fields = type.field_definitions || [];
        const displayFields = fields.slice(0, 3);
        const overflowCount = fields.length - 3;

        return (
          <motion.div
            key={type.id}
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: i * 0.04 }}
            whileHover={{ y: -4 }}
            onClick={() => onSelect(type)}
            className="group relative bg-surface-raised border border-border p-6 md:p-8 rounded-2xl hover:border-accent/40 transition-all duration-300 cursor-pointer flex flex-col justify-between min-h-[16rem] shadow-panel hover:shadow-card"
          >

            {/* SECONDARY ACTION: Edit Blueprint */}
            <button 
              onClick={(e) => {
                e.stopPropagation(); // Critical: Don't trigger card navigation
                onSelect(type);
              }}
                className="absolute top-6 right-6 p-2 rounded-full border border-border text-ink-muted hover:text-accent hover:border-slate-300 hover:bg-overlay transition-all z-10"
                title="Edit Type Definition"
              >
                <Settings size={20} strokeWidth={1.5} />
            </button>

            <div>
              <div className="flex justify-between items-start mb-4">
                <div className="max-w-[80%]">
                    <h3 className="text-xl font-bold text-ink-primary tracking-tight group-hover:text-accent transition-colors truncate">
                        {type.name}
                    </h3>
                  <div className="flex items-center gap-2 mt-1">
                    <ListFilter size={10} className="text-ink-muted" />
                    <span className="text-[9px] font-black text-ink-muted uppercase tracking-[0.2em]">Blueprint Active</span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-[10px] font-bold text-ink-muted uppercase tracking-[0.15em]">Attributes</p>
                <div className="flex flex-wrap gap-2 items-center">
                  {displayFields.map((f, i) => (
                    <span key={i} className="text-[11px] font-medium text-ink-secondary bg-overlay/50 px-2 py-1 border border-border-light rounded-sm">
                      {f.name}
                    </span>
                  ))}
                  {fields.length > 3 && (
                    <span className="text-[10px] font-black text-ink-muted uppercase tracking-widest ml-1">+ {overflowCount} More</span>
                  )}
                </div>
              </div>
            </div>

            <div 
              onClick={(e) => {
                e.stopPropagation();
                onViewLibrary(type);
              }}
              className="pt-6 mt-auto border-t border-border-light flex justify-between items-center opacity-0 group-hover:opacity-100 transition-all transform translate-y-2 group-hover:translate-y-0 text-accent text-[10px] font-bold uppercase tracking-widest hover:text-accent transition-colors cursor-pointer"
            >
              Browse Components <ArrowRight size={14} />
            </div>
          </motion.div>
        );
      })}
    </div>
  );
};

export default ComponentTypeGrid;
