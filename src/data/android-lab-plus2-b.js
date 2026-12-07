// Native Lab · Android Native 性能基础扩容 B 组：特性探测、性能计数器与自动向量化
// 三节都是纯 C++20 的 stdin/stdout 实验，不依赖 Android 运行时、NDK 头文件或 ARM intrinsics。
// 写法与 performance.js 一致：concepts 只使用 p / h / code / table / callout / list 等块。
// 字符串统一使用普通双引号并显式转义换行，避免模板字面量。

export const ANDROID_LAB_PLUS2_B_LESSONS = [
  {
    id: "cpu-features",
    trackId: "android",
    module: "Native 性能基础",
    title: "CPU 特性探测与运行时分发",
    subtitle: "编译期宏回答不了「这台设备能不能跑」，答案要在运行时读。",
    difficulty: 3,
    minutes: 34,
    tags: ["cpu-features", "HWCAP", "getauxval", "运行时分发", "NDK"],
    objectives: [
      "区分编译期 ISA 宏与运行时特性位各自能回答的问题",
      "读 HWCAP 与 cpu-features 风格的特性清单，判断专用内核是否可用",
      "用一次选择加函数指针缓存设计「基线 + 专用 + 回退」的分发路径",
    ],
    concepts: [
      {
        type: "p",
        text: "编译期宏只回答「目标 ABI 允许什么」，不回答「这台设备支持什么」。例如 __ARM_NEON 在 arm64 上恒为真，因为 ABI 把 NEON 当成必备；armv7 上 NEON 却是可选扩展，低端芯片、模拟器和某些虚拟化环境都可能缺。若只看宏就调用 dotprod 或 i8mm 指令，运气不好会直接收到 SIGILL。上线前的判断必须来自运行时。",
      },
      {
        type: "code",
        title: "NDK 的 cpu-features 接口",
        code: "#include <cpu-features.h>\n#include <cstdint>\n\nconst std::uint64_t caps = android_getCpuFeatures();\n#if defined(__aarch64__)\nconst bool hasDotProd =\n    (caps & ANDROID_CPU_ARM64_FEATURE_ASIMDDP) != 0;\n#else\nconst bool hasNeon =\n    (caps & ANDROID_CPU_ARM_FEATURE_NEON) != 0;\n#endif",
      },
      {
        type: "h",
        text: "探测来源不止一种，口径并不相同",
      },
      {
        type: "table",
        headers: ["来源", "能回答什么", "局限"],
        rows: [
          ["编译期宏", "目标 ABI 是否允许某类指令", "完全不反映当前设备"],
          ["getauxval(AT_HWCAP)", "内核对当前进程暴露的 ISA 特性位", "要自己处理位定义与内核版本差异"],
          ["/proc/cpuinfo 的 Features", "一份可读的特性文本清单", "格式随架构与内核变化，容器里可能不可见"],
          ["android_getCpuFeatures", "NDK 已封装的常见特性", "新特性位依赖较新的 NDK 头文件"],
        ],
      },
      {
        type: "p",
        text: "HWCAP 是一张位图：某一位存在，表示内核允许用户态使用对应指令族。arm64 上常用 AT_HWCAP 与 AT_HWCAP2，位定义来自内核头文件。NDK 把常见位包装成 ANDROID_CPU_ARM64_FEATURE_* 常量，能避免自己抄魔数。要注意「内核允许」与「每个核都有」并不是同一件事：手机 SoC 通常同构，但虚拟化、内核参数与异构调度仍可能让可用性发生变化。",
      },
      {
        type: "code",
        title: "直接读辅助向量",
        code: "#include <sys/auxv.h>\n\n// 位定义来自 <asm/hwcap.h>，不同内核版本可能缺失\nconst unsigned long hwcap = getauxval(AT_HWCAP);\nconst bool hasAsimd = (hwcap & HWCAP_ASIMD) != 0;\n#if defined(__aarch64__)\nconst bool hasDotProd = (hwcap & HWCAP_ASIMDDP) != 0;\n#endif",
      },
      {
        type: "callout",
        tone: "warn",
        title: "探测有成本，不要放进热路径",
        text: "getauxval 与 android_getCpuFeatures 都不是零成本，更糟的是每次调用都重新做分支会让编译器无法内联内核。把结果缓存到初始化阶段，多线程用 std::once_flag 或静态初始化保证只算一次。同时留一个环境变量强制走基线，出现疑似 SIGILL 时能快速复现和对比。",
      },
      {
        type: "h",
        text: "分发结构：基线、专用、一次选择",
      },
      {
        type: "p",
        text: "成熟的做法是三层：基线内核只用 ABI 保证的指令；专用内核使用 target 属性或单独编译单元，里面才可以出现 dotprod、i8mm；初始化时选一次函数指针。这样即使专用路径判断错误，也只需要改选择逻辑，不用重写算子。间接调用会阻止内联，批太小时开销可能吃掉向量化收益，所以内核应尽量一次处理较大批次。",
      },
      {
        type: "code",
        title: "函数指针分发",
        code: "using dot_fn = std::int32_t (*)(const std::int8_t*, const std::int8_t*, int);\n\nstatic dot_fn pick_dot() {\n#if defined(__aarch64__)\n    if (cpu_has_dotprod()) return dot_i8_dotprod;\n#endif\n    return dot_i8_baseline;\n}\n\n// 初始化阶段选一次，热路径只保留间接调用\nstatic const dot_fn kDot = pick_dot();",
      },
      {
        type: "p",
        text: "更极致的方案是 ELF 的 ifunc 或函数多版本，让加载器在重定位阶段选实现。它省掉一次间接跳转，但 Android 的 Bionic 支持有限，调试与符号化都更麻烦，工程上函数指针通常已经够用。关键不是选哪种机制，而是把选择结果与原因记录一次，线上能回答「这台设备走了哪条路径」。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "测试要覆盖两条路径",
        text: "CI 至少跑一次基线内核和一次专用内核；用环境变量强制基线，能在没有老设备的条件下验证回退逻辑。真机覆盖低端机与模拟器，崩溃后用 tombstone 的 backtrace 判断是哪个内核触发了非法指令。不要把编译期宏当成运行时开关。",
      },
    ],
    exercise: {
      title: "特性探查与内核选择",
      brief:
        "沙箱里没有 Android 运行时，这里用一份 HWCAP 风格的特性清单模拟 android_getCpuFeatures 的返回结果，再按内核声明的需求做分发决策。真实代码只是把清单换成位运算，选择逻辑完全一样。",
      requirements: [
        "第一行读特性数量 f，第二行读 f 个以空格分隔的特性名；f 为 0 时第二行没有内容",
        "第三行读内核数量 k，随后 k 行：内核名、tier、需求数 r、r 个需求特性名",
        "逐个内核输出一行：需求全部满足为 candidate <name>: eligible，否则为 candidate <name>: missing <按声明顺序用逗号连接的缺失项，重复只报一次>",
        "在 eligible 的内核中选 tier 最高者，tier 相同取先出现者；没有 eligible 时回退到 scalar，tier 为 0",
        "最后输出 selected: <name> tier=<tier> 与 mode: <specialized|baseline>；tier 大于 0 为 specialized",
      ],
      starter: "#include <iostream>\n#include <set>\n#include <string>\n#include <vector>\n\nstruct Kernel {\n    std::string name;\n    int tier = 0;\n    std::vector<std::string> requires_features;\n};\n\nint main() {\n    int featureCount = 0;\n    if (!(std::cin >> featureCount)) return 0;\n    std::vector<std::string> featureList(featureCount);\n    for (std::string& feature : featureList) std::cin >> feature;\n\n    int kernelCount = 0;\n    std::cin >> kernelCount;\n    std::vector<Kernel> kernels(kernelCount);\n    for (Kernel& kernel : kernels) {\n        int requirementCount = 0;\n        std::cin >> kernel.name >> kernel.tier >> requirementCount;\n        kernel.requires_features.resize(requirementCount);\n        for (std::string& feature : kernel.requires_features) std::cin >> feature;\n    }\n\n    // TODO: 建立特性集合，逐个判断内核是否可用，记录 tier 最高的候选，\n    // 然后输出 candidate、selected 与 mode 三组结果。\n\n    return 0;\n}",
      solution: "#include <iostream>\n#include <set>\n#include <string>\n#include <vector>\n\nstruct Kernel {\n    std::string name;\n    int tier = 0;\n    std::vector<std::string> requires_features;\n};\n\nstatic std::string missing_features(\n    const std::vector<std::string>& required,\n    const std::set<std::string>& available) {\n    std::string missing;\n    std::set<std::string> reported;\n    for (const std::string& feature : required) {\n        if (available.count(feature) != 0) continue;\n        if (!reported.insert(feature).second) continue;\n        if (!missing.empty()) missing += ',';\n        missing += feature;\n    }\n    return missing;\n}\n\nint main() {\n    int featureCount = 0;\n    if (!(std::cin >> featureCount)) return 0;\n    std::vector<std::string> featureList(featureCount);\n    for (std::string& feature : featureList) std::cin >> feature;\n\n    int kernelCount = 0;\n    std::cin >> kernelCount;\n    std::vector<Kernel> kernels(kernelCount);\n    for (Kernel& kernel : kernels) {\n        int requirementCount = 0;\n        std::cin >> kernel.name >> kernel.tier >> requirementCount;\n        kernel.requires_features.resize(requirementCount);\n        for (std::string& feature : kernel.requires_features) std::cin >> feature;\n    }\n\n    const std::set<std::string> available(featureList.begin(), featureList.end());\n    int best = -1;\n    for (int index = 0; index < kernelCount; ++index) {\n        const std::string missing =\n            missing_features(kernels[index].requires_features, available);\n        if (missing.empty()) {\n            std::cout << \"candidate \" << kernels[index].name\n                      << \": eligible\\n\";\n            if (best < 0 || kernels[index].tier > kernels[best].tier) best = index;\n        } else {\n            std::cout << \"candidate \" << kernels[index].name\n                      << \": missing \" << missing << '\\n';\n        }\n    }\n\n    std::string selected = \"scalar\";\n    int selectedTier = 0;\n    if (best >= 0) {\n        selected = kernels[best].name;\n        selectedTier = kernels[best].tier;\n    }\n    std::cout << \"selected: \" << selected << \" tier=\" << selectedTier << '\\n';\n    std::cout << \"mode: \" << (selectedTier > 0 ? \"specialized\" : \"baseline\")\n              << '\\n';\n    return 0;\n}",
      hint: "先把特性名放进 std::set 做 O(log n) 查询；再写一个按需求顺序收集缺失项的函数，用第二个 set 去重。遍历内核时只替换 tier 严格更高的候选，天然满足同 tier 取先出现者。",
      success: "你现在能解释「为什么同一个 APK 在不同设备上走不同内核」，也能把选择逻辑与特性探测分开测试。下一节把这套判断落到可量化的计数器上。",
      tests: [
        {
          name: "NEON 基线可用",
          stdin: "2\nfp asimd\n2\nneon 1 1 asimd\nscalar 0 0\n",
          expected:
            "candidate neon: eligible\ncandidate scalar: eligible\nselected: neon tier=1\nmode: specialized\n",
        },
        {
          name: "缺少一个专用特性",
          stdin: "2\nfp asimd\n2\ndotprod 2 2 asimd asimddp\nneon 1 1 asimd\n",
          expected:
            "candidate dotprod: missing asimddp\ncandidate neon: eligible\nselected: neon tier=1\nmode: specialized\n",
        },
        {
          name: "空需求内核与回退",
          stdin: "0\n1\ngeneric 0 0\n",
          expected:
            "candidate generic: eligible\nselected: generic tier=0\nmode: baseline\n",
        },
        {
          name: "综合：同层候选按声明顺序胜出",
          stdin:
            "4\nfp asimd asimddp i8mm\n5\nscalar 0 0\nneon 1 1 asimd\ndotprod 2 1 asimddp\ni8mm 2 2 asimd i8mm\nsve 3 1 sve\n",
          expected:
            "candidate scalar: eligible\ncandidate neon: eligible\ncandidate dotprod: eligible\ncandidate i8mm: eligible\ncandidate sve: missing sve\nselected: dotprod tier=2\nmode: specialized\n",
        },
        {
          name: "综合：多需求缺失去重并回退基线",
          stdin:
            "0\n3\ndotprod 3 3 asimddp i8mm asimddp\nsve 2 2 sve asimd\nscalar 0 0\n",
          expected:
            "candidate dotprod: missing asimddp,i8mm\ncandidate sve: missing sve,asimd\ncandidate scalar: eligible\nselected: scalar tier=0\nmode: baseline\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：编译期宏和运行时位到底谁说了算",
      },
      {
        type: "p",
        text: "回答要分两层。第一层是「代码是否允许出现该指令」：这由编译选项、target 属性和 ABI 决定，宏只在这一层有意义。第二层是「当前进程能否执行该指令」：这由内核向用户态暴露的 HWCAP、NDK 的探测接口决定。两层都满足才安全。只满足第一层会 SIGILL；只满足第二层而不给编译器 target 信息，编译器根本不会生成对应指令。工程上把专用内核单独编译、单独标注 target，再用运行时位决定是否调用它，两层就解耦了。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把选择结果变成可观测事实",
        text: "在初始化日志里打印设备型号、HWCAP 关键位与最终内核名，线上问题就能从「有人崩溃」变成「哪些机型走了 dotprod」。再加一个强制基线的开关，复现成本会低一个数量级。",
      },
    ],
    quiz: [
      {
        q: "在 arm64 上，__ARM_NEON 为真说明了什么？",
        options: [
          "设备一定支持 dotprod 与 i8mm",
          "该 ABI 把 NEON 视为必备，但不保证可选扩展可用",
          "所有 CPU 核心的频率一定相同",
          "编译器一定会生成 NEON 指令",
        ],
        answer: 1,
        explanation: "arm64 的 ABI 包含 ASIMD/NEON，但 dotprod、i8mm 等仍是可选特性，必须运行时探测。",
      },
      {
        q: "关于运行时分发，下面哪种做法最稳妥？",
        options: [
          "每次调用前都重新读一次 getauxval，保证结果最新",
          "初始化时选择一次并缓存函数指针，热路径只保留间接调用",
          "函数指针一定比直接调用快，所以应全部改成函数指针",
          "把专用内核直接内联进基线内核，省掉判断",
        ],
        answer: 1,
        explanation: "特性位在进程内稳定，缓存选择结果能避免重复探测；专用内核不能内联进基线，否则基线也会含非法指令。",
      },
    ],
    interview: [
      {
        q: "getauxval 与 android_getCpuFeatures 应该怎么选？",
        a: "优先用 NDK 的 android_getCpuFeatures：它把常见特性位包装成稳定常量，跨 NDK 版本与架构的差异由 NDK 处理，代码可读性更好。需要访问 NDK 尚未封装的新位，或要在非 Android 的 Linux 环境复用同一套逻辑时，再用 getauxval 直接读 AT_HWCAP / AT_HWCAP2。直接读位的风险是内核头文件与运行内核版本不一致，必须为缺失的宏提供兜底定义，并且只把「位存在」当作必要条件，最终仍要用专用内核的小规模自测确认。",
      },
      {
        q: "线上出现 SIGILL，如何定位是不是分发逻辑的问题？",
        a: "先看 tombstone 的 backtrace 与 fault address，确认非法指令落在哪个内核；再用相同机型与系统版本复现，打印 HWCAP 关键位、NDK 探测结果与最终选择的函数指针。常见根因有三类：编译期 target 属性泄漏到基线内核、探测位与指令要求不匹配、系统镜像或虚拟化屏蔽了特性但缓存了旧结果。修复上先加环境变量强制基线止血，再修正选择条件，并在 CI 增加基线与专用两条路径的冒烟测试。",
      },
    ],
  },
  {
    id: "perf-counters",
    trackId: "android",
    module: "Native 性能基础",
    title: "硬件性能计数器：把 IPC 与失效率读出来",
    subtitle: "cycles、instructions、cache-misses 不是终点，比率才指向瓶颈。",
    difficulty: 3,
    minutes: 32,
    tags: ["perf", "IPC", "cache-miss", "branch-miss", "simpleperf"],
    objectives: [
      "说清 cycles、instructions、缓存与分支四类事件的口径和常见坑",
      "用 IPC、CPI、缓存失效率与分支误预测率描述一段负载",
      "用比率组合把热点归因为 memory、branch、latency 或 balanced",
    ],
    concepts: [
      {
        type: "p",
        text: "硬件性能计数器是 CPU 内部的寄存器，按事件累加，例如退休指令数、核心周期数、末级缓存未命中数。Linux 通过 perf_event_open 把某个事件绑定到线程或 CPU，再周期性读取。Android 上 simpleperf 封装了这套接口。它比采样剖析更接近「到底发生了什么」，但也更容易被配置和硬件差异误导。",
      },
      {
        type: "code",
        title: "perf_event_attr 的最小配置",
        code: "perf_event_attr attr{};\nattr.type = PERF_TYPE_HARDWARE;\nattr.size = sizeof(attr);\nattr.config = PERF_COUNT_HW_INSTRUCTIONS;\nattr.disabled = 1;\nattr.exclude_kernel = 1;\n\nconst int fd = perf_event_open(&attr, 0, -1, -1, 0);\n// 之后 ioctl(fd, PERF_EVENT_IOC_ENABLE, 0) 再读取",
      },
      {
        type: "h",
        text: "四个事件，四种口径",
      },
      {
        type: "table",
        headers: ["事件", "大致含义", "常见坑"],
        rows: [
          ["cycles", "核心时钟周期", "受调频、休眠与多核迁移影响，不等于墙钟时间"],
          ["instructions", "退休的指令数", "包含被推测执行后退休的路径，不等于源码语句数"],
          ["cache-references / misses", "缓存访问与未命中", "具体层级由事件配置决定，各平台定义可能不同"],
          ["branch-instructions / misses", "分支数与误预测数", "misses 统计的是预测失败，不是所有跳转"],
        ],
      },
      {
        type: "p",
        text: "IPC 是 instructions per cycle，CPI 是它的倒数。IPC 高说明每个周期退休的指令多，通常意味着流水线吃得饱；IPC 长期低于 1 往往暗示停顿、依赖链或前端供给不足。但 IPC 不是跨负载可比的绝对分数：一段全是简单整数加法的循环天然 IPC 高，一段随机访存天然 IPC 低，两者谁更快要看总时间和实际工作量。",
      },
      {
        type: "code",
        title: "比率计算要先防零",
        code: "double ratio(long long num, long long den) {\n    return den == 0 ? 0.0 : static_cast<double>(num) / den;\n}\n\nconst double ipc = ratio(instr, cycles);\nconst double missRate = ratio(cacheMisses, cacheRefs) * 100.0;\nconst double branchRate = ratio(branchMisses, branchInstr) * 100.0;",
      },
      {
        type: "callout",
        tone: "warn",
        title: "计数器不是免费的观测者",
        text: "同时打开的事件超过硬件寄存器数量时，内核会做多路复用，按时间片轮转计数再缩放，短时间测量的误差会明显放大。事件越精确，skid 与额外开销越大。测量时固定 CPU、关闭调频或至少记录 governor，跑够时间并多次取中位数，别用一次 10 毫秒的采样下结论。",
      },
      {
        type: "h",
        text: "失效率怎么读才不跑偏",
      },
      {
        type: "p",
        text: "缓存失效率是 misses 除以 references。它低不代表快：一个刻意避开缓存的流式循环可能失效率不高，却仍然被带宽限制。它高也不一定慢：预取器可能已经把下一批数据准备好。真正有意义的是把失效率与 IPC、实际耗时放在一起看，并固定事件层级。分支误预测率同理，现代乱序核能吸收一部分错误预测，超过百分之几才通常表现为明显停顿。",
      },
      {
        type: "p",
        text: "归因可以用一组朴素的优先级：缓存失效率高先怀疑 memory；分支误预测率高再怀疑 branch；两者都不高但 IPC 低，则更像依赖链、指令延迟或前端问题，归为 latency；都不明显就是 balanced。阈值必须按硬件与负载校准，这里用 5% 与 2% 只是教学起点，不是放之四海皆准的常数。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "Android 上的最小命令集",
        text: "simpleperf stat -e cycles,instructions,cache-references,cache-misses,branch-instructions,branch-misses --duration 5 --app com.example 能给出一次汇总。先建立基线，再只改一个变量复测；把命令、机型、构建类型和结果一起记进实验记录，否则下次无法复现。",
      },
      {
        type: "p",
        text: "多核汇总有一个容易错的细节：总 IPC 必须用总指令数除以总周期数，也就是按周期加权；把各核 IPC 做算术平均会高估短周期核心的权重。若各核负载差异很大，先分别看单核指标，再决定是否需要绑核或调整线程池，不要用一个全局平均数掩盖不均衡。",
      },
    ],
    exercise: {
      title: "计数器归因",
      brief:
        "读入若干核心的原始计数器，计算每个核心与全局的 IPC、CPI、缓存失效率和分支误预测率，再按固定优先级给出瓶颈标签。真实数据来自 perf_event_open 或 simpleperf，计算与归因逻辑与此完全相同。",
      requirements: [
        "第一行读核心数 c，随后每个核心读 6 个整数：cycles、instructions、cache-references、cache-misses、branch-instructions、branch-misses",
        "每个核心输出 core <i>: ipc=<ipc> cpi=<cpi> miss=<百分比>% bmiss=<百分比>%",
        "汇总所有核心后输出 total: cycles=<总数> instructions=<总数> ipc=<ipc> cpi=<cpi> miss=<百分比>% bmiss=<百分比>%",
        "分母为 0 时比率记 0；cycles 或 instructions 为 0 的核心标记为 idle",
        "归因优先级：idle、memory（缓存失效率不低于 5%）、branch（分支误预测率不低于 2%）、latency（IPC 小于 1）、balanced",
        "所有比率保留两位小数",
      ],
      starter: "#include <iomanip>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Counters {\n    long long cycles = 0;\n    long long instructions = 0;\n    long long cacheReferences = 0;\n    long long cacheMisses = 0;\n    long long branchInstructions = 0;\n    long long branchMisses = 0;\n};\n\n[[maybe_unused]] static double ratio(long long numerator, long long denominator) {\n    if (denominator == 0) return 0.0;\n    return static_cast<double>(numerator) / static_cast<double>(denominator);\n}\n\nint main() {\n    int coreCount = 0;\n    if (!(std::cin >> coreCount)) return 0;\n    std::vector<Counters> cores(coreCount);\n    for (Counters& c : cores) {\n        std::cin >> c.cycles >> c.instructions\n                 >> c.cacheReferences >> c.cacheMisses\n                 >> c.branchInstructions >> c.branchMisses;\n    }\n\n    // TODO: 输出每个核心的派生指标，累加总数，\n    // 再按 idle / memory / branch / latency / balanced 的优先级归因。\n\n    return 0;\n}",
      solution: "#include <iomanip>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Counters {\n    long long cycles = 0;\n    long long instructions = 0;\n    long long cacheReferences = 0;\n    long long cacheMisses = 0;\n    long long branchInstructions = 0;\n    long long branchMisses = 0;\n};\n\nstatic double ratio(long long numerator, long long denominator) {\n    if (denominator == 0) return 0.0;\n    return static_cast<double>(numerator) / static_cast<double>(denominator);\n}\n\nstatic std::string classify(const Counters& c) {\n    if (c.cycles == 0 || c.instructions == 0) return \"idle\";\n    const double ipc = ratio(c.instructions, c.cycles);\n    const double missRate = ratio(c.cacheMisses, c.cacheReferences) * 100.0;\n    const double branchRate = ratio(c.branchMisses, c.branchInstructions) * 100.0;\n    if (missRate >= 5.0) return \"memory\";\n    if (branchRate >= 2.0) return \"branch\";\n    if (ipc < 1.0) return \"latency\";\n    return \"balanced\";\n}\n\nint main() {\n    int coreCount = 0;\n    if (!(std::cin >> coreCount)) return 0;\n    std::vector<Counters> cores(coreCount);\n    for (Counters& c : cores) {\n        std::cin >> c.cycles >> c.instructions\n                 >> c.cacheReferences >> c.cacheMisses\n                 >> c.branchInstructions >> c.branchMisses;\n    }\n\n    std::cout << std::fixed << std::setprecision(2);\n    Counters total;\n    for (int index = 0; index < coreCount; ++index) {\n        const Counters& c = cores[index];\n        const double ipc = ratio(c.instructions, c.cycles);\n        const double cpi = ratio(c.cycles, c.instructions);\n        const double missRate = ratio(c.cacheMisses, c.cacheReferences) * 100.0;\n        const double branchRate =\n            ratio(c.branchMisses, c.branchInstructions) * 100.0;\n        std::cout << \"core \" << index << \": ipc=\" << ipc\n                  << \" cpi=\" << cpi << \" miss=\" << missRate\n                  << \"% bmiss=\" << branchRate << \"%\\n\";\n        total.cycles += c.cycles;\n        total.instructions += c.instructions;\n        total.cacheReferences += c.cacheReferences;\n        total.cacheMisses += c.cacheMisses;\n        total.branchInstructions += c.branchInstructions;\n        total.branchMisses += c.branchMisses;\n    }\n\n    const double totalIpc = ratio(total.instructions, total.cycles);\n    const double totalCpi = ratio(total.cycles, total.instructions);\n    const double totalMiss =\n        ratio(total.cacheMisses, total.cacheReferences) * 100.0;\n    const double totalBranch =\n        ratio(total.branchMisses, total.branchInstructions) * 100.0;\n    std::cout << \"total: cycles=\" << total.cycles\n              << \" instructions=\" << total.instructions\n              << \" ipc=\" << totalIpc << \" cpi=\" << totalCpi\n              << \" miss=\" << totalMiss << \"% bmiss=\" << totalBranch\n              << \"%\\n\";\n    std::cout << \"bottleneck: \" << classify(total) << '\\n';\n    return 0;\n}",
      hint: "先写 ratio 统一处理分母为零，再写 classify 按优先级返回标签。逐核输出时同步累加六个字段；总比率一律用总和重新算，不要平均各核 IPC。",
      success: "你已经能把原始计数器翻译成可解释的瓶颈判断。下一节换一个角度：不测硬件事件，而是让编译器把标量循环变成向量指令。",
      tests: [
        {
          name: "单核均衡负载",
          stdin: "1\n1000 2000 500 10 400 4\n",
          expected:
            "core 0: ipc=2.00 cpi=0.50 miss=2.00% bmiss=1.00%\ntotal: cycles=1000 instructions=2000 ipc=2.00 cpi=0.50 miss=2.00% bmiss=1.00%\nbottleneck: balanced\n",
        },
        {
          name: "单核缓存瓶颈",
          stdin: "1\n3000 1500 200 20 300 3\n",
          expected:
            "core 0: ipc=0.50 cpi=2.00 miss=10.00% bmiss=1.00%\ntotal: cycles=3000 instructions=1500 ipc=0.50 cpi=2.00 miss=10.00% bmiss=1.00%\nbottleneck: memory\n",
        },
        {
          name: "单核延迟瓶颈",
          stdin: "1\n2000 1000 100 1 100 1\n",
          expected:
            "core 0: ipc=0.50 cpi=2.00 miss=1.00% bmiss=1.00%\ntotal: cycles=2000 instructions=1000 ipc=0.50 cpi=2.00 miss=1.00% bmiss=1.00%\nbottleneck: latency\n",
        },
        {
          name: "综合：三核汇总与阈值边界",
          stdin:
            "3\n1000 1000 1000 50 200 2\n2000 1000 1000 130 200 4\n1500 3000 2000 40 500 5\n",
          expected:
            "core 0: ipc=1.00 cpi=1.00 miss=5.00% bmiss=1.00%\ncore 1: ipc=0.50 cpi=2.00 miss=13.00% bmiss=2.00%\ncore 2: ipc=2.00 cpi=0.50 miss=2.00% bmiss=1.00%\ntotal: cycles=4500 instructions=5000 ipc=1.11 cpi=0.90 miss=5.50% bmiss=1.22%\nbottleneck: memory\n",
        },
        {
          name: "综合：零计数核心与分支归因",
          stdin:
            "3\n2000 1000 0 0 1000 40\n0 0 0 0 0 0\n1000 4000 1000 0 0 0\n",
          expected:
            "core 0: ipc=0.50 cpi=2.00 miss=0.00% bmiss=4.00%\ncore 1: ipc=0.00 cpi=0.00 miss=0.00% bmiss=0.00%\ncore 2: ipc=4.00 cpi=0.25 miss=0.00% bmiss=0.00%\ntotal: cycles=3000 instructions=5000 ipc=1.67 cpi=0.60 miss=0.00% bmiss=4.00%\nbottleneck: branch\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：IPC 高就一定好吗",
      },
      {
        type: "p",
        text: "不一定。IPC 衡量的是每个周期退休多少指令，而不是完成了多少有用工作。一个把循环展开得很激进的内核可能 IPC 很高，但执行的指令里有一部分是无效的地址计算；一段依赖链长的代码 IPC 低，却可能已经逼近延迟下界。比较 IPC 的前提是同一个程序、同一种指令集、相近的构建选项，并且最好配合实际耗时与指令数一起看。跨负载比 IPC 没有意义。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先记录环境，再谈结论",
        text: "同一段代码在大小核、不同 governor、不同构建类型下的计数可以差出一倍。每次实验至少记录 SoC 型号、绑核、频率策略、编译选项与运行时长，否则数据无法比较。",
      },
    ],
    quiz: [
      {
        q: "把多个核心的 IPC 汇总成一个总 IPC，正确做法是什么？",
        options: [
          "对各核 IPC 取算术平均",
          "用总 instructions 除以总 cycles",
          "取各核 IPC 的最大值",
          "把各核 CPI 相加",
        ],
        answer: 1,
        explanation: "总 IPC 是按周期加权的整体比率，等于总指令数除以总周期数；直接平均会错误放大短周期核心的权重。",
      },
      {
        q: "使用 cache-misses 事件时最需要注意什么？",
        options: [
          "不同平台与配置下事件覆盖的缓存层级可能不同，必须固定口径",
          "它一定等于末级缓存未命中",
          "它只统计用户态访问",
          "它与数据布局无关",
        ],
        answer: 0,
        explanation: "硬件事件的具体语义依赖 CPU 与 perf 配置，跨平台比较前必须确认统计层级和过滤条件。",
      },
    ],
    interview: [
      {
        q: "perf 计数为什么需要多路复用？它对结论有什么影响？",
        a: "CPU 的性能计数器寄存器数量有限，通常只能同时统计四到八个事件，而一次分析往往想看十几个。内核于是把事件分组，按时间片轮转启用，再按各组实际运行时间缩放计数，这就是多路复用。影响有两个：短时间测量误差被放大，事件组切换本身也有开销。实践上尽量把关键事件放进同一组，延长采样时间，固定 CPU 并重复多次；对绝对值保持怀疑，优先看同一环境下优化前后的相对变化。",
      },
      {
        q: "线上掉帧，如何用 simpleperf 把问题定位到具体方向？",
        a: "先用 simpleperf record 采一段时间，按线程与符号排序找出热点函数，确认是应用代码、系统库还是 GPU 驱动等待。再用 simpleperf stat 对热点线程统计 cycles、instructions、cache misses 与 branch misses：缓存失效率高就往数据布局与访存模式查，分支误预测率高就往不可预测的条件与虚调用查，两者都不高但 IPC 低则看锁竞争、依赖链或调度。最后结合 systrace 的帧时间线确认热点确实落在掉帧区间，避免优化了不相关的位置。",
      },
    ],
  },
  {
    id: "autovec",
    trackId: "android",
    module: "Native 性能基础",
    title: "自动向量化：写出编译器愿意向量化的循环",
    subtitle: "向量化不是魔法，合法性、收益与数据布局缺一不可。",
    difficulty: 3,
    minutes: 33,
    tags: ["autovec", "loop-vectorize", "reduction", "alias", "NEON"],
    objectives: [
      "说清自动向量化的合法性条件与常见阻断因素",
      "用 restrict、独立累加器与尾部循环帮助编译器生成向量代码",
      "用优化报告与反汇编验证向量化是否真的发生，而不是凭感觉",
    ],
    concepts: [
      {
        type: "p",
        text: "自动向量化是编译器把一次处理一个元素的循环，改写成一次处理一批元素的向量指令。Clang 在开启优化后就会尝试，GCC 传统上需要更激进的优化级别。它先做合法性证明，再做成本收益判断：只要有一项不成立，循环就保持标量。理解这两道门槛，比记住某个编译选项更有用。",
      },
      {
        type: "code",
        title: "一个容易向量化的逐元素循环",
        code: "void add_scaled(float* __restrict dst,\n                 const float* __restrict src,\n                 float scale, int n) {\n    for (int i = 0; i < n; ++i) {\n        dst[i] += src[i] * scale;\n    }\n}",
      },
      {
        type: "h",
        text: "第一道门槛：合法性",
      },
      {
        type: "list",
        items: [
          "循环携带依赖：后一次迭代依赖前一次的结果，无法并行",
          "指针别名：编译器无法证明 dst 与 src 不重叠，就可能被迫保守",
          "循环体里有无法内联的函数调用或异常路径",
          "迭代次数与退出条件依赖循环内的数据，形成复杂控制流",
          "访问步长不是 1，或需要 gather / scatter 才能装填向量",
        ],
      },
      {
        type: "p",
        text: "别名是最常见的隐性阻断。对编译器来说，dst[i] 的写可能改变 src[i + 1] 的读，除非它能证明两块内存不重叠。__restrict 是开发者给出的承诺：这些指针在生命周期内不指向同一对象。承诺错了就是未定义行为，所以只在接口契约确实成立时使用。另一种办法是运行期检查区间是否重叠，重叠时走慢路径，不重叠时走快路径。",
      },
      {
        type: "code",
        title: "运行期别名检查与快慢路径",
        code: "const bool noAlias =\n    (dst + n <= src) || (src + n <= dst);\nif (noAlias) {\n    add_scaled_fast(dst, src, n);   // 无别名版本\n} else {\n    add_scaled_safe(dst, src, n);   // 逐元素，处理重叠\n}",
      },
      {
        type: "h",
        text: "第二道门槛：收益",
      },
      {
        type: "p",
        text: "合法性通过后，编译器还要算成本。向量宽度、尾部处理、寄存器压力、是否需要拆分循环、gather 与 scatter 的代价都会进入模型。一个步长为 1 的连续访问通常划算；跨步访问可能要先做昂贵的收集；循环体太大导致寄存器溢出时，向量化反而更慢。成本模型是启发式的，不同编译器版本可能给出不同结论，所以只能以实测为准。",
      },
      {
        type: "p",
        text: "归约是特殊的：整数加法满足结合律，前提是不溢出；有符号整数溢出在 C++ 里是未定义行为，编译器反而可能据此做更激进的假设。浮点加法不满足结合律，重排会改变最低位，默认情况下编译器不会把浮点归约改写成向量归约，除非显式允许重排。写数值内核时，这个差别决定了结果能否逐位复现。",
      },
      {
        type: "code",
        title: "用四个独立累加器拆开依赖链",
        code: "long long s0 = 0, s1 = 0, s2 = 0, s3 = 0;\nint i = 0;\nfor (; i + 4 <= n; i += 4) {\n    s0 += 1LL * a[i] * b[i];\n    s1 += 1LL * a[i + 1] * b[i + 1];\n    s2 += 1LL * a[i + 2] * b[i + 2];\n    s3 += 1LL * a[i + 3] * b[i + 3];\n}\nfor (; i < n; ++i) s0 += 1LL * a[i] * b[i];\nconst long long total = s0 + s1 + s2 + s3;",
      },
      {
        type: "callout",
        tone: "tip",
        title: "让编译器自己交代",
        text: "Clang 提供 -Rpass=loop-vectorize 报告成功的循环，-Rpass-missed=loop-vectorize 报告被跳过的循环，-Rpass-analysis=loop-vectorize 解释原因。先看报告，再用 llvm-objdump -d 搜 fmla、sdot、ld1 之类的指令确认。不要只看「开了 -O3」就认定已经向量化。",
      },
      {
        type: "p",
        text: "尾部与对齐是另一个工程细节。长度不是向量宽度整数倍时，编译器会生成剥离循环或掩码路径；SVE 与 AVX-512 有掩码指令，NEON 更多依赖尾部标量。arm64 的非对齐访问通常可用，但跨缓存行仍可能付出代价。与其手工追求 16 字节对齐，不如先保证访问连续、没有别名、长度足够大。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "向量化也可能变慢",
        text: "循环次数很小、负载本身受内存带宽限制、或向量化引入大量尾部分支时，向量版本可能不如标量。库函数里对 n 小于阈值直接走标量是常见做法。每次改动都用同一组输入与同一台设备复测，并同时看指令数与耗时。",
      },
    ],
    exercise: {
      title: "四路累加的点积",
      brief:
        "编译器要把归约向量化，必须先确认重排不改变语义。整数加法可结合，但 int 乘法可能溢出；这里用四个独立的 long long 累加器拆开依赖链，再处理不足四个的尾部。真实编译器会把四个累加器装进向量寄存器，最后做一次水平归约。",
      requirements: [
        "读入 n，再读 n 个整数 a，再读 n 个整数 b",
        "主循环每次处理 4 个元素，分别累加到 s0、s1、s2、s3",
        "乘法先转成 long long，避免 int 溢出",
        "尾部不足 4 个的元素用标量循环处理",
        "输出 dot=<点积> blocks=<n/4> tail=<n%4>",
      ],
      starter: "#include <iostream>\n#include <vector>\n\nstatic long long dot4(const std::vector<int>& a,\n                      const std::vector<int>& b) {\n    const int n = static_cast<int>(a.size());\n    long long s0 = 0;\n    long long s1 = 0;\n    long long s2 = 0;\n    long long s3 = 0;\n    int i = 0;\n\n    // TODO: 每次前进 4，分别累加到 s0 到 s3；再用标量处理尾部。\n\n    (void)b;\n    (void)n;\n    (void)i;\n    return s0 + s1 + s2 + s3;\n}\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    std::vector<int> a(n);\n    std::vector<int> b(n);\n    for (int& value : a) std::cin >> value;\n    for (int& value : b) std::cin >> value;\n\n    const long long sum = dot4(a, b);\n    std::cout << \"dot=\" << sum\n              << \" blocks=\" << (n / 4)\n              << \" tail=\" << (n % 4) << '\\n';\n    return 0;\n}",
      solution: "#include <iostream>\n#include <vector>\n\nstatic long long dot4(const std::vector<int>& a,\n                      const std::vector<int>& b) {\n    const int n = static_cast<int>(a.size());\n    long long s0 = 0;\n    long long s1 = 0;\n    long long s2 = 0;\n    long long s3 = 0;\n    int i = 0;\n    for (; i + 4 <= n; i += 4) {\n        s0 += 1LL * a[i] * b[i];\n        s1 += 1LL * a[i + 1] * b[i + 1];\n        s2 += 1LL * a[i + 2] * b[i + 2];\n        s3 += 1LL * a[i + 3] * b[i + 3];\n    }\n    for (; i < n; ++i) {\n        s0 += 1LL * a[i] * b[i];\n    }\n    return s0 + s1 + s2 + s3;\n}\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    std::vector<int> a(n);\n    std::vector<int> b(n);\n    for (int& value : a) std::cin >> value;\n    for (int& value : b) std::cin >> value;\n\n    const long long sum = dot4(a, b);\n    std::cout << \"dot=\" << sum\n              << \" blocks=\" << (n / 4)\n              << \" tail=\" << (n % 4) << '\\n';\n    return 0;\n}",
      hint: "主循环条件写 i + 4 <= n，循环体四行各用 1LL 提升；循环结束后 i 恰好停在第一个未处理的位置，再用 i < n 的标量循环收尾。",
      success: "你写出了编译器容易向量化的归约形状，也知道如何解释阻断因素。把同样的思路用到 int8 点积与量化卷积，就是移动端推理最常见的优化路径。",
      tests: [
        {
          name: "一个完整块",
          stdin: "4\n1 2 3 4\n5 6 7 8\n",
          expected: "dot=70 blocks=1 tail=0\n",
        },
        {
          name: "只有尾部",
          stdin: "3\n-1 2 -3\n2 2 2\n",
          expected: "dot=-4 blocks=0 tail=3\n",
        },
        {
          name: "空序列",
          stdin: "0\n",
          expected: "dot=0 blocks=0 tail=0\n",
        },
        {
          name: "综合：两个完整块加尾部",
          stdin: "10\n1 2 3 4 5 6 7 8 9 10\n10 9 8 7 6 5 4 3 2 1\n",
          expected: "dot=220 blocks=2 tail=2\n",
        },
        {
          name: "综合：大数抵消与负值",
          stdin:
            "9\n100000 -100000 3 -3 7 -7 11 -11 13\n100000 100000 2 -2 5 -5 3 -3 7\n",
          expected: "dot=239 blocks=2 tail=1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么浮点归约默认不向量化",
      },
      {
        type: "p",
        text: "因为浮点加法不满足结合律。标量顺序 (a + b) + c 与向量归约的 (a + c) + b 可能产生不同的舍入结果，而 C++ 默认要求逐条语句的浮点语义可预测。编译器只有在显式允许重排时才会改变求值顺序，例如开启快速数学选项或使用允许重排的归约接口。整数归约没有这个问题，但有符号溢出是未定义行为，无符号溢出又有模运算语义，写内核时要先想清楚值域，再用足够宽的累加器。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先写可向量化的形状",
        text: "连续单位步长、无别名、循环体无分支、独立累加器、清晰的尾部处理，这五条做到，大多数编译器都能给出不错的代码。剩下的再交给报告与实测，不要一上来就手写 intrinsics。",
      },
    ],
    quiz: [
      {
        q: "下面哪一项最可能阻止编译器自动向量化一个循环？",
        options: [
          "数组访问是连续的单位步长",
          "循环体里调用了无法内联的函数",
          "累加器使用 long long",
          "循环次数是 4 的倍数",
        ],
        answer: 1,
        explanation: "无法内联的调用会让编译器难以证明无副作用与可并行，通常直接放弃向量化；连续步长、宽累加器与整齐长度都是有利条件。",
      },
      {
        q: "指针上的 __restrict 承诺了什么？",
        options: [
          "指针一定按 16 字节对齐",
          "通过该指针访问的对象不与其它 restrict 指针重叠",
          "指针一定指向堆内存",
          "解引用一定不会为空",
        ],
        answer: 1,
        explanation: "__restrict 是别名承诺，帮助编译器消除重叠假设；它不负责对齐、生命周期或空指针检查，承诺错误会导致未定义行为。",
      },
    ],
    interview: [
      {
        q: "编译器为什么不敢向量化一个看似简单的求和循环？",
        a: "求和循环里存在循环携带依赖：每一轮都要读上一轮的累加结果，天然串行。编译器必须证明把累加拆成多个部分和再合并不会改变语义。整数加法可结合，理论上可以拆，但有符号溢出是未定义行为，编译器会保守处理；浮点加法不满足结合律，默认更不能重排。再加上指针别名、可能的函数调用与长度未知，任何一个因素都可能让它放弃。解决方式是显式拆成多个独立累加器、保证值域不溢出、去掉别名与调用，并让长度信息可见。",
      },
      {
        q: "如何验证一次改动真的产生了向量指令，而不是只凭 -O3？",
        a: "分三步。第一，用 -Rpass=loop-vectorize 与 -Rpass-missed=loop-vectorize 看编译器对目标循环的报告，确认它是被向量化还是被跳过，跳过的原因是什么。第二，用 llvm-objdump -d 或 objdump -d 反汇编，确认出现向量加载、乘加、归约指令，而不是只有标量指令。第三，用固定输入做基准测试，比较耗时、指令数与结果一致性。三步都通过，才能说这次改动既改变了代码生成，也带来了实际收益。",
      },
    ],
  },
];
