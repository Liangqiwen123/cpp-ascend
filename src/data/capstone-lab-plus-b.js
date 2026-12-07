// 综合挑战补充课时 B：系统与边界 / 端到端
// 纯 C++20 stdin/stdout，示例与习题均可直接交给 Native Lab 编译器运行。

export const CAPSTONE_LAB_PLUS_B_LESSONS = [
  {
    id: "capstone-quant-softmax",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "量化 Softmax：温度、稳定性与 int8 输出",
    subtitle: "从减最大值到概率量化，把分类头最容易翻车的一段写成可验证的代码。",
    difficulty: 3,
    minutes: 40,
    tags: ["softmax", "quantization", "temperature", "stability"],
    objectives: [
      "写出减最大值的稳定 Softmax，并说明它为什么不改变结果",
      "实现温度缩放，解释温度对分布尖锐程度的影响",
      "把概率量化到 int8，正确处理四舍五入与饱和",
      "用固定小数位输出完成数值对拍",
    ],
    concepts: [
      {
        type: "p",
        text: "分类头的最后一步通常是把 logits 变成概率。端侧模型的 logits 常以 int8 存放，并附带一个反量化尺度 scale；Softmax 本身仍用浮点计算，算完再把概率量化回 int8，交给上层做 top-k、阈值判断或置信度展示。这条链路很短，却集中了三个典型问题：数值稳定性、温度参数与量化饱和。",
      },
      {
        type: "code",
        title: "稳定 Softmax 的骨架",
        code: `std::vector<double> deq(n);
for (int i = 0; i < n; ++i) deq[i] = q[i] * scale;

const double peak = *std::max_element(deq.begin(), deq.end());
double sum = 0.0;
for (int i = 0; i < n; ++i) {
    p[i] = std::exp((deq[i] - peak) / temperature);
    sum += p[i];
}
for (int i = 0; i < n; ++i) {
    p[i] /= sum;
    z[i] = clamp(llround(p[i] / out_scale), -128, 127);
}`,
      },
      {
        type: "p",
        text: "先减最大值是 Softmax 的标准写法。数学上分子分母同乘一个常数不改变结果，所以减去 peak 不改变分布；工程上它把指数参数压到零或负数，避免 exp 在大 logits 上溢出成 inf。int8 logits 的范围只有 -128 到 127，看似不会溢出，但反量化后的尺度可能很大，而且同一段代码还要服务浮点模型与调试路径，稳定性没有理由只做一半。温度则写在分母上：T 小于 1 时分布变尖，T 大于 1 时分布变平，T 必须严格为正。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "温度不是随便调的旋钮",
        text: "温度会改变概率、置信度阈值与 top-k 的结果，因此它必须作为模型配置的一部分固定下来。训练时用过的温度、部署时写的温度、量化校准用的温度三者不一致，是最难排查的一类精度回归。",
      },
      {
        type: "p",
        text: "概率量化要选好 out_scale。量化公式是 round(p / out_scale)，再截断到 int8 范围。概率非负，实际只会撞到 127 这个上限；而小于半个 out_scale 的概率会被四舍五入成 0。out_scale 取 0.004 时，分辨率约为千分之四，绝大多数类别的概率都会被压成 0；取 0.001 时能保留更多细节，但高置信样本会饱和到 127。量化后的概率不再和为 1，这是可以接受的，因为下游通常只关心排序与阈值。",
      },
      {
        type: "table",
        headers: ["out_scale", "分辨率", "典型现象"],
        rows: [
          ["0.001", "约 0.1%", "高置信样本饱和到 127，低概率仍可分辨"],
          ["0.004", "约 0.4%", "中等概率被压成 0，排序基本保留"],
          ["0.01", "约 1%", "只剩 top-1 有意义，适合只做分类的场景"],
        ],
      },
      {
        type: "p",
        text: "argmax 不必等量化完成：反量化尺度是正数，量化值的偏序与浮点值一致。但比较时建议直接用双精度概率，避免把两个接近的类别量化成同一个整数后，靠浮点误差决定胜负。更新条件用严格大于，并列时保留更早的类别，这样同一份输入永远给出同一个下标。",
      },
    ],
    deepDive: [
      { type: "h", text: "exp 的成本与近似" },
      {
        type: "p",
        text: "在手机上，exp 往往比一次乘加贵一个数量级。端侧推理引擎常见的做法是把 (x - peak) / T 量化到固定的定点区间，再用 256 项查找表加线性插值近似 exp，误差控制在万分之一量级。近似会改变概率的末位，因此测试不能逐位比较浮点输出，而要约定容差，或者像本挑战一样直接比较量化后的整数与固定小数位的结果。",
      },
      {
        type: "code",
        title: "查找表近似的结构",
        code: `// x 落在 [-8, 0]，映射到 0..255 的表下标
int index = static_cast<int>(-x * 32.0);
index = std::clamp(index, 0, 255);
double approx = table[index];   // table[i] ≈ exp(-i / 32.0)
// 更精细时在相邻两项之间做线性插值`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "量化会放大尾部的差异",
        text: "Softmax 之后再做 int8 量化，会把大量小概率直接归零。如果业务依赖 top-3 或置信度阈值，必须确认这些量在量化域里仍然可分辨；否则应当在浮点域完成筛选，只把最终结果量化输出。",
      },
      {
        type: "p",
        text: "还有一个容易被忽略的边界：n 等于 1 时概率恒为 1，减最大值与归一化都退化成常数操作，实现必须照样走完整流程，不能因为只有一项就跳过 clamp。输入全相等时所有概率相同，argmax 应稳定返回 0。把这些退化情形写进测试，比在线上遇到再补要便宜得多。",
      },
    ],
    quiz: [
      {
        q: "Softmax 计算前先减去最大 logit，最主要的作用是？",
        options: [
          "让概率和严格等于 1",
          "把指数参数压到零或负数，避免 exp 溢出，且不改变结果",
          "把 logits 转成 int8",
          "消除温度参数的影响",
        ],
        answer: 1,
        explanation:
          "分子分母同乘 exp(-peak) 不改变比值，因此结果是等价的；真正的收益是 exp 的输入不再是大正数，浮点溢出与精度损失都被压住。",
      },
      {
        q: "out_scale 取 0.004 时，概率 0.0015 量化后的值是？",
        options: ["0", "1", "127", "0.0015"],
        answer: 0,
        explanation:
          "0.0015 / 0.004 = 0.375，四舍五入为 0。小于半个 out_scale 的概率在量化域里无法表示，会被压成 0，这正是量化 Softmax 尾部信息丢失的来源。",
      },
    ],
    interview: [
      {
        q: "线上出现「同一张图两次分类结果不同」，你会先怀疑 Softmax 的哪里？",
        a: "先确认 logits 是否来自非确定性来源，例如未固定的并行归约顺序或未初始化的缓冲区；再检查 Softmax 里是否用了未定义行为，比如空 vector 上调用 max_element。若两者都排除，就对比温度与量化尺度是否在两条路径上取值不同，最后用固定输入做逐层对拍，把差异定位到具体算子。",
      },
      {
        q: "量化 Softmax 与浮点 Softmax 该如何做数值测试？",
        a: "分两层验证：浮点层比较概率的最大绝对误差与 argmax 是否一致；量化层比较整数值与饱和计数，并单独构造恰好落在 0.5 个量化步长附近的输入，确认舍入方向稳定。测试数据要覆盖全相等、单元素、极端温度与高置信饱和四类边界。",
      },
    ],
    exercise: {
      title: "量化 Softmax 与温度缩放",
      brief:
        "读取 int8 logits、反量化尺度、温度与输出尺度，计算稳定 Softmax，输出概率、量化结果、概率和与 argmax。",
      requirements: [
        "第一行读取 n、scale、temperature、out_scale",
        "第二行读取 n 个 int8 logits，反量化为 q * scale",
        "减去最大值后按温度求 exp，归一化得到概率",
        "量化：round(p / out_scale)，再 clamp 到 [-128, 127]",
        "输出 probs（六位小数）、quant、sum（六位小数）、argmax 四行",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    double scale = 0.0, temperature = 1.0, outScale = 1.0;
    if (!(std::cin >> n >> scale >> temperature >> outScale)) return 0;
    std::vector<int> q(n);
    for (int& value : q) std::cin >> value;

    std::vector<double> probs(n, 0.0);
    // TODO: 反量化、减最大值、按温度求 exp、归一化
    // TODO: 量化到 int8 并选择 argmax
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>

int main() {
    int n = 0;
    double scale = 0.0, temperature = 1.0, outScale = 1.0;
    if (!(std::cin >> n >> scale >> temperature >> outScale)) return 0;
    if (n <= 0) return 0;

    std::vector<int> q(n);
    for (int& value : q) std::cin >> value;

    std::vector<double> deq(n);
    for (int i = 0; i < n; ++i) deq[i] = q[i] * scale;

    const double peak = *std::max_element(deq.begin(), deq.end());
    std::vector<double> probs(n, 0.0);
    double expSum = 0.0;
    for (int i = 0; i < n; ++i) {
        probs[i] = std::exp((deq[i] - peak) / temperature);
        expSum += probs[i];
    }
    for (int i = 0; i < n; ++i) probs[i] /= expSum;

    std::vector<int> z(n);
    for (int i = 0; i < n; ++i) {
        const long long rounded = std::llround(probs[i] / outScale);
        z[i] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));
    }

    int best = 0;
    for (int i = 1; i < n; ++i) {
        if (probs[i] > probs[best]) best = i;
    }

    double total = 0.0;
    for (double value : probs) total += value;

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "probs:";
    for (double value : probs) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "quant:";
    for (int value : z) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "sum: " << total << '\\n';
    std::cout << "argmax: " << best << '\\n';
    return 0;
}`,
      hint: "先把 logits 反量化成 double，再整体减最大值；expSum 只能用于归一化，不要把它当成最终的概率和打印。量化前先做除法再做 llround，最后才 clamp。",
      success: "你完成了一个数值稳定的分类头。下一关把常量折叠与死代码消除放进同一张图，看看优化器如何在不改变语义的前提下减少节点。",
      tests: [
        {
          name: "四分类常规输入",
          stdin: "4 1 1 0.01\n0 1 2 3\n",
          expected:
            "probs: 0.032059 0.087144 0.236883 0.643914\nquant: 3 9 24 64\nsum: 1.000000\nargmax: 3\n",
        },
        {
          name: "全相等与并列",
          stdin: "3 2 1 0.5\n5 5 5\n",
          expected:
            "probs: 0.333333 0.333333 0.333333\nquant: 1 1 1\nsum: 1.000000\nargmax: 0\n",
        },
        {
          name: "低温与饱和",
          stdin: "3 1 0.2 0.001\n10 9 8\n",
          expected:
            "probs: 0.993262 0.006693 0.000045\nquant: 127 7 0\nsum: 1.000000\nargmax: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-graph-opt",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "图优化：常量折叠与死代码消除",
    subtitle: "在不改变语义的前提下，把整棵常量子树换成数字，再把输出到不了的分支删掉。",
    difficulty: 3,
    minutes: 40,
    tags: ["graph", "constant-folding", "DCE", "optimizer"],
    objectives: [
      "用拓扑序完成常量性传播与常量折叠",
      "从输出反向求活跃节点并统计可删除数量",
      "区分编译期已知与运行时输入两类节点",
      "说明折叠与死代码消除的先后顺序为何影响统计口径",
    ],
    concepts: [
      {
        type: "p",
        text: "一张推理图里，节点要么产生数据，要么消费数据。CONST 节点的值在编译期就确定，IN 节点代表运行时才拿得到的输入，ADD、MUL、RELU 之类的算子把上游的值组合成新值。图优化的第一类收益就来自这里：如果一个算子的所有输入都是常量，它完全可以在编译期算完，运行时只剩一个数字。这类节点越早折叠，后续能删的东西就越多。",
      },
      {
        type: "code",
        title: "一遍拓扑序完成常量性传播",
        code: `for (int i = 0; i < n; ++i) {
    if (op[i] == "CONST") {
        known[i] = true;  value[i] = constant[i];
    } else if (op[i] == "IN") {
        known[i] = false; value[i] = inputs[index[i]];
    } else {
        bool all = known[a[i]] && known[b[i]];
        value[i] = compute(i);
        known[i] = all;
        if (all) ++folded;   // 这个算子已经变成常量
    }
}`,
      },
      {
        type: "p",
        text: "常量性沿着边的方向单向传播，所以只要保证节点编号就是拓扑序，一遍扫描就能算完，不需要反复迭代。真实编译器一般会维护 use-def 链并做不动点迭代，因为常量还可能来自跨函数的传播、循环不变量外提等更复杂的来源；但在单张 DAG 上，拓扑序加一次扫描已经足够。折叠的判据必须同时看两个输入：ADD 和 MUL 需要两边都已知，RELU 只需要一个。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "折叠不能改变溢出与饱和语义",
        text: "运行时用 int32 累加会回绕，编译期若换成 int64 再截断，结果可能不同；有符号溢出在 C++ 里还是未定义行为。折叠器必须与运行时使用同一套宽度与饱和规则，否则优化前后的结果对不上。",
      },
      {
        type: "table",
        headers: ["节点", "输入状态", "处理方式"],
        rows: [
          ["CONST 5", "无输入", "直接记为已知常量"],
          ["IN 0", "运行时输入", "始终未知，是折叠的边界"],
          ["ADD(CONST, CONST)", "两边已知", "折叠，计数加一"],
          ["ADD(IN, CONST)", "一边未知", "保留，运行时计算"],
          ["RELU(CONST)", "输入已知", "折叠，负数变 0"],
        ],
      },
      {
        type: "p",
        text: "死代码消除的方向相反：从输出节点出发，沿输入边反向遍历，能走到的节点是活跃的，走不到的就是死代码。反向遍历要覆盖所有操作数，RELU 只有一个，ADD 和 MUL 有两个。用显式栈而不是递归，可以避免深图上把调用栈打穿。活跃节点数 live 与总节点数 n 的差，就是这次优化能删掉的节点数。",
      },
      {
        type: "p",
        text: "两个 pass 的顺序会影响统计口径。先折叠再求活跃集，folded 记录的是整张图里所有可折叠的算子，包括后来被删掉的那些；先做 DCE 再折叠，folded 只统计活跃子图。两种顺序得到的功能结果相同，但指标不同。工程上通常先折叠再 DCE：折叠让常量传播得更远，也让更多分支变成死代码，删除的收益更大。",
      },
    ],
    deepDive: [
      { type: "h", text: "哪些节点不能折叠" },
      {
        type: "p",
        text: "折叠的前提是算子纯净：同样的输入永远得到同样的输出，且没有可观察的副作用。随机数、读文件、打日志、修改全局状态的节点都不能折叠，即使它们的输入全是常量。浮点算子还要额外小心：编译期常量折叠可能改变舍入方式，尤其在开启快速数学选项后；端侧推理图里通常禁止把浮点归约整体折叠，只折叠逐元素的简单算子。",
      },
      {
        type: "code",
        title: "反向可达的实现",
        code: `std::vector<int> live(n, 0);
std::vector<int> stack;
if (n > 0) stack.push_back(n - 1);

while (!stack.empty()) {
    const int id = stack.back();
    stack.pop_back();
    if (live[id]) continue;
    live[id] = 1;
    if (op[id] != "CONST" && op[id] != "IN") {
        stack.push_back(a[id]);
        if (op[id] != "RELU") stack.push_back(b[id]);
    }
}`,
      },
      {
        type: "p",
        text: "把 folded 与 pruned 作为可观测指标输出，是排查优化问题的好习惯。线上模型体积突然变小、首帧延迟突然升高，往往能从这两个计数上看出来：折叠数量异常增加，可能是某个常量被错误地当成了字面量；删除数量异常增加，可能是输出节点接错了边，整条主路径被判定为死代码。指标本身比日志更早发现问题。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "优化的正确性靠对拍，不靠肉眼",
        text: "对同一组输入，分别用优化前与优化后的解释器执行，比较最终输出；再随机构造若干图，覆盖常量子树、孤立分支、全常量图与空图。优化最怕的不是慢，而是悄悄改变结果。",
      },
    ],
    quiz: [
      {
        q: "对同一张图，先折叠再 DCE 与先 DCE 再折叠，下列哪项一定相同？",
        options: [
          "folded 计数",
          "pruned 计数",
          "输出节点的值",
          "优化后的节点总数",
        ],
        answer: 2,
        explanation:
          "两种顺序都不改变语义，因此输出值相同；folded 的统计范围不同，先 DCE 时只统计活跃子图，pruned 也可能因为折叠改变了常量分支而不同。",
      },
      {
        q: "下列哪个节点一定无法常量折叠？",
        options: [
          "ADD(CONST 1, CONST 2)",
          "RELU(CONST -3)",
          "MUL(IN 0, CONST 2)",
          "ADD(CONST 4, RELU(CONST 2))",
        ],
        answer: 2,
        explanation:
          "MUL 的一个输入是运行时输入，值未知，只能留到运行时计算；其余三项的输入链上全是常量，可以整体折叠。",
      },
    ],
    interview: [
      {
        q: "如果让你给推理引擎加一个常量折叠 pass，你会先定义哪些不变量？",
        a: "先定义语义不变量：折叠前后同一输入必须得到同一输出，溢出、饱和、舍入规则完全一致；再定义结构不变量：折叠只删除节点、不改写输出节点，图的入边出边保持一致。随后明确副作用节点白名单、浮点算子是否参与折叠，最后用差分测试与随机图生成器验证。",
      },
      {
        q: "死代码消除会不会误删影响内存峰值的节点？",
        a: "不会误删语义，但可能改变内存曲线。被删的节点不再分配输出缓冲，峰值通常下降；如果某个节点虽然不影响输出却承担预取或同步职责，它就不该被建成纯数据节点，而应带副作用标记。把这类节点显式标成不可删除，比在 DCE 里写特例更可靠。",
      },
    ],
    exercise: {
      title: "折叠常量、删除死节点",
      brief:
        "读取一张按拓扑序编号的计算图与运行时输入，计算输出值、可折叠的算子数、活跃节点数与可删除节点数。",
      requirements: [
        "第一行读取节点数 n（1 ≤ n ≤ 200）",
        "随后 n 行：CONST v、IN k、RELU a、ADD a b 或 MUL a b",
        "操作数编号保证小于当前节点，最后一个节点是输出",
        "读取输入个数 k 与 k 个整数，供 IN 节点按编号取值",
        "输出 value、folded、live、pruned 四行",
      ],
      starter: `#include <iostream>
#include <vector>
#include <string>
#include <algorithm>

struct Node {
    std::string op;
    int a = -1;
    int b = -1;
    long long value = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Node> nodes(n);
    for (Node& node : nodes) {
        std::cin >> node.op;
        if (node.op == "CONST") {
            std::cin >> node.value;
        } else if (node.op == "IN") {
            std::cin >> node.a;
        } else if (node.op == "RELU") {
            std::cin >> node.a;
        } else {
            std::cin >> node.a >> node.b;
        }
    }

    // TODO: 读取运行时输入
    // TODO: 按拓扑序计算值并统计 folded
    // TODO: 从输出反向求 live，输出四个统计量
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <string>
#include <algorithm>

struct Node {
    std::string op;
    int a = -1;
    int b = -1;
    long long value = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Node> nodes(n);
    for (Node& node : nodes) {
        std::cin >> node.op;
        if (node.op == "CONST") {
            std::cin >> node.value;
        } else if (node.op == "IN") {
            std::cin >> node.a;
        } else if (node.op == "RELU") {
            std::cin >> node.a;
        } else {
            std::cin >> node.a >> node.b;
        }
    }

    int k = 0;
    std::cin >> k;
    std::vector<long long> inputs(k, 0);
    for (long long& value : inputs) std::cin >> value;

    std::vector<long long> values(n, 0);
    std::vector<int> known(n, 0);
    int folded = 0;

    for (int i = 0; i < n; ++i) {
        const Node& node = nodes[i];
        if (node.op == "CONST") {
            values[i] = node.value;
            known[i] = 1;
        } else if (node.op == "IN") {
            values[i] = node.a >= 0 && node.a < k ? inputs[node.a] : 0;
            known[i] = 0;
        } else if (node.op == "RELU") {
            const bool allKnown = known[node.a] != 0;
            values[i] = std::max<long long>(0, values[node.a]);
            known[i] = allKnown ? 1 : 0;
            if (allKnown) ++folded;
        } else {
            const bool allKnown = known[node.a] != 0 && known[node.b] != 0;
            if (node.op == "ADD") {
                values[i] = values[node.a] + values[node.b];
            } else if (node.op == "MUL") {
                values[i] = values[node.a] * values[node.b];
            } else if (node.op == "SUB") {
                values[i] = values[node.a] - values[node.b];
            }
            known[i] = allKnown ? 1 : 0;
            if (allKnown) ++folded;
        }
    }

    std::vector<int> live(n, 0);
    std::vector<int> stack;
    if (n > 0) stack.push_back(n - 1);
    while (!stack.empty()) {
        const int id = stack.back();
        stack.pop_back();
        if (live[id]) continue;
        live[id] = 1;
        const Node& node = nodes[id];
        if (node.op != "CONST" && node.op != "IN") {
            stack.push_back(node.a);
            if (node.op != "RELU" && node.b >= 0) stack.push_back(node.b);
        }
    }

    int liveCount = 0;
    for (int flag : live) liveCount += flag;

    std::cout << "value: " << (n > 0 ? values[n - 1] : 0) << '\\n';
    std::cout << "folded: " << folded << '\\n';
    std::cout << "live: " << liveCount << '\\n';
    std::cout << "pruned: " << (n - liveCount) << '\\n';
    return 0;
}`,
      hint: "known 数组记录「这个节点的值是否已在编译期确定」，IN 节点永远为假。folded 只统计非 CONST、非 IN 且所有操作数都已知的节点；活跃集从 n-1 反向遍历，RELU 只压一个操作数。",
      success: "你已经写出了一个最小图优化器。下一关离开图，回到矩阵：用 K 轴分块把 GEMM 的累加过程切成可验证的片段。",
      tests: [
        {
          name: "常量链与常量分支",
          stdin: "7\nIN 0\nCONST 2\nMUL 1 1\nADD 0 2\nCONST 1\nADD 4 4\nADD 3 5\n1\n10\n",
          expected: "value: 16\nfolded: 2\nlive: 7\npruned: 0\n",
        },
        {
          name: "死分支被剪掉",
          stdin: "7\nIN 0\nCONST 7\nMUL 1 1\nRELU 0\nADD 0 1\nADD 3 3\nMUL 5 5\n1\n3\n",
          expected: "value: 36\nfolded: 1\nlive: 4\npruned: 3\n",
        },
        {
          name: "RELU 截断与负常量",
          stdin: "4\nIN 0\nCONST -5\nADD 0 1\nRELU 2\n1\n2\n",
          expected: "value: 0\nfolded: 0\nlive: 4\npruned: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-gemm-tile",
    trackId: "capstone",
    module: "端到端挑战",
    title: "分块 GEMM：K 轴切分与累加边界",
    subtitle: "把三重循环切成块，让读入的数据被更多乘加复用，并用统计量证明切分没有算错。",
    difficulty: 2,
    minutes: 35,
    tags: ["GEMM", "tiling", "int8", "accumulator"],
    objectives: [
      "用 K 轴分块实现 int8 矩阵乘法",
      "正确界定尾块范围，避免越界与漏算",
      "用 checksum、max_tile 与 tiles 验证切分",
      "解释分块对缓存复用与累加器位宽的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "朴素 GEMM 是三层循环：外层遍历输出行，中层遍历输出列，内层沿 K 轴累加。对每个输出元素，都要把 A 的一行和 B 的一列完整读一遍。问题是 A 的同一行会被 N 个输出列重复使用，B 的同一列会被 M 个输出行重复使用，如果没有分块，这些复用全靠缓存碰运气。分块就是把大矩阵切成能装进缓存的子块，让块内的数据在换出之前被尽可能多地使用。",
      },
      {
        type: "code",
        title: "K 轴分块的主循环",
        code: `long long maxTile = 0;
for (int k0 = 0; k0 < K; k0 += T) {
    const int kEnd = std::min(K, k0 + T);
    std::fill(partial.begin(), partial.end(), 0);
    for (int p = k0; p < kEnd; ++p)
        for (int i = 0; i < M; ++i)
            for (int j = 0; j < N; ++j)
                partial[i * N + j] += A[i * K + p] * B[p * N + j];
    for (long long v : partial) maxTile = std::max(maxTile, std::llabs(v));
}`,
      },
      {
        type: "p",
        text: "分块方向可以沿 M、N 或 K。沿 K 分块最直观，因为 K 是归约轴：每个块只贡献部分和，最后把各部分和相加即可。沿 M 或 N 分块则把输出切成子矩阵，每个子矩阵独立计算。真实高性能内核通常三者同时分块，先按 M、N 切出输出瓦片，再沿 K 逐块累加，这样 A 的瓦片和 B 的瓦片都能在寄存器与一级缓存里停留足够久。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "int8 相乘，int32 累加，溢出仍要算清",
        text: "两个 int8 相乘最大到 16129，K 为 4096 时单个输出的理论最大值约为六千六百万，接近 int32 上限的一半；若再叠加偏置或更大的 K，就必须考虑溢出。本挑战的输入规模很小，但仍要用 int64 保存部分和与统计量，避免「测试通过、线上回绕」。",
      },
      {
        type: "table",
        headers: ["tile", "K 轴块数", "主要影响"],
        rows: [
          ["1", "K", "块太小，循环与清零开销占主导"],
          ["4", "约 K / 4", "适合小矩阵，尾块概率低"],
          ["16", "约 K / 16", "复用更好，但尾块可能过半空转"],
          ["大于 K", "1", "退化为整段累加，失去分块意义"],
        ],
      },
      {
        type: "p",
        text: "尾块是分块实现最容易错的地方。当 K 不能被 tile 整除时，最后一块只应处理到 K，而不是 k0 + tile。写 min(K, k0 + tile) 只是第一步，还要保证部分和缓冲在每块开始时清零，否则上一块的残留会污染下一块。块数统计也要用向上取整：ceil(M/T) 乘 ceil(N/T) 乘 ceil(K/T)，它反映的是实际要遍历的块组合数量，而不是恰好整除时的理想值。",
      },
      {
        type: "p",
        text: "统计量不是装饰。checksum 把所有输出加起来，能快速发现整块漏算或重复累加；max_tile 记录所有块内部分和绝对值的最大值，如果分块边界写错，某些块会包含不该有的项，这个值往往最先异常；mean_abs 用固定三位小数输出，便于在不同实现之间做肉眼对比。把这三个量与矩阵本身一起输出，测试失败时能立刻区分是布局错了还是累加错了。",
      },
    ],
    deepDive: [
      { type: "h", text: "分块之后还要打包" },
      {
        type: "p",
        text: "只做循环分块，性能提升通常有限，因为内层仍然按行、按列跳跃访问。高性能 GEMM 会先把 B 的一小块重排成连续的面板，让内层循环顺序读；A 也做类似的重排。打包的代价是一次额外拷贝，收益是内层可以连续加载、向量化，并且让编译器更容易把乘加折叠成 SIMD 指令。端侧内核还会把输出块固定为 4×4 或 8×8，用寄存器保存累加器，把内存流量压到最低。",
      },
      {
        type: "code",
        title: "4×4 寄存器微内核的骨架",
        code: `// 每个线程负责 4 行输出、4 列输出
float acc[4][4] = {};
for (int p = 0; p < K; ++p) {
    float a0 = A[i0 + 0][p], a1 = A[i0 + 1][p];
    float b0 = B[p][j0 + 0], b1 = B[p][j0 + 1];
    acc[0][0] += a0 * b0;
    acc[0][1] += a0 * b1;
    acc[1][0] += a1 * b0;
    // ... 其余组合
}`,
      },
      {
        type: "p",
        text: "分块大小没有万能答案，它取决于缓存容量、寄存器数量、矩阵形状与数据类型。一个实用的起点是让 A 的块与 B 的块之和不超过一级缓存的四分之三，再用基准测试微调。比起追求极致的单点性能，先保证任意形状都能正确运行、尾块不越界，收益更稳。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 max_tile 定位分块错误",
        text: "如果 checksum 正确但 max_tile 偏大，通常说明某一块重复累加了边界元素；如果 checksum 偏小且 max_tile 正常，往往是尾块被整块跳过。把每块的部分和打印出来，比盯着三层循环猜要快得多。",
      },
    ],
    quiz: [
      {
        q: "沿 K 轴分块累加，对整数输入为什么不会改变结果？",
        options: [
          "因为整数乘法满足交换律",
          "因为整数加法满足结合律，部分和相加与一次性相加等价",
          "因为分块后 K 变小了",
          "因为 int32 会自动处理溢出",
        ],
        answer: 1,
        explanation:
          "把 K 个乘积分成若干组分别求和再相加，依据的是加法结合律；整数运算没有舍入误差。浮点则不同，分组会改变舍入顺序，结果可能有末位差异。",
      },
      {
        q: "M=10、N=6、K=5、tile=4 时，tiles 的值是？",
        options: ["12", "18", "30", "8"],
        answer: 0,
        explanation:
          "ceil(10/4)=3，ceil(6/4)=2，ceil(5/4)=2，三者相乘为 12。注意这里问的是三个方向块数的乘积，若只看 K 轴则是 2 块。",
      },
    ],
    interview: [
      {
        q: "为什么很多端侧 GEMM 内核选择先打包再计算，而不是直接分块？",
        a: "直接分块只改善了循环顺序，内层仍然跨行访问，难以向量化。打包把操作数重排成连续面板，内层可以顺序加载并直接送入 SIMD 寄存器，同时把边界处理从热循环里挪出去。代价是一次拷贝和额外的暂存内存，收益是稳定的吞吐提升，尤其在小批量推理里更明显。",
      },
      {
        q: "如何验证一个分块 GEMM 实现在任意形状下都正确？",
        a: "先用小规模的穷举形状覆盖 M、N、K 从 1 到 tile 加一的组合，重点测尾块；再用随机数据与朴素实现逐元素对拍，同时比较 checksum 与 max_tile。最后用接近真实模型的形状跑一次，确认没有依赖特定整除关系的隐藏假设。",
      },
    ],
    exercise: {
      title: "分块累加与切分统计",
      brief:
        "读取矩阵维度、分块大小与两个整数矩阵，按 K 轴分块计算乘积，输出结果矩阵、校验和、块内最大部分和、平均幅值与块数。",
      requirements: [
        "第一行读取 M、N、K、tile",
        "随后读取 M×K 的 A 与 K×N 的 B，均为十进制整数",
        "沿 K 轴每 tile 个元素一块，逐块累加部分和到 C",
        "输出 C 的 M 行（每行 N 个整数）与 checksum",
        "输出 max_tile（各块部分和绝对值的最大值）、mean_abs（三位小数）、tiles（三方向块数之积）",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    int m = 0, n = 0, k = 0, tile = 0;
    if (!(std::cin >> m >> n >> k >> tile)) return 0;

    std::vector<std::int32_t> a(static_cast<std::size_t>(m) * k);
    std::vector<std::int32_t> b(static_cast<std::size_t>(k) * n);
    for (std::int32_t& value : a) std::cin >> value;
    for (std::int32_t& value : b) std::cin >> value;

    std::vector<long long> c(static_cast<std::size_t>(m) * n, 0);
    // TODO: 沿 K 轴分块，累计部分和并统计 max_tile
    // TODO: 输出矩阵与四个统计量
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    int m = 0, n = 0, k = 0, tile = 0;
    if (!(std::cin >> m >> n >> k >> tile)) return 0;
    if (m <= 0 || n <= 0 || k <= 0 || tile <= 0) return 0;

    std::vector<std::int32_t> a(static_cast<std::size_t>(m) * k);
    std::vector<std::int32_t> b(static_cast<std::size_t>(k) * n);
    for (std::int32_t& value : a) std::cin >> value;
    for (std::int32_t& value : b) std::cin >> value;

    std::vector<long long> c(static_cast<std::size_t>(m) * n, 0);
    std::vector<long long> partial(static_cast<std::size_t>(m) * n, 0);
    long long maxTile = 0;

    for (int k0 = 0; k0 < k; k0 += tile) {
        const int kEnd = std::min(k, k0 + tile);
        std::fill(partial.begin(), partial.end(), 0);
        for (int p = k0; p < kEnd; ++p) {
            for (int i = 0; i < m; ++i) {
                const std::int32_t av = a[static_cast<std::size_t>(i) * k + p];
                for (int j = 0; j < n; ++j) {
                    partial[static_cast<std::size_t>(i) * n + j] +=
                        static_cast<long long>(av) * b[static_cast<std::size_t>(p) * n + j];
                }
            }
        }
        for (std::size_t index = 0; index < c.size(); ++index) {
            c[index] += partial[index];
            maxTile = std::max(maxTile, std::llabs(partial[index]));
        }
    }

    long long checksum = 0;
    long long magnitude = 0;
    for (long long value : c) {
        checksum += value;
        magnitude += std::llabs(value);
    }

    const long long tiles =
        static_cast<long long>((m + tile - 1) / tile) *
        ((n + tile - 1) / tile) * ((k + tile - 1) / tile);

    std::cout << "C:\\n";
    for (int i = 0; i < m; ++i) {
        for (int j = 0; j < n; ++j) {
            if (j) std::cout << ' ';
            std::cout << c[static_cast<std::size_t>(i) * n + j];
        }
        std::cout << '\\n';
    }
    std::cout << "checksum: " << checksum << '\\n';
    std::cout << "max_tile: " << maxTile << '\\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "mean_abs: " << static_cast<double>(magnitude) / (static_cast<double>(m) * n) << '\\n';
    std::cout << "tiles: " << tiles << '\\n';
    return 0;
}`,
      hint: "每进入一个 K 块，先清零 partial，再用 min(K, k0 + tile) 作为块尾。max_tile 统计的是块内部分和，不是最终 C；tiles 的三个因子都要向上取整。",
      success: "你能把归约轴切开的算术讲清楚了。下一关把这条 GEMM 放进两层网络，加上零点与重量化，跑一次完整的 int8 前向。",
      tests: [
        {
          name: "二阶单位阵",
          stdin: "2 2 2 1\n1 2 3 4\n1 0 0 1\n",
          expected:
            "C:\n1 2\n3 4\nchecksum: 10\nmax_tile: 4\nmean_abs: 2.500\ntiles: 8\n",
        },
        {
          name: "尾块与三阶矩阵",
          stdin: "2 3 3 2\n1 2 3 4 5 6\n1 0 1 0 1 0 1 1 0\n",
          expected:
            "C:\n4 5 1\n10 11 4\nchecksum: 35\nmax_tile: 6\nmean_abs: 5.833\ntiles: 4\n",
        },
        {
          name: "tile 大于维度",
          stdin: "3 2 2 4\n1 2 3 4 5 6\n1 1 1 1\n",
          expected:
            "C:\n3 3\n7 7\n11 11\nchecksum: 42\nmax_tile: 11\nmean_abs: 7.000\ntiles: 1\n",
        },
      ],
    },
  },
  {
    id: "capstone-int8-runtime",
    trackId: "capstone",
    module: "端到端挑战",
    title: "INT8 运行时：零点、重量化与两层前向",
    subtitle: "把两层全连接串成一条可运行的量化推理链，重点处理零点对齐与层间尺度传递。",
    difficulty: 3,
    minutes: 45,
    tags: ["int8", "zero-point", "requantization", "runtime"],
    objectives: [
      "实现带零点的 int8 点积与 int32 累加",
      "用 multiplier 与输出零点完成重量化与饱和",
      "在层间正确传递输入零点与输出尺度",
      "反量化 logits 并用 argmax 给出分类结果",
    ],
    concepts: [
      {
        type: "p",
        text: "非对称量化把浮点值映射成整数：q 等于 round(x / scale) + zero_point，反量化则是 (q - zero_point) * scale。零点的作用是让真实世界的 0 能被整数精确表示。ReLU 之后的特征大量为 0，如果零点不在 0，这些 0 会被迫占用一个非零整数，量化范围被白白浪费。因此带零点的格式在端侧激活上非常常见，而对称格式更常用于权重。",
      },
      {
        type: "code",
        title: "一层带零点的量化全连接",
        code: `std::int64_t acc = bias[o];
for (int i = 0; i < in_dim; ++i) {
    acc += static_cast<std::int64_t>(x[i] - input_zero) * w[o * in_dim + i];
}
const long long rounded =
    std::llround(static_cast<double>(acc) * multiplier) + output_zero;
q[o] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));`,
      },
      {
        type: "p",
        text: "注意乘法左边的 (x - input_zero) 已经是「以零点为中心」的整数，右边是权重。偏置通常预先量化到累加器所在的数值域，也就是直接与 acc 相加，不需要再乘 scale。整个式子先算宽位累加，再一次乘 multiplier 缩放，最后才加输出零点。顺序不能换：先加零点会让零点也参与缩放，数值立刻错位。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "饱和只应发生在最后一步",
        text: "如果为了省事在累加过程中就截断到 int8，大量中间值会在还没缩放前被压扁，误差无法恢复。正确做法是全程用 int32 或 int64 保存累加，乘完 multiplier 后再 clamp。每一层的输出都必须落在 int8 范围内，否则下一层的输入假设就被破坏。",
      },
      {
        type: "table",
        headers: ["格式", "零点", "范围利用", "典型用途"],
        rows: [
          ["对称 int8", "固定为 0", "两侧对称，正负各半", "权重、卷积核"],
          ["非对称 int8", "任意整数", "紧贴实际最小最大值", "激活、特征图"],
          ["int32 累加器", "不适用", "不截断", "层内点积、偏置"],
        ],
      },
      {
        type: "p",
        text: "两层网络拼接时，第二层的输入就是第一层的输出，因此第二层的输入零点必须等于第一层的输出零点，输入尺度也必须换成第一层的输出尺度。这些参数不是运行时临时猜的，而是导出模型时写进配置的。本挑战直接给出算好的 multiplier；in_scale 与 out_scale1 由导出工具写入配置，仅用于核对，反量化使用 out_scale2。如果实现里把第二层的输入零点误写成 0，而第一层实际输出零点不是 0，整条链的数值会整体偏移，argmax 可能仍然正确，但反量化分数会明显失真。",
      },
      {
        type: "p",
        text: "反量化只在需要可读结果时做。同一层输出的所有通道共享一个零点与尺度，量化值的偏序与反量化值的偏序完全一致，所以 argmax 可以直接在整数域比较。但一旦要把分数展示给用户、与阈值比较或做温度缩放，就必须先反量化。实现里两者都保留，既方便验证，也避免把展示逻辑写进热路径。",
      },
    ],
    deepDive: [
      { type: "h", text: "multiplier 的定点化" },
      {
        type: "p",
        text: "真实推理引擎很少用浮点乘法做重量化，因为那会把浮点单元重新拉回热路径。常见做法是把 multiplier 表示成定点数 M0 乘以 2 的负一次幂：先算 acc 乘 M0 得到 int64，再右移若干位，最后加零点并饱和。M0 通常取 31 位以内的整数，移位量由 scale 的比例决定。这样整条链只有整数乘加与移位，功耗和延迟都可预测。",
      },
      {
        type: "code",
        title: "定点重量化的形状",
        code: `// multiplier ≈ M0 / 2^shift
std::int64_t product = acc * M0;
std::int64_t shifted = (product + (1LL << (shift - 1))) >> shift;
long long q = shifted + output_zero;
q = std::clamp<long long>(q, -128, 127);`,
      },
      {
        type: "p",
        text: "定点化会引入舍入误差，误差大小与 shift 的取值有关。shift 太小，精度不够；shift 太大，int64 中间结果可能溢出。工程上用 64 位中间量并限制 acc 的量级，就能同时满足两者。测试时不要只比较最终分类，还要逐层比较重量化前后的整数值，才能发现「整体正确、个别通道偏差」的问题。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "层间参数错位最难查",
        text: "两层网络里，第二层的输入尺度与零点来自第一层的输出。若导出配置时把两者写反，模型不会崩溃，只会安静地变差。定位方法是逐层打印量化前后的统计量，与参考实现对齐；不要一上来就怀疑权重。",
      },
    ],
    quiz: [
      {
        q: "两层 int8 网络拼接时，第二层的输入零点应该取什么？",
        options: [
          "固定为 0",
          "第一层的输出零点",
          "第一层的输入零点",
          "任意值，只要尺度匹配",
        ],
        answer: 1,
        explanation:
          "第二层的输入张量就是第一层的输出张量，其量化参数必须完全一致，否则 (x - zero) 的中心会偏移，累加结果整体错位。",
      },
      {
        q: "计算 acc 时为什么要先做 (x - input_zero) 再乘权重？",
        options: [
          "为了把 int8 转成 int32",
          "为了让输入以真实 0 为中心，抵消零点偏移",
          "为了减少乘法次数",
          "为了让偏置可以直接相加",
        ],
        answer: 1,
        explanation:
          "量化值减去零点后才与真实数值成比例；不减去零点，等于给每个乘积项都引入了一个常数偏移，累加结果会被系统性拉偏。",
      },
    ],
    interview: [
      {
        q: "如果量化模型的 argmax 与浮点模型一致，但置信度明显偏低，你会怎么排查？",
        a: "先比较逐层输出的反量化统计量，确认输出尺度与零点是否与导出配置一致；再检查重量化的舍入与饱和次数，饱和会把高分压低。若逐层都对，最后看 Softmax 或后处理是否用了浮点模型的温度与阈值。argmax 一致只说明排序没坏，不代表数值域正确。",
      },
      {
        q: "为什么端侧 runtime 宁愿用定点乘法加移位，也不用浮点乘法？",
        a: "定点链路的延迟与功耗可预测，不依赖浮点单元的调度，也不会因为非规格化数触发慢路径；在低端设备上还能避免浮点上下文切换的开销。代价是需要仔细选择移位量、处理舍入与溢出，测试也要覆盖边界值。",
      },
    ],
    exercise: {
      title: "两层量化前向与反量化",
      brief:
        "读取量化参数、输入、两层权重与偏置，执行带零点的两层全连接，输出隐藏层、logits、反量化分数与 argmax。",
      requirements: [
        "第一行读取 in_scale、in_zero、mult1、out_scale1、zero1、mult2、out_scale2、zero2",
        "第二行读取 4 个 int8 输入；随后读取 3×4 权重、3 个偏置、2×3 权重、2 个偏置",
        "隐藏层：acc = bias + Σ (x - in_zero) × w，再 round(acc × mult1) + zero1 并饱和",
        "输出层：以隐藏层为输入、以 zero1 为输入零点，用 mult2 与 zero2 重量化",
        "输出 hidden、logits、deq（三位小数）、argmax 四行",
      ],
      starter: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    double inScale = 1.0, mult1 = 1.0, outScale1 = 1.0, mult2 = 1.0, outScale2 = 1.0;
    int inZero = 0, zero1 = 0, zero2 = 0;
    if (!(std::cin >> inScale >> inZero >> mult1 >> outScale1 >> zero1
                    >> mult2 >> outScale2 >> zero2)) {
        return 0;
    }

    std::vector<int> x(4), w1(12), w2(6);
    std::vector<std::int32_t> b1(3), b2(2);
    for (int& value : x) std::cin >> value;
    for (int& value : w1) std::cin >> value;
    for (std::int32_t& value : b1) std::cin >> value;
    for (int& value : w2) std::cin >> value;
    for (std::int32_t& value : b2) std::cin >> value;

    // TODO: 第一层带零点累加与重量化
    // TODO: 第二层以隐藏层为输入，反量化后求 argmax
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <iomanip>
#include <cmath>
#include <algorithm>
#include <cstdint>

int main() {
    double inScale = 1.0, mult1 = 1.0, outScale1 = 1.0, mult2 = 1.0, outScale2 = 1.0;
    int inZero = 0, zero1 = 0, zero2 = 0;
    if (!(std::cin >> inScale >> inZero >> mult1 >> outScale1 >> zero1
                    >> mult2 >> outScale2 >> zero2)) {
        return 0;
    }

    std::vector<int> x(4), w1(12), w2(6);
    std::vector<std::int32_t> b1(3), b2(2);
    for (int& value : x) std::cin >> value;
    for (int& value : w1) std::cin >> value;
    for (std::int32_t& value : b1) std::cin >> value;
    for (int& value : w2) std::cin >> value;
    for (std::int32_t& value : b2) std::cin >> value;

    std::vector<int> hidden(3, 0);
    for (int o = 0; o < 3; ++o) {
        std::int64_t acc = b1[o];
        for (int i = 0; i < 4; ++i) {
            acc += static_cast<std::int64_t>(x[i] - inZero) * w1[o * 4 + i];
        }
        const long long rounded = std::llround(static_cast<double>(acc) * mult1) + zero1;
        hidden[o] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));
    }

    std::vector<int> logits(2, 0);
    for (int o = 0; o < 2; ++o) {
        std::int64_t acc = b2[o];
        for (int i = 0; i < 3; ++i) {
            acc += static_cast<std::int64_t>(hidden[i] - zero1) * w2[o * 3 + i];
        }
        const long long rounded = std::llround(static_cast<double>(acc) * mult2) + zero2;
        logits[o] = static_cast<int>(std::clamp<long long>(rounded, -128, 127));
    }

    std::vector<double> deq(2);
    for (int i = 0; i < 2; ++i) deq[i] = (logits[i] - zero2) * outScale2;

    int best = 0;
    for (int i = 1; i < 2; ++i) {
        if (deq[i] > deq[best]) best = i;
    }

    std::cout << "hidden:";
    for (int value : hidden) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "logits:";
    for (int value : logits) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "deq:";
    for (double value : deq) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "argmax: " << best << '\\n';
    return 0;
}`,
      hint: "第一层的输入零点是 inZero，输出零点是 zero1；第二层的输入零点必须复用 zero1。每层都先用 int64 累加，再乘 multiplier、取整、加零点、clamp，四步顺序不要动。",
      success: "你完成了一条真正跑得通的量化推理链。最后一关离开数值，回到链接器：多个目标文件的符号表如何合并，重名与未定义又该如何处理。",
      tests: [
        {
          name: "两层常规前向",
          stdin:
            "0.5 0 1 0.25 0 0.5 0.1 0\n2 4 6 8\n1 1 1 1 1 0 1 0 0 1 0 1\n0 0 0\n1 1 1 1 -2 1\n0 0\n",
          expected: "hidden: 20 8 12\nlogits: 20 8\ndeq: 2.000 0.800\nargmax: 0\n",
        },
        {
          name: "非零零点与负权重",
          stdin:
            "0.1 5 0.1 0.05 10 1.0 0.5 0\n10 10 10 10\n1 1 1 1 -1 -1 -1 -1 2 0 0 0\n100 0 -100\n1 1 1 0 1 -1\n0 0\n",
          expected: "hidden: 22 8 1\nlogits: 1 7\ndeq: 0.500 3.500\nargmax: 1\n",
        },
        {
          name: "隐藏层饱和与负零点",
          stdin:
            "1 0 2 1 0 1 0.01 5\n127 127 127 127\n1 1 1 1 -1 -1 -1 -1 0 0 0 0\n0 0 0\n1 0 0 0 1 0\n0 0\n",
          expected: "hidden: 127 -128 0\nlogits: 127 -123\ndeq: 1.220 -1.280\nargmax: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-linker-symbol",
    trackId: "capstone",
    module: "端到端挑战",
    title: "符号解析：强符号、弱符号与未定义引用",
    subtitle: "把多个目标文件的符号表合并成一张全局表，重名、弱定义与悬空引用一次处理干净。",
    difficulty: 2,
    minutes: 35,
    tags: ["linker", "symbol", "weak", "resolution"],
    objectives: [
      "合并多个目标文件提供的定义与引用",
      "区分强符号、弱符号与未定义符号的语义",
      "检测重复强定义并输出冲突列表",
      "按固定规则输出可复现的全局符号表",
    ],
    concepts: [
      {
        type: "p",
        text: "链接器做的事可以概括成两件：把多个目标文件里的节拼起来，把符号引用解析到唯一定义。每个目标文件都带着一张符号表，条目分为三类：全局强定义、全局弱定义、未定义引用。链接开始时，链接器维护一张空的全局符号表，逐个文件读入；遇到定义就尝试登记，遇到引用就记下名字，最后统一检查哪些引用没有着落。",
      },
      {
        type: "code",
        title: "合并规则的核心分支",
        code: `if (kind == "U") { referenced[name] = true; continue; }

if (kind == "G") ++strongCounts[name];

auto it = defined.find(name);
if (it == defined.end()) {
    defined[name] = { kind == "G", value };
} else if (kind == "G" && !it->second.strong) {
    it->second = { true, value };   // 强符号覆盖弱符号
}`,
      },
      {
        type: "p",
        text: "规则的出发点很简单：强符号是程序员的明确承诺，弱符号是「有需要就用，没需要也别报错」的备胎。因此一个名字最多只能有一个强定义，出现第二个强定义就是 duplicate symbol；弱定义可以被强定义覆盖；两个弱定义之间不报错，保留先出现的那个。未定义引用只有在最后仍找不到任何定义时才算真正的问题。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "未定义引用不一定是错误",
        text: "如果符号会由动态库在加载时提供，或者声明为弱引用，静态链接阶段允许它悬空。把所有未定义都当成致命错误，会误伤插件式架构；反过来，把本应报错的悬空引用静默放过，故障会推迟到运行期。判断依据是符号的绑定属性与链接模式，而不是名字本身。",
      },
      {
        type: "table",
        headers: ["已有定义", "新条目", "结果"],
        rows: [
          ["无", "G", "登记为强定义"],
          ["无", "W", "登记为弱定义"],
          ["W", "G", "强符号覆盖，值取新的"],
          ["G", "W", "保留原强定义，忽略弱定义"],
          ["G", "G", "重复定义，记入冲突列表并保留首个"],
          ["W", "W", "保留先出现的弱定义"],
        ],
      },
      {
        type: "p",
        text: "真实的符号名通常经过名字修饰：C++ 会把命名空间、参数类型编码进符号名，所以重载函数在符号表里是不同名字。用 C 语言链接约定可以关闭修饰，换来与 C 代码、动态库的稳定接口。做符号工具时必须以修饰后的名字为准，否则会误判重载与模板实例化。符号可见性还受 visibility 属性影响，隐藏符号不进入动态符号表。",
      },
      {
        type: "p",
        text: "输出必须可复现。链接顺序会影响弱符号的胜者，因此合并规则要明确写成「先出现者保留」，结果才能在不同机器上一致。报告冲突时同时给出名字与位置，比只打印一句 duplicate symbol 有用得多；本挑战把冲突名与未解析名分别聚合成列表并按字典序输出。",
      },
    ],
    deepDive: [
      { type: "h", text: "弱符号在工程里的真实用途" },
      {
        type: "p",
        text: "弱符号最常见的用途是提供可覆盖的默认实现。库作者把钩子声明为弱符号并给出空实现，业务方在任意一个目标文件里定义同名强符号即可替换，无需修改库源码。中断向量表、内存分配钩子、日志后端都常用这一招。",
      },
      {
        type: "code",
        title: "弱定义与弱引用的写法",
        code: `// 默认实现：没有别的定义时生效
__attribute__((weak)) void on_frame_dropped(int id) {
    (void)id;
}

// 弱引用：符号不存在时地址为 nullptr
extern void on_stats_ready(void) __attribute__((weak));`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "弱符号会掩盖真正的漏定义",
        text: "把函数随手声明成弱符号，看似让链接更宽容，实际会把「忘了链接某个模块」变成「运行时悄悄走了空实现」。默认实现必须行为安全、可观测，最好在首次调用时打一条日志，否则问题会在最不该出现的时候暴露。",
      },
    ],
    quiz: [
      {
        q: "同一符号先出现弱定义、后出现强定义，全局表里最终是？",
        options: [
          "弱定义，先到先得",
          "强定义，值取后出现的那个",
          "两者都保留，运行时按顺序查找",
          "报重复定义错误",
        ],
        answer: 1,
        explanation:
          "弱定义只是备选，强定义出现后应覆盖它，最终地址取强定义的值；只有两个强定义才算重复定义错误。",
      },
      {
        q: "两个目标文件都提供了同一符号的强定义，链接器应当？",
        options: [
          "保留第一个，忽略第二个",
          "保留第二个，覆盖第一个",
          "报告重复定义",
          "随机选择一个",
        ],
        answer: 2,
        explanation:
          "强符号代表唯一承诺，出现两份就是违反单一定义规则，必须报错而不是静默取舍，否则程序行为取决于链接顺序。",
      },
    ],
    interview: [
      {
        q: "遇到 undefined reference 报错，你会按什么顺序排查？",
        a: "先看符号名是否经过修饰、声明与定义是否完全一致；再看定义所在的库是否出现在链接命令行、顺序是否在被依赖方之后；接着确认库是否真的包含该目标文件，必要时用 nm 检查；最后判断它是否应由动态库在加载期提供，若是则调整链接方式而不是强行补定义。",
      },
      {
        q: "为什么大型项目要慎用弱符号做可覆盖钩子？",
        a: "弱符号的解析依赖链接顺序与参与链接的目标文件集合，容易在不同构建配置下产生不同结果；它还会让「漏定义」变成静默的空实现，破坏可观测性。更可控的替代方案是显式注册表或依赖注入，把覆盖关系写在初始化代码里，让行为在编译期与运行期都可追踪。",
      },
    ],
    exercise: {
      title: "合并符号表并报告冲突",
      brief:
        "读取若干目标文件的符号条目，按强符号优先、弱符号兜底的规则合并成全局表，输出解析结果、重复定义与未解析引用。",
      requirements: [
        "第一行读取目标文件数 f（1 ≤ f ≤ 20）",
        "每个文件先读条目数 m，再读 m 行 name kind value",
        "kind 取 G（强定义）、W（弱定义）、U（未定义引用），value 为十六进制地址",
        "强符号覆盖弱符号；重复强定义保留首个并记入冲突；未定义只记录引用",
        "输出 symbols 段（按名字升序，格式 name 0x地址 G/W），再输出 duplicates 与 unresolved",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>
#include <map>
#include <algorithm>
#include <cstdint>

struct Definition {
    bool strong = false;
    std::uint64_t value = 0;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

int main() {
    int files = 0;
    if (!(std::cin >> files)) return 0;

    std::map<std::string, Definition> defined;
    std::map<std::string, bool> referenced;

    for (int f = 0; f < files; ++f) {
        int symbols = 0;
        std::cin >> symbols;
        for (int i = 0; i < symbols; ++i) {
            std::string name, kind, valueText;
            std::cin >> name >> kind >> valueText;
            // TODO: 按 G/W/U 规则合并到 defined 与 referenced
        }
    }

    // TODO: 汇总 duplicates 与 unresolved，按格式输出
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>
#include <map>
#include <algorithm>
#include <cstdint>

struct Definition {
    bool strong = false;
    std::uint64_t value = 0;
};

std::uint64_t parseHex(const std::string& text) {
    try {
        return std::stoull(text, nullptr, 16);
    } catch (...) {
        return 0;
    }
}

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << std::uppercase << value << std::dec;
}

int main() {
    int files = 0;
    if (!(std::cin >> files)) return 0;

    std::map<std::string, Definition> defined;
    std::map<std::string, bool> referenced;
    std::map<std::string, int> strongCounts;

    for (int f = 0; f < files; ++f) {
        int symbols = 0;
        std::cin >> symbols;
        for (int i = 0; i < symbols; ++i) {
            std::string name, kind, valueText;
            std::cin >> name >> kind >> valueText;
            if (kind == "U") {
                referenced[name] = true;
                continue;
            }
            if (kind != "G" && kind != "W") continue;
            if (kind == "G") ++strongCounts[name];
            auto it = defined.find(name);
            if (it == defined.end()) {
                defined[name] = {kind == "G", parseHex(valueText)};
            } else if (kind == "G" && !it->second.strong) {
                it->second = {true, parseHex(valueText)};
            }
        }
    }

    std::vector<std::string> duplicates;
    for (const auto& entry : strongCounts) {
        if (entry.second > 1) duplicates.push_back(entry.first);
    }
    std::vector<std::string> unresolved;
    for (const auto& entry : referenced) {
        if (defined.find(entry.first) == defined.end()) unresolved.push_back(entry.first);
    }

    std::cout << "symbols:\\n";
    for (const auto& entry : defined) {
        std::cout << entry.first << ' ';
        printHex(entry.second.value);
        std::cout << ' ' << (entry.second.strong ? 'G' : 'W') << '\\n';
    }
    std::cout << "duplicates:";
    if (duplicates.empty()) {
        std::cout << " none";
    } else {
        for (const std::string& name : duplicates) std::cout << ' ' << name;
    }
    std::cout << '\\n';
    std::cout << "unresolved:";
    if (unresolved.empty()) {
        std::cout << " none";
    } else {
        for (const std::string& name : unresolved) std::cout << ' ' << name;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "用 map 保存定义与引用，天然按名字有序。遇到 U 只登记引用；遇到 G 要先计数，再决定覆盖还是登记；遇到 W 只在没有定义时登记。最后用 defined 的存在性过滤引用。",
      success: "你已经能解释链接器为什么对重名如此敏感。最后一关回到端侧：把帧队列、背压与延迟统计放进一个可模拟的流水线。",
      tests: [
        {
          name: "弱符号与正常引用",
          stdin:
            "2\n3\nmain G 0x401000\nhelper U 0x0\naux W 0x401800\n2\nhelper G 0x401100\naux W 0x401900\n",
          expected:
            "symbols:\naux 0x401800 W\nhelper 0x401100 G\nmain 0x401000 G\nduplicates: none\nunresolved: none\n",
        },
        {
          name: "弱升级为强",
          stdin: "2\n2\nfoo W 0x100\nbar U 0x0\n2\nfoo G 0x200\nbaz U 0x0\n",
          expected:
            "symbols:\nfoo 0x200 G\nduplicates: none\nunresolved: bar baz\n",
        },
        {
          name: "重复强定义",
          stdin: "2\n2\ninit G 0x10\nstart G 0x20\n2\ninit G 0x30\nmissing U 0x0\n",
          expected:
            "symbols:\ninit 0x10 G\nstart 0x20 G\nduplicates: init\nunresolved: missing\n",
        },
      ],
    },
  },
  {
    id: "capstone-edge-pipeline",
    trackId: "capstone",
    module: "端到端挑战",
    title: "端侧流水线：帧队列、背压与尾延迟",
    subtitle: "用有界队列模拟采集到推理的流水线，观察排队如何把延迟从毫秒推到秒级。",
    difficulty: 2,
    minutes: 40,
    tags: ["pipeline", "latency", "backpressure", "queue"],
    objectives: [
      "用事件驱动的顺序模型模拟单工作者的帧处理",
      "实现有界队列与丢帧策略并统计丢弃",
      "计算端到端延迟的均值与最大值",
      "解释背压、队列深度与尾延迟之间的关系",
    ],
    concepts: [
      {
        type: "p",
        text: "端侧推理很少是孤立调用：采集、预处理、推理、后处理依次进行。每一帧从到达到处理完成的时间，才是用户真正感知的延迟。某一帧推理突然变慢，后续帧只能在队列里等待；队列越长，延迟恶化得越明显。",
      },
      {
        type: "code",
        title: "单工作者 + 有界队列的事件模型",
        code: `long long cpu = 0;
for (const Frame& f : input) {
    while (!waiting.empty() && cpu <= f.arrival) {
        const Frame next = waiting.front();
        waiting.pop_front();
        cpu = std::max(cpu, next.arrival) + next.cost;
    }
    if (waiting.empty() && cpu <= f.arrival) {
        cpu = f.arrival + f.cost;   // CPU 空闲，立即处理
    } else if ((int)waiting.size() >= capacity) {
        dropped.push_back(f.id);     // 队列已满，丢弃新帧
    } else {
        waiting.push_back(f);
    }
}`,
      },
      {
        type: "p",
        text: "关键是时间推进方式。cpu 表示处理单元最早空闲的时刻，而不是墙上时钟；每处理一帧，就把 cpu 推到这一帧完成的时刻。帧到达时先看积压：只要 cpu 还早于或等于到达时间，就说明处理单元有空，可以连续把排队的帧做完。做完之后若队列为空且仍然空闲，新帧直接处理；否则按容量决定入队还是丢弃。模拟只依赖输入顺序，结果完全可复现。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "队列没有上限，延迟就没有上限",
        text: "无界队列看似不丢帧，实际只是把丢弃推迟到内存耗尽，同时让端到端延迟随积压线性增长。延迟超过几百毫秒就不可用，此时丢帧比排队更符合预期。有界队列把「系统过载」这个事实显式暴露出来，让上层有机会降分辨率、降帧率或提示用户。",
      },
      {
        type: "table",
        headers: ["capacity", "行为", "适用场景"],
        rows: [
          ["0", "只处理空闲时刻到达的帧", "最严格的实时性，宁可丢也不等"],
          ["1", "允许一帧等待", "单帧延迟敏感、抖动中等"],
          ["4", "吸收短时抖动", "推理耗时波动较大的模型"],
          ["无界", "永不丢弃", "离线批处理，不适用于实时预览"],
        ],
      },
      {
        type: "p",
        text: "丢弃策略是产品决策。丢最旧意味着队列里始终保留最新画面，用户看到的是实时但可能跳变的场景；丢最新意味着已排队的帧都会被处理，画面连续但落后于现实。监控场景更在意不丢关键帧，预览场景更在意低延迟。无论选哪种，都要记录丢弃帧号，否则事后难判断卡顿来源。",
      },
      {
        type: "p",
        text: "只报告平均延迟会掩盖问题。均值 30 毫秒、最大值 400 毫秒的流水线，平均很好看，用户却会感到周期性卡顿。工程上至少同时看最大值、高分位与丢弃率。本挑战把处理数、丢弃数、均值、最大值与丢弃帧号一起输出。",
      },
    ],
    deepDive: [
      { type: "h", text: "从串行到流水线并行" },
      {
        type: "p",
        text: "上面的模型只有一个工作者，所有阶段串行。真实系统常把三个阶段拆开并行：推理线程处理第 n 帧时，预处理线程已经在准备第 n+1 帧。吞吐由最慢的阶段决定，单帧延迟反而略增，因为多了交接与同步。双缓冲就是为这种交接准备的最小结构：生产者写一块，消费者读另一块，用原子标志交换。",
      },
      {
        type: "code",
        title: "双缓冲的骨架",
        code: `struct Slot {
    std::vector<std::uint8_t> data;
    std::atomic<bool> ready{false};
};

Slot slots[2];
int writeIndex = 0;

// 生产者：填完第 writeIndex 块后置 ready
// 消费者：交换 writeIndex 与 readIndex，取走 ready 的那块
// 注意：交换之后生产者不能立刻覆盖仍在被读的缓冲`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "验收看尾延迟与丢弃率",
        text: "把平均延迟当作唯一指标，等于默认系统永远处于稳态。端侧的真实挑战是突发：后台任务抢占、温度升高降频、GC 或内存回收。用最大值与 p99 做验收，再配合丢弃率，才能覆盖这些瞬时故障。",
      },
    ],
    quiz: [
      {
        q: "实时预览场景下，为什么通常选择有界队列而不是无界队列？",
        options: [
          "无界队列会编译失败",
          "无界队列会让延迟随积压无限增长，最终既卡又占内存",
          "有界队列能提高模型精度",
          "有界队列不需要锁",
        ],
        answer: 1,
        explanation:
          "无界队列不丢帧，但积压会不断累积，端到端延迟线性上升，内存也随之增长；有界队列把过载显式化，用丢帧换取可预期的延迟上限。",
      },
      {
        q: "capacity 为 0 时，下列哪种帧会被处理？",
        options: [
          "所有到达的帧",
          "处理单元空闲时到达的帧，其余全部丢弃",
          "只有最后一帧",
          "一帧都不会被处理",
        ],
        answer: 1,
        explanation:
          "容量为 0 表示不允许排队：到达时若处理单元空闲就立即处理，否则直接丢弃。这是最激进的实时策略，不积压但丢弃率最高。",
      },
    ],
    interview: [
      {
        q: "线上反馈「预览越来越卡，重启就好」，你会如何定位？",
        a: "先看队列深度与丢弃率是否随时间上升，判断是消费端变慢还是生产端变快；再看单帧耗时的高分位与温度、后台任务的关系，确认是否存在降频或资源竞争；最后检查是否存在未释放的缓冲或线程泄漏。若重启即恢复，优先怀疑积压或泄漏，而不是模型本身变慢。",
      },
      {
        q: "如何为一条端侧流水线选择队列深度？",
        a: "先从延迟预算反推：允许的最大排队时间除以单帧耗时，就是能容忍的排队帧数；再结合耗时抖动实测，取能吸收常见突发的较小值。深度越大，抗抖动越强但尾延迟越差，通常从 1 到 2 开始，用真实设备上的 p99 与丢弃率验证后再调整。",
      },
    ],
    exercise: {
      title: "模拟有界队列的帧处理",
      brief:
        "读取队列容量与若干帧的到达时间、处理耗时，按单工作者模型模拟处理过程，输出处理数、丢弃数、延迟统计与被丢弃的帧号。",
      requirements: [
        "第一行读取 capacity 与帧数 n（0 ≤ capacity ≤ 8，1 ≤ n ≤ 200）",
        "随后 n 行读取 arrival 与 cost，均为非负整数毫秒，arrival 单调不减",
        "处理单元空闲时立即处理；忙时若队列未满则入队，否则丢弃该帧",
        "每帧延迟等于完成时刻减到达时刻；结束时必须清空队列",
        "输出 processed、dropped、mean（三位小数）、max（三位小数）、drop_ids",
      ],
      starter: `#include <iostream>
#include <vector>
#include <deque>
#include <iomanip>
#include <algorithm>

struct Frame {
    long long arrival = 0;
    long long cost = 0;
    int id = 0;
};

int main() {
    int capacity = 0, frames = 0;
    if (!(std::cin >> capacity >> frames)) return 0;

    std::vector<Frame> input(frames);
    for (int i = 0; i < frames; ++i) {
        std::cin >> input[i].arrival >> input[i].cost;
        input[i].id = i;
    }

    std::deque<Frame> waiting;
    long long cpu = 0;
    // TODO: 按到达顺序模拟处理、入队与丢弃
    // TODO: 汇总延迟并输出五项统计
    return 0;
}`,
      solution: `#include <iostream>
#include <vector>
#include <deque>
#include <iomanip>
#include <algorithm>

struct Frame {
    long long arrival = 0;
    long long cost = 0;
    int id = 0;
};

int main() {
    int capacity = 0, frames = 0;
    if (!(std::cin >> capacity >> frames)) return 0;

    std::vector<Frame> input(frames);
    for (int i = 0; i < frames; ++i) {
        std::cin >> input[i].arrival >> input[i].cost;
        input[i].id = i;
    }

    std::deque<Frame> waiting;
    std::vector<long long> latencies;
    std::vector<int> dropped;
    long long cpu = 0;

    auto run = [&](const Frame& frame) {
        const long long start = std::max(cpu, frame.arrival);
        cpu = start + frame.cost;
        latencies.push_back(cpu - frame.arrival);
    };

    for (const Frame& frame : input) {
        while (!waiting.empty() && cpu <= frame.arrival) {
            const Frame next = waiting.front();
            waiting.pop_front();
            run(next);
        }
        if (waiting.empty() && cpu <= frame.arrival) {
            run(frame);
        } else if (static_cast<int>(waiting.size()) >= capacity) {
            dropped.push_back(frame.id);
        } else {
            waiting.push_back(frame);
        }
    }
    while (!waiting.empty()) {
        const Frame next = waiting.front();
        waiting.pop_front();
        run(next);
    }

    long long total = 0;
    long long worst = 0;
    for (long long value : latencies) {
        total += value;
        worst = std::max(worst, value);
    }
    const double mean = latencies.empty()
        ? 0.0
        : static_cast<double>(total) / static_cast<double>(latencies.size());

    std::cout << "processed: " << latencies.size() << '\\n';
    std::cout << "dropped: " << dropped.size() << '\\n';
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "mean: " << mean << '\\n';
    std::cout << "max: " << static_cast<double>(worst) << '\\n';
    std::cout << "drop_ids:";
    for (int id : dropped) std::cout << ' ' << id;
    if (dropped.empty()) std::cout << " none";
    std::cout << '\\n';
    return 0;
}`,
      hint: "先写一个 run 辅助函数：start 取 cpu 与到达时间的较大者，cpu 推到 start 加耗时，延迟等于 cpu 减到达时间。到达新帧前先把能做的积压做完，再判断直接处理、入队还是丢弃。",
      success: "你已经把一条端侧流水线从帧到达到结果讲完整了。回头看这六个挑战，它们分别落在数值、图、内存、链接与调度上，却共享同一套方法：先把边界写清楚，再用可复现的输入验证。",
      tests: [
        {
          name: "两帧积压后恢复",
          stdin: "2 4\n0 10\n3 5\n4 2\n20 1\n",
          expected:
            "processed: 4\ndropped: 0\nmean: 9.000\nmax: 13.000\ndrop_ids: none\n",
        },
        {
          name: "容量为一持续丢帧",
          stdin: "1 5\n0 10\n1 1\n2 1\n3 1\n4 1\n",
          expected:
            "processed: 2\ndropped: 3\nmean: 10.000\nmax: 10.000\ndrop_ids: 2 3 4\n",
        },
        {
          name: "容量为零",
          stdin: "0 3\n0 5\n0 3\n7 2\n",
          expected: "processed: 2\ndropped: 1\nmean: 3.500\nmax: 5.000\ndrop_ids: 1\n",
        },
      ],
    },
  },
];
