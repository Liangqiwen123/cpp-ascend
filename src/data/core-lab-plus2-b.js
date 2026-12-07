// Native Atlas · Core 语言基础补充（Native Lab Plus 2 B）
// 与 core.js 共用同一套 schema：concepts 只使用 p / h / code / callout / table / list / pipeline。
// 所有练习均为纯 C++20、确定性 stdin/stdout，不依赖第三方库，也不访问文件系统。

export const CORE_LAB_PLUS2_B_LESSONS = [
  {
    id: "structured-bindings",
    trackId: "core",
    order: 25,
    chapter: "C13 / 结构化绑定",
    title: "结构化绑定：把元组、结构体与数组一次拆开",
    subtitle: "auto [a, b] 不是普通变量声明：先有隐藏对象，绑定名只是它的别名。",
    difficulty: 2,
    minutes: 22,
    tags: ["structured-bindings", "auto", "map", "tuple", "range-for"],
    objectives: [
      "说清结构化绑定先构造隐藏对象、再给成员起名字的求值顺序",
      "区分 auto、auto& 与 const auto& 对原对象和拷贝的影响",
      "在 map 遍历、if 初始化语句与 tuple 返回中正确使用绑定",
    ],
    concepts: [
      {
        type: "p",
        text: "结构化绑定用一条声明把 pair、tuple、普通结构体或数组拆成多个名字，写法是 auto [a, b] = expr。方括号里的名字不是独立变量，而是对一个隐藏对象的成员或元素的别名：编译器先引入隐藏对象 e，用 expr 初始化它，再让每个绑定名指向 e 的对应子对象。理解这个隐藏对象，才能判断修改绑定名到底改到了谁。",
      },
      {
        type: "code",
        title: "四种可解包的对象",
        code: `#include <array>
#include <string>
#include <tuple>
#include <utility>

struct Point {
    int x;
    int y;
};

int main() {
    std::pair<int, std::string> pair_value{7, "seven"};
    auto [id, name] = pair_value;        // 从 pair 解包

    Point point{3, 4};
    auto& [px, py] = point;              // 从结构体解包，并绑定引用
    px = 30;                             // point.x 变成 30

    std::array<int, 3> arr{1, 2, 3};
    auto [first, second, third] = arr;   // 从数组解包

    std::tuple<int, double, char> t{1, 2.5, 'k'};
    auto [ti, td, tc] = t;               // 从 tuple 解包
}`,
      },
      {
        type: "h",
        text: "隐藏对象的类型由 auto 决定",
      },
      {
        type: "p",
        text: "auto [a, b] = expr 中的 auto 决定隐藏对象的类型。写 auto 时隐藏对象是 expr 的副本（右值时是移动），绑定名是副本的成员，所以改 a 不会影响 expr；写 auto& 时隐藏对象是引用，绑定名直接别名原对象，改 a 就改原值；写 const auto& 时只读，适合遍历大对象避免拷贝。auto&& 是转发引用：遇到左值绑定到左值，遇到右值则延长临时对象的寿命。还有一种容易忽略的情况：若 expr 的元素类型本身是引用，例如 std::tuple<int&, int&>，那么即使隐藏对象是拷贝，绑定名仍然是引用，改的依旧是原对象。",
      },
      {
        type: "table",
        headers: ["写法", "隐藏对象", "绑定名指向", "能改原值吗"],
        rows: [
          ["auto [a, b] = p", "p 的副本", "副本的成员", "不能"],
          ["auto& [a, b] = p", "p 的引用", "p 的成员", "能"],
          ["const auto& [a, b] = p", "const 引用", "只读成员", "不能"],
          ["auto&& [a, b] = f()", "临时对象，寿命延长", "临时对象的成员", "能，但随作用域销毁"],
          ["auto [a, b] = tuple<int&, int&>", "tuple 的副本", "元素仍是引用", "能"],
        ],
      },
      {
        type: "code",
        title: "map 的只读遍历与就地修改",
        code: `#include <iostream>
#include <map>
#include <string>

int main() {
    std::map<std::string, int> stock{{"apple", 3}, {"pear", 5}};

    for (const auto& [name, count] : stock) {     // 只读，不拷贝
        std::cout << name << '=' << count << '\\n';
    }

    for (auto& [name, count] : stock) {           // name 的类型是 const std::string&
        count += 1;                               // 只能改值，不能改键
    }

    if (auto [it, inserted] = stock.emplace("plum", 1); inserted) {
        std::cout << "added " << it->first << '\\n';
    }
}`,
      },
      {
        type: "p",
        text: "范围 for 里最容易犯的错是把 auto 写成不带引用的形式：for (auto [key, value] : table) 每次迭代都会拷贝一份键值对，值类型是 std::string 时代价明显，而且对 value 的修改只落在副本上。map 的键在容器里是 const，即使写 auto& [key, value]，key 也只能读；要改键必须先 erase 再 insert。若某个绑定名确实用不到，可以只绑定不使用，或者用 [[maybe_unused]] 标注整个声明，避免打开 -Wunused-variable 后满屏警告。",
      },
      {
        type: "list",
        items: [
          "所有名字必须一次列出，不能只解包其中一部分",
          "不能给单个名字指定类型，auto [int x, y] 不是合法语法",
          "不能绑定位域，也不能同时绑定基类与派生类的成员；自定义类要求所有非静态数据成员都属于同一个类",
          "不能把结构化绑定写在函数参数列表里",
          "C++20 起可以在 lambda 中捕获结构化绑定，C++17 下要先转存到普通变量",
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "拷贝是悄悄发生的",
        text: "for (auto [key, value] : table) 与 for (const auto& [key, value] : table) 只差两个符号，实际差一次深拷贝。对大对象，这可能是循环里最贵的一行。-Wall -Wextra 不会提示这次拷贝，clang-tidy 的 performance-for-range-copy 才会。评审时看到不带引号的解包，先问一句：这里真的需要副本吗？",
      },
      {
        type: "code",
        title: "tuple 返回值与 minmax_element",
        code: `#include <algorithm>
#include <iostream>
#include <tuple>
#include <vector>

std::tuple<int, int, double> summarize(const std::vector<int>& values) {
    auto [lo, hi] = std::minmax_element(values.begin(), values.end());
    double sum = 0.0;
    for (int value : values) {
        sum += value;
    }
    return {*lo, *hi, sum / static_cast<double>(values.size())};
}

int main() {
    std::vector<int> values{4, 9, 2, 7};
    auto [lo, hi, avg] = summarize(values);
    std::cout << lo << ' ' << hi << ' ' << avg << '\\n';
}`,
      },
      {
        type: "p",
        text: "std::tie 是 C++11 的工具，用来把已有变量绑成一列接收赋值，例如 std::tie(a, b) = std::make_pair(1, 2);，它要求变量先声明。结构化绑定则是声明，一次引入新名字，不能反过来给已有变量赋值。两者都能参与字典序比较：std::tie(a, b) < std::tie(c, d) 先比 a 再比 b，而结构化绑定本身不产生可比较的对象。C++20 起 lambda 可以直接捕获结构化绑定，按值捕获得到该绑定名所指子对象的副本；C++17 下这仍是编译错误，需要先把值转存到普通变量。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "默认先写 const auto&",
        text: "遍历容器时先写 const auto&，只有确实需要写回原对象时才改成 auto&。这条默认规则能同时避免多余拷贝和意外修改。若绑定名很多而只用其中一两个，说明函数的返回结构可能过宽，考虑把大 tuple 换成具名结构体，让调用方按字段读取，可读性会更好。",
      },
    ],
    exercise: {
      title: "按天聚合指标",
      brief:
        "读取若干条 day metric value 记录并累加，再对所有值施加偏移，最后按键排序输出。用结构化绑定遍历 map、用引用绑定就地修改、用 tuple 一次带回汇总结果。",
      requirements: [
        "第一行是整数 n（1 ≤ n ≤ 200），随后 n 行每行三个记号：day metric value",
        "day 与 metric 是不含空格的单词，value 是可能为负的整数；同一 day/metric 重复出现时累加",
        "再读一个整数 offset，把它加到每个已存在的值上",
        "按 day 字典序输出，每个 metric 按字典序，格式为 day <day> <metric>=<value> ... sum=<该天总和>",
        "最后输出 total <总和> max <day>:<该天总和>，并列时取字典序最小的 day",
      ],
      starter: `#include <iostream>
#include <limits>
#include <map>
#include <string>
#include <tuple>

using Metrics = std::map<std::string, int>;
using Table = std::map<std::string, Metrics>;

std::tuple<int, std::string, int> summarize(const Table& table) {
    // TODO: 遍历 table，累加总和，并记录总和最大的 day
    return {0, "", 0};
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    Table table;
    for (int i = 0; i < n; ++i) {
        std::string day;
        std::string metric;
        int value = 0;
        std::cin >> day >> metric >> value;
        // TODO: 累加到 table
    }

    int offset = 0;
    std::cin >> offset;
    // TODO: 用 auto& 结构化绑定把 offset 加到每个值上

    // TODO: 按格式输出每一天与汇总行
    return 0;
}`,
      solution: `#include <iostream>
#include <limits>
#include <map>
#include <string>
#include <tuple>

using Metrics = std::map<std::string, int>;
using Table = std::map<std::string, Metrics>;

std::tuple<int, std::string, int> summarize(const Table& table) {
    int total = 0;
    std::string best_day;
    int best_sum = std::numeric_limits<int>::min();

    for (const auto& [day, metrics] : table) {
        int day_sum = 0;
        for (const auto& [metric, value] : metrics) {
            (void)metric;
            day_sum += value;
        }
        total += day_sum;
        if (day_sum > best_sum) {
            best_sum = day_sum;
            best_day = day;
        }
    }
    return {total, best_day, best_sum};
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    Table table;
    for (int i = 0; i < n; ++i) {
        std::string day;
        std::string metric;
        int value = 0;
        std::cin >> day >> metric >> value;
        table[day][metric] += value;
    }

    int offset = 0;
    std::cin >> offset;
    for (auto& [day, metrics] : table) {
        (void)day;
        for (auto& [metric, value] : metrics) {
            (void)metric;
            value += offset;
        }
    }

    for (const auto& [day, metrics] : table) {
        int day_sum = 0;
        std::cout << "day " << day;
        for (const auto& [metric, value] : metrics) {
            std::cout << ' ' << metric << '=' << value;
            day_sum += value;
        }
        std::cout << " sum=" << day_sum << '\\n';
    }

    auto [total, best_day, best_sum] = summarize(table);
    std::cout << "total " << total << " max " << best_day << ':' << best_sum << '\\n';
    return 0;
}`,
      hint: "累加直接写 table[day][metric] += value；施加偏移时用两层 auto& [name, value] 绑定，值才能写回 map；汇总函数返回 tuple，主函数用 auto [total, best, best_sum] 接住。max 并列时 map 已按 day 升序遍历，只在严格大于时更新即可取到字典序最小者。",
      success: "你已经把结构化绑定用在读、写、返回三条路径上：const auto& 读，auto& 写，auto [..] 接住 tuple。绑定名不是新变量，而是原对象的别名，这句话现在应该有了具体的形状。",
      tests: [
        {
          name: "两天的两类指标",
          stdin: "3\nmon cpu 30\ntue cpu 20\nmon mem 40\n0\n",
          expected: "day mon cpu=30 mem=40 sum=70\nday tue cpu=20 sum=20\ntotal 90 max mon:70\n",
        },
        {
          name: "重复键累加与偏移",
          stdin: "4\ntue cpu 10\ntue cpu 5\nmon mem 7\nmon mem 8\n3\n",
          expected: "day mon mem=18 sum=18\nday tue cpu=18 sum=18\ntotal 36 max mon:18\n",
        },
        {
          name: "单条记录",
          stdin: "1\nsolo main 42\n-2\n",
          expected: "day solo main=40 sum=40\ntotal 40 max solo:40\n",
        },
        {
          name: "综合：乱序输入、多指标与偏移",
          stdin: "6\nwed io 5\nmon cpu 10\nwed cpu 2\nmon mem 4\nmon io 1\nwed mem 3\n2\n",
          expected:
            "day mon cpu=12 io=3 mem=6 sum=21\nday wed cpu=4 io=7 mem=5 sum=16\ntotal 37 max mon:21\n",
        },
        {
          name: "综合：并列最大值与负值",
          stdin: "4\nb x 5\na y 5\nb y -5\na x -5\n0\n",
          expected: "day a x=-5 y=5 sum=0\nday b x=5 y=-5 sum=0\ntotal 0 max a:0\n",
        },
      ],
    },
    quiz: [
      {
        q: "执行 auto [a, b] = p; 之后修改 a，p 会怎样？",
        options: [
          "p 的第一个成员同步改变",
          "p 不变，a 是隐藏副本的成员",
          "编译错误，绑定名不可修改",
          "取决于 p 是否声明为 const",
        ],
        answer: 1,
        explanation:
          "auto 引入的隐藏对象是 p 的副本，绑定名别名的是副本的成员。只有写 auto& [a, b] = p 时，绑定名才指向 p 本身。",
      },
      {
        q: "for (auto& [key, value] : table) 中 key 的类型是什么？",
        options: ["std::string&", "const std::string&", "std::string", "const std::string"],
        answer: 1,
        explanation:
          "map 的 value_type 是 pair<const Key, T>，键本身是 const，所以即使整体用 auto& 绑定，key 也只能读；value 才是可写的 T&。",
      },
    ],
    interview: [
      {
        q: "结构化绑定声明的名字是变量吗？这会影响哪些写法？",
        a: "不是独立变量，而是隐藏对象某一部分的别名，因此不能给单个名字指定类型，也不能只声明其中一部分。它们不能出现在函数参数列表里；C++17 下不能被 lambda 捕获（C++20 才允许）。decltype 作用在绑定名上得到的是被引用子对象的类型，而不是某种新类型。真正需要独立变量时，应显式写 std::string name = std::get<1>(p); 这类语句。",
      },
      {
        q: "为什么 for (const auto& [k, v] : map) 通常优于 for (auto [k, v] : map)？",
        a: "前者绑定到容器里的真实元素，不拷贝键和值；后者每轮都构造一个 pair 副本，键是 std::string 时开销明显，而且对 v 的修改不会写回容器。若要修改映射值，应写 for (auto& [k, v] : map)，此时 k 仍是 const 引用。若循环中要删除元素，则不能用范围 for，应改用迭代器并处理失效。",
      },
    ],
  },
  {
    id: "if-constexpr",
    trackId: "core",
    order: 26,
    chapter: "C14 / 编译期分支",
    title: "if constexpr：让编译器替你删掉分支",
    subtitle: "条件必须是常量表达式，被丢弃的分支按模板实例化规则决定是否检查。",
    difficulty: 2,
    minutes: 20,
    tags: ["if-constexpr", "type-traits", "模板", "编译期", "concepts"],
    objectives: [
      "写出以常量表达式为条件的 if constexpr，并说明丢弃分支的检查规则",
      "用类型特征或 concepts 在编译期完成多路类型分派",
      "识别 if constexpr 不能替代 #if 或运行期分支的场景",
    ],
    concepts: [
      {
        type: "p",
        text: "普通 if 的条件在运行期求值，两个分支都会参与编译：即使条件恒为 false，另一个分支里的类型错误、缺失的成员照样会让编译失败。if constexpr 把条件变成编译期常量表达式，在模板实例化时直接丢弃不成立的分支，被丢弃的语句不会生成代码，也不会触发依赖模板参数的实例化错误。它不是运行期优化，而是编译期的选择机制：分派发生在类型层面，运行期没有分支、没有跳转、没有额外开销。",
      },
      {
        type: "code",
        title: "按类型选择实现",
        code: `#include <string>
#include <type_traits>

template <typename T>
std::string kind(const T&) {
    if constexpr (std::is_integral_v<T>) {
        return "integral";
    } else if constexpr (std::is_floating_point_v<T>) {
        return "floating";
    } else {
        return "other";
    }
}`,
      },
      {
        type: "h",
        text: "丢弃的是实例化，不是语法",
      },
      {
        type: "p",
        text: "if constexpr 的条件必须能转换成 bool 常量表达式，运行期变量不能作为条件。被丢弃的分支仍然要能被解析：括号、分号、明显不合法的声明都会报错。区别在于名字查找与模板实例化——在模板里，依赖模板参数的表达式只有在分支被选中时才会实例化，所以指针分支里的 value->size() 不会影响整数实例化；而不依赖模板参数的名字在定义时就会查找。非模板函数里没有按需实例化这层保护，被丢弃的分支会被完整检查，因此 if constexpr 不能替代 #if。",
      },
      {
        type: "code",
        title: "非模板上下文不会网开一面",
        code: `void demo() {
    if constexpr (false) {
        int value = "not an int";   // 仍然报错：非模板上下文完整检查
    }
}

template <typename T>
void show(T value) {
    if constexpr (std::is_integral_v<T>) {
        value += 1;                 // 只有整数实例化才编这条
    } else {
        value.clear();              // 只有带 clear 的类型才编这条
    }
}`,
      },
      {
        type: "table",
        headers: ["手段", "条件何时确定", "未选中分支", "典型场景"],
        rows: [
          ["if constexpr", "编译期，必须是常量表达式", "模板中不实例化，非模板仍检查", "按类型选择实现"],
          ["#if / #ifdef", "预处理期，只看宏", "整段不进入翻译", "平台与编译选项开关"],
          ["tag dispatch", "重载决议，靠实参类型", "选中后才实例化", "C++11 时代的类型分派"],
          ["concepts / requires", "约束检查，参与重载", "不满足则不参与候选", "接口约束与更清晰的错误"],
        ],
      },
      {
        type: "p",
        text: "多路分派要写成一串 else if constexpr。如果把第二个条件写成普通的 else if，那个 if 就退化成运行期分支，它的两个子分支都会按当前模板参数实例化，原本想屏蔽的代码又会浮出水面。条件也不能写成运行期表达式：if constexpr (value > 0) 在 value 是函数参数时直接编译失败，因为 value 不是常量表达式。需要按运行期值分派时，老老实实用普通 if 或 switch。",
      },
      {
        type: "code",
        title: "用 if constexpr 写递归的终止条件",
        code: `#include <iostream>

template <typename T>
void print_one(const T& value) {
    std::cout << value << '\\n';
}

template <typename T, typename... Rest>
void print_all(const T& first, const Rest&... rest) {
    print_one(first);
    if constexpr (sizeof...(rest) > 0) {
        print_all(rest...);
    }
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "static_assert(false) 不会因为被丢弃而沉默",
        text: "static_assert(false) 即使在 if constexpr 的丢弃分支里也会立即报错，因为它不依赖模板参数，编译器在解析阶段就能判定失败。想表达「这个分支不该被实例化」，要写依赖类型的假条件，例如 static_assert(sizeof(T) == 0, \"unsupported type\")，只有当分支真的被实例化时才会触发。",
      },
      {
        type: "p",
        text: "if constexpr 也能出现在 constexpr 函数里，用来在编译期选择不同的计算路径；条件是常量表达式时，未被选中的分支同样被丢弃。但要注意区分两种「编译期」：if constexpr 决定哪段代码存在，constexpr 函数决定哪次调用能在编译期完成。运行期调用 constexpr 函数时，函数体照样执行；if constexpr 的分支选择则早已在编译时定好。",
      },
      {
        type: "code",
        title: "C++20 concepts 与 requires 表达式",
        code: `#include <concepts>
#include <iostream>

template <typename T>
void dump(const T& value) {
    if constexpr (std::integral<T>) {
        std::cout << "int " << value << '\\n';
    } else if constexpr (std::floating_point<T>) {
        std::cout << "float " << value << '\\n';
    } else if constexpr (requires { value.size(); }) {
        std::cout << "sized " << value.size() << '\\n';
    } else {
        std::cout << "other\\n";
    }
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "只用于依赖类型的选择",
        text: "if constexpr 把过去用 SFINAE 和 tag dispatch 写的分派压成一段顺序代码，错误信息也更靠近出错的分支。但它只适合取决于类型的选择；取决于运行期数据的分支仍然要用 if 或 switch。滥用 if constexpr 会让模板体变成一长串类型判断，遇到这种情况，优先考虑重载或 concepts 约束。",
      },
    ],
    exercise: {
      title: "类型分派格式化器",
      brief:
        "每条命令带一个值，按整数、浮点、文本三种类型分别处理。用 if constexpr 让同一份函数模板在编译期只保留一个分支。",
      requirements: [
        "第一行是整数 n（1 ≤ n ≤ 100），随后 n 行，每行一个命令与一个值",
        "命令 i 后跟整数，输出 int <值乘 2>",
        "命令 f 后跟浮点数，输出 float <值乘 2 并保留两位小数>",
        "命令 s 后跟不含空格的单词，输出 text <原词> <单词长度>",
        "浮点输出使用定点格式与两位小数；除结果行外不输出任何内容",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <string>
#include <type_traits>

template <typename T>
std::string label() {
    // TODO: 用 if constexpr 与 std::is_integral_v / std::is_floating_point_v 返回类型名
    return "";
}

template <typename T>
void process(const T& value) {
    std::cout << label<T>() << ' ';
    // TODO: 按类型输出整数、浮点或文本
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    for (int i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;
        // TODO: 读取 i / f / s 三种命令对应的值并调用 process
    }
    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <string>
#include <type_traits>

template <typename T>
std::string label() {
    if constexpr (std::is_integral_v<T>) {
        return "int";
    } else if constexpr (std::is_floating_point_v<T>) {
        return "float";
    } else {
        return "text";
    }
}

template <typename T>
void process(const T& value) {
    std::cout << label<T>() << ' ';
    if constexpr (std::is_integral_v<T>) {
        std::cout << value * 2 << '\\n';
    } else if constexpr (std::is_floating_point_v<T>) {
        std::cout << std::fixed << std::setprecision(2) << value * 2.0 << '\\n';
    } else {
        std::cout << value << ' ' << value.size() << '\\n';
    }
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    for (int i = 0; i < n; ++i) {
        std::string command;
        std::cin >> command;
        if (command == "i") {
            long long value = 0;
            std::cin >> value;
            process(value);
        } else if (command == "f") {
            double value = 0.0;
            std::cin >> value;
            process(value);
        } else if (command == "s") {
            std::string value;
            std::cin >> value;
            process(value);
        }
    }
    return 0;
}`,
      hint: "label<T>() 用 if constexpr 依次判断 std::is_integral_v 与 std::is_floating_point_v；process 里整数走 value * 2，浮点先设 std::fixed 与 std::setprecision(2)，文本取 value.size()。命令分派是运行期 if，类型分派才是编译期的 if constexpr，两者不要混为一谈。",
      success: "现在你能让编译器按类型只实例化一条分支：错误在实例化时才出现，运行期没有多余判断。下一步把这套编译期展开用到任意长度的参数包上。",
      tests: [
        {
          name: "三种类型分派",
          stdin: "3\ni 3\nf 1.5\ns hello\n",
          expected: "int 6\nfloat 3.00\ntext hello 5\n",
        },
        {
          name: "负数与定点输出",
          stdin: "2\ni -7\nf -0.25\n",
          expected: "int -14\nfloat -0.50\n",
        },
        {
          name: "单条文本",
          stdin: "1\ns x\n",
          expected: "text x 1\n",
        },
        {
          name: "综合：长文本与大整数混排",
          stdin: "5\ns C++20\ni 1000000\nf 2.25\ns native_atlas\ni -42\n",
          expected: "text C++20 5\nint 2000000\nfloat 4.50\ntext native_atlas 12\nint -84\n",
        },
        {
          name: "综合：科学计数法与小数点进位",
          stdin: "4\nf 1e2\ni 0\nf 0.005\ns a-b_c\n",
          expected: "float 200.00\nint 0\nfloat 0.01\ntext a-b_c 5\n",
        },
      ],
    },
    quiz: [
      {
        q: "关于 if constexpr 的条件，哪一项正确？",
        options: [
          "可以是任意运行期 bool 表达式",
          "必须是能转换为 bool 的编译期常量表达式",
          "只能使用 std::is_integral_v 这类类型特征",
          "可以省略条件，只写 if constexpr",
        ],
        answer: 1,
        explanation:
          "if constexpr 的条件按常量表达式求值，运行期变量不满足要求；类型特征只是最常用的写法，任何常量表达式都可以，条件也不能省略。",
      },
      {
        q: "在非模板函数中写 if constexpr (false) { int x = \"abc\"; } 会怎样？",
        options: [
          "整个分支被丢弃，编译通过",
          "编译失败，非模板上下文的丢弃分支仍被完整检查",
          "运行期崩溃",
          "只有开启优化时才报错",
        ],
        answer: 1,
        explanation:
          "非模板上下文没有按需实例化，被丢弃的语句依然参与完整检查，所以类型错误照样报错。if constexpr 不能当 #if 使用。",
      },
    ],
    interview: [
      {
        q: "if constexpr 与 #if 的本质区别是什么？",
        a: "#if 由预处理器在翻译前做文本删除，只看宏，不理解类型与作用域；if constexpr 是语言层面的编译期分支，条件可以是类型特征、sizeof、concepts 等常量表达式，被丢弃的分支仍要语法正确，非模板上下文中还会被完整检查。if constexpr 能参与重载与模板实例化，也能访问命名空间与类型信息，因此适合类型分派；平台宏开关仍然应该用 #if。",
      },
      {
        q: "为什么 if constexpr 能在模板里屏蔽依赖类型的错误，在普通函数里却不能？",
        a: "模板采用两阶段查找：不依赖模板参数的名字在定义时检查，依赖模板参数的表达式推迟到实例化。if constexpr 的丢弃分支在模板实例化时不会被实例化，因此依赖 T 的非法表达式不会触发错误；但非模板函数没有实例化这一步，编译器必须完整检查函数体，丢弃分支里的错误一样会报出来。即使模板，丢弃分支的语法与非依赖名字也必须合法。",
      },
    ],
  },
  {
    id: "fold-expressions",
    trackId: "core",
    order: 27,
    chapter: "C15 / 参数包折叠",
    title: "折叠表达式：把参数包一次摊平",
    subtitle: "四种折叠形式、空包单位元与结合顺序，决定可变参数代码的成败。",
    difficulty: 2,
    minutes: 24,
    tags: ["fold-expressions", "variadic", "参数包", "编译期", "c++17"],
    objectives: [
      "写出四种折叠形式并说出展开后的结合顺序",
      "为空参数包选择正确的初值与单位元",
      "用折叠实现求和、全真判断、逗号遍历等可变参数工具",
    ],
    concepts: [
      {
        type: "p",
        text: "折叠表达式是 C++17 引入的语法，用来把一个参数包整体套进一个二元运算符，展开成左结合或右结合的表达式链。它替代了大部分递归模板：求和、求积、全真判断、逐个打印都不再需要写递归终止条件。折叠表达式必须用圆括号包起来，pack 的位置和省略号的位置共同决定四种形式。",
      },
      {
        type: "code",
        title: "四种折叠形式",
        code: `template <typename... Ts>
auto sum_binary_left(Ts... xs) {
    return (0 + ... + xs);        // 二元左折叠：(0 + x1) + x2 + ...
}

template <typename... Ts>
auto sum_binary_right(Ts... xs) {
    return (xs + ... + 0);        // 二元右折叠：x1 + (x2 + ... + 0)
}

template <typename... Ts>
auto sub_unary_left(Ts... xs) {
    return (... - xs);            // 一元左折叠：(x1 - x2) - x3
}

template <typename... Ts>
auto sub_unary_right(Ts... xs) {
    return (xs - ...);            // 一元右折叠：x1 - (x2 - x3)
}`,
      },
      {
        type: "h",
        text: "结合顺序决定结果",
      },
      {
        type: "p",
        text: "加法和乘法满足结合律，左右折叠结果相同；减法和输出运算符不满足，方向错了结果就错。一元左折叠 (... - xs) 展开为 ((x1 - x2) - x3)，一元右折叠 (xs - ...) 展开为 x1 - (x2 - x3)。空包时，一元折叠只对 &&、|| 和逗号有定义，其余形式都是非良构。二元折叠里有两个省略号，初值写在哪一侧决定折叠方向：初值在左是左折叠，初值在右是右折叠，空包时结果就是初值本身。",
      },
      {
        type: "table",
        headers: ["形式", "语法", "展开", "空包结果"],
        rows: [
          ["一元右折叠", "(pack op ...)", "E1 op (E2 op E3)", "仅 && / || / 逗号有定义"],
          ["一元左折叠", "(... op pack)", "(E1 op E2) op E3", "同上"],
          ["二元右折叠", "(pack op ... op init)", "E1 op (E2 op (E3 op init))", "init"],
          ["二元左折叠", "(init op ... op pack)", "((init op E1) op E2) op E3", "init"],
        ],
      },
      {
        type: "p",
        text: "空包的单位元值得单独记：(... && flags) 在空包时为 true，(... || flags) 为 false，逗号折叠 (expr, ...) 求值为 void()。其余一元折叠在空包时无法展开，编译器会直接报错。因此写求和时优先用带初值的二元折叠 (0 + ... + xs)，写求积用 (1 * ... * xs)，这样即使一个参数都没传，结果也是 0 或 1，而不是编译失败。若确实需要一元形式，先用 if constexpr (sizeof...(xs) > 0) 判断。",
      },
      {
        type: "code",
        title: "四个常用工具",
        code: `#include <iostream>
#include <vector>

template <typename... Ts>
auto sum(const Ts&... xs) {
    return (0 + ... + xs);
}

template <typename... Ts>
bool all_nonzero(const Ts&... xs) {
    return ((xs != 0) && ...);
}

template <typename... Ts>
void print_all(const Ts&... xs) {
    ((std::cout << xs << ' '), ...);
    std::cout << '\\n';
}

template <typename... Ts>
void push_all(std::vector<int>& out, Ts... xs) {
    (out.push_back(xs), ...);
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "一元折叠遇空包不是空操作",
        text: "(xs + ...) 在 sizeof...(xs) == 0 时无法展开，(xs * ...) 与 (xs - ...) 同样无法展开，编译器会直接报错。反过来，(std::cout << ... << xs) 是二元左折叠，std::cout 就是初值，空包时合法且什么也不打印。模板库作者必须决定空包语义：求和返回 0、求积返回 1、全真返回 true，还是直接禁止零参数。用二元折叠写初值最省事，也最少歧义。",
      },
      {
        type: "p",
        text: "折叠表达式必须整体加括号，内部每个参与运算的子表达式也常常需要额外括号。逗号折叠尤其典型：要依次调用函数，写成 (f(xs), ...)；要在每个元素后拼输出，写成 ((std::cout << xs << ' '), ...)，如果漏掉内层括号，运算符优先级会让展开结果完全变样。初值既决定空包结果，也参与每一步运算：用 0.0 做初值会让整个求和变成浮点，用 0 则保持整数。",
      },
      {
        type: "code",
        title: "短路与顺序保证",
        code: `#include <utility>

template <typename... Ts>
bool all_valid(const Ts&... xs) {
    return ((xs != 0) && ...);          // 遇到第一个 0 立即停止求值
}

template <typename... Fs>
void run_all(Fs&&... fs) {
    (std::forward<Fs>(fs)(), ...);      // 逗号折叠：从左到右依次调用
}`,
      },
      {
        type: "p",
        text: "折叠表达式在编译期展开成普通表达式，没有递归实例化，也没有运行期循环，是可变参数工具的首选。与 initializer_list 相比，它保留每个实参的原始类型，不会发生隐式统一转换；与递归模板相比，它的实例化深度是常数，编译更快；与运行期循环相比，它对异构类型同样适用。std::apply 把 tuple 拆成参数包后，也常用折叠完成遍历。C++20 的 requires 还能和折叠组合，写出 (std::integral<Ts> && ...) 这样的约束。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先问三个问题",
        text: "写折叠时先问：空包应该得到什么？结合方向会不会改变结果？每个子表达式需不需要额外括号？把 (0 + ... + xs) 当作求和模板，把 ((std::cout << xs), ...) 当作遍历模板，大多数场景都能直接套用。编译报错时先检查省略号在 pack 左边还是右边，再看括号是否成对。",
      },
    ],
    exercise: {
      title: "折叠求值器",
      brief:
        "逐行解析命令与最多四个整数，用四种折叠形式分别完成求和、求积、全真判断、存在判断、右折叠差值与逗号拼接。空包语义必须精确符合单位元。",
      requirements: [
        "第一行是整数 n（1 ≤ n ≤ 50），随后 n 行，每行格式为 op count v1 ... vcount",
        "op 为 sum、mul、all、any、diff、join 之一，count 在 0 到 4 之间，后面恰好跟 count 个整数",
        "sum 输出 sum=<总和>，空包为 0；mul 输出 mul=<乘积>，空包为 1",
        "all 输出 all=true 或 all=false，全部非零为 true，空包为 true；any 输出 any=true 或 any=false，存在非零为 true，空包为 false",
        "diff 输出 diff=<右折叠差值>，展开为 v1 - (v2 - (v3 - (v4 - 0)))，空包为 0",
        "join 输出 join=<逗号连接的整数>，空包时输出 join= 后直接换行",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

template <typename... Ts>
void emit_sum(const Ts&... xs) {
    // TODO: 用二元左折叠输出 sum=
}

template <typename... Ts>
void emit_all(const Ts&... xs) {
    // TODO: 用一元折叠与空包单位元输出 all=true/false
}

// TODO: 其余命令的 emit 辅助函数

template <typename F>
void with_args(F&& f, const std::vector<int>& values, std::size_t count) {
    // TODO: 按 count 选择 0 到 4 个实参调用 f
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::string line;
    std::getline(std::cin, line);

    // TODO: 逐行解析命令与最多 4 个整数，分派到对应的 emit 函数
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

template <typename... Ts>
void emit_sum(const Ts&... xs) {
    std::cout << "sum=" << (0 + ... + xs) << '\\n';
}

template <typename... Ts>
void emit_mul(const Ts&... xs) {
    std::cout << "mul=" << (1 * ... * xs) << '\\n';
}

template <typename... Ts>
void emit_all(const Ts&... xs) {
    std::cout << "all=" << (((xs != 0) && ...) ? "true" : "false") << '\\n';
}

template <typename... Ts>
void emit_any(const Ts&... xs) {
    std::cout << "any=" << (((xs != 0) || ...) ? "true" : "false") << '\\n';
}

template <typename... Ts>
void emit_diff(const Ts&... xs) {
    std::cout << "diff=" << (xs - ... - 0) << '\\n';
}

template <typename... Ts>
void emit_join(const Ts&... xs) {
    std::cout << "join=";
    bool first = true;
    ((std::cout << (first ? "" : ",") << xs, first = false), ...);
    std::cout << '\\n';
}

template <typename F>
void with_args(F&& f, const std::vector<int>& values, std::size_t count) {
    switch (count) {
        case 0: f(); break;
        case 1: f(values[0]); break;
        case 2: f(values[0], values[1]); break;
        case 3: f(values[0], values[1], values[2]); break;
        case 4: f(values[0], values[1], values[2], values[3]); break;
        default: break;
    }
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::string line;
    std::getline(std::cin, line);

    for (int i = 0; i < n; ++i) {
        std::getline(std::cin, line);
        std::istringstream input(line);

        std::string op;
        std::size_t count = 0;
        input >> op >> count;

        std::vector<int> values;
        int value = 0;
        while (values.size() < count && (input >> value)) {
            values.push_back(value);
        }
        count = values.size();

        if (op == "sum") {
            with_args([](const auto&... xs) { emit_sum(xs...); }, values, count);
        } else if (op == "mul") {
            with_args([](const auto&... xs) { emit_mul(xs...); }, values, count);
        } else if (op == "all") {
            with_args([](const auto&... xs) { emit_all(xs...); }, values, count);
        } else if (op == "any") {
            with_args([](const auto&... xs) { emit_any(xs...); }, values, count);
        } else if (op == "diff") {
            with_args([](const auto&... xs) { emit_diff(xs...); }, values, count);
        } else if (op == "join") {
            with_args([](const auto&... xs) { emit_join(xs...); }, values, count);
        }
    }
    return 0;
}`,
      hint: "求和用 (0 + ... + xs)，求积用 (1 * ... * xs)，全真与存在用 (... && cond) 与 (... || cond)，它们对空包分别给出 true 与 false。diff 写成 (xs - ... - 0) 才是右折叠且空包为 0。join 的逗号折叠要把输出与状态更新包成一对括号，再整体折叠。",
      success: "你已经能从零写出四种折叠，并且把空包语义纳入设计。可变参数代码不再依赖递归终止条件，展开顺序与单位元都在你的控制之中。",
      tests: [
        {
          name: "基础求和与求积",
          stdin: "2\nsum 3 1 2 3\nmul 3 2 3 4\n",
          expected: "sum=6\nmul=24\n",
        },
        {
          name: "全真与存在",
          stdin: "2\nall 3 1 2 0\nany 3 0 0 5\n",
          expected: "all=false\nany=true\n",
        },
        {
          name: "单元素与负积",
          stdin: "2\nsum 1 -5\nmul 2 -2 3\n",
          expected: "sum=-5\nmul=-6\n",
        },
        {
          name: "综合：右折叠差值、逗号拼接与空包",
          stdin: "4\ndiff 4 10 2 3 1\njoin 3 7 8 9\nsum 0\nall 0\n",
          expected: "diff=10\njoin=7,8,9\nsum=0\nall=true\n",
        },
        {
          name: "综合：空包单位元与负数",
          stdin: "3\nany 4 -1 0 2 3\nmul 0\njoin 0\n",
          expected: "any=true\nmul=1\njoin=\n",
        },
      ],
    },
    quiz: [
      {
        q: "表达式 (xs - ...) 在 xs 为 {10, 2, 3} 时求值结果是多少？",
        options: ["5", "11", "9", "4"],
        answer: 1,
        explanation:
          "这是没有初值的一元右折叠，展开为 10 - (2 - 3) = 10 - (-1) = 11。若写成 (... - xs) 才是左折叠 ((10 - 2) - 3) = 5。",
      },
      {
        q: "空参数包时，下面哪个一元折叠是合法的？",
        options: ["(xs + ...)", "(xs * ...)", "((xs != 0) && ...)", "(xs - ...)"],
        answer: 2,
        explanation:
          "标准只为 &&、|| 和逗号定义了空包一元折叠，其中 && 得到 true、|| 得到 false、逗号得到 void()。其余运算符在空包时无法展开，属于非良构。",
      },
    ],
    interview: [
      {
        q: "为什么空包时一元折叠 (xs + ...) 编译失败，而 (... && flags) 可以？",
        a: "标准对空包一元折叠只规定了三种单位元：&& 得到 true，|| 得到 false，逗号得到 void()。加法没有公认的单位元，编译器无法凭空构造一个值，所以语法上直接禁止。需要零参数也成立时，应改用二元折叠给出初值，例如 (0 + ... + xs) 或 (true && ... && flags)，或者先用 if constexpr (sizeof...(xs) > 0) 判断。",
      },
      {
        q: "折叠表达式相比递归模板和 initializer_list 有什么优势？",
        a: "折叠在编译期展开成一条表达式链，实例化深度是常数，编译期开销远小于逐层递归；它保留每个实参的原始类型，不像 initializer_list 那样把所有元素统一成同一类型并产生额外副本；它对异构类型同样适用，还能利用 && 与 || 的短路以及逗号折叠的从左到右顺序保证。代价是语法对括号和省略号位置敏感，错误信息有时不如普通函数直观。",
      },
    ],
  },
];
