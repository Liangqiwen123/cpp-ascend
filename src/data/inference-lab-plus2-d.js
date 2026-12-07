// Native Lab · 端侧推理扩建 D 卷：填充展开、通道倍数与张量置换
// 三课均归入 curriculum.js 的 inference-operators（张量与核心算子）。
// 纯 C++20、stdin/stdout、确定性输入，无第三方依赖，示例统一使用普通双引号。

export const INFERENCE_LAB_PLUS2_D_LESSONS = [
  {
    id: "im2col-padding",
    trackId: "inference",
    module: "张量与核心算子",
    order: 0,
    chapter: "P07 / 填充卷积",
    title: "带填充的 im2col：坐标、SAME 与无效乘加",
    subtitle: "补出来的零也是数据：它改变坐标、带宽与量化语义。",
    difficulty: 3,
    minutes: 32,
    tags: ["im2col", "padding", "SAME", "卷积", "量化"],
    objectives: [
      "从坐标映射推导带填充的展开矩阵行数与列数",
      "实现 SAME 填充的 begin/end 分配，并解释 stride 大于 1 时为何不对称",
      "估算零填充带来的无效乘加，并说明量化下填充值该取什么",
    ],
    concepts: [
      {
        type: "p",
        text: "卷积的填充不是「给张量外面加一圈 0」这么简单，它首先是一个坐标映射问题。输出像素 (oh, ow) 的窗口里，第 (kh, kw) 个采样点落在 ih = oh·S + kh − P、iw = ow·S + kw − P；P 把整个窗口往左上平移，落在 [0, H) × [0, W) 之外的坐标在数学上就是 0。im2col 要做的只是把这个结论照抄进展开矩阵：越界的格子写 0，行内顺序保持 kh → kw → c。",
      },
      { type: "h", text: "输出尺寸与展开形状" },
      {
        type: "p",
        text: "带填充的输出尺寸是 Hout = floor((H + 2P − K) / S) + 1，W 方向同理；展开矩阵有 Hout·Wout 行、K·K·C 列。行对应一个输出像素，列对应权重矩阵的一个 k。工程上先把 rows 与 cols 算出来再分配，不要在循环里反复判断；Hout 或 Wout 小于等于 0 时必须提前返回，否则 rows 为负，转换成 size_t 会得到一个巨大的数，分配直接失败。",
      },
      {
        type: "code",
        title: "SAME 的填充量由输出尺寸反推",
        code: "const int Hout = (H + S - 1) / S;                    // SAME 的输出尺寸\nconst int total = std::max((Hout - 1) * S + K - H, 0);\nconst int pad_begin = total / 2;\nconst int pad_end = total - pad_begin;\n\n// 展开时的坐标必须带上 pad_begin，越界采样写 0\nconst int ih = oh * S + kh - pad_begin;\nconst int iw = ow * S + kw - pad_begin;\n",
      },
      {
        type: "p",
        text: "SAME 的语义不是「补到能整除」，而是让输出尺寸等于 ceil(H / S)。总填充量 total = max((Hout − 1)·S + K − H, 0)，前一半给 begin，剩下的给 end。stride 为 1 时 total 恒等于 K − 1，K 为奇数就左右对称；stride 为 2、K = 3、H = 4 时 Hout = 2、total = 1，左边 0 右边 1，输出并没有居中。ONNX 用属性把每个方向的 begin 与 end 都显式写出来，语义最清楚；PyTorch 的 Conv2d 给整数 padding 时四边同值，需要非对称填充就得自己 F.pad。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "SAME 不等于居中",
        text: "H = 4、K = 3、S = 2 的 SAME 填充是左 0 右 1，不是左右各 1。「对称」只在 stride 为 1 且 K 为奇数时成立，把这条当成通用规律，输出宽会差一格，而且形状检查发现不了。",
      },
      {
        type: "p",
        text: "零填充的乘加并不免费。stride 为 1 时，填充后的窗口总格数是 (H + 2P)(W + 2P)，原始像素只有 H·W，零格占比约为 1 − H·W / ((H + 2P)(W + 2P))。56×56、3×3、P = 1 时这个比例约 6.8%，也就是接近 7% 的乘加乘的是 0。它不影响正确性，但会计入 FLOPs 与功耗；做 roofline 估算时要么把这部分扣掉，要么明确标注口径。",
      },
      {
        type: "table",
        headers: ["做法", "额外内存", "边界处理", "适用场景"],
        rows: [
          ["物化 padded 张量", "多一份 (H+2P)(W+2P)C", "无，后续当普通卷积算", "同一块输入被反复复用"],
          ["im2col 内联判断", "无", "内层 if 或掩码", "通用实现、通道数大"],
          ["边界 tile 分离", "无", "内部 tile 完全无分支", "高性能 CPU 内核"],
          ["implicit GEMM 掩码", "无", "microkernel 内预取 mask", "推理引擎的默认路径"],
        ],
      },
      {
        type: "p",
        text: "内联判断的代价是分支。对 3×3、stride 1 的卷积，边界像素只占少数，可 if 一旦写进最内层，编译器就很难向量化整段循环。常见做法是把输出切成 tile：完全落在输入内部的 tile 走无分支版本，只有贴边的 tile 走带判断的版本，判断条件由 tile 的 (oh, ow) 范围一次性算出，而不是逐点算。",
      },
      {
        type: "p",
        text: "量化会把「零」换掉。对称量化的 zero_point 是 0，填充 0 就是数学零；非对称 uint8 量化的实数 0 对应整数 zero_point（常见在 128 附近），此时填充必须写 zero_point，反量化之后才是 0。如果照抄 float 版本去填 0，边界会凭空多出 −zero_point·scale 的偏置，误差集中在图像四周，用整体精度指标很难发现。",
      },
      {
        type: "p",
        text: "膨胀卷积还要多一项。dilation 为 D 时输出尺寸是 floor((H + 2P − D(K − 1) − 1) / S) + 1，采样坐标变成 ih = oh·S + kh·D − P。漏掉 D 会让 Hout 偏大、展开行数错位，程序不会报错，只是结果整体偏移。填充与膨胀叠加时，边界判断的公式必须同时含这两项。",
      },
      {
        type: "p",
        text: "最后是顺序。展开矩阵的行内顺序必须与权重矩阵的行顺序逐位一致：权重按 (Cout, C, K, K) 摊平成 (Cout, K·K·C)，k 就是 (kh·K + kw)·C + c；若框架按 (Cout, K, K, C) 排，k 变成 (c·K + kh)·K + kw。两种都能算对，只要展开与权重用同一套；混用则静默错误，而且只在大通道数时明显。测试里专门放了多通道用例来锁这个顺序。",
      },
    ],
    exercise: {
      title: "带填充的 im2col 展开",
      brief:
        "读取 NHWC 输入、核大小、步长与对称填充，输出带零填充的 im2col 矩阵。行方向按 (oh, ow)，行内按 kh → kw → c 展开。",
      requirements: [
        "读取 H W C K S P，再读取 H·W·C 个 NHWC 整数",
        "按 Hout = (H + 2P − K) / S + 1 计算输出尺寸，填充后边长小于 K 时输出为空",
        "越界采样写 0，行内顺序固定为 kh → kw → c",
        "第一行输出 out=<Hout>x<Wout> col=<rows>x<cols>",
        "随后每行输出一个展开行，元素之间用空格分隔",
      ],
      starter: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int H = 0, W = 0, C = 0, K = 0, S = 0, P = 0;\n    if (!(std::cin >> H >> W >> C >> K >> S >> P)) return 0;\n\n    std::vector<int> input(static_cast<std::size_t>(H) * W * C);\n    for (int& value : input) std::cin >> value;\n\n    const int padded_h = H + 2 * P;\n    const int padded_w = W + 2 * P;\n    const int Hout = padded_h >= K ? (padded_h - K) / S + 1 : 0;\n    const int Wout = padded_w >= K ? (padded_w - K) / S + 1 : 0;\n\n    const int rows = Hout * Wout;\n    const int cols = K * K * C;\n    std::vector<int> col(static_cast<std::size_t>(rows) * cols, 0);\n\n    // TODO: 按 (oh, ow) 逐行展开，行内顺序为 kh -> kw -> c。\n    // 采样坐标 ih = oh * S + kh - P、iw = ow * S + kw - P，\n    // 落在 [0, H) x [0, W) 之外时写 0。\n\n    std::cout << \"out=\" << Hout << 'x' << Wout\n              << \" col=\" << rows << 'x' << cols << '\\n';\n    for (int r = 0; r < rows; ++r) {\n        for (int c = 0; c < cols; ++c) {\n            if (c != 0) std::cout << ' ';\n            std::cout << col[static_cast<std::size_t>(r) * cols + c];\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      solution: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int H = 0, W = 0, C = 0, K = 0, S = 0, P = 0;\n    if (!(std::cin >> H >> W >> C >> K >> S >> P)) return 0;\n\n    std::vector<int> input(static_cast<std::size_t>(H) * W * C);\n    for (int& value : input) std::cin >> value;\n\n    const int padded_h = H + 2 * P;\n    const int padded_w = W + 2 * P;\n    const int Hout = padded_h >= K ? (padded_h - K) / S + 1 : 0;\n    const int Wout = padded_w >= K ? (padded_w - K) / S + 1 : 0;\n\n    const int rows = Hout * Wout;\n    const int cols = K * K * C;\n    std::vector<int> col(static_cast<std::size_t>(rows) * cols, 0);\n\n    for (int oh = 0; oh < Hout; ++oh) {\n        for (int ow = 0; ow < Wout; ++ow) {\n            int* row = col.data()\n                     + (static_cast<std::size_t>(oh) * Wout + ow) * cols;\n            int k = 0;\n            for (int kh = 0; kh < K; ++kh) {\n                const int ih = oh * S + kh - P;\n                for (int kw = 0; kw < K; ++kw) {\n                    const int iw = ow * S + kw - P;\n                    const bool inside = ih >= 0 && ih < H && iw >= 0 && iw < W;\n                    for (int c = 0; c < C; ++c) {\n                        row[k] = inside\n                                   ? input[(static_cast<std::size_t>(ih) * W + iw) * C + c]\n                                   : 0;\n                        ++k;\n                    }\n                }\n            }\n        }\n    }\n\n    std::cout << \"out=\" << Hout << 'x' << Wout\n              << \" col=\" << rows << 'x' << cols << '\\n';\n    for (int r = 0; r < rows; ++r) {\n        for (int c = 0; c < cols; ++c) {\n            if (c != 0) std::cout << ' ';\n            std::cout << col[static_cast<std::size_t>(r) * cols + c];\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      hint: "ih = oh * S + kh - P，iw = ow * S + kw - P，先判断 inside 再取值。行指针用 (oh * Wout + ow) * cols 定位，行内 k 从 0 连续自增，顺序是 kh、kw、c。多通道用例会暴露把 c 放到最外层的错误。",
      success:
        "你已经能把填充从「加一圈零」还原成坐标映射，也知道它要付多少无效乘加。下一课把通道拆开：depthwise 的 multiplier。",
      tests: [
        {
          name: "单通道边界补零",
          stdin: "3 3 1 3 1 1\n1 2 3 4 5 6 7 8 9\n",
          expected: "out=3x3 col=9x9\n0 0 0 0 1 2 0 4 5\n0 0 0 1 2 3 4 5 6\n0 0 0 2 3 0 5 6 0\n0 1 2 0 4 5 0 7 8\n1 2 3 4 5 6 7 8 9\n2 3 0 5 6 0 8 9 0\n0 4 5 0 7 8 0 0 0\n4 5 6 7 8 9 0 0 0\n5 6 0 8 9 0 0 0 0\n",
        },
        {
          name: "双通道的行内交错",
          stdin: "2 2 2 2 1 0\n10 20 11 21 12 22 13 23\n",
          expected: "out=1x1 col=1x8\n10 20 11 21 12 22 13 23\n",
        },
        {
          name: "stride 2 的 4×4 输入",
          stdin: "4 4 1 3 2 1\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16\n",
          expected: "out=2x2 col=4x9\n0 0 0 0 1 2 0 5 6\n0 0 0 2 3 4 6 7 8\n0 5 6 0 9 10 0 13 14\n6 7 8 10 11 12 14 15 16\n",
        },
        {
          name: "综合：非方阵与负值",
          stdin: "3 5 1 3 2 1\n-9 -8 -7 -6 -5 -4 -3 -2 -1 0 1 2 3 4 5\n",
          expected: "out=2x3 col=6x9\n0 0 0 0 -9 -8 0 -4 -3\n0 0 0 -8 -7 -6 -3 -2 -1\n0 0 0 -6 -5 0 -1 0 0\n0 -4 -3 0 1 2 0 0 0\n-3 -2 -1 2 3 4 0 0 0\n-1 0 0 4 5 0 0 0 0\n",
        },
        {
          name: "综合：奇数尺寸配 stride 2",
          stdin: "3 5 2 2 2 1\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30\n",
          expected: "out=2x3 col=6x8\n0 0 0 0 0 0 1 2\n0 0 0 0 3 4 5 6\n0 0 0 0 7 8 9 10\n0 0 11 12 0 0 21 22\n13 14 15 16 23 24 25 26\n17 18 19 20 27 28 29 30\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "把边界 tile 拆出去" },
      {
        type: "p",
        text: "对 T×T 的输出 tile，判断它是否完全落在输入内部只需要看两个端点：oh0·S − P ≥ 0，且 (oh0 + T − 1)·S + K − 1 − P < H，W 方向同理。满足就调用无分支内核，不满足才走带掩码的版本。56×56 的输出按 8×8 切是 7×7 个 tile，其中只有 5×5 个完全在内部，约一半要处理边界——tile 越小，贴边比例越高，这也是分块尺寸不能一味取小的原因之一。",
      },
      {
        type: "p",
        text: "边界 tile 也需要把数据凑成整齐的一块才能走向量化内核。移动端没有 x86 的 mask load，通常用一个 (T + K − 1) 行的栈上缓冲区，把有效行拷进去、四周补零，再按无分支路径计算。拷贝有成本，但它只发生在边界 tile 上，比让整个内核带着分支跑要划算。若输入是量化的，这块缓冲区补的必须是 zero_point，不是 0。",
      },
    ],
    quiz: [
      {
        q: "输入宽 4、卷积核 3、stride 2，按 SAME 语义计算，左右各需要补多少？",
        options: ["左 1、右 1", "左 0、右 1", "左 1、右 0", "左 0、右 0"],
        answer: 1,
        explanation:
          "SAME 的输出宽是 ceil(4/2) = 2，总填充量 = (2 − 1)×2 + 3 − 4 = 1。begin 取 total/2 = 0，剩下的 1 给末尾，所以是左 0 右 1。补成对称的 1/1 时输出宽仍是 2，但窗口起点从 0 变成 −1，采样位置整体左移一格，结果与 SAME 不同。",
      },
      {
        q: "非对称 uint8 量化（zero_point = 128）的卷积输入做零填充时，边界应该填什么？",
        options: [
          "填 0，因为数学上补的就是零",
          "填 zero_point，反量化后才是 0",
          "填 255，表示这里是无效值",
          "填输入张量里的最小量化值",
        ],
        answer: 1,
        explanation:
          "非对称量化把实数 x 映射成 round(x / scale) + zero_point，实数 0 对应整数 zero_point。填 0 反量化后是 (0 − 128)·scale = −128·scale，边界会出现明显负偏置；只有对称量化 zero_point 为 0 时，填 0 才等价于填零点。",
      },
    ],
    interview: [
      {
        q: "同一个卷积，VALID 与 SAME 的输出尺寸与补零量怎么算？跨框架对齐时你会检查哪些字段？",
        a: "VALID 不补零，Hout = floor((H − K) / S) + 1；SAME 让 Hout = ceil(H / S)，总补零 total = max((Hout − 1)·S + K − H, 0)，begin = total / 2，end = total − begin。stride 为 1 时 total = K − 1，K 为奇数就对称；stride 大于 1 时左右可能不等。跨框架对齐要检查四件事：pads 的顺序（ONNX 是每轴 begin 一组、end 一组，PyTorch 整数 padding 四边同值，TF 用 SAME/VALID 语义）、dilation 是否进入尺寸公式、卷积是否翻转核（深度学习框架都做互相关，不翻转）、以及量化下的填充值是否为 zero_point。最后用非对称的输入对比首层输出，形状对不代表补零位置对。",
      },
      {
        q: "带填充的 im2col 会浪费多少计算？如果让你优化一个 3×3、pad 1 的卷积，你会怎么做？",
        a: "以 stride 1 为例，零格占比是 1 − H·W / ((H + 2P)(W + 2P))，56×56、P = 1 时约 6.8%，这部分乘加乘的是 0，属于纯粹的浪费；比它更贵的是 im2col 把输入放大了 K² 倍，29 MB 的 col buffer 会把 L2 挤爆。优化顺序是：先判断是否真的需要物化，能用 implicit GEMM 就用；必须物化时改用 NHWC，让 K·K·C 成为连续段，展开退化成 memcpy；把边界 tile 与内部 tile 分开，内部路径无分支、可向量化；量化时把填充值改成 zero_point；最后按层 profiling，确认瓶颈是带宽还是索引计算，再决定是否值得为这一层写特化内核。",
      },
    ],
  },
  {
    id: "depthwise-multiplier",
    trackId: "inference",
    module: "张量与核心算子",
    order: 0,
    chapter: "P08 / 深度可分离",
    title: "深度卷积的通道倍数：一个输入通道，多组卷积核",
    subtitle: "multiplier 把输出通道变成 C×M，也把访存受限的算子往算力侧推了一点。",
    difficulty: 3,
    minutes: 30,
    tags: ["depthwise", "multiplier", "分组卷积", "NHWC", "MobileNet"],
    objectives: [
      "写出 multiplier 下输出通道 o 到输入通道 o / M 的映射",
      "区分 TensorFlow 与 ONNX 的权重布局并正确索引",
      "用计算量与算术强度解释 multiplier 对性能的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "depthwise 卷积给每个输入通道配一张 K×K 核，输出通道数等于输入通道数。但有些模型希望在不引入跨通道混合的前提下多要一些特征：TensorFlow 的 depthwise_conv2d 提供 depth_multiplier，让每个输入通道拥有 M 张独立的核，输出通道数变成 C·M。注意它和 MobileNet 的 width multiplier 不是一回事：width multiplier 缩放的是通道数 C 本身，depth_multiplier 缩放的是每个通道的核数量。",
      },
      { type: "h", text: "通道映射与权重形状" },
      {
        type: "p",
        text: "映射规则只有一条：输出通道 o 属于输入通道 c = o / M，是该通道的第 m = o % M 张核，也就是 o = c·M + m。概念上的权重是 (C, M, K, K)，落到内存里却有两种排布：TensorFlow 的 filter 是 [K, K, C, M]，m 在最内层；ONNX 与 PyTorch 的 weight 是 [C·M, 1, K, K]，等价于 [C, M, K, K]。数学完全一样，但同一个 (c, m, kh, kw) 落在不同的偏移上。抄错布局不会报错，只会得到通道错位的结果。",
      },
      {
        type: "code",
        title: "两种布局的索引只差一个公式",
        code: "const int channel = o / M;   // 这个输出通道看哪个输入通道\nconst int kernel  = o % M;   // 是该通道的第几张核\n\n// [C*M, 1, K, K] 布局：偏移只依赖输出通道 o\nw_index = (o * K + kh) * K + kw;\n\n// [K, K, C, M] 布局：偏移依赖 channel 与 kernel\nw_index = ((kh * K + kw) * C + channel) * M + kernel;\n",
      },
      {
        type: "p",
        text: "计算量随 M 线性增长：乘加次数是 Hout·Wout·C·M·K²，是 M = 1 时的 M 倍；权重只有 C·M·K² 个。算术强度也跟着涨——每个输出像素读入 K²·C 个输入值，却要做 K²·C·M 次乘加，读入量不变而计算量变成 M 倍，AI 大致按 M 增长。M = 1 时 depthwise 是典型的 memory-bound；M = 4 时它在 roofline 上明显右移，开始接近 compute-bound。这是 multiplier 除了表达力之外的第二重意义。",
      },
      {
        type: "p",
        text: "表达力并没有因为 M 变大而跨通道。每个输出通道仍然只看一个输入通道，M 只是让同一通道有更多种滤波器。真正把通道混合起来的是后面的 1×1 pointwise。所以 multiplier 适合「想要更多特征、又不想上完整卷积」的位置；代价是中间张量变成 C·M·H·W，pointwise 的输入通道数随之变大，下一层的成本同步上升。",
      },
      {
        type: "table",
        headers: ["框架", "weight 形状", "同一 (c, m, kh, kw) 的偏移"],
        rows: [
          ["TensorFlow", "[K, K, C, M]", "((kh·K + kw)·C + c)·M + m"],
          ["ONNX / PyTorch", "[C·M, 1, K, K]", "((c·M + m)·K + kh)·K + kw"],
          ["TFLite 量化", "int8 [K, K, C, M]", "同 TF，另加 per-channel scale[o]"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "C = M 会掩盖布局错误",
        text: "C 与 M 相等时，o / M 与 o % M 的取值集合相同，(C, M, K, K) 与 (M, C, K, K) 也恰好同形，错误实现能跑出看起来合理的结果。换一组 C 不等于 M、且 M 大于 1 的输入，通道立刻错位。测试里至少要留一个这样的用例。",
      },
      {
        type: "p",
        text: "内存访问顺序决定性能。按 oh → ow → c → m 组织循环时，同一像素的 M 个输出连续写入，NHWC 下正好是一段连续内存；同一个输入值被 M 个累加器复用，寄存器效率最高。若把 m 放到最外层，每个 m 都要重读 K²·C 个输入，访存放大 M 倍；按输出通道 o 做外层循环时，c 相同的 M 个 o 会重复读同一批输入，缓存也许能挡住一部分，但寄存器复用完全丢失。",
      },
      {
        type: "p",
        text: "向量化的自然单位是 M。把 M 个输出通道放进一个向量寄存器，输入值广播，权重一次 load，做一次 FMA；M = 4 正好是 NEON 的 4 路 float32，M = 8 是 int8 点积常见的宽度。M 不是向量宽度整数倍时，尾部要么补零要么退回标量：补零时必须把权重补 0，bias 只加一次，否则结果会带上常数偏置。",
      },
      {
        type: "p",
        text: "边界判断在 multiplier 下没有变复杂：同一 (oh, ow) 的所有输出通道共享同一组越界条件，因为它们的窗口完全相同。可以把有效掩码算一次、复用到 M 个通道上，这也是把 m 放在最内层的又一个理由——判断只做一次，乘加做 M 次。若按 o 外层循环，同一组判断会被重复执行 C·M 次。",
      },
      { type: "h", text: "量化与融合时的额外约束" },
      {
        type: "p",
        text: "量化 depthwise 常用 per-channel scale，粒度是输出通道。M 大于 1 时 scale 的数量是 C·M，不能沿用 C 个；反量化要按 o 取 scale[o]，而不是 scale[c]。融合 depthwise 与 pointwise 时，中间张量有 C·M 个通道，融合内核要在寄存器里保留这 M 个结果并立刻做 1×1 的通道混合，否则中间张量写回再读出的带宽会把 multiplier 带来的收益全部吃掉。",
      },
    ],
    exercise: {
      title: "实现带通道倍数的深度卷积",
      brief:
        "读取 NHWC 输入、核参数与 multiplier，按 [C·M, 1, K, K] 的权重布局计算输出，再按 NHWC 逐像素打印。",
      requirements: [
        "读取 H W C K S P M，再读取 H·W·C 个 NHWC 输入",
        "随后读取 C·M·K·K 个权重（按 o、kh、kw 排列）与 C·M 个 bias",
        "输出通道 o 使用输入通道 o / M，权重索引为 (o·K + kh)·K + kw",
        "越界采样跳过（等价于补零），bias 每个输出通道只加一次",
        "第一行输出 out=<Hout>x<Wout>x<C·M>，随后每个输出像素一行",
      ],
      starter: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int H = 0, W = 0, C = 0, K = 0, S = 0, P = 0, M = 0;\n    if (!(std::cin >> H >> W >> C >> K >> S >> P >> M)) return 0;\n\n    std::vector<int> input(static_cast<std::size_t>(H) * W * C);\n    for (int& value : input) std::cin >> value;\n\n    const int out_channels = C * M;\n    std::vector<int> weight(static_cast<std::size_t>(out_channels) * K * K);\n    for (int& value : weight) std::cin >> value;\n    std::vector<int> bias(static_cast<std::size_t>(out_channels));\n    for (int& value : bias) std::cin >> value;\n\n    const int padded_h = H + 2 * P;\n    const int padded_w = W + 2 * P;\n    const int Hout = padded_h >= K ? (padded_h - K) / S + 1 : 0;\n    const int Wout = padded_w >= K ? (padded_w - K) / S + 1 : 0;\n\n    std::vector<int> output(\n        static_cast<std::size_t>(Hout) * Wout * out_channels, 0);\n\n    // TODO: 输出通道 o 只看输入通道 o / M。\n    // 权重按 [C*M, 1, K, K] 存放，索引为 (o * K + kh) * K + kw。\n    // 越界采样跳过即可，bias 每个输出通道加一次。\n\n    std::cout << \"out=\" << Hout << 'x' << Wout << 'x' << out_channels << '\\n';\n    for (int p = 0; p < Hout * Wout; ++p) {\n        for (int o = 0; o < out_channels; ++o) {\n            if (o != 0) std::cout << ' ';\n            std::cout << output[static_cast<std::size_t>(p) * out_channels + o];\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      solution: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int H = 0, W = 0, C = 0, K = 0, S = 0, P = 0, M = 0;\n    if (!(std::cin >> H >> W >> C >> K >> S >> P >> M)) return 0;\n\n    std::vector<int> input(static_cast<std::size_t>(H) * W * C);\n    for (int& value : input) std::cin >> value;\n\n    const int out_channels = C * M;\n    std::vector<int> weight(static_cast<std::size_t>(out_channels) * K * K);\n    for (int& value : weight) std::cin >> value;\n    std::vector<int> bias(static_cast<std::size_t>(out_channels));\n    for (int& value : bias) std::cin >> value;\n\n    const int padded_h = H + 2 * P;\n    const int padded_w = W + 2 * P;\n    const int Hout = padded_h >= K ? (padded_h - K) / S + 1 : 0;\n    const int Wout = padded_w >= K ? (padded_w - K) / S + 1 : 0;\n\n    std::vector<int> output(\n        static_cast<std::size_t>(Hout) * Wout * out_channels, 0);\n\n    for (int oh = 0; oh < Hout; ++oh) {\n        for (int ow = 0; ow < Wout; ++ow) {\n            for (int o = 0; o < out_channels; ++o) {\n                const int channel = o / M;\n                int acc = bias[static_cast<std::size_t>(o)];\n                for (int kh = 0; kh < K; ++kh) {\n                    const int ih = oh * S + kh - P;\n                    if (ih < 0 || ih >= H) continue;\n                    for (int kw = 0; kw < K; ++kw) {\n                        const int iw = ow * S + kw - P;\n                        if (iw < 0 || iw >= W) continue;\n                        const std::size_t in_index =\n                            (static_cast<std::size_t>(ih) * W + iw) * C + channel;\n                        const std::size_t w_index =\n                            (static_cast<std::size_t>(o) * K + kh) * K + kw;\n                        acc += input[in_index] * weight[w_index];\n                    }\n                }\n                output[(static_cast<std::size_t>(oh) * Wout + ow) * out_channels + o]\n                    = acc;\n            }\n        }\n    }\n\n    std::cout << \"out=\" << Hout << 'x' << Wout << 'x' << out_channels << '\\n';\n    for (int p = 0; p < Hout * Wout; ++p) {\n        for (int o = 0; o < out_channels; ++o) {\n            if (o != 0) std::cout << ' ';\n            std::cout << output[static_cast<std::size_t>(p) * out_channels + o];\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      hint: "输出通道 o 的输入通道是 o / M，不是 o % M。循环按 oh、ow、o 组织，越界判断对所有 o 都一样。权重偏移是 (o * K + kh) * K + kw，bias 在进入 kh 循环之前加进累加器。",
      success:
        "你把一个输入通道拆成了 M 组滤波器，也看清了权重布局与向量宽度的关系。最后一课把维度整体重排：转置。",
      tests: [
        {
          name: "M=1 退化为普通 depthwise",
          stdin: "2 2 1 2 1 0 1\n1 2 3 4\n1 0 0 -1\n5\n",
          expected: "out=1x1x1\n2\n",
        },
        {
          name: "1×1 核的通道复制",
          stdin: "1 1 2 1 1 0 2\n3 4\n1 2 3 4\n0 0 0 0\n",
          expected: "out=1x1x4\n3 6 12 16\n",
        },
        {
          name: "M=2 配 stride 2",
          stdin: "3 3 1 3 2 1 2\n1 2 3 4 5 6 7 8 9\n1 0 -1 2 0 -2 1 0 -1 0 1 0 0 1 0 0 1 0\n1 -1\n",
          expected: "out=2x2x2\n-8 4\n10 8\n-20 10\n22 14\n",
        },
        {
          name: "综合：C 与 M 不相等",
          stdin: "3 3 2 2 1 1 3\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18\n1 2 -1 0 0 1 3 -2 -1 0 1 2 2 -2 1 0 1 0 -1 3 0 2 1 -1\n1 -1 2 0 -2 3\n",
          expected: "out=4x4x6\n1 -3 4 0 4 1\n0 -4 9 2 8 1\n-2 -2 15 4 12 1\n-4 14 7 6 -8 9\n3 -14 16 -4 22 -1\n1 5 26 4 22 9\n5 9 30 6 28 13\n-5 32 8 24 -8 15\n15 -20 28 -16 40 5\n13 17 38 10 40 21\n17 21 42 12 46 25\n-5 50 8 42 -8 21\n27 12 2 -28 -2 31\n44 14 -11 -4 12 35\n50 16 -13 -4 14 39\n18 -1 -15 36 16 3\n",
        },
        {
          name: "综合：非方阵、填充与负权重",
          stdin: "2 4 2 3 1 1 2\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16\n1 0 -1 2 0 -2 1 0 -1 0 1 0 0 2 0 0 1 0 -1 1 0 0 -1 1 1 0 -1 2 1 0 0 1 2 -1 0 1\n0 5 -5 2\n",
          expected: "out=2x4x4\n-17 16 -15 24\n-12 22 -7 22\n-12 28 -7 28\n23 34 1 -4\n-25 24 -1 38\n-12 30 -1 50\n-12 36 -1 62\n31 42 -19 38\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "multiplier 与分组卷积的关系" },
      {
        type: "p",
        text: "把 depthwise 看成 groups = C 的分组卷积，multiplier 就是把 out_channels 从 C 提到 C·M，而 groups 仍为 C。PyTorch 的 Conv2d(groups=C, out_channels=C·M) 与 TF 的 depth_multiplier=M 是同一件事，只是权重形状与通道顺序不同。若 groups = g < C，每个输出通道会看 C/g 个输入通道，那才有跨通道累加；multiplier 不改变「一个输出通道只看一个输入通道」这个事实。",
      },
      {
        type: "p",
        text: "为什么实际模型里 M 很少取大：计算量按 M 线性涨，pointwise 的输入通道也变成 C·M，下一层 1×1 的成本同步上升；同时 M 必须与 SIMD 宽度对齐，M = 3 或 5 会留下标量尾巴，理论上的 M 倍计算量在实现里往往拿不到 M 倍收益。多数层取 M = 1，只有通道被压得很小、分辨率又低的层才会试 2 或 4。",
      },
    ],
    quiz: [
      {
        q: "C = 3、M = 2 时，输出通道 o = 5 对应哪个输入通道与第几张核？",
        options: [
          "输入通道 1、第 1 张核",
          "输入通道 2、第 1 张核",
          "输入通道 2、第 0 张核",
          "输入通道 3、第 2 张核",
        ],
        answer: 1,
        explanation:
          "输出通道按 o = c·M + m 排列，所以 c = o / M = 5 / 2 = 2，m = o % M = 5 % 2 = 1。它属于输入通道 2 的第二张核。把 o / M 误写成 o / C 会得到通道 1，把 o % M 误写成 o % C 会得到核 2；只有 C 与 M 相等时两种写法才碰巧等价，换一组参数立刻错位。",
      },
      {
        q: "把 TensorFlow 的 depthwise filter [K, K, C, M] 直接按 [C·M, 1, K, K] 解释，会发生什么？",
        options: [
          "形状不匹配，加载时就会报错",
          "元素总数相同可以读入，但通道与核的对应关系错位，输出静默错误",
          "只影响 bias 的顺序，卷积结果不变",
          "完全等价，只是内存占用不同",
        ],
        answer: 1,
        explanation:
          "两种布局的元素总数都是 K·K·C·M，重新解释形状不会报错。但 TF 把 m 放在最内层，ONNX 把 kh、kw 放在最内层，同一个 (c, m, kh, kw) 的偏移完全不同。C = 1 或 M = 1 时两者退化一致，所以小规模测试很容易漏掉这个错误。",
      },
    ],
    interview: [
      {
        q: "depthwise multiplier 怎么选？上线前你会用哪些指标验证？",
        a: "先看结构位置：如果这一层后面紧接 1×1 pointwise，multiplier 会同时放大 depthwise 的计算量和 pointwise 的输入通道，收益要在整块上评估，不能只看单层。做法是固定其余超参，对 M = 1、2、4 做消融，同时记录准确率、单层延迟、整网延迟、峰值内存与模型体积；再对照 roofline，确认瓶颈从带宽移到算力之后才值得继续加。还要检查 M 是否与目标平台的 SIMD 宽度对齐，以及量化后 per-channel scale 的数量是否随之更新。经验上大多数层 M = 1 就够，只有通道数被压得很小、depthwise 已经不吃算力的层，M 大于 1 才可能划算。",
      },
      {
        q: "为什么 depthwise 卷积在 CPU 上经常跑不到理论 FLOPs？你会怎么定位和优化？",
        a: "因为它的算术强度太低：每个输入值只参与 K² 次乘加，M = 1 时基本是读一遍、算几下、写一遍，性能由访存和 launch 开销决定，而不是由乘加决定。定位时先算 roofline 上的拐点，再看 profiling 里是带宽打满，还是大量几微秒的小 kernel 在排队。优化顺序通常是：统一到 NHWC 避免跨步 gather；把 depthwise 与后面的 pointwise 融合，省掉中间张量的读写；按通道向量化，并把 C 补到 4 或 8 的倍数；用 int8 降低带宽；最后才是多线程切分——注意切通道会带来 halo 重复读取，切得太碎反而更慢。",
      },
    ],
  },
  {
    id: "tensor-transpose",
    trackId: "inference",
    module: "张量与核心算子",
    order: 0,
    chapter: "P09 / 张量置换",
    title: "张量转置：置换、步长与缓存行",
    subtitle: "一次纯数据搬移，能把顺序访问变成跨行跳跃，性能差出数倍。",
    difficulty: 3,
    minutes: 28,
    tags: ["transpose", "permute", "stride", "缓存", "NCHW"],
    objectives: [
      "用 perm 数组描述任意维度的转置并推导输出形状",
      "按输出下标分解坐标，正确映射回输入偏移",
      "解释分块与缓冲区填充如何缓解转置的缓存冲突",
    ],
    concepts: [
      {
        type: "p",
        text: "转置是纯数据搬移：不改变任何一个数值，只改变它们在线性内存里的顺序。二维转置把 (i, j) 变成 (j, i)；推广到 N 维就是给维度一个置换 perm，输出第 j 维来自输入第 perm[j] 维，于是 out_shape[j] = shape[perm[j]]。NCHW → NHWC 的布局转换就是 perm = [0, 2, 3, 1]，一次四维转置。",
      },
      {
        type: "code",
        title: "先算步长，再按 perm 回映射",
        code: "// 输入步长从右往左累乘\nstd::size_t stride = 1;\nfor (int axis = rank - 1; axis >= 0; --axis) {\n    in_stride[axis] = stride;\n    stride *= shape[axis];\n}\n\n// 按输出线性下标拆出坐标，再映射回输入偏移\nfor (int axis = rank - 1; axis >= 0; --axis) {\n    coord[axis] = rest % out_shape[axis];\n    rest /= out_shape[axis];\n}\nstd::size_t src = 0;\nfor (int axis = 0; axis < rank; ++axis) {\n    src += coord[axis] * in_stride[perm[axis]];\n}\n",
      },
      {
        type: "p",
        text: "实现上有两种遍历方向：按输入顺序读、算输出地址写，或按输出顺序写、算输入地址读。两者必有一侧不连续，选哪边取决于后续消费者与写策略。按输出顺序写的好处是消费者拿到的是顺序内存，坏处是读输入时跨行；按输入顺序读则相反。对二维转置，常见选择是顺序读、跨列写，因为读容易预取，而写可以用 nontemporal store 绕过写分配。",
      },
      {
        type: "p",
        text: "朴素二维转置的代价可以量化。设矩阵 N×N、元素 4 字节、cache line 64 字节：按行读时每 16 个元素一次 miss；按列写时相邻两个元素相差 N·4 字节，N 较大时每次写都落在不同的 cache line 上，写分配要先把整行读进来、改一个元素、再在淘汰时写回。读一遍，写却带来接近两倍的额外流量，带宽利用率可能掉到峰值的几分之一。",
      },
      {
        type: "table",
        headers: ["做法", "额外空间", "缓存行为", "适用场景"],
        rows: [
          ["朴素双重循环", "0", "读顺序、写跨行", "小矩阵或一次性转换"],
          ["分块 16×16 / 32×32", "0（栈上 tile）", "块内读写都留在缓存行", "通用 CPU 实现"],
          ["分块 + 缓冲区填充", "0", "打散 cache set 冲突", "行长是 2 的幂"],
          ["视图（交换 stride）", "0", "完全不搬数据", "下游支持任意 stride"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "原地转置只对方阵成立",
        text: "原地转置要交换 (i, j) 与 (j, i)，遍历时只处理 j > i。非方阵做不到：1000×800 转置后是 800×1000，元素个数相同，但同一块缓冲区无法同时用两种行跨度解释，必须另开内存，或者只保留一个带 stride 的视图。即使是方阵，朴素原地交换也是每对元素两次跨行访问，分块版本把对角块内部转置、非对角块两两交换，才能兼顾正确性与局部性。",
      },
      {
        type: "p",
        text: "行长是 2 的幂时还有一个隐蔽问题：缓存组冲突。64 字节 cache line、8 路组相联、32 KB L1 意味着 64 个组；若一行正好 4096 字节，按列访问时所有元素都映射到同一组，8 路很快被占满，后续访问不断驱逐。分块把冲突范围缩小到 tile 内部，但并没有消除；常见做法是把 tile 缓冲区按 16×17 分配，让相邻行错开 4 字节、落到不同组，或者把行跨度补到奇数个 cache line。",
      },
      {
        type: "p",
        text: "分块大小要同时满足两个条件：一个输入 tile 和一个输出 tile 都能留在 L1。16×16 的 float tile 是 1 KB，读写两份 2 KB，远小于 32 KB；32×32 是 4 KB，两份 8 KB，仍然合适。块再大就会溢出到 L2，分块的收益迅速消失。块内可以先在寄存器或栈上完成局部转置，再整块写回，这样写回是连续的，读也是按行连续的。",
      },
      {
        type: "p",
        text: "SIMD 把块内转置做成寄存器置换：x86 用 unpack 加 shuffle 处理 4×4 或 8×8 的 float，ARM 用 vtrn 与 vzip。以 4×4 float 为例，大约八条 shuffle 类指令就能完成 16 个元素的转置，比逐元素搬运快一个量级。代价是代码与元素宽度、矩阵规模绑定，通常只为最常见的几种尺寸做特化。",
      },
      {
        type: "p",
        text: "把转置表达成视图是零拷贝的：交换 shape 与 stride 即可，数据一个字节都不动。但下游算子必须接受任意 stride。GEMM、卷积、量化内核通常假设输入连续，这时还是得物化。判断标准很简单：后面紧跟逐元素算子或支持 stride 的 reduce，就用视图；后面紧跟 GEMM 或需要向量化的内核，就物化，并尽量把这次物化与前后的布局转换合并。",
      },
      {
        type: "p",
        text: "推理图里最常见的转置是布局转换。NCHW → NHWC 是 perm [0, 2, 3, 1]，反向是 [0, 3, 1, 2]。两次相邻的互逆转换应该在图优化阶段消掉；消不掉时，至少让转换发生在通道数较小的张量上，或者把转换折进前一个算子的输出写法。转置本身不改变 FLOPs，但它读一遍写一遍，在端侧是很实在的带宽成本。",
      },
      { type: "h", text: "通用 permute 的索引推导" },
      {
        type: "p",
        text: "给定输出线性下标，从最内层维度开始取模分解出坐标，再按 perm 映射回输入坐标、乘 stride 求和，这是最通用的写法。固定 perm 时可以手工展开省掉除法：例如 [0, 2, 3, 1] 下，输出坐标 (n, h, w, c) 对应的输入偏移是 ((n·C + c)·H + h)·W + w。注意方向：perm[j] 表示输出第 j 维来自输入第几维，反推输入坐标时直接用 perm 做下标，不要再求一次逆置换。",
      },
    ],
    exercise: {
      title: "通用 N 维转置",
      brief:
        "读取 rank、shape 与 perm，按 out_shape[j] = shape[perm[j]] 输出转置后的张量。输出按一维展开，顺序与转置后的内存布局一致。",
      requirements: [
        "读取 rank，再读取 rank 个 shape 与 rank 个 perm",
        "读取 ∏shape 个元素，按 out_shape[j] = shape[perm[j]] 计算输出形状",
        "输出第 j 维来自输入第 perm[j] 维，按输出顺序展开成一维",
        "第一行输出 out=d0xd1x...，第二行输出全部元素，用空格分隔",
      ],
      starter: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int rank = 0;\n    if (!(std::cin >> rank)) return 0;\n    if (rank <= 0) return 0;\n\n    std::vector<int> shape(static_cast<std::size_t>(rank));\n    std::vector<int> perm(static_cast<std::size_t>(rank));\n    for (int& value : shape) std::cin >> value;\n    for (int& value : perm) std::cin >> value;\n\n    std::size_t total = 1;\n    for (int axis = 0; axis < rank; ++axis) {\n        total *= static_cast<std::size_t>(shape[static_cast<std::size_t>(axis)]);\n    }\n\n    std::vector<int> input(total);\n    for (int& value : input) std::cin >> value;\n\n    std::vector<int> out_shape(static_cast<std::size_t>(rank));\n    for (int axis = 0; axis < rank; ++axis) {\n        out_shape[static_cast<std::size_t>(axis)] =\n            shape[static_cast<std::size_t>(perm[static_cast<std::size_t>(axis)])];\n    }\n\n    std::vector<int> output(total);\n\n    // TODO: 先从右往左算出 in_stride，再按输出线性下标拆出坐标，\n    // 用 coord[axis] * in_stride[perm[axis]] 累加出输入偏移。\n\n    std::cout << \"out=\";\n    for (int axis = 0; axis < rank; ++axis) {\n        if (axis != 0) std::cout << 'x';\n        std::cout << out_shape[static_cast<std::size_t>(axis)];\n    }\n    std::cout << '\\n';\n    for (std::size_t i = 0; i < total; ++i) {\n        if (i != 0) std::cout << ' ';\n        std::cout << output[i];\n    }\n    std::cout << '\\n';\n    return 0;\n}\n",
      solution: "#include <cstddef>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int rank = 0;\n    if (!(std::cin >> rank)) return 0;\n    if (rank <= 0) return 0;\n\n    std::vector<int> shape(static_cast<std::size_t>(rank));\n    std::vector<int> perm(static_cast<std::size_t>(rank));\n    for (int& value : shape) std::cin >> value;\n    for (int& value : perm) std::cin >> value;\n\n    std::size_t total = 1;\n    for (int axis = 0; axis < rank; ++axis) {\n        total *= static_cast<std::size_t>(shape[static_cast<std::size_t>(axis)]);\n    }\n\n    std::vector<int> input(total);\n    for (int& value : input) std::cin >> value;\n\n    std::vector<int> out_shape(static_cast<std::size_t>(rank));\n    for (int axis = 0; axis < rank; ++axis) {\n        out_shape[static_cast<std::size_t>(axis)] =\n            shape[static_cast<std::size_t>(perm[static_cast<std::size_t>(axis)])];\n    }\n\n    std::vector<std::size_t> in_stride(static_cast<std::size_t>(rank), 1);\n    for (int axis = rank - 2; axis >= 0; --axis) {\n        const int next = axis + 1;\n        in_stride[static_cast<std::size_t>(axis)] =\n            in_stride[static_cast<std::size_t>(next)]\n            * static_cast<std::size_t>(shape[static_cast<std::size_t>(next)]);\n    }\n\n    std::vector<int> output(total);\n    std::vector<int> coord(static_cast<std::size_t>(rank), 0);\n\n    for (std::size_t linear = 0; linear < total; ++linear) {\n        std::size_t rest = linear;\n        for (int axis = rank - 1; axis >= 0; --axis) {\n            const std::size_t extent =\n                static_cast<std::size_t>(out_shape[static_cast<std::size_t>(axis)]);\n            coord[static_cast<std::size_t>(axis)] =\n                static_cast<int>(rest % extent);\n            rest /= extent;\n        }\n        std::size_t source = 0;\n        for (int axis = 0; axis < rank; ++axis) {\n            const std::size_t in_axis =\n                static_cast<std::size_t>(perm[static_cast<std::size_t>(axis)]);\n            source += static_cast<std::size_t>(coord[static_cast<std::size_t>(axis)])\n                    * in_stride[in_axis];\n        }\n        output[linear] = input[source];\n    }\n\n    std::cout << \"out=\";\n    for (int axis = 0; axis < rank; ++axis) {\n        if (axis != 0) std::cout << 'x';\n        std::cout << out_shape[static_cast<std::size_t>(axis)];\n    }\n    std::cout << '\\n';\n    for (std::size_t i = 0; i < total; ++i) {\n        if (i != 0) std::cout << ' ';\n        std::cout << output[i];\n    }\n    std::cout << '\\n';\n    return 0;\n}\n",
      hint: "先算 out_shape，再从右往左算 in_stride。遍历输出线性下标时，从最内层开始取模分解坐标，最后累加 coord[j] * in_stride[perm[j]]。rank 为 1 时所有 stride 都是 1，循环边界要能正确处理。",
      success:
        "你能把转置写成索引映射，也知道了它贵在访存而不是计算。张量的形状、展开、通道与置换到这里就齐了。",
      tests: [
        {
          name: "单位置换不改变数据",
          stdin: "3\n2 2 2\n0 1 2\n1 2 3 4 5 6 7 8\n",
          expected: "out=2x2x2\n1 2 3 4 5 6 7 8\n",
        },
        {
          name: "二维转置",
          stdin: "2\n2 3\n1 0\n1 2 3 4 5 6\n",
          expected: "out=3x2\n1 4 2 5 3 6\n",
        },
        {
          name: "三维循环置换",
          stdin: "3\n2 2 3\n1 2 0\n1 2 3 4 5 6 7 8 9 10 11 12\n",
          expected: "out=2x3x2\n1 7 2 8 3 9 4 10 5 11 6 12\n",
        },
        {
          name: "综合：NCHW 到 NHWC",
          stdin: "4\n1 2 2 3\n0 2 3 1\n1 -2 3 -4 5 -6 7 -8 9 -10 11 -12\n",
          expected: "out=1x2x3x2\n1 7 -2 -8 3 9 -4 -10 5 11 -6 -12\n",
        },
        {
          name: "综合：逆序置换与单元素维",
          stdin: "4\n2 1 3 2\n3 2 1 0\n-1 2 -3 4 -5 6 -7 8 -9 10 -11 12\n",
          expected: "out=2x3x1x2\n-1 -7 -3 -9 -5 -11 2 8 4 10 6 12\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "为什么 4K 别名会同时打击读和写" },
      {
        type: "p",
        text: "除了列访问本身，源地址与目标地址之间也可能发生 4K 别名：两者相差正好是 4096 的整数倍时，读和写会竞争同一组 cache set，硬件还可能把访问误判成依赖，触发一次多余的 store-to-load 转发检查。memcpy 类实现常用偏移或错开起始位置来规避；转置实现里，给输出行加 padding，或让 tile 的写起点错开一个 cache line，都有帮助。",
      },
      {
        type: "p",
        text: "另一个常被忽略的成本是 TLB。大矩阵按列访问会跨很多页，每页都要一次地址翻译；分块不只改善 cache，也把工作集限制在少量页内，显著减少 TLB miss。用 huge page，或者让 tile 沿行方向推进而不是沿列方向扫，都能进一步减少翻译开销。",
      },
    ],
    quiz: [
      {
        q: "输入形状 [2, 3, 4]、perm = [2, 0, 1]，输出形状是什么？",
        options: ["[2, 3, 4]", "[4, 2, 3]", "[4, 3, 2]", "[3, 4, 2]"],
        answer: 1,
        explanation:
          "out_shape[j] = shape[perm[j]]：j = 0 取 shape[2] = 4，j = 1 取 shape[0] = 2，j = 2 取 shape[1] = 3，结果是 [4, 2, 3]。perm 描述的是输出第 j 维来自输入第几维；若把它当成输入到输出的映射，会得到逆置换 [1, 2, 0]，形状随之算错。",
      },
      {
        q: "对 1000×800 的矩阵，能否原地转置？为什么？",
        options: [
          "可以，按 j > i 交换 (i, j) 与 (j, i) 即可",
          "不可以，行列数不同，必须另开缓冲区",
          "可以，先转置再转置回来就能省内存",
          "可以，只要元素个数是偶数",
        ],
        answer: 1,
        explanation:
          "原地转置要求读写共用同一块缓冲区且形状可互换，只有方阵满足。1000×800 转置后是 800×1000，元素个数相同，但同一块内存无法同时按两种行跨度解释，必须另开内存，或者只保留一个交换了 stride 的视图（那不是原地重排）。即使方阵，交换时也要处理对角线，并按块做才能避免每对元素两次跨行访问。",
      },
    ],
    interview: [
      {
        q: "NCHW → NHWC 的布局转换在推理图里很贵，你会怎么减少它？",
        a: "先在图层面消除：相邻的互逆 permute 直接抵消，能折进 producer 输出写法的就折进去，比如卷积直接按 NHWC 写结果，而不是先写 NCHW 再转一次。其次统一全图的布局偏好：如果目标后端的内核都是 channels-last，就在图的入口做一次转换、出口做一次逆转换，中间全部保持 NHWC，权重在加载时预处理成对应布局。然后确认转换真的有必要：有些逐元素算子与 reduce 支持任意 stride，用视图就够，不必物化。最后才是优化转换本身：分块、SIMD、避免 4K 别名。评估时要看整网延迟而不是单层，因为转换常常是固定的带宽开销，层越小占比越高。",
      },
      {
        q: "实现一个 N 维 permute，你会怎么处理任意 rank、任意 perm，并保证性能？",
        a: "通用路径用输出线性下标分解坐标，按 perm 查输入 stride，rank 用运行时循环，保证任意维度与任意置换都正确；stride 与 out_shape 预先算好，循环里只保留必要的取模和除法。性能上先消掉 singleton 维——长度为 1 的维度不参与寻址，可以让 rank 从 4 降到 2 甚至 1；再对常见置换做特化：二维转置走分块内核，[0, 2, 3, 1] 与 [0, 3, 1, 2] 这种布局转换单独写向量化版本。内层维度连续时按整段 memcpy 处理，不连续时以最内层的连续长度作为向量宽度。最后用真实形状做基准，确认特化路径被命中，而不是永远落在通用慢路径上。",
      },
    ],
  },
];
