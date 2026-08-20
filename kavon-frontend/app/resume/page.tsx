'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Mail,
  Phone,
  MapPin,
  Printer,
  Copy,
  Check,
  Search,
  ArrowLeft,
  Briefcase,
  GraduationCap,
  Code2,
  Server,
  Smartphone,
  Database,
  Cloud,
  ShieldCheck,
  Layout
} from 'lucide-react';

interface ExperienceItem {
  title: string;
  company: string;
  location?: string;
  period: string;
  highlights: string[];
}

interface SkillCategory {
  title: string;
  icon: React.ReactNode;
  skills: string[];
}

const resumeData = {
  header: {
    name: "Kavon A. Campbell",
    title: "Full Stack Developer | Software Engineer | IT Technician",
    email: "kavonxcampbell@gmail.com",
    phone: "(876) 374-0515",
    address: "33 Grants Crescent, Hampton Green, Spanish Town, Jamaica"
  },
  summary:
    "Full Stack Developer and Software Engineer with 4+ years of experience in backend development, mobile applications, and cloud infrastructure. Proven track record of migrating legacy systems, developing scalable REST APIs, and deploying containerized applications. Expert in Python, C#, and database management with strong experience in automated testing, systems integration, and version control using Git.",
  experiences: [
    {
      title: "Software Engineer",
      company: "Defero Ltd",
      period: "FEB 2024 – Present",
      highlights: [
        "Architected and developed Price Compare Pro, a crowdsourced retail price comparison platform featuring a dual-framework Python backend (FastAPI for high-concurrency client APIs; Flask for administration tools) and an offline-first Android client.",
        "Engineered a distributed asynchronous task architecture by integrating Celery background worker pools with a Redis message broker and cache layer, decoupling heavy geofencing calculations, database aggregations, and automated push alerts from the main request-response cycle.",
        "Designed an energy-efficient client-side geofencing engine utilizing SQL Server spatial data types (geography::Point) and Firebase Cloud Messaging (FCM) Topics to broadcast silent data payloads, enabling region-based proximity alerts without server-side device tracking.",
        "Deployed Warehouse Works, a secure role-based enterprise web application for Kingston Wharves Limited (KWL) using Flask, SQLAlchemy, and MS SQL Server to automate daily cargo tracking and labor logging across the shipping terminals.",
        "Engineered an enterprise security and auth gateway integrating KWL Active Directory API for single sign-on and designed a custom data-access rule engine to restrict data isolation based on dynamic user-to-warehouse mappings.",
        "Optimized database performance by implementing SQLAlchemy eager-loading strategies to eliminate N + 1 query overhead, accelerating real-time reporting dashboards and pivot-style data aggregations.",
        "Configured production ready infrastructure on Windows Server using Microsoft IIS as a reverse proxy with URL Rewrite rules, mapping external traffic securely to an internal WSGI.",
        "Redesigned and expanded the Motor Vehicle Interchange System, transforming manual paper-based logs into a high-throughput, full-stack logistics portal using Flask, SQLAlchemy ORM, and MS SQL Server.",
        "Enforced database transactional integrity by implementing strict transaction rollbacks within data-persistence pipelines, eliminating database anomalies and orphaned vehicle asset records.",
        "Integrated KWL Active Directory authentication with group-based authorization (Admins vs Inspectors) and encrypted sensitive database configuration strings using Fernet cryptography.",
        "Engineered reporting dashboards using SQL Server Pagination and SQLAlchemy aggregations, allowing real-time tracking of inspected vs uninspected vehicles per vessel.",
        "Developed an interactive inspection checklist using AJAX / Fetch API endpoints, enabling terminal operators to log structural discrepancies in real-time without page refreshes.",
        "Refactored the Android scanning application into a Windows desktop hybrid application optimized for Windows tablets deployed across KWL shipping terminals, leveraging C# WinForms (.NET Framework) and Microsoft WebView2 to render a modern Bootstrap UI.",
        "Engineered an Asynchronous Inter-Process Communication bridge between the JavaScript UI and the C# backend using WebView2 Host Objects to seamlessly handle scanning inputs, setting adjustments, and real-time API actions.",
        "Designed an offline-first queuing mechanism utilizing local SQLite database to buffer scanned barcodes during terminal network drops, displaying a live unsent counter to the UI, and automatically synchronizing records via REST API provided by KWL upon reconnection.",
        "Led the modernization of the Defero Billing System, successfully migrating a legacy C# application into a lightweight desktop solution built on Python, PyWebView, and Bootstrap 4, retiring legacy NAS hardware and slashing infrastructure costs.",
        "Engineered a financial processing pipeline using Pandas and NumPy to clean and transform raw VoIP.MS REST API Call Detail Records (CDRs), calculating tiered toll-free / international rates and custom overage thresholds.",
        "Automated live currency conversion by building a robust web scraper using BeautifulSoup and Requests to capture daily selling rates directly from the National Commercial Bank (JNCB) website.",
        "Developed an automated PDF generation engine that compiles formatted invoices into HTML templates and programmatically exports them via Headless Chrome (Selenium WebDriver) using Chrome DevTools Protocol (CDP).",
        "Built long-term application resilience by implementing an automated ChromeDriver updater linking to the Google Chrome Labs registry, ensuring uninterrupted report generation during background browser updates.",
        "Architected an automated ETL and telephony analytics pipeline using Python, SQLAlchemy, and MySQL to ingest, clean, and normalize over six months of raw Call Detail Records (CDRs) from a live Asterisk PBX platform.",
        "Engineered high-performance SQL schemas and queries leveraging complex date-time filters (DAYOFWEEK, UNION, spatial time analysis) to isolate after-hours calls, weekend activity spikes, and IVR routing transitions.",
        "Developed an interactive business intelligence engine utilizing Pandas and Plotly to transform unstructured telecom logs into structured datasets, rendering hourly frequency histograms, traffic spikes, and queue abandonment rates.",
        "Provided actionable resource planning insights by exposing critical call patterns during closed hours and voicemail redirects, enabling executive leadership to optimize call center staffing schedules and IVR queue pathways."
      ]
    },
    {
      title: "Audio Engineer / Live Streaming Technician",
      company: "Hampton Green Gospel Chapel",
      period: "JAN 2004 – Present",
      highlights: [
        "Operate professional sound design and live streaming systems for weekly services.",
        "Manage audio / video equipment maintenance and troubleshooting."
      ]
    },
    {
      title: "Full Stack Developer",
      company: "Phantomshare LLC",
      period: "JAN 2021 – AUG 2023",
      highlights: [
        "Engineered a dynamic, multi-database ETL orchestration engine utilizing Python, Pandas, and SQLAlchemy to automate data migration and synchronization pipelines between Microsoft SQL Server and Snowflake data warehouses.",
        "Designed an on-demand data replication system that allowed a frontend interface to capture user parameters and securely execute remote Python scripts via SSH on Azure-hosted virtual machines, facilitating targeted migrations at the table, schema, or database level.",
        "Optimized data ingestion workflows by utilizing programmatic connection parameter generation (urllib) and robust ODBC data pipelines, drastically reducing manual processing overhead and ensuring transactional consistency across cross-platform cloud databases.",
        "Led a Unity 3D game development project using C#, managing the full software development lifecycle (SDLC) from architectural design to deployment."
      ]
    },
    {
      title: "Node.js Developer / Database Administrator",
      company: "Paperless",
      period: "MAR 2020 – APR 2020",
      highlights: [
        "Connected Node.js web application with Odoo's external PostgreSQL database for seamless user authentication.",
        "Performed PostgreSQL database administration tasks and successfully executed schema migrations (Odoo 13 → 14).",
        "Managed website deployment and updates via FileZilla, ensuring zero-downtime releases.",
        "Developed Python ETL scripts for automated data migration processes."
      ]
    },
    {
      title: "Systems Administrator",
      company: "Industrial & Technical Supplies LTD",
      period: "AUG 2019 – SEP 2019",
      highlights: [
        "Managed Windows Server infrastructure and networking systems for 10+ operational internal seats.",
        "Performed hardware performance upgrades, physical CAT5/6 cable termination, and technical network patch panel routing installations.",
        "Provided comprehensive on-site technical support engineering."
      ]
    }
  ] as ExperienceItem[],
  education: [
    {
      degree: "Bachelor of Science in Information Technology",
      institution: "University of the West Indies",
      date: "Graduated NOV 2022"
    },
    {
      degree: "Associate Degree in Natural Sciences",
      institution: "St. Jago High School",
      date: "Completed DEC 2013"
    }
  ],
  skillCategories: [
    {
      title: "Backend Engineering",
      icon: <Server className="w-4 h-4 text-slate-700" />,
      skills: [
        "Python (FastAPI, Flask)",
        "Node.js",
        "REST API Development",
        "Asynchronous Processing (Celery)",
        "Distributed Caching (Redis)",
        "ETL Pipelines",
        "BeautifulSoup4",
        "Requests API"
      ]
    },
    {
      title: "Frontend & Desktop",
      icon: <Layout className="w-4 h-4 text-slate-700" />,
      skills: [
        "JavaScript",
        "HTML5",
        "CSS3",
        "Bootstrap 5",
        "C# (.NET Framework / WinForms)",
        "Microsoft WebView2",
        "Unity 3D",
        "PyWebView",
        "PyInstaller"
      ]
    },
    {
      title: "Mobile Development",
      icon: <Smartphone className="w-4 h-4 text-slate-700" />,
      skills: [
        "Android SDK",
        "Java",
        "Retrofit",
        "WorkManager",
        "Google ML Kit (Barcode Scanning)",
        "Firebase Cloud Messaging (FCM)",
        "Geofencing"
      ]
    },
    {
      title: "Database Management",
      icon: <Database className="w-4 h-4 text-slate-700" />,
      skills: [
        "Microsoft SQL Server",
        "PostgreSQL",
        "SQLite",
        "SQLAlchemy ORM",
        "Database Administration",
        "Schema Design",
        "Stored Procedures",
        "Optimization",
        "Pandas",
        "NumPy"
      ]
    },
    {
      title: "Cloud, DevOps & Infrastructure",
      icon: <Cloud className="w-4 h-4 text-slate-700" />,
      skills: [
        "Windows Server",
        "Linux (Ubuntu)",
        "Microsoft Azure",
        "Docker",
        "IIS (Internet Information Services)",
        "wfastcgi",
        "URL Rewrite Reverse Proxy",
        "Selenium WebDriver",
        "Chrome DevTools Protocol (CDP)"
      ]
    },
    {
      title: "Systems & Security",
      icon: <ShieldCheck className="w-4 h-4 text-slate-700" />,
      skills: [
        "Active Directory API Integration",
        "Cryptography (Fernet)",
        "SSH Protocol Implementation",
        "Systems Integration",
        "Network Infrastructure (CAT5/6, Patch Panels)"
      ]
    }
  ] as SkillCategory[]
};

