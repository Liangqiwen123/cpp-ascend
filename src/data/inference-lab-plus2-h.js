// Native Lab · 端侧推理扩建 H：融合 Pass / 布局分配 / 图级基准
// 与 inference.js 共用同一套 schema：concepts 只使用 p / h / code / table / callout / list。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖外部库与文件系统。

export const INFERENCE_LAB_PLUS2_H_LESSONS = [
  {
    id: "graph-fusion-pass",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P17 / 融合 Pass",
    title: "融合 Pass：模式匹配、改写与不动点",
    subtitle: "一次融合是一条改写规则；一次可靠的融合，是一组规则在整张图上收敛到不动点。",
    difficulty: 3,
    minutes: 34,
    tags: ["fusion", "graph-pass", "pattern-matching", "fixed-point", "fan-out"],
    objectives: [
      "把融合描述成模式匹配加改写，并写出匹配所需的属性条件",
      "用扇出与逐元素约束判断一条边能否融合，解释拒绝的原因",
      "设计迭代到不动点的 pass，并说明收益、顺序与可复现性",
    ],
    concepts: [
      {
        type: "p",
        text: "图优化 pass 是图到图的纯函数：读入一张有向无环图，输出一张语义等价的新图。融合 pass 的模式很固定——找到一段可以合并的子图，用一个新节点替换它，把子图内部的边变成新节点的内部实现。收益来自两处：中间张量不再物化，少了一次写回和一次读取；kernel 启动次数减少，调度与同步开销随之下降。",
      },
      {
        type: "p",
        text: "模式匹配分两层。结构匹配只看节点与边的形状，例如一个卷积节点后接一个逐元素节点；属性匹配再看 dtype、shape、layout、padding、是否训练态这些约束。只做结构匹配最危险：训练态的 BatchNorm 依赖当前 batch 的统计量，把它折进卷积权重，结构上完全合法，数值上却错了。",
      },
      {
        type: "code",
        title: "匹配与改写的最小骨架",
        code: `for (int i = 0; i < n; ++i) {
    const int producer = nodes[i].input;
    if (producer < 0) continue;
    if (outDegree[producer] != 1) continue;       // 扇出大于 1，先不融合
    if (!isElementwise(nodes[i].kind)) continue;  // 只吸收逐元素算子
    if (nodes[producer].dtype != nodes[i].dtype) continue;
    rewrite(producer, i);                         // 合并成一段
    --kernels;
}`,
      },
      {
        type: "table",
        headers: ["模式", "结构条件", "属性条件", "拒绝示例"],
        rows: [
          ["Conv + ReLU", "ReLU 只有一个输入", "同 dtype、纯逐元素", "ReLU 的输出还被别的分支读取"],
          ["Conv + BN", "BN 只有一个输入", "BN 处于推理态", "BN 统计量来自当前 batch"],
          ["MatMul + Bias", "Bias 是单输入逐元素加", "广播维度真正匹配", "形状需要跨两个轴广播"],
          ["逐元素链", "每个中间节点扇出为 1", "无跨设备边界", "中间结果被两个消费者共享"],
        ],
      },
      {
        type: "h",
        text: "扇出是第一条硬边界",
      },
      {
        type: "p",
        text: "一个输出被两个消费者读取时，把它融进其中一个，另一个消费者就失去了已经物化的输入：要么重算生产者的全部计算，要么把结果仍然写回内存。两条路都可能让融合从省带宽变成费算力。因此工程上把扇出等于 1 当作默认门槛；扇出大于 1 的融合必须由代价模型单独批准，而不是由匹配器自行决定。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "语义等价不等于逐 bit 相同",
        text: "合并后中间结果留在寄存器里，可能以更高精度累加，也可能被重排；实数上等价的式子，浮点上只有近似等价。上线前要用真实输入做逐层对比，把最大绝对误差纳入预算，而不是只看端到端标签。",
      },
      {
        type: "p",
        text: "一条规则执行完，图变了，新的相邻关系可能出现。例如 A 与 B 融合后，融合节点正好与 C 相邻，又能继续吸收 C。只扫一遍会漏掉这种机会，所以 pass 要反复扫描，直到一整轮没有任何改写，这就是不动点。若每条规则都严格减少节点数，迭代必然终止。",
      },
      {
        type: "p",
        text: "扫描顺序决定结果。按拓扑序从生产者向消费者推进，能保证处理一个节点时它的前驱已经定型；若用哈希集合遍历，同一张图在不同进程里可能得到不同的分组。可复现的 pass 会固定规则优先级、固定分组编号，并在测试里比较两次运行的输出。",
      },
      {
        type: "p",
        text: "融合的收益可以用字节数粗算：省掉一次中间张量的写回与一次读取，约等于 2 倍中间张量大小。代价则体现在寄存器压力、占用率与指令缓存上：把太多逐元素操作塞进一个 kernel，可能让原本能跑满的 tile 掉一个档位。收益与代价都要测量，不能只数融合了多少个节点。",
      },
      {
        type: "p",
        text: "有些边界几乎不能融合。Softmax、LayerNorm 这类归约需要看到完整张量才能算分母；布局转换要重排整块内存；跨设备边界要等待拷贝完成；动态 shape 让编译期无法确定 tile 大小。这些位置是融合屏障，pass 遇到它们应当停下，而不是硬把两侧接在一起。",
      },
      {
        type: "h",
        text: "从局部规则到全局计划",
      },
      {
        type: "p",
        text: "工业级实现通常把模式匹配与代价决策分开：匹配器枚举候选，代价模型结合后端能力选择一组互不冲突的改写，最后统一提交。图级融合负责折叠权重与消除节点，kernel 级融合负责把逐元素操作编进 epilogue，两层都做，中间流量才真正降到零。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "结构、数值、幂等，一个都不能少",
        text: "结构上比较改写前后的拓扑与输出张量；数值上用 FP64 参考实现逐层对拍；幂等上把 pass 连跑两次，第二次必须没有任何变化。三者都过，融合才算可上线。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么扇出为 1 才划算" },
      {
        type: "p",
        text: "设中间张量有 S 字节。融合带来的直接节省最多是 2S：一次写回加一次读取。若扇出为 2，把生产者融进消费者 A，消费者 B 仍需要这份数据。此时只有两种选择：生产者仍然物化结果，那么 2S 一点没省；或者 B 重算生产者，那么省下的是 B 的读取，却付出整段生产的计算。端侧算子大多带宽受限，重算有时确实划算，但它是一次独立的交易，必须比较重算的算力成本与 2S 的带宽成本，不能由一条匹配规则默认替你做决定。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "融合 pass 最常见的三个事故",
        text: "第一，训练态 BN 被当成常量折叠，统计量被悄悄固化；第二，dtype 不一致时发生隐式转换，int8 输出被当成 float 继续算；第三，忽略扇出，导致另一个消费者读到未更新的中间缓冲。三个事故都不会让编译失败，只会让精度或结果在特定输入上错。",
      },
    ],
    exercise: {
      title: "融合 Pass：分组、kernel 数与流量节省",
      brief:
        "给定一张按拓扑序排列的单输入算子图，按扇出与逐元素规则执行融合，输出融合组、kernel 数与省掉的中间流量。",
      requirements: [
        "第一行是节点数 n（1 ≤ n ≤ 200）",
        "随后 n 行，每行是 name kind parent bytes；parent 为 -1 表示直接消费图输入，否则是前驱下标，保证 parent 小于当前下标",
        "kind 取 conv、matmul、relu、bn、bias、softmax 之一；name 不含空格；bytes 为不超过 10^9 的正整数",
        "边 p→c 可融合，当且仅当 p 的扇出为 1 且 c 的 kind 是 relu、bn、bias 之一；沿可融合边合并成组",
        "输出 fused 为成员数不少于 2 的组数；随后按组内最小下标升序输出 g1、g2……，组内成员按拓扑序用加号连接",
        "再输出 kernels（组总数，含单节点组）与 saved（每条融合边节省 2 倍前驱输出字节之和）",
        "fused 为 0 时不输出任何 g 行",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>

struct Node {
    std::string name;
    std::string kind;
    int parent = -1;
    long long bytes = 0;
};

int findRoot(std::vector<int>& parent, int x) {
    while (parent[x] != x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
    }
    return x;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<Node> nodes(static_cast<std::size_t>(n));
    std::vector<int> outdeg(static_cast<std::size_t>(n), 0);
    for (int i = 0; i < n; ++i) {
        std::cin >> nodes[i].name >> nodes[i].kind
                 >> nodes[i].parent >> nodes[i].bytes;
        if (nodes[i].parent >= 0) ++outdeg[nodes[i].parent];
    }

    std::vector<int> parent(static_cast<std::size_t>(n));
    std::iota(parent.begin(), parent.end(), 0);
    long long saved = 0;
    // TODO: 判断每条边能否融合，能融合就合并并累计 saved

    // TODO: 按组内最小下标收集分组，统计 fused 与 kernels
    // TODO: 输出 fused、g1…、kernels、saved
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>

struct Node {
    std::string name;
    std::string kind;
    int parent = -1;
    long long bytes = 0;
};

int findRoot(std::vector<int>& parent, int x) {
    while (parent[x] != x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
    }
    return x;
}

void unite(std::vector<int>& parent, int a, int b) {
    a = findRoot(parent, a);
    b = findRoot(parent, b);
    if (a == b) return;
    if (a < b) parent[b] = a;
    else parent[a] = b;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<Node> nodes(static_cast<std::size_t>(n));
    std::vector<int> outdeg(static_cast<std::size_t>(n), 0);
    for (int i = 0; i < n; ++i) {
        std::cin >> nodes[i].name >> nodes[i].kind
                 >> nodes[i].parent >> nodes[i].bytes;
        if (nodes[i].parent >= 0 && nodes[i].parent < n) {
            ++outdeg[static_cast<std::size_t>(nodes[i].parent)];
        }
    }

    auto isElementwise = [](const std::string& kind) {
        return kind == "relu" || kind == "bn" || kind == "bias";
    };

    std::vector<int> parent(static_cast<std::size_t>(n));
    std::iota(parent.begin(), parent.end(), 0);

    long long saved = 0;
    for (int i = 0; i < n; ++i) {
        const int p = nodes[i].parent;
        if (p < 0 || p >= n) continue;
        if (outdeg[static_cast<std::size_t>(p)] == 1 && isElementwise(nodes[i].kind)) {
            unite(parent, p, i);
            saved += 2 * nodes[p].bytes;
        }
    }

    std::vector<int> rootOf(static_cast<std::size_t>(n));
    std::vector<int> rootOrder;
    std::vector<int> rootIndex(static_cast<std::size_t>(n), -1);
    for (int i = 0; i < n; ++i) {
        const int r = findRoot(parent, i);
        rootOf[i] = r;
        if (rootIndex[r] < 0) {
            rootIndex[r] = static_cast<int>(rootOrder.size());
            rootOrder.push_back(r);
        }
    }

    std::vector<std::vector<int>> groups(rootOrder.size());
    for (int i = 0; i < n; ++i) {
        groups[static_cast<std::size_t>(rootIndex[rootOf[i]])].push_back(i);
    }

    int fused = 0;
    for (const auto& group : groups) {
        if (group.size() >= 2) ++fused;
    }

    std::cout << "fused: " << fused << '\\n';
    int printed = 0;
    for (const auto& group : groups) {
        if (group.size() < 2) continue;
        ++printed;
        std::cout << "g" << printed << ": ";
        for (std::size_t k = 0; k < group.size(); ++k) {
            if (k != 0) std::cout << '+';
            std::cout << nodes[group[k]].name;
        }
        std::cout << '\\n';
    }
    std::cout << "kernels: " << groups.size() << '\\n';
    std::cout << "saved: " << saved << '\\n';
    return 0;
}`,
      hint: "先统计每个节点的扇出。再按拓扑序扫描每条边：只有前驱扇出为 1、且当前节点的 kind 属于 relu、bn、bias 时，才把二者合并，并把前驱的 bytes 乘 2 计入 saved。这套规则不会改变任何节点的扇出，所以并查集的一次合并就等于把可融合边跑到传递闭包，也就是不动点。最后按每个节点第一次出现的根收集分组，组内顺序天然是拓扑序；组数就是 kernel 数。",
      success:
        "你已经能让一条条局部规则在整张图上收敛成一组融合计划。下一步，把算子之间的布局选择也交给全局决策，而不是让每个算子各选各的。",
      tests: [
        {
          name: "卷积后接逐元素链",
          stdin: `3
conv conv -1 1024
relu relu 0 1024
bn bn 1 1024
`,
          expected: `fused: 1
g1: conv+relu+bn
kernels: 1
saved: 4096
`,
        },
        {
          name: "扇出阻断两条分支",
          stdin: `5
conv conv -1 2048
relu_a relu 0 1024
bn_a bn 1 1024
relu_b relu 0 512
bn_b bn 3 512
`,
          expected: `fused: 2
g1: relu_a+bn_a
g2: relu_b+bn_b
kernels: 3
saved: 3072
`,
        },
        {
          name: "归约与重算子不融合",
          stdin: `4
stem matmul -1 4096
a softmax 0 4096
b matmul 1 4096
c softmax 2 4096
`,
          expected: `fused: 0
kernels: 4
saved: 0
`,
        },
        {
          name: "综合：扇出阻断与下游继续融合",
          stdin: `8
stem matmul -1 8000
conv conv 0 4000
relu relu 1 4000
bn bn 2 4000
head1 matmul 3 2000
relu_a relu 4 2000
relu_b relu 4 1000
bn_b bn 6 1000
`,
          expected: `fused: 2
g1: conv+relu+bn
g2: relu_b+bn_b
kernels: 5
saved: 18000
`,
        },
        {
          name: "综合：两段链与归约屏障",
          stdin: `9
load matmul -1 1024
add1 bias 0 1024
relu relu 1 1024
bn bn 2 1024
bias2 bias 3 1024
relu2 relu 4 1024
softmax softmax 5 1024
relu3 relu 6 1024
bn2 bn 7 1024
`,
          expected: `fused: 2
g1: load+add1+relu+bn+bias2+relu2
g2: softmax+relu3+bn2
kernels: 2
saved: 14336
`,
        },
      ],
    },
    quiz: [
      {
        q: "Conv 后接 BatchNorm，做融合前最关键的检查是什么？",
        options: [
          "两个节点的名字前缀相同",
          "BatchNorm 处于推理模式，统计量是冻结常量",
          "卷积的输出通道数大于输入通道数",
          "两个节点之间没有其他消费者",
        ],
        answer: 1,
        explanation:
          "结构上 Conv 与 BN 总能接在一起，但训练态 BN 的均值与方差来自当前 batch，不是常量；把它折进权重等于把动态统计量固化，结果会错。",
      },
      {
        q: "一个中间张量被两个消费者读取，把生产者融进其中一个消费者，最直接的代价是？",
        options: [
          "另一个消费者必须重算生产者，或生产者仍需物化输出",
          "卷积的权重会失效",
          "张量会被自动转成 int8",
          "计算图会变成有环图",
        ],
        answer: 0,
        explanation:
          "扇出为 2 时，融合只覆盖一个分支；另一个分支要么重新计算生产者，要么继续读取物化结果。两条路都需要单独核算，不能默认融合一定省。",
      },
    ],
    interview: [
      {
        q: "设计一个图融合 pass，你会怎样保证正确性与可复现性？",
        a: "先把 pass 写成纯函数：输入 DAG，输出新 DAG，不改调用方；匹配分结构与属性两层，把推理态、dtype、shape、布局、跨设备边界都编码成显式条件；改写只按拓扑序推进，固定规则优先级与分组编号，避免哈希遍历带来的随机性；每条规则必须严格减少节点数，保证不动点迭代终止。验证分三步：结构对拍、FP64 逐层数值对拍、连跑两次检查幂等。最后再交给代价模型决定哪些候选真正提交。",
      },
      {
        q: "为什么融合不一定更快？你会用哪些指标判断是否保留一条融合规则？",
        a: "融合省掉中间张量的读写，却增加单 kernel 的寄存器压力与指令数，可能降低占用率；还会改变并行度与调度粒度。判断时看端到端 p50 与 p99、峰值内存、kernel 数以及不同输入形状下的稳定性，而不是看融合节点数。若 p50 持平但 p99 变差，或者小 shape 明显退化，就不应无条件保留这条规则，应该按形状或后端能力做条件化。",
      },
    ],
  },
  {
    id: "graph-layout",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P18 / 布局分配",
    title: "布局分配：链上的全局最优与转换代价",
    subtitle: "每个算子都选自己最快的布局，换来的可能是一串昂贵的转换；布局必须作为整张图的决策来解。",
    difficulty: 3,
    minutes: 32,
    tags: ["layout", "NCHW", "NHWC", "dynamic-programming", "transform"],
    objectives: [
      "把布局分配写成算子代价加边上转换代价的优化问题",
      "用两状态动态规划求链上最小总代价并回溯布局序列",
      "解释平局规则、转换方向与全局最优为什么优于逐点贪心",
    ],
    concepts: [
      {
        type: "p",
        text: "布局是张量在内存里的物理排列。NCHW 让同一通道的像素连续，NHWC 让同一像素的通道连续；卷积、矩阵乘、逐元素算子的访存模式不同，对布局的偏好也就不同。把某个算子放在它最擅长的布局里，单看这个算子往往更快，但它的邻居可能要为这次选择付出转换成本。",
      },
      {
        type: "p",
        text: "图里一条边连接生产者和消费者。若二者选择的布局不同，就必须在边上插入一次布局转换：转置、打包或重排。转换要读写整块张量，成本随张量元素数增长，还会打断上下游的融合。布局分配要回答的，正是每个算子选哪种布局、每条边要不要转换。",
      },
      {
        type: "code",
        title: "总代价的构成",
        code: `total = sum(opCost[i][layout[i]])
      + sum(edgeCost(layout[i], layout[i + 1]));

edgeCost(a, b) = (a == b) ? 0
               : (a == NCHW) ? nchwToNhwc
               : nhwcToNchw;`,
      },
      {
        type: "p",
        text: "逐点贪心只最小化第一项。每个算子挑自己最快的布局，看起来局部最优，实际把转换成本推给了边：邻居被迫跟着切换，或者整条链被切成许多段。布局选择是全局耦合的，不能逐点决定，必须把算子代价与边代价放在同一个目标函数里。",
      },
      {
        type: "table",
        headers: ["策略", "决策依据", "优点", "问题"],
        rows: [
          ["全部固定 NCHW", "不决策", "零转换、实现简单", "错过 NHWC 更快的算子"],
          ["逐点贪心", "单算子耗时", "每个算子局部最快", "转换次数多，端到端可能更慢"],
          ["全局动态规划", "算子代价加转换代价", "链上可证最优", "依赖可信的代价模型"],
        ],
      },
      {
        type: "h",
        text: "两状态就够了",
      },
      {
        type: "p",
        text: "只有两种候选布局时，链上的最优解可以用两状态动态规划求出。定义 suffix[i][l] 为第 i 个算子选布局 l、并把 i 到末尾全部跑完的最小代价，它等于本算子代价加上「跳到下一个布局」的最小转换代价与后缀代价。状态只有常数个，整体时间是线性的。",
      },
      {
        type: "code",
        title: "后缀递推",
        code: `suffix[n][0] = suffix[n][1] = 0;
for (int i = n - 1; i >= 0; --i) {
    for (int l = 0; l < 2; ++l) {
        long long best = INF;
        for (int p = 0; p < 2; ++p) {
            best = std::min(best,
                transition(l, p) + suffix[i + 1][p]);
        }
        suffix[i][l] = opCost[i][l] + best;
    }
}`,
      },
      {
        type: "p",
        text: "回溯不能只看 suffix。suffix[i][l] 已经包含从 i 到 i+1 的转换，回溯到第 i 位时，必须把「上一位到这一位的转换」也算进等式，否则会选出一个总代价对不上的布局。正确做法是让每个候选布局满足：进入代价加本算子代价加剩余最优，正好等于当前剩余预算。",
      },
      {
        type: "p",
        text: "转换方向通常不对称。NCHW 到 NHWC 可能需要把通道拆开再交错，NHWC 到 NCHW 则可能是一次跨步收集加连续写回，二者的常数因子不同。代价模型必须分别记录两个方向，不能用一个标量代替；否则最优解会系统性地偏向转换更便宜的那一侧。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "布局转换不是免费的，也不总是可融合",
        text: "转换会物化一整块新张量，并成为融合 pass 的屏障。为了省一次转换而改变三个算子的布局，可能同时失去两次融合机会；评估时要看整图，而不是只看转换次数。",
      },
      {
        type: "p",
        text: "平局必须被规则打破。两个布局总代价相同时，如果回溯顺序依赖容器遍历，结果会随实现变化。固定「靠前的算子优先 NCHW」或固定字典序，测试才能稳定；代价用整数或定点表示，也能避免浮点比较带来的伪平局。",
      },
      {
        type: "p",
        text: "链只是最简单的情形。树可以用树形动态规划；一般有向无环图上，布局分配是组合优化问题，工业实现会用整数线性规划、局部搜索或按子图分解。子图之间先固定边界布局，再在内部求解，是常见的折中。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测单算子，再解全局",
        text: "代价模型里的 opCost 应该来自真实测量：同一算子、同一形状、两种布局各跑一遍，取稳态中位数。用理论字节数拍脑袋，动态规划只会在错误的数字上求出一个精确的最优解。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么两种布局就够，什么时候不够" },
      {
        type: "p",
        text: "NCHW 与 NHWC 覆盖了端侧最常见的两条路径，但真实后端还有 blocked、NHWC4、NCHW16c 等布局：它们把通道按 4 或 16 分组，让向量指令一次吃满。候选集合变大后，动态规划仍然是每个位置对所有布局求最小，复杂度是节点数乘以布局数的平方；难点从算法变成代价模型的准确性与内存占用。工程上通常按算子支持集裁剪候选，不支持的布局直接排除。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "代价模型单位不统一，最优解也会错",
        text: "把纳秒、字节和指令数混在一起加权，动态规划会系统性偏向某一侧。所有代价必须先换算到同一单位，通常是微秒，并标明测量条件：频率、线程数、输入形状。否则算法给出的是一个精确但无意义的答案。",
      },
    ],
    exercise: {
      title: "链式布局分配：最小代价与稳定回溯",
      brief:
        "给定一条算子链在 NCHW 与 NHWC 下的执行代价，以及两个方向的布局转换代价，求最小总代价与对应的布局序列。",
      requirements: [
        "第一行是算子数 n（1 ≤ n ≤ 1000）",
        "随后 n 行，每行是 name costNCHW costNHWC；name 不含空格，代价为不超过 10^9 的非负整数",
        "最后一行是 t01 与 t10，分别表示 NCHW 转 NHWC、NHWC 转 NCHW 的单次代价",
        "总代价等于所有算子执行代价，加上所有相邻算子布局不同时的转换代价",
        "输出 cost 为最小总代价；layouts 为 n 个布局，用 NCHW 或 NHWC，空格分隔；transforms 为相邻布局不同的次数",
        "总代价相同时，从第一个算子开始优先选择 NCHW，保证输出唯一",
      ],
      starter: `#include <algorithm>
#include <array>
#include <climits>
#include <iostream>
#include <string>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::string> names(static_cast<std::size_t>(n));
    std::vector<std::array<long long, 2>> opCost(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        std::cin >> names[i] >> opCost[i][0] >> opCost[i][1];
    }
    long long t01 = 0, t10 = 0;
    std::cin >> t01 >> t10;

    // TODO: 用后缀 DP 求 suffix[i][l]
    // TODO: 按剩余预算回溯布局，平局优先 NCHW
    // TODO: 统计转换次数并输出 cost / layouts / transforms
    return 0;
}`,
      solution: `#include <algorithm>
#include <array>
#include <climits>
#include <iostream>
#include <string>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::string> names(static_cast<std::size_t>(n));
    std::vector<std::array<long long, 2>> opCost(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        std::cin >> names[i] >> opCost[i][0] >> opCost[i][1];
    }
    long long t01 = 0, t10 = 0;
    std::cin >> t01 >> t10;

    auto transition = [&](int from, int to) -> long long {
        if (from == to) return 0;
        return from == 0 ? t01 : t10;
    };

    const long long kInf = LLONG_MAX / 4;
    std::vector<std::array<long long, 2>> suffix(static_cast<std::size_t>(n) + 1);
    std::vector<std::array<long long, 2>> bestNext(static_cast<std::size_t>(n));
    suffix[static_cast<std::size_t>(n)] = {0, 0};
    for (int i = n - 1; i >= 0; --i) {
        for (int l = 0; l < 2; ++l) {
            long long best = kInf;
            for (int p = 0; p < 2; ++p) {
                best = std::min(best,
                    transition(l, p) + suffix[static_cast<std::size_t>(i + 1)][p]);
            }
            bestNext[static_cast<std::size_t>(i)][l] = best;
            suffix[static_cast<std::size_t>(i)][l] =
                opCost[static_cast<std::size_t>(i)][l] + best;
        }
    }

    const long long total = std::min(suffix[0][0], suffix[0][1]);
    std::vector<int> layout(static_cast<std::size_t>(n), 0);
    long long remaining = total;
    int previous = -1;
    for (int i = 0; i < n; ++i) {
        for (int l = 0; l < 2; ++l) {
            const long long enter = (i == 0) ? 0 : transition(previous, l);
            const long long local = enter + opCost[static_cast<std::size_t>(i)][l]
                                  + bestNext[static_cast<std::size_t>(i)][l];
            if (local == remaining) {
                layout[static_cast<std::size_t>(i)] = l;
                remaining -= enter + opCost[static_cast<std::size_t>(i)][l];
                previous = l;
                break;
            }
        }
    }

    int transforms = 0;
    for (int i = 1; i < n; ++i) {
        if (layout[static_cast<std::size_t>(i)] != layout[static_cast<std::size_t>(i - 1)]) {
            ++transforms;
        }
    }

    std::cout << "cost: " << total << '\\n';
    std::cout << "layouts:";
    for (int l : layout) std::cout << ' ' << (l == 0 ? "NCHW" : "NHWC");
    std::cout << '\\n';
    std::cout << "transforms: " << transforms << '\\n';
    return 0;
}`,
      hint: "后缀 DP 中，suffix[i][l] 表示第 i 个算子选 l 时的最小剩余代价，递推时枚举下一个算子的布局 p。回溯时准备一个剩余预算：当前布局要满足「进入代价加本算子代价加 bestNext」等于预算，从 NCHW 开始试，第一个满足的就是平局规则下的选择。",
      success:
        "你已经会用全局代价而不是单点速度来安排布局。下一步，把优化结果放到真实的测量方法里检验，别让平均值掩盖尾延迟。",
      tests: [
        {
          name: "全部 NCHW 更快",
          stdin: `4
stem 10 40
conv 20 50
relu 5 5
head 30 30
100 100
`,
          expected: `cost: 65
layouts: NCHW NCHW NCHW NCHW
transforms: 0
`,
        },
        {
          name: "中间算子值得两次转换",
          stdin: `3
a 1 50
b 50 1
c 1 50
10 10
`,
          expected: `cost: 23
layouts: NCHW NHWC NCHW
transforms: 2
`,
        },
        {
          name: "转换方向不对称",
          stdin: `2
a 0 100
b 10 0
7 1
`,
          expected: `cost: 7
layouts: NCHW NHWC
transforms: 1
`,
        },
        {
          name: "综合：逐点贪心的四次转换陷阱",
          stdin: `5
a 1 2
b 2 1
c 1 2
d 2 1
e 1 2
10 10
`,
          expected: `cost: 7
layouts: NCHW NCHW NCHW NCHW NCHW
transforms: 0
`,
        },
        {
          name: "综合：全平局时稳定选择 NCHW",
          stdin: `3
a 5 5
b 5 5
c 5 5
4 4
`,
          expected: `cost: 15
layouts: NCHW NCHW NCHW
transforms: 0
`,
        },
      ],
    },
    quiz: [
      {
        q: "逐点贪心选择布局，为什么可能让端到端更慢？",
        options: [
          "它忽略了相邻算子之间的布局转换代价",
          "它总是选择 NCHW，导致 NHWC 算子无法运行",
          "它会让计算图出现环",
          "它只适用于矩阵乘，不适用于卷积",
        ],
        answer: 0,
        explanation:
          "逐点贪心只最小化每个算子的执行时间，把转换成本推给邻居；当每次局部收益小于一次转换的代价时，整条链反而更慢。",
      },
      {
        q: "为什么转换代价要分别记录 NCHW 到 NHWC 与 NHWC 到 NCHW？",
        options: [
          "两个方向的实现与访存模式不同，代价通常不对称",
          "因为 NCHW 一定比 NHWC 快",
          "因为 int8 只能从 NCHW 转出",
          "因为反向转换不需要读写内存",
        ],
        answer: 0,
        explanation:
          "两个方向的重排方式不同，一个可能是拆分交错，另一个可能是跨步收集，常数因子不一样；用一个标量会把最优解系统性地推向某一侧。",
      },
    ],
    interview: [
      {
        q: "给定一张推理图，你会如何做布局分配？",
        a: "先把问题写成目标函数：每个算子在候选布局下的执行代价，加上每条边上布局不同时的转换代价，并受后端支持集约束。链或树用动态规划，状态是当前布局；一般 DAG 用整数线性规划、局部搜索或按子图分解，先固定子图边界再在内部求解。代价来自真实测量而不是理论字节数，两个转换方向分别标定。最后用真实子图验证，重点看端到端 p50、p99 与峰值内存，并固定平局规则保证可复现。",
      },
      {
        q: "一次布局转换什么时候值得插入？",
        a: "比较转换成本与它换来的算子收益。若转换后下游 k 个算子每个省下的时间之和，大于这次转换的读写成本加上可能失去的融合收益，就值得。还要看转换后的布局能否被后续多个算子复用：一次转换服务越多消费者，摊薄后越便宜。反过来，若转换只让一个算子受益，且它后面立刻又要转回来，通常不值得。",
      },
    ],
  },
  {
    id: "graph-bench",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P19 / 图级基准",
    title: "图级基准：预热、分位数与吞吐",
    subtitle: "平均值会掩盖卡顿；端侧性能要用预热后的稳态分布、分位数和统一口径的吞吐来讲。",
    difficulty: 2,
    minutes: 28,
    tags: ["benchmark", "percentile", "warmup", "throughput", "jitter"],
    objectives: [
      "设计包含预热、重复与稳态窗口的测量流程",
      "用 nearest-rank 计算 p50、p90、p99 并解释它们与平均值的差异",
      "统一延迟与吞吐口径，识别抖动与离群点",
    ],
    concepts: [
      {
        type: "p",
        text: "一次计时不等于基准。冷启动包含动态库加载、页错误、缓存与分支预测器预热、CPU 频率爬升，甚至图编译；这些成本在稳定运行后不再出现，却会显著拉高第一次或前几次的样本。把这些样本混进统计，得到的数字既不代表用户稳态体验，也无法和别人的结果比较。",
      },
      {
        type: "p",
        text: "标准流程是先预热 w 次，丢弃这段样本，再在稳态窗口里连续采样。预热次数要覆盖最慢的初始化路径，采样数要足够多，否则 p99 只是对最大值的一次猜测。采样期间不要打印日志、不要做字符串格式化，否则测到的是日志的开销。",
      },
      {
        type: "code",
        title: "预热之后再做稳态采样",
        code: `using clock = std::chrono::steady_clock;

for (int i = 0; i < warmup; ++i) run_once();

std::vector<long long> samples;
samples.reserve(repeats);
for (int i = 0; i < repeats; ++i) {
    const auto start = clock::now();
    run_once();
    const auto end = clock::now();
    samples.push_back(std::chrono::duration_cast<
        std::chrono::microseconds>(end - start).count());
}`,
      },
      {
        type: "p",
        text: "平均值对尾部不敏感。十个样本里九个 10 毫秒、一个 100 毫秒，平均值 19 毫秒，看起来还能接受，但每十帧就有一帧超预算。端侧体验由尾部决定，所以至少要同时报告 p50、p90、p99 和最大值，让读者看到分布的形状，而不是一个被平均掉的数字。",
      },
      {
        type: "p",
        text: "分位数要先定义算法。nearest-rank 把排序后的第 ceil(q·m/100) 个样本作为 q 分位数，索引从 1 开始；它不需要插值，结果一定落在真实样本上，适合延迟这种离散测量。不同库的 p99 可能用线性插值，数字会有小数差异，报告时要写清口径。",
      },
      {
        type: "table",
        headers: ["指标", "回答的问题", "典型用途"],
        rows: [
          ["p50", "一半请求有多快", "常规体验"],
          ["p90", "大多数慢请求有多慢", "容量规划"],
          ["p99", "最慢的百分之一有多慢", "卡顿与尾延迟"],
          ["最大值", "最坏一次有多坏", "异常与调度抖动"],
        ],
      },
      {
        type: "h",
        text: "吞吐与延迟不是一回事",
      },
      {
        type: "p",
        text: "吞吐描述单位时间能处理多少工作，常见口径是 batch 乘以每秒次数。若单次延迟是 L 微秒、batch 为 B，则吞吐约为 B 乘以 10 的 6 次方再除以 L，单位是项每秒。这个换算假设流水线被填满且没有排队；端侧单请求场景里，用户感受到的是延迟，不是吞吐。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "吞吐与尾延迟要一起报",
        text: "只报吞吐会掩盖卡顿：提高 batch 能让吞吐变好，却让单次延迟变长；只报平均延迟会掩盖抖动。至少给出 batch、线程数、精度、输入形状与 p99，数字才有比较意义。",
      },
      {
        type: "p",
        text: "抖动用最大值减最小值只能描述范围，容易被单个离群点支配。更稳的做法是同时看 p99 与 p50 的比值：比值接近 1 说明分布集中，比值很大说明存在调度、热降频或内存回收造成的长尾。",
      },
      {
        type: "p",
        text: "多次重复实验能区分测量噪声与真实差异。同一配置跑五轮，比较每轮 p50 的中位数；如果两组数字的差异小于轮内波动，这个优化就不值得上线。报告里给出轮数与波动范围，比只给一个最好成绩更可信。",
      },
      {
        type: "p",
        text: "图级基准与单算子基准测的不是同一件事。端到端包含算子调度、内存分配、布局转换与线程同步；单算子很快，拼成图后可能被一次转换或一次分配拖慢。最终决策要用真实子图或完整模型，而不是把单算子耗时简单相加。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "固定环境再比较",
        text: "绑核、固定频率、关闭后台任务、使用同一二进制与同一输入，是让两组数字可比的最低要求。报告里写清机器型号、编译选项与预热策略，比多跑几次更重要。",
      },
      {
        type: "p",
        text: "计时器本身也有分辨率与开销。微秒级事件用高精度时钟，批量累加后取平均；不要在每次迭代里做内存分配、字符串拼接或写日志。测量代码越安静，样本越接近被测对象本身。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么 p99 比平均值更能代表端侧体验" },
      {
        type: "p",
        text: "以 60 帧每秒为例，每帧预算约 16.7 毫秒。平均延迟 10 毫秒看起来余量充足，但 p99 是 40 毫秒时，每 100 帧就有 1 帧超预算；十秒就是 6 帧，用户会明确感到卡顿。平均值把这次 40 毫秒摊进 100 个样本，只抬高 0.3 毫秒，几乎看不见。尾延迟的来源通常不是算力本身，而是调度与资源竞争：线程被迁移到小核、频率被热降、内存回收打断、别的进程抢占缓存。把 p99 拆到这些来源上，才知道该优化 kernel、该绑核，还是该减少内存分配。只盯着平均耗时，往往会去优化一个根本不是瓶颈的算子。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "选择性报告是最常见的性能谎言",
        text: "只报最好一轮、只报平均、悄悄丢掉离群点、换了输入形状却不说明，都会让数字失去意义。可信的报告要同时给出策略、环境、样本数与尾部指标，并说明离群点是保留、剔除还是单独分析。",
      },
    ],
    exercise: {
      title: "图级基准汇总：预热、分位数与吞吐",
      brief:
        "读取一组按时间顺序排列的推理延迟，丢弃预热样本，计算稳态窗口的分位数、均值、抖动与吞吐。",
      requirements: [
        "第一行是样本数 n、预热样本数 w、batch 大小 B（1 ≤ n ≤ 1000，0 ≤ w < n，B ≥ 1）",
        "第二行是 n 个不超过 10^9 的正整数，表示每次推理的延迟，单位微秒，按采集顺序排列",
        "丢弃前 w 个样本，把剩余样本排序；m 为剩余样本数",
        "分位数用 nearest-rank：第 q 分位取排序后第 ceil(q·m/100) 个样本，索引从 1 开始",
        "输出 samples、min、p50、p90、p99、max、jitter（max 减 min）",
        "mean 固定 3 位小数并带单位 us；throughput 固定 3 位小数，等于 B 乘以 10 的 6 次方除以 mean，单位 items/s",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0, warmup = 0, batch = 1;
    if (!(std::cin >> n >> warmup >> batch)) return 0;
    std::vector<long long> samples(static_cast<std::size_t>(n));
    for (long long& value : samples) std::cin >> value;

    // TODO: 丢弃前 warmup 个样本并排序
    // TODO: 用 nearest-rank 求 p50、p90、p99
    // TODO: 计算均值、抖动与吞吐，按固定格式输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0, warmup = 0, batch = 1;
    if (!(std::cin >> n >> warmup >> batch)) return 0;
    std::vector<long long> samples(static_cast<std::size_t>(n));
    for (long long& value : samples) std::cin >> value;

    if (warmup < 0) warmup = 0;
    if (warmup > n) warmup = n;
    samples.erase(samples.begin(), samples.begin() + warmup);
    std::sort(samples.begin(), samples.end());
    const int m = static_cast<int>(samples.size());

    auto nearestRank = [m](int q) -> long long {
        int index = (q * m + 99) / 100 - 1;
        if (index < 0) index = 0;
        if (index >= m) index = m - 1;
        return index;
    };

    long long sum = 0;
    for (long long value : samples) sum += value;
    const double mean = static_cast<double>(sum) / static_cast<double>(m);
    const double throughput = static_cast<double>(batch) * 1000000.0 / mean;

    std::cout << "samples: " << m << '\\n';
    std::cout << "min: " << samples.front() << '\\n';
    std::cout << "p50: " << samples[static_cast<std::size_t>(nearestRank(50))] << '\\n';
    std::cout << "p90: " << samples[static_cast<std::size_t>(nearestRank(90))] << '\\n';
    std::cout << "p99: " << samples[static_cast<std::size_t>(nearestRank(99))] << '\\n';
    std::cout << "max: " << samples.back() << '\\n';
    std::cout << "jitter: " << samples.back() - samples.front() << '\\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "mean: " << mean << " us\\n";
    std::cout << "throughput: " << throughput << " items/s\\n";
    return 0;
}`,
      hint: "先按采集顺序丢弃前 warmup 个样本，再排序。nearest-rank 的索引是 ceil(q·m/100) 减 1，可以用整数写法 (q*m + 99)/100 - 1，再夹到 0 与 m-1。均值和吞吐都用排序后的同一批样本计算，最后统一打开 fixed 与 setprecision(3)。",
      success:
        "你现在能给出一个有预热、有分位、有口径的性能结论。把融合、布局与基准三件事连起来，图优化才真正闭环。",
      tests: [
        {
          name: "预热两个样本后的稳态",
          stdin: `10 2 1
100 110 120 130 140 150 160 170 180 190
`,
          expected: `samples: 8
min: 120
p50: 150
p90: 190
p99: 190
max: 190
jitter: 70
mean: 155.000 us
throughput: 6451.613 items/s
`,
        },
        {
          name: "乱序输入与 batch 吞吐",
          stdin: `6 0 8
200 100 300 250 150 400
`,
          expected: `samples: 6
min: 100
p50: 200
p90: 400
p99: 400
max: 400
jitter: 300
mean: 233.333 us
throughput: 34285.714 items/s
`,
        },
        {
          name: "只剩一个稳态样本",
          stdin: `5 4 2
10 20 30 40 50
`,
          expected: `samples: 1
min: 50
p50: 50
p90: 50
p99: 50
max: 50
jitter: 0
mean: 50.000 us
throughput: 40000.000 items/s
`,
        },
        {
          name: "综合：预热含离群点与尾部分位",
          stdin: `12 3 4
400 380 900 120 130 125 500 128 122 126 124 121
`,
          expected: `samples: 9
min: 120
p50: 125
p90: 500
p99: 500
max: 500
jitter: 380
mean: 166.222 us
throughput: 24064.171 items/s
`,
        },
        {
          name: "综合：重复值、批量吞吐与长尾",
          stdin: `20 1 16
999 210 205 200 200 200 210 220 230 240 250 260 270 280 290 300 310 320 330 400
`,
          expected: `samples: 19
min: 200
p50: 250
p90: 330
p99: 400
max: 400
jitter: 200
mean: 259.211 us
throughput: 61725.888 items/s
`,
        },
      ],
    },
    quiz: [
      {
        q: "基准测试为什么要丢弃预热样本？",
        options: [
          "冷启动包含加载、缓存预热与频率爬升，不代表稳态",
          "预热样本一定是错误结果",
          "预热会让 CPU 降频到零",
          "丢弃预热可以减少输入规模",
        ],
        answer: 0,
        explanation:
          "第一次或前几次运行会承担初始化成本，这些成本在稳定运行后不再出现；把它们混入统计会高估真实延迟，也无法与其他实现比较。",
      },
      {
        q: "m 等于 10，nearest-rank 的 p90 对应排序后的第几个样本？",
        options: [
          "第 8 个",
          "第 9 个",
          "第 10 个",
          "第 7 个",
        ],
        answer: 1,
        explanation:
          "nearest-rank 取第 ceil(0.9 乘以 10) 个，即第 9 个样本，对应下标 8；取第 8 个会把分位数算低。",
      },
    ],
    interview: [
      {
        q: "设计一个可信的端侧推理基准，你会怎么安排？",
        a: "先固定环境：同一二进制、同一输入形状、绑核、固定频率、关闭后台任务。然后预热足够多次，丢弃初始化样本，再在稳态窗口连续采样，采样数要能覆盖尾部分位。统计同时给出 p50、p90、p99、最大值与抖动，并报告 batch、线程数、精度和均值吞吐。为了避免偶然性，重复多轮，比较每轮 p50 的中位数与轮内波动。最后用真实子图或完整模型验证，不把单算子耗时简单相加。",
      },
      {
        q: "延迟和吞吐如何换算？什么时候不能简单换算？",
        a: "batch 为 B、单次延迟为 L 微秒时，吞吐约为 B 乘以 10 的 6 次方除以 L，单位是项每秒。这个换算假设流水线被填满、没有排队、每批处理时间稳定。端侧单请求、存在排队、动态 batch 或尾延迟很大时，不能用平均延迟直接推吞吐；此时应实测单位时间的完成数，并同时报告 p99，因为用户感受到的是单次延迟和卡顿，而不是峰值吞吐。",
      },
    ],
  },
];
