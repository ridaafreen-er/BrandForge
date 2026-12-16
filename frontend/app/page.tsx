"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";

const API = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
const PLATS = ["instagram", "reels", "linkedin", "x", "blog", "audio"];
const LABEL: any = { instagram: "Instagram", reels: "Reels", linkedin: "LinkedIn", x: "X", blog: "Blog", audio: "Audio ad", wordpress: "WordPress.com" };
const KIND: any = { instagram: "Carousel post", reels: "Short video script", linkedin: "Professional post", x: "Short post", blog: "Long-form article", audio: "Spoken ad script" };
const DEMO = { brand_name: "Brew & Bloom", product: "Cold brew coffee", audience: "College students", industry: "Cafe / Beverage", goal: "Launch our cold brew", campaign: "Cold Brew Launch",
  tone: "Playful, youthful, energetic", description: "A local cafe serving fresh, affordable coffee to busy students.", key_message: "Affordable cold brew for busy students.", avoid: "cheap", colors: "", website: "", platforms: PLATS };
const EMPTY = { brand_name: "", product: "", audience: "", industry: "", goal: "", campaign: "", tone: "", description: "", key_message: "", avoid: "", colors: "", website: "", logo: "", product_image: "", platforms: PLATS };
const briefEmpty = (f: any) => Object.entries(f).every(([k, v]) => k === "platforms" || !String(v ?? "").trim());
const SAMPLE_COLORS = ["#2E5E4E", "#F4B860", "#F7E9D7", "#D9534F"];
const STEPS = [{ id: "brief", label: "Brief" }, { id: "kit", label: "Brand kit" }, { id: "plan", label: "Strategy" }, { id: "content", label: "Content" }, { id: "publish", label: "Publish" }];
const BRIEF_STEPS = [
  { t: "Brand", d: "Who you are", req: ["brand_name", "industry", "description"] },
  { t: "Campaign", d: "What this push is for", req: ["product", "goal", "audience"] },
  { t: "Voice and channels", d: "How it sounds, where it runs", req: ["tone"] },
];
const stepOf = (view: string) => (view === "gen" || view === "board" ? "content" : view);

