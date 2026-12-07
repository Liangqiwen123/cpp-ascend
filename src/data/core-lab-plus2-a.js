// Native Atlas · Core 语言基础扩展（类型推导 / 编译期函数 / 立即函数）
// 与 core.js 共用同一套 schema：concepts 只使用 p / h / code / table / callout / pipeline / list。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖外部库与文件系统。

export const CORE_LAB_PLUS2_A_LESSONS = [
  {
    id: "auto-deduction",
    trackId: "core",
    order: 9,
    chapter: "C13 / 类型推导",
    title: "auto 与类型推导：让编译器说出类型",
    subtitle: "auto 不是「随便」，它按模板实参推导的规则精确落地。",
    difficulty: 2,
    minutes: 22,
    tags: ["auto", "decltype", "结构化绑定", "类型推导"],
    objectives: [
      "说清 auto 在值、引用与 const 三种写法下分别推导出什么",
      "用 decltype 与 decltype(auto) 保留表达式的引用与 const 属性",
      "用结构化绑定拆解 pair、struct 与 map 元素而不产生多余拷贝",
    ],
    concepts: [
      {
        type: "p",
        text: "auto 不是动态类型，也不是「忽略类型」。写 auto x = expr; 时，编译器在编译期按模板实参推导的规则，从初始化表达式算出一个确定的类型，之后 x 的类型不再改变。它省掉的是重复的类型名，不是类型检查。真正的坑在于：auto 默认按值推导，会丢掉引用与顶层 const，于是「看起来是别名」的写法可能悄悄复制了一份对象。",
      },
      {
        type: "code",
        title: "四种写法，四种类型",
        code:
          "#include <vector>\n" +
          "\n" +
          "std::vector<long long> values{3, 8, 5};\n" +
          "\n" +
          "auto a = values[0];         // long long：独立副本\n" +
          "auto& b = values[0];        // long long&：原元素别名\n" +
          "const auto& c = values[0];  // const long long&：只读别名\n" +
          "auto* p = &values[0];       // long long*：指针\n",
      },
      {
        type: "h",
        text: "按值推导会剥掉什么",
      },
      {
        type: "list",
        items: [
          "顶层 const 与 volatile 被丢弃：const int 的 auto 副本是 int",
          "引用被丢弃：auto 从引用表达式推导时得到被引用对象的类型",
          "数组与函数退化为指针：int[4] 推导为 int*，函数名推导为函数指针",
          "底层 const 保留：const int* 推导为 const int*，指向的内容仍然只读",
          "花括号初始化有单独规则：auto x = {1, 2, 3} 得到 std::initializer_list<int>",
        ],
      },
      {
        type: "p",
        text: "decltype 的规则与 auto 不同，它保留表达式的类型与值类别。对未加括号的名字，decltype(name) 给出声明时的类型；对加括号的表达式，decltype((name)) 得到引用类型，因为左值表达式带引用。这个差别是 decltype(auto) 能原样转发返回值的基础：return 表达式用 decltype(auto) 时，括号会决定返回的是值还是引用。",
      },
      {
        type: "code",
        title: "decltype 与 decltype(auto)",
        code:
          "long long total = 10;\n" +
          "const long long& ref = total;\n" +
          "\n" +
          "using A = decltype(total);        // long long\n" +
          "using B = decltype((total));      // long long&\n" +
          "using C = decltype(ref);          // const long long&\n" +
          "\n" +
          "decltype(auto) front(std::vector<long long>& v) {\n" +
          "    return (v.at(0));             // 括号让它返回 long long&\n" +
          "}\n",
      },
      {
        type: "table",
        headers: ["写法", "推导结果", "典型用途"],
        rows: [
          ["auto x = expr;", "值类型，去掉引用与顶层 const", "需要独立副本或小标量"],
          ["auto& x = expr;", "左值引用，保留 const", "修改容器元素"],
          ["const auto& x = expr;", "const 左值引用，可绑定临时对象", "只读遍历大对象"],
          ["decltype(auto) x = expr;", "按 decltype 规则保留引用与 const", "完美转发返回值"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "代理类型会被 auto 固化",
        text: "vector<bool> 的 operator[] 返回代理对象而不是 bool&，auto bit = bits[0] 推导出的是这个代理类型；它通常持有指向容器内部的指针，容器销毁或扩容后代理就悬垂。Eigen 表达式模板、std::bitset 的 reference 也有类似行为。遇到这类返回代理的接口，显式写 bool 或 const auto&，别让 auto 替你决定。",
      },
      {
        type: "h",
        text: "结构化绑定：一次拆开多个名字",
      },
      {
        type: "code",
        title: "pair、struct 与 map",
        code:
          "#include <algorithm>\n" +
          "#include <map>\n" +
          "#include <string>\n" +
          "#include <vector>\n" +
          "\n" +
          "std::vector<long long> values{3, 8, 5};\n" +
          "\n" +
          "struct Range { int lo; int hi; };\n" +
          "\n" +
          "Range r{3, 9};\n" +
          "auto [lo, hi] = r;                      // 拷贝两个成员\n" +
          "\n" +
          "std::map<std::string, int> hits{{\"a\", 2}};\n" +
          "for (const auto& [key, value] : hits) { // 绑定 pair<const string, int>\n" +
          "    // key 是 const std::string&，value 是 const int&\n" +
          "}\n" +
          "\n" +
          "auto [minIt, maxIt] = std::minmax_element(values.begin(), values.end());\n",
      },
      {
        type: "p",
        text: "结构化绑定的本质是编译器引入一个隐藏对象，再用名字绑定它的子对象：auto [a, b] 拷贝一份，auto& [a, b] 绑定引用。绑定名字不是变量，不能取地址后再当独立对象使用；C++20 起 lambda 可以按值捕获结构化绑定，C++17 则不行。遍历 map 时写 const auto& [key, value]，既避免拷贝 pair，也明确 key 只读。",
      },
      {
        type: "pipeline",
        title: "先问用途，再选写法",
        items: [
          { key: "01", title: "需要改原对象", text: "用 auto&，并确认对象在作用域内一直存活" },
          { key: "02", title: "只读大对象或临时对象", text: "用 const auto&，避免拷贝且能延长临时对象寿命" },
          { key: "03", title: "需要独立副本或小标量", text: "用 auto，明确表达「我拿到的是自己的值」" },
          { key: "04", title: "要保留引用与值类别", text: "用 decltype(auto)，注意 return 表达式是否带括号" },
          { key: "05", title: "返回类型是公开契约", text: "显式写出类型，别让调用方去读实现" },
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "auto 提升可读性，但要留住接口",
        text: "函数返回类型、公共 API、跨模块边界应显式写出类型，因为读者需要不进去看实现就知道契约。局部变量、迭代器、lambda 参数用 auto 减少噪音。评审时重点看三处：auto 是否复制了大对象、是否意外存下代理、是否把 const 丢掉后改出了不该改的状态。",
      },
    ],
    exercise: {
      title: "auto 推导实验室",
      brief:
        "用一组命令驱动一个整数序列，分别用 auto 值拷贝、auto& 引用、const auto& 与结构化绑定完成操作。程序把每一步的推导结果打印出来，让「拷贝还是别名」变成可见的差异。",
      requirements: [
        "支持 push / copy / ref / range / sum / end 六种命令，读到 end 结束",
        "copy <index> <delta> 用 auto 按值推导副本，输出 copy 与 origin 两行，原值不变",
        "ref <index> <delta> 用 auto& 绑定元素，输出 ref 与 origin 两行，原值被修改",
        "range 用结构化绑定接住 minmax_element 的结果，空序列输出 min: none 与 max: none",
        "index 越界输出 error: index out of range 且不修改容器；sum 使用 auto total = 0LL",
      ],
      starter:
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "int main() {\n" +
        "    std::vector<long long> values;\n" +
        "    std::string command;\n" +
        "    while (std::cin >> command) {\n" +
        "        if (command == \"end\") break;\n" +
        "        if (command == \"push\") {\n" +
        "            long long value = 0;\n" +
        "            std::cin >> value;\n" +
        "            values.push_back(value);\n" +
        "        } else if (command == \"copy\") {\n" +
        "            // TODO: 读取 index 与 delta，用 auto 推导副本，输出 copy 与 origin\n" +
        "        } else if (command == \"ref\") {\n" +
        "            // TODO: 读取 index 与 delta，用 auto& 绑定元素，输出 ref 与 origin\n" +
        "        } else if (command == \"range\") {\n" +
        "            // TODO: 空序列输出 none，否则用结构化绑定接住 minmax_element\n" +
        "        } else if (command == \"sum\") {\n" +
        "            // TODO: 用 auto total = 0LL 与 const auto& 遍历累加\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <algorithm>\n" +
        "#include <cstddef>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <vector>\n" +
        "\n" +
        "int main() {\n" +
        "    std::vector<long long> values;\n" +
        "    std::string command;\n" +
        "    while (std::cin >> command) {\n" +
        "        if (command == \"end\") break;\n" +
        "        if (command == \"push\") {\n" +
        "            long long value = 0;\n" +
        "            std::cin >> value;\n" +
        "            values.push_back(value);\n" +
        "        } else if (command == \"copy\") {\n" +
        "            std::size_t index = 0;\n" +
        "            long long delta = 0;\n" +
        "            std::cin >> index >> delta;\n" +
        "            if (index >= values.size()) {\n" +
        "                std::cout << \"error: index out of range\\n\";\n" +
        "                continue;\n" +
        "            }\n" +
        "            auto copy = values[index];\n" +
        "            copy += delta;\n" +
        "            std::cout << \"copy: \" << copy << \"\\n\";\n" +
        "            std::cout << \"origin: \" << values[index] << \"\\n\";\n" +
        "        } else if (command == \"ref\") {\n" +
        "            std::size_t index = 0;\n" +
        "            long long delta = 0;\n" +
        "            std::cin >> index >> delta;\n" +
        "            if (index >= values.size()) {\n" +
        "                std::cout << \"error: index out of range\\n\";\n" +
        "                continue;\n" +
        "            }\n" +
        "            auto& slot = values[index];\n" +
        "            slot += delta;\n" +
        "            std::cout << \"ref: \" << slot << \"\\n\";\n" +
        "            std::cout << \"origin: \" << values[index] << \"\\n\";\n" +
        "        } else if (command == \"range\") {\n" +
        "            if (values.empty()) {\n" +
        "                std::cout << \"min: none\\nmax: none\\n\";\n" +
        "            } else {\n" +
        "                const auto& [lo, hi] = std::minmax_element(values.begin(), values.end());\n" +
        "                std::cout << \"min: \" << *lo << \"\\n\";\n" +
        "                std::cout << \"max: \" << *hi << \"\\n\";\n" +
        "            }\n" +
        "        } else if (command == \"sum\") {\n" +
        "            auto total = 0LL;\n" +
        "            for (const auto& value : values) total += value;\n" +
        "            std::cout << \"sum: \" << total << \"\\n\";\n" +
        "        }\n" +
        "    }\n" +
        "    return 0;\n" +
        "}\n",
      hint: "copy 分支用 auto 声明局部变量，ref 分支写 auto&；range 分支先用 std::minmax_element，再用 const auto& [lo, hi] 接住返回的 pair，输出时解引用迭代器。越界检查要在声明引用之前做。",
      success: "你已经能让类型推导为可读性服务，而不是让隐藏的拷贝与悬垂代理替你写 bug。下一步把计算搬到编译期。",
      tests: [
        {
          name: "auto 拷贝是独立对象",
          stdin: "push 5\ncopy 0 100\nend\n",
          expected: "copy: 105\norigin: 5\n",
        },
        {
          name: "auto& 引用写回容器",
          stdin: "push 3\npush 4\nref 1 10\nend\n",
          expected: "ref: 14\norigin: 14\n",
        },
        {
          name: "结构化绑定与累加",
          stdin: "push 10\npush -2\npush 7\nrange\nsum\nend\n",
          expected: "min: -2\nmax: 10\nsum: 15\n",
        },
        {
          name: "综合：拷贝、引用与区间统计",
          stdin:
            "push 8\npush -3\npush 12\ncopy 0 5\nrange\nsum\nref 1 -10\nrange\nsum\nend\n",
          expected:
            "copy: 13\norigin: 8\nmin: -3\nmax: 12\nsum: 17\nref: -13\norigin: -13\nmin: -13\nmax: 12\nsum: 7\n",
        },
        {
          name: "综合：空容器与越界索引",
          stdin:
            "range\nsum\npush 4\ncopy 0 -4\nref 0 4\nsum\ncopy 9 1\nend\n",
          expected:
            "min: none\nmax: none\nsum: 0\ncopy: 0\norigin: 4\nref: 8\norigin: 8\nsum: 8\nerror: index out of range\n",
        },
      ],
    },
    quiz: [
      {
        q: "auto x = values[0]; 与 auto& x = values[0]; 的关键区别是什么？",
        options: [
          "前者是引用，后者是副本",
          "前者是独立副本，后者是原元素的别名",
          "两者都会修改原元素",
          "只有后者能通过编译",
        ],
        answer: 1,
        explanation:
          "auto 按值推导，得到的是被引用对象的类型并复制一份；auto& 才保留引用，写入会落回容器。把两者混用，是「改了却没生效」和「没想改却被改」的常见来源。",
      },
      {
        q: "decltype((total)) 与 decltype(total) 的区别是什么？",
        options: [
          "两者完全等价",
          "前者得到引用类型，后者得到声明类型",
          "前者总是得到 const 类型",
          "后者只能用于指针变量",
        ],
        answer: 1,
        explanation:
          "decltype 对未加括号的名字给出声明类型；加括号后表达式是左值，decltype((name)) 推导为引用。decltype(auto) 的返回类型正是被这个括号规则影响的。",
      },
    ],
    interview: [
      {
        q: "auto 推导和模板参数推导是什么关系？",
        a: "auto 基本就是模板实参推导：把 auto 换成模板参数 T，初始化表达式相当于实参。数组与函数退化、引用折叠、顶层 const 丢弃的规则一致。例外是花括号初始化列表：auto x = {1, 2, 3} 会推导为 std::initializer_list<int>，而模板参数无法从初始化列表推导。decltype 则是另一套规则，它保留引用与值类别。",
      },
      {
        q: "哪些场景应该避免使用 auto？",
        a: "公共接口的返回类型、需要明确数值精度或隐式转换的位置、返回代理对象的接口、依赖初始化列表语义的声明，以及表达式长到读者无法一眼看出类型时。团队规范通常要求局部变量和迭代器用 auto，跨模块契约显式写类型，理由是类型本身就是文档。",
      },
    ],
  },
  {
    id: "constexpr-functions",
    trackId: "core",
    order: 10,
    chapter: "C14 / 编译期函数",
    title: "constexpr 函数：一份代码，两种求值时机",
    subtitle: "让编译器成为第一个测试者，而不是等到运行时才发现越界。",
    difficulty: 2,
    minutes: 24,
    tags: ["constexpr", "static_assert", "std::array", "编译期求值"],
    objectives: [
      "写出既能在编译期求值、也能处理运行期输入的 constexpr 函数",
      "用 static_assert 把已知输入的期望结果固化成编译期测试",
      "解释一次调用在什么条件下会失去常量性并退化为运行期执行",
    ],
    concepts: [
      {
        type: "p",
        text: "constexpr 函数描述的是能力：当实参都是常量表达式、上下文又要求常量时，编译器可以在翻译期把它算完；否则它退化成普通函数，在运行期执行。C++14 起函数体可以有局部变量、if 与循环，C++20 又放开了 constexpr 虚函数、constexpr 动态分配等限制，编译期代码终于能写成普通的命令式风格。",
      },
      {
        type: "code",
        title: "一个最小的 constexpr 函数",
        code:
          "constexpr int clamp(int value, int lo, int hi) {\n" +
          "    if (value < lo) return lo;\n" +
          "    if (value > hi) return hi;\n" +
          "    return value;\n" +
          "}\n" +
          "\n" +
          "static_assert(clamp(120, 0, 100) == 100);\n" +
          "static_assert(clamp(-5, 0, 100) == 0);\n" +
          "static_assert(clamp(42, 0, 100) == 42);\n",
      },
      {
        type: "h",
        text: "求值时机由上下文决定",
      },
      {
        type: "p",
        text: "同一个函数，实参来自 std::cin 时只能运行期调用；实参是字面量且出现在 static_assert、数组长度、模板非类型实参或 constexpr 变量初始化中时，编译器必须给出常量结果。只写 constexpr 不保证每次调用都提前计算，也不保证二进制里不生成函数体。要确认某次调用真的在编译期完成，把它放进 static_assert 或 constexpr 变量。",
      },
      {
        type: "code",
        title: "同一份实现，两条路径",
        code:
          "#include <iostream>\n" +
          "\n" +
          "constexpr int square(int x) { return x * x; }\n" +
          "\n" +
          "constexpr int kArea = square(12);      // 编译期\n" +
          "\n" +
          "int main() {\n" +
          "    int side = 0;\n" +
          "    std::cin >> side;\n" +
          "    const int runtimeArea = square(side);  // 运行期\n" +
          "    std::cout << kArea << ' ' << runtimeArea << '\\n';\n" +
          "}\n",
      },
      {
        type: "table",
        headers: ["上下文", "是否要求编译期", "失败时机"],
        rows: [
          ["static_assert(expr)", "是", "编译错误"],
          ["constexpr 变量初始化", "是", "编译错误"],
          ["模板非类型实参", "是", "编译错误"],
          ["case 标号、数组长度", "是", "编译错误"],
          ["普通运行期调用", "否", "运行期才可能出错"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "编译期检查不会自动覆盖运行期",
        text: "把边界检查写进 constexpr 函数并在 static_assert 中验证，只能证明「这些常量输入」合法；同一函数被运行期数据调用时，检查仍要真实执行。反过来，如果函数在常量求值中触发越界、除以零或有符号溢出，这个表达式就不再是常量表达式，编译器必须报错。这正是用编译期测试换掉一部分单元测试的价值。",
      },
      {
        type: "h",
        text: "C++20 的编译期工具箱",
      },
      {
        type: "list",
        items: [
          "std::array 与 std::string_view 都是字面类型，可以在常量求值中使用",
          "constexpr 函数内可以声明局部变量、写循环、调用其他 constexpr 函数",
          "std::bit_cast 可以在编译期完成按位重解释，替代 reinterpret_cast",
          "std::is_constant_evaluated 用来区分编译期与运行期路径",
          "constexpr new 与 delete 必须在同一次常量求值内配对",
          "C++20 允许 constexpr 虚函数，但常量求值中依然禁止未定义行为",
        ],
      },
      {
        type: "p",
        text: "常量求值也有边界：不能读取非 constexpr 变量，不能依赖对象地址的稳定性，不能调用非 constexpr 函数，浮点运算还要受一致舍入的约束。大型表在头文件里用 constexpr 生成，会让每个包含它的翻译单元重复求值，编译时间明显上升；这类表更适合脚本生成源文件或构建缓存。先用 -ftime-report 看常量求值占了多少时间，再决定是否值得。",
      },
      {
        type: "code",
        title: "用 constexpr 生成定长表",
        code:
          "#include <array>\n" +
          "\n" +
          "constexpr auto make_squares() {\n" +
          "    std::array<long long, 16> table{};\n" +
          "    for (int i = 0; i < 16; ++i) {\n" +
          "        table[i] = 1LL * i * i;\n" +
          "    }\n" +
          "    return table;\n" +
          "}\n" +
          "\n" +
          "constexpr auto kSquares = make_squares();\n" +
          "static_assert(kSquares[15] == 225);\n" +
          "static_assert(kSquares[0] == 0);\n",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把不变量写成 static_assert",
        text: "static_assert 是零运行成本的回归测试：它不进入二进制，却会在每次编译时检查。为关键边界各写一条，例如最小值、最大值、已知序列的某个值；断言信息里写清期望，失败时不用再翻代码。若某个调用必须在编译期完成，下一课的 consteval 比 constexpr 更合适。",
      },
      {
        type: "pipeline",
        title: "写一个 constexpr 函数的顺序",
        items: [
          { key: "01", title: "先写成纯函数", text: "只依赖参数与常量，不碰全局状态与运行期输入" },
          { key: "02", title: "补齐边界", text: "空输入、最小值、最大值、溢出与除零" },
          { key: "03", title: "用 static_assert 锁住结果", text: "已知输入与期望输出各写一条" },
          { key: "04", title: "在运行期复用", text: "同一份实现处理真实输入，不复制逻辑" },
          { key: "05", title: "测量编译成本", text: "用 -ftime-report 观察常量求值开销" },
        ],
      },
    ],
    exercise: {
      title: "编译期 Collatz 步数表",
      brief:
        "用 constexpr 函数生成 1 到 63 的 Collatz 步数表，在 static_assert 中锁住已知结果，运行期只做查表与汇总。它让你看到「同一份实现，两种求值时机」的完整闭环。",
      requirements: [
        "实现 constexpr int collatz_steps(long long n)，n 小于等于 1 时返回 0，其余循环到 1 并计数",
        "用 constexpr auto make_steps() 返回 std::array<int, 64>，索引 0 保留为 0",
        "至少写两条 static_assert，验证 collatz_steps(27) == 111 与 make_steps()[6] == 8",
        "读取 q 与 q 个查询 k，每个输出 steps <k>: <步数>；k 不在 [1, 63] 输出 error: out of range",
        "输出 max-steps: <值> <步数>（并列取较小值）与 sum-steps: <1 到 63 的步数总和>",
      ],
      starter:
        "#include <array>\n" +
        "#include <iostream>\n" +
        "\n" +
        "constexpr int collatz_steps(long long n) {\n" +
        "    // TODO: n <= 1 返回 0，否则循环到 1 并计数\n" +
        "    return 0;\n" +
        "}\n" +
        "\n" +
        "constexpr auto make_steps() {\n" +
        "    std::array<int, 64> table{};\n" +
        "    // TODO: 用 collatz_steps 填充 1 到 63\n" +
        "    return table;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    constexpr auto kSteps = make_steps();\n" +
        "    int q = 0;\n" +
        "    if (!(std::cin >> q)) return 0;\n" +
        "\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        int value = 0;\n" +
        "        std::cin >> value;\n" +
        "        // TODO: 越界输出 error: out of range，否则输出 steps <value>: <步数>\n" +
        "    }\n" +
        "\n" +
        "    // TODO: 统计 1 到 63 的最大步数与总步数，输出 max-steps 与 sum-steps\n" +
        "\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <array>\n" +
        "#include <iostream>\n" +
        "\n" +
        "constexpr int collatz_steps(long long n) {\n" +
        "    if (n <= 1) return 0;\n" +
        "    int steps = 0;\n" +
        "    while (n != 1) {\n" +
        "        if (n % 2 == 0) {\n" +
        "            n /= 2;\n" +
        "        } else {\n" +
        "            n = 3 * n + 1;\n" +
        "        }\n" +
        "        ++steps;\n" +
        "    }\n" +
        "    return steps;\n" +
        "}\n" +
        "\n" +
        "constexpr auto make_steps() {\n" +
        "    std::array<int, 64> table{};\n" +
        "    for (int value = 1; value < 64; ++value) {\n" +
        "        table[value] = collatz_steps(value);\n" +
        "    }\n" +
        "    return table;\n" +
        "}\n" +
        "\n" +
        "static_assert(collatz_steps(27) == 111);\n" +
        "static_assert(collatz_steps(1) == 0);\n" +
        "static_assert(make_steps()[6] == 8);\n" +
        "\n" +
        "int main() {\n" +
        "    constexpr auto kSteps = make_steps();\n" +
        "    int q = 0;\n" +
        "    if (!(std::cin >> q)) return 0;\n" +
        "\n" +
        "    for (int i = 0; i < q; ++i) {\n" +
        "        int value = 0;\n" +
        "        std::cin >> value;\n" +
        "        if (value < 1 || value >= 64) {\n" +
        "            std::cout << \"error: out of range\\n\";\n" +
        "            continue;\n" +
        "        }\n" +
        "        std::cout << \"steps \" << value << \": \" << kSteps[value] << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    int bestValue = 1;\n" +
        "    int bestSteps = kSteps[1];\n" +
        "    long long total = 0;\n" +
        "    for (int value = 1; value < 64; ++value) {\n" +
        "        total += kSteps[value];\n" +
        "        if (kSteps[value] > bestSteps) {\n" +
        "            bestSteps = kSteps[value];\n" +
        "            bestValue = value;\n" +
        "        }\n" +
        "    }\n" +
        "\n" +
        "    std::cout << \"max-steps: \" << bestValue << ' ' << bestSteps << '\\n';\n" +
        "    std::cout << \"sum-steps: \" << total << '\\n';\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先写 collatz_steps，再让 make_steps 用循环填充 1 到 63；static_assert 放在两个函数之后。汇总时用严格大于更新最大值，才能在并列时保留较小下标。",
      success: "你已经把一份实现同时交给编译期和运行期，并用断言锁住了边界。下一步，让「必须编译期」成为类型的一部分。",
      tests: [
        {
          name: "最小输入的零步",
          stdin: "1\n1\n",
          expected: "steps 1: 0\nmax-steps: 54 112\nsum-steps: 1690\n",
        },
        {
          name: "27 的长链",
          stdin: "1\n27\n",
          expected: "steps 27: 111\nmax-steps: 54 112\nsum-steps: 1690\n",
        },
        {
          name: "相邻数值的步数",
          stdin: "3\n2 3 6\n",
          expected:
            "steps 2: 1\nsteps 3: 7\nsteps 6: 8\nmax-steps: 54 112\nsum-steps: 1690\n",
        },
        {
          name: "综合：多次查询与汇总",
          stdin: "7\n1 2 3 6 27 54 63\n",
          expected:
            "steps 1: 0\nsteps 2: 1\nsteps 3: 7\nsteps 6: 8\nsteps 27: 111\nsteps 54: 112\nsteps 63: 107\nmax-steps: 54 112\nsum-steps: 1690\n",
        },
        {
          name: "综合：边界值与越界查询",
          stdin: "6\n1 63 0 63 54 64\n",
          expected:
            "steps 1: 0\nsteps 63: 107\nerror: out of range\nsteps 63: 107\nsteps 54: 112\nerror: out of range\nmax-steps: 54 112\nsum-steps: 1690\n",
        },
      ],
    },
    quiz: [
      {
        q: "把一个函数声明为 constexpr，是否意味着每次调用都在编译期完成？",
        options: [
          "是，constexpr 函数不会生成运行期代码",
          "否，是否提前计算取决于调用上下文与实参是否为常量表达式",
          "只在开启 -O2 时才会在编译期计算",
          "只有返回类型是字面类型时才会在编译期计算",
        ],
        answer: 1,
        explanation:
          "constexpr 描述的是「可以用于常量表达式」的能力。同一函数在 static_assert 中会被编译期求值，接收 std::cin 的输入时则退化为普通运行期调用，两者共用一份实现。",
      },
      {
        q: "在 static_assert 中调用 constexpr 函数时，函数内部发生有符号整数溢出，会怎样？",
        options: [
          "结果按二进制回绕，断言继续执行",
          "表达式不再是常量表达式，编译失败",
          "只在运行期触发陷阱",
          "编译器自动改用无符号运算",
        ],
        answer: 1,
        explanation:
          "常量求值必须避免未定义行为。有符号溢出让表达式失去常量性，编译器必须给出诊断；这比运行期静默产生垃圾值更安全，也是用 constexpr 做边界校验的价值。",
      },
    ],
    interview: [
      {
        q: "constexpr 函数相比宏和模板元编程，优势在哪里？",
        a: "宏是文本替换，没有类型检查、没有作用域，调试时看不到变量；模板元编程在类型层面展开，复杂逻辑只能靠递归与特化，错误信息难读。constexpr 函数是普通的、有类型的函数，可以写循环和局部变量，能被调试器与静态分析工具理解，编译错误也更接近源码。代价是常量求值仍然受语言规则限制，大表生成还可能拖慢编译。",
      },
      {
        q: "为什么 constexpr 函数里不能随意使用 reinterpret_cast，也不能读取普通全局变量？",
        a: "常量求值要求结果只由源码与常量决定。reinterpret_cast 的结果依赖具体平台的对象表示与地址，普通全局变量的值要等运行期初始化，两者都无法在翻译期确定。标准因此把这类操作排除在常量表达式之外。需要按位重解释时用 std::bit_cast，需要配置值时把值作为参数或 constexpr 常量传入。",
      },
    ],
  },
  {
    id: "consteval-constinit",
    trackId: "core",
    order: 11,
    chapter: "C15 / 立即函数与静态初始化",
    title: "consteval 与 constinit：把时机写进声明",
    subtitle: "一个禁止运行期调用，一个只承诺初始化在编译期完成。",
    difficulty: 2,
    minutes: 25,
    tags: ["consteval", "constinit", "静态初始化", "立即函数", "编译期校验"],
    objectives: [
      "用 consteval 定义必须编译期求值的立即函数，并说明它与 constexpr 的边界",
      "用 constinit 消除全局对象的动态初始化，并区分它与 constexpr 的语义",
      "判断一段代码在常量求值中是否合法，以及失败会以什么形式暴露",
    ],
    concepts: [
      {
        type: "p",
        text: "跨翻译单元的全局对象按什么顺序初始化，标准没有规定。一个文件里的全局对象若在构造时读取另一个文件里的全局对象，而后者还没构造，读到的就是零初始化值。这类 bug 在单元测试里往往不出现，换一个链接顺序或加一个文件就爆发。constinit 解决的正是这一类「初始化时机」问题：它要求变量必须以常量表达式初始化，于是初始化在编译期完成，不参与运行期的动态初始化队列。",
      },
      {
        type: "code",
        title: "静态初始化顺序问题",
        code:
          "// config.cpp\n" +
          "int load_limit();\n" +
          "int g_limit = load_limit();      // 动态初始化\n" +
          "\n" +
          "// policy.cpp\n" +
          "extern int g_limit;\n" +
          "int g_threshold = g_limit / 2;   // 可能在 load_limit 之前运行\n" +
          "\n" +
          "// 若先执行 policy.cpp，g_limit 仍是 0，g_threshold 被算成 0\n",
      },
      {
        type: "h",
        text: "constinit 只约束初始化",
      },
      {
        type: "p",
        text: "constinit 可以加在静态存储期或线程存储期的变量上，要求初始化是常量表达式，但变量本身仍然可写。它不像 constexpr 那样要求只读，也不改变变量的类型。局部自动变量不能用 constinit；constinit 也不能替代 const。它保证的是「不会发生动态初始化」，因此不会踩到初始化顺序的坑，但也不会替其他全局对象排序。",
      },
      {
        type: "table",
        headers: ["关键字", "变量可修改", "初始化时机", "运行期调用"],
        rows: [
          ["const", "否（经该名字）", "编译期或运行期", "不适用"],
          ["constexpr", "否", "必须常量初始化", "不适用"],
          ["constinit", "是", "必须常量初始化", "不适用"],
          ["consteval", "不适用（函数）", "每次调用都在编译期", "禁止"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "constinit 不是万能初始化锁",
        text: "constinit 只能保证被标注的变量本身以常量表达式初始化，不能保证它依赖的其他对象已经构造完成，也不阻止程序里其他动态初始化。把全局对象改成 constinit 之前，先确认它的初始化不依赖任何运行期状态；如果依赖，就改用函数内静态对象或显式初始化函数，把顺序写进控制流。",
      },
      {
        type: "h",
        text: "consteval：必须现在算",
      },
      {
        type: "p",
        text: "consteval 声明立即函数：每一个调用点都必须在常量表达式中求值，否则编译失败。它比 constexpr 更强，因为 constexpr 只是「可以」编译期算。立即函数适合做格式串校验、协议字段检查、编译期表生成，把配置错误提前到构建阶段。代价是它不能处理运行期输入，所以通常搭配一个 constexpr 实现：consteval 版本负责校验常量，运行期路径复用同一套逻辑。",
      },
      {
        type: "code",
        title: "立即函数把校验提前",
        code:
          "#include <array>\n" +
          "\n" +
          "consteval int checked_capacity(int n) {\n" +
          "    if (n <= 0) throw \"capacity must be positive\";\n" +
          "    if (n > 4096) throw \"capacity too large\";\n" +
          "    return n;\n" +
          "}\n" +
          "\n" +
          "constexpr int kBuffer = checked_capacity(1024);\n" +
          "static_assert(kBuffer == 1024);\n" +
          "\n" +
          "// int runtime_value = 512;\n" +
          "// checked_capacity(runtime_value);   // 错误：实参不是常量表达式\n",
      },
      {
        type: "p",
        text: "选择标准很简单：如果每一次调用都必须在编译期完成、运行期调用属于错误，就用 consteval；如果同一份代码既要在编译期算表、又要在运行期处理输入，就用 constexpr。不要把 consteval 当作性能优化开关：它不会让运行期更快，只会把调用点限制在常量表达式里。反过来，也不要用 constexpr 表达「必须编译期」的契约，因为编译器不会阻止一次运行期调用。",
      },
      {
        type: "list",
        items: [
          "不能读取非 constexpr 变量，也不能依赖运行期输入",
          "throw 只有在常量求值实际执行到它时才会让编译失败",
          "new 与 delete 必须在同一次常量求值内配对",
          "reinterpret_cast、对非活跃 union 成员的读取都不可用",
          "C++20 中 constexpr 函数内不能声明 static 局部变量",
          "未定义行为会让表达式失去常量性，直接变成编译错误",
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 constinit 处理全局配置表",
        text: "把只依赖常量的全局表声明为 constinit，可以消除动态初始化；需要跨翻译单元共享时再加 inline。若表本身不需要修改，直接用 constexpr 更简单，因为它同时承诺只读与常量初始化。constinit 的价值场景是「初始化必须是常量，但运行期要更新」，例如计数器、缓存索引、可重置的配置副本。",
      },
      {
        type: "pipeline",
        title: "把全局对象从动态初始化里救出来",
        items: [
          { key: "01", title: "找出全局与静态对象", text: "尤其是跨文件 extern 的对象与静态成员" },
          { key: "02", title: "检查初始化依赖", text: "是否读取函数返回值、其他全局对象或环境" },
          { key: "03", title: "能常量初始化就 constexpr", text: "只读表优先，语义最强" },
          { key: "04", title: "需要可变就 constinit", text: "保留运行期修改能力，同时锁死初始化时机" },
          { key: "05", title: "仍依赖运行期状态", text: "改为函数内静态对象或显式 init，把顺序写进代码" },
        ],
      },
    ],
    exercise: {
      title: "consteval 状态机表",
      brief:
        "用 constexpr 描述状态与事件，用 consteval 在编译期校验并生成转移表，再用 constinit 保证这张表在 main 之前就以常量初始化完成。运行期只做查表与计数。",
      requirements: [
        "用 constexpr state_id 与 event_id 把 idle、running、stopped 以及 start、stop、reset 映射为 0 到 2，未知名字返回 -1",
        "用 consteval checked_state_id 包裹校验，非法名字在编译期报错，并至少写一条 static_assert",
        "用 consteval make_transitions() 生成 3x3 转移表，-1 表示非法转移，并用 constinit 声明该表",
        "读取初始状态与事件序列，逐行输出 state: <名字>；非法转移与未知事件分别输出 error: invalid transition 与 error: unknown event，状态保持不变",
        "用 constinit int 计数器统计成功转移与错误次数，最后输出 steps: <n> 与 errors: <n>",
      ],
      starter:
        "#include <array>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "\n" +
        "constexpr int state_id(std::string_view name) {\n" +
        "    // TODO: idle/running/stopped 映射为 0/1/2，未知返回 -1\n" +
        "    return -1;\n" +
        "}\n" +
        "\n" +
        "constexpr int event_id(std::string_view name) {\n" +
        "    // TODO: start/stop/reset 映射为 0/1/2，未知返回 -1\n" +
        "    return -1;\n" +
        "}\n" +
        "\n" +
        "consteval int checked_state_id(std::string_view name) {\n" +
        "    // TODO: 调用 state_id，非法名字用 throw 让编译失败\n" +
        "    return -1;\n" +
        "}\n" +
        "\n" +
        "consteval std::array<std::array<int, 3>, 3> make_transitions() {\n" +
        "    std::array<std::array<int, 3>, 3> table{};\n" +
        "    // TODO: 先把所有项填 -1，再写入六条合法转移\n" +
        "    return table;\n" +
        "}\n" +
        "\n" +
        "int main() {\n" +
        "    // TODO: 用 constinit 声明转移表与两个计数器\n" +
        "    // TODO: 读取初始状态、事件序列，查表并输出 state 与 error 行\n" +
        "    // TODO: 输出 steps 与 errors\n" +
        "    return 0;\n" +
        "}\n",
      solution:
        "#include <array>\n" +
        "#include <iostream>\n" +
        "#include <string>\n" +
        "#include <string_view>\n" +
        "\n" +
        "constexpr int state_id(std::string_view name) {\n" +
        "    if (name == \"idle\") return 0;\n" +
        "    if (name == \"running\") return 1;\n" +
        "    if (name == \"stopped\") return 2;\n" +
        "    return -1;\n" +
        "}\n" +
        "\n" +
        "constexpr int event_id(std::string_view name) {\n" +
        "    if (name == \"start\") return 0;\n" +
        "    if (name == \"stop\") return 1;\n" +
        "    if (name == \"reset\") return 2;\n" +
        "    return -1;\n" +
        "}\n" +
        "\n" +
        "constexpr std::string_view state_name(int id) {\n" +
        "    constexpr std::array<std::string_view, 3> kNames{\"idle\", \"running\", \"stopped\"};\n" +
        "    if (id < 0 || id >= 3) return \"unknown\";\n" +
        "    return kNames[id];\n" +
        "}\n" +
        "\n" +
        "consteval int checked_state_id(std::string_view name) {\n" +
        "    const int id = state_id(name);\n" +
        "    if (id < 0) throw \"unknown state\";\n" +
        "    return id;\n" +
        "}\n" +
        "\n" +
        "consteval std::array<std::array<int, 3>, 3> make_transitions() {\n" +
        "    std::array<std::array<int, 3>, 3> table{};\n" +
        "    for (auto& row : table) {\n" +
        "        row.fill(-1);\n" +
        "    }\n" +
        "    table[checked_state_id(\"idle\")][event_id(\"start\")] = checked_state_id(\"running\");\n" +
        "    table[checked_state_id(\"idle\")][event_id(\"reset\")] = checked_state_id(\"idle\");\n" +
        "    table[checked_state_id(\"running\")][event_id(\"stop\")] = checked_state_id(\"stopped\");\n" +
        "    table[checked_state_id(\"running\")][event_id(\"reset\")] = checked_state_id(\"idle\");\n" +
        "    table[checked_state_id(\"stopped\")][event_id(\"start\")] = checked_state_id(\"running\");\n" +
        "    table[checked_state_id(\"stopped\")][event_id(\"reset\")] = checked_state_id(\"idle\");\n" +
        "    return table;\n" +
        "}\n" +
        "\n" +
        "static_assert(checked_state_id(\"running\") == 1);\n" +
        "static_assert(make_transitions()[1][1] == 2);\n" +
        "static_assert(make_transitions()[0][1] == -1);\n" +
        "\n" +
        "constinit const auto kTransitions = make_transitions();\n" +
        "constinit int g_steps = 0;\n" +
        "constinit int g_errors = 0;\n" +
        "\n" +
        "int main() {\n" +
        "    std::string name;\n" +
        "    if (!(std::cin >> name)) return 0;\n" +
        "\n" +
        "    int state = state_id(name);\n" +
        "    if (state < 0) {\n" +
        "        std::cout << \"error: unknown state\\n\";\n" +
        "        return 0;\n" +
        "    }\n" +
        "\n" +
        "    int count = 0;\n" +
        "    std::cin >> count;\n" +
        "    for (int i = 0; i < count; ++i) {\n" +
        "        std::string event;\n" +
        "        std::cin >> event;\n" +
        "        const int id = event_id(event);\n" +
        "        if (id < 0) {\n" +
        "            std::cout << \"error: unknown event\\n\";\n" +
        "            ++g_errors;\n" +
        "        } else {\n" +
        "            const int next = kTransitions[state][id];\n" +
        "            if (next < 0) {\n" +
        "                std::cout << \"error: invalid transition\\n\";\n" +
        "                ++g_errors;\n" +
        "            } else {\n" +
        "                state = next;\n" +
        "                ++g_steps;\n" +
        "            }\n" +
        "        }\n" +
        "        std::cout << \"state: \" << state_name(state) << \"\\n\";\n" +
        "    }\n" +
        "\n" +
        "    std::cout << \"steps: \" << g_steps << \"\\n\";\n" +
        "    std::cout << \"errors: \" << g_errors << \"\\n\";\n" +
        "    return 0;\n" +
        "}\n",
      hint: "先写 state_id 与 event_id，再写 checked_state_id 与 make_transitions；constinit 表放在命名空间作用域。运行期用 state_id 解析输入，用 kTransitions[state][id] 查表，-1 表示非法，不要更新状态。",
      success: "你已经把「什么时候算」写进了声明：consteval 守住编译期契约，constinit 守住初始化时机。下一步，用这些工具把配置与表变成不会漂移的常量。",
      tests: [
        {
          name: "idle 的启动、停止与重置",
          stdin: "idle\n3\nstart\nstop\nreset\n",
          expected: "state: running\nstate: stopped\nstate: idle\nsteps: 3\nerrors: 0\n",
        },
        {
          name: "非法转移保持原状态",
          stdin: "idle\n3\nstop\nstart\nstop\n",
          expected:
            "error: invalid transition\nstate: idle\nstate: running\nstate: stopped\nsteps: 2\nerrors: 1\n",
        },
        {
          name: "stopped 直接启动再重置",
          stdin: "stopped\n2\nstart\nreset\n",
          expected: "state: running\nstate: idle\nsteps: 2\nerrors: 0\n",
        },
        {
          name: "综合：合法转移、非法转移与未知事件",
          stdin: "running\n5\nstop\nstart\nbogus\nreset\nstart\n",
          expected:
            "state: stopped\nstate: running\nerror: unknown event\nstate: running\nstate: idle\nstate: running\nsteps: 4\nerrors: 1\n",
        },
        {
          name: "综合：连续非法转移与计数",
          stdin: "idle\n4\nreset\nstop\nstop\nstart\n",
          expected:
            "state: idle\nerror: invalid transition\nstate: idle\nerror: invalid transition\nstate: idle\nstate: running\nsteps: 2\nerrors: 2\n",
        },
      ],
    },
    quiz: [
      {
        q: "constinit 与 constexpr 的关键区别是什么？",
        options: [
          "constinit 要求变量只读，constexpr 不要求",
          "constinit 只要求常量初始化，变量之后可以修改",
          "constexpr 只能修饰函数，constinit 只能修饰变量",
          "两者完全等价，只是写法不同",
        ],
        answer: 1,
        explanation:
          "constinit 保证初始化在编译期完成，避免动态初始化顺序问题，但不要求变量不可变；constexpr 变量既在编译期初始化，又不可修改。需要运行期更新的全局表适合 constinit。",
      },
      {
        q: "用运行期变量调用 consteval 函数会发生什么？",
        options: [
          "自动退化为运行期调用",
          "编译错误，因为该调用不是常量表达式",
          "返回 0 并继续执行",
          "只在链接阶段报错",
        ],
        answer: 1,
        explanation:
          "立即函数的每个调用点都必须在常量表达式中求值。运行期变量的值在翻译期未知，因此调用不是常量表达式，编译器直接拒绝。需要处理运行期输入时，应另写 constexpr 实现。",
      },
    ],
    interview: [
      {
        q: "什么是静态初始化顺序问题？constinit 能解决到什么程度？",
        a: "不同翻译单元的全局对象初始化顺序未指定。若 A 的构造函数读取 B 的全局对象，而 B 尚未初始化，就会读到零值。把变量声明为 constinit 后，它的初始化必须是常量表达式，因此一定在编译期完成，不再参与动态初始化，也就不会受链接顺序影响。但它只保护被标注的变量本身，其他动态初始化对象仍可能互相依赖，需要继续用函数内静态对象或显式 init 来排序。",
      },
      {
        q: "consteval 函数能调用 constexpr 函数吗？反过来呢？",
        a: "consteval 可以调用 constexpr，因为常量求值中调用 constexpr 函数是合法的。反过来，constexpr 函数用运行期参数调用 consteval 不行：立即函数要求每个调用点都是常量表达式，而函数的参数在运行期调用时不是常量。即使 constexpr 函数本身正在编译期求值，也只能用常量实参调用 consteval。",
      },
    ],
  },
];
