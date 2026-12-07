// 端侧推理 · 张量与核心算子扩容 B 组：Winograd、直接卷积与算子基准
// 纯 C++20 stdin/stdout，不依赖第三方库；所有示例与习题都使用整数，输出确定。

export const INFERENCE_LAB_PLUS2_B_LESSONS = [
  {
    id: "conv-winograd",
    trackId: "inference",
    module: "张量与核心算子",
    title: "Winograd 卷积：用变换换乘法",
    subtitle: "把 36 次乘法压到 16 次，代价是更多的加法与更敏感的数值。",
    difficulty: 3,
    minutes: 38,
    tags: ["Winograd", "convolution", "transform", "F(2x2,3x3)"],
    objectives: [
      "用多项式乘法解释 F(2×2,3×3) 为什么只需 16 次乘法",
      "手写输入、卷积核与输出三个变换并核对下标方向",
      "判断 Winograd 的适用边界与数值代价",
    ],
    concepts: [
      {
        type: "p",
        text: "Winograd 把卷积看成多项式乘法：两个多项式相乘，只需要对若干个采样点分别求值、逐点相乘，再插值回去。F(2×2,3×3) 用 4×4 的输入 tile 和 3×3 的卷积核，一次算出 2×2 个输出。直接卷积需要 4×9=36 次乘法，Winograd 只要 16 次逐元素乘法，乘法数降到原来的 4/9。省下的是乘法，代价是更多的加法、变换和中间缓冲区。",
      },
      {
        type: "p",
        text: "二维变换可以拆成两个一维变换：先对每一行做一次 F(2,3)，再对每一列做一次同样的变换。于是 V = B^T d B、U = G g G^T、Y = A^T (U ⊙ V) A。B 只含 0 与 ±1，负责加减；G 含 1/2，负责把 3 个权重摊到 4 个位置；A 负责把 4 个乘积组合回 2 个输出。矩阵的转置方向决定了下标从 0 开始还是从 3 开始，写错一个方向，结果就会整体翻转。",
      },
      {
        type: "code",
        title: "三组变换矩阵",
        code: "// B^T：输入变换，只含 0 与 ±1\nconstexpr int Bt[4][4] = {\n    {1, 0, -1, 0},\n    {0, 1, 1, 0},\n    {0, -1, 1, 0},\n    {0, 1, 0, -1},\n};\n// G：权重变换，这里整体乘 2，消掉 1/2\nconstexpr int G[4][3] = {\n    {2, 0, 0},\n    {1, 1, 1},\n    {1, -1, 1},\n    {0, 0, 2},\n};\n// A^T：输出变换\nconstexpr int At[2][4] = {\n    {1, 1, 1, 0},\n    {0, 1, -1, -1},\n};",
      },
      {
        type: "p",
        text: "标准矩阵里的 1/2 会让整数运算出现小数。把 G 整体乘 2，得到只含整数的 G，U 也随之放大 4 倍（二维两个方向各 2 倍），最后把 A^T M A 的结果除以 4 即可。对整数输入，这个除法一定整除，因为变换在有理数域上与直接卷积严格相等。这样练习可以只用 int，输出逐位确定，也方便用直接卷积做对拍。",
      },
      {
        type: "h",
        text: "四个阶段与各自的成本",
      },
      {
        type: "p",
        text: "输入变换 V = B^T d B 只做加减：先对 4 列做 B^T，再对 4 行做 B。每个 4×4 tile 约 32 次加法，不产生乘法。它的作用是把这个 tile 投影到 4 个一维采样点上，让后面的逐元素乘能够一次覆盖 2×2 个输出。tile 之间不重叠，步长为 2；边界不足 4×4 时补零，再对超出输出范围的结果做掩码。",
      },
      {
        type: "p",
        text: "权重变换 U = G g G^T 只在模型加载或首次运行时做一次，结果按 (输出通道, 输入通道) 缓存。一个 3×3 卷积核变成 4×4，每个通道对多存 7 个整数，但换来所有 tile 共享同一份变换结果。若权重是常量，这一步完全可以从推理热路径里消失；这也是 Winograd 适合固定模型、不适合频繁换权重的场景的原因。",
      },
      {
        type: "code",
        title: "一次 tile 的完整数据流",
        code: "Mat4 V = multiply(multiply(Bt, d), transpose(Bt));\nMat4 U = multiply(multiply(G, g), transpose(G));\n\nMat4 M{};\nfor (int i = 0; i < 4; ++i)\n    for (int j = 0; j < 4; ++j)\n        M[i][j] = U[i][j] * V[i][j];\n\nMat2 Y = multiply(multiply(At, M), transpose(At));\nfor (auto& row : Y)\n    for (int& value : row) value /= 4;  // 补偿 G 的缩放",
      },
      {
        type: "p",
        text: "逐元素乘是唯一的大宗乘法：对 16 个位置中的每一个，把所有输入通道的 U 与 V 相乘并累加。把 tile 看成批量维，这一步就是 16 个批量矩阵乘：每个位置做 (tiles × Cin) 与 (Cin × Cout) 的乘法，可以交给 GEMM 或向量化内核。通道数越大，变换的加法成本被摊得越薄；通道数很小时，16 次乘法的固定开销反而可能超过直接卷积。",
      },
      {
        type: "p",
        text: "输出变换 Y = A^T M A 同样只做加减，把 16 个乘积组合成 2×2 个输出，最后除以 4。对非重叠 tile，结果可以直接写到输出的对应位置；对最后一个不完整 tile，要先算再按有效范围裁剪。输出变换的加法次数与 tile 数成正比，通常小于逐元素乘的成本，但在小通道卷积里不能忽略。",
      },
      {
        type: "table",
        headers: ["实现", "每输出像素乘法", "额外缓冲", "数值误差", "适用条件"],
        rows: [
          ["直接卷积", "9", "无", "基准", "任意 K、stride、dilation"],
          ["Winograd F(2×2,3×3)", "4", "4×4 tile 与变换结果", "中，FP16 下放大", "3×3、stride 1"],
          ["Winograd F(4×4,3×3)", "2.25", "6×6 tile，缓冲更大", "较大，需逐层回归", "3×3、stride 1、大分辨率"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "适用边界比加速比更重要",
        text: "Winograd 只直接适用于 stride 1 的 3×3（或可分离的 3×1、1×3）卷积；stride 大于 1、dilation、非 3×3 核都不能照搬。变换会放大 FP16 的舍入误差，量化模型还要额外检查零点与累加范围。通道数小、边界 tile 多、或者后端已经有很强的直接卷积内核时，它可能更慢。上线前必须按层与直接卷积对拍，再按目标设备实测。",
      },
      {
        type: "p",
        text: "工程实现通常把 Winograd 做成可选内核：模型转换阶段离线变换权重，运行时按层判断形状是否匹配，再在 autotune 结果里查是否有正收益。tile 的边界用补零处理，多个输入通道的逐元素乘合并成 GEMM，输出按有效范围裁剪。它与直接卷积、im2col 不是替代关系，而是同一层在不同形状与硬件上的三个候选，选择依据永远是正确性、实测时间与内存预算。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么是 2.25 倍，而不是 2 倍" },
      {
        type: "p",
        text: "一维 F(2,3) 用 4 次乘法算出 2 个输出，直接卷积需要 2×3=6 次，比例是 2/3。二维把两个方向乘起来，乘法数变成 4×4=16，直接卷积是 2×2×3×3=36，比例是 16/36=4/9，也就是加速 2.25 倍。这个数字只统计乘法；加法从 0 增加到几十次，还要加上输入、权重、输出三次变换的读写。通道数大时，乘法在总时间里占主导，2.25 倍才有意义；通道数小时，加法与缓冲开销会把收益吃光，甚至变成负的。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "对拍时用整数，回归时用浮点",
        text: "整数输入下 Winograd 与直接卷积的结果严格相等，适合验证下标与缩放；真实模型是浮点或量化，必须再用实际权重做逐层误差统计，设好绝对与相对容差。只做整数对拍会漏掉变换放大的舍入误差，只做浮点对比又很难定位是下标错还是精度不够。",
      },
    ],
    quiz: [
      {
        q: "F(2×2,3×3) 每个 2×2 输出 tile、每对输入输出通道需要多少次逐元素乘法？",
        options: ["9", "16", "36", "64"],
        answer: 1,
        explanation:
          "变换后得到 4×4 个乘积，逐元素相乘共 16 次；直接卷积要 4×9=36 次，乘法数降到 4/9。",
      },
      {
        q: "把 G 整体乘 2 之后，输出变换最后为什么要除以 4？",
        options: [
          "为了把结果四舍五入",
          "二维两个方向各放大 2 倍，合计放大 4 倍",
          "因为输入 tile 有 4 行",
          "因为卷积核有 4 个非零元素",
        ],
        answer: 1,
        explanation:
          "U = G g G^T 在行、列两个方向各乘了一次 2，合计放大 4 倍，所以 A^T M A 的结果要除以 4 才回到真实卷积值。",
      },
    ],
    interview: [
      {
        q: "Winograd 减少了乘法，为什么推理引擎通常只把它作为可选路径？",
        a: "它的收益依赖形状与硬件：只适用于 stride 1 的 3×3，通道数小时加法与变换开销会盖过乘法节省，边界 tile 多时利用率下降；变换矩阵含分数系数，FP16 与量化下误差会放大，需要逐层精度回归。因此引擎会保留直接卷积与 im2col，由 autotune 按层选择，而不是全局默认开启。",
      },
      {
        q: "让你实现一块 F(2×2,3×3) 内核，你会怎样组织内存与循环？",
        a: "权重在离线阶段变换成 4×4 并按 (Cout,Cin) 缓存；输入按 4×4 tile 切分，边界补零；把 16 个变换位置看成批量维，对每个位置做 (tiles × Cout × Cin) 的矩阵乘；最后对每个 tile 做输出变换、除以 4 并裁剪写回。tile 数据尽量留在 L1，通道分块要匹配寄存器与向量宽度，边界 tile 走单独路径避免内层分支。",
      },
    ],
    exercise: {
      title: "F(2×2,3×3) 的整数 Winograd",
      brief:
        "读取一个 4×4 输入 tile 与一个 3×3 卷积核，用整数矩阵完成输入变换、权重变换、逐元素乘与输出变换，最后得到 2×2 的卷积结果。",
      requirements: [
        "读取 16 个输入整数（按行）与 9 个卷积核整数（按行）",
        "V = B^T d B，U = G g G^T，其中 G 已整体乘 2",
        "M 为 U 与 V 的逐元素乘积",
        "Y = A^T M A / 4，结果一定整除",
        "依次输出 V、U、M、Y 四组，标签独占一行，矩阵元素用空格分隔",
      ],
      starter: "#include <array>\n#include <iostream>\n\nusing Mat4 = std::array<std::array<int, 4>, 4>;\nusing Mat3 = std::array<std::array<int, 3>, 3>;\nusing Mat2 = std::array<std::array<int, 2>, 2>;\n\ntemplate <std::size_t R, std::size_t K, std::size_t C>\nstd::array<std::array<int, C>, R> multiply(\n    const std::array<std::array<int, K>, R>& a,\n    const std::array<std::array<int, C>, K>& b) {\n    std::array<std::array<int, C>, R> out{};\n    for (std::size_t i = 0; i < R; ++i)\n        for (std::size_t j = 0; j < C; ++j)\n            for (std::size_t k = 0; k < K; ++k)\n                out[i][j] += a[i][k] * b[k][j];\n    return out;\n}\n\ntemplate <std::size_t R, std::size_t C>\nstd::array<std::array<int, R>, C> transpose(\n    const std::array<std::array<int, C>, R>& a) {\n    std::array<std::array<int, R>, C> out{};\n    for (std::size_t i = 0; i < R; ++i)\n        for (std::size_t j = 0; j < C; ++j)\n            out[j][i] = a[i][j];\n    return out;\n}\n\nMat4 inputTransform(const Mat4& d) {\n    // TODO: V = B^T d B\n    return d;\n}\n\nMat4 filterTransform(const Mat3& g) {\n    // TODO: U = G g G^T，G 已整体乘 2\n    (void)g;\n    return {};\n}\n\nMat2 outputTransform(const Mat4& m) {\n    // TODO: Y = A^T M A / 4\n    (void)m;\n    return {};\n}\n\nvoid print4(const Mat4& m) {\n    for (const auto& row : m) {\n        for (int j = 0; j < 4; ++j) {\n            if (j != 0) std::cout << ' ';\n            std::cout << row[j];\n        }\n        std::cout << '\\n';\n    }\n}\n\nint main() {\n    Mat4 d{};\n    Mat3 g{};\n    for (auto& row : d)\n        for (int& value : row) std::cin >> value;\n    for (auto& row : g)\n        for (int& value : row) std::cin >> value;\n\n    const Mat4 V = inputTransform(d);\n    const Mat4 U = filterTransform(g);\n    Mat4 M{};\n    for (int i = 0; i < 4; ++i)\n        for (int j = 0; j < 4; ++j)\n            M[i][j] = U[i][j] * V[i][j];\n    const Mat2 Y = outputTransform(M);\n\n    std::cout << \"V:\\n\";\n    print4(V);\n    std::cout << \"U:\\n\";\n    print4(U);\n    std::cout << \"M:\\n\";\n    print4(M);\n    std::cout << \"Y:\\n\";\n    for (int i = 0; i < 2; ++i) {\n        std::cout << Y[i][0] << ' ' << Y[i][1] << '\\n';\n    }\n    return 0;\n}",
      solution: "#include <array>\n#include <iostream>\n\nusing Mat4 = std::array<std::array<int, 4>, 4>;\nusing Mat3 = std::array<std::array<int, 3>, 3>;\nusing Mat2 = std::array<std::array<int, 2>, 2>;\nusing MatG = std::array<std::array<int, 3>, 4>;\nusing MatAt = std::array<std::array<int, 4>, 2>;\n\ntemplate <std::size_t R, std::size_t K, std::size_t C>\nstd::array<std::array<int, C>, R> multiply(\n    const std::array<std::array<int, K>, R>& a,\n    const std::array<std::array<int, C>, K>& b) {\n    std::array<std::array<int, C>, R> out{};\n    for (std::size_t i = 0; i < R; ++i)\n        for (std::size_t j = 0; j < C; ++j)\n            for (std::size_t k = 0; k < K; ++k)\n                out[i][j] += a[i][k] * b[k][j];\n    return out;\n}\n\ntemplate <std::size_t R, std::size_t C>\nstd::array<std::array<int, R>, C> transpose(\n    const std::array<std::array<int, C>, R>& a) {\n    std::array<std::array<int, R>, C> out{};\n    for (std::size_t i = 0; i < R; ++i)\n        for (std::size_t j = 0; j < C; ++j)\n            out[j][i] = a[i][j];\n    return out;\n}\n\nMat4 inputTransform(const Mat4& d) {\n    const Mat4 Bt = {{{1, 0, -1, 0},\n                      {0, 1, 1, 0},\n                      {0, -1, 1, 0},\n                      {0, 1, 0, -1}}};\n    return multiply(multiply(Bt, d), transpose(Bt));\n}\n\nMat4 filterTransform(const Mat3& g) {\n    const MatG G = {{{2, 0, 0},\n                     {1, 1, 1},\n                     {1, -1, 1},\n                     {0, 0, 2}}};\n    return multiply(multiply(G, g), transpose(G));\n}\n\nMat2 outputTransform(const Mat4& m) {\n    const MatAt At = {{{1, 1, 1, 0},\n                       {0, 1, -1, -1}}};\n    const Mat2 scaled = multiply(multiply(At, m), transpose(At));\n    Mat2 out{};\n    for (int i = 0; i < 2; ++i)\n        for (int j = 0; j < 2; ++j)\n            out[i][j] = scaled[i][j] / 4;\n    return out;\n}\n\nvoid print4(const Mat4& m) {\n    for (const auto& row : m) {\n        for (int j = 0; j < 4; ++j) {\n            if (j != 0) std::cout << ' ';\n            std::cout << row[j];\n        }\n        std::cout << '\\n';\n    }\n}\n\nint main() {\n    Mat4 d{};\n    Mat3 g{};\n    for (auto& row : d)\n        for (int& value : row) std::cin >> value;\n    for (auto& row : g)\n        for (int& value : row) std::cin >> value;\n\n    const Mat4 V = inputTransform(d);\n    const Mat4 U = filterTransform(g);\n    Mat4 M{};\n    for (int i = 0; i < 4; ++i)\n        for (int j = 0; j < 4; ++j)\n            M[i][j] = U[i][j] * V[i][j];\n    const Mat2 Y = outputTransform(M);\n\n    std::cout << \"V:\\n\";\n    print4(V);\n    std::cout << \"U:\\n\";\n    print4(U);\n    std::cout << \"M:\\n\";\n    print4(M);\n    std::cout << \"Y:\\n\";\n    for (int i = 0; i < 2; ++i) {\n        std::cout << Y[i][0] << ' ' << Y[i][1] << '\\n';\n    }\n    return 0;\n}",
      hint:
        "先写通用的矩阵乘与转置，三个变换都复用它们。B^T d B 先左乘再右乘转置；G 已经乘过 2，最后整体除以 4。输出前检查 Y 是否等于直接卷积，能立刻发现转置方向写反。",
      success:
        "你已经手写出一块真正的 Winograd 内核，并知道它省的是乘法、付的是加法与精度。下一步换一个极端：完全不变换，直接在 NCHW 上做分组与膨胀卷积。",
      tests: [
        {
          name: "全 1 输入与全 1 卷积核",
          stdin: "1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1\n1 1 1 1 1 1 1 1 1\n",
          expected:
            "V:\n0 0 0 0\n0 4 0 0\n0 0 0 0\n0 0 0 0\nU:\n4 6 2 4\n6 9 3 6\n2 3 1 2\n4 6 2 4\nM:\n0 0 0 0\n0 36 0 0\n0 0 0 0\n0 0 0 0\nY:\n9 9\n9 9\n",
        },
        {
          name: "单点脉冲与中心核",
          stdin: "0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0\n0 0 0 0 1 0 0 0 0\n",
          expected:
            "V:\n0 0 0 0\n0 1 -1 1\n0 -1 1 -1\n0 1 -1 1\nU:\n0 0 0 0\n0 1 -1 0\n0 -1 1 0\n0 0 0 0\nM:\n0 0 0 0\n0 1 1 0\n0 1 1 0\n0 0 0 0\nY:\n1 0\n0 0\n",
        },
        {
          name: "全序列与正负核",
          stdin: "1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16\n1 0 -1 0 1 0 -1 0 1\n",
          expected:
            "V:\n0 -16 0 0\n-4 34 2 -4\n0 8 0 0\n0 -16 0 0\nU:\n4 0 0 -4\n0 1 -1 0\n0 -1 1 0\n-4 0 0 4\nM:\n0 0 0 0\n0 34 -2 0\n0 -8 0 0\n0 0 0 0\nY:\n6 7\n10 11\n",
        },
        {
          name: "综合：负值输入与混合核",
          stdin: "-1 2 0 3 4 -2 1 5 0 3 -1 2 6 1 -3 0\n2 -1 0 1 3 -2 0 -1 1\n",
          expected:
            "V:\n-2 0 2 -2\n4 1 -1 -6\n-2 3 -7 8\n-6 1 7 -8\nU:\n8 2 6 0\n6 3 1 -2\n2 -1 9 6\n0 0 4 4\nM:\n-16 0 12 0\n24 3 -1 12\n-4 -3 -63 48\n0 0 28 -32\nY:\n-12 -2\n17 -6\n",
        },
        {
          name: "综合：大动态范围与偏移核",
          stdin: "3 -1 4 1 5 9 -2 6 0 2 7 -4 8 -3 1 5\n1 2 3 0 -1 4 2 1 -2\n",
          expected:
            "V:\n6 -6 0 -8\n0 16 -6 9\n-14 2 16 3\n0 9 -15 11\nU:\n4 12 4 12\n6 10 6 10\n6 4 -4 -6\n8 2 -2 -8\nM:\n24 -72 0 -96\n0 160 -36 90\n-84 8 -64 -18\n0 18 30 -88\nY:\n-16 55\n54 -15\n",
        },
      ],
    },
  },
  {
    id: "conv-direct",
    trackId: "inference",
    module: "张量与核心算子",
    title: "直接卷积：分组、膨胀与边界",
    subtitle: "不摊平、不复制，直接在 NCHW 上把每个输出算出来。",
    difficulty: 3,
    minutes: 36,
    tags: ["direct-convolution", "groups", "dilation", "padding"],
    objectives: [
      "用分组与膨胀的索引公式实现二维直接卷积",
      "正确划分输入输出通道组并处理 padding 边界",
      "解释直接卷积在 depthwise 与小通道场景的优势",
    ],
    concepts: [
      {
        type: "p",
        text: "直接卷积不构造 im2col 矩阵，也不做 Winograd 变换，而是对每个输出位置现场遍历感受野。输出 out[co,oh,ow] 等于 bias[co] 加上所有输入通道、所有 kernel 位置的乘积和。它的内存开销最小，索引最直观，是验证其他卷积实现的基准，也是 depthwise、小通道与边界 tile 的常用选择。",
      },
      {
        type: "code",
        title: "分组直接卷积的核心循环",
        code: "for (int co = 0; co < Cout; ++co) {\n    const int group = co / (Cout / groups);\n    const int ci_base = group * (Cin / groups);\n    for (int oh = 0; oh < Hout; ++oh) {\n        for (int ow = 0; ow < Wout; ++ow) {\n            long long acc = bias[co];\n            for (int cil = 0; cil < Cin / groups; ++cil) {\n                for (int kh = 0; kh < K; ++kh) {\n                    for (int kw = 0; kw < K; ++kw) {\n                        const int ih = oh * stride + kh * dilation - pad;\n                        const int iw = ow * stride + kw * dilation - pad;\n                        if (ih < 0 || ih >= H || iw < 0 || iw >= W) continue;\n                        acc += 1LL * in[(ci_base + cil) * H * W + ih * W + iw]\n                             * w[((co * (Cin / groups) + cil) * K + kh) * K + kw];\n                    }\n                }\n            }\n            out[(co * Hout + oh) * Wout + ow] = acc;\n        }\n    }\n}",
      },
      {
        type: "h",
        text: "分组：把通道切成互不相交的几段",
      },
      {
        type: "p",
        text: "分组卷积把输入通道与输出通道各分成 g 组，第 k 组只使用第 k 段输入通道，产生第 k 段输出通道。每组有 Cin/g 个输入通道与 Cout/g 个输出通道，计算量与参数量都降到原来的 1/g。g=Cin 且 Cout 是 Cin 的整数倍时就是 depthwise：每个输入通道单独卷积，再按倍数复制到输出通道。分组让通道之间不再全连接，访存更碎，但给端侧换来实实在在的算力节省。",
      },
      {
        type: "p",
        text: "膨胀卷积把 kernel 的采样点拉开：第 kh 行、第 kw 列对应输入位置 oh·stride + kh·dilation − pad。有效核大小变成 dilation·(K−1)+1，感受野变大而参数量不变。代价是采样点之间出现空洞，空间局部性变差；转成 im2col 时每个采样点仍只取一个值，但地址跨度更大、缓存行利用率下降，所以膨胀卷积常常更适合直接实现。",
      },
      {
        type: "p",
        text: "边界处理决定正确性。padding 为 P 时，输入坐标允许落在 [−P, H+P)，越界位置按 0 参与累加。最直白的写法是在最内层判断 ih、iw 是否在 [0,H)×[0,W) 内，分支可预测性差但实现简单；高性能内核会把输出分成内部 tile 与边界 tile，内部 tile 不带分支，边界 tile 单独处理，或者先把输入 copy 到带 zero padding 的缓冲区。",
      },
      {
        type: "code",
        title: "先算输出尺寸与有效核",
        code: "const int effective = dilation * (K - 1) + 1;\nconst int Hout = (H + 2 * pad - effective) / stride + 1;\nconst int Wout = (W + 2 * pad - effective) / stride + 1;\n\nif (Hout <= 0 || Wout <= 0) {\n    std::cout << \"out: 0 0\\n\";\n    return 0;\n}",
      },
      {
        type: "table",
        headers: ["实现", "额外内存", "规则性", "适合的层"],
        rows: [
          ["直接卷积", "无", "边界有分支，索引简单", "depthwise、小通道、膨胀、边界 tile"],
          ["im2col + GEMM", "K² 倍输入", "规则，可复用 GEMM", "大通道 3×3、stride 1"],
          ["Winograd", "tile 变换缓冲", "乘法少、加法多", "3×3、stride 1、通道较大"],
          ["分组/深度专用", "无或很小", "通道维向量化", "MobileNet 类模型"],
        ],
      },
      {
        type: "p",
        text: "循环顺序决定复用。把 co 放在最外层，同一组权重可以在整张输出平面上反复使用；把 ci 放在内层，同一个输入像素会被 K×K 个输出位置重复读取。高效实现会在寄存器里同时保留多个输出累加器，让一份输入服务于 4×8 个输出，再把权重常驻寄存器。直接卷积的算术强度可以做得不低，前提是 tile 足够大、内层循环没有边界分支。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三个语义陷阱",
        text: "第一，groups 必须同时整除 Cin 与 Cout，否则通道分组没有定义；第二，PyTorch 的 padding 只给起点，ONNX 的 pads 顺序是 [x1_begin, x2_begin, x1_end, x2_end]，SAME padding 在 stride 不整除时左右补零数量还可能不同；第三，stride 与 dilation 同时大于 1 时，输出尺寸公式里的有效核是 dilation·(K−1)+1，少减一项就会多算一行。跨框架转换时这三处都不会报错，只会让结果整体偏移。",
      },
      {
        type: "p",
        text: "量化推理里，直接卷积最容易处理零点：把零点修正项折叠进 bias，累加全程用 int32，最后统一乘 scale。它不改变乘法的结合顺序，因此与训练后量化的参考实现容易对齐。im2col 会把同一份输入复制多份，累加顺序随展开方式变化；Winograd 的变换会放大量化误差。若模型对逐位一致性要求高，直接卷积常被保留为量化层的安全实现。",
      },
      {
        type: "p",
        text: "直接卷积的性能上限取决于寄存器分块与向量化，而不是算法本身。大通道 3×3 上，它通常打不过成熟的 implicit GEMM；但在 depthwise、1×1 之外的小通道卷积、膨胀卷积和边界 tile 上，它没有展开开销，反而更稳。端侧选型时先看形状与布局，再看后端有没有专用内核，最后用目标设备实测，不要凭理论乘加数下结论。",
      },
    ],
    deepDive: [
      { type: "h", text: "一个线程算 4×8 个输出" },
      {
        type: "p",
        text: "寄存器分块的思路很直接：每个线程负责 4 行 8 列共 32 个输出累加器，外层沿输入通道遍历；每读一个权重，就把它广播到 32 个累加器；每读一行输入，就复用到 4 个输出行。这样每个输入元素被读一次、参与多次乘加，权重也只在寄存器里搬动。块的大小受寄存器数量限制，4×8 的 float 累加器已经占 32 个寄存器，再大就会 spill 到栈上，实测反而变慢。边界 tile 单独用带判断的慢路径，内部 tile 的快路径里不能出现 if。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "保留一份最朴素的直接卷积",
        text: "无论最终用 im2col 还是 Winograd，都建议在测试代码里保留一份直接卷积作为参考实现。用随机小形状覆盖 padding、stride、dilation、groups 与不整除的通道数，逐元素比较。它跑得慢没关系，测试只跑一次；没有这份基准，变换写错一个下标时，你很难判断是算法错还是精度差。",
      },
    ],
    quiz: [
      {
        q: "groups=Cin 且 Cout 是 Cin 的整数倍时，这种卷积通常称为？",
        options: ["全连接卷积", "depthwise 卷积", "转置卷积", "空洞卷积"],
        answer: 1,
        explanation:
          "每个输入通道单独使用一个卷积核，输出通道按倍数复制，组数等于输入通道数，这正是 depthwise 卷积。",
      },
      {
        q: "3×3 卷积、dilation=2 时，有效核大小是多少？",
        options: ["3", "4", "5", "6"],
        answer: 2,
        explanation:
          "有效核为 dilation·(K−1)+1 = 2×2+1 = 5，采样点之间各隔一个空洞。",
      },
    ],
    interview: [
      {
        q: "既然有 im2col 和 Winograd，为什么推理引擎还保留直接卷积？",
        a: "直接卷积没有额外内存，索引与边界行为最直观，适合 depthwise、小通道、膨胀卷积和边界 tile；在这些形状上，im2col 的展开带宽与 Winograd 的变换开销可能超过收益。它还常被保留为正确性基准与量化安全路径。引擎通常同时实现多条路径，由形状与实测结果选择。",
      },
      {
        q: "分组卷积在端侧为什么能省算力，又可能变慢？",
        a: "分组把通道切成 g 段，每段只做 Cin/g 与 Cout/g 的卷积，乘加数与参数量都降到 1/g。但每组的通道数变少后，向量化与寄存器复用的效率下降，访存更碎，kernel launch 与调度开销占比上升；depthwise 尤其容易从计算受限变成访存受限。所以它省的是理论乘加，实际速度要看通道对齐、布局与内核实现。",
      },
    ],
    exercise: {
      title: "分组膨胀卷积的直接实现",
      brief:
        "读取卷积形状、NCHW 输入、按输出通道分组的权重与 bias，用直接法计算分组膨胀卷积，并按通道输出结果。",
      requirements: [
        "读取 H W Cin Cout K stride pad dilation groups 九个整数",
        "输入按 [Cin][H][W] 排列，权重按 [Cout][Cin/groups][K][K] 排列，bias 有 Cout 个",
        "按有效核 dilation·(K−1)+1 计算 Hout 与 Wout",
        "co 属于第 co/(Cout/groups) 组，该组输入通道从 group·(Cin/groups) 开始",
        "先输出 out: Hout Wout，再按通道输出 c<co>: 与行优先展开的结果",
      ],
      starter: "#include <iostream>\n#include <vector>\n\nint main() {\n    int H = 0, W = 0, Cin = 0, Cout = 0;\n    int K = 0, stride = 1, pad = 0, dilation = 1, groups = 1;\n    if (!(std::cin >> H >> W >> Cin >> Cout\n                   >> K >> stride >> pad >> dilation >> groups)) return 0;\n\n    const int cinGroup = Cin / groups;\n    const int coutGroup = Cout / groups;\n\n    std::vector<long long> input(static_cast<std::size_t>(Cin) * H * W);\n    for (long long& value : input) std::cin >> value;\n\n    std::vector<long long> weights(\n        static_cast<std::size_t>(Cout) * cinGroup * K * K);\n    for (long long& value : weights) std::cin >> value;\n\n    std::vector<long long> bias(Cout);\n    for (long long& value : bias) std::cin >> value;\n\n    const int effective = dilation * (K - 1) + 1;\n    if (H + 2 * pad < effective || W + 2 * pad < effective) {\n        std::cout << \"out: 0 0\\n\";\n        return 0;\n    }\n    const int Hout = (H + 2 * pad - effective) / stride + 1;\n    const int Wout = (W + 2 * pad - effective) / stride + 1;\n\n    (void)coutGroup;\n    (void)Hout;\n    (void)Wout;\n\n    // TODO: 逐 co、oh、ow 累加，注意组内输入通道起点与 dilation\n    // TODO: 按 c<co>: 的格式输出每个通道\n\n    return 0;\n}",
      solution: "#include <iostream>\n#include <vector>\n\nint main() {\n    int H = 0, W = 0, Cin = 0, Cout = 0;\n    int K = 0, stride = 1, pad = 0, dilation = 1, groups = 1;\n    if (!(std::cin >> H >> W >> Cin >> Cout\n                   >> K >> stride >> pad >> dilation >> groups)) return 0;\n\n    const int cinGroup = Cin / groups;\n    const int coutGroup = Cout / groups;\n\n    std::vector<long long> input(static_cast<std::size_t>(Cin) * H * W);\n    for (long long& value : input) std::cin >> value;\n\n    std::vector<long long> weights(\n        static_cast<std::size_t>(Cout) * cinGroup * K * K);\n    for (long long& value : weights) std::cin >> value;\n\n    std::vector<long long> bias(Cout);\n    for (long long& value : bias) std::cin >> value;\n\n    const int effective = dilation * (K - 1) + 1;\n    if (H + 2 * pad < effective || W + 2 * pad < effective) {\n        std::cout << \"out: 0 0\\n\";\n        return 0;\n    }\n    const int Hout = (H + 2 * pad - effective) / stride + 1;\n    const int Wout = (W + 2 * pad - effective) / stride + 1;\n\n    std::cout << \"out: \" << Hout << ' ' << Wout << '\\n';\n    for (int co = 0; co < Cout; ++co) {\n        const int group = co / coutGroup;\n        const int ciBase = group * cinGroup;\n        std::cout << 'c' << co << ':';\n        for (int oh = 0; oh < Hout; ++oh) {\n            for (int ow = 0; ow < Wout; ++ow) {\n                long long acc = bias[co];\n                for (int cil = 0; cil < cinGroup; ++cil) {\n                    const int ci = ciBase + cil;\n                    for (int kh = 0; kh < K; ++kh) {\n                        for (int kw = 0; kw < K; ++kw) {\n                            const int ih = oh * stride + kh * dilation - pad;\n                            const int iw = ow * stride + kw * dilation - pad;\n                            if (ih < 0 || ih >= H || iw < 0 || iw >= W) continue;\n                            const long long x =\n                                input[(static_cast<std::size_t>(ci) * H + ih) * W + iw];\n                            const long long w =\n                                weights[((static_cast<std::size_t>(co) * cinGroup + cil)\n                                         * K + kh) * K + kw];\n                            acc += x * w;\n                        }\n                    }\n                }\n                std::cout << ' ' << acc;\n            }\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}",
      hint:
        "先算有效核大小 dilation*(K-1)+1，再算 Hout/Wout。co 属于第 co/(Cout/groups) 组，该组输入通道从 group*(Cin/groups) 开始。ih 与 iw 分别用 oh*stride+kh*dilation-pad 和 ow*stride+kw*dilation-pad 计算，越界跳过而不是报错。",
      success:
        "你已经能在不复制输入的前提下处理分组、膨胀与边界。下一步不再写卷积，而是给这些候选内核设计一场可信的基准测试。",
      tests: [
        {
          name: "单通道 3×3 卷积",
          stdin: "3 3 1 1 3 1 0 1 1\n1 2 3 4 5 6 7 8 9\n1 2 3 4 5 6 7 8 9\n0\n",
          expected: "out: 1 1\nc0: 285\n",
        },
        {
          name: "stride 2 与 padding 1",
          stdin: "4 4 1 1 3 2 1 1 1\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16\n1 -1 0 2 0 -2 0 1 -1\n3\n",
          expected: "out: 2 2\nc0: -2 -2 -23 -3\n",
        },
        {
          name: "两组逐通道缩放",
          stdin: "2 2 2 2 1 1 0 1 2\n1 2 3 4 5 6 7 8\n2 -3\n1 10\n",
          expected: "out: 2 2\nc0: 3 5 7 9\nc1: -5 -8 -11 -14\n",
        },
        {
          name: "综合：双组四通道与 padding",
          stdin: "3 3 2 4 3 1 1 1 2\n1 2 3 4 5 6 7 8 9 9 8 7 6 5 4 3 2 1\n1 0 -1 2 0 -2 1 0 -1 0 1 0 0 2 0 0 1 0 -1 2 -1 0 0 0 1 -2 1 1 1 1 1 1 1 1 1 1\n1 -2 3 0\n",
          expected:
            "out: 3 3\nc0: -8 -5 10 -19 -7 21 -20 -5 22\nc1: 4 7 10 14 18 22 16 19 22\nc2: -4 3 0 9 3 9 10 3 6\nc3: 28 39 24 33 45 27 16 21 12\n",
        },
        {
          name: "综合：膨胀 2 与分组",
          stdin: "5 5 2 2 3 1 1 2 2\n-6 -5 -4 -3 -2 -1 0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 -2 -1 0 1 2 -1 0 1 2 -2 0 1 2 -2 -1 1 2 -2 -1 0 2 -2 -1 0 1\n1 0 -1 2 0 -2 1 0 -1 -1 1 0 0 2 0 -2 1 1\n1 -1\n",
          expected:
            "out: 3 3\nc0: -15 -11 11 -27 -15 21 -25 -11 21\nc1: 0 -3 -2 -2 1 1 3 -3 -1\n",
        },
      ],
    },
  },
  {
    id: "operator-bench",
    trackId: "inference",
    module: "张量与核心算子",
    title: "算子基准：正确性门槛与按层选型",
    subtitle: "先证明算得对，再证明算得快；最后才决定这一层用哪个内核。",
    difficulty: 3,
    minutes: 34,
    tags: ["benchmark", "kernel-selection", "winograd", "correctness"],
    objectives: [
      "设计带正确性门槛与噪声阈值的算子基准",
      "用整数运算表达加速比与选择规则，避免边界歧义",
      "解释按层选型为何优于全局开关",
    ],
    concepts: [
      {
        type: "p",
        text: "同一个卷积层，在不同形状与设备上最优的内核可能不同。全局打开或关闭 Winograd，等于假设所有层同质；实际模型中，3×3 stride 1 的大通道层可能受益，1×1、depthwise、stride 2 的层却完全不适用。按层选型的基本单位是 (形状, 布局, 设备, 精度)，每个组合独立测量、独立缓存。",
      },
      {
        type: "p",
        text: "基准的第一道门是正确性，而不是速度。一个算错的内核可以因为少算边界、跳过通道或提前退出而显得飞快；把它放进报告，比没有报告更危险。做法是先固定输入与参考实现，逐元素比较，设定绝对与相对容差；量化模型还要比较反量化后的结果与饱和行为。只有通过门槛的候选才进入计时。",
      },
      {
        type: "p",
        text: "计时本身也有方法论：先 warmup 排除缺页、频率爬升与缓存冷启动；再在同一输入上重复多轮，保留每次样本；报告中位数与 p95，而不是单次最好成绩。测量期间不要同时跑编译、日志或别的模型，记录设备、系统版本、编译选项与是否插电。端侧还要注意大小核迁移与热降频，同一线程的耗时方差可能远大于桌面。",
      },
      {
        type: "code",
        title: "一个最小的基准骨架",
        code: "#include <algorithm>\n#include <chrono>\n#include <vector>\n\ntemplate <typename Fn>\nlong long bench_median(Fn&& fn, int warmup, int rounds) {\n    static volatile long long sink = 0;\n    for (int i = 0; i < warmup; ++i) fn();\n    std::vector<long long> samples;\n    for (int r = 0; r < rounds; ++r) {\n        const auto start = std::chrono::steady_clock::now();\n        const long long checksum = fn();\n        const auto end = std::chrono::steady_clock::now();\n        samples.push_back(\n            std::chrono::duration_cast<std::chrono::nanoseconds>(end - start).count());\n        sink = checksum;  // 保留结果，避免死代码消除\n    }\n    std::sort(samples.begin(), samples.end());\n    return samples[samples.size() / 2];\n}",
      },
      {
        type: "p",
        text: "只比较纳秒数不够，还要说明测的是什么。固定形状时可以比每次调用的延迟；跨形状比较时要看每个输出像素或每个 MAC 的耗时，否则大层天然更慢。吞吐与延迟是两件事：增大 batch 提高吞吐，但单次请求的尾延迟可能变差。报告里必须写清单位、形状、batch、精度与是否包含布局转换。",
      },
      {
        type: "p",
        text: "工程上不会因为快 1% 就切换内核。测量噪声、频率漂移与代码布局都可能带来几个百分点的差异，通常要求至少 5% 到 10% 的稳定优势才值得引入新路径。判定要用同一套口径：加速比等于基线时间除以候选时间，收益百分比等于 (基线−候选)/基线。整数实现里用交叉相乘避免浮点边界，例如候选乘 100 不大于基线乘 90 才认为至少快 10%。",
      },
      {
        type: "p",
        text: "适用性是硬门槛，应该放在计时之前。Winograd 只适用于 stride 1 的 3×3；im2col 更适合大通道、规则形状；直接卷积适合 depthwise、膨胀与小通道。先判断候选能不能用，再看它测得快不快。顺序反过来，就会得到「一个不适用的内核快得惊人」这种没有意义的结论。",
      },
      {
        type: "table",
        headers: ["判定顺序", "问题", "不满足时"],
        rows: [
          ["1. 适用性", "K、stride、dilation、布局是否匹配", "直接跳过，不参与比较"],
          ["2. 正确性", "与参考实现的误差是否在容差内", "拒绝，记录原因"],
          ["3. 收益", "是否稳定超过噪声门槛", "保留基线"],
          ["4. 回退", "新内核在异常形状上是否安全", "默认走基线"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "快但错，等于没测",
        text: "最常见的基准事故是候选内核在边界 tile、奇数通道或尾部向量上少算了数据，速度因此虚高。另一个事故是编译器把没有副作用的循环删掉，或者输入一直落在 L1 里，测出的数字与真实模型无关。正确性对拍、真实形状输入、结果校验和与多轮采样，四件事缺一不可。",
      },
      {
        type: "p",
        text: "按层选型的收益要用 Amdahl 定律看。假设总时间里只有 40% 花在可加速的卷积层上，即使这些层快了一倍，端到端也只快 25%。如果十层里只有两层各快 30%，整体收益大约 6%，而不是 30%。报告要同时给单层加速比与整网收益，避免把局部数字当成产品结论。",
      },
      {
        type: "p",
        text: "选型结果要可复现、可回退。把 (设备, 形状, 精度, 内核版本) 作为键缓存决策，模型升级或驱动变化时失效重测；线上保留一个强制基线的开关，出现精度或崩溃问题时能立刻切回。autotune 不能只看一次测量，至少跨进程重跑，确认结论稳定；对没见过的形状，默认走基线而不是猜测。",
      },
      {
        type: "p",
        text: "一份可信的基准报告至少包含：基线名称、候选名称、输入形状与精度、样本数与中位数、p95、加速比、收益百分比、正确性结论与测试环境。原始样本要保留，方便别人换一种统计口径复核。只给一个「快了 2 倍」的结论，无法判断它是算法收益、测量偏差，还是算错了。",
      },
    ],
    deepDive: [
      { type: "h", text: "加速比、收益百分比与门槛" },
      {
        type: "p",
        text: "加速比是基线时间除以候选时间，收益百分比是节省的时间占基线的比例。候选 680 微秒、基线 1000 微秒，加速比约 1.47 倍，收益 32%，两个数字说的不是一回事。门槛应该加在收益上：至少快 10% 才切换，等价于候选乘 100 不大于基线乘 90。门槛太低会把噪声当优化，太高会错过真实收益；端侧通常取 5% 到 10%，并对 p95 单独检查。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把选择规则写成纯函数",
        text: "计时依赖环境，选择规则不应该依赖环境。把「形状 + 测量值 + 正确性标志」作为输入，输出「选哪个 + 原因 + 收益」，这个函数可以脱离时钟做单元测试，覆盖恰好 10%、候选更快但算错、形状不适用、候选更慢这些边界。真实基准只负责生产测量值，规则本身必须确定、可复现。",
      },
    ],
    quiz: [
      {
        q: "候选内核比基线快 4%，但测量噪声约为 6%，合理的决策是？",
        options: [
          "立即切换，快一点也是快",
          "保留基线，差异未超过噪声门槛",
          "把候选的测量值乘以 2",
          "删除基线实现",
        ],
        answer: 1,
        explanation:
          "4% 的差异小于噪声与常用工程门槛，无法确认是真实收益；应保留基线，继续积累样本或换更稳定的测量条件。",
      },
      {
        q: "为什么适用性判断要放在计时之前？",
        options: [
          "不适用内核的测量结果没有比较意义",
          "适用性判断能提高 CPU 频率",
          "计时会改变卷积核大小",
          "所有内核对任意形状都适用",
        ],
        answer: 0,
        explanation:
          "形状不匹配的内核即使测得很快，也不能用于这一层；先排除不适用候选，才能让比较集中在真正可部署的路径上。",
      },
    ],
    interview: [
      {
        q: "你会怎样设计一个可信的卷积内核 A/B 基准？",
        a: "先固定输入形状、布局、精度与随机种子，用直接卷积做参考并设定容差；确认两个内核输出一致后，再 warmup、重复多轮、交错运行 A 与 B，保留样本并报告中位数与 p95；同时记录设备、系统版本、编译选项与频率状态。最后用整数门槛判断收益，避免把几个百分点的噪声当成优化结果。",
      },
      {
        q: "按层选型明明能让单层快很多，为什么整网收益可能很小？",
        a: "因为可加速的层只占总时间的一部分。若这些层只占 40%，即使快一倍，端到端上限也只有 25%；层数多但每层收益小，叠加后更有限。此外布局转换、内核启动、内存分配与无法加速的算子会稀释收益。报告要同时给单层与整网数字，并用 Amdahl 定律解释差距。",
      },
    ],
    exercise: {
      title: "按层选择卷积内核",
      brief:
        "给定若干卷积层的形状、直接卷积与 Winograd 的实测纳秒数，以及 Winograd 的正确性标志，按适用性、正确性与 10% 门槛逐层选择内核，并汇总整体收益。",
      requirements: [
        "读取层数 L，随后每行 H W Cin Cout K stride direct_ns winograd_ns winograd_ok",
        "适用性：K 等于 3 且 stride 等于 1",
        "判定优先级：不适用、算错、增益不足；只有适用且正确且 winograd_ns×100 不大于 direct_ns×90 才选 Winograd",
        "选 Winograd 时输出 L<i>: winograd gain=<g>%，g 为 (direct−winograd)×100/direct 的整数向下取整",
        "否则输出 L<i>: direct gain=0% reason=<inapplicable|incorrect|slow>",
        "最后输出 baseline_ns、selected_ns、total_gain、winograd、direct 五行汇总",
      ],
      starter: "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Layer {\n    long long h = 0, w = 0, cin = 0, cout = 0;\n    long long k = 0, stride = 1;\n    long long directNs = 0, winogradNs = 0;\n    int winogradOk = 1;\n};\n\nint main() {\n    int count = 0;\n    if (!(std::cin >> count)) return 0;\n\n    std::vector<Layer> layers(count);\n    for (Layer& layer : layers) {\n        std::cin >> layer.h >> layer.w >> layer.cin >> layer.cout\n                 >> layer.k >> layer.stride\n                 >> layer.directNs >> layer.winogradNs >> layer.winogradOk;\n    }\n\n    long long baseline = 0;\n    long long selected = 0;\n    int winogradCount = 0;\n    int directCount = 0;\n\n    (void)baseline;\n    (void)selected;\n    (void)winogradCount;\n    (void)directCount;\n\n    // TODO: 逐层判断适用性、正确性与 10% 门槛\n    // TODO: 输出每层决策，并累计 baseline 与 selected\n    // TODO: 输出五行汇总\n\n    return 0;\n}",
      solution: "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Layer {\n    long long h = 0, w = 0, cin = 0, cout = 0;\n    long long k = 0, stride = 1;\n    long long directNs = 0, winogradNs = 0;\n    int winogradOk = 1;\n};\n\nint main() {\n    int count = 0;\n    if (!(std::cin >> count)) return 0;\n\n    std::vector<Layer> layers(count);\n    for (Layer& layer : layers) {\n        std::cin >> layer.h >> layer.w >> layer.cin >> layer.cout\n                 >> layer.k >> layer.stride\n                 >> layer.directNs >> layer.winogradNs >> layer.winogradOk;\n    }\n\n    long long baseline = 0;\n    long long selected = 0;\n    int winogradCount = 0;\n    int directCount = 0;\n\n    for (int i = 0; i < count; ++i) {\n        const Layer& layer = layers[i];\n        baseline += layer.directNs;\n\n        std::string reason;\n        if (layer.k != 3 || layer.stride != 1) {\n            reason = \"inapplicable\";\n        } else if (layer.winogradOk == 0) {\n            reason = \"incorrect\";\n        } else if (layer.winogradNs * 100 > layer.directNs * 90) {\n            reason = \"slow\";\n        }\n\n        if (reason.empty()) {\n            const long long gain =\n                (layer.directNs - layer.winogradNs) * 100 / layer.directNs;\n            std::cout << \"L\" << i << \": winograd gain=\" << gain << \"%\\n\";\n            selected += layer.winogradNs;\n            ++winogradCount;\n        } else {\n            std::cout << \"L\" << i << \": direct gain=0% reason=\"\n                      << reason << '\\n';\n            selected += layer.directNs;\n            ++directCount;\n        }\n    }\n\n    const long long totalGain =\n        baseline == 0 ? 0 : (baseline - selected) * 100 / baseline;\n    std::cout << \"baseline_ns: \" << baseline << '\\n';\n    std::cout << \"selected_ns: \" << selected << '\\n';\n    std::cout << \"total_gain: \" << totalGain << \"%\\n\";\n    std::cout << \"winograd: \" << winogradCount << '\\n';\n    std::cout << \"direct: \" << directCount << '\\n';\n    return 0;\n}",
      hint:
        "先判 K==3 且 stride==1，再判 winograd_ok，最后用交叉相乘比较 100 与 90 的门槛。收益用整数除法向下取整，汇总时把每层选中的时间相加，再算整体收益。不要用浮点，否则门槛附近会出现 9.999% 与 10.001% 的歧义。",
      success:
        "你已经能把「算得对」与「算得快」拆成两道独立的门，并给出可复现的按层决策。把三节连起来：用变换减少乘法，用直接法守住正确性，用基准决定这一层到底该用谁。",
      tests: [
        {
          name: "单层 Winograd 明显更快",
          stdin: "1\n8 8 32 32 3 1 1000 680 1\n",
          expected:
            "L0: winograd gain=32%\nbaseline_ns: 1000\nselected_ns: 680\ntotal_gain: 32%\nwinograd: 1\ndirect: 0\n",
        },
        {
          name: "增益不足一成",
          stdin: "1\n8 8 16 16 3 1 1000 950 1\n",
          expected:
            "L0: direct gain=0% reason=slow\nbaseline_ns: 1000\nselected_ns: 1000\ntotal_gain: 0%\nwinograd: 0\ndirect: 1\n",
        },
        {
          name: "非 3×3 核不适用",
          stdin: "1\n8 8 16 16 1 1 500 100 1\n",
          expected:
            "L0: direct gain=0% reason=inapplicable\nbaseline_ns: 500\nselected_ns: 500\ntotal_gain: 0%\nwinograd: 0\ndirect: 1\n",
        },
        {
          name: "综合：四种判定路径",
          stdin:
            "4\n8 8 32 32 3 1 1000 700 1\n8 8 32 32 3 2 800 400 1\n8 8 16 16 3 1 600 550 0\n8 8 64 64 3 1 400 300 1\n",
          expected:
            "L0: winograd gain=30%\nL1: direct gain=0% reason=inapplicable\nL2: direct gain=0% reason=incorrect\nL3: winograd gain=25%\nbaseline_ns: 2800\nselected_ns: 2400\ntotal_gain: 14%\nwinograd: 2\ndirect: 2\n",
        },
        {
          name: "综合：门槛边界与不规则形状",
          stdin:
            "4\n16 16 32 32 3 1 2000 1800 1\n16 16 32 32 3 1 2000 1801 1\n5 5 64 64 3 1 900 500 1\n8 8 32 32 5 1 1200 200 1\n",
          expected:
            "L0: winograd gain=10%\nL1: direct gain=0% reason=slow\nL2: winograd gain=44%\nL3: direct gain=0% reason=inapplicable\nbaseline_ns: 6100\nselected_ns: 5500\ntotal_gain: 9%\nwinograd: 2\ndirect: 2\n",
        },
      ],
    },
  },
];