async function api(path: string, method = "GET", body?: any) {
  const r = await fetch(API + path, { method, credentials: "include", headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) { let m = r.statusText; try { m = (await r.json()).detail || m; } catch {} throw new Error(m); }
  return r;
}
const J = async (p: string, m = "GET", b?: any) => (await api(p, m, b)).json();
const fileToData = (f: File) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });
const onColor = (hex: string) => {
  const h = (hex || "").replace("#", ""); if (h.length < 6) return "#17171F";
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#17171F" : "#FFFFFF";
};
const hexes = (s: string) => (s || "").split(",").map((x) => x.trim()).filter((x) => /^#?[0-9a-f]{6}$/i.test(x)).map((x) => (x.startsWith("#") ? x : "#" + x));
const ago = (iso: string) => {
  if (!iso) return ""; const s = (Date.now() - new Date(iso.endsWith("Z") ? iso : iso + "Z").getTime()) / 1000;
  if (s < 60) return "just now"; if (s < 3600) return `${Math.floor(s / 60)} min ago`; if (s < 86400) return `${Math.floor(s / 3600)} h ago`; return `${Math.floor(s / 86400)} d ago`;
};

/* ---------- icons ---------- */
const I = ({ d, className = "h-[18px] w-[18px]" }: any) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>{d}</svg>;
const Icons: any = {
  dash: <I d={<><rect x="3" y="3" width="7" height="9" rx="1.5" /><rect x="14" y="3" width="7" height="5" rx="1.5" /><rect x="14" y="12" width="7" height="9" rx="1.5" /><rect x="3" y="16" width="7" height="5" rx="1.5" /></>} />,
  plug: <I d={<><path d="M9 7V3M15 7V3M6 7h12v4a6 6 0 0 1-12 0V7zM12 17v4" /></>} />,
  clock: <I d={<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>} />,
  help: <I d={<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17h.01" /></>} />,
  plus: <I d={<path d="M12 5v14M5 12h14" />} />,
  sun: <I d={<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>} />,
  moon: <I d={<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />} />,
  menu: <I d={<path d="M4 7h16M4 12h16M4 17h16" />} />,
  out: <I d={<><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3" /></>} />,
  check: <I className="h-3.5 w-3.5" d={<path d="M5 12l5 5L20 7" />} />,
  lock: <I className="h-3.5 w-3.5" d={<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></>} />,
};

function Score({ s }: { s: number }) {
  const good = s >= 8;
  return <span title="Brand fit score from the critic agent" className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${good ? "bg-ok/10 text-ok" : "bg-bad/10 text-bad"}`}>
    <span className={`h-1.5 w-1.5 rounded-full ${good ? "bg-ok" : "bg-bad"}`} />{s.toFixed(1)} {good ? "on brand" : "needs work"}
  </span>;
}

function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.classList.contains("dark")); }, []);
  const toggle = () => { const n = !dark; setDark(n); document.documentElement.classList.toggle("dark", n); try { localStorage.setItem("bf-theme", n ? "dark" : "light"); } catch {} };
  return { dark, toggle };
}

export default function App() {
  const theme = useTheme();
  const [view, setView] = useState("home");
  const [form, setForm] = useState<any>({ ...EMPTY });
  const [briefStep, setBriefStep] = useState(0);
  const [brand, setBrand] = useState<any>(null);
  const [cam, setCam] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [sys, setSys] = useState<any>(null);
  const [edit, setEdit] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [linkedinOrganizations, setLinkedinOrganizations] = useState<any[]>([]);
  const [wordpressSites, setWordpressSites] = useState<any[]>([]);
  const [linkedinTarget, setLinkedinTarget] = useState("member");
  const [selectedLinkedinOrganization, setSelectedLinkedinOrganization] = useState("");
  const [selectedWordpressSite, setSelectedWordpressSite] = useState("");
  const [user, setUser] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const [voiceTake, setVoiceTake] = useState(0); // a new take reuses the same URL, so this makes the player reload it
  const poll = useRef<any>(null);

  useEffect(() => { J("/api/status").then(setSys).catch(() => setErr(`Can't reach the BrandForge server at ${API}. Start the backend (see README), then reload.`)); }, []);
  useEffect(() => { J("/api/auth/me").then(x=>setUser(x.user)).catch(()=>{}).finally(()=>setAuthReady(true)); }, []);
  useEffect(() => { if(user) J("/api/accounts").then((x) => setAccounts(x.accounts)).catch((e:any) => setErr(e.message)); }, [user]);
  useEffect(() => {
    if (!user || view !== "home") return;
    J("/api/campaigns").then(setCampaigns).catch(() => {});
    J("/api/publishing/history").then(setHistory).catch(() => {});
  }, [user, view]);
  useEffect(() => {
    if (!user) return;
    const linked = accounts.find((a:any) => a.platform === "linkedin")?.connected;
    const wordpress = accounts.find((a:any) => a.platform === "wordpress")?.connected;
    if (linked) J("/api/accounts/linkedin/organizations").then((x:any) => {
      setLinkedinOrganizations(x.organizations);
      setSelectedLinkedinOrganization((current:string) => x.organizations.some((org:any) => org.id === current) ? current : x.organizations[0]?.id || "");
    }).catch((e:any) => setErr(e.message));
    else setLinkedinOrganizations([]);
    if (wordpress) J("/api/accounts/wordpress/sites").then((x:any) => {
      setWordpressSites(x.sites);
      setSelectedWordpressSite((current:string) => x.sites.some((site:any) => site.id === current) ? current : x.sites[0]?.id || "");
    }).catch((e:any) => setErr(e.message));
    else setWordpressSites([]);
  }, [accounts,user]);
  useEffect(()=>{
    const status=new URLSearchParams(window.location.search).get("oauth");
    if(!status)return;
    const provider=status.startsWith("linkedin_")?"LinkedIn":"WordPress.com";
    if(status.endsWith("_connected")){
      setView("accounts");
      J("/api/accounts").then((x:any)=>setAccounts(x.accounts)).catch((e:any)=>setErr(e.message));
    }else if(status==="wordpress_no_site")setErr("WordPress.com approved the login but didn't say which site to use. Make sure your WordPress.com account has a site, then connect again and choose it on the approval screen.");
    else setErr(`${provider} connection failed. Check the developer app callback URL, permissions, and backend settings, then review the backend logs.`);
    window.history.replaceState({},"",window.location.pathname);
  },[]);
  useEffect(() => { window.scrollTo({ top: 0 }); setNavOpen(false); }, [view]);
  useEffect(() => () => clearInterval(poll.current), []);
  const run = async (label: string, fn: () => Promise<void>) => { setBusy(label); setErr(""); try { await fn(); } catch (e: any) { setErr(e.message || "Something went wrong"); } setBusy(""); };

  const startPoll = (cid: string) => {
    clearInterval(poll.current);
    poll.current = setInterval(async () => { try { const c = await J(`/api/campaign/${cid}`); setCam((p: any) => ({ ...p, ...c })); if (c.status === "ready") { clearInterval(poll.current); setTimeout(() => setView((v) => v === "gen" ? "board" : v), 900); } } catch {} }, 1000);
  };
  const analyze = (f = form) => run("Building your brand kit…", async () => { setBrand(await J("/api/brand/analyze", "POST", f)); setView("kit"); });
  const startDemo = () => { clearInterval(poll.current); setForm(DEMO); setBrand(null); setCam(null); setBriefStep(2); setView("brief"); analyze(DEMO); };
  const newCampaign = () => { clearInterval(poll.current); setBrand(null); setCam(null); setForm({ ...EMPTY }); setBriefStep(0); setView("brief"); };
  const approve = () => run("Planning your campaign…", async () => { await J(`/api/brand/${brand.id}/approve`, "POST"); setCam(await J("/api/campaign/create", "POST", { brand_id: brand.id })); setView("plan"); });
  const generate = () => { if (assets.length && !window.confirm("Write the whole campaign again? This replaces the current pieces, including your edits and approvals.")) return; run("Starting the writers…", async () => { await J("/api/campaign/generate", "POST", { brand_id: cam.id }); setCam(await J(`/api/campaign/${cam.id}`)); setView("gen"); startPoll(cam.id); }); };
  const openCampaign = (c: any) => run("Opening campaign…", async () => {
    clearInterval(poll.current);
    const [full, brands] = await Promise.all([J(`/api/campaign/${c.id}`), J("/api/brands")]);
    const b = brands.find((x: any) => x.id === full.brand_id) || null;
    setBrand(b); if (b) setForm(b.brief); setCam(full);
    if (full.status === "generating") { setView("gen"); startPoll(full.id); } else setView(full.assets?.length ? "board" : "plan");
  });
  const refresh = async () => setCam(await J(`/api/campaign/${cam.id}`));
  const assets: any[] = (cam?.assets || []).slice().sort((a: any, b: any) => PLATS.indexOf(a.platform) - PLATS.indexOf(b.platform));
  const readyN = assets.filter((a) => a.status === "ready").length;
  const approvedN = assets.filter((a) => a.approved).length;

  const regen = (a: any) => run(`Rewriting ${LABEL[a.platform]}…`, async () => { const n = await J(`/api/assets/${a.id}/regenerate`, "POST", {}); await refresh(); if (edit?.id === a.id) setEdit(n); });
  const approveAsset = (a: any) => run("Approving…", async () => { await J(`/api/assets/${a.id}/approve`, "POST"); await refresh(); });
  const generateImages = (a: any) => run("Generating carousel images…", async () => {
    const result = await J(`/api/assets/${a.id}/images`, "POST");
    await refresh();
    if (result.errors?.length) setErr(`${result.generated} images generated. ${result.errors.join("; ")}`);
  });
  const generateVoiceover = (a: any) => run("Generating voiceover…", async () => {
    const r = await J(`/api/assets/${a.id}/voiceover`, "POST");
    if (!r.ok) throw new Error(r.message);
    setVoiceTake(Date.now()); await refresh();
  });
  const downloadVoiceover = (a: any) => run("Downloading voiceover…", async () => {
    const r = await api(a.audio); const u = URL.createObjectURL(await r.blob());
    const l = document.createElement("a"); l.href = u; l.download = `${cam.ctx.brandName}-audio-ad.wav`; l.click(); URL.revokeObjectURL(u);
  });
  const generateReelVideo = (a:any,audioAssetId="",mode="storyboard") => {
    if(mode==="ai"&&!window.confirm("Generate an AI video with Gemini? This is billed to your Gemini API key (about $0.07 per second of 720p video) and can take a few minutes."))return;
    run(mode==="ai"?"Generating AI video. This can take a few minutes…":"Rendering your Reel video…", async()=>{await J(`/api/assets/${a.id}/video`,"POST",{audio_asset_id:audioAssetId||null,mode});await refresh();});
  };
  const report = () => assets.map((a) => `=== ${LABEL[a.platform]} (${a.critic?.overall}/10) ===\n${a.text}`).join("\n\n");
  const doExport = () => run("Building export…", async () => {
    const r = await api(`/api/export/${cam.id}`, "POST"); const u = URL.createObjectURL(await r.blob());
    const l = document.createElement("a"); l.href = u; l.download = `brandforge-${cam.id}.zip`; l.click(); URL.revokeObjectURL(u);
  });
  const openHistory = () => run("Loading history…", async () => { setHistory(await J("/api/publishing/history")); setView("history"); });
  const simulate = (a: any, platform: string) => run("Creating preview…", async () => { await J(`/api/publish/${a.id}`, "POST", { platform }); setHistory(await J("/api/publishing/history")); setView("history"); });
  const publishLinkedin = (a:any) => {
    const target_type=linkedinTarget;
    const target_id=target_type==="organization"?selectedLinkedinOrganization:undefined;
    if(target_type==="organization"&&!target_id){setErr("Select a LinkedIn organization page first.");return}
    if(!window.confirm(`Publish this approved post to your LinkedIn ${target_type==="member"?"profile":"organization page"}?`))return;
    run("Publishing to LinkedIn…",async()=>{await J(`/api/publishing/linkedin/${a.id}`,"POST",{text:a.text,target_type,target_id});setHistory(await J("/api/publishing/history"));setView("history")});
  };
  const publishWordpress = (a:any) => {
    if(!selectedWordpressSite){setErr("Select a WordPress.com site first.");return}
    if(!window.confirm("Publish this approved content to the selected WordPress.com site?"))return;
    run("Publishing to WordPress.com…",async()=>{await J(`/api/publishing/wordpress/${a.id}`,"POST",{text:a.text,target_id:selectedWordpressSite,title:`${cam?.ctx?.brandName||"BrandForge"} — ${LABEL[a.platform]||"Post"}`});setHistory(await J("/api/publishing/history"));setView("history")});
  };
  const signOut = () => run("Signing out…", async () => { clearInterval(poll.current); await J("/api/auth/logout", "POST", {}); setUser(null); setBrand(null); setCam(null); setView("home"); });

  const maxStep = assets.length ? 4 : cam ? 2 : brand ? 1 : 0;
  const stepDone = [!!brand, !!cam, assets.length > 0, assets.length > 0 && approvedN === assets.length, false];
  const goStep = (id: string) => {
    if (id === "brief" && brand) { setForm(brand.brief); setBriefStep(0); }
    if (id === "content") setView(cam?.status === "generating" ? "gen" : "board"); else setView(id);
  };
  const connected = (p: string) => accounts.find((x: any) => x.platform === p)?.connected;
  const palette: string[] = brand?.kit?.colors || cam?.ctx?.colors || [];
  const inFlow = STEPS.some((s) => s.id === stepOf(view));
  const flowName = cam?.plan?.name || brand?.kit?.brandName || form.brand_name || "New campaign";
  const crumb = view === "home" ? ["Dashboard"] : view === "accounts" ? ["Accounts"] : view === "history" ? ["History"] : view === "guide" ? ["How it works"] : [flowName, STEPS.find((s) => s.id === stepOf(view))?.label];

  if (!authReady) return <main className="grid min-h-screen place-items-center"><Logo /></main>;
  if (!user) return <main><AuthPanel onSuccess={setUser} theme={theme} /></main>;

  const NavItem = ({ id, label, icon, onClick }: any) => {
    const on = view === id;
    return <button onClick={onClick} aria-current={on ? "page" : undefined} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${on ? "bg-card text-ink shadow-sm ring-1 ring-rule" : "text-mute hover:bg-card/60 hover:text-ink"}`}>{icon}{label}</button>;
  };

  const sidebar = <div className="flex h-full flex-col gap-6 p-4">
    <div className="flex items-center justify-between px-2 pt-1"><button onClick={() => setView("home")} aria-label="Dashboard"><Logo /></button><button className="btn-text lg:hidden" onClick={() => setNavOpen(false)} aria-label="Close menu">✕</button></div>
    <button className="btn-primary w-full" onClick={newCampaign}>{Icons.plus}New campaign</button>
    <nav className="space-y-1" aria-label="Workspace">
      <NavItem id="home" label="Dashboard" icon={Icons.dash} onClick={() => setView("home")} />
      <NavItem id="accounts" label="Accounts" icon={Icons.plug} onClick={() => setView("accounts")} />
      <NavItem id="history" label="History" icon={Icons.clock} onClick={openHistory} />
      <NavItem id="guide" label="How it works" icon={Icons.help} onClick={() => setView("guide")} />
    </nav>
    {(brand || inFlow) && <div>
      <div className="mb-2 flex items-center gap-2 px-3">
        <span className="flex h-3 w-6 overflow-hidden rounded-sm" aria-hidden>{(palette.length ? palette : ["#999"]).slice(0, 4).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</span>
        <span className="truncate text-xs font-semibold text-mute">{flowName}</span>
      </div>
      <ol className="space-y-0.5" aria-label="Campaign steps">{STEPS.map((s, i) => {
        const cur = stepOf(view) === s.id, open = i <= maxStep, done = stepDone[i];
        return <li key={s.id}><button disabled={!open} onClick={() => goStep(s.id)} aria-current={cur ? "step" : undefined} className={`group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors disabled:cursor-not-allowed ${cur ? "bg-ultra-soft font-semibold text-ultra" : open ? "text-ink hover:bg-card/60" : "text-mute/50"}`}>
          <span className={`grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold ${cur ? "bg-ultra text-white" : done ? "bg-ok text-white" : open ? "border border-rule bg-card" : "bg-rule/50"}`}>{done && !cur ? Icons.check : !open ? Icons.lock : i + 1}</span>{s.label}
          {s.id === "content" && assets.length > 0 && <span className="ml-auto text-xs font-normal text-mute">{approvedN}/{assets.length}</span>}
        </button></li>;
      })}</ol>
    </div>}
    <div className="mt-auto space-y-3">
      <div className="flex rounded-lg border border-rule bg-card p-1" role="group" aria-label="Theme">
        {[[false, "Light", Icons.sun], [true, "Dark", Icons.moon]].map(([d, l, ic]: any) => <button key={l} aria-pressed={theme.dark === d} onClick={() => theme.dark !== d && theme.toggle()} className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${theme.dark === d ? "bg-ink text-paper" : "text-mute hover:text-ink"}`}>{ic}{l}</button>)}
      </div>
      <div className="flex items-center gap-3 rounded-lg px-2 py-1.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-ultra text-sm font-bold uppercase text-white">{user.email?.[0]}</span>
        <span className="min-w-0 flex-1 truncate text-sm">{user.email}</span>
        <button className="text-mute hover:text-ink" onClick={signOut} aria-label="Sign out" title="Sign out">{Icons.out}</button>
      </div>
    </div>
  </div>;

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-rule bg-side lg:block">{sidebar}</aside>
      {navOpen && <div className="fixed inset-0 z-50 lg:hidden"><div className="absolute inset-0 bg-black/40" onClick={() => setNavOpen(false)} /><aside className="absolute inset-y-0 left-0 w-72 bg-side shadow-2xl">{sidebar}</aside></div>}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-30 border-b border-rule bg-paper/85 backdrop-blur">
          <div className="flex h-14 items-center gap-3 px-5 lg:px-8">
            <button className="btn-text -ml-2 lg:hidden" onClick={() => setNavOpen(true)} aria-label="Open menu">{Icons.menu}</button>
            <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">{crumb.map((c, i) => <span key={i} className={`truncate ${i === crumb.length - 1 ? "font-semibold" : "text-mute"}`}>{i > 0 && <span className="mr-2 text-mute/60">/</span>}{c}</span>)}</nav>
            <div className="ml-auto flex items-center gap-2">
              {sys?.engine === "demo" && <span title="No AI provider key is set on the backend, so content comes from templates." className="rounded-full bg-mark px-2.5 py-1 text-xs font-semibold text-mark-ink">Demo engine</span>}
              <button className="btn-text lg:hidden" onClick={theme.toggle} aria-label="Toggle dark mode">{theme.dark ? Icons.sun : Icons.moon}</button>
            </div>
          </div>
          {inFlow && palette.length > 0 && <div className="flex h-1" aria-hidden>{palette.map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</div>}
        </header>

        <main className="px-5 pb-32 pt-8 lg:px-8">
          {err && <div role="alert" className="mx-auto mb-6 flex max-w-6xl items-start justify-between gap-4 rounded-xl border border-bad/30 bg-bad/5 px-4 py-3 text-sm text-bad"><span>{err}</span><button className="font-semibold" onClick={() => setErr("")}>Dismiss</button></div>}
          {busy && <div role="status" className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 overflow-hidden rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-paper shadow-lg lg:ml-32"><span className="relative z-10">{busy}</span><span className="absolute inset-y-0 left-0 w-1/3 animate-sweep bg-paper/15" /></div>}

          {view === "home" && <Dashboard user={user} campaigns={campaigns} history={history} accounts={accounts} cam={cam} brand={brand} onNew={newCampaign} onDemo={startDemo} onOpen={openCampaign} onResume={() => goStep(STEPS[Math.min(maxStep, 3)].id)} onAccounts={() => setView("accounts")} onHistory={openHistory} onGuide={() => setView("guide")} />}

          {view === "brief" && <Page title={brand ? "Edit your brief" : "New campaign brief"} lead="Three short steps. Everything the campaign writes comes from this.">
            <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
              <div className="panel overflow-hidden">
                <ol className="grid grid-cols-3 border-b border-rule" aria-label="Brief steps">{BRIEF_STEPS.map((s, i) => {
                  const cur = briefStep === i, done = i < briefStep;
                  return <li key={s.t}><button type="button" onClick={() => i <= briefStep || brand ? setBriefStep(i) : null} aria-current={cur ? "step" : undefined} className={`relative flex w-full items-center gap-3 px-4 py-4 text-left transition-colors sm:px-6 ${cur ? "" : "text-mute hover:text-ink"}`}>
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${cur ? "bg-ultra text-white" : done ? "bg-ok text-white" : "border border-rule"}`}>{done ? Icons.check : i + 1}</span>
                    <span className="hidden min-w-0 sm:block"><span className="block truncate text-sm font-semibold">{s.t}</span><span className="block truncate text-xs text-mute">{s.d}</span></span>
                    {cur && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-ultra" />}
                  </button></li>;
                })}</ol>
                <form id="brief" className="grid gap-5 p-6 sm:grid-cols-2 sm:p-8" onSubmit={(e) => {
                  e.preventDefault();
                  if (briefStep < 2) return setBriefStep(briefStep + 1);
                  if (!form.platforms.length) return;
                  brand ? run("Saving brief and rebuilding your brand kit…", async () => { const b = await J(`/api/brand/${brand.id}`, "PUT", form); setBrand(b); if (cam) await refresh(); setView("kit"); }) : analyze();
                }}>
                  {briefStep === 0 && <>
                    <Field k="brand_name" l="Brand name" req ph="Your brand name" form={form} setForm={setForm} />
                    <Field k="industry" l="Industry" req ph="The industry you work in" form={form} setForm={setForm} />
                    <div className="sm:col-span-2"><label className="lbl" htmlFor="description">Short description <Req /></label><textarea id="description" required rows={3} className="inp" placeholder="What you do, who it's for, and what makes you different" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></div>
                    <Field k="website" l="Website" ph="https://" form={form} setForm={setForm} />
                    <Field k="colors" l="Brand colors" ph="#RRGGBB, #RRGGBB" hint="Hex codes, comma separated. Leave empty and we'll suggest a palette." form={form} setForm={setForm} />
                    {["logo", "product_image"].map((k) => <div key={k}><span className="lbl">{k === "logo" ? "Logo" : "Product image"}</span>
                      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-rule px-3 py-2.5 text-sm text-mute hover:border-ink/40 focus-within:border-ultra">
                        {form[k] ? <img src={form[k]} alt="" className="h-8 w-8 rounded object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded bg-paper">{Icons.plus}</span>}
                        <span>{form[k] ? "Replace image" : "Upload (optional)"}</span>
                        <input type="file" accept="image/*" className="sr-only" onChange={async (e) => e.target.files?.[0] && setForm({ ...form, [k]: await fileToData(e.target.files[0]) })} />
                      </label></div>)}
                  </>}
                  {briefStep === 1 && <>
                    <Field k="campaign" l="Campaign name" ph="A short name for this campaign" form={form} setForm={setForm} />
                    <Field k="product" l="Product or service" req ph="What you're promoting" form={form} setForm={setForm} />
                    <Field k="goal" l="Goal" req ph="What you want this campaign to achieve" form={form} setForm={setForm} />
                    <Field k="audience" l="Audience" req ph="Who you want to reach" form={form} setForm={setForm} />
                    <div className="sm:col-span-2"><Field k="key_message" l="Key message" ph="The one thing people should remember" form={form} setForm={setForm} /></div>
                  </>}
                  {briefStep === 2 && <>
                    <Field k="tone" l="Tone" req ph="A few words, such as friendly, confident" form={form} setForm={setForm} />
                    <Field k="avoid" l="Words to avoid" ph="Words your brand never uses" hint="Comma separated." form={form} setForm={setForm} />
                    <fieldset className="sm:col-span-2"><legend className="lbl">Channels</legend>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{PLATS.map((p) => { const on = form.platforms.includes(p); return <button type="button" key={p} aria-pressed={on} onClick={() => setForm({ ...form, platforms: on ? form.platforms.filter((x: string) => x !== p) : [...form.platforms, p] })} className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors ${on ? "border-ultra bg-ultra-soft" : "border-rule hover:border-ink/40"}`}>
                        <span className={`mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded border ${on ? "border-ultra bg-ultra text-white" : "border-rule bg-card"}`}>{on && Icons.check}</span>
                        <span><span className="block text-sm font-semibold">{LABEL[p]}</span><span className="block text-xs text-mute">{KIND[p]}</span></span>
                      </button>; })}</div>
                      {!form.platforms.length && <p className="hint text-bad">Pick at least one channel.</p>}
                    </fieldset>
                  </>}
                </form>
              </div>
              <BriefPreview form={form} />
            </div>
            <ActionBar back={briefStep > 0 ? ["Back", () => setBriefStep(briefStep - 1)] : brand ? ["Back to brand kit", () => setView("kit")] : ["Dashboard", () => setView("home")]} note={`Step ${briefStep + 1} of 3`}>
              {!brand && briefStep === 0 && briefEmpty(form) && <button type="button" className="btn-text" onClick={() => setForm({ ...form, ...DEMO })}>Fill with sample brand</button>}
              <button form="brief" className="btn-primary" disabled={!!busy || (briefStep === 2 && !form.platforms.length)}>{briefStep < 2 ? "Next" : brand ? "Save changes" : "Build brand kit"}</button>
            </ActionBar>
          </Page>}

          {view === "kit" && brand && <Page title={brand.kit.brandName} lead={brand.kit.summary}>
            {brand.engine === "demo" && <Note>This kit was assembled from your brief by templates, not an AI model. Add an AI key to the backend for richer results.</Note>}
            {brand.kit.colors?.length > 0 && <div className="mb-8 flex h-40 overflow-hidden rounded-2xl border border-rule sm:h-52">
              {brand.kit.colors.map((c: string, i: number) => <div key={c + i} className="flex animate-rise flex-col justify-end p-4 transition-[flex] hover:flex-[1.6]" style={{ background: c, color: onColor(c), flex: i === 0 ? 2 : 1, animationDelay: `${i * 90}ms` }}><span className="text-xs font-semibold uppercase">{c}</span></div>)}
            </div>}
            <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
              <dl className="panel divide-y divide-rule px-6">
                {[["Positioning", brand.kit.positioning], ["Voice", brand.kit.tone], ["Personality", <div key="p" className="flex flex-wrap gap-1.5">{brand.kit.personality.map((p: string) => <span key={p} className="chip">{p}</span>)}</div>], ["Writing style", brand.kit.writingStyle], ["Audience", brand.kit.audience], ["Visual style", brand.kit.visualStyle], ["Main call to action", <b key="c">{brand.kit.CTA}</b>]].map(([k, v]: any) =>
                  <div key={k} className="grid gap-1 py-4 sm:grid-cols-[150px_1fr] sm:gap-6"><dt className="text-sm text-mute">{k}</dt><dd className="leading-relaxed">{v}</dd></div>)}
              </dl>
              <div className="space-y-6">
                <div className="panel p-6"><h2 className="mb-3 font-display text-sm font-semibold">Content pillars</h2><ul className="space-y-2">{brand.kit.contentPillars.map((p: string) => <li key={p} className="flex items-center gap-3 text-[15px]"><span className="h-1.5 w-1.5 rounded-full bg-ultra" />{p}</li>)}</ul></div>
                <div className="panel p-6"><h2 className="mb-3 font-display text-sm font-semibold">Words we use</h2><div className="flex flex-wrap gap-1.5">{brand.kit.vocabulary.map((w: string) => <span key={w} className="chip">{w}</span>)}</div>
                  <h2 className="mb-3 mt-6 font-display text-sm font-semibold">Words we avoid</h2><div className="flex flex-wrap gap-1.5">{brand.kit.forbiddenWords.map((w: string) => <span key={w} className="chip border-bad/30 text-bad line-through">{w}</span>)}</div></div>
              </div>
            </div>
            <ActionBar back={["Edit brief", () => goStep("brief")]} note={cam ? undefined : "Nothing is written until you approve the kit."}>
              <button className="btn-primary" onClick={cam ? () => setView("plan") : approve} disabled={!!busy}>{cam ? "Continue to strategy" : "Approve kit and plan campaign"}</button>
            </ActionBar>
          </Page>}

          {view === "plan" && cam && <Page title={cam.plan.name} lead={cam.plan.objective}>
            <PlanEditor cam={cam} onSave={async(plan:any)=>run("Saving strategy…",async()=>{const c=await J(`/api/campaign/${cam.id}`,"PUT",plan);setCam({...c,assets:await J(`/api/campaign/${cam.id}/assets`)});})}/>
            <figure className="mb-6 rounded-2xl bg-ink p-8 text-paper sm:p-10">
              <figcaption className="mb-4 text-sm opacity-60">The big idea</figcaption>
              <blockquote className="max-w-3xl font-display text-2xl font-medium leading-snug sm:text-3xl">{cam.plan.idea}</blockquote>
              {cam.plan.hook && <p className="mt-6 max-w-2xl opacity-75">Hook: {cam.plan.hook}</p>}
            </figure>
            <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
              <dl className="panel divide-y divide-rule px-6">
                {[["Key message", cam.plan.keyMessage], ["Call to action", <b key="c">{cam.plan.CTA}</b>], ["Content strategy", cam.plan.contentStrategy], ["Platform strategy", cam.plan.platformStrategy]].map(([k, v]: any) =>
                  <div key={k} className="grid gap-1 py-4 sm:grid-cols-[150px_1fr] sm:gap-6"><dt className="text-sm text-mute">{k}</dt><dd className="leading-relaxed">{v}</dd></div>)}
              </dl>
              <div className="panel overflow-hidden"><h2 className="border-b border-rule px-5 py-4 font-display text-sm font-semibold">What gets made</h2>
                <ul className="divide-y divide-rule">{cam.plan.platforms.map((p: any) => <li key={p.platform} className="flex items-center justify-between gap-4 px-5 py-3"><span className="font-semibold">{LABEL[p.platform]}</span><span className="text-right text-sm text-mute">{p.format}, {p.ratio}</span></li>)}</ul>
              </div>
            </div>
            <ActionBar back={["Back to brand kit", () => setView("kit")]}>
              {assets.length > 0 && <button className="btn-ghost" onClick={() => goStep("content")}>View content</button>}
              <button className="btn-primary" onClick={generate} disabled={!!busy}>{assets.length ? "Write it again" : "Write the content"}</button>
            </ActionBar>
          </Page>}

          {view === "gen" && <Page title="Writing your campaign" lead="Each channel has its own writer working in parallel. A critic agent then scores every piece against your brand kit.">
            <div className="panel p-6">
              <div className="mb-2 flex justify-between text-sm"><span className="font-semibold">{readyN} of {assets.length} pieces ready</span><span className="text-mute">{assets.length ? Math.round((readyN / assets.length) * 100) : 0}%</span></div>
              <div className="mb-6 h-2 overflow-hidden rounded-full bg-rule"><div className="h-full rounded-full bg-ultra transition-[width] duration-500" style={{ width: `${assets.length ? (readyN / assets.length) * 100 : 5}%` }} /></div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {[["Brand kit", "done"], ["Campaign strategy", "done"], ...assets.map((a) => [LABEL[a.platform], a.status === "ready" ? "done" : a.status === "error" ? "error" : "generating"])].map(([n, s]: any) => (
                  <li key={n} className="flex items-center justify-between rounded-xl border border-rule px-4 py-3"><span className="font-medium">{n}</span>
                    <span className={`flex items-center gap-2 text-sm ${s === "done" ? "text-ok" : s === "error" ? "text-bad" : "text-ultra"}`}>{s === "generating" && <span className="h-2 w-2 animate-pulse rounded-full bg-ultra" />}{s === "done" ? "Done" : s === "error" ? "Failed" : "Writing…"}</span></li>))}
              </ul>
            </div>
            <ActionBar back={["Back to strategy", () => setView("plan")]}>
              <button className="btn-primary" disabled={!assets.length || cam?.status !== "ready"} onClick={() => setView("board")}>Review content</button>
            </ActionBar>
          </Page>}

          {view === "board" && cam && <Page title="Review the content" lead="Read each piece, edit or rewrite what isn't right, and approve what you want to publish.">
            {cam.engine === "demo" && <Note>This content was written by templates, not an AI model. Add an AI key to the backend for real generation.</Note>}
            {cam.review_reason && <Note tone="bad">Needs another look: {cam.review_reason}. Review and approve the affected pieces again.</Note>}
            <div className="mb-6 grid gap-3 sm:grid-cols-3">
              <Stat label="Pieces" value={assets.length} />
              <Stat label="Approved" value={`${approvedN}/${assets.length}`} bar={assets.length ? approvedN / assets.length : 0} />
              <Stat label="Average brand fit" value={assets.filter((a) => a.critic).length ? (assets.reduce((s, a) => s + (a.critic?.overall || 0), 0) / assets.filter((a) => a.critic).length).toFixed(1) : "–"} />
            </div>
            <div className="grid items-start gap-5 md:grid-cols-2 2xl:grid-cols-3">{assets.map((a) => <AssetCard key={a.id} a={a} cam={cam} onEdit={() => setEdit(a)} onRegen={() => regen(a)} onApprove={() => approveAsset(a)} onGenerateImages={() => generateImages(a)} onGenerateVoiceover={() => generateVoiceover(a)} onDownloadVoiceover={() => downloadVoiceover(a)} voiceTake={voiceTake} voiceEnabled={Boolean(sys?.voice)} busy={!!busy} onGenerateVideo={(audioId:string,mode:string)=>generateReelVideo(a,audioId,mode)} aiVideo={Boolean(sys?.ai_video)} audioAssets={assets.filter(x=>x.platform==="audio"&&x.audio)} imageEnabled={Boolean(sys?.images)} />)}</div>
            <ActionBar back={["Back to strategy", () => setView("plan")]}>
              <button className="btn-text" onClick={() => navigator.clipboard.writeText(report())}>Copy all text</button>
              <button className="btn-ghost" onClick={doExport}>Download .zip</button>
              <button className="btn-primary" onClick={() => setView("publish")}>Continue to publish</button>
            </ActionBar>
          </Page>}

          {view === "publish" && cam && <Page title="Publish" lead="Send LinkedIn posts and blog articles to your connected accounts. You'll confirm before anything goes live. Accounts that aren't connected get a preview instead. For Instagram, Reels and X, copy or download the content and post it yourself.">
            <div className="panel mb-6 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">{["linkedin", "wordpress"].map((p) => <span key={p} className="chip gap-2"><span className={`h-2 w-2 rounded-full ${connected(p) ? "bg-ok" : "bg-rule"}`} />{LABEL[p]}<span className="text-mute">{connected(p) ? "live" : "preview only"}</span></span>)}</div>
                <button className="btn-text" onClick={() => setView("accounts")}>Manage accounts</button>
              </div>
              {(connected("linkedin") || connected("wordpress")) && <div className="mt-5 grid gap-4 border-t border-rule pt-5 md:grid-cols-2">
                {connected("linkedin") && <div><label className="lbl" htmlFor="li-target">LinkedIn destination</label><select id="li-target" className="inp" value={linkedinTarget} onChange={e=>setLinkedinTarget(e.target.value)}><option value="member">My LinkedIn profile</option><option value="organization">Organization page</option></select>{linkedinTarget==="organization"&&<select aria-label="LinkedIn organization" className="inp mt-2" value={selectedLinkedinOrganization} onChange={e=>setSelectedLinkedinOrganization(e.target.value)}><option value="">Select an organization</option>{linkedinOrganizations.map((org:any)=><option key={org.id} value={org.id}>{org.name}</option>)}</select>}</div>}
                {connected("wordpress") && <div><label className="lbl" htmlFor="wp-site">WordPress.com site</label><select id="wp-site" className="inp" value={selectedWordpressSite} onChange={e=>setSelectedWordpressSite(e.target.value)}><option value="">Select a site</option>{wordpressSites.map((site:any)=><option key={site.id} value={site.id}>{site.name}</option>)}</select></div>}
              </div>}
            </div>
            {!approvedN && <Empty title="Nothing approved yet" body="Approve pieces below or in the review step, then publish them from here." />}
            <ul className="space-y-3">{[...assets].sort((x, y) => Number(!!y.approved) - Number(!!x.approved)).map(a => <li key={a.id} className={`grid gap-4 rounded-2xl border p-5 lg:grid-cols-[1fr_auto] ${a.approved ? "border-rule bg-card" : "border-dashed border-rule"}`}>
              <div className="min-w-0"><div className="mb-1 flex items-center gap-2"><h2 className="font-semibold">{LABEL[a.platform]}</h2>{a.approved ? <span className="rounded-full bg-mark px-2 py-0.5 text-xs font-semibold text-mark-ink">Approved</span> : <span className="text-xs text-mute">Not approved yet</span>}</div><p className={`line-clamp-2 whitespace-pre-wrap text-sm ${a.approved ? "" : "text-mute"}`}>{a.text}</p></div>
              {!a.approved ? <div className="flex content-start gap-2 lg:justify-end"><button className="btn-text" onClick={() => setEdit(a)}>Edit</button><button className="btn-dark" disabled={!!busy} onClick={() => approveAsset(a)}>Approve</button></div> :
              <div className="flex flex-wrap content-start gap-2 lg:max-w-[460px] lg:justify-end">
                {a.platform === "linkedin" && (connected("linkedin") ? <button className="btn-primary" disabled={linkedinTarget==="organization"&&!selectedLinkedinOrganization} onClick={()=>publishLinkedin(a)}>Publish to LinkedIn</button> : <button className="btn-ghost" onClick={()=>simulate(a,"linkedin")}>Preview LinkedIn</button>)}
                {a.platform === "blog" && (connected("wordpress") ? <button className="btn-primary" disabled={!selectedWordpressSite} onClick={()=>publishWordpress(a)}>Publish to WordPress</button> : <button className="btn-ghost" onClick={()=>simulate(a,"wordpress")}>Preview WordPress</button>)}
                {!["linkedin", "blog"].includes(a.platform) && <CopyButton text={a.text} onError={setErr} />}
              </div>}
            </li>)}</ul>
            <ActionBar back={["Back to review", () => setView("board")]}><button className="btn-ghost" onClick={openHistory}>View history</button></ActionBar>
          </Page>}

          {view === "guide" && <Guide onNew={newCampaign} onDemo={startDemo} onAccounts={() => setView("accounts")} />}

          {view === "accounts" && <Page title="Accounts" lead="Connect the places you publish to. Tokens are encrypted on the server, and nothing posts without your confirmation.">
            <div className="grid gap-4 md:grid-cols-2">{["linkedin","wordpress"].map(p=>{const a=accounts.find((x:any)=>x.platform===p);const live=true;
              return <div key={p} className="panel flex flex-col p-6">
                <div className="flex items-start justify-between gap-3"><div><h2 className="font-display text-lg font-semibold">{LABEL[p]}</h2>{a?.account_name && <p className="text-sm">Signed in as <b>{a.account_name}</b></p>}</div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${a?.connected ? "bg-ok/10 text-ok" : "bg-paper text-mute"}`}>{a?.connected ? "Connected" : "Not connected"}</span></div>
                <p className="mt-3 text-sm text-mute">{p === "linkedin" ? "Posts to your profile, or to organization pages you administer." : "Posts to the WordPress.com site you choose when connecting."}</p>
                {live && a?.unavailable_reason && !a?.authorization_available && <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-xs text-mute">Setup needed on the server: {a.unavailable_reason}</p>}
                {p==="linkedin"&&linkedinOrganizations.length>0&&<p className="mt-2 text-xs text-mute">{linkedinOrganizations.length} organization page(s) available.</p>}
                {p==="wordpress"&&wordpressSites.length>0&&<p className="mt-2 text-xs text-mute">{wordpressSites.length} site(s) available.</p>}
                {live && <div className="mt-auto flex gap-2 pt-5">{a?.connected&&<button className="btn-text" onClick={()=>run(`Disconnecting ${LABEL[p]}…`,async()=>{await J(`/api/accounts/${p}`,"DELETE");setAccounts(await J("/api/accounts").then(x=>x.accounts))})}>Disconnect</button>}<button className={`ml-auto ${a?.connected ? "btn-ghost" : "btn-dark"}`} disabled={!a?.authorization_available} onClick={()=>{window.location.href=`${API}/api/accounts/${p}/connect`}}>{a?.connected?"Reconnect":`Connect ${LABEL[p]}`}</button></div>}
              </div>})}</div>
          </Page>}

          {view === "history" && <Page title="Publishing history" lead="Everything you've published or previewed. Previews never get a live link.">
            {!history.length ? <Empty title="Nothing published yet" body="Once you publish or preview a piece, it shows up here." action={cam ? ["Go to publish", () => setView("publish")] : ["Start a campaign", newCampaign]} /> :
            <div className="panel overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b border-rule text-mute"><tr>{["Content","Platform","Account","Status","Date",""].map((x, i)=><th key={i} className="px-4 py-3 font-medium">{x}</th>)}</tr></thead>
              <tbody className="divide-y divide-rule">{history.map(h=><tr key={h.id}><td className="max-w-xs truncate px-4 py-3">{h.content?.slice(0,90)}</td><td className="px-4 py-3">{LABEL[h.platform] || h.platform}</td><td className="px-4 py-3 text-mute">{h.account}</td><td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${h.url ? "bg-ok/10 text-ok" : "bg-paper text-mute"}`}>{h.status}</span></td><td className="whitespace-nowrap px-4 py-3 text-mute">{new Date(h.created+"Z").toLocaleString()}</td><td className="px-4 py-3">{h.url ? <a className="font-semibold text-ultra hover:underline" href={h.url} target="_blank" rel="noreferrer">Open post</a> : <span className="text-mute">Preview</span>}</td></tr>)}</tbody></table></div>}
          </Page>}
        </main>
      </div>

      {edit && <Editor a={assets.find((x) => x.id === edit.id) || edit} onClose={() => setEdit(null)} onChange={async () => { await refresh(); }} regen={regen} setBusy={setBusy} setErr={setErr} />}
    </div>
  );
}

