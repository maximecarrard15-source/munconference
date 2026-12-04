import { cloneElement, isValidElement, useEffect, useMemo, useState, useContext, createContext, useRef, type ReactNode } from "react";
import { translate, type Language } from "./i18n";
import { supabase } from "./cloud";
import { Activity, ArrowRight, BookOpen, Check, ChevronDown, CircleHelp, ClipboardList, Download, FileText, Flag, Globe2, Menu, MessageSquare, Plus, Search, Shield, SlidersHorizontal, Target, Upload, Users, X } from "lucide-react";
import { argumentsBank, countries, legalNotes, phrases, proposals, type Country } from "./data";

type Tab = "overview" | "delegations" | "arguments" | "proposals" | "negotiations" | "briefing";
type Note = { id:string; country:string; status:string; note:string; updated:string };
const LanguageContext = createContext<Language>("en");
function TranslateTree({children}:{children:ReactNode}) {
  const language = useContext(LanguageContext);
  const walk = (node:ReactNode):ReactNode => {
    if (typeof node === "string") return translate(language, node);
    if (Array.isArray(node)) return node.map(child => walk(child));
    if (isValidElement(node)) {
      const props: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(node.props as Record<string, unknown>)) {
        props[key] = typeof value === "string" && ["placeholder", "title", "aria-label", "alt"].includes(key) ? translate(language, value) : value;
      }
      const child = (node.props as {children?:ReactNode}).children;
      return cloneElement(node, props, child === undefined ? undefined : walk(child));
    }
    return node;
  };
  return <>{walk(children)}</>;
}
const nav: {id:Tab; label:string; icon:typeof Activity}[] = [
  {id:"overview",label:"Overview",icon:Activity},{id:"delegations",label:"Delegations",icon:Flag},{id:"arguments",label:"Arguments",icon:MessageSquare},{id:"proposals",label:"Panama's proposals",icon:Shield},{id:"negotiations",label:"Negotiations",icon:Users},{id:"briefing",label:"Quick briefing",icon:BookOpen}
];
const initialNotes: Note[] = [];
const readStore = <T,>(key:string, fallback:T):T => { try { const v=localStorage.getItem(key); return v ? JSON.parse(v) as T : fallback; } catch { return fallback; } };

