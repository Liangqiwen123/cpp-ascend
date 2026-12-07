// Native Atlas · Core Native Lab（C 部分：属性、decltype 与泛型 lambda）
// 与 core.js 共用同一套 schema：concepts / deepDive 只使用
// p / h / code / callout / table / list / pipeline 七种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，仅依赖标准库。

export const CORE_LAB_PLUS2_C_LESSONS = [
  {
    id: "attributes",
    trackId: "core",
    order: 9,
    chapter: "C09 / 声明与属性",
    title: "属性：把接口契约写进声明",
    subtitle: "属性不改变运行逻辑，却能让误用更早暴露。",
    difficulty: 2,
    minutes: 22,
    tags: ["attributes", "nodiscard", "fallthrough", "deprecated", "likely"],
    objectives: [
      "说清标准属性的位置规则与编译期诊断边界",
      "用 [[nodiscard]]、[[fallthrough]]、[[likely]] 表达接口与分支意图",
      "在 [[maybe_unused]]、[[deprecated]]、[[no_unique_address]] 之间做出正确取舍",
    ],
    concepts: [
      {
        type: "p",
        text: "属性（attribute）是写在声明或语句上的标准化注解，语法是一对双方括号加属性名，例如 [[nodiscard]]。它不改变程序的运行逻辑，而是把「这个返回值不能丢」「这个分支更常走」「这个 case 是故意向下穿透」之类的意图交给编译器和读代码的人。C++11 引入统一的属性语法，C++14、C++17、C++20 陆续补充了一批标准属性。属性的位置有讲究：作用于声明时写在声明说明符中，作用于语句时写在语句之前，写错位置轻则被忽略，重则直接编译失败。",
      },
      {
        type: "h",
        text: "标准属性速查",
      },
      {
        type: "table",
        headers: ["属性", "标准", "作用", "典型场景"],
        rows: [
          ["[[nodiscard]]", "C++17", "返回值被丢弃时产生警告", "查询接口、可能失败的解析函数"],
          ["[[maybe_unused]]", "C++17", "抑制未使用警告", "仅调试使用的参数、宏生成的变量"],
          ["[[fallthrough]]", "C++17", "声明 switch 故意穿透", "多个 case 共享同一段逻辑"],
          ["[[deprecated]]", "C++14", "使用处产生弃用警告", "分阶段迁移旧接口"],
          ["[[likely]] / [[unlikely]]", "C++20", "给分支概率提示", "有 profile 数据的热点分支"],
          ["[[no_unique_address]]", "C++20", "允许空成员与其它成员重叠", "分配器、比较器、策略标签"],
        ],
      },
      {
        type: "h",
        text: "[[nodiscard]] 把返回值变成契约",
      },
      {
        type: "p",
        text: "[[nodiscard]] 可以标在函数、类或枚举上。标在函数上时，调用方丢弃返回值会触发编译期诊断，Clang 与 GCC 通常归入 -Wunused-result；C++20 还允许附带一段原因字符串，让警告直接说明为什么不能丢。它不是运行期检查，也不能阻止调用方用 static_cast<void> 显式丢弃，但在持续集成里配合 -Werror，就能把「忘了检查错误」从沉默的缺陷变成一次构建失败。这正是属性的价值：把口头约定搬进工具链。",
      },
      {
        type: "code",
        title: "带原因的 nodiscard",
        code: `#include <optional>
#include <string_view>

[[nodiscard("解析失败必须由调用方处理")]]
std::optional<int> parse_score(std::string_view text);

void report(int score);

void consume(std::string_view text) {
    const auto score = parse_score(text);
    if (!score) {
        return;
    }
    report(*score);
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用 (void) 批量消音",
        text: "如果一处返回值真的可以忽略，写 (void)parse_score(text) 并附一句注释，说明为什么安全。更常见的情况是接口设计有问题：把查询与命令混在一起，调用方自然不关心返回值。先考虑拆接口，再考虑消警告。",
      },
      {
        type: "h",
        text: "分支意图：fallthrough 与 likely",
      },
      {
        type: "p",
        text: "switch 的隐式穿透是常见的 bug 来源。C++17 的 [[fallthrough]] 明确表示「这里故意不写 break」，编译器不再报 -Wimplicit-fallthrough；它必须紧邻下一个 case 标签，写成一条独立的空语句，放错位置本身就会被诊断。[[likely]] 与 [[unlikely]] 是 C++20 的分支概率提示，只能标在语句或 switch 标签上，给优化器传递布局信息。它们不影响语义，也不是分支预测的保证；没有 profile 数据就随手标注，可能让代码变大、指令缓存变差。",
      },
      {
        type: "code",
        title: "分档与热分支",
        code: `switch (score / 10) {
    case 10:
        [[fallthrough]];
    case 9:
        return 'A';
    case 8:
        return 'B';
    default:
        return 'F';
}

if (score >= 60) [[likely]] {
    ++passed;
} else [[unlikely]] {
    ++failed;
}`,
      },
      {
        type: "h",
        text: "生命周期、弃用与布局",
      },
      {
        type: "p",
        text: "[[maybe_unused]] 用于那些确实不读、但必须存在的名字：只在调试构建里读取的参数、由宏展开生成的变量、结构化绑定中的占位符。[[deprecated]] 让旧接口在调用处报警，但仍然可以编译，适合分阶段迁移；它不能替代删除，只是给迁移留出窗口。[[no_unique_address]] 允许空成员与其它成员共享地址，标准库常用它压缩分配器、比较器这类空对象；但它会改变对象布局，跨 ABI 边界、做内存序列化或依赖固定偏移时都必须单独评估。",
      },
      {
        type: "code",
        title: "三种容易被忽视的属性",
        code: `struct Empty {};

struct Record {
    [[no_unique_address]] Empty tag;
    int value;
};

[[deprecated("改用 parse_score")]]
int score_from(const char* text);

void use([[maybe_unused]] int debug_level) {
    // debug_level 只在开启日志的构建里读取
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "属性不能替代类型设计",
        text: "能用 std::optional、强类型包装或 RAII 表达的约束，优先用类型表达；属性只是给编译器和人看的补充信号。公共头文件里的属性还要考虑可移植性：不同编译器的诊断开关并不一致，未知属性通常被忽略，但扩展语法不一定。",
      },
    ],
    deepDive: [
      { type: "h", text: "属性、编译器扩展与可移植性" },
      {
        type: "p",
        text: "标准只要求实现忽略不认识的属性，允许顺带警告，因此带命名空间的 [[vendor::attr]] 可以被其它编译器安全跳过；而 __attribute__ 与 __declspec 属于编译器扩展，语法与支持范围都不跨平台。把属性封进宏时，要放在声明说明符允许的位置，并给不支持的编译器留空实现。还要注意某些属性对位置有硬性要求：[[fallthrough]] 必须紧邻下一个 case 标签，否则程序直接 ill-formed，而不是被忽略。",
      },
      {
        type: "code",
        title: "用宏封装可移植性",
        code: `#if defined(__clang__) || defined(__GNUC__)
#define ATLAS_NODISCARD [[nodiscard]]
#else
#define ATLAS_NODISCARD
#endif

ATLAS_NODISCARD bool ready();`,
      },
      {
        type: "table",
        headers: ["诊断开关", "捕获的问题", "备注"],
        rows: [
          ["-Wunused-result", "丢弃 nodiscard 返回值", "Clang 与 GCC 均支持"],
          ["-Wimplicit-fallthrough", "未标注的 switch 穿透", "与 [[fallthrough]] 配合"],
          ["-Wdeprecated-declarations", "使用 deprecated 接口", "通常默认开启"],
          ["-Wunknown-attributes", "不认识的属性", "Clang 名称，GCC 类似 -Wattributes"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "属性也会影响二进制接口",
        text: "[[no_unique_address]] 改变的是对象布局，不是仅存在于源码里的提示。给导出类加这个属性，可能让使用方按旧布局读写成员，直接造成内存错位。ABI 稳定性优先的项目，应把这类属性限制在内部实现，并在头文件评审时单独标注。",
      },
    ],
    exercise: {
      title: "带属性契约的成绩单",
      brief:
        "按 token 解析成绩，合法值输出等级，非法值原样报告，最后给出汇总。练习 [[nodiscard]] 的调用检查、[[fallthrough]] 的分档合并以及 [[likely]] 的热分支标注。",
      requirements: [
        "读取 n，随后读取 n 个以空白分隔的 token，逐个尝试解析为 0 到 100 的整数",
        "合法值输出一行：分数、一个空格、等级字母，例如 95 A",
        "非法 token 输出 invalid <token>，不能中断后续 token 的处理",
        "等级规则：90 及以上 A，80 到 89 B，70 到 79 C，60 到 69 D，其余 F",
        "处理完全部 token 后输出 valid <个数> sum <总和>",
        "解析函数必须标注 [[nodiscard]]，switch 中 100 分段必须用 [[fallthrough]] 合并到 90 分段",
      ],
      starter: `#include <charconv>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>

[[nodiscard]] std::optional<int> parse_score(std::string_view text) {
    // TODO: 用 std::from_chars 完整解析，并检查 0..100 范围
    return std::nullopt;
}

[[nodiscard]] char band_of(int score) {
    switch (score / 10) {
        // TODO: 用 [[fallthrough]] 合并 100 与 90 分段
        default:
            return 'F';
    }
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    int valid = 0;
    long long sum = 0;
    for (int i = 0; i < n; ++i) {
        std::string token;
        std::cin >> token;
        // TODO: 解析 token，输出分数与等级或 invalid 行
    }
    std::cout << "valid " << valid << " sum " << sum << '\\n';
    return 0;
}`,
      solution: `#include <charconv>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>
#include <system_error>

[[nodiscard]] std::optional<int> parse_score(std::string_view text) {
    if (text.empty()) return std::nullopt;
    int value = 0;
    const char* first = text.data();
    const char* last = text.data() + text.size();
    const auto result = std::from_chars(first, last, value);
    if (result.ec != std::errc{} || result.ptr != last) return std::nullopt;
    if (value < 0 || value > 100) return std::nullopt;
    return value;
}

[[nodiscard]] char band_of(int score) {
    switch (score / 10) {
        case 10:
            [[fallthrough]];
        case 9:
            return 'A';
        case 8:
            return 'B';
        case 7:
            return 'C';
        case 6:
            return 'D';
        default:
            return 'F';
    }
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    int valid = 0;
    long long sum = 0;
    for (int i = 0; i < n; ++i) {
        std::string token;
        std::cin >> token;
        const auto score = parse_score(token);
        if (score) [[likely]] {
            ++valid;
            sum += *score;
            std::cout << *score << ' ' << band_of(*score) << '\\n';
        } else {
            std::cout << "invalid " << token << '\\n';
        }
    }
    std::cout << "valid " << valid << " sum " << sum << '\\n';
    return 0;
}`,
      hint: "std::from_chars 不会跳过空白，也不接受前导加号；用 result.ec 与 result.ptr 同时判断是否完整解析，再检查 0 到 100 的范围。等级用 score / 10 分组，注意 100 / 10 等于 10，要靠 [[fallthrough]] 落到 9 的分支。",
      success:
        "属性让返回值丢弃和分支穿透从沉默变成可诊断的契约。把 -Werror 打开，这些契约才会真正生效。",
      tests: [
        {
          name: "有效成绩与等级",
          stdin: "5\n95 83 71 60 42\n",
          expected: "95 A\n83 B\n71 C\n60 D\n42 F\nvalid 5 sum 351\n",
        },
        {
          name: "分档边界",
          stdin: "6\n100 90 89 60 59 0\n",
          expected: "100 A\n90 A\n89 B\n60 D\n59 F\n0 F\nvalid 6 sum 398\n",
        },
        {
          name: "非法输入不被吞掉",
          stdin: "7\n101 -1 abc 50 49.5 +70 070\n",
          expected:
            "invalid 101\ninvalid -1\ninvalid abc\n50 F\ninvalid 49.5\ninvalid +70\n70 C\nvalid 2 sum 120\n",
        },
        {
          name: "综合：边界、前导零与非法值混合",
          stdin: "8\n0 9 10 99 100 101 59.9 060\n",
          expected:
            "0 F\n9 F\n10 F\n99 A\n100 A\ninvalid 101\ninvalid 59.9\n60 D\nvalid 6 sum 278\n",
        },
        {
          name: "综合：重复前缀零与全部合法分档",
          stdin: "10\n007 70 69 60 59 100 000 999 8a 88\n",
          expected:
            "7 F\n70 C\n69 D\n60 D\n59 F\n100 A\n0 F\ninvalid 999\ninvalid 8a\n88 B\nvalid 8 sum 453\n",
        },
      ],
    },
    quiz: [
      {
        q: "[[nodiscard]] 的实际保证是什么？",
        options: [
          "丢弃返回值时在运行期抛异常",
          "丢弃返回值时触发编译期诊断，但可被显式丢弃绕过",
          "自动把返回值转换成 void",
          "只对类类型生效",
        ],
        answer: 1,
        explanation:
          "它是编译期诊断，不是运行期检查。调用方仍可用 static_cast<void> 或接收后不检查来绕过；真正的保证来自返回类型、接口设计与测试。",
      },
      {
        q: "[[fallthrough]] 应该写在哪里？",
        options: [
          "case 标签之后的任意位置",
          "紧邻下一个 case 标签之前，作为一条独立的空语句",
          "函数返回语句之后",
          "switch 关键字之前",
        ],
        answer: 1,
        explanation:
          "它声明的是从当前 case 落入下一个 case 的意图，必须紧邻目标 case 标签；位置不对是 ill-formed，而不是被忽略。",
      },
    ],
    interview: [
      {
        q: "[[nodiscard]] 能保证错误一定被处理吗？",
        a: "不能。它只是编译期诊断，调用方仍可用 (void) 或接收后不检查来绕过；通过函数指针调用、模板未实例化等场景也有边界。真正的保证来自返回类型（optional、expected、强类型错误码）与测试覆盖。属性做的是把默认路径变正确，让忘记检查从沉默变成一次构建失败。",
      },
      {
        q: "[[likely]] 和 [[unlikely]] 应该如何落地？",
        a: "先有 profile 数据，再标在真正热的分支。它们不改变语义，只影响代码布局与内联决策；标错可能增大代码体积、挤占指令缓存，反而更慢。多数业务代码不需要它们，早返回、消除分支或把冷路径拆成独立函数通常更有效。",
      },
    ],
  },
  {
    id: "decltype",
    trackId: "core",
    order: 10,
    chapter: "C10 / 类型推导",
    title: "decltype：精确复刻表达式的类型",
    subtitle: "auto 追求好用，decltype 追求一字不差。",
    difficulty: 2,
    minutes: 24,
    tags: ["decltype", "decltype-auto", "value-category", "declval", "traits"],
    objectives: [
      "解释 decltype(x) 与 decltype((x)) 为什么得到不同结果",
      "用 decltype(auto) 写出保持引用语义的访问器与转发函数",
      "在未求值语境中用 std::declval 推导接口类型",
    ],
    concepts: [
      {
        type: "p",
        text: "decltype 是 C++11 提供的类型查询工具：给它一个表达式，它在编译期回答「这个表达式是什么类型」。它与 auto 的目标不同。auto 使用模板实参推导规则，倾向于剥掉引用和顶层 const，让变量拿到一个可复制的值；decltype 则严格复刻表达式的类型，包括引用与 const。写库代码、转发函数、访问器时，这点差别决定了你拿到的是副本还是原对象。",
      },
      {
        type: "h",
        text: "两条规则：名字与表达式",
      },
      {
        type: "table",
        headers: ["写法", "结果", "原因", "备注"],
        rows: [
          ["decltype(x)", "int", "未加括号的 id-expression 取声明类型", "x 本身是左值也不加引用"],
          ["decltype((x))", "int&", "括号表达式是左值", "多一层括号改变结果"],
          ["decltype(f())", "函数返回类型", "按返回值的值类别推导", "不会真正调用 f"],
          ["decltype(std::move(x))", "T&&", "std::move 返回 xvalue", "常与转发配合"],
          ["decltype(1 + 2)", "int", "算术结果是 prvalue", "纯右值不带引用"],
        ],
      },
      {
        type: "p",
        text: "规则可以概括为：如果实参是未加括号的名字或类成员访问，取它的声明类型；否则按表达式的值类别决定。左值得到 T&，将亡值得到 T&&，纯右值得到 T。左值有身份、能取地址；将亡值有身份但资源可被移动；纯右值是临时值。decltype 的操作数不会被求值，编译器只做类型分析，因此可以把函数调用、成员访问放进 decltype 而不产生副作用。",
      },
      {
        type: "code",
        title: "括号改变了什么",
        code: `#include <type_traits>

int x = 0;
const int cx = 1;
int& rx = x;

static_assert(std::is_same_v<decltype(x), int>);
static_assert(std::is_same_v<decltype((x)), int&>);
static_assert(std::is_same_v<decltype(cx), const int>);
static_assert(std::is_same_v<decltype(rx), int&>);`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "别随手给变量加括号",
        text: "decltype((x)) 得到的是引用类型。如果把它用作局部变量 decltype(auto) ref = (x);，ref 会绑定到 x；一旦 x 是局部变量而 ref 被返回，悬垂引用就出现了。只有在明确需要左值引用语义时才加这对括号。",
      },
      {
        type: "h",
        text: "decltype(auto)：保留引用语义",
      },
      {
        type: "p",
        text: "C++14 引入 decltype(auto)，它用 decltype 的规则推导变量或返回类型。auto 返回类型会把 container[index] 的引用剥成值拷贝，decltype(auto) 则保留 long long&。这对泛型访问器、operator[] 包装、完美转发非常关键。还要注意 return 表达式是否带括号：return x; 按声明类型推导，可能得到值；return (x); 按表达式推导，得到左值引用，函数返回引用时更容易埋下悬垂。",
      },
      {
        type: "code",
        title: "返回元素引用的访问器",
        code: `#include <cstddef>
#include <vector>

template <typename Container>
decltype(auto) at(Container& container, std::size_t index) {
    return container[index];
}

void demo(std::vector<long long>& values) {
    decltype(auto) slot = at(values, 2);
    slot = 99;
}`,
      },
      {
        type: "h",
        text: "未求值语境与 std::declval",
      },
      {
        type: "p",
        text: "decltype 的操作数处于未求值语境，std::declval<T>() 正是利用这一点：它只有声明没有定义，返回 T&&，只能在 decltype、sizeof 等不求值的位置使用。这样即使 T 没有默认构造函数，也能在类型层面检查它是否拥有某个成员或运算符。标准库的 detection idiom 与 requires 表达式都建立在这个能力之上。",
      },
      {
        type: "code",
        title: "检测 size 成员是否存在",
        code: `#include <type_traits>
#include <utility>
#include <vector>

template <typename T, typename = void>
struct has_size : std::false_type {};

template <typename T>
struct has_size<T, std::void_t<decltype(std::declval<const T&>().size())>>
    : std::true_type {};

static_assert(has_size<std::vector<int>>::value);
static_assert(!has_size<int>::value);`,
      },
      {
        type: "table",
        headers: ["写法", "语义", "典型用途"],
        rows: [
          ["auto x = expr", "按值推导，剥引用与顶层 const", "局部变量、存储结果"],
          ["auto& x = expr", "左值引用，必须绑定左值", "只读遍历、避免复制"],
          ["auto&& x = expr", "转发引用，保留值类别", "泛型代码"],
          ["decltype(auto)", "精确复刻表达式类型", "返回引用、访问器"],
          ["decltype(expr)", "只求类型，不求值", "traits、尾置返回类型"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "能写清楚就别用推导",
        text: "如果函数本来就该返回 T&，直接写 T& 比 decltype(auto) 更易读，签名也自带文档。decltype(auto) 适合泛型转发与包装层，不适合让读者猜测返回值到底是不是引用。",
      },
    ],
    deepDive: [
      { type: "h", text: "尾置返回类型与表达式 SFINAE" },
      {
        type: "p",
        text: "C++11 的尾置返回类型让返回类型可以依赖参数：auto f(A a, B b) -> decltype(a + b)。把表达式放进 decltype 后，若运算符不存在，替换失败发生在立即上下文中，函数模板会安静地从重载集合里移除，而不是硬错误。C++14 的 decltype(auto) 简化了同一类写法，但尾置返回类型依然常见，因为它能显式控制表达式，并让签名一眼看出依赖关系。",
      },
      {
        type: "code",
        title: "把表达式写进返回类型",
        code: `#include <utility>

template <typename A, typename B>
auto add(A&& a, B&& b)
    -> decltype(std::forward<A>(a) + std::forward<B>(b)) {
    return std::forward<A>(a) + std::forward<B>(b);
}`,
      },
      {
        type: "p",
        text: "返回 decltype(auto) 的 lambda 也是同一套规则：[](auto& container) -> decltype(auto) { return container[0]; } 返回元素引用。若省略尾置返回类型，C++14 起 lambda 的返回类型按 auto 规则推导，引用会被剥掉。把两种写法放在一起对比，能直观看到「返回值」与「引用」的差别。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "返回局部变量的引用",
        text: "decltype(auto) f() { int x = 0; return (x); } 返回的是局部变量的引用，函数一返回就悬垂。编译器不一定报警，因为引用绑定本身是合法的。评审时看到 return (name); 要立刻确认 name 的生命周期是否长于函数调用。",
      },
    ],
    exercise: {
      title: "原地修改的访问器",
      brief:
        "维护一个整数序列，支持按下标写入、累加、查看、求和与求最大值。核心要求是访问器必须返回元素引用，让 set 与 add 真正改到容器里。",
      requirements: [
        "读取 n，随后读取 n 个整数存入 std::vector<long long>",
        "读取 q，随后处理 q 行命令",
        "set <i> <v> 覆盖下标 i 的值，add <i> <d> 给下标 i 加上 d",
        "show 输出 show: 后跟空格分隔的元素；空容器只输出 show:",
        "sum 输出 sum: <总和>，max 输出 max: <最大值>，空容器输出 max: none",
        "下标越界输出 error: index <i>，未知命令输出 error: unknown <cmd>",
        "访问器必须用 decltype(auto) 返回元素引用，不能返回值拷贝",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>

template <typename Container>
auto at(Container& container, std::size_t index) {
    // TODO: 改成 decltype(auto)，让返回值保持引用
    return container[index];
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values(n);
    for (long long& value : values) {
        std::cin >> value;
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string command;
        std::cin >> command;
        // TODO: 处理 set、add、show、sum、max 与错误命令
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <numeric>
#include <string>
#include <vector>

template <typename Container>
decltype(auto) at(Container& container, std::size_t index) {
    return container[index];
}

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<long long> values(n);
    for (long long& value : values) {
        std::cin >> value;
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string command;
        std::cin >> command;
        if (command == "set" || command == "add") {
            std::size_t index = 0;
            long long operand = 0;
            std::cin >> index >> operand;
            if (index >= values.size()) {
                std::cout << "error: index " << index << '\\n';
                continue;
            }
            decltype(auto) slot = at(values, index);
            if (command == "set") {
                slot = operand;
            } else {
                slot += operand;
            }
        } else if (command == "show") {
            std::cout << "show:";
            for (const auto& value : values) {
                std::cout << ' ' << value;
            }
            std::cout << '\\n';
        } else if (command == "sum") {
            const long long total = std::accumulate(values.begin(), values.end(), 0LL);
            std::cout << "sum: " << total << '\\n';
        } else if (command == "max") {
            if (values.empty()) {
                std::cout << "max: none\\n";
            } else {
                const auto largest = *std::max_element(values.begin(), values.end());
                std::cout << "max: " << largest << '\\n';
            }
        } else {
            std::cout << "error: unknown " << command << '\\n';
        }
    }
    return 0;
}`,
      hint: "decltype(auto) 返回 container[index]，下标表达式是左值，因此推导出 long long&；如果写 auto，会退化成拷贝，set 和 add 都不会影响容器。sum 用 std::accumulate 时显式给 0LL 作为初值，避免结果被推成 int。",
      success:
        "你现在能让泛型代码精确保留引用语义，也能解释为什么多一对括号就换了类型。下一步把这种能力带进 lambda。",
      tests: [
        {
          name: "读写与求和",
          stdin: "5\n10 20 30 40 50\n5\nshow\nsum\nset 2 99\nadd 4 -10\nsum\n",
          expected: "show: 10 20 30 40 50\nsum: 150\nsum: 209\n",
        },
        {
          name: "越界与未知命令",
          stdin: "3\n1 2 3\n5\nset 3 9\nadd 5 1\nshow\nsum\nscale 2\n",
          expected:
            "error: index 3\nerror: index 5\nshow: 1 2 3\nsum: 6\nerror: unknown scale\n",
        },
        {
          name: "负数与单元素",
          stdin: "1\n-5\n4\nadd 0 -5\nshow\nmax\nsum\n",
          expected: "show: -10\nmax: -10\nsum: -10\n",
        },
        {
          name: "综合：混合命令与引用写回",
          stdin: "4\n0 -1 7 3\n8\nmax\nshow\nadd 1 10\nset 0 -2\nmax\nsum\nshow\nset 4 0\n",
          expected:
            "max: 7\nshow: 0 -1 7 3\nmax: 9\nsum: 17\nshow: -2 9 7 3\nerror: index 4\n",
        },
        {
          name: "综合：空容器与越界保护",
          stdin: "0\n4\nshow\nsum\nmax\nadd 0 1\n",
          expected: "show:\nsum: 0\nmax: none\nerror: index 0\n",
        },
      ],
    },
    quiz: [
      {
        q: "当 x 是 int 变量时，decltype((x)) 的结果是什么？",
        options: ["int", "int&", "int&&", "const int"],
        answer: 1,
        explanation:
          "括号表达式 (x) 是左值，decltype 对左值表达式给出 T&；而 decltype(x) 中 x 是未加括号的名字，取声明类型 int。",
      },
      {
        q: "关于 auto 与 decltype(auto)，哪项正确？",
        options: [
          "auto 会保留引用，decltype(auto) 会去掉引用",
          "decltype(auto) 按 decltype 规则推导，能保留引用",
          "两者完全等价",
          "decltype(auto) 只能用于返回类型",
        ],
        answer: 1,
        explanation:
          "auto 使用模板推导规则，会剥掉引用与顶层 const；decltype(auto) 使用 decltype 规则，因此 container[index] 这样的左值表达式会得到引用类型。",
      },
    ],
    interview: [
      {
        q: "decltype(x) 与 decltype((x)) 有什么区别？",
        a: "decltype(x) 的实参是未加括号的 id-expression，结果取 x 的声明类型；decltype((x)) 的实参是括号表达式，结果按值类别推导，左值得到 T&。这也是 decltype(auto) 返回引用时容易被括号影响的原因。写泛型代码时要明确自己需要的是声明类型还是表达式的值类别。",
      },
      {
        q: "decltype(auto) 最大的风险是什么？",
        a: "把引用暴露到签名里而不自知，尤其是 return (local); 这种写法会返回悬垂引用。另一个风险是读者无法从签名直接看出返回的是值还是引用。函数本来就有明确的引用语义时，直接写 T& 更清晰；decltype(auto) 更适合转发层与泛型包装。",
      },
    ],
  },
  {
    id: "lambda-generic",
    trackId: "core",
    order: 11,
    chapter: "C11 / 泛型闭包",
    title: "泛型 lambda：一个闭包，多种类型",
    subtitle: "auto 参数把闭包变成模板，也让捕获与转发有了新的边界。",
    difficulty: 2,
    minutes: 20,
    tags: ["lambda", "generic-lambda", "variant", "visit", "if-constexpr"],
    objectives: [
      "解释泛型 lambda 的 operator() 如何按实参类型实例化",
      "用 if constexpr 与 std::visit 让一个闭包处理 variant 的所有分支",
      "在捕获、转发与约束之间写出可读且安全的泛型闭包",
    ],
    concepts: [
      {
        type: "p",
        text: "泛型 lambda 是 C++14 引入的写法：参数类型写 auto，闭包类型的 operator() 就变成函数模板。你不需要在命名空间里写一个 template 函数，也能让同一段逻辑处理 int、std::string 乃至自定义类型。它的真正价值在于「状态加泛型」：普通函数模板无法携带捕获，而泛型 lambda 可以同时拥有捕获列表和按类型实例化的调用运算符。",
      },
      {
        type: "h",
        text: "auto 参数就是模板参数",
      },
      {
        type: "code",
        title: "一个闭包，两次实例化",
        code: `#include <string>

auto twice = [](auto value) { return value + value; };

int four = twice(2);                         // operator()<int>
std::string abab = twice(std::string("ab")); // operator()<std::string>`,
      },
      {
        type: "p",
        text: "闭包对象本身只有一个，类型也只有一个；变的是它的 operator() 模板。每次用新类型调用，编译器就实例化一份新的函数体，因此不同类型各自做类型检查，sizeof 与捕获布局不受影响。这也意味着错误信息会以模板实例化的形式出现：报错栈里出现 operator()<T>，往往要从调用点往回找具体是哪种类型触发了失败。",
      },
      {
        type: "h",
        text: "捕获：值、引用与初始化捕获",
      },
      {
        type: "code",
        title: "捕获列表的三种常见形态",
        code: `#include <string>
#include <utility>

int base = 10;
auto add_base = [base](auto value) { return value + base; };

auto make_greeting = [text = std::string("hello")]() mutable {
    text += "!";
    return text;
};

std::string owner = "payload";

auto take_owner = [owner = std::move(owner)]() {
    return owner.size();
};`,
      },
      {
        type: "table",
        headers: ["捕获", "语义", "主要风险"],
        rows: [
          ["[=]", "按值捕获用到的变量", "大对象被复制，成员本身是副本"],
          ["[&]", "按引用捕获用到的变量", "闭包活得比变量久就悬垂"],
          ["[x = expr]", "初始化捕获，可移动对象", "移动后源对象状态要明确"],
          ["[this]", "捕获当前对象指针", "对象销毁后调用悬垂"],
          ["[*this]", "C++17 按值复制整个对象", "复制成本高，成员指针仍可能悬垂"],
        ],
      },
      {
        type: "p",
        text: "泛型 lambda 与 std::variant 是天然搭档。variant 的每个分支类型不同，std::visit 要求访问器对每个分支都可调用；一个带 auto 参数的泛型 lambda 正好覆盖全部分支，再用 if constexpr 在编译期分流。注意 if constexpr 的条件必须是编译期常量，常用 std::decay_t<decltype(value)> 配合 std::is_same_v 判断真实类型，因为 value 的声明类型往往带着 const 与引用。",
      },
      {
        type: "code",
        title: "用 visit 处理 variant",
        code: `#include <iostream>
#include <string>
#include <variant>

template <typename... Fs>
struct overloaded : Fs... {
    using Fs::operator()...;
};
template <typename... Fs>
overloaded(Fs...) -> overloaded<Fs...>;

using Token = std::variant<long long, std::string>;

void print(const Token& token) {
    std::visit(overloaded{
        [](long long value) { std::cout << "num " << value; },
        [](const std::string& text) { std::cout << "word " << text; },
    }, token);
}`,
      },
      {
        type: "h",
        text: "C++20：显式模板参数与约束",
      },
      {
        type: "code",
        title: "模板参数列表与 concept",
        code: `#include <concepts>
#include <iostream>

auto print = []<typename T>(const T& value) {
    std::cout << value << '\\n';
};

auto add = []<std::integral T>(T a, T b) {
    return a + b;
};`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把所有参数都写成 auto",
        text: "泛型 lambda 的错误信息比普通函数难读，接口边界尤其如此。对外 API、需要重载或需要明确文档的函数，用具体类型或命名函数模板更合适；auto 留给真正需要泛化的局部算法。递归 lambda 还要显式传 self，否则闭包类型在定义完成前不完整。",
      },
      {
        type: "p",
        text: "递归与完美转发是泛型闭包的两个进阶用法。递归 lambda 通过额外的 auto&& self 参数把自己传进去，绕开「定义时类型尚未完成」的问题；转发 lambda 用 auto&& 接收参数，再用 std::forward<decltype(value)>(value) 保持值类别，避免把左值当右值、或把右值多复制一次。两者都依赖一个事实：泛型 lambda 的参数推导与函数模板一致。",
      },
      {
        type: "code",
        title: "递归与转发",
        code: `#include <utility>

void consume(long long value);

auto fib = [](auto&& self, int n) -> long long {
    return n < 2 ? n : self(self, n - 1) + self(self, n - 2);
};

auto forward_to = [](auto&& value) {
    consume(std::forward<decltype(value)>(value));
};`,
      },
    ],
    deepDive: [
      { type: "h", text: "闭包类型、捕获布局与函数指针" },
      {
        type: "p",
        text: "每个 lambda 表达式都产生一个独一无二的闭包类型，捕获的变量成为它的非静态数据成员，布局由实现决定，标准不保证顺序与填充。无捕获的 lambda 可以转换成普通函数指针，包括无捕获的泛型 lambda：转换函数本身是模板，目标签名会参与推导。这一点让泛型 lambda 能直接传给 C 风格回调。",
      },
      {
        type: "code",
        title: "无捕获泛型 lambda 转函数指针",
        code: `int (*fn)(int) = [](auto value) {
    return value * 2;
};

int result = fn(21);`,
      },
      {
        type: "table",
        headers: ["方案", "适用场景", "代价与限制"],
        rows: [
          ["泛型 lambda", "局部复用、需要捕获", "每类型实例化，错误信息偏长"],
          ["函数模板", "公共 API、需要重载", "签名清晰，不能携带状态"],
          ["std::function", "类型擦除、存进容器", "可能分配，间接调用"],
          ["函数指针", "C 接口、无状态回调", "零开销，不能捕获"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "捕获引用的生命周期",
        text: "把 [&] 的闭包交给线程、异步任务或事件循环，是悬垂引用的高发场景。闭包只保存引用，不延长被捕获对象的寿命；[*this] 复制了对象，但对象内部的指针与引用成员依然可能指向已经销毁的目标。跨线程传递闭包时，优先按值捕获，或明确转移所有权。",
      },
    ],
    exercise: {
      title: "variant 文本统计器",
      brief:
        "把混合的数字与单词读进 std::variant，用 std::visit 配合泛型 lambda 分流：数字做求和、最小值、最大值，单词统计数量、字母数与最长项。",
      requirements: [
        "读取 n，随后读取 n 个以空白分隔的 token",
        "能完整解析为 long long 的 token 视为数字，其余视为单词；接受负号与前导零，不接受前导加号",
        "先按输入顺序为每个 token 输出 num <值> 或 word <文本>",
        "再输出 numbers: count=<数量> sum=<总和> min=<最小> max=<最大>；没有数字时输出 numbers: none",
        "再输出 words: count=<数量> letters=<字节总数> longest=<最长单词>；没有单词时输出 words: none",
        "最长单词并列时取最先出现的一个；必须用 std::variant 保存 token，并用 std::visit 配合 auto 参数的泛型 lambda 完成分类",
      ],
      starter: `#include <algorithm>
#include <charconv>
#include <iostream>
#include <optional>
#include <string>
#include <type_traits>
#include <variant>
#include <vector>

using Token = std::variant<long long, std::string>;

[[nodiscard]] std::optional<long long> parse_integer(const std::string& text) {
    // TODO: 用 std::from_chars 完整解析，失败或溢出返回 nullopt
    return std::nullopt;
}

struct NumberStats {
    std::size_t count = 0;
    long long sum = 0;
    long long min = 0;
    long long max = 0;
    bool seen = false;
};

struct WordStats {
    std::size_t count = 0;
    std::size_t letters = 0;
    std::string longest;
};

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Token> tokens;
    for (std::size_t i = 0; i < n; ++i) {
        std::string text;
        std::cin >> text;
        // TODO: 解析成数字或单词并存入 tokens
    }

    NumberStats numbers;
    WordStats words;
    // TODO: 用 std::visit 与泛型 lambda 统计并输出
    return 0;
}`,
      solution: `#include <algorithm>
#include <charconv>
#include <cstddef>
#include <iostream>
#include <optional>
#include <string>
#include <system_error>
#include <type_traits>
#include <variant>
#include <vector>

using Token = std::variant<long long, std::string>;

[[nodiscard]] std::optional<long long> parse_integer(const std::string& text) {
    if (text.empty()) return std::nullopt;
    long long value = 0;
    const char* begin = text.data();
    const char* end = text.data() + text.size();
    const auto result = std::from_chars(begin, end, value);
    if (result.ec != std::errc{} || result.ptr != end) return std::nullopt;
    return value;
}

struct NumberStats {
    std::size_t count = 0;
    long long sum = 0;
    long long min = 0;
    long long max = 0;
    bool seen = false;
};

struct WordStats {
    std::size_t count = 0;
    std::size_t letters = 0;
    std::string longest;
};

int main() {
    std::size_t n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Token> tokens;
    tokens.reserve(n);
    for (std::size_t i = 0; i < n; ++i) {
        std::string text;
        std::cin >> text;
        if (const auto number = parse_integer(text)) {
            tokens.emplace_back(*number);
        } else {
            tokens.emplace_back(std::move(text));
        }
    }

    NumberStats numbers;
    WordStats words;

    const auto consume = [&numbers, &words](const auto& value) {
        using T = std::decay_t<decltype(value)>;
        if constexpr (std::is_same_v<T, long long>) {
            ++numbers.count;
            numbers.sum += value;
            if (!numbers.seen) {
                numbers.min = value;
                numbers.max = value;
                numbers.seen = true;
            } else {
                numbers.min = std::min(numbers.min, value);
                numbers.max = std::max(numbers.max, value);
            }
        } else {
            ++words.count;
            words.letters += value.size();
            if (value.size() > words.longest.size()) {
                words.longest = value;
            }
        }
    };

    const auto emit = [](const auto& value) {
        using T = std::decay_t<decltype(value)>;
        if constexpr (std::is_same_v<T, long long>) {
            std::cout << "num " << value << '\\n';
        } else {
            std::cout << "word " << value << '\\n';
        }
    };

    for (const Token& token : tokens) {
        std::visit(consume, token);
    }
    for (const Token& token : tokens) {
        std::visit(emit, token);
    }

    if (numbers.count == 0) {
        std::cout << "numbers: none\\n";
    } else {
        std::cout << "numbers: count=" << numbers.count
                  << " sum=" << numbers.sum
                  << " min=" << numbers.min
                  << " max=" << numbers.max << '\\n';
    }

    if (words.count == 0) {
        std::cout << "words: none\\n";
    } else {
        std::cout << "words: count=" << words.count
                  << " letters=" << words.letters
                  << " longest=" << words.longest << '\\n';
    }
    return 0;
}`,
      hint: "std::from_chars 成功且 ptr 到达末尾才算数字；超出 long long 范围会返回 result_out_of_range，同样按单词处理。std::visit 的泛型 lambda 里用 std::decay_t<decltype(value)> 判断真实类型，再用 if constexpr 分流，否则两种分支的代码都必须同时合法。",
      success:
        "一个闭包覆盖了 variant 的所有分支，捕获、推导与编译期分流都在同一条链路上。你已经能把泛型 lambda 用在真正的数据管线里。",
      tests: [
        {
          name: "数字与单词分流",
          stdin: "4\n10 20 30 40\n",
          expected:
            "num 10\nnum 20\nnum 30\nnum 40\nnumbers: count=4 sum=100 min=10 max=40\nwords: none\n",
        },
        {
          name: "同长度取首个单词",
          stdin: "3\nalpha beta gamma\n",
          expected:
            "word alpha\nword beta\nword gamma\nnumbers: none\nwords: count=3 letters=14 longest=alpha\n",
        },
        {
          name: "负数与零的聚合",
          stdin: "5\n-5 apple 12 banana 0\n",
          expected:
            "num -5\nword apple\nnum 12\nword banana\nnum 0\nnumbers: count=3 sum=7 min=-5 max=12\nwords: count=2 letters=11 longest=banana\n",
        },
        {
          name: "综合：混合 token 与前导零",
          stdin: "8\n-0 007 apple 12a beta 100 -3 alpha\n",
          expected:
            "num 0\nnum 7\nword apple\nword 12a\nword beta\nnum 100\nnum -3\nword alpha\nnumbers: count=4 sum=104 min=-3 max=100\nwords: count=4 letters=17 longest=apple\n",
        },
        {
          name: "综合：溢出数字与加号前缀",
          stdin: "5\n+5 123456789012345678901 x 9z -0\n",
          expected:
            "word +5\nword 123456789012345678901\nword x\nword 9z\nnum 0\nnumbers: count=1 sum=0 min=0 max=0\nwords: count=4 letters=26 longest=123456789012345678901\n",
        },
      ],
    },
    quiz: [
      {
        q: "[](auto x) { return x + x; } 的调用运算符本质上是什么？",
        options: [
          "一个普通成员函数",
          "一个按实参类型实例化的函数模板",
          "一个虚函数",
          "一个宏展开",
        ],
        answer: 1,
        explanation:
          "auto 参数让 operator() 成为函数模板。闭包类型只有一个，但每次用新类型调用都会实例化一份新的运算符函数。",
      },
      {
        q: "把 [&] 的泛型 lambda 交给异步任务，主要风险是什么？",
        options: [
          "编译一定失败",
          "闭包可能比被捕获的局部变量活得更久，造成悬垂引用",
          "每次调用都会复制捕获对象",
          "不能与 std::visit 一起使用",
        ],
        answer: 1,
        explanation:
          "按引用捕获不延长对象寿命。异步任务真正执行时，栈上的局部变量可能已经销毁。跨线程或延迟执行时应按值捕获，或明确转移所有权。",
      },
    ],
    interview: [
      {
        q: "泛型 lambda 与函数模板应该怎么选？",
        a: "需要携带状态、只在局部复用、或要作为回调传给算法时，泛型 lambda 更直接；它是表达式，能就地捕获上下文。公共 API、需要重载、需要显式特化或需要友好错误信息时，函数模板更合适。泛型 lambda 不能直接重载 operator()，通常用 overloaded 组合多个 lambda 来模拟重载集。",
      },
      {
        q: "为什么 std::visit 常与泛型 lambda 搭配？",
        a: "variant 的每个分支类型不同，visit 要求访问器对所有分支可调用。一个 auto 参数的泛型 lambda 天然覆盖全部分支，再配合 if constexpr 在编译期分流；所有分支的返回类型还必须兼容，否则需要显式指定统一返回类型。分支很多、行为差异大时，overloaded 组合具名 lambda 会更易读。",
      },
    ],
  },
];
