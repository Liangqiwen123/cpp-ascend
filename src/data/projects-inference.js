// Native Lab · 端侧推理 · 模块级综合项目
// 项目 1：算子库（布局、GEMM 分块、im2col、深度卷积、量化、roofline）
// 项目 2：图编译器（拓扑排序、常量折叠、死代码消除、融合、内存规划、布局）
// 项目 3：推理运行时（KV cache 注意力、arena、线程池、数值容差、性能报告）
// 所有练习均为纯 C++20 确定性 stdin/stdout，不依赖外部库，也不读写文件。
// 统一使用 clang++ -std=c++20 -O2 -pthread -Wall -Wextra 编译。

export const PROJECTS_INFERENCE = [
  {
    id: "project-inference-operators",
    moduleId: "inference-operators",
    trackId: "inference",
    title: "端侧推理算子库",
    subtitle: "把一次卷积前向拆成布局、分块、im2col、量化与 roofline 五笔可验证的账。",
    minutes: 68,
    difficulty: 4,
    tags: ["GEMM", "im2col", "depthwise", "int8", "roofline"],
    objectives: [
      "用 shape 与 groups 推出输出形状、连续步长与每组 im2col 的 K、N",
      "把卷积折叠成 GEMM 视图，按 TM、TN、TK 统计瓦片数与补零后的 MACs",
      "对权重做对称 int8 量化，算出 scale、反量化误差与量化和",
      "用 FLOPs 与字节数估算算术强度，结合峰值判断 bound 与延迟",
    ],
    overview: [
      "算子库不是一堆 kernel 的集合，而是一组关于形状、布局与代价的共同约定。前端传下来的张量带 shape 与 stride，后端决定是否要连续化；中间的分块、量化与 roofline 估算，都要以同一套元数据为准。只要有一层对 stride 的理解不一致，后面算出来的性能数字就全是假的。",
      "卷积在实现上通常被折成 GEMM：im2col 把每个输出位置对应的 C×KH×KW 窗口摊成一行，权重摊成 cout×(C/groups×KH×KW) 的矩阵，剩下的就是矩阵乘。代价是 im2col 会复制输入，显存占用按 OH×OW 倍放大；收益是矩阵乘有成熟的 tiling 与向量化。分组卷积把通道切成 groups 份，每组独立做一次更小的 GEMM；depthwise 是 groups 等于通道数的极端情形，此时每个 GEMM 的 M 只有 1。",
      "分块是缓存与寄存器之间的交易。TM×TN 的输出块要在寄存器里驻留，K 方向按 TK 推进，每次只把一小条 A 与 B 搬进一级缓存。瓦片数按三个方向分别向上取整，补零部分照样参与乘加，所以 padded MACs 总是大于等于真实 MACs；两者的比值就是分块带来的计算浪费。",
      "量化把 fp32 权重压成 int8。对称量化取 scale 等于最大绝对值除以 qmax，反量化时再乘回去。scale 由整个张量的最大绝对值决定，因此一个离群点会抬高所有人的误差；报告最大反量化误差与量化和，是为了在接入真实 kernel 前先确认舍入行为没有写错。",
      "roofline 把性能问题变成两个上限：算力上限与带宽上限。算术强度等于 FLOPs 除以字节数，与机器的 ridge point 比较，就能判断这个算子该被算力卡住还是被带宽卡住。对小卷积，im2col 带来的额外读写常常让算术强度停留在 1 以下，优化方向应该是融合，而不是继续堆算力。",
    ],
    exercise: {
      title: "算子体检台：形状、分块与量化账单",
      brief: "读入一次卷积的 NCHW 形状、卷积核、步长、填充、分组、分块参数与权重，先推出输出形状和连续步长，再把卷积折成每组一次 GEMM 并统计瓦片与补零 MACs，最后给出 int8 对称量化报告和 roofline 估算。输入还包含量化上限与机器峰值算力、峰值带宽；所有中间量与最终结果都按固定格式逐行打印。",
      requirements: [
        "读入 N C H W、KH KW stride pad groups、cout、TM TN TK、qmax、峰值算力与峰值带宽，再按行优先读入输入张量与权重，权重形状为 cout × (C/groups) × KH × KW，保证 C 能被 groups 整除",
        "按 (H + 2*pad - KH)/stride + 1 与 (W + 2*pad - KW)/stride + 1 计算 OH 与 OW；输出形状为 N cout OH OW，连续步长从右往左取后缀积",
        "每组 im2col 的行数为 (C/groups)*KH*KW，列数为 OH*OW；GEMM 的 M 为 cout/groups，K 为行数，N 为列数",
        "瓦片数按 ceil(M/TM)、ceil(N/TN)、ceil(K/TK) 三方向相乘再乘 groups；padded_macs 为总瓦片数乘 TM*TN*TK，macs 为 N*cout*OH*OW*K",
        "对称量化取 scale 等于权重最大绝对值除以 qmax，最大绝对值为 0 时 scale 取 1；q 用四舍五入并夹在 [-qmax, qmax]，输出 scale、最大反量化误差与 q 之和",
        "字节数按 4 乘输入、权重、输出与 N*groups*行数*列数 的 im2col 元素总数；FLOPs 按 2 倍 macs 计",
        "算术强度为 FLOPs 除以字节数；大于等于峰值算力除以峰值带宽时 bound 为 compute，否则为 memory；latency_us 取算力时间与带宽时间的较大者并换算成微秒",
        "输出顺序固定为 out_shape、out_stride、im2col、gemm、padded_macs、macs、quant_scale、quant_err、qsum、flops、bytes、ai、bound、latency_us；scale 与误差保留 6 位小数，ai 与延迟保留 3 位小数",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int N = 0, C = 0, H = 0, W = 0;
    if (!(std::cin >> N >> C >> H >> W)) return 0;
    int KH = 0, KW = 0, stride = 0, pad = 0, groups = 1;
    std::cin >> KH >> KW >> stride >> pad >> groups;
    int coutCh = 0;
    std::cin >> coutCh;
    int TM = 0, TN = 0, TK = 0;
    std::cin >> TM >> TN >> TK;
    int qmax = 0;
    std::cin >> qmax;
    double peakG = 0.0, peakB = 0.0;
    std::cin >> peakG >> peakB;

    std::vector<double> x(static_cast<std::size_t>(N) * C * H * W);
    for (double& v : x) std::cin >> v;
    std::vector<double> w(static_cast<std::size_t>(coutCh) * (C / groups) * KH * KW);
    for (double& v : w) std::cin >> v;

    (void)stride;
    (void)pad;
    (void)TM;
    (void)TN;
    (void)TK;
    (void)qmax;
    (void)peakG;
    (void)peakB;

    // TODO: 由 H、W、padding、kernel 与 stride 算出 OH、OW
    // TODO: 算输出连续步长与每组 im2col 的 K、N，再按 groups 统计 GEMM 瓦片
    // TODO: 算 padded_macs 与真实 macs，写 flops 与字节数
    // TODO: 对权重做对称量化，求 scale、最大反量化误差与 q 之和
    // TODO: 算算术强度、bound 与 latency_us，按固定顺序输出

    std::cout << std::fixed;
    return 0;
}
`,
      solution: `#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int N = 0, C = 0, H = 0, W = 0;
    if (!(std::cin >> N >> C >> H >> W)) return 0;
    int KH = 0, KW = 0, stride = 0, pad = 0, groups = 1;
    std::cin >> KH >> KW >> stride >> pad >> groups;
    int coutCh = 0;
    std::cin >> coutCh;
    int TM = 0, TN = 0, TK = 0;
    std::cin >> TM >> TN >> TK;
    int qmax = 0;
    std::cin >> qmax;
    double peakG = 0.0, peakB = 0.0;
    std::cin >> peakG >> peakB;

    const int OH = (H + 2 * pad - KH) / stride + 1;
    const int OW = (W + 2 * pad - KW) / stride + 1;
    const int cinG = C / groups;

    const long long M = coutCh / groups;
    const long long K = static_cast<long long>(cinG) * KH * KW;
    const long long Ndim = static_cast<long long>(OH) * OW;

    const long long tilesM = (M + TM - 1) / TM;
    const long long tilesN = (Ndim + TN - 1) / TN;
    const long long tilesK = (K + TK - 1) / TK;
    const long long tiles = static_cast<long long>(groups) * tilesM * tilesN * tilesK;
    const long long paddedMacs = tiles * TM * TN * TK;

    std::vector<double> x(static_cast<std::size_t>(N) * C * H * W);
    for (double& v : x) std::cin >> v;
    std::vector<double> w(static_cast<std::size_t>(coutCh) * cinG * KH * KW);
    for (double& v : w) std::cin >> v;

    const long long outElems = static_cast<long long>(N) * coutCh * OH * OW;
    const long long sW = 1;
    const long long sH = OW;
    const long long sC = static_cast<long long>(OH) * OW;
    const long long sN = static_cast<long long>(coutCh) * OH * OW;

    const long long macs = static_cast<long long>(N) * coutCh * OH * OW * K;
    const long long flops = 2 * macs;
    const long long bytes = 4 * (static_cast<long long>(N) * C * H * W
                                 + static_cast<long long>(coutCh) * cinG * KH * KW
                                 + outElems
                                 + static_cast<long long>(N) * groups * K * Ndim);

    double maxAbs = 0.0;
    for (double v : w) maxAbs = std::max(maxAbs, std::abs(v));
    const double scale = (maxAbs == 0.0) ? 1.0 : maxAbs / static_cast<double>(qmax);
    long long qsum = 0;
    double qerr = 0.0;
    for (double v : w) {
        long long q = std::llround(v / scale);
        q = std::clamp(q, -static_cast<long long>(qmax), static_cast<long long>(qmax));
        qsum += q;
        qerr = std::max(qerr, std::abs(static_cast<double>(q) * scale - v));
    }

    const double ai = static_cast<double>(flops) / static_cast<double>(bytes);
    const double ridge = peakG / peakB;
    const bool computeBound = ai >= ridge;
    const double tCompute = static_cast<double>(flops) / (peakG * 1e9);
    const double tMemory = static_cast<double>(bytes) / (peakB * 1e9);
    const double latencyUs = std::max(tCompute, tMemory) * 1e6;

    std::cout << "out_shape: " << N << ' ' << coutCh << ' ' << OH << ' ' << OW << '\\n';
    std::cout << "out_stride: " << sN << ' ' << sC << ' ' << sH << ' ' << sW << '\\n';
    std::cout << "im2col: " << K << ' ' << Ndim << '\\n';
    std::cout << "gemm: " << M << ' ' << Ndim << ' ' << K << ' ' << tiles << '\\n';
    std::cout << "padded_macs: " << paddedMacs << '\\n';
    std::cout << "macs: " << macs << '\\n';
    std::cout << std::fixed << std::setprecision(6);
    std::cout << "quant_scale: " << scale << '\\n';
    std::cout << "quant_err: " << qerr << '\\n';
    std::cout << "qsum: " << qsum << '\\n';
    std::cout << "flops: " << flops << '\\n';
    std::cout << "bytes: " << bytes << '\\n';
    std::cout << std::setprecision(3);
    std::cout << "ai: " << ai << '\\n';
    std::cout << "bound: " << (computeBound ? "compute" : "memory") << '\\n';
    std::cout << "latency_us: " << latencyUs << '\\n';
    return 0;
}
`,
      hint: "先算 OH、OW 与 cinG，再从右往左用后缀积求输出步长。im2col 行数是 cinG*KH*KW，GEMM 的 M 是 cout/groups，瓦片总数记得乘 groups。量化用 llround 再 clamp，注意最大绝对值为 0 的退化。roofline 的时间先用秒算完再乘 1e6，bound 比较的是算术强度与算力带宽比。",
      success: "你已经能把一次卷积拆成形状、分块、量化与 roofline 四本账，并解释每一笔的来源。下一步进入图编译器，把这些单算子组织成一张可优化、可分配内存的计算图。",
      tests: [
        {
          name: "3×3 标准卷积",
          stdin: "1 2 4 4\n3 3 1 0 1\n3\n2 4 8\n127\n100 50\n-0.6 0.1 0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0\n0.7 -0.5 0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6 -0.6\n0.1 0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0 0.7\n-0.5 0.2\n-0.45 0.53 -0.23 0.75 0.00 -0.75 0.23 -0.53 0.45 -0.30\n0.68 -0.08 -0.83 0.15 -0.60 0.38 -0.38 0.60 -0.15 0.83\n0.08 -0.68 0.30 -0.45 0.53 -0.23 0.75 0.00 -0.75 0.23\n-0.53 0.45 -0.30 0.68 -0.08 -0.83 0.15 -0.60 0.38 -0.38\n0.60 -0.15 0.83 0.08 -0.68 0.30 -0.45 0.53 -0.23 0.75\n0.00 -0.75 0.23 -0.53\n",
          expected: "out_shape: 1 3 2 2\nout_stride: 12 4 2 1\nim2col: 18 4\ngemm: 3 4 18 6\npadded_macs: 384\nmacs: 216\nquant_scale: 0.006535\nquant_err: 0.001575\nqsum: -69\nflops: 432\nbytes: 680\nai: 0.635\nbound: memory\nlatency_us: 0.014\n",
        },
        {
          name: "1×1 逐点卷积（算力受限）",
          stdin: "1 3 3 3\n1 1 1 0 1\n2\n2 4 4\n127\n5 200\n-0.3 0.4 -0.8 -0.1 0.6 -0.6 0.1 0.8 -0.4 0.3\n-0.9 -0.2 0.5 -0.7 0.0 0.7 -0.5 0.2 0.9 -0.3\n0.4 -0.8 -0.1 0.6 -0.6 0.1 0.8\n-0.10 -1.10 0.20 -0.80 0.50 -0.50\n",
          expected: "out_shape: 1 2 3 3\nout_stride: 18 9 3 1\nim2col: 3 9\ngemm: 2 9 3 3\npadded_macs: 96\nmacs: 54\nquant_scale: 0.008661\nquant_err: 0.003937\nqsum: -208\nflops: 108\nbytes: 312\nai: 0.346\nbound: compute\nlatency_us: 0.022\n",
        },
        {
          name: "depthwise 卷积",
          stdin: "1 4 5 5\n3 3 1 1 4\n4\n2 8 4\n127\n90 40\n0.0 0.7 -0.5 0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6\n-0.6 0.1 0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0\n0.7 -0.5 0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6 -0.6\n0.1 0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0 0.7\n-0.5 0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6 -0.6 0.1\n0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0 0.7 -0.5\n0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6 -0.6 0.1 0.8\n-0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0 0.7 -0.5 0.2\n0.9 -0.3 0.4 -0.8 -0.1 0.6 -0.6 0.1 0.8 -0.4\n0.3 -0.9 -0.2 0.5 -0.7 0.0 0.7 -0.5 0.2 0.9\n0.50 -0.75 0.88 -0.38 1.25 0.00 -1.25 0.38 -0.88 0.75\n-0.50 1.12 -0.12 -1.38 0.25 -1.00 0.62 -0.62 1.00 -0.25\n1.38 0.12 -1.12 0.50 -0.75 0.88 -0.38 1.25 0.00 -1.25\n0.38 -0.88 0.75 -0.50 1.12 -0.12\n",
          expected: "out_shape: 1 4 5 5\nout_stride: 100 25 5 1\nim2col: 9 25\ngemm: 1 25 9 48\npadded_macs: 3072\nmacs: 900\nquant_scale: 0.010866\nquant_err: 0.000787\nqsum: 92\nflops: 1800\nbytes: 4544\nai: 0.396\nbound: memory\nlatency_us: 0.114\n",
        },
        {
          name: "stride 2 与 padding",
          stdin: "1 1 5 5\n3 3 2 1 1\n2\n2 4 8\n127\n80 32\n0.3 -0.9 -0.2 0.5 -0.7 0.0 0.7 -0.5 0.2 0.9\n-0.3 0.4 -0.8 -0.1 0.6 -0.6 0.1 0.8 -0.4 0.3\n-0.9 -0.2 0.5 -0.7 0.0\n1.35 -0.15 -1.65 0.30 -1.20 0.75 -0.75 1.20 -0.30 1.65\n0.15 -1.35 0.60 -0.90 1.05 -0.45 1.50 0.00\n",
          expected: "out_shape: 1 2 3 3\nout_stride: 18 9 3 1\nim2col: 9 9\ngemm: 2 9 9 6\npadded_macs: 384\nmacs: 162\nquant_scale: 0.012992\nquant_err: 0.005906\nqsum: 138\nflops: 324\nbytes: 568\nai: 0.570\nbound: memory\nlatency_us: 0.018\n",
        },
        {
          name: "groups=2 分组卷积",
          stdin: "1 4 4 4\n3 3 1 1 2\n4\n3 5 6\n127\n120 45\n0.6 -0.6 0.1 0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7\n0.0 0.7 -0.5 0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6\n-0.6 0.1 0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0\n0.7 -0.5 0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6 -0.6\n0.1 0.8 -0.4 0.3 -0.9 -0.2 0.5 -0.7 0.0 0.7\n-0.5 0.2 0.9 -0.3 0.4 -0.8 -0.1 0.6 -0.6 0.1\n0.8 -0.4 0.3 -0.9\n-1.57 0.70 -1.05 1.23 -0.53 1.75 0.00 -1.75 0.53 -1.23\n1.05 -0.70 1.57 -0.18 -1.93 0.35 -1.40 0.88 -0.88 1.40\n-0.35 1.93 0.18 -1.57 0.70 -1.05 1.23 -0.53 1.75 0.00\n-1.75 0.53 -1.23 1.05 -0.70 1.57 -0.18 -1.93 0.35 -1.40\n0.88 -0.88 1.40 -0.35 1.93 0.18 -1.57 0.70 -1.05 1.23\n-0.53 1.75 0.00 -1.75 0.53 -1.23 1.05 -0.70 1.57 -0.18\n-1.93 0.35 -1.40 0.88 -0.88 1.40 -0.35 1.93 0.18 -1.57\n0.70 -1.05\n",
          expected: "out_shape: 1 4 4 4\nout_stride: 64 16 4 1\nim2col: 18 16\ngemm: 2 16 18 24\npadded_macs: 2160\nmacs: 1152\nquant_scale: 0.015197\nquant_err: 0.004724\nqsum: -126\nflops: 2304\nbytes: 3104\nai: 0.742\nbound: memory\nlatency_us: 0.069\n",
        },
      ],
    },
  },
  {
    id: "project-inference-graph",
    moduleId: "inference-graph",
    trackId: "inference",
    title: "推理图编译器",
    subtitle: "把一张计算图变成拓扑序、常量、融合机会、内存偏移与布局转换的可复核报告。",
    minutes: 72,
    difficulty: 4,
    tags: ["拓扑排序", "常量折叠", "死代码消除", "算子融合", "内存规划"],
    objectives: [
      "用最小堆实现确定性 Kahn 拓扑排序，并处理乱序输入与多消费者",
      "按拓扑序做常量折叠，再从 output 反向标记存活节点完成死代码消除",
      "在单输入边上识别 conv 到 relu、matmul 到 add、add 到 relu、mul 到 add 四类融合",
      "按存活区间用首适配模拟 arena 分配，并按算子偏好传播 NCHW 与 NHWC 布局",
    ],
    overview: [
      "图编译器接手的不是一串按顺序执行的算子，而是一张有依赖的有向无环图。执行顺序不能靠输入顺序碰运气，必须由拓扑排序给出。为了让同一张图每次编译都得到同样的结果，就绪节点的选择也要确定：取编号最小的那个，而不是依赖哈希或遍历顺序。",
      "常量折叠是最便宜的优化：只要一个节点的所有输入都是常量，它就能在编译期算完，运行期只剩一个常量。折叠要按拓扑序推进，因为一个节点折叠后会变成新的常量，它的消费者才可能继续折叠。折叠不改变图的语义，却会改变图的形状，所以必须在死代码消除之前做。",
      "死代码消除从所有 output 节点反向标记可达集合，没被标记的节点全部删除。真实图里大量节点在折叠后失去意义，或者来自训练图里推理用不到的分支。不做这一步，内存规划会为一堆永远不会执行的张量分配空间。",
      "融合把相邻算子合并成一个 kernel，省掉中间张量的写回与再读取。模式匹配本身不复杂，难的是边界：一个节点有多个消费者时，把它融进其中一个消费者，另外的消费者仍然需要它的输出；一个有多个输入的节点，也不能简单并进它的某一个生产者。本项目的规则刻意收紧为单输入边，先把计数与判定做对。",
      "内存规划把生命周期重叠的张量放在不同偏移，把已经结束的张量空间复用给后来者。按拓扑序推进，用结束位置判断哪些块可以回收，再用首适配从空闲链表里取最低地址的合适块。峰值是这次模拟中游标到达过的最大地址，它直接决定了 arena 要开多大。",
      "布局传播是另一类元数据优化：conv 偏好 NHWC，matmul 偏好 NCHW，中间算子继承输入，只有当一条边两端的布局不一致时，才需要插入一次转换。转换要计数，因为它意味着一次真实的读写；能通过选择布局消掉的转换，比事后优化更便宜。",
    ],
    exercise: {
      title: "图编译器五连：从拓扑序到内存峰值",
      brief: "读入一张带字节数与常量值的小计算图，依次完成确定性拓扑排序、常量折叠、死代码消除、融合机会统计、首适配内存规划与布局转换统计。输入行允许乱序，节点用编号引用依赖，每个节点带字节数与可选的常量值；整张图按六遍处理，每一遍都有独立的输出行，输出必须与给定的顺序和分隔格式完全一致，所有数字都是整数，便于逐项核对。",
      requirements: [
        "第一行是节点数 n，随后 n 行乱序给出 id、op、依赖数 k、k 个依赖、bytes 与 value；op 取 input、const、add、mul、matmul、conv、relu、output，value 仅对 const 有意义",
        "拓扑排序用 Kahn 算法，就绪节点放进最小堆，输出 topo 行；节点按 id 索引，输入行的顺序不影响结果，输入保证无环",
        "按拓扑序做常量折叠：const 直接取值，add 与 mul 在全部依赖为常量时分别求和与求积并记为折叠节点；折叠节点按拓扑序输出",
        "从所有 output 节点沿依赖反向标记存活节点；未被标记的节点按 id 升序输出为死代码",
        "融合只统计单输入边：B 只有一个依赖 A，且 (A.op, B.op) 属于 conv 到 relu、matmul 到 add、add 到 relu、mul 到 add 四类；常量节点与 output 节点不参与，按 B 的拓扑序输出 A>B",
        "内存规划只针对存活且 bytes 大于 0 的节点：生命周期从自身拓扑位置到最后一个消费者位置，output 节点延伸到最后一个拓扑位置；按拓扑序分配，分配前回收结束位置小于当前位置的块",
        "分配使用首适配：在按偏移排序的空闲块中取地址最低且容量足够的块并拆分；没有合适块时在游标处分配并推进，释放时合并相邻空闲块，peak 为游标最大值",
        "布局按拓扑序传播：conv 为 NHWC，matmul 为 NCHW，其余节点继承第一个依赖的布局，无依赖时为 NCHW；两端布局不同的边按 B 的拓扑序与依赖顺序输出 A>B，节点偏移写成 id=offset，空列表只保留冒号",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <utility>
#include <vector>

struct Node {
    int id = 0;
    std::string op;
    std::vector<int> deps;
    long long bytes = 0;
    long long value = 0;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<Node> nodes(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Node nd;
        int k = 0;
        std::cin >> nd.id >> nd.op >> k;
        nd.deps.resize(static_cast<std::size_t>(k));
        for (int& d : nd.deps) std::cin >> d;
        std::cin >> nd.bytes >> nd.value;
        nodes[static_cast<std::size_t>(nd.id)] = nd;
    }

    (void)nodes;

    // TODO: 建 users 与入度，用最小堆做 Kahn 拓扑排序，输出 topo
    // TODO: 按拓扑序折叠 add 与 mul，记录新常量节点与 folded 计数
    // TODO: 从 output 反向标记存活节点，按 id 升序输出死代码
    // TODO: 统计单输入融合边，按 B 的拓扑序输出 A>B
    // TODO: 计算存活区间，用首适配空闲链表模拟内存，输出 peak 与 id=offset
    // TODO: 传播 NCHW/NHWC 布局，输出布局不一致的边

    return 0;
}
`,
      solution: `#include <algorithm>
#include <cstddef>
#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <utility>
#include <vector>

struct Node {
    int id = 0;
    std::string op;
    std::vector<int> deps;
    long long bytes = 0;
    long long value = 0;
};

struct Block {
    long long off = 0;
    long long size = 0;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Node> nodes(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        Node nd;
        int k = 0;
        std::cin >> nd.id >> nd.op >> k;
        nd.deps.resize(static_cast<std::size_t>(k));
        for (int& d : nd.deps) std::cin >> d;
        std::cin >> nd.bytes >> nd.value;
        nodes[static_cast<std::size_t>(nd.id)] = nd;
    }

    std::vector<std::vector<int>> users(static_cast<std::size_t>(n));
    std::vector<int> indeg(static_cast<std::size_t>(n), 0);
    for (const Node& nd : nodes) {
        indeg[static_cast<std::size_t>(nd.id)] = static_cast<int>(nd.deps.size());
        for (int d : nd.deps) users[static_cast<std::size_t>(d)].push_back(nd.id);
    }

    std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
    for (int i = 0; i < n; ++i) {
        if (indeg[static_cast<std::size_t>(i)] == 0) ready.push(i);
    }
    std::vector<int> topo;
    topo.reserve(static_cast<std::size_t>(n));
    while (!ready.empty()) {
        int u = ready.top();
        ready.pop();
        topo.push_back(u);
        for (int v : users[static_cast<std::size_t>(u)]) {
            if (--indeg[static_cast<std::size_t>(v)] == 0) ready.push(v);
        }
    }

    std::vector<char> isConst(static_cast<std::size_t>(n), 0);
    std::vector<char> folded(static_cast<std::size_t>(n), 0);
    std::vector<long long> cval(static_cast<std::size_t>(n), 0);
    std::vector<int> foldedIds;
    for (int id : topo) {
        const Node& nd = nodes[static_cast<std::size_t>(id)];
        if (nd.op == "const") {
            isConst[static_cast<std::size_t>(id)] = 1;
            cval[static_cast<std::size_t>(id)] = nd.value;
        } else if (nd.op == "add" || nd.op == "mul") {
            bool allConst = !nd.deps.empty();
            for (int d : nd.deps) {
                if (!isConst[static_cast<std::size_t>(d)]) allConst = false;
            }
            if (allConst) {
                long long acc = (nd.op == "add") ? 0 : 1;
                for (int d : nd.deps) {
                    if (nd.op == "add") {
                        acc += cval[static_cast<std::size_t>(d)];
                    } else {
                        acc *= cval[static_cast<std::size_t>(d)];
                    }
                }
                isConst[static_cast<std::size_t>(id)] = 1;
                cval[static_cast<std::size_t>(id)] = acc;
                folded[static_cast<std::size_t>(id)] = 1;
                foldedIds.push_back(id);
            }
        }
    }

    std::vector<char> live(static_cast<std::size_t>(n), 0);
    std::vector<int> stack;
    for (int i = 0; i < n; ++i) {
        if (nodes[static_cast<std::size_t>(i)].op == "output") {
            live[static_cast<std::size_t>(i)] = 1;
            stack.push_back(i);
        }
    }
    while (!stack.empty()) {
        int u = stack.back();
        stack.pop_back();
        for (int d : nodes[static_cast<std::size_t>(u)].deps) {
            if (!live[static_cast<std::size_t>(d)]) {
                live[static_cast<std::size_t>(d)] = 1;
                stack.push_back(d);
            }
        }
    }

    auto fusePair = [](const std::string& a, const std::string& b) {
        return (a == "conv" && b == "relu")
            || (a == "matmul" && b == "add")
            || (a == "add" && b == "relu")
            || (a == "mul" && b == "add");
    };

    std::vector<std::pair<int, int>> fusedPairs;
    for (int b : topo) {
        if (!live[static_cast<std::size_t>(b)]) continue;
        const Node& nb = nodes[static_cast<std::size_t>(b)];
        if (nb.deps.size() != 1) continue;
        int a = nb.deps[0];
        if (!live[static_cast<std::size_t>(a)]) continue;
        if (isConst[static_cast<std::size_t>(a)] || isConst[static_cast<std::size_t>(b)]) continue;
        if (nodes[static_cast<std::size_t>(a)].op == "output") continue;
        if (nb.op == "output") continue;
        if (fusePair(nodes[static_cast<std::size_t>(a)].op, nb.op)) {
            fusedPairs.emplace_back(a, b);
        }
    }

    std::vector<int> pos(static_cast<std::size_t>(n), -1);
    for (int i = 0; i < static_cast<int>(topo.size()); ++i) {
        pos[static_cast<std::size_t>(topo[static_cast<std::size_t>(i)])] = i;
    }
    const int lastPos = topo.empty() ? 0 : static_cast<int>(topo.size()) - 1;
    std::vector<int> endPos(static_cast<std::size_t>(n), -1);
    for (int id : topo) {
        if (!live[static_cast<std::size_t>(id)]) continue;
        endPos[static_cast<std::size_t>(id)] = pos[static_cast<std::size_t>(id)];
        if (nodes[static_cast<std::size_t>(id)].op == "output") {
            endPos[static_cast<std::size_t>(id)] = lastPos;
        }
    }
    for (int u : topo) {
        if (!live[static_cast<std::size_t>(u)]) continue;
        for (int d : nodes[static_cast<std::size_t>(u)].deps) {
            if (!live[static_cast<std::size_t>(d)]) continue;
            endPos[static_cast<std::size_t>(d)] =
                std::max(endPos[static_cast<std::size_t>(d)], pos[static_cast<std::size_t>(u)]);
        }
    }

    std::vector<Block> freeList;
    std::vector<long long> offset(static_cast<std::size_t>(n), -1);
    std::vector<char> freed(static_cast<std::size_t>(n), 0);
    long long cursor = 0;
    long long peak = 0;

    auto coalesce = [&freeList]() {
        std::sort(freeList.begin(), freeList.end(), [](const Block& l, const Block& r) {
            return l.off < r.off;
        });
        std::vector<Block> merged;
        for (const Block& b : freeList) {
            if (!merged.empty() && merged.back().off + merged.back().size == b.off) {
                merged.back().size += b.size;
            } else {
                merged.push_back(b);
            }
        }
        freeList.swap(merged);
    };

    for (int id : topo) {
        if (!live[static_cast<std::size_t>(id)]) continue;
        if (nodes[static_cast<std::size_t>(id)].bytes <= 0) continue;
        const int p = pos[static_cast<std::size_t>(id)];
        for (int v : topo) {
            if (!live[static_cast<std::size_t>(v)]) continue;
            if (!freed[static_cast<std::size_t>(v)]
                && offset[static_cast<std::size_t>(v)] >= 0
                && endPos[static_cast<std::size_t>(v)] < p) {
                freeList.push_back(Block{offset[static_cast<std::size_t>(v)],
                                         nodes[static_cast<std::size_t>(v)].bytes});
                freed[static_cast<std::size_t>(v)] = 1;
            }
        }
        coalesce();
        const long long need = nodes[static_cast<std::size_t>(id)].bytes;
        bool placed = false;
        for (std::size_t i = 0; i < freeList.size(); ++i) {
            if (freeList[i].size >= need) {
                offset[static_cast<std::size_t>(id)] = freeList[i].off;
                freeList[i].off += need;
                freeList[i].size -= need;
                if (freeList[i].size == 0) freeList.erase(freeList.begin() + static_cast<std::ptrdiff_t>(i));
                placed = true;
                break;
            }
        }
        if (!placed) {
            offset[static_cast<std::size_t>(id)] = cursor;
            cursor += need;
            peak = std::max(peak, cursor);
        }
    }

    std::vector<std::string> layout(static_cast<std::size_t>(n));
    for (int id : topo) {
        if (!live[static_cast<std::size_t>(id)]) continue;
        const Node& nd = nodes[static_cast<std::size_t>(id)];
        if (nd.op == "conv") {
            layout[static_cast<std::size_t>(id)] = "NHWC";
        } else if (nd.op == "matmul") {
            layout[static_cast<std::size_t>(id)] = "NCHW";
        } else if (!nd.deps.empty()) {
            layout[static_cast<std::size_t>(id)] = layout[static_cast<std::size_t>(nd.deps[0])];
        } else {
            layout[static_cast<std::size_t>(id)] = "NCHW";
        }
    }

    std::vector<std::pair<int, int>> transposeEdges;
    for (int b : topo) {
        if (!live[static_cast<std::size_t>(b)]) continue;
        for (int d : nodes[static_cast<std::size_t>(b)].deps) {
            if (!live[static_cast<std::size_t>(d)]) continue;
            if (layout[static_cast<std::size_t>(d)] != layout[static_cast<std::size_t>(b)]) {
                transposeEdges.emplace_back(d, b);
            }
        }
    }

    std::cout << "topo:";
    for (int id : topo) std::cout << ' ' << id;
    std::cout << '\\n';

    int foldedCount = 0;
    for (int id = 0; id < n; ++id) {
        if (folded[static_cast<std::size_t>(id)]) ++foldedCount;
    }
    std::cout << "folded: " << foldedCount << '\\n';
    std::cout << "folded_nodes:";
    for (int id : foldedIds) std::cout << ' ' << id;
    std::cout << '\\n';

    int deadCount = 0;
    for (int id = 0; id < n; ++id) {
        if (!live[static_cast<std::size_t>(id)]) ++deadCount;
    }
    std::cout << "dead: " << deadCount << '\\n';
    std::cout << "dead_nodes:";
    for (int id = 0; id < n; ++id) {
        if (!live[static_cast<std::size_t>(id)]) std::cout << ' ' << id;
    }
    std::cout << '\\n';

    std::cout << "fused: " << fusedPairs.size() << '\\n';
    std::cout << "fused_pairs:";
    for (const auto& pr : fusedPairs) std::cout << ' ' << pr.first << '>' << pr.second;
    std::cout << '\\n';

    std::cout << "peak: " << peak << '\\n';
    std::cout << "memory:";
    for (int id : topo) {
        if (!live[static_cast<std::size_t>(id)]) continue;
        if (nodes[static_cast<std::size_t>(id)].bytes <= 0) continue;
        std::cout << ' ' << id << '=' << offset[static_cast<std::size_t>(id)];
    }
    std::cout << '\\n';

    std::cout << "transposes: " << transposeEdges.size() << '\\n';
    std::cout << "transpose_edges:";
    for (const auto& e : transposeEdges) std::cout << ' ' << e.first << '>' << e.second;
    std::cout << '\\n';

    return 0;
}
`,
      hint: "拓扑用 priority_queue 最小堆。折叠按拓扑序推进，add 与 mul 的依赖个数可能不止两个。DCE 从 output 反向 DFS。融合要求 B 的依赖数为 1，并且跳过常量节点。内存部分先算结束位置，再在每个节点前回收结束位置小于当前位置的块；空闲链表按偏移排序，取第一个足够大的块。布局继承第一个依赖，转换边按 B 的拓扑序输出。",
      success: "你已经能让一张图稳定地经过排序、折叠、删除、融合、内存与布局六道工序，并给出可复现的峰值。下一步把这些能力放进一次真实的 decode 步，观察运行时如何分配与调度。",
      tests: [
        {
          name: "conv 与 relu 单链",
          stdin: "4\n0 input 0 1024 0\n1 conv 1 0 2048 0\n2 relu 1 1 2048 0\n3 output 1 2 2048 0\n",
          expected: "topo: 0 1 2 3\nfolded: 0\nfolded_nodes:\ndead: 0\ndead_nodes:\nfused: 1\nfused_pairs: 1>2\npeak: 5120\nmemory: 0=0 1=1024 2=3072 3=0\ntransposes: 1\ntranspose_edges: 0>1\n",
        },
        {
          name: "常量折叠与死分支",
          stdin: "8\n0 const 0 8 3\n1 const 0 8 4\n2 add 2 0 1 8 0\n3 mul 2 2 1 8 0\n4 relu 1 3 8 0\n5 output 1 4 8 0\n6 add 2 0 1 8 0\n7 mul 2 6 0 8 0\n",
          expected: "topo: 0 1 2 3 4 5 6 7\nfolded: 4\nfolded_nodes: 2 3 6 7\ndead: 2\ndead_nodes: 6 7\nfused: 0\nfused_pairs:\npeak: 24\nmemory: 0=0 1=8 2=16 3=0 4=8 5=0\ntransposes: 0\ntranspose_edges:\n",
        },
        {
          name: "融合链与布局转换",
          stdin: "8\n0 input 0 512 0\n1 conv 1 0 1024 0\n2 relu 1 1 1024 0\n3 matmul 1 2 512 0\n4 add 1 3 512 0\n5 relu 1 4 512 0\n6 output 1 5 512 0\n7 relu 1 2 256 0\n",
          expected: "topo: 0 1 2 3 4 5 6 7\nfolded: 0\nfolded_nodes:\ndead: 1\ndead_nodes: 7\nfused: 3\nfused_pairs: 1>2 3>4 4>5\npeak: 2560\nmemory: 0=0 1=512 2=1536 3=0 4=512 5=0 6=512\ntransposes: 2\ntranspose_edges: 0>1 2>3\n",
        },
        {
          name: "乱序输入与双输出",
          stdin: "10\n4 output 1 3 512 0\n8 mul 2 1 1 8 0\n0 input 0 256 0\n2 matmul 1 0 512 0\n9 add 2 8 1 8 0\n5 conv 1 0 768 0\n1 const 0 8 5\n7 output 1 6 768 0\n3 add 2 2 1 512 0\n6 relu 1 5 768 0\n",
          expected: "topo: 0 1 2 3 4 5 6 7 8 9\nfolded: 2\nfolded_nodes: 8 9\ndead: 2\ndead_nodes: 8 9\nfused: 1\nfused_pairs: 5>6\npeak: 2824\nmemory: 0=0 1=256 2=264 3=776 4=256 5=1288 6=2056 7=768\ntransposes: 1\ntranspose_edges: 0>5\n",
        },
        {
          name: "多输入折叠与输出常驻",
          stdin: "11\n4 mul 2 3 1 8 0\n8 matmul 1 7 400 0\n10 output 1 9 400 0\n2 const 0 8 4\n0 const 0 8 2\n5 relu 1 4 8 0\n7 input 0 400 0\n9 add 2 8 4 400 0\n1 const 0 8 3\n3 add 3 0 1 2 8 0\n6 output 1 5 8 0\n",
          expected: "topo: 0 1 2 3 4 5 6 7 8 9 10\nfolded: 2\nfolded_nodes: 3 4\ndead: 0\ndead_nodes:\nfused: 0\nfused_pairs:\npeak: 832\nmemory: 0=0 1=8 2=16 3=24 4=0 5=8 6=16 7=32 8=432 9=24 10=424\ntransposes: 0\ntranspose_edges:\n",
        },
      ],
    },
  },
  {
    id: "project-inference-systems",
    moduleId: "inference-systems",
    trackId: "inference",
    title: "迷你推理运行时",
    subtitle: "一次 decode 步的五个切面：注意力、arena、线程池、数值容差与 roofline。",
    minutes: 74,
    difficulty: 4,
    tags: ["KV cache", "arena", "线程池", "数值容差", "roofline"],
    objectives: [
      "用缩放点积与 softmax 完成带 KV cache 的单 token 注意力",
      "用空闲链表模拟 arena 的对齐分配、释放合并与碎片浪费",
      "按最小负载优先调度任务，算出每个 worker 的负载与 makespan",
      "用绝对与相对容差比较两份输出，并据 FLOPs 与字节数给出 roofline 判断",
    ],
    overview: [
      "推理运行时的工作可以压缩成一次 decode 步：一个新的 query 到来，和缓存里的 K/V 做注意力，写出一个 token 的隐状态，然后继续下一层。KV cache 的意义在于避免重复计算历史 token 的 K/V；代价是显存随序列长度线性增长，而注意力本身仍然要读完整段缓存。",
      "注意力的数值路径是：query 与每个 key 做点积，除以 sqrt(d) 稳定方差，减去最大值后做指数与归一化，最后对 value 加权求和。减最大值不是可选项，序列一长，未归一化的指数很容易溢出。输出对运算顺序敏感，所以浮点格式与比较阈值必须固定。",
      "arena 是推理引擎最常见的内存管理方式：启动时一次性申请一大块，运行期只做指针偏移，不做系统调用。分配要满足对齐，释放要能合并相邻空闲块，否则反复分配后会留下无法使用的小洞。峰值减去曾经同时存活的最大请求量，就是碎片带来的浪费。",
      "线程池把算子内部的并行任务分给固定数量的 worker。调度策略决定尾延迟：把任务按输入顺序贪心地交给当前负载最小的 worker，得到的 makespan 就是一个简单但可复现的上界。真实运行时还要考虑亲和性、任务依赖与唤醒开销，但先把这个模型算对。",
      "数值容差是推理正确性的最后一道闸门。两份实现不可能逐位相同，比较时要同时看绝对误差与相对误差：大值允许更大的绝对偏差，小值则必须靠绝对阈值兜底。逐元素判断是否超过 atol 加 rtol 乘以参考值的绝对值，再统计越界数量。",
      "roofline 把一次 decode 步放回硬件上：注意力的 FLOPs 约为 4 乘以 L 乘以 d，字节数由 query、K、V 与输出决定，两者相除得到算术强度。decode 阶段 batch 小、序列长，通常落在带宽一侧，这解释了为什么 KV cache 的布局与读取效率比峰值算力更关键。",
    ],
    exercise: {
      title: "decode 步体检：注意力、arena 与调度",
      brief: "读入一组 query、K、V 与运行时参数，完成带 KV cache 的缩放点积注意力，模拟 arena 的对齐分配与释放，按最小负载调度任务，比较两份输出的数值容差，并用 FLOPs 与字节数给出 roofline 判断。arena 的分配与释放按给定操作序列执行，输出顺序、字段名与小数位都必须与要求一致。",
      requirements: [
        "第一行读 d 与 L，随后读 d 个 query 分量、L*d 个 K 分量与 L*d 个 V 分量，均按行优先；再读峰值算力、峰值带宽、arena 容量与操作数 m；容量保证足够，操作序列合法",
        "注意力分数为 query 与第 i 个 key 的点积乘 1/sqrt(d)，减去最大分数后指数归一化，输出对 value 的加权和；argmax 取最大分数的下标，并列时取最小下标，cache_len 等于 L",
        "arena 操作有两种：a size align 与 f id；对齐大小按 size 向上取整到 align 的倍数，align 至少为 1",
        "申请时在按偏移排序的空闲块中取地址最低且容量足够的块并拆分；没有合适块时把游标向上对齐到 align 并在游标处分配，peak 为游标最大值",
        "释放时把块按偏移插回空闲链表并合并相邻块；arena_waste 等于 peak 减去整个过程中同时存活的最大原始请求字节数",
        "线程池按任务顺序把每个任务分给当前负载最小的 worker，并列时取编号更小者，输出每个 worker 的负载与 makespan",
        "容差逐元素计算绝对误差、相对误差与越界数，相对误差的分母取参考值绝对值与 1e-6 的较大者，越界条件为 diff 大于 1e-3 加 1e-2 乘以参考值绝对值",
        "roofline 的 FLOPs 为 4*L*d，字节数为 4*(2*d + 2*L*d)；算术强度大于等于算力带宽比时 bound 为 compute，否则为 memory，latency_us 取两种时间的较大者；输出顺序固定，attention 与容差保留 6 位小数，ai 与延迟保留 3 位小数",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct ArenaOp {
    std::string kind;
    long long first = 0;
    long long second = 0;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int d = 0, L = 0;
    if (!(std::cin >> d >> L)) return 0;

    std::vector<double> q(static_cast<std::size_t>(d));
    for (double& v : q) std::cin >> v;
    std::vector<double> keys(static_cast<std::size_t>(L) * d);
    for (double& v : keys) std::cin >> v;
    std::vector<double> vals(static_cast<std::size_t>(L) * d);
    for (double& v : vals) std::cin >> v;

    double peakG = 0.0, peakB = 0.0;
    std::cin >> peakG >> peakB;
    long long capacity = 0;
    int m = 0;
    std::cin >> capacity >> m;
    std::vector<ArenaOp> ops(static_cast<std::size_t>(m));
    for (ArenaOp& op : ops) {
        std::cin >> op.kind >> op.first;
        if (op.kind == "a") std::cin >> op.second;
    }

    int workers = 0, tasks = 0;
    std::cin >> workers >> tasks;
    std::vector<long long> durations(static_cast<std::size_t>(tasks));
    for (long long& v : durations) std::cin >> v;

    int n = 0;
    std::cin >> n;
    std::vector<double> base(static_cast<std::size_t>(n));
    for (double& v : base) std::cin >> v;
    std::vector<double> cand(static_cast<std::size_t>(n));
    for (double& v : cand) std::cin >> v;

    (void)capacity;
    (void)peakG;
    (void)peakB;
    (void)ops;
    (void)durations;
    (void)base;
    (void)cand;

    // TODO: 分数等于 q 与每个 key 的点积乘 1/sqrt(d)，softmax 后对 value 加权
    // TODO: 模拟 arena：对齐、首适配、释放合并，统计 peak 与 waste
    // TODO: 按最小负载把任务分给 worker，输出负载与 makespan
    // TODO: 比较两份输出，算最大绝对误差、最大相对误差与越界数
    // TODO: 用 4*L*d 个 FLOPs 与对应字节数算 roofline，按固定格式输出

    std::cout << std::fixed;
    return 0;
}
`,
      solution: `#include <algorithm>
#include <cmath>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct Block {
    long long off = 0;
    long long size = 0;
};

struct Alloc {
    long long off = 0;
    long long raw = 0;
    long long aligned = 0;
};

int main() {
    std::ios::sync_with_stdio(false);
    std::cin.tie(nullptr);

    int d = 0, L = 0;
    if (!(std::cin >> d >> L)) return 0;

    std::vector<double> q(static_cast<std::size_t>(d));
    for (double& v : q) std::cin >> v;
    std::vector<double> keys(static_cast<std::size_t>(L) * d);
    for (double& v : keys) std::cin >> v;
    std::vector<double> vals(static_cast<std::size_t>(L) * d);
    for (double& v : vals) std::cin >> v;

    double peakG = 0.0, peakB = 0.0;
    std::cin >> peakG >> peakB;

    long long capacity = 0;
    int m = 0;
    std::cin >> capacity >> m;

    std::vector<Block> freeList;
    std::vector<Alloc> allocs;
    std::vector<long long> allocOffsets;
    long long cursor = 0;
    long long peak = 0;
    long long liveReq = 0;
    long long maxLive = 0;

    auto coalesce = [&freeList]() {
        std::sort(freeList.begin(), freeList.end(), [](const Block& l, const Block& r) {
            return l.off < r.off;
        });
        std::vector<Block> merged;
        for (const Block& b : freeList) {
            if (!merged.empty() && merged.back().off + merged.back().size == b.off) {
                merged.back().size += b.size;
            } else {
                merged.push_back(b);
            }
        }
        freeList.swap(merged);
    };

    for (int i = 0; i < m; ++i) {
        std::string kind;
        std::cin >> kind;
        if (kind == "a") {
            long long size = 0, align = 0;
            std::cin >> size >> align;
            if (align < 1) align = 1;
            const long long aligned = ((size + align - 1) / align) * align;
            long long off = -1;
            for (std::size_t b = 0; b < freeList.size(); ++b) {
                if (freeList[b].size >= aligned) {
                    off = freeList[b].off;
                    freeList[b].off += aligned;
                    freeList[b].size -= aligned;
                    if (freeList[b].size == 0) {
                        freeList.erase(freeList.begin() + static_cast<std::ptrdiff_t>(b));
                    }
                    break;
                }
            }
            if (off < 0) {
                cursor = ((cursor + align - 1) / align) * align;
                off = cursor;
                cursor += aligned;
                peak = std::max(peak, cursor);
            }
            allocs.push_back(Alloc{off, size, aligned});
            allocOffsets.push_back(off);
            liveReq += size;
            maxLive = std::max(maxLive, liveReq);
        } else {
            int id = 0;
            std::cin >> id;
            const Alloc& target = allocs[static_cast<std::size_t>(id)];
            liveReq -= target.raw;
            freeList.push_back(Block{target.off, target.aligned});
            coalesce();
        }
    }
    (void)capacity;

    const double scale = 1.0 / std::sqrt(static_cast<double>(d));
    std::vector<double> scores(static_cast<std::size_t>(L), 0.0);
    int argmax = 0;
    for (int i = 0; i < L; ++i) {
        double dot = 0.0;
        for (int j = 0; j < d; ++j) {
            dot += q[static_cast<std::size_t>(j)] * keys[static_cast<std::size_t>(i) * d + j];
        }
        scores[static_cast<std::size_t>(i)] = dot * scale;
        if (scores[static_cast<std::size_t>(i)] > scores[static_cast<std::size_t>(argmax)]) {
            argmax = i;
        }
    }
    double maxScore = scores[0];
    for (int i = 1; i < L; ++i) maxScore = std::max(maxScore, scores[static_cast<std::size_t>(i)]);
    double denom = 0.0;
    for (int i = 0; i < L; ++i) {
        scores[static_cast<std::size_t>(i)] = std::exp(scores[static_cast<std::size_t>(i)] - maxScore);
        denom += scores[static_cast<std::size_t>(i)];
    }
    std::vector<double> probs(static_cast<std::size_t>(L), 0.0);
    for (int i = 0; i < L; ++i) probs[static_cast<std::size_t>(i)] = scores[static_cast<std::size_t>(i)] / denom;

    std::vector<double> out(static_cast<std::size_t>(d), 0.0);
    for (int i = 0; i < L; ++i) {
        for (int j = 0; j < d; ++j) {
            out[static_cast<std::size_t>(j)] +=
                probs[static_cast<std::size_t>(i)] * vals[static_cast<std::size_t>(i) * d + j];
        }
    }

    int workers = 0, tasks = 0;
    std::cin >> workers >> tasks;
    std::vector<long long> durations(static_cast<std::size_t>(tasks));
    for (long long& v : durations) std::cin >> v;
    std::vector<long long> loads(static_cast<std::size_t>(workers), 0);
    for (int t = 0; t < tasks; ++t) {
        int best = 0;
        for (int w = 1; w < workers; ++w) {
            if (loads[static_cast<std::size_t>(w)] < loads[static_cast<std::size_t>(best)]) best = w;
        }
        loads[static_cast<std::size_t>(best)] += durations[static_cast<std::size_t>(t)];
    }
    long long makespan = 0;
    for (long long v : loads) makespan = std::max(makespan, v);

    int n = 0;
    std::cin >> n;
    std::vector<double> base(static_cast<std::size_t>(n));
    for (double& v : base) std::cin >> v;
    std::vector<double> cand(static_cast<std::size_t>(n));
    for (double& v : cand) std::cin >> v;
    double maxAbs = 0.0;
    double maxRel = 0.0;
    int mismatch = 0;
    for (int i = 0; i < n; ++i) {
        const double a = cand[static_cast<std::size_t>(i)];
        const double b = base[static_cast<std::size_t>(i)];
        const double diff = std::abs(a - b);
        maxAbs = std::max(maxAbs, diff);
        maxRel = std::max(maxRel, diff / std::max(std::abs(b), 1e-6));
        if (diff > 1e-3 + 1e-2 * std::abs(b)) ++mismatch;
    }

    const long long flops = 4LL * L * d;
    const long long bytes = 4LL * (2LL * d + 2LL * L * d);
    const double ai = static_cast<double>(flops) / static_cast<double>(bytes);
    const double ridge = peakG / peakB;
    const bool computeBound = ai >= ridge;
    const double latencyUs =
        std::max(static_cast<double>(flops) / (peakG * 1e9), static_cast<double>(bytes) / (peakB * 1e9)) * 1e6;

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "attn:";
    for (double v : out) std::cout << ' ' << v;
    std::cout << '\\n';
    std::cout << "argmax: " << argmax << '\\n';
    std::cout << "cache_len: " << L << '\\n';
    std::cout << "arena_peak: " << peak << '\\n';
    std::cout << "arena_waste: " << (peak - maxLive) << '\\n';
    std::cout << "arena_offsets:";
    for (long long off : allocOffsets) std::cout << ' ' << off;
    std::cout << '\\n';
    std::cout << "loads:";
    for (long long v : loads) std::cout << ' ' << v;
    std::cout << '\\n';
    std::cout << "makespan: " << makespan << '\\n';
    std::cout << "tolerance: max_abs=" << maxAbs << " max_rel=" << maxRel << " mismatch=" << mismatch << '\\n';
    std::cout << std::setprecision(3);
    std::cout << "roofline: ai=" << ai << " bound=" << (computeBound ? "compute" : "memory")
              << " latency_us=" << latencyUs << '\\n';
    return 0;
}
`,
      hint: "注意力先算分数再减最大值，否则 exp 会溢出；argmax 用严格大于判断。arena 的对齐向上取整，释放要插回有序链表并合并左右相邻块，waste 用的是原始 size 而不是对齐后大小。线程池每轮用严格小于找最小负载，保证并列时取小编号。容差分母要夹一个 1e-6，roofline 的时间用秒算完再乘 1e6。",
      success: "你已经能独立解释一次 decode 步的时间与空间去向，并把数值正确性和硬件上限放在同一张账单上。下一步可以把三个项目串起来：算子库提供 kernel，图编译器给出调度与内存，运行时负责执行与观测。",
      tests: [
        {
          name: "KV cache 注意力与 arena 复用",
          stdin: "4 3\n1 0 -1 2\n1 0 0 0 0 1 0 0 0 0 1 0\n1 2 3 4 -1 0 1 0 0.5 0.5 0.5 0.5\n100 50\n2048 5\na 128 64\na 256 64\nf 0\na 256 64\na 64 32\n2 5\n3 5 2 4 1\n4\n1 2 3 4\n1.5 2.0 3.0005 4.0\n",
          expected: "attn: 0.292446 1.106123 1.919799 2.119083\nargmax: 0\ncache_len: 3\narena_peak: 640\narena_waste: 64\narena_offsets: 0 128 384 0\nloads: 9 6\nmakespan: 9\ntolerance: max_abs=0.500000 max_rel=0.500000 mismatch=1\nroofline: ai=0.375 bound=memory latency_us=0.003\n",
        },
        {
          name: "对齐、碎片与三 worker",
          stdin: "6 2\n0.5 -0.5 0.25 0.75 -0.25 1.0\n1 0 0 0 0 0 0 1 0 0 0 0\n0.1 0.2 0.3 0.4 0.5 0.6 0.6 0.5 0.4 0.3 0.2 0.1\n2 100\n4096 6\na 512 128\na 100 64\na 300 128\nf 1\na 64 32\nf 2\n3 6\n4 4 3 2 6 1\n3\n1 1 1\n1 1.0002 1.01\n",
          expected: "attn: 0.299666 0.319800 0.339933 0.360067 0.380200 0.400334\nargmax: 0\ncache_len: 2\narena_peak: 1024\narena_waste: 112\narena_offsets: 0 512 640 512\nloads: 10 5 5\nmakespan: 10\ntolerance: max_abs=0.010000 max_rel=0.010000 mismatch=0\nroofline: ai=0.333 bound=compute latency_us=0.024\n",
        },
        {
          name: "负分数与释放合并",
          stdin: "2 5\n2 -1\n1 0 0 1 -1 0 0.5 0.5 0 2\n1 1 -1 0 0.5 0.5 2 -2 0.25 0.75\n80 32\n1024 6\na 100 16\na 100 32\na 200 64\nf 0\nf 1\na 150 64\n2 4\n7 1 3 5\n5\n0.1 0.2 0.3 0.4 0.5\n0.1 0.2 0.3 0.4 0.5\n",
          expected: "attn: 1.020576 0.240753\nargmax: 0\ncache_len: 5\narena_peak: 704\narena_waste: 304\narena_offsets: 0 128 256 512\nloads: 7 9\nmakespan: 9\ntolerance: max_abs=0.000000 max_rel=0.000000 mismatch=0\nroofline: ai=0.417 bound=memory latency_us=0.003\n",
        },
        {
          name: "容差为零与固定峰值",
          stdin: "3 4\n1.5 -2.0 0.5\n1 0 0 0 1 0 0 0 1 -1 -1 -1\n1 2 3 4 5 6 7 8 9 10 11 12\n1 200\n512 6\na 64 64\nf 0\na 64 64\na 128 64\nf 1\na 32 32\n4 7\n2 2 2 2 2 2 2\n4\n1 2 3 4\n1 2 3 4\n",
          expected: "attn: 4.571216 5.571216 6.571216\nargmax: 0\ncache_len: 4\narena_peak: 192\narena_waste: 0\narena_offsets: 0 0 64 0\nloads: 4 4 4 2\nmakespan: 4\ntolerance: max_abs=0.000000 max_rel=0.000000 mismatch=0\nroofline: ai=0.400 bound=compute latency_us=0.048\n",
        },
        {
          name: "长序列与越界统计",
          stdin: "8 6\n0.1 -0.2 0.3 -0.4 0.5 -0.6 0.7 -0.8\n1 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 1 0 0\n0.1 0.2 0.3 0.4 0.5 0.6 0.7 0.8 0.9 1.0 1.1 1.2 1.3 1.4 1.5 1.6 1.7 1.8 1.9 2.0 2.1 2.2 2.3 2.4 2.5 2.6 2.7 2.8 2.9 3.0 3.1 3.2 3.3 3.4 3.5 3.6 3.7 3.8 3.9 4.0 4.1 4.2 4.3 4.4 4.5 4.6 4.7 4.8\n200 80\n8192 4\na 1000 256\na 600 128\nf 0\na 500 128\n3 9\n5 2 8 1 4 7 3 6 2\n6\n0.5 1.0 1.5 2.0 2.5 3.0\n0.5 1.0001 1.52 2.0 2.5002 2.96\n",
          expected: "attn: 2.060032 2.160032 2.260032 2.360032 2.460032 2.560032 2.660032 2.760032\nargmax: 4\ncache_len: 6\narena_peak: 1664\narena_waste: 64\narena_offsets: 0 1024 0\nloads: 12 12 14\nmakespan: 14\ntolerance: max_abs=0.040000 max_rel=0.013333 mismatch=2\nroofline: ai=0.429 bound=memory latency_us=0.006\n",
        },
      ],
    },
  },
];
