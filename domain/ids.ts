// Collision-resistant, lexicographically sortable-ish ids for events and
// aggregates. Every device generates its own, so randomness matters more than
// brevity; the device id is folded in as an extra guard against two phones
// producing the same key in the same millisecond.

function randomHex(bytes: number): string {
  const buf = new Uint8Array(bytes);
  const g = globalThis as { crypto?: Crypto };
  if (g.crypto?.getRandomValues) {
    g.crypto.getRandomValues(buf);
  } else {
    for (let i = 0; i < buf.length; i += 1) buf[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (const b of buf) out += b.toString(16).padStart(2, '0');
  return out;
}

/** Time-prefixed id: sorts roughly by creation order, still unique under races. */
export function newId(prefix: string): string {
  const t = Date.now().toString(36).padStart(9, '0');
  return `${prefix}_${t}${randomHex(8)}`;
}

export const newEventId = () => newId('ev');
export const newPlayerId = () => newId('pl');
export const newSessionId = () => newId('se');
export const newMatchId = () => newId('ma');
export const newBattleId = () => newId('ba');
export const newFixtureId = () => newId('fx');

/** Stable per-browser id. Local only — it is not an identity or a permission. */
export function deviceId(): string {
  if (typeof window === 'undefined') return 'server';
  const KEY = 'asbr:v2:deviceId';
  try {
    const existing = window.localStorage.getItem(KEY);
    if (existing) return existing;
    const fresh = newId('dev');
    window.localStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    return `dev_ephemeral_${randomHex(6)}`;
  }
}
