// Native Lab · 端侧推理扩建 E 卷：数值与计算图
// 三课均归入 curriculum.js 的 inference-graph（数值与计算图）。
// 纯 C++20、stdin/stdout、确定性输入，无第三方依赖与文件系统访问。

export const INFERENCE_LAB_PLUS2_E_LESSONS = [
  {
    id: "softmax-stable",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P16 / 稳定 Softmax",
    title: "稳定 Softmax：把指数关进安全区间",
    subtitle: "减一个最大值不改变任何概率，却决定了这段代码返回分布还是 nan。",
    difficulty: 2,
    minutes: 22,
    tags: ["softmax", "log-sum-exp", "数值稳定", "FP16", "log-prob"],
    objectives: [
      "用减最大值与 log-sum-exp 把指数运算限制在安全区间",
      "推导平移不变性，并说明它为何不改变概率、梯度与交叉熵",
      "识别上溢、下溢与低精度归约在不同 dtype 下的具体边界",
    ],
    concepts: [
      {
        type: "p",
        text: "Softmax 把一组 logits 变成概率分布：p_i = exp(x_i) / Σ exp(x_j)。指数函数的增长速度决定了一条硬边界：双精度在自变量超过约 709.78 时上溢为 inf，单精度阈值约 88.72，半精度只有约 11.09。也就是说，当 logit 达到 1000 这个量级时，直接写 exp(x) 连 double 都救不回来，分母变成 inf，整个向量变成 nan。",
      },
      {
        type: "table",
        headers: ["类型", "最大有限值", "exp(x) 上溢阈值", "典型后果"],
        rows: [
          ["double", "约 1.80e308", "约 709.78", "exp 得 inf，inf 除 inf 得 nan"],
          ["float", "约 3.40e38", "约 88.72", "同上，阈值低了近一个数量级"],
          ["half", "65504", "约 11.09", "exp 直接饱和或变成 inf"],
          ["bfloat16", "约 3.39e38", "约 88.72", "范围够但尾数少，先丢精度"],
        ],
      },
      {
        type: "p",
        text: "解决办法只用一步：分子分母同时乘 exp(-m)。exp(x_i - m) / Σ exp(x_j - m) 与原来的比值完全相等，因为 exp(-m) 在分子分母上约掉了。m 可以取任意实数，取 m = max(x) 时，所有指数都落在 (-∞, 0]，最大那一项恰好等于 exp(0) = 1。于是分母被夹在 1 与 n 之间，既不会上溢，也不会变成 0，后面的除法永远安全。",
      },
      {
        type: "code",
        title: "一个不会溢出的归一化常数",
        code: `const double m = *std::max_element(logits.begin(), logits.end());

double sum = 0.0;
for (double value : logits) {
    sum += std::exp(value - m);
}

const double log_sum = std::log(sum);
const double lse = m + log_sum;   // log-sum-exp

// 概率与对数概率，两条路都不要先算概率再取 log
p[i]    = std::exp(logits[i] - m) / sum;
logp[i] = (logits[i] - m) - log_sum;`,
      },
      {
        type: "p",
        text: "为什么偏偏取最大值，而不是 0 或均值？取 0 等于什么都不做，大 logit 照样溢出；取均值只能把中心挪到 0 附近，若最大值比均值高 800，exp(800) 仍然溢出。只有取最大值能保证所有指数非正、最大项精确为 1。这也解释了为什么这个操作是精确等价而不是近似：它只改变每个指数在浮点里的表示，不改变它们的数学比值。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "减最大值只治上溢，不治下溢",
        text: "当某一项比最大值小 800 时，exp(-800) 在 double 中已经下溢为 0，概率打印出来就是 0.000000。这在概率空间里可以接受，但如果下游要的是对数概率，就必须直接用 (x_i - m) - log(sum)，而不是 std::log(p_i)，否则 log(0) 会返回 -inf，把整条损失链污染成 nan。",
      },
      {
        type: "p",
        text: "对数概率比概率更耐得住极端值。以 0、0、1000、-1000 这组输入为例，减完最大值后 exp(-1000) 与 exp(-2000) 都下溢成 0，概率只剩下 0、0、1、0；但同一组数据算出的对数概率仍然是 -1000、-1000、0、-2000，信息完好。交叉熵损失写成 lse - x_target 也是同一个道理：把两个大数相减放到最后，避免先取 log 再相减。",
      },
      {
        type: "code",
        title: "交叉熵直接吃 log-sum-exp",
        code: `double loss = 0.0;
for (int t : targets) {
    // 等价于 -log(softmax(x)[t])，但不会出现 log(0)
    loss += (m + std::log(sum)) - logits[t];
}
loss /= static_cast<double>(targets.size());`,
      },
      {
        type: "p",
        text: "端侧更麻烦的是半精度。多数推理引擎会把 logits 先转成 FP32，在 FP32 里求最大值、做 exp、累加，最后再把结果转回 FP16 存储。如果整段都在 FP16 中做，即使没有上溢，累加到 2048 之后步长就变成 2，小概率项会被直接吞掉。另一个常见优化是用 exp2 代替 exp：exp(x) = exp2(x·log2 e)，硬件上 exp2 的吞吐通常更高，但减最大值这一步一点都不能省。",
      },
      {
        type: "table",
        headers: ["实现", "遍历次数", "主要风险", "适用场景"],
        rows: [
          ["直接 exp", "1", "上溢，分母变 inf", "只适合已验证的小值"],
          ["减最大值 + FP32 归约", "2", "下溢丢概率，但 logp 可救", "通用参考实现"],
          ["减最大值 + 分块归约", "2", "块间合并顺序影响末位", "大词表、多线程"],
          ["在线一遍", "1", "实现复杂，结果依赖顺序", "流式与注意力"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "温度不破坏平移不变性",
        text: "带温度的 softmax(x/T) 仍然可以先减最大值，因为 T 只是把所有 logit 同比例缩放，m/T 依旧是平移量。T 很小时分布趋向 argmax，其余项迅速下溢为 0；T 很大时趋向均匀。训练、校准与部署必须使用同一个 T，否则概率分布会整体漂移。",
      },
      {
        type: "p",
        text: "还有一个容易忽略的工程点：归约顺序。sum 是浮点加法，n 个元素按不同顺序相加，末位会不同。单线程顺序累加的结果与分块再合并的结果通常不逐位相等，所以回归测试应当比较容差，而不是字符串。若确实需要可复现，就固定块大小与合并顺序，并把 FMA 的收缩行为固定下来。",
      },
      {
        type: "h",
        text: "上线前的检查清单",
      },
      {
        type: "list",
        items: [
          "是否先减了最大值，分母是否保证落在 [1, n] 内",
          "归约是否在 FP32 中完成，输出转回低精度是否在最后一步",
          "需要对数概率时，是否直接用了 (x - m) - log(sum)",
          "输入含 inf 或 nan 时是否有显式策略，而不是让它传播",
          "温度、eps 与训练侧是否一致，回归是否使用容差",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "这是精确等价，不是数值技巧" },
      {
        type: "p",
        text: "从实数角度看，softmax 对输入的整体平移不变：softmax(x + c) = softmax(x)。减最大值只是选了 c = -m 这个特定平移，因此结果在数学上一位不差。浮点上改变的只是每一项的舍入误差：减去 m 之后，最大的指数精确等于 1，其余项都在 (0, 1] 内，求和过程单调且不会出现灾难性抵消。误差上界大约随元素个数线性增长，与两遍法的量级相同。同样的思路可以推广到 log-sum-exp：lse(x) = m + log Σ exp(x - m)，它是 softmax 分母的对数形式，也是交叉熵、log-softmax 与混合专家路由里反复出现的原语。把它当成一个独立的、经过数值验证的函数来实现，比在每个调用点手写一遍 exp 再求和要安全得多。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要对概率再取 log",
        text: "概率空间在极端 logit 下会丢失全部小项，log(0) 直接把 -inf 带进损失。凡是下游需要对数域的场合，都应当让 log-softmax 或 log-sum-exp 直接产出对数，而不是先算概率再取对数。同理，也不要在已经归一化的概率上再做一次 softmax，那等于把分布又压平一次。",
      },
    ],
    exercise: {
      title: "稳定 Softmax 与对数概率",
      brief:
        "读入 n 个 logits，用减最大值与 log-sum-exp 输出最大值、指数和、log-sum-exp，以及每个位置的对数概率。测试包含 1000 级大值与跨越两千的极端跨度，直接 exp 会溢出或下溢。",
      requirements: [
        "第一行读 n，第二行读 n 个 double；n 小于等于 0 时直接返回",
        "先求最大值 m，再计算 sum = Σ exp(x - m)",
        "计算 log_sum = log(sum) 与 lse = m + log_sum",
        "依次输出 max、sum、lse 三行，均保留 6 位小数",
        "输出 logp 一行，每项为 (x - m) - log_sum，空格分隔，保留 6 位小数",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<double> logits(static_cast<std::size_t>(n));
    for (double& value : logits) std::cin >> value;

    // TODO: 求最大值 m，并按 exp(x - m) 累加得到 sum
    // TODO: 计算 log_sum 与 lse，输出 max / sum / lse 三行
    // TODO: 按 (x - m) - log_sum 输出 logp 一行

    std::cout << std::fixed << std::setprecision(6);
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<double> logits(static_cast<std::size_t>(n));
    for (double& value : logits) std::cin >> value;

    const double m = *std::max_element(logits.begin(), logits.end());
    double sum = 0.0;
    for (double value : logits) sum += std::exp(value - m);

    const double log_sum = std::log(sum);
    const double lse = m + log_sum;

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "max: " << m << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "lse: " << lse << '\\n';
    std::cout << "logp:";
    for (double value : logits) {
        std::cout << ' ' << (value - m) - log_sum;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "最大项减完之后是 exp(0) = 1，所以 sum 至少为 1。logp 不要先算概率再取 log：直接用 (x - m) - log(sum)，下溢的项也能保留正确的对数值。",
      success: "你已经把 Softmax 从公式变成了在 FP16 与极端 logit 下都站得住的实现。下一步，把两遍归约压成一遍，边读边修正。",
      tests: [
        {
          name: "常规 logits",
          stdin: `3
1 2 3
`,
          expected: `max: 3.000000
sum: 1.503215
lse: 3.407606
logp: -2.407606 -1.407606 -0.407606
`,
        },
        {
          name: "大值平移不变",
          stdin: `3
1000 1001 1002
`,
          expected: `max: 1002.000000
sum: 1.503215
lse: 1002.407606
logp: -2.407606 -1.407606 -0.407606
`,
        },
        {
          name: "跨度两千仍不溢出",
          stdin: `4
0 0 1000 -1000
`,
          expected: `max: 1000.000000
sum: 1.000000
lse: 1000.000000
logp: -1000.000000 -1000.000000 0.000000 -2000.000000
`,
        },
        {
          name: "综合：全等大负值退化为均匀分布",
          stdin: `4
-1000 -1000 -1000 -1000
`,
          expected: `max: -1000.000000
sum: 4.000000
lse: -998.613706
logp: -1.386294 -1.386294 -1.386294 -1.386294
`,
        },
        {
          name: "综合：跨八个数量级的混合输入",
          stdin: `5
12.5 -300 800 0 799.5
`,
          expected: `max: 800.000000
sum: 1.606531
lse: 800.474077
logp: -787.974077 -1100.474077 -0.474077 -800.474077 -0.974077
`,
        },
      ],
    },
    quiz: [
      {
        q: "Softmax 前减去最大值，数学上为什么是精确等价的？",
        options: [
          "因为 exp 是线性函数",
          "因为分子分母同时乘以 exp(-m)，比值不变",
          "因为概率之和必须为 1",
          "因为最大值一定可以被约掉",
        ],
        answer: 1,
        explanation:
          "exp(x_i - m) / Σ exp(x_j - m) 等于 exp(x_i)·exp(-m) / (Σ exp(x_j)·exp(-m))，exp(-m) 在分子分母上同时出现并约掉，所以结果与原始 softmax 完全相同。",
      },
      {
        q: "logits 为 0、0、1000、-1000，只保留概率时后两项都显示为 0，怎样仍能拿到它们正确的对数值？",
        options: [
          "先算概率再取 log，log 会自动恢复",
          "直接用 (x_i - m) - log(sum) 计算",
          "把概率加上 eps 再取 log",
          "改用 float 重新计算",
        ],
        answer: 1,
        explanation:
          "概率下溢为 0 后信息已经丢失，log(0) 只会得到 -inf。对数概率应当在减完最大值后直接计算 (x_i - m) - log(sum)，这样 -1000 与 -2000 都能保留。",
      },
    ],
    interview: [
      {
        q: "解释 Softmax 的平移不变性，并说明减最大值为什么不改变梯度。",
        a: "softmax(x + c) = softmax(x)，因为 exp(c) 在分子分母同时出现。取 c = -max(x) 只是选了一个让指数全部非正的平移，不改变输出。梯度上，softmax 的雅可比是 diag(p) - p·p^T，只依赖概率本身；常数平移在求导时消掉，所以用稳定实现算出的 p 反传，与用原始公式算出的 p 反传完全一致。真正被改变的是浮点舍入误差，而不是数学结果。",
      },
      {
        q: "端侧用 FP16 做 Softmax，你会怎么设计 kernel？有哪些风险？",
        a: "输入 FP16 先转 FP32，在 FP32 里求最大值、做 exp、累加，归一化完成后再转回 FP16 存储。风险有三个：一是直接对 FP16 求 exp，11 左右就饱和；二是用 FP16 累加，元素一多就停止增长，小概率被吞掉；三是减最大值只解决上溢，极小项仍会下溢，若下游需要对数概率必须走 log-softmax。工程上还会用 exp2 提升吞吐，并固定归约顺序或使用容差回归。",
      },
    ],
  },
  {
    id: "softmax-online",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P17 / 在线 Softmax",
    title: "在线 Softmax：一遍扫描，边读边修正",
    subtitle: "不知道最大值也能开始算：把状态压成两个标量，每来一个新值就重新缩放。",
    difficulty: 3,
    minutes: 24,
    tags: ["online-softmax", "streaming", "FlashAttention", "归约", "数值稳定"],
    objectives: [
      "推导在线 Softmax 的运行最大值与和的状态转移",
      "用结合律解释分块归约与 FlashAttention 的合并方式",
      "分析一次遍历的精度、分支与确定性代价",
    ],
    concepts: [
      {
        type: "p",
        text: "两遍法要先读完整条向量才知道最大值，再读第二遍算指数和。对于五万词的词表，或者注意力里几万个 key，第二遍读的是同一块内存；在带宽受限的端侧，这一遍就是实打实的成本。在线 Softmax 换了一个思路：不预先知道最大值也能开始算，只维护当前前缀的最大值 m 与指数和 s，每读入一个新值就修正一次状态。",
      },
      {
        type: "code",
        title: "两个标量的状态机",
        code: `double m = logits[0];
double s = 1.0;
for (int i = 1; i < n; ++i) {
    if (logits[i] > m) {
        s = s * std::exp(m - logits[i]) + 1.0;
        m = logits[i];
    } else {
        s += std::exp(logits[i] - m);
    }
}`,
      },
      {
        type: "table",
        headers: ["情况", "新的最大值", "和的更新", "缩放因子"],
        rows: [
          ["x 小于等于 m", "m 不变", "s 加上 exp(x - m)", "1"],
          ["x 大于 m", "m 改为 x", "s 乘 exp(m_old - x) 再加 1", "exp(m_old - x)，落在 (0, 1)"],
          ["初值 m 为 -inf、s 为 0", "第一个元素", "s 变为 1", "需要避免 -inf 减 -inf"],
        ],
      },
      {
        type: "p",
        text: "这个递推维持着一个不变量：s 始终等于已读前缀的 Σ exp(x_j - m)，而 m 就是该前缀的最大值。由此可以夹出范围：最大值那一项贡献 1，所以 s 至少为 1；每一项都不超过 1，所以 s 至多为已读元素个数 k。它既不会上溢，也永远不会是 0，后面的除法始终安全。这也是在线算法最重要的性质：状态本身被归一化在可控区间里。",
      },
      {
        type: "code",
        title: "分支可以消掉",
        code: `const double m_new = std::max(m, x);
s = s * std::exp(m - m_new) + std::exp(x - m_new);
m = m_new;`,
      },
      {
        type: "p",
        text: "无分支写法的代价是每个元素两次 exp，但两次的自变量都不超过 0：没有刷新最大值时第一个因子是 exp(0) = 1，刷新时第二个因子是 exp(0) = 1。两个 exp 都只会返回 (0, 1] 内的值，不会溢出。GPU 上分支发散比多一次超越函数更贵，所以编译器与手写 kernel 往往更愿意用 select 版本；CPU 上数据分布已知时，带分支的版本通常更快。",
      },
      {
        type: "p",
        text: "在线状态可以像普通归约一样合并。把两段前缀分别表示为 (m1, s1) 与 (m2, s2)，合并结果是 M = max(m1, m2)，s = s1·exp(m1 - M) + s2·exp(m2 - M)。这个二元运算满足结合律，所以既能顺序扫描，也能树形归约、按块并行，再两两合并。合并顺序不同只会改变舍入末位，不改变数学结果。",
      },
      {
        type: "p",
        text: "精度上要接受一个事实：在线结果与两遍法通常不逐位相同。每次刷新最大值，旧的 s 都被乘上一个小于等于 1 的因子，相当于把历史项重新缩放；数学上精确，浮点上每次乘法引入半个 ulp。最坏情况 n 次缩放的误差是 O(n·u)，但缩放因子越小，旧项的真实贡献也越小，实际误差与两遍法同量级。回归测试应当用相对误差，而不是字符串比较。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "初始化最容易写出 nan",
        text: "用 m = -inf、s = 0 初始化，第一项修正时 exp(m_old - x) = exp(-inf) = 0，s = 0·0 + 1，结果正确。但如果代码写成 m_old - m_new 且两者都是 -inf，就会得到 -inf 减 -inf 的 nan。更稳妥的做法是用首个元素初始化，或对第一步单独特判；输入为空时直接返回。",
      },
      {
        type: "p",
        text: "在线 log-sum-exp 是同一个状态的另一种读法：lse = m + log(s)。只要 lse 或损失，确实只需要读一遍数据；但如果还要输出每个位置的概率，仍要在最后用最终的 (m, s) 再扫一遍已保存的 logits。所以「一遍」指的是归约只读一遍，不是输出也免费。要完全避免第二遍，就得边读边把概率写出去，而那需要事先知道最终状态，二者不可兼得。",
      },
      {
        type: "table",
        headers: ["维度", "两遍 max-shift", "在线一遍"],
        rows: [
          ["读取 logits", "2 次（或 1 次加缓存）", "1 次"],
          ["额外状态", "max 与 sum 两个标量", "max 与 sum 两个标量"],
          ["分支", "无", "每个元素一次比较或两次 exp"],
          ["并行", "两个独立的全局归约", "可按 (m, s) 树形合并"],
          ["结果", "参考实现", "与顺序有关，需要容差"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "FlashAttention 的核心就是这个递推",
        text: "注意力里的 Softmax 分母跨越整个 key 序列，完整的 score 矩阵在端侧根本存不下。分块计算 QK^T，每块得到局部的 (m, s)，用在线公式更新全局状态，同时把已经归约的输出累加器按 exp(m_old - m_new) 缩放。显存从 O(n²) 降到 O(n)，靠的正是这个可结合的状态。",
      },
      {
        type: "p",
        text: "多线程实现时，每个线程先算自己的局部 (m, s)，最后按固定顺序合并。块大小、合并树形状、是否使用 FMA 都会影响末位结果；想复现就固定这些参数，想稳定比较就用相对误差。还有一个小优化：合并时先比较两段的 m，若差距超过约 745（double）或 88（float），较小一段的贡献可以直接忽略，省掉一次 exp。",
      },
    ],
    deepDive: [
      { type: "h", text: "在线 Softmax 是半环上的流式归约" },
      {
        type: "p",
        text: "把状态 (m, s) 看成对数域里的一个元素，合并运算对应 max 与 log-sum-exp 的组合，这就是所谓的 log-sum-exp 半环。普通求和是 (+, ×) 半环上的归约，而 Softmax 分母需要在 max 与 sum 之间来回切换，在线算法正是把这个半环的加法做成可结合的二元运算，于是流式、分块、树形并行都成立。两遍法只是这个归约在「先收集全部元素」时的一个特例。理解这一点，就能解释为什么 FlashAttention 可以一边算注意力一边归一化：它并不是在近似，而是在一个可结合的代数结构上做在线归约。反向传播也只需要保存最终的 m 与 s（或 lse），不必保存完整的概率矩阵。端侧注意力 kernel 的显存优势，本质来自这里。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "状态正确不代表输出正确",
        text: "在线算法最容易错的地方是忘记同步缩放其他累加器。注意力里除了分母 s，还有输出 O；刷新最大值时 O 也必须乘同一个 exp(m_old - m_new)，否则分子与分母不在同一个尺度上，结果会整体偏大或偏小。任何跟随 softmax 状态一起累加的量，都要按相同因子重缩放。",
      },
    ],
    exercise: {
      title: "在线 Softmax 的逐步状态",
      brief:
        "读入 n 个 logits，用一次遍历维护运行最大值 m 与指数和 s，每读一个元素输出当前状态，最后输出概率。测试包含递增序列、最大值出现在末尾以及大负数重复峰值。",
      requirements: [
        "第一行读 n，第二行读 n 个 double；n 小于等于 0 时直接返回",
        "用首元素初始化 m 与 s（此时 s 为 1），随后逐个处理剩余元素",
        "新元素大于 m 时，先把 s 乘 exp(m - x) 再加 1，然后更新 m；否则 s 累加 exp(x - m)",
        "每步输出一行 step i: m=<值> s=<值>，i 从 1 开始，均保留 6 位小数",
        "最后输出 m、s 两行，再输出 p 一行，p_i = exp(x_i - m) / s，保留 6 位小数",
      ],
      starter: `#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<double> logits(static_cast<std::size_t>(n));
    for (double& value : logits) std::cin >> value;

    // TODO: 用首元素初始化 m 与 s，并输出第 1 步状态
    // TODO: 逐个处理后续元素，刷新最大值时按 exp(m - x) 缩放 s
    // TODO: 每步输出 step i: m=... s=...
    // TODO: 最后输出 m / s / p

    std::cout << std::fixed << std::setprecision(6);
    return 0;
}`,
      solution: `#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<double> logits(static_cast<std::size_t>(n));
    for (double& value : logits) std::cin >> value;

    std::cout << std::fixed << std::setprecision(6);

    double running_max = logits.front();
    double running_sum = 1.0;
    std::cout << "step 1: m=" << running_max << " s=" << running_sum << '\\n';
    for (int i = 1; i < n; ++i) {
        const double value = logits[static_cast<std::size_t>(i)];
        if (value > running_max) {
            running_sum = running_sum * std::exp(running_max - value) + 1.0;
            running_max = value;
        } else {
            running_sum += std::exp(value - running_max);
        }
        std::cout << "step " << (i + 1) << ": m=" << running_max
                  << " s=" << running_sum << '\\n';
    }

    std::cout << "m: " << running_max << '\\n';
    std::cout << "s: " << running_sum << '\\n';
    std::cout << "p:";
    for (double value : logits) {
        std::cout << ' ' << std::exp(value - running_max) / running_sum;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "刷新最大值时历史项全部按 exp(旧最大值 - 新最大值) 缩小，再补上新元素的 1；没有刷新时只需加上 exp(x - m)。第 1 步的 s 恒为 1。",
      success: "你已经能在不知道全局最大值的情况下，一遍算出稳定的归一化常数。把这套状态合并用到分块注意力上，就是 FlashAttention 的骨架。",
      tests: [
        {
          name: "递增序列",
          stdin: `3
1 2 3
`,
          expected: `step 1: m=1.000000 s=1.000000
step 2: m=2.000000 s=1.367879
step 3: m=3.000000 s=1.503215
m: 3.000000
s: 1.503215
p: 0.090031 0.244728 0.665241
`,
        },
        {
          name: "大值同增量",
          stdin: `3
1000 1001 1002
`,
          expected: `step 1: m=1000.000000 s=1.000000
step 2: m=1001.000000 s=1.367879
step 3: m=1002.000000 s=1.503215
m: 1002.000000
s: 1.503215
p: 0.090031 0.244728 0.665241
`,
        },
        {
          name: "递减序列",
          stdin: `4
5 2 -1 -4
`,
          expected: `step 1: m=5.000000 s=1.000000
step 2: m=5.000000 s=1.049787
step 3: m=5.000000 s=1.052266
step 4: m=5.000000 s=1.052389
m: 5.000000
s: 1.052389
p: 0.950219 0.047309 0.002355 0.000117
`,
        },
        {
          name: "综合：最大值出现在末尾",
          stdin: `4
5 -3 8 0
`,
          expected: `step 1: m=5.000000 s=1.000000
step 2: m=5.000000 s=1.000335
step 3: m=8.000000 s=1.049804
step 4: m=8.000000 s=1.050139
m: 8.000000
s: 1.050139
p: 0.047410 0.000016 0.952255 0.000319
`,
        },
        {
          name: "综合：大负数与重复峰值",
          stdin: `5
-1000 -1000 -999.5 -1000 -1000
`,
          expected: `step 1: m=-1000.000000 s=1.000000
step 2: m=-1000.000000 s=2.000000
step 3: m=-999.500000 s=2.213061
step 4: m=-999.500000 s=2.819592
step 5: m=-999.500000 s=3.426123
m: -999.500000
s: 3.426123
p: 0.177031 0.177031 0.291875 0.177031 0.177031
`,
        },
      ],
    },
    quiz: [
      {
        q: "在线 Softmax 读到一个比当前最大值更大的数时，指数和 s 应该怎样更新？",
        options: [
          "直接 s 加 1，历史项不变",
          "s 乘 exp(旧最大值 - 新值) 再加 1",
          "把 s 清零后重新累加",
          "s 除以新值",
        ],
        answer: 1,
        explanation:
          "旧的每一项都是相对旧最大值 exp(x_j - m_old)，换成新最大值后要统一乘 exp(m_old - m_new)，因此 s 先整体缩放，再加上新元素贡献的 exp(0) = 1。",
      },
      {
        q: "在线 Softmax 相比两遍法最关键的优势是什么？",
        options: [
          "精度一定更高",
          "只需一次遍历，状态只有最大值与和两个标量",
          "完全不需要 exp",
          "可以直接处理整数输入",
        ],
        answer: 1,
        explanation:
          "它把归约从「先知道全局最大值」变成可结合的流式状态，只需读一遍数据，并且能用两个标量表示前缀的归一化信息，适合大词表、分块注意力与显存受限的场景。",
      },
    ],
    interview: [
      {
        q: "推导在线 Softmax 的更新公式，并说明它为什么可以并行合并。",
        a: "设前缀状态为 (m, s)，其中 s = Σ exp(x_j - m)。读入 x 后令 M = max(m, x)，把每一项都改写成相对 M：Σ exp(x_j - M) + exp(x - M) = exp(m - M)·s + exp(x - M)。因为 exp(m - M) 与 exp(x - M) 都不超过 1，状态不会溢出。合并两段前缀时同理，得到 (max(m1, m2), s1·exp(m1 - M) + s2·exp(m2 - M))，这个运算满足结合律，所以可以按块并行、树形归约。",
      },
      {
        q: "在线 Softmax 的误差从哪里来？工程上如何保证结果可信？",
        a: "主要误差来自每次刷新最大值时对历史 s 的重新缩放，每次乘法引入半个 ulp；此外 exp 的近似、归约顺序、是否使用 FMA 也会影响末位。数学上结果与两遍法一致，但浮点上通常不逐位相同。工程上应固定块大小与合并顺序以获得可复现性，回归测试用相对误差（如 1e-5）而不是字符串比较，并在极端 logit 下单独验证不下溢、不出 nan。",
      },
    ],
  },
  {
    id: "layernorm-fused",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P18 / 融合归一化",
    title: "融合 LayerNorm：残差、均值与仿射一次算完",
    subtitle: "归一化是带宽算子：每少一次中间张量的往返，就少一次实打实的等待。",
    difficulty: 3,
    minutes: 26,
    tags: ["LayerNorm", "fusion", "residual", "Welford", "variance"],
    objectives: [
      "把残差加法与 LayerNorm 合成一次访存，并算清字节数的变化",
      "用两遍法或 Welford 在 tile 内完成均值与有偏方差",
      "推导 gamma 与 beta 折叠进后续线性层的条件与剩余项",
    ],
    concepts: [
      {
        type: "p",
        text: "Transformer 的 pre-norm 残差块里，z = x + r 之后立刻做 LayerNorm。分开实现时，残差 kernel 先把 z 写回内存，LayerNorm 再读两遍 z（一遍求均值、一遍求方差），最后写 y。融合之后 z 只存在于寄存器或共享内存里，读 x 与 r 各一次，写 y 一次，中间那张张量根本不落地。LayerNorm 几乎没有计算，时间全花在搬运上，省下的每一次往返都直接换成延迟。",
      },
      {
        type: "code",
        title: "融合 kernel 的数据流",
        code: `// tile 内：z 不落地，直接参与两次归约
for (int i = 0; i < n; ++i) z[i] = x[i] + residual[i];

double mean = 0.0;
for (int i = 0; i < n; ++i) mean += z[i];
mean /= static_cast<double>(n);

double var = 0.0;
for (int i = 0; i < n; ++i) {
    const double d = z[i] - mean;
    var += d * d;
}
var /= static_cast<double>(n);

const double inv = 1.0 / std::sqrt(var + eps);
for (int i = 0; i < n; ++i) {
    y[i] = (z[i] - mean) * inv * gamma[i] + beta[i];
}`,
      },
      {
        type: "p",
        text: "按每个元素 8 字节算一笔账：未融合要读 x、读 r、写 z、LayerNorm 再读 z 两遍、写 y，合计 48 字节；融合后只读 x、读 r、写 y，合计 24 字节，直接减半。如果残差流还要传给下一个 block，融合 kernel 必须同时把 z 输出（再加 8 字节），但相比「写 z、再读两遍」，仍然省掉了一次读。这也是为什么真实实现常常输出 z 与 y 两份，而不是只输出 y。",
      },
      {
        type: "table",
        headers: ["阶段", "未融合", "融合"],
        rows: [
          ["中间张量 z", "写回显存，再读两遍", "留在寄存器或共享内存"],
          ["读取", "x、r、z、z", "x、r"],
          ["写入", "z、y", "y（残差流需要时再加 z）"],
          ["适用", "通用图执行、易调试", "结构固定的残差块"],
        ],
      },
      {
        type: "p",
        text: "融合之后，两遍归约的「两遍」要么把 z 留在 tile 里，要么就得重算 x + r。hidden 维不大时，一个线程块处理一整个 token，z 放在共享内存或寄存器里完全可行；hidden 很大时，一个块放不下，就要用 Welford 一遍同时更新计数、均值与二阶中心矩。Welford 的循环里有除法，向量化不如两遍法，但只需要一次读，并且数值上比 E[z²] - E[z]² 稳得多。",
      },
      {
        type: "code",
        title: "Welford：一遍拿到有偏方差",
        code: `long long count = 0;
double mean = 0.0;
double m2 = 0.0;
for (double z : tile) {
    count += 1;
    const double delta = z - mean;
    mean += delta / static_cast<double>(count);
    m2 += delta * (z - mean);
}
const double var = m2 / static_cast<double>(count);`,
      },
      {
        type: "p",
        text: "不要用 E[z²] - E[z]²。假设 z 全在 1e4 附近、真实方差只有 0.125，E[z²] 约为 1e8，两个 1e8 量级的数相减，float 的有效位几乎被抵消干净，方差可能算成 0 甚至负数，开方直接得到 nan。两遍法先减均值，差值落在 0.5 量级，平方和也在 1 量级，相对误差小得多；Welford 则把差值控制在当前量级。两者都安全，选择取决于能否缓存 z。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "eps 加在方差上，不是标准差上",
        text: "公式是 inv = 1/sqrt(var + eps)，不是 1/sqrt(var) + eps。eps 还要与 dtype 匹配：FP32 常用 1e-5；若在 FP16 里加 1e-5，它会直接下溢成 0，等于没有保护。反过来 eps 太大也会削弱归一化效果，导致输出分布与训练时不一致。",
      },
      {
        type: "p",
        text: "推理时 gamma 与 beta 是常量，可以把它们折进后续的线性层。设线性层为 W·y + b，代入 y = (z - μ)·inv·γ + β，得到 inv·(W·diag(γ))·z + b + W·β - μ·inv·(W·diag(γ))·1。其中 W·diag(γ) 与 b + W·β 都可以离线预计算，运行时只剩一个逐 token 的标量 inv 和 μ 需要处理。μ 与 inv 依赖当前输入，不能离线折掉，这一点正是 LayerNorm 与 BatchNorm 的分水岭。",
      },
      {
        type: "code",
        title: "离线折叠 gamma 与 beta",
        code: `// 离线：W2 = W · diag(gamma)，b2 = b + W · beta
for (int o = 0; o < out; ++o) {
    for (int i = 0; i < in; ++i) W2[o][i] = W[o][i] * gamma[i];
    b2[o] = b[o] + dot(W[o], beta);
    row_sum[o] = sum over i of W2[o][i];
}

// 运行时：inv 与 mu 逐 token，只需一次缩放与一次减法
y[o] = inv * dot(W2[o], z) + (b2[o] - mu * inv * row_sum[o]);`,
      },
      {
        type: "p",
        text: "精度上，输入是 FP16 时归约必须在 FP32 中做。hidden 为 4096 时，FP16 累加到 2048 之后步长变成 2，更小的项再也加不进去，均值与方差会系统性偏小。分块累加能进一步降低误差：块内用 FP32 向量累加，块间再用标量或双精度合并。输出最后一步再转回 FP16，不要把中间结果反复降精度。",
      },
      {
        type: "table",
        headers: ["变体", "遍历", "额外存储", "适用"],
        rows: [
          ["两遍 + 独立 kernel", "2", "完整 z 张量", "通用、易调试"],
          ["融合残差 + 两遍", "2（z 在 tile 内）", "tile 缓存", "hidden 较小"],
          ["融合 + Welford", "1", "无", "大 hidden、寄存器充足"],
          ["分块两遍 + 树形合并", "2", "部分和", "多线程、GPU"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "确定性要显式设计",
        text: "归约顺序决定末位结果。多线程下每个线程的部分和必须按固定顺序合并，否则同一输入两次运行可能得到不同字节。硬件 rsqrt 近似在不同 ARM 核心上可能差一到两个 ulp，想 bit-exact 就用 1/sqrt 并固定编译选项；否则回归测试用 1e-5 的相对误差更现实。",
      },
      {
        type: "list",
        items: [
          "z 是否真的没有落地，残差流需要的那份是否也输出了",
          "方差是否用两遍法或 Welford，而不是 E[z²] - E[z]²",
          "eps 是否加在方差上，量级是否与 dtype 匹配",
          "归约是否在 FP32 中完成，分块合并顺序是否固定",
          "gamma 与 beta 的折叠是否只处理了常量部分，逐 token 项是否留在运行时",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "融合的边界在哪里" },
      {
        type: "p",
        text: "融合不是越多越好。把残差、LayerNorm 与后续线性层全塞进一个 kernel，寄存器压力会顶掉占用率，反而更慢；LayerNorm 需要跨整个 hidden 维归约，如果一个线程块放不下，还要额外的全局同步。实践中的折中通常是「残差 + LayerNorm 融合，线性层单独」，或者「LayerNorm + 量化」融合。评估标准很朴素：字节数下降带来的收益，是否大于占用率与同步开销的上升。另一个常被忽略的边界是布局：LayerNorm 沿最后一维归约，只有当 hidden 在内存中连续时，归约才是顺序读；如果布局是 NHWC 而实现按 NCHW 的通道维归约，步长会把一次顺序扫描变成跨行跳跃，融合省下的带宽又被访存模式吃回去。融合之前先确认归约轴连续，比急着写 kernel 更重要。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "原地写入会破坏残差流",
        text: "把 y 写回 x 或 z 的地址看起来省了一次分配，但残差 z 往往还要送给下一个 block，原地写会让后续读到被覆盖的数据。同理，多个视图可能共享同一块 storage，写入前必须确认没有其他读者。融合 kernel 的输入输出别名关系要写进接口约定，而不是靠调用方记得。",
      },
    ],
    exercise: {
      title: "融合残差与 LayerNorm",
      brief:
        "读入 hidden 维大小、eps、输入 x、残差 residual、缩放 gamma 与平移 beta，先做 z = x + residual，再在 z 上做 LayerNorm 并应用仿射，输出均值、有偏方差、归一化因子与结果。测试包含零方差、单元素与大偏移小方差。",
      requirements: [
        "第一行读 n 与 eps，随后四行各读 n 个 double：x、residual、gamma、beta；n 小于等于 0 时直接返回",
        "先逐元素计算 z = x + residual，再求 mean",
        "方差使用第二遍归约 sum((z - mean)^2) / n，不要用 E[z^2] - E[z]^2",
        "inv = 1 / sqrt(var + eps)，y_i = (z_i - mean) * inv * gamma_i + beta_i",
        "依次输出 mean、var、inv 三行，再输出 y 一行，全部保留 6 位小数，y 用空格分隔",
      ],
      starter: `#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    double eps = 0.0;
    if (!(std::cin >> n >> eps) || n <= 0) return 0;

    std::vector<double> x(static_cast<std::size_t>(n));
    std::vector<double> residual(static_cast<std::size_t>(n));
    std::vector<double> gamma(static_cast<std::size_t>(n));
    std::vector<double> beta(static_cast<std::size_t>(n));
    for (double& value : x) std::cin >> value;
    for (double& value : residual) std::cin >> value;
    for (double& value : gamma) std::cin >> value;
    for (double& value : beta) std::cin >> value;

    // TODO: 计算 z = x + residual 与均值
    // TODO: 用第二遍归约求有偏方差
    // TODO: 求 inv 并输出 mean / var / inv / y

    std::cout << std::fixed << std::setprecision(6);
    return 0;
}`,
      solution: `#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    double eps = 0.0;
    if (!(std::cin >> n >> eps) || n <= 0) return 0;

    std::vector<double> x(static_cast<std::size_t>(n));
    std::vector<double> residual(static_cast<std::size_t>(n));
    std::vector<double> gamma(static_cast<std::size_t>(n));
    std::vector<double> beta(static_cast<std::size_t>(n));
    for (double& value : x) std::cin >> value;
    for (double& value : residual) std::cin >> value;
    for (double& value : gamma) std::cin >> value;
    for (double& value : beta) std::cin >> value;

    std::vector<double> z(static_cast<std::size_t>(n));
    double mean = 0.0;
    for (int i = 0; i < n; ++i) {
        z[static_cast<std::size_t>(i)] =
            x[static_cast<std::size_t>(i)] + residual[static_cast<std::size_t>(i)];
        mean += z[static_cast<std::size_t>(i)];
    }
    mean /= static_cast<double>(n);

    double var = 0.0;
    for (double value : z) {
        const double d = value - mean;
        var += d * d;
    }
    var /= static_cast<double>(n);

    const double inv = 1.0 / std::sqrt(var + eps);

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "mean: " << mean << '\\n';
    std::cout << "var: " << var << '\\n';
    std::cout << "inv: " << inv << '\\n';
    std::cout << "y:";
    for (int i = 0; i < n; ++i) {
        const std::size_t index = static_cast<std::size_t>(i);
        const double y = (z[index] - mean) * inv * gamma[index] + beta[index];
        std::cout << ' ' << y;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "先把 z 全部算出来再求均值，第二遍用 z 减均值求平方和，方差除以 n（有偏）。inv 是 1/sqrt(var + eps)，最后逐元素乘 gamma、加 beta。",
      success: "你已经把残差、归一化与仿射写进了一趟访存，并且知道哪些项能离线折叠、哪些必须逐 token 计算。回到图优化，看看还有哪些相邻算子值得合并。",
      tests: [
        {
          name: "基础三元素",
          stdin: `3
0.00001
1 2 3
0.5 -0.5 0.25
1 1 1
0 0 0
`,
          expected: `mean: 2.083333
var: 0.680556
inv: 1.212174
y: -0.707102 -0.707102 1.414203
`,
        },
        {
          name: "负 gamma 与 beta",
          stdin: `4
0.00001
-2 -1 0 1
0.5 0.5 -0.5 -0.5
-1 1 -1 1
0.5 -0.5 0.5 -0.5
`,
          expected: `mean: -0.500000
var: 0.500000
inv: 1.414199
y: 1.914199 -0.500000 0.500000 0.914199
`,
        },
        {
          name: "零方差由 eps 兜底",
          stdin: `4
0.001
3 3 3 3
0 0 0 0
1 1 1 1
0 0 0 0
`,
          expected: `mean: 3.000000
var: 0.000000
inv: 31.622777
y: 0.000000 0.000000 0.000000 0.000000
`,
        },
        {
          name: "综合：单元素 Hidden",
          stdin: `1
0.00001
7.5
-2.5
2
-1
`,
          expected: `mean: 5.000000
var: 0.000000
inv: 316.227766
y: -1.000000
`,
        },
        {
          name: "综合：大偏移小方差",
          stdin: `5
0.00001
10000 10000.5 9999.5 10000.25 9999.75
0 0 0 0 0
1 1 1 1 1
0 0 0 0 0
`,
          expected: `mean: 10000.000000
var: 0.125000
inv: 2.828314
y: 0.000000 1.414157 -1.414157 0.707078 -0.707078
`,
        },
      ],
    },
    quiz: [
      {
        q: "把残差加法与 LayerNorm 融合成一个 kernel，主要省掉的是什么？",
        options: [
          "gamma 与 beta 的乘法",
          "中间张量 z 的一次写回与随后的两次读入",
          "eps 的加法",
          "方差除以 n 的除法",
        ],
        answer: 1,
        explanation:
          "LayerNorm 是带宽算子。融合后 z 留在寄存器或共享内存，只读 x 与 r、写 y，省掉的是中间张量落地带来的写一次、读两次，计算量本身几乎没变。",
      },
      {
        q: "为什么不能用 E[z²] - E[z]² 计算 LayerNorm 的方差？",
        options: [
          "因为公式在数学上不成立",
          "因为均值很大、方差很小时两个相近大数相减会发生灾难性抵消",
          "因为平方运算太慢",
          "因为除以 n 会溢出",
        ],
        answer: 1,
        explanation:
          "当 z 在 1e4 附近、方差只有 0.125 时，E[z²] 约为 1e8，两个相近的大数相减会丢掉大部分有效位，方差可能变成 0 或负数。两遍法与 Welford 都先减均值，避开了这一问题。",
      },
    ],
    interview: [
      {
        q: "LayerNorm 的 gamma 与 beta 在推理时能折进后续线性层吗？哪些项不能折？",
        a: "gamma 与 beta 是训练后固定的常量，可以离线折叠：把 W 的每一列乘上 γ 得到 W·diag(γ)，把 W·β 加到偏置上。代入后还剩 -μ·inv·(W·diag(γ))·1 这一项，其中 μ 与 inv 依赖当前 token 的输入，无法离线预计算，只能在运行时用标量乘一次行和。因此能折的是常量部分（γ、β），不能折的是随输入变化的 μ 与 σ，这也是 LayerNorm 与 BatchNorm 在推理图优化上的根本区别。",
      },
      {
        q: "实现融合残差与 LayerNorm 的端侧 kernel，你会关注哪些点？",
        a: "先看访存：z 不落地，读 x 与 r 各一次、写 y 一次，残差流需要时再输出 z；再看归约：hidden 能放进一个块就用两遍法，放不下就用 Welford，累加一律用 FP32；再看数值：eps 加在方差上且与 dtype 匹配，避免 E[z²] - E[z]²；最后看确定性与别名：固定部分和的合并顺序，确认输出不与输入重叠，避免覆盖后续还要用的残差。",
      },
    ],
  },
];
