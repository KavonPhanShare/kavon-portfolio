'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Scale,
  Building,
  FileText,
  ShieldCheck,
  Calculator,
  MapPin,
  Phone,
  Clock,
  ChevronDown,
  ExternalLink,
  ArrowLeft,
  HelpCircle,
  Globe,
  Home as HomeIcon,
  CheckCircle2,
  Layers,
  FileSearch,
  UserCheck,
  Download,
  Check,
  MessageCircle,
  Calendar,
  X
} from 'lucide-react';

// Real Jamaican exchange benchmarks against JMD
const FX_RATES: Record<string, number> = {
  JMD: 1,
  USD: 156.5,
  GBP: 198.5,
  CAD: 114.2
};

const CURRENCY_SYMBOLS: Record<string, string> = {
  JMD: 'JMD $',
  USD: 'USD $',
  GBP: 'GBP £',
  CAD: 'CAD $'
};

const CALENDLY_URL = 'https://calendly.com/sterling-reid-chambers/conveyancing-consultation';

export default function ConveyancingPage() {
  const [consultationTab, setConsultationTab] = useState<'calendly' | 'form'>('calendly');

  // Calculator state
  const [currency, setCurrency] = useState<'JMD' | 'USD' | 'GBP' | 'CAD'>('JMD');
  const [priceInput, setPriceInput] = useState<number>(35000000);
  const [role, setRole] = useState<'both' | 'buyer' | 'seller'>('both');
  const [hasMortgage, setHasMortgage] = useState<boolean>(true);

  // Parish selector
  const [selectedParish, setSelectedParish] = useState<string>('St. Ann');

  // FAQ state
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  // Checklist modal
  const [showChecklistModal, setShowChecklistModal] = useState<boolean>(false);

  // Consultation form
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    diasporaCountry: 'UK',
    parish: 'St. Ann',
    serviceNeeded: 'Purchase of Property (Buyer)',
    volumeFolio: '',
    estimatedBudget: 'J$35,000,000',
    notes: ''
  });
  const [submitted, setSubmitted] = useState<boolean>(false);
  const [caseNum, setCaseNum] = useState<string>('');

  // Conversion helper
  const priceInJmd = priceInput * (currency === 'JMD' ? 1 : FX_RATES[currency]);

  // Jamaican Statutory Rates
  const transferTax = priceInJmd * 0.02;
  const stampDutyShare = 2500;
  const nlaFeeTotal = priceInJmd * 0.005;
  const nlaFeeShare = nlaFeeTotal / 2;
  const legalFeeBase = priceInJmd * 0.025;
  const legalFeeGCT = legalFeeBase * 0.15;
  const legalFeeTotal = legalFeeBase + legalFeeGCT;
  const buyerDisbursements = 40000 + (hasMortgage ? 55000 : 0);
  const sellerDisbursements = 30000;

  const buyerTotalJmd = stampDutyShare + nlaFeeShare + legalFeeTotal + buyerDisbursements;
  const sellerTotalJmd = transferTax + stampDutyShare + nlaFeeShare + legalFeeTotal + sellerDisbursements;

  const formatVal = (amtJmd: number) => {
    const converted = amtJmd / (currency === 'JMD' ? 1 : FX_RATES[currency]);
    return `${CURRENCY_SYMBOLS[currency]} ${Math.round(converted).toLocaleString()}`;
  };

  const parishGuide: Record<string, { titleOffice: string; profile: string; highlights: string }> = {
    Kingston: {
      titleOffice: 'NLA Head Office, Hanover Street, Kingston',
      profile: 'Commercial hubs, multi-family strata developments, high-density residential subdivisions.',
      highlights: 'Rapid digital title verification via eLandJamaica; frequent strata corporation bylaws reviews.'
    },
    'St. Andrew': {
      titleOffice: 'NLA Titles Division, 93 Hanover St / Ardenne Rd liaison',
      profile: 'Kingston 6, 8, and Red Hills residential estates, modern gated luxury townhouses.',
      highlights: 'High-value property transfers, strict KSAMC building covenant verifications.'
    },
    'St. Ann': {
      titleOffice: 'St. Ann Municipal Corporation & NLA Regional Liaison',
      profile: 'North Coast luxury villas, Ocho Rios & Runaway Bay vacation developments, agricultural acreage.',
      highlights: 'Heavy diaspora acquisition market; critical due diligence on unregistered common law family land.'
    },
    'St. James': {
      titleOffice: 'Fairview Financial Center / Montego Bay NLA Customer Service',
      profile: 'Montego Bay coastal developments, tourism resort properties, gated communities (Ironshore, Spring Farm).',
      highlights: 'Extensive overseas diaspora and foreign investor conveyancing; expedited bank mortgage liaisons.'
    },
    Manchester: {
      titleOffice: 'Mandeville Municipal Corporation Liaison',
      profile: 'Favoured retirement haven for UK & US diaspora returnees, cooler climate acreage.',
      highlights: 'Probate and estate land vestings; converting historical deeds into registered Torrens titles.'
    },
    Portland: {
      titleOffice: 'Port Antonio Municipal Corporation',
      profile: 'Eco-luxury coastal properties, Blue Lagoon vicinity, agricultural & conservation acreages.',
      highlights: 'Sensitive environmental setbacks (NEPA) and strict boundary surveyor identification reports.'
    }
  };

  const getApiBaseUrl = () => {
    if (typeof window !== 'undefined') {
      return window.location.origin;
    }
    return 'http://kavon-api:8100';
  };

  const handleConsultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fallbackCase = `JAM-CONV-${Math.floor(10000 + Math.random() * 90000)}`;
    setCaseNum(fallbackCase);
    setSubmitted(true);

    try {
      const res = await fetch(`${getApiBaseUrl()}/api/conveyancing/consultations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: formData.fullName,
          email: formData.email,
          phone: formData.phone || '',
          diaspora_country: formData.diasporaCountry || '',
          parish: formData.parish || '',
          service_needed: formData.serviceNeeded || '',
          volume_folio: formData.volumeFolio || '',
          estimated_budget: formData.estimatedBudget || '',
          notes: formData.notes || ''
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.case_number) {
          setCaseNum(data.case_number);
        }
      }
    } catch (err) {}
  };

  const inputClass =
    'w-full bg-white border border-[#ced4da] rounded px-3 py-1.5 text-sm text-[#212529] focus:outline-none focus:border-[#86b7fe] focus:ring-2 focus:ring-[#0d6efd]/25';

  return (
    <div className="min-h-screen bg-[#f8f9fa] text-[#212529]">
      {/* Bootstrap Dark Navbar */}
      <nav className="bg-[#212529] text-white border-b border-[#343a40] sticky top-0 z-40">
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
              <Scale className="w-4 h-4 text-[#ffc107]" />
              <span className="text-base font-semibold text-white">Sterling &amp; Reid Chambers</span>
            </div>
          </div>

          <div className="hidden lg:flex items-center gap-5 text-sm text-white/80">
            <a href="#about" className="hover:text-white">The Practice</a>
            <a href="#calculator" className="hover:text-white font-medium text-white">Stamp Duty Calculator</a>
            <a href="#practice-areas" className="hover:text-white">Services</a>
            <a href="#diaspora" className="hover:text-white">Diaspora Buyers</a>
            <a href="#parishes" className="hover:text-white">Parishes</a>
            <a href="#faq" className="hover:text-white">FAQ</a>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="tel:18769265555"
              className="hidden sm:inline-flex items-center gap-1 text-xs text-white/80 hover:text-white mr-2"
            >
              <Phone className="w-3.5 h-3.5" /> (876) 926-5555
            </a>
            <a
              href="#consultation"
              onClick={() => setConsultationTab('calendly')}
              className="px-3 py-1.5 rounded bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium text-xs inline-flex items-center gap-1.5 transition-colors"
            >
              <Calendar className="w-3.5 h-3.5" />
              Book Consultation
            </a>
          </div>
        </div>
      </nav>

      {/* Office Info Sub-bar */}
      <div className="bg-white border-b border-[#dee2e6] py-2 text-xs text-[#6c757d]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#198754]" />
              Courtleigh Corporate Centre, New Kingston &middot; Fairview, Montego Bay
            </span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" />
              Mon &ndash; Fri: 8:30 AM &ndash; 4:30 PM (EST / Jamaica Time)
            </span>
          </div>
          <a
            href="https://wa.me/18765550199"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#198754] hover:underline font-medium inline-flex items-center gap-1"
          >
            <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Direct
          </a>
        </div>
      </div>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-10">
        {/* --- HERO SECTION --- */}
        <section className="bg-white border border-[#dee2e6] rounded-md p-6 sm:p-8 shadow-xs">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-4">
              <span className="inline-block px-2.5 py-1 rounded bg-[#d1e7dd] text-[#0f5132] text-xs font-semibold">
                Jamaican Bar Association &middot; Conveyancing Counsel
              </span>

              <h1 className="text-3xl sm:text-4xl font-bold text-[#212529] leading-tight">
                Jamaican Property Law &amp; Registered Land Title Conveyancing
              </h1>

              <p className="text-base text-[#495057] leading-relaxed">
                Representing Jamaican families, commercial real estate developers, and overseas Diaspora buyers
                (UK, US, Canada) in land title due diligence, purchase agreements, and National Land Agency (NLA)
                title registrations across all 14 parishes.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#calculator"
                  className="px-4 py-2 rounded bg-[#198754] hover:bg-[#157347] text-white font-medium text-sm inline-flex items-center gap-2 transition-colors"
                >
                  <Calculator className="w-4 h-4" />
                  Stamp Duty &amp; Legal Fee Calculator
                </a>

                <button
                  onClick={() => setShowChecklistModal(true)}
                  className="px-4 py-2 rounded bg-white hover:bg-[#f8f9fa] text-[#212529] border border-[#ced4da] font-medium text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#0d6efd]" />
                  Buyer&apos;s Checklist
                </button>
              </div>

              <div className="pt-4 border-t border-[#dee2e6] grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <div className="font-semibold text-[#212529]">Torrens System</div>
                  <div className="text-[#6c757d]">Registration of Titles Act compliance</div>
                </div>
                <div>
                  <div className="font-semibold text-[#212529]">eLandJamaica</div>
                  <div className="text-[#6c757d]">Direct NLA digital title search</div>
                </div>
                <div>
                  <div className="font-semibold text-[#212529]">Diaspora Escrow</div>
                  <div className="text-[#6c757d]">Audited client trust accounts</div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5">
              <div className="bg-white border border-[#dee2e6] rounded-md overflow-hidden shadow-xs">
                <img
                  src="/projects/attorney-portrait.jpg"
                  alt="N. Sterling, Attorney-at-Law, Conveyancing Counsel in Jamaica"
                  className="w-full h-80 object-cover object-top"
                />
                <div className="p-4 bg-[#f8f9fa] border-t border-[#dee2e6]">
                  <div className="text-xs font-semibold uppercase text-[#198754]">Principal Attorney-at-Law</div>
                  <div className="text-lg font-semibold text-[#212529]">N. Sterling, LL.B (Hons), L.E.C.</div>
                  <div className="text-xs text-[#6c757d] mt-0.5">
                    Admitted to the Bar of Jamaica &middot; Norman Manley Law School
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* --- PRACTICE OVERVIEW --- */}
        <section id="about" className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
            <h2 className="text-lg font-semibold text-[#212529]">About the Practice</h2>
          </div>
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5">
              <div className="border border-[#dee2e6] rounded overflow-hidden">
                <img
                  src="/projects/conveyancing-hero.jpg"
                  alt="Legal Conference Room overlooking Kingston Harbour"
                  className="w-full h-64 object-cover"
                />
              </div>
              <p className="text-xs text-[#6c757d] mt-2 text-center">
                New Kingston conference suite overlooking Kingston Harbour &amp; the Blue Mountains
              </p>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-xl font-semibold text-[#212529]">
                Protecting Your Real Estate Investments With Thorough Jamaican Title Scrutiny
              </h3>
              <p className="text-sm text-[#495057] leading-relaxed">
                In Jamaica, real estate transactions require rigorous attention to statutory detail. Under the{' '}
                <strong>Registration of Titles Act</strong>, title to land is registered in the Register Book of the
                Registrar of Titles under a specific Volume and Folio number.
              </p>
              <p className="text-sm text-[#495057] leading-relaxed">
                Whether acquiring a strata apartment in Kingston 6, purchasing a retirement lot in Runaway Bay,
                St. Ann, or regularizing family land in Manchester, our chambers verifies every encumbrance, caveat,
                restrictive covenant, and municipal permit before funds leave escrow.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded flex items-start gap-2.5 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-[#198754] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-[#212529] block">Direct TAJ Stamp Office Liaison</strong>
                    <span className="text-[#6c757d]">Expedited stamping for Transfer Tax &amp; Stamp Duty</span>
                  </div>
                </div>
                <div className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded flex items-start gap-2.5 text-xs">
                  <CheckCircle2 className="w-4 h-4 text-[#198754] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-[#212529] block">Mortgage Institutions</strong>
                    <span className="text-[#6c757d]">NHT, JN Bank, VMBS, Scotiabank &amp; NCB coordination</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* --- STAMP DUTY & CLOSING CALCULATOR --- */}
        <section id="calculator" className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold text-[#212529] flex items-center gap-2">
                <Calculator className="w-5 h-5 text-[#198754]" />
                Jamaican Real Estate Closing Statement Estimator
              </h2>
              <p className="text-xs text-[#6c757d]">
                Based on 2019 Tax Administration Jamaica (TAJ) reforms and Jamaican Bar conveyancing practice.
              </p>
            </div>
          </div>

          {/* Controls */}
          <div className="p-5 bg-[#f8f9fa] border-b border-[#dee2e6] grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#495057] uppercase mb-1.5">
                Currency Display
              </label>
              <div className="grid grid-cols-4 border border-[#ced4da] rounded overflow-hidden bg-white">
                {(['JMD', 'USD', 'GBP', 'CAD'] as const).map((curr) => (
                  <button
                    key={curr}
                    onClick={() => setCurrency(curr)}
                    className={`py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      currency === curr
                        ? 'bg-[#0d6efd] text-white'
                        : 'text-[#495057] hover:bg-[#e9ecef]'
                    }`}
                  >
                    {curr}
                  </button>
                ))}
              </div>
              {currency !== 'JMD' && (
                <p className="text-xs text-[#6c757d] mt-1">
                  Benchmark: 1 {currency} &approx; J${FX_RATES[currency]}
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#495057] uppercase mb-1.5">
                Closing Perspective
              </label>
              <div className="grid grid-cols-3 border border-[#ced4da] rounded overflow-hidden bg-white">
                {[
                  { id: 'both', label: 'Both' },
                  { id: 'buyer', label: 'Purchaser' },
                  { id: 'seller', label: 'Vendor' }
                ].map((r) => (
                  <button
                    key={r.id}
                    onClick={() => setRole(r.id as any)}
                    className={`py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      role === r.id ? 'bg-[#0d6efd] text-white' : 'text-[#495057] hover:bg-[#e9ecef]'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#495057] uppercase mb-1.5">
                Transaction Structure
              </label>
              <div className="grid grid-cols-2 border border-[#ced4da] rounded overflow-hidden bg-white">
                <button
                  onClick={() => setHasMortgage(false)}
                  className={`py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    !hasMortgage ? 'bg-[#0d6efd] text-white' : 'text-[#495057] hover:bg-[#e9ecef]'
                  }`}
                >
                  Cash Purchase
                </button>
                <button
                  onClick={() => setHasMortgage(true)}
                  className={`py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    hasMortgage ? 'bg-[#0d6efd] text-white' : 'text-[#495057] hover:bg-[#e9ecef]'
                  }`}
                >
                  Mortgage / NHT
                </button>
              </div>
            </div>
          </div>

          {/* Price Input & Slider */}
          <div className="p-5 border-b border-[#dee2e6] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label className="text-sm font-semibold text-[#212529]">
                  Agreed Property Purchase Price ({currency})
                </label>
                <p className="text-xs text-[#6c757d]">
                  Adjust purchase price to recalculate statutory duties and legal fees.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-mono font-semibold text-[#6c757d]">
                  {CURRENCY_SYMBOLS[currency]}
                </span>
                <input
                  type="number"
                  value={priceInput}
                  onChange={(e) => setPriceInput(Math.max(100000, Number(e.target.value)))}
                  className="w-48 bg-white border border-[#ced4da] focus:border-[#86b7fe] rounded px-3 py-1.5 text-right font-mono font-bold text-[#212529] text-base outline-none"
                />
              </div>
            </div>

            <input
              type="range"
              min={currency === 'JMD' ? 5000000 : 30000}
              max={currency === 'JMD' ? 120000000 : 800000}
              step={currency === 'JMD' ? 1000000 : 10000}
              value={priceInput}
              onChange={(e) => setPriceInput(Number(e.target.value))}
              className="w-full h-2 bg-[#e9ecef] rounded cursor-pointer accent-[#0d6efd]"
            />

            <div className="flex flex-wrap gap-2 text-xs items-center">
              <span className="text-[#6c757d]">Quick presets:</span>
              {(currency === 'JMD'
                ? [
                    { l: 'J$15M (Starter)', v: 15000000 },
                    { l: 'J$35M (Average)', v: 35000000 },
                    { l: 'J$60M (Townhouse)', v: 60000000 },
                    { l: 'J$100M+ (Estate)', v: 100000000 }
                  ]
                : [
                    { l: '$100k', v: 100000 },
                    { l: '$250k', v: 250000 },
                    { l: '$450k', v: 450000 },
                    { l: '$750k', v: 750000 }
                  ]
              ).map((p) => (
                <button
                  key={p.l}
                  onClick={() => setPriceInput(p.v)}
                  className="px-2.5 py-1 rounded bg-[#f8f9fa] hover:bg-[#e9ecef] text-[#212529] border border-[#ced4da] cursor-pointer"
                >
                  {p.l}
                </button>
              ))}
            </div>
          </div>

          {/* Completion Table */}
          <div className="p-5 space-y-4">
            <div className="overflow-x-auto border border-[#dee2e6] rounded">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-[#f8f9fa] border-b border-[#dee2e6] text-xs font-semibold uppercase text-[#495057]">
                    <th className="py-2.5 px-4">Statutory Fee / Legal Service</th>
                    <th className="py-2.5 px-4">Legal Authority &amp; Basis</th>
                    {role !== 'seller' && <th className="py-2.5 px-4 text-right">Purchaser Share</th>}
                    {role !== 'buyer' && <th className="py-2.5 px-4 text-right">Vendor Share</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#dee2e6]">
                  <tr className="odd:bg-white even:bg-[#f8f9fa]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#212529]">Government Transfer Tax</div>
                      <div className="text-xs text-[#6c757d]">Tax Administration Jamaica (TAJ)</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#495057]">
                      2.0% of consideration (Statutorily borne by Vendor)
                    </td>
                    {role !== 'seller' && (
                      <td className="py-3 px-4 text-right font-mono text-[#6c757d]">&mdash;</td>
                    )}
                    {role !== 'buyer' && (
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#212529]">
                        {formatVal(transferTax)}
                      </td>
                    )}
                  </tr>

                  <tr className="odd:bg-white even:bg-[#f8f9fa]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#212529]">Government Stamp Duty</div>
                      <div className="text-xs text-[#6c757d]">Stamp Duty Act (Reformed 2019)</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#495057]">
                      Flat J$5,000 statutory charge (Shared equally 50/50)
                    </td>
                    {role !== 'seller' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(stampDutyShare)}
                      </td>
                    )}
                    {role !== 'buyer' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(stampDutyShare)}
                      </td>
                    )}
                  </tr>

                  <tr className="odd:bg-white even:bg-[#f8f9fa]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#212529]">NLA Title Registration Fee</div>
                      <div className="text-xs text-[#6c757d]">National Land Agency Titles Office</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#495057]">
                      0.5% of consideration (Shared equally 0.25% each)
                    </td>
                    {role !== 'seller' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(nlaFeeShare)}
                      </td>
                    )}
                    {role !== 'buyer' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(nlaFeeShare)}
                      </td>
                    )}
                  </tr>

                  <tr className="odd:bg-white even:bg-[#f8f9fa]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#212529]">Attorney-at-Law Legal Fees</div>
                      <div className="text-xs text-[#6c757d]">Jamaican Bar Association Standard Scale</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#495057]">
                      2.5% of consideration + 15% General Consumption Tax (GCT)
                    </td>
                    {role !== 'seller' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(legalFeeTotal)}
                      </td>
                    )}
                    {role !== 'buyer' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(legalFeeTotal)}
                      </td>
                    )}
                  </tr>

                  <tr className="odd:bg-white even:bg-[#f8f9fa]">
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#212529]">Ancillary &amp; Title Disbursements</div>
                      <div className="text-xs text-[#6c757d]">Search fees, Letter of Possession, Tax Certificates</div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#495057]">
                      {hasMortgage
                        ? 'Includes bank undertaking & tripartite fee'
                        : 'Standard title searches & property tax verification'}
                    </td>
                    {role !== 'seller' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(buyerDisbursements)}
                      </td>
                    )}
                    {role !== 'buyer' && (
                      <td className="py-3 px-4 text-right font-mono text-[#212529]">
                        {formatVal(sellerDisbursements)}
                      </td>
                    )}
                  </tr>
                </tbody>

                <tfoot>
                  <tr className="border-t-2 border-[#212529] bg-[#e9ecef] font-bold">
                    <td colSpan={2} className="py-3.5 px-4 text-[#212529]">
                      Estimated Closing Total
                    </td>
                    {role !== 'seller' && (
                      <td className="py-3.5 px-4 text-right font-mono text-[#198754]">
                        {formatVal(buyerTotalJmd)}
                      </td>
                    )}
                    {role !== 'buyer' && (
                      <td className="py-3.5 px-4 text-right font-mono text-[#0d6efd]">
                        {formatVal(sellerTotalJmd)}
                      </td>
                    )}
                  </tr>
                </tfoot>
              </table>
            </div>

            <div className="p-3.5 rounded bg-[#cff4fc] border border-[#b6effb] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-[#055160]">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-4 h-4 shrink-0" />
                <span>
                  Municipal property taxes and National Water Commission (NWC) rates are apportioned on a pro-rata basis at handover.
                </span>
              </div>
              <a href="#consultation" className="font-semibold underline whitespace-nowrap">
                Request Official Statement &rarr;
              </a>
            </div>
          </div>
        </section>

        {/* --- PRACTICE AREAS --- */}
        <section id="practice-areas" className="space-y-4">
          <div className="border-b border-[#dee2e6] pb-3">
            <h2 className="text-xl font-semibold text-[#212529]">Core Conveyancing &amp; Property Services</h2>
            <p className="text-sm text-[#6c757d]">
              Comprehensive Jamaican property law services from standard sale agreements to land regularizations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                icon: Building,
                title: 'Property Purchases & Sales',
                desc: 'Scrutinizing Agreements for Sale, managing deposit escrow accounts, requisitioning title history, and drafting instruments of transfer.'
              },
              {
                icon: Globe,
                title: 'Overseas Diaspora Representation',
                desc: 'Facilitating remote purchases for Jamaicans in the UK, USA, and Canada including Powers of Attorney and consular notarizations.'
              },
              {
                icon: FileSearch,
                title: 'Torrens Title Searches & Caveats',
                desc: 'Exhaustive searches of the Register Book at the National Land Agency. Lodging and warning caveats before closing.'
              },
              {
                icon: Layers,
                title: 'Strata Titles & Gated Schemes',
                desc: 'Navigating the Registration of Titles (Strata Titles) Act, reviewing Strata Corporation bylaws, maintenance fees, and planning approvals.'
              },
              {
                icon: ShieldCheck,
                title: 'First Registration & Common Law Land',
                desc: 'Converting historical common-law deeds or family land into certified, government-guaranteed Registered Certificates of Title.'
              },
              {
                icon: UserCheck,
                title: 'Estate Transmission & Probate Vesting',
                desc: 'Transferring real estate from deceased estates into the names of executors, administrators, or beneficiaries.'
              }
            ].map((area) => {
              const Icon = area.icon;
              return (
                <div key={area.title} className="bg-white border border-[#dee2e6] rounded-md p-5 shadow-xs space-y-2">
                  <div className="inline-flex items-center justify-center w-9 h-9 rounded bg-[#f8f9fa] border border-[#dee2e6] text-[#198754]">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-base font-semibold text-[#212529]">{area.title}</h3>
                  <p className="text-xs text-[#495057] leading-relaxed">{area.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* --- DIASPORA BUYERS SECTION --- */}
        <section id="diaspora" className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
            <h2 className="text-lg font-semibold text-[#212529] flex items-center gap-2">
              <Globe className="w-5 h-5 text-[#0d6efd]" />
              Diaspora Real Estate Guidance (UK, USA &amp; Canada)
            </h2>
          </div>

          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5">
              <div className="border border-[#dee2e6] rounded overflow-hidden">
                <img
                  src="/projects/conveyancing-title.jpg"
                  alt="Official Jamaican Certificate of Title Torrens Document"
                  className="w-full h-72 object-cover"
                />
              </div>
              <p className="text-xs text-[#6c757d] mt-2 text-center">
                Registered Certificate of Title under the Registration of Titles Act (Jamaica)
              </p>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-xl font-semibold text-[#212529]">
                Buying Jamaican Property Safely From Overseas
              </h3>
              <p className="text-sm text-[#495057] leading-relaxed">
                Many Jamaicans living overseas plan to return home or invest in local real estate. Our chambers
                handles remote legal execution and due diligence so you never transfer funds without verified title security.
              </p>

              <ul className="divide-y divide-[#dee2e6] border border-[#dee2e6] rounded text-xs">
                <li className="p-3 bg-[#f8f9fa] flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#198754] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-[#212529] block">Power of Attorney Authentication</strong>
                    <span className="text-[#495057]">
                      Specialized Powers of Attorney prepared for signing before a Jamaican Consul or Apostille certification in London, New York, or Toronto.
                    </span>
                  </div>
                </li>
                <li className="p-3 bg-white flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#198754] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-[#212529] block">NHT Overseas Voluntary Contribution</strong>
                    <span className="text-[#495057]">
                      Assistance applying National Housing Trust voluntary contributor entitlements to reduce mortgage borrowing costs.
                    </span>
                  </div>
                </li>
                <li className="p-3 bg-[#f8f9fa] flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-[#198754] shrink-0 mt-0.5" />
                  <div>
                    <strong className="text-[#212529] block">Surveyor Identification Reports</strong>
                    <span className="text-[#495057]">
                      Instructing commissioned land surveyors to verify boundary pegs, fence lines, and Parish Council setbacks before releasing funds.
                    </span>
                  </div>
                </li>
              </ul>

              <div>
                <a
                  href="https://wa.me/18765550199"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded bg-[#198754] hover:bg-[#157347] text-white font-medium text-xs inline-flex items-center gap-2 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  Chat With Conveyancing Counsel on WhatsApp
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* --- PARISH DIRECTORY --- */}
        <section id="parishes" className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
            <h2 className="text-lg font-semibold text-[#212529]">Parish Registry Guide</h2>
            <p className="text-xs text-[#6c757d]">
              Select a parish to review regional registry offices and key title due diligence notes.
            </p>
          </div>

          <div className="p-5 space-y-5">
            <div className="flex flex-wrap gap-2">
              {Object.keys(parishGuide).map((pName) => (
                <button
                  key={pName}
                  onClick={() => setSelectedParish(pName)}
                  className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors cursor-pointer ${
                    selectedParish === pName
                      ? 'bg-[#0d6efd] border-[#0d6efd] text-white'
                      : 'bg-white border-[#ced4da] text-[#212529] hover:bg-[#f8f9fa]'
                  }`}
                >
                  Parish of {pName}
                </button>
              ))}
            </div>

            {parishGuide[selectedParish] && (
              <div className="p-4 rounded bg-[#f8f9fa] border border-[#dee2e6] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dee2e6] pb-2">
                  <span className="text-base font-semibold text-[#212529]">
                    Parish of {selectedParish}, Jamaica
                  </span>
                  <span className="text-xs font-mono text-[#495057] bg-white px-2.5 py-1 rounded border border-[#dee2e6]">
                    {parishGuide[selectedParish].titleOffice}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-[#212529] uppercase mb-1">Property Character</div>
                    <p className="text-[#495057] leading-relaxed">{parishGuide[selectedParish].profile}</p>
                  </div>
                  <div>
                    <div className="font-semibold text-[#212529] uppercase mb-1">Key Legal Due Diligence</div>
                    <p className="text-[#495057] leading-relaxed">{parishGuide[selectedParish].highlights}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* --- FAQS ACCORDION --- */}
        <section id="faq" className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
            <h2 className="text-lg font-semibold text-[#212529]">Frequently Asked Conveyancing Questions</h2>
          </div>

          <div className="divide-y divide-[#dee2e6]">
            {[
              {
                q: 'What is the difference between a Registered Title and Common Law Land in Jamaica?',
                a: 'In Jamaica, a Registered Title is issued under the Torrens system by the Registrar of Titles (NLA). The government guarantees ownership with an indefeasible Certificate of Title recorded under a Volume and Folio number. Common-law land is supported only by historical deeds registered at the Island Record Office in Spanish Town. Jamaican banks generally require First Registration before granting a mortgage.'
              },
              {
                q: 'What are the current closing costs under the reformed Jamaican Stamp Duty Act?',
                a: 'Following the 2019 tax modernization: Transfer Tax is 2.0% of the purchase price (statutorily paid by the seller). Stamp Duty is a flat fee of JMD $5,000 (split equally at $2,500 each). NLA Registration fee is 0.5% (split equally at 0.25% each). Legal fees are typically 2.5% plus 15% GCT for each party.'
              },
              {
                q: 'Can I close on a Jamaican property without traveling to Jamaica?',
                a: 'Yes. We routinely represent clients in the UK, USA, and Canada by preparing formal Powers of Attorney, supervising remote notarization with Apostille or Jamaican High Commission authentication, and coordinating escrow wire transfers.'
              },
              {
                q: "Why do I need a Commissioned Land Surveyor's Identification Report?",
                a: "A Surveyor's ID Report confirms physical boundaries and walls match the official plan on the Certificate of Title, flags encroachments, and verifies compliance with Parish Council setback bylaws."
              }
            ].map((faq, idx) => (
              <div key={idx}>
                <button
                  onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                  className={`w-full px-5 py-3.5 text-left flex justify-between items-center gap-4 text-sm font-semibold transition-colors cursor-pointer ${
                    openFaq === idx ? 'bg-[#cfe2ff]/35 text-[#084298]' : 'bg-white text-[#212529] hover:bg-[#f8f9fa]'
                  }`}
                >
                  <span>{faq.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform ${openFaq === idx ? 'rotate-180' : ''}`}
                  />
                </button>
                {openFaq === idx && (
                  <div className="px-5 py-3.5 text-sm text-[#495057] leading-relaxed bg-white border-t border-[#dee2e6]">
                    {faq.a}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* --- CONSULTATION SECTION --- */}
        <section id="consultation" className="bg-white border border-[#dee2e6] rounded-md shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6]">
            <h2 className="text-lg font-semibold text-[#212529]">Schedule a Conveyancing Consultation</h2>
            <p className="text-xs text-[#6c757d]">
              Book directly via Calendly or submit a written matter evaluation form.
            </p>
          </div>

          <div className="p-5 space-y-5">
            {/* Bootstrap Tabs */}
            <ul className="flex border-b border-[#dee2e6] text-sm font-medium">
              <li>
                <button
                  onClick={() => setConsultationTab('calendly')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 -mb-px rounded-t border cursor-pointer ${
                    consultationTab === 'calendly'
                      ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                      : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                  }`}
                >
                  <Calendar className="w-4 h-4" /> Live Calendar (Calendly)
                </button>
              </li>
              <li>
                <button
                  onClick={() => setConsultationTab('form')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 -mb-px rounded-t border cursor-pointer ${
                    consultationTab === 'form'
                      ? 'bg-white border-[#dee2e6] border-b-white text-[#212529] font-semibold'
                      : 'border-transparent text-[#0d6efd] hover:text-[#0a58ca]'
                  }`}
                >
                  <FileText className="w-4 h-4" /> Written Matter Intake Form
                </button>
              </li>
            </ul>

            {consultationTab === 'calendly' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded">
                    <div className="font-semibold text-[#212529] mb-1">Diaspora Video Call (30 Min)</div>
                    <p className="text-[#6c757d]">Zoom / Google Meet for UK, USA, Canada, or Caribbean clients.</p>
                  </div>
                  <div className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded">
                    <div className="font-semibold text-[#212529] mb-1">Chambers In-Person (45 Min)</div>
                    <p className="text-[#6c757d]">Courtleigh Corporate Centre (Kingston) or Fairview (Montego Bay).</p>
                  </div>
                  <div className="p-3 bg-[#f8f9fa] border border-[#dee2e6] rounded">
                    <div className="font-semibold text-[#212529] mb-1">Title Deed Scrutiny (45 Min)</div>
                    <p className="text-[#6c757d]">Preliminary contract review before signing Agreement for Sale.</p>
                  </div>
                </div>

                <div className="border border-[#dee2e6] rounded overflow-hidden">
                  <iframe
                    src={`${CALENDLY_URL}?hide_landing_page_details=1&hide_gdpr_banner=1&background_color=ffffff&text_color=212529&primary_color=0d6efd`}
                    width="100%"
                    height="650"
                    frameBorder="0"
                    title="Select Date and Time on Calendly"
                    className="w-full"
                  />
                  <div className="px-4 py-2.5 bg-[#f8f9fa] border-t border-[#dee2e6] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6c757d]">
                    <span>Appointment slots automatically adjust to your local timezone.</span>
                    <a
                      href={CALENDLY_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#0d6efd] hover:underline inline-flex items-center gap-1 font-medium"
                    >
                      Open Calendly in New Window <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              </div>
            )}

            {consultationTab === 'form' && (
              <div>
                {submitted ? (
                  <div className="p-6 bg-[#d1e7dd] border border-[#badbcc] rounded text-center space-y-3 text-[#0f5132]">
                    <h3 className="text-lg font-semibold">Inquiry Received</h3>
                    <p className="text-sm">
                      Thank you, <strong>{formData.fullName}</strong>. Your conveyancing inquiry has been registered.
                    </p>
                    <div className="inline-block px-3 py-1.5 bg-white border border-[#badbcc] rounded font-mono text-xs text-[#212529]">
                      Case Reference: <strong>{caseNum}</strong>
                    </div>
                    <div>
                      <button
                        onClick={() => setSubmitted(false)}
                        className="px-3.5 py-1.5 rounded bg-[#198754] hover:bg-[#157347] text-white text-xs font-medium cursor-pointer"
                      >
                        Submit Another Inquiry
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleConsultSubmit} className="space-y-4 text-sm">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-medium text-[#212529] mb-1">Full Legal Name *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Marcia Bennett"
                          value={formData.fullName}
                          onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-[#212529] mb-1">Email Address *</label>
                        <input
                          type="email"
                          required
                          placeholder="client@example.com"
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block font-medium text-[#212529] mb-1">Telephone / WhatsApp *</label>
                        <input
                          type="tel"
                          required
                          placeholder="(876) 555-0123"
                          value={formData.phone}
                          onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-[#212529] mb-1">Client Location</label>
                        <select
                          value={formData.diasporaCountry}
                          onChange={(e) => setFormData({ ...formData, diasporaCountry: e.target.value })}
                          className={inputClass}
                        >
                          <option value="Jamaica">Resident in Jamaica</option>
                          <option value="UK">Diaspora: United Kingdom</option>
                          <option value="USA">Diaspora: United States</option>
                          <option value="Canada">Diaspora: Canada</option>
                          <option value="Other">Other International</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-[#212529] mb-1">Parish of Property</label>
                        <select
                          value={formData.parish}
                          onChange={(e) => setFormData({ ...formData, parish: e.target.value })}
                          className={inputClass}
                        >
                          <option value="Kingston">Kingston</option>
                          <option value="St. Andrew">St. Andrew</option>
                          <option value="St. Ann">St. Ann</option>
                          <option value="St. James">St. James (Montego Bay)</option>
                          <option value="Manchester">Manchester</option>
                          <option value="St. Catherine">St. Catherine</option>
                          <option value="Portland">Portland</option>
                          <option value="St. Mary">St. Mary</option>
                          <option value="Westmoreland">Westmoreland</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-medium text-[#212529] mb-1">Conveyancing Service Needed</label>
                        <select
                          value={formData.serviceNeeded}
                          onChange={(e) => setFormData({ ...formData, serviceNeeded: e.target.value })}
                          className={inputClass}
                        >
                          <option value="Purchase of Property (Buyer)">Purchase of Property (Buyer)</option>
                          <option value="Sale of Property (Vendor)">Sale of Property (Vendor)</option>
                          <option value="First Registration (Common Law)">First Registration (Common Law)</option>
                          <option value="Lost Title Application">Lost Title Application</option>
                          <option value="Probate Land Vesting">Probate Land Vesting / Estate</option>
                          <option value="Strata / Development Review">Strata / Condo Acquisition</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium text-[#212529] mb-1">Volume &amp; Folio (If Known)</label>
                        <input
                          type="text"
                          placeholder="e.g. Vol 1422 Fol 389"
                          value={formData.volumeFolio}
                          onChange={(e) => setFormData({ ...formData, volumeFolio: e.target.value })}
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-medium text-[#212529] mb-1">Matter Notes / Agreement Status</label>
                      <textarea
                        rows={3}
                        placeholder="State if an Agreement for Sale has been drafted, financing institution (NHT or bank), or specific title questions."
                        value={formData.notes}
                        onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        className={inputClass}
                      />
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2.5 rounded bg-[#0d6efd] hover:bg-[#0b5ed7] text-white font-medium text-sm transition-colors cursor-pointer"
                    >
                      Submit Matter For Legal Review
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* --- CHECKLIST MODAL --- */}
      {showChecklistModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-md max-w-xl w-full border border-[#dee2e6] shadow-lg overflow-hidden">
            <div className="px-5 py-3.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex justify-between items-center">
              <h3 className="text-base font-semibold text-[#212529]">
                Jamaican Property Buyer&apos;s Due Diligence Checklist
              </h3>
              <button
                onClick={() => setShowChecklistModal(false)}
                className="text-[#6c757d] hover:text-[#212529] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-2.5 text-sm text-[#495057]">
              {[
                ['Certificate of Title Search:', 'Verify Volume & Folio at the NLA; ensure vendor is registered owner.'],
                ['Caveat & Lien Verification:', 'Confirm no warnings or equitable claims exist on the Register Book.'],
                ["Surveyor's Identification Report:", 'Commission a surveyor to verify boundary pegs and building setbacks.'],
                ['Municipal Property Tax Certificate:', 'Confirm annual property taxes are fully paid at the Tax Office.'],
                ['NWC Water Clearance:', 'Ensure zero outstanding water utility balance before completion.'],
                ['Strata Corporation Letter (If Condo):', 'Obtain statement confirming maintenance fees are current.']
              ].map(([title, desc]) => (
                <div key={title} className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-[#198754] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#212529]">{title}</strong> {desc}
                  </span>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-between items-center">
              <span className="text-xs text-[#6c757d]">Sterling &amp; Reid Chambers Practice Guide</span>
              <button
                onClick={() => setShowChecklistModal(false)}
                className="px-3.5 py-1.5 rounded bg-[#0d6efd] hover:bg-[#0b5ed7] text-white text-xs font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- FOOTER --- */}
      <footer className="bg-white border-t border-[#dee2e6] text-[#6c757d] text-xs mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pb-6 border-b border-[#dee2e6]">
            <div>
              <div className="font-semibold text-[#212529] text-sm mb-2">Sterling &amp; Reid Chambers</div>
              <p className="leading-relaxed">
                Fictional legal chambers demonstration specializing in Jamaican conveyancing, Torrens title due diligence, Strata law, and Diaspora real estate representation.
              </p>
            </div>
            <div>
              <div className="font-semibold text-[#212529] text-sm mb-2">Chambers Locations</div>
              <p>Kingston: Courtleigh Corporate Centre, New Kingston, Kingston 5</p>
              <p className="mt-1">Montego Bay: Fairview Financial Center, Unit 4B, St. James</p>
            </div>
            <div>
              <div className="font-semibold text-[#212529] text-sm mb-2">Portfolio Showcase</div>
              <p>Interactive legal calculator &amp; conveyancing workflow demonstration (sample firm &amp; figures for illustration only).</p>
              <Link href="/" className="inline-flex items-center gap-1 text-[#0d6efd] hover:underline mt-2">
                <HomeIcon className="w-3.5 h-3.5" /> Return to Portfolio
              </Link>
            </div>
          </div>
          <div className="pt-4 flex flex-wrap justify-between gap-2">
            <span>&copy; 2026 Sterling &amp; Reid Legal Chambers (Demo).</span>
            <span>Jamaican Conveyancing Showcase</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
