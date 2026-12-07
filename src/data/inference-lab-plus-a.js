export const INFERENCE_LAB_PLUS_A_LESSONS = [
  {
    id: "tensor-broadcast",
    trackId: "inference",
    order: 0,
    chapter: "P01 / 张量语义",
    module: "张量与核心算子",
    title: "广播：用 stride 0 表达共享内存",
    subtitle: "不复制数据也能对齐形状，代价是同一份内存被读多次。",
    difficulty: 2,
    minutes: 32,
    tags: ["broadcast", "stride", "shape", "view"],
    objectives: [
      "说清右对齐补 1 的广播规则与冲突条件",
      "用 stride 为 0 的视图实现零拷贝广播",
      "估算广播带来的重复读取与缓存影响",
      "判断何时该物化、何时该把广播折进算子",
    ],
    concepts: [
      {
        type: "p",
        text: "广播（broadcast）让形状不同的张量也能逐元素运算。规则只有三条：从最右维开始对齐，逐维比较；相等则保留，某一方为 1 则扩展成对方的大小；缺失的维度一律视为 1。于是 (3,1,4) 与 (2,4) 得到 (3,2,4)，而 (3,4) 与 (2,4) 在倒数第二维上 3 与 2 冲突，直接报错。规则简单，却决定了后面所有的步长计算。",
      },
      {
        type: "code",
        title: "广播视图：扩展维步长置 0",
        code: `struct View {
    int shape[4];
    std::size_t stride[4];

    std::size_t offset(int i0, int i1, int i2, int i3) const {
        return i0 * stride[0] + i1 * stride[1]
             + i2 * stride[2] + i3 * stride[3];
    }
};

// 对齐后某一维 shape == 1 时，把它的 stride 设为 0：
// 索引怎么变都落在同一个元素上，不需要复制数据。`,
      },
      {
        type: "p",
        text: "把扩展维的步长设成 0，是零拷贝广播的核心。物理内存里只有一份数据，逻辑上它被复制了若干次。与之相对，物化（materialize）会把数据真正写进更大的 buffer，代价是一次完整的内存往返。推理框架通常保留视图语义，只在后端不支持 stride 0、或张量需要连续输入时才插入 BroadcastTo 节点。判断标准很直接：这个张量接下来是否要被写入、被 view 成别的形状，或者跨设备搬运。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "广播视图应当只读",
        text: "步长为 0 意味着多个逻辑位置指向同一块内存。如果这样的张量可写，改一个位置就会同时改掉其他位置，还可能和读操作产生别名竞争。需要写入时先 clone 成连续张量，在副本上操作。",
      },
      {
        type: "p",
        text: "性能上，广播省的是内存，不是计算。相加时每个输出元素仍要读一次 A、一次 B；A 被广播 3 次，同一份数据就要从缓存里取 3 次。好在重复访问的地址非常集中，L1 命中率高，通常不会成为瓶颈。真正昂贵的是广播之后接归约：对 (3,2,4) 求和回 (2,4) 时，每个输出要累加 3 份相同的值，算力白白多了 3 倍，而这种浪费在图上看不出来。",
      },
      {
        type: "table",
        headers: ["做法", "额外内存", "适用场景", "风险"],
        rows: [
          ["stride 0 视图", "无", "只读逐元素算子、融合 epilogue", "不可写，后端需支持"],
          ["物化 BroadcastTo", "复制整份数据", "需要连续输入、跨设备传输", "带宽开销，可能 OOM"],
          ["算子内联索引", "无", "bias、残差、LayerNorm 仿射", "实现复杂，对齐要求高"],
        ],
      },
      {
        type: "p",
        text: "推理图里广播最常出现在三个位置：卷积或 GEMM 的 bias 加法、LayerNorm 的 gamma 与 beta、残差连接。它们都应该融进前一个算子的 epilogue，而不是先生成一个 BroadcastTo 再加一个 Add。融合之后广播只体现在索引计算里，连视图都不必创建。以 (N,C,H,W) 加 (C,1,1) 的 bias 为例，内层循环固定 c，bias 只读一次，编译器还能把它提到循环外。",
      },
    ],
    deepDive: [
      { type: "h", text: "当硬件不接受 stride 0" },
      {
        type: "p",
        text: "不少加速器的 DMA 和张量指令要求输入连续，或者至少每一维有最小步长，stride 0 会被直接拒绝。这时框架有两种选择：在 host 侧物化，或者在后端 kernel 里用索引模拟广播。前者简单但多一次拷贝，后者要为每个算子单独实现。端侧 NPU 往往偏好后者，因为一次全量拷贝可能比算子本身还贵。工程上是否物化，看这个张量有几个下游消费者：只有一个时，把广播折进它的 kernel 几乎总是更划算。",
      },
      {
        type: "p",
        text: "面试里常被追问：广播之后做 sum，梯度怎么算？答案是把输出梯度沿被扩展的维度求和，再 reshape 回原形状。这正是自动微分里 sum-to-shape 的来源：先对梯度求和把该维变回 1，再按广播倍数缩放。前向可以用 stride 0 的视图，反向却仍要物化求和结果，因为梯度是真实的新张量，不能共享内存。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "形状检查放在图构建期",
        text: "广播错误往往在运行期才暴露，而且常出现在小 batch 或特殊分辨率下。把形状推导做成图构建期的静态检查，再配一组边界 shape 的回归用例，比线上崩溃后回查便宜得多。",
      },
    ],
    quiz: [
      {
        q: "形状 (3,1,4) 与 (2,4) 广播后的结果形状是？",
        options: ["(3,2,4)", "(3,4)", "(2,3,4)", "形状不兼容"],
        answer: 0,
        explanation:
          "右对齐后是 (3,1,4) 与 (1,2,4)，逐维取最大值即 (3,2,4)；A 的第二维与 B 的第一维都从 1 扩展而来。",
      },
      {
        q: "用 stride 0 表示广播视图，最主要的风险是什么？",
        options: [
          "结果会算错，因为数据没有真正复制",
          "多个逻辑位置共享内存，写入会互相覆盖",
          "无法参与逐元素加法",
          "一定会触发一次全量拷贝",
        ],
        answer: 1,
        explanation:
          "视图只读是安全的；一旦允许写入，同一块内存会被多个索引改写，最终值取决于写入顺序。",
      },
    ],
    interview: [
      {
        q: "广播是复制吗？推理框架如何做到零拷贝，代价是什么？",
        a: "不是复制。前向把被扩展维的 stride 设为 0，索引落回同一元素，得到逻辑形状正确、物理只有一份数据的视图。代价有三点：视图只读，写入必须先 clone；部分后端不接受 stride 0，需要 kernel 内模拟或物化；广播后接归约时重复读取会放大计算量，需要在图上识别并改写。",
      },
      {
        q: "广播之后接 reduce，为什么性能会突然变差？你会怎么改图？",
        a: "广播把 1 份数据逻辑上变成 N 份，归约要为每个输出重复累加同一批值，算力和访存都翻倍，而图上看不出多了一次拷贝。可以先把归约改写成先对未被扩展的维度求和、再乘广播倍数，或者把广播与归约融合成一个 kernel，让累加只做一次。",
      },
    ],
    exercise: {
      title: "广播加法与 stride 视图",
      brief:
        "读取两个张量的形状与数据，按右对齐规则计算广播形状，再用 stride 视图完成逐元素相加，不物化中间结果。",
      requirements: [
        "先读 A 的 rank 与各维，再读 B 的 rank 与各维",
        "随后读入 A、B 的全部元素，行优先、空格分隔",
        "形状从最右维对齐，缺失维按 1 处理，size 为 1 的维度步长取 0",
        "输出 shape: 后跟广播形状，再逐行输出和，固定 3 位小数",
        "保证输入可广播，无需处理报错",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>

int main() {
    int ra = 0;
    std::cin >> ra;
    std::vector<int> shapeA(ra);
    for (int& d : shapeA) std::cin >> d;
    int rb = 0;
    std::cin >> rb;
    std::vector<int> shapeB(rb);
    for (int& d : shapeB) std::cin >> d;

    std::size_t countA = 1, countB = 1;
    for (int d : shapeA) countA *= static_cast<std::size_t>(d);
    for (int d : shapeB) countB *= static_cast<std::size_t>(d);
    std::vector<double> a(countA), b(countB);
    for (double& v : a) std::cin >> v;
    for (double& v : b) std::cin >> v;

    // TODO: 把两个形状右对齐补 1，逐维取最大值得到广播形状
    // TODO: 从右往左计算后缀积作为 stride，size 为 1 的维度 stride 取 0
    // TODO: 遍历输出张量，按 stride 取 a、b 的元素相加并按行打印

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <algorithm>
#include <cstddef>

int main() {
    int ra = 0;
    if (!(std::cin >> ra)) return 0;
    std::vector<int> sa(ra);
    for (int& d : sa) std::cin >> d;
    int rb = 0;
    std::cin >> rb;
    std::vector<int> sb(rb);
    for (int& d : sb) std::cin >> d;

    std::size_t countA = 1, countB = 1;
    for (int d : sa) countA *= static_cast<std::size_t>(d);
    for (int d : sb) countB *= static_cast<std::size_t>(d);
    std::vector<double> va(countA), vb(countB);
    for (double& v : va) std::cin >> v;
    for (double& v : vb) std::cin >> v;

    const int rank = std::max(ra, rb);
    std::vector<int> pa(rank, 1), pb(rank, 1);
    for (int i = 0; i < ra; ++i) pa[rank - ra + i] = sa[i];
    for (int i = 0; i < rb; ++i) pb[rank - rb + i] = sb[i];

    std::vector<int> out(rank);
    for (int i = 0; i < rank; ++i) out[i] = std::max(pa[i], pb[i]);

    auto makeStride = [&](const std::vector<int>& shape) {
        std::vector<std::size_t> stride(rank, 0);
        std::size_t acc = 1;
        for (int i = rank - 1; i >= 0; --i) {
            stride[i] = (shape[i] == 1) ? 0 : acc;
            acc *= static_cast<std::size_t>(shape[i]);
        }
        return stride;
    };
    const std::vector<std::size_t> stra = makeStride(pa);
    const std::vector<std::size_t> strb = makeStride(pb);

    std::cout << "shape:";
    for (int d : out) std::cout << ' ' << d;
    std::cout << '\\n';
    std::cout << std::fixed << std::setprecision(3);

    std::size_t total = 1;
    for (int d : out) total *= static_cast<std::size_t>(d);
    const std::size_t rowLen = static_cast<std::size_t>(out[rank - 1]);
    for (std::size_t linear = 0; linear < total; ++linear) {
        if (linear % rowLen != 0) std::cout << ' ';
        std::size_t rem = linear, oa = 0, ob = 0;
        for (int i = rank - 1; i >= 0; --i) {
            const std::size_t idx = rem % static_cast<std::size_t>(out[i]);
            rem /= static_cast<std::size_t>(out[i]);
            oa += idx * stra[i];
            ob += idx * strb[i];
        }
        std::cout << va[oa] + vb[ob];
        if ((linear + 1) % rowLen == 0) std::cout << '\\n';
    }
    return 0;
}`,
      hint: "先把两个形状右对齐补 1，广播形状取逐维最大值；步长从右往左算后缀积，size 为 1 的维度把步长改成 0，这样索引变化不会移动地址。",
      success:
        "你已经能用视图而不是拷贝来表达形状变化。下一步，把卷积也变成一次矩阵乘。",
      tests: [
        {
          name: "三维与二维混合广播",
          stdin: `3 3 1 4
2 2 4
1 2 3 4 5 6 7 8 9 10 11 12
10 20 30 40 50 60 70 80
`,
          expected: `shape: 3 2 4
11.000 22.000 33.000 44.000
51.000 62.000 73.000 84.000
15.000 26.000 37.000 48.000
55.000 66.000 77.000 88.000
19.000 30.000 41.000 52.000
59.000 70.000 81.000 92.000
`,
        },
        {
          name: "两侧互补扩展",
          stdin: `2 1 2
2 3 1
1.5 2.5
1 2 3
`,
          expected: `shape: 3 2
2.500 3.500
3.500 4.500
4.500 5.500
`,
        },
        {
          name: "同形状逐元素相加",
          stdin: `2 2 3
2 2 3
1 2 3 4 5 6
0.5 1.5 2.5 3.5 4.5 5.5
`,
          expected: `shape: 2 3
1.500 3.500 5.500
7.500 9.500 11.500
`,
        },
      ],
    },
  },
  {
    id: "im2col",
    trackId: "inference",
    order: 0,
    chapter: "P02 / 卷积算子",
    module: "张量与核心算子",
    title: "im2col：把卷积摊平成 GEMM",
    subtitle: "一次显式展开，换来成熟 GEMM 内核的全部优化，也带来一笔带宽税。",
    difficulty: 3,
    minutes: 38,
    tags: ["im2col", "convolution", "GEMM", "NHWC"],
    objectives: [
      "推导卷积输出尺寸与展开矩阵的行列数",
      "按 NCHW 布局实现 im2col 展开",
      "估算 col buffer 的额外内存与带宽",
      "解释 implicit GEMM 为什么能省掉这次物化",
    ],
    concepts: [
      {
        type: "p",
        text: "im2col 把卷积改写成一次矩阵乘：每个输出像素 (oh, ow) 对应展开矩阵的一行，行内是该位置感受野里的 K·K·Cin 个输入值；权重摊成 (K·K·Cin, Cout) 的矩阵。两者相乘得到 (Hout·Wout, Cout)，再 reshape 回输出张量。卷积的滑动窗口复用被换成了规则的稠密 GEMM，代价是输入被复制了 K² 次。",
      },
      {
        type: "p",
        text: "输出尺寸由 Hout = floor((H + 2P − K)/S) + 1 决定，W 方向同理。展开时第 (kh, kw) 个采样点的输入坐标是 ih = oh·S + kh − P、iw = ow·S + kw − P，落在 [0,H) × [0,W) 之外一律补 0。注意这里是互相关，kernel 不翻转；stride 不整除时末尾像素会被丢弃，不会自动补一列。",
      },
      {
        type: "code",
        title: "NCHW 输入的展开",
        code: `const int Hout = (H + 2 * pad - K) / stride + 1;
const int Wout = (W + 2 * pad - K) / stride + 1;
std::vector<float> col(Hout * Wout * K * K * C);

for (int oh = 0; oh < Hout; ++oh)
  for (int ow = 0; ow < Wout; ++ow) {
    float* row = col.data() + (oh * Wout + ow) * (K * K * C);
    for (int c = 0; c < C; ++c)
      for (int kh = 0; kh < K; ++kh)
        for (int kw = 0; kw < K; ++kw) {
          const int ih = oh * stride + kh - pad;
          const int iw = ow * stride + kw - pad;
          const bool inside = ih >= 0 && ih < H && iw >= 0 && iw < W;
          *row++ = inside ? in[(c * H + ih) * W + iw] : 0.0f;
        }
  }`,
      },
      {
        type: "p",
        text: "这笔带宽税可以算出来。56×56×256 的输入做 3×3、stride 1、pad 1 的卷积，输出 56×56，展开矩阵是 3136×2304，约 720 万个 float，接近 29 MB；而原始输入只有约 3.2 MB，膨胀约 9 倍。stride 2 时输出像素少 4 倍，膨胀回落到约 2.25 倍。通道数越大、kernel 越大，col buffer 越难塞进缓存，拷贝本身就会变成新的瓶颈。",
      },
      {
        type: "table",
        headers: ["实现", "额外内存", "复用方式", "适用场景"],
        rows: [
          ["直接卷积", "无", "权重常驻寄存器，输入按 tile 复用", "小通道、depthwise、边界 tile"],
          ["im2col + GEMM", "K² 倍输入", "交给 GEMM 的寄存器分块", "大通道 3×3、已有成熟 GEMM"],
          ["implicit GEMM", "无", "microkernel 内即时算索引", "推理引擎默认路径"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "stride 与 pad 的语义要对齐",
        text: "ONNX 的 pads 顺序是 [x1_begin, x2_begin, x1_end, x2_end]，PyTorch 只给 begin；SAME padding 在 stride 不整除时左右补零数量不同。展开顺序、补零位置错一个，输出就整体偏移一个像素，而且不会报错。",
      },
      {
        type: "p",
        text: "布局决定展开的成本。NCHW 下同一像素的通道不连续，按 c、kh、kw 展开要跨步 gather；NHWC 下 K·K·Cin 恰好是一段连续内存，展开退化成 memcpy，向量化也顺理成章。1×1 卷积根本不需要展开，它本身就是 GEMM。所以引擎会先看 kernel 大小与布局，再决定走哪条路径。",
      },
      {
        type: "p",
        text: "implicit GEMM 不物化 col buffer：microkernel 里把 k 分解成 (c, kh, kw)，用 m 反算 (oh, ow)，边算索引边取数，既保留 GEMM 的寄存器分块，又省掉 29 MB 的中间 buffer。代价是每个 tile 都要重算索引，通道数小时这笔开销摊不薄。工程上通常两条路径都保留，由 autotune 按层选择。",
      },
    ],
    deepDive: [
      { type: "h", text: "implicit GEMM 的索引长什么样" },
      {
        type: "p",
        text: "输出 tile 是 (m, n) 的寄存器块：m 对应输出像素，n 对应输出通道。每取一段 k，就把 k 拆成 (c, kh, kw)，用 oh = m / Wout、ow = m % Wout 反算输入地址，再判断边界。k 的循环顺序通常让 kw 在最内层，相邻 k 落在相邻像素上，一次向量 load 能覆盖多个 k。边界 tile 用预取的 mask 处理，内层循环里不放分支。",
      },
      {
        type: "p",
        text: "展开版把这笔索引计算一次性付清，implicit 版则每个 tile 重付一次。通道数大时，索引成本被乘法摊薄；通道数小、kernel 大时，重算反而更贵。另一个细节是 k 的尾部：K·K·Cin 很少是向量宽度的整数倍，microkernel 要处理 remainder，常见做法是 mask load 或把权重补零到对齐。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "展开不是无损变换",
        text: "重叠的输入被复制多份，反向需要把梯度 scatter-add 回原位置。推理只关心前向，但量化校准、逐层对比都依赖展开顺序与训练框架完全一致，否则误差会以像素级偏移的形式出现。",
      },
    ],
    quiz: [
      {
        q: "56×56×256 输入、3×3 卷积（stride 1、pad 1、Cout 256），im2col 矩阵约有多少个元素？",
        options: ["约 0.8M", "约 7.2M", "约 29M", "约 3.2M"],
        answer: 1,
        explanation:
          "3136 行乘上 9×256=2304 列，约 722 万元素；按 float 计算约 29 MB，这正是额外带宽的来源。",
      },
      {
        q: "关于 im2col 的额外内存，哪项描述正确？",
        options: [
          "恒等于输入大小",
          "约为输入的 K² 倍，stride>1 时按 stride² 收缩",
          "只与输出通道数有关",
          "等于权重矩阵大小",
        ],
        answer: 1,
        explanation:
          "每个输入元素被 K² 个感受野共享，展开后就复制 K² 份；stride 增大时输出像素变少，膨胀倍数按 stride² 缩小。",
      },
    ],
    interview: [
      {
        q: "im2col 能直接复用 GEMM，为什么工业界还大量用 implicit GEMM？",
        a: "因为 col buffer 的物化成本很高：3×3、256 通道的一层就要多写近 29 MB，端侧内存和带宽都吃紧。implicit 版本在 microkernel 里边算索引边取数，省掉这次读写，同时保留 GEMM 的寄存器分块与向量化。代价是索引要在每个 tile 重算，通道数小时不划算，所以两条路径通常并存，由 autotune 按层选择。",
      },
      {
        q: "给定 NCHW 输入，你会怎么判断该不该物化 col buffer？",
        a: "先算展开矩阵大小与膨胀倍数，比较它和 L2 容量的关系；再看通道数与 kernel 大小，通道大、kernel 小时 GEMM 的复用收益高，物化更值；最后看后端是否已有 implicit 内核、这次拷贝能否被融合掉。端侧还要考虑内存峰值，29 MB 的临时 buffer 在低端机上可能直接触发 OOM。",
      },
    ],
    exercise: {
      title: "im2col 展开与输出尺寸",
      brief:
        "读取卷积参数与 NCHW 输入，计算输出尺寸，并按行输出展开后的列矩阵。",
      requirements: [
        "读入 H W C K S P 六个整数",
        "读入 C·H·W 个输入值，按通道优先排列",
        "按公式算 Hout、Wout，越界位置补 0",
        "每行对应一个输出像素，列顺序为 c、kh、kw",
        "先输出 Hout Wout，再逐行输出，固定 3 位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>

int main() {
    int H = 0, W = 0, C = 0, K = 0, stride = 1, pad = 0;
    std::cin >> H >> W >> C >> K >> stride >> pad;
    std::vector<double> in(static_cast<std::size_t>(C) * H * W);
    for (double& v : in) std::cin >> v;

    // TODO: 计算 Hout 与 Wout，并先打印这一行
    // TODO: 对每个 (oh, ow)，按 c、kh、kw 顺序收集 K*K*C 个值，越界补 0

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>

int main() {
    int H = 0, W = 0, C = 0, K = 0, stride = 1, pad = 0;
    std::cin >> H >> W >> C >> K >> stride >> pad;
    std::vector<double> in(static_cast<std::size_t>(C) * H * W);
    for (double& v : in) std::cin >> v;

    const int Hout = (H + 2 * pad - K) / stride + 1;
    const int Wout = (W + 2 * pad - K) / stride + 1;
    std::cout << Hout << ' ' << Wout << '\\n';
    std::cout << std::fixed << std::setprecision(3);

    for (int oh = 0; oh < Hout; ++oh) {
        for (int ow = 0; ow < Wout; ++ow) {
            bool first = true;
            for (int c = 0; c < C; ++c) {
                for (int kh = 0; kh < K; ++kh) {
                    for (int kw = 0; kw < K; ++kw) {
                        if (!first) std::cout << ' ';
                        first = false;
                        const int ih = oh * stride + kh - pad;
                        const int iw = ow * stride + kw - pad;
                        double value = 0.0;
                        if (ih >= 0 && ih < H && iw >= 0 && iw < W) {
                            value = in[(static_cast<std::size_t>(c) * H + ih) * W + iw];
                        }
                        std::cout << value;
                    }
                }
            }
            std::cout << '\\n';
        }
    }
    return 0;
}`,
      hint: "外层枚举 oh、ow，内层按 c、kh、kw 三重循环；ih 与 iw 用 oh·S + kh − P 计算，越界直接写 0。",
      success:
        "你已经能把卷积摊平成 GEMM 的输入矩阵。下一步，看看乘法最少的深度卷积为什么反而不快。",
      tests: [
        {
          name: "单通道 2×2 展开",
          stdin: `3 3 1 2 1 0
1 2 3 4 5 6 7 8 9
`,
          expected: `2 2
1.000 2.000 4.000 5.000
2.000 3.000 5.000 6.000
4.000 5.000 7.000 8.000
5.000 6.000 8.000 9.000
`,
        },
        {
          name: "双通道与 stride 2",
          stdin: `3 2 2 2 2 0
1 2 3 4 5 6 7 8 9 10 11 12
`,
          expected: `1 1
1.000 2.000 3.000 4.000 7.000 8.000 9.000 10.000
`,
        },
        {
          name: "3×3 kernel 与 padding",
          stdin: `2 2 1 3 1 1
1 2 3 4
`,
          expected: `2 2
0.000 0.000 0.000 0.000 1.000 2.000 0.000 3.000 4.000
0.000 0.000 0.000 1.000 2.000 0.000 3.000 4.000 0.000
0.000 1.000 2.000 0.000 3.000 4.000 0.000 0.000 0.000
1.000 2.000 0.000 3.000 4.000 0.000 0.000 0.000 0.000
`,
        },
      ],
    },
  },
  {
    id: "depthwise-conv",
    trackId: "inference",
    order: 0,
    chapter: "P03 / 轻量卷积",
    module: "张量与核心算子",
    title: "深度卷积：memory-bound 的极端样本",
    subtitle: "乘加少了一个数量级，速度却常常只快一点点。",
    difficulty: 2,
    minutes: 34,
    tags: ["depthwise", "MobileNet", "NHWC", "memory-bound"],
    objectives: [
      "写出 depthwise 卷积的通道独立累加",
      "对比标准卷积与 depthwise 的计算量",
      "用算术强度解释它为什么受限于访存",
      "在 NHWC 下按通道向量化并融合 pointwise",
    ],
    concepts: [
      {
        type: "p",
        text: "深度卷积（depthwise convolution）把分组数取成输入通道数：每个通道用自己的一张 K×K 核独立卷积，输出通道 c 只依赖输入通道 c。权重形状是 (C, 1, K, K)，没有跨通道累加。它通常和 1×1 的 pointwise 卷积配对，组成 MobileNet 系列的 depthwise separable 卷积。",
      },
      {
        type: "p",
        text: "计算量对比很直观。Cin=Cout=256、3×3 的标准卷积，每个输出像素要 256×9 次乘加；depthwise 只要 9 次，降到 1/256。但标准卷积的权重能被所有像素复用，算术强度随通道数增长；depthwise 每读一个输入只做常数次乘法，算术强度掉到个位数，立刻从算力受限变成访存受限。省下来的乘法，大部分被访存吃回去了。",
      },
      {
        type: "code",
        title: "NHWC 下按通道累加",
        code: `for (int oh = 0; oh < Hout; ++oh)
  for (int ow = 0; ow < Wout; ++ow)
    for (int c = 0; c < C; ++c) {
      float acc = bias[c];
      for (int kh = 0; kh < K; ++kh)
        for (int kw = 0; kw < K; ++kw) {
          const int ih = oh * stride + kh - pad;
          const int iw = ow * stride + kw - pad;
          if (ih < 0 || ih >= H || iw < 0 || iw >= W) continue;
          acc += in[((ih * W + iw) * C) + c]
               * weight[(c * K + kh) * K + kw];
        }
      out[((oh * Wout + ow) * C) + c] = acc;
    }`,
      },
      {
        type: "p",
        text: "为什么强调 NHWC：NCHW 下同一像素的通道相隔 H·W 个元素，想同时算 8 个通道就得做 8 次跨步 gather；NHWC 下这 8 个通道连续，一次向量 load 就能取齐，权重也按通道连续排布。ARM 的 NEON 与多数 NPU 都沿通道方向向量化，所以 depthwise 几乎没有理由留在 NCHW。",
      },
      {
        type: "table",
        headers: ["手段", "收益", "限制"],
        rows: [
          ["NHWC 布局", "通道连续，可向量化", "需要一次布局转换"],
          ["与 pointwise 融合", "省掉中间张量的读写", "kernel 复杂度上升"],
          ["通道分块 + 多线程", "吃满多核", "边界 tile 有 halo 重叠"],
          ["通道补到 4/8 的倍数", "避免尾部标量循环", "少量无效计算"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "kernel launch 也会变成瓶颈",
        text: "通道数小、分辨率低时，depthwise 的计算量极小，launch 与调度开销反而占主导。逐层 profiling 时会看到大量几微秒的 kernel，此时合并算子比优化内层循环更有效。",
      },
      {
        type: "p",
        text: "并行切分最自然的是按通道切：通道之间完全独立，不需要同步。代价是每个线程的输入 tile 要带一圈 halo，K=3 时上下左右各多读一行一列，切得越碎重复越多。另一种是按输出像素切，同一通道内并行，halo 只在边界出现。选择取决于通道数与分辨率：通道多按通道切，分辨率高按像素切。",
      },
      {
        type: "p",
        text: "把 depthwise 与后面的 1×1 融合成一个 kernel，是 MobileNet 端侧优化的常见做法：depthwise 的结果直接留在寄存器或 shared memory 里，pointwise 立即消费，中间张量完全不落内存。融合后一次读输入、一次写输出，访存从三次降到两次。代价是 kernel 变复杂，调优空间也变小，通常只为固定形状生成专用内核。",
      },
    ],
    deepDive: [
      { type: "h", text: "算术强度算一遍" },
      {
        type: "p",
        text: "设每个输出像素读 K² 个输入、写 1 个输出，权重每通道只有 K² 个、可常驻寄存器。每个输出约 2K²=18 次运算、读写约 K²+1=10 个元素，换算成字节：FP32 下约 0.45 FLOP/byte，FP16 下约 0.9，远低于 CPU 的 roofline 拐点。也就是说，除非数据已经在 L1 里，否则 depthwise 的时间基本由带宽决定，优化乘法次数没有意义。",
      },
      {
        type: "p",
        text: "把数字放大：56×56、256 通道、3×3 的一层，输入与输出各约 3.2 MB（FP16 减半），权重约 9 KB（FP16 4.6 KB）。即使算力完全空闲，读入加写出约 6.4 MB 也要按内存带宽计价；在 LPDDR4 十几 GB/s 的量级下，这已经是几百微秒。相比之下，同样形状的标准 3×3 卷积要做约 3.7 GFLOP，时间由算力而非带宽决定。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先确认瓶颈再动手",
        text: "用 roofline 或 counters 确认是带宽受限，再决定优化方向：带宽受限就减少中间张量、做融合、提高复用；算力受限才去动向量化和指令选择。搞反方向，调优很容易白做。",
      },
      {
        type: "p",
        text: "面试延伸：depthwise 与 grouped conv 的关系是 g=Cin 的极端情形；grouped conv 在 g 介于 1 与 Cin 之间时，算术强度随 g 增大而下降，同样会滑向访存受限。判断一个卷积变体是否值得专门写内核，先算它的算术强度，再看目标硬件的拐点。",
      },
    ],
    quiz: [
      {
        q: "3×3 depthwise 卷积的算术强度大约是多少？",
        options: [
          "约 0.45 FLOP/byte（FP32）",
          "约 4.5 FLOP/byte（FP32）",
          "约 45 FLOP/byte（FP32）",
          "约 256 FLOP/byte（FP32）",
        ],
        answer: 0,
        explanation:
          "每个输出约 2K²=18 次运算、读写约 K²+1=10 个元素，FP32 下约 40 字节，算术强度约 0.45，远低于 roofline 拐点，因此受限于访存。",
      },
      {
        q: "为什么 depthwise 在 NCHW 上通常比 NHWC 慢？",
        options: [
          "NCHW 的权重更大",
          "同一像素的通道不连续，向量化需要跨步 gather",
          "NCHW 无法表示 depthwise",
          "NCHW 多了跨通道累加",
        ],
        answer: 1,
        explanation:
          "depthwise 沿通道并行最自然；NHWC 下通道连续，一次向量 load 就能取齐，NCHW 则要按 H·W 的步长逐个取。",
      },
    ],
    interview: [
      {
        q: "depthwise 卷积为什么被称为 memory-bound？你会怎么优化？",
        a: "它的乘法只有标准卷积的 1/C，但每个输入元素被复用的次数也少，算术强度只有约 2 FLOP/byte，低于硬件拐点，时间由读写决定。优化方向是减少访存而不是减少乘法：改 NHWC 让通道连续，按通道向量化；与 pointwise 或残差融合，避免中间张量落内存；按通道并行吃满多核；通道 padding 到向量宽度的倍数，消掉尾部标量循环。",
      },
      {
        q: "MobileNetV2 的 inverted residual 为什么把 depthwise 和 1×1 放在一起优化？",
        a: "这两个算子的算术强度都偏低，单独执行时每次都要把中间张量写回内存再读出来。融合成一个 kernel 后，depthwise 的结果留在寄存器或片上缓存，pointwise 直接消费，访存次数从三次降到两次，还省掉一次 kernel launch。端侧带宽紧张，这类融合的收益往往比指令级优化更大。",
      },
    ],
    exercise: {
      title: "带 stride 与 padding 的深度卷积",
      brief:
        "对 C 个通道分别做 K×K 卷积，支持 stride、对称 padding 与逐通道 bias，输出保持 NCHW。",
      requirements: [
        "读入 H W C K S P 六个整数",
        "读入 C·H·W 个输入值，按通道优先排列",
        "读入 C·K·K 个权重与 C 个 bias",
        "每个通道独立累加，越界位置按 0 处理",
        "按通道、行输出，固定 3 位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>

int main() {
    int H = 0, W = 0, C = 0, K = 0, stride = 1, pad = 0;
    std::cin >> H >> W >> C >> K >> stride >> pad;
    std::vector<double> in(static_cast<std::size_t>(C) * H * W);
    for (double& v : in) std::cin >> v;
    std::vector<double> weight(static_cast<std::size_t>(C) * K * K);
    for (double& v : weight) std::cin >> v;
    std::vector<double> bias(C);
    for (double& v : bias) std::cin >> v;

    // TODO: 计算 Hout 与 Wout
    // TODO: 对每个通道、每个输出像素，累加 bias 与 K*K 个乘加
    // TODO: 逐行打印，固定 3 位小数

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>

int main() {
    int H = 0, W = 0, C = 0, K = 0, stride = 1, pad = 0;
    std::cin >> H >> W >> C >> K >> stride >> pad;
    std::vector<double> in(static_cast<std::size_t>(C) * H * W);
    for (double& v : in) std::cin >> v;
    std::vector<double> weight(static_cast<std::size_t>(C) * K * K);
    for (double& v : weight) std::cin >> v;
    std::vector<double> bias(C);
    for (double& v : bias) std::cin >> v;

    const int Hout = (H + 2 * pad - K) / stride + 1;
    const int Wout = (W + 2 * pad - K) / stride + 1;
    std::cout << std::fixed << std::setprecision(3);

    for (int c = 0; c < C; ++c) {
        for (int oh = 0; oh < Hout; ++oh) {
            for (int ow = 0; ow < Wout; ++ow) {
                if (ow != 0) std::cout << ' ';
                double acc = bias[c];
                for (int kh = 0; kh < K; ++kh) {
                    for (int kw = 0; kw < K; ++kw) {
                        const int ih = oh * stride + kh - pad;
                        const int iw = ow * stride + kw - pad;
                        if (ih < 0 || ih >= H || iw < 0 || iw >= W) continue;
                        acc += in[(static_cast<std::size_t>(c) * H + ih) * W + iw]
                             * weight[(static_cast<std::size_t>(c) * K + kh) * K + kw];
                    }
                }
                std::cout << acc;
            }
            std::cout << '\\n';
        }
    }
    return 0;
}`,
      hint: "外层循环 c，内层 oh、ow；累加器从 bias[c] 起步，权重索引是 (c·K + kh)·K + kw。",
      success:
        "你能写出一个访存受限算子的正确内核了。下一步，把浮点换成 int8，看看整数 GEMM 怎么保住精度。",
      tests: [
        {
          name: "双通道 2×2 卷积",
          stdin: `3 3 2 2 1 0
1 2 3 4 5 6 7 8 9
9 8 7 6 5 4 3 2 1
1 0 0 1
0 1 1 0
0.5 -0.5
`,
          expected: `6.500 8.500
12.500 14.500
13.500 11.500
7.500 5.500
`,
        },
        {
          name: "stride 2 下采样",
          stdin: `4 4 1 2 2 0
1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16
1 1 1 1
0
`,
          expected: `14.000 22.000
46.000 54.000
`,
        },
        {
          name: "3×3 kernel 边界补零",
          stdin: `3 3 1 3 1 1
1 2 3 4 5 6 7 8 9
1 1 1 1 1 1 1 1 1
2.5
`,
          expected: `14.500 23.500 18.500
29.500 47.500 35.500
26.500 41.500 30.500
`,
        },
      ],
    },
  },
  {
    id: "int8-gemm",
    trackId: "inference",
    order: 0,
    chapter: "P04 / 量化计算",
    module: "张量与核心算子",
    title: "int8 GEMM：零点、缩放与 int32 累加",
    subtitle: "量化的本质是仿射映射，整数矩阵乘只是它的中间步骤。",
    difficulty: 3,
    minutes: 40,
    tags: ["int8", "quantization", "GEMM", "zero-point"],
    objectives: [
      "写出仿射量化的量化与反量化公式",
      "推导 int8 点积的零点修正项",
      "用 int32 累加并估算溢出边界",
      "在 epilogue 完成 per-tensor 或 per-channel 反量化",
    ],
    concepts: [
      {
        type: "p",
        text: "仿射量化把浮点映射到整数：q = clamp(round(x/s) + z, qmin, qmax)，反量化是 x ≈ s·(q − z)。s 是缩放因子，z 是零点，负责把浮点的 0 精确映射到整数域。对称量化取 z=0、范围 ±127；非对称量化用 z≠0，能把 0..255 的激活用满。权重通常对称，激活常用非对称。",
      },
      {
        type: "p",
        text: "两个量化张量做矩阵乘，要先在整数域算点积，再回到浮点。把 a = sa(A − za)、b = sb(B − zb) 代入，得到 sum a·b = sa·sb·[sum A·B − zb·sum A − za·sum B + K·za·zb]。方括号里全是整数：主项是 int8 点积，后三项是零点修正。修正项可以预计算成每行、每列的偏移，避免在 K 循环里反复做减法。",
      },
      {
        type: "code",
        title: "整数点积与 epilogue 反量化",
        code: `std::int32_t dot_i8(const std::int8_t* a, const std::int8_t* b, int k) {
    std::int32_t acc = 0;
    for (int i = 0; i < k; ++i) {
        acc += static_cast<std::int32_t>(a[i]) * b[i];
    }
    return acc;
}

// 反量化：零点修正与两个 scale 一起放进 epilogue
float out = (acc - zb * sum_a - za * sum_b + k * za * zb) * sa * sb;`,
      },
      {
        type: "p",
        text: "为什么用 int32 累加：int8 乘 int8 最大 127×127=16129，K=1024 时上界约 1650 万，int32 绰绰有余；但若激活用 uint8（0..255）、权重 int8，255×127×K 在 K 超过约 6.6 万时才会逼近 2³¹，常规层远达不到。需要注意的是指令层面的饱和：x86 的 pmaddubsw 会做饱和加法，必须改用 vpmaddwd 或分块，ARM 的 sdot 则直接给出 int32 结果。",
      },
      {
        type: "p",
        text: "per-channel 量化给权重的每个输出通道一个独立 scale，激活仍用 per-tensor。反量化时 y[j] = acc[j]·sa·sb[j]，向量化只需一次乘加。它比 per-tensor 更准，因为每个通道的动态范围不同；代价是 epilogue 多一次查表或向量乘，以及权重打包时要按通道对齐。",
      },
      {
        type: "table",
        headers: ["方案", "零点", "精度", "实现成本"],
        rows: [
          ["per-tensor 对称", "0", "一般，受离群值影响", "最低"],
          ["per-tensor 非对称", "非 0", "较好，激活友好", "低，需零点修正"],
          ["per-channel 权重", "通常 0", "好，通道间解耦", "中，epilogue 查表"],
          ["per-channel + 非对称", "非 0", "最好", "高，修正项多"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "四舍五入与饱和的顺序",
        text: "量化时必须先 round 再 clamp，顺序反了会在边界产生系统性偏差。round 用就近取整，不要用截断；校准时用 percentile 而不是绝对 min/max，能避免单个离群点把整层压扁。",
      },
    ],
    deepDive: [
      { type: "h", text: "把零点修正写成矩阵形式" },
      {
        type: "p",
        text: "记 A 为 M×K、B 为 K×N，则 C = A·B − zb·(1·B) − za·(A·1) + K·za·zb。括号里的两项分别是 B 的列和与 A 的行和，都可以在打包阶段算好。真正进入 K 循环的只有 A·B 的 int8 点积，修正全部在 epilogue 完成。这也是为什么量化 GEMM 的内核结构与浮点 GEMM 几乎一样，只多了一个整数 epilogue。",
      },
      {
        type: "p",
        text: "整数累加没有舍入，累加顺序不影响结果，这让量化推理天然可复现；浮点 GEMM 则做不到逐 bit 一致。复现性对端侧很重要：同一张图在不同线程数、不同分块下应当给出完全相同的结果，方便做回归与差分测试。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "int32 也会溢出",
        text: "uint8 激活乘 int8 权重时，上界是 255×127×K，K 超过约 6.6 万才会逼近 2³¹，常规卷积远达不到；但如果把 bias 或多次累加的结果继续用 int32 累加，或者 K 异常大，就要改成 int64 或分段累加。溢出不会报错，只会静默回绕。",
      },
      {
        type: "p",
        text: "面试延伸：量化模型为什么仍以浮点输出？因为反量化把整数域映射回浮点，后续的 LayerNorm、Softmax 通常仍用浮点；全整数管线需要把所有算子都量化，误差与工程复杂度都会上升。端侧常见的是量化卷积加浮点归一化的混合图，在算子边界插入 dequant 与 quant 节点。",
      },
    ],
    quiz: [
      {
        q: "int8 点积为什么用 int32 累加？",
        options: [
          "int8 加法会饱和",
          "int8 乘加的结果可能超出 int16 甚至 int8 范围",
          "int32 的指令更快",
          "为了支持浮点输出",
        ],
        answer: 1,
        explanation:
          "127×127×K 很快超过 16 位；int32 能容纳常见层长的累加，现代 SIMD 也直接提供 int8 到 int32 的点积指令。",
      },
      {
        q: "非对称量化中，零点 z 的主要作用是？",
        options: [
          "加快乘法",
          "把浮点 0 精确映射到整数域，并用满整数范围",
          "减小权重大小",
          "省掉反量化",
        ],
        answer: 1,
        explanation:
          "z 是仿射映射的平移项，让浮点 0 对应某个整数；这样 ReLU 后的全非负激活也能用满 0..255 的范围。",
      },
    ],
    interview: [
      {
        q: "对称量化和非对称量化怎么选？",
        a: "权重通常对称：分布以 0 为中心，z=0，实现简单，点积不需要零点修正。激活常非对称：ReLU 之后全非负，用 z≠0 能把 0..255 用满，量化误差更小。代价是 GEMM 多两项修正，需要在 epilogue 里减掉行和与列和。实际框架多是权重对称、激活非对称的混合方案。",
      },
      {
        q: "int8 GEMM 的反量化放在哪里？为什么不能每算一个 k 就反量化？",
        a: "放在 epilogue，一次算完整行的 int32 累加后统一乘 sa·sb 并加 bias。每算一个 k 就反量化会把整数运算变回浮点，失去 int8 的吞吐优势，还会引入 K 次舍入误差；正确做法是整数域累加到底，最后只做一次仿射变换。",
      },
    ],
    exercise: {
      title: "int8 矩阵乘与反量化",
      brief:
        "读取两个 int8 矩阵、零点与缩放因子，用整数累加计算乘积，再反量化输出。",
      requirements: [
        "读入 M K N 三个整数",
        "读入 M·K 与 K·N 个 int8 值，按整数读入即可",
        "读入 za、zb 两个零点与 sa、sb 两个缩放因子",
        "用 int32 或 int64 累加 (A−za)·(B−zb)",
        "输出 M 行 N 列反量化结果，固定 3 位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>

int main() {
    int M = 0, K = 0, N = 0;
    std::cin >> M >> K >> N;
    std::vector<int> A(static_cast<std::size_t>(M) * K);
    for (int& v : A) std::cin >> v;
    std::vector<int> B(static_cast<std::size_t>(K) * N);
    for (int& v : B) std::cin >> v;
    int za = 0, zb = 0;
    std::cin >> za >> zb;
    double sa = 0.0, sb = 0.0;
    std::cin >> sa >> sb;

    // TODO: 三重循环计算 acc = sum((A - za) * (B - zb))，累加用 64 位整数
    // TODO: 乘以 sa * sb 后按行打印，固定 3 位小数

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cstdint>

int main() {
    int M = 0, K = 0, N = 0;
    std::cin >> M >> K >> N;
    std::vector<int> A(static_cast<std::size_t>(M) * K);
    for (int& v : A) std::cin >> v;
    std::vector<int> B(static_cast<std::size_t>(K) * N);
    for (int& v : B) std::cin >> v;
    int za = 0, zb = 0;
    std::cin >> za >> zb;
    double sa = 0.0, sb = 0.0;
    std::cin >> sa >> sb;

    std::cout << std::fixed << std::setprecision(3);
    for (int i = 0; i < M; ++i) {
        for (int j = 0; j < N; ++j) {
            std::int64_t acc = 0;
            for (int k = 0; k < K; ++k) {
                acc += static_cast<std::int64_t>(A[static_cast<std::size_t>(i) * K + k] - za)
                     * static_cast<std::int64_t>(B[static_cast<std::size_t>(k) * N + j] - zb);
            }
            if (j != 0) std::cout << ' ';
            std::cout << static_cast<double>(acc) * sa * sb;
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "先把每个元素减去零点再相乘，累加用 64 位整数避免中间溢出；最后统一乘 sa·sb，只做一次浮点舍入。",
      success:
        "你走完了一次完整的量化 GEMM。下一步，回到浮点，看看 LayerNorm 的归约为什么容易失稳。",
      tests: [
        {
          name: "带零点的 2×3 乘 3×2",
          stdin: `2 3 2
1 2 3 4 5 6
1 0 0 1 2 2
-1 2
0.5 0.25
`,
          expected: `-1.000 -0.875
-2.125 -2.000
`,
        },
        {
          name: "单元素与负权重",
          stdin: `1 1 1
7
-3
0 0
0.5 0.25
`,
          expected: `-2.625
`,
        },
        {
          name: "负零点与 2×2 乘 2×3",
          stdin: `2 2 3
-5 9 4 -2
1 -2 3 -4 5 -6
-3 1
0.1 0.2
`,
          expected: `-1.200 1.080 -1.760
-0.100 -0.340 0.140
`,
        },
      ],
    },
  },
  {
    id: "layernorm",
    trackId: "inference",
    order: 0,
    chapter: "P05 / 归一化算子",
    module: "数值与计算图",
    title: "LayerNorm：两遍归约与一个 eps",
    subtitle: "均值、方差、缩放平移；稳定性藏在归约顺序里。",
    difficulty: 3,
    minutes: 36,
    tags: ["LayerNorm", "reduction", "variance", "eps"],
    objectives: [
      "写出 LayerNorm 的前向公式与两遍归约",
      "解释 eps 与方差为 0 时的数值行为",
      "对比两遍法与 Welford 的精度和成本",
      "把 gamma 与 beta 折叠进相邻线性层",
    ],
    concepts: [
      {
        type: "p",
        text: "LayerNorm 对每个样本在特征维上做归一化：μ = (1/N)·Σx，σ² = (1/N)·Σ(x−μ)²，y = (x−μ)/√(σ²+ε)·γ + β。它不依赖 batch，训练与推理行为一致，因此在 Transformer 里取代了 BatchNorm。γ 与 β 是可学习的仿射参数，让网络能退回恒等映射。",
      },
      {
        type: "p",
        text: "最直接的实现是两遍归约：第一遍求和得到 μ，第二遍求 (x−μ)² 的和得到 σ²，再乘 rsqrt(σ²+ε)。两遍都要读 x，但数值稳定、容易并行，也是大多数框架的参考实现。另一条路是 Welford 递推，一遍同时更新均值与二阶矩，数值更稳，代价是循环里有除法，向量化更麻烦。",
      },
      {
        type: "code",
        title: "一行 LayerNorm 的归约",
        code: `double mean = 0.0;
for (int i = 0; i < N; ++i) mean += x[i];
mean /= N;

double var = 0.0;
for (int i = 0; i < N; ++i) {
    const double d = x[i] - mean;
    var += d * d;
}
var /= N;

const double inv = 1.0 / std::sqrt(var + eps);
for (int i = 0; i < N; ++i) {
    y[i] = (x[i] - mean) * inv * gamma[i] + beta[i];
}`,
      },
      {
        type: "p",
        text: "不要用 E[x²]−E[x]² 的公式。当均值很大、方差很小时，两个相近的大数相减会发生灾难性抵消：比如 x 全在 1e4 附近、方差只有 1，E[x²] 约 1e8，浮点尾数根本留不住那点差异。两遍法先减均值再平方，误差只来自求和顺序；Welford 则把差值控制在当前量级，二者都更安全。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "eps 不是越小越好",
        text: "σ² 为 0 时，归一化变成 0/0，全靠 eps 兜底。eps 太小会让输出被噪声放大，FP16 下还可能溢出；eps 太大则削弱归一化效果。训练常用 1e-5，推理可降到 1e-6，但必须与训练时保持一致，否则分布会漂移。",
      },
      {
        type: "p",
        text: "精度上，输入是 FP16 时归约必须用 FP32：8192 个 FP16 相加，累加器很快饱和到 2048 就停止增长。分块求和再合并能进一步降低误差，块内用向量累加、块间用标量合并，兼顾速度与精度。推理引擎通常把 LayerNorm 的归约固定成 FP32，输出再转回 FP16。",
      },
      {
        type: "table",
        headers: ["方法", "归一化维度", "是否减均值", "依赖 batch"],
        rows: [
          ["LayerNorm", "特征维（每样本）", "是", "否"],
          ["RMSNorm", "特征维（每样本）", "否", "否"],
          ["BatchNorm", "batch 维（每通道）", "是", "是，推理用滑动统计"],
        ],
      },
      {
        type: "p",
        text: "推理时 gamma 与 beta 常常可以折叠掉。如果 LayerNorm 后面紧接线性层 W·y + b，把 y 的表达式代入，W 的每一列可以乘上 γ、b 可以吸收 β，整个归一化就只剩一次缩放。前提是 μ、σ 在推理时是常量；对 LayerNorm 来说它们依赖当前输入，所以只能折 γ 与 β，不能折 μ 与 σ。这一点常被面试官拿来区分 LayerNorm 与 BatchNorm。",
      },
    ],
    deepDive: [
      { type: "h", text: "RMSNorm 为什么能省掉一半归约" },
      {
        type: "p",
        text: "RMSNorm 只做 y = x / √(mean(x²) + ε) · γ，不减均值。它假设特征已经近似零均值，省掉一次求均值的归约和一次减法，在 hidden 很大时能省 10%–20% 的时间。代价是对均值偏移敏感，某些模型上精度略降；LLaMA 系列大量使用它，是因为实测效果与 LayerNorm 接近而更便宜。",
      },
      {
        type: "p",
        text: "数值上，mean(x²) 仍然可能溢出：FP16 下 x=100 时 x² 就到 1e4，接近上限。所以 RMSNorm 的平方和也要用 FP32 累加，或者在平方前先做缩放。工程实现通常把整个归约放进 FP32，再一次性转回低精度。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "融合残差与 LayerNorm",
        text: "Transformer 里残差加法与 LayerNorm 紧挨着，单独执行要读两次、写两次。把两者融合成一个 kernel：读 x 与残差、相加、原地归一化，访存从四次降到两次，是端侧最划算的融合之一。",
      },
      {
        type: "p",
        text: "面试延伸：pre-norm 与 post-norm 的区别不在数学，而在梯度路径。pre-norm 把归一化放在子层之前，残差主干上是恒等路径，深层模型更容易训练；post-norm 需要 warmup 与更细的学习率。推理引擎关心的是算子顺序，因为它决定哪些归一化能被折叠、哪些必须保留。",
      },
    ],
    quiz: [
      {
        q: "LayerNorm 与 BatchNorm 的关键区别是？",
        options: [
          "LayerNorm 沿特征维归一化，不依赖 batch",
          "LayerNorm 不需要可学习参数",
          "BatchNorm 只在推理时生效",
          "LayerNorm 只用于卷积",
        ],
        answer: 0,
        explanation:
          "LayerNorm 对每个样本独立统计特征维；BatchNorm 沿 batch 维统计每个通道，推理时用滑动均值与方差。",
      },
      {
        q: "为什么 LayerNorm 不建议用 E[x²]−E[x]² 计算方差？",
        options: [
          "计算量更大",
          "均值大、方差小时会发生灾难性抵消",
          "无法向量化",
          "eps 会失效",
        ],
        answer: 1,
        explanation:
          "两个相近的大数相减会丢掉有效位；先减均值再平方的两遍法只承受求和误差，数值上安全得多。",
      },
    ],
    interview: [
      {
        q: "LayerNorm 的 eps 起什么作用？调大调小各有什么后果？",
        a: "eps 加在方差上再开方，避免 σ=0 时除零，也给低精度下的方差估计留余量。调小能保留更多归一化强度，但 FP16 下方差很小时 inv 会被放大，噪声与溢出风险上升；调大则输出更接近线性，归一化变弱。它必须与训练时一致，推理端不能随手改。",
      },
      {
        q: "如何把 LayerNorm 融合进相邻的线性层？",
        a: "把 y = xhat·γ + β 代入 W·y + b，得到 (W·diag(γ))·xhat + (Wβ + b)，于是 γ 折进 W 的列、β 折进 bias，归一化后只剩一次缩放。μ 与 σ 依赖当前输入，不能在权重里预先折掉，只能在运行时算；这也是 LayerNorm 与 BatchNorm 在推理图优化上的最大差别。",
      },
    ],
    exercise: {
      title: "LayerNorm 前向：均值、方差与仿射",
      brief:
        "对每一行做 LayerNorm：求均值与总体方差，归一化后乘 gamma 加 beta，输出固定 3 位小数。",
      requirements: [
        "读入行数 M 与列数 N",
        "读入 M·N 个输入值，按行优先",
        "读入 N 个 gamma 与 N 个 beta",
        "读入 eps，方差按总体方差（除以 N）计算",
        "逐行输出归一化结果，固定 3 位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>

int main() {
    int rows = 0, cols = 0;
    std::cin >> rows >> cols;
    std::vector<double> x(static_cast<std::size_t>(rows) * cols);
    for (double& v : x) std::cin >> v;
    std::vector<double> gamma(cols), beta(cols);
    for (double& v : gamma) std::cin >> v;
    for (double& v : beta) std::cin >> v;
    double eps = 0.0;
    std::cin >> eps;

    // TODO: 逐行求均值与总体方差
    // TODO: 用 1/sqrt(var + eps) 归一化，再乘 gamma 加 beta
    // TODO: 逐行打印，固定 3 位小数

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>

int main() {
    int rows = 0, cols = 0;
    std::cin >> rows >> cols;
    std::vector<double> x(static_cast<std::size_t>(rows) * cols);
    for (double& v : x) std::cin >> v;
    std::vector<double> gamma(cols), beta(cols);
    for (double& v : gamma) std::cin >> v;
    for (double& v : beta) std::cin >> v;
    double eps = 0.0;
    std::cin >> eps;

    std::cout << std::fixed << std::setprecision(3);
    for (int r = 0; r < rows; ++r) {
        const double* row = &x[static_cast<std::size_t>(r) * cols];
        double mean = 0.0;
        for (int c = 0; c < cols; ++c) mean += row[c];
        mean /= cols;
        double var = 0.0;
        for (int c = 0; c < cols; ++c) {
            const double d = row[c] - mean;
            var += d * d;
        }
        var /= cols;
        const double inv = 1.0 / std::sqrt(var + eps);
        for (int c = 0; c < cols; ++c) {
            if (c != 0) std::cout << ' ';
            std::cout << (row[c] - mean) * inv * gamma[c] + beta[c];
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "先求 mean，再求 Σ(x−mean)²/N；用 double 累加，最后乘 1/sqrt(var+eps)，再乘 gamma 加 beta。",
      success:
        "你处理完了一次带 eps 的归约。下一步，看 GELU 的两种写法差在哪里。",
      tests: [
        {
          name: "标准两行归一化",
          stdin: `2 4
1 2 3 4
2 4 6 8
1 1 1 1
0 0 0 0
0.00001
`,
          expected: `-1.342 -0.447 0.447 1.342
-1.342 -0.447 0.447 1.342
`,
        },
        {
          name: "非平凡 gamma 与 beta",
          stdin: `1 3
0.5 1.5 2.5
2 1 0.5
0.1 -0.1 0
0.00001
`,
          expected: `-2.349 -0.100 0.612
`,
        },
        {
          name: "两列方差归一",
          stdin: `2 2
1 3 10 20
1 1
0 0
0.000001
`,
          expected: `-1.000 1.000
-1.000 1.000
`,
        },
      ],
    },
  },
  {
    id: "gelu",
    trackId: "inference",
    order: 0,
    chapter: "P06 / 激活函数",
    module: "数值与计算图",
    title: "GELU：精确 erf 与 tanh 近似",
    subtitle: "同一个激活函数，误差不到千分之一，指令数却差一截。",
    difficulty: 2,
    minutes: 30,
    tags: ["GELU", "activation", "erf", "tanh"],
    objectives: [
      "写出 GELU 的精确式与 tanh 近似式",
      "估算两种实现的数值差异与适用场景",
      "解释 tanh 近似中三次项的作用",
      "在端侧按精度预算选择实现",
    ],
    concepts: [
      {
        type: "p",
        text: "GELU（高斯误差线性单元）定义为 GELU(x) = x·Φ(x)，Φ 是标准正态分布的累积分布函数，等价于 0.5·x·(1 + erf(x/√2))。它来自对 Dropout 的随机正则做期望：以输入为正态分布为前提，输出是 x 被保留概率的期望。曲线光滑，负值区有一个很小的负输出，不像 ReLU 那样直接截断。",
      },
      {
        type: "p",
        text: "精确式里的 erf 在多数 libm 里是分段多项式加特殊值处理，几十条指令，还可能有分支。端侧更常用 tanh 近似：GELU(x) ≈ 0.5·x·(1 + tanh(√(2/π)·(x + 0.044715·x³)))。三次项用来拟合 erf 在两侧的饱和形状，0.044715 是拟合系数；在 [-6,6] 上最大绝对误差约 4.7×10⁻⁴，对 FP16 推理基本可以忽略。",
      },
      {
        type: "code",
        title: "两种写法",
        code: `constexpr double kSqrt2 = 1.4142135623730951;
constexpr double kSqrt2OverPi = 0.7978845608028654;

double geluErf(double x) {
    return 0.5 * x * (1.0 + std::erf(x / kSqrt2));
}

double geluTanh(double x) {
    return 0.5 * x
         * (1.0 + std::tanh(kSqrt2OverPi * (x + 0.044715 * x * x * x)));
}`,
      },
      {
        type: "p",
        text: "两种实现的差异有多大：x=±1 时约 1.5×10⁻⁴，x=±2 时约 1×10⁻⁴，x=±3 时约 4×10⁻⁴，峰值在 ±3 附近。绝对值不大，但会逐层累积：深网络的激活误差会进入下一层的权重乘加，量化模型里还可能跨过舍入边界。上线前要用同一批输入做逐层对比，而不是只看单算子。",
      },
      {
        type: "table",
        headers: ["实现", "典型指令", "最大误差", "适用场景"],
        rows: [
          ["erf 精确式", "多项式加分支，数十条", "相对参考为零", "训练、精度回归"],
          ["tanh 近似", "一次 exp 或硬件 tanh", "约 4.7e-4", "端侧推理、FP16"],
          ["查表或分段线性", "几次 load 加插值", "取决于表大小", "定点、NPU 查找表"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "近似不是越准越好",
        text: "有些 NPU 的 tanh 指令本身只有 8 到 10 位有效精度，再叠加近似式的误差，端到端可能超过 1e-3。此时改用查表或分段多项式反而更稳。选择实现前先确认硬件指令的精度，再决定用哪条公式。",
      },
      {
        type: "p",
        text: "变体也值得知道：QuickGELU 用 x·sigmoid(1.702x) 近似，误差到 2×10⁻² 量级，但只依赖 sigmoid，适合只有 sigmoid 硬件的加速器；SiLU（Swish）是 x·sigmoid(x)，形状与 GELU 接近，计算更便宜。模型结构决定了激活，推理引擎不能随意替换，但在导出阶段可以按精度预算选择同一函数的等价实现。",
      },
      {
        type: "p",
        text: "实现细节：x 很大时 x³ 可能溢出，FP16 下 x 超过约 40 就会得到 inf，但此时 tanh 已饱和到 1，可以先 clamp 再算；x 为 0 时结果应精确为 0，注意负零的输出格式；用 double 还是 float 取决于输入精度，FP16 输入配 FP32 中间量通常最稳。",
      },
    ],
    deepDive: [
      { type: "h", text: "erf 是怎么算出来的" },
      {
        type: "p",
        text: "C 标准库的 erf 通常用 Abramowitz-Stegun 7.1.26 一类的有理逼近：把 |x| 分区间，用 exp(−x²) 乘一个有理多项式，绝对误差约 1.5×10⁻⁷。它没有简单的初等闭式，所以硬件一般不直接提供，只能靠多项式或查表。tanh 则常由 exp 组合或硬件指令给出，端侧更容易加速。",
      },
      {
        type: "p",
        text: "tanh 近似之所以成立，是因为 erf 与 tanh 都是 S 形、奇对称、在 0 附近斜率相同；用 tanh 去拟合 erf，再补一个三次项修正饱和区的曲率，就能把误差压到 1e-4 量级。系数 0.044715 来自最小二乘拟合，换成别的系数误差会变大，所以不要随手改。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先定精度预算，再选实现",
        text: "端到端允许的误差通常以任务指标衡量，而不是单算子误差。先做一次全模型的 float 与近似实现对比，看 top-1 或 perplexity 的变化，再决定是否值得为几个 ulp 换更贵的 erf。",
      },
      {
        type: "p",
        text: "面试延伸：GELU 与 ReLU 的差别不只是形状。ReLU 在负区梯度为 0，可能造成神经元死亡；GELU 在负区有非零梯度与小负输出，训练更平滑，但计算更贵。Transformer 普遍用 GELU 或 SiLU，CNN 仍大量用 ReLU，因为端侧算力预算不同。",
      },
    ],
    quiz: [
      {
        q: "GELU 的 tanh 近似中，三次项 0.044715x³ 的作用是？",
        options: [
          "加快收敛",
          "拟合 erf 在两侧的饱和形状，降低近似误差",
          "防止梯度消失",
          "把输出限制在 0 到 1",
        ],
        answer: 1,
        explanation:
          "tanh 主体负责 S 形，三次项修正两侧曲率；系数由最小二乘拟合得到，去掉它误差会明显变大。",
      },
      {
        q: "关于 GELU 的两种实现，哪项正确？",
        options: [
          "erf 精确式在端侧总是更快",
          "tanh 近似最大绝对误差约 4.7e-4，适合 FP16 推理",
          "tanh 近似在 x=0 处不为 0",
          "两者在数学上完全等价",
        ],
        answer: 1,
        explanation:
          "tanh 近似在 [-6,6] 上误差约 4.7e-4，远小于 FP16 的表示精度，同时省掉 erf 的多项式与分支。",
      },
    ],
    interview: [
      {
        q: "GELU 的精确式与 tanh 近似差多少？端侧怎么选？",
        a: "在 [-6,6] 上 tanh 近似的最大绝对误差约 4.7×10⁻⁴，x=±3 附近最大，0 附近几乎为零。端侧若硬件有快速 tanh 或 FP16 精度足够，选近似式，省掉 erf 的分支与多项式；若做精度回归、训练或误差预算很紧，用 erf 精确式。还要确认硬件 tanh 指令本身的有效位数，否则叠加误差可能超过 1e-3。",
      },
      {
        q: "为什么 Transformer 普遍用 GELU 而不是 ReLU？",
        a: "GELU 光滑、在负区保留小负输出与非零梯度，优化更平滑，实验上在深层 Transformer 里收敛更好；ReLU 在负区硬截断，容易出现神经元失活。代价是 GELU 需要 erf 或 tanh，计算更贵，所以端侧常用 tanh 近似或查表来换速度。",
      },
    ],
    exercise: {
      title: "GELU：erf 与 tanh 两种实现",
      brief:
        "读取模式和一组输入，按指定实现计算 GELU，逐行输出结果。",
      requirements: [
        "读入模式字符串（erf 或 tanh）与个数 n",
        "读入 n 个浮点数",
        "erf 模式用 0.5·x·(1+erf(x/√2))",
        "tanh 模式用 0.5·x·(1+tanh(√(2/π)(x+0.044715x³)))",
        "每个结果单独一行，固定 3 位小数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <string>

int main() {
    std::string mode;
    int n = 0;
    std::cin >> mode >> n;
    std::vector<double> x(n);
    for (double& v : x) std::cin >> v;

    // TODO: 按 mode 分支，erf 模式用 std::erf，tanh 模式带三次项修正
    // TODO: 每个结果单独一行，固定 3 位小数

    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <string>

int main() {
    std::string mode;
    int n = 0;
    std::cin >> mode >> n;
    std::vector<double> x(n);
    for (double& v : x) std::cin >> v;

    constexpr double kSqrtTwo = 1.4142135623730951;
    constexpr double kSqrtTwoOverPi = 0.7978845608028654;
    std::cout << std::fixed << std::setprecision(3);
    for (double v : x) {
        double y = 0.0;
        if (mode == "erf") {
            y = 0.5 * v * (1.0 + std::erf(v / kSqrtTwo));
        } else {
            const double inner = kSqrtTwoOverPi * (v + 0.044715 * v * v * v);
            y = 0.5 * v * (1.0 + std::tanh(inner));
        }
        std::cout << y << '\\n';
    }
    return 0;
}`,
      hint: "先算 x³ 再乘 0.044715；√(2/π) 可以写成 0.7978845608028654，避免依赖 M_PI。",
      success:
        "你完成了数值与计算图的最后一课。回到算子清单，挑一个真实模型逐层对照着算一遍。",
      tests: [
        {
          name: "tanh 模式正负对称",
          stdin: `tanh 6
-2 -0.5 0 0.5 1 2
`,
          expected: `-0.045
-0.154
0.000
0.346
0.841
1.955
`,
        },
        {
          name: "erf 模式同组输入",
          stdin: `erf 6
-2 -0.5 0 0.5 1 2
`,
          expected: `-0.046
-0.154
0.000
0.346
0.841
1.954
`,
        },
        {
          name: "饱和区与小数输入",
          stdin: `tanh 4
3 -3 0.1 4
`,
          expected: `2.996
-0.004
0.054
4.000
`,
        },
      ],
    },
  },
];
