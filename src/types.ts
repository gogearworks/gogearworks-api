// Shared request/response types.

export interface SaveBody {
  wallet: string;
  state: unknown; // opaque serialized factory; backend stores as-is (jsonb)
}

export interface CrewChatBody {
  wallet?: string;
  persona: string; // one of PERSONAS keys
  messages: { role: 'user' | 'assistant'; content: string }[];
}

export interface EarnBody {
  wallet: string;
  items: Record<string, number>; // e.g. { Gear: 2, Circuit: 1 }
}

export interface ClaimBody {
  wallet: string;
  idempotencyKey?: string; // client-supplied UUID so retries don't double-claim
}
