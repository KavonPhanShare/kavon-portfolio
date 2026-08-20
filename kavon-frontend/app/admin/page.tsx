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
  LayoutDashboard,
  FolderPlus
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

export default function AdminPage() {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [isSubmittingLogin, setIsSubmittingLogin] = useState(false);

  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoadingProjects, setIsLoadingProjects] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Form state for creating a new project
  const [newProject, setNewProject] = useState({
    title: '',
    description: '',
    image_url: '',
    project_url: ''
  });

  // State for project being edited
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  useEffect(() => {
    const token = localStorage.getItem('kavon_admin_token');
    if (token) {
      setIsAuthenticated(true);
      fetchProjects();
    }
  }, []);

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
      const res = await fetch(`${getApiBaseUrl()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput, password: passwordInput })
      });

      const data = await res.json();

      if (res.ok && data.status === 'success') {
        localStorage.setItem('kavon_admin_token', data.token);
        setIsAuthenticated(true);
        fetchProjects();
        showStatus('Logged in successfully!');
      } else {
        setLoginError(data.detail || 'Invalid username or password.');
      }
    } catch (err) {
      setLoginError('Could not reach auth server at port 8100.');
    } finally {
      setIsSubmittingLogin(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('kavon_admin_token');
    setIsAuthenticated(false);
    showStatus('Logged out cleanly.');
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProject.title.trim() || !newProject.description.trim()) {
      showStatus('Title and Description are required.', 'error');
      return;
    }

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/projects/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newProject)
      });

      if (res.ok) {
        showStatus('Project created successfully!');
        setNewProject({ title: '', description: '', image_url: '', project_url: '' });
        fetchProjects();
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
      const res = await fetch(`${getApiBaseUrl()}/api/projects/${editingProject.id}`, {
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
      } else {
        showStatus('Failed to update project.', 'error');
      }
    } catch (err) {
      showStatus('Error updating project.', 'error');
    }
  };

  const handleDeleteProject = async (id: number) => {
    if (!confirm('Are you sure you want to delete this project?')) return;

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/projects/${id}`, {
        method: 'DELETE'
      });

      if (res.ok) {
        showStatus('Project deleted.');
        fetchProjects();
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
      <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4 font-sans text-slate-100 selection:bg-blue-600 selection:text-white">
        <div className="w-full max-w-md bg-slate-800 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden p-8 space-y-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-blue-600/10 border border-blue-500/20 text-blue-400 mb-2">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold text-white tracking-tight">Portfolio Admin Login</h1>
            <p className="text-xs text-slate-400">Sign in to manage projects displayed on your portfolio page.</p>
          </div>

          {loginError && (
            <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg flex items-center gap-2 text-xs text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="admin"
                  value={usernameInput}
                  onChange={e => setUsernameInput(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
                <input
                  type="password"
                  required
                  placeholder="••••••••"
                  value={passwordInput}
                  onChange={e => setPasswordInput(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-700 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-white placeholder:text-slate-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmittingLogin}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-lg transition-colors shadow-lg disabled:opacity-50"
            >
              {isSubmittingLogin ? 'Authenticating...' : 'Sign In'}
            </button>
          </form>

          <div className="pt-4 border-t border-slate-700/60 text-center">
            <Link href="/" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200 transition-colors">
              <ArrowLeft className="w-3.5 h-3.5" /> Back to Public Portfolio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // --- AUTHENTICATED DASHBOARD SCREEN ---
  return (
    <div className="min-h-screen bg-slate-950 font-sans text-slate-100 p-6 md:p-12">
      <div className="max-w-6xl mx-auto space-y-8">
        {/* --- HEADER --- */}
        <header className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 backdrop-blur-md shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600/10 border border-blue-500/20 text-blue-400 rounded-xl">
              <LayoutDashboard className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Portfolio Admin Dashboard</h1>
              <p className="text-xs text-slate-400">Authenticated as <span className="text-blue-400 font-mono">admin</span></p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-300 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> View Live Site
            </Link>

            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg hover:bg-red-500/20 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </header>

        {/* --- STATUS BANNER --- */}
        {statusMessage && (
          <div
            className={`p-4 rounded-xl border flex items-center gap-2 text-xs font-medium ${
              statusMessage.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-red-500/10 border-red-500/30 text-red-400'
            }`}
          >
            {statusMessage.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{statusMessage.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* --- ADD NEW PROJECT FORM --- */}
          <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-lg">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <FolderPlus className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Add New Project</h2>
            </div>

            <form onSubmit={handleCreateProject} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Project Title *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Price Compare Pro"
                  value={newProject.title}
                  onChange={e => setNewProject({ ...newProject, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-white placeholder:text-slate-600"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Description *</label>
                <textarea
                  required
                  rows={4}
                  placeholder="Detailed description of architecture and features..."
                  value={newProject.description}
                  onChange={e => setNewProject({ ...newProject, description: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-white placeholder:text-slate-600 leading-relaxed"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Image URL (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. /images/project1.png or https://..."
                  value={newProject.image_url}
                  onChange={e => setNewProject({ ...newProject, image_url: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-white placeholder:text-slate-600 font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Project Link URL (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. https://github.com/kavonxcampbell"
                  value={newProject.project_url}
                  onChange={e => setNewProject({ ...newProject, project_url: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-blue-500 text-white placeholder:text-slate-600 font-mono text-[11px]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-md"
              >
                <PlusCircle className="w-4 h-4" /> Save Project
              </button>
            </form>
          </section>

          {/* --- EXISTING PROJECTS LIST --- */}
          <section className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 shadow-lg">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Existing Projects ({projects.length})
              </h2>
              <button
                onClick={fetchProjects}
                className="text-xs text-blue-400 hover:underline font-mono"
              >
                Refresh
              </button>
            </div>

            {isLoadingProjects ? (
              <p className="text-xs text-slate-500">Loading projects...</p>
            ) : projects.length === 0 ? (
              <p className="text-xs text-slate-500">No projects currently stored in database.</p>
            ) : (
              <div className="space-y-4">
                {projects.map(project => (
                  <div
                    key={project.id}
                    className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3 hover:border-slate-700 transition-colors"
                  >
                    {editingProject?.id === project.id ? (
                      /* EDITING INLINE FORM */
                      <form onSubmit={handleUpdateProject} className="space-y-3 text-xs">
                        <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                          <span className="font-bold text-blue-400">Editing Project #{project.id}</span>
                          <button
                            type="button"
                            onClick={() => setEditingProject(null)}
                            className="text-slate-400 hover:text-white"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <input
                          type="text"
                          required
                          value={editingProject.title}
                          onChange={e => setEditingProject({ ...editingProject, title: e.target.value })}
                          className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white"
                        />

                        <textarea
                          required
                          rows={3}
                          value={editingProject.description}
                          onChange={e => setEditingProject({ ...editingProject, description: e.target.value })}
                          className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white leading-relaxed"
                        />

                        <input
                          type="text"
                          value={editingProject.image_url || ''}
                          placeholder="Image URL"
                          onChange={e => setEditingProject({ ...editingProject, image_url: e.target.value })}
                          className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono text-[11px]"
                        />

                        <input
                          type="text"
                          value={editingProject.project_url || ''}
                          placeholder="Project URL"
                          onChange={e => setEditingProject({ ...editingProject, project_url: e.target.value })}
                          className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono text-[11px]"
                        />

                        <div className="flex gap-2">
                          <button
                            type="submit"
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-md flex items-center gap-1"
                          >
                            <Save className="w-3.5 h-3.5" /> Save Changes
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProject(null)}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-md"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      /* NORMAL PROJECT DISPLAY */
                      <>
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                              {project.title}
                              {project.project_url && (
                                <a
                                  href={project.project_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-blue-400 hover:text-blue-300"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </h3>
                            <p className="text-xs text-slate-400 mt-1 leading-relaxed whitespace-pre-wrap">
                              {project.description}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => setEditingProject(project)}
                              className="p-1.5 bg-slate-900 hover:bg-slate-800 text-blue-400 border border-slate-800 rounded-lg transition-colors"
                              title="Edit Project"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteProject(project.id)}
                              className="p-1.5 bg-slate-900 hover:bg-red-950/50 text-red-400 border border-slate-800 rounded-lg transition-colors"
                              title="Delete Project"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {project.image_url && (
                          <div className="text-[10px] font-mono text-slate-500 bg-slate-900 p-2 rounded-lg border border-slate-800/60 truncate">
                            Image: {project.image_url}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
