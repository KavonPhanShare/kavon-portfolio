'use client';

import React, { useState, useEffect, useId } from 'react';
import Link from 'next/link';
import {
  FileText,
  Plus,
  Trash2,
  Download,
  Printer,
  Save,
  Copy,
  CheckCircle2,
  Clock,
  AlertCircle,
  ArrowLeft,
  DollarSign,
  Building,
  User,
  Mail,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  Settings,
  Search,
  Check,
  Send,
  Sparkles,
  RefreshCw,
  FolderDown,
  Upload,
  Briefcase,
  ExternalLink,
  ChevronRight,
  Receipt,
  FileCheck2,
  Tag,
  Timer,
  Layers,
  CalendarDays,
  Lock,
  LogOut,
  RotateCcw,
  Database,
  X
} from 'lucide-react';

// --- TYPES ---
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue';
export type BillingItemType = 'hourly' | 'fixed' | 'consulting' | 'maintenance' | 'hosting';

export interface LineItem {
  id: string;
  description: string;
  type: BillingItemType;
  dateWorked?: string; // e.g. "2026-09-02" or "Week of Aug 25"
  quantity: number; // Hours worked (e.g. 37.5) or deliverable count (1)
  rate: number; // Hourly rate ($/hr) or flat milestone fee ($)
}

export interface ClientProfile {
  id: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  taxId?: string;
}

export interface BusinessProfile {
  name: string;
  title: string;
  company: string;
  email: string;
  phone: string;
  address: string;
  taxId: string;
  website: string;
  defaultHourlyRate: number;
  enableDefaultDeposit?: boolean;
  defaultDepositAmount?: number;
  bankName: string;
  accountName: string;
  accountNumber: string;
  routingNumber: string;
  swiftBic: string;
  paymentLink: string;
  notesDefault: string;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  issueDate: string;
  dueDate: string;
  poNumber: string;
  currency: 'USD' | 'JMD' | 'CAD' | 'GBP' | 'EUR';
  paymentTerms: string;
  
  // Client & Sender
  client: ClientProfile;
  sender: BusinessProfile;
  
  // Line Items
  items: LineItem[];
  discountType: 'percent' | 'flat';
  discountValue: number;
  taxRate: number; // %
  depositAmount: number; // Advance paid
  
  // Notes
  notes: string;
  paymentInstructions: string;
  createdAt: string;
  updatedAt: string;
}

// Neutral sample defaults for public Guest Sandbox visitors (Admin loads private profile from SQLite)
const DEFAULT_BUSINESS_PROFILE: BusinessProfile = {
  name: 'Alex Rivera',
  title: 'Independent Software Consultant',
  company: 'Rivera Digital Studio',
  email: 'billing@riverastudio.example',
  phone: '(555) 014-8920',
  address: '100 Innovation Way, Suite 210',
  taxId: 'TAX-00-1234567',
  website: 'https://riverastudio.example',
  defaultHourlyRate: 75,
  enableDefaultDeposit: false,
  defaultDepositAmount: 0,
  bankName: 'First Demo Bank',
  accountName: 'Rivera Digital Studio LLC',
  accountNumber: '000-000-0000',
  routingNumber: '021000021',
  swiftBic: 'DEMOXXXX',
  paymentLink: 'https://pay.riverastudio.example',
  notesDefault: 'Payment is due within the terms specified on this invoice. Late payments may accrue a 2% monthly service fee. Thank you for your business!',
};

const GUEST_STORAGE_KEYS = {
  profile: 'guest_invoice_business_profile',
  clients: 'guest_invoice_saved_clients',
  invoices: 'guest_invoice_list',
};

export const generatePaymentInstructions = (profile: BusinessProfile): string => {
  const parts: string[] = ['Direct Wire / ACH:'];
  if (profile.bankName) parts.push(`Bank: ${profile.bankName}`);
  if (profile.accountName) parts.push(`Account Name: ${profile.accountName}`);
  if (profile.accountNumber) parts.push(`Account #: ${profile.accountNumber}`);
  if (profile.swiftBic) parts.push(`Swift/BIC: ${profile.swiftBic}`);
  if (profile.paymentLink) parts.push(`\nOnline Payment: ${profile.paymentLink}`);
  return parts.join('\n');
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  JMD: 'J$',
  CAD: 'CA$',
  GBP: '£',
  EUR: '€',
};

const PRESET_SERVICES: { label: string; badge: string; item: Omit<LineItem, 'id'> }[] = [
  {
    label: 'Full-Stack Web App Development (Hourly)',
    badge: 'Hours Worked',
    item: {
      description: 'Full-Stack Web Application Development (Frontend Next.js/React + REST API integration)',
      type: 'hourly',
      dateWorked: 'Sprint 1',
      quantity: 40,
      rate: 75,
    },
  },
  {
    label: 'Backend & High-Concurrency API Architecture (Hourly)',
    badge: 'Hours Worked',
    item: {
      description: 'FastAPI / Python Microservice & Database Schema Engineering with Redis Caching',
      type: 'hourly',
      dateWorked: 'Sprint 2',
      quantity: 25,
      rate: 85,
    },
  },
  {
    label: 'Technical Architecture & Code Review (Hourly)',
    badge: 'Hours Worked',
    item: {
      description: 'Senior Software Architecture Consulting, Security Verification & Performance Tuning',
      type: 'consulting',
      dateWorked: 'Bi-Weekly',
      quantity: 12,
      rate: 95,
    },
  },
  {
    label: 'Universal Database Migration & Pipeline (Fixed)',
    badge: 'Fixed Milestone',
    item: {
      description: 'End-to-end database schema & historical data migration across cross-platform instances',
      type: 'fixed',
      dateWorked: 'Milestone 1',
      quantity: 1,
      rate: 1850,
    },
  },
  {
    label: 'Docker Homelab & Cloud Infrastructure Setup (Fixed)',
    badge: 'Fixed Milestone',
    item: {
      description: 'Containerized deployment, reverse proxy setup (Nginx), SSL certificates, and automated backups',
      type: 'fixed',
      dateWorked: 'Go-Live',
      quantity: 1,
      rate: 950,
    },
  },
  {
    label: 'Monthly Systems Maintenance & SLA Retainer (Fixed)',
    badge: 'Fixed Retainer',
    item: {
      description: 'Ongoing cloud server uptime monitoring, security patching, and on-call engineering support',
      type: 'maintenance',
      dateWorked: 'Monthly',
      quantity: 1,
      rate: 500,
    },
  },
];

const INITIAL_CLIENT: ClientProfile = {
  id: 'client-1',
  name: 'Marcus Vance',
  company: 'Apex Digital Solutions Inc.',
  email: 'accounting@apexdigital.io',
  phone: '+1 (416) 555-0192',
  address: 'Suite 400, 150 King St West, Toronto, ON M5H 1J9, Canada',
  taxId: 'CA-981249-HST',
};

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

