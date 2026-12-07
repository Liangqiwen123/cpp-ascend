export const LESSON_DIAGRAMS = {
  "core-language": {
    label: "LANGUAGE",
    title: "源码 → 语法树 → 求值",
    nodes: ["Source", "Token / AST", "Semantics", "Evaluation"],
    note: "先确认语法结构，再检查类型、对象生命周期与副作用顺序，最后才谈运行结果。",
  },
  "core-data": {
    label: "DATA",
    title: "对象、指针与容器",
    nodes: ["Object", "Pointer / Ref", "Container", "Iterator"],
    note: "指针和迭代器都只是地址/位置的抽象；失效规则来自所指向对象的生命周期。",
  },
  "core-engineering": {
    label: "BUILD",
    title: "文本、调试与构建",
    nodes: ["Source", "Preprocess", "Compile", "Debug"],
    note: "预处理改变 token 流，编译把语义变成目标文件；调试要看符号和实际布局。",
  },
  "modern-objects": {
    label: "OBJECT",
    title: "对象模型与动态派发",
    nodes: ["Object", "Layout", "vptr / vtable", "Dispatch"],
    note: "继承先影响对象布局，再影响虚调用；构造/析构期间虚派发有特殊规则。",
  },
  "modern-generics": {
    label: "GENERICS",
    title: "模板、所有权与算法",
    nodes: ["Template", "Instantiation", "Ownership", "Algorithm"],
    note: "模板在编译期生成具体代码；所有权决定移动、拷贝和析构的代价。",
  },
  "modern-errors": {
    label: "ERRORS",
    title: "错误路径与资源",
    nodes: ["Operation", "Error", "Exception / optional", "Recovery"],
    note: "异常安全等级描述失败时对象是否仍有效；RAII 是恢复路径的基础。",
  },
  "android-performance": {
    label: "NATIVE PERF",
    title: "缓存、SIMD 与工具链",
    nodes: ["Memory", "Cache Line", "SIMD / NEON", "Profile"],
    note: "先测缓存与分支，再谈向量化；没有 profile 的优化只是猜测。",
  },
  "android-jni": {
    label: "JNI",
    title: "Java 与 Native 边界",
    nodes: ["Java", "JNI Env", "Native", "Return"],
    note: "JNI 边界两侧的内存、异常和线程规则不同；局部引用有严格生命周期。",
  },
  "android-native": {
    label: "NATIVE OPS",
    title: "线程、内存与观测",
    nodes: ["Thread", "Allocator", "Trace", "Optimize"],
    note: "native 性能问题通常在分配、锁和符号缺失上；先把现场变成可观测数据。",
  },
  "inference-operators": {
    label: "OPERATORS",
    title: "张量到核心算子",
    nodes: ["Tensor", "GEMM", "Conv", "Quantize"],
    note: "算子性能由布局、tile、复用和精度共同决定；先固定数值语义再优化。",
  },
  "inference-graph": {
    label: "GRAPH",
    title: "数值与图执行",
    nodes: ["Graph", "Toposort", "Fusion", "Execute"],
    note: "图优化改变执行顺序和中间张量数量；融合要证明数学等价。",
  },
  "inference-systems": {
    label: "RUNTIME",
    title: "Attention、内存与线程",
    nodes: ["Attention", "KV Cache", "Memory Plan", "Threads"],
    note: "端侧推理常被内存和带宽限制；KV cache 与 arena 决定峰值。",
  },
  "systems-compile": {
    label: "COMPILE",
    title: "源码到目标文件",
    nodes: ["Source", "Object", "ELF", "Link"],
    note: "编译器只保证翻译单元内的语义；链接器负责符号、重定位和段布局。",
  },
  "systems-load": {
    label: "LOAD",
    title: "ELF 到进程映像",
    nodes: ["ELF", "Loader", "Memory Map", "TLS"],
    note: "加载器建立映射、解析重定位并初始化 TLS；PLT/GOT 决定动态调用路径。",
  },
  "systems-abi": {
    label: "ABI",
    title: "调用约定与二进制边界",
    nodes: ["ABI", "Call", "Stack", "Harden"],
    note: "ABI 规定参数、返回、对齐和名字修饰；跨编译器边界时布局比语法更重要。",
  },
  "capstone-language": {
    label: "CAPSTONE",
    title: "输入 → 结构 → 算法 → 输出",
    nodes: ["Input", "Data Structure", "Algorithm", "Output"],
    note: "先把输入约束和数据不变量写清，再选结构；最后用边界测试验证。",
  },
  "capstone-systems": {
    label: "CAPSTONE",
    title: "边界、调试与数值",
    nodes: ["Boundary", "Debug", "Numerics", "Graph"],
    note: "系统挑战要同时处理 ABI、符号、异常和数值误差；不能只看 happy path。",
  },
  "capstone-end": {
    label: "CAPSTONE",
    title: "端到端推理管线",
    nodes: ["Model", "Tile / Quant", "Runtime", "Deploy"],
    note: "端到端性能由最慢阶段决定；正确性、内存、延迟和功耗要一起验收。",
  },
};

export function getLessonDiagram(lesson) {
  return LESSON_DIAGRAMS[lesson.moduleId] || {
    label: "NATIVE",
    title: "从概念到可执行验证",
    nodes: ["Concept", "Code", "Test", "Explain"],
    note: "每一关都按理解、实现、测试、口述四步闭环。",
  };
}
