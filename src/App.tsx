import { useCallback, useEffect, useRef, useState } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { ThemeProvider, createTheme } from '@openuidev/react-ui';
import QRCode from 'qrcode';
import { streamApp, appTitle, MODEL, type Turn } from './lib/model';
import { firstTurnText, followUpText, LANGS, type LangCode } from './lib/prompt';
import { saveApp, loadApp, appUrl, toJpeg } from './lib/store';
import { library, PhotoContext } from './lib/library';
import { listThings, getThing, upsertThing, removeThing, newThingId, upcomingToday, type Thing } from './lib/things';
import { normTime, reminderIcs, downloadIcs, scheduleToday, notify, readTimer, writeTimer, type RunningTimer } from './lib/actions';
import { accentFromPhoto } from './lib/color';
import { watchLive, pushLive, deviceName, type LiveEvent } from './lib/live';
import { SAMPLES } from './samples';

const inkTheme = createTheme({ interactiveAccentDefault: '#1f2a24' } as never);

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
      <div className="shell">
        <header className="top">
          <button className="brand" onClick={goHome} aria-label="Point, home"><Logo /> <span>Point</span></button>
          <span className="top-note">Every object deserves an app.</span>
        </header>
        {screen.kind === 'home' && <Home onPhoto={start} onOpen={openThing} timer={timer} now={now} />}
        {screen.kind === 'app' && <AppView key={screen.thingId + (screen.program ? 'p' : '')} {...screen} onNew={goHome} onTimer={startTimer} say={say} />}
        {screen.kind === 'loading-shared' && <div className="center-note"><span className="spin" /> Opening this object's app…</div>}
        {screen.kind === 'missing' && <div className="center-note">This sticker's app wasn't found. <button className="link" onClick={goHome}>Make a new one</button></div>}
        <footer className="foot">Point · generative UI with <a href="https://www.openui.com" target="_blank" rel="noopener">OpenUI</a> + Gemini · answers can be wrong: check anything safety-critical</footer>
      </div>
      {timer && (
        <div className={`timer ${now >= timer.endsAt ? 'done' : ''}`} role="timer" aria-live="polite">
          <span className="t-icon">⏱</span>
          <span className="t-label">{timer.label}</span>
          <b>{now >= timer.endsAt ? 'Done' : fmtLeft(timer.endsAt - now)}</b>
          <button onClick={stopTimer} aria-label="Stop timer">{now >= timer.endsAt ? 'Close' : 'Stop'}</button>
        </div>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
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
function Home({ onPhoto, onOpen, timer, now }: { onPhoto: (b: Blob) => void; onOpen: (t: Thing) => void; timer: RunningTimer | null; now: number }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [things, setThings] = useState<Thing[]>(listThings);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => { const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/')); if (f) onPhoto(f); };
    addEventListener('paste', onPaste);
    return () => removeEventListener('paste', onPaste);
  }, [onPhoto]);

  const pickSample = async (src: string) => onPhoto(await (await fetch(src)).blob());
  const status = (t: Thing) => {
    if (timer?.thingId === t.id && now < timer.endsAt) return `⏱ ${timer.label} · ${fmtLeft(timer.endsAt - now)} left`;
    const next = upcomingToday(t)[0];
    if (next) return `Next reminder today at ${next}`;
    if (t.reminders?.length) return `${t.reminders.length} reminder set`;
    if (t.stickerId) return 'Has a QR sticker';
    const mins = Math.round((Date.now() - t.updatedAt) / 60000);
    return mins < 60 ? `Opened ${mins || 1} min ago` : mins < 1440 ? `Opened ${Math.round(mins / 60)} h ago` : `Opened ${Math.round(mins / 1440)} d ago`;
  };

  return (
    <main className="home">
      <section className="hero">
        <div className="hero-text">
          <h1>Point at anything.<br /><em>Get its app.</em></h1>
          <p>A washing machine, a bill, a medicine strip, a sign, a machine at work. Show it to Point and the app it should have come with is drawn right on it: tap its real buttons, set its reminders, start its timers, in your language.</p>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => fileRef.current?.click()}><CameraIcon /> Point the camera</button>
            <span className="hint">or drop / paste a photo</span>
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} />
        </div>
        <div className={`viewfinder ${drag ? 'drag' : ''}`} onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) onPhoto(f); }}
          role="button" tabIndex={0} aria-label="Take or choose a photo">
          <span className="corner tl" /><span className="corner tr" /><span className="corner bl" /><span className="corner br" />
          <div className="vf-inner"><CameraIcon big /><span>Tap to point</span></div>
        </div>
      </section>

      {things.length > 0 && (
        <section className="shelf" aria-labelledby="shelfTitle">
          <h2 id="shelfTitle">My things</h2>
          <ul>
            {things.map((t) => (
              <li key={t.id}>
                <button className="thing" onClick={() => onOpen(t)}>
                  <img src={t.thumb} alt="" />
                  <span className="th-title">{t.title}</span>
                  <span className="th-status">{status(t)}</span>
                </button>
                <button className="th-x" aria-label={`Forget ${t.title}`} onClick={() => { removeThing(t.id); setThings(listThings()); }}>×</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="samples" aria-labelledby="samplesTitle">
        <h2 id="samplesTitle">No object nearby? Try one of these real photos</h2>
        <ul>
          {SAMPLES.map((s) => (
            <li key={s.key}>
              <button onClick={() => pickSample(s.src)} title={s.credit}>
                <img src={s.src} alt="" loading="lazy" />
                <span className="s-name">{s.name}</span>
                <span className="s-job">{s.job}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="how">
        <div><b>1</b><h3>Point</h3><p>Photograph any object, label or document.</p></div>
        <div><b>2</b><h3>Get its app</h3><p>Gemini writes a working interface in OpenUI, drawn on your photo and streamed live, with reminders, timers and calls ready to go.</p></div>
        <div><b>3</b><h3>Keep it</h3><p>It stays in My things with everything you ticked. Print a QR sticker and anyone who scans the object gets its app.</p></div>
      </section>
    </main>
  );
}

function CameraIcon({ big = false }: { big?: boolean }) {
  const s = big ? 40 : 18;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={big ? 1.5 : 2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="13.5" r="3.5" />
    </svg>
  );
}

// ----------------------------------------------------------------- app view ---
function AppView(p: AppScreen & { onNew: () => void; onTimer: (t: RunningTimer) => void; say: (m: string) => void }) {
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
  const [accent, setAccent] = useState('#1f2a24');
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
  const theme = createTheme({ interactiveAccentDefault: accent } as never);

  return (
    <main className="appview" style={{ ['--obj' as string]: accent }}>
      <aside className="subject">
        <div className="photo">
          <img src={p.photo} alt="The object" />
          <span className="corner tl" /><span className="corner tr" /><span className="corner bl" /><span className="corner br" />
          {streaming && <span className="scan" aria-hidden="true" />}
        </div>
        <p className="kicker">{p.shared && !streaming ? 'This object has an app' : streaming ? 'Designing its app…' : 'Its app'}</p>
        <h1 className="obj-title">{title}</h1>
        <div className="meta">
          {streaming ? <span className="pill live"><span className="dot" />Generating live</span>
            : ms != null ? <span className="pill">Made in {(ms / 1000).toFixed(1)} s · {MODEL}</span> : <span className="pill">Saved in My things</span>}
          {back.length > 0 && !streaming && <button className="pill btnlike" onClick={() => { const prev = back[back.length - 1]; setBack(back.slice(0, -1)); setProgram(prev); if (back.length === 1) { setIsMain(true); setInitialState(getThing(p.thingId)?.state); } }}>← Back</button>}
        </div>
        <label className="lang">Language
          <select value={lang} onChange={(e) => changeLang(e.target.value as LangCode)} disabled={streaming}>
            {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
          </select>
        </label>
        <div className="subject-actions">
          <button className="btn primary" onClick={save} disabled={streaming || !program}>{savedId ? 'Show QR sticker' : 'Save & make a QR sticker'}</button>
          <button className="btn" onClick={p.onNew}>Point at something else</button>
        </div>
        {savedId && (
          <div className="activity" aria-live="polite">
            <p className="act-head"><span className="dot" /> Shared with everyone who scans its sticker</p>
            {events.length === 0 ? <p className="act-empty">Choices, timers and reminders set here show up on every phone that scans it.</p> : (
              <ul>{events.slice(-3).reverse().map((e, i) => (
                <li key={e.at + i}><b>{e.who}</b> {e.text}{e.endsAt && e.endsAt > tick ? <em> · {fmtLeft(e.endsAt - tick)} left</em> : null}<span> · {ago(e.at, tick)}</span></li>
              ))}</ul>
            )}
          </div>
        )}
        {error && <p className="err">Couldn't make the app: {error} <button className="link" onClick={() => run(stack.length > 1 ? stack.slice(0, -1) : [firstTurn(langName)], stack.length <= 1)}>Try again</button></p>}
      </aside>

      <section className="device" aria-label="The object's app">
        <div className="device-bar"><span className="swatch" style={{ background: accent }} /><span>{title}</span>
          <button className={`codebtn ${code ? 'on' : ''}`} onClick={() => setCode(!code)} aria-pressed={code} title="See the OpenUI Lang Gemini wrote">{'</>'} OpenUI Lang</button></div>
        {code && <pre className="code" ref={codeRef} aria-label="OpenUI Lang source">{program || '…'}{streaming && <span className="caret" />}</pre>}
        <div className="device-screen">
          {!program && streaming && <Skeleton />}
          {program && (
            <ThemeProvider mode="light" lightTheme={theme}>
              <PhotoContext.Provider value={p.photo}>
                <Renderer response={program} library={library} isStreaming={streaming}
                  key={streaming ? 'live' : `done-${program.length}-${isMain}-${remount}`}
                  onAction={onAction} onStateUpdate={onStateUpdate} initialState={isMain ? initialState : undefined} />
              </PhotoContext.Provider>
            </ThemeProvider>
          )}
        </div>
        <form className="askbar" onSubmit={(e) => { e.preventDefault(); askObject(ask); }}>
          <button type="button" className={`mic ${listening ? 'on' : ''}`} onClick={listen} disabled={streaming} aria-label="Ask by voice">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>
          </button>
          <input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder={listening ? 'Listening…' : `Ask the ${title.split(' ').slice(-2).join(' ').toLowerCase()} anything`} disabled={streaming} aria-label="Ask the object" />
          <button className="btn primary" disabled={streaming || !ask.trim()}>Ask</button>
        </form>
      </section>

      {sticker && savedId && <Sticker id={savedId} title={title} photo={p.photo} onClose={() => setSticker(false)} />}
    </main>
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-hidden="true">
      <i style={{ width: '62%', height: 22 }} /><i style={{ width: '40%' }} />
      <i style={{ height: 220, marginTop: 18 }} /><i style={{ height: 44 }} /><i style={{ height: 44 }} />
    </div>
  );
}

// --------------------------------------------------------------- sticker ---
function Sticker({ id, title, photo, onClose }: { id: string; title: string; photo: string; onClose: () => void }) {
  const [qr, setQr] = useState('');
  const url = appUrl(id);
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 560, color: { dark: '#14130f', light: '#ffffff' } }).then(setQr); }, [url]);
  const [copied, setCopied] = useState(false);
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="QR sticker" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="sticker print-target">
          <div className="st-top"><Logo /> <span>Scan me</span></div>
          {qr && <img className="st-qr" src={qr} alt={`QR code for ${title}`} />}
          <p className="st-title">{title}</p>
          <p className="st-sub">Point your phone camera here for my app</p>
          <img className="st-photo" src={photo} alt="" />
        </div>
        <p className="modal-note">Print it and stick it on the object. Anyone who scans it opens this app, in their own language.</p>
        <div className="modal-actions">
          <button className="btn primary" onClick={() => window.print()}>Print sticker</button>
          <button className="btn" onClick={() => { navigator.clipboard.writeText(url); setCopied(true); }}>{copied ? 'Link copied' : 'Copy link'}</button>
          <button className="btn" onClick={onClose}>Done</button>
        </div>
        <p className="modal-url">{url}</p>
      </div>
    </div>
  );
}
