import { CheckCircle2, AlertCircle, X } from 'lucide-react';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const icons = { success: <CheckCircle2 size={16} />, error: <AlertCircle size={16} /> };

const ToastContainer = ({ toasts, removeToast }) => {
  if (!toasts?.length) return null;
  return (
    <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 max-w-sm">
      {toasts.map(t => (
        <div key={t.id} className={`flex items-center gap-3 px-4 py-3 rounded-xl shadow-xl backdrop-blur-md text-sm font-medium border animate-in slide-in-from-right ${
          t.type === 'success' ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200' : 'bg-red-50/80 dark:bg-red-950/40 border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
        }`}>
          {icons[t.type] || icons.success}
          <span className="flex-1">{t.message}</span>
          <button onClick={() => removeToast(t.id)} className="opacity-40 hover:opacity-100 transition-opacity"><X size={14} /></button>
        </div>
      ))}
    </div>
  );
};

export default ToastContainer;
