// 扩展章节：Android NDK 的深水区。
// 六个课时分别覆盖 NEON 内核、构建系统、JNI 缓冲区、native 线程、
// native 内存与性能剖析。所有练习都是 x86 Linux 上可运行的 C++ 模拟，
// 真实 Android 实现见每个课时的概念代码。
export const ANDROID_EXTENDED_LESSONS = [
  {
    id: "neon-intrinsics",
    trackId: "android",
    order: 0,
    chapter: "扩展 01 / NEON 内核",
    title: "NEON intrinsics：从 lane 到内核",
    subtitle: "把一条 128 位指令写对，比写出一条更快的指令更难。",
    difficulty: 3,
    minutes: 42,
    tags: ["NEON", "intrinsics", "arm64", "向量化"],
    objectives: [
      "说清 NEON 寄存器、lane 与类型后缀之间的对应关系",
      "用加载、加宽乘加、横向归约三段式写出向量内核",
      "处理尾部与越界，并解释多累加器为什么能提升吞吐",
      "在运行时检测 CPU 特性并分发到不同内核",
    ],
    concepts: [
      {
        type: "p",
        text: "NEON 是 ARM 的 SIMD 扩展。在 AArch64 上它是架构基线的一部分：编译器和系统都假定它存在，__ARM_NEON 恒为真，32 个 128 位向量寄存器 v0–v31 全部可寻址。AArch32 时代 NEON 是可选项，寄存器还分 D（64 位）与 Q（128 位）两套视图，这段历史正是很多兼容代码里条件编译的来源。128 位并不神秘：它只是把 16 个 int8、8 个 int16、4 个 int32 或 4 个 float32 装进同一个寄存器，让一条指令同时对它们做同样的操作。",
      },
      {
        type: "h",
        text: "寄存器、lane 与类型后缀",
      },
      {
        type: "p",
        text: "lane 是同一个寄存器在某一种视图下的编号通道。int16x8_t 表示 8 条 16 位 lane；它的低 64 位可以当成 int16x4_t 来读，这不是拷贝，而是换一种类型解释同一份位模式，在汇编里通常不产生任何指令。vget_low_s16 与 vget_high_s16 只是把寄存器一分为二，vcombine_s16 再把两块拼回去。理解这一点，才能解释为什么「拆成低半和高半分别乘加」不会带来额外内存访问，也才能看懂编译器生成的汇编为什么比你想象的短。在 AArch64 上，q 寄存器就是完整的 128 位视图，d 寄存器只是它的低 64 位别名；vaddq_s16 与 vadd_s16 编译出来常常只是同一条指令的两种写法，区别只在编译器如何看待数据宽度。把「寄存器是位容器、类型是解释方式」这句话记住，后面所有 intrinsic 都能对上号：真正的数据搬运只发生在 load/store 与跨 lane 的重排指令（vtrn、vzip、vuzp）上，而不是类型转换上。",
      },
      {
        type: "p",
        text: "intrinsics 的命名几乎是自解释的：v + 操作 + q（可选，表示 128 位）+ 类型后缀。vaddq_s16 是 8 条有符号 16 位 lane 相加；s 表示 signed，u 表示 unsigned，f 表示浮点。真正需要记住的是几个词根：mul 是乘，mull 是乘并加宽（long），mlal 是乘加并加宽，adal 是加并加宽，padal 是先成对相加再累加，maxv 是跨 lane 求最大值。把词根和数据类型宽度一起记，比背 API 表可靠得多。",
      },
      {
        type: "table",
        headers: ["intrinsic", "语义", "结果类型"],
        rows: [
          ["vaddq_s16", "8 条 int16 lane 逐元素相加", "int16x8_t"],
          ["vmull_s16", "低 4 条 int16 相乘，结果加宽", "int32x4_t"],
          ["vmlal_s16", "加宽乘加，累加到 int32x4", "int32x4_t"],
          ["vpadalq_s16", "相邻两条 int16 相加后累加到 int32", "int32x4_t"],
          ["vmaxvq_s16", "8 条 lane 的横向最大值（AArch64）", "int16_t"],
        ],
      },
      {
        type: "h",
        text: "加载、加宽、累加：内核的三段式",
      },
      {
        type: "code",
        title: "int16 点积：vld1q + vmlal + vaddvq",
        code: `#if defined(__ARM_NEON)
#include <arm_neon.h>
#include <cstdint>

std::int32_t dot_s16(const std::int16_t* a, const std::int16_t* b, int n) {
    int32x4_t acc = vdupq_n_s32(0);
    int i = 0;
    for (; i + 8 <= n; i += 8) {
        int16x8_t va = vld1q_s16(a + i);
        int16x8_t vb = vld1q_s16(b + i);
        int16x4_t alo = vget_low_s16(va), blo = vget_low_s16(vb);
        int16x4_t ahi = vget_high_s16(va), bhi = vget_high_s16(vb);
        acc = vmlal_s16(acc, alo, blo);   // 低 4 条：乘加并加宽
        acc = vmlal_s16(acc, ahi, bhi);   // 高 4 条
    }
    std::int32_t total = vaddvq_s32(acc); // 横向求和，仅 AArch64
    for (; i < n; ++i) {
        total += static_cast<std::int32_t>(a[i]) * b[i];
    }
    return total;
}
#endif`,
      },
      {
        type: "p",
        text: "为什么 int16 点积必须先 vmull 再累加？两个 int16 相乘最大约 1.07e9，已经接近 int32 上限，而累加会立刻溢出 int16。vmull 把乘积放进 32 位，vmlal 把「乘 + 加」合成一条指令，acc 始终是 int32x4_t。这里还有一个面试常问的细节：vmlal 对 acc 存在读后写依赖，单累加器时每条指令都要等上一条的结果，吞吐被延迟卡住；把循环展开成 4 个独立累加器、最后再合并，才能吃满流水线。另一个容易被忽略的点是饱和与回绕：NEON 的普通整数加法是回绕，不会帮你检测溢出，需要饱和语义时必须显式使用 vqaddq_s16 这类带 q 前缀的饱和指令。量化推理里的溢出往往不崩溃，只是结果悄悄错掉，这也是工程上坚持用 int32 累加、最后再做 requantization，而不是让 int16 一路加到底的原因。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "尾部与越界",
        text: "每 8 个元素一组的循环结束后，剩下 0 到 7 个元素必须用标量处理。绝不能用 vld1q 多读一整块再把多余 lane 丢掉：越界读一旦跨过页边界就会触发 SIGSEGV，ASan 也会直接报 heap-buffer-overflow。更隐蔽的是，编译器可能把「多读一点」合并成更宽的访问，让原本擦边安全的代码变得不安全。",
      },
      {
        type: "h",
        text: "运行时特性检测与内核分发",
      },
      {
        type: "p",
        text: "编译期的 __ARM_NEON 只说明「这个 ABI 允许 NEON」，并不说明「这台设备支持 dotprod 或 i8mm」。armv7 上 NEON 本身都是可选的，必须运行时判断。arm64 上可以用 getauxval(AT_HWCAP) 检查 HWCAP_ASIMDDP、HWCAP_ASIMDI8MM 等位，也可以用 NDK 的 cpu-features（android_getCpuFeatures 配合 ANDROID_CPU_ARM64_FEATURE_DOTPROD）。这些宏在不同 NDK 版本里出现的时间不一致，老 sysroot 需要自己补定义。工程上的分发策略通常是「基线内核 + 可选专用内核 + 启动时选一次函数指针」，把判断结果缓存起来，不要在每次调用里重复查询。分发的代价也要算清楚：一次间接调用通常无法内联，热点内核若每次只处理几十个元素，函数指针的开销可能吃掉向量化收益；实践里把选择放在初始化阶段，把批大小调大到间接调用可以忽略。",
      },
      {
        type: "code",
        title: "用 getauxval 选择内核",
        code: `#include <sys/auxv.h>
#include <cstdint>

// 老 sysroot 里可能没有这个宏，这里给出 AArch64 的位定义
#ifndef HWCAP_ASIMDDP
#define HWCAP_ASIMDDP (1UL << 20)
#endif

bool has_dotprod() {
    return (getauxval(AT_HWCAP) & HWCAP_ASIMDDP) != 0;
}

using DotFn = std::int32_t (*)(const std::int8_t*, const std::int8_t*, int);

// 两个实现放在不同的翻译单元里，各自用 target 属性编译
std::int32_t dot_i8_baseline(const std::int8_t* a, const std::int8_t* b, int n);
std::int32_t dot_i8_dotprod(const std::int8_t* a, const std::int8_t* b, int n);

DotFn pick_kernel() {
    static const DotFn fn = has_dotprod() ? &dot_i8_dotprod : &dot_i8_baseline;
    return fn;
}`,
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：编译器已经会向量化，为什么还手写" },
      {
        type: "p",
        text: "先看证据再决定。clang -O2 -Rpass=loop-vectorize -Rpass-missed=loop-vectorize 会打印每个循环的向量化结果和失败原因：可能是别名、未知的 trip count、循环内有函数调用，或者浮点归约不敢重排。常见修复是加 __restrict 声明不重叠、把「整块 + 尾部」拆成两个循环、把分支改成掩码选择。只有自动向量化确实做不到（比如需要 dotprod、i8mm，或者必须精确控制累加顺序）时，手写 intrinsics 才划算。还有一个现实约束：intrinsics 的可移植性差，同一段代码在 armv7 与 arm64 上往往要写两套；如果算法本身能被编译器识别，优先写「干净」的标量代码，把 intrinsics 留给真正的热点。",
      },
      {
        type: "code",
        title: "让编译器看见可向量化的形状",
        code: `void scale(float* __restrict dst, const float* __restrict src, int n) {
    for (int i = 0; i < n; ++i) dst[i] = src[i] * 2.0f;
}

// 查看向量化结果与失败原因
// clang++ -O2 -Rpass=loop-vectorize -Rpass-missed=loop-vectorize \\
//     -c kernel.cpp -o kernel.o`,
      },
      {
        type: "table",
        headers: ["现象", "常见原因", "验证手段"],
        rows: [
          ["加速比远低于理论值", "受内存带宽或尾部占比限制", "simpleperf stat 看 cycles 与 cache-misses"],
          ["加了 intrinsics 反而更慢", "小尺寸开销、寄存器溢出、尾部太重", "固定输入规模做 A/B，重复取中位数"],
          ["结果与标量版本不一致", "累加顺序改变导致浮点舍入差异", "改用整数域，或明确记录容差"],
          ["只在部分设备崩溃", "用了未检测的扩展指令", "getauxval 检查并保留基线路径"],
        ],
      },
      {
        type: "p",
        text: "测量向量内核时，先固定输入规模与数据分布，再比较三个数字：每元素指令数、每元素周期数、端到端时间。前两个可以用 simpleperf stat 的 cycles / instructions 除以元素数得到，最后一个是用户真正感知的。三者不一致时，瓶颈通常已经转移到内存带宽、尾部处理或调用开销上，这时继续加指令级优化是徒劳的。还要专门测小尺寸：n 小于一个向量宽度时，NEON 版本常因为分支判断与尾部处理比标量还慢，工程上应在这种尺寸直接走标量路径。每次 A/B 至少重复五轮取中位数，并记录设备温度与当前频率，否则「快了一点」很可能只是这一轮还没降频。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "面试里最有说服力的表述",
        text: "不是「我用了 NEON」，而是「我测到这段占 62% 的 CPU 时间，标量版本每元素约 3 条指令，向量化后降到约 1/5，但端到端只快了 1.3 倍，因为剩下的是内存带宽」。把收益、上限和测量条件一起讲，才像做过工程的人。",
      },
    ],
    interview: [
      {
        q: "为什么点积的累加器要用 int32x4_t，而不是 int16x8_t？",
        a: "两个 int16 相乘最大约 1.07e9，已经超出 int16 范围，累加更是立刻溢出。vmlal 把乘积加宽后累加进 32 位 lane，既保住精度也保住动态范围。真实量化卷积还要求 int32 累加后再做 requantization，所以 32 位是惯例下限。",
      },
      {
        q: "设备不支持 dotprod 时，你的专用内核如何保证不会执行到那条指令？",
        a: "分发层用 getauxval(AT_HWCAP) 或 cpu-features 读一次特性位，把选择结果缓存成函数指针；专用内核单独编译并打 target 属性，基线内核里根本不出现该指令。即使系统镜像禁用了该特性，也只会走基线路径，不会触发 SIGILL。",
      },
    ],
    quiz: [
      {
        q: "vmull_s16 的结果类型是什么？",
        options: ["int16x8_t", "int64x2_t", "int32x4_t", "int8x16_t"],
        answer: 2,
        explanation:
          "mull 表示 multiply long：两条 int16 相乘后结果加宽到 32 位，4 条 lane 组成 int32x4_t，从而避免 16 位溢出。",
      },
      {
        q: "要在运行时判断设备是否支持 dotprod，最可靠的做法是？",
        options: [
          "检查 __ARM_NEON 宏是否定义",
          "读 getauxval(AT_HWCAP) 的 ASIMDDP 位，或用 cpu-features 查 DOTPROD",
          "根据 Android 版本号推断",
          "直接执行 dotprod 指令并捕获 SIGILL",
        ],
        answer: 1,
        explanation:
          "__ARM_NEON 只说明 ABI 允许 NEON；具体扩展必须查运行时特性位。靠版本推断不可靠，捕获 SIGILL 则是拿崩溃做检测。",
      },
    ],
    exercise: {
      title: "模拟 8 lane 乘加与横向归约",
      brief:
        "浏览器沙箱是 x86 Linux，既没有 arm_neon.h 也不能跑 NDK，所以这里用纯 C++ 模拟同样的 lane 语义：把数据按 8 个一组喂给 8 条 int32 累加器（等价于两个 int32x4_t），再做横向求和与横向最大值。真实的 NEON 写法见上文 dot_s16 代码块。",
      requirements: [
        "读取 n，再读 n 个 a 值与 n 个 b 值",
        "每 8 个元素为一组，第 lane 条累加器加上 a[i+lane] * b[i+lane]",
        "不足 8 个的尾部用标量求和，只计入 dot，不影响 lanes 与 hmax",
        "输出 lanes: 后跟 8 个累加值，再输出 dot: 与 hmax: 两行",
        "hmax 是 8 条 lane 的最大值；n 小于 8 时 lanes 全为 0、hmax 为 0",
      ],
      starter: `#include <iostream>
#include <vector>
#include <cstdint>
#include <algorithm>

// 模拟 8 条 int32 lane 的累加器
struct LaneAccumulator {
    std::int64_t lanes[8] = {0, 0, 0, 0, 0, 0, 0, 0};

    // TODO: 把 a[i .. i+8) 与 b[i .. i+8) 的乘积加到 8 条 lane 上
    void multiplyAdd(const std::vector<std::int32_t>& a,
                     const std::vector<std::int32_t>& b, int i) {
        (void)a;
        (void)b;
        (void)i;
    }

    // TODO: 横向求和，等价于 vaddvq_s32
    std::int64_t horizontalSum() const { return 0; }

    // TODO: 横向最大值，等价于 vmaxvq_s32
    std::int64_t horizontalMax() const { return 0; }
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::int32_t> a(n), b(n);
    for (auto& value : a) std::cin >> value;
    for (auto& value : b) std::cin >> value;

    LaneAccumulator acc;
    int i = 0;
    for (; i + 8 <= n; i += 8) acc.multiplyAdd(a, b, i);

    std::int64_t tail = 0;
    for (; i < n; ++i) tail += static_cast<std::int64_t>(a[i]) * b[i];

    std::cout << "lanes:";
    for (int lane = 0; lane < 8; ++lane) std::cout << ' ' << acc.lanes[lane];
    std::cout << '\\n';
    std::cout << "dot: " << tail + acc.horizontalSum() << '\\n';
    std::cout << "hmax: " << acc.horizontalMax() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <cstdint>
#include <algorithm>

struct LaneAccumulator {
    std::int64_t lanes[8] = {0, 0, 0, 0, 0, 0, 0, 0};

    void multiplyAdd(const std::vector<std::int32_t>& a,
                     const std::vector<std::int32_t>& b, int i) {
        for (int lane = 0; lane < 8; ++lane) {
            lanes[lane] += static_cast<std::int64_t>(a[i + lane]) * b[i + lane];
        }
    }

    std::int64_t horizontalSum() const {
        std::int64_t total = 0;
        for (int lane = 0; lane < 8; ++lane) total += lanes[lane];
        return total;
    }

    std::int64_t horizontalMax() const {
        std::int64_t best = lanes[0];
        for (int lane = 1; lane < 8; ++lane) best = std::max(best, lanes[lane]);
        return best;
    }
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::int32_t> a(n), b(n);
    for (auto& value : a) std::cin >> value;
    for (auto& value : b) std::cin >> value;

    LaneAccumulator acc;
    int i = 0;
    for (; i + 8 <= n; i += 8) acc.multiplyAdd(a, b, i);

    std::int64_t tail = 0;
    for (; i < n; ++i) tail += static_cast<std::int64_t>(a[i]) * b[i];

    std::cout << "lanes:";
    for (int lane = 0; lane < 8; ++lane) std::cout << ' ' << acc.lanes[lane];
    std::cout << '\\n';
    std::cout << "dot: " << tail + acc.horizontalSum() << '\\n';
    std::cout << "hmax: " << acc.horizontalMax() << '\\n';
    return 0;
}`,
      hint: "外层 i 每次前进 8，内层把 a[i+lane]*b[i+lane] 加到 lanes[lane]。注意尾部循环复用同一个 i，尾部只累加到 tail，不碰 lanes。",
      success: "你已经把向量内核的骨架拆成了可测试的三段。下一步不是写更多指令，而是把它正确地装进 Android 工程：Gradle、CMake 与 ABI。",
      tests: [
        {
          name: "不足一组（纯尾部）",
          stdin: "5\n1 2 3 4 5\n1 2 3 4 5\n",
          expected: "lanes: 0 0 0 0 0 0 0 0\ndot: 55\nhmax: 0\n",
        },
        {
          name: "一组加三元素尾部",
          stdin: "11\n1 2 3 4 5 6 7 8 9 10 11\n2 3 4 5 6 7 8 9 10 11 12\n",
          expected: "lanes: 2 6 12 20 30 42 56 72\ndot: 572\nhmax: 72\n",
        },
        {
          name: "负值 lane",
          stdin: "8\n-2 -2 -2 -2 -2 -2 -2 -2\n3 3 3 3 3 3 3 3\n",
          expected: "lanes: -6 -6 -6 -6 -6 -6 -6 -6\ndot: -48\nhmax: -6\n",
        },
      ],
    },
  },
  {
    id: "android-build",
    trackId: "android",
    order: 0,
    chapter: "扩展 02 / 构建与打包",
    title: "Gradle、CMake 与 ABI 打包",
    subtitle: "构建配置错一格，崩溃现场就出现在用户手机上。",
    difficulty: 2,
    minutes: 38,
    tags: ["Gradle", "CMake", "ABI", "16KB page"],
    objectives: [
      "描述 AGP 从 Gradle 到 CMake 再到 Ninja 的调用链",
      "区分 abiFilters 过滤与 ABI splits 拆分",
      "解释 c++_shared 与 c++_static 的取舍",
      "检查 .so 的 16 KB 页对齐与符号剥离配置",
    ],
    concepts: [
      {
        type: "p",
        text: "把 C++ 编译进 APK，要经过一条比桌面更长的链路：Gradle 读取 build.gradle.kts，AGP 为每个 ABI 调起 CMake，CMake 用 NDK 的 toolchain 文件生成 Ninja 工程，最后由 Clang 交叉编译出 .so，再由 AGP 打包进 APK 或 AAB。这条链路上任何一环配置错，症状都很像：UnsatisfiedLinkError、dlopen failed、或者只有 32 位设备崩溃。AGP、Gradle、CMake、NDK 四个版本之间存在兼容矩阵：AGP 8.x 要求较新的 Gradle 与 JDK，NDK 版本又决定 16 KB 对齐的默认行为。升级时应该一次只动一个版本，并保留一台能复现问题的真机。",
      },
      {
        type: "p",
        text: "每个 ABI 有独立的 build 目录，CMake 缓存不共享。这意味着 abiFilters 里多一个 ABI，构建时间几乎翻倍；也意味着不要在不同 ABI 之间复用 CMakeCache.txt。ANDROID_PLATFORM（或 CMAKE_SYSTEM_VERSION）决定 __ANDROID_API__ 和可用的系统 API，必须与 minSdk 对齐，否则会出现「编译时能用、旧设备运行时缺符号」的经典问题。另外，CMake 的配置阶段本身就要探测编译器与 sysroot，每次 clean build 都会花掉几十秒；开启 ccache 或复用 Ninja 的依赖图，能明显缩短增量构建。把 ANDROID_PLATFORM 写死成比 minSdk 更高的值，是很多「老设备 dlopen 失败」的根因。",
      },
      {
        type: "h",
        text: "abiFilters、splits 与真实产物",
      },
      {
        type: "p",
        text: "abiFilters 是过滤：告诉构建系统只为这些 ABI 生成 .so。splits.abi 是拆分：为每个 ABI 生成独立的 APK，用户下载的包只带自己需要的架构。AAB 默认就按 ABI 拆分并由 Play 下发，不需要手写 splits。注意两者的语义差别：过滤不改变单包结构，拆分改变产物数量与体积。另一个常见坑是第三方 AAR 自带的 .so：如果你的 abiFilters 只保留 arm64-v8a，而某个依赖只有 armeabi-v7a，运行时就会在对应设备上找不到库。另外要记住 Play 的 64 位要求：新提交的应用必须提供 64 位版本，只保留 armeabi-v7a 会被拒；反过来只保留 arm64-v8a 就等于放弃 32 位设备，取决于用户分布。abiFilters 的集合还会影响构建缓存与 CI 时长，通常只在发布流水线上保留全量 ABI，日常开发只编当前测试机的那一个。",
      },
      {
        type: "code",
        title: "build.gradle.kts 的关键配置",
        code: `android {
    ndkVersion = "27.2.12479018"
    compileSdk = 35

    defaultConfig {
        minSdk = 24
        externalNativeBuild {
            cmake {
                arguments += listOf("-DANDROID_STL=c++_shared")
                cppFlags += listOf("-std=c++20", "-O2")
            }
        }
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }
    }

    externalNativeBuild {
        cmake { path = file("src/main/cpp/CMakeLists.txt") }
    }

    packaging {
        jniLibs { useLegacyPackaging = false }
    }
}`,
      },
      {
        type: "table",
        headers: ["需求", "配置", "产物"],
        rows: [
          ["只支持 64 位", "abiFilters 只保留 arm64-v8a", "单 APK，只含 arm64 的 .so"],
          ["按 ABI 出多个 APK", "splits.abi { include(...) }", "每个 ABI 一个 APK"],
          ["上架 Play", "AAB，默认按 ABI 拆分", "Play 生成并下发 split"],
          ["引用预编译库", "jniLibs/abi/ 或 prefab", "原样打包，需自行保证对齐"],
        ],
      },
      {
        type: "h",
        text: "STL：一个进程只能有一份 libc++ 状态",
      },
      {
        type: "p",
        text: "NDK 提供 c++_static 与 c++_shared。静态链接把 libc++ 复制进每个 .so，好处是没有额外依赖，坏处是当两个 .so 都静态链接时，进程里存在两份 STL 状态：两套 operator new/delete、两套异常与 RTTI 实现、两套 locale。跨库传递 std::string 或抛出异常时，内存可能由 A 库的分配器分配、由 B 库的分配器释放，直接崩溃。只要存在多个 native 库互相传递 C++ 对象，就应该统一用 c++_shared，并确保 libc++_shared.so 被打进 APK——AGP 会自动处理，但手动拷贝 jniLibs 时要自己带上。另外，c++_shared 的版本必须与 NDK 匹配，不能把不同 NDK 编译出的 libc++_shared.so 混用；AAR 里自带的 STL 也要在 packaging 阶段去重，否则会出现两份同名库，最终加载哪一份取决于打包顺序。",
      },
      {
        type: "p",
        text: "打包 .so 有两条路径：externalNativeBuild 的输出由 AGP 自动收集；预编译库则放进 src/main/jniLibs/<abi>/。从 Android 6 起，系统可以不解压 APK 里的 .so 而直接 mmap，这要求文件不压缩且按页对齐（zipalign -p 4）。useLegacyPackaging = true 会退回「安装时解压到 lib 目录」的老行为，体积变大、安装变慢，一般不建议。用 packaging { jniLibs { pickFirsts += ... } } 处理重复库，但在 pickFirst 之前先搞清楚为什么会有两份。还有两条容易踩的规则：.so 的文件名必须与 System.loadLibrary 的参数严格对应（libfoo.so 对应 loadLibrary(\"foo\")），打包顺序会影响同名库的去重结果，pickFirst 只是掩盖冲突而不是解决冲突。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "16 KB 页对齐不是可选项",
        text: "Android 15 起，部分设备使用 16 KB 内存页。ELF 的 LOAD 段必须按 16 KB 对齐，否则加载器直接拒绝映射，表现为安装失败或启动即崩。NDK r28 起默认按 16 KB 对齐，r27 需要显式加 -Wl,-z,max-page-size=16384。用 llvm-readelf -l 检查每个 LOAD 的 Align 是否为 0x4000，第三方预编译 .so 也要一起检查。对齐检查要覆盖所有打包进来的库，包括第三方 SDK 与引擎库，漏掉一个就可能在 16 KB 设备上启动失败；同时确认链接器版本支持该参数，老版本会静默忽略未知的 -z 选项。Google Play 对面向新系统版本的应用有明确的时间要求，越早验证成本越低。",
      },
      {
        type: "p",
        text: "Release 包要剥离符号：-s 或 llvm-strip 能显著减小 .so，但同时抹掉了崩溃栈里的函数名。正确做法是把未剥离的符号单独归档：debug 变体保留完整符号，release 变体用 ndk.debugSymbolLevel = FULL（或 SYMBOL_TABLE）让 AGP 生成可上传 Play 的符号包。配合 -ffunction-sections -fdata-sections 与 -Wl,--gc-sections 可以删掉未引用的代码；LTO 还能跨翻译单元内联，但会拉长链接时间，且在混合 C++/JNI 边界时要确认导出符号没有被优化掉。体积优化还有另一个常被忽略的维度：.so 的压缩方式。useLegacyPackaging=false 让它保持未压缩，APK 体积变大，但安装后占用更小、启动更快；这是一次明确的取舍，而不是「越压越好」。",
      },
      {
        type: "code",
        title: "构建变体与对齐校验",
        code: `android {
    buildTypes {
        debug {
            externalNativeBuild {
                cmake { arguments += "-DCMAKE_BUILD_TYPE=Debug" }
            }
        }
        release {
            externalNativeBuild {
                cmake { arguments += "-DCMAKE_BUILD_TYPE=RelWithDebInfo" }
            }
            ndk { debugSymbolLevel = "FULL" }
        }
    }
    flavorDimensions += "arch"
    productFlavors {
        create("full") { dimension = "arch" }
        create("lite") {
            dimension = "arch"
            ndk {
                abiFilters.clear()
                abiFilters += "arm64-v8a"
            }
        }
    }
}

// 校验：Align 应为 0x4000
// llvm-readelf -lW libnative.so | grep LOAD`,
        language: "kotlin",
      },
    ],
    deepDive: [
      { type: "h", text: "CMakeLists 里最容易被忽略的几行" },
      {
        type: "p",
        text: "共享库默认导出所有符号，这会让动态符号表膨胀、dlopen 变慢，也更容易与依赖库撞名。加 -fvisibility=hidden，再用 JNIEXPORT 或 __attribute__((visibility(\"default\"))) 只放出真正要给 Java 调的入口，是 NDK 工程的基线实践。另一个细节是 target_compile_options 里的 -O2 会覆盖 CMake 的构建类型，调试变体里要小心别把它一起带进去。最后用 readelf -d 看 NEEDED，确认没有意外依赖系统里不存在的库；liblog、libandroid、libEGL 都是系统库，不需要打包，但第三方 .so 必须随包提供。把可见性、对齐参数与 STL 选择写进一个公共函数，所有 target 复用，能避免新加的库忘记配置。",
      },
      {
        type: "code",
        title: "CMakeLists.txt 的完整骨架",
        code: `cmake_minimum_required(VERSION 3.22.1)
project(nativebridge LANGUAGES CXX)

add_library(nativebridge SHARED native-lib.cpp)
target_compile_features(nativebridge PRIVATE cxx_std_20)

target_compile_options(nativebridge PRIVATE
    -Wall -Wextra -fvisibility=hidden
    -ffunction-sections -fdata-sections)

# 16 KB 页对齐（NDK r27 需要，r28+ 默认）
target_link_options(nativebridge PRIVATE
    -Wl,--gc-sections
    -Wl,-z,max-page-size=16384)

find_library(log-lib log)
target_link_libraries(nativebridge PRIVATE \${log-lib})`,
      },
      {
        type: "table",
        headers: ["报错 / 现象", "常见原因", "排查方向"],
        rows: [
          ["UnsatisfiedLinkError: dlopen failed", "ABI 不匹配或 .so 未打包", "unzip -l 看 lib/<abi>/，核对 abiFilters"],
          ["library libc++_shared.so not found", "用了 c++_shared 但未打包", "检查 jniLibs 与 AGP 的 STL 配置"],
          ["只在 32 位设备崩溃", "指针宽度、long 大小假设", "用 int32_t/uintptr_t，别用 long"],
          ["Android 15 安装失败", "LOAD 段未按 16 KB 对齐", "readelf -lW 看 Align"],
        ],
      },
      {
        type: "p",
        text: "构建排错时，先让 Gradle 把命令行打出来：--info 或 --debug 会显示每个 ABI 的 CMake 调用与完整参数，比猜配置快得多。再看 build/intermediates/cxx 下的 ninja 日志与 CMakeCache.txt，确认 ANDROID_ABI、ANDROID_PLATFORM、ANDROID_STL 三个变量是不是你以为的值。很多「玄学构建失败」最后都落在缓存了旧 ABI 的 build 目录上，删掉重来即可。CI 上建议为每个 ABI 拆成独立 job，失败时能一眼看出是哪个架构的问题，也能并行缩短构建时间。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "面试追问：为什么 debug 能跑、release 崩",
        text: "常见原因有三个：-O2 把某处未定义行为（越界、别名、有符号溢出）暴露成真实崩溃；符号被剥离导致栈不可读，看起来像「崩在 unknown」；release 用了不同的 STL 或 ABI 配置。排查时先对齐构建变体的 CMake 参数，再用未剥离的符号还原栈。",
      },
    ],
    interview: [
      {
        q: "两个 native 库都静态链接了 c++_static，会出什么问题？",
        a: "进程里会出现两套 libc++ 状态：两套 operator new/delete、两套异常处理与 RTTI 实现。跨库传递 std::string 或抛出异常时，内存可能在 A 库分配、B 库释放，导致崩溃或泄漏。要么统一用 c++_shared，要么严格约束不跨 DSO 传递 C++ 对象。",
      },
      {
        q: "为什么 16 KB 页对齐会导致老应用安装或启动失败？",
        a: "ELF 的 LOAD 段 p_align 小于 16 KB 时，16 KB 页设备无法把这些段映射到满足对齐的地址，加载器直接拒绝。需要用 NDK r27+ 并显式加 max-page-size=16384（r28 默认），再逐个检查打包进来的第三方 .so。",
      },
    ],
    quiz: [
      {
        q: "两个 .so 各自静态链接 c++_static，最可能的风险是？",
        options: [
          "APK 体积一定超标",
          "无法通过 Play 审核",
          "只能运行在 x86_64 上",
          "进程内出现两份 STL 状态，跨库传对象或异常时崩溃",
        ],
        answer: 3,
        explanation:
          "静态链接会把 libc++ 复制进每个 .so，两套分配器与异常/RTTI 状态在跨库传递 C++ 对象时会产生不匹配，典型表现是崩溃或泄漏。",
      },
      {
        q: "检查 .so 是否满足 16 KB 页要求，应该看什么？",
        options: [
          "LOAD 段的 p_align 是否为 0x4000",
          "符号表是否为空",
          "minSdk 是否大于等于 24",
          ".text 段是否超过 1 MB",
        ],
        answer: 0,
        explanation:
          "加载器按 ELF 的 LOAD 段对齐信息做映射，p_align 必须不小于 16 KB（0x4000）；用 llvm-readelf -lW 可以直接看到。",
      },
    ],
    exercise: {
      title: "模拟 abiFilters 的过滤逻辑",
      brief:
        "浏览器沙箱跑不了 Gradle 与 NDK，所以这里用 C++ 模拟 AGP 打包前的 ABI 过滤：给定工具链支持的 ABI 列表与开发者请求的列表，算出最终打包进 APK 的 ABI，以及请求了但工具链不支持的 ABI。真实工程里的配置见上文 build.gradle.kts。",
      requirements: [
        "第一行是支持的 ABI 列表，第二行是请求的 ABI 列表，均以空格分隔，可为空行",
        "included 按「支持列表」的顺序输出，missing 按「请求列表」的顺序输出",
        "请求列表里的重复项只算一次；空列表输出 (none)",
        "输出 included:、missing: 与 count: 三行，count 是 included 的数量",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>
#include <sstream>
#include <algorithm>

std::vector<std::string> split(const std::string& line) {
    std::vector<std::string> tokens;
    std::istringstream in(line);
    std::string token;
    while (in >> token) tokens.push_back(token);
    return tokens;
}

int main() {
    std::string supportedLine, requestedLine;
    std::getline(std::cin, supportedLine);
    std::getline(std::cin, requestedLine);

    const std::vector<std::string> supported = split(supportedLine);
    const std::vector<std::string> requested = split(requestedLine);

    std::vector<std::string> included;
    std::vector<std::string> missing;

    // TODO: 对 supported 求交集得到 included
    // TODO: 对 requested 去重后求差集得到 missing

    auto printList = [](const char* label, const std::vector<std::string>& items) {
        std::cout << label;
        if (items.empty()) {
            std::cout << " (none)";
        } else {
            for (const auto& item : items) std::cout << ' ' << item;
        }
        std::cout << '\\n';
    };

    printList("included:", included);
    printList("missing:", missing);
    std::cout << "count: " << included.size() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>
#include <sstream>
#include <algorithm>

std::vector<std::string> split(const std::string& line) {
    std::vector<std::string> tokens;
    std::istringstream in(line);
    std::string token;
    while (in >> token) tokens.push_back(token);
    return tokens;
}

int main() {
    std::string supportedLine, requestedLine;
    std::getline(std::cin, supportedLine);
    std::getline(std::cin, requestedLine);

    const std::vector<std::string> supported = split(supportedLine);
    const std::vector<std::string> requested = split(requestedLine);

    std::vector<std::string> uniqueRequested;
    for (const auto& abi : requested) {
        if (std::find(uniqueRequested.begin(), uniqueRequested.end(), abi) ==
            uniqueRequested.end()) {
            uniqueRequested.push_back(abi);
        }
    }

    std::vector<std::string> included;
    std::vector<std::string> missing;
    for (const auto& abi : supported) {
        if (std::find(uniqueRequested.begin(), uniqueRequested.end(), abi) !=
            uniqueRequested.end()) {
            included.push_back(abi);
        }
    }
    for (const auto& abi : uniqueRequested) {
        if (std::find(supported.begin(), supported.end(), abi) == supported.end()) {
            missing.push_back(abi);
        }
    }

    auto printList = [](const char* label, const std::vector<std::string>& items) {
        std::cout << label;
        if (items.empty()) {
            std::cout << " (none)";
        } else {
            for (const auto& item : items) std::cout << ' ' << item;
        }
        std::cout << '\\n';
    };

    printList("included:", included);
    printList("missing:", missing);
    std::cout << "count: " << included.size() << '\\n';
    return 0;
}`,
      hint: "先去重请求列表，再遍历支持列表判断是否被请求，最后遍历去重后的请求列表判断是否被支持。顺序由被遍历的那个列表决定。",
      success: "你现在能解释 APK 里每个 .so 是怎么来的，也能在只有部分设备崩溃时先怀疑 ABI。接下来进入跨语言边界：JNI 的数组与缓冲区。",
      tests: [
        {
          name: "部分缺失",
          stdin: "arm64-v8a armeabi-v7a x86_64\narmeabi-v7a mips\n",
          expected: "included: armeabi-v7a\nmissing: mips\ncount: 1\n",
        },
        {
          name: "支持列表为空",
          stdin: "\narm64-v8a x86\n",
          expected: "included: (none)\nmissing: arm64-v8a x86\ncount: 0\n",
        },
        {
          name: "顺序与去重",
          stdin: "arm64-v8a x86_64\nx86_64 arm64-v8a x86_64\n",
          expected: "included: arm64-v8a x86_64\nmissing: (none)\ncount: 2\n",
        },
      ],
    },
  },
  {
    id: "jni-buffers",
    trackId: "android",
    order: 0,
    chapter: "扩展 03 / JNI 缓冲区",
    title: "JNI 数组、DirectByteBuffer 与零拷贝",
    subtitle: "拷贝一次是安全，拷贝错一次是崩溃。",
    difficulty: 3,
    minutes: 36,
    tags: ["JNI", "DirectByteBuffer", "零拷贝", "stride"],
    objectives: [
      "区分 Region 拷贝与 Get/Release 元素指针两种访问模型",
      "说清三种 release mode 的写回与释放语义",
      "理解 DirectByteBuffer 的字节序、stride 与生命周期",
      "识别从相机到 MediaCodec 的零拷贝链路",
    ],
    concepts: [
      {
        type: "p",
        text: "JNI 传数组有两套模型：复制和钉住。Get<Type>ArrayRegion / Set<Type>ArrayRegion 把数据在 Java 堆和 native 缓冲区之间拷贝，语义最简单，适合小数据或只需要一段区间。Get<Type>ArrayElements 返回一个指针，JVM 可能直接钉住数组，也可能返回一份拷贝；你必须用 Release<Type>ArrayElements 告知 JVM 如何处理这份数据。两套模型没有绝对优劣，只有「拷贝成本」与「GC 风险」的取舍。一个常被忽略的事实是：GetArrayElements 返回的指针可能直接指向 Java 堆内部，而 ART 的并发 GC 在移动对象时需要确保没有人正在用裸指针访问——JVM 用自己的机制保证这一点，代价是这段时间里该数组不能被移动。这也解释了为什么两者的成本曲线不同：Region 是 memcpy 级别、随数据量线性增长；Elements 省掉拷贝，但可能让 GC 在释放前无法压缩该区域，长期持有会加剧碎片。经验值是几十 KB 以内优先 Region，几 MB 以上且只在本次调用内使用才考虑 Elements，跨线程或跨调用一律先复制。",
      },
      {
        type: "h",
        text: "Get/Release 的三种释放语义",
      },
      {
        type: "p",
        text: "Release 的 mode 决定拷贝与释放：0 表示把修改写回并释放；JNI_ABORT 表示丢弃修改、只释放缓冲区；JNI_COMMIT 表示写回但保留缓冲区，之后还要再 release 一次。isCopy 输出参数告诉你拿到的是不是副本：如果是副本，读到的修改只有 release 时才可见。忘记 release 是最常见的 native 内存泄漏之一，而且在 CheckJNI 下会直接报错。",
      },
      {
        type: "code",
        title: "一次拷贝 vs 元素指针",
        code: `extern "C" JNIEXPORT jint JNICALL
Java_com_example_ImageOps_sumPixels(JNIEnv* env, jclass, jintArray pixels) {
    const jsize length = env->GetArrayLength(pixels);
    std::vector<jint> buffer(static_cast<std::size_t>(length));
    env->GetIntArrayRegion(pixels, 0, length, buffer.data()); // 一次拷贝
    std::int64_t total = 0;
    for (jint value : buffer) total += value;
    return static_cast<jint>(total);
}

extern "C" JNIEXPORT void JNICALL
Java_com_example_ImageOps_invert(JNIEnv* env, jclass, jintArray pixels) {
    jboolean isCopy = JNI_FALSE;
    jint* data = env->GetIntArrayElements(pixels, &isCopy);
    if (data == nullptr) return;                    // 可能已抛 OOM
    const jsize length = env->GetArrayLength(pixels);
    for (jsize i = 0; i < length; ++i) data[i] = ~data[i];
    env->ReleaseIntArrayElements(pixels, data, 0);   // 写回并释放
}`,
      },
      {
        type: "table",
        headers: ["release mode", "是否写回", "是否释放", "适用场景"],
        rows: [
          ["0", "是", "是", "修改后立即交还 JVM"],
          ["JNI_ABORT", "否", "是", "只读遍历、丢弃临时修改"],
          ["JNI_COMMIT", "是", "否", "分阶段写回，稍后再 release"],
        ],
      },
      {
        type: "h",
        text: "Critical 区域与 DirectByteBuffer",
      },
      {
        type: "p",
        text: "GetPrimitiveArrayCritical 通过「禁止 GC」换取零拷贝：在临界区内 JVM 不能移动对象，也不会运行 GC。代价很直接——临界区里不能调用任何 JNI 函数、不能阻塞、不能长时间持有，否则会把整个 VM 的 GC 拖住甚至死锁。它适合「短、纯计算、不分配」的循环，不适合文件 IO 或锁等待。还有一个容易踩的细节：Critical 调用不能嵌套，也不能在临界区里抛 C++ 异常后忘记 release——异常穿过 JNI 边界本身就是未定义行为，必须先 release 再转换。",
      },
      {
        type: "code",
        title: "DirectByteBuffer 的 native 侧访问",
        code: `extern "C" JNIEXPORT void JNICALL
Java_com_example_ImageOps_fillDirect(JNIEnv* env, jclass, jobject buffer) {
    auto* base = static_cast<std::uint8_t*>(env->GetDirectBufferAddress(buffer));
    const jlong capacity = env->GetDirectBufferCapacity(buffer);
    if (base == nullptr || capacity <= 0) return;
    for (jlong i = 0; i < capacity; ++i) {
        base[i] = static_cast<std::uint8_t>(i & 0xFF);
    }
}

// Java 侧：默认是大端，必须显式改成本机序
// ByteBuffer buffer = ByteBuffer.allocateDirect(width * height * 4);
// buffer.order(ByteOrder.nativeOrder());
// nativeFill(buffer);`,
      },
      {
        type: "p",
        text: "真实图像缓冲区几乎从不满足 capacity == width * height * bpp。相机、MediaCodec、Bitmap 都按行对齐：AndroidBitmapInfo.stride 可能大于 width * 4；Image.Plane 有 rowStride 与 pixelStride。访问第 y 行第 x 个像素要用 y * rowStride + x * pixelStride，而不是 (y * width + x) * bpp。把 stride 当 width 用，是花屏和越界写的第一大来源。以 Camera2 的 YUV_420_888 为例，Y 平面与 UV 平面的 rowStride 可能不同，UV 平面还可能以 pixelStride=2 交织存储；把三个 plane 当成同一套 stride 处理，几乎必然花屏。对齐要求也不只来自性能：某些硬件模块（ISP、DSP、GPU）要求行首 64 或 256 字节对齐，这时 stride 是硬件约束而不是优化项，算错就不是慢，而是直接失败。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "字节序：Java 默认大端",
        text: "ByteBuffer 默认 BIG_ENDIAN，而 arm64 / x86_64 都是小端。用 native 代码按 int32_t* 直接读 direct buffer，会得到字节序相反的值。正确做法是在 Java 侧 order(ByteOrder.nativeOrder())，或在 native 侧 memcpy 到整数再交换字节。不要把「我这台机器上是对的」当成结论。更稳妥的约定是：跨边界的数据一律显式声明端序，Java 侧设置 nativeOrder，native 侧只在必要时做 bswap，这样两端可以各自独立测试。",
      },
      {
        type: "p",
        text: "GetDirectBufferAddress 返回的地址只在 Java 对象可达期间有效。把地址缓存到全局、等 GC 回收后再用，就是 use-after-free。DirectByteBuffer 的回收依赖 GC 与 Cleaner，不是确定性的；高频分配大 direct buffer 会把 native 内存推高而 Java 堆看起来正常，所以工程上通常用池化（复用固定几个 buffer）而不是每次 allocateDirect。回调里创建的大量局部引用也要 PushLocalFrame/PopLocalFrame 或 DeleteLocalRef，否则局部引用表会溢出。池化时还要明确「谁负责 reset」：复用的 buffer 在交给下一阶段前必须把 position/limit 重置，否则 Java 侧读到的范围会越来越小，表现为越跑数据越少这种诡异 bug。还有一个常见错误是把 direct buffer 的地址存进 native 单例，Java 侧已经换了 buffer，native 还在写旧地址，表现为偶发花屏。",
      },
      {
        type: "p",
        text: "零拷贝的本质是让「生产者写的那块内存」和「消费者读的那块内存」是同一块。常见链路是：Camera2 的 ImageReader 给出 ByteBuffer 或 HardwareBuffer，native 用 GetDirectBufferAddress 或 AHardwareBuffer_lock 拿到地址，处理后交给 MediaCodec 的 input buffer 或 EGL 纹理。每一步都要确认 stride、像素格式，以及这块内存在什么时候可以被复用；提前释放会花屏，延迟释放会丢帧。判断一条链路是否真的零拷贝，可以看内存带宽：如果每帧都要 memcpy 一整张 4K 图，带宽很快成为瓶颈；用 Perfetto 的 counter 或 simpleperf 的 cache-misses 能看出多出来的那份流量。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：Region、Elements、Critical 怎么选" },
      {
        type: "p",
        text: "小数据或只需要一段区间，用 Region：一次拷贝、语义清晰、不触碰 GC。需要对整块数据原地修改且耗时很短，用 Elements 或 Critical：Critical 更接近零拷贝，但禁区更多。需要把数据交给别的线程或长期持有，就先复制到自己的容器，别把 JNI 指针带出调用。这些选择的依据是数据量、临界区长度和是否允许阻塞，而不是「哪个更快」这种笼统判断。判断标准可以简化成三句话：只读且数据量小，用 Region；需要原地改写且耗时可控，用 Elements 或 Critical；要跨线程或长期持有，一律复制到自己的容器。任何一条拿不准时，先选最安全的 Region，再用测量证明拷贝确实是瓶颈，而不是凭直觉选「零拷贝」；在低端设备上，拷贝成本往往比预期更低。",
      },
      {
        type: "code",
        title: "用 RAII 保证 release",
        code: `class ScopedIntArray {
public:
    ScopedIntArray(JNIEnv* env, jintArray array)
        : env_(env), array_(array),
          data_(env->GetIntArrayElements(array, nullptr)) {}

    ~ScopedIntArray() {
        if (data_ != nullptr) {
            env_->ReleaseIntArrayElements(array_, data_, JNI_ABORT);
        }
    }

    ScopedIntArray(const ScopedIntArray&) = delete;
    ScopedIntArray& operator=(const ScopedIntArray&) = delete;

    jint* data() const { return data_; }
    bool valid() const { return data_ != nullptr; }

private:
    JNIEnv* env_;
    jintArray array_;
    jint* data_;
};`,
      },
      {
        type: "table",
        headers: ["现象", "可能原因", "排查手段"],
        rows: [
          ["图像斜切、花屏", "把 stride 当成 width", "打印 rowStride / pixelStride 对比 width"],
          ["偶发 SIGSEGV 在 direct buffer", "Java 对象已被回收，地址悬垂", "用 GlobalRef 保活或复制数据"],
          ["GC 卡顿、ANR", "Critical 区里有阻塞调用", "检查临界区内是否有 IO / 锁"],
          ["修改神秘丢失", "release 用了 JNI_ABORT", "确认 isCopy 与 release mode"],
        ],
      },
      {
        type: "p",
        text: "Bitmap 是另一个高频场景。AndroidBitmap_getInfo 给出 width/height/stride/format，lockPixels 拿到首地址，处理完必须 unlockPixels；忘记 unlock 会让后续渲染读到旧数据，甚至直接失败。format 也必须校验：RGBA_8888 与 RGB_565 的每像素字节数不同，按 4 字节硬编码会越界。所有这类「锁—处理—解锁」都应该用 RAII 包起来，让异常路径也能解锁。同理，MediaCodec 的 input buffer 有 capacity 与 position 的概念，写完必须正确设置 position/limit，否则解码器读到的长度可能是错的。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "打开 CheckJNI 提前暴露问题",
        text: "adb shell setprop debug.checkjni 1（或给 debuggable 应用加 wrap.sh）会让 JNI 层做大量额外校验：错误的 release、跨线程 env、局部引用溢出都会变成明确的报错。它很慢，只适合调试，但能把「偶发崩溃」提前成「必现错误」。在 CI 的 instrumented 测试里也建议开一次 CheckJNI，把只在 release 才暴露的 JNI 误用提前拦下来。",
      },
    ],
    interview: [
      {
        q: "GetIntArrayElements 返回的指针，什么时候必须 release 才能让修改生效？",
        a: "指针本身可以立即读，但写回语义取决于 isCopy 与 release mode。如果 JVM 返回的是副本，修改只有在以 0 或 JNI_COMMIT 释放时才写回 Java 数组；用 JNI_ABORT 会丢弃修改。所以「改完必须 release」是硬规则，而 release 的模式决定写不写回。",
      },
      {
        q: "NewDirectByteBuffer 包出来的 buffer，为什么 native 读出来的整数和 Java 写的不一样？",
        a: "ByteBuffer 的字节序是 Java 对象上的一个属性，默认 BIG_ENDIAN；NewDirectByteBuffer 只包装一段 native 地址，不会自动改成小端。而 arm64 与 x86_64 都是小端，所以同一份内存用不同端序解释就得到不同的值。应在 Java 侧 order(ByteOrder.nativeOrder())，或在 native 侧显式做字节交换。",
      },
    ],
    quiz: [
      {
        q: "以 JNI_ABORT 释放 GetIntArrayElements 得到的指针，语义是什么？",
        options: [
          "把修改写回 Java 数组并释放",
          "丢弃修改并释放缓冲区",
          "永久锁定数组，禁止 GC 移动",
          "只释放一半缓冲区",
        ],
        answer: 1,
        explanation:
          "JNI_ABORT 表示不把 native 侧的修改拷回 Java 数组，只释放缓冲区；需要写回时用 0 或 JNI_COMMIT。",
      },
      {
        q: "通过 NewDirectByteBuffer 创建并返回给 Java 的 ByteBuffer，其 order() 默认是？",
        options: [
          "LITTLE_ENDIAN",
          "跟随宿主 CPU 的端序",
          "BIG_ENDIAN",
          "未定义，读取会抛异常",
        ],
        answer: 2,
        explanation:
          "ByteBuffer 的默认字节序固定为 BIG_ENDIAN，与底层内存的端序无关；需要本机序时必须显式设置。",
      },
    ],
    exercise: {
      title: "图像平面的 rowStride 与区域跨度",
      brief:
        "浏览器沙箱没有 JNI，也没有相机，所以这里用纯 C++ 模拟 native 侧最常算错的几个量：按对齐要求得到的 rowStride、整块 direct buffer 的容量、以及一个矩形区域在缓冲区里的起始偏移与跨度。真实代码里这些值来自 AndroidBitmapInfo.stride 或 Image.Plane，算法完全相同。",
      requirements: [
        "读取 width height bpp align，再读取区域 x y w h",
        "rowStride = 把 width * bpp 向上对齐到 align 的倍数；buffer_bytes = rowStride * height",
        "区域先裁剪到图像范围内；裁剪后为空则 region_offset 与 region_span 都为 0",
        "region_offset = y * rowStride + x * bpp",
        "region_span = (h - 1) * rowStride + w * bpp，注意它不是 w * h * bpp",
        "任意维度非法（<= 0）时四个输出全为 0",
      ],
      starter: `#include <iostream>
#include <algorithm>
#include <cstdint>

std::int64_t alignUp(std::int64_t value, std::int64_t align) {
    // TODO: 向上取整到 align 的倍数
    (void)align;
    return value;
}

int main() {
    std::int64_t width = 0, height = 0, bpp = 0, align = 0;
    if (!(std::cin >> width >> height >> bpp >> align)) return 0;
    std::int64_t rx = 0, ry = 0, rw = 0, rh = 0;
    std::cin >> rx >> ry >> rw >> rh;

    std::int64_t stride = 0, bufferBytes = 0, offset = 0, span = 0;
    if (width > 0 && height > 0 && bpp > 0 && align > 0) {
        // TODO: 计算 stride、bufferBytes
        // TODO: 裁剪区域并计算 offset、span
    }

    std::cout << "row_stride: " << stride << '\\n';
    std::cout << "buffer_bytes: " << bufferBytes << '\\n';
    std::cout << "region_offset: " << offset << '\\n';
    std::cout << "region_span: " << span << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <algorithm>
#include <cstdint>

std::int64_t alignUp(std::int64_t value, std::int64_t align) {
    return ((value + align - 1) / align) * align;
}

int main() {
    std::int64_t width = 0, height = 0, bpp = 0, align = 0;
    if (!(std::cin >> width >> height >> bpp >> align)) return 0;
    std::int64_t rx = 0, ry = 0, rw = 0, rh = 0;
    std::cin >> rx >> ry >> rw >> rh;

    std::int64_t stride = 0, bufferBytes = 0, offset = 0, span = 0;
    if (width > 0 && height > 0 && bpp > 0 && align > 0) {
        stride = alignUp(width * bpp, align);
        bufferBytes = stride * height;

        const std::int64_t x0 = std::clamp<std::int64_t>(rx, 0, width);
        const std::int64_t y0 = std::clamp<std::int64_t>(ry, 0, height);
        const std::int64_t w =
            std::clamp<std::int64_t>(rw, 0, width - x0);
        const std::int64_t h =
            std::clamp<std::int64_t>(rh, 0, height - y0);

        if (w > 0 && h > 0) {
            offset = y0 * stride + x0 * bpp;
            span = (h - 1) * stride + w * bpp;
        }
    }

    std::cout << "row_stride: " << stride << '\\n';
    std::cout << "buffer_bytes: " << bufferBytes << '\\n';
    std::cout << "region_offset: " << offset << '\\n';
    std::cout << "region_span: " << span << '\\n';
    return 0;
}`,
      hint: "先算 stride 再算容量。裁剪时先把起点 clamp 到 [0, width]，再把宽 clamp 到 [0, width - x0]，这样天然处理了「起点越界」和「宽度超界」两种情况。span 最后一行的填充不算。",
      success: "你现在能解释为什么图像处理代码里到处是 stride，而不仅是 width。下一节把工作搬进 native 线程，并安全地回调 Java。",
      tests: [
        {
          name: "未对齐的宽",
          stdin: "100 10 4 64\n5 2 20 3\n",
          expected: "row_stride: 448\nbuffer_bytes: 4480\nregion_offset: 916\nregion_span: 976\n",
        },
        {
          name: "区域越界裁剪",
          stdin: "100 10 4 64\n90 8 50 20\n",
          expected: "row_stride: 448\nbuffer_bytes: 4480\nregion_offset: 3944\nregion_span: 488\n",
        },
        {
          name: "非法尺寸",
          stdin: "0 10 4 64\n0 0 1 1\n",
          expected: "row_stride: 0\nbuffer_bytes: 0\nregion_offset: 0\nregion_span: 0\n",
        },
      ],
    },
  },
  {
    id: "native-threads",
    trackId: "android",
    order: 0,
    chapter: "扩展 04 / Native 线程",
    title: "线程池、JNI 附着与回调",
    subtitle: "线程本身不难，难的是谁在什么时候退出。",
    difficulty: 3,
    minutes: 40,
    tags: ["JNIEnv", "AttachCurrentThread", "线程池", "回调"],
    objectives: [
      "解释 JNIEnv 的线程绑定规则并正确 attach/detach",
      "写一个可安全退出的 native 线程池",
      "用全局引用与局部帧安全地回调 Java",
      "说清 session 生命周期的退出顺序",
    ],
    concepts: [
      {
        type: "p",
        text: "JNIEnv* 是线程相关的：它指向当前线程的 JNI 函数表与局部引用栈。把主线程的 JNIEnv* 存进全局变量、在 worker 线程里使用，是 Android native 崩溃里最经典的一类错误。CheckJNI 会直接报「using JNIEnv* from wrong thread」。正确做法是缓存 JavaVM*（进程级、线程无关），每个 native 线程用 AttachCurrentThread 获取自己的 JNIEnv*。顺便说清一个常见误解：JNI 函数表本身是进程共享的，真正线程相关的是「当前线程状态」——局部引用栈、异常状态、monitor 记录。所以把 JNIEnv 当成函数表缓存没有意义，把它当成线程上下文跨线程传递则会直接踩坏状态。如果确实需要在多个线程间共享「当前 env」，正确做法是传递 JavaVM* 并在使用点 attach；调试时也可以用 JNI_GetCreatedJavaVMs 从任意 native 代码里拿回 JavaVM，不必依赖 Java 侧传入。这也是为什么 JNI_OnLoad 里只保存 JavaVM*，而把 env 留给每次调用。",
      },
      {
        type: "h",
        text: "Attach、Detach 与 daemon 线程",
      },
      {
        type: "p",
        text: "AttachCurrentThread 会把当前 pthread 注册到 VM，返回 JNIEnv*；线程结束前必须 DetachCurrentThread，否则 CheckJNI 会 abort，线程相关的资源也不会释放。AttachCurrentThreadAsDaemon 的区别是：daemon 线程不会阻止 VM 退出。对后台线程池来说，daemon 附着更安全，因为进程退出时不需要等这些线程。附着本身有成本（分配 Thread 对象、注册），不要在每个任务里 attach/detach，而应该在线程启动时 attach 一次、线程退出时 detach 一次。还有一个反直觉的点：attach 之后线程就变成了「Java 线程」，会出现在调试器与 dumpsys 的线程列表里，也会被 GC 当作根去扫描它的局部引用；长期 attach 却不 detach，不仅是资源泄漏，还会让 GC 多扫描一堆无用的引用。",
      },
      {
        type: "code",
        title: "缓存 JavaVM，在线程入口 attach",
        code: `static JavaVM* g_vm = nullptr;

extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
    g_vm = vm;                 // 进程级，可跨线程共享
    return JNI_VERSION_1_6;
}

void worker_main() {
    JNIEnv* env = nullptr;
    if (g_vm->AttachCurrentThreadAsDaemon(&env, nullptr) != JNI_OK) return;

    // 这里才能安全地使用 env 调用 Java
    // ...

    g_vm->DetachCurrentThread();
}`,
      },
      {
        type: "table",
        headers: ["场景", "用什么", "注意"],
        rows: [
          ["Java 调 native", "参数里的 JNIEnv*", "只在本次调用内有效"],
          ["native 线程调 Java", "AttachCurrentThread", "线程退出前必须 Detach"],
          ["长期后台线程", "AttachCurrentThreadAsDaemon", "不阻止 VM 退出"],
          ["缓存 env 跨调用", "不要这么做", "缓存 JavaVM*，每次 attach 取 env"],
        ],
      },
      {
        type: "h",
        text: "线程池的结构与退出顺序",
      },
      {
        type: "code",
        title: "最小可用的 native 线程池",
        code: `class TaskPool {
public:
    explicit TaskPool(int threads) {
        for (int i = 0; i < threads; ++i) {
            workers_.emplace_back([this] { workerLoop(); });
        }
    }
    ~TaskPool() { shutdown(); }

    void submit(std::function<void()> task) {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (stopping_) return;
            tasks_.push(std::move(task));
        }
        cv_.notify_one();
    }

    void shutdown() {
        {
            std::lock_guard<std::mutex> lock(mutex_);
            if (stopping_) return;
            stopping_ = true;
        }
        cv_.notify_all();
        for (auto& worker : workers_) {
            if (worker.joinable()) worker.join();
        }
        workers_.clear();
    }

private:
    void workerLoop() {
        for (;;) {
            std::function<void()> task;
            {
                std::unique_lock<std::mutex> lock(mutex_);
                cv_.wait(lock, [this] { return stopping_ || !tasks_.empty(); });
                if (stopping_ && tasks_.empty()) return;
                task = std::move(tasks_.front());
                tasks_.pop();
            }
            task();
        }
    }

    std::vector<std::thread> workers_;
    std::queue<std::function<void()>> tasks_;
    std::mutex mutex_;
    std::condition_variable cv_;
    bool stopping_ = false;
};`,
      },
      {
        type: "p",
        text: "退出顺序是有严格因果的：先停止接受新任务，再唤醒所有 worker，让它们把队列里剩余任务处理完（或者显式丢弃），然后 join，最后 detach 并释放全局引用。顺序错了会出现三类 bug：worker 还在跑的时候 delete session（use-after-free）、join 时任务又提交任务导致永远不退出、或者 Java 对象已经销毁但 native 还在回调（JNI DETECTED ERROR IN APPLICATION）。更稳妥的做法是把「停止」拆成两步：先 stop accepting，再 drain（或 cancel）队列，最后 join。drain 与 cancel 的语义要在文档里写清楚，否则调用方会以为提交成功的任务一定会执行。join 之后还要清空队列里残留的 std::function：它们可能持有 shared_ptr，不清理就等于把 session 的生命周期又延长了一截。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要在持锁时回调 Java",
        text: "std::mutex 不可重入，Java 回调里如果再次进入同一个 native 方法并尝试加锁，就是自死锁；即使没有重入，持锁回调也可能与 Java 层的锁形成交叉等待（native 锁 → Java monitor，另一条路径反过来）。正确做法是：在锁内把需要的数据拷贝出来，释放锁，再回调。更隐蔽的是回调里抛出的 Java 异常：如果 native 不检查 ExceptionCheck，异常会一直挂起，后续 JNI 调用全部静默失效，看起来像「什么都没发生」。所以回调前后各检查一次异常，是最低成本的自保；发布版还要把异常转成明确的错误码回传，而不是静默吞掉，接口文档里也要把这条约定写清楚。",
      },
      {
        type: "h",
        text: "回调 Java 的正确姿势",
      },
      {
        type: "code",
        title: "检查异常、管理局部引用",
        code: `void notifyProgress(JNIEnv* env, jobject listener, int percent, float speed) {
    if (listener == nullptr) return;

    jclass cls = env->GetObjectClass(listener);
    jmethodID method = env->GetMethodID(cls, "onProgress", "(IF)V");
    if (method != nullptr) {
        env->CallVoidMethod(listener, method, percent, speed);
    }
    env->DeleteLocalRef(cls);

    if (env->ExceptionCheck()) {
        env->ExceptionDescribe();   // 调试期输出
        env->ExceptionClear();      // 发布版应转成错误码
    }
}

// 循环里回调时，用局部帧限制引用数量
// env->PushLocalFrame(16);
// ... 创建临时对象、回调 ...
// env->PopLocalFrame(nullptr);`,
      },
      {
        type: "p",
        text: "回调对象必须用 NewGlobalRef 持有；局部引用只在当前 JNI 调用帧有效。若不想阻止对象被回收，用 NewWeakGlobalRef + NewLocalRef 判空。方法 ID 在类未卸载期间稳定，可以把 jclass 提升为全局引用后缓存 jmethodID。所有跨线程共享的 native 状态用 mutex 或原子变量保护，并且要明确「谁拥有 session」——通常是 Java 层的 close() 或 Cleaner 触发 destroy，而不是等 GC 猜。如果回调频率很高，还要考虑把多次小回调合并成一次批量回调：每次跨 JNI 都有固定开销，而且会让 Java 侧频繁持锁。工程上常见的做法是 native 侧攒一批结果，按固定间隔或阈值触发一次回调。回调里也不要让 C++ 异常穿过边界：必须在边界内 catch，再转成 Java 异常或错误码。回调的线程归属同样要写进接口文档：是主线程、worker 还是任意线程，决定了调用方要不要自己切线程。",
      },
    ],
    deepDive: [
      { type: "h", text: "线程名、优先级与调度" },
      {
        type: "p",
        text: "pthread_setname_np 最多保留 15 个字符，但它是 Perfetto 与 systrace 里区分线程的唯一线索，值得认真起名（例如 cam-decode、gl-upload）。Android 上没有 root 时很难改调度策略：setpriority 的负值需要权限，通常失败；sched_setaffinity 对应用进程也常被限制。这意味着 thread-per-core 的假设不成立，线程会在 big.LITTLE 之间迁移，微基准的方差因此比桌面大得多。命名只是可观测性的一部分，真正排障时还要看 /proc/<pid>/task/<tid>/stat 的调度统计，确认线程是在跑还是在等；只盯着 CPU 占用率，会把「等锁」误判成「算得慢」。如果线程长期处于 runnable 却没被调度，问题在优先级与负载，而不在内核代码。线程名还会出现在 tombstone 与 ANR trace 里，是线上归因时成本最低的信息。",
      },
      {
        type: "code",
        title: "给线程一个可读的名字",
        code: `#include <pthread.h>
#include <sys/resource.h>

void tune_current_thread(const char* name) {
    pthread_setname_np(pthread_self(), name);  // 最多 15 个字符
    // 负值需要 CAP_SYS_NICE，应用进程通常失败，失败就忽略
    setpriority(PRIO_PROCESS, 0, -10);
}`,
      },
      {
        type: "table",
        headers: ["现象", "根因", "修复方向"],
        rows: [
          ["回调时随机崩溃", "worker 用了别的线程的 JNIEnv", "线程入口 attach，缓存 JavaVM"],
          ["退出时卡住", "join 前还有任务不断入队", "先置 stopping，再 notify，再 join"],
          ["日志显示 native thread exited without detach", "线程结束未 Detach", "RAII 或在入口末尾 detach"],
          ["低概率 use-after-free", "destroy 与任务执行并发", "引用计数或 join 后再释放 session"],
        ],
      },
      {
        type: "p",
        text: "线程数量怎么定？CPU 密集任务应按「大核数量」而不是 hardware_concurrency 的全部来算，I/O 密集可以更多。Android 上可以用 ActivityManager.getNumberOfCores 或读 /sys/devices/system/cpu，但更实用的是按设备内存等级分档：低端 2 个 worker，中高端 4 个，避免把调度器压垮。线程过多不会让 CPU 变快，只会让每个线程的 cache 命中率下降、上下文切换变多。把结果送回 UI 又是另一层问题：native 线程不能直接更新 View，必须 post 到主线程，可以在 native 里持有主线程 Handler 的全局引用，也可以回调 Java 层由 Kotlin 侧切线程；前者的风险是 native 持有 UI 对象的生命周期，后者更符合 Android 的线程模型。无论哪种，都要保证「回调时 Activity 已经 destroy」有明确的丢弃逻辑。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "面试追问：JNIEnv 能用 thread_local 缓存吗",
        text: "可以按线程缓存，但必须和 attach 状态同生命周期：线程 attach 后写入，detach 前清空。更稳妥的做法是在线程入口 attach 并把 env 作为参数传给任务，而不是依赖一个隐式的 thread_local。无论哪种，都不能把 env 从 A 线程传给 B 线程。",
      },
    ],
    interview: [
      {
        q: "为什么不能把 JNIEnv* 存成全局变量给 worker 线程用？",
        a: "JNIEnv 绑定到具体线程，内部包含该线程的局部引用栈与函数表。跨线程使用会读写错误的线程状态，CheckJNI 会直接报 using JNIEnv* from wrong thread，release 版则是随机崩溃。要缓存的是进程级的 JavaVM*，线程内每次 attach 获取自己的 env。",
      },
      {
        q: "线程池 shutdown 时，为什么必须先停任务、再 join、最后 detach？",
        a: "先停任务是为了防止 join 期间还有新任务入队，导致 worker 永远退不出；join 保证 worker 不再访问 session，之后释放资源才安全；detach 必须在线程真正退出前调用，否则 CheckJNI 会 abort。顺序错了就是 use-after-free 或 native thread exited without DetachCurrentThread。",
      },
    ],
    quiz: [
      {
        q: "后台 native 线程要调用 Java 方法，第一步必须做什么？",
        options: [
          "直接使用主线程缓存的 JNIEnv*",
          "AttachCurrentThread（或 AsDaemon）获取本线程的 JNIEnv*",
          "先调用 DetachCurrentThread",
          "创建一个新的 JavaVM",
        ],
        answer: 1,
        explanation:
          "JNIEnv 是线程私有的，后台线程必须先附着到 VM 才能拿到自己的 env；JavaVM 是进程级共享的。",
      },
      {
        q: "持有 std::mutex 时同步回调 Java，而 Java 又调用同一个 native 方法并加同一把锁，最可能发生什么？",
        options: ["自动重入成功", "抛 Java 异常", "死锁，因为 std::mutex 不可重入", "编译期报错"],
        answer: 2,
        explanation:
          "std::mutex 不可递归，同一线程第二次 lock 是未定义行为，通常表现为死锁；应把回调移到锁外。",
      },
    ],
    exercise: {
      title: "4 线程直方图（确定性合并）",
      brief:
        "浏览器沙箱里没有 JVM，也没有 Android 的线程调度，所以这里用纯 C++ 复刻 native 线程池最常见的模式：每个线程处理一段数据、各自写本地累加器、最后按固定顺序合并。真实工程里这段逻辑跑在 attach 过的 worker 上，并把结果回调给 Java；合并顺序决定了结果是否可复现。",
      requirements: [
        "读取 n 与 n 个整数",
        "固定创建 4 个线程，把 [0, n) 按连续区间切分，余数分给前面的线程",
        "每个线程只写自己的局部直方图，不共享可变状态，因此不需要加锁",
        "join 之后按线程编号顺序合并，输出 0 到 9 每个桶一行",
        "小于 0 或大于 9 的值计入 ignored，不计入 total",
        "最后输出 total: 与 ignored: 两行",
      ],
      starter: `#include <iostream>
#include <vector>
#include <thread>
#include <array>
#include <cstdint>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<int> values(n);
    for (auto& value : values) std::cin >> value;

    constexpr int kThreads = 4;
    constexpr int kBins = 10;
    std::array<std::array<std::int64_t, kBins>, kThreads> local{};
    std::array<std::int64_t, kThreads> ignored{};

    // TODO: 切分区间，启动 4 个线程，各自统计到 local[t]
    // TODO: join 所有线程，按 t 的顺序合并

    std::array<std::int64_t, kBins> histogram{};
    std::int64_t ignoredTotal = 0;
    std::int64_t total = 0;

    for (int bin = 0; bin < kBins; ++bin) {
        std::cout << bin << ": " << histogram[bin] << '\\n';
        total += histogram[bin];
    }
    std::cout << "total: " << total << '\\n';
    std::cout << "ignored: " << ignoredTotal << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <thread>
#include <array>
#include <cstdint>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<int> values(n);
    for (auto& value : values) std::cin >> value;

    constexpr int kThreads = 4;
    constexpr int kBins = 10;
    std::array<std::array<std::int64_t, kBins>, kThreads> local{};
    std::array<std::int64_t, kThreads> ignored{};

    const int base = n / kThreads;
    const int extra = n % kThreads;

    std::vector<std::thread> workers;
    workers.reserve(kThreads);
    int begin = 0;
    for (int t = 0; t < kThreads; ++t) {
        const int end = begin + base + (t < extra ? 1 : 0);
        workers.emplace_back([&, t, begin, end] {
            for (int i = begin; i < end; ++i) {
                const int value = values[i];
                if (value >= 0 && value < kBins) {
                    local[t][value] += 1;
                } else {
                    ignored[t] += 1;
                }
            }
        });
        begin = end;
    }
    for (auto& worker : workers) worker.join();

    std::array<std::int64_t, kBins> histogram{};
    std::int64_t ignoredTotal = 0;
    for (int t = 0; t < kThreads; ++t) {
        for (int bin = 0; bin < kBins; ++bin) histogram[bin] += local[t][bin];
        ignoredTotal += ignored[t];
    }

    std::int64_t total = 0;
    for (int bin = 0; bin < kBins; ++bin) {
        std::cout << bin << ": " << histogram[bin] << '\\n';
        total += histogram[bin];
    }
    std::cout << "total: " << total << '\\n';
    std::cout << "ignored: " << ignoredTotal << '\\n';
    return 0;
}`,
      hint: "用 base = n / 4、extra = n % 4 切分，前 extra 个线程多拿一个元素。线程内只写 local[t] 与 ignored[t]，天然无数据竞争；合并阶段按 t 递增遍历即可复现。",
      success: "你写出了无锁的数据划分与确定性合并。下一节处理 native 内存：泄漏、ASan 与 heapprofd 到底怎么用。",
      tests: [
        {
          name: "少于线程数",
          stdin: "3\n5 5 5\n",
          expected:
            "0: 0\n1: 0\n2: 0\n3: 0\n4: 0\n5: 3\n6: 0\n7: 0\n8: 0\n9: 0\ntotal: 3\nignored: 0\n",
        },
        {
          name: "空输入",
          stdin: "0\n",
          expected:
            "0: 0\n1: 0\n2: 0\n3: 0\n4: 0\n5: 0\n6: 0\n7: 0\n8: 0\n9: 0\ntotal: 0\nignored: 0\n",
        },
        {
          name: "越界值被忽略",
          stdin: "5\n10 -1 3 3 7\n",
          expected:
            "0: 0\n1: 0\n2: 0\n3: 2\n4: 0\n5: 0\n6: 0\n7: 1\n8: 0\n9: 0\ntotal: 3\nignored: 2\n",
        },
      ],
    },
  },
  {
    id: "android-memory",
    trackId: "android",
    order: 0,
    chapter: "扩展 05 / Native 内存",
    title: "Native 堆、泄漏与内存池",
    subtitle: "Java 堆很稳，不代表进程没有在漏。",
    difficulty: 3,
    minutes: 38,
    tags: ["malloc", "ASan", "heapprofd", "PSS"],
    objectives: [
      "区分 native 堆与 Java 堆，理解进程内存的度量方式",
      "定位常见 native 泄漏模式并用 RAII 消除",
      "用 ASan 与 heapprofd 建立可复现的排查流程",
      "判断什么时候该用内存池，以及池的代价",
    ],
    concepts: [
      {
        type: "p",
        text: "Android 进程里至少有两套堆：Java/ART 堆和 native 堆。Java 堆有 GC 和 dalvik 堆上限，native 堆没有同等的「上限」，只有系统整体的内存压力与 LMKD。new/malloc/mmap 分配的内存不计入 Java 堆，所以「Java 堆很稳」不代表「进程没泄漏」；反过来，native 内存涨到触发 LMKD 时，进程会被直接杀掉，logcat 里往往只有一条 lowmemorykiller。还有一个常被忽略的第三块：graphics / GPU 与文件页。它们不属于 malloc，但会计入进程的 PSS，排查时如果只盯着 native heap，很容易得出「没泄漏」的错误结论。",
      },
      {
        type: "h",
        text: "从 malloc 到 Scudo",
      },
      {
        type: "p",
        text: "Android 11 起 bionic 的默认分配器是 Scudo（之前是 jemalloc）。Scudo 把分配按 size class 分开、带 quarantine（延迟复用刚释放的块）和可选的 MTE 支持，目的是让 use-after-free / double-free 更容易被抓到，代价是内存占用和少量性能。理解这一点很重要：同一段代码在不同 Android 版本上的 RSS 可能明显不同，不要拿旧设备的数字下结论。这也解释了为什么同一版应用在 Android 10 与 Android 12 上的 native 内存曲线形状不同，回归对比必须限定在同一系统版本。另一个细节是 size class 造成的内部碎片：申请 4097 字节可能实际占用 8192，估算内存时按 2 的幂向上取整更接近真实。",
      },
      {
        type: "code",
        title: "new、对齐分配与每帧 arena",
        code: `// 1) 普通 new：失败时抛 std::bad_alloc
auto* frame = new (std::nothrow) std::uint8_t[frame_bytes];
if (frame == nullptr) return false;

// 2) 需要 64 字节对齐（NEON / DMA / 缓存行）
//    aligned_alloc 要求 size 是对齐值的整数倍
void* raw = std::aligned_alloc(64, aligned_bytes);
std::free(raw);

// 3) 每帧复用一块 arena，避免高频 malloc/free
std::array<std::byte, 1 << 20> storage{};
std::pmr::monotonic_buffer_resource arena(storage.data(), storage.size());
std::pmr::vector<float> scratch(&arena);
scratch.resize(1024);`,
      },
      {
        type: "table",
        headers: ["指标", "含义", "共享页处理", "适用判断"],
        rows: [
          ["RSS", "常驻物理页总和", "每个进程完整计入", "看单进程实际占用，偏高"],
          ["PSS", "共享页按共享进程数分摊", "按比例分摊", "dumpsys meminfo 的主指标"],
          ["USS", "只统计进程私有页", "完全不计", "判断真实独占内存"],
        ],
      },
      {
        type: "h",
        text: "泄漏从哪里来",
      },
      {
        type: "p",
        text: "native 泄漏的典型来源：new 之后异常路径提前 return；GetStringUTFChars / GetByteArrayElements 没有 Release；NewGlobalRef 没有 DeleteGlobalRef（这同时会让 Java 对象无法回收）；线程创建了没有 join/detach；shared_ptr 循环引用；缓存只增不减（LRU 没有上限）；以及「把 native 指针塞进 Java 的 long 字段，Java 对象被回收了但 native 资源没释放」——必须有 close() 或 Cleaner。另一类隐蔽泄漏是「注册了监听器但没反注册」：Java 侧的 listener 持有 native 句柄，native 又持有 listener 的全局引用，形成跨语言循环，GC 无法判断该回收谁。这类问题的特征是对象数量随时间线性增长，且和某个用户操作强相关。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "最容易忽略的泄漏是 JNI 字符串",
        text: "GetStringUTFChars 返回的是新分配的 Modified UTF-8 缓冲区，必须 ReleaseStringUTFChars；GetStringRegion 则写入你提供的缓冲区，不需要释放。两者混淆会导致每次调用稳定泄漏几十字节，跑久了非常可观。用 RAII 包装比靠记性可靠。更稳妥的写法是让 RAII 对象在构造时就完成获取、析构时释放，任何中途 return 都不会漏；如果必须在同一函数里多次获取，尽量让作用域与生命周期一一对应。",
      },
      {
        type: "h",
        text: "工具链：ASan、heapprofd 与 meminfo",
      },
      {
        type: "p",
        text: "ASan 能在越界、use-after-free、泄漏发生时给出分配栈，但需要 debuggable 应用 + wrap.sh（部分场景还需要 root），并且会显著拖慢运行、放大内存。HWASan 在 arm64 上以更低开销提供类似能力，需要 Android 10 以上。heapprofd 是 Perfetto 的 native 堆采样分析器，按采样间隔记录分配栈，对线上/准线上场景更友好，需要应用标记 profileable 或 debuggable。日常排查先用 dumpsys meminfo 看 Native Heap 的 PSS 趋势，再用工具定位具体栈。选择工具的顺序应该是：先用 meminfo 判断「哪一类内存在涨」，再用 heapprofd 找「哪些栈在分配」，最后用 ASan 在可复现环境里拿到精确行号。反过来做，往往会在一个只占 5% 的分配点上耗掉一天。heapprofd 的采样间隔决定精度与开销，4096 字节适合长时间抓取，排查小对象泄漏时可以调小；看结果要按分配字节数排序，而不是按分配次数，否则会被大量小对象带偏。",
      },
      {
        type: "code",
        title: "ASan 的 wrap.sh 与 heapprofd 配置",
        code: `# 1) ASan：把 libclang_rt.asan-*-android.so 与 wrap.sh 放进 lib/<abi>/
#!/system/bin/sh
HERE="$(cd "$(dirname "$0")" && pwd)"
export ASAN_OPTIONS=log_to_syslog=false:detect_leaks=1
exec "$HERE/libclang_rt.asan-aarch64-android.so" "$@"

# 2) heapprofd：抓 10 秒 native 分配
adb shell perfetto -c - --txt -o /data/misc/perfetto-traces/heap.pftrace <<EOF
buffers: { size_kb: 65536 }
data_sources: {
  config {
    name: "android.heapprofd"
    target_buffer: 0
    heapprofd_config {
      sampling_interval_bytes: 4096
      duration_ms: 10000
      process_cmdline: "com.example.app"
    }
  }
}
EOF`,
        language: "bash",
      },
      {
        type: "p",
        text: "内存池解决的是碎片与分配开销，不是泄漏。固定大小对象用 free list；每帧临时数据用 monotonic arena，帧末整体重置；跨线程释放要回到所属线程的池，否则需要锁或无锁队列。池化之后 RSS 往往不会立刻下降，因为释放的内存还在 allocator 手里——需要时用 madvise(MADV_DONTNEED) 或 malloc_trim 归还大块。面试追问「池子越大越好吗」：不是，池的上限要跟设备内存等级挂钩，低端机上一个 64 MB 的缓存池就是 OOM 的种子。池的另一个陷阱是「池化之后忘了统计」：池内空闲块也算在 RSS 里，如果不设上限、不做 trim，池本身就会变成新的泄漏。上线前应该给池加可观测指标：当前占用、命中率、trim 次数。池的容量也应该可配置，方便按设备档位调整，而不是编译期写死一个数。",
      },
    ],
    deepDive: [
      { type: "h", text: "OOM、LMKD 与「内存看起来没超」" },
      {
        type: "p",
        text: "Android 没有 swap，内核通过内存压力与 LMKD 决定杀谁，进程的 adj（oom_score_adj）决定优先级。native 大块分配失败时 new 会抛 bad_alloc，但更常见的是「还没到失败就被杀」。所以内存优化的目标是降低 PSS 峰值与后台占用，而不是等 bad_alloc 出现；崩溃报告里 native OOM 往往表现为进程静默消失，而不是 tombstone。看内存也不能只看单个进程，还要看系统 MemAvailable 与后台进程的 adj，理解「谁会被先杀」，才能解释为什么某些机型上退出后台就必现。",
      },
      {
        type: "table",
        headers: ["工具", "能回答的问题", "不能回答的问题"],
        rows: [
          ["ASan / LSan", "这次越界 / 泄漏发生在哪一行、谁分配的", "线上的真实内存分布"],
          ["heapprofd", "一段时间内哪些调用栈在大量分配", "每一次分配的精确序列"],
          ["dumpsys meminfo", "各类内存的 PSS 占比与趋势", "具体是哪一行代码"],
          ["simpleperf", "CPU 时间花在哪", "内存分配来源"],
        ],
      },
      {
        type: "code",
        title: "把 JNI 字符串交给 RAII",
        code: `class ScopedUtfChars {
public:
    ScopedUtfChars(JNIEnv* env, jstring text)
        : env_(env), text_(text) {
        chars_ = text == nullptr
            ? nullptr
            : env->GetStringUTFChars(text, nullptr);
    }
    ~ScopedUtfChars() {
        if (chars_ != nullptr) env_->ReleaseStringUTFChars(text_, chars_);
    }
    ScopedUtfChars(const ScopedUtfChars&) = delete;
    ScopedUtfChars& operator=(const ScopedUtfChars&) = delete;

    const char* c_str() const { return chars_; }

private:
    JNIEnv* env_;
    jstring text_;
    const char* chars_ = nullptr;
};`,
      },
      {
        type: "p",
        text: "线上一旦怀疑 native 泄漏，最有效的手段往往不是工具，而是「复现路径 + 差分」。固定一次用户操作序列，用 dumpsys meminfo 在操作前后各采一次，比较 Native Heap 的 PSS 与分配次数；重复 N 次，看曲线是否线性增长。线性增长几乎一定是泄漏，阶梯式增长更像缓存，居高不下但不增长则是峰值问题。差分时一定要让应用回到同一个静止状态，否则页面缓存、JIT、线程栈的波动会淹没真正的信号。另一个技巧是对比「同一操作重复 N 次」的斜率，而不是绝对值，斜率能抵消启动时的固定开销；若斜率稳定为正，再回到 heapprofd 看具体栈，这时你已经知道问题一定能复现。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "面试追问：PSS 降了，为什么还会 OOM",
        text: "因为 OOM 不是由单一进程的 PSS 决定的，而是系统整体可用内存与回收能力。还要看文件页、共享库、线程栈、GPU/显存、以及是否有大块虚拟地址未映射。用 /proc/self/smaps 按类别看，别只盯一个总数。",
      },
    ],
    interview: [
      {
        q: "ASan 报 leak 但 Java 堆完全正常，怎么解释？",
        a: "ASan 检测的是 native 堆（malloc/new）的泄漏，与 ART 堆无关。JNI 字符串未释放、global ref 未删除、线程未回收、native 缓存无上限，都会表现为 native 堆持续增长，而 Java 堆因为 GC 正常看起来毫无异常。",
      },
      {
        q: "为什么说内存池不能解决泄漏，还可能掩盖泄漏？",
        a: "池只复用内存，不改变「谁负责释放」的语义。泄漏的块如果被池回收，反而会被再次分配出去，让错误延迟暴露甚至变成数据错乱。池适合高频小对象的开销优化，泄漏要靠所有权设计和 ASan/heapprofd 发现。",
      },
    ],
    quiz: [
      {
        q: "PSS 与 RSS 的关键区别是？",
        options: [
          "PSS 只统计私有页",
          "PSS 包含 swap，RSS 不包含",
          "PSS 只统计 native 堆",
          "PSS 把共享页按共享进程数分摊后计入",
        ],
        answer: 3,
        explanation:
          "RSS 把共享页完整计入每个进程，容易重复计算；PSS 把共享页按共享进程数分摊，更接近真实占用。",
      },
      {
        q: "要定位 native 堆上「哪些调用栈在大量分配」，最直接的工具是？",
        options: [
          "Java 的 MAT 堆转储",
          "Perfetto 的 heapprofd（或 ASan/LSan）",
          "logcat 里的 GC 日志",
          "adb shell top 的 CPU 占用",
        ],
        answer: 1,
        explanation:
          "heapprofd 按采样记录 native 分配栈，ASan/LSan 在可复现环境里给出精确分配栈；MAT 与 GC 日志面向 Java 堆。",
      },
    ],
    exercise: {
      title: "模拟 native 堆的记账与检查点",
      brief:
        "浏览器沙箱里没有 ASan，也没有 Perfetto，所以这里用纯 C++ 模拟一次内存排查：记录每次分配与释放，跟踪当前存活字节、峰值字节，并用「检查点」区分「历史遗留」与「这一轮新增的泄漏」。真实的 heapprofd 用分配时间戳做同样的切分。",
      requirements: [
        "读取操作数 q，随后 q 条操作",
        "A id size：分配，size <= 0 或 id 已存活时忽略",
        "F id：释放，未知 id 或重复释放时忽略",
        "C：设置检查点，此后新分配的块才算「本轮泄漏」",
        "输出 live_bytes、peak_bytes、leaked_bytes 三行",
        "leaked_bytes 只统计最后一次检查点之后分配、且当前仍存活的字节；没有检查点时统计全部存活字节",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <cstdint>

struct Allocation {
    std::int64_t size = 0;
    std::int64_t epoch = 0;   // 分配时所在的检查点轮次
};

class HeapTracker {
public:
    void allocate(int id, std::int64_t size) {
        // TODO: 校验 size 与重复 id，记录分配与峰值
    }

    void free(int id) {
        // TODO: 未知或重复释放时忽略
    }

    void checkpoint() {
        // TODO: 进入下一轮
    }

    std::int64_t leaked() const {
        // TODO: 只统计 epoch >= checkpointEpoch_ 的存活块
        return 0;
    }

    std::int64_t liveBytes() const { return liveBytes_; }
    std::int64_t peakBytes() const { return peakBytes_; }

private:
    std::unordered_map<int, Allocation> live_;
    std::int64_t liveBytes_ = 0;
    std::int64_t peakBytes_ = 0;
    std::int64_t epoch_ = 0;
    std::int64_t checkpointEpoch_ = 0;
};

int main() {
    int q = 0;
    if (!(std::cin >> q)) return 0;
    HeapTracker tracker;

    for (int i = 0; i < q; ++i) {
        char op = 0;
        std::cin >> op;
        if (op == 'A') {
            int id = 0;
            std::int64_t size = 0;
            std::cin >> id >> size;
            tracker.allocate(id, size);
        } else if (op == 'F') {
            int id = 0;
            std::cin >> id;
            tracker.free(id);
        } else if (op == 'C') {
            tracker.checkpoint();
        }
    }

    std::cout << "live_bytes: " << tracker.liveBytes() << '\\n';
    std::cout << "peak_bytes: " << tracker.peakBytes() << '\\n';
    std::cout << "leaked_bytes: " << tracker.leaked() << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <cstdint>

struct Allocation {
    std::int64_t size = 0;
    std::int64_t epoch = 0;
};

class HeapTracker {
public:
    void allocate(int id, std::int64_t size) {
        if (size <= 0) return;
        if (live_.find(id) != live_.end()) return;

        live_[id] = Allocation{size, epoch_};
        liveBytes_ += size;
        if (liveBytes_ > peakBytes_) peakBytes_ = liveBytes_;
    }

    void free(int id) {
        const auto it = live_.find(id);
        if (it == live_.end()) return;
        liveBytes_ -= it->second.size;
        live_.erase(it);
    }

    void checkpoint() {
        ++epoch_;
        checkpointEpoch_ = epoch_;
    }

    std::int64_t leaked() const {
        std::int64_t total = 0;
        for (const auto& entry : live_) {
            if (entry.second.epoch >= checkpointEpoch_) total += entry.second.size;
        }
        return total;
    }

    std::int64_t liveBytes() const { return liveBytes_; }
    std::int64_t peakBytes() const { return peakBytes_; }

private:
    std::unordered_map<int, Allocation> live_;
    std::int64_t liveBytes_ = 0;
    std::int64_t peakBytes_ = 0;
    std::int64_t epoch_ = 0;
    std::int64_t checkpointEpoch_ = 0;
};

int main() {
    int q = 0;
    if (!(std::cin >> q)) return 0;
    HeapTracker tracker;

    for (int i = 0; i < q; ++i) {
        char op = 0;
        std::cin >> op;
        if (op == 'A') {
            int id = 0;
            std::int64_t size = 0;
            std::cin >> id >> size;
            tracker.allocate(id, size);
        } else if (op == 'F') {
            int id = 0;
            std::cin >> id;
            tracker.free(id);
        } else if (op == 'C') {
            tracker.checkpoint();
        }
    }

    std::cout << "live_bytes: " << tracker.liveBytes() << '\\n';
    std::cout << "peak_bytes: " << tracker.peakBytes() << '\\n';
    std::cout << "leaked_bytes: " << tracker.leaked() << '\\n';
    return 0;
}`,
      hint: "分配时把当前 epoch 写进 Allocation；检查点让 epoch 加一并更新 checkpointEpoch_；leaked 遍历存活表，只累加 epoch 不小于基线的块。峰值在分配后立即更新。",
      success: "你现在能把「内存涨了」拆成分配、释放与检查点三件事。最后一节把它们放进时间轴：采样、trace 与延迟分位数。",
      tests: [
        {
          name: "无检查点，全部存活",
          stdin: "3\nA 1 1024\nA 2 2048\nF 1\n",
          expected: "live_bytes: 2048\npeak_bytes: 3072\nleaked_bytes: 2048\n",
        },
        {
          name: "净减少但仍有新增泄漏",
          stdin: "4\nA 1 1024\nC\nA 2 100\nF 1\n",
          expected: "live_bytes: 100\npeak_bytes: 1124\nleaked_bytes: 100\n",
        },
        {
          name: "重复分配与重复释放",
          stdin: "7\nA 1 100\nA 1 200\nF 1\nF 1\nA 2 0\nC\nA 3 50\n",
          expected: "live_bytes: 50\npeak_bytes: 100\nleaked_bytes: 50\n",
        },
      ],
    },
  },
  {
    id: "android-profiling",
    trackId: "android",
    order: 0,
    chapter: "扩展 06 / 性能剖析",
    title: "simpleperf、Perfetto 与延迟分位数",
    subtitle: "先证明慢在哪，再证明变快了。",
    difficulty: 3,
    minutes: 40,
    tags: ["simpleperf", "Perfetto", "火焰图", "延迟"],
    objectives: [
      "选择合适的采样工具并把「慢」拆成时间与原因",
      "读懂 on-CPU 与 off-CPU 火焰图的不同含义",
      "用分位数而不是平均值描述延迟",
      "避开微基准与频率漂移带来的错误结论",
    ],
    concepts: [
      {
        type: "p",
        text: "性能问题先分类，再选工具：CPU 密集（采样看热点）、内存（RSS/PSS、heapprofd）、IO 与锁（Perfetto 看阻塞与调度）、渲染（帧时间线）。用错工具最常见的后果是「优化了一个只占 3% 的函数」。所有优化都应该有基线：同一台设备、同一份数据、同一个频率策略、至少 5 次重复。分类的依据是「时间花在哪种资源上」，而不是「哪个函数看起来慢」：同一个卡顿，可能是 CPU 跑满，也可能是线程在等一把锁；前者优化指令，后者优化临界区，方向完全相反。",
      },
      {
        type: "h",
        text: "simpleperf：采样式 CPU profiler",
      },
      {
        type: "p",
        text: "simpleperf 基于 Linux perf_event，按固定频率中断采样 PC 与调用栈，统计每个符号出现的比例。它给的是「CPU 时间花在哪」的统计估计，不是精确调用次数。符号解析依赖未剥离的 .so：发布包被 strip 后只能看到 [unknown]，所以要在构建产物里保留带符号的版本，并用 --symdir 指向它。采样频率越高，统计越稳，开销也越大；默认约 4 kHz 已经足够定位热点。采样还有一层统计误差：热点占比 5% 的函数，在几千个样本里也可能有正负 1% 的波动；比较两个版本的 3% 差异时，先确认样本量是否足够，否则容易把噪声当成优化效果。如果热点集中在少数几个符号，先看这些符号是否内联折叠了多个小函数，「某个函数占 30%」有时只是它把调用都吸收进来了。",
      },
      {
        type: "code",
        title: "采集与报表",
        code: `# 抓 10 秒，带调用栈
adb shell simpleperf record -p $(adb shell pidof com.example.app) \\
    -g --duration 10 -o /data/local/tmp/perf.data

# 拉回本地，用未剥离的符号目录解析
adb pull /data/local/tmp/perf.data .
simpleperf report -i perf.data \\
    --symdir build/intermediates/merged_native_libs/release/out/lib/arm64-v8a \\
    --sort symbol --percent-limit 1

# 硬件计数器：判断是算得多还是等得多
simpleperf stat -p $(adb shell pidof com.example.app) \\
    -e cycles,instructions,cache-misses --duration 5`,
        language: "bash",
      },
      {
        type: "table",
        headers: ["工具", "回答的问题", "代价 / 限制"],
        rows: [
          ["simpleperf record", "CPU 热点与调用栈", "采样开销随频率上升"],
          ["simpleperf stat", "cycles、instructions、cache-misses", "依赖内核计数器支持"],
          ["Perfetto", "调度、阻塞、帧时间线、跨进程", "数据量大，需要会读 trace"],
          ["google-benchmark", "同一函数的 A/B 对比", "只覆盖你写的那段代码"],
          ["heapprofd", "native 分配热点", "采样，不记录每次分配"],
        ],
      },
      {
        type: "h",
        text: "Perfetto：把「慢」拆成时间和原因",
      },
      {
        type: "p",
        text: "一次卡顿可能是：线程没被调度（runnable 等待）、等锁、等 IO、真的在算、或者在等 vsync。只看 CPU 采样无法区分这些，必须看调度事件与 trace 切片。Perfetto 的 ftrace 数据源能看到 sched_switch、cpu_frequency 与 gfx 帧事件；自己埋点则用 ATrace_beginSection 或 Perfetto SDK 的 TrackEvent，给关键阶段打上可读的名字。原则是：埋点粒度对齐「人能解释的阶段」，不要给每个函数都埋点。trace 里最值得先看的是主线程的 state 切片：Running、Runnable、Sleeping 的比例直接告诉你瓶颈类别——Running 高就是真的在算，Runnable 高说明在抢 CPU，Sleeping 高则要继续找它等的是锁、IO 还是 vsync。",
      },
      {
        type: "code",
        title: "给关键阶段埋点",
        code: `#include <android/trace.h>

void renderFrame() {
    ATrace_beginSection("renderFrame");
    uploadTextures();
    drawScene();
    ATrace_endSection();
}

// Perfetto SDK：类别 + 名称会直接出现在 trace 时间线上
// #include <perfetto.h>
// PERFETTO_TRACK_EVENT_STATIC_STORAGE();
// void decodeFrame() {
//     TRACE_EVENT("rendering", "decodeFrame");
// }`,
      },
      {
        type: "p",
        text: "微基准最常见的四个坑：编译器把结果优化掉（用 DoNotOptimize / ClobberMemory）、输入太小全在 L1、没有 warmup 导致第一次包含页错误与频率爬升、以及只测一次就下结论。google-benchmark 会做多次迭代并给出中位数与标准差，但不会替你解决频率漂移和热降频。Android 上还要注意 big.LITTLE：同一个线程可能在不同核上跑，ns/op 的方差会明显大于桌面。如果标准差超过 5%，先别下结论，检查频率、后台进程与输入是否稳定；标准差大时中位数比平均值更可信。另一个常见错误是把吞吐与延迟混为一谈：批量处理的吞吐上去了，单次延迟可能更差，交互式场景必须分开测。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "锁频与散热",
        text: "桌面可以把 governor 设成 performance，Android 上通常没有权限，只能用 adb shell cmd power set-fixed-performance-mode-enabled true（部分设备与版本可用），或者依赖多次重复取中位数。测试长任务时，前 30 秒和后 30 秒的频率可能完全不同；把温度、频率、电量一起记录，才能解释「昨天快今天慢」。记录时至少注明是否开启了固定性能模式，否则复测结果没有可比性。",
      },
      {
        type: "h",
        text: "火焰图与延迟分位数",
      },
      {
        type: "p",
        text: "火焰图的横轴是采样占比，不是时间顺序；宽度代表该栈出现在样本里的频率，所以「宽」等于「耗 CPU」。on-CPU 火焰图回答「算在哪」，off-CPU 火焰图（simpleperf --trace-offcpu 或 Perfetto 的调度分析）回答「等在哪」。两者要分开看，混在一起会把阻塞误判成计算。延迟则必须看分位数：平均 8 ms 可能掩盖 p99 的 60 ms 卡顿；帧预算在 60 Hz 下是 16.7 ms，90 Hz 是 11.1 ms，120 Hz 是 8.3 ms。报告至少给 p50 / p90 / p99 / max 与样本数，并说明测量条件。火焰图还有一个使用前提：符号必须正确。内联、strip 与 JIT 生成的代码都会让火焰图出现断层；遇到大面积 [unknown] 时，先修符号，再谈优化。另外，火焰图按调用栈聚合，递归会被折叠成一层，读图时别把自耗时与累积耗时搞混。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：采样分析为什么会骗你" },
      {
        type: "p",
        text: "采样有偏差（skid）：中断到达时 PC 可能已经越过真正耗时的指令。内联会把多层调用折叠成一个符号，短函数可能一次都没被采到，tail call 会丢掉栈帧，缺少符号时只剩 [unknown]。此外，CPU 频率变化会让「样本占比」与「实际时间占比」不完全一致。所以采样结论要交叉验证：换一个频率再采一次，或者用 stat 看 cycles 与 instructions 的比例。",
      },
      {
        type: "code",
        title: "分位数比平均值诚实",
        code: `double percentile(std::vector<double> samples, double p) {
    if (samples.empty()) return 0.0;
    std::sort(samples.begin(), samples.end());
    const std::size_t index =
        static_cast<std::size_t>(p * (samples.size() - 1));
    return samples[index];
}

// 报告 p50 / p90 / p99 / max，并附上样本数
// 只有平均值时，长尾会被完全藏起来`,
      },
      {
        type: "p",
        text: "trace 到手后，高效的阅读顺序是：先看 CPU 频率与大小核分布，确认不是降频导致的整体变慢；再看 sched 的 runnable 时间，区分「没机会跑」与「跑得慢」；最后才进到函数级采样。这个顺序能避免一开始就扎进细节，也能快速排除环境因素。报告结论时，把「测了什么、怎么测、结果如何、置信度多少」写清楚：设备型号、系统版本、构建类型、输入规模、重复次数、p50/p99。缺了这些，数字既不可复现，也没法和下一次回归对比。对跨进程问题（例如 App 与系统服务），要把两边的 trace 放在同一时间轴对齐，单进程 trace 会漏掉等待的另一半；同时把 trace 与代码版本绑定，否则一周后没人能解释那条 40 ms 的切片对应哪次提交。频率与温度也必须写进报告，否则换个人复测就会得到不同的数字。",
      },
      {
        type: "table",
        headers: ["指标", "含义", "常见误用"],
        rows: [
          ["平均延迟", "总时间 / 次数", "掩盖长尾，不能代表用户体验"],
          ["p99", "99% 的请求不超过该值", "样本太少时不可信，要给样本数"],
          ["帧率", "每秒渲染帧数", "平均 60 也可能频繁掉帧"],
          ["CPU 占用", "CPU 时间占比", "降 CPU 不一定降延迟，可能只是更多等待"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "一次只改一个变量",
        text: "A/B 对照、固定输入、固定设备与版本、记录温度与频率。把「优化前后」做成可复现的实验，比在评审里争论「我感觉快了」有用得多。",
      },
    ],
    interview: [
      {
        q: "simpleperf 显示某个函数占 40%，能直接得出「优化它就能快 40%」吗？",
        a: "不能。40% 是采样估计，且只在当前输入、当前频率下成立；如果它受内存带宽限制，优化指令数收益有限；如果它只是被调用得多但每次很快，去掉调用点可能比优化函数体更有效。正确做法是结合 stat 的 cycles/instructions 与调用图，确认瓶颈类型后再动手。",
      },
      {
        q: "为什么延迟报告必须给分位数，而不是只给平均？",
        a: "用户感知由最差的那部分请求决定。平均 8 ms 可能对应 p99 的 60 ms，表现为周期性卡顿；而平均值被大量快请求拉低，完全掩盖长尾。报告 p50/p90/p99/max 与样本数，才能判断是否满足帧预算。",
      },
    ],
    quiz: [
      {
        q: "simpleperf 采样报表里某个符号占 40%，这个数字的含义是？",
        options: [
          "该函数被调用了 40% 的次数",
          "约 40% 的样本落在这个符号上，是对 CPU 时间分布的统计估计",
          "该函数精确消耗了 40% 的指令",
          "该函数分配了 40% 的内存",
        ],
        answer: 1,
        explanation:
          "采样 profiler 统计的是样本落在各符号上的比例，用来估计 CPU 时间分布，不是精确调用次数或指令数。",
      },
      {
        q: "平均帧耗时 8 ms、目标 60 Hz，最可能被掩盖的问题是什么？",
        options: [
          "安装包体积",
          "CPU 温度一定过高",
          "长尾卡顿：p99 可能远超 16.7 ms 的帧预算",
          "内存一定泄漏",
        ],
        answer: 2,
        explanation:
          "平均值会被大量快帧拉低，无法反映偶发的超预算帧；必须看 p99/max 才能发现卡顿。",
      },
    ],
    exercise: {
      title: "从采样计数到热点占比",
      brief:
        "浏览器沙箱里没有 perf_event，也没有 Perfetto，所以这里用纯 C++ 模拟 simpleperf report 的最后一步：把采样计数按符号聚合，找出占比最高的符号。真实工具的输出格式更复杂，但聚合与百分比计算是同一套逻辑。",
      requirements: [
        "读取 n，随后 n 组「符号 计数」，符号不含空格",
        "同名符号的计数累加；计数为负时按 0 处理",
        "samples 是所有符号计数之和，symbols 是去重后的符号个数",
        "占比保留一位小数，用整数运算完成四舍五入（不要依赖浮点格式）",
        "占比相同时取字典序更小的符号；总样本为 0 时输出 top: (none) 与 share: 0.0%",
      ],
      starter: `#include <iostream>
#include <map>
#include <string>
#include <cstdint>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::map<std::string, std::int64_t> counts;
    for (int i = 0; i < n; ++i) {
        std::string symbol;
        std::int64_t count = 0;
        std::cin >> symbol >> count;
        // TODO: 聚合计数，负值按 0 处理
    }

    std::int64_t total = 0;
    std::string top;
    std::int64_t topCount = 0;
    // TODO: 求和并选出 top（并列取字典序最小）

    std::cout << "top: " << (top.empty() ? "(none)" : top) << '\\n';
    // TODO: 输出 share、samples、symbols
    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <string>
#include <algorithm>
#include <cstdint>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::map<std::string, std::int64_t> counts;
    for (int i = 0; i < n; ++i) {
        std::string symbol;
        std::int64_t count = 0;
        std::cin >> symbol >> count;
        counts[symbol] += std::max<std::int64_t>(count, 0);
    }

    std::int64_t total = 0;
    std::string top;
    std::int64_t topCount = 0;
    bool hasTop = false;
    for (const auto& entry : counts) {
        total += entry.second;
        if (!hasTop || entry.second > topCount) {
            hasTop = true;
            top = entry.first;
            topCount = entry.second;
        }
    }

    std::int64_t permille = 0;
    if (total > 0) {
        permille = (topCount * 1000 + total / 2) / total;
    }

    std::cout << "top: " << (hasTop && total > 0 ? top : "(none)") << '\\n';
    std::cout << "share: " << (permille / 10) << '.' << (permille % 10) << "%\\n";
    std::cout << "samples: " << total << '\\n';
    std::cout << "symbols: " << counts.size() << '\\n';
    return 0;
}`,
      hint: "std::map 本身按字典序遍历，遇到严格大于当前最大值的计数才替换，天然实现「并列取字典序最小」。百分比用 (topCount * 1000 + total / 2) / total 得到千分比，再拆成整数位与小数位。",
      success: "你已经走完从采样到结论的链路。把这六节连起来，就是一次完整的 Android native 性能工程闭环。",
      tests: [
        {
          name: "并列取字典序最小",
          stdin: "3\nmain 10\nrender 30\nmain 20\n",
          expected: "top: main\nshare: 50.0%\nsamples: 60\nsymbols: 2\n",
        },
        {
          name: "全零样本",
          stdin: "2\na 0\nb 0\n",
          expected: "top: (none)\nshare: 0.0%\nsamples: 0\nsymbols: 2\n",
        },
        {
          name: "四舍五入到 66.7%",
          stdin: "2\na 1\nb 2\n",
          expected: "top: b\nshare: 66.7%\nsamples: 3\nsymbols: 2\n",
        },
      ],
    },
  },
];
