'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Lock,
  KeyRound,
  Plus,
  Search,
  Eye,
  EyeOff,
  Copy,
  Check,
  Edit2,
  Trash2,
  ExternalLink,
  Clock,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  User,
  LogOut,
  X,
  RefreshCw,
} from 'lucide-react';

interface VaultMember {
  id: string;
  display_name: string;
}

interface VaultEntry {
  id: number;
  name: string;
  category: string;
  account_identifier: string;
  password: string;
  url: string;
  notes: string;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
}

const DEFAULT_CATEGORIES = [
  'Email & Workspace',
  'Cloud & Hosting',
  'Database',
  'Social & Marketing',
  'Finance & Billing',
  'API & Keys',
  'Other',
];

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://kavon-api:8100';
};

const getVaultCsrfToken = (): string => {
  if (typeof document === 'undefined') return '';
  const cookies = document.cookie.split('; ');
  for (const name of ['__Host-kavon_vault_csrf', 'kavon_vault_csrf']) {
    const match = cookies.find((c) => c.startsWith(`${name}=`));
    if (match) return decodeURIComponent(match.split('=').slice(1).join('='));
  }
  return '';
};

const vaultFetch = (path: string, init: RequestInit = {}) => {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const csrf = getVaultCsrfToken();
    if (csrf) headers.set('X-CSRF-Token', csrf);
  }
  return fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
};

