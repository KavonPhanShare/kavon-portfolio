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
  Calendar,
  Tag,
  CreditCard,
  CheckCircle2,
  AlertCircle,
  PieChart,
  ListOrdered,
  Layers,
  Sparkles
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
      // 1. Summary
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

      // 2. Transactions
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
    if (!confirm('Are you sure you want to delete this transaction entry?')) return;

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/finance/transactions/${id}`, {
        method: 'DELETE'
      });

      if (res.ok) {
        showStatus('Transaction deleted.');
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
    <div className="min-h-screen bg-slate-950 font-sans text-slate-100 p-4 sm:p-6 lg:p-10 selection:bg-emerald-600 selection:text-white">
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
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">Financial Control Center</h1>
                <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-md uppercase">
                  {curr} ACTIVE
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">Track salary income, purchase deductions, monthly budgets & savings progress.</p>
            </div>
          </div>

          {/* TABS NAVIGATION */}
          <div className="flex items-center gap-1.5 bg-slate-950 p-1.5 border border-slate-800 rounded-xl w-full md:w-auto overflow-x-auto">
            <button
              onClick={() => setActiveTab('overview')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === 'overview'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <PieChart className="w-3.5 h-3.5" /> Overview
            </button>
            <button
              onClick={() => setActiveTab('log')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === 'log'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <PlusCircle className="w-3.5 h-3.5" /> Log Entry
            </button>
            <button
              onClick={() => setActiveTab('budgets')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === 'budgets'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" /> Budgets
            </button>
            <button
              onClick={() => setActiveTab('settings')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                activeTab === 'settings'
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Settings className="w-3.5 h-3.5" /> Settings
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

        {/* --- FINANCIAL GAUGES SUMMARY ROW --- */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* NET BALANCE */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-2">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Net Surplus / Deficit</span>
              <DollarSign className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="text-3xl font-black text-white font-mono">
              {curr}{(summary?.net_balance || 0).toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-400">Total Income minus Total Deductions</p>
          </div>

          {/* TOTAL INCOME */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-2">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Total Salary & Income</span>
              <TrendingUp className="w-4 h-4 text-blue-400" />
            </div>
            <div className="text-3xl font-black text-blue-400 font-mono">
              {curr}{(summary?.total_income || 0).toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-400">Baseline Salary: {curr}{summary?.monthly_salary_baseline?.toLocaleString()}</p>
          </div>

          {/* TOTAL EXPENSES */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-2">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Purchases & Deductions</span>
              <TrendingDown className="w-4 h-4 text-amber-400" />
            </div>
            <div className="text-3xl font-black text-amber-400 font-mono">
              {curr}{(summary?.total_expense || 0).toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-400">Logged Outflows</p>
          </div>

          {/* SAVINGS TARGET PROGRESS */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-2">
            <div className="flex justify-between items-center text-slate-400 text-xs font-semibold uppercase tracking-wider">
              <span>Savings Target Goal</span>
              <PiggyBank className="w-4 h-4 text-purple-400" />
            </div>
            <div className="flex items-baseline justify-between">
              <span className="text-3xl font-black text-white font-mono">{summary?.savings_progress_pct || 0}%</span>
              <span className="text-[10px] text-slate-400 font-mono">{curr}{summary?.savings_goal?.toLocaleString()}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div
                className="bg-purple-500 h-full transition-all duration-500"
                style={{ width: `${summary?.savings_progress_pct || 0}%` }}
              />
            </div>
          </div>
        </section>

        {/* --- TAB CONTENT: OVERVIEW --- */}
        {activeTab === 'overview' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            
            {/* CATEGORY BUDGET PROGRESS BARS */}
            <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
              <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                <h2 className="text-sm font-bold text-white uppercase tracking-wider">Category Budgets</h2>
                <button onClick={() => setActiveTab('budgets')} className="text-xs text-emerald-400 hover:underline">
                  Manage
                </button>
              </div>

              <div className="space-y-4">
                {summary?.category_budgets.map((b, idx) => (
                  <div key={idx} className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-200">{b.category}</span>
                      <span className="font-mono text-slate-400">
                        {curr}{b.spent} / {curr}{b.allocated}
                      </span>
                    </div>

                    <div className="w-full bg-slate-950 h-2.5 rounded-full overflow-hidden border border-slate-800">
                      <div
                        className={`h-full transition-all duration-500 ${
                          b.percentage > 100
                            ? 'bg-red-500'
                            : b.percentage > 85
                            ? 'bg-amber-500'
                            : 'bg-emerald-500'
                        }`}
                        style={{ width: `${Math.min(b.percentage, 100)}%` }}
                      />
                    </div>

                    <div className="flex justify-between text-[10px] text-slate-500 font-mono">
                      <span>{b.percentage}% used</span>
                      <span className={b.remaining < 0 ? 'text-red-400 font-bold' : ''}>
                        {b.remaining >= 0 ? `${curr}${b.remaining} remaining` : `${curr}${Math.abs(b.remaining)} over`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* TRANSACTIONS MATRIX */}
            <section className="lg:col-span-2 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
              <div className="flex justify-between items-center border-b border-slate-800 pb-3">
                <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                  Transaction Ledger ({transactions.length})
                </h2>
                <button onClick={() => setActiveTab('log')} className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs flex items-center gap-1">
                  <PlusCircle className="w-3.5 h-3.5" /> Log Entry
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px] font-mono">
                      <th className="pb-2.5">Date</th>
                      <th className="pb-2.5">Title</th>
                      <th className="pb-2.5">Category</th>
                      <th className="pb-2.5 text-right">Amount</th>
                      <th className="pb-2.5 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {transactions.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500 font-sans">
                          No transaction records found. Click "Log Entry" to add salary or purchases.
                        </td>
                      </tr>
                    ) : (
                      transactions.map(tx => (
                        <tr key={tx.id} className="hover:bg-slate-800/30 transition-colors">
                          <td className="py-3 text-slate-400">{tx.date}</td>
                          <td className="py-3">
                            <span className="font-bold text-white block">{tx.title}</span>
                            {tx.notes && <span className="text-[10px] text-slate-500 font-sans block">{tx.notes}</span>}
                          </td>
                          <td className="py-3 text-slate-400">
                            <span className="px-2 py-0.5 bg-slate-800 rounded-md text-[10px]">{tx.category}</span>
                          </td>
                          <td className={`py-3 text-right font-bold ${tx.type === 'income' ? 'text-blue-400' : 'text-amber-400'}`}>
                            {tx.type === 'income' ? '+' : '-'}{curr}{tx.amount.toLocaleString()}
                          </td>
                          <td className="py-3 text-center">
                            <button
                              onClick={() => handleDeleteTransaction(tx.id)}
                              className="p-1 bg-slate-900 hover:bg-red-950/50 text-red-400 border border-slate-800 rounded-lg transition-colors"
                              title="Delete Entry"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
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
          <section className="max-w-2xl mx-auto bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl space-y-6">
            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Log Salary Income or Purchase Deduction</h2>
              <p className="text-xs text-slate-400">Record financial inflow (salary/side hustles) or outflow (purchases/bills).</p>
            </div>

            <form onSubmit={handleCreateTransaction} className="space-y-4 text-xs">
              {/* Type Switcher */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTxForm({ ...txForm, type: 'income', category: 'Salary' })}
                  className={`py-2.5 px-4 font-bold rounded-xl border flex items-center justify-center gap-2 transition-all ${
                    txForm.type === 'income'
                      ? 'bg-blue-600 text-white border-blue-500 shadow-md'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <TrendingUp className="w-4 h-4" /> Income / Salary (+)
                </button>
                <button
                  type="button"
                  onClick={() => setTxForm({ ...txForm, type: 'expense', category: 'Food & Groceries' })}
                  className={`py-2.5 px-4 font-bold rounded-xl border flex items-center justify-center gap-2 transition-all ${
                    txForm.type === 'expense'
                      ? 'bg-amber-600 text-white border-amber-500 shadow-md'
                      : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  <TrendingDown className="w-4 h-4" /> Purchase / Deduction (-)
                </button>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Title / Description *</label>
                <input
                  type="text"
                  required
                  placeholder={txForm.type === 'income' ? 'e.g. Software Engineering Salary' : 'e.g. Supermarket Grocery Purchase'}
                  value={txForm.title}
                  onChange={e => setTxForm({ ...txForm, title: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 text-white placeholder:text-slate-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Amount ({curr}) *</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="0.00"
                    value={txForm.amount}
                    onChange={e => setTxForm({ ...txForm, amount: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 text-white font-mono placeholder:text-slate-600"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Date *</label>
                  <input
                    type="date"
                    required
                    value={txForm.date}
                    onChange={e => setTxForm({ ...txForm, date: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 text-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Category</label>
                <select
                  value={txForm.category}
                  onChange={e => setTxForm({ ...txForm, category: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 text-white"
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
                      <option value="Housing & Rent">Housing & Rent</option>
                      <option value="Food & Groceries">Food & Groceries</option>
                      <option value="Utilities & Internet">Utilities & Internet</option>
                      <option value="Transportation">Transportation</option>
                      <option value="Tech & Software">Tech & Software</option>
                      <option value="Entertainment & Leisure">Entertainment & Leisure</option>
                      <option value="Other Expense">Other Expense</option>
                    </>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  placeholder="Additional context or transaction details..."
                  value={txForm.notes}
                  onChange={e => setTxForm({ ...txForm, notes: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 text-white placeholder:text-slate-600"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-md"
              >
                <PlusCircle className="w-4 h-4" /> Log {txForm.type === 'income' ? 'Income' : 'Expense'} Entry
              </button>
            </form>
          </section>
        )}

        {/* --- TAB CONTENT: BUDGETS --- */}
        {activeTab === 'budgets' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider border-b border-slate-800 pb-3">
                Set Category Budget Limit
              </h2>

              <form onSubmit={handleSaveBudget} className="space-y-4 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Category Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Food & Groceries"
                    value={budgetForm.category}
                    onChange={e => setBudgetForm({ ...budgetForm, category: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white placeholder:text-slate-600"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Monthly Allocated Amount ({curr}) *</label>
                  <input
                    type="number"
                    step="1"
                    required
                    placeholder="600"
                    value={budgetForm.allocated_amount}
                    onChange={e => setBudgetForm({ ...budgetForm, allocated_amount: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono placeholder:text-slate-600"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-colors"
                >
                  Save Budget Rule
                </button>
              </form>
            </section>

            <section className="lg:col-span-2 bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider border-b border-slate-800 pb-3">
                Current Budget Thresholds
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {summary?.category_budgets.map((b, idx) => (
                  <div key={idx} className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-white text-xs">{b.category}</span>
                      <span className="font-mono text-emerald-400 font-bold text-xs">{curr}{b.allocated}</span>
                    </div>
                    <p className="text-[10px] text-slate-500 font-mono">Current Spent: {curr}{b.spent}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {/* --- TAB CONTENT: SETTINGS --- */}
        {activeTab === 'settings' && (
          <section className="max-w-xl mx-auto bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl space-y-6">
            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white">Initialize Financial Baseline Settings</h2>
              <p className="text-xs text-slate-400">Configure currency symbol, baseline salary, and savings goal targets.</p>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Currency Symbol *</label>
                <select
                  value={settingsForm.currency}
                  onChange={e => setSettingsForm({ ...settingsForm, currency: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                >
                  <option value="$">$ (USD / JMD / AUD / CAD)</option>
                  <option value="JMD $">JMD $ (Jamaican Dollar)</option>
                  <option value="€">€ (Euro)</option>
                  <option value="£">£ (British Pound)</option>
                  <option value="¥">¥ (Yen / Yuan)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Monthly Salary Baseline ({curr}) *</label>
                <input
                  type="number"
                  step="100"
                  required
                  value={settingsForm.monthly_salary_baseline}
                  onChange={e => setSettingsForm({ ...settingsForm, monthly_salary_baseline: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Target Savings Goal ({curr}) *</label>
                <input
                  type="number"
                  step="500"
                  required
                  value={settingsForm.savings_goal}
                  onChange={e => setSettingsForm({ ...settingsForm, savings_goal: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg transition-colors shadow-md"
              >
                Save Settings
              </button>
            </form>
          </section>
        )}

      </div>
    </div>
  );
}
