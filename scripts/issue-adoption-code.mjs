// Issue (or re-issue) an adoption code for a pet, for the rescue group to hand
// to the adopter.
//
//   npm run after:issue-code -- HFA-0002 [YYYY-MM-DD adopted on]
//
// Needs ADOPTION_CODE_PEPPER (≥ 16 chars). Writes the salted hash to
// .data/after/store.json and the plain code to data/adoption-codes.local.csv
// (git-ignored); prints the file path, never the code. Re-issuing invalidates
// the previous code and signs the adopter's old browser out.
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

const [petCodeRaw, adoptedOnRaw] = process.argv.slice(2);
const petCode = (petCodeRaw ?? "").toUpperCase();
if (!/^HFA-\d{4}$/.test(petCode)) {
  console.error("Usage: npm run after:issue-code -- HFA-0002 [YYYY-MM-DD]");
  process.exit(1);
}
const pepper = process.env.ADOPTION_CODE_PEPPER;
if (!pepper || pepper.length < 16) {
  console.error("ADOPTION_CODE_PEPPER is not set (≥ 16 characters). Add it to .env.local / the host, then retry.");
  process.exit(1);
}

const ROOT = process.cwd();
const DATA = process.env.HFA_DATA_DIR ?? join(ROOT, ".data");
const storePath = join(DATA, "after/store.json");
const store = existsSync(storePath)
  ? JSON.parse(readFileSync(storePath, "utf8"))
  : { claims: {}, adoptions: [], updates: [], patches: {}, reports: [], thanks: {} };

const sample = JSON.parse(readFileSync(join(ROOT, "src/data/after-adoption.generated.json"), "utf8"));
let adoptionId = sample.adoptions.find((a) => a.petCode === petCode)?.id ?? store.adoptions.find((a) => a.petCode === petCode)?.id;
if (!adoptionId) {
  // A new adoption: the pet becomes "adopted" from this date.
  const adoptedOn = adoptedOnRaw && /^\d{4}-\d{2}-\d{2}$/.test(adoptedOnRaw) ? adoptedOnRaw : new Date().toISOString().slice(0, 10);
  adoptionId = `adp-${petCode.toLowerCase()}`;
  store.adoptions.push({ id: adoptionId, petCode, adoptedOn: `${adoptedOn}T00:00:00+07:00`, rescueOrgSlug: null, adopterFirstName: "Gia đình mới" });
}

const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const code = [...randomBytes(8)].map((b) => ALPHABET[b % ALPHABET.length]).join("");
const salt = randomBytes(16).toString("hex");
store.claims[adoptionId] = {
  codeHash: `v1$${salt}$${createHmac("sha256", pepper).update(`${salt}:${code}`).digest("hex")}`,
  ownerTokenHash: null,
  issuedAt: new Date().toISOString(),
};
mkdirSync(dirname(storePath), { recursive: true });
writeFileSync(storePath, JSON.stringify(store, null, 1));

const codesPath = join(ROOT, "data/adoption-codes.local.csv");
const lines = existsSync(codesPath) ? readFileSync(codesPath, "utf8").split(/\r?\n/).filter(Boolean) : ["adoption_id,pet_code,code"];
const kept = lines.filter((l, i) => i === 0 || !l.startsWith(`${adoptionId},`));
mkdirSync(dirname(codesPath), { recursive: true });
writeFileSync(codesPath, [...kept, `${adoptionId},${petCode},${code}`].join("\n") + "\n");
console.log(`Code issued for ${petCode} (${adoptionId}). It is in ${codesPath} (git-ignored; hand it to the adopter privately).`);
