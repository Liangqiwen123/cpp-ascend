export const INFERENCE_LESSONS = [
  {
    id: "tensor-layout",
    trackId: "inference",
    order: 19,
    chapter: "19 / 张量基础",
    title: "张量、步长与内存布局",
    subtitle: "同一个逻辑张量，可以有不同的物理排列；性能差异从这里开始。",
    difficulty: 2,
    minutes: 22,
    tags: ["tensor", "NCHW", "NHWC"],
    objectives: [
      "用 shape 与 stride 描述张量",
      "计算 NCHW 与 NHWC 下的元素偏移",
      "理解布局转换对推理性能的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "张量是带形状的多维数组。真正重要的是它在内存中如何线性排列，这由 stride（步长）描述。访问索引 (n, c, h, w) 时，偏移等于各维索引乘对应 stride 之和。",
      },
      {
        type: "table",
        headers: ["布局", "连续维度顺序", "偏移公式（NCHW 形状）"],
        rows: [
          ["NCHW", "N → C → H → W", "((n·C + c)·H + h)·W + w"],
          ["NHWC", "N → H → W → C", "((n·H + h)·W + w)·C + c"],
        ],
      },
      {
        type: "p",
        text: "NCHW 让同一通道的像素连续，适合部分卷积与 CPU 实现；NHWC 让同一像素的通道连续，更适合移动 GPU / NPU 的向量化访存。很多推理框架会在图优化阶段插入 layout transform，但转换本身需要读写整块内存。",
      },
      {
        type: "code",
        title: "用 stride 统一表达",
        code: `struct TensorView {
    int shape[4];   // N, C, H, W
    int stride[4];  // 每个维度跨多少元素

    std::size_t offset(int n, int c, int h, int w) const {
        return n * stride[0] + c * stride[1]
             + h * stride[2] + w * stride[3];
    }
};`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "连续张量未必「看起来连续」",
        text: "一个 NHWC 张量在内存中是连续的，但按 NCHW 的逻辑顺序遍历会变成跳跃访问。判断局部性时，要看实际循环顺序与 stride，而不是只看 shape。",
      },
      {
        type: "p",
        text: "端侧推理的第一条优化原则：尽量避免无意义的布局转换。如果前一个算子输出 NHWC，后一个算子却强制 NCHW，二者之间就会多一次全量内存往返。",
      },
    ],
    exercise: {
      title: "计算两种布局下的偏移",
      brief:
        "给定 N、C、H、W 和一个四维索引，分别计算 NCHW 与 NHWC 连续布局下的线性偏移。",
      requirements: [
        "读取 N C H W n c h w 八个整数",
        "实现 nchwIndex 与 nhwcIndex",
        "输出 nchw: <offset> 与 nhwc: <offset> 两行",
        "假设布局均为连续存储",
      ],
      starter: `#include <iostream>
#include <cstddef>

std::size_t nchwIndex(int N, int C, int H, int W,
                      int n, int c, int h, int w) {
    // TODO
    return 0;
}

std::size_t nhwcIndex(int N, int C, int H, int W,
                      int n, int c, int h, int w) {
    // TODO
    return 0;
}

int main() {
    int N, C, H, W, n, c, h, w;
    std::cin >> N >> C >> H >> W >> n >> c >> h >> w;
    std::cout << "nchw: " << nchwIndex(N, C, H, W, n, c, h, w) << '\\n';
    std::cout << "nhwc: " << nhwcIndex(N, C, H, W, n, c, h, w) << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <cstddef>

std::size_t nchwIndex(int N, int C, int H, int W,
                      int n, int c, int h, int w) {
    return ((static_cast<std::size_t>(n) * C + c) * H + h) * W + w;
}

std::size_t nhwcIndex(int N, int C, int H, int W,
                      int n, int c, int h, int w) {
    return ((static_cast<std::size_t>(n) * H + h) * W + w) * C + c;
}

int main() {
    int N, C, H, W, n, c, h, w;
    std::cin >> N >> C >> H >> W >> n >> c >> h >> w;
    std::cout << "nchw: " << nchwIndex(N, C, H, W, n, c, h, w) << '\\n';
    std::cout << "nhwc: " << nhwcIndex(N, C, H, W, n, c, h, w) << '\\n';
    return 0;
}`,
      hint: "NCHW 从最外层 N 开始累乘：((n*C + c)*H + h)*W + w。NHWC 把 C 放到最内层，得到 ((n*H + h)*W + w)*C + c。",
      success: "你能用 stride 解释张量在内存里的真实位置了。下一步，让矩阵乘法的循环顺序为缓存服务。",
      tests: [
        {
          name: "非对称索引",
          stdin: "2 3 4 5 1 2 1 3\n",
          expected: "nchw: 108\nnhwc: 86\n",
        },
        {
          name: "首通道单元素",
          stdin: "1 3 2 2 0 1 0 1\n",
          expected: "nchw: 5\nnhwc: 4\n",
        },
        {
          name: "同一批次不同通道",
          stdin: "1 4 3 2 0 1 2 1\n",
          expected: "nchw: 11\nnhwc: 21\n",
        },
      ],
    },
  },
  {
    id: "gemm",
    trackId: "inference",
    order: 20,
    chapter: "20 / 矩阵计算",
    title: "GEMM：循环顺序、分块与算术强度",
    subtitle: "矩阵乘法是神经网络最常见的热点，也是优化技术的练兵场。",
    difficulty: 3,
    minutes: 26,
    tags: ["GEMM", "blocking", "loop-order"],
    objectives: [
      "理解 i-k-j 循环顺序的缓存优势",
      "用分块降低工作集大小",
      "认识 GEMM 的计算密度与优化层次",
    ],
    concepts: [
      {
        type: "p",
        text: "GEMM（通用矩阵乘法）计算 C = A × B。对 M×K 的 A 与 K×N 的 B，朴素算法需要 O(MNK) 次乘加。它的算术强度高，适合通过分块、向量化和多线程逼近 CPU 峰值。",
      },
      {
        type: "code",
        title: "i-k-j：把 B 和 C 变成顺序访问",
        code: `for (int i = 0; i < M; ++i) {
    for (int k = 0; k < K; ++k) {
        const float a = A[i * K + k];
        for (int j = 0; j < N; ++j) {
            C[i * N + j] += a * B[k * N + j];
        }
    }
}`,
      },
      {
        type: "h",
        text: "分块让工作集留在缓存里",
      },
      {
        type: "p",
        text: "把大矩阵切成小块，让一个块的计算反复使用已经载入缓存的数据。典型实现会有寄存器分块（microkernel）、L1/L2 分块和打包（packing）。真正的 BLAS 库还会针对具体 CPU 选择不同内核。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "浮点累加顺序会改变结果",
        text: "并行、分块或 SIMD 都会改变加法顺序，从而产生不同的舍入误差。推理框架通常接受微小差异，但一致性测试要设定合理容差，而不是逐 bit 比较。",
      },
      {
        type: "p",
        text: "移动端 CPU 上，GEMM 常与量化结合：int8 输入、int32 累加、per-channel scale 反量化。GPU / NPU 则更依赖 tiling、shared memory 和算子融合。",
      },
    ],
    exercise: {
      title: "实现一个分块矩阵乘法",
      brief:
        "计算两个 n×n 整数矩阵的乘积。请用 i-k-j 顺序，并按 16×16 分块组织循环，为更大的矩阵做准备。",
      requirements: [
        "读取 n，再读取 A 与 B 的 n×n 个整数",
        "使用一维 vector 连续存储",
        "使用 i-k-j 循环顺序与 16 的块大小",
        "按行输出 C，元素之间用空格分隔",
      ],
      starter: `#include <iostream>
#include <vector>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> A(n * n), B(n * n), C(n * n, 0);
    for (int& value : A) std::cin >> value;
    for (int& value : B) std::cin >> value;

    constexpr int kBlock = 16;
    // TODO: 分块 + i-k-j 顺序计算 C = A * B

    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            if (j != 0) std::cout << ' ';
            std::cout << C[i * n + j];
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> A(n * n), B(n * n), C(n * n, 0);
    for (int& value : A) std::cin >> value;
    for (int& value : B) std::cin >> value;

    constexpr int kBlock = 16;
    for (int ii = 0; ii < n; ii += kBlock) {
        for (int kk = 0; kk < n; kk += kBlock) {
            for (int jj = 0; jj < n; jj += kBlock) {
                const int i_end = std::min(ii + kBlock, n);
                const int k_end = std::min(kk + kBlock, n);
                const int j_end = std::min(jj + kBlock, n);
                for (int i = ii; i < i_end; ++i) {
                    for (int k = kk; k < k_end; ++k) {
                        const int a = A[i * n + k];
                        for (int j = jj; j < j_end; ++j) {
                            C[i * n + j] += a * B[k * n + j];
                        }
                    }
                }
            }
        }
    }

    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            if (j != 0) std::cout << ' ';
            std::cout << C[i * n + j];
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "用 ii/kk/jj 控制块起点，i/k/j 在块内遍历。最内层固定一个 A[i*n+k]，连续更新 C 的一整行。",
      success: "你写下的不只是乘法，而是一个可扩展的 GEMM 骨架。接下来把它变成更小的整数：量化。",
      tests: [
        {
          name: "2×2 矩阵",
          stdin: "2\n1 2 3 4\n5 6 7 8\n",
          expected: "19 22\n43 50\n",
        },
        {
          name: "稀疏结构",
          stdin: "3\n1 0 2 0 1 0 3 0 1\n1 2 0 0 1 0 4 0 1\n",
          expected: "9 2 2\n0 1 0\n7 6 1\n",
        },
        {
          name: "1×1 矩阵",
          stdin: "1\n5\n7\n",
          expected: "35\n",
        },
      ],
    },
  },
  {
    id: "quantization",
    trackId: "inference",
    order: 21,
    chapter: "21 / 量化",
    title: "对称量化：把 float 压进 int8",
    subtitle: "用更少的位宽换更大的带宽与吞吐，同时守住数值误差。",
    difficulty: 3,
    minutes: 24,
    tags: ["int8", "quantization", "scale"],
    objectives: [
      "理解对称量化的 scale 与量化范围",
      "实现量化与反量化并控制误差",
      "区分 per-tensor 与 per-channel 量化",
    ],
    concepts: [
      {
        type: "p",
        text: "int8 只有 256 个离散值。对称量化把浮点范围 [-max_abs, max_abs] 映射到 [-127, 127]，并令零点为 0。scale = max_abs / 127，量化公式为 q = round(x / scale)，反量化为 x ≈ q * scale。",
      },
      {
        type: "code",
        title: "对称量化的核心",
        code: `const float scale = max_abs / 127.0f;
const int q = std::clamp(
    static_cast<int>(std::lround(x / scale)), -127, 127);
const float dequantized = q * scale;`,
      },
      {
        type: "p",
        text: "量化误差来自两处：把连续值四舍五入到离散格点，以及超出范围的值被截断。前者最大约为 scale/2，后者可能非常大。因此校准集必须覆盖真实输入的动态范围，必要时使用饱和或百分位截断。",
      },
      {
        type: "table",
        headers: ["策略", "粒度", "优点", "风险"],
        rows: [
          ["per-tensor", "整个张量一个 scale", "实现简单、元数据少", "通道差异大时精度下降"],
          ["per-channel", "每个输出通道一个 scale", "更适合卷积权重", "内核实现更复杂"],
          ["per-group", "每组通道一个 scale", "精度与成本折中", "分组大小需调优"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "max_abs 为 0",
        text: "全零张量会让 scale 变成 0，随后出现除零。工程实现必须显式处理这个退化情况，例如把 scale 设为 1，所有量化值保持 0。",
      },
    ],
    exercise: {
      title: "对称量化与误差观察",
      brief:
        "读取一组浮点数，计算 per-tensor 对称量化的 scale，输出量化整数与反量化结果。",
      requirements: [
        "读取 n 与 n 个 double",
        "scale = max_abs / 127；若 max_abs 为 0，scale 取 1",
        "q = clamp(round(x / scale), -127, 127)",
        "scale 输出 6 位小数，q 用空格分隔",
        "反量化结果输出 4 位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<double> values(n);
    for (double& value : values) std::cin >> value;

    // TODO: 计算 max_abs、scale、q 与 dequantized

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<double> values(n);
    for (double& value : values) std::cin >> value;

    double max_abs = 0.0;
    for (double value : values) max_abs = std::max(max_abs, std::abs(value));
    const double scale = max_abs == 0.0 ? 1.0 : max_abs / 127.0;

    std::vector<int> quantized(n);
    for (int i = 0; i < n; ++i) {
        const long long rounded = std::llround(values[i] / scale);
        quantized[i] = static_cast<int>(std::clamp<long long>(rounded, -127, 127));
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "scale: " << scale << '\\n';
    std::cout << "q:";
    for (int q : quantized) std::cout << ' ' << q;
    std::cout << '\\n';
    std::cout << std::setprecision(4) << "deq:";
    for (int q : quantized) std::cout << ' ' << q * scale;
    std::cout << '\\n';
    return 0;
}`,
      hint: "先遍历求 max_abs，再算 scale。std::llround 返回 long long，clamp 后转 int。输出反量化时重新设置 precision。",
      success: "你已经完成一次真实的 int8 量化。接下来处理另一个数值陷阱：Softmax 的指数溢出。",
      tests: [
        {
          name: "含正负值",
          stdin: "3\n-1.0 0.0 0.5\n",
          expected: "scale: 0.007874\nq: -127 0 64\ndeq: -1.0000 0.0000 0.5039\n",
        },
        {
          name: "不同动态范围",
          stdin: "3\n0.25 -0.5 0.75\n",
          expected: "scale: 0.005906\nq: 42 -85 127\ndeq: 0.2480 -0.5020 0.7500\n",
        },
        {
          name: "全零输入",
          stdin: "3\n0 0 0\n",
          expected: "scale: 1.000000\nq: 0 0 0\ndeq: 0.0000 0.0000 0.0000\n",
        },
      ],
    },
  },
  {
    id: "softmax",
    trackId: "inference",
    order: 22,
    chapter: "22 / 数值稳定",
    title: "Softmax：先减最大值，再取指数",
    subtitle: "数学上等价，数值上生死攸关。",
    difficulty: 2,
    minutes: 20,
    tags: ["softmax", "exp", "numerical"],
    objectives: [
      "理解 Softmax 的定义与概率含义",
      "用减最大值技巧避免 exp 溢出",
      "认识温度、log-sum-exp 与 FP16 风险",
    ],
    concepts: [
      {
        type: "p",
        text: "Softmax 把一组 logits 转成概率分布：softmax(x_i) = exp(x_i) / Σ exp(x_j)。指数函数增长极快，logit 只要到 100 左右，exp(100) 就接近 2.7×10^43；在 float 中很快溢出为 inf。",
      },
      {
        type: "code",
        title: "数值稳定实现",
        code: `const double max_logit = *std::max_element(logits.begin(), logits.end());
double sum = 0.0;
for (double x : logits) sum += std::exp(x - max_logit);

for (double x : logits) {
    std::cout << std::exp(x - max_logit) / sum << '\\n';
}`,
      },
      {
        type: "p",
        text: "减去同一个常数不会改变 Softmax 的结果，因为分子分母同时乘上了 exp(-max)。但它把所有指数都压到 0 附近，彻底消除了上溢风险。这个技巧也用于 log-sum-exp 和交叉熵。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "FP16 推理更要小心",
        text: "FP16 的最大值约为 65504，exp 更容易溢出。端侧 kernel 常把 Softmax 的归约部分提升到 FP32，或者使用在线 Softmax，一边扫描一边更新最大值与和。",
      },
      {
        type: "p",
        text: "温度参数 T 会改变分布的锐度：softmax(x/T)。T 越小越接近 argmax，T 越大越平滑。部署时温度应与训练、校准时的定义保持一致。",
      },
    ],
    exercise: {
      title: "稳定的 Softmax",
      brief:
        "读取 n 个 logits，输出稳定的 Softmax 概率。测试会包含 1000 级别的大值，直接 exp 会溢出。",
      requirements: [
        "读取 n 与 n 个 double",
        "先减去最大 logit，再计算 exp",
        "分母为所有 exp 之和",
        "输出每个概率，保留四位小数，用空格分隔",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<double> logits(n);
    for (double& value : logits) std::cin >> value;

    // TODO: 数值稳定的 softmax

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<double> logits(n);
    for (double& value : logits) std::cin >> value;

    const double max_logit = *std::max_element(logits.begin(), logits.end());
    std::vector<double> exps(n);
    double sum = 0.0;
    for (int i = 0; i < n; ++i) {
        exps[i] = std::exp(logits[i] - max_logit);
        sum += exps[i];
    }

    std::cout << std::fixed << std::setprecision(4);
    for (int i = 0; i < n; ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << exps[i] / sum;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "先找 max_logit，再对每个 logit 计算 exp(logit - max_logit)。这能保证最大指数为 exp(0) = 1。",
      success: "你把一个看似正确的公式变成了生产级实现。接下来减少算子之间的内存往返：融合。",
      tests: [
        {
          name: "常规 logits",
          stdin: "3\n1 2 3\n",
          expected: "0.0900 0.2447 0.6652\n",
        },
        {
          name: "大值防溢出",
          stdin: "3\n1000 1001 1002\n",
          expected: "0.0900 0.2447 0.6652\n",
        },
        {
          name: "含负值",
          stdin: "3\n-1 0 1\n",
          expected: "0.0900 0.2447 0.6652\n",
        },
      ],
    },
  },
  {
    id: "fusion",
    trackId: "inference",
    order: 23,
    chapter: "23 / 图优化",
    title: "算子融合与内存复用",
    subtitle: "最快的读写，是不发生的那一次。",
    difficulty: 3,
    minutes: 22,
    tags: ["fusion", "memory", "relu"],
    objectives: [
      "理解算子融合减少的中间张量与带宽",
      "识别适合融合的逐元素算子",
      "用单次遍历完成 Bias + Mul + ReLU",
    ],
    concepts: [
      {
        type: "p",
        text: "推理图里大量算子是逐元素的：Bias、Scale、ReLU、Add。如果每个算子都单独读写一遍张量，瓶颈会从计算变成内存带宽。融合把多个逐元素操作合并进同一个循环，只读一次输入、写一次输出。",
      },
      {
        type: "code",
        title: "融合前 vs 融合后",
        code: `// 分开：三次遍历，两个中间张量
y1[i] = x[i] * w[i];
y2[i] = y1[i] + b[i];
y[i]  = std::max(0.0f, y2[i]);

// 融合：一次遍历，零中间张量
y[i] = std::max(0.0f, x[i] * w[i] + b[i]);`,
      },
      {
        type: "p",
        text: "融合的收益取决于算子链的长度与张量大小。对端侧模型，减少一次 1 MB 中间张量的读写，可能比多算几次乘加更值钱。但融合会增加寄存器压力，降低编译器向量化的自由度，需要实测。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要跨越有状态的边界",
        text: "Softmax、LayerNorm、Reduce 等算子包含跨元素归约，不能像逐元素算子一样随意融合。融合前必须确认数据依赖、广播语义和数值精度都保持一致。",
      },
      {
        type: "p",
        text: "内存复用还有另一层：为中间张量预分配 arena，按生命周期复用同一块内存。这样可以避免频繁 malloc/free，并让访问模式更可预测。",
      },
    ],
    exercise: {
      title: "融合 Bias、Mul 与 ReLU",
      brief:
        "用一次遍历计算 y[i] = max(0, x[i] * w[i] + b[i])，并统计非零元素个数。不要创建中间数组。",
      requirements: [
        "读取 n，再读取 x、w、b 三个长度为 n 的数组",
        "只分配输出数组，不创建中间数组",
        "使用一次遍历完成乘、加、ReLU",
        "第一行输出 y，保留两位小数，空格分隔",
        "第二行输出 non_zero: <严格大于 0 的个数>",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<double> x(n), w(n), b(n);
    for (double& value : x) std::cin >> value;
    for (double& value : w) std::cin >> value;
    for (double& value : b) std::cin >> value;

    std::vector<double> y(n);
    int non_zero = 0;
    // TODO: 融合计算

    std::cout << std::fixed << std::setprecision(2);
    std::cout << "y:";
    for (double value : y) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "non_zero: " << non_zero << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<double> x(n), w(n), b(n);
    for (double& value : x) std::cin >> value;
    for (double& value : w) std::cin >> value;
    for (double& value : b) std::cin >> value;

    std::vector<double> y(n);
    int non_zero = 0;
    for (int i = 0; i < n; ++i) {
        y[i] = std::max(0.0, x[i] * w[i] + b[i]);
        if (y[i] > 0.0) ++non_zero;
    }

    std::cout << std::fixed << std::setprecision(2);
    std::cout << "y:";
    for (double value : y) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "non_zero: " << non_zero << '\\n';
    return 0;
}`,
      hint: "循环体只有一条表达式：y[i] = std::max(0.0, x[i] * w[i] + b[i])。统计 non_zero 时使用 > 0.0。",
      success: "你已经能把图优化转化为具体循环。最后一节，把这些技巧组装成一个完整的量化推理算子。",
      tests: [
        {
          name: "混合结果",
          stdin: "4\n-1 2 3 -4\n2 0.5 -1 2\n1 0 -1 10\n",
          expected: "y: 0.00 1.00 0.00 2.00\nnon_zero: 2\n",
        },
        {
          name: "全部激活",
          stdin: "3\n1 2 3\n1 1 1\n0 0 0\n",
          expected: "y: 1.00 2.00 3.00\nnon_zero: 3\n",
        },
        {
          name: "全部归零",
          stdin: "2\n-1 -2\n2 3\n0 0\n",
          expected: "y: 0.00 0.00\nnon_zero: 0\n",
        },
      ],
    },
  },
  {
    id: "quantized-fc",
    trackId: "inference",
    order: 24,
    chapter: "24 / 端到端",
    title: "组装一个量化全连接层",
    subtitle: "把 int8 乘加、int32 累加、requantization 串成真正的推理内核。",
    difficulty: 3,
    minutes: 28,
    tags: ["int8", "FC", "requantization"],
    objectives: [
      "理清量化推理的 scale 传递关系",
      "实现 int8 × int8 → int32 → int8 的完整链路",
      "处理饱和、偏置与反量化输出",
    ],
    concepts: [
      {
        type: "p",
        text: "一个量化全连接层接收 int8 输入 x 和 int8 权重 w，用 int32 累加器计算 Σ x_i·w_i，再加上 int32 偏置。累加结果仍不是浮点值，它需要按输入 scale、权重 scale 和输出 scale 做 requantization。",
      },
      {
        type: "code",
        title: "Requantization 的核心",
        code: `// acc 表示 real / (in_scale * weight_scale)
// 目标 q_out = real / out_scale
const double multiplier = in_scale * weight_scale / out_scale;
const int q = std::clamp(
    static_cast<int>(std::llround(acc * multiplier)), -128, 127);`,
      },
      {
        type: "p",
        text: "实际框架会把 multiplier 转成定点乘数加移位，避免每个元素一次浮点乘法。偏置通常预先量化到 int32 累加器域，即 bias_q = round(bias_real / (in_scale * weight_scale))。",
      },
      {
        type: "h",
        text: "一条推理链的检查清单",
      },
      {
        type: "list",
        items: [
          "输入、权重、输出的 scale 是否来自同一套校准数据",
          "累加器是否足够宽，是否可能溢出 int32",
          "饱和发生在 requantization 前还是后",
          "布局是否与前后算子一致，能否省掉一次转换",
          "端到端精度是否在可接受范围内，而不只是单算子正确",
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先正确，再快",
        text: "量化内核的第一次实现应该尽量直白，用 float 做 requantization 并逐项验证。确认数值语义后，再替换为定点乘数、NEON dotprod 和手写 microkernel。",
      },
    ],
    exercise: {
      title: "量化全连接层",
      brief:
        "实现一个 4 输入、3 输出的量化全连接层：int8 输入 × int8 权重 + int32 偏置，经过 requantization 得到 int8 输出与浮点反量化值。",
      requirements: [
        "第一行读取 in_scale、w_scale、out_scale",
        "随后读取 4 个 int8 输入、12 个 int8 权重（按输出行优先）、3 个 int32 偏置",
        "acc = bias + Σ x[i] * w[o][i]",
        "q = clamp(round(acc * in_scale * w_scale / out_scale), -128, 127)",
        "第一行输出 q，第二行输出 q * out_scale，保留三位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    double in_scale = 0.0, w_scale = 0.0, out_scale = 0.0;
    std::cin >> in_scale >> w_scale >> out_scale;

    std::vector<int> x(4);
    for (int& value : x) std::cin >> value;

    std::vector<int> weights(12);
    for (int& value : weights) std::cin >> value;

    std::vector<std::int32_t> bias(3);
    for (std::int32_t& value : bias) std::cin >> value;

    std::vector<int> q(3);
    // TODO: 3 个输出通道的 int32 累加与 requantization

    std::cout << "q:";
    for (int value : q) std::cout << ' ' << value;
    std::cout << '\\n';

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "deq:";
    for (int value : q) std::cout << ' ' << value * out_scale;
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    double in_scale = 0.0, w_scale = 0.0, out_scale = 0.0;
    std::cin >> in_scale >> w_scale >> out_scale;

    std::vector<int> x(4);
    for (int& value : x) std::cin >> value;

    std::vector<int> weights(12);
    for (int& value : weights) std::cin >> value;

    std::vector<std::int32_t> bias(3);
    for (std::int32_t& value : bias) std::cin >> value;

    const double multiplier = in_scale * w_scale / out_scale;
    std::vector<int> q(3);

    for (int o = 0; o < 3; ++o) {
        std::int32_t acc = bias[o];
        for (int i = 0; i < 4; ++i) {
            acc += x[i] * weights[o * 4 + i];
        }
        const long long requantized = std::llround(acc * multiplier);
        q[o] = static_cast<int>(std::clamp<long long>(requantized, -128, 127));
    }

    std::cout << "q:";
    for (int value : q) std::cout << ' ' << value;
    std::cout << '\\n';

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "deq:";
    for (int value : q) std::cout << ' ' << value * out_scale;
    std::cout << '\\n';
    return 0;
}`,
      hint: "先算 multiplier = in_scale * w_scale / out_scale。每个输出通道从 bias[o] 开始累加 4 个乘积，再用 llround 与 clamp 生成 q。",
      success: "你已经走完从 C++ 语法到端侧量化推理的完整路径。下一步，把这些内核放进真实 Android 工程，用 simpleperf 持续测量。",
      tests: [
        {
          name: "单位 scale",
          stdin: "1 1 1\n10 20 30 40\n1 1 1 1\n1 0 -1 0\n0 1 0 -1\n5 0 -10\n",
          expected: "q: 105 -20 -30\ndeq: 105.000 -20.000 -30.000\n",
        },
        {
          name: "缩放与偏置",
          stdin: "0.5 0.25 0.5\n10 -20 30 -40\n2 2 2 2\n1 0 0 -1\n-1 1 -1 1\n0 10 -8\n",
          expected: "q: -10 15 -27\ndeq: -5.000 7.500 -13.500\n",
        },
        {
          name: "饱和到 int8",
          stdin: "1 1 0.1\n100 100 100 100\n1 1 1 1\n1 1 1 1\n1 1 1 1\n0 0 0\n",
          expected: "q: 127 127 127\ndeq: 12.700 12.700 12.700\n",
        },
      ],
    },
  },
];
