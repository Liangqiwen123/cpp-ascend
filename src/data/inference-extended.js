export const INFERENCE_EXTENDED_LESSONS = [
  {
    id: "convolution",
    trackId: "inference",
    order: 0,
    chapter: "E01 / 卷积算子",
    title: "卷积：直接法、im2col 与 Winograd",
    subtitle: "同一个卷积有四种写法，数学等价，性能却差出数倍。",
    difficulty: 3,
    minutes: 42,
    tags: ["convolution", "im2col", "Winograd", "NHWC"],
    objectives: [
      "推导卷积的输出尺寸与计算量，判断算子的算术强度",
      "用直接卷积和 im2col + GEMM 两种方式实现同一卷积",
      "解释 Winograd 减少乘法次数的原理与数值代价",
      "在 NCHW / NHWC 布局下分析访存并选择融合策略",
    ],
    concepts: [
      {
        type: "p",
        text: "深度学习里的卷积其实是互相关：kernel 不翻转，输出 out[n,co,oh,ow] = b[co] + Σ in[n,ci, oh·S + kh − P, ow·S + kw − P] · w[co,ci,kh,kw]。输出尺寸为 floor((H + 2P − K)/S) + 1。padding 决定边界补零的范围，stride 决定采样间隔，dilation 把 kernel 的采样点拉开。框架里的 ceil_mode、SAME padding 的左右分配（TensorFlow 在 stride 不整除时多补右侧）都会改变结果，跨框架对齐时必须逐项确认。卷积的输出形状还与输入是否整除 stride 有关，除不尽时末尾的像素会被丢弃，这一点在转置卷积里正好相反。dilation 把有效核大小放大为 K_eff = (K−1)·D + 1，感受野随之增长，但采样点之间的空洞会降低局部性，im2col 的 gather 也更分散。",
      },
      {
        type: "p",
        text: "计算量 FLOPs = 2·N·Hout·Wout·Cout·Cin·K·K。但它是否成为瓶颈，取决于算术强度：每从内存读一个字节，能做多少次乘加。3×3、Cin=Cout=256 的卷积，权重约 2.3 MB，能塞进 L2；输入 tile 在 L1 内被 K·K 次复用，算术强度高，属于 compute-bound。depthwise 卷积每个通道独立，几乎没有跨通道复用，立刻变成 memory-bound。优化的第一步永远是先判断这个算子站在哪一侧。以 MobileNetV2 为例，1×1 卷积的算术强度约几十 FLOP/byte，depthwise 只有个位数；而 CPU 的 roofline 拐点常在 10–20，GPU / NPU 在数百，所以同一个算子在手机与服务器上的瓶颈可能完全相反。",
      },
      {
        type: "code",
        title: "直接卷积：七层循环与边界判断",
        code: `for (int n = 0; n < N; ++n)
  for (int co = 0; co < Cout; ++co)
    for (int oh = 0; oh < Hout; ++oh)
      for (int ow = 0; ow < Wout; ++ow) {
        float acc = bias[co];
        for (int ci = 0; ci < Cin; ++ci)
          for (int kh = 0; kh < K; ++kh)
            for (int kw = 0; kw < K; ++kw) {
              const int ih = oh * stride + kh - pad;
              const int iw = ow * stride + kw - pad;
              if (ih < 0 || ih >= H || iw < 0 || iw >= W) continue;
              acc += in[((n * Cin + ci) * H + ih) * W + iw]
                   * w[((co * Cin + ci) * K + kh) * K + kw];
            }
        out[((n * Cout + co) * Hout + oh) * Wout + ow] = acc;
      }`,
      },
      {
        type: "h",
        text: "直接卷积的复用结构",
      },
      {
        type: "p",
        text: "直接法看似朴素，却藏着三层复用：一个权重元素被同一输出通道的所有像素复用，一个输入像素被 K·K 个输出位置复用，一个输出 tile 又共享同一批输入。高效实现会做寄存器分块：每个线程负责 4×8 个输出像素，把权重常驻寄存器，输入 tile 放进 L1 或 shared memory，外层再按通道分块。这样 DRAM 流量从 O(输出 × 输入通道 × K²) 降到接近每个输入元素只读一次。手写 microkernel 时，边界判断应移到 tile 外层，内层循环不能带 if。分块大小要匹配寄存器数量与向量宽度，块开得太大反而会溢出到栈、增加 spill，实测往往比小块更慢。autotune 通常把 tile 高、tile 宽、通道块作为三个搜索维度，不同 CPU 的最优组合并不相同。",
      },
      {
        type: "h",
        text: "im2col：把卷积借给 GEMM",
      },
      {
        type: "p",
        text: "im2col 把每个输出位置对应的 K·K·Cin 个输入元素摊开成一列，得到 (Hout·Wout) × (K·K·Cin) 的矩阵，再与 (K·K·Cin) × Cout 的权重矩阵相乘。好处是立刻能用上高度优化的 GEMM 内核；坏处是输入被复制 K² 倍（stride>1 时按 stride² 收缩），一个 3×3、256 通道的层，col buffer 可能是原输入的数倍，带宽与内存都会吃紧。1×1 卷积不需要展开，它本身就是 GEMM。实践中更常见的是 implicit GEMM：不物化 col buffer，在 microkernel 里按索引直接 gather 输入。以 56×56×256 的输入、3×3 核为例，col buffer 是 3136×2304 个 float，约 29 MB，而原始输入只有约 3 MB——这就是 im2col 的隐形带宽税。展开循环本身也要向量化：内层沿 kw 连续，一次 load 就能覆盖整个 kernel 行，否则拷贝本身就会成为新瓶颈。",
      },
      {
        type: "code",
        title: "im2col 展开（NCHW 输入）",
        code: `// src: [Cin][H][W]  col: [Hout*Wout][K*K*Cin]
for (int oh = 0; oh < Hout; ++oh)
  for (int ow = 0; ow < Wout; ++ow) {
    float* col = col_buf + (oh * Wout + ow) * (K * K * Cin);
    for (int ci = 0; ci < Cin; ++ci)
      for (int kh = 0; kh < K; ++kh)
        for (int kw = 0; kw < K; ++kw) {
          const int ih = oh * stride + kh - pad;
          const int iw = ow * stride + kw - pad;
          const bool inside = ih >= 0 && ih < H && iw >= 0 && iw < W;
          *col++ = inside ? src[(ci * H + ih) * W + iw] : 0.0f;
        }
  }
// 随后一次 GEMM: [Hout*Wout, K*K*Cin] x [K*K*Cin, Cout]`,
      },
      {
        type: "table",
        headers: ["实现", "每个输出的乘法数", "额外内存", "数值误差", "适用场景"],
        rows: [
          ["直接卷积", "Cin·K²", "无", "基准", "小通道、depthwise、边界 tile"],
          ["im2col + GEMM", "Cin·K²", "K² 倍输入（stride² 收缩）", "与直接法同量级", "大通道 3×3、有成熟 GEMM"],
          ["Winograd F(2×2,3×3)", "4·Cin", "tile 变换 buffer", "中等，FP16 下放大", "3×3、stride 1、FP32 累加"],
          ["Winograd F(4×4,3×3)", "2.25·Cin", "更大 tile buffer", "较大，需精度回归", "大分辨率、误差预算充足"],
        ],
      },
      {
        type: "p",
        text: "Winograd 把卷积看成多项式乘法，用变换拆成「输入变换 → 逐元素乘 → 输出变换」。F(2×2,3×3) 用 4×4 的输入 tile 一次算出 2×2 个输出，乘法从 36 次降到 16 次；F(4×4,3×3) 用 6×6 tile 算 4×4 输出，乘法降到 36 次。代价是加法与中间 buffer 变多，且变换矩阵含 1/2、1/4 这类系数，FP16 下会放大舍入误差。工程上通常离线变换权重、在线变换输入，并用 FP32 累加；stride>1、dilation 或非 3×3 核不适用。F(2×2,3×3) 的输入变换矩阵 B 只含 0、±1，权重变换 G 含 1/2，输出变换 A 含 1；层数越深，误差越容易在多次变换之间累积，所以量化模型通常对 Winograd 层单独设阈值。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "Winograd 不是免费加速",
        text: "变换后的乘法次数下降，但加法、load/store 和 buffer 压力上升；在通道数小、tile 边界多的层上可能反而更慢。上线前必须按层实测，并做与直接卷积的逐层数值对比，FP16 模型尤其要检查误差是否超过容差。",
      },
      {
        type: "p",
        text: "布局决定 im2col 的成本：NCHW 下同一像素的通道不连续，展开需要跨 stride gather；NHWC 下 K·K·Cin 恰好是一段连续内存，展开退化为拷贝，而且 NPU 的向量单元沿 C 方向工作，天然偏好 NHWC。推理图还会做 Conv-BN-ReLU 融合：BN 在推理时是仿射变换，可以折叠进卷积权重与 bias（w' = w·γ/√(σ²+ε)，b' = β − γ·μ/√(σ²+ε)），融合后中间张量完全消失。padding 的补零也应尽量融进 kernel 的边界处理，而不是先物化一个更大的 padded 输入。端侧 SoC 上，一次 NCHW→NHWC 的全量转换可能吃掉卷积收益的 10%–30%，所以布局应在模型转换阶段一次性定好，而不是每层临时转。融合后的 Conv 在 NCHW 上也能写，但向量化方向沿 W；NHWC 沿 C，选择取决于后端与 kernel 实现。",
      },
    ],
    deepDive: [
      { type: "h", text: "从 Toeplitz 矩阵到 implicit GEMM" },
      {
        type: "p",
        text: "把一维卷积写成矩阵，输入向量左乘一个由 kernel 平移构成的 Toeplitz 矩阵；二维卷积则是双重分块 Toeplitz。im2col 相当于显式构造这个矩阵的行，implicit GEMM 则是在 microkernel 里边算索引边取数，既保留 GEMM 的寄存器分块，又省掉物化。真正的推理引擎（oneDNN、XNNPACK、cuDNN）大多走 implicit 路线，并针对不同 K、stride、通道数选择不同 kernel。Toeplitz 矩阵的带宽只有 K，这种稀疏结构正是卷积省算力的来源；GEMM 视角则把它当作稠密矩阵，用多余的计算换取规则的访存与更高的硬件利用率。",
      },
      {
        type: "p",
        text: "另一类变体是分组卷积与 depthwise：前者把 Cin 与 Cout 各分成 g 组、每组独立卷积，FLOPs 降为 1/g；后者是 g=Cin 的极端情况，每个通道一个 K×K 核，没有跨通道累加，算术强度极低。MobileNet 里 depthwise 往往占据大部分推理时间，优化重点不是减少乘法，而是减少 kernel launch、避免 NCHW→NHWC 的反复转换，并把它与后面的 pointwise 1×1 融合成一个 NHWC 内核。在 ARM 上，depthwise 的 NEON 实现常用 vld4 / vst4 做通道交织，或者干脆保持 NHWC 让通道连续，避免每个像素都跨 stride 取数。",
      },
      {
        type: "table",
        headers: ["卷积变体", "算术强度", "主要瓶颈", "常用优化"],
        rows: [
          ["标准 3×3", "高（权重复用）", "算力 / 寄存器", "im2col + GEMM、Winograd、NHWC 向量化"],
          ["1×1 pointwise", "中高", "GEMM 效率", "直接 GEMM、通道分块、量化"],
          ["depthwise", "低", "访存 / launch 开销", "NHWC、通道向量化、与 pointwise 融合"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "padding 与 stride 的语义陷阱",
        text: "ONNX 的 pads 顺序是 [x1_begin, x2_begin, x1_end, x2_end]，而 PyTorch 的 padding 元组只给 begin；SAME padding 在 stride 不整除时左右补零数量不同，TensorFlow 默认多补右侧，ONNX 的 auto_pad 则要求显式展开。跨框架转换时这些细节会让输出整体偏移一个像素，而且不会报错。",
      },
      {
        type: "p",
        text: "面试官常追问：给你一个 3×3、stride 1 的卷积，如何判断该用直接法还是 im2col？先看通道数与 kernel 大小：通道大、kernel 小时 GEMM 的寄存器分块效率高；通道小、kernel 大时直接法的复用更好。再看布局与后端：NPU 通常要求 NHWC 且自带卷积指令，CPU 上则要比较 im2col 的额外带宽是否超过 GEMM 的收益。最后一定要用目标硬件实测，roofline 只能给方向。另一个常被问到的点是：batch 维与空间维都可以拿来做并行，但权重只有一份，切分时要尽量让每个线程读到的权重落在同一 L2 分片，否则会互相争抢带宽。",
      },
    ],
    quiz: [
      {
        q: "3×3 卷积，Cin=64、Cout=64，输出 56×56，batch=1。im2col 展开后的矩阵大约有多少个元素？",
        options: ["3,136", "18,816", "1,806,336", "56,056"],
        answer: 2,
        explanation:
          "Hout·Wout = 3136，每个位置展开 K·K·Cin = 9·64 = 576 个元素，合计 3136×576 ≈ 1.81M。这正是 im2col 的带宽代价。",
      },
      {
        q: "关于 Winograd F(2×2,3×3)，哪项描述正确？",
        options: [
          "每个 2×2 输出 tile、每对通道只需 16 次乘法，而直接卷积需要 36 次",
          "它完全不增加加法运算",
          "它同样适用于 stride=2 的卷积",
          "它的数值误差一定小于直接卷积",
        ],
        answer: 0,
        explanation:
          "直接卷积算 2×2 输出需要 4×9=36 次乘加；Winograd 用 4×4 输入 tile 变换后只需 16 次逐元素乘，乘法约降为 4/9，但加法与 buffer 变多，变换系数会放大 FP16 误差。",
      },
    ],
    interview: [
      {
        q: "为什么 1×1 卷积在端侧可以直接当 GEMM，而 depthwise 卷积不能？",
        a: "1×1 卷积在每个输出像素上做的是通道维点积，展开成 (H·W, Cin) × (Cin, Cout) 的矩阵乘，算术强度高，能直接复用成熟 GEMM 内核。depthwise 每个通道独立卷积，没有跨通道累加，计算量只有 K²·H·W·C，瓶颈在访存与 kernel launch，通常要专门写 NHWC 向量化内核，或与后面的 pointwise 融合。",
      },
      {
        q: "Winograd 减少了乘法，为什么很多推理引擎仍默认关闭？",
        a: "它把乘法换成了更多加法、变换和中间 buffer，收益依赖通道数、tile 边界与硬件；变换矩阵含分数系数，FP16 下误差会放大，需要逐层精度回归；而且 stride>1、dilation、非 3×3 都不适用。因此它通常作为可选优化，由 autotune 按层决定是否启用，而不是全局默认。",
      },
    ],
    exercise: {
      title: "带 padding 与 stride 的一维卷积",
      brief:
        "实现一维互相关：越界位置按 0 处理，支持 stride 与两侧对称 padding，并正确处理卷积核大于输入的情况。",
      requirements: [
        "读取 n 与 n 个整数输入值",
        "读取 k 与 k 个整数卷积核",
        "读取 stride 与 padding（padding 对两侧各补同样多）",
        "输出长度为 (n + 2·padding − k) / stride + 1；若 n + 2·padding < k，输出为空",
        "第一行输出 y: 后跟空格分隔的结果，第二行输出 out_len: <长度>",
      ],
      starter: `#include <iostream>
#include <vector>

std::vector<int> convolve1d(const std::vector<int>& x,
                            const std::vector<int>& w,
                            int stride, int padding) {
    const int n = static_cast<int>(x.size());
    const int k = static_cast<int>(w.size());
    const int padded = n + 2 * padding;
    std::vector<int> y;
    // TODO: padded < k 时直接返回空结果
    // TODO: 计算 out_len 并逐位置累加 x[pos] * w[j]
    // TODO: pos = o * stride + j - padding，越界视为 0
    return y;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> x(n);
    for (int& value : x) std::cin >> value;

    int k = 0;
    std::cin >> k;
    std::vector<int> w(k);
    for (int& value : w) std::cin >> value;

    int stride = 1;
    int padding = 0;
    std::cin >> stride >> padding;

    const std::vector<int> y = convolve1d(x, w, stride, padding);
    std::cout << "y:";
    for (int value : y) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "out_len: " << y.size() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>

std::vector<int> convolve1d(const std::vector<int>& x,
                            const std::vector<int>& w,
                            int stride, int padding) {
    const int n = static_cast<int>(x.size());
    const int k = static_cast<int>(w.size());
    const int padded = n + 2 * padding;
    std::vector<int> y;
    if (padded < k || stride <= 0) return y;

    const int out_len = (padded - k) / stride + 1;
    y.assign(out_len, 0);
    for (int o = 0; o < out_len; ++o) {
        int acc = 0;
        for (int j = 0; j < k; ++j) {
            const int pos = o * stride + j - padding;
            if (pos >= 0 && pos < n) acc += x[pos] * w[j];
        }
        y[o] = acc;
    }
    return y;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> x(n);
    for (int& value : x) std::cin >> value;

    int k = 0;
    std::cin >> k;
    std::vector<int> w(k);
    for (int& value : w) std::cin >> value;

    int stride = 1;
    int padding = 0;
    std::cin >> stride >> padding;

    const std::vector<int> y = convolve1d(x, w, stride, padding);
    std::cout << "y:";
    for (int value : y) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "out_len: " << y.size() << '\\n';
    return 0;
}`,
      hint: "先算 padded = n + 2*padding，再判断能否卷。输出第 o 个位置时，kernel 第 j 个权重对应原输入的 pos = o*stride + j - padding，只有落在 [0, n) 内才累加。",
      success: "你把卷积的索引、边界与 stride 语义一次写对了。下一步，把算子之间的依赖组织成一张可优化的图。",
      tests: [
        {
          name: "无 padding、stride 1",
          stdin: "5\n1 2 3 4 5\n3\n1 1 1\n1\n0\n",
          expected: "y: 6 9 12\nout_len: 3\n",
        },
        {
          name: "stride 2 与 padding 1",
          stdin: "5\n1 2 3 4 5\n3\n1 1 1\n2\n1\n",
          expected: "y: 3 9 9\nout_len: 3\n",
        },
        {
          name: "卷积核大于输入（空输出）",
          stdin: "2\n1 2\n3\n1 1 1\n1\n0\n",
          expected: "y:\nout_len: 0\n",
        },
      ],
    },
  },
  {
    id: "model-graph",
    trackId: "inference",
    order: 0,
    chapter: "E02 / 计算图",
    title: "计算图：ONNX、拓扑排序与执行计划",
    subtitle: "模型不是一串算子，而是一张有依赖、有生命周期、可被改写的图。",
    difficulty: 3,
    minutes: 38,
    tags: ["ONNX", "graph", "topological-sort", "fusion"],
    objectives: [
      "读懂 ONNX 的 ModelProto / GraphProto 结构与 opset 语义",
      "用 Kahn 算法做拓扑排序并检测环",
      "说明常量折叠、算子融合与死代码消除的收益和风险",
      "解释图切分的边界成本与执行计划的组成",
    ],
    concepts: [
      {
        type: "p",
        text: "计算图把模型描述成一张有向无环图：节点是算子实例（Conv、MatMul、Softmax），边是张量，节点的入边是输入、出边是输出。推理引擎拿到的是冻结的图与常量权重，这使它能做静态分析：形状推导、生命周期、内存复用、算子融合。PyTorch 的 eager 模式边执行边建图，导出（torch.onnx.export 或 torch.export）之后才得到可优化的静态图。每个节点还会记录 consumers 列表与张量引用计数，引用计数归零时对应的内存即可回收，这是执行期内存复用的基础。",
      },
      {
        type: "p",
        text: "ONNX 用 protobuf 描述模型：ModelProto 持有 GraphProto、opset_import 与 ir_version；GraphProto 包含 node、initializer、input、output 与 value_info。NodeProto 的 op_type 决定语义，input/output 是张量名、也就是图的边，attribute 存放 kernel 形状、axis、pads 等参数。initializer 是常量权重，它既是运行时数据，也是常量折叠的原料。value_info 里存的是每个中间张量的类型与形状，很多后端在缺失它时会拒绝融合，或退回未优化的通用 kernel。大模型的权重常以 external data 形式挂在 initializer 上，加载时要按 offset 映射而不是整块读入，否则启动内存会翻倍。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "opset 是语义版本，不是格式版本",
        text: "Squeeze / Unsqueeze 的 axes 在 opset 13 从 attribute 移到了 input；Resize 在 11→13 之间修改了 coordinate_transformation_mode 的默认行为；Softmax 的 axis 默认值也变过。同一个 .onnx 文件在不同 opset 下可能算出不同结果，转换与推理必须锁定 opset。",
      },
      {
        type: "h",
        text: "拓扑排序：执行顺序的合法解",
      },
      {
        type: "p",
        text: "拓扑排序给出一个满足所有依赖的线性顺序。Kahn 算法维护入度与就绪队列，每次取出入度为 0 的节点，删除它的出边；若输出的节点数少于总数，剩下的节点构成环。DFS 后序也能得到拓扑序，并且更容易在遍历中通过回边检测环。合法顺序通常不唯一，选哪一种会影响中间张量的存活时间与缓存局部性。Kahn 的复杂度是 O(V+E)，队列换成小根堆后是 O((V+E)logV)，换来确定的输出顺序，便于测试与复现。",
      },
      {
        type: "code",
        title: "Kahn 拓扑排序（小根堆保证顺序确定）",
        code: `std::vector<int> topoSort(int n, const std::vector<std::vector<int>>& consumers,
                          std::vector<int> indegree) {
    std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
    for (int i = 0; i < n; ++i) {
        if (indegree[i] == 0) ready.push(i);
    }

    std::vector<int> order;
    while (!ready.empty()) {
        const int u = ready.top();
        ready.pop();
        order.push_back(u);
        for (int v : consumers[u]) {
            if (--indegree[v] == 0) ready.push(v);
        }
    }
    return order;  // order.size() != n 说明有环
}`,
      },
      {
        type: "p",
        text: "图优化是一串 pass：shape inference 补全每个张量的类型与形状；常量折叠把只依赖 initializer 的子图提前算掉；死代码消除删掉没有消费者的节点；算子融合把 Conv+BN+ReLU 合成一个 kernel；布局转换 pass 消除相邻的 NCHW↔NHWC 往返；量化改写把浮点算子替换成 QDQ 或 int8 算子。每个 pass 都必须维护 value_info，否则后面的 pass 会在缺失形状时退化，甚至直接报错。pass 之间还要迭代到不动点：融合可能产生新的常量，常量折叠又可能暴露新的融合机会，只跑一遍往往吃不掉所有收益。折叠本身也要小心 NaN / Inf 与随机算子：参考实现用 FP64 可能和运行时 FP32 结果不同，只有纯函数才允许折叠。",
      },
      {
        type: "table",
        headers: ["Pass", "做什么", "收益", "风险"],
        rows: [
          ["常量折叠", "用参考 kernel 执行常量子图，结果写回 initializer", "减少节点与启动开销", "大常量让模型文件膨胀"],
          ["算子融合", "把相邻逐元素 / 归一化算子合成一个 kernel", "减少中间张量与带宽", "模式匹配错误会改变语义"],
          ["死代码消除", "删除无消费者的节点与孤立 initializer", "减小模型、缩短加载", "误删有副作用的节点"],
          ["布局消除", "消去相邻的 Transpose / Reshape 对", "省掉整块内存往返", "动态 shape 下需重新推导"],
          ["量化改写", "插入或折叠 QDQ，替换为 int8 kernel", "降带宽、提吞吐", "精度损失需回归"],
        ],
      },
      {
        type: "code",
        title: "常量折叠：只处理纯函数节点",
        code: `// 可折叠条件：所有输入都是 initializer，且 op 是纯函数
for (Node& node : graph.nodes) {
    if (!allInputsAreConstants(node, constants)) continue;
    Tensor out = evaluateReference(node, constants);  // FP64 参考实现
    constants[node.output[0]] = out;
    node.removed = true;                              // 之后统一做 DCE
}
// 折叠后要重跑 shape inference 与 DCE，并检查模型体积是否变大`,
      },
      {
        type: "p",
        text: "图切分（partitioning）发生在后端能力不匹配时：把能跑在 NPU 的子图交给 NPU，剩下的 fallback 到 CPU。切分点的代价常被低估——边界张量要做 device copy 与同步，一次几微秒到几十微秒，若切出十几个碎片，端到端可能比全 CPU 还慢。合理的策略是最小化边界张量的字节数与切换次数，并尽量把相邻的小算子留在同一侧，而不是单纯追求「NPU 覆盖率」。切分还要看算子属性：某些算子在后端精度不达标，即使能跑也应该留在 CPU。",
      },
      {
        type: "p",
        text: "执行计划把优化后的图落到具体资源：为每个张量分配 arena offset，决定哪些算子能并行到不同 stream，预留 workspace，处理动态 shape 的 bucket，把常量权重预打包成目标后端喜欢的布局。计划可以离线序列化，避免每次启动都重新分析；端侧首帧延迟的大头，往往就是这份计划的构建与权重打包。计划还要处理对齐与生命周期：前面算子刚释放的 offset，可以立刻分给后面需要大块的算子。内存规划与执行计划通常一起做，因为 offset 分配依赖拓扑序，拓扑序又反过来影响峰值。",
      },
      {
        type: "list",
        items: [
          "拓扑序不唯一时，你会用什么启发式降低内存峰值？",
          "常量折叠在什么情况下会让模型变大？阈值怎么定？",
          "Conv+BN 融合的数学推导，以及训练时为什么不能这样折？",
          "图切分后，精度和性能分别怎么回归？",
          "动态 shape 下 shape inference 失败，常见的兜底策略是什么？",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "ONNX 的语义陷阱" },
      {
        type: "p",
        text: "ONNX 的广播遵循 NumPy 规则，但早期 opset 对广播的支持并不一致；某些算子（Reshape、Squeeze）的默认属性随版本变化；同一个 op 在不同 runtime 的浮点实现也不同。因此黄金数据最好由 ONNX Runtime 生成，而不是 PyTorch，否则你比较的其实是两个 runtime 的差异。转换工具还会插入 Cast、Transpose 等胶水节点，优化前要先看清理后的图。另一个坑是布局：ONNX 本身不规定 NCHW 还是 NHWC，转换工具插入的 Transpose 往往是端侧最大的性能杀手。",
      },
      {
        type: "p",
        text: "图重写的核心是 pattern matching。融合 pass 本质是子图同构匹配：在图上找 Conv→BN→ReLU 的形状，检查属性与数据类型是否兼容，然后原地改写并更新 consumers。改写要保证拓扑合法、名字唯一、value_info 同步；多个 pattern 可能重叠，需要按优先级迭代到不动点，并防止把刚融合的节点再次匹配。工业级实现会用声明式的 pattern DSL，把匹配与重写分离。属性相等性是匹配的一部分：Conv 的 group、dilation、pads 任一不同，就不能和同一个 BN 融合。",
      },
      {
        type: "table",
        headers: ["常见融合", "前置条件", "收益"],
        rows: [
          ["Conv + BN", "BN 处于推理模式，权重是常量", "消掉一次逐元素读写"],
          ["Conv + BN + ReLU", "同上，且 ReLU 是逐元素", "再省一次中间张量"],
          ["MatMul + Add", "Add 是 bias 广播", "融合成 GEMM 的 beta 项"],
          ["LayerNorm + 残差", "形状与 dtype 一致", "减少归约后的往返"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "切分边界的精度差异",
        text: "NPU 常用 FP16 累加，CPU 用 FP32；同一子图切到不同后端，输出可能有 1e-3 级差异，并在后续层放大。切分后必须做端到端精度回归，不能只验证每个子图「能跑」。",
      },
      {
        type: "p",
        text: "动态 shape 是执行计划里最麻烦的部分：符号维度让内存大小不确定，很多后端只接受静态 shape。常见做法是 bucket（把序列长度归到 128、256、512 几档）、为每档生成一份 plan、超出范围退回 CPU 或拒绝请求。torch.compile 的 dynamic shape 支持也是靠 guards 与重新编译实现的，代价是首帧抖动。bucket 的档位要覆盖真实流量分布：档位太多要存多份权重，档位太少则频繁 fallback 到慢路径。",
      },
    ],
    quiz: [
      {
        q: "在 ONNX 中，initializer 的主要作用是？",
        options: [
          "声明图的输入端口",
          "存放常量权重，并可被常量折叠消费",
          "指定 opset 版本",
          "描述算子所在的设备",
        ],
        answer: 1,
        explanation:
          "initializer 是图里的常量张量（通常是权重），它不参与运行时输入，却是常量折叠、BN 折叠等优化的原料。",
      },
      {
        q: "把计算图切成 NPU 子图与 CPU 子图后，端到端反而变慢，最可能的原因是？",
        options: [
          "NPU 算力不足",
          "子图边界频繁 device copy 与同步，切分过碎",
          "拓扑排序失败",
          "opset 版本太低",
        ],
        answer: 1,
        explanation:
          "每次跨设备边界都要拷贝张量并同步，切分越碎、边界张量越大，固定开销越可能吃掉 NPU 的收益；应最小化边界字节数与切换次数。",
      },
    ],
    interview: [
      {
        q: "为什么推理引擎要在图级别做常量折叠，而不是交给 C++ 编译器？",
        a: "常量折叠处理的是权重与常量之间的跨算子子图（BN 折叠、shape 计算、常量 MatMul），依赖模型数据而非源码，C++ 编译器看不到这些权重，也无法跨 kernel 化简。图级别还能在折叠后重跑 shape inference 与 DCE，直接减少节点数、内存与启动时的 kernel 编译量。",
      },
      {
        q: "拓扑序不唯一，你在实现执行计划时会怎么选？",
        a: "在依赖约束下优先执行能尽早释放大张量的分支，降低 live memory 峰值；同时兼顾 cache 局部性与后端并行流的可用性。工程上把拓扑序、引用计数与 arena offset 分配放在一起做启发式搜索，并用真实模型的峰值内存做回归。",
      },
    ],
    exercise: {
      title: "DAG 拓扑排序与环检测",
      brief:
        "读取一个有向图的依赖关系，输出字典序最小的拓扑序；若图中存在环，则报告 cycle。",
      requirements: [
        "读取节点数 n（1 ≤ n ≤ 1000）",
        "随后 n 行，第 i 行先读依赖个数 k，再读 k 个前驱节点编号",
        "用入度 + 小根堆做 Kahn 排序，保证输出字典序最小",
        "若无法输出全部节点，说明存在环，输出 cycle",
        "正常时输出 order: 后跟空格分隔的节点编号",
      ],
      starter: `#include <iostream>
#include <vector>
#include <queue>
#include <functional>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::vector<int>> consumers(n);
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

    // TODO: 用入度为 0 的节点初始化小根堆
    // TODO: Kahn 循环，输出拓扑序
    // TODO: 若结果不足 n 个节点，输出 cycle

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <queue>
#include <functional>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::vector<int>> consumers(n);
    std::vector<int> indegree(n, 0);

    for (int node = 0; node < n; ++node) {
        int dependency_count = 0;
        std::cin >> dependency_count;
        for (int j = 0; j < dependency_count; ++j) {
            int dependency = 0;
            std::cin >> dependency;
            consumers[dependency].push_back(node);
            ++indegree[node];
        }
    }

    std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
    for (int node = 0; node < n; ++node) {
        if (indegree[node] == 0) ready.push(node);
    }

    std::vector<int> order;
    order.reserve(n);
    while (!ready.empty()) {
        const int node = ready.top();
        ready.pop();
        order.push_back(node);
        for (int next : consumers[node]) {
            if (--indegree[next] == 0) ready.push(next);
        }
    }

    if (static_cast<int>(order.size()) != n) {
        std::cout << "cycle\\n";
        return 0;
    }

    std::cout << "order:";
    for (int node : order) std::cout << ' ' << node;
    std::cout << '\\n';
    return 0;
}`,
      hint: "把每条「前驱 → 当前节点」的边存进 consumers[前驱]，同时把当前节点入度加一。Kahn 每弹出一个节点，就把它所有后继的入度减一，减到 0 时入堆。",
      success: "你已经能从依赖关系推导出确定的执行顺序，并识别非法图。下一步，看看注意力机制在解码时为什么会被带宽卡住。",
      tests: [
        {
          name: "链式依赖",
          stdin: "4\n0\n1 0\n1 0\n2 1 2\n",
          expected: "order: 0 1 2 3\n",
        },
        {
          name: "并列节点取字典序",
          stdin: "3\n0\n0\n1 1\n",
          expected: "order: 0 1 2\n",
        },
        {
          name: "三节点成环",
          stdin: "3\n1 1\n1 2\n1 0\n",
          expected: "cycle\n",
        },
      ],
    },
  },
  {
    id: "attention",
    trackId: "inference",
    order: 0,
    chapter: "E03 / 注意力机制",
    title: "Attention：QKV、Softmax 与 KV Cache",
    subtitle: "训练时它是 O(S²) 的矩阵乘，解码时它变成带宽受限的访存问题。",
    difficulty: 3,
    minutes: 40,
    tags: ["attention", "KV-cache", "softmax", "memory-bound"],
    objectives: [
      "写出 scaled dot-product attention 并解释 √d_k 的作用",
      "计算 KV Cache 大小并分析 decode 阶段的 roofline",
      "说明 FlashAttention 的在线 Softmax 如何避免物化注意力矩阵",
      "识别 mask、量化与 GQA 带来的数值和工程问题",
    ],
    concepts: [
      {
        type: "p",
        text: "Attention 的核心是 scaled dot-product：Attention(Q,K,V) = softmax(QKᵀ/√d_k)·V。Q 是 S_q×d_k，K 与 V 是 S_k×d_k。每个 query 与所有 key 做点积得到 logits，softmax 归一化成权重，再对 value 加权求和。它本质上是内容寻址的软检索：query 决定「看哪里」，权重决定「取多少」。实际模型里 Q/K/V 由输入分别乘三个投影矩阵得到，输出再过一个投影，四组权重合计 4·d_model² 个参数。batch 维度上还会多一个 B；多头时 d_model 被切成 H 份，每个头独立做同样的运算，最后拼接。没有位置编码时，attention 对 token 顺序是置换等变的——打乱输入，输出只是跟着换位置，所以位置信息必须由 RoPE、ALiBi 或绝对位置嵌入注入。在因果语言模型里，mask 让第 i 行只能看前 i 个 key，训练时一次并行算出所有位置，推理时则随着 token 逐个追加，这也是 prefill 与 decode 分野的根源。",
      },
      {
        type: "p",
        text: "为什么除以 √d_k？若 q、k 各分量独立且方差为 1，点积的方差约为 d_k，logit 的标准差随 √d_k 增长。d_k=128 时 logit 很容易到 10 以上，softmax 进入饱和区：最大项接近 1，其余接近 0，梯度几乎消失；FP16 下 exp 也会溢出。除以 √d_k 把方差拉回 1，等价于给 softmax 一个稳定的温度。以 d_k=64 为例，未缩放时点积的标准差约 8，最大 logit 轻松到 30 以上，exp(30) 已是 1e13 量级；float32 尚能表示，FP16 直接溢出成 inf。工程上常在量化前就把 1/√d_k 乘进 Q，避免中间结果越界。反过来，如果 logits 被压得太扁，softmax 会接近均匀分布，attention 退化成平均池化，所以缩放系数不能拍脑袋改。",
      },
      {
        type: "code",
        title: "单查询 attention：O(S) 内存，不物化 S×S 矩阵",
        code: `double scale = 1.0 / std::sqrt(static_cast<double>(d));
std::vector<double> logits(S);
for (int i = 0; i < S; ++i) {
    double dot = 0.0;
    for (int j = 0; j < d; ++j) dot += q[j] * k[i][j];
    logits[i] = dot * scale;
}

const double max_logit = *std::max_element(logits.begin(), logits.end());
double sum = 0.0;
for (double& x : logits) { x = std::exp(x - max_logit); sum += x; }

std::vector<double> out(d, 0.0);
for (int i = 0; i < S; ++i) {
    const double weight = logits[i] / sum;
    for (int j = 0; j < d; ++j) out[j] += weight * v[i][j];
}`,
      },
      {
        type: "h",
        text: "三种形态：训练、Prefill 与 Decode",
      },
      {
        type: "table",
        headers: ["阶段", "主要计算", "瓶颈", "优化重点"],
        rows: [
          ["训练", "S² 注意力 + 反向传播", "算力 / 显存", "FlashAttention、激活重算"],
          ["Prefill", "S² 的 QKᵀ 与 PV，本质是 GEMM", "算力", "大 batch、tile 并行"],
          ["Decode", "每步 1 个 query，读全部权重与 KV", "HBM 带宽", "GQA、KV 量化、连续 batching"],
        ],
      },
      {
        type: "p",
        text: "自回归解码时，历史 token 的 K/V 不会变化，于是把它们缓存起来，每步只为新 token 计算一组 q/k/v。cache 大小为 2·L·H_kv·d_head·S·bytes·batch：以 Llama-2-7B 为例，32 层、32 个 KV 头、head_dim 128、序列 4096、FP16，单条序列就是 2×32×32×128×4096×2 B ≈ 2 GiB。长上下文之所以吃显存，主要就是这一项。batch=32 时同一模型单是 KV cache 就要 64 GiB，这就是长上下文服务必须上 GQA、分页与量化的直接原因。cache 一旦写入基本只读，除非做前缀共享或撤回；它的布局通常按 [B, H_kv, S, d_head] 组织，以便追加写与按头读取都连续。",
      },
      {
        type: "p",
        text: "decode 是典型的 memory-bound：batch=1 时，每生成一个 token 要把全部权重（7B FP16 约 14 GB）和整段 KV cache 读一遍，却只做约 2P 次浮点运算，算术强度接近 1 FLOP/byte，远低于硬件的 ops/byte 拐点。因此吞吐由 HBM 带宽决定；增大 batch 能摊薄权重读取、提高吞吐，但会拉长单请求延迟。以 3.35 TB/s 的 HBM 为例，读 14 GB 权重的理论下界约 4 ms/token，这还没算 KV cache 与 kernel 启动；把 batch 提到 32，权重只读一遍就摊到 32 个 token 上。序列很长时，KV cache 的读取量会反超权重，成为新的大头，这也是长上下文 decode 越来越慢的原因。roofline 给出的只是上界，实际还要叠加 kernel launch、采样与框架调度，端到端往往比理论值差 20%–50%。",
      },
      {
        type: "code",
        title: "多头：每个 head 独立 attention 后拼接",
        code: `// x: [S, d_model]，d_head = d_model / H
for (int h = 0; h < H; ++h) {
    const int offset = h * d_head;
    for (int s = 0; s < S; ++s) {
        for (int t = 0; t < S; ++t) {
            double score = 0.0;
            for (int j = 0; j < d_head; ++j)
                score += q[s][offset + j] * k[t][offset + j];
            score *= 1.0 / std::sqrt(static_cast<double>(d_head));
            // 每个 head 独立 softmax，最后按 head 维拼接
        }
    }
}`,
      },
      {
        type: "h",
        text: "FlashAttention 与在线 Softmax",
      },
      {
        type: "p",
        text: "朴素实现要物化 S×S 的注意力矩阵，长上下文下这就是几十 MB 的读写。FlashAttention 按 tile 流式计算：维护 running max m 与 running sum l，每来一个 K/V block，先用新的最大值重标定已累积的输出，再加权累加。显存从 O(S²) 降到 O(S)，HBM 往返大幅减少。数学上与原式等价，但加法顺序改变，结果会有微小差异。它把 Q、K、V 切成能放进 SRAM 的 tile，外层按 K/V 分块循环，内层做完点积立刻做 softmax 与加权，注意力矩阵从不落到 HBM；反向传播则用重算代替保存，用算力换显存。IO 复杂度从 O(S²) 降到接近 O(S²·d²/M)，M 是 SRAM 大小，所以长序列收益最明显。分块大小要匹配 SRAM：太大放不下，太小则重算与循环开销上升，通常由 autotune 按 head_dim 与 dtype 选择。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "mask 的数值陷阱",
        text: "padding mask 与 causal mask 常用一个很大的负数填充 logits。用 -1e9 而不是 -inf，是为了避免 -inf 参与减法后产生 NaN；但如果一整行都被 mask（例如 padding query），softmax 的分母仍是 0，会得到 NaN，需要显式把输出置 0。FP16 下 -1e9 会直接溢出成 -inf，mask 的写法要按 dtype 区分。推理时还可以选择「加 mask」还是「直接跳过被 mask 的 block」：前者实现简单，后者能省掉整块无效计算，FlashAttention 的 causal 版本就靠跳过上三角 block 拿到近 2× 的加速。",
      },
      {
        type: "list",
        items: [
          "为什么 decode 阶段 batch 增大会提升吞吐，却可能让单请求延迟变差？",
          "GQA / MQA 如何改变 KV cache 的体积与带宽？",
          "FlashAttention 的在线 softmax 如何保证与原式等价？",
          "KV cache 量化到 int8 后，误差为什么会随序列变长而累积？",
          "causal mask 与 KV cache 的偏移如何对齐？",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "MQA / GQA：用共享换带宽" },
      {
        type: "p",
        text: "MHA 每个头都有独立的 K/V，cache 体积与头数成正比。MQA 让所有头共享一组 K/V，GQA 把头分成 G 组、组内共享，cache 降为 1/G。代价是键值表达能力的折中，但 decode 的带宽瓶颈通常比精度更痛，因此 GQA 已成为长上下文模型的默认配置。推理引擎需要为不同的 H_kv 准备不同的 kernel 与 cache 布局。MQA 更激进，所有头共享一组 KV，带宽最省但精度折损也最大，多见于早期的推理优化方案。以 Llama-2-70B 为例，它用 8 组 GQA 把 64 个头的 KV 压到 8 组，cache 直接降到 1/8，这也是 70B 能在单机多卡上跑长上下文的关键之一。分组数越少越省带宽，但键值表达越受限，需要在训练阶段就确定，推理时无法临时改变。",
      },
      {
        type: "p",
        text: "PagedAttention 则把 KV cache 当虚拟内存来管：请求的序列长度事先未知，按最大长度预分配会造成巨大内部碎片，于是把 cache 切成固定大小的 block（如 16 个 token），用页表把逻辑位置映射到物理 block，按需分配、可共享前缀。代价是 kernel 要读页表做 gather，访存不再连续；实现上要把 block table 放进 shared memory 或常量内存。按 2048 最大长度预分配、实际只用了 300 个 token 时，浪费接近 85%；分页后按 block 追加，浪费被压到最后一个 block 以内，还能让相同前缀的请求共享物理页。",
      },
      {
        type: "table",
        headers: ["优化手段", "收益", "代价"],
        rows: [
          ["MQA / GQA", "KV cache 降为 1/H 或 1/G", "表达能力略降，通常需重训或微调"],
          ["PagedAttention", "消除预分配碎片，支持前缀共享", "页表 gather，访存不连续"],
          ["KV cache 量化", "带宽与显存减半（int8）", "误差随序列累积，需校准"],
          ["滑动窗口 / 稀疏", "长序列计算量下降", "丢失远距离信息"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "KV cache 量化的累积误差",
        text: "K/V 逐 token 写入，量化误差不会像权重那样被一次反量化吸收，而是随注意力累加。per-head 或 per-channel scale、以及对 outlier 通道的保护，通常比单纯 per-tensor 更稳；上线前要在长序列上做端到端回归。",
      },
      {
        type: "p",
        text: "长上下文还有另一条路：把 O(S²) 换成线性或稀疏注意力。滑窗注意力只看最近 W 个 token，复杂度 O(S·W)；线性注意力用核函数近似 softmax，把复杂度降到 O(S·d²)。它们牺牲的是精确的全局检索能力，工程上常与完整 attention 混用，按层或按头分配。以 32k 上下文为例，完整 attention 的分数矩阵有 10 亿级元素，哪怕只算一次也放不下；滑窗把每个 query 的视野限制在 W，复杂度随 S 线性增长，代价是跨窗口的信息只能靠多层间接传递。",
      },
    ],
    quiz: [
      {
        q: "decode 阶段 batch=1 时，attention 的主要瓶颈是？",
        options: ["浮点算力", "HBM 带宽", "PCIe 带宽", "编译时间"],
        answer: 1,
        explanation:
          "每步只处理一个 token，权重与 KV cache 的读取量远大于计算量，算术强度极低，属于 memory-bound。",
      },
      {
        q: "Llama-2-7B（32 层、32 个 KV 头、head_dim 128、FP16）单序列 4096 token 的 KV cache 约为？",
        options: ["0.5 GiB", "1 GiB", "2 GiB", "8 GiB"],
        answer: 2,
        explanation:
          "2×32×32×128×4096×2 B = 2 GiB。公式是 2·L·H_kv·d_head·S·bytes，乘 2 是因为 K 与 V 各一份。",
      },
    ],
    interview: [
      {
        q: "为什么同样参数量，长上下文的首 token 延迟和每 token 延迟表现完全不同？",
        a: "prefill 一次处理 S 个 token，计算是 O(S²) 的 GEMM，compute-bound；decode 每步只处理一个 token，却要读全部权重和 KV cache，memory-bound。前者吃算力，后者吃带宽，所以优化手段不同：prefill 靠并行与 FlashAttention，decode 靠 batching、GQA 与 KV 量化。",
      },
      {
        q: "FlashAttention 不改变数学结果，为什么仍可能与朴素实现有数值差异？",
        a: "在线 softmax 用分块递推和重标定，改变了加法顺序并多次计算 exp，舍入路径不同；分块大小、是否 FP16 累加也会影响结果。差异通常在 1e-3 量级，测试应使用相对容差，而不是逐 bit 比较。",
      },
    ],
    exercise: {
      title: "单查询 attention",
      brief:
        "对一个 query 和两个 key 计算 scaled dot-product attention：输出归一化权重，以及加权后的 value 向量。",
      requirements: [
        "读取维度 d",
        "读取 query 的 d 个 double",
        "依次读取 2 个 key（各 d 个）与 2 个 value（各 d 个）",
        "logits = dot(q, k) / √d，用减去最大值的稳定 softmax",
        "第一行输出 weights: 后跟 4 位小数的两个权重，第二行输出 value: 后跟 3 位小数的 d 个分量",
      ],
      starter: `#include <iostream>
#include <vector>
#include <cmath>
#include <iomanip>
#include <algorithm>

int main() {
    int d = 0;
    std::cin >> d;

    std::vector<double> q(d);
    for (double& value : q) std::cin >> value;

    std::vector<std::vector<double>> keys(2, std::vector<double>(d));
    for (int i = 0; i < 2; ++i)
        for (double& value : keys[i]) std::cin >> value;

    std::vector<std::vector<double>> values(2, std::vector<double>(d));
    for (int i = 0; i < 2; ++i)
        for (double& value : values[i]) std::cin >> value;

    // TODO: 计算两个 logits = dot(q, k) / sqrt(d)
    // TODO: 减去最大值后取 exp，归一化得到两个权重
    // TODO: 按权重对 value 加权求和并输出

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <cmath>
#include <iomanip>
#include <algorithm>

int main() {
    int d = 0;
    std::cin >> d;

    std::vector<double> q(d);
    for (double& value : q) std::cin >> value;

    std::vector<std::vector<double>> keys(2, std::vector<double>(d));
    for (int i = 0; i < 2; ++i)
        for (double& value : keys[i]) std::cin >> value;

    std::vector<std::vector<double>> values(2, std::vector<double>(d));
    for (int i = 0; i < 2; ++i)
        for (double& value : values[i]) std::cin >> value;

    const double scale = 1.0 / std::sqrt(static_cast<double>(d));
    double logits[2] = {0.0, 0.0};
    for (int i = 0; i < 2; ++i) {
        double dot = 0.0;
        for (int j = 0; j < d; ++j) dot += q[j] * keys[i][j];
        logits[i] = dot * scale;
    }

    const double max_logit = std::max(logits[0], logits[1]);
    const double e0 = std::exp(logits[0] - max_logit);
    const double e1 = std::exp(logits[1] - max_logit);
    const double sum = e0 + e1;
    const double w[2] = {e0 / sum, e1 / sum};

    std::cout << std::fixed;
    std::cout << "weights:" << std::setprecision(4) << ' ' << w[0] << ' ' << w[1] << '\\n';
    std::cout << "value:" << std::setprecision(3);
    for (int j = 0; j < d; ++j) {
        std::cout << ' ' << w[0] * values[0][j] + w[1] * values[1][j];
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "先算两个点积再乘 1/√d。稳定 softmax 的关键是先求 max(logits) 并整体减掉，这样 exp 的最大值是 1，不会溢出。",
      success: "你手写了一遍 attention 的数值路径。接下来处理推理引擎里更底层的问题：内存怎么复用、峰值怎么算。",
      tests: [
        {
          name: "正交 key，权重分化",
          stdin: "2\n1 0\n1 0\n0 1\n10 0\n0 10\n",
          expected: "weights: 0.6698 0.3302\nvalue: 6.698 3.302\n",
        },
        {
          name: "相同 key，权重均分",
          stdin: "2\n1 1\n1 1\n1 1\n2 4\n6 8\n",
          expected: "weights: 0.5000 0.5000\nvalue: 4.000 6.000\n",
        },
        {
          name: "大 logit 防溢出",
          stdin: "1\n100\n1\n0\n5\n7\n",
          expected: "weights: 1.0000 0.0000\nvalue: 5.000\n",
        },
      ],
    },
  },
  {
    id: "memory-planner",
    trackId: "inference",
    order: 0,
    chapter: "E04 / 内存规划",
    title: "内存规划：生命周期、Arena 与峰值",
    subtitle: "推理的显存不是被权重吃光的，很多时候是被激活的峰值吃光的。",
    difficulty: 3,
    minutes: 36,
    tags: ["memory", "arena", "lifetime", "peak"],
    objectives: [
      "用区间模型描述张量生命周期并计算峰值",
      "解释 arena / bump 分配器如何消除碎片与锁开销",
      "分析对齐、复用与 in-place 的约束",
      "估算权重、激活与 workspace 的内存预算",
    ],
    concepts: [
      {
        type: "p",
        text: "张量的生命周期从生产它的算子开始，到最后一个消费者结束，可以写成半开区间 [start, end)。推理图是 DAG，张量一旦不再被任何节点引用，就可以释放或复用。权重是常量，生命周期覆盖整个推理过程，通常放在独立的常量区，不参与激活内存的复用。引用计数是生命周期的运行时表达：每个消费者持有一份引用，消费完减一，归零即可释放；静态规划则在编译期把这份信息直接算成 offset。",
      },
      {
        type: "p",
        text: "峰值内存是任意时刻活跃张量字节数之和的最大值，而不是所有中间张量之和。两个生命周期不相交的张量可以共享同一块内存，因此峰值取决于执行顺序与复用策略。工程上先用扫描线算出理论上界，再用 offset 分配逼近它。举个具体的例子：三个张量分别 100、200、300 字节，若前两个不重叠、第三个与两者都重叠，峰值可能是 500 而不是 600，省下的正是「复用」的空间。真实模型里激活的形状差异很大，按大小降序分配通常比按拓扑序分配更容易逼近下界。",
      },
      {
        type: "code",
        title: "扫描线：半开区间下的峰值",
        code: `struct Event { long long time; long long delta; };

std::vector<Event> events;
for (const Tensor& t : tensors) {
    events.push_back({t.start, +t.bytes});
    events.push_back({t.end, -t.bytes});
}
std::sort(events.begin(), events.end(), [](const Event& a, const Event& b) {
    if (a.time != b.time) return a.time < b.time;
    return a.delta < b.delta;   // 同一时刻先释放，再分配
});

long long live = 0, peak = 0;
for (const Event& e : events) {
    live += e.delta;
    peak = std::max(peak, live);
}`,
      },
      {
        type: "table",
        headers: ["策略", "分配成本", "碎片", "适用场景"],
        rows: [
          ["malloc / free", "高（元数据、锁）", "外部碎片", "通用、生命周期不规则"],
          ["slab / size class", "低", "内部碎片", "固定大小对象"],
          ["arena bump", "极低（指针加法）", "只有内部对齐浪费", "整轮推理、可整体 reset"],
          ["offset 复用", "零分配", "需离线求解", "静态图、固定 shape"],
          ["常量区", "加载时一次", "无", "权重、bias"],
        ],
      },
      {
        type: "p",
        text: "arena 在启动时一次性分配一大块虚拟内存，分配就是 bump 指针加法，释放只有整体 reset。它没有 free list、没有逐块元数据、也没有锁竞争，特别适合「一次请求一轮生命周期」的推理。多线程下每个线程要有独立 arena，或用原子 bump，否则会互相踩踏。arena 的代价是峰值必须提前估准，估小了只能整块扩容。扩容意味着整块拷贝与指针失效，代价极高，所以更稳的做法是启动时按最大 bucket 预留 20% 余量，运行时只做 reset，把内存增长挡在请求路径之外。",
      },
      {
        type: "p",
        text: "把张量看成区间，给每个区间分配 offset，要求重叠的区间不共享字节，这等价于区间图着色。经典做法是按大小降序做 best-fit，或按拓扑序做贪心；同时活跃的集合构成一个 clique，其总大小是峰值的下界。实际引擎还会把对齐、dtype 与生命周期一起纳入，形状固定时可以把方案离线算好写进模型。best-fit 的直觉是「把张量塞进最合适的洞」，但离线场景更常用按大小排序的贪心，因为结果可预测、易验证，也方便复现峰值数字。贪心不保证最优，但配合按大小降序，实测通常只比理论峰值高几个百分点。若两个张量大小相同、生命周期相邻，直接复用同一 offset 还能提高 TLB 命中率。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "in-place 复用不是免费的",
        text: "读改写同一块内存时，若输入还被其他消费者使用就会出错；卷积 / GEMM 的 in-place 还可能破坏 tile 内的读写顺序。必须由引用计数与算子契约共同保证安全，不能只看「形状一样」就复用。",
      },
      {
        type: "h",
        text: "对齐、碎片与 size class",
      },
      {
        type: "p",
        text: "SIMD 与 NPU 常要求 64/128/256 字节对齐，不对齐会走慢路径甚至直接报错。对齐本身制造内部碎片：每个张量最多浪费 alignment−1 字节，张量越多浪费越大。按 size class 向上取整能降低管理成本，但会让小张量占用更大的块。碎片监控要看 RSS 与 arena 水位，而不是只看单次分配。以 64 字节对齐、请求 100 字节为例，实际占用 128 字节，浪费 28%；大量小张量时这种浪费会迅速累积，必要时要把小张量合并成一个大 buffer。对齐值也不是越大越好：64 字节适配大多数 SIMD，256 字节以上只对特定 NPU 有意义，盲目加大会浪费内存。对齐还会影响 DMA：NPU 的搬运指令常要求源地址与长度都对齐，否则要拆成多次拷贝，带宽直接减半。",
      },
      {
        type: "p",
        text: "内存预算 = 权重（参数量 × 位宽 / 8）+ 激活峰值（随 batch、序列长度、分辨率增长）+ workspace（卷积、attention、排序的临时 buffer）+ 框架与运行时开销。端侧还要给系统留余量，否则会被 LMK 直接杀掉。做预算时按最坏 shape 估，并留 15%–20% 的安全边际。以 7B 模型 FP16 为例，权重约 14 GB，int8 后降到 7 GB，但激活峰值基本不变，所以量化对总内存的收益取决于权重占比；端侧模型往往权重占大头，收益更明显。workspace 也常被忽略：某些卷积算法需要几倍于输出的临时空间，峰值会在那一层突然抬高，预算时必须单独列项。",
      },
      {
        type: "code",
        title: "bump arena：分配是加法，释放是归零",
        code: `class Arena {
public:
    explicit Arena(std::size_t bytes) : buffer_(bytes) {}

    void* allocate(std::size_t bytes, std::size_t alignment = 64) {
        const std::size_t aligned = (offset_ + alignment - 1) & ~(alignment - 1);
        if (aligned + bytes > buffer_.size()) return nullptr;
        void* ptr = buffer_.data() + aligned;
        offset_ = aligned + bytes;
        return ptr;
    }

    void reset() { offset_ = 0; }   // 整轮推理结束，一次性回收

private:
    std::vector<std::byte> buffer_;
    std::size_t offset_ = 0;
};`,
      },
      {
        type: "list",
        items: [
          "如何证明两个张量可以复用同一块内存？",
          "in-place 复用在什么情况下会读到脏数据？",
          "arena 的峰值估小了，有哪几种处理方式？",
          "动态 shape 下如何避免反复扩容？",
          "内存碎片导致的 RSS 上涨怎么定位？",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "拓扑序重排降低峰值" },
      {
        type: "p",
        text: "依赖允许时，先执行能尽早释放大张量的分支，可以把「两路并行」的峰值压成「串行」。这是带资源约束的调度问题，精确解是 NP-hard；工程上用启发式：按张量剩余生命周期、后继数量、释放收益排序，再局部交换验证。重排不能改变语义，但会改变 cache 行为，需要同时看延迟。验证方法是重排后重跑峰值与精度，并确认没有张量被提前释放。",
      },
      {
        type: "p",
        text: "多流并发时，不同请求的激活不能共用同一 offset，否则会互相覆盖。常见做法是每请求一个 arena，或按 stream 分区，并用 event 同步生命周期；权重与常量区则全局共享、只读。并发度越高，预留的内存越多，需要在吞吐与显存之间取平衡。每请求 arena 的缺点是预留多、复用少；按 stream 分区则能在并发与内存之间折中，适合中等并发。",
      },
      {
        type: "table",
        headers: ["手段", "峰值收益", "风险"],
        rows: [
          ["生命周期复用", "高（常达 30%–50%）", "复用错误会读脏数据"],
          ["拓扑序重排", "中", "改变 cache 行为与延迟"],
          ["in-place", "中", "读写 hazard，需要算子契约"],
          ["权重量化", "高（int8 约 4×）", "精度损失"],
          ["分块 / offload", "高", "额外拷贝与同步"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "长稳测试要看 RSS",
        text: "单次推理的内存曲线正常，不代表服务稳定。反复请求后 RSS 不回落，可能是 arena 只增不减、缓存未清理或碎片累积。用 heaptrack / massif 观察分配栈，并在压测前后对比水位。",
      },
      {
        type: "p",
        text: "动态 shape 的预留策略有三种：按最大 shape 一次预留（浪费但稳定）、按需增长（省内存但抖动）、bucket 化（几档固定 shape，各配一份 plan）。端侧通常选 bucket，服务端选按需增长加上限保护。无论哪种，都要给 OOM 一条明确的降级路径。",
      },
    ],
    quiz: [
      {
        q: "两个张量的生命周期分别是 [0,10) 与 [10,20)，它们能否复用同一块内存？",
        options: [
          "不能，时间上相邻",
          "可以，半开区间没有交集",
          "只有大小相同才可以",
          "取决于对齐方式",
        ],
        answer: 1,
        explanation:
          "半开区间 [0,10) 与 [10,20) 没有交集，第 10 个时刻前者已释放，可以安全复用同一块内存。",
      },
      {
        q: "arena 分配器相对 malloc 的核心优势是？",
        options: [
          "支持任意顺序 free",
          "分配只是指针加法、整轮 reset，无逐块元数据与锁竞争",
          "一定比 malloc 省内存",
          "自动处理 NUMA",
        ],
        answer: 1,
        explanation:
          "arena 用 bump 指针分配、整体 reset 回收，牺牲了单独 free 的能力，换来极低的分配开销与可预测的内存布局。",
      },
    ],
    interview: [
      {
        q: "推理服务第一次请求的延迟明显高于后续，为什么？",
        a: "首次请求要加载权重、建立页表、触发 arena 的 mmap 与 page fault、完成 kernel 首次编译或 JIT、预热缓存；后续请求复用已分配内存与已编译 kernel。工程上用 warmup 请求把这些一次性成本前置，并监控首帧与稳态的差值。",
      },
      {
        q: "不改模型的前提下，如何降低激活峰值？",
        a: "复用生命周期不相交的 buffer、调整拓扑序让大张量尽早释放、对 attention / 卷积分块避免物化中间矩阵、必要时把部分张量 offload 到 CPU。每种手段都要用峰值测量和端到端精度回归验证，不能只看单层。",
      },
    ],
    exercise: {
      title: "扫描张量区间求峰值内存",
      brief:
        "给定若干张量的生命周期 [start, end) 与字节数，计算任意时刻活跃内存的峰值，以及所有张量大小之和。",
      requirements: [
        "读取张量个数 n（1 ≤ n ≤ 100000）",
        "随后 n 行，每行读取 start、end、size 三个整数，满足 end > start、size ≥ 0",
        "区间按半开 [start, end) 处理，同一时刻先释放再分配",
        "输出 peak: <峰值字节数> 与 total: <所有 size 之和> 两行",
        "所有累加使用 long long，避免溢出",
      ],
      starter: `#include <iostream>
#include <vector>
#include <algorithm>

struct Event {
    long long time;
    long long delta;
};

int main() {
    int n = 0;
    std::cin >> n;

    std::vector<Event> events;
    events.reserve(static_cast<std::size_t>(n) * 2);
    long long total = 0;

    for (int i = 0; i < n; ++i) {
        long long start = 0, end = 0, size = 0;
        std::cin >> start >> end >> size;
        // TODO: 累加 total，并生成 +size / -size 两个事件
    }

    // TODO: 按时间排序；同一时刻先处理负 delta
    // TODO: 扫描事件，维护 live 与 peak

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <algorithm>

struct Event {
    long long time;
    long long delta;
};

int main() {
    int n = 0;
    std::cin >> n;

    std::vector<Event> events;
    events.reserve(static_cast<std::size_t>(n) * 2);
    long long total = 0;

    for (int i = 0; i < n; ++i) {
        long long start = 0, end = 0, size = 0;
        std::cin >> start >> end >> size;
        total += size;
        events.push_back({start, +size});
        events.push_back({end, -size});
    }

    std::sort(events.begin(), events.end(), [](const Event& a, const Event& b) {
        if (a.time != b.time) return a.time < b.time;
        return a.delta < b.delta;  // 同一时刻先释放，再分配
    });

    long long live = 0;
    long long peak = 0;
    for (const Event& event : events) {
        live += event.delta;
        peak = std::max(peak, live);
    }

    std::cout << "peak: " << peak << '\\n';
    std::cout << "total: " << total << '\\n';
    return 0;
}`,
      hint: "每个张量产生 +size（start）和 -size（end）两个事件。排序时同一时间戳让负 delta 排前面，这样相邻区间 [0,10) 与 [10,20) 不会被误判为重叠。",
      success: "你能用扫描线量化峰值，也就理解了「复用」的边界。下一步，把这张图真正跑在多核上。",
      tests: [
        {
          name: "部分重叠",
          stdin: "2\n0 10 100\n5 15 200\n",
          expected: "peak: 300\ntotal: 300\n",
        },
        {
          name: "首尾相接不复用峰值",
          stdin: "2\n0 5 100\n5 10 50\n",
          expected: "peak: 100\ntotal: 150\n",
        },
        {
          name: "完全嵌套",
          stdin: "2\n0 10 100\n2 6 300\n",
          expected: "peak: 400\ntotal: 400\n",
        },
      ],
    },
  },
  {
    id: "runtime-threads",
    trackId: "inference",
    order: 0,
    chapter: "E05 / 运行时调度",
    title: "推理线程池：任务划分、绑核与尾延迟",
    subtitle: "平均延迟好看不难，难的是 P99 也好看。",
    difficulty: 3,
    minutes: 38,
    tags: ["thread-pool", "affinity", "NUMA", "tail-latency"],
    objectives: [
      "设计固定 worker 的推理线程池与任务划分策略",
      "解释绑核、NUMA 与大小核调度对延迟的影响",
      "分析吞吐与尾延迟之间的权衡",
      "用贪心 / LPT 模型评估负载均衡",
    ],
    concepts: [
      {
        type: "p",
        text: "推理线程池通常是固定 worker 加任务队列：主线程按算子提交任务，worker 从队列取任务执行，最后 fork-join 汇合。每算子创建线程的代价在几十微秒量级，还会带来调度抖动；固定池能预热、绑核、控制队列长度与优先级。代价是要自己管理任务生命周期与异常，不能让异常穿过线程边界。队列要有界，否则请求堆积时内存暴涨；有界队列配合拒绝或降级，是服务端过载保护的基本手段。条件变量与原子等待各有取舍：前者省 CPU 但有唤醒延迟，后者延迟低但空转会烧核。",
      },
      {
        type: "p",
        text: "任务划分决定并行效率：GEMM 按输出行或列分块，卷积按输出通道或空间 tile 分，elementwise 按连续区间分。粒度过细，调度与原子操作的开销占比升高；粒度过粗，最后一个大任务会让其他核空转。经验是单任务至少几十微秒，且块数最好是核数的几倍，便于动态均衡。划分时还要考虑 false sharing：两个线程写同一缓存行的不同元素，会互相使缓存行失效，按 64 字节边界切分能避免大部分问题。还要避免伪依赖：把只读输入与输出区间分开，编译器和硬件才能放心地重叠执行。另一种做法是每个线程写自己的局部缓冲区，最后再合并，牺牲一点内存换掉争用。",
      },
      {
        type: "code",
        title: "动态分块 parallel_for（原子取块）",
        code: `void parallelFor(int begin, int end, int workers,
                 const std::function<void(int, int)>& body) {
    std::atomic<int> next{begin};
    constexpr int kChunk = 8;   // 每块的迭代数，按任务粒度调

    std::vector<std::thread> pool;
    for (int w = 0; w < workers; ++w) {
        pool.emplace_back([&] {
            for (;;) {
                const int start = next.fetch_add(kChunk, std::memory_order_relaxed);
                if (start >= end) break;
                body(start, std::min(start + kChunk, end));
            }
        });
    }
    for (std::thread& t : pool) t.join();
}`,
      },
      {
        type: "p",
        text: "静态均分在形状规则、耗时可预测时够用；不规则负载（稀疏、变长序列、depthwise）需要动态队列或 work stealing。贪心 LPT（先排最长任务）能把 makespan 控制在 4/3 最优解以内；在线服务更常用共享队列，因为任务到达时间不可预知。LPT 需要预先知道任务时长，在线场景只能用历史均值估计；估计偏差大时，动态队列更稳，因为它按实际完成情况再分配。任务耗时的方差越大，动态调度的收益越明显；方差很小时，静态均分的开销更低。",
      },
      {
        type: "h",
        text: "绑核与大小核",
      },
      {
        type: "p",
        text: "绑核用 sched_setaffinity / pthread_setaffinity_np 把线程固定到 CPU，减少迁移导致的 cache 失效与跨核同步。Android 的 big.LITTLE 上，大核算力高但数量少，小核省电；把计算线程绑到大核、把 IO 与低优先级任务留给小核，能显著降低 P99。但绑死在小核或绑到被限频的核上会适得其反，需要按 SoC 拓扑与负载动态选择：CPU 拓扑可从 /sys/devices/system/cpu/cpu*/topology 读取，大小核的 max freq 差异可达 2–3 倍，绑错核等于自废武功。绑核之后还要看频率，小核跑满也可能不如大核半速，选核要看真实 perf 而不是核编号。",
      },
      {
        type: "p",
        text: "NUMA 机器上，跨节点访问内存的延迟约为本地的 1.5–2 倍，带宽也受限。原则是 first-touch：哪个线程先写页，页就分配在哪个节点；再把线程绑到同一节点，避免远端访问。容器里 cpuset 与 numactl 配错，会让「加了 32 核」的性能反而下降。first-touch 的一个实际后果是：主线程分配、worker 线程写入的内存，页可能全落在主线程所在节点，worker 反而全程远端访问，所以分配与写入最好由同一个线程完成。容器里如果只给了 cpuset 没给 membind，页仍可能落在错误的节点上。跨节点带宽也受互联拓扑影响：同一 NUMA 域内走 UPI / Infinity Fabric，跨域要走更远的跳数。",
      },
      {
        type: "table",
        headers: ["手段", "吞吐", "平均延迟", "P99", "备注"],
        rows: [
          ["增大 batch", "↑↑", "↑", "↑↑", "摊薄权重复用"],
          ["固定线程池", "↑", "↓", "↓", "避免创建销毁"],
          ["绑核 + 隔离", "↑", "↓", "↓↓", "减少迁移与抢占"],
          ["动态队列", "↑", "→", "↓", "负载更均衡"],
          ["超线程 / 超订", "↑ 或 ↓", "→", "↑", "共享执行单元"],
        ],
      },
      {
        type: "p",
        text: "尾延迟的成因很多：调度抖动、其他进程抢占、内存回收、锁竞争、NUMA 远端访问、CPU 降频。降低 P99 要靠隔离（CPU 预留、cgroup）、无锁队列、避免运行时分配、预热与固定优先级。压测必须报告 P50 / P99 / P999 与超时率，并用直方图而不是平均值来看尾延迟；至少覆盖十万次请求，区分冷启动与稳态，否则数字会骗人。测量本身也会扰动系统：高频打点、日志与 tracing 都可能制造长尾，先确认观测工具不是瓶颈。如果尾延迟来自锁，先把锁换成无锁队列或分段锁；如果来自分配，就把热路径上的 new 全部移到池里。",
      },
      {
        type: "code",
        title: "绑核：pthread_setaffinity_np",
        code: `#include <pthread.h>
#include <sched.h>

void pinToCpu(int cpu) {
    cpu_set_t set;
    CPU_ZERO(&set);
    CPU_SET(cpu, &set);
    pthread_setaffinity_np(pthread_self(), sizeof(set), &set);
}
// Android 上还要考虑 big.LITTLE：大核编号通常更大，
// 但具体拓扑要以 /sys/devices/system/cpu/cpu*/cpufreq 为准。`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "线程数不是越多越好",
        text: "超过物理核数会引入上下文切换与 cache 抖动；超线程共享执行单元，计算密集场景可能反而更慢；大小核混跑时，最慢的核会决定 makespan。线程数应从物理核数起步，用真实负载扫描确定。",
      },
      {
        type: "list",
        items: [
          "P99 突然变差但均值正常，怎么排查？",
          "为什么推理框架不用 std::async？",
          "work stealing 适合什么负载？代价是什么？",
          "false sharing 如何影响任务队列？",
          "动态 batching 如何权衡吞吐与延迟？",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "work stealing 的代价" },
      {
        type: "p",
        text: "每个 worker 维护自己的 deque，本地 push/pop 无竞争，空闲时从别人尾部偷任务。它能自动均衡不规则负载，但偷取会破坏 cache 局部性，任务必须可被任意线程执行；deque 的无锁实现还要处理 ABA 与内存回收。硬实时场景通常不用它，因为偷取时机不可控。偷取粒度也要调：偷得太细，同步开销超过任务本身；偷得太粗，均衡效果差，通常按任务平均耗时的 1/4 到 1/2 设块大小。",
      },
      {
        type: "p",
        text: "并发任务的队列通常用环形缓冲实现：单生产者单消费者只需 acquire/release 就够了；多生产者需要 CAS 循环，并小心 ABA。任务队列最常见的性能杀手是 false sharing：head 与 tail 落在同一缓存行，两个核互相使缓存行失效，吞吐可能掉一个数量级。用 alignas(64) 把热点字段分开，是最便宜的优化。",
      },
      {
        type: "table",
        headers: ["策略", "适用场景", "调度开销", "尾延迟"],
        rows: [
          ["静态均分", "形状固定、耗时可预测", "几乎为零", "低"],
          ["动态队列", "任务不均匀、在线服务", "原子操作", "较低"],
          ["work stealing", "不规则、递归任务", "偷取与同步", "中"],
          ["LPT 贪心", "离线批处理", "排序", "取决于最大任务"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "并发 bug 不会稳定复现",
        text: "多线程问题可能只在特定交错下出现。靠「跑一万次没崩」不可靠，应该用 TSan、压力测试、确定性调度与注入延迟来复现，并检查所有共享状态的同步契约。内存序用错不会编译报错，只会在特定 CPU 上偶发，形式化检查往往比反复压测更有效。",
      },
      {
        type: "p",
        text: "动态 batching 用时间窗把多个请求聚成一批，提高权重复用与吞吐，但会增加排队延迟。延迟敏感的场景要限制最大 batch 与最长等待时间，并给不同优先级请求分队列；批内填充（padding）也会浪费算力，变长序列要用 packing 或分桶。等待窗口通常设 1–5 ms，超过用户可感知的延迟阈值就得不偿失；优先级队列可以让短请求先走，避免被大 batch 拖住。",
      },
    ],
    quiz: [
      {
        q: "8 核机器上把推理线程池设为 16 个 worker，最可能的结果是？",
        options: [
          "吞吐翻倍",
          "上下文切换与 cache 抖动增加，吞吐未必提升且尾延迟变差",
          "内存占用减半",
          "自动完成绑核",
        ],
        answer: 1,
        explanation:
          "线程数超过物理核数只会增加切换与缓存争用；计算密集的推理任务无法从超订中获得额外并行度，反而让 P99 变差。",
      },
      {
        q: "关于 NUMA，哪项正确？",
        options: [
          "跨节点访问总是更快",
          "线程与内存处在同一节点可降低访问延迟",
          "NUMA 只影响磁盘 IO",
          "first-touch 会把页随机分配到各节点",
        ],
        answer: 1,
        explanation:
          "本地节点访问延迟更低；first-touch 让页分配在首次写入它的线程所在节点，因此线程绑核与内存分配顺序要配合。",
      },
    ],
    interview: [
      {
        q: "P99 突然变差但平均延迟正常，你怎么排查？",
        a: "先确认是否周期性（日志、监控采集、GC、其他进程），再看 CPU 是否被限频或迁移、是否跨 NUMA、是否有锁竞争与运行时分配；用 perf sched、eBPF 看调度延迟，再用绑核、隔离、预热逐项排除。平均值正常说明大多数请求没受影响，问题更可能出在偶发的长尾事件。",
      },
      {
        q: "为什么推理框架偏好固定大小线程池，而不是 std::async？",
        a: "std::async 的线程创建策略由实现决定，可能每次起新线程，数量不可控，容易 oversubscription；固定池能预热、绑核、控制队列与优先级，避免运行时创建销毁的开销，延迟更可预测。另外，池内可以统一捕获任务异常，也不会出现 std::async 的 future 析构时隐式阻塞这类难以察觉的行为。",
      },
    ],
    exercise: {
      title: "贪心任务调度与 makespan",
      brief:
        "有 k 个 worker 和 n 个按顺序到达的任务，每个任务分配给当前负载最小的 worker（平局取编号最小），输出最终 makespan 与各 worker 负载。",
      requirements: [
        "读取任务数 n 与 worker 数 k（1 ≤ k ≤ 64）",
        "读取 n 个非负整数表示任务时长",
        "按输入顺序，把每个任务交给当前负载最小的 worker，平局取编号最小者",
        "第一行输出 makespan: <最大负载>",
        "第二行输出 loads: 后跟空格分隔的 k 个 worker 负载",
      ],
      starter: `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    int n = 0, k = 0;
    std::cin >> n >> k;

    std::vector<long long> load(k, 0);
    for (int i = 0; i < n; ++i) {
        long long task = 0;
        std::cin >> task;
        // TODO: 找到当前负载最小的 worker（平局取编号最小）
        // TODO: 把 task 累加到该 worker
    }

    // TODO: 计算 makespan
    // TODO: 输出 makespan 与 loads
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    int n = 0, k = 0;
    std::cin >> n >> k;

    std::vector<long long> load(k, 0);
    for (int i = 0; i < n; ++i) {
        long long task = 0;
        std::cin >> task;
        const auto worker = std::min_element(load.begin(), load.end());
        *worker += task;
    }

    const long long makespan =
        k == 0 ? 0 : *std::max_element(load.begin(), load.end());
    std::cout << "makespan: " << makespan << '\\n';
    std::cout << "loads:";
    for (long long value : load) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "std::min_element 返回第一个最小元素，正好满足「平局取编号最小」。makespan 就是所有 worker 负载的最大值，用 long long 累加。",
      success: "你能把并行执行建模成任务分配问题。最后一节，用数值测试守住所有优化的正确性。",
      tests: [
        {
          name: "长短任务混合",
          stdin: "5 2\n3 1 4 1 5\n",
          expected: "makespan: 9\nloads: 9 5\n",
        },
        {
          name: "完全对称",
          stdin: "4 2\n2 2 2 2\n",
          expected: "makespan: 4\nloads: 4 4\n",
        },
        {
          name: "worker 多于任务",
          stdin: "2 3\n5 1\n",
          expected: "makespan: 5\nloads: 5 1 0\n",
        },
      ],
    },
  },
  {
    id: "numerical-testing",
    trackId: "inference",
    order: 0,
    chapter: "E06 / 数值验证",
    title: "数值测试：atol、rtol 与回归基线",
    subtitle: "「结果差不多」不是工程标准，可复现的容差才是。",
    difficulty: 2,
    minutes: 34,
    tags: ["numerical", "tolerance", "golden", "regression"],
    objectives: [
      "解释浮点误差来源与 atol / rtol 的适用边界",
      "实现逐元素比较并统计最大误差与通过率",
      "设计黄金数据与端到端精度回归",
      "评估量化误差及其传播",
    ],
    concepts: [
      {
        type: "p",
        text: "浮点数不是实数。IEEE-754 下每次运算都有舍入，float 约 7 位十进制有效数字，double 约 15–16 位；0.1 无法精确表示。误差还来自运算顺序、FMA 融合、编译器重排、不同指令集（x86 AVX 与 ARM NEON 的归约顺序不同）。两个数学等价的实现，逐 bit 结果不同是常态。浮点的舍入规则是「就近取偶」，所以 0.1+0.2 != 0.3 不是 bug，而是表示误差；float 的机器 epsilon 约 1.19e-7，double 约 2.22e-16，很多容差经验值就是从这里推出来的。同一段代码在 -O2 与 -O3 下结果都可能不同，因为编译器会做 FMA 收缩与指令重排；-ffast-math 更会直接放弃 IEEE 语义，所以数值测试必须固定编译选项与优化等级。",
      },
      {
        type: "p",
        text: "绝对误差 |a−b| 适合接近 0 的量；相对误差 |a−b|/|b| 适合跨量级的量。单独用任何一个都会误判：b=1e-8 时绝对误差 1e-9 很小，相对误差却是 10%；b=1e6 时相对误差 1e-6 对应绝对误差 1。工程标准是组合判据 |a−b| ≤ atol + rtol·|b|，接近 0 时由 atol 兜底，大值时由 rtol 控制。NumPy 的 allclose 默认 atol=1e-8、rtol=1e-5，判据同样是 |a−b| ≤ atol + rtol·|b|；注意它不对称，交换 a、b 可能改变结论，因此基线方向要固定，通常以参考实现为 expected。比较时还要注意 dtype 提升：float 与 double 混合运算会先提升，别在比较前就把参考值截断成 float，否则你测的是截断误差而不是实现误差。",
      },
      {
        type: "code",
        title: "组合容差判据",
        code: `bool close(double actual, double expected, double atol, double rtol) {
    if (std::isnan(actual) || std::isnan(expected)) return false;
    if (std::isinf(actual) || std::isinf(expected)) return actual == expected;

    const double diff = std::fabs(actual - expected);
    return diff <= atol + rtol * std::fabs(expected);
}`,
      },
      {
        type: "table",
        headers: ["指标", "定义", "适用"],
        rows: [
          ["max abs error", "max |a−b|", "接近 0 的量、激活"],
          ["max rel error", "max |a−b|/|b|（b≠0）", "跨量级的比较"],
          ["RMSE", "均方根误差", "整体拟合质量"],
          ["cosine similarity", "向量夹角余弦", "logits / embedding 一致性"],
          ["top-1 / top-5", "预测类别是否一致", "分类端到端"],
          ["SQNR", "信号功率 / 噪声功率", "量化误差评估"],
        ],
      },
      {
        type: "p",
        text: "容差怎么定？按 dtype 与累加长度估算：float 单次运算相对误差约 1e-7，长度 n 的归约最坏可到 n·eps；实际项目常用 1e-4–1e-3 作为经验值，并以参考实现为准。容差太松会漏掉真实 bug，太紧会让 CI 天天红。最好按层设置：敏感算子（softmax、LayerNorm）紧一些，量化层松一些。容差还要随规模缩放：归约长度从 1k 涨到 1M，误差上界大约按 √n 增长（随机舍入）到 n（最坏情况），固定阈值迟早会失效。更细的做法是按每个输出元素的值域自适应：大值用 rtol 主导，小值用 atol 主导。容差也不是越紧越好：把 float 的 1e-7 当成绝对标准，会让正常的归约差异全部变成失败。",
      },
      {
        type: "p",
        text: "黄金数据是用参考框架在固定 seed、固定输入下生成的输出，连同输入、期望值、容差与版本一起入库。测试时逐层对比，定位第一个超差的层，而不是只看最终输出。模型、opset、量化配置变更时都要重新生成基线，否则黄金数据会变成「历史遗留的错」。黄金输入要覆盖边界：全零、极值、padding 区、长尾类别、空 batch；只测一组「正常样本」等于没测，真正的 bug 往往藏在边界里。黄金数据的目录要能按算子、shape、dtype 检索，失败时直接给出可复现的最小输入。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "NaN、inf 与 -0.0",
        text: "NaN != NaN，比较函数必须显式处理；inf 参与运算会污染整条链；-0.0 == 0.0，但 1/-0.0 = -inf，除法里可能炸。逐元素比较要先判 NaN / inf，再算差值，否则「全部通过」可能只是 NaN 被跳过了。另一个细节是：比较前不要先做 clamp 或 round，那会把真正的偏差抹平，掩盖上游的溢出问题。",
      },
      {
        type: "h",
        text: "量化误差",
      },
      {
        type: "p",
        text: "量化误差有两部分：把连续值四舍五入到离散格点的舍入噪声（最大约 scale/2），以及超出范围被截断的饱和误差。SQNR 的推导来自满量程正弦的量化噪声功率 Δ²/12，经验公式是 6.02·bits + 1.76 dB，每多一位约提升 6 dB；int8 的理论上限约 50 dB，实际模型有 outlier 时往往只有 30–40 dB。误差也不是均匀的：outlier 通道会吃掉大部分动态范围，per-channel 与裁剪阈值往往比单纯换 dtype 更有效，per-group 则是精度与复杂度的折中。对称量化把范围压到 [-127,127]、零点为 0；非对称量化多一个 zero_point，能更充分地利用动态范围。",
      },
      {
        type: "p",
        text: "端到端指标比单算子更能反映用户感受：分类看 top-1 / top-5 一致率与精度下降，检测看 mAP，生成看困惑度或人工评估。单层误差会被后续归一化吸收，也可能被放大，所以必须端到端回归；同时保留逐层对比，才能在退化时快速定位。评测集必须与训练集去重，否则精度看起来很好；线上还要监控输入分布漂移，否则离线指标会慢慢失效。分类模型还要看混淆矩阵与每类 recall，生成模型看人工评分；指标必须和业务对齐，离线涨点不一定线上涨点。端到端阈值应分级：致命错误（NaN、全错）立即失败，轻微退化只告警并记录趋势。",
      },
      {
        type: "code",
        title: "表驱动的黄金数据回归",
        code: `struct GoldenCase {
    std::string name;
    std::vector<float> input;
    std::vector<float> expected;
    double atol;
    double rtol;
};

for (const GoldenCase& c : cases) {
    const auto actual = runLayer(c.input);
    const auto report = compare(actual, c.expected, c.atol, c.rtol);
    if (!report.passed) {
        std::cerr << c.name << " first mismatch at " << report.first_bad
                  << " actual=" << actual[report.first_bad]
                  << " expected=" << c.expected[report.first_bad] << '\\n';
        return 1;
    }
}`,
      },
      {
        type: "list",
        items: [
          "为什么不要求 bit-exact？",
          "atol 与 rtol 分别什么时候起作用？",
          "量化后 top-1 掉 0.3%，如何判断能否上线？",
          "如何定位是第几层开始精度下降？",
          "golden 数据如何随模型版本管理？",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "ULP 与 nextafter" },
      {
        type: "p",
        text: "ULP 是相邻可表示浮点数的间距，随指数增长：1.0 附近约 1.2e-7，1e6 附近约 0.06。用 std::nextafter 可以构造 ULP 级测试，验证舍入方向与边界。bit-exact 只在同一指令序列、同一编译器选项、同一库版本下才有意义，跨平台比较必须用容差。ULP 测试的实用价值在于：它能区分「差几个 ULP 的舍入」与「差一个量级的 bug」，前者可以接受，后者必须修；打印时用 %.9g 而不是 %f，否则你看到的差异可能只是格式化造成的。",
      },
      {
        type: "p",
        text: "误差分析要看两个方向：前向误差衡量输出偏差，后向误差衡量「扰动多少输入能得到同样输出」，条件数则描述问题本身的敏感度。Kahan / Neumaier 补偿求和能把误差从 O(n·eps) 降到 O(eps)，但推理内核为了速度通常不做；关键归约（softmax、LayerNorm）常用 FP32 累加来换稳定性。条件数大的问题（如病态矩阵求解）本身就会放大微小扰动，此时放宽容差是合理的，而不是掩盖 bug。工程上还应记录每次精度回归的最大误差分布，而不只是一个「通过 / 失败」。",
      },
      {
        type: "table",
        headers: ["测试层级", "关注点", "常用手段"],
        rows: [
          ["单算子", "语义、边界、dtype", "小 shape + 参考实现"],
          ["子图", "融合后语义、布局", "逐层 dump 对比"],
          ["端到端", "精度指标、一致性", "golden 数据集 + 阈值"],
          ["长稳", "内存、退化、抖动", "压测 + 周期性回归"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "非确定性来源",
        text: "多线程归约顺序、atomic 累加、GPU 的 non-deterministic kernel 都会让同一输入产生不同结果。如果基线要求 bit-exact，CI 会随机失败；正确做法是固定归约顺序或改用容差比较。",
      },
      {
        type: "p",
        text: "定位精度下降可以用二分：先比较前 k 层，确定第一次超差的位置；再单独跑该层，对比不同 dtype、不同 layout、不同 kernel 实现。余弦相似度适合快速扫全局，max abs 适合找具体元素；两者结合能区分「整体漂移」与「个别 outlier」。二分定位时每层都要固定随机种子与输入，否则你比较的其实是两组不同样本。",
      },
    ],
    quiz: [
      {
        q: "b=1e-8、a=0，若只用相对误差判据 |a−b|/|b|，会得到什么结论？",
        options: [
          "通过",
          "相对误差为 1，误判为严重错误",
          "无法计算",
          "自动退化为 atol",
        ],
        answer: 1,
        explanation:
          "|0−1e-8|/1e-8 = 1，相对误差 100%，但绝对误差只有 1e-8，实际可忽略；这正是需要 atol 兜底的原因。",
      },
      {
        q: "多线程或 SIMD 下为什么不能要求逐 bit 一致？",
        options: [
          "浮点加法不满足结合律，归约顺序改变结果",
          "编译器禁止浮点运算",
          "硬件不支持 IEEE-754",
          "内存对齐会改变数值",
        ],
        answer: 0,
        explanation:
          "(a+b)+c 与 a+(b+c) 的舍入结果可能不同；并行归约、分块与 FMA 都会改变相加顺序，因此只能用容差比较。",
      },
    ],
    interview: [
      {
        q: "新量化的 int8 模型 top-1 只掉了 0.3%，能上线吗？",
        a: "要看基线、评测集规模与业务容忍度。0.3% 在几千张图上可能落在置信区间内，也可能是特定类别或长尾样本退化。应做分层评测（类别、亮度、分辨率）、端到端一致性（logits 余弦、top-5 重合）与线上 A/B，而不是只看一个总数字。",
      },
      {
        q: "单算子输出和 PyTorch 对不上，怎么判断是 bug 还是浮点差异？",
        a: "先用 float64 参考实现和极小输入（单元素、单位权重）验证语义，再逐步放大 shape，看误差是否随累加长度按 eps 量级增长。若误差符合浮点预期就是数值差异；若出现固定偏移、索引错位或量级异常，则检查 padding、layout、广播与边界处理。",
      },
    ],
    exercise: {
      title: "按 atol / rtol 比较两个浮点数组",
      brief:
        "逐元素比较 actual 与 expected，统计最大绝对误差、最大相对误差与通过个数。",
      requirements: [
        "读取 n、atol、rtol",
        "读取 n 个 actual 值，再读取 n 个 expected 值",
        "判据为 |a−b| ≤ atol + rtol·|b|",
        "max_rel 只在 |b| > 0 时统计，否则记为 0",
        "输出 max_abs、max_rel（各 6 位小数）与 passed: <通过数>/<n>",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    double atol = 0.0;
    double rtol = 0.0;
    std::cin >> n >> atol >> rtol;

    std::vector<double> actual(n), expected(n);
    for (double& value : actual) std::cin >> value;
    for (double& value : expected) std::cin >> value;

    // TODO: 逐元素计算 diff 与容差 atol + rtol * |expected|
    // TODO: 统计通过个数、max_abs、max_rel
    // TODO: 按要求格式化输出

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    double atol = 0.0;
    double rtol = 0.0;
    std::cin >> n >> atol >> rtol;

    std::vector<double> actual(n), expected(n);
    for (double& value : actual) std::cin >> value;
    for (double& value : expected) std::cin >> value;

    double max_abs = 0.0;
    double max_rel = 0.0;
    int passed = 0;

    for (int i = 0; i < n; ++i) {
        const double diff = std::fabs(actual[i] - expected[i]);
        const double tolerance = atol + rtol * std::fabs(expected[i]);
        if (diff <= tolerance) ++passed;
        max_abs = std::max(max_abs, diff);
        if (std::fabs(expected[i]) > 0.0) {
            max_rel = std::max(max_rel, diff / std::fabs(expected[i]));
        }
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "max_abs: " << max_abs << '\\n';
    std::cout << "max_rel: " << max_rel << '\\n';
    std::cout << "passed: " << passed << '/' << n << '\\n';
    return 0;
}`,
      hint: "容差必须按每个元素单独算：atol + rtol * |expected[i]|。max_rel 只在 expected 非零时更新，避免 0 做分母。",
      success: "你完成了从卷积、图、注意力到内存、线程与数值验证的推理工程闭环。真正的下一步，是在目标硬件上用真实模型把这些判断逐一验证。",
      tests: [
        {
          name: "混合通过情况",
          stdin: "4 0.001 0.001\n1.0 2.0 3.0 4.0\n1.0005 2.001 3.0 4.01\n",
          expected: "max_abs: 0.010000\nmax_rel: 0.002494\npassed: 3/4\n",
        },
        {
          name: "完全一致",
          stdin: "3 0.000001 0.000001\n0.1 0.2 0.3\n0.1 0.2 0.3\n",
          expected: "max_abs: 0.000000\nmax_rel: 0.000000\npassed: 3/3\n",
        },
        {
          name: "接近零：atol 起作用",
          stdin: "3 0.001 0\n0.001 0.002 -0.001\n0 0 0\n",
          expected: "max_abs: 0.002000\nmax_rel: 0.000000\npassed: 2/3\n",
        },
      ],
    },
  },
];
