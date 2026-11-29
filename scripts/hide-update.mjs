// Hide (or unhide) a post-adoption update after a report. There is no admin
// surface for this yet, so it is a CLI over the local store.
//
//   npm run after:hide -- upd-hfa-0004-d030          # status = hidden
//   npm run after:hide -- upd-hfa-0004-d030 --show   # status = published
//   npm run after:hide -- --reports                  # list reported updates
//
// With Supabase later: update public.pet_updates set status = 'hidden' where id = '…';
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DATA = process.env.HFA_DATA_DIR ?? join(process.cwd(), ".data");
const storePath = join(DATA, "after/store.json");
if (!existsSync(storePath)) {
  console.error(`No local store at ${storePath} (nothing has been posted or reported on this machine).`);
  process.exit(1);
}
const store = JSON.parse(readFileSync(storePath, "utf8"));
const args = process.argv.slice(2);

if (args.includes("--reports")) {
  const reports = store.reports ?? [];
  if (!reports.length) console.log("No reports.");
  for (const r of reports) console.log(`${r.createdAt}  ${r.updateId}  ${r.reason}`);
  process.exit(0);
}

const id = args.find((a) => !a.startsWith("--"));
if (!id || !/^upd-[a-z0-9-]+$/.test(id)) {
  console.error("Usage: npm run after:hide -- <update id> [--show]   |   npm run after:hide -- --reports");
  process.exit(1);
}
const status = args.includes("--show") ? "published" : "hidden";
const sample = JSON.parse(readFileSync(join(process.cwd(), "src/data/after-adoption.generated.json"), "utf8"));
const stored = (store.updates ?? []).find((u) => u.id === id);
if (stored) {
  stored.status = status;
  stored.updatedAt = new Date().toISOString();
} else if (sample.updates.some((u) => u.id === id)) {
  store.patches ??= {};
  store.patches[id] = { ...(store.patches[id] ?? {}), status, updatedAt: new Date().toISOString() };
} else {
  console.error(`Update ${id} not found.`);
  process.exit(1);
}
writeFileSync(storePath, JSON.stringify(store, null, 1));
console.log(`${id} → ${status}`);
