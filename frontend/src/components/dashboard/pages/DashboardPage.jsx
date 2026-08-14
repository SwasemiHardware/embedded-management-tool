import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { useApi } from '../../../hooks/useApi';
import {
  Package, Layers, AlertTriangle, Activity,
  Plus, ArrowRight, Archive, ArrowUpRight
} from 'lucide-react';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06 },
  },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { type: 'spring', damping: 22, stiffness: 280 } },
};

const DashboardPage = () => {
  const navigate = useNavigate();
  const { callApi } = useApi();

  const { data: types } = useQuery({
    queryKey: ['component_types'],
    queryFn: () => callApi('/component-types/'),
  });

  const { data: components } = useQuery({
    queryKey: ['components'],
    queryFn: () => callApi('/components/'),
  });

  const { data: transactions } = useQuery({
    queryKey: ['transactions'],
    queryFn: () => callApi('/inventory-transactions/'),
  });

  const typeCount = types?.length || 0;
  const componentCount = components?.length || 0;
  const recentTransactions = (transactions || []).slice(0, 5);

  const quickActions = [
    {
      label: 'Add Component',
      icon: <Plus size={16} strokeWidth={2.5} />,
      action: () => navigate('/inventory/components'),
      color: 'text-blue-600',
      bg: 'bg-blue-50 dark:bg-blue-500/10',
      border: 'border-blue-200 dark:border-blue-500/20',
    },
    {
      label: 'Create Type',
      icon: <Layers size={16} strokeWidth={2.5} />,
      action: () => navigate('/inventory/types'),
      color: 'text-slate-600',
      bg: 'bg-slate-50 dark:bg-slate-500/10',
      border: 'border-slate-200 dark:border-slate-500/20',
    },
    {
      label: 'View Inventory',
      icon: <Archive size={16} strokeWidth={2.5} />,
      action: () => navigate('/inventory'),
      color: 'text-emerald-600',
      bg: 'bg-emerald-50 dark:bg-emerald-500/10',
      border: 'border-emerald-200 dark:border-emerald-500/20',
    },
  ];

  const stats = [
    {
      label: 'Component Types',
      value: typeCount,
      icon: <Layers size={18} />,
      color: 'text-blue-600',
      bg: 'bg-blue-50 dark:bg-blue-500/10',
      border: 'border-blue-200 dark:border-blue-500/15',
      accent: 'bg-blue-500',
    },
    {
      label: 'Total Components',
      value: componentCount,
      icon: <Package size={18} />,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50 dark:bg-emerald-500/10',
      border: 'border-emerald-200 dark:border-emerald-500/15',
      accent: 'bg-emerald-500',
    },
    {
      label: 'Low Stock Items',
      value: 0,
      icon: <AlertTriangle size={18} />,
      color: 'text-amber-600',
      bg: 'bg-amber-50 dark:bg-amber-500/10',
      border: 'border-amber-200 dark:border-amber-500/15',
      accent: 'bg-amber-500',
    },
    {
      label: 'Recent Activity',
      value: transactions?.length || 0,
      icon: <Activity size={18} />,
      color: 'text-purple-600',
      bg: 'bg-purple-50 dark:bg-purple-500/10',
      border: 'border-purple-200 dark:border-purple-500/15',
      accent: 'bg-purple-500',
    },
  ];

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-8 px-6 pb-10"
    >
      {/* HEADER */}
      <motion.div variants={itemVariants} className="pt-2">
        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-accent mb-1">
          <span className="w-1.5 h-1.5 rounded-full bg-accent" />
          Embedded Overview
        </div>
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold tracking-tight text-ink-primary">
              System Dashboard
            </h1>
            <p className="text-sm text-ink-muted mt-1">
              Monitor inventory, track stock, manage components.
            </p>
          </div>
        </div>
      </motion.div>

      {/* QUICK ACTIONS */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {quickActions.map((btn) => (
          <motion.button
            key={btn.label}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            onClick={btn.action}
            className={`flex items-center gap-3 px-4 py-3.5 rounded-xl border ${btn.border} ${btn.bg} hover:shadow-sm transition-all group`}
          >
            <div className={`p-2 rounded-lg ${btn.bg} ${btn.color}`}>
              {btn.icon}
            </div>
            <span className="text-sm font-semibold text-ink-primary group-hover:text-accent transition-colors">
              {btn.label}
            </span>
            <ArrowUpRight size={14} className="ml-auto text-ink-muted group-hover:text-accent transition-colors" />
          </motion.button>
        ))}
      </motion.div>

      {/* STATS GRID */}
      <motion.div variants={itemVariants} className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map((stat) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ y: -2 }}
            className={`relative rounded-xl border ${stat.border} p-5 transition-all hover:shadow-sm`}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.15em]">
                {stat.label}
              </span>
              <div className={`p-1.5 rounded-md ${stat.bg} ${stat.color}`}>
                {stat.icon}
              </div>
            </div>
            <span className="text-2xl md:text-3xl font-bold text-ink-primary tabular-nums">
              {stat.value}
            </span>
          </motion.div>
        ))}
      </motion.div>

      {/* RECENT TRANSACTIONS */}
      <motion.div variants={itemVariants}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-bold text-ink-muted uppercase tracking-[0.15em]">Recent Transactions</span>
            <span className="text-[9px] text-ink-muted/50">({recentTransactions.length})</span>
          </div>
          <button
            onClick={() => navigate('/inventory')}
            className="text-[10px] font-bold text-accent hover:text-blue-700 dark:hover:text-blue-400 transition-colors flex items-center gap-1"
          >
            View All <ArrowRight size={11} />
          </button>
        </div>

        <div className="border border-border rounded-xl overflow-hidden divide-y divide-border-light">
          {recentTransactions.length > 0 ? (
            recentTransactions.map((tx, i) => (
              <motion.div
                key={tx.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: i * 0.04 }}
                className="flex items-center justify-between px-5 py-3.5 hover:bg-overlay/50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className={`w-7 h-7 rounded-md flex items-center justify-center text-[10px] font-bold shrink-0 ${
                    tx.type === 'IN' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10' :
                    tx.type === 'OUT' ? 'bg-red-50 text-red-600 dark:bg-red-500/10' :
                    'bg-amber-50 text-amber-600 dark:bg-amber-500/10'
                  }`}>
                    {tx.type === 'IN' ? '+' : tx.type === 'OUT' ? '−' : '~'}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-ink-primary truncate">
                      {tx.type === 'IN' ? 'Stock In' : tx.type === 'OUT' ? 'Stock Out' : 'Adjustment'}
                    </p>
                    <p className="text-[10px] text-ink-muted truncate">
                      {tx.note || 'No note'} · {new Date(tx.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0 ml-4">
                  <span className={`text-sm font-bold font-mono ${
                    tx.quantity_change > 0 ? 'text-emerald-600' : 'text-red-600'
                  }`}>
                    {tx.quantity_change > 0 ? '+' : ''}{tx.quantity_change}
                  </span>
                  <p className="text-[9px] text-ink-muted tabular-nums leading-tight">
                    bal: {tx.resulting_quantity}
                  </p>
                </div>
              </motion.div>
            ))
          ) : (
            <div className="px-8 py-10 text-center">
              <div className="w-9 h-9 rounded-lg bg-overlay border border-border-light flex items-center justify-center mx-auto mb-2.5">
                <Activity size={16} className="text-ink-muted" />
              </div>
              <p className="text-sm font-semibold text-ink-muted">No recent transactions</p>
              <p className="text-[10px] text-ink-muted mt-0.5">Activity appears here as you manage inventory.</p>
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};

export default DashboardPage;
