// Seed "life after adoption" sample content for 6 adopted pets.
//
//   SEED_SAMPLE_DATA=true npm run seed:after
//
// Reads after_adoption.template.csv (project root, then data/), maps its 6
// slots onto existing pets, and writes:
//   - src/data/after-adoption.generated.json  (read-only static adapter; dates
//     stay relative: adopted_on = today − max(day), created_at = adopted_on + day)
//   - .data/after/store.json claims (salted code hashes) when ADOPTION_CODE_PEPPER is set
//   - data/adoption-codes.local.csv (git-ignored) with the plain codes; only the path is printed
// Idempotent: deterministic ids, existing codes are kept. Never touches a
// database: pets are not in Supabase yet (see docs/after-adoption.md).
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

if (process.env.SEED_SAMPLE_DATA !== "true") {
  console.log("Skipped: set SEED_SAMPLE_DATA=true to seed the sample adoptions.");
  process.exit(0);
}

const ROOT = process.cwd();
const csvPath = [process.argv[2], join(ROOT, "after_adoption.template.csv"), join(ROOT, "data/after_adoption.template.csv")]
  .filter(Boolean)
  .find((p) => existsSync(p));
if (!csvPath) {
  console.error("ERROR: after_adoption.template.csv not found (project root or data/).");
  process.exit(1);
}

// Slot → pet. Chosen for a mix of ages and matching sex/species (see docs/after-adoption.md).
const SLOTS = {
  1: { code: "HFA-0004", slug: "dung", why: "adult, shy at first (independent temperament)" },
  2: { code: "HFA-0003", slug: "dinh", why: "kitten" },
  3: { code: "HFA-0008", slug: "beo", why: "adult female, spayed after adoption (sterilization was planned)" },
  4: { code: "HFA-0006", slug: "tien-tien", why: "senior" },
  5: { code: "HFA-0010", slug: "phuc-vuong", why: "minor health follow-up (eye)" },
  // Ộ I I is small and female: weights scaled down, English pronouns switched.
  6: {
    code: "HFA-0001",
    slug: "o-i-i",
    why: "bonds with another cat (good with cats)",
    female: true,
    weights: { 5: 3.3, 20: 3.4, 50: 3.6, 90: 3.6 },
  },
};

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim() !== ""));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

const toFemale = (s) =>
  s
    .replace(/\bhe\b/g, "she")
    .replace(/\bHe\b/g, "She")
    .replace(/\bhim\b/g, "her")
    .replace(/\bHim\b/g, "Her")
    .replace(/\bhis\b/g, "her")
    .replace(/\bHis\b/g, "Her");

const manifestPath = join(ROOT, "public/assets/after/manifest.json");
const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, "utf8")) : {};
const missing = [];

const rows = parseCsv(readFileSync(csvPath, "utf8"));
const adoptions = [];
const updates = [];
for (const [slotKey, slot] of Object.entries(SLOTS)) {
  const mine = rows.filter((r) => r.slot === slotKey).sort((a, b) => Number(a.day) - Number(b.day));
  if (!mine.length) continue;
  const adoptionId = `adp-${slot.code.toLowerCase()}`;
  adoptions.push({
    id: adoptionId,
    petCode: slot.code,
    adopterFirstName: mine[0].adopter,
    adoptedDaysAgo: Math.max(...mine.map((r) => Number(r.day))),
    consentRescueShare: true,
  });
  for (const r of mine) {
    const day = Number(r.day);
    const photos = r.photos
      ? r.photos.split(/[;|]/).map((p) => p.trim()).filter(Boolean)
      : [];
    const built = [];
    photos.forEach((file) => {
      const hit = manifest[`${slot.slug}/${file}`];
      if (hit) built.push({ ...hit, position: built.length });
      else missing.push(`animal_picture/after/${slot.slug}/${file}`);
    });
    const weight = slot.weights?.[day] ?? (r.weight_kg ? Number(r.weight_kg) : null);
    updates.push({
      id: `upd-${slot.code.toLowerCase()}-d${String(day).padStart(3, "0")}`,
      adoptionId,
      petCode: slot.code,
      day,
      kind: r.kind,
      mood: r.mood || null,
      energy: r.energy || null,
      appetite: r.appetite || null,
      weightKg: weight,
      vetVisit: r.vet_visit === "yes",
      note: { vi: r.note_vi, en: slot.female ? toFemale(r.note_en) : r.note_en },
      photos: built,
    });
  }
}

const outJson = join(ROOT, "src/data/after-adoption.generated.json");
writeFileSync(outJson, JSON.stringify({ source: "after_adoption.template.csv", adoptions, updates }, null, 1) + "\n");
console.log(`Wrote ${adoptions.length} adoptions and ${updates.length} updates → src/data/after-adoption.generated.json`);
for (const [k, s] of Object.entries(SLOTS)) console.log(`  slot ${k} → ${s.code} (${s.slug}): ${s.why}`);

if (missing.length) {
  console.log(`\n${missing.length} referenced photo(s) missing (those updates show text only):`);
  for (const m of missing) console.log(`  ${m}`);
  console.log('Add them, then run "npm run images:after" and this script again.');
}

// ─── Adoption codes (local store) ────────────────────────────────────────────
const pepper = process.env.ADOPTION_CODE_PEPPER;
if (!pepper || pepper.length < 16) {
  console.log("\nADOPTION_CODE_PEPPER not set (≥ 16 chars): no adoption codes issued; claiming stays off.");
  process.exit(0);
}

const DATA = process.env.HFA_DATA_DIR ?? join(ROOT, ".data");
const storePath = join(DATA, "after/store.json");
const store = existsSync(storePath)
  ? JSON.parse(readFileSync(storePath, "utf8"))
  : { claims: {}, adoptions: [], updates: [], patches: {}, reports: [], thanks: {} };
store.claims ??= {};

const codesPath = join(ROOT, "data/adoption-codes.local.csv");
const known = new Map();
if (existsSync(codesPath)) {
  for (const line of readFileSync(codesPath, "utf8").split(/\r?\n/).slice(1)) {
    const [adoptionId, petCode, code] = line.split(",");
    if (adoptionId && code) known.set(adoptionId, { petCode, code });
  }
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => [...randomBytes(8)].map((b) => ALPHABET[b % ALPHABET.length]).join("");
const hashCode = (code) => {
  const salt = randomBytes(16).toString("hex");
  return `v1$${salt}$${createHmac("sha256", pepper).update(`${salt}:${code}`).digest("hex")}`;
};

let issued = 0;
for (const a of adoptions) {
  if (store.claims[a.id] && known.has(a.id)) continue; // keep the existing code
  const code = newCode();
  store.claims[a.id] = { codeHash: hashCode(code), ownerTokenHash: null, issuedAt: new Date().toISOString() };
  known.set(a.id, { petCode: a.petCode, code });
  issued++;
}

mkdirSync(dirname(storePath), { recursive: true });
writeFileSync(storePath, JSON.stringify(store, null, 1));
mkdirSync(dirname(codesPath), { recursive: true });
writeFileSync(
  codesPath,
  ["adoption_id,pet_code,code", ...[...known].map(([id, v]) => `${id},${v.petCode},${v.code}`)].join("\n") + "\n",
);
console.log(`\n${issued} new adoption code(s). Codes are in ${codesPath} (git-ignored; do not share it).`);
