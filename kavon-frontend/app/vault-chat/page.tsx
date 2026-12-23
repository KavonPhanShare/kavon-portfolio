'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Lock,
  KeyRound,
  Send,
  Users,
  Eye,
  EyeOff,
  Copy,
  Check,
  Clock,
  Trash2,
  LogOut,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  User,
} from 'lucide-react';

interface VaultMember {
  id: string;
  display_name: string;
  is_me?: boolean;
  joined_at?: string;
}

interface VaultMessage {
  id: number;
  kind: 'message' | 'system';
  sender_id: string;
  sender_name: string;
  from_me: boolean;
  body: string;
  is_secret: boolean;
  created_at: string;
  expires_at: string;
  seconds_left: number;
}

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

const formatTime = (iso: string) => {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

const formatTtlLeft = (secs: number) => {
  if (secs < 60) return `${secs}s left`;
  return `${Math.ceil(secs / 60)}m left`;
};

const getInitials = (name: string) => {
  const parts = (name || '?').trim().split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (parts[0]?.slice(0, 2) || '?').toUpperCase();
};

export default function VaultChatPage() {
  const [checkingSession, setCheckingSession] = useState(true);
  const [joinedMember, setJoinedMember] = useState<VaultMember | null>(null);
  const [secondsRemaining, setSecondsRemaining] = useState(0);
  const [members, setMembers] = useState<VaultMember[]>([]);
  const [messages, setMessages] = useState<VaultMessage[]>([]);

  // Join Form State
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);

  // Room Composer & UI State
  const [draft, setDraft] = useState('');
  const [sendAsSecret, setSendAsSecret] = useState(true);
  const [ttlMinutes, setTtlMinutes] = useState<number>(15);
  const [sending, setSending] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastMsgCountRef = useRef<number>(0);

  const showBanner = (text: string, type: 'success' | 'error' = 'success') => {
    setBanner({ text, type });
    setTimeout(() => setBanner(null), 4000);
  };

  const syncRoomState = async (silentUnauthorized = false) => {
    try {
      const res = await vaultFetch('/api/vault-chat/state');
      if (res.ok) {
        const data = await res.json();
        setJoinedMember(data.member);
        setSecondsRemaining(data.seconds_remaining || 0);
        setMembers(data.members || []);
        const nextMessages: VaultMessage[] = data.messages || [];
        setMessages(nextMessages);
        if (nextMessages.length > lastMsgCountRef.current) {
          setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
        }
        lastMsgCountRef.current = nextMessages.length;
        return true;
      }
      if (res.status === 401) {
        if (!silentUnauthorized && joinedMember) {
          const data = await res.json().catch(() => ({}));
          setJoinError(data.detail || 'The hourly passcode rotated. Please enter the new code to reconnect.');
        }
        setJoinedMember(null);
        setMembers([]);
        setMessages([]);
      }
    } catch {
      // ignore transient poll errors
    }
    return false;
  };

  // Initial session check
  useEffect(() => {
    const init = async () => {
      await syncRoomState(true);
      setCheckingSession(false);
    };
    init();
  }, []);

  // Poll room messages & active members every 2.5s while connected
  useEffect(() => {
    if (!joinedMember) return;
    const pollId = setInterval(() => {
      syncRoomState(false);
    }, 2500);
    return () => clearInterval(pollId);
  }, [joinedMember?.id]);

  // Smooth 1-second local countdown tick
  useEffect(() => {
    if (!joinedMember) return;
    const tick = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(tick);
  }, [joinedMember?.id]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError('');
    setJoining(true);
    try {
      const res = await vaultFetch('/api/vault-chat/join', {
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
        setJoinedMember(data.member);
        setSecondsRemaining(data.seconds_remaining || 0);
        await syncRoomState(true);
      } else {
        setJoinError(data.detail || 'Invalid or expired hourly passcode.');
      }
    } catch {
      setJoinError('Could not reach the room server.');
    } finally {
      setJoining(false);
    }
  };

  const handleLeave = async () => {
    try {
      await vaultFetch('/api/vault-chat/leave', { method: 'POST' });
    } catch {}
    setJoinedMember(null);
    setMembers([]);
    setMessages([]);
    setRevealedIds({});
    window.location.href = '/vault-chat';
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    try {
      const res = await vaultFetch('/api/vault-chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          body: draft.trim(),
          is_secret: sendAsSecret,
          ttl_minutes: ttlMinutes,
        }),
      });
      const data = await res.json();
      if (res.ok && data.message) {
        setDraft('');
        setMessages((prev) => [...prev, data.message]);
        lastMsgCountRef.current += 1;
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 40);
      } else if (res.status === 401) {
        setJoinedMember(null);
        setJoinError(data.detail || 'Hourly room code rotated — please sign back in with the new code.');
      } else {
        showBanner(data.detail || 'Failed to send message.', 'error');
      }
    } catch {
      showBanner('Failed to send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleBurnMessage = async (msgId: number) => {
    try {
      const res = await vaultFetch(`/api/vault-chat/messages/${msgId}`, { method: 'DELETE' });
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== msgId));
        showBanner('Message permanently burned from memory.');
      }
    } catch {}
  };

  const handleCopySecret = async (msg: VaultMessage) => {
    try {
      await navigator.clipboard.writeText(msg.body);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 2000);
    } catch {
      showBanner('Could not copy to clipboard.', 'error');
    }
  };

  const toggleReveal = (id: number) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const inputClass =
    'w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25';

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] flex items-center justify-center text-sm text-[#6c757d]">
        Connecting to Team Secret Room...
      </div>
    );
  }

  // --- JOIN GATE ---
  if (!joinedMember) {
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
                Team Secret Chat Room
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
              <h1 className="text-base font-semibold text-[#212529]">Enter Ephemeral Team Room</h1>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-sm text-[#6c757d]">
                Enter your name and the current hourly access code from the Admin Portal to join the isolated team secret-sharing room.
              </p>

              {joinError && (
                <div className="rounded border border-[#f5c2c7] bg-[#f8d7da] text-[#842029] px-3.5 py-2.5 text-sm flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{joinError}</span>
                </div>
              )}

              <form onSubmit={handleJoin} className="space-y-4">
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
                  <label className="block text-xs font-semibold text-[#495057] mb-1">
                    Hourly Access Code *
                  </label>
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
                    Passcodes rotate automatically at the top of every hour.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={joining}
                  className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-60 text-white text-sm font-medium rounded cursor-pointer"
                >
                  {joining ? 'Verifying Code...' : 'Join Secret Room'}
                </button>
              </form>

              <div className="rounded border border-[#dee2e6] bg-[#f8f9fa] p-3 text-xs text-[#495057] space-y-1">
                <div className="font-semibold text-[#212529] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#198754]" /> Ephemeral RAM-Only Storage
                </div>
                <p>
                  Messages and secrets are kept strictly in server RAM, never written to disk or database backups, and auto-expire on schedule.
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // --- CONNECTED EPHEMERAL ROOM ---
  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529] pb-12">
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
              Team Secret Chat
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-mono bg-[#343a40] text-white border border-white/15">
              <Clock className="w-3.5 h-3.5 text-[#ffc107]" />
              Rotates in {formatCountdown(secondsRemaining)}
            </span>
            <span className="text-xs text-white/80 hidden md:inline">{joinedMember.display_name}</span>
            <button
              type="button"
              onClick={handleLeave}
              className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#dc3545] hover:bg-[#bb2d3b] rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Room
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-5">
        {banner && (
          <div
            className={`rounded border px-4 py-2.5 text-sm flex items-center gap-2 ${
              banner.type === 'success'
                ? 'bg-[#d1e7dd] border-[#badbcc] text-[#0f5132]'
                : 'bg-[#f8d7da] border-[#f5c2c7] text-[#842029]'
            }`}
          >
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Sidebar: Connected Members & Security Info */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                <span className="text-sm font-semibold text-[#212529] inline-flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#0d6efd]" />
                  Connected Members ({members.length})
                </span>
              </div>
              <div className="divide-y divide-[#dee2e6]">
                {members.map((m) => (
                  <div key={m.id} className="px-4 py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded bg-[#e9ecef] border border-[#ced4da] text-[#212529] text-xs font-semibold inline-flex items-center justify-center shrink-0">
                        {getInitials(m.display_name)}
                      </span>
                      <span className="text-sm font-medium text-[#212529] truncate">
                        {m.display_name}
                        {m.is_me && <span className="text-xs text-[#6c757d] ml-1">(you)</span>}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-[#d1e7dd] text-[#0f5132] shrink-0">
                      Online
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] text-sm font-semibold text-[#212529] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#198754]" />
                Room Security Controls
              </div>
              <ul className="p-4 space-y-2 text-xs text-[#495057]">
                <li>&bull; <strong>RAM-Only:</strong> Nothing is saved to SQLite or disk backups.</li>
                <li>&bull; <strong>Hourly Rotation:</strong> Access code rotates every hour and kicks old sessions.</li>
                <li>&bull; <strong>Masked Secrets:</strong> Toggle &ldquo;Send as Masked Secret&rdquo; to hide passwords behind a Reveal/Copy box.</li>
                <li>&bull; <strong>Auto-Expire:</strong> Every message self-destructs automatically when its TTL ends (or burn it immediately).</li>
              </ul>
            </div>
          </aside>

          {/* Right Main Pane: Live Ephemeral Chat */}
          <section className="lg:col-span-8 bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden flex flex-col min-h-[560px]">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#212529]">Shared Secret Channel</h2>
                <p className="text-xs text-[#6c757d]">
                  Everyone who entered this hour&apos;s access code can send &amp; receive messages here.
                </p>
              </div>
              <span className="text-xs text-[#6c757d] font-mono">
                {messages.filter((m) => m.kind === 'message').length} active message(s)
              </span>
            </div>

            {/* Messages Area */}
            <div className="flex-1 p-4 space-y-3 overflow-y-auto max-h-[430px] bg-[#f8f9fa]">
              {messages.length === 0 ? (
                <div className="text-center text-sm text-[#6c757d] py-12">
                  Room is empty. Share a note or masked secret below.
                </div>
              ) : (
                messages.map((msg) => {
                  if (msg.kind === 'system') {
                    return (
                      <div key={msg.id} className="text-center">
                        <span className="inline-block px-3 py-1 rounded bg-[#e9ecef] text-[#495057] text-xs">
                          {msg.body} &middot; {formatTime(msg.created_at)}
                        </span>
                      </div>
                    );
                  }

                  const isRevealed = !!revealedIds[msg.id];
                  return (
                    <div key={msg.id} className={`flex ${msg.from_me ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[85%] rounded-md border p-3 text-sm ${
                          msg.from_me
                            ? 'bg-white border-[#86b7fe]'
                            : 'bg-white border-[#dee2e6]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4 mb-1.5 text-xs">
                          <span className="font-semibold text-[#212529]">
                            {msg.sender_name}
                            {msg.from_me && <span className="text-[#0d6efd] ml-1">(You)</span>}
                          </span>
                          <div className="flex items-center gap-2 text-[#6c757d]">
                            <span>{formatTime(msg.created_at)}</span>
                            <span className="px-1.5 py-0.5 rounded bg-[#f8f9fa] border border-[#dee2e6] text-[10px] font-mono">
                              {formatTtlLeft(msg.seconds_left)}
                            </span>
                            {msg.from_me && (
                              <button
                                type="button"
                                onClick={() => handleBurnMessage(msg.id)}
                                className="text-[#dc3545] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                                title="Burn message immediately"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>

                        {msg.is_secret ? (
                          <div className="rounded border border-[#ffecb5] bg-[#fff3cd]/60 p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#664d03]">
                              <span className="inline-flex items-center gap-1">
                                <Lock className="w-3 h-3" /> Masked Secret
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => toggleReveal(msg.id)}
                                  className="px-2 py-0.5 bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {isRevealed ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                                  {isRevealed ? 'Hide' : 'Reveal'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCopySecret(msg)}
                                  className="px-2 py-0.5 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {copiedId === msg.id ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                  {copiedId === msg.id ? 'Copied' : 'Copy'}
                                </button>
                              </div>
                            </div>
                            <div className="font-mono text-xs bg-white border border-[#dee2e6] rounded px-2.5 py-2 break-all whitespace-pre-wrap text-[#212529]">
                              {isRevealed ? msg.body : '••••••••••••••••••••••••'}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[#212529] whitespace-pre-wrap break-words">{msg.body}</div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {/* Composer */}
            <form onSubmit={handleSend} className="p-3.5 bg-white border-t border-[#dee2e6] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="inline-flex items-center gap-2 font-medium text-[#212529] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={sendAsSecret}
                    onChange={(e) => setSendAsSecret(e.target.checked)}
                    className="rounded border-[#ced4da]"
                  />
                  <Lock className="w-3.5 h-3.5 text-[#664d03]" />
                  Send as Masked Secret (Reveal / Copy box)
                </label>

                <div className="flex items-center gap-2">
                  <span className="text-[#6c757d]">Auto-expire:</span>
                  <select
                    value={ttlMinutes}
                    onChange={(e) => setTtlMinutes(Number(e.target.value))}
                    className="bg-white border border-[#ced4da] rounded px-2 py-1 text-xs text-[#212529]"
                  >
                    <option value={1}>1 minute</option>
                    <option value={5}>5 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={60}>60 minutes</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type={sendAsSecret ? 'password' : 'text'}
                  maxLength={4000}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={
                    sendAsSecret
                      ? 'Paste password, API key, or secret...'
                      : 'Write a message to the team...'
                  }
                  className={inputClass}
                />
                <button
                  type="submit"
                  disabled={sending || !draft.trim()}
                  className="px-4 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-50 text-white text-xs font-medium rounded inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>
    </div>
  );
}
