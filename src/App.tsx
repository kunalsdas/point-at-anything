import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { ThemeProvider } from '@openuidev/react-ui';
import QRCode from 'qrcode';
import { streamApp, appTitle, MODEL, type Turn } from './lib/model';
import { firstTurnText, followUpText, LANGS, type LangCode } from './lib/prompt';
import { saveApp, loadApp, appUrl, toJpeg } from './lib/store';
import { library, StageContext, HostContext } from './lib/library';
import { makeTheme } from './lib/theme';
import { Icon } from './components/Icon';
import { Camera } from './components/Camera';
import { listThings, getThing, upsertThing, removeThing, newThingId, upcomingToday, type Thing } from './lib/things';
import { normTime, reminderIcs, downloadIcs, scheduleToday, notify, readTimer, writeTimer, type RunningTimer } from './lib/actions';
import { accentFromPhoto } from './lib/color';
import { watchLive, pushLive, deviceName, type LiveEvent } from './lib/live';
import { SAMPLES } from './samples';

const inkTheme = makeTheme('#15140f');

type AppScreen = { kind: 'app'; photo: string; b64: string; thingId: string; shared?: string; savedTitle?: string; program?: string; lang?: LangCode; state?: Record<string, unknown> };
type Screen = { kind: 'home' } | AppScreen | { kind: 'loading-shared' } | { kind: 'missing' };

