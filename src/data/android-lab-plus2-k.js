// Native Lab · Android 扩容 K 组：Perfetto 追踪、atrace 段与基准测试的编译开关。
// 三课均可用纯 C++20 编译运行：stdin/stdout、确定性输入输出，不依赖 Android runtime。
// Perfetto 与 atrace 课用状态机还原切片树与区间配对，真实 API 写在讲解与代码片段中。
// 字符串统一使用普通双引号，不使用模板字面量。

export const ANDROID_LAB_PLUS2_K_LESSONS = [
  {
    id: "native-perfetto",
    trackId: "android",
    module: "Native 工程化",
    title: "Perfetto 抓取：把 native 热点放回时间线",
    subtitle: "插桩回答因果，采样回答消耗；Perfetto 先把两者放进同一条时间轴。",
    difficulty: 3,
    minutes: 34,
    tags: ["Perfetto", "TrackEvent", "trace_processor", "切片", "self 时间"],
    objectives: [
      "说清 TracePacket 的落表过程，以及 slice 与 counter 两张核心表各自的含义",
      "用 TrackEvent 埋点，解释 begin/end 必须配对，以及 self 时间为什么要减去子切片",
      "写出可复现的抓取配置与 trace_processor 查询，从长切片追到具体线程与函数",
    ],
    concepts: [
      {
        type: "p",
        text: "Perfetto 是 Android 10 起的平台级追踪系统，采集端把事件写成 protobuf 的 TracePacket 流，查看端是 ui.perfetto.dev 或命令行 trace_processor。常见抓法是 adb shell perfetto -o /data/misc/perfetto-traces/trace.pftrace -t 10s sched freq gfx，再把文件拖进网页。它和 simpleperf 的分工很清晰：Perfetto 回答「什么时候、哪个线程、在等谁」，simpleperf 回答「CPU 周期花在哪个函数」。",
      },
      {
        type: "table",
        headers: ["表", "一行代表什么", "关键列"],
        rows: [
          ["slice", "一个有名字的区间，可嵌套成树", "ts、dur、name、depth、track_id"],
          ["counter", "某个时刻的数值采样", "ts、track_id、value"],
          ["thread / process", "线程与进程的身份", "utid、tid、name、pid"],
          ["sched", "一次调度切换", "ts、utid、cpu、state"],
        ],
      },
      {
        type: "h",
        text: "从一个宏到一张表",
      },
      {
        type: "p",
        text: "埋点时不写字符串到文件，而是由 data source 把 TrackEvent 序列化成 TracePacket：带 timestamp、track_uuid、category、name 与事件类型。抓取结束后 trace_processor 解析这些 packet，把 begin/end 还原成 slice 的 ts 与 dur，把 counter 事件追加到 counter 表。因此埋点阶段的错误不会让程序崩溃，只会在解析阶段变成奇怪的切片。",
      },
      {
        type: "code",
        title: "原生代码里的 TrackEvent",
        code: "#include <perfetto/tracing.h>\n\nPERFETTO_DEFINE_CATEGORIES(perfetto::Category(\"decode\"));\n\nvoid decodeFrame(const Frame& frame) {\n    TRACE_EVENT(\"decode\", \"decodeFrame\");   // 作用域结束自动 end\n    TRACE_COUNTER(\"decode\", \"queue_depth\", frame.queueDepth);\n    runKernels(frame);\n}",
      },
      {
        type: "p",
        text: "begin 与 end 必须严格配对，并且在同一 track 上嵌套。没有 end 的切片的 dur 会一直延伸到 trace 结束，在时间线上拉出一条覆盖整个窗口的长条；反过来，多出来的 end 会被丢弃或在解析时产生告警。用作用域对象（TRACE_EVENT 宏）而不是手写 begin/end，可以让异常路径也正确收尾；确实需要跨函数时，显式传同一个 track 对象。",
      },
      {
        type: "code",
        title: "用 SQL 找最贵的切片",
        code: "select s.name,\n       s.dur / 1000000.0 as ms,\n       s.depth,\n       t.name as thread\nfrom slice s\njoin thread_track tt on s.track_id = tt.id\njoin thread t on tt.utid = t.utid\nwhere s.dur > 8000000\norder by s.dur desc\nlimit 20;",
      },
      {
        type: "h",
        text: "dur 不等于成本：先看 self 时间",
      },
      {
        type: "p",
        text: "外层切片的 dur 包含全部子调用与等待，所以「最长的切片」往往只是一个包了很多子步骤的入口函数。self 时间等于 dur 减去直接子切片时长之和，剩下的才是这段代码自己没有下钻的部分。trace_processor 的 thread_state 与 slice 结合，还能把这部分再拆成 Running、Runnable、Sleeping，判断是算得慢还是在等锁、等 IO。",
      },
      {
        type: "table",
        headers: ["埋点用途", "用什么", "解析后落在哪里"],
        rows: [
          ["一段有起止的逻辑", "TRACE_EVENT 或 begin/end", "slice 树"],
          ["随时间变化的数值", "TRACE_COUNTER", "counter 表"],
          ["单点标记", "TRACE_EVENT_INSTANT", "零时长 slice"],
          ["跨线程任务", "显式 Track 或 flow 事件", "异步轨道与箭头"],
        ],
      },
      {
        type: "p",
        text: "采集缓冲是环形的。配置里 buffers 给多少 KB，写满之后就按 fill_policy 覆盖最旧的数据；sched 这类事件频率极高，很容易把真正有用的窗口冲掉。长时间抓取要么加大缓冲，要么用 category 过滤、只抓目标进程，或者用 --app 限定范围。看到时间线开头缺失，先怀疑缓冲，而不是怀疑埋点。",
      },
      {
        type: "code",
        title: "TraceConfig 只开需要的类别",
        code: "buffers { size_kb: 32768 }\n\ndata_sources {\n  config {\n    name: \"track_event\"\n    track_event_config { enabled_categories: \"decode\" }\n  }\n}\n\nduration_ms: 10000",
      },
      {
        type: "callout",
        tone: "warn",
        title: "埋点会改变被测对象",
        text: "关闭时每个 TRACE_EVENT 只是一次静态的类别判断，成本可以忽略；打开后每个事件要写几十纳秒，热点循环里每帧上万次事件就会让帧时间明显变长。正确顺序是先粗埋点定位可疑阶段，再缩小范围、减少事件数复测，而不是一直开着全量埋点做优化对比。",
      },
      {
        type: "p",
        text: "端侧推理的典型组合：一次推理一个切片，算子循环里用 counter 记录队列深度和 batch，再配合 sched 看线程是否被迁到小核或被降频打断。切片回答「哪一段时间慢」，counter 回答「当时系统在什么状态」，simpleperf 回答「这段代码的指令花在哪里」。三次采集分开做，避免工具之间互相干扰。",
      },
    ],
    exercise: {
      title: "还原切片树与计数器",
      brief:
        "浏览器沙箱里没有 Perfetto runtime，这里用纯 C++ 写一个迷你 trace_processor。输入是一串带时间戳的事件，begin/end 还原成 slice 树，instant 与 counter 各自成表，最后按 trace_processor 的口径输出统计。重点是把嵌套、self 时间和错误配对一次性处理正确。",
      requirements: [
        "读取操作数 q，随后 q 条命令，格式为 时间戳 操作 参数；时间戳非递减，全部为整数",
        "begin 压栈并输出 begin 名字与时间戳；end 只在栈顶同名时闭合，空栈输出 unmatched，名字不符输出 mismatch",
        "闭合时 dur 为当前时间戳减起点，self 为 dur 减去直接子切片时长之和，负数按 0 计；同时把 dur 累加到父切片的 child",
        "instant 按名字计数；counter 按名字记录 count、min、max、sum、last",
        "结束时先输出未关闭切片（由内到外）与 open 数量，再输出 summary，最后按名字排序输出 counter、instant、slice 三张表",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\n// 骨架：把命令读进来，其余数据结构已经声明好，按 TODO 补全。\nstruct Slice {\n    std::string name;\n    long long start = 0;\n    long long child = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    std::vector<Slice> stack;\n    std::map<std::string, long long> slice_count;\n    std::map<std::string, long long> counter_last;\n\n    for (int i = 0; i < q; ++i) {\n        long long ts = 0;\n        std::string op;\n        std::cin >> ts >> op;\n        if (op == \"begin\") {\n            std::string name;\n            std::cin >> name;\n            // TODO: 压栈并输出 begin 行\n        } else if (op == \"end\") {\n            std::string name;\n            std::cin >> name;\n            // TODO: 检查空栈与名字不匹配，成功时计算 dur 与 self\n        } else if (op == \"instant\") {\n            std::string name;\n            std::cin >> name;\n            // TODO: 累加 instant 计数并输出\n        } else if (op == \"counter\") {\n            std::string name;\n            long long value = 0;\n            std::cin >> name >> value;\n            // TODO: 记录 min / max / sum / last 并输出\n        }\n    }\n\n    // TODO: 输出未关闭切片、summary、counter / instant / slice 聚合表\n    std::cout << \"open: \" << stack.size() << \"\\n\";\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\n// 用纯 C++ 还原 trace_processor 对 TrackEvent 的处理：\n// begin/end 还原成 slice 树，instant 与 counter 各自成表。\nstruct Slice {\n    std::string name;\n    long long start = 0;\n    long long child = 0;\n};\n\nstruct SliceStat {\n    int count = 0;\n    long long total = 0;\n    long long self = 0;\n    long long max = 0;\n};\n\nstruct CounterStat {\n    int count = 0;\n    long long min = 0;\n    long long max = 0;\n    long long sum = 0;\n    long long last = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    std::vector<Slice> stack;\n    std::map<std::string, SliceStat> slices;\n    std::map<std::string, CounterStat> counters;\n    std::map<std::string, int> instants;\n    int errors = 0;\n    long long done = 0;\n    long long total = 0;\n    long long self_total = 0;\n\n    for (int i = 0; i < q; ++i) {\n        long long ts = 0;\n        std::string op;\n        std::cin >> ts >> op;\n        if (op == \"begin\") {\n            std::string name;\n            std::cin >> name;\n            stack.push_back(Slice{name, ts, 0});\n            std::cout << \"begin \" << name << \" @\" << ts << \"\\n\";\n        } else if (op == \"end\") {\n            std::string name;\n            std::cin >> name;\n            if (stack.empty()) {\n                ++errors;\n                std::cout << \"end \" << name << \": unmatched\\n\";\n                continue;\n            }\n            if (stack.back().name != name) {\n                ++errors;\n                std::cout << \"end \" << name << \": mismatch \" << stack.back().name << \"\\n\";\n                continue;\n            }\n            const Slice top = stack.back();\n            stack.pop_back();\n            const long long dur = ts - top.start;\n            long long self = dur - top.child;\n            if (self < 0) self = 0;\n            if (!stack.empty()) stack.back().child += dur;\n\n            SliceStat& stat = slices[top.name];\n            ++stat.count;\n            stat.total += dur;\n            stat.self += self;\n            if (dur > stat.max) stat.max = dur;\n            ++done;\n            total += dur;\n            self_total += self;\n            std::cout << \"end \" << top.name << \": dur \" << dur << \", self \" << self << \"\\n\";\n        } else if (op == \"instant\") {\n            std::string name;\n            std::cin >> name;\n            ++instants[name];\n            std::cout << \"instant \" << name << \" @\" << ts << \"\\n\";\n        } else if (op == \"counter\") {\n            std::string name;\n            long long value = 0;\n            std::cin >> name >> value;\n            CounterStat& c = counters[name];\n            if (c.count == 0) {\n                c.min = value;\n                c.max = value;\n            } else {\n                if (value < c.min) c.min = value;\n                if (value > c.max) c.max = value;\n            }\n            ++c.count;\n            c.sum += value;\n            c.last = value;\n            std::cout << \"counter \" << name << \": \" << value << \" @\" << ts << \"\\n\";\n        }\n    }\n\n    std::cout << \"open: \" << stack.size() << \"\\n\";\n    for (auto it = stack.rbegin(); it != stack.rend(); ++it) {\n        std::cout << \"open \" << it->name << \" @\" << it->start << \"\\n\";\n    }\n    std::cout << \"summary: slices \" << done << \", errors \" << errors\n              << \", total \" << total << \", self \" << self_total << \"\\n\";\n    for (const auto& entry : counters) {\n        const CounterStat& c = entry.second;\n        std::cout << \"counter \" << entry.first << \": count \" << c.count\n                  << \", min \" << c.min << \", max \" << c.max\n                  << \", sum \" << c.sum << \", last \" << c.last << \"\\n\";\n    }\n    for (const auto& entry : instants) {\n        std::cout << \"instant \" << entry.first << \": count \" << entry.second << \"\\n\";\n    }\n    for (const auto& entry : slices) {\n        const SliceStat& s = entry.second;\n        std::cout << \"slice \" << entry.first << \": count \" << s.count\n                  << \", total \" << s.total << \", self \" << s.self\n                  << \", max \" << s.max << \"\\n\";\n    }\n    return 0;\n}",
      hint: "用一个 vector 当栈，元素保存名字、start 与 child 累计；end 成功时先算 self，再把 dur 加到新栈顶的 child。counter、instant、slice 的统计都用 std::map，输出时天然按名字排序。",
      success: "你已经能把一条 trace 还原成切片树，并用 self 时间判断谁真的慢。下一节回到更轻的 atrace：只有 section 和类别可用时，怎么保证配对与覆盖率可信。",
      tests: [
        {
          name: "单层切片与计数器",
          stdin:
            "5\n0 begin decode\n10 counter cpu 40\n20 counter cpu 55\n30 end decode\n30 instant mark\n",
          expected:
            "begin decode @0\ncounter cpu: 40 @10\ncounter cpu: 55 @20\nend decode: dur 30, self 30\ninstant mark @30\nopen: 0\nsummary: slices 1, errors 0, total 30, self 30\ncounter cpu: count 2, min 40, max 55, sum 95, last 55\ninstant mark: count 1\nslice decode: count 1, total 30, self 30, max 30\n",
        },
        {
          name: "嵌套切片的 self 时间",
          stdin:
            "6\n0 begin frame\n5 begin raster\n15 end raster\n25 begin upload\n30 end upload\n40 end frame\n",
          expected:
            "begin frame @0\nbegin raster @5\nend raster: dur 10, self 10\nbegin upload @25\nend upload: dur 5, self 5\nend frame: dur 40, self 25\nopen: 0\nsummary: slices 3, errors 0, total 55, self 40\nslice frame: count 1, total 40, self 25, max 40\nslice raster: count 1, total 10, self 10, max 10\nslice upload: count 1, total 5, self 5, max 5\n",
        },
        {
          name: "错配结束与未闭合切片",
          stdin:
            "6\n0 begin a\n10 begin b\n20 end a\n20 end b\n30 end b\n40 end x\n",
          expected:
            "begin a @0\nbegin b @10\nend a: mismatch b\nend b: dur 10, self 10\nend b: mismatch a\nend x: mismatch a\nopen: 1\nopen a @0\nsummary: slices 1, errors 3, total 10, self 10\nslice b: count 1, total 10, self 10, max 10\n",
        },
        {
          name: "综合：多层嵌套、计数器与瞬时事件",
          stdin:
            "10\n0 begin session\n2 begin frame\n4 begin draw\n9 end draw\n12 counter gpu 30\n15 end frame\n18 instant mark\n20 end session\n22 counter gpu 45\n24 end ghost\n",
          expected:
            "begin session @0\nbegin frame @2\nbegin draw @4\nend draw: dur 5, self 5\ncounter gpu: 30 @12\nend frame: dur 13, self 8\ninstant mark @18\nend session: dur 20, self 7\ncounter gpu: 45 @22\nend ghost: unmatched\nopen: 0\nsummary: slices 3, errors 1, total 38, self 20\ncounter gpu: count 2, min 30, max 45, sum 75, last 45\ninstant mark: count 1\nslice draw: count 1, total 5, self 5, max 5\nslice frame: count 1, total 13, self 8, max 13\nslice session: count 1, total 20, self 7, max 20\n",
        },
        {
          name: "综合：同名切片复用与错误统计",
          stdin:
            "9\n0 begin A\n1 begin B\n2 begin A\n5 end A\n7 end B\n8 end A\n10 begin A\n15 end A\n16 end B\n",
          expected:
            "begin A @0\nbegin B @1\nbegin A @2\nend A: dur 3, self 3\nend B: dur 6, self 3\nend A: dur 8, self 2\nbegin A @10\nend A: dur 5, self 5\nend B: unmatched\nopen: 0\nsummary: slices 4, errors 1, total 22, self 13\nslice A: count 3, total 16, self 10, max 8\nslice B: count 1, total 6, self 3, max 6\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：tracing 与 sampling 怎么配合",
      },
      {
        type: "p",
        text: "两者观察的维度不同。tracing 是埋点，能看到调用链、等待原因与线程状态，但只能看到你埋过的地方；sampling 是周期性取栈，能看到任意热点函数，却不知道这段代码属于哪个业务阶段、在等什么。真实排查顺序通常是：Perfetto 先用 slice 与 thread_state 缩小到可疑线程和时间窗口，再对该进程做 simpleperf 采样拿调用栈，最后回到代码确认。",
      },
      {
        type: "p",
        text: "采样要能符号化，需要注意三点：二进制里保留符号或用带符号的 so、采集时 -fno-omit-frame-pointer 让帧指针栈可回溯、以及线上环境允许读取 /proc 与 perf_event。缺一样，栈就只剩地址或干脆断掉。Perfetto 的 traced_perf data source 可以把采样直接并进同一条 trace，省去对齐时间轴的麻烦，代价是解析与符号化更重。",
      },
    ],
    quiz: [
      {
        q: "一个 slice 的 dur 是 40ms，直接子切片时长合计 15ms，它的 self 时间是多少？",
        options: ["55ms", "40ms", "25ms", "15ms"],
        answer: 2,
        explanation:
          "self = dur 减去直接子切片之和，40 减 15 等于 25ms；self 才代表这段代码自身消耗，不包含子调用。",
      },
      {
        q: "埋点里 begin 之后走了异常分支，没有调用 end，trace 里会看到什么？",
        options: [
          "该切片被自动丢弃",
          "切片持续到 trace 结束，dur 异常大",
          "整条 trace 解析失败",
          "解析器自动补一个等长的 end",
        ],
        answer: 1,
        explanation:
          "没有 end 的 slice 会一直开着，解析时 dur 延伸到抓取结束，表现为覆盖整个窗口的长条；这也是要用 RAII 收尾的原因。",
      },
    ],
    interview: [
      {
        q: "Perfetto 里发现某帧 120ms，怎么定位到具体的 native 函数？",
        a: "先在 slice 树里看这 120ms 的 self 分布和子切片，确认是计算、等锁还是等 IO；再看同一时间窗口的 thread_state 与 sched，判断线程是否被抢占或迁核。接着对该进程做 simpleperf 采样或 traced_perf，用符号表解析热点函数。如果栈不完整，先确认 so 里有符号并且编译时保留了帧指针。最后回到代码补更细的切片复测，形成闭环。",
      },
      {
        q: "为什么说 buffer 大小和 category 选择会改变结论？",
        a: "环形缓冲写满会覆盖最旧的数据，长 trace 可能丢掉开头或关键窗口；sched、freq 这类高频事件会挤占 track_event 的空间。category 过滤能降低开销和体积，但也可能过滤掉因果链上的关键事件，例如 binder 或 gfx。所以抓取配置必须固定并写进复现脚本，结论要同时标注设备、buffer、category 与抓取时长，否则两次数据不可比。",
      },
    ],
  },
  {
    id: "native-systrace",
    trackId: "android",
    module: "Native 工程化",
    title: "atrace 与 systrace：类别、同步段与异步段",
    subtitle: "systrace 工具退役了，atrace 的段与类别仍是 Android 上最轻的埋点。",
    difficulty: 3,
    minutes: 32,
    tags: ["atrace", "systrace", "ATrace_beginSection", "异步 cookie", "ftrace"],
    objectives: [
      "区分 atrace 类别与 ftrace 内核事件，说明哪些类别在用户 build 上需要 root",
      "正确使用同步段与异步段，用 cookie 配对跨线程区间并处理错配",
      "用区间并集衡量插桩覆盖率，判断一条 trace 是否覆盖了问题窗口",
    ],
    concepts: [
      {
        type: "p",
        text: "systrace 是旧工具链：catapult 的 systrace.py 负责采集，再生成一份 HTML 报告。Android 10 之后采集与查看都交给 Perfetto，HTML 报告不再维护；但 atrace 这套类别与 section API 没有消失，perfetto 命令行里的 gfx、view、sched 等类别名就是 atrace 的类别。团队脚本要迁到 .pftrace，埋点代码基本不用改。",
      },
      {
        type: "code",
        title: "设备上的 atrace",
        code: "# 抓 10 秒，ftrace 环形缓冲 8192 KB，只开四个类别\nadb shell atrace -t 10 -b 8192 gfx view sched freq\n\n# 列出设备实际支持的类别\nadb shell atrace --list_categories",
      },
      {
        type: "table",
        headers: ["类别", "来源", "能看到什么"],
        rows: [
          ["sched", "内核 ftrace", "线程切换、运行队列、被谁唤醒"],
          ["freq / idle", "内核 ftrace", "CPU 频率变化与空闲状态"],
          ["gfx / view", "系统 userspace", "渲染流水线、measure/layout/draw"],
          ["input / am / wm", "系统 userspace", "输入分发、Activity 与窗口管理"],
          ["binder_driver", "内核", "跨进程调用的收发与阻塞"],
        ],
      },
      {
        type: "p",
        text: "类别是位掩码，定义在 /system/etc/atrace/atrace.cfg 里。内核来源的类别（sched、freq、idle 等）在用户 build 上通常需要 root 才能打开，普通应用只能写自己的 tag（ATRACE_TAG_APP）。所以在非 root 设备上执行 atrace gfx 不一定有数据，先看输出里的错误，再怀疑埋点。",
      },
      {
        type: "code",
        title: "native 侧的同步段",
        code: "#include <android/trace.h>\n\nvoid renderFrame(int layerId) {\n    if (!ATrace_isEnabled()) {          // 没开追踪就不构造字符串\n        render(layerId);\n        return;\n    }\n    std::string label = \"layer:\" + std::to_string(layerId);\n    ATrace_beginSection(label.c_str());\n    render(layerId);\n    ATrace_endSection();\n}",
      },
      {
        type: "p",
        text: "同步段是线程私有的栈：begin 压栈、end 弹栈，所以必须严格 LIFO。endSection 不接收名字，运行时不会校验你关的是不是同一个逻辑段，错配不会报错，只会让嵌套深度和时长整体错位。异常路径、提前 return、循环里的 continue 都是常见的漏关点，用 RAII 守卫最稳。",
      },
      {
        type: "code",
        title: "用析构函数保证成对",
        code: "class TraceSection {\npublic:\n    explicit TraceSection(const char* name) { ATrace_beginSection(name); }\n    ~TraceSection() { ATrace_endSection(); }\n    TraceSection(const TraceSection&) = delete;\n    TraceSection& operator=(const TraceSection&) = delete;\n};\n\nvoid decode() {\n    TraceSection section(\"decode\");     // 提前 return 也会收尾\n    work();\n}",
      },
      {
        type: "h",
        text: "异步段：跨线程的区间",
      },
      {
        type: "p",
        text: "一个任务可能在工作线程开始、在回调线程结束，线程栈表达不了这种生命周期。ATrace_beginAsyncSection(name, cookie) 与 ATrace_endAsyncSection(name, cookie) 用 int32 cookie 配对，Perfetto 按 cookie 把区间画到异步轨道上。cookie 只要在「未结束的区间」里唯一即可，常用原子计数器生成；全局唯一不是必须的，但同一 cookie 在结束前不能再次 begin。",
      },
      {
        type: "p",
        text: "三个高频错误都和 cookie 有关。第一，复用未结束的 cookie，两个区间互相覆盖，时长看起来莫名其妙。第二，end 用错 cookie，区间永远悬空，trace 末尾留下一条到抓取结束的长条。第三，begin 与 end 的 name 不一致，解析时会被当成两个轨道，无法配对。异步段不受线程栈约束，但同一 cookie 的 end 仍然必须晚于 begin。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "并集才是被观测到的时间",
        text: "多个异步段可能重叠，把时长直接相加会重复计算。评估 trace 是否覆盖问题窗口，要把所有已完成区间排序后合并，算并集长度；只有并集接近窗口长度，才能说这段时间被观测到了。叠加求和得到的数字偏大，容易让人误以为覆盖充分。",
      },
      {
        type: "p",
        text: "trace 的可信度还取决于缓冲和事件密度。ftrace 环形缓冲写满会丢事件，时间线上表现为空洞；每帧上千个短段会让开销和体积一起上涨，甚至改变被测代码的时序。先确认类别、缓冲大小与覆盖率，再解释数据，顺序反了就会把丢事件当成「这段没执行」。",
      },
      {
        type: "p",
        text: "迁移到 Perfetto 之后，atrace 仍然是最轻的入口：命令行抓取、ui.perfetto.dev 查看；AOSP 的 atrace 还提供 --async_start、--async_dump、--async_stop，可以长时间后台采集再取快照，避免抓取动作本身阻塞被测进程。老的 systrace HTML 报告不再更新，脚本要改为保存 .pftrace。",
      },
    ],
    exercise: {
      title: "异步段配对与覆盖率",
      brief:
        "用纯 C++ 模拟 atrace 的两种段：同步 sec/endsec 维护线程栈与最大深度，异步 abegin/aend 用 cookie 配对；同时记录所有已完成的区间，最后像 trace 分析脚本那样算出并集覆盖时长。真实代码里这些分支就是 ATrace_beginSection、ATrace_beginAsyncSection 与它们的 end。",
      requirements: [
        "读取 q 条命令，格式为 时间戳 操作 参数；时间戳非递减，全部为整数",
        "sec 压栈并更新最大深度；endsec 弹栈后输出 sec 名字与 dur，空栈输出 endsec: unmatched 并计一次错误",
        "abegin 遇到已存在的 cookie 输出 cookie-in-use；aend 遇到未知 cookie 输出 unknown-cookie",
        "aend 的名字与登记的 name 不符时输出 name-mismatch 与登记名，保留该 cookie 不关闭",
        "结束时输出所有已完成区间的并集长度，以及 sync、async、open、errors 汇总；open 按 cookie 升序",
      ],
      starter: "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n#include <vector>\n\n// 骨架：区间合并与错误分支都留给你补全。\nstruct Section {\n    std::string name;\n    long long start = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    std::vector<Section> stack;\n    std::map<long long, Section> async;\n    std::vector<std::pair<long long, long long>> spans;\n    int errors = 0;\n    int sync_count = 0;\n    long long sync_total = 0;\n    int max_depth = 0;\n    int async_count = 0;\n    long long async_total = 0;\n    long long async_max = 0;\n\n    for (int i = 0; i < q; ++i) {\n        long long ts = 0;\n        std::string op;\n        std::cin >> ts >> op;\n        if (op == \"sec\") {\n            std::string name;\n            std::cin >> name;\n            // TODO: 压栈、更新最大深度、输出 sec 行\n        } else if (op == \"endsec\") {\n            // TODO: 空栈记错误；否则弹栈、累计时长、记录区间、输出\n        } else if (op == \"abegin\") {\n            std::string name;\n            long long cookie = 0;\n            std::cin >> name >> cookie;\n            // TODO: cookie 已被占用时报错，否则登记并输出\n        } else if (op == \"aend\") {\n            std::string name;\n            long long cookie = 0;\n            std::cin >> name >> cookie;\n            // TODO: 未知 cookie、名字不匹配、正常结束三种分支\n        }\n    }\n\n    // TODO: 排序并合并区间得到 coverage，再输出 sync / async / open / errors\n    long long coverage = 0;\n    std::cout << \"coverage: \" << coverage << \"\\n\";\n    std::cout << \"sync: count \" << sync_count << \", total \" << sync_total\n              << \", depth \" << max_depth << \"\\n\";\n    std::cout << \"async: count \" << async_count << \", total \" << async_total\n              << \", max \" << async_max << \"\\n\";\n    std::cout << \"open: \" << async.size() << \"\\n\";\n    std::cout << \"errors: \" << errors << \"\\n\";\n    return 0;\n}",
      solution: "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n#include <vector>\n\n// 用纯 C++ 模拟 atrace 的三种 section：同步 sec/endsec、异步 abegin/aend，\n// 并像 trace 分析脚本那样算出所有已完成区间的并集覆盖时长。\nstruct Section {\n    std::string name;\n    long long start = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n\n    std::vector<Section> stack;\n    std::map<long long, Section> async;\n    std::vector<std::pair<long long, long long>> spans;\n\n    int errors = 0;\n    int sync_count = 0;\n    long long sync_total = 0;\n    int max_depth = 0;\n    int async_count = 0;\n    long long async_total = 0;\n    long long async_max = 0;\n\n    for (int i = 0; i < q; ++i) {\n        long long ts = 0;\n        std::string op;\n        std::cin >> ts >> op;\n        if (op == \"sec\") {\n            std::string name;\n            std::cin >> name;\n            stack.push_back(Section{name, ts});\n            if (static_cast<int>(stack.size()) > max_depth) {\n                max_depth = static_cast<int>(stack.size());\n            }\n            std::cout << \"sec \" << name << \" @\" << ts << \"\\n\";\n        } else if (op == \"endsec\") {\n            if (stack.empty()) {\n                ++errors;\n                std::cout << \"endsec: unmatched\\n\";\n                continue;\n            }\n            const Section top = stack.back();\n            stack.pop_back();\n            const long long dur = ts - top.start;\n            ++sync_count;\n            sync_total += dur;\n            spans.push_back({top.start, ts});\n            std::cout << \"sec \" << top.name << \": dur \" << dur << \"\\n\";\n        } else if (op == \"abegin\") {\n            std::string name;\n            long long cookie = 0;\n            std::cin >> name >> cookie;\n            if (async.count(cookie) != 0) {\n                ++errors;\n                std::cout << \"abegin \" << name << \"#\" << cookie << \": cookie-in-use\\n\";\n                continue;\n            }\n            async[cookie] = Section{name, ts};\n            std::cout << \"abegin \" << name << \"#\" << cookie << \" @\" << ts << \"\\n\";\n        } else if (op == \"aend\") {\n            std::string name;\n            long long cookie = 0;\n            std::cin >> name >> cookie;\n            auto it = async.find(cookie);\n            if (it == async.end()) {\n                ++errors;\n                std::cout << \"aend \" << name << \"#\" << cookie << \": unknown-cookie\\n\";\n                continue;\n            }\n            if (it->second.name != name) {\n                ++errors;\n                std::cout << \"aend \" << name << \"#\" << cookie\n                          << \": name-mismatch \" << it->second.name << \"\\n\";\n                continue;\n            }\n            const long long start = it->second.start;\n            async.erase(it);\n            const long long dur = ts - start;\n            ++async_count;\n            async_total += dur;\n            if (dur > async_max) async_max = dur;\n            spans.push_back({start, ts});\n            std::cout << \"aend \" << name << \"#\" << cookie << \": dur \" << dur << \"\\n\";\n        }\n    }\n\n    std::sort(spans.begin(), spans.end());\n    long long coverage = 0;\n    long long cur_start = 0;\n    long long cur_end = 0;\n    bool open_span = false;\n    for (const auto& span : spans) {\n        if (!open_span) {\n            cur_start = span.first;\n            cur_end = span.second;\n            open_span = true;\n        } else if (span.first <= cur_end) {\n            if (span.second > cur_end) cur_end = span.second;\n        } else {\n            coverage += cur_end - cur_start;\n            cur_start = span.first;\n            cur_end = span.second;\n        }\n    }\n    if (open_span) coverage += cur_end - cur_start;\n\n    std::cout << \"coverage: \" << coverage << \"\\n\";\n    std::cout << \"sync: count \" << sync_count << \", total \" << sync_total\n              << \", depth \" << max_depth << \"\\n\";\n    std::cout << \"async: count \" << async_count << \", total \" << async_total\n              << \", max \" << async_max << \"\\n\";\n    std::cout << \"open: \" << async.size() << \"\\n\";\n    for (const auto& entry : async) {\n        std::cout << \"open \" << entry.second.name << \"#\" << entry.first\n                  << \" from \" << entry.second.start << \"\\n\";\n    }\n    std::cout << \"errors: \" << errors << \"\\n\";\n    return 0;\n}",
      hint: "同步段用 vector 当栈；异步段用 map<cookie, 名字加起点>；完成时把区间推进 vector，结束时按起点排序，遇到 next.start <= cur.end 就合并，否则结算上一段。macOS 与 Linux 的 map 都是有序的，open 列表天然按 cookie 升序。",
      success: "你现在能解释「区间悬空」和「覆盖率不足」是两类不同的问题。下一节换到基准测试：编译开关一旦和发布版不一致，所有数字都要重来。",
      tests: [
        {
          name: "嵌套同步段与最大深度",
          stdin:
            "6\n0 sec frame\n2 sec draw\n7 endsec\n9 sec upload\n12 endsec\n15 endsec\n",
          expected:
            "sec frame @0\nsec draw @2\nsec draw: dur 5\nsec upload @9\nsec upload: dur 3\nsec frame: dur 15\ncoverage: 15\nsync: count 3, total 23, depth 2\nasync: count 0, total 0, max 0\nopen: 0\nerrors: 0\n",
        },
        {
          name: "跨线程异步段配对",
          stdin:
            "5\n0 abegin decode 1\n4 abegin upload 2\n6 aend decode 1\n10 aend upload 2\n11 abegin decode 3\n",
          expected:
            "abegin decode#1 @0\nabegin upload#2 @4\naend decode#1: dur 6\naend upload#2: dur 6\nabegin decode#3 @11\ncoverage: 10\nsync: count 0, total 0, depth 0\nasync: count 2, total 12, max 6\nopen: 1\nopen decode#3 from 11\nerrors: 0\n",
        },
        {
          name: "cookie 冲突、未知 cookie 与名字不符",
          stdin:
            "5\n0 abegin a 7\n1 abegin b 7\n2 aend c 7\n3 aend b 8\n4 aend b 7\n",
          expected:
            "abegin a#7 @0\nabegin b#7: cookie-in-use\naend c#7: name-mismatch a\naend b#8: unknown-cookie\naend b#7: name-mismatch a\ncoverage: 0\nsync: count 0, total 0, depth 0\nasync: count 0, total 0, max 0\nopen: 1\nopen a#7 from 0\nerrors: 4\n",
        },
        {
          name: "综合：同步与异步混合的覆盖率",
          stdin:
            "10\n0 sec gfx\n1 abegin raster 10\n4 abegin upload 11\n8 endsec\n9 aend raster 10\n12 aend upload 11\n15 abegin raster 12\n20 endsec\n25 aend raster 12\n",
          expected:
            "sec gfx @0\nabegin raster#10 @1\nabegin upload#11 @4\nsec gfx: dur 8\naend raster#10: dur 8\naend upload#11: dur 8\nabegin raster#12 @15\nendsec: unmatched\naend raster#12: dur 10\ncoverage: 22\nsync: count 1, total 8, depth 1\nasync: count 3, total 26, max 10\nopen: 0\nerrors: 1\n",
        },
        {
          name: "综合：cookie 复用与错配恢复",
          stdin:
            "9\n0 sec a\n2 abegin x 5\n3 sec b\n6 endsec\n7 aend x 5\n9 endsec\n10 abegin x 5\n14 aend y 5\n15 aend x 5\n",
          expected:
            "sec a @0\nabegin x#5 @2\nsec b @3\nsec b: dur 3\naend x#5: dur 5\nsec a: dur 9\nabegin x#5 @10\naend y#5: name-mismatch x\naend x#5: dur 5\ncoverage: 14\nsync: count 2, total 12, depth 2\nasync: count 2, total 10, max 5\nopen: 0\nerrors: 1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么异步段需要 cookie",
      },
      {
        type: "p",
        text: "因为线程栈只能表达「当前线程正在做什么」，无法表达一个跨线程、跨回调的生命周期。cookie 是逻辑关联键：begin 登记，end 凭同一个键关闭，与执行线程无关。真实的 Perfetto 里对应概念更丰富，有进程级 track、异步 track 与 flow 箭头，但 atrace 只暴露 cookie，所以设计上必须保证同一时刻同一 cookie 只对应一个未完成区间。",
      },
      {
        type: "p",
        text: "cookie 不能用线程 id，也不能用时间戳。线程 id 会在同一线程并行处理多个任务时冲突，时间戳在快速连发时可能重复，而且强制全局唯一会浪费开销。稳妥做法是每个任务分配一个自增 id，或者用对象地址的低位，并在销毁前确保 end 已经调用。忘了 end 的异步段在 trace 里会一直挂到抓取结束，比漏关同步段更难发现。",
      },
    ],
    quiz: [
      {
        q: "atrace 的 -b 参数控制什么？",
        options: [
          "后台运行的进程数",
          "ftrace 环形缓冲的大小，单位 KB",
          "只抓 binder 类别",
          "抓取的时长，单位秒",
        ],
        answer: 1,
        explanation:
          "-b 设置 ftrace 环形缓冲大小，缓冲太小会丢事件、时间线出现空洞；抓取时长由 -t 控制。",
      },
      {
        q: "两个异步段使用了相同 cookie，且时间上重叠，最可能发生什么？",
        options: [
          "自动合并成一个区间",
          "同一轨道上区间重叠，无法区分是哪一次任务",
          "进程直接崩溃",
          "解析器自动分配新 cookie",
        ],
        answer: 1,
        explanation:
          "cookie 是配对键，重复使用会让两个区间共享身份，轨道上重叠且时长错乱；同一 cookie 结束前不能再次 begin。",
      },
    ],
    interview: [
      {
        q: "线上怎么用 atrace，才能既拿到信息又不明显影响性能？",
        a: "只在可疑路径放少量 section，并用 ATrace_isEnabled 提前短路字符串构造，避免没开追踪时也付出格式化成本。跨线程任务用异步段和 cookie 覆盖，避免在热循环里逐帧埋点。抓取时限制类别与缓冲，采用采样式开关（例如特定调试开关或小比例用户）而不是默认全量。最后对比开启前后的帧时间与掉帧率，确认埋点本身没有改变结论。",
      },
      {
        q: "为什么 systrace 里的时间和 simpleperf 的结果经常对不上？",
        a: "口径不同。ftrace 的 timestamp 来自内核时钟，slice 是墙钟区间，包含被调度出去、等锁和等 IO 的时间；simpleperf 统计的是 on-CPU 周期，只在实际执行时累积。线程被抢占的时间会计入 slice 但不计入 CPU 时间，所以两者本来就不该相等。对齐时要用同一时间窗口的 sched 事件，并明确你要回答的是「等了多久」还是「算了多久」。",
      },
    ],
  },
  {
    id: "native-bench-flags",
    trackId: "android",
    module: "Native 工程化",
    title: "基准测试的编译开关：-O、NDEBUG 与 fast-math",
    subtitle: "同一段代码换个优化级别就能快一倍；基准首先要测的是发布版本。",
    difficulty: 3,
    minutes: 33,
    tags: ["benchmark", "-O2", "NDEBUG", "fast-math", "方差"],
    objectives: [
      "说清 -O 级别、NDEBUG、fast-math 对被测代码的真实影响",
      "用预热、重复与分位数描述结果，而不是拿单次均值下结论",
      "结合编译开关与离散程度，判定一份基准报告是否可信",
    ],
    concepts: [
      {
        type: "p",
        text: "基准测试的第一个陷阱不是代码，而是编译开关。Debug 构建通常带 -O0 -g，Release 是 -O2 或 -Os 加 -DNDEBUG；同一份源码在这两组开关下差三到十倍很常见。拿 Debug 的数字做优化决策，方向大概率是错的；更糟的是拿 Debug 下「优化有效」的结论去发布，线上毫无收益。",
      },
      {
        type: "table",
        headers: ["开关", "作用", "对基准的影响"],
        rows: [
          ["-O0 / -O1", "几乎不内联、不向量化", "慢且不代表发布，只能用于调试"],
          ["-O2", "NDK Release 的常用级别", "适合作为对比基线"],
          ["-O3", "更激进的向量化与展开", "可能更快，也可能因体积增大而变慢"],
          ["-Os / -Oz", "面向体积优化", "Android 常见，必须以它为准"],
          ["-DNDEBUG", "关闭 assert", "被测工作变少，结果偏乐观"],
          ["-ffast-math", "放宽浮点语义", "允许重排与融合，数值结果改变"],
          ["-g", "只加调试信息", "不改变代码生成，但常与 -O0 成对出现"],
          ["-flto", "跨编译单元优化", "与发布不一致时比较没有意义"],
        ],
      },
      {
        type: "h",
        text: "最后一个 -O 生效",
      },
      {
        type: "p",
        text: "clang 与 gcc 都按命令行顺序处理 -O，排在最后的那个生效，所以 CMake 里 target 的 flag 顺序会直接改变结果。NDK 的工具链还会追加自己的参数，你以为写了 -O2，实际命令行可能是 -O0 在后面。核对方法很简单：用 -### 让编译器打印真实子进程，或者导出 compile_commands.json 逐条检查。",
      },
      {
        type: "code",
        title: "核对真实编译命令",
        code: "# 让 clang 打印它真正执行的子进程与参数\nclang++ -std=c++20 -O2 -### bench.cpp -o bench 2>&1 | tail -3\n\n# CMake 工程导出编译数据库，逐条核对 flag\ncmake -S . -B build -DCMAKE_EXPORT_COMPILE_COMMANDS=ON",
      },
      {
        type: "p",
        text: "NDEBUG 的影响常被低估。assert 里如果有副作用，例如读取配置、校验数据、构造日志字符串，关掉之后被测路径的指令数会直接减少；反过来，assert 也可能阻止某些优化，关掉后代码布局全变。基准报告必须写明是否定义 NDEBUG，并且与发布包的设置一致，否则数字之间不可比。",
      },
      {
        type: "p",
        text: "-ffast-math 不是一个开关，而是一组：允许重排、忽略 NaN 与 Inf、允许把乘加融合成 fma、不保证符号零。它能让数值内核明显变快，但结果与严格 IEEE 不同。数值算法、量化推理、需要逐位对齐的测试一旦开启，就只能和同样开启的版本比较，而且不能拿它证明精度没有回退。",
      },
      {
        type: "h",
        text: "测量方法比开关更容易出错",
      },
      {
        type: "p",
        text: "单次计时几乎总是噪声：第一次运行要加载页面、预热缓存与分支预测器，CPU 频率还没升上去。正确做法是先预热若干次进入稳态，再重复足够多轮，报告最小值、中位数、p95 与离散程度。移动端还要面对大小核迁移和热降频，同一段代码在两次运行间差 20% 并不罕见。",
      },
      {
        type: "code",
        title: "防止结果被优化掉",
        code: "template <class T>\ninline void doNotOptimize(const T& value) {\n    asm volatile(\"\" : : \"r,m\"(value) : \"memory\");\n}\n\nuint64_t sink = 0;\nfor (int i = 0; i < iterations; ++i) {\n    const uint64_t r = kernel(data);\n    doNotOptimize(r);                   // 结果必须被\"使用\"\n    sink ^= r;\n}\ndoNotOptimize(sink);",
      },
      {
        type: "code",
        title: "steady_clock 计时，不受系统对时影响",
        code: "using Clock = std::chrono::steady_clock;\n\nconst auto start = Clock::now();\nfor (int i = 0; i < iterations; ++i) doNotOptimize(kernel(data));\nconst auto elapsed = std::chrono::duration_cast<std::chrono::nanoseconds>(\n    Clock::now() - start).count();\nconst double perCall = static_cast<double>(elapsed) / iterations;",
      },
      {
        type: "p",
        text: "频率与调度同样会改写结论。手机默认会降频，会把线程迁到小核；基准应固定 CPU（taskset 或 sched_setaffinity）、关闭省电模式、保持温度稳定，并尽量在同一台设备、相近电量下重复。跨设备只比较相对值，绝对值没有意义。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "方差大于收益时，结论无效",
        text: "如果 cv 已经到 20% 以上，那么 5% 的提升完全可能是噪声。先降噪：预热、固定核、增加迭代、减少后台干扰；再看差异是否稳定超过噪声区间。基准报告里同时给出样本数、离散程度与编译开关，比只给一个「快了 8%」有用得多。",
      },
      {
        type: "p",
        text: "基准与分析工具是分工关系：基准回答「有没有变快、是否稳定」，Perfetto 与 simpleperf 回答「为什么」。实践中用基准做回归门禁（固定设备、固定开关、多轮中位数、阈值留噪声余量），用 profiler 找下一个优化点。两者都使用发布开关，结论才能落地到线上。",
      },
    ],
    exercise: {
      title: "生成一份基准报告",
      brief:
        "给定一串编译开关和一组纳秒样本，生成一份可复核的基准报告：解析开关得到最终的优化级别与语义选项，按预热数量裁剪样本，算出最小值、最大值、中位数、均值、p95 与离散系数，最后按「构建是否有效、样本是否稳定」给出判定。所有统计都用整数运算，结果确定可复现。",
      requirements: [
        "第一行读 n 与 warmup，第二行读开关个数，随后读开关 token，最后读 n 个样本（纳秒）",
        "最后一个 O0、O1、O2、O3、Os 生效；识别 NDEBUG、fno-omit-frame-pointer、ffast-math、flto、g，其余计入未知开关数",
        "丢弃前 warmup 个样本；mean 为四舍五入整数，median 在偶数个样本时取中间两个的整数平均，p95 用最近秩法，索引为 ceil(95*m/100)-1",
        "标准差用整数平方根向下取整，cv 为 stddev*1000/mean；m 为 0 时输出全零统计与 invalid / no-samples",
        "判定顺序：opt 为 O0 或 O1 判 invalid / opt-too-low，fast-math 判 invalid / fast-math，cv 大于 50 判 unstable，大于 20 判 noisy，否则 stable",
      ],
      starter: "#include <algorithm>\n#include <iostream>\n#include <string>\n#include <vector>\n\n// 骨架：flag 解析已经给出，统计与判定留给你补全。\nlong long isqrt(long long value) {\n    if (value <= 0) return 0;\n    long long lo = 1;\n    long long hi = value < 3037000499LL ? value : 3037000499LL;\n    long long ans = 0;\n    while (lo <= hi) {\n        const long long mid = lo + (hi - lo) / 2;\n        if (mid <= value / mid) {\n            ans = mid;\n            lo = mid + 1;\n        } else {\n            hi = mid - 1;\n        }\n    }\n    return ans;\n}\n\nint main() {\n    long long n = 0;\n    long long warmup = 0;\n    if (!(std::cin >> n >> warmup)) return 0;\n    if (n < 0) n = 0;\n    if (warmup < 0) warmup = 0;\n\n    int flag_count = 0;\n    std::cin >> flag_count;\n    if (flag_count < 0) flag_count = 0;\n\n    std::string opt = \"O0\";\n    bool asserts_off = false;\n    bool frame_pointer = false;\n    bool fast_math = false;\n    bool lto = false;\n    bool debug = false;\n    int unknown = 0;\n\n    for (int i = 0; i < flag_count; ++i) {\n        std::string token;\n        std::cin >> token;\n        if (token == \"NDEBUG\") {\n            asserts_off = true;\n        } else if (token == \"fno-omit-frame-pointer\") {\n            frame_pointer = true;\n        } else if (token == \"ffast-math\") {\n            fast_math = true;\n        } else if (token == \"flto\") {\n            lto = true;\n        } else if (token == \"g\") {\n            debug = true;\n        } else if (token.size() == 2 && token[0] == 'O' &&\n                   (token[1] == '0' || token[1] == '1' || token[1] == '2' ||\n                    token[1] == '3' || token[1] == 's')) {\n            opt = token;\n        } else {\n            ++unknown;\n        }\n    }\n\n    std::vector<long long> samples;\n    samples.reserve(static_cast<std::size_t>(n));\n    for (long long i = 0; i < n; ++i) {\n        long long value = 0;\n        std::cin >> value;\n        samples.push_back(value);\n    }\n\n    const long long skipped = std::min(warmup, n);\n    std::vector<long long> measured(samples.begin() + skipped, samples.end());\n    const long long m = static_cast<long long>(measured.size());\n\n    std::cout << \"opt: \" << opt << \"\\n\";\n    std::cout << \"asserts: \" << (asserts_off ? \"off\" : \"on\") << \"\\n\";\n    std::cout << \"frame-pointer: \" << (frame_pointer ? \"kept\" : \"omitted\") << \"\\n\";\n    std::cout << \"fp: \" << (fast_math ? \"fast\" : \"strict\") << \"\\n\";\n    std::cout << \"lto: \" << (lto ? \"on\" : \"off\") << \"\\n\";\n    std::cout << \"debug: \" << (debug ? \"on\" : \"off\") << \"\\n\";\n    std::cout << \"unknown-flags: \" << unknown << \"\\n\";\n    std::cout << \"samples: \" << m << \" measured, \" << skipped << \" skipped\\n\";\n\n    // TODO: m 为 0 时直接输出全零统计与 invalid / no-samples\n    // TODO: 计算 min、max、mean（四舍五入）、median（偶数取中间两个的整数平均）\n    // TODO: 用最近秩法求 p95：索引为 ceil(95 * m / 100) - 1\n    // TODO: 用整数平方根求标准差，cv = stddev * 1000 / mean\n    // TODO: 按 opt、fast-math、cv 的顺序给出 verdict 与 reason\n\n    long long lo = 0;\n    long long hi = 0;\n    long long median = 0;\n    long long mean = 0;\n    long long p95 = 0;\n    long long cv = 0;\n    std::string verdict = \"invalid\";\n    std::string reason = \"no-samples\";\n\n    std::cout << \"min: \" << lo << \"\\n\";\n    std::cout << \"max: \" << hi << \"\\n\";\n    std::cout << \"median: \" << median << \"\\n\";\n    std::cout << \"mean: \" << mean << \"\\n\";\n    std::cout << \"p95: \" << p95 << \"\\n\";\n    std::cout << \"cv: \" << cv << \" permille\\n\";\n    std::cout << \"verdict: \" << verdict << \"\\n\";\n    std::cout << \"reason: \" << reason << \"\\n\";\n    return 0;\n}",
      solution: "#include <algorithm>\n#include <iostream>\n#include <string>\n#include <vector>\n\n// 整数平方根：用除法比较，避免 mid * mid 在 long long 上溢出。\nlong long isqrt(long long value) {\n    if (value <= 0) return 0;\n    long long lo = 1;\n    long long hi = value < 3037000499LL ? value : 3037000499LL;\n    long long ans = 0;\n    while (lo <= hi) {\n        const long long mid = lo + (hi - lo) / 2;\n        if (mid <= value / mid) {\n            ans = mid;\n            lo = mid + 1;\n        } else {\n            hi = mid - 1;\n        }\n    }\n    return ans;\n}\n\nint main() {\n    long long n = 0;\n    long long warmup = 0;\n    if (!(std::cin >> n >> warmup)) return 0;\n    if (n < 0) n = 0;\n    if (warmup < 0) warmup = 0;\n\n    int flag_count = 0;\n    std::cin >> flag_count;\n    if (flag_count < 0) flag_count = 0;\n\n    std::string opt = \"O0\";\n    bool asserts_off = false;\n    bool frame_pointer = false;\n    bool fast_math = false;\n    bool lto = false;\n    bool debug = false;\n    int unknown = 0;\n\n    for (int i = 0; i < flag_count; ++i) {\n        std::string token;\n        std::cin >> token;\n        if (token == \"NDEBUG\") {\n            asserts_off = true;\n        } else if (token == \"fno-omit-frame-pointer\") {\n            frame_pointer = true;\n        } else if (token == \"ffast-math\") {\n            fast_math = true;\n        } else if (token == \"flto\") {\n            lto = true;\n        } else if (token == \"g\") {\n            debug = true;\n        } else if (token.size() == 2 && token[0] == 'O' &&\n                   (token[1] == '0' || token[1] == '1' || token[1] == '2' ||\n                    token[1] == '3' || token[1] == 's')) {\n            opt = token;\n        } else {\n            ++unknown;\n        }\n    }\n\n    std::vector<long long> samples;\n    samples.reserve(static_cast<std::size_t>(n));\n    for (long long i = 0; i < n; ++i) {\n        long long value = 0;\n        std::cin >> value;\n        samples.push_back(value);\n    }\n\n    const long long skipped = std::min(warmup, n);\n    std::vector<long long> measured(samples.begin() + skipped, samples.end());\n    const long long m = static_cast<long long>(measured.size());\n\n    std::cout << \"opt: \" << opt << \"\\n\";\n    std::cout << \"asserts: \" << (asserts_off ? \"off\" : \"on\") << \"\\n\";\n    std::cout << \"frame-pointer: \" << (frame_pointer ? \"kept\" : \"omitted\") << \"\\n\";\n    std::cout << \"fp: \" << (fast_math ? \"fast\" : \"strict\") << \"\\n\";\n    std::cout << \"lto: \" << (lto ? \"on\" : \"off\") << \"\\n\";\n    std::cout << \"debug: \" << (debug ? \"on\" : \"off\") << \"\\n\";\n    std::cout << \"unknown-flags: \" << unknown << \"\\n\";\n    std::cout << \"samples: \" << m << \" measured, \" << skipped << \" skipped\\n\";\n\n    if (m == 0) {\n        std::cout << \"min: 0\\nmax: 0\\nmedian: 0\\nmean: 0\\np95: 0\\ncv: 0 permille\\n\";\n        std::cout << \"verdict: invalid\\nreason: no-samples\\n\";\n        return 0;\n    }\n\n    long long sum = 0;\n    long long lo = measured[0];\n    long long hi = measured[0];\n    for (long long value : measured) {\n        sum += value;\n        if (value < lo) lo = value;\n        if (value > hi) hi = value;\n    }\n    const long long mean = (sum + m / 2) / m;\n\n    std::vector<long long> sorted = measured;\n    std::sort(sorted.begin(), sorted.end());\n    long long median = 0;\n    if (m % 2 == 1) {\n        median = sorted[static_cast<std::size_t>(m / 2)];\n    } else {\n        median = (sorted[static_cast<std::size_t>(m / 2 - 1)] +\n                  sorted[static_cast<std::size_t>(m / 2)]) / 2;\n    }\n\n    long long p95_index = (95 * m + 99) / 100 - 1;\n    if (p95_index < 0) p95_index = 0;\n    if (p95_index > m - 1) p95_index = m - 1;\n    const long long p95 = sorted[static_cast<std::size_t>(p95_index)];\n\n    long long squared = 0;\n    for (long long value : measured) {\n        const long long diff = value - mean;\n        squared += diff * diff;\n    }\n    const long long stddev = isqrt(squared / m);\n    const long long cv = mean > 0 ? stddev * 1000 / mean : 0;\n\n    std::string verdict = \"stable\";\n    std::string reason = \"ok\";\n    if (opt == \"O0\" || opt == \"O1\") {\n        verdict = \"invalid\";\n        reason = \"opt-too-low\";\n    } else if (fast_math) {\n        verdict = \"invalid\";\n        reason = \"fast-math\";\n    } else if (cv > 50) {\n        verdict = \"unstable\";\n        reason = \"high-variance\";\n    } else if (cv > 20) {\n        verdict = \"noisy\";\n        reason = \"noise\";\n    }\n\n    std::cout << \"min: \" << lo << \"\\n\";\n    std::cout << \"max: \" << hi << \"\\n\";\n    std::cout << \"median: \" << median << \"\\n\";\n    std::cout << \"mean: \" << mean << \"\\n\";\n    std::cout << \"p95: \" << p95 << \"\\n\";\n    std::cout << \"cv: \" << cv << \" permille\\n\";\n    std::cout << \"verdict: \" << verdict << \"\\n\";\n    std::cout << \"reason: \" << reason << \"\\n\";\n    return 0;\n}",
      hint: "读完 flag 再读样本，用 min(warmup, n) 裁剪。四舍五入的均值写成 (sum + m / 2) / m；p95 索引是 (95 * m + 99) / 100 - 1，并夹到 [0, m-1]。标准差先求平方和再除以 m，整数平方根用 mid <= value / mid 做比较，避免溢出。",
      success: "你现在会把「快了多少」拆成编译开关、样本分布与判定三部分。下一组课程把这些数字放回真实工程：内存、线程与量化内核。",
      tests: [
        {
          name: "稳定样本与基础统计",
          stdin: "8 2\n2 O2 g\n1200 1100 1000 1000 1020 1010 990 1000\n",
          expected:
            "opt: O2\nasserts: on\nframe-pointer: omitted\nfp: strict\nlto: off\ndebug: on\nunknown-flags: 0\nsamples: 6 measured, 2 skipped\nmin: 990\nmax: 1020\nmedian: 1000\nmean: 1003\np95: 1020\ncv: 8 permille\nverdict: stable\nreason: ok\n",
        },
        {
          name: "fast-math 让结论失效",
          stdin: "5 0\n3 O2 ffast-math NDEBUG\n100 100 100 100 100\n",
          expected:
            "opt: O2\nasserts: off\nframe-pointer: omitted\nfp: fast\nlto: off\ndebug: off\nunknown-flags: 0\nsamples: 5 measured, 0 skipped\nmin: 100\nmax: 100\nmedian: 100\nmean: 100\np95: 100\ncv: 0 permille\nverdict: invalid\nreason: fast-math\n",
        },
        {
          name: "O0 构建不可用于基准",
          stdin: "4 0\n2 g O0\n50 60 55 52\n",
          expected:
            "opt: O0\nasserts: on\nframe-pointer: omitted\nfp: strict\nlto: off\ndebug: on\nunknown-flags: 0\nsamples: 4 measured, 0 skipped\nmin: 50\nmax: 60\nmedian: 53\nmean: 54\np95: 60\ncv: 55 permille\nverdict: invalid\nreason: opt-too-low\n",
        },
        {
          name: "综合：预热裁剪、最后 -O 生效与高方差",
          stdin:
            "8 3\n5 O3 g O2 flto fno-omit-frame-pointer\n900 2000 850 1000 1300 1000 1400 1600\n",
          expected:
            "opt: O2\nasserts: on\nframe-pointer: kept\nfp: strict\nlto: on\ndebug: on\nunknown-flags: 0\nsamples: 5 measured, 3 skipped\nmin: 1000\nmax: 1600\nmedian: 1300\nmean: 1260\np95: 1600\ncv: 184 permille\nverdict: unstable\nreason: high-variance\n",
        },
        {
          name: "综合：NDEBUG、未知开关与噪声区间",
          stdin:
            "6 1\n7 O2 NDEBUG fno-omit-frame-pointer flto g O3 fno-vectorize\n500 1000 1040 980 1020 1100\n",
          expected:
            "opt: O3\nasserts: off\nframe-pointer: kept\nfp: strict\nlto: on\ndebug: on\nunknown-flags: 1\nsamples: 5 measured, 1 skipped\nmin: 980\nmax: 1100\nmedian: 1020\nmean: 1028\np95: 1100\ncv: 39 permille\nverdict: noisy\nreason: noise\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：微基准和真实负载差在哪",
      },
      {
        type: "p",
        text: "微基准通常把数据放在缓存里、分支高度可预测、没有锁竞争，测的是理想上限；真实负载有内存压力、调度抖动、热降频，还有与渲染、网络、GC 交织的等待。微基准适合做 A/B 相对比较，确认某个实现是否更快；不适合把绝对值外推成线上帧率。要评估端到端收益，还得在真机上用 Macrobenchmark 或线上指标验证。",
      },
      {
        type: "p",
        text: "回归门禁的经验是：固定设备与系统版本、固定编译开关、多轮取中位数、阈值留出噪声余量，并在 CI 里保存原始样本。只留一个平均数，出了问题无法判断是代码回退还是机器抖动。阈值太紧会频繁误报，太松则抓不到真实回退，通常结合历史方差设定。",
      },
    ],
    quiz: [
      {
        q: "命令行先给 -O2，后面又写了 -O0，最终生效的是哪个？",
        options: ["-O2", "-O0", "两者取平均", "编译报错"],
        answer: 1,
        explanation:
          "clang 与 gcc 都按出现顺序处理优化级别，最后一个生效；这也是必须核对最终命令行而不是只看出厂配置的原因。",
      },
      {
        q: "开启 -ffast-math 后，最需要警惕的是什么？",
        options: [
          "编译时间变长",
          "浮点结果可能与严格 IEEE 不同",
          "无法再使用任何 SIMD 指令",
          "程序无法被调试",
        ],
        answer: 1,
        explanation:
          "它允许重排、融合与忽略 NaN/Inf，数值结果会变；数值与推理类基准只能与同样开启的版本比较，也不能用它证明精度没有回退。",
      },
    ],
    interview: [
      {
        q: "如何保证 native 微基准反映发布版本的性能？",
        a: "用与发布一致的 NDK 与 CMake 配置：相同的优化级别、NDEBUG、LTO 设置、STL 链接方式，并核对最终编译命令行而不是只看脚本。测量上先预热进入稳态，多轮运行后报告最小值、中位数与 cv，固定 CPU 与温度，防止死代码消除。把设备、系统版本、开关和样本原始值一起存档，别人才能复现。",
      },
      {
        q: "基准的方差很大，你会怎么排查？",
        a: "先确认是否跨核迁移或热降频，用 Perfetto 看 sched 与 freq，把线程绑到大核并保持温度；再检查后台任务、GC、I/O 与日志。方法上增加预热与轮次，用中位数和 p95 代替均值，缩短单次测量区间。若方差仍然大，说明噪声源还没找到，此时任何百分比结论都不可信。",
      },
    ],
  },
];
