'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Home,
  Rss,
  User,
  MessageSquare,
  LogOut,
  Send,
  Users,
  UserPlus,
  UserCheck,
  UserMinus,
  Trash2,
  Search,
  Check,
  X,
  Edit3,
  Clock,
  Globe,
  Lock,
  AlertCircle,
  CheckCircle2,
  MapPin,
  RefreshCw,
} from 'lucide-react';

interface SocialUser {
  id: number;
  username: string;
  display_name: string;
  bio: string;
  location: string;
  is_online: boolean;
  last_seen_at?: string;
  created_at: string;
}

interface SocialStats {
  friends_count: number;
  online_friends_count: number;
  unread_messages_count: number;
  pending_requests_count: number;
  posts_count: number;
}

interface SocialPost {
  id: number;
  author_id: number;
  author_username: string;
  author_display_name: string;
  author_is_online: boolean;
  content: string;
  visibility: 'public' | 'friends';
  created_at: string;
  can_delete: boolean;
}

interface ProfileDetail extends SocialUser {
  friends_count: number;
  is_self: boolean;
  relationship: 'self' | 'friends' | 'outgoing_pending' | 'incoming_pending' | 'none';
  pending_request_id: number | null;
}

interface FriendRequestItem {
  request_id: number;
  user_id: number;
  username: string;
  display_name: string;
  bio: string;
  is_online: boolean;
  created_at: string;
}

interface PersonSummary {
  id: number;
  username: string;
  display_name: string;
  bio: string;
  location: string;
  is_online: boolean;
  last_seen_at?: string;
}

interface ChatThread {
  friend_id: number;
  username: string;
  display_name: string;
  is_online: boolean;
  last_seen_at?: string;
  unread_count: number;
  last_message: string | null;
  last_message_at: string | null;
  last_message_from_me: boolean;
}

interface ChatMessage {
  id: number;
  sender_id: number;
  recipient_id: number;
  from_me: boolean;
  body: string;
  is_read: boolean;
  created_at: string;
}

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://kavon-api:8100';
};

const getSocialCsrfToken = (): string => {
  if (typeof document === 'undefined') return '';
  const cookies = document.cookie.split('; ');
  for (const name of ['__Host-kavon_social_csrf', 'kavon_social_csrf']) {
    const match = cookies.find((c) => c.startsWith(`${name}=`));
    if (match) return decodeURIComponent(match.split('=').slice(1).join('='));
  }
  return '';
};

