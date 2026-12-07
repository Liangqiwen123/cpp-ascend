#!/usr/bin/env node
import { execFile, spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { MODULE_PROJECTS } from "../src/data/module-projects.js";
import { normalizeOutput } from "../src/utils.js";

const run = promisify(execFile);
const cxx = process.env.CXX || "clang++";
const workdir = await mkdtemp(path.join(tmpdir(), "native-atlas-projects-"));
let passed = 0;
let failed = 0;
const failures = [];

function runProgram(binary, input) {
  return new Promise((resolve, reject) => {
    const child = spawn(binary, [], { stdio: ["pipe", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      reject(new Error("运行超时"));
    }, 20000);
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        const error = new Error(`进程退出码 ${code}`);
        error.stderr = stderr;
        error.code = code;
        reject(error);
      } else resolve(stdout);
    });
    child.stdin.end(input || "");
  });
}

console.log(`\nNative Atlas · Module Projects validating ${MODULE_PROJECTS.length} projects with ${cxx}\n`);
for (const project of MODULE_PROJECTS) {
  const source = path.join(workdir, `${project.id}.cpp`);
  const binary = path.join(workdir, project.id);
  await writeFile(source, project.exercise.solution, "utf8");
  try {
    await run(cxx, ["-std=c++20", "-O2", "-pthread", "-Wall", "-Wextra", source, "-o", binary], {
      timeout: 30000,
      maxBuffer: 4 * 1024 * 1024,
    });
  } catch (error) {
    failed += project.exercise.tests.length;
    failures.push({ project, message: `编译失败: ${(error.stderr || error.message).trim()}` });
    console.log(`✗ ${project.id.padEnd(28)} compile failed`);
    continue;
  }
  for (const test of project.exercise.tests) {
    try {
      const stdout = await runProgram(binary, test.stdin);
      if (normalizeOutput(stdout) === normalizeOutput(test.expected)) passed += 1;
      else {
        failed += 1;
        failures.push({ project, test, message: "输出不一致" });
        console.log(`✗ ${project.id.padEnd(28)} ${test.name} failed`);
      }
    } catch (error) {
      failed += 1;
      failures.push({ project, test, message: `运行失败: ${(error.stderr || error.message).trim()}` });
      console.log(`✗ ${project.id.padEnd(28)} ${test.name} runtime error`);
    }
  }
}
if (failures.length) {
  console.log(`\n${"=".repeat(72)}\n`);
  for (const failure of failures) {
    console.log(`[${failure.project.id}]${failure.test ? ` ${failure.test.name}` : ""}`);
    console.log(failure.message);
  }
}
console.log(`${"─".repeat(72)}`);
console.log(`Projects: ${MODULE_PROJECTS.length} · Result: ${passed} passed, ${failed} failed, ${passed + failed} total`);
await rm(workdir, { recursive: true, force: true });
process.exit(failed === 0 ? 0 : 1);
