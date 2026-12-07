// Native Lab · 端侧推理扩建 G 卷：图内存、图调度与图级量化
// 三课均归入 curriculum.js 的 inference-graph（数值与计算图）。
// 纯 C++20、stdin 输入与 stdout 输出、确定性数据，无第三方依赖，示例统一使用普通双引号。

export const INFERENCE_LAB_PLUS2_G_LESSONS = [
  {
    id: "graph-memory",
    trackId: "inference",
    module: "数值与计算图",
    order: 0,
    chapter: "P24 / 图内存复用",
    title: "图级内存复用：生命周期、对齐与地址分配",
    subtitle: "生命周期只回答谁可以和谁共享，真正落地的是每个张量的一串不重叠字节。",
    difficulty: 3,
    minutes: 34,
    tags: ["lifetime", "offset", "arena", "alignment", "alias"],
    objectives: [
      "用半开区间建模张量生命周期，判定两个中间结果能否共享内存",
      "按大小降序的 first-fit 规则为张量分配 64 字节对齐的偏移并算出峰值",
      "识别 in-place、视图别名与图输出对复用方案的约束",
    ],
    concepts: [
      {
        type: "p",
        text: "推理图里真正占内存的不是权重，而是中间激活的峰值。每个张量的生命周期是一个半开区间 [start, end)：start 是生产它的算子序号，end 是最后一个消费者算完的序号。只要两个张量的区间不相交，它们就可以落在同一块地址上；这个结论是后面一切复用方案的前提。",
      },
      {
        type: "p",
        text: "把张量看成带大小和对齐要求的区间，分配问题就变成了区间图的着色：颜色是地址，同色的区间不能相交。没有大小约束时，按起点排序、每次复用最早结束的颜色，贪心就能得到最优颜色数；一旦每个区间的大小不同、还要求 64 字节对齐，问题就接近装箱，没有多项式最优解，工程上用启发式把峰值压到接近下界。",
      },
      {
        type: "code",
        title: "分配循环：按大小降序、从 0 开始按 64 字节试探",
        code: "std::vector<int> placed;\nlong long peak = 0;\nfor (int id : order) {                 // order 已按大小降序排好\n    long long offset = 0;\n    for (;; offset += 64) {\n        bool fits = true;\n        for (int other : placed) {\n            if (!lifetime_overlap(tensors[id], tensors[other])) continue;\n            if (address_overlap(offset, tensors[id].size,\n                                tensors[other].offset, tensors[other].size)) {\n                fits = false;\n                break;\n            }\n        }\n        if (fits) break;\n    }\n    tensors[id].offset = offset;\n    peak = std::max(peak, offset + tensors[id].size);\n    placed.push_back(id);\n}\n",
      },
      {
        type: "p",
        text: "为什么先放大张量：大张量的候选空洞少，晚放很容易被小块切碎，最后只能把峰值往上顶；小张量尺寸灵活，能塞进大张量留下的缝隙。first-fit decreasing 没有最优保证，但在真实的激活分布（少数大张量加大量小张量）上通常明显好于按拓扑序分配。等大小时再按起点和下标排序，只是为了让结果可复现。",
      },
      {
        type: "table",
        headers: ["策略", "峰值", "实现成本", "典型场景"],
        rows: [
          ["每个张量独立分配", "激活总和", "最低", "调试、单算子测试"],
          ["按拓扑序 first-fit", "偏高", "低", "早期原型"],
          ["大小降序 first-fit", "接近下界", "低", "静态图推理默认"],
          ["区间图精确着色", "理论最小颜色数", "中", "生命周期固定、无大小差异"],
          ["静态 arena 加固定 offset", "等于规划峰值", "运行时最低", "端侧部署"],
          ["动态池加引用计数", "随执行波动", "高", "动态形状、训练"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "生命周期不相交，不等于可以复用",
        text: "如果两个张量互为视图（同一块 storage 的不同切片），或者某个算子原地改写输入，地址复用会让还活着的读者看到被覆盖的数据。规划器必须先把 in-place 算子展开成显式的读写集合，再把视图的 storage 合并成一个分配单元。",
      },
      {
        type: "p",
        text: "对齐是第二个硬约束。多数 CPU 的向量化访存要求 16 或 32 字节对齐，部分 NPU 直接要求 128 或 256 字节；一个 100 字节的张量按 64 字节对齐后实际占 128 字节，这部分内部碎片必须计入峰值。反过来，如果 size 不是对齐粒度的倍数，下一块的起点会错位，地址检查也会失效，所以规划器通常把每个张量的大小向上取整到对齐粒度再参与计算。",
      },
      {
        type: "code",
        title: "对齐取整与两个判定",
        code: "constexpr long long kAlign = 64;\n\nlong long align_up(long long value) {\n    return (value + kAlign - 1) / kAlign * kAlign;\n}\n\nbool lifetime_overlap(const Tensor& a, const Tensor& b) {\n    return a.start < b.end && b.start < a.end;   // 半开区间\n}\n\nbool address_overlap(long long off_a, long long size_a,\n                     long long off_b, long long size_b) {\n    return off_a < off_b + size_b && off_b < off_a + size_a;\n}\n",
      },
      {
        type: "list",
        items: [
          "生命周期：只有半开区间不相交才允许共享地址",
          "别名：视图与原地改写要先合并成同一个分配单元",
          "对齐：偏移与大小按同一粒度取整，避免下一块错位",
          "常量：权重放在常量区，不参与激活复用；被原地改写的权重要先拷贝",
          "图输出：必须活到调用返回之后，生命周期要单独延长",
        ],
      },
      {
        type: "p",
        text: "图输出与常量是最容易被漏掉的两类张量。图输出在调用返回后仍被外部持有，规划器要把它当成 end 为无穷大；常量权重通常放在只读区，但如果某个算子把它当输出缓冲区原地写，就得先复制一份，否则第二次推理会读到被污染的数据。这两类张量一旦漏算，峰值估算会偏低，运行时就是越界写。",
      },
      {
        type: "p",
        text: "收益有多大：以 MobileNetV2 这类主干为例，中间激活的峰值通常在几 MB 量级，逐张量独立分配时总占用是各层激活之和；按生命周期复用后，峰值往往能压到总和的三分之一到二分之一，地址分配再叠加对齐开销后仍能省下可观的一部分。但省下来的是峰值，不是平均值，arena 仍要按最坏情况一次性预留。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "标注生命周期", text: "在每个算子前后记录张量的生产与最后消费序号，得到 [start, end)。" },
          { key: "02", title: "合并别名", text: "把视图、in-place 输入输出合并为同一分配单元，避免重叠写。" },
          { key: "03", title: "排序与试探", text: "按大小降序逐个张量，从 0 开始按对齐粒度寻找第一个不冲突的偏移。" },
          { key: "04", title: "算峰值与余量", text: "peak 取 offset 加 size 的最大值，再按最坏 batch 预留 arena 上限。" },
          { key: "05", title: "运行时校验", text: "debug 模式在分配与释放时写毒值，配合 ASan 检查越界与释放后使用。" },
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先算下界再谈优化",
        text: "扫描线能给出任意时刻活跃张量之和的最大值，这是复用方案的理论下界；规划结果如果比它高出很多，问题通常出在碎片或对齐，而不是算法不够聪明。",
      },
    ],
    exercise: {
      title: "按生命周期分配对齐偏移",
      brief: "读取每个中间张量的大小与生命周期，按大小降序 first-fit 分配 64 字节对齐的偏移，输出峰值与逐张量地址。",
      requirements: [
        "读取 T，随后 T 行 size start end；size 是 64 的倍数，满足 0 ≤ start < end",
        "放置顺序：size 降序，size 相同按 start 升序，再按输入下标升序",
        "每个张量从偏移 0 开始以 64 为步长试探，取第一个与所有已放置且生命周期相交的张量地址不重叠的偏移",
        "生命周期相交判定为 start_i < end_j 且 start_j < end_i；地址重叠判定为 off_i < off_j + size_j 且 off_j < off_i + size_i",
        "第一行输出 peak=<最大 offset+size> total=<所有 size 之和>，随后按输入顺序输出 T 行 t<i> off=<offset> size=<size>",
      ],
      starter: "#include <algorithm>\n#include <cstddef>\n#include <iostream>\n#include <vector>\n\nstruct Tensor {\n    long long size = 0;\n    long long start = 0;\n    long long end = 0;\n    long long offset = 0;\n};\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    int count = 0;\n    if (!(std::cin >> count)) return 0;\n\n    std::vector<Tensor> tensors(static_cast<std::size_t>(count));\n    long long total = 0;\n    for (int i = 0; i < count; ++i) {\n        std::cin >> tensors[i].size >> tensors[i].start >> tensors[i].end;\n        total += tensors[i].size;\n    }\n\n    // TODO: 按「大小降序、起点升序、下标升序」排序，逐个张量从 0 开始按 64 字节\n    // 步进，寻找第一个与所有「生命周期相交且地址区间重叠」的已放置张量都不冲突的\n    // 偏移；记录每个张量的 offset，并维护 peak = max(offset + size)。\n\n    long long peak = 0;\n    std::cout << \"peak=\" << peak << \" total=\" << total << '\\n';\n    for (int i = 0; i < count; ++i) {\n        std::cout << \"t\" << i << \" off=\" << tensors[i].offset\n                  << \" size=\" << tensors[i].size << '\\n';\n    }\n    return 0;\n}\n",
      solution: "#include <algorithm>\n#include <cstddef>\n#include <iostream>\n#include <vector>\n\nstruct Tensor {\n    long long size = 0;\n    long long start = 0;\n    long long end = 0;\n    long long offset = 0;\n};\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    int count = 0;\n    if (!(std::cin >> count)) return 0;\n\n    std::vector<Tensor> tensors(static_cast<std::size_t>(count));\n    long long total = 0;\n    for (int i = 0; i < count; ++i) {\n        std::cin >> tensors[i].size >> tensors[i].start >> tensors[i].end;\n        total += tensors[i].size;\n    }\n\n    std::vector<int> order(static_cast<std::size_t>(count));\n    for (int i = 0; i < count; ++i) order[i] = i;\n    std::sort(order.begin(), order.end(), [&tensors](int a, int b) {\n        if (tensors[a].size != tensors[b].size) return tensors[a].size > tensors[b].size;\n        if (tensors[a].start != tensors[b].start) return tensors[a].start < tensors[b].start;\n        return a < b;\n    });\n\n    std::vector<int> placed;\n    placed.reserve(static_cast<std::size_t>(count));\n    long long peak = 0;\n    for (int id : order) {\n        const Tensor& current = tensors[id];\n        long long offset = 0;\n        for (;; offset += 64) {\n            bool fits = true;\n            for (int other : placed) {\n                const Tensor& resident = tensors[other];\n                if (!(current.start < resident.end && resident.start < current.end)) continue;\n                const bool overlap = offset < resident.offset + resident.size &&\n                                     resident.offset < offset + current.size;\n                if (overlap) {\n                    fits = false;\n                    break;\n                }\n            }\n            if (fits) break;\n        }\n        tensors[id].offset = offset;\n        peak = std::max(peak, offset + current.size);\n        placed.push_back(id);\n    }\n\n    std::cout << \"peak=\" << peak << \" total=\" << total << '\\n';\n    for (int i = 0; i < count; ++i) {\n        std::cout << \"t\" << i << \" off=\" << tensors[i].offset\n                  << \" size=\" << tensors[i].size << '\\n';\n    }\n    return 0;\n}\n",
      hint: "先排序再放置；试探循环里只与生命周期相交的已放置张量比较，别把所有张量都比一遍，不相交的张量本来就允许共享地址。等大小时记得用 start 和下标兜底，否则同一份输入可能得到两种结果。",
      success: "你能把生命周期变成一张地址表了。下一课把这张表交给调度器：谁先跑、谁并行、关键路径有多长。",
      tests: [
        {
          name: "单个激活张量",
          stdin: "1\n128 0 1\n",
          expected: "peak=128 total=128\nt0 off=0 size=128\n",
        },
        {
          name: "生命周期不重叠的复用",
          stdin: "2\n256 0 1\n256 1 2\n",
          expected: "peak=256 total=512\nt0 off=0 size=256\nt1 off=0 size=256\n",
        },
        {
          name: "大张量先占位",
          stdin: "3\n128 0 2\n256 0 2\n128 2 3\n",
          expected: "peak=384 total=512\nt0 off=256 size=128\nt1 off=0 size=256\nt2 off=0 size=128\n",
        },
        {
          name: "综合：多分支与等长张量",
          stdin: "8\n128 0 3\n256 0 4\n512 3 6\n128 4 6\n256 6 8\n128 1 2\n64 0 8\n128 3 6\n",
          expected: "peak=960 total=1600\nt0 off=0 size=128\nt1 off=512 size=256\nt2 off=0 size=512\nt3 off=512 size=128\nt4 off=0 size=256\nt5 off=128 size=128\nt6 off=896 size=64\nt7 off=768 size=128\n",
        },
        {
          name: "综合：嵌套生命周期与长寿命小张量",
          stdin: "10\n640 0 4\n320 1 6\n320 2 5\n160 0 2\n160 2 4\n480 4 9\n96 3 7\n96 1 3\n800 8 10\n64 0 10\n",
          expected: "peak=2176 total=3136\nt0 off=0 size=640\nt1 off=1344 size=320\nt2 off=1664 size=320\nt3 off=640 size=160\nt4 off=640 size=160\nt5 off=832 size=480\nt6 off=1984 size=96\nt7 off=832 size=96\nt8 off=0 size=800\nt9 off=2112 size=64\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "为什么大小降序更省",
      },
      {
        type: "p",
        text: "把它想成装箱：先放大的箱子，剩下的缝隙还能被小箱子填；反过来先放小的，缝隙会被切得很碎，大箱子只能放到末尾，峰值就退化成总和。反例也确实存在——两个大张量加一堆小张量时，某个小张量先占住大张量唯一能用的空洞，会逼大张量整体上移——这正是启发式没有最优保证的原因。工程上可以跑几种排序（大小降序、按生命周期长度、按 start 顺序）取最好的那个，代价只是规划时间。",
      },
      {
        type: "p",
        text: "地址不仅要互不冲突，还要不在缓存里互相打架。两个热点张量的偏移如果相差 32 KB 的整数倍，在组相联的 L2 上可能映射到同一组 set，互相驱逐，性能反而下降；规划器可以给分配加一点 padding 把热点张量错开，或者按 bank 数打散。验证复用正确性最便宜的办法是毒值：分配时把整块内存写成 0xCD，释放时写 0xDD，运行结束检查每个张量的数据是否被意外改写，再叠加 ASan 抓越界；生产前跑一遍完整模型的 debug 构建，把疑似重叠的地址对打印出来人工确认。",
      },
    ],
    quiz: [
      {
        q: "两个张量的生命周期不重叠，但其中一个是另一个的视图（共享同一块 storage），规划器应该怎么处理？",
        options: ["直接按生命周期复用，二者可以放在不同地址", "先把视图与基张量合并成同一个分配单元，再参与复用", "把视图张量的大小设为 0，忽略它的地址", "只要视图是只读的就可以随意复用"],
        answer: 1,
        explanation: "视图与基张量共享 storage，给它们分配不同地址等于悄悄制造了一份副本，语义会变；给同一地址又可能让基张量在视图还活着时被覆盖。正确做法是把共享 storage 的所有张量合并成一个分配单元，用它们生命周期的并集作为这个单元的生命周期，再整体参与复用。",
      },
      {
        q: "为什么规划器通常把张量大小向上取整到对齐粒度，而不是只对齐偏移？",
        options: ["为了让峰值看起来更小", "为了让下一块的起点仍落在对齐边界上，并让区间冲突判定与真实占用一致", "因为 GPU 只支持 64 字节整数倍的大小", "为了减少张量的数量"],
        answer: 1,
        explanation: "如果只把 offset 对齐而 size 保留原值，第二块张量的起点会偏移到非对齐位置，冲突判定的区间与实际占用也对不上；按粒度取整后，每块占用都是粒度的整数倍，任意两块之间要么完全分离要么整段重叠，地址表才能直接交给 arena 使用。代价是内部碎片，必须计入峰值。",
      },
    ],
    interview: [
      {
        q: "给定一张推理图和每个张量的生命周期，你会怎样从零做一份内存规划？峰值下界怎么算，规划结果明显高于下界时怎么排查？",
        a: "先把图线性化成算子序列，给每个张量标出 [start, end)，把视图和 in-place 的输入输出合并成同一分配单元；然后按大小降序做 first-fit，偏移按 64 字节或目标硬件的对齐要求取整，冲突只看生命周期相交的张量。峰值下界用扫描线求：把所有 start 记为加 size、end 记为减 size，排序后累加取最大值，得到任意时刻活跃张量之和的上界，它同时也是不复用时的峰值。规划结果如果明显高于下界，先看对齐带来的内部碎片，再看是不是把常量或图输出也塞进了激活区，最后看排序策略——把大小降序换成生命周期长度或按 bank 打散再跑一遍，通常就能看出问题在哪。",
      },
      {
        q: "in-place 和内存复用放在一起会出什么问题？你会怎么在设计上规避？",
        a: "in-place 让一个张量同时是某个算子的输入和输出，规划器如果只按生产者到最后一个消费者算生命周期，会把这个张量的结束时间算早，复用给别的张量后原地写就把别人的数据覆盖了。规避办法有三层：图优化阶段把 in-place 显式标成读集合与写集合，生命周期取所有读和写的最大值；分配阶段给 in-place 张量禁止与任何生命周期相交的张量共享地址；运行时在 debug 构建里用毒值加 ASan 验证。另一个坑是原地改写常量权重，第二次推理会读到脏数据，这类张量必须复制一份再写。",
      },
    ],
  },
  {
    id: "graph-scheduler",
    trackId: "inference",
    module: "数值与计算图",
    order: 0,
    chapter: "P25 / 图调度",
    title: "图调度：bottom level、关键路径与多 worker",
    subtitle: "并行度不是 worker 数：先看关键路径，再决定加不加人。",
    difficulty: 3,
    minutes: 36,
    tags: ["list-scheduling", "critical-path", "bottom-level", "multi-stream", "utilization"],
    objectives: [
      "用逆拓扑 DP 计算 bottom level，并解释它作为调度优先级的含义",
      "模拟 W 个 worker 的事件驱动列表调度，算出 makespan、关键路径长度与利用率",
      "判断一张图是太窄还是负载不均，并说明并行对内存峰值的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "调度要回答三个问题：谁先跑、谁和谁并行、什么时候必须等。把图看成带权 DAG，节点是算子、边是张量依赖、权是算子的执行时间，目标是最小化 makespan，也就是最后一个算子完成的时刻。两个下界立刻可得：关键路径长度（依赖链上权值之和的最大值），以及总工作量除以 worker 数。任何一个都可能是紧的，实际 makespan 至少是二者中的较大值。",
      },
      {
        type: "p",
        text: "bottom level（也叫 bottom-up rank）定义为从这个节点出发到出口的最长路径权值，等于自身耗时加上所有后继 bottom level 的最大值，逆拓扑序一遍 DP 就能算完。它衡量的是这个节点拖得越晚、整张图就被拖得越久，所以调度时优先安排 bottom level 大的节点。与它相对的是 top level（从入口到自身的最长路径），两者结合可以判断节点是否在关键路径上。",
      },
      {
        type: "code",
        title: "逆拓扑序计算 bottom level",
        code: "std::vector<long long> bottom(n, 0);\nfor (auto it = topo.rbegin(); it != topo.rend(); ++it) {\n    long long tail = 0;\n    for (int v : succ[*it]) tail = std::max(tail, bottom[v]);\n    bottom[*it] = cost[*it] + tail;      // 叶子节点的 tail 为 0\n}\nlong long depth = 0;\nfor (long long value : bottom) depth = std::max(depth, value);\n",
      },
      {
        type: "p",
        text: "有了优先级还需要分配规则。事件驱动的列表调度按时间推进：取所有 worker 中最早的可用时刻 t，把 t 时刻空闲的 worker 依次分配给当前 ready 的节点；ready 指所有前驱都已调度、且完成时刻不晚于 t 的节点。优先级用 bottom level 降序，同值取小下标保证确定性。如果没有 ready 节点，空闲 worker 就把可用时刻推进到下一个依赖完成时刻，相当于等一次屏障。",
      },
      {
        type: "table",
        headers: ["优先级", "含义", "适用", "弱点"],
        rows: [
          ["拓扑序", "只保证依赖合法", "正确性验证", "完全不管并行"],
          ["bottom level", "到出口的最长路径", "通用列表调度", "忽略资源与数据位置"],
          ["后继数量", "先释放更多节点", "宽图、扇出大", "容易把长链拖后"],
          ["top level", "尽早开始", "前向急切调度", "不关心剩余工作量"],
          ["关键路径标记", "只让关键路径上的节点优先", "硬实时", "依赖较准确的耗时估计"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "并行度不等于 worker 数",
        text: "图能同时跑的节点数被依赖结构限制住：一条 20 ms 的串行链，10 个 worker 也只能跑出 20 ms。把 worker 从 2 加到 4 之前，先算关键路径和平均并行度（总工作量除以关键路径长度），后者才是这张图能吃的并行度上限。",
      },
      {
        type: "p",
        text: "利用率 util = 总工作量 / (worker 数 × makespan)。它低于 60% 通常只有三种原因：图太窄（关键路径占满）、负载不均（一个大算子配一堆小算子）、或者同步点太多（每个 join 都要等最慢的分支）。诊断顺序也一样：先看 makespan 是否等于关键路径，再看各 worker 的 busy 时间是否均衡，最后才怀疑调度算法本身。",
      },
      {
        type: "p",
        text: "多 stream 执行是这套模型在推理框架里的落地方式。CPU 上可以用线程池加依赖计数，GPU/NPU 上用多个 stream 加 event 同步；能重叠的是访存密集的 elementwise 与计算密集的卷积这类互补算子，重叠收益取决于两者的资源是否真的不同。算子粒度太小时，调度与同步开销会吃掉并行收益，所以图级并行通常只对毫秒级以上的算子有意义。",
      },
      {
        type: "code",
        title: "事件循环：就绪判定与空转推进",
        code: "while (done < n) {\n    long long now = *std::min_element(avail.begin(), avail.end());\n    // ready：未调度、且所有前驱都已完成（finish <= now）\n    std::sort(ready.begin(), ready.end(), [&](int a, int b) {\n        if (bottom[a] != bottom[b]) return bottom[a] > bottom[b];\n        return a < b;\n    });\n    for (int w = 0; w < workers && next < ready.size(); ++w) {\n        if (avail[w] != now) continue;\n        schedule(ready[next++], w, now);\n    }\n    // 没有可分配的节点时，把空闲 worker 推进到下一个完成时刻\n}\n",
      },
      {
        type: "list",
        items: [
          "并行会抬高激活峰值：同时活跃的张量变多，内存规划必须把调度结果作为输入",
          "同步有成本：跨 stream 的 event 等待通常几十微秒，小算子之间不值得",
          "负载粒度：算子耗时差异越大，列表调度的贪心越容易留下长尾",
          "确定性：同优先级必须有稳定的 tie-break，否则每次运行的地址与耗时都不可复现",
          "测量：把 makespan 拆成计算、等待、传输三段，才知道该优化哪一段",
        ],
      },
      {
        type: "p",
        text: "真实推理里，图级并行的收益往往不如算子内并行。以解码阶段为例，单个 token 的矩阵向量乘是访存受限的，带宽已经打满，多开 stream 只会互相抢带宽。相反，prefill 阶段的大矩阵乘与独立的 elementwise 分支重叠、或者多请求的 continuous batching，才是图级调度真正能赚钱的地方——后者甚至把调度从算子级提升到了请求级。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测关键路径再谈并行",
        text: "如果 makespan 已经接近关键路径长度，说明瓶颈是一条依赖链，加 worker 只会增加空转与内存占用；这时该做的是算子融合、减少同步点，或者把链上的大算子换成分块并行。",
      },
    ],
    exercise: {
      title: "用 bottom level 做列表调度",
      brief: "读取一张带耗时的 DAG 与 worker 数，按 bottom level 优先级做事件驱动的列表调度，输出 makespan、关键路径长度、利用率与每个 worker 的分配。",
      requirements: [
        "读取 N W，随后 N 行算子耗时，再读取 M 与 M 行有向边 u v（0 基，保证无环、无重边）",
        "bottom(v) = cost(v) + max(bottom(后继))，没有后继时 bottom(v) = cost(v)；depth 取所有 bottom 的最大值",
        "每个事件时刻 t 取所有 worker 最早的可用时刻；只把可用时刻等于 t 的 worker 视为空闲",
        "ready 指未调度、且所有前驱都已调度并且完成时刻不大于 t 的节点；按 bottom 降序、下标升序排序",
        "空闲 worker 按编号从小到大依次取 ready 中的节点；本轮没有任何分配时，把空闲 worker 的可用时刻推进到下一个已调度节点的完成时刻",
        "输出 makespan=<最大完成时刻> depth=<关键路径> util=<100×总耗时/(W×makespan) 向下取整>；第二行 start: s0 s1 …；随后每个 worker 一行 w<i> busy=<总耗时> nodes=<逗号分隔的节点，空则为短横线>",
      ],
      starter: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    int n = 0;\n    int workers = 0;\n    if (!(std::cin >> n >> workers)) return 0;\n\n    std::vector<long long> cost(static_cast<std::size_t>(n), 0);\n    for (int i = 0; i < n; ++i) std::cin >> cost[i];\n\n    std::vector<std::vector<int>> succ(static_cast<std::size_t>(n));\n    int edges = 0;\n    std::cin >> edges;\n    for (int e = 0; e < edges; ++e) {\n        int u = 0;\n        int v = 0;\n        std::cin >> u >> v;\n        succ[u].push_back(v);\n    }\n\n    std::vector<long long> start(static_cast<std::size_t>(n), 0);\n    std::vector<std::vector<int>> assigned(static_cast<std::size_t>(workers));\n\n    // TODO: 逆拓扑序计算 bottom level = cost + 后继 bottom 的最大值；用事件循环把\n    // 空闲 worker 分配给 ready 节点（bottom 大的优先，同值取小下标），没有 ready\n    // 节点时把空闲 worker 推进到下一个依赖完成时刻。\n\n    long long makespan = 0;\n    long long depth = 0;\n    const long long util = 0;\n\n    std::cout << \"makespan=\" << makespan << \" depth=\" << depth << \" util=\" << util << '\\n';\n    std::cout << \"start:\";\n    for (int i = 0; i < n; ++i) std::cout << ' ' << start[i];\n    std::cout << '\\n';\n    for (int w = 0; w < workers; ++w) {\n        long long busy = 0;\n        for (int v : assigned[w]) busy += cost[v];\n        std::cout << \"w\" << w << \" busy=\" << busy << \" nodes=\";\n        if (assigned[w].empty()) std::cout << '-';\n        for (std::size_t k = 0; k < assigned[w].size(); ++k) {\n            if (k != 0) std::cout << ',';\n            std::cout << assigned[w][k];\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      solution: "#include <algorithm>\n#include <cstddef>\n#include <iostream>\n#include <limits>\n#include <vector>\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    int n = 0;\n    int workers = 0;\n    if (!(std::cin >> n >> workers)) return 0;\n\n    std::vector<long long> cost(static_cast<std::size_t>(n), 0);\n    for (int i = 0; i < n; ++i) std::cin >> cost[i];\n\n    std::vector<std::vector<int>> succ(static_cast<std::size_t>(n));\n    std::vector<std::vector<int>> pred(static_cast<std::size_t>(n));\n    std::vector<int> indeg(static_cast<std::size_t>(n), 0);\n    int edges = 0;\n    std::cin >> edges;\n    for (int e = 0; e < edges; ++e) {\n        int u = 0;\n        int v = 0;\n        std::cin >> u >> v;\n        succ[u].push_back(v);\n        pred[v].push_back(u);\n        ++indeg[v];\n    }\n\n    std::vector<int> order;\n    order.reserve(static_cast<std::size_t>(n));\n    std::vector<int> deg = indeg;\n    for (int i = 0; i < n; ++i) {\n        if (deg[i] == 0) order.push_back(i);\n    }\n    for (std::size_t head = 0; head < order.size(); ++head) {\n        for (int v : succ[order[head]]) {\n            if (--deg[v] == 0) order.push_back(v);\n        }\n    }\n\n    std::vector<long long> bottom(static_cast<std::size_t>(n), 0);\n    for (auto it = order.rbegin(); it != order.rend(); ++it) {\n        long long tail = 0;\n        for (int v : succ[*it]) tail = std::max(tail, bottom[v]);\n        bottom[*it] = cost[*it] + tail;\n    }\n\n    long long depth = 0;\n    long long work = 0;\n    for (int i = 0; i < n; ++i) {\n        depth = std::max(depth, bottom[i]);\n        work += cost[i];\n    }\n\n    std::vector<long long> avail(static_cast<std::size_t>(workers), 0);\n    std::vector<long long> start(static_cast<std::size_t>(n), 0);\n    std::vector<long long> finish(static_cast<std::size_t>(n), 0);\n    std::vector<char> scheduled(static_cast<std::size_t>(n), 0);\n    std::vector<std::vector<int>> assigned(static_cast<std::size_t>(workers));\n    std::vector<long long> busy(static_cast<std::size_t>(workers), 0);\n\n    int done = 0;\n    while (done < n) {\n        long long now = std::numeric_limits<long long>::max();\n        for (int w = 0; w < workers; ++w) now = std::min(now, avail[w]);\n\n        std::vector<int> ready;\n        for (int v = 0; v < n; ++v) {\n            if (scheduled[v]) continue;\n            bool ok = true;\n            for (int p : pred[v]) {\n                if (!scheduled[p] || finish[p] > now) {\n                    ok = false;\n                    break;\n                }\n            }\n            if (ok) ready.push_back(v);\n        }\n        std::sort(ready.begin(), ready.end(), [&bottom](int a, int b) {\n            if (bottom[a] != bottom[b]) return bottom[a] > bottom[b];\n            return a < b;\n        });\n\n        std::size_t next = 0;\n        bool assigned_any = false;\n        for (int w = 0; w < workers && next < ready.size(); ++w) {\n            if (avail[w] != now) continue;\n            const int v = ready[next++];\n            start[v] = now;\n            finish[v] = now + cost[v];\n            avail[w] = finish[v];\n            busy[w] += cost[v];\n            scheduled[v] = 1;\n            assigned[w].push_back(v);\n            ++done;\n            assigned_any = true;\n        }\n\n        if (!assigned_any && done < n) {\n            long long next_event = std::numeric_limits<long long>::max();\n            for (int i = 0; i < n; ++i) {\n                if (scheduled[i] && finish[i] > now) next_event = std::min(next_event, finish[i]);\n            }\n            if (next_event == std::numeric_limits<long long>::max()) break;\n            for (int w = 0; w < workers; ++w) {\n                if (avail[w] == now) avail[w] = next_event;\n            }\n        }\n    }\n\n    long long makespan = 0;\n    for (int w = 0; w < workers; ++w) makespan = std::max(makespan, avail[w]);\n    const long long util = makespan > 0 ? work * 100 / (makespan * workers) : 0;\n\n    std::cout << \"makespan=\" << makespan << \" depth=\" << depth << \" util=\" << util << '\\n';\n    std::cout << \"start:\";\n    for (int i = 0; i < n; ++i) std::cout << ' ' << start[i];\n    std::cout << '\\n';\n    for (int w = 0; w < workers; ++w) {\n        std::cout << \"w\" << w << \" busy=\" << busy[w] << \" nodes=\";\n        if (assigned[w].empty()) std::cout << '-';\n        for (std::size_t k = 0; k < assigned[w].size(); ++k) {\n            if (k != 0) std::cout << ',';\n            std::cout << assigned[w][k];\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      hint: "先逆拓扑算 bottom，再模拟。ready 的判定要看前驱的 finish 而不是前驱已调度——前驱刚被调度、还没跑完时后继仍然不可用。没有 ready 节点时不要停在同一个时刻空转，要把空闲 worker 推到下一个完成时刻，否则事件循环会原地打转。",
      success: "你已经能把谁先跑变成一张可复现的时间表。下一课处理数值：把浮点图变成定点图，并在层与层之间搬动尺度。",
      tests: [
        {
          name: "串行链：worker 空转",
          stdin: "2 2\n3 4\n1\n0 1\n",
          expected: "makespan=7 depth=7 util=50\nstart: 0 3\nw0 busy=7 nodes=0,1\nw1 busy=0 nodes=-\n",
        },
        {
          name: "独立节点：满载",
          stdin: "3 3\n2 2 2\n0\n",
          expected: "makespan=2 depth=2 util=100\nstart: 0 0 0\nw0 busy=2 nodes=0\nw1 busy=2 nodes=1\nw2 busy=2 nodes=2\n",
        },
        {
          name: "菱形依赖：完工时间等于关键路径",
          stdin: "4 2\n3 2 4 1\n4\n0 1\n0 2\n1 3\n2 3\n",
          expected: "makespan=8 depth=8 util=62\nstart: 0 3 3 7\nw0 busy=8 nodes=0,2,3\nw1 busy=2 nodes=1\n",
        },
        {
          name: "综合：双 worker 的优先级取舍",
          stdin: "8 2\n5 2 7 3 4 6 1 3\n9\n0 3\n0 4\n1 3\n1 5\n2 5\n3 6\n4 6\n5 7\n6 7\n",
          expected: "makespan=18 depth=16 util=86\nstart: 0 5 0 11 7 7 14 15\nw0 busy=17 nodes=2,5,6,7\nw1 busy=14 nodes=0,1,4,3\n",
        },
        {
          name: "综合：宽图不等于高并行",
          stdin: "10 4\n3 8 2 5 7 1 4 6 2 9\n11\n0 4\n0 5\n1 4\n1 6\n2 5\n2 6\n4 7\n5 8\n6 8\n7 9\n8 9\n",
          expected: "makespan=30 depth=30 util=39\nstart: 0 0 0 0 8 3 8 15 12 21\nw0 busy=30 nodes=1,4,7,9\nw1 busy=10 nodes=0,5,6,8\nw2 busy=2 nodes=2\nw3 busy=5 nodes=3\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "列表调度不是最优",
      },
      {
        type: "p",
        text: "经典反例：两个 worker，先就绪的是两个短任务，贪心把它们排上，长任务等它们跑完才启动，makespan 反而比先长后短差。Graham 证明列表调度的结果不超过最优解的 2 − 1/m 倍，这个界是紧的；想再进一步就要用分支定界或整数规划，代价是求解时间，端侧图调度一般不值得。",
      },
      {
        type: "p",
        text: "另一个容易被忽略的维度是资源类型。卷积吃 MAC 阵列、elementwise 吃向量单元、转置吃带宽，把它们当成同构 worker 会高估并行收益。真实调度器会按占用哪种单元分类，同类型节点串行、不同类型节点重叠；优先级也要把数据传输时间算进去，否则会出现算子等数据。实测时把 makespan 拆成计算、等待、传输三段，才看得出该优化哪一段。",
      },
    ],
    quiz: [
      {
        q: "一张图总工作量 40 ms，关键路径 20 ms，4 个 worker，makespan 的理论下界是多少？",
        options: ["10 ms", "20 ms", "40 ms", "80 ms"],
        answer: 1,
        explanation: "两个下界分别取最大：工作量下界 40/4 = 10 ms，关键路径下界 20 ms，所以下界是 20 ms。注意这只是下界，实际列表调度可能因为依赖与负载不均跑得更久。",
      },
      {
        q: "makespan 已经等于关键路径长度，继续增加 worker 通常会怎样？",
        options: ["按比例缩短 makespan", "几乎不变，只是增加空转与内存占用", "让关键路径变短", "提高利用率"],
        answer: 1,
        explanation: "makespan 等于关键路径说明瓶颈是一条串行依赖链，链上的算子无法并行，加 worker 只会让更多 worker 空转，同时并行度提高会拉高激活峰值。此时应该做算子融合、减少同步点或把链上的大算子分块并行，而不是加资源。",
      },
    ],
    interview: [
      {
        q: "给你一张算子耗时已知的 DAG 和固定 worker 数，怎么设计调度器？如何评估它离最优有多远？",
        a: "先做拓扑排序，逆序 DP 算 bottom level 作为优先级，再用事件驱动的列表调度：每个时刻取最早可用的 worker，按 bottom 降序分配 ready 节点，没有 ready 就把空闲 worker 推到下一个完成时刻。评估用两个下界夹住结果：max(关键路径, 总工作量除以 worker 数) 是下界，调度结果是上界，两者差距就是优化空间；再用 util 和每个 worker 的 busy 分布判断是图太窄还是负载不均。如果差距大且图确实有并行空间，可以试关键路径优先、或者对长尾算子做拆分后再调度，但端侧通常收益有限，不如先做算子融合。",
      },
      {
        q: "图级并行会怎样影响内存与延迟？你会怎么权衡？",
        a: "并行让更多张量同时活跃，激活峰值上升，内存规划必须拿到调度结果再算 offset；同时跨 stream 的同步有固定开销，小算子重叠反而更慢。权衡的办法是把并行收益和峰值增量放在一起看：只对毫秒级、资源互补的算子开并行，并且把大张量算子的启动时间错开，避免峰值叠加。对延迟敏感的场景还要考虑尾部——多请求批处理能提高吞吐，但会拉长单请求的完成时间，需要按 SLA 选择 batch 策略。",
      },
    ],
  },
  {
    id: "graph-quant",
    trackId: "inference",
    module: "数值与计算图",
    order: 0,
    chapter: "P26 / 图级量化",
    title: "图级量化：校准范围、定点乘子与饱和",
    subtitle: "每一层都有自己的尺度；层与层之间必须有人把刻度搬过去。",
    difficulty: 3,
    minutes: 34,
    tags: ["requant", "fixed-point", "calibration", "zero-point", "saturation"],
    objectives: [
      "从校准范围推导 per-tensor 尺度与零点，并说明为什么相邻张量的尺度必须在边界上统一",
      "用 2^31 定点乘子实现 requant，处理舍入、64 位中间量与饱和",
      "诊断零点方向、双重舍入与逐层误差累积这三类常见问题",
    ],
    concepts: [
      {
        type: "p",
        text: "图级量化不是每个算子各自量化这么简单。每个张量有自己的 scale 和 zero_point，算子的输入输出必须落在同一套刻度上；当前一层的输出尺度与后一层的输入尺度不同时，中间要插入一次 requant（重新量化），把 int32 累加结果搬到目标刻度。QDQ 节点的位置、融合的边界、requant 的参数，三者是同一件事的三个视角。",
      },
      {
        type: "p",
        text: "校准给出每个张量的实数范围 [min, max]。uint8 非对称量化把实数 x 映射成 q = round(x / S) + Z，其中 S = (max − min) / 255，Z = round(−min / S) = round(−min × 255 / (max − min))，再钳到 [0, 255]。对称 int8 则令 Z = 0、S = max(|min|, |max|) / 127。per-tensor 只用一个 S，实现简单；per-channel 给每个输出通道一个 S，精度更好，但 requant 要为每个通道准备不同的乘子。",
      },
      {
        type: "code",
        title: "尺度、零点与钳位",
        code: "const long long range = max_value - min_value;      // 实数范围\nconst long long zero_point = range > 0\n    ? clamp(round_div(-min_value * 255, range), 0, 255)\n    : clamp(-min_value, 0, 255);\n// 量化：q = clamp(round(x / S) + zero_point, 0, 255)\n",
      },
      {
        type: "p",
        text: "requant 的数学只有一行：实数 r = acc × S_A，要写进尺度为 S_B 的张量，整数结果就是 q = r / S_B = acc × (S_A / S_B)。把比值 M = S_A / S_B 预先算成一个定点整数，乘一次、移一次位就完成，端侧不需要浮点。因为 S 等于范围除以 255，两个 255 约掉，M = rangeA / rangeB × 2^31，只依赖两个校准范围。",
      },
      {
        type: "code",
        title: "定点乘子与半远离零的舍入右移",
        code: "const long long half = 1LL << 30;\n\nlong long shift_round(long long value) {          // value / 2^31，半远离零\n    if (value >= 0) return (value + half) >> 31;\n    return -((-value + half) >> 31);\n}\n\nlong long multiplier = round_div(range_a * (1LL << 31), range_b);\nlong long q = clamp_byte(shift_round(acc * multiplier) + zero_point_b);\n",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用浮点乘再 round",
        text: "浮点乘在 x86 上没问题，但在只有定点单元的 NPU、DSP 上要么没有 FPU，要么一次除法几十个周期；更要命的是浮点与定点在 0.5 附近的舍入可能差 1，同一份模型在两条路径上输出不一致，排查起来非常痛苦。定点乘子加移位是硬件 requant 单元的标准形态。",
      },
      {
        type: "table",
        headers: ["舍入方式", "-1.5", "-0.5", "0.5", "1.5", "偏差"],
        rows: [
          ["向下取整", "-2", "-1", "0", "1", "系统性偏小"],
          ["向上取整", "-1", "0", "1", "2", "系统性偏大"],
          ["半远离零", "-2", "-1", "1", "2", "无系统偏差，本课采用"],
          ["半偶（银行家）", "-2", "0", "0", "2", "无偏，但与部分硬件不一致"],
        ],
      },
      {
        type: "p",
        text: "饱和发生在钳位这一步：移位之后加上 zero_point，落在 [0, 255] 之外的值会被截断，统计 sat 比例能直接反映校准是否合适。比例长期偏高说明输出范围被低估，或者上一层已经溢出；长期为 0 也不能说明健康，可能是范围给得太宽，白白浪费了量化精度。工程上会把 sat 比例和每层的最大绝对误差一起看。",
      },
      {
        type: "p",
        text: "bias 的处理方式决定了 requant 放在哪里：int32 累加器先加上量化后的 bias（bias 的 scale 是 S_in × S_w），再乘 M、移位、加 zero_point、钳位。这一串在融合后的卷积 epilogue 里一次完成，不需要把 int32 中间结果写回内存。也正因为如此，requant 的参数必须以常量形式进算子，运行时改 scale 意味着重新编译这段 kernel 或走慢路径。",
      },
      {
        type: "list",
        items: [
          "方向反了：M 应该是 S_A / S_B，写成 S_B / S_A 会让输出整体缩放错误",
          "零点用错层：加的是目标张量的 zero_point，不是源张量的",
          "int32 溢出：累加器乘 M 之前要先提升到 64 位，否则大模型直接算错",
          "双重舍入：先在浮点里 round 一次，再在定点里 round 一次，边界值会偏 1",
          "粒度混用：per-channel 的乘子被当成 per-tensor 用，只有第一个通道是对的",
        ],
      },
      {
        type: "p",
        text: "误差会累积。单层 1 个量化步长的舍入看起来无害，但 20 层之后偏差可能被放大到几个步长，尤其在分类边界上直接改变 argmax。验证不能只看单层输出，要用整网对比：最大绝对误差、余弦相似度、top-1 一致率，三个指标一起看；QDQ 模拟（在浮点图里插入伪量化）能在真正部署前就暴露大部分问题。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "校准", text: "用代表性数据集统计每个张量的最小最大值，必要时用百分位或 KL 散度截断。" },
          { key: "02", title: "定尺度", text: "按 uint8 非对称或 int8 对称算出 S 与 Z，可选 per-tensor 或 per-channel。" },
          { key: "03", title: "插 QDQ", text: "在算子边界插入量化与反量化，明确每个张量的刻度。" },
          { key: "04", title: "折叠 requant", text: "把 S_A 除以 S_B 折成 2^31 定点乘子，和 bias 一起塞进卷积 epilogue。" },
          { key: "05", title: "整网验证", text: "对比最大误差、余弦相似度与 top-1，并统计每层饱和比例。" },
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "饱和统计是免费的诊断",
        text: "requant 时顺手统计被钳位的元素比例，几乎不增加成本；某一层突然升高，往往就是那一层的校准范围取错了，比逐层 dump 特征图快得多。",
      },
    ],
    exercise: {
      title: "把 int32 累加结果 requant 到 uint8",
      brief: "读取当前张量与目标张量的校准范围、一组 int32 累加值，算出 2^31 定点乘子与零点，输出量化结果与饱和计数。",
      requirements: [
        "读取 n，随后两行分别是当前张量的 [minA, maxA] 与目标张量的 [minB, maxB]，再读取 n 个 int32 累加值",
        "rangeA = maxA − minA，rangeB = maxB − minB；把累加值视为以 S_A 为单位的定点数",
        "rangeB > 0 时 M = round(rangeA × 2^31 / rangeB)，zp = clamp(round(−minB × 255 / rangeB), 0, 255)",
        "rangeB = 0 时 M = 0，zp = clamp(−minB, 0, 255)",
        "q = clamp(round_half_away(acc × M / 2^31) + zp, 0, 255)；舍入指 0.5 远离零，负数对称处理",
        "sat 统计钳位前落在 [0, 255] 之外的元素个数；输出三行 mult=<M> zp=<zp>、q: 空格分隔的 n 个值、sat=<k>",
      ],
      starter: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    long long min_a = 0;\n    long long max_a = 0;\n    long long min_b = 0;\n    long long max_b = 0;\n    std::cin >> min_a >> max_a >> min_b >> max_b;\n\n    std::vector<long long> accumulators(static_cast<std::size_t>(n), 0);\n    for (long long& value : accumulators) std::cin >> value;\n\n    // TODO: 由两个校准范围算出 2^31 定点乘子与目标零点，再对每个累加值做\n    // 乘、舍入右移、加零点与钳位，同时统计钳位前越界的元素个数。\n\n    const long long multiplier = 0;\n    const long long zero_point = 0;\n    std::vector<int> quantized(static_cast<std::size_t>(n), 0);\n    const long long saturated = 0;\n\n    std::cout << \"mult=\" << multiplier << \" zp=\" << zero_point << '\\n';\n    std::cout << \"q:\";\n    for (int i = 0; i < n; ++i) std::cout << ' ' << quantized[i];\n    std::cout << '\\n';\n    std::cout << \"sat=\" << saturated << '\\n';\n    return 0;\n}\n",
      solution: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nnamespace {\n\nlong long round_div(long long numerator, long long denominator) {\n    const bool negative = numerator < 0;\n    const unsigned long long value = negative\n        ? static_cast<unsigned long long>(-(numerator + 1)) + 1ULL\n        : static_cast<unsigned long long>(numerator);\n    const unsigned long long divisor = static_cast<unsigned long long>(denominator);\n    unsigned long long quotient = value / divisor;\n    const unsigned long long remainder = value % divisor;\n    if (remainder * 2 >= divisor) ++quotient;\n    return negative ? -static_cast<long long>(quotient)\n                    : static_cast<long long>(quotient);\n}\n\nlong long shift_round(long long value) {\n    const long long half = 1LL << 30;\n    if (value >= 0) return (value + half) >> 31;\n    return -((-value + half) >> 31);\n}\n\nint clamp_byte(long long value) {\n    if (value < 0) return 0;\n    if (value > 255) return 255;\n    return static_cast<int>(value);\n}\n\n}  // namespace\n\nint main() {\n    std::ios::sync_with_stdio(false);\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    long long min_a = 0;\n    long long max_a = 0;\n    long long min_b = 0;\n    long long max_b = 0;\n    std::cin >> min_a >> max_a >> min_b >> max_b;\n\n    std::vector<long long> accumulators(static_cast<std::size_t>(n), 0);\n    for (long long& value : accumulators) std::cin >> value;\n\n    const long long range_a = max_a - min_a;\n    const long long range_b = max_b - min_b;\n\n    long long multiplier = 0;\n    long long zero_point = 0;\n    if (range_b > 0) {\n        multiplier = round_div(range_a * (1LL << 31), range_b);\n        zero_point = round_div(-min_b * 255, range_b);\n        if (zero_point < 0) zero_point = 0;\n        if (zero_point > 255) zero_point = 255;\n    } else {\n        zero_point = -min_b;\n        if (zero_point < 0) zero_point = 0;\n        if (zero_point > 255) zero_point = 255;\n    }\n\n    std::vector<int> quantized(static_cast<std::size_t>(n), 0);\n    long long saturated = 0;\n    for (int i = 0; i < n; ++i) {\n        const long long shifted = shift_round(accumulators[i] * multiplier) + zero_point;\n        if (shifted < 0 || shifted > 255) ++saturated;\n        quantized[i] = clamp_byte(shifted);\n    }\n\n    std::cout << \"mult=\" << multiplier << \" zp=\" << zero_point << '\\n';\n    std::cout << \"q:\";\n    for (int i = 0; i < n; ++i) std::cout << ' ' << quantized[i];\n    std::cout << '\\n';\n    std::cout << \"sat=\" << saturated << '\\n';\n    return 0;\n}\n",
      hint: "先把 M 算成 64 位整数：rangeA × 2^31 会超过 int32，用 long long 承接。移位舍入时正负要分开处理，-1.5 必须舍成 -2 而不是 -1；acc 乘 M 也要用 64 位，否则大累加值会静默溢出。",
      success: "你已经能把两层之间的刻度搬移算成一次乘加与移位。回到模型，挑一层真实的卷积，用它的校准范围手算一遍 M，再和推理引擎打印的值对照。",
      tests: [
        {
          name: "整数倍乘子：零点为零",
          stdin: "4\n-2 6 0 4\n0 1 2 3\n",
          expected: "mult=4294967296 zp=0\nq: 0 2 4 6\nsat=0\n",
        },
        {
          name: "零点被推到 191",
          stdin: "4\n-2 6 -6 2\n0 1 8 32\n",
          expected: "mult=2147483648 zp=191\nq: 191 192 199 223\nsat=0\n",
        },
        {
          name: "退化：目标范围为零",
          stdin: "2\n0 8 -3 -3\n7 9\n",
          expected: "mult=0 zp=3\nq: 3 3\nsat=0\n",
        },
        {
          name: "综合：非整数乘子与双向饱和",
          stdin: "9\n-3 4 -1 8\n-1000 -500 -1 0 1 500 1000 3000 -9000\n",
          expected: "mult=1670265060 zp=28\nq: 0 0 27 28 29 255 255 255 0\nsat=6\n",
        },
        {
          name: "综合：1.5 倍尺度与半值舍入",
          stdin: "8\n0 3 -1 1\n-3 -2 -1 0 1 2 3 4\n",
          expected: "mult=3221225472 zp=128\nq: 123 125 126 128 130 131 133 134\nsat=0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "定点乘子的精度够不够",
      },
      {
        type: "p",
        text: "把 M 量化到 2^31 的整数格点，舍入误差最多半个格点，也就是 2^-32；当 M 在 1 附近时这个误差可以忽略，但要小心 M 远小于 1 的情况——比如 S_A 只有 S_B 的千分之一，M 约为 0.001，定点表示会直接丢掉有效位，此时应该把移位量从 31 调小，先把累加值左移到合适的量级再乘。另一类误差来自乘子位宽：有些硬件只接受 16 位乘子，相对误差放大到 2^-17 量级，20 层叠加后可能在边界值上差 1，这种硬件要么提高位宽，要么把相邻两层的 scale 重新配平，让 M 尽量接近 1。",
      },
      {
        type: "p",
        text: "另一个精度来源是 per-channel 与 per-tensor 的混用。per-channel 给每个输出通道一个 S，通常能把精度拉回不少，但 requant 要为每个通道准备不同的 M；硬件如果只支持单个乘子，就得把通道分组成几档，或者退回 per-tensor。测试时要专门覆盖通道间动态范围差异大的层，比如 depthwise 之后的 1×1 卷积，这类层最容易暴露粒度混用的问题。",
      },
    ],
    quiz: [
      {
        q: "S_A = 0.02，S_B = 0.01，requant 的定点乘子 M = S_A / S_B 应该是多少？",
        options: ["0.5", "2", "200", "0.02"],
        answer: 1,
        explanation: "M = S_A / S_B = 0.02 / 0.01 = 2，表示同一个实数在目标刻度里需要乘 2。若写成 S_B / S_A = 0.5，输出会整体缩小一半，而且钳位后看起来没报错，只能靠整网对比发现。",
      },
      {
        q: "某一层 requant 的饱和比例从 0.1% 突然升到 30%，最可能的原因是什么？",
        options: ["乘子位宽不够", "这一层的校准范围明显偏小，或上一层输出已经溢出", "zero_point 被钳到了 255", "舍入方式用了半远离零"],
        answer: 1,
        explanation: "饱和比例骤升说明大量值落在 [0, 255] 之外，最直接的解释是目标范围被低估，或者输入已经超出校准时看到的范围。乘子位宽影响的是精度而不是饱和；zero_point 被钳位会整体平移但不一定造成大量饱和；舍入方式只影响正负 1 个步长。",
      },
    ],
    interview: [
      {
        q: "从浮点模型到 int8 部署，完整的量化流程是什么？每一步最容易出什么问题？",
        a: "流程是：选量化方案（对称或非对称、per-tensor 或 per-channel）、用代表性数据校准每个张量的范围、插入 QDQ 并折叠成 requant 参数、导出并在目标硬件上验证。校准阶段最容易出问题的是数据分布不匹配，用训练集统计的均值和部署场景差很远，某些层范围直接偏小；折叠阶段容易把 M 的方向写反，或者忘记把 bias 的 scale 对齐到 S_in 乘 S_w；验证阶段如果只看单层误差会漏掉累积效应，必须做整网的最大绝对误差、余弦相似度和 top-1 一致率。最后还要确认硬件支持的乘子位宽与舍入方式，和模拟器保持一致。",
      },
      {
        q: "requant 的乘子为什么用 2^31 定点？如果目标硬件只支持 16 位乘子，你会怎么处理？",
        a: "2^31 定点等价于把比值放大到 int32 的高位，乘完之后右移 31 位就回到原尺度，一次 32 乘 32 的高位乘加就能完成，精度足够 8 位输出，几乎所有 DSP 和 NPU 都提供这条指令；前提是 M 落在 2^31 能表示的范围内，M 远小于 1 时要把移位量调小。只支持 16 位乘子时，相对误差从 2^-32 放大到 2^-17，逐层累积可能让边界值偏 1；处理办法是重新配平相邻层的 scale 让 M 接近 1、把 per-channel 乘子归并成少数几档，或者在某些层保留 32 位乘子走慢路径。无论哪种，都要用整网指标验证，不能只看单层。",
      },
    ],
  },
];
