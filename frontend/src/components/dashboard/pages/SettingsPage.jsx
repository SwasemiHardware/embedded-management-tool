import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useRecoilValue, useSetRecoilState } from 'recoil';
import { userAtom, accessTokenAtom } from '../../../state/atoms';
import { useTheme } from '../../../state/ThemeContext';
import { useApi } from '../../../hooks/useApi';
import {
  Settings, User, Shield, Moon, Sun, Info, Globe,
  Save, Loader2, CheckCircle2, AlertCircle, Eye, EyeOff,
  UserPlus, Wrench, Mail, Building2, Database,
  ArrowLeft
} from 'lucide-react';
// ======================================================================
//  EMBEDDED WATERMARK — Developed by DIVY MISTRY & AYAZ PATEL
//  Embedded Management Tool. All rights reserved.
// ======================================================================
const _EMBEDDED_WATERMARK = 'Developed by DIVY MISTRY & AYAZ PATEL';

const Section = ({ icon, title, children, className = '' }) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    className={`bg-surface-raised border border-border rounded-xl shadow-panel overflow-hidden ${className}`}
  >
    <div className="px-4 sm:px-6 py-3.5 border-b border-border bg-[var(--color-overlay)] flex items-center gap-3">
      <span className="flex items-center justify-center w-7 h-7 rounded-md bg-accent/10 text-accent shrink-0">{icon}</span>
      <h2 className="text-[11px] font-bold text-ink-primary uppercase tracking-widest">{title}</h2>
    </div>
    <div className="p-4 sm:p-6">{children}</div>
  </motion.div>
);


