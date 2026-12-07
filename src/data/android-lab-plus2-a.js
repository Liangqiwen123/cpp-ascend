// Native Lab · Android 性能基础扩展（分块 / 预取 / 伪共享）。
// 与 performance.js 共用同一套 schema：concepts 只使用 p / h / code / table / callout / list / pipeline。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖外部库、文件系统与 Android 运行时。

export const ANDROID_LAB_PLUS2_A_LESSONS = [
  {
    id: "cache-blocking",
    trackId: "android",
    chapter: "扩展 07 / 缓存分块",
    title: "分块与循环顺序：让乘法留在缓存里",
    subtitle: "算得再快，也快不过一次主存访问。",
    difficulty: 3,
    minutes: 26,
    tags: ["cache-blocking", "loop-tiling", "matmul", "locality"],
    objectives: [
      "说明分块为什么能把矩阵乘法的工作集压进 L1 或 L2",
      "用三层分块下标写出正确且顺序访问的内层循环",
      "按块大小估算主存流量，并解释收益为什么是一条 U 形曲线",
    ],
    concepts: [
      {
        type: "p",
        text: "矩阵乘法是最容易被低估的访存密集算子：n 为 1024 时三个矩阵各占 4 MB，远超移动端 512 KB 到 2 MB 的 L2。朴素写法里每次取 B 的一列，地址间隔 4 KB，等于每算一个元素就可能 miss 一次；这时 CPU 大部分时间在等内存，而不是在乘加。",
      },
      {
        type: "code",
        title: "朴素但已经顺序的内层循环",
        code: "for (int i = 0; i < n; ++i)\n" +
          "    for (int k = 0; k < n; ++k) {\n" +
          "        const long long a_ik = a[i * n + k];\n" +
          "        for (int j = 0; j < n; ++j)\n" +
          "            c[i * n + j] += a_ik * b[k * n + j];\n" +
          "    }",
      },
      {
        type: "p",
        text: "这个 i-k-j 版本的内层已经在连续扫描 B 与 C 的行片段，但它每算一行 C，就要把整个 B 读一遍。n 为 1024 时 B 被读 1024 次，总流量约 4 GB；分块把复用从「跨行」变成「跨块」，B 只需读 n / block 次，block 取 64 时降到约 64 MB。",
      },
      {
        type: "h",
        text: "分块：把工作集压进缓存",
      },
      {
        type: "p",
        text: "分块（blocking，也叫 tiling）把 i、k、j 三个维度各切成大小为 block 的区间，每个 (ii, kk, jj) 三元组只处理三个子块。三个子块共 3 × block² × 4 字节：block 取 32 时约 12 KB，能完整放进 32 KB 的 L1；子块内的乘加只在这 12 KB 上反复进行，主存流量随 block 增大而下降。",
      },
      {
        type: "code",
        title: "三层分块骨架",
        code: "for (int ii = 0; ii < n; ii += block) {\n" +
          "    const int i_end = std::min(n, ii + block);\n" +
          "    for (int kk = 0; kk < n; kk += block) {\n" +
          "        const int k_end = std::min(n, kk + block);\n" +
          "        for (int jj = 0; jj < n; jj += block) {\n" +
          "            const int j_end = std::min(n, jj + block);\n" +
          "            for (int i = ii; i < i_end; ++i)\n" +
          "                for (int k = kk; k < k_end; ++k) {\n" +
          "                    const long long a_ik = a[i * n + k];\n" +
          "                    for (int j = jj; j < j_end; ++j)\n" +
          "                        c[i * n + j] += a_ik * b[k * n + j];\n" +
          "                }\n" +
          "        }\n" +
          "    }\n" +
          "}",
      },
      {
        type: "p",
        text: "为什么内层是 j：B 与 C 的行片段连续，一次取回的缓存行能服务 16 个 int32；A 的标量 a[i * n + k] 在 j 循环外只读一次，留在寄存器里复用。三个维度可以换顺序，但「最内层连续、标量在外层」这条不能丢。",
      },
      {
        type: "table",
        headers: ["块大小 block", "三个子块合计", "典型结果"],
        rows: [
          ["8", "约 0.75 KB", "循环与边界判断开销占比偏高"],
          ["16", "约 3 KB", "能进 L1，但复用次数偏少"],
          [
            "32",
            "约 12 KB",
            "常见起点，多数移动端 L1 装得下",
          ],
          [
            "64",
            "约 48 KB",
            "接近或超出 32 KB L1，可能开始退化",
          ],
          ["128", "约 192 KB", "只剩 L2 命中，通常不划算"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "分块不是越大越好",
        text: "块越大单次复用越多，但工作集一旦超过目标缓存，命中率会突然掉下来。移动端 L1 常见 32 KB、L2 在 512 KB 到 2 MB 之间，block 通常从 32 起步，再按实测曲线调整。",
      },
      {
        type: "p",
        text: "尾块处理：n 不被 block 整除时，用 std::min(n, ii + block) 截断比补零填充更省内存，代价是最后几个块的循环边界不规则，编译器较难向量化。成熟实现如 OpenBLAS 会先把矩阵 pack 成对齐的连续面板，让尾块也走同一条内核。",
      },
      {
        type: "p",
        text: "分块的代价也要算：热循环里多了下标乘法，编译器难以跨块分配寄存器，n 很小时甚至比朴素版慢。它的收益只在工作集明显超过缓存时出现，n 小于 100 的矩阵基本测不出差别。",
      },
      {
        type: "p",
        text: "现代 GEMM 在缓存分块之外还有一层寄存器分块：一次算 4 × 8 个 C 元素，把 4 个 A 标量与 8 个 B 标量装进向量寄存器，让乘加单元成为瓶颈而不是访存。NEON 上的 vfmaq 就是为这一层准备的。",
      },
      {
        type: "p",
        text: "端侧注意：多线程时每个核有自己的 L1 与 L2，块大小要按单核缓存算，不是按总缓存算；不同核负责的块还应尽量落在不同缓存行，否则优化完访存又引入了伪共享。大小核架构上缓存容量不同，激进参数可能只对大核有利。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 U 形曲线找块大小",
        text: "把 block 从 8 扫到 128，同时记录 L1-dcache-load-misses 与耗时，通常会看到一条先降后升的曲线。取最低点附近的 2 的幂，再用朴素实现逐元素比对结果。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：分块和 SIMD 哪个更重要",
      },
      {
        type: "p",
        text: "在访存受限的矩阵乘法上，分块决定你能不能接近峰值，SIMD 决定峰值本身有多高。两者不是替代关系：没有分块，向量寄存器再宽也在等内存；只有分块没有向量化，乘加单元又只跑出四分之一的吞吐。工程顺序是先解决数据复用，再让编译器或 intrinsics 填充指令级并行。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先算流量，再改代码",
        text: "把 n、block 与元素大小代进 3 × block² × 4 和 n / block 两个式子，先估出理论主存流量，再判断值不值得动手。算不出来的时候，优化多半是在碰运气。",
      },
    ],
    exercise: {
      title: "分块矩阵乘法与行和",
      brief: "读取阶数 n 与分块大小 block，再读两个 n × n 整数矩阵 A、B，用分块顺序计算 C = A × B，输出 C 每行元素之和与总和。",
      requirements: [
        "从标准输入读取 n 与 block，然后依次读取 A 的 n × n 个元素和 B 的 n × n 个元素",
        "按 block 步进三层循环 ii、kk、jj，块内顺序为 i、k、j",
        "最内层连续累加 c[i * n + j] += a[i * n + k] * b[k * n + j]",
        "累加与输出使用 long long；block 小于等于 0 时按 n 处理，尾块用 std::min 截断",
        "每行输出 row i: 行和，最后输出 total: 所有元素之和",
      ],
      starter: "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <vector>\n" +
        "\n" +
        "std::vector<long long> blocked_row_sums(const std::vector<int>& a,\n" +
        "                                        const std::vector<int>& b,\n" +
        "                                        int n, int block) {\n" +
        "    std::vector<long long> c(static_cast<std::size_t>(n) * n, 0);\n" +
        "    (void)a;\n" +
        "    (void)b;\n" +
        "    (void)block;\n" +
        "\n" +
        "    // TODO: 用 ii、kk、jj 三层分块遍历，块内按 i、k、j 累加 c[i * n + j]\n" +
        "    for (int i = 0; i < n; ++i) {\n" +
        "        for (int k = 0; k < n; ++k) {\n" +
        "            const long long a_ik = a[static_cast<std::size_t>(i) * n + k];\n" +
        "            for (int j = 0; j < n; ++j) {\n" +
        "                c[static_cast<std::size_t>(i) * n + j] +=\n" +
        "                    a_ik * b[static_cast<std::size_t>(k) * n + j];\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::vector<long long> sums(static_cast<std::size_t>(n), 0);\n" +
        "    return sums;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int n = 0, block = 0;\n" +
        "    if (!(std::cin >> n >> block)) return 0;\n" +
        "    std::vector<int> a(static_cast<std::size_t>(n) * n);\n" +
        "    std::vector<int> b(static_cast<std::size_t>(n) * n);\n" +
        "    for (int& value : a) std::cin >> value;\n" +
        "    for (int& value : b) std::cin >> value;\n" +
        "\n" +
        "    const std::vector<long long> sums = blocked_row_sums(a, b, n, block);\n" +
        "    long long total = 0;\n" +
        "    for (int i = 0; i < n; ++i) {\n" +
        "        std::cout << \"row \" << i << \": \" << sums[i] << '\\n';\n" +
        "        total += sums[i];\n" +
        "    }\n" +
        "    std::cout << \"total: \" << total << '\\n';\n" +
        "    return 0;\n" +
        "}",
      solution: "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <vector>\n" +
        "\n" +
        "std::vector<long long> blocked_row_sums(const std::vector<int>& a,\n" +
        "                                        const std::vector<int>& b,\n" +
        "                                        int n, int block) {\n" +
        "    std::vector<long long> c(static_cast<std::size_t>(n) * n, 0);\n" +
        "    if (block <= 0) block = n;\n" +
        "\n" +
        "    for (int ii = 0; ii < n; ii += block) {\n" +
        "        const int i_end = std::min(n, ii + block);\n" +
        "        for (int kk = 0; kk < n; kk += block) {\n" +
        "            const int k_end = std::min(n, kk + block);\n" +
        "            for (int jj = 0; jj < n; jj += block) {\n" +
        "                const int j_end = std::min(n, jj + block);\n" +
        "                for (int i = ii; i < i_end; ++i) {\n" +
        "                    for (int k = kk; k < k_end; ++k) {\n" +
        "                        const long long a_ik = a[static_cast<std::size_t>(i) * n + k];\n" +
        "                        if (a_ik == 0) continue;\n" +
        "                        for (int j = jj; j < j_end; ++j) {\n" +
        "                            c[static_cast<std::size_t>(i) * n + j] +=\n" +
        "                                a_ik * b[static_cast<std::size_t>(k) * n + j];\n" +
        "                        }\n" +
        "                    }\n" +
        "                }\n" +
        "            }\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::vector<long long> sums(static_cast<std::size_t>(n), 0);\n" +
        "    for (int i = 0; i < n; ++i) {\n" +
        "        for (int j = 0; j < n; ++j) {\n" +
        "            sums[static_cast<std::size_t>(i)] += c[static_cast<std::size_t>(i) * n + j];\n" +
        "        }\n" +
        "    }\n" +
        "    return sums;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int n = 0, block = 0;\n" +
        "    if (!(std::cin >> n >> block)) return 0;\n" +
        "    std::vector<int> a(static_cast<std::size_t>(n) * n);\n" +
        "    std::vector<int> b(static_cast<std::size_t>(n) * n);\n" +
        "    for (int& value : a) std::cin >> value;\n" +
        "    for (int& value : b) std::cin >> value;\n" +
        "\n" +
        "    const std::vector<long long> sums = blocked_row_sums(a, b, n, block);\n" +
        "    long long total = 0;\n" +
        "    for (int i = 0; i < n; ++i) {\n" +
        "        std::cout << \"row \" << i << \": \" << sums[i] << '\\n';\n" +
        "        total += sums[i];\n" +
        "    }\n" +
        "    std::cout << \"total: \" << total << '\\n';\n" +
        "    return 0;\n" +
        "}",
      hint: "外层三个循环按 block 步进，内层用 std::min(n, xx + block) 求块边界；最内层只做 c[i * n + j] += a_ik * b[k * n + j]，让 B 与 C 都保持连续访问。",
      success: "你已经能按缓存容量选择遍历顺序。下一节把等待提前：用软件预取把内存延迟藏进计算里。",
      tests: [
        {
          name: "2×2 基础分块",
          stdin: "2 1 1 2 3 4 5 6 7 8\n",
          expected: "row 0: 41\nrow 1: 93\ntotal: 134\n",
        },
        {
          name: "3×3 单位矩阵",
          stdin: "3 2 1 0 0 0 1 0 0 0 1 1 2 3 4 5 6 7 8 9\n",
          expected: "row 0: 6\nrow 1: 15\nrow 2: 24\ntotal: 45\n",
        },
        {
          name: "含负数与零",
          stdin: "3 2 1 -2 0 0 3 4 -1 0 2 2 0 1 -1 4 0 0 1 3\n",
          expected: "row 0: -3\nrow 1: 25\nrow 2: 5\ntotal: 27\n",
        },
        {
          name: "综合：块大小不整除阶数",
          stdin: "5 3 -3 -1 1 3 -2 0 2 -3 -1 1 3 -2 0 2 -3 -1 1 3 -2 0 2 -3 -1 1 3 -3 0 3 -1 2 -1 2 -2 1 -3 1 -3 0 3 -1 3 -1 2 -2 1 -2 1 -3 0 3\n",
          expected: "row 0: 11\nrow 1: -10\nrow 2: 18\nrow 3: -10\nrow 4: 11\ntotal: 20\n",
        },
        {
          name: "综合：块大小为零与负值矩阵",
          stdin: "4 0 0 -2 -4 -6 2 0 -2 -4 4 2 0 -2 6 4 2 0 -3 -1 1 -3 -2 0 2 -2 -1 1 -3 -1 0 2 -2 0\n",
          expected: "row 0: 20\nrow 1: -4\nrow 2: -28\nrow 3: -52\ntotal: -64\n",
        },
      ],
    },
    quiz: [
      {
        q: "分块矩阵乘法的主要收益来自哪里？",
        options: [
          "减少了乘法次数",
          "让子块工作集留在缓存里，降低主存流量",
          "让编译器自动向量化",
          "去掉了边界检查",
        ],
        answer: 1,
        explanation: "乘加次数不变，变的是每个元素从哪一级存储取。分块把三个子块压进 L1，B 与 A 的重复读取由主存转移到缓存。",
      },
      {
        q: "块大小从 32 加到 128 后性能明显下降，最可能的原因是？",
        options: [
          "循环变量溢出",
          "三个子块合计约 192 KB，超出 L1 后命中率下降",
          "整数乘法变成了浮点",
          "编译器不再展开循环",
        ],
        answer: 1,
        explanation: "128² × 4 × 3 约等于 192 KB，已经超过常见 32 KB 的 L1，块内复用无法兑现，只剩 L2 延迟。",
      },
    ],
    interview: [
      {
        q: "如果让你在移动端实现 1024 × 1024 的 GEMM，你会怎么选块大小？",
        a: "先按单核 L1 容量反推：三个子块要装得下，block 取 32 左右，工作集约 12 KB。然后扫描 16 到 64 的候选值，观察 L1 miss 与耗时曲线确定最终值；同时给每个线程分配独立的块，避免不同核写同一缓存行。最后才考虑寄存器分块与 NEON，因为数据复用没解决时换指令收益很小。",
      },
      {
        q: "分块实现的结果和朴素实现不一致，你会先查什么？",
        a: "先查尾块边界：i_end、k_end、j_end 是否都用 std::min 截断，外层步进是否可能跳过元素。再查累加类型是否溢出，int 在 1024 阶时很容易超出范围。最后用 n 很小的用例逐元素比对，并单独构造 n 不被 block 整除的输入。",
      },
    ],
  },
  {
    id: "prefetch",
    trackId: "android",
    chapter: "扩展 08 / 软件预取",
    title: "软件预取与预取距离",
    subtitle: "在 CPU 需要之前，把下一行搬到手边。",
    difficulty: 2,
    minutes: 22,
    tags: ["prefetch", "latency", "lru", "hit-rate"],
    objectives: [
      "说清硬件预取与软件预取各自能覆盖的访问模式",
      "用预取距离与缓存容量估算命中率的变化",
      "判断预取在什么情况下反而会拖慢程序",
    ],
    concepts: [
      {
        type: "p",
        text: "预取的本质是提前发起访存，把 miss 的等待时间藏进别的计算里。L1 命中约 4 个周期，L2 十几周期，L3 四五十周期，到了 DRAM 就是两三百周期；如果每次都等到用时才发起加载，流水线只能干等。",
      },
      {
        type: "p",
        text: "硬件预取器会识别连续地址流与固定步长流，自动提前取若干行，对顺序扫描非常有效。但遇到指针追逐（链表、树）、跨页跳转，或在同一个循环里交替访问几条远距离的流时，它的识别能力会明显下降，这时才轮到软件预取。",
      },
      {
        type: "code",
        title: "软件预取的写法",
        code: "// 地址、读写意图（0 读 / 1 写）、时间局部性（0..3）\n" +
          "__builtin_prefetch(&data[i + 16], 0, 1);\n" +
          "\n" +
          "// C++20 标准没有预取接口；arm64 上编译器通常把它翻译成 PRFM\n" +
          "// prfm pldl1keep, [x0]\n" +
          "#if defined(__aarch64__)\n" +
          "__builtin_prefetch(ptr, 0, 3);   // locality 取 3，提示尽快放进 L1\n" +
          "#endif",
      },
      {
        type: "h",
        text: "预取距离：太近等于没预取",
      },
      {
        type: "p",
        text: "距离 d 的含义是：处理第 i 个元素时，提前把第 i + d 个元素所在的行取进来。d 太小，数据到达时循环已经在等；d 太大，预取的行可能在用到之前就被挤出缓存，还白占带宽。经验值是让 d 乘以单次迭代耗时约等于一次内存延迟，顺序扫描常落在 8 到 16 行。",
      },
      {
        type: "code",
        title: "带预取距离的循环",
        code: "const int distance = 8;\n" +
          "for (int i = 0; i < n; ++i) {\n" +
          "    const int ahead = i + distance;\n" +
          "    if (ahead < n) __builtin_prefetch(&data[ahead], 0, 1);\n" +
          "    sum += data[i] * weight[i];\n" +
          "}",
      },
      {
        type: "table",
        headers: ["预取距离", "典型表现"],
        rows: [
          ["0，不预取", "每次用到时才发起，延迟完全暴露"],
          [
            "4 到 8",
            "常见起点，适合循环体有一定计算量的场景",
          ],
          [
            "16 到 32",
            "适合内存延迟高、单次迭代很快的扫描",
          ],
          [
            "远大于缓存可容纳的行数",
            "预取行在被用到前已被淘汰，纯浪费带宽",
          ],
        ],
      },
      {
        type: "p",
        text: "预取到哪一级也有讲究：locality 参数为 3 表示数据马上要用、放进 L1，为 0 表示只用一次、尽量别污染缓存。把冷数据提前塞进 L1 会挤掉真正的工作集，反而更慢；纯流式数据更适合预取到 L2，让它在需要时再上升一级。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "越界预取不是免费的",
        text: "预取一个未映射地址通常不会崩溃，但会白占一个 miss 槽位与内存带宽；跨进未分配的页还可能触发页表遍历。ahead < n 的判断必须写，不能指望「反正预取不报错」。",
      },
      {
        type: "p",
        text: "预取与 TLB 经常一起出现：顺序扫描每 4 KB 换一页，每次换页都可能多一次页表查找。2 MB 大页能把页表项数量降两个数量级，Android 的大块 native 缓冲常按大页对齐分配，预取配合大页才有完整收益。",
      },
      {
        type: "p",
        text: "端侧还要算功耗：多取的数据会占用 DRAM 带宽并延长内存控制器忙碌时间，移动端的热与电量预算很紧。评价标准是每焦耳完成的工作量，而不是单纯的墙钟时间；后台任务里过度预取，用户能直接感知到发热。",
      },
      {
        type: "p",
        text: "本节的练习把预取抽象成缓存行级别的 LRU 模拟：每次访问前先按距离插入目标行，再访问当前行，统计命中与 miss。它替代不了真机测量，但能把距离、容量、步长三者的关系量化出来。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用计数器判断预取是否有效",
        text: "预取生效时 cache-misses 下降、instructions 上升；如果 cycles 没降，说明瓶颈不在数据延迟，而在带宽、分支或计算本身。先看 cycles，再看 miss。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：预取能不能替代分块",
      },
      {
        type: "p",
        text: "不能。预取只是把一次 miss 的等待提前，重复读取的总量没有变；分块减少的是读取次数。对矩阵乘法这类有大量复用的计算，分块带来的收益是数量级的，预取只能在分块之后再做一层微调。反过来，对链表遍历这种无法重排的结构，预取和编译器优化都很难救，只能改数据结构。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把距离写成可配置参数",
        text: "把预取距离做成常量或配置项，在目标机型上扫一遍 4、8、16、32，对比 cycles 与 cache-misses 再定值。写死一个数字然后假设它在所有设备上都最优，是这类优化最常见的漏洞。",
      },
    ],
    exercise: {
      title: "预取距离与命中率模拟",
      brief: "模拟按步长访问 int32 数组的过程：缓存以 64 字节行为单位、容量为 capacity 行、按 LRU 淘汰；每次访问前先按 distance 预取后面的行，统计访问次数、命中次数与命中率。",
      requirements: [
        "读取 n、stride、distance、capacity 四个整数",
        "元素按 int32 计，缓存行 64 字节，因此每行 16 个元素，行号为下标除以 16",
        "访问下标从 0 开始、每次增加 stride，直到不小于 n；stride 小于等于 0 时访问次数为 0",
        "每次访问前，若 distance 大于 0 且 下标 + distance * stride 仍小于 n，先预取该行；预取不计命中",
        "缓存按 LRU 淘汰，容量为 capacity 行；capacity 小于等于 0 时任何访问都 miss",
        "输出 accesses、hits、misses 三行整数，再输出保留两位小数的 hit_rate 百分比",
      ],
      starter: "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <deque>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "\n" +
        "constexpr int kLineBytes = 64;\n" +
        "\n" +
        "struct PrefetchStats {\n" +
        "    long long accesses = 0;\n" +
        "    long long hits = 0;\n" +
        "    long long misses = 0;\n" +
        "};\n" +
        "\n" +
        "// TODO: 补一个按行号维护 LRU 顺序的缓存，容量为 capacity 行\n" +
        "class LineCache {\n" +
        "public:\n" +
        "    explicit LineCache(int capacity) : capacity_(capacity) {}\n" +
        "\n" +
        "    bool touch(int line) {\n" +
        "        (void)line;\n" +
        "        (void)capacity_;\n" +
        "        return false;\n" +
        "    }\n" +
        "\n" +
        "    void prefetch(int line) {\n" +
        "        (void)line;\n" +
        "        (void)capacity_;\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    std::deque<int> order_;\n" +
        "    int capacity_ = 0;\n" +
        "};\n" +
        "\n" +
        "PrefetchStats simulate(int n, int stride, int distance, int capacity) {\n" +
        "    PrefetchStats stats;\n" +
        "    (void)distance;\n" +
        "\n" +
        "    // TODO: 按下标 0、stride、2 * stride 遍历，访问前先按距离预取\n" +
        "    const int ints_per_line = static_cast<int>(kLineBytes / sizeof(int));\n" +
        "    for (int i = 0; i < n; i += stride) {\n" +
        "        stats.accesses += 1;\n" +
        "        stats.misses += 1;\n" +
        "        const int line = i / ints_per_line;\n" +
        "        (void)line;\n" +
        "    }\n" +
        "    (void)capacity;\n" +
        "    return stats;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int n = 0, stride = 0, distance = 0, capacity = 0;\n" +
        "    if (!(std::cin >> n >> stride >> distance >> capacity)) return 0;\n" +
        "\n" +
        "    const PrefetchStats stats = simulate(n, stride, distance, capacity);\n" +
        "    const double rate =\n" +
        "        stats.accesses == 0\n" +
        "            ? 0.0\n" +
        "            : static_cast<double>(stats.hits) / static_cast<double>(stats.accesses) * 100.0;\n" +
        "\n" +
        "    std::cout << \"accesses: \" << stats.accesses << '\\n';\n" +
        "    std::cout << \"hits: \" << stats.hits << '\\n';\n" +
        "    std::cout << \"misses: \" << stats.misses << '\\n';\n" +
        "    std::cout << std::fixed << std::setprecision(2);\n" +
        "    std::cout << \"hit_rate: \" << rate << \"%\\n\";\n" +
        "    return 0;\n" +
        "}",
      solution: "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <deque>\n" +
        "#include <iomanip>\n" +
        "#include <iostream>\n" +
        "\n" +
        "constexpr int kLineBytes = 64;\n" +
        "\n" +
        "struct PrefetchStats {\n" +
        "    long long accesses = 0;\n" +
        "    long long hits = 0;\n" +
        "    long long misses = 0;\n" +
        "};\n" +
        "\n" +
        "// 极简 LRU 行缓存：容量以缓存行为单位，预取与访问都会插入行。\n" +
        "class LineCache {\n" +
        "public:\n" +
        "    explicit LineCache(int capacity) : capacity_(capacity) {}\n" +
        "\n" +
        "    // 访问一行：命中返回 true，并把该行移到最近使用端。\n" +
        "    bool touch(int line) {\n" +
        "        const auto it = std::find(order_.begin(), order_.end(), line);\n" +
        "        if (it == order_.end()) {\n" +
        "            insert(line);\n" +
        "            return false;\n" +
        "        }\n" +
        "        order_.erase(it);\n" +
        "        order_.push_back(line);\n" +
        "        return true;\n" +
        "    }\n" +
        "\n" +
        "    // 预取一行：已存在时保持不变，不计命中。\n" +
        "    void prefetch(int line) {\n" +
        "        if (!contains(line)) insert(line);\n" +
        "    }\n" +
        "\n" +
        "private:\n" +
        "    bool contains(int line) const {\n" +
        "        return std::find(order_.begin(), order_.end(), line) != order_.end();\n" +
        "    }\n" +
        "\n" +
        "    void insert(int line) {\n" +
        "        if (capacity_ <= 0) return;\n" +
        "        if (static_cast<int>(order_.size()) >= capacity_) order_.pop_front();\n" +
        "        order_.push_back(line);\n" +
        "    }\n" +
        "\n" +
        "    std::deque<int> order_;\n" +
        "    int capacity_ = 0;\n" +
        "};\n" +
        "\n" +
        "PrefetchStats simulate(int n, int stride, int distance, int capacity) {\n" +
        "    PrefetchStats stats;\n" +
        "    if (n <= 0 || stride <= 0) return stats;\n" +
        "\n" +
        "    const int ints_per_line = static_cast<int>(kLineBytes / sizeof(int));\n" +
        "    LineCache cache(capacity);\n" +
        "\n" +
        "    for (int i = 0; i < n; i += stride) {\n" +
        "        stats.accesses += 1;\n" +
        "\n" +
        "        if (distance > 0) {\n" +
        "            const long long ahead =\n" +
        "                static_cast<long long>(i) + static_cast<long long>(distance) * stride;\n" +
        "            if (ahead < n) {\n" +
        "                cache.prefetch(static_cast<int>(ahead / ints_per_line));\n" +
        "            }\n" +
        "        }\n" +
        "\n" +
        "        if (cache.touch(i / ints_per_line)) {\n" +
        "            stats.hits += 1;\n" +
        "        } else {\n" +
        "            stats.misses += 1;\n" +
        "        }\n" +
        "    }\n" +
        "    return stats;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int n = 0, stride = 0, distance = 0, capacity = 0;\n" +
        "    if (!(std::cin >> n >> stride >> distance >> capacity)) return 0;\n" +
        "\n" +
        "    const PrefetchStats stats = simulate(n, stride, distance, capacity);\n" +
        "    const double rate =\n" +
        "        stats.accesses == 0\n" +
        "            ? 0.0\n" +
        "            : static_cast<double>(stats.hits) / static_cast<double>(stats.accesses) * 100.0;\n" +
        "\n" +
        "    std::cout << \"accesses: \" << stats.accesses << '\\n';\n" +
        "    std::cout << \"hits: \" << stats.hits << '\\n';\n" +
        "    std::cout << \"misses: \" << stats.misses << '\\n';\n" +
        "    std::cout << std::fixed << std::setprecision(2);\n" +
        "    std::cout << \"hit_rate: \" << rate << \"%\\n\";\n" +
        "    return 0;\n" +
        "}",
      hint: "用一个 deque 保存行的使用顺序：预取只在行不存在时插入，访问时若找到就移到队尾并计 hit，否则插入并计 miss；插入前若已满就弹出队首。",
      success: "你已经能把预取距离、缓存容量与步长放进同一个模型里。下一节处理多核场景中更隐蔽的访存问题：伪共享。",
      tests: [
        {
          name: "顺序扫描无预取",
          stdin: "64 1 0 8\n",
          expected: "accesses: 64\nhits: 60\nmisses: 4\nhit_rate: 93.75%\n",
        },
        {
          name: "预取距离 4",
          stdin: "256 1 4 8\n",
          expected: "accesses: 256\nhits: 256\nmisses: 0\nhit_rate: 100.00%\n",
        },
        {
          name: "大跨步下预取",
          stdin: "64 16 2 4\n",
          expected: "accesses: 4\nhits: 2\nmisses: 2\nhit_rate: 50.00%\n",
        },
        {
          name: "综合：预取距离 1 与极小缓存",
          stdin: "128 17 1 2\n",
          expected: "accesses: 8\nhits: 1\nmisses: 7\nhit_rate: 12.50%\n",
        },
        {
          name: "综合：零容量与奇数步长",
          stdin: "40 3 3 0\n",
          expected: "accesses: 14\nhits: 0\nmisses: 14\nhit_rate: 0.00%\n",
        },
      ],
    },
    quiz: [
      {
        q: "预取距离取得过大，最直接的负面后果是？",
        options: [
          "编译器报错",
          "预取行在用到之前就被挤出缓存，白占带宽",
          "访问次数变多",
          "缓存行变大",
        ],
        answer: 1,
        explanation: "距离过大意味着提前太久取数据，这些行在真正使用前可能已被别的访问淘汰，既没有收益又增加了内存流量。",
      },
      {
        q: "对纯流式、只读一次的数据，预取到哪一级更合适？",
        options: ["L1，越快越好", "L2，避免挤掉 L1 里的热点", "寄存器", "不需要考虑"],
        answer: 1,
        explanation: "只读一次的数据放进 L1 会污染真正复用的工作集；预取到 L2 既隐藏了部分延迟，又保护了 L1 的热点行。",
      },
    ],
    interview: [
      {
        q: "什么情况下你会决定不加软件预取？",
        a: "访问模式不可预测（指针追逐、哈希表探测）、循环体计算量太小无法掩盖延迟、或者数据本身已经在缓存里时，预取带来的收益都很低。另外，如果瓶颈是内存带宽而不是延迟，预取只会让带宽更紧张，这时该做的是压缩数据或分块复用。",
      },
      {
        q: "你怎么验证预取确实有效？",
        a: "固定输入与编译选项，用 perf stat 同时看 cycles、instructions、cache-misses 与 LLC-load-misses，至少跑五轮取中位数。有效预取通常表现为 miss 明显下降而 cycles 不变或下降；如果 instructions 上升而 cycles 不降，说明新增的预取指令只是消耗了发射带宽。",
      },
    ],
  },
  {
    id: "false-sharing",
    trackId: "android",
    chapter: "扩展 09 / 伪共享与对齐",
    title: "伪共享与缓存行对齐",
    subtitle: "两个线程写两个变量，却让同一条缓存行来回搬家。",
    difficulty: 3,
    minutes: 24,
    tags: ["false-sharing", "cache-line", "alignas", "coherence"],
    objectives: [
      "用一致性状态迁移解释伪共享产生的额外流量",
      "用 alignas 或填充把热点变量分到不同缓存行",
      "权衡填充的内存代价，并判断何时该改成每线程累加",
    ],
    concepts: [
      {
        type: "p",
        text: "现代多核 CPU 的每个核都有私有 L1 与 L2，缓存行是保持一致性的最小单位。一个核要写某条行，必须先拿到独占权；如果别的核还持有副本，就要先把它作废。这套协议保证了正确性，也带来了核间通信成本。",
      },
      {
        type: "p",
        text: "伪共享（false sharing）说的是：两个线程写的是不同变量，但变量落在同一条 64 字节缓存行里。硬件只认行、不认变量，于是每次写都让对方整行失效，行在两个核之间来回搬，性能可能比单线程还差。反过来，多个核同时只读同一条行没有这个问题：行处于 Shared 状态，谁都不需要作废对方，只有写才会触发迁移。",
      },
      {
        type: "code",
        title: "同一行里的两个计数器",
        code: "struct Counters {\n" +
          "    std::atomic<long long> hits;    // 偏移 0\n" +
          "    std::atomic<long long> misses;  // 偏移 8，仍在同一条 64 字节行\n" +
          "};\n" +
          "\n" +
          "// sizeof(Counters) 是 16，两个计数器共享一条缓存行\n" +
          "// 线程 A 写 hits、线程 B 写 misses，就会互相让对方的行失效",
      },
      {
        type: "h",
        text: "一次交替写发生了什么",
      },
      {
        type: "pipeline",
        items: [
          {
            key: "1",
            title: "核 0 写入",
            text: "核 0 发出独占请求，要求把该行升级为 Modified。",
          },
          {
            key: "2",
            title: "核 1 失效",
            text: "核 1 的副本被作废，整行数据传到核 0。",
          },
          {
            key: "3",
            title: "核 1 写入",
            text: "核 1 重新请求独占权，行又搬回核 1。",
          },
          {
            key: "4",
            title: "反复搬运",
            text: "每次交替都完整走一遍，两个变量其实从未共享数据。",
          },
        ],
      },
      {
        type: "p",
        text: "一次这样的行迁移大约几十到上百个周期，还要占用核间互连的带宽。核越多、交替越频繁，损失越大；反过来，如果两个变量只被同一个线程写，就完全没有这个问题。",
      },
      {
        type: "code",
        title: "用 alignas 把计数器分开",
        code: "struct alignas(64) PaddedCounter {\n" +
          "    std::atomic<long long> value{0};\n" +
          "};\n" +
          "\n" +
          "struct Counters {\n" +
          "    PaddedCounter hits;    // 占满一条 64 字节缓存行\n" +
          "    PaddedCounter misses;  // 从下一条行开始\n" +
          "};\n" +
          "\n" +
          "// sizeof(Counters) 是 128，两个计数器不再共享缓存行",
      },
      {
        type: "p",
        text: "注意 alignas(64) 加在结构体上只保证起始地址对齐，并不会把两个成员分开：把两个 atomic 直接写进一个 alignas(64) 的结构体，它们仍然落在同一行。必须让每个热点变量各自占满一行，或者把每个变量放进独立的填充结构体。",
      },
      {
        type: "p",
        text: "更彻底的做法是每线程本地累加、最后再合并：线程之间完全不共享可写数据，连填充都省了。代价是合并阶段要同步，且结果在合并前不可见；对统计类计数器这几乎总是最优解。",
      },
      {
        type: "table",
        headers: ["方案", "内存开销", "适用场景"],
        rows: [
          ["alignas(64) 填充", "每个热点变量 64 字节", "热点少、线程数固定"],
          ["每线程本地累加", "每线程一份", "统计、计数、可延后合并"],
          ["只读快照加单写者", "几乎为零", "读多写少，如配置与索引"],
          ["不加处理", "最小", "确认没有跨线程写同一行"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "填充也有代价",
        text: "每个线程一份 64 字节，线程数上百时就是几十 KB 的额外工作集，可能把别的热点挤出 L1。先用工具确认伪共享真实存在，再决定填充粒度。",
      },
      {
        type: "p",
        text: "怎么确认：Linux 上 perf c2c 能直接给出疑似伪共享的缓存行与访问它的核；Android 的 simpleperf 没有 c2c 报告，但可以看 cache-misses 与线程迁移，再配合「把变量分开后耗时是否下降」的对照实验。另一个常见自伤是把频繁写的状态和频繁读的常量塞进同一个结构体，读的那一侧虽然不写，却会跟着写侧的失效一起被拖慢。",
      },
      {
        type: "p",
        text: "端侧的高发场景：音频回调与渲染线程共享的播放位置、相机采集与编码线程共享的帧计数、线程池里每个 worker 的任务计数，以及无锁队列的 head 与 tail 指针。这些变量通常就在同一个结构体里相邻声明。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "无锁队列的经典布局",
        text: "head 与 tail 各自 alignas(64)，生产者只写 tail、消费者只写 head，两者不共享缓存行。改动往往只有两行代码，对高竞争队列的吞吐却是决定性的。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：alignas(64) 一定够吗",
      },
      {
        type: "p",
        text: "64 字节是 x86 与多数 arm64 核的缓存行大小，但部分 ARM 核的预取粒度会按 128 字节成对取行，相邻两条行可能被一起失效。写跨平台库时可以用 std::hardware_destructive_interference_size（C++17）取得编译期建议值；不确定时按 128 字节隔离更保险，代价是内存翻倍。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用一个对照实验说服自己",
        text: "两个线程各写一千万次计数器，比较三种写法：不加填充、每个计数器 alignas(64)、每线程本地累加。耗时差通常在一个数量级内，把这个实验跑一遍，比背结论更有说服力。",
      },
    ],
    exercise: {
      title: "两核写同一行的失效流量",
      brief: "用精简 MESI 模拟两个核的写操作：变量按 4 字节计、每 16 个变量占一条 64 字节缓存行；统计整行搬入、失效与本地命中各发生多少次。",
      requirements: [
        "读取操作数 m，随后 m 行，每行两个整数 core 与 var",
        "core 只取 0 或 1；var 非负，行号为 var / 16",
        "每个核只保存自己缓存里的行，状态为 absent、Shared 或 Modified",
        "本地已是 Modified 记一次 local_hits；本地是 Shared 时先让另一核失效（计 invalidations）再升级",
        "本地没有该行时计 transfers；若另一核持有副本，再计一次 invalidations",
        "依次输出 transfers、invalidations、local_hits 三行整数",
      ],
      starter: "#include <algorithm>\n" +
        "#include <array>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <unordered_map>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "constexpr int kIntsPerLine = 16; // 64 字节缓存行 / 4 字节 int\n" +
        "\n" +
        "struct Counters {\n" +
        "    long long transfers = 0;\n" +
        "    long long invalidations = 0;\n" +
        "    long long local_hits = 0;\n" +
        "};\n" +
        "\n" +
        "using CoreCache = std::unordered_map<int, int>;\n" +
        "\n" +
        "Counters simulate(const std::vector<std::pair<int, int>>& ops) {\n" +
        "    std::array<CoreCache, 2> caches;\n" +
        "    Counters counters;\n" +
        "\n" +
        "    // TODO: 对每个写操作按行号更新两个核的缓存状态，并累计三种计数\n" +
        "    for (const auto& [core, var] : ops) {\n" +
        "        (void)core;\n" +
        "        const int line = var / kIntsPerLine;\n" +
        "        (void)line;\n" +
        "    }\n" +
        "    return counters;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int m = 0;\n" +
        "    if (!(std::cin >> m)) return 0;\n" +
        "\n" +
        "    std::vector<std::pair<int, int>> ops;\n" +
        "    ops.reserve(static_cast<std::size_t>(m));\n" +
        "    for (int i = 0; i < m; ++i) {\n" +
        "        int core = 0, var = 0;\n" +
        "        std::cin >> core >> var;\n" +
        "        ops.emplace_back(core == 1 ? 1 : 0, std::max(0, var));\n" +
        "    }\n" +
        "\n" +
        "    const Counters counters = simulate(ops);\n" +
        "    std::cout << \"transfers: \" << counters.transfers << '\\n';\n" +
        "    std::cout << \"invalidations: \" << counters.invalidations << '\\n';\n" +
        "    std::cout << \"local_hits: \" << counters.local_hits << '\\n';\n" +
        "    return 0;\n" +
        "}",
      solution: "#include <algorithm>\n" +
        "#include <array>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <unordered_map>\n" +
        "#include <utility>\n" +
        "#include <vector>\n" +
        "\n" +
        "constexpr int kIntsPerLine = 16; // 64 字节缓存行 / 4 字节 int\n" +
        "\n" +
        "struct Counters {\n" +
        "    long long transfers = 0;\n" +
        "    long long invalidations = 0;\n" +
        "    long long local_hits = 0;\n" +
        "};\n" +
        "\n" +
        "// 两核精简 MESI：0 表示没有该行，1 表示 Shared，2 表示 Modified。\n" +
        "using CoreCache = std::unordered_map<int, int>;\n" +
        "\n" +
        "Counters simulate(const std::vector<std::pair<int, int>>& ops) {\n" +
        "    std::array<CoreCache, 2> caches;\n" +
        "    Counters counters;\n" +
        "\n" +
        "    for (const auto& [core, var] : ops) {\n" +
        "        const int line = var / kIntsPerLine;\n" +
        "        const int other = 1 - core;\n" +
        "\n" +
        "        const auto it = caches[core].find(line);\n" +
        "        if (it != caches[core].end() && it->second == 2) {\n" +
        "            counters.local_hits += 1;\n" +
        "            continue;\n" +
        "        }\n" +
        "        if (it != caches[core].end()) {\n" +
        "            // 本地只有 Shared 副本：升级为独占，需要让另一核失效。\n" +
        "            if (caches[other].count(line) != 0) {\n" +
        "                counters.invalidations += 1;\n" +
        "                caches[other].erase(line);\n" +
        "            }\n" +
        "            it->second = 2;\n" +
        "            counters.local_hits += 1;\n" +
        "            continue;\n" +
        "        }\n" +
        "\n" +
        "        // 本地没有该行：整行搬入，另一核的副本必须作废。\n" +
        "        counters.transfers += 1;\n" +
        "        if (caches[other].count(line) != 0) {\n" +
        "            counters.invalidations += 1;\n" +
        "            caches[other].erase(line);\n" +
        "        }\n" +
        "        caches[core][line] = 2;\n" +
        "    }\n" +
        "    return counters;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    int m = 0;\n" +
        "    if (!(std::cin >> m)) return 0;\n" +
        "\n" +
        "    std::vector<std::pair<int, int>> ops;\n" +
        "    ops.reserve(static_cast<std::size_t>(m));\n" +
        "    for (int i = 0; i < m; ++i) {\n" +
        "        int core = 0, var = 0;\n" +
        "        std::cin >> core >> var;\n" +
        "        ops.emplace_back(core == 1 ? 1 : 0, std::max(0, var));\n" +
        "    }\n" +
        "\n" +
        "    const Counters counters = simulate(ops);\n" +
        "    std::cout << \"transfers: \" << counters.transfers << '\\n';\n" +
        "    std::cout << \"invalidations: \" << counters.invalidations << '\\n';\n" +
        "    std::cout << \"local_hits: \" << counters.local_hits << '\\n';\n" +
        "    return 0;\n" +
        "}",
      hint: "用两个 unordered_map 保存行号到状态；每次写先看本地有没有、是不是 Modified，再决定是命中、升级还是整行搬入。",
      success: "你已经能用一致性协议解释多核计数器的性能悬崖。把对齐、填充与每线程累加用起来，线程越多收益越明显。",
      tests: [
        {
          name: "同核重复写",
          stdin: "5\n0 0\n0 0\n0 0\n0 0\n0 0\n",
          expected: "transfers: 1\ninvalidations: 0\nlocal_hits: 4\n",
        },
        {
          name: "伪共享交替",
          stdin: "6\n0 0\n1 1\n0 0\n1 1\n0 0\n1 1\n",
          expected: "transfers: 6\ninvalidations: 5\nlocal_hits: 0\n",
        },
        {
          name: "填充后不同行",
          stdin: "6\n0 0\n1 16\n0 0\n1 16\n0 0\n1 16\n",
          expected: "transfers: 2\ninvalidations: 0\nlocal_hits: 4\n",
        },
        {
          name: "综合：混合多行与双核",
          stdin: "10\n0 0\n0 1\n1 0\n1 1\n1 2\n0 0\n1 16\n0 16\n1 32\n0 33\n",
          expected: "transfers: 7\ninvalidations: 4\nlocal_hits: 3\n",
        },
        {
          name: "综合：长交替与局部命中",
          stdin: "16\n0 0\n1 0\n0 0\n1 0\n0 0\n1 0\n0 0\n1 0\n0 0\n0 0\n0 0\n1 16\n1 16\n1 16\n0 16\n1 16\n",
          expected: "transfers: 12\ninvalidations: 10\nlocal_hits: 4\n",
        },
      ],
    },
    quiz: [
      {
        q: "两个线程分别写同一条缓存行里的两个不同变量，性能下降的根本原因是？",
        options: [
          "变量类型不一致",
          "一致性协议要求整行独占，写操作让该行在核间反复迁移",
          "编译器无法分配寄存器",
          "内存分配失败",
        ],
        answer: 1,
        explanation: "缓存行是保持一致性的单位，写任何一个字节都要拿到整行的独占权，另一个核的副本随即失效，于是行在两个核之间来回搬。",
      },
      {
        q: "下面哪种做法最能消除计数器的伪共享？",
        options: [
          "把 atomic 改成普通 int",
          "加 mutex 保护",
          "让每个线程只写自己独占缓存行的数据，最后合并",
          "把变量声明为 volatile",
        ],
        answer: 2,
        explanation: "去掉共享写是根治方案：每线程本地累加后合并，既不共享缓存行，也不需要一致性流量。改类型或加锁都不能改变同一行被多核写的事实。",
      },
    ],
    interview: [
      {
        q: "你怎么判断一次性能下降是伪共享而不是锁竞争？",
        a: "先看临界区长度和锁等待时间：锁竞争会体现在 futex 等待或自旋次数上，伪共享则表现为 cache-misses 与核间迁移升高而 CPU 利用率不低。再用对照实验确认：把可疑变量按 64 字节分开后耗时明显下降，基本就是伪共享；如果分开后没变化，再回去查锁与共享写。",
      },
      {
        q: "线程数增加后吞吐反而下降，你会怎么排查？",
        a: "先确认瓶颈是不是共享写：找出所有被多个线程写的变量，看它们是否落在同一缓存行；再检查线程是否被调度到不同核上频繁迁移。对策依次是每线程本地累加、按 64 字节隔离热点、减少共享状态的写入频率。扩容前先做这两项，往往比加机器有效。",
      },
    ],
  },
];
