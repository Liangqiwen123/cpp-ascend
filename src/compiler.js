import { normalizeOutput } from "./utils.js";

const WANDBOX_ENDPOINT = "https://wandbox.org/api/compile.json";
const DEFAULT_TIMEOUT = 70000;

export class CompilerServiceError extends Error {
  constructor(message, { kind = "network", retryable = true } = {}) {
    super(message);
    this.name = "CompilerServiceError";
    this.kind = kind;
    this.retryable = retryable;
  }
}

export async function runCpp({ code, stdin = "", compiler = "gcc-13.2.0", timeout = DEFAULT_TIMEOUT }) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeout);
  const started = performance.now();

  try {
    let response;
    try {
      response = await fetch(WANDBOX_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          compiler,
          stdin,
          // Wandbox 的 GCC/Clang 选项表使用 c++2a 作为 C++20 的别名。
          options: "warning,c++2a",
        }),
        signal: controller.signal,
      });
    } catch (error) {
      if (error.name === "AbortError") {
        throw new CompilerServiceError("编译请求超时。公共沙箱可能正在排队，请稍后重试。", {
          kind: "timeout",
        });
      }
      throw new CompilerServiceError(
        "无法连接在线编译服务。请检查网络，或稍后重试。学习和代码草稿仍会保存在本地。",
        { kind: "network" },
      );
    }

    if (!response.ok) {
      if (response.status === 429) {
        throw new CompilerServiceError(
          "在线沙箱请求过于频繁（429）。请等待几十秒后再运行，避免连续点击。",
          { kind: "rate-limit" },
        );
      }
      throw new CompilerServiceError(
        `在线编译服务返回 HTTP ${response.status}，请稍后重试。`,
        { kind: "http" },
      );
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw new CompilerServiceError("在线编译服务返回了无法解析的响应，请稍后重试。", {
        kind: "parse",
      });
    }

    const status = Number.parseInt(data.status ?? "1", 10);
    const compileError = (data.compiler_error || "").trim();
    const compilerOutput = (data.compiler_output || "").trim();
    const stdout = data.program_output || "";
    const stderr = data.program_error || "";
    const signal = (data.signal || "").trim();
    const duration = performance.now() - started;

    return {
      ok: status === 0 && !compileError && !signal,
      status,
      signal,
      stdout,
      stderr,
      compileError,
      compilerOutput,
      duration,
      raw: data,
    };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function runExercise({
  lesson,
  code,
  compiler,
  onProgress = () => {},
  onTestStart = () => {},
}) {
  const tests = lesson.exercise.tests;
  const results = [];
  let compileFailure = null;

  for (let index = 0; index < tests.length; index += 1) {
    const test = tests[index];
    onTestStart(index, test);
    const started = performance.now();

    let run;
    try {
      run = await runCpp({ code, stdin: test.stdin, compiler });
    } catch (error) {
      results.push({
        test,
        index,
        status: "error",
        stdout: "",
        stderr: "",
        error: error.message,
        duration: performance.now() - started,
      });
      onProgress(results.at(-1), index, tests.length);
      throw error;
    }

    if (run.compileError) {
      compileFailure = run;
      results.push({
        test,
        index,
        status: "compile-error",
        stdout: "",
        stderr: "",
        compileError: run.compileError,
        duration: run.duration,
      });
      onProgress(results.at(-1), index, tests.length);
      for (let rest = index + 1; rest < tests.length; rest += 1) {
        results.push({
          test: tests[rest],
          index: rest,
          status: "skipped",
          stdout: "",
          stderr: "",
          duration: 0,
        });
        onProgress(results.at(-1), rest, tests.length);
      }
      break;
    }

    const pass = run.status === 0 && normalizeOutput(run.stdout) === normalizeOutput(test.expected);
    results.push({
      test,
      index,
      status: pass ? "passed" : "failed",
      stdout: run.stdout,
      stderr: run.stderr,
      statusCode: run.status,
      signal: run.signal,
      duration: run.duration,
    });
    onProgress(results.at(-1), index, tests.length);
  }

  return {
    results,
    compileFailure,
    passed: results.filter((result) => result.status === "passed").length,
    total: tests.length,
    allPassed: results.length === tests.length && results.every((r) => r.status === "passed"),
  };
}