export default function InvoicePage() {
  const compId = useId();

  // Settings & Profiles State
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(DEFAULT_BUSINESS_PROFILE);
  const [savedClients, setSavedClients] = useState<ClientProfile[]>([INITIAL_CLIENT]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [activeTab, setActiveTab] = useState<'editor' | 'preview' | 'history'>('editor');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InvoiceStatus>('all');
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showTimesheetModal, setShowTimesheetModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailTone, setEmailTone] = useState<'standard' | 'timesheet' | 'milestone' | 'brief' | 'reminder'>('standard');
  const [customSubject, setCustomSubject] = useState('');
  const [customBody, setCustomBody] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [notification, setNotification] = useState<{ msg: string; type: 'success' | 'info' } | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  // Hybrid Workspace State: 'guest' (isolated browser sandbox) vs 'admin' (authenticated SQLite cloud sync)
  const [workspaceMode, setWorkspaceMode] = useState<'guest' | 'admin'>('guest');
  const [showAdminLoginModal, setShowAdminLoginModal] = useState(false);
  const [showResetDemoModal, setShowResetDemoModal] = useState(false);
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminLoginError, setAdminLoginError] = useState('');
  const [isLoggingInAdmin, setIsLoggingInAdmin] = useState(false);

  // Quick Timesheet Logger State
  const [timesheetTask, setTimesheetTask] = useState('Full-Stack Software Engineering & Feature Implementation');
  const [timesheetPeriod, setTimesheetPeriod] = useState('Current Sprint');
  const [timesheetRate, setTimesheetRate] = useState(75);
  const [dailyHours, setDailyHours] = useState({
    mon: 8,
    tue: 8,
    wed: 8,
    thu: 7.5,
    fri: 6,
    sat: 0,
    sun: 0,
  });

  // Active Working Invoice State
  const [currentInvoice, setCurrentInvoice] = useState<Invoice>(() => {
    const today = new Date().toISOString().split('T')[0];
    const due = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    return {
      id: `inv-${Date.now()}`,
      invoiceNumber: 'KC-INV-2026-001',
      status: 'draft',
      issueDate: today,
      dueDate: due,
      poNumber: 'PO-2026-081',
      currency: 'USD',
      paymentTerms: 'Net 14',
      client: INITIAL_CLIENT,
      sender: DEFAULT_BUSINESS_PROFILE,
      items: [
        {
          id: 'item-1',
          description: 'Full-Stack Next.js 16 Web Application Architecture & Responsive UI Engineering',
          type: 'hourly',
          dateWorked: 'Sprint 1 (Aug 15 - Aug 29)',
          quantity: 35.5,
          rate: 75,
        },
        {
          id: 'item-2',
          description: 'FastAPI Microservice Backend & Automated Containerized Database Pipeline',
          type: 'fixed',
          dateWorked: 'Milestone 1 Delivery',
          quantity: 1,
          rate: 1200,
        },
      ],
      discountType: 'percent',
      discountValue: 0,
      taxRate: 0,
      depositAmount: 0,
      notes: DEFAULT_BUSINESS_PROFILE.notesDefault,
      paymentInstructions: generatePaymentInstructions(DEFAULT_BUSINESS_PROFILE),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  });

  const hydrateGuestSandbox = () => {
    let loadedProfile = DEFAULT_BUSINESS_PROFILE;
    let loadedClients = [INITIAL_CLIENT];
    let loadedInvoices: Invoice[] = [];
    try {
      const storedProfile = localStorage.getItem(GUEST_STORAGE_KEYS.profile);
      if (storedProfile) {
        loadedProfile = JSON.parse(storedProfile);
      }
      const storedClients = localStorage.getItem(GUEST_STORAGE_KEYS.clients);
      if (storedClients) {
        const parsedClients = JSON.parse(storedClients);
        if (Array.isArray(parsedClients) && parsedClients.length > 0) {
          loadedClients = parsedClients;
        }
      }
      const storedInvoices = localStorage.getItem(GUEST_STORAGE_KEYS.invoices);
      if (storedInvoices) {
        const parsedInvoices = JSON.parse(storedInvoices);
        if (Array.isArray(parsedInvoices)) {
          loadedInvoices = parsedInvoices;
        }
      }
    } catch {
      // safe fallback to defaults
    }

    setBusinessProfile(loadedProfile);
    setSavedClients(loadedClients);
    setInvoices(loadedInvoices);
    setCurrentInvoice((prev) => ({
      ...prev,
      sender: { ...loadedProfile },
      paymentInstructions: generatePaymentInstructions(loadedProfile),
    }));
  };

  // Detect Admin session on mount; otherwise run completely isolated Guest Browser Sandbox
  useEffect(() => {
    const initWorkspace = async () => {
      try {
        const meRes = await authFetch(`${getApiBaseUrl()}/api/auth/me`);
        if (meRes.ok) {
          setWorkspaceMode('admin');
          await Promise.all([fetchClientsFromDb(), fetchBackendProfileAndInvoices()]);
          return;
        }
      } catch {
        // Fall through to Guest Sandbox mode
      }
      setWorkspaceMode('guest');
      hydrateGuestSandbox();
    };
    initWorkspace();
  }, []);

  const fetchBackendProfileAndInvoices = async () => {
    try {
      let resolvedProfile = DEFAULT_BUSINESS_PROFILE;
      const pRes = await authFetch(`${getApiBaseUrl()}/api/accounting/profile`);
      if (pRes.ok) {
        const pData = await pRes.json();
        resolvedProfile = { ...DEFAULT_BUSINESS_PROFILE, ...pData };
        setBusinessProfile(resolvedProfile);
        setCurrentInvoice((prev) => ({
          ...prev,
          sender: { ...resolvedProfile },
          paymentInstructions: generatePaymentInstructions(resolvedProfile),
          notes: resolvedProfile.notesDefault || prev.notes,
        }));
      }
      const iRes = await authFetch(`${getApiBaseUrl()}/api/accounting/invoices`);
      if (iRes.ok) {
        const iData = await iRes.json();
        if (Array.isArray(iData)) {
          const mapped: Invoice[] = iData.map((inv: any) => ({
            id: `inv-${inv.id || inv.invoice_number}`,
            invoiceNumber: inv.invoice_number,
            status: inv.status || 'draft',
            issueDate: inv.issue_date,
            dueDate: inv.due_date,
            poNumber: inv.po_number || '',
            currency: inv.currency || 'USD',
            paymentTerms: 'Net 14',
            client: {
              id: `client-${inv.id}`,
              name: inv.client_name,
              company: inv.client_company || '',
              email: inv.client_email || '',
              phone: '',
              address: ''
            },
            sender: resolvedProfile,
            items: JSON.parse(inv.items_json || '[]'),
            discountType: 'percent',
            discountValue: 0,
            taxRate: 0,
            depositAmount: 0,
            notes: inv.notes || resolvedProfile.notesDefault,
            paymentInstructions: inv.payment_instructions || generatePaymentInstructions(resolvedProfile),
            createdAt: inv.created_at || new Date().toISOString(),
            updatedAt: new Date().toISOString()
          }));
          setInvoices(mapped);
        }
      }
    } catch {}
  };

  const fetchClientsFromDb = async () => {
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/accounting/clients`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) {
          setSavedClients(data.length > 0 ? data : [INITIAL_CLIENT]);
        }
      }
    } catch {}
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminLoginError('');
    setIsLoggingInAdmin(true);
    try {
      const res = await authFetch(`${getApiBaseUrl()}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: adminUsername, password: adminPassword }),
      });
      const data = await res.json();
      if (res.ok && data.status === 'success') {
        setAdminPassword('');
        setShowAdminLoginModal(false);
        setWorkspaceMode('admin');
        await Promise.all([fetchClientsFromDb(), fetchBackendProfileAndInvoices()]);
        showToast('Signed in — Admin DB Cloud Sync active!', 'success');
      } else {
        setAdminLoginError(data.detail || 'Invalid username or password.');
      }
    } catch {
      setAdminLoginError('Could not reach authentication server.');
    } finally {
      setIsLoggingInAdmin(false);
    }
  };

  const handleAdminLogout = async () => {
    try {
      await authFetch(`${getApiBaseUrl()}/api/auth/logout`, { method: 'POST' });
    } catch {}
    setWorkspaceMode('guest');
    window.location.href = '/invoice';
  };

  const handleResetGuestSandbox = () => {
    try {
      localStorage.removeItem(GUEST_STORAGE_KEYS.profile);
      localStorage.removeItem(GUEST_STORAGE_KEYS.clients);
      localStorage.removeItem(GUEST_STORAGE_KEYS.invoices);
    } catch {}
    setBusinessProfile(DEFAULT_BUSINESS_PROFILE);
    setSavedClients([INITIAL_CLIENT]);
    setInvoices([]);
    setCurrentInvoice((prev) => ({
      ...prev,
      id: `inv-${Date.now()}`,
      invoiceNumber: 'INV-2026-001',
      status: 'draft',
      client: INITIAL_CLIENT,
      sender: DEFAULT_BUSINESS_PROFILE,
      notes: DEFAULT_BUSINESS_PROFILE.notesDefault,
      paymentInstructions: generatePaymentInstructions(DEFAULT_BUSINESS_PROFILE),
    }));
    setShowResetDemoModal(false);
    showToast('Browser sandbox reset to default sample data', 'info');
  };

  // Save business profile: SQLite for Admin, browser localStorage for Guest Sandbox
  const handleSaveBusinessProfile = async (profile: BusinessProfile) => {
    setBusinessProfile(profile);

    // Automatically update current working invoice with new profile bank details
    setCurrentInvoice((prev) => ({
      ...prev,
      sender: { ...profile },
      paymentInstructions: generatePaymentInstructions(profile),
      notes: prev.notes === DEFAULT_BUSINESS_PROFILE.notesDefault ? (profile.notesDefault || prev.notes) : prev.notes,
    }));

    if (workspaceMode === 'admin') {
      try {
        const res = await authFetch(`${getApiBaseUrl()}/api/accounting/profile`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: profile.name,
            title: profile.title || '',
            company: profile.company || '',
            email: profile.email || '',
            phone: profile.phone || '',
            address: profile.address || '',
            bank_name: profile.bankName || '',
            account_name: profile.accountName || '',
            account_number: profile.accountNumber || '',
            routing_number: profile.routingNumber || '',
            swift_bic: profile.swiftBic || '',
            payment_link: profile.paymentLink || '',
            default_hourly_rate: profile.defaultHourlyRate || 75.0,
            enable_default_deposit: !!profile.enableDefaultDeposit,
            default_deposit_amount: profile.defaultDepositAmount || 0.0,
            notes_default: profile.notesDefault || ''
          })
        });
        if (res.ok) {
          showToast('Business profile saved to server database!', 'success');
        } else {
          showToast('Session expired — please sign in again to save to database.', 'info');
        }
      } catch {
        showToast('Failed to reach database server.', 'info');
      }
    } else {
      try {
        localStorage.setItem(GUEST_STORAGE_KEYS.profile, JSON.stringify(profile));
      } catch {}
      showToast('Business profile saved privately in your browser!', 'success');
    }

    setShowSettingsModal(false);
  };

  // Toast Helper
  const showToast = (msg: string, type: 'success' | 'info' = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3500);
  };

  // Financial & Hours Calculations
  const calculateFinancials = (inv: Invoice) => {
    let totalHoursWorked = 0;
    let hourlySubtotal = 0;
    let fixedSubtotal = 0;
    let hourlyCount = 0;
    let fixedCount = 0;

    inv.items.forEach((item) => {
      const lineTotal = (Number(item.quantity) || 0) * (Number(item.rate) || 0);
      if (item.type === 'hourly') {
        totalHoursWorked += Number(item.quantity) || 0;
        hourlySubtotal += lineTotal;
        hourlyCount += 1;
      } else {
        fixedSubtotal += lineTotal;
        fixedCount += 1;
      }
    });

    const subtotal = hourlySubtotal + fixedSubtotal;

    const discountAmount =
      inv.discountType === 'percent'
        ? (subtotal * (Number(inv.discountValue) || 0)) / 100
        : Number(inv.discountValue) || 0;

    const postDiscount = Math.max(0, subtotal - discountAmount);
    const taxAmount = (postDiscount * (Number(inv.taxRate) || 0)) / 100;
    const totalAmount = postDiscount + taxAmount;
    const deposit = Number(inv.depositAmount) || 0;
    const balanceDue = Math.max(0, totalAmount - deposit);

    return {
      subtotal,
      totalHoursWorked,
      hourlySubtotal,
      fixedSubtotal,
      hourlyCount,
      fixedCount,
      discountAmount,
      postDiscount,
      taxAmount,
      totalAmount,
      deposit,
      balanceDue,
    };
  };

  const financials = calculateFinancials(currentInvoice);
  const sym = CURRENCY_SYMBOLS[currentInvoice.currency] || '$';

  // Format money helper
  const fmt = (num: number) => {
    return (
      sym +
      (Number(num) || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    );
  };

  // Line Items Handlers
  const handleAddHourlyItem = () => {
    const newItem: LineItem = {
      id: `item-${Date.now()}`,
      description: '',
      type: 'hourly',
      dateWorked: new Date().toISOString().split('T')[0],
      quantity: 8,
      rate: businessProfile.defaultHourlyRate || 75,
    };
    setCurrentInvoice((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
      updatedAt: new Date().toISOString(),
    }));
    showToast('Added new Hours Worked item');
  };

  const handleAddFixedItem = () => {
    const newItem: LineItem = {
      id: `item-${Date.now()}`,
      description: '',
      type: 'fixed',
      dateWorked: 'Milestone Delivery',
      quantity: 1,
      rate: 1000,
    };
    setCurrentInvoice((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
      updatedAt: new Date().toISOString(),
    }));
    showToast('Added new Fixed Payment item');
  };

  const handleAddPresetItem = (preset: Omit<LineItem, 'id'>) => {
    const newItem: LineItem = {
      ...preset,
      id: `item-${Date.now()}`,
    };
    setCurrentInvoice((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
      updatedAt: new Date().toISOString(),
    }));
    showToast(`Added preset: ${preset.description.slice(0, 30)}...`);
  };

  const handleUpdateItem = (id: string, field: keyof LineItem, value: any) => {
    setCurrentInvoice((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, [field]: value } : it)),
      updatedAt: new Date().toISOString(),
    }));
  };

  const handleRemoveItem = (id: string) => {
    setCurrentInvoice((prev) => ({
      ...prev,
      items: prev.items.filter((it) => it.id !== id),
      updatedAt: new Date().toISOString(),
    }));
  };

  // Quick Timesheet Insert Handler
  const handleInsertTimesheetHours = () => {
    const sumHours =
      Number(dailyHours.mon || 0) +
      Number(dailyHours.tue || 0) +
      Number(dailyHours.wed || 0) +
      Number(dailyHours.thu || 0) +
      Number(dailyHours.fri || 0) +
      Number(dailyHours.sat || 0) +
      Number(dailyHours.sun || 0);

    if (sumHours <= 0) {
      showToast('Please enter hours worked before inserting', 'info');
      return;
    }

    const newItem: LineItem = {
      id: `item-${Date.now()}`,
      description: `${timesheetTask} (${timesheetPeriod})`,
      type: 'hourly',
      dateWorked: timesheetPeriod,
      quantity: sumHours,
      rate: Number(timesheetRate) || businessProfile.defaultHourlyRate || 75,
    };

    setCurrentInvoice((prev) => ({
      ...prev,
      items: [...prev.items, newItem],
      updatedAt: new Date().toISOString(),
    }));

    setShowTimesheetModal(false);
    showToast(`Logged ${sumHours} hours into invoice!`, 'success');
  };

  // Client Selection / Edit
  const handleSelectClient = (clientId: string) => {
    const found = savedClients.find((c) => c.id === clientId);
    if (found) {
      setCurrentInvoice((prev) => ({
        ...prev,
        client: { ...found },
        updatedAt: new Date().toISOString(),
      }));
    }
  };

  const handleSaveCurrentClient = async () => {
    if (!currentInvoice.client.name.trim()) {
      showToast('Client contact name is required', 'info');
      return;
    }

    const clientToSave: ClientProfile = {
      ...currentInvoice.client,
      id: currentInvoice.client.id || `client-${Date.now()}`
    };

    // 1. Update local state (and localStorage only in Guest Sandbox mode)
    const existingIndex = savedClients.findIndex(
      (c) => c.id === clientToSave.id || (c.email && c.email === clientToSave.email)
    );
    let updated: ClientProfile[];
    if (existingIndex >= 0) {
      updated = [...savedClients];
      updated[existingIndex] = { ...clientToSave };
    } else {
      updated = [...savedClients, { ...clientToSave }];
    }
    setSavedClients(updated);

    if (workspaceMode === 'admin') {
      try {
        const res = await authFetch(`${getApiBaseUrl()}/api/accounting/clients`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            client_id: clientToSave.id,
            name: clientToSave.name,
            company: clientToSave.company || '',
            email: clientToSave.email || '',
            phone: clientToSave.phone || '',
            address: clientToSave.address || '',
            tax_id: clientToSave.taxId || ''
          })
        });
        if (res.ok) {
          showToast(`Saved ${clientToSave.name} to server database!`, 'success');
          fetchClientsFromDb();
        } else {
          showToast('Session expired — sign in again to save client.', 'info');
        }
      } catch {
        showToast('Could not reach database server.', 'info');
      }
    } else {
      try {
        localStorage.setItem(GUEST_STORAGE_KEYS.clients, JSON.stringify(updated));
      } catch {}
      showToast(`Saved ${clientToSave.name} privately in your browser`, 'success');
    }
  };

  const handleDeleteClient = async (clientId: string) => {
    const updated = savedClients.filter((c) => c.id !== clientId);
    setSavedClients(updated);

    if (workspaceMode === 'admin') {
      try {
        await authFetch(`${getApiBaseUrl()}/api/accounting/clients/${encodeURIComponent(clientId)}`, {
          method: 'DELETE'
        });
        showToast('Client removed from server database', 'info');
      } catch {
        showToast('Failed to delete client on server', 'info');
      }
    } else {
      try {
        localStorage.setItem(GUEST_STORAGE_KEYS.clients, JSON.stringify(updated));
      } catch {}
      showToast('Client removed from your browser address book', 'info');
    }
  };

  // Invoice Persistence
  const handleSaveInvoice = async (statusOverride?: InvoiceStatus) => {
    const toSave: Invoice = {
      ...currentInvoice,
      status: statusOverride || currentInvoice.status,
      sender: { ...businessProfile },
      updatedAt: new Date().toISOString(),
    };

    setCurrentInvoice(toSave);

    setInvoices((prev) => {
      const idx = prev.findIndex((inv) => inv.id === toSave.id);
      let updated: Invoice[];
      if (idx >= 0) {
        updated = [...prev];
        updated[idx] = toSave;
      } else {
        updated = [toSave, ...prev];
      }
      if (workspaceMode === 'guest') {
        try {
          localStorage.setItem(GUEST_STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });

    if (workspaceMode === 'admin') {
      try {
        const calc = calculateFinancials(toSave);
        const res = await authFetch(`${getApiBaseUrl()}/api/accounting/invoices`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            invoice_number: toSave.invoiceNumber,
            status: toSave.status,
            issue_date: toSave.issueDate,
            due_date: toSave.dueDate,
            client_name: toSave.client.name || 'Client',
            client_company: toSave.client.company || '',
            client_email: toSave.client.email || '',
            currency: toSave.currency || 'USD',
            total_amount: calc.totalAmount,
            balance_due: calc.balanceDue,
            payment_instructions: toSave.paymentInstructions || '',
            items_json: JSON.stringify(toSave.items || [])
          })
        });
        if (res.ok) {
          showToast(`Invoice ${toSave.invoiceNumber} saved to server database!`, 'success');
        } else {
          showToast('Session expired — sign in again to sync invoice.', 'info');
        }
      } catch {
        showToast('Could not reach database server.', 'info');
      }
    } else {
      showToast(`Invoice ${toSave.invoiceNumber} saved privately in your browser!`, 'success');
    }
  };

  // Professional Email Generation Engine
  const getEmailContent = (tone: 'standard' | 'timesheet' | 'milestone' | 'brief' | 'reminder') => {
    const clientName = currentInvoice.client.name || (currentInvoice.client.company ? `Team at ${currentInvoice.client.company}` : 'there');
    const invoiceNum = currentInvoice.invoiceNumber;
    const balance = fmt(financials.balanceDue);
    const dueDate = currentInvoice.dueDate;
    const myName = businessProfile.name;
    const myTitle = businessProfile.title;
    const myPhone = businessProfile.phone;
    const myEmail = businessProfile.email;
    const myCompany = businessProfile.company;

    const itemsSummary = currentInvoice.items
      .map((it) => {
        const isH = it.type === 'hourly';
        return `• ${it.description}${isH ? ` (${it.quantity} hrs @ ${fmt(it.rate)}/hr)` : ` (${fmt(it.rate * it.quantity)})`}`;
      })
      .join('\n');

    let subject = '';
    let body = '';

    if (tone === 'standard') {
      subject = `Invoice ${invoiceNum} from ${myName} [${currentInvoice.client.company || 'Engineering Services'}]`;
      body = `Hi ${clientName},

I hope this email finds you well.

Please find attached Invoice ${invoiceNum} for software engineering services rendered.

Invoice Summary:
• Invoice Number: ${invoiceNum}
• Total Balance Due: ${balance} ${currentInvoice.currency}
• Payment Due Date: ${dueDate}
${currentInvoice.poNumber ? `• PO / Project Reference: ${currentInvoice.poNumber}\n` : ''}
Services & Deliverables:
${itemsSummary}

Remittance details (Direct Wire / Online Payment) are detailed on the attached invoice. Please let me know once payment has been initiated or if you need any additional accounting documentation.

Thank you for your business and partnership!

Best regards,

${myName}
${myTitle}
${myCompany}
Email: ${myEmail}
Phone: ${myPhone}`;
    } else if (tone === 'timesheet') {
      subject = `Timesheet & Invoice ${invoiceNum} (${financials.totalHoursWorked.toFixed(1)} Billable Hours) - ${myName}`;
      body = `Hi ${clientName},

I hope you are having a productive week.

Attached is Invoice ${invoiceNum} covering the billable hours and deliverables completed for our recent sprint.

Timesheet Summary:
• Total Hours Logged: ${financials.totalHoursWorked.toFixed(1)} hours
• Total Balance Due: ${balance} ${currentInvoice.currency}
• Payment Due Date: ${dueDate}

Breakdown of Tasks Completed:
${itemsSummary}

A complete PDF timesheet breakdown is attached for your accounting records. Please review and feel free to reach out if you have any questions or feedback.

Thank you for the continued collaboration!

Best regards,

${myName}
${myTitle}
${myCompany}
Email: ${myEmail} | Phone: ${myPhone}`;
    } else if (tone === 'milestone') {
      subject = `Project Milestone Completed: Invoice ${invoiceNum} [${myName}]`;
      body = `Hi ${clientName},

I'm pleased to report that the latest project deliverables have been successfully finalized and deployed.

Attached is Invoice ${invoiceNum} for this project milestone:

Milestone Scope:
${itemsSummary}

Invoice Details:
• Total Balance Due: ${balance} ${currentInvoice.currency}
• Payment Due Date: ${dueDate}

Please review the attached invoice for remittance instructions. It has been a pleasure collaborating on this milestone, and I look forward to our next phase of work!

Best regards,

${myName}
${myTitle}
${myCompany}
Email: ${myEmail} | Phone: ${myPhone}`;
    } else if (tone === 'brief') {
      subject = `Invoice ${invoiceNum} - ${myName}`;
      body = `Hi ${clientName},

Attached is Invoice ${invoiceNum} for ${balance} ${currentInvoice.currency}, with payment due on ${dueDate}.

Scope of work:
${itemsSummary}

Payment instructions are outlined on the attached PDF. Please let me know once processed or if you need anything else from my end.

Thanks,

${myName}
${myEmail} | ${myPhone}`;
    } else if (tone === 'reminder') {
      subject = `Gentle Follow-Up: Invoice ${invoiceNum} Due ${dueDate} [${myName}]`;
      body = `Hi ${clientName},

I hope you are doing well.

This is a gentle reminder regarding Invoice ${invoiceNum} (${balance} ${currentInvoice.currency}), scheduled for payment on ${dueDate}.

I have re-attached a copy of the invoice for your convenience. Please let me know if you need any updated payment details or if this is already in your accounting queue.

Thank you very much for your prompt attention!

Best regards,

${myName}
${myTitle}
Email: ${myEmail} | Phone: ${myPhone}`;
    }

    return { subject, body };
  };

  const handleOpenEmailModal = (tone: 'standard' | 'timesheet' | 'milestone' | 'brief' | 'reminder' = emailTone) => {
    const { subject, body } = getEmailContent(tone);
    setEmailTone(tone);
    setCustomSubject(subject);
    setCustomBody(body);
    setShowEmailModal(true);
  };

  const handleChangeTone = (tone: 'standard' | 'timesheet' | 'milestone' | 'brief' | 'reminder') => {
    setEmailTone(tone);
    const { subject, body } = getEmailContent(tone);
    setCustomSubject(subject);
    setCustomBody(body);
  };

  const handleCopyEmail = () => {
    const fullText = `Subject: ${customSubject}\n\n${customBody}`;
    navigator.clipboard.writeText(fullText);
    setCopiedEmail(true);
    showToast('Email Subject & Body copied to clipboard!', 'success');
    setTimeout(() => setCopiedEmail(false), 3000);
  };

  const handleLaunchMailto = () => {
    const recipient = encodeURIComponent(currentInvoice.client.email || '');
    const subject = encodeURIComponent(customSubject);
    const body = encodeURIComponent(customBody);
    window.location.href = `mailto:${recipient}?subject=${subject}&body=${body}`;
  };

  const handleNewInvoice = () => {
    const today = new Date().toISOString().split('T')[0];
    const due = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const seq = (invoices.length + 1).toString().padStart(3, '0');
    const newInv: Invoice = {
      id: `inv-${Date.now()}`,
      invoiceNumber: `KC-INV-2026-${seq}`,
      status: 'draft',
      issueDate: today,
      dueDate: due,
      poNumber: '',
      currency: 'USD',
      paymentTerms: 'Net 14',
      client: {
        id: `client-${Date.now()}`,
        name: '',
        company: '',
        email: '',
        phone: '',
        address: '',
      },
      sender: { ...businessProfile },
      items: [
        {
          id: `item-${Date.now()}`,
          description: 'Software Engineering Services',
          type: 'hourly',
          dateWorked: today,
          quantity: 20,
          rate: businessProfile.defaultHourlyRate || 75,
        },
      ],
      discountType: 'percent',
      discountValue: 0,
      taxRate: 0,
      depositAmount: businessProfile.enableDefaultDeposit ? (businessProfile.defaultDepositAmount || 0) : 0,
      notes: businessProfile.notesDefault,
      paymentInstructions: generatePaymentInstructions(businessProfile),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setCurrentInvoice(newInv);
    setActiveTab('editor');
    showToast('New blank invoice created');
  };

  const handleLoadInvoice = (inv: Invoice) => {
    setCurrentInvoice(inv);
    setActiveTab('editor');
    showToast(`Loaded invoice ${inv.invoiceNumber}`, 'info');
  };

  const handleDuplicateInvoice = (inv: Invoice) => {
    const seq = (invoices.length + 1).toString().padStart(3, '0');
    const dup: Invoice = {
      ...inv,
      id: `inv-${Date.now()}`,
      invoiceNumber: `KC-INV-2026-${seq}`,
      status: 'draft',
      issueDate: new Date().toISOString().split('T')[0],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setCurrentInvoice(dup);
    setInvoices((prev) => {
      const updated = [dup, ...prev];
      if (workspaceMode === 'guest') {
        try {
          localStorage.setItem(GUEST_STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });
    setActiveTab('editor');
    showToast(`Duplicated to ${dup.invoiceNumber}`, 'success');
  };

  const handleDeleteInvoice = async (id: string) => {
    const target = invoices.find((i) => i.id === id);
    setInvoices((prev) => {
      const updated = prev.filter((i) => i.id !== id);
      if (workspaceMode === 'guest') {
        try {
          localStorage.setItem(GUEST_STORAGE_KEYS.invoices, JSON.stringify(updated));
        } catch {}
      }
      return updated;
    });
    if (workspaceMode === 'admin' && target?.invoiceNumber) {
      try {
        await authFetch(`${getApiBaseUrl()}/api/accounting/invoices/${encodeURIComponent(target.invoiceNumber)}`, {
          method: 'DELETE',
        });
      } catch {}
    }
    showToast('Invoice deleted', 'info');
  };

  // Export & Import All Invoices JSON
  const handleExportJson = () => {
    const dataStr = JSON.stringify(
      {
        invoices,
        savedClients,
        businessProfile,
        exportedAt: new Date().toISOString(),
      },
      null,
      2
    );
    const blob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kavon_invoices_backup_${new Date().toISOString().split('T')[0]}.json`;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Backup JSON exported!', 'success');
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (parsed.invoices && Array.isArray(parsed.invoices)) {
          setInvoices(parsed.invoices);
          if (workspaceMode === 'guest') {
            localStorage.setItem(GUEST_STORAGE_KEYS.invoices, JSON.stringify(parsed.invoices));
          }
        }
        if (parsed.savedClients && Array.isArray(parsed.savedClients)) {
          setSavedClients(parsed.savedClients);
          if (workspaceMode === 'guest') {
            localStorage.setItem(GUEST_STORAGE_KEYS.clients, JSON.stringify(parsed.savedClients));
          }
        }
        if (parsed.businessProfile) {
          setBusinessProfile(parsed.businessProfile);
          if (workspaceMode === 'guest') {
            localStorage.setItem(GUEST_STORAGE_KEYS.profile, JSON.stringify(parsed.businessProfile));
          }
        }
        showToast('Data imported successfully!', 'success');
      } catch (err) {
        showToast('Failed to import JSON: Invalid format', 'info');
      }
    };
    reader.readAsText(file);
  };

  // PDF Generation with jsPDF and autoTable
  const handleGeneratePdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const jspdfModule = await import('jspdf');
      const jsPDF = jspdfModule.jsPDF || (jspdfModule as any).default;
      const autoTableModule = await import('jspdf-autotable');
      const autoTable = (autoTableModule as any).default || autoTableModule;

      const doc = new jsPDF({
        unit: 'mm',
        format: 'a4',
      });

      const primaryColor: [number, number, number] = [37, 99, 235]; // Royal Blue
      const slateDark: [number, number, number] = [15, 23, 42];
      const slateMuted: [number, number, number] = [100, 116, 139];

      // Top Header Banner
      doc.setFillColor(slateDark[0], slateDark[1], slateDark[2]);
      doc.rect(0, 0, 210, 36, 'F');

      // Top Header Accent Line
      doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      doc.rect(0, 36, 210, 2.5, 'F');

      // Header Text (Business Name & Title)
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text(currentInvoice.sender.name.toUpperCase(), 14, 16);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(203, 213, 225);
      doc.text(currentInvoice.sender.title, 14, 22);
      doc.text(`${currentInvoice.sender.email}  |  ${currentInvoice.sender.phone}`, 14, 28);

      // INVOICE big text on right
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(22);
      doc.setTextColor(255, 255, 255);
      doc.text('INVOICE', 196, 18, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(147, 197, 253);
      doc.text(`# ${currentInvoice.invoiceNumber}`, 196, 26, { align: 'right' });

      // Document Meta Grid (Billed To vs Invoice Details)
      const metaY = 48;
      doc.setTextColor(slateMuted[0], slateMuted[1], slateMuted[2]);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.text('BILLED TO:', 14, metaY);
      doc.text('INVOICE DETAILS:', 125, metaY);

      // Client Info
      doc.setTextColor(slateDark[0], slateDark[1], slateDark[2]);
      doc.setFontSize(11);
      doc.setFont('helvetica', 'bold');
      doc.text(currentInvoice.client.name || 'Valued Client', 14, metaY + 6);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(71, 85, 105);
      let currentClientY = metaY + 11;
      if (currentInvoice.client.company) {
        doc.text(currentInvoice.client.company, 14, currentClientY);
        currentClientY += 5;
      }
      if (currentInvoice.client.email) {
        doc.text(currentInvoice.client.email, 14, currentClientY);
        currentClientY += 5;
      }
      if (currentInvoice.client.phone) {
        doc.text(currentInvoice.client.phone, 14, currentClientY);
        currentClientY += 5;
      }
      if (currentInvoice.client.address) {
        const splitAddr = doc.splitTextToSize(currentInvoice.client.address, 90);
        doc.text(splitAddr, 14, currentClientY);
      }

      // Invoice Details Block
      const metaValues = [
        ['Invoice Date:', currentInvoice.issueDate],
        ['Payment Due:', currentInvoice.dueDate],
        ['Terms:', currentInvoice.paymentTerms || 'Due on Receipt'],
        ['Currency:', currentInvoice.currency],
        ['Status:', currentInvoice.status.toUpperCase()],
      ];
      if (currentInvoice.poNumber) {
        metaValues.push(['PO / Ref:', currentInvoice.poNumber]);
      }

      let metaRowY = metaY + 6;
      metaValues.forEach(([k, v]) => {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        doc.text(k, 125, metaRowY);

        doc.setFont('helvetica', 'normal');
        doc.setTextColor(15, 23, 42);
        doc.text(v, 196, metaRowY, { align: 'right' });
        metaRowY += 5.2;
      });

      // Line Items Table
      const tableY = Math.max(metaRowY + 6, currentClientY + 12);

      const tableData = currentInvoice.items.map((item, idx) => {
        const isHourly = item.type === 'hourly';
        const typeLabel = isHourly ? 'HOURS WORKED' : item.type.toUpperCase();
        const qtyLabel = isHourly ? `${item.quantity} hrs` : item.quantity.toString();
        const rateLabel = isHourly ? `${fmt(item.rate)}/hr` : fmt(item.rate);
        const desc = item.dateWorked ? `${item.description} [${item.dateWorked}]` : item.description;

        return [
          (idx + 1).toString(),
          desc || 'Custom Engineering Deliverable',
          typeLabel,
          qtyLabel,
          rateLabel,
          fmt(item.quantity * item.rate),
        ];
      });

      autoTable(doc, {
        startY: tableY,
        head: [['#', 'Description / Task', 'Billing Type', 'Hours / Qty', 'Unit Rate', 'Amount']],
        body: tableData,
        theme: 'striped',
        headStyles: {
          fillColor: [30, 41, 59],
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: 8.5,
          halign: 'left',
        },
        columnStyles: {
          0: { cellWidth: 10, halign: 'center' },
          1: { cellWidth: 'auto' },
          2: { cellWidth: 30, halign: 'center' },
          3: { cellWidth: 22, halign: 'center' },
          4: { cellWidth: 26, halign: 'right' },
          5: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
        },
        styles: {
          fontSize: 8.5,
          cellPadding: 3.5,
          textColor: [30, 41, 59],
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
      });

      const finalY = (doc as any).lastAutoTable?.finalY || tableY + 50;

      // Summary Box (Right Side)
      const summaryStartX = 115;
      let summaryY = finalY + 8;

      const summaryRows = [
        ['Subtotal:', fmt(financials.subtotal)],
      ];

      // Hours Worked & Milestone sub-summary if both exist
      if (financials.totalHoursWorked > 0 && financials.fixedSubtotal > 0) {
        summaryRows.push([`• Hours Worked (${financials.totalHoursWorked} hrs):`, fmt(financials.hourlySubtotal)]);
        summaryRows.push([`• Fixed Deliverables:`, fmt(financials.fixedSubtotal)]);
      } else if (financials.totalHoursWorked > 0) {
        summaryRows.push([`• Total Hours Billed:`, `${financials.totalHoursWorked} hrs`]);
      }

      if (financials.discountAmount > 0) {
        summaryRows.push([
          `Discount (${currentInvoice.discountType === 'percent' ? `${currentInvoice.discountValue}%` : 'Flat'}):`,
          `-${fmt(financials.discountAmount)}`,
        ]);
      }

      if (currentInvoice.taxRate > 0) {
        summaryRows.push([`Tax / GCT (${currentInvoice.taxRate}%):`, fmt(financials.taxAmount)]);
      }

      summaryRows.push(['Total Amount:', fmt(financials.totalAmount)]);

      if (financials.deposit > 0) {
        summaryRows.push(['Deposit / Paid:', `-${fmt(financials.deposit)}`]);
      }

      summaryRows.forEach(([lbl, val], index) => {
        const isTotal = lbl.includes('Total Amount');
        const isBullet = lbl.startsWith('•');
        doc.setFont('helvetica', isTotal ? 'bold' : isBullet ? 'italic' : 'normal');
        doc.setFontSize(isTotal ? 9.5 : isBullet ? 7.5 : 8.5);
        doc.setTextColor(isTotal ? 15 : isBullet ? 71 : 100, isTotal ? 23 : isBullet ? 85 : 116, isTotal ? 42 : isBullet ? 105 : 139);
        doc.text(lbl, summaryStartX, summaryY);
        doc.text(val, 196, summaryY, { align: 'right' });
        summaryY += isBullet ? 4.5 : 5.5;
      });

      // Big Balance Due Box
      doc.setFillColor(239, 246, 255);
      doc.setDrawColor(191, 219, 254);
      doc.roundedRect(summaryStartX - 2, summaryY, 83, 12, 1.5, 1.5, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(30, 64, 175);
      doc.text('BALANCE DUE:', summaryStartX + 4, summaryY + 7.5);
      doc.setFontSize(11);
      doc.text(fmt(financials.balanceDue), 194, summaryY + 7.5, { align: 'right' });

      // Left Column: Payment Instructions & Notes
      let leftY = finalY + 8;
      if (currentInvoice.paymentInstructions) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text('PAYMENT INSTRUCTIONS & REMITTANCE:', 14, leftY);
        leftY += 4.5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        const splitInstructions = doc.splitTextToSize(currentInvoice.paymentInstructions, 90);
        doc.text(splitInstructions, 14, leftY);
        leftY += splitInstructions.length * 3.8 + 4;
      }

      if (currentInvoice.notes) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text('TERMS & MEMO:', 14, leftY);
        leftY += 4.5;

        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(100, 116, 139);
        const splitNotes = doc.splitTextToSize(currentInvoice.notes, 90);
        doc.text(splitNotes, 14, leftY);
      }

      // Bottom Footer Bar
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFillColor(241, 245, 249);
      doc.rect(0, pageHeight - 14, 210, 14, 'F');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Generated by Kavon Campbell Invoicing Suite • ${currentInvoice.sender.website || 'kavoncampbell.dev'} • Ref: ${currentInvoice.invoiceNumber}`,
        105,
        pageHeight - 6,
        { align: 'center' }
      );

      // Save PDF
      const sanitizedClient = (currentInvoice.client.company || currentInvoice.client.name || 'Client').replace(/[^a-zA-Z0-9]/g, '_');
      doc.save(`Invoice_${currentInvoice.invoiceNumber}_${sanitizedClient}.pdf`);
      showToast('PDF downloaded successfully!', 'success');
    } catch (err) {
      console.error(err);
      showToast('Error generating PDF. Check console for details.', 'info');
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Browser Native Print
  const handlePrint = () => {
    window.print();
  };

  // Metrics Calculations
  const metrics = invoices.reduce(
    (acc, inv) => {
      const { balanceDue, totalAmount, totalHoursWorked } = calculateFinancials(inv);
      acc.totalInvoiced += totalAmount;
      acc.totalHoursAll += totalHoursWorked;
      if (inv.status === 'paid') {
        acc.totalPaid += totalAmount;
      } else if (inv.status === 'sent' || inv.status === 'overdue') {
        acc.totalOutstanding += balanceDue;
      }
      if (inv.status === 'draft') acc.draftsCount += 1;
      return acc;
    },
    { totalInvoiced: 0, totalPaid: 0, totalOutstanding: 0, draftsCount: 0, totalHoursAll: 0 }
  );

  const filteredInvoices = invoices.filter((inv) => {
    const matchesStatus = statusFilter === 'all' ? true : inv.status === statusFilter;
    const q = searchQuery.toLowerCase();
    const matchesQuery =
      !q ||
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.client.name.toLowerCase().includes(q) ||
      inv.client.company.toLowerCase().includes(q) ||
      inv.poNumber.toLowerCase().includes(q);
    return matchesStatus && matchesQuery;
  });

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529] pb-16">
      {/* Bootstrap Toast Notification */}
      {notification && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded bg-[#d1e7dd] border border-[#badbcc] text-[#0f5132] shadow-md no-print text-sm">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span className="font-medium">{notification.msg}</span>
        </div>
      )}

      {/* --- BOOTSTRAP DARK NAVBAR (no-print) --- */}
      <nav className="sticky top-0 z-40 bg-[#212529] text-white border-b border-[#343a40] no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-sm text-white/80 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Portfolio
            </Link>
            <span className="text-white/30">|</span>
            <div>
              <h1 className="text-base font-semibold text-white flex items-center gap-2">
                Client Invoicing
              </h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {workspaceMode === 'admin' ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium bg-[#198754] text-white rounded">
                  <Database className="w-3.5 h-3.5" />
                  Admin DB Sync
                </span>
                <button
                  type="button"
                  onClick={handleAdminLogout}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded transition-colors cursor-pointer"
                  title="Sign out of Admin DB Sync"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setShowResetDemoModal(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded transition-colors cursor-pointer"
                  title="Reset your browser sandbox to sample data"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">Reset Sandbox</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminLoginError('');
                    setShowAdminLoginModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded transition-colors cursor-pointer"
                  title="Sign in as Admin to sync with server database"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Admin Sync</span>
                </button>
              </>
            )}

            <button
              onClick={() => setShowSettingsModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded transition-colors cursor-pointer"
              title="Business Settings & Bank Remittance"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">My Profile</span>
            </button>

            <button
              onClick={handleNewInvoice}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Invoice
            </button>
          </div>
        </div>
      </nav>

      {/* --- MAIN WORKSPACE --- */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Workspace Storage Mode Banner (no-print) */}
        {workspaceMode === 'admin' ? (
          <div className="no-print rounded border border-[#badbcc] bg-[#d1e7dd] text-[#0f5132] px-4 py-2.5 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 shrink-0" />
              <span>
                <strong>Admin Cloud Sync Active:</strong> Your business profile, clients, and invoices are privately synced with your server database.
              </span>
            </div>
          </div>
        ) : (
          <div className="no-print rounded border border-[#b6effb] bg-[#cff4fc] text-[#055160] px-4 py-2.5 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 shrink-0" />
              <span>
                <strong>Private Browser Sandbox:</strong> Create, print, and export real PDF invoices freely — all data stays privately in your own browser and is never shared with other visitors.
              </span>
            </div>
          </div>
        )}
        {/* --- METRICS BAR (no-print) --- */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 no-print">
          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="text-[#6c757d] text-xs font-semibold uppercase mb-1">Total Invoiced</div>
            <div className="text-xl sm:text-2xl font-bold font-mono text-[#212529]">{fmt(metrics.totalInvoiced)}</div>
            <div className="text-xs text-[#6c757d] mt-1">{invoices.length} invoices generated</div>
          </div>

          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="flex items-center justify-between text-[#6c757d] text-xs font-semibold uppercase mb-1">
              <span>Total Hours Billed</span>
              <Clock className="w-4 h-4 text-[#0d6efd]" />
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono text-[#0d6efd]">{metrics.totalHoursAll.toFixed(1)} hrs</div>
            <div className="text-xs text-[#6c757d] mt-1">Across all clients</div>
          </div>

          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="flex items-center justify-between text-[#6c757d] text-xs font-semibold uppercase mb-1">
              <span>Paid to Date</span>
              <CheckCircle2 className="w-4 h-4 text-[#198754]" />
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono text-[#198754]">{fmt(metrics.totalPaid)}</div>
            <div className="text-xs text-[#6c757d] mt-1">Settled &amp; collected</div>
          </div>

          <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs">
            <div className="flex items-center justify-between text-[#6c757d] text-xs font-semibold uppercase mb-1">
              <span>Outstanding Due</span>
              <Clock className="w-4 h-4 text-[#dc3545]" />
            </div>
            <div className="text-xl sm:text-2xl font-bold font-mono text-[#dc3545]">{fmt(metrics.totalOutstanding)}</div>
            <div className="text-xs text-[#6c757d] mt-1">Awaiting payment</div>
          </div>
        </div>

        {/* --- VIEW TABS & ACTIONS (no-print) --- */}
        <div className="flex flex-col md:flex-row items-start md:items-end justify-between gap-4 no-print border-b border-[#dee2e6]">
          <ul className="flex flex-wrap text-sm font-medium">
            <li>
              <button
                onClick={() => setActiveTab('editor')}
                className={`px-4 py-2.5 -mb-px rounded-t border transition-colors cursor-pointer ${
                  activeTab === 'editor'
                    ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                    : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                }`}
              >
                1. Invoice Builder
              </button>
            </li>
            <li>
              <button
                onClick={() => setActiveTab('preview')}
                className={`px-4 py-2.5 -mb-px rounded-t border transition-colors cursor-pointer ${
                  activeTab === 'preview'
                    ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                    : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                }`}
              >
                2. Document Preview
              </button>
            </li>
            <li>
              <button
                onClick={() => setActiveTab('history')}
                className={`px-4 py-2.5 -mb-px rounded-t border transition-colors cursor-pointer ${
                  activeTab === 'history'
                    ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                    : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                }`}
              >
                3. Invoice Archive ({invoices.length})
              </button>
            </li>
          </ul>

          {/* Quick Output Bar */}
          <div className="flex flex-wrap items-center gap-2 pb-2">
            <button
              onClick={() => handleSaveInvoice()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded transition-colors cursor-pointer"
              title="Save current invoice"
            >
              <Save className="w-3.5 h-3.5 text-[#0d6efd]" />
              Save Draft
            </button>

            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded transition-colors cursor-pointer"
              title="Print or Save-as-PDF"
            >
              <Printer className="w-3.5 h-3.5 text-[#495057]" />
              Print
            </button>

            <button
              onClick={() => handleOpenEmailModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded transition-colors cursor-pointer"
              title="Compose email for client"
            >
              <Mail className="w-3.5 h-3.5 text-[#0d6efd]" />
              Email Client
            </button>

            <button
              onClick={handleGeneratePdf}
              disabled={isGeneratingPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isGeneratingPdf ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Export PDF
            </button>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* TAB 1: INVOICE BUILDER & EDITOR */}
        {/* ========================================================================= */}
        {activeTab === 'editor' && (
          <div className="space-y-6 no-print">
            {/* Top Config Row: Number, Currency, Dates, Status */}
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
                <h2 className="text-sm font-semibold text-[#212529]">Invoice Metadata &amp; Terms</h2>
              </div>
              <div className="p-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">
                      Invoice Number
                    </label>
                    <input
                      type="text"
                      value={currentInvoice.invoiceNumber}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({ ...prev, invoiceNumber: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm font-mono text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">
                      Currency
                    </label>
                    <select
                      value={currentInvoice.currency}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          currency: e.target.value as any,
                        }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    >
                      <option value="USD">USD ($) - US Dollar</option>
                      <option value="JMD">JMD (J$) - Jamaican Dollar</option>
                      <option value="CAD">CAD (CA$) - Canadian Dollar</option>
                      <option value="GBP">GBP (£) - British Pound</option>
                      <option value="EUR">EUR (€) - Euro</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">
                      Issue Date
                    </label>
                    <input
                      type="date"
                      value={currentInvoice.issueDate}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({ ...prev, issueDate: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">
                      Payment Due Date
                    </label>
                    <input
                      type="date"
                      value={currentInvoice.dueDate}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({ ...prev, dueDate: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">
                      Status
                    </label>
                    <select
                      value={currentInvoice.status}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          status: e.target.value as InvoiceStatus,
                        }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm font-medium capitalize text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    >
                      <option value="draft">Draft (Unsent)</option>
                      <option value="sent">Sent (Pending)</option>
                      <option value="paid">Paid (Settled)</option>
                      <option value="overdue">Overdue</option>
                    </select>
                  </div>
                </div>

                {/* Second Row: Terms & PO */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 mt-4 pt-4 border-t border-[#dee2e6]">
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">
                      Payment Terms
                    </label>
                    <select
                      value={currentInvoice.paymentTerms}
                      onChange={(e) => {
                        const terms = e.target.value;
                        let days = 14;
                        if (terms === 'Due on Receipt') days = 0;
                        if (terms === 'Net 7') days = 7;
                        if (terms === 'Net 14') days = 14;
                        if (terms === 'Net 30') days = 30;
                        if (terms === 'Net 60') days = 60;
                        const newDue = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
                          .toISOString()
                          .split('T')[0];
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          paymentTerms: terms,
                          dueDate: newDue,
                        }));
                      }}
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    >
                      <option value="Due on Receipt">Due on Receipt (Immediate)</option>
                      <option value="Net 7">Net 7 (7 Days)</option>
                      <option value="Net 14">Net 14 (14 Days)</option>
                      <option value="Net 30">Net 30 (30 Days)</option>
                      <option value="Net 60">Net 60 (60 Days)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">
                      Client PO / Project Ref
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. PO-KWL-2026 or PROJECT-ALPHA"
                      value={currentInvoice.poNumber}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({ ...prev, poNumber: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      onClick={() => {
                        handleSaveInvoice('paid');
                      }}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-1.5 bg-[#198754] hover:bg-[#157347] text-white rounded text-sm font-medium transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      Mark as Paid
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Client & Sender Dual Columns */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* SENDER COLUMN */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase text-[#495057]">
                    <User className="w-4 h-4 text-[#0d6efd]" />
                    From (Your Business)
                  </div>
                  <button
                    onClick={() => setShowSettingsModal(true)}
                    className="text-xs text-[#0d6efd] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Edit Profile
                  </button>
                </div>

                <div className="p-4 space-y-1 text-sm">
                  <div className="font-semibold text-[#212529] text-base">{businessProfile.name}</div>
                  <div className="text-[#495057] text-xs">{businessProfile.title}</div>
                  <div className="text-[#495057] text-xs">{businessProfile.company}</div>
                  <div className="text-[#6c757d] text-xs flex items-center gap-1.5 pt-2">
                    <Mail className="w-3.5 h-3.5" /> {businessProfile.email}
                  </div>
                  <div className="text-[#6c757d] text-xs flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5" /> {businessProfile.phone}
                  </div>
                  <div className="text-[#6c757d] text-xs flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" /> {businessProfile.address}
                  </div>
                  <div className="text-xs font-mono text-[#0d6efd] pt-2 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" /> Default Hourly Rate: {fmt(businessProfile.defaultHourlyRate || 75)}/hr
                  </div>
                </div>
              </div>

              {/* CLIENT COLUMN */}
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase text-[#495057]">
                    <Building className="w-4 h-4 text-[#0d6efd]" />
                    Billed To (Client)
                  </div>
                  <div className="flex items-center gap-2">
                    {savedClients.length > 0 && (
                      <div className="flex items-center gap-1">
                        <select
                          onChange={(e) => handleSelectClient(e.target.value)}
                          value={currentInvoice.client.id}
                          className="bg-white border border-[#ced4da] text-xs text-[#212529] rounded px-2 py-1 focus:outline-none max-w-[170px]"
                        >
                          <option value="">Choose Saved Client...</option>
                          {savedClients.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} {c.company ? `(${c.company})` : ''}
                            </option>
                          ))}
                        </select>
                        {currentInvoice.client.id && (
                          <button
                            onClick={() => handleDeleteClient(currentInvoice.client.id)}
                            className="p-1 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                            title="Delete saved client"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                    <button
                      onClick={handleSaveCurrentClient}
                      className="text-xs text-[#0d6efd] hover:underline font-medium cursor-pointer"
                      title="Save client to address book"
                    >
                      Save Client
                    </button>
                  </div>
                </div>

                <div className="p-4 space-y-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      placeholder="Contact Name"
                      value={currentInvoice.client.name}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          client: { ...prev.client, name: e.target.value },
                        }))
                      }
                      className="bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                    <input
                      type="text"
                      placeholder="Company / Organization"
                      value={currentInvoice.client.company}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          client: { ...prev.client, company: e.target.value },
                        }))
                      }
                      className="bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      type="email"
                      placeholder="Client Email"
                      value={currentInvoice.client.email}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          client: { ...prev.client, email: e.target.value },
                        }))
                      }
                      className="bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                    <input
                      type="text"
                      placeholder="Client Phone"
                      value={currentInvoice.client.phone}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          client: { ...prev.client, phone: e.target.value },
                        }))
                      }
                      className="bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                  </div>

                  <input
                    type="text"
                    placeholder="Billing Address (Street, City, State/Parish, Country)"
                    value={currentInvoice.client.address}
                    onChange={(e) =>
                      setCurrentInvoice((prev) => ({
                        ...prev,
                        client: { ...prev.client, address: e.target.value },
                      }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                  />
                </div>
              </div>
            </div>

            {/* --- LINE ITEMS & HOURS WORKED SECTION --- */}
            <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#212529]">
                    Deliverables, Tasks &amp; Hours Worked ({currentInvoice.items.length})
                  </h3>
                  <p className="text-xs text-[#6c757d]">
                    Supports hourly timesheets and fixed milestone deliverables.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddHourlyItem}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-[#e9ecef] text-[#0d6efd] border border-[#0d6efd] rounded text-xs font-medium cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" /> + Add Hours
                  </button>

                  <button
                    type="button"
                    onClick={handleAddFixedItem}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-[#e9ecef] text-[#6610f2] border border-[#6610f2] rounded text-xs font-medium cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5" /> + Add Fixed
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowTimesheetModal(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded text-xs font-medium cursor-pointer"
                  >
                    <Timer className="w-3.5 h-3.5" /> Timesheet Calculator
                  </button>

                  <select
                    onChange={(e) => {
                      if (!e.target.value) return;
                      const found = PRESET_SERVICES.find((s) => s.label === e.target.value);
                      if (found) handleAddPresetItem(found.item);
                      e.target.value = '';
                    }}
                    defaultValue=""
                    className="bg-white border border-[#ced4da] text-xs text-[#212529] rounded px-2.5 py-1.5 focus:outline-none"
                  >
                    <option value="" disabled>
                      + Preset Library...
                    </option>
                    {PRESET_SERVICES.map((preset) => (
                      <option key={preset.label} value={preset.label}>
                        {preset.badge}: {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="p-4 space-y-4">
                {/* Summary Strip */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded bg-[#f8f9fa] border border-[#dee2e6] text-xs">
                  <div>
                    <span className="text-[#6c757d] uppercase font-semibold block">Hours Worked Billed</span>
                    <span className="text-sm font-bold text-[#212529] font-mono">
                      {financials.totalHoursWorked.toFixed(1)} hrs{' '}
                      <span className="text-[#0d6efd] font-normal">({fmt(financials.hourlySubtotal)})</span>
                    </span>
                  </div>
                  <div className="sm:border-l sm:border-[#dee2e6] sm:pl-3">
                    <span className="text-[#6c757d] uppercase font-semibold block">Fixed Milestones</span>
                    <span className="text-sm font-bold text-[#212529] font-mono">
                      {financials.fixedCount} {financials.fixedCount === 1 ? 'item' : 'items'}{' '}
                      <span className="text-[#6610f2] font-normal">({fmt(financials.fixedSubtotal)})</span>
                    </span>
                  </div>
                  <div className="sm:border-l sm:border-[#dee2e6] sm:pl-3">
                    <span className="text-[#6c757d] uppercase font-semibold block">Combined Subtotal</span>
                    <span className="text-sm font-bold text-[#198754] font-mono">{fmt(financials.subtotal)}</span>
                  </div>
                </div>

                {/* Items List Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-[#f8f9fa] border-y border-[#dee2e6] text-xs font-semibold text-[#495057] uppercase">
                        <th className="py-2.5 px-2 w-5/12">Task / Description</th>
                        <th className="py-2.5 px-2 w-32">Billing Model</th>
                        <th className="py-2.5 px-2 w-32">Date / Period</th>
                        <th className="py-2.5 px-2 w-28 text-center">Hours / Qty</th>
                        <th className="py-2.5 px-2 w-32 text-right">Rate ({sym})</th>
                        <th className="py-2.5 px-2 w-32 text-right">Total ({sym})</th>
                        <th className="py-2.5 px-2 w-10 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#dee2e6]">
                      {currentInvoice.items.map((item) => {
                        const isHourly = item.type === 'hourly';
                        const lineTotal = (item.quantity || 0) * (item.rate || 0);

                        return (
                          <tr key={item.id} className="hover:bg-[#f8f9fa]">
                            <td className="py-2.5 px-2">
                              <input
                                type="text"
                                value={item.description}
                                placeholder={
                                  isHourly
                                    ? 'e.g. Next.js Frontend Development'
                                    : 'e.g. Database Migration Milestone'
                                }
                                onChange={(e) =>
                                  handleUpdateItem(item.id, 'description', e.target.value)
                                }
                                className="w-full bg-white border border-[#ced4da] rounded px-2.5 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                              />
                            </td>

                            <td className="py-2.5 px-2">
                              <select
                                value={item.type}
                                onChange={(e) => {
                                  const newType = e.target.value as BillingItemType;
                                  handleUpdateItem(item.id, 'type', newType);
                                  if (newType === 'hourly' && item.quantity === 1) {
                                    handleUpdateItem(item.id, 'quantity', 8);
                                    handleUpdateItem(item.id, 'rate', businessProfile.defaultHourlyRate || 75);
                                  }
                                }}
                                className="w-full bg-white border border-[#ced4da] rounded px-2 py-1.5 text-xs font-medium text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                              >
                                <option value="hourly">Hours Worked</option>
                                <option value="fixed">Fixed Milestone</option>
                                <option value="consulting">Consulting</option>
                                <option value="maintenance">SLA / Retainer</option>
                                <option value="hosting">Hosting/Infra</option>
                              </select>
                            </td>

                            <td className="py-2.5 px-2">
                              <input
                                type="text"
                                value={item.dateWorked || ''}
                                placeholder="e.g. Sprint 1"
                                onChange={(e) =>
                                  handleUpdateItem(item.id, 'dateWorked', e.target.value)
                                }
                                className="w-full bg-white border border-[#ced4da] rounded px-2 py-1.5 text-xs text-[#495057] focus:outline-none focus:border-[#86b7fe]"
                              />
                            </td>

                            <td className="py-2.5 px-2">
                              <div className="flex items-center gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.quantity}
                                  onChange={(e) =>
                                    handleUpdateItem(
                                      item.id,
                                      'quantity',
                                      Math.max(0, parseFloat(e.target.value) || 0)
                                    )
                                  }
                                  className="w-full bg-white border border-[#ced4da] rounded px-2 py-1.5 text-sm text-center text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                                />
                                <span className="text-xs font-mono text-[#6c757d] shrink-0 w-7">
                                  {isHourly ? 'hrs' : 'qty'}
                                </span>
                              </div>
                            </td>

                            <td className="py-2.5 px-2">
                              <div className="flex items-center justify-end gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={item.rate}
                                  onChange={(e) =>
                                    handleUpdateItem(
                                      item.id,
                                      'rate',
                                      Math.max(0, parseFloat(e.target.value) || 0)
                                    )
                                  }
                                  className="w-full bg-white border border-[#ced4da] rounded px-2 py-1.5 text-sm text-right text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                                />
                                <span className="text-xs font-mono text-[#6c757d] shrink-0 w-7 text-right">
                                  {isHourly ? '/hr' : 'flat'}
                                </span>
                              </div>
                            </td>

                            <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#212529]">
                              {fmt(lineTotal)}
                            </td>

                            <td className="py-2.5 px-2 text-center">
                              {currentInvoice.items.length > 1 && (
                                <button
                                  onClick={() => handleRemoveItem(item.id)}
                                  className="text-[#dc3545] hover:bg-[#f8d7da] p-1 rounded cursor-pointer"
                                  title="Remove Item"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Bottom Quick Row */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={handleAddHourlyItem}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#0d6efd] hover:bg-[#cfe2ff]/40 py-1.5 px-3 rounded border border-dashed border-[#0d6efd] cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" /> + Add More Hours Worked
                  </button>
                  <button
                    type="button"
                    onClick={handleAddFixedItem}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#6610f2] hover:bg-[#e9ecef] py-1.5 px-3 rounded border border-dashed border-[#6610f2] cursor-pointer"
                  >
                    <Tag className="w-3.5 h-3.5" /> + Add Fixed Deliverable
                  </button>
                </div>
              </div>
            </div>

            {/* Calculations & Notes Dual Box */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Payment Info & Notes */}
              <div className="lg:col-span-7 space-y-4">
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
                    <label className="text-xs font-semibold uppercase text-[#495057]">
                      Payment Instructions &amp; Bank Remittance
                    </label>
                    <span className="text-xs text-[#198754] font-mono inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      {businessProfile.accountNumber || 'Not set'} ({businessProfile.bankName})
                    </span>
                  </div>
                  <div className="p-4">
                    <textarea
                      rows={4}
                      value={currentInvoice.paymentInstructions}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({
                          ...prev,
                          paymentInstructions: e.target.value,
                        }))
                      }
                      placeholder="Direct wire instructions, PayPal link, routing details..."
                      className="w-full bg-white border border-[#ced4da] rounded p-2.5 text-xs font-mono text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentInvoice((prev) => ({
                            ...prev,
                            paymentInstructions: generatePaymentInstructions(businessProfile),
                          }));
                          showToast('Payment instructions synced from profile.', 'success');
                        }}
                        className="text-xs text-[#0d6efd] hover:underline inline-flex items-center gap-1 font-medium cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Sync From Profile Bank Details
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowSettingsModal(true)}
                        className="text-xs text-[#6c757d] hover:text-[#212529] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Settings className="w-3 h-3" /> Edit Profile
                      </button>
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
                    <label className="text-xs font-semibold uppercase text-[#495057]">
                      Terms &amp; Client Memo
                    </label>
                  </div>
                  <div className="p-4">
                    <textarea
                      rows={2}
                      value={currentInvoice.notes}
                      onChange={(e) =>
                        setCurrentInvoice((prev) => ({ ...prev, notes: e.target.value }))
                      }
                      placeholder="e.g. Payment due within 14 days."
                      className="w-full bg-white border border-[#ced4da] rounded p-2.5 text-xs text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                    />
                  </div>
                </div>
              </div>

              {/* Right Column: Financial Totals Breakdown */}
              <div className="lg:col-span-5">
                <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
                    <h4 className="text-xs font-semibold uppercase text-[#495057]">Invoice Totals</h4>
                  </div>

                  <div className="p-4 space-y-3 text-sm">
                    <div className="space-y-1">
                      <div className="flex justify-between items-center text-[#212529]">
                        <span>Combined Subtotal</span>
                        <span className="font-mono font-semibold">{fmt(financials.subtotal)}</span>
                      </div>

                      {financials.totalHoursWorked > 0 && (
                        <div className="flex justify-between items-center text-xs text-[#6c757d] pl-2">
                          <span>&bull; Hours Worked ({financials.totalHoursWorked.toFixed(1)} hrs)</span>
                          <span className="font-mono">{fmt(financials.hourlySubtotal)}</span>
                        </div>
                      )}

                      {financials.fixedSubtotal > 0 && (
                        <div className="flex justify-between items-center text-xs text-[#6c757d] pl-2">
                          <span>&bull; Fixed Deliverables ({financials.fixedCount} items)</span>
                          <span className="font-mono">{fmt(financials.fixedSubtotal)}</span>
                        </div>
                      )}
                    </div>

                    {/* Discount input */}
                    <div className="flex items-center justify-between gap-2 text-xs text-[#495057] pt-2 border-t border-[#dee2e6]">
                      <div className="flex items-center gap-2">
                        <span>Discount</span>
                        <select
                          value={currentInvoice.discountType}
                          onChange={(e) =>
                            setCurrentInvoice((prev) => ({
                              ...prev,
                              discountType: e.target.value as any,
                            }))
                          }
                          className="bg-white border border-[#ced4da] text-xs text-[#212529] rounded px-1.5 py-0.5"
                        >
                          <option value="percent">% Off</option>
                          <option value="flat">{sym} Off</option>
                        </select>
                      </div>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={currentInvoice.discountValue}
                          onChange={(e) =>
                            setCurrentInvoice((prev) => ({
                              ...prev,
                              discountValue: Math.max(0, parseFloat(e.target.value) || 0),
                            }))
                          }
                          className="w-16 bg-white border border-[#ced4da] rounded px-2 py-0.5 text-right text-xs text-[#212529]"
                        />
                        <span className="font-mono text-[#dc3545] w-20 text-right">
                          -{fmt(financials.discountAmount)}
                        </span>
                      </div>
                    </div>

                    {/* Tax input */}
                    <div className="flex items-center justify-between gap-2 text-xs text-[#495057]">
                      <span>Tax / GCT (%)</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          max="100"
                          value={currentInvoice.taxRate}
                          onChange={(e) =>
                            setCurrentInvoice((prev) => ({
                              ...prev,
                              taxRate: Math.max(0, parseFloat(e.target.value) || 0),
                            }))
                          }
                          className="w-16 bg-white border border-[#ced4da] rounded px-2 py-0.5 text-right text-xs text-[#212529]"
                        />
                        <span className="font-mono text-[#212529] w-20 text-right">
                          +{fmt(financials.taxAmount)}
                        </span>
                      </div>
                    </div>

                    <div className="border-t border-[#dee2e6] pt-2.5 flex justify-between items-center font-semibold text-[#212529]">
                      <span>Total Amount</span>
                      <span className="font-mono">{fmt(financials.totalAmount)}</span>
                    </div>

                    {/* Deposit */}
                    <div className="flex items-center justify-between gap-2 text-xs text-[#495057]">
                      <span>Deposit / Upfront Paid</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={currentInvoice.depositAmount}
                          onChange={(e) =>
                            setCurrentInvoice((prev) => ({
                              ...prev,
                              depositAmount: Math.max(0, parseFloat(e.target.value) || 0),
                            }))
                          }
                          className="w-24 bg-white border border-[#ced4da] rounded px-2 py-0.5 text-right text-xs text-[#212529]"
                        />
                        <span className="font-mono text-[#198754] w-20 text-right">
                          -{fmt(financials.deposit)}
                        </span>
                      </div>
                    </div>

                    {/* Net Balance Due Box */}
                    <div className="mt-3 p-3.5 rounded bg-[#cfe2ff] border border-[#b6effb] flex items-center justify-between text-[#084298]">
                      <div>
                        <div className="text-xs font-bold uppercase">Net Balance Due</div>
                        <div className="text-xs">Due {currentInvoice.dueDate}</div>
                      </div>
                      <div className="text-2xl font-bold font-mono">{fmt(financials.balanceDue)}</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: LIVE INVOICE DOCUMENT PREVIEW (PRINT COMPLIANT) */}
        {/* ========================================================================= */}
        {activeTab === 'preview' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 no-print bg-white border border-[#dee2e6] p-3.5 rounded-md shadow-xs">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="text-[#6c757d]">Previewing:</span>
                <span className="font-bold font-mono text-[#212529]">{currentInvoice.invoiceNumber}</span>
                <span
                  className={`uppercase font-semibold px-2 py-0.5 rounded ${
                    currentInvoice.status === 'paid'
                      ? 'bg-[#d1e7dd] text-[#0f5132]'
                      : currentInvoice.status === 'sent'
                      ? 'bg-[#cfe2ff] text-[#084298]'
                      : currentInvoice.status === 'overdue'
                      ? 'bg-[#f8d7da] text-[#842029]'
                      : 'bg-[#e9ecef] text-[#495057]'
                  }`}
                >
                  {currentInvoice.status}
                </span>

                {financials.totalHoursWorked > 0 && (
                  <span className="hidden sm:inline-flex items-center gap-1 font-mono text-[#084298] px-2 py-0.5 rounded bg-[#cfe2ff]">
                    <Clock className="w-3 h-3" /> {financials.totalHoursWorked.toFixed(1)} hrs
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setActiveTab('editor')}
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded cursor-pointer"
                >
                  Back to Edit
                </button>
                <button
                  onClick={handlePrint}
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Print
                </button>
                <button
                  onClick={() => handleOpenEmailModal()}
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Mail className="w-3.5 h-3.5 text-[#0d6efd]" /> Compose Email
                </button>
                <button
                  onClick={handleGeneratePdf}
                  disabled={isGeneratingPdf}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Download PDF
                </button>
              </div>
            </div>

            {/* --- THE PHYSICAL INVOICE PAPER SHEET (A4 / Letter Styling) --- */}
            <div className="max-w-4xl mx-auto bg-white text-slate-900 rounded-2xl shadow-2xl p-8 sm:p-12 border border-slate-200 print-shadow-none">
              {/* Paper Header */}
              <div className="flex flex-col sm:flex-row justify-between items-start border-b-2 border-blue-600 pb-8 gap-6">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 uppercase">
                    {businessProfile.name}
                  </h2>
                  <p className="text-sm text-blue-600 font-semibold mt-0.5">{businessProfile.title}</p>
                  <div className="text-xs text-slate-500 mt-2 space-y-0.5">
                    <p>{businessProfile.company}</p>
                    <p>{businessProfile.address}</p>
                    <p>
                      {businessProfile.email} • {businessProfile.phone}
                    </p>
                    {businessProfile.taxId && <p className="font-mono">Tax ID: {businessProfile.taxId}</p>}
                  </div>
                </div>

                <div className="text-left sm:text-right">
                  <h3 className="text-3xl sm:text-4xl font-black tracking-tighter text-slate-900">
                    INVOICE
                  </h3>
                  <p className="text-sm font-mono text-blue-600 font-bold mt-1">
                    #{currentInvoice.invoiceNumber}
                  </p>
                  {/* Watermark status stamp */}
                  <div className="mt-3 inline-block">
                    <span
                      className={`text-xs font-mono uppercase tracking-widest px-3 py-1 rounded-md border-2 font-bold ${
                        currentInvoice.status === 'paid'
                          ? 'border-emerald-600 text-emerald-600'
                          : currentInvoice.status === 'overdue'
                          ? 'border-rose-600 text-rose-600'
                          : 'border-slate-400 text-slate-600'
                      }`}
                    >
                      {currentInvoice.status}
                    </span>
                  </div>
                </div>
              </div>

              {/* Billed To & Dates Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-8 my-8 py-4 border-b border-slate-100">
                <div>
                  <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider mb-2 font-semibold">
                    BILLED TO:
                  </div>
                  <div className="font-bold text-slate-900 text-base">
                    {currentInvoice.client.name || 'Valued Client'}
                  </div>
                  {currentInvoice.client.company && (
                    <div className="text-sm text-slate-700 font-medium">
                      {currentInvoice.client.company}
                    </div>
                  )}
                  {currentInvoice.client.address && (
                    <div className="text-xs text-slate-500 mt-1 max-w-xs">
                      {currentInvoice.client.address}
                    </div>
                  )}
                  <div className="text-xs text-slate-500 mt-1">
                    {currentInvoice.client.email} {currentInvoice.client.phone ? `• ${currentInvoice.client.phone}` : ''}
                  </div>
                </div>

                <div className="sm:text-right space-y-1.5 text-xs">
                  <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider mb-2 font-semibold">
                    DETAILS:
                  </div>
                  <div className="flex justify-between sm:justify-end gap-4">
                    <span className="text-slate-500">Invoice Date:</span>
                    <span className="font-semibold text-slate-800">{currentInvoice.issueDate}</span>
                  </div>
                  <div className="flex justify-between sm:justify-end gap-4">
                    <span className="text-slate-500">Due Date:</span>
                    <span className="font-bold text-blue-700">{currentInvoice.dueDate}</span>
                  </div>
                  <div className="flex justify-between sm:justify-end gap-4">
                    <span className="text-slate-500">Payment Terms:</span>
                    <span className="font-medium text-slate-800">{currentInvoice.paymentTerms}</span>
                  </div>
                  <div className="flex justify-between sm:justify-end gap-4">
                    <span className="text-slate-500">Currency:</span>
                    <span className="font-mono font-bold text-slate-800">{currentInvoice.currency}</span>
                  </div>
                  {currentInvoice.poNumber && (
                    <div className="flex justify-between sm:justify-end gap-4">
                      <span className="text-slate-500">PO / Ref:</span>
                      <span className="font-mono text-slate-800">{currentInvoice.poNumber}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Timesheet Summary Callout Box if Hours Exist */}
              {financials.totalHoursWorked > 0 && (
                <div className="mb-6 p-4 rounded-xl bg-blue-50/80 border border-blue-200/80 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
                    <Clock className="w-4 h-4 text-blue-600" />
                    Billable Timesheet Log:
                    <span className="font-mono text-blue-700">{financials.totalHoursWorked.toFixed(1)} Total Hours Worked</span>
                  </div>
                  <div className="text-xs font-mono text-blue-800 font-semibold">
                    Hourly Subtotal: {fmt(financials.hourlySubtotal)}
                  </div>
                </div>
              )}

              {/* Items Table */}
              <div className="overflow-x-auto my-6">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-100 text-[11px] font-mono uppercase text-slate-600">
                      <th className="py-3 px-3 w-10 text-center">#</th>
                      <th className="py-3 px-3">Description & Scope</th>
                      <th className="py-3 px-3 w-28 text-center">Billing Type</th>
                      <th className="py-3 px-3 w-24 text-center">Hours / Qty</th>
                      <th className="py-3 px-3 w-28 text-right">Rate</th>
                      <th className="py-3 px-3 w-28 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {currentInvoice.items.map((item, idx) => {
                      const isHourly = item.type === 'hourly';

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/60">
                          <td className="py-3.5 px-3 text-center text-xs font-mono text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-3.5 px-3 text-slate-800 font-medium">
                            <div>{item.description}</div>
                            {item.dateWorked && (
                              <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                                Period: {item.dateWorked}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-center">
                            <span
                              className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-full ${
                                isHourly
                                  ? 'bg-blue-100 text-blue-700'
                                  : 'bg-purple-100 text-purple-700'
                              }`}
                            >
                              {isHourly ? 'Hours Worked' : item.type}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-center text-slate-700 font-mono font-semibold">
                            {item.quantity} {isHourly ? 'hrs' : ''}
                          </td>
                          <td className="py-3.5 px-3 text-right text-slate-600 font-mono">
                            {fmt(item.rate)}
                            {isHourly ? '/hr' : ''}
                          </td>
                          <td className="py-3.5 px-3 text-right font-bold text-slate-900 font-mono">
                            {fmt(item.quantity * item.rate)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Totals & Notes Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 pt-4 border-t border-slate-200">
                {/* Remittance & Terms */}
                <div className="space-y-4">
                  {currentInvoice.paymentInstructions && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider font-bold mb-1.5">
                        Payment Remittance Instructions
                      </div>
                      <pre className="text-xs font-mono text-slate-700 whitespace-pre-wrap leading-relaxed">
                        {currentInvoice.paymentInstructions}
                      </pre>
                    </div>
                  )}

                  {currentInvoice.notes && (
                    <div className="text-xs text-slate-500 italic">
                      <span className="font-bold not-italic text-slate-700">Note: </span>
                      {currentInvoice.notes}
                    </div>
                  )}
                </div>

                {/* Numbers Breakdown */}
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between py-1 border-b border-slate-100 text-slate-600">
                    <span>Subtotal</span>
                    <span className="font-mono font-medium">{fmt(financials.subtotal)}</span>
                  </div>

                  {financials.totalHoursWorked > 0 && financials.fixedSubtotal > 0 && (
                    <>
                      <div className="flex justify-between text-xs text-slate-500 pl-2">
                        <span>• Hours Worked ({financials.totalHoursWorked.toFixed(1)} hrs):</span>
                        <span className="font-mono">{fmt(financials.hourlySubtotal)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-slate-500 pl-2">
                        <span>• Fixed Deliverables:</span>
                        <span className="font-mono">{fmt(financials.fixedSubtotal)}</span>
                      </div>
                    </>
                  )}

                  {financials.discountAmount > 0 && (
                    <div className="flex justify-between py-1 border-b border-slate-100 text-slate-600">
                      <span>Discount</span>
                      <span className="font-mono text-red-600">-{fmt(financials.discountAmount)}</span>
                    </div>
                  )}

                  {currentInvoice.taxRate > 0 && (
                    <div className="flex justify-between py-1 border-b border-slate-100 text-slate-600">
                      <span>Tax / GCT ({currentInvoice.taxRate}%)</span>
                      <span className="font-mono">+{fmt(financials.taxAmount)}</span>
                    </div>
                  )}

                  <div className="flex justify-between py-1 text-slate-900 font-bold">
                    <span>Total Amount</span>
                    <span className="font-mono">{fmt(financials.totalAmount)}</span>
                  </div>

                  {financials.deposit > 0 && (
                    <div className="flex justify-between py-1 text-emerald-600 font-medium">
                      <span>Deposit Paid</span>
                      <span className="font-mono">-{fmt(financials.deposit)}</span>
                    </div>
                  )}

                  {/* Net Due Highlight */}
                  <div className="mt-4 p-4 rounded-xl bg-blue-50 border-2 border-blue-600 flex justify-between items-center text-blue-900">
                    <span className="font-bold text-sm uppercase tracking-wider">Balance Due</span>
                    <span className="text-2xl font-black font-mono text-blue-700">
                      {fmt(financials.balanceDue)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Thank you & Footer */}
              <div className="mt-12 pt-6 border-t border-slate-200 text-center text-xs text-slate-400">
                <p className="font-medium text-slate-600">Thank you for your business!</p>
                <p className="mt-0.5">
                  Direct inquiries to {businessProfile.email} or call {businessProfile.phone}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: INVOICE ARCHIVE & HISTORY */}
        {/* ========================================================================= */}
        {activeTab === 'history' && (
          <div className="space-y-4 no-print">
            {/* Filter & Search Bar */}
            <div className="p-4 rounded-md bg-white border border-[#dee2e6] shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6c757d] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search invoices by client, invoice #, PO..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                />
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {(['all', 'draft', 'sent', 'paid', 'overdue'] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setStatusFilter(st)}
                    className={`px-3 py-1.5 rounded text-xs font-medium capitalize border transition-colors cursor-pointer ${
                      statusFilter === st
                        ? 'bg-[#0d6efd] border-[#0d6efd] text-white'
                        : 'bg-white border-[#ced4da] text-[#495057] hover:bg-[#f8f9fa]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {/* Backup JSON tools */}
              <div className="flex items-center gap-2">
                <button
                  onClick={handleExportJson}
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] rounded border border-[#ced4da] inline-flex items-center gap-1.5 cursor-pointer"
                  title="Export backup JSON"
                >
                  <FolderDown className="w-3.5 h-3.5" /> Backup
                </button>

                <label
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] rounded border border-[#ced4da] inline-flex items-center gap-1.5 cursor-pointer"
                  title="Import JSON backup"
                >
                  <Upload className="w-3.5 h-3.5" /> Restore
                  <input
                    type="file"
                    accept=".json"
                    onChange={handleImportJson}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            {/* Invoices List Table */}
            {filteredInvoices.length === 0 ? (
              <div className="text-center py-12 p-6 rounded-md bg-white border border-[#dee2e6]">
                <Receipt className="w-10 h-10 text-[#adb5bd] mx-auto mb-2" />
                <h3 className="text-base font-semibold text-[#212529]">No invoices found</h3>
                <p className="text-sm text-[#6c757d] mt-1 max-w-sm mx-auto">
                  {searchQuery || statusFilter !== 'all'
                    ? 'No invoices match your current search or filter criteria.'
                    : "You haven't saved any invoices to your archive yet."}
                </p>
                <button
                  onClick={handleNewInvoice}
                  className="mt-4 px-4 py-1.5 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-sm font-medium rounded cursor-pointer"
                >
                  Create First Invoice
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-md bg-white border border-[#dee2e6] shadow-xs">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-xs font-semibold uppercase text-[#495057]">
                      <th className="py-3 px-4">Invoice #</th>
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Billing Profile</th>
                      <th className="py-3 px-4">Issue Date</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Balance Due</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dee2e6]">
                    {filteredInvoices.map((inv) => {
                      const { balanceDue, totalHoursWorked } = calculateFinancials(inv);
                      const invSym = CURRENCY_SYMBOLS[inv.currency] || '$';
                      return (
                        <tr key={inv.id} className="odd:bg-white even:bg-[#f8f9fa] hover:bg-[#e9ecef]/60">
                          <td className="py-3 px-4 font-mono font-semibold text-[#0d6efd]">
                            {inv.invoiceNumber}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-[#212529]">
                              {inv.client.name || 'Unnamed Client'}
                            </div>
                            {inv.client.company && (
                              <div className="text-xs text-[#6c757d]">{inv.client.company}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono">
                            {totalHoursWorked > 0 ? (
                              <span className="text-[#0d6efd] inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" /> {totalHoursWorked.toFixed(1)} hrs
                              </span>
                            ) : (
                              <span className="text-[#6610f2] inline-flex items-center gap-1">
                                <Tag className="w-3 h-3" /> Fixed Milestone
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-xs font-mono text-[#6c757d]">
                            {inv.issueDate}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`text-xs uppercase font-semibold px-2 py-0.5 rounded ${
                                inv.status === 'paid'
                                  ? 'bg-[#d1e7dd] text-[#0f5132]'
                                  : inv.status === 'sent'
                                  ? 'bg-[#cfe2ff] text-[#084298]'
                                  : inv.status === 'overdue'
                                  ? 'bg-[#f8d7da] text-[#842029]'
                                  : 'bg-[#e9ecef] text-[#495057]'
                              }`}
                            >
                              {inv.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold text-[#212529]">
                            {invSym}
                            {balanceDue.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => handleLoadInvoice(inv)}
                                className="px-2.5 py-1 text-xs font-medium text-[#0d6efd] hover:bg-[#cfe2ff]/40 rounded cursor-pointer"
                                title="Open in Builder"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDuplicateInvoice(inv)}
                                className="p-1.5 text-[#495057] hover:bg-[#e9ecef] rounded cursor-pointer"
                                title="Duplicate Invoice"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => handleDeleteInvoice(inv.id)}
                                className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                                title="Delete Invoice"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* MODAL: QUICK TIMESHEET & HOURS WORKED CALCULATOR (no-print) */}
      {/* ========================================================================= */}
      {showTimesheetModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 no-print">
          <div className="max-w-lg w-full bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-[#0d6efd]" />
                <h3 className="text-base font-semibold text-[#212529]">Timesheet &amp; Hours Calculator</h3>
              </div>
              <button
                onClick={() => setShowTimesheetModal(false)}
                className="text-[#6c757d] hover:text-[#212529] text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Task / Deliverable Name</label>
                <input
                  type="text"
                  value={timesheetTask}
                  onChange={(e) => setTimesheetTask(e.target.value)}
                  className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Timesheet Period</label>
                  <input
                    type="text"
                    value={timesheetPeriod}
                    placeholder="e.g. Week 1 or Sprint 3"
                    onChange={(e) => setTimesheetPeriod(e.target.value)}
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Hourly Rate ({sym}/hr)</label>
                  <input
                    type="number"
                    value={timesheetRate}
                    onChange={(e) => setTimesheetRate(Math.max(0, parseFloat(e.target.value) || 0))}
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-2">Daily Hours Logged</label>
                <div className="grid grid-cols-7 gap-1.5 text-center">
                  {(
                    [
                      ['Mon', 'mon'],
                      ['Tue', 'tue'],
                      ['Wed', 'wed'],
                      ['Thu', 'thu'],
                      ['Fri', 'fri'],
                      ['Sat', 'sat'],
                      ['Sun', 'sun'],
                    ] as const
                  ).map(([dayLabel, dayKey]) => (
                    <div key={dayKey} className="bg-[#f8f9fa] border border-[#ced4da] rounded p-1.5">
                      <span className="text-[11px] font-medium text-[#6c757d] block mb-1">{dayLabel}</span>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={dailyHours[dayKey]}
                        onChange={(e) =>
                          setDailyHours((prev) => ({
                            ...prev,
                            [dayKey]: Math.max(0, parseFloat(e.target.value) || 0),
                          }))
                        }
                        className="w-full bg-white border border-[#dee2e6] rounded text-center text-xs font-mono font-bold text-[#212529] py-0.5 focus:outline-none"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {(() => {
                const totalH =
                  dailyHours.mon +
                  dailyHours.tue +
                  dailyHours.wed +
                  dailyHours.thu +
                  dailyHours.fri +
                  dailyHours.sat +
                  dailyHours.sun;
                const totalVal = totalH * timesheetRate;

                return (
                  <div className="p-3.5 rounded bg-[#cfe2ff] border border-[#b6effb] flex items-center justify-between text-[#084298]">
                    <div>
                      <div className="text-xs font-semibold uppercase">Total Logged Hours</div>
                      <div className="text-lg font-bold font-mono">{totalH.toFixed(1)} hrs</div>
                    </div>
                    <div className="text-right">
                      <div className="text-xs font-semibold uppercase">Calculated Charge</div>
                      <div className="text-lg font-bold font-mono">{fmt(totalVal)}</div>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="px-5 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTimesheetModal(false)}
                className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleInsertTimesheetHours}
                className="px-4 py-1.5 text-sm font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Insert into Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SENDER PROFILE & BANK DETAILS SETTINGS (no-print) */}
      {/* ========================================================================= */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 no-print">
          <div className="max-w-2xl w-full bg-white border border-[#dee2e6] rounded-md shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#0d6efd]" />
                <h3 className="text-base font-semibold text-[#212529]">Business &amp; Remittance Profile</h3>
              </div>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="text-[#6c757d] hover:text-[#212529] text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Full Name</label>
                  <input
                    type="text"
                    value={businessProfile.name}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Professional Title</label>
                  <input
                    type="text"
                    value={businessProfile.title}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({ ...prev, title: e.target.value }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Company / Brand</label>
                  <input
                    type="text"
                    value={businessProfile.company}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({ ...prev, company: e.target.value }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Tax / TRN ID</label>
                  <input
                    type="text"
                    value={businessProfile.taxId}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({ ...prev, taxId: e.target.value }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Default Hourly Rate ($/hr)</label>
                  <input
                    type="number"
                    value={businessProfile.defaultHourlyRate || 75}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({
                        ...prev,
                        defaultHourlyRate: Math.max(0, parseFloat(e.target.value) || 0),
                      }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Email Address</label>
                  <input
                    type="email"
                    value={businessProfile.email}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({ ...prev, email: e.target.value }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={businessProfile.phone}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({ ...prev, phone: e.target.value }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Business Address</label>
                <input
                  type="text"
                  value={businessProfile.address}
                  onChange={(e) =>
                    setBusinessProfile((prev) => ({ ...prev, address: e.target.value }))
                  }
                  className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                />
              </div>

              {/* Banking & Remittance Details */}
              <div className="border-t border-[#dee2e6] pt-4 space-y-3">
                <h4 className="text-xs font-semibold uppercase text-[#212529] flex items-center gap-1.5">
                  <CreditCard className="w-4 h-4 text-[#0d6efd]" /> Banking &amp; Remittance Details
                </h4>

                <div className="p-3 bg-[#cff4fc] border border-[#b6effb] rounded text-xs text-[#055160] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Bank details specified here populate invoice payment instructions and exported PDF remittances.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Bank Name</label>
                    <input
                      type="text"
                      placeholder="e.g. National Commercial Bank"
                      value={businessProfile.bankName}
                      onChange={(e) =>
                        setBusinessProfile((prev) => ({ ...prev, bankName: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Account Holder Name</label>
                    <input
                      type="text"
                      value={businessProfile.accountName}
                      onChange={(e) =>
                        setBusinessProfile((prev) => ({ ...prev, accountName: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Account Number</label>
                    <input
                      type="text"
                      value={businessProfile.accountNumber}
                      onChange={(e) =>
                        setBusinessProfile((prev) => ({ ...prev, accountNumber: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Routing / SWIFT</label>
                    <input
                      type="text"
                      value={businessProfile.swiftBic}
                      onChange={(e) =>
                        setBusinessProfile((prev) => ({ ...prev, swiftBic: e.target.value }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Online Payment Link</label>
                  <input
                    type="url"
                    placeholder="https://paypal.me/yourusername"
                    value={businessProfile.paymentLink}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({ ...prev, paymentLink: e.target.value }))
                    }
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                  />
                </div>
              </div>

              {/* Default Upfront Deposit Settings */}
              <div className="border-t border-[#dee2e6] pt-4 space-y-3">
                <label className="flex items-center justify-between p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded cursor-pointer">
                  <div>
                    <div className="text-xs font-semibold text-[#212529]">Enable Default Deposit on New Invoices</div>
                    <div className="text-xs text-[#6c757d]">Automatically include an upfront deposit on new invoices.</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={!!businessProfile.enableDefaultDeposit}
                    onChange={(e) =>
                      setBusinessProfile((prev) => ({
                        ...prev,
                        enableDefaultDeposit: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 accent-[#0d6efd]"
                  />
                </label>

                {businessProfile.enableDefaultDeposit && (
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Default Deposit Amount ($)</label>
                    <input
                      type="number"
                      min="0"
                      value={businessProfile.defaultDepositAmount || 0}
                      onChange={(e) =>
                        setBusinessProfile((prev) => ({
                          ...prev,
                          defaultDepositAmount: Math.max(0, parseFloat(e.target.value) || 0),
                        }))
                      }
                      className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] font-mono"
                      placeholder="0.00"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex items-center justify-end gap-2">
              <button
                onClick={() => setShowSettingsModal(false)}
                className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => handleSaveBusinessProfile(businessProfile)}
                className="px-4 py-1.5 text-sm font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded cursor-pointer"
              >
                Save Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CLIENT EMAIL COMPOSER (no-print) */}
      {/* ========================================================================= */}
      {showEmailModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 no-print">
          <div className="max-w-2xl w-full bg-white border border-[#dee2e6] rounded-md shadow-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#0d6efd]" />
                <h3 className="text-base font-semibold text-[#212529]">Client Invoice Email Composer</h3>
              </div>
              <button
                onClick={() => setShowEmailModal(false)}
                className="text-[#6c757d] hover:text-[#212529] text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm">
              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1.5">Email Template</label>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    ['standard', 'Standard'],
                    ['timesheet', 'Hours & Timesheet'],
                    ['milestone', 'Milestone Complete'],
                    ['brief', 'Short & Direct'],
                    ['reminder', 'Friendly Reminder'],
                  ].map(([toneKey, toneLabel]) => (
                    <button
                      key={toneKey}
                      type="button"
                      onClick={() => handleChangeTone(toneKey as any)}
                      className={`px-3 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
                        emailTone === toneKey
                          ? 'bg-[#0d6efd] border-[#0d6efd] text-white'
                          : 'bg-white border-[#ced4da] text-[#495057] hover:bg-[#f8f9fa]'
                      }`}
                    >
                      {toneLabel}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-semibold text-[#6c757d] w-14">To:</span>
                  <span className="font-mono text-[#212529] bg-[#f8f9fa] px-2.5 py-1.5 rounded border border-[#dee2e6] flex-1">
                    {currentInvoice.client.email || 'No email specified for client'}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Subject Line</label>
                  <input
                    type="text"
                    value={customSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                    className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-xs font-mono text-[#212529]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Email Body</label>
                  <textarea
                    rows={12}
                    value={customBody}
                    onChange={(e) => setCustomBody(e.target.value)}
                    className="w-full bg-white border border-[#ced4da] rounded p-3 text-xs font-mono text-[#212529] leading-relaxed"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#6c757d]">Attach your exported PDF before sending.</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLaunchMailto}
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Open in Mail App
                </button>
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="px-3.5 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedEmail ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedEmail ? 'Copied!' : 'Copy Subject & Body'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* --- ADMIN CLOUD SYNC LOGIN MODAL --- */}
      {showAdminLoginModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 no-print">
          <div className="w-full max-w-md bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#0d6efd]" />
                <h2 className="text-sm font-semibold text-[#212529]">Admin Cloud Sync Sign-In</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminLoginModal(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdminLogin} className="p-5 space-y-4">
              <p className="text-xs text-[#6c757d]">
                Sign in with your administrator account to load and persist your private business profile, clients, and invoices from the server database.
              </p>

              {adminLoginError && (
                <div className="rounded border border-[#f5c2c7] bg-[#f8d7da] text-[#842029] px-3 py-2 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{adminLoginError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Password</label>
                <input
                  type="password"
                  required
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setShowAdminLoginModal(false)}
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isLoggingInAdmin}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] disabled:opacity-60 rounded cursor-pointer"
                >
                  {isLoggingInAdmin ? 'Signing in...' : 'Sign In & Sync'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- RESET GUEST SANDBOX MODAL --- */}
      {showResetDemoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 no-print">
          <div className="w-full max-w-md bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-[#dc3545]" />
                <h2 className="text-sm font-semibold text-[#212529]">Reset Browser Sandbox?</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowResetDemoModal(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-[#495057]">
                This will clear the invoices, clients, and business profile saved in your browser and restore the default sample data.
              </p>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setShowResetDemoModal(false)}
                  className="px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleResetGuestSandbox}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-[#dc3545] hover:bg-[#bb2d3b] rounded cursor-pointer"
                >
                  Reset Sandbox
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
