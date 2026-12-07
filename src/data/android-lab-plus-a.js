// Native Lab · Android 扩展包 A。
// 前四课归入 curriculum.js 的 android-performance（Native 性能基础），
// 后两课归入 android-jni（构建与 JNI 边界）。
// 所有练习都是纯 C++20 的 stdin/stdout 程序，JNI 课用字符串描述符与句柄表
// 模拟真实边界语义，不需要 Android 运行时，也不依赖 ARM intrinsics。
export const ANDROID_LAB_PLUS_A_LESSONS = [
  {
    id: "cache-lines",
    trackId: "android",
    title: "缓存行与访存步长",
    subtitle: "CPU 每次搬 64 字节，你的循环可能只用了 4 字节。",
    difficulty: 2,
    minutes: 32,
    tags: ["cache", "cache-line", "stride", "locality"],
    objectives: [
      "说清缓存行、元素大小与一次访存实际搬运量之间的关系",
      "用步长估算一次遍历会触碰多少条缓存行",
      "解释伪共享为什么会让多线程计数器变慢",
      "用有效字节率判断该改布局还是该换指令",
    ],
    concepts: [
      {
        type: "p",
        text: "缓存行是性能分析里最容易被忽略的单位。你写的是 data[i]，硬件搬的却是它所在的整条 64 字节。理解这一点，才能解释为什么步长 1 的循环比步长 16 的循环快一个数量级，也才能看懂 perf 报告里 cache-misses 与 cache-references 的比例到底在说什么。",
      },
      { type: "h", text: "一条缓存行装得下什么" },
      {
        type: "p",
        text: "L1 数据缓存通常为 32 或 64 KB，按 64 字节分行；一行能放 16 个 int32、8 个 int64 或 16 个 int8。读取一个元素时，同一行的邻居会一起进入缓存。顺序访问因此几乎总能命中，而大跨步访问会让每条被搬进来的行只用到 4 个字节，其余带宽全部浪费。",
      },
      {
        type: "code",
        title: "按步长计算触碰的缓存行",
        code: `constexpr int kLineBytes = 64;
constexpr int kIntsPerLine = kLineBytes / sizeof(std::int32_t); // 16

// 只访问下标 0, stride, 2*stride, ...
int lineOf(int index) { return index / kIntsPerLine; }

// 统计不同行号的数量，就是这次遍历触碰的缓存行数
std::set<int> touched;
for (int i = 0; i < n; i += stride) touched.insert(lineOf(i));`,
      },
      {
        type: "p",
        text: "步长 1 时 16 次访问共享一行，有效利用率是 100%；步长 16 时每次访问都落在新行，利用率只有 6.25%；步长 17 更糟，既跨行，又让硬件预取器难以识别固定模式。真实数组还受 TLB 影响：工作集跨过多个页时，每次进入新页都可能多一次页表查找。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先算账，再改代码",
        text: "优化布局前先估算：有效字节等于访问次数乘元素大小，搬运字节等于触碰行数乘 64。若两者相差一个数量级，优先改循环顺序或把数据压紧；只有差距不大时，才值得换指令或加预取。",
      },
      { type: "h", text: "伪共享：两个核抢同一行" },
      {
        type: "p",
        text: "多线程计数器各自加锁并不能避免伪共享：两个 atomic 变量若落在同一条缓存行，一个核写入就会让另一个核的整行失效，缓存一致性协议在总线上来回搬运。把热点变量按 64 字节对齐，或让每个线程独占一条行，往往比换锁更快。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：数组一定比链表快吗" },
      {
        type: "p",
        text: "连续数组的优势是顺序访问和可向量化，但链表节点分散，每次跳转都可能 miss；如果节点池化分配、遍历方向固定，预取器仍能部分工作。真正的判断标准是访问模式与工作集大小，而不是容器名字。工作集小于 L2 时，两者差距会明显缩小，链表甚至可能因为插入成本低而更合适。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用一行代码验证对齐",
        text: "打印 sizeof 与 alignas(64) 后的结构体大小，确认热点字段没有和别的字段共享缓存行；再用 simpleperf 对比修改前后的 cache-misses。没有测量数据的对齐，很可能只是增加了内存占用。",
      },
    ],
    exercise: {
      title: "统计步长遍历的缓存行成本",
      brief:
        "读取数组长度与步长，模拟按下标 0、stride、2*stride 的顺序访问一个 int32 数组，统计触碰次数、不同缓存行数与搬运字节，并算出有效字节率。",
      requirements: [
        "读取 n 与 stride，再读取 n 个 int32 元素",
        "缓存行按 64 字节计算，一个 int32 占 4 字节，因此每行 16 个元素",
        "按 i 从 0 开始、每次加 stride 访问，统计触碰次数与不同行号数量",
        "输出 touches、lines、bytes 三行，再输出保留两位小数的 utilization 百分比",
        "stride 小于等于 0 时视为不访问，所有统计为 0",
      ],
      starter: `#include <iostream>
#include <vector>
#include <set>
#include <iomanip>

struct CacheStats {
    int touches = 0;
    int lines = 0;
    long long bytes = 0;
};

CacheStats analyze(int n, int stride) {
    CacheStats stats;
    (void)n;
    (void)stride;
    // TODO: 按 stride 遍历，统计触碰次数与不同缓存行
    return stats;
}

int main() {
    int n = 0, stride = 1;
    if (!(std::cin >> n >> stride)) return 0;
    std::vector<int> data(n);
    for (int& value : data) std::cin >> value;

    const CacheStats stats = analyze(n, stride);
    const double useful = static_cast<double>(stats.touches) * sizeof(int);
    const double utilization =
        stats.bytes == 0 ? 0.0 : useful / stats.bytes * 100.0;

    std::cout << "touches: " << stats.touches << '\\n';
    std::cout << "lines: " << stats.lines << '\\n';
    std::cout << "bytes: " << stats.bytes << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "utilization: " << utilization << "%\\n";
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <set>
#include <iomanip>

struct CacheStats {
    int touches = 0;
    int lines = 0;
    long long bytes = 0;
};

CacheStats analyze(int n, int stride) {
    CacheStats stats;
    if (n <= 0 || stride <= 0) return stats;

    std::set<int> touched;
    for (int i = 0; i < n; i += stride) {
        stats.touches += 1;
        touched.insert(i / 16); // 16 个 int32 正好占满一条 64 字节缓存行
    }
    stats.lines = static_cast<int>(touched.size());
    stats.bytes = static_cast<long long>(stats.lines) * 64;
    return stats;
}

int main() {
    int n = 0, stride = 1;
    if (!(std::cin >> n >> stride)) return 0;
    std::vector<int> data(n);
    for (int& value : data) std::cin >> value;

    const CacheStats stats = analyze(n, stride);
    const double useful = static_cast<double>(stats.touches) * sizeof(int);
    const double utilization =
        stats.bytes == 0 ? 0.0 : useful / stats.bytes * 100.0;

    std::cout << "touches: " << stats.touches << '\\n';
    std::cout << "lines: " << stats.lines << '\\n';
    std::cout << "bytes: " << stats.bytes << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "utilization: " << utilization << "%\\n";
    return 0;
}`,
      hint: "行号就是下标除以 16。用 set 去重后取 size 得到 lines，bytes 是 lines 乘 64，utilization 是 touches 乘 4 除以 bytes 再乘 100。",
      success: "你已经能把访存模式换算成缓存行成本。下一节看看流水线里的另一类等待：分支预测失败。",
      tests: [
        {
          name: "顺序扫描一行",
          stdin: "16\n1\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16\n",
          expected: "touches: 16\nlines: 1\nbytes: 64\nutilization: 100.00%\n",
        },
        {
          name: "步长正好一行",
          stdin:
            "64\n16\n1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33 34 35 36 37 38 39 40 41 42 43 44 45 46 47 48 49 50 51 52 53 54 55 56 57 58 59 60 61 62 63 64\n",
          expected: "touches: 4\nlines: 4\nbytes: 256\nutilization: 6.25%\n",
        },
        {
          name: "步长 3 仍在首行",
          stdin: "10\n3\n1 2 3 4 5 6 7 8 9 10\n",
          expected: "touches: 4\nlines: 1\nbytes: 64\nutilization: 25.00%\n",
        },
      ],
    },
    quiz: [
      {
        q: "一条 64 字节的缓存行最多能放下多少个 int32？",
        options: ["8 个", "16 个", "32 个", "64 个"],
        answer: 1,
        explanation:
          "每个 int32 占 4 字节，64 除以 4 等于 16。按行号计算时，下标除以 16 就是缓存行号。",
      },
      {
        q: "步长 17 的遍历通常比步长 1 慢，最主要的原因是？",
        options: [
          "整数除法比加法慢",
          "每条缓存行只用到少量元素，且固定步长预取容易失效",
          "数组下标越界检查变多",
          "编译器无法使用寄存器",
        ],
        answer: 1,
        explanation:
          "步长 17 跨过整行后还错开一个元素，既降低每条缓存行的有效字节率，又破坏预取器对连续地址的识别。",
      },
    ],
    interview: [
      {
        q: "什么是伪共享？在 Android 上如何避免？",
        a: "两个线程写同一缓存行里的不同变量，缓存一致性协议仍会把整行在核间来回同步，导致性能远低于预期。避免方式是让热点变量按 64 字节对齐、每个线程独占一行，或把计数值按线程聚合后再合并，而不是依赖更细粒度的锁。",
      },
      {
        q: "你如何证明一次缓存优化真的有效？",
        a: "固定输入规模与线程数，先用 simpleperf 记录 cache-misses、cycles 与耗时作为基线，再改布局并重复同样的测量，至少跑五轮取中位数。还要确认优化没有改变结果，否则「变快」可能只是少算了工作。",
      },
    ],
  },
  {
    id: "branch-prediction",
    trackId: "android",
    title: "分支预测与两位计数器",
    subtitle: "流水线最怕的不是算得慢，而是猜错方向。",
    difficulty: 2,
    minutes: 30,
    tags: ["branch", "pipeline", "predictor", "cmov"],
    objectives: [
      "解释分支预测失败为什么要清空流水线",
      "用两位饱和计数器模拟局部历史预测",
      "区分可预测分支与数据相关随机分支",
      "判断何时该用无分支写法，何时保留分支更快",
    ],
    concepts: [
      {
        type: "p",
        text: "现代 CPU 会在分支结果出来之前就推测执行后续指令。猜对时流水线满载，猜错时要清空已经执行的工作，代价通常是十几到二十个周期。分支预测器用历史记录学习模式：循环结束分支几乎总被猜中，而随机数据驱动的分支几乎总猜错。",
      },
      { type: "h", text: "两位饱和计数器" },
      {
        type: "p",
        text: "最经典的预测器给每个分支维护两位状态：强不跳转、弱不跳转、弱跳转、强跳转。连续两次同向才改变预测，因此能过滤偶发抖动。状态在 0 到 3 之间饱和，跳转加一、不跳转减一，预测规则是状态大于等于 2 就猜跳转。",
      },
      {
        type: "code",
        title: "两位饱和计数器的更新",
        code: `// state: 0 强不跳转, 1 弱不跳转, 2 弱跳转, 3 强跳转
bool predictTaken(int state) { return state >= 2; }

int update(int state, bool taken) {
    state += taken ? 1 : -1;
    return std::clamp(state, 0, 3); // 饱和，不回绕
}`,
      },
      {
        type: "p",
        text: "循环分支的模式是连续跳转后退出一次，预测器只在退出时错一次，然后重新学习；交替模式 TNTN 对两位计数器最不友好，几乎每次都错。真实处理器还会结合全局历史、路径信息和间接跳转目标缓存，但两位计数器仍是理解局部预测的好模型。",
      },
      {
        type: "list",
        items: [
          "循环边界分支：模式稳定，预测准确率极高",
          "数据相关分支：取决于输入分布，随机时最难预测",
          "间接调用与虚函数：目标多变，考验目标缓存",
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "无分支不等于更快",
        text: "cmov 能消除分支，但它会强制两条路径都计算，并引入额外的数据依赖。分支高度可预测时，保留分支往往更快；只有分支随机且两路计算都很便宜时，无分支写法才占优。看编译器的代价模型，不如直接看汇编和测量。",
      },
      {
        type: "p",
        text: "工程上更可靠的做法是降低分支密度：把特判移出热循环、用查表代替长链 else if、把数据按条件分区后再批量处理。排序之所以能让某些循环变快，本质上就是把随机分支变成了长时间同向的分支，让预测器重新获得历史。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：分支预测器能被利用吗" },
      {
        type: "p",
        text: "可以。Spectre 一类攻击利用推测执行读取本不该访问的内存，再通过缓存侧信道把结果带出来。防御手段包括推测屏障、索引掩码和编译器插桩。理解预测器不只是性能问题，也是安全边界问题：只要存在秘密相关的分支或地址，推测执行就可能留下痕迹。",
      },
      {
        type: "table",
        headers: ["现象", "常见原因", "验证手段"],
        rows: [
          ["循环退出时固定错一次", "模式切换，计数器尚未回摆", "perf stat 看 branch-misses 总量"],
          ["随机数据下 miss 率高", "数据相关分支，历史无规律", "按条件排序或改成无分支选择"],
          ["虚函数调用开销大", "间接跳转目标多变", "perf record 观察间接调用热点"],
        ],
      },
    ],
    exercise: {
      title: "模拟两位饱和计数器",
      brief:
        "读取一段 T/N 分支序列，用两位饱和计数器逐条预测，统计预测失败次数与准确率。状态初值为 0，表示强不跳转。",
      requirements: [
        "读取 n，再读取 n 个字符，T 表示跳转，N 表示不跳转",
        "状态取 0 到 3，跳转时加一、不跳转时减一，越界时饱和",
        "状态大于等于 2 时预测跳转，否则预测不跳转",
        "每次先预测、再根据实际结果更新状态并统计失败次数",
        "输出 misses 与保留两位小数的 accuracy 百分比",
      ],
      starter: `#include <iostream>
#include <vector>
#include <algorithm>
#include <iomanip>

int countMisses(const std::vector<char>& tokens) {
    int state = 0;
    int misses = 0;
    (void)tokens;
    (void)state;
    // TODO: 逐条预测、比较、更新饱和计数器
    return misses;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<char> tokens(n);
    for (char& token : tokens) std::cin >> token;

    const int misses = countMisses(tokens);
    const double accuracy =
        n == 0 ? 0.0 : (n - misses) * 100.0 / n;
    std::cout << "misses: " << misses << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "accuracy: " << accuracy << "%\\n";
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <algorithm>
#include <iomanip>

int countMisses(const std::vector<char>& tokens) {
    int state = 0;
    int misses = 0;
    for (char token : tokens) {
        const bool taken = (token == 'T');
        const bool predicted = state >= 2;
        if (predicted != taken) ++misses;
        state += taken ? 1 : -1;
        state = std::clamp(state, 0, 3);
    }
    return misses;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<char> tokens(n);
    for (char& token : tokens) std::cin >> token;

    const int misses = countMisses(tokens);
    const double accuracy =
        n == 0 ? 0.0 : (n - misses) * 100.0 / n;
    std::cout << "misses: " << misses << '\\n';
    std::cout << std::fixed << std::setprecision(2);
    std::cout << "accuracy: " << accuracy << "%\\n";
    return 0;
}`,
      hint: "先算 predicted 再更新 state 的顺序不能反。更新后立刻用 clamp 压回 0 到 3，保证饱和而不是回绕。",
      success: "你已经能手工推演预测器的学习过程。接下来把同样的逐元素思维扩展到多条 lane 的归约。",
      tests: [
        {
          name: "连续跳转",
          stdin: "4\nT T T T\n",
          expected: "misses: 2\naccuracy: 50.00%\n",
        },
        {
          name: "全部不跳转",
          stdin: "6\nN N N N N N\n",
          expected: "misses: 0\naccuracy: 100.00%\n",
        },
        {
          name: "两两交替",
          stdin: "8\nT T N N T T N N\n",
          expected: "misses: 6\naccuracy: 25.00%\n",
        },
      ],
    },
    quiz: [
      {
        q: "两位计数器初值为 0，序列为 T、T、T 时，预测失败几次？",
        options: ["0 次", "1 次", "2 次", "3 次"],
        answer: 2,
        explanation:
          "初值 0 预测不跳转，前两次 T 都失败，状态依次升到 1 和 2；第三次状态 2 预测跳转，命中。",
      },
      {
        q: "分支预测失败最主要的时间代价来自哪里？",
        options: [
          "重新取指并清空流水线中已推测执行的工作",
          "整数除法单元被占用",
          "缓存行被写回主存",
          "页表需要重新映射",
        ],
        answer: 0,
        explanation:
          "预测失败后处理器要丢弃错误路径上的指令、恢复寄存器状态并从正确地址重新取指，流水线越深代价越大。",
      },
    ],
    interview: [
      {
        q: "为什么把数据先排序，某些统计循环会明显变快？",
        a: "排序把随机分布的条件分支变成了长时间同向的序列，预测器能稳定命中；未排序时分支结果接近随机，失败率接近 50%。这不是排序本身快，而是它改变了分支的可预测性，代价是排序的 O(n log n) 开销。",
      },
      {
        q: "什么情况下应该考虑无分支写法？",
        a: "分支结果接近随机、两路计算都很便宜、且编译器能生成 cmov 或掩码运算时。若分支高度可预测，或其中一路有昂贵操作，无分支写法会强制两条路径都执行，反而更慢。最终应以汇编和 A/B 测量为准。",
      },
    ],
  },
  {
    id: "simd-reduction",
    trackId: "android",
    title: "SIMD 多累加器与水平归约",
    subtitle: "把一条长依赖链拆成四条，再用一棵树合并。",
    difficulty: 2,
    minutes: 34,
    tags: ["SIMD", "reduction", "lane", "int64"],
    objectives: [
      "解释单累加器为什么会被延迟而不是吞吐卡住",
      "用四条 lane 模拟向量累加器并处理尾部",
      "用树形归约合并部分和，缩短依赖链",
      "区分整数归约的溢出风险与浮点归约的顺序问题",
    ],
    concepts: [
      {
        type: "p",
        text: "SIMD 的收益来自一条指令处理多条 lane，但循环结束时必须把向量寄存器里的多个部分和合并成一个标量，这一步叫水平归约。归约顺序会影响浮点结果，也会影响依赖链长度；整数归约则要关注累加器宽度与溢出。归约写错时，向量化省下的时间会被一次多余的合并或一次越界读全部抵消。",
      },
      { type: "h", text: "多累加器为什么能更快" },
      {
        type: "p",
        text: "单累加器时，每条加法都要等上一条完成，延迟成为瓶颈；拆成 4 条独立 lane 后，四条链并行推进，吞吐由加法单元数量决定。最后用树形归约合并：先两两相加，再合并，深度是 log2(4)，比顺序相加更短。",
      },
      {
        type: "code",
        title: "四条 lane 与树形归约",
        code: `std::array<std::int64_t, 4> lane{0, 0, 0, 0};
for (int i = 0; i + 4 <= n; i += 4) {
    for (int k = 0; k < 4; ++k) lane[k] += data[i + k];
}
std::int64_t total = (lane[0] + lane[1]) + (lane[2] + lane[3]);
// 尾部元素单独累加，不能读整块后丢弃
total += tail;`,
      },
      {
        type: "p",
        text: "水平归约最常见的错误是忘记尾部。n 不是 4 的倍数时，剩余元素必须单独累加；如果直接读整块再丢弃多余 lane，就会越界。另一个错误是归约前就转成窄类型，导致中间结果溢出，最终结果与标量版本不一致。测试时专门覆盖 n 等于 1、3 这类纯尾部输入，能最快暴露边界问题。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "归约顺序与可复现性",
        text: "浮点加法不满足结合律，改变归约顺序会改变末位。需要逐位可复现时，固定 lane 数与归约树；只需要数值接近时，记录容差并在测试里用相对误差比较，而不是要求完全相等。",
      },
      {
        type: "p",
        text: "ARM 的 vaddvq_s32 是硬件水平加法，x86 上则常用 shuffle 加多次向量加法模拟。手写时把归约放在循环外，循环内只做 lane 累加，才能让编译器把归约成本摊薄；若每次迭代都归约一次，依赖链会重新变长。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么加速比达不到 4 倍" },
      {
        type: "p",
        text: "理论加速受限于内存带宽、尾部开销、归约成本和频率。数据规模小、每元素计算少时，瓶颈在加载而非计算；此时 SIMD 只是把等待内存的时间重叠得更好，端到端提升有限。用 roofline 模型估算算术强度，能判断是否值得继续向量化。经验法则是：只有每元素计算量足够大时，向量宽度才会转化为端到端收益。",
      },
      {
        type: "table",
        headers: ["瓶颈", "表现", "对策"],
        rows: [
          ["内存带宽", "大数组顺序读仍然慢", "分块、压缩数据、融合相邻算子"],
          ["尾部开销", "n 很小时向量版更慢", "小尺寸直接走标量路径"],
          ["依赖链", "单累加器吞吐上不去", "多累加器加树形归约"],
        ],
      },
    ],
    exercise: {
      title: "四路部分和与树形归约",
      brief:
        "用四条 int64 lane 模拟向量累加器，按四个一组处理数组，尾部单独求和；最后用树形顺序合并，并同时求出数组最大值。",
      requirements: [
        "读取 n，再读取 n 个 int32 元素",
        "四个元素为一组，第 k 个元素累加到第 k 条 lane",
        "不足一组的尾部元素单独累加，不写入 lane",
        "用 (lane0+lane1)+(lane2+lane3)+tail 的树形顺序求总和",
        "输出 sum 与 max 两行；n 为 0 时两者都输出 0",
      ],
      starter: `#include <iostream>
#include <vector>
#include <array>
#include <cstdint>
#include <algorithm>
#include <limits>

struct Reduction {
    std::int64_t sum = 0;
    std::int64_t max = 0;
};

Reduction reduce(const std::vector<std::int32_t>& data) {
    Reduction result;
    if (data.empty()) return result;

    std::array<std::int64_t, 4> lane{0, 0, 0, 0};
    (void)lane;
    // TODO: 四条 lane 累加，处理尾部，再树形归约并求最大值

    return result;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::int32_t> data(n);
    for (auto& value : data) std::cin >> value;

    const Reduction result = reduce(data);
    std::cout << "sum: " << result.sum << '\\n';
    std::cout << "max: " << result.max << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <array>
#include <cstdint>
#include <algorithm>
#include <limits>

struct Reduction {
    std::int64_t sum = 0;
    std::int64_t max = 0;
};

Reduction reduce(const std::vector<std::int32_t>& data) {
    Reduction result;
    if (data.empty()) return result;

    std::array<std::int64_t, 4> lane{0, 0, 0, 0};
    std::array<std::int64_t, 4> peak{
        std::numeric_limits<std::int64_t>::min(),
        std::numeric_limits<std::int64_t>::min(),
        std::numeric_limits<std::int64_t>::min(),
        std::numeric_limits<std::int64_t>::min()};

    const int n = static_cast<int>(data.size());
    int i = 0;
    for (; i + 4 <= n; i += 4) {
        for (int k = 0; k < 4; ++k) {
            const std::int64_t value = data[i + k];
            lane[k] += value;
            peak[k] = std::max(peak[k], value);
        }
    }

    std::int64_t tailSum = 0;
    std::int64_t tailMax = std::numeric_limits<std::int64_t>::min();
    for (; i < n; ++i) {
        tailSum += data[i];
        tailMax = std::max(tailMax, static_cast<std::int64_t>(data[i]));
    }

    result.sum = (lane[0] + lane[1]) + (lane[2] + lane[3]) + tailSum;
    result.max = std::max({peak[0], peak[1], peak[2], peak[3], tailMax});
    return result;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::int32_t> data(n);
    for (auto& value : data) std::cin >> value;

    const Reduction result = reduce(data);
    std::cout << "sum: " << result.sum << '\\n';
    std::cout << "max: " << result.max << '\\n';
    return 0;
}`,
      hint: "先处理完整四元组，tailSum 与 tailMax 只接住剩余元素；最后按 (0+1)+(2+3) 的顺序合并，别忘记把 tail 加进去。",
      success: "你能把向量累加拆成可并行的部分和，也知道了归约的边界条件。下一节把这种思路落到 int8 点积内核。",
      tests: [
        {
          name: "一组加尾部",
          stdin: "5\n1 2 3 4 5\n",
          expected: "sum: 15\nmax: 5\n",
        },
        {
          name: "两组含负数",
          stdin: "8\n-5 10 -3 2 4 -8 6 -7\n",
          expected: "sum: -1\nmax: 10\n",
        },
        {
          name: "纯尾部",
          stdin: "3\n7 -2 5\n",
          expected: "sum: 10\nmax: 7\n",
        },
      ],
    },
    quiz: [
      {
        q: "四条 lane 的部分和最后应该怎样合并？",
        options: [
          "按 lane0 到 lane3 顺序相加",
          "先两两相加，再合并两个中间结果",
          "只取最大的一条 lane",
          "每次循环内都做一次水平归约",
        ],
        answer: 1,
        explanation:
          "树形归约的依赖深度是 log2(4)，比顺序相加更短；把归约留在循环外还能避免每次迭代都重建依赖链。",
      },
      {
        q: "n 等于 6 时，四路循环会处理几个元素，尾部剩几个？",
        options: ["4 个，剩 2 个", "6 个，剩 0 个", "2 个，剩 4 个", "3 个，剩 3 个"],
        answer: 0,
        explanation:
          "i 从 0 开始，i+4 小于等于 6 时只处理下标 0 到 3，i 变成 4；剩下下标 4 和 5 共两个元素进入尾部。",
      },
    ],
    interview: [
      {
        q: "水平归约为什么会改变浮点结果？",
        a: "浮点加法不满足结合律，同样的数按不同顺序相加可能得到不同的末位。向量化会改变归约树，因此结果与标量顺序版本可能有微小差异；需要可复现时固定归约顺序，否则用相对误差判断等价。",
      },
      {
        q: "多累加器解决的是延迟还是吞吐问题？",
        a: "解决的是单条依赖链造成的延迟暴露。每条加法都要等上一条结果，多条独立累加器让流水线可以交错执行，把加法单元的吞吐吃满；最后再用树形归约合并，额外成本只发生一次。",
      },
    ],
  },
  {
    id: "neon-dot",
    trackId: "android",
    title: "NEON 风格 int8 点积",
    subtitle: "先写对可移植的标量基线，再谈专用指令。",
    difficulty: 3,
    minutes: 38,
    tags: ["NEON", "int8", "dotprod", "quantization"],
    objectives: [
      "解释 int8 点积为什么必须用 32 位累加器",
      "用零点校正实现量化点积的标量基线",
      "按 16 个元素分块并正确处理尾部",
      "理解 requantization 的移位、舍入与饱和",
    ],
    concepts: [
      {
        type: "p",
        text: "量化模型里的点积通常是 int8 输入、int32 累加：权重和激活都减掉零点后相乘，结果累加进 32 位，最后乘缩放因子再饱和回 int8。NEON 的 dotprod 指令能在一条指令里完成多次乘加，但可移植的标量基线同样重要：它既是正确性参照，也是不支持扩展设备上的兜底。在端侧推理里，一次卷积可能包含数十万次这样的点积，累加宽度选错的代价会被放大。",
      },
      { type: "h", text: "零点、累加宽度与 requantization" },
      {
        type: "p",
        text: "两个 int8 相乘最大 16384，累加几百项就会超过 int16，因此累加器至少 32 位。减零点后取值范围仍是负 255 到 255，乘积最大约 65025，更要小心。真实内核用 int32 累加，最后按 multiplier 和 shift 做定点缩放，再用饱和指令压回 int8。量化参数通常来自训练后校准，zeroPoint 与 scale 必须与权重侧保持一致，否则误差会逐层累积。",
      },
      {
        type: "code",
        title: "可移植的 16 元素分块点积",
        code: `std::int32_t dot(const std::int8_t* a, const std::int8_t* b,
                  int n, int zeroPoint) {
    std::int32_t total = 0;
    int i = 0;
    for (; i + 16 <= n; i += 16) {
        std::int32_t block = 0;             // 块内用 32 位累加
        for (int lane = 0; lane < 16; ++lane) {
            const std::int32_t av = a[i + lane] - zeroPoint;
            const std::int32_t bv = b[i + lane] - zeroPoint;
            block += av * bv;
        }
        total += block;
    }
    for (; i < n; ++i) total += (a[i] - zeroPoint) * (b[i] - zeroPoint);
    return total;
}`,
      },
      {
        type: "p",
        text: "NEON 写法通常一次加载 16 个 int8，用 vmull 加宽、vpadal 累加；有 dotprod 时可用 vdotq_s32 一条指令完成四组乘加。手写 intrinsics 前先确认编译器没有自动向量化，并保留纯标量路径用于对比与小尺寸输入。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "溢出不会报错",
        text: "NEON 普通整数加法是回绕，不是饱和。累加器选窄了，结果会安静地错掉，测试还可能因为数据恰好很小而通过。用边界值做测试：负 128、127、零点和最大项数都要覆盖。",
      },
      {
        type: "list",
        items: [
          "输入先减零点，再做乘加，避免把偏移量累加 n 次",
          "累加器用 int32，最后才做缩放与饱和",
          "16 个元素一块，尾部标量处理，绝不越界读整块",
          "小尺寸直接走标量路径，省掉分块与调用开销",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：dotprod 一定比标量快吗" },
      {
        type: "p",
        text: "不一定。小尺寸下加载、尾部与函数调用占主导；内存带宽受限时，乘加单元再宽也喂不饱。dotprod 的收益在计算密集、数据驻留缓存的中大尺寸最明显。还要看编译器是否已经自动向量化，以及是否因为对齐或别名问题退化成标量。用固定随机种子生成输入，分别跑标量与向量路径，是最低成本的回归测试。",
      },
      {
        type: "table",
        headers: ["场景", "建议", "原因"],
        rows: [
          ["n 小于 32", "直接走标量", "尾部与调用开销占比太高"],
          ["无 dotprod 扩展", "vmull 加 vpadal", "基线 NEON 也能获得向量收益"],
          ["有 dotprod", "vdotq_s32", "一条指令完成四组乘加"],
        ],
      },
    ],
    exercise: {
      title: "带零点的 int8 点积与重量化",
      brief:
        "实现一个完全可移植的 int8 点积：两组输入都减去同一个零点后相乘，按 16 个元素分块累加到 int32，最后右移 shift 位并饱和到 int8 范围。",
      requirements: [
        "读取 n、n 个 a 值、n 个 b 值，再读取 zeroPoint 与 shift",
        "每 16 个元素为一块，块内用 int32 累加，块间并入总累加器",
        "不足 16 个的尾部用标量逐项累加",
        "对总累加器做算术右移 shift 位，shift 为 0 时保持不变",
        "把结果截断到负 128 到 127 之间，输出 acc 与 requant 两行",
      ],
      starter: `#include <iostream>
#include <vector>
#include <cstdint>
#include <algorithm>

std::int32_t dotI8(const std::vector<std::int8_t>& a,
                   const std::vector<std::int8_t>& b,
                   int zeroPoint) {
    std::int32_t total = 0;
    (void)a;
    (void)b;
    (void)zeroPoint;
    // TODO: 16 元素分块累加，再处理尾部
    return total;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::int8_t> a(n), b(n);
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a[i] = static_cast<std::int8_t>(value);
    }
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        b[i] = static_cast<std::int8_t>(value);
    }
    int zeroPoint = 0, shift = 0;
    std::cin >> zeroPoint >> shift;

    const std::int32_t acc = dotI8(a, b, zeroPoint);
    const std::int64_t scaled =
        shift > 0 ? (static_cast<std::int64_t>(acc) >> shift) : acc;
    const int requant = static_cast<int>(
        std::clamp<std::int64_t>(scaled, -128, 127));

    std::cout << "acc: " << acc << '\\n';
    std::cout << "requant: " << requant << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <cstdint>
#include <algorithm>

std::int32_t dotI8(const std::vector<std::int8_t>& a,
                   const std::vector<std::int8_t>& b,
                   int zeroPoint) {
    std::int32_t total = 0;
    const int n = static_cast<int>(a.size());
    int i = 0;
    for (; i + 16 <= n; i += 16) {
        std::int32_t block = 0;
        for (int lane = 0; lane < 16; ++lane) {
            const std::int32_t av = a[i + lane] - zeroPoint;
            const std::int32_t bv = b[i + lane] - zeroPoint;
            block += av * bv;
        }
        total += block;
    }
    for (; i < n; ++i) {
        total += (a[i] - zeroPoint) * (b[i] - zeroPoint);
    }
    return total;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<std::int8_t> a(n), b(n);
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        a[i] = static_cast<std::int8_t>(value);
    }
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        b[i] = static_cast<std::int8_t>(value);
    }
    int zeroPoint = 0, shift = 0;
    std::cin >> zeroPoint >> shift;

    const std::int32_t acc = dotI8(a, b, zeroPoint);
    const std::int64_t scaled =
        shift > 0 ? (static_cast<std::int64_t>(acc) >> shift) : acc;
    const int requant = static_cast<int>(
        std::clamp<std::int64_t>(scaled, -128, 127));

    std::cout << "acc: " << acc << '\\n';
    std::cout << "requant: " << requant << '\\n';
    return 0;
}`,
      hint: "块内一定要声明独立的 int32 block，再把 block 加到 total；若直接用 int16 累加会溢出。尾部循环复用同一个 i，从分块结束的位置继续。",
      success: "你已经写出可移植的量化点积基线。下一节跨过语言边界，看看 JNI 如何传递字符串。",
      tests: [
        {
          name: "小数组与右移",
          stdin: "4\n10 20 30 40\n1 2 3 4\n0 3\n",
          expected: "acc: 300\nrequant: 37\n",
        },
        {
          name: "零点校正与整块",
          stdin:
            "18\n2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2 2\n3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3 3\n1 2\n",
          expected: "acc: 36\nrequant: 9\n",
        },
        {
          name: "负值不饱和",
          stdin: "2\n-10 5\n4 -4\n0 0\n",
          expected: "acc: -60\nrequant: -60\n",
        },
      ],
    },
    quiz: [
      {
        q: "int8 点积为什么不能只用 int16 累加？",
        options: [
          "int16 的加法指令更慢",
          "两个 int8 相乘已接近 int16 上限，累加会立刻溢出",
          "NEON 不支持 int16 类型",
          "int16 无法表示负数",
        ],
        answer: 1,
        explanation:
          "两个 int8 相乘最大 16384，已经接近 int16 上限 32767，累加几项就会溢出。用 int32 累加才能保住量化模型的动态范围。",
      },
      {
        q: "requantization 的主要作用是什么？",
        options: [
          "把累加器结果缩放并饱和回 int8 表示范围",
          "把 int8 转成 float 再训练",
          "增加累加器的位宽",
          "消除所有量化误差",
        ],
        answer: 0,
        explanation:
          "量化点积在 int32 域累加，必须按缩放因子还原到输出量纲，并饱和到 int8 范围，才能交给下一层继续计算。",
      },
    ],
    interview: [
      {
        q: "如何保证 NEON 内核与标量基线结果一致？",
        a: "保留一份纯标量实现作为参照，用相同输入对比；测试覆盖边界值、负值、尾部长度和零点；若使用浮点缩放，明确容差。分发层按 CPU 特性选择内核，但两条路径必须共享同一套语义定义。",
      },
      {
        q: "dotprod 指令与普通 NEON 乘加有什么区别？",
        a: "普通做法是 vmull 把 int8 乘积加宽到 int16、再用 vpadal 累加到 int32，需要多条指令；dotprod 的 vdotq_s32 在一个指令里完成四组 int8 乘加并累加进 int32，吞吐更高。但它不是所有 arm64 设备都支持，必须运行时检测。",
      },
    ],
  },
  {
    id: "jni-strings",
    trackId: "android",
    title: "JNI 字符串与签名描述符",
    subtitle: "跨边界的一次拷贝，往往比十次算法优化更贵。",
    difficulty: 2,
    minutes: 36,
    tags: ["JNI", "jstring", "UTF-8", "signature"],
    objectives: [
      "解释 jstring 句柄与 native 字符串之间的拷贝关系",
      "区分 modified UTF-8 的字节长度与 UTF-16 长度",
      "正确配对 GetStringUTFChars 与 Release",
      "解析方法签名中的参数与返回类型描述符",
    ],
    concepts: [
      {
        type: "p",
        text: "JNI 边界上，字符串不是 C++ 的 std::string，而是 Java 堆里的 jstring 句柄。native 代码不能直接读它的字节，必须通过 JNIEnv 的 GetStringUTFChars 或 GetStringRegion 拿到一份拷贝或视图，用完再 Release。跨边界的一次拷贝，往往比十次算法优化更贵。理解句柄与拷贝的边界，才能解释为什么同样的字符串处理在 Java 侧很快、在 JNI 侧却可能成为热点，这类成本很容易被低估。",
      },
      { type: "h", text: "Modified UTF-8 与长度" },
      {
        type: "p",
        text: "JNI 的 UTF-8 是 modified UTF-8：NUL 编码成两字节，补充平面字符用代理对分别编码，因此字节长度不等于字符数。GetStringUTFLength 返回字节数，GetStringLength 返回 UTF-16 码元数。分配缓冲区时要按字节数加一，给结尾的 0 留位置。如果只是读取一小段，GetStringRegion 可以避免整串拷贝，但调用方要自己处理 UTF-16 到 UTF-8 的转换。",
      },
      {
        type: "code",
        title: "安全地取一份 UTF-8 拷贝",
        code: `std::string toUtf8(JNIEnv* env, jstring value) {
    const char* chars = env->GetStringUTFChars(value, nullptr);
    if (chars == nullptr) return {};   // 可能抛出 OutOfMemoryError
    std::string copy(chars);
    env->ReleaseStringUTFChars(value, chars);
    return copy;
}`,
      },
      {
        type: "p",
        text: "GetStringUTFChars 可能返回指向堆内数据的指针，也可能返回临时拷贝，取决于虚拟机实现；Release 之前不能假设它一直有效，更不能把它保存到下一次调用。Android 的 CheckJNI 会把这类误用变成明确崩溃，Release 包则可能静默损坏数据。在 Android 上，CheckJNI 打开后每次 JNI 调用都会做额外校验，性能会下降，但能把悬空引用和错误签名尽早暴露。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "局部引用会累积",
        text: "每次调用返回的 jstring 都是局部引用，只在当前 native 调用内有效。在循环里创建大量字符串而不 DeleteLocalRef，会撑爆局部引用表，典型症状是 local reference table overflow。",
      },
      {
        type: "p",
        text: "方法签名是另一类字符串：它用描述符表示参数与返回值，(I[BLjava/lang/String;)V 表示接收 int、byte 数组和 String，返回 void。解析签名是缓存 jmethodID、做反射桥接和生成胶水代码的基础。解析时必须区分基本类型单字符、对象类型的分号终止和数组前缀，任何一个边界读错，后续参数都会整体错位。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么不要在 JNI 里频繁转换字符串" },
      {
        type: "p",
        text: "每次 GetStringUTFChars 都可能触发拷贝甚至 GC 屏障，Release 还要配对；在循环里对同一字符串反复转换，成本会远超计算本身。更好的做法是一次转换、在 native 侧复用，或直接传 byte 数组与 DirectByteBuffer 绕开字符编码。若必须跨线程保存，要提升为全局引用并自己管理生命周期。缓存 jclass、jmethodID 与 jfieldID 时也要注意类加载器：不同 ClassLoader 加载的同名类不是同一个类，缓存键不能只用类名。",
      },
      {
        type: "table",
        headers: ["场景", "做法", "风险"],
        rows: [
          ["短生命周期只读", "GetStringUTFChars 后立即 Release", "忘记 Release 造成泄漏"],
          ["大字符串", "GetStringRegion 分块读取", "缓冲区越界或截断"],
          ["跨线程缓存", "NewGlobalRef 提升为全局引用", "未 DeleteGlobalRef 泄漏"],
        ],
      },
    ],
    exercise: {
      title: "解析 JNI 方法签名",
      brief:
        "读取一行 JNI 方法签名，解析括号内的每个参数描述符和括号后的返回描述符。对象类型以 L 开头、以分号结尾，数组可以有多维。",
      requirements: [
        "读取一个不含空格的签名字符串，例如 (I[BLjava/lang/String;)V",
        "从左到右解析参数，原样保留每个参数描述符",
        "数组保留所有左方括号，对象类型一直读到分号",
        "输出 params 数量、每个 arg 一行，最后输出 return",
        "返回值支持 V 以及任意合法类型描述符",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

std::string readType(const std::string& sig, std::size_t& pos) {
    const std::size_t start = pos;
    // TODO: 跳过数组维度，再读取基本类型或 L...; 对象类型
    return sig.substr(start, pos - start);
}

int main() {
    std::string sig;
    if (!(std::cin >> sig)) return 0;

    const std::size_t open = sig.find('(');
    const std::size_t close = sig.find(')');
    if (open == std::string::npos || close == std::string::npos ||
        close < open) {
        std::cout << "invalid\\n";
        return 0;
    }

    std::vector<std::string> args;
    std::size_t pos = open + 1;
    while (pos < close) {
        const std::string type = readType(sig, pos);
        if (type.empty() || pos > close) break;
        args.push_back(type);
    }

    std::cout << "params: " << args.size() << '\\n';
    for (std::size_t i = 0; i < args.size(); ++i) {
        std::cout << "arg" << i << ": " << args[i] << '\\n';
    }
    std::cout << "return: " << sig.substr(close + 1) << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

std::string readType(const std::string& sig, std::size_t& pos) {
    const std::size_t start = pos;
    while (pos < sig.size() && sig[pos] == '[') ++pos;
    if (pos >= sig.size()) return sig.substr(start, pos - start);

    if (sig[pos] == 'L') {
        const std::size_t semi = sig.find(';', pos);
        if (semi == std::string::npos) {
            pos = sig.size();
            return sig.substr(start, pos - start);
        }
        pos = semi + 1;
    } else {
        ++pos; // I、J、F、D、Z、B、C、S 都只占一个字符
    }
    return sig.substr(start, pos - start);
}

int main() {
    std::string sig;
    if (!(std::cin >> sig)) return 0;

    const std::size_t open = sig.find('(');
    const std::size_t close = sig.find(')');
    if (open == std::string::npos || close == std::string::npos ||
        close < open) {
        std::cout << "invalid\\n";
        return 0;
    }

    std::vector<std::string> args;
    std::size_t pos = open + 1;
    while (pos < close) {
        const std::string type = readType(sig, pos);
        if (type.empty() || pos > close) break;
        args.push_back(type);
    }

    std::cout << "params: " << args.size() << '\\n';
    for (std::size_t i = 0; i < args.size(); ++i) {
        std::cout << "arg" << i << ": " << args[i] << '\\n';
    }
    std::cout << "return: " << sig.substr(close + 1) << '\\n';
    return 0;
}`,
      hint: "readType 先把所有左方括号吃掉，再看当前字符：L 就找到下一个分号并把 pos 移到分号之后，基本类型只前进一个字符。",
      success: "你已经能读懂 JNI 的类型语言。下一节把这些字符串句柄扩展成对象引用与生命周期管理。",
      tests: [
        {
          name: "单参数返回 void",
          stdin: "(I)V\n",
          expected: "params: 1\narg0: I\nreturn: V\n",
        },
        {
          name: "数组与对象混合",
          stdin: "([BLjava/lang/String;)J\n",
          expected:
            "params: 2\narg0: [B\narg1: Ljava/lang/String;\nreturn: J\n",
        },
        {
          name: "多维数组与对象返回",
          stdin: "(Z[I[Ljava/lang/String;)Ljava/lang/String;\n",
          expected:
            "params: 3\narg0: Z\narg1: [I\narg2: [Ljava/lang/String;\nreturn: Ljava/lang/String;\n",
        },
      ],
    },
    quiz: [
      {
        q: "调用 GetStringUTFChars 之后，必须配对执行什么？",
        options: [
          "DeleteLocalRef",
          "ReleaseStringUTFChars",
          "NewGlobalRef",
          "DetachCurrentThread",
        ],
        answer: 1,
        explanation:
          "GetStringUTFChars 可能锁定或拷贝 Java 字符串，必须用 ReleaseStringUTFChars 释放，否则会阻塞 GC 或造成泄漏。",
      },
      {
        q: "签名 (I[BLjava/lang/String;)V 一共有几个参数？",
        options: ["1 个", "2 个", "3 个", "4 个"],
        answer: 2,
        explanation:
          "括号内依次是 I、[B 和 Ljava/lang/String; 三个描述符，V 在括号外，表示返回 void。",
      },
    ],
    interview: [
      {
        q: "JNI 的 modified UTF-8 与标准 UTF-8 有什么区别？",
        a: "modified UTF-8 把 NUL 编码成两字节 C0 80，补充平面字符用 UTF-16 代理对分别编码，因此同一字符串的字节数与标准 UTF-8 可能不同。跨边界分配缓冲区时要用 GetStringUTFLength 的返回值，不能按字符数估算。",
      },
      {
        q: "局部引用表溢出如何定位与修复？",
        a: "典型日志是 local reference table overflow。先在循环里找创建 jstring 或 jobject 的调用，确认每次迭代是否 DeleteLocalRef；批量处理时用 PushLocalFrame/PopLocalFrame 限制帧内引用数量。CheckJNI 模式能在越界时更早给出明确报错。另外，循环里创建的 jstring 即使不保存，也会占用局部引用槽位。",
      },
    ],
  },
  {
    id: "jni-objects",
    trackId: "android",
    title: "JNI 对象句柄与引用生命周期",
    subtitle: "jobject 不是指针，而是一张表里的临时入场券。",
    difficulty: 3,
    minutes: 40,
    tags: ["JNI", "jobject", "reference", "lifecycle"],
    objectives: [
      "区分局部引用、全局引用与弱全局引用的生命周期",
      "解释为什么不能把局部 jobject 缓存到下一次调用",
      "用句柄表模拟提升、删除与失效访问",
      "掌握全局引用的配对释放与线程约束",
    ],
    concepts: [
      {
        type: "p",
        text: "JNI 里的 jobject 不是 C++ 对象，而是虚拟机句柄表里的一个引用。native 代码拿到的每个 jobject 都有作用域：局部引用随 native 方法返回自动释放，全局引用必须手动 DeleteGlobalRef。把这两类引用混在一起，是 JNI 崩溃与泄漏的主要来源。",
      },
      { type: "h", text: "局部、全局与弱全局" },
      {
        type: "p",
        text: "局部引用在创建它的线程和 native 调用帧内有效，默认至少保证 16 个槽位，Android 上可以更多；循环里创建而不删除会溢出。全局引用跨线程、跨调用有效，必须配对删除；弱全局引用不阻止 GC，使用前要用 IsSameObject 与 nullptr 比较确认对象还活着。",
      },
      {
        type: "code",
        title: "把局部引用提升为全局引用",
        code: `jobject cache = env->NewGlobalRef(local);
if (cache == nullptr) return;   // 内存不足
// ... 可以在后续调用与其它线程中使用
env->DeleteGlobalRef(cache);
cache = nullptr;`,
      },
      {
        type: "p",
        text: "引用比较要用 IsSameObject，而不是 C++ 的等号：同一个对象在不同调用里可能对应不同句柄。判断空引用也用 IsSameObject(obj, nullptr)，不要直接和 nullptr 比较，因为 jobject 在部分实现里不是普通指针。",
      },
      {
        type: "table",
        headers: ["引用类型", "生命周期", "释放方式", "跨线程"],
        rows: [
          ["局部引用", "当前 native 调用", "自动或 DeleteLocalRef", "否"],
          ["全局引用", "直到显式删除", "DeleteGlobalRef", "是"],
          ["弱全局引用", "直到 GC 或删除", "DeleteWeakGlobalRef", "是"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "PushLocalFrame 不是万能",
        text: "PushLocalFrame/PopLocalFrame 能批量回收局部引用，适合在循环里处理大量对象；但 Pop 之后帧内引用立即失效，不能再使用。把帧内创建的引用提升为全局引用，必须在 Pop 之前完成。",
      },
      {
        type: "p",
        text: "对象字段访问同样有边界成本：GetObjectField 返回局部引用，GetIntField 直接读值；频繁访问同一字段应先缓存 jfieldID，而不是每次按名字查找。字段 ID 在类卸载前有效，缓存时要确保类不会被卸载，或接受重新解析的兜底。在性能敏感的路径上，把字段 ID 缓存在 native 结构体里，可以省掉每次查找，但要在类卸载时清理。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：为什么 native 缓存 jobject 会崩" },
      {
        type: "p",
        text: "局部引用在方法返回后就失效，缓存它等于缓存悬空句柄；下一次使用可能读到已被复用的槽位，表现为随机崩溃或类型混淆。正确做法是 NewGlobalRef 提升为全局引用，并在生命周期结束时 DeleteGlobalRef。还要注意线程：JNIEnv 是线程相关的，全局引用可以跨线程，但使用它的线程必须通过 AttachCurrentThread 拿到自己的 JNIEnv。",
      },
      {
        type: "table",
        headers: ["症状", "原因", "修复"],
        rows: [
          ["local reference table overflow", "循环创建未删除", "DeleteLocalRef 或 PushLocalFrame"],
          ["随机崩溃、对象类型错乱", "缓存了局部引用", "提升为全局引用"],
          ["内存只增不减", "全局引用未删除", "配对 DeleteGlobalRef"],
        ],
      },
    ],
    exercise: {
      title: "模拟 JNI 引用句柄表",
      brief:
        "用两个集合模拟局部引用与全局引用。按命令创建、提升、删除和访问句柄，统计合法操作结束后的存活数量与非法操作次数。",
      requirements: [
        "读取命令数 n，随后每行是命令字符与一个整数 id",
        "L id 创建局部引用；id 已存在时记为非法",
        "G id 把局部引用提升为全局引用；id 不是局部引用或已是全局引用时非法",
        "D id 删除局部引用，X id 删除全局引用；目标不存在时非法",
        "U id 访问句柄；既不是局部也不是全局时非法；输出 locals、globals、invalid 三行",
      ],
      starter: `#include <iostream>
#include <set>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::set<int> locals;
    std::set<int> globals;
    int invalid = 0;

    for (int i = 0; i < n; ++i) {
        std::string command;
        int id = 0;
        std::cin >> command >> id;
        (void)command;
        (void)id;
        // TODO: 按 L、G、D、X、U 更新集合与非法计数
    }

    std::cout << "locals: " << locals.size() << '\\n';
    std::cout << "globals: " << globals.size() << '\\n';
    std::cout << "invalid: " << invalid << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <set>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::set<int> locals;
    std::set<int> globals;
    int invalid = 0;

    for (int i = 0; i < n; ++i) {
        std::string command;
        int id = 0;
        std::cin >> command >> id;

        if (command == "L") {
            if (locals.count(id) || globals.count(id)) {
                ++invalid;
            } else {
                locals.insert(id);
            }
        } else if (command == "G") {
            if (!locals.count(id) || globals.count(id)) {
                ++invalid;
            } else {
                locals.erase(id);
                globals.insert(id);
            }
        } else if (command == "D") {
            if (!locals.erase(id)) ++invalid;
        } else if (command == "X") {
            if (!globals.erase(id)) ++invalid;
        } else if (command == "U") {
            if (!locals.count(id) && !globals.count(id)) ++invalid;
        } else {
            ++invalid;
        }
    }

    std::cout << "locals: " << locals.size() << '\\n';
    std::cout << "globals: " << globals.size() << '\\n';
    std::cout << "invalid: " << invalid << '\\n';
    return 0;
}`,
      hint: "提升全局引用时要从 locals 里 erase 再插入 globals，两个集合不重叠。D 和 X 用 erase 的返回值判断是否存在，比先 count 再 erase 更简洁。",
      success: "你已经能把引用生命周期建模成可测试的状态机。回到真实工程时，把每个 New 都配上对应的 Delete，崩溃和泄漏都会少很多。",
      tests: [
        {
          name: "提升后删局部引用",
          stdin: "4\nL 1\nG 1\nU 1\nD 1\n",
          expected: "locals: 0\nglobals: 1\ninvalid: 1\n",
        },
        {
          name: "删除后访问",
          stdin: "5\nL 1\nL 2\nD 1\nU 1\nU 2\n",
          expected: "locals: 1\nglobals: 0\ninvalid: 1\n",
        },
        {
          name: "提升不存在的句柄",
          stdin: "6\nL 7\nG 7\nX 7\nU 7\nL 8\nG 9\n",
          expected: "locals: 1\nglobals: 0\ninvalid: 2\n",
        },
      ],
    },
    quiz: [
      {
        q: "要把一个对象缓存到下一次 native 调用，应该使用？",
        options: ["局部引用", "NewGlobalRef 创建的全局引用", "弱全局引用", "直接保存 jobject 指针"],
        answer: 1,
        explanation:
          "局部引用在 native 方法返回后失效，直接保存会变成悬空句柄。NewGlobalRef 创建的全局引用跨调用有效，但必须配对 DeleteGlobalRef。",
      },
      {
        q: "局部引用在什么时候失效？",
        options: [
          "当前 native 方法返回时",
          "下一次 GC 时",
          "进程退出时",
          "调用 DeleteGlobalRef 时",
        ],
        answer: 0,
        explanation:
          "局部引用绑定当前线程的 native 调用帧，方法返回时自动释放；也可以在帧内用 DeleteLocalRef 提前释放。",
      },
    ],
    interview: [
      {
        q: "全局引用和弱全局引用有什么区别？",
        a: "全局引用会阻止对象被 GC，适合长期缓存，但必须手动 DeleteGlobalRef；弱全局引用不阻止 GC，对象可能随时被回收，使用前要用 IsSameObject 与 nullptr 比较，确认存活后再提升为强引用。两者都可以跨线程。",
      },
      {
        q: "如何排查 local reference table overflow？",
        a: "先看日志确认是局部引用表溢出，再在 native 循环里定位创建 jstring 或 jobject 的调用，检查每次迭代是否 DeleteLocalRef；批量创建时用 PushLocalFrame/PopLocalFrame 限制帧内数量。开启 CheckJNI 能让越界访问更早暴露。",
      },
    ],
  },
];
