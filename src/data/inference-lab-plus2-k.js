// Native Lab · 端侧推理扩建 K 组：数值稳定性 / 误差容限 / 运行时分配器
// 与 inference.js 共用同一套 schema：concepts 只使用 p / h / code / table / callout / list。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖外部库与文件系统。

export const INFERENCE_LAB_PLUS2_K_LESSONS = [
  {
    id: "num-stability",
    trackId: "inference",
    module: "系统级推理优化",
    chapter: "P16 / 数值稳定",
    title: "稳定 softmax：最大值平移与 log-sum-exp",
    subtitle: "把指数搬到安全区间，让同一份 softmax 在 1000 和 -1000 上都不溢出。",
    difficulty: 3,
    minutes: 34,
    tags: ["softmax", "logsumexp", "overflow", "FP32"],
    objectives: [
      "说清 softmax 的平移不变性与最大值平移的数学依据",
      "手写稳定的 log-sum-exp 与 log-softmax，避免上溢和下溢",
      "识别推理中容易失稳的算子，并用不变量与极值用例验证",
    ],
    concepts: [
      {
        type: "p",
        text: "浮点数能表示的指数范围很窄。float32 的最大值约为 3.4e38，exp(88.7) 就已经接近上限；logits 只要到 100，exp(100) 约 2.7e43，直接溢出成 inf。softmax 的分子分母都含指数，溢出后 inf/inf 会得到 nan，整行输出全废。端侧模型在低温采样、attention 未缩放或量化反量化误差偏大时，logits 很容易超过这个阈值。",
      },
      {
        type: "code",
        title: "朴素 softmax 的溢出路径",
        code: `std::vector<double> softmax_naive(const std::vector<double>& x) {
    std::vector<double> out(x.size());
    double sum = 0.0;
    for (double v : x) sum += std::exp(v);   // v 稍大就 inf
    for (std::size_t i = 0; i < x.size(); ++i) {
        out[i] = std::exp(x[i]) / sum;
    }
    return out;
}

// x = {1000, 1001, 999}
// sum = inf，out 的每个元素都是 nan`,
      },
      {
        type: "p",
        text: "softmax 对整体平移不变：把每个 logit 都加上同一个常数 c，分子分母同时乘 exp(c)，比值完全不变。因此可以任选一个 c 把指数压到安全范围。最方便的选择是 c 等于最大值 m，这样所有 x_i - m 都落在 (-∞, 0]，exp 的结果在 (0, 1]，求和最多是 n，不会上溢。这个变换在实数上是恒等的，不是近似。",
      },
      {
        type: "code",
        title: "稳定实现只有三行核心",
        code: `const double m = *std::max_element(x.begin(), x.end());

double sum = 0.0;
for (double v : x) sum += std::exp(v - m);

const double logsumexp = m + std::log(sum);
// softmax:      exp(x[i] - m) / sum
// log-softmax: x[i] - logsumexp`,
      },
      {
        type: "table",
        headers: ["输入", "朴素实现", "稳定实现（softmax）"],
        rows: [
          ["{1, 2, 3}", "0.090031 0.244728 0.665241", "0.090031 0.244728 0.665241"],
          ["{1000, 1001, 999}", "inf / inf，得到 nan", "0.244728 0.665241 0.090031"],
          ["{-1000, -1001}", "0 / 0，得到 nan", "0.731059 0.268941"],
          ["{0, 0, 0}", "0.333333 0.333333 0.333333", "0.333333 0.333333 0.333333"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "下溢成 0 不等于算错",
        text: "减去最大值之后，比最大值小得多的项会下溢成 0。对 softmax 概率来说这是可接受的可表示结果；但不要再用 log(p) 去算对数概率，因为 log(0) 是 -inf。对数概率要直接算 x_i - logsumexp，让减法在取指数之前完成。",
      },
      {
        type: "p",
        text: "交叉熵只关心目标类的对数概率：loss = -log p_y = logsumexp - x_y。若先算 p 再取 log，一旦 p 下溢成 0，loss 就变成 inf；直接做减法可以保留有限值。不过 logsumexp 与 x_y 都可能是很大的数，二者相减会发生抵消：logits 在 1000 量级时，float64 的 ulp 约 1e-13，float32 约 6e-5，loss 的有效位数会明显减少。对极端 logits，更稳的写法是直接算 log Σ exp(x_j - x_y)，让指数仍然相对目标类归一。",
      },
      {
        type: "p",
        text: "归一化层也会失稳。方差用 E[x²] - E[x]² 计算时，若均值远大于标准差（例如 1e4 ± 1），两个大数相减会丢掉几乎全部有效位，甚至得到负数。LayerNorm 在 FP16 下还多一层风险：x² 在 65504 附近就溢出。两遍法先求均值再求 Σ(x - mean)²，或使用 Welford 单遍递推，都能避免这类抵消；累加必须放在 FP32。",
      },
      {
        type: "code",
        title: "Welford：单遍稳定方差",
        code: `struct Welford {
    double mean = 0.0;
    double m2 = 0.0;
    int count = 0;

    void add(double x) {
        ++count;
        const double delta = x - mean;
        mean += delta / count;
        m2 += delta * (x - mean);
    }

    double variance() const {
        return count > 1 ? m2 / (count - 1) : 0.0;
    }
};`,
      },
      {
        type: "p",
        text: "归约顺序同样影响结果。逐个相加 1e16 + 1 + 1 ... 时，小的加数会被大数吞掉；换成分组或树形归约，结果就不同。SIMD、多线程、GPU 的归约树各不相同，所以同一模型在不同后端会有微小差异。想复现，就固定归约顺序、避免 fast-math、把中间累加放在 FP32；想容错，就在测试里用相对容差，而不是逐 bit 比较。",
      },
      {
        type: "table",
        headers: ["场景", "失稳写法", "稳定写法"],
        rows: [
          ["softmax", "exp(x) / Σexp(x)", "exp(x - max) / Σexp(x - max)"],
          ["对数概率", "log(softmax(x))", "x - logsumexp(x)"],
          ["sigmoid", "1 / (1 + exp(-x))", "x >= 0 用 1/(1+exp(-x))，否则 exp(x)/(1+exp(x))"],
          ["方差", "E[x²] - E[x]²", "两遍法或 Welford"],
          ["向量范数", "先平方再开方", "先除以最大绝对值，再求范数并乘回"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "用不变量守住数值回归",
        text: "稳定实现可以自检：所有 log-softmax 都小于等于 0；exp(log-softmax) 之和约等于 1；输出不含 inf 和 nan；最大 logit 对应的概率最大。把这些检查写进单元测试，再补上 1000、-1000、全相等等极值用例，比只看一组正常数据更容易抓住溢出回归。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么减最大值是恒等变换" },
      {
        type: "p",
        text: "设 m = max_i x_i，则 softmax(x)_i = exp(x_i) / Σ_j exp(x_j)。分子分母同乘 exp(-m)，得到 exp(x_i - m) / Σ_j exp(x_j - m)。因为每个 x_i - m 都小于等于 0，分子与分母都在 (0, n] 内，float32 与 float64 都不会上溢。取对数后，logsumexp = m + log Σ exp(x_i - m)，这是精确的代数恒等式，不是泰勒展开或近似。选择 m 只是为了让指数落在安全区间；选任何常数 c 都不改变结果，但只有 c = max 能保证所有指数非正。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "减最大值也救不了所有情况",
        text: "当 logits 达到 1e8 量级时，m + log(sum) 与 m 相减会把 log(sum) 的有效位吃掉，交叉熵仍然可能失真；FP16 的 exp 范围更小，减完最大值后仍可能下溢。工程上要按量级选 dtype：累加与 logsumexp 用 FP32，必要时用 double 做参考；对极端 logits 先做缩放或裁剪，并监控输出中 inf 与 nan 的比例。",
      },
    ],
    exercise: {
      title: "稳定的 log-softmax",
      brief:
        "读入一组 logits，用最大值平移计算 log-sum-exp 与 log-softmax，并验证概率之和为 1。",
      requirements: [
        "第一行是 n（1 ≤ n ≤ 64），第二行是 n 个 double",
        "先求最大值 m，再算 sum = Σexp(x - m)，logsumexp = m + log(sum)",
        "输出 max 与 logsumexp 各一行，保留 6 位小数",
        "输出 logsoftmax 一行，n 个值，保留 6 位小数",
        "输出 checksum = Σexp(x - logsumexp)，保留 6 位小数",
        "所有输出不得出现 inf 或 nan",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<double> values(static_cast<std::size_t>(n));
    for (double& value : values) std::cin >> value;

    // TODO: 求最大值，按最大值平移后求和
    // TODO: 计算 logsumexp，并输出 max 与 logsumexp
    // TODO: 输出每个 logsoftmax = x - logsumexp
    // TODO: 重新求 exp(logsoftmax) 的和作为 checksum

    std::cout << std::fixed << std::setprecision(6);
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<double> values(static_cast<std::size_t>(n));
    for (double& value : values) {
        std::cin >> value;
    }

    const double maxValue = *std::max_element(values.begin(), values.end());

    double sum = 0.0;
    for (double value : values) {
        sum += std::exp(value - maxValue);
    }
    const double logSumExp = maxValue + std::log(sum);

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "max: " << maxValue << '\\n';
    std::cout << "logsumexp: " << logSumExp << '\\n';

    std::cout << "logsoftmax:";
    for (double value : values) {
        std::cout << ' ' << (value - logSumExp);
    }
    std::cout << '\\n';

    double checksum = 0.0;
    for (double value : values) {
        checksum += std::exp(value - logSumExp);
    }
    std::cout << "checksum: " << checksum << '\\n';
    return 0;
}`,
      hint: "所有 x 先减去最大值再取 exp，指数都落在 (-∞, 0]，和至少是 1、至多是 n，不会溢出。logsumexp 等于最大值加 log(和)；logsoftmax 直接用 x 减 logsumexp，最后用 exp(logsoftmax) 求和检查。",
      success:
        "你已经能把一个看似必然溢出的 softmax 压回安全区间。下一步，看看两次计算结果相差多少才算「一样」。",
      tests: [
        {
          name: "三个正常 logits",
          stdin: `3
1 2 3
`,
          expected: `max: 3.000000
logsumexp: 3.407606
logsoftmax: -2.407606 -1.407606 -0.407606
checksum: 1.000000
`,
        },
        {
          name: "含负值的分布",
          stdin: `4
-2 -1 0 -1
`,
          expected: `max: 0.000000
logsumexp: 0.626523
logsoftmax: -2.626523 -1.626523 -0.626523 -1.626523
checksum: 1.000000
`,
        },
        {
          name: "千级 logits 不溢出",
          stdin: `3
1000 1001 999
`,
          expected: `max: 1001.000000
logsumexp: 1001.407606
logsoftmax: -1.407606 -0.407606 -2.407606
checksum: 1.000000
`,
        },
        {
          name: "综合：宽动态范围与并列最大值",
          stdin: `4
1000 -1000 1000 0
`,
          expected: `max: 1000.000000
logsumexp: 1000.693147
logsoftmax: -0.693147 -2000.693147 -0.693147 -1000.693147
checksum: 1.000000
`,
        },
        {
          name: "综合：单元素与极端量级",
          stdin: `1
-500
`,
          expected: `max: -500.000000
logsumexp: -500.000000
logsoftmax: 0.000000
checksum: 1.000000
`,
        },
      ],
    },
    quiz: [
      {
        q: "softmax(x) 与 softmax(x - max(x)) 的关系是什么？",
        options: [
          "完全相同，减最大值只是数值上的平移技巧",
          "减最大值后分布更平滑",
          "只有最大值那一项相同，其余项被压小",
          "需要再除以 n 才等价",
        ],
        answer: 0,
        explanation:
          "softmax 对整体平移不变：分子分母同乘 exp(-max)，比值不变。减最大值只改变指数的计算区间，不改变数学结果。",
      },
      {
        q: "计算交叉熵时，为什么推荐 logsumexp - x_y，而不是 log(softmax(x)_y)？",
        options: [
          "前者的时间复杂度更低",
          "softmax 概率可能下溢成 0，log(0) 会得到 -inf",
          "logsumexp 一定小于 x_y",
          "后者无法使用 FP32",
        ],
        answer: 1,
        explanation:
          "小概率项在浮点里可能下溢为 0，先算概率再取对数会得到 -inf；直接做 logsumexp 减 x_y，可以在取指数之前保留对数域的信息。",
      },
    ],
    interview: [
      {
        q: "手写一个数值稳定的 softmax，并解释为什么减最大值不改变结果。",
        a: "先求 m = max(x)，再算 s = Σexp(x_i - m)，最后输出 exp(x_i - m) / s。数学上分子分母同乘 exp(-m)，比值与原始 softmax 完全相同；数值上所有指数都小于等于 0，分母落在 [1, n]，既不会上溢也不会出现 inf/inf。对数版本输出 x_i - (m + log s)，避免先算概率再取 log 时遇到 log(0)。",
      },
      {
        q: "FlashAttention 的在线 softmax 如何在分块归约时保持稳定？",
        a: "它维护当前最大值 m 与指数和 s。处理新 block 时先求 block 最大值 m2，取新的 m' = max(m, m2)，把旧的和按 exp(m - m') 重标定，再加上新 block 的 Σexp(x - m')。这样任何时候指数都不超过 0，不需要保存完整 logits 就能得到正确的归一化常数；最后用 m' 与 s 还原输出。分块改变了加法顺序，所以结果与整段 softmax 有微小差异，测试要用相对容差。",
      },
    ],
  },
  {
    id: "num-tolerance",
    trackId: "inference",
    module: "系统级推理优化",
    chapter: "P17 / 误差容限",
    title: "数值容差：allclose、ULP 与误差预算",
    subtitle: "两次浮点计算不会逐 bit 相同；会设容差，才知道差异是噪声还是 bug。",
    difficulty: 3,
    minutes: 36,
    tags: ["tolerance", "allclose", "ULP", "mixed-precision"],
    objectives: [
      "用 atol 与 rtol 组合判断两个浮点结果是否等价",
      "解释 ULP、数值量级与混合精度格式对容差的影响",
      "为逐层回归设计可复现、不过松也不过紧的容差",
    ],
    concepts: [
      {
        type: "p",
        text: "同一份浮点计算，换一个编译选项就可能不再逐 bit 相同。FMA 合并会改变中间舍入，SIMD 与多线程会改变归约顺序，fast-math 会允许重排，exp 与 log 的实现也随数学库版本变化。GPU 的 warp 归约、NPU 的定点点积更是另一套路径。因此在推理回归里，「结果完全相等」通常不是正确性标准，而是一个几乎必然失败的断言。",
      },
      {
        type: "p",
        text: "常用判据是 |a - b| ≤ atol + rtol × |r|，其中 r 是参考值。atol 负责接近 0 的区域，避免除以极小的数；rtol 负责大数，按量级放大允许的误差。两项同时存在，是因为浮点误差既包含与数值大小无关的绝对成分（denormal、偏置、量化步长），也包含与数值成比例的相对成分（舍入）。这个判据对参考值不对称：交换参考值与候选值可能得到不同结论，测试里必须固定谁是参考。",
      },
      {
        type: "code",
        title: "allclose 的最小实现",
        code: `bool allclose(double actual, double expected,
              double atol, double rtol) {
    if (std::isnan(actual) || std::isnan(expected)) return false;
    const double diff = std::fabs(actual - expected);
    return diff <= atol + rtol * std::fabs(expected);
}`,
      },
      {
        type: "table",
        headers: ["张量", "atol 建议", "rtol 建议", "理由"],
        rows: [
          ["logits", "1e-4", "1e-4", "量级中等，softmax 会放大差异"],
          ["概率", "1e-6", "1e-4", "接近 0 的项需要绝对容差"],
          ["embedding", "1e-5", "1e-3", "逐元素误差会进入后续层"],
          ["量化输出", "0.5 到 1 个 LSB", "1e-2", "误差下限由量化步长决定"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "容差太松会放过真正的 bug",
        text: "少乘一个 scale、zero point 偏一位、漏掉一个 bias，都可能被「差不多」盖过去。反过来，容差太紧会让测试随机失败：换一台机器、换一个编译器版本、线程数变一下，结果就超出阈值。合理做法是从误差分布出发，让正常波动有 2 到 3 倍余量，同时确认仍能抓住人为注入的小错误。",
      },
      {
        type: "p",
        text: "ULP 是某个浮点数与相邻可表示数之间的距离。float32 在 1.0 附近的 ulp 是 2 的 -23 次方，约 1.19e-7；float64 是 2 的 -52 次方，约 2.22e-16。数值越大，ulp 越大。用 ULP 距离比较适合判断两个同格式、同符号的数是否只差最后几位，但不适合跨格式或跨零比较：接近 0 时 ulp 极小，一点点绝对误差就会变成巨大的 ULP 数。工程上通常把 ULP 用于内核级对拍，把 atol/rtol 用于模型级回归。",
      },
      {
        type: "code",
        title: "把 float 映射成可排序的整数键",
        code: `std::uint32_t sortable_key(float value) {
    const std::uint32_t bits = std::bit_cast<std::uint32_t>(value);
    return (bits & 0x8000'0000u) != 0
        ? ~bits + 1u
        : bits | 0x8000'0000u;
}

std::uint32_t ulp_distance(float a, float b) {
    const std::uint32_t ka = sortable_key(a);
    const std::uint32_t kb = sortable_key(b);
    return ka > kb ? ka - kb : kb - ka;
}
// 只对有限值有意义；NaN 与跨零比较要另定策略`,
      },
      {
        type: "p",
        text: "NaN 与 Inf 需要单独定义策略。NaN 与任何数比较都为 false，包括它自己；如果直接套用 allclose，含 NaN 的结果会被判为通过。Inf 也有类似问题：inf 减 inf 得到 nan，差值不再是有限数。常见约定是 NaN 必须显式相等（equal_nan），同号 Inf 视为相等，有限值与 Inf 视为不等；在做任何统计之前先检查 isfinite，否则 max 与均值都会被污染。",
      },
      {
        type: "p",
        text: "误差会沿网络累积。L 层、每层相对误差 ε，最坏情况线性增长到 Lε，随机误差更接近 √L 乘 ε；激活放大、softmax 饱和、LayerNorm 的 eps、残差连接都会改变传播。逐层容差应按该层输出的量级设置，端到端还要看任务指标：top-1、mAP、困惑度的下降，比单个张量的 allclose 更接近真实影响。",
      },
      {
        type: "table",
        headers: ["格式", "符号 / 指数 / 尾数", "相对分辨率", "动态范围", "典型用途"],
        rows: [
          ["FP32", "1 / 8 / 23", "约 6e-8", "约 1e-38 到 3e38", "参考实现、累加"],
          ["TF32", "1 / 8 / 10", "约 5e-4", "同 FP32", "GPU 矩阵乘输入"],
          ["FP16", "1 / 5 / 10", "约 5e-4", "约 6e-5 到 65504", "端侧推理、KV cache"],
          ["BF16", "1 / 8 / 7", "约 4e-3", "同 FP32", "大模型训练与推理"],
          ["INT8", "整数", "约 1/256 满量程", "-128 到 127", "量化推理"],
        ],
      },
      {
        type: "p",
        text: "标定容差是一个可重复的流程：准备覆盖边界 shape、极端值、全零与长尾的输入集；用 FP32 参考实现生成 golden；统计每层绝对误差与相对误差的 p99.9 和最大值；把容差设在最大值之上留 2 到 3 倍余量；再注入几个已知 bug，确认仍然会失败。容差要跟着模型、量化方案与后端版本一起版本化，不能写成一个永远的全局常数。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "别只报告一个 PASS",
        text: "测试失败时至少要给出 max_abs、max_rel、越界元素个数、最差元素的下标与两侧数值；通过时也记录误差分布，方便观察趋势。最差元素往往集中在少数通道或特定 token，定位到层与通道比盯着一个标量更快。",
      },
    ],
    deepDive: [
      { type: "h", text: "容差是统计承诺，不是正确性证明" },
      {
        type: "p",
        text: "allclose 通过，只说明在这批输入上误差没有超过阈值。误差分布依赖输入：某个通道在长尾样本上可能放大 100 倍，某个 token 在 attention 饱和时可能把微小 logit 差异放大成完全不同的 argmax。把容差当成正确性证明，就会漏掉只在边界输入上出现的回归。更稳的做法是把容差与任务指标绑定：张量级用 atol/rtol 做快速门禁，模型级用固定评测集与 top-1、mAP、困惑度做最终判断，并保留一组对抗性输入专门压边界。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "NaN 与 Inf 会让统计悄悄失效",
        text: "diff 为 NaN 时，NaN > max_abs 是 false，NaN > tolerance 也是 false，于是一个全是 NaN 的输出可能得到 max_abs=0、mismatch=0、verdict=PASS。任何比较之前先检查 isfinite；对 Inf 单独定义相等规则；在测试报告里显式统计 nan_count 与 inf_count。",
      },
    ],
    exercise: {
      title: "allclose 与最差元素",
      brief:
        "给定参考值与候选值，用 atol 与 rtol 逐元素判断是否等价，并报告最大绝对误差、最大相对误差与最差元素。",
      requirements: [
        "第一行是 n（1 ≤ n ≤ 64），第二行是 atol 与 rtol",
        "随后两行各 n 个 double，分别是参考值与候选值",
        "绝对误差 diff = |a - b|；相对误差 rel = diff / |a|，参考值为 0 时记 0",
        "diff > atol + rtol × |a| 记为不匹配，恰好相等算通过",
        "输出 max_abs、max_rel、mismatch 各一行；max_abs 并列时取首个下标",
        "输出 worst 一行：下标、参考值、候选值，保留 6 位小数",
        "输出 verdict：PASS 或 FAIL；输入不含 nan 与 inf",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    double atol = 0.0;
    double rtol = 0.0;
    std::cin >> atol >> rtol;

    std::vector<double> reference(static_cast<std::size_t>(n));
    std::vector<double> candidate(static_cast<std::size_t>(n));
    for (double& value : reference) std::cin >> value;
    for (double& value : candidate) std::cin >> value;

    // TODO: 逐元素计算 diff 与 rel，维护 max_abs / max_rel / worst
    // TODO: 用 atol + rtol * |reference| 统计不匹配数量
    // TODO: 输出 max_abs、max_rel、mismatch、worst 与 verdict

    std::cout << std::fixed << std::setprecision(6);
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    double atol = 0.0;
    double rtol = 0.0;
    std::cin >> atol >> rtol;

    std::vector<double> reference(static_cast<std::size_t>(n));
    std::vector<double> candidate(static_cast<std::size_t>(n));
    for (double& value : reference) {
        std::cin >> value;
    }
    for (double& value : candidate) {
        std::cin >> value;
    }

    double maxAbs = 0.0;
    double maxRel = 0.0;
    int worst = 0;
    int mismatches = 0;

    for (int i = 0; i < n; ++i) {
        const double diff = std::fabs(reference[i] - candidate[i]);
        const double rel = std::fabs(reference[i]) > 0.0
            ? diff / std::fabs(reference[i])
            : 0.0;

        if (diff > maxAbs) {
            maxAbs = diff;
            worst = i;
        }
        if (rel > maxRel) {
            maxRel = rel;
        }
        if (diff > atol + rtol * std::fabs(reference[i])) {
            ++mismatches;
        }
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "max_abs: " << maxAbs << '\\n';
    std::cout << "max_rel: " << maxRel << '\\n';
    std::cout << "mismatch: " << mismatches << '\\n';
    std::cout << "worst: " << worst << ' '
              << reference[worst] << ' ' << candidate[worst] << '\\n';
    std::cout << "verdict: " << (mismatches == 0 ? "PASS" : "FAIL") << '\\n';
    return 0;
}`,
      hint: "参考值为 0 时相对误差没有意义，直接记 0，让 atol 负责这一段的判断。max_abs 只在严格大于时更新，因此并列时保留下标更小的那个。判据用严格大于，恰好落在容差边界上算通过。",
      success:
        "你已经能把「结果不一样」拆成绝对误差、相对误差与越界元素，而不是一句模糊的「有差异」。下一步，把这份判断力用到运行时内存布局上。",
      tests: [
        {
          name: "绝对容差内的小误差",
          stdin: `4
0.001 0.001
1 2 3 4
1.0005 1.9995 3.001 4.0005
`,
          expected: `max_abs: 0.001000
max_rel: 0.000500
mismatch: 0
worst: 2 3.000000 3.001000
verdict: PASS
`,
        },
        {
          name: "相对容差覆盖大数",
          stdin: `3
0 0.001
1000 2000 3000
1001 2002 2997
`,
          expected: `max_abs: 3.000000
max_rel: 0.001000
mismatch: 0
worst: 2 3000.000000 2997.000000
verdict: PASS
`,
        },
        {
          name: "绝对容差下的越界定位",
          stdin: `3
0.002 0
0.5 -0.25 0.125
0.505 -0.244 0.124
`,
          expected: `max_abs: 0.006000
max_rel: 0.024000
mismatch: 2
worst: 1 -0.250000 -0.244000
verdict: FAIL
`,
        },
        {
          name: "综合：多量级张量整体判定",
          stdin: `5
0.0005 0.01
1 10 100 1000 0
1.005 10.05 100.5 1005 0.0004
`,
          expected: `max_abs: 5.000000
max_rel: 0.005000
mismatch: 0
worst: 3 1000.000000 1005.000000
verdict: PASS
`,
        },
        {
          name: "综合：绝对边界与相对越界",
          stdin: `4
0.001 0.05
0 0.25 8 -2
0.001 0.26 8.5 -2.2
`,
          expected: `max_abs: 0.500000
max_rel: 0.100000
mismatch: 2
worst: 2 8.000000 8.500000
verdict: FAIL
`,
        },
      ],
    },
    quiz: [
      {
        q: "当参考值接近 0 时，哪一项容差更关键？",
        options: [
          "atol，因为相对误差的分母接近 0，会被放大",
          "rtol，因为相对误差总是更稳定",
          "两项都不需要，直接比较符号即可",
          "ULP 容差会自动处理所有情况",
        ],
        answer: 0,
        explanation:
          "接近 0 时 |a - b| / |a| 的分母很小，相对误差会被放大；此时应主要依赖 atol。rtol 在大数区域更有效，两者组合才能覆盖整个量级。",
      },
      {
        q: "按本课判据，diff 恰好等于 atol + rtol × |ref| 时结果是什么？",
        options: [
          "通过，因为判据是严格大于才算不匹配",
          "失败，因为已经达到容差上限",
          "取决于元素下标",
          "取决于参考值的符号",
        ],
        answer: 0,
        explanation:
          "判据写为 diff > atol + rtol × |ref| 才算越界，恰好相等仍在容差边界内，因此通过。实现时要把这个边界写进测试，避免用大于等于。",
      },
    ],
    interview: [
      {
        q: "如何为量化模型设计逐层容差？",
        a: "先用 FP32 参考实现跑一批覆盖边界 shape 与长尾分布的输入，得到每层 golden；统计该层反量化后输出的绝对误差与相对误差分布，按 p99.9 与最大值设定 atol 和 rtol，并留 2 到 3 倍余量。量化误差下限由 scale 决定，所以容差要按输出量级换算成真实单位，而不是照搬浮点模型的 1e-5。最后注入 zero point 偏移、scale 少乘等已知错误，确认容差仍能拦住。",
      },
      {
        q: "同一模型在不同后端结果不同，如何判断是正常误差还是 bug？",
        a: "先看差异的结构：如果误差随层数平滑增长、量级与格式精度匹配、在多个输入上分布稳定，通常是归约顺序或混合精度造成的正常差异；如果某个张量突然出现尖峰、误差集中在少数通道、或输出 argmax 大面积改变，就要怀疑语义错误。做法是固定输入逐层对比，定位第一个显著偏离的层，再检查该层的布局、padding、量化参数与边界处理；同时用 FP32 参考和整数对拍缩小范围。",
      },
    ],
  },
  {
    id: "runtime-allocator",
    trackId: "inference",
    module: "系统级推理优化",
    chapter: "P18 / 运行时分配",
    title: "运行时分配器：对齐、首次适配与空闲块合并",
    subtitle: "推理热路径上的每次 malloc 都在赌延迟；对齐与碎片决定这块内存能不能复用。",
    difficulty: 3,
    minutes: 38,
    tags: ["allocator", "alignment", "fragmentation", "free-list"],
    objectives: [
      "用对齐公式为任意请求计算合法起点，并解释填充成本",
      "实现地址有序的首次适配分配，以及释放时的相邻空闲块合并",
      "用已用、空闲、最大空闲块与碎片率诊断内存布局",
    ],
    concepts: [
      {
        type: "p",
        text: "推理进程的内存大致分四层：权重常驻、每请求的激活、KV cache、算子 workspace。权重加载后不再分配；真正频繁变化的是后三者。decode 每个 token 都可能申请临时 buffer，如果每次都走通用 malloc，会遇到锁竞争、元数据开销、页错误和不可预测的长尾延迟。运行时分配器的目标不是省字节，而是把分配变成可预测的常数时间操作，并让同一块内存在请求之间复用。",
      },
      {
        type: "p",
        text: "硬件与 SIMD 要求地址对齐：SSE 16 字节、AVX 32 字节、AVX-512 64 字节，很多 NPU 的 DMA 要求 128 或 256 字节。对齐公式是 start = ceil(offset / align) × align。对 2 的幂可以写成 (offset + align - 1) & ~(align - 1)，否则用除法。对齐会在块前留下填充，这段空间既不能给别的请求，也不属于任何活跃对象，必须计入内部碎片。",
      },
      {
        type: "code",
        title: "向上对齐的两种写法",
        code: `std::size_t align_up(std::size_t value, std::size_t alignment) {
    if (alignment == 0) return value;
    return (value + alignment - 1) / alignment * alignment;
}

std::size_t align_up_pow2(std::size_t value, std::size_t alignment) {
    return (value + alignment - 1) & ~(alignment - 1);
}`,
      },
      {
        type: "p",
        text: "Bump（arena）分配器只有一个指针：分配时先对齐，再前进 size，返回旧指针；释放只能整体 reset。它是 O(1)、无元数据、无外部碎片，特别适合「一个阶段开始、阶段结束全部释放」的场景，例如一次推理的 workspace、一个请求的临时张量。缺点是无法单独释放某个对象，长生命周期对象混进来会让整块内存无法回收。",
      },
      {
        type: "table",
        headers: ["方案", "分配", "释放", "碎片", "适用场景"],
        rows: [
          ["Bump arena", "指针加法", "整体 reset", "仅对齐填充", "阶段式 workspace"],
          ["空闲链表", "首次或最佳适配", "插入并合并", "外部碎片", "大小混合、需单独释放"],
          ["定长池", "取一个槽", "还回槽", "无外部碎片", "KV block、固定大小张量"],
          ["通用 malloc", "通用", "通用", "元数据与碎片", "冷路径、未知大小"],
        ],
      },
      {
        type: "code",
        title: "首次适配的核心循环",
        code: `for (std::size_t i = 0; i < free_blocks.size(); ++i) {
    const std::size_t start =
        align_up(free_blocks[i].offset, alignment);
    if (start + size <= free_blocks[i].offset + free_blocks[i].size) {
        // 切掉左侧填充与右侧剩余，返回 start
        return start;
    }
}
return kInvalidOffset;`,
      },
      {
        type: "p",
        text: "释放不是把块丢回链表就结束。地址相邻的空闲块必须合并，否则空闲总量足够、却没有一块连续空间能满足大请求，这就是外部碎片。地址有序链表让合并只需检查前驱和后继；边界标记把块大小写在块头与块尾，可以在 O(1) 找到相邻块。延迟合并能降低释放延迟，但会让碎片在峰值时集中爆发。",
      },
      {
        type: "p",
        text: "诊断碎片不能只看空闲总量。常用三个数：free 是空闲字节总和，largest 是最大单块，frag = (free - largest) / free 表示因为不连续而无法利用的比例。frag 为 0 说明空闲空间连成一片；frag 很高说明总量够但形状不好。还要注意对齐：最大块即使够大，若对齐后起点越界，仍然分配失败。真实分配器还会统计失败次数、峰值与按大小分桶的命中率。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "对齐填充也算已用内存",
        text: "一个 1 字节请求按 256 字节对齐，可能占掉 256 字节；大量小对象使用大对齐会把内存放大几十倍。反过来，对齐不足会让 SIMD 内核做非对齐读写、DMA 失败，甚至触发总线错误。对齐值应来自算子与硬件的真实要求，而不是统一拉到最大。",
      },
      {
        type: "p",
        text: "多线程推理时，共享一个空闲链表需要加锁，锁竞争会把 O(1) 分配变成排队。常见做法是每线程或每 stream 一个 arena，线程间不共享；或者用小对象线程缓存加中央池，批量归还。无锁空闲链表要处理 ABA，通常配合 tagged pointer 或 hazard pointer。设计布局时还要避免相邻热数据落在同一缓存行造成伪共享。",
      },
      {
        type: "p",
        text: "图级内存规划把张量的生命周期画成区间，复用不重叠的 buffer，把峰值压到最小。它比运行时空闲链表更激进：编译期就知道每个张量的最后一次使用，可以精确复用；代价是要处理原地算子、视图别名、动态 shape 与多流并发。推理引擎通常先做静态规划，规划不了的部分再交给运行时 arena。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "给分配器加调试模式",
        text: "分配时填充固定字节模式、释放时换另一种模式，越界写会立刻暴露；在块尾放 canary，在块头记录请求大小与对齐；开启 guard page 捕获越界；用 generation id 检测悬垂句柄与 double free。线上只保留计数与峰值，避免调试开销进入热路径。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么 first-fit 会碎，而最大块还会分配失败" },
      {
        type: "p",
        text: "first-fit 从低地址开始扫描，尽量把请求塞进第一个能放下的空洞。这样做实现简单、命中率尚可，但会在低地址留下许多小洞，而高地址的大块迟迟不被使用。假设空闲总量有 724 字节，最大块有 312 字节，看起来足够放一个 300 字节请求；如果对齐是 128，而这个 312 字节块从偏移 712 开始，对齐后的起点是 768，768 + 300 已经越过 1024 的边界，分配仍然失败。换句话说，判断能否分配时，必须把对齐后的起点一起算进去，不能只比较 size 与 largest。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "释放后复用与悬垂指针",
        text: "块被释放后，旧指针仍然指向同一地址，下一次分配可能立刻把它交给另一个请求。跨越 reset 或请求结束继续持有裸指针，是推理运行时最常见的内存错误。用句柄加 generation 校验、明确的所有权边界，并在调试模式下填充释放模式，能更早暴露 use-after-free 与 double free。",
      },
    ],
    exercise: {
      title: "对齐空闲链表分配器",
      brief:
        "在固定容量上模拟一个地址有序的首次适配分配器：分配时向上对齐，释放时与相邻空闲块合并，随时输出碎片统计。",
      requirements: [
        "第一行是 capacity（1 ≤ capacity ≤ 100000），第二行是命令数 q",
        "随后 q 行命令：A size align、F id 或 S",
        "A：从低地址到高地址找第一个能容纳的对齐块；成功输出 alloc id offset，id 从 1 开始且只在成功时递增；失败输出 alloc fail",
        "F：释放指定 id；成功输出 free id ok，非法 id 输出 free id fail",
        "S：输出 stats used=... free=... largest=... frag=...%，frag 保留一位小数",
        "used = capacity - free，包含对齐填充；free 为 0 时 frag 输出 0.0",
        "空闲块始终按地址有序，释放后立即合并相邻块；align 保证为正整数",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <map>
#include <vector>

struct Block {
    int offset = 0;
    int size = 0;
};

struct Allocation {
    int offset = 0;
    int size = 0;
};

int main() {
    int capacity = 0;
    int commandCount = 0;
    if (!(std::cin >> capacity >> commandCount)) return 0;

    std::vector<Block> freeBlocks{{0, capacity}};
    std::map<int, Allocation> live;
    int nextId = 1;

    for (int i = 0; i < commandCount; ++i) {
        char command = '\\0';
        std::cin >> command;
        if (command == 'A') {
            int size = 0;
            int align = 1;
            std::cin >> size >> align;
            // TODO: 首次适配 + 向上对齐 + 切分剩余空间
        } else if (command == 'F') {
            int id = 0;
            std::cin >> id;
            // TODO: 释放并按地址合并相邻空闲块
        } else if (command == 'S') {
            // TODO: 统计 used、free、largest 与 frag
        }
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <map>
#include <vector>

struct Block {
    int offset = 0;
    int size = 0;
};

struct Allocation {
    int offset = 0;
    int size = 0;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int capacity = 0;
    int commandCount = 0;
    if (!(std::cin >> capacity >> commandCount)) return 0;

    std::vector<Block> freeBlocks{{0, capacity}};
    std::map<int, Allocation> live;
    int nextId = 1;

    const auto mergeFreeBlocks = [&freeBlocks]() {
        std::sort(freeBlocks.begin(), freeBlocks.end(),
                  [](const Block& a, const Block& b) {
                      return a.offset < b.offset;
                  });
        std::vector<Block> merged;
        for (const Block& block : freeBlocks) {
            if (!merged.empty() &&
                merged.back().offset + merged.back().size >= block.offset) {
                const int end = std::max(
                    merged.back().offset + merged.back().size,
                    block.offset + block.size);
                merged.back().size = end - merged.back().offset;
            } else {
                merged.push_back(block);
            }
        }
        freeBlocks = std::move(merged);
    };

    for (int i = 0; i < commandCount; ++i) {
        char command = '\\0';
        std::cin >> command;

        if (command == 'A') {
            int size = 0;
            int align = 1;
            std::cin >> size >> align;
            const int step = std::max(align, 1);

            bool placed = false;
            for (std::size_t k = 0; k < freeBlocks.size(); ++k) {
                Block& block = freeBlocks[k];
                const int start = (block.offset + step - 1) / step * step;
                const int end = start + size;
                const int blockEnd = block.offset + block.size;
                if (end > blockEnd) continue;

                const int id = nextId++;
                live[id] = {start, size};
                if (start > block.offset && end < blockEnd) {
                    block.size = start - block.offset;
                    freeBlocks.insert(
                        freeBlocks.begin() + static_cast<std::ptrdiff_t>(k + 1),
                        Block{end, blockEnd - end});
                } else if (start > block.offset) {
                    block.size = start - block.offset;
                } else if (end < blockEnd) {
                    block.offset = end;
                    block.size = blockEnd - end;
                } else {
                    freeBlocks.erase(
                        freeBlocks.begin() + static_cast<std::ptrdiff_t>(k));
                }
                std::cout << "alloc " << id << ' ' << start << '\\n';
                placed = true;
                break;
            }
            if (!placed) {
                std::cout << "alloc fail\\n";
            }
        } else if (command == 'F') {
            int id = 0;
            std::cin >> id;
            const auto it = live.find(id);
            if (it == live.end()) {
                std::cout << "free " << id << " fail\\n";
            } else {
                freeBlocks.push_back(Block{it->second.offset, it->second.size});
                live.erase(it);
                mergeFreeBlocks();
                std::cout << "free " << id << " ok\\n";
            }
        } else if (command == 'S') {
            int freeTotal = 0;
            int largest = 0;
            for (const Block& block : freeBlocks) {
                freeTotal += block.size;
                largest = std::max(largest, block.size);
            }
            const int used = capacity - freeTotal;
            const double frag = freeTotal > 0
                ? static_cast<double>(freeTotal - largest) * 100.0 /
                      static_cast<double>(freeTotal)
                : 0.0;
            std::cout << "stats used=" << used << " free=" << freeTotal
                      << " largest=" << largest << " frag="
                      << std::fixed << std::setprecision(1) << frag << "%\\n";
        }
    }
    return 0;
}`,
      hint: "对齐起点用 (offset + align - 1) / align * align；能放下时，左侧填充与右侧剩余分别变成新的空闲块，原块被删除或缩短。释放时把块插回链表，再按地址排序并合并所有相邻区间。统计里的 used 直接等于 capacity 减去所有空闲块大小。",
      success:
        "你已经能让一块固定内存在分配、释放与对齐之间反复复用，并用碎片率解释它为什么失败。把这三课连起来，就是推理系统从数值到内存的一条完整检查链。",
      tests: [
        {
          name: "首次适配与对齐填充",
          stdin: `256 6
A 40 16
A 30 32
A 50 64
S
F 2
S
`,
          expected: `alloc 1 0
alloc 2 64
alloc 3 128
stats used=120 free=136 largest=78 frag=42.6%
free 2 ok
stats used=90 free=166 largest=88 frag=47.0%
`,
        },
        {
          name: "释放后的空洞复用",
          stdin: `512 8
A 100 8
A 100 8
A 100 8
F 1
A 60 8
S
A 50 8
S
`,
          expected: `alloc 1 0
alloc 2 104
alloc 3 208
free 1 ok
alloc 4 0
stats used=260 free=252 largest=204 frag=19.0%
alloc 5 312
stats used=310 free=202 largest=150 frag=25.7%
`,
        },
        {
          name: "相邻空闲块合并",
          stdin: `400 8
A 64 16
A 64 16
A 64 16
F 2
F 1
S
A 150 32
S
`,
          expected: `alloc 1 0
alloc 2 64
alloc 3 128
free 2 ok
free 1 ok
stats used=64 free=336 largest=208 frag=38.1%
alloc 4 192
stats used=214 free=186 largest=128 frag=31.2%
`,
        },
        {
          name: "综合：多轮分配、合并与对齐失败",
          stdin: `1024 13
A 128 64
A 256 64
A 128 64
A 200 32
F 2
A 100 64
S
F 1
F 3
A 300 128
S
F 4
S
`,
          expected: `alloc 1 0
alloc 2 128
alloc 3 384
alloc 4 512
free 2 ok
alloc 5 128
stats used=556 free=468 largest=312 frag=33.3%
free 1 ok
free 3 ok
alloc fail
stats used=300 free=724 largest=312 frag=56.9%
free 4 ok
stats used=100 free=924 largest=796 frag=13.9%
`,
        },
        {
          name: "综合：容量耗尽与非法释放",
          stdin: `100 8
A 64 16
A 40 16
A 8 1
F 99
F 1
S
A 40 16
S
`,
          expected: `alloc 1 0
alloc fail
alloc 2 64
free 99 fail
free 1 ok
stats used=8 free=92 largest=64 frag=30.4%
alloc 3 0
stats used=48 free=52 largest=28 frag=46.2%
`,
        },
      ],
    },
    quiz: [
      {
        q: "在偏移 40 处按 64 字节对齐，合法的起点是多少？",
        options: ["40", "64", "96", "104"],
        answer: 1,
        explanation:
          "向上对齐取不小于 40 的最小的 64 的倍数，即 64。40 到 63 这 24 字节成为对齐填充，计入已用内存。",
      },
      {
        q: "free=200、largest=50 时，按本课公式 frag 是多少？",
        options: ["25.0%", "50.0%", "75.0%", "100.0%"],
        answer: 2,
        explanation:
          "frag = (free - largest) / free × 100 = (200 - 50) / 200 × 100 = 75.0%，表示四分之三的空闲空间因为不连续而无法单独满足大请求。",
      },
    ],
    interview: [
      {
        q: "设计推理运行时分配器时，arena、空闲链表与定长池如何取舍？",
        a: "先按生命周期分层：请求级 workspace 用 arena，阶段结束整体 reset，分配是常数时间且没有外部碎片；大小混合、需要单独释放的激活或临时张量用地址有序的空闲链表，释放时合并相邻块；KV block、固定大小的张量槽用定长池，没有外部碎片且可以批量复用。通用 malloc 只放在冷路径。并发上优先每线程或每 stream 一个 arena 避免锁竞争，共享池再用分段锁或线程缓存。",
      },
      {
        q: "线上内存峰值上涨、偶发分配失败，如何判断是泄漏还是碎片？",
        a: "先看总量与分布：如果 used 随请求数单调上涨、请求结束后不回落，更像泄漏；如果 used 稳定但 largest 持续下降、frag 升高、失败集中在较大或高对齐请求上，更像外部碎片。再按大小分桶统计分配失败与命中率，检查是否存在长期存活的小对象卡在中间。排查手段包括分配器埋点、按调用栈采样、调试模式的 canary 与 generation 校验；修复方向分别是补释放路径与调整生命周期，或者改用分代 arena、定长池与编译期内存规划。",
      },
    ],
  },
];
