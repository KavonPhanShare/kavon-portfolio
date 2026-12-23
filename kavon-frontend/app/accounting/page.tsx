'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  FileSpreadsheet,
  PieChart,
  Plus,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  ArrowLeft,
  Settings,
  Search,
  ShieldCheck,
  Printer,
  X
} from 'lucide-react';

export interface Transaction {
  id: string | number;
  type: 'income' | 'expense';
  title: string;
  amount: number;
  category: string;
  date: string;
  notes?: string;
}

export interface BusinessProfile {
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  swiftBic: string;
  paymentLink: string;
}

const DEFAULT_PROFILE: BusinessProfile = {
  name: 'Your Name (Business Owner)',
  company: 'Your Business Name LLC',
  email: 'accounting@yourcompany.com',
  phone: '+1 (800) 555-0199',
  address: '100 Commercial Blvd, Suite 200, City, Country',
  bankName: 'Global Commercial Bank',
  accountName: 'Your Business Name LLC',
  accountNumber: '987-654-3210',
  swiftBic: 'BANKUS33XXX',
  paymentLink: 'https://pay.yourcompany.com'
};

const DEFAULT_TRANSACTIONS: Transaction[] = [
  { id: 1, type: 'income', title: 'Client Web Application Architecture Deliverable', amount: 4500.0, category: 'Software Engineering', date: '2026-09-01', notes: 'Sample client milestone' },
  { id: 2, type: 'expense', title: 'Cloud Infrastructure & High-Speed Internet', amount: 240.0, category: 'Hardware & Infrastructure', date: '2026-09-03', notes: 'Monthly server & hosting' },
  { id: 3, type: 'expense', title: 'Office Space & High-Speed Internet', amount: 120.0, category: 'Utilities & Internet', date: '2026-09-05', notes: 'ISP bill' },
  { id: 4, type: 'income', title: 'Database Optimization & Consulting Retainer', amount: 1850.0, category: 'Database Consulting', date: '2026-09-10', notes: 'Consulting services' },
  { id: 5, type: 'expense', title: 'Domain Registration & Cloud SSL Certificates', amount: 65.0, category: 'Tech & Hosting', date: '2026-09-12', notes: 'Annual security renewals' }
];

const ACCOUNT_CATEGORIES = [
  'Software Engineering',
  'Database Consulting',
  'Hardware & Infrastructure',
  'Utilities & Internet',
  'Tech & Hosting',
  'Housing & Rent',
  'Food & Groceries',
  'Transportation',
  'Legal & Conveyancing',
  'General Business Expenses'
];

