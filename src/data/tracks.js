export const TRACKS = [
  {
    id: "core",
    code: "CORE",
    index: "01",
    title: "现代 C++ 地基",
    tagline: "把语言用对，而不只是让它跑起来",
    description:
      "从编译链路、类型系统到容器与引用，建立一套不会在复杂工程里崩塌的 C++ 基本功。",
    icon: "code",
    accent: "mint",
    outcome: "能独立写出结构清晰、类型安全、可直接编译的 C++ 程序",
    range: "01—12",
  },
  {
    id: "modern",
    code: "MODERN",
    index: "02",
    title: "现代 C++ 与工程能力",
    tagline: "RAII、所有权与并发，写出可维护的原生代码",
    description:
      "掌握现代 C++ 的核心武器：RAII、智能指针、移动语义、模板、算法与多线程。",
    icon: "layers",
    accent: "amber",
    outcome: "能用现代 C++ 设计资源安全、可复用、可并行的工程组件",
    range: "13—24",
  },
  {
    id: "android",
    code: "ANDROID",
    index: "03",
    title: "性能工程与 Android NDK",
    tagline: "从缓存友好到 JNI，把 C++ 放进真实 App",
    description:
      "理解缓存、SIMD 与 ABI，掌握 NDK 工具链、CMake、JNI 生命周期与 NEON 量化内核。",
    icon: "smartphone",
    accent: "blue",
    outcome: "能构建 Android Native 库，并用 JNI 安全地与 Kotlin/Java 协作",
    range: "25—36",
  },
  {
    id: "inference",
    code: "EDGE AI",
    index: "04",
    title: "端侧模型推理优化",
    tagline: "让模型在手机上更快、更小、更稳",
    description:
      "从张量布局、GEMM 分块到量化、Softmax 稳定性与算子融合，搭建完整的端侧优化心智模型。",
    icon: "cpu",
    accent: "violet",
    outcome: "能识别推理热点，并用布局、量化与融合策略把算子做快",
    range: "37—48",
  },
  {
    id: "systems",
    code: "LINKER",
    index: "05",
    title: "编译、链接与程序运行",
    tagline: "从源代码到进程，理解程序真正的一生",
    description:
      "以《程序员的自我修养》为主线，深入 ELF、符号、重定位、静态/动态链接、虚拟内存、ABI 与工具链。",
    icon: "link",
    accent: "rose",
    outcome: "能解释构建、链接、加载与崩溃现场，并用工具定位二进制问题",
    range: "49—60",
  },
  {
    id: "capstone",
    code: "CAPSTONE",
    index: "06",
    title: "综合挑战",
    tagline: "把语言、系统与推理内核放进完整问题",
    description:
      "十二个跨章节挑战：文本检索、JSON、分配器、线程池、JNI、符号化、Softmax、图执行、融合 GEMM、量化推理、链接器与推理运行时。用可运行测试检验真正的综合能力。",
    icon: "trophy",
    accent: "magenta",
    outcome: "能独立拆解并实现跨 C++、系统与推理边界的综合任务",
    range: "61—72",
  },
];

export const DIFFICULTY = {
  1: { label: "入门", className: "easy" },
  2: { label: "进阶", className: "medium" },
  3: { label: "挑战", className: "hard" },
};

export const COMPILERS = [
  { id: "gcc-13.2.0", label: "GCC 13.2", note: "默认 · 稳定" },
  { id: "clang-17.0.1", label: "Clang 17", note: "Android 工具链同源" },
];

export const SITE = {
  name: "Native Atlas",
  repo: "https://github.com/Liangqiwen123/cpp-ascend",
  pages: "https://liangqiwen123.github.io/cpp-ascend/",
  author: "Liangqiwen123",
};
