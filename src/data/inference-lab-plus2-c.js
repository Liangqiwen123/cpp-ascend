// 端侧推理补充课时 C：量化尺度、零点与定点累加
// 与 inference.js 共用同一套 schema：concepts / deepDive 只使用
// p / h / code / callout / table / list 这些知识块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，仅依赖标准库。

export const INFERENCE_LAB_PLUS2_C_LESSONS = [
  {
    id: "quant-scale",
    trackId: "inference",
    order: 0,
    chapter: "P09 / 量化标定",
    module: "张量与核心算子",
    title: "量化尺度：用格点覆盖动态范围",
    subtitle: "scale 决定每个整数码点代表多少浮点值，也决定精度与范围如何互换。",
    difficulty: 3,
    minutes: 34,
    tags: ["quantization", "scale", "per-channel", "calibration", "int8"],
    objectives: [
      "从动态范围推导对称与非对称量化的 scale",
      "比较 per-tensor 与 per-channel 标定的误差差异",
      "解释离群值、码点利用率与量化误差之间的关系",
    ],
    concepts: [
      {
        type: "p",
        text: "量化把连续浮点映射到有限整数格点，int8 只有 256 个码点。最常用的仿射映射是 x 约等于 s 乘以 (q 减 z)，反过来 q 等于 round(x 除以 s) 加 z，再夹到 [qmin, qmax]。其中 s 是 scale，表示每个码点代表多少浮点值；z 是 zero point。本课先只看 s：它决定格点的粗细，是精度与动态范围之间最直接的旋钮。",
      },
      {
        type: "p",
        text: "给定一组数，scale 有两条常见取法。对称量化把 [-max_abs, max_abs] 映射到 [-qmax, qmax]，取 s = max_abs / qmax；在 int8 上就是 [-127, 127]，码点 -128 留作夹取的余量。非对称量化用实际的最小值与最大值铺满整个整数区间，取 s = (max - min) / (qmax - qmin)。注意 int8 的 qmax 是 127、qmin 是 -128，分母是 255 而不是 256；这个细节在推导误差界时经常被写错。",
      },
      {
        type: "code",
        title: "per-tensor 对称量化的最小实现",
        code: `double symmetricScale(const std::vector<double>& calib) {
    double maxAbs = 0.0;
    for (double x : calib) {
        maxAbs = std::max(maxAbs, std::fabs(x));
    }
    return maxAbs > 0.0 ? maxAbs / 127.0 : 1.0;
}

const double scale = symmetricScale(calibration);
const int q = std::clamp(
    static_cast<int>(std::lround(x / scale)), -128, 127);
const double restored = static_cast<double>(q) * scale;
const double error = std::fabs(restored - x);`,
      },
      {
        type: "p",
        text: "对称量化的优点是零点固定为 0：浮点 0 一定精确落在码点 0 上，反量化没有偏置，卷积与 GEMM 的 kernel 不需要 zero point 校正。代价是码点利用率。若数据全为正，例如 ReLU 之后的激活，[-127, 0) 这 127 个码点完全闲置，等效位宽少了将近一位。非对称量化把 [min, max] 铺满 [-128, 127]，同样 8 位能换来更细的格点。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "对称量化假设数据以 0 为中心",
        text: "如果某层激活整体偏移，例如均值 3、范围 [2, 5]，对称 scale 会被 max_abs 等于 5 撑大，真正用到的只有很窄的一段码点。遇到这种分布，先考虑减均值、换非对称量化，或者做逐通道标定，而不是继续调大位宽。",
      },
      {
        type: "p",
        text: "scale 对离群值极其敏感。一个 20.0 的离群点会把 per-tensor scale 从 0.02 抬到 0.16，其余落在 [-1, 1] 的值全被挤进十几个码点，误差成倍放大。校准时常用百分位截断，例如取 99.9% 分位数代替绝对最大值，并统计被截断元素的比例；也可以先做逐通道标定，把离群值限制在单个通道内，不让它污染整层。",
      },
      {
        type: "table",
        headers: ["粒度", "scale 数量", "精度", "主要开销", "典型用途"],
        rows: [
          ["per-tensor", "1", "最粗，易被离群通道拖累", "最小，kernel 只读一个 scale", "激活、小模型或硬件受限场景"],
          ["per-channel", "C", "明显更好，通道间互不影响", "每通道一个 scale，反量化时按通道索引", "卷积与 GEMM 的权重"],
          ["per-group", "元素数除以组大小", "最好，可压到很低比特", "scale 与索引存储开销大", "低比特权重、大语言模型"],
        ],
      },
      {
        type: "code",
        title: "逐通道统计 scale",
        code: `std::vector<double> scale(channels, 1.0);
for (int c = 0; c < channels; ++c) {
    double maxAbs = 0.0;
    for (double w : weights[c]) {
        maxAbs = std::max(maxAbs, std::fabs(w));
    }
    scale[c] = maxAbs > 0.0 ? maxAbs / 127.0 : 1.0;
}`,
      },
      {
        type: "p",
        text: "scale 不是算出来的，而是标定出来的。最直接的做法是拿一批有代表性的输入跑前向，记录每层张量的最小值和最大值；更稳的做法是取 99% 或 99.9% 分位数，牺牲少量极值换整体分辨率。还有基于 MSE 或 KL 散度的搜索：在候选阈值上真实量化一遍，选重建误差最小的那个。标定集必须覆盖真实业务的输入分布，否则线上一个更亮的画面就能让整层饱和。",
      },
      {
        type: "p",
        text: "衡量 scale 好坏不能只看最大值。最大绝对误差描述最坏情况，RMSE 反映整体，SQNR 把误差归一化到信号能量上。理想均匀量化下 SQNR 约为 6.02b 加 1.76 dB，b 是有效位宽；实际分布、截断和离群值都会让这个数字变差。比较两种 scale 时，应在同一批标定数据上同时看这三个指标，而不是挑一个对自己有利的。",
      },
      {
        type: "p",
        text: "有些加速器只支持 2 的幂 scale，反量化退化成一次指数调整，requant 也能用移位完成，省掉整数乘法。代价是 scale 只能取离散值，实际格点通常比自由 scale 粗，精度会掉一点。是否值得取决于硬件：如果乘法器本来富余，自由 scale 更准；如果 requant 是瓶颈，2 的幂更划算。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "权重逐通道，激活逐张量",
        text: "工程上常见的组合是权重 per-channel、对称、zero point 为 0；激活 per-tensor、非对称。这样权重 kernel 保持最简，激活又能利用完整码点。无论怎么选，最终都要用端到端精度和延迟一起验收，单层重建误差最小不等于模型指标最好。",
      },
    ],
    deepDive: [
      { type: "h", text: "标定集为什么不能随手截一段训练数据" },
      {
        type: "p",
        text: "量化误差取决于推理时真实出现的数值分布，而训练集的分布往往和线上不一致。训练时的数据增强会引入裁剪、旋转、色彩抖动，激活范围可能被撑大；线上输入又可能更集中、更暗或更亮。用训练集统计出来的 scale，到了线上要么过于保守、浪费码点，要么偏小、频繁饱和。可靠的做法是留一批未参与训练、但与线上同分布的校准集，按真实预处理流程跑前向，再统计每层范围。",
      },
      {
        type: "p",
        text: "标定还要关注批大小与运行模式。BatchNorm 在训练模式下用当前 batch 统计量，推理模式用滑动平均，两者激活分布不同；有些框架在标定时误开了训练模式，导致 scale 系统性偏移。多 batch 取并集、按通道累积 min/max，通常比单 batch 更稳。如果模型有动态控制流，例如按置信度提前退出，还要确保每个分支都被标定数据覆盖到。拿到一层的数值后，先画直方图看分位数：通道间范围差异大就优先 per-channel，单通道内部有长尾就考虑百分位截断或 per-group。粒度选择由分布决定，不要照抄默认值。",
      },
    ],
    quiz: [
      {
        q: "一组激活的取值范围是 [0, 6]，用 int8 对称量化，最直接的浪费是什么？",
        options: [
          "负半轴的 127 个码点几乎没有被使用",
          "正半轴的码点会被全部截断",
          "scale 会变成 0，无法量化",
          "零点不再精确落在 0 上",
        ],
        answer: 0,
        explanation:
          "对称量化把 [-6, 6] 映射到 [-127, 127]，实际数据只落在 [0, 127]，负半轴码点闲置；若改用非对称量化，255 个间隔都能用于 [0, 6]。",
      },
      {
        q: "把 per-tensor scale 换成 per-channel scale，主要代价是什么？",
        options: [
          "每个通道都要保存并应用自己的 scale，kernel 与硬件支持更复杂",
          "必须把 int8 换成 int16 才能计算",
          "零点必须强制为 0，不能再做非对称量化",
          "量化后的权重会失去对称性，无法反量化",
        ],
        answer: 0,
        explanation:
          "精度提升来自更细的逐通道格点，代价是额外的 scale 存储、索引和反量化乘法；部分加速器只支持 per-tensor，需要退回或额外适配。",
      },
    ],
    interview: [
      {
        q: "给定一层权重，如何选择量化 scale？per-tensor 和 per-channel 各自适合什么情况？",
        a: "先统计权重的绝对值分布。对称 per-tensor 取 max_abs 除以 127；如果通道间范围差异明显，改成逐通道统计，让每个输出通道有自己的格点。per-tensor 实现最简单、硬件最友好，适合激活或通道分布接近的权重；per-channel 精度更好，是卷积和 GEMM 权重的默认选择，代价是额外的 scale 存储与反量化索引。若仍有长尾，再用百分位截断或 per-group。",
      },
      {
        q: "一个离群值为什么会让整层量化误差突然变大？你会如何定位和处理？",
        a: "per-tensor scale 由最大绝对值决定，离群值把 scale 抬高后，其余数值被压缩到很少的码点，舍入误差按比例放大。定位时可以打印每层、每通道的 min/max、分位数和饱和比例，比较 per-tensor 与 per-channel 的 RMSE。处理方式包括改用逐通道标定、按 99.9% 分位数截断、对输入做归一化，或者把该层保留为浮点。处理后要用端到端指标确认没有把误差转移到别的层。",
      },
    ],
    exercise: {
      title: "per-tensor 与 per-channel 标定对比",
      brief:
        "读取多通道浮点数据，分别用全局最大绝对值和逐通道最大绝对值计算对称量化 scale，再统计两种方案的量化误差。",
      requirements: [
        "第一行读入位宽 bits、通道数 C、每通道元素数 N",
        "随后按通道顺序读入 C 乘 N 个浮点数",
        "对称量化范围取 qmin 等于负的 2 的 bits 减 1 次方，qmax 等于 2 的 bits 减 1 次方再减 1",
        "scale 等于最大绝对值除以 qmax；最大绝对值为 0 时 scale 取 1.0",
        "量化公式为 clamp(round(x 除以 scale), qmin, qmax)，反量化为 q 乘 scale",
        "最大误差取绝对误差最大值，RMSE 为均方根误差",
        "输出 qmin、qmax、tensor_scale、channel_scales、两种方案的 max_error 与 rmse，浮点固定 6 位小数",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int bits = 0;
    int channels = 0;
    int perChannel = 0;
    std::cin >> bits >> channels >> perChannel;

    const int qmin = -(1 << (bits - 1));
    const int qmax = (1 << (bits - 1)) - 1;

    std::vector<std::vector<double>> values(
        channels, std::vector<double>(perChannel));
    for (int c = 0; c < channels; ++c) {
        for (int i = 0; i < perChannel; ++i) {
            std::cin >> values[c][i];
        }
    }

    // 1. 统计全局与逐通道的最大绝对值
    // 2. 计算 per-tensor 与 per-channel 的 scale
    // 3. 量化、反量化，累计最大误差与平方误差
    // 4. 按题目格式输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

namespace {

struct ErrorStats {
    double maxError = 0.0;
    double sumSquares = 0.0;
    std::size_t count = 0;

    void add(double value, double scale, int qmin, int qmax) {
        const long code = std::clamp<long>(std::lround(value / scale), qmin, qmax);
        const double error = std::fabs(static_cast<double>(code) * scale - value);
        maxError = std::max(maxError, error);
        sumSquares += error * error;
        ++count;
    }

    double rmse() const {
        if (count == 0) return 0.0;
        return std::sqrt(sumSquares / static_cast<double>(count));
    }
};

}  // namespace

int main() {
    int bits = 0;
    int channels = 0;
    int perChannel = 0;
    if (!(std::cin >> bits >> channels >> perChannel)) return 0;
    if (channels <= 0 || perChannel <= 0) return 0;

    const int qmin = -(1 << (bits - 1));
    const int qmax = (1 << (bits - 1)) - 1;

    std::vector<std::vector<double>> values(
        static_cast<std::size_t>(channels),
        std::vector<double>(static_cast<std::size_t>(perChannel)));
    std::vector<double> channelMax(static_cast<std::size_t>(channels), 0.0);
    double globalMax = 0.0;

    for (int c = 0; c < channels; ++c) {
        for (int i = 0; i < perChannel; ++i) {
            double x = 0.0;
            std::cin >> x;
            values[static_cast<std::size_t>(c)][static_cast<std::size_t>(i)] = x;
            channelMax[static_cast<std::size_t>(c)] =
                std::max(channelMax[static_cast<std::size_t>(c)], std::fabs(x));
            globalMax = std::max(globalMax, std::fabs(x));
        }
    }

    const double tensorScale =
        globalMax > 0.0 ? globalMax / static_cast<double>(qmax) : 1.0;

    std::vector<double> channelScale(static_cast<std::size_t>(channels), 1.0);
    for (int c = 0; c < channels; ++c) {
        const double m = channelMax[static_cast<std::size_t>(c)];
        channelScale[static_cast<std::size_t>(c)] =
            m > 0.0 ? m / static_cast<double>(qmax) : 1.0;
    }

    ErrorStats tensorStats;
    ErrorStats channelStats;
    for (int c = 0; c < channels; ++c) {
        for (int i = 0; i < perChannel; ++i) {
            const double x =
                values[static_cast<std::size_t>(c)][static_cast<std::size_t>(i)];
            tensorStats.add(x, tensorScale, qmin, qmax);
            channelStats.add(x, channelScale[static_cast<std::size_t>(c)], qmin, qmax);
        }
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "qmin: " << qmin << '\\n';
    std::cout << "qmax: " << qmax << '\\n';
    std::cout << "tensor_scale: " << tensorScale << '\\n';
    std::cout << "channel_scales:";
    for (int c = 0; c < channels; ++c) {
        std::cout << ' ' << channelScale[static_cast<std::size_t>(c)];
    }
    std::cout << '\\n';
    std::cout << "tensor_max_error: " << tensorStats.maxError << '\\n';
    std::cout << "tensor_rmse: " << tensorStats.rmse() << '\\n';
    std::cout << "channel_max_error: " << channelStats.maxError << '\\n';
    std::cout << "channel_rmse: " << channelStats.rmse() << '\\n';
    return 0;
}`,
      hint: "先求每个通道的最大绝对值，再取它们的最大值得到全局量。per-tensor 用一个 scale 处理全部元素，per-channel 在反量化时按通道取 scale。误差统计要遍历全部元素，不要只算每个通道的最后一个。",
      success:
        "你已经能从数据分布推出一层的量化粒度。下一步，给非对称分布补上零点。",
      tests: [
        {
          name: "双通道量程差异",
          stdin: `8 2 4
0 0.25 -0.5 1.0
-2.0 0.5 1.5 -1.0
`,
          expected: `qmin: -128
qmax: 127
tensor_scale: 0.015748
channel_scales: 0.007874 0.015748
tensor_max_error: 0.007874
tensor_rmse: 0.004669
channel_max_error: 0.007874
channel_rmse: 0.003748
`,
        },
        {
          name: "四位量化的粗格点",
          stdin: `4 1 5
-7 -3.5 0 3.5 7
`,
          expected: `qmin: -8
qmax: 7
tensor_scale: 1.000000
channel_scales: 1.000000
tensor_max_error: 0.500000
tensor_rmse: 0.316228
channel_max_error: 0.500000
channel_rmse: 0.316228
`,
        },
        {
          name: "全零通道",
          stdin: `8 3 3
0 0 0
0.5 0.25 -0.25
0 0 0
`,
          expected: `qmin: -128
qmax: 127
tensor_scale: 0.003937
channel_scales: 1.000000 0.003937 1.000000
tensor_max_error: 0.001969
tensor_rmse: 0.000928
channel_max_error: 0.001969
channel_rmse: 0.000928
`,
        },
        {
          name: "综合：离群通道与逐通道标定",
          stdin: `8 3 6
0.1 0.2 -0.1 0.05 0.15 -0.05
60 -50 45 -65 20 30
0.3 -0.4 0.2 0.1 -0.2 0.25
`,
          expected: `qmin: -128
qmax: 127
tensor_scale: 0.511811
channel_scales: 0.001575 0.511811 0.003150
tensor_max_error: 0.250000
tensor_rmse: 0.144907
channel_max_error: 0.196850
channel_rmse: 0.066920
`,
        },
        {
          name: "综合：二位量化与端点舍入",
          stdin: `2 2 4
-1.5 -0.5 0.5 1.5
-2 2 0 1
`,
          expected: `qmin: -2
qmax: 1
tensor_scale: 2.000000
channel_scales: 1.500000 2.000000
tensor_max_error: 1.000000
tensor_rmse: 0.500000
channel_max_error: 1.000000
channel_rmse: 0.433013
`,
        },
      ],
    },
  },
  {
    id: "quant-zero-point",
    trackId: "inference",
    order: 0,
    chapter: "P10 / 非对称量化",
    module: "张量与核心算子",
    title: "零点：让浮点 0 精确落在整数格点上",
    subtitle: "非对称量化用 zero point 换取完整码点，代价是整数计算多出校正项。",
    difficulty: 3,
    minutes: 36,
    tags: ["zero-point", "asymmetric", "int8", "quantization", "calibration"],
    objectives: [
      "由动态范围推导 scale 与 zero point",
      "解释零值精确表示对推理正确性的影响",
      "在对称与非对称方案之间做出工程取舍",
    ],
    concepts: [
      {
        type: "p",
        text: "非对称量化把真实区间 [min, max] 线性映射到整数区间 [qmin, qmax]，公式是 q 等于 clamp(round(x 除以 s) 加 z, qmin, qmax)，反量化是 x 约等于 (q 减 z) 乘 s。z 就是 zero point，要求是整数。与对称量化相比，它多了一个自由度，可以把任意区间铺满整个整数范围，不必强迫数据以 0 为中心。",
      },
      {
        type: "p",
        text: "zero point 的语义不是随便加的偏置，而是「浮点 0 对应的整数码点」。把 x 等于 0 代入公式，q 等于 round(0) 加 z，正好等于 z。因此只要 z 在 [qmin, qmax] 内，浮点 0 就能被精确表示，反量化回来仍然是 0。很多算子依赖这一点：卷积的 padding 用 0 填充，ReLU 的负半轴输出 0，稀疏张量的默认值也是 0。",
      },
      {
        type: "code",
        title: "由最小值和最大值求 zero point",
        code: `const double scale = (maxValue - minValue) / (qmax - qmin);
const long raw = std::lround(qmin - minValue / scale);
const int zeroPoint =
    static_cast<int>(std::clamp<long>(raw, qmin, qmax));

const int q = std::clamp(
    static_cast<int>(std::lround(x / scale)) + zeroPoint, qmin, qmax);
const double restored = (q - zeroPoint) * scale;`,
      },
      {
        type: "p",
        text: "公式的直觉是：让最小值刚好落在 qmin 上。min 除以 s 表示最小值相对 0 偏移了多少个 scale，从 qmin 里减掉这段偏移，就得到浮点 0 应落在哪个码点。由于取整，min 和 max 通常不能同时精确落在两端，一般保证最小值贴住 qmin，最大值靠 clamp 收住。若先保证最大值贴住 qmax，推导完全对称，误差分布会略有不同。",
      },
      {
        type: "table",
        headers: ["方案", "浮点 0", "码点利用", "整数 GEMM", "典型用途"],
        rows: [
          ["对称", "固定为码点 0，精确", "只用了以 0 为中心的一段", "无校正项，kernel 最简", "权重、以 0 为中心的激活"],
          ["非对称", "码点等于 zero point，同样精确", "铺满整个整数区间", "需要 zero point 校正项", "ReLU 后激活、偏斜分布"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "zero point 被夹住并不等于零值失真",
        text: "当区间不包含 0 时，按公式算出的 zero point 可能越过 qmin 或 qmax，需要夹回边界。此时 0 仍落在边界码点上，反量化仍是精确的 0，但边界外的值已经没有分辨率。真正要检查的是饱和比例和端点误差，而不是只看 zero point 是否被夹。",
      },
      {
        type: "p",
        text: "非对称量化的代价集中体现在整数 GEMM 上。设 a 的量化码为 qa、零点为 za，b 的量化码为 qb、零点为 zb，真实乘积正比于 (qa 减 za) 乘 (qb 减 zb)。展开后得到 qa 乘 qb、qa 乘 zb、za 乘 qb、za 乘 zb 四项。kernel 仍然只需一次 int8 点积，但要对结果做与行和、列和相关的校正，或者预处理权重把 zb 折进去。",
      },
      {
        type: "code",
        title: "整数点积的零点校正",
        code: `std::int32_t acc = 0;
for (int k = 0; k < K; ++k) {
    acc += qa[k] * qb[k];
}
// 校正：减去 za 倍的 B 列和、zb 倍的 A 行和，再加回常数项
acc -= za * sumB + zb * sumA - K * za * zb;`,
      },
      {
        type: "p",
        text: "硬件是否支持 zero point，直接决定 kernel 的复杂度。部分加速器的 int8 矩阵指令默认输入是严格对称的，遇到非零 zero point 只能在软件里加校正，或者干脆把激活也改成对称量化。移动端 NPU 往往同时支持两种模式，但 per-channel zero point 的支持度不如 per-channel scale，部署前要查清楚算子约束。",
      },
      {
        type: "p",
        text: "权重通常用对称量化，zero point 取 0，这样校正项消失，kernel 最简；激活的分布常被 ReLU 或 GELU 拉偏，用非对称量化更划算。也有框架把权重的 zero point 固定为 0，只让激活带 zero point，这样仍然保留一次校正，但避免了权重侧的逐通道 zero point。混合方案的关键是把校正项算对，而不是盲目追求「全非对称」。",
      },
      {
        type: "p",
        text: "量化与反量化的实现要特别小心整数提升与夹取顺序。先把 x 除以 scale 再取整，加上 zero point 后才做 clamp；如果先对输入做 clamp，越界样本会被静默改写成边界值，饱和计数也会失真。反量化时用 (q 减 z) 乘 s，q 与 z 都是整数，差值不会溢出 int8，但参与乘法前要提升到足够的宽度。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用三个输入验证 zero point",
        text: "第一，全 0 张量，所有码点都应等于 zero point；第二，常量张量，检查反量化误差是否不超过半个 scale；第三，区间不含 0 的输入，确认 zero point 被夹到边界且饱和计数符合预期。这三个用例能覆盖大多数零点实现错误。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么权重偏爱对称量化" },
      {
        type: "p",
        text: "权重通常在 0 附近对称分布，正负两侧都有值，对称量化不会浪费太多码点。更重要的是 kernel 成本：zero point 为 0 时，(qa 减 za) 乘 (qb 减 zb) 直接退化成 qa 乘 qb，一行点积就是全部计算，不需要额外的行和、列和校正；权重又是静态的，可以在离线阶段把 scale 和布局处理好。激活则不同，ReLU 之后所有值非负，非对称量化能把 [0, max] 铺满 255 个间隔，对称量化只能用 127 个，等效位宽差一位。因此常见组合是权重对称、激活非对称，再通过融合把激活的 zero point 折进 epilogue，减少一次单独的校正 pass。",
      },
      {
        type: "p",
        text: "还有一种折中是「权重对称、激活也对称，但先减均值」。如果某层激活均值明显偏离 0，可以在前一层的 bias 或归一化里减掉均值，让分布回到 0 附近，再走对称量化。这样既保持了 kernel 最简，又避免了码点浪费，代价是图里多一个减均值操作，通常可以融合进前一个算子。",
      },
    ],
    quiz: [
      {
        q: "int8 非对称量化中 scale 为 0.02、zero point 为 -30，浮点 0 对应的量化码是？",
        options: ["-30", "0", "30", "-128"],
        answer: 0,
        explanation:
          "量化公式是 round(0 除以 0.02) 加 (-30)，结果为 -30；zero point 的定义就是浮点 0 对应的码点。",
      },
      {
        q: "权重普遍采用 zero point 为 0 的对称量化，最核心的工程原因是什么？",
        options: [
          "可以消掉整数 GEMM 中的零点校正项，kernel 更简单也更快",
          "对称量化的精度一定高于非对称量化",
          "非对称量化无法表示负数",
          "zero point 为 0 时不需要 scale",
        ],
        answer: 0,
        explanation:
          "zero point 为 0 时 (qa 减 za) 乘 (qb 减 zb) 退化为 qa 乘 qb，省去行和、列和与常数项校正；精度高低取决于分布，不能一概而论。",
      },
    ],
    interview: [
      {
        q: "非对称量化的 zero point 是怎么定的？它为什么能保证 0 被精确表示？",
        a: "先由区间宽度定 scale，等于 (max 减 min) 除以 (qmax 减 qmin)，再令最小值贴住 qmin，zero point 等于 clamp(round(qmin 减 min 除以 scale), qmin, qmax)。把 x 等于 0 代入量化公式，round(0 除以 scale) 加 zero point 正好等于 zero point，所以只要它落在整数范围内，0 就精确可表示。区间不含 0 时 zero point 会被夹到边界，0 仍精确，但边界外的值没有分辨率。",
      },
      {
        q: "带 zero point 的 int8 GEMM 在 kernel 里多做了哪些事？如何降低这部分开销？",
        a: "乘积展开后有四项：qa 乘 qb、qa 乘 zb、za 乘 qb、za 乘 zb。主点积仍然只有一次 int8 乘加，额外要做的是按行、按列的和校正以及常数项。降低开销的办法包括：权重固定为对称量化让 zb 为 0；把行和、列和离线预计算；把校正折进 bias 或 epilogue；对激活也改用对称量化并先减均值。选择哪种取决于硬件是否原生支持 zero point。",
      },
    ],
    exercise: {
      title: "非对称量化的零点与重建误差",
      brief:
        "读取一组浮点数，按非对称量化推导 scale 与 zero point，完成量化、反量化，并输出零点、饱和计数与误差指标。",
      requirements: [
        "第一行读入位宽 bits 与元素个数 n",
        "第二行读入 n 个浮点数",
        "整数范围取 qmin 等于负的 2 的 bits 减 1 次方，qmax 等于 2 的 bits 减 1 次方再减 1",
        "若最大值与最小值之差大于 1e-12，scale 等于差值除以 qmax 减 qmin；否则 scale 取 1.0、zero point 取 0",
        "zero point 等于 clamp(round(qmin 减 min 除以 scale), qmin, qmax)",
        "量化码为 clamp(round(x 除以 scale) 加 zero point, qmin, qmax)，反量化为 (q 减 zero point) 乘 scale",
        "clipped 统计加 zero point 后、夹取之前越界的元素个数",
        "依次输出 scale、zero_point、zero_code、clipped、max_error、rmse 与 codes，浮点固定 6 位小数",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int bits = 0;
    int count = 0;
    std::cin >> bits >> count;

    const int qmin = -(1 << (bits - 1));
    const int qmax = (1 << (bits - 1)) - 1;

    std::vector<double> values(count);
    for (int i = 0; i < count; ++i) std::cin >> values[i];

    // 1. 求最小值、最大值，处理区间退化为 0 的情况
    // 2. 计算 scale 与 zero point
    // 3. 量化、夹取、反量化，统计误差与饱和次数
    // 4. 按题目格式输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int bits = 0;
    int count = 0;
    if (!(std::cin >> bits >> count)) return 0;
    if (count <= 0) return 0;

    const int qmin = -(1 << (bits - 1));
    const int qmax = (1 << (bits - 1)) - 1;

    std::vector<double> values(static_cast<std::size_t>(count), 0.0);
    double minValue = 0.0;
    double maxValue = 0.0;
    for (int i = 0; i < count; ++i) {
        std::cin >> values[static_cast<std::size_t>(i)];
        if (i == 0) {
            minValue = values[0];
            maxValue = values[0];
        } else {
            minValue = std::min(minValue, values[static_cast<std::size_t>(i)]);
            maxValue = std::max(maxValue, values[static_cast<std::size_t>(i)]);
        }
    }

    double scale = 1.0;
    int zeroPoint = 0;
    if (maxValue - minValue > 1e-12) {
        scale = (maxValue - minValue) / static_cast<double>(qmax - qmin);
        const long raw =
            std::lround(static_cast<double>(qmin) - minValue / scale);
        zeroPoint = static_cast<int>(std::clamp<long>(raw, qmin, qmax));
    }

    const long zeroCode =
        std::clamp<long>(std::lround(0.0 / scale) + zeroPoint, qmin, qmax);

    double maxError = 0.0;
    double sumSquares = 0.0;
    int clipped = 0;
    std::vector<int> codes(static_cast<std::size_t>(count), 0);
    for (int i = 0; i < count; ++i) {
        const long raw =
            std::lround(values[static_cast<std::size_t>(i)] / scale) + zeroPoint;
        if (raw < qmin || raw > qmax) ++clipped;
        const long code = std::clamp<long>(raw, qmin, qmax);
        codes[static_cast<std::size_t>(i)] = static_cast<int>(code);
        const double restored = static_cast<double>(code - zeroPoint) * scale;
        const double error =
            std::fabs(restored - values[static_cast<std::size_t>(i)]);
        maxError = std::max(maxError, error);
        sumSquares += error * error;
    }
    const double rmse = std::sqrt(sumSquares / static_cast<double>(count));

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "scale: " << scale << '\\n';
    std::cout << "zero_point: " << zeroPoint << '\\n';
    std::cout << "zero_code: " << zeroCode << '\\n';
    std::cout << "clipped: " << clipped << '\\n';
    std::cout << "max_error: " << maxError << '\\n';
    std::cout << "rmse: " << rmse << '\\n';
    std::cout << "codes:";
    for (int code : codes) std::cout << ' ' << code;
    std::cout << '\\n';
    return 0;
}`,
      hint: "先让最小值贴住 qmin：zero point 等于 qmin 减去 round(min 除以 scale)。量化时先除 scale、取整、加 zero point，最后再夹取；顺序颠倒会让边界值出现一个码点的偏差。",
      success:
        "你已能让零点精确表示 0，也能算清非对称映射的饱和边界。下一步，把 int8 乘加真正跑起来。",
      tests: [
        {
          name: "负正混合范围",
          stdin: `8 5
-1 -0.5 0 0.5 2
`,
          expected: `scale: 0.011765
zero_point: -43
zero_code: -43
clipped: 0
max_error: 0.005882
rmse: 0.003720
codes: -128 -86 -43 0 127
`,
        },
        {
          name: "全非负激活",
          stdin: `8 4
0 1 2 3
`,
          expected: `scale: 0.011765
zero_point: -128
zero_code: -128
clipped: 0
max_error: 0.000000
rmse: 0.000000
codes: -128 -43 42 127
`,
        },
        {
          name: "常量张量",
          stdin: `8 3
2.5 2.5 2.5
`,
          expected: `scale: 1.000000
zero_point: 0
zero_code: 0
clipped: 0
max_error: 0.500000
rmse: 0.500000
codes: 3 3 3
`,
        },
        {
          name: "综合：离群值下的零点",
          stdin: `8 8
-3.2 -1.0 0 0.4 0.8 1.5 2.7 6.0
`,
          expected: `scale: 0.036078
zero_point: -39
zero_code: -39
clipped: 0
max_error: 0.015294
rmse: 0.009102
codes: -128 -67 -39 -28 -17 3 36 127
`,
        },
        {
          name: "综合：四位非对称范围",
          stdin: `4 6
-2 -1 0 0.5 1 5
`,
          expected: `scale: 0.466667
zero_point: -4
zero_code: -4
clipped: 0
max_error: 0.133333
rmse: 0.087135
codes: -8 -6 -4 -3 -2 7
`,
        },
      ],
    },
  },
  {
    id: "int8-accum",
    trackId: "inference",
    order: 0,
    chapter: "P11 / 定点累加",
    module: "张量与核心算子",
    title: "int8 乘加：为什么累加器必须是 int32",
    subtitle: "一个 int8 乘积不过十几位，成千上万个累加起来却能撑爆 16 位。",
    difficulty: 3,
    minutes: 38,
    tags: ["int8", "int32", "accumulator", "requantization", "GEMM"],
    objectives: [
      "估算 int8 乘加的累加位宽上界",
      "实现 int32 累加、requant 与最终夹取",
      "解释零点校正与舍入方式对结果的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "int8 的点积核心是乘加：两个 int8 相乘得到一个有符号整数，再累加进累加器。乘积的范围是 [-16256, 16384]：最小出现在 -128 乘 127，最大出现在 -128 乘 -128，绝对值不超过 16384，也就是 2 的 14 次方；用有符号数表示需要 15 位，int16 装得下单个乘积。单个乘积很小，但一个输出元素要累加 K 个乘积，K 常见是几百到几千，累加器的位宽必须按最坏情况估。",
      },
      {
        type: "p",
        text: "最坏情况下每个乘积的绝对值都取到 16384，也就是 -128 乘 -128。int32 的最大值是 2147483647，除以 16384 约等于 131071，也就是最多约 13.1 万个乘加不会溢出。实际 kernel 的 K 通常是 256 到 4096，离这个上界还有一到两个数量级，所以 int32 累加在常规卷积和 GEMM 里是安全的。若 K 更大，或者要做多批累加，就要用 int64 或分段处理。",
      },
      {
        type: "code",
        title: "int32 累加的基本形状",
        code: `std::int32_t acc = 0;
for (int k = 0; k < K; ++k) {
    acc += static_cast<std::int32_t>(a[k]) * b[k];
}
// 此时 acc 是整数域的累加结果，还没有乘回浮点 scale`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "int16 累加器两三下就会溢出",
        text: "int16 最大只有 32767，两个 127 乘 127 相加就是 32258，第三个乘积必然越界；如果乘积是 -128 乘 -128，两个就已经溢出。任何试图用 int16 累加 int8 点积的实现，都只能用于 K 很小且数值受限的特殊场景，不能作为通用 kernel。",
      },
      {
        type: "p",
        text: "累加得到的 int32 仍然是整数域的坐标，要乘回浮点 scale 才能变成真实值。完整链路是：a 的 scale 为 sa，b 的 scale 为 sb，输出 scale 为 sout，则 acc 对应的浮点值是 acc 乘 sa 乘 sb；写回 int8 时要做 requant，码点等于 clamp(round(acc 乘 sa 乘 sb 除以 sout) 加 zout, qmin, qmax)。这个除法通常被折叠成一个乘数，再配合移位完成。",
      },
      {
        type: "code",
        title: "requant：从 int32 回到 int8",
        code: `const double step = scaleA * scaleB / scaleOut;
const long raw = std::lround(acc * step) + zeroPointOut;
const int code = static_cast<int>(
    std::clamp<long>(raw, -128, 127));
const double value = (code - zeroPointOut) * scaleOut;`,
      },
      {
        type: "p",
        text: "带 zero point 时，整数点积不是简单的 sum(qa 乘 qb)。真实值正比于 (qa 减 za) 乘 (qb 减 zb)，展开后是 sum(qa 乘 qb) 减 za 乘 sum(qb) 减 zb 乘 sum(qa) 加 K 乘 za 乘 zb。kernel 可以预计算 B 的列和与 A 的行和，把三个校正项压成每个输出一次减法。若权重是对称量化，zb 等于 0，后两项直接消失。",
      },
      {
        type: "p",
        text: "累加器的数据类型选择是吞吐与安全的权衡。int32 是默认答案：大多数 SIMD 指令直接提供 int32 累加，寄存器利用率高，溢出边界对常规 K 足够。int64 更安全，但会占用双倍寄存器和带宽，通常只在超长归约或特殊算子中使用。浮点累加能避免整数溢出，却把一次乘加变成两次浮点运算，吞吐明显下降，除非硬件没有整数点积指令。",
      },
      {
        type: "table",
        headers: ["累加类型", "安全上界", "吞吐", "适用场景"],
        rows: [
          ["int16", "最多两个 127 乘 127，遇到 -128 乘 -128 两个就溢出", "寄存器压力最小", "几乎不适用于通用 int8 GEMM"],
          ["int32", "约 13 万个最大乘积", "SIMD 原生支持，默认选择", "卷积、GEMM、常规 K"],
          ["int64", "几乎不会溢出", "寄存器与带宽翻倍", "超长归约、离线校验"],
          ["float", "无整数溢出", "依赖浮点流水线，通常更慢", "混合精度、无整数指令的硬件"],
        ],
      },
      {
        type: "p",
        text: "requant 的舍入方式会直接影响结果。常见做法是 round half away from zero，也就是 std::lround 的语义；也有硬件采用 round half to even，或直接截断。同一份累加结果在不同舍入下可能差一个码点，跨平台比对时必须统一。定点实现里常用「乘高位再右移」模拟四舍五入：先加上半个单位，再算术右移，避免浮点除法。",
      },
      {
        type: "p",
        text: "夹取只能发生在最终写回 int8 的那一步。累加过程中如果提前 clamp，会破坏后续项的正负抵消，误差无法通过统计发现。正确顺序是：完整累加、乘 requant 系数、加输出 zero point、最后一次性 clamp 到 [qmin, qmax]。饱和计数也应该在最后一次夹取时统计，而不是在每个乘加后统计。",
      },
      {
        type: "p",
        text: "现代 CPU 和 NPU 普遍提供点积指令：x86 的 VNNI、ARM 的 dotprod 与 i8mm，都能在一条指令里完成四组 int8 乘加并累加到 int32。这类指令的累加器就是 32 位，硬件设计本身也印证了 int32 是 int8 点积的合理宽度。写 kernel 时让编译器自动向量化，或者直接使用这些内建指令，前提是数据布局和清零逻辑正确。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用极值输入压测累加器",
        text: "测试不要只用 0 和 1。构造全 127 乘 127、正负交替、K 接近实际上界的输入，检查累加结果是否与 int64 参考实现一致；再让 requant 结果落在两端，确认饱和计数与最终码点符合预期。这类用例最容易暴露位宽和夹取顺序的错误。",
      },
    ],
    deepDive: [
      { type: "h", text: "requant 为什么偏爱定点乘移位" },
      {
        type: "p",
        text: "在端侧 kernel 里，requant 通常不写成浮点除法。做法是把 step 乘 sa 乘 sb 除以 sout 预先算成一个定点乘数 M，满足 M 约等于 step 乘 2 的 31 次方，然后计算 acc 乘 M 的高 64 位，再右移若干位。这样每个输出只需要一次整数乘法和一次移位，避免了浮点除法的长延迟，也避免了不同平台浮点舍入的差异。",
      },
      {
        type: "p",
        text: "另一个容易被忽略的点是输出 zero point 的位置。有些实现把 zero point 提前折进 bias，有些在 requant 之后再加。两种写法在数学上等价，但饱和行为不同：提前加可能让中间值越界，之后加则让 clamp 只作用于最终结果。调试时如果发现边界码点差一，先检查 zero point 与 clamp 的先后顺序，再检查舍入模式。",
      },
    ],
    quiz: [
      {
        q: "用 int16 累加 127 乘 127 的 int8 乘积，累加到第几个时会溢出？",
        options: ["第二个", "第三个", "第十个", "第一百个"],
        answer: 1,
        explanation:
          "127 乘 127 等于 16129，两个相加是 32258，仍小于 int16 的 32767；再加第三个就越界。若乘积是 -128 乘 -128 等于 16384，两个就会溢出，所以 int16 对通用 int8 点积来说完全不够用。",
      },
      {
        q: "requant 时的 clamp 应该放在哪一步？",
        options: [
          "完整累加并乘完 requant 系数之后，只在写回 int8 时夹取一次",
          "每累加一个乘积就夹取一次，防止中间值越界",
          "在读取 int8 输入时就夹取到 0 到 127",
          "不需要夹取，int32 累加一定不会越界",
        ],
        answer: 0,
        explanation:
          "中间结果需要完整精度，提前夹取会破坏正负抵消；只有最终写回 int8 时才需要一次 clamp，饱和计数也在这里统计。",
      },
    ],
    interview: [
      {
        q: "int8 点积为什么用 int32 累加？上界怎么估？",
        a: "两个 int8 乘积的绝对值不超过 16384，需要 15 位有符号数才能表示。int32 的最大值除以 16384 约等于 13.1 万，也就是 K 小于约 13 万时最坏情况也不会溢出。常规卷积和 GEMM 的 K 在几千以内，余量充足。int16 连三个 127 乘 127 都装不下，遇到 -128 乘 -128 两个就溢出，所以不能用于通用 kernel。若 K 更大或需要多段累加，应升级到 int64 或分段处理。",
      },
      {
        q: "描述一次完整的 int8 卷积从输入到输出的数值链路，并指出最容易出错的两个地方。",
        a: "输入和权重分别按各自的 scale 与 zero point 量化成 int8；kernel 用 int32 累加点积，带 zero point 时加上行和、列和校正；累加结果乘 sa 乘 sb 除以 sout 的 requant 系数，加输出 zero point，最后 clamp 到 int8 并乘 sout 反量化。最容易错的两处：一是过早 clamp，破坏中间正负抵消；二是 zero point 校正项的符号或顺序写反，导致整体偏置。测试时用全极值、正负交替和零点非零三组输入对照 int64 参考实现。",
      },
    ],
    exercise: {
      title: "int8 矩阵向量乘与 requant",
      brief:
        "读取一个 int8 权重矩阵和 int8 输入向量，用 int32 累加每行点积，再按给定 scale 与 zero point 做 requant，输出码点与反量化值。",
      requirements: [
        "第一行读入 K 与 M，K 是点积长度，M 是输出行数",
        "随后读入 M 乘 K 个 int8 权重，按行优先排列",
        "再读入 K 个 int8 输入值",
        "最后读入 scale_a、scale_b、scale_out 与 zero_point_out",
        "每行用 int32 累加 sum(weight 乘 input)",
        "requant 系数 step 等于 scale_a 乘 scale_b 除以 scale_out",
        "输出码为 clamp(round(acc 乘 step) 加 zero_point_out, -128, 127)，反量化值为 (code 减 zero_point_out) 乘 scale_out",
        "clipped 统计 requant 后、夹取前越界的行数",
        "依次输出 acc、code、value 与 clipped，浮点固定 6 位小数",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int k = 0;
    int m = 0;
    std::cin >> k >> m;

    std::vector<std::vector<int>> weights(m, std::vector<int>(k));
    for (int row = 0; row < m; ++row) {
        for (int col = 0; col < k; ++col) {
            std::cin >> weights[row][col];
        }
    }

    std::vector<int> input(k);
    for (int col = 0; col < k; ++col) std::cin >> input[col];

    double scaleA = 0.0;
    double scaleB = 0.0;
    double scaleOut = 0.0;
    int zeroPointOut = 0;
    std::cin >> scaleA >> scaleB >> scaleOut >> zeroPointOut;

    // 1. 每行用 int32 累加点积
    // 2. 乘 requant 系数，加输出 zero point
    // 3. 夹取到 int8，统计饱和，再反量化
    // 4. 按题目格式输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int k = 0;
    int m = 0;
    if (!(std::cin >> k >> m)) return 0;
    if (k <= 0 || m <= 0) return 0;

    std::vector<std::vector<int>> weights(
        static_cast<std::size_t>(m),
        std::vector<int>(static_cast<std::size_t>(k), 0));
    for (int row = 0; row < m; ++row) {
        for (int col = 0; col < k; ++col) {
            std::cin >> weights[static_cast<std::size_t>(row)]
                               [static_cast<std::size_t>(col)];
        }
    }

    std::vector<int> input(static_cast<std::size_t>(k), 0);
    for (int col = 0; col < k; ++col) {
        std::cin >> input[static_cast<std::size_t>(col)];
    }

    double scaleA = 1.0;
    double scaleB = 1.0;
    double scaleOut = 1.0;
    int zeroPointOut = 0;
    std::cin >> scaleA >> scaleB >> scaleOut >> zeroPointOut;

    const int qmin = -128;
    const int qmax = 127;
    const double step = scaleA * scaleB / scaleOut;

    std::vector<std::int32_t> accum(static_cast<std::size_t>(m), 0);
    std::vector<int> codes(static_cast<std::size_t>(m), 0);
    std::vector<double> outputs(static_cast<std::size_t>(m), 0.0);
    int clipped = 0;

    for (int row = 0; row < m; ++row) {
        std::int32_t sum = 0;
        for (int col = 0; col < k; ++col) {
            sum += weights[static_cast<std::size_t>(row)]
                           [static_cast<std::size_t>(col)] *
                   input[static_cast<std::size_t>(col)];
        }
        accum[static_cast<std::size_t>(row)] = sum;

        const long raw =
            std::lround(static_cast<double>(sum) * step) + zeroPointOut;
        if (raw < qmin || raw > qmax) ++clipped;
        const long code = std::clamp<long>(raw, qmin, qmax);
        codes[static_cast<std::size_t>(row)] = static_cast<int>(code);
        outputs[static_cast<std::size_t>(row)] =
            static_cast<double>(code - zeroPointOut) * scaleOut;
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "acc:";
    for (std::int32_t value : accum) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "code:";
    for (int value : codes) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "value:";
    for (double value : outputs) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "clipped: " << clipped << '\\n';
    return 0;
}`,
      hint: "累加用 std::int32_t，输出前才把 acc 乘 step。step 先算成一个 double，避免每行重复做三次乘除；加 zero point 之后再 clamp，这样饱和计数才准确。",
      success:
        "你已经跑通了 int8 乘加、requant 与饱和的完整链路。真实推理还要把这些行拼成矩阵，并让内存布局为向量化服务。",
      tests: [
        {
          name: "单行点积与精确 requant",
          stdin: `4 2
1 2 3 4
-1 2 -3 4
5 -6 7 -8
0.5 0.25 0.125 -3
`,
          expected: `acc: -18 -70
code: -21 -73
value: -2.250000 -8.750000
clipped: 0
`,
        },
        {
          name: "两端饱和",
          stdin: `2 2
127 127
-128 -128
127 127
1.0 1.0 1.0 0
`,
          expected: `acc: 32258 -32512
code: 127 -128
value: 127.000000 -128.000000
clipped: 2
`,
        },
        {
          name: "零点偏置参与反量化",
          stdin: `3 1
10 20 30
5 -5 0
0.25 0.5 0.25 10
`,
          expected: `acc: -50
code: -15
value: -6.250000
clipped: 0
`,
        },
        {
          name: "综合：三行混合符号与非整数步长",
          stdin: `5 3
1 -2 3 -4 5
-5 4 -3 2 -1
7 0 -7 2 -2
10 -20 30 -40 50
0.03 0.05 0.1 -5
`,
          expected: `acc: 550 -350 -320
code: 3 -10 -10
value: 0.800000 -0.500000 -0.500000
clipped: 0
`,
        },
        {
          name: "综合：极值累加与两端饱和",
          stdin: `10 3
127 127 127 127 127 127 127 127 127 127
-128 -128 -128 -128 -128 -128 -128 -128 -128 -128
64 64 64 64 64 64 64 64 64 64
127 127 127 127 127 127 127 127 127 127
0.5 0.5 0.001 0
`,
          expected: `acc: 161290 -162560 81280
code: 127 -128 127
value: 0.127000 -0.128000 0.127000
clipped: 3
`,
        },
      ],
    },
  },
];
