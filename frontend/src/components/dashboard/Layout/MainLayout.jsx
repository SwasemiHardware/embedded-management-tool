import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useSetRecoilState, useRecoilValue } from 'recoil';
import { useQueryClient } from '@tanstack/react-query';
import { accessTokenAtom, userAtom } from '../../../state/atoms';
import { useApi } from '../../../hooks/useApi';
import { useTheme } from '../../../state/ThemeContext';
import { Moon, Sun, LayoutDashboard, Package, FileStack, ShoppingBag, Store, Cpu, Search, Command, ExternalLink, Settings, LogOut } from 'lucide-react';
import { useState, useRef, useCallback, useEffect } from 'react';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const NAV_ICONS = {
  '/dashboard': <LayoutDashboard size={14} />,
  '/inventory': <Package size={14} />,
  '/design':   <Cpu size={14} />,
  '/bom':       <FileStack size={14} />,
  '/products':  <ShoppingBag size={14} />,
  '/vendors':   <Store size={14} />,
  '/settings':  <Settings size={14} />,
};

const MainLayout = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { callApi } = useApi();
  const { theme, toggleTheme } = useTheme();

  const setToken = useSetRecoilState(accessTokenAtom);
  const setUser = useSetRecoilState(userAtom);
  const user = useRecoilValue(userAtom);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const searchInputRef = useRef(null);
  const searchDropdownRef = useRef(null);
  const searchTimerRef = useRef(null);

  const fetchSearchData = useCallback(async () => {
    const data = {};
    const keys = [
      { key: ['inventory'], endpoint: '/components/' },
      { key: ['products'], endpoint: '/products/' },
      { key: ['boms'], endpoint: '/boms/' },
      { key: ['vendors'], endpoint: '/vendors/' },
      { key: ['component_types'], endpoint: '/component-types/' },
      { key: ['design-docs'], endpoint: '/altium/list-docs' },
    ];
    for (const { key, endpoint } of keys) {
      let items = queryClient.getQueryData(key);
      if (!items) {
        items = await queryClient.fetchQuery({ queryKey: key, queryFn: () => callApi(endpoint), staleTime: 60000 });
      }
      data[endpoint] = items || [];
    }
    return data;
  }, [queryClient, callApi]);

  const performSearch = useCallback(async (query) => {
    if (!query.trim()) { setSearchResults([]); return; }
    const q = query.toLowerCase();
    try {
      const data = await fetchSearchData();
      const results = [];

      const navItemsMap = [
        { path: '/dashboard', label: 'Overview', group: 'Pages' },
        { path: '/inventory', label: 'Inventory', group: 'Pages' },
        { path: '/inventory/components', label: 'Components', group: 'Pages' },
        { path: '/inventory/types', label: 'Component Types', group: 'Pages' },
        { path: '/inventory/stock-ledger', label: 'Stock Ledger', group: 'Pages' },
        { path: '/design', label: 'Design', group: 'Pages' },
        { path: '/design', label: 'Design - Overview', group: 'Design', tab: 'overview' },
        { path: '/design', label: 'Design - Preview', group: 'Design', tab: 'preview' },
        { path: '/design', label: 'Design - LibMaker', group: 'Design', tab: 'libmaker' },
        { path: '/design', label: 'Design - Circuit Lab', group: 'Design', tab: 'circuitlab' },
        { path: '/bom', label: 'BOM', group: 'Pages' },
        { path: '/products', label: 'Products', group: 'Pages' },
        { path: '/vendors', label: 'Vendors', group: 'Pages' },
        { path: '/settings', label: 'Settings', group: 'Pages' },
      ];
      const pageHits = navItemsMap.filter(item => item.label.toLowerCase().includes(q) || item.path.includes(q));
      pageHits.forEach(item => results.push({ type: 'page', label: item.label, sublabel: item.group === 'Design' ? 'Design Tab' : 'Page', path: item.path, tab: item.tab }));

      (data['/component-types/'] || []).forEach(ct => {
        const typeName = ct.name || '';
        if (typeName.toLowerCase().includes(q)) {
          results.push({ type: 'type', label: typeName, sublabel: `${(ct.field_definitions || []).length} fields`, path: '/inventory/types' });
        }
      });

      (data['/components/'] || []).forEach(c => {
        const name = c.attributes?.['Identifier / Name'] || '';
        const code = c.display_code || '';
        const type = c.type_name || '';
        const vendor = c.preferred_vendor_name || '';
        const pkg = c.attributes?.['Package'] || c.attributes?.['Footprint'] || '';
        const desc = c.attributes?.['Description'] || c.attributes?.['description'] || '';
        let attrText = '';
        if (c.attributes) {
          attrText = Object.entries(c.attributes).map(([k, v]) => `${k} ${v}`).join(' ');
        }
        const searchText = `${name} ${code} ${type} ${vendor} ${pkg} ${desc} ${attrText}`.toLowerCase();
        if (searchText.includes(q)) {
          const matchedAttr = Object.entries(c.attributes || {}).find(([k, v]) =>
            `${k} ${v}`.toLowerCase().includes(q)
          );
          const sublabel = matchedAttr
            ? `${code} · ${matchedAttr[0]}: ${matchedAttr[1]}`
            : `${code} · ${type}`;
          results.push({ type: 'component', label: name || code, sublabel, id: c.id, path: `/inventory/${c.id}` });
        }
      });

      (data['/products/'] || []).forEach(p => {
        const searchText = `${p.name || ''} ${p.description || ''} ${p.attributes?.product_type || ''} ${p.attributes?.work_name || ''}`.toLowerCase();
        if (searchText.includes(q)) {
          results.push({ type: 'product', label: p.name, sublabel: p.description || p.attributes?.product_type || '', id: p.id, path: '/products' });
        }
      });

      (data['/boms/'] || []).forEach(b => {
        const bomText = `${b.name} ${b.version || ''} ${b.product_name || ''}`.toLowerCase();
        if (bomText.includes(q)) {
          results.push({ type: 'bom', label: b.name, sublabel: `v${b.version || '—'} · ${b.product_name || ''}`, id: b.id, path: '/bom' });
        }
      });

      (data['/vendors/'] || []).forEach(v => {
        const searchText = `${v.name || ''} ${v.website || ''} ${v.contact_email || ''}`.toLowerCase();
        if (searchText.includes(q)) {
          results.push({ type: 'vendor', label: v.name, sublabel: v.website || '', id: v.id, path: '/vendors' });
        }
      });

      const docs = data['/altium/list-docs'] || [];
      docs.forEach(d => {
        if ((d.original_name || '').toLowerCase().includes(q)) {
          results.push({ type: 'document', label: d.original_name, sublabel: d.type === 'pcb' ? 'PCB Design' : d.type === 'schematic' ? 'Schematic' : 'Gerber', id: d.id, path: '/design', tab: 'preview' });
        }
      });

      results.sort((a, b) => {
        const aExact = a.label.toLowerCase() === q;
        const bExact = b.label.toLowerCase() === q;
        if (aExact && !bExact) return -1;
        if (!aExact && bExact) return 1;
        const aStart = a.label.toLowerCase().startsWith(q);
        const bStart = b.label.toLowerCase().startsWith(q);
        if (aStart && !bStart) return -1;
        if (!aStart && bStart) return 1;
        return 0;
      });

      setSearchResults(results.slice(0, 30));
      setActiveIndex(-1);
    } catch { setSearchResults([]); }
  }, [fetchSearchData]);

  const debouncedSearch = useCallback((query) => {
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
    searchTimerRef.current = setTimeout(() => performSearch(query), 200);
  }, [performSearch]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    setIsSearchOpen(true);
    debouncedSearch(val);
  };

  const handleSearchKeyDown = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActiveIndex(i => Math.min(i + 1, searchResults.length - 1)); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActiveIndex(i => Math.max(i - 1, 0)); }
    if (e.key === 'Enter') {
      e.preventDefault();
      const idx = activeIndex >= 0 ? activeIndex : 0;
      const r = searchResults[idx];
      if (r) {
        navigate(r.path, r.tab ? { state: { tab: r.tab } } : undefined);
        setIsSearchOpen(false);
        setSearchQuery('');
      }
    }
    if (e.key === 'Escape') { setIsSearchOpen(false); setSearchQuery(''); searchInputRef.current?.blur(); }
  };

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target) &&
          searchInputRef.current && !searchInputRef.current.contains(e.target)) {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

  const navItems = [
    { path: '/dashboard', label: 'Overview' },
    { path: '/inventory', label: 'Inventory' },
    { path: '/design',   label: 'Design' },
    { path: '/bom',      label: 'BOM' },
    { path: '/products', label: 'Products' },
    { path: '/vendors',  label: 'Vendors' },
    { path: '/settings', label: 'Settings' },
  ];

  const handleLogout = async () => {
    try {
      await callApi('/altium/clear-docs', { method: 'DELETE' });
    } catch { /* ignore */ }
    try {
      await callApi('/auth/logout', { method: 'POST' });
    } catch { /* ignore */ }
    setToken(null);
    setUser(null);
    queryClient.clear();
    navigate('/', { replace: true });
  };

  return (
    <div className="h-screen w-full bg-surface-base flex flex-col overflow-hidden font-sans selection:bg-accent/20 selection:text-ink-primary transition-colors duration-300">

      {/* GLASS HEADER */}
      <header className="h-14 md:h-18 flex items-center justify-between px-3 sm:px-6 lg:px-8 glass shrink-0 z-50 border-b border-border relative gap-1 sm:gap-2">
        <div className="flex items-center shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-gradient-to-br from-accent to-indigo-500 flex items-center justify-center text-white font-bold text-[11px] md:text-xs shadow-lg">
              EMT
            </div>
            <span className="hidden sm:inline text-sm md:text-base font-bold text-ink-primary tracking-tight">Embedded Management Tool</span>
          </div>
        </div>

        {/* GLOBAL SEARCH */}
        <div className="relative flex-1 max-w-[140px] sm:max-w-sm lg:max-w-md">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={handleSearchChange}
              onFocus={() => searchQuery.trim() && setIsSearchOpen(true)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search anything…"
              className="w-full bg-surface-base border border-border pl-9 pr-16 py-2 rounded-lg text-xs font-medium text-ink-primary placeholder-ink-muted outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all"
            />
            <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 px-1.5 py-0.5 rounded border border-border bg-surface-raised text-[9px] font-mono text-ink-muted pointer-events-none">
              <Command size={10} /><span>K</span>
            </kbd>
          </div>

          <AnimatePresence>
            {isSearchOpen && searchQuery.trim() && (
              <motion.div
                ref={searchDropdownRef}
                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -4, scale: 0.98 }}
                transition={{ duration: 0.15 }}
                className="absolute top-full mt-1 left-0 right-0 bg-surface-raised border border-border rounded-xl shadow-elevated overflow-hidden z-[100]"
              >
                {searchResults.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-ink-muted">No results found</div>
                ) : (
                  <div className="max-h-80 overflow-y-auto custom-scrollbar divide-y divide-border-light">
                    {searchResults.map((result, idx) => (
                      <button
                        key={`${result.type}-${result.id || result.path}-${result.label}`}
                        onClick={() => { navigate(result.path, result.tab ? { state: { tab: result.tab } } : undefined); setIsSearchOpen(false); setSearchQuery(''); }}
                        onMouseEnter={() => setActiveIndex(idx)}
                        className={`w-full text-left px-4 py-2.5 flex items-center gap-3 transition-colors ${
                          idx === activeIndex ? 'bg-accent/10' : 'hover:bg-overlay/50'
                        }`}
                      >
                        <span className={`shrink-0 flex items-center justify-center w-7 h-7 rounded-md text-[10px] font-bold uppercase ${
                          result.type === 'page' ? 'bg-accent/10 text-accent' :
                          result.type === 'component' ? 'bg-emerald-50 text-emerald-600' :
                          result.type === 'product' ? 'bg-blue-50 text-blue-600' :
                          result.type === 'bom' ? 'bg-amber-50 text-amber-600' :
                          result.type === 'vendor' ? 'bg-purple-50 text-purple-600' :
                          result.type === 'type' ? 'bg-cyan-50 text-cyan-600' :
                          'bg-rose-50 text-rose-600'
                        }`}>
                          {result.type === 'page' ? 'P' :
                           result.type === 'component' ? 'C' :
                           result.type === 'product' ? 'PR' :
                           result.type === 'bom' ? 'B' :
                           result.type === 'vendor' ? 'V' :
                           result.type === 'type' ? 'T' : 'D'}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-ink-primary truncate">{result.label}</div>
                          {result.sublabel && (
                            <div className="text-[10px] text-ink-muted truncate">{result.sublabel}</div>
                          )}
                        </div>
                        <ExternalLink size={12} className="shrink-0 text-ink-muted/50" />
                      </button>
                    ))}
                  </div>
                )}
                <div className="px-4 py-2 border-t border-border bg-overlay/50 flex items-center gap-3 text-[9px] text-ink-muted font-mono">
                  <span><kbd className="px-1 py-0.5 rounded border border-border bg-surface-raised text-[8px]">↑↓</kbd> navigate</span>
                  <span><kbd className="px-1 py-0.5 rounded border border-border bg-surface-raised text-[8px]">⏎</kbd> open</span>
                  <span><kbd className="px-1 py-0.5 rounded border border-border bg-surface-raised text-[8px]">esc</kbd> close</span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-end gap-1 sm:gap-3 shrink-0">
          {/* Theme Toggle */}
          <button
            onClick={toggleTheme}
            className="p-1.5 sm:p-2 rounded-lg text-ink-muted hover:text-ink-primary hover:bg-overlay transition-all duration-200"
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          >
            <motion.div
              key={theme}
              initial={{ rotate: -90, scale: 0.5, opacity: 0 }}
              animate={{ rotate: 0, scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 200, damping: 15 }}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </motion.div>
          </button>

          <div className="hidden sm:flex items-center gap-3 text-right">
            <div className="text-[11px] font-bold text-ink-muted tracking-[0.18em] uppercase">
              <span className="text-ink-primary">{user?.username || 'Unknown'}</span>
            </div>
            <span className="text-border font-light hidden md:inline">|</span>
          </div>
          <button
            onClick={handleLogout}
            className="sm:text-[11px] text-[9px] font-bold uppercase tracking-[0.18em] text-ink-muted hover:text-red-500 transition-colors duration-300 rounded-md px-2 sm:px-3 py-1.5 hover:bg-red-50/50 dark:hover:bg-red-950/30"
          >
            <LogOut size={13} className="sm:hidden" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <motion.main
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, ease: 'easeOut' }}
        className="flex-1 overflow-y-auto custom-scrollbar"
      >
        <div className="max-w-7xl mx-auto py-6 px-4 sm:px-6 lg:px-8 pb-28 md:pb-36">
          <div className="bg-surface-raised rounded-2xl border border-border shadow-panel p-6 md:p-8 transition-colors duration-300">
            <Outlet />
          </div>
        </div>
      </motion.main>

      {/* GLASS FOOTER NAV */}
      <footer className="glass border-t border-border flex items-center px-4 sm:px-6 lg:px-8 py-3 md:py-4 shrink-0 z-50">
        <div className="flex items-center justify-start md:justify-center gap-0.5 md:gap-2 flex-1 overflow-x-auto no-scrollbar">
          {navItems.filter(i => i.path !== '/settings').map((item) => {
            const isActive = location.pathname.startsWith(item.path);
            return (
              <motion.button
                key={item.path}
                whileHover={{ y: -1, scale: 1.02 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18 }}
                onClick={() => navigate(item.path)}
                className={`
                  relative flex items-center gap-1 md:gap-2 py-2.5 px-2.5 md:px-4 text-[10px] md:text-[11px] font-bold uppercase tracking-[0.12em] md:tracking-[0.18em] transition-all duration-300 outline-none rounded-lg shrink-0
                  ${isActive
                    ? 'text-ink-primary bg-overlay'
                    : 'text-ink-muted hover:text-ink-secondary hover:bg-overlay/50'
                  }
                `}
              >
                {NAV_ICONS[item.path]}
                <span className="hidden sm:inline">{item.label}</span>
                {isActive && (
                  <motion.div
                    layoutId="nav-underline"
                    className="absolute bottom-0 left-2 right-2 h-[2px] bg-accent rounded-full"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                  />
                )}
              </motion.button>
            );
          })}
        </div>
        <motion.button
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          onClick={() => navigate('/settings')}
          className={`p-2 rounded-lg transition-all duration-200 ${
            location.pathname === '/settings' ? 'text-accent bg-accent/10' : 'text-ink-muted hover:text-ink-secondary hover:bg-overlay/50'
          }`}
          title="Settings"
        >
          <Settings size={20} />
        </motion.button>
      </footer>

    </div>
  );
};

export default MainLayout;
