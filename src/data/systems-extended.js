// 系统篇扩展：编译器优化、TLS 与运行库、交叉编译、二进制加固。
// 与 systems.js 保持同一套 lesson schema，供 tracks / 模块化装配使用。
export const SYSTEMS_EXTENDED_LESSONS = [
  {
    id: "compiler-optimizations",
    trackId: "systems",
    order: 0,
    chapter: "33 / 编译器优化",
    title: "中间表示与优化流水线：编译器在你背后做了什么",
    subtitle: "从 AST 到 IR 再到机器码，理解常量折叠、内联、循环优化、LTO 与 PGO 的真实取舍。",
    difficulty: 3,
    minutes: 40,
    tags: ["IR", "inlining", "loop-optimization", "LTO", "PGO"],
    objectives: [
      "描述前端、中端、后端各自负责什么，以及优化主要发生在哪一层",
      "解释常量折叠与常量传播如何互相喂料，并连锁触发其他优化",
      "说清内联、循环向量化的前提条件与代价",
      "判断 -O2/-O3、LTO、PGO 在性能、体积与可调试性之间的取舍",
    ],
    concepts: [
      {
        type: "p",
        text: "优化器只遵守一条契约：在不改变程序可观察行为的前提下，任意重写你的代码。C++ 标准把它称为 as-if 规则——只要最终行为（volatile 访问、I/O、原子操作的顺序、程序终止时的副作用）与抽象机一致，编译器可以做任何事。理解这条契约，才能解释为什么加了 -O2 之后断点会乱跳、变量会“消失”、甚至一段看起来无害的循环被整段删除。优化不是“让代码更聪明”，而是在一张等价变换的清单里，按代价模型挑选收益最大的那些。",
      },
      {
        type: "p",
        text: "现代编译器大致分三段。前端做词法与语法分析、语义检查与模板实例化，生成 AST；随后降级到中间表示，Clang 走 LLVM IR，GCC 走 GIMPLE，两者都是 SSA 形式——每个变量只被赋值一次，任何使用都能直接追溯到唯一的定义。中端在 SSA 上跑几十到上百个 pass，绝大多数优化都发生在这一层。后端做指令选择、寄存器分配与指令调度，把与机器无关的 IR 变成特定 CPU 的机器码。面试里问“这个优化发生在编译的哪个阶段”，答案几乎总是中端。",
      },
      {
        type: "code",
        title: "一段函数在 -O2 下的 IR",
        language: "cpp",
        code: `int scale(int x) {
    const int k = 3;
    int y = x * k;
    return y + 0;
}

// clang++ -S -O2 -emit-llvm 之后大致是：
// define i32 @_Z5scalei(i32 noundef %0) {
//   %2 = mul nsw i32 %0, 3
//   ret i32 %2
// }
//
// k 被折叠成立即数 3，y 被 mem2reg 提升成 SSA 值，
// “+ 0”被代数化简删掉，临时变量名彻底消失。`,
      },
      {
        type: "table",
        headers: ["优化", "前提条件", "失效的典型原因"],
        rows: [
          ["常量折叠 / 传播", "值在编译期已知且可精确表示", "浮点舍入模式、volatile、运行期输入"],
          ["mem2reg / SROA", "局部变量地址没有逃逸", "把 &x 传给外部函数、被指针捕获"],
          ["内联", "函数体可见，代价模型通过", "递归、虚调用、跨翻译单元且没有 LTO"],
          ["循环不变量外提", "计算无副作用、没有被别名写入", "循环体内可能抛异常或有函数调用"],
          ["自动向量化", "迭代次数可算、访存不重叠、无复杂分支", "指针别名、数据依赖、非连续访问"],
          ["死代码消除", "结果未被使用且没有任何副作用", "volatile 访问、原子操作、I/O"],
        ],
      },
      {
        type: "p",
        text: "常量折叠（constant folding）是在编译期把 2 * 3 直接算成 6；常量传播（constant propagation）是把“这个变量一定是 6”这个事实带到每一个使用点。两者会互相喂料：传播暴露新的可折叠表达式，折叠又产生新的常量，一直迭代到不动点。真正的收益通常不是省掉一条乘法，而是让分支条件、数组下标、函数指针目标变成编译期已知，从而连锁触发死代码消除、循环展开与去虚化。constexpr 是把同一件事前移到语言层的工具：它要求编译器在翻译期完成求值，写不出常量表达式就是硬错误，而不是“运行时再说”。",
      },
      {
        type: "code",
        title: "constexpr 与 volatile 的分工",
        language: "cpp",
        code: `constexpr int kSize = 4 * 1024;   // 编译期算好，运行期没有乘法
int table[kSize];                 // 不产生任何运行期初始化代码

volatile int sink;
void poke() {
    sink = 1;                     // 必须真实发生，不能被删除
    sink = 2;                     // 不能与上一条合并
}

// constexpr 把计算搬到编译期；volatile 禁止编译器假设访问可以省略。
// 两者方向相反：一个让优化更彻底，一个给优化划出禁区。`,
      },
      {
        type: "p",
        text: "内联不是简单的文本替换。编译器把调用点替换成被调用者的函数体，把实参映射到形参，然后在过程间再做一次优化：常量实参可能让整条分支消失，返回值可能被直接转发，多次调用的公共子表达式可能被合并。收益是消除调用开销、暴露跨函数优化机会；代价是代码膨胀、指令缓存压力、编译时间上升，以及调试信息与真实指令的对应关系变差。inline 关键字在现代 C++ 里的主要作用是允许同一函数在多个翻译单元中重复定义（头文件场景），对“是否真的内联”只有建议权；最终由代价模型决定，它会参考函数大小、调用次数、是否有 always_inline 属性以及当前优化级别。",
      },
      {
        type: "p",
        text: "循环是优化的主战场。LICM 把循环不变且无副作用的计算提到循环外；展开（unroll）减少分支开销，并给调度器更多指令级并行空间；向量化把标量循环改写成 SIMD，前提是迭代次数可计算、访存不越界、不同迭代之间没有依赖。面试常问“为什么我的循环没有被向量化”，最常见的答案不是编译器不行，而是别名：两个 int* 可能指向同一块内存，编译器不敢把读和写重排。restrict、__restrict，或者改用 std::span 并在接口上保证区间不重叠，往往立刻解锁向量化。浮点更麻烦，-ffast-math 允许重排与结合，换来吞吐却破坏 IEEE 语义与 NaN/Inf 的可预测性。",
      },
      {
        type: "table",
        headers: ["优化级别", "定位", "实际影响"],
        rows: [
          ["-O0", "不优化", "变量与语句一一对应，调试最准确，性能最差"],
          ["-O1", "基础优化", "编译快，适合大型项目的日常增量构建"],
          ["-O2", "生产默认", "内联与向量化较保守，性能与体积的性价比最高"],
          ["-O3", "激进优化", "更凶的展开与向量化，二进制明显变大，可能变慢"],
          ["-Os / -Oz", "体积优先", "移动端与嵌入式常用，用速度换下载体积"],
          ["-Og", "为调试优化", "保留变量与结构，接近 -O1，适合日常开发"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "断点乱跳不是 bug，是契约的一部分",
        text: "变量被寄存器化、语句被合并、函数被内联之后，调试信息只能近似描述机器码。逐行调试用 -Og；定位线上性能问题用 -O2/-O3 加 -g 并保留帧指针（-fno-omit-frame-pointer），否则 perf 拿到的是残缺的调用栈。发布前剥离符号时，务必归档一份带调试信息的二进制，并按 build-id 与线上版本对应。",
      },
      {
        type: "p",
        text: "传统编译以翻译单元为单位，跨文件的信息在编译期不可见：foo.cpp 不知道 bar.cpp 里的函数有多小，也不知道传进去的实参是不是常量。LTO 把 IR 写进目标文件，把优化推迟到链接期，于是编译器获得全程序视野：跨 TU 内联、去虚化、死代码消除、跨模块常量传播。代价是链接变慢、内存占用变高，而且 ODR 违例（两个 TU 给同一个 inline 函数不同定义）会从“碰巧能跑”变成“行为不可预测”。ThinLTO 用函数摘要加按需导入，在超大项目里把代价压回可接受范围，所以工业界更常见。",
      },
      {
        type: "p",
        text: "PGO 用真实运行数据指导优化：插桩模式（-fprofile-generate）记录每个分支与调用的次数，采样模式（如 perf）成本更低但精度略差，最后用 -fprofile-use 重新编译。它能显著改善分支布局（把冷代码挪出热路径）、内联决策（热函数更激进）与寄存器分配。风险在于训练集与实际流量不一致——用错误 profile 优化出来的二进制可能比不开 PGO 还慢；profile 数据必须跟版本绑定，过期数据比没有数据更糟。",
      },
    ],
    deepDive: [
      { type: "h", text: "SSA、phi 与不动点迭代" },
      {
        type: "p",
        text: "SSA 的关键约束是每个变量只有一次赋值。遇到 if-else 汇合时，同一个变量在两个分支各有一个版本，编译器插入 phi 节点在汇合点选择来源。这让“这个值从哪来”变成图上的可达性问题：常量传播只需沿 def-use 链走，死代码消除只需看 use 列表是否为空。把内存中的局部变量提升成 SSA 值的过程叫 mem2reg，它依赖变量地址没有逃逸——一旦你把 &x 传给外部函数，优化器就只能保守地把 x 留在栈上，后续一连串优化随之失效。",
      },
      {
        type: "code",
        title: "if-else 汇合处的 phi",
        language: "llvm",
        code: `int f(int c) {
    int y = 0;
    if (c > 0) y = 1; else y = 2;
    return y * 10;
}

// 优化后的 IR：
// entry:
//   %cmp = icmp sgt i32 %c, 0
//   br i1 %cmp, label %then, label %else
// then:
//   br label %merge
// else:
//   br label %merge
// merge:
//   %y = phi i32 [ 1, %then ], [ 2, %else ]
//   %r = mul nsw i32 %y, 10
//   ret i32 %r`,
      },
      {
        type: "p",
        text: "严格别名（strict aliasing）规定：通过不兼容类型的指针访问同一对象是未定义行为，char* 是例外。这条规则让编译器可以假设 int* 与 float* 不重叠，从而放心重排访存。很多“-O0 正确、-O2 崩溃”的代码，根因就是把 float 数组的地址强转成 int* 再读写；类型双关应该用 std::bit_cast 或 memcpy，它们是标准明确允许的。工程上如果必须容忍这类老代码，-fno-strict-aliasing 是逃生舱，但它会削弱优化，应该作为需要记录的例外，而不是默认选项。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "优化不是越多越好",
        text: "-O3 的激进内联与展开可能让二进制膨胀几倍，指令缓存命中率反而下降；对移动端，-Os 经常比 -O3 更快。编译时间、可调试性、可复现性都是成本。判断标准只有一个：真实负载上的端到端基准，而不是优化级别的数字大小。",
      },
      {
        type: "p",
        text: "写微基准时最容易踩的坑，是优化器把被测代码整段删掉：没有副作用的计算结果没人使用，死代码消除直接把它移除，于是你测到的是空循环。Google Benchmark 的 DoNotOptimize，或者 asm volatile(\"\" : : \"r\"(x) : \"memory\")，能制造一个编译器无法绕过的使用点。第二个坑是测到了冷缓存或错误的频率：固定输入规模、预热、多次取中位数，并和真实调用路径对照，否则微基准的结论无法外推。",
      },
    ],
    quiz: [
      {
        q: "关于 inline 关键字，哪项是准确的？",
        options: [
          "它强制编译器把函数体内联到每个调用点",
          "它主要解决多个翻译单元重复定义的问题，是否内联由代价模型决定",
          "它保证函数不会生成独立的符号",
          "它会让该函数关闭所有优化",
        ],
        answer: 1,
        explanation:
          "inline 的现代语义是允许同一函数在多个 TU 中出现定义（头文件场景），对真正内联只有建议权；是否展开由编译器根据函数大小、调用次数等代价模型决定。",
      },
      {
        q: "一段边界清晰的标量循环在 -O3 下没有被自动向量化，最可能的原因是？",
        options: [
          "没有给循环变量加 const",
          "编译器无法证明两个指针不重叠，且迭代次数在进入循环前不可计算",
          "循环体里没有调用 printf",
          "没有使用 register 关键字",
        ],
        answer: 1,
        explanation:
          "向量化要求无别名、无跨迭代依赖、迭代次数可计算、尾部可安全处理。指针别名是最常见的拦路虎，restrict 或 std::span 的契约往往能解锁。",
      },
    ],
    interview: [
      {
        q: "一段 while (flag) {} 在 -O2 下为什么可能被整个删掉？",
        a: "flag 是普通 bool、循环体没有副作用时，这个循环既不可观测，编译器也无法证明它会终止，标准允许实现假设线程最终会向前推进，于是优化器可以把它当作死代码删除，后面的语句“提前”执行。要表达真正的自旋等待，flag 必须是 std::atomic；volatile 只能保证访问不被省略，不提供同步语义。这也是无锁代码必须用原子类型而不是普通变量的原因。",
      },
      {
        q: "既然 LTO 能看到全程序，为什么编译器仍然不能随便把虚调用改成直接调用？",
        a: "去虚化需要证明动态类型唯一：类被标记 final、对象位于匿名命名空间、或者类型传播分析能排除其他派生类。LTO 只是让“全程序可见”成为可能，如果程序会 dlopen 插件，或有外部 TU 链接进来，新的派生类随时可能出现，激进去虚化就会改变语义。所以它通常配合 final、-fwhole-program 或显式的可见性控制使用。",
      },
    ],
    exercise: {
      title: "常量折叠栈式 IR",
      brief:
        "把一段栈式 IR 解析成表达式树，做一次常量折叠，再把折叠后的程序重新发射出来。输入 PUSH/LOAD/ADD/MUL 组成的后缀指令流，输出折叠结果与优化前后的算术指令数。",
      requirements: [
        "第一行读取整数 n，随后 n 行是指令：PUSH k、LOAD name、ADD 或 MUL",
        "栈式语义：PUSH/LOAD 压入一个值，ADD/MUL 弹出 b、a 后压入 a op b；最终栈中恰好剩一个值",
        "子树的叶子全是 PUSH 时，它可以在编译期求值为常量，整棵子树折叠成一条 PUSH",
        "按原顺序重新发射：常量子树输出 PUSH <值>，LOAD 原样输出，未折叠的 ADD/MUL 输出助记符",
        "先输出 folded:，再输出折叠后的每条指令，最后两行是 ops_before 与 ops_after（ADD/MUL 的数量）",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>
#include <cstdint>
#include <utility>

struct Node {
    int kind = 0;  // 0 = const, 1 = load, 2 = add, 3 = mul
    std::int64_t value = 0;
    std::string name;
    int left = -1;
    int right = -1;
};

int main() {
    int n = 0;
    std::cin >> n;

    std::vector<Node> nodes;
    std::vector<int> stack;

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::cin >> op;
        // TODO: 构造节点并维护操作数栈
        // PUSH k / LOAD name 直接入栈；ADD/MUL 弹出两个子节点
    }

    // TODO: 自底向上计算哪些节点是常量（子节点编号一定小于父节点）
    // TODO: 从根节点发射折叠后的指令，同时统计 ops_before / ops_after
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>
#include <cstdint>
#include <utility>

struct Node {
    int kind = 0;  // 0 = const, 1 = load, 2 = add, 3 = mul
    std::int64_t value = 0;
    std::string name;
    int left = -1;
    int right = -1;
};

int main() {
    std::ios::sync_with_stdio(false);
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Node> nodes;
    std::vector<int> stack;

    auto push = [&](Node node) {
        nodes.push_back(std::move(node));
        stack.push_back(static_cast<int>(nodes.size()) - 1);
    };

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "PUSH") {
            Node node;
            node.kind = 0;
            std::cin >> node.value;
            push(std::move(node));
        } else if (op == "LOAD") {
            Node node;
            node.kind = 1;
            std::cin >> node.name;
            push(std::move(node));
        } else {
            const int right = stack.back();
            stack.pop_back();
            const int left = stack.back();
            stack.pop_back();
            Node node;
            node.kind = (op == "ADD") ? 2 : 3;
            node.left = left;
            node.right = right;
            push(std::move(node));
        }
    }

    std::vector<char> constant(nodes.size(), 0);
    std::vector<std::int64_t> folded(nodes.size(), 0);
    for (std::size_t i = 0; i < nodes.size(); ++i) {
        const Node& node = nodes[i];
        if (node.kind == 0) {
            constant[i] = 1;
            folded[i] = node.value;
        } else if (node.kind >= 2 && constant[node.left] && constant[node.right]) {
            constant[i] = 1;
            folded[i] = node.kind == 2 ? folded[node.left] + folded[node.right]
                                       : folded[node.left] * folded[node.right];
        }
    }

    int opsBefore = 0;
    for (const Node& node : nodes) {
        if (node.kind >= 2) ++opsBefore;
    }

    std::vector<std::string> program;
    int opsAfter = 0;
    std::vector<std::pair<int, bool>> work;
    if (!stack.empty()) work.push_back({stack.back(), false});
    while (!work.empty()) {
        const auto [index, expanded] = work.back();
        work.pop_back();
        const Node& node = nodes[index];
        if (constant[index]) {
            program.push_back("PUSH " + std::to_string(folded[index]));
            continue;
        }
        if (node.kind == 1) {
            program.push_back("LOAD " + node.name);
            continue;
        }
        if (!expanded) {
            work.push_back({index, true});
            work.push_back({node.right, false});
            work.push_back({node.left, false});
        } else {
            ++opsAfter;
            program.push_back(node.kind == 2 ? "ADD" : "MUL");
        }
    }

    std::cout << "folded:\\n";
    for (const std::string& line : program) std::cout << line << '\\n';
    std::cout << "ops_before: " << opsBefore << '\\n';
    std::cout << "ops_after: " << opsAfter << '\\n';
    return 0;
}`,
      hint: "节点按后缀顺序创建，所以子节点编号一定小于父节点：一次正序遍历就能算出所有常量值，不需要递归或记忆化。发射时用显式栈做后序遍历，遇到常量子树直接输出一条 PUSH，不要再往下走。",
      success:
        "你已经完成了一次真实的中端优化：树形 IR、常量折叠、代码再发射。接下来把视角从编译期移到进程启动，看看 TLS 与 CRT 在你进入 main 之前做了什么。",
      tests: [
        {
          name: "全常量折叠",
          stdin: "5\nPUSH 2\nPUSH 3\nADD\nPUSH 4\nMUL\n",
          expected: "folded:\nPUSH 20\nops_before: 2\nops_after: 0\n",
        },
        {
          name: "只折叠常量子树",
          stdin: "5\nLOAD x\nPUSH 2\nPUSH 3\nADD\nMUL\n",
          expected: "folded:\nLOAD x\nPUSH 5\nMUL\nops_before: 2\nops_after: 1\n",
        },
        {
          name: "混合树与负数边界",
          stdin: "7\nPUSH 5\nLOAD a\nPUSH 6\nPUSH 7\nMUL\nADD\nADD\n",
          expected: "folded:\nPUSH 5\nLOAD a\nPUSH 42\nADD\nADD\nops_before: 3\nops_after: 2\n",
        },
      ],
    },
  },
  {
    id: "tls-runtime",
    trackId: "systems",
    order: 0,
    chapter: "34 / 运行库",
    title: "线程局部存储与运行库启动：谁在 main 之前运行",
    subtitle: "TLS 模型、CRT、全局构造、atexit——进程启动与退出之间那些看不见的代码。",
    difficulty: 3,
    minutes: 38,
    tags: ["TLS", "CRT", "libc", "atexit", "static-init"],
    objectives: [
      "说清 TLS 的四种访问模型及其代价与限制",
      "描述从 _start 到 main 再到 exit 的完整启动与退出路径",
      "解释全局构造、函数内 static 与 atexit 的注册顺序与陷阱",
      "理解静态初始化顺序问题，并给出三种工程解法",
    ],
    concepts: [
      {
        type: "p",
        text: "很多人把 main 当成程序的起点，但从内核的角度看，main 只是 CRT 调用的一个普通函数。execve 成功后，内核把 ELF 的 PT_LOAD 段映射进新的地址空间，建立栈与 vDSO，然后跳到 ELF 头里的 e_entry——那通常是 _start，来自 crt1.o。_start 从栈上取出 argc/argv/envp，按 ABI 对齐栈指针，把 init/fini 数组和 main 的地址交给 __libc_start_main，真正的初始化从这里开始。",
      },
      {
        type: "code",
        title: "在二进制里找到真正的入口",
        language: "bash",
        code: `# 入口不是 main
readelf -h ./app | grep Entry
objdump -d ./app | sed -n '/<_start>:/,+10p'

# 全局构造函数放在 .init_array，而不是 .init
readelf -x .init_array ./app
nm -C ./app | grep _GLOBAL__sub_I

# 观察 libc 启动流程
ltrace -e malloc+__libc_start_main ./app 2>/dev/null | head`,
      },
      {
        type: "p",
        text: "CRT 不是“一个库”，而是一组在链接时被悄悄拼进去的目标文件：crt1.o 提供入口，crti.o 与 crtn.o 负责 .init/.fini 段的前后缀，crtbegin/crtend 负责注册全局构造与析构。用 -nostartfiles 或 -nostdlib 时，这些都不会被自动带上，你得自己写 _start、自己调用 exit——内核模块、bootloader 与 freestanding 环境都是这么做的。交叉编译时找不到 crt1.o，往往不是代码问题，而是 sysroot 或工具链路径不对。",
      },
      {
        type: "table",
        headers: ["阶段", "执行者", "典型动作"],
        rows: [
          ["execve", "内核", "校验 ELF、建立地址空间、映射解释器与栈"],
          ["动态链接", "ld.so", "加载依赖、重定位、建立 TLS、调用 init"],
          ["libc 初始化", "__libc_start_main", "堆、stdio、locale、线程指针、栈保护 canary"],
          [".init_array", "CRT", "全局对象构造、constructor 属性函数"],
          ["main", "你的代码", "业务逻辑"],
          ["exit", "libc", ".fini_array、atexit 回调、flush、_exit"],
        ],
      },
      {
        type: "p",
        text: "全局对象的构造顺序是 C++ 最古老的陷阱之一。同一个翻译单元内按定义顺序构造，跨翻译单元的顺序标准没有规定，实践中通常由链接顺序决定。如果 A 的构造函数读取 B 的全局对象，而 B 尚未构造，你读到的是全零内存——这就是静态初始化顺序问题（SIOF）。三种常见解法：把全局对象换成函数内 static（首次调用时初始化，C++11 起保证线程安全）；用 constexpr/constinit 把初始化提到编译期；或者提供显式的 init()，在 main 里按依赖顺序调用。",
      },
      {
        type: "code",
        title: "SIOF 与函数内 static",
        language: "cpp",
        code: `// 跨翻译单元：构造顺序未指定
extern Logger g_logger;

struct Service {
    Service() { g_logger.write("boot"); }  // 可能访问未构造的对象
};
Service g_service;

// 安全：首次使用时初始化，C++11 起保证线程安全
Logger& logger() {
    static Logger instance;
    return instance;
}

// 更彻底：能在编译期算出来的，就不要留到运行期
constexpr Config kDefault{/* ... */};`,
      },
      {
        type: "p",
        text: "atexit 注册的函数在 exit 时逆序执行（LIFO）。全局与静态对象的析构并不神秘，它们通常通过 __cxa_atexit 注册到同一套机制里，所以析构与 atexit 回调共享一个栈，执行顺序由注册时刻决定——这也是“在全局对象析构之后还去使用它”极其危险的原因。exit 会 flush stdio、跑 atexit、跑 .fini_array；_exit/_Exit 直接进内核，不 flush、不析构。fork 出来的子进程如果调用 exit，可能把父进程缓冲区里的内容再 flush 一遍，造成重复输出，正确做法是 _exit。",
      },
      {
        type: "p",
        text: "线程局部存储（TLS）让每个线程拥有变量的独立实例。C++ 用 thread_local 声明，GCC 还有 __thread 扩展（只支持 POD 与常量初始化）。生命周期与线程绑定：线程创建时分配，线程退出时析构——带析构的 thread_local 需要 __cxa_thread_atexit 注册回调。初始化时机取决于是否常量初始化：能静态初始化的变量直接放进 TLS 镜像，由加载器准备好；需要动态初始化的变量在第一次执行到定义点时构造，并带一个 guard 变量。",
      },
      {
        type: "table",
        headers: ["TLS 模型", "寻址方式", "开销", "限制"],
        rows: [
          ["local-exec", "相对线程指针的固定偏移", "最低，一两条指令", "只能用于可执行文件，共享库不可用"],
          ["initial-exec", "GOT 中保存的偏移，加载期确定", "低，一次间接访存", "模块必须启动时已加载，dlopen 后受限"],
          ["general-dynamic", "调用 __tls_get_addr", "最高，函数调用加查表", "任意模块，dlopen 安全"],
          ["local-dynamic", "__tls_get_addr 加模块内偏移", "中等，可缓存结果", "仅同一模块内多次访问有优化空间"],
        ],
      },
      {
        type: "code",
        title: "thread_local 的语义",
        language: "cpp",
        code: `thread_local int tls_counter = 0;    // 每个线程独立，无需原子
thread_local std::string tls_name;   // 动态初始化，线程退出时析构

void on_request() {
    ++tls_counter;                   // 只属于当前线程，不存在数据竞争
    tls_name = "worker";             // 首次经过此处时构造
}

// 主线程、工作线程各有一份 tls_counter，互不影响。
// 线程结束时，tls_name 的析构函数会被调用。`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "initial-exec 不是免费的加速开关",
        text: "-ftls-model=initial-exec 让 TLS 访问只需一次 GOT 间接，但它要求模块在进程启动时就已经加载。对 dlopen 之后才载入的插件，静态 TLS 空间可能已经用完，glibc 会拒绝加载。插件、JNI 库这类按需加载的模块应该用默认的 general-dynamic，把热路径改成传参或缓存指针。",
      },
      {
        type: "p",
        text: "运行库的选择同样是 ABI 问题。libstdc++ 与 libc++ 的 std::string 布局不同（SSO 缓冲区大小、是否堆分配），异常与 RTTI 的实现也不同；同一个进程里混用两套标准库，跨边界传 std::string 几乎必然崩溃。静态链接 libc++ 能让每个库自带一份实现，但代价是体积膨胀、跨 .so 的 new/delete 不匹配，以及异常无法穿透。Android NDK 默认用 libc++_shared.so，打包时必须一起带上，且整个 App 只能有一份。",
      },
    ],
    deepDive: [
      { type: "h", text: "静态 TLS 与动态 TLS" },
      {
        type: "p",
        text: "链接器把所有 .tdata 与 .tbss 合并成一个 TLS 块，并给每个变量算好相对线程指针的偏移。主程序与启动时就加载的共享库，其 TLS 块在进程启动时一次性分配，偏移在链接期或加载期就能确定——这是 local-exec 与 initial-exec 的基础。而 dlopen 进来的库，模块数量在运行期才变化，线程的 TLS 块必须能动态增长；glibc 用 DTV（dynamic thread vector）保存每个模块的块地址，访问时先查 DTV 再取偏移，这正是 general-dynamic 更慢的原因。",
      },
      {
        type: "code",
        title: "TLS 访问在汇编里的样子（示意）",
        language: "asm",
        code: `# x86-64 local-exec
mov  %fs:0, %rax              # 线程指针
mov  %fs:tls_counter@tpoff, %eax

# aarch64 local-exec
mrs  x0, tpidr_el0            # 线程指针
ldr  w1, [x0, #:tprel_lo12:tls_counter]

# general-dynamic 则退化成一次函数调用：
# call __tls_get_addr@PLT`,
      },
      {
        type: "p",
        text: "函数内 static 的线程安全初始化由编译器生成的 guard 变量实现：进入时检查 guard，未初始化就调用 __cxa_guard_acquire，构造完成后 __cxa_guard_release；如果构造抛出异常，guard 会被释放，下次调用重试。这套机制不欢迎重入：同一个线程递归进入同一个初始化会卡在 guard 上，标准把这种递归视为未定义行为。它也是为什么单例的“双检锁”在 C++11 之后不再需要——函数内 static 已经替你保证了原子性与一次性。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "fork 之后只有调用线程活着",
        text: "fork 只复制调用 fork 的那个线程，其他线程在子进程里凭空消失，但它们持有的互斥锁仍然是锁住的状态，子进程再去加锁就会永久阻塞。同时 TLS 的内容被复制，而对应的线程已不存在。稳妥策略是 fork 后立刻 exec，或者用 pthread_atfork 在 fork 前后加解锁，并确保子进程只使用 async-signal-safe 的函数。",
      },
      {
        type: "p",
        text: "thread_local 的析构与模块生命周期纠缠在一起。如果某个线程还持有某个 dlopen 模块的 TLS，而另一个线程把模块 dlclose 了，析构函数就会在代码已被卸载之后执行——典型的 use-after-unload。glibc 用 __cxa_thread_atexit_impl 和模块引用计数尽量规避，但根本约束仍在：不要在线程存活期间卸载它用到的模块。长驻线程池加动态插件的组合，必须显式管理这个顺序。",
      },
    ],
    quiz: [
      {
        q: "关于 TLS 访问模型，哪项正确？",
        options: [
          "general-dynamic 最快，因为它直接相对线程指针寻址",
          "initial-exec 要求模块在进程启动时已加载，因此不适合 dlopen 之后才载入的插件",
          "local-exec 可以安全地用于任意共享库",
          "TLS 模型只影响代码体积，不影响性能",
        ],
        answer: 1,
        explanation:
          "initial-exec 依赖启动期就分配好的静态 TLS 偏移，dlopen 的模块可能分不到空间；local-exec 只能用于可执行文件本身；general-dynamic 最通用但最慢。",
      },
      {
        q: "两个不同翻译单元里各有一个全局对象，它们的构造顺序是？",
        options: [
          "按源文件名的字典序",
          "按对象名的字典序",
          "标准未规定，实践中常由链接顺序决定",
          "按构造函数的复杂度从小到大",
        ],
        answer: 2,
        explanation:
          "同一 TU 内按定义顺序构造，跨 TU 的顺序未指定。依赖这种顺序就是静态初始化顺序问题，应改用函数内 static 或 constexpr。",
      },
    ],
    interview: [
      {
        q: "全局对象的构造函数里调用 std::cout 安全吗？",
        a: "构造发生在 libc 初始化之后、main 之前，所以 std::cout 对象本身已经可用；但输出进入的是缓冲区，真正 flush 发生在 exit 或缓冲区满时。如果程序随后 _exit、被信号杀死或崩溃，这部分输出就丢了。更麻烦的是跨 TU 顺序未定义，你可能在另一个全局对象构造之前就用到它。稳妥做法是构造期不做 I/O，或只写日志并显式 flush。",
      },
      {
        q: "thread_local 变量能在信号处理函数里安全访问吗？",
        a: "访问本线程已初始化好的 TLS 是异步信号安全的；但 general-dynamic 模型的访问会调用 __tls_get_addr，它可能加锁或分配内存，不能出现在信号处理函数里。带动态初始化的 thread_local 更危险：首次访问会触发构造，构造过程可能加锁。信号处理函数里只应使用 local-exec/initial-exec 的 POD 型 TLS，或者干脆通过原子变量传递状态。",
      },
    ],
    exercise: {
      title: "TLS 块布局计算",
      brief:
        "为一个线程局部存储块排布变量：按声明顺序分配对齐后的偏移，区分有初始值的 .tdata 与零初始化的 .tbss，最后给出块的总大小与两段的大小。",
      requirements: [
        "第一行读取 n，随后 n 行：name size align kind，kind 为 data 或 zero",
        "每个变量起点向上对齐到自己的 align，输入保证 zero 变量不会出现在 data 变量之前",
        "按输入顺序输出 name: offset",
        "tdata 是最后一个 data 变量结束处的偏移，没有 data 变量时为 0",
        "total 是整体大小向上对齐到块内最大 align，tbss 等于 total 减去 tdata",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    // TODO: 向上取整到 alignment 的整数倍，alignment 为 0 时按 1 处理
    return value;
}

int main() {
    int n = 0;
    std::cin >> n;

    std::uint64_t cursor = 0;    // 下一个可用偏移
    std::uint64_t maxAlign = 1;  // 块内最大对齐
    std::uint64_t tdata = 0;     // 最后一个已初始化变量的结束位置

    for (int i = 0; i < n; ++i) {
        std::string name, kind;
        std::uint64_t size = 0, align = 1;
        std::cin >> name >> size >> align >> kind;
        // TODO: 对齐、输出偏移、推进 cursor、更新 maxAlign 与 tdata
    }

    // TODO: 计算 total 与 tbss 并输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    if (alignment <= 1) return value;
    return (value + alignment - 1) / alignment * alignment;
}

int main() {
    int n = 0;
    std::cin >> n;

    std::uint64_t cursor = 0;
    std::uint64_t maxAlign = 1;
    std::uint64_t tdata = 0;

    for (int i = 0; i < n; ++i) {
        std::string name, kind;
        std::uint64_t size = 0, align = 1;
        std::cin >> name >> size >> align >> kind;

        cursor = alignUp(cursor, align);
        std::cout << name << ": " << cursor << '\\n';
        cursor += size;
        maxAlign = std::max(maxAlign, align);
        if (kind == "data") tdata = cursor;
    }

    const std::uint64_t total = alignUp(cursor, maxAlign);
    std::cout << "tdata: " << tdata << '\\n';
    std::cout << "tbss: " << total - tdata << '\\n';
    std::cout << "total: " << total << '\\n';
    return 0;
}`,
      hint: "先对齐 cursor 再记录偏移，然后加 size。tdata 记录的是最后一个 data 变量结束的位置，不是 data 变量的个数。最后用块内最大对齐把 total 向上取整，多出来的尾部就是 .tbss 的填充。",
      success:
        "你已经能量化一个 TLS 块的大小与两段分布。接下来走出单机：target triple、sysroot 与 ABI 如何决定一份代码能不能在另一台机器上跑起来。",
      tests: [
        {
          name: "data 与 zero 分居两块",
          stdin: "3\nfoo 4 4 data\nbar 8 8 zero\nbaz 2 2 zero\n",
          expected: "foo: 0\nbar: 8\nbaz: 16\ntdata: 4\ntbss: 20\ntotal: 24\n",
        },
        {
          name: "对齐空洞与尾部填充",
          stdin: "3\na 4 8 data\nb 1 1 data\nc 4 4 data\n",
          expected: "a: 0\nb: 4\nc: 8\ntdata: 12\ntbss: 4\ntotal: 16\n",
        },
        {
          name: "只有零初始化变量",
          stdin: "1\nv 1 1 zero\n",
          expected: "v: 0\ntdata: 0\ntbss: 1\ntotal: 1\n",
        },
      ],
    },
  },
  {
    id: "cross-platform",
    trackId: "systems",
    order: 0,
    chapter: "35 / 交叉编译",
    title: "目标三元组、sysroot 与 ABI：一次编译，多处运行",
    subtitle: "target triple、端序与类型宽度如何决定你的二进制能不能在另一台机器上跑起来。",
    difficulty: 3,
    minutes: 40,
    tags: ["cross-compile", "target-triple", "sysroot", "ABI", "endianness"],
    objectives: [
      "解析 target triple 的 arch/vendor/os/env 结构，并说明三段式的歧义从何而来",
      "说清 sysroot 与工具链前缀在交叉编译中的作用，定位常见的链接失败",
      "区分端序、类型宽度与调用约定对可移植性的影响",
      "建立可复现、可在 CI 中验证的交叉构建流程",
    ],
    concepts: [
      {
        type: "p",
        text: "交叉编译要先分清三个角色：build 是编译工具链运行的机器，host 是编译器生成的程序运行的机器，target 是“这个编译器如果自己去编译代码，产物会运行在哪”。日常本机编译三者相同，只有 host 与 build 不同时才算交叉编译；三者都不同的情况叫 Canadian cross，常见于“在 x86 上构建一个跑在 arm 上、又能生成 mips 代码的编译器”。概念不清楚，讨论工具链配置时就会把 -target 与 --host 混为一谈。",
      },
      {
        type: "code",
        title: "两种常见的交叉构建入口",
        language: "bash",
        code: `# 直接用 clang 的 target 选项
clang++ --target=aarch64-linux-android21 \\
  --sysroot=$NDK/toolchains/llvm/prebuilt/darwin-x86_64/sysroot \\
  -fPIC -shared -o libengine.so engine.cpp

# 用 CMake 的 toolchain file（NDK 自带）
cmake -B build-android \\
  -DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake \\
  -DANDROID_ABI=arm64-v8a \\
  -DANDROID_PLATFORM=android-21

# 检查实际使用的目标与搜索路径
clang++ --target=aarch64-linux-android21 -dumpmachine
clang++ --target=aarch64-linux-android21 -### -c engine.cpp`,
      },
      {
        type: "p",
        text: "target triple 的标准结构是 arch-vendor-os-env。arch 决定指令集与指针宽度；vendor 多数时候被忽略（pc、unknown、apple、w64 都属于这一类）；os 决定系统调用接口与可执行文件格式（ELF、Mach-O、PE）；env 决定 ABI 细节（gnu、musl、android、msvc、eabi）。歧义出在三段式：aarch64-linux-android 是 arch-os-env，而 x86_64-apple-darwin 是 arch-vendor-os。工具链靠厂商白名单和规范化脚本消歧，这也是手写解析器最容易错的地方。",
      },
      {
        type: "table",
        headers: ["target triple", "arch", "os", "指针位宽"],
        rows: [
          ["x86_64-pc-linux-gnu", "x86_64", "linux", "64"],
          ["aarch64-linux-android", "aarch64", "linux", "64"],
          ["armv7a-linux-androideabi", "armv7a", "linux", "32"],
          ["x86_64-w64-windows-gnu", "x86_64", "windows", "64"],
          ["aarch64-apple-darwin", "aarch64", "darwin", "64"],
          ["riscv64-unknown-elf", "riscv64", "elf", "64"],
        ],
      },
      {
        type: "p",
        text: "sysroot 是目标系统的“根目录”：头文件与库都从这里找。交叉编译最经典的错误是用了宿主的头文件和库——编译通过、链接也过，运行时段错误或符号版本不匹配。clang 会先看 --sysroot，再看 --gcc-toolchain 或 -B 指定的目标 crt 对象，最后才退回宿主路径。找不到 crt1.o、crti.o，或者报出 __cxa_atexit@GLIBC_2.34 这类符号版本错误，几乎总是 sysroot 或库路径问题，而不是代码问题。用 -### 打印实际执行的子命令，是排查的第一步。",
      },
      {
        type: "p",
        text: "端序是字节在内存中的排列顺序，不是“位序”。x86 与 arm（默认）是小端，s390x、部分 mips 与 ppc 是大端。跨平台读写二进制必须显式约定字节序，C++20 的 std::endian 能在编译期判断，std::byteswap 负责转换，网络序固定为大端。JSON、Protobuf 这类文本或带显式长度编码的格式之所以流行，一部分原因就是绕开了端序与对齐的坑。反过来，直接用 memcpy 把结构体写进文件，是最典型的不可移植代码。",
      },
      {
        type: "code",
        title: "在编译期处理端序",
        language: "cpp",
        code: `#include <bit>
#include <cstdint>

constexpr bool kLittle = std::endian::native == std::endian::little;

std::uint32_t toBigEndian(std::uint32_t value) {
    if constexpr (std::endian::native == std::endian::big) {
        return value;
    } else {
        return std::byteswap(value);
    }
}

// 文件格式、网络协议一律按约定端序写入；
// 宿主端序只在内存计算时使用，不进入持久化数据。`,
      },
      {
        type: "p",
        text: "类型宽度是另一个隐形陷阱。标准只保证相对大小：sizeof(char) == 1，且 char ≤ short ≤ int ≤ long ≤ long long。真正让代码炸掉的是 LP64 与 LLP64 的差异：Linux/macOS 上 long 是 64 位，Windows 上 long 仍是 32 位；char 是否有符号由实现决定；wchar_t 在 Windows 是 16 位、在 Linux 是 32 位；long double 在 x86 是 80 位扩展精度、在 arm64 是 128 位、在 MSVC 是 64 位。协议、文件格式与跨语言接口只能使用 <cstdint> 的固定宽度类型，并用 static_assert 把假设钉死。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "sizeof 不是 ABI 承诺",
        text: "同一份头文件在不同编译器、不同标准库、不同选项下可能给出不同的结构体大小：packing、-fshort-enums、_GLIBCXX_USE_CXX11_ABI 都会改变布局。跨边界的数据结构要么显式指定布局并用固定宽度类型手写序列化，要么只传不透明句柄，让对方通过函数调用取字段。",
      },
      {
        type: "p",
        text: "调用约定属于 ABI 的一部分，而且不同平台差异很大。x86-64 SysV 用 rdi/rsi/rdx/rcx/r8/r9 传整型参数，xmm0-7 传浮点，返回值放在 rax/xmm0；Windows x64 用 rcx/rdx/r8/r9，还要求调用者为前四个参数预留 shadow space；arm64 用 x0-x7 与 v0-v7。大结构体按大小分类走寄存器或内存，返回大对象时用隐藏指针。这些差异意味着：同一个函数声明，在不同 ABI 下生成的机器码不兼容，混用目标文件会静默出错而不是报错。",
      },
      {
        type: "p",
        text: "可移植构建的关键是把“目标”写成配置，而不是写死在源码里。不要在代码里硬编码 /usr/include 或绝对路径；用 toolchain file 描述目标；用 CMAKE_FIND_ROOT_PATH_MODE_* 区分宿主工具与目标库；为每个 ABI 使用独立构建目录，避免缓存串味。CI 至少覆盖一个 32 位目标与一个不同 OS 的目标，并用 qemu-user 或真机跑冒烟测试——只验证“能编译”，等于什么都没验证。",
      },
      {
        type: "p",
        text: "浮点可移植性经常被忽略。除了 long double 宽度不同，x87 的 80 位中间结果、FMA 的融合（-ffp-contract）、以及 -ffast-math 都会改变数值结果。做数值敏感的跨平台功能时，固定 -ffp-contract=off、避免依赖 long double、保持算法顺序一致，并在测试里用容差比较而不是逐位相等。移动端 GPU 与 DSP 的浮点行为又不同，端到端一致性要靠统一的参考实现来守。",
      },
    ],
    deepDive: [
      { type: "h", text: "谁在决定 ABI：编译器、标准库与内核" },
      {
        type: "p",
        text: "ABI 是三方的契约：编译器决定调用约定与结构体布局，标准库决定类型实现（std::string 的 SSO 缓冲区大小、std::list 的节点结构），内核与加载器决定系统调用号与部分结构体布局。三者任意一个不匹配，二进制就不能互换。这也解释了为什么“升级编译器”有时会破坏二进制兼容：不是语言变了，而是某个 inline 函数的实现或某个类型的布局变了。",
      },
      {
        type: "code",
        title: "检查一个目标文件的身份",
        language: "bash",
        code: `file libengine.so
readelf -h libengine.so | grep -E 'Class|Data|Machine|Type'

# 确认工具链实际使用的三元组与搜索路径
clang++ --target=aarch64-linux-android21 -dumpmachine
clang++ --target=aarch64-linux-android21 -### -c engine.cpp 2>&1 | head -20`,
      },
      {
        type: "p",
        text: "sysroot 的搜索顺序值得背下来：clang driver 先看 --sysroot，再看 --gcc-toolchain 指向的目录，最后才回退到宿主路径。混用宿主库的典型症状，是链接期报出目标机上不存在的 GLIBC 版本符号，或者运行期加载了错误架构的 .so。用 -v 或 -### 看真实的 include 与 library 搜索列表，比猜测快得多。NDK 的 toolchain file 已经把这些都封装好了，自己手写参数时最容易漏掉 -B 与 crt 对象。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "格式工具可以跨平台，链接工具不行",
        text: "readelf、objdump、nm、strip 只是格式解析器，用宿主机的版本去分析 arm64 的 ELF 完全没问题。但 ld、as 与 crt 对象必须来自目标工具链：用宿主的 ld 去链接目标文件，得到的要么是格式错误，要么是看似成功却无法运行的产物。",
      },
      {
        type: "p",
        text: "面试常追问：同一份代码在 x86 上正常、在 arm 上 SIGBUS，为什么？最常见的原因是对齐。x86 允许大多数未对齐访存，armv7 对部分指令要求严格对齐，arm64 的普通加载允许未对齐，但原子与独占访问不允许。把 char* 强转成 int* 再解引用，就是典型的移植炸弹；另一个原因是 char 的符号性，把所有字节当成非负值处理时，0x80 以上的数据在两种平台上会得到不同结果。",
      },
    ],
    quiz: [
      {
        q: "在 x86_64-w64-windows-gnu 中，哪一段表示 ABI / 运行环境？",
        options: ["x86_64", "w64", "windows", "gnu"],
        answer: 3,
        explanation:
          "四段式的结构是 arch-vendor-os-env：x86_64 是架构，w64 是厂商/工具链标识，windows 是操作系统，gnu 表示使用 GNU 风格的 ABI 与运行库。",
      },
      {
        q: "交叉编译时链接器报 cannot find crt1.o，最应该先检查什么？",
        options: [
          "源码里是否包含了正确的头文件",
          "--sysroot 是否指向目标 sysroot，以及目标库与 crt 对象的搜索路径",
          "优化级别是不是 -O2",
          "编译器版本是不是最新",
        ],
        answer: 1,
        explanation:
          "crt1.o 提供入口 _start，来自目标系统的 C 运行库。找不到它说明链接器在宿主路径里找目标文件，问题在 sysroot / 工具链路径，而不是源码。",
      },
    ],
    interview: [
      {
        q: "交叉编译出的程序在目标机上提示 No such file or directory，但 file 显示它是合法的 ARM 可执行文件，为什么？",
        a: "这个错误通常不是文件不存在，而是 ELF 里 PT_INTERP 指定的动态加载器路径在目标机上不存在，例如 /lib/ld-linux-aarch64.so.1 缺失。也可能是 ABI 不匹配，比如 hard-float 与 soft-float 混用。用 readelf -l 看 interpreter，用 readelf -A 看 ARM 属性，或者临时改成静态链接，就能快速区分是加载器问题还是 ABI 问题。",
      },
      {
        q: "extern \"C\" 能保证 C++ 代码被 C 安全调用吗？",
        a: "它只关闭名字修饰，不改变调用约定、结构体布局、异常传播与类型大小。跨语言边界要用固定宽度类型、显式布局的结构体，异常不能穿过 C 栈帧，内存必须在同一侧分配与释放。工程上的标准做法是只暴露不透明句柄和一组 create/destroy/get/set 函数，把 C++ 类型完全藏在实现里。",
      },
    ],
    exercise: {
      title: "目标三元组解析器",
      brief:
        "解析一组 target triple，输出架构、操作系统、ABI 环境与指针位宽。重点处理三段式的厂商歧义、缺失字段与未知架构。",
      requirements: [
        "第一行读取 n，随后 n 行各是一个 target triple，用 - 分隔",
        "按 arch-vendor-os-env 解析：两段视为 arch-os；三段时若第二段是已知厂商（pc、unknown、none、apple、w64、ibm、sun、suse、redhat、wrs）则视为 arch-vendor-os，否则视为 arch-os-env；四段及以上按 arch-vendor-os-env 取前四段，多余段忽略",
        "架构到指针位宽的映射：x86_64/amd64/aarch64/arm64/riscv64/wasm64/mips64/ppc64/ppc64le/s390x 为 64；i386/i486/i586/i686/x86/arm/armv7/armv7a/thumbv7a/riscv32/wasm32/mips 为 32",
        "缺失的字段输出 none，未知架构的位宽输出 unknown",
        "每行输出 <triple> -> arch=<a> os=<o> env=<e> bits=<64|32|unknown>",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

std::vector<std::string> split(const std::string& text, char separator) {
    std::vector<std::string> parts;
    std::string current;
    // TODO: 按分隔符切分，保留空段
    return parts;
}

bool isVendor(const std::string& token) {
    // TODO: 判断是否为已知厂商段
    return false;
}

int pointerBits(const std::string& arch) {
    // TODO: 查表返回 64 / 32，未知返回 0
    return 0;
}

int main() {
    int n = 0;
    std::cin >> n;
    for (int i = 0; i < n; ++i) {
        std::string triple;
        std::cin >> triple;
        const std::vector<std::string> parts = split(triple, '-');
        // TODO: 解析 arch / os / env，并输出结果
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

std::vector<std::string> split(const std::string& text, char separator) {
    std::vector<std::string> parts;
    std::string current;
    for (char ch : text) {
        if (ch == separator) {
            parts.push_back(current);
            current.clear();
        } else {
            current.push_back(ch);
        }
    }
    parts.push_back(current);
    return parts;
}

bool isVendor(const std::string& token) {
    for (const char* vendor :
         {"pc", "unknown", "none", "apple", "w64", "ibm", "sun", "suse", "redhat", "wrs"}) {
        if (token == vendor) return true;
    }
    return false;
}

int pointerBits(const std::string& arch) {
    struct Entry {
        const char* name;
        int bits;
    };
    static const Entry table[] = {
        {"x86_64", 64},   {"amd64", 64},    {"i386", 32},    {"i486", 32},
        {"i586", 32},     {"i686", 32},     {"x86", 32},     {"aarch64", 64},
        {"arm64", 64},    {"arm", 32},      {"armv7", 32},   {"armv7a", 32},
        {"thumbv7a", 32}, {"riscv32", 32},  {"riscv64", 64}, {"wasm32", 32},
        {"wasm64", 64},   {"mips", 32},     {"mips64", 64},  {"ppc64", 64},
        {"ppc64le", 64},  {"s390x", 64},
    };
    for (const Entry& entry : table) {
        if (arch == entry.name) return entry.bits;
    }
    return 0;
}

int main() {
    int n = 0;
    std::cin >> n;
    for (int i = 0; i < n; ++i) {
        std::string triple;
        std::cin >> triple;
        const std::vector<std::string> parts = split(triple, '-');

        const std::string arch = parts[0];
        std::string os = "none";
        std::string env = "none";
        if (parts.size() == 2) {
            os = parts[1];
        } else if (parts.size() == 3) {
            if (isVendor(parts[1])) {
                os = parts[2];
            } else {
                os = parts[1];
                env = parts[2];
            }
        } else if (parts.size() >= 4) {
            os = parts[2];
            env = parts[3];
        }

        const int bits = pointerBits(arch);
        std::cout << triple << " -> arch=" << arch << " os=" << os << " env=" << env
                  << " bits=";
        if (bits == 0) {
            std::cout << "unknown";
        } else {
            std::cout << bits;
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "先切分再判断段数：两段只有 arch 与 os；三段要看第二段是不是厂商名，这一步决定了它是 arch-vendor-os 还是 arch-os-env；四段直接取后两段。未知架构返回 0，输出时映射成 unknown。",
      success:
        "你已经能读懂工具链的“身份证”，也知道 sysroot 与 ABI 会在哪里咬人。最后一节把视角转向安全：这些二进制在敌人眼里长什么样。",
      tests: [
        {
          name: "四个常见目标",
          stdin: "4\naarch64-linux-android\nx86_64-pc-linux-gnu\narmv7a-linux-androideabi\nx86_64-w64-windows-gnu\n",
          expected:
            "aarch64-linux-android -> arch=aarch64 os=linux env=android bits=64\nx86_64-pc-linux-gnu -> arch=x86_64 os=linux env=gnu bits=64\narmv7a-linux-androideabi -> arch=armv7a os=linux env=androideabi bits=32\nx86_64-w64-windows-gnu -> arch=x86_64 os=windows env=gnu bits=64\n",
        },
        {
          name: "两段式与厂商消歧",
          stdin: "2\nwasm32-wasi\nx86_64-apple-darwin\n",
          expected:
            "wasm32-wasi -> arch=wasm32 os=wasi env=none bits=32\nx86_64-apple-darwin -> arch=x86_64 os=darwin env=none bits=64\n",
        },
        {
          name: "未知架构与单段输入",
          stdin: "2\nmystery\nx86_64-unknown-none\n",
          expected:
            "mystery -> arch=mystery os=none env=none bits=unknown\nx86_64-unknown-none -> arch=x86_64 os=none env=none bits=64\n",
        },
      ],
    },
  },
  {
    id: "sandbox-security",
    trackId: "systems",
    order: 0,
    chapter: "36 / 二进制加固",
    title: "PIE、RELRO 与 seccomp：把攻击面一层层关掉",
    subtitle: "从链接选项到内核过滤，理解每一种加固真正防住了什么、又防不住什么。",
    difficulty: 3,
    minutes: 45,
    tags: ["PIE", "RELRO", "CFI", "seccomp", "hardening"],
    objectives: [
      "说清 PIE、RELRO、栈保护、CFI 各自切断利用链的哪一环",
      "解释 partial 与 full RELRO 的区别，以及 BIND_NOW 的启动代价",
      "用 seccomp 与最小权限收紧进程的能力边界",
      "建立可放进 CI 的二进制加固检查清单",
    ],
    concepts: [
      {
        type: "p",
        text: "内存安全漏洞的利用链通常有固定的几步：找到越界写或释放后使用；覆盖一个函数指针或返回地址；用 ROP/JOP 把 gadget 串起来；绕过 ASLR；最后执行 shellcode 或调用 system。每一种加固只切断链条上的一环，所以它们必须叠加使用，而不是互相替代。评估一份二进制时，先问“它能挡住哪一步”，再问“攻击者还剩下哪些路”。",
      },
      {
        type: "p",
        text: "PIE 与 RELRO 解决的是两个不同的问题。PIE 让代码段参与地址随机化：非 PIE 的可执行文件通常固定在 0x400000 附近，攻击者可以直接使用二进制里的 gadget 地址；-fPIE -pie 要求编译与链接两个阶段都打开，产物类型是 ET_DYN，Android 从 5.0 起要求 PIE，7.0 起直接拒绝非 PIE 的可执行文件。RELRO 保护的则是 GOT：延迟绑定让 .got.plt 在第一次调用前可写，攻击者只要能写一次任意地址，就能把某个 GOT 项改成 system；partial RELRO 只保护 .got，full RELRO（-z now / BIND_NOW）在启动时解析全部符号，再把整个 GOT 设为只读，代价是启动慢几十毫秒。注意 PIE 只随机化基址，不改变段内相对偏移：泄漏一个代码地址，就等于泄漏整个代码段的布局。",
      },
      {
        type: "table",
        headers: ["加固项", "切断哪一步", "典型绕过", "检查方式"],
        rows: [
          ["NX / 不可执行栈", "栈上执行 shellcode", "ROP / JOP", "readelf -l 看 GNU_STACK"],
          ["PIE + ASLR", "固定地址跳转", "任意一次信息泄漏", "readelf -h 的 Type 为 DYN"],
          ["full RELRO", "覆写 GOT", "其他可写函数指针", "readelf -l 有 GNU_RELRO 且 BIND_NOW"],
          ["Stack Canary", "线性栈溢出覆盖返回地址", "泄漏 canary、跳过检查", "符号表里有 __stack_chk_fail"],
          ["CFI", "伪造间接调用目标", "类型兼容的 gadget", "编译器插桩、间接调用前比较"],
          ["FORTIFY_SOURCE", "危险 libc 调用的越界", "非 glibc、未开优化", "-O2 且定义了 _FORTIFY_SOURCE"],
        ],
      },
      {
        type: "code",
        title: "一套典型的加固编译与链接选项",
        language: "bash",
        code: `-fstack-protector-strong      # 有数组或取地址的局部变量的函数插 canary
-D_FORTIFY_SOURCE=2           # 必须配合 -O1 以上才真正生效
-fPIE -pie                    # 位置无关可执行文件
-fvisibility=hidden           # 默认隐藏符号，缩小导出面
-Wl,-z,relro,-z,now           # full RELRO
-Wl,-z,noexecstack            # 显式要求不可执行栈
-Wl,--as-needed               # 去掉未使用的动态依赖

# 检查产物
readelf -hW app | grep Type
readelf -lW app | grep -E 'GNU_RELRO|GNU_STACK'
readelf -dW app | grep -E 'BIND_NOW|FLAGS'`,
      },
      {
        type: "p",
        text: "栈保护在函数入口写入一个随机 canary（glibc 放在 %fs:0x28 的 TLS 槽），返回前校验，失败就调用 __stack_chk_fail 并 abort。它只能防“连续写入覆盖返回地址”这一种模式，防不了任意地址写、堆溢出，也防不了先泄漏 canary 再精确覆盖。-fstack-protector 只保护带 char 数组的函数，strong 覆盖有数组或取地址局部变量的函数，all 覆盖所有函数——覆盖越广，性能与代码体积的代价越大。",
      },
      {
        type: "p",
        text: "CFI 针对的是间接调用。函数指针、虚函数、回调的目标在编译期无法确定，攻击者只要改掉一个指针就能绕过 canary。CFI 给每个函数一个类型签名，在间接调用前检查目标签名是否匹配：LLVM 的 -fsanitize=cfi 需要 -flto 做全程序类型分析，虚表检查用 -fsanitize=cfi-vcall。代价是必须全程序 LTO、每个间接调用多几条比较指令，并且可能与手写汇编、第三方二进制插件不兼容——通常需要留一个显式的逃生舱。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "加固不是免费的",
        text: "full RELRO 增加启动时间，CFI 要求全程序 LTO 并可能拒绝合法的跨模块回调，seccomp 会让某些系统调用直接失败从而改变程序行为，FORTIFY 在 -O0 下几乎退化成普通调用。上线前要在目标设备上跑完整回归，而不是只看 checksec 的勾。",
      },
      {
        type: "p",
        text: "seccomp-bpf 让进程安装一个 BPF 程序，按系统调用号与寄存器参数过滤，返回 ALLOW、ERRNO 或 KILL。它不能阻止已经获得代码执行的攻击者做被允许的事，但能把“任意读写文件、起进程、连网络”收缩到极小集合。使用前要先 prctl(PR_SET_NO_NEW_PRIVS, 1)，否则非特权进程装不了过滤器；容器运行时（Docker 默认 seccomp profile）与 Android 的 zygote 都靠它收窄攻击面。过滤器一旦安装就不可撤销，所以要在完成所有初始化之后再装。",
      },
      {
        type: "code",
        title: "一个只放行 read/write 的过滤器（示意）",
        language: "c",
        code: `#include <linux/filter.h>
#include <linux/seccomp.h>
#include <stddef.h>
#include <sys/prctl.h>
#include <sys/syscall.h>

// 只允许 read / write，其余系统调用一律返回 EPERM
struct sock_filter filter[] = {
    BPF_STMT(BPF_LD | BPF_W | BPF_ABS, offsetof(struct seccomp_data, nr)),
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_read, 0, 1),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
    BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_write, 0, 1),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),
    BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | EPERM),
};

struct sock_fprog prog = {
    .len = sizeof(filter) / sizeof(filter[0]),
    .filter = filter,
};

prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);
prctl(PR_SET_SECCOMP, SECCOMP_MODE_FILTER, &prog);
// 此后任何未列出的系统调用都会失败，且无法撤销`,
      },
      {
        type: "p",
        text: "最小权限是比任何编译选项都更可靠的一层。降权到专用用户、把 root 拆成 capabilities（例如只保留 CAP_NET_BIND_SERVICE）、用 namespace 隔离、只读挂载、no_new_privs、限制文件描述符与内存（rlimit / cgroup）。原则是：进程只拥有完成当前任务所需的最小集合，并且这些权限在使用后立即放弃。setuid 程序尤其危险，环境变量、LD_PRELOAD、当前目录、继承的文件描述符都可能被攻击者控制。",
      },
      {
        type: "list",
        items: [
          "构建后断言 ELF Type 是 DYN，且 PT_INTERP 指向目标系统的加载器",
          "断言存在 GNU_RELRO 段，动态段里有 BIND_NOW 标志",
          "断言符号表里存在 __stack_chk_fail，且没有 TEXTREL",
          "断言 GNU_STACK 没有可执行权限，导出符号数量在预期范围内",
          "把 checksec 风格的检查写成脚本，失败即让 CI 红掉",
        ],
      },
      {
        type: "p",
        text: "最后要清楚加固的边界。所有二进制加固都假设攻击者已经能控制数据流；逻辑漏洞（越权、注入、SSRF）、供应链投毒、以及被破坏的 W^X（JIT 或 mprotect 造出的可写可执行内存）都不在覆盖范围内。真正的安全是分层：输入校验、最小权限、沙箱、监控与快速回滚。把 checksec 全绿当成“安全认证”，是工程上最危险的自欺。",
      },
    ],
    deepDive: [
      { type: "h", text: "GOT、PLT 与 RELRO 的真实布局" },
      {
        type: "p",
        text: ".got 存放全局偏移（数据符号的运行时地址），.got.plt 存放函数跳转目标，前三个槽位保留给 dynamic、link_map 与 dl_runtime_resolve。partial RELRO 下 .got 只读而 .got.plt 可写，所以针对函数指针的 GOT 覆写依然可行；full RELRO 把两者都放进 GNU_RELRO 段，重定位完成后整段被 mprotect(PROT_READ)。这也是为什么 full RELRO 会拖慢启动：所有符号必须在开始执行前解析完。",
      },
      {
        type: "code",
        title: "观察 RELRO 与 PLT",
        language: "bash",
        code: `readelf -lW app | grep -A1 GNU_RELRO
objdump -d -j .plt app | head
readelf -dW app | grep -E 'BIND_NOW|FLAGS'

# 运行时看内存权限：RELRO 段应该是 r--p
cat /proc/self/maps | grep -i relro`,
      },
      {
        type: "p",
        text: "栈保护与异常展开的交互容易被忽略。正常抛异常时，展开器会经过每个帧的 landing pad，canary 校验照常执行；而 setjmp/longjmp 直接跳过了中间的 epilogue，既不做 canary 校验，也不跑析构——这正是 longjmp 在 C++ 里危险的原因之一。另一个细节是 canary 的粒度：它按线程随机，而不是按函数，所以泄漏一次就全线失守。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "seccomp 无法按路径名过滤",
        text: "BPF 只能看到寄存器里的标量参数，不能解引用用户态指针去读路径字符串；即使能读，检查与使用之间路径也可能被替换（TOCTOU）。要按路径限制文件访问，应该用 Landlock、AppArmor/SELinux，或者先打开目录 fd 再用 openat 把权限收敛到句柄上。",
      },
      {
        type: "p",
        text: "面试常追问：PIE、full RELRO、canary、NX 全开就安全了吗？不。它们只提高内存破坏漏洞的利用成本：一次信息泄漏可以绕过 ASLR，堆溢出不受 canary 保护，JIT 或 mprotect 产生的可写可执行页可以直接执行代码，而逻辑漏洞完全不受影响。安全评估要看攻击面与数据流，而不是勾选清单；加固的意义是让攻击者从“一条命令”变成“一条需要多个漏洞配合的链”。",
      },
    ],
    quiz: [
      {
        q: "full RELRO 相比 partial RELRO 多了什么？",
        options: [
          "加密 GOT 中的地址",
          "在启动时解析全部符号，并把整个 GOT（含 .got.plt）设为只读",
          "随机化栈的起始地址",
          "禁止程序调用 dlopen",
        ],
        answer: 1,
        explanation:
          "partial RELRO 只保护 .got，.got.plt 仍可写；full RELRO 通过 BIND_NOW 在启动时完成全部重定位，然后把整段 GOT 置为只读，代价是启动变慢。",
      },
      {
        q: "关于 CFI，哪项描述是正确的？",
        options: [
          "它在运行时检查每个整数运算是否溢出",
          "它限制间接调用的目标必须是类型匹配的函数，通常依赖 LTO 做全程序分析",
          "它不需要编译器插桩，只靠内核实现",
          "它主要防御栈上的缓冲区溢出",
        ],
        answer: 1,
        explanation:
          "CFI 给函数类型签名并在间接调用前校验，需要编译器插桩与全程序类型信息（通常配合 LTO）。栈溢出是 canary 的职责，整数溢出是 UBSan 的职责。",
      },
    ],
    interview: [
      {
        q: "为什么 -D_FORTIFY_SOURCE=2 在 -O0 下基本不起作用？",
        a: "FORTIFY 依赖 __builtin_object_size 在优化阶段推断缓冲区大小；没有内联与常量传播时，编译器无法确定对象边界，检查宏会退化成普通的 memcpy/strcpy 调用。所以它必须配合 -O1 以上使用，而且对通过指针传入、大小不可知的缓冲区天然无效。它是“能证明才检查”，不是运行时哨兵。",
      },
      {
        q: "seccomp 能不能限制 open() 只能打开某个目录下的文件？",
        a: "不能。seccomp-bpf 只能检查系统调用号与寄存器里的标量参数，无法解引用用户态指针去读路径字符串；即使能读，检查与使用之间路径也可能被替换，形成 TOCTOU。按路径限制应该用 Landlock、AppArmor/SELinux，或者先打开目录 fd，再用 openat 与文件描述符权限把访问收敛到句柄上。",
      },
    ],
    exercise: {
      title: "二进制加固评分器",
      brief:
        "解析一组二进制的加固开关，计算加权得分与加固等级。重点处理缺省值、后写覆盖先写，以及 full RELRO 需要 RELRO 与 NOW 同时成立这一细节。",
      requirements: [
        "第一行读取 q，随后 q 行：二进制名，后面跟零个或多个开关",
        "开关取值：PIE/NOPIE、RELRO/NORELRO、NOW/LAZY、CANARY/NOCANARY、CFI/NOCFI，同一开关多次出现时以最后一次为准，未出现视为关闭",
        "计分：PIE 2 分；RELRO 1 分；在 RELRO 成立的前提下 NOW 再 1 分；CANARY 2 分；CFI 2 分",
        "relro 状态输出 full（RELRO 且 NOW）、partial（RELRO 且非 NOW）或 none",
        "得分 ≥ 6 为 hardened，≥ 3 为 moderate，其余为 weak",
        "输出 name: pie=.. relro=.. now=.. canary=.. cfi=.. score=.. level=..",
      ],
      starter: `#include <iostream>
#include <string>

struct Flags {
    bool pie = false;
    bool relro = false;
    bool now = false;
    bool canary = false;
    bool cfi = false;
};

int main() {
    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string name;
        std::cin >> name;
        std::string rest;
        std::getline(std::cin, rest);

        Flags flags;
        // TODO: 按空白切分 rest，逐个应用开关（后写覆盖先写）
        // TODO: 计算 score、relro 状态与 level
        // TODO: 按指定格式输出
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <string>

struct Flags {
    bool pie = false;
    bool relro = false;
    bool now = false;
    bool canary = false;
    bool cfi = false;
};

int main() {
    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string name;
        std::cin >> name;

        std::string rest;
        std::getline(std::cin, rest);

        Flags flags;
        std::string token;
        auto flush = [&]() {
            if (token.empty()) return;
            if (token == "PIE") flags.pie = true;
            else if (token == "NOPIE") flags.pie = false;
            else if (token == "RELRO") flags.relro = true;
            else if (token == "NORELRO") flags.relro = false;
            else if (token == "NOW") flags.now = true;
            else if (token == "LAZY") flags.now = false;
            else if (token == "CANARY") flags.canary = true;
            else if (token == "NOCANARY") flags.canary = false;
            else if (token == "CFI") flags.cfi = true;
            else if (token == "NOCFI") flags.cfi = false;
            token.clear();
        };
        for (char ch : rest) {
            if (ch == ' ' || ch == '\\t') flush();
            else token.push_back(ch);
        }
        flush();

        const int score = (flags.pie ? 2 : 0) + (flags.relro ? 1 : 0) +
                          (flags.relro && flags.now ? 1 : 0) +
                          (flags.canary ? 2 : 0) + (flags.cfi ? 2 : 0);

        std::string relro = "none";
        if (flags.relro) relro = flags.now ? "full" : "partial";

        std::string level = "weak";
        if (score >= 6) level = "hardened";
        else if (score >= 3) level = "moderate";

        std::cout << name << ": pie=" << (flags.pie ? "yes" : "no")
                  << " relro=" << relro << " now=" << (flags.now ? "yes" : "no")
                  << " canary=" << (flags.canary ? "yes" : "no")
                  << " cfi=" << (flags.cfi ? "yes" : "no") << " score=" << score
                  << " level=" << level << '\\n';
    }
    return 0;
}`,
      hint: "用 getline 把名字之后的一整行读进来再切分，这样没有开关的行也能正确处理。每个开关都被处理成“把某个 bool 设为 true 或 false”，天然实现后写覆盖先写。NOW 只有在 RELRO 成立时才额外加分，但 now= 字段仍按原始值输出。",
      success:
        "你已经把加固选项翻译成了可度量的评分，也看清了每一项的边界。回到开头：从编译器优化到二进制加固，这条链路正是“程序的一生”在工具链里的完整投影。",
      tests: [
        {
          name: "全副武装",
          stdin: "1\napp PIE RELRO NOW CANARY CFI\n",
          expected:
            "app: pie=yes relro=full now=yes canary=yes cfi=yes score=8 level=hardened\n",
        },
        {
          name: "后写覆盖先写",
          stdin: "1\nlib NORELRO RELRO LAZY NOCANARY PIE NOPIE\n",
          expected:
            "lib: pie=no relro=partial now=no canary=no cfi=no score=1 level=weak\n",
        },
        {
          name: "默认值与等级边界",
          stdin: "3\nplain\nedge3 PIE RELRO\nedge2 PIE\n",
          expected:
            "plain: pie=no relro=none now=no canary=no cfi=no score=0 level=weak\nedge3: pie=yes relro=partial now=no canary=no cfi=no score=3 level=moderate\nedge2: pie=yes relro=none now=no canary=no cfi=no score=2 level=weak\n",
        },
      ],
    },
  },
];
