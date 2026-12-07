export const CURRICULUM = {
  core: [
    {
      id: "core-language",
      title: "语言基础",
      summary: "程序结构、类型、表达式、位运算与控制流",
      lessons: ["hello-cpp", "types", "expressions", "control-flow", "scope-lifetime", "constexpr-basics", "enum-switch", "bitmask-flags", "auto-deduction", "constexpr-functions", "consteval-constinit", "structured-bindings", "if-constexpr", "fold-expressions", "attributes", "decltype", "lambda-generic", "range-for", "switch-init", "three-way-compare"],
    },
    {
      id: "core-data",
      title: "函数与数据",
      summary: "函数、指针、数组、迭代器与容器",
      lessons: ["functions", "pointers", "arrays-iterators", "containers", "references", "string-view", "map-set", "iterator-adaptors", "span-view", "array-md", "unordered-map", "deque-stack", "priority-queue", "set-algorithms", "ranges-views", "projection-sort", "iterator-invalidation", "string-format", "tuple-pair", "optional-expected"],
    },
    {
      id: "core-engineering",
      title: "文本与工程",
      summary: "字符串、流、结构体、调试与预处理",
      lessons: ["strings-streams", "structs-enums", "debugging", "preprocessor", "file-io", "formatting", "assert-logging", "cmake-basics", "string-search", "string-tokenize", "regex-capture", "stream-state", "binary-io", "csv-parse", "log-level", "assert-contract", "cmake-target", "macro-safety", "debug-symbol", "sanitizer-triage"],
    },
  ],
  modern: [
    {
      id: "modern-objects",
      title: "对象模型",
      summary: "类、封装、继承、多态与运算符重载",
      lessons: ["classes-objects", "raii", "inheritance", "operator-overloading", "constructors", "copy-control", "virtual-dispatch", "friend-const", "class-layout", "rule-of-five", "copy-elision", "move-constructor", "inheritance-vtable", "multiple-inheritance", "operator-conversion", "friend-encapsulation", "const-correctness", "static-polymorphism", "object-slicing", "type-erasure"],
    },
    {
      id: "modern-generics",
      title: "资源与泛型",
      summary: "所有权、移动语义、模板与标准算法",
      lessons: ["smart-pointers", "move-semantics", "templates", "algorithms", "unique-ptr", "shared-weak", "template-specialization", "lambda-capture", "template-concepts", "variadic-templates", "sfinae", "type-traits", "range-algorithms", "policy-design", "allocator-aware", "small-buffer", "custom-deleter", "weak-ptr-cycle", "concept-overload", "compile-time-if"],
    },
    {
      id: "modern-errors",
      title: "错误与系统接口",
      summary: "异常、动态内存、文件流与并发",
      lessons: ["exceptions", "dynamic-memory", "io-streams", "concurrency", "exception-safety", "optional-variant", "filesystem", "thread-sync", "error-code", "expected-error", "nothrow-move", "resource-leak", "deadlock", "condition-variable", "atomic-memory-order", "thread-pool", "filesystem-error", "async-future", "stop-token", "sanitizer-exception"],
    },
  ],
  android: [
    {
      id: "android-performance",
      title: "Native 性能基础",
      summary: "缓存、SIMD、NEON 与 NDK 工具链",
      lessons: ["cache-layout", "simd", "neon-intrinsics", "ndk-cmake", "cache-lines", "branch-prediction", "simd-reduction", "neon-dot", "cache-blocking", "prefetch", "false-sharing", "cpu-features", "perf-counters", "autovec", "neon-fma", "neon-transpose", "simd-mask", "simd-string", "simd-horizontal", "neon-conv"],
    },
    {
      id: "android-jni",
      title: "构建与 JNI 边界",
      summary: "Gradle/CMake、签名、数组、DirectBuffer 与生命周期",
      lessons: ["android-build", "jni-signature", "jni-buffers", "jni-lifecycle", "jni-strings", "jni-objects", "jni-exceptions", "jni-threads", "jni-register", "jni-global-local", "jni-reference-table", "jni-critical", "jni-direct-buffer", "jni-array-copy", "jni-classloader", "jni-callback", "jni-thread-attach", "jni-exception-clear", "jni-performance", "jni-native-memory"],
    },
    {
      id: "android-native",
      title: "Native 工程化",
      summary: "线程、内存、性能分析与量化内核",
      lessons: ["native-threads", "android-memory", "android-profiling", "neon-quant", "native-allocator", "native-tracing", "native-benchmark", "native-sanitizers", "native-thread-pool", "native-condvar", "native-atomic", "native-memory-map", "native-jemalloc", "native-heap-profile", "native-perfetto", "native-systrace", "native-bench-flags", "native-hw-counters", "native-asan", "native-hwasan"],
    },
  ],
  inference: [
    {
      id: "inference-operators",
      title: "张量与核心算子",
      summary: "布局、GEMM、卷积与量化",
      lessons: ["tensor-layout", "gemm", "convolution", "quantization", "tensor-broadcast", "im2col", "depthwise-conv", "int8-gemm", "tensor-strides", "gemm-tiling", "gemm-register", "conv-winograd", "conv-direct", "operator-bench", "quant-scale", "quant-zero-point", "int8-accum", "im2col-padding", "depthwise-multiplier", "tensor-transpose"],
    },
    {
      id: "inference-graph",
      title: "数值与计算图",
      summary: "Softmax、融合、量化 FC 与图执行",
      lessons: ["softmax", "fusion", "quantized-fc", "model-graph", "layernorm", "gelu", "graph-toposort", "operator-fusion", "softmax-stable", "softmax-online", "layernorm-fused", "gelu-approx", "graph-constant-fold", "graph-dead-code", "graph-memory", "graph-scheduler", "graph-quant", "graph-fusion-pass", "graph-layout", "graph-bench"],
    },
    {
      id: "inference-systems",
      title: "系统级推理优化",
      summary: "Attention、内存规划、线程与数值测试",
      lessons: ["attention", "memory-planner", "runtime-threads", "numerical-testing", "kv-cache", "arena-allocator", "thread-pool-infer", "perf-model", "attention-flash", "attention-mask", "kv-cache-paged", "memory-pool", "thread-affinity", "runtime-dispatch", "num-stability", "num-tolerance", "runtime-allocator", "perf-roofline", "perf-bandwidth", "runtime-profiler"],
    },
  ],
  systems: [
    {
      id: "systems-compile",
      title: "编译与目标文件",
      summary: "编译流水线、ELF、优化与静态链接",
      lessons: ["build-pipeline", "elf-sections", "compiler-optimizations", "static-link", "object-file", "relocation", "inline-odr", "lto", "compile-frontend", "compile-ir", "compile-assembly", "compile-debug-info", "elf-symbols", "elf-relocations", "elf-segments", "linker-script", "archive-link", "weak-symbol", "section-gc", "build-repro"],
    },
    {
      id: "systems-load",
      title: "链接与加载",
      summary: "动态链接、进程映像、内存布局与 TLS",
      lessons: ["dynamic-link", "program-load", "memory-layout", "tls-runtime", "plt-got", "lazy-binding", "init-fini", "tls-model", "loader-elf", "loader-interp", "loader-reloc", "loader-init", "symbol-version", "rpath-runpath", "preload", "dlopen", "tls-dynamic", "auxv", "vdso", "plt-got-lazy"],
    },
    {
      id: "systems-abi",
      title: "ABI、安全与工具",
      summary: "结构体布局、交叉编译、加固与符号",
      lessons: ["abi-layout", "cross-platform", "sandbox-security", "symbol-tools", "calling-convention", "vtable-layout", "stack-unwind", "hardening", "abi-struct", "abi-bitfield", "abi-varargs", "abi-vector", "abi-exception", "cross-sysroot", "cross-qemu", "security-cfi", "security-aslr", "security-relro", "unwind-dwarf", "symbol-demangle"],
    },
  ],
  capstone: [
    {
      id: "capstone-language",
      title: "语言与算法挑战",
      summary: "文本检索、JSON、分配器与线程池",
      lessons: ["capstone-text-index", "capstone-json", "capstone-allocator", "capstone-threadpool", "capstone-lru", "capstone-ring-buffer", "capstone-string-algo", "capstone-bitmap", "capstone-trie", "capstone-regex-engine", "capstone-csv-query", "capstone-object-pool", "capstone-task-graph", "capstone-lockfree-queue", "capstone-bloom", "capstone-skiplist", "capstone-diff", "capstone-compress", "capstone-topk", "capstone-scheduler"],
    },
    {
      id: "capstone-systems",
      title: "系统与边界挑战",
      summary: "JNI、崩溃符号化、Softmax 与图执行",
      lessons: ["capstone-jni", "capstone-debug", "capstone-softmax", "capstone-graph", "capstone-jni-callback", "capstone-crash-parser", "capstone-quant-softmax", "capstone-graph-opt", "capstone-elf-loader", "capstone-linker", "capstone-abi-checker", "capstone-symbolizer", "capstone-sanitizer-report", "capstone-jni-bridge", "capstone-elf-inspector", "capstone-stack-unwind", "capstone-coredump", "capstone-jni-thread", "capstone-security-audit", "capstone-build-system"],
    },
    {
      id: "capstone-end",
      title: "端到端挑战",
      summary: "融合 GEMM、量化推理、链接器与推理运行时",
      lessons: ["capstone-fused-gemm", "capstone-quant-infer", "capstone-mini-linker", "capstone-edge-runtime", "capstone-gemm-tile", "capstone-int8-runtime", "capstone-linker-symbol", "capstone-edge-pipeline", "capstone-llm-runtime", "capstone-attention-kernel", "capstone-kv-manager", "capstone-graph-compiler", "capstone-model-loader", "capstone-infer-server", "capstone-bench-suite", "capstone-edge-deploy", "capstone-memory-planner", "capstone-operator-fusion", "capstone-quant-pipeline", "capstone-e2e-demo"],
    },
  ],
};

export const TRACK_SEQUENCES = Object.fromEntries(
  Object.entries(CURRICULUM).map(([trackId, modules]) => [
    trackId,
    modules.flatMap((module) => module.lessons),
  ]),
);

export const ALL_LESSON_IDS = Object.values(TRACK_SEQUENCES).flat();
