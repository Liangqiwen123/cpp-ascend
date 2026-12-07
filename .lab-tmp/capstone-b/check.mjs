import { CAPSTONE_LAB_PLUS_B_LESSONS as lessons } from "../../src/data/capstone-lab-plus-b.js";
import { normalizeOutput } from "../../src/utils.js";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";

const errors = [];
const MODULES = {
  "capstone-quant-softmax": "系统与边界挑战",
  "capstone-graph-opt": "系统与边界挑战",
  "capstone-gemm-tile": "端到端挑战",
  "capstone-int8-runtime": "端到端挑战",
  "capstone-linker-symbol": "端到端挑战",
  "capstone-edge-pipeline": "端到端挑战",
};
const EXPECTED = ["capstone-quant-softmax", "capstone-graph-opt", "capstone-gemm-tile", "capstone-int8-runtime", "capstone-linker-symbol", "capstone-edge-pipeline"];
const ids = lessons.map((l) => l.id);
if (JSON.stringify(ids) !== JSON.stringify(EXPECTED)) errors.push(`ids/order mismatch: ${ids.join(",")}`);

function chineseCount(value) {
  if (typeof value === "string") return (value.match(/[\u4e00-\u9fff]/g) || []).length;
  if (Array.isArray(value)) return value.reduce((s, v) => s + chineseCount(v), 0);
  if (value && typeof value === "object") {
    return Object.values(value).reduce((s, v) => s + chineseCount(v), 0);
  }
  return 0;
}

function strings(value, out = []) {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => strings(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => strings(v, out));
  return out;
}

const cxx = "clang++";
const dir = path.resolve(".lab-tmp/capstone-b/build");
mkdirSync(dir, { recursive: true });

