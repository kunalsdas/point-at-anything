import { getGenerativeModel, type Content } from 'firebase/ai';
import { ai } from './firebase';
import { SYSTEM_PROMPT } from './prompt';

// The model can be switched with ?model= for testing.
export const MODEL = new URLSearchParams(location.search).get('model') || 'gemini-3.5-flash-lite';

const model = getGenerativeModel(ai, {
  model: MODEL,
  systemInstruction: SYSTEM_PROMPT,
  generationConfig: { temperature: 0.35, maxOutputTokens: 8192 },
});

/** Strip a leading ``` fence if a model wraps its program in one. */
export function cleanProgram(text: string) {
  return text.replace(/^\s*```[a-z-]*\s*\n?/i, '').replace(/\n?```\s*$/i, '');
}

export interface Turn { role: 'user' | 'model'; text: string; imageB64?: string }

function toContents(turns: Turn[]): Content[] {
  return turns.map((t) => ({
    role: t.role,
    parts: [
      ...(t.imageB64 ? [{ type: 'inlineData' as const, inlineData: { mimeType: 'image/jpeg', data: t.imageB64 } }] : []),
      { type: 'text' as const, text: t.text },
    ],
  })) as Content[];
}

/** Gemini sometimes cuts a stream off mid-way when it is overloaded (the SDK reports a parse failure). */
const retryable = (e: unknown) => /parse-failed|Failed to parse stream|overloaded|RESOURCE_EXHAUSTED|429|503|UNAVAILABLE/i.test(String((e as Error)?.message ?? e));

/** Stream an app program; onText receives the full program so far. Returns the final program. */
export async function streamApp(turns: Turn[], onText: (program: string) => void, signal?: AbortSignal): Promise<string> {
  // Hard limits so the UI never hangs: 40 s to the first token, 120 s in total.
  const ac = new AbortController();
  const stop = () => ac.abort();
  signal?.addEventListener('abort', stop);
  let first = false;
  const firstTimer = setTimeout(() => { if (!first) ac.abort(new Error('The model took too long to start. Please try again.')); }, 40_000);
  const totalTimer = setTimeout(() => ac.abort(new Error('The model took too long. Please try again.')), 120_000);
  // What is on screen. A retry restarts the program, so it only replaces this once it has caught up.
  let best = '';
  try {
    for (let attempt = 0; ; attempt++) {
      let out = '';
      try {
        const res = await model.generateContentStream({ contents: toContents(turns) }, { signal: ac.signal } as never);
        for await (const chunk of res.stream) {
          if (ac.signal.aborted) break;
          first = true;
          out += chunk.text();
          const p = cleanProgram(out);
          if (attempt === 0 || p.length >= best.length) { best = p; onText(p); }
        }
        if (ac.signal.aborted && !signal?.aborted) throw ac.signal.reason ?? new Error('Stopped');
        return cleanProgram(out);
      } catch (e) {
        if (ac.signal.aborted && !signal?.aborted && ac.signal.reason instanceof Error) throw ac.signal.reason;
        if (ac.signal.aborted || !retryable(e)) throw e;
        if (attempt >= 2) {
          if (best.length > 600) return best; // Keep a mostly complete app rather than nothing.
          throw new Error('Gemini is busy right now. Please try again in a moment.');
        }
        console.warn(`Stream cut off (attempt ${attempt + 1}), retrying`, e);
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
  } finally {
    clearTimeout(firstTimer); clearTimeout(totalTimer);
    signal?.removeEventListener('abort', stop);
  }
}

/** The object's name, read from the first CardHeader / InlineHeader title in the program. */
export function appTitle(program: string) {
  const m = program.match(/(?:CardHeader|InlineHeader)\(\s*"((?:[^"\\]|\\.)*)"/);
  return m ? m[1].replace(/\\"/g, '"') : 'Untitled object';
}
