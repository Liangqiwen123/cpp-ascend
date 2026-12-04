export const CAPSTONE_LESSONS = [
  {
    id: "capstone-text-index",
    trackId: "capstone",
    order: 33,
    chapter: "33 / 综合挑战",
    title: "挑战一：文本索引与 Top-K 检索",
    subtitle: "把容器、算法、排序与复杂度决策放进一个真实的小型检索引擎。",
    difficulty: 3,
    minutes: 35,
    tags: ["STL", "hash", "top-k", "sort"],
    objectives: [
      "设计词频统计的数据结构",
      "实现稳定的 Top-K 排序规则",
      "分析哈希与排序的复杂度",
    ],
    concepts: [
      {
        type: "p",
        text: "倒排索引的基本单位是“词 → 出现位置/计数”。真实搜索引擎还会保存文档 ID、位置、权重和压缩编码。这个挑战先从最核心的 Top-K 词频开始：读取全部词条，统计频次，再按“频次降序、字典序升序”返回前 K 个。",
      },
      {
        type: "code",
        title: "Top-K 的两种思路",
        code: `// 全排序：实现简单，O(U log U)
std::sort(items.begin(), items.end(), comparator);
print first K

// 小顶堆：O(U log K)，适合 K 远小于 U
std::priority_queue<Item, std::vector<Item>, Cmp> heap;
for (item : items) {
    heap.push(item);
    if (heap.size() > K) heap.pop();
}`,
      },
      {
        type: "p",
        text: "比较器必须满足严格弱序：不可出现 comp(a,b) 和 comp(b,a) 同时为真，也不可把相等元素判成小于。词频相同按字典序升序，是让结果稳定、可复现的关键。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先保证正确，再谈堆优化",
        text: "这个挑战的数据规模不大，全排序足够清晰。真正需要低延迟时，再替换为固定大小的小顶堆；优化前先确认 K 与唯一词数量的比例。",
      },
      {
        type: "p",
        text: "工程里的检索还要考虑大小写归一、标点切分、停用词、UTF-8、增量更新和持久化。先把单次离线统计做对，再逐步增加这些维度。",
      },
    ],
    exercise: {
      title: "词频 Top-K",
      brief:
        "读取 n 个单词与整数 k，输出出现次数最多的前 k 个词。次数相同按字典序升序。",
      requirements: [
        "读取 n、n 个单词、k",
        "统计每个单词出现次数，保持大小写敏感",
        "按次数降序、单词字典序升序排序",
        "输出 word count 每行一个；若 k 大于唯一词数则全部输出",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::unordered_map<std::string, int> frequency;
    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        ++frequency[word];
    }
    int k = 0;
    std::cin >> k;

    // TODO: 排序并输出前 k 个
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::unordered_map<std::string, int> frequency;
    for (int i = 0; i < n; ++i) {
        std::string word;
        std::cin >> word;
        ++frequency[word];
    }
    int k = 0;
    std::cin >> k;

    std::vector<std::pair<std::string, int>> items(frequency.begin(), frequency.end());
    std::sort(items.begin(), items.end(), [](const auto& a, const auto& b) {
        if (a.second != b.second) return a.second > b.second;
        return a.first < b.first;
    });

    const int limit = std::min<int>(k, static_cast<int>(items.size()));
    for (int i = 0; i < limit; ++i) {
        std::cout << items[i].first << ' ' << items[i].second << '\\n';
    }
    return 0;
}`,
      hint: "unordered_map 的遍历顺序不确定，必须显式排序。比较器先比次数降序，次数相同再比字符串升序。",
      success: "你完成了一个可复现的检索排序。下一关把矩阵乘法、Bias 与 ReLU 融合进同一条流水线。",
      tests: [
        {
          name: "常见词频",
          stdin: "6\napple banana apple cherry banana apple\n2\n",
          expected: "apple 3\nbanana 2\n",
        },
        {
          name: "全部相同频次",
          stdin: "5\na b c d e\n3\n",
          expected: "a 1\nb 1\nc 1\n",
        },
        {
          name: "K 大于唯一词数",
          stdin: "4\nzz aa zz aa\n5\n",
          expected: "aa 2\nzz 2\n",
        },
      ],
    },
  },
  {
    id: "capstone-fused-gemm",
    trackId: "capstone",
    order: 34,
    chapter: "34 / 综合挑战",
    title: "挑战二：融合 GEMM、Bias 与 ReLU",
    subtitle: "把三个算子压进一条循环，输出可验证的统计结果。",
    difficulty: 3,
    minutes: 40,
    tags: ["GEMM", "fusion", "ReLU", "checksum"],
    objectives: [
      "实现矩阵乘法并融合逐元素 epilogue",
      "避免中间矩阵的额外读写",
      "用校验和与稀疏度验证结果",
    ],
    concepts: [
      {
        type: "p",
        text: "在推理图里，GEMM 后面经常紧跟 Bias 和 ReLU。如果分开实现，需要把整个输出矩阵写入内存再读回。融合后，矩阵乘的每个结果在写回前直接加偏置、做 ReLU，只写一次最终结果。",
      },
      {
        type: "code",
        title: "融合 epilogue",
        code: `for (int i = 0; i < n; ++i) {
    for (int j = 0; j < n; ++j) {
        int acc = 0;
        for (int k = 0; k < n; ++k)
            acc += A[i][k] * B[k][j];

        acc += bias[i];
        C[i][j] = std::max(0, acc);
    }
}`,
      },
      {
        type: "p",
        text: "融合的收益取决于中间张量的大小和算子链长度。对于小矩阵，函数调用与循环开销可能比内存带宽更显著；对于大模型，减少一次 N×M 读写往往非常划算。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "融合不能改变语义",
        text: "Bias 的广播维度、ReLU 的阈值、累加精度和饱和行为都必须与原始图一致。优化后至少用一组逐算子参考结果做数值对拍。",
      },
      {
        type: "p",
        text: "真实高性能实现还会做分块、打包、寄存器累加和多线程。这个挑战先聚焦“融合后的输出与统计”，把正确性基线建立起来。",
      },
    ],
    exercise: {
      title: "计算融合后的矩阵",
      brief:
        "读取 n×n 矩阵 A、B 与长度 n 的 bias，计算 C = max(0, A×B + bias)，输出矩阵、校验和与非零元素个数。",
      requirements: [
        "读取 n，再读取 A、B 各 n×n 个整数，以及 n 个 bias",
        "先完成矩阵乘法，再加 bias[i]，最后 ReLU",
        "按行输出 C，元素空格分隔",
        "输出 checksum: 所有 C 元素之和，non_zero: 严格大于 0 的个数",
      ],
      starter: `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> A(n * n), B(n * n), bias(n);
    for (int& value : A) std::cin >> value;
    for (int& value : B) std::cin >> value;
    for (int& value : bias) std::cin >> value;

    std::vector<int> C(n * n, 0);
    long long checksum = 0;
    int nonZero = 0;

    // TODO: 融合计算

    // TODO: 输出
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> A(n * n), B(n * n), bias(n);
    for (int& value : A) std::cin >> value;
    for (int& value : B) std::cin >> value;
    for (int& value : bias) std::cin >> value;

    std::vector<int> C(n * n, 0);
    long long checksum = 0;
    int nonZero = 0;

    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            long long acc = 0;
            for (int k = 0; k < n; ++k) {
                acc += static_cast<long long>(A[i * n + k]) * B[k * n + j];
            }
            acc += bias[i];
            C[i * n + j] = static_cast<int>(std::max<long long>(0, acc));
            checksum += C[i * n + j];
            if (C[i * n + j] > 0) ++nonZero;
        }
    }

    std::cout << "C:\\n";
    for (int i = 0; i < n; ++i) {
        for (int j = 0; j < n; ++j) {
            if (j) std::cout << ' ';
            std::cout << C[i * n + j];
        }
        std::cout << '\\n';
    }
    std::cout << "checksum: " << checksum << '\\n';
    std::cout << "non_zero: " << nonZero << '\\n';
    return 0;
}`,
      hint: "bias 的下标是输出行 i，不是列 j。用 long long 做累加，再 max(0, acc)，最后统一统计 checksum 与 nonZero。",
      success: "你已经完成一条融合算子。下一关把量化、反量化与分类决策串成端到端推理。",
      tests: [
        {
          name: "带 Bias 与 ReLU",
          stdin: "2\n1 2 3 4\n1 0 0 1\n-1 2\n",
          expected: "C:\n0 1\n5 6\nchecksum: 12\nnon_zero: 3\n",
        },
        {
          name: "全部被 ReLU 截断",
          stdin: "2\n1 0 0 1\n1 1 1 1\n-1 -1\n",
          expected: "C:\n0 0\n0 0\nchecksum: 0\nnon_zero: 0\n",
        },
        {
          name: "单元素",
          stdin: "1\n2\n3\n-1\n",
          expected: "C:\n5\nchecksum: 5\nnon_zero: 1\n",
        },
      ],
    },
  },
  {
    id: "capstone-quant-infer",
    trackId: "capstone",
    order: 35,
    chapter: "35 / 综合挑战",
    title: "挑战三：量化推理与分类输出",
    subtitle: "从 int8 输入、int8 权重到 argmax，完成一条可验证的端侧推理链。",
    difficulty: 3,
    minutes: 40,
    tags: ["quantization", "FC", "argmax", "requantization"],
    objectives: [
      "实现 int8 × int8 → int32 的累加",
      "正确处理 requantization 与饱和",
      "从反量化结果中选出分类",
    ],
    concepts: [
      {
        type: "p",
        text: "量化全连接层的输入和权重都是 int8，累加器使用 int32。偏置通常预先量化到累加器所在的数值域，最后再用 multiplier = in_scale × weight_scale / out_scale 做 requantization。",
      },
      {
        type: "code",
        title: "从累加到分类",
        code: `int32_t acc = bias[o];
