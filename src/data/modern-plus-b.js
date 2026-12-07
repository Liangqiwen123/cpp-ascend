// 现代 C++ 扩展章节 B：补齐资源与泛型、错误与系统接口六个专题。
// 每节课都提供可编译练习与确定性测试，全部使用标准输入输出。

export const MODERN_PLUS_B_LESSONS = [
  {
    id: "template-specialization",
    trackId: "modern",
    module: "资源与泛型",
    title: "模板特化与编译期分派",
    subtitle: "同一份接口，对不同类型给出不同实现：全特化、偏特化与 if constexpr。",
    difficulty: 3,
    minutes: 38,
    tags: ["template", "特化", "类型萃取", "if constexpr", "编译期"],
    objectives: [
      "写对类模板的主模板、全特化与偏特化，并说清匹配优先级",
      "解释函数模板为什么不能偏特化，以及用重载或转发绕开的办法",
      "识别特化可见性带来的 ODR 风险",
      "在 if constexpr 与显式特化之间做出合理选择",
    ],
    concepts: [
      {
        type: "p",
        text: "模板的价值在于把「对任意类型都成立」的逻辑写一次，而不是让每个类型各写一遍。但泛型代码总有例外：整数希望按十进制输出，浮点数希望保留两位小数，字符串希望原样拼接，容器希望展开元素。主模板给出兜底实现，特化则针对具体类型改写行为。编译器在实例化时按固定顺序选择：先看全特化，再看偏特化，最后才落到主模板。理解这个优先级，才能解释「为什么我写了特化却没有生效」。",
      },
      {
        type: "code",
        title: "主模板、全特化与偏特化",
        code: `template <typename T>
struct Formatter {
    static std::string format(const T&) { return "unknown"; }
};

template <>
struct Formatter<int> {                       // 全特化：参数全部固定
    static std::string format(int value) {
        return "int:" + std::to_string(value);
    }
};

template <typename T>
struct Formatter<std::vector<T>> {            // 偏特化：只固定结构
    static std::string format(const std::vector<T>& values) {
        std::string out = "seq(" + std::to_string(values.size()) + "):";
        for (std::size_t i = 0; i < values.size(); ++i) {
            if (i) out += '|';
            out += values[i];
        }
        return out;
    }
};`,
      },
      {
        type: "h",
        text: "全特化与偏特化的边界",
      },
      {
        type: "p",
        text: "全特化用 template <> 开头，把模板参数全部固定，例如 Formatter<int>；偏特化只固定一部分参数，或者固定参数的结构，例如 Formatter<std::vector<T>>，它对任意元素类型 T 仍然生效。偏特化只能用于类模板和变量模板，函数模板没有偏特化，只能靠重载或 if constexpr 表达。另一个常见误区是：特化必须在使用之前被声明，否则编译器会先用主模板实例化，之后再写特化也不会回头替换。",
      },
      {
        type: "table",
        headers: ["机制", "写法", "适合场景"],
        rows: [
          ["主模板", "template <typename T> struct X", "兜底实现，所有类型都能编译"],
          ["全特化", "template <> struct X<int>", "某个具体类型需要完全不同的表示"],
          ["偏特化", "template <typename T> struct X<Y<T>>", "指针、容器、引用等结构分派"],
          ["if constexpr", "函数体内的编译期分支", "差异只在实现，不改变类型布局"],
          ["函数重载", "同名不同参数", "函数模板的「偏特化」替代方案"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "特化必须让所有翻译单元看见",
        text: "把特化写在 .cpp 里，而其它 .cpp 只看见主模板，会得到两份不同的实例化结果。链接器只保留一份，行为取决于链接顺序，属于未定义行为。模板及全部特化都应放在头文件里，保证每个翻译单元看到一致的声明。",
      },
      {
        type: "p",
        text: "C++20 的 if constexpr 和 concepts 让很多特化变得不必要：如果差异只发生在函数体内部，用 if constexpr 比维护多个特化更直观；如果差异是「这个类型根本不满足接口」，用 requires 约束比 SFINAE 报错更可读。但需要改变数据成员、对象布局，或对非类型参数分派时，特化仍是更合适的工具。判断标准可以归纳成一句：差异在实现里用 if constexpr，差异在类型本身用特化。",
      },
      {
        type: "code",
        title: "用 if constexpr 收拢简单分支",
        code: `template <typename T>
std::string describe(const T& value) {
    if constexpr (std::is_integral_v<T>) {
        return "integral:" + std::to_string(value);
    } else if constexpr (std::is_floating_point_v<T>) {
        return "floating";
    } else {
        return "other";
    }
}`,
      },
    ],
    exercise: {
      title: "用特化实现格式化器",
      brief:
        "实现 Formatter 主模板，并为 int、double、std::string、Raw 写全特化，为 std::vector<T> 写偏特化。主函数按标签读入数据，输出格式化后的结果。",
      requirements: [
        "主模板对未知类型返回 unknown，作为兜底",
        "为 int、double、std::string、Raw 提供全特化",
        "为 std::vector<T> 提供偏特化，输出 seq(n):a|b|c 形式",
        "double 固定两位小数，int 直接输出十进制",
        "每行一条格式化结果，不打印提示语",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Raw {
    std::string word;
};

template <typename T>
struct Formatter {
    static std::string format(const T&) { return "unknown"; }
};

// TODO: 为 int、double、std::string、Raw 写全特化
// TODO: 为 std::vector<T> 写偏特化

template <typename T>
void print(const T& value) {
    std::cout << Formatter<T>::format(value) << '\\n';
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    for (int i = 0; i < n; ++i) {
        std::string tag;
        std::cin >> tag;
        if (tag == "int") {
            int value = 0;
            std::cin >> value;
            print(value);
        } else if (tag == "double") {
            double value = 0.0;
            std::cin >> value;
            print(value);
        } else if (tag == "text") {
            std::string value;
            std::cin >> value;
            print(value);
        } else if (tag == "seq") {
            int count = 0;
            std::cin >> count;
            std::vector<std::string> values(count);
            for (auto& value : values) std::cin >> value;
            print(values);
        } else {
            Raw value;
            std::cin >> value.word;
            print(value);
        }
    }
    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Raw {
    std::string word;
};

template <typename T>
struct Formatter {
    static std::string format(const T&) { return "unknown"; }
};

template <>
struct Formatter<int> {
    static std::string format(int value) {
        return "int:" + std::to_string(value);
    }
};

template <>
struct Formatter<double> {
    static std::string format(double value) {
        std::ostringstream out;
        out << std::fixed << std::setprecision(2) << value;
        return "double:" + out.str();
    }
};

template <>
struct Formatter<std::string> {
    static std::string format(const std::string& value) {
        return "text:" + value;
    }
};

template <typename T>
struct Formatter<std::vector<T>> {
    static std::string format(const std::vector<T>& values) {
        std::string out = "seq(" + std::to_string(values.size()) + "):";
        for (std::size_t i = 0; i < values.size(); ++i) {
            if (i) out += '|';
            out += values[i];
        }
        return out;
    }
};

template <>
struct Formatter<Raw> {
    static std::string format(const Raw& value) {
        return "raw:" + value.word;
    }
};

template <typename T>
void print(const T& value) {
    std::cout << Formatter<T>::format(value) << '\\n';
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    for (int i = 0; i < n; ++i) {
        std::string tag;
        std::cin >> tag;
        if (tag == "int") {
            int value = 0;
            std::cin >> value;
            print(value);
        } else if (tag == "double") {
            double value = 0.0;
            std::cin >> value;
            print(value);
        } else if (tag == "text") {
            std::string value;
            std::cin >> value;
            print(value);
        } else if (tag == "seq") {
            int count = 0;
            std::cin >> count;
            std::vector<std::string> values(count);
            for (auto& value : values) std::cin >> value;
            print(values);
        } else {
            Raw value;
            std::cin >> value.word;
            print(value);
        }
    }
    return 0;
}`,
      hint: "先写主模板，再写四个 template <> 全特化。vector 的偏特化保留 T 参数，内部用 values[i] 拼接。print 会把类型原样传给 Formatter<T>。",
      success: "你已经用类型本身完成分派，而不是在运行时写一串 if。下一步让闭包把状态变成成员。",
      tests: [
        {
          name: "五种标签",
          stdin: "5\nint 42\ndouble 3.5\ntext hello\nseq 3 a b c\nraw ?\n",
          expected: "int:42\ndouble:3.50\ntext:hello\nseq(3):a|b|c\nraw:?\n",
        },
        {
          name: "零值与空序列",
          stdin: "3\nint 0\ndouble 2.5\nseq 0\n",
          expected: "int:0\ndouble:2.50\nseq(0):\n",
        },
        {
          name: "负数与单元素",
          stdin: "3\ndouble -1.25\nint -7\nseq 1 z\n",
          expected: "double:-1.25\nint:-7\nseq(1):z\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "为什么函数模板不能偏特化" },
      {
        type: "p",
        text: "函数模板没有偏特化，这是语言规则而非编译器缺陷。函数重载已经能表达「对某些参数更特殊」的匹配：重载决议选择最特化的可行函数；类模板没有重载，只能靠偏特化表达结构匹配。实践中常写一个转发函数模板，把工作委托给类模板的静态成员，间接获得偏特化能力；简单分支则用 if constexpr。",
      },
      {
        type: "code",
        title: "把偏特化能力借给函数",
        code: `template <typename T>
std::string show(const T& value) {
    return Formatter<T>::format(value);   // 选择逻辑全在类模板里
}

// Formatter<std::vector<T>> 的偏特化自动生效
std::cout << show(std::vector<std::string>{"a", "b"}) << '\\n';`,
      },
      {
        type: "p",
        text: "特化的可见性和 ODR 是面试高频追问。模板实例化时只要求看到主模板，但选择哪个特化取决于当前翻译单元可见的声明。若一个 .cpp 包含了特化而另一个没有，两个翻译单元可能生成不同实现，链接器只保留其中一份，程序行为未定义。解决办法是把模板、特化以及依赖它们的 inline 函数放进同一个头文件，并避免用条件编译让声明不一致。",
      },
    ],
    quiz: [
      {
        q: "关于类模板偏特化，下列说法哪一个是正确的？",
        options: [
          "偏特化可以用于函数模板",
          "偏特化必须比主模板更特化，且可以只固定部分模板参数",
          "偏特化必须以 template <> 开头",
          "偏特化只能针对内置类型",
        ],
        answer: 1,
        explanation: "偏特化只用于类模板和变量模板，它固定参数的一部分或结构，仍保留可变参数；template <> 开头的是全特化。",
      },
      {
        q: "主模板已经能用 if constexpr 区分类型时，仍选择显式特化的主要理由是什么？",
        options: [
          "if constexpr 只能用于 C++17 之前",
          "需要改变类的数据成员、对象布局或对非类型参数分派",
          "显式特化的运行速度一定更快",
          "显式特化可以避免所有编译错误",
        ],
        answer: 1,
        explanation: "if constexpr 只能在函数体内分支；若不同类型需要不同成员或布局，就必须用类模板特化。",
      },
    ],
    interview: [
      {
        q: "模板特化和函数重载都能实现「对不同类型不同行为」，它们的选择规则和工程取舍是什么？",
        a: "重载在函数层面工作，重载决议根据实参类型和转换序列选择最优可行函数，支持隐式转换，也能参与 ADL；特化在模板层面工作，只对完全匹配的模板实参生效，不参与重载决议，也不支持隐式转换。函数模板不能偏特化，所以「部分类型特殊处理」通常写成重载或 if constexpr；类模板需要改变布局时只能用特化。工程上优先选简单机制。",
      },
      {
        q: "为什么把模板特化写在 .cpp 文件里容易出问题？",
        a: "因为特化是否可见会改变实例化结果。若 A.cpp 看见 Formatter<int> 的全特化，B.cpp 只看见主模板，两个翻译单元会生成不同的 format 定义；链接器按 ODR 只保留一份，最终调用哪个版本取决于链接顺序，程序行为未定义。模板和特化应放在头文件里，保证每个翻译单元看到一致的声明。",
      },
    ],
  },
  {
    id: "lambda-capture",
    trackId: "modern",
    module: "资源与泛型",
    title: "Lambda 捕获与闭包语义",
    subtitle: "值捕获、引用捕获、初始化捕获：闭包就是一个自带状态的函数对象。",
    difficulty: 2,
    minutes: 34,
    tags: ["lambda", "闭包", "捕获", "STL", "mutable"],
    objectives: [
      "区分按值捕获与按引用捕获的语义和生命周期",
      "用初始化捕获把 move-only 对象搬进闭包",
      "解释 mutable 到底改变了什么",
      "在算法与回调中写出捕获意图明确的 lambda",
    ],
    concepts: [
      {
        type: "p",
        text: "Lambda 不是魔法，编译器会为每个 lambda 表达式生成一个唯一的闭包类型，捕获列表里的每一项都变成这个类型的非静态数据成员。按值捕获在 lambda 创建时复制一份，之后原变量再怎么改，闭包看到的都是旧值；按引用捕获保存的是引用，实现上通常是指针，闭包与外部变量共享同一块存储。理解「闭包是一个对象」之后，捕获方式、mutable、生命周期这些问题都会变得自然。",
      },
      {
        type: "code",
        title: "三种基本捕获",
        code: `int limit = 10;
int sum = 0;

auto by_value = [limit](int v) { return v > limit; };
auto by_ref   = [&sum](int v) { sum += v; };
auto init     = [factor = 2](int v) { return v * factor; };`,
      },
      {
        type: "h",
        text: "捕获的生命周期",
      },
      {
        type: "p",
        text: "按引用捕获不会延长被引用对象的生命周期。如果 lambda 被返回、存进回调、交给另一个线程，而它引用的局部变量已经离开作用域，调用时就是悬垂引用，属于未定义行为。按值捕获把值复制进闭包，闭包可以安全地活得更久，代价是复制成本与「看到旧值」的语义。C++14 的初始化捕获 [value = std::move(ptr)] 可以把 move-only 对象搬进闭包，这是把 unique_ptr 交给异步任务的常用写法。",
      },
      {
        type: "table",
        headers: ["捕获写法", "语义", "典型风险"],
        rows: [
          ["[x]", "创建时复制 x", "之后修改原变量不影响闭包"],
          ["[&x]", "保存 x 的引用", "对象销毁后调用即悬垂"],
          ["[=]", "复制用到的变量", "隐式复制可能很贵"],
          ["[&]", "引用用到的变量", "容易意外捕获局部量"],
          ["[p = std::move(q)]", "初始化捕获，可移动", "仍需保证 p 的生命周期"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "隐式捕获 this 的坑",
        text: "在成员函数里写 [=] 或 [&] 会隐式捕获 this，而不是复制对象。C++20 起 [=] 捕获 this 已被弃用，应显式写 [this] 或 [*this]，让读者一眼看出闭包是否依赖对象生命周期。",
      },
      {
        type: "p",
        text: "lambda 的 operator() 默认是 const：按值捕获的成员在函数体内不能修改。加上 mutable 后 operator() 变成非 const，闭包内部的副本可以改，但外部原变量不变。这常被误解为「mutable 让 lambda 能改外面的变量」，其实它只解除闭包自身成员的 const 限制；要改外面，仍然得按引用捕获。",
      },
      {
        type: "code",
        title: "mutable 修改的是闭包副本",
        code: `auto next_even = [value = 0]() mutable {
    value += 2;
    return value;
};

next_even();   // 2
next_even();   // 4`,
      },
    ],
    exercise: {
      title: "用闭包完成数据流水线",
      brief:
        "读取一组整数、阈值和生成个数，用不同捕获方式的 lambda 完成过滤、累加、变换与生成，让每个 lambda 的捕获方式与它的职责匹配。",
      requirements: [
        "用按值捕获 limit 的 lambda 统计大于阈值的个数",
        "用按引用捕获 sum 的 lambda 累加大于阈值的元素",
        "用 copy_if 与 transform 把不大于阈值的元素翻倍，倍数用初始化捕获",
        "用带 mutable 的初始化捕获生成前 k 个偶数",
        "依次输出 above、sum、doubled、generated 四行",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <iterator>
#include <vector>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    int limit = 0;
    std::cin >> limit;
    int k = 0;
    std::cin >> k;

    // TODO: 按值捕获 limit，统计大于阈值的个数
    const int above = 0;

    // TODO: 按引用捕获 sum，累加大于阈值的元素
    long long sum = 0;

    // TODO: copy_if 过滤，transform 用初始化捕获翻倍
    std::vector<int> small;

    // TODO: 用 mutable 初始化捕获生成 k 个偶数
    std::vector<int> generated(k);

    std::cout << "above: " << above << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "doubled:";
    for (int value : small) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "generated:";
    for (int value : generated) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <iterator>
#include <vector>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> values(n);
    for (int& value : values) std::cin >> value;

    int limit = 0;
    std::cin >> limit;
    int k = 0;
    std::cin >> k;

    const int above = std::count_if(values.begin(), values.end(),
        [limit](int value) { return value > limit; });

    long long sum = 0;
    std::for_each(values.begin(), values.end(),
        [&sum, limit](int value) {
            if (value > limit) sum += value;
        });

    std::vector<int> small;
    std::copy_if(values.begin(), values.end(), std::back_inserter(small),
        [limit](int value) { return value <= limit; });
    std::transform(small.begin(), small.end(), small.begin(),
        [factor = 2](int value) { return value * factor; });

    std::vector<int> generated(k);
    std::generate(generated.begin(), generated.end(),
        [next = 0]() mutable {
            next += 2;
            return next;
        });

    std::cout << "above: " << above << '\\n';
    std::cout << "sum: " << sum << '\\n';
    std::cout << "doubled:";
    for (int value : small) std::cout << ' ' << value;
    std::cout << '\\n';
    std::cout << "generated:";
    for (int value : generated) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "limit 按值捕获，sum 按引用捕获。copy_if 先筛出小值，再在 transform 里用 [factor = 2] 翻倍。生成器写成 [next = 0]() mutable，每次调用把 next 加二。",
      success: "你的 lambda 现在有明确的捕获意图：该复制的复制，该共享的共享，该带状态的加 mutable。这正是回调与并行任务里最容易出错的地方。",
      tests: [
        {
          name: "混合正数",
          stdin: "6\n5 12 8 3 20 7\n10\n3\n",
          expected: "above: 2\nsum: 32\ndoubled: 10 16 6 14\ngenerated: 2 4 6\n",
        },
        {
          name: "阈值等于部分元素",
          stdin: "3\n1 2 3\n2\n4\n",
          expected: "above: 1\nsum: 3\ndoubled: 2 4\ngenerated: 2 4 6 8\n",
        },
        {
          name: "负数与零",
          stdin: "4\n-1 -5 0 9\n0\n2\n",
          expected: "above: 1\nsum: 9\ndoubled: -2 -10 0\ngenerated: 2 4\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "闭包的大小、类型擦除与泛型 lambda" },
      {
        type: "p",
        text: "闭包的大小至少为 1 字节，每个按值捕获的成员都会占空间，引用捕获通常只占一个指针。lambda 的闭包类型是唯一的、不可命名的，所以两个写法相同的 lambda 也是不同类型，不能直接作为 std::map 的键。需要统一类型时用 std::function，但它带来类型擦除、可能的堆分配和一次间接调用，热路径上要谨慎。",
      },
      {
        type: "p",
        text: "C++14 的泛型 lambda 让参数写成 auto，编译器把它变成带模板 operator() 的闭包，本质上是一个手写的函数对象。C++20 允许模板参数列表 []<typename T>(T value)，可以显式约束和完美转发。无捕获的 lambda 还能隐式转换为函数指针，因此可以直接传给 C 风格回调；一旦有捕获，这个转换就不存在了。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "捕获写清楚，比写短更重要",
        text: "默认显式列出要捕获的变量，避免 [=] 和 [&]。需要延长生命周期就按值捕获或初始化捕获，需要修改外部状态就按引用捕获。",
      },
    ],
    quiz: [
      {
        q: "按值捕获的变量在 lambda 创建之后被修改，闭包内看到的是什么？",
        options: ["修改后的新值", "创建时的副本", "编译错误", "未定义行为"],
        answer: 1,
        explanation: "按值捕获在创建闭包时完成复制，闭包成员与原变量此后互不影响。",
      },
      {
        q: "关于 mutable lambda，哪一句是正确的？",
        options: [
          "它能修改所有按引用捕获的变量",
          "它让 operator() 变成非 const，可修改闭包自己的副本",
          "它让闭包类型变成可拷贝",
          "它会把捕获的变量变成全局变量",
        ],
        answer: 1,
        explanation: "mutable 只解除闭包成员在 operator() 中的 const 限制；修改外部变量仍然依赖引用捕获。",
      },
    ],
    interview: [
      {
        q: "为什么按引用捕获的 lambda 不能直接交给异步任务或线程？",
        a: "因为按引用捕获保存的是指向栈上变量的指针，闭包本身不参与被引用对象的生命周期管理。异步任务真正执行时，创建 lambda 的函数可能早已返回，栈帧被复用，引用指向无效内存；读取它是未定义行为，可能读到旧值、崩溃或破坏其它对象。正确做法是按值捕获需要的数据，或用初始化捕获把 shared_ptr、unique_ptr 等所有权对象搬进闭包，把生命周期关系写进类型。",
      },
      {
        q: "用 auto 接收 lambda 和用 std::function 接收，有什么区别？",
        a: "auto 推导出闭包的唯一类型，调用可以内联，没有类型擦除开销，但每个 lambda 都是不同类型，函数签名无法统一。std::function 通过类型擦除接受任意可调用对象，适合回调表和跨接口存储，代价是可能的堆分配、一次间接调用，以及要求可拷贝（捕获 move-only 对象时要用 std::move_only_function 或 shared_ptr 包装）。热路径优先 auto 或模板参数，需要运行时多态再用 std::function。",
      },
    ],
  },
  {
    id: "exception-safety",
    trackId: "modern",
    module: "错误与系统接口",
    title: "异常安全与 RAII 边界",
    subtitle: "基本保证、强保证与不抛保证：异常抛出后，对象必须仍然合法。",
    difficulty: 3,
    minutes: 38,
    tags: ["exception", "RAII", "强异常保证", "noexcept", "copy-and-swap"],
    objectives: [
      "说清基本保证、强保证与不抛保证的区别和成本",
      "用 copy-and-swap 实现一次事务式更新",
      "解释构造函数与析构函数中抛出异常的后果",
      "理解 noexcept 对容器移动与扩容策略的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "异常安全讨论的不是「会不会抛」，而是「抛了之后对象还剩下什么状态」。基本保证：异常抛出后对象仍然合法、可析构、不变量成立，但具体值可能改变；强保证：操作要么完全成功，要么回滚到调用前状态，像事务一样；不抛保证：承诺绝不抛异常，通常标记 noexcept。三者成本递增，接口应该明确承诺哪一级，而不是笼统地说「做了异常处理」。",
      },
      {
        type: "table",
        headers: ["保证等级", "承诺", "实现成本"],
        rows: [
          ["基本保证", "对象合法、可析构，不变量成立", "最低，多数操作的目标"],
          ["强保证", "失败后回到调用前状态", "需要副本或先构造后提交"],
          ["不抛保证", "绝不抛出异常", "需证明所有子操作都不抛"],
        ],
      },
      {
        type: "code",
        title: "copy-and-swap：先构造，再提交",
        code: `void assign(const Buffer& other) {
    Buffer temp(other);   // 可能失败，但 *this 一个字节都没动
    swap(temp);           // 不抛，一次性提交
}`,
      },
      {
        type: "h",
        text: "构造与析构中的异常",
      },
      {
        type: "p",
        text: "构造函数抛出异常时，对象本身没有构造完成，它的析构函数不会执行；但已经构造完成的成员和基类会按逆序析构，所以资源应该由成员对象持有，让它们的析构函数兜底。析构函数默认是 noexcept，一旦抛出就会调用 std::terminate，因此析构里不能做可能失败的操作；需要记录错误就写日志或改用显式的错误码接口。",
      },
      {
        type: "p",
        text: "noexcept 不只是文档，它会影响 std::vector 扩容时的选择：移动构造标记 noexcept 时，容器敢用移动把元素搬到新缓冲区；否则为了强异常保证，它会退回复制。移动操作通常只交换指针，本就不该抛，所以应尽可能标记 noexcept。反过来说，给一个可能抛的函数乱加 noexcept，会让异常直接变成 terminate，比不加更糟。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "catch 不是用来吞异常的",
        text: "按引用捕获避免切片，不要用 catch(...) 静默吞掉错误。RAII 已经保证锁和内存释放，catch 的职责是转换、记录或重试，而不是让失败凭空消失。",
      },
    ],
    exercise: {
      title: "带强异常保证的缓冲区",
      brief:
        "实现 IntBuffer：push 在容量满时按两倍扩容，超过上限必须抛出 length_error 且保持原状态；pop 在空缓冲区时抛出 underflow_error。主函数统计异常次数并输出最终内容。",
      requirements: [
        "IntBuffer 初始容量为 2，最大容量为 8",
        "push 在容量满时按两倍扩容，超过上限抛 std::length_error 且状态不变",
        "pop 在空缓冲区时抛 std::underflow_error",
        "扩容必须先分配并复制成功，再替换旧缓冲区",
        "输出 size、values（栈顶到栈底）、errors 三行",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <stdexcept>
#include <string>

class IntBuffer {
public:
    explicit IntBuffer(std::size_t capacity = 2)
        : data_(new int[capacity]), capacity_(capacity) {}

    ~IntBuffer() { delete[] data_; }

    IntBuffer(const IntBuffer&) = delete;
    IntBuffer& operator=(const IntBuffer&) = delete;

    void push(int value) {
        if (size_ == capacity_) {
            // TODO: 先扩容再写入，扩容失败必须保持原状态
        }
        data_[size_++] = value;
    }

    int pop() {
        // TODO: 空缓冲区抛出 std::underflow_error
        return data_[--size_];
    }

    std::size_t size() const { return size_; }
    int at(std::size_t index) const { return data_[index]; }

private:
    static constexpr std::size_t kMaxCapacity = 8;

    // TODO: 实现 grow，超过 kMaxCapacity 抛 std::length_error

    int* data_;
    std::size_t capacity_;
    std::size_t size_ = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    IntBuffer buffer;
    int errors = 0;

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "push") {
            int value = 0;
            std::cin >> value;
            try {
                buffer.push(value);
            } catch (const std::exception&) {
                ++errors;
            }
        } else {
            try {
                buffer.pop();
            } catch (const std::exception&) {
                ++errors;
            }
        }
    }

    std::cout << "size: " << buffer.size() << '\\n';
    std::cout << "values:";
    for (std::size_t i = buffer.size(); i > 0; --i) {
        std::cout << ' ' << buffer.at(i - 1);
    }
    std::cout << '\\n';
    std::cout << "errors: " << errors << '\\n';
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <stdexcept>
#include <string>

class IntBuffer {
public:
    explicit IntBuffer(std::size_t capacity = 2)
        : data_(new int[capacity]), capacity_(capacity) {}

    ~IntBuffer() { delete[] data_; }

    IntBuffer(const IntBuffer&) = delete;
    IntBuffer& operator=(const IntBuffer&) = delete;

    void push(int value) {
        if (size_ == capacity_) grow(capacity_ * 2);
        data_[size_++] = value;
    }

    int pop() {
        if (size_ == 0) throw std::underflow_error("empty");
        return data_[--size_];
    }

    std::size_t size() const { return size_; }
    int at(std::size_t index) const { return data_[index]; }

private:
    static constexpr std::size_t kMaxCapacity = 8;

    void grow(std::size_t next) {
        if (next > kMaxCapacity) throw std::length_error("capacity");
        int* fresh = new int[next];
        for (std::size_t i = 0; i < size_; ++i) fresh[i] = data_[i];
        delete[] data_;
        data_ = fresh;
        capacity_ = next;
    }

    int* data_;
    std::size_t capacity_;
    std::size_t size_ = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    IntBuffer buffer;
    int errors = 0;

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "push") {
            int value = 0;
            std::cin >> value;
            try {
                buffer.push(value);
            } catch (const std::exception&) {
                ++errors;
            }
        } else {
            try {
                buffer.pop();
            } catch (const std::exception&) {
                ++errors;
            }
        }
    }

    std::cout << "size: " << buffer.size() << '\\n';
    std::cout << "values:";
    for (std::size_t i = buffer.size(); i > 0; --i) {
        std::cout << ' ' << buffer.at(i - 1);
    }
    std::cout << '\\n';
    std::cout << "errors: " << errors << '\\n';
    return 0;
}`,
      hint: "grow 里先 new，把旧数据复制过去，全部成功后再 delete 旧数组并更新指针与容量。push 只有在 grow 返回后才写 size_，这条顺序就是强保证。",
      success: "你把「可能失败」和「提交修改」拆成了两步，失败时对象纹丝不动。这是容器、配置和状态机都需要的异常安全骨架。",
      tests: [
        {
          name: "扩容后又回退",
          stdin: "9\npush 1\npush 2\npop\npop\npop\npush 7\npush 8\npush 9\npop\n",
          expected: "size: 2\nvalues: 8 7\nerrors: 1\n",
        },
        {
          name: "超过最大容量",
          stdin: "9\npush 1\npush 2\npush 3\npush 4\npush 5\npush 6\npush 7\npush 8\npush 9\n",
          expected: "size: 8\nvalues: 8 7 6 5 4 3 2 1\nerrors: 1\n",
        },
        {
          name: "连续空弹出",
          stdin: "4\npop\npop\npush 5\npush 6\n",
          expected: "size: 2\nvalues: 6 5\nerrors: 2\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "先做可能失败的事，最后提交" },
      {
        type: "p",
        text: "copy-and-swap 的核心不是 swap，而是把「可能失败的工作」全部放在修改 *this 之前。构造临时对象、分配新缓冲区、复制元素都可能抛；只要这些步骤失败，*this 一个字节都没变。最后用 noexcept 的 swap 一次性提交。这个模式也适用于配置更新、容器扩容和状态机切换：先算新状态，再原子替换旧状态。",
      },
      {
        type: "p",
        text: "强保证不是所有操作都给得起。对大型容器做原地修改，要么复制整个容器，要么接受基本保证；std::vector::push_back 在扩容时能提供强保证，是因为它先分配新块再搬移。工程上要按接口重要性分级：资金、索引等关键状态用强保证，统计、缓存等可重建数据用基本保证即可。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "两问定级",
        text: "失败后对象还能安全析构吗？能，就是基本保证。再问：调用方能否观察到中间状态？不能，才是强保证。",
      },
    ],
    quiz: [
      {
        q: "下列哪种实现方式最有可能提供强异常保证？",
        options: ["直接修改成员，失败时手工回滚", "copy-and-swap", "把异常全部 catch 掉", "在析构函数里重试"],
        answer: 1,
        explanation: "copy-and-swap 先在临时对象上完成全部可能失败的工作，最后用 noexcept 的 swap 提交，失败时原对象未被触碰。",
      },
      {
        q: "析构函数中抛出异常会发生什么？",
        options: ["异常被自动忽略", "异常正常传播给调用者", "调用 std::terminate", "自动转换成错误码"],
        answer: 2,
        explanation: "析构函数默认 noexcept，异常逃出析构函数会触发 std::terminate；因此析构中不能做可能失败的操作。",
      },
    ],
    interview: [
      {
        q: "什么是异常安全？三个等级应该如何取舍？",
        a: "异常安全描述异常抛出后对象的状态契约。基本保证要求对象仍然合法、可析构、不变量成立，但值可能改变；强保证要求操作原子，失败后回到调用前；不抛保证要求绝不抛异常，通常用在析构、swap 和移动上。取舍看两点：失败后调用方是否还能继续使用这个对象，以及提供强保证的成本是否可接受。关键数据结构用强保证，缓存和统计用基本保证，底层资源操作尽量 noexcept。",
      },
      {
        q: "为什么移动构造函数应该标记 noexcept？std::vector 如何利用它？",
        a: "vector 扩容时需要把旧元素搬到新缓冲区。若移动构造可能抛异常，搬到一半失败就无法恢复旧缓冲区，强异常保证会被破坏；因此 vector 用 move_if_noexcept 判断：移动构造 noexcept 或类型不可拷贝时才移动，否则退化为拷贝。移动操作通常只是偷指针，本就不该抛，标记 noexcept 能让容器选择更便宜的路径。乱标 noexcept 则会让真实异常直接 terminate。",
      },
    ],
  },
  {
    id: "optional-variant",
    trackId: "modern",
    module: "错误与系统接口",
    title: "optional、variant 与结构化结果",
    subtitle: "用类型表达「可能没有值」和「多种结果之一」，而不是靠魔法值。",
    difficulty: 2,
    minutes: 34,
    tags: ["optional", "variant", "visit", "错误处理", "类型安全"],
    objectives: [
      "用 optional 表达可预期的缺席，替代魔法返回值",
      "用 variant 保存多选一的结果并安全访问",
      "用 visit 对变体做统一分派",
      "为「值或错误」的接口选择合适的类型",
    ],
    concepts: [
      {
        type: "p",
        text: "std::optional<T> 表示「要么有一个 T，要么什么都没有」，把缺席变成类型的一部分。它替代了用 -1、空字符串、nullptr 表示失败的旧习惯：调用方必须显式检查 has_value()，无法假装拿到了值。value() 在空 optional 上抛 bad_optional_access，value_or(default) 则给出兜底值。注意 optional 仍然在内部存储一个 T，sizeof 通常大于 T，而且 optional<T&> 不合法，引用语义要用指针或 reference_wrapper。",
      },
      {
        type: "code",
        title: "optional 的两种取值方式",
        code: `std::optional<int> parse_port(std::string_view text);

int port = parse_port(env).value_or(8080);

if (auto value = parse_port(text)) {
    use(*value);              // 只在有值时解引用
}`,
      },
      {
        type: "h",
        text: "variant：类型安全的 union",
      },
      {
        type: "p",
        text: "std::variant<A, B, C> 是类型安全的 union，任何时刻只持有其中一种类型，并记住当前索引。默认构造使用第一个类型，所以第一个类型最好可默认构造；如果不行，把 std::monostate 放在第一位。std::get<T> 在类型不匹配时抛 bad_variant_access，std::get_if 返回指针，访问前必须检查。变体让「多种结果之一」不再依赖基类和虚函数，也不用 void* 加枚举。",
      },
      {
        type: "code",
        title: "get_if 与 visit",
        code: `using Value = std::variant<int, double, std::string>;
Value value = 42;

if (const int* number = std::get_if<int>(&value)) {
    std::cout << "int " << *number << '\\n';
}

std::visit([](const auto& item) { std::cout << item << '\\n'; }, value);`,
      },
      {
        type: "table",
        headers: ["类型", "表达的含义", "适用场景"],
        rows: [
          ["std::optional<T>", "有值或没有值", "查找、解析等可预期缺席"],
          ["std::variant<...>", "多种类型之一", "解析结果、状态机"],
          ["std::expected<T, E>", "成功值或错误值", "需要携带错误原因"],
          ["异常", "异常路径上的失败", "罕见、跨层、无法就地处理"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "有类型不等于可以乱取",
        text: "不要用 optional 表示「发生了错误」，它没有错误原因；不要对 variant 不检查就 get。variant 在赋值过程中抛异常时还可能进入 valueless_by_exception 状态，访问前可用 valueless_by_exception() 检查。",
      },
    ],
    exercise: {
      title: "记录解析与安全取值",
      brief:
        "读取若干条记录，每条由键、类型和值组成，存入 map<string, variant<int, double, string>>。再按查询键输出类型和值，并统计所有 int 记录的总和与个数。",
      requirements: [
        "用 std::variant<int, double, std::string> 保存记录",
        "用 std::visit 输出 int、double、text 三种形式",
        "查询键缺失时输出 missing",
        "用 std::optional<int> 提取整数值并统计总和与个数",
        "double 固定两位小数，最后两行输出 int_total 与 int_count",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <map>
#include <optional>
#include <string>
#include <variant>

using Value = std::variant<int, double, std::string>;

template <typename... Ts>
struct Overloaded : Ts... {
    using Ts::operator()...;
};
template <typename... Ts>
Overloaded(Ts...) -> Overloaded<Ts...>;

std::optional<int> as_int(const Value& value) {
    // TODO: 用 std::get_if 提取 int
    (void)value;
    return std::nullopt;
}

int main() {
    std::map<std::string, Value> store;
    int n = 0;
    std::cin >> n;

    for (int i = 0; i < n; ++i) {
        std::string key;
        std::string type;
        std::cin >> key >> type;
        // TODO: 按 type 读取 int、double 或 text，存入 store
    }

    int m = 0;
    std::cin >> m;
    for (int i = 0; i < m; ++i) {
        std::string key;
        std::cin >> key;
        // TODO: 查找并输出，缺失时输出 missing
    }

    // TODO: 统计 int 总和与个数
    std::cout << "int_total: " << 0 << '\\n';
    std::cout << "int_count: " << 0 << '\\n';
    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <map>
#include <optional>
#include <string>
#include <variant>

using Value = std::variant<int, double, std::string>;

template <typename... Ts>
struct Overloaded : Ts... {
    using Ts::operator()...;
};
template <typename... Ts>
Overloaded(Ts...) -> Overloaded<Ts...>;

std::optional<int> as_int(const Value& value) {
    if (const int* number = std::get_if<int>(&value)) return *number;
    return std::nullopt;
}

int main() {
    std::map<std::string, Value> store;
    int n = 0;
    std::cin >> n;

    for (int i = 0; i < n; ++i) {
        std::string key;
        std::string type;
        std::cin >> key >> type;
        if (type == "int") {
            int value = 0;
            std::cin >> value;
            store[key] = value;
        } else if (type == "double") {
            double value = 0.0;
            std::cin >> value;
            store[key] = value;
        } else {
            std::string value;
            std::cin >> value;
            store[key] = value;
        }
    }

    int m = 0;
    std::cin >> m;
    for (int i = 0; i < m; ++i) {
        std::string key;
        std::cin >> key;
        auto it = store.find(key);
        if (it == store.end()) {
            std::cout << "missing" << '\\n';
            continue;
        }
        std::visit(Overloaded{
            [](int value) { std::cout << "int " << value; },
            [](double value) {
                std::cout << std::fixed << std::setprecision(2)
                          << "double " << value;
            },
            [](const std::string& value) { std::cout << "text " << value; },
        }, it->second);
        std::cout << '\\n';
    }

    long long total = 0;
    int count = 0;
    for (const auto& entry : store) {
        if (auto number = as_int(entry.second)) {
            total += *number;
            ++count;
        }
    }

    std::cout << "int_total: " << total << '\\n';
    std::cout << "int_count: " << count << '\\n';
    return 0;
}`,
      hint: "map 插入时直接把 int、double、string 赋给 variant，它会自动选择对应类型。查询用 find，找不到输出 missing；as_int 用 get_if 返回指针，再解引用成 optional。",
      success: "你把「有没有值」和「是哪种值」都写进了类型，调用方再也无法绕过检查。接下来把这套类型思维带到路径与文件树上。",
      tests: [
        {
          name: "三种记录与缺失查询",
          stdin: "4\na int 42\nb double 2.5\nc text hello\nd int -3\n4\na\nb\nc\nmissing\n",
          expected: "int 42\ndouble 2.50\ntext hello\nmissing\nint_total: 39\nint_count: 2\n",
        },
        {
          name: "没有整数记录",
          stdin: "2\nx double 1\ny text world\n3\nx\ny\nz\n",
          expected: "double 1.00\ntext world\nmissing\nint_total: 0\nint_count: 0\n",
        },
        {
          name: "两条整数记录",
          stdin: "3\np int 7\nq int 8\nr text t\n2\np\nq\n",
          expected: "int 7\nint 8\nint_total: 15\nint_count: 2\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "variant 的布局与 visit 成本" },
      {
        type: "p",
        text: "variant 的大小通常是最大成员的大小加上索引和对齐填充；visit 需要根据索引分派，编译器常生成跳转表，也可能内联成 switch。相比虚函数，variant 把分派从运行时 vtable 变成索引比较，对象更紧凑，但每增加一个类型就要重新编译所有 visit 点，扩展性不如多态。",
      },
      {
        type: "p",
        text: "optional 不进行堆分配，值就存在对象内部；空状态用额外标志表示，因此 sizeof(optional<T>) 往往大于 sizeof(T)。monostate 是一个空类型，用来给 variant 提供一个可默认构造的「空」备选。C++23 的 expected<T, E> 把值和错误放进同一个类型，适合既有成功值又有可恢复错误的接口。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先问缺席是否可预期",
        text: "可预期的缺席用 optional，多选一的结果用 variant，需要错误原因用 expected，真正的异常路径才用异常。",
      },
    ],
    quiz: [
      {
        q: "对空的 std::optional<T> 调用 value() 会发生什么？",
        options: ["返回 T{}", "抛出 std::bad_optional_access", "返回 nullptr", "未定义行为"],
        answer: 1,
        explanation: "value() 在无值时抛 bad_optional_access；不检查就解引用 operator* 才是未定义行为。",
      },
      {
        q: "std::variant<A, B, C> 默认构造时持有哪个类型？",
        options: ["最后一个类型 C", "第一个类型 A，且 A 必须可默认构造", "随机选择", "必须显式指定"],
        answer: 1,
        explanation: "variant 默认构造第一个备选类型；若它不可默认构造，可把 std::monostate 放在第一位。",
      },
    ],
    interview: [
      {
        q: "optional、variant、expected 和异常分别适合什么错误处理场景？",
        a: "optional 适合「没有值」本身就是正常结果的情况，例如查找、可选配置，它不携带失败原因。variant 适合结果是有限几种类型之一，例如解析器返回整数、浮点或字符串，配合 visit 做穷尽分派。expected 适合需要同时返回成功值和错误信息的可恢复失败，例如解析错误码与位置。异常适合罕见、跨多层、当前层无法处理的失败，优点是调用路径干净，缺点是控制流不直观且有运行时成本。选型的关键是：失败是否可预期、是否需要错误原因、调用方是否有能力就地处理。",
      },
      {
        q: "variant 的 visit 分派和虚函数分派相比，各有什么取舍？",
        a: "variant 把可能类型封闭在一个编译期列表里，对象按最大成员分配、无堆分配，visit 通过索引跳转，通常更容易内联，缓存局部性也更好；代价是类型集合必须提前知道，新增类型要改所有 visit 点并重新编译，而且大对象会浪费空间。虚函数是开放集合，新增派生类不用改基类，但每个对象带 vptr、通常需要堆分配，分派走间接调用且不易内联。封闭小集合选 variant，开放扩展选多态。",
      },
    ],
  },
  {
    id: "filesystem",
    trackId: "modern",
    module: "错误与系统接口",
    title: "文件系统路径与树遍历",
    subtitle: "用 path 做词法分解，用内存树模拟一次目录扫描。",
    difficulty: 3,
    minutes: 36,
    tags: ["filesystem", "path", "目录树", "遍历", "词法规范化"],
    objectives: [
      "用 std::filesystem::path 分解、拼接与规范化路径",
      "说清 lexically_normal 与 canonical 的区别",
      "在内存中建模文件树并完成前缀统计",
      "写出顺序确定、不依赖真实磁盘的遍历逻辑",
    ],
    concepts: [
      {
        type: "p",
        text: "std::filesystem 提供三块能力：path 负责路径的词法分解与拼接，directory_iterator 负责遍历目录，file_size 与 status 负责查询元数据。真实文件系统有权限、符号链接、竞态等一堆边界，测试很难稳定；本课把文件树放在内存里，只用 path 做词法处理，输入输出完全由标准流控制。这样既能练到路径语义，又不会让测试依赖机器上的目录结构。",
      },
      {
        type: "code",
        title: "path 的词法操作",
        code: `namespace fs = std::filesystem;
fs::path p = "src/util/io.cpp";

p.filename();        // io.cpp
p.parent_path();     // src/util
p.extension();       // .cpp
p.lexically_normal().generic_string();   // src/util/io.cpp`,
      },
      {
        type: "h",
        text: "遍历与确定性",
      },
      {
        type: "p",
        text: "真实遍历要用 directory_iterator 或 recursive_directory_iterator，并优先使用带 error_code 的重载，避免权限错误直接抛异常。目录项的顺序由文件系统决定，不保证稳定；任何需要可复现输出的逻辑都必须自己排序。递归遍历还要考虑符号链接环、挂载点和超深目录，生产代码通常设置最大深度，并在出错时记录而不是崩溃。",
      },
      {
        type: "table",
        headers: ["操作", "示例", "结果"],
        rows: [
          ["filename()", "path(\"a/b.txt\").filename()", "b.txt"],
          ["parent_path()", "path(\"a/b.txt\").parent_path()", "a"],
          ["extension()", "path(\"a/b.txt\").extension()", ".txt"],
          ["lexically_normal()", "path(\"a/./b/../c\").lexically_normal()", "a/c"],
          ["operator/", "path(\"a\") / \"b.txt\"", "a/b.txt"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "词法路径不等于真实路径",
        text: "不要用字符串加号拼路径，用 operator/。lexically_normal 只做词法化简，不访问磁盘；遇到符号链接时结果可能与真实路径不同，安全判断必须用会查询文件系统的接口。",
      },
      {
        type: "p",
        text: "内存文件树可以用 map<string, long long> 表示「规范化路径 -> 大小」，重复路径后写覆盖前写，这与真实文件系统「同一路径只有一个文件」一致。前缀查询必须按路径组件边界匹配：src 应该匹配 src/main.cpp 和 src/util/io.cpp，但不应该匹配 src2/main.cpp；同时 src 这个目录本身不算文件。最深的文件按组件数量比较，平局再按字典序，才能保证输出稳定。",
      },
    ],
    exercise: {
      title: "内存文件树与前缀统计",
      brief:
        "从标准输入读取若干条路径和大小，构建内存文件树，输出文件数、总大小、最深路径以及指定前缀下的文件数。整个过程不创建、不读取任何真实文件。",
      requirements: [
        "用 std::filesystem::path 解析路径并 lexically_normal",
        "同一路径重复出现时，后面的 size 覆盖前面的",
        "files 与 total 基于去重后的结果",
        "deepest 按路径组件数比较，平局取字典序更小者",
        "under <prefix> 只统计组件边界匹配的文件，目录本身不算",
      ],
      starter: `#include <filesystem>
#include <iostream>
#include <iterator>
#include <map>
#include <string>

namespace fs = std::filesystem;

bool under_prefix(const std::string& path, const std::string& prefix) {
    // TODO: 按组件边界判断，prefix 本身不算匹配
    (void)path;
    (void)prefix;
    return false;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::map<std::string, long long> files;

    for (int i = 0; i < n; ++i) {
        std::string raw;
        long long size = 0;
        std::cin >> raw >> size;
        // TODO: 规范化路径后写入 files
        files[raw] = size;
    }

    std::string raw_prefix;
    std::cin >> raw_prefix;
    // TODO: 规范化前缀并去掉尾部斜杠
    std::string prefix = raw_prefix;

    long long total = 0;
    std::string deepest;
    int best_depth = -1;
    long long under = 0;

    for (const auto& entry : files) {
        total += entry.second;
        // TODO: 计算路径深度并更新 deepest
        if (best_depth < 0) {
            // TODO: 用组件数量更新 best_depth 与 deepest
        }
        // TODO: 统计 under
    }

    std::cout << "files: " << files.size() << '\\n';
    std::cout << "total: " << total << '\\n';
    std::cout << "deepest: " << (deepest.empty() ? "-" : deepest) << '\\n';
    std::cout << "under " << prefix << ": " << under << '\\n';
    return 0;
}`,
      solution: `#include <filesystem>
#include <iostream>
#include <iterator>
#include <map>
#include <string>

namespace fs = std::filesystem;

bool under_prefix(const std::string& path, const std::string& prefix) {
    if (prefix.empty()) return true;
    if (path.size() <= prefix.size()) return false;
    if (path.compare(0, prefix.size(), prefix) != 0) return false;
    return path[prefix.size()] == '/';
}

int main() {
    int n = 0;
    std::cin >> n;
    std::map<std::string, long long> files;

    for (int i = 0; i < n; ++i) {
        std::string raw;
        long long size = 0;
        std::cin >> raw >> size;
        files[fs::path(raw).lexically_normal().generic_string()] = size;
    }

    std::string raw_prefix;
    std::cin >> raw_prefix;
    std::string prefix =
        fs::path(raw_prefix).lexically_normal().generic_string();
    while (!prefix.empty() && prefix.back() == '/') prefix.pop_back();

    long long total = 0;
    std::string deepest;
    int best_depth = -1;
    long long under = 0;

    for (const auto& entry : files) {
        total += entry.second;
        const fs::path path(entry.first);
        const int depth =
            static_cast<int>(std::distance(path.begin(), path.end()));
        if (depth > best_depth) {
            best_depth = depth;
            deepest = entry.first;
        }
        if (under_prefix(entry.first, prefix)) ++under;
    }

    std::cout << "files: " << files.size() << '\\n';
    std::cout << "total: " << total << '\\n';
    std::cout << "deepest: " << (deepest.empty() ? "-" : deepest) << '\\n';
    std::cout << "under " << prefix << ": " << under << '\\n';
    return 0;
}`,
      hint: "用 lexically_normal().generic_string() 统一路径。深度用 std::distance(path.begin(), path.end()) 数组件。map 已按字典序排列，只在 depth 严格更大时更新，平局自然保留更小的路径。",
      success: "你在内存里完成了一次可复现的目录扫描，没有碰任何真实文件。路径规范化、边界匹配和排序，正是文件系统代码最容易出错的三处。",
      tests: [
        {
          name: "重复路径覆盖",
          stdin: "5\nsrc/main.cpp 120\nsrc/util/io.cpp 80\nREADME.md 10\nsrc/util/io.cpp 40\ndocs/guide.md 25\nsrc\n",
          expected: "files: 4\ntotal: 195\ndeepest: src/util/io.cpp\nunder src: 2\n",
        },
        {
          name: "深度相同按字典序",
          stdin: "4\na/b/c.txt 1\na/b/d.txt 2\na/x.txt 3\na 4\na/b\n",
          expected: "files: 4\ntotal: 10\ndeepest: a/b/c.txt\nunder a/b: 2\n",
        },
        {
          name: "点前缀规范化",
          stdin: "5\n./data/x.bin 100\ndata/y.bin 50\ndata/sub/z.bin 25\ntop.txt 5\ndata/x.bin 200\ndata\n",
          expected: "files: 4\ntotal: 280\ndeepest: data/sub/z.bin\nunder data: 3\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "lexically_normal 与 canonical 的差别" },
      {
        type: "p",
        text: "lexically_normal 只处理点号和多余分隔符，不访问文件系统；canonical 会解析符号链接并要求路径存在，weakly_canonical 允许尾部不存在。三者用途不同：展示和去重用词法规范化，安全检查用 canonical 并处理 TOCTOU，构造可能不存在的输出路径用 weakly_canonical。把词法结果当成真实路径去做权限判断，是常见的安全漏洞。",
      },
      {
        type: "p",
        text: "遍历大目录时，directory_iterator 每次递增都可能触发系统调用，网络文件系统上尤其慢；需要多次扫描时可以先收集到 vector 再排序。递归遍历要注意栈深度，超深目录可能耗尽栈，生产代码可以用显式栈或设置深度上限。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "两条纪律",
        text: "先规范化再比较，先排序再输出。测试里永远不要依赖文件系统返回目录项的顺序。",
      },
    ],
    quiz: [
      {
        q: "std::filesystem::path::lexically_normal 会做什么？",
        options: [
          "解析符号链接并访问磁盘",
          "只做词法化简，不访问文件系统",
          "检查路径的读写权限",
          "自动创建缺失的目录",
        ],
        answer: 1,
        explanation: "lexically_normal 只处理点号、双点号和分隔符，不查询文件系统；真实解析要用 canonical 或 weakly_canonical。",
      },
      {
        q: "目录遍历结果在输出前为什么通常要排序？",
        options: [
          "目录项顺序不保证稳定，排序才能复现",
          "排序可以提升文件读取权限",
          "不排序会导致编译错误",
          "filesystem 要求必须升序",
        ],
        answer: 0,
        explanation: "目录项顺序由文件系统实现决定，不同机器和不同时刻都可能不同；排序是让测试与输出确定的最简单办法。",
      },
    ],
    interview: [
      {
        q: "lexically_normal、weakly_canonical 和 canonical 有什么区别？",
        a: "lexically_normal 纯词法处理，不访问磁盘，速度快，但遇到符号链接时结果不等于真实路径。canonical 要求路径存在，会解析所有符号链接并返回绝对路径，失败时抛异常或返回 error_code。weakly_canonical 是折中：尽可能解析已存在的前缀，允许尾部不存在，适合构造输出路径。工程上，展示和去重用词法版本，权限与包含关系判断用 canonical，但要注意检查与使用之间的竞态。",
      },
      {
        q: "目录遍历有哪些坑？如何写出可测试的文件系统代码？",
        a: "常见坑包括：目录项顺序不稳定、权限错误直接抛异常、符号链接形成环、挂载点跨越、路径过长、检查与使用之间的 TOCTOU。做法是优先用 error_code 重载、限制递归深度、对结果排序、把路径规范化和业务逻辑拆开。为了可测试，把「读取目录」抽象成一个返回路径列表的接口，核心统计逻辑只接受内存中的路径和大小，这样测试不需要真实磁盘，也不会受运行环境影响。",
      },
    ],
  },
  {
    id: "thread-sync",
    trackId: "modern",
    module: "错误与系统接口",
    title: "互斥量、条件变量与线程协作",
    subtitle: "用条件变量把「谁先谁后」写成协议，而不是靠 sleep 碰运气。",
    difficulty: 3,
    minutes: 38,
    tags: ["thread", "mutex", "condition_variable", "atomic", "同步"],
    objectives: [
      "用 mutex 与 RAII 锁保护临界区",
      "用条件变量和谓词实现线程间的轮次协议",
      "区分 atomic 与 mutex 的适用边界",
      "写出不依赖 sleep、可稳定复现的并发测试",
    ],
    concepts: [
      {
        type: "p",
        text: "只要两个线程同时访问同一块内存，且至少一个在写，就必须有同步，否则构成数据竞争，属于未定义行为。std::mutex 提供互斥：同一时刻只有一个线程能进入临界区。不要手写 lock 与 unlock，用 std::lock_guard 或 std::unique_lock 让 RAII 保证异常和提前返回时也能解锁。std::atomic 适合单个变量的读改写，但它不能把多个变量的更新变成原子事务。",
      },
      {
        type: "code",
        title: "锁与原子变量",
        code: `std::mutex mutex;
long long total = 0;
{
    std::lock_guard<std::mutex> lock(mutex);
    total += value;
}

std::atomic<long long> counter{0};
counter.fetch_add(1, std::memory_order_relaxed);`,
      },
      {
        type: "h",
        text: "条件变量：把等待写成协议",
      },
      {
        type: "p",
        text: "条件变量用于「等某个条件成立」。wait 必须带谓词，写成 cv.wait(lock, [&]{ return ready; })，因为它可能虚假唤醒，也可能在 notify 之后才醒来。修改条件必须在持有锁时进行，notify 可以在锁内或锁外，但通常解锁后再 notify 能减少被唤醒线程立刻阻塞的概率。忘记谓词、用 if 代替 while、或者在没持有锁时改条件，是三个最常见的错误。",
      },
      {
        type: "code",
        title: "轮次协议的骨架",
        code: `std::unique_lock<std::mutex> lock(mutex);
cv.wait(lock, [&] { return turn > n || turn % 2 == parity; });
if (turn > n) return;

// 条件成立，修改共享状态
cv.notify_all();`,
      },
      {
        type: "table",
        headers: ["工具", "保护范围", "注意"],
        rows: [
          ["std::mutex", "临界区", "必须配对解锁"],
          ["lock_guard", "作用域", "不可提前解锁"],
          ["unique_lock", "作用域", "可解锁，可配合条件变量"],
          ["atomic", "单个变量", "不组成事务"],
          ["condition_variable", "等待条件", "必须带谓词"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "死锁的三个常见来源",
        text: "两把锁顺序相反、持锁调用回调、等待一个永远不会发生的通知。固定加锁顺序，用 std::scoped_lock 一次锁多把，不要在持锁时调用未知代码。",
      },
      {
        type: "p",
        text: "本课用 turn 协议让两个线程交替输出：奇数线程等 turn 为奇数，偶数线程等 turn 为偶数，打印后把 turn 加一并 notify_all。这样输出顺序完全由协议决定，不依赖 sleep，也不依赖调度器，测试可以稳定复现。用 atomic 累加和，是为了演示单变量场景不需要锁，但它的正确性仍依赖 turn 已经建立了先后关系。",
      },
    ],
    exercise: {
      title: "条件变量交替输出",
      brief:
        "用两个线程交替输出 1 到 n：奇数线程输出奇数，偶数线程输出偶数。用 mutex 与 condition_variable 维护轮次，用 atomic 累加总和，所有输出必须严格递增。",
      requirements: [
        "恰好创建两个线程，分别负责奇数与偶数",
        "用 mutex 保护 turn，用 condition_variable 等待轮次",
        "wait 必须带谓词，轮次推进后 notify_all",
        "所有线程必须 join，输出顺序为 1 到 n",
        "输出 sequence 与 sum 两行，数字间单空格",
      ],
      starter: `#include <atomic>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <thread>

int main() {
    int n = 0;
    std::cin >> n;

    std::mutex mutex;
    std::condition_variable cv;
    int turn = 1;
    (void)turn;
    std::atomic<long long> total{0};

    // TODO: 实现 worker，按奇偶等待自己的轮次
    // TODO: 创建两个线程并 join

    std::cout << "sequence: " << '\\n';
    std::cout << "sum: " << total.load() << '\\n';
    return 0;
}`,
      solution: `#include <atomic>
#include <condition_variable>
#include <iostream>
#include <mutex>
#include <thread>

int main() {
    int n = 0;
    std::cin >> n;

    std::mutex mutex;
    std::condition_variable cv;
    int turn = 1;
    std::atomic<long long> total{0};

    auto worker = [&](int parity) {
        while (true) {
            std::unique_lock<std::mutex> lock(mutex);
            cv.wait(lock, [&] { return turn > n || turn % 2 == parity; });
            if (turn > n) return;

            std::cout << turn;
            if (turn == n) std::cout << '\\n';
            else std::cout << ' ';

            total.fetch_add(turn, std::memory_order_relaxed);
            ++turn;
            cv.notify_all();
        }
    };

    std::cout << "sequence: ";
    std::thread odd(worker, 1);
    std::thread even(worker, 0);
    odd.join();
    even.join();

    std::cout << "sum: " << total.load(std::memory_order_relaxed) << '\\n';
    return 0;
}`,
      hint: "两个线程跑同一个 worker，用 parity 区分奇偶。wait 的谓词是 turn > n 或 turn % 2 == parity；打印后 ++turn 再 notify_all。最后一个数字后面换行。",
      success: "你没有用一次 sleep，却让两个线程严格交替。协议、谓词和 join 三件事做对，并发输出就可以被测试稳定复现。",
      tests: [
        {
          name: "五个数字",
          stdin: "5\n",
          expected: "sequence: 1 2 3 4 5\nsum: 15\n",
        },
        {
          name: "只有一个数字",
          stdin: "1\n",
          expected: "sequence: 1\nsum: 1\n",
        },
        {
          name: "偶数个数字",
          stdin: "8\n",
          expected: "sequence: 1 2 3 4 5 6 7 8\nsum: 36\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "为什么 wait 必须放在谓词循环里" },
      {
        type: "p",
        text: "条件变量可能虚假唤醒：没有任何 notify，wait 也会返回。如果用 if 判断一次就继续，线程会在条件不成立时进入临界区。cv.wait(lock, pred) 内部等价于 while (!pred()) wait(lock)，它把「检查条件」和「进入等待」放在同一把锁下，避免丢失唤醒。谓词应该只读共享状态，不要做耗时工作，也不要在谓词里加锁。",
      },
      {
        type: "p",
        text: "atomic 的默认内存序是 seq_cst，最直观也最贵；relaxed 只保证原子性，不建立跨线程的可见性顺序。本课的 sum 用 relaxed 就够，因为 turn 的互斥与条件变量已经建立了 happens-before。不要为了性能随手改成 relaxed，除非能说清每一条同步边。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "测试并发靠协议，不靠运气",
        text: "用互斥量、条件变量和 join 制造确定顺序，不要用 sleep 让线程「大概齐」跑到某一步。",
      },
    ],
    quiz: [
      {
        q: "condition_variable::wait 为什么必须带谓词？",
        options: [
          "避免虚假唤醒和丢失唤醒",
          "为了提升等待性能",
          "wait 必须在无锁状态调用",
          "让线程按创建顺序运行",
        ],
        answer: 0,
        explanation: "wait 可能虚假唤醒，也可能在通知前就错过状态变化；谓词循环把条件检查和等待放在同一把锁下。",
      },
      {
        q: "atomic 能否替代 mutex 保护多个相关变量？",
        options: [
          "能，atomic 足够",
          "不能，它只保证单个变量的原子性",
          "能，只要使用 seq_cst",
          "不能，因为 atomic 不可拷贝",
        ],
        answer: 1,
        explanation: "多个变量需要作为一个整体保持一致性时，必须用锁；atomic 只让单个操作不可分割。",
      },
    ],
    interview: [
      {
        q: "mutex、atomic、condition_variable 各自解决什么问题？",
        a: "mutex 解决互斥：把多条语句组成临界区，保证同一时刻只有一个线程执行，适合保护复合不变量。atomic 解决单个变量的原子读改写，避免数据竞争，但不提供事务语义。condition_variable 解决等待与通知：线程在条件不成立时睡眠，条件变化时被唤醒，必须配合 mutex 和谓词使用。三者常组合：mutex 保护状态，condition_variable 等待状态变化，atomic 用于独立的计数或标志。",
      },
      {
        q: "如何避免死锁？",
        a: "第一，固定所有线程的加锁顺序，或者用 std::scoped_lock 一次性锁住多把锁，让标准库处理顺序。第二，不要在持锁时调用未知回调、用户代码或可能再次加锁的函数。第三，给等待设置超时或取消路径，避免永久等待。第四，缩小临界区，但不要为了缩小而破坏不变量。最后，用工具和压力测试复现问题；死锁往往在低概率时序下才出现，不能只靠代码审查。",
      },
    ],
  },
];
