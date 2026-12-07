// Native Lab · 综合挑战扩建 F：基准、部署、内存规划、融合与端到端验收。
// 六课均归入 curriculum.js 的 capstone-end（端到端挑战）。
// 纯 C++20、stdin/stdout、确定性输入，无第三方依赖与文件系统访问。

export const CAPSTONE_LAB_PLUS2_F_LESSONS = [
  {
    id: "capstone-bench-suite",
    trackId: "capstone",
    module: "端到端挑战",
    chapter: "P25 / 基准与验收",
    title: "基准测试：让跑分变成可比较的结论",
    subtitle: "预热、中位数、分位数与吞吐归一，决定你看到的是性能还是噪声。",
    difficulty: 3,
    minutes: 30,
    tags: ["benchmark", "median", "percentile", "throughput", "noise"],
    objectives: [
      "用预热与重复采样把冷启动和偶发抖动挡在统计之外",
      "用中位数、p95 与离散度判断一组跑分是否可信",
      "把耗时归一成吞吐，并在多个内核之间给出可复现的胜负结论",
    ],
    concepts: [
      { type: "h", text: "一次跑分里其实有三种时间" },
      {
        type: "p",
        text: "第一段是冷启动：页表还没建立、指令缓存是空的、分配器第一次向系统要内存，第一次执行的耗时会明显高于稳态。第二段是频率爬升与运行时预热：CPU 从低频boost到稳定频率，JIT 或分支预测器也在这段时间进入状态。第三段才是你要测的稳态。基准测试的第一个动作不是计时，而是把前两段扔掉。",
      },
      {
        type: "p",
        text: "样本也不是越多越好。每次计时都有分辨率下限：单次只跑几百纳秒，读到的可能只是时钟中断的量化误差。反过来，单次跑十秒又会把调度、频率变化和外部干扰混进来。可用的做法是固定单次工作量，重复几十次，用统计量描述分布，而不是迷信某一个数字。",
      },
      {
        type: "code",
        title: "采样循环的骨架",
        code: `for (int rep = 0; rep < warmup; ++rep) {
    kernel();                    // 预热结果直接丢弃
}

std::vector<long long> samples;
for (int rep = 0; rep < reps; ++rep) {
    const auto begin = std::chrono::steady_clock::now();
    kernel();
    const auto end = std::chrono::steady_clock::now();
    samples.push_back(std::chrono::duration_cast<std::chrono::nanoseconds>(end - begin).count());
}`,
      },
      {
        type: "table",
        headers: ["统计量", "回答的问题", "对长尾的敏感度"],
        rows: [
          ["最小值", "最好情况能到多快", "完全不敏感"],
          ["中位数", "典型情况有多快", "低"],
          ["均值", "总耗时除以次数", "高，被少数尖刺拉偏"],
          ["p95", "最差 5% 的边界", "高，正是我们要看的"],
          ["离散度", "这组数据是否可信", "直接反映抖动幅度"],
        ],
      },
      {
        type: "p",
        text: "均值把每个样本都算进去，一次 20 毫秒的调度停顿会把它整体抬高，而中位数只看位置，不会被个别极端值拖动。端侧推理的耗时分布通常是右偏的：大多数帧很快，少数帧因为降频、内存回收或大小核迁移而变慢。这种分布下，中位数代表典型体验，p95 代表用户能感知到的卡顿边界，两者都要报，只报均值等于把两类信息都压扁。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "小样本的 p95 就是最大值",
        text: "只有 5 个样本时，第 95 百分位必然落在最后一个样本上，这时的 p95 没有任何统计意义，它只是最大值换了个名字。样本少于二十个时，老老实实报最小值和最大值，别用分位数制造精确感。",
      },
      {
        type: "p",
        text: "分位数的下标要写死。常见约定是升序排列后取 ceil(0.95·m)-1，m 是样本数；m 为 4 时得到下标 3，也就是最大值。这个约定不优雅但可复现，团队内部统一即可，最怕的是各处实现各取各的下标，同一份数据得出两个 p95。",
      },
      {
        type: "code",
        title: "中位数与 p95 的下标",
        code: `std::sort(samples.begin(), samples.end());
const int m = static_cast<int>(samples.size());

const int medianIndex = (m - 1) / 2;          // 偶数个时取偏低的中位数
int p95Index = (95 * m + 99) / 100 - 1;       // ceil(0.95 * m) - 1
p95Index = std::clamp(p95Index, 0, m - 1);`,
      },
      {
        type: "p",
        text: "耗时是绝对量，跨内核比较时必须归一。同一个内核处理 512 个元素用 100 微秒，和处理 4096 个元素用 700 微秒，谁的效率高并不直观。换算成每元素纳秒或每秒百万元素之后，比较才有意义。归一也会暴露另一件事：数据量太小时，固定开销占比过高，吞吐曲线会被函数调用和循环启动压平。",
      },
      {
        type: "table",
        headers: ["现象", "常见原因", "处理方式"],
        rows: [
          ["首个样本远高于其余", "冷启动、缺页、频率未爬升", "丢弃预热轮次"],
          ["离散度超过 15%", "调度抖动、降频、后台任务", "固定环境后重测，或改用中位数"],
          ["双峰分布", "大小核迁移、两档频率", "按簇分别统计，不合并"],
          ["吞吐随规模下降", "缓存溢出、固定开销占比变化", "固定问题规模再比较",],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先固定环境，再谈优化",
        text: "锁频、关掉后台任务、固定线程数和绑核，比换一个更花哨的统计方法有用得多。环境不固定时，两组数据的差异主要来自噪声，任何结论都站不住。把环境写进报告，别人才有办法复现。",
      },
      {
        type: "p",
        text: "还有一个容易忽略的细节：测量本身有开销。每次取样都调用一次时钟，如果内核只有几百纳秒，时钟调用可能占测量成本的十分之一。解决办法是把内核跑很多遍再除以次数，让单次测量成本被摊薄。同理，输出日志、内存分配和异常处理都应在计时区间之外，否则你测到的是测试框架，不是内核。",
      },
      {
        type: "p",
        text: "最后的结论要能回答三个问题：哪个内核更快、快多少、这个差距是否超过噪声。快多少用比值而不是差值，因为差值是绝对量，在不同规模下不可比；是否显著看离散度，两组的中位数差距如果小于各自的抖动幅度，就不能宣称胜负。把这三句话写进报告，比贴一张没有标注的折线图有用。复现性同样重要：同一份代码换台机器差 5% 是正常的，同一台机器跑两次能差 30%，说明环境没控制住或者样本太少。",
      },
    ],
    deepDive: [
      { type: "h", text: "中位数也会骗人" },
      {
        type: "p",
        text: "当分布是双峰时，中位数会落在两个峰之间的谷底，这个位置没有任何一次真实运行会达到。典型场景是大小核迁移：一半样本跑在大核上，一半跑在小核上，中位数恰好落在两者之间，看起来像是一个稳定的中间性能。此时均值也不可靠，它同样落在谷底附近。正确做法是把样本按 CPU 簇或按频率分组，分别看每组的分布，或者干脆把线程绑到固定核上消除迁移。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "别用均值掩盖长尾",
        text: "端侧推理的验收指标是掉帧率，而掉帧由 p95 和 p99 决定。一个均值 8 毫秒、p99 40 毫秒的实现，在 30 帧的预算里会周期性卡顿，但报告上完全看不出来。把 p95、p99 和最大值一起写进验收表，长尾才不会被平均掉。",
      },
    ],
    exercise: {
      title: "统计一次三内核跑分",
      brief:
        "读入同一负载下三个内核的重复计时样本，丢弃预热轮次，计算中位数、最小值、p95、均值、吞吐与离散度，并给出最优内核与噪声标记。",
      requirements: [
        "第一行读入每轮元素数 n、重复次数 reps、预热轮数 warmup",
        "随后 reps 行，每行三个整数，分别是内核 A、B、C 单轮的总耗时（纳秒）",
        "丢弃前 warmup 轮；若剩余样本为空，只输出 insufficient samples 并结束",
        "每个内核输出一行：字母、median、min、p95、mean、throughput 与 spread；median、min、p95、mean 保留 3 位小数，throughput 为每元素耗时的倒数换算成每秒百万元素（n×1000÷median）保留 3 位小数，spread=(max-min)÷median×100 保留 2 位小数",
        "中位数取升序后下标 (m-1)/2，p95 取下标 ceil(0.95×m)-1；best 取中位数最小者，并列取靠前；spread 大于 15.00 的内核按 A、B、C 顺序写入 noisy，没有则输出 none",
      ],
      starter: `#include <algorithm>
#include <iomanip>
#include <iostream>
#include <vector>

struct Stats {
    double center = 0.0;
    double minimum = 0.0;
    double p95 = 0.0;
    double mean = 0.0;
    double throughput = 0.0;
    double spread = 0.0;
};

Stats summarize(const std::vector<long long>& samples, int elements) {
    Stats stats;
    std::vector<long long> sorted = samples;
    std::sort(sorted.begin(), sorted.end());

    stats.minimum = static_cast<double>(sorted.front());
    double sum = 0.0;
    for (const long long value : sorted) sum += static_cast<double>(value);
    stats.mean = sum / static_cast<double>(sorted.size());

    // 基线版本：用均值充当中位数，p95 直接取最大值，预热也没有跳过。
    // 把它换成升序样本上的位置统计，并让 main 丢弃前 warmup 轮。
    stats.center = stats.mean;
    stats.p95 = static_cast<double>(sorted.back());
    stats.throughput = elements * 1000.0 / stats.center;
    stats.spread = (static_cast<double>(sorted.back()) - stats.minimum) / stats.center * 100.0;
    return stats;
}

int main() {
    int elements = 0;
    int reps = 0;
    int warmup = 0;
    if (!(std::cin >> elements >> reps >> warmup)) return 0;

    std::vector<std::vector<long long>> samples(3);
    for (int rep = 0; rep < reps; ++rep) {
        long long a = 0, b = 0, c = 0;
        std::cin >> a >> b >> c;
        samples[0].push_back(a);
        samples[1].push_back(b);
        samples[2].push_back(c);
    }

    std::cout << std::fixed;
    for (int k = 0; k < 3; ++k) {
        const Stats stats = summarize(samples[k], elements);
        std::cout << static_cast<char>('A' + k)
                  << " median=" << std::setprecision(3) << stats.center
                  << " min=" << stats.minimum
                  << " p95=" << stats.p95
                  << " mean=" << stats.mean
                  << " throughput=" << stats.throughput
                  << " spread=" << std::setprecision(2) << stats.spread << '\\n';
        std::cout << std::setprecision(3);
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

namespace {

struct Stats {
    double median = 0.0;
    double minimum = 0.0;
    double p95 = 0.0;
    double mean = 0.0;
    double throughput = 0.0;
    double spread = 0.0;
};

Stats computeStats(std::vector<long long> samples, int elements) {
    std::sort(samples.begin(), samples.end());
    const int count = static_cast<int>(samples.size());

    Stats stats;
    stats.minimum = static_cast<double>(samples.front());
    const int medianIndex = (count - 1) / 2;
    stats.median = static_cast<double>(samples[medianIndex]);

    int p95Index = (95 * count + 99) / 100 - 1;
    p95Index = std::clamp(p95Index, 0, count - 1);
    stats.p95 = static_cast<double>(samples[p95Index]);

    double sum = 0.0;
    for (const long long value : samples) sum += static_cast<double>(value);
    stats.mean = sum / count;

    stats.throughput = elements * 1000.0 / stats.median;
    const double maxValue = static_cast<double>(samples.back());
    stats.spread = (stats.median > 0.0) ? (maxValue - stats.minimum) / stats.median * 100.0 : 0.0;
    return stats;
}

}  // namespace

int main() {
    int elements = 0;
    int reps = 0;
    int warmup = 0;
    if (!(std::cin >> elements >> reps >> warmup) || reps < 0 || warmup < 0) return 0;

    std::vector<std::vector<long long>> samples(3);
    for (int rep = 0; rep < reps; ++rep) {
        long long a = 0, b = 0, c = 0;
        if (!(std::cin >> a >> b >> c)) return 0;
        if (rep < warmup) continue;
        samples[0].push_back(a);
        samples[1].push_back(b);
        samples[2].push_back(c);
    }

    if (samples[0].empty()) {
        std::cout << "insufficient samples\\n";
        return 0;
    }

    const char names[3] = {'A', 'B', 'C'};
    Stats stats[3];
    std::cout << std::fixed;
    for (int k = 0; k < 3; ++k) {
        stats[k] = computeStats(samples[k], elements);
        std::cout << names[k]
                  << " median=" << std::setprecision(3) << stats[k].median
                  << " min=" << stats[k].minimum
                  << " p95=" << stats[k].p95
                  << " mean=" << stats[k].mean
                  << " throughput=" << stats[k].throughput
                  << " spread=" << std::setprecision(2) << stats[k].spread << '\\n';
        std::cout << std::setprecision(3);
    }

    int best = 0;
    for (int k = 1; k < 3; ++k) {
        if (stats[k].median < stats[best].median) best = k;
    }
    std::cout << "best: " << names[best] << '\\n';

    std::string noisy;
    for (int k = 0; k < 3; ++k) {
        if (stats[k].spread <= 15.0) continue;
        if (!noisy.empty()) noisy += ',';
        noisy += names[k];
    }
    std::cout << "noisy: " << (noisy.empty() ? "none" : noisy) << '\\n';
    return 0;
}`,
      hint: "先丢弃前 warmup 轮再排序。中位数下标是 (m-1)/2，p95 下标是 (95*m+99)/100-1，两者都要用升序样本。吞吐等于 n×1000÷中位数，离散度用 (最大值-最小值)÷中位数。",
      success: "你现在能把一组原始耗时变成可比较、可复现的结论了。下一步把这套验收思路带到部署：一张图怎么落到具体设备上。",
      tests: [
        {
          name: "三个内核的基本统计",
          stdin: "6 5 2\n120 95 130\n118 93 128\n121 90 126\n117 92 125\n119 91 127\n",
          expected:
            "A median=119.000 min=117.000 p95=121.000 mean=119.000 throughput=50.420 spread=3.36\nB median=91.000 min=90.000 p95=92.000 mean=91.000 throughput=65.934 spread=2.20\nC median=126.000 min=125.000 p95=127.000 mean=126.000 throughput=47.619 spread=1.59\nbest: B\nnoisy: none\n",
        },
        {
          name: "预热耗尽全部样本",
          stdin: "4 3 3\n100 90 110\n101 91 111\n102 92 112\n",
          expected: "insufficient samples\n",
        },
        {
          name: "只有一次运行",
          stdin: "8 1 0\n100 100 100\n",
          expected:
            "A median=100.000 min=100.000 p95=100.000 mean=100.000 throughput=80.000 spread=0.00\nB median=100.000 min=100.000 p95=100.000 mean=100.000 throughput=80.000 spread=0.00\nC median=100.000 min=100.000 p95=100.000 mean=100.000 throughput=80.000 spread=0.00\nbest: A\nnoisy: none\n",
        },
        {
          name: "综合：并列中位数与抖动标记",
          stdin: "100 5 0\n90 100 101\n200 100 102\n100 100 103\n100 100 104\n100 100 105\n",
          expected:
            "A median=100.000 min=90.000 p95=200.000 mean=118.000 throughput=1000.000 spread=110.00\nB median=100.000 min=100.000 p95=100.000 mean=100.000 throughput=1000.000 spread=0.00\nC median=103.000 min=101.000 p95=105.000 mean=103.000 throughput=970.874 spread=3.88\nbest: A\nnoisy: A\n",
        },
        {
          name: "综合：预热后的大样本比较",
          stdin:
            "512 8 2\n120 130 140\n118 128 138\n116 126 136\n121 131 141\n119 129 139\n122 132 142\n117 127 137\n123 133 143\n",
          expected:
            "A median=119.000 min=116.000 p95=123.000 mean=119.667 throughput=4302.521 spread=5.88\nB median=129.000 min=126.000 p95=133.000 mean=129.667 throughput=3968.992 spread=5.43\nC median=139.000 min=136.000 p95=143.000 mean=139.667 throughput=3683.453 spread=5.04\nbest: A\nnoisy: none\n",
        },
      ],
    },
    quiz: [
      {
        q: "基准测试先跑若干轮预热再开始计时，主要目的是什么？",
        options: [
          "让 CPU 温度升高以提高频率",
          "把冷启动、缺页与频率爬升排除在统计之外",
          "让编译器有机会重新优化循环",
          "增加样本数量以降低误差",
        ],
        answer: 1,
        explanation:
          "预热轮次丢弃的是冷启动、缺页和频率未稳定阶段，如果不丢弃，首个样本会显著偏高并污染均值；预热本身不改变代码，也不是为了凑样本量。",
      },
      {
        q: "8 个升序样本按本课的约定，中位数取哪个下标？",
        options: ["3", "4", "3.5", "7"],
        answer: 0,
        explanation:
          "约定取偏低的中位数，下标为 (m-1)/2，m 为 8 时得到 3，也就是第 4 个样本；取 4 或 3.5 都违反本课约定，会让结果不可复现。",
      },
    ],
    interview: [
      {
        q: "一次跑分里，均值和中位数分别适合回答什么问题？",
        a: "均值回答总量意义上的平均成本，适合做容量规划，但它会被少数尖刺拉高。中位数回答典型一次运行有多快，对长尾不敏感。端侧性能验收通常两者都报，再补上 p95 和最大值：中位数说明常态，p95 说明用户能感知到的卡顿边界，均值用来估算总体预算。只报其中一个，都会丢掉一半信息。",
      },
      {
        q: "同事说某个内核优化后快了 20%，你会怎么验证这个结论？",
        a: "先确认环境固定：锁频、绑核、关闭后台任务、固定线程数与问题规模。然后看样本而不是单个数字，要求给出预热策略、重复次数、中位数与离散度。最后看差距是否超过抖动幅度：如果两组中位数相差 20%，但组内离散度就有 15%，那这个结论不成立。必要时重复多轮实验，确认方向一致。",
      },
    ],
  },
  {
    id: "capstone-edge-deploy",
    trackId: "capstone",
    module: "端到端挑战",
    chapter: "P26 / 部署与预算",
    title: "端侧部署：算子分配、回退与内存预算",
    subtitle: "同一张图落到不同设备上，先算清哪些算子能上 NPU，再算清内存够不够。",
    difficulty: 3,
    minutes: 32,
    tags: ["deployment", "NPU", "fallback", "memory", "partition"],
    objectives: [
      "按设备能力表为每个算子选择执行单元并统计切换次数",
      "区分能力受限的回退与真不支持的算子，给出可部署结论",
      "用权重常驻加峰值激活的口径计算内存预算",
    ],
    concepts: [
      { type: "h", text: "部署是把图翻译成设备能力" },
      {
        type: "p",
        text: "同一张推理图在不同设备上的落地方式完全不同。NPU 的指令集只覆盖一部分算子，int8 和 depthwise 卷积未必都支持，softmax 这类带超越函数的算子经常没有加速实现。部署工具要读一张能力表，把图里的每个节点分配到 NPU 或 CPU，再把分配结果、回退次数和内存占用写成一份可审阅的方案。",
      },
      {
        type: "code",
        title: "分配循环的骨架",
        code: `std::string device = "npu";
if (kind == "softmax") {
    device = "cpu";                       // 没有 NPU 实现
} else if (kind == "dwconv") {
    device = depthwise_ok ? "npu" : "cpu";
} else if (kind == "fc") {
    device = int8_ok ? "npu" : "cpu";
}

if (device != previous) ++switches;`,
      },
      {
        type: "p",
        text: "回退不是免费的。NPU 与 CPU 之间切换要做同步、搬张量、刷缓存，一次跨界调用的固定开销可能比算子本身还贵。更麻烦的是量化边界：NPU 段用 int8，CPU 段用 float，中间要塞一对反量化与再量化节点，这些节点又不在任何一张能力表里。所以切换次数是部署方案里和算子数量同等重要的指标。",
      },
      {
        type: "table",
        headers: ["算子", "NPU 支持条件", "回退后的代价"],
        rows: [
          ["conv", "恒支持，量化卷积额外要求 int8", "低，但切回 CPU 会中断整段融合"],
          ["dwconv", "需要 depthwise 单元", "中，移动端深度卷积占比高"],
          ["fc", "需要 int8 矩阵乘", "高，全连接往往是参数量大头"],
          ["pool", "恒支持", "低"],
          ["reshape", "恒支持，通常是零拷贝", "无"],
          ["softmax", "通常不支持", "中，涉及跨设备同步"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "静默回退会掩盖性能问题",
        text: "很多运行时在算子不支持时自动退回 CPU，日志里只有一行 debug 输出。功能测试全过，线上却慢三倍。部署方案必须显式列出回退的算子名与数量，并在开关上区分允许回退和拒绝回退两种模式，让问题在构建期暴露。",
      },
      {
        type: "p",
        text: "允许回退和拒绝回退对应两种发布策略。允许回退时，方案总能跑起来，代价是性能不可预期；拒绝回退时，任何不支持的算子都会让构建失败，逼着开发者要么换算子、要么补实现。新设备早期适合允许回退先跑通，量产前应切换到拒绝回退，把隐性成本挡在流水线里。",
      },
      {
        type: "p",
        text: "内存预算要分开算三块：权重常驻、峰值激活、运行时开销。权重在推理期间一直占着，等于各算子权重的总和；峰值激活不是总和，而是任一时刻同时存活的张量上界，工程上常用单个算子的最大输出作保守估计；运行时还要留出指令缓冲、描述符和临时 workspace。三块相加再和设备的可用内存比，才有意义。",
      },
      {
        type: "code",
        title: "字节到 KB 的向上取整",
        code: `const long long totalBytes = weights + peakActivation;
const long long memoryKb = (totalBytes + 1023) / 1024;

if (memoryKb > budgetKb) {
    status = "rejected-memory";
}`,
      },
      {
        type: "p",
        text: "向上取整不是形式主义。设备通常按页或按 KB 分配，489472 字节实际占用 479 KB 而不是 478 KB，预算卡在边界上时这一 KB 就决定能不能上线。取整规则要写进文档，最忌讳一半代码向上、一半向下，最后对不上账。",
      },
      {
        type: "table",
        headers: ["状态", "触发条件", "下一步"],
        rows: [
          ["rejected-unsupported", "不允许回退且存在 CPU 算子", "换算子或补 NPU 实现"],
          ["rejected-memory", "内存占用超过预算", "削减权重、改分块或换设备"],
          ["ready", "算子可分配且内存达标", "进入精度与性能验收"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先让方案跑通，再谈性能",
        text: "部署的第一版目标是可解释：哪个算子在哪、为什么在那儿、回退了几次、内存多少。把这份方案做成可 diff 的文本，设备换代、算子更新时能一眼看出差异，比在日志里猜测可靠得多。",
      },
      {
        type: "p",
        text: "还有一种常见误判：把两个相邻的 CPU 算子当成一次切换。切换次数按相邻算子的执行单元差异统计，连续三个 CPU 算子只算一次进入 CPU。这个口径决定了你评估的是一次同步开销还是一串同步开销，报告里必须写清楚。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "真实工具链更愿意做整图下沉而不是逐算子分配。逐算子分配会切出很多小片段，每段都要独立的输入输出缓冲和同步，调度开销可能超过计算本身。所以编译器会先做融合，把 conv、bn、relu 合成一段，再对整段做设备选择；只有当某段确实无法下沉时，才在边界上切开。这也是为什么融合与部署必须一起看：融合模式决定了切分点，切分点决定了回退代价。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "整图回退 CPU 是最贵的兜底",
        text: "有些运行时在遇到一个不支持算子时，直接把整张图交给 CPU。功能上没问题，性能上可能从 8 毫秒变成 80 毫秒。如果只能整图回退，那就必须在构建期拒绝，而不是运行期兜底。",
      },
      {
        type: "p",
        text: "内存预算的另一个误区是忽略权重共享。多个算子可能引用同一份权重，按算子逐个累加会重复计算；反过来，临时 workspace 又常被低估，某些卷积实现需要几倍于输出的暂存区。稳妥的做法是让工具链输出一张按分配块统计的明细表，而不是一个总数，出问题时才能定位到具体块。",
      },
    ],
    exercise: {
      title: "生成一份端侧部署方案",
      brief:
        "读入设备能力、内存预算与算子列表，为每个算子分配 NPU 或 CPU，统计切换、内存与峰值张量，最后给出可部署结论。",
      requirements: [
        "第一行读入 int8_ok、depthwise_ok、budget_kb、allow_fallback，其中两个能力标志与 allow_fallback 取 0/1，budget_kb 为整数",
        "第二行读入算子数 n，随后 n 行是 name kind bytes quantized，kind 取值 conv、dwconv、fc、pool、reshape、softmax",
        "分配规则：conv、pool、reshape 恒支持；dwconv 需要 depthwise_ok；fc 需要 int8_ok；quantized 的 conv 也要求 int8_ok；softmax 与未知类型只走 CPU",
        "权重为所有 bytes 之和，峰值激活取单个算子 bytes 的最大值（并列取靠前者），memory_kb 为 (权重+峰值+1023)/1024 的整数除法",
        "先按输入顺序输出 name: npu 或 name: cpu，再输出 npu_ops、cpu_ops、switches、memory_kb、peak_tensor；status 优先 rejected-unsupported（不允许回退且存在 CPU 算子），其次 rejected-memory（memory_kb 超预算），否则 ready；没有算子时 peak_tensor 输出 none",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

int main() {
    int int8Ok = 1;
    int depthwiseOk = 1;
    long long budgetKb = 0;
    int allowFallback = 1;
    if (!(std::cin >> int8Ok >> depthwiseOk >> budgetKb >> allowFallback)) return 0;

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::string> names(n);
    std::vector<std::string> kinds(n);
    std::vector<long long> bytes(n);
    for (int i = 0; i < n; ++i) {
        int quantized = 0;
        std::cin >> names[i] >> kinds[i] >> bytes[i] >> quantized;
        // 基线版本：默认所有算子都能上 NPU，也没有做内存预算检查。
        std::cout << names[i] << ": npu\\n";
    }

    long long weights = 0;
    for (int i = 0; i < n; ++i) weights += bytes[i];
    std::cout << "npu_ops: " << n << '\\n';
    std::cout << "cpu_ops: 0\\n";
    std::cout << "switches: 0\\n";
    std::cout << "memory_kb: " << (weights + 1023) / 1024 << '\\n';
    std::cout << "peak_tensor: " << (n > 0 ? names[0] : "none") << '\\n';
    std::cout << "status: ready\\n";
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

int main() {
    int int8Ok = 1;
    int depthwiseOk = 1;
    long long budgetKb = 0;
    int allowFallback = 1;
    if (!(std::cin >> int8Ok >> depthwiseOk >> budgetKb >> allowFallback)) return 0;

    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    std::vector<std::string> names(static_cast<std::size_t>(n));
    std::vector<std::string> kinds(static_cast<std::size_t>(n));
    std::vector<long long> bytes(static_cast<std::size_t>(n));
    std::vector<int> onNpu(static_cast<std::size_t>(n), 0);

    for (int i = 0; i < n; ++i) {
        int quantized = 0;
        std::cin >> names[i] >> kinds[i] >> bytes[i] >> quantized;

        bool supported = true;
        if (kinds[i] == "softmax") {
            supported = false;
        } else if (kinds[i] == "dwconv") {
            supported = depthwiseOk != 0;
        } else if (kinds[i] == "fc") {
            supported = int8Ok != 0;
        } else if (kinds[i] == "conv") {
            supported = (quantized == 0) || (int8Ok != 0);
        } else if (kinds[i] == "pool" || kinds[i] == "reshape") {
            supported = true;
        } else {
            supported = false;
        }
        onNpu[i] = supported ? 1 : 0;
    }

    int npuOps = 0;
    int cpuOps = 0;
    int switches = 0;
    long long weights = 0;
    long long peak = -1;
    int peakIndex = -1;

    for (int i = 0; i < n; ++i) {
        if (onNpu[i]) {
            ++npuOps;
        } else {
            ++cpuOps;
        }
        if (i > 0 && onNpu[i] != onNpu[i - 1]) ++switches;
        weights += bytes[i];
        if (bytes[i] > peak) {
            peak = bytes[i];
            peakIndex = i;
        }
    }

    const long long peakBytes = (peak > 0) ? peak : 0;
    const long long memoryKb = (weights + peakBytes + 1023) / 1024;

    std::string status = "ready";
    if (cpuOps > 0 && allowFallback == 0) {
        status = "rejected-unsupported";
    } else if (memoryKb > budgetKb) {
        status = "rejected-memory";
    }

    for (int i = 0; i < n; ++i) {
        std::cout << names[i] << ": " << (onNpu[i] ? "npu" : "cpu") << '\\n';
    }
    std::cout << "npu_ops: " << npuOps << '\\n';
    std::cout << "cpu_ops: " << cpuOps << '\\n';
    std::cout << "switches: " << switches << '\\n';
    std::cout << "memory_kb: " << memoryKb << '\\n';
    std::cout << "peak_tensor: " << (peakIndex >= 0 ? names[peakIndex] : "none") << '\\n';
    std::cout << "status: " << status << '\\n';
    return 0;
}`,
      hint: "先按能力表算出每个算子的 onNpu 标志，再统一统计，不要在读取循环里直接输出。memory_kb 用整数向上取整；峰值并列时不要更新，这样自然保留靠前者。",
      success: "你已经有了一份可审阅的部署方案。接下来处理它背后的内存：张量的生命周期决定了峰值能压到多低。",
      tests: [
        {
          name: "能力受限的混合图",
          stdin:
            "1 0 512 1\n5\nconv1 conv 204800 1\ndw1 dwconv 4096 1\nfc1 fc 65536 1\npool1 pool 8192 1\nsm1 softmax 2048 1\n",
          expected:
            "conv1: npu\ndw1: cpu\nfc1: npu\npool1: npu\nsm1: cpu\nnpu_ops: 3\ncpu_ops: 2\nswitches: 3\nmemory_kb: 478\npeak_tensor: conv1\nstatus: ready\n",
        },
        {
          name: "不允许回退时拒绝部署",
          stdin: "1 1 4096 0\n3\nconv1 conv 1024 0\nsm1 softmax 512 1\nout1 reshape 64 0\n",
          expected:
            "conv1: npu\nsm1: cpu\nout1: npu\nnpu_ops: 2\ncpu_ops: 1\nswitches: 2\nmemory_kb: 3\npeak_tensor: conv1\nstatus: rejected-unsupported\n",
        },
        {
          name: "内存超预算",
          stdin: "1 1 1 1\n2\nconv1 conv 4096 1\nfc1 fc 2048 1\n",
          expected:
            "conv1: npu\nfc1: npu\nnpu_ops: 2\ncpu_ops: 0\nswitches: 0\nmemory_kb: 10\npeak_tensor: conv1\nstatus: rejected-memory\n",
        },
        {
          name: "综合：交替分配与峰值并列",
          stdin:
            "1 1 100 1\n5\na conv 1024 0\nb softmax 2048 1\nc dwconv 2000 1\nd softmax 2048 1\ne fc 1000 1\n",
          expected:
            "a: npu\nb: cpu\nc: npu\nd: cpu\ne: npu\nnpu_ops: 3\ncpu_ops: 2\nswitches: 4\nmemory_kb: 10\npeak_tensor: b\nstatus: ready\n",
        },
        {
          name: "综合：空图与零预算",
          stdin: "0 0 0 1\n0\n",
          expected:
            "npu_ops: 0\ncpu_ops: 0\nswitches: 0\nmemory_kb: 0\npeak_tensor: none\nstatus: ready\n",
        },
      ],
    },
    quiz: [
      {
        q: "部署方案里的 switches 统计的是什么？",
        options: [
          "NPU 算子与 CPU 算子的总数",
          "相邻两个算子执行单元不同的次数",
          "算子被回退到 CPU 的总次数",
          "模型在设备之间迁移的次数",
        ],
        answer: 1,
        explanation:
          "switches 衡量的是设备边界数量：相邻两个算子执行单元不同才计一次，连续多个 CPU 算子只算一次进入 CPU。它直接影响同步与跨界拷贝的估算。",
      },
      {
        q: "按本课口径，memory_kb 应该怎么算？",
        options: [
          "所有算子 bytes 之和除以 1024",
          "只取单个算子的最大 bytes",
          "(权重之和 + 峰值激活 + 1023) / 1024",
          "权重之和 + 峰值激活，不做取整",
        ],
        answer: 2,
        explanation:
          "权重常驻与峰值激活要相加，再按 KB 向上取整；只算权重会低估临时激活，只取最大值会漏掉权重常驻。",
      },
    ],
    interview: [
      {
        q: "NPU 不支持某个算子时，为什么不能总是靠回退解决？",
        a: "回退会引入设备边界：同步、张量搬运、量化与反量化节点，一次跨界的固定开销可能超过算子本身。连续回退还会把原本可以整段融合的图切碎，让调度开销成倍增加。所以回退适合用来先跑通，不适合当作量产方案；量产前应切换到拒绝回退模式，把不支持的算子挡在构建期。",
      },
      {
        q: "拿到一份部署方案，你会看哪几个数字来判断能否上线？",
        a: "先看 status 与回退算子数：有多少算子落在 CPU、是否允许回退、切换了几次。再看内存：权重、峰值激活与预算的余量，是否卡在取整边界。最后看性能验收：端到端时延的 p95 是否达标、回退段是否成为瓶颈。三个维度都过，才谈得上上线。",
      },
    ],
  },
  {
    id: "capstone-memory-planner",
    trackId: "capstone",
    module: "端到端挑战",
    chapter: "P27 / 内存规划",
    title: "内存规划：张量生命周期与缓冲区复用",
    subtitle: "先算寿命，再算偏移；峰值内存由最长的那条生命线决定。",
    difficulty: 3,
    minutes: 34,
    tags: ["memory", "lifetime", "reuse", "alignment", "peak"],
    objectives: [
      "用半开生命周期区间描述张量何时可以释放",
      "按开始时间贪心分配偏移，复用已经结束的张量空间",
      "用峰值与朴素总量对比，量化复用带来的收益",
    ],
    concepts: [
      { type: "h", text: "内存规划只有两个输入" },
      {
        type: "p",
        text: "输入一是每个张量的大小与对齐要求，输入二是它的生命周期：从哪一步开始被写入，到哪一步之后不再被读取。生命周期来自图本身，不来自分配器。把这两样东西拿全，就能在离线阶段算出所有偏移，运行期只需要按表指针加偏移，一次分配、零碎片。",
      },
      {
        type: "p",
        text: "生命周期用半开区间 [start, end) 表示：张量在第 start 步之后可用，在第 end 步之后不再被读。两个张量可以共享同一块内存的条件是前者已经结束，也就是前者的 end 小于等于后者的 start。注意不能写成严格小于，否则首尾相接的两步会被判成冲突，白白多占一块内存。",
      },
      {
        type: "code",
        title: "贪心放置：从 0 开始，撞上就往后挪",
        code: `long long offset = 0;
bool moved = true;
while (moved) {
    moved = false;
    for (const Tensor& other : placed) {
        if (other.end <= current.start) continue;       // 已结束，可复用
        if (!overlaps(offset, offset + current.size,
                      other.offset, other.offset + other.size)) continue;
        offset = alignUp(other.offset + other.size, current.align);
        moved = true;
        break;                                          // 重新扫描
    }
}`,
      },
      {
        type: "p",
        text: "这个循环看起来像回溯，其实一定会停：每次挪动都把 offset 抬到某个张量的末尾之后，offset 单调递增且有上界，最多扫描张量数次。先按 start 升序处理也很关键，只有这样才能保证处理当前张量时，所有可能挡路的张量都已经放好，不需要回填。",
      },
      {
        type: "table",
        headers: ["策略", "决策依据", "碎片", "实现成本"],
        rows: [
          ["不复用", "依次追加", "最大", "几行代码"],
          ["首适配", "第一个放得下的空位", "中等", "低"],
          ["最佳适配", "最小的可容纳空位", "较小，但易留小洞", "中"],
          ["按寿命排序 + 首适配", "先死先复用", "低", "低"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "生命周期写错比算法写错更常见",
        text: "一个张量被误标为在下一步就结束，它占的内存会被下一个张量复用，运行期读到的是被覆盖的数据。这类错误在单测里很难发现，因为单算子输入输出看起来都对，只有整图跑两次、比较两次结果时才会暴露。生命周期表必须由建图器生成，不能手填。",
      },
      {
        type: "p",
        text: "峰值不等于所有张量之和。推理图的张量是流水式的：前面的激活用完就死，后面的才分配。真正决定显存上限的是任意时刻同时存活的大小之和，复用让这个和进一步下降。报告里同时给峰值和朴素总量，读者才知道规划到底省了多少；只给峰值，没法判断这个数字是好是坏。还要注意，按生存区间扫描只能得到峰值，真正落地还需要为每个张量算出具体偏移，两件事互补但不互相替代。",
      },
      {
        type: "p",
        text: "对齐会在复用路径上留下空洞。假设前一个张量在偏移 10 处结束，下一个张量要求 8 字节对齐，它的起点就是 16，中间 6 个字节用不上。这不是实现缺陷，而是对齐契约的必然代价。降低空洞的办法是让对齐要求相近的张量相邻放置，或者把大对齐的缓冲区单独开池。",
      },
      {
        type: "code",
        title: "对齐向上取整",
        code: `long long alignUp(long long value, long long alignment) {
    if (alignment <= 1) return value;
    return (value + alignment - 1) / alignment * alignment;
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "先画时间轴，再写分配器",
        text: "把每个张量画成一条水平线段，横轴是步数、纵轴是大小，复用关系一眼就能看出来。很多“分配器有 bug”的排查最后都变成“这张图的寿命画错了”。先有图，再有代码。",
      },
      {
        type: "p",
        text: "静态规划与动态分配器不是对立的。静态规划决定每个张量在 arena 里的偏移，arena 本身仍然是一次 malloc 或一次显存申请；动态分配器则在运行期按需申请释放，灵活但会产生碎片和锁竞争。端侧推理几乎都用静态规划，因为形状固定、生命周期可分析，运行期不该再有分配动作。",
      },
      {
        type: "table",
        headers: ["现象", "可能原因", "检查点"],
        rows: [
          ["峰值远高于预期", "某张量寿命被标长", "生命周期表与建图顺序"],
          ["结果偶发错乱", "复用覆盖了仍在使用的数据", "end 边界是否用了严格小于"],
          ["偏移不是对齐倍数", "alignUp 只对起点做了一次", "每次挪动后都要重新对齐"],
          ["saving 虚高", "朴素总量没算对齐", "naive 也要按 alignUp 累加"],
        ],
      },
      {
        type: "p",
        text: "零大小张量也要能处理：它的区间为空，和任何张量都不重叠，偏移取当前对齐后的位置即可，不占峰值。对齐为 1 时 alignUp 直接返回原值，不必特判。把这些边界写进实现，比在调用处假设“不会出现”安全得多。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "最佳适配在理论上碎片更少，实践里却经常留下大量再也放不进任何张量的小洞。首适配配合按寿命排序，往往能得到更紧凑的布局，因为长寿张量先放、短命张量后放，空洞更容易被后续的小张量填上。这也是很多推理框架选择“按寿命排序 + 首适配”的原因：不是最优解，但足够好且可预测。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "复用意味着别名",
        text: "两个张量共享同一段内存后，任何一方越界写入都会悄悄改掉另一方。调试时看到的是“某个中间结果莫名变了”，而不是“分配器崩了”。开启复用后，建议在调试构建里给每块内存填不同的哨兵值，并在关键节点校验，代价很小，定位速度差很多。",
      },
      {
        type: "p",
        text: "动态形状会让静态规划失效：每个 batch 的激活大小都不同，离线算好的偏移对不上。工程上的折中是按最大 shape 预留，运行时只改变有效长度，不改变偏移。这样峰值按最坏情况计，利用率在多数请求上偏低；另一种做法是按 shape 分桶，每个桶一份规划表，命中哪个用哪个，代价是内存成倍增加。选择取决于请求分布有多集中。",
      },
    ],
    exercise: {
      title: "计算张量偏移与峰值内存",
      brief:
        "读入一组张量的生命周期、大小与对齐，按开始时间贪心分配偏移并复用已结束张量的空间，输出布局与峰值。",
      requirements: [
        "第一行读入张量数 n，随后 n 行是 name size align start end",
        "生命周期为半开区间 [start, end)，仅当已有张量的 end 小于等于当前 start 时才可复用",
        "按 start 升序处理，start 相同按输入顺序；每个张量从偏移 0 开始，若与仍存活的张量重叠，就跳到 alignUp(对方 offset+size, 本张量 align) 并重新扫描",
        "按分配顺序输出每行 name offset size，再输出 peak（最大的 offset+size）与 naive（各张量 alignUp(size, align) 之和）",
        "saving=(naive-peak)÷naive×100 保留 1 位小数，naive 为 0 时输出 0.0%",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

struct Tensor {
    std::string name;
    long long size = 0;
    long long align = 1;
    long long start = 0;
    long long end = 0;
    long long offset = 0;
    int index = 0;
};

long long alignUp(long long value, long long alignment) {
    if (alignment <= 1) return value;
    return (value + alignment - 1) / alignment * alignment;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Tensor> tensors(n);
    for (int i = 0; i < n; ++i) {
        tensors[i].index = i;
        std::cin >> tensors[i].name >> tensors[i].size >> tensors[i].align
                 >> tensors[i].start >> tensors[i].end;
    }

    // 基线版本：完全不看生命周期，按输入顺序依次追加，只做对齐。
    long long cursor = 0;
    long long naive = 0;
    for (Tensor& tensor : tensors) {
        tensor.offset = alignUp(cursor, tensor.align);
        cursor = tensor.offset + tensor.size;
        naive += alignUp(tensor.size, tensor.align);
    }

    for (const Tensor& tensor : tensors) {
        std::cout << tensor.name << ' ' << tensor.offset << ' ' << tensor.size << '\\n';
    }
    std::cout << "peak: " << cursor << '\\n';
    std::cout << "naive: " << naive << '\\n';
    std::cout.setf(std::ios::fixed);
    std::cout.precision(1);
    std::cout << "saving: " << ((naive > 0) ? (naive - cursor) * 100.0 / naive : 0.0) << "%\\n";
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <string>
#include <vector>

namespace {

struct Tensor {
    std::string name;
    long long size = 0;
    long long align = 1;
    long long start = 0;
    long long end = 0;
    long long offset = 0;
    int index = 0;
};

long long alignUp(long long value, long long alignment) {
    if (alignment <= 1) return value;
    return (value + alignment - 1) / alignment * alignment;
}

bool overlaps(long long aBegin, long long aEnd, long long bBegin, long long bEnd) {
    return aBegin < bEnd && bBegin < aEnd;
}

}  // namespace

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    std::vector<Tensor> tensors(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Tensor& tensor = tensors[i];
        tensor.index = i;
        std::cin >> tensor.name >> tensor.size >> tensor.align >> tensor.start >> tensor.end;
        if (tensor.align < 1) tensor.align = 1;
    }

    std::vector<Tensor> order = tensors;
    std::sort(order.begin(), order.end(), [](const Tensor& a, const Tensor& b) {
        if (a.start != b.start) return a.start < b.start;
        return a.index < b.index;
    });

    std::vector<Tensor> placed;
    long long peak = 0;
    long long naive = 0;

    for (Tensor& tensor : order) {
        long long offset = 0;
        bool moved = true;
        while (moved) {
            moved = false;
            for (const Tensor& other : placed) {
                if (other.end <= tensor.start) continue;
                if (!overlaps(offset, offset + tensor.size,
                              other.offset, other.offset + other.size)) continue;
                offset = alignUp(other.offset + other.size, tensor.align);
                moved = true;
                break;
            }
        }
        tensor.offset = offset;
        peak = std::max(peak, offset + tensor.size);
        naive += alignUp(tensor.size, tensor.align);
        placed.push_back(tensor);
    }

    for (const Tensor& tensor : placed) {
        std::cout << tensor.name << ' ' << tensor.offset << ' ' << tensor.size << '\\n';
    }
    std::cout << "peak: " << peak << '\\n';
    std::cout << "naive: " << naive << '\\n';

    const double saving = (naive > 0) ? (naive - peak) * 100.0 / naive : 0.0;
    std::cout.setf(std::ios::fixed);
    std::cout.precision(1);
    std::cout << "saving: " << saving << "%\\n";
    return 0;
}`,
      hint: "先按 start 排序再分配；判断可复用时比较已有张量的 end 与当前 start。撞到重叠就把 offset 抬到对方末尾并对齐到本张量，然后重新扫描，直到一整轮没有冲突。naive 用 alignUp(size, align) 累加。",
      success: "你算出了这张图的峰值内存，也知道了峰值由谁决定。下一步把相邻算子合并，减少中间张量本身。",
      tests: [
        {
          name: "首尾相接的复用",
          stdin: "5\na 64 8 0 2\nb 64 8 0 2\nc 64 8 2 4\nd 64 8 4 6\ne 32 8 6 8\n",
          expected:
            "a 0 64\nb 64 64\nc 0 64\nd 0 64\ne 0 32\npeak: 128\nnaive: 288\nsaving: 55.6%\n",
        },
        {
          name: "全部同时存活",
          stdin: "3\nx 64 8 0 10\ny 64 8 1 10\nz 64 8 2 10\n",
          expected: "x 0 64\ny 64 64\nz 128 64\npeak: 192\nnaive: 192\nsaving: 0.0%\n",
        },
        {
          name: "对齐制造的空洞",
          stdin: "3\na 10 8 0 5\nb 4 16 1 5\nc 8 8 2 5\n",
          expected: "a 0 10\nb 16 4\nc 24 8\npeak: 32\nnaive: 40\nsaving: 20.0%\n",
        },
        {
          name: "综合：交错寿命与大张量",
          stdin: "6\nw 128 16 0 2\nb 32 8 2 4\nx 256 16 3 8\ny 64 8 4 6\nz 24 8 8 9\nk 16 8 9 10\n",
          expected:
            "w 0 128\nb 0 32\nx 32 256\ny 288 64\nz 0 24\nk 0 16\npeak: 352\nnaive: 520\nsaving: 32.3%\n",
        },
        {
          name: "综合：零大小张量与前缀复用",
          stdin: "3\na 0 8 0 1\nb 64 32 1 2\nc 32 16 2 3\n",
          expected: "a 0 0\nb 0 64\nc 0 32\npeak: 64\nnaive: 96\nsaving: 33.3%\n",
        },
      ],
    },
    quiz: [
      {
        q: "判断张量 A 占用的内存能否被张量 B 复用，核心条件是什么？",
        options: [
          "A 的 size 大于等于 B 的 size",
          "A 的 end 小于等于 B 的 start",
          "A 的 start 小于 B 的 start",
          "A 与 B 的对齐要求相同",
        ],
        answer: 1,
        explanation:
          "复用的前提是 A 已经不再被读取，也就是生命周期结束点不晚于 B 的开始点，即 A.end <= B.start；大小与对齐只影响偏移计算，不影响能否复用。",
      },
      {
        q: "报告里同时给出 peak 与 naive，主要是为了让读者判断什么？",
        options: [
          "编译器的优化等级",
          "复用到底省了多少内存，以及峰值是否合理",
          "张量的总数",
          "对齐方式是否正确",
        ],
        answer: 1,
        explanation:
          "峰值是实际占用，naive 是不复用时的总量，两者对比才能看出规划的收益；只给峰值无法判断这个数字好坏，只给 naive 则看不到复用效果。",
      },
    ],
    interview: [
      {
        q: "静态内存规划和运行期动态分配，各自适合什么场景？",
        a: "形状固定、图可分析的推理场景适合静态规划：离线算出所有偏移，运行期一次分配、零碎片、无锁、无分配失败。图会动态变化、张量大小依赖输入的场景只能动态分配，灵活但要面对碎片、锁竞争和分配延迟。端侧推理几乎都选静态规划，因为移动端既不能容忍分配抖动，也没有足够的地址空间去赌碎片不恶化。",
      },
      {
        q: "峰值内存过高，你会按什么顺序排查和优化？",
        a: "先看生命周期表：有没有张量被标成了整图存活，或者某个输出被过早保留。再看是否有可以就地复用输入输出的算子，比如原地 ReLU 或原地累加。然后看大张量，考虑分块计算，用时间换空间。最后才考虑重算：丢掉中间结果，需要时重新算一遍，用算力换内存。顺序不能反，先重算往往带来难以定位的性能回退。",
      },
    ],
  },
  {
    id: "capstone-operator-fusion",
    trackId: "capstone",
    module: "端到端挑战",
    chapter: "P28 / 图优化与融合",
    title: "算子融合：模式匹配、单消费者与启动开销",
    subtitle: "融合不是把相邻算子写进一个函数，而是证明中间结果只被一个人用。",
    difficulty: 3,
    minutes: 34,
    tags: ["fusion", "graph", "pattern", "fanout", "launch"],
    objectives: [
      "用模式匹配识别 conv-bn-relu 与 matmul-add-gelu 两类融合链",
      "用单消费者条件判断融合的合法性",
      "用节点数与启动次数衡量融合收益",
    ],
    concepts: [
      { type: "h", text: "融合的收益来自两笔账" },
      {
        type: "p",
        text: "第一笔是内存账：conv 的输出要写回内存，bn 再读出来算一遍，relu 再来一次。融合之后中间结果留在寄存器或片上缓存，一次写回都没有。第二笔是调度账：每个算子单独执行都要一次 kernel launch，CPU 侧提交、GPU 侧排队、结束时同步，固定开销在移动端往往是几微秒起。算子越小，这两笔账占比越高。",
      },
      {
        type: "code",
        title: "融合后的 epilogue",
        code: `for (int i = 0; i < rows; ++i) {
    for (int j = 0; j < cols; ++j) {
        double acc = 0.0;
        for (int k = 0; k < depth; ++k) {
            acc += input[i][k] * weight[j][k];
        }
        acc = (acc - mean[j]) * invStd[j] * gamma[j] + beta[j];
        output[i][j] = std::max(0.0, acc);
    }
}`,
      },
      {
        type: "p",
        text: "融合的合法性有一条硬条件：中间结果只被一个下游节点消费。如果有两个消费者，它们都需要这份数据，融合进其中一个就意味着另一个拿不到，除非把中间结果再算一遍或额外保存一份。所以图级融合的第一步不是找模式，而是算扇出；扇出大于一的节点必须物化，融合链只能从它的上游断开。",
      },
      {
        type: "table",
        headers: ["模式", "融合条件", "收益"],
        rows: [
          ["conv + bn", "bn 是 conv 的唯一消费者", "省一次特征图读写"],
          ["conv + bn + relu", "整条链单消费者", "再省一次读写与一次调度"],
          ["matmul + add + gelu", "add 是 matmul 的唯一消费者，gelu 是 add 的唯一消费者", "省两次中间张量"],
          ["conv + relu", "单消费者且精度一致", "收益小，但实现简单"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "融合会改变数值顺序",
        text: "卷积先累加再加偏置，和先给输入加偏置再卷积，在浮点下结果不完全相同。融合把两步合成一步后，中间结果的舍入位置变了，和未融合版本的逐位对拍可能失败。验收要用容差而不是完全相等，并明确容差来源。",
      },
      {
        type: "p",
        text: "融合不是越多越好。把太多算子塞进一个 kernel，寄存器用量上涨，占用率下降，原本能同时驻留多个线程块的 SM 只能跑一个，吞吐反而掉。编译器在决定融合边界时，会看寄存器压力、共享内存用量和 occupancy 估算。手写融合 kernel 时，这条经验同样适用：先测再合，别凭直觉。",
      },
      {
        type: "p",
        text: "图级融合的实现通常分两步：先建消费关系，把每个节点的消费者列表算出来；再按拓扑序遍历，对每个节点尝试匹配规则。匹配成功就把整条链标记为同一组，后续遍历跳过已被合并的节点。顺序很重要，从链头开始匹配才能保证一条链只被识别一次。",
      },
      {
        type: "code",
        title: "单消费者检查",
        code: `int singleConsumer(const std::string& id, const std::vector<Node>& nodes) {
    int found = -1;
    for (int i = 0; i < static_cast<int>(nodes.size()); ++i) {
        if (nodes[i].input != id) continue;
        if (found >= 0) return -1;      // 扇出大于一
        found = i;
    }
    return found;
}`,
      },
      {
        type: "p",
        text: "衡量融合收益最直接的两个数是节点数和启动次数。节点数从 8 降到 4，说明图变小了；启动次数从 8 降到 4，说明调度开销减半。这两个数都不等于性能提升，但它们是必要条件：如果节点数没变，性能却声称提升，那提升一定来自别处。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "从保守规则开始",
        text: "先只融合相邻、单消费者、同精度的链，把正确性基线跑通，再逐步放开跨精度、跨设备的融合。每放开一条规则，都要有对应的对拍用例，否则出了问题无法定位是哪条规则引入的。",
      },
      {
        type: "p",
        text: "图级融合与 kernel 级融合是两层不同的东西。图级融合决定哪些算子合成一个逻辑节点，kernel 级融合决定这个逻辑节点内部怎么切块、怎么用向量指令。前者由编译器 pass 完成，后者由手写 kernel 或代码生成完成。两层都做对，才有真正的端到端收益。",
      },
      {
        type: "table",
        headers: ["融合失败的原因", "表现", "处理"],
        rows: [
          ["中间节点扇出", "两个下游都要这份数据", "物化中间结果，从扇出处断开"],
          ["精度不一致", "一段 fp32 一段 int8", "在边界插入量化节点"],
          ["形状动态", "融合后无法静态分配", "退化为逐算子执行"],
          ["寄存器压力过大", "占用率下降，性能回退", "缩小融合范围"],
        ],
      },
      {
        type: "p",
        text: "还有一个容易被忽略的细节：融合后的节点仍然要保留原来链尾的输出名，因为下游引用的是它。实现里常见做法是把组内所有节点映射到组头，后续查找输入时先做一次映射。少了这一步，融合后图会断开，跑起来直接报找不到输入。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "卷积与 BN 的融合在推理阶段可以做到零误差：BN 是逐通道的仿射变换，把它的均值、方差、缩放和平移折进卷积的权重与偏置即可。折完之后 BN 节点完全消失，连 epilogue 都不需要。前提是推理模式，BN 使用固定的滑动统计量；训练模式下 BN 的均值方差由当前 batch 计算，还会更新统计量，折进权重就彻底错了。所以这类融合必须由“是否推理”这个开关控制，不能无条件做。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "训练图不能照搬推理融合",
        text: "把推理图的融合规则直接用在训练图上，最典型的后果是 BN 的统计量不再更新，模型精度在几个 step 后突然塌掉。融合规则要带前置条件：算子处于推理模式、参数已冻结、没有梯度需求。",
      },
      {
        type: "p",
        text: "量化会进一步限制融合边界。int8 卷积的输出如果直接接一个 fp32 的算子，中间必须先反量化，这个反量化节点通常不能被吸收进卷积，因为它改变了数据类型。于是 QDQ 的位置决定了哪些算子能连成一段。工程上常见的做法是把 QDQ 尽量外提，让一整段 int8 算子连续执行，只在段的出入口做一次转换。",
      },
    ],
    exercise: {
      title: "匹配融合链并统计启动次数",
      brief:
        "读入一张单输入的有向图，按单消费者条件匹配 conv-bn-relu 与 matmul-add-gelu，输出融合结果与节点、启动次数的变化。",
      requirements: [
        "第一行读入节点数 n，随后 n 行是 id op input；input 可以是生产者 id，也可以是图外输入名，输入保证拓扑有序",
        "若某个 id 恰好被一个节点消费，才算单消费者；被两个及以上节点消费时不能作为融合中间节点",
        "规则一：conv 的唯一消费者是 bn 时融合为 conv_bn；若 bn 的唯一消费者还是 relu，三者融合为 conv_bn_relu",
        "规则二：matmul 的唯一消费者是 add，且 add 的唯一消费者是 gelu 时，三者融合为 matmul_add_gelu；其余情况保持原图",
        "按链头出现顺序输出 fuse a+b[+c] -> kind，没有融合输出 fuse none；再输出 nodes_before、nodes_after、fused_groups、launches_saved 与剩余节点的 op 列表（无剩余输出 none）",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

struct Node {
    std::string id;
    std::string op;
    std::string input;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Node> nodes(n);
    for (int i = 0; i < n; ++i) {
        std::cin >> nodes[i].id >> nodes[i].op >> nodes[i].input;
    }

    // 基线版本：只要后一个节点的输入等于前一个节点的 id 就合并，
    // 既没有检查扇出，也只处理了 conv 后接 bn 这一种情况。
    std::vector<int> groupOf(n, -1);
    int groups = 0;
    for (int i = 1; i < n; ++i) {
        if (nodes[i].input != nodes[i - 1].id) continue;
        if (nodes[i - 1].op != "conv" || nodes[i].op != "bn") continue;
        std::cout << "fuse " << nodes[i - 1].id << '+' << nodes[i].id << " -> conv_bn\\n";
        groupOf[i - 1] = groups;
        groupOf[i] = groups;
        ++groups;
    }

    std::cout << "nodes_before: " << n << '\\n';
    std::cout << "nodes_after: " << (n - groups) << '\\n';
    std::cout << "fused_groups: " << groups << '\\n';
    std::cout << "launches_saved: " << groups << '\\n';
    std::cout << "remaining:";
    for (int i = 0; i < n; ++i) {
        if (groupOf[i] < 0) std::cout << ' ' << nodes[i].op;
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

struct Node {
    std::string id;
    std::string op;
    std::string input;
};

int singleConsumer(const std::string& id, const std::vector<Node>& nodes) {
    int found = -1;
    for (int i = 0; i < static_cast<int>(nodes.size()); ++i) {
        if (nodes[i].input != id) continue;
        if (found >= 0) return -1;
        found = i;
    }
    return found;
}

}  // namespace

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    std::vector<Node> nodes(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        std::cin >> nodes[i].id >> nodes[i].op >> nodes[i].input;
    }

    std::vector<int> groupOf(static_cast<std::size_t>(n), -1);
    std::vector<std::vector<int>> groups;

    for (int i = 0; i < n; ++i) {
        if (groupOf[i] >= 0) continue;
        const int c1 = singleConsumer(nodes[i].id, nodes);
        if (c1 < 0 || groupOf[c1] >= 0) continue;
        const int c2 = singleConsumer(nodes[c1].id, nodes);

        if (nodes[i].op == "conv" && nodes[c1].op == "bn") {
            if (c2 >= 0 && groupOf[c2] < 0 && nodes[c2].op == "relu") {
                groups.push_back({i, c1, c2});
            } else {
                groups.push_back({i, c1});
            }
        } else if (nodes[i].op == "matmul" && nodes[c1].op == "add") {
            if (c2 >= 0 && groupOf[c2] < 0 && nodes[c2].op == "gelu") {
                groups.push_back({i, c1, c2});
            }
        }
    }

    int fusedNodes = 0;
    for (std::size_t g = 0; g < groups.size(); ++g) {
        const std::vector<int>& group = groups[g];
        std::string kind;
        if (nodes[group.front()].op == "conv") {
            kind = (group.size() == 3) ? "conv_bn_relu" : "conv_bn";
        } else {
            kind = "matmul_add_gelu";
        }
        for (const int index : group) groupOf[index] = static_cast<int>(g);

        std::cout << "fuse ";
        for (std::size_t k = 0; k < group.size(); ++k) {
            if (k > 0) std::cout << '+';
            std::cout << nodes[group[k]].id;
        }
        std::cout << " -> " << kind << '\\n';
        fusedNodes += static_cast<int>(group.size());
    }
    if (groups.empty()) std::cout << "fuse none\\n";

    const int nodesAfter = n - fusedNodes + static_cast<int>(groups.size());
    std::cout << "nodes_before: " << n << '\\n';
    std::cout << "nodes_after: " << nodesAfter << '\\n';
    std::cout << "fused_groups: " << groups.size() << '\\n';
    std::cout << "launches_saved: " << (n - nodesAfter) << '\\n';

    std::cout << "remaining:";
    bool any = false;
    for (int i = 0; i < n; ++i) {
        if (groupOf[i] >= 0) continue;
        std::cout << ' ' << nodes[i].op;
        any = true;
    }
    if (!any) std::cout << " none";
    std::cout << '\\n';
    return 0;
}`,
      hint: "先实现 singleConsumer，返回唯一消费者下标，扇出时返回 -1。匹配必须从链头开始，并且检查中间节点还没有被别的组占用。remaining 输出的是没被合并的节点，融合组只留链尾对外可见。",
      success: "你完成了图级融合的匹配与计数。接下来处理量化：把浮点范围压成 int8，并如实报告误差。",
      tests: [
        {
          name: "两条完整的融合链",
          stdin:
            "8\nconv1 conv x\nbn1 bn conv1\nrelu1 relu bn1\nmm1 matmul x\nadd1 add mm1\ngelu1 gelu add1\npool1 pool relu1\nsm1 softmax pool1\n",
          expected:
            "fuse conv1+bn1+relu1 -> conv_bn_relu\nfuse mm1+add1+gelu1 -> matmul_add_gelu\nnodes_before: 8\nnodes_after: 4\nfused_groups: 2\nlaunches_saved: 4\nremaining: pool softmax\n",
        },
        {
          name: "扇出阻止融合",
          stdin: "4\nconv1 conv x\nbn1 bn conv1\nrelu1 relu conv1\nout1 pool relu1\n",
          expected:
            "fuse none\nnodes_before: 4\nnodes_after: 4\nfused_groups: 0\nlaunches_saved: 0\nremaining: conv bn relu pool\n",
        },
        {
          name: "只有 conv 与 bn 能融合",
          stdin: "5\nconv1 conv x\nbn1 bn conv1\nr1 relu bn1\nr2 relu bn1\nout1 pool r1\n",
          expected:
            "fuse conv1+bn1 -> conv_bn\nnodes_before: 5\nnodes_after: 4\nfused_groups: 1\nlaunches_saved: 1\nremaining: relu relu pool\n",
        },
        {
          name: "综合：规则不满足时保持原图",
          stdin:
            "6\nmm1 matmul x\nadd1 add mm1\nrelu2 relu add1\nconv2 conv x\nbn2 bn conv2\nout2 pool bn2\n",
          expected:
            "fuse conv2+bn2 -> conv_bn\nnodes_before: 6\nnodes_after: 5\nfused_groups: 1\nlaunches_saved: 1\nremaining: matmul add relu pool\n",
        },
        {
          name: "综合：串联两条融合链",
          stdin: "6\nc1 conv x\nb1 bn c1\nr1 relu b1\nc2 conv r1\nb2 bn c2\nr2 relu b2\n",
          expected:
            "fuse c1+b1+r1 -> conv_bn_relu\nfuse c2+b2+r2 -> conv_bn_relu\nnodes_before: 6\nnodes_after: 2\nfused_groups: 2\nlaunches_saved: 4\nremaining: none\n",
        },
      ],
    },
    quiz: [
      {
        q: "一个中间节点被两个下游节点同时消费，图级融合应该怎么处理？",
        options: [
          "照常把它和前一个节点融合",
          "把它复制一份，分别融合",
          "在它这里断开，先物化中间结果",
          "删除其中一个下游节点",
        ],
        answer: 2,
        explanation:
          "融合的前提是中间结果只被一个消费者使用；扇出大于一时两个下游都需要这份数据，只能在扇出处断开并物化，否则会丢掉另一条分支的输入。",
      },
      {
        q: "launches_saved 在本课口径下等于什么？",
        options: [
          "fused_groups 的两倍",
          "nodes_before 减去 nodes_after",
          "被融合的节点总数",
          "节点总数除以融合组数",
        ],
        answer: 1,
        explanation:
          "每融合一条链，启动次数减少链长减一，全部相加正好等于节点数的减少量，即 nodes_before 减 nodes_after。",
      },
    ],
    interview: [
      {
        q: "算子融合一定更快吗？什么情况下会变慢？",
        a: "不一定。融合的收益是省掉中间张量的读写和一次调度，代价是把更多逻辑塞进同一个 kernel：寄存器用量上升、占用率下降、可用的并行度变小。当算子本身很小而融合后寄存器溢出到本地内存时，性能可能明显回退。工程上的做法是对候选融合逐条做 A/B 测量，用占用率和实际时延决定是否保留，而不是默认全融合。",
      },
      {
        q: "编译器如何决定融合边界？",
        a: "先看图结构：单消费者、同精度、相邻执行的链是候选；再看资源：融合后的寄存器与共享内存是否超出预算、occupancy 会掉到多少；最后看调度：跨界同步、量化转换节点的成本是否比省下来的读写更贵。边界通常落在扇出处、精度变化处和设备切换处，这三类位置都需要物化，强行跨过去只会带来额外拷贝。",
      },
    ],
  },
  {
    id: "capstone-quant-pipeline",
    trackId: "capstone",
    module: "端到端挑战",
    chapter: "P29 / 量化流水线",
    title: "量化流水线：校准、零点与逐通道尺度",
    subtitle: "从一堆浮点激活里算出 scale 与 zero point，再用误差指标验收。",
    difficulty: 3,
    minutes: 35,
    tags: ["quantization", "calibration", "zero-point", "per-channel", "error"],
    objectives: [
      "用校准数据的范围推导非对称 uint8 的 scale 与 zero point",
      "实现逐通道对称量化并计算反量化误差",
      "用截断数、最大误差与平均误差验收一组量化参数",
    ],
    concepts: [
      { type: "h", text: "校准只做一件事：定范围" },
      {
        type: "p",
        text: "量化把连续的浮点值映射到有限的整数格点上。要做这个映射，先得知道数据的范围：最小值对应格点的一端，最大值对应另一端，中间线性插值。校准就是用一批有代表性的输入跑一遍模型，记录每层激活的最小值和最大值。范围定宽了，精度被浪费；定窄了，超出范围的值被截断，误差集中爆发。",
      },
      {
        type: "p",
        text: "激活通常用非对称 uint8：范围不一定关于零对称，ReLU 之后的输出全是非负，硬套对称量化会把一半格点浪费在永远不会出现的负数上。权重通常用对称 int8：权重分布近似零均值，对称量化不需要零点，矩阵乘的累加也更简单。两套参数各管一段，交界处做一次重量化。",
      },
      {
        type: "code",
        title: "非对称量化的三个公式",
        code: `const double scale = (hi - lo) / 255.0;
const int zero = std::clamp<long long>(std::llround(-lo / scale), 0, 255);

const int q = static_cast<int>(
    std::clamp<long long>(std::llround(value / scale) + zero, 0, 255));
const double dq = (q - zero) * scale;`,
      },
      {
        type: "p",
        text: "零点是让浮点 0 精确落在某个整数格点上的偏移。卷积、矩阵乘里的 padding 和 bias 都涉及 0，如果 0 不能被精确表示，这些位置会引入系统性偏差。非对称量化的 zero point 通常落在 0 到 255 之间；如果数据全为正，零点会被推到 0 附近，此时实际使用的格点范围远小于 256。",
      },
      {
        type: "table",
        headers: ["方案", "格点", "零点", "适用对象"],
        rows: [
          ["非对称", "uint8，0 到 255", "需要，保证 0 精确", "ReLU 后的激活"],
          ["对称", "int8，-127 到 127", "不需要，0 自然在格点上", "权重、零均值激活"],
          ["逐张量", "整张量一组参数", "有或没有", "分布均匀的张量"],
          ["逐通道", "每个通道一组参数", "通常对称", "权重、离群通道多的激活"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "校准集不代表线上分布，误差会集中爆发",
        text: "用一批室内白天图片校准的检测模型，到了夜间场景，激活范围整体右移，超出校准范围的值被截断，召回率断崖式下跌。校准集要覆盖真实流量的分布，包括长尾场景；只看整体指标，问题会被平均值掩盖。",
      },
      {
        type: "p",
        text: "逐通道量化为每个输出通道单独算 scale。原因是权重的不同通道量级可能差一个数量级：某个通道的最大绝对值是 0.01，另一个是 1.0，用同一个 scale 时小通道的权重几乎全被压成 0。逐通道把每个通道归一化到自己的范围，代价是要保存多组 scale，kernel 里按通道索引读取，实现比逐张量复杂。",
      },
      {
        type: "code",
        title: "逐通道对称量化",
        code: `double maxAbs = 0.0;
for (const double value : channel) maxAbs = std::max(maxAbs, std::fabs(value));

const double weightScale = (maxAbs > 0.0) ? maxAbs / 127.0 : 1.0;
for (const double value : channel) {
    const long long q = std::clamp<long long>(std::llround(value / weightScale), -127, 127);
    const double dq = q * weightScale;
}`,
      },
      {
        type: "p",
        text: "验证量化参数好坏，不能只看某一两个值。至少要报四个数：截断数量、最大绝对误差、平均绝对误差、以及误差相对于数据范围的占比。截断数量告诉你有没有值跑出范围；最大误差告诉你最坏情况；平均误差反映整体精度；占比则让不同量级的张量之间可以比较。只看平均误差，最坏情况可能已经不可接受。",
      },
      {
        type: "p",
        text: "舍入与饱和的顺序不能颠倒。正确做法是先在浮点或宽整数域完成乘法和加法，再除以 scale，最后才 clamp 到整数范围。如果先把累加器截断到 int8 再乘 scale，中间结果早就丢了，后面的计算再精确也救不回来。这条规则在 requantization 里同样适用。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用固定校准集做回归",
        text: "把校准集、校准脚本和生成的 scale 表一起入库，每次改量化配置都重跑一遍误差指标。否则同一个模型两次校准出不同参数，线上表现差异无法归因。校准也是代码，要有版本。",
      },
      {
        type: "p",
        text: "退化输入要单独处理：整张量只有一个值时常量，最大值等于最小值，范围为零，公式里的除法直接失效。工程上的做法是把这种张量映射成能精确表示常量的参数：取绝对值除以 255 当 scale，非负时常量落在最大格点、为负时落在最小格点，反量化回来正好是原值。常量张量本身没有信息量，但它是拼接、广播和边界条件的常客，不能让它把整个校准流程弄崩。",
      },
      {
        type: "table",
        headers: ["误差来源", "表现", "检查手段"],
        rows: [
          ["范围截断", "极端值被压到端点", "统计 clipped 数量"],
          ["格点不足", "整体误差均匀偏大", "平均绝对误差与范围占比"],
          ["零点偏移", "0 附近系统性偏差", "检查 0 的反量化值"],
          ["逐通道缺失", "小通道权重全变 0", "逐通道查看 scale 与误差"],
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "按最大最小值校准对离群点极其敏感：一个 99 分位的异常值就能把范围拉宽一倍，其余 99% 的数据只剩一半格点可用。工程上常用百分位校准，取 99.9% 分位作为上界，主动截断少数极端值，换取整体精度。代价是那些被截断的值误差变大，所以必须同时统计截断比例，确认它落在可接受范围内。分位数取多少，取决于任务对极端值有多敏感。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "逐通道尺度必须和权重排布对齐",
        text: "权重的内存排布可能是输出通道优先，也可能是输入通道优先，逐通道 scale 的下标必须和排布一致。排布错位不会崩溃，只会让某些通道用错尺度，表现为精度缓慢下降，极难定位。写完核函数后，用一组每个通道量级都不同的权重做对拍，能立刻暴露这类错误。",
      },
      {
        type: "p",
        text: "QDQ 的位置决定了后面能融合什么。量化节点夹在两个算子之间，等于告诉编译器这里有一次类型转换，不能随便把两侧合并。把 QDQ 尽量外提到子图边界，让一整段 int8 算子连续执行，只在出入口转换一次，是量化部署的基本原则。反过来，如果每个算子前后都插一对 QDQ，融合全部失效，性能优势也就没了。",
      },
    ],
    exercise: {
      title: "校准激活并量化权重",
      brief:
        "从一组浮点激活推导非对称 uint8 参数，完成量化与反量化并统计误差；再对多通道权重做逐通道对称量化。",
      requirements: [
        "第一行读入 n，第二行读入 n 个浮点激活",
        "若 hi 大于 lo，则 act_scale=(hi-lo)/255，act_zero=clamp(round(-lo/act_scale), 0, 255)",
        "若 hi 等于 lo（常量张量），则 act_scale=|hi|/255（hi 为 0 时取 1.0），hi 为负时 act_zero=255，否则为 0，保证常量可精确表示",
        "q=clamp(round(v/act_scale)+act_zero, 0, 255)，dq=(q-act_zero)×act_scale；统计舍入后仍越界的 clipped、max_abs_err 与 mean_abs_err",
        "随后读入通道数 c 与每通道长度 k，再读 c 行、每行 k 个权重；每通道 w_scale=maxabs/127（maxabs 为 0 时取 1.0），权重量化到 [-127,127]，输出各通道 w_scale 与全局 w_max_err",
        "输出顺序为 act_scale、act_zero、q、dq、clipped、max_abs_err、mean_abs_err、w_scale、w_max_err；浮点统一 6 位小数，列表元素以空格分隔",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<double> values(n);
    double lo = 1e300;
    double hi = -1e300;
    for (double& value : values) {
        std::cin >> value;
        lo = std::min(lo, value);
        hi = std::max(hi, value);
    }

    // 基线版本：把激活当作对称 int8 处理，既没有零点也没有截断统计。
    // 请改成非对称 uint8，并补上常量张量与误差指标。
    const double scale = std::max(std::fabs(lo), std::fabs(hi)) / 127.0;
    std::cout << std::fixed << std::setprecision(6);
    std::cout << "act_scale: " << scale << '\\n';
    std::cout << "act_zero: 0\\n";
    std::cout << "q:";
    for (const double value : values) {
        std::cout << ' ' << std::llround(value / scale);
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <limits>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<double> values(static_cast<std::size_t>(n));
    double lo = std::numeric_limits<double>::max();
    double hi = std::numeric_limits<double>::lowest();
    for (double& value : values) {
        std::cin >> value;
        lo = std::min(lo, value);
        hi = std::max(hi, value);
    }

    double scale = 0.0;
    int zero = 0;
    if (hi - lo <= 0.0) {
        scale = (std::fabs(hi) > 0.0) ? std::fabs(hi) / 255.0 : 1.0;
        zero = (hi < 0.0) ? 255 : 0;
    } else {
        scale = (hi - lo) / 255.0;
        const long long zp = std::llround(-lo / scale);
        zero = static_cast<int>(std::clamp<long long>(zp, 0, 255));
    }

    std::vector<int> quantized(static_cast<std::size_t>(n), 0);
    std::vector<double> dequantized(static_cast<std::size_t>(n), 0.0);
    int clipped = 0;
    double maxError = 0.0;
    double totalError = 0.0;

    for (int i = 0; i < n; ++i) {
        const long long raw = std::llround(values[i] / scale) + zero;
        if (raw < 0 || raw > 255) ++clipped;
        const int q = static_cast<int>(std::clamp<long long>(raw, 0, 255));
        quantized[i] = q;
        dequantized[i] = (q - zero) * scale;
        const double error = std::fabs(values[i] - dequantized[i]);
        maxError = std::max(maxError, error);
        totalError += error;
    }

    int channels = 0;
    int perChannel = 0;
    if (!(std::cin >> channels >> perChannel) || channels < 0 || perChannel < 0) return 0;

    std::vector<double> weightScales(static_cast<std::size_t>(channels), 1.0);
    double weightMaxError = 0.0;
    for (int c = 0; c < channels; ++c) {
        std::vector<double> weights(static_cast<std::size_t>(perChannel));
        double maxAbs = 0.0;
        for (double& value : weights) {
            std::cin >> value;
            maxAbs = std::max(maxAbs, std::fabs(value));
        }
        const double weightScale = (maxAbs > 0.0) ? maxAbs / 127.0 : 1.0;
        weightScales[c] = weightScale;
        for (const double value : weights) {
            const long long q = std::clamp<long long>(std::llround(value / weightScale), -127, 127);
            weightMaxError = std::max(weightMaxError, std::fabs(value - q * weightScale));
        }
    }

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "act_scale: " << scale << '\\n';
    std::cout << "act_zero: " << zero << '\\n';
    std::cout << "q:";
    for (const int value : quantized) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "dq:";
    for (const double value : dequantized) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "clipped: " << clipped << '\\n';
    std::cout << "max_abs_err: " << maxError << '\\n';
    std::cout << "mean_abs_err: " << totalError / n << '\\n';
    std::cout << "w_scale:";
    for (const double value : weightScales) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "w_max_err: " << weightMaxError << '\\n';
    return 0;
}`,
      hint: "先求 lo 与 hi，再算 scale 与 zero。q 的越界判断要用 clamp 之前的原始值，否则永远统计不到 clipped。权重逐通道先求 maxabs，再除 127；maxabs 为 0 时 scale 取 1.0，避免除零。",
      success: "你完成了校准、量化、反量化与误差验收。最后一课把它们串成一条端到端流水线，并加上上线门槛。",
      tests: [
        {
          name: "非对称范围与逐通道权重",
          stdin:
            "5\n-1.0 -0.25 0.0 0.5 0.75\n2 3\n-127 0 63\n0.001 -0.0005 0.002\n",
          expected:
            "act_scale: 0.006863\nact_zero: 146\nq: 0 110 146 219 255\ndq: -1.001961 -0.247059 0.000000 0.500980 0.748039\nclipped: 0\nmax_abs_err: 0.002941\nmean_abs_err: 0.001569\nw_scale: 1.000000 0.000016\nw_max_err: 0.000008\n",
        },
        {
          name: "对称范围触发截断",
          stdin: "3\n-1.0 0.0 1.0\n1 1\n-1.0\n",
          expected:
            "act_scale: 0.007843\nact_zero: 128\nq: 0 128 255\ndq: -1.003922 0.000000 0.996078\nclipped: 1\nmax_abs_err: 0.003922\nmean_abs_err: 0.002614\nw_scale: 0.007874\nw_max_err: 0.000000\n",
        },
        {
          name: "零点为零的整段范围",
          stdin: "4\n0 0.25 0.5 0.75\n2 4\n-0.5 0.5 -1.5 1.5\n-0.25 0.0 0.25 0.125\n",
          expected:
            "act_scale: 0.002941\nact_zero: 0\nq: 0 85 170 255\ndq: 0.000000 0.250000 0.500000 0.750000\nclipped: 0\nmax_abs_err: 0.000000\nmean_abs_err: 0.000000\nw_scale: 0.011811 0.001969\nw_max_err: 0.003937\n",
        },
        {
          name: "综合：常量张量与全零权重",
          stdin: "3\n2.5 2.5 2.5\n1 2\n0 0\n",
          expected:
            "act_scale: 0.009804\nact_zero: 0\nq: 255 255 255\ndq: 2.500000 2.500000 2.500000\nclipped: 0\nmax_abs_err: 0.000000\nmean_abs_err: 0.000000\nw_scale: 1.000000\nw_max_err: 0.000000\n",
        },
        {
          name: "综合：宽范围与多通道尺度差异",
          stdin:
            "6\n-3.5 -1.2 0.0 0.4 2.1 5.9\n2 3\n-2.0 1.0 0.5\n4.0 -3.0 2.0\n",
          expected:
            "act_scale: 0.036863\nact_zero: 95\nq: 0 62 95 106 152 255\ndq: -3.501961 -1.216471 0.000000 0.405490 2.101176 5.898039\nclipped: 0\nmax_abs_err: 0.016471\nmean_abs_err: 0.004510\nw_scale: 0.015748 0.031496\nw_max_err: 0.015748\n",
        },
      ],
    },
    quiz: [
      {
        q: "非对称激活量化里，zero point 的作用是什么？",
        options: [
          "记录校准集的样本数量",
          "让浮点 0 精确落在某个整数格点上",
          "决定权重的通道数",
          "把 uint8 变成 int8",
        ],
        answer: 1,
        explanation:
          "零点把浮点的 0 映射到一个确定的整数格点，padding、bias 和有符号数据都依赖这一点；它与样本数、通道数无关，也不改变数据类型本身。",
      },
      {
        q: "权重逐通道量化的主要收益是什么？",
        options: [
          "减少模型参数量",
          "让不同量级的通道各自使用合适的尺度",
          "消除所有量化误差",
          "省掉零点计算",
        ],
        answer: 1,
        explanation:
          "不同通道的权重范围可能相差一个数量级，共用一个 scale 会让小通道几乎全被压成 0；逐通道给每个通道自己的尺度，代价是多存几组 scale。",
      },
    ],
    interview: [
      {
        q: "校准集应该怎么选？",
        a: "校准集要覆盖线上真实分布，包括长尾场景，样本量通常几百到几千即可，但必须来自实际流量而不是训练集随机抽样。选的时候要检查每层激活的范围是否稳定，必要时按场景分层抽样。校准完成后保留这份数据集与生成的参数表，作为后续版本回归的基线；换了校准集，精度对比就失去意义。",
      },
      {
        q: "量化后精度下降，你会怎么把问题定位到具体层？",
        a: "先做逐层对拍：把某一层之前的张量保持浮点，之后用浮点计算，看恢复多少精度，逐层扫描找出敏感层。再看该层的激活范围与截断比例，判断是校准范围问题还是格点不足。如果只有个别通道异常，改逐通道量化；如果整体偏差，检查零点与重量化公式。最后才考虑混合精度，把敏感层留在浮点。",
      },
    ],
  },
  {
    id: "capstone-e2e-demo",
    trackId: "capstone",
    module: "端到端挑战",
    chapter: "P30 / 端到端验收",
    title: "端到端演示：数值回归与时延预算",
    subtitle: "把量化前向、浮点对照、阶段耗时和上线门槛放进同一份报告。",
    difficulty: 3,
    minutes: 36,
    tags: ["e2e", "regression", "quantization", "latency", "gate"],
    objectives: [
      "在同一份输入上同时跑量化路径与浮点参考并比较结果",
      "用绝对误差与 argmax 一致性判断数值回归是否通过",
      "按阶段耗时定位瓶颈，并用截止时间给出三态结论",
    ],
    concepts: [
      { type: "h", text: "端到端验收只看两件事" },
      {
        type: "p",
        text: "第一件是数值：量化实现和浮点参考在同一份输入上是否给出可接受的结果。第二件是时延：五段流水线的总耗时是否落在截止时间之内。两件事都过，才算可上线。中间任何一步单独看都可能“看起来没问题”，拼在一起才暴露尺度错位、阶段超时这类系统性缺陷。",
      },
      {
        type: "p",
        text: "数值对比不能只看分类结果。argmax 相同只说明相对顺序没变，绝对数值可能已经偏了十几个单位。反过来，数值接近也不代表分类一定对：两个类别分数很接近时，极小的误差就能让 argmax 翻转。所以报告要同时给出 argmax、一致性与最大绝对误差，三个指标互相补充。",
      },
      {
        type: "code",
        title: "量化路径与浮点参考",
        code: `long long acc = bias[o];
double reference = biasFloat[o];
for (int i = 0; i < 4; ++i) {
    acc += static_cast<long long>(x[i]) * w[o * 4 + i];
    reference += xFloat[i] * wFloat[o * 4 + i];
}
const long long q = std::clamp<long long>(std::llround(acc * multiplier), -128, 127);
quantLogits[o] = q * outScale;
floatLogits[o] = reference;`,
      },
      {
        type: "p",
        text: "误差用绝对误差而不是相对误差。分类 logits 经常穿过零点，相对误差在 0 附近会爆炸，一个 1e-6 的绝对误差能被算成百分之几十。绝对误差有明确的物理含义：logit 差 0.1 意味着什么，团队可以约定；相对误差没有这个直觉。需要归一化时，用误差除以数据的动态范围，而不是除以当前值。",
      },
      {
        type: "table",
        headers: ["门槛", "判据", "不通过的典型原因"],
        rows: [
          ["argmax 一致", "量化与浮点的最大类别相同", "尺度错位、零点错误"],
          ["最大绝对误差", "不超过约定阈值，本课取 0.1", "量化粒度不足、饱和"],
          ["总时延", "不超过截止时间", "某段算子回退或未融合"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "argmax 一致不代表数值正确",
        text: "两个类别分数差距很大时，量化误差再大也不会改变排序，但分数本身可能已经偏了 30%。这种实现放进多模型级联或阈值判断里，问题立刻显现。把绝对误差写进门槛，才能拦住“分类对、数值错”的实现。",
      },
      {
        type: "p",
        text: "阶段耗时是定位瓶颈的唯一依据。只知道总时延 14 毫秒，没法判断该优化谁；拆成预处理、卷积、全连接、softmax、后处理五段之后，最大的一段就是第一优先级的优化对象。瓶颈可能随输入变化，报告里要写清是在哪组输入下测的，否则优化完发现瓶颈换了位置。",
      },
      {
        type: "p",
        text: "端到端 demo 的价值不在演示，而在可回归。它把模型、量化参数、参考实现和性能预算固定成一份可执行的东西，任何人改了一行代码都能重跑。一次性脚本跑完就丢，问题下次还会以另一种形式出现；能进 CI 的 demo 才是资产。",
      },
      {
        type: "p",
        text: "结论分三态，优先级不能乱：数值回归失败是 blocked，因为算错了，再快也没意义；数值通过但超时是 overrun，功能可用但体验不达标；两者都过才是 ok。把 blocked 排在 overrun 前面，是为了避免用性能数据掩盖正确性问题。",
      },
      {
        type: "code",
        title: "三态判定",
        code: `const bool regression = agree && maxDiff <= 0.1;
std::string status = "ok";
if (!regression) {
    status = "blocked";
} else if (total > deadline) {
    status = "overrun";
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "把 demo 变成 CI 用例",
        text: "固定输入、固定参考输出、固定阈值，每次提交都跑一遍，输出直接比对。阈值要写进代码而不是靠人判断，否则不同人跑出不同结论。跑挂了先看是数值回归还是时延超预算，两类问题的排查路径完全不同。",
      },
      {
        type: "table",
        headers: ["失败模式", "报告里的表现", "定位手段"],
        rows: [
          ["输入尺度不一致", "max_abs_diff 巨大，argmax 仍可能一致", "核对 in_scale 与输入量化方式"],
          ["量化参数过期", "部分类别分数整体偏移", "重跑校准并比对 scale 表"],
          ["某段算子回退", "总时延上升，瓶颈换段", "按阶段耗时与部署方案对照"],
          ["参考实现写错", "量化与浮点同时偏离预期", "用已知答案的用例校验参考"],
        ],
      },
      {
        type: "p",
        text: "余量（margin）是第一名与第二名的分差，它决定了实现有多抗误差。margin 很大时，量化引入的微小偏差不会翻转结果；margin 接近零时，任何扰动都可能改变分类。报告里带上两个 margin，能解释为什么某些样本一致、某些样本翻转。",
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "量化误差在端到端链路里既可能被放大，也可能被掩盖。放大发生在连续的小误差累积：每一层都偏一点，经过多层后偏到无法忽略。掩盖发生在饱和与 argmax：只要最大值仍然最大，报告上的分类准确率完全不变，掩盖了数值层面的退化。这就是为什么端到端验收要同时看逐层误差和最终指标，只看一个维度都会被骗。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "别用测试集反向调阈值",
        text: "发现用例不过，就把阈值从 0.1 放宽到 1.0，再跑一遍通过了，这不叫验收，叫把问题藏起来。阈值应该由业务可接受误差推导，写进文档并冻结；要改阈值，必须同时说明误差对下游的影响，而不是为了让流水线变绿。",
      },
      {
        type: "p",
        text: "时延预算要看 p99 而不是均值。均值达标但 p99 超标，用户体验仍然是周期性卡顿。端到端 demo 里通常只跑单帧，看不出尾延迟，所以要在方案里明确：这份报告验证的是单帧正确性与单帧预算，尾延迟需要另一套压测。两件事分开做，报告才不会给人虚假的安全感。",
      },
    ],
    exercise: {
      title: "生成一份端到端验收报告",
      brief:
        "在同一份输入上跑量化前向与浮点参考，比较 logits、argmax 与误差，再按阶段耗时和截止时间给出三态结论。",
      requirements: [
        "依次读入 4 个 int8 输入、12 个 int8 权重（3 行 4 列）、3 个 int32 偏置",
        "读入 in_scale、w_scale、out_scale，再读入 4 个浮点输入、12 个浮点权重、3 个浮点偏置作为参考",
        "量化路径：acc=bias+Σ x×w，q=clamp(round(acc×in_scale×w_scale/out_scale), -128, 127)，logit=q×out_scale",
        "读入 5 个阶段耗时（preprocess、conv、fc、softmax、post）与 deadline；总时延为五者之和，瓶颈取第一个最大的阶段",
        "输出 quant_logits 与 float_logits（各 3 位小数）、argmax、agreement、max_abs_diff（4 位小数）、margin（quant 与 float 各一，3 位小数）、regression、total_ms、bottleneck、status；regression 要求 agreement 为 yes 且 max_abs_diff 不超过 0.1，status 在 regression 失败时为 blocked，否则超过 deadline 为 overrun，否则 ok",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

int main() {
    std::vector<int> x(4);
    std::vector<int> w(12);
    std::vector<int> b(3);
    for (int& value : x) std::cin >> value;
    for (int& value : w) std::cin >> value;
    for (int& value : b) std::cin >> value;

    double inScale = 0.0, wScale = 0.0, outScale = 0.0;
    if (!(std::cin >> inScale >> wScale >> outScale)) return 0;

    std::vector<double> xf(4), wf(12), bf(3);
    for (double& value : xf) std::cin >> value;
    for (double& value : wf) std::cin >> value;
    for (double& value : bf) std::cin >> value;

    // 基线版本：只打印量化 logits，没有浮点对照，也没有时延与门槛。
    // 请补上参考路径、误差统计、阶段耗时和 status 判定。
    const double multiplier = inScale * wScale / outScale;
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "quant_logits:";
    for (int o = 0; o < 3; ++o) {
        long long acc = b[o];
        for (int i = 0; i < 4; ++i) acc += static_cast<long long>(x[i]) * w[o * 4 + i];
        const long long q = std::clamp<long long>(std::llround(acc * multiplier), -128, 127);
        std::cout << ' ' << q * outScale;
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <vector>

namespace {

int argmax(const std::vector<double>& values) {
    int best = 0;
    for (int i = 1; i < static_cast<int>(values.size()); ++i) {
        if (values[i] > values[best]) best = i;
    }
    return best;
}

double margin(const std::vector<double>& values) {
    const int best = argmax(values);
    double second = -1e300;
    for (int i = 0; i < static_cast<int>(values.size()); ++i) {
        if (i == best) continue;
        second = std::max(second, values[i]);
    }
    return values[best] - second;
}

}  // namespace

int main() {
    std::vector<int> x(4);
    std::vector<int> w(12);
    std::vector<int> b(3);
    for (int& value : x) std::cin >> value;
    for (int& value : w) std::cin >> value;
    for (int& value : b) std::cin >> value;

    double inScale = 0.0, wScale = 0.0, outScale = 0.0;
    if (!(std::cin >> inScale >> wScale >> outScale)) return 0;

    std::vector<double> xf(4);
    std::vector<double> wf(12);
    std::vector<double> bf(3);
    for (double& value : xf) std::cin >> value;
    for (double& value : wf) std::cin >> value;
    for (double& value : bf) std::cin >> value;

    const double multiplier = inScale * wScale / outScale;
    std::vector<double> quantLogits(3);
    std::vector<double> floatLogits(3);
    for (int o = 0; o < 3; ++o) {
        long long acc = b[o];
        double reference = bf[o];
        for (int i = 0; i < 4; ++i) {
            acc += static_cast<long long>(x[i]) * w[o * 4 + i];
            reference += xf[i] * wf[o * 4 + i];
        }
        const long long q = std::clamp<long long>(std::llround(acc * multiplier), -128, 127);
        quantLogits[o] = q * outScale;
        floatLogits[o] = reference;
    }

    double maxDiff = 0.0;
    for (int o = 0; o < 3; ++o) {
        maxDiff = std::max(maxDiff, std::fabs(quantLogits[o] - floatLogits[o]));
    }

    const int quantBest = argmax(quantLogits);
    const bool agree = (quantBest == argmax(floatLogits));

    std::vector<double> stages(5);
    for (double& value : stages) std::cin >> value;
    double deadline = 0.0;
    std::cin >> deadline;

    double total = 0.0;
    int bottleneck = 0;
    for (int i = 0; i < 5; ++i) {
        total += stages[i];
        if (stages[i] > stages[bottleneck]) bottleneck = i;
    }
    const char* stageNames[5] = {"preprocess", "conv", "fc", "softmax", "post"};

    const bool regression = agree && (maxDiff <= 0.1);
    std::string status = "ok";
    if (!regression) {
        status = "blocked";
    } else if (total > deadline) {
        status = "overrun";
    }

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "quant_logits:";
    for (const double value : quantLogits) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "float_logits:";
    for (const double value : floatLogits) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "argmax: " << quantBest << '\\n';
    std::cout << "agreement: " << (agree ? "yes" : "no") << '\\n';
    std::cout << std::setprecision(4);
    std::cout << "max_abs_diff: " << maxDiff << '\\n';
    std::cout << std::setprecision(3);
    std::cout << "margin: quant=" << margin(quantLogits) << " float=" << margin(floatLogits) << '\\n';
    std::cout << "regression: " << (regression ? "pass" : "fail") << '\\n';
    std::cout << "total_ms: " << total << '\\n';
    std::cout << "bottleneck: " << stageNames[bottleneck] << '\\n';
    std::cout << "status: " << status << '\\n';
    return 0;
}`,
      hint: "两条路径用同一组下标：量化路径累加 int，浮点路径累加 double。argmax 只在严格更大时更新，并列保留靠前类别；margin 是第一名减第二名。status 必须先判 regression，再判超时。",
      success: "你完成了从基准到部署、从内存到量化的整条链路。回到任意一关，都能用同一套验收语言解释它为什么这样设计。",
      tests: [
        {
          name: "量化和参考完全一致",
          stdin:
            "10 20 30 40\n1 1 1 1\n1 0 -1 0\n0 1 0 -1\n5 0 -10\n1 1 1\n10 20 30 40\n1 1 1 1\n1 0 -1 0\n0 1 0 -1\n5 0 -10\n1.5 2.0 3.5 0.5 0.5\n10\n",
          expected:
            "quant_logits: 105.000 -20.000 -30.000\nfloat_logits: 105.000 -20.000 -30.000\nargmax: 0\nagreement: yes\nmax_abs_diff: 0.0000\nmargin: quant=125.000 float=125.000\nregression: pass\ntotal_ms: 8.000\nbottleneck: fc\nstatus: ok\n",
        },
        {
          name: "小幅量化误差仍然通过",
          stdin:
            "4 -8 12 -16\n2 2 2 2\n1 0 0 -1\n-1 1 -1 1\n0 2 -2\n0.5 0.25 0.1\n2 -4 6 -8\n0.5 0.5 0.5 0.5\n0.25 0 0 -0.25\n-0.25 0.25 -0.25 0.25\n0 0.25 -0.25\n1.5 2.0 3.5 0.5 0.5\n10\n",
          expected:
            "quant_logits: -2.000 2.800 -5.300\nfloat_logits: -2.000 2.750 -5.250\nargmax: 1\nagreement: yes\nmax_abs_diff: 0.0500\nmargin: quant=4.800 float=4.750\nregression: pass\ntotal_ms: 8.000\nbottleneck: fc\nstatus: ok\n",
        },
        {
          name: "数值通过但超出截止时间",
          stdin:
            "10 20 30 40\n1 1 1 1\n1 0 -1 0\n0 1 0 -1\n5 0 -10\n1 1 1\n10 20 30 40\n1 1 1 1\n1 0 -1 0\n0 1 0 -1\n5 0 -10\n2.0 3.0 4.0 2.0 1.0\n10\n",
          expected:
            "quant_logits: 105.000 -20.000 -30.000\nfloat_logits: 105.000 -20.000 -30.000\nargmax: 0\nagreement: yes\nmax_abs_diff: 0.0000\nmargin: quant=125.000 float=125.000\nregression: pass\ntotal_ms: 12.000\nbottleneck: fc\nstatus: overrun\n",
        },
        {
          name: "综合：尺度不一致被回归拦住",
          stdin:
            "10 -20 30 -40\n2 2 2 2\n1 0 0 -1\n-1 1 -1 1\n0 10 -8\n0.5 0.25 0.5\n10 -20 30 -40\n2 2 2 2\n1 0 0 -1\n-1 1 -1 1\n0 10 -8\n2 3 4 2 1\n10\n",
          expected:
            "quant_logits: -5.000 7.500 -13.500\nfloat_logits: -40.000 60.000 -108.000\nargmax: 1\nagreement: yes\nmax_abs_diff: 94.5000\nmargin: quant=12.500 float=100.000\nregression: fail\ntotal_ms: 12.000\nbottleneck: fc\nstatus: blocked\n",
        },
        {
          name: "综合：并列分数与恰好踩线",
          stdin:
            "0 0 0 0\n1 0 0 0\n1 0 0 0\n0 0 0 1\n0 0 -5\n1 1 1\n0 0 0 0\n1 0 0 0\n1 0 0 0\n0 0 0 1\n0 0 -5\n1.0 1.0 1.0 1.0 1.0\n5\n",
          expected:
            "quant_logits: 0.000 0.000 -5.000\nfloat_logits: 0.000 0.000 -5.000\nargmax: 0\nagreement: yes\nmax_abs_diff: 0.0000\nmargin: quant=0.000 float=0.000\nregression: pass\ntotal_ms: 5.000\nbottleneck: preprocess\nstatus: ok\n",
        },
      ],
    },
    quiz: [
      {
        q: "argmax 与浮点参考一致，但最大绝对误差很大，最可能说明什么？",
        options: [
          "结果正确，可以忽略误差",
          "相对顺序没变，但数值尺度已经偏了",
          "参考实现一定写错了",
          "量化参数完全正确",
        ],
        answer: 1,
        explanation:
          "argmax 只反映相对顺序，分数整体偏移时顺序可以完全不变。绝对误差大说明数值层面已经失真，进入级联模型或阈值判断就会出问题。",
      },
      {
        q: "status 的判定优先级是什么？",
        options: [
          "先看超时，再看数值回归",
          "先看数值回归，失败即 blocked，再看是否 overrun",
          "只看总时延",
          "两者同时满足才算 ok，否则一律 blocked",
        ],
        answer: 1,
        explanation:
          "数值错了再快也没有意义，所以 blocked 优先；数值通过后才看时延，超预算为 overrun，两者都过才是 ok。",
      },
    ],
    interview: [
      {
        q: "端到端 demo 怎么避免变成一次性脚本？",
        a: "把输入、参考输出、量化参数和阈值都固化进仓库，做成一条命令可重跑、输出可比对的用例，并接入 CI。每次提交都跑，失败时区分是数值回归还是时延超预算。阈值写进代码并写明依据，不允许为了让流水线变绿而放宽。这样 demo 从演示材料变成回归资产，任何人改动都能立刻看到影响。",
      },
      {
        q: "上线前如何用 p99 时延而不是均值做决策？",
        a: "先明确帧预算，比如 33 毫秒。然后在真实负载下压测，统计 p50、p95、p99 和最大值。均值达标但 p99 超标，说明存在周期性卡顿，用户能感知到掉帧，不能上线。优化方向也从 p99 的成因入手：降频、内存回收、回退算子、线程调度。均值只用来估总体余量，决策看 p99。",
      },
    ],
  },
];
