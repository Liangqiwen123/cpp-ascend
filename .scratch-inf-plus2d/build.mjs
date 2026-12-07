import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = new URL(".", import.meta.url);
const path = (name) => fileURLToPath(new URL(name, here));

let template = readFileSync(path("template.js"), "utf8");

const replacements = new Map();

const lessons = [
  { key: "IM2COL", exe: "im2col_solution", input: (i) => `im2col_t${i}.txt` },
  { key: "DW", exe: "depthwise_solution", input: (i) => `dw_t${i}.txt` },
  { key: "TR", exe: "transpose_solution", input: (i) => `tr_t${i}.txt` },
];

for (const lesson of lessons) {
  for (let index = 1; index <= 5; index += 1) {
    const stdin = readFileSync(path(lesson.input(index)), "utf8");
    const stdout = execFileSync(path(lesson.exe), [], { input: stdin, encoding: "utf8" });
    replacements.set(`IN_${lesson.key}_${index}`, stdin);
    replacements.set(`EXP_${lesson.key}_${index}`, stdout);
  }
}

const files = {
  CODE_IM2COL: "snippet_im2col.txt",
  CODE_DEPTHWISE: "snippet_depthwise.txt",
  CODE_TRANSPOSE: "snippet_transpose.txt",
  STARTER_IM2COL: "im2col_starter.cpp",
  STARTER_DEPTHWISE: "depthwise_starter.cpp",
  STARTER_TRANSPOSE: "transpose_starter.cpp",
  SOLUTION_IM2COL: "im2col_solution.cpp",
  SOLUTION_DEPTHWISE: "depthwise_solution.cpp",
  SOLUTION_TRANSPOSE: "transpose_solution.cpp",
};

for (const [key, file] of Object.entries(files)) {
  replacements.set(key, readFileSync(path(file), "utf8"));
}

for (const [key, value] of replacements) {
  const token = `"@@${key}@@"`;
  const count = template.split(token).length - 1;
  if (count !== 1) {
    throw new Error(`marker ${key} expected once, found ${count}`);
  }
  template = template.replace(token, JSON.stringify(value));
}

if (/@@[A-Z0-9_]+@@/.test(template)) {
  throw new Error("unreplaced marker left");
}
if (template.includes("`")) {
  throw new Error("backtick found");
}

writeFileSync(
  "/Users/liangqiwen/DeepSeekWork/cpp-ascend/src/data/inference-lab-plus2-d.js",
  template,
);
console.log("wrote", template.length, "bytes");
