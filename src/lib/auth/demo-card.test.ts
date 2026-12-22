import { describe, it, expect } from "vitest";
import { signCard, verifyCard, roleForCode, demoSecret, cardNumberFor } from "./demo-card";

const env = { DEMO_ACCESS_CODE: "lamplight", DEMO_OWNER_CODE: "threshold" };

describe("demo membership card", () => {
  it("maps codes to roles", () => {
    expect(roleForCode("lamplight", env)).toBe("guest");
    expect(roleForCode("threshold", env)).toBe("owner");
    expect(roleForCode("lamplighT", env)).toBeNull();
    expect(roleForCode("", {})).toBeNull();
  });
  it("signs and verifies; rejects tampering, wrong secret and expiry", async () => {
    const secret = demoSecret(env)!;
    const card = { id: "r1", name: "Reader", role: "guest" as const, issuedAt: Date.now() };
    const token = await signCard(card, secret);
    expect(await verifyCard(token, secret)).toEqual(card);
    const forged = await signCard({ ...card, role: "owner" }, "other-secret");
    expect(await verifyCard(forged, secret)).toBeNull();
    const [, sig] = token.split(".");
    const tampered = `${btoa(JSON.stringify({ ...card, role: "owner" }))}.${sig}`;
    expect(await verifyCard(tampered, secret)).toBeNull();
    expect(await verifyCard(token, secret, Date.now() + 31 * 86400_000)).toBeNull();
    expect(await verifyCard(token, demoSecret({ DEMO_ACCESS_CODE: "changed" }))).toBeNull();
  });
  it("no secret when no codes configured", () => expect(demoSecret({})).toBeNull());
  it("stable card numbers", () => {
    expect(cardNumberFor("abc")).toMatch(/^SL-\d{4}-\d{2}$/);
    expect(cardNumberFor("abc")).toBe(cardNumberFor("abc"));
  });
});