type SpeechRec = { lang: string; interimResults: boolean; maxAlternatives: number; start(): void; onresult: (e: { results: ArrayLike<{ isFinal: boolean } & ArrayLike<{ transcript: string }>> }) => void; onend: () => void; onerror: () => void };
const SPEECH: Record<string, string> = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN', ta: 'ta-IN', mr: 'mr-IN', bn: 'bn-IN', te: 'te-IN', es: 'es-ES', ja: 'ja-JP' };
const ago = (at: number, now: number) => { const m = Math.round((now - at) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
const sharedId = () => location.pathname.match(/^\/a\/([a-z0-9]{6,12})$/)?.[1];
const dataUrl = (b64: string) => `data:image/jpeg;base64,${b64}`;
const fmtLeft = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60; return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`; };

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => (sharedId() ? { kind: 'loading-shared' } : { kind: 'home' }));
  const [timer, setTimer] = useState<RunningTimer | null>(readTimer);
  const [now, setNow] = useState(Date.now());
  const [toast, setToast] = useState('');
  const fired = useRef<number | null>(null);

  // Shared sticker links: /a/<id>
  useEffect(() => {
    const id = sharedId();
    if (!id) return;
    loadApp(id).then((a) => {
      if (!a) return setScreen({ kind: 'missing' });
      const local = listThings().find((t) => t.stickerId === id) ?? getThing('s_' + id);
      setScreen({ kind: 'app', photo: dataUrl(a.thumb), b64: a.thumb, thingId: local?.id ?? 's_' + id, shared: id, savedTitle: a.title, program: a.program, lang: a.lang as LangCode, state: local?.state });
    }).catch(() => setScreen({ kind: 'missing' }));
  }, []);

  // Live timer tick + alert when it ends.
  useEffect(() => {
    if (!timer) return;
    const iv = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [timer]);
  useEffect(() => {
    if (timer && now >= timer.endsAt && fired.current !== timer.endsAt) {
      fired.current = timer.endsAt;
      notify('Time’s up', timer.label);
    }
  }, [now, timer]);

  const say = useCallback((m: string) => { setToast(m); setTimeout(() => setToast((t) => (t === m ? '' : t)), 5200); }, []);
  const startTimer = useCallback((t: RunningTimer) => { writeTimer(t); setTimer(t); setNow(Date.now()); }, []);
  const stopTimer = () => { writeTimer(null); setTimer(null); };

  const start = async (blob: Blob) => {
    const b64 = await toJpeg(blob, 1024);
    history.pushState(null, '', '/');
    setScreen({ kind: 'app', photo: dataUrl(b64), b64, thingId: newThingId() });
  };
  const openThing = (t: Thing) => setScreen({ kind: 'app', photo: dataUrl(t.photo || t.thumb.split(',')[1]), b64: t.photo || t.thumb.split(',')[1], thingId: t.id, shared: t.stickerId, savedTitle: t.title, program: t.program, lang: t.lang as LangCode, state: t.state });
  const goHome = () => { history.pushState(null, '', '/'); setScreen({ kind: 'home' }); };

  return (
    <ThemeProvider mode="light" lightTheme={inkTheme}>
      <div className={`shell is-${screen.kind}`}>
        <header className="top">
          <button className="brand" onClick={goHome} aria-label="Point, home"><Logo /> <span>Point</span></button>
          {timer && (
            <div className={`timer ${now >= timer.endsAt ? 'done' : ''}`} role="timer" aria-live="polite">
              <span className="t-ring"><Icon name="timer" size={15} /></span>
              <span className="t-label">{timer.label}</span>
              <b>{now >= timer.endsAt ? 'Done' : fmtLeft(timer.endsAt - now)}</b>
              <button onClick={stopTimer} aria-label="Stop timer"><Icon name="x" size={14} /></button>
            </div>
          )}
          {screen.kind !== 'home' ? <button className="btn ghost sm top-new" onClick={goHome}><Icon name="camera" size={16} /><span>Point at something else</span></button> : <span className="top-note">Every object deserves an app</span>}
        </header>
        {screen.kind === 'home' && <Home onPhoto={start} onOpen={openThing} timer={timer} now={now} />}
        {screen.kind === 'app' && <AppView key={screen.thingId + (screen.program ? 'p' : '')} {...screen} onNew={goHome} onTimer={startTimer} say={say} timer={timer} now={now} />}
        {screen.kind === 'loading-shared' && <div className="center-note"><span className="spin" /> Opening this object's app…</div>}
        {screen.kind === 'missing' && <div className="center-note">This sticker's app wasn't found. <button className="link" onClick={goHome}>Make a new one</button></div>}
        <footer className="foot"><span><b>Point</b> · generative UI with <a href="https://www.openui.com" target="_blank" rel="noopener">OpenUI</a> + Gemini</span><span>Answers can be wrong: check anything safety-critical.</span></footer>
      </div>
      {toast && <div className="toast" role="status"><Icon name="spark" size={16} /><span>{toast}</span></div>}
    </ThemeProvider>
  );
}

function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="12" r="3.2" fill="#ff5a1f" />
    </svg>
  );
}

// ------------------------------------------------------------------- home ---
type Demo = { src: string; ar: number; from: string; kind: string; title: string; icon: string; action: string; alert?: boolean; marks: [number, number, number, number, string][] };
const DEMOS: Demo[] = [
  { src: '/samples/jp-washer.jpg', ar: 4 / 3, from: '日本語 → English', kind: 'Washing machine', title: 'Run a wash you can\u2019t read', icon: 'timer', action: 'Start 35 min wash',
    marks: [[100, 30, 400, 250, 'Water level'], [80, 270, 420, 500, 'Soak · Soft'], [140, 570, 500, 780, 'Wash · Rinse · Spin'], [500, 210, 720, 510, 'Quick spin-dry'], [530, 560, 710, 830, 'My settings']] },
  { src: '/samples/ru-medicine.jpg', ar: 1920 / 877, from: 'Русский → English', kind: 'Medicine box', title: 'Paracetamol, 20 tablets', icon: 'bell', action: 'Remind me 8 AM · 2 PM · 8 PM',
    marks: [[190, 395, 290, 680, 'Paracetamol'], [200, 830, 260, 895, '20 tablets'], [575, 395, 645, 600, 'Store below 25 °C']] },
  { src: '/samples/medicine.jpg', ar: 4 / 3, from: 'English → हिन्दी', kind: 'दवा की पट्टी', title: 'Neorelax MR', icon: 'bell', action: 'समाप्त 05/2020: यह न लें', alert: true,
    marks: [[605, 140, 680, 360, 'दवा का नाम'], [270, 110, 420, 330, 'संरचना'], [220, 380, 350, 640, 'चेतावनी'], [230, 690, 710, 830, 'बैच · समाप्ति']] },
];

function DemoStage({ onPick, onFile }: { onPick: () => void; onFile: (f: File) => void }) {
  const [i, setI] = useState(0);
  const [drag, setDrag] = useState(false);
  useEffect(() => { const iv = setInterval(() => setI((n) => (n + 1) % DEMOS.length), 6500); return () => clearInterval(iv); }, []);
  const d = DEMOS[i];
  return (
    <div className={`demo ${drag ? 'drag' : ''}`} onClick={onPick} role="button" tabIndex={0} aria-label="Take or choose a photo"
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onPick(); }}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
      onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) onFile(f); }}>
      <img className="stage-bg" src={d.src} alt="" key={'bg' + i} />
      <div className="demo-top"><span className="glass-pill"><span className="live-dot" />{d.from}</span><span className="demo-dots">{DEMOS.map((_, k) => <i key={k} className={k === i ? 'on' : ''} />)}</span></div>
      <div className="stage-fit">
        <div className="stage-frame" key={i} style={{ ['--ar' as string]: d.ar }}>
          <img src={d.src} alt="" />
          {d.marks.map(([y0, x0, y1, x1, tag], k) => (
            <span key={k} className="op-mark demo-mark" style={{ top: `${y0 / 10}%`, left: `${x0 / 10}%`, height: `${(y1 - y0) / 10}%`, width: `${(x1 - x0) / 10}%`, animationDelay: `${350 + k * 170}ms` }}>
              <span className="op-num">{k + 1}</span>
              <span className="demo-tag" style={{ animationDelay: `${500 + k * 170}ms` }}>{tag}</span>
            </span>
          ))}
        </div>
      </div>
      <div className="demo-card" key={'c' + i}>
        <div className="dc-text"><small>{d.kind}</small><b>{d.title}</b></div>
        <span className={`dc-act ${d.alert ? 'alert' : ''}`}><Icon name={d.icon} size={15} />{d.action}</span>
      </div>
      <div className="demo-drop"><Icon name="camera" size={30} stroke={1.6} /><b>Drop the photo here</b></div>
    </div>
  );
}

function Home({ onPhoto, onOpen, timer, now }: { onPhoto: (b: Blob) => void; onOpen: (t: Thing) => void; timer: RunningTimer | null; now: number }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const samplesRef = useRef<HTMLElement>(null);
  const [cam, setCam] = useState(false);
  const [things, setThings] = useState<Thing[]>(listThings);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) onPhoto(f); };
    addEventListener('paste', onPaste);
    return () => removeEventListener('paste', onPaste);
  }, [onPhoto]);

  // Phones get a real viewfinder; laptops get the file picker.
  const pick = () => {
    if (matchMedia('(pointer: coarse)').matches && 'mediaDevices' in navigator) setCam(true);
    else fileRef.current?.click();
  };
  const pickSample = async (src: string) => onPhoto(await (await fetch(src)).blob());
  const status = (t: Thing): [string, string, boolean] => {
    if (timer?.thingId === t.id && now < timer.endsAt) return ['timer', `${fmtLeft(timer.endsAt - now)} left · ${timer.label}`, true];
    const next = upcomingToday(t)[0];
    if (next) return ['bell', `Next reminder today at ${next}`, true];
    if (t.reminders?.length) return ['bell', 'Reminders set', false];
    if (t.stickerId) return ['qr', 'Shared by QR sticker', false];
    const mins = Math.round((Date.now() - t.updatedAt) / 60000);
    return ['spark', mins < 60 ? `Opened ${mins || 1} min ago` : mins < 1440 ? `Opened ${Math.round(mins / 60)} h ago` : `Opened ${Math.round(mins / 1440)} d ago`, false];
  };

  return (
    <main className="home">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="live-dot" />Generative UI for the physical world</p>
          <h1>Point at anything.<br /><em>Get its app.</em></h1>
          <p className="lede">Show Point a washing machine, a medicine box or a sign, in any language. In seconds you get the app it should have come with: drawn on your photo, with its timers, reminders and calls ready to tap.</p>
          <div className="cta">
            <button className="btn primary lg" onClick={pick}><Icon name="camera" /> Point the camera</button>
            <button className="btn ghost lg" onClick={() => samplesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Try a real photo <Icon name="down" size={16} /></button>
          </div>
          <ul className="proof">
            <li><Icon name="tap" size={16} />Drawn on the object</li>
            <li><Icon name="timer" size={16} />Timers, reminders, calls</li>
            <li><Icon name="globe" size={16} />9 languages</li>
            <li><Icon name="users" size={16} />One live app per QR sticker</li>
          </ul>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} />
        </div>
        <DemoStage onPick={pick} onFile={onPhoto} />
      </section>
      {cam && <Camera onShot={(b) => { setCam(false); onPhoto(b); }} onGallery={() => { setCam(false); fileRef.current?.click(); }} onClose={() => setCam(false)} />}

      {things.length > 0 && (
        <section className="block" aria-labelledby="shelfTitle">
          <div className="sec-head"><h2 id="shelfTitle">My things</h2><p>Every object you point at keeps its app, its choices and its timers.</p></div>
          <ul className="things">
            {things.map((t) => {
              const [icon, text, live] = status(t);
              return (
                <li key={t.id}>
                  <button className="thing" onClick={() => onOpen(t)}>
                    <img src={t.thumb} alt="" />
                    <span className="th-body"><b>{t.title}</b><span className={`th-status ${live ? 'live' : ''}`}><Icon name={icon} size={14} /><span>{text}</span></span></span>
                  </button>
                  <button className="th-x" aria-label={`Forget ${t.title}`} onClick={() => { removeThing(t.id); setThings(listThings()); }}><Icon name="x" size={14} /></button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="block" ref={samplesRef} aria-labelledby="samplesTitle">
        <div className="sec-head"><h2 id="samplesTitle">Try it on a real photo</h2><p>Tap one and watch its app being written, live.</p></div>
        <ul className="samples">
          {SAMPLES.map((s) => (
            <li key={s.key}>
              <button className="sample" onClick={() => pickSample(s.src)} title={s.credit}>
                <img src={s.src} alt="" loading="lazy" />
                <span className="s-text"><b>{s.name}</b><span>{s.job}</span></span>
                <span className="s-go"><Icon name="send" size={16} /></span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="block">
        <div className="sec-head"><h2>Not a chat. Its app.</h2><p>Every answer is an interface for the exact thing in front of you.</p></div>
        <ol className="steps">
          <li><span className="step-n">1</span><h3>Point</h3><p>Photograph any object, label or sign, or paste or drop a photo.</p></li>
          <li><span className="step-n">2</span><h3>Get its app</h3><p>Gemini writes it in OpenUI Lang and it streams onto your photo: real parts marked, live decisions, actions ready to tap.</p></li>
          <li><span className="step-n">3</span><h3>Keep and share it</h3><p>It stays in My things with everything you chose. Stick its QR on the object and everyone who scans it shares one live app.</p></li>
        </ol>
      </section>
    </main>
  );
}

// OpenUI Lang, lightly coloured for the code view.
const TOKENS = /("(?:[^"\\]|\\.)*")|(@[A-Za-z]+)|(\$[A-Za-z_]\w*)|(\b[A-Z][A-Za-z]*(?=\())|(^\s*[a-z][A-Za-z0-9_]*(?=\s*=))/gm;
function highlight(src: string): ReactNode[] {
  const out: ReactNode[] = []; let last = 0; let k = 0;
  for (const m of src.matchAll(TOKENS)) {
    if (m.index! > last) out.push(src.slice(last, m.index));
    const cls = m[1] ? 'tk-s' : m[2] ? 'tk-a' : m[3] ? 'tk-v' : m[4] ? 'tk-c' : 'tk-n';
    out.push(<span key={k++} className={cls}>{m[0]}</span>);
    last = m.index! + m[0].length;
  }
  out.push(src.slice(last));
  return out;
}

// ----------------------------------------------------------------- app view ---
function AppView(p: AppScreen & { onNew: () => void; onTimer: (t: RunningTimer) => void; say: (m: string) => void; timer: RunningTimer | null; now: number }) {
  const [lang, setLang] = useState<LangCode>(p.lang ?? (localStorage.getItem('lang') as LangCode) ?? 'en');
  const [program, setProgram] = useState(p.program ?? '');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [ms, setMs] = useState<number | null>(null);
  const [stack, setStack] = useState<Turn[]>([]);
  const [back, setBack] = useState<string[]>([]);
  const [isMain, setIsMain] = useState(true);
  const [savedId, setSavedId] = useState<string | undefined>(p.shared);
  const [sticker, setSticker] = useState(false);
  const [accent, setAccent] = useState('#d9481a');
  const [initialState, setInitialState] = useState<Record<string, unknown> | undefined>(p.state);
  const [events, setEvents] = useState<LiveEvent[]>([]);
  const [remount, setRemount] = useState(0);
  const [code, setCode] = useState(false);
  const [ask, setAsk] = useState('');
  const [listening, setListening] = useState(false);
  const [tick, setTick] = useState(Date.now());
  const stateRef = useRef<Record<string, unknown>>(p.state ?? {});
  const eventsRef = useRef<LiveEvent[]>([]);
  const liveTimer = useRef<number | undefined>(undefined);
  const codeRef = useRef<HTMLPreElement>(null);
  const abort = useRef<AbortController | null>(null);
  const saveTimer = useRef<number | undefined>(undefined);
  const [marksEl, setMarksEl] = useState<HTMLDivElement | null>(null);
  const [dockEl, setDockEl] = useState<HTMLDivElement | null>(null);
  const [ar, setAr] = useState(4 / 3);
  const langName = LANGS.find((l) => l.code === lang)!.name;

  useEffect(() => { accentFromPhoto(p.photo).then(setAccent).catch(() => {}); }, [p.photo]);

  // Shared objects: everyone who scans the sticker sees the same choices, timers and activity.
  useEffect(() => {
    if (!savedId) return;
    return watchLive(savedId, (l, mine) => {
      eventsRef.current = l.events ?? []; setEvents(eventsRef.current);
      if (mine) return;
      if (JSON.stringify(l.state ?? {}) !== JSON.stringify(stateRef.current)) {
        stateRef.current = l.state ?? {};
        upsertThing({ id: p.thingId, state: stateRef.current });
        setBack([]); setIsMain(true); setInitialState(stateRef.current); setRemount((n) => n + 1);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedId]);
  const share = (extra?: LiveEvent) => {
    if (!savedId) return;
    if (extra) { eventsRef.current = [...eventsRef.current, extra].slice(-20); setEvents(eventsRef.current); }
    clearTimeout(liveTimer.current);
    liveTimer.current = window.setTimeout(() => pushLive(savedId, stateRef.current, eventsRef.current).catch(() => {}), extra ? 0 : 400);
  };
  useEffect(() => {
    if (!events.some((e) => e.endsAt && e.endsAt > Date.now())) return;
    const iv = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(iv);
  }, [events]);
  useEffect(() => { if (code && codeRef.current) codeRef.current.scrollTop = codeRef.current.scrollHeight; }, [program, code]);

  const remember = async (main: string, l: LangCode) => {
    const thumb = 'data:image/jpeg;base64,' + (await toJpeg(await (await fetch(p.photo)).blob(), 240, 0.7));
    const photo = p.b64.length > 120_000 ? await toJpeg(await (await fetch(p.photo)).blob(), 640, 0.75) : p.b64;
    upsertThing({ id: p.thingId, title: appTitle(main), thumb, photo, program: main, lang: l, stickerId: savedId });
  };

  const run = async (turns: Turn[], main: boolean) => {
    abort.current?.abort();
    const ac = new AbortController(); abort.current = ac;
    setStreaming(true); setError(''); setMs(null); setIsMain(main);
    if (main) setInitialState(undefined);
    const t0 = performance.now();
    try {
      const out = await streamApp(turns, setProgram, ac.signal);
      if (ac.signal.aborted) return;
      setStack([...turns, { role: 'model', text: out }]);
      setMs(Math.round(performance.now() - t0));
      if (main && out) remember(out, lang).catch(() => {});
    } catch (e) {
      if (!ac.signal.aborted) setError(String((e as Error).message ?? e).slice(0, 300));
    } finally {
      if (!ac.signal.aborted) setStreaming(false);
    }
  };

  const firstTurn = (l: string): Turn => ({ role: 'user', text: firstTurnText(l), imageB64: p.b64 });

  useEffect(() => {
    if (p.program) {
      setStack([firstTurn(langName), { role: 'model', text: p.program }]);
      upsertThing({ id: p.thingId, ...(getThing(p.thingId) ? {} : { title: p.savedTitle ?? appTitle(p.program), thumb: p.photo, photo: p.b64, program: p.program, lang, stickerId: p.shared }) });
      return;
    }
    run([firstTurn(langName)], true);
    return () => abort.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showMain = () => { if (!back.length) return; setProgram(back[0]); setBack([]); setIsMain(true); setInitialState(getThing(p.thingId)?.state); };

  const onAction = (e: ActionEvent) => {
    const params = (e.params ?? {}) as Record<string, unknown>;
    switch (e.type) {
      case 'open_url': { const u = params.url as string | undefined; if (u) window.open(u, '_blank', 'noopener'); return; }
      case 'Call': { const n = String(params.number ?? '').replace(/[^\d+]/g, ''); if (n) location.href = `tel:${n}`; return; }
      case 'Timer': {
        const minutes = Math.max(0.1, Number(params.minutes) || 0);
        const label = String(params.label ?? 'Timer');
        const endsAt = Date.now() + minutes * 60_000;
        p.onTimer({ label, minutes, endsAt, thingId: p.thingId });
        share({ kind: 'timer', text: `started ${label} (${minutes} min)`, at: Date.now(), who: deviceName(), endsAt, label });
        notify('Timer started', `${label} · ${minutes} min`).catch(() => {});
        p.say(`Timer started: ${label}, ${minutes} min. It keeps running even if you leave this page.`);
        return;
      }
      case 'Remind': {
        const title = String(params.title ?? appTitle(program));
        const times = ((params.times as string[]) ?? []).map(normTime).filter((x): x is string => !!x);
        const days = Math.max(1, Math.min(90, Math.round(Number(params.days) || 1)));
        const note = String(params.note ?? '');
        if (!times.length) { p.say('That reminder had no readable times.'); return; }
        downloadIcs(title, reminderIcs(title, times, days, note));
        scheduleToday(title, times, note);
        const t = getThing(p.thingId);
        share({ kind: 'remind', text: `set ${title} reminders at ${times.join(', ')} for ${days} day${days > 1 ? 's' : ''}`, at: Date.now(), who: deviceName() });
        upsertThing({ id: p.thingId, reminders: [...(t?.reminders ?? []), { title, times, days, note, from: Date.now() }] });
        notify('Reminders set', `${title}: ${times.join(', ')} for ${days} day${days > 1 ? 's' : ''}`).catch(() => {});
        p.say(`Reminders set for ${times.join(' and ')}, ${days} day${days > 1 ? 's' : ''}. Open the calendar file to add phone alarms.`);
        return;
      }
    }
    if (e.type !== 'continue_conversation' || streaming) return;
    const msg = e.humanFriendlyMessage ?? 'Continue';
    if (/^show the main app again$/i.test(String(params.message ?? msg)) && back.length) { showMain(); return; }
    setBack((b) => [...b, program]);
    run([...stack, { role: 'user', text: followUpText(msg, params.context, e.formState, langName) }], false);
  };

  const onStateUpdate = (state: Record<string, unknown>) => {
    if (!isMain || streaming) return;
    stateRef.current = state; share();
    clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => upsertThing({ id: p.thingId, state }), 500);
  };

  const askObject = (q: string) => {
    q = q.trim(); if (!q || streaming) return;
    setAsk('');
    setBack((b) => [...b, program]);
    run([...stack, { role: 'user', text: followUpText(q, 'The user asked this directly, by voice or typing.', stateRef.current, langName) }], false);
  };
  const listen = () => {
    const SR = (window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec }).SpeechRecognition
      ?? (window as unknown as { webkitSpeechRecognition?: new () => SpeechRec }).webkitSpeechRecognition;
    if (!SR) { p.say('Voice needs Chrome or Edge. You can type your question instead.'); return; }
    const r = new SR();
    r.lang = SPEECH[lang]; r.interimResults = true; r.maxAlternatives = 1;
    let final = '';
    r.onresult = (ev) => { const res = ev.results[ev.results.length - 1]; setAsk(res[0].transcript); if (res.isFinal) final = res[0].transcript; };
    r.onend = () => { setListening(false); if (final) askObject(final); };
    r.onerror = () => setListening(false);
    setListening(true); r.start();
  };

  const changeLang = (l: LangCode) => {
    setLang(l); localStorage.setItem('lang', l);
    setBack([]); setSavedId(undefined);
    run([firstTurn(LANGS.find((x) => x.code === l)!.name)], true);
  };

  const save = async () => {
    if (savedId) { setSticker(true); return; }
    const main = back[0] ?? program;
    const thumb = await toJpeg(await (await fetch(p.photo)).blob(), 480, 0.7);
    const id = await saveApp({ title: appTitle(main), program: main, lang, thumb });
    setSavedId(id); upsertThing({ id: p.thingId, stickerId: id });
    pushLive(id, stateRef.current, []).catch(() => {});
    history.replaceState(null, '', `/a/${id}`); setSticker(true);
  };

  const lastTitle = useRef(p.savedTitle ?? '');
  const fresh = program ? appTitle(program) : '';
  if (fresh && fresh !== 'Untitled object' && isMain) lastTitle.current = fresh;
  const title = lastTitle.current || (fresh && fresh !== 'Untitled object' ? fresh : 'Reading the object…');
  const theme = useMemo(() => makeTheme(accent), [accent]);
  const host = useMemo(() => ({ timer: p.timer, now: p.now }), [p.timer, p.now]);
  const stage = useMemo(() => ({ photo: p.photo, marks: marksEl, dock: dockEl }), [p.photo, marksEl, dockEl]);
  const goBack = () => { const prev = back[back.length - 1]; setBack(back.slice(0, -1)); setProgram(prev); if (back.length === 1) { setIsMain(true); setInitialState(getThing(p.thingId)?.state); } };
  const kicker = streaming ? (lastTitle.current ? 'Writing its app' : 'Point is looking') : p.shared ? 'This object has an app' : 'Its app';
  const latest = events.slice(-2).reverse();

  return (
    <main className="av" style={{ ['--obj' as string]: accent }}>
      <section className={`stage ${streaming ? 'busy' : ''}`} aria-label="Your photo of the object">
        <img className="stage-bg" src={p.photo} alt="" aria-hidden="true" />
        <div className="stage-top">
          <p className="kicker"><span className="live-dot" />{kicker}</p>
          <h1 className="obj-title">{title}</h1>
          {savedId && (
            <div className="ticker" aria-live="polite">
              {latest.length === 0 ? <span className="tk-row"><Icon name="users" size={14} />Live for everyone who scans its sticker</span>
                : latest.map((e, i) => (
                  <span className="tk-row" key={e.at + i}><Icon name={e.kind === 'timer' ? 'timer' : e.kind === 'remind' ? 'bell' : 'users'} size={14} />
                    <span><b>{e.who}</b> {e.text}{e.endsAt && e.endsAt > tick ? <em> · {fmtLeft(e.endsAt - tick)} left</em> : null}<small> · {ago(e.at, tick)}</small></span></span>
                ))}
            </div>
          )}
        </div>
        <div className="stage-fit">
          <div className="stage-frame" ref={setMarksEl} style={{ ['--ar' as string]: ar }}>
            <img src={p.photo} alt="The object" onLoad={(e) => { const im = e.currentTarget; if (im.naturalWidth) setAr(im.naturalWidth / im.naturalHeight); }} />
            {streaming && <span className="scan" aria-hidden="true" />}
          </div>
        </div>
        <div className="stage-dock" ref={setDockEl} />
      </section>

      <section className="sheet" aria-label="The object's app">
        <header className="sheet-head">
          <div className="sh-meta">
            {back.length > 0 && !streaming && <button className="chip btnlike" onClick={goBack}><Icon name="back" size={15} />Back</button>}
            {streaming ? <span className="chip live"><span className="live-dot" />Writing its app</span>
              : ms != null ? <span className="chip" title={MODEL}>Made in {(ms / 1000).toFixed(1)} s</span> : <span className="chip">Saved in My things</span>}
          </div>
          <div className="sh-tools">
            <label className="lang-pick" title="Language"><Icon name="globe" size={16} />
              <select value={lang} onChange={(e) => changeLang(e.target.value as LangCode)} disabled={streaming} aria-label="Language">
                {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
              </select>
            </label>
            <button className={`icon-btn ${code ? 'on' : ''}`} onClick={() => setCode(!code)} aria-pressed={code} title="See the OpenUI Lang Gemini wrote" aria-label="Show the OpenUI Lang code"><Icon name="code" size={17} /></button>
            <button className="btn primary sm" onClick={save} disabled={streaming || !program}><Icon name="qr" size={16} /><span>{savedId ? 'QR sticker' : 'Share as sticker'}</span></button>
          </div>
        </header>
        {code && (
          <div className="code-wrap">
            <div className="code-head"><span><Icon name="code" size={13} /> OpenUI Lang, written by {MODEL}</span><span>{program.length.toLocaleString()} chars</span></div>
            <pre className="code" ref={codeRef} aria-label="OpenUI Lang source">{program ? highlight(program) : '…'}{streaming && <span className="caret" />}</pre>
          </div>
        )}
        <div className="sheet-body">
          {error && <p className="err">Couldn't make the app: {error} <button className="link" onClick={() => run(stack.length > 1 ? stack.slice(0, -1) : [firstTurn(langName)], stack.length <= 1)}>Try again</button></p>}
          {streaming && <ScanLog program={program} main={isMain} lang={langName} />}
          {program && (
            <ThemeProvider mode="light" lightTheme={theme}>
              <StageContext.Provider value={stage}>
               <HostContext.Provider value={host}>
                <Renderer response={program} library={library} isStreaming={streaming}
                  key={streaming ? 'live' : `done-${program.length}-${isMain}-${remount}`}
                  onAction={onAction} onStateUpdate={onStateUpdate} initialState={isMain ? initialState : undefined} />
               </HostContext.Provider>
              </StageContext.Provider>
            </ThemeProvider>
          )}
        </div>
        <form className="askbar" onSubmit={(e) => { e.preventDefault(); askObject(ask); }}>
          <button type="button" className={`mic ${listening ? 'on' : ''}`} onClick={listen} disabled={streaming} aria-label="Ask by voice"><Icon name="mic" size={18} /></button>
          <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={listening ? 'Listening…' : 'Ask it anything, by voice or typing'} disabled={streaming} aria-label="Ask the object" />
          <button className="send" disabled={streaming || !ask.trim()} aria-label="Ask"><Icon name="send" size={18} /></button>
        </form>
      </section>

      {sticker && savedId && <Sticker id={savedId} title={title} photo={p.photo} onClose={() => setSticker(false)} />}
    </main>
  );
}

/** A live log of what Point is doing, driven by the program as it streams in. */
function ScanLog({ program, main, lang }: { program: string; main: boolean; lang: string }) {
  const [t0] = useState(() => performance.now());
  const [, force] = useState(0);
  useEffect(() => { const iv = setInterval(() => force((n) => n + 1), 100); return () => clearInterval(iv); }, []);
  const secs = ((performance.now() - t0) / 1000).toFixed(1);
  const name = program ? appTitle(program) : '';
  const named = name && name !== 'Untitled object';
  const marks = (program.match(/Marker\(/g) ?? []).length;
  const acts = [...program.matchAll(/@(Timer|Remind|Call)\(/g)].map((m) => ({ Timer: 'a timer', Remind: 'reminders', Call: 'a call button' } as Record<string, string>)[m[1]]);
  const live = /\$[a-z]/i.test(program);
  const steps: [string, boolean][] = main ? [
    [named ? `It\u2019s a ${name}` : 'Looking at the photo', !!named],
    [marks ? `Found ${marks} part${marks > 1 ? 's' : ''} to mark on it` : 'Reading its labels and buttons', marks > 0 && /\n(?!m\d|\s*m\d)\w+\s*=/.test(program.split(/Marker\(/).pop() ?? '')],
    [acts.length ? `Setting up ${[...new Set(acts)].join(' and ')}` : live ? 'Wiring the live answers' : 'Designing its screens', acts.length > 0 || live],
    [`Writing it in ${lang}`, false],
  ] : [['Reading your question', program.length > 0], ['Designing the answer', false]];
  const active = steps.findIndex(([, done]) => !done);
  return (
    <div className="scanlog" aria-live="polite">
      <div className="sl-head"><span className="live-dot" /><b>{main ? 'Point is writing its app' : 'Point is answering'}</b><span className="sl-time">{secs} s</span></div>
      <ol>
        {steps.map(([text, done], i) => (
          <li key={i} className={done ? 'done' : i === active ? 'now' : ''}>
            <span className="sl-mark">{done ? <Icon name="check" size={13} stroke={3} /> : null}</span>{text}
          </li>
        ))}
      </ol>
      <div className="sl-bar"><i style={{ width: `${Math.min(96, 8 + program.length / 40)}%` }} /></div>
    </div>
  );
}

// --------------------------------------------------------------- sticker ---
function Sticker({ id, title, photo, onClose }: { id: string; title: string; photo: string; onClose: () => void }) {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState(false);
  const url = appUrl(id);
  useEffect(() => { QRCode.toDataURL(url, { margin: 0, width: 640, errorCorrectionLevel: 'M', color: { dark: '#15140f', light: '#ffffff' } }).then(setQr); }, [url]);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [onClose]);
  const canShare = typeof navigator.share === 'function';
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="QR sticker" onClick={onClose}>
      <div className="modal-card stk-modal" onClick={(e) => e.stopPropagation()}>
        <button className="stk-close" onClick={onClose} aria-label="Close"><Icon name="x" size={18} /></button>
        <div className="stk-preview">
          <div className="label print-target">
            <div className="lb-top"><Logo /><b>Point</b><span>Scan me</span></div>
            <div className="lb-obj"><img src={photo} alt="" /><b>{title}</b></div>
            <div className="lb-qr">{qr && <img src={qr} alt={`QR code that opens the app for ${title}`} />}<i className="tl" /><i className="tr" /><i className="bl" /><i className="br" /></div>
            <p className="lb-cta">Point your phone camera here<br />for my app</p>
            <p className="lb-small">9 languages · nothing to install · {url.replace(/^https?:\/\//, '')}</p>
          </div>
        </div>
        <div className="stk-side">
          <p className="kicker dark"><span className="live-dot" />Its sticker is ready</p>
          <h2>Stick it on the {title.split(' ').slice(-1)[0].toLowerCase()}.</h2>
          <ul className="stk-points">
            <li><Icon name="camera" size={17} />Anyone who scans it opens this app instantly, in their own language.</li>
            <li><Icon name="users" size={17} />Everyone shares one live app: timers, choices and reminders show up on every phone.</li>
            <li><Icon name="spark" size={17} />Nothing to install, no account.</li>
          </ul>
          <div className="stk-actions">
            <button className="btn primary" onClick={() => window.print()}><Icon name="print" size={17} />Print sticker</button>
            {canShare
              ? <button className="btn" onClick={() => navigator.share({ title, text: `${title}: its app`, url }).catch(() => {})}><Icon name="send" size={17} />Share link</button>
              : <button className="btn" onClick={() => { navigator.clipboard.writeText(url); setCopied(true); }}><Icon name="link" size={17} />{copied ? 'Link copied' : 'Copy link'}</button>}
          </div>
          <a className="stk-url" href={url} target="_blank" rel="noopener">{url}</a>
        </div>
      </div>
    </div>
  );
}