console.log("id".padEnd(26), "diff", "min", "tags", "obj", "cpt", "req", "deep", "quiz", "int", "cn", "tests");
for (const lesson of lessons) {
  const ex = lesson.exercise;
  const cn = chineseCount(lesson);
  if (lesson.trackId !== "capstone") errors.push(`${lesson.id}: trackId`);
  if (lesson.module !== MODULES[lesson.id]) errors.push(`${lesson.id}: module ${lesson.module}`);
  if (!lesson.title || !lesson.subtitle) errors.push(`${lesson.id}: title/subtitle`);
  if (![2, 3].includes(lesson.difficulty)) errors.push(`${lesson.id}: difficulty`);
  if (!(lesson.minutes >= 35 && lesson.minutes <= 45)) errors.push(`${lesson.id}: minutes`);
  if (!(lesson.tags.length >= 4 && lesson.tags.length <= 5)) errors.push(`${lesson.id}: tags`);
  if (lesson.objectives.length !== 4) errors.push(`${lesson.id}: objectives`);
  if (!(lesson.concepts.length >= 6 && lesson.concepts.length <= 8)) errors.push(`${lesson.id}: concepts`);
  if (!(ex.requirements.length >= 4 && ex.requirements.length <= 5)) errors.push(`${lesson.id}: requirements`);
  if (ex.tests.length !== 3) errors.push(`${lesson.id}: tests`);
  if (!(lesson.deepDive.length >= 3 && lesson.deepDive.length <= 5)) errors.push(`${lesson.id}: deepDive`);
  if (lesson.quiz.length !== 2) errors.push(`${lesson.id}: quiz`);
  if (lesson.interview.length !== 2) errors.push(`${lesson.id}: interview`);
  if (!ex.starter.includes("TODO")) errors.push(`${lesson.id}: starter TODO`);
  if (ex.solution.includes("TODO")) errors.push(`${lesson.id}: solution TODO`);
  if (cn < 1200 || cn > 1800) errors.push(`${lesson.id}: chinese ${cn}`);
  if (!ex.hint || !ex.success) errors.push(`${lesson.id}: hint/success`);

  for (const s of strings(lesson)) {
    if (s.includes("`")) errors.push(`${lesson.id}: backtick in string`);
    if (s.includes("${")) errors.push(`${lesson.id}: interpolation in string`);
    if (s.includes("TODO") && s !== ex.starter) errors.push(`${lesson.id}: TODO outside starter`);
    if (s.includes("占位") || s.includes("placeholder")) errors.push(`${lesson.id}: placeholder`);
  }

  for (const q of lesson.quiz) {
    if (q.options.length !== 4) errors.push(`${lesson.id}: quiz options`);
    if (new Set(q.options).size !== 4) errors.push(`${lesson.id}: duplicate options`);
    if (!(q.answer >= 0 && q.answer <= 3)) errors.push(`${lesson.id}: answer`);
    if (!q.explanation) errors.push(`${lesson.id}: explanation`);
  }
  for (const block of [...lesson.concepts, ...lesson.deepDive]) {
    if (!["p", "h", "code", "callout", "table", "list"].includes(block.type)) {
      errors.push(`${lesson.id}: block type ${block.type}`);
    }
    if (block.type === "code" && (!block.title || !block.code)) errors.push(`${lesson.id}: code block`);
    if (block.type === "callout" && (!block.title || !block.text || !block.tone)) errors.push(`${lesson.id}: callout`);
    if (block.type === "table" && (!block.headers || !block.rows)) errors.push(`${lesson.id}: table`);
  }

  const source = path.join(dir, `${lesson.id}.cpp`);
  const binary = path.join(dir, lesson.id);
  const starterSource = path.join(dir, `${lesson.id}-starter.cpp`);
  const starterBinary = path.join(dir, `${lesson.id}-starter`);
  writeFileSync(source, ex.solution, "utf8");
  writeFileSync(starterSource, ex.starter, "utf8");
  let compiled = true;
  try {
    execFileSync(cxx, ["-std=c++20", "-O2", "-pthread", "-Wall", "-Wextra", source, "-o", binary], { stdio: "pipe" });
  } catch (error) {
    compiled = false;
    errors.push(`${lesson.id}: solution compile failed\n${error.stderr}`);
  }
  try {
    execFileSync(cxx, ["-std=c++20", "-O2", "-pthread", "-Wall", "-Wextra", starterSource, "-o", starterBinary], { stdio: "pipe" });
  } catch (error) {
    errors.push(`${lesson.id}: starter compile failed\n${error.stderr}`);
  }

  let passed = 0;
  if (compiled) {
    ex.tests.forEach((test) => {
      const result = spawnSync(binary, [], { input: test.stdin, encoding: "utf8", timeout: 5000 });
      if (result.status !== 0) {
        errors.push(`${lesson.id}/${test.name}: exit ${result.status} ${result.stderr}`);
      } else if (normalizeOutput(result.stdout) !== normalizeOutput(test.expected)) {
        errors.push(
          `${lesson.id}/${test.name}: mismatch\n  expected ${JSON.stringify(normalizeOutput(test.expected))}\n  actual   ${JSON.stringify(normalizeOutput(result.stdout))}`,
        );
      } else {
        passed += 1;
      }
    });
  }
  console.log(
    lesson.id.padEnd(26),
    String(lesson.difficulty).padStart(4),
    String(lesson.minutes).padStart(3),
    String(lesson.tags.length).padStart(4),
    String(lesson.objectives.length).padStart(3),
    String(lesson.concepts.length).padStart(3),
    String(ex.requirements.length).padStart(3),
    String(lesson.deepDive.length).padStart(4),
    String(lesson.quiz.length).padStart(4),
    String(lesson.interview.length).padStart(3),
    String(cn).padStart(4),
    `${passed}/3`,
  );
}

rmSync(dir, { recursive: true, force: true });
if (errors.length) {
  console.log("\nERRORS:");
  errors.forEach((e) => console.log("-", e));
  process.exit(1);
}
console.log("\nALL CHECKS PASSED");
