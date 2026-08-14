import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import CreateTypeForm from '../components/CreateTypeForm';
import SchemaDrawer from '../components/SchemaDrawer';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const InventoryPage = () => {
    const navigate = useNavigate();
    const location = useLocation();
    
    // UI States for overlays
    const [isCreatingType, setIsCreatingType] = useState(false);
    const [selectedSchema, setSelectedSchema] = useState(null);
    const [activeFilter, setActiveFilter] = useState(null);

    // Shared context for child routes (Components & Types)
    const context = {
        // For Components
        filter: activeFilter,
        onClearFilter: () => setActiveFilter(null),
        
        // For Types
        onCreateNew: () => setIsCreatingType(true),
        onSelect: (type) => setSelectedSchema(type),
        onViewLibrary: (type) => {
            setActiveFilter(type.name);
            navigate('/inventory/components');
        }
    };

    const tabs = [
        { id: 'components', path: '/inventory/components', label: 'Components' },
        { id: 'types', path: '/inventory/types', label: 'Types' },
        { id: 'stock-ledger', path: '/inventory/stock-ledger', label: 'Stock Ledger' },
    ];

    return (
    <div className="space-y-12 relative">
      {/* 1. NAVIGATION TOGGLE (Hidden during creation) */}
      {!isCreatingType && (
        <div className="bg-surface-raised border border-border rounded-xl shadow-panel px-4 sm:px-8 py-4 flex gap-4 sm:gap-8 items-end overflow-x-auto whitespace-nowrap">
          {tabs.map((tab) => (
            <NavLink
              key={tab.id}
              to={tab.path}
              className={({ isActive }) => `relative pb-2 text-base sm:text-2xl font-bold tracking-tight transition-all duration-300 outline-none ${
                isActive ? 'text-ink-primary' : 'text-ink-muted hover:text-ink-secondary'
              }`}
            >
              {tab.label}
              {location.pathname.startsWith(tab.path) && (
                <motion.div
                  layoutId="active-view-underline"
                  className="absolute bottom-0 left-0 right-0 h-[3px] bg-accent"
                />
              )}
            </NavLink>
          ))}
        </div>
      )}

      {/* 2. DYNAMIC STAGE */}
      <div>
        <AnimatePresence mode="wait">
          {isCreatingType ? (
            <motion.div key="create" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <CreateTypeForm onBack={() => setIsCreatingType(false)} />
            </motion.div>
          ) : (
            <motion.div key="outlet" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <Outlet context={context} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 3. GLOBAL DRAWER LAYER (Overlays both views) */}
      <AnimatePresence>
        {selectedSchema && (
          <SchemaDrawer 
            schema={selectedSchema} 
            onClose={() => setSelectedSchema(null)} 
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default InventoryPage;
