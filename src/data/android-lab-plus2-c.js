// Native Lab · Android「Native 性能基础」Plus2 C 卷：NEON 内核三节
// 与 performance.js 共用 schema：objectives / concepts / exercise（5 条测试）/
// deepDive / quiz / interview。练习均为纯 C++20、确定性 stdin/stdout，只依赖标准库。
// 字符串使用普通双引号并显式转义换行，文件中不包含模板字面量与反引号。

export const ANDROID_LAB_PLUS2_C_LESSONS = [
  {
    id: "neon-fma",
    trackId: "android",
    module: "Native 性能基础",
    title: "NEON FMA：融合乘加与依赖链",
    subtitle: "乘加合成一条指令只省一次舍入，真正难的是让流水线一直有指令可发。",
    difficulty: 3,
    minutes: 32,
    tags: ["NEON", "FMA", "vfmaq_f32", "依赖链", "指令级并行"],
    objectives: [
      "说清 FMA 与先乘后加在指令数、舍入次数与延迟上的差别",
      "用延迟与吞吐算出需要多少条独立累加链才能填满流水线",
      "写出带双累加器与标量尾部的 4 lane 点积内核，并解释何时交给编译器自动向量化"
    ],
    concepts: [
      {
        type: "p",
        text: "FMA（fused multiply-add）把 a*b+c 做成一条指令，中间乘积不单独舍入，只在最后舍入一次。AArch64 上对应 FMLA，NEON intrinsics 是 vfmaq_f32。它带来两个直接后果：指令数从两条变一条；数值结果可能与先乘后加不同，因为少了一次舍入。第二点常被忽略，却决定了 golden 测试能不能跨平台稳定。"
      },
      {
        type: "code",
        title: "NEON float 点积：两条独立累加链",
        code: "#include <arm_neon.h>\n#include <cmath>\n\nfloat dot_f32(const float* a, const float* b, int n) {\n    float32x4_t acc0 = vdupq_n_f32(0.0f);\n    float32x4_t acc1 = vdupq_n_f32(0.0f);\n    int i = 0;\n    for (; i + 8 <= n; i += 8) {\n        acc0 = vfmaq_f32(acc0, vld1q_f32(a + i), vld1q_f32(b + i));\n        acc1 = vfmaq_f32(acc1, vld1q_f32(a + i + 4), vld1q_f32(b + i + 4));\n    }\n    float sum = vaddvq_f32(vaddq_f32(acc0, acc1));\n    for (; i < n; ++i) sum = std::fma(a[i], b[i], sum);\n    return sum;\n}"
      },
      {
        type: "h",
        text: "延迟 4 周期、双发射：一条链喂不饱"
      },
      {
        type: "p",
        text: "以 Cortex-A76 的 FP/ASIMD 为例，FMLA 的延迟约 4 个周期，每周期可以发射 2 条 128 位 FMA。一条累加链的下一步必须等上一步的结果，所以同一条链最多每 4 周期发一次；要每周期发 2 条，至少需要 4 乘 2 等于 8 条互不依赖的链。点积只有一个标量结果，天然是一条链，这就是它常常跑不满 FMA 吞吐的原因。多累加器、多 lane、循环展开，本质上都是在制造独立链。具体数字以各核心的软件优化手册为准。"
      },
      {
        type: "code",
        title: "标量版本的双累加器",
        code: "float acc0 = 0.0f;\nfloat acc1 = 0.0f;\nfor (int i = 0; i + 2 <= n; i += 2) {\n    acc0 = std::fma(a[i], b[i], acc0);\n    acc1 = std::fma(a[i + 1], b[i + 1], acc1);\n}\nconst float total = acc0 + acc1;"
      },
      {
        type: "callout",
        tone: "warn",
        title: "融合会改变结果",
        text: "FMA 少一次舍入，数学上通常更准，但结果与旧的先乘后加不同。固定 golden、固定编译选项；跨平台比较用相对误差，不要把 FMA 结果与 double 参考值做逐位比较。发布验收若要求逐位可复现，就单独用 -ffp-contract=off 构建一条路径，而不是全局关掉融合。"
      },
      {
        type: "h",
        text: "编译器什么时候自己就会融合"
      },
      {
        type: "p",
        text: "clang 默认在一条语句内允许收缩（-ffp-contract=on），a*b+c 可能直接变成 FMA；GCC 默认更激进。想要可复现的数值，用 -ffp-contract=off，或者用 #pragma STDC FP_CONTRACT OFF（各编译器支持程度不同）。反过来说，如果数值测试允许误差，就别为了逐位一致关掉融合，那等于放弃一条免费的性能。自动向量化还需要连续访问、无循环携带依赖、无未知别名；必要时用 __restrict 与 -O3 帮编译器一把。"
      },
      {
        type: "table",
        headers: ["指令", "语义", "什么时候用"],
        rows: [
          ["vfmaq_f32", "acc = a*b + acc，单次舍入", "点积、卷积、Horner 求值"],
          ["vmulq_f32 + vaddq_f32", "先乘后加，两次舍入，两条指令", "需要与旧结果逐位一致"],
          ["vfmsq_f32", "acc = acc - a*b", "减法形式的累加"],
          ["vfmaq_laneq_f32", "乘数取另一向量的指定 lane", "广播系数，省一次加载"]
        ]
      },
      {
        type: "list",
        items: [
          "先开 -O3 看编译器是否已经生成 FMLA，llvm-objdump 里搜 fmla 即可",
          "确认数据连续、无别名，尾部有标量兜底",
          "用 4 组以上独立累加器，避免单链等延迟",
          "用 perf 或 simpleperf 确认瓶颈在计算而不是内存",
          "在目标机型上测，A55 与 A76 的流水线差别很大"
        ]
      },
      {
        type: "p",
        text: "fp32 FMA 与 int8 dotprod 是两条线。前者是 Armv8-A 的基线能力，AArch64 一定可用；后者是 Armv8.2-A 的可选扩展，intrinsics 是 vdotq_s32，需要 -march=armv8.2-a+dotprod 编译，并在运行时用 getauxval(AT_HWCAP) 检查 HWCAP_ASIMDDP 再分派，否则老设备会因非法指令崩溃。"
      },
      {
        type: "p",
        text: "端侧推理里，FMA 常出现在卷积、LayerNorm、Horner 多项式与后处理。优化顺序通常是：先让布局与尾块正确，再做多累加器，最后才考虑手写汇编。寄存器压力也要算：AArch64 有 32 个 128 位寄存器，但一个 4x4 分块卷积会同时用到输入、权重、累加器，展开过度会溢出到栈，反而变慢。"
      }
    ],
    exercise: {
      title: "4 lane FMA 点积：双累加器",
      brief: "用 4 条 lane、两组累加器模拟 NEON 点积内核：每 4 个元素构成一个块，块序号为偶数的进 acc0，奇数的进 acc1，块内每条 lane 用 std::fma 累加；不足 4 个的尾部用同一个累加器串行处理。这个结构对应真实内核里的 vfmaq_f32 与循环展开。",
      requirements: [
        "读取 n，再读 n 个 float 的 a 与 n 个 float 的 b",
        "按 4 个元素分块，块序号从 0 开始；偶数块累加到 acc0，奇数块累加到 acc1，每条 lane 独立",
        "块内使用 std::fma(a, b, acc)，不要先乘后加",
        "尾部不足 4 个元素时用标量 fma 累加到 tail，不写入任何 lane",
        "输出 lanes: 后跟 4 个合并后的 lane 值（acc0 + acc1），再输出 dot: 为四条 lane 与 tail 的总和，均保留两位小数"
      ],
      starter: "#include <array>\n#include <cmath>\n#include <cstddef>\n#include <iomanip>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    std::vector<float> a(static_cast<std::size_t>(n));\n    std::vector<float> b(static_cast<std::size_t>(n));\n    for (float& value : a) std::cin >> value;\n    for (float& value : b) std::cin >> value;\n\n    std::array<std::array<float, 4>, 2> acc{};\n    int i = 0;\n    for (; i + 4 <= n; i += 4) {\n        // TODO: 根据块序号选择 acc[0] 或 acc[1]，对 4 条 lane 做 std::fma\n    }\n\n    float tail = 0.0f;\n    for (; i < n; ++i) {\n        // TODO: 尾部用标量 std::fma 累加到 tail\n    }\n\n    std::array<float, 4> lanes{};\n    float dot = tail;\n    for (int lane = 0; lane < 4; ++lane) {\n        lanes[static_cast<std::size_t>(lane)] =\n            acc[0][static_cast<std::size_t>(lane)] + acc[1][static_cast<std::size_t>(lane)];\n        dot += lanes[static_cast<std::size_t>(lane)];\n    }\n\n    std::cout << std::fixed << std::setprecision(2);\n    std::cout << \"lanes:\";\n    for (float value : lanes) std::cout << ' ' << value;\n    std::cout << '\\n';\n    std::cout << \"dot: \" << dot << '\\n';\n    return 0;\n}",
      solution: "#include <array>\n#include <cmath>\n#include <cstddef>\n#include <iomanip>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    std::vector<float> a(static_cast<std::size_t>(n));\n    std::vector<float> b(static_cast<std::size_t>(n));\n    for (float& value : a) std::cin >> value;\n    for (float& value : b) std::cin >> value;\n\n    // 两条独立的累加链：块 0、2、4 进 acc[0]，块 1、3、5 进 acc[1]。\n    std::array<std::array<float, 4>, 2> acc{};\n    int blocks = 0;\n    int i = 0;\n    for (; i + 4 <= n; i += 4, ++blocks) {\n        std::array<float, 4>& target = acc[static_cast<std::size_t>(blocks % 2)];\n        for (int lane = 0; lane < 4; ++lane) {\n            target[static_cast<std::size_t>(lane)] =\n                std::fma(a[static_cast<std::size_t>(i + lane)],\n                         b[static_cast<std::size_t>(i + lane)],\n                         target[static_cast<std::size_t>(lane)]);\n        }\n    }\n\n    float tail = 0.0f;\n    for (; i < n; ++i) {\n        tail = std::fma(a[static_cast<std::size_t>(i)],\n                        b[static_cast<std::size_t>(i)], tail);\n    }\n\n    std::array<float, 4> lanes{};\n    float dot = tail;\n    for (int lane = 0; lane < 4; ++lane) {\n        lanes[static_cast<std::size_t>(lane)] =\n            acc[0][static_cast<std::size_t>(lane)] + acc[1][static_cast<std::size_t>(lane)];\n        dot += lanes[static_cast<std::size_t>(lane)];\n    }\n\n    std::cout << std::fixed << std::setprecision(2);\n    std::cout << \"lanes:\";\n    for (float value : lanes) std::cout << ' ' << value;\n    std::cout << '\\n';\n    std::cout << \"dot: \" << dot << '\\n';\n    return 0;\n}",
      hint: "先写分块循环：i 每次加 4，用块序号对 2 取余来选 acc[0] 或 acc[1]；块内 lane 循环只碰自己那条 lane。尾部复用同一个 i，把 fma 结果累到 tail，不要再碰 lane。输出前把两个累加器按 lane 相加，别把 acc1 的 lane 顺序搞反。",
      success: "你现在能把「一条链」拆成「多条独立链」，也知道了 FMA 的数值代价。下一节换一种内存视角：转置同一块数据，为什么按 4x4 分块就会快一个量级。",
      tests: [
        {
          name: "单块四 lane",
          stdin: "4\n1 2 3 4\n0.5 0.5 0.5 0.5\n",
          expected: "lanes: 0.50 1.00 1.50 2.00\ndot: 5.00\n"
        },
        {
          name: "两块交替累加",
          stdin: "8\n1 2 3 4 1 2 3 4\n1 1 1 1 0.5 0.5 0.5 0.5\n",
          expected: "lanes: 1.50 3.00 4.50 6.00\ndot: 15.00\n"
        },
        {
          name: "尾部标量兜底",
          stdin: "6\n1 2 3 4 5 6\n1 1 1 1 1 1\n",
          expected: "lanes: 1.00 2.00 3.00 4.00\ndot: 21.00\n"
        },
        {
          name: "综合：负值、尾块与交替链",
          stdin: "13\n2 -1 0.5 4 -3 2 1.5 -2 0.25 3 -1 2 5\n0.5 2 -2 1 1 -0.5 4 2 4 -1 2 0.5 -2\n",
          expected: "lanes: -1.00 -6.00 3.00 1.00\ndot: -13.00\n"
        },
        {
          name: "综合：单块加尾部的负值",
          stdin: "5\n-2.5 4 0 1.5 -3\n4 -0.5 9 2 2\n",
          expected: "lanes: -10.00 -2.00 0.00 3.00\ndot: -15.00\n"
        }
      ]
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：FMA 一定更快吗"
      },
      {
        type: "p",
        text: "FMA 在吞吐上通常更好：一条指令完成两次运算，且只写一个目标寄存器。但它不是无条件更快。第一，如果瓶颈在加载，FMA 只是把两条计算指令压成一条，内存等待不变；第二，单条依赖链上 FMA 的延迟并不比乘法加加法短，甚至因为融合流水线更长而略差；第三，融合改变了舍入，数值敏感的代码可能要关掉收缩。判断方式只有一个：在目标 SoC 上测，且同时看周期数与数值误差。"
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 llvm-objdump 确认指令",
        text: "clang -O3 -S 之后搜 fmla 就能确认编译器是否生成了融合指令。若看到 fmul 加 fadd，先检查是不是 -ffp-contract 被关掉，或者循环里有别名让编译器不敢重排。Android NDK 的 llvm-objdump 在 toolchains/llvm/prebuilt 下的 bin 目录里，不需要额外安装。"
      }
    ],
    quiz: [
      {
        q: "FMA 与「先乘后加」最本质的区别是什么？",
        options: [
          "FMA 只做一次舍入，中间乘积不单独舍入",
          "FMA 使用 64 位寄存器，所以一定更精确",
          "FMA 会自动处理非规格化数，不需要设置 FPCR",
          "FMA 的延迟一定低于乘法指令"
        ],
        answer: 0,
        explanation: "FMA 把乘积累加在一条指令里完成，乘积不写成独立结果，因此只舍入一次；它不改变寄存器宽度，也不自动处理非规格化数，延迟更不保证更低。"
      },
      {
        q: "在 FMLA 延迟 4 周期、每周期可发射 2 条的核上，为什么 4 条独立累加链通常跑不满吞吐？",
        options: ["4 条链只够填满一条流水线，需要约 8 条链", "4 条链会争用同一个累加寄存器", "FMA 只能在偶数周期发射", "每条链必须等待缓存行对齐"],
        answer: 0,
        explanation: "单条链每 4 周期才能产生下一次可发射的 FMA；双发射需要 8 条独立链才能覆盖延迟，4 条链只能做到平均每周期 1 条。"
      }
    ],
    interview: [
      {
        q: "如果 FMA 数值上更准，为什么有些团队仍然在编译选项里关闭融合？",
        a: "因为可复现性与性能同样重要。关闭融合通常是为了让不同编译器、不同优化级别、甚至不同 CPU 生成的浮点结果逐位一致，方便与历史 golden、离线训练框架的输出对齐，或者在回归测试里做严格的逐位比较。FMA 少一次舍入，结果会与先乘后加不同，这种差异在长累加链上会被放大。工程上的常见折中是：性能路径允许融合，用相对误差做断言；需要逐位复现的路径单独用 -ffp-contract=off 构建。不要在不了解数值断言方式的情况下全局关闭融合，那等于放弃一条免费的性能。"
      },
      {
        q: "除了多累加器，还有哪些办法提高 NEON 点积的吞吐？",
        a: "先分清瓶颈：如果数据不在缓存，任何指令级优化都没用，应该先做分块、预取或改布局。计算侧可以做的有：增大每轮处理的元素数，使用 4 组以上累加器覆盖 FMA 延迟；把 load 与 FMA 交错，避免加载阻塞；用 vfmaq_laneq_f32 直接广播系数，减少一条加载指令；减少横向归约次数，让 vaddvq 只在循环结束后做一次。还要注意寄存器压力，过度展开会把中间变量溢出到栈。最后是对架构分派：有 dotprod 扩展时，int8 内核改用 vdotq_s32 往往比 fp32 路径更快，但必须做运行时检测。"
      }
    ]
  },
  {
    id: "neon-transpose",
    trackId: "android",
    module: "Native 性能基础",
    title: "NEON 转置：vtrn、分块与写合并",
    subtitle: "转置的代价不在算术，而在每一次跨越缓存行的写入。",
    difficulty: 3,
    minutes: 34,
    tags: ["NEON", "转置", "vtrn", "缓存行", "AoS"],
    objectives: [
      "说清 vtrn1/vtrn2 与 vzip 的 lane 排列，并能用两阶段交换拼出 4x4 转置",
      "解释 4x4 分块为什么能把读写都限制在少数缓存行内",
      "实现带边缘处理的矩阵转置，并说明布局转换本身何时值得做"
    ],
    concepts: [
      {
        type: "p",
        text: "转置不改变元素的值，只改变它们在内存里的顺序。朴素实现按行读、按列写：读是顺序的，写却每隔一整行才落一次，几乎每次写都命中新的缓存行。矩阵大于缓存时，这种列方向的跳跃会把大量时间花在写分配与缓存换入换出上。转置的优化目标从来不是少算，而是让读和写都尽量顺序。"
      },
      {
        type: "code",
        title: "朴素转置的写模式",
        code: "for (int r = 0; r < rows; ++r) {\n    for (int c = 0; c < cols; ++c) {\n        dst[c * rows + r] = src[r * cols + c];  // 每写一个元素跳 rows 个位置\n    }\n}"
      },
      {
        type: "h",
        text: "4x4 分块刚好装满一个缓存行"
      },
      {
        type: "p",
        text: "最常见的缓存行是 64 字节，正好容纳 16 个 int32。一个 4x4 的 int 块就是 64 字节：源矩阵里连续 4 行、每行 4 个元素，目标矩阵里也是连续 4 行。分块后，每个块的读写都落在少数缓存行里，列方向的跳跃被限制在块内。块越大寄存器越多，4x4 是 NEON 128 位寄存器最自然的粒度。"
      },
      {
        type: "code",
        title: "两阶段 4x4 转置（intrinsics 节选）",
        code: "float32x4_t t0 = vtrn1q_f32(r0, r1);   // {a0,b0,a2,b2}\nfloat32x4_t t1 = vtrn2q_f32(r0, r1);   // {a1,b1,a3,b3}\nfloat32x4_t t2 = vtrn1q_f32(r2, r3);\nfloat32x4_t t3 = vtrn2q_f32(r2, r3);\n\nfloat32x4_t o0 = vcombine_f32(vget_low_f32(t0), vget_low_f32(t2));\nfloat32x4_t o1 = vcombine_f32(vget_low_f32(t1), vget_low_f32(t3));\nfloat32x4_t o2 = vcombine_f32(vget_high_f32(t0), vget_high_f32(t2));\nfloat32x4_t o3 = vcombine_f32(vget_high_f32(t1), vget_high_f32(t3));"
      },
      {
        type: "p",
        text: "vtrn1q_f32(a, b) 取两条向量的偶数位元素交错：结果是 a0、b0、a2、b2；vtrn2q_f32 取奇数位：a1、b1、a3、b3。它一次只处理 2x2 的块，所以 4x4 转置需要两阶段：先用 vtrn 处理行对，再用 vcombine 把低 64 位与高 64 位重新拼成四条结果行。理解这个分解，比记住 intrinsics 名字更重要。"
      },
      {
        type: "table",
        headers: ["指令", "结果", "用途"],
        rows: [
          ["vtrn1q_f32(a, b)", "{a0, b0, a2, b2}", "转置第一阶段，偶数位交错"],
          ["vtrn2q_f32(a, b)", "{a1, b1, a3, b3}", "转置第一阶段，奇数位交错"],
          ["vzip1q_f32(a, b)", "{a0, b0, a1, b1}", "低半区交错，AoS 打包"],
          ["vuzp1q_f32(a, b)", "{a0, a2, b0, b2}", "解交错，拆 AoS 为 SoA"]
        ]
      },
      {
        type: "callout",
        tone: "tip",
        title: "边缘块不要硬套向量路径",
        text: "行数或列数不是 4 的倍数时，最后一块不足 4x4。可以标量处理，也可以只对完整块走转置路径。为了省几个元素写一套掩码版转置，通常不划算；真正的收益来自完整块。"
      },
      {
        type: "h",
        text: "什么时候值得转置"
      },
      {
        type: "p",
        text: "转置本身要读写一遍整个矩阵，成本是 rows 乘 cols 次内存访问。只有当后续算子会反复以列方向访问这块数据时，这笔开销才摊得回来。例如把 AoS 的 RGBRGB 转成 SoA 的 RRRGGGBBB，是为了让每条 lane 处理同一种通道；如果只读一次，直接标量处理往往更快。"
      },
      {
        type: "p",
        text: "端侧推理里，NCHW 与 NHWC 的转换是同一类问题。GPU 与 NPU 常偏好通道连续，CPU 的某些卷积实现偏好 NCHW；一次转换可能占掉整个推理耗时的可观比例。做布局转换时要和算子收益一起算总账，并尽量把转换融进前后算子，而不是单独跑一遍。"
      },
      {
        type: "list",
        items: [
          "块大小与缓存行、寄存器数量匹配，int32 常用 4x4",
          "源和目的都不要跨页越界，边缘走标量",
          "大矩阵多线程分块时，块边界按缓存行对齐，避免伪共享",
          "转置前后各测一次，确认收益大于转换成本",
          "用 perf 看 LLC-load-misses 与 store stalls，而不是凭感觉"
        ]
      }
    ],
    exercise: {
      title: "4x4 分块转置与对角线",
      brief: "实现任意 rows 乘 cols 的整数矩阵转置。完整 4x4 块用两阶段 lane 交换（对应 vtrn1/vtrn2 加 vcombine），边缘块用标量循环兜底；最后输出转置矩阵与主对角线之和。输入规模不大，重点是把块内索引与边缘边界写对。",
      requirements: [
        "读取 rows、cols，再按行优先读 rows 乘 cols 个整数",
        "完整 4x4 块必须调用 transpose4x4，由它先做行对的 lane 交换、再拼接 64 位半区，不要把转置逻辑直接写在调用点",
        "不完整的边缘块用标量下标转换处理，任何下标都不得越界",
        "输出 transposed: 后跟 cols 行，每行 rows 个整数，以单个空格分隔，行末不留空格",
        "最后输出 diagonal: 为转置矩阵主对角线元素之和，取 min(rows, cols) 项"
      ],
      starter: "#include <algorithm>\n#include <cstddef>\n#include <iostream>\n#include <vector>\n\nnamespace {\n\n// 完整 4x4 块：两阶段 lane 交换，对应 vtrn1q/vtrn2q 加 vcombine。\nvoid transpose4x4(const int src[4][4], int dst[4][4]) {\n    // TODO: 第一阶段，行对做 lane 交换，得到 t0、t1、t2、t3\n    // TODO: 第二阶段，把 t0/t2 的低半区拼成 dst[0]，其余同理\n    (void)src;\n    (void)dst;\n}\n\n}  // namespace\n\nint main() {\n    int rows = 0;\n    int cols = 0;\n    if (!(std::cin >> rows >> cols)) return 0;\n    if (rows <= 0 || cols <= 0) return 0;\n\n    std::vector<int> src(static_cast<std::size_t>(rows) * cols);\n    for (int& value : src) std::cin >> value;\n    std::vector<int> dst(static_cast<std::size_t>(rows) * cols);\n\n    for (int r0 = 0; r0 < rows; r0 += 4) {\n        for (int c0 = 0; c0 < cols; c0 += 4) {\n            const int rEnd = std::min(r0 + 4, rows);\n            const int cEnd = std::min(c0 + 4, cols);\n            if (rEnd - r0 == 4 && cEnd - c0 == 4) {\n                int block[4][4] = {};\n                for (int r = 0; r < 4; ++r) {\n                    for (int c = 0; c < 4; ++c) {\n                        block[r][c] = src[static_cast<std::size_t>(r0 + r) * cols + (c0 + c)];\n                    }\n                }\n                int transposed[4][4] = {};\n                transpose4x4(block, transposed);\n                for (int r = 0; r < 4; ++r) {\n                    for (int c = 0; c < 4; ++c) {\n                        dst[static_cast<std::size_t>(c0 + r) * rows + (r0 + c)] = transposed[r][c];\n                    }\n                }\n            } else {\n                // TODO: 边缘块用标量下标转换，注意转置后的行宽是 rows\n            }\n        }\n    }\n\n    std::cout << \"transposed:\\n\";\n    for (int r = 0; r < cols; ++r) {\n        for (int c = 0; c < rows; ++c) {\n            if (c != 0) std::cout << ' ';\n            std::cout << dst[static_cast<std::size_t>(r) * rows + c];\n        }\n        std::cout << '\\n';\n    }\n\n    const int limit = std::min(rows, cols);\n    long long diagonal = 0;\n    for (int i = 0; i < limit; ++i) {\n        diagonal += dst[static_cast<std::size_t>(i) * rows + i];\n    }\n    std::cout << \"diagonal: \" << diagonal << '\\n';\n    return 0;\n}",
      solution: "#include <algorithm>\n#include <cstddef>\n#include <iostream>\n#include <vector>\n\nnamespace {\n\n// 用两阶段 lane 交换转置一个完整的 4x4 块：\n// 第一阶段等价于 vtrn1q/vtrn2q，第二阶段等价于拼接 64 位半区。\nvoid transpose4x4(const int src[4][4], int dst[4][4]) {\n    int t0[4] = {src[0][0], src[1][0], src[0][2], src[1][2]};\n    int t1[4] = {src[0][1], src[1][1], src[0][3], src[1][3]};\n    int t2[4] = {src[2][0], src[3][0], src[2][2], src[3][2]};\n    int t3[4] = {src[2][1], src[3][1], src[2][3], src[3][3]};\n\n    const int rows[4][4] = {\n        {t0[0], t0[1], t2[0], t2[1]},\n        {t1[0], t1[1], t3[0], t3[1]},\n        {t0[2], t0[3], t2[2], t2[3]},\n        {t1[2], t1[3], t3[2], t3[3]},\n    };\n    for (int r = 0; r < 4; ++r) {\n        for (int c = 0; c < 4; ++c) dst[r][c] = rows[r][c];\n    }\n}\n\n}  // namespace\n\nint main() {\n    int rows = 0;\n    int cols = 0;\n    if (!(std::cin >> rows >> cols)) return 0;\n    if (rows <= 0 || cols <= 0) return 0;\n\n    std::vector<int> src(static_cast<std::size_t>(rows) * cols);\n    for (int& value : src) std::cin >> value;\n    std::vector<int> dst(static_cast<std::size_t>(rows) * cols);\n\n    for (int r0 = 0; r0 < rows; r0 += 4) {\n        for (int c0 = 0; c0 < cols; c0 += 4) {\n            const int rEnd = std::min(r0 + 4, rows);\n            const int cEnd = std::min(c0 + 4, cols);\n            if (rEnd - r0 == 4 && cEnd - c0 == 4) {\n                int block[4][4] = {};\n                for (int r = 0; r < 4; ++r) {\n                    for (int c = 0; c < 4; ++c) {\n                        block[r][c] = src[static_cast<std::size_t>(r0 + r) * cols + (c0 + c)];\n                    }\n                }\n                int transposed[4][4] = {};\n                transpose4x4(block, transposed);\n                for (int r = 0; r < 4; ++r) {\n                    for (int c = 0; c < 4; ++c) {\n                        dst[static_cast<std::size_t>(c0 + r) * rows + (r0 + c)] = transposed[r][c];\n                    }\n                }\n            } else {\n                for (int r = r0; r < rEnd; ++r) {\n                    for (int c = c0; c < cEnd; ++c) {\n                        dst[static_cast<std::size_t>(c) * rows + r] =\n                            src[static_cast<std::size_t>(r) * cols + c];\n                    }\n                }\n            }\n        }\n    }\n\n    std::cout << \"transposed:\\n\";\n    for (int r = 0; r < cols; ++r) {\n        for (int c = 0; c < rows; ++c) {\n            if (c != 0) std::cout << ' ';\n            std::cout << dst[static_cast<std::size_t>(r) * rows + c];\n        }\n        std::cout << '\\n';\n    }\n\n    const int limit = std::min(rows, cols);\n    long long diagonal = 0;\n    for (int i = 0; i < limit; ++i) {\n        diagonal += dst[static_cast<std::size_t>(i) * rows + i];\n    }\n    std::cout << \"diagonal: \" << diagonal << '\\n';\n    return 0;\n}",
      hint: "先在一张纸上画 a、b、c、d 四行，标出 vtrn1(a,b) 与 vtrn2(a,b) 的四个位置，再写 t0 到 t3。拼接时记住：dst[0] 取 t0 的低两位与 t2 的低两位；dst[1] 取 t1 与 t3 的低两位；dst[2]、dst[3] 用高两位。边缘块用 dst[c * rows + r] = src[r * cols + c]，注意 rows 是转置后的行宽。",
      success: "转置的收益来自访存顺序，不来自指令数。你已经能把「列写」变成「块内写」。下一节把条件判断也搬进 lane：用掩码消灭分支。",
      tests: [
        {
          name: "单个 4x4 块",
          stdin: "4 4\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16\n",
          expected: "transposed:\n1 5 9 13\n2 6 10 14\n3 7 11 15\n4 8 12 16\ndiagonal: 34\n"
        },
        {
          name: "5x3 边缘块",
          stdin: "5 3\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15\n",
          expected: "transposed:\n1 4 7 10 13\n2 5 8 11 14\n3 6 9 12 15\ndiagonal: 15\n"
        },
        {
          name: "单行输入",
          stdin: "1 6\n4 8 15 16 23 42\n",
          expected: "transposed:\n4\n8\n15\n16\n23\n42\ndiagonal: 4\n"
        },
        {
          name: "综合：奇数行列与负数",
          stdin: "7 5\n-3 14 15 -92 65 -35 89 79 32 -84 38 -95 88 -11 66 71 5 -35 27 62 -17 0 44 -58 19 63 -4 55 -71 8 -9 11 -25 47 3\n",
          expected: "transposed:\n-3 -35 38 71 -17 63 -9\n14 89 -95 5 0 -4 11\n15 79 88 -35 44 55 -25\n-92 32 -11 27 -58 -71 47\n65 -84 66 62 19 8 3\ndiagonal: 220\n"
        },
        {
          name: "综合：多个完整块",
          stdin: "8 8\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 51 52 53 54 55 56 57 58 59 60 61 62 63 64\n",
          expected: "transposed:\n1 9 17 25 33 41 49 57\n2 10 18 26 34 42 50 58\n3 11 19 27 35 43 51 59\n4 12 20 28 36 44 52 60\n5 13 21 29 37 45 53 61\n6 14 22 30 38 46 54 62\n7 15 23 31 39 47 55 63\n8 16 24 32 40 48 56 64\ndiagonal: 260\n"
        }
      ]
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：转置能不能原地做"
      },
      {
        type: "p",
        text: "方阵可以原地转置，但线程不安全且访存模式更差：交换 (r,c) 与 (c,r) 时，两个地址都跨行，缓存行利用率低。工程上更常见的是 out-of-place 分块转置，让读写都顺序，再用多线程按块并行。原地算法在图像处理里有价值（省一块 rows 乘 cols 的内存），但要接受额外的缓存代价，并且必须处理对角线元素只访问一次。"
      },
      {
        type: "p",
        text: "另一个常被忽略的点是写合并。转置后的写入如果一次只写 4 个字节，CPU 需要先把整个缓存行读进来再改，这叫写分配。分块让一次写满 16 个连续元素，写分配的次数就降下来了。AArch64 提供 STNP 这类非临时存储提示，但编译器与 intrinsics 的支持有限，在矩阵规模不大时收益也有限，先确保访问模式正确。"
      }
    ],
    quiz: [
      {
        q: "vtrn1q_f32(a, b) 的结果是哪一组 lane？",
        options: ["{a0, b0, a2, b2}", "{a0, a1, b0, b1}", "{a0, b0, a1, b1}", "{a0, a2, b0, b2}"],
        answer: 0,
        explanation: "vtrn1 取偶数位交错；{a0, a1, b0, b1} 是 vzip1 的低半区行为，{a0, a2, b0, b2} 是 vuzp1。"
      },
      {
        q: "4x4 分块转置主要改善了什么？",
        options: ["把列方向的跳跃写入限制在块内，降低缓存行反复换入换出", "减少了乘法次数", "让编译器自动使用 FMA", "避免了所有边界检查"],
        answer: 0,
        explanation: "转置不做算术优化，收益来自访存局部性：块内读写都落在少数连续的缓存行里。"
      }
    ],
    interview: [
      {
        q: "为什么 NEON 的 4x4 转置要两阶段，而不是一条指令完成？",
        a: "因为 vtrn 的粒度是元素对：它在两条向量之间按元素位置交错，一次只能完成 2x2 的交换。32 位元素的 4x4 转置需要先把行对 (r0,r1)、(r2,r3) 各做一次 vtrn1/vtrn2，得到四个中间向量；此时每个中间向量包含两行两列的信息，再用 vcombine 把低 64 位与高 64 位重新组合，才得到四条完整的列。硬件这样设计是为了让同一条指令也能服务 8 位、16 位、64 位元素，粒度统一为元素对。理解这一点，写 8x8（用 64 位元素）或 16x16（用 8 位元素）的转置时就能举一反三。"
      },
      {
        q: "AoS 转 SoA 在端侧推理中什么时候值得做？",
        a: "当同一块数据会被反复按通道访问，且每次访问都跨越 stride 时值得。例如 RGB 图像做逐通道归一化，AoS 布局下每条 lane 拿到的是 R、G、B、R，需要 vld3 解交错；如果后续还有多个逐通道算子，先转成 SoA 可以省掉每次的 vld3。判断标准是「转换一次、复用多少次」：只用一个算子就结束，转换成本可能超过收益；有 3 个以上逐通道算子，或者数据要驻留多帧，转换就划算。转换本身也要分块、顺序读写，否则省下的算子时间会被转置吃掉。"
      }
    ]
  },
  {
    id: "simd-mask",
    trackId: "android",
    module: "Native 性能基础",
    title: "SIMD 掩码：比较、选择与安全尾块",
    subtitle: "向量里没有 if，只有一条条全 0 或全 1 的掩码。",
    difficulty: 3,
    minutes: 31,
    tags: ["NEON", "掩码", "vbsl", "尾块", "ReLU"],
    objectives: [
      "说清 NEON 比较指令产生的掩码位模式，以及它为什么不是 bool",
      "用比较加按位选择把条件写成无分支的 lane 运算",
      "为不足一个向量的尾块设计安全策略，保证不越界也不漏算"
    ],
    concepts: [
      {
        type: "p",
        text: "SIMD 的 lane 不能各自跳转。条件执行在向量里被改写成两步：先比较，得到每条 lane 全 0 或全 1 的掩码；再用掩码按位选择。这样所有 lane 都执行同一条指令，代价从分支预测失败变成几次按位运算。对 ReLU、clamp、量化饱和这类逐元素条件，这是最自然的写法。"
      },
      {
        type: "code",
        title: "比较加选择实现 ReLU",
        code: "float32x4_t relu(float32x4_t x) {\n    const float32x4_t zero = vdupq_n_f32(0.0f);\n    const uint32x4_t positive = vcgtq_f32(x, zero);  // x > 0 的 lane 全 1\n    return vbslq_f32(positive, x, zero);\n}"
      },
      {
        type: "h",
        text: "掩码的每一位都是全 1 或全 0"
      },
      {
        type: "p",
        text: "32 位比较的结果不是 1 或 0，而是 0xFFFFFFFF 或 0x00000000；16 位元素对应 0xFFFF，8 位对应 0xFF。这样掩码可以直接参与按位与、或、异或，也可以喂给 vbsl（bitwise select）。如果你把掩码当整数 1 用，就会得到「与 1 相与」而不是「选择」，这是手写 intrinsics 最常见的错误之一。"
      },
      {
        type: "table",
        headers: ["指令", "语义", "注意"],
        rows: [
          ["vcgtq_f32", "大于比较，产生 uint32x4_t 掩码", "比较是严格大于"],
          ["vcgeq_f32", "大于等于比较", "边界值要单独测"],
          ["vceqq_f32", "相等比较", "NaN 与任何值都不相等"],
          ["vbslq_f32", "按位选择 mask ? a : b", "掩码必须全 0 或全 1"]
        ]
      },
      {
        type: "p",
        text: "NEON 没有 x86 的 movemask 单指令。要把掩码收成一个整数，常见做法是用 vshrn 把 32 位掩码逐级右移打包成每 lane 一个 0xFF 的字节向量，再用 vget_lane 读取；或者直接对掩码做 vaddvq 计数。需要精确位图时，也可以给每条 lane 乘一个权重再横向求和。选哪种取决于后面要拿这个整数做什么：只是判断「有没有命中」，用 vmaxvq 更快。"
      },
      {
        type: "h",
        text: "尾块是掩码最容易出错的地方"
      },
      {
        type: "p",
        text: "一次加载 8 个元素，但数组只剩 5 个，直接加载会越界读。NEON 没有 SVE 那种按 lane 抑制 fault 的掩码加载，所以尾块只有三种稳妥做法：标量收尾；把指针回退到最后一个完整向量，重叠处理（要求写入幂等）；或者把不足的 lane 填成中性值，但只对有效 lane 生成掩码，并且只写回有效 lane。第三种最接近「掩码」的直觉，也最容易写错写回边界。"
      },
      {
        type: "code",
        title: "有效 lane 掩码与安全写回",
        code: "for (int base = 0; base < n; base += 8) {\n    const int remaining = n - base;              // 1..8\n    const unsigned valid =\n        remaining >= 8 ? 0xFFu : ((1u << remaining) - 1u);\n    // 只有 valid 里为 1 的 lane 参与比较与写回\n}"
      },
      {
        type: "callout",
        tone: "warn",
        title: "掩码宽度必须与元素宽度一致",
        text: "用 32 位比较得到的掩码去选择 8 位数据，低 8 位全 1 看起来「碰巧」能用，但一旦改为按位与或与其它掩码合并，就会污染相邻 lane。让掩码类型跟随元素类型：uint8x16_t 配 uint8x16_t，uint32x4_t 配 uint32x4_t。"
      },
      {
        type: "h",
        text: "分支、掩码与 max 的取舍"
      },
      {
        type: "p",
        text: "不是所有条件都值得掩码化。ReLU 可以用 vmaxq_f32(x, zero) 一条指令完成，比比较加选择更便宜；clamp 可以用 vminq 加 vmaxq。只有当条件不是简单的单调函数（例如「绝对值大于阈值才保留」）时，掩码才明显占优。另一方面，数据高度可预测时，标量分支可能比掩码更快；掩码的优势在于无分支、可向量化，而不是任何情况下都更快。"
      },
      {
        type: "p",
        text: "掩码还常用于安全的内存访问策略：先算有效掩码，再决定哪些 lane 可以写。GPU 的 predicate、AVX-512 的 mask 寄存器、SVE 的 p 寄存器都是同一思想的硬件化。理解「掩码是数据，不是控制流」，是读懂这些架构文档的关键。"
      }
    ],
    exercise: {
      title: "8 lane 掩码筛选与计数",
      brief: "模拟 NEON 的逐 lane 比较：每 8 个元素为一个块，对每条有效 lane 判断 value 是否严格大于 threshold，命中的 lane 在掩码中置位，同时累加命中值的和与个数。最后一块可能不足 8 个元素，无效 lane 既不参与比较，也不能被写进掩码，这正是尾块掩码要守住的边界。",
      requirements: [
        "读取 n、threshold，再读 n 个整数",
        "每 8 个元素为一块，第 lane 位对应块内第 lane 个元素，位 0 是最低有效位",
        "只有 index 小于 n 的 lane 参与比较；命中条件为严格大于 threshold",
        "掩码用两位小写十六进制输出（不足两位补 0），块之间以单个空格分隔",
        "输出 masks:、sum:、count: 三行；sum 与 count 只统计命中的元素；没有块时 masks: 后面不输出内容"
      ],
      starter: "#include <cstddef>\n#include <cstdint>\n#include <iomanip>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int n = 0;\n    int threshold = 0;\n    if (!(std::cin >> n >> threshold)) return 0;\n\n    std::vector<int> values(static_cast<std::size_t>(n));\n    for (int& value : values) std::cin >> value;\n\n    std::uint64_t sum = 0;\n    int count = 0;\n    std::vector<unsigned> masks;\n    constexpr int kLanes = 8;\n\n    for (int base = 0; base < n; base += kLanes) {\n        unsigned mask = 0;\n        for (int lane = 0; lane < kLanes; ++lane) {\n            // TODO: 只处理 index < n 的 lane；index 命中时置位、累加 sum、递增 count\n        }\n        masks.push_back(mask);\n    }\n\n    std::cout << \"masks:\";\n    for (unsigned mask : masks) {\n        std::cout << ' ' << std::hex << std::setw(2) << std::setfill('0') << mask\n                  << std::dec << std::setfill(' ');\n    }\n    std::cout << '\\n';\n    std::cout << \"sum: \" << sum << '\\n';\n    std::cout << \"count: \" << count << '\\n';\n    return 0;\n}",
      solution: "#include <cstddef>\n#include <cstdint>\n#include <iomanip>\n#include <iostream>\n#include <vector>\n\nint main() {\n    int n = 0;\n    int threshold = 0;\n    if (!(std::cin >> n >> threshold)) return 0;\n\n    std::vector<int> values(static_cast<std::size_t>(n));\n    for (int& value : values) std::cin >> value;\n\n    std::uint64_t sum = 0;\n    int count = 0;\n    std::vector<unsigned> masks;\n    constexpr int kLanes = 8;\n\n    for (int base = 0; base < n; base += kLanes) {\n        unsigned mask = 0;\n        for (int lane = 0; lane < kLanes; ++lane) {\n            const int index = base + lane;\n            if (index >= n) break;  // 尾部无效 lane 不参与比较，也不会被写入掩码\n            if (values[static_cast<std::size_t>(index)] > threshold) {\n                mask |= (1u << lane);\n                sum += static_cast<std::uint64_t>(values[static_cast<std::size_t>(index)]);\n                ++count;\n            }\n        }\n        masks.push_back(mask);\n    }\n\n    std::cout << \"masks:\";\n    for (unsigned mask : masks) {\n        std::cout << ' ' << std::hex << std::setw(2) << std::setfill('0') << mask\n                  << std::dec << std::setfill(' ');\n    }\n    std::cout << '\\n';\n    std::cout << \"sum: \" << sum << '\\n';\n    std::cout << \"count: \" << count << '\\n';\n    return 0;\n}",
      hint: "外层 base 每次加 8，内层 lane 从 0 到 7；先判断 base 加 lane 是否小于 n，再比较。掩码用 1u 左移 lane 置位，不要用累加。输出十六进制时先切到 std::hex，再用 std::setw(2) 与 std::setfill('0')，最后恢复 std::dec，否则后面的 sum 与 count 也会变成十六进制。",
      success: "你已经把条件变成了数据，也守住了尾块边界。三节下来，FMA、转置、掩码正好对应端侧内核的三件事：算得快、取得顺、写得安全。",
      tests: [
        {
          name: "全命中",
          stdin: "8 0\n1 2 3 4 5 6 7 8\n",
          expected: "masks: ff\nsum: 36\ncount: 8\n"
        },
        {
          name: "高位命中",
          stdin: "8 5\n1 2 3 4 5 6 7 8\n",
          expected: "masks: e0\nsum: 21\ncount: 3\n"
        },
        {
          name: "不完整块",
          stdin: "5 2\n1 3 2 4 0\n",
          expected: "masks: 0a\nsum: 7\ncount: 2\n"
        },
        {
          name: "综合：负阈值与两个块",
          stdin: "13 -1\n-5 -1 0 3 -2 7 7 -3 4 5 -8 9 2\n",
          expected: "masks: 6c 1b\nsum: 37\ncount: 8\n"
        },
        {
          name: "综合：阈值边界与单元素尾块",
          stdin: "9 10\n11 10 12 9 20 10 10 -1 30\n",
          expected: "masks: 15 01\nsum: 73\ncount: 4\n"
        }
      ]
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么 NEON 没有 movemask"
      },
      {
        type: "p",
        text: "x86 的 movemask 是一条专门把向量最高位收集成整数的指令，NEON 没有对应物，因为 NEON 的设计更倾向「留在向量域」：比较、选择、归约都有向量指令，不需要把结果搬到通用寄存器再搬回来。确实需要位图时，可以用 vshrn 把 0xFFFF 或 0x0000 压成 0xFF 或 0x00，再按字节读；或者用 vaddvq 配合权重做位权求和。如果只是判断「这一块有没有命中」，vmaxvq 比构造位图更快：把掩码与 1 相与后横向求最大值，非零即命中。代价都是额外的一到两条指令，所以要先问自己：这个整数是给谁用的？"
      },
      {
        type: "callout",
        tone: "tip",
        title: "尾块优先考虑重叠加载",
        text: "当写回是幂等的（例如 ReLU、缩放），尾块可以把起始位置回退到 n - 8，重新处理最后 8 个元素。这样不需要掩码写回，也不会越界，代价是重复计算最多 7 个元素。图像与张量内核里这通常比分支收尾更快，但前提是重复写不会改变结果。"
      }
    ],
    quiz: [
      {
        q: "NEON 的 32 位比较指令在条件成立时产生什么？",
        options: ["0xFFFFFFFF", "整数 1", "0x00000001", "一个布尔值 true"],
        answer: 0,
        explanation: "比较按 lane 生成全 1 或全 0 的掩码，32 位元素对应 0xFFFFFFFF；它可以直接参与按位运算和 vbsl。"
      },
      {
        q: "尾块不足 8 个元素时，哪种做法是安全的？",
        options: [
          "只对有效 lane 生成掩码并只写回有效 lane",
          "读满 8 个再丢弃越界结果",
          "把所有无效 lane 的比较结果当成 true",
          "无条件写满 8 个元素，反正后面会覆盖"
        ],
        answer: 0,
        explanation: "越界读在页边界可能直接崩溃；越界写会破坏相邻数据。有效 lane 掩码加标量或重叠处理，才是可移植的尾块策略。"
      }
    ],
    interview: [
      {
        q: "掩码选择与标量分支，性能差异从哪里来？",
        a: "标量分支的代价取决于可预测性：模式规律时分支预测几乎免费，随机时一次失败可能损失十几到几十个周期。掩码选择把控制依赖变成数据依赖，所有 lane 都执行同样的指令，没有预测失败，但代价是无论如何都要算一遍两个分支的值，并且多出比较与选择指令。所以数据随机、分支难预测时掩码优势明显；数据高度可预测、或者两个分支的计算量极不对称时，分支反而更快。向量化还会带来加载与写回的固定开销，元素很少时也不划算。结论要靠测量，而不是「无分支一定更快」的教条。"
      },
      {
        q: "如果让你给一个 int8 量化算子加 ReLU 与 clamp，你会怎么写？",
        a: "先确认数据布局与尾块策略，再选指令。int8 上 ReLU 就是 vmaxq_s8(x, zero)，clamp 是 vmaxq_s8 再 vminq_s8，两条指令完成，不需要掩码；如果是「绝对值超过阈值才保留」这种非单调条件，才用 vcgtq_s8 生成掩码再 vbslq_s8。累加时注意用 vmovl 提升到 int16 或 int32，避免 8 位溢出。尾块用标量或重叠处理，写回严格限制在有效范围内。最后在目标机型上对比掩码版与 max/min 版的周期数，别假设指令越少越快。"
      }
    ]
  }
];
