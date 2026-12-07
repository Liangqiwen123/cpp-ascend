import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { INFERENCE_LAB_PLUS2_D_LESSONS } from "../src/data/inference-lab-plus2-d.js";

function normalize(value) {
  return String(value ?? "")
    .replaceAll("\r\n", "\n")
    .replaceAll("\r", "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, ""))
    .join("\n")
    .replace(/\n+$/g, "");
}

const dir = mkdtempSync(path.join(tmpdir(), "plus2d-"));
let passed = 0;
let failed = 0;
const failures = [];

for (const lesson of INFERENCE_LAB_PLUS2_D_LESSONS) {
  for (const [kind, source] of [
    ["solution", lesson.exercise.solution],
    ["starter", lesson.exercise.starter],
  ]) {
    const cpp = path.join(dir, `${lesson.id}-${kind}.cpp`);
    const bin = path.join(dir, `${lesson.id}-${kind}`);
    writeFileSync(cpp, source, "utf8");
    const compile = spawnSync(
      "clang++",
      ["-std=c++20", "-O2", "-pthread", "-Wall", "-Wextra", "-Werror", "-pedantic", cpp, "-o", bin],
      { encoding: "utf8" },
    );
    if (compile.status !== 0) {
      failed += 1;
      failures.push(`${lesson.id} ${kind} 编译失败:\n${compile.stderr}`);
      continue;
    }
    if (kind === "starter") continue;
    for (const test of lesson.exercise.tests) {
      const run = spawnSync(bin, [], { input: test.stdin, encoding: "utf8", timeout: 15000 });
      if (run.status !== 0) {
        failed += 1;
        failures.push(`${lesson.id} / ${test.name} 运行失败: ${run.stderr}`);
        continue;
      }
      if (normalize(run.stdout) === normalize(test.expected)) {
        passed += 1;
        console.log(`PASS ${lesson.id} / ${test.name}`);
      } else {
        failed += 1;
        failures.push(
          `${lesson.id} / ${test.name} 输出不一致\n expected=${JSON.stringify(normalize(test.expected))}\n actual  =${JSON.stringify(normalize(run.stdout))}`,
        );
        console.log(`FAIL ${lesson.id} / ${test.name}`);
      }
    }
  }
}

if (failures.length) {
  console.log("\n" + failures.join("\n\n"));
}
console.log(`\nResult: ${passed} passed, ${failed} failed`);
rmSync(dir, { recursive: true, force: true });
process.exit(failed === 0 ? 0 : 1);
