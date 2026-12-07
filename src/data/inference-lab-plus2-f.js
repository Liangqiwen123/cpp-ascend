// Native Lab · 端侧推理扩建 F：GELU 近似 / 常量折叠 / 死代码消除
// 与 inference.js 共用同一套 schema：concepts 只使用 p / h / code / table / callout / list。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖外部库与文件系统。

export const INFERENCE_LAB_PLUS2_F_LESSONS = [
  {
    id: "gelu-approx",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P16 / 近似激活",
    title: "GELU 近似：把误差预算算清楚",
    subtitle: "erf、tanh 与 sigmoid 三条路线，差别不在公式，而在你敢把误差花在哪里。",
    difficulty: 3,
    minutes: 26,
    tags: ["GELU", "erf", "tanh", "sigmoid", "误差预算"],
    objectives: [
      "写出 erf、tanh 与 sigmoid 三种 GELU 实现并指出各自的误差来源",
      "用固定网格扫描最大绝对误差，把精度要求落到具体数值",
      "按可用指令、精度预算与可复现性选择实现路线",
    ],
    concepts: [
      {
        type: "p",
        text: "GELU 的定义是 GELU(x) = x·Φ(x)，Φ 是标准正态分布的累积分布函数。把 Φ 写成误差函数，得到精确式 0.5·x·(1 + erf(x/√2))。它与 ReLU 的差别集中在负半轴：ReLU 直接截断为 0，GELU 保留一小段负输出，并在 0 附近平滑过渡。Transformer 系列模型大量使用它，于是端侧推理绕不开一个问题：这一层到底用哪个式子实现。",
      },
      {
        type: "p",
        text: "精确式的麻烦在 erf。多数 libm 用分段多项式逼近它，分段边界上还有特殊值处理，指令数几十条，分支方向取决于输入落在哪个区间。更麻烦的是硬件：多数 NPU 的向量单元只提供 exp、tanh、rsqrt 这类基础超越函数，erf 往往退回标量库调用，一条车道一条车道地跑，把整个算子的吞吐拖下来。",
      },
      {
        type: "code",
        title: "同一个函数的三种写法",
        code: `double geluErf(double x) {
    return 0.5 * x * (1.0 + std::erf(x * kInvSqrt2));
}

double geluTanh(double x) {
    const double inner = kSqrt2OverPi * (x + 0.044715 * x * x * x);
    return 0.5 * x * (1.0 + std::tanh(inner));
}

double geluSigmoid(double x) {
    return x / (1.0 + std::exp(-1.702 * x));
}`,
      },
      {
        type: "table",
        headers: ["实现", "额外超越函数", "拟合系数", "[-6,6] 上的最大绝对误差"],
        rows: [
          ["erf", "erf", "无", "0（作为参考）"],
          ["tanh", "tanh", "0.044715", "约 4.7e-4"],
          ["sigmoid", "exp", "1.702", "约 2.03e-2"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "系数不是装饰品",
        text: "0.044715 与 1.702 都是从拟合里解出来的。把 tanh 的三次项系数改成 0.05，或者把 sigmoid 的 1.702 换成 1.0，误差会成倍放大，而且放大得不均匀：零点附近几乎看不出来，肩部已经偏了一大截。实现里要把它们写成具名常量并注明来源，别让后人以为是谁手滑。",
      },
      {
        type: "h",
        text: "误差要按区间量，不是按样本量",
      },
      {
        type: "p",
        text: "单点误差、最大绝对误差、相对误差、下游敏感度是四件事。端侧验收最常用的是定义域上的最大绝对误差：取 [-6,6]，按足够细的步长扫一遍，看最坏情况有多大。选这个区间是因为它覆盖了激活的绝大多数输入；两侧已经进入饱和区，输出被 x 的线性项主导，绝对误差不再继续增长，再往外扫意义不大。",
      },
      {
        type: "p",
        text: "样本点少的时候很容易得出「看起来很好」的结论。tanh 近似的误差曲线在 |x| 接近 2.7 的地方有一个宽阔的平顶，峰值约 4.7e-4；只测 -1、0、1 三个点，读数会小一个数量级。同理，步长 0.1 的粗网格可能整段跳过峰顶，测出来的最大值明显偏小，于是验收通过、线上偏差。",
      },
      {
        type: "code",
        title: "用固定网格量最坏情况",
        code: `double maxAbsError(double lo, double hi, double step) {
    const long long steps = std::llround((hi - lo) / step);
    double worst = 0.0;
    for (long long i = 0; i <= steps; ++i) {
        const double x = lo + step * static_cast<double>(i);
        const double diff = std::fabs(geluTanh(x) - geluErf(x));
        if (diff > worst) worst = diff;
    }
    return worst;
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "近似的误差会顺着残差流往下走",
        text: "单层 5e-4 看起来无害，但残差连接会把这个误差原样带到下一层，再叠加下一层自己的近似误差。24 层堆叠，按随机符号估计大约放大 √24 ≈ 5 倍，按最坏情况则是线性放大。量化的 scale 又是按激活分布校准的，近似误差会先挤占量化误差的预算，两层误差叠在一起时才发现总量超标。",
      },
      {
        type: "p",
        text: "从 FP16 的角度看，tanh 近似 4.7e-4 的误差与 FP16 在 1.0 附近的舍入间隔（约 4.9e-4）同量级。也就是说，在 FP16 推理链里追求比 tanh 更精确的 GELU 近似基本没有意义，舍入本身已经把这点精度吃掉了。反过来，如果整条链路是 FP32、又要做逐层数值回归，那么实现必须固定下来，连编译选项一起锁。另外要注意负数饱和区：x 取 -6 时精确值约为 -4.5e-9，按 6 位小数会打印成 -0.000000，这是舍入到零而不是符号错误，写预期输出时别把它当成 bug 改掉。",
      },
      {
        type: "p",
        text: "选择路线时可以按可用指令分档：CPU 上有向量化 erf 就直接用精确式，误差为零、代码最短、维护成本最低；NPU 提供向量 tanh 时用 tanh 近似，误差落在 FP16 分辨率以下；只有 exp 的低端 NPU 才退到 sigmoid 近似，代价是 2e-2 量级的误差，必须显式写进验收标准，并检查下游对这点偏差是否敏感。",
      },
      {
        type: "table",
        headers: ["部署环境", "可用指令", "推荐实现", "理由"],
        rows: [
          ["服务器 CPU（FP32）", "向量 erf 或高精度 libm", "精确 erf", "误差为零，代码路径最短"],
          ["移动 CPU / GPU（FP16）", "tanh、exp", "tanh 近似", "误差低于 FP16 的分辨率"],
          ["低端 NPU", "只有 exp", "sigmoid 近似", "指令最少，需接受 2e-2 误差"],
          ["数值回归与对拍", "任意", "固定一种并锁版本", "跨版本结果必须可复现"],
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "0.044715 是从哪来的" },
      {
        type: "p",
        text: "tanh 近似把 Φ(x) 写成 0.5·(1 + tanh(a·(x + b·x³)))，其中 a = √(2/π) 让零点附近的斜率与正态分布对齐，b 则在最小二乘或最大误差准则下解出来，典型值就是 0.044715。三次项的作用是补偿 erf 在 |x| ≈ 2 附近的肩部曲率：只用线性项时，零点附近拟合得很好，肩部却会留下 1e-3 量级的偏差；加上三次项后，肩部被压平，代价是饱和区略微过冲。这也解释了为什么系数一改误差就不均匀地变大：它本来就是为肩部服务的。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "别在运行时切换实现",
        text: "同一个模型的两个版本，一个用 erf、一个用 tanh，逐层输出会出现系统性偏移。A/B 实验里两组的数值分布因此不同，线上指标的变化到底来自模型还是来自激活函数，就说不清了。把实现选择做成构建期常量，在模型元数据里记下用的是哪一种近似，版本对比时才有一致的基线。",
      },
    ],
    exercise: {
      title: "三种 GELU 与误差预算",
      brief:
        "读入若干样本点，分别用 erf、tanh、sigmoid 三种方式计算 GELU，逐点输出结果与 tanh 相对 erf 的绝对误差，再在给定区间上扫描两种近似的最大绝对误差。",
      requirements: [
        "第一行是样本数 n，第二行是 n 个 double；随后一行是 lo、hi、step",
        "实现 geluErf、geluTanh、geluSigmoid，其中 sigmoid 近似的系数取 1.702，tanh 近似取 √(2/π) 与 0.044715",
        "每个样本输出一行：x=、erf=、tanh=、sig=、err=，字段之间一个空格，err 为 |tanh - erf|",
        "扫描点数取 round((hi - lo) / step) + 1，含两端，第 i 个点为 lo + i·step",
        "最后输出 max_err_tanh 与 max_err_sig 两行；所有数值统一固定 6 位小数",
      ],
      starter: `#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

namespace {

constexpr double kInvSqrt2 = 0.70710678118654752440;
constexpr double kSqrt2OverPi = 0.79788456080286535588;
constexpr double kCubic = 0.044715;
constexpr double kSigmoidScale = 1.702;

double geluErf(double x) {
    // TODO
    return 0.0;
}

double geluTanh(double x) {
    // TODO
    return 0.0;
}

double geluSigmoid(double x) {
    // TODO
    return 0.0;
}

double maxAbsError(double lo, double hi, double step, bool useTanh) {
    // TODO
    return 0.0;
}

}  // namespace

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<double> samples(static_cast<std::size_t>(n));
    for (double& value : samples) {
        if (!(std::cin >> value)) return 0;
    }
    double lo = 0.0;
    double hi = 0.0;
    double step = 0.0;
    if (!(std::cin >> lo >> hi >> step) || step <= 0.0) return 0;

    std::cout << std::fixed << std::setprecision(6);
    for (const double x : samples) {
        // TODO
        std::cout << "x=" << x << '\\n';
    }
    std::cout << "max_err_tanh: " << maxAbsError(lo, hi, step, true) << '\\n';
    std::cout << "max_err_sig: " << maxAbsError(lo, hi, step, false) << '\\n';
    return 0;
}`,
      solution: `#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

namespace {

constexpr double kInvSqrt2 = 0.70710678118654752440;
constexpr double kSqrt2OverPi = 0.79788456080286535588;
constexpr double kCubic = 0.044715;
constexpr double kSigmoidScale = 1.702;

double geluErf(double x) {
    return 0.5 * x * (1.0 + std::erf(x * kInvSqrt2));
}

double geluTanh(double x) {
    const double inner = kSqrt2OverPi * (x + kCubic * x * x * x);
    return 0.5 * x * (1.0 + std::tanh(inner));
}

double geluSigmoid(double x) {
    return x / (1.0 + std::exp(-kSigmoidScale * x));
}

double maxAbsError(double lo, double hi, double step, bool useTanh) {
    const long long steps = std::llround((hi - lo) / step);
    double worst = 0.0;
    for (long long i = 0; i <= steps; ++i) {
        const double x = lo + step * static_cast<double>(i);
        const double reference = geluErf(x);
        const double approx = useTanh ? geluTanh(x) : geluSigmoid(x);
        const double diff = std::fabs(approx - reference);
        if (diff > worst) worst = diff;
    }
    return worst;
}

}  // namespace

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<double> samples(static_cast<std::size_t>(n));
    for (double& value : samples) {
        if (!(std::cin >> value)) return 0;
    }
    double lo = 0.0;
    double hi = 0.0;
    double step = 0.0;
    if (!(std::cin >> lo >> hi >> step) || step <= 0.0) return 0;

    std::cout << std::fixed << std::setprecision(6);
    for (const double x : samples) {
        const double exact = geluErf(x);
        const double tanhApprox = geluTanh(x);
        const double sigmoidApprox = geluSigmoid(x);
        std::cout << "x=" << x
                  << " erf=" << exact
                  << " tanh=" << tanhApprox
                  << " sig=" << sigmoidApprox
                  << " err=" << std::fabs(tanhApprox - exact) << '\\n';
    }
    std::cout << "max_err_tanh: " << maxAbsError(lo, hi, step, true) << '\\n';
    std::cout << "max_err_sig: " << maxAbsError(lo, hi, step, false) << '\\n';
    return 0;
}`,
      hint: "tanh 近似的内层是 √(2/π)·(x + 0.044715·x³)，外层再套 0.5·x·(1 + tanh(...))；sigmoid 近似直接用 x / (1 + exp(-1.702·x))。扫描时用 llround 把 (hi - lo) / step 取整得到步数，再对 i = 0..steps 逐点求 |近似 - 参考| 的最大值。",
      success:
        "你能把「这个近似够不够准」从感觉变成一行可复现的数字了。下一步，把同样的量化思维用到计算图上：哪些节点根本不必等到运行期。",
      tests: [
        {
          name: "零点与对称点",
          stdin: `3
-1 0 1
-3 3 0.005
`,
          expected: "x=-1.000000 erf=-0.158655 tanh=-0.158808 sig=-0.154204 err=0.000153\nx=0.000000 erf=0.000000 tanh=0.000000 sig=0.000000 err=0.000000\nx=1.000000 erf=0.841345 tanh=0.841192 sig=0.845796 err=0.000153\nmax_err_tanh: 0.000473\nmax_err_sig: 0.020335\n",
        },
        {
          name: "负半轴饱和",
          stdin: `4
-6 -3 -0.5 2
-6 6 0.001
`,
          expected: "x=-6.000000 erf=-0.000000 tanh=-0.000000 sig=-0.000220 err=0.000000\nx=-3.000000 erf=-0.004050 tanh=-0.003637 sig=-0.018071 err=0.000412\nx=-0.500000 erf=-0.154269 tanh=-0.154286 sig=-0.149612 err=0.000017\nx=2.000000 erf=1.954500 tanh=1.954598 sig=1.935659 err=0.000098\nmax_err_tanh: 0.000473\nmax_err_sig: 0.020335\n",
        },
        {
          name: "小步长细扫",
          stdin: `2
0.5 1.5
-2 2 0.0005
`,
          expected: "x=0.500000 erf=0.345731 tanh=0.345714 sig=0.350388 err=0.000017\nx=1.500000 erf=1.399789 tanh=1.399572 sig=1.391662 err=0.000218\nmax_err_tanh: 0.000234\nmax_err_sig: 0.018841\n",
        },
        {
          name: "综合：混合输入与全区间扫描",
          stdin: `5
-4 -2 -1.25 0.75 3.5
-6 6 0.001
`,
          expected: "x=-4.000000 erf=-0.000127 tanh=-0.000070 sig=-0.004415 err=0.000056\nx=-2.000000 erf=-0.045500 tanh=-0.045402 sig=-0.064341 err=0.000098\nx=-1.250000 erf=-0.132062 tanh=-0.132286 sig=-0.133066 err=0.000224\nx=0.750000 erf=0.580029 tanh=0.579961 sig=0.586390 err=0.000069\nx=3.500000 erf=3.499186 tanh=3.499384 sig=3.490967 err=0.000198\nmax_err_tanh: 0.000473\nmax_err_sig: 0.020335\n",
        },
        {
          name: "综合：窄区间与零点误差",
          stdin: `4
-1 -0.25 0.25 1
0 4 0.0025
`,
          expected: "x=-1.000000 erf=-0.158655 tanh=-0.158808 sig=-0.154204 err=0.000153\nx=-0.250000 erf=-0.100323 tanh=-0.100325 sig=-0.098800 err=0.000001\nx=0.250000 erf=0.149677 tanh=0.149675 sig=0.151200 err=0.000001\nx=1.000000 erf=0.841345 tanh=0.841192 sig=0.845796 err=0.000153\nmax_err_tanh: 0.000473\nmax_err_sig: 0.020335\n",
        },
      ],
    },
    quiz: [
      {
        q: "在 [-6,6] 上以 0.001 为步长扫描，tanh 近似的最大绝对误差大约是多少？",
        options: ["1e-6 量级", "5e-4 量级", "2e-2 量级", "1e-1 量级"],
        answer: 1,
        explanation:
          "tanh 近似（0.044715）的最大绝对误差约 4.7e-4，出现在 |x| 接近 2.7 的肩部；1e-6 量级是 FP32 舍入，2e-2 量级对应 sigmoid 近似。",
      },
      {
        q: "sigmoid 近似（系数 1.702）相比 tanh 近似，主要代价是什么？",
        options: [
          "需要更多的超越函数调用，指令数反而更多",
          "最大绝对误差大两个数量级，必须显式纳入验收标准",
          "只在负半轴有效，正半轴会发散",
          "无法在 FP16 下计算",
        ],
        answer: 1,
        explanation:
          "sigmoid 近似只用到 exp，指令数更少，但最大绝对误差约 2e-2，约为 tanh 近似的四十倍，因此必须把它写进精度预算，并确认下游对这种量级的偏差不敏感。",
      },
    ],
    interview: [
      {
        q: "为什么端侧常用 tanh 近似而不是精确 erf？",
        a: "精确 erf 在多数 libm 里是分段多项式加特殊值处理，指令多、分支多，向量化程度取决于输入分布；而多数 NPU 的向量单元只提供 exp、tanh 这类基础超越函数，erf 会退回标量实现。tanh 近似把误差控制在 4.7e-4，已经低于 FP16 在 1.0 附近的舍入间隔（约 4.9e-4），因此在 FP16 推理里不会成为新的误差来源，同时指令数少一个量级，便于融合进前一层的 epilogue。",
      },
      {
        q: "如果产品要求 GELU 的输出与训练框架逐 bit 一致，你会怎么做？",
        a: "先把「逐 bit」翻译成可验证的条件：同一套输入、同一精度、同一舍入模式、同一累加顺序。做法是固定实现（通常直接用精确 erf 或与训练侧相同的近似公式），固定编译选项（禁止 fast-math、禁止把乘加重排成 FMA），在模型元数据里记录实现版本，再用一批边界输入做逐 bit 回归。若框架侧已经是 FP16 且用了向量化 tanh，那么端侧必须复刻同一个式子和同一套近似指令，否则只能退而求其次，用绝对误差容差比较并说明原因。",
      },
    ],
  },
  {
    id: "graph-constant-fold",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P17 / 常量折叠",
    title: "常量折叠：把能提前算的都算完",
    subtitle: "图构建期多做一次乘法，运行期就少一次访存；难的是判定哪些节点真的可以提前算。",
    difficulty: 3,
    minutes: 28,
    tags: ["constant folding", "constant propagation", "graph rewrite", "IR"],
    objectives: [
      "用常量传播判定哪些节点可以在图构建期求值",
      "把折叠结果回写成字面量，并正确统计折叠与保留的节点",
      "说清常量折叠在精度、副作用与可复现性上的边界",
    ],
    concepts: [
      {
        type: "p",
        text: "常量折叠是在编译期或图构建期，把输入全为常量的子图算成一个字面量，运行期直接读结果。它是常量传播的落地产物：传播负责标记「这个值是常量」，折叠负责「把它算出来并替换掉」。两者通常写在同一个 pass 里，先传播再替换，因为只有知道谁变成了常量，才知道下一次谁还能折。",
      },
      {
        type: "p",
        text: "判定条件有两条，缺一不可：算子必须是纯函数，也就是同样的输入永远给出同样的输出、没有可观察的副作用；并且它的所有输入都已经是常量。图必须按拓扑序处理，否则一个节点在轮到自己时才刚被判定为常量，它的消费者已经错过了这一轮。单趟拓扑序遍历就能把这些关系处理干净，前提是遍历顺序真的满足拓扑约束。",
      },
      {
        type: "code",
        title: "单趟常量传播",
        code: `std::vector<char> known(n, 0);
std::vector<double> value(n, 0.0);

for (int i = 0; i < n; ++i) {
    const Node& node = nodes[i];
    if (node.op == Op::Const) {
        known[i] = 1;
        value[i] = node.value;
        continue;
    }
    if (node.op == Op::Input) continue;
    if (!known[node.a]) continue;
    if (isBinary(node.op) && !known[node.b]) continue;
    known[i] = 1;
    value[i] = isBinary(node.op)
        ? applyBinary(node.op, value[node.a], value[node.b])
        : applyUnary(node.op, value[node.a]);
}`,
      },
      {
        type: "table",
        headers: ["算子", "可折叠", "原因"],
        rows: [
          ["add、mul、relu、neg", "是（输入全常量时）", "纯函数，无状态，结果只依赖输入"],
          ["reshape", "是（形状静态时）", "只改元数据，不改数值"],
          ["cast", "视目标精度", "折叠结果必须与运行期同精度"],
          ["随机数、dropout", "否", "有随机性，两次执行结果不同"],
          ["读文件、打日志、上报", "否", "有可观察副作用"],
          ["采集时间、设备信息", "否", "结果依赖运行时刻与设备"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "浮点折叠会改变舍入",
        text: "折叠期用 double 把 a*b+c 算完，运行期却可能在 FP16 或带 FMA 的路径上算，结果最后几位不同。开启 fast-math 之后，编译器还可能按代数恒等式重写、把 NaN 与 Inf 的行为改掉，折叠出来的常量与运行期结果就差得更远。折叠实现必须和运行期用同一套精度、同一套舍入规则，否则它优化掉的不只是指令，还有你的一致性测试。",
      },
      {
        type: "p",
        text: "折叠之后必须重写图：消费者的操作数引用要换成字面量，被折叠的节点要从执行序列里删除，节点计数与中间张量随之下降。重写只需保证两件事：执行顺序仍满足拓扑约束，以及被替换的位置精度一致。节点编号可以保留原样，方便调试时对照原图，很多框架的做法是留一个映射表而不是重新编号。",
      },
      {
        type: "code",
        title: "把消费者的引用换成字面量",
        code: `for (int i = 0; i < n; ++i) {
    if (!known[i]) continue;
    for (int j = 0; j < n; ++j) {
        if (nodes[j].a == i) nodes[j].a = kLiteral;
        if (nodes[j].b == i) nodes[j].b = kLiteral;
    }
    nodes[i].op = Op::Const;
    nodes[i].value = value[i];
}`,
      },
      {
        type: "h",
        text: "折叠到底能省多少",
      },
      {
        type: "p",
        text: "收益有两个来源：省掉节点本身的执行，以及省掉它产生的中间张量。固定 scale 的归一化、写死在模型里的位置编码、常量权重的逐元素缩放，这些子图折掉以后，运行期既不用读常量表也不用写中间结果。但收益上限就是这些常量子图的规模，热路径上的动态计算一分也省不掉。把常量折叠当成性能优化的主力，通常是因为没找到真正的瓶颈。",
      },
      {
        type: "p",
        text: "有些情况宁可别折。依赖动态 shape 的 reshape 折不了；依赖运行设备的算子折了就是写死设备；含状态的随机数折了会让每次推理变成同一条样本；整型表达式的溢出在折叠期是未定义行为，运行期却可能按目标硬件的饱和语义执行，折出来的值会和端上对不上。还有就是会改变可复现性的 fast-math 场景，折与不折必须由构建配置统一决定。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "顺序：先折叠，再量化，最后融合",
        text: "先折常量权重，再做量化标定，最后做 layout 变换与算子融合。反过来的话，量化 scale 还没定就折叠会算错；融合之后常量被藏进融合算子的属性里，单独一个折叠 pass 就看不见它们了。很多框架把折叠放在图加载后的第一轮，就是为了让它看到最原始的常量结构。",
      },
      {
        type: "p",
        text: "工程实现里，折叠几乎总是写成不动点循环：折一遍可能让新的节点变成常量，也可能让某些节点变成死代码，于是折叠与死代码消除交替执行，直到图不再变化。ONNX Runtime 的 ConstantFolding、TVM 的 FoldConstant、MLIR canonicalizer 都在做这件事，区别只在常量的表示形式和 pass 的调度粒度。",
      },
    ],
    deepDive: [
      { type: "h", text: "折叠是编译期与运行期的一次对账" },
      {
        type: "p",
        text: "折叠把一件本来在运行期做的事挪到了构建期，于是构建期的环境必须能代表运行期：同样的精度、同样的舍入、同样的溢出语义。如果模型导出时用 FP32 折叠，端上却按 FP16 执行，那么折叠出来的常量在端上看就是另一个数；如果折叠期用的是宿主机 libm，而设备上是另一套数学库，超越函数的结果也会有末位差异。所以成熟的实现会在折叠时记录精度标签，遇到精度不匹配的节点宁可放弃折叠，也不写下一个会在端上失真的常量。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "别把 NaN 与 Inf 一起折进去",
        text: "折叠结果是 NaN 或 Inf 时，直接写进常量表会让下游的数值检查看不出来：本来运行期会触发一次断言或告警，折叠之后这段代码根本不执行了。正确的做法是在折叠时检测非有限值，保留节点或直接报错，把问题暴露在构建期，而不是让它在端上以一个安静的 NaN 张量继续传播。",
      },
    ],
    exercise: {
      title: "常量折叠与图重写",
      brief:
        "读入一张按编号拓扑排列的计算图，用常量传播判定每个节点是否能提前求值，输出折叠了多少节点、还剩多少动态节点，以及重写后的节点列表与输出节点的取值。",
      requirements: [
        "第一行是节点数 n；随后 n 行，每行以 const、input、add、mul、neg、relu 之一开头，const 后接一个 double，add 与 mul 后接两个操作数编号，neg 与 relu 后接一个",
        "操作数编号严格小于当前节点编号，因此按编号升序遍历即为拓扑序",
        "最后一行是 out 与输出节点编号，节点编号从 0 开始",
        "折叠条件：算子为纯算子且所有输入都是常量；input 节点永远不是常量",
        "输出 folded 与 dynamic 两行，再按编号升序输出每个未被折叠的节点",
        "折叠不负责删除：未被折叠、但已经没有任何消费者的节点同样要出现在列表里，删除是死代码消除的职责",
        "节点行格式为 n编号 算子 操作数...；操作数为常量时写成 c:数值，否则写成 n编号，常量的数值固定 3 位小数",
        "最后输出 out: 一行：输出节点是常量时写 c:数值，否则写 n编号",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

namespace {

enum class Op { Const, Input, Add, Mul, Neg, Relu };

struct Node {
    Op op = Op::Input;
    double value = 0.0;
    int a = -1;
    int b = -1;
};

}  // namespace

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<Node> nodes(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        // TODO: 读入算子与操作数
    }

    std::string outTag;
    int outId = -1;
    if (!(std::cin >> outTag >> outId)) return 0;
    if (outId < 0 || outId >= n) return 0;

    // TODO: 常量传播、统计、重写输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

namespace {

enum class Op { Const, Input, Add, Mul, Neg, Relu };

struct Node {
    Op op = Op::Input;
    double value = 0.0;
    int a = -1;
    int b = -1;
};

bool isBinary(Op op) { return op == Op::Add || op == Op::Mul; }
bool isUnary(Op op) { return op == Op::Neg || op == Op::Relu; }

const char* opName(Op op) {
    switch (op) {
        case Op::Const: return "const";
        case Op::Input: return "input";
        case Op::Add: return "add";
        case Op::Mul: return "mul";
        case Op::Neg: return "neg";
        case Op::Relu: return "relu";
    }
    return "unknown";
}

double applyBinary(Op op, double lhs, double rhs) {
    return op == Op::Add ? lhs + rhs : lhs * rhs;
}

double applyUnary(Op op, double v) {
    if (op == Op::Neg) return -v;
    return v > 0.0 ? v : 0.0;
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<Node> nodes(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        std::string name;
        if (!(std::cin >> name)) return 0;
        Node& node = nodes[static_cast<std::size_t>(i)];
        if (name == "const") {
            node.op = Op::Const;
            std::cin >> node.value;
        } else if (name == "input") {
            node.op = Op::Input;
        } else if (name == "add") {
            node.op = Op::Add;
            std::cin >> node.a >> node.b;
        } else if (name == "mul") {
            node.op = Op::Mul;
            std::cin >> node.a >> node.b;
        } else if (name == "neg") {
            node.op = Op::Neg;
            std::cin >> node.a;
        } else if (name == "relu") {
            node.op = Op::Relu;
            std::cin >> node.a;
        } else {
            return 0;
        }
    }

    std::string outTag;
    int outId = -1;
    if (!(std::cin >> outTag >> outId)) return 0;
    if (outId < 0 || outId >= n) return 0;

    std::vector<char> known(static_cast<std::size_t>(n), 0);
    std::vector<double> value(static_cast<std::size_t>(n), 0.0);

    for (int i = 0; i < n; ++i) {
        const Node& node = nodes[static_cast<std::size_t>(i)];
        if (node.op == Op::Const) {
            known[i] = 1;
            value[i] = node.value;
            continue;
        }
        if (node.op == Op::Input) continue;
        if (!known[node.a]) continue;
        if (isBinary(node.op) && !known[node.b]) continue;
        known[i] = 1;
        value[i] = isBinary(node.op)
            ? applyBinary(node.op, value[node.a], value[node.b])
            : applyUnary(node.op, value[node.a]);
    }

    int folded = 0;
    int dynamic = 0;
    for (int i = 0; i < n; ++i) {
        if (known[i]) {
            if (nodes[i].op != Op::Const) ++folded;
        } else {
            ++dynamic;
        }
    }

    std::cout << "folded: " << folded << '\\n';
    std::cout << "dynamic: " << dynamic << '\\n';
    std::cout << std::fixed << std::setprecision(3);

    const auto emitOperand = [&](int id) {
        if (id < 0) return;
        if (known[id]) {
            std::cout << " c:" << value[id];
        } else {
            std::cout << " n" << id;
        }
    };

    for (int i = 0; i < n; ++i) {
        if (known[i]) continue;
        const Node& node = nodes[static_cast<std::size_t>(i)];
        std::cout << 'n' << i << ' ' << opName(node.op);
        if (isBinary(node.op)) {
            emitOperand(node.a);
            emitOperand(node.b);
        } else if (isUnary(node.op)) {
            emitOperand(node.a);
        }
        std::cout << '\\n';
    }

    std::cout << "out: ";
    if (known[outId]) {
        std::cout << "c:" << value[outId];
    } else {
        std::cout << 'n' << outId;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "按编号从小到大扫一遍就够：const 直接是常量，input 永远不是，其余节点在操作数全为常量时求值并标记。统计时注意 const 节点不算 folded，它们本来就是字面量。输出阶段只遍历未标记的节点，操作数若为常量就打印 c: 加 3 位小数，否则打印 n 加编号。",
      success:
        "你现在能算出哪些子图根本不必等到运行期，也能说清折叠在精度上的边界。下一步，把那些折叠之后没人再需要的节点真正删掉。",
      tests: [
        {
          name: "整图折叠",
          stdin: `5
const 2.5
const 3
add 0 1
relu 2
const 1
out 3
`,
          expected: "folded: 2\ndynamic: 0\nout: c:5.500\n",
        },
        {
          name: "部分折叠并回写字面量",
          stdin: `7
input
const 2
const 3.5
mul 1 2
add 0 3
relu 4
const 0.25
out 5
`,
          expected: "folded: 1\ndynamic: 3\nn0 input\nn4 add n0 c:7.000\nn5 relu n4\nout: n5\n",
        },
        {
          name: "未使用的常量不影响折叠",
          stdin: `8
const 10
const 4
mul 0 1
const 2
input
add 2 4
mul 3 4
relu 5
out 7
`,
          expected: "folded: 1\ndynamic: 4\nn4 input\nn5 add c:40.000 n4\nn6 mul c:2.000 n4\nn7 relu n5\nout: n7\n",
        },
        {
          name: "综合：常量输出与动态分支共存",
          stdin: `8
const 1.25
const 4
mul 0 1
input
const 0.5
add 3 4
mul 2 5
relu 6
out 2
`,
          expected: "folded: 1\ndynamic: 4\nn3 input\nn5 add n3 c:0.500\nn6 mul c:5.000 n5\nn7 relu n6\nout: c:5.000\n",
        },
        {
          name: "综合：多级折叠与负值字面量",
          stdin: `10
const 2
const 3
add 0 1
const 1.5
mul 2 3
neg 4
input
const 0.5
add 6 7
mul 5 8
out 9
`,
          expected: "folded: 3\ndynamic: 3\nn6 input\nn8 add n6 c:0.500\nn9 mul c:-7.500 n8\nout: n9\n",
        },
      ],
    },
    quiz: [
      {
        q: "下面哪种节点不能做常量折叠？",
        options: [
          "输入全为常量的 add",
          "输入全为常量的 relu",
          "读取系统时间生成的时间戳节点",
          "输入全为常量的 mul",
        ],
        answer: 2,
        explanation:
          "常量折叠要求算子是纯函数且输入全为常量。读取系统时间的结果依赖运行时刻，折叠会把构建时的时间写死进模型，属于典型的有副作用节点。",
      },
      {
        q: "折叠一个节点之后，为什么还必须重写它的消费者？",
        options: [
          "消费者的执行顺序会被打乱",
          "消费者仍引用被删除的节点，必须替换成字面量",
          "不重写就无法统计节点数量",
          "重写可以让浮点结果更精确",
        ],
        answer: 1,
        explanation:
          "被折叠的节点从执行序列里消失了，但它的消费者仍然记录着指向它的操作数编号。必须把引用替换成折叠出的常量，否则图里会出现悬空引用，或者消费者继续等待一个永远不会执行的节点。",
      },
    ],
    interview: [
      {
        q: "常量折叠的判定条件是什么？为什么要求按拓扑序处理？",
        a: "判定条件有两条：算子是纯函数、没有可观察副作用；并且它的所有输入都已经确定是常量。要求拓扑序是因为常量性会沿着边传播：一个节点只有在它的全部输入都被标记为常量之后才可能变成常量。如果处理顺序混乱，某个节点可能在它变成常量之前就被消费者检查过，于是这一轮漏折；要么多跑几轮，要么先保证拓扑序。工程上通常两者都做：单趟拓扑序遍历求常量，再以外层不动点循环兜住其它 pass 引入的新常量。",
      },
      {
        q: "常量折叠与量化、算子融合的先后顺序怎么定？",
        a: "一般顺序是先折叠、再量化、最后融合。折叠放在最前面，是因为它需要看到最原始的常量结构，比如写死在模型里的权重与 scale；量化需要常量参与标定，如果常量还没折进图里，标定会漏掉这些子图；融合放在后面，是因为融合会把多个节点合成一个算子，并把常量藏进算子属性，融合之后折叠 pass 就看不见它们了。反过来排的代价是：量化参数还没确定就折叠会算错，融合之后再折叠会漏掉大量机会。无论顺序如何，都要让这些 pass 迭代到不动点，因为折叠会产生死代码，融合又会制造新的常量。",
      },
    ],
  },
  {
    id: "graph-dead-code",
    trackId: "inference",
    module: "数值与计算图",
    chapter: "P18 / 死代码消除",
    title: "死代码消除：只保留能到输出的节点",
    subtitle: "反向可达性决定去留，副作用决定例外；删得干净，才谈得上省内存和启动时间。",
    difficulty: 3,
    minutes: 26,
    tags: ["DCE", "reachability", "side effect", "拓扑序"],
    objectives: [
      "从输出与副作用节点反向标记可达集合",
      "正确区分可删节点与必须保留的副作用节点",
      "输出保留集合、删除集合与一个合法的拓扑执行序",
    ],
    concepts: [
      {
        type: "p",
        text: "死代码消除（DCE）删的是「没有任何输出依赖、删掉也不会被任何人察觉」的节点。注意这不是「没被引用就删」：一个节点可能没有任何消费者，却因为要打日志、要写回外部缓冲而必须执行；也可能被别的节点引用着，但那条链整体都到不了输出。判定必须同时看依赖关系和副作用。",
      },
      {
        type: "p",
        text: "做法是从输出节点出发，沿输入边反向走，标记所有能到达的节点。正向做不行：从输入出发沿输出边走，标记到的是整张图，恰恰什么也删不掉。可达性问题的方向由「谁需要谁」决定，而 DCE 关心的是「输出需要谁」，所以必须反向。这一步是图优化里最常用的视角之一，常量折叠里的常量传播、内存规划里的活跃区间，都需要先在图上建立类似的依赖视图。",
      },
      {
        type: "code",
        title: "显式栈的反向标记",
        code: `std::vector<char> keep(n, 0);
std::vector<int> stack(outs.begin(), outs.end());
for (int i = 0; i < n; ++i) {
    if (hasSideEffect(nodes[i].op)) stack.push_back(i);
}

while (!stack.empty()) {
    const int id = stack.back();
    stack.pop_back();
    if (keep[id]) continue;
    keep[id] = 1;
    if (nodes[id].a >= 0) stack.push_back(nodes[id].a);
    if (nodes[id].b >= 0) stack.push_back(nodes[id].b);
}`,
      },
      {
        type: "table",
        headers: ["算子", "有副作用", "DCE 行为"],
        rows: [
          ["add、mul、relu", "否", "不在输出依赖里就删除"],
          ["const", "否", "没有消费者就删除"],
          ["print、log", "是", "永远保留，并保留它的整条依赖链"],
          ["store（写外部缓冲）", "是", "永远保留"],
          ["随机数", "视语义", "通常按副作用处理，避免改变分布"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "删掉看起来没用的分支，是线上事故的常见来源",
        text: "统计上报、日志采样、调试打印，在数据流上都是「没有消费者」的节点。如果副作用表漏标了其中任何一个，DCE 会把它们连同依赖链一起删掉：模型输出完全正常，指标却突然归零，排查方向很容易被带偏。副作用必须由算子签名显式声明，靠命名或注释去猜迟早出事。",
      },
      {
        type: "p",
        text: "删除之后仍然要保证执行顺序合法。如果原始编号已经是拓扑序（每个操作数的编号都小于节点编号），那么把保留集合按编号升序输出就是一个合法的拓扑序。真实图里的节点编号与依赖方向没有这种巧合，必须用 Kahn 算法或 DFS 后序求出拓扑序，并且要检测环：成环的图不是合法计算图，应当在加载阶段就报错，而不是让 DCE 陷在标记循环里。",
      },
      {
        type: "code",
        title: "用迭代代替递归",
        code: `// 深图上递归 DFS 会把调用栈打穿，改成显式栈
std::vector<int> stack;
stack.reserve(static_cast<std::size_t>(n));
for (const int id : outs) stack.push_back(id);

while (!stack.empty()) {
    const int id = stack.back();
    stack.pop_back();
    if (keep[id]) continue;
    keep[id] = 1;
    for (const int input : inputsOf(nodes[id])) {
        stack.push_back(input);
    }
}`,
      },
      {
        type: "h",
        text: "DCE 不是一个人在工作",
      },
      {
        type: "p",
        text: "常量折叠会制造新的死代码：一个节点被折成常量后，它原来依赖的那条链可能整个失去意义。算子融合也会制造死代码：多个节点被合进一个融合算子，原来的中间节点不再被执行。所以 DCE 通常紧跟在这两个 pass 之后，而且它们要一起迭代到不动点，直到图不再变小。只跑一遍就收工，往往会留下上一轮 pass 的残骸。",
      },
      {
        type: "p",
        text: "内存收益是 DCE 最直接的回报。推理引擎按执行序为每个中间张量分配偏移，删掉的节点不再需要张量，峰值占用随之下降，省出来的空间可以换更大的 batch 或更长的序列。启动时间也会变短，因为要初始化的算子与常量表都少了。相比常量折叠省下的那点计算，DCE 省下的是实实在在的地址空间。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "留一个调试开关",
        text: "提供保留全部节点的 debug 模式，用于逐节点对齐训练框架的输出。关键不在于有没有这个开关，而在于两种模式必须共享同一份副作用表与同一套可达性判定；如果 debug 模式另写一套逻辑，它验证的就不是线上跑的那张图了。",
      },
      {
        type: "table",
        headers: ["pass 顺序", "结果", "注意点"],
        rows: [
          ["折叠 → DCE", "折叠产生的死节点被清掉", "折叠可能因新常量再跑一遍"],
          ["DCE → 折叠", "先缩小图再折叠，范围更小", "折叠后仍要补一遍 DCE"],
          ["融合 → DCE → 折叠", "常见的三段组合", "每一步都可能制造新的死代码"],
        ],
      },
      {
        type: "p",
        text: "成熟实现里，DCE 是一个独立 pass，输入是「输出集合 + 副作用算子白名单」，输出是保留集合。ONNX Runtime 的 graph transformer、TVM 的 DeadCodeElimination、MLIR canonicalizer 都在做同一件事，差别只在副作用如何声明、以及是否顺带清理常量表与调试元数据。",
      },
    ],
    deepDive: [
      { type: "h", text: "可达性与活跃性是两种问题" },
      {
        type: "p",
        text: "DCE 用的是可达性：从输出反向走，得到「被需要」的节点集合。内存规划用的是活跃性：一个张量从第一次写入到最后一次读取之间的区间才是它占着内存的时间，两个张量的活跃区间不重叠就可以共用同一块地址。二者经常被混为一谈，但结论不同：一个节点可能可达（必须执行），它的张量却可以和一个早已死掉的张量复用同一块内存。把可达性当成活跃性，会保守地多占内存；把活跃性当成可达性，则会算出错误的释放点。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "共享节点不要删错",
        text: "同一个节点被多个输出共享时，只要有一个输出需要它，它就必须保留。实现上不要用引用计数去近似可达性：引用计数只统计还有几个消费者，而 DCE 需要的是「这些消费者里有没有一个最终能到输出或副作用」。分层处理，先做可达性标记，再统一删除，比在遍历里边走边删安全得多。",
      },
    ],
    exercise: {
      title: "死代码消除与副作用",
      brief:
        "读入一张按编号拓扑排列的计算图与一组输出节点，从输出与所有带副作用的节点反向标记可达集合，输出保留数量、被删除的节点编号，以及保留下来的执行顺序。",
      requirements: [
        "第一行是节点数 n；随后 n 行，每行以 const、input、add、mul、relu、print 之一开头，const 后接一个 double，add 与 mul 后接两个操作数编号，relu 与 print 后接一个",
        "操作数编号严格小于当前节点编号，所以按编号升序输出即为一个合法的拓扑序",
        "最后一行以 k 开头，后接 k 个输出节点编号，编号从 0 开始",
        "print 是副作用节点，无论是否可达都必须保留，并且它的整条依赖链都要保留",
        "输出 kept、removed、order 三行；删除集合为空时 removed 写 none，order 为保留节点按编号升序排列",
        "kept 与 removed 的计数都包含 const 与 input 节点",
      ],
      starter: `#include <algorithm>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

namespace {

enum class Op { Const, Input, Add, Mul, Neg, Relu, Print };

struct Node {
    Op op = Op::Input;
    double value = 0.0;
    int a = -1;
    int b = -1;
};

}  // namespace

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<Node> nodes(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        // TODO: 读入算子与操作数
    }

    int k = 0;
    if (!(std::cin >> k) || k < 0) return 0;
    std::vector<int> outs(static_cast<std::size_t>(k));
    for (int& id : outs) {
        if (!(std::cin >> id)) return 0;
    }

    // TODO: 反向标记、输出 kept / removed / order
    return 0;
}`,
      solution: `#include <algorithm>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

namespace {

enum class Op { Const, Input, Add, Mul, Neg, Relu, Print };

struct Node {
    Op op = Op::Input;
    double value = 0.0;
    int a = -1;
    int b = -1;
};

bool hasSideEffect(Op op) { return op == Op::Print; }

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<Node> nodes(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        std::string name;
        if (!(std::cin >> name)) return 0;
        Node& node = nodes[static_cast<std::size_t>(i)];
        if (name == "const") {
            node.op = Op::Const;
            std::cin >> node.value;
        } else if (name == "input") {
            node.op = Op::Input;
        } else if (name == "add") {
            node.op = Op::Add;
            std::cin >> node.a >> node.b;
        } else if (name == "mul") {
            node.op = Op::Mul;
            std::cin >> node.a >> node.b;
        } else if (name == "relu") {
            node.op = Op::Relu;
            std::cin >> node.a;
        } else if (name == "neg") {
            node.op = Op::Neg;
            std::cin >> node.a;
        } else if (name == "print") {
            node.op = Op::Print;
            std::cin >> node.a;
        } else {
            return 0;
        }
    }

    int k = 0;
    if (!(std::cin >> k) || k < 0) return 0;
    std::vector<int> outs(static_cast<std::size_t>(k));
    for (int& id : outs) {
        if (!(std::cin >> id)) return 0;
        if (id < 0 || id >= n) return 0;
    }

    std::vector<char> keep(static_cast<std::size_t>(n), 0);
    std::vector<int> stack(outs.begin(), outs.end());
    stack.reserve(static_cast<std::size_t>(n) + static_cast<std::size_t>(k));
    for (int i = 0; i < n; ++i) {
        if (hasSideEffect(nodes[static_cast<std::size_t>(i)].op)) {
            stack.push_back(i);
        }
    }

    while (!stack.empty()) {
        const int id = stack.back();
        stack.pop_back();
        if (id < 0 || id >= n) continue;
        if (keep[id]) continue;
        keep[id] = 1;
        const Node& node = nodes[static_cast<std::size_t>(id)];
        if (node.a >= 0) stack.push_back(node.a);
        if (node.b >= 0) stack.push_back(node.b);
    }

    int kept = 0;
    for (int i = 0; i < n; ++i) {
        if (keep[i]) ++kept;
    }

    std::cout << "kept: " << kept << '\\n';

    std::cout << "removed:";
    if (kept == n) {
        std::cout << " none";
    } else {
        for (int i = 0; i < n; ++i) {
            if (!keep[i]) std::cout << ' ' << i;
        }
    }
    std::cout << '\\n';

    std::cout << "order:";
    for (int i = 0; i < n; ++i) {
        if (keep[i]) std::cout << ' ' << i;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "把输出编号与所有 print 节点一起压栈，然后不断弹栈：没标记过就标记，再把它的操作数压进去。注意 print 的依赖链也要保留，所以压栈时不能因为它是副作用节点就跳过它的输入。最后按编号升序打印保留集合，删除集合为空时输出 none。",
      success:
        "你能只凭依赖关系和一张副作用表就决定谁该留下、谁该删，并给出合法的执行序。到这里，数值与计算图的三个关键动作——近似、提前算、删冗余——都在你手里了。",
      tests: [
        {
          name: "整图都可达",
          stdin: `4
const 1.5
const 2
add 0 1
relu 2
1 3
`,
          expected: "kept: 4\nremoved: none\norder: 0 1 2 3\n",
        },
        {
          name: "孤立分支被删除",
          stdin: `6
const 1
const 2
add 0 1
const 5
mul 0 3
relu 2
1 5
`,
          expected: "kept: 4\nremoved: 3 4\norder: 0 1 2 5\n",
        },
        {
          name: "副作用链强制保留",
          stdin: `8
const 1
const 4
mul 0 1
const 2
relu 3
print 4
const 9
neg 6
1 2
`,
          expected: "kept: 6\nremoved: 6 7\norder: 0 1 2 3 4 5\n",
        },
        {
          name: "综合：共享输入与整条死链",
          stdin: `12
input
const 2
mul 0 1
relu 2
input
const 3
add 4 5
const 10
mul 7 0
const 0.5
add 8 9
print 6
3 2 3 11
`,
          expected: "kept: 8\nremoved: 7 8 9 10\norder: 0 1 2 3 4 5 6 11\n",
        },
        {
          name: "综合：多输出与两个副作用终端",
          stdin: `13
const 1
const 2
add 0 1
input
mul 3 2
relu 4
const 5
neg 6
print 5
const 2.5
mul 3 9
add 8 10
const 7
2 2 8
`,
          expected: "kept: 7\nremoved: 6 7 9 10 11 12\norder: 0 1 2 3 4 5 8\n",
        },
      ],
    },
    quiz: [
      {
        q: "关于死代码消除，下面哪句话是正确的？",
        options: [
          "没有任何消费者的节点一定可以删除",
          "只要不在输出节点的依赖链上就删除",
          "不在输出依赖链上、也没有副作用的节点才可以删除",
          "有副作用的节点应当优先删除，避免干扰主线",
        ],
        answer: 2,
        explanation:
          "DCE 的判定必须同时满足两条：到不了任何输出，并且没有可观察的副作用。只满足第一条就删，会把日志、上报、写外部缓冲这类节点一起删掉，导致模型输出正常但监控指标归零。",
      },
      {
        q: "为什么 DCE 要用从输出出发的反向遍历，而不是从输入出发的正向遍历？",
        options: [
          "反向遍历的复杂度更低",
          "正向遍历从输入出发会标记整张图，什么也删不掉",
          "正向遍历无法处理常量节点",
          "反向遍历才能检测环",
        ],
        answer: 1,
        explanation:
          "正向遍历标记的是「从输入能到达的节点」，在图连通的情况下就是全部节点，正好与 DCE 想要的「输出需要哪些节点」相反。所以必须从输出与副作用节点出发沿输入边反向标记。",
      },
    ],
    interview: [
      {
        q: "如何判断一个节点是否有副作用？副作用如何影响 DCE？",
        a: "副作用指节点执行后除了产生数据之外，还在外部留下可观察的变化：写日志、上报指标、写回外部缓冲、修改全局状态、产生随机数。判断方式是由算子签名显式声明，而不是靠名字猜。DCE 的处理是：所有带副作用的节点都作为反向遍历的根，与输出节点一起参与可达性标记，它们的整条依赖链都要保留。这样既删掉了真正的死代码，又不会让监控、采样、写回这类必要动作消失。副作用表还应当与调试模式共享，否则两种模式跑的就不是同一张图。",
      },
      {
        q: "为什么图优化 pass 要迭代到不动点？举一个 DCE 与常量折叠互相制造工作的例子。",
        a: "因为每个 pass 都会改变图，而改变之后的图可能又满足另一个 pass 的触发条件，甚至满足自己的触发条件。常量折叠把一条链折成常量后，原来的输入链变成死代码，需要 DCE 清理；DCE 删掉节点之后，某些常量子图可能少了一个动态输入，折叠条件反而被满足，需要再折一遍。只跑一轮就会留下「上一轮的残骸」。工程上的做法是外层循环：折叠、DCE、融合依次跑，直到图的结构与节点数都不再变化，并设一个最大轮数兜底。",
      },
    ],
  },
];
