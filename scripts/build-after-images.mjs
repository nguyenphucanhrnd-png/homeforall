// Build "life after adoption" photos from animal_picture/after/<pet-slug>/*.jpg
// (originals, never modified, git-ignored) into
// public/assets/after/<pet-slug>/<name>.webp + public/assets/after/manifest.json.
//
//   npm run images:after
//
// Same rules as the other image scripts: sharp, rotate by EXIF then drop ALL
// metadata (EXIF/GPS), fit inside 1600 px without upscaling, WebP. A 16 px blur
// placeholder is stored in the manifest. Alt text is added at render time
// ("Ảnh của {name} – ngày {n} ở nhà mới"), from the timeline data.
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { extname, join, parse } from "node:path";
import sharp from "sharp";

const ROOT = process.cwd();
const SRC = join(ROOT, "animal_picture/after");
const OUT = join(ROOT, "public/assets/after");
const MAX_EDGE = 1600;
const EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"]);

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const manifest = {};

if (!existsSync(SRC)) {
  writeFileSync(join(OUT, "manifest.json"), "{}\n");
  console.log("animal_picture/after/ not found: no photos built (updates will show text only).");
  process.exit(0);
}

let count = 0;
for (const slug of readdirSync(SRC)) {
  const dir = join(SRC, slug);
  if (!statSync(dir).isDirectory() || !/^[a-z0-9-]+$/.test(slug)) {
    console.warn(`WARN: skipping "${slug}" (expected a lower-case pet slug folder).`);
    continue;
  }
  mkdirSync(join(OUT, slug), { recursive: true });
  for (const file of readdirSync(dir).sort()) {
    if (!EXT.has(extname(file).toLowerCase())) continue;
    const name = parse(file).name.toLowerCase().replace(/[^a-z0-9-]+/g, "-");
    try {
      const image = sharp(join(dir, file), { failOn: "error" }).rotate();
      const { data, info } = await image
        .clone()
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer({ resolveWithObject: true });
      writeFileSync(join(OUT, slug, `${name}.webp`), data);
      const blur = await image.clone().resize(16, 16, { fit: "inside" }).webp({ quality: 40 }).toBuffer();
      manifest[`${slug}/${file}`] = {
        src: `/assets/after/${slug}/${name}.webp`,
        width: info.width,
        height: info.height,
        blur: `data:image/webp;base64,${blur.toString("base64")}`,
      };
      count++;
      console.log(`  ${slug}/${file} → ${info.width}×${info.height}`);
    } catch (e) {
      console.warn(`WARN: could not read ${slug}/${file} (${e.message}); skipped.`);
    }
  }
}

writeFileSync(join(OUT, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
console.log(`Built ${count} photo(s) into public/assets/after/. Re-run "npm run seed:after" to attach them.`);