/* ---------- shared pieces ---------- */
function Logo() {
  return <span className="flex items-center gap-2.5 font-display text-[15px] font-semibold tracking-tight"><span className="grid h-8 w-8 grid-cols-2 overflow-hidden rounded-lg" aria-hidden><span className="bg-ultra" /><span className="bg-mark" /><span className="bg-[#17171F] dark:bg-white" /><span className="bg-[#F4B860]" /></span>BrandForge</span>;
}
function CopyButton({ text, onError }: any) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(t); }, [copied]);
  return <button className="btn-ghost" onClick={async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { onError("Couldn't copy the text. Select it and copy it yourself."); } }}><span aria-live="polite">{copied ? "Copied" : "Copy text"}</span></button>;
}
function Req() { return <span className="text-bad" aria-label="required">*</span>; }
function Field({ k, l, req, ph, hint, form, setForm }: any) {
  return <div><label className="lbl" htmlFor={k}>{l} {req && <Req />}</label><input id={k} className="inp" required={req} placeholder={ph} value={form[k] || ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} />{hint && <p className="hint">{hint}</p>}</div>;
}
function Page({ title, lead, children }: any) {
  return <div className="mx-auto max-w-6xl"><header className="mb-8 max-w-3xl"><h1 className="font-display text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{title}</h1>{lead && <p className="mt-2 text-base leading-relaxed text-mute sm:text-lg">{lead}</p>}</header>{children}</div>;
}
function ActionBar({ back, note, children }: any) {
  return <div className="fixed inset-x-0 bottom-0 z-30 border-t border-rule bg-paper/95 backdrop-blur lg:left-64"><div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-5 py-3.5 lg:px-8">
    {back && <button className="btn-text -ml-2" onClick={back[1]}>← {back[0]}</button>}
    {note && <span className="text-sm text-mute">{note}</span>}
    <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>
  </div></div>;
}
function Note({ children, tone }: any) { return <div className={`mb-6 rounded-xl px-4 py-3 text-sm ${tone === "bad" ? "bg-bad/10 text-bad" : "bg-mark/60 text-mark-ink dark:bg-mark/10 dark:text-mark"}`}>{children}</div>; }
function Empty({ title, body, action }: any) {
  return <div className="mb-6 rounded-2xl border border-dashed border-rule px-6 py-12 text-center"><h2 className="font-display text-lg font-semibold">{title}</h2><p className="mx-auto mt-2 max-w-sm text-mute">{body}</p>{action && <button className="btn-dark mt-5" onClick={action[1]}>{action[0]}</button>}</div>;
}
function Stat({ label, value, sub, bar }: any) {
  return <div className="panel p-5"><div className="text-sm text-mute">{label}</div><div className="mt-1 font-display text-2xl font-semibold">{value}</div>{sub && <div className="mt-1 text-xs text-mute">{sub}</div>}{bar !== undefined && <div className="mt-3 h-1.5 rounded-full bg-rule"><div className="h-full rounded-full bg-ok" style={{ width: `${bar * 100}%` }} /></div>}</div>;
}

