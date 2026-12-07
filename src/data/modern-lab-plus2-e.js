// Native Lab · 现代 C++ 扩建 E 卷
// 泛型契约三部曲：concepts、可变参数模板与 SFINAE，全部为纯 C++20 stdin/stdout 实验。
// 每课五组自动测试，其中后两组为综合测试，覆盖多个学习目标。

export const MODERN_LAB_PLUS2_E_LESSONS = [
  {
    id: "template-concepts",
    trackId: "modern",
    module: "资源与泛型",
    chapter: "M15 / concepts 约束",
    title: "concepts：把模板契约写进类型系统",
    subtitle: "让类型要求在调用点被检查，而不是在实例化深处炸开。",
    difficulty: 3,
    minutes: 26,
    tags: ["concepts", "requires", "模板约束", "C++20", "重载"],
    objectives: [
      "用 concept 与 requires 表达式描述模板参数必须具备的操作",
      "解释约束如何参与重载解析，以及偏序为什么让更具体的版本胜出",
      "把无约束模板改造成带标准 concepts 的接口，并判断约束不该承担什么",
    ],
    concepts: [
      {
        type: "p",
        text: "模板的参数类型在调用点确定，但函数体直到实例化才检查。一个不满足要求的类型可以一路通过重载解析，最后在模板展开的深处炸出一屏错误；错误信息指向库内部，而不是调用方用错的类型。concepts 把「这个类型必须能做什么」写成声明的一部分，让检查发生在重载解析阶段，错误直接落在调用点。",
      },
      {
        type: "code",
        title: "同一段逻辑，约束前后",
        code: String.raw`template <typename T>
T twice(T value) {
    return value + value;   // T 不支持 + 时，错误在实例化深处才出现
}

template <typename T>
concept Addable = requires(T a, T b) {
    { a + b } -> std::convertible_to<T>;
};

template <Addable T>
T twice(T value) {
    return value + value;   // 调用点就能被检查
}`,
      },
      {
        type: "h",
        text: "requires 表达式在检查什么",
      },
      {
        type: "p",
        text: "requires 表达式是一组编译期检查：它只判断其中的表达式是否良构，不求值，也不要求 constexpr。简单要求写一个合法表达式；类型要求写 typename T::value_type；复合要求用花括号包住表达式，并可追加 noexcept 与返回类型约束；嵌套要求用 requires 再引入一个 concept。任何一条不满足，整个 requires 表达式就为 false。",
      },
      {
        type: "code",
        title: "四类要求写在一起",
        code: String.raw`template <typename T>
concept Sized = requires(const T& value) {
    typename T::value_type;                               // 类型要求
    { value.size() } -> std::convertible_to<std::size_t>; // 复合要求
    requires std::same_as<typename T::value_type, int>;   // 嵌套要求
};`,
      },
      {
        type: "h",
        text: "约束写在哪",
      },
      {
        type: "p",
        text: "约束可以写在 template 头部（template <typename T> requires Concept<T>）、写在模板参数上（template <Concept T>），或写成缩写函数模板（void f(Concept auto value)）。三种写法语义一致，都是签名的一部分，参与重载解析与偏序。约束只在编译期求值，运行期没有额外对象、没有分支，也不会生成检查代码。",
      },
      {
        type: "code",
        title: "缩写模板让签名自己说明要求",
        code: String.raw`void scale(std::integral auto& value, int factor) {
    value *= factor;
}

void scale(std::floating_point auto& value, double factor) {
    value *= factor;
}`,
      },
      {
        type: "h",
        text: "重载解析与偏序",
      },
      {
        type: "p",
        text: "当多个候选都满足时，编译器比较它们的约束强弱。规则叫 subsumption：约束 P 蕴含 Q，就说 P 比 Q 更强，P 胜出。实现上只做语法层面的原子约束比较，不做完整定理证明；因此 P 与 Q 的合取比 P 强，P 又比 P 或 Q 的析取强，而两个逻辑上等价但写法不同的约束可能互不包含，导致歧义。约束越具体，越应该用合取表达。",
      },
      {
        type: "code",
        title: "更具体的约束赢下重载",
        code: String.raw`template <typename T>
concept Numeric = std::integral<T> || std::floating_point<T>;

template <Numeric T>
void show(T) { std::cout << "numeric\n"; }

template <std::integral T>
void show(T) { std::cout << "integral\n"; }

show(42);    // integral：std::integral 蕴含 Numeric，约束更强
show(1.5);   // numeric：只有第一个版本可行`,
      },
      {
        type: "table",
        headers: ["维度", "concepts", "SFINAE（enable_if）", "static_assert"],
        rows: [
          ["检查时机", "重载解析阶段", "模板替换阶段", "实例化之后"],
          ["错误信息", "直接指出哪个约束不满足", "模板替换失败，信息冗长", "自定义的断言文本"],
          ["参与重载", "是，支持偏序", "是，靠条件互斥", "否"],
          ["可读性", "声明即文档", "依赖技巧与注释", "只能兜底"],
          ["运行期成本", "无", "无", "无"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "concept 不是单元测试",
        text: "requires 只检查表达式能否编译，不检查返回值是否正确，也不检查复杂度、异常安全与线程安全。复合要求 { c.size() } -> std::convertible_to<std::size_t> 通过，并不代表 size 返回的是真实元素个数。约束把接口要求写清楚，语义仍然要靠文档与测试守住。",
      },
      {
        type: "p",
        text: "标准库在 concepts 与 iterator、ranges 头文件里提供了常用约束：std::same_as、std::convertible_to、std::integral、std::floating_point、std::totally_ordered、std::invocable、std::ranges::range。类模板同样可以约束，例如 template <typename T> requires std::totally_ordered<T> class OrderedSet。约束不改变实例化后的代码，只决定哪些类型允许进入实例化。",
      },
    ],
    exercise: {
      title: "用 concept 分流整型与浮点统计",
      brief:
        "实现两个受约束的 report 重载：整型用 long long 累加并输出整数和，浮点用 double 累加并按三位小数输出。输入用 kind 选择解析路径，n 为 0 时输出全零。",
      requirements: [
        "定义 concept Numeric，要求 std::integral 或 std::floating_point",
        "report 提供两个重载，分别用 requires std::integral<T> 与 requires std::floating_point<T> 进一步约束",
        "第一行 kind 为 i 或 d，第二行 n，随后 n 个数",
        "依次输出 kind、sum、mean、max、positive 五行，mean 固定三位小数",
        "浮点的 sum 与 max 也固定三位小数；整型的 mean 固定三位小数",
        "n 为 0 时 sum、mean、max、positive 全部为 0",
      ],
      starter: String.raw`#include <concepts>
#include <iomanip>
#include <iostream>
#include <vector>

template <typename T>
concept Numeric = std::integral<T> || std::floating_point<T>;

template <Numeric T> requires std::integral<T>
void report(const std::vector<T>& values) {
    (void)values;
    // TODO: 用 long long 累加，统计最大值与正数个数
}

template <Numeric T> requires std::floating_point<T>
void report(const std::vector<T>& values) {
    (void)values;
    // TODO: 用 double 累加，统计最大值与正数个数
}

int main() {
    char kind = 'i';
    std::size_t n = 0;
    if (!(std::cin >> kind >> n)) return 0;

    if (kind == 'i') {
        std::vector<int> values(n);
        for (int& value : values) std::cin >> value;
        report(values);
    } else {
        std::vector<double> values(n);
        for (double& value : values) std::cin >> value;
        report(values);
    }
    return 0;
}`,
      solution: String.raw`#include <concepts>
#include <iomanip>
#include <iostream>
#include <vector>

template <typename T>
concept Numeric = std::integral<T> || std::floating_point<T>;

template <Numeric T> requires std::integral<T>
void report(const std::vector<T>& values) {
    long long sum = 0;
    T max = 0;
    int positive = 0;
    if (!values.empty()) max = values.front();

    for (const T value : values) {
        sum += static_cast<long long>(value);
        if (value > max) max = value;
        if (value > 0) ++positive;
    }

    const double mean = values.empty()
        ? 0.0
        : static_cast<double>(sum) / static_cast<double>(values.size());

    std::cout << "kind=integral\n";
    std::cout << "sum=" << sum << '\n';
    std::cout << "mean=" << std::fixed << std::setprecision(3) << mean << '\n';
    std::cout << "max=" << max << '\n';
    std::cout << "positive=" << positive << '\n';
}

template <Numeric T> requires std::floating_point<T>
void report(const std::vector<T>& values) {
    double sum = 0.0;
    T max = 0;
    int positive = 0;
    if (!values.empty()) max = values.front();

    for (const T value : values) {
        sum += value;
        if (value > max) max = value;
        if (value > 0) ++positive;
    }

    const double mean = values.empty()
        ? 0.0
        : sum / static_cast<double>(values.size());

    std::cout << "kind=floating\n";
    std::cout << std::fixed << std::setprecision(3);
    std::cout << "sum=" << sum << '\n';
    std::cout << "mean=" << mean << '\n';
    std::cout << "max=" << max << '\n';
    std::cout << "positive=" << positive << '\n';
}

int main() {
    char kind = 'i';
    std::size_t n = 0;
    if (!(std::cin >> kind >> n)) return 0;

    if (kind == 'i') {
        std::vector<int> values(n);
        for (int& value : values) std::cin >> value;
        report(values);
    } else {
        std::vector<double> values(n);
        for (double& value : values) std::cin >> value;
        report(values);
    }
    return 0;
}`,
      hint: "先让两个重载只差 requires 子句，再把读取与输出顺序写成同一套。std::fixed 一旦设置会影响后续所有浮点输出，所以要在输出 kind 之后统一设置一次。",
      success: "你用约束把类型分流写进了签名，而不是在函数体里堆 if constexpr。下一步是把这套约束用到类模板与算法接口上。",
      tests: [
        {
          name: "整型正负混合",
          stdin: "i\n5\n10 -5 20 0 7\n",
          expected: "kind=integral\nsum=32\nmean=6.400\nmax=20\npositive=3\n",
        },
        {
          name: "浮点基本统计",
          stdin: "d\n5\n1.1 2.2 -0.3 0.4 -2.5\n",
          expected: "kind=floating\nsum=0.900\nmean=0.180\nmax=2.200\npositive=3\n",
        },
        {
          name: "空序列的零值约定",
          stdin: "i\n0\n",
          expected: "kind=integral\nsum=0\nmean=0.000\nmax=0\npositive=0\n",
        },
        {
          name: "综合：整型边界与大幅值",
          stdin: "i\n4\n2147483647 2147483647 -1 -2147483647\n",
          expected:
            "kind=integral\nsum=2147483646\nmean=536870911.500\nmax=2147483647\npositive=2\n",
        },
        {
          name: "综合：浮点正负抵消与精度",
          stdin: "d\n6\n0.1 0.2 0.3 -0.6 1.5 -1.0\n",
          expected: "kind=floating\nsum=0.500\nmean=0.083\nmax=1.500\npositive=4\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "原子约束与偏序的边界",
      },
      {
        type: "p",
        text: "编译器先把约束拆成原子约束的合取与析取。两个原子约束只有在表达式相同、且模板参数映射相同时才视为同一个原子。于是 std::integral<T> 与自定义的 is_integral_v<T> 虽然语义等价，却互不包含；把两个只差这种写法的重载放在一起，调用会变成歧义。这也是库作者倾向于复用标准 concept、而不是重新发明一个同名约束的原因。",
      },
      {
        type: "code",
        title: "合取越多，偏序越靠前",
        code: String.raw`template <typename T>
concept Hashable = requires(const T& value) {
    { std::hash<T>{}(value) } -> std::convertible_to<std::size_t>;
};

template <typename T>
concept OrderedHashable = Hashable<T> && std::totally_ordered<T>;

template <OrderedHashable T>
void index(const T&);          // 合取更多，约束更强

template <Hashable T>
void index(const T&);          // 只会被上一个版本偏序击败`,
      },
    ],
    quiz: [
      {
        q: "关于 concept 的检查时机与成本，哪项正确？",
        options: [
          "concept 在运行期检查类型是否满足要求，失败时抛异常",
          "concept 在编译期参与重载解析，运行期不产生任何检查代码",
          "concept 会把模板体编译两次，一次检查约束一次生成代码",
          "concept 只对类模板生效，函数模板仍然只能靠 SFINAE",
        ],
        answer: 1,
        explanation:
          "concept 是编译期的谓词，参与重载解析与偏序，不会在运行期留下检查或分支。模板体只按约束满足后的类型实例化一次；函数模板与类模板都可以使用 concept。",
      },
      {
        q: "设有 concept Numeric 表示整型或浮点，另有两个分别以 Numeric 与 std::integral 约束的 show 重载，调用 show(42) 会选择哪一个？",
        options: [
          "Numeric 版本，因为它是更通用的版本",
          "integral 版本，因为 std::integral 蕴含 Numeric，约束更强",
          "两个都实例化，运行时按类型选择",
          "编译失败，约束不能用于重载区分",
        ],
        answer: 1,
        explanation:
          "std::integral<T> 是 Numeric<T> 这个析取式的一个操作数，偏序上更强，因此整型实参选择 integral 版本；浮点实参只满足 Numeric 版本。两个重载不会被同时实例化。",
      },
    ],
    interview: [
      {
        q: "设计一个对外模板 API 时，你会如何划分 concept 的粒度？",
        a: "按调用方真正依赖的操作集合划分，而不是按具体类型划分。最小契约优先：只需要比较就不要要求可哈希；把常用操作拆成小 concept，再用合取组合出更具体的约束，并给组合起可读的名字。不要把手写实现才会用到的成员写进公共约束，否则实现一换，接口就破坏。约束要配反例测试：挑一个差一点满足的类型，确认它被正确拒绝，而且错误信息能指出缺哪条要求。",
      },
      {
        q: "从 enable_if 迁移到 concepts 时，哪些地方不能机械替换？",
        a: "先看重载集合：enable_if 靠条件互斥，concepts 靠偏序，原本互斥的两个重载可能因为一个约束蕴含另一个而改变选择，原本靠默认模板参数占位区分的重载也需要重写。其次看错误处理：concept 不能约束函数体，原来用 static_assert 给出的定制诊断仍要保留。再次看兼容性：需要支持 C++17 的库不能直接使用 concepts。最后重新评估编译时间与实例化数量，约束不是零成本的语法糖。",
      },
    ],
  },
  {
    id: "variadic-templates",
    trackId: "modern",
    module: "资源与泛型",
    chapter: "M16 / 可变参数",
    title: "可变参数模板：把参数包拆开用",
    subtitle: "参数包、折叠表达式与完美转发，让可变参数在编译期展开。",
    difficulty: 3,
    minutes: 28,
    tags: ["variadic", "折叠表达式", "参数包", "完美转发", "sizeof..."],
    objectives: [
      "读懂参数包在哪些位置展开，并用 sizeof... 取得包长度",
      "用折叠表达式替代递归展开，并说清空包时的单位元规则",
      "用转发引用与 std::forward 把参数原样传给下一层",
    ],
    concepts: [
      {
        type: "p",
        text: "C 风格可变参数靠 va_list，调用方与实现方都不知道真实类型，读错一个位置就是未定义行为。可变参数模板把参数个数与类型都保留在类型系统里：编译器为每一组实参实例化一个函数，参数个数用 sizeof... 在编译期取得，类型信息一个都不丢。代价是每个不同的参数组合都会生成一份代码。",
      },
      {
        type: "code",
        title: "最基本的参数包",
        code: String.raw`template <typename... Ts>
std::size_t count(const Ts&...) {
    return sizeof...(Ts);
}

count();                 // 0
count(1, 2.5, "three");  // 3，三个类型各不相同`,
      },
      {
        type: "h",
        text: "参数包只能被展开",
      },
      {
        type: "p",
        text: "参数包本身不是一个值，不能下标访问、不能遍历，只能出现在展开位置：函数实参、模板实参、花括号初始化列表、基类列表、lambda 捕获、using 声明等。每个展开位置都有自己的模式，同一个包里所有模式的长度必须一致。展开发生在编译期，因此包的长度和每个元素的类型在生成代码时已经完全确定。",
      },
      {
        type: "code",
        title: "同一个包，三种展开位置",
        code: String.raw`template <typename... Ts>
void relay(Ts&&... values) {
    target(std::forward<Ts>(values)...);   // 函数实参位置展开
}

template <typename... Ts>
struct Bundle : Ts... {                    // 基类列表位置展开
    using Ts::operator()...;                // using 声明位置展开
};

std::vector<std::size_t> sizes{sizeof(Ts)...};   // 初始化列表位置展开`,
      },
      {
        type: "h",
        text: "C++17 之前：递归展开",
      },
      {
        type: "p",
        text: "折叠表达式之前，标准做法是写一个无参终止重载，再写一个每次剥掉第一个参数的递归版本。它清晰地表达了「逐个处理」的语义，但每个参数都会产生一层函数调用与一次模板实例化，参数多时编译时间与代码体积都会上升。C++17 的折叠表达式把这类递归压成一条表达式，是首选写法。",
      },
      {
        type: "code",
        title: "折叠表达式与等价的递归写法",
        code: String.raw`template <typename... Ts>
auto sum(const Ts&... values) {
    return (0 + ... + values);        // 二元左折，0 是初值
}

template <typename... Ts>
bool all_positive(const Ts&... values) {
    return ((values > 0) && ...);     // 一元右折，空包结果为 true
}

void print() {}                       // 递归终止

template <typename First, typename... Rest>
void print(const First& first, const Rest&... rest) {
    std::cout << first << '\n';
    print(rest...);                   // 递归剥掉第一个参数
}`,
      },
      {
        type: "h",
        text: "完美转发",
      },
      {
        type: "p",
        text: "转发引用写作 T&&，但它只在模板参数推导的精确形式下成立：const T&& 不是转发引用，类的成员函数里的 T&& 也不是。实参是左值时 T 推导为 U&，引用折叠后参数类型是 U&；实参是右值时 T 推导为 U，参数类型是 U&&。进入函数后，具名参数本身是左值，所以必须用 std::forward<T> 恢复它原本的值类别；直接用 std::move 会把左值实参也变成右值，悄悄掏空调用方的对象。",
      },
      {
        type: "code",
        title: "转发一层，值类别不变",
        code: String.raw`struct Probe {
    std::string tag;
    Probe(const Probe& other) : tag(other.tag) { ++copies; }
    Probe(Probe&& other) noexcept : tag(std::move(other.tag)) { ++moves; }
};

template <typename... Ts>
void relay(Ts&&... values) {
    consume(std::forward<Ts>(values)...);
}

Probe probe{"p"};
relay(probe);              // 左值：consume 收到左值，发生拷贝
relay(std::move(probe));   // 右值：consume 收到右值，发生移动`,
      },
      {
        type: "table",
        headers: ["方式", "展开机制", "空包", "典型用途"],
        rows: [
          ["递归", "每次剥掉一个参数", "需要单独的无参重载", "逐步处理、提前返回"],
          ["折叠", "一条表达式整体展开", "&& 为 true，|| 为 false，逗号为 void", "求和、判空、打印、逻辑与或"],
          ["apply + index_sequence", "把 tuple 按下标取出", "天然支持", "把 tuple 解包成函数实参"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "空包、顺序与重复求值",
        text: "一元折叠不是所有运算符都能接受空包：只有逻辑与、逻辑或与逗号有单位元，其他运算符遇到空包直接编译失败，需要写成带初值的二元折叠。另外，函数实参的求值顺序在 C++17 之后仍然未指定，不要在一个调用里依赖多个带副作用的实参的先后顺序；需要顺序时用逗号折叠或分步语句。",
      },
      {
        type: "p",
        text: "当参数已经存放在 tuple 里时，用 std::apply 配合 std::index_sequence 可以把它还原成实参列表，这是实现回调包装、批量构造的常用手段。无论用递归、折叠还是 apply，编译期成本都与参数组合数量成正比：同一个函数模板被十种类型组合调用，就会实例化十份代码。参数包适合参数数量小、类型组合可控的接口，不适合把运行期才确定长度的数据硬塞进来。",
      },
    ],
    exercise: {
      title: "用可变参数模板实现转发审计器",
      brief:
        "实现 Probe 的拷贝与移动计数，用 relay 接收任意数量参数：先用逗号折叠拼出批次标签，再通过 std::forward 转发给按值接收的 sink。输入命令序列，统计总参数、拷贝与移动次数。",
      requirements: [
        "Probe 保存 tag，并提供拷贝构造与移动构造，分别给静态计数器 copies 与 moves 加一",
        "join_tags 是可变参数函数模板，用逗号折叠把每个参数的 tag 用加号连接，空包返回空串",
        "relay 返回参数个数，先输出 batch=标签，再用 std::forward 把参数转发给 sink",
        "sink(Probe) 输出 sink:tag；另提供 sink() 处理空包",
        "读取 n 与 n 个命令 lv、rv、pv、none，分别对应左值、右值、临时量与空包",
      ],
      starter: String.raw`#include <cstddef>
#include <iostream>
#include <string>
#include <utility>

struct Probe {
    std::string tag;
    static inline int copies = 0;
    static inline int moves = 0;

    explicit Probe(std::string value) : tag(std::move(value)) {}
    Probe(const Probe& other) : tag(other.tag) { ++copies; }
    Probe(Probe&& other) noexcept : tag(std::move(other.tag)) { ++moves; }
};

void sink(Probe probe) {
    std::cout << "sink:" << probe.tag << '\n';
}

void sink() {}

template <typename... Ts>
std::string join_tags(const Ts&...) {
    // TODO: 用逗号折叠连接各参数的 tag，空包返回空串
    return {};
}

template <typename... Ts>
std::size_t relay(Ts&&... values) {
    (void)sizeof...(values);
    // TODO: 输出 batch=标签，把参数用 std::forward 转发给 sink，返回参数个数
    return 0;
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::size_t total = 0;
    for (std::size_t i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;
        Probe probe("p" + std::to_string(i));

        if (command == "lv") {
            total += relay(probe);
        } else if (command == "rv") {
            total += relay(std::move(probe));
        } else if (command == "pv") {
            total += relay(Probe("p" + std::to_string(i)));
        } else {
            total += relay();
        }
    }

    std::cout << "args=" << total << '\n';
    std::cout << "copies=" << Probe::copies << '\n';
    std::cout << "moves=" << Probe::moves << '\n';
    return 0;
}`,
      solution: String.raw`#include <cstddef>
#include <iostream>
#include <string>
#include <utility>

struct Probe {
    std::string tag;
    static inline int copies = 0;
    static inline int moves = 0;

    explicit Probe(std::string value) : tag(std::move(value)) {}
    Probe(const Probe& other) : tag(other.tag) { ++copies; }
    Probe(Probe&& other) noexcept : tag(std::move(other.tag)) { ++moves; }
};

void sink(Probe probe) {
    std::cout << "sink:" << probe.tag << '\n';
}

void sink() {}

template <typename... Ts>
std::string join_tags(const Ts&... values) {
    std::string out;
    auto append = [&out](const auto& value) {
        if (!out.empty()) out += '+';
        out += value.tag;
    };
    (append(values), ...);
    return out;
}

template <typename... Ts>
std::size_t relay(Ts&&... values) {
    std::cout << "batch=" << join_tags(values...) << '\n';
    sink(std::forward<Ts>(values)...);
    return sizeof...(Ts);
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::size_t total = 0;
    for (std::size_t i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;
        Probe probe("p" + std::to_string(i));

        if (command == "lv") {
            total += relay(probe);
        } else if (command == "rv") {
            total += relay(std::move(probe));
        } else if (command == "pv") {
            total += relay(Probe("p" + std::to_string(i)));
        } else {
            total += relay();
        }
    }

    std::cout << "args=" << total << '\n';
    std::cout << "copies=" << Probe::copies << '\n';
    std::cout << "moves=" << Probe::moves << '\n';
    return 0;
}`,
      hint: "join_tags 用一个 lambda 捕获输出串，再对整个包做逗号折叠；relay 里先拼接标签再转发，顺序不能反，因为移动之后 tag 就空了。空包调用 join_tags() 时折叠不执行，返回空串。",
      success: "你让参数包在三个位置各展开了一次，还保住了值类别。可变参数是 emplace、make_unique、std::apply 与格式化库的共同底座。",
      tests: [
        {
          name: "左值转发发生拷贝",
          stdin: "1\nlv\n",
          expected: "batch=p0\nsink:p0\nargs=1\ncopies=1\nmoves=0\n",
        },
        {
          name: "右值转发发生移动",
          stdin: "1\nrv\n",
          expected: "batch=p0\nsink:p0\nargs=1\ncopies=0\nmoves=1\n",
        },
        {
          name: "临时量直接绑定转发引用",
          stdin: "1\npv\n",
          expected: "batch=p0\nsink:p0\nargs=1\ncopies=0\nmoves=1\n",
        },
        {
          name: "综合：左值右值与临时量连续",
          stdin: "4\nlv\nrv\npv\nnone\n",
          expected:
            "batch=p0\nsink:p0\nbatch=p1\nsink:p1\nbatch=p2\nsink:p2\nbatch=\nargs=3\ncopies=1\nmoves=2\n",
        },
        {
          name: "综合：空包穿插与输出顺序",
          stdin: "5\nnone\nlv\nnone\nrv\npv\n",
          expected:
            "batch=\nbatch=p1\nsink:p1\nbatch=\nbatch=p3\nsink:p3\nbatch=p4\nsink:p4\nargs=3\ncopies=1\nmoves=2\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "展开在编译期，求值顺序是另一回事",
      },
      {
        type: "p",
        text: "参数包的展开顺序由所处语法决定，但表达式的求值顺序另有规则。逗号折叠严格从左到右，适合打印与有副作用的累积；加法则不保证左右操作数的求值顺序；函数调用中多个实参的求值顺序在 C++17 之后是 indeterminately sequenced，依然未指定谁先谁后。把 i++ 与 i++ 放进同一个调用，即使不构成未定义行为，结果也依赖编译器，测试环境一换就可能变。",
      },
      {
        type: "code",
        title: "需要顺序时，用逗号折叠",
        code: String.raw`template <typename... Ts>
void log_all(const Ts&... values) {
    ((std::cout << values << '\n'), ...);   // 严格从左到右
}

void sink(int, int);

void demo() {
    int i = 0;
    sink(i++, i++);   // 两个实参的求值顺序未指定
}`,
      },
    ],
    quiz: [
      {
        q: "在空参数包上，哪个折叠表达式合法且结果为 true？",
        options: [
          "(values && ...)",
          "(values + ...)",
          "(values || ...)",
          "(values, ...)",
        ],
        answer: 0,
        explanation:
          "逻辑与的空包单位元是 true，逻辑或是 false，逗号折叠得到 void。加法没有单位元，空包的一元加法折叠无法编译，必须写成带初值的二元折叠。",
      },
      {
        q: "relay(Ts&&... values) 内部为什么用 std::forward<Ts>(values)... 而不是 std::move(values)...？",
        options: [
          "forward 会在运行期检查类型是否匹配",
          "values 是具名变量，直接 move 会把左值实参也变成右值，破坏调用方的对象",
          "std::move 不能用于参数包",
          "forward 会自动给函数加上 noexcept",
        ],
        answer: 1,
        explanation:
          "具名右值引用在表达式里是左值，std::move 无条件转换成右值，会把原本以左值传入的对象也搬走。std::forward<Ts> 按推导出的原始类型有条件转换：左值仍是左值，右值才是右值。",
      },
    ],
    interview: [
      {
        q: "解释 sizeof...(Ts) 与 sizeof(Ts)... 的区别，并说明什么时候需要后者。",
        a: "sizeof...(Ts) 直接给出参数包的长度，是一个常量；sizeof(Ts)... 对包里的每个类型分别求 sizeof，再展开成同样长度的一组常量。前者用于计数、数组长度与 static_assert；后者用于需要每个参数各自大小的场景，例如构造每个实参的字节数数组、计算总对齐或生成索引。注意空包时前者是 0，后者展开为空，不能放进要求至少一个元素的上下文。",
      },
      {
        q: "完美转发在哪些情况下会失效？",
        a: "花括号初始化列表是非推导上下文，T&& 推不出元素类型；const T&& 与成员函数里的 T&& 不是转发引用，只是普通右值引用；把同一个参数转发两次，第一次可能已经把它移空；转发到 C 风格可变参数或类型擦除接口时，静态类型信息仍然会丢失；把参数继续交给按值接收的接口时，数组与函数实参会退化。还要注意转发引用会保留实参的 const 与 volatile 限定，接口是否接受 const 实参要提前想清楚。",
      },
    ],
  },
  {
    id: "sfinae",
    trackId: "modern",
    module: "资源与泛型",
    chapter: "M17 / SFINAE",
    title: "SFINAE：让不合适的重载安静消失",
    subtitle: "替换失败不是错误，但只发生在立即上下文里。",
    difficulty: 3,
    minutes: 27,
    tags: ["SFINAE", "enable_if", "void_t", "类型检测", "重载"],
    objectives: [
      "说清替换失败与硬错误的边界，判断一段代码是否落在立即上下文",
      "用 enable_if 与 void_t 检测类型能力，并写出互斥的重载集合",
      "比较 SFINAE、标签分派与 concepts，在旧代码里选对工具",
    ],
    concepts: [
      {
        type: "p",
        text: "SFINAE 是 Substitution Failure Is Not An Error 的缩写：在模板实参替换阶段，如果某个候选的签名里出现了非法类型或表达式，这个候选被静默移出重载集合，而不是让整个编译失败。它让库作者可以写一组只在特定类型上可用的重载，调用方看不到任何开关。关键限制是失败必须发生在立即上下文里。",
      },
      {
        type: "code",
        title: "一次安静的替换失败",
        code: String.raw`template <typename T>
typename T::value_type first(const T& container) {
    return *container.begin();
}

first(std::vector<int>{1, 2, 3});   // 替换成功
first(42);                          // 替换失败，这个候选被移出集合`,
      },
      {
        type: "h",
        text: "立即上下文画在哪",
      },
      {
        type: "p",
        text: "模板参数声明、函数类型、返回类型、尾置返回类型里的 decltype 等属于立即上下文；函数体、类体、成员函数的默认实参、构造函数初始化列表里的错误则不是。写在返回类型上的非法表达式只会淘汰一个候选；写进函数体的同一个表达式会在实例化时变成硬错误，把整次编译打断。这就是为什么 enable_if 必须出现在签名里，而不能写在花括号里面。",
      },
      {
        type: "h",
        text: "enable_if 的用法",
      },
      {
        type: "p",
        text: "std::enable_if<B, T> 只在 B 为 true 时拥有成员 type，否则这个特化没有任何成员。把它放在返回类型、额外模板参数或类模板特化里，条件不满足时替换失败，候选被移除。放在返回类型最直观，但会污染签名；放在模板参数里更常见，注意两个只差默认模板实参的重载会被视为重复声明，需要让签名真正不同。",
      },
      {
        type: "code",
        title: "两个互斥的 enable_if 重载",
        code: String.raw`template <typename T,
          std::enable_if_t<std::is_integral_v<T>, int> = 0>
T doubled(T value) {
    return value * 2;
}

template <typename T,
          std::enable_if_t<std::is_floating_point_v<T>, int> = 0>
T doubled(T value) {
    return value * 2;
}`,
      },
      {
        type: "p",
        text: "std::void_t<...> 把任意一组良构类型映射成 void。配合类模板偏特化，就能检测某个表达式是否存在：主模板继承 false_type，偏特化把检测表达式放进 void_t 的实参，只有表达式良构时偏特化才匹配，从而继承 true_type。这套写法被称为检测惯用法，可以检测成员类型、成员函数、运算符与嵌套类型；但它只回答表达式是否良构，不回答语义是否正确，一个类型可以有 size 成员却返回无关的值。C++20 之后同样的检测可以写成 concept，错误信息更清楚。",
      },
      {
        type: "code",
        title: "检测 size 成员是否存在",
        code: String.raw`template <typename T, typename = void>
struct has_size : std::false_type {};

template <typename T>
struct has_size<T, std::void_t<decltype(std::declval<const T&>().size())>>
    : std::true_type {};

static_assert(has_size<std::string>::value);
static_assert(!has_size<int>::value);`,
      },
      {
        type: "h",
        text: "标签分派",
      },
      {
        type: "p",
        text: "标签分派不依赖替换失败，而是把编译期布尔值做成 true_type 与 false_type 两个参数，再重载实现函数。调用点传入 has_size<T>{}，重载决议自然选中对应版本。它比 enable_if 更容易读，也不会产生签名冲突；缺点是需要多一层转发函数，而且只能二选一，复杂条件仍要组合 trait。",
      },
      {
        type: "code",
        title: "用标签选择实现",
        code: String.raw`template <typename T>
void store_impl(const T& value, std::true_type) {
    save(value.data(), value.size());
}

template <typename T>
void store_impl(const T& value, std::false_type) {
    save_one(value);
}

template <typename T>
void store(const T& value) {
    store_impl(value, has_size<T>{});
}`,
      },
      {
        type: "table",
        headers: ["维度", "SFINAE", "concepts", "if constexpr"],
        rows: [
          ["作用对象", "重载集合", "重载集合与偏序", "函数体内部署"],
          ["失败方式", "候选被移除", "约束不满足，候选被移除", "丢弃分支，不参与重载"],
          ["错误信息", "较长，常指向替换过程", "直接指出约束", "编译到分支内部才报错"],
          ["标准版本", "SFINAE 自 C++98，enable_if 自 C++11", "C++20 起", "C++17 起"],
          ["典型用途", "旧库兼容、精细检测", "新接口的契约表达", "同一实现里的类型分支"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "SFINAE 的四个常见坑",
        text: "第一，把条件写进函数体，替换失败变成硬错误；第二，两个重载只差默认模板实参，直接重复声明；第三，条件不互斥导致调用歧义；第四，检测表达式写在非立即上下文里，错误在实例化深处才出现。能升级到 C++20 时，优先用 concept 表达同样的契约。",
      },
    ],
    exercise: {
      title: "用 SFINAE 检测类型能力并选择格式化路径",
      brief:
        "为 Point、Label、Samples、Plain 建立能力检测，用 enable_if 重载选择格式化方式：可流输出优先，其次 text 成员，再次 size 成员，最后兜底。按输入标签输出每个类型的能力与格式化结果。",
      requirements: [
        "用 void_t 实现 is_streamable、has_size、has_text 三个检测 trait，主模板继承 false_type",
        "为 Point 提供 operator<<，输出格式为 (x,y)",
        "用 enable_if 写四个 format 重载，依次覆盖可流输出、有 text 成员、有 size 成员与兜底 unknown",
        "每行输出标签、format=结果、stream、size、text 五项能力标记",
        "输入 n 与 n 个标签，标签取 point、label、samples、int，其余按 plain 处理",
        "最后输出 types、streamable 与 sized 三个汇总计数",
      ],
      starter: String.raw`#include <cstddef>
#include <iostream>
#include <sstream>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>

struct Point { int x; int y; };
struct Label {
    std::string text;
    std::size_t size() const { return text.size(); }
};
struct Samples {
    std::vector<int> values;
    std::size_t size() const { return values.size(); }
};
struct Plain {};

std::ostream& operator<<(std::ostream& os, const Point& point) {
    return os << '(' << point.x << ',' << point.y << ')';
}

template <typename T, typename = void>
struct is_streamable : std::false_type {};
// TODO: 用 void_t 偏特化检测流输出

template <typename T, typename = void>
struct has_size : std::false_type {};
// TODO: 用 void_t 偏特化检测 size 成员

template <typename T, typename = void>
struct has_text : std::false_type {};
// TODO: 用 void_t 偏特化检测 text 成员

template <typename T>
std::string format(const T&) {
    // TODO: 用 enable_if 拆成可流输出、text、size 与兜底四个重载
    return "unknown";
}

template <typename T>
void emit(const std::string& name, const T& value, int& streamable, int& sized) {
    std::cout << name << " format=" << format(value)
              << " stream=" << static_cast<int>(is_streamable<T>::value)
              << " size=" << static_cast<int>(has_size<T>::value)
              << " text=" << static_cast<int>(has_text<T>::value) << '\n';
    streamable += is_streamable<T>::value ? 1 : 0;
    sized += has_size<T>::value ? 1 : 0;
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    int streamable = 0;
    int sized = 0;
    for (std::size_t i = 0; i < n; ++i) {
        std::string tag;
        std::cin >> tag;
        if (tag == "point") {
            emit(tag, Point{3, 4}, streamable, sized);
        } else if (tag == "label") {
            emit(tag, Label{"native"}, streamable, sized);
        } else if (tag == "samples") {
            emit(tag, Samples{{1, 2, 3}}, streamable, sized);
        } else if (tag == "int") {
            emit(tag, 42, streamable, sized);
        } else {
            emit(tag, Plain{}, streamable, sized);
        }
    }

    std::cout << "types=" << n << " streamable=" << streamable
              << " sized=" << sized << '\n';
    return 0;
}`,
      solution: String.raw`#include <cstddef>
#include <iostream>
#include <sstream>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>

struct Point { int x; int y; };
struct Label {
    std::string text;
    std::size_t size() const { return text.size(); }
};
struct Samples {
    std::vector<int> values;
    std::size_t size() const { return values.size(); }
};
struct Plain {};

std::ostream& operator<<(std::ostream& os, const Point& point) {
    return os << '(' << point.x << ',' << point.y << ')';
}

template <typename T, typename = void>
struct is_streamable : std::false_type {};

template <typename T>
struct is_streamable<
    T,
    std::void_t<decltype(std::declval<std::ostream&>() << std::declval<const T&>())>>
    : std::true_type {};

template <typename T, typename = void>
struct has_size : std::false_type {};

template <typename T>
struct has_size<T, std::void_t<decltype(std::declval<const T&>().size())>>
    : std::true_type {};

template <typename T, typename = void>
struct has_text : std::false_type {};

template <typename T>
struct has_text<T, std::void_t<decltype(std::declval<const T&>().text)>>
    : std::true_type {};

template <typename T, std::enable_if_t<is_streamable<T>::value, int> = 0>
std::string format(const T& value) {
    std::ostringstream out;
    out << value;
    return out.str();
}

template <typename T,
          std::enable_if_t<!is_streamable<T>::value && has_text<T>::value, int> = 0>
std::string format(const T& value) {
    return "text:" + value.text;
}

template <typename T,
          std::enable_if_t<!is_streamable<T>::value && !has_text<T>::value &&
                               has_size<T>::value,
                           int> = 0>
std::string format(const T& value) {
    return "size:" + std::to_string(value.size());
}

template <typename T,
          std::enable_if_t<!is_streamable<T>::value && !has_text<T>::value &&
                               !has_size<T>::value,
                           int> = 0>
std::string format(const T&) {
    return "unknown";
}

template <typename T>
void emit(const std::string& name, const T& value, int& streamable, int& sized) {
    std::cout << name << " format=" << format(value)
              << " stream=" << static_cast<int>(is_streamable<T>::value)
              << " size=" << static_cast<int>(has_size<T>::value)
              << " text=" << static_cast<int>(has_text<T>::value) << '\n';
    streamable += is_streamable<T>::value ? 1 : 0;
    sized += has_size<T>::value ? 1 : 0;
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    int streamable = 0;
    int sized = 0;
    for (std::size_t i = 0; i < n; ++i) {
        std::string tag;
        std::cin >> tag;
        if (tag == "point") {
            emit(tag, Point{3, 4}, streamable, sized);
        } else if (tag == "label") {
            emit(tag, Label{"native"}, streamable, sized);
        } else if (tag == "samples") {
            emit(tag, Samples{{1, 2, 3}}, streamable, sized);
        } else if (tag == "int") {
            emit(tag, 42, streamable, sized);
        } else {
            emit(tag, Plain{}, streamable, sized);
        }
    }

    std::cout << "types=" << n << " streamable=" << streamable
              << " sized=" << sized << '\n';
    return 0;
}`,
      hint: "三个 trait 都靠偏特化把检测表达式放进 void_t 的第二个实参：表达式良构时偏特化匹配。format 的四个版本用 enable_if 把条件写成互斥的合取，避免同时可行导致歧义。",
      success: "你让不合适的重载安静消失，而不是让编译在深处失败。把这套检测换成 concept，就是 C++20 的同一件事。",
      tests: [
        {
          name: "三种能力各命中一次",
          stdin: "3\npoint\nlabel\nsamples\n",
          expected:
            "point format=(3,4) stream=1 size=0 text=0\nlabel format=text:native stream=0 size=1 text=1\nsamples format=size:3 stream=0 size=1 text=0\ntypes=3 streamable=1 sized=2\n",
        },
        {
          name: "兜底与不可流输出",
          stdin: "2\nplain\nsamples\n",
          expected:
            "plain format=unknown stream=0 size=0 text=0\nsamples format=size:3 stream=0 size=1 text=0\ntypes=2 streamable=0 sized=1\n",
        },
        {
          name: "空输入只输出汇总",
          stdin: "0\n",
          expected: "types=0 streamable=0 sized=0\n",
        },
        {
          name: "综合：四种类型混合",
          stdin: "4\nint\npoint\nlabel\nsamples\n",
          expected:
            "int format=42 stream=1 size=0 text=0\npoint format=(3,4) stream=1 size=0 text=0\nlabel format=text:native stream=0 size=1 text=1\nsamples format=size:3 stream=0 size=1 text=0\ntypes=4 streamable=2 sized=2\n",
        },
        {
          name: "综合：重复、回退与顺序",
          stdin: "5\nlabel\nplain\nsamples\npoint\nlabel\n",
          expected:
            "label format=text:native stream=0 size=1 text=1\nplain format=unknown stream=0 size=0 text=0\nsamples format=size:3 stream=0 size=1 text=0\npoint format=(3,4) stream=1 size=0 text=0\nlabel format=text:native stream=0 size=1 text=1\ntypes=5 streamable=1 sized=3\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "硬错误从哪里泄漏",
      },
      {
        type: "p",
        text: "很多人以为只要写了模板，任何错误都会被 SFINAE 吸收，实际只有签名中的替换失败才会。返回类型里的 typename T::value_type 是立即上下文，失败只淘汰候选；同一个表达式写进函数体，或者在函数体里调用不存在的成员，就是硬错误。函数的默认实参也常被误认为属于签名：它在调用点求值，出错会直接终止编译，不会回退到别的重载。",
      },
      {
        type: "code",
        title: "把检测放进签名，而不是函数体",
        code: String.raw`template <typename T>
auto size_of(const T& value) -> decltype(value.size()) {
    return value.size();          // 签名中的替换失败，候选被移除
}

template <typename T>
std::size_t size_of(const T&) {
    return 0;                     // 兜底版本
}

template <typename T>
std::size_t broken(const T& value) {
    return value.size();          // 硬错误：错误不在立即上下文
}`,
      },
    ],
    quiz: [
      {
        q: "把 enable_if 写在函数体里，为什么无法实现重载选择？",
        options: [
          "函数体不参与重载解析，条件不满足时函数体里的错误仍然会终止编译",
          "函数体里的 enable_if 会被编译器优化掉",
          "enable_if 只能用于类模板，不能用于函数模板",
          "函数体里的替换失败也会移除候选，但优先级最低",
        ],
        answer: 0,
        explanation:
          "重载决议只看签名，函数体要到实例化时才检查。函数体里的非法表达式不是替换失败，而是硬错误；只有把条件放进返回类型或模板参数，失败才发生在立即上下文，候选才会被移除。",
      },
      {
        q: "void_t 检测惯用法依赖哪条规则？",
        options: [
          "void_t 会在运行期擦除类型信息",
          "模板替换失败不是错误，且偏特化只在第二个实参恰好为 void 时匹配",
          "void_t 会把所有类型转换成 void 指针",
          "偏特化总是优先于主模板，不需要任何条件",
        ],
        answer: 1,
        explanation:
          "void_t<...> 把良构的类型列表映射为 void。检测表达式非法时，偏特化的替换失败，只剩继承 false_type 的主模板；表达式合法时，偏特化匹配 void，继承 true_type。整个过程都发生在编译期。",
      },
    ],
    interview: [
      {
        q: "维护 C++11/14 代码时，如何实现类型能力检测与重载分流？",
        a: "检测层用 void_t 加偏特化写 trait，覆盖成员类型、成员函数、运算符与嵌套类型；分流层优先用标签分派，因为它可读且不会产生签名冲突，条件复杂时再用 enable_if。所有条件都要互斥，否则调用点会歧义。对外接口用 static_assert 给出可读的失败原因，并补正反例测试。升级编译标准后，把这些 trait 逐步替换成 concept，保留旧 trait 作为兼容层。",
      },
      {
        q: "SFINAE 与 concepts 在重载解析上的关键差异是什么？",
        a: "concepts 是签名的一部分，参与偏序：约束更强的候选自动胜出，不需要手动把条件写成互斥。SFINAE 只是把候选移除，剩下多个可行版本时仍然按普通重载规则比较，容易出现歧义。concepts 的错误信息直接指出哪个约束不满足；SFINAE 的报错往往展开多层模板。两者都只在编译期生效，也都不能检查函数体内部，所以语义约束仍需 static_assert 与测试兜底。",
      },
    ],
  },
];
