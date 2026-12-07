// Native Lab · 现代 C++ 扩建 F 卷
// 资源与泛型模块补充三节：类型特征、范围算法与策略设计。
// 与 modern.js 共用同一套 schema：objectives / concepts / exercise（含 5 条测试）/ deepDive / quiz / interview。
// 所有练习均为纯 C++20、确定性 stdin/stdout，只依赖标准库。

export const MODERN_LAB_PLUS2_F_LESSONS = [
  {
    id: "type-traits",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M16 / 类型特征",
    title: "类型特征：把类型问题变成常量表达式",
    subtitle: "is_integral_v、conditional_t 与 if constexpr：让同一份代码按类型走不同分支，且不留运行期成本。",
    difficulty: 3,
    minutes: 32,
    tags: ["type_traits", "conditional_t", "if constexpr", "static_assert", "编译期"],
    objectives: [
      "用 std::is_integral_v、std::is_signed_v 等特征在编译期判断类型属性",
      "用 std::conditional_t 选出累加器类型，避免窄化与溢出",
      "用 if constexpr 与 static_assert 把类型约束写进接口",
    ],
    concepts: [
      {
        type: "p",
        text: "类型特征是标准库提供的一组编译期谓词与变换：它们不产生运行期代码，只把类型的属性变成常量表达式。std::is_integral_v<int> 是 true，std::is_integral_v<double> 是 false，结果是 bool 常量，可以出现在 static_assert、if constexpr、模板实参与数组长度里。_v 后缀等价于 ::value，_t 后缀等价于 typename ::type，写起来更短。",
      },
      {
        type: "table",
        headers: ["特征", "回答的问题", "典型用途"],
        rows: [
          ["std::is_integral_v<T>", "T 是不是整型", "决定整数累加与整数输出"],
          ["std::is_floating_point_v<T>", "T 是不是浮点", "决定是否输出小数格式"],
          ["std::is_signed_v<T>", "T 是否带符号", "负数处理与边界判断"],
          ["std::is_arithmetic_v<T>", "T 是整型或浮点", "约束模板参数"],
          ["std::conditional_t<B, X, Y>", "按布尔值选一个类型", "选择累加器类型"],
          ["std::is_same_v<A, B>", "两个类型是否完全相同", "检查别名选择的结果"],
          ["std::remove_cv_t<T>", "去掉 const 与 volatile", "归一化类型后再判断"],
          ["std::is_convertible_v<From, To>", "能否隐式转换", "约束接口的输入类型"],
        ],
      },
      {
        type: "h",
        text: "conditional_t：在编译期选一个类型",
      },
      {
        type: "code",
        title: "用条件类型选择累加器",
        code: `template <typename T>
using Accumulator = std::conditional_t<std::is_integral_v<T>, long long, double>;

Accumulator<int> a = 0;        // long long
Accumulator<double> b = 0.0;   // double

static_assert(std::is_same_v<Accumulator<int>, long long>);
static_assert(std::is_same_v<Accumulator<double>, double>);`,
      },
      {
        type: "p",
        text: "conditional_t 只负责在两种类型之间做选择，它不会让非法代码消失。两个候选类型本身都必须合法，只是不会被实例化。如果某个分支只有在特定 T 下才成立，例如调用 T::size() 或 T::begin()，就必须用 if constexpr；指望条件类型跳过检查只会得到一个更难读的编译错误。",
      },
      {
        type: "h",
        text: "if constexpr：按类型分派",
      },
      {
        type: "code",
        title: "同一函数，两套输出格式",
        code: `template <typename T>
void print_value(T value) {
    if constexpr (std::is_integral_v<T>) {
        std::cout << value << '\\n';
    } else {
        std::cout << std::fixed << std::setprecision(2) << value << '\\n';
    }
}

print_value(42);      // 42
print_value(3.5);     // 3.50`,
      },
      {
        type: "p",
        text: "if constexpr 的条件必须是常量表达式，编译器在实例化模板时直接丢弃不成立的分支。丢弃的分支仍然要能通过语法检查，只是不会实例化其中的依赖代码，所以浮点分支里出现 std::setprecision 不会影响整型实例化。需要注意的是，在非模板上下文中两个分支都会被完整检查，if constexpr 此时只是一次普通的编译期选择，不能用来屏蔽类型错误。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别用特征替代接口约束",
        text: "is_same_v 链可以完成类型分派，但它把「支持哪些类型」藏进了函数体：调用方传错类型时，错误出现在函数内部的某一行，而不是声明处。接口需要承诺可接受类型时，用 concept 更合适，它参与重载解析，错误信息也直接指出哪个约束不满足。",
      },
      {
        type: "h",
        text: "把契约写进接口",
      },
      {
        type: "code",
        title: "concept 比 static_assert 更早报错",
        code: `template <typename T>
concept Numeric = std::is_arithmetic_v<T>;

template <Numeric T>
T twice(T value) { return value * 2; }

static_assert(Numeric<int>);
// twice("text");   // 编译错误：const char* 不满足 Numeric`,
      },
      {
        type: "p",
        text: "特征之间有包含关系：is_arithmetic 等价于 is_integral 或 is_floating_point；is_signed 对无符号整型为 false，对浮点为 true；is_convertible 只看能否隐式转换，不看是否安全，int 转 double 与 double 转 int 都是 true，尽管后者会截断。写约束时优先选择语义最窄的那个特征，让编译器替你排除掉不该接受的类型。",
      },
      {
        type: "table",
        headers: ["工具", "解决什么", "什么时候用"],
        rows: [
          ["type traits", "读取或变换类型属性", "需要在编译期知道类型信息"],
          ["if constexpr", "按类型选择代码路径", "同一函数对不同类型有不同实现"],
          ["concept", "声明可接受的类型集合", "接口需要对调用方作出承诺"],
          ["static_assert", "在编译期断言", "检查实现内部假设并给出明确信息"],
        ],
      },
    ],
    exercise: {
      title: "用类型特征生成数值报告",
      brief:
        "写一个函数模板 report，对 int、long long、double 三种类型生成同一份八行报告。报告里的累加器类型、输出格式与负号处理都必须由类型特征在编译期决定。",
      requirements: [
        "用 std::conditional_t<std::is_integral_v<T>, long long, double> 定义 Accumulator，并用 static_assert(std::is_arithmetic_v<T>) 守住入口",
        "type_name 用 if constexpr 区分 int、long long 与 double，其余类型返回 other",
        "整型直接输出 sum、min、max；浮点固定两位小数输出",
        "n 为 0 时输出 sum=0、min=none、max=none，count 仍为 0",
        "输出固定八行，顺序为 type、category、signed、accumulator、sum、min、max、count",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <type_traits>
#include <vector>

template <typename T>
const char* type_name() {
    // TODO: 用 if constexpr 返回 int / long long / double
    return "other";
}

template <typename T>
void report(const std::vector<T>& values) {
    static_assert(std::is_arithmetic_v<T>, "report 只接受算术类型");

    // TODO: 用 conditional_t 让整型累加在 long long 上完成
    using Accumulator = T;
    Accumulator sum{};
    for (const T value : values) {
        sum += value;
    }

    std::cout << "type=" << type_name<T>() << '\\n';
    std::cout << "category="
              << (std::is_integral_v<T> ? "integral" : "floating") << '\\n';
    std::cout << "signed=" << (std::is_signed_v<T> ? "yes" : "no") << '\\n';
    std::cout << "accumulator="
              << (std::is_same_v<Accumulator, long long> ? "long long" : "double")
              << '\\n';

    if (values.empty()) {
        // TODO: 浮点分支要固定两位小数
        std::cout << "sum=" << sum << '\\n';
        std::cout << "min=none\\n";
        std::cout << "max=none\\n";
    } else {
        const auto [min_it, max_it] =
            std::minmax_element(values.begin(), values.end());
        // TODO: 浮点分支要固定两位小数
        std::cout << "sum=" << sum << '\\n';
        std::cout << "min=" << *min_it << '\\n';
        std::cout << "max=" << *max_it << '\\n';
    }
    std::cout << "count=" << values.size() << '\\n';
}

template <typename T>
void read_and_report(int n) {
    std::vector<T> values(static_cast<std::size_t>(n));
    for (T& value : values) {
        std::cin >> value;
    }
    report(values);
}

int main() {
    char tag = 'i';
    int n = 0;
    if (!(std::cin >> tag >> n)) return 0;

    if (tag == 'l') {
        read_and_report<long long>(n);
    } else if (tag == 'd') {
        read_and_report<double>(n);
    } else {
        read_and_report<int>(n);
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iomanip>
#include <iostream>
#include <type_traits>
#include <vector>

template <typename T>
const char* type_name() {
    if constexpr (std::is_same_v<T, int>) {
        return "int";
    } else if constexpr (std::is_same_v<T, long long>) {
        return "long long";
    } else if constexpr (std::is_same_v<T, double>) {
        return "double";
    } else {
        return "other";
    }
}

template <typename T>
void report(const std::vector<T>& values) {
    static_assert(std::is_arithmetic_v<T>, "report 只接受算术类型");

    using Accumulator =
        std::conditional_t<std::is_integral_v<T>, long long, double>;

    Accumulator sum{};
    for (const T value : values) {
        sum += static_cast<Accumulator>(value);
    }

    std::cout << "type=" << type_name<T>() << '\\n';
    std::cout << "category="
              << (std::is_integral_v<T> ? "integral" : "floating") << '\\n';
    std::cout << "signed=" << (std::is_signed_v<T> ? "yes" : "no") << '\\n';
    std::cout << "accumulator="
              << (std::is_same_v<Accumulator, long long> ? "long long" : "double")
              << '\\n';

    if constexpr (std::is_integral_v<T>) {
        std::cout << "sum=" << sum << '\\n';
        if (values.empty()) {
            std::cout << "min=none\\n";
            std::cout << "max=none\\n";
        } else {
            const auto [min_it, max_it] =
                std::minmax_element(values.begin(), values.end());
            std::cout << "min=" << *min_it << '\\n';
            std::cout << "max=" << *max_it << '\\n';
        }
    } else {
        std::cout << std::fixed << std::setprecision(2);
        std::cout << "sum=" << sum << '\\n';
        if (values.empty()) {
            std::cout << "min=none\\n";
            std::cout << "max=none\\n";
        } else {
            const auto [min_it, max_it] =
                std::minmax_element(values.begin(), values.end());
            std::cout << "min=" << *min_it << '\\n';
            std::cout << "max=" << *max_it << '\\n';
        }
    }
    std::cout << "count=" << values.size() << '\\n';
}

template <typename T>
void read_and_report(int n) {
    std::vector<T> values(static_cast<std::size_t>(n));
    for (T& value : values) {
        std::cin >> value;
    }
    report(values);
}

int main() {
    char tag = 'i';
    int n = 0;
    if (!(std::cin >> tag >> n)) return 0;

    if (tag == 'l') {
        read_and_report<long long>(n);
    } else if (tag == 'd') {
        read_and_report<double>(n);
    } else {
        read_and_report<int>(n);
    }
    return 0;
}`,
      hint:
        "先用 conditional_t 把 Accumulator 定成 long long 或 double，再让 sum 用它声明；否则 int 版本累加几个大值就会溢出。if constexpr 要按 is_integral_v 分成两个分支，浮点分支先设置 fixed 与 setprecision(2)，再输出。空输入时 minmax_element 返回的是 end，不能直接解引用，必须先判断 values.empty()。",
      success:
        "你没有为三种类型各写一份函数，而是让编译器在实例化时替你选类型、选格式、选分支。类型特征的价值就在这里：同一份源码，三种布局，零运行期判断。",
      tests: [
        {
          name: "int 基础统计",
          stdin: "i 4\n3 -2 7 0\n",
          expected:
            "type=int\ncategory=integral\nsigned=yes\naccumulator=long long\nsum=8\nmin=-2\nmax=7\ncount=4\n",
        },
        {
          name: "double 固定两位小数",
          stdin: "d 3\n1.5 2.25 -0.75\n",
          expected:
            "type=double\ncategory=floating\nsigned=yes\naccumulator=double\nsum=3.00\nmin=-0.75\nmax=2.25\ncount=3\n",
        },
        {
          name: "空输入仍然保留类型信息",
          stdin: "l 0\n",
          expected:
            "type=long long\ncategory=integral\nsigned=yes\naccumulator=long long\nsum=0\nmin=none\nmax=none\ncount=0\n",
        },
        {
          name: "综合：int 极值累加不溢出",
          stdin: "i 4\n2147483647 2147483647 1 -2147483648\n",
          expected:
            "type=int\ncategory=integral\nsigned=yes\naccumulator=long long\nsum=2147483647\nmin=-2147483648\nmax=2147483647\ncount=4\n",
        },
        {
          name: "综合：long long 上下界与符号",
          stdin: "l 5\n9223372036854775807 -9223372036854775808 1 0 -1\n",
          expected:
            "type=long long\ncategory=integral\nsigned=yes\naccumulator=long long\nsum=-1\nmin=-9223372036854775808\nmax=9223372036854775807\ncount=5\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "特征是怎么写出来的",
      },
      {
        type: "p",
        text: "标准库的 is_integral 不是魔法：它要么交给编译器内建（例如 __is_integral），要么由主模板加一组偏特化实现。自己写 trait 的标准形状是：主模板给默认结果，偏特化覆盖特例。例如检测某个类型是否带 value_type，就让主模板继承 false_type，再写一个在 typename T::value_type 合法时继承 true_type 的偏特化。偏特化失败属于 SFINAE，匹配不上只会退回主模板，不会报错。",
      },
      {
        type: "code",
        title: "二十行实现一个 has_value_type",
        code: `template <typename T, typename = void>
struct has_value_type : std::false_type {};

template <typename T>
struct has_value_type<T, std::void_t<typename T::value_type>>
    : std::true_type {};

static_assert(has_value_type<std::vector<int>>::value);
static_assert(!has_value_type<int>::value);`,
      },
    ],
    quiz: [
      {
        q: "当 T 为 float 时，using A = std::conditional_t<std::is_integral_v<T>, long long, double>; 得到的 A 是什么类型？",
        options: [
          "long long，因为整型分支排在前面",
          "double，因为 is_integral_v<float> 为 false",
          "float，因为 conditional_t 会保留原类型",
          "编译错误，float 不在两个候选类型中",
        ],
        answer: 1,
        explanation:
          "conditional_t 只看第一个模板实参的真假：float 不是整型，所以选择第二个类型 double。conditional_t 不要求 T 出现在候选类型里，它只做一次二选一。",
      },
      {
        q: "if constexpr 与普通 if 的关键区别是什么？",
        options: [
          "if constexpr 的条件必须是运行期常量",
          "在模板中，if constexpr 被丢弃的分支不会实例化，普通 if 的两个分支都会编译",
          "if constexpr 只能写在函数模板里，不能写在类模板里",
          "if constexpr 在运行期仍然需要判断一次条件",
        ],
        answer: 1,
        explanation:
          "if constexpr 的条件在编译期求值，模板实例化时直接丢弃不成立的分支，因此该分支里的依赖代码不会被实例化。普通 if 的两个分支都必须编译通过，只是运行期不执行其中一支。",
      },
    ],
    interview: [
      {
        q: "请解释 std::is_integral_v 这类特征为什么能在编译期得到结果，并说明 ::value、_v、_t 三者的关系。",
        a: "类型特征本质是类模板，结果放在静态成员 value 或嵌套类型 type 里。标准库用编译器内建或偏特化在模板实例化时求值，编译器把结果当作常量表达式，所以能用于 static_assert、模板实参与数组长度。::value 是原始接口；_v 是 inline constexpr bool 变量模板，_t 是 typename ::type 的别名模板，两者都是语法糖，分别从 C++17 与 C++14 起可用。自定义特征时保持同样的三层接口，调用方就能按习惯书写。",
      },
      {
        q: "什么时候用 concept 约束模板参数，什么时候用 static_assert？两者能同时用吗？",
        a: "concept 是接口的一部分，参与重载解析与偏序：调用方在候选阶段就知道哪个约束不满足，多个重载也能按约束强弱排序。static_assert 写在函数体或类体里，只有模板被选中并实例化之后才触发，适合检查实现内部假设，例如某个类型必须可平凡复制、某个 sizeof 必须等于预期。两者可以并存：concept 收窄入口，static_assert 守住内部不变量。只写 static_assert 的缺点是错误来得晚，且无法参与重载选择。",
      },
    ],
  },
  {
    id: "range-algorithms",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M17 / 范围算法",
    title: "ranges：把算法写成一条管道",
    subtitle: "filter、transform、drop、take 都是惰性视图：只有真正消费时，数据才开始流动。",
    difficulty: 3,
    minutes: 34,
    tags: ["ranges", "views", "惰性求值", "管道", "算法"],
    objectives: [
      "用 std::views 组合 filter、transform、drop 与 take 构建惰性管道",
      "说清视图不拥有元素带来的生命周期约束与悬垂风险",
      "用 ranges 算法替代手写循环，并理解迭代器类别对算法的限制",
    ],
    concepts: [
      {
        type: "p",
        text: "ranges 把「容器加一对迭代器」升级成「一个 range 对象」。std::ranges::sort(values) 直接接收容器，std::views::filter 接收一个 range 并返回另一个 range。视图（view）是轻量、不拥有元素的 range：复制一个视图只复制几个指针和谓词状态，不复制任何元素。管道的写法因此从「先建中间容器」变成了「先描述处理步骤」。",
      },
      {
        type: "code",
        title: "四步管道，一行写完",
        code: `std::vector<int> values{1, -2, 3, -4, 5, 6};

auto squares = values
    | std::views::filter([](int v) { return v > 0; })
    | std::views::transform([](int v) { return v * v; })
    | std::views::drop(1)
    | std::views::take(2);

for (int v : squares) {
    std::cout << v << ' ';   // 9 25
}`,
      },
      {
        type: "p",
        text: "管道构造时不会遍历任何元素。真正的遍历发生在 for 循环开始之后：take 每要一个元素，就向 drop 要一个；drop 跳过第一个，再向 transform 要一个；transform 从 filter 取一个满足条件的原值，平方后返回。take 拿满两个元素就停止，源容器后面的元素根本不会被访问。这既是性能优势，也是调试困难的原因：断点只在消费时命中，构造管道的那一行什么都不会发生。",
      },
      {
        type: "h",
        text: "视图不拥有元素",
      },
      {
        type: "code",
        title: "返回一个指向局部的视图",
        code: `auto make_view() {
    std::vector<int> local{1, 2, 3};
    return local | std::views::filter([](int v) { return v > 1; });
}   // local 在这里销毁，返回的视图持有的迭代器已经悬垂`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "临时容器加视图等于悬垂",
        text: "把临时 vector 直接接进管道，视图保存的是指向临时对象的迭代器，语句结束临时对象销毁，之后遍历就是未定义行为。auto view = std::vector<int>{1, 2, 3} | std::views::transform(f); 这一行能编译，运行期却可能读到垃圾。先把容器存进具名变量，再建视图；函数要返回处理结果时，返回容器，而不是返回指向局部的视图。",
      },
      {
        type: "h",
        text: "常用视图与它们的成本",
      },
      {
        type: "table",
        headers: ["视图", "作用", "是否复制元素", "典型用途"],
        rows: [
          ["filter", "只保留满足谓词的元素", "否", "剔除不合格样本"],
          ["transform", "逐元素做一次变换", "否", "单位换算、平方"],
          ["drop", "跳过前 n 个元素", "否", "去掉表头或预热数据"],
          ["take", "只取前 n 个元素", "否", "裁剪 Top-K 的输入"],
          ["reverse", "反向遍历", "否", "倒序输出"],
          ["iota", "生成等差序列", "否，按需生成值", "下标序列"],
          ["join", "把嵌套 range 展平", "否", "拼接多段数据"],
        ],
      },
      {
        type: "p",
        text: "ranges 算法同样值得替换手写循环。std::ranges::sort(values, std::greater<>{}) 直接对容器降序排序；std::ranges::count_if、std::ranges::find、std::ranges::copy 都接收 range，不必再写 begin 与 end。它们还多了一个投影（projection）参数：std::ranges::sort(people, {}, &Person::age) 直接按成员排序，不用 lambda。约束也更严格：sort 要求 random_access_range 与 sortable，类型不满足时错误发生在调用点，而不是算法内部。",
      },
      {
        type: "code",
        title: "投影排序与物化",
        code: `struct Item {
    std::string name;
    int price = 0;
};

std::vector<Item> items{{"a", 30}, {"b", 10}, {"c", 20}};
std::ranges::sort(items, {}, &Item::price);   // 按 price 升序

std::vector<long long> out;
std::ranges::copy(
    items | std::views::transform([](const Item& item) {
        return static_cast<long long>(item.price);
    }),
    std::back_inserter(out));`,
      },
      {
        type: "p",
        text: "迭代器类别决定了一个视图还能接什么算法。filter 之后不再是随机访问，不能直接 ranges::sort；take 在底层是随机访问且 sized 时保留随机访问。需要排序、去重或反复扫描时，先把视图物化成 vector，再对容器调用算法。C++20 没有 ranges::to（那是 C++23 才有的设施），标准做法是 ranges::copy 到 back_inserter，或者写一个 range-for 逐个 push_back。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "管道不是越长越好",
        text: "每个视图都会给迭代器加一层包装。深层管道在小数据上可能比一个手写循环更慢，也更难调试：断点落在哪一层、谓词被调用了几次，都不直观。视图适合表达「筛选、变换、截断」这类意图清晰的处理；涉及多次遍历、需要随机访问或需要缓存中间结果时，物化成容器更合适。性能敏感处先测量，再决定要不要展开管道。",
      },
      {
        type: "p",
        text: "接口设计上，接收 range 的函数可以写成 template <std::ranges::range R> void handle(R&& range)，这样容器与视图都能传入，也不会发生复制。需要保存或返回时优先返回容器：视图只在底层是借用范围（span、string_view、iota）时才能安全地脱离原对象存在。把「谁拥有数据、谁只借用数据」写清楚，比记住多少种视图更重要。",
      },
    ],
    exercise: {
      title: "用 ranges 管道做平方筛选",
      brief:
        "读入 n 个整数与截断长度 k，把正数平方后跳过前两个、取前 k 个，再降序排序去重，输出统计结果。整条处理链必须用 views 组合完成。",
      requirements: [
        "用 views::filter 保留正数、views::transform 求平方、views::drop(2) 与 views::take(k) 组成管道",
        "用 ranges::copy 或 range-for 把管道物化到 std::vector<long long>，不得边遍历边修改源容器",
        "降序排序后去重，依次输出 count、values、sum、max、min 五行",
        "空结果输出 count=0、values=、sum=0、max=none、min=none",
        "平方必须用 long long 计算，输入 100000 时结果必须是 10000000000",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <functional>
#include <iostream>
#include <iterator>
#include <ranges>
#include <vector>

int main() {
    int n = 0;
    int k = 0;
    if (!(std::cin >> n >> k)) return 0;

    std::vector<int> values(static_cast<std::size_t>(n));
    for (int& value : values) {
        std::cin >> value;
    }

    // TODO: 接上 transform、drop(2) 与 take(k)
    auto pipeline = values
        | std::views::filter([](int value) { return value > 0; });

    // TODO: 物化到 std::vector<long long>
    std::vector<long long> out;
    for (int value : pipeline) {
        out.push_back(value);
    }

    // TODO: 改为降序排序并去重
    std::ranges::sort(out);

    long long sum = 0;
    for (long long value : out) {
        sum += value;
    }

    std::cout << "count=" << out.size() << '\\n';
    std::cout << "values=";
    for (std::size_t i = 0; i < out.size(); ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << out[i];
    }
    std::cout << '\\n';

    // TODO: 输出 sum、max、min，空结果时 max 与 min 输出 none
    std::cout << "sum=" << sum << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <functional>
#include <iostream>
#include <iterator>
#include <ranges>
#include <vector>

int main() {
    int n = 0;
    int k = 0;
    if (!(std::cin >> n >> k)) return 0;

    std::vector<int> values(static_cast<std::size_t>(n));
    for (int& value : values) {
        std::cin >> value;
    }

    auto pipeline = values
        | std::views::filter([](int value) { return value > 0; })
        | std::views::transform([](int value) {
              return static_cast<long long>(value) * value;
          })
        | std::views::drop(2)
        | std::views::take(k);

    std::vector<long long> out;
    std::ranges::copy(pipeline, std::back_inserter(out));

    std::ranges::sort(out, std::greater<>{});
    const auto last = std::unique(out.begin(), out.end());
    out.erase(last, out.end());

    long long sum = 0;
    for (long long value : out) {
        sum += value;
    }

    std::cout << "count=" << out.size() << '\\n';
    std::cout << "values=";
    for (std::size_t i = 0; i < out.size(); ++i) {
        if (i != 0) std::cout << ' ';
        std::cout << out[i];
    }
    std::cout << '\\n';
    std::cout << "sum=" << sum << '\\n';

    if (out.empty()) {
        std::cout << "max=none\\n";
        std::cout << "min=none\\n";
    } else {
        std::cout << "max=" << out.front() << '\\n';
        std::cout << "min=" << out.back() << '\\n';
    }
    return 0;
}`,
      hint:
        "管道要从 filter 接着往下写，transform 里的平方先把 int 转成 long long 再乘，否则 100000 的平方会溢出。drop 与 take 接收的是元素个数，不是下标；take(k) 在剩余元素不足时只取到多少算多少。物化之后先 sort 降序，再用 std::unique 去重，别忘了 erase 掉尾部的无效区间。",
      success:
        "你写的是一条描述，而不是一串循环：过滤、变换、跳过、截断各自独立，组合起来才产生数据流。ranges 让「做什么」和「怎么遍历」分开，代价只是要记住视图不拥有元素。",
      tests: [
        {
          name: "基础管道与截断",
          stdin: "6 3\n1 -2 3 -4 5 6\n",
          expected: "count=2\nvalues=36 25\nsum=61\nmax=36\nmin=25\n",
        },
        {
          name: "k 超过剩余元素",
          stdin: "4 10\n2 -1 3 4\n",
          expected: "count=1\nvalues=16\nsum=16\nmax=16\nmin=16\n",
        },
        {
          name: "全部被过滤为空结果",
          stdin: "4 2\n-1 0 -2 0\n",
          expected: "count=0\nvalues=\nsum=0\nmax=none\nmin=none\n",
        },
        {
          name: "综合：大值平方与多元素排序",
          stdin: "6 4\n100000 46340 50000 1 2 3\n",
          expected:
            "count=4\nvalues=2500000000 9 4 1\nsum=2500000014\nmax=2500000000\nmin=1\n",
        },
        {
          name: "综合：重复平方值与负数混合",
          stdin: "8 5\n5 5 -5 5 0 25 4 25\n",
          expected: "count=3\nvalues=625 25 16\nsum=666\nmax=625\nmin=16\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "borrowed_range：让返回视图变得安全",
      },
      {
        type: "p",
        text: "标准库用 std::ranges::borrowed_range 标记「迭代器不依赖 range 对象生命周期」的类型，例如 std::span、std::string_view 与 views::iota。对右值且不满足 borrowed_range 的对象调用 std::ranges::begin 会命中删除重载，在编译期就被拒绝。这条规则把「返回局部容器的视图」从运行期未定义行为提前成了编译错误。自己写视图或写返回视图的函数时，先确认底层数据是不是借用范围。",
      },
      {
        type: "code",
        title: "借用范围可以安全脱离原对象",
        code: `std::span<const int> view_of(const std::vector<int>& values) {
    return std::span<const int>(values);   // 迭代器只依赖 values 的生命周期
}

auto numbers() {
    return std::views::iota(0, 10);        // iota_view 是 borrowed_range
}

for (int value : numbers()) {
    std::cout << value << ' ';
}`,
      },
    ],
    quiz: [
      {
        q: "把临时 std::vector 直接接进 views 管道，最容易出什么问题？",
        options: [
          "编译错误，因为 views 不能接收临时对象",
          "视图保存了指向已销毁容器的迭代器，遍历时是未定义行为",
          "视图会复制整个容器，导致性能下降",
          "临时对象的生命周期会被视图自动延长",
        ],
        answer: 1,
        explanation:
          "视图不拥有元素，只保存迭代器与谓词。临时容器在完整表达式结束时销毁，视图仍然持有指向它的迭代器，之后遍历就是悬垂访问。正确做法是先把容器放进具名变量，再构建视图。",
      },
      {
        q: "filter 之后的视图通常不能直接传给 std::ranges::sort，原因是什么？",
        options: [
          "filter_view 不满足 random_access_range",
          "filter_view 会复制元素，导致排序无效",
          "sort 只接受容器，不接受任何视图",
          "filter 之后元素不再可比较",
        ],
        answer: 0,
        explanation:
          "filter_view 的迭代器在底层是双向迭代器时也只能到 bidirectional，不满足 sort 要求的 random_access_range。先物化成 vector，再对容器排序；或者改用不需要随机访问的算法。",
      },
    ],
    interview: [
      {
        q: "std::views::filter 与手写 for 循环相比，性能上如何权衡？",
        a: "视图是惰性的，过滤与后续变换在一次遍历内完成，不分配中间容器，也不会访问被 take 截断之后的元素。但每个元素都要经过一层迭代器包装，谓词调用与递增操作可能不如手写循环紧凑，编译器也未必能把多层视图完全摊平，热点路径上通常更难向量化。数据量大且确实在热点时，把 filter 与 transform 合并成一个手写循环，或者物化后对连续内存调用算法，往往更快。视图的价值首先是可读性与组合能力，不是保证更快；要不要展开管道应该由测量决定。",
      },
      {
        q: "ranges 的 view 与 container 在所有权上有什么区别？函数接口应该怎么选？",
        a: "容器拥有元素，复制容器会复制元素；视图不拥有元素，只保存迭代器与函数对象，复制廉价，但要求底层数据活得比视图更久。接口参数写成 template <std::ranges::range R> void handle(R&& range) 可以同时接受容器与视图，也不会复制。需要存储或返回时优先返回容器；返回视图只在其底层是 borrowed_range（span、string_view、iota）时安全。跨越所有权边界时按值返回容器或用智能指针，而不是返回指向局部的视图。",
      },
    ],
  },
  {
    id: "policy-design",
    trackId: "modern",
    module: "资源与泛型",
    order: 0,
    chapter: "M18 / 策略设计",
    title: "策略设计：把可变行为做成模板参数",
    subtitle: "同一套骨架，换一个策略类型就换一种语义：编译期绑定，运行期没有一次间接调用。",
    difficulty: 3,
    minutes: 36,
    tags: ["policy", "模板", "组合", "EBO", "编译期"],
    objectives: [
      "把可变行为抽成只有静态接口的策略类，并通过模板参数注入",
      "用多个策略维度组合出不同语义，同时让核心算法只保留一份",
      "判断何时用编译期策略、何时退回运行期策略，并说清两边的成本",
    ],
    concepts: [
      {
        type: "p",
        text: "策略设计（policy-based design）把类中可变的行为抽成一个独立的小类型，再用模板参数注入。它与继承的区别在于绑定时机：虚函数在运行期查表，策略在编译期就确定了类型，调用通常能内联，对象也不需要虚表指针。标准库到处是这种思路：std::allocator 决定内存从哪来，std::char_traits 决定字符怎么比较，std::hash 决定哈希怎么算，它们都以模板参数的形式出现，而不是虚接口。",
      },
      {
        type: "code",
        title: "最小的策略：一个比较器",
        code: `struct Ascending {
    static bool before(long long a, long long b) { return a < b; }
};

struct Descending {
    static bool before(long long a, long long b) { return a > b; }
};

template <typename Order>
void sort_values(std::vector<long long>& values) {
    std::stable_sort(values.begin(), values.end(), Order::before);
}

sort_values<Ascending>(values);
sort_values<Descending>(values);`,
      },
      {
        type: "h",
        text: "策略约定的是语法，不是继承",
      },
      {
        type: "p",
        text: "策略只需要提供算法用到的成员，例如静态函数 before 或 apply。这种隐式接口由编译器在使用点检查：名字写错或签名不匹配，错误会出现在实例化处，而不是策略定义处。为了让契约显式化，可以给策略加 concept，把「必须提供什么」写成一个可检查的约束。这样调用方在重载解析阶段就能得到清晰的失败信息，而不是在函数体深处看到一串模板报错。",
      },
      {
        type: "code",
        title: "用 concept 描述策略契约",
        code: `template <typename T>
concept OrderPolicy = requires(T, long long a, long long b) {
    { T::before(a, b) } -> std::convertible_to<bool>;
};

template <OrderPolicy Order>
void sort_values(std::vector<long long>& values) {
    std::stable_sort(values.begin(), values.end(), Order::before);
}`,
      },
      {
        type: "h",
        text: "多个维度组合",
      },
      {
        type: "p",
        text: "一个类模板可以同时接收多个策略，每个维度只替换一小块行为，算法骨架保持一份。组合在编译期完成：Counter<Saturate, Trace> 与 Counter<Wrap, Quiet> 是两个完全独立的类型，各自生成一份代码。维度越多，实例化组合按乘积增长，编译时间与二进制体积都会上涨，这是编译期策略最真实的成本。",
      },
      {
        type: "code",
        title: "两个维度的策略骨架",
        code: `struct Step {
    long long value;
    bool adjusted;
};

template <typename Overflow, typename Log>
class Counter {
public:
    void add(long long delta) {
        const Step step = Overflow::apply(value_, delta, cap_);
        value_ = step.value;
        if (step.adjusted) ++adjusted_;
        Log::on_step(++steps_, delta, value_);
    }

private:
    long long cap_ = 0;
    long long value_ = 0;
    int adjusted_ = 0;
    int steps_ = 0;
};`,
      },
      {
        type: "table",
        headers: ["维度", "编译期策略（模板参数）", "运行期策略（虚函数 / std::function）"],
        rows: [
          ["派发成本", "直接调用，通常可内联", "间接调用，通常不能内联"],
          ["类型集合", "编译期封闭", "运行期开放"],
          ["二进制体积", "每个策略组合复制一份骨架", "骨架只有一份，实现各自独立"],
          ["配置来源", "源码、编译选项", "配置文件、插件、命令行"],
          ["典型场景", "allocator、数值内核、容器", "回调、插件、事件处理"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "组合爆炸是真实成本",
        text: "两个维度各两种策略是四种实例化，五个维度各三种就是 243 份代码。策略维度应该只在你确实需要编译期绑定时使用；维度多而组合稀疏时，把稳定的维度做成运行期参数，或者把策略收拢成一个小枚举加 switch，往往更划算。先数一数实例化数量，再决定要不要继续加维度。",
      },
      {
        type: "h",
        text: "空策略与对象布局",
      },
      {
        type: "p",
        text: "无状态的策略类没有数据成员，但作为成员子对象时理论上仍占一个字节，并可能给下一个成员带来填充。C++20 的 [[no_unique_address]] 允许编译器把它折叠掉，让空策略不占独立存储。更常见的做法是让策略只以模板参数的形式出现，通过静态成员函数被调用，根本不产生成员对象；需要继承时则利用空基类优化（EBO）。这也是标准库把 allocator、hasher 作为模板参数而不是虚接口的原因之一：既省一次间接调用，也省对象里的一个指针。",
      },
      {
        type: "code",
        title: "让空策略不占空间",
        code: `struct Quiet {
    void write(const char*) const {}
};

struct Verbose {
    void write(const char* text) const { std::cout << text << '\\n'; }
};

template <typename Log>
class Service {
public:
    void run() { log_.write("run"); }

private:
    [[no_unique_address]] Log log_;
};`,
      },
    ],
    exercise: {
      title: "用策略组合实现受限计数器",
      brief:
        "实现一个只在 [0, cap] 内取值的计数器。溢出行为与日志行为各是一个策略维度，由输入的两个模式字符在编译期选定，核心的 add 逻辑只写一份。",
      requirements: [
        "定义 Step 结构，以及 Saturate 与 Wrap 两个策略，都提供 static Step apply(long long value, long long delta, long long cap) 与 static const char* name()",
        "Saturate 把结果钳在 [0, cap]，越界记 adjusted；Wrap 以 cap + 1 为模回绕，结果与朴素和不同时记 adjusted",
        "Quiet 与 Trace 都提供 static void on_step(int index, long long delta, long long value)，Trace 输出 step=序号 delta=增量 value=当前值，序号从 1 开始",
        "Counter<Overflow, Log> 只写一份 add：调用策略、更新 value、累计 adjusted 与 steps",
        "依次输出 policy、value、adjusted、steps 四行，trace 行必须排在 summary 之前；main 用 2x2 的模板实例化分派，运行期不再改变行为",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <vector>

struct Step {
    long long value;
    bool adjusted;
};

struct Saturate {
    static Step apply(long long value, long long delta, long long cap) {
        // TODO: 钳制到 [0, cap]，越界时 adjusted 为 true
        (void)cap;
        return {value + delta, false};
    }

    static const char* name() { return "saturate"; }
};

struct Wrap {
    static Step apply(long long value, long long delta, long long cap) {
        // TODO: 以 cap + 1 为模回绕，注意负数取模
        (void)cap;
        return {value + delta, false};
    }

    static const char* name() { return "wrap"; }
};

struct Quiet {
    static void on_step(int, long long, long long) {}
    static const char* name() { return "quiet"; }
};

struct Trace {
    static void on_step(int index, long long delta, long long value) {
        std::cout << "step=" << index << " delta=" << delta
                  << " value=" << value << '\\n';
    }
    static const char* name() { return "trace"; }
};

template <typename Overflow, typename Log>
class Counter {
public:
    explicit Counter(long long cap) : cap_(cap) {}

    void add(long long delta) {
        // TODO: 通过 Overflow::apply 计算下一步，并累计 adjusted 与 steps
        value_ += delta;
        Log::on_step(++steps_, delta, value_);
    }

    long long value() const { return value_; }
    int adjusted() const { return adjusted_; }
    int steps() const { return steps_; }

private:
    long long cap_ = 0;
    long long value_ = 0;
    int adjusted_ = 0;
    int steps_ = 0;
};

template <typename Overflow, typename Log>
void run(long long cap, const std::vector<long long>& deltas) {
    Counter<Overflow, Log> counter(cap);
    for (long long delta : deltas) {
        counter.add(delta);
    }
    std::cout << "policy=" << Overflow::name() << '/' << Log::name() << '\\n';
    std::cout << "value=" << counter.value() << '\\n';
    std::cout << "adjusted=" << counter.adjusted() << '\\n';
    std::cout << "steps=" << counter.steps() << '\\n';
}

int main() {
    long long cap = 0;
    int n = 0;
    if (!(std::cin >> cap >> n)) return 0;

    std::vector<long long> deltas(static_cast<std::size_t>(n));
    for (long long& delta : deltas) {
        std::cin >> delta;
    }

    char overflow = 's';
    char log = 'q';
    std::cin >> overflow >> log;

    if (overflow == 'w') {
        if (log == 't') {
            run<Wrap, Trace>(cap, deltas);
        } else {
            run<Wrap, Quiet>(cap, deltas);
        }
    } else {
        if (log == 't') {
            run<Saturate, Trace>(cap, deltas);
        } else {
            run<Saturate, Quiet>(cap, deltas);
        }
    }
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <vector>

struct Step {
    long long value;
    bool adjusted;
};

struct Saturate {
    static Step apply(long long value, long long delta, long long cap) {
        const long long raw = value + delta;
        if (raw < 0) return {0, true};
        if (raw > cap) return {cap, true};
        return {raw, false};
    }

    static const char* name() { return "saturate"; }
};

struct Wrap {
    static Step apply(long long value, long long delta, long long cap) {
        const long long span = cap + 1;
        const long long raw = value + delta;
        long long next = raw % span;
        if (next < 0) next += span;
        return {next, next != raw};
    }

    static const char* name() { return "wrap"; }
};

struct Quiet {
    static void on_step(int, long long, long long) {}
    static const char* name() { return "quiet"; }
};

struct Trace {
    static void on_step(int index, long long delta, long long value) {
        std::cout << "step=" << index << " delta=" << delta
                  << " value=" << value << '\\n';
    }
    static const char* name() { return "trace"; }
};

template <typename Overflow, typename Log>
class Counter {
public:
    explicit Counter(long long cap) : cap_(cap) {}

    void add(long long delta) {
        const Step step = Overflow::apply(value_, delta, cap_);
        value_ = step.value;
        if (step.adjusted) ++adjusted_;
        Log::on_step(++steps_, delta, value_);
    }

    long long value() const { return value_; }
    int adjusted() const { return adjusted_; }
    int steps() const { return steps_; }

private:
    long long cap_ = 0;
    long long value_ = 0;
    int adjusted_ = 0;
    int steps_ = 0;
};

template <typename Overflow, typename Log>
void run(long long cap, const std::vector<long long>& deltas) {
    Counter<Overflow, Log> counter(cap);
    for (long long delta : deltas) {
        counter.add(delta);
    }
    std::cout << "policy=" << Overflow::name() << '/' << Log::name() << '\\n';
    std::cout << "value=" << counter.value() << '\\n';
    std::cout << "adjusted=" << counter.adjusted() << '\\n';
    std::cout << "steps=" << counter.steps() << '\\n';
}

int main() {
    long long cap = 0;
    int n = 0;
    if (!(std::cin >> cap >> n)) return 0;

    std::vector<long long> deltas(static_cast<std::size_t>(n));
    for (long long& delta : deltas) {
        std::cin >> delta;
    }

    char overflow = 's';
    char log = 'q';
    std::cin >> overflow >> log;

    if (overflow == 'w') {
        if (log == 't') {
            run<Wrap, Trace>(cap, deltas);
        } else {
            run<Wrap, Quiet>(cap, deltas);
        }
    } else {
        if (log == 't') {
            run<Saturate, Trace>(cap, deltas);
        } else {
            run<Saturate, Quiet>(cap, deltas);
        }
    }
    return 0;
}`,
      hint:
        "Saturate 先算 raw，再分别处理小于 0 与大于 cap 两种越界；cap 本身是合法值，判断要用严格大于。Wrap 的 span 是 cap + 1，因为合法状态有 0 到 cap 共 cap + 1 个；C++ 的取模对负数向零取整，raw % span 为负时要再加一次 span。adjusted 只在策略改变了朴素结果时加一，Counter 里不要重复计算。",
      success:
        "你把「怎么溢出」和「怎么记录」从计数器里拆了出去，add 只剩下编排。换策略不需要改骨架，也不会多一次运行期判断，这就是编译期策略最直接的价值。",
      tests: [
        {
          name: "饱和策略钳制上下界",
          stdin: "10 5\n3 9 -4 -20 5\ns q\n",
          expected: "policy=saturate/quiet\nvalue=5\nadjusted=2\nsteps=5\n",
        },
        {
          name: "回绕策略处理负数增量",
          stdin: "9 5\n12 -3 25 -100 7\nw q\n",
          expected: "policy=wrap/quiet\nvalue=1\nadjusted=5\nsteps=5\n",
        },
        {
          name: "带日志的饱和过程",
          stdin: "5 3\n4 -9 2\ns t\n",
          expected:
            "step=1 delta=4 value=4\nstep=2 delta=-9 value=0\nstep=3 delta=2 value=2\npolicy=saturate/trace\nvalue=2\nadjusted=1\nsteps=3\n",
        },
        {
          name: "综合：容量为零的回绕边界",
          stdin: "0 4\n1 -1 0 5\nw t\n",
          expected:
            "step=1 delta=1 value=0\nstep=2 delta=-1 value=0\nstep=3 delta=0 value=0\nstep=4 delta=5 value=0\npolicy=wrap/trace\nvalue=0\nadjusted=3\nsteps=4\n",
        },
        {
          name: "综合：大容量与严格上界",
          stdin:
            "1000000000 6\n999999999 -1000000000 500000000 -1 -999999999 1000000000\ns q\n",
          expected:
            "policy=saturate/quiet\nvalue=1000000000\nadjusted=2\nsteps=6\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "策略、特征与 concept 各管一件事",
      },
      {
        type: "p",
        text: "特征回答「类型是什么」，策略回答「行为怎么做」，concept 回答「允许哪些类型进来」。把行为塞进 trait，会让 trait 变成带副作用的类型开关；把类型属性塞进策略，会让策略依赖具体类型；只把接口约束写在注释里，错误就来得太晚。三者各司其职：concept 约束入口，trait 提供类型信息，策略提供可变行为。下面这个约束把练习里的两个策略维度同时写成了可检查的契约。",
      },
      {
        type: "code",
        title: "把策略契约写成 concept",
        code: `template <typename T>
concept OverflowPolicy =
    requires(T, long long value, long long delta, long long cap) {
        { T::apply(value, delta, cap) } -> std::same_as<Step>;
        { T::name() } -> std::convertible_to<const char*>;
    };

template <typename T>
concept LogPolicy =
    requires(T, int index, long long delta, long long value) {
        T::on_step(index, delta, value);
        { T::name() } -> std::convertible_to<const char*>;
    };`,
      },
    ],
    quiz: [
      {
        q: "编译期策略相对虚函数接口，主要优势与代价分别是什么？",
        options: [
          "优势是运行期可以替换实现，代价是需要 RTTI",
          "优势是调用可内联且对象没有 vptr，代价是类型组合在编译期封闭、每种组合各生成一份代码",
          "优势是二进制体积更小，代价是不能使用模板",
          "优势是策略可以带状态，代价是必须公共继承",
        ],
        answer: 1,
        explanation:
          "策略类型在编译期确定，调用是直接调用，通常能内联，对象也不需要虚表指针。代价是类型集合封闭：新增组合要重新编译，每种组合各实例化一份实现，二进制体积随组合数增长。运行期替换实现、跨 ABI 发布正是虚接口的强项。",
      },
      {
        q: "[[no_unique_address]] 用在一个无数据成员策略成员上，起什么作用？",
        options: [
          "把策略成员变成静态成员",
          "禁止策略被拷贝",
          "允许编译器不为该成员分配独立字节，避免空对象占用与填充",
          "强制策略在运行期多态",
        ],
        answer: 2,
        explanation:
          "空类对象在 C++ 中至少占一个字节，作为成员时还可能引入填充。[[no_unique_address]] 告诉编译器这个成员不与其他成员重叠即可，允许它占用零字节。它不改变静态性、拷贝语义或派发方式。",
      },
    ],
    interview: [
      {
        q: "什么是 policy-based design？它和继承、和 concept 分别是什么关系？",
        a: "策略设计把类中易变的行为抽成一个满足隐式接口的小类型，作为模板参数注入；骨架只写一次，换策略即换语义，绑定发生在编译期。和继承的区别：不需要公共基类，没有虚表，没有运行期派发，组合发生在类型层面而不是对象层面；代价是每种组合各一份实例化、类型集合封闭。和 concept 的关系：concept 把策略的隐式接口写成可检查的约束，例如要求 Order::before(a, b) 返回 bool、Overflow::apply 返回 Step，从而让错误出现在实例化入口，并支持重载偏序。策略是行为，concept 是对行为的约束。",
      },
      {
        q: "多个策略维度如何组合？什么时候你会放弃编译期策略？",
        a: "用多个模板参数分别注入，每个维度独立实现，骨架通过组合调用；也可以把相关策略打包成一个 trait 一次传入。维度增加会让实例化数量按乘积增长，编译时间与二进制体积上升，还可能带来 ODR 与调试符号膨胀的问题。放弃的时机：策略需要在运行期由配置或插件决定、维度多而组合稀疏、或实现需要跨 ABI 发布时，改用 std::function、虚接口或一个小枚举加 switch，把派发成本换成灵活性。也可以混合：入口用运行期枚举选择一次，内部热路径继续用编译期策略。",
      },
    ],
  },
];