function App() {
  const [tab,setTab] = useState<Tab>("overview");
  const [language,setLanguage] = useState<Language>(()=>localStorage.getItem("mun-language")==="fr"?"fr":"en");
  useEffect(()=>{localStorage.setItem("mun-language",language);},[language]);
  const [selected,setSelected] = useState("France");
  const [search,setSearch] = useState("");
  const [filter,setFilter] = useState("All");
  const [notes,setNotes] = useState<Note[]>(()=>readStore("mun-notes",initialNotes));
  const [done,setDone] = useState<string[]>(()=>readStore("mun-checks",[]));
  const [live,setLive] = useState(false);
  const [newNote,setNewNote] = useState("");
  const [newStatus,setNewStatus] = useState("Not approached");
  const [mobileNav,setMobileNav] = useState(false);
  const [showSources,setShowSources] = useState(false);
  const [workspaceId,setWorkspaceId] = useState<string|null>(()=>localStorage.getItem("mun-workspace-id"));
  const [inviteCode,setInviteCode] = useState("");
  const [showCloudDialog,setShowCloudDialog] = useState(false);
  const [cloudStatus,setCloudStatus] = useState<"local"|"connecting"|"connected"|"error">("local");
  const [cloudError,setCloudError] = useState("");
  const importInput = useRef<HTMLInputElement>(null);

  const connectWorkspace = async (code:string) => {
    if (!supabase) { setCloudStatus("error"); setCloudError("Cloud sync is not configured yet. The app needs its Supabase project settings."); return; }
    setCloudStatus("connecting"); setCloudError("");
    try {
      const {data:sessionData,error:sessionError} = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (!sessionData.session) {
        const {error} = await supabase.auth.signInAnonymously();
        if (error) throw error;
      }
      const {data:joined,error:joinError} = await supabase.rpc("join_workspace",{invite_code:code.trim()});
      if (joinError) throw joinError;
      const id = joined as string;
      const [{data:remoteNotes,error:notesError},{data:remoteChecks,error:checksError}] = await Promise.all([
        supabase.from("workspace_notes").select("*").eq("workspace_id",id),
        supabase.from("workspace_checklist").select("*").eq("workspace_id",id)
      ]);
      if (notesError) throw notesError;
      if (checksError) throw checksError;
      const localNotes = readStore<Note[]>("mun-notes",[]);
      const mergedNotes = [...(remoteNotes ?? []).map((n:any)=>({id:n.note_id,country:n.country,status:n.status,note:n.note,updated:n.updated})),...localNotes];
      const uniqueNotes = Array.from(new Map(mergedNotes.map(n=>[n.id,n])).values());
      const localDone = readStore<string[]>("mun-checks",[]);
      const mergedDone = Array.from(new Set([...(remoteChecks ?? []).filter((x:any)=>x.completed).map((x:any)=>x.task_id),...localDone]));
      if (uniqueNotes.length) {
        const {error} = await supabase.from("workspace_notes").upsert(uniqueNotes.map(n=>({workspace_id:id,note_id:n.id,country:n.country,status:n.status,note:n.note,updated:n.updated})),{onConflict:"workspace_id,note_id"});
        if (error) throw error;
      }
      const taskIds = ["read","redline","partners","concerns","draft"];
      const {error:checkWriteError} = await supabase.from("workspace_checklist").upsert(taskIds.map(task_id=>({workspace_id:id,task_id,completed:mergedDone.includes(task_id)})),{onConflict:"workspace_id,task_id"});
      if (checkWriteError) throw checkWriteError;
      setNotes(uniqueNotes); setDone(mergedDone); setWorkspaceId(id);
      localStorage.setItem("mun-workspace-id",id); localStorage.setItem("mun-workspace-code",code.trim());
      setInviteCode(code.trim()); setCloudStatus("connected"); setShowCloudDialog(false);
    } catch (error) {
      setCloudStatus("error");
      setCloudError(error instanceof Error ? error.message : "Could not connect to the shared workspace.");
    }
  };

  useEffect(()=>{
    const savedCode=localStorage.getItem("mun-workspace-code");
    if(savedCode && supabase) void connectWorkspace(savedCode);
  },[]);

  useEffect(()=>{
    const client=supabase;
    if(!workspaceId || !client) return;
    const channel=client.channel("mun-workspace-"+workspaceId)
      .on("postgres_changes",{event:"*",schema:"public",table:"workspace_notes",filter:"workspace_id=eq."+workspaceId},async()=>{
        const {data}=await client.from("workspace_notes").select("*").eq("workspace_id",workspaceId);
        if(data) setNotes(data.map((n:any)=>({id:n.note_id,country:n.country,status:n.status,note:n.note,updated:n.updated})));
      })
      .on("postgres_changes",{event:"*",schema:"public",table:"workspace_checklist",filter:"workspace_id=eq."+workspaceId},async()=>{
        const {data}=await client.from("workspace_checklist").select("*").eq("workspace_id",workspaceId);
        if(data) setDone(data.filter((x:any)=>x.completed).map((x:any)=>x.task_id));
      }).subscribe();
    return ()=>{void client.removeChannel(channel);};
  },[workspaceId]);

  useEffect(()=>{
    const client=supabase;
    if(!workspaceId || !client || cloudStatus!=="connected") return;
    if(notes.length) void client.from("workspace_notes").upsert(notes.map(n=>({workspace_id:workspaceId,note_id:n.id,country:n.country,status:n.status,note:n.note,updated:n.updated})),{onConflict:"workspace_id,note_id"});
  },[notes,workspaceId,cloudStatus]);

  useEffect(()=>{
    const client=supabase;
    if(!workspaceId || !client || cloudStatus!=="connected") return;
    const taskIds=["read","redline","partners","concerns","draft"];
    void client.from("workspace_checklist").upsert(taskIds.map(task_id=>({workspace_id:workspaceId,task_id,completed:done.includes(task_id)})),{onConflict:"workspace_id,task_id"});
  },[done,workspaceId,cloudStatus]);
  const exportBackup = () => {
    const backup = {
      format: "cwm-un-command-centre",
      version: 1,
      exportedAt: new Date().toISOString(),
      notes,
      done
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `cwm-un-shared-notes-${new Date().toISOString().slice(0,10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };
  const importBackup = async (file?:File) => {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as {format?:string;version?:number;notes?:unknown;done?:unknown};
      if (parsed.format !== "cwm-un-command-centre" || parsed.version !== 1 || !Array.isArray(parsed.notes) || !Array.isArray(parsed.done)) {
        throw new Error("This is not a valid CWMUN dashboard backup.");
      }
      const incoming = parsed.notes.filter((n:any) =>
        n && typeof n.id === "string" && typeof n.country === "string" &&
        typeof n.status === "string" && typeof n.note === "string" && typeof n.updated === "string"
      ) as Note[];
      const incomingDone = parsed.done.filter((id:unknown):id is string=>typeof id==="string");
      const merged = new Map<string,Note>();
      for (const note of notes) merged.set(note.id,note);
      for (const note of incoming) merged.set(note.id,note);
      const mergedNotes = Array.from(merged.values());
      const mergedDone = Array.from(new Set([...done,...incomingDone]));
      setNotes(mergedNotes);
      setDone(mergedDone);
      localStorage.setItem("mun-notes",JSON.stringify(mergedNotes));
      localStorage.setItem("mun-checks",JSON.stringify(mergedDone));
      window.alert(`Import complete. ${incoming.length} notes received. Existing notes were kept and duplicates were updated.`);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not import this backup file.");
    } finally {
      if (importInput.current) importInput.current.value = "";
    }
  };
  const country = countries.find(c=>c.name===selected) ?? countries[0];
  useEffect(()=>{localStorage.setItem("mun-notes",JSON.stringify(notes));},[notes]);
  useEffect(()=>{localStorage.setItem("mun-checks",JSON.stringify(done));},[done]);
  const filteredCountries = useMemo(()=>countries.filter(c=>(filter==="All"||c.group===filter) && c.name.toLowerCase().includes(search.toLowerCase())),[filter,search]);
  const toggleDone=(id:string)=>setDone(old=>old.includes(id)?old.filter(x=>x!==id):[...old,id]);
  const addNote=()=>{if(!newNote.trim())return;setNotes(old=>[{id:crypto.randomUUID(),country:selected,status:newStatus,note:newNote.trim(),updated:new Date().toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"})},...old]);setNewNote("");};
  const removeNote=(id:string)=>{
    setNotes(old=>old.filter(n=>n.id!==id));
    if(workspaceId && supabase) void supabase.from("workspace_notes").delete().eq("workspace_id",workspaceId).eq("note_id",id);
  };
  const openCountry=(name:string)=>{setSelected(name);setTab("delegations");setMobileNav(false);};
  return <LanguageContext.Provider value={language}><TranslateTree><div className={live?"app live-mode":"app"}>
    <aside className={mobileNav?"sidebar open":"sidebar"}>
      <div className="brand"><div className="brand-mark">M</div><div><strong>COMMAND CENTRE</strong><span>CWMUN · SECURITY COUNCIL I</span></div><button className="icon-btn mobile-close" onClick={()=>setMobileNav(false)} aria-label="Close menu"><X size={17}/></button></div>
      <div className="mission-card"><div className="eyebrow">YOUR DELEGATION</div><div className="mission-country"><span className="flag-chip">PA</span><div><b>Republic of Panama</b><small>Security Council I</small></div></div><div className="mission-topic">Autonomous AI · Life-and-death decisions</div></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{nav.map(item=><button key={item.id} className={tab===item.id?"nav-item active":"nav-item"} onClick={()=>{setTab(item.id);setMobileNav(false);}}><item.icon size={17}/><span>{item.label}</span>{item.id==="negotiations"&&notes.length>0&&<em>{notes.length}</em>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="live-card"><span className="live-dot"/><div><b>Conference window</b><small>4–6 December 2026</small></div></div><button className="live-toggle" onClick={()=>setLive(v=>!v)}><span className="toggle-dot"/>{live?"Exit live mode":"Enter live mode"}<span className="shortcut">⌘ L</span></button><div className="sidebar-foot">PANAMA · PREPARED TO NEGOTIATE</div></div>
    </aside>
    {mobileNav&&<div className="scrim" onClick={()=>setMobileNav(false)}/>}
    <main className="main">
      <header className="topbar"><div className="top-left"><button className="icon-btn menu-btn" onClick={()=>setMobileNav(true)} aria-label="Open menu"><Menu size={19}/></button><span className="crumb">CWMUN <b>/</b> {nav.find(n=>n.id===tab)?.label}</span></div><div className="top-actions"><button className="cloud-toggle" onClick={exportBackup}><Download size={14}/><span>EXPORT FILE</span></button><button className="cloud-toggle" onClick={()=>importInput.current?.click()}><Upload size={14}/><span>IMPORT FILE</span></button><input ref={importInput} type="file" accept="application/json,.json" hidden onChange={e=>void importBackup(e.target.files?.[0])}/><div className="status-pill"><span className="live-dot"/> OFFLINE-READY DESK</div><button className="language-toggle" onClick={()=>setLanguage(current=>current==="en"?"fr":"en")} aria-label="Switch language"><Globe2 size={15}/><span>{language==="en"?"FR":"EN"}</span></button></div></header>
      <div className="content">
        {tab==="overview"&&<Overview onNavigate={setTab} onCountry={openCountry} notes={notes} done={done} toggleDone={toggleDone}/>}
        {tab==="delegations"&&<Delegations countries={filteredCountries} country={country} selected={selected} onSelect={setSelected} search={search} setSearch={setSearch} filter={filter} setFilter={setFilter} notes={notes} setTab={setTab}/>}
        {tab==="arguments"&&<Arguments/>}
        {tab==="proposals"&&<Proposals/>}
        {tab==="negotiations"&&<Negotiations notes={notes} selected={selected} setSelected={setSelected} newNote={newNote} setNewNote={setNewNote} newStatus={newStatus} setNewStatus={setNewStatus} addNote={addNote} removeNote={removeNote}/>}
        {tab==="briefing"&&<Briefing showSources={showSources} setShowSources={setShowSources}/>}
      </div>
      <footer className="footer"><span>FIELD NOTES · PANAMA</span><span>Information is a preparation aid. Verify proposed wording and country positions during negotiation.</span></footer>
    </main>

  </div></TranslateTree></LanguageContext.Provider>;
}

function PageTitle({eyebrow,title,subtitle,action}:{eyebrow:string;title:string;subtitle:string;action?:ReactNode}){return <TranslateTree><div className="page-title"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div></TranslateTree>;}
function Overview({onNavigate,onCountry,notes,done,toggleDone}:{onNavigate:(t:Tab)=>void;onCountry:(n:string)=>void;notes:Note[];done:string[];toggleDone:(id:string)=>void}){
  const tasks=[["read","Review the Council’s mandate and limits"],["redline","Memorise Panama’s non-negotiable principle"],["partners","Approach at least two potential partners"],["concerns","Record objections and possible compromises"],["draft","Identify wording for operative clauses"]];
  return <TranslateTree><><PageTitle eyebrow="FRIDAY · 04 DECEMBER 2026" title="Your diplomatic command centre." subtitle="Everything you need to negotiate clearly, stay on message and build a coalition." action={<button className="primary-btn" onClick={()=>onNavigate("delegations")}><Users size={16}/> Open delegations <ArrowRight size={15}/></button>}/>
    <section className="hero-grid"><div className="hero-card"><div className="hero-top"><span className="eyebrow">PANAMA · CORE POSITION</span><span className="hero-tag">RED LINE</span></div><h2>A human must make the decision.</h2><p>No autonomous system should independently decide to use lethal force against a specific person in humanitarian and educational crisis zones.</p><div className="hero-bottom"><span><Shield size={15}/> Meaningful human control</span><button onClick={()=>onNavigate("proposals")}>Review proposals <ArrowRight size={14}/></button></div></div><div className="hero-side"><div className="mini-stat"><span className="stat-icon"><Globe2 size={17}/></span><div><strong>15</strong><small>Security Council members</small></div></div><div className="mini-stat"><span className="stat-icon"><Target size={17}/></span><div><strong>3</strong><small>Core diplomatic proposals</small></div></div><div className="mini-stat"><span className="stat-icon"><ClipboardList size={17}/></span><div><strong>{notes.length}</strong><small>Negotiation notes saved</small></div></div></div></section>
    <section className="two-col"><div className="panel"><div className="panel-heading"><div><div className="eyebrow">YOUR FIRST MOVES</div><h3>Conference checklist</h3></div><span className="progress-count">{done.length}/{tasks.length}</span></div><div className="progress-track"><span style={{width:(done.length/tasks.length*100)+"%"}}/></div><div className="task-list">{tasks.map(([id,label])=><button key={id} className={done.includes(id)?"task done":"task"} onClick={()=>toggleDone(id)}><span className="task-check">{done.includes(id)&&<Check size={13}/>}</span><span>{label}</span></button>)}</div></div><div className="panel"><div className="panel-heading"><div><div className="eyebrow">NEGOTIATION PRIORITIES</div><h3>Who to approach first</h3></div><button className="text-btn" onClick={()=>onNavigate("delegations")}>All 15 <ArrowRight size={14}/></button></div><div className="priority-list">{["France","United Kingdom","Denmark","Colombia"].map((n,i)=><button className="priority-row" key={n} onClick={()=>onCountry(n)}><span className="priority-num">0{i+1}</span><b>{n}</b><span className="priority-reason">{i===0?"P5 · early discussion":i===1?"P5 · practical safeguards":i===2?"Potential partner":"Potential partner"}</span><ArrowRight size={14}/></button>)}</div><p className="muted-note">Priorities are strategic suggestions based on recorded votes, not confirmed negotiating commitments.</p></div></section>
    <section className="panel focus-panel"><div className="panel-heading"><div><div className="eyebrow">KEEP THIS DISTINCTION CLEAR</div><h3>Firm principle. Flexible implementation.</h3></div><span className="focus-icon"><SlidersHorizontal size={18}/></span></div><div className="focus-grid"><div><span className="focus-label firm">DO NOT TRADE AWAY</span><p>An actual, informed human decision before lethal force is used against a specific person.</p></div><div><span className="focus-label flexible">OPEN TO NEGOTIATION</span><p>Definitions, procedures, reporting, expert selection, timelines and practical safeguards.</p></div><div><span className="focus-label separate">KEEP SEPARATE</span><p>Safe Schools Declaration endorsement is separate from protections grounded in existing international law.</p></div></div></section>
  </></TranslateTree>;
}

function Delegations({countries:shown,country,selected,onSelect,search,setSearch,filter,setFilter,notes,setTab}:{countries:Country[];country:Country;selected:string;onSelect:(s:string)=>void;search:string;setSearch:(s:string)=>void;filter:string;setFilter:(s:string)=>void;notes:Note[];setTab:(t:Tab)=>void}){
  return <TranslateTree><><PageTitle eyebrow="THE ROOM · 15 DELEGATIONS" title="Know the room." subtitle="Use recorded voting behaviour as a starting point, not a substitute for listening to the delegation itself."/><div className="delegation-layout"><div className="panel country-list-panel"><div className="searchbox"><Search size={16}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a country…"/></div><div className="filter-row">{["All","P5","Elected"].map(f=><button key={f} className={filter===f?"filter-chip selected":"filter-chip"} onClick={()=>setFilter(f)}>{f}</button>)}</div><div className="country-list">{shown.map(c=><button key={c.name} className={selected===c.name?"country-option selected":"country-option"} onClick={()=>onSelect(c.name)}><span className="flag-chip">{c.flag}</span><span className="country-name">{c.name}<small>{c.group==="P5"?"Permanent member":"Elected member"}</small></span><span className="vote-mini">{c.votes.r80==="For"?"FOR":c.votes.r80==="Against"?"AGAINST":"ABST."}</span></button>)}{shown.length===0&&<p className="empty">No delegations match that search.</p>}</div></div><div className="country-detail"><div className="country-detail-head"><div><div className="eyebrow">{country.group==="P5"?"PERMANENT MEMBER":"ELECTED MEMBER"} · DELEGATION PROFILE</div><h2>{country.name}</h2></div><span className="flag-large">{country.flag}</span></div><p className="country-summary">{country.summary}</p><div className="vote-card"><div><span className="eyebrow">UNGA RESOLUTION 79/62</span><b className={"vote "+country.votes.r79.toLowerCase()}>{country.votes.r79}</b><small>December 2024</small></div><div><span className="eyebrow">UNGA RESOLUTION 80/57</span><b className={"vote "+country.votes.r80.toLowerCase()}>{country.votes.r80}</b><small>December 2025</small></div></div><div className="insight-block"><span className="eyebrow">HOW TO APPROACH</span><p>{country.approach}</p></div><div className="insight-block"><span className="eyebrow">POSSIBLE CONCERNS · TEST THESE, DON'T ASSUME</span><div className="tag-row">{country.likelyConcerns.map(x=><span className="tag" key={x}>{x}</span>)}</div></div><div className="question-card"><span className="eyebrow">A QUESTION TO OPEN THE CONVERSATION</span><p>“{country.openingQuestion}”</p><button className="text-btn" onClick={()=>setTab("negotiations")}>Record this conversation <ArrowRight size={14}/></button></div><div className="detail-foot"><span>Evidence basis: {country.confidence.toLowerCase()}</span><span>{notes.filter(n=>n.country===country.name).length} notes saved</span></div></div></div><p className="source-note">Voting summaries refer to the delegations’ recorded votes on the two resolutions. They do not prove support for every clause or for a binding ban. Country-specific concerns above are hypotheses to test in discussion.</p></></TranslateTree>;
}

function Arguments(){return <TranslateTree><><PageTitle eyebrow="THE DEBATE · QUICK RESPONSES" title="Arguments, without the panic." subtitle="A compact response bank. Lead with the principle, acknowledge the concern, then bring the discussion back to a practical question."/><div className="argument-grid">{argumentsBank.map((a,i)=><article className="argument-card" key={a.id}><div className="argument-top"><span className={a.side==="Panama"?"side-label panama":"side-label counter"}>{a.side==="Panama"?"PANAMA'S LINE":"ARGUMENT TO EXPECT"}</span><span className="argument-id">{a.id}</span></div><h3>{a.title}</h3><div className="argument-part"><b>{a.side==="Panama"?"POSITION":"THE CLAIM"}</b><p>{a.claim}</p></div><div className="argument-part response"><b>RESPONSE</b><p>{a.response}</p></div><div className="argument-question"><CircleHelp size={15}/><span>{a.question}</span></div></article>)}</div></></TranslateTree>}

function Proposals(){return <TranslateTree><><PageTitle eyebrow="NEGOTIATING TEXT · PANAMA" title="Three proposals. One coherent position." subtitle="Keep the core principle firm, the legal protection precise, and the institutional initiative complementary."/><div className="proposal-stack">{proposals.map(p=><article className="proposal-card" key={p.id}><div className="proposal-index">{p.id}</div><div className="proposal-content"><div className="proposal-meta"><span className="eyebrow">PROPOSAL {p.id}</span><span className="proposal-status">{p.status}</span></div><h2>{p.title}</h2><p className="proposal-detail">{p.detail}</p><div className="proposal-elements">{p.elements.map(e=><div key={e}><Check size={15}/><span>{e}</span></div>)}</div><div className="flexibility"><b>NEGOTIATION NOTE</b><p>{p.flexibility}</p></div></div></article>)}</div><div className="separate-note"><Shield size={18}/><div><b>Separate initiative: Safe Schools Declaration</b><p>Encourage wider endorsement and implementation as a voluntary political commitment. Do not make the legally grounded protection proposal conditional on endorsement.</p></div></div></></TranslateTree>}

function Negotiations({notes,selected,setSelected,newNote,setNewNote,newStatus,setNewStatus,addNote,removeNote}:{notes:Note[];selected:string;setSelected:(s:string)=>void;newNote:string;setNewNote:(s:string)=>void;newStatus:string;setNewStatus:(s:string)=>void;addNote:()=>void;removeNote:(id:string)=>void}){
  const statusCounts=["Supportive","Open / undecided","Concerned","Not approached"].map(s=>({s,n:notes.filter(x=>x.status===s).length}));
  return <TranslateTree><><PageTitle eyebrow="LIVE DIPLOMACY · PRIVATE NOTES" title="Track the conversations." subtitle="Record what delegations actually say. Keep your assumptions separate from confirmed commitments."/><div className="negotiation-layout"><section className="panel note-form-panel"><div className="eyebrow">NEW CONVERSATION NOTE</div><h3>Log a delegation</h3><label>Country<select value={selected} onChange={e=>setSelected(e.target.value)}>{countries.map(c=><option key={c.name}>{c.name}</option>)}</select></label><label>Current position<select value={newStatus} onChange={e=>setNewStatus(e.target.value)}>{["Not approached","Supportive","Open / undecided","Concerned"].map(s=><option key={s}>{s}</option>)}</select></label><label>What did they say?<textarea value={newNote} onChange={e=>setNewNote(e.target.value)} placeholder="Record their actual position, objections, proposed wording or next step…"/></label><button className="primary-btn full" onClick={addNote} disabled={!newNote.trim()}><Plus size={16}/> Save conversation note</button><p className="muted-note">Export a JSON file and send it to your binôme. They can import it here; their own notes are kept and combined with yours.</p></section><section className="panel tracker-panel"><div className="panel-heading"><div><div className="eyebrow">COALITION PICTURE</div><h3>Recorded positions</h3></div><span className="progress-count">{notes.length} entries</span></div><div className="status-grid">{statusCounts.map(x=><div className="status-box" key={x.s}><strong>{x.n}</strong><span>{x.s}</span></div>)}</div><div className="note-feed-head"><b>Recent notes</b><span>Newest first</span></div><div className="note-feed">{notes.length===0?<div className="empty-state"><ClipboardList size={25}/><b>No conversations recorded yet</b><span>Your notes will appear here after your first negotiation.</span></div>:notes.map(n=><article className="saved-note" key={n.id}><div className="saved-note-top"><b>{n.country}</b><span className="note-status">{n.status}</span><time>{n.updated}</time><button onClick={()=>removeNote(n.id)} aria-label="Delete note"><X size={14}/></button></div><p>{n.note}</p></article>)}</div></section></div></></TranslateTree>;
}

function Briefing({showSources,setShowSources}:{showSources:boolean;setShowSources:(v:boolean)=>void}){return <TranslateTree><><PageTitle eyebrow="BEFORE YOU SPEAK · LEGAL AND PROCEDURAL" title="The details that keep you credible." subtitle="A short reference sheet for the moments when a negotiation turns technical."/><div className="briefing-grid">{legalNotes.map((n,i)=><article className="brief-card" key={n.title}><span className="brief-number">0{i+1}</span><h3>{n.title}</h3><p>{n.text}</p></article>)}</div><section className="panel phrases-panel"><div className="panel-heading"><div><div className="eyebrow">DIPLOMATIC LANGUAGE</div><h3>Useful phrases in the room</h3></div><MessageSquare size={18}/></div>{phrases.map((p,i)=><div className="phrase-row" key={p}><span>0{i+1}</span><p>“{p}”</p><button onClick={()=>navigator.clipboard?.writeText(p)} title="Copy phrase">Copy</button></div>)}</section><section className="panel"><button className="source-toggle" onClick={()=>setShowSources(!showSources)}><div><div className="eyebrow">SOURCE DISCIPLINE</div><h3>What is evidence, and what is inference?</h3></div><ChevronDown className={showSources?"rotated":""}/></button>{showSources&&<div className="source-content"><p><b>Recorded evidence:</b> the two UN General Assembly voting records summarised in the delegation profiles, the UN Charter provisions listed above, and the CWMUN Security Council I background guide supplied for preparation.</p><p><b>Strategic inference:</b> suggested approaches, possible concerns and opening questions. These are prompts for discussion, not official statements by the countries concerned.</p><p><b>Important limitation:</b> a vote for or against a resolution is not proof of support for every possible restriction, treaty or implementation mechanism. Ask delegations directly.</p></div>}</section><div className="reference-footer"><FileText size={17}/><div><b>Primary preparation document</b><span>CWMUN Security Council I Background Guide · Paris 2026 (user-supplied PDF)</span></div></div></></TranslateTree>}

export default App;