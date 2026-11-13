import { Link } from 'react-router-dom';
import {
  ArrowRight, BarChart3, Boxes, ClipboardCheck, Factory, Menu, PackageCheck,
  ShieldCheck, Sparkles, Warehouse, X,
} from 'lucide-react';
import { useState } from 'react';

const workflow = ['Inventory Management', 'Order Creation', 'Order Assignment', 'Picker Workflow', 'Gate Verification', 'Order Completion', 'Inventory Ledger & Reports'];
const features = [
  ['Product Master & SKU Management', 'Keep every article, variant, barcode and rack location organized.', Boxes],
  ['Live Inventory Tracking', 'See reserved, available and picked stock without spreadsheet drift.', BarChart3],
  ['Automated Picking', 'Move orders through the warehouse with clear, accountable pick progress.', PackageCheck],
  ['Smart Gate Verification', 'Scan articles in any order and finish verification without extra clicks.', ClipboardCheck],
  ['Warehouse Management', 'Connect stock-in, racks, movements and fulfillment in one workspace.', Warehouse],
  ['Role-Based Access Control', 'Give each team member the right tools for their role and responsibility.', ShieldCheck],
];

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <div className="min-h-screen overflow-hidden bg-base text-text-primary">
      <header className="fixed inset-x-0 top-0 z-30 border-b border-border/60 bg-base/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 lg:px-8">
          <Link to="/" className="flex items-center gap-2 font-bold tracking-tight">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-black"><Warehouse size={19} /></span>
            <span>Thread <span className="text-accent">ERP</span></span>
          </Link>
          <nav className={`${menuOpen ? 'absolute left-4 right-4 top-16 flex' : 'hidden'} flex-col gap-4 rounded-2xl border border-border bg-card p-5 md:static md:flex md:flex-row md:items-center md:border-0 md:bg-transparent md:p-0`}>
            <a href="#workflow" onClick={() => setMenuOpen(false)} className="text-sm text-text-secondary hover:text-text-primary">Our Workflow</a>
            <a href="#features" onClick={() => setMenuOpen(false)} className="text-sm text-text-secondary hover:text-text-primary">Features</a>
            <a href="#about" onClick={() => setMenuOpen(false)} className="text-sm text-text-secondary hover:text-text-primary">About</a>
            <Link to="/login" className="btn-primary justify-center">Access ERP <ArrowRight size={14} /></Link>
          </nav>
          <button className="btn-ghost p-2 md:hidden" onClick={() => setMenuOpen((open) => !open)} aria-label="Toggle navigation">
            {menuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      <main>
        <section className="relative isolate px-5 pb-24 pt-40 lg:px-8 lg:pb-32">
          <div className="absolute inset-0 -z-10 opacity-40" style={{ backgroundImage: 'linear-gradient(rgba(37,40,64,.35) 1px, transparent 1px), linear-gradient(90deg, rgba(37,40,64,.35) 1px, transparent 1px)', backgroundSize: '48px 48px' }} />
          <div className="mx-auto grid max-w-7xl items-center gap-14 lg:grid-cols-[1.05fr_.95fr]">
            <div>
              <p className="mb-5 flex items-center gap-2 text-xs font-bold uppercase tracking-[.25em] text-accent"><Sparkles size={14} /> Garment operations, connected</p>
              <h1 className="max-w-3xl text-5xl font-black leading-[1.04] tracking-tight sm:text-6xl lg:text-7xl">From Nature to Fabric.<br /><span className="text-accent">From Fabric to Intelligence.</span></h1>
              <p className="mt-7 max-w-xl text-lg leading-8 text-text-secondary">Thread ERP connects your entire garment warehouse operation — from inventory and order management to picking and gate verification — in one intelligent system.</p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link to="/login" className="btn-primary px-6 py-3">Access ERP <ArrowRight size={16} /></Link>
                <a href="#features" className="btn-secondary px-6 py-3">Explore Features</a>
              </div>
            </div>
            <div className="relative mx-auto flex aspect-square w-full max-w-[30rem] items-center justify-center">
              <div className="absolute inset-8 rounded-full border border-accent/20 shadow-[0_0_100px_rgba(245,158,11,.12)]" />
              <div className="absolute inset-20 rounded-full border border-accent/10" />
              <div className="relative text-center">
                <div className="mx-auto mb-4 flex h-28 w-28 items-center justify-center rounded-[2rem] border border-accent/40 bg-accent/10 text-7xl shadow-[0_0_60px_rgba(245,158,11,.18)]">🌳</div>
                <p className="text-xs font-bold uppercase tracking-[.3em] text-accent">Tree → Fiber → Yarn</p>
                <p className="mt-2 text-sm text-text-secondary">Fabric → Garment → Warehouse</p>
              </div>
              {['ROOTS', 'YARN', 'FABRIC', 'ERP'].map((label, index) => (
                <span key={label} className={`absolute rounded-full border border-border bg-card px-3 py-1 text-[10px] font-bold tracking-widest text-text-secondary ${['left-0 top-1/2', 'right-2 top-20', 'bottom-14 right-4', 'bottom-2 left-1/2'][index]}`}>{label}</span>
              ))}
            </div>
          </div>
        </section>

        <section id="workflow" className="border-y border-border bg-card/40 px-5 py-20 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <p className="text-xs font-bold uppercase tracking-[.25em] text-accent">One connected flow</p>
            <h2 className="mt-3 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">Every handoff visible. Every movement accountable.</h2>
            <div className="mt-12 grid gap-3 md:grid-cols-4 lg:grid-cols-7">
              {workflow.map((step, index) => <div key={step} className="relative rounded-2xl border border-border bg-card p-4"><span className="mono text-accent">0{index + 1}</span><p className="mt-8 text-sm font-semibold leading-5">{step}</p>{index < workflow.length - 1 && <ArrowRight className="absolute -right-3 top-1/2 z-10 hidden text-accent md:block" size={16} />}</div>)}
            </div>
          </div>
        </section>

        <section id="features" className="px-5 py-20 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <p className="text-xs font-bold uppercase tracking-[.25em] text-accent">Built for the floor</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">The operating system for your garment warehouse.</h2>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(([title, description, Icon]) => <article key={title} className="group rounded-2xl border border-border bg-card p-6 transition hover:-translate-y-1 hover:border-accent/50"><Icon className="text-accent" size={23} /><h3 className="mt-6 font-bold">{title}</h3><p className="mt-2 text-sm leading-6 text-text-secondary">{description}</p></article>)}
            </div>
          </div>
        </section>

        <section id="about" className="px-5 pb-24 lg:px-8">
          <div className="mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 rounded-3xl border border-accent/20 bg-accent/5 p-8 sm:p-12 md:flex-row md:items-center">
            <div><p className="text-xs font-bold uppercase tracking-[.25em] text-accent">Thread ERP</p><h2 className="mt-3 max-w-2xl text-3xl font-bold">Turn the complexity of movement into a clear, confident operation.</h2></div>
            <Link to="/login" className="btn-primary shrink-0 px-6 py-3">Enter your workspace <ArrowRight size={16} /></Link>
          </div>
        </section>
      </main>
      <footer className="border-t border-border px-5 py-7 text-center text-xs text-text-muted">© {new Date().getFullYear()} Thread ERP · Garment Warehouse Intelligence</footer>
    </div>
  );
}
