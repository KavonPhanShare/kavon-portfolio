'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  HardHat,
  Package,
  Layers,
  Calculator,
  ClipboardList,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Search,
  RefreshCw,
  ArrowUpDown,
  Printer,
  RotateCcw,
  Check,
  X,
  ChevronDown,
  ChevronUp
} from 'lucide-react';

interface Summary {
  total_materials: number;
  inventory_value: number;
  low_stock_count: number;
  total_products: number;
  total_quotes: number;
  fulfilled_quotes: number;
  fulfilled_revenue: number;
}

interface Material {
  id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unit_cost: number;
  stock_qty: number;
  reorder_level: number;
  supplier: string;
  stock_value: number;
  stock_status: 'in_stock' | 'low_stock' | 'out_of_stock';
}

interface BomItem {
  id?: number;
  material_id: number;
  qty_per_unit: number;
  sku?: string;
  material_name?: string;
  category?: string;
  unit?: string;
  unit_cost?: number;
  stock_qty?: number;
  line_cost_per_unit?: number;
}

interface ConstructionProduct {
  id: number;
  code: string;
  name: string;
  description: string;
  labor_cost_per_unit: number;
  default_markup_pct: number;
  bom_items: BomItem[];
  material_cost_per_unit: number;
  total_cost_per_unit: number;
  max_buildable_units: number;
  bottleneck_material: string | null;
}

interface QuoteProductLine {
  product_id: number;
  code: string;
  product_name: string;
  quantity: number;
  unit_material_cost: number;
  unit_labor_cost: number;
  line_materials_cost: number;
  line_labor_cost: number;
}

interface QuoteMaterialRequirement {
  material_id: number;
  sku: string;
  name: string;
  category: string;
  unit: string;
  unit_cost: number;
  stock_qty: number;
  required_qty: number;
  line_cost: number;
  shortage_qty: number;
  in_stock: boolean;
}

interface QuoteCalculation {
  product_lines: QuoteProductLine[];
  materials_required: QuoteMaterialRequirement[];
  materials_subtotal: number;
  labor_subtotal: number;
  markup_pct: number;
  markup_amount: number;
  tax_pct: number;
  tax_amount: number;
  grand_total: number;
  has_shortages: boolean;
}

interface SavedQuote {
  id: number;
  quote_number: string;
  client_name: string;
  project_title: string;
  status: 'draft' | 'approved' | 'fulfilled' | 'cancelled';
  product_lines: QuoteProductLine[];
  materials_required: QuoteMaterialRequirement[];
  materials_subtotal: number;
  labor_subtotal: number;
  markup_pct: number;
  markup_amount: number;
  tax_pct: number;
  tax_amount: number;
  grand_total: number;
  inventory_deducted: boolean;
  notes: string;
  created_at: string;
  fulfilled_at?: string | null;
}

interface StockMovement {
  id: number;
  material_id: number;
  sku: string;
  material_name: string;
  unit: string;
  change_qty: number;
  balance_after: number;
  reason: string;
  reference_quote_id?: number | null;
  created_at: string;
}

const MATERIAL_CATEGORIES = [
  'Doors & Windows',
  'Plumbing',
  'Flooring & Tiles',
  'Roofing',
  'Masonry & Concrete',
  'Electrical',
  'Finishing & Paint',
  'Hardware & Fasteners',
  'General'
];

const getApiBaseUrl = () => {
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }
  return 'http://kavon-api:8100';
};

