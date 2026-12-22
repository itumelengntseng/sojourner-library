// Generates PLACEHOLDER manuscripts so the library can be built and tested before real
// manuscripts are uploaded. Contains no story content — lorem-style filler only.
// Usage: node scripts/generate-placeholders.mjs   (skips files that already exist)
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve("content/manuscripts");
fs.mkdirSync(dir, { recursive: true });

const LEX = ("lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore " +
  "magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute " +
  "irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt " +
  "culpa qui officia deserunt mollit anim id est laborum").split(" ");

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

function paragraph(r) {
  const sentences = 3 + Math.floor(r() * 5);
  const out = [];
  for (let i = 0; i < sentences; i++) {
    const n = 8 + Math.floor(r() * 14);
    const w = Array.from({ length: n }, () => LEX[Math.floor(r() * LEX.length)]);
    w[0] = w[0][0].toUpperCase() + w[0].slice(1);
    out.push(w.join(" ") + ".");
  }
  return out.join(" ");
}

function body(seed, chapters, wordsPerChapter) {
  const r = rng(seed);
  const parts = [];
  for (let c = 1; c <= chapters; c++) {
    parts.push(`## Chapter ${c}`);
    parts.push("_Placeholder text — this chapter will be replaced when the manuscript is uploaded._");
    let words = 0;
    let p = 0;
    while (words < wordsPerChapter * (0.7 + r() * 0.6)) {
      const para = paragraph(r);
      parts.push(para);
      words += para.split(/\s+/).length;
      if (++p % 9 === 0) parts.push("* * *");
    }
  }
  return parts.join("\n\n") + "\n";
}

const works = [
  ["sojourner-1", "The Sojourner Trilogy · Book One", "The Sojourner Trilogy", 1, "sojourner", ["historical", "composite"], 9, 2600],
  ["sojourner-2", "The Sojourner Trilogy · Book Two", "The Sojourner Trilogy", 2, "sojourner", ["historical", "composite"], 8, 2800],
  ["sojourner-3", "The Sojourner Trilogy · Book Three", "The Sojourner Trilogy", 3, "sojourner", ["historical", "composite"], 8, 2700],
  ["queenpin", "Queenpin", "Sojourner spin-off", 1, "queenpin", [null], 7, 2400],
  ["atlas-1", "Atlas of the Invisible · Volume I", "Atlas of the Invisible", 1, "atlas", [null], 6, 2000],
  ["atlas-2", "Atlas of the Invisible · Volume II", "Atlas of the Invisible", 2, "atlas", [null], 6, 2000],
  ["book-of-witnesses", "Book of Witnesses", undefined, 1, "witnesses", [null], 7, 1800],
  ["draft-untitled", "Untitled Draft", undefined, 1, "drafts", [null], 3, 1500],
];

let seed = 7;
for (const [work, title, series, order, category, canons, chapters, wpc] of works) {
  for (const canon of canons) {
    const file = path.join(dir, `${work}${canon ? "." + canon : ""}.md`);
    seed += 101;
    if (fs.existsSync(file)) continue;
    const fm = [
      "---",
      `title: "${title}"`,
      `work: ${work}`,
      series ? `series: "${series}"` : null,
      canon ? `canon_version: ${canon}` : null,
      `order: ${order}`,
      `category: ${category}`,
      `visibility: ${category === "drafts" ? "owner" : "all"}`,
      "status: placeholder",
      "---",
    ].filter(Boolean).join("\n");
    fs.writeFileSync(file, `${fm}\n\n${body(seed, chapters, wpc)}`);
    console.log("wrote", path.relative(process.cwd(), file));
  }
}
