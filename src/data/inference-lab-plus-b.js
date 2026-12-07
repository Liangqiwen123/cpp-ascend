// 端侧推理补充课时 B：数值与计算图 / 系统级推理优化
// 纯 C++20 stdin/stdout，示例与习题均可直接交给 Native Lab 编译器运行。

export const INFERENCE_LAB_PLUS_B_LESSONS = [
  {
    id: "graph-toposort",
    trackId: "inference",
    module: "数值与计算图",
    title: "计算图的拓扑排序与分层调度",
    subtitle: "先算谁、后算谁、谁能同时算：三个问题决定了一张图的执行计划。",
    difficulty: 2,
    minutes: 32,
    tags: ["DAG", "topological-sort", "scheduling", "critical-path"],
    objectives: [
      "用邻接表描述算子之间的张量依赖",
      "用 Kahn 算法求出合法的拓扑序并检测环",
      "计算每个节点的层号与整张图的深度",
      "解释分层调度的收益边界与屏障开销",
    ],
    concepts: [
      {
        type: "p",
        text: "推理图是有向无环图：节点是算子实例，边是张量依赖。调度器不关心算子内部怎么算，只关心三件事——谁必须在谁之前、哪些节点互不依赖、一张图最少分几轮跑完。把这三件事讲清楚，执行计划就有了骨架，后面的内存规划与并行发射才有依据。",
      },
      {
        type: "p",
        text: "Kahn 算法用入度描述「还差几个前驱」。入度为 0 的节点进入就绪集合，取出一个就把它所有后继的入度减一，减到 0 时后继进入就绪集合。若最终取出的节点少于总数，剩下的节点互相等待，说明图中存在环。普通队列得到任意合法顺序，小根堆得到字典序最小的顺序。",
      },
      {
        type: "code",
        title: "用 Kahn 同时求层号",
        code: `std::vector<int> level(n, 0);
std::queue<int> ready;
for (int i = 0; i < n; ++i) {
    if (indegree[i] == 0) ready.push(i);
}

int visited = 0;
while (!ready.empty()) {
    const int u = ready.front();
    ready.pop();
    ++visited;
    for (int v : successors[u]) {
        level[v] = std::max(level[v], level[u] + 1);
        if (--indegree[v] == 0) ready.push(v);
    }
}
// visited != n 说明图中有环，层号不可信`,
      },
      {
        type: "h",
        text: "层号就是关键路径长度",
      },
      {
        type: "p",
        text: "把没有前驱的节点记为第 0 层，其余节点的层号等于所有前驱层号的最大值加一。层号不是随便编号：它等于从任一源点到该节点的最长依赖链长度，也就是这个节点最早能在第几轮被发射。整张图的深度等于最大层号，也是并行加速的理论下界。",
      },
      {
        type: "p",
        text: "同一层的节点互不依赖，可以放进同一轮并行执行。对端侧小图来说，分层是最容易实现的并行方案：按层发射、层末汇合，不需要复杂的依赖跟踪。层宽越大，可并行的任务越多；层宽很小但层数很深的图，叫「长链图」，并行度天然受限，优化重心应该放在缩短单节点延迟上。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "层同步不是免费的",
        text: "按层执行会在每层末尾插入屏障：同一层里一个 200 微秒的卷积和一个 2 微秒的 ReLU 并排，快核只能等慢核。层数越多、层内越不均匀，屏障浪费越大。分层调度适合形状规整的子图；真正追求利用率时，调度器会按依赖就绪异步发射，用事件而不是屏障同步。",
      },
      {
        type: "table",
        headers: ["策略", "并行度", "调度开销", "适用场景"],
        rows: [
          ["深度优先单流", "无", "最低", "小图、首帧延迟敏感"],
          ["分层同步", "层宽", "每层一次屏障", "形状规整的子图"],
          ["就绪队列异步", "依赖允许即并行", "原子与事件", "多流、异构后端"],
          ["关键路径优先", "依赖允许即并行", "优先级维护", "尾延迟敏感的服务"],
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "关键路径与 Amdahl 上限" },
      {
        type: "p",
        text: "关键路径是源点到汇点的最长路径，按耗时加权，而不只是节点个数。若关键路径占总时长的六成，即使把其余部分并行到零，端到端也只能降到六成，这就是 Amdahl 定律在图上的形态。端侧推理里，关键路径常被注意力、LayerNorm 这类归约算子占据，它们的延迟很难靠增加核数摊薄，只能靠更快的单核实现或融合来缩短。",
      },
      {
        type: "p",
        text: "拓扑排序只保证依赖合法，不保证性能。执行计划还要把「同时就绪」的节点映射到线程或流：映射太激进会争抢带宽，映射太保守会让核空转。工程上常用带权就绪队列，优先发射能尽早释放大张量的分支，把峰值内存压下来，再考虑并行宽度。",
      },
      {
        type: "table",
        headers: ["算法", "复杂度", "额外能力"],
        rows: [
          ["Kahn + 队列", "O(V+E)", "拓扑序、环检测"],
          ["Kahn + 小根堆", "O((V+E)logV)", "字典序确定顺序"],
          ["DFS 后序", "O(V+E)", "递归栈上检测回边"],
          ["最长路径 DP", "O(V+E)", "层号、关键路径长度"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "确定性来自规则，不来自运气",
        text: "同一个模型两次运行必须给出相同结果，而调度顺序会影响浮点累加的顺序。用小根堆固定拓扑序、把归约树的形状写死，比在测试里反复重跑更能保证可复现。",
      },
    ],
    quiz: [
      {
        q: "节点 v 的层号 level[v] 的准确定义是？",
        options: [
          "v 的直接前驱个数",
          "从任一源点到 v 的最长依赖链长度",
          "v 的直接后继个数",
          "图中节点的总层数",
        ],
        answer: 1,
        explanation:
          "层号是「最早可执行轮次」，等于所有前驱层号最大值加一，也就是源点到 v 的最长依赖链长度，而不是前驱数量。",
      },
      {
        q: "Kahn 结束后已输出的节点数少于 n，最准确的结论是？",
        options: [
          "图一定不连通",
          "还剩节点入度为正，图中存在环",
          "存在没有后继的节点",
          "入度数组算错了",
        ],
        answer: 1,
        explanation:
          "没有环时所有节点最终入度都会降到 0；输出不足，说明剩余节点互相构成环，谁也无法先执行。",
      },
    ],
    interview: [
      {
        q: "按层调度和按依赖就绪调度，端侧你会怎么选？",
        a: "先看图的形状与设备核数。形状规整、层宽足够时，分层调度实现简单、屏障成本可控，适合小图与首帧；层内负载极不均匀或层宽很小，就改用就绪队列异步发射，用事件同步换取利用率，但要接受更复杂的依赖跟踪与更差的确定性。",
      },
      {
        q: "为什么拓扑序不唯一会给测试带来麻烦？",
        a: "顺序不同会改变中间张量的存活时间、内存复用方式，甚至浮点累加的分组，从而让峰值内存与末位结果出现差异。工程上要固定规则，例如小根堆定序、固定归约树，并在测试中比较容差而不是逐位相等。",
      },
    ],
    exercise: {
      title: "DAG 分层：层号与图深度",
      brief:
        "读取一张计算图的前驱表，计算每个节点的层号与整张图的深度；若图中存在环，则报告 cycle。",
      requirements: [
        "读取节点数 n（1 ≤ n ≤ 1000）",
        "随后 n 行，第 i 行先读前驱个数 k，再读 k 个前驱编号",
        "无前驱的节点层号为 0，其余为所有前驱层号最大值加一",
        "无环时输出 depth: 与 levels: 两行",
        "有环时只输出 cycle",
      ],
      starter: `#include <iostream>
#include <vector>
#include <queue>
#include <algorithm>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::vector<int>> successors(n);
    std::vector<int> indegree(n, 0);

    for (int node = 0; node < n; ++node) {
        int k = 0;
        std::cin >> k;
        for (int j = 0; j < k; ++j) {
            int dependency = 0;
            std::cin >> dependency;
            // TODO: 建立 dependency -> node 的边，并维护入度
        }
    }

    std::vector<int> level(n, 0);
    std::queue<int> ready;
    // TODO: 把入度为 0 的节点放入队列
    // TODO: Kahn 主循环，更新后继层号与入度
    // TODO: 若处理数量不足 n，输出 cycle
    // TODO: 否则输出 depth 与 levels

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <queue>
#include <algorithm>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::vector<int>> successors(n);
    std::vector<int> indegree(n, 0);

    for (int node = 0; node < n; ++node) {
        int dependency_count = 0;
        std::cin >> dependency_count;
        for (int j = 0; j < dependency_count; ++j) {
            int dependency = 0;
            std::cin >> dependency;
            successors[dependency].push_back(node);
            ++indegree[node];
        }
    }

    std::vector<int> level(n, 0);
    std::queue<int> ready;
    for (int node = 0; node < n; ++node) {
        if (indegree[node] == 0) ready.push(node);
    }

    int visited = 0;
    int depth = 0;
    while (!ready.empty()) {
        const int node = ready.front();
        ready.pop();
        ++visited;
        depth = std::max(depth, level[node]);
        for (int next : successors[node]) {
            level[next] = std::max(level[next], level[node] + 1);
            if (--indegree[next] == 0) ready.push(next);
        }
    }

    if (visited != n) {
        std::cout << "cycle\\n";
        return 0;
    }

    std::cout << "depth: " << depth << '\\n';
    std::cout << "levels:";
    for (int value : level) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "入度记录的是「还有几个前驱没执行」。每弹出一个节点，就把它所有后继的层号更新为 max(当前层号, 前驱层号 + 1)，再把后继入度减一。最后用已处理节点数判断是否有环。",
      success: "你已经能把一张图排成确定的执行轮次，并认出依赖链带来的并行上限。下一步，把相邻算子融合成一个 kernel，直接消掉中间张量。",
      tests: [
        {
          name: "三节点依赖链",
          stdin: "3\n0\n1 0\n1 1\n",
          expected: "depth: 2\nlevels: 0 1 2\n",
        },
        {
          name: "菱形依赖",
          stdin: "4\n0\n1 0\n1 0\n2 1 2\n",
          expected: "depth: 2\nlevels: 0 1 1 2\n",
        },
        {
          name: "两节点成环",
          stdin: "2\n1 1\n1 0\n",
          expected: "cycle\n",
        },
      ],
    },
  },
  {
    id: "operator-fusion",
    trackId: "inference",
    module: "数值与计算图",
    title: "算子融合：Conv+BN+ReLU 的代数折叠",
    subtitle: "融合不是把代码写在一起，而是先证明两个算子可以交换、可以合并。",
    difficulty: 3,
    minutes: 36,
    tags: ["fusion", "BatchNorm", "kernel-fusion", "bandwidth"],
    objectives: [
      "解释融合减少的是带宽而不是计算量",
      "推导 Conv 与推理期 BN 的等价折叠公式",
      "说明融合在属性、数据类型与精度上的前置条件",
      "评估融合对内存峰值与 kernel 数量的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "端侧推理的大多数算子不是算不动，而是搬不动。Conv 后面接 BN 再接 ReLU，如果逐个执行，每个算子都要把整个特征图写回内存再读出来：一次 56×56×256 的 FP32 特征图约 3.2 MB，三次往返就是近 10 MB 的流量，而真正有用的计算可能只有几十微秒。融合的价值首先是把这些中间张量留在寄存器或 L1 里。",
      },
      {
        type: "p",
        text: "推理期的 BN 是一个逐通道的仿射变换：y = gamma * (x - mean) / sqrt(var + eps) + beta。把它写成 y = a * x + b，其中 a = gamma / sqrt(var + eps)，b = beta - mean * a，就得到了一个缩放加偏置。Conv 本身也是仿射的：z = W * x + c。两个仿射变换复合仍然是仿射变换，所以可以先把参数折进卷积核，运行时只跑一个 Conv。",
      },
      {
        type: "code",
        title: "逐通道折叠：把 BN 吸收进卷积权重",
        code: `for (int co = 0; co < Cout; ++co) {
    const double scale = gamma[co] / std::sqrt(var[co] + eps);
    // 权重按输出通道缩放
    for (int k = 0; k < Cin * KH * KW; ++k) {
        W_folded[co * K + k] = W[co * K + k] * scale;
    }
    // 偏置：先减均值，再缩放，最后加 beta
    b_folded[co] = (b[co] - mean[co]) * scale + beta[co];
}
// 折叠后图里只剩一个 Conv，BN 节点与它的输出张量一起消失`,
      },
      {
        type: "h",
        text: "融合的三个前置条件",
      },
      {
        type: "p",
        text: "第一，语义必须等价：BN 必须处于推理模式，统计量是冻结的常量；训练模式下 mean 与 var 来自当前 batch，折叠会把动态统计量固化成常量，结果直接错。第二，形状与属性必须兼容：Conv 的 group、dilation、pads 不同，BN 就不能共用同一组缩放系数；逐通道参数的长度必须等于输出通道数。第三，数据类型要能承受折叠：FP16 下把很小的 BN 缩放乘进权重，可能下溢成 0，反过来也可能溢出，通常先用 FP32 折叠再量化。",
      },
      {
        type: "table",
        headers: ["融合模式", "前置条件", "省掉什么", "风险"],
        rows: [
          ["Conv + BN", "推理模式，BN 参数为常量", "一次全图读写", "训练态误折叠"],
          ["Conv + BN + ReLU", "同上，ReLU 为逐元素", "再省一次中间张量", "负半轴语义需一致"],
          ["MatMul + Add", "Add 是 bias 广播", "一次输出往返", "广播维度写错"],
          ["LayerNorm + 残差", "形状与 dtype 一致", "归约后的往返", "累加精度不足"],
        ],
      },
      {
        type: "p",
        text: "融合还会改变内存峰值。未融合时，Conv 的输出、BN 的输出、ReLU 的输出要同时存在或反复复用；融合后只剩最终输出。规划器因此可以把省下来的空间分给别的张量，或者在同样内存下支持更大的 batch。反过来说，融合也会改变 kernel 的寄存器压力：把 ReLU 塞进卷积尾端，可能让原本能跑满的 tile 因为寄存器不够而掉一个档位，收益被抵消。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "浮点折叠不是恒等变换",
        text: "先乘后加与先加后乘在实数上等价，在浮点上只有近似等价。折叠会改变舍入顺序，端到端误差通常在 1e-6 量级，但对已经量化到 int8 的模型可能被放大。上线前要用真实输入做逐层对比，确认最大绝对误差在预算内。",
      },
    ],
    deepDive: [
      { type: "h", text: "融合的本质是减少物化" },
      {
        type: "p",
        text: "把算子融合理解成「省掉一次函数调用」是错的。真正的收益来自不物化中间张量：生产者算出的每个元素，消费者立刻在寄存器里用掉，不经过 L2 甚至不经过 L1。这也是为什么融合对带宽受限的端侧收益远大于算力受限的服务器：服务器有更大的缓存和更高的带宽，物化一次的成本被摊薄了。",
      },
      {
        type: "p",
        text: "工业级实现通常分两步：图级先做模式匹配与代数改写，把 Conv+BN 折成单个 Conv；kernel 级再把 ReLU 这类逐元素操作编进卷积的 epilogue。前者改的是图结构，后者改的是代码生成。只做前者，仍然要写一次 Conv 输出；只做后者，BN 的额外读写还在。两者都做，才能把中间流量降到零。",
      },
      {
        type: "table",
        headers: ["层次", "手段", "改什么", "典型收益"],
        rows: [
          ["图级", "BN 折叠、常量折叠", "节点与权重", "少一个节点与一次读写"],
          ["图级", "相邻逐元素合并", "节点边界", "少若干中间张量"],
          ["kernel 级", "epilogue 融合", "代码生成", "输出直接写回"],
          ["内存级", "原地复用", "缓冲区", "峰值下降"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先用参考实现验证等价性",
        text: "折叠前后各跑一遍 FP64 参考实现，比较每一层的输出，是发现公式错误最快的方法。不要等到端到端精度掉了才回头怀疑融合。",
      },
    ],
    quiz: [
      {
        q: "推理期把 BN 折进 Conv，最主要的收益是？",
        options: [
          "减少卷积的乘加次数",
          "省掉 BN 对特征图的读写与一次 kernel 启动",
          "自动完成量化",
          "让卷积变成 depthwise",
        ],
        answer: 1,
        explanation:
          "折叠不改变卷积的计算量，它消掉的是 BN 节点的额外读写和启动开销；在带宽受限的端侧，这部分往往才是瓶颈。",
      },
      {
        q: "下列哪种情况不能安全地做 Conv+BN 折叠？",
        options: [
          "BN 处于推理模式，统计量为常量",
          "BN 仍处于训练模式，使用当前 batch 统计量",
          "卷积与 BN 的输出通道数一致",
          "折叠在 FP32 下完成后再量化",
        ],
        answer: 1,
        explanation:
          "训练态的 mean 与 var 依赖当前 batch，不是常量；把它折进权重等于把动态统计量固化，结果会错。",
      },
    ],
    interview: [
      {
        q: "Conv+BN 融合的数学推导是什么？",
        a: "BN 是逐通道仿射变换 y = a*x + b，a = gamma/sqrt(var+eps)，b = beta - mean*a。卷积对每个输出通道也是仿射的：z = W*x + c。把 BN 作用在卷积输出上，得到 a*(W*x + c) + b = (a*W)*x + (a*c + b)，因此只需把每个输出通道的权重整体乘 a、偏置替换为 a*c + b。",
      },
      {
        q: "融合一定更快吗？什么情况下会变慢？",
        a: "不一定。融合会增加单个 kernel 的寄存器与指令压力，可能降低 occupancy 或触发寄存器溢出；如果原本两个 kernel 各自都能跑满，融合后尾端逐元素操作让 tile 变小，反而更慢。判断标准是实测端到端时间与峰值内存，而不是融合的节点数量。",
      },
    ],
    exercise: {
      title: "逐通道折叠 Conv 后的 BN",
      brief:
        "给定每个输出通道的卷积权重、偏置与 BN 参数，输出折叠后的权重与偏置；参数非法时报告 invalid。",
      requirements: [
        "读取通道数 C 与 eps",
        "随后 C 行，每行依次是 w b gamma beta mean var",
        "按 scale = gamma / sqrt(var + eps) 折叠权重与偏置",
        "每行输出 c<i>: w=<值> b=<值>，保留 6 位小数",
        "若 var + eps ≤ 0，该行输出 c<i>: invalid",
      ],
      starter: `#include <iostream>
#include <iomanip>
#include <cmath>

int main() {
    int channels = 0;
    double eps = 0.0;
    if (!(std::cin >> channels >> eps)) return 0;

    std::cout << std::fixed << std::setprecision(6);
    for (int i = 0; i < channels; ++i) {
        double w = 0.0, b = 0.0;
        double gamma = 0.0, beta = 0.0;
        double mean = 0.0, var = 0.0;
        std::cin >> w >> b >> gamma >> beta >> mean >> var;

        // TODO: 判断 var + eps 是否为正
        // TODO: 计算 scale 与折叠后的权重、偏置
        // TODO: 输出 c<i>: w=... b=...
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <iomanip>
#include <cmath>

int main() {
    int channels = 0;
    double eps = 0.0;
    if (!(std::cin >> channels >> eps)) return 0;

    std::cout << std::fixed << std::setprecision(6);
    for (int i = 0; i < channels; ++i) {
        double w = 0.0, b = 0.0;
        double gamma = 0.0, beta = 0.0;
        double mean = 0.0, var = 0.0;
        std::cin >> w >> b >> gamma >> beta >> mean >> var;

        const double variance = var + eps;
        if (variance <= 0.0) {
            std::cout << "c" << i << ": invalid\\n";
            continue;
        }

        const double scale = gamma / std::sqrt(variance);
        const double folded_w = w * scale;
        const double folded_b = (b - mean) * scale + beta;
        std::cout << "c" << i << ": w=" << folded_w
                  << " b=" << folded_b << '\\n';
    }
    return 0;
}`,
      hint: "先把 BN 写成 y = scale * x + shift，其中 scale = gamma / sqrt(var + eps)。卷积输出乘上 scale，等价于把每个输出通道的卷积权重都乘 scale；偏置则先减 mean 再乘 scale，最后加 beta。",
      success: "你已经能把两个算子折成一个，并且知道等价性依赖哪些前提。下一步，看看解码阶段的 KV Cache 为什么会成为显存与带宽的主角。",
      tests: [
        {
          name: "单位 BN 近似保持权重",
          stdin: "1 0.00001\n4 1 1 0 0 1\n",
          expected: "c0: w=3.999980 b=0.999995\n",
        },
        {
          name: "两个通道各自缩放",
          stdin: "2 1\n2 3 2 1 1 3\n-1 0 1 0.5 0 0\n",
          expected: "c0: w=2.000000 b=3.000000\nc1: w=-1.000000 b=0.500000\n",
        },
        {
          name: "方差非法",
          stdin: "1 0\n2 1 1 0 0 0\n",
          expected: "c0: invalid\n",
        },
      ],
    },
  },
  {
    id: "kv-cache",
    trackId: "inference",
    module: "系统级推理优化",
    title: "KV Cache：从连续分配到分页管理",
    subtitle: "解码阶段最贵的不是算力，而是为了不重算历史而不断增长的显存。",
    difficulty: 3,
    minutes: 38,
    tags: ["KV-cache", "PagedAttention", "memory", "decode"],
    objectives: [
      "说明 KV Cache 用显存换掉了哪部分重复计算",
      "估算单请求 KV Cache 的字节数",
      "用 block table 描述分页 KV Cache 的分配与释放",
      "分析块大小、碎片与共享前缀之间的权衡",
    ],
    concepts: [
      {
        type: "p",
        text: "自回归解码每步只算一个新 token，但注意力需要这个 token 与全部历史 token 的 K、V。若每步重算历史，复杂度会退化成序列长度的平方；KV Cache 把每层算过的 K、V 存下来，每步只追加一组，把重算变成访存。代价是显存随序列长度线性增长，而且这部分增长在请求结束前不会释放。",
      },
      {
        type: "p",
        text: "最直观的做法是为每个请求预留一段连续显存，长度按模型最大上下文（例如 4096）分配。实际请求可能只有 200 个 token，于是九成以上空间被浪费；不同请求长度不一，还会在显存里留下大小不等的空洞。连续分配另一个问题是无法共享：两个请求的 system prompt 完全相同，也要各存一份。",
      },
      {
        type: "p",
        text: "PagedAttention 借用操作系统的分页思想：把 KV Cache 切成固定大小的 block，例如每个 block 存 16 个 token 的 K 与 V；每个序列维护一张 block table，记录逻辑块号到物理块号的映射。生成新 token 时只追加一个块，块可以散落在显存任意位置，因此不需要连续空间，碎片被压到单个块以内。",
      },
      {
        type: "code",
        title: "追加一个 token 时的块表更新",
        code: `// 逻辑位置 pos 落在第 pos / block_size 个逻辑块
const int logical = pos / block_size;
if (logical == static_cast<int>(table.size())) {
    table.push_back(allocator.allocate());   // 物理块可来自任意位置
}
const int physical = table[logical];
const int slot = pos % block_size;
store_kv(physical, slot, key, value);`,
      },
      {
        type: "h",
        text: "块大小是权衡，不是常数",
      },
      {
        type: "p",
        text: "块越小，内部碎片越少，但 block table 越长、访存越不连续，注意力 kernel 要按块 gather，表项本身也占显存与带宽；块越大，表项开销下降，尾部浪费上升。工程上常取 16 或 32，并按 head_dim 与 kernel 的向量宽度对齐。共享前缀则用引用计数：多个序列指向同一物理块，写时复制，最后一个引用消失时才真正释放。",
      },
      {
        type: "table",
        headers: ["方案", "碎片", "共享能力", "实现复杂度"],
        rows: [
          ["连续预分配", "内部浪费大", "无法共享", "低"],
          ["分页块表", "块内尾部浪费", "可按块共享", "中"],
          ["前缀共享 + COW", "同上", "强，需引用计数", "高"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "解码是带宽题，不是算力题",
        text: "单 token 解码时，矩阵乘退化成矩阵向量乘，算术强度极低，瓶颈在把权重与 KV Cache 从显存搬到计算单元。优化 KV Cache 的布局与容量，往往比优化算力更有效；GQA 与 MQA 通过减少 KV head 数，直接砍掉这部分流量。",
      },
    ],
    deepDive: [
      { type: "h", text: "容量规划：先算清一个 token 多贵" },
      {
        type: "p",
        text: "一个 token 在一层里的 KV 字节数等于 2 × heads × head_dim × bytes。乘以层数得到每 token 总量，再乘以并发序列数与平均长度，就是稳态占用。以 32 层、32 head、head_dim 128、FP16 为例，每 token 约 512 KB，单请求 2048 token 就要 1 GB，这解释了长上下文为什么必须靠 GQA、KV 量化或滑动窗口。",
      },
      {
        type: "p",
        text: "容量不够时有两种策略：swap 把整块换出到 CPU 或闪存，preemption 直接丢弃并稍后重算。换出保留进度但要付拷贝带宽，重算省显存但要重新跑前向。剩余序列越长，重算越贵；带宽越窄，换出越亏。调度器通常按优先级与剩余 token 数决定牺牲谁。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把 block table 当索引，不要当数据",
        text: "注意力 kernel 每个线程都要查表，表项应尽量小并放在片上；块号用 32 位整数，块内偏移用位运算而不是除法，能省下可观的指令与延迟。",
      },
    ],
    quiz: [
      {
        q: "分页 KV Cache 最主要解决的是什么问题？",
        options: [
          "减少注意力需要的乘加次数",
          "消除连续分配的内部碎片，并让块级共享成为可能",
          "提升模型本身的精度",
          "减少 Transformer 的层数",
        ],
        answer: 1,
        explanation:
          "分页不改变注意力的计算量，它解决的是按最大长度预分配造成的浪费，以及连续空间无法共享前缀的问题。",
      },
      {
        q: "把 KV block 设得过小，最主要的代价是？",
        options: [
          "block table 变长、访存不连续，管理开销上升",
          "内部碎片显著增大",
          "无法再释放显存",
          "注意力结果精度下降",
        ],
        answer: 0,
        explanation:
          "块越小尾部浪费越少，但表项数量与查表、gather 的开销上升，kernel 也更难做连续访存。",
      },
    ],
    interview: [
      {
        q: "为什么说解码阶段的 KV Cache 是带宽瓶颈？",
        a: "每生成一个 token 都要把全部历史 K、V 以及模型权重读一遍，却只做一次矩阵向量乘，算术强度很低。GPU 或 NPU 的算力大量闲置，时间花在搬运上；因此减少 KV 字节数、提高访存连续性，比提升峰值算力更有效。",
      },
      {
        q: "多个请求共享同一段 system prompt，KV Cache 怎么复用？",
        a: "把前缀对应的物理块在请求之间共享，每个块维护引用计数；新请求的 block table 直接指向这些块，写入时触发写时复制，分配新块并复制旧内容，最后一个引用释放时才回收。这样前缀只算一次、只存一份。",
      },
    ],
    exercise: {
      title: "模拟分页 KV Cache 的块分配",
      brief:
        "按操作序列模拟分页 KV Cache：分配、追加与释放，最后输出占用块数、尾部浪费与每个活跃序列的块数。",
      requirements: [
        "读取块大小 B（1 ≤ B ≤ 1024）",
        "随后若干行操作：alloc <seq> <tokens>、append <seq> <tokens>、free <seq>",
        "序列的块数等于 token 数按 B 向上取整",
        "输出 blocks: 总块数与 waste: 总槽位减总 token 数",
        "按序列编号升序输出 seq <id>: <块数>，无活跃序列则不输出",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>
#include <algorithm>

int main() {
    long long block_size = 0;
    if (!(std::cin >> block_size)) return 0;

    std::unordered_map<int, long long> tokens;
    long long total_blocks = 0;

    std::string op;
    while (std::cin >> op) {
        if (op == "alloc") {
            int id = 0;
            long long length = 0;
            std::cin >> id >> length;
            // TODO: 记录长度并累加块数
        } else if (op == "append") {
            int id = 0;
            long long length = 0;
            std::cin >> id >> length;
            // TODO: 只累加新增的块数
        } else if (op == "free") {
            int id = 0;
            std::cin >> id;
            // TODO: 释放该序列占用的块
        }
    }

    // TODO: 统计 waste 与按编号升序输出
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>
#include <algorithm>

int main() {
    long long block_size = 0;
    if (!(std::cin >> block_size)) return 0;

    std::unordered_map<int, long long> tokens;
    long long total_blocks = 0;

    const auto blocksFor = [block_size](long long length) {
        return (length + block_size - 1) / block_size;
    };

    std::string op;
    while (std::cin >> op) {
        if (op == "alloc") {
            int id = 0;
            long long length = 0;
            std::cin >> id >> length;
            tokens[id] = length;
            total_blocks += blocksFor(length);
        } else if (op == "append") {
            int id = 0;
            long long length = 0;
            std::cin >> id >> length;
            const long long old_length = tokens[id];
            const long long new_length = old_length + length;
            total_blocks += blocksFor(new_length) - blocksFor(old_length);
            tokens[id] = new_length;
        } else if (op == "free") {
            int id = 0;
            std::cin >> id;
            const auto it = tokens.find(id);
            if (it != tokens.end()) {
                total_blocks -= blocksFor(it->second);
                tokens.erase(it);
            }
        }
    }

    long long live_tokens = 0;
    for (const auto& entry : tokens) live_tokens += entry.second;

    std::cout << "blocks: " << total_blocks << '\\n';
    std::cout << "waste: " << total_blocks * block_size - live_tokens << '\\n';

    std::vector<int> ids;
    ids.reserve(tokens.size());
    for (const auto& entry : tokens) ids.push_back(entry.first);
    std::sort(ids.begin(), ids.end());
    for (int id : ids) {
        std::cout << "seq " << id << ": " << blocksFor(tokens[id]) << '\\n';
    }
    return 0;
}`,
      hint: "append 不要重新按总长度全量累加，否则会重复计数；应该用「新长度所需块数减去旧长度所需块数」。waste 等于总块数乘块大小，减去所有活跃序列的 token 总数。",
      success: "你已经能把显存碎片问题翻译成块表与引用计数。下一步，把整个请求的临时内存收进一个可复位的 arena。",
      tests: [
        {
          name: "分配后追加",
          stdin: "4\nalloc 1 6\nappend 1 3\nalloc 2 4\n",
          expected: "blocks: 4\nwaste: 3\nseq 1: 3\nseq 2: 1\n",
        },
        {
          name: "释放后继续追加",
          stdin: "8\nalloc 1 10\nalloc 2 5\nfree 1\nappend 2 4\n",
          expected: "blocks: 2\nwaste: 7\nseq 2: 2\n",
        },
        {
          name: "整块释放后重新分配",
          stdin: "16\nalloc 3 16\nfree 3\nalloc 4 5\n",
          expected: "blocks: 1\nwaste: 11\nseq 4: 1\n",
        },
      ],
    },
  },
  {
    id: "arena-allocator",
    trackId: "inference",
    module: "系统级推理优化",
    title: "Arena 分配器：把请求级内存变成一次指针加法",
    subtitle: "推理的热路径上，最好的分配就是不分配。",
    difficulty: 2,
    minutes: 30,
    tags: ["arena", "allocator", "alignment", "peak-memory"],
    objectives: [
      "解释 arena 为什么能把分配成本压到几条指令",
      "按对齐要求计算偏移并统计填充浪费",
      "用峰值与复用说明 arena 与生命周期规划的配合",
      "识别 arena 的悬垂指针与线程安全风险",
    ],
    concepts: [
      {
        type: "p",
        text: "推理请求的生命周期很短：一次前向要创建几十到上百个中间张量，请求结束全部释放。若每个张量都走一次 malloc 与 free，分配器元数据、锁与碎片会吃掉可观的端到端时间，而且每次拿到的地址不固定，缓存行为也不稳定。",
      },
      {
        type: "p",
        text: "Arena 的思路是向系统要一大块内存，之后所有分配都在这块里做指针加法：维护一个 offset，每次分配把 offset 按对齐向上取整，返回旧值，再前进 size。释放不做任何事，reset 把 offset 归零，整块内存立刻可复用。这要求对象的生命周期严格 LIFO，或者至少能按阶段整体回收。",
      },
      {
        type: "code",
        title: "Bump 分配与复位",
        code: `class Arena {
public:
    explicit Arena(std::size_t bytes) : buffer_(bytes) {}

    void* allocate(std::size_t size, std::size_t align) {
        const std::size_t aligned = (offset_ + align - 1) / align * align;
        if (aligned + size > buffer_.size()) return nullptr;  // 交给调用方降级
        void* ptr = buffer_.data() + aligned;
        offset_ = aligned + size;
        peak_ = std::max(peak_, offset_);
        return ptr;
    }

    void reset() { offset_ = 0; }   // 不析构，不归还系统

private:
    std::vector<std::byte> buffer_;
    std::size_t offset_ = 0;
    std::size_t peak_ = 0;
};`,
      },
      {
        type: "h",
        text: "对齐既是正确性也是性能",
      },
      {
        type: "p",
        text: "SIMD 与 DMA 通常要求 16、32 或 64 字节对齐；不对齐的访存可能跨缓存行，甚至触发硬件异常。对齐的代价是填充：每次分配最多浪费 align-1 字节。把频繁一起访问的小张量按 64 字节对齐，可以避免 false sharing，也能让编译器放心生成向量指令。",
      },
      {
        type: "table",
        headers: ["方案", "分配成本", "碎片", "生命周期要求"],
        rows: [
          ["通用 malloc", "元数据 + 锁", "外部碎片", "任意"],
          ["Arena / bump", "几条算术指令", "仅对齐填充", "可整体复位"],
          ["固定大小池", "一次链表弹出", "按档位内耗", "单对象释放"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "reset 之后，旧指针全部失效",
        text: "arena 不会检查你是否还在使用旧对象，继续访问就是悬垂指针；两个线程同时 bump 需要原子操作，或干脆每个线程一个 arena。arena 适合请求级作用域，不适合长生命周期对象，也不适合大小差异极大的分配混在一起。",
      },
      {
        type: "p",
        text: "执行计划会把 arena 与拓扑序结合：按拓扑序为每个张量分配 offset，引用计数归零时把空间还给空闲链表，后面的张量直接复用。这样峰值内存接近理论下界，而分配本身仍是几次比较与指针运算。workspace、KV block、临时缓冲区通常各用一个独立 arena，避免互相撑大峰值。",
      },
    ],
    deepDive: [
      { type: "h", text: "峰值由生命周期决定，不由总量决定" },
      {
        type: "p",
        text: "所有中间张量的总大小可能远大于峰值，因为很多张量并不同时存活。按拓扑序模拟引用计数，就能算出理论峰值；arena 的 offset 分配只要不早于最后一次使用回收，就不会超过这个峰值。反过来，如果为省事让所有张量活到请求结束，峰值会退化成总和。",
      },
      {
        type: "p",
        text: "对齐浪费在规划器里要单独统计：每个张量最多浪费 align-1 字节，几百个张量累计可能到几 KB，对端侧紧张的显存不算小。按大小分档对齐，小张量 16 字节、大张量 64 字节，是常见的折中。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测再换",
        text: "把 malloc 换成 arena 之前，先用采样确认分配真的在热路径上；有些框架的瓶颈是算子本身，换分配器只会增加复杂度与内存占用。",
      },
    ],
    quiz: [
      {
        q: "arena 可以安全 reset 的前提是？",
        options: [
          "所有分配出去的对象都已不再被使用",
          "内存已经被清零",
          "所有工作线程都已退出",
          "内存块按页对齐",
        ],
        answer: 0,
        explanation:
          "reset 只是把 offset 归零，不会析构任何对象；只要还有指针指向旧区域，复位后继续访问就是未定义行为。",
      },
      {
        q: "arena 中的对齐填充来自哪里？",
        options: [
          "分配器元数据",
          "把当前 offset 向上取整到对齐边界",
          "页表映射",
          "编译器的栈对齐",
        ],
        answer: 1,
        explanation:
          "每次分配先把 offset 向上取整到 align 的倍数，返回该地址，多出来的字节就是填充浪费。",
      },
    ],
    interview: [
      {
        q: "为什么推理框架偏爱 arena，而不是通用 malloc？",
        a: "推理的分配模式高度可预测：请求开始分配、请求结束整体释放，生命周期与请求对齐。arena 把分配降成指针加法，没有锁与元数据开销，地址连续、缓存友好，还能在规划阶段算出峰值并提前预留。代价是必须保证作用域与复位时机正确。",
      },
      {
        q: "多线程同时使用 arena 要注意什么？",
        a: "全局共享一个 arena 时，bump 需要原子操作或加锁，否则两个线程会拿到重叠区域；更常见的做法是每线程一个 arena 或每请求一个 arena，只在合并结果时同步。还要避免一个线程分配、另一个线程 reset。",
      },
    ],
    exercise: {
      title: "按对齐分配并统计峰值",
      brief:
        "模拟一个 bump arena：处理若干次分配与复位，输出每次分配到的偏移，以及最终偏移、峰值与总填充。",
      requirements: [
        "读取操作数 q（1 ≤ q ≤ 1000）",
        "随后 q 行：alloc <bytes> <align> 或 reset",
        "分配返回的偏移必须向上取整到 align 的倍数",
        "每次 alloc 输出 at: <偏移>",
        "最后输出 used:、peak: 与 padding: 三行",
      ],
      starter: `#include <iostream>
#include <string>
#include <algorithm>

int main() {
    int q = 0;
    if (!(std::cin >> q)) return 0;

    long long offset = 0;
    long long peak = 0;
    long long padding = 0;

    for (int i = 0; i < q; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "alloc") {
            long long bytes = 0;
            long long align = 0;
            std::cin >> bytes >> align;
            // TODO: 向上取整，累计 padding，返回偏移
            // TODO: 更新 offset 与 peak
        } else if (op == "reset") {
            // TODO: 复位 offset，peak 与 padding 保留
        }
    }

    // TODO: 输出 used、peak、padding
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <algorithm>

int main() {
    int q = 0;
    if (!(std::cin >> q)) return 0;

    long long offset = 0;
    long long peak = 0;
    long long padding = 0;

    for (int i = 0; i < q; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "alloc") {
            long long bytes = 0;
            long long align = 0;
            std::cin >> bytes >> align;

            const long long aligned = (offset + align - 1) / align * align;
            padding += aligned - offset;
            std::cout << "at: " << aligned << '\\n';

            offset = aligned + bytes;
            peak = std::max(peak, offset);
        } else if (op == "reset") {
            offset = 0;
        }
    }

    std::cout << "used: " << offset << '\\n';
    std::cout << "peak: " << peak << '\\n';
    std::cout << "padding: " << padding << '\\n';
    return 0;
}`,
      hint: "向上取整可以写成 (offset + align - 1) / align * align。填充量等于对齐后的地址减去对齐前的 offset；reset 只清零 offset，peak 记录历史最大值，不能一起清。",
      success: "你已经能把请求级内存压成一次指针加法，并算清对齐的代价。下一步，用固定 worker 与有界队列把任务安全地分出去。",
      tests: [
        {
          name: "连续分配与填充",
          stdin: "3\nalloc 5 4\nalloc 8 8\nalloc 1 4\n",
          expected: "at: 0\nat: 8\nat: 16\nused: 17\npeak: 17\npadding: 3\n",
        },
        {
          name: "复位后复用但峰值保留",
          stdin: "4\nalloc 10 8\nalloc 6 8\nreset\nalloc 3 4\n",
          expected: "at: 0\nat: 16\nat: 0\nused: 3\npeak: 22\npadding: 6\n",
        },
        {
          name: "页级对齐无填充",
          stdin: "2\nalloc 64 64\nalloc 1 64\n",
          expected: "at: 0\nat: 64\nused: 65\npeak: 65\npadding: 0\n",
        },
      ],
    },
  },
  {
    id: "thread-pool-infer",
    trackId: "inference",
    module: "系统级推理优化",
    title: "推理线程池：有界队列与确定性归约",
    subtitle: "并行本身不产生正确性，固定的划分与固定的归约顺序才产生。",
    difficulty: 3,
    minutes: 38,
    tags: ["thread-pool", "bounded-queue", "backpressure", "reduction"],
    objectives: [
      "描述固定 worker 加有界任务队列的 fork-join 结构",
      "用准入控制解释过载时的拒绝与降级",
      "说明为什么浮点归约要固定分块与合并顺序",
      "识别线程池在异常、绑核与超订上的坑",
    ],
    concepts: [
      {
        type: "p",
        text: "推理线程池通常是固定 worker 加任务队列：主线程把算子或分块任务提交进队列，worker 取任务执行，最后在屏障处汇合。每个算子临时创建线程的代价在几十微秒量级，还会带来调度抖动；固定池能预热、绑核、控制队列长度与优先级。代价是要自己管理任务生命周期，不能让异常穿过线程边界。",
      },
      {
        type: "p",
        text: "队列必须有界。请求到达速度超过消费速度时，无界队列会让任务与输入张量一起堆积，内存上涨、排队延迟飙升，最后拖垮整个进程。有界队列配合拒绝或降级，是服务端过载保护的基本手段：队列满时直接返回忙、丢弃低优先级请求，或者退化成同步执行，都比无限排队可控。",
      },
      {
        type: "code",
        title: "固定分块的归约：结果与线程调度无关",
        code: `// 每个 worker 只写自己的 partial[worker_id]，互不共享缓存行
std::vector<double> partial(workers, 0.0);
std::vector<std::thread> pool;
for (int w = 0; w < workers; ++w) {
    pool.emplace_back([&, w] {
        const int begin = n * w / workers;
        const int end = n * (w + 1) / workers;
        double sum = 0.0;
        for (int i = begin; i < end; ++i) sum += data[i];
        partial[w] = sum;
    });
}
for (auto& t : pool) t.join();

double total = 0.0;
for (int w = 0; w < workers; ++w) total += partial[w];  // 固定顺序合并`,
      },
      {
        type: "h",
        text: "确定性来自划分，不来自运气",
      },
      {
        type: "p",
        text: "浮点加法不满足结合律：(a + b) + c 与 a + (b + c) 的结果可能差最后几位。若让 worker 抢任务、谁先完成谁先累加，同一个输入每次运行都可能得到不同结果，测试与回归就失去意义。做法是固定每个 worker 负责的区间，并按 worker 编号固定顺序合并；结果与线程调度完全无关。",
      },
      {
        type: "p",
        text: "线程数从物理核数起步，用真实负载扫描确定。超过物理核数只会增加上下文切换与缓存争用；手机的大小核混跑时，最慢的核会决定整批任务的完成时间，把计算线程绑到大核、把低优先级任务留给小核，通常能改善 P99。线程池还要处理任务异常：worker 里抛出的异常若逃逸，会直接 terminate，必须捕获后转成 exception_ptr 交给提交方。",
      },
      {
        type: "table",
        headers: ["划分方式", "负载均衡", "确定性", "适用场景"],
        rows: [
          ["静态均分", "规则负载下好", "强", "形状固定、可预测"],
          ["动态取块", "不规则负载下好", "弱，需固定归约", "变长序列、稀疏"],
          ["work stealing", "最好", "最弱", "递归、不规则任务"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "共享写是线程池最常见的 bug",
        text: "多个 worker 往同一个累加变量里写，需要原子操作或加锁，否则结果随机丢失更新；即使加锁，热点也会退化成串行。更好的做法是每线程局部累加，最后按固定顺序合并。",
      },
    ],
    deepDive: [
      { type: "h", text: "有界队列是背压，不是限流" },
      {
        type: "p",
        text: "限流发生在入口，按 QPS 丢请求；背压发生在下游，队列满时让生产者等待或失败。推理服务两者都要：入口按配额限流，执行层用有界队列感知真实消费能力。队列长度乘以单任务耗时，近似等于最坏排队延迟，这个数字要直接对应用户可接受的超时预算。",
      },
      {
        type: "p",
        text: "线程池在推理里有三种用法：算子内并行，把一个 GEMM 切成多块；请求间并发，多个请求共享 worker；流水线并行，把预处理、推理、后处理分到不同阶段。三者混用时，队列会互相争抢，必须给不同类别设置独立队列或优先级，否则一个长请求就能把短请求全部堵住。",
      },
      {
        type: "table",
        headers: ["现象", "可能原因", "处理"],
        rows: [
          ["吞吐上不去、CPU 未满", "队列太小或锁竞争", "加大队列、分段或无锁"],
          ["P99 抖动大", "超订、迁移、大小核混跑", "绑核、限制线程数"],
          ["结果偶发不一致", "归约顺序随调度变化", "固定分块与合并顺序"],
          ["进程被 terminate", "异常逃出 worker", "捕获并转 exception_ptr"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先做单线程版本，再做并行",
        text: "把单线程实现作为黄金参考，并行版本只在固定输入上比较输出与耗时。没有参考实现时，你无法区分「并行写错了」和「浮点本来就有误差」。",
      },
    ],
    quiz: [
      {
        q: "推理服务的任务队列设为无界，过载时最可能发生什么？",
        options: [
          "自动扩容",
          "任务与张量持续堆积，内存上涨且排队延迟失控",
          "吞吐立刻翻倍",
          "线程数自动增加",
        ],
        answer: 1,
        explanation:
          "无界队列把过载从「拒绝」变成「排队」，内存与延迟一起恶化；有界队列配合拒绝或降级才能把压力反馈回去。",
      },
      {
        q: "要让多线程浮点求和的结果可复现，最可靠的做法是？",
        options: [
          "增加线程数",
          "固定每个线程的区间与最终合并顺序",
          "使用 double 代替 float",
          "每次运行前清空缓存",
        ],
        answer: 1,
        explanation:
          "浮点加法不满足结合律，只有固定划分与固定合并顺序，才能让结果不随线程调度变化。",
      },
    ],
    interview: [
      {
        q: "为什么推理框架偏好固定线程池，而不是每个算子起一批线程？",
        a: "线程创建销毁要几十微秒，还会引发调度抖动；固定池可以预热、绑核、复用栈与局部缓冲，延迟更可预测。池内还能统一做队列长度控制、异常捕获与任务优先级，这些能力临时线程很难具备。",
      },
      {
        q: "并行归约怎么保证结果与线程调度无关？",
        a: "每个线程只处理固定区间并写入自己的槽位，避免共享写；合并阶段按固定顺序遍历槽位，形成固定的归约树。这样无论线程何时被调度，浮点运算的顺序都不变，结果逐位一致。",
      },
    ],
    exercise: {
      title: "有界队列的准入与负载统计",
      brief:
        "模拟一个固定 worker 的有界任务队列：按最短队列优先分配任务，队列满时拒绝，最后输出接受数、拒绝数、makespan 与各 worker 负载。",
      requirements: [
        "读取任务数 n、worker 数 k 与每队列容量 cap",
        "读取 n 个非负整数表示任务耗时",
        "按输入顺序把任务交给当前排队数最少的 worker，平局取编号最小",
        "若该 worker 的排队数已达 cap，则拒绝该任务",
        "输出 accepted、rejected、makespan 与每个 worker 的负载",
      ],
      starter: `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    int n = 0, k = 0, cap = 0;
    if (!(std::cin >> n >> k >> cap)) return 0;

    std::vector<int> queued(k, 0);
    std::vector<long long> load(k, 0);
    int accepted = 0;
    int rejected = 0;

    for (int i = 0; i < n; ++i) {
        long long cost = 0;
        std::cin >> cost;
        // TODO: 找排队数最少的 worker（平局取编号最小）
        // TODO: 若已满则拒绝，否则入队并累加负载
    }

    // TODO: 输出 accepted、rejected、makespan 与 worker 负载
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    int n = 0, k = 0, cap = 0;
    if (!(std::cin >> n >> k >> cap)) return 0;

    std::vector<int> queued(k, 0);
    std::vector<long long> load(k, 0);
    int accepted = 0;
    int rejected = 0;

    for (int i = 0; i < n; ++i) {
        long long cost = 0;
        std::cin >> cost;

        int best = 0;
        for (int w = 1; w < k; ++w) {
            if (queued[w] < queued[best]) best = w;
        }

        if (queued[best] >= cap) {
            ++rejected;
            continue;
        }

        ++queued[best];
        load[best] += cost;
        ++accepted;
    }

    const long long makespan = *std::max_element(load.begin(), load.end());
    std::cout << "accepted: " << accepted << '\\n';
    std::cout << "rejected: " << rejected << '\\n';
    std::cout << "makespan: " << makespan << '\\n';
    for (int w = 0; w < k; ++w) {
        std::cout << "worker " << w << ": load " << load[w] << '\\n';
    }
    return 0;
}`,
      hint: "每来一个任务，先线性扫描找到 queued 最小的 worker；因为这是最小值，一旦它达到 cap，就说明所有 worker 都满了，可以直接拒绝。接受时同时更新 queued 与 load。",
      success: "你已经能在过载时果断拒绝，并让并行结果保持可复现。最后一节，用 roofline 模型判断一次优化到底该往哪走。",
      tests: [
        {
          name: "容量打满后拒绝",
          stdin: "6 2 2\n3 1 4 1 5 9\n",
          expected: "accepted: 4\nrejected: 2\nmakespan: 7\nworker 0: load 7\nworker 1: load 2\n",
        },
        {
          name: "容量充足全部接受",
          stdin: "4 2 4\n2 2 2 2\n",
          expected: "accepted: 4\nrejected: 0\nmakespan: 4\nworker 0: load 4\nworker 1: load 4\n",
        },
        {
          name: "单 worker 排队上限",
          stdin: "3 1 2\n5 1 2\n",
          expected: "accepted: 2\nrejected: 1\nmakespan: 6\nworker 0: load 6\n",
        },
      ],
    },
  },
  {
    id: "perf-model",
    trackId: "inference",
    module: "系统级推理优化",
    title: "性能模型：用 Roofline 判断算力还是带宽",
    subtitle: "优化之前先算一笔账：这个算子到底被什么卡住。",
    difficulty: 3,
    minutes: 34,
    tags: ["roofline", "arithmetic-intensity", "bandwidth", "bottleneck"],
    objectives: [
      "计算算子的算术强度并解释其含义",
      "用算力与带宽两条上限预测执行时间",
      "判断一个层属于计算受限还是访存受限",
      "说明量化与增大 batch 如何改变瓶颈位置",
    ],
    concepts: [
      {
        type: "p",
        text: "同一个优化手段，在不同算子上可能完全无效。加向量指令对计算受限的 GEMM 有用，对访存受限的 LayerNorm 几乎没用；反过来，减少一次内存往返能救活后者，却救不了前者。Roofline 模型给了一个五分钟就能算完的判断方法：分别算出算力上限与带宽上限，谁更慢，谁就是瓶颈。",
      },
      {
        type: "p",
        text: "算术强度（arithmetic intensity）等于总浮点运算数除以总访存字节数，单位是 FLOP/Byte。把它和机器的算力带宽比（peak FLOPS / peak Bytes/s）比较：强度低于这个比值，说明每搬一个字节只做了很少的计算，瓶颈在带宽；高于它，才有可能跑满算力。",
      },
      {
        type: "code",
        title: "矩阵乘的 roofline 估算",
        code: `// C[M,N] = A[M,K] * B[K,N]，FP32
const double flops = 2.0 * M * N * K;                 // 乘加各算一次
const double bytes = (M * K + K * N + M * N) * 4.0;   // 读 A、B，写 C
const double intensity = flops / bytes;              // FLOP/Byte

const double compute_us = flops / peak_flops * 1e6;
const double memory_us  = bytes / bandwidth  * 1e6;
const double time_us    = std::max(compute_us, memory_us);
const bool memory_bound = memory_us > compute_us;`,
      },
      {
        type: "h",
        text: "模型怎么指导决策",
      },
      {
        type: "p",
        text: "解码阶段单请求时，矩阵乘退化成矩阵向量乘：每个权重只参与一次乘加，算术强度接近 1，远低于机器的算力带宽比，所以必然是访存受限。增大 batch 让同一份权重服务多个 token，强度近似随 batch 线性增长，超过拐点后才变成计算受限。量化把字节数减半，强度翻倍，原本访存受限的层可能跨过拐点，这就是 int8 在端侧有效的原因。",
      },
      {
        type: "table",
        headers: ["算子", "典型强度", "瓶颈"],
        rows: [
          ["大 batch GEMM", "高，随 tile 增长", "算力"],
          ["GEMV / 单 token 解码", "约 1", "带宽"],
          ["LayerNorm / Softmax", "低", "带宽 + 归约延迟"],
          ["逐元素 ReLU", "极低", "带宽"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "峰值是营销数字",
        text: "厂商标称的 FLOPS 通常在理想条件下测得，真实 kernel 能到六到八成就算不错；带宽同理，还要扣除 ECC、刷新与多核争抢。用可达峰值而不是理论峰值做判断，否则会得出「还有十倍优化空间」的错误结论。",
      },
      {
        type: "p",
        text: "模型算完还要校准：写一个只读带宽的 microbenchmark 和一个大 GEMM 的 microbenchmark，测出这台设备真实的可达带宽与算力，再回填公式。预测误差在两倍以内，就足以判断方向；若预测与实测差一个数量级，通常是漏算了中间张量、布局转换或 kernel 启动开销。",
      },
    ],
    deepDive: [
      { type: "h", text: "拐点在哪里" },
      {
        type: "p",
        text: "把算力上限与带宽上限画在同一张图上，交点就是拐点，对应的算术强度等于机器的算力带宽比。设一台设备有 10 TFLOPS 与 50 GB/s，比值为 200 FLOP/Byte；一个强度为 20 的层，即使算力全开也只能跑到峰值的十分之一，剩下九成时间在等数据。这也解释了为什么端侧优化里，减少一次特征图往返常常比换更快的卷积算法更划算。",
      },
      {
        type: "p",
        text: "prefill 与 decode 的差别也在这张图上：prefill 一次处理整段 prompt，矩阵乘的 M 很大，强度高，偏计算受限；decode 每步只处理一个 token，M 等于 1，强度骤降，偏访存受限。同一个模型、同一台设备，两个阶段的优化重点完全不同，batching 与 KV Cache 主要救的是 decode。",
      },
      {
        type: "table",
        headers: ["手段", "改变什么", "对瓶颈的影响"],
        rows: [
          ["增大 batch", "提高强度", "从带宽受限转向计算受限"],
          ["int8 量化", "字节减半", "强度翻倍，可能跨过拐点"],
          ["算子融合", "减少中间字节", "直接抬高有效带宽"],
          ["更大 tile", "提高数据复用", "强度上升，但受寄存器限制"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先算，再测，最后才改",
        text: "花十分钟算出 roofline，能省掉几天盲目调参。模型给出方向，microbenchmark 给出真实上限，profiler 告诉你差距在哪，三者缺一不可。",
      },
    ],
    quiz: [
      {
        q: "一个算子的算术强度远低于设备的算力带宽比，说明它？",
        options: [
          "受算力限制",
          "受内存带宽限制",
          "不需要优化",
          "一定可以向量化加速",
        ],
        answer: 1,
        explanation:
          "强度低意味着每字节只做了很少的计算，算力大量闲置，时间主要花在搬运数据上，因此是带宽受限。",
      },
      {
        q: "把解码 batch 从 1 增大到 16，最直接的变化是？",
        options: [
          "算术强度上升，可能从带宽受限转向计算受限",
          "权重占用的显存变成 16 倍",
          "KV Cache 不再需要",
          "精度自动提升",
        ],
        answer: 0,
        explanation:
          "同一份权重服务更多 token，摊薄了权重读取，强度近似随 batch 上升；权重显存不变，KV Cache 随 batch 增长。",
      },
    ],
    interview: [
      {
        q: "拿到一个变慢的算子，你怎么判断该优化算力还是带宽？",
        a: "先算它的 FLOPs 与访存字节，得到算术强度，和设备的算力带宽比比较；再看 profiler 的算力利用率与带宽利用率是否接近各自上限。强度低且带宽打满，就减少搬运：融合、量化、提高复用；强度高且算力打满，才考虑向量化、更好的 tiling 或换算法。",
      },
      {
        q: "为什么量化之后有些层没有变快？",
        a: "量化减少的是字节数与部分算力，但如果这一层本来就是计算受限，或者时间花在反量化、布局转换与 kernel 启动上，收益会被抵消。另外 int8 需要合适的指令与 tile，退化成标量实现时甚至更慢；要按层看 roofline，而不是看整网平均值。",
      },
    ],
    exercise: {
      title: "矩阵乘的 Roofline 预测",
      brief:
        "给定矩阵乘的维度、元素字节数、峰值算力与带宽，计算 FLOPs、算术强度、两种时间上限与瓶颈类型。",
      requirements: [
        "读取 M N K、每元素字节数、峰值 TFLOPS 与带宽 GB/s",
        "FLOPs 按 2 × M × N × K 计算",
        "访存字节按 (M×K + K×N + M×N) × 字节数计算",
        "分别计算 compute_us 与 memory_us，取较大者为 time_us",
        "输出 flops、intensity、compute_us、memory_us、time_us 与 bound",
      ],
      starter: `#include <iostream>
#include <iomanip>
#include <algorithm>

int main() {
    long long M = 0, N = 0, K = 0;
    double bytes_per_element = 0.0;
    double peak_tflops = 0.0;
    double bandwidth_gbs = 0.0;
    if (!(std::cin >> M >> N >> K >> bytes_per_element
                   >> peak_tflops >> bandwidth_gbs)) return 0;

    // TODO: 计算 flops 与 bytes
    // TODO: 计算 intensity、compute_us、memory_us
    // TODO: 取较大者为 time_us 并判断 bound
    // TODO: 按 fixed 3 位小数输出

    return 0;
}`,
      solution: `#include <iostream>
#include <iomanip>
#include <algorithm>

int main() {
    long long M = 0, N = 0, K = 0;
    double bytes_per_element = 0.0;
    double peak_tflops = 0.0;
    double bandwidth_gbs = 0.0;
    if (!(std::cin >> M >> N >> K >> bytes_per_element
                   >> peak_tflops >> bandwidth_gbs)) return 0;

    const double flops = 2.0 * static_cast<double>(M) * N * K;
    const double bytes =
        (static_cast<double>(M) * K + static_cast<double>(K) * N
         + static_cast<double>(M) * N) * bytes_per_element;

    const double intensity = flops / bytes;
    const double compute_us = flops / (peak_tflops * 1e12) * 1e6;
    const double memory_us = bytes / (bandwidth_gbs * 1e9) * 1e6;
    const double time_us = std::max(compute_us, memory_us);

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "flops: " << std::setprecision(0) << flops << '\\n';
    std::cout << std::setprecision(3);
    std::cout << "intensity: " << intensity << '\\n';
    std::cout << "compute_us: " << compute_us << '\\n';
    std::cout << "memory_us: " << memory_us << '\\n';
    std::cout << "time_us: " << time_us << '\\n';
    std::cout << "bound: " << (memory_us > compute_us ? "memory" : "compute") << '\\n';
    return 0;
}`,
      hint: "FLOPs 里乘与加各算一次，所以系数是 2。时间换算注意单位：TFLOPS 是 1e12 FLOP/s，GB/s 是 1e9 字节/s，乘 1e6 得到微秒。瓶颈取两条上限中较大的那条。",
      success: "你已经能用一张 roofline 图判断优化方向。把六个课时串起来：排好图、融好算子、管好缓存、分配好内存、调度好线程、算清瓶颈。",
      tests: [
        {
          name: "小矩阵访存受限",
          stdin: "64 64 64 4 10 50\n",
          expected: "flops: 524288\nintensity: 10.667\ncompute_us: 0.052\nmemory_us: 0.983\ntime_us: 0.983\nbound: memory\n",
        },
        {
          name: "单 token 解码强度极低",
          stdin: "1 1 4096 4 10 50\n",
          expected: "flops: 8192\nintensity: 0.250\ncompute_us: 0.001\nmemory_us: 0.655\ntime_us: 0.655\nbound: memory\n",
        },
        {
          name: "大矩阵计算受限",
          stdin: "1024 1024 1024 2 1 10\n",
          expected: "flops: 2147483648\nintensity: 341.333\ncompute_us: 2147.484\nmemory_us: 629.146\ntime_us: 2147.484\nbound: compute\n",
        },
      ],
    },
  },
];