/* ---------- dashboard ---------- */
function Dashboard({ user, campaigns, history, accounts, cam, brand, onNew, onDemo, onOpen, onResume, onAccounts, onHistory, onGuide }: any) {
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const totalAssets = campaigns.reduce((s: number, c: any) => s + c.assets, 0);
  const totalApproved = campaigns.reduce((s: number, c: any) => s + c.approved, 0);
  const live = history.filter((h: any) => h.url).length;
  const connectedN = accounts.filter((a: any) => a.connected).length;
  const name = (user.email || "").split("@")[0];
  return <div className="mx-auto max-w-6xl">
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div><h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">{hello}, {name}</h1><p className="mt-1 text-mute">{campaigns.length ? "Here's where your campaigns stand." : "Start your first campaign. It takes about two minutes."}</p></div>
      <div className="flex gap-2">{brand && <button className="btn-ghost" onClick={onResume}>Continue {cam?.plan?.name || brand.kit?.brandName}</button>}<button className="btn-primary" onClick={onNew}>New campaign</button></div>
    </div>

    <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Stat label="Campaigns" value={campaigns.length} sub={campaigns.filter((c: any) => c.status === "ready").length + " fully written"} />
      <Stat label="Pieces written" value={totalAssets} sub="Across all channels" />
      <Stat label="Approved" value={totalApproved} bar={totalAssets ? totalApproved / totalAssets : 0} />
      <Stat label="Published live" value={live} sub={`${history.length - live} previews`} />
    </div>

    {!campaigns.length ? <div className="panel grid items-center gap-10 overflow-hidden p-8 lg:grid-cols-[1.1fr_1fr] lg:p-12">
      <div>
        <h2 className="font-display text-3xl font-semibold leading-tight tracking-tight">One brief in. A whole campaign out.</h2>
        <p className="mt-4 max-w-md leading-relaxed text-mute">Describe your brand once. BrandForge builds a brand kit, plans the campaign, writes a piece for every channel, and scores each against your voice.</p>
        <div className="mt-7 flex flex-wrap gap-3"><button className="btn-primary px-5 py-3" onClick={onNew}>Start a brief</button><button className="btn-ghost px-5 py-3" onClick={onDemo}>Try a sample brand</button></div>
        <button className="mt-4 text-sm font-medium text-ultra hover:underline" onClick={onGuide}>See how it works</button>
      </div>
      <Specimen />
    </div> :
    <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-rule px-5 py-4"><h2 className="font-display text-sm font-semibold">Your campaigns</h2><span className="text-sm text-mute">{campaigns.length} total</span></div>
        <ul className="divide-y divide-rule">{campaigns.map((c: any) => <li key={c.id}>
          <button onClick={() => onOpen(c)} className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-paper/60 sm:grid-cols-[auto_1fr_160px_auto]">
            <span className="grid h-10 w-10 grid-cols-2 overflow-hidden rounded-lg" aria-hidden>{(c.colors?.length ? c.colors : ["#999"]).concat(c.colors || []).slice(0, 4).map((x: string, i: number) => <span key={i} style={{ background: x }} />)}</span>
            <span className="min-w-0"><span className="block truncate font-semibold">{c.name || "Untitled campaign"}</span><span className="block truncate text-sm text-mute">{c.brand} · {ago(c.created)}</span></span>
            <span className="hidden sm:block"><span className="mb-1 flex justify-between text-xs text-mute"><span>{c.assets ? `${c.approved}/${c.assets} approved` : "Not written yet"}</span></span><span className="block h-1.5 rounded-full bg-rule"><span className="block h-full rounded-full bg-ok" style={{ width: `${c.assets ? (c.approved / c.assets) * 100 : 0}%` }} /></span></span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${c.needs_review ? "bg-bad/10 text-bad" : c.status === "ready" ? "bg-ok/10 text-ok" : c.status === "generating" ? "bg-ultra-soft text-ultra" : "bg-paper text-mute"}`}>{c.needs_review ? "Needs review" : c.status === "ready" ? "Ready" : c.status === "generating" ? "Writing" : "Planned"}</span>
          </button></li>)}</ul>
      </section>
      <div className="space-y-6">
        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-sm font-semibold">Accounts</h2><button className="text-sm font-medium text-ultra hover:underline" onClick={onAccounts}>Manage</button></div>
          <ul className="space-y-2.5">{["linkedin", "wordpress"].map((p) => { const a = accounts.find((x: any) => x.platform === p); return <li key={p} className="flex items-center justify-between text-sm"><span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${a?.connected ? "bg-ok" : "bg-rule"}`} />{LABEL[p]}</span><span className="text-mute">{a?.connected ? a.account_name || "Connected" : "Not connected"}</span></li>; })}</ul>
          {!connectedN && <p className="mt-4 text-xs text-mute">Without a connected account you can still create previews of every post.</p>}
        </section>
        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-sm font-semibold">Recent activity</h2>{history.length > 0 && <button className="text-sm font-medium text-ultra hover:underline" onClick={onHistory}>See all</button>}</div>
          {!history.length ? <p className="text-sm text-mute">Published posts and previews will show up here.</p> :
          <ul className="space-y-3">{history.slice(0, 5).map((h: any) => <li key={h.id} className="text-sm"><div className="flex justify-between gap-2"><span className="font-medium">{LABEL[h.platform] || h.platform}</span><span className="shrink-0 text-xs text-mute">{ago(h.created)}</span></div><p className="truncate text-mute">{h.content}</p></li>)}</ul>}
        </section>
      </div>
    </div>}
  </div>;
}

