// Native Lab · 端侧推理扩建 I 卷：分块注意力、掩码语义与分页 KV Cache
// 三课均归入 curriculum.js 的 inference-systems（系统级推理优化）。
// 纯 C++20、stdin/stdout、确定性输入，无第三方依赖，示例统一使用普通双引号。

export const INFERENCE_LAB_PLUS2_I_LESSONS = [
  {
    id: "attention-flash",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "P16 / 注意力分块",
    title: "FlashAttention：分块在线 Softmax",
    subtitle: "不物化 S×S 矩阵，把 softmax 拆成可以流式累加的三个状态。",
    difficulty: 3,
    minutes: 26,
    tags: [
      "FlashAttention",
      "online-softmax",
      "tiling",
      "attention",
      "decode"
    ],
    objectives: [
      "写出在线 Softmax 的 m、l、acc 三状态递推，并解释重标定为什么不会改变结果",
      "按块大小 B 切分 KV，说明块大小与片上缓存、访存事务的关系",
      "判断哪些块可以整块跳过，并指出全屏蔽块会让递推产生 NaN"
    ],
    concepts: [
      {
        type: "p",
        text: "朴素的 scaled dot-product attention 先把 QKᵀ 整块算出来，softmax 之后再乘 V，中间那张 S×S 矩阵必须落到 HBM。S = 4096 时，单头 float32 就是 64 MB，读一遍写一遍的代价远超乘加本身。FlashAttention 没有换数学，只换了计算顺序：把 K、V 沿序列切成能放进片上缓存的块，每来一块就立刻算分、归一化、累加到输出，注意力矩阵从头到尾都不被物化。"
      },
      {
        type: "h",
        text: "在线 Softmax 的三步递推"
      },
      {
        type: "p",
        text: "整个循环只维护三个状态：running max m、running sum l、输出累加器 acc（长度 d）。对第 t 个 key，分数 s_t = q·k_t / √d。处理一个块时先求块内最大值 mb，再令 m' = max(m, mb)。旧状态是按 exp(m) 归一的，换到新基准 exp(m') 后必须同步缩放：correction = exp(m − m')，l ← l·correction，acc ← acc·correction；然后才累加新块，l ← l + Σ exp(s_t − m')，acc ← acc + Σ exp(s_t − m')·v_t。结束时 o = acc / l，与一次性算完整 softmax 的结果在数学上完全一致。"
      },
      {
        type: "code",
        title: "块循环与重标定",
        code: "double m = -std::numeric_limits<double>::infinity();\ndouble l = 0.0;\nstd::vector<double> acc(d, 0.0);\n\nfor (int begin = 0; begin < S; begin += B) {\n    const int end = std::min(begin + B, S);\n    double block_max = -std::numeric_limits<double>::infinity();\n    for (int t = begin; t < end; ++t) block_max = std::max(block_max, score(t));\n\n    const double new_max = std::max(m, block_max);\n    const double correction = std::exp(m - new_max);   // 首块为 0\n    l *= correction;\n    for (double& value : acc) value *= correction;\n\n    for (int t = begin; t < end; ++t) {\n        const double w = std::exp(score(t) - new_max);\n        l += w;\n        for (int j = 0; j < d; ++j) acc[j] += w * value(t, j);\n    }\n    m = new_max;\n}\n"
      },
      {
        type: "p",
        text: "首块的处理看起来像特例，其实不需要 if：m 的初值是 −∞，correction = exp(−∞ − m') = 0，l 与 acc 被清零正是想要的行为。真正的陷阱在反方向。如果某个块里所有分数都是 −∞（整块被掩码），m' 仍然是 −∞，correction 变成 exp(−∞ − (−∞))，IEEE 浮点下就是 NaN，一个块就能污染整条输出。全屏蔽块必须在进入递推之前整块跳过，或者把 m' 兜底成有限的哨兵值。"
      },
      {
        type: "table",
        headers: ["实现", "中间显存", "状态", "HBM 往返", "典型场景"],
        rows: [
          ["物化 S×S", "O(S²)", "完整 logits 与权重", "O(S²)", "训练、短序列"],
          ["单查询流式", "O(S)", "logits 数组", "O(S)", "decode 单步、CPU"],
          ["分块在线", "O(d)", "m、l、acc", "O(S·d) 每块一次", "长上下文、GPU"]
        ]
      },
      {
        type: "p",
        text: "块大小由片上缓存决定。一个 KV 块要占 2·B·d 个 float，B = 64、d = 128 时是 64 KB，已经超过多数 CPU 核 32 KB 的 L1D，只能落在 L2；B = 32 时降到 32 KB，才可能常驻 L1。块太小则循环开销与重标定次数上升，内存事务变碎；块太大则溢出缓存，退化成从 HBM 反复读。GPU 上这个值通常由 autotune 在 64 到 256 之间挑，还要按 head_dim 与 dtype 对齐。"
      },
      {
        type: "callout",
        tone: "warn",
        title: "重标定不是免费的",
        text: "每来一个块就要把 acc 的 d 个元素乘一次 correction。d = 128、S = 4096、B = 128 时是 32 次重标定、4096 次乘加，相对省下的 S² 次 HBM 往返可以忽略；但在短序列、小 head_dim 的端侧模型里，它可能占到几个百分点。若块内最大值单调不增，correction 恒为 1，可以跳过缩放。"
      },
      {
        type: "p",
        text: "decode 阶段是单查询，KV cache 按块给出，正好喂进同一套循环。PagedAttention 的物理块不连续，循环里要先查块表再 gather K/V；FlashDecoding 进一步把 KV 维切成若干段并行，每段各算一份 (m, l, acc)，最后归并。归并公式是重标定的直接推论：m = max(m1, m2)，l = l1·exp(m1 − m) + l2·exp(m2 − m)，acc 同理，所以分段顺序不影响结果。"
      },
      {
        type: "h",
        text: "因果掩码与跳块"
      },
      {
        type: "p",
        text: "causal 下第 s 个 query 只能看 0..s。把 KV 按块切开后，整块落在对角线以上的块完全不用算，可以整块跳过；只有跨对角线的块需要逐元素掩码。这样 QKᵀ 与 PV 的乘加都接近减半，省下的是真计算而不只是带宽。对角线块里的空行（query 的可见 key 为空）必须按全屏蔽行处理，否则又回到 NaN。"
      },
      {
        type: "p",
        text: "长序列的收益来自 IO 复杂度。物化版本的 HBM 往返是 O(S²)，分块在线版本是 O(S²·d²/M)，M 是片上缓存容量；d = 128、M = 100 KB 时 d²/M 约 0.16，相当于少了一个数量级的往返。代价是算术强度上升，GPU 上从 memory-bound 往 compute-bound 移动，CPU 上则取决于 L2 大小与预取是否跟得上。"
      },
      {
        type: "p",
        text: "验证等价性有两层。第一层看统计量：重标定之后 l 必须等于 Σ exp(s_t − m_final)，任何时刻都能用这个恒等式自检。第二层看输出：与朴素实现逐元素比较，float32 下差异应在 1e-5 量级，float64 下在 1e-12 量级；差异随 S 变大是正常的，因为累加顺序变了，但误差不应随时间漂移。"
      },
      {
        type: "callout",
        tone: "tip",
        title: "把 1/√d 预先乘进 q",
        text: "预先缩放比每次点积后再乘少一次标量乘，也能避免中间 logits 在低精度下越界。打印状态时记得 m 的初值是 −∞，直接输出会得到 inf 字样，日志与 JSON 都要特判。"
      }
    ],
    exercise: {
      title: "分块在线 Softmax 注意力",
      brief: "读取一个 query、S 个 key/value 与块大小 B，按块流式计算 scaled dot-product attention，输出最终的 running max、running sum 与输出向量。",
      requirements: [
        "读取 S、d、B，再读取 d 个 query 分量",
        "随后读取 S·d 个 K 与 S·d 个 V，均按 key 行优先",
        "分数为 s = (q·k) / √d，每 B 个 key 为一块依次处理",
        "每块先求块内最大，再令 m' = max(m, 块内最大)，用 exp(m − m') 缩放 l 与 acc",
        "输出 m=、l=、o= 三行，实数保留四位小数，o 的 d 个分量用空格分隔"
      ],
      starter: "#include <algorithm>\n#include <cmath>\n#include <cstddef>\n#include <iomanip>\n#include <iostream>\n#include <limits>\n#include <vector>\n\nint main() {\n    int S = 0, d = 0, B = 0;\n    if (!(std::cin >> S >> d >> B)) return 0;\n\n    std::vector<double> q(static_cast<std::size_t>(d));\n    for (double& value : q) std::cin >> value;\n\n    std::vector<double> K(static_cast<std::size_t>(S) * d);\n    for (double& value : K) std::cin >> value;\n\n    std::vector<double> V(static_cast<std::size_t>(S) * d);\n    for (double& value : V) std::cin >> value;\n\n    double m = -std::numeric_limits<double>::infinity();\n    double l = 0.0;\n    std::vector<double> acc(static_cast<std::size_t>(d), 0.0);\n\n    for (int begin = 0; begin < S; begin += B) {\n        // TODO: 用 1/sqrt(d) 算出本块每个 key 的分数，并找出块内最大值 block_max。\n        // TODO: 取 new_max = std::max(m, block_max)，用 correction = std::exp(m - new_max)\n        //       缩放 l 与 acc，再累加本块的贡献。\n        // TODO: 最后把 m 更新为 new_max。\n    }\n\n    std::cout << std::fixed << std::setprecision(4);\n    std::cout << \"m=\" << m << '\\n';\n    std::cout << \"l=\" << l << '\\n';\n    std::cout << \"o=\";\n    for (int j = 0; j < d; ++j) {\n        if (j != 0) std::cout << ' ';\n        std::cout << acc[static_cast<std::size_t>(j)] / l;\n    }\n    std::cout << '\\n';\n    return 0;\n}\n",
      solution: "#include <algorithm>\n#include <cmath>\n#include <cstddef>\n#include <iomanip>\n#include <iostream>\n#include <limits>\n#include <vector>\n\nint main() {\n    int S = 0, d = 0, B = 0;\n    if (!(std::cin >> S >> d >> B)) return 0;\n\n    std::vector<double> q(static_cast<std::size_t>(d));\n    for (double& value : q) std::cin >> value;\n\n    std::vector<double> K(static_cast<std::size_t>(S) * d);\n    for (double& value : K) std::cin >> value;\n\n    std::vector<double> V(static_cast<std::size_t>(S) * d);\n    for (double& value : V) std::cin >> value;\n\n    const double scale = 1.0 / std::sqrt(static_cast<double>(d));\n    const double neg_inf = -std::numeric_limits<double>::infinity();\n\n    double m = neg_inf;\n    double l = 0.0;\n    std::vector<double> acc(static_cast<std::size_t>(d), 0.0);\n\n    for (int begin = 0; begin < S; begin += B) {\n        const int end = std::min(begin + B, S);\n\n        double block_max = neg_inf;\n        std::vector<double> scores(static_cast<std::size_t>(end - begin));\n        for (int t = begin; t < end; ++t) {\n            double dot = 0.0;\n            for (int j = 0; j < d; ++j) {\n                dot += q[static_cast<std::size_t>(j)]\n                     * K[static_cast<std::size_t>(t) * d + j];\n            }\n            scores[static_cast<std::size_t>(t - begin)] = dot * scale;\n            block_max = std::max(block_max, scores[static_cast<std::size_t>(t - begin)]);\n        }\n\n        const double new_max = std::max(m, block_max);\n        const double correction = std::exp(m - new_max);\n        l *= correction;\n        for (double& value : acc) value *= correction;\n\n        for (int t = begin; t < end; ++t) {\n            const double w =\n                std::exp(scores[static_cast<std::size_t>(t - begin)] - new_max);\n            l += w;\n            for (int j = 0; j < d; ++j) {\n                acc[static_cast<std::size_t>(j)] +=\n                    w * V[static_cast<std::size_t>(t) * d + j];\n            }\n        }\n        m = new_max;\n    }\n\n    std::cout << std::fixed << std::setprecision(4);\n    std::cout << \"m=\" << m << '\\n';\n    std::cout << \"l=\" << l << '\\n';\n    std::cout << \"o=\";\n    for (int j = 0; j < d; ++j) {\n        if (j != 0) std::cout << ' ';\n        std::cout << acc[static_cast<std::size_t>(j)] / l;\n    }\n    std::cout << '\\n';\n    return 0;\n}\n",
      hint: "块内先求最大分数，再取 m' = max(m, 块内最大)。correction = exp(m − m')，要让 l 与 acc 都在加新块之前乘，顺序反了就会把新贡献也缩掉。最后检查 o 的分量是否等于按 exp(s − m) 归一化的加权和。",
      success: "你已经手写出 FlashAttention 的核心循环：不物化 S×S 矩阵，也能和朴素实现逐元素对齐。下一课补上它绕不开的前置条件：掩码。",
      tests: [
        {
          name: "单块覆盖整个序列",
          stdin: "3 4 4\n2 0 0 0\n2 0 0 0 0 0 0 0 -2 0 0 0\n1 2 3 4 0 0 0 0 10 20 30 40\n",
          expected: "m=2.0000\nl=1.1537\no=1.0256 2.0512 3.0767 4.1023\n"
        },
        {
          name: "第二块抬高最大值触发重标定",
          stdin: "5 4 2\n2 0 0 0\n0 0 0 0 0 0 0 0 4 0 0 0 4 0 0 0 4 0 0 0\n1 0 0 0 0 1 0 0 3 0 0 0 0 0 3 0 0 0 0 5\n",
          expected: "m=4.0000\nl=3.0366\no=0.9940 0.0060 0.9879 1.6466\n"
        },
        {
          name: "块大小为 1 的逐 key 递推",
          stdin: "4 4 1\n2 0 0 0\n0 0 0 0 1 0 0 0 2 0 0 0 3 0 0 0\n1 0 0 0 0 2 0 0 0 0 3 0 0 0 0 4\n",
          expected: "m=3.0000\nl=1.5530\no=0.0321 0.1743 0.7106 2.5757\n"
        },
        {
          name: "综合：非整除块、八维头与负分数",
          stdin: "7 8 3\n1 2 3 4 1 2 3 4\n2 -1 0 1 3 -2 1 0 -3 1 2 -1 0 0 2 1 1 1 1 1 1 1 1 1 0 2 -2 1 -1 3 0 -3 5 -4 2 0 1 -1 2 2 -1 -1 -1 -1 -1 -1 -1 -1 3 0 0 1 2 -2 4 1\n1 2 3 4 5 6 7 8 8 7 6 5 4 3 2 1 -1 -2 -3 -4 -5 -6 -7 -8 2 0 2 0 2 0 2 0 0 1 0 1 0 1 0 1 9 -8 7 -6 5 -4 3 -2 1 1 1 1 1 1 1 1\n",
          expected: "m=7.4246\nl=1.9071\no=0.2811 -0.0103 -0.4806 -0.7721 -1.2423 -1.5338 -2.0041 -2.2955\n"
        },
        {
          name: "综合：全等分数退化为均匀加权",
          stdin: "4 4 3\n0 0 0 0\n0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0\n1 2 3 4 2 4 6 8 3 6 9 12 4 8 12 16\n",
          expected: "m=0.0000\nl=4.0000\no=2.5000 5.0000 7.5000 10.0000\n"
        }
      ]
    },
    deepDive: [
      {
        type: "h",
        text: "把重标定写成可归并的运算"
      },
      {
        type: "p",
        text: "设两段各自有 (m1, l1, acc1) 与 (m2, l2, acc2)。合并基准取 m = max(m1, m2)，则 l = l1·exp(m1 − m) + l2·exp(m2 − m)，acc = acc1·exp(m1 − m) + acc2·exp(m2 − m)。以 m1 = 2、l1 = 1.5、m2 = 5、l2 = 0.8 为例，m = 5，l = 1.5·e^(−3) + 0.8 ≈ 0.8747。这个运算满足结合律，所以可以顺序累加，也可以两两归并成树；并行实现里每个线程各持一份状态，最后按树归并即可，归并顺序不同只会带来浮点末位差异。"
      },
      {
        type: "p",
        text: "分块并行的代价是重复读 Q：FlashDecoding 把 KV 切成 P 段，每段都要读一遍 Q 与自己的 K/V 块，而 Q 只有 d 个元素，重复读几乎不影响带宽，所以它在 decode 这种极度 memory-bound 的场景里很划算；P 只需保证每段至少有几个块，否则归并开销与 kernel 启动的占比会上升。等价性验证的反例要覆盖三类：最后一块不满（序列长度不是块大小的整数倍）、块内最大值出现在块首或块尾、以及整块被掩码。前两类检验递推的边界，第三类检验 NaN 防护。随机数据跑十万次对拍比手写三个用例更容易暴露问题，但手写用例必须能解释每个数为什么是它——否则换一组数据又会错。"
      }
    ],
    quiz: [
      {
        q: "在线 softmax 中，新块的最大值 m' 高于旧基准 m 时，为什么必须把旧的 l 与 acc 乘上 exp(m − m')？",
        options: [
          "为了让 l 落在 0 到 1 之间，避免溢出",
          "旧状态是按 exp(m) 归一的，换到新基准 exp(m') 必须同步缩放",
          "为了让被掩码位置的权重变成 0",
          "为了把 softmax 结果转成概率密度"
        ],
        answer: 1,
        explanation: "每一项 exp(s − m) 换成 exp(s − m') 都多了公共因子 exp(m − m')，分子分母同步缩放不改变比值，所以 l 与 acc 要一起乘。漏乘 acc 会让输出整体偏大 exp(m' − m) 倍；漏乘 l 只让归一化分母偏小，错误更隐蔽，往往在长序列尾部才明显。"
      },
      {
        q: "一个 KV 块里的所有分数都是 −∞，直接走同一套重标定会得到什么？",
        options: [
          "correction = 1，状态不变，数值正确",
          "correction = exp(−∞ − (−∞)) = NaN，污染 l 与 acc",
          "m' 变成 +∞，softmax 退化为均匀分布",
          "只影响该块的输出，后续块会自动修正"
        ],
        answer: 1,
        explanation: "−∞ 减 −∞ 在 IEEE 浮点里是 NaN，而 NaN 一旦进入 l 与 acc，后续任何乘法都救不回来。正确做法是先判断块内是否存在有限最大值，没有就整块跳过。这类块只在全部 key 被掩码、或 query 的可见区间为空时出现，causal 的对角线块最容易踩到。"
      }
    ],
    interview: [
      {
        q: "FlashAttention 的显存为什么能从 O(S²) 降到 O(S)，它改变的到底是什么？",
        a: "它没有改变 attention 的数学定义，改变的是执行顺序与中间结果的存放位置。朴素实现先算完整的 S×S logits，softmax 之后还要再读一遍权重去乘 V，两块 S² 数据都要过一遍 HBM；分块在线版本把 K/V 切成能放进 SRAM 的块，每块到达时立刻算分、减最大值、取指数、累加到长度为 d 的 acc，并同步维护 l 与 m，S×S 矩阵从不出现。显存因此只剩 O(d) 的状态，HBM 往返从 O(S²) 降到 O(S²·d²/M)。代价是更多标量操作与重标定的开销，反向传播时还要用重算代替保存中间激活。它不是近似算法，输出与朴素实现只差浮点末位。"
      },
      {
        q: "在 CPU 端给 decode 做分块在线 softmax，你会怎么选块大小，又怎么和分页 KV cache 配合？",
        a: "先按缓存层级定块：K 与 V 各占 B·d 个 float32，要让两块同时驻留 L1（32 KB），B 大约取 32、d = 128 时正好 32 KB；放到 L2 可以取 64 到 128。再看 gather 成本：分页 cache 的块表让块内连续、块间不连续，块大小最好等于分页块大小或它的整数倍，这样一次查表就能取到整段连续数据，避免块内再跨页。接着考虑并行：decode 是 memory-bound，用多线程把 KV 段切开，每段各算 (m, l, acc)，最后按合并公式归并，归并顺序不影响结果。最后用真实请求长度做基准，确认瓶颈在 HBM 还是 L2，块大小不要只按理论值拍。"
      }
    ]
  },
  {
    id: "attention-mask",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "P17 / 掩码语义",
    title: "掩码语义：causal、padding 与全屏蔽行",
    subtitle: "掩码是加性偏置，不是分支；−1e9 也不是 −inf 的替身。",
    difficulty: 2,
    minutes: 20,
    tags: ["mask", "causal", "padding", "softmax", "数值稳定"],
    objectives: [
      "把 causal、padding、文档与滑动窗口四类约束统一写成 logits 上的加性偏置",
      "解释 −1e9 与 −inf 在低精度下的差异，以及全屏蔽行为什么必须显式处理",
      "用有效区间端点替代逐元素判断，并说明 block 级跳过的收益"
    ],
    concepts: [
      {
        type: "p",
        text: "mask 在实现里不是分支，而是加在 logits 上的偏置：score_t + bias_t，bias_t 取 0 或一个足够小的负数。softmax 之后被屏蔽位置的权重是 0，也不实质参与分母。causal、padding、文档边界、滑动窗口这四类约束都能写成同一个形式，区别只在 bias 的生成规则。"
      },
      {
        type: "table",
        headers: ["掩码类型", "偏置条件", "典型场景", "实现要点"],
        rows: [
          ["causal", "t > s 时屏蔽", "自回归训练与 prefill", "上三角整块跳过，对角线逐元素"],
          ["padding", "t ≥ 有效长度时屏蔽", "batch 内变长序列", "左填充要与位置 id 对齐"],
          ["文档 / prefix", "落在本文档区间外时屏蔽", "多文档拼包、前缀共享", "区间合法，不能越界读"],
          [
            "sliding window",
            "s − t ≥ 窗口时屏蔽",
            "长上下文、流式生成",
            "band 结构，按块跳过远端"
          ]
        ]
      },
      {
        type: "p",
        text: "为什么常用 −1e9 而不是 −∞？因为 −∞ 参与减法会产生 NaN：如果整行都被屏蔽，max 也是 −∞，−∞ − (−∞) 就是 NaN。用有限的 −1e9，exp(−1e9 − m) 在 double 里直接下溢为 0，行为等价于屏蔽，又不会产生 NaN。代价是它只是足够小而不是真零：如果某一行的有效分数恰好也在 −1e9 量级（未归一化的 logits 失控时会发生），掩码就会失效。"
      },
      {
        type: "callout",
        tone: "warn",
        title: "FP16 下 −1e9 会溢出成 −inf",
        text: "FP16 的最大值只有 65504，−1e9 存进去就是 −inf，NaN 风险原样回来。低精度 kernel 里掩码量级要按 dtype 选：FP16 用 −1e4 左右，或者把 softmax 的归约提升到 FP32 再做。混合精度实现最容易漏掉这一点，因为 FP32 测试全过，换 FP16 才炸。"
      },
      {
        type: "p",
        text: "全屏蔽行是另一类错误。一行没有任何有效 key 时分母为 0，输出是 NaN；它不会报错，只会让这条序列的后续计算全部变成 NaN。来源有四种：padding 的 query 行、causal 下可见区间为空、文档 mask 越界、以及滑动窗口在某些实现里被算成空集。处理方式必须显式：检测到该行没有有效 key 就输出 0 向量，或者跳过这一行不写回；用 clamp 把 NaN 变成 0 只是掩盖，梯度与统计量仍然是错的。"
      },
      {
        type: "code",
        title: "有效区间法：内层循环无分支",
        code: "const int lo = std::max(0, s - window + 1);   // 滑动窗口的左端\nconst int hi = std::min(s + 1, valid_len);    // causal 与 padding 的上界\n\ndouble sum = 0.0;\nfor (int t = lo; t < hi; ++t) {\n    sum += std::exp(score[s * Sk + t] - max_logit);\n}\n"
      },
      {
        type: "p",
        text: "左填充与右填充不是风格问题。自回归生成时把 padding 放在左侧、让最后一个真实 token 对齐序列末尾，decode 每步只需要在末尾追加；右填充则要在中间插入，KV cache 的槽位与位置 id 都会错位。无论哪种，padding token 都占着 KV cache 的槽位与带宽，batch 内最长序列决定这一步的时间，短请求被长请求拖着走。生产系统因此更愿意用连续 batching，而不是固定长度 padding。"
      },
      {
        type: "p",
        text: "prefill 与 decode 的掩码需求不同。prefill 一次算 S 行，每行看到的前缀不同，需要完整的上三角；decode 每步只有一个 query，它天然看不到未来，理论上不需要 causal mask，但 batch 内请求长度不同，仍要 padding mask，而且 KV cache 的当前长度必须与掩码范围对齐——cache 长度就是已生成 token 数，也就是掩码的上界。"
      },
      {
        type: "p",
        text: "块级跳过是 causal 掩码最重要的优化。把 query 与 key 都按 T 切块，块 (i, j) 满足 j > i 时整块丢弃，j < i 时整块无需掩码，只有 j == i 的对角线块要逐元素判断。计算量从 S² 降到约 S²/2，省下的是乘加而不是带宽。对角线块的逐元素处理无法避免，它的比例是 1/T，T = 128 时不到 1%。"
      },
      {
        type: "p",
        text: "掩码必须加在 softmax 之前的 fp32 logits 上。在量化域加，−1e9 会被 clamp 到 int8 的 −128，屏蔽位置反而拿到一个真实权重；在 softmax 之后加，归一化分母已经把被屏蔽项算进去了，权重和不再是 1。融合算子要把 mask 作为显式输入传进去，否则图优化阶段可能把它当无用输入裁掉，或者把相邻的两个 mask 合并错。"
      },
      {
        type: "code",
        title: "全屏蔽行的显式处理",
        code: "bool any_kept = false;\nfor (int t = lo; t < hi; ++t) any_kept = any_kept || valid[t];\nif (!any_kept) {\n    for (int j = 0; j < d; ++j) out[s * d + j] = 0.0;\n    continue;\n}\n"
      },
      {
        type: "callout",
        tone: "danger",
        title: "训练与推理的填充方向不一致",
        text: "训练用右填充、推理用左填充时，位置编码、causal 掩码与 KV cache 槽位全部错位，loss 看起来正常，效果却明显变差；只对比单条无 padding 的输入还发现不了。上线前要把填充方向、位置 id 起点、cache 长度三者写进同一份对齐检查，并用带 padding 的 batch 做端到端对拍。"
      }
    ],
    exercise: {
      title: "带掩码的注意力权重",
      brief: "读取 query 矩阵、key 矩阵、因果开关与 key 的有效标记，输出每一行 query 的掩码 softmax 权重；整行被屏蔽时单独标记。",
      requirements: [
        "读取 Sq、Sk、d、causal，causal 为 0 或 1",
        "随后读取 Sq·d 个 Q（query 行优先）、Sk·d 个 K，以及 Sk 个 0/1 有效标记",
        "分数为 s = (q·k) / √d；causal 为 1 时屏蔽 t > s 的 key，标记为 0 的 key 一律屏蔽",
        "被屏蔽位置的权重输出 0.0000，其余位置按减去最大值的 softmax 归一化",
        "整行没有有效 key 时输出 row <s>: masked；否则输出 row <s>: 后接 Sk 个四位小数权重"
      ],
      starter: "#include <algorithm>\n#include <cmath>\n#include <cstddef>\n#include <iomanip>\n#include <iostream>\n#include <limits>\n#include <vector>\n\nint main() {\n    int Sq = 0, Sk = 0, d = 0, causal = 0;\n    if (!(std::cin >> Sq >> Sk >> d >> causal)) return 0;\n\n    std::vector<double> Q(static_cast<std::size_t>(Sq) * d);\n    for (double& value : Q) std::cin >> value;\n\n    std::vector<double> K(static_cast<std::size_t>(Sk) * d);\n    for (double& value : K) std::cin >> value;\n\n    std::vector<int> valid(static_cast<std::size_t>(Sk));\n    for (int& value : valid) std::cin >> value;\n\n    std::cout << std::fixed << std::setprecision(4);\n    for (int s = 0; s < Sq; ++s) {\n        // TODO: 逐 key 判断因果与有效标记，未屏蔽时写入 dot * (1/sqrt(d))。\n        // TODO: 若整行没有有限值，输出 row <s>: masked 并继续。\n        // TODO: 否则求有限最大值，按 exp(score - max) 归一化，\n        //       被屏蔽位置输出 0.0000。\n        std::cout << \"row \" << s << ':';\n        for (int t = 0; t < Sk; ++t) std::cout << \" 0.0000\";\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      solution: "#include <algorithm>\n#include <cmath>\n#include <cstddef>\n#include <iomanip>\n#include <iostream>\n#include <limits>\n#include <vector>\n\nint main() {\n    int Sq = 0, Sk = 0, d = 0, causal = 0;\n    if (!(std::cin >> Sq >> Sk >> d >> causal)) return 0;\n\n    std::vector<double> Q(static_cast<std::size_t>(Sq) * d);\n    for (double& value : Q) std::cin >> value;\n\n    std::vector<double> K(static_cast<std::size_t>(Sk) * d);\n    for (double& value : K) std::cin >> value;\n\n    std::vector<int> valid(static_cast<std::size_t>(Sk));\n    for (int& value : valid) std::cin >> value;\n\n    const double scale = 1.0 / std::sqrt(static_cast<double>(d));\n    const double neg_inf = -std::numeric_limits<double>::infinity();\n\n    std::cout << std::fixed << std::setprecision(4);\n    for (int s = 0; s < Sq; ++s) {\n        std::vector<double> logits(static_cast<std::size_t>(Sk), neg_inf);\n        int kept = 0;\n        for (int t = 0; t < Sk; ++t) {\n            const bool masked = (causal == 1 && t > s) || valid[static_cast<std::size_t>(t)] == 0;\n            if (masked) continue;\n            double dot = 0.0;\n            for (int j = 0; j < d; ++j) {\n                dot += Q[static_cast<std::size_t>(s) * d + j]\n                     * K[static_cast<std::size_t>(t) * d + j];\n            }\n            logits[static_cast<std::size_t>(t)] = dot * scale;\n            ++kept;\n        }\n\n        if (kept == 0) {\n            std::cout << \"row \" << s << \": masked\\n\";\n            continue;\n        }\n\n        double max_logit = neg_inf;\n        for (int t = 0; t < Sk; ++t) {\n            if (logits[static_cast<std::size_t>(t)] > max_logit) {\n                max_logit = logits[static_cast<std::size_t>(t)];\n            }\n        }\n\n        double sum = 0.0;\n        for (int t = 0; t < Sk; ++t) {\n            sum += std::exp(logits[static_cast<std::size_t>(t)] - max_logit);\n        }\n\n        std::cout << \"row \" << s << ':';\n        for (int t = 0; t < Sk; ++t) {\n            const double weight =\n                std::exp(logits[static_cast<std::size_t>(t)] - max_logit) / sum;\n            std::cout << ' ' << weight;\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      hint: "被屏蔽的分数先写成 −inf 哨兵，再判断这一行有没有有限值；有才求 max 与分母，没有就输出 masked。分母只累加 exp(s − max)，被屏蔽项自然为 0。causal 比较的是 query 行号 s，不是 key 下标。",
      success: "−inf 的 NaN、全屏蔽行、padding 与 causal 叠加，三个坑你都走了一遍。最后一课把历史 KV 存进分页块表，让显存按实际长度增长。",
      tests: [
        {
          name: "因果掩码切出上三角",
          stdin: "3 3 4 1\n1 0 0 0 1 0 0 0 1 0 0 0\n0 0 0 0 2 0 0 0 4 0 0 0\n1 1 1\n",
          expected: "row 0: 1.0000 0.0000 0.0000\nrow 1: 0.2689 0.7311 0.0000\nrow 2: 0.0900 0.2447 0.6652\n"
        },
        {
          name: "padding 掩码把尾部权重清零",
          stdin: "2 4 4 0\n2 0 0 0 0 2 0 0\n0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0\n1 1 0 0\n",
          expected: "row 0: 0.2689 0.7311 0.0000 0.0000\nrow 1: 0.5000 0.5000 0.0000 0.0000\n"
        },
        {
          name: "因果与 padding 叠加",
          stdin: "3 5 4 1\n1 0 0 0 1 0 0 0 1 0 0 0\n0 0 0 0 2 0 0 0 0 0 0 0 4 0 0 0 6 0 0 0\n1 1 0 1 1\n",
          expected: "row 0: 1.0000 0.0000 0.0000 0.0000 0.0000\nrow 1: 0.2689 0.7311 0.0000 0.0000 0.0000\nrow 2: 0.2689 0.7311 0.0000 0.0000 0.0000\n"
        },
        {
          name: "综合：整行被屏蔽与后段可见",
          stdin: "3 4 4 1\n1 0 0 0 1 0 0 0 1 0 0 0\n5 0 0 0 3 0 0 0 -2 0 0 0 1 0 0 0\n0 0 1 1\n",
          expected: "row 0: masked\nrow 1: masked\nrow 2: 0.0000 0.0000 1.0000 0.0000\n"
        },
        {
          name: "综合：左填充配负分数",
          stdin: "2 3 4 0\n1 0 0 0 0 0 2 0\n7 0 1 0 -4 0 2 0 2 0 3 0\n0 1 1\n",
          expected: "row 0: 0.0000 0.0474 0.9526\nrow 1: 0.0000 0.2689 0.7311\n"
        }
      ]
    },
    deepDive: [
      {
        type: "h",
        text: "把掩码折成区间"
      },
      {
        type: "p",
        text: "四类掩码都能表示成 key 区间 [lo, hi) 的交集：causal 给 hi = s + 1，滑动窗口给 lo = max(0, s − w + 1)，文档或 prefix 给 [p0, p0 + L)，padding 把 hi 再压到有效长度。交集仍是区间，所以内层循环只跑有效 key，既没有分支，也好估算 FLOPs。只有 block 级优化需要回到二维视角：区间在块维度上是梯形，块内才退化成逐元素判断。"
      },
      {
        type: "p",
        text: "掩码的代价最终体现为无效乘加与无效带宽。设 padding 比例为 p 且 causal 生效，prefill 的有效乘加大约是 (1 − p)²/2 的总量，其余部分要么被跳过，要么乘的是掩码值。batch 内序列长度方差越大，padding 比例越高；连续 batching 让每个请求按真实长度进入 batch，把浪费压到接近零，代价是调度与 KV cache 管理更复杂。验收时用四条自检：每行权重和为 1（全屏蔽行除外）、被屏蔽位置严格为 0.0000、把实现从「加 −1e9」换成「区间跳过」后输出逐位一致、FP16 路径单独复跑确认没有 −1e9 溢出成 −inf。"
      }
    ],
    quiz: [
      {
        q: "causal 掩码为什么常写 −1e9 而不是 −∞？",
        options: [
          "因为 −inf 无法在 float 中表示",
          "避免 −∞ − (−∞) 产生 NaN，同时让 exp 下溢为 0",
          "为了让被屏蔽位置保留极小权重，梯度更稳",
          "因为 −1e9 运算更快，不涉及特殊值"
        ],
        answer: 1,
        explanation: "float 能表示 −inf，所以第一个选项错。−1e9 与 −inf 的关键差别是减法是否产生 NaN：整行被屏蔽时 max 也是 −∞，−∞ − (−∞) 就是 NaN。−1e9 不是真零，若某行有效分数也在同一量级，掩码会失效，这是它唯一的代价。"
      },
      {
        q: "一行 query 的所有 key 都被屏蔽，直接 softmax 会得到什么？",
        options: ["均匀分布", "全 0", "NaN，因为分母是 0，必须显式处理", "全 1"],
        answer: 2,
        explanation: "分子每项都是 exp(−∞) = 0，分母也是 0，0/0 得到 NaN。它不会抛异常，只会让后续层的所有数值变成 NaN，最后表现为输出空白或乱码。正确做法是检测该行没有有效 key 后输出 0 向量或跳过写回。"
      }
    ],
    interview: [
      {
        q: "训练用右填充、推理用左填充会带来什么后果？你会怎么系统性避免？",
        a: "后果是三重错位：位置 id 从填充侧开始计数，真实 token 的绝对位置整体平移；causal 掩码按位置切分，最后一个真实 token 在右填充时位于中间，它的可见范围与推理时不同；KV cache 按推理的追加顺序写入，右填充训练出来的前缀在推理侧对不上槽位。表现是 loss 正常、离线指标尚可，但生成质量明显下降，而且只测单条无 padding 输入时完全复现不了。系统性避免的办法是把填充方向、位置 id 起点、cache 长度三者写进同一份对齐检查：训练与推理共用同一个 batch 构造函数；用带 padding 的 batch 做端到端对拍；在 kernel 里断言 padding 位置的注意力权重为 0；上线前跑一次左/右填充的对照实验，确认指标差异在噪声范围内。"
      },
      {
        q: "causal 掩码如何做到接近 2 倍的加速？对角线块为什么必须逐元素处理？",
        a: "把 query 与 key 都按 T 切块后，块 (i, j) 在 j > i 时整块位于对角线上方，所有 query 都看不到这些 key，可以直接不计算；j < i 时整块都在可见范围内，不需要任何掩码；只有 j == i 的块同时包含可见与不可见的位置。严格因果下 QKᵀ 与 PV 的乘加各减少约一半，合计接近 2 倍，省下的是乘加而非带宽，所以算力受限时收益最大。对角线块里第 s 行只有前 s 个 key 可见，块内是三角形，必须逐元素判断或按行裁剪区间。它的比例是 1/T，T = 128 时不到 1%，但如果把它也整块算掉，浪费会变成每块一半，跳块的收益就打折了。"
      }
    ]
  },
  {
    id: "kv-cache-paged",
    trackId: "inference",
    module: "系统级推理优化",
    order: 0,
    chapter: "P18 / 分页缓存",
    title: "分页 KV Cache：块表、追加与碎片",
    subtitle: "把线性增长的历史切成固定块，用一张表换掉按最大长度预分配。",
    difficulty: 3,
    minutes: 24,
    tags: ["KV-cache", "PagedAttention", "block-table", "碎片", "decode"],
    objectives: [
      "用逻辑块号与块内槽位描述一次 KV 追加，并算出尾块已用槽位",
      "按块大小估算内部碎片、表项开销与容量利用率",
      "说明前缀共享的引用计数与写时复制，以及 OOM 在分页下的处理路径"
    ],
    concepts: [
      {
        type: "p",
        text: "连续预分配是 KV cache 最早的做法：每个请求按模型最大上下文（比如 4096）预留一段连续显存。请求实际只用了 300 个 token 时，九成以上空间被浪费；这部分是内部碎片，调度器看不见，只能靠降低并发来避免 OOM。请求长度差异还会在显存里留下大小不等的空洞，外部碎片继续压低利用率。"
      },
      {
        type: "p",
        text: "分页把 cache 切成固定大小的块，比如每块 16 个 token 的 K 与 V。每个序列维护一张块表，记录第 i 个逻辑块落在哪个物理块；逻辑位置 pos 落在第 pos / B 个逻辑块、块内第 pos % B 个槽位。物理块可以散落在显存任意位置，追加时只分配新块，碎片被压到最后一个块以内。"
      },
      {
        type: "code",
        title: "追加一个 token 的块表更新",
        code: "const int logical = pos / block_size;\nif (logical == static_cast<int>(table.size())) {\n    table.push_back(free_list.take_min());   // 只在跨块时分配\n}\nconst int physical = table[logical];\nconst int slot = pos & (block_size - 1);     // 块大小取 2 的幂\nstore_kv(physical, slot, key, value);\n"
      },
      {
        type: "table",
        headers: ["块大小", "内部碎片", "表项开销", "gather 表现"],
        rows: [
          ["8", "最多 7 个槽位", "每 8 个 token 一个表项", "跨块频繁，事务碎"],
          ["16", "最多 15 个槽位", "常见默认值", "与 64 B cache line 对齐良好"],
          ["32", "最多 31 个槽位", "表项减半", "连续段更长，适合大 head_dim"],
          ["128", "最多 127 个槽位", "表项很少", "短请求浪费明显，共享粒度粗"]
        ]
      },
      {
        type: "p",
        text: "碎片账要算两笔。内部碎片是已分配但未使用的槽位：used·B − len。外部碎片是空闲块散落在池子里，单看总空闲数够、却找不到连续段；分页本身不需要连续段，所以外部碎片只在换出、前缀共享这类需要连续物理块的场景才会咬人。容量利用率 = len / (used·B)：B = 16、len = 1000 时 used = 63、容量 1008，浪费 8 个槽位，利用率 99.2%。"
      },
      {
        type: "p",
        text: "前缀共享靠引用计数。多个请求的 system prompt 相同时，它们的块表指向同一批物理块，计数加一；任何一个请求要写入共享块时先做写时复制，把块拷一份、计数减一、改成指向新块。释放时计数归零才把块还回池子。共享粒度就是块大小，B = 16 时只有前 16 个 token 完全相同的请求才能共享第一块，这也是块不能太大的原因之一。"
      },
      {
        type: "callout",
        tone: "warn",
        title: "块表是索引，不是数据",
        text: "attention kernel 的每个线程都要查表，表项应尽量小并放在片上：块号用 32 位整数，块内偏移用位运算（B 取 2 的幂）而不是除法，表本身放进 shared memory 或常量内存。把这些放进全局内存，gather 之前先多一次访存，延迟直接翻倍。"
      },
      {
        type: "p",
        text: "gather 的代价取决于碎片的连续性。同一个序列的物理块如果恰好连续，kernel 可以把多个块合并成一次大事务；散落之后每个块都要单独发地址，TLB 与 cache line 的利用率都下降。预填充阶段一次读很多 token，连续块比例高，影响小；decode 阶段每步只读一块左右，块表查一次、gather 一次，表项开销占比反而上升。"
      },
      {
        type: "p",
        text: "分配策略影响尾延迟。首次适配（永远取编号最小的空闲块）让活跃块尽量紧凑，物理地址连续、cache 友好；LIFO 复用最近释放的块，热数据可能还在 L2，但会让地址空间碎片化。多请求并发时还要考虑锁竞争：整池一把锁在 decode 每步都分配一次的场景下会成为瓶颈，常见做法是按 SM 或按线程分片，或者用无锁空闲链表。"
      },
      {
        type: "p",
        text: "分页还让抢占变得可行。显存不够时，调度器可以按块把某个请求的 KV 换出到 CPU，保留块表；也可以直接丢弃并稍后重算。换出的成本是拷贝带宽（每 token 数百 KB 量级），重算的成本是重跑前缀的前向。前缀越长，重算越贵；带宽越窄，换出越亏。两者都要求块表能在请求被挂起后原样恢复。"
      },
      {
        type: "code",
        title: "容量规划的算式",
        code: "const long long per_token = 2LL * layers * kv_heads * head_dim * bytes;\nconst long long per_request = per_token * max_tokens;   // 连续预分配要这么多\nconst int blocks = (max_tokens + B - 1) / B;            // 分页后是这么多块\n"
      },
      {
        type: "p",
        text: "OOM 不再是必然，而是可调度。连续预分配下，只要预留长度超了就一定失败；分页之后，剩余块数决定了还能接多少 token，调度器可以拒绝新请求、把长请求换出、或者缩短上下文。代价是失败点变多：每一步 append 都可能失败，错误处理必须沿着生成循环传递，而不是只在请求入口判断一次。"
      }
    ],
    exercise: {
      title: "分页 KV Cache 的块表模拟",
      brief: "模拟单序列的分页 KV cache：按块追加 token、释放序列，并统计块表、尾部槽位与容量利用率。分配策略固定为每次取编号最小的空闲物理块。",
      requirements: [
        "读取块大小 B 与物理块总数 N",
        "随后读取若干操作：A k 表示追加 k 个 token，F 表示释放整个序列",
        "追加时按 ceil((len + k) / B) 计算所需块数，从编号最小的空闲块开始分配",
        "空闲块不足时输出 A <k>: OOM 并立即结束，不再输出统计行",
        "每次成功追加输出 A <k>: len=<总长> blocks=<逗号分隔的物理块号> tail=<最后一块已用槽位>；正常结束时输出 total= used= capacity= tokens= waste= util=<一位小数>%"
      ],
      starter: "#include <cstddef>\n#include <iostream>\n#include <string>\n#include <vector>\n\nint main() {\n    int B = 0, N = 0;\n    if (!(std::cin >> B >> N)) return 0;\n\n    std::vector<int> table;\n    long long len = 0;\n\n    std::string op;\n    while (std::cin >> op) {\n        if (op == \"A\") {\n            long long k = 0;\n            std::cin >> k;\n            // TODO: 计算 need = ceil((len + k) / B) 与 missing = need - table.size()。\n            // TODO: 从 0 号块开始，取编号最小的空闲块凑够 missing 个；\n            //       不足时输出 A <k>: OOM 并立即结束。\n            // TODO: 成功则标记占用、追加块号、更新 len，并打印总长与 tail。\n            std::cout << \"A \" << k << \": len=\" << len << \" blocks=\";\n            for (std::size_t i = 0; i < table.size(); ++i) {\n                if (i != 0) std::cout << ',';\n                std::cout << table[i];\n            }\n            if (table.empty()) std::cout << '-';\n            std::cout << \" tail=0\\n\";\n        } else if (op == \"F\") {\n            // TODO: 归还全部块、清空块表与长度，打印 released 与 len=0。\n            std::cout << \"F: released=\" << table.size() << \" len=0\\n\";\n        }\n    }\n    return 0;\n}\n",
      solution: "#include <cstddef>\n#include <iostream>\n#include <string>\n#include <vector>\n\nint main() {\n    int B = 0, N = 0;\n    if (!(std::cin >> B >> N)) return 0;\n\n    std::vector<int> table;\n    std::vector<char> used(static_cast<std::size_t>(N), 0);\n    long long len = 0;\n\n    std::string op;\n    while (std::cin >> op) {\n        if (op == \"A\") {\n            long long k = 0;\n            std::cin >> k;\n            const long long total = len + k;\n            const int need = static_cast<int>((total + B - 1) / B);\n            const int missing = need - static_cast<int>(table.size());\n\n            std::vector<int> picked;\n            for (int id = 0; id < N && static_cast<int>(picked.size()) < missing; ++id) {\n                if (!used[static_cast<std::size_t>(id)]) picked.push_back(id);\n            }\n            if (static_cast<int>(picked.size()) < missing) {\n                std::cout << \"A \" << k << \": OOM\\n\";\n                return 0;\n            }\n            for (int id : picked) {\n                used[static_cast<std::size_t>(id)] = 1;\n                table.push_back(id);\n            }\n            len = total;\n\n            const long long tail = len == 0 ? 0 : (len - 1) % B + 1;\n            std::cout << \"A \" << k << \": len=\" << len << \" blocks=\";\n            for (std::size_t i = 0; i < table.size(); ++i) {\n                if (i != 0) std::cout << ',';\n                std::cout << table[i];\n            }\n            if (table.empty()) std::cout << '-';\n            std::cout << \" tail=\" << tail << '\\n';\n        } else if (op == \"F\") {\n            const int released = static_cast<int>(table.size());\n            for (int id : table) used[static_cast<std::size_t>(id)] = 0;\n            table.clear();\n            len = 0;\n            std::cout << \"F: released=\" << released << \" len=0\\n\";\n        }\n    }\n\n    const long long capacity = static_cast<long long>(table.size()) * B;\n    const long long waste = capacity - len;\n    const int permille =\n        capacity == 0 ? 0 : static_cast<int>(len * 1000 / capacity);\n    std::cout << \"total=\" << N << \" used=\" << table.size()\n              << \" capacity=\" << capacity << \" tokens=\" << len\n              << \" waste=\" << waste << \" util=\" << (permille / 10) << '.'\n              << (permille % 10) << \"%\\n\";\n    return 0;\n}\n",
      hint: "所需块数是 ceil((len + k)/B)，已有块数是块表长度，两者之差就是这次要分配的块数。分配时从 0 号块扫到 N−1，取编号最小的空闲块；扫完仍不够就整次失败，不能留下半分配的块表。tail 用 (len − 1) % B + 1，len 为 0 时取 0。",
      success: "你已经能用块表把一条序列的 KV 分散存放，也算得清碎片与利用率。下一步是把它接进真实的 attention kernel，用 gather 读出每一块。",
      tests: [
        {
          name: "块内追加与跨块分配",
          stdin: "4 8\nA 3\nA 2\nA 5\n",
          expected: "A 3: len=3 blocks=0 tail=3\nA 2: len=5 blocks=0,1 tail=1\nA 5: len=10 blocks=0,1,2 tail=2\ntotal=8 used=3 capacity=12 tokens=10 waste=2 util=83.3%\n"
        },
        {
          name: "释放后复用最小空闲块",
          stdin: "2 4\nA 3\nF\nA 5\n",
          expected: "A 3: len=3 blocks=0,1 tail=1\nF: released=2 len=0\nA 5: len=5 blocks=0,1,2 tail=1\ntotal=4 used=3 capacity=6 tokens=5 waste=1 util=83.3%\n"
        },
        {
          name: "物理块耗尽触发 OOM",
          stdin: "4 2\nA 6\nA 3\n",
          expected: "A 6: len=6 blocks=0,1 tail=2\nA 3: OOM\n"
        },
        {
          name: "综合：块大小为 1 与反复释放",
          stdin: "1 6\nA 4\nF\nA 2\nA 3\nF\n",
          expected: "A 4: len=4 blocks=0,1,2,3 tail=1\nF: released=4 len=0\nA 2: len=2 blocks=0,1 tail=1\nA 3: len=5 blocks=0,1,2,3,4 tail=1\nF: released=5 len=0\ntotal=6 used=0 capacity=0 tokens=0 waste=0 util=0.0%\n"
        },
        {
          name: "综合：填满容量后追加一个 token",
          stdin: "8 5\nA 12\nA 13\nA 15\nA 1\n",
          expected: "A 12: len=12 blocks=0,1 tail=4\nA 13: len=25 blocks=0,1,2,3 tail=1\nA 15: len=40 blocks=0,1,2,3,4 tail=8\nA 1: OOM\n"
        }
      ]
    },
    deepDive: [
      {
        type: "h",
        text: "一笔碎片账"
      },
      {
        type: "p",
        text: "以 32 层、32 个 KV 头、head_dim 128、FP16 的 7B 模型为例，每 token 的 KV 是 2×32×32×128×2 B = 512 KB。2048 个 token 要 1 GB；按 4096 预分配就是 2 GB，浪费 50%。分页、B = 16 时，2048 token 用 128 个块，块表 128 个 32 位表项共 512 B，相对 1 GB 可以忽略；末尾最多浪费 15 个槽位，也就是 7.5 MB。差距来自「按最大长度预留」与「按实际长度追加」，而不是块大小本身。"
      },
      {
        type: "p",
        text: "分配器的实现细节决定这套设计能不能落地。块表用 vector 就够，但要预留容量避免扩容时拷贝；空闲块用位图或空闲链表，位图便于按编号找最小块，链表便于常数时间分配。prefill 一次可能要分配几十个块，应当批量做，并在失败时整批回滚，否则半分配状态会让块表与长度不一致。decode 每步最多分配一个块，热点在锁与缓存行上，分片或无锁结构比算法本身更重要。正确性验证要盯住「逻辑不变、物理乱序」：同一段 token 序列，无论物理块怎么排列，attention 输出都应当一致；浮点上因为 gather 顺序变化，末位可能有差异，但误差不应随块数增长。对拍方法是随机打乱块表、重跑同一请求，比较 logits 与最终 token；再用故意越界的块号验证 kernel 会不会读到别人的数据——分页实现最危险的 bug 是块表与长度不同步，读到相邻序列的 KV，数值看起来完全正常。"
      }
    ],
    quiz: [
      {
        q: "块大小 16、序列 1000 个 token，最后一个块浪费多少个槽位？",
        options: ["8", "0", "16", "24"],
        answer: 0,
        explanation: "1000 = 62×16 + 8，需要 63 个块，最后一块用了 8 个槽位，浪费 16 − 8 = 8 个。同样的序列按 4096 预分配，浪费的是 3096 个位置，这正是分页要解决的问题。"
      },
      {
        q: "多个请求共享同一段 system prompt 的物理块时，写入前必须做什么？",
        options: [
          "直接写入，块本来就是共享的",
          "先把引用计数加一，再写入",
          "写时复制：引用计数大于 1 时拷贝出新块再写",
          "禁止共享，因为 attention 会读到别人的数据"
        ],
        answer: 2,
        explanation: "共享块的引用计数大于 1 时，直接写入会改掉其他请求的历史 KV。写时复制把块拷贝一份、计数减一、当前序列改指新块，然后写入；释放时只有计数归零才真正归还。共享与读取并不冲突，冲突只发生在写。"
      }
    ],
    interview: [
      {
        q: "PagedAttention 的块表如何与 attention kernel 配合？gather 的带宽代价怎么量化？",
        a: "kernel 拿到的是逻辑位置，先按 pos / B 查块表得到物理块号，再用 pos % B 定位槽位；块表通常预先搬进 shared memory 或常量内存，避免每个线程都去读全局内存。执行时按块遍历 KV：对一个逻辑块，取出它的物理块号，把整块 K 与 V 连续读进来，再参与点积与加权。带宽代价可以量化成两部分：一是表项本身的读，每 B 个 token 一个 4 字节表项，B = 16 时相当于每 token 0.25 字节，相对每 token 512 KB 的 KV 可以忽略；二是碎片化导致的额外事务，物理块连续时多个块能合并成大事务，散落时每块单独发地址，有效带宽可能下降一到两成。量化方法是用连续分配做基线，对比同一序列在随机块排列下的实测带宽与 kernel 时间。"
      },
      {
        q: "块大小怎么选？你会用哪些指标验证选择是对的？",
        a: "先按三笔账定范围：内部碎片不超过块大小的一个比例（B = 16 时最多浪费 15 个槽位），表项开销要远小于 KV 本体（每 B 个 token 一个表项），gather 的事务大小要与 cache line 和向量宽度对齐。再按负载特征收敛：decode 每步只取一块左右，块太小会让表项与循环开销占比上升；prefill 一次读很多 token，块大一些能合并事务。共享前缀多的场景希望块小，共享粒度细；长上下文单请求希望块大，表短、寻址快。验证指标是端到端每 token 延迟、KV 显存占用与利用率、gather 的有效带宽、以及分配器在高并发下的锁竞争时间。最后用真实长度分布跑一遍，而不是只用均匀分布。"
      }
    ]
  },
];
