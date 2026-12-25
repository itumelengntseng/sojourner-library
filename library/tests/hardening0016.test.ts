// L47: migration 0016 fixes the search_path of seven helper functions and takes
// EXECUTE on the role-guard trigger function away from API roles. Behaviour stays the same.
import { beforeAll, describe, expect, it } from "vitest";
import { addUser, asUser, attempt, freshDb, type Db } from "./helpers/db";

const OWNER = "00000000-0000-0000-0000-0000000016a1";
const GUEST = "00000000-0000-0000-0000-0000000016a2";
const HELPERS = [
  "normalize_invite_code(text)", "hash_invite_code(text)", "loan_period_interval(text)", "_is_api_role()",
  "loan_desk_borrow()", "loan_desk_update()", "return_expired_loans()",
];

let db: Db;
let work: string;

beforeAll(async () => {
  db = await freshDb();
  await addUser(db, OWNER, "owner");
  await addUser(db, GUEST, "guest");
  work = (await db.query<{ id: string }>(
    `insert into works (slug, title, visibility) values ('placeholder-0016', 'Placeholder 0016 Work', 'members') returning id`)).rows[0].id;
}, 30_000);

describe("migration 0016: function hardening", () => {
  it("gives every function in public a fixed search_path", async () => {
    const { rows } = await db.query<{ sig: string; config: string[] | null }>(
      `select p.oid::regprocedure::text as sig, p.proconfig as config
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'`);
    for (const h of HELPERS) {
      const row = rows.find((r) => r.sig === h || r.sig === `public.${h}`);
      expect(row, h).toBeTruthy();
      expect(row!.config ?? [], h).toContain("search_path=public");
    }
    const loose = rows.filter((r) => !(r.config ?? []).some((c) => c.startsWith("search_path=")));
    expect(loose.map((r) => r.sig)).toEqual([]);
  });

  it("lets no API role call the role guard directly", async () => {
    for (const role of ["anon", "authenticated"]) {
      const { rows } = await db.query<{ ok: boolean }>(
        `select has_function_privilege($1, 'public.guard_reader_role()', 'execute') as ok`, [role]);
      expect(rows[0].ok, role).toBe(false);
    }
  });

  it("still guards roles: a guest can't promote themselves, the owner can change a role", async () => {
    expect(await attempt(db, GUEST, `update readers set role = 'owner' where id = $1`, [GUEST])).toMatch(/only the owner/);
    expect(await attempt(db, GUEST, `update readers set display_name = 'Placeholder Guest' where id = $1`, [GUEST])).toBeNull();
    expect(await attempt(db, OWNER, `update readers set role = 'owner' where id = $1`, [GUEST])).toBeNull();
    expect(await attempt(db, OWNER, `update readers set role = 'guest' where id = $1`, [GUEST])).toBeNull();
    const { rows } = await db.query<{ role: string }>(`select role from readers where id = $1`, [GUEST]);
    expect(rows[0].role).toBe("guest");
  });

  it("still stamps loans and returns expired ones", async () => {
    const loan = await asUser(db, GUEST, async (tx) => (await tx.query<{ id: string; due_at: Date; borrowed_at: Date }>(
      `insert into loans (work_id, period, due_at) values ($1, 'evening', now() + interval '1 year') returning id, due_at, borrowed_at`,
      [work])).rows[0]);
    const hours = (new Date(loan.due_at).getTime() - new Date(loan.borrowed_at).getTime()) / 3_600_000;
    expect(hours).toBeCloseTo(4, 3);
    await db.query(`update loans set borrowed_at = borrowed_at - interval '5 hours', due_at = due_at - interval '5 hours' where id = $1`, [loan.id]);
    const back = await asUser(db, GUEST, async (tx) => (await tx.query<{ n: number }>(`select public.return_expired_loans() as n`)).rows[0].n);
    expect(back).toBe(1);
  });

  it("still hashes invite codes the same way, whatever the caller's search_path", async () => {
    const a = await asUser(db, GUEST, async (tx) => {
      await tx.query(`select set_config('search_path', 'pg_temp', true)`);
      return (await tx.query<{ h: string }>(`select public.hash_invite_code(' soj-abcd-efgh ') as h`)).rows[0].h;
    });
    const b = (await db.query<{ h: string }>(`select public.hash_invite_code('SOJABCDEFGH') as h`)).rows[0].h;
    expect(a).toBe(b);
  });
});
