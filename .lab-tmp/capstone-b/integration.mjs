import { CAPSTONE_LESSONS } from "../../src/data/capstones.js";
import { CAPSTONE_EXTENDED_LESSONS } from "../../src/data/capstones-extended.js";
import { CAPSTONE_LAB_PLUS_B_LESSONS as B } from "../../src/data/capstone-lab-plus-b.js";
import { CURRICULUM, TRACK_SEQUENCES } from "../../src/data/curriculum.js";

const existing = [...CAPSTONE_LESSONS, ...CAPSTONE_EXTENDED_LESSONS];
const existingIds = new Set(existing.map((l) => l.id));
console.log("existing capstone lessons:", existing.length);
for (const l of B) {
  console.log(
    l.id.padEnd(26),
    "duplicate:", existingIds.has(l.id),
    "in curriculum:", TRACK_SEQUENCES.capstone.includes(l.id),
    "module:", CURRICULUM.capstone.find((m) => m.lessons.includes(l.id))?.title,
    "module field:", l.module,
  );
}
const all = [...existing, ...B];
const dup = all.map((l) => l.id).filter((id, i, a) => a.indexOf(id) !== i);
console.log("total capstone pool:", all.length, "duplicate ids:", dup);
console.log("sequence length:", TRACK_SEQUENCES.capstone.length);
console.log("missing from pool:", TRACK_SEQUENCES.capstone.filter((id) => !all.some((l) => l.id === id)));
