// Native Lab · 语言基础扩建 D 卷
// 范围 for、switch 初始化与三路比较三个主题，全部为纯 C++20 stdin/stdout 实验。
// 每课五组自动测试，其中后两组为综合测试，覆盖多个学习目标。
export const CORE_LAB_PLUS2_D_LESSONS = [
  {
    id: "range-for",
    trackId: "core",
    order: 0,
    chapter: "C13 / 范围 for 遍历",
    title: "范围 for：把遍历写成契约",
    subtitle: "从编译器展开到引用绑定，一次讲清拷贝、修改与悬垂。",
    difficulty: 1,
    minutes: 20,
    tags: ["range-for", "迭代", "引用", "生命周期"],
    objectives: [
      "说出范围 for 的展开步骤，以及 begin 与 end 的查找顺序",
      "按意图选择 auto、auto&、const auto& 与 auto&& 四种声明",
      "识别临时范围、代理引用与遍历中修改容器这三类陷阱",
    ],
    concepts: [
      {
        type: "p",
        text: "范围 for 把“从第一个元素走到最后一个元素”的样板代码收进语法里。它没有引入新的遍历能力，而是把迭代器协议包装成更容易读的形式：你声明一个元素变量，编译器负责取 begin、比较 end、递增迭代器。理解这层展开，才能解释为什么改引用会影响容器，为什么 auto 会偷偷拷贝，以及为什么某些写法在循环第一轮就悬垂。",
      },
      {
        type: "h",
        text: "展开之后，它仍是一段普通循环",
      },
      {
        type: "code",
        title: "范围 for 的展开形态",
        code: `for (const auto& value : values) {
    std::cout << value << '\\n';
}

// 大致等价于：
{
    auto&& __range = values;
    auto __begin = std::begin(__range);
    auto __end = std::end(__range);
    for (; __begin != __end; ++__begin) {
        const auto& value = *__begin;
        std::cout << value << '\\n';
    }
}`,
      },
      {
        type: "p",
        text: "真实规则会先找成员的 begin 与 end，再通过 ADL 找自由函数；数组则直接得到首尾指针。也就是说，一个类型只要提供了合适的 begin 与 end，就能被范围 for 遍历，不需要继承任何基类。C++20 还允许在范围声明前写一条初始化语句，例如 for (int i = 0; auto value : values)，但 i 与 value 的生命周期都只到循环结束。",
      },
      {
        type: "h",
        text: "四种声明，四种契约",
      },
      {
        type: "table",
        headers: ["写法", "绑定方式", "能否修改元素", "典型场景"],
        rows: [
          ["for (auto value : values)", "元素的副本", "不能，修改只影响副本", "int 等拷贝便宜的标量"],
          ["for (auto& value : values)", "左值引用", "能", "原地修改容器元素"],
          ["for (const auto& value : values)", "常左值引用", "不能", "只读且避免字符串等昂贵拷贝"],
          ["for (auto&& value : values)", "转发引用", "取决于范围是否为 const", "泛型代码，保留值类别"],
        ],
      },
      {
        type: "code",
        title: "按意图选择绑定方式",
        code: `std::vector<int> values{1, 2, 3};
for (int& value : values) {
    value *= 2;
}

const std::vector<std::string> names{"Ada", "Linus"};
for (const auto& name : names) {
    std::cout << name << '\\n';
}

for (auto&& value : values) {
    value += 1;
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "默认写 const auto&",
        text: "只读遍历时优先写 const auto&：它既不拷贝，也明确表达不会修改。需要修改才写 auto&；只有确认拷贝便宜、并且确实想要独立副本时才写 auto。泛型代码里用 auto&& 保留值类别，但不要在普通业务循环里为了显得高级而滥用。",
      },
      {
        type: "h",
        text: "临时范围与悬垂",
      },
      {
        type: "p",
        text: "如果范围表达式本身产生临时对象，例如 make_vector()，这个临时对象会绑定到编译器生成的引用上，寿命延长到整个循环结束，所以 for (const auto& value : make_vector()) 是安全的。但临时对象内部再调用一个返回引用的成员函数，情况就不同：引用指向的对象可能在循环开始前已经销毁。C++20 下 for (const auto& word : Payload{}.items()) 是典型的悬垂写法，C++23 才通过延长范围初始化器中的所有临时对象修掉了这个坑。跨标准写库代码时，先把范围存成具名变量，永远是最稳的选择。",
      },
      {
        type: "code",
        title: "临时对象里的引用",
        code: `struct Payload {
    std::vector<std::string> words;
    std::vector<std::string>& items() { return words; }
};

// C++20：Payload 临时对象在范围初始化结束时销毁，items() 的引用悬垂
for (const auto& word : Payload{}.items()) {
    std::cout << word << '\\n';
}

// 稳妥写法：让范围拥有明确的生命周期
Payload payload;
for (const auto& word : payload.items()) {
    std::cout << word << '\\n';
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "循环里不要改变容器结构",
        text: "范围 for 在循环开始前就取好了 begin 与 end。循环体里对 vector 做 push_back、erase 或 clear，可能让迭代器失效，也可能让 end 失效；继续解引用就是未定义行为。需要边遍历边删除时，改用显式迭代器并接收 erase 的返回值，或者先记录再统一处理。",
      },
      {
        type: "p",
        text: "标准库里有少数容器不返回真正的元素引用，std::vector<bool> 就是代表：它按位存储，解引用迭代器得到的是一个代理对象。for (auto& bit : flags) 无法把非 const 左值引用绑定到代理，通常直接编译失败；for (auto bit : flags) 虽然能通过代理写回，但 bit 的类型不是 bool&，不能传给需要 bool& 的接口。泛型代码里写 auto&&，普通代码里读值就用 auto，并把代理当成值来用。",
      },
    ],
    exercise: {
      title: "库存盘点：统计与原地钳制",
      brief:
        "读取一组整数，用范围 for 完成统计、原地钳制与格式化输出。输入共三行：元素个数 n、n 个整数、钳制区间 low 与 high。",
      requirements: [
        "使用范围 for 统计与改写，不要用下标循环遍历 vector",
        "sum 使用 long long 累加，避免多个大整数相加时溢出",
        "统计偶数的个数与最大值，输入保证 n 至少为 1",
        "用 int& 的范围 for 把每个元素钳制到闭区间 [low, high]，并统计实际被改变的元素数",
        "values 行按原顺序输出，元素之间一个空格，行末换行",
      ],
      starter: `#include <iostream>
#include <limits>
#include <vector>

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<int> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        values.push_back(value);
    }

    int low = 0;
    int high = 0;
    std::cin >> low >> high;

    long long sum = 0;
    int even = 0;
    int max_value = std::numeric_limits<int>::min();
    // 用一个只读的范围 for 统计 sum、even 与 max_value

    int changed = 0;
    // 用 int& 的范围 for 原地钳制，并统计 changed

    std::cout << "sum=" << sum << '\\n';
    std::cout << "even=" << even << '\\n';
    std::cout << "max=" << max_value << '\\n';
    std::cout << "changed=" << changed << '\\n';
    std::cout << "values=";
    for (const int& value : values) {
        std::cout << value << ' ';
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <limits>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n) || n <= 0) return 0;
    std::vector<int> values;
    values.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        int value = 0;
        std::cin >> value;
        values.push_back(value);
    }

    int low = 0;
    int high = 0;
    std::cin >> low >> high;

    long long sum = 0;
    int even = 0;
    int max_value = std::numeric_limits<int>::min();
    for (const int value : values) {
        sum += value;
        if (value % 2 == 0) ++even;
        if (value > max_value) max_value = value;
    }

    int changed = 0;
    for (int& value : values) {
        const int clamped = value < low ? low : (value > high ? high : value);
        if (clamped != value) {
            value = clamped;
            ++changed;
        }
    }

    std::cout << "sum=" << sum << '\\n';
    std::cout << "even=" << even << '\\n';
    std::cout << "max=" << max_value << '\\n';
    std::cout << "changed=" << changed << '\\n';
    std::cout << "values=";
    bool first = true;
    for (const int& value : values) {
        if (!first) std::cout << ' ';
        std::cout << value;
        first = false;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint:
        "统计阶段用 const int 或 const auto& 按值/只读遍历，避免在统计时修改元素。钳制阶段必须用 int&，否则改的是副本。输出时用 first 标记控制空格，比先输出再退格更可靠。",
      success:
        "你已经能按意图选择元素绑定方式。范围 for 不再是语法糖，而是一份关于拷贝、修改与生命周期的契约。",
      tests: [
        {
          name: "基础统计",
          stdin: "4\n3 -2 7 0\n0 5\n",
          expected: "sum=8\neven=2\nmax=7\nchanged=2\nvalues=3 0 5 0\n",
        },
        {
          name: "负数与零",
          stdin: "3\n-5 -4 -3\n-10 0\n",
          expected: "sum=-12\neven=1\nmax=-3\nchanged=0\nvalues=-5 -4 -3\n",
        },
        {
          name: "单元素钳制",
          stdin: "1\n42\n100 200\n",
          expected: "sum=42\neven=1\nmax=42\nchanged=1\nvalues=100\n",
        },
        {
          name: "综合：累加溢出与偶数统计",
          stdin: "3\n2000000000 2000000000 2000000000\n0 2000000000\n",
          expected:
            "sum=6000000000\neven=3\nmax=2000000000\nchanged=0\nvalues=2000000000 2000000000 2000000000\n",
        },
        {
          name: "综合：原地改写与顺序保持",
          stdin: "5\n-1 0 1 2 3\n1 1\n",
          expected: "sum=5\neven=2\nmax=3\nchanged=4\nvalues=1 1 1 1 1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "范围 for 与 C++20 ranges",
      },
      {
        type: "p",
        text: "C++20 的 ranges 把范围变成一等对象，views 可以惰性组合。范围 for 可以直接遍历 view，循环体只在需要时推进，filter 与 transform 不会先构造一个中间容器。代价是 view 往往保存底层范围的引用：底层容器销毁后，view 不能继续使用；每次解引用也可能重复计算，昂贵的转换要先用 to 物化再遍历。",
      },
      {
        type: "code",
        title: "惰性过滤",
        code: `#include <ranges>

auto evens = values | std::views::filter([](int value) {
    return value % 2 == 0;
});
for (const int value : evens) {
    std::cout << value << '\\n';
}`,
      },
    ],
    quiz: [
      {
        q: "for (auto value : values) 中 value 的类型与语义是什么？",
        options: [
          "元素副本，修改 value 不会影响 values",
          "元素引用，修改 value 会写回 values",
          "const 引用，只能读不能改",
          "迭代器副本，必须手动递增",
        ],
        answer: 0,
        explanation:
          "auto 会按值推导，value 是每个元素的独立副本。对 int 这样的标量通常没问题，但对 std::string 会产生一次拷贝；需要修改就写 auto&，只读且避免拷贝就写 const auto&。",
      },
      {
        q: "关于范围 for 的临时对象，哪项描述正确？",
        options: [
          "for (auto value : make_vector()) 安全，临时 vector 的寿命会延长到循环结束",
          "所有临时对象都会在循环第一轮开始前销毁",
          "范围 for 只能遍历左值，不能直接遍历函数返回值",
          "必须把返回值赋给全局变量，否则无法通过编译",
        ],
        answer: 0,
        explanation:
          "范围表达式产生的临时对象会绑定到编译器生成的引用上，寿命延长到循环结束。但如果范围是函数返回的引用，而该引用指向另一个临时对象的成员，C++20 不保证延长，C++23 才修复，所以库代码更稳妥的做法是先存成具名对象。",
      },
    ],
    interview: [
      {
        q: "范围 for 中 auto、auto&、const auto&、auto&& 应该如何选择？",
        a: "只读遍历默认用 const auto&，避免拷贝并表达不修改的意图；需要原地修改时用 auto&；确认拷贝便宜且确实要独立副本时才用 auto。auto&& 是转发引用，会按范围的值类别推导，适合泛型代码或需要同时兼容 const 与非 const 容器的模板；普通业务循环里写它通常只会增加阅读成本。",
      },
      {
        q: "为什么 for (const auto& word : Payload{}.items()) 在 C++20 可能悬垂？",
        a: "范围初始化器 Payload{}.items() 调用成员函数并返回一个引用。这个引用来自临时 Payload 的成员，而临时对象在完整表达式结束时就被销毁，C++20 的寿命延长只覆盖绑定到内部引用的那个临时对象，无法顺着函数返回的引用继续延长。循环于是拿着悬垂引用。C++23 扩大了延长范围，但更稳妥的做法是先写 Payload payload; 再遍历 payload.items()。",
      },
    ],
  },
  {
    id: "switch-init",
    trackId: "core",
    order: 0,
    chapter: "C14 / switch 初始化",
    title: "switch 初始化：把参数关进作用域",
    subtitle: "初始化语句负责准备，case 负责分发，穿透与作用域各归其位。",
    difficulty: 2,
    minutes: 22,
    tags: ["switch", "init-statement", "fallthrough", "作用域"],
    objectives: [
      "用 C++17 的 switch 初始化语句合并解析与分发",
      "解释 case 标签为什么不是作用域，并用花括号隔离局部变量",
      "区分有意穿透与漏写 break，正确使用 [[fallthrough]]",
    ],
    concepts: [
      {
        type: "p",
        text: "switch 做的是“按一个整型值跳转到某个标签”，不是条件链。C++17 起可以在 switch 关键字后面写一条初始化语句，把解析、转换和分发合并到同一行；C++20 的 using enum 又让枚举分支少写一层限定符。把这两件事用对，分支会同时变短、变安全。",
      },
      {
        type: "h",
        text: "初始化语句：准备与分发写在一起",
      },
      {
        type: "code",
        title: "在 switch 里绑定命令字符",
        code: `std::string command = "add";
switch (const char op = command.empty() ? '\\0' : command[0]; op) {
    case 'a':
        std::cout << "add\\n";
        break;
    case 'r':
        std::cout << "remove\\n";
        break;
    default:
        std::cout << "unknown\\n";
        break;
}`,
      },
      {
        type: "p",
        text: "初始化语句只求值一次，声明的变量从条件求值开始，一直活到整个 switch 结束；所有 case 分支都能看到它，但离开 switch 就看不到。加上 const 可以防止分支里意外改写用于分发的数据。更实用的形态是先解析出一个结构体，再用它的某个字段做条件，这样参数与分发依据来自同一次解析，不会出现读一半、改一半的状态。",
      },
      {
        type: "h",
        text: "case 标签不是作用域",
      },
      {
        type: "p",
        text: "case 与 default 只是跳转目标，不会开启新作用域。一个 case 里声明的局部变量，在后续 case 里同样可见；如果执行流从后面的标签跳进来，就会绕过前面的初始化。语言把这种情况判为 ill-formed，编译器通常报 jump to case label crosses initialization。解决方式不是给变量加默认值，而是用一对花括号把该 case 的局部状态包起来。",
      },
      {
        type: "code",
        title: "给 case 加花括号",
        code: `switch (code) {
    case 1:
        int doubled = value * 2;   // 错误：case 2 会跳过这次初始化
        std::cout << doubled;
        break;
    case 2:
        std::cout << value;
        break;
}

switch (code) {
    case 1: {
        int doubled = value * 2;
        std::cout << doubled;
        break;
    }
    case 2:
        std::cout << value;
        break;
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "jump to case label crosses initialization",
        text: "看到这条报错时，不要急着把变量改成全局或去掉初始化。正确做法是给 case 加花括号，让变量只在该分支内构造和析构；如果多个分支确实要共享状态，就把状态提到 switch 外面，用初始化语句统一准备。",
      },
      {
        type: "h",
        text: "穿透是默认语义",
      },
      {
        type: "p",
        text: "匹配到 case 后，程序一直执行到 break、return 或 switch 结尾；没有 break 就进入下一个 case。这个默认值让多个标签共享一段代码变得容易，也让漏写 break 成为经典 bug。故意穿透时写 [[fallthrough]];，既向读者说明意图，也让编译器的 -Wimplicit-fallthrough 不再报警。break 只跳出 switch；如果 switch 在循环里，continue 作用在循环上；return 直接离开函数。default 可以放在任何位置，但只能有一个。",
      },
      {
        type: "code",
        title: "有意穿透要写出来",
        code: `switch (level) {
    case 1:
        enable_logging();
        [[fallthrough]];
    case 2:
        enable_metrics();
        break;
    default:
        break;
}`,
      },
      {
        type: "table",
        headers: ["维度", "switch", "if / else"],
        rows: [
          ["分支依据", "一个整型或枚举值", "任意布尔表达式"],
          ["密集取值", "可能生成跳转表", "逐条判断"],
          ["范围判断", "不适合", "适合"],
          ["典型场景", "枚举分发、状态机、命令解析", "复杂条件与区间判断"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "枚举分发让编译器守门",
        text: "枚举分发优先用 enum class，并打开 -Wswitch。C++20 的 using enum 可以把枚举项带进 switch 作用域，省掉重复的 Op:: 前缀；如果所有枚举值都已覆盖，就不要写 default，让编译器在新增枚举项时给出警告，而不是悄悄落进默认分支。",
      },
    ],
    exercise: {
      title: "指令分发器：把参数关进 switch",
      brief:
        "读取 n 条指令，每条由 code 与 arg 两个整数组成。用 switch 的初始化语句绑定参数并执行指令，最后输出累加器值、成功执行数与未知指令数。",
      requirements: [
        "使用 switch (const long long delta = arg; code) 的初始化语句绑定参数",
        "code 1 到 7 分别表示：赋值、加、乘、取负、清零、与 arg 取较小值、与 arg 取较大值",
        "每个分支以 break 结束；需要局部变量的分支用花括号限定作用域",
        "未知 code 只增加 unknown，不修改 value，也不增加 applied",
        "输出 value、applied、unknown 三行，顺序固定，行末换行",
      ],
      starter: `#include <iostream>

int main() {
    int n = 0;
    std::cin >> n;
    long long value = 0;
    int applied = 0;
    int unknown = 0;
    for (int i = 0; i < n; ++i) {
        int code = 0;
        int arg = 0;
        std::cin >> code >> arg;
        switch (const long long delta = arg; code) {
            case 1:
                value = delta;
                ++applied;
                break;
            default:
                ++unknown;
                break;
        }
    }
    std::cout << "value=" << value << '\\n';
    std::cout << "applied=" << applied << '\\n';
    std::cout << "unknown=" << unknown << '\\n';
    return 0;
}`,
      solution: `#include <iostream>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    long long value = 0;
    int applied = 0;
    int unknown = 0;
    for (int i = 0; i < n; ++i) {
        int code = 0;
        int arg = 0;
        std::cin >> code >> arg;
        switch (const long long delta = arg; code) {
            case 1:
                value = delta;
                ++applied;
                break;
            case 2:
                value += delta;
                ++applied;
                break;
            case 3:
                value *= delta;
                ++applied;
                break;
            case 4:
                value = -value;
                ++applied;
                break;
            case 5:
                value = 0;
                ++applied;
                break;
            case 6:
                if (delta < value) value = delta;
                ++applied;
                break;
            case 7:
                if (delta > value) value = delta;
                ++applied;
                break;
            default:
                ++unknown;
                break;
        }
    }
    std::cout << "value=" << value << '\\n';
    std::cout << "applied=" << applied << '\\n';
    std::cout << "unknown=" << unknown << '\\n';
    return 0;
}`,
      hint:
        "把 arg 转成 long long 再绑定，乘法与累加都不会在 int 上溢出。case 6 与 case 7 先比较再赋值，等价于 std::min 与 std::max，但不需要额外头文件。未知分支放在 default，只统计、不改状态。",
      success:
        "你把解析、分发与状态各自关进了正确的作用域。switch 不再是一串标签，而是一张可审计的分发表。",
      tests: [
        {
          name: "基础算术链",
          stdin: "4\n1 10\n2 5\n3 2\n4 0\n",
          expected: "value=-30\napplied=4\nunknown=0\n",
        },
        {
          name: "最值与重置",
          stdin: "5\n1 7\n6 3\n7 9\n5 0\n6 -2\n",
          expected: "value=-2\napplied=5\nunknown=0\n",
        },
        {
          name: "未知指令",
          stdin: "3\n1 5\n9 100\n0 7\n",
          expected: "value=5\napplied=1\nunknown=2\n",
        },
        {
          name: "综合：负数与连续分发",
          stdin: "7\n1 -4\n3 3\n2 10\n4 0\n6 5\n7 -1\n2 -9\n",
          expected: "value=-7\napplied=7\nunknown=0\n",
        },
        {
          name: "综合：大数乘法与错误计数",
          stdin: "8\n1 1000000\n3 1000000\n2 500000\n6 0\n7 42\n5 0\n8 1\n1 -7\n",
          expected: "value=-7\napplied=7\nunknown=1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "跳转表不是语言保证",
      },
      {
        type: "p",
        text: "编译器可以把密集的 case 编译成跳转表，把稀疏的值编译成分支树或二分查找，也可能因为分支太少而直接展开成比较。语言只规定可观察行为，不规定实现。写业务代码时先保证分支清晰、覆盖完整，再用性能工具判断热点；为了“让编译器生成跳转表”而把可读的 if 改成 switch，通常得不偿失。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "让警告替你守门",
        text: "-Wswitch 在 switch 枚举缺少分支时告警，-Wswitch-enum 连有 default 时也检查，-Wimplicit-fallthrough 检查未标记的穿透。把这三个警告加入构建，比在评审时逐条找漏掉的 break 更可靠。",
      },
    ],
    quiz: [
      {
        q: "switch 初始化语句中声明的变量，作用域是什么？",
        options: [
          "整个 switch 语句，包括条件求值与所有 case 分支",
          "仅初始化语句所在的那一行",
          "仅第一个 case 分支",
          "从声明处一直到函数结束",
        ],
        answer: 0,
        explanation:
          "初始化语句声明的变量从条件求值开始可见，覆盖所有 case 与 default，离开 switch 时析构。它不会泄漏到 switch 之后，也不会只属于某一个分支。",
      },
      {
        q: "在 case 标签后直接声明变量而不加花括号，最可能发生什么？",
        options: [
          "后续 case 跳转时绕过初始化，编译器报 crosses initialization",
          "变量自动变成 static，所有调用共享",
          "每次进入 switch 都重新初始化，并且不会报错",
          "变量的作用域自动被限制在该 case 内",
        ],
        answer: 0,
        explanation:
          "case 标签不建立作用域，声明的变量对后续标签可见。执行流从后面的 case 跳进来会跳过初始化，因此标准判定为 ill-formed。用花括号把分支包起来即可。",
      },
    ],
    interview: [
      {
        q: "switch 的初始化语句解决了什么问题？",
        a: "它把准备分发依据的代码和 switch 写在同一处，变量作用域刚好覆盖整个 switch，既不会污染外层，也不会在多个分支里重复解析。典型用法是 switch (const auto token = parse(line); token.kind)，这样 case 分支可以直接使用 token 的字段，解析只发生一次，分发依据也不会被意外改写。",
      },
      {
        q: "[[fallthrough]] 的作用是什么？什么时候该用？",
        a: "它标记“这里故意不写 break，要继续执行下一个 case”，让编译器和读者都能区分有意穿透与漏写 break。只有当多个 case 确实共享后续逻辑、并且穿透方向清晰时才使用；如果分支逻辑开始分叉，应该抽出函数或改成 if，而不是用穿透串起一长串状态。",
      },
    ],
  },
  {
    id: "three-way-compare",
    trackId: "core",
    order: 0,
    chapter: "C15 / 三路比较",
    title: "三路比较：一次说清大小与相等",
    subtitle: "用 <=> 把顺序写成返回值，让编译器合成其余五个运算符。",
    difficulty: 2,
    minutes: 22,
    tags: ["spaceship", "<=>", "strong_ordering", "排序"],
    objectives: [
      "区分 strong_ordering、weak_ordering 与 partial_ordering 的语义",
      "用默认的 operator<=> 生成逐成员比较与配套的相等运算符",
      "在排序与计数场景中正确消费三路比较结果",
    ],
    concepts: [
      {
        type: "p",
        text: "在 C++20 之前，为一个类型补全比较能力意味着手写六个运算符，还要保证小于、等于、大于彼此一致。三路比较运算符 <=> 把这三个结果压缩成一个返回值：小于、等价或大于，必要时再加上“不可比”。编译器据此改写 <、>、<=、>=；如果类型没有自己声明 ==，默认的 <=> 还会生成逐成员的相等比较。",
      },
      {
        type: "h",
        text: "一个运算符，三种序",
      },
      {
        type: "table",
        headers: ["比较类别", "语义", "典型例子"],
        rows: [
          ["std::strong_ordering", "全序，相等即可替换", "int、std::string、版本号"],
          ["std::weak_ordering", "有等价类，等价不保证可替换", "忽略大小写的字符串"],
          ["std::partial_ordering", "允许两个值不可比", "double 与 NaN"],
        ],
      },
      {
        type: "p",
        text: "三种类别都提供 less、equivalent、greater 三个值，partial_ordering 额外提供 unordered。比较结果可以直接和字面量 0 比较，例如 (a <=> b) < 0 表示 a 小于 b；更易读的写法是用 std::is_lt、std::is_eq、std::is_gt，它们接收比较类别并返回 bool。不要自己把结果转成 -1、0、1 再判断，那会丢掉“不可比”这一状态。",
      },
      {
        type: "code",
        title: "消费一次三路比较",
        code: `#include <compare>

const auto order = lhs <=> rhs;
if (std::is_lt(order)) {
    std::cout << "less\\n";
} else if (std::is_eq(order)) {
    std::cout << "equal\\n";
} else if (std::is_gt(order)) {
    std::cout << "greater\\n";
}`,
      },
      {
        type: "h",
        text: "默认逐成员比较",
      },
      {
        type: "code",
        title: "版本号只需要一行比较",
        code: `#include <compare>

struct Version {
    int major = 0;
    int minor = 0;
    int patch = 0;

    auto operator<=>(const Version&) const = default;
};

// 编译器按 major、minor、patch 的顺序逐项比较，
// 并隐式生成配套的 operator==。`,
      },
      {
        type: "p",
        text: "默认的比较顺序由声明顺序决定，与构造函数初始化列表的书写顺序无关；如果有基类，先比较基类子对象，再按声明顺序比较成员。返回值写成 auto 时，编译器会取各成员比较类别的公共类别，例如三个 int 得到 strong_ordering。因为默认 <=> 会同时生成 ==，所以 a == b 与 (a <=> b) == 0 保持一致，不需要再手写相等逻辑。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "声明顺序就是比较顺序",
        text: "把最重要的字段声明在前面，默认比较就会先看它。调整成员顺序不仅影响内存布局，也会改变排序结果；如果业务顺序与声明顺序不同，宁可显式写一个比较函数，也不要用不直观的成员排列去迁就默认实现。",
      },
      {
        type: "h",
        text: "浮点与不可比",
      },
      {
        type: "code",
        title: "NaN 让比较进入无序状态",
        code: `#include <compare>
#include <limits>

const double nan = std::numeric_limits<double>::quiet_NaN();
const auto order = nan <=> 1.0;
if (order == std::partial_ordering::unordered) {
    std::cout << "unordered\\n";
}

// 需要给浮点一个全序时：
const std::strong_ordering total = std::strong_order(nan, 1.0);`,
      },
      {
        type: "p",
        text: "double 的 <=> 返回 partial_ordering，因为 NaN 与任何值都不满足小于、等于或大于。std::strong_order 则提供全序：它给 NaN 一个确定位置，也能区分正零与负零，适合需要严格排序或做键的场景。反过来，如果业务只关心普通数值，直接使用 <=> 更诚实，因为 unordered 会强迫调用方处理异常输入。",
      },
      {
        type: "p",
        text: "标准算法只要求严格弱序：非自反、传递，并且等价的传递性成立。std::sort 通过 < 判断元素次序，而 < 可以由 <=> 合成。只要你的 <=> 与 == 保持一致、并且满足严格弱序，排序就能正常工作；如果比较结果自相矛盾，sort 的行为未定义，可能崩溃，也可能悄悄产生错误顺序。std::ranges::sort 的约束还会在编译期检查类型是否满足 sortable。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要手写返回 int 的 <=>",
        text: "三路比较运算符的返回类型必须是比较类别，不能沿用旧式比较函数返回 -1、0、1 的习惯。返回 int 既无法参与运算符合成，也会让调用方继续手写分支。优先用 = default；只有语义确实特殊时，才显式返回某一种 ordering，并写清为什么是 weak 或 partial。",
      },
    ],
    exercise: {
      title: "版本裁决：三路比较与排序",
      brief:
        "读取 n 个版本号与一个目标版本，统计小于、等于、大于目标的个数，并把所有版本按升序输出。版本格式为 major.minor.patch。",
      requirements: [
        "定义 Version，包含 major、minor、patch 三个 int，并用 auto operator<=>(const Version&) const = default 生成比较",
        "解析 major.minor.patch 格式的文本，读取 n 个版本与一个目标版本",
        "用 <=> 的结果配合 std::is_lt、std::is_eq、std::is_gt 完成分类计数",
        "用 std::sort 升序排序，sorted 行的版本之间一个空格，行末换行",
        "输出 less、equal、greater、sorted 四行，顺序固定",
      ],
      starter: `#include <algorithm>
#include <compare>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Version {
    int major = 0;
    int minor = 0;
    int patch = 0;

    auto operator<=>(const Version&) const = default;
};

Version parse_version([[maybe_unused]] const std::string& text) {
    Version version;
    // 按 major.minor.patch 解析 text
    return version;
}

std::string format_version(const Version& version) {
    return std::to_string(version.major) + "." + std::to_string(version.minor) + "." +
           std::to_string(version.patch);
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Version> versions;
    versions.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        std::string text;
        std::cin >> text;
        versions.push_back(parse_version(text));
    }

    std::string target_text;
    std::cin >> target_text;
    [[maybe_unused]] const Version target = parse_version(target_text);

    int less = 0;
    int equal = 0;
    int greater = 0;
    // 用 <=> 分类计数

    std::sort(versions.begin(), versions.end());

    std::cout << "less=" << less << '\\n';
    std::cout << "equal=" << equal << '\\n';
    std::cout << "greater=" << greater << '\\n';
    std::cout << "sorted=";
    for (const Version& version : versions) {
        std::cout << format_version(version) << ' ';
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <compare>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Version {
    int major = 0;
    int minor = 0;
    int patch = 0;

    auto operator<=>(const Version&) const = default;
};

Version parse_version(const std::string& text) {
    Version version;
    char dot1 = 0;
    char dot2 = 0;
    std::istringstream input(text);
    input >> version.major >> dot1 >> version.minor >> dot2 >> version.patch;
    return version;
}

std::string format_version(const Version& version) {
    return std::to_string(version.major) + "." + std::to_string(version.minor) + "." +
           std::to_string(version.patch);
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<Version> versions;
    versions.reserve(static_cast<std::size_t>(n));
    for (int i = 0; i < n; ++i) {
        std::string text;
        std::cin >> text;
        versions.push_back(parse_version(text));
    }

    std::string target_text;
    std::cin >> target_text;
    const Version target = parse_version(target_text);

    int less = 0;
    int equal = 0;
    int greater = 0;
    for (const Version& version : versions) {
        const auto order = version <=> target;
        if (std::is_lt(order)) {
            ++less;
        } else if (std::is_eq(order)) {
            ++equal;
        } else if (std::is_gt(order)) {
            ++greater;
        }
    }

    std::sort(versions.begin(), versions.end());

    std::cout << "less=" << less << '\\n';
    std::cout << "equal=" << equal << '\\n';
    std::cout << "greater=" << greater << '\\n';
    std::cout << "sorted=";
    bool first = true;
    for (const Version& version : versions) {
        if (!first) std::cout << ' ';
        std::cout << format_version(version);
        first = false;
    }
    std::cout << '\\n';
    return 0;
}`,
      hint:
        "默认 <=> 会按 major、minor、patch 的声明顺序比较，不需要手写三组 if。解析时用 istringstream 依次读取数字与两个点号。分类计数时依次用 std::is_lt、std::is_eq、std::is_gt 判断三种结果。",
      success:
        "你用一次比较同时得到了大小与相等。三路比较把排序、查找和业务裁决统一到同一份语义上。",
      tests: [
        {
          name: "基础版本排序",
          stdin: "3\n1.2.3 1.10.0 1.2.10\n1.2.3\n",
          expected:
            "less=0\nequal=1\ngreater=2\nsorted=1.2.3 1.2.10 1.10.0\n",
        },
        {
          name: "全部相等",
          stdin: "3\n2.0.1 2.0.1 2.0.1\n2.0.1\n",
          expected:
            "less=0\nequal=3\ngreater=0\nsorted=2.0.1 2.0.1 2.0.1\n",
        },
        {
          name: "多位数分量",
          stdin: "2\n0.0.0 10.20.30\n1.0.0\n",
          expected: "less=1\nequal=0\ngreater=1\nsorted=0.0.0 10.20.30\n",
        },
        {
          name: "综合：分类计数与排序",
          stdin: "5\n1.0.0 0.9.9 1.0.1 1.0.0 2.0.0\n1.0.0\n",
          expected:
            "less=1\nequal=2\ngreater=2\nsorted=0.9.9 1.0.0 1.0.0 1.0.1 2.0.0\n",
        },
        {
          name: "综合：大分量与目标自身",
          stdin:
            "4\n2147483647.2147483647.2147483647 0.0.1 1.0.0 2147483647.0.0\n2147483647.0.0\n",
          expected:
            "less=2\nequal=1\ngreater=1\nsorted=0.0.1 1.0.0 2147483647.0.0 2147483647.2147483647.2147483647\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "从 std::tie 到 <=>",
      },
      {
        type: "p",
        text: "C++17 常用 std::tie 把多个字段打包成元组再比较，少写几个分支，但仍然要手写比较函数，而且漏掉一个字段、把顺序写反都不容易被发现。C++20 的默认 <=> 把这个模式变成语言特性：字段顺序就是比较顺序，相等运算符也一起生成。迁移时先检查旧比较函数是否真的按字段字典序，再删掉手写实现。",
      },
      {
        type: "code",
        title: "同一个语义，两种写法",
        code: `// C++17
if (std::tie(lhs.major, lhs.minor, lhs.patch) <
    std::tie(rhs.major, rhs.minor, rhs.patch)) {
    // lhs 更小
}

// C++20
if (lhs < rhs) {
    // 由默认 <=> 合成
}`,
      },
    ],
    quiz: [
      {
        q: "表达式 (a <=> b) < 0 表示什么？",
        options: [
          "a 小于 b",
          "a 大于 b",
          "a 等于 b",
          "a 与 b 不可比较",
        ],
        answer: 0,
        explanation:
          "比较类别可以直接和 0 比较：小于 0 表示左操作数更小，等于 0 表示等价，大于 0 表示更大。partial_ordering 还可能出现 unordered，此时上述三个判断都不成立。",
      },
      {
        q: "默认的 operator<=> 按什么顺序比较一个类？",
        options: [
          "先比较基类子对象，再按成员声明顺序比较",
          "按构造函数初始化列表的书写顺序",
          "按成员名字的字典序",
          "按成员占用内存从大到小",
        ],
        answer: 0,
        explanation:
          "默认三路比较先处理基类，再按非静态数据成员的声明顺序逐项比较。初始化列表的顺序不影响比较结果；如果业务需要的顺序与声明顺序不同，应显式定义比较。",
      },
    ],
    interview: [
      {
        q: "strong_ordering、weak_ordering 与 partial_ordering 有什么区别？",
        a: "strong_ordering 表示全序，a 等价于 b 时两者在所有可观察行为上都可以互换，int 和 std::string 是典型例子。weak_ordering 允许等价类中的对象并不完全相同，例如忽略大小写的字符串比较，两个不同字符串可以等价但不满足替换性。partial_ordering 允许存在不可比的值，double 的 NaN 与任何值都不满足小于、等于或大于，因此返回 unordered。",
      },
      {
        q: "为什么默认的 operator<=> 还会生成 operator==？",
        a: "默认 <=> 已经知道每个成员的比较方式；如果类型没有自己声明 ==，编译器会据此生成逐成员的 ==，避免相等与顺序两套实现漂移。如果手写了 ==，就要保证 a == b 与 (a <=> b) == 0 一致，否则排序、查找和容器语义会互相矛盾。",
      },
    ],
  },
];
