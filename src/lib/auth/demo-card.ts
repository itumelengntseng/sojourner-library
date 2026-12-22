/* Signed demo membership card (cookie). Works in proxy and server runtimes (Web Crypto). */
import type { Role } from "../checkout/loans";

export interface DemoCard {
  id: string;
  name: string;
  role: Role;
  issuedAt: number;
}

const enc = new TextEncoder();
const MAX_AGE_MS = 30 * 24 * 3600 * 1000;

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s: string): string {
  const pad = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(pad);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/** Secret derived from the configured access codes, so changing a code revokes all cards. */
export function demoSecret(env: Record<string, string | undefined> = process.env): string | null {
  const codes = [env.DEMO_ACCESS_CODE, env.DEMO_OWNER_CODE].filter(Boolean);
  if (codes.length === 0) return null;
  return `sojourner-card:${codes.join("|")}:${env.DEMO_CARD_SECRET ?? ""}`;
}

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}

export async function signCard(card: DemoCard, secret: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(card)));
  return `${body}.${await hmac(secret, body)}`;
}

export async function verifyCard(token: string | undefined, secret: string | null, now = Date.now()): Promise<DemoCard | null> {
  if (!token || !secret) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = await hmac(secret, body);
  if (expected.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
  if (diff !== 0) return null;
  try {
    const card = JSON.parse(fromB64url(body)) as DemoCard;
    if (now - card.issuedAt > MAX_AGE_MS) return null;
    if (card.role !== "owner" && card.role !== "guest") return null;
    return card;
  } catch {
    return null;
  }
}

/** Which role an access code unlocks (constant-time-ish compare), or null. */
export function roleForCode(code: string, env: Record<string, string | undefined> = process.env): Role | null {
  const eq = (a?: string) => !!a && a.length === code.length && [...a].every((ch, i) => ch === code[i]);
  if (eq(env.DEMO_OWNER_CODE)) return "owner";
  if (eq(env.DEMO_ACCESS_CODE)) return "guest";
  return null;
}

/** Library card numbers look like `SL-0427-19`. Stable for a given id. */
export function cardNumberFor(id: string): string {
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return `SL-${String(h % 10000).padStart(4, "0")}-${String((h >>> 16) % 100).padStart(2, "0")}`;
}