/* ---------- guide ---------- */
const GUIDE_STEPS = [
  ["Fill in the brief", "Describe your brand, what you're promoting, who it's for and how it should sound. Pick the channels you want."],
  ["Approve the brand kit", "BrandForge turns the brief into a voice, palette and content pillars. Change the brief if something is off. Nothing is written until you approve."],
  ["Check the strategy", "See the big idea, key message and call to action. Edit them, then choose Write the content."],
  ["Review the content", "Every piece gets a brand fit score out of 10. Edit it, rewrite it, or restore an older version, then approve the ones you like."],
  ["Publish or download", "Send approved pieces to LinkedIn or WordPress.com, or download the whole campaign as a .zip."],
];
const GUIDE_CHANNELS = [
  ["LinkedIn post", "Publish from BrandForge"],
  ["Blog article", "Publish to WordPress.com"],
  ["Instagram carousel", "Copy or download, then post it yourself"],
  ["Reel script and video", "Copy or download, then post it yourself"],
  ["X post", "Copy, then post it yourself"],
  ["Audio ad script and voiceover", "Generate the voiceover on its card, then download"],
];
const GUIDE_FAQ = [
  ["Will anything post without asking me?", "No. You approve each piece first, then confirm again before it goes live."],
  ["What does Preview do?", "It adds a practice entry to your History. Nothing is sent to the account."],
  ["Why do my approved pieces need another look?", "You changed the brief, brand kit or strategy after approving them. Check they still fit, then approve them again."],
  ["Why does it say Demo engine?", "No AI key is set on the server, so content comes from templates instead of an AI model."],
  ["Does anything cost money?", "Slideshow videos are free. AI video is billed to the Gemini key on the server, and you're asked to confirm first. Other AI features use the server's AI keys, which may have their own charges."],
];
function Guide({ onNew, onDemo, onAccounts }: any) {
  return <Page title="How BrandForge works" lead="Write one brief and get a full campaign: a brand kit, a strategy, and content for up to six channels, all in your brand's voice.">
    <div className="mb-10 flex flex-wrap gap-3"><button className="btn-primary" onClick={onNew}>Start a campaign</button><button className="btn-ghost" onClick={onDemo}>Try a sample brand</button></div>
    <section className="mb-10"><h2 className="mb-4 font-display text-lg font-semibold">From brief to published</h2>
      <ol className="panel divide-y divide-rule">{GUIDE_STEPS.map(([t, d], i) => <li key={t} className="flex gap-4 p-5"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-ultra text-xs font-bold text-white" aria-hidden>{i + 1}</span><div><h3 className="font-semibold">{t}</h3><p className="mt-1 max-w-2xl leading-relaxed text-mute">{d}</p></div></li>)}</ol>
    </section>
    <div className="mb-10 grid items-start gap-6 lg:grid-cols-2">
      <section><h2 className="mb-4 font-display text-lg font-semibold">What you get</h2>
        <dl className="panel divide-y divide-rule px-5">{GUIDE_CHANNELS.map(([c, h]) => <div key={c} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm"><dt className="font-semibold">{c}</dt><dd className="text-mute">{h}</dd></div>)}</dl>
      </section>
      <section><h2 className="mb-4 font-display text-lg font-semibold">Finding your way around</h2>
        <dl className="panel divide-y divide-rule px-5">{[["Dashboard", "Your campaigns, progress and recent activity. Open any campaign to continue it."], ["Accounts", "Connect or disconnect LinkedIn and WordPress.com."], ["History", "Everything you've published or previewed, with links to live posts."], ["Campaign steps", "Once you start a campaign, its five steps appear in the menu. Each one unlocks as you go."]].map(([c, h]) => <div key={c} className="py-3 text-sm"><dt className="font-semibold">{c}</dt><dd className="mt-0.5 text-mute">{h}</dd></div>)}</dl>
        <button className="btn-ghost mt-4" onClick={onAccounts}>Connect an account</button>
      </section>
    </div>
    <section><h2 className="mb-4 font-display text-lg font-semibold">Common questions</h2>
      <div className="panel divide-y divide-rule">{GUIDE_FAQ.map(([question, answer]) => <details key={question} className="px-5 py-4"><summary className="cursor-pointer font-medium">{question}</summary><p className="mt-2 max-w-2xl text-mute">{answer}</p></details>)}</div>
    </section>
  </Page>;
}

function BriefPreview({ form }: any) {
  const cols = hexes(form.colors);
  const rows = [["Product", form.product], ["Audience", form.audience], ["Goal", form.goal], ["Tone", form.tone], ["Key message", form.key_message]].filter(([, v]) => v);
  return <aside className="hidden xl:block"><div className="panel sticky top-24 overflow-hidden">
    <div className="flex h-16" aria-hidden>{(cols.length ? cols : ["rgb(var(--rule))"]).map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</div>
    <div className="p-5">
      <div className="text-xs text-mute">Live preview</div>
      <div className="mt-1 flex items-center gap-3">{form.logo && <img src={form.logo} alt="" className="h-9 w-9 rounded-lg object-cover" />}<h2 className={`font-display text-xl font-semibold ${form.brand_name ? "" : "text-mute/50"}`}>{form.brand_name || "Your brand"}</h2></div>
      {form.industry && <p className="text-sm text-mute">{form.industry}</p>}
      {form.description && <p className="mt-3 text-sm leading-relaxed">{form.description}</p>}
      {rows.length > 0 && <dl className="mt-4 space-y-2 border-t border-rule pt-4 text-sm">{rows.map(([k, v]) => <div key={k} className="grid grid-cols-[90px_1fr] gap-2"><dt className="text-mute">{k}</dt><dd className="min-w-0 break-words">{v}</dd></div>)}</dl>}
      <div className="mt-4 flex flex-wrap gap-1.5 border-t border-rule pt-4">{form.platforms.map((p: string) => <span key={p} className="rounded-full bg-ultra-soft px-2.5 py-1 text-xs font-medium text-ultra">{LABEL[p]}</span>)}</div>
    </div>
  </div></aside>;
}

function PlanEditor({cam,onSave}:any){
  const [editing,setEditing]=useState(false);const [draft,setDraft]=useState<any>(cam.plan);useEffect(()=>setDraft(cam.plan),[cam]);
  const F: any = { name: "Campaign name", objective: "Objective", idea: "Big idea", keyMessage: "Key message", CTA: "Call to action", contentStrategy: "Content strategy" };
  if (!editing) return <div className="-mt-4 mb-6"><button className="btn-ghost" onClick={()=>setEditing(true)}>Edit strategy</button></div>;
  return <div className="panel mb-6 border-ultra/50 p-6"><div className="grid gap-5 sm:grid-cols-2">{Object.keys(F).map(k=><div key={k} className={k === "idea" || k === "contentStrategy" ? "sm:col-span-2" : ""}><label className="lbl" htmlFor={`plan-${k}`}>{F[k]}</label>{k === "idea" || k === "contentStrategy" ? <textarea id={`plan-${k}`} rows={3} className="inp" value={draft[k]||""} onChange={e=>setDraft({...draft,[k]:e.target.value})}/> : <input id={`plan-${k}`} className="inp" value={draft[k]||""} onChange={e=>setDraft({...draft,[k]:e.target.value})}/>}</div>)}</div>
    <div className="mt-5 flex gap-2"><button className="btn-primary" onClick={()=>{onSave(draft);setEditing(false)}}>Save strategy</button><button className="btn-text" onClick={()=>{setDraft(cam.plan);setEditing(false)}}>Cancel</button></div></div>;
}

function Specimen() {
  return <div className="relative mx-auto w-full max-w-md" aria-hidden>
    <div className="animate-rise rounded-2xl border border-rule bg-card p-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,.35)]">
      <div className="flex items-center justify-between"><span className="font-display text-sm font-semibold">Brew &amp; Bloom</span><span className="text-xs text-mute">Brand kit</span></div>
      <div className="mt-4 flex h-24 overflow-hidden rounded-xl">{SAMPLE_COLORS.map((c, i) => <span key={c} className="animate-rise" style={{ background: c, flex: i === 0 ? 2 : 1, animationDelay: `${200 + i * 90}ms` }} />)}</div>
      <div className="mt-4 flex flex-wrap gap-1.5 text-xs">{["Playful", "Youthful", "Energetic"].map((t) => <span key={t} className="rounded-full border border-rule px-2.5 py-1">{t}</span>)}</div>
    </div>
    <div className="relative -mt-4 ml-10 animate-rise rounded-2xl bg-[#17171F] p-5 text-white shadow-[0_30px_60px_-30px_rgba(0,0,0,.6)] ring-1 ring-white/10 sm:ml-16" style={{ animationDelay: "550ms" }}>
      <div className="mb-2 flex items-center justify-between text-xs text-white/60"><span>Instagram, slide 1 of 5</span><span className="rounded-full bg-mark px-2 py-0.5 font-semibold text-mark-ink">Approved</span></div>
      <p className="font-display text-lg leading-snug">Finals week called. Cold brew answered.</p>
      <p className="mt-2 text-sm text-white/70">Smooth, strong, and under four bucks. Swing by between classes.</p>
    </div>
  </div>;
}

function AuthPanel({onSuccess, theme}:any){
  const [mode,setMode]=useState("login"),[email,setEmail]=useState(""),[password,setPassword]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[showPassword,setShowPassword]=useState(false);
  const submit=async(e:any)=>{e.preventDefault();setBusy(true);setError("");try{const r=await api(`/api/auth/${mode}`,"POST",{email,password});onSuccess((await r.json()).user)}catch(ex:any){setError(ex.message==="Failed to fetch"?`Can't reach the BrandForge server at ${API}. Make sure the backend is running.`:ex.message)}finally{setBusy(false)}};
  const login = mode === "login";
  return <div className="min-h-screen lg:grid lg:grid-cols-[1fr_1.1fr]">
    <section className="flex min-h-screen flex-col px-6 py-8 sm:px-12">
      <div className="flex items-center justify-between"><Logo /><button className="btn-text" onClick={theme.toggle} aria-label="Toggle dark mode">{theme.dark ? Icons.sun : Icons.moon}</button></div>
      <div className="my-auto w-full max-w-sm py-12">
        <h1 className="font-display text-3xl font-semibold tracking-tight">{login ? "Welcome back" : "Create your account"}</h1>
        <p className="mt-2 text-mute">{login ? "Sign in to pick up your campaigns." : "Your brands and campaigns stay private to your account."}</p>
        <form onSubmit={submit} className="mt-8 space-y-5">
          <div><label className="lbl" htmlFor="auth-email">Email</label><input id="auth-email" required type="email" autoComplete="email" placeholder="you@company.com" className="inp h-12" value={email} onChange={e=>setEmail(e.target.value)}/></div>
          <div><label className="lbl" htmlFor="auth-password">Password</label><div className="relative"><input id="auth-password" required type={showPassword?"text":"password"} minLength={login?1:12} autoComplete={login?"current-password":"new-password"} className="inp h-12 pr-16" value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="absolute inset-y-0 right-3 text-sm font-medium text-mute hover:text-ink" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?"Hide password":"Show password"}>{showPassword?"Hide":"Show"}</button></div>{!login && <p className="hint">At least 12 characters.</p>}</div>
          {error&&<p role="alert" className="rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">{error}</p>}
          <button className="btn-primary h-12 w-full text-base" disabled={busy}>{busy ? (login ? "Signing in…" : "Creating account…") : login ? "Sign in" : "Create account"}</button>
        </form>
        <p className="mt-6 text-sm text-mute">{login?"New to BrandForge?":"Already have an account?"} <button type="button" className="font-semibold text-ultra hover:underline" onClick={()=>{setMode(login?"register":"login");setError("")}}>{login?"Create an account":"Sign in"}</button></p>
      </div>
    </section>
    <aside className="hidden flex-col justify-center gap-10 overflow-hidden border-l border-rule bg-side px-12 py-16 lg:flex xl:px-20">
      <div className="max-w-md"><h2 className="font-display text-3xl font-semibold leading-tight tracking-tight">Your brand, written for every channel.</h2><p className="mt-3 text-mute">Brand kit, strategy and six pieces of content from a single brief.</p></div>
      <Specimen />
    </aside>
  </div>
}

/* ---------- content ---------- */
function Visual({ a, cam }: any) {
  const [c1, c2] = [cam.ctx.colors[0], cam.ctx.colors[1] || cam.ctx.colors[0]];
  const m = a.meta || {};
  const lines: string[] = a.platform === "instagram" ? (m.slides || []).map((s: any) => s.title) : a.platform === "reels" ? (m.scenes || []).map((s: any) => `${s.time} ${s.visual}`) : [];
  const slides: any[] = m.slides || [];
  if (slides.some((s) => s.image)) return <div className="mb-4 flex gap-2 overflow-x-auto">{slides.filter((s) => s.image).map((s, i) => <figure key={s.image} className="w-32 shrink-0"><Image crossOrigin="use-credentials" src={`${API}${s.image}`} alt={s.title || `Carousel slide ${i + 1}`} width={464} height={576} unoptimized className="aspect-[4/5] w-full rounded-lg object-cover" /><figcaption className="mt-1 truncate text-xs text-mute">{s.title}</figcaption></figure>)}</div>;
  return <div className="mb-4 overflow-hidden rounded-xl" style={{ background: c1, color: onColor(c1) }}>
    <div className="flex h-24 items-end justify-between p-3.5" style={{ background: `linear-gradient(120deg, transparent 55%, ${c2} 55%)` }}><span className="font-display text-sm font-semibold">{cam.ctx.brandName}</span><span className="text-xs opacity-80" style={{ color: onColor(c2) }}>{a.ratio}</span></div>
    {lines.length > 0 && <div className="flex gap-1 overflow-x-auto bg-black/25 p-2 text-[11px] text-white">{lines.map((l, i) => <span key={i} className="shrink-0 rounded bg-white/15 px-2 py-1">{l}</span>)}</div>}
  </div>;
}

function AssetCard({ a, cam, onEdit, onRegen, onApprove, onGenerateImages, onGenerateVideo, onGenerateVoiceover, onDownloadVoiceover, voiceTake, voiceEnabled, busy, audioAssets=[], imageEnabled, aiVideo }: any) {
  const [open, setOpen] = useState(false);
  const [audioId,setAudioId]=useState("");
  const sc = a.critic?.overall ?? 0;
  return <article className={`relative flex flex-col rounded-2xl border bg-card p-5 ${a.approved ? "border-ok/60" : "border-rule"}`}>
    {a.approved && <span className="absolute -top-3 right-5 rotate-2 rounded-md bg-mark px-2.5 py-1 text-xs font-bold text-mark-ink shadow-sm">Approved</span>}
    <div className="mb-4 flex items-start justify-between gap-3"><div><h2 className="font-display text-base font-semibold">{LABEL[a.platform]}</h2><p className="text-xs text-mute">{a.format}, {a.ratio}</p></div>{a.critic && <Score s={sc} />}</div>
    {a.platform==="reels"&&a.video?<div className="mb-4"><video controls playsInline crossOrigin="use-credentials" className="w-full rounded-xl bg-black" src={`${API}${a.video}`} /><div className="mt-2 flex items-center justify-between text-xs"><span className="text-mute">{a.video_versions?.at(-1)?.mode?.startsWith("ai")?"AI video":"Slideshow"}, {a.video_versions?.at(-1)?.audio_asset_id?"with voiceover":"no voiceover"}</span><a className="font-semibold text-ultra hover:underline" href={`${API}${a.video}`} download={`${cam.ctx.brandName}-reel.mp4`}>Download MP4</a></div></div>:<Visual a={a} cam={cam} />}
    {a.platform==="reels"&&<div className="mb-4 rounded-xl bg-paper p-3"><label className="mb-1 block text-xs font-medium" htmlFor={`reel-audio-${a.id}`}>Voiceover for the video</label><select id={`reel-audio-${a.id}`} className="inp mb-2 py-2 text-sm" value={audioId} onChange={e=>setAudioId(e.target.value)}><option value="">No voiceover</option>{audioAssets.map((x:any)=><option key={x.id} value={x.id}>Audio ad voiceover</option>)}</select><div className="grid gap-2 sm:grid-cols-2"><button className="btn-ghost" onClick={()=>onGenerateVideo(audioId,"storyboard")} disabled={a.status==="needs_review"} title="Free animated slideshow made from the script">Slideshow video</button><button className="btn-dark" onClick={()=>onGenerateVideo(audioId,"ai")} disabled={a.status==="needs_review"||!aiVideo} title={aiVideo?"Real AI-generated footage from the script (paid)":"Needs a Gemini key on the backend"}>AI video</button></div>{!aiVideo&&<p className="mt-2 text-[11px] text-mute">AI video needs a Gemini key on the backend.</p>}{!audioAssets.length&&<p className="mt-2 text-[11px] text-mute">To add a voiceover, choose Generate voiceover on the Audio ad card first.</p>}</div>}
    {a.platform === "audio" && <div className="mb-4 rounded-xl bg-paper p-3">
      {a.audio && <div className="mb-3"><audio controls preload="metadata" crossOrigin="use-credentials" className="w-full" src={`${API}${a.audio}?v=${voiceTake}`} aria-label="Audio ad voiceover" /><button className="mt-2 text-xs font-semibold text-ultra hover:underline" onClick={onDownloadVoiceover}>Download WAV</button></div>}
      <button className={`${a.audio ? "btn-ghost" : "btn-dark"} w-full`} onClick={onGenerateVoiceover} disabled={!voiceEnabled || busy || !a.text}>{a.audio ? "Generate voiceover again" : "Generate voiceover"}</button>
      <p className="mt-2 text-[11px] text-mute">{!voiceEnabled ? "Needs a Gemini key on the backend." : a.audio ? "Changed the script? Generate again so the audio matches." : "Reads the saved script aloud. Uses your Gemini key."}</p>
    </div>}
    {a.platform === "instagram" && <div className="mb-4"><button className="btn-ghost w-full" onClick={onGenerateImages} disabled={!imageEnabled}>Generate carousel images</button>{!imageEnabled && <p className="mt-1 text-[11px] text-mute">Needs a Gemini key on the backend.</p>}</div>}
    {a.status === "error" && <p className="mb-3 rounded-xl bg-bad/10 px-3 py-2 text-sm text-bad">This piece failed to generate{a.error ? `: ${a.error}` : "."} Use Rewrite to try again.</p>}
    {a.status === "needs_review" && <p className="mb-3 rounded-xl bg-paper px-3 py-2 text-sm text-mute">The brief or strategy changed. Check this piece still fits, then approve it again.</p>}
    <p className={`whitespace-pre-wrap text-[15px] leading-relaxed ${open ? "" : "line-clamp-6"}`}>{a.text}</p>
    <button className="mt-1 self-start text-sm font-medium text-ultra hover:underline" onClick={() => setOpen(!open)}>{open ? "Show less" : "Read all"}</button>
    {a.critic?.feedback?.length > 0 && <details className="mt-4 rounded-xl bg-paper px-3 py-2 text-sm"><summary className="cursor-pointer font-medium">Critic notes</summary><ul className="mt-2 space-y-1 text-mute">{a.critic.feedback.slice(0, 3).map((f: string, i: number) => <li key={i}>{f}</li>)}</ul></details>}
    <div className="mt-auto flex flex-wrap items-center gap-2 pt-5"><button className="btn-ghost" onClick={onEdit}>Edit</button><button className="btn-ghost" onClick={onRegen}>Rewrite</button><button className={`ml-auto ${a.approved ? "btn-text" : "btn-dark"}`} onClick={onApprove} disabled={a.approved || a.status === "error"}>{a.approved ? "Approved" : a.status === "needs_review" ? "Approve again" : "Approve"}</button></div>
  </article>;
}

function Editor({ a, onClose, onChange, regen, setBusy, setErr }: any) {
  const [txt, setTxt] = useState(a.text);
  const [msg, setMsg] = useState("");
  useEffect(() => { setTxt(a.text); }, [a.text]);
  useEffect(() => { const k = (e: KeyboardEvent) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const call = async (label: string, fn: () => Promise<void>) => { setBusy(label); try { await fn(); } catch (e: any) { setErr(e.message); } setBusy(""); };
  const refine = (mode: string) => call("Rewriting…", async () => { const r = await J(`/api/assets/${a.id}/refine`, "POST", { mode }); setTxt(r.text); setMsg("Suggestion loaded. Save it to keep it; your current version stays until you do."); });
  const save = () => call("Saving…", async () => { await J(`/api/assets/${a.id}`, "PUT", { text: txt }); await onChange(); setMsg("Saved as a new version."); });
  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={`Edit ${LABEL[a.platform]}`} onClick={(e) => e.target === e.currentTarget && onClose()}>
    <div className="grid max-h-[90vh] w-full max-w-5xl gap-6 overflow-auto rounded-2xl border border-rule bg-card p-6 shadow-2xl md:grid-cols-[1fr_250px] md:p-8">
      <div>
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="font-display text-2xl font-semibold">{LABEL[a.platform]}</h2>{a.critic && <Score s={a.critic.overall} />}</div>
        <div className="mb-3 flex flex-wrap gap-1.5">{[["shorter", "Shorter"], ["engaging", "More engaging"], ["genz", "More Gen Z"], ["professional", "More professional"], ["cta", "Stronger call to action"]].map(([m, l]) => <button key={m} className="chip hover:border-ultra hover:text-ultra" onClick={() => refine(m)}>{l}</button>)}</div>
        <textarea className="inp h-80 text-[15px] leading-relaxed" value={txt} onChange={(e) => setTxt(e.target.value)} aria-label="Content text" />
        {msg && <p className="mt-2 text-sm text-ultra">{msg}</p>}
        {a.critic?.improve && <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm">Critic suggests: {a.critic.improve}</p>}
        <div className="mt-5 flex flex-wrap gap-2"><button className="btn-primary" onClick={save} disabled={txt === a.text}>Save as new version</button><button className="btn-ghost" onClick={() => regen(a)}>Rewrite using critic notes</button><button className="btn-text ml-auto" onClick={onClose}>Close</button></div>
      </div>
      <aside className="border-t border-rule pt-5 md:border-l md:border-t-0 md:pl-6 md:pt-0">
        <h3 className="mb-3 text-sm font-semibold">Versions</h3>
        <ul className="space-y-2">{[...a.versions].map((v: any, i: number) => ({ v, i })).reverse().map(({ v, i }: any) => <li key={i} className="flex items-center justify-between gap-2 rounded-lg border border-rule px-3 py-2 text-sm"><span className="truncate">{v.label}</span><button className="shrink-0 font-medium text-ultra hover:underline" onClick={() => call("Restoring…", async () => { await J(`/api/assets/${a.id}/restore/${i}`, "POST"); await onChange(); })}>Restore</button></li>)}</ul>
        {a.critic && <div className="mt-6"><h3 className="mb-3 text-sm font-semibold">Scores</h3><ul className="space-y-2.5">{Object.entries(a.critic.scores).map(([k, v]: any) => <li key={k} className="text-sm"><div className="mb-1 flex justify-between"><span className="capitalize text-mute">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</span><span className="font-semibold">{v}</span></div><div className="h-1.5 rounded-full bg-rule"><div className={`h-full rounded-full ${v >= 8 ? "bg-ok" : "bg-bad"}`} style={{ width: `${Math.min(100, v * 10)}%` }} /></div></li>)}</ul></div>}
      </aside>
    </div></div>;
}
