// Point's OpenUI library: the stock components plus an on-photo component and
// three real-world actions the model can attach to any button.
import { createContext, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { defineComponent, defineAction, action, useTriggerAction, useFormName, useIsStreaming } from '@openuidev/react-lang';
import { openuiLibrary } from '@openuidev/react-ui/genui-lib';
import { z } from 'zod/v4';

/** The photo the app was generated from, and where the host draws on it: markers go onto the
 *  big photo ("stage") beside the app, the selected part's card into the stage's dock. */
export interface Stage { photo: string; marks: HTMLElement | null; dock: HTMLElement | null }
export const StageContext = createContext<Stage>({ photo: '', marks: null, dock: null });

export const Marker = defineComponent({
  name: 'Marker',
  props: z.object({
    label: z.string().describe('The part\'s name exactly as printed on the object (e.g. "からり脱水", "EXP 05/2020"), or a short description if nothing is printed'),
    box: z.array(z.number()).describe('Where it is in the photo: [ymin, xmin, ymax, xmax], each 0 to 1000'),
    note: z.string().optional().describe('What it is and what to do with it, in one or two short sentences'),
    action: action().optional(),
  }),
  description: 'One numbered marker placed on a real part of the object in the photo: a button, dial, light, sign, label line or warning.',
  component: () => null,
});

type MarkerProps = { label: string; box: number[]; note?: string; action?: unknown };
const clamp = (v: number) => Math.max(0, Math.min(1000, Number.isFinite(v) ? v : 0));

function ObjectPhotoView({ markers, caption }: { markers: { props: MarkerProps }[]; caption?: string }) {
  const { photo, marks, dock } = useContext(StageContext);
  const trigger = useTriggerAction();
  const formName = useFormName();
  const streaming = useIsStreaming();
  const [sel, setSel] = useState(0);
  const items = (markers ?? []).map((m) => m?.props).filter((m): m is MarkerProps => !!m && Array.isArray(m.box) && m.box.length === 4);
  useEffect(() => { if (sel >= items.length) setSel(0); }, [items.length, sel]);
  const cur = items[sel];
  if (!photo) return null;

  const pins = items.map((m, i) => {
    const [y0, x0, y1, x1] = m.box.map(clamp);
    const top = Math.min(y0, y1) / 10, left = Math.min(x0, x1) / 10, h = Math.abs(y1 - y0) / 10, w = Math.abs(x1 - x0) / 10;
    return (
      <button key={i} type="button" className={`op-mark ${i === sel ? 'on' : ''}`} style={{ top: `${top}%`, left: `${left}%`, width: `${w}%`, height: `${h}%`, animationDelay: `${i * 90}ms` }}
        onClick={() => setSel(i)} aria-label={`${i + 1}. ${m.label}`} aria-pressed={i === sel}>
        <span className="op-num">{i + 1}</span>
      </button>
    );
  });
  const card = cur && (
    <div className="op-detail" aria-live="polite" key={sel}>
      <span className="op-badge">{sel + 1}</span>
      <div className="op-text">
        <b>{cur.label}</b>
        {cur.note && <p>{cur.note}</p>}
      </div>
      {cur.action != null && (
        <button type="button" className="op-go" disabled={streaming} onClick={() => trigger(cur.label, formName, cur.action as never)}>Tell me more</button>
      )}
    </div>
  );
  const chips = items.length > 1 && (
    <div className="op-chips" role="tablist" aria-label="Marked parts">
      {items.map((m, i) => (
        <button key={i} type="button" role="tab" aria-selected={i === sel} className={i === sel ? 'on' : ''} onClick={() => setSel(i)}>
          <span>{i + 1}</span>{m.label}
        </button>
      ))}
    </div>
  );

  // Drawn on the big photo beside the app; the app itself only keeps a pointer to it.
  if (marks && dock) {
    return (
      <>
        {createPortal(pins, marks)}
        {createPortal(<>{chips}{card}</>, dock)}
        <p className="op-hint"><span className="op-hint-dot" />{caption || 'Tap a number on the photo to see what that part does.'}</p>
      </>
    );
  }
  return (
    <div className="op">
      <div className="op-stage"><img src={photo} alt="The object" />{pins}</div>
      {caption && <p className="op-caption">{caption}</p>}
      {card}
      {chips}
    </div>
  );
}

export const ObjectPhoto = defineComponent({
  name: 'ObjectPhoto',
  props: z.object({
    markers: z.array(Marker.ref),
    caption: z.string().optional().describe('One line telling the person to tap a number'),
  }),
  description: "The person's own photo of the object, with numbered tappable markers on its real parts. Tapping a marker shows its note and optional action.",
  component: ({ props }) => <ObjectPhotoView markers={props.markers as never} caption={props.caption} />,
});

// ------------------------------------------------------- answer screens ---
/** What the host knows that the app can show live (a running timer). */
export const HostContext = createContext<{ timer: { label: string; endsAt: number } | null; now: number }>({ timer: null, now: 0 });

const TONE_ICON: Record<string, string> = {
  go: 'M20 6L9 17l-5-5', stop: 'M18 6L6 18M6 6l12 12', wait: 'M12 7v5l3 2M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', info: 'M12 16v-4M12 8h.01M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
};
export const Verdict = defineComponent({
  name: 'Verdict',
  props: z.object({
    tone: z.enum(['go', 'stop', 'wait', 'info']).describe('go = yes / allowed / safe; stop = no / not allowed / danger; wait = not yet, a time or condition applies; info = neutral, e.g. asking for inputs'),
    title: z.string().describe('The answer in a few words, e.g. "You can park" or "No parking until 5 PM"'),
    detail: z.string().optional().describe('One short line on why, quoting the rule from the object'),
  }),
  description: 'A big, coloured answer to the person\'s question. Use it for every live decision, computed with ternaries on $variables.',
  component: ({ props }) => (
    <div className={`pv pv-${props.tone}`} key={props.title} role="status" aria-live="polite">
      <span className="pv-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d={TONE_ICON[props.tone] ?? TONE_ICON.info} /></svg></span>
      <span className="pv-text"><b>{props.title}</b>{props.detail && <span>{props.detail}</span>}</span>
    </div>
  ),
});

const KIND_ICON: Record<string, string> = {
  timer: 'M10 2h4M12 14l3-3M12 22a8 8 0 1 0 0-16 8 8 0 0 0 0 16z',
  remind: 'M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0',
  call: 'M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z',
};
function ActionCardView({ title, detail, kind, chips, label, act }: { title: string; detail?: string; kind: string; chips?: string[]; label: string; act?: unknown }) {
  const trigger = useTriggerAction();
  const formName = useFormName();
  const streaming = useIsStreaming();
  const { timer, now } = useContext(HostContext);
  const [clicked, setClicked] = useState(0);
  const norm = (x: string) => x.toLowerCase().replace(/timer|cycle|\s+/g, '');
  const running = kind === 'timer' && !!timer && timer.endsAt > now
    && ((clicked > 0 && timer.endsAt > clicked) || (norm(title).length > 2 && norm(timer.label).length > 2 && (norm(title).includes(norm(timer.label)) || norm(timer.label).includes(norm(title)))));
  const left = running ? Math.max(0, Math.round((timer!.endsAt - now) / 1000)) : 0;
  return (
    <div className={`pa pa-${kind} ${running ? 'running' : ''}`}>
      <span className="pa-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={KIND_ICON[kind] ?? KIND_ICON.timer} /></svg></span>
      <div className="pa-body">
        <b>{title}</b>
        {detail && <p>{detail}</p>}
        {!!chips?.length && <div className="pa-chips">{chips.map((c, i) => <span key={i}>{c}</span>)}</div>}
      </div>
      {running
        ? <span className="pa-live"><i />{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left</span>
        : <button type="button" className="pa-go" disabled={streaming || act == null} onClick={() => { setClicked(Date.now()); trigger(label, formName, act as never); }}>{label}</button>}
    </div>
  );
}
export const ActionCard = defineComponent({
  name: 'ActionCard',
  props: z.object({
    title: z.string().describe('What this does, e.g. "Wash timer" or "Dose reminders"'),
    detail: z.string().optional().describe('One short line, e.g. "Standard wash for a 34L load"'),
    kind: z.enum(['timer', 'remind', 'call']),
    chips: z.array(z.string()).optional().describe('The concrete values, e.g. ["35 min"] or ["8:00 AM", "2:00 PM", "8:00 PM", "3 days"] or ["1800-180-1104"]'),
    label: z.string().describe('Button text, short, e.g. "Start", "Set reminders", "Call"'),
    action: action().describe('@Timer, @Remind or @Call, pre-filled'),
  }),
  description: 'A card for one real action the app performs on the phone (timer, reminders, call), already set up with the values read from the object.',
  component: ({ props }) => <ActionCardView title={props.title} detail={props.detail} kind={props.kind} chips={props.chips} label={props.label} act={props.action} />,
});

// ---------------------------------------------------------------- actions ---
export const Remind = defineAction({
  name: 'Remind',
  description: 'Set real reminders on the person\'s phone: a calendar file with alarms plus notifications. times are 24-hour "HH:MM" strings for each day; days is how many days to repeat (default 1); note is shown in the reminder.',
  params: z.object({ title: z.string(), times: z.array(z.string()), days: z.number().optional(), note: z.string().optional() }),
});
export const Timer = defineAction({
  name: 'Timer',
  description: 'Start a live countdown in the app with an alert when it ends (wash cycle, parking limit, cooling time, soak time).',
  params: z.object({ label: z.string(), minutes: z.number() }),
});
export const Call = defineAction({
  name: 'Call',
  description: 'Phone a number printed on the object (service centre, helpline) or an emergency number.',
  params: z.object({ number: z.string(), label: z.string().optional() }),
});

export const library = openuiLibrary.extend({
  components: {
    add: [Marker, ...[ObjectPhoto, Verdict, ActionCard].map((component) => ({ component, slots: ['Card.children', 'TabItem.content', 'AccordionItem.content'] }))],
  },
  actions: { add: [Remind, Timer, Call] },
});
