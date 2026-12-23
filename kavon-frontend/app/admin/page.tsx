'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Lock,
  User,
  LogOut,
  PlusCircle,
  Edit2,
  Trash2,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Save,
  X,
  Database,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  RefreshCw,
  Clock
} from 'lucide-react';

interface Project {
  id: number;
  title: string;
  description: string;
  image_url: string;
  project_url: string;
}

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://kavon-api:8100';
};

const getCsrfToken = (): string => {
  if (typeof document === 'undefined') return '';
  const cookies = document.cookie.split('; ');
  for (const name of ['__Host-kavon_csrf', 'kavon_csrf']) {
    const match = cookies.find((c) => c.startsWith(`${name}=`));
    if (match) return decodeURIComponent(match.split('=').slice(1).join('='));
  }
  return '';
};

const authFetch = (url: string, init: RequestInit = {}) => {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const csrf = getCsrfToken();
    if (csrf) headers.set('X-CSRF-Token', csrf);
  }
  return fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });
};

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);

  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Form state for creating a new project
  const [newProject, setNewProject] = useState({
    title: '',
    description: '',
    image_url: '',
    project_url: ''
  });

  // State for project being edited
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  // Team Secret Chat — Hourly Rotating Passcode State
  const [vaultStatus, setVaultStatus] = useState<{
    passcode: string;
    seconds_remaining: number;
    active_members_count: number;
    active_members: string[];
    active_messages_count: number;
  } | null>(null);
  const [showVaultPasscode, setShowVaultPasscode] = useState(false);
  const [copiedVaultCode, setCopiedVaultCode] = useState(false);
  const [rotatingVault, setRotatingVault] = useState(false);
  const [confirmClearVault, setConfirmClearVault] = useState(false);

  const fetchVaultStatus = async () => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/vault-chat/admin/status`);
      if (res.ok) {
        const data = await res.json();
        setVaultStatus(data);
      }
    } catch {}
  };

  const handleRotateVaultPasscode = async () => {
    setRotatingVault(true);
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/vault-chat/admin/rotate`, { method: 'POST' });
      if (res.ok) {
        await fetchVaultStatus();
        showStatus('Rotated hourly room passcode and reset active room sessions.');
      } else {
        showStatus('Failed to rotate room passcode.', 'error');
      }
    } catch {
      showStatus('Error rotating room passcode.', 'error');
    } finally {
      setRotatingVault(false);
    }
  };

  const handleClearVaultMessages = async () => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/vault-chat/admin/clear`, { method: 'POST' });
      if (res.ok) {
        setConfirmClearVault(false);
        await fetchVaultStatus();
        showStatus('Wiped all ephemeral messages from room RAM.');
      } else {
        showStatus('Failed to clear room messages.', 'error');
      }
    } catch {
      showStatus('Error clearing room messages.', 'error');
    }
  };

  const handleCopyVaultCode = async () => {
    if (!vaultStatus?.passcode) return;
    try {
      await navigator.clipboard.writeText(vaultStatus.passcode);
      setCopiedVaultCode(true);
      setTimeout(() => setCopiedVaultCode(false), 2000);
    } catch {
      showStatus('Could not copy passcode to clipboard.', 'error');
    }
  };

  useEffect(() => {
    const checkSession = async () => {
      try {
        const res = await authFetch(`${getApiBaseUrl()}/api/auth/me`);
        if (res.ok) {
          setIsAuthenticated(true);
          fetchProjects();
          fetchVaultStatus();
        }
      } catch {
        // Not authenticated
      }
    };
    checkSession();
  }, []);

  // Tick hourly passcode countdown and refresh at hour boundary
  useEffect(() => {
    if (!isAuthenticated) return;
    const tick = setInterval(() => {
      setVaultStatus((prev) => {
        if (!prev) return prev;
        if (prev.seconds_remaining <= 1) {
          fetchVaultStatus();
          return prev;
        }
        return { ...prev, seconds_remaining: prev.seconds_remaining - 1 };
      });
    }, 1000);
    const refresh = setInterval(fetchVaultStatus, 15000);
    return () => {
      clearInterval(tick);
      clearInterval(refresh);
    };
  }, [isAuthenticated]);

  const showStatus = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusMessage({ text, type });
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const fetchProjects = async () => {
    setIsLoadingProjects(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/projects/`);
      if (res.ok) {
        const data = await res.json();
        setProjects(data);
      }
    } catch (e) {
      showStatus('Failed to connect to backend API server.', 'error');
    } finally {
      setIsLoadingProjects(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setIsSubmittingLogin(true);

    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput, password: passwordInput })
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        setPasswordInput('');
        setIsAuthenticated(true);
        fetchProjects();
        fetchVaultStatus();
        showStatus('Logged in successfully!');
      } else {
        setLoginError(data.detail || 'Invalid username or password.');
      }
    } catch (err) {
      setLoginError('Could not reach auth server.');
    } finally {
      setIsSubmittingLogin(false);
    }
  };

  const handleLogout = async () => {
    try {
      await authFetch(`${getApiBaseUrl()}/api/auth/logout`, { method: 'POST' });
    } catch {
      // Ignore network errors during logout
    }
    setIsAuthenticated(false);
    setProjects([]);
    setEditingProject(null);
    window.location.href = '/admin';
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProject.title.trim() || !newProject.description.trim()) {
      showStatus('Title and Description are required.', 'error');
      return;
    }

    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/projects/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newProject)
      });

      if (res.ok) {
        showStatus('Project created successfully!');
        setNewProject({ title: '', description: '', image_url: '', project_url: '' });
        fetchProjects();
      } else if (res.status === 401 || res.status === 403) {
        setIsAuthenticated(false);
        showStatus('Session expired. Please sign in again.', 'error');
      } else {
        showStatus('Failed to create project.', 'error');
      }
    } catch (err) {
      showStatus('Error communicating with backend API.', 'error');
    }
  };

  const handleUpdateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProject) return;

    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/projects/${editingProject.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editingProject.title,
          description: editingProject.description,
          image_url: editingProject.image_url,
          project_url: editingProject.project_url
        })
      });

      if (res.ok) {
        showStatus('Project updated successfully!');
        setEditingProject(null);
        fetchProjects();
      } else if (res.status === 401 || res.status === 403) {
        setIsAuthenticated(false);
        showStatus('Session expired. Please sign in again.', 'error');
      } else {
        showStatus('Failed to update project.', 'error');
      }
    } catch (err) {
      showStatus('Error updating project.', 'error');
    }
  };

  const handleDeleteProject = async (id: number) => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/projects/${id}`, {
        method: 'DELETE'
      });

      if (res.ok) {
        showStatus('Project deleted.');
        setConfirmDeleteId(null);
        fetchProjects();
      } else if (res.status === 401 || res.status === 403) {
        setIsAuthenticated(false);
        showStatus('Session expired. Please sign in again.', 'error');
      } else {
        showStatus('Failed to delete project.', 'error');
      }
    } catch (err) {
      showStatus('Error deleting project.', 'error');
    }
  };

  // --- UNAUTHENTICATED LOGIN SCREEN ---
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] flex flex-col">
        <nav className="bg-[#212529] text-white border-b border-[#343a40]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
            <Link href="/" className="text-base font-semibold text-white">
              Kavon Campbell &middot; Admin
            </Link>
            <Link href="/" className="text-sm text-white/80 hover:text-white inline-flex items-center gap-1.5">
              <ArrowLeft className="w-4 h-4" /> Back to Portfolio
            </Link>
          </div>
        </nav>

        <div className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#0d6efd]" />
              <h1 className="text-base font-semibold text-[#212529]">Portfolio Admin Login</h1>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-[#6c757d]">
                Sign in to manage projects displayed on the portfolio homepage.
              </p>

              {loginError && (
                <div className="p-3 bg-[#f8d7da] border border-[#f5c2c7] rounded text-sm text-[#842029] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{loginError}</span>
                </div>
              )}

              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#212529] mb-1">
                    Username
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3 top-2.5 text-[#6c757d]" />
                    <input
                      type="text"
                      required
                      placeholder="admin"
                      value={usernameInput}
                      onChange={e => setUsernameInput(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 text-[#212529]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#212529] mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3 top-2.5 text-[#6c757d]" />
                    <input
                      type="password"
                      required
                      placeholder="••••••••"
                      value={passwordInput}
                      onChange={e => setPasswordInput(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 text-[#212529]"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingLogin}
                  className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-sm font-medium rounded transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingLogin ? 'Signing in...' : 'Sign In'}
                </button>
              </form>
            </div>

            <div className="px-6 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] text-center">
              <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-[#0d6efd] hover:underline">
                <ArrowLeft className="w-3.5 h-3.5" /> Return to Public Portfolio
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- AUTHENTICATED DASHBOARD SCREEN ---
  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529]">
      {/* Bootstrap Dark Navbar */}
      <nav className="bg-[#212529] text-white border-b border-[#343a40]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-base font-semibold text-white">Portfolio Admin</span>
            <span className="px-2 py-0.5 text-xs font-medium bg-[#198754] text-white rounded">
              admin
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/migration"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded transition-colors"
            >
              <Database className="w-3.5 h-3.5" /> DB Migration
            </Link>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white/90 hover:text-white border border-white/25 rounded transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> View Site
            </Link>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-white bg-[#dc3545] hover:bg-[#bb2d3b] rounded transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Flash Status Alert */}
        {statusMessage && (
          <div
            className={`px-4 py-3 rounded border flex items-center gap-2 text-sm ${
              statusMessage.type === 'success'
                ? 'bg-[#d1e7dd] border-[#badbcc] text-[#0f5132]'
                : 'bg-[#f8d7da] border-[#f5c2c7] text-[#842029]'
            }`}
          >
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        )}

        {/* --- TEAM SECRET CHAT: HOURLY ACCESS PASSCODE PANEL --- */}
        {vaultStatus && (
          <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#0d6efd]" />
                <h2 className="text-base font-semibold text-[#212529]">
                  Team Secret Chat &mdash; Hourly Access Code
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#fff3cd] border border-[#ffecb5] text-[#664d03] text-xs font-mono">
                  <Clock className="w-3.5 h-3.5" />
                  Rotates in {String(Math.floor(vaultStatus.seconds_remaining / 60)).padStart(2, '0')}:
                  {String(vaultStatus.seconds_remaining % 60).padStart(2, '0')}
                </span>
                <Link
                  href="/vault-chat"
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#0d6efd] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded"
                >
                  Open Room <ExternalLink className="w-3 h-3" />
                </Link>
              </div>
            </div>

            <div className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <code className="px-3.5 py-2 rounded bg-[#f8f9fa] border border-[#ced4da] text-base font-mono font-semibold tracking-wider text-[#212529]">
                    {showVaultPasscode ? vaultStatus.passcode : '••••-••••-••••-••••'}
                  </code>
                  <button
                    type="button"
                    onClick={() => setShowVaultPasscode((v) => !v)}
                    className="px-2.5 py-2 text-xs font-medium bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {showVaultPasscode ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {showVaultPasscode ? 'Hide' : 'Reveal'}
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyVaultCode}
                    className="px-3 py-2 text-xs font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedVaultCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedVaultCode ? 'Copied!' : 'Copy Code'}
                  </button>
                </div>
                <div className="text-xs text-[#6c757d]">
                  Active in room: <strong>{vaultStatus.active_members_count}</strong> member(s)
                  {vaultStatus.active_members.length > 0 && ` (${vaultStatus.active_members.join(', ')})`}
                  {' '}&middot; Messages in RAM: <strong>{vaultStatus.active_messages_count}</strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleRotateVaultPasscode}
                  disabled={rotatingVault}
                  className="px-3 py-1.5 text-xs font-medium bg-[#198754] hover:bg-[#157347] disabled:opacity-50 text-white rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {rotatingVault ? 'Rotating...' : 'Rotate Code Now'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearVault(true)}
                  className="px-3 py-1.5 text-xs font-medium bg-white hover:bg-[#f8d7da] text-[#dc3545] border border-[#f5c2c7] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Wipe Room RAM
                </button>
              </div>
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* --- ADD NEW PROJECT FORM --- */}
          <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs self-start overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
              <h2 className="text-base font-semibold text-[#212529]">Add New Project</h2>
            </div>

            <form onSubmit={handleCreateProject} className="p-4 space-y-3.5 text-sm">
              <div>
                <label className="block font-medium text-[#212529] mb-1">Project Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Price Compare Pro"
                  value={newProject.title}
                  onChange={e => setNewProject({ ...newProject, title: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 text-[#212529]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Description *</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Detailed description of architecture and features..."
                  value={newProject.description}
                  onChange={e => setNewProject({ ...newProject, description: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 text-[#212529] leading-relaxed"
                />
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Image URL (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. /projects/project1.jpg"
                  value={newProject.image_url}
                  onChange={e => setNewProject({ ...newProject, image_url: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 text-[#212529] font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Project Link URL (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. /invoice or https://github.com/..."
                  value={newProject.project_url}
                  onChange={e => setNewProject({ ...newProject, project_url: e.target.value })}
                  className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 text-[#212529] font-mono text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium rounded transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" /> Save Project
              </button>
            </form>
          </section>

          {/* --- EXISTING PROJECTS LIST --- */}
          <section className="lg:col-span-2 bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex justify-between items-center">
              <h2 className="text-base font-semibold text-[#212529]">
                Existing Projects ({projects.length})
              </h2>
              <button
                onClick={fetchProjects}
                className="px-2.5 py-1 text-xs font-medium text-[#0d6efd] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded transition-colors cursor-pointer"
              >
                Refresh
              </button>
            </div>

            <div className="p-4">
              {isLoadingProjects ? (
                <p className="text-sm text-[#6c757d]">Loading projects...</p>
              ) : projects.length === 0 ? (
                <p className="text-sm text-[#6c757d]">No projects currently stored in database.</p>
              ) : (
                <div className="divide-y divide-[#dee2e6] border border-[#dee2e6] rounded">
                  {projects.map(project => (
                    <div key={project.id} className="p-4 bg-white space-y-3">
                      {editingProject?.id === project.id ? (
                        <form onSubmit={handleUpdateProject} className="space-y-3 text-sm">
                          <div className="flex justify-between items-center pb-2 border-b border-[#dee2e6]">
                            <span className="font-semibold text-[#0d6efd]">Editing Project #{project.id}</span>
                            <button
                              type="button"
                              onClick={() => setEditingProject(null)}
                              className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>

                          <input
                            type="text"
                            required
                            value={editingProject.title}
                            onChange={e => setEditingProject({ ...editingProject, title: e.target.value })}
                            className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded text-[#212529]"
                          />

                          <textarea
                            required
                            rows={3}
                            value={editingProject.description}
                            onChange={e => setEditingProject({ ...editingProject, description: e.target.value })}
                            className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded text-[#212529] leading-relaxed"
                          />

                          <input
                            type="text"
                            value={editingProject.image_url || ''}
                            placeholder="Image URL"
                            onChange={e => setEditingProject({ ...editingProject, image_url: e.target.value })}
                            className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded text-[#212529] font-mono text-xs"
                          />

                          <input
                            type="text"
                            value={editingProject.project_url || ''}
                            placeholder="Project URL"
                            onChange={e => setEditingProject({ ...editingProject, project_url: e.target.value })}
                            className="w-full px-3 py-1.5 bg-white border border-[#ced4da] rounded text-[#212529] font-mono text-xs"
                          />

                          <div className="flex gap-2">
                            <button
                              type="submit"
                              className="px-3 py-1.5 bg-[#198754] hover:bg-[#157347] text-white font-medium rounded flex items-center gap-1 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" /> Save Changes
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingProject(null)}
                              className="px-3 py-1.5 bg-[#6c757d] hover:bg-[#5c636a] text-white font-medium rounded cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </form>
                      ) : (
                        <>
                          <div className="flex items-start justify-between gap-4">
                            <div>
                              <h3 className="text-base font-semibold text-[#212529] flex items-center gap-2">
                                {project.title}
                                {project.project_url && (
                                  <a
                                    href={project.project_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[#0d6efd] hover:text-[#0b5ed7]"
                                  >
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  </a>
                                )}
                              </h3>
                              <p className="text-sm text-[#495057] mt-1 leading-relaxed whitespace-pre-wrap">
                                {project.description}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                onClick={() => setEditingProject(project)}
                                className="px-2.5 py-1.5 bg-white hover:bg-[#e9ecef] text-[#0d6efd] border border-[#ced4da] rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                title="Edit Project"
                              >
                                <Edit2 className="w-3.5 h-3.5" /> Edit
                              </button>
                              <button
                                onClick={() => setConfirmDeleteId(project.id)}
                                className="px-2.5 py-1.5 bg-white hover:bg-[#f8d7da] text-[#dc3545] border border-[#f5c2c7] rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                                title="Delete Project"
                              >
                                <Trash2 className="w-3.5 h-3.5" /> Delete
                              </button>
                            </div>
                          </div>

                          {project.image_url && (
                            <div className="text-xs font-mono text-[#6c757d] bg-[#f8f9fa] px-2.5 py-1.5 rounded border border-[#dee2e6] truncate">
                              Image: {project.image_url}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      {/* Bootstrap Delete Confirmation Modal */}
      {confirmDeleteId !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">Confirm Deletion</h3>
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-sm text-[#495057]">
              Are you sure you want to delete project #{confirmDeleteId}? This action cannot be undone.
            </div>
            <div className="px-4 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="px-3 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteProject(confirmDeleteId)}
                className="px-3 py-1.5 text-sm font-medium bg-[#dc3545] hover:bg-[#bb2d3b] text-white rounded cursor-pointer"
              >
                Delete Project
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Wipe Vault Room Messages Modal */}
      {confirmClearVault && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">Wipe Secret Chat RAM?</h3>
              <button
                onClick={() => setConfirmClearVault(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-sm text-[#495057]">
              This immediately clears all shared messages and secrets from server memory.
            </div>
            <div className="px-4 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearVault(false)}
                className="px-3 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleClearVaultMessages}
                className="px-3 py-1.5 text-sm font-medium bg-[#dc3545] hover:bg-[#bb2d3b] text-white rounded cursor-pointer"
              >
                Wipe Messages
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
