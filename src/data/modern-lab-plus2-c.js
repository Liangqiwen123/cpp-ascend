// Native Lab · 现代 C++ 扩建 C 卷
// 对象模型（转换运算符、friend 封装边界、const 正确性）三节，与 modern.js 共用同一套 schema：
// objectives / concepts / exercise（含 5 条测试）/ deepDive / quiz / interview。
// 所有练习均为纯 C++20、确定性 stdin/stdout，只依赖标准库。

export const MODERN_LAB_PLUS2_C_LESSONS = [
  {
    id: "operator-conversion",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M10 / 转换与显式性",
    title: "转换运算符与 explicit 边界",
    subtitle: "让类型在需要时变成另一个类型，但每一步都必须是调用方写出来的。",
    difficulty: 2,
    minutes: 30,
    tags: ["转换运算符", "explicit", "隐式转换", "语境转换", "重载决议"],
    objectives: [
      "区分转换构造函数与转换运算符，并说清一次用户定义转换的限制",
      "用 explicit 控制哪些转换必须显式写出，哪些可以在语境中发生",
      "识别转换运算符造成的重载二义性，并给出可维护的替代写法",
    ],
    concepts: [
      {
        type: "p",
        text: "C++ 里一个类型可以主动声明自己能变成别的类型，入口有两个：转换构造函数（用别的类型构造自己）和转换运算符（把自己变成别的类型），两者都属于用户定义转换。标准对隐式转换序列有一条硬限制：一次隐式转换最多只能包含一次用户定义转换。因此「int 先转成 A、A 再转成 B」这种两跳写法不会自动发生，编译器会直接报告找不到可行函数。模板与重载决议里大量「没有匹配函数」的错误，根源都是这条限制。",
      },
      {
        type: "code",
        title: "explicit operator bool 是条件判断的标准写法",
        code: `class Handle {
public:
    explicit operator bool() const noexcept { return fd_ >= 0; }

private:
    int fd_ = -1;
};

void use(const Handle& handle) {
    if (handle) {
        // 语境转换允许 explicit operator bool
    }
    // bool bad = handle;                 // 错误：拷贝初始化不接受 explicit 转换
    const bool ok = static_cast<bool>(handle);  // 显式转换可以
    (void)ok;
}`,
      },
      {
        type: "h",
        text: "explicit 生效的范围",
      },
      {
        type: "p",
        text: "explicit 不只挡住 bool ok = handle; 这种拷贝初始化，也挡住了把对象直接传给形参的隐式转换。但语境转换是例外：if、while、for 的条件位置，逻辑运算符的操作数，条件运算符的条件位置，都会被按语境转换成 bool，此时 explicit operator bool 依然可用。标准库的 optional、unique_ptr、function 都选它，图的就是这个折中：既能写 if (ptr)，又不会悄悄变成整数参与算术。",
      },
      {
        type: "code",
        title: "用引用限定禁止从临时对象取视图",
        code: `class Buffer {
public:
    explicit operator std::string_view() const & { return view_; }
    explicit operator std::string_view() && = delete;  // 临时对象上禁用

private:
    std::string_view view_;
};`,
      },
      {
        type: "table",
        headers: ["写法", "声明位置", "能否隐式发生", "典型用途"],
        rows: [
          ["转换构造函数", "类内，单参或其余参数有默认值", "能", "从已有值构造新对象"],
          ["explicit 转换构造函数", "类内，加 explicit", "不能，需直接初始化", "阻止字符串悄悄变成连接对象"],
          ["转换运算符", "类内，operator T()", "能", "让类型参与已有的算术或判断"],
          ["explicit 转换运算符", "类内，加 explicit", "只能语境转换或显式转换", "句柄有效性、operator bool"],
        ],
      },
      {
        type: "h",
        text: "二义性从哪来",
      },
      {
        type: "p",
        text: "重载决议会为每个候选函数计算实参的转换序列。如果实参到两个候选形参都需要一次用户定义转换，两条序列等级相同，调用就是二义的。同一个类里同时写 operator int 和 operator long，再把对象拿去初始化 long long，两条路径都是「用户定义转换加一次整型转换」，编译器无法选择。转换运算符提供得越多，可行路径越多，二义性风险越高，这也是标准库很少给数值类型加隐式转换的原因。",
      },
      {
        type: "code",
        title: "两个同样好的转换路径",
        code: `struct Celsius {
    Celsius(double value) : value(value) {}
    double value;
};

struct Fahrenheit {
    Fahrenheit(double value) : value(value) {}
    double value;
};

void report(Celsius);
void report(Fahrenheit);

// report(36.5);  // 二义：double 到两个类各需一次用户定义转换`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要提供到算术类型的隐式转换",
        text: "让类型隐式变成 int 或 double，等于把它塞进所有算术表达式，重载决议、模板推导、格式化输出都会被牵连。需要数值时提供具名函数（例如 to_seconds），需要判断时提供 explicit operator bool，需要打印时提供 to_string 或 operator<<。语义清晰的具名函数比一个万能转换更便宜，也更容易被审查。",
      },
      {
        type: "p",
        text: "在模板里判断可转换性要分清工具：std::is_convertible 只检查能否隐式转换，std::is_constructible 检查能否直接初始化（包含 explicit 构造函数），C++20 的 std::convertible_to 概念则同时要求可隐式转换与可静态转换。用错工具会让约束条件悄悄放行不合法的类型，或者在错误的地方误伤合法类型。",
      },
      {
        type: "code",
        title: "用 concept 表达「可以隐式转换」",
        code: `#include <concepts>

template <typename T>
concept ImplicitlyNumeric = std::convertible_to<T, double>;

template <ImplicitlyNumeric T>
double half(T value) { return static_cast<double>(value) / 2.0; }`,
      },
    ],
    exercise: {
      title: "带显式转换的时长解析器",
      brief:
        "把 token 解析成 Duration：数字后面可选 s、m、h 三种单位，无单位按秒处理。Duration 只提供两个 explicit 转换，主程序用 static_cast 取秒数、用条件判断统计非零时长。",
      requirements: [
        "解析规则：十进制数字开头，后面可选 s、m、h，分别代表 1、60、3600 倍秒数，无后缀按秒处理",
        "负号、加号、前导空白、未知单位、单位之后还有字符的 token 一律视为非法，不参与统计",
        "换算后的秒数超过 86400 视为非法，包括 86401 这类直接写出的秒数",
        "Duration 必须提供 explicit operator bool 与 explicit operator long long，不得提供隐式转换",
        "合法 token 输出一行 ok 加秒数与 s，非法 token 输出 bad 加原 token",
        "最后依次输出 valid、rejected、total、longest、positive 五行，其中 positive 统计 if (duration) 为真的个数，0 秒是合法值但为假",
      ],
      starter: `#include <iostream>
#include <optional>
#include <string>
#include <string_view>

class Duration {
public:
    Duration() = default;
    explicit Duration(long long seconds) : seconds_(seconds) {}

    // TODO: 提供 explicit operator long long 与 explicit operator bool
    long long seconds() const noexcept { return seconds_; }

private:
    long long seconds_ = 0;
};

std::optional<Duration> parse_duration(std::string_view text) {
    // TODO: 解析数字与可选单位，检查非法字符与 86400 上界
    return std::nullopt;
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    long long total = 0;
    long long longest = 0;
    int valid = 0;
    int rejected = 0;
    int positive = 0;

    for (int i = 0; i < n; ++i) {
        std::string token;
        std::cin >> token;
        const auto duration = parse_duration(token);
        // TODO: 用 duration 的 explicit 转换更新统计并输出
    }

    std::cout << "valid: " << valid << '\\n';
    std::cout << "rejected: " << rejected << '\\n';
    std::cout << "total: " << total << 's' << '\\n';
    std::cout << "longest: " << longest << 's' << '\\n';
    std::cout << "positive: " << positive << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <optional>
#include <string>
#include <string_view>

class Duration {
public:
    Duration() = default;
    explicit Duration(long long seconds) : seconds_(seconds) {}

    explicit operator long long() const noexcept { return seconds_; }
    explicit operator bool() const noexcept { return seconds_ > 0; }

private:
    long long seconds_ = 0;
};

std::optional<Duration> parse_duration(std::string_view text) {
    if (text.empty()) return std::nullopt;

    std::size_t pos = 0;
    long long value = 0;
    while (pos < text.size() && text[pos] >= '0' && text[pos] <= '9') {
        value = value * 10 + (text[pos] - '0');
        if (value > 86400) return std::nullopt;
        ++pos;
    }
    if (pos == 0) return std::nullopt;

    long long factor = 1;
    if (pos < text.size()) {
        switch (text[pos]) {
            case 's': factor = 1; break;
            case 'm': factor = 60; break;
            case 'h': factor = 3600; break;
            default: return std::nullopt;
        }
        ++pos;
    }
    if (pos != text.size()) return std::nullopt;
    if (value > 86400 / factor) return std::nullopt;
    return Duration(value * factor);
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    long long total = 0;
    long long longest = 0;
    int valid = 0;
    int rejected = 0;
    int positive = 0;

    for (int i = 0; i < n; ++i) {
        std::string token;
        std::cin >> token;
        const auto duration = parse_duration(token);
        if (!duration) {
            std::cout << "bad " << token << '\\n';
            ++rejected;
            continue;
        }
        const long long seconds = static_cast<long long>(*duration);
        total += seconds;
        if (seconds > longest) longest = seconds;
        if (*duration) ++positive;
        ++valid;
        std::cout << "ok " << seconds << 's' << '\\n';
    }

    std::cout << "valid: " << valid << '\\n';
    std::cout << "rejected: " << rejected << '\\n';
    std::cout << "total: " << total << 's' << '\\n';
    std::cout << "longest: " << longest << 's' << '\\n';
    std::cout << "positive: " << positive << '\\n';
    return 0;
}`,
      hint: "先写 parse_duration：逐个读数字，边读边检查是否已经超过 86400，避免超长数字把 long long 撑爆；单位只接受一个字符，读完单位后位置必须正好到末尾。explicit operator bool 的语义是「时长非零」，所以 0s 合法但为假，positive 会小于 valid。",
      success: "你没有给 Duration 任何隐式转换，调用方必须把意图写出来。下一节换一个角度：当两个类确实需要共享内部状态时，如何用 friend 打开一扇最小、可审计的窗。",
      tests: [
        {
          name: "三种单位与裸数字",
          stdin: "5\n90s\n2m\n1h\n45\n7s\n",
          expected: "ok 90s\nok 120s\nok 3600s\nok 45s\nok 7s\nvalid: 5\nrejected: 0\ntotal: 3862s\nlongest: 3600s\npositive: 5\n",
        },
        {
          name: "非法 token 与未知单位",
          stdin: "4\nabc\n12x\ns\n3m\n",
          expected: "bad abc\nbad 12x\nbad s\nok 180s\nvalid: 1\nrejected: 3\ntotal: 180s\nlongest: 180s\npositive: 1\n",
        },
        {
          name: "零值、上界与溢出",
          stdin: "5\n0\n0s\n1h\n24h\n86401\n",
          expected: "ok 0s\nok 0s\nok 3600s\nok 86400s\nbad 86401\nvalid: 4\nrejected: 1\ntotal: 90000s\nlongest: 86400s\npositive: 2\n",
        },
        {
          name: "综合：混合单位、上界与非法后缀",
          stdin: "8\n90s\n2m\n30m\n1h\n24h\n3600s\n100\n5x\n",
          expected: "ok 90s\nok 120s\nok 1800s\nok 3600s\nok 86400s\nok 3600s\nok 100s\nbad 5x\nvalid: 7\nrejected: 1\ntotal: 95710s\nlongest: 86400s\npositive: 7\n",
        },
        {
          name: "综合：复合写法、超界与零值",
          stdin: "6\n0\n24h\n3600s\n23h59m\n72h\n1h\n",
          expected: "ok 0s\nok 86400s\nok 3600s\nbad 23h59m\nbad 72h\nok 3600s\nvalid: 4\nrejected: 2\ntotal: 93600s\nlongest: 86400s\npositive: 3\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "转换序列的等级决定了谁被选中" },
      {
        type: "p",
        text: "标准把转换序列分成等级：精确匹配最好，其次是提升、转换，最后才是用户定义转换。用户定义转换排在所有标准转换之后，却仍然优于省略号匹配。这意味着带转换运算符的类型在和普通重载竞争时往往输给精确匹配，只有没有精确匹配时才会被选中。explicit 把这条路径从隐式候选集合里删掉，于是原本「能编译但选错」的调用会变成编译错误。错误提前到编译期，是转换设计里最划算的一笔交易。",
      },
      {
        type: "code",
        title: "explicit 让误用变成编译错误",
        code: `struct Percentage {
    explicit Percentage(int value) : value(value) {}
    int value;
};

void apply(int percent);
void apply(Percentage percent);

// apply(50);              // 选中 apply(int)：精确匹配，不会误构造
// apply({50});            // 错误：explicit 阻止花括号隐式构造
// apply(Percentage{50});  // 唯一合法写法，意图写在代码里`,
      },
    ],
    quiz: [
      {
        q: "一个类同时定义 operator int 与 operator long，用该类型的对象初始化 long long 变量会怎样？",
        options: [
          "调用 operator int，因为 int 更小",
          "调用 operator long，因为 long 更接近 long long",
          "二义，编译失败",
          "先转 int 再转 long long，合法",
        ],
        answer: 2,
        explanation:
          "两条路径都包含一次用户定义转换，之后都是一次整型转换，等级相同，重载决议无法区分，因此是二义。只保留一个转换运算符才能消除歧义。",
      },
      {
        q: "explicit operator bool 在下列哪种写法里仍然可用？",
        options: [
          "bool ok = handle;",
          "if (handle) { }",
          "int n = handle;",
          "handle + 1",
        ],
        answer: 1,
        explanation:
          "if 的条件是语境转换，标准允许 explicit operator bool 参与；拷贝初始化、整数初始化和算术表达式都不允许。",
      },
    ],
    interview: [
      {
        q: "为什么标准库的智能指针把 operator bool 声明为 explicit？",
        a: "因为智能指针最容易被误用的地方是「拿它当整数用」：if (ptr)、ptr && other 这类写法需要布尔语义，而 int n = ptr;、ptr + 1 这类写法几乎必然是笔误。explicit operator bool 正好切开这两种场景：语境转换（if、while、逻辑运算符、条件运算符条件位）允许它参与，拷贝初始化和算术表达式不允许。代价是 bool b = ptr; 需要改写成 static_cast<bool>(ptr)，这个代价换来的是把大量隐式整型转换挡在编译期。",
      },
      {
        q: "转换构造函数和转换运算符都能表达同一种转换，应该如何取舍？",
        a: "优先用转换构造函数，因为它把转换写在目标类型上，源类型不需要知道目标类型的存在，依赖方向更干净。转换运算符只在源类型天然就有多种表示时才有价值，例如句柄到 bool、字符串视图到 string_view。无论选哪种，单参构造和转换运算符都应默认加 explicit，只在「隐式转换明显安全且符合直觉」时放开，例如 std::string 到 std::string_view。给算术类型加隐式转换基本都应拒绝。",
      },
    ],
  },
  {
    id: "friend-encapsulation",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M11 / 封装边界",
    title: "friend 与封装边界",
    subtitle: "把访问权发给最小的伙伴，而不是把成员摊开成 public。",
    difficulty: 2,
    minutes: 30,
    tags: ["friend", "封装", "ADL", "hidden friend", "访问控制"],
    objectives: [
      "说清 friend 授予的是访问权而不是成员身份，以及它的三条边界",
      "用 friend 类与 hidden friend 实现需要内部访问的协作接口",
      "判断什么时候该用 friend、什么时候该改接口而不是开后门",
    ],
    concepts: [
      {
        type: "p",
        text: "friend 是类主动发出的一张访问许可：被授予者可以读写该类的私有与保护成员，但它不是该类的成员，也不参与该类的布局。这条许可有三个明确的边界：不被继承，继承者不会自动获得父类的 friend 关系；不传递，A 信任 B、B 信任 C，不等于 A 信任 C；不对称，A 声明 B 是朋友，只意味着 B 能访问 A，反向不成立。写 friend 时把这三条当成检查表，能挡掉大部分「以为它能访问」的误会。",
      },
      {
        type: "code",
        title: "friend 类与 friend 函数",
        code: `class Grid {
    friend class GridStats;            // 授予整个类
    friend long long total_of(const Grid&);  // 只授予一个函数

private:
    int rows_ = 0;
    int cols_ = 0;
    std::vector<int> cells_;
};`,
      },
      {
        type: "h",
        text: "三条边界：不继承、不传递、不对称",
      },
      {
        type: "p",
        text: "很多人以为把基类声明成自己的 friend 就能顺着继承关系一路访问下去，实际只能访问到声明处那一层。同理，friend 关系也不会沿着「朋友的朋友」扩散：如果 GridStats 还有自己的助手类，助手类仍然只能走 GridStats 的公有接口。需要临时帮忙的函数，优先授予单个函数而不是整个类，因为单个函数的调用点是可枚举的，审查成本最低。",
      },
      {
        type: "p",
        text: "friend 声明还有一个容易踩的细节：它不受访问说明符影响。写在 private 区还是 public 区，效果完全一样，因为 friend 声明本身不是成员，不参与访问控制。另外，类内的 friend 声明不会把被授予的名字引入外围作用域，普通查找看不到它，只有实参依赖查找（ADL）能找到。这也解释了为什么直接调用一个只在类内声明过的 friend 函数会失败。",
      },
      {
        type: "code",
        title: "hidden friend：只能经 ADL 找到",
        code: `namespace atlas {

class Point {
public:
    Point(int x, int y) : x_(x), y_(y) {}

    friend bool operator==(const Point& a, const Point& b) {
        return a.x_ == b.x_ && a.y_ == b.y_;
    }

    friend std::ostream& operator<<(std::ostream& os, const Point& p) {
        return os << '(' << p.x_ << ", " << p.y_ << ')';
    }

private:
    int x_;
    int y_;
};

}  // namespace atlas`,
      },
      {
        type: "table",
        headers: ["授权方式", "谁能访问", "接口暴露面", "审查成本"],
        rows: [
          ["public 数据成员", "所有调用方", "最大，且无法收回", "几乎不可控"],
          ["返回内部引用的 getter", "所有调用方，还能改内部状态", "很大，且隐蔽", "容易漏审"],
          ["friend 类", "指定类的全部成员函数", "中等，名单固定", "可枚举"],
          ["hidden friend 函数", "只限于该函数的调用点", "最小", "最低"],
        ],
      },
      {
        type: "p",
        text: "真正破坏封装的往往不是 friend，而是 public 数据成员和「返回内部容器引用」的 getter：前者让所有代码都能直接改状态，后者让调用方绕过不变量检查。friend 至少有一份写在类定义里的名单，读代码时能一眼看到谁被信任。判断标准很简单：这个访问者是否真的需要内部表示来完成任务。序列化、比较、哈希、测试断言通常需要，业务层的其他类通常不需要。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "用 friend 给测试开后门的代价",
        text: "为了让测试读到私有状态而加 friend class TestFixture，等于把测试夹具永久写进生产接口。更糟的是测试一旦依赖内部表示，重构就会被测试挡住。优先通过可观察的行为断言，其次提供只读的调试快照函数，最后才考虑 friend。",
      },
      {
        type: "p",
        text: "反过来，friend 也不是越少越好。把该由自由函数完成的算法硬塞成成员函数，会让类承担不属于它的职责，接口反而更胖。运算符重载是最典型的例子：operator<< 无法成为成员，对称比较写成 hidden friend 才能让左右操作数享受同样的隐式转换。friend 的正确用法是「让协作发生在类外，但访问权仍然受控」。",
      },
      {
        type: "code",
        title: "声明顺序决定了能否直接调用",
        code: `class Meter {
    friend int reading_of(const Meter&);  // 只声明，不引入名字

private:
    int value_ = 0;
};

int reading_of(const Meter&);  // 命名空间作用域再声明一次

// 有了上面的声明，reading_of(m) 才能走普通查找被找到；
// 否则只能依赖 ADL，而 ADL 要求实参类型就在同名命名空间里。`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "把 friend 写进接口文档",
        text: "friend 名单是类契约的一部分。给类加 friend 时，在提交说明里写清「谁需要、为什么需要、能否用公有接口替代」，比事后在代码评审里追问便宜得多。最小授权 + 可审计，才是 friend 的正确打开方式。",
      },
    ],
    exercise: {
      title: "用 friend 打开最小的窗",
      brief:
        "实现 Grid 保存行、列与全部单元，公有接口只暴露尺寸。统计逻辑放在 friend 类 GridStats 与 friend 函数 total_of 里，直接在私有存储上完成，不经过任何 getter。",
      requirements: [
        "读取行数、列数与全部单元，构造 Grid；公有接口只允许 rows 与 cols",
        "GridStats 必须在 Grid 内以 friend class 声明，统计时直接读私有单元",
        "total_of 必须是 friend 函数，返回全部单元的 long long 总和，避免 int 溢出",
        "行数或列数非正时，网格归一化为 0x0，不再读取任何单元，输出 size: 0x0",
        "依次输出 size、total、row_sums、row_max、col_min 五行；列表以单个空格分隔，空列表只输出标签",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <utility>
#include <vector>

class GridStats;

class Grid {
public:
    Grid(int rows, int cols, std::vector<int> cells)
        : rows_(0), cols_(0), cells_(std::move(cells)) {
        // TODO: 维度合法且单元数量匹配时接受，否则归一化为空网格
    }

    int rows() const { return rows_; }
    int cols() const { return cols_; }

private:
    // TODO: 声明 friend class GridStats 与 friend long long total_of(const Grid&)

    int rows_;
    int cols_;
    std::vector<int> cells_;
};

class GridStats {
public:
    explicit GridStats(const Grid& grid) : grid_(grid) {}

    // TODO: 用 grid_ 的私有单元实现 row_sums、row_max、col_min

private:
    const Grid& grid_;
};

int main() {
    int rows = 0;
    int cols = 0;
    if (!(std::cin >> rows >> cols)) return 0;

    std::vector<int> cells;
    if (rows > 0 && cols > 0) {
        const long long count = static_cast<long long>(rows) * cols;
        cells.reserve(static_cast<std::size_t>(count));
        for (long long i = 0; i < count; ++i) {
            int value = 0;
            if (!(std::cin >> value)) return 0;
            cells.push_back(value);
        }
    }

    const Grid grid(rows, cols, std::move(cells));
    const GridStats stats(grid);

    std::cout << "size: " << grid.rows() << 'x' << grid.cols() << '\\n';
    // TODO: 输出 total、row_sums、row_max、col_min
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <utility>
#include <vector>

class GridStats;

class Grid {
public:
    Grid(int rows, int cols, std::vector<int> cells)
        : rows_(0), cols_(0), cells_(std::move(cells)) {
        const bool shaped = rows > 0 && cols > 0 &&
            static_cast<std::size_t>(rows) * static_cast<std::size_t>(cols) == cells_.size();
        if (shaped) {
            rows_ = rows;
            cols_ = cols;
        } else {
            cells_.clear();
        }
    }

    int rows() const { return rows_; }
    int cols() const { return cols_; }

private:
    friend class GridStats;
    friend long long total_of(const Grid& grid);

    int rows_;
    int cols_;
    std::vector<int> cells_;
};

class GridStats {
public:
    explicit GridStats(const Grid& grid) : grid_(grid) {}

    std::vector<int> row_sums() const {
        std::vector<int> result;
        for (int r = 0; r < grid_.rows_; ++r) {
            int sum = 0;
            for (int c = 0; c < grid_.cols_; ++c) sum += cell(r, c);
            result.push_back(sum);
        }
        return result;
    }

    std::vector<int> row_max() const {
        std::vector<int> result;
        for (int r = 0; r < grid_.rows_; ++r) {
            int best = cell(r, 0);
            for (int c = 1; c < grid_.cols_; ++c) {
                const int value = cell(r, c);
                if (value > best) best = value;
            }
            result.push_back(best);
        }
        return result;
    }

    std::vector<int> col_min() const {
        std::vector<int> result;
        for (int c = 0; c < grid_.cols_; ++c) {
            int best = cell(0, c);
            for (int r = 1; r < grid_.rows_; ++r) {
                const int value = cell(r, c);
                if (value < best) best = value;
            }
            result.push_back(best);
        }
        return result;
    }

private:
    int cell(int row, int col) const {
        return grid_.cells_[static_cast<std::size_t>(row) *
                                static_cast<std::size_t>(grid_.cols_) +
                            static_cast<std::size_t>(col)];
    }

    const Grid& grid_;
};

long long total_of(const Grid& grid) {
    long long sum = 0;
    for (int value : grid.cells_) sum += value;
    return sum;
}

void print_row(const char* label, const std::vector<int>& values) {
    std::cout << label;
    for (int value : values) std::cout << ' ' << value;
    std::cout << '\\n';
}

int main() {
    int rows = 0;
    int cols = 0;
    if (!(std::cin >> rows >> cols)) return 0;

    std::vector<int> cells;
    if (rows > 0 && cols > 0) {
        const long long count = static_cast<long long>(rows) * cols;
        cells.reserve(static_cast<std::size_t>(count));
        for (long long i = 0; i < count; ++i) {
            int value = 0;
            if (!(std::cin >> value)) return 0;
            cells.push_back(value);
        }
    }

    const Grid grid(rows, cols, std::move(cells));
    const GridStats stats(grid);

    std::cout << "size: " << grid.rows() << 'x' << grid.cols() << '\\n';
    std::cout << "total: " << total_of(grid) << '\\n';
    print_row("row_sums:", stats.row_sums());
    print_row("row_max:", stats.row_max());
    print_row("col_min:", stats.col_min());
    return 0;
}`,
      hint: "GridStats 持有 const Grid&，索引换算写成一个私有辅助函数即可，不必把 cells_ 暴露出去。注意 total_of 用 long long 累加：单行求和可能刚好落在 int 上界，总和却必须精确。维度非正时构造函数直接清空单元，主循环也就不会再去读数据。",
      success: "你把访问权限制在两类明确的伙伴上，Grid 的公有接口只剩尺寸。下一节关注另一类接口承诺：当对象被声明为 const 时，哪些操作仍然可用，哪些必须在设计阶段就排除。",
      tests: [
        {
          name: "两行三列",
          stdin: "2 3\n1 2 3\n4 5 6\n",
          expected: "size: 2x3\ntotal: 21\nrow_sums: 6 15\nrow_max: 3 6\ncol_min: 1 2 3\n",
        },
        {
          name: "单行与负值",
          stdin: "1 4\n-5 8 0 -2\n",
          expected: "size: 1x4\ntotal: 1\nrow_sums: 1\nrow_max: 8\ncol_min: -5 8 0 -2\n",
        },
        {
          name: "负维度归一化为空网格",
          stdin: "-1 4\n",
          expected: "size: 0x0\ntotal: 0\nrow_sums:\nrow_max:\ncol_min:\n",
        },
        {
          name: "综合：正负混合与对称维度",
          stdin: "3 3\n5 -1 7\n0 0 0\n9 2 -4\n",
          expected: "size: 3x3\ntotal: 18\nrow_sums: 11 0 7\nrow_max: 7 0 9\ncol_min: 0 -1 -4\n",
        },
        {
          name: "综合：int 上界与负数下界",
          stdin: "2 2\n2000000000 147483647\n-2000000000 1000\n",
          expected: "size: 2x2\ntotal: 147484647\nrow_sums: 2147483647 -1999999000\nrow_max: 2000000000 1000\ncol_min: -2000000000 1000\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "friend 与 pimpl、迭代器的边界" },
      {
        type: "p",
        text: "pimpl 惯用法里，外层类需要访问实现类的私有成员，实现类也需要回调外层，两边经常互相声明 friend。这时的规则仍然是「最小授权」：只把真正需要的那几个成员函数列进名单，而不是把整层类都变成朋友。迭代器是另一个常见场景：容器把迭代器声明为 friend，让迭代器直接持有内部指针，从而避免每个解引用都走一次边界检查；代价是迭代器必须和容器一起演进。hidden friend 还有工程上的好处：定义在类内部默认是 inline，不产生额外的导出符号，也不会出现在重载集合里干扰其他翻译单元。但需要取地址或当作回调传递时，必须在命名空间作用域再声明一次，否则只能通过 ADL 找到。",
      },
      {
        type: "code",
        title: "friend 声明与命名空间可见性",
        code: `namespace atlas {

class Meter {
public:
    explicit Meter(int value) : value_(value) {}

    friend int reading_of(const Meter& meter) { return meter.value_; }

private:
    int value_;
};

int reading_of(const Meter& meter);  // 让普通查找也能看到

}  // namespace atlas

// atlas::reading_of 现在可以直接调用，也可以取地址。`,
      },
    ],
    quiz: [
      {
        q: "在类内定义 friend bool operator==(const A&, const A&)，这个函数通常怎样被找到？",
        options: [
          "通过普通名字查找，因为它就在类作用域里",
          "只能通过实参依赖查找（ADL）",
          "通过宏展开",
          "必须显式写出类的全名才能调用",
        ],
        answer: 1,
        explanation:
          "类内定义的 friend 函数不进入外围命名空间的普通查找，只有 ADL 能根据实参类型找到它。这也正是 hidden friend 不污染重载集合的原因。",
      },
      {
        q: "把 friend 声明写在类的 private 区，效果是什么？",
        options: [
          "只有该类的私有成员函数能调用这个朋友",
          "和写在 public 区完全相同，访问权照常授予",
          "编译错误，friend 必须写在 public 区",
          "朋友只能访问私有成员，不能访问保护成员",
        ],
        answer: 1,
        explanation:
          "friend 声明不是成员，不受访问说明符约束，写在哪个区段效果都一样。它授予的访问权覆盖私有与保护成员。",
      },
    ],
    interview: [
      {
        q: "friend 是否破坏了封装？",
        a: "friend 破坏的是「绝对不可见」，但它保留了「可枚举、可审查」：谁被信任写在类定义里，读代码时一眼可见。相比之下，public 数据成员和返回内部引用的 getter 才是真正破坏封装的设计，因为访问者无穷多且无法收回。判断标准是这个访问者是否真的需要内部表示：序列化、比较、哈希、迭代器通常需要，业务逻辑通常不需要。把 friend 当成接口契约的一部分来管理，比一刀切禁用更现实。",
      },
      {
        q: "什么时候应该把一个成员函数改成 friend 自由函数？",
        a: "当这个操作不需要访问类的私有状态、或者需要对称地处理左右操作数时。典型例子是 operator<<、operator==、swap：它们要么无法成为成员（左侧是流对象），要么成为成员后左右操作数的隐式转换规则不对称。改成自由函数后，类的接口更小，这些操作也能在不需要修改类的情况下扩展。反过来，如果操作依赖类的内部不变量，或者需要是虚函数参与多态，就应该留在类里。",
      },
    ],
  },
  {
    id: "const-correctness",
    trackId: "modern",
    module: "对象模型",
    order: 0,
    chapter: "M12 / const 契约",
    title: "const 正确性的传递",
    subtitle: "const 不是给变量加的装饰，而是沿调用链传递的只读承诺。",
    difficulty: 2,
    minutes: 30,
    tags: ["const", "const 成员函数", "mutable", "重载", "接口设计"],
    objectives: [
      "解释 const 对象、const 成员函数与 const 引用参数三者的关系",
      "写出 const 与非 const 重载，并用 mutable 维护逻辑常量性",
      "识别 const_cast、返回 const 引用与 const 对象移动的陷阱",
    ],
    concepts: [
      {
        type: "p",
        text: "const 在 C++ 里有三层含义：修饰对象，表示这个对象在整个生命周期内不可修改；修饰成员函数，表示该函数不会修改对象的可观察状态；修饰引用或指针参数，表示被调用的函数承诺只读。三层是连着的：const 对象只能调用 const 成员函数，const 引用只能看到 const 接口。因此一个漏标 const 的查询函数，会让整个对象在只读上下文里无法使用，问题会沿着调用链一路向上传染。",
      },
      {
        type: "code",
        title: "const 与非 const 的成对重载",
        code: `class Reading {
public:
    int& at(std::size_t index) { return values_[index]; }
    int at(std::size_t index) const { return values_[index]; }

    std::size_t size() const { return values_.size(); }

private:
    std::vector<int> values_;
};`,
      },
      {
        type: "h",
        text: "编译器只检查按位常量性",
      },
      {
        type: "p",
        text: "const 成员函数把 this 的类型变成 const T*，编译器据此阻止对非 mutable 成员的写入，这叫按位常量性。但逻辑常量性要靠设计者保证：一个返回内部缓冲区指针的 const 函数，调用方仍能绕过 const 改写内容。mutable 是官方留出的例外口子，只应服务于缓存、惰性求值、调试计数、互斥量这类「逻辑上不改变对象」的实现细节。把业务字段标成 mutable，等于告诉调用方这个函数是 const 却会改变可观察状态，接口承诺就失效了。",
      },
      {
        type: "code",
        title: "mutable 计数器让 const 查询可观测",
        code: `class Reading {
public:
    int at(std::size_t index) const {
        ++reads_;
        if (index >= values_.size()) return -1;
        return values_[index];
    }

    std::size_t reads() const { return reads_; }

private:
    std::vector<int> values_;
    mutable std::size_t reads_ = 0;
};`,
      },
      {
        type: "table",
        headers: ["写法", "语义", "可以改什么"],
        rows: [
          ["const int* p", "指向常量的指针", "能改 p，不能改 *p"],
          ["int* const p", "常量指针", "能改 *p，不能改 p"],
          ["const int* const p", "两者都锁住", "都不能改"],
          ["int at() const", "const 成员函数", "this 是 const T*，不能改非 mutable 成员"],
          ["const T& param", "只读引用参数", "函数内不能修改实参，也不发生拷贝"],
        ],
      },
      {
        type: "h",
        text: "const 沿调用链传播",
      },
      {
        type: "p",
        text: "按 const 引用传参是零成本的只读契约：既避免了拷贝，又把「我不会改你」写进了签名。返回 const 引用则要格外小心生命周期，引用必须指向调用方仍然持有的对象，指向函数内部的临时对象就是悬垂。另一个常被忽略的事实是 const 对象无法被移动：移动构造接受 T&&，const 对象只能匹配拷贝构造，于是 std::move(const_obj) 会静默退化成一次拷贝。",
      },
      {
        type: "code",
        title: "返回 const 引用的生命周期",
        code: `const std::string& name_of(const Config& config) {
    return config.name;  // 安全：引用的是调用方对象
}

const std::string& broken() {
    Config local;
    return local.name;   // 悬垂：local 在函数返回时销毁
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "const_cast 只能用于适配旧接口",
        text: "对真正声明为 const 的对象做 const_cast 再写入，是未定义行为，编译器可能把值放进只读段，也可能基于 const 做优化。唯一可以接受的场景是：底层接口的签名缺少 const，但它实际上不写，这时用 const_cast 把它转回去，并且要在调用处写明依据。",
      },
      {
        type: "p",
        text: "const 也不等于线程安全。const 成员函数允许多个线程并发调用，但如果它内部读写 mutable 缓存，仍然需要原子量或互斥量保护。标准库的容器就没有提供这种保证：对同一个 vector 并发调用 const 的 size 是安全的，调用会触发惰性计算的 const 接口则不一定。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先写 const，再让编译器指出例外",
        text: "新写一个类时，先把所有不修改状态的成员函数都标上 const，把只读参数都写成 const 引用。编译不过的地方，就是需要 mutable 或者需要拆成两个重载的地方。反过来做（先不加 const，用到再说）几乎一定会漏，而漏掉的 const 会在某次重构时突然变成一堆编译错误。",
      },
    ],
    exercise: {
      title: "只读视图与惰性计数",
      brief:
        "实现 Reading：非 const 的 at 返回可写引用，const 的 at 只读且越界返回 -1，并用 mutable 计数器记录 const 读取次数。主程序通过 const 引用完成只读统计，再通过非 const 接口翻倍。",
      requirements: [
        "Reading 提供成对的 at 重载：非 const 返回 int&，const 返回值，两者都不做边界检查以外的额外处理",
        "const 版本先让 mutable 的 reads_ 加一，再判断下标，越界返回 -1",
        "total 必须是 const 成员函数，并通过 const 版本的 at 逐个累加",
        "主程序先用 const 引用输出原始 total，再用非 const 的 at 把每个元素翻倍，输出 doubled",
        "逐个查询输出 at 加下标与结果，负下标或越界一律输出 -1，最后输出 reads 计数",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <utility>
#include <vector>

class Reading {
public:
    explicit Reading(std::vector<int> values) : values_(std::move(values)) {}

    int& at(std::size_t index) { return values_[index]; }

    int at(std::size_t index) const {
        // TODO: 先累加 reads_，再对越界下标返回 -1
        return values_[index];
    }

    std::size_t size() const { return values_.size(); }

    int total() const {
        // TODO: 用 const 版本的 at 累加
        return 0;
    }

    std::size_t reads() const { return reads_; }

private:
    std::vector<int> values_;
    mutable std::size_t reads_ = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    std::vector<int> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        if (!(std::cin >> value)) return 0;
        values.push_back(value);
    }

    Reading readings(std::move(values));
    const Reading& view = readings;

    std::cout << "total: " << view.total() << '\\n';
    // TODO: 用非 const 的 at 翻倍，再输出 doubled
    // TODO: 读取查询次数与下标，逐行输出结果
    std::cout << "reads: " << view.reads() << '\\n';
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <utility>
#include <vector>

class Reading {
public:
    explicit Reading(std::vector<int> values) : values_(std::move(values)) {}

    int& at(std::size_t index) { return values_[index]; }

    int at(std::size_t index) const {
        ++reads_;
        if (index >= values_.size()) return -1;
        return values_[index];
    }

    std::size_t size() const { return values_.size(); }

    int total() const {
        int sum = 0;
        for (std::size_t i = 0; i < values_.size(); ++i) sum += at(i);
        return sum;
    }

    std::size_t reads() const { return reads_; }

private:
    std::vector<int> values_;
    mutable std::size_t reads_ = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    std::vector<int> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        if (!(std::cin >> value)) return 0;
        values.push_back(value);
    }

    Reading readings(std::move(values));
    const Reading& view = readings;

    std::cout << "total: " << view.total() << '\\n';

    for (std::size_t i = 0; i < readings.size(); ++i) readings.at(i) *= 2;
    std::cout << "doubled: " << view.total() << '\\n';

    int q = 0;
    if (!(std::cin >> q) || q < 0) q = 0;
    for (int i = 0; i < q; ++i) {
        long long raw = 0;
        if (!(std::cin >> raw)) break;
        std::cout << "at " << raw << ": " << view.at(static_cast<std::size_t>(raw)) << '\\n';
    }

    std::cout << "reads: " << view.reads() << '\\n';
    return 0;
}`,
      hint: "const 版本里先把 reads_ 加一，再处理越界，这样越界查询也会被计数，统计规则才一致。翻倍循环必须走非 const 的 readings.at(i)，它返回 int&，不会碰到计数器。查询用 long long 读入，负下标转成 size_t 后会变成极大值，正好被 const 版本的越界判断接住。",
      success: "现在同一个类同时提供了可写与只读两条路径，且只读路径的副作用被限制在一个 mutable 计数器里。接下来回看之前写过的类型：哪些成员函数还漏了 const，哪些 getter 应该改成返回 const 引用。",
      tests: [
        {
          name: "基础统计与两次查询",
          stdin: "5\n3 7 5 9 1\n2\n0\n4\n",
          expected: "total: 25\ndoubled: 50\nat 0: 6\nat 4: 2\nreads: 12\n",
        },
        {
          name: "空序列上的越界查询",
          stdin: "0\n2\n0\n5\n",
          expected: "total: 0\ndoubled: 0\nat 0: -1\nat 5: -1\nreads: 2\n",
        },
        {
          name: "负值与负下标",
          stdin: "3\n-4 0 6\n3\n1\n-1\n3\n",
          expected: "total: 2\ndoubled: 4\nat 1: 0\nat -1: -1\nat 3: -1\nreads: 9\n",
        },
        {
          name: "综合：重复查询与正负抵消",
          stdin: "4\n10 -20 30 -40\n5\n0\n0\n2\n3\n-7\n",
          expected: "total: -20\ndoubled: -40\nat 0: 20\nat 0: 20\nat 2: 60\nat 3: -80\nat -7: -1\nreads: 13\n",
        },
        {
          name: "综合：边界下标与倍数放大",
          stdin: "4\n1000000 -1000000 7 0\n4\n0\n3\n4\n-1\n",
          expected: "total: 7\ndoubled: 14\nat 0: 2000000\nat 3: 0\nat 4: -1\nat -1: -1\nreads: 12\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "const 与重载决议、移动语义的交界" },
      {
        type: "p",
        text: "const 参与重载决议：const 对象只能调用 const 成员函数，非 const 对象优先匹配非 const 版本。这带来一个常见困惑：在 const 成员函数内部调用另一个同名函数，选中的是 const 版本，因为 this 是 const 的。如果 const 版本内部需要复用非 const 版本的逻辑，常见做法是把实现放进一个私有函数，两个公开版本各自转调，避免用 const_cast 去调用自己。移动语义与 const 的关系更隐蔽：移动构造与移动赋值都接受非 const 右值引用，const 对象无法绑定 T&&，于是 std::move(const_obj) 会静默退化成拷贝，不会报错。把对象放进容器再声明为 const，之后就再也无法高效搬动它；需要长期只读又需要移动的场景，应该让对象保持非 const，只在使用的局部用 const 引用表达只读意图。",
      },
      {
        type: "code",
        title: "两个公开重载共享一份实现",
        code: `class Table {
public:
    const Row& row(std::size_t index) const { return rows_[index]; }
    Row& row(std::size_t index) { return rows_[index]; }

private:
    std::vector<Row> rows_;
};

// 在 const 成员函数里，this 的类型是 const Table*，
// 因此 rows_ 是 const std::vector<Row>，调用的是 const 版本。`,
      },
    ],
    quiz: [
      {
        q: "在 const 成员函数中对一个非 mutable 成员赋值，会发生什么？",
        options: [
          "运行时未定义行为",
          "编译错误，因为 this 的类型是 const T*",
          "自动转成对副本的修改",
          "编译通过，但只在 Release 下出错",
        ],
        answer: 1,
        explanation:
          "const 成员函数中 this 是 const T*，任何对非 mutable 成员的写入都会在编译期被拒绝。这正是 const 作为接口承诺能被工具检查的原因。",
      },
      {
        q: "std::move 一个 const 对象会发生什么？",
        options: [
          "调用移动构造函数，对象被掏空",
          "编译错误，const 对象不能移动",
          "退化成拷贝构造，因为 const 对象无法绑定 T&&",
          "对象被标记为可移动，但实际不动",
        ],
        answer: 2,
        explanation:
          "移动构造接受 T&&，const 对象只能绑定到 const T&，于是重载决议选中拷贝构造。整个过程静默发生，不会报错，因此更容易被忽视。",
      },
    ],
    interview: [
      {
        q: "为什么成员函数要尽量标 const？漏标会带来什么后果？",
        a: "const 成员函数是「这个操作不改变对象可观察状态」的编译期承诺，也是 const 对象、const 引用能调用它的前提。漏标不会立刻报错，但会让对象在只读上下文里不可用：一个按 const 引用传递的参数，只能调用 const 成员。问题会沿着调用链向上传染，最终逼得某一层放弃 const，或者被迫使用 const_cast。更麻烦的是漏标往往在重构时才暴露，那时改动面已经很大。习惯做法是先全部标 const，编译不过的地方才说明确实需要修改状态。",
      },
      {
        q: "mutable 和 const_cast 都能绕过 const，它们的边界分别在哪里？",
        a: "mutable 是类型设计的一部分，声明在成员上，只对 const 成员函数生效，语义是「这个字段的修改不改变对象的逻辑状态」，典型用途是缓存、惰性求值、调试计数和互斥量。它是有意为之的接口设计，审查时能看到。const_cast 是表达式层面的强制转换，可以去掉任意层的 const，风险高得多：对真正 const 的对象写入是未定义行为。它唯一合理的用途是适配签名缺 const 的旧接口，并且必须确认对方确实不写。两者都不改变「const 对象不可修改」这条基本规则。",
      },
    ],
  },
];
