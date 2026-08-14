import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useApi } from '../../../hooks/useApi';
import { useRecoilValue } from 'recoil';
import { accessTokenAtom } from '../../../state/atoms';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  PenTool, Layers, Loader2, CircuitBoard, Cpu, Box,
  Upload, Download, FileText, Eye, X, AlertCircle, Trash2, Maximize2, EyeOff, Search, Combine
} from 'lucide-react';
import { getEquivalents } from '../../../utils/valueEquivalents';
import dividerImg from '../../../assets/Divider.png';
import SMDCodeLookup from './SMDCodeLookup';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';


const FILE_CATEGORIES = [
  { key: 'symbol',   label: 'Symbol',   icon: CircuitBoard },
  { key: 'footprint', label: 'Footprint', icon: Cpu },
  { key: '3d_model', label: '3D Model',  icon: Box },
];

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'preview', label: 'Preview' },
  { id: 'libmaker', label: 'LibMaker' },
  { id: 'circuitlab', label: 'Circuit Lab' },
];

const API_BASE = 'http://localhost:8000';

const DesignPage = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const token = useRecoilValue(accessTokenAtom);
  const { callApi } = useApi();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState(location.state?.tab || 'overview');

  useEffect(() => {
    if (location.state?.tab) setActiveTab(location.state.tab);
  }, [location.state?.tab]);
  const [uploading, setUploading] = useState(false);
  const [previewing, setPreviewing] = useState(null);
  const [fullscreenDoc, setFullscreenDoc] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [suggestedLabel, setSuggestedLabel] = useState(null);

  const { data: components = [], isLoading } = useQuery({
    queryKey: ['inventory'],
    queryFn: () => callApi('/components/'),
  });

  const { data: docFiles = [], isLoading: loadingDocs } = useQuery({
    queryKey: ['design-docs'],
    queryFn: () => callApi('/altium/list-docs'),
  });

  const uploadMutation = useMutation({
    mutationFn: async (file) => {
      const form = new FormData();
      form.append('file', file);
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const r = await fetch(`${API_BASE}/altium/upload-doc`, { method: 'POST', body: form, headers });
      if (!r.ok) {
        const text = await r.text();
        try { const d = JSON.parse(text); throw new Error(d.detail || 'Upload failed'); } catch (e) { if (e.message) throw e; throw new Error('Upload failed'); }
      }
      return await r.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['design-docs'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (docId) => callApi(`/altium/delete-doc/${docId}`, { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['design-docs'] });
      setPreviewing(null);
    },
  });

  const flatten = (val) => {
    if (val === null || val === undefined) return '';
    if (typeof val === 'object') return Object.values(val).map(flatten).join(' ');
    return String(val);
  };

  const matchComponent = (c, query) => {
    const attrs = c.attributes || {};
    const code = (c.display_code || '').toLowerCase();
    const name = (attrs['Identifier / Name'] || '').toLowerCase();
    const pkg = (attrs['Package'] || '').toLowerCase();
    const attrText = Object.entries(attrs)
      .map(([k, v]) => `${k} ${flatten(v)}`)
      .join(' ')
      .toLowerCase();
    return code.includes(query) || name.includes(query) || pkg.includes(query) || attrText.includes(query);
  };

  const directComponents = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.trim().toLowerCase();
    return components.filter(c => matchComponent(c, q));
  }, [components, searchQuery]);

  const equivalents = useMemo(() => {
    if (!searchQuery.trim() || directComponents.length > 0) return [];
    const eqs = getEquivalents(searchQuery);
    for (const eq of eqs) {
      const matches = components.filter(c => matchComponent(c, eq));
      if (matches.length > 0) return matches;
    }
    return [];
  }, [components, searchQuery, directComponents]);

  const filtered = useMemo(() => {
    if (!searchQuery.trim()) return components;
    return directComponents.length > 0 ? directComponents : equivalents;
  }, [components, searchQuery, directComponents, equivalents]);

  useEffect(() => {
    if (searchQuery.trim() && directComponents.length === 0 && equivalents.length > 0) {
      setSuggestedLabel(`Showing results equivalent to "${searchQuery}"`);
    } else {
      setSuggestedLabel(null);
    }
  }, [searchQuery, directComponents, equivalents]);

  const grouped = useMemo(() => {
    const map = {};
    filtered.forEach(c => {
      const type = c.type_name || 'OTHER';
      if (!map[type]) map[type] = [];
      map[type].push(c);
    });
    return Object.entries(map).sort(([a], [b]) => a.localeCompare(b));
  }, [filtered]);

  const hasFile = (c, cat) => !!(c.file_categories && c.file_categories[cat]);

  const handleUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    uploadMutation.mutate(file, {
      onSettled: () => { setUploading(false); e.target.value = ''; },
    });
  };

  if (isLoading) {
    return <div className="flex items-center justify-center py-32"><Loader2 size={28} className="animate-spin text-accent" /></div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
          <PenTool size={20} className="text-accent" />
        </div>
        <div>
          <h2 className="text-lg font-bold text-ink-primary">Design</h2>
          <p className="text-xs text-ink-muted">Component libraries and design files</p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-border-light">
        {TABS.map(tab => (
          <button key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={`px-4 sm:px-5 py-2.5 text-[10px] font-bold uppercase tracking-widest transition-all border-b-2 -mb-px ${
              activeTab === tab.id
                ? 'text-accent border-accent'
                : 'text-ink-muted border-transparent hover:text-ink-primary'
            }`}>
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by code, name, or package..."
              className="w-full px-4 py-2.5 pl-10 text-xs rounded-lg border border-border bg-surface-raised text-ink-primary placeholder:text-ink-muted/50 focus:outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all" />
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          </div>
          <div className="flex items-center gap-3">
            <p className="text-xs text-ink-muted">{filtered.length} of {components.length} components across {grouped.length} types</p>
            {suggestedLabel && (
              <span className="text-[9px] font-bold uppercase tracking-wider text-amber-700 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded-sm">Suggested · {suggestedLabel}</span>
            )}
          </div>
          {grouped.map(([typeName, items]) => (
            <div key={typeName} className="bg-surface-raised border border-border rounded-xl shadow-panel overflow-hidden">
              <div className="px-6 py-3 bg-overlay border-b border-border flex items-center gap-2">
                <Layers size={14} className="text-accent" />
                <span className="text-sm font-bold text-ink-primary uppercase tracking-widest">{typeName}</span>
                <span className="text-[10px] text-ink-muted ml-auto">{items.length} component{items.length !== 1 ? 's' : ''}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-[9px] font-bold text-ink-muted uppercase tracking-widest border-b border-border">
                      <th className="text-left px-6 py-3">Code</th>
                      <th className="text-left px-6 py-3">Name</th>
                      <th className="text-left px-6 py-3">Package</th>
                      {FILE_CATEGORIES.map(cat => (
                        <th key={cat.key} className="text-center px-4 py-3 w-24">{cat.label}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((c) => (
                      <tr key={c.id} className="border-b border-border/50 hover:bg-overlay/50 transition-colors cursor-pointer"
                        onClick={() => navigate(`/inventory/${c.id}?tab=design`)}>
                        <td className="px-6 py-3">
                          <span className="font-mono text-xs text-ink-secondary">{c.display_code}</span>
                        </td>
                        <td className="px-6 py-3">
                          <span className="font-semibold text-ink-primary">
                            {c.attributes?.['Identifier / Name'] || '\u2014'}
                          </span>
                        </td>
                        <td className="px-6 py-3">
                          <span className="text-ink-secondary">{c.attributes?.['Package'] || '\u2014'}</span>
                        </td>
                        {FILE_CATEGORIES.map(cat => {
                          const available = hasFile(c, cat.key);
                          const Icon = cat.icon;
                          return (
                            <td key={cat.key} className="px-4 py-3 text-center">
                              <div className={`inline-flex items-center justify-center w-9 h-9 rounded-lg border transition-all duration-200 ${
                                available
                                  ? 'text-green-500 bg-green-500/10 border-green-500/30'
                                  : 'text-ink-muted/40 bg-transparent border-border'
                              }`}>
                                <Icon size={16} />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'preview' && (
        <div className="max-w-4xl">
          <div className="bg-surface-raised border border-border rounded-xl p-6 space-y-5">
            <div>
              <p className="text-sm font-bold text-ink-primary">Design Document Uploads</p>
                <p className="text-[10px] text-ink-muted mt-0.5">
                  Upload .SchDoc, .PcbDoc, or Gerber files (.gbr, .zip, etc.) to preview or download.
                </p>
            </div>

            <label className={`flex items-center justify-center gap-2 sm:gap-3 border-2 border-dashed rounded-lg p-4 sm:p-6 cursor-pointer transition-all ${
              uploading ? 'border-accent/30 bg-accent/5' : 'border-border hover:border-accent/40 hover:bg-overlay'
            }`}>
              <input type="file" accept=".schdoc,.pcbdoc,.gbr,.gbl,.gtl,.gbo,.gto,.gbs,.gts,.gbp,.gtp,.g2l,.g3l,.gko,.gbrjob,.zip" className="hidden" onChange={handleUpload} disabled={uploading} />
              {uploading || uploadMutation.isPending ? (
                <Loader2 size={16} className="sm:size-[18px] animate-spin text-accent" />
              ) : (
                <Upload size={16} className="sm:size-[18px] text-ink-muted" />
              )}
              <div>
                <p className="text-[11px] sm:text-xs font-semibold text-ink-primary">
                  {uploading || uploadMutation.isPending ? 'Uploading...' : 'Click to upload a design file'}
                </p>
                <p className="text-[8px] sm:text-[9px] text-ink-muted mt-0.5">.SchDoc or .PcbDoc only</p>
              </div>
            </label>

            <div>
              <p className="text-[10px] font-bold text-ink-muted uppercase tracking-widest mb-3">
                Uploaded Files ({docFiles.length})
              </p>
              {loadingDocs ? (
                <div className="flex items-center justify-center py-8"><Loader2 size={16} className="animate-spin text-accent" /></div>
              ) : docFiles.length > 0 ? (
                <div className="space-y-2">
                  {docFiles.map(f => (
                    <div key={f.id}>
                      <div className="flex items-center justify-between p-2 sm:p-3 rounded-lg border border-border bg-surface-base hover:border-accent/20 transition-all gap-2">
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                          <div className={`p-1.5 sm:p-2 rounded-md shrink-0 ${
                            f.type === 'schematic' ? 'bg-blue-500/10 text-blue-600' : f.type === 'gerber' ? 'bg-amber-500/10 text-amber-600' : 'bg-emerald-500/10 text-emerald-600'
                          }`}>
                            <FileText size={13} className="sm:size-[16px]" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] sm:text-xs font-semibold text-ink-primary truncate">{f.original_name}</p>
                            <p className="text-[8px] sm:text-[9px] text-ink-muted uppercase">{f.type === 'schematic' ? 'Schematic' : f.type === 'gerber' ? 'Gerber' : 'PCB Design'}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                          <button onClick={() => setPreviewing(previewing === f.id ? null : f.id)}
                            className={`p-2 rounded-md transition-all ${
                              previewing === f.id
                                ? 'text-accent bg-accent/10'
                                : 'text-ink-muted hover:text-accent hover:bg-accent/10'
                            }`}
                            title="Preview">
                            <Eye size={15} />
                          </button>
                          <a href={`${API_BASE}${f.download_url}`} download
                            className="p-2 rounded-md text-ink-muted hover:text-accent hover:bg-accent/10 transition-all"
                            title="Download">
                            <Download size={15} />
                          </a>
                          <button onClick={() => { if (confirm('Delete this file?')) deleteMutation.mutate(f.id); }}
                            disabled={deleteMutation.isPending}
                            className="p-2 rounded-md text-ink-muted hover:text-red-500 hover:bg-red-500/10 transition-all"
                            title="Delete">
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      {previewing === f.id && (
                        <DocPreviewInline docId={f.id} type={f.type} originalName={f.original_name}
                          downloadUrl={f.download_url} onFullscreen={() => setFullscreenDoc(f)} />
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center text-ink-muted">
                  <FileText size={20} className="mx-auto mb-2 text-ink-muted" />
                  <p className="text-xs font-semibold">No files uploaded</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'libmaker' && (
        <LibMakerTab />
      )}

      {activeTab === 'circuitlab' && (
        <CircuitLab />
      )}

      {fullscreenDoc && createPortal(
        <FullscreenPreview doc={fullscreenDoc} onClose={() => setFullscreenDoc(null)} />,
        document.body
      )}
    </div>
  );
};

const LibMakerTab = () => {
  const token = useRecoilValue(accessTokenAtom);
  const { callApi } = useApi();
  const [files, setFiles] = useState([]);
  const [merging, setMerging] = useState(false);
  const [result, setResult] = useState(null);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [generating, setGenerating] = useState(false);
  const [generatingOd, setGeneratingOd] = useState(false);
  const [productResult, setProductResult] = useState(null);

  const { data: products = [] } = useQuery({
    queryKey: ['products'],
    queryFn: () => callApi('/products/'),
  });

  const addFiles = (e) => {
    const incoming = Array.from(e.target.files || []);
    const valid = incoming.filter(f => f.name.toLowerCase().endsWith('.schlib'));
    setFiles(prev => [...prev, ...valid.map(f => ({ id: Date.now() + Math.random(), file: f }))]);
    e.target.value = '';
  };

  const removeFile = (id) => {
    setFiles(prev => prev.filter(f => f.id !== id));
    setResult(null);
  };

  const handleMerge = async () => {
    if (files.length < 2) return;
    setMerging(true);
    setResult(null);
    try {
      const form = new FormData();
      files.forEach(f => form.append('files', f.file));
      const headers = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const r = await fetch(`${API_BASE}/altium/merge-libs`, { method: 'POST', body: form, headers });
      if (!r.ok) {
        const text = await r.text();
        try { const d = JSON.parse(text); throw new Error(d.detail || 'Merge failed'); } catch (e) { if (e.message) throw e; throw new Error('Merge failed'); }
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const mergedName = r.headers.get('X-Merged-Name') || 'merged.SchLib';
      setResult({ url, name: mergedName });
    } catch (e) {
      alert(e.message);
    } finally {
      setMerging(false);
    }
  };

  const handleGenerateFromProduct = async () => {
    if (!selectedProductId) return;
    setGenerating(true);
    setProductResult(null);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const r = await fetch(`${API_BASE}/altium/merge-product-libs`, {
        method: 'POST',
        body: JSON.stringify({ product_id: selectedProductId }),
        headers,
      });
      if (!r.ok) {
        const text = await r.text();
        try { const d = JSON.parse(text); throw new Error(d.detail || 'Generation failed'); } catch (e) { if (e.message) throw e; throw new Error('Generation failed'); }
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const disp = r.headers.get('Content-Disposition') || '';
      const nameMatch = disp.match(/filename[^;=\n]*=([^"'\n]*)/);
      const zipName = nameMatch ? nameMatch[1].trim() : (r.headers.get('X-Product-Name') || 'product') + '_libraries.zip';
      const compDataB64 = r.headers.get('X-Component-Data') || '';
      let compNames = [];
      try {
        const decoded = atob(compDataB64);
        compNames = JSON.parse(decoded);
      } catch (_) {}
      setProductResult({ url, name: zipName, components: compNames });
    } catch (e) {
      alert(e.message);
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateOD = async () => {
    if (!selectedProductId) return;
    setGeneratingOd(true);
    setProductResult(null);
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const r = await fetch(`${API_BASE}/altium/merge-product-libs`, {
        method: 'POST',
        body: JSON.stringify({ product_id: selectedProductId, od_mode: true }),
        headers,
      });
      if (!r.ok) {
        const text = await r.text();
        try { const d = JSON.parse(text); throw new Error(d.detail || 'Generation failed'); } catch (e) { if (e.message) throw e; throw new Error('Generation failed'); }
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const disp = r.headers.get('Content-Disposition') || '';
      const nameMatch = disp.match(/filename[^;=\n]*=([^"'\n]*)/);
      const zipName = nameMatch ? nameMatch[1].trim() : (r.headers.get('X-Product-Name') || 'product') + '_od_libraries.zip';
      const compDataB64 = r.headers.get('X-Component-Data') || '';
      let compData = [];
      try {
        const decoded = atob(compDataB64);
        compData = JSON.parse(decoded);
      } catch (_) {}
      setProductResult({ url, name: zipName, components: compData, odMode: true });
    } catch (e) {
      alert(e.message);
    } finally {
      setGeneratingOd(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      {/* --- Product Library Compiler --- */}
      <div className="bg-surface-raised border border-border rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
            <Box size={20} className="text-blue-500" />
          </div>
          <div>
            <p className="text-sm font-bold text-ink-primary">Product Library Compiler</p>
            <p className="text-[10px] text-ink-muted mt-0.5">
              Compile all component .SchLib and .PcbLib files into one merged library per type
            </p>
          </div>
        </div>

        <select value={selectedProductId} onChange={e => { setSelectedProductId(e.target.value); setProductResult(null); }}
          className="w-full px-4 py-2.5 text-xs rounded-lg border border-border bg-surface-raised text-ink-primary focus:outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all appearance-none">
          <option value="">Select a product...</option>
          {products.map(p => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>

        <div className="flex items-center gap-3">
          <button onClick={handleGenerateFromProduct} disabled={!selectedProductId || generating || generatingOd}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold text-white bg-blue-500 hover:bg-blue-500/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
            {generating ? <Loader2 size={14} className="animate-spin" /> : <Combine size={14} />}
            {generating ? 'Compiling...' : 'Generate Libraries'}
          </button>
          <button onClick={handleGenerateOD} disabled={!selectedProductId || generating || generatingOd}
            className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold text-white bg-violet-500 hover:bg-violet-500/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
            {generatingOd ? <Loader2 size={14} className="animate-spin" /> : <FileText size={14} />}
            {generatingOd ? 'Compiling...' : 'OD Lib Generate'}
          </button>
        </div>

        {(generating || generatingOd) && (
          <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-blue-500/5 border border-blue-500/20">
            <Loader2 size={14} className="animate-spin text-blue-500" />
            <span className="text-xs text-ink-muted">Fetching components, merging libraries, syncing footprints...</span>
          </div>
        )}

        {productResult && (
          <div className="p-4 rounded-lg bg-green-500/10 border border-green-500/30 space-y-3">
            <div className="text-center space-y-1">
              <p className="text-xs font-bold text-green-600">
                {productResult.odMode ? 'OD Libraries Compiled' : 'Libraries Compiled'}
              </p>
              <p className="text-[9px] text-ink-muted">
                {productResult.odMode
                  ? 'Symbols renamed to designator (R?, C?, ...), all metadata stripped — ready for download'
                  : 'Merged .SchLib + .PcbLib with footprints synced — ready for download'
                }
              </p>
              <a href={productResult.url} download={productResult.name}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-accent border border-accent/30 hover:bg-accent/10 transition-all">
                <Download size={13} />
                Download {productResult.name}
              </a>
            </div>
            {productResult.components?.length > 0 && (
              <div className="border-t border-green-500/20 pt-2">
                <p className="text-[10px] font-semibold text-ink-muted mb-1.5">
                  Components ({productResult.components.length}):
                </p>
                <div className="max-h-48 overflow-y-auto">
                  <table className="w-full text-[10px]">
                    <thead>
                      <tr className="text-ink-muted border-b border-green-500/20">
                        <th className="text-left py-1 pr-2 font-medium">Name</th>
                        <th className="text-left py-1 pr-2 font-medium">Display Code</th>
                        <th className="text-left py-1 pr-2 font-medium">Identifier / Name</th>
                        <th className="text-left py-1 font-medium">Package</th>
                      </tr>
                    </thead>
                    <tbody>
                      {productResult.components.map((c, i) => (
                        <tr key={i} className="border-b border-green-500/10 last:border-0">
                          <td className="py-1 pr-2 text-ink-secondary font-mono">{c.name}</td>
                          <td className="py-1 pr-2 text-ink-secondary">{c.display_code}</td>
                          <td className="py-1 pr-2 text-ink-secondary">{c.id_name}</td>
                          <td className="py-1 text-ink-secondary">{c.package}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* --- Manual Library Merger --- */}
      <div className="bg-surface-raised border border-border rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center">
            <Combine size={20} className="text-accent" />
          </div>
          <div>
            <p className="text-sm font-bold text-ink-primary">Library Merger</p>
            <p className="text-[10px] text-ink-muted mt-0.5">Combine multiple .SchLib files into one</p>
          </div>
        </div>

        <label className="flex items-center justify-center gap-3 border-2 border-dashed rounded-lg p-6 cursor-pointer transition-all border-border hover:border-accent/40 hover:bg-overlay">
          <input type="file" accept=".schlib" multiple className="hidden" onChange={addFiles} />
          <Upload size={18} className="text-ink-muted" />
          <div>
            <p className="text-xs font-semibold text-ink-primary">Add .SchLib files</p>
            <p className="text-[9px] text-ink-muted mt-0.5">Select multiple files at once</p>
          </div>
        </label>

        {files.length > 0 && (
          <>
            <div className="space-y-1.5">
              {files.map(f => (
                <div key={f.id} className="flex items-center justify-between px-3 py-2 rounded-lg border border-border bg-surface-base">
                  <span className="text-xs font-medium text-ink-primary truncate">{f.file.name}</span>
                  <button onClick={() => removeFile(f.id)} className="p-1 rounded text-ink-muted hover:text-red-500 hover:bg-red-500/10 transition-all">
                    <X size={13} />
                  </button>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <button onClick={handleMerge} disabled={files.length < 2 || merging}
                className="flex items-center gap-2 px-5 py-2.5 rounded-lg text-xs font-bold text-white bg-accent hover:bg-accent/90 disabled:opacity-40 disabled:cursor-not-allowed transition-all">
                {merging ? <Loader2 size={14} className="animate-spin" /> : <Combine size={14} />}
                {merging ? 'Merging...' : `Merge ${files.length} files`}
              </button>
              <button onClick={() => { setFiles([]); setResult(null); }}
                className="px-4 py-2.5 rounded-lg text-xs font-semibold text-ink-muted border border-border hover:text-ink-primary hover:border-border transition-all">
                Clear all
              </button>
            </div>
          </>
        )}

        {result && (
          <div className="p-4 rounded-lg bg-green-500/10 border border-green-500/30 text-center space-y-2">
            <p className="text-xs font-bold text-green-600">Merge Complete</p>
            <a href={result.url} download={result.name}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-accent border border-accent/30 hover:bg-accent/10 transition-all">
              <Download size={13} />
              Download {result.name}
            </a>
          </div>
        )}
      </div>
    </div>
  );
};

const useDocPreview = (docId) => {
  const [svg, setSvg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    setLoading(true);
    setSvg(null);
    setError(null);
    setUnavailable(false);
    fetch(`${API_BASE}/altium/preview-doc/${docId}`)
      .then(async r => {
        const text = await r.text();
        if (!r.ok) throw new Error(text);
        if (text.startsWith('{')) {
          const data = JSON.parse(text);
          if (data.preview_unavailable) {
            setUnavailable(true);
            return;
          }
        }
        setSvg(text);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [docId]);

  return { svg, loading, error, unavailable };
};

const LAYER_GROUP = {
  TOP: 'top', TOPOVERLAY: 'top', TOPPASTE: 'top', TOPSOLDER: 'top',
  BOTTOM: 'bottom', BOTTOMOVERLAY: 'bottom', BOTTOMPASTE: 'bottom', BOTTOMSOLDER: 'bottom',
  OUTLINE: 'outline', DRILLS: 'drill',
  INNER1: 'inner', INNER2: 'inner', INNER3: 'inner', INNER4: 'inner',
};

const PcbDocViewer = ({ svg, fullscreen }) => {
  const [layers, setLayers] = useState([]);
  const [visibleLayers, setVisibleLayers] = useState({});
  const [preset, setPreset] = useState('all');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const panStart = useRef(null);
  const containerRef = useRef(null);
  const svgRef = useRef(null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });

  const applyView = useCallback((z, p) => {
    zoomRef.current = z;
    panRef.current = p;
    setZoom(z);
    setPan(p);
  }, []);

  const layerColors = {
    TOP: '#e03030', BOTTOM: '#3030e0',
    TOPOVERLAY: '#f0c800', BOTTOMOVERLAY: '#c8a000',
    TOPPASTE: '#b4b4b4', BOTTOMPASTE: '#b4b4b4',
    TOPSOLDER: '#2d8c2d', BOTTOMSOLDER: '#1a6b1a',
    OUTLINE: '#c8c8c8', DRILLS: '#a0a0a0',
    INNER1: '#c88000', INNER2: '#00a0a0', INNER3: '#a0a000', INNER4: '#0060c8',
    MECHANICAL1: '#606060', MECHANICAL2: '#606060', MECHANICAL3: '#606060',
    MECHANICAL4: '#606060', MECHANICAL5: '#606060', MECHANICAL6: '#606060',
    MECHANICAL7: '#606060', MECHANICAL8: '#606060', MECHANICAL9: '#606060',
    MECHANICAL10: '#606060', MECHANICAL11: '#606060', MECHANICAL12: '#606060',
    MECHANICAL13: '#606060', MECHANICAL14: '#606060',
    MECHANICAL15: '#606060', MECHANICAL16: '#606060',
    MULTILAYER: '#606060',
  };

  useEffect(() => {
    if (!svg) return;
    const parser = new DOMParser();
    const doc = parser.parseFromString(svg, 'image/svg+xml');
    const groups = doc.querySelectorAll('[data-layer-name]');
    const names = Array.from(groups).map(g => g.getAttribute('data-layer-name'));
    const unique = [...new Set(names)].filter(Boolean);
    setLayers(unique);
    const init = {};
    unique.forEach(n => { init[n] = true; });
    setVisibleLayers(init);
    setPreset('all');
    applyView(1, { x: 0, y: 0 });
  }, [svg, applyView]);

  useEffect(() => {
    if (!svgRef.current) return;
    const svgEl = svgRef.current.querySelector('svg');
    if (!svgEl) return;
    layers.forEach(name => {
      const groups = svgEl.querySelectorAll(`[data-layer-name="${name}"]`);
      groups.forEach(g => {
        g.style.display = visibleLayers[name] ? '' : 'none';
      });
    });
  }, [visibleLayers, layers]);

  const handleWheel = useCallback((e) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ox = rect.width / 2;
    const oy = rect.height / 2;
    const mxr = (e.clientX - rect.left) - ox;
    const myr = (e.clientY - rect.top) - oy;
    const factor = e.deltaY > 0 ? 0.9 : 1.1;
    const prev = zoomRef.current;
    const next = Math.max(0.1, Math.min(20, prev * factor));
    const k = next / prev;
    const p = panRef.current;
    applyView(next, {
      x: mxr * (1 - k) + p.x * k,
      y: myr * (1 - k) + p.y * k,
    });
  }, [applyView]);

  const zoomFromCenter = useCallback((factor) => {
    const prev = zoomRef.current;
    const next = Math.max(0.1, Math.min(20, prev * factor));
    const k = next / prev;
    const p = panRef.current;
    applyView(next, { x: p.x * k, y: p.y * k });
  }, [applyView]);

  const handleMouseDown = useCallback((e) => {
    if (e.button !== 0) return;
    setIsPanning(true);
    const p = panRef.current;
    panStart.current = { x: e.clientX - p.x, y: e.clientY - p.y };
  }, []);

  const handleMouseMove = useCallback((e) => {
    if (!isPanning || !panStart.current) return;
    applyView(zoomRef.current, {
      x: e.clientX - panStart.current.x,
      y: e.clientY - panStart.current.y,
    });
  }, [isPanning, applyView]);

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
    panStart.current = null;
  }, []);

  const resetView = useCallback(() => {
    applyView(1, { x: 0, y: 0 });
  }, [applyView]);

  const toggleLayer = useCallback((name) => {
    setVisibleLayers(prev => ({ ...prev, [name]: !prev[name] }));
    setPreset(null);
  }, []);

  const toggleAll = useCallback((show) => {
    const next = {};
    layers.forEach(n => { next[n] = show; });
    setVisibleLayers(next);
    setPreset(show ? 'all' : 'none');
  }, [layers]);

  const applyPreset = useCallback((view) => {
    const next = {};
    layers.forEach(name => {
      if (view === 'top') next[name] = LAYER_GROUP[name] === 'top';
      else if (view === 'bottom') next[name] = LAYER_GROUP[name] === 'bottom';
      else next[name] = true;
    });
    setVisibleLayers(next);
    setPreset(view);
  }, [layers]);

  const visibleCount = Object.values(visibleLayers).filter(Boolean).length;

  return (
    <div className={`flex flex-col sm:flex-row gap-3 sm:gap-4 ${fullscreen ? 'h-full' : ''}`} style={fullscreen ? { height: '100%' } : undefined}>
      <div className={`shrink-0 space-y-2 ${fullscreen ? 'w-52 h-full overflow-y-auto' : 'w-full sm:w-44'}`}>
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-bold text-ink-muted uppercase tracking-widest">
            Layers ({visibleCount}/{layers.length})
          </span>
          <div className="flex gap-1">
            <button onClick={() => toggleAll(true)} className="text-[9px] text-accent hover:underline">All</button>
            <span className="text-[9px] text-ink-muted">/</span>
            <button onClick={() => toggleAll(false)} className="text-[9px] text-ink-muted hover:text-accent hover:underline">None</button>
          </div>
        </div>
        <div className="flex gap-1 px-1">
          <button onClick={() => applyPreset('top')}
            className={`flex-1 px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all ${
              preset === 'top'
                ? 'bg-red-500/15 text-red-600 border border-red-500/30'
                : 'text-ink-muted border border-transparent hover:border-border'
            }`}>
            Top
          </button>
          <button onClick={() => applyPreset('bottom')}
            className={`flex-1 px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all ${
              preset === 'bottom'
                ? 'bg-blue-500/15 text-blue-600 border border-blue-500/30'
                : 'text-ink-muted border border-transparent hover:border-border'
            }`}>
            Bottom
          </button>
          <button onClick={() => applyPreset('all')}
            className={`flex-1 px-2 py-1 rounded text-[9px] font-bold uppercase tracking-wider transition-all ${
              preset === 'all'
                ? 'bg-accent/15 text-accent border border-accent/30'
                : 'text-ink-muted border border-transparent hover:border-border'
            }`}>
            All
          </button>
        </div>
        <div className={`${fullscreen ? 'flex-1 overflow-y-auto' : 'max-h-[30vh] sm:max-h-[55vh] overflow-y-auto'} space-y-0.5 pr-1`}>
          {layers.map(name => (
            <button key={name} onClick={() => toggleLayer(name)}
              className={`flex items-center gap-2 w-full px-2 py-1.5 rounded-md text-left transition-all text-[11px] ${
                visibleLayers[name]
                  ? 'text-ink-primary bg-overlay hover:bg-border/50'
                  : 'text-ink-muted/50 hover:text-ink-muted hover:bg-overlay/50'
              }`}>
              <div className="w-3 h-3 rounded-sm shrink-0 border border-border/50"
                style={{ backgroundColor: visibleLayers[name] ? (layerColors[name] || '#888') : 'transparent' }} />
              <span className="truncate font-medium">{name}</span>
              {!visibleLayers[name] && <EyeOff size={10} className="ml-auto shrink-0" />}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 min-w-0 min-h-0 rounded-lg border border-border overflow-hidden relative"
        style={{ maxHeight: fullscreen ? '100%' : '60vh', height: fullscreen ? '100%' : undefined, background: '#111122' }}>
        {/* Toolbar */}
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 bg-[#1e1e36]/90 backdrop-blur-sm border border-white/10 rounded-lg px-2 py-1">
          <button onClick={() => zoomFromCenter(1.3)} className="text-white/70 hover:text-white text-xs font-bold px-1">+</button>
          <span className="text-[9px] text-white/50 font-mono w-12 text-center">{Math.round(zoom * 100)}%</span>
          <button onClick={() => zoomFromCenter(1 / 1.3)} className="text-white/70 hover:text-white text-xs font-bold px-1">-</button>
          <div className="w-px h-3 bg-white/20" />
          <button onClick={resetView} className="text-[8px] text-white/50 hover:text-white uppercase font-bold">Fit</button>
        </div>
        {/* SVG viewport */}
        <div ref={containerRef}
          className="w-full h-full min-h-0 overflow-hidden"
          style={{ cursor: isPanning ? 'grabbing' : 'grab' }}
          onWheel={handleWheel}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseUp}>
          <div ref={svgRef}
            className="w-full h-full flex items-center justify-center"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center',
              willChange: 'transform',
            }}
            dangerouslySetInnerHTML={{ __html: svg.replace(/<svg([^>]*)>/i, (m, attrs) => {
              return `<svg${attrs.replace(/\s(width|height)=["'][^"']*["']/g, '')} style="width:100%;height:auto;max-width:none;display:block;margin:auto;background:transparent">`;
            }) }} />
        </div>
      </div>
    </div>
  );
};

const UnavailablePreview = ({ originalName, downloadUrl }) => (
  <div className="flex flex-col items-center justify-center gap-4 py-16 text-ink-muted">
    <FileText size={40} className="text-emerald-500/40" />
    <div className="text-center">
      <p className="text-sm font-semibold text-ink-primary">{originalName}</p>
      <p className="text-xs mt-1">This PCB file cannot be previewed in the browser.</p>
    </div>
    <a href={`${API_BASE}${downloadUrl}`} download
      className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-accent border border-accent/30 hover:bg-accent/10 transition-all">
      <Download size={13} />
      Download &amp; Open in Altium Designer
    </a>
  </div>
);

const DocPreviewInline = ({ docId, type, originalName, downloadUrl, onFullscreen }) => {
  const { svg, loading, error, unavailable } = useDocPreview(docId);

  return (
    <div className="mt-2 rounded-lg border border-border bg-surface-base overflow-hidden">
      <div className="px-3 sm:px-4 py-2 bg-overlay border-b border-border flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-0">
        <span className="text-[9px] sm:text-[10px] font-bold text-ink-muted uppercase tracking-widest truncate">
          {type === 'schematic' ? 'Schematic' : type === 'gerber' ? 'Gerber' : 'PCB'} Preview — {originalName}
        </span>
        <div className="flex items-center gap-1 sm:ml-auto shrink-0">
          {!unavailable && (
            <button onClick={onFullscreen}
              className="p-1.5 rounded-md text-ink-muted hover:text-accent hover:bg-accent/10 transition-all"
              title="Fullscreen">
              <Maximize2 size={12} className="sm:size-[14px]" />
            </button>
          )}
          <a href={`${API_BASE}${downloadUrl}`} download
            className="flex items-center gap-1 px-2 sm:px-3 py-1 sm:py-1.5 rounded-md text-[9px] sm:text-[10px] font-semibold text-accent border border-accent/30 hover:bg-accent/10 transition-all">
            <Download size={10} className="sm:size-[12px]" />
            <span className="hidden sm:inline">Open in Altium Designer</span>
            <span className="sm:hidden">Open</span>
          </a>
        </div>
      </div>
      <div className={type === 'pcb' ? '' : 'p-2 sm:p-4 max-h-[60vh] sm:max-h-[70vh] overflow-auto'}>
        {loading && (
          <div className="flex items-center justify-center py-8 sm:py-16">
            <Loader2 size={16} className="sm:size-[20px] animate-spin text-accent" />
          </div>
        )}
        {error && (
          <div className="flex flex-col items-center justify-center gap-2 sm:gap-3 py-8 sm:py-16 text-ink-muted px-4">
            <AlertCircle size={18} className="sm:size-[24px] text-amber-500" />
            <p className="text-[11px] sm:text-xs font-semibold text-ink-primary text-center">{error}</p>
            <a href={`${API_BASE}${downloadUrl}`} download
              className="flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-xs font-semibold text-accent border border-accent/30 hover:bg-accent/10 transition-all">
              <Download size={11} className="sm:size-[13px]" />
              Download & Open in Altium
            </a>
          </div>
        )}
        {unavailable && !loading && (
          <UnavailablePreview originalName={originalName} downloadUrl={downloadUrl} />
        )}
        {svg && !loading && (
          (type === 'pcb' || type === 'gerber')
            ? <PcbDocViewer svg={svg} />
            : <div className="flex items-start justify-center p-1 sm:p-2" style={{ minHeight: '50vh', minWidth: '350px' }}
                dangerouslySetInnerHTML={{ __html: svg }} />
        )}
      </div>
    </div>
  );
};

const FullscreenPreview = ({ doc, onClose }) => {
  const { svg, loading, error, unavailable } = useDocPreview(doc.id);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; document.documentElement.style.overflow = ''; };
  }, []);

  useEffect(() => {
    const handleEsc = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[200] bg-[#0d0d1a] flex flex-col" style={{ width: '100vw', height: '100vh' }}>
      <div className="flex items-center justify-between px-4 py-2 bg-[#1a1a2e]/95 border-b border-white/10 shrink-0">
        <span className="text-xs font-bold text-white/90 truncate">{doc.original_name}</span>
        <div className="flex items-center gap-2 shrink-0">
          <a href={`${API_BASE}${doc.download_url}`} download
            className="flex items-center gap-1 px-3 py-1.5 rounded-md text-[10px] font-semibold text-accent border border-accent/30 hover:bg-accent/10 transition-all">
            <Download size={11} />
            <span>Open in Altium Designer</span>
          </a>
          <button onClick={onClose}
            className="p-1.5 rounded-md text-white/50 hover:text-white hover:bg-white/10 transition-all"
            title="Close fullscreen (Esc)">
            <X size={16} />
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-hidden min-h-0 min-w-0">
        {loading && (
          <div className="flex items-center justify-center h-full">
            <Loader2 size={28} className="animate-spin text-accent" />
          </div>
        )}
        {error && (
          <div className="flex flex-col items-center justify-center gap-3 h-full text-ink-muted px-4">
            <AlertCircle size={32} className="text-amber-500" />
            <p className="text-sm font-semibold text-white/90 text-center">{error}</p>
          </div>
        )}
        {unavailable && !loading && (
          <div className="flex items-center justify-center h-full">
            <UnavailablePreview originalName={doc.original_name} downloadUrl={doc.download_url} />
          </div>
        )}
        {svg && !loading && (
          (doc.type === 'pcb' || doc.type === 'gerber')
            ? <PcbDocViewer svg={svg} fullscreen />
            : <div className="w-full h-full overflow-auto p-4 flex items-start justify-center"
                dangerouslySetInnerHTML={{ __html: svg }} />
        )}
      </div>
    </div>
  );
};

const fmtOhms = (v) => v >= 1e6 ? `${(v / 1e6).toFixed(2)} M\u03A9` : v >= 1e3 ? `${(v / 1e3).toFixed(2)} k\u03A9` : `${v.toFixed(1)} \u03A9`;
const fmtCur = (v) => v >= 1 ? `${v.toFixed(3)} A` : v >= 0.001 ? `${(v * 1e3).toFixed(2)} mA` : `${(v * 1e6).toFixed(1)} \u00B5A`;
const fmtVolt = (v) => v >= 1 ? `${v.toFixed(3)} V` : v >= 0.001 ? `${(v * 1e3).toFixed(2)} mV` : `${(v * 1e6).toFixed(1)} \u00B5V`;
const fmtPow = (v) => v >= 1 ? `${v.toFixed(3)} W` : v >= 0.001 ? `${(v * 1e3).toFixed(2)} mW` : `${(v * 1e6).toFixed(1)} \u00B5W`;

const MULT = { '': 1, 'm': 1e-3, 'u': 1e-6, 'n': 1e-9, 'k': 1e3, 'M': 1e6 };
const toBase = (v, u) => v * (MULT[u] ?? 1);

const Inp = ({ label, val, onChange, unit, onUnit, opts }) => {
  const ops = opts || [
    { v: 'k', l: 'k\u03A9' },
    { v: '', l: '\u03A9' },
    { v: 'M', l: 'M\u03A9' },
  ];
  return (
    <div>
      <label className="text-xs font-bold text-ink-muted uppercase tracking-widest">{label}</label>
      <div className="flex gap-1.5 mt-1">
        <input type="number" value={val} onChange={e => onChange(parseFloat(e.target.value) || 0)}
          step="any" min="0"
          className="flex-1 w-0 px-3 py-2 text-sm rounded-lg border border-border bg-surface-base text-ink-primary focus:outline-none focus:ring-1 focus:ring-accent/30" />
        {unit !== undefined && (
          <select value={unit} onChange={e => onUnit(e.target.value)}
            className="w-16 px-2 py-2 text-sm rounded-lg border border-border bg-surface-base text-ink-primary focus:outline-none cursor-pointer">
            {ops.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
          </select>
        )}
      </div>
    </div>
  );
};

const RES_UNITS = [{ v: 'k', l: 'k\u03A9' }, { v: '', l: '\u03A9' }, { v: 'M', l: 'M\u03A9' }];
const CUR_UNITS = [{ v: 'm', l: 'mA' }, { v: 'u', l: '\u00B5A' }, { v: '', l: 'A' }];
const VOLT_UNITS = [{ v: '', l: 'V' }, { v: 'm', l: 'mV' }, { v: 'u', l: '\u00B5V' }];

const Badge = ({ label, value }) => (
  <div className="p-4 rounded-lg bg-surface-base border border-border/80 text-center">
    <p className="text-[10px] font-bold text-ink-muted uppercase tracking-wider">{label}</p>
    <p className="text-lg font-bold text-ink-primary mt-1">{value}</p>
  </div>
);

const CircuitLab = () => {
  const [tab, setTab] = useState('divider');

  return (
    <div className="bg-surface-raised border border-border rounded-xl overflow-hidden">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-border bg-surface-base overflow-x-auto">
        {[
          { id: 'divider', label: 'Divider' },
          { id: 'ohms', label: 'Ohm' },
          { id: 'combine', label: 'Combine' },
          { id: 'power', label: 'Power' },
          { id: 'smd', label: 'SMD Lookup' },
        ].map(t => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap ${
              tab === t.id
                ? 'text-accent bg-accent/10 border border-accent/30'
                : 'text-ink-muted hover:text-ink-primary hover:bg-surface-raised'
            }`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="p-6">
        {tab === 'divider' && <DividerTab />}
        {tab === 'ohms' && <OhmsTab />}
        {tab === 'combine' && <CombineTab />}
        {tab === 'power' && <PowerTab />}
        {tab === 'smd' && <SMDCodeLookup />}
      </div>
    </div>
  );
};

const DividerTab = () => {
  const [vin, setVin] = useState(5); const [vinU, setVinU] = useState('');
  const [r1, setR1] = useState(1); const [r1u, setR1u] = useState('k');
  const [r2, setR2] = useState(2); const [r2u, setR2u] = useState('k');

  const VIN = toBase(vin, vinU), R1 = toBase(r1, r1u), R2 = toBase(r2, r2u);
  const Rt = R1 + R2;
  const I = VIN / Rt;
  const Vout = I * R2;
  const Vr1 = I * R1;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
      <div className="lg:col-span-2 space-y-5">
        <p className="text-xs font-bold text-ink-muted uppercase tracking-widest">Inputs</p>
        <div className="grid grid-cols-2 gap-4">
          <Inp label="Vin" val={vin} onChange={setVin} unit={vinU} onUnit={setVinU} opts={VOLT_UNITS} />
          <Inp label="R1" val={r1} onChange={setR1} unit={r1u} onUnit={setR1u} opts={RES_UNITS} />
          <Inp label="R2" val={r2} onChange={setR2} unit={r2u} onUnit={setR2u} opts={RES_UNITS} />
        </div>
        <div className="pt-4 border-t border-border space-y-2">
          <p className="text-xs font-bold text-ink-muted uppercase tracking-widest">Readings</p>
          <div className="grid grid-cols-2 gap-4">
            <Badge label="Vout" value={fmtVolt(Vout)} />
            <Badge label="I" value={fmtCur(I)} />
          </div>
          <p className="text-sm text-ink-muted">
            VR1 = <span className="font-semibold text-ink-primary">{fmtVolt(Vr1)}</span>
            &ensp;VR2 = <span className="font-semibold text-ink-primary">{fmtVolt(Vout)}</span>
          </p>
        </div>
      </div>
      <div className="lg:col-span-3 flex items-center justify-center p-4 bg-surface-base border border-border rounded-xl">
        <img src={dividerImg} alt="Voltage divider" className="w-full max-w-[460px] h-auto" />
      </div>
    </div>
  );
};

const OhmsTab = () => {
  const [mode, setMode] = useState('v');
  const [v, setV] = useState(5);
  const [i, setI] = useState(10); const [iu, setIu] = useState('m');
  const [rr, setRr] = useState(500); const [ru, setRu] = useState('');

  const I = toBase(i, iu), R = toBase(rr, ru);
  const cv = mode === 'v' ? I * R : v;
  const ci = mode === 'i' ? v / R : I;
  const cr = mode === 'r' ? v / I : R;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <div className="space-y-5">
        <p className="text-xs font-bold text-ink-muted uppercase tracking-widest">Calculate</p>
        <div className="flex gap-2 mb-3">
          {[{ id: 'v', label: 'Find V' }, { id: 'i', label: 'Find I' }, { id: 'r', label: 'Find R' }].map(m => (
            <button key={m.id} onClick={() => setMode(m.id)}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase transition-all cursor-pointer ${
                mode === m.id ? 'text-accent bg-accent/10 border border-accent/30' : 'text-ink-muted hover:text-ink-primary'
              }`}>
              {m.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-4">
          {mode !== 'v' && <Inp label="Voltage" val={v} onChange={setV} />}
          {mode !== 'i' && <Inp label="Current" val={i} onChange={setI} unit={iu} onUnit={setIu} opts={CUR_UNITS} />}
          {mode !== 'r' && <Inp label="Resistance" val={rr} onChange={setRr} unit={ru} onUnit={setRu} opts={RES_UNITS} />}
        </div>
      </div>
      <div className="space-y-5">
        <p className="text-xs font-bold text-ink-muted uppercase tracking-widest">Results</p>
        <div className="grid grid-cols-2 gap-3">
          <Badge label="Voltage" value={fmtVolt(cv)} />
          <Badge label="Current" value={fmtCur(ci)} />
          <Badge label="Resistance" value={fmtOhms(cr)} />
          <Badge label="Power" value={fmtPow(cv * ci)} />
        </div>
      </div>
    </div>
  );
};

const combine = (a, op, b) => op === '+' ? a + b : 1 / (1 / a + 1 / b);

const CombineTab = () => {
  const [res, setRes] = useState([{ v: 10, u: 'k' }, { v: 10, u: 'k' }]);
  const [ops, setOps] = useState(['||']);
  const add = () => {
    setRes(p => [...p, { v: 10, u: 'k' }]);
    setOps(p => [...p, '+']);
  };
  const del = (i) => {
    setRes(p => p.filter((_, j) => j !== i));
    setOps(p => p.filter((_, j) => j !== i - 1));
  };
  const setR = (i, k, val) => setRes(p => p.map((x, j) => j === i ? { ...x, [k]: val } : x));
  const Rs = res.map(x => toBase(x.v, x.u));
  const total = Rs.reduce((acc, r, i) => i === 0 ? r : combine(acc, ops[i - 1], r), 0);

  // Build SVG schematic based on ops
  const schematic = useMemo(() => buildSchematic(res, ops, Rs, total), [res, ops, Rs, total]);

  return (
    <div className="space-y-6">
      {/* Schematic diagram */}
      <div>
        <p className="text-xs font-bold text-ink-muted uppercase tracking-widest mb-3">Schematic</p>
        <div className="bg-surface-base border border-border rounded-xl p-4 overflow-x-auto">
          <div dangerouslySetInnerHTML={{ __html: schematic }} className="flex items-center justify-center" />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Resistors */}
        <div className="space-y-3">
          <p className="text-xs font-bold text-ink-muted uppercase tracking-widest mb-3">Resistors</p>
          {res.map((r, i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="text-sm text-ink-muted w-8 font-mono">R{i + 1}</span>
              <input type="number" value={r.v} onChange={e => setR(i, 'v', parseFloat(e.target.value) || 1)}
                className="flex-1 px-3 py-2 text-sm rounded-lg border border-border bg-surface-base text-ink-primary focus:outline-none" step="any" min="0" />
              <select value={r.u} onChange={e => setR(i, 'u', e.target.value)}
                className="w-16 px-2 py-2 text-sm rounded-lg border border-border bg-surface-base text-ink-primary focus:outline-none cursor-pointer">
                {RES_UNITS.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select>
              {res.length > 1 && (
                <button onClick={() => del(i)} className="w-7 h-7 flex items-center justify-center text-red-500 hover:bg-red-500/10 rounded text-sm cursor-pointer">✕</button>
              )}
            </div>
          ))}
          <button onClick={add} className="px-4 py-2 rounded-lg text-xs text-accent border border-accent/30 hover:bg-accent/5 transition-all cursor-pointer">
            + Add resistor
          </button>
        </div>
        {/* Circuit + result */}
        <div className="space-y-5">
          <p className="text-xs font-bold text-ink-muted uppercase tracking-widest mb-3">Circuit</p>
          <div className="flex flex-wrap items-center gap-2 text-sm font-mono bg-surface-base border border-border rounded-lg px-4 py-3">
            {res.map((r, i) => (
              <span key={i} className="flex items-center gap-2">
                {i > 0 && (
                  <select value={ops[i - 1]} onChange={e => setOps(p => p.map((o, j) => j === i - 1 ? e.target.value : o))}
                    className="px-2 py-1 text-xs rounded border border-border bg-surface-raised text-ink-primary cursor-pointer">
                    <option value="+">series</option>
                    <option value="||">parallel</option>
                  </select>
                )}
                <span className="font-bold text-ink-primary">R{i + 1}</span>
              </span>
            ))}
          </div>
          <p className="text-[11px] text-ink-muted">
            Evaluated left to right: {res.map((r, i) => `${i > 0 ? ` ${ops[i - 1]} ` : ''}R${i + 1}`).join('')}
          </p>
          <Badge label="R total" value={fmtOhms(total)} />
        </div>
      </div>
    </div>
  );
};

// ─── SVG SCHEMATIC BUILDER ───────────────────────────────────────────────────

function buildSchematic(res, ops, Rs, total) {
  const n = res.length;
  if (n === 0) return '';

  const W = 600, H = 180;
  const PAD = 30;
  const RES_W = 60, RES_H = 20;
  const WIRE_Y = 50;
  const BOT_Y = 140;
  const RES_Y = (WIRE_Y + BOT_Y) / 2 - RES_H / 2 + 10;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" style="font-family:monospace;font-size:10px">`;

  // Helper: draw resistor box at (cx, cy)
  function drawRes(cx, cy, label, value) {
    const x = cx - RES_W / 2;
    const y = cy - RES_H / 2;
    return `
      <rect x="${x}" y="${y}" width="${RES_W}" height="${RES_H}" rx="3" fill="#1e1e36" stroke="#6366f1" stroke-width="1.5"/>
      <text x="${cx}" y="${cy - 2}" text-anchor="middle" fill="#a5b4fc" font-size="9" font-weight="bold">${label}</text>
      <text x="${cx}" y="${cy + 9}" text-anchor="middle" fill="#818cf8" font-size="8">${value}</text>
    `;
  }

  // Helper: draw zigzag resistor (more traditional look)
  function drawResistorZigzag(cx, cy, label, value, horizontal = true) {
    const len = 40;
    const teeth = 5;
    const amp = 6;
    let path = '';

    if (horizontal) {
      const x0 = cx - len / 2;
      const x1 = cx + len / 2;
      const step = len / teeth;
      path += `M ${x0} ${cy}`;
      for (let i = 0; i < teeth; i++) {
        const sx = x0 + i * step;
        path += ` L ${sx + step * 0.25} ${cy - amp} L ${sx + step * 0.75} ${cy + amp} L ${sx + step} ${cy}`;
      }
    } else {
      const y0 = cy - len / 2;
      const y1 = cy + len / 2;
      const step = len / teeth;
      path += `M ${cx} ${y0}`;
      for (let i = 0; i < teeth; i++) {
        const sy = y0 + i * step;
        path += ` L ${cx - amp} ${sy + step * 0.25} L ${cx + amp} ${sy + step * 0.75} L ${cx} ${sy + step}`;
      }
    }

    return `
      <path d="${path}" fill="none" stroke="#818cf8" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <text x="${cx}" y="${cy - amp - 5}" text-anchor="middle" fill="#a5b4fc" font-size="9" font-weight="bold">${label}</text>
      <text x="${cx}" y="${cy + amp + 12}" text-anchor="middle" fill="#818cf8" font-size="8">${value}</text>
    `;
  }

  // Check if all series or all parallel
  const allSeries = ops.every(o => o === '+');
  const allParallel = ops.every(o => o === '||');

  if (allSeries) {
    // ─── ALL SERIES ──────────────────────────────────────────────────────
    const spacing = Math.min(140, (W - 2 * PAD) / n);
    const startX = (W - (n - 1) * spacing) / 2;

    // Top wire
    svg += `<line x1="${PAD}" y1="${WIRE_Y}" x2="${startX - RES_W / 2}" y2="${WIRE_Y}" stroke="#475569" stroke-width="1.5"/>`;

    for (let i = 0; i < n; i++) {
      const cx = startX + i * spacing;
      svg += drawResistorZigzag(cx, RES_Y + 10, `R${i + 1}`, fmtOhms(Rs[i]));

      // Vertical wires to connect
      svg += `<line x1="${cx}" y1="${WIRE_Y}" x2="${cx}" y2="${RES_Y - 8}" stroke="#475569" stroke-width="1.5"/>`;
      svg += `<line x1="${cx}" y1="${RES_Y + RES_H / 2 + 18}" x2="${cx}" y2="${BOT_Y}" stroke="#475569" stroke-width="1.5"/>`;

      // Series connections
      if (i < n - 1) {
        svg += `<line x1="${cx}" y1="${BOT_Y}" x2="${startX + (i + 1) * spacing}" y2="${BOT_Y}" stroke="#475569" stroke-width="1.5"/>`;
      }
    }

    // Bottom wire back to start
    svg += `<line x1="${startX + (n - 1) * spacing}" y1="${BOT_Y}" x2="${W - PAD}" y2="${BOT_Y}" stroke="#475569" stroke-width="1.5"/>`;

    // Connection dots
    svg += `<circle cx="${PAD}" cy="${WIRE_Y}" r="3" fill="#6366f1"/>`;
    svg += `<circle cx="${W - PAD}" cy="${BOT_Y}" r="3" fill="#6366f1"/>`;
    svg += `<text x="${PAD}" y="${WIRE_Y - 8}" text-anchor="middle" fill="#94a3b8" font-size="8">IN</text>`;
    svg += `<text x="${W - PAD}" y="${BOT_Y + 14}" text-anchor="middle" fill="#94a3b8" font-size="8">OUT</text>`;

    // Total
    svg += `<text x="${W / 2}" y="${H - 5}" text-anchor="middle" fill="#22d3ee" font-size="11" font-weight="bold">Rt = ${fmtOhms(total)}</text>`;

  } else if (allParallel) {
    // ─── ALL PARALLEL ────────────────────────────────────────────────────
    const spacing = Math.min(100, (W - 2 * PAD) / n);
    const startX = (W - (n - 1) * spacing) / 2;
    const branchH = Math.min(80, BOT_Y - WIRE_Y - 10);
    const branchStartY = WIRE_Y + 15;
    const branchEndY = branchStartY + branchH;

    // Top bus
    svg += `<line x1="${PAD}" y1="${WIRE_Y}" x2="${W - PAD}" y2="${WIRE_Y}" stroke="#475569" stroke-width="1.5"/>`;
    // Bottom bus
    svg += `<line x1="${PAD}" y1="${branchEndY}" x2="${W - PAD}" y2="${branchEndY}" stroke="#475569" stroke-width="1.5"/>`;

    for (let i = 0; i < n; i++) {
      const cx = startX + i * spacing;

      // Vertical branches
      svg += `<line x1="${cx}" y1="${WIRE_Y}" x2="${cx}" y2="${branchStartY}" stroke="#475569" stroke-width="1.5"/>`;
      svg += `<line x1="${cx}" y1="${branchStartY + RES_H + 8}" x2="${cx}" y2="${branchEndY}" stroke="#475569" stroke-width="1.5"/>`;

      // Resistor in branch
      svg += drawResistorZigzag(cx, branchStartY + RES_H / 2 + 4, `R${i + 1}`, fmtOhms(Rs[i]));

      // Connection dots
      svg += `<circle cx="${cx}" cy="${WIRE_Y}" r="3" fill="#6366f1"/>`;
      svg += `<circle cx="${cx}" cy="${branchEndY}" r="3" fill="#6366f1"/>`;
    }

    // IN / OUT labels
    svg += `<circle cx="${PAD}" cy="${WIRE_Y}" r="3" fill="#6366f1"/>`;
    svg += `<circle cx="${PAD}" cy="${branchEndY}" r="3" fill="#6366f1"/>`;
    svg += `<text x="${PAD - 5}" y="${(WIRE_Y + branchEndY) / 2 + 3}" text-anchor="end" fill="#94a3b8" font-size="8">IN</text>`;
    svg += `<text x="${W - PAD + 5}" y="${(WIRE_Y + branchEndY) / 2 + 3}" text-anchor="start" fill="#94a3b8" font-size="8">OUT</text>`;

    // Total
    svg += `<text x="${W / 2}" y="${H - 5}" text-anchor="middle" fill="#22d3ee" font-size="11" font-weight="bold">Rt = ${fmtOhms(total)}</text>`;

  } else {
    // ─── MIXED (left-to-right eval) ─────────────────────────────────────
    // Build a visual chain: each pair gets either series or parallel treatment
    const spacing = Math.min(140, (W - 2 * PAD) / n);
    const startX = (W - (n - 1) * spacing) / 2;
    const midY = H / 2;

    // Top wire
    svg += `<line x1="${PAD}" y1="${WIRE_Y}" x2="${startX - RES_W / 2}" y2="${WIRE_Y}" stroke="#475569" stroke-width="1.5"/>`;

    for (let i = 0; i < n; i++) {
      const cx = startX + i * spacing;
      const isParallel = i > 0 && ops[i - 1] === '||';
      const cy = isParallel ? midY + 10 : midY;

      if (isParallel) {
        // Draw parallel bracket
        svg += `
          <rect x="${cx - RES_W / 2 - 5}" y="${cy - RES_H / 2 - 5}" width="${RES_W + 10}" height="${RES_H + 10}" rx="4"
            fill="none" stroke="#f472b6" stroke-width="1" stroke-dasharray="4,2" opacity="0.5"/>
        `;
        svg += `<text x="${cx + RES_W / 2 + 10}" y="${cy + 3}" fill="#f472b6" font-size="7" font-weight="bold">PAR</text>`;
      }

      svg += drawResistorZigzag(cx, cy, `R${i + 1}`, fmtOhms(Rs[i]));

      // Vertical to top/bottom bus
      svg += `<line x1="${cx}" y1="${WIRE_Y}" x2="${cx}" y2="${cy - RES_H / 2 - 10}" stroke="#475569" stroke-width="1.5"/>`;
      svg += `<line x1="${cx}" y1="${cy + RES_H / 2 + 10}" x2="${cx}" y2="${BOT_Y}" stroke="#475569" stroke-width="1.5"/>`;

      // Horizontal connections
      if (i < n - 1) {
        const nx = startX + (i + 1) * spacing;
        const isNextParallel = ops[i] === '||';
        if (!isNextParallel) {
          // Series: connect at bottom
          svg += `<line x1="${cx}" y1="${BOT_Y}" x2="${nx}" y2="${BOT_Y}" stroke="#475569" stroke-width="1.5"/>`;
        } else {
          // Parallel: connect at top
          svg += `<line x1="${cx}" y1="${WIRE_Y}" x2="${nx}" y2="${WIRE_Y}" stroke="#475569" stroke-width="1.5"/>`;
        }
      }

      // Op label between resistors
      if (i > 0) {
        const px = startX + (i - 0.5) * spacing;
        const op = ops[i - 1] === '+' ? 'SER' : 'PAR';
        const opColor = ops[i - 1] === '+' ? '#22d3ee' : '#f472b6';
        svg += `<text x="${px}" y="${BOT_Y + 16}" text-anchor="middle" fill="${opColor}" font-size="8" font-weight="bold">${op}</text>`;
      }
    }

    // Bottom wire out
    svg += `<line x1="${startX + (n - 1) * spacing}" y1="${BOT_Y}" x2="${W - PAD}" y2="${BOT_Y}" stroke="#475569" stroke-width="1.5"/>`;

    // Dots + labels
    svg += `<circle cx="${PAD}" cy="${WIRE_Y}" r="3" fill="#6366f1"/>`;
    svg += `<circle cx="${W - PAD}" cy="${BOT_Y}" r="3" fill="#6366f1"/>`;
    svg += `<text x="${PAD}" y="${WIRE_Y - 8}" text-anchor="middle" fill="#94a3b8" font-size="8">IN</text>`;
    svg += `<text x="${W - PAD}" y="${BOT_Y + 14}" text-anchor="middle" fill="#94a3b8" font-size="8">OUT</text>`;

    // Total
    svg += `<text x="${W / 2}" y="${H - 5}" text-anchor="middle" fill="#22d3ee" font-size="11" font-weight="bold">Rt = ${fmtOhms(total)}</text>`;
  }

  svg += '</svg>';
  return svg;
}

const PowerTab = () => {
  const [v, setV] = useState(5);
  const [i, setI] = useState(10); const [iu, setIu] = useState('m');
  const [r, setR] = useState(500); const [ru, setRu] = useState('');
  const I = toBase(i, iu), R = toBase(r, ru);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <div className="space-y-5">
        <p className="text-xs font-bold text-ink-muted uppercase tracking-widest">Values</p>
        <div className="grid grid-cols-2 gap-4">
          <Inp label="Voltage" val={v} onChange={setV} />
          <Inp label="Current" val={i} onChange={setI} unit={iu} onUnit={setIu} opts={CUR_UNITS} />
          <Inp label="Resistance" val={r} onChange={setR} unit={ru} onUnit={setRu} opts={RES_UNITS} />
        </div>
      </div>
      <div className="space-y-5">
        <p className="text-xs font-bold text-ink-muted uppercase tracking-widest">Power</p>
        <div className="grid grid-cols-2 gap-3">
          <Badge label="P = V x I" value={fmtPow(v * I)} />
          <Badge label="P = V\u00B2 / R" value={fmtPow(!R ? 0 : v * v / R)} />
          <Badge label="P = I\u00B2 x R" value={fmtPow(I * I * R)} />
        </div>
      </div>
    </div>
  );
};



export default DesignPage;