const PwInput = ({ label, value, onChange, field, showPw, setShowPw }) => (
  <div>
    <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">{label}</label>
    <div className="relative mt-1.5">
      <input
        type={showPw[field] ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        className="w-full px-3 py-2.5 pr-10 rounded-lg border border-border bg-overlay text-xs font-medium text-ink-primary placeholder-ink-muted/50 outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all"
      />
      <button
        type="button"
        onClick={() => setShowPw(s => ({ ...s, [field]: !s[field] }))}
        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary transition-colors"
      >
        {showPw[field] ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </div>
  </div>
);


const SettingsPage = () => {
  const user = useRecoilValue(userAtom);
  const setUser = useSetRecoilState(userAtom);
  const setToken = useSetRecoilState(accessTokenAtom);
  const { theme, toggleTheme } = useTheme();
  const { callApi } = useApi();

  const isAdmin = user?.role === 'super_admin' || user?.role === 'admin';

  // ----- Account state -----
  const [username, setUsername] = useState(user?.username || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState({ current: false, new: false, confirm: false });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);
  const [changed, setChanged] = useState(false);

  // ----- Create user state -----
  const [newUsername, setNewUsername] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState('user');
  const [newUserShowPw, setNewUserShowPw] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState(null);
  const [createSuccess, setCreateSuccess] = useState(null);

  // ----- System config state -----
  const [config, setConfig] = useState(null);
  const [configDirty, setConfigDirty] = useState({});
  const [configSaving, setConfigSaving] = useState(false);
  const [configError, setConfigError] = useState(null);
  const [configSuccess, setConfigSuccess] = useState(null);

  const configLabels = {
    app_name: { label: 'App Name', icon: <Database size={14} /> },
    company_name: { label: 'Company Name', icon: <Building2 size={14} /> },
    support_email: { label: 'Support Email', icon: <Mail size={14} /> },
  };

  // Load config on mount (all users — non-admin can only view)
  useEffect(() => {
    callApi('/api/settings').then(res => {
      setConfig(res.config);
      if (isAdmin) {
        const dirty = {};
        Object.keys(res.config).forEach(k => { dirty[k] = false; });
        setConfigDirty(dirty);
      }
    }).catch(() => {});
  }, [isAdmin]);

  // ----- Account handlers -----
  const hasChanges = username !== user?.username || newPassword;

  const handleSave = async () => {
    setError(null); setSuccess(null);
    if (!currentPassword) { setError('Enter your current password to save changes'); return; }
    if (newPassword && newPassword !== confirmPassword) { setError('New passwords do not match'); return; }
    if (newPassword && newPassword.length < 4) { setError('Password must be at least 4 characters'); return; }
    setSaving(true);
    try {
      const data = { current_password: currentPassword };
      if (username !== user?.username) data.new_username = username;
      if (newPassword) data.new_password = newPassword;
      const result = await callApi('/auth/me', { method: 'PUT', body: JSON.stringify(data) });
      setUser(result.user);
      setToken(result.access_token);
      setSuccess('Account updated');
      setChanged(true);
      setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      setTimeout(() => setChanged(false), 3000);
    } catch (err) {
      setError(err.message || 'Failed to update account');
    } finally {
      setSaving(false);
    }
  };

  // ----- Create user handler -----
  const handleCreateUser = async () => {
    setCreateError(null); setCreateSuccess(null);
    if (!newUsername.trim()) { setCreateError('Username is required'); return; }
    if (!newUserPassword || newUserPassword.length < 4) { setCreateError('Password must be at least 4 characters'); return; }
    setCreating(true);
    try {
      const result = await callApi('/api/settings/create-user', {
        method: 'POST',
        body: JSON.stringify({ username: newUsername.trim(), password: newUserPassword, role: newUserRole }),
      });
      setCreateSuccess(`User "${result.user.username}" created with role "${result.user.role}"`);
      setNewUsername(''); setNewUserPassword(''); setNewUserRole('user');
    } catch (err) {
      setCreateError(err.message || 'Failed to create user');
    } finally {
      setCreating(false);
    }
  };

  // ----- Config handler -----
  const handleConfigChange = (key, value) => {
    setConfig(prev => ({ ...prev, [key]: { ...prev[key], value } }));
    setConfigDirty(prev => ({ ...prev, [key]: prev[key] !== undefined }));
    setConfigSuccess(null); setConfigError(null);
  };

  const handleSaveConfig = async () => {
    setConfigError(null); setConfigSuccess(null);
    const updated = {};
    Object.keys(configDirty).forEach(k => {
      if (configDirty[k]) updated[k] = config[k].value;
    });
    if (!Object.keys(updated).length) return;
    setConfigSaving(true);
    try {
      const result = await callApi('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({ config: updated }),
      });
      setConfig(result.config);
      const dirty = {};
      Object.keys(result.config).forEach(k => { dirty[k] = false; });
      setConfigDirty(dirty);
      setConfigSuccess('System settings saved');
    } catch (err) {
      setConfigError(err.message || 'Failed to save settings');
    } finally {
      setConfigSaving(false);
    }
  };

  const anyDirty = Object.values(configDirty).some(Boolean);

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-4 mb-1">
        <div className="flex items-center justify-center w-11 h-11 rounded-xl bg-accent/10 shadow-[inset_0_0_0_1px_rgba(var(--color-accent),0.1)]">
          <Settings size={20} className="text-accent" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-ink-primary tracking-tight">Settings</h1>
          <p className="text-xs text-ink-muted">Manage your account and system preferences</p>
        </div>
      </motion.div>

      {/* ─── ACCOUNT ─── */}
      <Section icon={<User size={15} />} title="Account">
        <div className="space-y-5">
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Username</label>
            <input
              type="text" value={username}
              onChange={e => { setUsername(e.target.value); setChanged(false); }}
              className="w-full mt-1.5 px-3 py-2.5 rounded-lg border border-border bg-overlay text-sm font-semibold text-ink-primary outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all"
            />
          </div>

          <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-overlay border border-border-light">
            <Shield size={14} className="text-accent shrink-0" />
            <span className="text-xs font-medium text-ink-muted">Role</span>
            <span className="ml-auto text-[10px] font-bold text-ink-primary font-mono uppercase bg-surface-raised border border-border px-2.5 py-1 rounded-md shadow-sm">
              {user?.role || '—'}
            </span>
          </div>

          <div className="border-t border-border pt-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-1 h-1 rounded-full bg-ink-muted/30" />
              <span className="text-[10px] font-bold uppercase tracking-widest text-ink-muted">Change Password</span>
              {!newPassword && <span className="text-[9px] text-ink-muted/40 italic">— leave blank to keep current</span>}
            </div>
            <div className="bg-overlay border border-border-light rounded-lg p-4 space-y-3.5">
              <PwInput label="Current Password" value={currentPassword} onChange={e => { setCurrentPassword(e.target.value); setChanged(false); }} field="current" showPw={showPw} setShowPw={setShowPw} />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <PwInput label="New Password" value={newPassword} onChange={e => { setNewPassword(e.target.value); setChanged(false); }} field="new" showPw={showPw} setShowPw={setShowPw} />
                <PwInput label="Confirm New" value={confirmPassword} onChange={e => { setConfirmPassword(e.target.value); setChanged(false); }} field="confirm" showPw={showPw} setShowPw={setShowPw} />
              </div>
            </div>
          </div>

          <AnimatePresence>
            {(error || success || changed) && (
              <motion.div
                initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                className={`flex items-center gap-2.5 px-4 py-3 rounded-lg text-xs font-medium border shadow-sm ${
                  error ? 'bg-red-50/80 text-red-600 border-red-200' :
                  'bg-emerald-50/80 text-emerald-600 border-emerald-200'
                }`}
              >
                {error ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="shrink-0" />}
                <span>{error || (changed && 'Account updated successfully')}</span>
              </motion.div>
            )}
          </AnimatePresence>

          {hasChanges && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button onClick={handleSave} disabled={saving || !currentPassword}
                className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-white text-[10px] font-bold uppercase tracking-wider shadow-lg hover:bg-accent/90 active:scale-[0.97] transition-all disabled:opacity-40 disabled:shadow-none">
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
              <button onClick={() => { setUsername(user?.username || ''); setCurrentPassword(''); setNewPassword(''); setConfirmPassword(''); setError(null); }}
                className="flex items-center justify-center px-4 py-2.5 rounded-lg border border-border text-ink-muted text-[10px] font-bold uppercase tracking-wider hover:bg-overlay active:scale-[0.97] transition-all">
                Reset
              </button>
            </motion.div>
          )}
        </div>
      </Section>

      {/* ─── CREATE ACCOUNT (Admin only) ─── */}
      {isAdmin && (
        <Section icon={<UserPlus size={15} />} title="Create Account">
          <div className="space-y-4">
            <div>
              <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Username</label>
              <input type="text" value={newUsername} onChange={e => { setNewUsername(e.target.value); setCreateError(null); setCreateSuccess(null); }}
                placeholder="e.g. jdoe"
                className="w-full mt-1.5 px-3 py-2.5 rounded-lg border border-border bg-overlay text-sm font-medium text-ink-primary placeholder-ink-muted/40 outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Password</label>
                <div className="relative mt-1.5">
                  <input type={newUserShowPw ? 'text' : 'password'} value={newUserPassword} onChange={e => setNewUserPassword(e.target.value)}
                    className="w-full px-3 py-2.5 pr-10 rounded-lg border border-border bg-overlay text-sm font-medium text-ink-primary placeholder-ink-muted/40 outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all" />
                  <button type="button" onClick={() => setNewUserShowPw(s => !s)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink-primary transition-colors">
                    {newUserShowPw ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Role</label>
                <select value={newUserRole} onChange={e => setNewUserRole(e.target.value)}
                  className="w-full mt-1.5 px-3 py-2.5 rounded-lg border border-border bg-overlay text-sm font-medium text-ink-primary outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all appearance-none">
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                  <option value="manager">Manager</option>
                  <option value="viewer">Viewer</option>

                </select>
              </div>
            </div>

            <AnimatePresence>
              {(createError || createSuccess) && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  className={`flex items-center gap-2.5 px-4 py-3 rounded-lg text-xs font-medium border shadow-sm ${
                    createError ? 'bg-red-50/80 text-red-600 border-red-200' : 'bg-emerald-50/80 text-emerald-600 border-emerald-200'
                  }`}>
                  {createError ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="shrink-0" />}
                  <span>{createError || createSuccess}</span>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button onClick={handleCreateUser} disabled={creating}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-white text-[10px] font-bold uppercase tracking-wider shadow-lg hover:bg-accent/90 active:scale-[0.97] transition-all disabled:opacity-40 disabled:shadow-none">
              {creating ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
              {creating ? 'Creating…' : 'Create Account'}
            </motion.button>
          </div>
        </Section>
      )}

      {/* ─── SYSTEM CONFIG (Admin only) ─── */}
      {isAdmin && config && (
        <Section icon={<Wrench size={15} />} title="System Configuration">
          <div className="space-y-4">
            {Object.entries(configLabels).map(([key, meta]) => (
              <div key={key}>
                <label className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-ink-muted">
                  {meta.icon}
                  {meta.label}
                </label>
                <div className="flex flex-col sm:flex-row gap-2 mt-1.5">
                  <input type="text" value={config[key]?.value || ''} onChange={e => handleConfigChange(key, e.target.value)}
                    className="w-full sm:flex-1 px-3 py-2.5 rounded-lg border border-border bg-overlay text-sm font-medium text-ink-primary placeholder-ink-muted/40 outline-none focus:border-accent/50 focus:ring-1 focus:ring-accent/20 transition-all" />
                </div>
              </div>
            ))}

            <AnimatePresence>
              {(configError || configSuccess) && (
                <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  className={`flex items-center gap-2.5 px-4 py-3 rounded-lg text-xs font-medium border shadow-sm ${
                    configError ? 'bg-red-50/80 text-red-600 border-red-200' : 'bg-emerald-50/80 text-emerald-600 border-emerald-200'
                  }`}>
                  {configError ? <AlertCircle size={14} className="shrink-0" /> : <CheckCircle2 size={14} className="shrink-0" />}
                  <span>{configError || configSuccess}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {anyDirty && (
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
                <button onClick={handleSaveConfig} disabled={configSaving}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-accent text-white text-[10px] font-bold uppercase tracking-wider shadow-lg hover:bg-accent/90 active:scale-[0.97] transition-all disabled:opacity-40 disabled:shadow-none">
                  {configSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                  {configSaving ? 'Saving…' : 'Save Config'}
                </button>
              </motion.div>
            )}
          </div>
        </Section>
      )}

      {/* ─── APPEARANCE ─── */}
      <Section icon={theme === 'dark' ? <Moon size={15} /> : <Sun size={15} />} title="Appearance">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-ink-primary">{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</p>
            <p className="text-xs text-ink-muted/70">Switch between light and dark color schemes</p>
          </div>
          <button onClick={toggleTheme}
            className={`relative w-14 h-7 rounded-full transition-colors duration-300 shadow-inner ${theme === 'dark' ? 'bg-accent' : 'bg-border'}`}>
            <motion.div animate={{ x: theme === 'dark' ? 28 : 2 }}
              transition={{ type: 'spring', stiffness: 500, damping: 30 }}
              className="absolute top-1 w-5 h-5 rounded-full bg-white shadow-md flex items-center justify-center">
              {theme === 'dark' ? <Moon size={9} className="text-accent" /> : <Sun size={9} className="text-amber-500" />}
            </motion.div>
          </button>
        </div>
      </Section>

      {/* ─── ABOUT ─── */}
      <Section icon={<Info size={15} />} title="About">
        <div className="space-y-2">
          {[
            ['Application', config?.app_name?.value || 'Embedded Management Tool'],
            ['Version', '1.0.0'],
            ['Backend', 'localhost:8000'],
            ['Company', config?.company_name?.value || '—'],
            ['Support Email', config?.support_email?.value || '—'],
            ['User', user?.username || '—'],
          ].map(([label, value], i) => (
            <div key={label}
              className={`flex items-center justify-between px-4 py-3 rounded-lg ${i % 2 === 0 ? 'bg-overlay' : 'bg-surface-raised'} border border-border-light`}>
              <span className="text-xs font-medium text-ink-muted">{label}</span>
              <span className="text-xs font-bold font-mono text-ink-primary">
                {value}
              </span>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
};

export default SettingsPage;
