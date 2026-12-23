export const dynamic = 'force-dynamic';

export default async function Home() {
  // 1. Fetch Projects dynamically from backend API (managed via /admin)
  let projects: any[] = [];
  try {
    const projectRes = await fetch('http://kavon-api:8100/api/projects/', {
      cache: 'no-store',
    });
    if (projectRes.ok) {
      projects = await projectRes.json();
    }
  } catch (e) {
    console.error("Projects API not reachable during SSR rendering");
  }

  // Fallback seed projects if API is starting or unreachable
  if (!projects || projects.length === 0) {
    projects = [
      {
        id: 14,
        title: "QuickBooks Online Accounting",
        description: "Open cloud accounting suite featuring Double-Entry General Ledger, Profit & Loss reports, CSV statement import, and bank remittance security protection.",
        image_url: "/projects/accounting-hero.jpg",
        project_url: "/accounting"
      },
      {
        id: 15,
        title: "Client Invoicing Tool",
        description: "Generate, track, print, and export PDF invoices for software engineering, cloud migrations, and freelance consulting clients.",
        image_url: "/projects/invoice-hero.jpg",
        project_url: "/invoice"
      },
      {
        id: 11,
        title: "Universal Database Migration System",
        description: "Heterogeneous cross-database schema AST translator & streaming migration engine supporting SQL Server, Snowflake, MongoDB, PostgreSQL, MySQL, SQLite, and CSV files.",
        image_url: "/projects/migration-hero.jpg",
        project_url: "/migration"
      },
      {
        id: 10,
        title: "Financial Management Application",
        description: "Personal financial dashboard for logging salary income, tracking purchase deductions, establishing category budget thresholds, and configuring target savings goals.",
        image_url: "/projects/finance-hero.jpg",
        project_url: "/finance"
      },
      {
        id: 5,
        title: "Homelab Systems & Network Monitor",
        description: "Real-time Raspberry Pi hardware metrics, Docker container monitoring matrix, network interface bandwidth rates, and external DNS latency pinger.",
        image_url: "/projects/monitor-hero.jpg",
        project_url: "/monitor"
      },
      {
        id: 13,
        title: "Jamaican Conveyancing & Property Law",
        description: "Legal fee calculator, statutory stamp duty estimator, and parish title search suite for Jamaican real estate transactions and Diaspora purchasers.",
        image_url: "/projects/conveyancing-hero.jpg",
        project_url: "/conveyancing"
      },
      {
        id: 17,
        title: "Construction Inventory & Quotation Engine",
        description: "Material inventory tracker, Bill of Materials (BOM) builder for construction types, dynamic cost quotation calculator, and automatic warehouse stock deduction.",
        image_url: "/projects/construction-hero.jpg",
        project_url: "/construction"
      },
      {
        id: 16,
        title: "Interactive Developer Resume",
        description: "Interactive engineering resume highlighting full-stack web applications, microservices architecture, system security, and technical milestones.",
        image_url: "/projects/resume-hero.jpg",
        project_url: "/resume"
      }
    ];
  }

  // 2. Fetch Real System Stats
  let stats = { cpu_usage: 0, ram_usage: 0, os: 'Linux' };
  try {
    const statusRes = await fetch('http://kavon-api:8100/api/system-status', { cache: 'no-store' });
    if (statusRes.ok) {
      stats = await statusRes.json();
    }
  } catch (e) {
    console.error("Status API not reachable");
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f9fa] text-[#212529]">
      {/* Bootstrap-style Dark Navbar */}
      <nav className="bg-[#212529] text-white border-b border-[#343a40]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-4">
          <a href="/" className="text-lg font-semibold tracking-tight text-white">
            Kavon Campbell
          </a>

          <div className="flex flex-wrap items-center gap-4 text-sm">
            <a href="#projects" className="text-white/80 hover:text-white transition-colors">
              Projects
            </a>
            <a href="/resume" className="text-white/80 hover:text-white transition-colors">
              Resume
            </a>
            <a href="/monitor" className="text-white/80 hover:text-white transition-colors">
              System Monitor
            </a>
            <a
              href="/admin"
              className="px-3 py-1.5 text-sm font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded transition-colors"
            >
              Admin Portal
            </a>
          </div>
        </div>
      </nav>

      {/* Main Container */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Jumbotron / Intro Card */}
        <section className="bg-white border border-[#dee2e6] rounded-md p-6 sm:p-8 shadow-xs">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
            <div className="max-w-2xl space-y-3">
              <p className="text-sm font-medium text-[#0d6efd]">
                Full-Stack Systems &amp; Cloud Engineering
              </p>
              <h1 className="text-3xl sm:text-4xl font-semibold text-[#212529] tracking-tight">
                Kavon Campbell
              </h1>
              <p className="text-base text-[#495057] leading-relaxed">
                Building web applications, financial tools, database migration pipelines, and microservices
                hosted on a Raspberry Pi ARM64 homelab stack.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-2">
                <a
                  href="#projects"
                  className="px-4 py-2 text-sm font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded transition-colors"
                >
                  Browse Projects ({projects.length})
                </a>
                <a
                  href="/resume"
                  className="px-4 py-2 text-sm font-medium bg-white hover:bg-[#f8f9fa] text-[#212529] border border-[#ced4da] rounded transition-colors"
                >
                  View Resume
                </a>
                <a
                  href="/admin"
                  className="px-4 py-2 text-sm font-medium bg-white hover:bg-[#f8f9fa] text-[#495057] border border-[#ced4da] rounded transition-colors"
                >
                  Admin Portal
                </a>
              </div>
            </div>

            {/* Compact System Status Box (Bootstrap List Group style) */}
            <div className="w-full lg:w-72 border border-[#dee2e6] rounded-md overflow-hidden bg-[#f8f9fa] text-sm">
              <div className="px-4 py-2.5 bg-[#e9ecef] border-b border-[#dee2e6] font-semibold text-[#212529] flex items-center justify-between">
                <span>Homelab Status</span>
                <span className="inline-block px-2 py-0.5 text-xs font-semibold rounded bg-[#198754] text-white">
                  Online
                </span>
              </div>
              <ul className="divide-y divide-[#dee2e6] bg-white">
                <li className="px-4 py-2 flex items-center justify-between">
                  <span className="text-[#6c757d]">CPU Usage</span>
                  <span className="font-mono font-medium text-[#212529]">{stats.cpu_usage}%</span>
                </li>
                <li className="px-4 py-2 flex items-center justify-between">
                  <span className="text-[#6c757d]">RAM Usage</span>
                  <span className="font-mono font-medium text-[#212529]">{stats.ram_usage}%</span>
                </li>
                <li className="px-4 py-2 flex items-center justify-between">
                  <span className="text-[#6c757d]">Host OS</span>
                  <span className="font-mono font-medium text-[#212529]">{stats.os}</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Projects Grid */}
        <section id="projects" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#dee2e6]">
            <div>
              <h2 className="text-2xl font-semibold text-[#212529]">
                Applications &amp; Projects
              </h2>
              <p className="text-sm text-[#6c757d]">
                Stored in the database and managed from <code className="text-[#d63384] bg-[#f8f9fa] px-1 rounded">/admin</code>.
              </p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold bg-[#6c757d] text-white self-start sm:self-center">
              {projects.length} Active Projects
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {projects.map((project: any) => {
              const isInternal = project.project_url && project.project_url.startsWith('/');
              const href = project.project_url || '#';

              return (
                <div
                  key={project.id}
                  className="bg-white border border-[#dee2e6] rounded-md shadow-xs flex flex-col justify-between overflow-hidden"
                >
                  <div>
                    <div className="px-4 py-2.5 bg-[#f8f9fa] border-b border-[#dee2e6] flex items-center justify-between text-xs">
                      <span className="font-medium text-[#495057]">
                        {isInternal ? 'Homelab Application' : 'External Project'}
                      </span>
                      <span className="font-mono text-[#6c757d]">#{project.id}</span>
                    </div>

                    <div className="p-4 space-y-2">
                      <h3 className="text-lg font-semibold text-[#212529]">
                        {project.title}
                      </h3>
                      <p className="text-sm text-[#495057] leading-relaxed whitespace-pre-wrap">
                        {project.description}
                      </p>
                    </div>
                  </div>

                  <div className="px-4 py-3 bg-[#f8f9fa] border-t border-[#dee2e6] flex justify-end">
                    <a
                      href={href}
                      target={isInternal ? '_self' : '_blank'}
                      rel={isInternal ? undefined : 'noopener noreferrer'}
                      className="px-3.5 py-1.5 text-sm font-medium bg-[#0d6efd] hover:bg-[#0b5ed7] text-white rounded transition-colors"
                    >
                      Open Application &rarr;
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Bootstrap-style Footer */}
      <footer className="bg-white border-t border-[#dee2e6] mt-12">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-[#6c757d]">
          <div className="flex flex-wrap justify-center sm:justify-start items-center gap-x-4 gap-y-1">
            <a href="/accounting" className="hover:text-[#0d6efd] hover:underline">Accounting</a>
            <a href="/invoice" className="hover:text-[#0d6efd] hover:underline">Invoicing</a>
            <a href="/migration" className="hover:text-[#0d6efd] hover:underline">DB Migrator</a>
            <a href="/finance" className="hover:text-[#0d6efd] hover:underline">Finance</a>
            <a href="/conveyancing" className="hover:text-[#0d6efd] hover:underline">Conveyancing</a>
            <a href="/construction" className="hover:text-[#0d6efd] hover:underline">Construction</a>
            <a href="/resume" className="hover:text-[#0d6efd] hover:underline">Resume</a>
            <a href="/monitor" className="hover:text-[#0d6efd] hover:underline">Monitor</a>
            <a href="/admin" className="font-medium text-[#212529] hover:text-[#0d6efd] hover:underline">Admin</a>
          </div>
          <p className="text-xs text-[#6c757d]">
            Deployed via Docker &middot; Raspberry Pi ARM64
          </p>
        </div>
      </footer>
    </div>
  );
}
