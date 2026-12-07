// Native Lab · 系统级推理优化 J 卷：内存池、线程亲和与运行时派发
// 三课均归入 curriculum.js 的 inference-systems（系统级推理优化）。
// 纯 C++20、stdin/stdout、确定性输入，无第三方依赖，示例统一使用普通双引号。

export const INFERENCE_LAB_PLUS2_J_LESSONS = [
  {
    id: "memory-pool",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "S01 / 内存池",
    title: "内存池：空闲链表、切分与合并",
    subtitle: "推理的每次请求都要分配，但热路径上不该出现 malloc。",
    difficulty: 3,
    minutes: 32,
    tags: ["memory-pool", "free-list", "coalescing", "fragmentation"],
    objectives: [
      "用按地址有序的块表实现首次适配、切分与相邻合并",
      "按 8 字节对齐把请求字节数换算成块大小，并区分内部与外部碎片",
      "用 used、blocks、largest 三个指标判断池的剩余容量与泄漏",
    ],
    concepts: [
      {
        type: "p",
        text: "推理服务的内存分配是可预测的：同一个模型、同一批形状，每个请求要的中间张量几乎一样大。如果每帧都走一次 malloc 与 free，就要付元数据、锁竞争、size class 查找和碎片化的钱。内存池的做法是开局向系统要一大块，之后所有分配都在池内完成，把一次系统级分配换成一次块表扫描。",
      },
      {
        type: "p",
        text: "池的核心数据结构是一张按地址排序的块表：每块记录起点 offset、长度 size 和是否在用 used。空闲块也可以串成链表，但按地址有序的数组有一个直接的好处：释放时左右邻居就在相邻下标，判断能否合并是 O(1) 的，不需要额外查找。块表本身在池外管理，通常是一个小 vector，扩容成本可以忽略。",
      },
      {
        type: "code",
        title: "块表与首次适配",
        code: "struct Block {\n    int offset;   // 相对池起点的字节偏移\n    int size;     // 块长度，8 的倍数\n    bool used;    // 是否已分配\n};\n\nint firstFit(const std::vector<Block>& blocks, int need) {\n    for (int i = 0; i < static_cast<int>(blocks.size()); ++i) {\n        if (!blocks[i].used && blocks[i].size >= need) return i;\n    }\n    return -1;\n}",
      },
      { type: "h", text: "对齐：1 字节的请求也要占 8 字节" },
      {
        type: "p",
        text: "池内的地址必须满足基本对齐，否则 double、指针、SIMD 载入都可能未对齐甚至跨缓存行。这里约定 8 字节对齐，请求字节数向上取整：need = (bytes + 7) / 8 * 8。请求 1 字节，实际占 8 字节；多出来的 7 字节谁也用不上，这叫内部碎片。它不会因为释放而消失，只能靠更细的 size class 或按类型分池来缓解。",
      },
      {
        type: "p",
        text: "首次适配命中一个比 need 大的空闲块时，要把它切开：低地址的一段标为 used，剩下的部分作为新的空闲块插到后面。切分让池能容纳更多小请求，但块数变多、每次分配要扫描更长的表；如果剩余不足一个对齐单位，就整块给出，内部浪费一点但省下一个块头。切与不切的取舍，取决于请求大小分布，而不是固定规则。",
      },
      {
        type: "code",
        title: "切分与合并",
        code: "// 切分：块比请求大时，把剩余部分留在空闲表里\nif (blocks[index].size > need) {\n    const int rest = blocks[index].size - need;\n    blocks[index].size = need;\n    blocks.insert(blocks.begin() + index + 1,\n                  Block{offset + need, rest, false});\n}\nblocks[index].used = true;\n\n// 合并：先并后继，再并前驱，块表始终按地址有序\nif (index + 1 < static_cast<int>(blocks.size()) && !blocks[index + 1].used) {\n    blocks[index].size += blocks[index + 1].size;\n    blocks.erase(blocks.begin() + index + 1);\n}\nif (index > 0 && !blocks[index - 1].used) {\n    blocks[index - 1].size += blocks[index].size;\n    blocks.erase(blocks.begin() + index);\n}",
      },
      {
        type: "p",
        text: "释放比分配更容易写错。找到起点等于 offset 的在用块后，要把它标为空闲，再与后继、前驱依次合并。只合并一侧会留下两个相邻空闲块：统计最大空闲块时它们被当成两块，一个大请求就会在本该成功的池里失败，而且这种 bug 往往要等到压力测试才暴露。合并完成后，块表必须仍然按地址有序，这是后续分配与统计的前提。",
      },
      {
        type: "table",
        headers: ["方案", "分配成本", "复用方式", "主要风险"],
        rows: [
          ["系统 malloc / free", "元数据加锁与查找，几十到几百纳秒", "任意大小、任意顺序", "碎片、锁竞争、延迟抖动"],
          ["内存池（空闲块表）", "一次受限扫描，通常几十纳秒", "按块复用，可合并", "碎片、实现复杂、越界会破坏块头"],
          ["Arena（线性分配）", "几条指令，指针加法", "只能整体回滚，不能单块复用", "峰值内存偏高，生命周期必须一致"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "池不检查你的指针",
        text: "池只认 offset，不认指针来源。释放一个不属于池的地址、重复释放同一块，或者写越界踩坏下一块的块头，池都可能很久之后才以「分配失败」或「块重叠」的形式暴露。调试版可以在块头写 magic 与 owner，发布版接受这点风险，用 ASan 与断言兜底。",
      },
      {
        type: "p",
        text: "线程安全是分水岭。所有线程共享一个池就要加锁，锁的代价可能抵消池的收益；更常见的是每线程一个池（thread-local），或者按 NUMA 节点分片。跨线程释放会打破「谁分配谁释放」的假设，需要 owner 字段或延迟回收队列；推理 runtime 通常让一个 executor 独占一个池，从结构上避开这个问题。",
      },
      {
        type: "p",
        text: "池的三个常用指标：在用字节 used、空闲块数 blocks、最大空闲块 largest。判断池还够不够，不能只看空闲总量：碎片化时总量充足但最大块不够，下一个大请求照样失败。监控 used 曲线还能发现泄漏——池不会因为忘记 free 而报错，只会慢慢耗尽，直到某次推理突然分配失败。",
      },
      {
        type: "p",
        text: "在推理 runtime 里，池通常按生命周期分层：权重池在加载时一次分配、只读；激活池按并发峰值预留，请求之间复用；KV 池按最大序列长度预留，用分页块管理；临时池给单个算子做 scratch，栈式分配、算子结束回退。分层依据是生命周期而不是大小，同层内再按 size class 切分，才能同时控制碎片与查找成本。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么有序比按大小分桶更常见" },
      {
        type: "p",
        text: "小池子用有序数组足够：块数通常在几十到几百，线性扫描比维护一棵树更便宜，CPU 预取也友好。大池子会按大小分桶（segregated fit）：每个桶一条链表，分配时先查对应桶，再查更大的桶，查找近似 O(1)；代价是合并时要按地址定位邻居，通常还要一棵按地址索引的树或一张位图。buddy 分配器是另一条路：块大小固定为 2 的幂，释放时用异或直接算出伙伴地址，合并是 O(1)，但内部碎片最高可达 50%，适合页级或固定大小的分配。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "泄漏在池里是静默的",
        text: "忘记 free 不会崩溃，也不会报错，只会让 used 单调上升，直到某个请求 alloc fail。生产上要把 used、largest、失败次数做成指标，并在请求结束时对整个激活池 reset。reset 一次把块表恢复成一整块空闲，比逐个 free 更可靠，前提是这一层的生命周期真的结束了；权重池与 KV 池不能这样整体重置。",
      },
    ],
    quiz: [
      {
        q: "池的空闲块按地址为 [0,8) 与 [16,32)，请求 24 字节为什么会失败？",
        options: [
          "空闲总量只有 24 字节，不够 24",
          "空闲块不连续，最大空闲块只有 16 字节",
          "首次适配必须从 0 开始，遇到 8 字节的块就停止",
          "两个空闲块会被合并成 8 字节",
        ],
        answer: 1,
        explanation:
          "池只能在单个连续块内分配。两块加起来是 24 字节，但没有一块能单独放下 24 字节，这就是外部碎片；总量够而最大块不够时，失败与池的大小无关。",
      },
      {
        q: "请求 5 字节，按 8 字节对齐后实际占 8 字节，多出来的 3 字节属于什么？",
        options: ["外部碎片", "内部碎片", "页表开销", "可被其他分配复用的对齐前缀"],
        answer: 1,
        explanation:
          "多出来的是分配块内部无法被任何人使用的空间，叫内部碎片。它随对齐规则产生，即使块被释放也不会变成可用容量；外部碎片指的才是块与块之间那些太小而无法满足请求的空闲区。",
      },
    ],
    interview: [
      {
        q: "推理服务的内存池你会怎么分层，各层的生命周期怎么定？",
        a: "按谁活得最久分层：权重池在模型加载时一次分配、只读、跨请求常驻；激活池按最大并发请求的峰值预留，请求结束整体 reset；KV 池按 max_batch 乘 max_seq_len 预留，用分页块管理，按序列增长与释放；临时池给单个算子做 scratch，栈式分配、算子结束回退。分层之后，同层内的块大小分布变窄，size class 与合并策略才好设计。总量按 profile 峰值加一成到两成余量，并持续监控 used 与 largest，避免总量够而最大块不够。",
      },
      {
        q: "空闲块表分配器什么情况下会比系统 malloc 还慢？你会怎么定位？",
        a: "块数多且碎片化时首次适配要线性扫描；多线程共享一个池要抢锁；大小分布长尾时不断切分产生大量小块，合并又要按地址查找。定位时先打点统计每次 alloc 的扫描长度、块数、锁等待与失败率，再看是否频繁跨线程释放。对策是 size class 分桶、每线程一个池、按 NUMA 分片，或者干脆用 arena 把分配变成指针加法；如果分配次数本身就不多，保留 malloc 反而更简单。",
      },
    ],
    exercise: {
      title: "内存池：首次适配、切分与合并",
      brief:
        "模拟一个按 8 字节对齐的内存池：从低地址开始首次适配空闲块，必要时切分；释放时与相邻空闲块合并；随时统计在用字节、空闲块数与最大空闲块。",
      requirements: [
        "第一行是池容量 capacity（字节），测试中为 8 的倍数",
        "随后是若干命令，直到输入结束：alloc <bytes>、free <offset>、stat",
        "alloc 把 bytes 向上取整到 8 的倍数，从低地址首次适配；成功输出 alloc: <offset>，失败输出 alloc: fail",
        "空闲块比请求大时切分：低地址部分分配，剩余部分作为新的空闲块留在表中",
        "free 只接受正在使用且起点等于 offset 的块，成功输出 free: ok，否则输出 free: invalid；释放后要与后继、前驱空闲块合并",
        "stat 输出 used: <在用字节> blocks: <空闲块数> largest: <最大空闲块>",
      ],
      starter: "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Block {\n    int offset = 0;\n    int size = 0;\n    bool used = false;\n};\n\nint main() {\n    int capacity = 0;\n    std::cin >> capacity;\n    std::vector<Block> blocks{{0, capacity, false}};\n\n    std::string command;\n    while (std::cin >> command) {\n        if (command == \"alloc\") {\n            int bytes = 0;\n            std::cin >> bytes;\n            // TODO: 对齐到 8 字节，首次适配，必要时切分空闲块\n            (void)bytes;\n            std::cout << \"alloc: fail\\n\";\n        } else if (command == \"free\") {\n            int offset = 0;\n            std::cin >> offset;\n            // TODO: 找到起点为 offset 的在用块，释放并与前后空闲块合并\n            (void)offset;\n            std::cout << \"free: invalid\\n\";\n        } else if (command == \"stat\") {\n            // TODO: 统计在用字节、空闲块数与最大空闲块\n            std::cout << \"used: 0 blocks: 0 largest: 0\\n\";\n        }\n    }\n    return 0;\n}",
      solution: "#include <algorithm>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Block {\n    int offset = 0;\n    int size = 0;\n    bool used = false;\n};\n\nconstexpr int kAlign = 8;\n\nint alignUp(int bytes) {\n    return (bytes + kAlign - 1) / kAlign * kAlign;\n}\n\n}  // namespace\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    std::cin.tie(nullptr);\n\n    int capacity = 0;\n    if (!(std::cin >> capacity)) return 0;\n\n    std::vector<Block> blocks;\n    if (capacity > 0) blocks.push_back(Block{0, capacity, false});\n\n    std::string command;\n    while (std::cin >> command) {\n        if (command == \"alloc\") {\n            int bytes = 0;\n            std::cin >> bytes;\n            const int need = alignUp(bytes);\n\n            int index = -1;\n            for (int i = 0; i < static_cast<int>(blocks.size()); ++i) {\n                if (!blocks[i].used && blocks[i].size >= need) {\n                    index = i;\n                    break;\n                }\n            }\n            if (index < 0) {\n                std::cout << \"alloc: fail\\n\";\n                continue;\n            }\n\n            const int offset = blocks[index].offset;\n            if (blocks[index].size > need) {\n                const int rest = blocks[index].size - need;\n                blocks[index].size = need;\n                blocks.insert(blocks.begin() + index + 1,\n                              Block{offset + need, rest, false});\n            }\n            blocks[index].used = true;\n            std::cout << \"alloc: \" << offset << '\\n';\n        } else if (command == \"free\") {\n            int offset = 0;\n            std::cin >> offset;\n\n            int index = -1;\n            for (int i = 0; i < static_cast<int>(blocks.size()); ++i) {\n                if (blocks[i].used && blocks[i].offset == offset) {\n                    index = i;\n                    break;\n                }\n            }\n            if (index < 0) {\n                std::cout << \"free: invalid\\n\";\n                continue;\n            }\n\n            blocks[index].used = false;\n            if (index + 1 < static_cast<int>(blocks.size()) && !blocks[index + 1].used) {\n                blocks[index].size += blocks[index + 1].size;\n                blocks.erase(blocks.begin() + index + 1);\n            }\n            if (index > 0 && !blocks[index - 1].used) {\n                blocks[index - 1].size += blocks[index].size;\n                blocks.erase(blocks.begin() + index);\n            }\n            std::cout << \"free: ok\\n\";\n        } else if (command == \"stat\") {\n            long long used = 0;\n            int freeBlocks = 0;\n            int largest = 0;\n            for (const Block& block : blocks) {\n                if (block.used) {\n                    used += block.size;\n                } else {\n                    ++freeBlocks;\n                    largest = std::max(largest, block.size);\n                }\n            }\n            std::cout << \"used: \" << used << \" blocks: \" << freeBlocks\n                      << \" largest: \" << largest << '\\n';\n        }\n    }\n    return 0;\n}",
      hint:
        "先写对齐函数 (bytes + 7) / 8 * 8。alloc 找到块后先记下 offset 再切分，注意 vector 插入会让引用失效，切完再标 used。free 先标空闲，再合并后继、前驱各一次；块表始终按地址有序，largest 在 stat 时扫一遍即可。",
      success:
        "你已经写出一个能复用、能合并的池，也看到了碎片如何让大请求失败。下一步把线程放到正确的核上：亲和性。",
      tests: [
        {
          name: "复用释放的块",
          stdin: "64\nalloc 16\nalloc 8\nfree 0\nalloc 8\nstat\n",
          expected: "alloc: 0\nalloc: 16\nfree: ok\nalloc: 0\nused: 16 blocks: 2 largest: 40\n",
        },
        {
          name: "对齐与整块合并",
          stdin: "64\nalloc 1\nalloc 9\nstat\nfree 0\nfree 8\nstat\n",
          expected:
            "alloc: 0\nalloc: 8\nused: 24 blocks: 1 largest: 40\nfree: ok\nfree: ok\nused: 0 blocks: 1 largest: 64\n",
        },
        {
          name: "失败与无效释放",
          stdin: "32\nalloc 24\nalloc 16\nfree 0\nalloc 16\nfree 8\nstat\n",
          expected:
            "alloc: 0\nalloc: fail\nfree: ok\nalloc: 0\nfree: invalid\nused: 16 blocks: 1 largest: 16\n",
        },
        {
          name: "综合：交错释放后的最大块",
          stdin:
            "96\nalloc 8\nalloc 8\nalloc 8\nfree 8\nstat\nalloc 8\nfree 16\nstat\nfree 0\nfree 8\nstat\n",
          expected:
            "alloc: 0\nalloc: 8\nalloc: 16\nfree: ok\nused: 16 blocks: 2 largest: 72\nalloc: 8\nfree: ok\nused: 16 blocks: 1 largest: 80\nfree: ok\nfree: ok\nused: 0 blocks: 1 largest: 96\n",
        },
        {
          name: "综合：碎片化与分配失败",
          stdin:
            "128\nalloc 16\nalloc 16\nalloc 16\nalloc 16\nalloc 16\nalloc 16\nfree 16\nfree 48\nstat\nalloc 48\nalloc 24\nstat\n",
          expected:
            "alloc: 0\nalloc: 16\nalloc: 32\nalloc: 48\nalloc: 64\nalloc: 80\nfree: ok\nfree: ok\nused: 64 blocks: 3 largest: 32\nalloc: fail\nalloc: 96\nused: 88 blocks: 3 largest: 16\n",
        },
      ],
    },
  },
  {
    id: "thread-affinity",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "S02 / 线程亲和",
    title: "线程亲和：掩码、拓扑与确定性放置",
    subtitle: "让线程待在它该待的核上，缓存与调度器都会感谢你。",
    difficulty: 3,
    minutes: 34,
    tags: ["affinity", "cpu-topology", "smt", "numa", "scheduling"],
    objectives: [
      "用位掩码表达线程允许运行的逻辑核集合",
      "按硬绑定优先、弹性任务按代价降序的规则得到确定性放置",
      "解释 SMT 兄弟核、NUMA 节点与容器 cpuset 对绑核策略的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "亲和性回答的是「这个线程允许在哪些 CPU 上运行」，它是一张位图：bit i 为 1 表示逻辑核 i 可用。Linux 上 cpu_set_t 加 sched_setaffinity 是系统调用层接口，pthread_setaffinity_np 是线程层封装。设置成功只代表内核接受了掩码，不代表线程立刻搬家；它的下一次调度才会遵守新约束。",
      },
      {
        type: "code",
        title: "设置与查询亲和掩码",
        code: "cpu_set_t set;\nCPU_ZERO(&set);\nCPU_SET(3, &set);\nCPU_SET(4, &set);\n\nif (sched_setaffinity(0, sizeof(set), &set) != 0) {\n    perror(\"sched_setaffinity\");\n}\n\n// 查询当前线程实际可用的核\nCPU_ISSET(3, &set);",
      },
      {
        type: "p",
        text: "逻辑核不等于物理核。SMT 让两个逻辑核共享执行单元、L1 与部分 L2；把两个计算密集线程放到同一物理核的兄弟上，吞吐通常只提升一到两成，尾延迟却明显变差。拓扑信息在 /sys/devices/system/cpu/cpuN/topology/thread_siblings_list 与 core_id 里，绑核前先读它，别假设 0 和 1 是两颗物理核。",
      },
      {
        type: "p",
        text: "跨核通信要经过缓存一致性协议，跨 NUMA 节点还要走片间互连。同一节点内的核共享 L3 与内存控制器，访问远端内存的延迟可能是本地的一倍以上。绑核如果只绑 CPU 不管内存，线程仍可能分配到远端节点，收益打折；numactl 的 --cpunodebind 与 --membind 要成对使用。",
      },
      {
        type: "table",
        headers: ["策略", "做法", "收益", "风险"],
        rows: [
          ["不绑", "完全交给调度器", "实现简单、自动均衡", "迁移丢热缓存、尾延迟抖动"],
          ["绑物理核", "每线程一个物理核，避开兄弟", "缓存稳定、延迟可预测", "核数少时无法超订，空闲核被浪费"],
          ["按 NUMA 绑", "线程与它访问的内存同节点", "远端访问消失", "节点间负载不均时吞吐下降"],
          ["全部绑死", "连弹性任务也固定到核", "确定性最强", "突发负载借不到空闲核"],
        ],
      },
      {
        type: "p",
        text: "什么时候该绑：长时间运行的推理 worker、对 p99 敏感的解码阶段、需要稳定复现的性能测试。什么时候不该绑：请求很短、负载波动大，或者进程跑在共享机上。绑核本质是用灵活性换确定性，先确认瓶颈是缓存与调度抖动，再动手。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "容器里看到的核不是全部",
        text: "cgroup 的 cpuset 会限制进程能用的核，nproc 与 /proc/cpuinfo 却可能仍显示宿主机全部核。把 cpuset 之外的位传进 sched_setaffinity 会返回 EINVAL。容器内绑核前先读 /sys/fs/cgroup/cpuset.cpus.effective，或者直接对当前掩码求交集，别照抄宿主机的核编号。",
      },
      {
        type: "p",
        text: "绑核之后，负载均衡得自己负责。固定线程数、按核分片是最稳的做法；工作窃取会让任务离开它数据所在的核，缓存全冷。若必须窃取，就按 NUMA 节点分组，只在组内偷，并且让被偷的任务带着自己的输入指针走，而不是重新加载。",
      },
      {
        type: "code",
        title: "两阶段放置：硬绑定先，弹性任务后",
        code: "// 1. 掩码只有一位：它只能去那个核，按输入顺序先放\nfor (const Task& task : hardBound) {\n    const int core = static_cast<int>(std::countr_zero(task.mask));\n    load[core] += task.cost;\n    ++count[core];\n}\n\n// 2. 弹性任务按代价降序（LPT），放进允许核中负载最小的那个\nstd::sort(flexible.begin(), flexible.end(), [](const Task& a, const Task& b) {\n    if (a.cost != b.cost) return a.cost > b.cost;\n    return a.index < b.index;\n});\nfor (const Task& task : flexible) {\n    int best = -1;\n    for (int core = 0; core < cores; ++core) {\n        if ((task.mask & (std::uint64_t{1} << core)) == 0) continue;\n        if (best < 0 || load[core] < load[best]) best = core;\n    }\n    load[best] += task.cost;\n    ++count[best];\n}",
      },
      {
        type: "p",
        text: "先放硬绑定任务，再放弹性任务，是因为硬绑定没有选择余地，晚放只会让它们落在更差的负载上。弹性任务按代价降序是 LPT（最长处理时间优先）启发式：大任务先放，剩下的空隙更容易被小任务填满，最坏情况也不超过最优 makespan 的 4/3。它的输入只需要每核当前负载和任务的允许核集合。",
      },
      {
        type: "p",
        text: "并列必须处理。多个核负载相同就取下标最小的，映射才唯一；否则同一输入两次运行可能给出不同结果，性能回归无法复现。工程里还要处理掩码为空、掩码位超出可见核数、任务代价为零这些边界，测试里用整数模拟放置，不启动真实线程，结果才是确定的。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测量，再绑核",
        text: "绑核不是默认正确。用 perf sched 或 /proc/<pid>/schedstat 看迁移次数与 runqueue 等待，用每核利用率确认没有热点核。若绑完 p99 没降，说明瓶颈不在调度，回到缓存、内存带宽或算子实现上找；绑核只是把抖动变小，不会让慢代码变快。",
      },
      {
        type: "p",
        text: "端侧是另一套拓扑：big.LITTLE 或 1+3+4 的核簇，capacity 各不相同，同一个任务放大核与小核的耗时可能差三倍。掩码要按 capacity 加权分配，而不是平均切；Android 上可以用 sched_setaffinity 或 cgroup 的 cpuset，但要注意后台任务限制与厂商调度器的干预，绑核效果要在目标机型上验证。",
      },
    ],
    deepDive: [
      { type: "h", text: "代价模型从哪来" },
      {
        type: "p",
        text: "静态放置需要每个任务的代价。真实系统用历史执行时间（cycles 或纳秒）做估计，或者用算子的 FLOPs 乘以每核吞吐。静态估计的误差来自缓存状态、频率、SMT 争用与内存带宽，所以 LPT 只给一个界，不给最优。在线系统会记录每次执行的实际耗时，回填到代价表，再按形状与精度分桶，让下一次放置更准；如果拿不到反馈，就退化成平均分，此时绑核带来的确定性比均衡更值钱。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "绑核也会绑住问题",
        text: "把线程绑到已经跑着别的重负载的核上，等于主动制造争用；把中断、日志、GC 线程留在同一组核上，尾延迟会被它们拉高。绑核前先看 /proc/interrupts 与每核利用率，必要时把中断亲和性一起调整，别只改线程掩码就宣称优化完成。",
      },
    ],
    quiz: [
      {
        q: "4 个物理核开启 SMT 后共 8 个逻辑核，把 8 个计算密集线程分别绑到 8 个逻辑核，吞吐最可能怎样？",
        options: [
          "接近单核的 8 倍",
          "明显低于 8 倍，大致在 4 到 5 倍",
          "与只绑 4 个线程完全相同",
          "下降到单核水平",
        ],
        answer: 1,
        explanation:
          "兄弟逻辑核共享执行单元与缓存，两个线程抢同一套资源，通常只有一到两成增益。要接近线性扩展，就得把线程绑到不同的物理核上，并确认内存带宽没有先成为瓶颈。",
      },
      {
        q: "容器里 sched_setaffinity 返回 EINVAL，最可能的原因是？",
        options: [
          "掩码包含了 cpuset 不允许的核",
          "线程优先级太低",
          "没有链接 pthread 库",
          "掩码的位数超过了 64 位",
        ],
        answer: 0,
        explanation:
          "cpuset 之外的位置非法，内核会拒绝；空掩码同样会返回 EINVAL。优先级与链接问题不会表现成 EINVAL。先读 cpuset.cpus.effective，或对当前掩码取交集再设置。",
      },
    ],
    interview: [
      {
        q: "推理服务该不该绑核？你会怎么决定？",
        a: "先看负载形态与瓶颈：长稳 worker、解码阶段对 p99 敏感、核数固定时，绑核能减少迁移与缓存抖动；请求短、突发强、共享机上跑时，绑核会让空闲核借不到。决定前先测迁移次数、每核利用率与 runqueue 等待，确认抖动来自调度。要绑就按物理核绑、避开 SMT 兄弟，并让线程与内存同 NUMA；弹性任务保留不绑，或用两阶段放置。绑完必须复测 p50 与 p99，不能只看吞吐。",
      },
      {
        q: "如果绑核后吞吐反而下降，你会怎么排查？",
        a: "先确认掩码是否把多个线程压到同一物理核或同一 SMT 兄弟上，读 topology 的 thread_siblings；再看每核利用率是否出现热点核，说明分片不均。然后查 NUMA：内存是否落在远端节点，numastat 的 miss 是否升高。再排除干扰：中断、日志、其他容器是否在同组核上。最后看频率与功耗墙，绑核让所有核同时满载可能触发降频。逐项排除后再决定是改掩码、改分片，还是放弃绑核。",
      },
    ],
    exercise: {
      title: "亲和感知的任务放置",
      brief:
        "读入每个任务的代价与允许的核掩码，先放置只能去一个核的硬绑定任务，再按代价从大到小把弹性任务放进允许核中负载最小的那个，输出每核负载与整体指标。",
      requirements: [
        "第一行是核数 P 与任务数 T",
        "随后 T 行，每行是 代价 掩码；掩码为十六进制字面量（如 0x5），bit i 对应逻辑核 i",
        "掩码只有一位的任务按输入顺序先放置；掩码为 0、或没有任何可见核可用的任务计入 skipped",
        "其余任务按代价从大到小放置，代价相同按输入下标从小到大；每个任务放到允许核中当前负载最小的核，负载相同取下标最小的",
        "每核输出一行 core <i>: load <负载> tasks <任务数>，核按 0 到 P-1 的顺序输出",
        "最后输出 makespan、spread（最大负载减已用核中的最小负载，没有任务时为 0）与 skipped",
      ],
      starter: "#include <algorithm>\n#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nint main() {\n    int cores = 0;\n    int tasks = 0;\n    std::cin >> cores >> tasks;\n\n    std::vector<long long> load(static_cast<std::size_t>(cores), 0);\n    std::vector<int> count(static_cast<std::size_t>(cores), 0);\n\n    for (int i = 0; i < tasks; ++i) {\n        long long cost = 0;\n        std::string maskText;\n        std::cin >> cost >> maskText;\n        const std::uint64_t mask = std::stoull(maskText, nullptr, 0);\n        // TODO: 先放置单核任务，再按代价降序放置弹性任务\n        (void)cost;\n        (void)mask;\n    }\n\n    for (int core = 0; core < cores; ++core) {\n        // TODO: 填入真实的负载与任务数\n        std::cout << \"core \" << core << \": load \" << load[static_cast<std::size_t>(core)]\n                  << \" tasks \" << count[static_cast<std::size_t>(core)] << '\\n';\n    }\n    std::cout << \"makespan: 0\\n\";\n    std::cout << \"spread: 0\\n\";\n    std::cout << \"skipped: 0\\n\";\n    return 0;\n}",
      solution: "#include <algorithm>\n#include <bit>\n#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Task {\n    long long cost = 0;\n    std::uint64_t mask = 0;\n    int index = 0;\n};\n\n}  // namespace\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    std::cin.tie(nullptr);\n\n    int cores = 0;\n    int tasks = 0;\n    if (!(std::cin >> cores >> tasks)) return 0;\n\n    std::vector<Task> hard;\n    std::vector<Task> soft;\n    for (int i = 0; i < tasks; ++i) {\n        long long cost = 0;\n        std::string maskText;\n        std::cin >> cost >> maskText;\n        Task task{cost, std::stoull(maskText, nullptr, 0), i};\n        if (task.mask == 0) {\n            soft.push_back(task);  // 空掩码随后统一计为不可放置\n        } else if (std::popcount(static_cast<unsigned long long>(task.mask)) == 1) {\n            hard.push_back(task);\n        } else {\n            soft.push_back(task);\n        }\n    }\n\n    std::vector<long long> load(static_cast<std::size_t>(cores), 0);\n    std::vector<int> count(static_cast<std::size_t>(cores), 0);\n    int skipped = 0;\n\n    auto place = [&](const Task& task) {\n        if (task.mask == 0) {\n            ++skipped;\n            return;\n        }\n        int best = -1;\n        for (int core = 0; core < cores; ++core) {\n            const std::uint64_t bit = std::uint64_t{1} << core;\n            if ((task.mask & bit) == 0) continue;\n            if (best < 0 || load[static_cast<std::size_t>(core)] < load[static_cast<std::size_t>(best)]) {\n                best = core;\n            }\n        }\n        if (best < 0) {\n            ++skipped;\n            return;\n        }\n        load[static_cast<std::size_t>(best)] += task.cost;\n        ++count[static_cast<std::size_t>(best)];\n    };\n\n    for (const Task& task : hard) place(task);\n\n    std::sort(soft.begin(), soft.end(), [](const Task& a, const Task& b) {\n        if (a.cost != b.cost) return a.cost > b.cost;\n        return a.index < b.index;\n    });\n    for (const Task& task : soft) place(task);\n\n    long long makespan = 0;\n    long long usedMin = 0;\n    bool hasUsed = false;\n    for (int core = 0; core < cores; ++core) {\n        const auto slot = static_cast<std::size_t>(core);\n        const long long current = load[slot];\n        std::cout << \"core \" << core << \": load \" << current\n                  << \" tasks \" << count[slot] << '\\n';\n        makespan = std::max(makespan, current);\n        if (count[slot] > 0) {\n            if (!hasUsed || current < usedMin) usedMin = current;\n            hasUsed = true;\n        }\n    }\n    std::cout << \"makespan: \" << makespan << '\\n';\n    std::cout << \"spread: \" << (hasUsed ? makespan - usedMin : 0LL) << '\\n';\n    std::cout << \"skipped: \" << skipped << '\\n';\n    return 0;\n}",
      hint:
        "先把任务分成硬绑定与弹性两组，空掩码单独计数。放置函数只做一件事：在 (mask >> c) & 1 为真的核里找 (load, c) 最小的。弹性组先按 (-cost, index) 排序再放。最后 makespan 取最大负载，spread 只在有任务的核之间算。",
      success:
        "你能把一张掩码变成确定的放置方案，也知道均衡与绑定之间的取舍。下一步，让同一份代码在运行时挑选最合适的内核。",
      tests: [
        {
          name: "全部硬绑定",
          stdin: "4 3\n5 0x1\n3 0x2\n4 0x1\n",
          expected:
            "core 0: load 9 tasks 2\ncore 1: load 3 tasks 1\ncore 2: load 0 tasks 0\ncore 3: load 0 tasks 0\nmakespan: 9\nspread: 6\nskipped: 0\n",
        },
        {
          name: "弹性任务按代价降序",
          stdin: "3 3\n8 0x7\n5 0x3\n5 0x6\n",
          expected:
            "core 0: load 8 tasks 1\ncore 1: load 5 tasks 1\ncore 2: load 5 tasks 1\nmakespan: 8\nspread: 3\nskipped: 0\n",
        },
        {
          name: "不可放置任务",
          stdin: "2 4\n4 0x1\n6 0x2\n3 0x0\n5 0x3\n",
          expected:
            "core 0: load 9 tasks 2\ncore 1: load 6 tasks 1\nmakespan: 9\nspread: 3\nskipped: 1\n",
        },
        {
          name: "综合：混合掩码与负载",
          stdin: "8 7\n7 0x3\n2 0x10\n9 0x81\n4 0xf0\n3 0x0f\n6 0x0\n5 0x7\n",
          expected:
            "core 0: load 9 tasks 1\ncore 1: load 7 tasks 1\ncore 2: load 5 tasks 1\ncore 3: load 3 tasks 1\ncore 4: load 2 tasks 1\ncore 5: load 4 tasks 1\ncore 6: load 0 tasks 0\ncore 7: load 0 tasks 0\nmakespan: 9\nspread: 7\nskipped: 1\n",
        },
        {
          name: "综合：越界掩码与并列",
          stdin: "6 7\n9 0x3f\n7 0x3f\n10 0x3f\n6 0x8\n5 0x8\n4 0x40\n2 0x3f\n",
          expected:
            "core 0: load 10 tasks 1\ncore 1: load 9 tasks 1\ncore 2: load 7 tasks 1\ncore 3: load 11 tasks 2\ncore 4: load 2 tasks 1\ncore 5: load 0 tasks 0\nmakespan: 11\nspread: 9\nskipped: 1\n",
        },
      ],
    },
  },
  {
    id: "runtime-dispatch",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "S03 / 运行时派发",
    title: "运行时派发：特性位、形状门限与代价模型",
    subtitle: "同一份源码，要在几代 ISA 与各种形状上都跑对、跑快。",
    difficulty: 3,
    minutes: 36,
    tags: ["dispatch", "isa", "microkernel", "cost-model"],
    objectives: [
      "用特性位与形状门限筛掉不合法的内核版本",
      "用代价模型排序并稳定地选出最优内核",
      "解释派发缓存的键、失效条件与可测试性设计",
    ],
    concepts: [
      {
        type: "p",
        text: "派发（dispatch）是在运行时从多个实现里挑一个。同一份源码要为不同 ISA、不同形状、不同精度各编译一份内核；必须选对，否则不是慢，而是崩。选择依据分三层：硬件特性决定谁合法，形状门限决定谁适用，代价模型决定谁最快。三层都是纯函数，输入只有特性位、形状与内核表。",
      },
      {
        type: "code",
        title: "特性位与函数指针表",
        code: "using Kernel = void (*)(const float* a, const float* b, float* c,\n                        int m, int n, int k);\n\nKernel pick(std::uint64_t features, int m, int n, int k) {\n    if ((features & kFp16) != 0 && m >= 16 && n >= 16) return gemmFp16;\n    if ((features & kDot) != 0 && k >= 4) return gemmDot;\n    if ((features & kSimd) != 0) return gemmSimd;\n    return gemmBaseline;  // 永远可用的兜底\n}",
      },
      {
        type: "p",
        text: "特性位从哪来：x86 用 cpuid，ARM 用 getauxval(AT_HWCAP) 与 AT_HWCAP2，RISC-V 用 hwprobe，Windows 用 IsProcessorFeaturePresent。编译期 -march=native 只适合本机实验，发布二进制必须做运行时判断，否则在不支持该指令的机器上直接 SIGILL。检测代码本身也要用基线指令编译，不能自己先崩。",
      },
      {
        type: "p",
        text: "多版本编译有三种常见做法：函数级 target 属性、编译器的 target_clones、以及手写汇编加 ifunc 解析。无论哪种，都要保留一个基线实现，通常只要求架构的最低特性，保证任何机器都能跑。基线版本不只是兜底，也是测试的参照物：所有快路径都要和它对拍，才能确认向量化没有改变语义。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "SIGILL 不是性能问题",
        text: "在不支持的 CPU 上执行 AVX-512 或 SVE 指令会直接崩溃，而且往往发生在压测通过、上线后某个特定机型上。虚拟化与容器可能屏蔽部分特性，检测必须以运行时的操作系统接口为准，不能相信构建机，也不能相信同一批采购的机器配置完全一致。",
      },
      {
        type: "p",
        text: "形状门限决定能不能用，代价模型决定用哪个。宽内核有固定进入成本：权重打包、数据重排、寄存器预热、尾部处理。M、N、K 很小时，这些固定成本会盖过向量化收益，通用内核反而更快。门限必须来自实测，不能拍脑袋写一个 16；同一内核在不同微架构上的门限也不一样。",
      },
      {
        type: "table",
        headers: ["策略", "查找成本", "灵活性", "适用场景"],
        rows: [
          ["if-else 链", "几次分支", "低，改逻辑要重编译", "内核少、逻辑稳定"],
          ["函数指针表", "一次索引加间接调用", "中，可运行时替换", "按特性分版本"],
          ["形状查表缓存", "一次哈希", "高，可按形状定制", "形状重复、服务常驻"],
          ["运行时 autotune", "首次或离线昂贵", "最高", "新硬件、极端形状"],
        ],
      },
      {
        type: "p",
        text: "代价模型可以很粗糙，只要能排序。最简单的形式是 time 约等于 ceil(M 乘 N 乘 K 除以 rate) 加固定开销：rate 表示该内核每单位时间完成的乘加数，固定开销吸收进入成本。把 rate 与门限一起写进表里，选择函数就是一次线性扫描；真实系统会用回归模型或分桶实测值替换 rate，但接口保持不变。",
      },
      {
        type: "code",
        title: "筛选、代价与并列",
        code: "int best = -1;\nlong long best_time = 0;\nfor (int i = 0; i < static_cast<int>(variants.size()); ++i) {\n    const Variant& v = variants[i];\n    if ((v.required & ~features) != 0) continue;              // 特性不满足\n    if (m < v.min_m || n < v.min_n || k < v.min_k) continue;  // 形状太小\n    const long long time = (m * n * k + v.rate - 1) / v.rate;\n    if (best < 0 || time < best_time) {                       // 并列保留小下标\n        best = i;\n        best_time = time;\n    }\n}",
      },
      {
        type: "p",
        text: "并列必须稳定。两个内核预测时间相同就取下标小的，保证同一组输入永远选同一个内核；否则性能回归无法复现，线上也会出现同一模型两台机器跑出不同内核的怪现象。确定性是派发层的基本要求，和正确性同等重要，而且实现成本几乎为零。",
      },
      {
        type: "p",
        text: "派发结果要缓存。键通常是形状桶、精度与特性位的组合，命中后只剩一次哈希与一次间接调用；形状连续变化时按桶取整，比如 M 向上取到 8 的倍数，否则缓存会被无穷多的形状撑爆。缓存还要能失效：换了内核表、换了设备、或者 autotune 结果更新时清空，否则会出现选到已被卸载版本的悬垂指针。",
      },
      {
        type: "p",
        text: "把选择与执行分开，是让派发可测试的关键。选择内核是纯函数：输入特性位与形状，输出内核下标，不碰内存也不启动线程。这样就能用表驱动测试覆盖全部分支，不需要真机；执行层只负责调用被选中的内核。线上再加一个指标：各内核的命中次数与回退次数。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "回退率是健康指标",
        text: "基线内核的比例突然上升，通常不是负载变了，而是特性检测失效、门限配置被改错，或者新机型没有对应版本。把每个内核的命中数、回退数、平均耗时做成直方图，比只看总 QPS 更早发现问题，也更容易定位到是哪一层判断把快路径挡掉了。",
      },
    ],
    deepDive: [
      { type: "h", text: "rate 不是峰值算力" },
      {
        type: "p",
        text: "表里的 rate 是该内核在这个形状区间内每单位时间完成的乘加数，它吸收了缓存命中率、指令吞吐、尾部处理与线程数，因此只在同一张表内可比，不能当成硬件峰值。同一个内核在 K 很小时受加载延迟限制，在 K 很大时受计算限制，rate 会变；这就是门限比 rate 更重要的原因：先用门限把形状切到合适的区间，再在区间内用 rate 排序。把两个不同区间的 rate 混在一张表里，排序就会给出反直觉的结果。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别让缓存替你做决定",
        text: "用第一次见到的形状去 autotune，然后把结论套到所有形状，是派发层最常见的错误。缓存键必须包含形状桶与特性位；桶粒度太细会膨胀，太粗会把小形状的结论用到大形状上。上线前用真实流量回放验证命中分布，别只用基准测试里那几个整齐的形状。",
      },
    ],
    quiz: [
      {
        q: "派发流程里，哪一步绝对不能省？",
        options: ["特性合法性检查", "代价模型", "结果缓存", "日志与指标"],
        answer: 0,
        explanation:
          "代价模型与缓存只影响快慢，特性检查决定会不会执行非法指令而直接崩溃。合法性必须先于一切性能考虑，而且基线回退要无条件可用。",
      },
      {
        q: "两个候选内核预测时间相同，为什么规定取输入下标小的？",
        options: [
          "让选择结果稳定、可复现",
          "下标小的内核一定更快",
          "避免链接时符号冲突",
          "减少缓存占用的字节数",
        ],
        answer: 0,
        explanation:
          "并列时如果没有固定规则，选择会依赖遍历顺序或哈希顺序，同一输入可能选到不同内核，性能回归就无法复现。取下标小的只是给并列一个确定的裁决，与谁更快无关。",
      },
    ],
    interview: [
      {
        q: "设计一个跨 x86 与 ARM 的内核派发层，你会怎么组织？",
        a: "先定义与架构无关的抽象：内核签名、特性位集合、形状门限与代价表，全部放进一张注册表；每个架构提供自己的特性检测与内核实现，注册时声明 required 位。派发函数只做三件事：过滤非法、按代价排序、稳定选优，结果按特性位与形状桶缓存。基线内核必须无条件可用，所有版本都要与它对拍；CI 至少覆盖基线路径，真机集群覆盖各代硬件。最后把命中率、回退率与每内核耗时做成指标，出问题能定位到具体内核，而不是只看到整体变慢。",
      },
      {
        q: "解析代价模型和运行时 autotune，你怎么取舍？",
        a: "解析模型便宜、可解释、冷启动快，适合作为默认与兜底；autotune 准，但要在目标硬件上跑真实形状，成本高，结果还会随频率与邻居负载漂移。常见做法是两层：解析模型给出候选集与初始排序，autotune 只在候选集里挑，并把结果按硬件指纹与形状桶缓存；没有命中就回退到解析模型。无论哪层，都要保证并列稳定、缓存键完整，并且能一键清空重测，否则调优结果会变成无法解释的历史包袱。",
      },
    ],
    exercise: {
      title: "特性位与形状门限的派发",
      brief:
        "读入可用特性位、若干内核变体与一批形状，为每个形状挑出合法且预测耗时最小的内核，输出选择结果与总耗时。",
      requirements: [
        "第一行是可用特性掩码（十六进制）与变体数 V",
        "随后 V 行：name required minM minN minK rate；required 为十六进制，rate 表示每单位时间完成的乘加数，name 不含空格",
        "随后一行查询数 Q，再 Q 行：M N K",
        "合法条件：(required & ~features) 为 0，且 M、N、K 分别不小于 minM、minN、minK",
        "预测耗时 time = (M*N*K + rate - 1) / rate，取 time 最小的合法变体；并列取输入下标小的",
        "每个查询输出 <M>x<N>x<K> -> <name> time <time>，没有合法变体时输出 none time 0；最后输出 total 与 fallback",
      ],
      starter: "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nint main() {\n    std::string featureText;\n    int variantCount = 0;\n    std::cin >> featureText >> variantCount;\n    const std::uint64_t features = std::stoull(featureText, nullptr, 0);\n\n    struct Variant {\n        std::string name;\n        std::uint64_t required = 0;\n        long long min_m = 1;\n        long long min_n = 1;\n        long long min_k = 1;\n        long long rate = 1;\n    };\n\n    std::vector<Variant> variants;\n    for (int i = 0; i < variantCount; ++i) {\n        Variant variant;\n        std::string requiredText;\n        std::cin >> variant.name >> requiredText >> variant.min_m >> variant.min_n\n            >> variant.min_k >> variant.rate;\n        variant.required = std::stoull(requiredText, nullptr, 0);\n        variants.push_back(variant);\n    }\n\n    int queries = 0;\n    std::cin >> queries;\n    for (int q = 0; q < queries; ++q) {\n        long long m = 0;\n        long long n = 0;\n        long long k = 0;\n        std::cin >> m >> n >> k;\n        // TODO: 按特性与形状门限过滤，再用 (m*n*k + rate - 1) / rate 选最小\n        (void)features;\n        std::cout << m << 'x' << n << 'x' << k << \" -> none time 0\\n\";\n    }\n    std::cout << \"total: 0\\n\";\n    std::cout << \"fallback: \" << queries << '\\n';\n    return 0;\n}",
      solution: "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Variant {\n    std::string name;\n    std::uint64_t required = 0;\n    long long min_m = 1;\n    long long min_n = 1;\n    long long min_k = 1;\n    long long rate = 1;\n};\n\n}  // namespace\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    std::cin.tie(nullptr);\n\n    std::string featureText;\n    int variantCount = 0;\n    if (!(std::cin >> featureText >> variantCount)) return 0;\n    const std::uint64_t features = std::stoull(featureText, nullptr, 0);\n\n    std::vector<Variant> variants(static_cast<std::size_t>(variantCount));\n    for (Variant& variant : variants) {\n        std::string requiredText;\n        std::cin >> variant.name >> requiredText >> variant.min_m >> variant.min_n\n            >> variant.min_k >> variant.rate;\n        variant.required = std::stoull(requiredText, nullptr, 0);\n    }\n\n    int queries = 0;\n    std::cin >> queries;\n\n    long long total = 0;\n    int fallback = 0;\n\n    for (int q = 0; q < queries; ++q) {\n        long long m = 0;\n        long long n = 0;\n        long long k = 0;\n        std::cin >> m >> n >> k;\n\n        int bestIndex = -1;\n        long long bestTime = 0;\n        for (int i = 0; i < variantCount; ++i) {\n            const Variant& variant = variants[static_cast<std::size_t>(i)];\n            if ((variant.required & ~features) != 0) continue;\n            if (m < variant.min_m || n < variant.min_n || k < variant.min_k) continue;\n            const long long work = m * n * k;\n            const long long time = (work + variant.rate - 1) / variant.rate;\n            if (bestIndex < 0 || time < bestTime) {\n                bestIndex = i;\n                bestTime = time;\n            }\n        }\n\n        std::cout << m << 'x' << n << 'x' << k << \" -> \";\n        if (bestIndex < 0) {\n            std::cout << \"none time 0\\n\";\n            ++fallback;\n        } else {\n            std::cout << variants[static_cast<std::size_t>(bestIndex)].name\n                      << \" time \" << bestTime << '\\n';\n            total += bestTime;\n        }\n    }\n\n    std::cout << \"total: \" << total << '\\n';\n    std::cout << \"fallback: \" << fallback << '\\n';\n    return 0;\n}",
      hint:
        "先把变体读进结构体，required 用 std::stoull(text, nullptr, 0) 解析。每个查询扫一遍变体：先过滤特性与门限，再算向上取整的耗时，用严格小于更新最优，就能保证并列取下标小的。注意 M*N*K 用 long long，别在 int 里溢出。",
      success:
        "你把硬件特性、形状与代价模型串成了一条可测试的决策链。三课合起来，正好是微型推理 runtime 的内存、线程与内核三层。",
      tests: [
        {
          name: "特性过滤",
          stdin:
            "0x1 3\ngeneric 0x0 1 1 1 2\nsimd 0x1 1 1 1 8\ndotprod 0x2 1 1 4 16\n3\n4 4 8\n2 2 2\n8 8 8\n",
          expected:
            "4x4x8 -> simd time 16\n2x2x2 -> simd time 1\n8x8x8 -> simd time 64\ntotal: 81\nfallback: 0\n",
        },
        {
          name: "无特性时回退",
          stdin:
            "0x0 2\ngeneric 0x0 1 1 1 2\nsimd 0x1 1 1 1 8\n2\n16 16 16\n1 1 1\n",
          expected: "16x16x16 -> generic time 2048\n1x1x1 -> generic time 1\ntotal: 2049\nfallback: 0\n",
        },
        {
          name: "形状门限",
          stdin:
            "0x7 3\ngeneric 0x0 1 1 1 2\ndotprod 0x2 4 4 4 16\nfp16 0x4 16 16 16 64\n4\n2 2 2\n8 8 8\n16 16 16\n32 8 8\n",
          expected:
            "2x2x2 -> generic time 4\n8x8x8 -> dotprod time 32\n16x16x16 -> fp16 time 64\n32x8x8 -> dotprod time 128\ntotal: 228\nfallback: 0\n",
        },
        {
          name: "综合：并列、覆盖与缺失特性",
          stdin:
            "0xf 4\nbase 0x0 1 1 1 1\nwide 0x1 2 2 2 4\nnarrow 0x2 1 1 8 4\nspecial 0x8 1 8 8 4\n5\n4 4 8\n1 4 8\n8 8 8\n1 1 8\n64 64 64\n",
          expected:
            "4x4x8 -> wide time 32\n1x4x8 -> narrow time 8\n8x8x8 -> wide time 128\n1x1x8 -> narrow time 2\n64x64x64 -> wide time 65536\ntotal: 65706\nfallback: 0\n",
        },
        {
          name: "综合：大形状、取整与全部回退",
          stdin:
            "0x2 4\ngeneric 0x0 8 8 8 4\ndotprod 0x2 32 32 32 16\nfp16 0x4 1 1 1 32\ntensor 0x2 2 2 64 3\n5\n1024 1024 1024\n4 4 4\n1 1 100\n8 8 8\n2 2 2\n",
          expected:
            "1024x1024x1024 -> dotprod time 67108864\n4x4x4 -> none time 0\n1x1x100 -> none time 0\n8x8x8 -> generic time 128\n2x2x2 -> none time 0\ntotal: 67108992\nfallback: 3\n",
        },
      ],
    },
  },
];
