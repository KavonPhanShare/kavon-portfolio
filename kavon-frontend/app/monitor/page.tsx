'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Cpu,
  HardDrive,
  Activity,
  Thermometer,
  Box,
  RefreshCw,
  ArrowLeft,
  Globe,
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
      console.error('Failed to fetch monitor data');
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
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529]">
      {/* Bootstrap Dark Navbar */}
      <nav className="bg-[#212529] text-white border-b border-[#343a40]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Portfolio
            </Link>
            <span className="text-white/30">|</span>
            <h1 className="text-base font-semibold text-white">Homelab &amp; Network Monitor</h1>
            <span className="px-2 py-0.5 text-xs font-mono bg-[#6c757d] text-white rounded">
              {system?.architecture || 'ARM64'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer ${
                autoRefresh
                  ? 'bg-[#198754] border-[#198754] text-white'
                  : 'bg-transparent border-white/30 text-white/80 hover:text-white'
              }`}
            >
              {autoRefresh ? 'Auto-Refresh: On (3.5s)' : 'Auto-Refresh: Paused'}
            </button>

            <button
              onClick={fetchAllMetrics}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} /> Refresh
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-[#212529]">System Overview</h2>
          <p className="text-sm text-[#6c757d]">
            Real-time Raspberry Pi hardware utilization, network IO, Docker containers, and service latency.
          </p>
        </div>

        {/* --- METRIC CARDS GRID --- */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {/* CPU USAGE */}
          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-2.5">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>CPU Load</span>
              <Cpu className="w-4 h-4 text-[#0d6efd]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#212529] font-mono">
                {system ? `${system.cpu_usage}%` : '--'}
              </span>
              <span className="text-xs text-[#6c757d] font-mono">
                {system?.cpu_cores.length || 4} Cores
              </span>
            </div>
            <div className="w-full bg-[#e9ecef] h-2 rounded overflow-hidden">
              <div
                className="bg-[#0d6efd] h-full transition-all duration-300"
                style={{ width: `${system?.cpu_usage || 0}%` }}
              />
            </div>
          </div>

          {/* RAM USAGE */}
          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-2.5">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Memory</span>
              <Activity className="w-4 h-4 text-[#6610f2]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#212529] font-mono">
                {system ? `${system.ram_percent}%` : '--'}
              </span>
              <span className="text-xs text-[#6c757d] font-mono">
                {system ? `${system.ram_used_mb} MB` : '--'}
              </span>
            </div>
            <div className="w-full bg-[#e9ecef] h-2 rounded overflow-hidden">
              <div
                className="bg-[#6610f2] h-full transition-all duration-300"
                style={{ width: `${system?.ram_percent || 0}%` }}
              />
            </div>
          </div>

          {/* DISK STORAGE */}
          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-2.5">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Storage</span>
              <HardDrive className="w-4 h-4 text-[#0dcaf0]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#212529] font-mono">
                {system ? `${system.disk_percent}%` : '--'}
              </span>
              <span className="text-xs text-[#6c757d] font-mono">
                {system ? `${system.disk_used_gb}/${system.disk_total_gb} GB` : '--'}
              </span>
            </div>
            <div className="w-full bg-[#e9ecef] h-2 rounded overflow-hidden">
              <div
                className="bg-[#0dcaf0] h-full transition-all duration-300"
                style={{ width: `${system?.disk_percent || 0}%` }}
              />
            </div>
          </div>

          {/* NETWORK TRAFFIC */}
          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-2">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Network IO</span>
              <Wifi className="w-4 h-4 text-[#198754]" />
            </div>
            <div className="space-y-1 font-mono text-xs">
              <div className="flex items-center justify-between text-[#198754] font-semibold">
                <span className="flex items-center gap-1">
                  <ArrowDownRight className="w-3.5 h-3.5" /> Rx:
                </span>
                <span>{network ? `${network.total_bytes_recv_mb} MB` : '--'}</span>
              </div>
              <div className="flex items-center justify-between text-[#0d6efd] font-semibold">
                <span className="flex items-center gap-1">
                  <ArrowUpRight className="w-3.5 h-3.5" /> Tx:
                </span>
                <span>{network ? `${network.total_bytes_sent_mb} MB` : '--'}</span>
              </div>
            </div>
            <p className="text-xs text-[#6c757d]">{network?.interfaces.length || 0} active interfaces</p>
          </div>

          {/* CPU TEMPERATURE & UPTIME */}
          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-2">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Temp &amp; Uptime</span>
              <Thermometer className="w-4 h-4 text-[#dc3545]" />
            </div>
            <div className="flex items-baseline justify-between font-mono">
              <span className="text-2xl font-bold text-[#212529]">
                {system ? `${system.cpu_temp_c}°C` : '--'}
              </span>
              <span className="text-xs font-semibold text-[#495057]">
                {system ? formatUptime(system.uptime_seconds) : '--'}
              </span>
            </div>
            <p className="text-xs text-[#6c757d]">Thermal status nominal</p>
          </div>
        </section>

        {/* --- PERFORMANCE TRENDS CHART --- */}
        <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap justify-between items-center gap-2">
            <h3 className="text-sm font-semibold text-[#212529] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#0d6efd]" />
              Real-Time Performance Trends
            </h3>
            <div className="flex items-center gap-4 text-xs font-mono">
              <span className="flex items-center gap-1.5 text-[#0d6efd] font-medium">
                <span className="w-2.5 h-2.5 bg-[#0d6efd] rounded-sm inline-block"></span> CPU %
              </span>
              <span className="flex items-center gap-1.5 text-[#6610f2] font-medium">
                <span className="w-2.5 h-2.5 bg-[#6610f2] rounded-sm inline-block"></span> RAM %
              </span>
            </div>
          </div>

          <div className="p-4 h-64 w-full">
            {history.length < 2 ? (
              <div className="h-full flex items-center justify-center text-sm text-[#6c757d]">
                Gathering telemetry samples...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={history}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#dee2e6" />
                  <XAxis dataKey="time" stroke="#6c757d" fontSize={11} />
                  <YAxis domain={[0, 100]} stroke="#6c757d" fontSize={11} unit="%" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#ffffff',
                      borderColor: '#dee2e6',
                      borderRadius: '6px',
                      fontSize: '12px',
                      color: '#212529'
                    }}
                  />
                  <Line type="monotone" dataKey="cpu" stroke="#0d6efd" strokeWidth={2} dot={false} isAnimationActive={false} />
                  <Line type="monotone" dataKey="ram" stroke="#6610f2" strokeWidth={2} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        {/* --- NETWORK INTERFACES & EXTERNAL PROBES GRID --- */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* NETWORK INTERFACES MATRIX */}
          <section className="lg:col-span-2 bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex justify-between items-center">
              <h3 className="text-sm font-semibold text-[#212529] flex items-center gap-2">
                <Network className="w-4 h-4 text-[#198754]" />
                Network Interfaces ({network?.interfaces.length || 0})
              </h3>
              <span className="text-xs text-[#6c757d]">Host Network IO</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-xs font-semibold text-[#495057] uppercase">
                    <th className="py-2.5 px-4">Interface</th>
                    <th className="py-2.5 px-4">IP Address</th>
                    <th className="py-2.5 px-4">Received (Rx)</th>
                    <th className="py-2.5 px-4">Sent (Tx)</th>
                    <th className="py-2.5 px-4">Packets</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dee2e6] font-mono text-xs">
                  {!network || network.interfaces.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-[#6c757d] font-sans text-sm">
                        No network interfaces detected.
                      </td>
                    </tr>
                  ) : (
                    network.interfaces.map((iface, idx) => (
                      <tr key={idx} className="odd:bg-white even:bg-[#f8f9fa] hover:bg-[#e9ecef]/60">
                        <td className="py-2.5 px-4 font-semibold text-[#212529]">{iface.interface}</td>
                        <td className="py-2.5 px-4 text-[#495057]">{iface.ip}</td>
                        <td className="py-2.5 px-4 text-[#495057]">{iface.bytes_recv_mb} MB</td>
                        <td className="py-2.5 px-4 text-[#495057]">{iface.bytes_sent_mb} MB</td>
                        <td className="py-2.5 px-4 text-[#6c757d]">{iface.packets_recv.toLocaleString()} pkts</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* EXTERNAL PROBES & SERVICE HEALTH */}
          <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
              <h3 className="text-sm font-semibold text-[#212529] flex items-center gap-2">
                <Globe className="w-4 h-4 text-[#0d6efd]" />
                External Connectivity &amp; DNS
              </h3>
            </div>

            <div className="p-4 space-y-4">
              <ul className="divide-y divide-[#dee2e6] border border-[#dee2e6] rounded">
                {network?.external_probes.map((probe, idx) => (
                  <li key={idx} className="px-3 py-2.5 bg-white flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium text-[#212529]">{probe.name}</div>
                      <div className="text-xs font-mono text-[#6c757d]">{probe.target}:53</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-[#495057]">{probe.latency_ms}ms</span>
                      <span
                        className={`px-2 py-0.5 text-xs font-semibold rounded capitalize ${
                          probe.status === 'online'
                            ? 'bg-[#d1e7dd] text-[#0f5132]'
                            : 'bg-[#f8d7da] text-[#842029]'
                        }`}
                      >
                        {probe.status}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <div>
                <h4 className="text-xs font-semibold text-[#6c757d] uppercase mb-2">Homelab Services</h4>
                <ul className="divide-y divide-[#dee2e6] border border-[#dee2e6] rounded text-xs font-mono">
                  {services.map((svc, idx) => (
                    <li key={idx} className="px-3 py-2 bg-white flex items-center justify-between">
                      <span className="text-[#212529]">{svc.name}</span>
                      <span className="text-[#198754] font-semibold">{svc.latency_ms}ms</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>

        {/* --- DOCKER CONTAINER MATRIX --- */}
        <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap justify-between items-center gap-2">
            <h3 className="text-sm font-semibold text-[#212529] flex items-center gap-2">
              <Box className="w-4 h-4 text-[#0d6efd]" />
              Docker Containers ({containers.length})
            </h3>
            <span className="text-xs font-mono text-[#6c757d]">/var/run/docker.sock</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-xs font-semibold text-[#495057] uppercase">
                  <th className="py-2.5 px-4">Name</th>
                  <th className="py-2.5 px-4">State</th>
                  <th className="py-2.5 px-4">Image</th>
                  <th className="py-2.5 px-4">Ports</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dee2e6] font-mono text-xs">
                {containers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-[#6c757d] font-sans text-sm">
                      No containers returned or socket initializing.
                    </td>
                  </tr>
                ) : (
                  containers.map(c => (
                    <tr key={c.id} className="odd:bg-white even:bg-[#f8f9fa] hover:bg-[#e9ecef]/60">
                      <td className="py-2.5 px-4 font-semibold text-[#212529]">{c.name}</td>
                      <td className="py-2.5 px-4">
                        <span
                          className={`px-2 py-0.5 text-xs font-semibold rounded capitalize ${
                            c.state === 'running'
                              ? 'bg-[#d1e7dd] text-[#0f5132]'
                              : 'bg-[#fff3cd] text-[#664d03]'
                          }`}
                        >
                          {c.state}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-[#495057] truncate max-w-[240px]">{c.image}</td>
                      <td className="py-2.5 px-4 text-[#6c757d]">{c.ports}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </div>
  );
}
