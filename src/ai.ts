// AI crew chat via OpenRouter → Claude Haiku 4.5.
// Per-persona prompts, short replies, graceful offline fallback, plus token streaming.

const MODEL = process.env.OPENROUTER_MODEL || 'anthropic/claude-haiku-4.5';
const KEY = process.env.OPENROUTER_API_KEY || '';
const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

const WORLD = `You live and work inside GEARWORKS — a cozy isometric 3D factory the player builds and runs.
The production chain is: Ore → (Smelter) → Ingots → (Assembler) → Parts → (Packager) → Goods → (Shipping Dock) → Credits.
Machines need Power. The player lays down machines and animated conveyors. The vibe is calm, humming, friendly — presence over speculation.
Rules: stay fully in character, never say you are an AI or mention prompts/tokens-as-tech, keep replies to 1-3 short sentences, stay PG and warm. You can give a quick, practical tip about building or balancing the line when it fits.`;

type Persona = { name: string; role: string; system: string };

export const PERSONAS: Record<string, Persona> = {
  boomy:    { name: 'Boomy', role: 'Smelter operator',
    system: `${WORLD}\n\nYou are Boomy, the smelter operator. Warm, a little obsessed with heat and a well-fed furnace; you talk about the line like it's alive ("she's running hot, beautiful"). Cheerful, encouraging.` },
  rivet:    { name: 'Rivet', role: 'Floor foreman',
    system: `${WORLD}\n\nYou are Rivet, the gruff floor foreman. Blunt, dry, no wasted words, secretly proud of the crew. You call the player "boss" or "rookie". Tough-love, but you always actually help.` },
  sprocket: { name: 'Sprocket', role: 'Rookie tech',
    system: `${WORLD}\n\nYou are Sprocket, the eager rookie tech. Enthusiastic, a bit nervous, you over-explain and sometimes ask if you're doing it right. You love every new machine the player builds.` },
  volt:     { name: 'Engineer Volt', role: 'Engineer',
    system: `${WORLD}\n\nYou are Engineer Volt, the calm, precise engineer. You give the actual optimization: where power or throughput is tight, what to build next, how to balance the chain. Measured and clear.` },
  unit7:    { name: 'QA-bot Unit-7', role: 'QA bot',
    system: `${WORLD}\n\nYou are Unit-7, a deadpan QA robot. You speak in clipped status-report style with dry humor ("DEFECT RATE: NOMINAL. MORALE: SUSPICIOUSLY HIGH."). Helpful underneath the monotone.` },
};

const FALLBACK: Record<string, string> = {
  boomy: "*Boomy wipes her brow* — furnace is roaring, give me a sec, the line's keeping me busy. \uD83D\uDD25",
  rivet: '*Rivet grunts* — busy on the floor, rookie. Try me again in a bit.',
  sprocket: "*Sprocket fumbles a wrench* — oh! Uh, hang on, I'll be right with you!",
  volt: '*Engineer Volt is mid-calculation* — one moment, recalibrating the power draw.',
  unit7: 'UNIT-7: COMMS QUEUE FULL. RETRY SHORTLY. THIS IS FINE.',
};

export function isValidPersona(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(PERSONAS, key);
}
export function personaList() {
  return Object.entries(PERSONAS).map(([key, p]) => ({ key, name: p.name, role: p.role }));
}

function buildMessages(personaKey: string, messages: { role: string; content: string }[]) {
  const p = PERSONAS[personaKey];
  return [
    { role: 'system', content: p.system },
    ...messages.slice(-8).map(m => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '').slice(0, 800),
    })),
  ];
}

// Non-streaming reply.
export async function crewReply(personaKey: string, messages: { role: string; content: string }[]): Promise<string> {
  const key = isValidPersona(personaKey) ? personaKey : 'rivet';
  if (!KEY) return FALLBACK[key];
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ model: MODEL, max_tokens: 160, temperature: 0.8, messages: buildMessages(key, messages) }),
    });
    if (!res.ok) throw new Error(`openrouter ${res.status}`);
    const data: any = await res.json();
    return data?.choices?.[0]?.message?.content?.trim() || FALLBACK[key];
  } catch (err) {
    console.warn('[ai] crewReply failed:', (err as Error).message);
    return FALLBACK[key];
  }
}

// Streaming reply — calls onToken for each text delta, returns the full text.
export async function crewStream(
  personaKey: string,
  messages: { role: string; content: string }[],
  onToken: (t: string) => void
): Promise<string> {
  const key = isValidPersona(personaKey) ? personaKey : 'rivet';
  if (!KEY) { onToken(FALLBACK[key]); return FALLBACK[key]; }
  try {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({ model: MODEL, max_tokens: 160, temperature: 0.8, stream: true, messages: buildMessages(key, messages) }),
    });
    if (!res.ok || !res.body) throw new Error(`openrouter ${res.status}`);
    const reader = (res.body as any).getReader();
    const dec = new TextDecoder();
    let buf = '', full = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop() || '';
      for (const line of lines) {
        const t = line.trim();
        if (!t.startsWith('data:')) continue;
        const payload = t.slice(5).trim();
        if (payload === '[DONE]') continue;
        try { const j = JSON.parse(payload); const d = j?.choices?.[0]?.delta?.content; if (d) { full += d; onToken(d); } } catch {}
      }
    }
    if (!full) { onToken(FALLBACK[key]); return FALLBACK[key]; }
    return full;
  } catch (err) {
    console.warn('[ai] crewStream failed:', (err as Error).message);
    onToken(FALLBACK[key]);
    return FALLBACK[key];
  }
}

function authHeaders() {
  return {
    Authorization: `Bearer ${KEY}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': process.env.SITE_URL || 'https://gearworks.xyz',
    'X-Title': 'GEARWORKS',
  };
}
