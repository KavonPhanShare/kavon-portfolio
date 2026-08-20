export default async function Home() {
  // 1. Fetch Projects
  let projects: any[] = [];
  try {
    const projectRes = await fetch('http://kavon-api:8100/api/projects/', { 
      cache: 'no-store',
      headers: {
        'ngrok-skip-browser-warning': 'true'
      }
    });
    projects = await projectRes.json();
  } catch (e) {
    console.error("Projects API not reachable");
  }

  // 2. Fetch Real System Stats from your new endpoint
  // Wrap in try/catch in case psutil isn't ready yet
  let stats = { cpu_usage: 0, ram_usage: 0, os: 'Linux' };
  try {
    const statusRes = await fetch('http://kavon-api:8100/api/system-status', { cache: 'no-store' });
    stats = await statusRes.json();
  } catch (e) {
    console.error("Status API not reachable");
  }

  return (
    <main className="min-h-screen px-6 py-12 md:px-24">
      
      {/* --- SYSTEM STATUS BAR (Now inside the return!) --- */}
      <div className="flex justify-center mb-16">
        <div className="inline-flex items-center gap-6 px-6 py-2 bg-slate-900/80 border border-slate-700 rounded-full backdrop-blur-md shadow-2xl">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500"></span>
            <span className="text-xs font-mono text-emerald-400 uppercase tracking-widest">Server Online</span>
          </div>
          
          <div className="h-4 w-px bg-slate-700"></div>
          
          <div className="text-xs font-mono text-slate-400">
            CPU: <span className="text-blue-400">{stats.cpu_usage}%</span>
          </div>
          <div className="text-xs font-mono text-slate-400">
            RAM: <span className="text-purple-400">{stats.ram_usage}%</span>
          </div>
          <div className="text-xs font-mono text-slate-200 font-bold">
            {stats.os.toUpperCase()}
          </div>
        </div>
      </div>

      {/* --- HERO SECTION --- */}
      <section className="max-w-4xl mb-20 mt-10">
        <h1 className="text-6xl font-black tracking-tighter text-white mb-4">
          KAVON <span className="text-blue-500 font-outline">CAMPBELL</span>
        </h1>
        <p className="text-xl text-slate-400 max-w-2xl leading-relaxed">
          Full-stack developer building robust applications on 
          <span className="text-blue-400 font-mono"> Raspberry Pi</span> homelab environments.
        </p>
      </section>

      {/* --- PROJECTS SECTION --- */}
      <section>
        <div className="flex justify-between items-end mb-10">
          <h2 className="text-2xl font-bold text-white uppercase tracking-widest">Selected Works</h2>
          <span className="text-slate-500 text-sm font-mono">{projects.length} PROJECTS</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {projects.map((project: any) => (
            <div 
              key={project.id} 
              className="group bg-slate-800/40 border border-slate-700/50 rounded-3xl overflow-hidden backdrop-blur-sm hover:border-blue-500/50 transition-all duration-500 hover:-translate-y-3"
            >
              <div className="h-64 w-full bg-slate-900 relative overflow-hidden">
                {project.image_url ? (
                  <img 
                    // Remove the '/api' prefix here because it's already stored in the DB string
                    src={`https://conchological-nontypographical-racheal.ngrok-free.dev${project.image_url}`} 
                    alt={project.title}
                    className="...your classes"
                  />
                ) : (
                  <div className="flex items-center justify-center h-full text-slate-700 font-bold uppercase italic">
                    No Image
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-transparent to-transparent opacity-60"></div>
              </div>

              <div className="p-8">
                <h3 className="text-2xl font-bold text-white group-hover:text-blue-400 transition-colors">
                  {project.title}
                </h3>
                <p className="text-slate-400 mt-3 leading-relaxed text-sm whitespace-pre-wrap">
                  {project.description}
                </p>
                {/* --- NEW LINK SECTION --- */}
                <div className="mt-6 pt-6 border-t border-slate-700/50">
                  <a 
                    href={project.project_url || '#'} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-blue-400 font-mono text-xs tracking-widest uppercase group/link hover:text-white transition-colors"
                  >
                    Explore Project 
                    <span className="transform transition-transform group-hover/link:translate-x-1">→</span>
                  </a>
                </div>
                      </div>
            </div>
          ))}
        </div>
      </section>

      <footer className="mt-32 pb-10 text-center border-t border-slate-800 pt-10">
        <p className="text-slate-500 text-xs tracking-widest uppercase">
          Deployed via Docker • Running on Pi ARM64
        </p>
      </footer>
    </main>
  );
}