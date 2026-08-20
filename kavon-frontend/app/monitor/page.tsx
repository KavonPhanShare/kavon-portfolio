'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Cpu,
  HardDrive,
  Activity,
  Thermometer,
  Clock,
  Server,
  Box,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Globe,
  Radio,
  Wifi,
  Network,
  ArrowDownRight,
  ArrowUpRight
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';

interface SystemMetrics {
  cpu_usage: number;
  cpu_cores: number[];
  ram_total_mb: number;
  ram_used_mb: number;
  ram_free_mb: number;
  ram_percent: number;
  disk_total_gb: number;
  disk_used_gb: number;
  disk_free_gb: number;
  disk_percent: number;
  cpu_temp_c: number;
  uptime_seconds: number;
  os: string;
  architecture: string;
}

interface NetworkInterface {
  interface: string;
  ip: string;
  bytes_sent_mb: number;
  bytes_recv_mb: number;
  packets_sent: number;
  packets_recv: number;
  errors: number;
  drops: number;
}

interface ExternalProbe {
  name: string;
  target: string;
  status: string;
  latency_ms: number;
}

interface NetworkData {
  total_bytes_sent_mb: number;
  total_bytes_recv_mb: number;
  total_packets_sent: number;
  total_packets_recv: number;
  interfaces: NetworkInterface[];
  external_probes: ExternalProbe[];
}

interface ContainerInfo {
  id: string;
  name: string;
  image: string;
  status: string;
  state: string;
  ports: string;
}

interface ServiceHealth {
  name: string;
  url: string;
  status: string;
  latency_ms: number;
}

interface HistoryPoint {
  time: string;
  cpu: number;
  ram: number;
}

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://kavon-api:8100';
};

