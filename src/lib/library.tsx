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
    add: [Marker, { component: ObjectPhoto, slots: ['Card.children', 'TabItem.content', 'AccordionItem.content'] }],
  },
  actions: { add: [Remind, Timer, Call] },
});