export default function ResumePage() {
  const [searchTerm, setSearchTerm] = useState('');
  const [copied, setCopied] = useState(false);
  const [viewMode, setViewMode] = useState<'formatted' | 'plainText'>('formatted');

  // Generate standardized ATS Plain Text string for 1-click clipboard copy
  const getPlaintextATS = () => {
    let text = `${resumeData.header.name}\n`;
    text += `${resumeData.header.title}\n`;
    text += `Email: ${resumeData.header.email} | Phone: ${resumeData.header.phone}\n`;
    text += `Location: ${resumeData.header.address}\n\n`;

    text += `========================================\n`;
    text += `PROFESSIONAL SUMMARY\n`;
    text += `========================================\n`;
    text += `${resumeData.summary}\n\n`;

    text += `========================================\n`;
    text += `TECHNICAL PROFICIENCIES\n`;
    text += `========================================\n`;
    resumeData.skillCategories.forEach(cat => {
      text += `${cat.title.toUpperCase()}: ${cat.skills.join(', ')}\n`;
    });
    text += `\n`;

    text += `========================================\n`;
    text += `PROFESSIONAL EXPERIENCE\n`;
    text += `========================================\n`;
    resumeData.experiences.forEach(exp => {
      text += `${exp.title} - ${exp.company} (${exp.period})\n`;
      exp.highlights.forEach(bullet => {
        text += `• ${bullet}\n`;
      });
      text += `\n`;
    });

    text += `========================================\n`;
    text += `EDUCATION\n`;
    text += `========================================\n`;
    resumeData.education.forEach(edu => {
      text += `${edu.degree} - ${edu.institution} (${edu.date})\n`;
    });

    return text;
  };

  const handleCopyATS = () => {
    const plainText = getPlaintextATS();
    navigator.clipboard.writeText(plainText).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const filteredExperiences = resumeData.experiences
    .map(exp => {
      if (!searchTerm.trim()) return exp;
      const term = searchTerm.toLowerCase();
      const matchesTitle = exp.title.toLowerCase().includes(term);
      const matchesCompany = exp.company.toLowerCase().includes(term);
      const matchedHighlights = exp.highlights.filter(h => h.toLowerCase().includes(term));

      if (matchesTitle || matchesCompany || matchedHighlights.length > 0) {
        return {
          ...exp,
          highlights: matchedHighlights.length > 0 ? matchedHighlights : exp.highlights
        };
      }
      return null;
    })
    .filter(Boolean) as ExperienceItem[];

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 sm:px-6 lg:px-8 font-sans text-slate-900 selection:bg-slate-800 selection:text-white">
      {/* --- TOP CONTROL BAR (Hidden during printing) --- */}
      <header className="no-print max-w-5xl mx-auto mb-6 bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Portfolio
          </Link>

          <div className="h-5 w-px bg-slate-300 hidden sm:block"></div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-medium">
            <button
              onClick={() => setViewMode('formatted')}
              className={`px-3 py-1.5 rounded-md transition-all ${
                viewMode === 'formatted'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Executive View
            </button>
            <button
              onClick={() => setViewMode('plainText')}
              className={`px-3 py-1.5 rounded-md transition-all ${
                viewMode === 'plainText'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Plain Text (ATS)
            </button>
          </div>
        </div>

        {/* SEARCH BAR & ACTION BUTTONS */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          {viewMode === 'formatted' && (
            <div className="relative flex-1 md:w-56">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Filter keywords (e.g. Python, SQL)..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-slate-800 focus:border-slate-800 transition-all text-slate-900 placeholder:text-slate-400"
              />
            </div>
          )}

          <button
            onClick={handleCopyATS}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 transition-colors shadow-2xs"
            title="Copy ATS-formatted plain text to clipboard"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" /> Copied ATS Text
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-slate-500" /> Copy ATS Text
              </>
            )}
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs"
            title="Print or Save PDF"
          >
            <Printer className="w-4 h-4" /> Print / Save PDF
          </button>
        </div>
      </header>

      {/* --- PLAIN TEXT / RAW ATS MODE --- */}
      {viewMode === 'plainText' ? (
        <main className="max-w-5xl mx-auto bg-white border border-slate-300 rounded-xl p-8 shadow-sm">
          <div className="flex justify-between items-center pb-4 mb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-bold text-slate-900">Standardized ATS Plain Text Output</h2>
              <p className="text-xs text-slate-500">100% compliant raw text layout for Applicant Tracking Systems & automated parser AI.</p>
            </div>
            <button
              onClick={handleCopyATS}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy All'}
            </button>
          </div>
          <textarea
            readOnly
            value={getPlaintextATS()}
            rows={32}
            className="w-full font-mono text-xs p-4 bg-slate-50 border border-slate-200 rounded-lg text-slate-800 focus:outline-hidden leading-relaxed resize-y"
          />
        </main>
      ) : (
        /* --- EXECUTIVE FORMATTED RESUME DOCUMENT --- */
        <main className="max-w-5xl mx-auto bg-white border border-slate-200 rounded-xl shadow-md overflow-hidden print-shadow-none">
          {/* --- HEADER SECTION --- */}
          <header className="bg-slate-900 text-white p-8 md:p-10 border-b border-slate-800 print:bg-white print:text-black print:p-0 print:border-b-2 print:border-black">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
              <div>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white print:text-black">
                  {resumeData.header.name}
                </h1>
                <p className="mt-2 text-base font-semibold text-slate-300 print:text-slate-800">
                  {resumeData.header.title}
                </p>
              </div>

              <div className="space-y-1.5 text-xs text-slate-300 print:text-black font-medium">
                <div className="flex items-center md:justify-end gap-2">
                  <Mail className="w-3.5 h-3.5 text-slate-400 print:hidden" />
                  <a href={`mailto:${resumeData.header.email}`} className="hover:underline">
                    {resumeData.header.email}
                  </a>
                </div>
                <div className="flex items-center md:justify-end gap-2">
                  <Phone className="w-3.5 h-3.5 text-slate-400 print:hidden" />
                  <span>{resumeData.header.phone}</span>
                </div>
                <div className="flex items-center md:justify-end gap-2">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 print:hidden" />
                  <span>{resumeData.header.address}</span>
                </div>
              </div>
            </div>
          </header>

          <div className="p-8 md:p-10 space-y-10">
            {/* --- PROFESSIONAL SUMMARY --- */}
            <section className="print-break-inside-avoid">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-900 border-b-2 border-slate-900 pb-1.5 mb-3 flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-slate-700 print:hidden" /> Professional Summary
              </h2>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal">
                {resumeData.summary}
              </p>
            </section>

            {/* --- TECHNICAL PROFICIENCIES --- */}
            <section className="print-break-inside-avoid">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-900 border-b-2 border-slate-900 pb-1.5 mb-4 flex items-center gap-2">
                <Code2 className="w-4 h-4 text-slate-700 print:hidden" /> Technical Proficiencies
              </h2>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {resumeData.skillCategories.map((cat, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg print:bg-white print:border-slate-300 print:p-2"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900 mb-2 uppercase tracking-wide">
                      <span className="print:hidden">{cat.icon}</span>
                      {cat.title}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {cat.skills.map((skill, sIdx) => (
                        <span
                          key={sIdx}
                          className="px-2 py-0.5 bg-white border border-slate-300 rounded-md text-[11px] font-medium text-slate-700 shadow-2xs print:border-none print:px-0 print:py-0 print:after:content-[',_'] print:last:after:content-none"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* --- PROFESSIONAL EXPERIENCE --- */}
            <section className="space-y-6">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-900 border-b-2 border-slate-900 pb-1.5 mb-6 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-slate-700 print:hidden" /> Professional Experience
                </span>
                {searchTerm && (
                  <span className="text-[10px] font-normal tracking-normal text-slate-500 uppercase">
                    Filtered ({filteredExperiences.length} roles match)
                  </span>
                )}
              </h2>

              {filteredExperiences.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-300">
                  No experience points match "{searchTerm}". Try another keyword.
                </div>
              ) : (
                filteredExperiences.map((exp, idx) => (
                  <article key={idx} className="space-y-2.5 print-break-inside-avoid">
                    <div className="flex flex-col sm:flex-row sm:items-baseline justify-between border-b border-slate-100 pb-1">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {exp.title}{' '}
                          <span className="text-slate-600 font-medium">| {exp.company}</span>
                        </h3>
                      </div>
                      <span className="text-xs font-semibold text-slate-600 font-mono mt-0.5 sm:mt-0 shrink-0">
                        {exp.period}
                      </span>
                    </div>

                    <ul className="space-y-1.5 pl-4 list-disc text-xs sm:text-[13px] text-slate-700 leading-relaxed">
                      {exp.highlights.map((point, pIdx) => (
                        <li key={pIdx} className="marker:text-slate-500">
                          {point}
                        </li>
                      ))}
                    </ul>
                  </article>
                ))
              )}
            </section>

            {/* --- EDUCATION --- */}
            <section className="print-break-inside-avoid">
              <h2 className="text-xs font-bold uppercase tracking-widest text-slate-900 border-b-2 border-slate-900 pb-1.5 mb-4 flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-slate-700 print:hidden" /> Education
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {resumeData.education.map((edu, idx) => (
                  <div
                    key={idx}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col justify-between print:bg-white print:border-slate-300 print:p-2"
                  >
                    <div>
                      <h3 className="text-xs font-bold text-slate-900">{edu.degree}</h3>
                      <p className="text-xs text-slate-600 font-medium mt-0.5">{edu.institution}</p>
                    </div>
                    <p className="text-[11px] font-mono font-semibold text-slate-500 mt-2">{edu.date}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </main>
      )}
    </div>
  );
}