export default function MonitorPage() {
  const [system, setSystem] = useState<SystemMetrics | null>(null);
  const [network, setNetwork] = useState<NetworkData | null>(null);
  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [services, setServices] = useState<ServiceHealth[]>([]);
  const [history, setHistory] = useState<HistoryPoint[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const formatUptime = (totalSeconds: number) => {
    const days = Math.floor(totalSeconds / (3600 * 24));
    const hours = Math.floor((totalSeconds % (3600 * 24)) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    if (days > 0) return `${days}d ${hours}h ${minutes}m`;
    if (hours > 0) return `${hours}h ${minutes}m`;
    return `${minutes}m`;
  };

  const fetchAllMetrics = async () => {
    setIsRefreshing(true);
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

    try {
      // 1. Fetch System Metrics
      const sysRes = await fetch(`${getApiBaseUrl()}/api/monitor/system`);
      if (sysRes.ok) {
        const sysData: SystemMetrics = await sysRes.json();
        setSystem(sysData);

        setHistory(prev => {
          const updated = [...prev, { time: now, cpu: sysData.cpu_usage, ram: sysData.ram_percent }];
          return updated.slice(-15);
        });
      }

      // 2. Fetch Network Metrics
      const netRes = await fetch(`${getApiBaseUrl()}/api/monitor/network`);
      if (netRes.ok) {
        const netData: NetworkData = await netRes.json();
        setNetwork(netData);
      }

      // 3. Fetch Containers
      const cRes = await fetch(`${getApiBaseUrl()}/api/monitor/containers`);
      if (cRes.ok) {
        const cData = await cRes.json();
        if (cData.containers) setContainers(cData.containers);
      }

      // 4. Fetch Services Health
      const sRes = await fetch(`${getApiBaseUrl()}/api/monitor/services`);
      if (sRes.ok) {
        const sData = await sRes.json();
        if (sData.services) setServices(sData.services);
      }
    } catch (e) {
      console.error('Failed to fetch monitor data', e);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAllMetrics();
    if (!autoRefresh) return;
    const interval = setInterval(fetchAllMetrics, 3500);
    return () => clearInterval(interval);
  }, [autoRefresh]);

  return (
    <div className="min-h-screen bg-slate-950 font-sans text-slate-100 p-4 sm:p-6 lg:p-10 selection:bg-blue-600 selection:text-white">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* --- HEADER --- */}
        <header className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 backdrop-blur-md shadow-xl">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl transition-colors"
              title="Back to Portfolio"
            >
              <ArrowLeft className="w-5 h-5" />
            </Link>

            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">Homelab & Network Monitor</h1>
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-blue-500/10 border border-blue-500/30 text-blue-400 rounded-md uppercase">
                  {system?.architecture || 'ARM64'}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">Real-time Raspberry Pi hardware, Network IO, Docker matrix & service health.</p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto justify-between sm:justify-end">
            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 ${
                autoRefresh
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${autoRefresh ? 'animate-pulse text-emerald-400' : ''}`} />
              {autoRefresh ? 'Live Polling On (3.5s)' : 'Polling Paused'}
            </button>

            <button
              onClick={fetchAllMetrics}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors shadow-sm disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </header>

        {/* --- GAUGES GRID --- */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {/* CPU USAGE */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>CPU Load</span>
              <Cpu className="w-4 h-4 text-blue-400" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-black text-white font-mono">{system ? `${system.cpu_usage}%` : '--'}</span>
              <span className="text-[10px] text-slate-400 font-mono">{system?.cpu_cores.length || 4} Cores</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-blue-500 h-full transition-all duration-500"
                style={{ width: `${system?.cpu_usage || 0}%` }}
              />
            </div>
          </div>

          {/* RAM USAGE */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Memory</span>
              <Activity className="w-4 h-4 text-purple-400" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-black text-white font-mono">{system ? `${system.ram_percent}%` : '--'}</span>
              <span className="text-[10px] text-slate-400 font-mono">{system ? `${system.ram_used_mb}MB` : '--'}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-purple-500 h-full transition-all duration-500"
                style={{ width: `${system?.ram_percent || 0}%` }}
              />
            </div>
          </div>

          {/* DISK STORAGE */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Storage</span>
              <HardDrive className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-black text-white font-mono">{system ? `${system.disk_percent}%` : '--'}</span>
              <span className="text-[10px] text-slate-400 font-mono">{system ? `${system.disk_used_gb}/${system.disk_total_gb}GB` : '--'}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-cyan-500 h-full transition-all duration-500"
                style={{ width: `${system?.disk_percent || 0}%` }}
              />
            </div>
          </div>

          {/* NETWORK TRAFFIC */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Net Bandwidth</span>
              <Wifi className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="space-y-1 font-mono">
              <div className="flex items-center justify-between text-xs text-emerald-400 font-bold">
                <span className="flex items-center gap-1"><ArrowDownRight className="w-3.5 h-3.5" /> Rx:</span>
                <span>{network ? `${network.total_bytes_recv_mb} MB` : '--'}</span>
              </div>
              <div className="flex items-center justify-between text-xs text-blue-400 font-bold">
                <span className="flex items-center gap-1"><ArrowUpRight className="w-3.5 h-3.5" /> Tx:</span>
                <span>{network ? `${network.total_bytes_sent_mb} MB` : '--'}</span>
              </div>
            </div>
            <p className="text-[10px] font-mono text-slate-500">{network?.interfaces.length || 0} active interfaces</p>
          </div>

          {/* CPU TEMPERATURE & UPTIME */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-3">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Temp & Uptime</span>
              <Thermometer className="w-4 h-4 text-amber-400" />
            </div>
            <div className="flex items-baseline justify-between font-mono">
              <span className="text-xl font-black text-amber-400">{system ? `${system.cpu_temp_c}°C` : '--'}</span>
              <span className="text-xs font-bold text-white">{system ? formatUptime(system.uptime_seconds) : '--'}</span>
            </div>
            <p className="text-[10px] font-mono text-slate-500">Thermal status nominal</p>
          </div>
        </section>

        {/* --- PERFORMANCE TRENDS CHART --- */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex justify-between items-center border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Real-Time Performance Trends</h2>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono">
              <span className="flex items-center gap-1.5 text-blue-400">
                <span className="w-2.5 h-2.5 bg-blue-500 rounded-full inline-block"></span> CPU %
              </span>
              <span className="flex items-center gap-1.5 text-purple-400">
                <span className="w-2.5 h-2.5 bg-purple-500 rounded-full inline-block"></span> RAM %
              </span>
            </div>
          </div>

          <div className="h-60 w-full pt-2">
            {history.length < 2 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                Gathering telemetry data...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="time" stroke="#64748b" fontSize={10} />
                  <YAxis domain={[0, 100]} stroke="#64748b" fontSize={10} unit="%" />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px', fontSize: '11px' }}
                    itemStyle={{ color: '#f8fafc' }}
                  />
                  <Line type="monotone" dataKey="cpu" stroke="#3b82f6" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="ram" stroke="#a855f7" strokeWidth={2.5} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* --- NETWORK INTERFACES & EXTERNAL PROBES GRID --- */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          
          {/* NETWORK INTERFACES MATRIX */}
          <section className="lg:col-span-2 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2">
                <Network className="w-4 h-4 text-emerald-400" />
                <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                  Network Interfaces ({network?.interfaces.length || 0})
                </h2>
              </div>
              <span className="text-[10px] font-mono text-slate-500 uppercase">Host Network IO</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] font-mono">
                    <th className="pb-2.5">Interface</th>
                    <th className="pb-2.5">IP Address</th>
                    <th className="pb-2.5">Received (Rx)</th>
                    <th className="pb-2.5">Sent (Tx)</th>
                    <th className="pb-2.5">Packets</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono">
                  {!network || network.interfaces.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-4 text-center text-slate-500 font-sans">
                        No network interfaces detected...
                      </td>
                    </tr>
                  ) : (
                    network.interfaces.map((iface, idx) => (
                      <tr key={idx} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 font-bold text-emerald-400">{iface.interface}</td>
                        <td className="py-3 text-slate-300 text-[11px]">{iface.ip}</td>
                        <td className="py-3 text-slate-400 text-[11px]">{iface.bytes_recv_mb} MB</td>
                        <td className="py-3 text-slate-400 text-[11px]">{iface.bytes_sent_mb} MB</td>
                        <td className="py-3 text-slate-500 text-[11px]">{iface.packets_recv.toLocaleString()} pkts</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* EXTERNAL PROBES & SERVICE HEALTH */}
          <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
              <Globe className="w-4 h-4 text-cyan-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">External Connectivity & DNS</h2>
            </div>

            <div className="space-y-3">
              {network?.external_probes.map((probe, idx) => (
                <div key={idx} className="p-3 bg-slate-950 border border-slate-800/80 rounded-xl flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-white">{probe.name}</h3>
                    <p className="text-[10px] font-mono text-slate-500">{probe.target}:53</p>
                  </div>

                  <div className="text-right flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-400">{probe.latency_ms}ms</span>
                    <span className={`px-2 py-0.5 text-[10px] font-semibold rounded-md uppercase ${
                      probe.status === 'online'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                        : 'bg-red-500/10 text-red-400 border border-red-500/30'
                    }`}>
                      {probe.status}
                    </span>
                  </div>
                </div>
              ))}

              <div className="pt-2 border-t border-slate-800">
                <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Homelab Services</h3>
                <div className="space-y-2">
                  {services.map((svc, idx) => (
                    <div key={idx} className="p-2.5 bg-slate-950 border border-slate-800/60 rounded-lg flex items-center justify-between text-xs font-mono">
                      <span className="text-slate-300">{svc.name}</span>
                      <span className="text-emerald-400 font-bold">{svc.latency_ms}ms</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>

        </div>

        {/* --- DOCKER CONTAINER MATRIX --- */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex justify-between items-center border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <Box className="w-4 h-4 text-blue-400" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Docker Containers Matrix ({containers.length})
              </h2>
            </div>
            <span className="text-[10px] font-mono text-slate-500 uppercase">Socket: /var/run/docker.sock</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] font-mono">
                  <th className="pb-2.5">Name</th>
                  <th className="pb-2.5">State</th>
                  <th className="pb-2.5">Image</th>
                  <th className="pb-2.5">Ports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono">
                {containers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-slate-500 font-sans">
                      No containers returned or socket initializing...
                    </td>
                  </tr>
                ) : (
                  containers.map(c => (
                    <tr key={c.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="py-3 font-bold text-white">{c.name}</td>
                      <td className="py-3">
                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded-md uppercase ${
                          c.state === 'running'
                            ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                            : 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                        }`}>
                          {c.state}
                        </span>
                      </td>
                      <td className="py-3 text-slate-400 text-[11px] truncate max-w-[180px]">{c.image}</td>
                      <td className="py-3 text-slate-400 text-[11px]">{c.ports}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

      </div>
    </div>
  );
}
