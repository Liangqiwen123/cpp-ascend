// Native Lab · 端侧推理扩建 A：步长视图 / 分块 GEMM / 寄存器微内核
// 与 inference.js 共用同一套 schema：concepts 只使用 p / h / code / table / callout / list。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖外部库与文件系统。

export const INFERENCE_LAB_PLUS2_A_LESSONS = [
  {
    id: "tensor-strides",
    trackId: "inference",
    module: "张量与核心算子",
    chapter: "P13 / 步长与视图",
    title: "步长视图：转置、切片与连续化",
    subtitle: "形状只描述逻辑，步长才决定内存；会看 stride，才知道一次转置到底免不免费。",
    difficulty: 2,
    minutes: 22,
    tags: ["stride", "view", "transpose", "切片", "contiguous"],
    objectives: [
      "用 shape、stride 与 offset 推导任意维索引的线性地址",
      "判断转置、切片与广播视图是否连续，并估算连续化的代价",
      "用步长遍历实现零拷贝转置与按视图取数",
    ],
    concepts: [
      {
        type: "p",
        text: "张量在内存里不是一个整体，而是四件东西的组合：一块 storage、一个 storage_offset、一组 shape、一组 stride。索引 (i0, i1, …, ir-1) 对应的线性位置，等于 offset 加上各维索引与对应步长的乘积之和。shape 只回答逻辑上有多少个元素，stride 才回答沿某一维走一步地址要跳多远。当且仅当从最右维开始，每一维的 stride 都等于它右边所有维度大小的乘积时，这个视图才是行优先连续的。",
      },
      {
        type: "table",
        headers: ["视图", "shape", "stride", "offset", "连续"],
        rows: [
          ["原始 NCHW", "2 3 4 5", "60 20 5 1", "0", "是"],
          ["置换为 NHWC", "2 4 5 3", "60 5 1 20", "0", "否"],
          ["切出通道 1 到 2", "2 2 4 5", "60 20 5 1", "20", "否"],
          ["通道广播到 3", "2 3 4 5", "20 0 5 1", "0", "否"],
        ],
      },
      {
        type: "code",
        title: "视图与连续性的最小表达",
        code: `struct TensorView {
    const double* data = nullptr;
    std::size_t offset = 0;
    int shape[4] = {1, 1, 1, 1};
    std::size_t stride[4] = {0, 0, 0, 0};

    std::size_t index(int i0, int i1, int i2, int i3) const {
        return offset + i0 * stride[0] + i1 * stride[1]
             + i2 * stride[2] + i3 * stride[3];
    }
};

bool is_contiguous(const int shape[4], const std::size_t stride[4]) {
    std::size_t expected = 1;
    for (int i = 3; i >= 0; --i) {
        if (shape[i] == 1) continue;
        if (stride[i] != expected) return false;
        expected *= static_cast<std::size_t>(shape[i]);
    }
    return true;
}`,
      },
      {
        type: "p",
        text: "转置之所以能做到零拷贝，是因为它只交换 shape 与 stride 的对应关系，一个字节都不搬。以 3×4 的行优先矩阵为例，原视图 shape 是 (3,4)、stride 是 (4,1)；转置视图 shape 变成 (4,3)、stride 变成 (1,4)。逻辑上确实转过来了，物理上仍是同一块 storage。类似的还有切片、广播、对角线视图，它们都只改元数据。",
      },
      {
        type: "p",
        text: "但零拷贝不等于零代价。按转置视图的行优先顺序遍历时，逻辑相邻的两个元素在内存里相隔一个原行宽。1024×1024 的 double 矩阵，列方向步长是 8 KB，每次访问都会落到新的缓存行，64 字节的缓存行只用到 8 字节，有效带宽一下子掉到八分之一。数据没搬，访存模式却从顺序变成了跳跃。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "非连续视图不能当作连续内存交付",
        text: "把 transpose 或 slice 得到的视图直接 memcpy、直接传给要求连续输入的 kernel、或者按字节写入文件，得到的都是错误结果。要么在调用前做一次连续化，要么让下游算子显式接受 stride 并按步长寻址。框架里最常见的 bug 就出在「看起来形状对了」这一步。",
      },
      {
        type: "p",
        text: "切片只动两个元数据：storage_offset 加上起点乘以该维步长，shape 改成切出的长度。它不复制、不重新分配，因此切片的生命周期受制于原 storage。一个常见的错误是切出一块小视图后释放了原张量，视图还在，底层 storage 已经没了；另一个错误是对切片做原地写入，悄悄改掉了原张量，而调用方以为那是一份副本。",
      },
      {
        type: "code",
        title: "切片只改 offset 与 shape",
        code: `TensorView slice(const TensorView& src, int dim, int start, int length) {
    TensorView out = src;
    out.offset += static_cast<std::size_t>(start) * src.stride[dim];
    out.shape[dim] = length;
    return out;
}`,
      },
      {
        type: "h",
        text: "连续化是一笔显式交易",
      },
      {
        type: "p",
        text: "连续化（contiguous）会新建一块 storage，按目标顺序把元素逐个读出来再写进去，至少要一次读加一次写，带宽成本约等于两倍张量字节数，外加一次分配。判断值不值得，看这个视图后面有几个消费者、要被遍历几遍。只有一个消费者时，把步长直接折进它的 kernel 几乎总是更便宜；有多个消费者、或者下游是只接受连续输入的第三方库时，先物化一次反而更省。",
      },
      {
        type: "table",
        headers: ["场景", "建议", "原因"],
        rows: [
          ["转置后接 GEMM", "在 GEMM 内按转置步长读或先打包", "避免多一次全量往返"],
          ["按通道切片送下一层", "保留视图，下游按 stride 取数", "切片本身几乎零成本"],
          ["bias 广播相加", "stride 0 视图并融进 epilogue", "连视图都不必创建"],
          ["reshape 成新形状", "先检查步长是否兼容", "不兼容时 reshape 会复制"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "把 stride 当作图上的元数据传播",
        text: "推理框架在算子之间传递的不只是 shape，还应该有 stride 与 offset。图优化阶段能据此判断某个 transpose 是否可以消掉、某个 concat 是否可以免拷贝。只在真正需要连续输入的算子边界做检查与转换，比每一层都无脑 contiguous 要快得多。",
      },
    ],
    deepDive: [
      { type: "h", text: "stride 是推理框架的通用货币" },
      {
        type: "p",
        text: "PyTorch 的 view 与 reshape 就是两条路：view 要求新形状与现有步长兼容，不复制；reshape 先尝试 view，失败才复制。ONNX 的 Reshape 语义更接近后者，而 Transpose、Slice、Expand 都只描述元数据变化。MLIR 的 memref 直接把 shape、stride、offset 写进类型系统，TVM 的 Tensor 也带 strides，目的都是让编译器看见真实的内存布局，而不是被一个逻辑形状骗过去。理解这一点，才能解释为什么同一个模型在不同框架里 transpose 的开销完全不同。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "重叠视图与生命周期",
        text: "切片、广播、对角线视图都可能让多个逻辑位置指向同一块内存。只要其中任何一个路径可写，就必须假设它们互为别名：写入顺序会决定最终值，编译器也不能随意重排读写。跨线程共享这类视图时，数据竞争更难发现。需要写入就先 clone 成连续张量，在副本上操作。",
      },
    ],
    exercise: {
      title: "转置视图与连续化判定",
      brief:
        "读入一个连续基础张量、一个维度置换和一次切片，生成对应的视图，输出形状、步长、偏移、连续性，并按视图的行优先顺序把元素取出来。",
      requirements: [
        "第一行是 rank，随后一行 rank 个 shape，再一行 rank 个 perm（0 基置换）",
        "随后读 sliceDim、sliceStart、sliceLen，再按行优先读入基础张量的全部元素",
        "基础张量连续：从右往左用后缀积计算 stride；置换后视图第 i 维取基础张量的第 perm[i] 维",
        "切片只把 offset 加上 sliceStart 乘以该维步长，并把该维长度改为 sliceLen",
        "输出 shape、stride、offset、contiguous（yes 或 no）与 data 一行，数据固定 3 位小数；连续判定忽略长度为 1 的维度",
      ],
      starter: `#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int rank = 0;
    if (!(std::cin >> rank)) return 0;
    std::vector<int> shape(static_cast<std::size_t>(rank));
    for (int& d : shape) std::cin >> d;
    std::vector<int> perm(static_cast<std::size_t>(rank));
    for (int& p : perm) std::cin >> p;
    int sliceDim = 0, sliceStart = 0, sliceLen = 0;
    std::cin >> sliceDim >> sliceStart >> sliceLen;

    std::size_t total = 1;
    for (int d : shape) total *= static_cast<std::size_t>(d);
    std::vector<double> base(total);
    for (double& v : base) std::cin >> v;

    (void)perm;
    (void)sliceDim;
    (void)sliceStart;
    (void)sliceLen;
    // TODO: 从右往左算基础步长，再按 perm 生成视图形状与步长
    // TODO: 把切片偏移累加到 offset，并改写该维长度
    // TODO: 从右往左检查 stride 是否等于后缀积，得到连续与否
    // TODO: 按视图行优先顺序用步长取数，输出 shape / stride / offset / contiguous / data

    std::cout << std::fixed << std::setprecision(3);
    return 0;
}`,
      solution: `#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int rank = 0;
    if (!(std::cin >> rank)) return 0;
    std::vector<int> shape(static_cast<std::size_t>(rank));
    for (int& d : shape) std::cin >> d;
    std::vector<int> perm(static_cast<std::size_t>(rank));
    for (int& p : perm) std::cin >> p;
    int sliceDim = 0, sliceStart = 0, sliceLen = 0;
    std::cin >> sliceDim >> sliceStart >> sliceLen;

    std::size_t total = 1;
    for (int d : shape) total *= static_cast<std::size_t>(d);
    std::vector<double> base(total);
    for (double& v : base) std::cin >> v;

    std::vector<std::size_t> baseStride(shape.size(), 1);
    for (int i = rank - 2; i >= 0; --i) {
        baseStride[i] = baseStride[i + 1] * static_cast<std::size_t>(shape[i + 1]);
    }

    std::vector<int> viewShape(shape.size());
    std::vector<std::size_t> viewStride(shape.size());
    for (int i = 0; i < rank; ++i) {
        viewShape[i] = shape[perm[i]];
        viewStride[i] = baseStride[perm[i]];
    }

    std::size_t offset = static_cast<std::size_t>(sliceStart) * viewStride[sliceDim];
    viewShape[sliceDim] = sliceLen;

    bool contiguous = true;
    std::size_t expected = 1;
    for (int i = rank - 1; i >= 0; --i) {
        if (viewShape[i] == 1) continue;
        if (viewStride[i] != expected) {
            contiguous = false;
            break;
        }
        expected *= static_cast<std::size_t>(viewShape[i]);
    }

    std::cout << "shape:";
    for (int d : viewShape) std::cout << ' ' << d;
    std::cout << '\\n';
    std::cout << "stride:";
    for (std::size_t s : viewStride) std::cout << ' ' << s;
    std::cout << '\\n';
    std::cout << "offset: " << offset << '\\n';
    std::cout << "contiguous: " << (contiguous ? "yes" : "no") << '\\n';

    std::size_t count = 1;
    for (int d : viewShape) count *= static_cast<std::size_t>(d);
    std::vector<int> idx(static_cast<std::size_t>(rank), 0);
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "data:";
    for (std::size_t linear = 0; linear < count; ++linear) {
        std::size_t pos = offset;
        for (int i = 0; i < rank; ++i) {
            pos += static_cast<std::size_t>(idx[i]) * viewStride[i];
        }
        std::cout << ' ' << base[pos];
        for (int i = rank - 1; i >= 0; --i) {
            if (++idx[i] < viewShape[i]) break;
            idx[i] = 0;
        }
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "基础步长从右往左算后缀积：最右维是 1，往左乘右边所有维度大小。视图第 i 维直接取 shape[perm[i]] 与 baseStride[perm[i]]。切片只影响 offset 与该维长度。连续判定同样从右往左，遇到长度为 1 的维度跳过，其余维度必须满足 stride 等于已累计的元素数。",
      success:
        "你已经能只看元数据就判断一次转置是否免费、什么时候必须付连续化的钱。下一步，把矩阵乘按缓存大小切块，让重复访存发生在缓存里。",
      tests: [
        {
          name: "二维转置视图",
          stdin: `2
2 3
1 0
0 0 3
1 2 3 4 5 6
`,
          expected: `shape: 3 2
stride: 1 3
offset: 0
contiguous: no
data: 1.000 4.000 2.000 5.000 3.000 6.000
`,
        },
        {
          name: "三维置换后切片",
          stdin: `3
2 3 4
2 0 1
1 1 1
1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24
`,
          expected: `shape: 4 1 3
stride: 1 12 4
offset: 12
contiguous: no
data: 13.000 17.000 21.000 14.000 18.000 22.000 15.000 19.000 23.000 16.000 20.000 24.000
`,
        },
        {
          name: "四维按通道切片",
          stdin: `4
2 3 2 2
0 1 2 3
1 1 2
1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24
`,
          expected: `shape: 2 2 2 2
stride: 12 4 2 1
offset: 4
contiguous: no
data: 5.000 6.000 7.000 8.000 9.000 10.000 11.000 12.000 17.000 18.000 19.000 20.000 21.000 22.000 23.000 24.000
`,
        },
        {
          name: "综合：三维持久置换与偏移",
          stdin: `3
2 2 3
1 2 0
0 1 1
1 2 3 4 5 6 7 8 9 10 11 12
`,
          expected: `shape: 1 3 2
stride: 3 1 6
offset: 3
contiguous: no
data: 4.000 10.000 5.000 11.000 6.000 12.000
`,
        },
        {
          name: "综合：长度为 1 的维度不破坏连续",
          stdin: `3
1 2 3
1 0 2
1 0 1
-2.5 -1.5 -0.5 0.5 1.5 2.5
`,
          expected: `shape: 2 1 3
stride: 3 6 1
offset: 0
contiguous: yes
data: -2.500 -1.500 -0.500 0.500 1.500 2.500
`,
        },
      ],
    },
    quiz: [
      {
        q: "连续张量 shape 为 (2,3,4)、stride 为 (12,4,1)，沿第 1 维从索引 1 切出长度 1 的视图，结果是什么？",
        options: [
          "offset 为 0，stride 改为 (12,0,1)",
          "offset 为 4，stride 仍为 (12,4,1)",
          "offset 为 12，stride 改为 (4,4,1)",
          "数据被复制成新的连续张量",
        ],
        answer: 1,
        explanation:
          "切片只把起点乘以该维步长加到 offset，第 1 维步长是 4，所以 offset 变成 4；shape 改为 (2,1,4)，stride 不变，也没有发生复制。",
      },
      {
        q: "按转置视图的行优先顺序遍历大矩阵，性能明显下降的直接原因是什么？",
        options: [
          "转置时已经复制了一遍数据",
          "逻辑相邻的元素在内存中相隔一个行宽，缓存行利用率低",
          "转置视图是只读的，无法使用向量指令",
          "编译器无法对 double 做加法",
        ],
        answer: 1,
        explanation:
          "转置只交换 shape 与 stride，没有复制；但遍历顺序与物理布局不一致，连续访问会跨大步长，缓存行里的多数字节被浪费。",
      },
    ],
    interview: [
      {
        q: "什么是连续张量？为什么很多算子要求输入连续？",
        a: "连续指按行优先顺序存放：忽略长度为 1 的维度后，从最右维开始每一维的 stride 都等于右边所有维度大小的乘积。要求连续的本质是让 kernel 能用简单的指针加法寻址、按固定宽度向量化、整块 DMA 或 memcpy，并保证相邻元素落在同一缓存行。非连续视图需要按 stride 逐维算地址，访存可能跳跃，向量化和预取都会变难。",
      },
      {
        q: "view 与 reshape 有什么区别？什么时候 reshape 会悄悄复制？",
        a: "view 只改元数据，要求新形状与现有 stride、offset 兼容，不兼容就直接报错；reshape 先尝试零拷贝的视图，失败时分配新内存并复制。转置、切片、广播之后的张量往往不满足 view 的兼容条件，这时 reshape 就会复制。可以用 is_contiguous 或尝试 view 来判断，避免在热路径上无意触发一次全量拷贝。",
      },
    ],
  },
  {
    id: "gemm-tiling",
    trackId: "inference",
    module: "张量与核心算子",
    chapter: "P14 / 分块矩阵乘",
    title: "GEMM 分块：让每次访存服务更多计算",
    subtitle: "算术强度不是算出来的，是分块方式决定的；同样的乘加，缓存命中与否差一个数量级。",
    difficulty: 3,
    minutes: 27,
    tags: ["GEMM", "tiling", "cache-blocking", "locality", "边界处理"],
    objectives: [
      "用 M、N、K 与 TM、TN、TK 写出分块三重循环并保证尾部正确",
      "估算分块工作集与访存次数，解释算术强度为什么提升",
      "说明分块如何改变浮点累加顺序，以及怎样保持结果可复现",
    ],
    concepts: [
      {
        type: "p",
        text: "GEMM 计算 C = A × B：A 是 M×K，B 是 K×N，C 是 M×N，每个输出元素做 K 次乘加，总共 2MNK 次浮点运算。它的难点不在乘加本身，而在数据复用：A 的同一行会被 N 个输出列共用，B 的同一列会被 M 个输出行共用。如果复用发生在缓存里，算力就是瓶颈；如果每次都要回到 DRAM，带宽就是瓶颈。分块的全部目的，是让复用发生在离计算最近的那一层存储里。",
      },
      {
        type: "p",
        text: "最朴素的三重循环是 i-j-k：固定输出 C[i,j]，沿 k 点积。它读 A 的一行是连续的，读 B 的一列却跨了 N 个元素，缓存行里只有一个 double 有用。换成 i-k-j 后，内层沿 j 走：A[i,k] 是标量，B[k,j] 与 C[i,j] 都连续，向量化和预取都友好得多。仅仅交换两层循环，很多实现就能快数倍，这是 GEMM 优化的第一课。",
      },
      {
        type: "table",
        headers: ["循环顺序", "内层访问", "复用情况", "主要问题"],
        rows: [
          ["i-j-k", "A 行连续，B 列跨 N", "C 写一次", "B 列每次新缓存行，带宽浪费"],
          ["i-k-j", "A 标量，B 行与 C 行连续", "C 行留在缓存", "B 行仍可能被下一行挤出"],
          ["k-i-j", "B 行连续，C 行读写", "A 标量广播", "C 被读写 K 次，流量大"],
          ["j-k-i", "A 列跨 K，B 标量", "C 列复用", "A 列跨步，缓存不友好"],
        ],
      },
      {
        type: "p",
        text: "分块在三个方向同时切：把 C 划成 TM×TN 的小块，把 K 划成 TK 的深度块。计算一个 C 块时，只需要 A 的 TM×TK 面板和 B 的 TK×TN 面板，工作集是 (TM·TK + TK·TN + TM·TN) 个元素。只要这个集合能装进 L1 或 L2，A、B 的每个元素就能在缓存里被复用多次，而不是每算一个输出就重新取一遍。",
      },
      {
        type: "code",
        title: "三重分块循环",
        code: `for (int i0 = 0; i0 < M; i0 += TM) {
    const int iEnd = std::min(i0 + TM, M);
    for (int j0 = 0; j0 < N; j0 += TN) {
        const int jEnd = std::min(j0 + TN, N);
        for (int k0 = 0; k0 < K; k0 += TK) {
            const int kEnd = std::min(k0 + TK, K);
            for (int i = i0; i < iEnd; ++i) {
                for (int j = j0; j < jEnd; ++j) {
                    double acc = c[i * N + j];
                    for (int k = k0; k < kEnd; ++k) {
                        acc += a[i * K + k] * b[k * N + j];
                    }
                    c[i * N + j] = acc;
                }
            }
        }
    }
}`,
      },
      {
        type: "table",
        headers: ["方形块边长", "A、B、C 三块工作集", "大致落点"],
        rows: [
          ["8", "约 1.5 KB", "L1，轻松"],
          ["16", "约 6 KB", "L1，仍有空间"],
          ["32", "约 24 KB", "L1，接近 32 KB 上限"],
          ["64", "约 96 KB", "L2，需多级分块"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "分块大小不是越大越好",
        text: "块太小，循环开销和边界浪费占比高；块太大，工作集溢出到 L2 甚至 L3，复用又失效。除了容量，还要看缓存相联度、页表覆盖范围和 TLB：跨页太多的面板会让地址翻译成为新瓶颈。实际值应该在目标机器上扫参数，不要只按公式拍一个 2 的幂。",
      },
      {
        type: "p",
        text: "算术强度定义为浮点运算数除以字节数。如果每个矩阵元素只从 DRAM 读一次，GEMM 的理论流量是 8(MK + KN + MN) 字节，强度为 2MNK 除以这个值；方形矩阵下约为 N/12。朴素 i-j-k 因为 B 列跨步、缓存装不下整行，实际流量常常接近 16MNK 字节，强度只剩约 1/8。分块把一次读入的 A 面板复用 TN 次、B 面板复用 TM 次，流量回落到接近理论值，机器才有可能从带宽受限转为算力受限。",
      },
      {
        type: "code",
        title: "把尾部处理拆开",
        code: `// 主块：三个方向都满，循环次数固定，便于展开与向量化
for (int i = i0; i < i0 + TM; ++i) {
    for (int j = j0; j < j0 + TN; ++j) {
        for (int k = k0; k < k0 + TK; ++k) {
            c[i * N + j] += a[i * K + k] * b[k * N + j];
        }
    }
}

// 尾部：单独处理，三个方向都用 min 截断
const int iEnd = std::min(i0 + TM, M);
const int jEnd = std::min(j0 + TN, N);
const int kEnd = std::min(k0 + TK, K);
for (int i = i0; i < iEnd; ++i) {
    for (int j = j0; j < jEnd; ++j) {
        for (int k = k0; k < kEnd; ++k) {
            c[i * N + j] += a[i * K + k] * b[k * N + j];
        }
    }
}`,
      },
      {
        type: "p",
        text: "分块不改变数学结果，却改变了累加顺序。浮点加法不满足结合律，(a+b)+c 与 a+(b+c) 的最后几位可能不同。K 方向被切成多段后，每个 k 块先局部累加、再写回 C，得到的舍入序列与一次点积不同。对绝大多数推理任务这没有影响，但如果要做 bitwise 复现、对拍或数值回归，就必须固定循环顺序与分块大小，或者用足够宽的容差比较。",
      },
      {
        type: "h",
        text: "从分块到打包",
      },
      {
        type: "p",
        text: "只有分块还不够。B 的面板在内存里仍然按原始行宽存放，微内核沿 j 读 B 时虽然在同一行内连续，但换一个 k 就会跳到下一行，地址不连续。打包（packing）把面板重排成专门给微内核用的连续缓冲区：A 面板按行连续放，B 面板按列优先放，微内核就能用固定步长、甚至完全顺序的地址读完整个面板。打包要额外读写一遍，但这份成本会被之后所有输出块摊薄。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "分块参数还要与线程数一起看",
        text: "多线程时每个线程有自己的分块，块大小决定了工作集能否留在私有 L1/L2。块开得太大，多个核心的工作集在共享 L3 里互相挤；块开得太小，线程间同步和任务粒度又成了新开销。NUMA 机器上还要考虑面板落在哪个节点的内存。单线程调好的参数，搬到多线程常常要重新扫一遍。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么分块能赢：一行 A 被 N 个输出复用" },
      {
        type: "p",
        text: "不做分块时，计算 C 的前几行会把 B 的整行读进来；等到算下一行，B 的同一批数据早已被挤出 L1，只能重新从 L2 或 DRAM 取。分块把输出限制在 TM 行、TN 列，A 面板与 B 面板一次读入后在 L1 里反复使用：A 的每个元素被 TN 个输出列复用，B 的每个元素被 TM 个输出行复用。复用次数一上来，DRAM 流量就按块边长成比例下降，这就是分块最直接的收益。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "边界分支不要留在最内层",
        text: "把 min 判断写进 k 循环，编译器很难向量化，分支预测也会在尾部反复失败。正确做法是主块走无分支路径、尾部单独处理，或者把边界块交给一个更小的专用内核。分块代码的性能差距，很大一部分就藏在这几行看似无害的边界判断里。",
      },
    ],
    exercise: {
      title: "分块 GEMM 与尾部处理",
      brief:
        "给定矩阵维度与三个方向的分块大小，用三重分块循环计算 C = A × B；允许任意块大小，尾部不满的块只计算有效范围，最后输出分块数量与结果矩阵。",
      requirements: [
        "第一行是 M、N、K、TM、TN、TK 六个整数",
        "随后按行优先读入 A 的 M×K 个元素，再读入 B 的 K×N 个元素",
        "按 i、j、k 三层分块推进，块内用 min 截断到矩阵边界，累加器从 C 读出再写回",
        "输出 tiles 为 ceil(M/TM)·ceil(N/TN)·ceil(K/TK)",
        "输出 C 的 M 行，每行 N 个数，固定 3 位小数",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int M = 0, N = 0, K = 0;
    int TM = 0, TN = 0, TK = 0;
    if (!(std::cin >> M >> N >> K >> TM >> TN >> TK)) return 0;

    std::vector<double> a(static_cast<std::size_t>(M) * static_cast<std::size_t>(K));
    std::vector<double> b(static_cast<std::size_t>(K) * static_cast<std::size_t>(N));
    std::vector<double> c(static_cast<std::size_t>(M) * static_cast<std::size_t>(N), 0.0);
    for (double& v : a) std::cin >> v;
    for (double& v : b) std::cin >> v;

    // TODO: 外层按 TM / TN / TK 三个方向分块推进
    // TODO: 块内用 min 截断出 iEnd / jEnd / kEnd
    // TODO: 对每个 (i,j) 从 c 读出累加器，沿 k 块累加后写回
    // TODO: 统计三个方向的分块数并相乘，输出 tiles 与矩阵 C

    (void)c;
    std::cout << std::fixed << std::setprecision(3);
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int M = 0, N = 0, K = 0;
    int TM = 0, TN = 0, TK = 0;
    if (!(std::cin >> M >> N >> K >> TM >> TN >> TK)) return 0;

    std::vector<double> a(static_cast<std::size_t>(M) * static_cast<std::size_t>(K));
    std::vector<double> b(static_cast<std::size_t>(K) * static_cast<std::size_t>(N));
    std::vector<double> c(static_cast<std::size_t>(M) * static_cast<std::size_t>(N), 0.0);
    for (double& v : a) std::cin >> v;
    for (double& v : b) std::cin >> v;

    const int tileRows = (M + TM - 1) / TM;
    const int tileCols = (N + TN - 1) / TN;
    const int tileDepth = (K + TK - 1) / TK;

    for (int i0 = 0; i0 < M; i0 += TM) {
        const int iEnd = std::min(i0 + TM, M);
        for (int j0 = 0; j0 < N; j0 += TN) {
            const int jEnd = std::min(j0 + TN, N);
            for (int k0 = 0; k0 < K; k0 += TK) {
                const int kEnd = std::min(k0 + TK, K);
                for (int i = i0; i < iEnd; ++i) {
                    for (int j = j0; j < jEnd; ++j) {
                        double acc = c[static_cast<std::size_t>(i) * N + j];
                        for (int k = k0; k < kEnd; ++k) {
                            acc += a[static_cast<std::size_t>(i) * K + k] *
                                   b[static_cast<std::size_t>(k) * N + j];
                        }
                        c[static_cast<std::size_t>(i) * N + j] = acc;
                    }
                }
            }
        }
    }

    std::cout << "tiles: " << tileRows * tileCols * tileDepth << '\\n';
    std::cout << "C:\\n" << std::fixed << std::setprecision(3);
    for (int i = 0; i < M; ++i) {
        for (int j = 0; j < N; ++j) {
            if (j != 0) std::cout << ' ';
            std::cout << c[static_cast<std::size_t>(i) * N + j];
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "三个外层循环分别按 TM、TN、TK 跨步，每次进入块先用 min 算出结束位置。累加必须从 c[i*N+j] 读出再写回，否则 K 方向的多个块会互相覆盖。tiles 用三个方向分别 (dim + tile - 1) / tile，再相乘。",
      success:
        "你已经能让重复访存发生在缓存里，而不是每次都回到 DRAM。下一步，把分块的最内层交给寄存器微内核，让累加器一直留在寄存器里。",
      tests: [
        {
          name: "单个分块",
          stdin: `2 2 2 2 2 2
1 2 3 4
5 6 7 8
`,
          expected: `tiles: 1
C:
19.000 22.000
43.000 50.000
`,
        },
        {
          name: "三方向尾部",
          stdin: `3 4 5 2 3 2
1 2 3 4 5 6 7 8 9 10 11 12 13 14 15
1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20
`,
          expected: `tiles: 12
C:
175.000 190.000 205.000 220.000
400.000 440.000 480.000 520.000
625.000 690.000 755.000 820.000
`,
        },
        {
          name: "K 方向分两块",
          stdin: `1 1 5 4 4 4
1 2 3 4 5
1 1 1 1 1
`,
          expected: `tiles: 2
C:
15.000
`,
        },
        {
          name: "综合：不规则尾部与负值",
          stdin: `5 7 3 3 4 2
-1 0.5 2 3 -2 1.5 0.5 1 -1 2 -0.5 4 -3 2.5 0
1 -2 0.5 3 -1 2 0 0.5 1 -1 2 4 -3 1 2 -1 3 0.5 -2 1 4
`,
          expected: `tiles: 8
C:
3.250 0.500 5.000 -1.000 -1.000 -1.500 8.500
5.000 -9.500 8.000 5.750 -14.000 13.500 4.000
-1.000 1.000 -3.750 3.000 5.500 -3.000 -3.000
9.750 -8.500 13.500 7.000 -12.000 9.500 15.500
-1.750 8.500 -4.000 -4.000 13.000 -13.500 2.500
`,
        },
        {
          name: "综合：分块大于矩阵",
          stdin: `4 4 4 8 8 8
0.5 -1 2 3 1.5 0 -2 1 -1 2.5 1 0.5 3 1 -0.5 2
1 0.5 -1 2 -2 1 3 0 0.5 -1 2 1 2 3 -2 0.5
`,
          expected: `tiles: 1
C:
9.500 6.250 -5.500 4.500
2.500 5.750 -7.500 1.500
-4.500 2.500 9.500 -0.750
4.750 9.000 -5.000 6.500
`,
        },
      ],
    },
    quiz: [
      {
        q: "分块 GEMM 提升性能的主要原因是什么？",
        options: [
          "减少了乘法的总次数",
          "让 A、B 面板在缓存里被多次复用，降低 DRAM 流量",
          "把 double 自动降为 float",
          "让编译器可以跳过边界检查",
        ],
        answer: 1,
        explanation:
          "分块不减少 2MNK 次乘加，而是把面板装进缓存，让同一份数据服务多个输出，算术强度因此提高。",
      },
      {
        q: "分块后的结果与朴素 GEMM 偶尔不能 bitwise 一致，原因是什么？",
        options: [
          "分块会漏算尾部元素",
          "浮点加法不满足结合律，K 方向分块改变了累加顺序",
          "分块把矩阵维度改了",
          "编译器把 double 换成了整数",
        ],
        answer: 1,
        explanation:
          "数学上等价，但每个 k 块先局部累加再写回，舍入序列与一次点积不同，最后几位可能有差异；需要 bitwise 复现时应收敛到固定顺序。",
      },
    ],
    interview: [
      {
        q: "GEMM 的分块大小应该怎么选？",
        a: "先按缓存容量定上界：一个 C 块加上 A、B 面板的工作集要能装进目标层，例如 L1 的 32 KB 或 L2 的 256 KB；再按微内核与寄存器预算定内层形状；然后考虑尾部和 TLB，块太小会让循环开销与边界浪费占比上升，块太大则会溢出到下一级缓存。最终要在目标机器上扫参数，多线程时还要把共享缓存与 NUMA 一起考虑。",
      },
      {
        q: "为什么 i-k-j 通常比 i-j-k 快？什么情况下它也会失效？",
        a: "i-j-k 的内层沿 k 读 B 的一列，跨了 N 个元素，每个缓存行只用到一个 double；i-k-j 的内层沿 j 读 B 的行与 C 的行，地址连续，便于向量化和预取，A 的标量还能提到循环外。失效的情况是 B 的一行或 C 的一行大到装不进缓存，或者 K 很小导致循环开销占比过高，这时仍需要分块或换顺序。",
      },
    ],
  },
  {
    id: "gemm-register",
    trackId: "inference",
    module: "张量与核心算子",
    chapter: "P15 / 寄存器微内核",
    title: "寄存器分块：把累加器留在寄存器里",
    subtitle: "微内核的每个累加器都是一次 FMA 的落脚点；寄存器不够时，性能就开始漏。",
    difficulty: 3,
    minutes: 28,
    tags: ["GEMM", "register-blocking", "microkernel", "FMA", "packing"],
    objectives: [
      "写出 MR×NR 微内核，把累加器保存在局部变量或定长数组里",
      "用每步加载数与 FMA 数估算寄存器分块的收益与上限",
      "解释打包布局如何消除微内核内的跨步访存，并处理边界块",
    ],
    concepts: [
      {
        type: "p",
        text: "分块解决的是缓存：让 A、B 面板在 L1 里多待一会儿。到了块内部，还要解决寄存器：每个输出元素都需要一个累加器，如果每次乘加都从内存读一次、写一次，算力仍然被访存拖住。寄存器分块就是一次算 MR×NR 个小输出，把 MR·NR 个累加器同时留在寄存器里，沿 K 方向只做加载、FMA 和最后一次写回。这个 MR×NR 的小内核，通常叫微内核（microkernel）。",
      },
      {
        type: "code",
        title: "4×4 微内核的骨架",
        code: `template <int MR, int NR>
void microkernel(int K, const double* a, int lda,
                 const double* b, int ldb,
                 double* c, int ldc) {
    double acc[MR][NR] = {};
    for (int k = 0; k < K; ++k) {
        double av[MR];
        double bv[NR];
        for (int i = 0; i < MR; ++i) av[i] = a[i * lda + k];
        for (int j = 0; j < NR; ++j) bv[j] = b[k * ldb + j];
        for (int i = 0; i < MR; ++i) {
            for (int j = 0; j < NR; ++j) {
                acc[i][j] += av[i] * bv[j];
            }
        }
    }
    for (int i = 0; i < MR; ++i) {
        for (int j = 0; j < NR; ++j) {
            c[i * ldc + j] += acc[i][j];
        }
    }
}`,
      },
      {
        type: "p",
        text: "微内核的收益可以用一个比值衡量。每沿 k 前进一步，它加载 MR 个 A 元素和 NR 个 B 元素，却做了 MR·NR 次 FMA。于是每次加载对应的 FMA 数是 MR·NR / (MR + NR)。2×2 只有 1，4×4 是 2，4×8 约 2.67，8×8 是 4。这个比值越高，单位访存换来的计算越多；但它不会无限增长，因为累加器要占寄存器，而寄存器数量是固定的。",
      },
      {
        type: "table",
        headers: ["微内核", "累加器个数", "每 k 步加载", "每次加载的 FMA"],
        rows: [
          ["2×2", "4", "4", "1.00"],
          ["4×4", "16", "8", "2.00"],
          ["4×8", "32", "12", "2.67"],
          ["8×8", "64", "16", "4.00"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "寄存器溢出比缓存未命中更隐蔽",
        text: "当累加器加临时操作数超过寄存器数量时，编译器会把一部分值悄悄写到栈上，也就是 spill。代码仍然正确，性能却可能腰斩，而且从源码完全看不出来。判断办法是看编译器的寄存器使用报告、反汇编里有没有大量栈读写，或者直接测不同 MR、NR 组合的吞吐。微内核不是越大越好，刚好装下才是最好。",
      },
      {
        type: "p",
        text: "寄存器预算可以粗算。x86-64 的 AVX2 有 16 个 ymm，每个装 4 个 double；4×8 的 32 个累加器占 8 个，A 的一列占 1 个，B 的一行占 2 个，总共 11 个，还留得下地址与循环变量。8×8 需要 64 个 double，正好 16 个 ymm，A、B 一进来就溢出。AArch64 的 NEON 有 32 个 128 位寄存器，每个装 2 个 double，4×8 占 16 个累加器，余量更紧；AVX-512 每个 zmm 装 8 个 double，8×8 只占 8 个，空间就宽裕得多。",
      },
      {
        type: "code",
        title: "打包让 B 面板变成连续读取",
        code: `// 把 B 的 NR 列面板打包成 panel[k * NR + j]
for (int k = 0; k < K; ++k) {
    for (int j = 0; j < NR; ++j) {
        panel[k * NR + j] = b[k * ldb + j0 + j];
    }
}

// 微内核里改成连续读：
// bv[j] = panel[k * NR + j];`,
      },
      {
        type: "p",
        text: "打包（packing）是为了让微内核里的加载变成固定步长、完全可预测的地址。原始 B 按行宽 ldb 存放，沿 k 走一步就跳过一整行；打包后的面板按 NR 宽连续排列，k 步与 j 步都在一小段连续内存里。打包要额外读写一遍 A、B，但只要面板在多个输出块之间复用，这份成本就被摊薄。矩阵越大、K 越长，打包越划算；小矩阵上打包反而可能成为主要开销。",
      },
      {
        type: "h",
        text: "边界块与指令级并行",
      },
      {
        type: "p",
        text: "M 或 N 不是 MR、NR 的整数倍时，最后一个块只有部分有效行列。常见做法是准备一组从 1×1 到 MR×NR 的微内核变体，按剩余大小分派；或者用掩码加载，把越界元素读成 0。最忌讳的是在 k 循环内部加 if 判断边界，那会破坏向量化，也让分支预测在每一层都失败。边界应该在外层决定一次，内层保持无分支。",
      },
      {
        type: "p",
        text: "多个累加器还带来指令级并行。一条 FMA 有数拍延迟，如果只有一个累加器链，下一次 FMA 必须等上一次结果，流水线填不满；4×4 的 16 个累加器彼此独立，可以交错发射，把延迟藏起来。这也是微内核通常做成方形或近似方形的原因：既提高每次加载的 FMA 数，又提供足够多的独立依赖链。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "FMA 合并与数值复现",
        text: "编译器可能把 a*b+c 合并成一条 FMA，少一次舍入，结果与分开乘加略有不同；-ffast-math 还会允许更多重排。对推理精度通常无碍，但做数值回归时要固定编译选项与微内核形状，或者用容差比较。不要在同一份测试里一半开 fast-math、一半关，然后奇怪为什么最后几位对不上。",
      },
      {
        type: "p",
        text: "把微内核放回 roofline 模型：横轴是算术强度，纵轴是可达算力。分块与寄存器分块共同把强度推向计算密集区，直到撞上机器的峰值 FMA 吞吐。此时继续加大块只会溢出寄存器，性能反而下降。优化的终点不是把块做到最大，而是让工作集、寄存器与指令流水同时处在合适的位置。",
      },
    ],
    deepDive: [
      { type: "h", text: "寄存器压力怎么算" },
      {
        type: "p",
        text: "先数累加器：MR×NR 个 double 就是 MR×NR 个标量槽位。再数操作数：A 的一列 MR 个、B 的一行 NR 个，通常还要留出地址寄存器、循环计数与返回值。x86-64 AVX2 的 16 个 ymm 装 64 个 double，4×8 用掉 32 个累加器加 12 个操作数，余量刚好；8×8 用掉 64 个累加器，操作数一来就 spill。换成 AVX-512，每个 zmm 装 8 个 double，同样的 8×8 只占 8 个寄存器，预算立刻宽松，所以微内核形状必须跟着指令集走，不能照抄。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "源码里的数组不等于寄存器里的累加器",
        text: "如果 MR、NR 是运行期变量，编译器无法把 acc 完全展开，累加器很可能落在栈上，微内核退化成普通的循环嵌套。真正的寄存器分块要把 MR、NR 做成模板参数或编译期常量，并确认内层循环被展开。只写一个 double acc[4][4] 就宣称用了寄存器，往往只是心理安慰。",
      },
    ],
    exercise: {
      title: "寄存器分块微内核",
      brief:
        "给定矩阵维度与微内核形状 MR×NR，用局部累加器逐块完成 K 维累加，处理不满的边界块，输出微内核调用次数、FMA 数、加载数与结果矩阵。",
      requirements: [
        "第一行是 M、N、K、MR、NR 五个整数",
        "随后按行优先读入 A 的 M×K 个元素，再读入 B 的 K×N 个元素",
        "外层按 MR、NR 跨步，每个块用局部累加器沿 K 累加，尾部只计算有效行列",
        "输出 calls 为 ceil(M/MR)·ceil(N/NR)，fma 为 M·N·K，loads 为 calls·K·(MR+NR)",
        "输出 ratio 保留 3 位小数，再输出 C 的 M 行、每行 N 个数，固定 3 位小数",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int M = 0, N = 0, K = 0;
    int MR = 0, NR = 0;
    if (!(std::cin >> M >> N >> K >> MR >> NR)) return 0;

    std::vector<double> a(static_cast<std::size_t>(M) * static_cast<std::size_t>(K));
    std::vector<double> b(static_cast<std::size_t>(K) * static_cast<std::size_t>(N));
    std::vector<double> c(static_cast<std::size_t>(M) * static_cast<std::size_t>(N), 0.0);
    for (double& v : a) std::cin >> v;
    for (double& v : b) std::cin >> v;

    // TODO: 用 long long 算出 calls、fma、loads 与 ratio
    // TODO: 外层按 MR、NR 跨步，块内用 min 截断有效行列
    // TODO: 申请 MR*NR 的局部累加器，沿 K 累加后写回 C
    // TODO: 输出 calls / fma / loads / ratio 与矩阵 C

    (void)c;
    std::cout << std::fixed << std::setprecision(3);
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int M = 0, N = 0, K = 0;
    int MR = 0, NR = 0;
    if (!(std::cin >> M >> N >> K >> MR >> NR)) return 0;

    std::vector<double> a(static_cast<std::size_t>(M) * static_cast<std::size_t>(K));
    std::vector<double> b(static_cast<std::size_t>(K) * static_cast<std::size_t>(N));
    std::vector<double> c(static_cast<std::size_t>(M) * static_cast<std::size_t>(N), 0.0);
    for (double& v : a) std::cin >> v;
    for (double& v : b) std::cin >> v;

    const long long calls =
        static_cast<long long>((M + MR - 1) / MR) * ((N + NR - 1) / NR);
    const long long fma = static_cast<long long>(M) * N * K;
    const long long loads = calls * K * (MR + NR);
    const double ratio =
        static_cast<double>(MR) * NR / (static_cast<double>(MR) + NR);

    for (int i0 = 0; i0 < M; i0 += MR) {
        const int iEnd = std::min(i0 + MR, M);
        for (int j0 = 0; j0 < N; j0 += NR) {
            const int jEnd = std::min(j0 + NR, N);
            std::vector<double> acc(
                static_cast<std::size_t>(MR) * static_cast<std::size_t>(NR), 0.0);
            for (int k = 0; k < K; ++k) {
                for (int ii = 0; ii < iEnd - i0; ++ii) {
                    const double aik = a[static_cast<std::size_t>(i0 + ii) * K + k];
                    for (int jj = 0; jj < jEnd - j0; ++jj) {
                        acc[static_cast<std::size_t>(ii) * NR + jj] +=
                            aik * b[static_cast<std::size_t>(k) * N + j0 + jj];
                    }
                }
            }
            for (int ii = 0; ii < iEnd - i0; ++ii) {
                for (int jj = 0; jj < jEnd - j0; ++jj) {
                    c[static_cast<std::size_t>(i0 + ii) * N + j0 + jj] =
                        acc[static_cast<std::size_t>(ii) * NR + jj];
                }
            }
        }
    }

    std::cout << "calls: " << calls << '\\n';
    std::cout << "fma: " << fma << '\\n';
    std::cout << "loads: " << loads << '\\n';
    std::cout << "ratio: " << std::fixed << std::setprecision(3) << ratio << '\\n';
    std::cout << "C:\\n";
    for (int i = 0; i < M; ++i) {
        for (int j = 0; j < N; ++j) {
            if (j != 0) std::cout << ' ';
            std::cout << c[static_cast<std::size_t>(i) * N + j];
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "calls 用 ceil(M/MR) 乘 ceil(N/NR)，每个块沿 K 只加载 MR+NR 个元素，所以 loads 是 calls 乘 K 再乘 (MR+NR)。块内先把 MR*NR 个累加器清零，对每个 k 取 A 的一列乘 B 的一行加进去，最后只把有效行列写回 C。",
      success:
        "你已经把分块的最内层交到了寄存器手里，也知道了微内核大小为什么必须服从寄存器预算。把这三层叠起来，就是一个能跑在端侧的 GEMM 内核雏形。",
      tests: [
        {
          name: "单个 2×2 微内核",
          stdin: `2 2 2 2 2
1 2 3 4
5 6 7 8
`,
          expected: `calls: 1
fma: 8
loads: 8
ratio: 1.000
C:
19.000 22.000
43.000 50.000
`,
        },
        {
          name: "3×3 矩阵的尾部块",
          stdin: `3 3 3 2 2
1 2 3 4 5 6 7 8 9
1 2 3 4 5 6 7 8 9
`,
          expected: `calls: 4
fma: 27
loads: 48
ratio: 1.000
C:
30.000 36.000 42.000
66.000 81.000 96.000
102.000 126.000 150.000
`,
        },
        {
          name: "MR 大于 M 的边界",
          stdin: `1 5 4 4 3
2 -1 0.5 3
1 2 3 4 5 0.5 1 1.5 2 2.5 -1 0 1 -2 2 3 3 3 3 3
`,
          expected: `calls: 2
fma: 20
loads: 56
ratio: 1.714
C:
10.000 12.000 14.000 14.000 17.500
`,
        },
        {
          name: "综合：不规则块与负值",
          stdin: `4 6 5 3 4
1 -2 0.5 3 0 0.5 1 -1 2 4 -3 2 1.5 0 -0.5 2 0 3 -1 1
1 0.5 -1 2 0 3 -2 1 2 0.5 4 -1 0.5 3 -1 1 2 0 2 -1 0 3 0.5 1 -3 2 1 0 -2 4
`,
          expected: `calls: 4
fma: 120
loads: 140
ratio: 1.714
C:
11.250 -3.000 -5.500 10.500 -5.500 8.000
-10.000 4.250 6.500 6.500 -5.000 18.500
-4.750 4.000 5.000 -3.500 12.000 -13.000
-1.500 13.000 -4.000 4.000 3.500 9.000
`,
        },
        {
          name: "综合：长 K 与小数",
          stdin: `5 3 7 2 2
1 0.5 -1 2 0 3 -2 0 -1 2 1.5 3 -0.5 2 2 1 0.5 -2 1 4 0 -1 3 2 0 -1 1 2 0.5 -2 1 3 2 0 -1
1 -2 0.5 0.5 1 2 -1 0 3 2 1 1.5 3 -2 0 0.5 2 -1 -1 1 2
`,
          expected: `calls: 6
fma: 105
loads: 168
ratio: 1.000
C:
9.750 4.500 -5.500
7.250 -4.500 10.750
3.000 1.000 -2.500
-6.000 11.000 14.500
11.500 -5.000 1.750
`,
        },
      ],
    },
    quiz: [
      {
        q: "4×8 微内核每沿 k 走一步，FMA 数与加载数之比约是多少？",
        options: ["1.500", "2.000", "2.667", "4.000"],
        answer: 2,
        explanation:
          "每步加载 4 个 A 与 8 个 B，共 12 个元素，做 4×8 等于 32 次 FMA，比值是 32/12 约 2.667。",
      },
      {
        q: "把 B 的列面板打包成连续缓冲区，主要目的是什么？",
        options: [
          "减少浮点乘法的次数",
          "让微内核用连续地址读取 B，减少跨步与缓存行浪费",
          "降低矩阵的数值精度",
          "压缩矩阵以节省内存",
        ],
        answer: 1,
        explanation:
          "打包不改变乘加数量，只是把面板重排成微内核友好的连续布局，使加载地址可预测、便于向量化，代价是一次额外的重排读写。",
      },
    ],
    interview: [
      {
        q: "GEMM 微内核为什么常用 4×8 或 8×8，而不是越大越好？",
        a: "微内核越大，每次加载对应的 FMA 越多，但累加器数量按 MR×NR 增长，很快吃满寄存器。以 AVX2 的 16 个 ymm 为例，4×8 的 32 个 double 占 8 个寄存器，加上 A、B 操作数仍在预算内；8×8 的 64 个 double 正好占满 16 个，操作数一来就溢出到栈。形状还要匹配指令集与缓存行，并通过实测确认没有 spill，所以不存在对所有人都最优的尺寸。",
      },
      {
        q: "什么是打包？为什么它值得一次额外的内存往返？",
        a: "打包是把 A、B 的面板按微内核需要的顺序重排到连续缓冲区，例如把 B 的 NR 列块按 k 优先排列。这样微内核内部的加载变成固定步长甚至完全顺序，避免跨行跳跃，便于向量化和预取。代价是 O(MK + KN) 的额外读写，但同一份面板会被多个输出块复用，矩阵越大、K 越长，摊薄后越划算；小矩阵或只跑一次的算子则可能不值得。",
      },
    ],
  },
];
