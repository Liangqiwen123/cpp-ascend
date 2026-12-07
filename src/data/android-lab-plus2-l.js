// Native Lab · Android 扩容 L 组：硬件计数器、ASan 影子内存与 HWASan 标签。
// 三课均可用纯 C++20 编译运行：stdin/stdout、确定性输入输出，不依赖 Android 运行时。
// 计数器、影子表与标签表都用纯 C++ 模拟真实接口的语义，真实工具用法写在讲解与代码片段中。
// 字符串统一使用普通双引号，不使用模板字面量。

export const ANDROID_LAB_PLUS2_L_LESSONS = [
  {
    id: "native-hw-counters",
    trackId: "android",
    module: "Native 工程化",
    title: "硬件计数器：分组读取、缩放与帧预算",
    subtitle: "同一个百分之五，可能只是计数器在轮转。",
    difficulty: 3,
    minutes: 34,
    tags: ["PMU", "perf_event", "多路复用", "采样", "帧预算"],
    objectives: [
      "说清 PMU 计数器数量有限导致的 group 读取与多路复用，以及 enabled、running 对结果的影响",
      "用缩放公式与信任阈值判断一次测量能否作为版本回归的依据",
      "把原始计数换算成每帧预算指标，并区分周期采样中的 skid 与精确事件",
    ],
    concepts: [
      {
        type: "p",
        text: "PMU 能同时统计的事件数量受硬件限制：arm64 上通常只有四到六个可编程计数器。想同时看 cycles、instructions、cache-misses、branch-misses 与停顿类事件时，内核只能让它们分时复用，按时间片轮流计数，再按比例放大。这就是「同一个百分之五的提升，可能只是计数器在轮转」的来源。",
      },
      {
        type: "code",
        title: "用 group 把事件绑在一起",
        code: "perf_event_attr attr{};\nattr.type = PERF_TYPE_HARDWARE;\nattr.size = sizeof(attr);\nattr.config = PERF_COUNT_HW_CPU_CYCLES;\nattr.disabled = 1;\nattr.read_format = PERF_FORMAT_GROUP | PERF_FORMAT_TOTAL_TIME_ENABLED |\n                   PERF_FORMAT_TOTAL_TIME_RUNNING;\n\nconst int leader = perf_event_open(&attr, 0, -1, -1, 0);\n// 后续事件把 leader 作为 group_fd 传入，保证组内同起同停",
      },
      {
        type: "p",
        text: "组读的意义是时间对齐。如果 cycles 与 instructions 分别在不同时间片采集，两者的比值就没有意义。group 让组内事件共享同一个启停窗口，read 时一次性返回所有计数值，以及 time_enabled 与 time_running 两个时间字段。这三样东西必须一起读，单独拿一个计数去算比率是不可靠的。",
      },
      {
        type: "p",
        text: "enabled 是这段测量的总时长，running 是计数器真正开启的时长。两者相等说明没有复用；running 只占一部分时，读到的计数只覆盖那部分时间。内核按 running 与 enabled 的比例缩放，但缩放只在事件均匀分布时成立。热点集中在一小段时，缩放会把峰值抹平，于是「优化了」和「没优化」看起来差不多。",
      },
      {
        type: "code",
        title: "从 read 结果里取缩放比例",
        code: "struct ReadGroup {\n    std::uint64_t nr;\n    std::uint64_t counters[kMaxEvents];\n    std::uint64_t time_enabled;\n    std::uint64_t time_running;\n};\n\n// nr 之后是若干计数值，最后两个是时间字段\nconst double scale = double(time_enabled) / double(time_running);",
      },
      {
        type: "p",
        text: "工程上要设信任阈值。running 与 enabled 的比例低于九成时，缩放误差会被放大到与优化幅度同一量级，这时应该减少事件、拉长测量窗口，或者分两次测量不同事件。报告里必须写出比例与事件数量，否则读者无法判断这个数字能不能用。一次十毫秒的测量尤其危险，它连频率爬升都还没走完。",
      },
      {
        type: "h",
        text: "溢出采样与 skid",
      },
      {
        type: "p",
        text: "采样模式靠计数器溢出触发中断：周期数达到 sample_period 时产生一次记录，附带指令指针与调用栈。中断从触发到记录之间有延迟，这段延迟叫 skid，它让样本的 IP 落在真实热点之后。周期设得越短，skid 的相对影响越大，热点边界也越模糊；反过来，周期太长会采不到短函数。",
      },
      {
        type: "code",
        title: "设置采样周期",
        code: "perf_event_attr attr{};\nattr.type = PERF_TYPE_HARDWARE;\nattr.config = PERF_COUNT_HW_CPU_CYCLES;\nattr.sample_period = 100000;   // 大约十万个周期一次\nattr.sample_type = PERF_SAMPLE_IP | PERF_SAMPLE_CALLCHAIN;\nattr.disabled = 1;\nattr.wakeup_events = 1;",
      },
      {
        type: "p",
        text: "skid 只能减小，不能消除。Intel 的 PEBS 与 ARM 的 SPE 让硬件在事件发生时记录精确的 IP 与数据地址，把误差压到很小；SPE 还能给出访存延迟与数据来源。是否可用取决于设备与内核版本，Android 上并非所有机型都开放这些能力。没有精确事件时，用更长的采样周期换取更低的开销，再用调用栈聚合来抵消部分噪声。",
      },
      {
        type: "table",
        headers: ["模式", "输出", "开销", "适合回答"],
        rows: [["计数（stat）", "区间内的总次数与时间字段", "低，但受多路复用影响", "整体是否变快、比例是否异常"], ["采样（record）", "按周期采样的 IP 与调用栈", "随频率上升", "时间花在哪些函数"], ["精确事件（SPE、PEBS）", "精确 IP 与数据地址", "硬件缓冲，开销可控", "哪条指令、哪次访存慢"]],
      },
      {
        type: "h",
        text: "把计数变成工程预算",
      },
      {
        type: "p",
        text: "端侧应用真正关心的是每帧成本。总量相同的两个版本，可能一个卡在单帧、一个均匀分布。把固定场景、固定帧数、固定设备的 cycles 归一化成每帧 cycles，作为回归预算：超过预算就是回归，低于预算一定比例才算改进。这样比「总耗时快了百分之三」更能反映用户感受，也更容易在 CI 里设阈值。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三个不要",
        text: "不要把缩放后的计数当成真实值；不要跨设备比较绝对值，只有同一台设备、同一次构建的对比才有意义；不要用十毫秒的测量下结论。每次实验记录机型、绑核、频率策略、构建类型与 enabled 除以 running 的比例，缺一项就无法复现。",
      },
    ],
    exercise: {
      title: "每帧预算与回归判定",
      brief: "PMU 的价值不只是解释一次慢，而是把版本之间的差异变成可判定的预算。这里用纯 C++ 复刻一次回归判定：读入每帧 cycles 预算与若干组的原始计数、enabled、running 与帧数，按多路复用比例缩放，换算成每帧成本与预算占比，再给出可信标记、单组结论与总体结论。真实数据来自 perf stat 或 simpleperf stat，换算逻辑与此相同。",
      requirements: [
        "第一行读每帧 cycles 预算 budget（正数，不超过 10 的 9 次方）与组数 n（1 到 20）",
        "随后 n 行，每行四个整数：cycles、enabled、running、frames；保证 cycles 与 frames 为正，cycles 不超过 10 的 9 次方，frames 与 enabled 不超过 10 的 6 次方，enabled 不小于 running",
        "缩放后的 cycles 等于 cycles 乘 enabled 再除以 running，整除截断",
        "per-frame 是缩放后 cycles 除以 frames，放大 100 倍后输出两位小数，截断",
        "ratio 是缩放后 cycles 相对预算与帧数的占比，放大 1000 倍后整除；输出时除以 10 保留一位小数并带百分号",
        "running 乘 10 不小于 enabled 乘 9 时 trusted 为 yes，否则为 no",
        "status：ratio 大于 1000 为 regress，小于 900 为 improve，其余为 pass",
        "总计用累加后的缩放 cycles 与帧数重新计算；任一组不可信则总计为 untrusted，否则任一 regress 为 regress，全部 improve 为 improve，其余为 pass",
      ],
      starter: "#include <iostream>\n#include <sstream>\n#include <string>\n\n// 把放大 100 倍的整数格式化成两位小数，例如 263157 输出 2631.57。\nstd::string fixed2(long long hundredths) {\n    std::ostringstream out;\n    out << hundredths / 100 << '.';\n    const long long fraction = hundredths % 100;\n    if (fraction < 10) out << '0';\n    out << fraction;\n    return out.str();\n}\n\n// TODO: 把千分比格式化成一位小数的百分数，例如 877 输出 87.7。\nstd::string percent1(long long permille) {\n    (void)permille;\n    return \"0.0\";\n}\n\nint main() {\n    long long budget = 0;\n    int n = 0;\n    if (!(std::cin >> budget >> n)) return 0;\n\n    long long total_scaled = 0;\n    long long total_frames = 0;\n    bool any_untrusted = false;\n    bool any_regress = false;\n    bool all_improve = true;\n\n    for (int i = 0; i < n; ++i) {\n        long long cycles = 0;\n        long long enabled = 0;\n        long long running = 0;\n        long long frames = 0;\n        std::cin >> cycles >> enabled >> running >> frames;\n\n        // TODO: 按 running 与 enabled 缩放 cycles，算每帧成本、预算占比与是否可信，\n        // 再按 ratio 大于 1000、小于 900 的边界给出 regress、improve 或 pass。\n        const long long scaled = cycles;\n        const long long per_frame100 = 0;\n        const long long ratio_permille = 0;\n        bool trusted = true;\n        std::string status = \"pass\";\n        (void)enabled;\n        (void)running;\n        (void)frames;\n\n        std::cout << \"group \" << i + 1\n                  << \": scaled \" << scaled\n                  << \" per-frame \" << fixed2(per_frame100)\n                  << \" ratio \" << percent1(ratio_permille) << \"%\"\n                  << \" status \" << status\n                  << \" trusted \" << (trusted ? \"yes\" : \"no\") << '\\n';\n\n        // TODO: 累加缩放后的 cycles 与帧数，并维护三个总体标记。\n        (void)total_scaled;\n        (void)total_frames;\n        (void)any_untrusted;\n        (void)any_regress;\n        (void)all_improve;\n    }\n\n    // TODO: 用累加后的缩放 cycles 与帧数重新计算总计，并按 untrusted、regress、\n    // improve、pass 的优先级输出 total 行。\n    std::cout << \"total: scaled 0 per-frame 0.00 ratio 0.0% status pass trusted yes\\n\";\n    return 0;\n}\n",
      solution: "#include <iostream>\n#include <sstream>\n#include <string>\n\n// 把放大 100 倍的整数格式化成两位小数，例如 263157 输出 2631.57。\nstd::string fixed2(long long hundredths) {\n    std::ostringstream out;\n    out << hundredths / 100 << '.';\n    const long long fraction = hundredths % 100;\n    if (fraction < 10) out << '0';\n    out << fraction;\n    return out.str();\n}\n\n// 把千分比格式化成一位小数的百分数，例如 877 输出 87.7。\nstd::string percent1(long long permille) {\n    std::ostringstream out;\n    out << permille / 10 << '.' << permille % 10;\n    return out.str();\n}\n\nint main() {\n    long long budget = 0;\n    int n = 0;\n    if (!(std::cin >> budget >> n)) return 0;\n\n    long long total_scaled = 0;\n    long long total_frames = 0;\n    bool any_untrusted = false;\n    bool any_regress = false;\n    bool all_improve = true;\n\n    for (int i = 0; i < n; ++i) {\n        long long cycles = 0;\n        long long enabled = 0;\n        long long running = 0;\n        long long frames = 0;\n        std::cin >> cycles >> enabled >> running >> frames;\n\n        const long long scaled = cycles * enabled / running;\n        const long long per_frame100 = scaled * 100 / frames;\n        const long long ratio_permille = scaled * 1000 / (budget * frames);\n        const bool trusted = running * 10 >= enabled * 9;\n\n        const std::string status =\n            ratio_permille > 1000 ? \"regress\" : (ratio_permille < 900 ? \"improve\" : \"pass\");\n\n        std::cout << \"group \" << i + 1\n                  << \": scaled \" << scaled\n                  << \" per-frame \" << fixed2(per_frame100)\n                  << \" ratio \" << percent1(ratio_permille) << \"%\"\n                  << \" status \" << status\n                  << \" trusted \" << (trusted ? \"yes\" : \"no\") << '\\n';\n\n        total_scaled += scaled;\n        total_frames += frames;\n        if (!trusted) any_untrusted = true;\n        if (status == \"regress\") any_regress = true;\n        if (status != \"improve\") all_improve = false;\n    }\n\n    const long long total_per_frame100 = total_scaled * 100 / total_frames;\n    const long long total_ratio_permille = total_scaled * 1000 / (budget * total_frames);\n    std::string total_status = \"pass\";\n    if (any_untrusted) {\n        total_status = \"untrusted\";\n    } else if (any_regress) {\n        total_status = \"regress\";\n    } else if (all_improve) {\n        total_status = \"improve\";\n    }\n\n    std::cout << \"total: scaled \" << total_scaled\n              << \" per-frame \" << fixed2(total_per_frame100)\n              << \" ratio \" << percent1(total_ratio_permille) << \"%\"\n              << \" status \" << total_status\n              << \" trusted \" << (any_untrusted ? \"no\" : \"yes\") << '\\n';\n    return 0;\n}\n",
      hint: "缩放先乘后除，避免先除丢精度。ratio 用缩放后的 cycles 乘 1000 再除以 budget 乘 frames；百分数输出时把它拆成整数部分与一位小数。总计不要平均各组的 ratio，要用总和重算。",
      success: "你已经能把计数器变成版本之间的硬门槛。下一节从性能转到正确性：一次越界访问，编译器是如何在运行时抓住它的。",
      tests: [
        {
          name: "单组低于预算",
          stdin: "3000 1\n2400000 1000000 1000000 1000\n",
          expected: "group 1: scaled 2400000 per-frame 2400.00 ratio 80.0% status improve trusted yes\ntotal: scaled 2400000 per-frame 2400.00 ratio 80.0% status improve trusted yes\n",
        },
        {
          name: "多路复用导致不可信",
          stdin: "3000 1\n2000000 1000000 800000 1000\n",
          expected: "group 1: scaled 2500000 per-frame 2500.00 ratio 83.3% status improve trusted no\ntotal: scaled 2500000 per-frame 2500.00 ratio 83.3% status untrusted trusted no\n",
        },
        {
          name: "单组超出预算",
          stdin: "2000 1\n3000000 1000000 1000000 1000\n",
          expected: "group 1: scaled 3000000 per-frame 3000.00 ratio 150.0% status regress trusted yes\ntotal: scaled 3000000 per-frame 3000.00 ratio 150.0% status regress trusted yes\n",
        },
        {
          name: "综合：三组混合与总体不可信",
          stdin: "3000 3\n2500000 1000000 950000 1000\n3500000 1000000 1000000 1000\n1000000 1000000 800000 500\n",
          expected: "group 1: scaled 2631578 per-frame 2631.57 ratio 87.7% status improve trusted yes\ngroup 2: scaled 3500000 per-frame 3500.00 ratio 116.6% status regress trusted yes\ngroup 3: scaled 1250000 per-frame 2500.00 ratio 83.3% status improve trusted no\ntotal: scaled 7381578 per-frame 2952.63 ratio 98.4% status untrusted trusted no\n",
        },
        {
          name: "综合：预算边界与阈值截断",
          stdin: "1000 3\n1000000 1000000 1000000 1000\n900000 1000000 1000000 1000\n899000 1000000 1000000 1000\n",
          expected: "group 1: scaled 1000000 per-frame 1000.00 ratio 100.0% status pass trusted yes\ngroup 2: scaled 900000 per-frame 900.00 ratio 90.0% status pass trusted yes\ngroup 3: scaled 899000 per-frame 899.00 ratio 89.9% status improve trusted yes\ntotal: scaled 2799000 per-frame 933.00 ratio 93.3% status pass trusted yes\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：多路复用后的数还能用吗",
      },
      {
        type: "p",
        text: "能用，但要带条件。缩放假设事件在时间上均匀，区间越长、负载越稳定，这个假设越接近成立。判断方法有三步：看 running 与 enabled 的比例，低于九成就别用它做小幅度比较；看重复测量的离散程度，同一负载跑五次，比值波动超过优化幅度就没有结论；看事件数量，把一次八个事件拆成两次四个事件，往往比强行缩放更可靠。报告里把这三个信息写清楚，比给一个光秃秃的百分比有用得多。",
      },
      {
        type: "p",
        text: "另一个追问是 cycles 与墙钟时间对不上。计数器按核心时钟计数，而手机上的大小核迁移、热降频与 boost 都会让实际频率变化；多线程程序的 cycles 是所有线程之和，墙钟时间只是其中一段。所以比较两个版本时先看每帧 cycles 与 instructions 是否同向变化，再看墙钟时间；三者不一致时，先怀疑测量方法，而不是先改代码。",
      },
    ],
    quiz: [
      {
        q: "enabled 为 1000、running 为 300 的测量结果，最合理的处理是什么？",
        options: [
          "直接使用缩放后的计数，误差可以忽略",
          "减少同时开启的事件或拉长测量窗口后重测，缩放只作参考",
          "说明计数器损坏，数据无效",
          "把 running 改成 enabled 再计算",
        ],
        answer: 1,
        explanation: "running 只占三成，说明计数器在分时复用；缩放会把误差一起放大，最稳妥的做法是减少事件或延长测量。",
      },
      {
        q: "周期采样里的 skid 指的是什么？",
        options: [
          "计数器读数溢出后的回绕",
          "从事件触发中断到记录样本之间的延迟，导致 IP 偏离真实热点",
          "多核之间的计数偏差",
          "内核禁用 PMU 后的回退路径",
        ],
        answer: 1,
        explanation: "skid 是中断延迟带来的定位误差，周期越短相对影响越大；PEBS 与 SPE 用硬件记录精确 IP 来减小它。",
      },
    ],
    interview: [
      {
        q: "如何设计一套可信的 PMU 回归门槛？",
        a: "先固定变量：同一台设备、同一构建类型、同一场景与帧数，绑核并记录频率策略。每次测量读一组事件，同时保存 enabled 与 running，比例低于九成的数据直接标记为不可信。把总量归一化成每帧 cycles，用多轮测量取中位数，再设两条线：超过预算多少判定回归，低于预算多少判定改进，中间区间视为无差异，避免噪声触发告警。最后把基线、阈值与环境写进仓库，任何人重跑都能得到同样结论。",
      },
      {
        q: "perf stat 与 perf record 各自解决什么问题，怎么配合？",
        a: "stat 统计区间内的总量，适合回答「整体变快了吗、比例是否异常」；record 按周期采样 IP 与调用栈，适合回答「时间花在哪个函数」。典型流程是先用 stat 建立基线与预算，确认回归后再用 record 定位热点，最后回到 stat 验证改动是否真的降低了每帧 cycles。两者要用同一份二进制与同一组输入，否则结论无法对齐。",
      },
    ],
  },
  {
    id: "native-asan",
    trackId: "android",
    module: "Native 工程化",
    title: "ASan 深度：从影子字节到报告第一行",
    subtitle: "影子内存不是黑盒，它是每 8 字节应用内存一张的对照表。",
    difficulty: 3,
    minutes: 36,
    tags: ["ASan", "影子内存", "红区", "quarantine", "误报"],
    objectives: [
      "用 1:8 的映射关系算出任意地址的影子字节位置，并解释 0、1 到 7 与负数编码的含义",
      "按 8 字节 granule 判定一次访问是否越界，并说明影子值如何决定报告类型",
      "说清 quarantine、栈检查选项与自建分配器的标记方式，以及 ASan 的覆盖盲区",
    ],
    concepts: [
      {
        type: "p",
        text: "ASan 的检测基础是影子内存：每 8 字节应用内存对应 1 字节影子，比值固定为 1:8。编译器在每次内存访问前插入检查，运行时先读影子字节再决定是否放行。所以 ASan 不是崩溃后的分析工具，它在访问发生的那一刻就能指出是读还是写、越界了多少字节、落进了哪个分配区。",
      },
      {
        type: "h",
        text: "影子字节的取值",
      },
      {
        type: "table",
        headers: ["影子值", "含义", "报告里常见说法"],
        rows: [["0", "这 8 字节全部可访问", "无"], ["1 到 7", "只有前 n 字节可访问，其余属于右红区", "heap-buffer-overflow"], ["负数编码", "红区、已释放块或已返回的栈帧", "heap-buffer-overflow 或 use-after-free"], ["越界地址", "影子本身不可读", "SEGV 或 wild access"]],
      },
      {
        type: "code",
        title: "手算影子地址",
        code: "std::uintptr_t shadow_of(void* p) {\n    const auto addr = reinterpret_cast<std::uintptr_t>(p);\n    return (addr >> 3) + kShadowOffset;  // 偏移由运行时决定，平台相关\n}",
      },
      {
        type: "p",
        text: "红区是分配器在对象两侧留出的不可访问区域。一次 malloc(20) 在开启 ASan 后用户指针仍按 8 字节对齐，前面留左红区，用户区占两个完整 granule 加半个，后面再补右红区。影子里就是 0、0、4：前两个 granule 全部可用，最后一个只有前 4 字节有效。访问第 21 个字节时，影子值 4 与访问偏移一比就知道越界。",
      },
      {
        type: "code",
        title: "判定一个 granule 内是否越界",
        code: "// 只看这个 granule 内最后一个被访问字节的偏移\nconst long long last_offset = std::min(begin + 8, end) - begin - 1;\nconst bool overflow = shadow_value > 0 && last_offset >= shadow_value;\n\n// shadow_value 为 0 时整个 granule 可用；为负数时直接报告对应类型",
      },
      {
        type: "h",
        text: "检测之外：隔离区与编译选项",
      },
      {
        type: "p",
        text: "quarantine 决定了 use-after-free 能否稳定复现。释放的块不会立刻回到空闲链表，而是先放进隔离区，影子字节改成已释放编码，过一段时间才真正复用。隔离区越大，悬垂指针越容易撞上；代价是内存占用升高。ASAN_OPTIONS 里的 quarantine_size_mb 与 thread_local_quarantine_size_kb 控制这个取舍，线程多的进程要留意线程本地隔离区的总量。",
      },
      {
        type: "p",
        text: "栈与全局对象有各自的检查：栈越界靠栈红区，默认开启；检测「函数返回后继续使用栈内存」需要 detect_stack_use_after_return=1，代价是每次返回都保留伪栈帧；全局变量周围有编译期固定的红区。但 ASan 只关心地址是否合法，不关心内容是否初始化，未初始化读取属于 MSan 的职责。自建分配器是另一个盲区：它从大块内存里切分小对象，ASan 只看到整块，内部越界无法感知；可以用手动标注接口把对象之间的空隙标成红区，代价是每个切分与回收点都要调用。",
      },
      {
        type: "code",
        title: "给自建池分配器补上红区",
        code: "extern \"C\" void __asan_poison_memory_region(void const volatile*, std::size_t);\nextern \"C\" void __asan_unpoison_memory_region(void const volatile*, std::size_t);\n\n// 切出对象之后，把对象之间的空隙标成不可访问\n__asan_poison_memory_region(pool + used, padding);\n// 归还整段池内存时解除，避免后续复用被误报\n__asan_unpoison_memory_region(pool, pool_size);",
      },
      {
        type: "h",
        text: "覆盖盲区与选型",
      },
      {
        type: "p",
        text: "ASan 看不到没有插桩的代码：预编译的第三方 so、GPU 与 DMA 缓冲区、JNI 另一侧的 Java 堆，都不在影子内存的覆盖范围。跨边界问题要靠 host 复现、边界单测与线上信号来补。遇到只在高负载下出现的崩溃，还要考虑 ASan 改变时序带来的影响，必要时用 TSan 或压力测试交叉验证。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三个常见误用",
        text: "关掉 detect_leaks 让 CI 变绿；用 suppression 屏蔽整个库而不是具体栈；在 -O2 下复现不了就断定不是内存问题。前两个只会掩盖问题，第三个常常是优化把越界访问合并或删掉了。定位阶段用 -O1 -g -fno-omit-frame-pointer，修复后再回到优化构建验证。",
      },
      {
        type: "p",
        text: "这也解释了 ASan 的定位：它是最可靠的确定性错误探测器，但代价是两三倍内存与约两倍 CPU。提交前的单元测试、模糊测试与关键路径回归适合开 ASan；需要长时间在真机上跑的压力测试，则要换开销更低的方案，这正是下一节 HWASan 要解决的问题。",
      },
    ],
    exercise: {
      title: "影子内存判读器",
      brief: "浏览器沙箱里跑不了 ASan，但它的判定逻辑可以完整复刻：给定一张影子表，按 8 字节 granule 逐个检查访问是否落在可寻址字节内。练习里的负数影子值对应真实 ASan 的红区与已释放编码，输出格式对齐真实报告的三行结构。",
      requirements: [
        "第一行读 granule 数 g（1 到 64），随后读 g 个影子值，可以跨行",
        "影子值 0 表示该 8 字节全部可访问，1 到 7 表示只有前 n 字节可访问",
        "-1 到 -7 依次表示堆左红区、堆右红区、已释放、栈左红区、栈右红区、全局红区、栈上已返回帧",
        "再读 q（1 到 20），随后 q 行 read 或 write 加地址与字节数",
        "地址加字节数超过 granule 数乘 8 时报告 wild-access",
        "逐个 granule 检查：负数立即报对应类型；正数表示本 granule 只有前 n 字节可用，最后一个被访问字节的偏移不小于 n 即越界",
        "出错时输出 ERROR、细节与 SUMMARY 三行并停止；全部通过时输出 clean 摘要与访问次数",
      ],
      starter: "#include <algorithm>\n#include <iostream>\n#include <string>\n#include <vector>\n\n// 影子值到报告类型的映射。负数表示红区与已释放块，0 到 7 表示可寻址字节数。\nstd::string shadow_name(int value) {\n    switch (value) {\n        case -1: return \"heap-left-redzone\";\n        case -2: return \"heap-right-redzone\";\n        case -3: return \"use-after-free\";\n        case -4: return \"stack-left-redzone\";\n        case -5: return \"stack-right-redzone\";\n        case -6: return \"global-redzone\";\n        case -7: return \"stack-use-after-return\";\n        default: return \"unknown-shadow\";\n    }\n}\n\nvoid report(const std::string& type, const std::string& access, long long size,\n            long long address, long long granule, int shadow) {\n    // TODO: 输出 ERROR、细节与 SUMMARY 三行。\n    (void)type;\n    (void)access;\n    (void)size;\n    (void)address;\n    (void)granule;\n    (void)shadow;\n}\n\nint main() {\n    long long granules = 0;\n    if (!(std::cin >> granules)) return 0;\n\n    std::vector<int> shadow(static_cast<std::size_t>(granules), 0);\n    for (long long i = 0; i < granules; ++i) {\n        std::cin >> shadow[static_cast<std::size_t>(i)];\n    }\n\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    long long accesses = 0;\n    for (int i = 0; i < q; ++i) {\n        std::string operation;\n        long long address = 0;\n        long long size = 0;\n        std::cin >> operation >> address >> size;\n\n        const std::string access = operation == \"read\" ? \"READ\" : \"WRITE\";\n\n        // TODO: 先判断是否越过影子覆盖范围，再逐个 granule 读影子值判定。\n        // 出错时调用 report 并直接返回；全部通过时累加 accesses。\n        ++accesses;\n        std::cout << \"ok addr=\" << address << \" size \" << size << ' ' << access << '\\n';\n    }\n\n    std::cout << \"SUMMARY: AddressSanitizer: clean (accesses \" << accesses << \")\\n\";\n    return 0;\n}\n",
      solution: "#include <algorithm>\n#include <iostream>\n#include <string>\n#include <vector>\n\n// 影子值到报告类型的映射。负数表示红区与已释放块，0 到 7 表示可寻址字节数。\nstd::string shadow_name(int value) {\n    switch (value) {\n        case -1: return \"heap-left-redzone\";\n        case -2: return \"heap-right-redzone\";\n        case -3: return \"use-after-free\";\n        case -4: return \"stack-left-redzone\";\n        case -5: return \"stack-right-redzone\";\n        case -6: return \"global-redzone\";\n        case -7: return \"stack-use-after-return\";\n        default: return \"unknown-shadow\";\n    }\n}\n\nvoid report(const std::string& type, const std::string& access, long long size,\n            long long address, long long granule, int shadow) {\n    std::cout << \"ERROR: AddressSanitizer: \" << type << '\\n';\n    std::cout << \"  \" << access << \" of size \" << size << \" at address \" << address\n              << \" (granule \" << granule << \", shadow \" << shadow << \")\\n\";\n    std::cout << \"SUMMARY: AddressSanitizer: \" << type << '\\n';\n}\n\nint main() {\n    long long granules = 0;\n    if (!(std::cin >> granules)) return 0;\n\n    std::vector<int> shadow(static_cast<std::size_t>(granules), 0);\n    for (long long i = 0; i < granules; ++i) {\n        std::cin >> shadow[static_cast<std::size_t>(i)];\n    }\n\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    long long accesses = 0;\n    for (int i = 0; i < q; ++i) {\n        std::string operation;\n        long long address = 0;\n        long long size = 0;\n        std::cin >> operation >> address >> size;\n\n        const std::string access = operation == \"read\" ? \"READ\" : \"WRITE\";\n        const long long end = address + size;\n\n        if (address < 0 || size <= 0 || end > granules * 8) {\n            std::cout << \"ERROR: AddressSanitizer: wild-access\\n\";\n            std::cout << \"  \" << access << \" of size \" << size << \" at address \" << address\n                      << \" beyond \" << granules * 8 << \" bytes of shadow\\n\";\n            std::cout << \"SUMMARY: AddressSanitizer: wild-access\\n\";\n            return 0;\n        }\n\n        const long long first = address / 8;\n        const long long last = (end - 1) / 8;\n\n        for (long long g = first; g <= last; ++g) {\n            const int value = shadow[static_cast<std::size_t>(g)];\n            const long long begin = g * 8;\n            if (value < 0) {\n                report(shadow_name(value), access, size, std::max(address, begin), g, value);\n                return 0;\n            }\n            if (value == 0 || value >= 8) continue;   // 0 表示整个 granule 都可用\n            // 这个 granule 里最后一个被访问的字节偏移。\n            const long long last_offset = std::min(begin + 8, end) - begin - 1;\n            if (last_offset >= value) {\n                report(\"heap-buffer-overflow\", access, size,\n                       std::max(address, begin + value), g, value);\n                return 0;\n            }\n        }\n\n        ++accesses;\n        std::cout << \"ok addr=\" << address << \" size \" << size << ' ' << access << '\\n';\n    }\n\n    std::cout << \"SUMMARY: AddressSanitizer: clean (accesses \" << accesses << \")\\n\";\n    return 0;\n}\n",
      hint: "先算首尾 granule，再逐个看影子值。正数分支只需算清「这个 granule 内最后一个被访问字节的偏移」，与影子值一比就够，不必逐字节循环。",
      success: "你现在能只看影子字节就还原本该发生什么。下一节把粒度换成 16 字节，用指针高位上的标签做同一件事，成本低得多。",
      tests: [
        {
          name: "部分 granule 的越界写",
          stdin: "3\n0 0 4\n1\nwrite 18 4\n",
          expected: "ERROR: AddressSanitizer: heap-buffer-overflow\n  WRITE of size 4 at address 20 (granule 2, shadow 4)\nSUMMARY: AddressSanitizer: heap-buffer-overflow\n",
        },
        {
          name: "释放后读取",
          stdin: "2\n0 -3\n1\nread 8 8\n",
          expected: "ERROR: AddressSanitizer: use-after-free\n  READ of size 8 at address 8 (granule 1, shadow -3)\nSUMMARY: AddressSanitizer: use-after-free\n",
        },
        {
          name: "干净的多 granule 访问",
          stdin: "3\n0 0 4\n2\nread 0 20\nwrite 4 12\n",
          expected: "ok addr=0 size 20 READ\nok addr=4 size 12 WRITE\nSUMMARY: AddressSanitizer: clean (accesses 2)\n",
        },
        {
          name: "综合：先成功后踩到红区",
          stdin: "5\n0 0 0 -1 0\n3\nread 8 16\nwrite 16 8\nread 22 4\n",
          expected: "ok addr=8 size 16 READ\nok addr=16 size 8 WRITE\nERROR: AddressSanitizer: heap-left-redzone\n  READ of size 4 at address 24 (granule 3, shadow -1)\nSUMMARY: AddressSanitizer: heap-left-redzone\n",
        },
        {
          name: "综合：连续越界前的最后一次合法读",
          stdin: "4\n0 0 7 0\n3\nwrite 0 22\nread 22 1\nread 23 2\n",
          expected: "ok addr=0 size 22 WRITE\nok addr=22 size 1 READ\nERROR: AddressSanitizer: heap-buffer-overflow\n  READ of size 2 at address 23 (granule 2, shadow 7)\nSUMMARY: AddressSanitizer: heap-buffer-overflow\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么 ASan 能定位到具体访问",
      },
      {
        type: "p",
        text: "编译器在每次 load 与 store 前插入一段检查：算出影子地址，读出影子值，与访问偏移比较。影子值为 0 直接放行；为 1 到 7 时，看这次访问是否越过可用字节数；为负数时调用报告函数。报告函数拿到的返回地址正好是出错的那一行，所以栈顶帧总是精确的。代价是每条内存访问多几条指令与一次额外读取，这也是它慢一倍的原因。",
      },
      {
        type: "p",
        text: "另一个常见追问是「为什么线上不用 ASan」。内存放大两三倍会让低端机直接 OOM，速度减半会改变并发时序，把竞争问题掩盖或放大。线上更适合 GWP-ASan 这类抽样方案：只对少量分配加保护页与隔离区，开销接近零，用概率换取可观测性。ASan 留在 CI 与调试构建里，负责把确定性错误挡在发布之前。",
      },
    ],
    quiz: [
      {
        q: "影子字节值为 4 表示什么？",
        options: [
          "该 8 字节 granule 全部可访问",
          "该 granule 前 4 字节可访问，其余属于红区",
          "该内存已释放",
          "这是栈红区",
        ],
        answer: 1,
        explanation: "正数表示 granule 内可访问的字节数，4 表示偏移 0 到 3 合法，偏移 4 到 7 已经在红区里。",
      },
      {
        q: "同一段代码在 -O2 下不再触发 ASan 报告，最合理的下一步是什么？",
        options: [
          "认定问题已经修复",
          "改用 -O1 -g 构建复现，确认是否被优化删除或合并，再按语义修复",
          "关闭 detect_leaks 让 CI 通过",
          "把该函数标记为 no_sanitize",
        ],
        answer: 1,
        explanation: "优化可能删掉未定义行为或合并访问，让错误暂时不可见；用低优化级别复现可以确认根因，不能把「不报」当成「没有」。",
      },
    ],
    interview: [
      {
        q: "ASan 的影子内存为什么是 1:8，而不是 1:1？",
        a: "因为检测粒度只需要到字节级可用性，而分配对齐通常是 8 或 16 字节。1:8 的映射让影子地址可以用一次右移算出，不需要查表，检查指令只有几条；同时红区与隔离区还能把大部分越界与悬垂挡住。如果做成 1:1，内存开销翻倍到无法接受。代价是粒度有限：同一个 granule 内的轻微越界无法区分，需要靠红区布局把对象边界对齐到 granule。",
      },
      {
        q: "线上崩溃日志里没有 ASan 报告，如何判断是不是内存错误？",
        a: "先看崩溃信号与地址：SIGSEGV 且地址接近 0 或明显偏离堆区，常见于空指针、野指针与栈溢出；SIGABRT 配合 malloc 的断言信息，常见于堆损坏。再看 tombstone 里的 backtrace 与寄存器，确认访问地址是否落在某个映射区间。可以打开 malloc_debug 的守卫与填充、用 GWP-ASan 抽样复现，或在支持的设备上开 MTE。最后用同一输入在 host 上跑 ASan 版本，如果能复现，基本可以确定是内存错误。",
      },
    ],
  },
  {
    id: "native-hwasan",
    trackId: "android",
    module: "Native 工程化",
    title: "HWASan 与 MTE：把标签放进指针的高位",
    subtitle: "16 字节一个标签，指针高位一指，越界与悬垂都变成不匹配。",
    difficulty: 4,
    minutes: 38,
    tags: ["HWASan", "MTE", "tag", "TBI", "granule"],
    objectives: [
      "说清 HWASan 的 8 位指针标签、4 位内存标签与 16 字节粒度的关系",
      "用移位与掩码完成打标签、取标签与去标签，并说明标签检查的相等比较规则",
      "说明标签碰撞的概率与 16 字节粒度带来的漏检，能按场景选择 ASan、HWASan 或 MTE",
    ],
    concepts: [
      {
        type: "p",
        text: "ASan 在真机上太贵：内存放大两三倍，速度约慢一倍，长时间跑会拖垮设备。HWASan 换了一条路：arm64 允许指针的高 8 位被硬件忽略（TBI，Top Byte Ignore），于是把标签塞进这 8 位，再用一张每 16 字节一格的标签表记录内存的标签。访问时比较两个标签，不相等就报错。",
      },
      {
        type: "code",
        title: "打标签、取标签、去标签",
        code: "constexpr std::uint64_t kAddressMask = 0x00FFFFFFFFFFFFFFULL;\n\nstd::uint64_t tag_pointer(void* p, unsigned tag) {\n    const auto raw = reinterpret_cast<std::uint64_t>(p);\n    return (raw & kAddressMask) | (std::uint64_t(tag) << 56);\n}\n\nunsigned pointer_tag(std::uint64_t tagged) { return tagged >> 56; }\nstd::uint64_t strip_tag(std::uint64_t tagged) { return tagged & kAddressMask; }",
      },
      {
        type: "p",
        text: "内存标签表按 16 字节一格，一格存一个字节，取值 0 到 15。为什么是 16 字节而不是 8？标签表本身也要占内存：1/16 的额外开销已经可以接受，1/8 会让大内存应用明显吃紧；而 16 字节的粒度仍能抓住大多数越界，尤其是跨对象的越界。粒度越粗，漏检的概率越高，这是 HWASan 与 ASan 最本质的取舍。",
      },
      {
        type: "h",
        text: "粒度与红区一起决定检测能力",
      },
      {
        type: "p",
        text: "标签检查按 granule 进行。一次 8 字节访问落在某个 granule 里，只要这个 granule 的标签与指针标签相同就放行，所以同一个 granule 内的轻微越界不会被发现。HWASan 不依赖 ASan 那样的大红区：它把对象按 16 字节对齐，相邻对象的标签独立随机，越界一旦跨进另一格就大概率失配。跨 granule 的访问只要碰到一个不匹配的 granule 就报错。",
      },
      {
        type: "code",
        title: "练习模型里标签如何变化",
        code: "alloc 16 字节, tag 0x03  ->  granule 0 写入 0x03，后一个 granule 红区写入 0x0C\n访问 tag 0x03           ->  两个标签相等，放行\nfree                    ->  granule 0 改成 0x0C，旧指针仍然带着 0x03\n旧指针再访问            ->  0x03 对 0x0C，报 tag-mismatch",
      },
      {
        type: "table",
        headers: ["方案", "标签来源", "额外内存", "典型开销", "部署条件"],
        rows: [["ASan", "影子内存 1:8 加红区", "2 到 3 倍", "约 2 倍 CPU", "root 或 debuggable 应用"], ["HWASan", "指针高 8 位加影子标签", "约 1/16 加红区", "约 2 倍 CPU", "userdebug 或注入运行时"], ["MTE", "硬件 4 位标签", "约 1/16", "接近原生", "ARMv8.5 以上设备与内核支持"]],
      },
      {
        type: "p",
        text: "MTE 是 ARMv8.5 的硬件版本。它只用标签的低 4 位，每次内存访问由硬件比较，不需要编译器插桩。同步模式下访问违规立刻触发异常；异步模式把违规记录在寄存器里，等到下一次内核入口再报告，开销更小但定位更晚。Android 13 起在有支持的设备上提供 MTE，需要内核配置与系统开关，具体入口随版本变化。",
      },
      {
        type: "p",
        text: "不匹配有三种来源，读报告时要分清。第一种是越界：访问落进红区或相邻对象，报告里的两个标签分别属于谁，要看分配记录。第二种是悬垂：free 之后内存换了标签，旧指针自然不匹配，和 ASan 的 use-after-free 是同一类问题。第三种是标签污染：指针被 memcpy、类型双关或手写汇编截断，标签丢了或错了，这类报告往往指向无辜的代码。",
      },
      {
        type: "code",
        title: "HWASan 报告的核心两行",
        code: "ERROR: HWAddressSanitizer: tag-mismatch on address 0x0000000000001000\nREAD of size 32 at 0x0300000000001000 thread T0\n\n// 第二行里的指针带着 0x03 标签，第一行的地址不带标签",
      },
      {
        type: "callout",
        tone: "warn",
        title: "两个盲区：granule 内与标签碰撞",
        text: "第一个盲区是粒度：同一个 16 字节 granule 内的越界完全不可见，检出的前提是访问跨格。第二个盲区是碰撞：8 位标签只有 256 种取值，越界访问的工具漏检率约为 1/256；MTE 的 4 位标签把这个概率升到 1/16。练习为了可读性把标签收窄到 4 位，所以碰撞更常见。另外要记准：未插桩内存的 shadow 标签是 0，指向它的指针也是 0，两个 0 相等所以放行，这并不表示标签 0 能匹配任何指针。",
      },
      {
        type: "p",
        text: "HWASan 也不是万能：它不检查未初始化读取（那是 MSan 的职责），栈检查依赖编译器插桩，对预编译库同样无能为力。它的优势是开销低、能长时间跑，适合真机上的灰度与压力测试；ASan 仍然是 CI 里定位确定性错误的首选。两者报告格式不同，修复方式一样：补边界检查、明确所有权、缩短悬垂窗口。",
      },
      {
        type: "p",
        text: "工程上通常组合使用：提交前用 ASan 与 UBSan 跑单测，夜间用 HWASan 跑端到端场景，线上用 GWP-ASan 抽样捕获野指针。MTE 在支持的高端设备上作为最后一道硬件防线。不要把任何一种工具当成「没有报告就等于没有 bug」，它们只是在不同概率与成本之间做取舍。",
      },
    ],
    exercise: {
      title: "标签检查账本",
      brief: "标签检查的核心只有三步：从指针高位取标签、用掩码去掉标签得到地址、逐 granule 比较内存标签。这里用一张 16 字节粒度的标签表模拟 HWASan 的运行时：分配与释放会改写标签，访问则检查标签是否匹配。练习把标签收窄到 4 位，真实 HWASan 用 8 位、MTE 用 4 位。",
      requirements: [
        "第一行读 granule 数 g（1 到 4096）与操作数 q（1 到 100），堆从地址 0 开始，共 g 个 16 字节 granule",
        "alloc id addr size tag：addr 是带 0x 前缀的十六进制且 16 字节对齐，tag 取 1 到 14；覆盖的 granule 写入 tag，前后各一个 granule 写入 tag 异或 0xF 的红区标签",
        "free id：把覆盖的 granule 改成 tag 异或 0xF，标记为已释放；重复释放输出 already released",
        "access ptr size：ptr 是带标签的十六进制指针，高 8 位是指针标签，低 56 位是地址",
        "逐 granule 比较内存标签与指针标签：相等放行，否则输出 tag-mismatch 并停止",
        "不匹配时说明该 granule 属于红区、活动分配还是已释放分配",
        "地址加长度超过堆大小输出 out-of-heap；全部通过时输出 clean 摘要",
      ],
      starter: "#include <cstdint>\n#include <iomanip>\n#include <iostream>\n#include <map>\n#include <sstream>\n#include <string>\n#include <vector>\n\n// 去掉高 8 位标签后的地址掩码：保留低 56 位。\n[[maybe_unused]] constexpr std::uint64_t kAddressMask = 0x00FFFFFFFFFFFFFFULL;\n\nstd::string hex_address(std::uint64_t value) {\n    std::ostringstream out;\n    out << \"0x\" << std::hex << std::setw(16) << std::setfill('0') << value;\n    return out.str();\n}\n\nstd::string hex_tag(unsigned value) {\n    std::ostringstream out;\n    out << \"0x\" << std::hex << std::setw(2) << std::setfill('0') << value;\n    return out.str();\n}\n\nstd::uint64_t parse_hex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nstruct Allocation {\n    std::uint64_t begin = 0;\n    std::uint64_t end = 0;\n    unsigned tag = 0;\n    bool alive = true;\n};\n\nint main() {\n    long long granule_count = 0;\n    int q = 0;\n    if (!(std::cin >> granule_count >> q)) return 0;\n\n    std::vector<unsigned> granule_tags(static_cast<std::size_t>(granule_count), 0);\n    std::map<long long, Allocation> allocations;\n    long long accesses = 0;\n\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n\n        if (op == \"alloc\") {\n            long long id = 0;\n            long long size = 0;\n            unsigned tag = 0;\n            std::string address_text;\n            std::cin >> id >> address_text >> size >> tag;\n            const std::uint64_t address = parse_hex(address_text);\n            // TODO: 给 [address, address + size) 覆盖的 granule 写入 tag，\n            // 并在前后各留一个 granule 的红区，红区标签用 tag 异或 0xF。\n            (void)id;\n            (void)size;\n            (void)tag;\n            (void)address;\n        } else if (op == \"free\") {\n            long long id = 0;\n            std::cin >> id;\n            // TODO: 把该分配覆盖的 granule 改成 tag 异或 0xF，标记为已释放，并输出 free 行。\n            (void)id;\n        } else {\n            std::string pointer_text;\n            long long size = 0;\n            std::cin >> pointer_text >> size;\n            // TODO: 从指针高 8 位取标签、用掩码去掉标签，再逐个 granule 比较。\n            // 不匹配时输出 tag-mismatch 三行并返回；全部通过时累加 accesses。\n            (void)pointer_text;\n            (void)size;\n        }\n    }\n\n    (void)granule_tags;\n    (void)allocations;\n    std::cout << \"SUMMARY: HWASan: clean (accesses \" << accesses << \")\\n\";\n    return 0;\n}\n",
      solution: "#include <cstdint>\n#include <iomanip>\n#include <iostream>\n#include <map>\n#include <sstream>\n#include <string>\n#include <vector>\n\n// 去掉高 8 位标签后的地址掩码：保留低 56 位。\nconstexpr std::uint64_t kAddressMask = 0x00FFFFFFFFFFFFFFULL;\n\nstd::string hex_address(std::uint64_t value) {\n    std::ostringstream out;\n    out << \"0x\" << std::hex << std::setw(16) << std::setfill('0') << value;\n    return out.str();\n}\n\nstd::string hex_tag(unsigned value) {\n    std::ostringstream out;\n    out << \"0x\" << std::hex << std::setw(2) << std::setfill('0') << value;\n    return out.str();\n}\n\nstd::uint64_t parse_hex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nstruct Allocation {\n    std::uint64_t begin = 0;\n    std::uint64_t end = 0;\n    unsigned tag = 0;\n    bool alive = true;\n};\n\nint main() {\n    long long granule_count = 0;\n    int q = 0;\n    if (!(std::cin >> granule_count >> q)) return 0;\n\n    const auto heap_size = static_cast<std::uint64_t>(granule_count) * 16;\n    std::vector<unsigned> granule_tags(static_cast<std::size_t>(granule_count), 0);\n    std::map<long long, Allocation> allocations;\n    long long accesses = 0;\n\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n\n        if (op == \"alloc\") {\n            long long id = 0;\n            long long size = 0;\n            unsigned tag = 0;\n            std::string address_text;\n            std::cin >> id >> address_text >> size >> tag;\n\n            const std::uint64_t address = parse_hex(address_text);\n            const std::uint64_t first = address >> 4;\n            const std::uint64_t last = (address + static_cast<std::uint64_t>(size) - 1) >> 4;\n            const unsigned redzone_tag = tag ^ 0xFu;\n\n            for (std::uint64_t g = first; g <= last; ++g) {\n                granule_tags[static_cast<std::size_t>(g)] = tag;\n            }\n            if (first > 0) granule_tags[static_cast<std::size_t>(first - 1)] = redzone_tag;\n            if (last + 1 < static_cast<std::uint64_t>(granule_count)) {\n                granule_tags[static_cast<std::size_t>(last + 1)] = redzone_tag;\n            }\n\n            allocations[id] = Allocation{address, address + static_cast<std::uint64_t>(size),\n                                         tag, true};\n            std::cout << \"alloc \" << id << ' ' << hex_address(address)\n                      << \" size \" << size << \" tag \" << hex_tag(tag)\n                      << \" granules \" << (last - first + 1) << '\\n';\n        } else if (op == \"free\") {\n            long long id = 0;\n            std::cin >> id;\n\n            auto it = allocations.find(id);\n            if (it == allocations.end() || !it->second.alive) {\n                std::cout << \"free \" << id << \": already released\\n\";\n                continue;\n            }\n\n            Allocation& alloc = it->second;\n            const unsigned poison = alloc.tag ^ 0xFu;\n            const std::uint64_t first = alloc.begin >> 4;\n            const std::uint64_t last = (alloc.end - 1) >> 4;\n            for (std::uint64_t g = first; g <= last; ++g) {\n                granule_tags[static_cast<std::size_t>(g)] = poison;\n            }\n            alloc.alive = false;\n            std::cout << \"free \" << id << \": granules \" << (last - first + 1)\n                      << \" poison \" << hex_tag(poison) << '\\n';\n        } else {\n            std::string pointer_text;\n            long long size = 0;\n            std::cin >> pointer_text >> size;\n\n            const std::uint64_t tagged = parse_hex(pointer_text);\n            const unsigned pointer_tag = static_cast<unsigned>(tagged >> 56);\n            const std::uint64_t address = tagged & kAddressMask;\n            const std::uint64_t end = address + static_cast<std::uint64_t>(size);\n\n            if (end > heap_size) {\n                std::cout << \"ERROR: HWASan: out-of-heap\\n\";\n                std::cout << \"  access \" << hex_address(address) << \" size \" << size\n                          << \" beyond \" << heap_size << \" bytes of heap\\n\";\n                std::cout << \"SUMMARY: HWASan: out-of-heap\\n\";\n                return 0;\n            }\n\n            const std::uint64_t first = address >> 4;\n            const std::uint64_t last = (end - 1) >> 4;\n            for (std::uint64_t g = first; g <= last; ++g) {\n                const unsigned memory_tag = granule_tags[static_cast<std::size_t>(g)];\n                if (memory_tag == pointer_tag) continue;\n\n                std::string owner = \"redzone\";\n                for (const auto& entry : allocations) {\n                    const std::uint64_t begin = entry.second.begin;\n                    const std::uint64_t finish = entry.second.end;\n                    if (g * 16 >= begin && g * 16 < finish) {\n                        owner = (entry.second.alive ? \"allocation \" : \"freed allocation \") +\n                                std::to_string(entry.first);\n                        break;\n                    }\n                }\n\n                std::cout << \"ERROR: HWASan: tag-mismatch\\n\";\n                std::cout << \"  access \" << hex_address(address) << \" size \" << size\n                          << \" pointer tag \" << hex_tag(pointer_tag) << '\\n';\n                std::cout << \"  granule \" << hex_address(g * 16) << \" memory tag \"\n                          << hex_tag(memory_tag) << \" (\" << owner << \")\\n\";\n                std::cout << \"SUMMARY: HWASan: tag-mismatch\\n\";\n                return 0;\n            }\n\n            ++accesses;\n            std::cout << \"ok \" << hex_address(address) << \" size \" << size\n                      << \" tag \" << hex_tag(pointer_tag) << '\\n';\n        }\n    }\n\n    std::cout << \"SUMMARY: HWASan: clean (accesses \" << accesses << \")\\n\";\n    return 0;\n}\n",
      hint: "取标签用右移 56 位，去标签用与 0x00FFFFFFFFFFFFFF 相与。分配时先算首尾 granule 再统一写；释放只改数据 granule，不碰红区。分类时遍历分配记录，看 granule 起点落在哪个区间。",
      success: "你已经能把越界翻译成「两个标签不相等」。这套机制在真机上把内存开销压到 ASan 的十几分之一，代价是概率性检测。回到工程里，先问清这次要抓的是确定性错误，还是长跑里的偶发崩溃。",
      tests: [
        {
          name: "标签匹配的两次访问",
          stdin: "512 3\nalloc 1 0x1000 32 3\naccess 0x0300000000001000 32\naccess 0x0300000000001010 16\n",
          expected: "alloc 1 0x0000000000001000 size 32 tag 0x03 granules 2\nok 0x0000000000001000 size 32 tag 0x03\nok 0x0000000000001010 size 16 tag 0x03\nSUMMARY: HWASan: clean (accesses 2)\n",
        },
        {
          name: "越界访问右侧红区",
          stdin: "512 2\nalloc 1 0x1000 32 3\naccess 0x0300000000001020 16\n",
          expected: "alloc 1 0x0000000000001000 size 32 tag 0x03 granules 2\nERROR: HWASan: tag-mismatch\n  access 0x0000000000001020 size 16 pointer tag 0x03\n  granule 0x0000000000001020 memory tag 0x0c (redzone)\nSUMMARY: HWASan: tag-mismatch\n",
        },
        {
          name: "释放后沿用旧标签",
          stdin: "512 3\nalloc 1 0x1000 32 3\nfree 1\naccess 0x0300000000001000 8\n",
          expected: "alloc 1 0x0000000000001000 size 32 tag 0x03 granules 2\nfree 1: granules 2 poison 0x0c\nERROR: HWASan: tag-mismatch\n  access 0x0000000000001000 size 8 pointer tag 0x03\n  granule 0x0000000000001000 memory tag 0x0c (freed allocation 1)\nSUMMARY: HWASan: tag-mismatch\n",
        },
        {
          name: "综合：同 granule 的越界与红区命中",
          stdin: "512 3\nalloc 1 0x1000 20 3\naccess 0x0300000000001010 16\naccess 0x0300000000001020 8\n",
          expected: "alloc 1 0x0000000000001000 size 20 tag 0x03 granules 2\nok 0x0000000000001010 size 16 tag 0x03\nERROR: HWASan: tag-mismatch\n  access 0x0000000000001020 size 8 pointer tag 0x03\n  granule 0x0000000000001020 memory tag 0x0c (redzone)\nSUMMARY: HWASan: tag-mismatch\n",
        },
        {
          name: "综合：释放后标签碰撞放行",
          stdin: "512 4\nalloc 1 0x1000 32 12\nfree 1\naccess 0x0300000000001000 8\naccess 0x0300000000001010 8\n",
          expected: "alloc 1 0x0000000000001000 size 32 tag 0x0c granules 2\nfree 1: granules 2 poison 0x03\nok 0x0000000000001000 size 8 tag 0x03\nok 0x0000000000001010 size 8 tag 0x03\nSUMMARY: HWASan: clean (accesses 2)\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：标签为什么能代替边界检查",
      },
      {
        type: "p",
        text: "越界访问必然跨出对象所在的那一格。对象按 16 字节对齐，相邻对象的标签独立随机，指针带着自己对象的标签，一跨格就大概率碰到不同标签而失配。这比边界检查便宜，因为每次访问只需要一次标签比较，而边界检查要先找到对象的元数据。它也比边界检查弱：同一 granule 内的越界完全不可见，跨到相邻对象时如果标签恰好相同也会漏掉，练习用前后各一个红区 granule 来模拟这种差异。",
      },
      {
        type: "p",
        text: "MTE 的同步与异步模式是另一个高频追问。同步模式在访问违规的指令上直接触发异常，栈最精确，但每次访问都要等标签检查完成，开销更高；异步模式把故障记录在系统寄存器里，等到下一次内核入口（例如系统调用或上下文切换）再报告，热路径几乎无感，代价是报告可能晚几毫秒，定位到的栈也不一定是出错现场。选择取决于场景：调试与灰度用同步，性能敏感的长跑用异步。",
      },
    ],
    quiz: [
      {
        q: "HWASan 把指针标签放在哪里？",
        options: [
          "低 8 位",
          "高 8 位，也就是第 56 到 63 位",
          "第 32 位",
          "单独的标签寄存器",
        ],
        answer: 1,
        explanation: "arm64 的 TBI 机制允许硬件忽略指针高 8 位，HWASan 正是把这 8 位当作标签，地址部分保留低 56 位。",
      },
      {
        q: "一个 20 字节对象，越界写到紧随其后的第 20 到 31 个字节，为什么可能不报 tag-mismatch？",
        options: [
          "这段地址仍落在同一个 16 字节 granule 内，标签与对象相同",
          "写操作默认不检查标签",
          "红区检查在 release 构建里关闭",
          "20 字节的对象根本没有标签",
        ],
        answer: 0,
        explanation: "16 字节粒度的标签只管到 granule 边界；越界不跨格时标签不变，所以检测不到，这正是 HWASan 概率性检测的来源。",
      },
    ],
    interview: [
      {
        q: "HWASan 的 16 字节粒度会漏掉哪些越界，工程上怎么补？",
        a: "同一个 granule 内的越界不会触发标签失配，例如 20 字节对象末尾越界 12 字节以内都属于这种情况；跨到相邻对象时如果标签恰好相同也会漏掉。补偿手段有三类：一是把对象边界尽量对齐到 granule，配合红区让越界落到不同标签；二是对关键数据结构加显式的长度校验与断言，把边界检查写进代码；三是在 CI 里同时跑 ASan，它的 8 字节粒度与红区能补上这部分。最后要用单测覆盖边界值，不要依赖工具的全覆盖。",
      },
      {
        q: "MTE 的同步模式与异步模式怎么选？",
        a: "同步模式在违规访问的指令处触发异常，报告精确、能直接定位到出错行，适合调试、灰度与崩溃复现；代价是每次内存访问都有额外开销，热路径上会拉低帧率。异步模式把故障延后到内核入口再上报，热路径开销接近零，适合性能敏感的长跑与压力测试，但报告可能延迟，栈也不一定是现场。实践上先用同步模式定位问题，修完再切异步做长跑验证；两者的报告格式不同，处理流程要提前写好。",
      },
    ],
  },
];