const socialFetch = (path: string, init: RequestInit = {}) => {
  const method = (init.method || 'GET').toUpperCase();
  const headers = new Headers(init.headers || {});
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
    const csrf = getSocialCsrfToken();
    if (csrf) headers.set('X-CSRF-Token', csrf);
  }
  return fetch(`${getApiBaseUrl()}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });
};

const getInitials = (name: string) => {
  const parts = (name || '?').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0]?.slice(0, 2) || '?').toUpperCase();
};

const formatRelativeTime = (iso?: string | null) => {
  if (!iso) return 'Offline';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
};

const formatClockTime = (iso: string) => {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const d = new Date(ts);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};

export default function SocialPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [currentUser, setCurrentUser] = useState<SocialUser | null>(null);
  const [stats, setStats] = useState<SocialStats>({
    friends_count: 0,
    online_friends_count: 0,
    unread_messages_count: 0,
    pending_requests_count: 0,
    posts_count: 0,
  });

  // Auth forms
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regBio, setRegBio] = useState('');
  const [regLocation, setRegLocation] = useState('');
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Main navigation: home | feed | profile | chat
  const [activeTab, setActiveTab] = useState<'home' | 'feed' | 'profile' | 'chat'>('home');
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Feed state
  const [feedScope, setFeedScope] = useState<'friends' | 'public'>('friends');
  const [feedPosts, setFeedPosts] = useState<SocialPost[]>([]);
  const [newPostContent, setNewPostContent] = useState('');
  const [newPostVisibility, setNewPostVisibility] = useState<'public' | 'friends'>('public');
  const [posting, setPosting] = useState(false);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<number | null>(null);

  // People & Profile state
  const [friends, setFriends] = useState<PersonSummary[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<FriendRequestItem[]>([]);
  const [outgoingRequests, setOutgoingRequests] = useState<FriendRequestItem[]>([]);
  const [discoverPeople, setDiscoverPeople] = useState<PersonSummary[]>([]);
  const [peopleSearch, setPeopleSearch] = useState('');
  const [viewedProfile, setViewedProfile] = useState<ProfileDetail | null>(null);
  const [viewedProfilePosts, setViewedProfilePosts] = useState<SocialPost[]>([]);
  const [editingProfile, setEditingProfile] = useState(false);
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Chat state
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [selectedFriendId, setSelectedFriendId] = useState<number | null>(null);
  const [activeChatFriend, setActiveChatFriend] = useState<{
    id: number;
    username: string;
    display_name: string;
    is_online: boolean;
    last_seen_at?: string;
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageDraft, setMessageDraft] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const chatBottomRef = useRef<HTMLDivElement>(null);

  const showBanner = (text: string, type: 'success' | 'error' = 'success') => {
    setBanner({ text, type });
    setTimeout(() => setBanner(null), 4500);
  };

  const loadMe = async (): Promise<SocialUser | null> => {
    try {
      const res = await socialFetch('/api/social/auth/me');
      if (res.ok) {
        const data = await res.json();
        setCurrentUser(data.user);
        setStats(data.stats);
        return data.user;
      }
    } catch {
      // not signed in
    }
    setCurrentUser(null);
    return null;
  };

  const loadFeed = async (scope: 'friends' | 'public' = feedScope) => {
    try {
      const res = await socialFetch(`/api/social/feed?scope=${scope}`);
      if (res.ok) {
        const data = await res.json();
        setFeedPosts(data.posts || []);
      }
    } catch {}
  };

  const loadPeople = async (query = peopleSearch) => {
    try {
      const res = await socialFetch(`/api/social/people?q=${encodeURIComponent(query)}`);
      if (res.ok) {
        const data = await res.json();
        setFriends(data.friends || []);
        setIncomingRequests(data.incoming_requests || []);
        setOutgoingRequests(data.outgoing_requests || []);
        setDiscoverPeople(data.discover || []);
      }
    } catch {}
  };

  const loadProfile = async (username: string) => {
    try {
      const res = await socialFetch(`/api/social/profile/${encodeURIComponent(username)}`);
      if (res.ok) {
        const data = await res.json();
        setViewedProfile(data.profile);
        setViewedProfilePosts(data.posts || []);
        if (data.profile?.is_self) {
          setEditDisplayName(data.profile.display_name || '');
          setEditBio(data.profile.bio || '');
          setEditLocation(data.profile.location || '');
        }
      }
    } catch {}
  };

  const loadThreads = async () => {
    try {
      const res = await socialFetch('/api/social/chat/threads');
      if (res.ok) {
        const data = await res.json();
        setThreads(data.threads || []);
      }
    } catch {}
  };

  const loadMessages = async (friendId: number, scrollToEnd = false) => {
    try {
      const res = await socialFetch(`/api/social/chat/messages/${friendId}`);
      if (res.ok) {
        const data = await res.json();
        setActiveChatFriend(data.friend);
        setMessages(data.messages || []);
        // Refresh unread counts after reading
        loadThreads();
        loadMe();
        if (scrollToEnd) {
          setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        }
      }
    } catch {}
  };

  const refreshAll = async (user?: SocialUser | null) => {
    const u = user ?? (await loadMe());
    if (!u) return;
    await Promise.all([loadFeed(feedScope), loadPeople(peopleSearch), loadThreads()]);
    if (viewedProfile?.username) {
      await loadProfile(viewedProfile.username);
    } else {
      await loadProfile(u.username);
    }
  };

  // Initial session check
  useEffect(() => {
    const init = async () => {
      const u = await loadMe();
      if (u) {
        await Promise.all([loadFeed('friends'), loadPeople(''), loadThreads(), loadProfile(u.username)]);
      }
      setCheckingAuth(false);
    };
    init();
  }, []);

  // Reload feed when scope toggles
  useEffect(() => {
    if (currentUser) {
      loadFeed(feedScope);
    }
  }, [feedScope]);

  // Lightweight polling for presence, unread badges, and active chat thread
  useEffect(() => {
    if (!currentUser) return;
    const interval = setInterval(() => {
      loadMe();
      loadThreads();
      if (activeTab === 'chat' && selectedFriendId) {
        loadMessages(selectedFriendId, false);
      } else if (activeTab === 'feed') {
        loadFeed(feedScope);
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [currentUser?.id, activeTab, selectedFriendId, feedScope]);

  // Auth handlers
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await socialFetch('/api/social/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: loginUsername, password: loginPassword }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setLoginPassword('');
        setCurrentUser(data.user);
        setActiveTab('home');
        await refreshAll(data.user);
      } else {
        setAuthError(data.detail || 'Invalid username or password.');
      }
    } catch {
      setAuthError('Could not reach server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSubmitting(true);
    try {
      const res = await socialFetch('/api/social/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: regUsername,
          display_name: regDisplayName,
          password: regPassword,
          bio: regBio,
          location: regLocation,
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setRegPassword('');
        setCurrentUser(data.user);
        setActiveTab('home');
        await refreshAll(data.user);
        showBanner('Account created! You have a welcome message waiting in Chat.');
      } else {
        setAuthError(data.detail || 'Could not create account.');
      }
    } catch {
      setAuthError('Could not reach server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await socialFetch('/api/social/auth/logout', { method: 'POST' });
    } catch {}
    setCurrentUser(null);
    setFeedPosts([]);
    setThreads([]);
    setMessages([]);
    setSelectedFriendId(null);
    setActiveChatFriend(null);
    window.location.href = '/social';
  };

  // Post handlers
  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostContent.trim()) return;
    setPosting(true);
    try {
      const res = await socialFetch('/api/social/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: newPostContent.trim(), visibility: newPostVisibility }),
      });
      const data = await res.json();
      if (res.ok) {
        setNewPostContent('');
        showBanner('Post published.');
        await Promise.all([loadFeed(feedScope), loadMe()]);
        if (viewedProfile?.is_self && currentUser) {
          await loadProfile(currentUser.username);
        }
      } else {
        showBanner(data.detail || 'Failed to publish post.', 'error');
      }
    } catch {
      showBanner('Failed to publish post.', 'error');
    } finally {
      setPosting(false);
    }
  };

  const handleDeletePost = async (postId: number) => {
    try {
      const res = await socialFetch(`/api/social/posts/${postId}`, { method: 'DELETE' });
      if (res.ok) {
        setConfirmDeletePostId(null);
        showBanner('Post deleted.');
        await Promise.all([loadFeed(feedScope), loadMe()]);
        if (viewedProfile) await loadProfile(viewedProfile.username);
      } else {
        showBanner('Could not delete post.', 'error');
      }
    } catch {
      showBanner('Could not delete post.', 'error');
    }
  };

  // Profile & Friend handlers
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await socialFetch('/api/social/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          display_name: editDisplayName.trim(),
          bio: editBio.trim(),
          location: editLocation.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.user) {
        setCurrentUser(data.user);
        setEditingProfile(false);
        showBanner('Profile updated.');
        await Promise.all([loadProfile(data.user.username), loadFeed(feedScope)]);
      } else {
        showBanner(data.detail || 'Failed to update profile.', 'error');
      }
    } catch {
      showBanner('Failed to update profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSendFriendRequest = async (userId: number) => {
    try {
      const res = await socialFetch(`/api/social/friends/request/${userId}`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        showBanner(data.status === 'accepted' ? 'Friend request accepted!' : 'Friend request sent.');
        await Promise.all([loadPeople(), loadMe(), loadThreads()]);
        if (viewedProfile) await loadProfile(viewedProfile.username);
      } else {
        showBanner(data.detail || 'Could not send request.', 'error');
      }
    } catch {
      showBanner('Could not send request.', 'error');
    }
  };

  const handleAcceptRequest = async (requestId: number) => {
    try {
      const res = await socialFetch(`/api/social/friends/accept/${requestId}`, { method: 'POST' });
      if (res.ok) {
        showBanner('Friend added!');
        await Promise.all([loadPeople(), loadMe(), loadThreads(), loadFeed(feedScope)]);
        if (viewedProfile) await loadProfile(viewedProfile.username);
      }
    } catch {}
  };

  const handleDeclineRequest = async (requestId: number) => {
    try {
      const res = await socialFetch(`/api/social/friends/decline/${requestId}`, { method: 'POST' });
      if (res.ok) {
        showBanner('Request removed.');
        await Promise.all([loadPeople(), loadMe()]);
        if (viewedProfile) await loadProfile(viewedProfile.username);
      }
    } catch {}
  };

  const handleRemoveFriend = async (userId: number) => {
    try {
      const res = await socialFetch(`/api/social/friends/${userId}`, { method: 'DELETE' });
      if (res.ok) {
        if (selectedFriendId === userId) {
          setSelectedFriendId(null);
          setActiveChatFriend(null);
          setMessages([]);
        }
        showBanner('Friend removed.');
        await Promise.all([loadPeople(), loadMe(), loadThreads(), loadFeed(feedScope)]);
        if (viewedProfile) await loadProfile(viewedProfile.username);
      }
    } catch {}
  };

  // Chat handlers
  const openChatWith = async (friendId: number) => {
    setSelectedFriendId(friendId);
    setActiveTab('chat');
    await loadMessages(friendId, true);
  };

  const openUserProfile = async (username: string) => {
    setEditingProfile(false);
    setActiveTab('profile');
    await loadProfile(username);
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFriendId || !messageDraft.trim()) return;
    setSendingMsg(true);
    try {
      const res = await socialFetch(`/api/social/chat/messages/${selectedFriendId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: messageDraft.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.message) {
        setMessageDraft('');
        setMessages((prev) => [...prev, data.message]);
        loadThreads();
        setTimeout(() => chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
      } else {
        showBanner(data.detail || 'Failed to send message.', 'error');
      }
    } catch {
      showBanner('Failed to send message.', 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  const inputClass =
    'w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25';

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] flex items-center justify-center text-sm text-[#6c757d]">
        Loading LiteSocial...
      </div>
    );
  }

  // --- UNAUTHENTICATED LANDING / SIGN-IN & REGISTER ---
  if (!currentUser) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] text-[#212529] flex flex-col">
        <nav className="bg-[#212529] text-white border-b border-[#343a40]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link href="/" className="text-sm text-white/80 hover:text-white inline-flex items-center gap-1.5">
                <ArrowLeft className="w-4 h-4" /> Portfolio
              </Link>
              <span className="text-white/30">|</span>
              <span className="text-base font-semibold text-white">LiteSocial</span>
            </div>
            <span className="text-xs text-white/70 hidden sm:inline">Bare-Bones Social &amp; Offline Chat</span>
          </div>
        </nav>

        <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Left: Simple Platform Overview */}
          <div className="md:col-span-6 space-y-4">
            <h1 className="text-2xl font-semibold text-[#212529]">
              Simple social networking without the noise.
            </h1>
            <p className="text-sm text-[#495057] leading-relaxed">
              LiteSocial is a lightweight, bare-bones social platform built for speed and clarity. No profile photos, no algorithmic feed manipulation — just the essentials:
            </p>
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs divide-y divide-[#dee2e6] text-sm">
              <div className="p-3.5 flex items-start gap-3">
                <Home className="w-4 h-4 text-[#0d6efd] mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-[#212529]">Home Dashboard</div>
                  <div className="text-xs text-[#6c757d]">See online friends, unread offline messages, and pending friend requests at a glance.</div>
                </div>
              </div>
              <div className="p-3.5 flex items-start gap-3">
                <Rss className="w-4 h-4 text-[#198754] mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-[#212529]">Friends &amp; Public Feed</div>
                  <div className="text-xs text-[#6c757d]">Share text updates with your friends or the public timeline in strict chronological order.</div>
                </div>
              </div>
              <div className="p-3.5 flex items-start gap-3">
                <User className="w-4 h-4 text-[#6c757d] mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-[#212529]">Minimalist Profiles</div>
                  <div className="text-xs text-[#6c757d]">Clean text-first profiles with display name, bio, location, and friend directory.</div>
                </div>
              </div>
              <div className="p-3.5 flex items-start gap-3">
                <MessageSquare className="w-4 h-4 text-[#0d6efd] mt-0.5 shrink-0" />
                <div>
                  <div className="font-semibold text-[#212529]">Online &amp; Offline Direct Chat</div>
                  <div className="text-xs text-[#6c757d]">Message friends anytime — if they are offline, messages stay queued and unread until they log in.</div>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Login / Register Card */}
          <div className="md:col-span-6">
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="bg-[#f8f9fa] border-b border-[#dee2e6] px-4 pt-3 flex gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setAuthError('');
                  }}
                  className={`px-4 py-2 text-sm rounded-t border -mb-px cursor-pointer ${
                    authTab === 'login'
                      ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                      : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setAuthError('');
                  }}
                  className={`px-4 py-2 text-sm rounded-t border -mb-px cursor-pointer ${
                    authTab === 'register'
                      ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                      : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <div className="p-5 space-y-4">
                {authError && (
                  <div className="rounded border border-[#f5c2c7] bg-[#f8d7da] text-[#842029] px-3.5 py-2.5 text-sm flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{authError}</span>
                  </div>
                )}

                {authTab === 'login' ? (
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#495057] mb-1">Username</label>
                      <input
                        type="text"
                        required
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        placeholder="e.g. jordan_dev"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#495057] mb-1">Password</label>
                      <input
                        type="password"
                        required
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Enter your password"
                        className={inputClass}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-60 text-white text-sm font-medium rounded cursor-pointer"
                    >
                      {authSubmitting ? 'Signing in...' : 'Sign In'}
                    </button>
                    <p className="text-xs text-[#6c757d] text-center">
                      New here?{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab('register');
                          setAuthError('');
                        }}
                        className="text-[#0d6efd] hover:underline cursor-pointer"
                      >
                        Create a free account in 10 seconds
                      </button>
                    </p>
                  </form>
                ) : (
                  <form onSubmit={handleRegister} className="space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#495057] mb-1">Username *</label>
                        <input
                          type="text"
                          required
                          value={regUsername}
                          onChange={(e) => setRegUsername(e.target.value)}
                          placeholder="lowercase_only"
                          className={inputClass}
                        />
                        <p className="text-[11px] text-[#6c757d] mt-0.5">3-24 chars: a-z, 0-9, _</p>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#495057] mb-1">Display Name *</label>
                        <input
                          type="text"
                          required
                          value={regDisplayName}
                          onChange={(e) => setRegDisplayName(e.target.value)}
                          placeholder="Jordan Clarke"
                          className={inputClass}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#495057] mb-1">Password * (min 8 characters)</label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        placeholder="Choose a strong password"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#495057] mb-1">Short Bio (optional)</label>
                      <input
                        type="text"
                        maxLength={280}
                        value={regBio}
                        onChange={(e) => setRegBio(e.target.value)}
                        placeholder="Software engineer, coffee fan..."
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#495057] mb-1">Location (optional)</label>
                      <input
                        type="text"
                        maxLength={80}
                        value={regLocation}
                        onChange={(e) => setRegLocation(e.target.value)}
                        placeholder="Kingston, Jamaica"
                        className={inputClass}
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authSubmitting}
                      className="w-full py-2 px-4 bg-[#198754] hover:bg-[#157347] disabled:opacity-60 text-white text-sm font-medium rounded cursor-pointer"
                    >
                      {authSubmitting ? 'Creating account...' : 'Create Account & Enter'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- AUTHENTICATED APPLICATION ---
  const unreadThreads = threads.filter((t) => t.unread_count > 0);

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529] pb-12">
      {/* Bootstrap Dark Top Navbar */}
      <nav className="sticky top-0 z-40 bg-[#212529] text-white border-b border-[#343a40]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="text-sm text-white/80 hover:text-white inline-flex items-center gap-1.5">
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Portfolio</span>
            </Link>
            <span className="text-white/30">|</span>
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="text-base font-semibold text-white cursor-pointer"
            >
              LiteSocial
            </button>
          </div>

          {/* 4 Core Views: Home, Feed, Profile, Chat */}
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('home');
                refreshAll();
              }}
              className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'home' ? 'bg-[#0d6efd] text-white' : 'text-white/80 hover:text-white'
              }`}
            >
              <Home className="w-3.5 h-3.5" />
              Home
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('feed');
                loadFeed(feedScope);
              }}
              className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'feed' ? 'bg-[#0d6efd] text-white' : 'text-white/80 hover:text-white'
              }`}
            >
              <Rss className="w-3.5 h-3.5" />
              Feed
            </button>

            <button
              type="button"
              onClick={() => {
                openUserProfile(currentUser.username);
                loadPeople();
              }}
              className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'profile' ? 'bg-[#0d6efd] text-white' : 'text-white/80 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Profile
              {stats.pending_requests_count > 0 && (
                <span className="px-1.5 py-0.5 bg-[#ffc107] text-[#212529] rounded text-[10px] font-semibold">
                  {stats.pending_requests_count}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab('chat');
                loadThreads();
              }}
              className={`px-3 py-1.5 rounded text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'chat' ? 'bg-[#0d6efd] text-white' : 'text-white/80 hover:text-white'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat
              {stats.unread_messages_count > 0 && (
                <span className="px-1.5 py-0.5 bg-[#dc3545] text-white rounded text-[10px] font-semibold">
                  {stats.unread_messages_count}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-white/80 hidden md:inline">
              @{currentUser.username}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="px-2.5 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Inline Bootstrap Flash Alert */}
        {banner && (
          <div
            className={`rounded border px-4 py-3 text-sm flex items-center justify-between gap-2 ${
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

        {/* ==================== 1. HOME TAB ==================== */}
        {activeTab === 'home' && (
          <div className="space-y-6">
            {/* Welcome & Quick Stats */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs p-4">
                <div className="text-xs font-medium text-[#6c757d]">Friends</div>
                <div className="text-2xl font-semibold text-[#212529] mt-1">{stats.friends_count}</div>
                <div className="text-xs text-[#198754] mt-1">{stats.online_friends_count} online now</div>
              </div>
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs p-4">
                <div className="text-xs font-medium text-[#6c757d]">Unread Messages</div>
                <div className="text-2xl font-semibold text-[#212529] mt-1">{stats.unread_messages_count}</div>
                <div className="text-xs text-[#6c757d] mt-1">Delivered while offline or away</div>
              </div>
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs p-4">
                <div className="text-xs font-medium text-[#6c757d]">Friend Requests</div>
                <div className="text-2xl font-semibold text-[#212529] mt-1">{stats.pending_requests_count}</div>
                <div className="text-xs text-[#6c757d] mt-1">Waiting for your response</div>
              </div>
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs p-4">
                <div className="text-xs font-medium text-[#6c757d]">Your Posts</div>
                <div className="text-2xl font-semibold text-[#212529] mt-1">{stats.posts_count}</div>
                <div className="text-xs text-[#6c757d] mt-1">Signed in as @{currentUser.username}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Quick Composer + Recent Friends Posts */}
              <div className="lg:col-span-8 space-y-6">
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] font-semibold text-sm text-[#212529]">
                    Welcome back, {currentUser.display_name}
                  </div>
                  <form onSubmit={handleCreatePost} className="p-4 space-y-3">
                    <textarea
                      rows={3}
                      maxLength={1000}
                      value={newPostContent}
                      onChange={(e) => setNewPostContent(e.target.value)}
                      placeholder="Share an update with your friends..."
                      className={inputClass}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <select
                        value={newPostVisibility}
                        onChange={(e) => setNewPostVisibility(e.target.value as 'public' | 'friends')}
                        className="bg-white border border-[#ced4da] rounded px-2.5 py-1.5 text-xs text-[#212529]"
                      >
                        <option value="public">Public (Everyone &amp; Friends)</option>
                        <option value="friends">Friends Only</option>
                      </select>
                      <button
                        type="submit"
                        disabled={posting || !newPostContent.trim()}
                        className="px-4 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-50 text-white text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {posting ? 'Posting...' : 'Publish Post'}
                      </button>
                    </div>
                  </form>
                </div>

                {/* Recent Activity Preview */}
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#212529]">Latest from Your Friends</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('feed')}
                      className="text-xs text-[#0d6efd] hover:underline cursor-pointer"
                    >
                      Open Full Feed &rarr;
                    </button>
                  </div>
                  <div className="divide-y divide-[#dee2e6]">
                    {feedPosts.slice(0, 4).length === 0 ? (
                      <div className="p-6 text-sm text-[#6c757d] text-center">
                        No posts yet. Publish your first update above or switch to the Public Feed!
                      </div>
                    ) : (
                      feedPosts.slice(0, 4).map((post) => (
                        <div key={post.id} className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => openUserProfile(post.author_username)}
                              className="text-sm font-semibold text-[#212529] hover:text-[#0d6efd] cursor-pointer"
                            >
                              {post.author_display_name}{' '}
                              <span className="font-normal text-xs text-[#6c757d]">@{post.author_username}</span>
                            </button>
                            <span className="text-xs text-[#6c757d]">{formatRelativeTime(post.created_at)}</span>
                          </div>
                          <p className="text-sm text-[#212529] whitespace-pre-wrap">{post.content}</p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Unread Messages Waiting + Pending Requests + Friends Online */}
              <div className="lg:col-span-4 space-y-6">
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#212529]">Messages Waiting</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab('chat')}
                      className="text-xs text-[#0d6efd] hover:underline cursor-pointer"
                    >
                      All Chats
                    </button>
                  </div>
                  <div className="divide-y divide-[#dee2e6]">
                    {unreadThreads.length === 0 ? (
                      <div className="p-4 text-xs text-[#6c757d]">All caught up! No unread messages.</div>
                    ) : (
                      unreadThreads.map((t) => (
                        <button
                          key={t.friend_id}
                          type="button"
                          onClick={() => openChatWith(t.friend_id)}
                          className="w-full p-3.5 text-left hover:bg-[#f8f9fa] flex items-start justify-between gap-2 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#212529] truncate">{t.display_name}</div>
                            <div className="text-xs text-[#495057] truncate mt-0.5">{t.last_message}</div>
                          </div>
                          <span className="px-2 py-0.5 bg-[#dc3545] text-white text-xs font-semibold rounded shrink-0">
                            {t.unread_count}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                {incomingRequests.length > 0 && (
                  <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                    <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] font-semibold text-sm text-[#212529]">
                      Incoming Friend Requests ({incomingRequests.length})
                    </div>
                    <div className="divide-y divide-[#dee2e6]">
                      {incomingRequests.map((req) => (
                        <div key={req.request_id} className="p-3.5 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[#212529] truncate">{req.display_name}</div>
                            <div className="text-xs text-[#6c757d]">@{req.username}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleAcceptRequest(req.request_id)}
                              className="px-2.5 py-1 bg-[#198754] hover:bg-[#157347] text-white text-xs font-medium rounded cursor-pointer"
                            >
                              Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeclineRequest(req.request_id)}
                              className="px-2.5 py-1 bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] text-xs font-medium rounded cursor-pointer"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#212529]">Friends ({friends.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        openUserProfile(currentUser.username);
                        loadPeople();
                      }}
                      className="text-xs text-[#0d6efd] hover:underline cursor-pointer"
                    >
                      Find People
                    </button>
                  </div>
                  <div className="divide-y divide-[#dee2e6]">
                    {friends.length === 0 ? (
                      <div className="p-4 text-xs text-[#6c757d]">No friends yet — head to Profile to add friends.</div>
                    ) : (
                      friends.map((f) => (
                        <div key={f.id} className="p-3 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openUserProfile(f.username)}
                            className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
                          >
                            <span className="w-7 h-7 rounded bg-[#e9ecef] border border-[#ced4da] text-[#212529] text-xs font-semibold inline-flex items-center justify-center shrink-0">
                              {getInitials(f.display_name)}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#212529] truncate">{f.display_name}</div>
                              <div className="text-[11px] text-[#6c757d]">
                                {f.is_online ? (
                                  <span className="text-[#198754] font-medium">Online</span>
                                ) : (
                                  <span>Offline</span>
                                )}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => openChatWith(f.id)}
                            className="px-2.5 py-1 text-xs bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded cursor-pointer"
                          >
                            Chat
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== 2. PUBLIC & FRIENDS FEED TAB ==================== */}
        {activeTab === 'feed' && (
          <div className="max-w-3xl mx-auto space-y-6">
            {/* Composer */}
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] font-semibold text-sm text-[#212529]">
                New Post
              </div>
              <form onSubmit={handleCreatePost} className="p-4 space-y-3">
                <textarea
                  rows={3}
                  maxLength={1000}
                  value={newPostContent}
                  onChange={(e) => setNewPostContent(e.target.value)}
                  placeholder="Write something to share..."
                  className={inputClass}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <select
                      value={newPostVisibility}
                      onChange={(e) => setNewPostVisibility(e.target.value as 'public' | 'friends')}
                      className="bg-white border border-[#ced4da] rounded px-2.5 py-1.5 text-xs text-[#212529]"
                    >
                      <option value="public">Public (Everyone)</option>
                      <option value="friends">Friends Only</option>
                    </select>
                    <span className="text-xs text-[#6c757d]">{newPostContent.length}/1000</span>
                  </div>
                  <button
                    type="submit"
                    disabled={posting || !newPostContent.trim()}
                    className="px-4 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-50 text-white text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {posting ? 'Posting...' : 'Post'}
                  </button>
                </div>
              </form>
            </div>

            {/* Feed Scope Tabs */}
            <div className="flex items-center justify-between border-b border-[#dee2e6]">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setFeedScope('friends')}
                  className={`px-4 py-2 text-sm rounded-t border -mb-px cursor-pointer ${
                    feedScope === 'friends'
                      ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                      : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                  }`}
                >
                  Friends Feed
                </button>
                <button
                  type="button"
                  onClick={() => setFeedScope('public')}
                  className={`px-4 py-2 text-sm rounded-t border -mb-px cursor-pointer ${
                    feedScope === 'public'
                      ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                      : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                  }`}
                >
                  All Public Posts
                </button>
              </div>
              <button
                type="button"
                onClick={() => loadFeed(feedScope)}
                className="px-2.5 py-1 mb-1.5 text-xs bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] rounded inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Refresh
              </button>
            </div>

            {/* Posts List */}
            <div className="space-y-4">
              {feedPosts.length === 0 ? (
                <div className="bg-white border border-[#dee2e6] rounded-md p-8 text-center text-sm text-[#6c757d]">
                  No posts in this feed yet. Add more friends or switch to <strong>All Public Posts</strong>.
                </div>
              ) : (
                feedPosts.map((post) => (
                  <article key={post.id} className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                    <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="w-8 h-8 rounded bg-white border border-[#ced4da] text-[#212529] text-xs font-semibold inline-flex items-center justify-center">
                          {getInitials(post.author_display_name)}
                        </span>
                        <div>
                          <button
                            type="button"
                            onClick={() => openUserProfile(post.author_username)}
                            className="text-sm font-semibold text-[#212529] hover:text-[#0d6efd] cursor-pointer"
                          >
                            {post.author_display_name}
                          </button>
                          <div className="text-xs text-[#6c757d] flex items-center gap-2">
                            <span>@{post.author_username}</span>
                            <span>&middot;</span>
                            <span>{formatClockTime(post.created_at)}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                post.author_is_online
                                  ? 'bg-[#d1e7dd] text-[#0f5132]'
                                  : 'bg-[#e9ecef] text-[#6c757d]'
                              }`}
                            >
                              {post.author_is_online ? 'Online' : 'Offline'}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] rounded bg-white border border-[#dee2e6] text-[#495057]">
                          {post.visibility === 'public' ? (
                            <>
                              <Globe className="w-3 h-3" /> Public
                            </>
                          ) : (
                            <>
                              <Lock className="w-3 h-3" /> Friends
                            </>
                          )}
                        </span>
                        {post.can_delete && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePostId(post.id)}
                            className="p-1 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                            title="Delete post"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="p-4 text-sm text-[#212529] whitespace-pre-wrap leading-relaxed">
                      {post.content}
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================== 3. PROFILE & FRIENDS TAB ==================== */}
        {activeTab === 'profile' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Selected User Profile + Posts */}
            <div className="lg:col-span-7 space-y-6">
              {viewedProfile && (
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                    <span className="font-semibold text-sm text-[#212529]">
                      {viewedProfile.is_self ? 'My Profile' : `Profile · @${viewedProfile.username}`}
                    </span>
                    <div className="flex items-center gap-2">
                      {!viewedProfile.is_self && (
                        <button
                          type="button"
                          onClick={() => openUserProfile(currentUser.username)}
                          className="text-xs text-[#0d6efd] hover:underline cursor-pointer"
                        >
                          Back to My Profile
                        </button>
                      )}
                      {viewedProfile.is_self && !editingProfile && (
                        <button
                          type="button"
                          onClick={() => setEditingProfile(true)}
                          className="px-2.5 py-1 text-xs bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit Profile
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="p-5">
                    {editingProfile && viewedProfile.is_self ? (
                      <form onSubmit={handleSaveProfile} className="space-y-3.5">
                        <div>
                          <label className="block text-xs font-semibold text-[#495057] mb-1">Display Name</label>
                          <input
                            type="text"
                            required
                            maxLength={60}
                            value={editDisplayName}
                            onChange={(e) => setEditDisplayName(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#495057] mb-1">Bio</label>
                          <textarea
                            rows={3}
                            maxLength={280}
                            value={editBio}
                            onChange={(e) => setEditBio(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-[#495057] mb-1">Location</label>
                          <input
                            type="text"
                            maxLength={80}
                            value={editLocation}
                            onChange={(e) => setEditLocation(e.target.value)}
                            className={inputClass}
                          />
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="submit"
                            disabled={savingProfile}
                            className="px-3.5 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-xs font-medium rounded cursor-pointer"
                          >
                            {savingProfile ? 'Saving...' : 'Save Changes'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProfile(false)}
                            className="px-3 py-1.5 bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] text-xs font-medium rounded cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-4">
                          <div className="flex items-center gap-3.5">
                            <div className="w-12 h-12 rounded bg-[#e9ecef] border border-[#ced4da] text-[#212529] text-base font-semibold flex items-center justify-center shrink-0">
                              {getInitials(viewedProfile.display_name)}
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <h2 className="text-lg font-semibold text-[#212529]">{viewedProfile.display_name}</h2>
                                <span
                                  className={`px-2 py-0.5 rounded text-xs font-medium ${
                                    viewedProfile.is_online
                                      ? 'bg-[#d1e7dd] text-[#0f5132]'
                                      : 'bg-[#e9ecef] text-[#6c757d]'
                                  }`}
                                >
                                  {viewedProfile.is_online ? 'Online' : 'Offline'}
                                </span>
                              </div>
                              <div className="text-xs text-[#6c757d]">
                                @{viewedProfile.username} &middot; {viewedProfile.friends_count} friend
                                {viewedProfile.friends_count === 1 ? '' : 's'}
                              </div>
                            </div>
                          </div>

                          {/* Relationship Actions when viewing another user */}
                          {!viewedProfile.is_self && (
                            <div className="flex items-center gap-2">
                              {viewedProfile.relationship === 'friends' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openChatWith(viewedProfile.id)}
                                    className="px-3 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5" /> Message
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveFriend(viewedProfile.id)}
                                    className="px-3 py-1.5 bg-white hover:bg-[#f8d7da] text-[#dc3545] border border-[#f5c2c7] text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <UserMinus className="w-3.5 h-3.5" /> Unfriend
                                  </button>
                                </>
                              )}
                              {viewedProfile.relationship === 'none' && (
                                <button
                                  type="button"
                                  onClick={() => handleSendFriendRequest(viewedProfile.id)}
                                  className="px-3 py-1.5 bg-[#198754] hover:bg-[#157347] text-white text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <UserPlus className="w-3.5 h-3.5" /> Add Friend
                                </button>
                              )}
                              {viewedProfile.relationship === 'outgoing_pending' && viewedProfile.pending_request_id && (
                                <button
                                  type="button"
                                  onClick={() => handleDeclineRequest(viewedProfile.pending_request_id!)}
                                  className="px-3 py-1.5 bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] text-xs font-medium rounded cursor-pointer"
                                >
                                  Cancel Request
                                </button>
                              )}
                              {viewedProfile.relationship === 'incoming_pending' && viewedProfile.pending_request_id && (
                                <button
                                  type="button"
                                  onClick={() => handleAcceptRequest(viewedProfile.pending_request_id!)}
                                  className="px-3 py-1.5 bg-[#198754] hover:bg-[#157347] text-white text-xs font-medium rounded inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <UserCheck className="w-3.5 h-3.5" /> Accept Request
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {viewedProfile.bio ? (
                          <p className="text-sm text-[#212529]">{viewedProfile.bio}</p>
                        ) : (
                          <p className="text-sm text-[#6c757d] italic">No bio written yet.</p>
                        )}

                        <div className="flex flex-wrap gap-4 text-xs text-[#6c757d] pt-2 border-t border-[#dee2e6]">
                          {viewedProfile.location && (
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5" /> {viewedProfile.location}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> Joined {formatRelativeTime(viewedProfile.created_at)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* User's Posts */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] font-semibold text-sm text-[#212529]">
                  Posts ({viewedProfilePosts.length})
                </div>
                <div className="divide-y divide-[#dee2e6]">
                  {viewedProfilePosts.length === 0 ? (
                    <div className="p-6 text-sm text-[#6c757d] text-center">No visible posts yet.</div>
                  ) : (
                    viewedProfilePosts.map((post) => (
                      <div key={post.id} className="p-4 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-[#6c757d]">
                          <span>
                            {formatClockTime(post.created_at)} &middot; {post.visibility === 'public' ? 'Public' : 'Friends Only'}
                          </span>
                          {post.can_delete && (
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePostId(post.id)}
                              className="text-[#dc3545] hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                        <p className="text-sm text-[#212529] whitespace-pre-wrap">{post.content}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Right: Friends Directory, Requests & Find People */}
            <div className="lg:col-span-5 space-y-6">
              {incomingRequests.length > 0 && (
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-3 bg-[#fff3cd] border-b border-[#ffecb5] font-semibold text-sm text-[#664d03]">
                    Friend Requests ({incomingRequests.length})
                  </div>
                  <div className="divide-y divide-[#dee2e6]">
                    {incomingRequests.map((req) => (
                      <div key={req.request_id} className="p-3.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openUserProfile(req.username)}
                          className="text-left min-w-0 cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-[#212529] truncate">{req.display_name}</div>
                          <div className="text-xs text-[#6c757d]">@{req.username}</div>
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleAcceptRequest(req.request_id)}
                            className="px-2.5 py-1 bg-[#198754] hover:bg-[#157347] text-white text-xs font-medium rounded inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Accept
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeclineRequest(req.request_id)}
                            className="px-2 py-1 bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] text-xs rounded cursor-pointer"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Discover People */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] font-semibold text-sm text-[#212529] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0d6efd]" /> Find People
                </div>
                <div className="p-3 border-b border-[#dee2e6]">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      loadPeople(peopleSearch);
                    }}
                    className="flex gap-2"
                  >
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#6c757d] absolute left-2.5 top-2.5" />
                      <input
                        type="text"
                        value={peopleSearch}
                        onChange={(e) => {
                          setPeopleSearch(e.target.value);
                          loadPeople(e.target.value);
                        }}
                        placeholder="Search by name or @username..."
                        className="w-full bg-white border border-[#ced4da] rounded pl-8 pr-3 py-1.5 text-xs text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                      />
                    </div>
                  </form>
                </div>
                <div className="divide-y divide-[#dee2e6]">
                  {discoverPeople.length === 0 ? (
                    <div className="p-4 text-xs text-[#6c757d] text-center">No other users found.</div>
                  ) : (
                    discoverPeople.map((person) => (
                      <div key={person.id} className="p-3.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openUserProfile(person.username)}
                          className="text-left min-w-0 cursor-pointer"
                        >
                          <div className="text-sm font-semibold text-[#212529] hover:text-[#0d6efd] truncate">
                            {person.display_name}
                          </div>
                          <div className="text-xs text-[#6c757d] truncate">
                            @{person.username} {person.location ? `· ${person.location}` : ''}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSendFriendRequest(person.id)}
                          className="px-2.5 py-1 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-xs font-medium rounded inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <UserPlus className="w-3 h-3" /> Add
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Outgoing Pending */}
              {outgoingRequests.length > 0 && (
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] font-semibold text-sm text-[#212529]">
                    Sent Requests ({outgoingRequests.length})
                  </div>
                  <div className="divide-y divide-[#dee2e6]">
                    {outgoingRequests.map((req) => (
                      <div key={req.request_id} className="p-3 flex items-center justify-between gap-2">
                        <div className="text-xs">
                          <span className="font-semibold text-[#212529]">{req.display_name}</span>{' '}
                          <span className="text-[#6c757d]">@{req.username}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeclineRequest(req.request_id)}
                          className="text-xs text-[#6c757d] hover:text-[#dc3545] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ==================== 4. ONLINE & OFFLINE CHAT TAB ==================== */}
        {activeTab === 'chat' && (
          <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[540px]">
            {/* Left Pane: Friends Threads */}
            <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-[#dee2e6] flex flex-col">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                <span className="font-semibold text-sm text-[#212529]">Friends Chat</span>
                <button
                  type="button"
                  onClick={loadThreads}
                  className="text-xs text-[#6c757d] hover:text-[#212529] cursor-pointer"
                  title="Refresh threads"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="divide-y divide-[#dee2e6] overflow-y-auto flex-1">
                {threads.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#6c757d]">
                    Add friends from the <strong>Profile</strong> tab to start chatting.
                  </div>
                ) : (
                  threads.map((t) => {
                    const active = selectedFriendId === t.friend_id;
                    return (
                      <button
                        key={t.friend_id}
                        type="button"
                        onClick={() => openChatWith(t.friend_id)}
                        className={`w-full p-3.5 text-left flex items-start justify-between gap-2 transition-colors cursor-pointer ${
                          active ? 'bg-[#cfe2ff]/50' : 'hover:bg-[#f8f9fa]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded bg-[#e9ecef] border border-[#ced4da] text-[#212529] text-xs font-semibold inline-flex items-center justify-center shrink-0">
                            {getInitials(t.display_name)}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-semibold text-[#212529] truncate">{t.display_name}</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${
                                  t.is_online ? 'bg-[#d1e7dd] text-[#0f5132]' : 'bg-[#e9ecef] text-[#6c757d]'
                                }`}
                              >
                                {t.is_online ? 'Online' : 'Offline'}
                              </span>
                            </div>
                            <div className="text-xs text-[#6c757d] truncate mt-0.5">
                              {t.last_message
                                ? `${t.last_message_from_me ? 'You: ' : ''}${t.last_message}`
                                : 'No messages yet — say hi'}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          {t.last_message_at && (
                            <span className="text-[11px] text-[#6c757d]">{formatRelativeTime(t.last_message_at)}</span>
                          )}
                          {t.unread_count > 0 && (
                            <span className="px-1.5 py-0.5 bg-[#dc3545] text-white text-[10px] font-semibold rounded">
                              {t.unread_count}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Right Pane: Conversation View */}
            <div className="md:col-span-8 flex flex-col">
              {!activeChatFriend ? (
                <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#6c757d]">
                  <MessageSquare className="w-8 h-8 mb-2 text-[#adb5bd]" />
                  <div className="text-sm font-medium text-[#212529]">Select a friend to start chatting</div>
                  <p className="text-xs mt-1 max-w-sm">
                    Messages work whether your friend is online or offline — offline messages stay saved and appear as unread the next time they log in.
                  </p>
                </div>
              ) : (
                <>
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between gap-2">
                    <div>
                      <button
                        type="button"
                        onClick={() => openUserProfile(activeChatFriend.username)}
                        className="text-sm font-semibold text-[#212529] hover:text-[#0d6efd] cursor-pointer"
                      >
                        {activeChatFriend.display_name}
                      </button>
                      <div className="text-xs text-[#6c757d]">
                        @{activeChatFriend.username} &middot;{' '}
                        {activeChatFriend.is_online ? (
                          <span className="text-[#198754] font-medium">Online now</span>
                        ) : (
                          <span>
                            Offline — messages will be waiting when they log in
                            {activeChatFriend.last_seen_at ? ` (last seen ${formatRelativeTime(activeChatFriend.last_seen_at)})` : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Message Thread */}
                  <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[400px] bg-[#f8f9fa]">
                    {messages.length === 0 ? (
                      <div className="text-center text-xs text-[#6c757d] py-10">
                        No messages with {activeChatFriend.display_name} yet. Send the first message below.
                      </div>
                    ) : (
                      messages.map((m) => (
                        <div key={m.id} className={`flex ${m.from_me ? 'justify-end' : 'justify-start'}`}>
                          <div
                            className={`max-w-[78%] rounded-md px-3.5 py-2 text-sm border ${
                              m.from_me
                                ? 'bg-[#0d6efd] text-white border-[#0d6efd]'
                                : 'bg-white text-[#212529] border-[#dee2e6]'
                            }`}
                          >
                            <div className="whitespace-pre-wrap break-words">{m.body}</div>
                            <div
                              className={`text-[10px] mt-1 flex items-center justify-end gap-1.5 ${
                                m.from_me ? 'text-white/80' : 'text-[#6c757d]'
                              }`}
                            >
                              <span>{formatClockTime(m.created_at)}</span>
                              {m.from_me && <span>&middot; {m.is_read ? 'Seen' : 'Delivered'}</span>}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                    <div ref={chatBottomRef} />
                  </div>

                  {/* Message Composer */}
                  <form onSubmit={handleSendMessage} className="p-3 bg-white border-t border-[#dee2e6] flex gap-2">
                    <input
                      type="text"
                      maxLength={2000}
                      value={messageDraft}
                      onChange={(e) => setMessageDraft(e.target.value)}
                      placeholder={
                        activeChatFriend.is_online
                          ? `Message ${activeChatFriend.display_name}...`
                          : `Leave an offline message for ${activeChatFriend.display_name}...`
                      }
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={sendingMsg || !messageDraft.trim()}
                      className="px-4 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-50 text-white text-xs font-medium rounded inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Send
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Delete Post Confirmation Modal */}
      {confirmDeletePostId !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-[#212529]">Delete Post?</h3>
              <button
                type="button"
                onClick={() => setConfirmDeletePostId(null)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-4">
              <p className="text-sm text-[#495057]">This permanently removes your post from the feed.</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeletePostId(null)}
                  className="px-3 py-1.5 text-xs bg-white hover:bg-[#e9ecef] text-[#495057] border border-[#ced4da] rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => handleDeletePost(confirmDeletePostId)}
                  className="px-3.5 py-1.5 text-xs bg-[#dc3545] hover:bg-[#bb2d3b] text-white font-medium rounded cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
