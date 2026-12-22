'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  PiggyBank,
  PlusCircle,
  Trash2,
  Settings,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  PieChart,
  Layers,
  X
} from 'lucide-react';

interface CategoryBudget {
  category: string;
  allocated: number;
  spent: number;
  remaining: number;
  percentage: number;
}

interface FinanceSummary {
  currency: string;
  monthly_salary_baseline: number;
  savings_goal: number;
  total_income: number;
  total_expense: number;
  net_balance: number;
  savings_progress_pct: number;
  category_budgets: CategoryBudget[];
}

interface Transaction {
  id: number;
  type: 'income' | 'expense';
  title: string;
  amount: number;
  category: string;
  date: string;
  notes: string;
  created_at?: string;
}

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://kavon-api:8100';
};

export default function FinancePage() {
  const [activeTab, setActiveTab] = useState<'overview' | 'log' | 'budgets' | 'settings'>('overview');
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Forms
  const [txForm, setTxForm] = useState({
    type: 'expense' as 'income' | 'expense',
    title: '',
    amount: '',
    category: 'Food & Groceries',
    date: new Date().toISOString().split('T')[0],
    notes: ''
  });

  const [settingsForm, setSettingsForm] = useState({
    currency: '$',
    monthly_salary_baseline: '4500',
    savings_goal: '15000'
  });

  const [budgetForm, setBudgetForm] = useState({
    category: '',
    allocated_amount: ''
  });

  const showStatus = (text: string, type: 'success' | 'error' = 'success') => {
    setStatusMessage({ text, type });
    setTimeout(() => setStatusMessage(null), 4000);
  };

  const fetchFinanceData = async () => {
    try {
      const sumRes = await fetch(`${getApiBaseUrl()}/api/finance/summary`);
      if (sumRes.ok) {
        const sumData = await sumRes.json();
        setSummary(sumData);
        setSettingsForm({
          currency: sumData.currency || '$',
          monthly_salary_baseline: String(sumData.monthly_salary_baseline || 4500),
          savings_goal: String(sumData.savings_goal || 15000)
        });
      }

      const txRes = await fetch(`${getApiBaseUrl()}/api/finance/transactions`);
      if (txRes.ok) {
        const txData = await txRes.json();
        setTransactions(txData);
      }
    } catch (e) {
      showStatus('Failed to connect to backend API server.', 'error');
    }
  };

  useEffect(() => {
    fetchFinanceData();
  }, []);

  const handleCreateTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!txForm.title.trim() || !txForm.amount || parseFloat(txForm.amount) <= 0) {
      showStatus('Please enter a valid title and positive amount.', 'error');
      return;
    }

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/finance/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: txForm.type,
          title: txForm.title,
          amount: parseFloat(txForm.amount),
          category: txForm.category,
          date: txForm.date,
          notes: txForm.notes
        })
      });

      if (res.ok) {
        showStatus(`${txForm.type === 'income' ? 'Income' : 'Expense'} logged successfully!`);
        setTxForm({
          type: 'expense',
          title: '',
          amount: '',
          category: 'Food & Groceries',
          date: new Date().toISOString().split('T')[0],
          notes: ''
        });
        fetchFinanceData();
        setActiveTab('overview');
      } else {
        showStatus('Failed to log transaction.', 'error');
      }
    } catch (err) {
      showStatus('Error communicating with backend API.', 'error');
    }
  };

  const handleDeleteTransaction = async (id: number) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/finance/transactions/${id}`, {
        method: 'DELETE'
      });

      if (res.ok) {
        showStatus('Transaction deleted.');
        setConfirmDeleteId(null);
        fetchFinanceData();
      } else {
        showStatus('Failed to delete entry.', 'error');
      }
    } catch (err) {
      showStatus('Error deleting entry.', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/finance/settings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currency: settingsForm.currency,
          monthly_salary_baseline: parseFloat(settingsForm.monthly_salary_baseline) || 0,
          savings_goal: parseFloat(settingsForm.savings_goal) || 0
        })
      });

      if (res.ok) {
        showStatus('Financial settings updated!');
        fetchFinanceData();
      } else {
        showStatus('Failed to save settings.', 'error');
      }
    } catch (err) {
      showStatus('Error saving settings.', 'error');
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!budgetForm.category.trim() || !budgetForm.allocated_amount) return;

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/finance/budgets`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category: budgetForm.category,
          allocated_amount: parseFloat(budgetForm.allocated_amount) || 0
        })
      });

      if (res.ok) {
        showStatus(`Budget updated for ${budgetForm.category}!`);
        setBudgetForm({ category: '', allocated_amount: '' });
        fetchFinanceData();
      } else {
        showStatus('Failed to update budget.', 'error');
      }
    } catch (err) {
      showStatus('Error saving budget.', 'error');
    }
  };

  const curr = summary?.currency || '$';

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
            <h1 className="text-base font-semibold text-white">Personal Finance Manager</h1>
            <span className="px-2 py-0.5 text-xs font-mono bg-[#198754] text-white rounded">
              {curr}
            </span>
          </div>

          <button
            onClick={() => setActiveTab('log')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#198754] hover:bg-[#157347] rounded transition-colors cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" /> Log Transaction
          </button>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Status Flash Banner */}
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

        {/* --- KPI SUMMARY ROW --- */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-1">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Net Balance</span>
              <DollarSign className="w-4 h-4 text-[#198754]" />
            </div>
            <div className="text-2xl font-bold text-[#212529] font-mono">
              {curr}{(summary?.net_balance || 0).toLocaleString()}
            </div>
            <p className="text-xs text-[#6c757d]">Total income minus deductions</p>
          </div>

          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-1">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Total Salary &amp; Income</span>
              <TrendingUp className="w-4 h-4 text-[#0d6efd]" />
            </div>
            <div className="text-2xl font-bold text-[#0d6efd] font-mono">
              {curr}{(summary?.total_income || 0).toLocaleString()}
            </div>
            <p className="text-xs text-[#6c757d]">
              Baseline: {curr}{summary?.monthly_salary_baseline?.toLocaleString()}
            </p>
          </div>

          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-1">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Purchases &amp; Deductions</span>
              <TrendingDown className="w-4 h-4 text-[#dc3545]" />
            </div>
            <div className="text-2xl font-bold text-[#dc3545] font-mono">
              {curr}{(summary?.total_expense || 0).toLocaleString()}
            </div>
            <p className="text-xs text-[#6c757d]">Logged outflows</p>
          </div>

          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs space-y-2">
            <div className="flex justify-between items-center text-[#6c757d] text-xs font-semibold uppercase">
              <span>Savings Target</span>
              <PiggyBank className="w-4 h-4 text-[#6610f2]" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-2xl font-bold text-[#212529] font-mono">
                {summary?.savings_progress_pct || 0}%
              </span>
              <span className="text-xs text-[#6c757d] font-mono">
                Goal: {curr}{summary?.savings_goal?.toLocaleString()}
              </span>
            </div>
            <div className="w-full bg-[#e9ecef] h-2 rounded overflow-hidden">
              <div
                className="bg-[#198754] h-full transition-all duration-300"
                style={{ width: `${Math.min(summary?.savings_progress_pct || 0, 100)}%` }}
              />
            </div>
          </div>
        </section>

        {/* --- BOOTSTRAP NAV TABS --- */}
        <ul className="flex flex-wrap border-b border-[#dee2e6] text-sm font-medium">
          {[
            { id: 'overview', label: 'Overview', icon: PieChart },
            { id: 'log', label: 'Log Entry', icon: PlusCircle },
            { id: 'budgets', label: 'Budgets', icon: Layers },
            { id: 'settings', label: 'Settings', icon: Settings }
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <li key={tab.id}>
                <button
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 -mb-px rounded-t border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                      : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca] hover:border-[#e9ecef]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              </li>
            );
          })}
        </ul>

        {/* --- TAB CONTENT: OVERVIEW --- */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* CATEGORY BUDGET PROGRESS BARS */}
            <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden self-start">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex justify-between items-center">
                <h2 className="text-sm font-semibold text-[#212529]">Category Budgets</h2>
                <button
                  onClick={() => setActiveTab('budgets')}
                  className="text-xs text-[#0d6efd] hover:underline cursor-pointer"
                >
                  Manage
                </button>
              </div>

              <div className="p-4 space-y-4">
                {!summary || summary.category_budgets.length === 0 ? (
                  <p className="text-sm text-[#6c757d]">No category budgets configured yet.</p>
                ) : (
                  summary.category_budgets.map((b, idx) => (
                    <div key={idx} className="space-y-1">
                      <div className="flex justify-between text-xs font-medium">
                        <span className="text-[#212529]">{b.category}</span>
                        <span className="font-mono text-[#6c757d]">
                          {curr}{b.spent} / {curr}{b.allocated}
                        </span>
                      </div>

                      <div className="w-full bg-[#e9ecef] h-2.5 rounded overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            b.percentage > 100
                              ? 'bg-[#dc3545]'
                              : b.percentage > 85
                              ? 'bg-[#ffc107]'
                              : 'bg-[#198754]'
                          }`}
                          style={{ width: `${Math.min(b.percentage, 100)}%` }}
                        />
                      </div>

                      <div className="flex justify-between text-xs text-[#6c757d]">
                        <span>{b.percentage}% used</span>
                        <span className={b.remaining < 0 ? 'text-[#dc3545] font-semibold' : ''}>
                          {b.remaining >= 0
                            ? `${curr}${b.remaining} remaining`
                            : `${curr}${Math.abs(b.remaining)} over`}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* TRANSACTIONS TABLE */}
            <section className="lg:col-span-2 bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex justify-between items-center">
                <h2 className="text-sm font-semibold text-[#212529]">
                  Transaction Ledger ({transactions.length})
                </h2>
                <button
                  onClick={() => setActiveTab('log')}
                  className="px-2.5 py-1 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium rounded text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" /> Add Entry
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-xs font-semibold text-[#495057] uppercase">
                      <th className="py-2.5 px-4">Date</th>
                      <th className="py-2.5 px-4">Title</th>
                      <th className="py-2.5 px-4">Category</th>
                      <th className="py-2.5 px-4 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dee2e6]">
                    {transactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#6c757d] text-sm">
                          No transactions recorded yet. Click &ldquo;Add Entry&rdquo; to log income or expenses.
                        </td>
                      </tr>
                    ) : (
                      transactions.map(tx => (
                        <tr key={tx.id} className="odd:bg-white even:bg-[#f8f9fa] hover:bg-[#e9ecef]/60">
                          <td className="py-2.5 px-4 font-mono text-xs text-[#6c757d] whitespace-nowrap">
                            {tx.date}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className="font-medium text-[#212529] block">{tx.title}</span>
                            {tx.notes && <span className="text-xs text-[#6c757d] block">{tx.notes}</span>}
                          </td>
                          <td className="py-2.5 px-4">
                            <span className="px-2 py-0.5 bg-[#e9ecef] text-[#495057] rounded text-xs">
                              {tx.category}
                            </span>
                          </td>
                          <td
                            className={`py-2.5 px-4 text-right font-mono font-semibold whitespace-nowrap ${
                              tx.type === 'income' ? 'text-[#198754]' : 'text-[#dc3545]'
                            }`}
                          >
                            {tx.type === 'income' ? '+' : '-'}{curr}{tx.amount.toLocaleString()}
                          </td>
                          <td className="py-2.5 px-4 text-center">
                            <button
                              onClick={() => setConfirmDeleteId(tx.id)}
                              className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded transition-colors cursor-pointer"
                              title="Delete Entry"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {/* --- TAB CONTENT: LOG ENTRY --- */}
        {activeTab === 'log' && (
          <section className="max-w-2xl mx-auto bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
              <h2 className="text-base font-semibold text-[#212529]">Log Salary Income or Purchase Deduction</h2>
              <p className="text-xs text-[#6c757d] mt-0.5">
                Record financial inflow (salary/freelance) or outflow (purchases/bills).
              </p>
            </div>

            <form onSubmit={handleCreateTransaction} className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTxForm({ ...txForm, type: 'income', category: 'Salary' })}
                  className={`py-2 px-4 font-medium rounded border flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    txForm.type === 'income'
                      ? 'bg-[#198754] text-white border-[#198754]'
                      : 'bg-white border-[#ced4da] text-[#495057] hover:bg-[#f8f9fa]'
                  }`}
                >
                  <TrendingUp className="w-4 h-4" /> Income / Salary (+)
                </button>
                <button
                  type="button"
                  onClick={() => setTxForm({ ...txForm, type: 'expense', category: 'Food & Groceries' })}
                  className={`py-2 px-4 font-medium rounded border flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                    txForm.type === 'expense'
                      ? 'bg-[#dc3545] text-white border-[#dc3545]'
                      : 'bg-white border-[#ced4da] text-[#495057] hover:bg-[#f8f9fa]'
                  }`}
                >
                  <TrendingDown className="w-4 h-4" /> Purchase / Deduction (-)
                </button>
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Title / Description *</label>
                <input
                  type="text"
                  required
                  placeholder={txForm.type === 'income' ? 'e.g. Software Engineering Salary' : 'e.g. Supermarket Grocery Purchase'}
                  value={txForm.title}
                  onChange={e => setTxForm({ ...txForm, title: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-[#212529] mb-1">Amount ({curr}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={txForm.amount}
                    onChange={e => setTxForm({ ...txForm, amount: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#212529] mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={txForm.date}
                    onChange={e => setTxForm({ ...txForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Category</label>
                <select
                  value={txForm.category}
                  onChange={e => setTxForm({ ...txForm, category: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                >
                  {txForm.type === 'income' ? (
                    <>
                      <option value="Salary">Salary</option>
                      <option value="Freelance">Freelance</option>
                      <option value="Investments">Investments</option>
                      <option value="Side Hustle">Side Hustle</option>
                      <option value="Other Income">Other Income</option>
                    </>
                  ) : (
                    <>
                      <option value="Housing & Rent">Housing &amp; Rent</option>
                      <option value="Food & Groceries">Food &amp; Groceries</option>
                      <option value="Utilities & Internet">Utilities &amp; Internet</option>
                      <option value="Transportation">Transportation</option>
                      <option value="Tech & Software">Tech &amp; Software</option>
                      <option value="Entertainment & Leisure">Entertainment &amp; Leisure</option>
                      <option value="Other Expense">Other Expense</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  placeholder="Additional context or transaction details..."
                  value={txForm.notes}
                  onChange={e => setTxForm({ ...txForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium rounded transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" /> Save {txForm.type === 'income' ? 'Income' : 'Expense'} Entry
              </button>
            </form>
          </section>
        )}

        {/* --- TAB CONTENT: BUDGETS --- */}
        {activeTab === 'budgets' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden self-start">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
                <h2 className="text-sm font-semibold text-[#212529]">Set Category Budget Limit</h2>
              </div>

              <form onSubmit={handleSaveBudget} className="p-4 space-y-4 text-sm">
                <div>
                  <label className="block font-medium text-[#212529] mb-1">Category Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Food & Groceries"
                    value={budgetForm.category}
                    onChange={e => setBudgetForm({ ...budgetForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#212529] mb-1">
                    Monthly Allocated Amount ({curr}) *
                  </label>
                  <input
                    type="number"
                    step="1"
                    required
                    placeholder="600"
                    value={budgetForm.allocated_amount}
                    onChange={e => setBudgetForm({ ...budgetForm, allocated_amount: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 font-mono"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium rounded transition-colors cursor-pointer"
                >
                  Save Budget Rule
                </button>
              </form>
            </section>

            <section className="lg:col-span-2 bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
                <h2 className="text-sm font-semibold text-[#212529]">Current Budget Thresholds</h2>
              </div>

              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {summary?.category_budgets.map((b, idx) => (
                  <div key={idx} className="p-4 bg-[#f8f9fa] border border-[#dee2e6] rounded space-y-1">
                    <div className="flex justify-between items-center">
                      <span className="font-semibold text-[#212529] text-sm">{b.category}</span>
                      <span className="font-mono text-[#198754] font-semibold text-sm">
                        {curr}{b.allocated}
                      </span>
                    </div>
                    <p className="text-xs text-[#6c757d] font-mono">
                      Current Spent: {curr}{b.spent} ({b.percentage}%)
                    </p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* --- TAB CONTENT: SETTINGS --- */}
        {activeTab === 'settings' && (
          <section className="max-w-xl mx-auto bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
              <h2 className="text-base font-semibold text-[#212529]">Financial Baseline Settings</h2>
              <p className="text-xs text-[#6c757d] mt-0.5">
                Configure currency symbol, baseline salary, and target savings goal.
              </p>
            </div>

            <form onSubmit={handleSaveSettings} className="p-5 space-y-4 text-sm">
              <div>
                <label className="block font-medium text-[#212529] mb-1">Currency Symbol *</label>
                <select
                  value={settingsForm.currency}
                  onChange={e => setSettingsForm({ ...settingsForm, currency: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 font-mono"
                >
                  <option value="$">$ (USD / JMD / AUD / CAD)</option>
                  <option value="JMD $">JMD $ (Jamaican Dollar)</option>
                  <option value="€">€ (Euro)</option>
                  <option value="£">£ (British Pound)</option>
                  <option value="¥">¥ (Yen / Yuan)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">
                  Monthly Salary Baseline ({curr}) *
                </label>
                <input
                  type="number"
                  step="100"
                  required
                  value={settingsForm.monthly_salary_baseline}
                  onChange={e => setSettingsForm({ ...settingsForm, monthly_salary_baseline: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-[#212529] mb-1">
                  Target Savings Goal ({curr}) *
                </label>
                <input
                  type="number"
                  step="500"
                  required
                  value={settingsForm.savings_goal}
                  onChange={e => setSettingsForm({ ...settingsForm, savings_goal: e.target.value })}
                  className="w-full px-3 py-2 bg-white border border-[#ced4da] rounded focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25 font-mono"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2 px-4 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium rounded transition-colors cursor-pointer"
              >
                Save Settings
              </button>
            </form>
          </section>
        )}
      </main>

      {/* Delete Confirmation Modal */}
      {confirmDeleteId !== null && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">Delete Transaction</h3>
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-sm text-[#495057]">
              Are you sure you want to delete this transaction entry?
            </div>
            <div className="px-4 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end gap-2">
              <button
                onClick={() => setConfirmDeleteId(null)}
                className="px-3 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteTransaction(confirmDeleteId)}
                className="px-3 py-1.5 text-sm font-medium bg-[#dc3545] hover:bg-[#bb2d3b] text-white rounded cursor-pointer"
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
