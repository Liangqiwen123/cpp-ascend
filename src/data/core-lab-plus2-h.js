// Native Lab · Core 扩充（H 部分：函数与数据）。
// 三课分别覆盖文本格式化、pair/tuple 与 optional/expected 思路。
// 全部练习为纯 C++20、确定性 stdin/stdout，不依赖第三方库。
// concepts 只使用 p / h / code / callout / table / list / pipeline 七种块。

export const CORE_LAB_PLUS2_H_LESSONS = [
  {
    id: "string-format",
    trackId: "core",
    order: 9,
    chapter: "C09 / 文本格式化",
    title: "std::format：把排版写进格式串",
    subtitle: "宽度、对齐、进制与精度都由格式串描述，输出不再依赖流状态。",
    difficulty: 2,
    minutes: 22,
    tags: ["format", "格式串", "对齐", "精度", "format_to"],
    objectives: [
      "用 std::format 的占位符控制宽度、对齐、进制与精度",
      "分清编译期格式串检查与运行期 std::format_error 的边界",
      "用 std::format_to 追加到已有字符串，避免反复拼接临时串",
    ],
    concepts: [
      {
        type: "p",
        text: "格式化输出最容易被低估：数字对不对是一回事，列有没有对齐、金额有没有统一到两位小数、日志能不能被机器稳定解析，是另一回事。传统写法要么用 printf 的百分号占位符，要么反复设置 std::setw、std::setfill、std::fixed 这些流状态。前者的参数类型与占位符分离，写错只在运行期暴露；后者的状态会延续到后续输出，稍不留神就污染下一行。C++20 的 std::format 把格式集中到一个自解释的格式串里，参数按位置绑定，写错格式串通常直接编译失败。",
      },
      {
        type: "table",
        headers: ["排版需求", "格式串", "结果示例"],
        rows: [
          ["左对齐，宽度 8", "{:<8}", "C++20   "],
          ["右对齐，宽度 8", "{:>8}", "   C++20"],
          ["居中，宽度 8", "{:^8}", " C++20  "],
          ["用星号填充并居中，宽度 9", "{:*^9}", "**C++20**"],
          ["固定两位小数", "{:.2f}", "3.14"],
          ["零填充的十六进制，总宽 6", "{:#06x}", "0x00ff"],
        ],
      },
      {
        type: "code",
        title: "最小的 std::format 程序",
        code: `#include <format>
#include <iostream>
#include <string>

int main() {
    const std::string name = "C++20";

    std::cout << std::format("|{:<8}|{:>8}|{:^8}|\\n", name, name, name);
    std::cout << std::format("{:#06x} {:.2f}\\n", 255, 3.14159);
    return 0;
}`,
      },
      {
        type: "h",
        text: "对齐、填充与宽度",
      },
      {
        type: "p",
        text: "冒号后的完整语法是 [[fill]align][sign][#][0][width][.precision][L][type]。align 取小于号、大于号或尖号，分别表示左对齐、右对齐与居中；fill 是紧挨在 align 前面的一个字符，省略时用空格。字符串默认左对齐，数字默认右对齐。width 是最小宽度而不是最大宽度：内容更长时字段会自然撑开，不会截断，这一点在输出用户名或路径时要特别注意。",
      },
      {
        type: "code",
        title: "对齐与填充的组合",
        code: `#include <format>
#include <iostream>

int main() {
    std::cout << std::format("[{:<6}]\\n", "abc");   // [abc   ]
    std::cout << std::format("[{:>6}]\\n", "abc");   // [   abc]
    std::cout << std::format("[{:^6}]\\n", "abc");   // [ abc  ]
    std::cout << std::format("[{:*^6}]\\n", "abc");  // [*abc**]
    std::cout << std::format("[{:06.2f}]\\n", 3.5);  // [003.50]
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "格式串必须是编译期常量",
        text: "std::format 的格式串参数类型是 std::format_string，它要求传入常量表达式，因此把运行期拼出来的字符串直接交给 std::format 会编译失败。确实要在运行期决定格式时，改用 std::vformat，并把各个实参通过 std::make_format_args 打包，同时准备捕获 std::format_error。这是类型安全换来的约束，不是缺陷。",
      },
      {
        type: "h",
        text: "数字：进制、符号与精度",
      },
      {
        type: "table",
        headers: ["type", "含义", "示例"],
        rows: [
          ["d", "十进制整数", "{:d} 输出 42"],
          ["x / X", "小写 / 大写十六进制", "{:#x} 输出 0x2a"],
          ["b", "二进制", "{:#b} 输出 0b101010"],
          ["f", "定点小数", "{:.2f} 输出 42.00"],
          ["e / g", "科学计数 / 通用", "{:.3e} 输出 4.200e+01"],
          ["# 与 0", "前缀与补零", "{:#06x} 输出 0x002a"],
        ],
      },
      {
        type: "code",
        title: "format_to：往同一个缓冲区追加",
        code: `#include <format>
#include <iostream>
#include <iterator>
#include <string>

int main() {
    std::string out;
    for (int i = 0; i < 3; ++i) {
        std::format_to(std::back_inserter(out), "{:>3}: {:#04x}\\n", i, i);
    }
    std::cout << out;
    return 0;
}`,
      },
      {
        type: "p",
        text: "std::format 每次调用都会返回一个新字符串。循环里如果先把每一行 format 出来再用加号拼接，会产生大量短命临时对象。std::format_to 接受输出迭代器，直接把结果写进已有缓冲区，配合 std::back_inserter 就能稳定地追加到 std::string。它的返回值是新的输出位置，需要精确控制写入位置时可以继续传递。已知最终大小时，也可以先用 std::formatted_size 预留容量。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "字面量花括号要写两次",
        text: "格式串里的花括号是占位符语法。要输出真正的左花括号或右花括号，必须写成两个连续的花括号。自动编号与手动编号不能混用：要么全部写空花括号，要么全部写带下标的占位符。另外，{:L} 会启用 locale 相关的千分位与小数点，追求确定性输出时应保持在 classic locale。",
      },
    ],
    exercise: {
      title: "对齐的对账单",
      brief:
        "读取若干商品，按固定列宽输出对账单，最后给出总数量与总金额。金额以分为单位累加，避免逐行四舍五入后与总额对不上。",
      requirements: [
        "读取 n，随后 n 行 name qty price；name 不含空格，qty 为非负整数，price 为非负浮点数",
        "单价先按分四舍五入：unit_cents = llround(price * 100)，金额以分为单位累加",
        "每行输出 | {:<8} | {:>4} | {:>8.2f} | {:#06x} |，依次是 name、qty、金额、qty 的十六进制",
        "name 超过 8 个字符时不要截断，让字段自然撑开",
        "最后一行输出 TOTAL qty=<总数量> amount=<总金额，两位小数>",
        "所有内容先追加到同一个 std::string，最后一次性输出，不使用 printf 与 std::setw",
      ],
      starter: `#include <cmath>
#include <format>
#include <iostream>
#include <iterator>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string out;
    long long total_qty = 0;
    long long total_cents = 0;

    for (int i = 0; i < n; ++i) {
        std::string name;
        int qty = 0;
        double price = 0.0;
        std::cin >> name >> qty >> price;

        // TODO: 把单价与金额换算成整数分并累加

        // TODO: 用 std::format_to 追加一行表格
    }

    // TODO: 追加 TOTAL 行并输出 out

    return 0;
}`,
      solution: `#include <cmath>
#include <format>
#include <iostream>
#include <iterator>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string out;
    long long total_qty = 0;
    long long total_cents = 0;

    for (int i = 0; i < n; ++i) {
        std::string name;
        int qty = 0;
        double price = 0.0;
        std::cin >> name >> qty >> price;

        const long long unit_cents = std::llround(price * 100.0);
        const long long amount_cents = static_cast<long long>(qty) * unit_cents;
        total_qty += qty;
        total_cents += amount_cents;

        std::format_to(std::back_inserter(out),
                       "| {:<8} | {:>4} | {:>8.2f} | {:#06x} |\\n",
                       name, qty,
                       static_cast<double>(amount_cents) / 100.0, qty);
    }

    std::format_to(std::back_inserter(out),
                   "TOTAL qty={} amount={:.2f}\\n",
                   total_qty, static_cast<double>(total_cents) / 100.0);
    std::cout << out;
    return 0;
}`,
      hint: "冒号后先写对齐字符再写宽度，fill 紧挨在 align 前面。{:#06x} 的 0 表示补零，6 是包含 0x 前缀的总宽度。金额先换成整数分累加，最后除以 100.0 再格式化，能保证每行与总计使用同一套舍入结果。",
      success: "格式串把排版变成可以逐项 review 的契约。你已经能控制列宽、进制与精度，而不是被流状态牵着走。",
      tests: [
        {
          name: "基础两行",
          stdin: "2\nApple 3 4.10\nPear 12 1.99\n",
          expected:
            "| Apple    |    3 |    12.30 | 0x0003 |\n| Pear     |   12 |    23.88 | 0x000c |\nTOTAL qty=15 amount=36.18\n",
        },
        {
          name: "零数量与八字符名字",
          stdin: "1\nKeyboard 0 9.99\n",
          expected: "| Keyboard |    0 |     0.00 | 0x0000 |\nTOTAL qty=0 amount=0.00\n",
        },
        {
          name: "单价按分舍入",
          stdin: "3\nCable 2 1.239\nTape 1 0.005\nBox 10 0.10\n",
          expected:
            "| Cable    |    2 |     2.48 | 0x0002 |\n| Tape     |    1 |     0.01 | 0x0001 |\n| Box      |   10 |     1.00 | 0x000a |\nTOTAL qty=13 amount=3.49\n",
        },
        {
          name: "综合：长名字、宽字段与十六进制撑开",
          stdin:
            "3\nMechanicalKeyboard 4095 0.25\nWidget 16 12.5\nNut 0 0.01\n",
          expected:
            "| MechanicalKeyboard | 4095 |  1023.75 | 0x0fff |\n| Widget   |   16 |   200.00 | 0x0010 |\n| Nut      |    0 |     0.00 | 0x0000 |\nTOTAL qty=4111 amount=1223.75\n",
        },
        {
          name: "综合：零金额、长宽度与总计一致性",
          stdin:
            "4\nZero 0 99.99\nA 7 0.07\nLongerThanEight 100000 0.02\nTiny 1 0.004\n",
          expected:
            "| Zero     |    0 |     0.00 | 0x0000 |\n| A        |    7 |     0.49 | 0x0007 |\n| LongerThanEight | 100000 |  2000.00 | 0x186a0 |\n| Tiny     |    1 |     0.00 | 0x0001 |\nTOTAL qty=100008 amount=2000.49\n",
        },
      ],
    },
    quiz: [
      {
        q: "std::format(\"{:>6.2f}\", 3.14159) 的结果是什么？",
        options: ["  3.14", "3.14  ", "003.14", "3.1416"],
        answer: 0,
        explanation:
          "大于号表示右对齐，6 是最小宽度，.2f 表示定点两位小数。3.14 占四个字符，左侧补两个空格，总宽正好 6。",
      },
      {
        q: "关于 std::format 的格式串检查，下列说法正确的是？",
        options: [
          "格式串可以是任意运行期字符串，编译器都会检查",
          "C++20 要求格式串是常量表达式；运行期字符串应使用 std::vformat",
          "std::format 只接受整数参数",
          "占位符使用 %d 这样的 printf 语法",
        ],
        answer: 1,
        explanation:
          "std::format 的格式串参数是 std::format_string，通常要求编译期常量，因此能在编译期检查占位符与实参类型。运行期格式串必须走 std::vformat，并自行处理 std::format_error。",
      },
    ],
    interview: [
      {
        q: "std::format 相比 printf 和 iostream 解决了什么问题？",
        a: "printf 的格式串与参数分离，类型不匹配属于未定义行为，且无法直接格式化用户自定义类型；iostream 类型安全，但排版依赖会延续的流状态，拼接冗长。std::format 用位置占位符把两者结合：类型安全、格式串自解释、可在编译期检查，并能通过 std::formatter 特化扩展自定义类型。它也不依赖流的状态，局部格式化不会污染后续输出。",
      },
      {
        q: "std::format 的宽度单位是字节、码点还是显示宽度？",
        a: "C++20 通过 P1868 明确要求实现按显示宽度估算字符串的 width，目标是等宽终端里的列对齐。它不是字节数，也不是简单的码点数：实现按 Unicode 扩展字素簇估算，全角字符通常算两列，组合字符算零列。但估算依赖实现与版本，libstdc++ 与 libc++、Windows 与 POSIX 可能不同，emoji 的 ZWJ 序列与东亚模糊宽度字符仍可能有偏差；终端字体也不一定严格等宽。因此 width 是格式化层的显示宽度估计，不是像素宽度，也不能保证所有终端都完全对齐。",
      },
    ],
  },
  {
    id: "tuple-pair",
    trackId: "core",
    order: 10,
    chapter: "C10 / 元组与结构化绑定",
    title: "pair 与 tuple：一次返回多个结果",
    subtitle: "结构化绑定负责拆包，std::tie 负责比较，std::apply 负责展开。",
    difficulty: 1,
    minutes: 20,
    tags: ["pair", "tuple", "structured-binding", "tie", "apply"],
    objectives: [
      "用 pair 与 tuple 返回多个结果，并用结构化绑定解包",
      "用 std::tie 与字典序比较处理复合键与并列规则",
      "用 std::apply 把 tuple 展开成函数实参",
    ],
    concepts: [
      {
        type: "p",
        text: "一个函数只能直接返回一个值。当问题天然有多个输出时，常见做法是加输出参数、定义专用结构体，或者把结果打包成 pair 与 tuple。输出参数会让调用点出现一堆预先声明的变量，还容易漏判空指针；专用结构体可读性最好，但为一次性逻辑定义类型也有成本；pair 与 tuple 则是标准库提供的通用打包工具，适合结果马上就被解包、且字段含义在上下文中足够清楚的场景。",
      },
      {
        type: "code",
        title: "打包、访问与解包",
        code: `#include <iostream>
#include <string>
#include <tuple>
#include <utility>

std::pair<int, std::string> make_item() {
    return {7, "bolt"};
}

std::tuple<int, int, long long> stats() {
    return {3, 4, 25};
}

int main() {
    const auto [id, name] = make_item();
    const auto [a, b, square] = stats();

    std::cout << id << ' ' << name << '\\n';
    std::cout << a << ' ' << b << ' ' << square << '\\n';
    std::cout << std::get<0>(make_item()) << '\\n';
    return 0;
}`,
      },
      {
        type: "table",
        headers: ["方案", "优点", "代价"],
        rows: [
          ["pair", "两个值，标准库算法与容器直接支持", "字段名只有 first 与 second"],
          ["tuple", "任意个数，支持 apply 与字典序比较", "元素顺序成为隐式契约"],
          ["自定义 struct", "字段有名字，可加不变量与方法", "需要额外定义，通用算法不直接支持"],
          ["输出参数", "不产生打包对象", "调用点啰嗦，容易漏判空指针"],
        ],
      },
      {
        type: "h",
        text: "结构化绑定是解包，不是新容器",
      },
      {
        type: "code",
        title: "拷贝、引用与只读引用",
        code: `#include <iostream>
#include <utility>

int main() {
    std::pair<int, int> point{3, 4};

    auto [x, y] = point;          // 拷贝：改 x 不影响 point.first
    x = 100;
    std::cout << point.first << '\\n';  // 3

    auto& [rx, ry] = point;       // 引用：改 rx 就是改 point.first
    rx = 7;
    std::cout << point.first << '\\n';  // 7

    const auto& [cx, cy] = point; // 只读引用：不拷贝，也不能改
    std::cout << cx << ' ' << cy << '\\n';
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "元素顺序就是接口",
        text: "tuple 的下标没有语义，std::get<0> 与 std::get<1> 调换位置编译器不会报警。跨函数、跨文件传递 tuple 时，元素顺序变成隐式契约，后续加字段尤其危险。字段有明确业务含义、或需要长期维护时，定义一个有名字的 struct 更稳妥；tuple 更适合局部、短生命周期、马上解包的结果。",
      },
      {
        type: "h",
        text: "字典序比较与 std::tie",
      },
      {
        type: "p",
        text: "pair 与 tuple 的比较按字典序逐元素进行：先比第一个，相等再比第二个，依此类推。这个规则可以直接表达多关键字排序。若只想比较若干字段，std::tie 会把一组左值引用打包成 tuple，再参与比较；不需要的字段用 std::ignore 占位。注意 std::tie 生成的是引用 tuple，被引用的对象必须在比较期间保持有效。",
      },
      {
        type: "code",
        title: "多关键字比较",
        code: `#include <algorithm>
#include <iostream>
#include <string>
#include <tuple>
#include <vector>

struct Record {
    std::string name;
    int score;
    int time_ms;
};

int main() {
    std::vector<Record> rows{{"Ada", 90, 120}, {"Bob", 90, 100}, {"Cy", 85, 80}};

    std::sort(rows.begin(), rows.end(), [](const Record& a, const Record& b) {
        return std::tie(a.score, a.time_ms) < std::tie(b.score, b.time_ms);
    });

    for (const auto& row : rows) {
        std::cout << row.name << ' ' << row.score << ' ' << row.time_ms << '\\n';
    }
    return 0;
}`,
      },
      {
        type: "h",
        text: "std::apply：把 tuple 展开成实参",
      },
      {
        type: "code",
        title: "一次把四个字段交给 lambda",
        code: `#include <iostream>
#include <tuple>

int main() {
    const std::tuple<long long, long long, int, int> summary{10, 20, -3, 7};

    std::apply(
        [](long long sx, long long sy, int lo, int hi) {
            std::cout << "sum=(" << sx << ", " << sy << ") "
                      << "range=[" << lo << ", " << hi << "]\\n";
        },
        summary);
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "先解包，再决定要不要命名",
        text: "调用点马上就把 tuple 拆成有名字的变量时，tuple 是合适的；如果同一个 tuple 在多个函数之间传递，或者调用点只能看到 get<2>，就应该换成 struct。把这条判断标准放在心里，可以避免大量难以维护的位置元组。",
      },
    ],
    exercise: {
      title: "点集摘要与字典序",
      brief:
        "读取一组二维点，输出离原点最近与最远的点、坐标和、包围盒，以及字典序最小与最大的点。用 pair 存点，用 tuple 返回汇总，用结构化绑定与 std::apply 解包。",
      requirements: [
        "读取 n（n >= 1），随后 n 行 x y，均为 int",
        "实现 distance_squared，用 long long 计算 x*x + y*y，避免 int 溢出",
        "实现 nearest_point 与 farthest_point；距离平方并列时选择字典序更小的 pair",
        "实现 summarize，返回 tuple<long long, long long, int, int, int, int>，依次是 sum_x、sum_y、min_x、max_x、min_y、max_y",
        "main 中用结构化绑定解包结果，并用 std::apply 打印 sum 与 bbox",
        "依次输出五行：nearest: (x, y) d2=<距离平方>、farthest: (x, y) d2=<距离平方>、sum: (<sum_x>, <sum_y>)、bbox: x[<min_x>, <max_x>] y[<min_y>, <max_y>]、lex: min=(x, y) max=(x, y)",
        "lex 的 min 与 max 由 std::pair 的默认字典序决定",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <tuple>
#include <utility>
#include <vector>

long long distance_squared(const std::pair<int, int>& point) {
    const auto [x, y] = point;
    // TODO: 用 long long 计算 x*x + y*y
    return 0;
}

std::pair<int, int> nearest_point(const std::vector<std::pair<int, int>>& points) {
    // TODO: 距离平方最小；并列时取字典序更小的点
    return points.front();
}

std::pair<int, int> farthest_point(const std::vector<std::pair<int, int>>& points) {
    // TODO: 距离平方最大；并列时取字典序更小的点
    return points.front();
}

std::tuple<long long, long long, int, int, int, int>
summarize(const std::vector<std::pair<int, int>>& points) {
    // TODO: 汇总 sum_x、sum_y 与包围盒
    return {0, 0, 0, 0, 0, 0};
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<std::pair<int, int>> points;
    points.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int x = 0;
        int y = 0;
        std::cin >> x >> y;
        points.emplace_back(x, y);
    }

    // TODO: 调用三个函数，用结构化绑定解包并输出五行

    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <tuple>
#include <utility>
#include <vector>

long long distance_squared(const std::pair<int, int>& point) {
    const auto [x, y] = point;
    return static_cast<long long>(x) * x + static_cast<long long>(y) * y;
}

std::pair<int, int> nearest_point(const std::vector<std::pair<int, int>>& points) {
    std::pair<int, int> best = points.front();
    long long best_distance = distance_squared(best);
    for (const auto& point : points) {
        const long long distance = distance_squared(point);
        if (std::tie(distance, point) < std::tie(best_distance, best)) {
            best = point;
            best_distance = distance;
        }
    }
    return best;
}

std::pair<int, int> farthest_point(const std::vector<std::pair<int, int>>& points) {
    std::pair<int, int> best = points.front();
    long long best_distance = distance_squared(best);
    for (const auto& point : points) {
        const long long distance = distance_squared(point);
        if (std::tie(best_distance, point) < std::tie(distance, best)) {
            best = point;
            best_distance = distance;
        }
    }
    return best;
}

std::tuple<long long, long long, int, int, int, int>
summarize(const std::vector<std::pair<int, int>>& points) {
    long long sum_x = 0;
    long long sum_y = 0;
    int min_x = points.front().first;
    int max_x = min_x;
    int min_y = points.front().second;
    int max_y = min_y;

    for (const auto& [x, y] : points) {
        sum_x += x;
        sum_y += y;
        min_x = std::min(min_x, x);
        max_x = std::max(max_x, x);
        min_y = std::min(min_y, y);
        max_y = std::max(max_y, y);
    }
    return {sum_x, sum_y, min_x, max_x, min_y, max_y};
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;

    std::vector<std::pair<int, int>> points;
    points.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int x = 0;
        int y = 0;
        std::cin >> x >> y;
        points.emplace_back(x, y);
    }

    const auto [near_x, near_y] = nearest_point(points);
    const auto [far_x, far_y] = farthest_point(points);
    const auto summary = summarize(points);

    std::cout << "nearest: (" << near_x << ", " << near_y << ") d2="
              << distance_squared({near_x, near_y}) << '\\n';
    std::cout << "farthest: (" << far_x << ", " << far_y << ") d2="
              << distance_squared({far_x, far_y}) << '\\n';

    std::apply(
        [](long long sum_x, long long sum_y, int min_x, int max_x, int min_y, int max_y) {
            std::cout << "sum: (" << sum_x << ", " << sum_y << ")\\n";
            std::cout << "bbox: x[" << min_x << ", " << max_x << "] y["
                      << min_y << ", " << max_y << "]\\n";
        },
        summary);

    const auto [min_it, max_it] = std::minmax_element(points.begin(), points.end());
    std::cout << "lex: min=(" << min_it->first << ", " << min_it->second
              << ") max=(" << max_it->first << ", " << max_it->second << ")\\n";
    return 0;
}`,
      hint: "距离平方用 long long 累加，1e9 量级的坐标也不会溢出。并列时用 std::tie 把距离与坐标绑成复合键：最近点比较 (distance, point)，最远点把 best_distance 放到左边、distance 放到右边。std::minmax_element 对 pair 使用默认字典序，一次拿到最小与最大点。",
      success: "多个返回值不必再靠输出参数。pair 与 tuple 把结果打包，结构化绑定再把它拆回有名字的变量。",
      tests: [
        {
          name: "基础五点",
          stdin: "5\n3 4\n1 0\n0 1\n-3 -1\n4 5\n",
          expected:
            "nearest: (0, 1) d2=1\nfarthest: (4, 5) d2=41\nsum: (5, 9)\nbbox: x[-3, 4] y[-1, 5]\nlex: min=(-3, -1) max=(4, 5)\n",
        },
        {
          name: "单点退化",
          stdin: "1\n0 0\n",
          expected:
            "nearest: (0, 0) d2=0\nfarthest: (0, 0) d2=0\nsum: (0, 0)\nbbox: x[0, 0] y[0, 0]\nlex: min=(0, 0) max=(0, 0)\n",
        },
        {
          name: "距离全部并列",
          stdin: "4\n1 0\n-1 0\n0 1\n0 -1\n",
          expected:
            "nearest: (-1, 0) d2=1\nfarthest: (-1, 0) d2=1\nsum: (0, 0)\nbbox: x[-1, 1] y[-1, 1]\nlex: min=(-1, 0) max=(1, 0)\n",
        },
        {
          name: "综合：大坐标、溢出边界与距离并列",
          stdin:
            "6\n1000000000 0\n-1000000000 0\n0 1000000000\n0 -1000000000\n999999999 1\n1 999999999\n",
          expected:
            "nearest: (1, 999999999) d2=999999998000000002\nfarthest: (-1000000000, 0) d2=1000000000000000000\nsum: (1000000000, 1000000000)\nbbox: x[-1000000000, 1000000000] y[-1000000000, 1000000000]\nlex: min=(-1000000000, 0) max=(1000000000, 0)\n",
        },
        {
          name: "综合：重复点、负坐标与字典序",
          stdin:
            "8\n2 3\n3 2\n2 3\n-1 2\n-1 2\n0 0\n1 1\n-2 -2\n",
          expected:
            "nearest: (0, 0) d2=0\nfarthest: (2, 3) d2=13\nsum: (4, 11)\nbbox: x[-2, 3] y[-2, 3]\nlex: min=(-2, -2) max=(3, 2)\n",
        },
      ],
    },
    quiz: [
      {
        q: "执行 auto [x, y] = point; 之后修改 x，会怎样？",
        options: [
          "point.first 同步改变",
          "只修改副本，point 不变",
          "编译错误，结构化绑定不可修改",
          "x 是 point.first 的引用",
        ],
        answer: 1,
        explanation:
          "不带引用限定符的结构化绑定会拷贝元素，x 与 y 是独立变量。要修改原对象应写 auto& [x, y] = point；只读且不想拷贝则写 const auto&。",
      },
      {
        q: "std::tie(a, b) < std::tie(c, d) 的比较语义是什么？",
        options: [
          "比较两个 tuple 对象的地址",
          "先比 a 与 c，相等再比 b 与 d 的字典序",
          "比较 tuple 占用的字节数",
          "只比较 a 与 c，忽略 b 与 d",
        ],
        answer: 1,
        explanation:
          "std::tie 生成由左值引用组成的 tuple，tuple 的比较是逐元素字典序：先比第一个元素，相等才继续比第二个。它常用来表达多关键字排序。",
      },
    ],
    interview: [
      {
        q: "什么时候该返回 tuple，什么时候该定义 struct？",
        a: "结果只在局部使用、调用点立刻用结构化绑定拆开、或写泛型转发代码时，tuple 很合适，省去为一次性组合定义类型。若字段有明确业务含义、需要在多个函数间传递、要维护不变量、要添加方法，或字段顺序可能演化，就应该定义 struct。tuple 的下标没有语义，字段顺序一旦成为跨模块契约，后续增删字段很容易静默出错。",
      },
      {
        q: "std::apply 是如何把 tuple 展开成函数实参的？",
        a: "std::apply 先取得 tuple 的长度 N，生成 0 到 N-1 的编译期下标序列 std::index_sequence，再用包展开调用目标可调用对象，实参是 std::get<I>(tuple)。因此所有下标在编译期确定，没有运行期循环与额外分配。它对 std::pair、std::tuple 以及满足 tuple 协议的类型都适用，内部通常通过 std::invoke 转发，所以成员函数指针与成员指针也能作为目标。",
      },
    ],
  },
  {
    id: "optional-expected",
    trackId: "core",
    order: 11,
    chapter: "C11 / 可选值与错误",
    title: "optional 与 expected：让失败进入类型",
    subtitle: "当结果可能缺席，返回值就不该再用 -1 或空串来暗示。",
    difficulty: 2,
    minutes: 22,
    tags: ["optional", "expected", "from_chars", "error-handling", "nullopt"],
    objectives: [
      "用 std::optional 表达可能缺席的值，并安全地检查与取值",
      "区分没有值与值为零，避免用哨兵值承载失败",
      "在 C++20 中用 optional 加错误枚举模拟 std::expected 的失败路径",
    ],
    concepts: [
      {
        type: "p",
        text: "很多函数天然可能没有结果：在表里查不到键、字符串不是合法数字、除数为零。传统做法是约定一个哨兵值，例如找不到返回 -1、解析失败返回空串、坐标无效返回 NaN。哨兵的问题在于它和合法值共用同一个类型：调用者必须记住哪个值是特殊的，编译器无法帮忙检查，-1 本身也可能是合法数据。std::optional 把有没有值编码进类型，让缺席成为接口的一部分。",
      },
      {
        type: "code",
        title: "optional 的基本用法",
        code: `#include <iostream>
#include <optional>
#include <string>

std::optional<int> find_index(const std::string& text, char target) {
    for (std::size_t i = 0; i < text.size(); ++i) {
        if (text[i] == target) return static_cast<int>(i);
    }
    return std::nullopt;
}

int main() {
    if (const auto index = find_index("native", 't')) {
        std::cout << "found at " << *index << '\\n';
    } else {
        std::cout << "not found\\n";
    }

    const auto missing = find_index("native", 'z');
    std::cout << missing.value_or(-1) << '\\n';
    return 0;
}`,
      },
      {
        type: "table",
        headers: ["表达方式", "能否表示缺席", "能否说明原因", "典型问题"],
        rows: [
          ["哨兵值", "能，但靠约定", "不能", "与合法值冲突，检查容易漏"],
          ["返回指针", "能，空指针", "不能", "所有权与生命周期不清晰"],
          ["std::optional", "能，类型明确", "不能", "只回答有没有值"],
          ["std::expected", "能", "能，携带错误类型", "C++23 才有标准库支持"],
          ["std::variant", "能，作为一种分支", "能，但分支无主次", "访问需要 visit，语义不够直接"],
        ],
      },
      {
        type: "h",
        text: "访问 optional 的三种方式",
      },
      {
        type: "code",
        title: "检查、取值与默认值",
        code: `#include <iostream>
#include <optional>

int main() {
    std::optional<int> value{42};

    if (value.has_value()) {
        std::cout << value.value() << '\\n';
        std::cout << *value << '\\n';
        std::cout << value.value_or(0) << '\\n';
    }

    value.reset();
    std::cout << value.has_value() << '\\n';
    std::cout << value.value_or(-1) << '\\n';
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "空 optional 解引用是未定义行为",
        text: "对空的 optional 使用 operator* 或 operator-> 属于未定义行为，不会抛异常，也不保证崩溃。value() 在空状态下会抛 std::bad_optional_access，适合确实认为值一定存在、否则就是程序错误的场景。无论选哪种，先检查 has_value 或直接写 if (opt) 才是正解。另外，optional 不能存放引用，optional<int&> 不合法。",
      },
      {
        type: "h",
        text: "optional 只回答有没有，不回答为什么",
      },
      {
        type: "p",
        text: "解析失败可能是因为没有数字、数值溢出，也可能是因为后面还有多余字符。这三种情况对调用者完全不同：前者通常可以跳过，溢出可能需要换更宽的类型，尾随字符则提示输入格式有问题。std::optional 只能告诉你失败，无法携带原因。C++23 的 std::expected<T, E> 把成功值与错误值放进同一个返回类型，错误类型 E 可以是枚举、错误码或自定义错误结构体，调用者既能判断成功与否，也能读取具体原因。",
      },
      {
        type: "code",
        title: "std::expected 的形态（C++23）",
        code: `#include <charconv>
#include <expected>
#include <string_view>
#include <system_error>

enum class ParseError { not_a_number, out_of_range, trailing };

std::expected<int, ParseError> parse_int(std::string_view token) {
    int value = 0;
    const char* first = token.data();
    const char* last = token.data() + token.size();
    const auto [ptr, ec] = std::from_chars(first, last, value);

    if (ec == std::errc::invalid_argument) return std::unexpected(ParseError::not_a_number);
    if (ec == std::errc::result_out_of_range) return std::unexpected(ParseError::out_of_range);
    if (ptr != last) return std::unexpected(ParseError::trailing);
    return value;
}`,
      },
      {
        type: "p",
        text: "C++20 没有 std::expected，但可以用同样的思路自己搭一个 Result：成员是一个 std::optional<T> 和一个错误枚举，约定两者恰好有一个有效。成功时 optional 有值、错误为 none；失败时 optional 为空、错误说明原因。也可以用 std::variant<T, E> 表达二选一，再用 std::visit 分派。关键不是名字，而是把失败原因从注释与约定搬进类型，让调用者无法忽略。",
      },
      {
        type: "code",
        title: "C++20 的 Result 形态",
        code: `#include <charconv>
#include <optional>
#include <string_view>
#include <system_error>

enum class ParseError { none, not_a_number, out_of_range, trailing };

struct ParseResult {
    std::optional<int> value;
    ParseError error = ParseError::none;
};

ParseResult parse_int(std::string_view token) {
    int value = 0;
    const char* first = token.data();
    const char* last = token.data() + token.size();
    const auto [ptr, ec] = std::from_chars(first, last, value);

    if (ec == std::errc::invalid_argument) {
        return {std::nullopt, ParseError::not_a_number};
    }
    if (ec == std::errc::result_out_of_range) {
        return {std::nullopt, ParseError::out_of_range};
    }
    if (ec != std::errc{}) {
        return {std::nullopt, ParseError::not_a_number};
    }
    if (ptr != last) {
        return {std::nullopt, ParseError::trailing};
    }
    return {value, ParseError::none};
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "from_chars 比 stoi 更适合解析协议字段",
        text: "std::from_chars 不分配、不抛异常、不受 locale 影响，解析失败通过 ec 与 ptr 返回。它不会跳过前导空白，也不接受加号；只写 from_chars 而不检查 ptr 是否到达末尾，会把 12x 当成 12。先看 ec，再看 ptr，最后才相信 value，是使用它的固定顺序。",
      },
      {
        type: "p",
        text: "C++23 还给 optional 与 expected 增加了 and_then、transform、or_else 等单子式操作，可以把连续的可能失败串成一条链，避免层层嵌套的 if。C++20 里需要手写等价的提前返回：失败就立刻 return，成功就继续。无论用哪种写法，都要保持一个不变量：值存在时错误为 none，值不存在时错误不是 none。只有不变量稳定，调用者才敢只检查其中一边。",
      },
    ],
    exercise: {
      title: "解析汇总与均值",
      brief:
        "读取一组 token，逐个解析成 int，统计合法值之和与个数，报告第一个非法 token 的原因，并在没有合法值时明确输出均值缺席。",
      requirements: [
        "读取 n（n >= 0），随后读取 n 个不含空格的 token",
        "实现 ParseResult parse_int(std::string_view)，内部使用 std::from_chars，禁止使用 std::stoi",
        "错误分类为 not-a-number、out-of-range、trailing；成功时 value 有值且 error 为 none",
        "输出 sum、valid、invalid 三行，sum 使用 long long",
        "valid 大于 0 时输出 mean: <两位小数>，否则输出 mean: undefined",
        "第一个非法 token 输出 first_error: #<从 1 开始的序号> <token> <原因>；全部合法输出 first_error: none",
        "不得用 -1、0 或空串作为解析失败的哨兵",
      ],
      starter: `#include <charconv>
#include <format>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>
#include <system_error>

enum class ParseError {
    none,
    not_a_number,
    out_of_range,
    trailing,
};

struct ParseResult {
    std::optional<int> value;
    ParseError error = ParseError::none;
};

const char* error_name(ParseError error) {
    switch (error) {
        case ParseError::none:
            return "none";
        case ParseError::not_a_number:
            return "not-a-number";
        case ParseError::out_of_range:
            return "out-of-range";
        case ParseError::trailing:
            return "trailing";
    }
    return "unknown";
}

ParseResult parse_int(std::string_view token) {
    int value = 0;
    // TODO: 用 std::from_chars 解析，并区分三种错误
    return {};
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    long long sum = 0;
    int valid = 0;
    int invalid = 0;
    bool has_error = false;

    for (int i = 1; i <= n; ++i) {
        std::string token;
        std::cin >> token;

        // TODO: 解析 token，累加合法值，记录第一个错误
    }

    // TODO: 输出 sum、valid、invalid、mean 与 first_error

    return 0;
}`,
      solution: `#include <charconv>
#include <format>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>
#include <system_error>

enum class ParseError {
    none,
    not_a_number,
    out_of_range,
    trailing,
};

struct ParseResult {
    std::optional<int> value;
    ParseError error = ParseError::none;
};

const char* error_name(ParseError error) {
    switch (error) {
        case ParseError::none:
            return "none";
        case ParseError::not_a_number:
            return "not-a-number";
        case ParseError::out_of_range:
            return "out-of-range";
        case ParseError::trailing:
            return "trailing";
    }
    return "unknown";
}

ParseResult parse_int(std::string_view token) {
    int value = 0;
    const char* const first = token.data();
    const char* const last = token.data() + token.size();
    const auto [ptr, ec] = std::from_chars(first, last, value);

    if (ec == std::errc::invalid_argument) {
        return {std::nullopt, ParseError::not_a_number};
    }
    if (ec == std::errc::result_out_of_range) {
        return {std::nullopt, ParseError::out_of_range};
    }
    if (ec != std::errc{}) {
        return {std::nullopt, ParseError::not_a_number};
    }
    if (ptr != last) {
        return {std::nullopt, ParseError::trailing};
    }
    return {value, ParseError::none};
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) return 0;

    long long sum = 0;
    int valid = 0;
    int invalid = 0;
    bool has_error = false;
    int error_index = 0;
    std::string error_token;
    ParseError first_error = ParseError::none;

    for (int i = 1; i <= n; ++i) {
        std::string token;
        std::cin >> token;
        const ParseResult result = parse_int(token);
        if (result.value.has_value()) {
            sum += *result.value;
            ++valid;
        } else {
            ++invalid;
            if (!has_error) {
                has_error = true;
                error_index = i;
                error_token = token;
                first_error = result.error;
            }
        }
    }

    std::cout << "sum: " << sum << '\\n';
    std::cout << "valid: " << valid << '\\n';
    std::cout << "invalid: " << invalid << '\\n';

    if (valid > 0) {
        const double mean = static_cast<double>(sum) / valid;
        std::cout << std::format("mean: {:.2f}\\n", mean);
    } else {
        std::cout << "mean: undefined\\n";
    }

    if (has_error) {
        std::cout << "first_error: #" << error_index << ' ' << error_token
                  << ' ' << error_name(first_error) << '\\n';
    } else {
        std::cout << "first_error: none\\n";
    }
    return 0;
}`,
      hint: "from_chars 返回 ptr 与 ec：invalid_argument 表示没有数字，result_out_of_range 表示溢出；两者都为空时还要检查 ptr 是否走到 token 末尾，否则就是 trailing。optional 只表示有没有值，具体原因放在 ParseError 里。",
      success: "失败路径终于有了类型。optional 表达缺席，错误枚举表达原因，调用者不必再猜 -1 是什么意思。",
      tests: [
        {
          name: "全部合法",
          stdin: "3\n10 -4 6\n",
          expected: "sum: 12\nvalid: 3\ninvalid: 0\nmean: 4.00\nfirst_error: none\n",
        },
        {
          name: "空输入与缺席均值",
          stdin: "0\n",
          expected:
            "sum: 0\nvalid: 0\ninvalid: 0\nmean: undefined\nfirst_error: none\n",
        },
        {
          name: "零值不等于没有值",
          stdin: "2\n0 abc\n",
          expected:
            "sum: 0\nvalid: 1\ninvalid: 1\nmean: 0.00\nfirst_error: #2 abc not-a-number\n",
        },
        {
          name: "综合：整数边界、加号与尾随字符",
          stdin:
            "8\n2147483647 -2147483648 2147483648 -2147483649 +5 12x -0 0007\n",
          expected:
            "sum: 6\nvalid: 4\ninvalid: 4\nmean: 1.50\nfirst_error: #3 2147483648 out-of-range\n",
        },
        {
          name: "综合：全部失败与尾随字符优先报告",
          stdin: "4\n1e3 2147483648 +5 99x\n",
          expected:
            "sum: 0\nvalid: 0\ninvalid: 4\nmean: undefined\nfirst_error: #1 1e3 trailing\n",
        },
      ],
    },
    quiz: [
      {
        q: "std::optional<int> value; 随后执行 *value 会发生什么？",
        options: [
          "返回 0",
          "抛出 std::bad_optional_access",
          "未定义行为",
          "编译错误",
        ],
        answer: 2,
        explanation:
          "operator* 不做运行期检查，对空 optional 解引用是未定义行为；value() 才会在空状态下抛 std::bad_optional_access。访问前应检查 has_value 或直接写 if (value)。",
      },
      {
        q: "为什么用 optional 而不是返回 -1 表示解析失败？",
        options: [
          "optional 的运行速度一定更快",
          "-1 本身可能是合法结果，optional 把缺席写进类型",
          "optional 会自动生成错误信息",
          "-1 不能用于 int 类型",
        ],
        answer: 1,
        explanation:
          "哨兵值与合法值共用类型，调用者必须记住约定，编译器无法检查；-1 也可能是合法输入。optional 用类型明确区分有值与无值，调用点必须显式处理缺席。",
      },
    ],
    interview: [
      {
        q: "optional、expected、variant 与异常各自适合什么场景？",
        a: "optional 适合只关心有没有值、不需要解释原因的查询。expected 适合需要携带具体错误、又不想用异常的返回值式错误处理，它是 C++23 才进入标准库的类型。variant 适合在几个地位平等的备选类型之间做选择，错误只是其中一种分支，访问要 visit。异常适合罕见、无法在本地处理、需要跨层传播的失败；在 noexcept 边界、硬实时路径或禁异常环境里应改用返回值式错误。选择标准是失败是否可预期、调用者能否本地处理、以及错误信息要携带多少。",
      },
      {
        q: "在 C++20 里如何模拟 expected？错误类型应该怎么设计？",
        a: "可以用一个 Result 结构体，成员是 std::optional<T> 与错误枚举 E，并约定二者恰好一个有效；也可以用 std::variant<T, E> 表达二选一，再用 visit 分派。错误类型建议用 enum class 表达稳定的错误码，在边界层再映射成用户可读的消息，不要把 std::string 当错误码塞进热路径。还应提供工厂函数与 bool 转换，保持值存在时错误为 none 的不变量。C++23 的 expected 额外提供 and_then、transform、or_else 等链式操作，C++20 可以用提前返回模拟同样的控制流。",
      },
    ],
  },
];
