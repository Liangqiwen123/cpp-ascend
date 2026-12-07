// Native Lab · 端侧推理扩建 L 卷：roofline、有效带宽与运行期剖析
// 三课归入 curriculum.js 的 inference-systems（系统级推理优化），沿用 inference.js 的 lesson schema。
// 全部练习为纯 C++20、确定性 stdin/stdout，不依赖第三方库与文件系统。

export const INFERENCE_LAB_PLUS2_L_LESSONS = [
  {
    id: "perf-roofline",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "P21 / Roofline 模型",
    title: "Roofline：算术强度、脊点与可达性能",
    subtitle: "算力与带宽谁先到顶不是猜的：一条折线把每个算子钉在它真正的位置上。",
    difficulty: 3,
    minutes: 30,
    tags: ["roofline", "arithmetic-intensity", "ridge-point", "带宽", "性能建模"],
    objectives: [
      "用 FLOPs 与访存字节数算出算术强度，并区分计算受限与带宽受限",
      "由峰值算力与峰值带宽推出脊点，解释同一算子在不同硬件上的归属为何会翻转",
      "用 roofline 估算耗时与算力利用率，判断该优化计算还是优化访存",
    ],
    concepts: [
      {
        type: "p",
        text: "Roofline 模型只回答一个问题：在给定硬件上，这段计算的性能上限由算力还是带宽决定。横轴是算术强度，即每搬一个字节能做多少次浮点运算；纵轴是可达性能。两条上限线——水平的峰值算力与斜率为带宽的直线——围出一条折线屋顶，任何实现都只能落在屋顶下面。",
      },
      {
        type: "code",
        title: "屋顶的两条边",
        code: `attainable = min(peak_flops, bandwidth * intensity)
ridge      = peak_flops / bandwidth

// intensity 单位为 FLOP/Byte，peak_flops 为 FLOP/s，
// bandwidth 为 Byte/s，ridge 的单位同样是 FLOP/Byte。`,
      },
      {
        type: "p",
        text: "算术强度等于浮点运算数除以真实访存字节数。一次乘加算两次浮点运算；字节要按 DRAM 的实际搬运量统计，读入的权重、激活、写回的中间结果都算。只统计输入、忽略输出与中间张量，是估算 roofline 时最常见的乐观偏差。",
      },
      {
        type: "table",
        headers: ["算子", "算术强度（FLOP/Byte）", "典型归属"],
        rows: [
          ["decode 阶段 GEMV", "0.5 到 2", "带宽受限"],
          ["4096³ f32 GEMM", "约 680", "计算受限"],
          ["56×56 3×3 卷积", "约 130", "计算受限"],
          ["逐元素 ReLU", "约 0.125", "带宽受限"],
          ["长序列 Softmax", "约 1", "带宽受限"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "roofline 必须注明相对哪一层存储",
        text: "同一个算子，按 DRAM 带宽算和按 L2 带宽算会得到两条不同的屋顶。分块之后矩阵面板在缓存里被复用，按缓存层级计算的强度大幅提高；一旦工作集超过缓存，性能仍然掉回 DRAM 那条线。",
      },
      {
        type: "p",
        text: "脊点是两条上限线的交点，等于峰值算力除以峰值带宽。强度低于脊点，斜线更低，属于带宽受限；高于脊点，水平线更低，属于计算受限。硬件换代时算力与带宽的涨幅不同，脊点会移动，同一个算子的归属可能随之翻转。",
      },
      {
        type: "p",
        text: "可达性能还要乘一个效率系数。真实内核受指令发射、依赖链、寄存器压力、线程调度影响，通常只能达到峰值的六到八成；带宽方向同样受预取、行冲突、页缺失影响。roofline 给出的是上界，用来判断还有多少空间、该往哪个方向优化，而不是延迟预测器。",
      },
      {
        type: "code",
        title: "单位换算与耗时估算",
        code: `const double intensity = flops_gflop * 1000.0 / bytes_mb;
const double ridge     = peak_gflops / bw_gbs;
const double compute_ms = flops_gflop / peak_gflops * 1000.0;
const double memory_ms  = bytes_mb / bw_gbs;
const double time_ms    = std::max(compute_ms, memory_ms);

// GFLOP / GFLOPS 得到秒，乘 1000 换成毫秒；
// MB / (GB/s) 恰好就是毫秒：1 MB ÷ 1 GB/s = 1 ms。`,
      },
      {
        type: "p",
        text: "计算受限时的优化手段是提高算力利用率：向量化、多线程、改善指令混合、减少依赖停顿、选择更合适的微内核。带宽受限时则要减少字节：算子融合避免中间张量往返、权重量化把 f32 变 int8、提高复用让数据留在缓存、避免多余的布局转换。方向用错，投入很快撞到天花板。",
      },
      {
        type: "p",
        text: "移动端与 NPU 的屋顶往往不止一条：L1、L2、DRAM 各有一条斜率，不同数据类型又各有一条峰算力线。推理框架做调度时，会把算子按 dtype 与工作集放到对应的屋顶下评估，而不是用一张统一的图。",
      },
      {
        type: "table",
        headers: ["现象", "判断", "优先动作"],
        rows: [
          ["强度低于脊点且实测带宽接近峰值", "带宽受限", "融合、量化、减少中间张量"],
          ["强度高于脊点但算力利用率低", "计算未打满", "微内核、并行、指令调度"],
          ["强度接近脊点", "双重敏感", "两侧收益都要评估"],
          ["实测远低于两条线", "实现有问题", "查依赖、分支、访存模式"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "画屋顶要用实测数据",
        text: "带宽用 streaming 基准测，算力用大 GEMM 测，不要直接抄规格书。规格带宽是理论峰值，真实可达往往只有六到八成；分母用错，所有结论都会偏。",
      },
      {
        type: "p",
        text: "口径要写清楚：FLOPs 是否把填充的零乘加算进去；一次乘加算一次还是两次；字节是否包含权重、激活、输出与临时缓冲；是否按融合后的图统计。团队内部统一口径，比数值精确到小数点更重要。",
      },
    ],
    deepDive: [
      { type: "h", text: "从单算子到整网 roofline" },
      {
        type: "p",
        text: "把整网每个算子画成一个点，会看到明显的两簇：prefill 阶段的大 GEMM 落在脊点右侧，计算受限；decode 阶段每步只处理一个 token，矩阵乘退化成 GEMV，强度掉到 1 附近，稳稳落在斜线上。这解释了为什么长上下文生成本质上先撞带宽墙：每生成一个 token 都要把全部权重读一遍，耗时约等于权重字节数除以实测带宽，算力再强也帮不上忙。",
      },
      {
        type: "list",
        items: [
          "用实测带宽与实测峰算力画屋顶，并标注 dtype 与存储层级。",
          "把 prefill 与 decode 分开评估，两者的受限类型通常相反。",
          "融合后重新统计字节，避免用未融合图的流量下结论。",
        ],
      },
    ],
    exercise: {
      title: "逐层 roofline 判定",
      brief:
        "读取 k 个算子各自的峰值算力、峰值带宽、浮点运算数与访存字节数，计算算术强度、脊点、受限类型、耗时与算力利用率，并累加整网总耗时。",
      requirements: [
        "第一行读 k，随后 k 行每行读取 name peak_gflops bw_gbs flops_gflop bytes_mb",
        "算术强度 = flops_gflop × 1000 / bytes_mb，单位为 FLOP/Byte",
        "脊点 = peak_gflops / bw_gbs；强度大于等于脊点判为 compute，否则为 bandwidth",
        "单层耗时取 flops_gflop / peak_gflops × 1000 与 bytes_mb / bw_gbs 的较大者，单位毫秒",
        "每行输出 name: intensity=… ridge=… bound=… time_ms=… util=…，保留三位小数；最后输出 total_ms",
        "util 为实际算力除以峰值算力，计算受限时等于 1",
      ],
      starter: `#include <algorithm>
#include <iomanip>
#include <iostream>
#include <string>

struct Workload {
    std::string name;
    double peak_gflops = 0.0;
    double bw_gbs = 0.0;
    double flops_gflop = 0.0;
    double bytes_mb = 0.0;
};

int main() {
    int count = 0;
    if (!(std::cin >> count)) return 0;

    double total_ms = 0.0;
    std::cout << std::fixed << std::setprecision(3);
    for (int i = 0; i < count; ++i) {
        Workload w;
        std::cin >> w.name >> w.peak_gflops >> w.bw_gbs
                 >> w.flops_gflop >> w.bytes_mb;

        // TODO: 计算强度、脊点、两种耗时、最终耗时与利用率。
        const double intensity = 0.0;
        const double ridge = 0.0;
        const double time_ms = 0.0;
        const double util = 0.0;
        const char* bound = "compute";

        std::cout << w.name << ": intensity=" << intensity
                  << " ridge=" << ridge
                  << " bound=" << bound
                  << " time_ms=" << time_ms
                  << " util=" << util << '\\n';
        total_ms += time_ms;
    }
    std::cout << "total_ms: " << total_ms << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <iomanip>
#include <iostream>
#include <string>

struct Workload {
    std::string name;
    double peak_gflops = 0.0;
    double bw_gbs = 0.0;
    double flops_gflop = 0.0;
    double bytes_mb = 0.0;
};

int main() {
    int count = 0;
    if (!(std::cin >> count)) return 0;

    double total_ms = 0.0;
    std::cout << std::fixed << std::setprecision(3);
    for (int i = 0; i < count; ++i) {
        Workload w;
        std::cin >> w.name >> w.peak_gflops >> w.bw_gbs
                 >> w.flops_gflop >> w.bytes_mb;

        const double intensity = w.flops_gflop * 1000.0 / w.bytes_mb;
        const double ridge = w.peak_gflops / w.bw_gbs;
        const double compute_ms = w.flops_gflop / w.peak_gflops * 1000.0;
        const double memory_ms = w.bytes_mb / w.bw_gbs;
        const double time_ms = std::max(compute_ms, memory_ms);
        const double util = w.flops_gflop / (w.peak_gflops * time_ms / 1000.0);
        const char* bound = intensity >= ridge ? "compute" : "bandwidth";

        std::cout << w.name << ": intensity=" << intensity
                  << " ridge=" << ridge
                  << " bound=" << bound
                  << " time_ms=" << time_ms
                  << " util=" << util << '\\n';
        total_ms += time_ms;
    }
    std::cout << "total_ms: " << total_ms << '\\n';
    return 0;
}`,
      hint: "强度用 FLOP 除以字节，注意 GFLOP 与 MB 之间差 1000 倍。两种耗时的单位都是毫秒：算力侧除以 GFLOPS 再乘 1000，带宽侧直接用 MB 除以 GB/s。脊点只由硬件决定，与输入无关；强度恰好等于脊点时两种耗时相同，按题目约定归为 compute。",
      success:
        "你已经能把一个算子放到屋顶上，说出它被算力还是带宽卡住。下一步，把带宽这一侧拆细：缓存行、跨行元素与写分配，都会让有效带宽远低于峰值。",
      tests: [
        {
          name: "单层计算受限",
          stdin: "1\ngemm 800 40 3.2 16\n",
          expected:
            "gemm: intensity=200.000 ridge=20.000 bound=compute time_ms=4.000 util=1.000\ntotal_ms: 4.000\n",
        },
        {
          name: "单层带宽受限",
          stdin: "1\nnorm 400 25 0.08 50\n",
          expected:
            "norm: intensity=1.600 ridge=16.000 bound=bandwidth time_ms=2.000 util=0.100\ntotal_ms: 2.000\n",
        },
        {
          name: "强度恰好落在脊点",
          stdin: "1\ntie 100 40 1 400\n",
          expected:
            "tie: intensity=2.500 ridge=2.500 bound=compute time_ms=10.000 util=1.000\ntotal_ms: 10.000\n",
        },
        {
          name: "综合：四层混合负载",
          stdin:
            "4\nprefill 300 50 6 24\ndecode 300 50 0.3 400\nsoftmax 300 50 0.02 60\ncopy 300 50 0.005 500\n",
          expected:
            "prefill: intensity=250.000 ridge=6.000 bound=compute time_ms=20.000 util=1.000\ndecode: intensity=0.750 ridge=6.000 bound=bandwidth time_ms=8.000 util=0.125\nsoftmax: intensity=0.333 ridge=6.000 bound=bandwidth time_ms=1.200 util=0.056\ncopy: intensity=0.010 ridge=6.000 bound=bandwidth time_ms=10.000 util=0.002\ntotal_ms: 39.200\n",
        },
        {
          name: "综合：小数、平局与舍入",
          stdin: "3\nfused 120 80 0.6 9\nband 120 80 0.012 12\nridge 120 80 1.5 1000\n",
          expected:
            "fused: intensity=66.667 ridge=1.500 bound=compute time_ms=5.000 util=1.000\nband: intensity=1.000 ridge=1.500 bound=bandwidth time_ms=0.150 util=0.667\nridge: intensity=1.500 ridge=1.500 bound=compute time_ms=12.500 util=1.000\ntotal_ms: 17.650\n",
        },
      ],
    },
    quiz: [
      {
        q: "同一算子原来在 A 卡上计算受限，换到算力提升四倍、带宽不变的 B 卡后变成带宽受限，最直接的解释是什么？",
        options: [
          "算子的算术强度在 B 卡上变小了",
          "B 卡的脊点变大，算子强度落在脊点左侧",
          "B 卡的内存延迟变低",
          "B 卡的编译优化更差",
        ],
        answer: 1,
        explanation:
          "脊点等于峰值算力除以峰值带宽。算力涨四倍、带宽不变，脊点上移为原来的四倍；算子的算术强度不变，于是从脊点右侧落到左侧，耗时由带宽决定。",
      },
      {
        q: "估算算术强度时只统计输入张量、忽略中间结果写回与再读，会导致什么后果？",
        options: [
          "低估真实字节，高估强度，把带宽受限误判成计算受限",
          "高估真实字节，低估强度，把计算受限误判成带宽受限",
          "对判断没有影响，只会影响小数位",
          "只影响耗时，不影响受限类型",
        ],
        answer: 0,
        explanation:
          "真实流量包含读入、写出与融合前的中间张量。只算输入会低估字节，强度被抬高，算子看起来更靠右。按这种口径做 roofline，容易在真正带宽受限的算子上继续堆算力优化。",
      },
    ],
    interview: [
      {
        q: "请用 roofline 解释：为什么大语言模型 decode 阶段先撞带宽墙，而 prefill 阶段更容易吃满算力？",
        a: "prefill 一次处理整段 prompt，矩阵乘的 M 维是序列长度，权重与激活都能被大量复用，算术强度随 M 上升，通常落在脊点右侧，性能由算力决定。decode 每步只生成一个 token，M 等于 1，矩阵乘退化成 GEMV：读完整份权重只做一次乘加，强度接近 1，远低于脊点，时间约等于权重字节数除以实测带宽。于是 decode 的 token 速率上限基本是带宽除以模型字节数，与峰值算力关系不大。提高 batch 或把多个请求拼在一起，相当于提高 M、提高强度，才可能重新变成计算受限；权重量化则直接减少字节，抬高带宽侧的上限。",
      },
      {
        q: "如果实测性能只有 roofline 预测的三成，你会按什么顺序排查？",
        a: "先确认口径：预测里的峰算力、带宽是实测还是规格值，FLOPs 与字节是否按融合后的图统计，dtype 是否一致。然后看瓶颈归属：计算受限就查微内核效率、向量化宽度、线程数、依赖链与频率，确认是否真的跑在峰值频率上；带宽受限就查缓存行利用率、工作集是否超过末级缓存、是否存在写分配与 TLB 抖动。接着排除实现层问题：分支、锁竞争、线程迁移、NUMA 远端访问、内存分配与缺页。最后用性能计数器验证假设，而不是继续调参数。三成这种量级通常不是 roofline 失效，而是某一层出现了结构性浪费。",
      },
    ],
  },
  {
    id: "perf-bandwidth",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "P22 / 有效带宽",
    title: "有效带宽：缓存行、跨行元素与流量放大",
    subtitle: "带宽不是把字节数除以时间：没有用上的字节，也要从 DRAM 搬一遍。",
    difficulty: 3,
    minutes: 28,
    tags: ["bandwidth", "cache-line", "stride", "amplification", "访存受限"],
    objectives: [
      "区分理论带宽、可达带宽与有效带宽，并用缓存行利用率解释三者的差距",
      "对任意步长与对齐的遍历，统计真实触及的缓存行数与流量放大倍数",
      "估算访存受限算子的耗时下界，并判断该改布局、改分块还是改融合",
    ],
    concepts: [
      {
        type: "p",
        text: "带宽有三个口径：规格书上的理论峰值、streaming 基准测出的可达带宽、以及某个算子实际完成的有效带宽。有效带宽等于有用字节除以耗时，它把缓存行浪费、跨行访问、写分配、页缺失全部算了进去，因此永远低于可达带宽。优化访存受限算子，本质是把有效带宽推向可达带宽。",
      },
      {
        type: "p",
        text: "内存系统以缓存行为单位搬运数据，典型大小是 64 字节，部分平台是 128 字节。哪怕只读一个 4 字节整数，DRAM 也要把整行取回。连续访问能把一行里的每个字节都用上，步长访问则只用到其中一小段，剩余部分白搬。",
      },
      {
        type: "code",
        title: "一次元素访问可能触及两行",
        code: `const std::size_t start = base + i * stride;
const std::size_t first = start / line_bytes;
const std::size_t last  = (start + elem_bytes - 1) / line_bytes;

// first 与 last 之间的每一行都要计入流量；
// 元素未对齐时 last 可能等于 first + 1。`,
      },
      {
        type: "table",
        headers: ["访问模式（64 字节行）", "每行有效字节", "行利用率"],
        rows: [
          ["连续 8 字节元素", "64", "100%"],
          ["步长 16、8 字节元素", "32", "50%"],
          ["步长 32、8 字节元素", "16", "25%"],
          ["步长 64、8 字节元素", "8", "12.5%"],
          ["16 字节元素横跨两行", "8（每行）", "12.5%"],
        ],
      },
      {
        type: "p",
        text: "元素未按自身大小对齐时，一个元素可能横跨两行。base 偏移 60、元素 8 字节，就同时占用第 0 行的 4 字节与第 1 行的 4 字节，一次逻辑访问变成两次行事务。分配器通常保证 8 或 16 字节对齐，但切片、打包、协议头偏移都会破坏这个前提。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别用元素个数乘元素大小当流量",
        text: "在步长访问下，这种算法会低估几倍到几十倍的字节数。容量规划与 roofline 必须用真实触及的缓存行数乘行大小，否则带宽预算会做得过于乐观。",
      },
      {
        type: "p",
        text: "写流量还有额外一层：多数 CPU 对普通写采用写分配，先把整行读进来再修改，于是一次写产生一次读加一次写；只有整行写满或使用 non-temporal store 时才可能避免。做带宽账本时，写不能简单按字节数记一次。",
      },
      {
        type: "p",
        text: "测可达带宽要用远大于末级缓存的数组、足够长的循环、多线程压满内存控制器。只读、只写与拷贝三种模式的数值不同：拷贝同时占用读写方向，通常低于纯读。报告时要写清模式、线程数、数组大小与编译选项，否则数字无法比较。",
      },
      {
        type: "p",
        text: "访存受限算子的时间下界等于真实流量除以可达带宽，与算力无关。逐元素算子、LayerNorm、Softmax、decode 阶段的 GEMV 都属于这一类。把它们的 FLOPs 压到零也不会更快，只有减少字节或提高行利用率才有收益。",
      },
      {
        type: "table",
        headers: ["优化", "作用", "代价"],
        rows: [
          ["算子融合", "去掉中间张量的写回与再读", "寄存器压力上升"],
          ["权重量化", "f32 变 int8，字节降到四分之一", "精度损失与反量化开销"],
          ["布局转换", "把步长访问变成连续访问", "一次额外的全量搬运"],
          ["分块", "让复用留在缓存", "工作集与边界处理变复杂"],
          ["non-temporal store", "避免写分配带来的读", "需要对齐与整行写"],
        ],
      },
      {
        type: "p",
        text: "存储层级之间带宽差一个数量级：L1 每周期可读几十字节，L2 低数倍，DRAM 再低一个量级，NPU 的片上 SRAM 也有自己的口径。同一段代码，工作集在 L2 内与在 DRAM 里，roofline 的斜率完全不同。讨论带宽必须说明是哪一层。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用计数器验证瓶颈",
        text: "看 memory throughput、cache miss 与 stall 原因，别只盯 wall time。有效带宽上不去时，计数器会告诉你问题在行利用率、写分配还是 TLB。",
      },
      {
        type: "p",
        text: "多线程并不等于带宽线性扩展。所有核心共享内存控制器，单线程已经打满带宽时，加线程只会增加排队与抖动；反过来，单线程因延迟受限没打满带宽，多线程才能提升。判断依据是单线程有效带宽与可达带宽的比值。",
      },
    ],
    deepDive: [
      { type: "h", text: "decode 为什么先撞带宽墙" },
      {
        type: "p",
        text: "自回归生成每步只处理一个 token，权重矩阵乘退化为 GEMV：读完整份权重，只做一次乘加，算术强度接近 1。以 70 亿参数的 int8 模型为例，权重约 7 GB，按 50 GB/s 的有效带宽，仅读权重就要 140 毫秒，对应每秒约 7 个 token。算力再强也帮不上忙，除非提高 batch 让同一份权重服务多个 token。",
      },
      {
        type: "list",
        items: [
          "用实测可达带宽而不是规格带宽估算 token 速率上限。",
          "提高 batch 或拼接请求，让同一份权重复用更多次。",
          "KV cache 的读写流量单独记账，它随上下文长度线性增长。",
        ],
      },
    ],
    exercise: {
      title: "缓存行流量账本",
      brief:
        "给定缓存行大小、可达带宽与一次固定步长的遍历，统计真正触及的缓存行数量、真实流量、流量放大倍数、行利用率与耗时下界。",
      requirements: [
        "第一行读取 line_bytes 与 bw_gbs",
        "第二行读取 count elem_bytes stride_bytes base_offset",
        "第 i 个元素覆盖 [base_offset + i × stride_bytes, base_offset + i × stride_bytes + elem_bytes)",
        "元素可能横跨两行，被覆盖到的不同缓存行都要计入",
        "输出 lines、traffic_bytes = lines × line_bytes、useful_bytes = count × elem_bytes",
        "再输出 amplification = traffic / useful、efficiency = useful / traffic、time_us = traffic / (bw_gbs × 1000)",
        "整数字段按整数输出，三个小数字段保留三位小数",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    std::size_t line_bytes = 0;
    double bw_gbs = 0.0;
    if (!(std::cin >> line_bytes >> bw_gbs)) return 0;

    std::size_t count = 0;
    std::size_t elem_bytes = 0;
    std::size_t stride_bytes = 0;
    std::size_t base_offset = 0;
    if (!(std::cin >> count >> elem_bytes >> stride_bytes >> base_offset)) return 0;
    if (line_bytes == 0 || count == 0 || elem_bytes == 0) return 0;

    std::vector<std::size_t> touched;
    touched.reserve(count * 2);

    // TODO: 对每个元素算出起始行与结束行，把区间内的行号全部压入 touched，
    // 排序去重后得到真实行数。

    const std::size_t lines = touched.size();
    const std::size_t traffic = lines * line_bytes;
    const std::size_t useful = count * elem_bytes;

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "lines: " << lines << '\\n';
    std::cout << "traffic_bytes: " << traffic << '\\n';
    std::cout << "useful_bytes: " << useful << '\\n';
    std::cout << "amplification: " << 0.0 << '\\n';
    std::cout << "efficiency: " << 0.0 << '\\n';
    std::cout << "time_us: " << 0.0 << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    std::size_t line_bytes = 0;
    double bw_gbs = 0.0;
    if (!(std::cin >> line_bytes >> bw_gbs)) return 0;

    std::size_t count = 0;
    std::size_t elem_bytes = 0;
    std::size_t stride_bytes = 0;
    std::size_t base_offset = 0;
    if (!(std::cin >> count >> elem_bytes >> stride_bytes >> base_offset)) return 0;
    if (line_bytes == 0 || count == 0 || elem_bytes == 0) return 0;

    std::vector<std::size_t> touched;
    touched.reserve(count * 2);
    for (std::size_t i = 0; i < count; ++i) {
        const std::size_t start = base_offset + i * stride_bytes;
        const std::size_t first = start / line_bytes;
        const std::size_t last = (start + elem_bytes - 1) / line_bytes;
        for (std::size_t line = first; line <= last; ++line) {
            touched.push_back(line);
        }
    }
    std::sort(touched.begin(), touched.end());
    touched.erase(std::unique(touched.begin(), touched.end()), touched.end());

    const std::size_t lines = touched.size();
    const std::size_t traffic = lines * line_bytes;
    const std::size_t useful = count * elem_bytes;

    const double amplification =
        static_cast<double>(traffic) / static_cast<double>(useful);
    const double efficiency =
        static_cast<double>(useful) / static_cast<double>(traffic);
    const double time_us =
        static_cast<double>(traffic) / (bw_gbs * 1000.0);

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "lines: " << lines << '\\n';
    std::cout << "traffic_bytes: " << traffic << '\\n';
    std::cout << "useful_bytes: " << useful << '\\n';
    std::cout << "amplification: " << amplification << '\\n';
    std::cout << "efficiency: " << efficiency << '\\n';
    std::cout << "time_us: " << time_us << '\\n';
    return 0;
}`,
      hint: "第 i 个元素的起点是 base + i × stride，覆盖 [start, start + elem)。起始行是 start / line，结束行是 (start + elem − 1) / line，两者都算；元素小于一行时最多占两行。把所有行号排序去重，数量乘行大小就是真实流量。耗时换算记住 1 GB/s 等于每纳秒 1 字节，所以字节数除以 bw 得到纳秒，再除以 1000 得到微秒。",
      success:
        "你已经能把一次遍历翻译成真实的缓存行流量，并量化行利用率与时间下界。下一步，把这些耗时放回调用树，用剖析器找出到底哪一段值得优化。",
      tests: [
        {
          name: "连续紧凑访问",
          stdin: "64 50\n16 8 8 0\n",
          expected:
            "lines: 2\ntraffic_bytes: 128\nuseful_bytes: 128\namplification: 1.000\nefficiency: 1.000\ntime_us: 0.003\n",
        },
        {
          name: "步长 32 的稀疏访问",
          stdin: "64 50\n8 8 32 0\n",
          expected:
            "lines: 4\ntraffic_bytes: 256\nuseful_bytes: 64\namplification: 4.000\nefficiency: 0.250\ntime_us: 0.005\n",
        },
        {
          name: "未对齐元素横跨两行",
          stdin: "64 25\n4 16 16 56\n",
          expected:
            "lines: 2\ntraffic_bytes: 128\nuseful_bytes: 64\namplification: 2.000\nefficiency: 0.500\ntime_us: 0.005\n",
        },
        {
          name: "综合：十万个半行对齐元素",
          stdin: "64 50\n100000 4 8 60\n",
          expected:
            "lines: 12501\ntraffic_bytes: 800064\nuseful_bytes: 400000\namplification: 2.000\nefficiency: 0.500\ntime_us: 16.001\n",
        },
        {
          name: "综合：跨两行的大行宽与长步长",
          stdin: "128 40\n250000 8 64 0\n",
          expected:
            "lines: 125000\ntraffic_bytes: 16000000\nuseful_bytes: 2000000\namplification: 8.000\nefficiency: 0.125\ntime_us: 400.000\n",
        },
      ],
    },
    quiz: [
      {
        q: "缓存行 64 字节、元素 4 字节且步长为 64 字节时，每行的有效利用率是多少？",
        options: ["100%", "50%", "25%", "6.25%"],
        answer: 3,
        explanation:
          "每个元素独占一行，只用到 4 个字节，64 字节里有效比例是 4/64，即 6.25%。流量放大 16 倍，有效带宽只有可达带宽的十六分之一。",
      },
      {
        q: "对一块从未写过的内存做普通写，为什么可能产生额外的读流量？",
        options: [
          "编译器会先读一遍做类型检查",
          "写分配策略先把整行读入缓存，再修改其中的字节",
          "操作系统要求写前校验",
          "只有使用 non-temporal store 才会额外读",
        ],
        answer: 1,
        explanation:
          "多数 CPU 的普通写采用写分配：目标行不在缓存时先取回整行，再合并写入，于是一次写变成一次读加一次写。整行写满或使用 non-temporal store 时才可能避免这次读。",
      },
    ],
    interview: [
      {
        q: "一个逐元素算子的实测有效带宽只有可达带宽的三成，你会怎么定位并改善？",
        a: "先确认三成是按有用字节还是真实流量算的：如果按有用字节算，可能只是缓存行利用率低，真实流量其实已经打满可达带宽。用计数器看 memory throughput 与 cache miss，区分是行利用率、写分配还是 TLB 问题。若是步长访问，优先改布局或把相邻算子融合，让访问连续；若元素跨行，检查切片与打包是否破坏了对齐，必要时补齐 padding。写方向考虑整行写或 non-temporal store，避免写分配。再检查线程数与 NUMA：单线程延迟受限没打满带宽时加线程有效，已经打满时加线程只会抖动。最后确认工作集是否超过末级缓存，超过时任何复用都回落到 DRAM，需要分块把工作集压回缓存。",
      },
      {
        q: "为什么用元素个数乘元素大小估算访存流量会出错？请给出一个具体例子。",
        a: "因为内存以缓存行为单位搬运，不是以元素为单位。8 字节元素、步长 64 字节、64 字节缓存行时，按元素算每次 8 字节，实际每次都独占一整行 64 字节，真实流量是估算值的 8 倍；如果元素还跨行，放大倍数更高。反过来，多个连续元素共享同一行时，按元素算又是对的。正确做法是统计被覆盖到的不同缓存行数乘行大小，再叠加写分配的额外读。这个差异会直接改变 roofline 判断：估算看起来计算受限的算子，按真实流量可能早已带宽受限。",
      },
    ],
  },
  {
    id: "runtime-profiler",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "P23 / 运行期剖析",
    title: "运行期剖析：自耗时、调用树与 Amdahl 上限",
    subtitle: "剖析器给的是采样，不是真相；把自耗时和包含时间分开，才知道该改哪一行。",
    difficulty: 3,
    minutes: 30,
    tags: ["profiler", "self-time", "inclusive-time", "call-tree", "amdahl"],
    objectives: [
      "区分自耗时与包含时间，说明为什么包含时间相加会超过总时长",
      "从调用树聚合热点，按自耗时排序并计算前三项覆盖率",
      "用 Amdahl 定律估算消除热点后的加速上限，判断优化是否值得",
    ],
    concepts: [
      {
        type: "p",
        text: "剖析器分两类：采样型按固定频率抓调用栈，开销小、统计意义强，但看不到短于采样周期的函数；插桩型在每个函数入口出口打点，调用次数与耗时精确，却有明显开销，还会改变内联与缓存行为。看绝对数值之前，先确认数据来自哪一类。",
      },
      {
        type: "p",
        text: "自耗时是函数自身指令消耗的时间，不含它调用的子函数；包含时间是它加上所有子孙的时间。自耗时可以沿调用树相加得到总时长，包含时间不能：同一个叶子会被每一层祖先重复计入。",
      },
      {
        type: "code",
        title: "两种口径的关系",
        code: `inclusive(node) = self(node) + Σ inclusive(child)
total           = inclusive(root)
Σ self(node)    = total

// 包含时间沿调用链重复计入，全部相加会大于 total。`,
      },
      {
        type: "table",
        headers: ["节点", "自耗时（微秒）", "包含时间（微秒）"],
        rows: [
          ["main", "20", "1000"],
          ["decode", "300", "980"],
          ["gemm", "600", "600"],
          ["softmax", "80", "380"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "包含时间不能用来算占比",
        text: "把所有函数的包含时间相加会得到远大于总时长的数字，这不是剖析器出错，而是调用链重复计入。覆盖率与占比只能用自耗时；包含时间适合判断某个子系统整体占多少。",
      },
      {
        type: "p",
        text: "火焰图的宽度对应采样占比，纵向是调用栈。一个函数框里若没有子框，它的宽度就是自耗时；有子框时，自耗时只是自己那一小段，剩余宽度由子函数贡献。看火焰图找优化点，要找宽且没有子框的帧，或者自身明显很宽的帧。",
      },
      {
        type: "p",
        text: "按自耗时排序回答改哪里最快见效，按包含时间排序回答哪个子系统值得重构。两者结合：包含时间高、自耗时低的节点说明它只是入口，真正的工作在下面；包含时间与自耗时都高的节点才是既复杂又热的地方。",
      },
      {
        type: "p",
        text: "总成本等于调用次数乘单次成本。优化有两条路：降低单次成本，例如算法、向量化、减少分支；或减少调用次数，例如缓存、批量、消除重复计算。剖析器给出的调用次数与总耗时能直接算出平均单次成本，避免只盯百分比而忽略调用次数增长。",
      },
      {
        type: "p",
        text: "Amdahl 定律：若被优化部分占总时间的比例为 f，该部分局部加速比为 s，整体加速比是 1 / ((1 − f) + f / s)。完全消除热点相当于 s 趋于无穷，上限是 1 / (1 − f)。f 为 0.4 时上限只有 1.67 倍，这就是优化前要先确认热点占比的原因。",
      },
      {
        type: "code",
        title: "Amdahl 与上限",
        code: `double amdahl(double f, double s) {
    return 1.0 / ((1.0 - f) + f / s);
}

double ceiling(double f) {
    return 1.0 / (1.0 - f);
}`,
      },
      {
        type: "p",
        text: "剖析本身有偏差：采样频率决定能看见多短的函数；内联会让多个逻辑函数合并成一个符号；缺少调试信息时栈无法符号化，热点会被归到未知地址；优化级别不同，代码布局与内联决策也不同。对比两次剖析结果之前，先固定构建配置与输入。",
      },
      {
        type: "table",
        headers: ["工具", "特点", "适用场景"],
        rows: [
          ["perf", "采样，Linux 全栈，可配 FlameGraph", "线上与本地 CPU 热点"],
          ["Instruments", "采样与内存分析，图形化", "macOS 与 iOS"],
          ["simpleperf", "Android 原生采样", "端侧 CPU 剖析"],
          ["Tracy", "帧级时间线与锁分析", "实时渲染与任务流水"],
          ["gprof", "插桩调用图，开销较大", "函数级调用关系"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先分解端到端，再深入算子",
        text: "把一次推理拆成预处理、算子、后处理，确认时间花在哪一段，再进入算子内部。直接上指令级剖析，容易在错误的地方做精细优化。",
      },
    ],
    deepDive: [
      { type: "h", text: "从采样分布到可执行的优化清单" },
      {
        type: "p",
        text: "采样给出的是统计分布，不是因果。一个函数自耗时高，可能是它自己算得多，也可能是它访问的数据不在缓存、每次都要等内存。把剖析结果与硬件计数器、输入形状、batch 大小放在一起看，才能区分算得慢与等得久。",
      },
      {
        type: "list",
        items: [
          "固定构建配置、输入形状与线程数，再对比两次剖析结果。",
          "先做端到端分解，确认热点段落，再下钻到函数与指令。",
          "用 Amdahl 上限排序：占比低于一成的热点，优化收益天然有限。",
        ],
      },
    ],
    exercise: {
      title: "从调用树聚合热点",
      brief:
        "读取一棵调用树的节点，父子关系由父节点 id 给出，每个节点带自耗时与调用次数。计算每个节点的包含时间与占比，按自耗时排序列出，并给出热点、前三项覆盖率与 Amdahl 上限。",
      requirements: [
        "第一行读 n，随后 n 行读取 id parent name self_us calls；parent 为 -1 表示根节点",
        "包含时间 = 自耗时 + 所有子节点包含时间之和，总时长取根节点的包含时间",
        "按自耗时降序、名字升序、id 升序排列所有节点",
        "每个节点输出 name: incl_us=… incl_pct=… self_us=… self_pct=… calls=…，百分比保留三位小数",
        "随后输出 total_us、nodes、hot_self、top3_self 与 speedup_if_removed",
        "top3_self 为自耗时最高的三个节点占比之和；热点占满 100% 时 speedup_if_removed 输出 inf",
      ],
      starter: `#include <algorithm>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>

struct Node {
    int id = 0;
    int parent = -1;
    std::string name;
    long long self_us = 0;
    long long calls = 0;
    long long incl_us = 0;
    std::vector<int> children;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    if (n <= 0) return 0;

    std::vector<Node> nodes(static_cast<std::size_t>(n));
    int root = -1;
    for (int i = 0; i < n; ++i) {
        std::cin >> nodes[i].id >> nodes[i].parent >> nodes[i].name
                 >> nodes[i].self_us >> nodes[i].calls;
        if (nodes[i].parent == -1) root = i;
    }
    if (root < 0) return 0;

    // TODO: 按 parent 建立 children；再从根做先序遍历，
    // 逆序累加出每个节点的包含时间；最后按自耗时排序输出。

    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>

struct Node {
    int id = 0;
    int parent = -1;
    std::string name;
    long long self_us = 0;
    long long calls = 0;
    long long incl_us = 0;
    std::vector<int> children;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    if (n <= 0) return 0;

    std::vector<Node> nodes(static_cast<std::size_t>(n));
    int root = -1;
    for (int i = 0; i < n; ++i) {
        std::cin >> nodes[static_cast<std::size_t>(i)].id
                 >> nodes[static_cast<std::size_t>(i)].parent
                 >> nodes[static_cast<std::size_t>(i)].name
                 >> nodes[static_cast<std::size_t>(i)].self_us
                 >> nodes[static_cast<std::size_t>(i)].calls;
        if (nodes[static_cast<std::size_t>(i)].parent == -1) root = i;
    }
    if (root < 0) return 0;

    for (int i = 0; i < n; ++i) {
        const int parent = nodes[static_cast<std::size_t>(i)].parent;
        if (parent == -1) continue;
        for (int j = 0; j < n; ++j) {
            if (nodes[static_cast<std::size_t>(j)].id == parent) {
                nodes[static_cast<std::size_t>(j)].children.push_back(i);
                break;
            }
        }
    }

    std::vector<int> stack;
    stack.push_back(root);
    std::vector<int> preorder;
    while (!stack.empty()) {
        const int v = stack.back();
        stack.pop_back();
        preorder.push_back(v);
        for (int child : nodes[static_cast<std::size_t>(v)].children) {
            stack.push_back(child);
        }
    }
    for (auto it = preorder.rbegin(); it != preorder.rend(); ++it) {
        const int v = *it;
        long long inclusive = nodes[static_cast<std::size_t>(v)].self_us;
        for (int child : nodes[static_cast<std::size_t>(v)].children) {
            inclusive += nodes[static_cast<std::size_t>(child)].incl_us;
        }
        nodes[static_cast<std::size_t>(v)].incl_us = inclusive;
    }

    const long long total_us = nodes[static_cast<std::size_t>(root)].incl_us;

    std::vector<int> order(static_cast<std::size_t>(n));
    std::iota(order.begin(), order.end(), 0);
    std::sort(order.begin(), order.end(), [&nodes](int a, int b) {
        const Node& left = nodes[static_cast<std::size_t>(a)];
        const Node& right = nodes[static_cast<std::size_t>(b)];
        if (left.self_us != right.self_us) return left.self_us > right.self_us;
        if (left.name != right.name) return left.name < right.name;
        return left.id < right.id;
    });

    std::cout << std::fixed << std::setprecision(3);
    for (int index : order) {
        const Node& node = nodes[static_cast<std::size_t>(index)];
        const double incl_pct = total_us == 0
            ? 0.0
            : 100.0 * static_cast<double>(node.incl_us) / static_cast<double>(total_us);
        const double self_pct = total_us == 0
            ? 0.0
            : 100.0 * static_cast<double>(node.self_us) / static_cast<double>(total_us);
        std::cout << node.name << ": incl_us=" << node.incl_us
                  << " incl_pct=" << incl_pct
                  << " self_us=" << node.self_us
                  << " self_pct=" << self_pct
                  << " calls=" << node.calls << '\\n';
    }

    const Node& hot = nodes[static_cast<std::size_t>(order.front())];
    const double hot_pct = total_us == 0
        ? 0.0
        : 100.0 * static_cast<double>(hot.self_us) / static_cast<double>(total_us);

    long long top3_us = 0;
    const int top_limit = std::min(3, static_cast<int>(order.size()));
    for (int i = 0; i < top_limit; ++i) {
        top3_us += nodes[static_cast<std::size_t>(order[static_cast<std::size_t>(i)])].self_us;
    }
    const double top3_pct = total_us == 0
        ? 0.0
        : 100.0 * static_cast<double>(top3_us) / static_cast<double>(total_us);

    std::cout << "total_us: " << total_us << '\\n';
    std::cout << "nodes: " << n << '\\n';
    std::cout << "hot_self: " << hot.name << ' ' << hot_pct << "%\\n";
    std::cout << "top3_self: " << top3_pct << "%\\n";
    if (total_us > 0 && hot.self_us == total_us) {
        std::cout << "speedup_if_removed: inf\\n";
    } else if (total_us > 0) {
        const double fraction =
            static_cast<double>(hot.self_us) / static_cast<double>(total_us);
        std::cout << "speedup_if_removed: " << 1.0 / (1.0 - fraction) << '\\n';
    } else {
        std::cout << "speedup_if_removed: 0.000\\n";
    }
    return 0;
}`,
      hint: "先建立 children 列表，再从根做一次先序遍历；把先序序列反过来遍历，就能保证处理某个节点时它的所有子节点都已经算完包含时间。总时长取根节点的包含时间，它等于所有节点自耗时之和。排序键是自耗时降序、名字升序、id 升序。Amdahl 用热点自耗时占总时长的比例，占满 100% 时分母为零，约定输出 inf。",
      success:
        "你能把调用树、自耗时与包含时间分开看，并用 Amdahl 上限判断一次优化值不值得做。roofline、带宽与剖析三件工具配齐，系统级推理优化就有了可验证的闭环。",
      tests: [
        {
          name: "三层调用树",
          stdin: "4\n0 -1 main 100 1\n1 0 gemm 400 2\n2 1 pack 100 2\n3 0 relu 200 3\n",
          expected:
            "gemm: incl_us=500 incl_pct=62.500 self_us=400 self_pct=50.000 calls=2\nrelu: incl_us=200 incl_pct=25.000 self_us=200 self_pct=25.000 calls=3\nmain: incl_us=800 incl_pct=100.000 self_us=100 self_pct=12.500 calls=1\npack: incl_us=100 incl_pct=12.500 self_us=100 self_pct=12.500 calls=2\ntotal_us: 800\nnodes: 4\nhot_self: gemm 50.000%\ntop3_self: 87.500%\nspeedup_if_removed: 2.000\n",
        },
        {
          name: "单链调用",
          stdin: "3\n0 -1 a 50 1\n1 0 b 30 4\n2 1 c 20 10\n",
          expected:
            "a: incl_us=100 incl_pct=100.000 self_us=50 self_pct=50.000 calls=1\nb: incl_us=50 incl_pct=50.000 self_us=30 self_pct=30.000 calls=4\nc: incl_us=20 incl_pct=20.000 self_us=20 self_pct=20.000 calls=10\ntotal_us: 100\nnodes: 3\nhot_self: a 50.000%\ntop3_self: 100.000%\nspeedup_if_removed: 2.000\n",
        },
        {
          name: "零自耗时的中间节点",
          stdin: "4\n10 -1 root 0 1\n11 10 mid 0 5\n12 11 leaf 600 5\n13 10 other 400 2\n",
          expected:
            "leaf: incl_us=600 incl_pct=60.000 self_us=600 self_pct=60.000 calls=5\nother: incl_us=400 incl_pct=40.000 self_us=400 self_pct=40.000 calls=2\nmid: incl_us=600 incl_pct=60.000 self_us=0 self_pct=0.000 calls=5\nroot: incl_us=1000 incl_pct=100.000 self_us=0 self_pct=0.000 calls=1\ntotal_us: 1000\nnodes: 4\nhot_self: leaf 60.000%\ntop3_self: 100.000%\nspeedup_if_removed: 2.500\n",
        },
        {
          name: "综合：六节点推理流水",
          stdin:
            "6\n0 -1 infer 120 1\n1 0 attn 380 8\n2 1 softmax 90 8\n3 0 mlp 310 8\n4 3 gemm 260 16\n5 3 gelu 50 8\n",
          expected:
            "attn: incl_us=470 incl_pct=38.843 self_us=380 self_pct=31.405 calls=8\nmlp: incl_us=620 incl_pct=51.240 self_us=310 self_pct=25.620 calls=8\ngemm: incl_us=260 incl_pct=21.488 self_us=260 self_pct=21.488 calls=16\ninfer: incl_us=1210 incl_pct=100.000 self_us=120 self_pct=9.917 calls=1\nsoftmax: incl_us=90 incl_pct=7.438 self_us=90 self_pct=7.438 calls=8\ngelu: incl_us=50 incl_pct=4.132 self_us=50 self_pct=4.132 calls=8\ntotal_us: 1210\nnodes: 6\nhot_self: attn 31.405%\ntop3_self: 78.512%\nspeedup_if_removed: 1.458\n",
        },
        {
          name: "综合：自耗时全部集中在叶子",
          stdin: "4\n0 -1 launch 0 1\n1 0 engine 0 1\n2 1 kernel 850 10\n3 0 wait 0 2\n",
          expected:
            "kernel: incl_us=850 incl_pct=100.000 self_us=850 self_pct=100.000 calls=10\nengine: incl_us=850 incl_pct=100.000 self_us=0 self_pct=0.000 calls=1\nlaunch: incl_us=850 incl_pct=100.000 self_us=0 self_pct=0.000 calls=1\nwait: incl_us=0 incl_pct=0.000 self_us=0 self_pct=0.000 calls=2\ntotal_us: 850\nnodes: 4\nhot_self: kernel 100.000%\ntop3_self: 100.000%\nspeedup_if_removed: inf\n",
        },
      ],
    },
    quiz: [
      {
        q: "为什么把每个函数的包含时间相加会超过程序总时长？",
        options: [
          "因为剖析器的时钟不准",
          "因为同一条调用链上的祖先会重复计入子孙的时间",
          "因为自耗时被算了两次",
          "因为采样会随机丢弃样本",
        ],
        answer: 1,
        explanation:
          "包含时间从根到叶逐层累加，同一个叶子的耗时会被每一层祖先各算一次。只有自耗时沿调用树相加才等于总时长；包含时间适合看子系统占比，不能求和。",
      },
      {
        q: "热点占总时长 40%，把它完全消除后，Amdahl 给出的整体加速比上限是多少？",
        options: ["1.40 倍", "1.67 倍", "2.50 倍", "4.00 倍"],
        answer: 1,
        explanation:
          "完全消除相当于该部分加速比趋于无穷，上限是 1 / (1 − 0.4)，约等于 1.667。剩余 60% 的时间无法被这项优化影响，所以上限达不到 2 倍。",
      },
    ],
    interview: [
      {
        q: "采样剖析与插桩剖析各有什么偏差？做性能对比时你会如何控制这些偏差？",
        a: "采样剖析按固定频率抓栈，偏差来自采样周期与样本量：短于周期的函数可能完全看不到，样本太少时百分比抖动大，频率越高开销越大且越容易偏向热点。插桩剖析在每个函数入口出口打点，调用次数精确，但插桩本身增加开销，改变内联与代码布局，递归与短小高频函数会被显著放大。控制方法：固定构建配置、优化级别与输入；采样剖析保证足够长的运行时间与足够的样本，并多次取中位数；插桩剖析只用于相对比较，不把绝对耗时当真实值；两者结论冲突时，用硬件计数器或分阶段计时交叉验证。最终目标不是得到一个精确数字，而是确认热点位置与优化收益是否稳定。",
      },
      {
        q: "拿到一棵调用树，你如何决定先优化哪个节点？请结合自耗时、包含时间与 Amdahl 说明。",
        a: "先看自耗时排序确定直接可改的工作：自耗时高且调用次数多的叶子通常收益最快。再用包含时间判断子系统边界：包含时间高但自耗时低的节点只是入口，真正的工作在它的子树里，应该往下钻而不是改它本身。然后算 Amdahl 上限：热点自耗时占总时长比例 f 决定完全消除后的上限 1/(1−f)，如果 f 只有一成，即使做到极致也只有约 1.11 倍，不值得投入。还要看单次成本与调用次数：单次已经接近硬件下限时，优化方向应转向减少调用或批量合并。最后确认这个热点是否由输入分布造成，避免针对某个特殊 shape 过拟合。",
      },
    ],
  },
];
