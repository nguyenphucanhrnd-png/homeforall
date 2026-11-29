import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { as, createTestDb, createUser } from "./harness";

let db: PGlite;
let admin: string;
let someone: string;

beforeAll(async () => {
  db = await createTestDb();
  admin = await createUser(db, "admin@after.test", ["admin"]);
  someone = await createUser(db, "someone@after.test");
  // Seeded as the table owner (= the server's service role path).
  await db.exec(`
    insert into public.adoptions (id, pet_id, adopter_first_name, adopted_on, claim_code_hash, consent_rescue_share)
    values ('adp-1', 'HFA-0001', 'Lan', current_date - 30, 'v1$salt$hash', true);
    insert into public.pet_updates (id, adoption_id, pet_id, note, visibility, status) values
      ('upd-public', 'adp-1', 'HFA-0001', 'public', 'public', 'published'),
      ('upd-rescue', 'adp-1', 'HFA-0001', 'rescue', 'rescue', 'published'),
      ('upd-private', 'adp-1', 'HFA-0001', 'private', 'private', 'published'),
      ('upd-hidden', 'adp-1', 'HFA-0001', 'hidden', 'public', 'hidden');
  `);
}, 60_000);

describe("after adoption: anonymous access", () => {
  it("reads only published + public updates through the view", async () => {
    const ids = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query<{ id: string }>("select id from public.after_public_updates order by id")).rows.map((r) => r.id),
    );
    expect(ids).toEqual(["upd-public"]);
  });

  it("the public view exposes no code or token hashes", async () => {
    const cols = await as(db, { role: "anon" }, async (tx) =>
      (await tx.query("select * from public.after_public_updates limit 1")).fields.map((f) => f.name),
    );
    expect(cols).not.toContain("claim_code_hash");
    expect(cols).not.toContain("owner_token_hash");
  });

  it("cannot read the tables directly", async () => {
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.pet_updates"))).rejects.toThrow();
    await expect(as(db, { role: "anon" }, (tx) => tx.query("select * from public.adoptions"))).rejects.toThrow();
  });

  it("cannot write anything", async () => {
    await expect(
      as(db, { role: "anon" }, (tx) =>
        tx.query("insert into public.pet_updates (id, adoption_id, pet_id) values ('x', 'adp-1', 'HFA-0001')"),
      ),
    ).rejects.toThrow();
    await expect(
      as(db, { role: "anon" }, (tx) => tx.query("insert into public.update_reports (update_id, reason) values ('upd-public', 'other')")),
    ).rejects.toThrow();
  });
});

describe("after adoption: signed-in users", () => {
  it("a regular user sees no rows and cannot write", async () => {
    const rows = await as(db, { role: "authenticated", userId: someone }, async (tx) =>
      (await tx.query("select id from public.pet_updates")).rows,
    );
    expect(rows).toEqual([]);
    await expect(
      as(db, { role: "authenticated", userId: someone }, (tx) => tx.query("update public.pet_updates set note = 'x'")),
    ).rejects.toThrow();
  });

  it("an admin can read every update for moderation", async () => {
    const count = await as(db, { role: "authenticated", userId: admin }, async (tx) =>
      Number((await tx.query<{ n: number }>("select count(*)::int as n from public.pet_updates")).rows[0].n),
    );
    expect(count).toBe(4);
  });

  it("allows at most 6 photos per update", async () => {
    for (let i = 0; i < 6; i++)
      await db.query("insert into public.pet_update_photos (id, update_id, path, width, height, position) values ($1, 'upd-public', 'p', 10, 10, $2)", [`ph-${i}`, i]);
    await expect(
      db.query("insert into public.pet_update_photos (id, update_id, path, width, height, position) values ('ph-x', 'upd-public', 'p', 10, 10, 5)"),
    ).rejects.toThrow();
  });
});