const fmtCurrency = (val: number) =>
  '$' + (Number(val) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export default function ConstructionPage() {
  const [activeTab, setActiveTab] = useState<'quote' | 'inventory' | 'products' | 'history'>('quote');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [materials, setMaterials] = useState<Material[]>([]);
  const [products, setProducts] = useState<ConstructionProduct[]>([]);
  const [quotes, setQuotes] = useState<SavedQuote[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Inventory Filters
  const [matSearch, setMatSearch] = useState('');
  const [matCategory, setMatCategory] = useState('all');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Quotation Engine State
  const [quoteClient, setQuoteClient] = useState('');
  const [quoteTitle, setQuoteTitle] = useState('');
  const [quoteMarkupPct, setQuoteMarkupPct] = useState<number>(15);
  const [quoteTaxPct, setQuoteTaxPct] = useState<number>(0);
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quoteLines, setQuoteLines] = useState<{ product_id: number; quantity: number }[]>([]);
  const [quoteCalc, setQuoteCalc] = useState<QuoteCalculation | null>(null);
  const [calculating, setCalculating] = useState(false);
  const [submittingQuote, setSubmittingQuote] = useState(false);

  // Modals State
  const [showMaterialModal, setShowMaterialModal] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<Material | null>(null);
  const [materialForm, setMaterialForm] = useState({
    sku: '',
    name: '',
    category: 'Masonry & Concrete',
    unit: 'unit',
    unit_cost: '',
    stock_qty: '',
    reorder_level: '5',
    supplier: ''
  });

  const [adjustTarget, setAdjustTarget] = useState<Material | null>(null);
  const [adjustMode, setAdjustMode] = useState<'add' | 'remove'>('add');
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustReason, setAdjustReason] = useState('Supplier Restock');

  const [showProductModal, setShowProductModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ConstructionProduct | null>(null);
  const [productForm, setProductForm] = useState({
    code: '',
    name: '',
    description: '',
    labor_cost_per_unit: '0',
    default_markup_pct: '15',
    bom_items: [] as { material_id: number; qty_per_unit: number }[]
  });

  const [confirmModal, setConfirmModal] = useState<{
    title: string;
    body: string;
    confirmLabel: string;
    confirmVariant: 'danger' | 'success' | 'primary';
    onConfirm: () => Promise<void>;
  } | null>(null);

  const [expandedQuoteId, setExpandedQuoteId] = useState<number | null>(null);

  const showBanner = (text: string, type: 'success' | 'error' = 'success') => {
    setBanner({ text, type });
    setTimeout(() => setBanner(null), 5000);
  };

  const fetchAllData = useCallback(async () => {
    setLoading(true);
    try {
      const base = getApiBaseUrl();
      const [sumRes, matRes, prodRes, qRes, movRes] = await Promise.all([
        fetch(`${base}/api/construction/summary`),
        fetch(`${base}/api/construction/materials`),
        fetch(`${base}/api/construction/products`),
        fetch(`${base}/api/construction/quotes`),
        fetch(`${base}/api/construction/movements?limit=100`)
      ]);

      if (sumRes.ok) setSummary(await sumRes.json());
      if (matRes.ok) setMaterials(await matRes.json());
      if (prodRes.ok) {
        const prods: ConstructionProduct[] = await prodRes.json();
        setProducts(prods);
        // Pre-populate first construction type in quotation builder if empty
        setQuoteLines(prev => {
          if (prev.length === 0 && prods.length > 0) {
            return [{ product_id: prods[0].id, quantity: 1 }];
          }
          return prev;
        });
      }
      if (qRes.ok) setQuotes(await qRes.json());
      if (movRes.ok) setMovements(await movRes.json());
    } catch (e) {
      showBanner('Failed to connect to Construction API server.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  // Live Quotation Calculation whenever selected products, quantities, markup, tax, or materials change
  useEffect(() => {
    const validLines = quoteLines.filter(l => l.product_id > 0 && l.quantity > 0);
    if (validLines.length === 0) {
      setQuoteCalc(null);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setCalculating(true);
      try {
        const res = await fetch(`${getApiBaseUrl()}/api/construction/quotes/calculate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            items: validLines,
            markup_pct: Number(quoteMarkupPct) || 0,
            tax_pct: Number(quoteTaxPct) || 0
          }),
          signal: controller.signal
        });
        if (res.ok) {
          setQuoteCalc(await res.json());
        } else {
          setQuoteCalc(null);
        }
      } catch (e) {
        // Ignore aborted fetches
      } finally {
        setCalculating(false);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [quoteLines, quoteMarkupPct, quoteTaxPct, materials, products]);

  // --- MATERIAL CRUD HANDLERS ---
  const openAddMaterial = () => {
    setEditingMaterial(null);
    setMaterialForm({
      sku: `MAT-${Math.floor(1000 + Math.random() * 9000)}`,
      name: '',
      category: 'Masonry & Concrete',
      unit: 'unit',
      unit_cost: '',
      stock_qty: '0',
      reorder_level: '5',
      supplier: ''
    });
    setShowMaterialModal(true);
  };

  const openEditMaterial = (m: Material) => {
    setEditingMaterial(m);
    setMaterialForm({
      sku: m.sku,
      name: m.name,
      category: m.category,
      unit: m.unit,
      unit_cost: String(m.unit_cost),
      stock_qty: String(m.stock_qty),
      reorder_level: String(m.reorder_level),
      supplier: m.supplier || ''
    });
    setShowMaterialModal(true);
  };

  const handleSaveMaterial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const base = getApiBaseUrl();
      const url = editingMaterial
        ? `${base}/api/construction/materials/${editingMaterial.id}`
        : `${base}/api/construction/materials`;
      const method = editingMaterial ? 'PUT' : 'POST';

      const body: Record<string, any> = {
        sku: materialForm.sku,
        name: materialForm.name,
        category: materialForm.category,
        unit: materialForm.unit,
        unit_cost: parseFloat(materialForm.unit_cost) || 0,
        reorder_level: parseFloat(materialForm.reorder_level) || 0,
        supplier: materialForm.supplier
      };
      if (!editingMaterial) {
        body.stock_qty = parseFloat(materialForm.stock_qty) || 0;
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (res.ok) {
        showBanner(editingMaterial ? `Updated material '${materialForm.name}'.` : `Added material '${materialForm.name}'.`);
        setShowMaterialModal(false);
        fetchAllData();
      } else {
        showBanner(data.detail || 'Failed to save material.', 'error');
      }
    } catch (err) {
      showBanner('Network error while saving material.', 'error');
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const raw = parseFloat(adjustQty);
    if (!raw || raw <= 0) {
      showBanner('Please enter a positive quantity to adjust.', 'error');
      return;
    }
    const signedChange = adjustMode === 'add' ? raw : -raw;

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/construction/materials/${adjustTarget.id}/adjust-stock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          change_qty: signedChange,
          reason: adjustReason.trim() || (adjustMode === 'add' ? 'Stock Restock' : 'Stock Write-Off')
        })
      });
      const data = await res.json();
      if (res.ok) {
        showBanner(
          `${adjustMode === 'add' ? 'Added' : 'Removed'} ${raw} ${adjustTarget.unit}(s) of ${adjustTarget.name}. New stock: ${data.stock_qty}.`
        );
        setAdjustTarget(null);
        setAdjustQty('');
        fetchAllData();
      } else {
        showBanner(data.detail || 'Failed to adjust stock.', 'error');
      }
    } catch (err) {
      showBanner('Network error while adjusting stock.', 'error');
    }
  };

  const requestDeleteMaterial = (m: Material) => {
    setConfirmModal({
      title: 'Delete Material',
      body: `Delete material "${m.name}" (${m.sku}) from warehouse inventory? Materials used in active Construction Types cannot be deleted.`,
      confirmLabel: 'Delete Material',
      confirmVariant: 'danger',
      onConfirm: async () => {
        const res = await fetch(`${getApiBaseUrl()}/api/construction/materials/${m.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
          showBanner(`Deleted material '${m.name}'.`);
          fetchAllData();
        } else {
          showBanner(data.detail || 'Could not delete material.', 'error');
        }
      }
    });
  };

  // --- CONSTRUCTION PRODUCT (BOM) HANDLERS ---
  const openAddProduct = () => {
    setEditingProduct(null);
    setProductForm({
      code: `CONST-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      description: '',
      labor_cost_per_unit: '1000',
      default_markup_pct: '15',
      bom_items: materials.length > 0 ? [{ material_id: materials[0].id, qty_per_unit: 1 }] : []
    });
    setShowProductModal(true);
  };

  const openEditProduct = (p: ConstructionProduct) => {
    setEditingProduct(p);
    setProductForm({
      code: p.code,
      name: p.name,
      description: p.description || '',
      labor_cost_per_unit: String(p.labor_cost_per_unit),
      default_markup_pct: String(p.default_markup_pct),
      bom_items: p.bom_items.map(b => ({ material_id: b.material_id, qty_per_unit: b.qty_per_unit }))
    });
    setShowProductModal(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (productForm.bom_items.length === 0) {
      showBanner('Add at least one required material to the Bill of Materials.', 'error');
      return;
    }

    // Deduplicate material IDs in case user selected same material twice
    const mergedMap = new Map<number, number>();
    for (const item of productForm.bom_items) {
      if (item.material_id > 0 && item.qty_per_unit > 0) {
        mergedMap.set(item.material_id, (mergedMap.get(item.material_id) || 0) + item.qty_per_unit);
      }
    }
    const cleanBom = Array.from(mergedMap.entries()).map(([material_id, qty_per_unit]) => ({
      material_id,
      qty_per_unit
    }));

    try {
      const base = getApiBaseUrl();
      const url = editingProduct
        ? `${base}/api/construction/products/${editingProduct.id}`
        : `${base}/api/construction/products`;
      const method = editingProduct ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: productForm.code,
          name: productForm.name,
          description: productForm.description,
          labor_cost_per_unit: parseFloat(productForm.labor_cost_per_unit) || 0,
          default_markup_pct: parseFloat(productForm.default_markup_pct) || 0,
          bom_items: cleanBom
        })
      });
      const data = await res.json();
      if (res.ok) {
        showBanner(data.message || 'Construction type saved.');
        setShowProductModal(false);
        fetchAllData();
      } else {
        showBanner(data.detail || 'Failed to save construction type.', 'error');
      }
    } catch (err) {
      showBanner('Network error while saving construction type.', 'error');
    }
  };

  const requestDeleteProduct = (p: ConstructionProduct) => {
    setConfirmModal({
      title: 'Delete Construction Type',
      body: `Delete "${p.name}" (${p.code}) and its Bill of Materials? Existing saved quotations will keep their historical snapshots.`,
      confirmLabel: 'Delete Type',
      confirmVariant: 'danger',
      onConfirm: async () => {
        const res = await fetch(`${getApiBaseUrl()}/api/construction/products/${p.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
          showBanner(`Deleted '${p.name}'.`);
          setQuoteLines(prev => prev.filter(l => l.product_id !== p.id));
          fetchAllData();
        } else {
          showBanner(data.detail || 'Failed to delete construction type.', 'error');
        }
      }
    });
  };

  // --- QUOTATION SUBMISSION & FULFILLMENT ---
  const handleCreateQuote = async (deductImmediately: boolean) => {
    if (!quoteClient.trim() || !quoteTitle.trim()) {
      showBanner('Please enter both Client Name and Project Title.', 'error');
      return;
    }
    const validLines = quoteLines.filter(l => l.product_id > 0 && l.quantity > 0);
    if (validLines.length === 0) {
      showBanner('Add at least one construction product with a positive quantity.', 'error');
      return;
    }

    setSubmittingQuote(true);
    try {
      const res = await fetch(`${getApiBaseUrl()}/api/construction/quotes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client_name: quoteClient.trim(),
          project_title: quoteTitle.trim(),
          items: validLines,
          markup_pct: Number(quoteMarkupPct) || 0,
          tax_pct: Number(quoteTaxPct) || 0,
          notes: quoteNotes.trim(),
          deduct_immediately: deductImmediately
        })
      });
      const data = await res.json();
      if (res.ok) {
        showBanner(data.message || 'Quotation saved.');
        setQuoteClient('');
        setQuoteTitle('');
        setQuoteNotes('');
        await fetchAllData();
        setActiveTab('history');
        setExpandedQuoteId(data.id);
      } else {
        showBanner(data.detail || 'Failed to create quotation.', 'error');
      }
    } catch (err) {
      showBanner('Network error while creating quotation.', 'error');
    } finally {
      setSubmittingQuote(false);
    }
  };

  const requestFulfillQuote = (q: SavedQuote) => {
    setConfirmModal({
      title: `Fulfill Quotation ${q.quote_number}`,
      body: `Approving "${q.project_title}" for ${q.client_name} will immediately deduct all ${q.materials_required.length} required materials from warehouse inventory. Continue?`,
      confirmLabel: 'Approve & Deduct Stock',
      confirmVariant: 'success',
      onConfirm: async () => {
        const res = await fetch(`${getApiBaseUrl()}/api/construction/quotes/${q.id}/fulfill`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
          showBanner(data.message || 'Quotation fulfilled and stock deducted.');
          fetchAllData();
        } else {
          showBanner(data.detail || 'Failed to fulfill quotation.', 'error');
        }
      }
    });
  };

  const requestCancelQuote = (q: SavedQuote) => {
    setConfirmModal({
      title: `Cancel Quotation ${q.quote_number}`,
      body: q.inventory_deducted
        ? `Cancel "${q.project_title}" and automatically return all deducted materials back into warehouse inventory?`
        : `Mark draft quotation "${q.project_title}" as cancelled?`,
      confirmLabel: q.inventory_deducted ? 'Cancel & Restock' : 'Cancel Quote',
      confirmVariant: 'danger',
      onConfirm: async () => {
        const res = await fetch(`${getApiBaseUrl()}/api/construction/quotes/${q.id}/cancel`, { method: 'POST' });
        const data = await res.json();
        if (res.ok) {
          showBanner(data.message || 'Quotation cancelled.');
          fetchAllData();
        } else {
          showBanner(data.detail || 'Failed to cancel quotation.', 'error');
        }
      }
    });
  };

  const requestDeleteQuote = (q: SavedQuote) => {
    setConfirmModal({
      title: `Delete Quotation ${q.quote_number}`,
      body: `Permanently delete quotation ${q.quote_number}?`,
      confirmLabel: 'Delete',
      confirmVariant: 'danger',
      onConfirm: async () => {
        const res = await fetch(`${getApiBaseUrl()}/api/construction/quotes/${q.id}`, { method: 'DELETE' });
        const data = await res.json();
        if (res.ok) {
          showBanner(`Deleted quotation ${q.quote_number}.`);
          fetchAllData();
        } else {
          showBanner(data.detail || 'Failed to delete quotation.', 'error');
        }
      }
    });
  };

  // Filtered inventory
  const filteredMaterials = materials.filter(m => {
    const matchesSearch =
      !matSearch.trim() ||
      m.name.toLowerCase().includes(matSearch.toLowerCase()) ||
      m.sku.toLowerCase().includes(matSearch.toLowerCase()) ||
      (m.supplier || '').toLowerCase().includes(matSearch.toLowerCase());
    const matchesCat = matCategory === 'all' || m.category === matCategory;
    const matchesLow = !lowStockOnly || m.stock_status !== 'in_stock';
    return matchesSearch && matchesCat && matchesLow;
  });

  const inputClass =
    'w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25';

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529] pb-16">
      {/* Bootstrap 5 Dark Navbar */}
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
              <HardHat className="w-4 h-4 text-[#ffc107]" />
              <h1 className="text-base font-semibold text-white">Construction Inventory &amp; Quotation Engine</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddMaterial}
              className="px-3 py-1.5 text-xs font-medium text-white/90 hover:text-white border border-white/25 rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Material
            </button>
            <button
              type="button"
              onClick={openAddProduct}
              className="px-3 py-1.5 text-xs font-medium text-white bg-[#0d6efd] hover:bg-[#0b5ed7] rounded inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5" /> New Construction Type
            </button>
          </div>
        </div>
      </nav>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Flash Alert Banner */}
        {banner && (
          <div
            className={`px-4 py-3 rounded border flex items-center justify-between text-sm no-print ${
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
            <button onClick={() => setBanner(null)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* KPI Summary Cards */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 no-print">
          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#6c757d] mb-1">
              <span>Warehouse Stock Value</span>
              <Package className="w-4 h-4 text-[#0d6efd]" />
            </div>
            <div className="text-2xl font-bold font-mono text-[#212529]">
              {fmtCurrency(summary?.inventory_value || 0)}
            </div>
            <div className="text-xs text-[#6c757d] mt-1">
              {summary?.total_materials || 0} tracked material SKUs
            </div>
          </div>

          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#6c757d] mb-1">
              <span>Low / Out of Stock</span>
              <AlertTriangle className={`w-4 h-4 ${(summary?.low_stock_count || 0) > 0 ? 'text-[#dc3545]' : 'text-[#198754]'}`} />
            </div>
            <div className={`text-2xl font-bold font-mono ${(summary?.low_stock_count || 0) > 0 ? 'text-[#dc3545]' : 'text-[#198754]'}`}>
              {summary?.low_stock_count || 0}
            </div>
            <div className="text-xs text-[#6c757d] mt-1">Items at or below reorder threshold</div>
          </div>

          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#6c757d] mb-1">
              <span>Construction Types (BOM)</span>
              <Layers className="w-4 h-4 text-[#6c757d]" />
            </div>
            <div className="text-2xl font-bold font-mono text-[#212529]">
              {summary?.total_products || 0}
            </div>
            <div className="text-xs text-[#6c757d] mt-1">Configured build assemblies</div>
          </div>

          <div className="bg-white border border-[#dee2e6] rounded-md p-4 shadow-xs">
            <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#6c757d] mb-1">
              <span>Fulfilled Quote Revenue</span>
              <CheckCircle2 className="w-4 h-4 text-[#198754]" />
            </div>
            <div className="text-2xl font-bold font-mono text-[#198754]">
              {fmtCurrency(summary?.fulfilled_revenue || 0)}
            </div>
            <div className="text-xs text-[#6c757d] mt-1">
              {summary?.fulfilled_quotes || 0} fulfilled / {summary?.total_quotes || 0} total quotes
            </div>
          </div>
        </section>

        {/* Bootstrap 5 Nav Tabs */}
        <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#dee2e6] no-print">
          <ul className="flex flex-wrap text-sm font-medium">
            {[
              { id: 'quote', label: 'Quotation Engine', icon: Calculator },
              { id: 'inventory', label: `Materials Inventory (${materials.length})`, icon: Package },
              { id: 'products', label: `Construction Types & BOM (${products.length})`, icon: Layers },
              { id: 'history', label: `Quotes & Stock Log (${quotes.length})`, icon: ClipboardList }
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
                        : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                </li>
              );
            })}
          </ul>

          <button
            onClick={fetchAllData}
            disabled={loading}
            className="mb-2 px-2.5 py-1 text-xs font-medium text-[#495057] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
        </div>

        {/* ===================================================================== */}
        {/* TAB 1: QUOTATION ENGINE & INVENTORY DEDUCTION */}
        {/* ===================================================================== */}
        {activeTab === 'quote' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Quote Builder Inputs */}
            <div className="lg:col-span-5 space-y-5 no-print">
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
                  <h2 className="text-sm font-semibold text-[#212529]">1. Project &amp; Client Details</h2>
                </div>
                <div className="p-4 space-y-3 text-sm">
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Client Name *</label>
                    <input
                      type="text"
                      placeholder="e.g. Devon Brooks"
                      value={quoteClient}
                      onChange={e => setQuoteClient(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Project Title *</label>
                    <input
                      type="text"
                      placeholder="e.g. Spanish Town 2-House Residential Build"
                      value={quoteTitle}
                      onChange={e => setQuoteTitle(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-[#495057] mb-1">Overhead / Markup (%)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={quoteMarkupPct}
                        onChange={e => setQuoteMarkupPct(Math.max(0, parseFloat(e.target.value) || 0))}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#495057] mb-1">Tax / GCT (%)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={quoteTaxPct}
                        onChange={e => setQuoteTaxPct(Math.max(0, parseFloat(e.target.value) || 0))}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Notes (Optional)</label>
                    <textarea
                      rows={2}
                      placeholder="Site delivery terms, schedule, or special instructions..."
                      value={quoteNotes}
                      onChange={e => setQuoteNotes(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#212529]">2. Final Products Required</h2>
                  <button
                    type="button"
                    onClick={() => {
                      if (products.length === 0) return;
                      setQuoteLines(prev => [...prev, { product_id: products[0].id, quantity: 1 }]);
                    }}
                    className="px-2.5 py-1 text-xs font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Product
                  </button>
                </div>

                <div className="p-4 space-y-3">
                  {products.length === 0 ? (
                    <p className="text-sm text-[#6c757d]">
                      No construction types defined yet. Create one in the Construction Types tab.
                    </p>
                  ) : quoteLines.length === 0 ? (
                    <p className="text-sm text-[#6c757d]">Click &ldquo;Add Product&rdquo; to begin building a quotation.</p>
                  ) : (
                    quoteLines.map((line, idx) => {
                      const prod = products.find(p => p.id === line.product_id);
                      return (
                        <div key={idx} className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded space-y-2">
                          <div className="flex items-center gap-2">
                            <select
                              value={line.product_id}
                              onChange={e => {
                                const pid = parseInt(e.target.value);
                                setQuoteLines(prev =>
                                  prev.map((item, i) => (i === idx ? { ...item, product_id: pid } : item))
                                );
                              }}
                              className="flex-1 bg-white border border-[#ced4da] rounded px-2.5 py-1.5 text-sm text-[#212529]"
                            >
                              {products.map(p => (
                                <option key={p.id} value={p.id}>
                                  {p.name} (Max buildable: {p.max_buildable_units})
                                </option>
                              ))}
                            </select>

                            <div className="w-24">
                              <input
                                type="number"
                                min="1"
                                step="1"
                                value={line.quantity}
                                onChange={e => {
                                  const q = Math.max(1, parseInt(e.target.value) || 1);
                                  setQuoteLines(prev =>
                                    prev.map((item, i) => (i === idx ? { ...item, quantity: q } : item))
                                  );
                                }}
                                className="w-full bg-white border border-[#ced4da] rounded px-2.5 py-1.5 text-sm font-mono text-center text-[#212529]"
                                title="Number of final products required"
                              />
                            </div>

                            {quoteLines.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setQuoteLines(prev => prev.filter((_, i) => i !== idx))}
                                className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                                title="Remove Line"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>

                          {prod && (
                            <div className="flex flex-wrap justify-between text-xs text-[#6c757d]">
                              <span>
                                Unit Materials: <strong className="font-mono text-[#212529]">{fmtCurrency(prod.material_cost_per_unit)}</strong>
                                {' '}&middot; Labor: <strong className="font-mono text-[#212529]">{fmtCurrency(prod.labor_cost_per_unit)}</strong>
                              </span>
                              <span>
                                In-stock capacity: <strong className="text-[#212529]">{prod.max_buildable_units}</strong>
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Live Quotation Sheet & Material Deduction Breakdown */}
            <div className="lg:col-span-7">
              <div className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden print-shadow-none">
                <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-[#212529]">
                      Live Quotation &amp; Material Requirements
                    </h2>
                    <p className="text-xs text-[#6c757d]">
                      {quoteTitle ? `${quoteTitle} — ${quoteClient || 'Client TBD'}` : 'Aggregated Bill of Materials & stock check'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="no-print px-3 py-1.5 text-xs font-medium text-[#212529] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" /> Print Quote
                  </button>
                </div>

                {!quoteCalc ? (
                  <div className="p-8 text-center text-sm text-[#6c757d]">
                    {calculating ? 'Calculating quotation...' : 'Select at least one construction type to calculate material costs.'}
                  </div>
                ) : (
                  <div className="p-5 space-y-5">
                    {/* Stock Shortage Alert */}
                    {quoteCalc.has_shortages ? (
                      <div className="p-3.5 rounded bg-[#f8d7da] border border-[#f5c2c7] text-[#842029] text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <div>
                          <strong>Insufficient Inventory Detected:</strong> One or more materials do not have enough stock to fulfill this build. You can still save this as a <strong>Draft Quotation</strong>, or restock the highlighted materials in the Inventory tab before deducting stock.
                        </div>
                      </div>
                    ) : (
                      <div className="p-3.5 rounded bg-[#d1e7dd] border border-[#badbcc] text-[#0f5132] text-xs flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>All required materials are currently in stock and ready for warehouse deduction.</span>
                      </div>
                    )}

                    {/* Requested Final Products Summary */}
                    <div className="border border-[#dee2e6] rounded overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#f8f9fa] border-b border-[#dee2e6] text-[#495057] uppercase font-semibold">
                          <tr>
                            <th className="py-2 px-3">Construction Product</th>
                            <th className="py-2 px-3 text-center">Qty</th>
                            <th className="py-2 px-3 text-right">Materials</th>
                            <th className="py-2 px-3 text-right">Labor</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#dee2e6]">
                          {quoteCalc.product_lines.map((pl, idx) => (
                            <tr key={idx} className="odd:bg-white even:bg-[#f8f9fa]">
                              <td className="py-2 px-3 font-medium text-[#212529]">
                                {pl.product_name}{' '}
                                <span className="font-mono text-[#6c757d]">({pl.code})</span>
                              </td>
                              <td className="py-2 px-3 text-center font-mono font-semibold">{pl.quantity}</td>
                              <td className="py-2 px-3 text-right font-mono">{fmtCurrency(pl.line_materials_cost)}</td>
                              <td className="py-2 px-3 text-right font-mono">{fmtCurrency(pl.line_labor_cost)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Aggregated Materials Needed & Inventory Check */}
                    <div>
                      <h3 className="text-xs font-semibold uppercase text-[#495057] mb-2">
                        Aggregated Materials Required ({quoteCalc.materials_required.length} items)
                      </h3>
                      <div className="overflow-x-auto border border-[#dee2e6] rounded">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#f8f9fa] border-b border-[#dee2e6] text-[#495057] uppercase font-semibold">
                            <tr>
                              <th className="py-2 px-3">Material</th>
                              <th className="py-2 px-3 text-right">Required</th>
                              <th className="py-2 px-3 text-right">In Stock</th>
                              <th className="py-2 px-3 text-center">Availability</th>
                              <th className="py-2 px-3 text-right">Unit Cost</th>
                              <th className="py-2 px-3 text-right">Line Cost</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#dee2e6]">
                            {quoteCalc.materials_required.map(m => (
                              <tr key={m.material_id} className="odd:bg-white even:bg-[#f8f9fa]">
                                <td className="py-2 px-3">
                                  <div className="font-medium text-[#212529]">{m.name}</div>
                                  <div className="text-[11px] font-mono text-[#6c757d]">{m.sku}</div>
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-semibold text-[#212529]">
                                  {m.required_qty} {m.unit}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-[#495057]">
                                  {m.stock_qty} {m.unit}
                                </td>
                                <td className="py-2 px-3 text-center">
                                  {m.in_stock ? (
                                    <span className="px-2 py-0.5 rounded bg-[#d1e7dd] text-[#0f5132] font-semibold">
                                      OK
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded bg-[#f8d7da] text-[#842029] font-semibold">
                                      Short {m.shortage_qty}
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-3 text-right font-mono text-[#6c757d]">
                                  {fmtCurrency(m.unit_cost)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-semibold text-[#212529]">
                                  {fmtCurrency(m.line_cost)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Financial Totals */}
                    <div className="bg-[#f8f9fa] border border-[#dee2e6] rounded p-4 space-y-2 text-sm">
                      <div className="flex justify-between text-[#495057]">
                        <span>Materials Subtotal</span>
                        <span className="font-mono font-medium">{fmtCurrency(quoteCalc.materials_subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-[#495057]">
                        <span>Labor Subtotal</span>
                        <span className="font-mono font-medium">{fmtCurrency(quoteCalc.labor_subtotal)}</span>
                      </div>
                      <div className="flex justify-between text-[#495057]">
                        <span>Overhead &amp; Markup ({quoteCalc.markup_pct}%)</span>
                        <span className="font-mono font-medium">{fmtCurrency(quoteCalc.markup_amount)}</span>
                      </div>
                      {quoteCalc.tax_pct > 0 && (
                        <div className="flex justify-between text-[#495057]">
                          <span>Tax / GCT ({quoteCalc.tax_pct}%)</span>
                          <span className="font-mono font-medium">{fmtCurrency(quoteCalc.tax_amount)}</span>
                        </div>
                      )}
                      <div className="border-t-2 border-[#dee2e6] pt-2.5 flex justify-between items-center text-base font-bold text-[#212529]">
                        <span>Estimated Quotation Total</span>
                        <span className="font-mono text-xl text-[#0d6efd]">{fmtCurrency(quoteCalc.grand_total)}</span>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1 no-print">
                      <button
                        type="button"
                        disabled={submittingQuote}
                        onClick={() => handleCreateQuote(false)}
                        className="px-4 py-2 text-sm font-medium bg-white hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] rounded transition-colors cursor-pointer disabled:opacity-50"
                      >
                        Save as Draft Quote
                      </button>
                      <button
                        type="button"
                        disabled={submittingQuote || quoteCalc.has_shortages}
                        onClick={() => handleCreateQuote(true)}
                        title={quoteCalc.has_shortages ? 'Restock missing materials before deducting inventory' : 'Save quote and deduct all required materials from inventory'}
                        className="px-4 py-2 text-sm font-medium bg-[#198754] hover:bg-[#157347] text-white rounded inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-4 h-4" />
                        Approve &amp; Deduct Inventory
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2: MATERIALS INVENTORY */}
        {/* ===================================================================== */}
        {activeTab === 'inventory' && (
          <div className="space-y-4">
            <div className="p-4 bg-white border border-[#dee2e6] rounded-md shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#6c757d] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search materials by name, SKU, or supplier..."
                  value={matSearch}
                  onChange={e => setMatSearch(e.target.value)}
                  className="w-full bg-white border border-[#ced4da] rounded pl-9 pr-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={matCategory}
                  onChange={e => setMatCategory(e.target.value)}
                  className="bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529]"
                >
                  <option value="all">All Categories</option>
                  {MATERIAL_CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>

                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#f8f9fa] border border-[#ced4da] rounded cursor-pointer">
                  <input
                    type="checkbox"
                    checked={lowStockOnly}
                    onChange={e => setLowStockOnly(e.target.checked)}
                    className="accent-[#dc3545]"
                  />
                  Low Stock Only
                </label>

                <button
                  onClick={openAddMaterial}
                  className="px-3 py-1.5 text-xs font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Material
                </button>
              </div>
            </div>

            <div className="overflow-x-auto bg-white border border-[#dee2e6] rounded-md shadow-xs">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-xs font-semibold uppercase text-[#495057]">
                    <th className="py-3 px-4">SKU</th>
                    <th className="py-3 px-4">Material &amp; Supplier</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4 text-right">Unit Cost</th>
                    <th className="py-3 px-4 text-right">Stock Qty</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Stock Value</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dee2e6]">
                  {filteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-sm text-[#6c757d]">
                        No materials match your filters.
                      </td>
                    </tr>
                  ) : (
                    filteredMaterials.map(m => (
                      <tr key={m.id} className="odd:bg-white even:bg-[#f8f9fa] hover:bg-[#e9ecef]/60">
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0d6efd] whitespace-nowrap">
                          {m.sku}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#212529]">{m.name}</div>
                          {m.supplier && <div className="text-xs text-[#6c757d]">{m.supplier}</div>}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 text-xs rounded bg-[#e9ecef] text-[#495057]">
                            {m.category}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs whitespace-nowrap">
                          {fmtCurrency(m.unit_cost)} / {m.unit}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold whitespace-nowrap">
                          {m.stock_qty} <span className="text-xs font-normal text-[#6c757d]">{m.unit}</span>
                        </td>
                        <td className="py-3 px-4 text-center">
                          <span
                            className={`px-2 py-0.5 text-xs font-semibold rounded whitespace-nowrap ${
                              m.stock_status === 'in_stock'
                                ? 'bg-[#d1e7dd] text-[#0f5132]'
                                : m.stock_status === 'low_stock'
                                ? 'bg-[#fff3cd] text-[#664d03]'
                                : 'bg-[#f8d7da] text-[#842029]'
                            }`}
                          >
                            {m.stock_status === 'in_stock'
                              ? 'In Stock'
                              : m.stock_status === 'low_stock'
                              ? `Low (<= ${m.reorder_level})`
                              : 'Out of Stock'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[#212529]">
                          {fmtCurrency(m.stock_value)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => {
                                setAdjustTarget(m);
                                setAdjustMode('add');
                                setAdjustQty('');
                                setAdjustReason('Supplier Restock');
                              }}
                              className="px-2 py-1 text-xs font-medium text-[#198754] bg-white hover:bg-[#d1e7dd]/50 border border-[#198754] rounded inline-flex items-center gap-1 cursor-pointer"
                              title="Restock or adjust quantity"
                            >
                              <ArrowUpDown className="w-3 h-3" /> Stock
                            </button>
                            <button
                              onClick={() => openEditMaterial(m)}
                              className="p-1.5 text-[#0d6efd] hover:bg-[#cfe2ff]/40 rounded cursor-pointer"
                              title="Edit Material"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => requestDeleteMaterial(m)}
                              className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                              title="Delete Material"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 3: CONSTRUCTION TYPES & BILL OF MATERIALS (BOM) */}
        {/* ===================================================================== */}
        {activeTab === 'products' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[#212529]">
                  Construction Types &amp; Bills of Materials
                </h2>
                <p className="text-xs text-[#6c757d]">
                  Define which materials and quantities are required to construct 1 unit of each final product.
                </p>
              </div>
              <button
                onClick={openAddProduct}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Construction Type
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {products.map(p => (
                <div key={p.id} className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden flex flex-col">
                  <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-[#212529]">{p.name}</h3>
                        <span className="px-2 py-0.5 text-[11px] font-mono bg-[#e9ecef] text-[#495057] rounded">
                          {p.code}
                        </span>
                      </div>
                      {p.description && <p className="text-xs text-[#6c757d] mt-1">{p.description}</p>}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => openEditProduct(p)}
                        className="px-2.5 py-1 text-xs font-medium text-[#0d6efd] bg-white hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit2 className="w-3 h-3" /> Edit BOM
                      </button>
                      <button
                        onClick={() => requestDeleteProduct(p)}
                        className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                        title="Delete Construction Type"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Cost & Capacity Strip */}
                  <div className="grid grid-cols-3 divide-x divide-[#dee2e6] border-b border-[#dee2e6] bg-[#f8f9fa]/60 text-xs">
                    <div className="p-3">
                      <span className="text-[#6c757d] block">Materials / Unit</span>
                      <span className="font-mono font-bold text-[#212529]">{fmtCurrency(p.material_cost_per_unit)}</span>
                    </div>
                    <div className="p-3">
                      <span className="text-[#6c757d] block">Labor / Unit</span>
                      <span className="font-mono font-bold text-[#212529]">{fmtCurrency(p.labor_cost_per_unit)}</span>
                    </div>
                    <div className="p-3">
                      <span className="text-[#6c757d] block">Max Buildable Now</span>
                      <span className={`font-mono font-bold ${p.max_buildable_units > 0 ? 'text-[#198754]' : 'text-[#dc3545]'}`}>
                        {p.max_buildable_units} unit(s)
                      </span>
                    </div>
                  </div>

                  {/* BOM Table */}
                  <div className="p-4 flex-1">
                    <div className="overflow-x-auto border border-[#dee2e6] rounded">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#f8f9fa] border-b border-[#dee2e6] text-[#495057] font-semibold">
                          <tr>
                            <th className="py-2 px-3">Material Required</th>
                            <th className="py-2 px-3 text-right">Qty / Unit</th>
                            <th className="py-2 px-3 text-right">Stock</th>
                            <th className="py-2 px-3 text-right">Cost / Unit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#dee2e6]">
                          {p.bom_items.map((b, idx) => (
                            <tr key={idx} className="odd:bg-white even:bg-[#f8f9fa]">
                              <td className="py-1.5 px-3 text-[#212529] font-medium">{b.material_name}</td>
                              <td className="py-1.5 px-3 text-right font-mono">
                                {b.qty_per_unit} {b.unit}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono text-[#6c757d]">
                                {b.stock_qty}
                              </td>
                              <td className="py-1.5 px-3 text-right font-mono font-semibold text-[#212529]">
                                {fmtCurrency(b.line_cost_per_unit || 0)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {p.bottleneck_material && (
                      <div className="mt-2 text-[11px] text-[#6c757d]">
                        Current stock bottleneck: <strong className="text-[#212529]">{p.bottleneck_material}</strong>
                      </div>
                    )}
                  </div>

                  <div className="px-4 py-2.5 bg-[#f8f9fa] border-t border-[#dee2e6] flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#212529]">
                      Base Cost / Unit: <span className="font-mono text-[#0d6efd]">{fmtCurrency(p.total_cost_per_unit)}</span>
                    </span>
                    <button
                      onClick={() => {
                        setQuoteLines([{ product_id: p.id, quantity: 1 }]);
                        setQuoteMarkupPct(p.default_markup_pct);
                        setActiveTab('quote');
                      }}
                      className="px-3 py-1 bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium rounded cursor-pointer"
                    >
                      Quote This Product &rarr;
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 4: QUOTES & INVENTORY MOVEMENT AUDIT LOG */}
        {/* ===================================================================== */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            {/* Saved Quotations */}
            <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
                <h2 className="text-sm font-semibold text-[#212529]">
                  Generated Quotations &amp; Fulfilled Orders ({quotes.length})
                </h2>
              </div>

              {quotes.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#6c757d]">
                  No quotations saved yet. Use the Quotation Engine tab to calculate and save or fulfill a project quote.
                </div>
              ) : (
                <div className="divide-y divide-[#dee2e6]">
                  {quotes.map(q => {
                    const isExpanded = expandedQuoteId === q.id;
                    return (
                      <div key={q.id} className="p-4 bg-white">
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-bold text-sm text-[#0d6efd]">{q.quote_number}</span>
                              <span className="font-semibold text-sm text-[#212529]">{q.project_title}</span>
                              <span
                                className={`px-2 py-0.5 text-xs font-semibold rounded uppercase ${
                                  q.status === 'fulfilled'
                                    ? 'bg-[#d1e7dd] text-[#0f5132]'
                                    : q.status === 'cancelled'
                                    ? 'bg-[#f8d7da] text-[#842029]'
                                    : 'bg-[#fff3cd] text-[#664d03]'
                                }`}
                              >
                                {q.status}
                              </span>
                              {q.inventory_deducted && (
                                <span className="px-2 py-0.5 text-[11px] font-medium rounded bg-[#cfe2ff] text-[#084298]">
                                  Inventory Deducted
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-[#6c757d]">
                              Client: <strong className="text-[#212529]">{q.client_name}</strong> &middot;{' '}
                              {q.product_lines.map(pl => `${pl.quantity}x ${pl.product_name}`).join(', ')} &middot; Created {q.created_at}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-base text-[#212529] mr-2">
                              {fmtCurrency(q.grand_total)}
                            </span>

                            <button
                              onClick={() => setExpandedQuoteId(isExpanded ? null : q.id)}
                              className="px-2.5 py-1 text-xs font-medium text-[#495057] bg-[#f8f9fa] hover:bg-[#e9ecef] border border-[#ced4da] rounded inline-flex items-center gap-1 cursor-pointer"
                            >
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                              Details
                            </button>

                            {q.status === 'draft' && (
                              <button
                                onClick={() => requestFulfillQuote(q)}
                                className="px-2.5 py-1 text-xs font-medium text-white bg-[#198754] hover:bg-[#157347] rounded inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" /> Fulfill &amp; Deduct
                              </button>
                            )}

                            {q.status !== 'cancelled' && (
                              <button
                                onClick={() => requestCancelQuote(q)}
                                className="px-2.5 py-1 text-xs font-medium text-[#dc3545] bg-white hover:bg-[#f8d7da] border border-[#f5c2c7] rounded inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" /> {q.inventory_deducted ? 'Cancel & Restock' : 'Cancel'}
                              </button>
                            )}

                            {q.status !== 'fulfilled' && (
                              <button
                                onClick={() => requestDeleteQuote(q)}
                                className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                                title="Delete Quote"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isExpanded && (
                          <div className="mt-4 pt-3 border-t border-[#dee2e6] space-y-3">
                            <div className="overflow-x-auto border border-[#dee2e6] rounded">
                              <table className="w-full text-left text-xs">
                                <thead className="bg-[#f8f9fa] border-b border-[#dee2e6] text-[#495057] font-semibold">
                                  <tr>
                                    <th className="py-2 px-3">SKU</th>
                                    <th className="py-2 px-3">Material</th>
                                    <th className="py-2 px-3 text-right">Qty Used</th>
                                    <th className="py-2 px-3 text-right">Unit Cost</th>
                                    <th className="py-2 px-3 text-right">Line Cost</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#dee2e6]">
                                  {q.materials_required.map((m, idx) => (
                                    <tr key={idx} className="odd:bg-white even:bg-[#f8f9fa]">
                                      <td className="py-1.5 px-3 font-mono text-[#6c757d]">{m.sku}</td>
                                      <td className="py-1.5 px-3 font-medium text-[#212529]">{m.name}</td>
                                      <td className="py-1.5 px-3 text-right font-mono">
                                        {m.required_qty} {m.unit}
                                      </td>
                                      <td className="py-1.5 px-3 text-right font-mono">{fmtCurrency(m.unit_cost)}</td>
                                      <td className="py-1.5 px-3 text-right font-mono font-semibold">{fmtCurrency(m.line_cost)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                            <div className="flex flex-wrap gap-4 text-xs text-[#495057]">
                              <span>Materials: <strong className="font-mono">{fmtCurrency(q.materials_subtotal)}</strong></span>
                              <span>Labor: <strong className="font-mono">{fmtCurrency(q.labor_subtotal)}</strong></span>
                              <span>Markup ({q.markup_pct}%): <strong className="font-mono">{fmtCurrency(q.markup_amount)}</strong></span>
                              {q.tax_pct > 0 && <span>Tax ({q.tax_pct}%): <strong className="font-mono">{fmtCurrency(q.tax_amount)}</strong></span>}
                              {q.notes && <span className="text-[#6c757d]">Notes: {q.notes}</span>}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Stock Movement Audit Trail */}
            <section className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
              <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6]">
                <h2 className="text-sm font-semibold text-[#212529]">
                  Inventory Stock Movement Audit Log (Latest {movements.length})
                </h2>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#f8f9fa] border-b border-[#dee2e6] text-[#495057] uppercase font-semibold">
                    <tr>
                      <th className="py-2.5 px-4">Timestamp</th>
                      <th className="py-2.5 px-4">Material</th>
                      <th className="py-2.5 px-4 text-right">Change</th>
                      <th className="py-2.5 px-4 text-right">Balance After</th>
                      <th className="py-2.5 px-4">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#dee2e6]">
                    {movements.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-[#6c757d]">No inventory movements logged yet.</td>
                      </tr>
                    ) : (
                      movements.map(mv => (
                        <tr key={mv.id} className="odd:bg-white even:bg-[#f8f9fa]">
                          <td className="py-2 px-4 font-mono text-[#6c757d] whitespace-nowrap">{mv.created_at}</td>
                          <td className="py-2 px-4 font-medium text-[#212529]">
                            {mv.material_name} <span className="font-mono text-[#6c757d]">({mv.sku})</span>
                          </td>
                          <td
                            className={`py-2 px-4 text-right font-mono font-semibold whitespace-nowrap ${
                              mv.change_qty >= 0 ? 'text-[#198754]' : 'text-[#dc3545]'
                            }`}
                          >
                            {mv.change_qty >= 0 ? '+' : ''}{mv.change_qty} {mv.unit}
                          </td>
                          <td className="py-2 px-4 text-right font-mono text-[#212529]">
                            {mv.balance_after} {mv.unit}
                          </td>
                          <td className="py-2 px-4 text-[#495057]">{mv.reason}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT MATERIAL */}
      {/* ===================================================================== */}
      {showMaterialModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="max-w-lg w-full bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">
                {editingMaterial ? `Edit Material (${editingMaterial.sku})` : 'Add New Material'}
              </h3>
              <button onClick={() => setShowMaterialModal(false)} className="text-[#6c757d] hover:text-[#212529] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMaterial} className="p-5 space-y-3.5 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">SKU *</label>
                  <input
                    type="text"
                    required
                    value={materialForm.sku}
                    onChange={e => setMaterialForm({ ...materialForm, sku: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Category *</label>
                  <select
                    value={materialForm.category}
                    onChange={e => setMaterialForm({ ...materialForm, category: e.target.value })}
                    className={inputClass}
                  >
                    {MATERIAL_CATEGORIES.map(c => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Material Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Corrugated Roof Sheet (12ft)"
                  value={materialForm.name}
                  onChange={e => setMaterialForm({ ...materialForm, name: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Unit *</label>
                  <input
                    type="text"
                    required
                    placeholder="unit / box / sheet"
                    value={materialForm.unit}
                    onChange={e => setMaterialForm({ ...materialForm, unit: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Unit Cost ($) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={materialForm.unit_cost}
                    onChange={e => setMaterialForm({ ...materialForm, unit_cost: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Reorder Alert *</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    required
                    value={materialForm.reorder_level}
                    onChange={e => setMaterialForm({ ...materialForm, reorder_level: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {!editingMaterial && (
                  <div>
                    <label className="block text-xs font-semibold text-[#495057] mb-1">Opening Stock Qty</label>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={materialForm.stock_qty}
                      onChange={e => setMaterialForm({ ...materialForm, stock_qty: e.target.value })}
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                )}
                <div className={editingMaterial ? 'col-span-2' : ''}>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Supplier (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Hardware & Lumber Ltd"
                    value={materialForm.supplier}
                    onChange={e => setMaterialForm({ ...materialForm, supplier: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setShowMaterialModal(false)}
                  className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-sm font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded cursor-pointer"
                >
                  {editingMaterial ? 'Save Changes' : 'Add Material'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADJUST STOCK */}
      {/* ===================================================================== */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="max-w-md w-full bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">Adjust Warehouse Stock</h3>
              <button onClick={() => setAdjustTarget(null)} className="text-[#6c757d] hover:text-[#212529] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAdjustStock} className="p-5 space-y-4 text-sm">
              <div className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded text-xs">
                <div className="font-semibold text-[#212529]">{adjustTarget.name}</div>
                <div className="text-[#6c757d] font-mono mt-0.5">
                  Current Stock: <strong>{adjustTarget.stock_qty} {adjustTarget.unit}</strong>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('add');
                    setAdjustReason('Supplier Restock');
                  }}
                  className={`py-2 rounded text-xs font-semibold border cursor-pointer ${
                    adjustMode === 'add'
                      ? 'bg-[#198754] border-[#198754] text-white'
                      : 'bg-white border-[#ced4da] text-[#495057]'
                  }`}
                >
                  + Restock / Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdjustMode('remove');
                    setAdjustReason('Damaged / Shrinkage Write-Off');
                  }}
                  className={`py-2 rounded text-xs font-semibold border cursor-pointer ${
                    adjustMode === 'remove'
                      ? 'bg-[#dc3545] border-[#dc3545] text-white'
                      : 'bg-white border-[#ced4da] text-[#495057]'
                  }`}
                >
                  - Remove / Deduct
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">
                  Quantity ({adjustTarget.unit}) *
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  required
                  placeholder="e.g. 50"
                  value={adjustQty}
                  onChange={e => setAdjustQty(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Reason *</label>
                <input
                  type="text"
                  required
                  value={adjustReason}
                  onChange={e => setAdjustReason(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-4 py-1.5 text-sm font-medium text-white rounded cursor-pointer ${
                    adjustMode === 'add' ? 'bg-[#198754] hover:bg-[#157347]' : 'bg-[#dc3545] hover:bg-[#bb2d3b]'
                  }`}
                >
                  Apply Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: ADD / EDIT CONSTRUCTION TYPE & BOM */}
      {/* ===================================================================== */}
      {showProductModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="max-w-2xl w-full bg-white border border-[#dee2e6] rounded-md shadow-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">
                {editingProduct ? `Edit Construction Type: ${editingProduct.name}` : 'New Construction Type (BOM)'}
              </h3>
              <button onClick={() => setShowProductModal(false)} className="text-[#6c757d] hover:text-[#212529] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="p-5 space-y-4 text-sm overflow-y-auto flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Code *</label>
                  <input
                    type="text"
                    required
                    value={productForm.code}
                    onChange={e => setProductForm({ ...productForm, code: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Construction Type Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Standard 3-Bedroom House"
                    value={productForm.name}
                    onChange={e => setProductForm({ ...productForm, name: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#495057] mb-1">Description</label>
                <input
                  type="text"
                  placeholder="Scope of work and materials included..."
                  value={productForm.description}
                  onChange={e => setProductForm({ ...productForm, description: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Labor Cost per Unit ($)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={productForm.labor_cost_per_unit}
                    onChange={e => setProductForm({ ...productForm, labor_cost_per_unit: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#495057] mb-1">Default Markup (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={productForm.default_markup_pct}
                    onChange={e => setProductForm({ ...productForm, default_markup_pct: e.target.value })}
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              {/* BOM Materials Editor */}
              <div className="border-t border-[#dee2e6] pt-3 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase text-[#495057]">
                    Required Materials per 1 Final Product
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      if (materials.length === 0) return;
                      const unused = materials.find(m => !productForm.bom_items.some(b => b.material_id === m.id));
                      setProductForm(prev => ({
                        ...prev,
                        bom_items: [...prev.bom_items, { material_id: (unused || materials[0]).id, qty_per_unit: 1 }]
                      }));
                    }}
                    className="px-2.5 py-1 text-xs font-medium bg-white hover:bg-[#e9ecef] text-[#0d6efd] border border-[#0d6efd] rounded inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add Material Row
                  </button>
                </div>

                <div className="space-y-2">
                  {productForm.bom_items.map((row, idx) => {
                    const mat = materials.find(m => m.id === row.material_id);
                    return (
                      <div key={idx} className="flex items-center gap-2">
                        <select
                          value={row.material_id}
                          onChange={e => {
                            const mid = parseInt(e.target.value);
                            setProductForm(prev => ({
                              ...prev,
                              bom_items: prev.bom_items.map((b, i) => (i === idx ? { ...b, material_id: mid } : b))
                            }));
                          }}
                          className="flex-1 bg-white border border-[#ced4da] rounded px-2.5 py-1.5 text-xs text-[#212529]"
                        >
                          {materials.map(m => (
                            <option key={m.id} value={m.id}>
                              {m.name} ({fmtCurrency(m.unit_cost)}/{m.unit})
                            </option>
                          ))}
                        </select>

                        <input
                          type="number"
                          min="0.01"
                          step="any"
                          value={row.qty_per_unit}
                          onChange={e => {
                            const q = Math.max(0.01, parseFloat(e.target.value) || 0.01);
                            setProductForm(prev => ({
                              ...prev,
                              bom_items: prev.bom_items.map((b, i) => (i === idx ? { ...b, qty_per_unit: q } : b))
                            }));
                          }}
                          className="w-24 bg-white border border-[#ced4da] rounded px-2 py-1.5 text-xs font-mono text-right text-[#212529]"
                        />

                        <span className="text-xs text-[#6c757d] w-14 truncate">{mat?.unit || 'unit'}</span>

                        <button
                          type="button"
                          onClick={() =>
                            setProductForm(prev => ({
                              ...prev,
                              bom_items: prev.bom_items.filter((_, i) => i !== idx)
                            }))
                          }
                          className="p-1.5 text-[#dc3545] hover:bg-[#f8d7da] rounded cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#dee2e6]">
                <button
                  type="button"
                  onClick={() => setShowProductModal(false)}
                  className="px-3.5 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 text-sm font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded cursor-pointer"
                >
                  {editingProduct ? 'Save Construction Type' : 'Create Construction Type'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: GENERIC BOOTSTRAP CONFIRMATION */}
      {/* ===================================================================== */}
      {confirmModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
          <div className="max-w-sm w-full bg-white border border-[#dee2e6] rounded-md shadow-lg overflow-hidden">
            <div className="px-4 py-3 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#212529]">{confirmModal.title}</h3>
              <button onClick={() => setConfirmModal(null)} className="text-[#6c757d] hover:text-[#212529] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-sm text-[#495057]">{confirmModal.body}</div>
            <div className="px-4 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmModal(null)}
                className="px-3 py-1.5 text-sm font-medium bg-[#6c757d] hover:bg-[#5c636a] text-white rounded cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmModal.onConfirm;
                  setConfirmModal(null);
                  await fn();
                }}
                className={`px-3.5 py-1.5 text-sm font-medium text-white rounded cursor-pointer ${
                  confirmModal.confirmVariant === 'danger'
                    ? 'bg-[#dc3545] hover:bg-[#bb2d3b]'
                    : confirmModal.confirmVariant === 'success'
                    ? 'bg-[#198754] hover:bg-[#157347]'
                    : 'bg-[#0d6efd] hover:bg-[#0b5ed7]'
                }`}
              >
                {confirmModal.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