const formatCountdown = (totalSeconds: number) => {
  const s = Math.max(0, totalSeconds);
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const formatDate = (iso: string) => {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

const generateStrongPassword = (length = 20): string => {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_';
  const buf = new Uint32Array(length);
  crypto.getRandomValues(buf);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[buf[i] % alphabet.length];
  }
  return out;
};

export default function VaultPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [member, setMember] = useState<VaultMember | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [activeMembersCount, setActiveMembersCount] = useState(1);
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES);
  const [entries, setEntries] = useState<VaultEntry[]>([]);

  // Unlock gate state
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Filter & UI state
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add / Edit Modal state
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [editingEntry, setEditingEntry] = useState<VaultEntry | null>(null);
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState('Email & Workspace');
  const [formAccount, setFormAccount] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [formUrl, setFormUrl] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  // Delete confirmation modal
  const [confirmDeleteEntry, setConfirmDeleteEntry] = useState<VaultEntry | null>(null);

  const showBanner = (text: string, type: 'success' | 'error' = 'success') => {
    setBanner({ text, type });
    setTimeout(() => setBanner(null), 4000);
  };

  const loadVaultEntries = async (silentUnauthorized = false) => {
    try {
      const res = await vaultFetch('/api/vault/entries');
      if (res.ok) {
        const data = await res.json();
        setMember(data.member);
        setSecondsRemaining(data.seconds_remaining || 0);
        setActiveMembersCount(data.active_members_count || 1);
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          setCategories(data.categories);
        }
        setEntries(data.entries || []);
        return true;
      }
      if (res.status === 401) {
        if (!silentUnauthorized && member) {
          const data = await res.json().catch(() => ({}));
          setUnlockError(data.detail || 'The hourly access code rotated. Enter the new code to unlock.');
        }
        setMember(null);
        setEntries([]);
        setRevealedIds({});
      }
    } catch {}
    return false;
  };

  useEffect(() => {
    const init = async () => {
      await loadVaultEntries(true);
      setCheckingSession(false);
    };
    init();
  }, []);

  // Poll every 15s for team updates + 1s local countdown
  useEffect(() => {
    if (!member) return;
    const poll = setInterval(() => {
      loadVaultEntries(false);
    }, 15000);
    const tick = setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          loadVaultEntries(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [member?.id]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError('');
    setUnlocking(true);
    try {
      const res = await vaultFetch('/api/vault/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: displayNameInput.trim(),
          passcode: passcodeInput.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.member) {
        setPasscodeInput('');
        setMember(data.member);
        setSecondsRemaining(data.seconds_remaining || 0);
        await loadVaultEntries(true);
      } else {
        setUnlockError(data.detail || 'Invalid or expired hourly access code.');
      }
    } catch {
      setUnlockError('Could not reach the vault server.');
    } finally {
      setUnlocking(false);
    }
  };

  const handleLock = async () => {
    try {
      await vaultFetch('/api/vault/lock', { method: 'POST' });
    } catch {}
    setMember(null);
    setEntries([]);
    setRevealedIds({});
    window.location.href = '/vault';
  };

  const openAddModal = () => {
    setEditingEntry(null);
    setFormName('');
    setFormCategory('Email & Workspace');
    setFormAccount('');
    setFormPassword('');
    setShowFormPassword(false);
    setFormUrl('');
    setFormNotes('');
    setFormError('');
    setShowEntryModal(true);
  };

  const openEditModal = (entry: VaultEntry) => {
    setEditingEntry(entry);
    setFormName(entry.name);
    setFormCategory(entry.category || 'Other');
    setFormAccount(entry.account_identifier);
    setFormPassword(entry.password);
    setShowFormPassword(false);
    setFormUrl(entry.url || '');
    setFormNotes(entry.notes || '');
    setFormError('');
    setShowEntryModal(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSavingEntry(true);
    try {
      const path = editingEntry ? `/api/vault/entries/${editingEntry.id}` : '/api/vault/entries';
      const method = editingEntry ? 'PUT' : 'POST';
      const res = await vaultFetch(path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: formName.trim(),
          category: formCategory,
          account_identifier: formAccount.trim(),
          password: formPassword,
          url: formUrl.trim(),
          notes: formNotes.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setShowEntryModal(false);
        showBanner(editingEntry ? `Updated "${formName.trim()}".` : `Saved "${formName.trim()}" to encrypted vault.`);
        await loadVaultEntries(false);
      } else if (res.status === 401) {
        setShowEntryModal(false);
        setMember(null);
        setUnlockError(data.detail || 'Hourly code rotated — please unlock again.');
      } else {
        setFormError(data.detail || 'Failed to save credential.');
      }
    } catch {
      setFormError('Could not reach the vault server.');
    } finally {
      setSavingEntry(false);
    }
  };

  const handleDeleteEntry = async (entry: VaultEntry) => {
    try {
      const res = await vaultFetch(`/api/vault/entries/${entry.id}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeleteEntry(null);
        showBanner(`Deleted "${entry.name}".`);
        await loadVaultEntries(false);
      } else {
        showBanner('Failed to delete credential.', 'error');
      }
    } catch {
      showBanner('Failed to delete credential.', 'error');
    }
  };

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      showBanner('Could not copy to clipboard.', 'error');
    }
  };

  const filteredEntries = entries.filter((e) => {
    const matchesCat = categoryFilter === 'All' || e.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      e.name.toLowerCase().includes(q) ||
      e.account_identifier.toLowerCase().includes(q) ||
      e.category.toLowerCase().includes(q) ||
      (e.url || '').toLowerCase().includes(q) ||
      (e.notes || '').toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const inputClass =
    'w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25';

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] flex items-center justify-center text-sm text-[#6c757d]">
        Loading Team Password Vault...
      </div>
    );
  }

  // --- HOURLY PASSCODE UNLOCK GATE ---
  if (!member) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] text-[#212529] flex flex-col">
        <nav className="bg-[#212529] text-white border-b border-[#343a40]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link href="/" className="text-sm text-white/80 hover:text-white inline-flex items-center gap-1.5">
                <ArrowLeft className="w-4 h-4" /> Portfolio
              </Link>
              <span className="text-white/30">|</span>
              <span className="text-base font-semibold text-white inline-flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0dcaf0]" />
                Team Password Vault
              </span>
            </div>
            <Link href="/admin" className="text-xs text-white/80 hover:text-white">
              Admin Portal &rarr;
            </Link>
          </div>
        </nav>

        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#0d6efd]" />
              <h1 className="text-base font-semibold text-[#212529]">Unlock Team Password Vault</h1>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-[#6c757d]">
                Enter your name and the current hourly access code from the Admin Portal to view, store, and manage shared company credentials.
              </p>

              {unlockError && (
                <div className="rounded border border-[#f5c2c7] bg-[#f8d7da] text-[#842029] px-3.5 py-2.5 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{unlockError}</span>
                </div>
              )}

              <form onSubmit={handleUnlock} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Your Name *</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6c757d] absolute left-3 top-2" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={40}
                      value={displayNameInput}
                      onChange={(e) => setDisplayNameInput(e.target.value)}
                      placeholder="e.g. Jordan (DevOps)"
                      className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Hourly Access Code *</label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#6c757d] absolute left-3 top-2" />
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      spellCheck={false}
                      value={passcodeInput}
                      onChange={(e) => setPasscodeInput(e.target.value.toUpperCase())}
                      placeholder="XXXX-XXXX-XXXX-XXXX"
                      className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm font-mono uppercase tracking-wider text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                    />
                  </div>
                  <p className="text-[11px] text-[#6c757d] mt-1">
                    Access codes rotate automatically at the top of every hour.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={unlocking}
                  className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-60 text-white text-sm font-medium rounded cursor-pointer"
                >
                  {unlocking ? 'Verifying Code...' : 'Unlock Vault'}
                </button>
              </form>

              <div className="rounded border border-[#dee2e6] bg-[#f8f9fa] p-3 text-xs text-[#495057] space-y-1">
                <div className="font-semibold text-[#212529] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#198754]" /> Encrypted at Rest (AES-256-GCM)
                </div>
                <p>
                  Every stored email, password, and note is encrypted with a unique random nonce using AES-256-GCM before being saved on your Pi.
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- UNLOCKED VAULT WORKSPACE ---
  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529] pb-14">
      <nav className="sticky top-0 z-40 bg-[#212529] text-white border-b border-[#343a40]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-sm text-white/80 hover:text-white inline-flex items-center gap-1.5">
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Portfolio</span>
            </Link>
            <span className="text-white/30">|</span>
            <span className="text-base font-semibold text-white inline-flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0dcaf0]" />
              Team Password Vault
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono bg-[#343a40] text-white border border-white/15">
              <Clock className="w-3.5 h-3.5 text-[#ffc107]" />
              Rotates in {formatCountdown(secondsRemaining)}
            </span>
            <span className="text-xs text-white/80 hidden md:inline">{member.display_name}</span>
            <button
              type="button"
              onClick={openAddModal}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Credential
            </button>
            <button
              type="button"
              onClick={handleLock}
              className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#dc3545] hover:bg-[#bb2d3b] rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock Vault
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {banner && (
          <div
            className={`rounded border px-4 py-2.5 text-sm flex items-center justify-between gap-2 ${
              banner.type === 'success'
                ? 'bg-[#d1e7dd] border-[#badbcc] text-[#0f5132]'
                : 'bg-[#f8d7da] border-[#f5c2c7] text-[#842029]'
            }`}
          >
            <div className="flex items-center gap-2">
              {banner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
            <button type="button" onClick={() => setBanner(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Summary & Search Toolbar */}
        <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 flex-1">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="w-4 h-4 text-[#6c757d] absolute left-3 top-2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search accounts, emails, or notes..."
                className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
              />
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
            >
              <option value="All">All Categories ({entries.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#6c757d]">
            <span className="inline-flex items-center gap-1 text-[#198754] font-medium">
              <ShieldCheck className="w-4 h-4" /> AES-256-GCM Encrypted
            </span>
            <span>&middot;</span>
            <span>
              <strong>{activeMembersCount}</strong> active session{activeMembersCount === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => loadVaultEntries(false)}
              className="px-2.5 py-1 bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        </div>

        {/* Stored Credentials List */}
        {filteredEntries.length === 0 ? (
          <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs p-10 text-center space-y-3">
            <KeyRound className="w-8 h-8 text-[#adb5bd] mx-auto" />
            <div className="text-base font-semibold text-[#212529]">
              {entries.length === 0 ? 'No credentials stored yet' : 'No matching credentials found'}
            </div>
            <p className="text-sm text-[#6c757d] max-w-md mx-auto">
              {entries.length === 0
                ? 'Store your first company account (e.g. Google Account, Cloud Console, or Database login) — all passwords are encrypted with AES-256-GCM.'
                : 'Try adjusting your search filter or category.'}
            </p>
            {entries.length === 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="px-4 py-2 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-sm font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Add First Credential
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filteredEntries.map((entry) => {
              const isRevealed = !!revealedIds[entry.id];
              return (
                <div
                  key={entry.id}
                  className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden flex flex-col"
                >
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm font-semibold text-[#212529] truncate">{entry.name}</h3>
                        <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-[#e9ecef] text-[#495057]">
                          {entry.category}
                        </span>
                      </div>
                      {entry.url && (
                        <a
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[#0d6efd] hover:underline inline-flex items-center gap-1 mt-0.5"
                        >
                          {entry.url} <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(entry)}
                        className="p-1.5 text-[#0d6efd] hover:bg-[#e9ecef] rounded cursor-pointer"
                        title="Edit credential"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteEntry(entry)}
                        className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                        title="Delete credential"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="p-4 space-y-3 flex-1">
                    {/* Email / Username */}
                    <div>
                      <div className="text-[11px] font-semibold uppercase text-[#6c757d] mb-1">
                        Email / Username
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-2.5 py-1.5 bg-[#f8f9fa] border border-[#dee2e6] rounded text-xs font-mono text-[#212529] truncate">
                          {entry.account_identifier}
                        </code>
                        <button
                          type="button"
                          onClick={() => handleCopy(`acct-${entry.id}`, entry.account_identifier)}
                          className="px-2.5 py-1.5 text-xs bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {copiedKey === `acct-${entry.id}` ? (
                            <Check className="w-3.5 h-3.5 text-[#198754]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedKey === `acct-${entry.id}` ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    {/* Password */}
                    <div>
                      <div className="text-[11px] font-semibold uppercase text-[#6c757d] mb-1">Password</div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-2.5 py-1.5 bg-[#fff3cd]/50 border border-[#ffecb5] rounded text-xs font-mono text-[#212529] truncate">
                          {isRevealed ? entry.password : '••••••••••••••••••••'}
                        </code>
                        <button
                          type="button"
                          onClick={() =>
                            setRevealedIds((prev) => ({ ...prev, [entry.id]: !prev[entry.id] }))
                          }
                          className="px-2.5 py-1.5 text-xs bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {isRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {isRevealed ? 'Hide' : 'Reveal'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopy(`pw-${entry.id}`, entry.password)}
                          className="px-2.5 py-1.5 text-xs bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {copiedKey === `pw-${entry.id}` ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedKey === `pw-${entry.id}` ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>

                    {/* Optional Encrypted Notes */}
                    {entry.notes && (
                      <div>
                        <div className="text-[11px] font-semibold uppercase text-[#6c757d] mb-1">Notes</div>
                        <div className="px-2.5 py-2 bg-[#f8f9fa] border border-[#dee2e6] rounded text-xs text-[#495057] whitespace-pre-wrap">
                          {entry.notes}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="px-4 py-2 bg-[#f8f9fa] border-t border-[#dee2e6] text-[11px] text-[#6c757d] flex items-center justify-between gap-2">
                    <span>
                      Updated by <strong>{entry.updated_by || entry.created_by}</strong>
                    </span>
                    <span>{formatDate(entry.updated_at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Add / Edit Credential Modal */}
      {showEntryModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#212529] flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0d6efd]" />
                {editingEntry ? `Edit Credential: ${editingEntry.name}` : 'Store New Account Credential'}
              </h2>
              <button
                type="button"
                onClick={() => setShowEntryModal(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEntry} className="p-5 space-y-3.5">
              {formError && (
                <div className="rounded border border-[#f5c2c7] bg-[#f8d7da] text-[#842029] px-3 py-2 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Account Name *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Google Account"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Category</label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className={inputClass}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Email / Username *</label>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={formAccount}
                  onChange={(e) => setFormAccount(e.target.value)}
                  placeholder="e.g. team@company.com"
                  className={inputClass}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-[#495057]">Password *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setFormPassword(generateStrongPassword(20));
                      setShowFormPassword(true);
                    }}
                    className="text-xs text-[#0d6efd] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Generate Strong Password
                  </button>
                </div>
                <div className="flex gap-2">
                  <input
                    type={showFormPassword ? 'text' : 'password'}
                    required
                    maxLength={1000}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Enter or generate password"
                    className={`${inputClass} font-mono`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowFormPassword((v) => !v)}
                    className="px-2.5 py-1.5 text-xs bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] rounded cursor-pointer"
                  >
                    {showFormPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Login URL (optional)</label>
                <input
                  type="url"
                  maxLength={500}
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://accounts.google.com"
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Notes (optional, encrypted)</label>
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Workspace role, 2FA device owner, recovery hints..."
                  className={inputClass}
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setShowEntryModal(false)}
                  className="px-3.5 py-1.5 text-xs font-medium bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEntry}
                  className="px-4 py-1.5 text-xs font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-60 text-white rounded cursor-pointer"
                >
                  {savingEntry ? 'Encrypting & Saving...' : editingEntry ? 'Save Changes' : 'Save Credential'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteEntry && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#212529]">Delete Credential?</h3>
              <button
                type="button"
                onClick={() => setConfirmDeleteEntry(null)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-sm text-[#495057]">
              Permanently delete <strong>{confirmDeleteEntry.name}</strong> from the team password vault?
            </div>
            <div className="px-4 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteEntry(null)}
                className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeleteEntry(confirmDeleteEntry)}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#dc3545] hover:bg-[#bb2d3b] text-white rounded cursor-pointer"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