export default function AccountingPage() {
  const [activeTab, setActiveTab] = useState<'dashboard' | 'expenses' | 'pnl' | 'remittance'>('dashboard');
  const [mode, setMode] = useState<'cloud' | 'local'>('cloud');
  const [profile, setProfile] = useState<BusinessProfile>(DEFAULT_PROFILE);
  const [transactions, setTransactions] = useState<Transaction[]>(DEFAULT_TRANSACTIONS);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | 'income' | 'expense'>('all');
  const [notification, setNotification] = useState<string | null>(null);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  // New Transaction Form State
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTx, setNewTx] = useState({
    type: 'expense' as 'income' | 'expense',
    title: '',
    amount: '',
    category: ACCOUNT_CATEGORIES[0],
    date: new Date().toISOString().split('T')[0],
    notes: ''
  });

  // Profile Edit Modal State
  const [showProfileModal, setShowProfileModal] = useState(false);

  useEffect(() => {
    try {
      const storedProfile = localStorage.getItem('open_qb_business_profile');
      if (storedProfile) {
        setProfile(JSON.parse(storedProfile));
      }
      const storedTx = localStorage.getItem('open_qb_transactions');
      if (storedTx) {
        const parsed = JSON.parse(storedTx);
        if (Array.isArray(parsed)) {
          setTransactions(parsed);
        }
      }
    } catch (e) {}

    fetchApiData();
  }, []);

  const showToast = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  const getApiOrigin = () => (typeof window !== 'undefined' ? window.location.origin : 'http://kavon-api:8100');

  const getCsrfToken = (): string => {
    if (typeof document === 'undefined') return '';
    const cookies = document.cookie.split('; ');
    for (const name of ['__Host-kavon_csrf', 'kavon_csrf']) {
      const match = cookies.find((c) => c.startsWith(`${name}=`));
      if (match) return decodeURIComponent(match.split('=').slice(1).join('='));
    }
    return '';
  };

  const fetchApiData = async () => {
    try {
      const origin = getApiOrigin();
      const meRes = await fetch(`${origin}/api/auth/me`, { credentials: 'include' });
      if (meRes.ok) {
        const pRes = await fetch(`${origin}/api/accounting/profile`, { credentials: 'include' });
        if (pRes.ok) {
          const pData = await pRes.json();
          setProfile((prev) => ({ ...prev, ...pData }));
        }
      }
      const tRes = await fetch(`${origin}/api/finance/transactions`);
      if (tRes.ok) {
        const tData = await tRes.json();
        if (Array.isArray(tData) && tData.length > 0) {
          setTransactions(tData);
          try {
            localStorage.setItem('open_qb_transactions', JSON.stringify(tData));
          } catch (e) {}
        }
      }
    } catch (e) {
      setMode('local');
    }
  };

  const handleSaveProfile = async (updated: BusinessProfile) => {
    setProfile(updated);
    try {
      localStorage.setItem('open_qb_business_profile', JSON.stringify(updated));
    } catch (e) {}

    try {
      const origin = getApiOrigin();
      const csrf = getCsrfToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (csrf) headers['X-CSRF-Token'] = csrf;
      const res = await fetch(`${origin}/api/accounting/profile`, {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify({
          name: updated.name,
          company: updated.company || '',
          email: updated.email || '',
          phone: updated.phone || '',
          address: updated.address || '',
          bank_name: updated.bankName || '',
          account_name: updated.accountName || '',
          account_number: updated.accountNumber || '',
          swift_bic: updated.swiftBic || '',
          payment_link: updated.paymentLink || ''
        })
      });
      if (res.ok) {
        showToast('Profile & bank details saved to database.');
      } else {
        showToast('Profile saved privately in browser storage.');
      }
    } catch (e) {
      showToast('Profile saved to local storage.');
    }
    setShowProfileModal(false);
  };

  const handleAddTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTx.title || !newTx.amount) return;

    const tx: Transaction = {
      id: Date.now(),
      type: newTx.type,
      title: newTx.title,
      amount: parseFloat(newTx.amount) || 0,
      category: newTx.category,
      date: newTx.date,
      notes: newTx.notes
    };

    const updated = [tx, ...transactions];
    setTransactions(updated);
    try {
      localStorage.setItem('open_qb_transactions', JSON.stringify(updated));
    } catch (e) {}

    try {
      const origin = getApiOrigin();
      await fetch(`${origin}/api/finance/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: tx.type,
          title: tx.title,
          amount: tx.amount,
          category: tx.category,
          date: tx.date,
          notes: tx.notes || ''
        })
      });
      showToast(`Saved ${tx.type === 'income' ? 'Income' : 'Expense'} entry to database.`);
      fetchApiData();
    } catch (err) {
      showToast(`Logged ${tx.type === 'income' ? 'Income' : 'Expense'}: $${tx.amount.toFixed(2)}`);
    }

    setShowAddModal(false);
    setNewTx({
      type: 'expense',
      title: '',
      amount: '',
      category: ACCOUNT_CATEGORIES[0],
      date: new Date().toISOString().split('T')[0],
      notes: ''
    });
  };

  const handleDeleteTransaction = async (id: string | number) => {
    const updated = transactions.filter(t => t.id !== id);
    setTransactions(updated);
    try {
      localStorage.setItem('open_qb_transactions', JSON.stringify(updated));
    } catch (e) {}

    try {
      const origin = getApiOrigin();
      await fetch(`${origin}/api/finance/transactions/${id}`, { method: 'DELETE' });
      showToast('Transaction removed from database.');
    } catch (e) {
      showToast('Transaction removed.');
    }
  };

  const handleClearLedgerConfirmed = () => {
    setTransactions([]);
    try {
      localStorage.setItem('open_qb_transactions', JSON.stringify([]));
    } catch (e) {}
    setShowClearConfirm(false);
    showToast('Cleared ledger. Ready for new entries.');
  };

  const handleLoadDemoData = () => {
    setTransactions(DEFAULT_TRANSACTIONS);
    try {
      localStorage.setItem('open_qb_transactions', JSON.stringify(DEFAULT_TRANSACTIONS));
    } catch (e) {}
    showToast('Loaded demo accounting transactions.');
  };

  // Import CSV Bank Statement
  const handleImportCsv = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const text = evt.target?.result as string;
        const lines = text.split('\n').filter(l => l.trim().length > 0);
        const imported: Transaction[] = [];

        lines.slice(1).forEach((line, idx) => {
          const parts = line.split(',');
          if (parts.length >= 3) {
            const date = parts[0].trim().replace(/"/g, '');
            const title = parts[1].trim().replace(/"/g, '');
            const val = parseFloat(parts[2].trim().replace(/"/g, '')) || 0;
            const category = parts[3] ? parts[3].trim().replace(/"/g, '') : 'General Business Expenses';

            imported.push({
              id: `csv-${Date.now()}-${idx}`,
              type: val >= 0 ? 'income' : 'expense',
              title: title || 'Imported Transaction',
              amount: Math.abs(val),
              category: category || 'General Business Expenses',
              date: date || new Date().toISOString().split('T')[0],
              notes: 'Imported via CSV Bank Statement'
            });
          }
        });

        if (imported.length > 0) {
          const combined = [...imported, ...transactions];
          setTransactions(combined);
          localStorage.setItem('open_qb_transactions', JSON.stringify(combined));
          showToast(`Successfully imported ${imported.length} bank transactions.`);
        }
      } catch (err) {
        showToast('Error parsing CSV file. Expected columns: Date, Description, Amount, Category');
      }
    };
    reader.readAsText(file);
  };

  // Export JSON Backup
  const handleExportBackup = () => {
    const dataStr = JSON.stringify({ transactions, profile, exportedAt: new Date().toISOString() }, null, 2);
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quickbooks_accounting_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Accounting ledger backup downloaded.');
  };

  // Calculations
  const totalRevenue = transactions.filter(t => t.type === 'income').reduce((acc, t) => acc + t.amount, 0);
  const totalExpenses = transactions.filter(t => t.type === 'expense').reduce((acc, t) => acc + t.amount, 0);
  const netOperatingProfit = totalRevenue - totalExpenses;
  const profitMargin = totalRevenue > 0 ? ((netOperatingProfit / totalRevenue) * 100).toFixed(1) : '0.0';

  const expenseByCategory = transactions
    .filter(t => t.type === 'expense')
    .reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount;
      return acc;
    }, {} as Record<string, number>);

  const incomeByCategory = transactions
    .filter(t => t.type === 'income')
    .reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount;
      return acc;
    }, {} as Record<string, number>);

  const filteredTransactions = transactions.filter(t => {
    const matchesSearch =
      !searchQuery ||
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      t.category.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || t.category === categoryFilter;
    const matchesType = typeFilter === 'all' || t.type === typeFilter;
    return matchesSearch && matchesCategory && matchesType;
  });

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529] pb-16">
      {/* Bootstrap Toast Alert */}
      {notification && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded bg-[#d1e7dd] border border-[#badbcc] text-[#0f5132] shadow-md no-print text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="font-medium">{notification}</span>
        </div>
      )}

      {/* --- BOOTSTRAP DARK NAVBAR --- */}
      <nav className="bg-[#212529] text-white border-b border-[#343a40] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Portfolio
            </Link>
            <span className="text-white/30">|</span>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#20c997]" />
              <h1 className="text-base font-semibold text-white">QuickBooks Online Accounting</h1>
            </div>
            <span className="px-2 py-0.5 text-xs bg-[#6c757d] text-white rounded hidden sm:inline">
              {mode === 'cloud' ? 'DB Connected' : 'Local Mode'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/invoice"
              className="px-3 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded transition-colors"
            >
              Client Invoicing
            </Link>

            <button
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded transition-colors cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Bank Profile</span>
            </button>

            <button
              onClick={() => setShowAddModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#198754] hover:bg-[#157347] rounded transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Entry
            </button>
          </div>
        </div>
      </nav>

      {/* --- MAIN WORKSPACE --- */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* --- BANK REMITTANCE ALERT BAR --- */}
        <div className="p-4 rounded-md bg-white border border-[#dee2e6] border-l-4 border-l-[#198754] flex flex-col md:flex-row items-start md:items-center justify-between gap-3 no-print shadow-xs">
          <div className="flex items-center gap-3">
            <ShieldCheck className="w-5 h-5 text-[#198754] shrink-0" />
            <div className="text-sm">
              <div className="font-semibold text-[#212529] flex items-center gap-2">
                <span>Verified Remittance Account</span>
                <span className="text-xs px-2 py-0.5 rounded bg-[#d1e7dd] text-[#0f5132] font-medium">
                  Active
                </span>
              </div>
              <p className="text-xs text-[#495057] mt-0.5">
                Bank: <strong>{profile.bankName}</strong> &middot; Account #: <strong className="font-mono">{profile.accountNumber}</strong> &middot; Holder: <strong>{profile.accountName}</strong>
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowProfileModal(true)}
            className="px-3 py-1.5 text-xs font-medium text-[#198754] bg-white hover:bg-[#d1e7dd]/40 border border-[#198754] rounded transition-colors cursor-pointer shrink-0"
          >
            Update Bank Details
          </button>
        </div>

        {/* --- FINANCIAL KPIS --- */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print">
          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="flex items-center justify-between text-[#6c757d] text-xs font-semibold uppercase mb-1">
              <span>Gross Revenue</span>
              <TrendingUp className="w-4 h-4 text-[#198754]" />
            </div>
            <div className="text-2xl font-bold font-mono text-[#198754]">
              ${totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-[#6c757d] mt-1">Total collected earnings</div>
          </div>

          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="flex items-center justify-between text-[#6c757d] text-xs font-semibold uppercase mb-1">
              <span>Operating Expenses</span>
              <TrendingDown className="w-4 h-4 text-[#dc3545]" />
            </div>
            <div className="text-2xl font-bold font-mono text-[#dc3545]">
              ${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-[#6c757d] mt-1">Software, hosting, rent &amp; ops</div>
          </div>

          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="flex items-center justify-between text-[#6c757d] text-xs font-semibold uppercase mb-1">
              <span>Net Operating Profit</span>
              <DollarSign className="w-4 h-4 text-[#0d6efd]" />
            </div>
            <div className={`text-2xl font-bold font-mono ${netOperatingProfit >= 0 ? 'text-[#0d6efd]' : 'text-[#dc3545]'}`}>
              ${netOperatingProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-[#6c757d] mt-1">Revenue minus expenses</div>
          </div>

          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="flex items-center justify-between text-[#6c757d] text-xs font-semibold uppercase mb-1">
              <span>Net Profit Margin</span>
              <PieChart className="w-4 h-4 text-[#6c757d]" />
            </div>
            <div className="text-2xl font-bold font-mono text-[#212529]">{profitMargin}%</div>
            <div className="text-xs text-[#6c757d] mt-1">Operating profitability rate</div>
          </div>
        </div>

        {/* --- NAVIGATION TABS & TOOLS --- */}
        <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-4 border-b border-[#dee2e6] no-print">
          <ul className="flex flex-wrap text-sm font-medium">
            <li>
              <button
                onClick={() => setActiveTab('dashboard')}
                className={`px-4 py-2.5 -mb-px rounded-t border transition-colors cursor-pointer ${
                  activeTab === 'dashboard'
                    ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                    : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                }`}
              >
                General Ledger ({transactions.length})
              </button>
            </li>
            <li>
              <button
                onClick={() => setActiveTab('pnl')}
                className={`px-4 py-2.5 -mb-px rounded-t border transition-colors cursor-pointer ${
                  activeTab === 'pnl'
                    ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                    : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                }`}
              >
                Profit &amp; Loss Statement (P&amp;L)
              </button>
            </li>
          </ul>

          <div className="flex flex-wrap items-center gap-2 pb-2">
            <button
              onClick={() => setShowClearConfirm(true)}
              className="px-2.5 py-1.5 text-xs font-medium text-[#495057] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded transition-colors cursor-pointer"
              title="Clear ledger entries and start with a blank workspace"
            >
              Start Fresh
            </button>

            <button
              onClick={handleLoadDemoData}
              className="px-2.5 py-1.5 text-xs font-medium text-[#198754] bg-white hover:bg-[#d1e7dd]/40 border border-[#198754] rounded transition-colors cursor-pointer"
              title="Reload sample demo business entries"
            >
              Load Demo Data
            </button>

            <label className="px-2.5 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded cursor-pointer inline-flex items-center gap-1.5 transition-colors">
              <Upload className="w-3.5 h-3.5 text-[#198754]" />
              Import CSV
              <input type="file" accept=".csv" onChange={handleImportCsv} className="hidden" />
            </label>

            <button
              onClick={handleExportBackup}
              className="px-2.5 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0d6efd]" />
              Backup JSON
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: TRANSACTIONS & GENERAL LEDGER */}
        {/* ========================================================================= */}
        {activeTab === 'dashboard' && (
          <div className="space-y-4">
            {/* Search & Filter Card */}
            <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6c757d] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search entries by description or category..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={typeFilter}
                  onChange={e => setTypeFilter(e.target.value as any)}
                  className="bg-white border border-[#ced4da] text-sm text-[#212529] rounded px-3 py-1.5 focus:outline-none focus:border-[#86b7fe]"
                >
                  <option value="all">All Types</option>
                  <option value="income">Income Only (+)</option>
                  <option value="expense">Expenses Only (-)</option>
                </select>

                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="bg-white border border-[#ced4da] text-sm text-[#212529] rounded px-3 py-1.5 focus:outline-none focus:border-[#86b7fe]"
                >
                  <option value="all">All Categories</option>
                  {ACCOUNT_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Transactions Table */}
            <div className="overflow-x-auto rounded-md bg-white border border-[#dee2e6] shadow-xs">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-xs font-semibold uppercase text-[#495057]">
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Description / Payee</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dee2e6]">
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-[#6c757d]">
                        No transactions match your search filter.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map(tx => {
                      const isInc = tx.type === 'income';
                      return (
                        <tr key={tx.id} className="odd:bg-white even:bg-[#f8f9fa] hover:bg-[#e9ecef]/60">
                          <td className="py-3 px-4 font-mono text-xs text-[#6c757d] whitespace-nowrap">
                            {tx.date}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#212529]">{tx.title}</div>
                            {tx.notes && <div className="text-xs text-[#6c757d] mt-0.5">{tx.notes}</div>}
                          </td>
                          <td className="py-3 px-4">
                            <span className="text-xs px-2 py-0.5 rounded bg-[#e9ecef] text-[#495057]">
                              {tx.category}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs font-semibold px-2 py-0.5 rounded ${
                                isInc
                                  ? 'bg-[#d1e7dd] text-[#0f5132]'
                                  : 'bg-[#f8d7da] text-[#842029]'
                              }`}
                            >
                              {isInc ? 'Income' : 'Expense'}
                            </span>
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono font-semibold whitespace-nowrap ${
                              isInc ? 'text-[#198754]' : 'text-[#212529]'
                            }`}
                          >
                            {isInc ? '+' : '-'}${tx.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-center">
                            <button
                              onClick={() => handleDeleteTransaction(tx.id)}
                              className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded transition-colors cursor-pointer"
                              title="Delete Entry"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: PROFIT & LOSS STATEMENT (P&L) */}
        {/* ========================================================================= */}
        {activeTab === 'pnl' && (
          <div className="max-w-4xl mx-auto bg-white border border-[#dee2e6] rounded-md p-6 sm:p-10 shadow-xs space-y-6 print-shadow-none">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border-b border-[#dee2e6] pb-4 gap-4">
              <div>
                <h2 className="text-xl font-bold text-[#212529]">{profile.company || profile.name}</h2>
                <h3 className="text-sm font-semibold text-[#198754] mt-0.5">Profit and Loss Statement</h3>
                <p className="text-xs text-[#6c757d] mt-0.5">Period: Year-to-Date (Current Fiscal Cycle)</p>
              </div>

              <button
                onClick={() => window.print()}
                className="no-print px-3.5 py-1.5 text-xs font-medium text-white bg-[#212529] hover:bg-[#343a40] rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print P&amp;L Report
              </button>
            </div>

            {/* Income Breakdown Section */}
            <div className="space-y-2">
              <div className="flex justify-between items-center text-xs font-semibold uppercase text-[#495057] bg-[#f8f9fa] px-3 py-2 border-y border-[#dee2e6]">
                <span>1. Operating Revenue (Gross Income)</span>
                <span>Amount ($)</span>
              </div>
              {Object.keys(incomeByCategory).length === 0 ? (
                <p className="text-sm text-[#6c757d] italic py-2 px-3">No revenue entries recorded.</p>
              ) : (
                Object.entries(incomeByCategory).map(([cat, val]) => (
                  <div key={cat} className="flex justify-between text-sm py-1.5 px-3 border-b border-[#f1f3f5]">
                    <span className="text-[#495057]">{cat}</span>
                    <span className="font-mono text-[#212529]">
                      ${val.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                ))
              )}
              <div className="flex justify-between items-center text-sm font-bold text-[#212529] px-3 pt-2">
                <span>Total Revenue</span>
                <span className="font-mono text-[#198754]">
                  ${totalRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Expense Breakdown Section */}
            <div className="space-y-2 pt-2">
              <div className="flex justify-between items-center text-xs font-semibold uppercase text-[#495057] bg-[#f8f9fa] px-3 py-2 border-y border-[#dee2e6]">
                <span>2. Operating Expenses</span>
                <span>Amount ($)</span>
              </div>
              {Object.keys(expenseByCategory).length === 0 ? (
                <p className="text-sm text-[#6c757d] italic py-2 px-3">No expense entries recorded.</p>
              ) : (
                Object.entries(expenseByCategory).map(([cat, val]) => (
                  <div key={cat} className="flex justify-between text-sm py-1.5 px-3 border-b border-[#f1f3f5]">
                    <span className="text-[#495057]">{cat}</span>
                    <span className="font-mono text-[#212529]">
                      ${val.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                ))
              )}
              <div className="flex justify-between items-center text-sm font-bold text-[#212529] px-3 pt-2">
                <span>Total Operating Expenses</span>
                <span className="font-mono text-[#dc3545]">
                  ${totalExpenses.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            {/* Net Operating Income Summary */}
            <div className="p-4 rounded bg-[#f8f9fa] border-2 border-[#dee2e6] flex justify-between items-center">
              <div>
                <div className="text-sm font-bold uppercase text-[#212529]">Net Operating Income</div>
                <div className="text-xs text-[#6c757d]">Total Revenue minus Operating Expenses</div>
              </div>
              <div
                className={`text-2xl font-bold font-mono ${
                  netOperatingProfit >= 0 ? 'text-[#198754]' : 'text-[#dc3545]'
                }`}
              >
                ${netOperatingProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* MODAL: ADD RECORD ENTRY */}
      {/* ========================================================================= */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 no-print">
          <div className="max-w-md w-full bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex justify-between items-center">
              <h3 className="text-base font-semibold text-[#212529]">Record Accounting Entry</h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddTransaction} className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setNewTx({ ...newTx, type: 'income' })}
                  className={`py-2 rounded font-medium border transition-colors cursor-pointer ${
                    newTx.type === 'income'
                      ? 'bg-[#198754] text-white border-[#198754]'
                      : 'bg-white text-[#495057] border-[#ced4da] hover:bg-[#f8f9fa]'
                  }`}
                >
                  + Income (Revenue)
                </button>
                <button
                  type="button"
                  onClick={() => setNewTx({ ...newTx, type: 'expense' })}
                  className={`py-2 rounded font-medium border transition-colors cursor-pointer ${
                    newTx.type === 'expense'
                      ? 'bg-[#dc3545] text-white border-[#dc3545]'
                      : 'bg-white text-[#495057] border-[#ced4da] hover:bg-[#f8f9fa]'
                  }`}
                >
                  - Expense (Cost)
                </button>
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Description / Payee *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. AWS Cloud Hosting or Client Retainer"
                  value={newTx.title}
                  onChange={e => setNewTx({ ...newTx, title: e.target.value })}
                  className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#212529] mb-1">Amount ($) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="150.00"
                    value={newTx.amount}
                    onChange={e => setNewTx({ ...newTx, amount: e.target.value })}
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#212529] mb-1">Date</label>
                  <input
                    type="date"
                    value={newTx.date}
                    onChange={e => setNewTx({ ...newTx, date: e.target.value })}
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Chart of Account Category</label>
                <select
                  value={newTx.category}
                  onChange={e => setNewTx({ ...newTx, category: e.target.value })}
                  className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                >
                  {ACCOUNT_CATEGORIES.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Memo / Notes (Optional)</label>
                <input
                  type="text"
                  placeholder="Reference number or description"
                  value={newTx.notes}
                  onChange={e => setNewTx({ ...newTx, notes: e.target.value })}
                  className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-sm font-medium bg-[#198754] hover:bg-[#157347] text-white rounded cursor-pointer"
                >
                  Save Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: PROFILE & BANK REMITTANCE SETTINGS */}
      {/* ========================================================================= */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 no-print">
          <div className="max-w-xl w-full bg-white border border-[#dee2e6] rounded-md shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex justify-between items-center">
              <h3 className="text-base font-semibold text-[#212529]">Bank Remittance Profile Settings</h3>
              <button
                onClick={() => setShowProfileModal(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div className="p-3 bg-[#d1e7dd] border border-[#badbcc] rounded text-[#0f5132] flex items-start gap-2 text-xs">
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Remittance Profile:</strong> Bank account details configured here populate your invoices and remittance instructions.
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="block font-medium text-[#212529] mb-1">Company / Brand Name</label>
                  <input
                    type="text"
                    value={profile.company}
                    onChange={e => setProfile({ ...profile, company: e.target.value })}
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-[#212529] mb-1">Bank Name</label>
                    <input
                      type="text"
                      value={profile.bankName}
                      onChange={e => setProfile({ ...profile, bankName: e.target.value })}
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#212529] mb-1">Account Holder Name</label>
                    <input
                      type="text"
                      value={profile.accountName}
                      onChange={e => setProfile({ ...profile, accountName: e.target.value })}
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-[#212529] mb-1">Account Number</label>
                    <input
                      type="text"
                      value={profile.accountNumber}
                      onChange={e => setProfile({ ...profile, accountNumber: e.target.value })}
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#212529] mb-1">SWIFT / BIC Code</label>
                    <input
                      type="text"
                      value={profile.swiftBic}
                      onChange={e => setProfile({ ...profile, swiftBic: e.target.value })}
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529] font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#212529] mb-1">
                    Online Payment Link (PayPal, Stripe, Wise)
                  </label>
                  <input
                    type="url"
                    value={profile.paymentLink}
                    onChange={e => setProfile({ ...profile, paymentLink: e.target.value })}
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-[#212529]"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveProfile(profile)}
                className="px-4 py-1.5 text-sm font-medium text-white bg-[#198754] hover:bg-[#157347] rounded cursor-pointer"
              >
                Save Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: CLEAR LEDGER CONFIRMATION */}
      {showClearConfirm && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="w-full max-w-sm bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">Clear Ledger</h3>
              <button
                onClick={() => setShowClearConfirm(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-sm text-[#495057]">
              Start fresh with a blank accounting ledger? This clears current entries stored in your browser.
            </div>
            <div className="px-4 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end gap-2">
              <button
                onClick={() => setShowClearConfirm(false)}
                className="px-3 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleClearLedgerConfirmed}
                className="px-3 py-1.5 text-sm font-medium bg-[#dc3545] hover:bg-[#bb2d3b] text-white rounded cursor-pointer"
              >
                Clear Ledger
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
