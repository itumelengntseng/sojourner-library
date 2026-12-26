import { beforeAll, describe, expect, it } from "vitest";
import { addUser, asUser, attempt, freshDb, type Db } from "./helpers/db";

// L66 (migration 0017): a reader's reading-room settings, private to them — not even the owner reads them.
describe("reader_settings (0017)", () => {
  const OWNER = "00000000-0000-0000-0000-0000000000c1";
  const A = "00000000-0000-0000-0000-0000000000c2";
  const B = "00000000-0000-0000-0000-0000000000c3";
  let db: Db;
  const mine = (who: string) => asUser(db, who, async (tx) => (await tx.query<{ reader_id: string; settings: Record<string, unknown> }>(`select reader_id, settings from reader_settings`)).rows);

  beforeAll(async () => {
    db = await freshDb();
    await addUser(db, OWNER, "owner");
    await addUser(db, A, "guest");
    await addUser(db, B, "guest");
  }, 30_000);

  it("lets a reader keep, change and delete only their own", async () => {
    expect(await attempt(db, A, `insert into reader_settings (settings) values ('{"theme":"sepia"}')`)).toBeNull();
    expect(await attempt(db, A, `insert into reader_settings (reader_id, settings) values ($1, '{"theme":"sepia"}') on conflict (reader_id) do update set settings = excluded.settings`, [A])).toBeNull();
    expect(await mine(A)).toEqual([{ reader_id: A, settings: { theme: "sepia" } }]);
    expect(await attempt(db, A, `insert into reader_settings (reader_id, settings) values ($1, '{}')`, [B])).toMatch(/row-level security/);
    expect(await attempt(db, B, `insert into reader_settings (settings) values ('{"theme":"light"}')`)).toBeNull();
    expect(await mine(B)).toEqual([{ reader_id: B, settings: { theme: "light" } }]);
    // B can't change or delete A's row (RLS hides it: nothing happens)
    await asUser(db, B, (tx) => tx.query(`update reader_settings set settings = '{"theme":"dark"}' where reader_id = $1`, [A]));
    await asUser(db, B, (tx) => tx.query(`delete from reader_settings where reader_id = $1`, [A]));
    expect(await mine(A)).toEqual([{ reader_id: A, settings: { theme: "sepia" } }]);
    await asUser(db, A, (tx) => tx.query(`delete from reader_settings`));
    expect(await mine(A)).toEqual([]);
    expect(await mine(B)).toHaveLength(1);
  });

  it("keeps them from the owner and from visitors", async () => {
    expect(await mine(OWNER)).toEqual([]);
    expect(await attempt(db, null, `select * from reader_settings`)).toMatch(/permission denied/);
  });

  it("takes only a small JSON object", async () => {
    expect(await attempt(db, A, `insert into reader_settings (settings) values ('[1]')`)).toMatch(/check constraint/);
    expect(await attempt(db, A, `insert into reader_settings (settings) values ($1::jsonb)`, [JSON.stringify({ x: "y".repeat(3000) })])).toMatch(/check constraint/);
  });
});
