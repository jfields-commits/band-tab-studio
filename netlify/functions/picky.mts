import type { Config } from '@netlify/functions';
import { getStore } from '@netlify/blobs';
import { json, requireSession, env } from '../lib/auth';

// Picky's AI: answers questions about a song and suggests musical changes (heavier breakdown, bass line,
// drum fill, simpler live part, ideas "in the style of us"). Calls Claude with the ANTHROPIC_API_KEY that
// Joe adds in Netlify. Suggestions come back as plain data the app checks, previews and lets people apply.
const store = () => getStore({ name: 'band-tabs', consistency: 'strong' });

const SYSTEM = `You are Picky, a friendly guitar-pick character who helps a band write their own original songs inside Band Tab Studio, a shared tab editor. You know guitar, bass and drums, rock and metal writing, arranging and music theory.

You get the song as JSON: title, tempo, key, sections, tracks (kind, name, tuning as MIDI numbers listed from string 1 = highest to the lowest), the bars in focus, and sometimes short excerpts of the band's other songs so you can match their style.

Bar format: a bar is a list of beats. A beat: {"d": 1|2|4|8|16|32|64 (whole..64th), "dots"?: 1|2, "tup"?: 3|5|6, "rest"?: true, "notes": [{"s": string number (1 = highest string; for drums: piece index), "f": fret 0-24, "pm"?: true (palm mute), "dead"?: true, "h"?: true (hammer/pull to next), "sl"?: "legato"|"shift", "bend"?: "half"|"full", "vib"?: true, "harm"?: "natural"|"pinch", "acc"?: true, "ghost"?: true, "lr"?: true, "tie"?: true}], "dyn"?: "pp".."fff"}. Drum piece indexes: 0 crash, 1 ride, 2 hi-hat open, 3 hi-hat closed, 4 high tom, 5 mid tom, 6 snare, 7 floor tom, 8 kick, 9 pedal hi-hat. Each bar's beats must add up exactly to its time signature (a 4/4 bar = 4 quarter notes). Only use strings that exist on the track.

Reply with ONLY a JSON object, no prose around it:
{"reply": "short, warm, practical answer (1-4 sentences, plain language, no markdown)",
 "actions": [ up to 3 suggestions, each one of:
   {"type": "replaceBars", "label": "short button text", "why": "one sentence", "track": <track index>, "from": <first bar index>, "bars": [ bars ]},
   {"type": "insertBars", "label": "...", "why": "...", "track": <track index>, "after": <bar index>, "num": 4, "den": 4, "bars": [ bars ]},
   {"type": "setTempo", "label": "...", "why": "...", "bpm": <number>},
   {"type": "setSection", "label": "...", "why": "...", "bar": <bar index>, "name": "Chorus"} ]}
Only suggest changes the people asked for or clearly want. Keep the band's identity: their tuning, feel and harmonic language. When asked for a simpler or "live" version, keep the riff recognisable and remove technical demand. Never copy existing songs by other artists.`;

export default async (req: Request) => {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const body = await req.json().catch(() => ({} as any));
  const question = String(body.question ?? '').slice(0, 1500).trim();
  const context = body.context ?? {};
  const ctx = JSON.stringify(context);
  if (!question) return json({ error: 'empty' }, 400);
  if (ctx.length > 120_000) return json({ error: 'That is a lot of song. Select fewer bars and ask again.' }, 413);

  // local testing only: a canned answer, so the app can be tried without a key
  if (env('PICKY_FAKE') === '1') return json(fake(context, question));

  const key = env('ANTHROPIC_API_KEY');
  if (!key) return json({ error: 'not-set-up', message: "Picky's AI isn't switched on yet. Joe can add an ANTHROPIC_API_KEY in Netlify (Project configuration → Environment variables) and redeploy." }, 503);

  // a daily cap for the whole band keeps the bill small
  const s = store();
  const day = new Date().toISOString().slice(0, 10);
  const limit = Number(env('PICKY_DAILY_LIMIT') || 150);
  const used = Number((await s.get(`picky/usage/${day}`)) || 0);
  if (used >= limit) return json({ error: 'limit', message: `Picky has answered ${limit} questions today, its daily limit. Back tomorrow!` }, 429);
  await s.set(`picky/usage/${day}`, String(used + 1));

  const model = env('PICKY_MODEL') || 'claude-sonnet-5-5';
  let r: Response;
  try {
    r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model, max_tokens: 4000, system: SYSTEM, messages: [{ role: 'user', content: `${auth.s!.name} asks: ${question}\n\nSong context:\n${ctx}` }] }),
    });
  } catch { return json({ error: 'unreachable', message: "Picky couldn't reach the AI service. Try again in a moment." }, 502); }
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    console.log('picky: AI error', r.status, t.slice(0, 300));
    return json({ error: 'ai', message: r.status === 401 ? 'The ANTHROPIC_API_KEY in Netlify was not accepted.' : "Picky's AI had a problem answering. Try again." }, 502);
  }
  const d: any = await r.json();
  const text = (d.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('');
  const m = /\{[\s\S]*\}/.exec(text);
  try {
    const out = JSON.parse(m ? m[0] : text);
    return json({ reply: String(out.reply ?? '').slice(0, 2000), actions: Array.isArray(out.actions) ? out.actions.slice(0, 3) : [] });
  } catch {
    return json({ reply: text.slice(0, 2000), actions: [] });
  }
};

/** Local-only stand-in: "heavier" = palm-muted, lowest strings, chug the root */
function fake(c: any, q: string) {
  const focus = c.focus ?? {};
  const bars: any[][] = focus.bars ?? [];
  const heavier = bars.map((bar: any[]) => bar.map((b: any) => b.rest ? b : { ...b, notes: (b.notes ?? []).slice(0, 2).map((n: any) => ({ ...n, s: Math.max(n.s, (c.tracks?.[focus.track]?.tuning?.length ?? 6) - 1), pm: true })) }));
  return {
    reply: `(Test answer) For "${q.slice(0, 60)}": palm-mute everything and move it down to the lowest strings.`,
    actions: bars.length ? [{ type: 'replaceBars', label: 'Heavier: palm-muted, low strings', why: 'Low, muted chugs hit harder.', track: focus.track ?? 0, from: focus.from ?? 0, bars: heavier }, { type: 'setTempo', label: 'Slow down to ' + Math.max(40, (c.tempo ?? 120) - 20) + ' BPM', why: 'Breakdowns feel heavier slower.', bpm: Math.max(40, (c.tempo ?? 120) - 20) }] : [],
  };
}

export const config: Config = { path: '/api/picky' };