for (int i = 0; i < 4; ++i)
    acc += x[i] * w[o][i];

int q = clamp(llround(acc * multiplier), -128, 127);
double deq = q * out_scale;

// argmax：并列时保留更早的类别
if (deq > best) { best = deq; best_index = o; }`,
      },
      {
        type: "p",
        text: "分类模型通常不需要对 argmax 做反量化，因为 scale 是正数，量化值的排序与浮点排序一致。但输出概率、阈值或调试信息时仍然需要反量化。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "饱和发生在哪里",
        text: "如果先截断 int32 再乘 multiplier，可能已经丢失信息；正确顺序是先做宽位乘法/浮点 requantization，再 clamp 到 int8 范围。",
      },
      {
        type: "p",
        text: "端到端验证要同时看分类结果与数值输出。一个只在 argmax 上正确的实现，可能掩盖某些类别分数完全错误的问题。",
      },
    ],
    exercise: {
      title: "量化全连接层与 argmax",
      brief:
        "实现 4 输入、3 输出的量化全连接层，输出量化结果、反量化结果、最大类别索引与最大分数。",
      requirements: [
        "第一行读取 in_scale、w_scale、out_scale",
        "随后读取 4 个输入、12 个权重（按输出行优先）、3 个 int32 偏置",
        "acc = bias + Σ x[i] * w[o][i]",
        "q = clamp(round(acc * in_scale * w_scale / out_scale), -128, 127)",
        "输出 q、deq（三位小数）、argmax、max（三位小数）四行",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    double in_scale = 0.0, w_scale = 0.0, out_scale = 0.0;
    std::cin >> in_scale >> w_scale >> out_scale;
    std::vector<int> x(4), weights(12);
    for (int& value : x) std::cin >> value;
    for (int& value : weights) std::cin >> value;
    std::vector<std::int32_t> bias(3);
    for (std::int32_t& value : bias) std::cin >> value;

    // TODO: 计算 q 与 deq，再选择 argmax
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    double in_scale = 0.0, w_scale = 0.0, out_scale = 0.0;
    std::cin >> in_scale >> w_scale >> out_scale;
    std::vector<int> x(4), weights(12);
    for (int& value : x) std::cin >> value;
    for (int& value : weights) std::cin >> value;
    std::vector<std::int32_t> bias(3);
    for (std::int32_t& value : bias) std::cin >> value;

    const double multiplier = in_scale * w_scale / out_scale;
    std::vector<int> q(3);
    std::vector<double> deq(3);
    for (int o = 0; o < 3; ++o) {
        std::int32_t acc = bias[o];
        for (int i = 0; i < 4; ++i) acc += x[i] * weights[o * 4 + i];
        const long long rounded = std::llround(acc * multiplier);
        q[o] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));
        deq[o] = q[o] * out_scale;
    }

    int bestIndex = 0;
    for (int i = 1; i < 3; ++i) {
        if (deq[i] > deq[bestIndex]) bestIndex = i;
    }

    std::cout << "q:";
    for (int value : q) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "deq:";
    for (double value : deq) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "argmax: " << bestIndex << '\\n';
    std::cout << "max: " << deq[bestIndex] << '\\n';
    return 0;
}`,
      hint: "先算 multiplier，再对每个输出通道独立累加。argmax 从 0 开始，只有严格更大才更新，这样并列时自然保留更早类别。",
      success: "你完成了端到端量化推理。最后一关回到系统层：把节布局、符号表和链接过程拼成一个迷你链接器。",
      tests: [
        {
          name: "单位 scale",
          stdin: "1 1 1\n10 20 30 40\n1 1 1 1\n1 0 -1 0\n0 1 0 -1\n5 0 -10\n",
          expected: "q: 105 -20 -30\ndeq: 105.000 -20.000 -30.000\nargmax: 0\nmax: 105.000\n",
        },
        {
          name: "缩放与偏置",
          stdin: "0.5 0.25 0.5\n10 -20 30 -40\n2 2 2 2\n1 0 0 -1\n-1 1 -1 1\n0 10 -8\n",
          expected: "q: -10 15 -27\ndeq: -5.000 7.500 -13.500\nargmax: 1\nmax: 7.500\n",
        },
        {
          name: "全部饱和",
          stdin: "1 1 0.1\n100 100 100 100\n1 1 1 1\n1 1 1 1\n1 1 1 1\n0 0 0\n",
          expected: "q: 127 127 127\ndeq: 12.700 12.700 12.700\nargmax: 0\nmax: 12.700\n",
        },
      ],
    },
  },
  {
    id: "capstone-mini-linker",
    trackId: "capstone",
    order: 36,
    chapter: "36 / 综合挑战",
    title: "挑战四：写一个迷你链接器",
    subtitle: "把节布局、符号地址和查询解析组合起来，完成一次可观察的链接。",
    difficulty: 3,
    minutes: 45,
    tags: ["linker", "ELF", "symbol", "layout"],
    objectives: [
      "按对齐规则布局多个节",
      "把节内偏移换算成符号虚拟地址",
      "实现符号查询与错误处理",
    ],
    concepts: [
      {
        type: "p",
        text: "链接器的核心工作可以抽象成三步：合并/布局节，给每个符号分配最终地址，修正引用。这个挑战实现前两步：先根据节大小与对齐计算基址，再把 (section, offset) 转成虚拟地址。",
      },
      {
        type: "code",
        title: "符号地址 = 模块基址 + 节偏移 + 符号内偏移",
        code: `layout:
  cursor = 0
  for section in input order:
      cursor = align_up(cursor, section.align)
      section.start = cursor
      cursor += section.size

symbol address:
  base + section.start + symbol.offset`,
      },
      {
        type: "p",
        text: "真实链接器还要处理重定位、符号可见性、弱符号、垃圾回收、合并字符串表与调试信息。先把这个最小模型写对，再去读 `ld` 的 map 文件，会发现结构非常熟悉。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "未知符号不是崩溃",
        text: "查询不存在的符号时输出 ?，而不是抛异常或打印未初始化内存。工具链处理损坏输入时的稳健性，和正常路径同样重要。",
      },
      {
        type: "p",
        text: "链接结果必须可复现：同样的输入顺序、对齐和基址应得到同样的地址。输入顺序本身就是布局协议的一部分。",
      },
    ],
    exercise: {
      title: "计算符号最终地址",
      brief:
        "读取模块基址、节布局、符号表与查询列表，输出每个符号的最终虚拟地址。",
      requirements: [
        "第一行读取十六进制 base 与节数 n",
        "随后 n 行读取 name size align，按输入顺序布局",
        "读取符号数 m，随后 m 行读取 symbol section offset",
        "读取 q 与 q 个符号名，输出 name: 0x地址；未知输出 name: ?",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>
#include <cstdint>

struct Section {
    std::uint64_t size = 0;
    std::uint64_t align = 1;
    std::uint64_t start = 0;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

int main() {
    std::string baseText;
    int n = 0;
    std::cin >> baseText >> n;
    const std::uint64_t base = parseHex(baseText);
    std::unordered_map<std::string, Section> sections;

    // TODO: 布局节
    // TODO: 读取符号并计算地址
    // TODO: 回答查询
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>
#include <cstdint>

struct Section {
    std::uint64_t size = 0;
    std::uint64_t align = 1;
    std::uint64_t start = 0;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    if (alignment <= 1) return value;
    return (value + alignment - 1) / alignment * alignment;
}

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << std::uppercase << value << std::dec;
}

int main() {
    std::string baseText;
    int n = 0;
    std::cin >> baseText >> n;
    const std::uint64_t base = parseHex(baseText);
    std::unordered_map<std::string, Section> sections;
    std::vector<std::string> sectionOrder;
    std::uint64_t cursor = 0;

    for (int i = 0; i < n; ++i) {
        std::string name;
        std::uint64_t size = 0, align = 1;
        std::cin >> name >> size >> align;
        cursor = alignUp(cursor, align);
        sections[name] = {size, align, cursor};
        sectionOrder.push_back(name);
        cursor += size;
    }

    int m = 0;
    std::cin >> m;
    std::unordered_map<std::string, std::uint64_t> symbolAddresses;
    for (int i = 0; i < m; ++i) {
        std::string name, sectionName, offsetText;
        std::cin >> name >> sectionName >> offsetText;
        const auto it = sections.find(sectionName);
        if (it == sections.end()) continue;
        symbolAddresses[name] = base + it->second.start + parseHex(offsetText);
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string name;
        std::cin >> name;
        std::cout << name << ": ";
        const auto it = symbolAddresses.find(name);
        if (it == symbolAddresses.end()) {
            std::cout << '?';
        } else {
            printHex(it->second);
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "先按输入顺序布局节，记下每个节的 start；符号地址用 base + section.start + offset。输出时所有地址统一 0x 大写十六进制。",
      success: "你完成了从源码到二进制的最后一块拼图。现在可以回到任意一关，重新审视那些曾经“会背但不会解释”的细节。",
      tests: [
        {
          name: "两个节与三个符号",
          stdin: "0x400000 2\n.text 100 16\n.data 24 8\n3\nmain .text 0\nfoo .text 0x20\nx .data 8\n3\nmain foo x\n",
          expected: "main: 0x400000\nfoo: 0x400020\nx: 0x400070\n",
        },
        {
          name: "紧凑布局",
          stdin: "0x1000 2\n.text 16 4\n.data 8 8\n3\na .text 0\nb .text 8\nc .data 0\n3\na b c\n",
          expected: "a: 0x1000\nb: 0x1008\nc: 0x1010\n",
        },
        {
          name: "未知符号",
          stdin: "0x0 1\n.text 8 1\n1\nmain .text 0\n2\nmain nope\n",
          expected: "main: 0x0\nnope: ?\n",
        },
      ],
    },
  },
];
