import { useEffect, useRef, useState } from 'react';
import { Renderer, type ActionEvent } from '@openuidev/react-lang';
import { openuiLibrary } from '@openuidev/react-ui/genui-lib';
import { ThemeProvider, createTheme } from '@openuidev/react-ui';
import QRCode from 'qrcode';
import { streamApp, appTitle, MODEL, type Turn } from './lib/model';
import { firstTurnText, followUpText, LANGS, type LangCode } from './lib/prompt';
import { saveApp, loadApp, appUrl, toJpeg } from './lib/store';
import { SAMPLES } from './samples';

const theme = createTheme({ interactiveAccentDefault: '#1f2a24' } as never);

type Screen =
  | { kind: 'home' }
  | { kind: 'app'; photo: string; b64: string; shared?: string; savedTitle?: string; program?: string; lang?: LangCode }
  | { kind: 'loading-shared' }
  | { kind: 'missing' };

const sharedId = () => location.pathname.match(/^\/a\/([a-z0-9]{6,12})$/)?.[1];

export default function App() {
  const [screen, setScreen] = useState<Screen>(() => (sharedId() ? { kind: 'loading-shared' } : { kind: 'home' }));

  useEffect(() => {
    const id = sharedId();
    if (!id) return;
    loadApp(id).then((a) => {
      if (!a) return setScreen({ kind: 'missing' });
      setScreen({ kind: 'app', photo: `data:image/jpeg;base64,${a.thumb}`, b64: a.thumb, shared: id, savedTitle: a.title, program: a.program, lang: a.lang as LangCode });
    }).catch(() => setScreen({ kind: 'missing' }));
  }, []);

  const start = async (blob: Blob) => {
    const b64 = await toJpeg(blob, 1024);
    setScreen({ kind: 'app', photo: `data:image/jpeg;base64,${b64}`, b64 });
  };

  const goHome = () => { history.pushState(null, '', '/'); setScreen({ kind: 'home' }); };

  return (
    <ThemeProvider mode="light" lightTheme={theme}>
      <div className="shell">
        <header className="top">
          <button className="brand" onClick={goHome} aria-label="Point, home">
            <Logo /> <span>Point</span>
          </button>
          <span className="top-note">Every object deserves an app.</span>
        </header>
        {screen.kind === 'home' && <Home onPhoto={start} />}
        {screen.kind === 'app' && <AppView key={screen.b64.slice(0, 64)} {...screen} onNew={goHome} />}
        {screen.kind === 'loading-shared' && <div className="center-note"><span className="spin" /> Opening this object's app…</div>}
        {screen.kind === 'missing' && <div className="center-note">This sticker's app wasn't found. <button className="link" onClick={goHome}>Make a new one</button></div>}
        <footer className="foot">Point · generative UI with <a href="https://www.openui.com" target="_blank" rel="noopener">OpenUI</a> + Gemini · answers can be wrong: check anything safety-critical</footer>
      </div>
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
function Home({ onPhoto }: { onPhoto: (b: Blob) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
      if (f) onPhoto(f);
    };
    addEventListener('paste', onPaste);
    return () => removeEventListener('paste', onPaste);
  }, [onPhoto]);

  const pickSample = async (src: string) => onPhoto(await (await fetch(src)).blob());

  return (
    <main className="home">
      <section className="hero">
        <div className="hero-text">
          <h1>Point at anything.<br /><em>Get its app.</em></h1>
          <p>A washing machine, a bill, a medicine strip, a menu, a machine at work. Show it to Point and the app it should have come with appears in seconds: buttons that work, steps that match what's in front of you, in your language.</p>
          <div className="hero-actions">
            <button className="btn primary" onClick={() => fileRef.current?.click()}>
              <CameraIcon /> Point the camera
            </button>
            <span className="hint">or drop / paste a photo</span>
          </div>
          <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} />
        </div>
        <div
          className={`viewfinder ${drag ? 'drag' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files[0]; if (f?.type.startsWith('image/')) onPhoto(f); }}
          role="button" tabIndex={0} aria-label="Take or choose a photo"
        >
          <span className="corner tl" /><span className="corner tr" /><span className="corner bl" /><span className="corner br" />
          <div className="vf-inner"><CameraIcon big /><span>Tap to point</span></div>
        </div>
      </section>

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
        <div><b>2</b><h3>Get its app</h3><p>Gemini reads it and writes a working interface in OpenUI, streamed live.</p></div>
        <div><b>3</b><h3>Stick it on</h3><p>Print a QR sticker. Anyone who scans the object gets its app.</p></div>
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
function AppView(p: { photo: string; b64: string; shared?: string; savedTitle?: string; program?: string; lang?: LangCode; onNew: () => void }) {
  const [lang, setLang] = useState<LangCode>(p.lang ?? (localStorage.getItem('lang') as LangCode) ?? 'en');
  const [program, setProgram] = useState(p.program ?? '');
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState('');
  const [ms, setMs] = useState<number | null>(null);
  const [stack, setStack] = useState<Turn[]>([]); // conversation so far (photo turn first)
  const [back, setBack] = useState<string[]>([]); // previous screens for local Back
  const [savedId, setSavedId] = useState<string | undefined>(p.shared);
  const [sticker, setSticker] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const langName = LANGS.find((l) => l.code === lang)!.name;

  const run = async (turns: Turn[]) => {
    abort.current?.abort();
    const ac = new AbortController(); abort.current = ac;
    setStreaming(true); setError(''); setMs(null);
    const t0 = performance.now();
    try {
      const out = await streamApp(turns, setProgram, ac.signal);
      if (ac.signal.aborted) return;
      setStack([...turns, { role: 'model', text: out }]);
      setMs(Math.round(performance.now() - t0));
    } catch (e) {
      if (!ac.signal.aborted) setError(String((e as Error).message ?? e).slice(0, 300));
    } finally {
      if (!ac.signal.aborted) setStreaming(false);
    }
  };

  const firstTurn = (l: string): Turn => ({ role: 'user', text: firstTurnText(l), imageB64: p.b64 });

  useEffect(() => {
    if (p.program) { setStack([firstTurn(langName), { role: 'model', text: p.program }]); return; }
    run([firstTurn(langName)]);
    return () => abort.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onAction = (e: ActionEvent) => {
    if (e.type === 'open_url') { const u = (e.params as { url?: string })?.url; if (u) window.open(u, '_blank', 'noopener'); return; }
    if (e.type !== 'continue_conversation' || streaming) return;
    const msg = e.humanFriendlyMessage ?? 'Continue';
    if (/^show the main app again$/i.test(String((e.params as { message?: string })?.message ?? msg)) && back.length) {
      const prev = back[back.length - 1]; setBack(back.slice(0, -1)); setProgram(prev); return;
    }
    setBack((b) => [...b, program]);
    const ctx = (e.params as { context?: unknown })?.context;
    run([...stack, { role: 'user', text: followUpText(msg, ctx, e.formState, langName) }]);
  };

  const changeLang = (l: LangCode) => {
    setLang(l); localStorage.setItem('lang', l);
    setBack([]); setSavedId(undefined);
    run([firstTurn(LANGS.find((x) => x.code === l)!.name)]);
  };

  const save = async () => {
    if (savedId) { setSticker(true); return; }
    const thumb = await toJpeg(await (await fetch(p.photo)).blob(), 480, 0.7);
    const id = await saveApp({ title: appTitle(program), program, lang, thumb });
    setSavedId(id); history.replaceState(null, '', `/a/${id}`); setSticker(true);
  };

  const title = program ? appTitle(program) : p.savedTitle ?? 'Reading the object…';

  return (
    <main className="appview">
      <aside className="subject">
        <div className="photo">
          <img src={p.photo} alt="The object" />
          <span className="corner tl" /><span className="corner tr" /><span className="corner bl" /><span className="corner br" />
          {streaming && <span className="scan" aria-hidden="true" />}
        </div>
        <p className="kicker">{p.shared ? 'This object has an app' : streaming ? 'Designing its app…' : 'Its app'}</p>
        <h1 className="obj-title">{title}</h1>
        <div className="meta">
          {streaming ? <span className="pill live"><span className="dot" />Generating live</span>
            : ms != null ? <span className="pill">Made in {(ms / 1000).toFixed(1)} s · {MODEL}</span> : null}
          {back.length > 0 && !streaming && <button className="pill btnlike" onClick={() => { const prev = back[back.length - 1]; setBack(back.slice(0, -1)); setProgram(prev); }}>← Back</button>}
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
        {error && <p className="err">Couldn't make the app: {error} <button className="link" onClick={() => run(stack.length ? stack.slice(0, -1).length ? stack.slice(0, -1) : [firstTurn(langName)] : [firstTurn(langName)])}>Try again</button></p>}
      </aside>

      <section className="device" aria-label="The object's app">
        <div className="device-bar"><span>{title}</span><span className="tiny">app</span></div>
        <div className="device-screen">
          {!program && streaming && <Skeleton />}
          {program && (
            // Remount once streaming ends so tabs open on the first one, not the last one streamed in.
            <Renderer key={streaming ? 'live' : `done-${program.length}`} response={program} library={openuiLibrary} isStreaming={streaming} onAction={onAction} />
          )}
        </div>
      </section>

      {sticker && savedId && <Sticker id={savedId} title={title} photo={p.photo} onClose={() => setSticker(false)} />}
    </main>
  );
}

function Skeleton() {
  return (
    <div className="skeleton" aria-hidden="true">
      <i style={{ width: '62%', height: 22 }} /><i style={{ width: '40%' }} />
      <i style={{ height: 120, marginTop: 18 }} /><i style={{ height: 44 }} /><i style={{ height: 44 }} />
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
