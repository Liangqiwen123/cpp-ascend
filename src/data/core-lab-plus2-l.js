// Native Atlas · Core Lab Plus 2（L 部分：宏安全、调试符号与消毒器分流）
// 三课分别覆盖预处理器契约、地址到源码的符号化链路，以及 sanitizer 报告的分流。
// 全部练习为纯 C++20、确定性 stdin/stdout，不依赖第三方库。
// concepts 只使用 p / h / code / callout / table / list / pipeline 七种块。

export const CORE_LAB_PLUS2_L_LESSONS = [
  {
    id: "macro-safety",
    trackId: "core",
    order: 28,
    chapter: "C16 / 宏与安全",
    title: "宏的安全边界：从括号到 X 宏",
    subtitle: "宏不是函数，它只在预处理阶段替换记号，代价必须由接口设计来偿还。",
    difficulty: 3,
    minutes: 26,
    tags: ["macro", "x-macro", "stringize", "token-paste", "do-while"],
    objectives: [
      "说清优先级、重复求值与多语句宏三类事故的成因",
      "用 do { } while (0)、inline 与 constexpr 划清宏的使用边界",
      "用一张 X 宏列表同时生成枚举、名称表与读取函数",
    ],
    concepts: [
      {
        type: "p",
        text: "宏在预处理阶段完成，编译器看到的已经是展开后的记号序列。它不理解类型、作用域、重载和生命周期，也不会替参数只求值一次。于是宏的安全问题不是语法层面的，而是接口层面的：每一个宏都在和调用者签订一份口头契约，调用者必须知道参数会不会被重复求值、宏体是不是一条完整语句、名字会不会和别处的宏撞车。把这三件事写进宏名、写进注释、写进测试，才算把宏变成可维护的工程件。",
      },
      {
        type: "h",
        text: "三类最常见的事故",
      },
      {
        type: "table",
        headers: ["事故", "典型写法", "展开后的后果", "防护"],
        rows: [
          ["优先级错误", "#define SCALE(x) x * 2", "SCALE(a + 1) 变成 a + 1 * 2", "给参数和整体都加括号"],
          ["重复求值", "#define MAX(a, b) ((a) > (b) ? (a) : (b))", "MAX(next(), 0) 调用 next 两次", "内联函数、模板或 std::max"],
          ["破坏控制流", "#define LOG(x) a(); b()", "if (ok) LOG(x); 只执行 a()", "do { } while (0) 或写成函数"],
        ],
      },
      {
        type: "code",
        title: "重复求值：宏无法保证只算一次",
        code: `#define MAX_OF(a, b) ((a) > (b) ? (a) : (b))

int calls = 0;
int next_value() { return ++calls; }

// 条件里调用一次，选中的分支里又调用一次，calls 变成 2
int picked = MAX_OF(next_value(), 0);`,
      },
      {
        type: "p",
        text: "加括号只能解决优先级，解决不了重复求值。参数在宏体里出现几次，就会被求值几次；如果宏体把同一个参数放在两个没有确定顺序的子表达式里，例如乘法的左右两侧，那么 i++ 这样的实参会让同一对象在一个表达式内被修改两次，属于未定义行为。C++ 的求值顺序规则不会因为包了一层宏就变得宽松。判断标准很简单：只要实参可能带副作用，就不该交给会重复使用它的宏。std::max 与 constexpr 函数在这一点上提供的是类型系统级的保障，而不是风格偏好。",
      },
      {
        type: "h",
        text: "把多语句宏收进一个语句",
      },
      {
        type: "code",
        title: "do { } while (0) 的标准形态",
        code: `#define PUSH_IF_POSITIVE(stack, value)             \\
    do {                                           \\
        const auto atlas_value = (value);          \\
        if (atlas_value > 0) {                     \\
            (stack).push_back(atlas_value);        \\
        }                                          \\
    } while (0)

if (ready)
    PUSH_IF_POSITIVE(stack, 7);
else
    PUSH_IF_POSITIVE(stack, 0);`,
      },
      {
        type: "p",
        text: "do { } while (0) 的作用不是循环，而是把多条语句包成一个语句，让宏在使用处仍然可以安全地跟分号，也可以出现在不带花括号的 if/else 分支里。它还会引入一个局部作用域，宏内部的临时变量不会泄漏到调用点。它不能解决参数重复求值，也不能让宏获得类型检查，它只修复语句完整性这一个问题。注意上面的宏先把参数存进局部变量，这样既保证只求值一次，也避免把同一个表达式写两遍。真正复杂的逻辑应该写成 inline 函数或 lambda，让编译器参与类型检查与内联决策。",
      },
      {
        type: "h",
        text: "X 宏：让一张表生成多份代码",
      },
      {
        type: "p",
        text: "枚举、名字表、序列化或读取函数经常需要同步维护：新增一个指标，就要改 enum、改 switch、改打印顺序，漏一处就会出现名字与值错位。X 宏把这份清单收敛成一个宏参数列表，再用不同的 X 生成不同的产物：一次生成 enum 成员，一次生成字符串表，一次生成读取函数。清单只有一处，新增指标只改一行。代价是错误信息会在展开后变得难读，调试器看到的也是展开结果，因此 X 宏适合稳定、规模有限、确实需要多产物同步的清单，不适合承载业务逻辑。",
      },
      {
        type: "code",
        title: "一张清单，两份声明",
        code: `#define METRIC_LIST(X) \\
    X(hits)            \\
    X(misses)          \\
    X(evictions)

#define METRIC_ENUM(name) name,
enum class Metric { METRIC_LIST(METRIC_ENUM) kCount };

#define METRIC_NAME(name) #name,
constexpr const char* kMetricNames[] = {METRIC_LIST(METRIC_NAME)};`,
      },
      {
        type: "p",
        text: "井号把宏参数变成字符串字面量，双井号把两个记号拼成一个新记号。两者都只作用于原始记号：参数不会先展开，所以想把 __LINE__ 这类宏的值字符串化，必须用两层宏，外层负责展开，内层负责字符串化。双井号拼接出的结果必须是一个合法记号，拼出来的名字也要避开关键字、标准库名和平台保留前缀。工程上常见的用法是生成 read_hits、read_misses 这样的读取函数，或者生成带统一前缀的字段常量。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "宏没有作用域，只有全局污染",
        text: "宏没有作用域，也没有链接属性。一个头文件里的 #define min 会污染之后所有包含它的翻译单元，甚至改掉标准库模板里的 min。给业务宏加统一前缀，能用 constexpr 变量就不要用宏常量，头文件里的实现宏用完就 #undef。还要小心参数里的逗号：std::pair<int, int> 这样的模板实参会被预处理器当成两个参数，需要额外加一层括号或改用可变参数宏。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先看展开，再谈风格",
        text: "怀疑宏展开出错时，用 clang++ -E -P 直接看预处理结果，比在脑子里模拟可靠。打开 -Wmacro-redefined 捕捉静默重定义，-Wexpansion-to-defined 捕捉在宏展开中使用 defined 的可移植性问题。C++20 的 std::source_location 可以在函数默认参数里拿到文件与行号，日志宏不再必须依赖 __FILE__ 与 __LINE__。宏的最后归宿，往往是被 constexpr、inline 函数或构建系统配置取代。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "展开后的代码长什么样",
      },
      {
        type: "p",
        text: "把 METRIC_LIST 展开，可以看到 X 宏没有魔法：每个 X(name) 被替换成对应片段，得到枚举成员、字符串数组与读取函数三份彼此独立的声明。编译器检查的是展开结果，所以报错位置通常指向宏定义行或调用行，而不是你想象中的那一项。阅读这类代码时，先在心里或终端里展开一次，再判断类型与求值次数。另一种写法是用 constexpr std::array 保存名字与元数据，再用下标访问；它更容易调试，但枚举成员仍然要另写一份，因为 C++20 没有反射，无法从数组反推出枚举名。",
      },
      {
        type: "code",
        title: "预处理器的实际产出",
        code: `// METRIC_LIST(METRIC_ENUM) 展开后
enum class Metric { hits, misses, evictions, kCount };

// METRIC_LIST(METRIC_NAME) 展开后
constexpr const char* kMetricNames[] = {"hits", "misses", "evictions",};

// METRIC_LIST(METRIC_READER) 展开后
int read_hits(std::istream& in, int& read_count) { /* ... */ }
int read_misses(std::istream& in, int& read_count) { /* ... */ }
int read_evictions(std::istream& in, int& read_count) { /* ... */ }`,
      },
    ],
    exercise: {
      title: "指标表的 X 宏展开",
      brief:
        "读取 hits、misses、evictions 三个计数，用一张 X 宏列表生成枚举、名称表与读取函数，再输出总量、命中率与最大指标。",
      requirements: [
        "读取三个非负整数 hits、misses、evictions",
        "用 METRIC_LIST(X) 这一张列表同时生成 enum class Metric、kMetricNames 与 read_* 三个读取函数",
        "名称必须由 #name 生成，不得手写重复的字符串表",
        "用 ## 生成 read_hits、read_misses、read_evictions，每个函数把 read_count 加一",
        "用 do { } while (0) 定义 UPDATE_MAX，严格大于才替换，并列时保留先声明者",
        "依次输出 label、hits、misses、evictions、total、hit_rate、max、reads",
        "hit_rate = hits / (hits + misses) * 100，固定两位小数；分母为 0 时输出 n/a",
        "每个指标只从 std::cin 读取一次，reads 必须是 3",
        "STRINGIZE(METRICS_VERSION) 必须输出 metrics-v2",
      ],
      starter: `#include <cstddef>
#include <iomanip>
#include <iostream>

#define METRIC_LIST(X) \\
    X(hits)            \\
    X(misses)          \\
    X(evictions)

#define METRIC_ENUM(name) name,
#define METRIC_COUNT(name) +1
#define METRIC_NAME(name) #name,
#define METRIC_READER(name)                              \\
    int read_##name(std::istream& in, int& read_count) { \\
        int value = 0;                                   \\
        in >> value;                                     \\
        ++read_count;                                    \\
        return value;                                    \\
    }
#define METRIC_READ(name) read_##name(std::cin, read_count),

#define METRICS_VERSION v2
#define STRINGIZE_IMPL(text) #text
#define STRINGIZE(text) STRINGIZE_IMPL(text)

enum class Metric { METRIC_LIST(METRIC_ENUM) kCount };

constexpr std::size_t kMetricCount = 0 METRIC_LIST(METRIC_COUNT);
constexpr const char* kMetricNames[] = {METRIC_LIST(METRIC_NAME)};

METRIC_LIST(METRIC_READER)

#define UPDATE_MAX(best_index, best_value, index, value) \\
    do {                                                 \\
        (void)(best_index);                              \\
        (void)(best_value);                              \\
        (void)(index);                                   \\
        (void)(value);                                   \\
    } while (0)

int main() {
    int read_count = 0;
    const int values[] = {METRIC_LIST(METRIC_READ)};
    static_assert(sizeof(values) / sizeof(values[0]) == kMetricCount,
                  "metric value count must match Metric enum");

    // TODO: 用 UPDATE_MAX 选出最大值所在下标，并列时保留先声明者
    // TODO: 计算 total 与 hit_rate（分母为 0 时输出 n/a）

    std::cout << "label: metrics-" << STRINGIZE(METRICS_VERSION) << '\\n';
    for (std::size_t i = 0; i < kMetricCount; ++i) {
        std::cout << kMetricNames[i] << ": " << values[i] << '\\n';
    }
    // TODO: 输出 total、hit_rate、max、reads
    return 0;
}`,
      solution: `#include <cstddef>
#include <iomanip>
#include <iostream>

#define METRIC_LIST(X) \\
    X(hits)            \\
    X(misses)          \\
    X(evictions)

#define METRIC_ENUM(name) name,
#define METRIC_COUNT(name) +1
#define METRIC_NAME(name) #name,
#define METRIC_READER(name)                              \\
    int read_##name(std::istream& in, int& read_count) { \\
        int value = 0;                                   \\
        in >> value;                                     \\
        ++read_count;                                    \\
        return value;                                    \\
    }
#define METRIC_READ(name) read_##name(std::cin, read_count),

#define METRICS_VERSION v2
#define STRINGIZE_IMPL(text) #text
#define STRINGIZE(text) STRINGIZE_IMPL(text)

enum class Metric { METRIC_LIST(METRIC_ENUM) kCount };

constexpr std::size_t kMetricCount = 0 METRIC_LIST(METRIC_COUNT);
constexpr const char* kMetricNames[] = {METRIC_LIST(METRIC_NAME)};

METRIC_LIST(METRIC_READER)

#define UPDATE_MAX(best_index, best_value, index, value) \\
    do {                                                 \\
        if ((value) > (best_value)) {                    \\
            (best_value) = (value);                      \\
            (best_index) = (index);                      \\
        }                                                \\
    } while (0)

int main() {
    int read_count = 0;
    const int values[] = {METRIC_LIST(METRIC_READ)};
    static_assert(sizeof(values) / sizeof(values[0]) == kMetricCount,
                  "metric value count must match Metric enum");

    long long total = 0;
    for (std::size_t i = 0; i < kMetricCount; ++i) {
        total += values[i];
    }

    std::size_t best_index = 0;
    int best_value = values[0];
    for (std::size_t i = 1; i < kMetricCount; ++i) {
        UPDATE_MAX(best_index, best_value, i, values[i]);
    }

    const long long attempts = static_cast<long long>(values[0]) + values[1];

    std::cout << "label: metrics-" << STRINGIZE(METRICS_VERSION) << '\\n';
    for (std::size_t i = 0; i < kMetricCount; ++i) {
        std::cout << kMetricNames[i] << ": " << values[i] << '\\n';
    }
    std::cout << "total: " << total << '\\n';
    if (attempts == 0) {
        std::cout << "hit_rate: n/a\\n";
    } else {
        const double rate = 100.0 * static_cast<double>(values[0]) /
                            static_cast<double>(attempts);
        std::cout << "hit_rate: " << std::fixed << std::setprecision(2) << rate << "%\\n";
    }
    std::cout << "max: " << kMetricNames[best_index] << '\\n';
    std::cout << "reads: " << read_count << '\\n';
    return 0;
}`,
      hint: "先让 METRIC_LIST 同时喂给 enum、名字表和读取函数；main 里用 METRIC_READ 构造数组，下标与 enum 值一一对应。UPDATE_MAX 用严格大于，才能在并列时保留先声明者。hit_rate 的分母是 hits 加 misses，先转 long long 再转 double，避免整数除法与溢出。",
      success: "你已经能用一张清单生成多份声明，也能说清每个宏的求值次数与语句边界。下一步，把地址还原成源码位置。",
      tests: [
        {
          name: "常规命中率",
          stdin: "90 10 5\n",
          expected:
            "label: metrics-v2\nhits: 90\nmisses: 10\nevictions: 5\ntotal: 105\nhit_rate: 90.00%\nmax: hits\nreads: 3\n",
        },
        {
          name: "零分母与最大项",
          stdin: "0 0 7\n",
          expected:
            "label: metrics-v2\nhits: 0\nmisses: 0\nevictions: 7\ntotal: 7\nhit_rate: n/a\nmax: evictions\nreads: 3\n",
        },
        {
          name: "三项并列",
          stdin: "4 4 4\n",
          expected:
            "label: metrics-v2\nhits: 4\nmisses: 4\nevictions: 4\ntotal: 12\nhit_rate: 50.00%\nmax: hits\nreads: 3\n",
        },
        {
          name: "综合：大数与 80% 命中率",
          stdin: "1000000 250000 3\n",
          expected:
            "label: metrics-v2\nhits: 1000000\nmisses: 250000\nevictions: 3\ntotal: 1250003\nhit_rate: 80.00%\nmax: hits\nreads: 3\n",
        },
        {
          name: "综合：零命中与后两项并列",
          stdin: "0 5 5\n",
          expected:
            "label: metrics-v2\nhits: 0\nmisses: 5\nevictions: 5\ntotal: 10\nhit_rate: 0.00%\nmax: misses\nreads: 3\n",
        },
      ],
    },
    quiz: [
      {
        q: "为什么 #define MAX(a, b) ((a) > (b) ? (a) : (b)) 仍然不是安全的？",
        options: [
          "缺少最外层括号",
          "参数在宏体中出现两次，可能被求值两次",
          "宏不能比较整数",
          "三元运算符的优先级低于逗号",
        ],
        answer: 1,
        explanation:
          "括号只修正优先级，不能保证单次求值。MAX(next(), 0) 会调用 next 两次，带副作用的实参还会改变程序状态；std::max 或模板函数才会对每个实参求值一次。",
      },
      {
        q: "X 宏最主要的工程价值是什么？",
        options: [
          "让生成后的代码运行更快",
          "用一份清单同步生成枚举、名称表等多份代码",
          "绕过编译器的类型检查",
          "自动为宏生成文档",
        ],
        answer: 1,
        explanation:
          "X 宏把清单收敛到一处，再用不同的 X 展开成 enum、字符串表、读取函数等产物，避免多处手工同步。它不会提升运行速度，也不改变类型检查规则。",
      },
    ],
    interview: [
      {
        q: "宏、constexpr 函数与 inline 函数各自适合什么场景？",
        a: "宏只适合预处理阶段才能完成的事情：条件编译、头文件保护、字符串化、记号拼接，以及确实需要多产物同步的代码生成。constexpr 函数适合编译期可求值的纯计算，有类型检查、有作用域，也能在运行期复用。inline 函数适合放在头文件里的小函数，它保证多个翻译单元可以定义同一实体，并给编译器内联的机会，但不强制内联。选择顺序应该是 constexpr、inline 函数、模板，最后才是宏；宏的每一处使用都应该能说清参数求值次数和语句边界。",
      },
      {
        q: "如果必须保留一个多语句宏，你会怎样设计它的契约？",
        a: "第一，用 do { } while (0) 包住宏体，让它在 if/else 与分号场景下都是一条语句。第二，给每个参数和整体表达式加括号，并且先把可能带副作用的参数存进带前缀的局部变量，保证只求值一次。第三，用统一前缀避免与标准库、平台宏冲突，头文件里的实现宏用完立即 #undef。第四，把参数里的逗号问题写清楚，模板实参要么加括号，要么改成可变参数宏。第五，补一条编译期或运行期测试，并用 clang++ -E 检查真实展开结果。能做到这些，宏才配留在代码库里。",
      },
    ],
  },
  {
    id: "debug-symbol",
    trackId: "core",
    order: 29,
    chapter: "C17 / 调试符号",
    title: "调试符号：把地址还原成源码位置",
    subtitle: "崩溃栈只有地址，符号文件才让它变成函数、偏移与行号。",
    difficulty: 3,
    minutes: 28,
    tags: ["dwarf", "symbol", "backtrace", "strip", "build-id"],
    objectives: [
      "区分符号表、DWARF 调试信息与 unwind 表的分工",
      "说清地址减一、内联栈与优化对符号化的影响",
      "为发布构建设计可归档、可匹配的符号产物",
    ],
    concepts: [
      {
        type: "p",
        text: "调试符号是编译器和链接器写进产物的一组映射：某个地址属于哪个函数、对应哪个源文件哪一行、变量放在哪个寄存器或栈槽、哪些函数被内联进了谁。没有它，崩溃栈只有一串地址；有了它，同样的地址才能变成 parse_frame 加偏移、src/parse.cpp:88。符号信息与优化是正交的：-g 只增加调试段，通常不改变生成的指令；-O2 也不会自动删掉符号，但内联、重排和变量消除会让地址到源码的对应关系变得不直观。",
      },
      {
        type: "table",
        headers: ["选项", "作用", "代价与注意"],
        rows: [
          ["-g", "生成完整 DWARF", "体积增大，通常不影响运行速度"],
          ["-gline-tables-only", "只保留文件与行号表", "体积小，但没有变量与内联信息"],
          ["-g0", "关闭调试信息", "发布默认，崩溃后难以定位"],
          ["-fno-omit-frame-pointer", "保留帧指针", "多占一个寄存器，回溯更可靠"],
          ["-rdynamic", "导出动态符号表", "Linux 上让 backtrace 能拿到函数名"],
          ["strip / dsymutil", "剥离或收集调试信息", "剥离后不可恢复，必须先归档"],
        ],
      },
      {
        type: "code",
        title: "带符号的发布构建",
        code: `clang++ -std=c++20 -O2 -g -fno-omit-frame-pointer main.cpp -o app

dsymutil app -o app.dSYM               # macOS：把 DWARF 收进 dSYM
llvm-strip --strip-debug app           # 发布包只留必要符号`,
        language: "bash",
      },
      {
        type: "p",
        text: "目标文件里其实有三类彼此独立的信息。符号表记录函数与全局变量的名字和地址，动态符号表还会被导出给其他模块；DWARF 记录类型、变量、行号表与内联调用链；unwind 表记录如何从当前栈帧恢复到调用者，决定 backtrace 能否走完。strip 默认可能同时移除符号表与调试段，但通常保留 unwind 表，否则异常无法展开。理解这三者的分工，才能判断为什么会出现有函数名却没有行号、或者栈只走到两层的情况。",
      },
      {
        type: "h",
        text: "一个地址怎样变成源码位置",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "取 PC", text: "从信号处理、core dump 或 backtrace 拿到程序计数器" },
          { key: "02", title: "修正", text: "调用点符号化通常减一，避开返回地址落到下一条指令" },
          { key: "03", title: "查符号", text: "按地址找最近的函数区间，得到函数名与偏移" },
          { key: "04", title: "查行表", text: "在 DWARF 行号表中找到地址区间对应的文件与行" },
          { key: "05", title: "展开内联", text: "沿内联调用链由内到外还原多个逻辑帧" },
        ],
      },
      {
        type: "code",
        title: "三种常见的符号化入口",
        code: `# Linux：addr2line 与 llvm-symbolizer
addr2line -e app -f -C 0x1044
llvm-symbolizer --obj=app 0x1044

# macOS：atos 需要 dSYM 与二进制 UUID 匹配
atos -o app.dSYM/Contents/Resources/DWARF/app -arch arm64 -l 0x100000000 0x100001044`,
        language: "bash",
      },
      {
        type: "callout",
        tone: "warn",
        title: "返回地址差一",
        text: "调用指令压入的是返回地址，也就是调用之后那条指令的地址。直接把返回地址丢给符号化工具，常常会落到下一行甚至下一个函数；对调用点做符号化时通常要减一。内联帧则不能靠减一解决，必须让符号化工具读取 DWARF 的内联栈。尾调用优化会复用栈帧，backtrace 里可能完全看不到逻辑上的调用者。",
      },
      {
        type: "p",
        text: "开启优化后，函数可能被内联、循环被展开、变量被放进寄存器或彻底消除，源码行与指令不再一一对应。单步调试会来回跳，断点可能落在意料之外的行，打印变量会看到 optimized out。这不是符号坏了，而是优化改变了代码形状。调试复杂问题时可以临时降到 -O1 或 -Og 并保留 -g，但不要因此认为发布构建无法调试：只要符号文件匹配，崩溃栈与 core dump 仍然可读。",
      },
      {
        type: "h",
        text: "发布构建也要留下可符号化的产物",
      },
      {
        type: "p",
        text: "线上崩溃处理的核心不是有没有 -g，而是能不能把当时的二进制和符号文件对上。常见做法是构建时同时产出可执行文件、分离的调试文件与 build id 或 UUID 清单，把符号文件按 id 归档到符号服务器；发布包可以 strip，但绝不能把唯一一份符号一起丢掉。macOS 用 UUID 匹配 dSYM，ELF 平台用 build id；版本号相同但编译选项不同的两个二进制，内联决策可能完全不同，符号化结果就会错位。",
      },
      {
        type: "code",
        title: "归档三件套",
        code: `# 读出用来匹配的标识
llvm-dwarfdump --uuid app
readelf -n app | grep 'Build ID'

# 用同一份调试文件做符号化
llvm-symbolizer --obj=app.debug 0x1044`,
        language: "bash",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先确认符号文件与二进制同源",
        text: "符号化结果整体偏移、函数名对得上但行号全错，通常不是工具问题，而是符号文件与二进制不是同一次构建。先比对 build id 或 UUID，再检查优化级别与编译器版本。线上环境还要确保 ASLR 后的地址先减去模块基址，否则查表一定失败；PIE 可执行文件尤其容易在这里出错。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "行号表、内联栈与分离调试文件",
      },
      {
        type: "p",
        text: "DWARF 的行号表本质上是一段把地址区间映射到文件、行、列的字节码程序，符号化工具执行它就能回答某条指令来自哪一行。内联信息则记录在 DW_TAG_inlined_subroutine 里：一个物理函数可能包含多层逻辑调用，越内层的内联函数在栈里越靠前。只保留行号表而不保留完整 DWARF，能显著缩小体积，但会丢掉变量类型和内联链。分离调试文件把调试段从可执行文件中拆出去，macOS 由 dsymutil 收集成 dSYM，ELF 平台常用 objcopy 或 split DWARF 生成独立的 debug 文件；运行时映射同一份源码，符号服务器按 build id 取回对应文件。只要这个映射链完整，发布包被 strip 也仍然可以在事后完整还原崩溃现场。",
      },
      {
        type: "code",
        title: "检查行号与内联信息",
        code: `llvm-dwarfdump --debug-line app      # 行号表
llvm-dwarfdump --debug-info app      # 内联调用链与变量
llvm-dwarfdump --uuid app            # macOS UUID / ELF build id`,
        language: "bash",
      },
    ],
    exercise: {
      title: "崩溃栈本地化",
      brief:
        "给定调用栈地址与固定符号表，按 full、line、strip 三种发布配置还原函数、偏移、文件行号与内联信息，并统计无法解析的帧。",
      requirements: [
        "读取 mode 与 n（n >= 0），mode 只能是 full、line、strip",
        "随后读取 n 个以 0x 开头的十六进制地址",
        "符号表固定为 kSymbols，区间是左闭右开 [begin, end)，按声明顺序取第一个匹配项",
        "full：输出 [i] 0xADDR NAME+0xOFF at FILE:LINE，有内联信息时追加 (inline: NAME)",
        "line：只输出 [i] 0xADDR FILE:LINE",
        "strip 或地址查不到：输出 [i] 0xADDR ??，并计入 unresolved",
        "地址固定 8 位十六进制补零，偏移固定 2 位；程序开头输出 mode 与 frames",
        "最后输出 unresolved: k；strip 模式下所有帧都算 unresolved",
        "无法解析的地址 token 按 0 处理，仍然输出一行",
      ],
      starter: `#include <charconv>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <string_view>
#include <system_error>

struct Symbol {
    std::uint32_t begin;
    std::uint32_t end;
    const char* name;
    const char* file;
    int line;
    const char* inlined;
};

[[maybe_unused]] constexpr Symbol kSymbols[] = {
    {0x1000, 0x1030, "main", "src/main.cpp", 21, nullptr},
    {0x1030, 0x10a0, "parse_frame", "src/parse.cpp", 88, "parse_header"},
    {0x10a0, 0x1120, "decode_block", "src/codec.cpp", 241, nullptr},
    {0x1120, 0x1180, "checksum", "src/hash.cpp", 57, nullptr},
};

std::string hex(std::uint32_t value, int width) {
    std::ostringstream out;
    out << std::hex << std::setw(width) << std::setfill('0') << value;
    return out.str();
}

bool parse_address(std::string_view text, std::uint32_t& address) {
    (void)text;
    (void)address;
    // TODO: 去掉可选的 0x 前缀，用 std::from_chars 按 16 进制解析
    return false;
}

const Symbol* find_symbol(std::uint32_t address) {
    (void)address;
    // TODO: 在 kSymbols 中查找 begin <= address < end 的区间
    return nullptr;
}

int main() {
    std::string mode_text;
    int frame_count = 0;
    if (!(std::cin >> mode_text >> frame_count) || frame_count < 0) {
        return 0;
    }

    std::cout << "mode: " << mode_text << '\\n';
    std::cout << "frames: " << frame_count << '\\n';

    int unresolved = 0;
    for (int i = 0; i < frame_count; ++i) {
        std::string token;
        std::cin >> token;

        std::uint32_t address = 0;
        const bool parsed = parse_address(token, address);
        const Symbol* symbol = parsed ? find_symbol(address) : nullptr;
        (void)symbol;

        std::cout << '[' << i << "] 0x" << hex(address, 8);
        // TODO: 根据 mode 输出函数名、偏移、文件行号或 ??
        std::cout << '\\n';
    }

    std::cout << "unresolved: " << unresolved << '\\n';
    return 0;
}`,
      solution: `#include <charconv>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <string_view>
#include <system_error>

struct Symbol {
    std::uint32_t begin;
    std::uint32_t end;
    const char* name;
    const char* file;
    int line;
    const char* inlined;
};

constexpr Symbol kSymbols[] = {
    {0x1000, 0x1030, "main", "src/main.cpp", 21, nullptr},
    {0x1030, 0x10a0, "parse_frame", "src/parse.cpp", 88, "parse_header"},
    {0x10a0, 0x1120, "decode_block", "src/codec.cpp", 241, nullptr},
    {0x1120, 0x1180, "checksum", "src/hash.cpp", 57, nullptr},
};

enum class Mode { full, line, strip };

std::string hex(std::uint32_t value, int width) {
    std::ostringstream out;
    out << std::hex << std::setw(width) << std::setfill('0') << value;
    return out.str();
}

bool parse_address(std::string_view text, std::uint32_t& address) {
    if (text.size() > 2 && text[0] == '0' && (text[1] == 'x' || text[1] == 'X')) {
        text.remove_prefix(2);
    }
    if (text.empty()) {
        return false;
    }
    std::uint32_t value = 0;
    const char* const first = text.data();
    const char* const last = text.data() + text.size();
    const auto [ptr, ec] = std::from_chars(first, last, value, 16);
    if (ec != std::errc{} || ptr != last) {
        return false;
    }
    address = value;
    return true;
}

const Symbol* find_symbol(std::uint32_t address) {
    for (const Symbol& symbol : kSymbols) {
        if (address >= symbol.begin && address < symbol.end) {
            return &symbol;
        }
    }
    return nullptr;
}

int main() {
    std::string mode_text;
    int frame_count = 0;
    if (!(std::cin >> mode_text >> frame_count) || frame_count < 0) {
        return 0;
    }

    Mode mode = Mode::full;
    if (mode_text == "line") {
        mode = Mode::line;
    } else if (mode_text == "strip") {
        mode = Mode::strip;
    }

    std::cout << "mode: " << mode_text << '\\n';
    std::cout << "frames: " << frame_count << '\\n';

    int unresolved = 0;
    for (int i = 0; i < frame_count; ++i) {
        std::string token;
        std::cin >> token;

        std::uint32_t address = 0;
        const bool parsed = parse_address(token, address);
        const Symbol* symbol = parsed ? find_symbol(address) : nullptr;

        std::cout << '[' << i << "] 0x" << hex(address, 8);

        if (mode == Mode::strip || symbol == nullptr) {
            std::cout << " ??";
            ++unresolved;
        } else if (mode == Mode::line) {
            std::cout << ' ' << symbol->file << ':' << symbol->line;
        } else {
            std::cout << ' ' << symbol->name << "+0x" << hex(address - symbol->begin, 2)
                      << " at " << symbol->file << ':' << symbol->line;
            if (symbol->inlined != nullptr) {
                std::cout << " (inline: " << symbol->inlined << ')';
            }
        }
        std::cout << '\\n';
    }

    std::cout << "unresolved: " << unresolved << '\\n';
    return 0;
}`,
      hint: "先解析地址，再在 kSymbols 里从左到右找第一个满足 begin <= address < end 的区间；区间右端是开区间，恰好等于 end 的地址属于下一个函数。full 模式下偏移是 address - begin，用十六进制打印；line 模式跳过函数名；strip 模式不需要查表，所有帧都输出 ??。",
      success: "地址、函数、偏移、行号与内联帧已经能一一对应。接下来，让消毒器在错误发生的第一现场把问题分类。",
      tests: [
        {
          name: "全量符号：函数、偏移与内联",
          stdin: "full 4\n0x1000 0x1044 0x10a8 0x2000\n",
          expected:
            "mode: full\nframes: 4\n[0] 0x00001000 main+0x00 at src/main.cpp:21\n[1] 0x00001044 parse_frame+0x14 at src/parse.cpp:88 (inline: parse_header)\n[2] 0x000010a8 decode_block+0x08 at src/codec.cpp:241\n[3] 0x00002000 ??\nunresolved: 1\n",
        },
        {
          name: "仅行号表",
          stdin: "line 4\n0x1030 0x1120 0x117f 0x1180\n",
          expected:
            "mode: line\nframes: 4\n[0] 0x00001030 src/parse.cpp:88\n[1] 0x00001120 src/hash.cpp:57\n[2] 0x0000117f src/hash.cpp:57\n[3] 0x00001180 ??\nunresolved: 1\n",
        },
        {
          name: "剥离符号",
          stdin: "strip 2\n0x1000 0x9999\n",
          expected:
            "mode: strip\nframes: 2\n[0] 0x00001000 ??\n[1] 0x00009999 ??\nunresolved: 2\n",
        },
        {
          name: "综合：半开区间与边界地址",
          stdin: "full 6\n0x102f 0x1030 0x109f 0x10a0 0x111f 0x1120\n",
          expected:
            "mode: full\nframes: 6\n[0] 0x0000102f main+0x2f at src/main.cpp:21\n[1] 0x00001030 parse_frame+0x00 at src/parse.cpp:88 (inline: parse_header)\n[2] 0x0000109f parse_frame+0x6f at src/parse.cpp:88 (inline: parse_header)\n[3] 0x000010a0 decode_block+0x00 at src/codec.cpp:241\n[4] 0x0000111f decode_block+0x7f at src/codec.cpp:241\n[5] 0x00001120 checksum+0x00 at src/hash.cpp:57\nunresolved: 0\n",
        },
        {
          name: "综合：零地址、全 F 与程序末尾",
          stdin: "full 4\n0x0 0xffffffff 0x1180 0x10a0\n",
          expected:
            "mode: full\nframes: 4\n[0] 0x00000000 ??\n[1] 0xffffffff ??\n[2] 0x00001180 ??\n[3] 0x000010a0 decode_block+0x00 at src/codec.cpp:241\nunresolved: 3\n",
        },
      ],
    },
    quiz: [
      {
        q: "为什么调用点符号化时经常要把地址减一？",
        options: [
          "地址是相对模块基址的偏移",
          "返回地址指向调用指令的下一条，减一才落在调用点上",
          "DWARF 的行号从 1 开始计数",
          "减一是为了抵消 ASLR",
        ],
        answer: 1,
        explanation:
          "调用指令压栈的是返回地址，即调用之后那条指令的地址。直接符号化会落到下一行甚至下一个函数，所以对调用点通常先减一。内联帧需要读取 DWARF 内联栈，不是简单减一能解决的。",
      },
      {
        q: "发布包 strip 之后，最稳妥的符号化做法是？",
        options: [
          "用同版本的任意一次构建的符号文件",
          "构建时按 build id 或 UUID 归档调试文件，崩溃时用同一份符号化",
          "只要开启 -O2 就能自动还原行号",
          "从崩溃地址直接反推源码行号",
        ],
        answer: 1,
        explanation:
          "符号文件必须与二进制同源，build id 或 UUID 是匹配依据。同版本不同编译选项会产生不同的内联与布局，符号化结果会错位；strip 之后无法从二进制本身恢复行号。",
      },
    ],
    interview: [
      {
        q: "符号表、DWARF 与 unwind 表分别解决什么问题？strip 时各自会怎样？",
        a: "符号表给出函数与全局变量的名字到地址的映射，动态符号表还负责跨模块导出。DWARF 描述类型、变量、行号表与内联调用链，负责把地址精确落到源码位置。unwind 表描述如何从当前帧恢复调用者的寄存器与栈指针，决定 backtrace 与异常展开能否继续。strip 通常会移除符号表与调试段，但保留 unwind 表，否则异常处理会失效；如果只想保留行号，可以用 -gline-tables-only 控制 DWARF 的体积。",
      },
      {
        q: "-O2 -g 的构建还能调试吗？会遇到哪些限制，如何取舍？",
        a: "能调试，但体验不同于 -O0。优化会内联函数、重排指令、合并或消除变量，单步会跳行，断点可能落在意外的位置，局部变量可能显示 optimized out。取舍方式是：复现崩溃与看栈用 -O2 -g 加完整符号；需要逐行跟踪时临时用 -O1 或 -Og；不要为了调试把发布构建整体降成 -O0，否则改变了代码形状，问题可能不再复现。关键是保存与二进制匹配的符号文件，并接受优化下栈与行号的近似性。",
      },
    ],
  },
  {
    id: "sanitizer-triage",
    trackId: "core",
    order: 30,
    chapter: "C18 / 消毒器分流",
    title: "消毒器报告分流：先分类，再决定修什么",
    subtitle: "同一份崩溃日志里，内存错误、数据竞争与未定义行为需要不同的处理顺序。",
    difficulty: 3,
    minutes: 27,
    tags: ["asan", "ubsan", "tsan", "lsan", "triage"],
    objectives: [
      "按工具与错误类型把 sanitizer 报告分到内存、竞争、UB 与泄漏四类",
      "说清修复优先级与每类报告的阅读重点",
      "为 CI 设计可复现、可归档、不滥用的消毒器流程",
    ],
    concepts: [
      {
        type: "p",
        text: "消毒器是编译期插桩加运行期检查：AddressSanitizer 用影子内存记录每一块内存是否可访问，在堆、栈、全局对象周围布置红区与隔离区；UndefinedBehaviorSanitizer 在算术、移位、指针解引用等位置插入检查；ThreadSanitizer 用 happens-before 关系检测数据竞争；MemorySanitizer 跟踪未初始化内存；LeakSanitizer 在进程退出时检查仍被引用的分配。它们不是测试的替代品，而是让被测试覆盖到的错误在第一次发生时立刻暴露，并带上足够定位的栈。",
      },
      {
        type: "table",
        headers: ["工具", "主要检测", "典型报告", "相对开销"],
        rows: [
          ["ASan", "越界、悬垂、重复释放、栈使用后返回", "heap-use-after-free", "约 2 倍"],
          ["UBSan", "有符号溢出、非法移位、空指针、对齐", "signed-integer-overflow", "较小"],
          ["TSan", "数据竞争、锁顺序反转", "data-race", "5 到 10 倍"],
          ["MSan", "读取未初始化内存", "use-of-uninitialized-value", "约 3 倍"],
          ["LSan", "退出时仍不可达的分配", "direct-leak", "通常随 ASan 启用"],
        ],
      },
      {
        type: "code",
        title: "把消毒器加进开发构建",
        code: `clang++ -std=c++20 -O1 -g -fno-omit-frame-pointer \\
    -fsanitize=address,undefined main.cpp -o app_asan

clang++ -std=c++20 -O1 -g -fno-omit-frame-pointer \\
    -fsanitize=thread main.cpp -o app_tsan`,
        language: "bash",
      },
      {
        type: "p",
        text: "读 ASan 报告先看三件事：错误类型与访问地址、访问发生在堆还是栈、分配与释放的调用栈。heap-use-after-free 说明对象已经释放又被访问，关键是把分配栈与释放栈放在一起看所有权；heap-buffer-overflow 说明越过了分配块边界，要看访问偏移与分配大小；stack-buffer-overflow 发生在栈对象上，通常是数组下标或 memcpy 长度算错；stack-use-after-return 则是函数返回后仍在用它的栈地址，往往来自返回局部变量的指针或引用，它需要运行期伪栈帧支持，默认行为随平台与版本而异。错误类型不同，修复方向完全不同，不要只盯着最后一行。",
      },
      {
        type: "h",
        text: "triage 的顺序",
      },
      {
        type: "p",
        text: "修复顺序建议是内存安全、数据竞争、未定义行为、泄漏。内存错误会让程序读到任意内容或写坏堆结构，现象随机，还会掩盖后面的问题；数据竞争的结果依赖调度，同样不可复现；未定义行为可能被优化器放大成任意结果；泄漏通常不改变单次执行的正确性，可以稍后处理。分类之后先做最小复现，再沿着分配与释放、加锁与解锁、输入与分支去找根因。把不同类别混在一个 issue 里，会让优先级和验证标准都变得模糊。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "复现", text: "固定输入、线程数与构建选项，确认报告稳定出现" },
          { key: "02", title: "保留现场", text: "用 -O1 -g 构建，保存完整报告、二进制与符号" },
          { key: "03", title: "最小化", text: "删掉无关输入与代码，直到剩下最短的触发路径" },
          { key: "04", title: "定位根因", text: "对照分配与释放、加锁与解锁，确认所有权或同步错误" },
          { key: "05", title: "回归", text: "把最小用例加入测试，并在 CI 的消毒器任务中固化" },
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用 suppression 掩盖未知",
        text: "suppression 只应该用于已经确认的第三方误报或平台限制，并且要写清 owner、原因与过期时间。把新出现的报告直接加进抑制文件，等于把消毒器关掉。更危险的是全局关闭某个检查，例如为了绕过一次越界而禁用整个 ASan，后续所有内存错误都会静默通过。",
      },
      {
        type: "p",
        text: "常见误判有四类。把 stack-buffer-overflow 当成堆问题，是因为没看访问地址属于哪个内存区域；把 LSan 的间接泄漏当成独立 bug，实际上它通常由直接泄漏的对象持有；把 TSan 的 lock-order-inversion 当成 data-race，两者一个是锁顺序死锁风险，一个是缺少同步；把 UBSan 的无符号回绕当成严重错误，而无符号回绕在 C++ 中是良好定义的，真正危险的是有符号溢出与非法移位。分类时先确认语言语义，再谈修复。",
      },
      {
        type: "code",
        title: "运行期开关与抑制文件",
        code: `# 第一次错误就中止，便于拿到 core 与完整栈
ASAN_OPTIONS=halt_on_error=1:abort_on_error=1 ./app_asan

# 只对确认过的第三方库使用抑制，并定期复查
LSAN_OPTIONS=suppressions=lsan.supp ./app_asan`,
        language: "bash",
      },
      {
        type: "p",
        text: "消毒器只能看到被执行到的路径。测试没覆盖的分支、只在特定调度下出现的竞争、被自定义内存池绕过的越界，都不会自动暴露。内存池一次申请大块再切分，ASan 只看到大块的边界，池内部的越界需要手动 poison 或改用带检查的分配器。MSan 要求整个程序包括依赖库都插桩，否则会把未初始化值当成已初始化。把消毒器当成覆盖率的放大器，而不是正确性的证明。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "CI 里给消毒器一个独立任务",
        text: "消毒器构建建议固定 -O1 -g -fno-omit-frame-pointer，与发布构建分开跑，避免拖慢主流程。失败时上传完整报告、二进制与符号文件，并保留触发输入。ASan 与 TSan 不能在同一次构建中同时开启，MSan 需要全量插桩；这些组合限制应该写进构建脚本，而不是靠每个开发者记忆。",
      },
      {
        type: "p",
        text: "消毒器也有边界。Valgrind 不需要重新编译，能发现部分未初始化读与泄漏，但速度慢，且看不到语言层面的未定义行为；静态分析能覆盖未执行路径，但误报率高、对动态分配不敏感；生产环境的采样 profiler 能发现热点，却不能替代内存检查。合理组合是：静态分析守住提交，单元测试加 ASan 与 UBSan 守住合并，TSan 单独跑并发用例，LSan 跟随 ASan 兜底，线上再用崩溃与指标补最后一层。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "ASan 报告的三段式阅读法",
      },
      {
        type: "p",
        text: "一份 ASan 报告通常包含错误摘要、访问栈、分配栈与释放栈。先读摘要确认错误类型和访问宽度，再看访问地址落在红区、已释放区域还是栈帧；然后沿着分配栈找到对象诞生的位置，沿着释放栈找到生命周期结束的位置，两者之间的时间差就是 bug 的窗口。隔离区会推迟内存复用，所以 use-after-free 在 ASan 下几乎必然命中，而在普通构建里可能因为内存还没被覆盖而看起来正常。不要因为普通构建不复现就否定报告；相反，应该用报告里的分配与释放栈去核对所有权设计。",
      },
      {
        type: "code",
        title: "报告里的关键行",
        code: `==1==ERROR: AddressSanitizer: heap-use-after-free on address 0x602000000010
READ of size 4 at 0x602000000010 thread T0
    #0 0x100001044 in parse_frame src/parse.cpp:88
freed by thread T0 here:
    #0 0x100002010 in operator delete(void*)
    #1 0x100001120 in release_frame src/frame.cpp:41
previously allocated by thread T0 here:
    #0 0x100002100 in operator new(unsigned long)
    #1 0x100001030 in make_frame src/frame.cpp:22`,
      },
    ],
    exercise: {
      title: "消毒器报告分流",
      brief:
        "读取一组工具与错误类型，把它们分到 memory、race、ub、leak、unknown 五类，汇总数量，找出出现最多的错误类型，并按优先级给出处理结论。",
      requirements: [
        "读取 n（n >= 0），随后 n 行 tool kind，两个字段都不含空格",
        "按固定映射分类：asan 的 heap-use-after-free、heap-buffer-overflow、stack-buffer-overflow、stack-use-after-return、use-after-poison 属于 memory",
        "tsan 的 data-race、lock-order-inversion 属于 race；ubsan 的 signed-integer-overflow、misaligned-pointer、null-pointer 属于 ub；lsan 的 direct-leak、indirect-leak 属于 leak",
        "其余组合一律归入 unknown，不得按前缀猜测",
        "依次输出 total，以及 memory、race、ub、leak、unknown 五个计数",
        "top 输出出现次数最多的 kind 与次数，并列取字典序最小者；没有记录时输出 top: none",
        "verdict 按 memory、race、ub、leak、unknown 的优先级输出 fix-memory、fix-race、fix-ub、fix-leak、review-unknown，全为空时输出 clean",
        "同一 kind 出现多次必须累加；输出顺序固定，不随输入顺序变化",
      ],
      starter: `#include <array>
#include <cstddef>
#include <iostream>
#include <map>
#include <string>
#include <string_view>

enum class Family { memory, race, ub, leak, unknown };

constexpr std::size_t kFamilyCount = 5;
constexpr const char* kFamilyNames[] = {"memory", "race", "ub", "leak", "unknown"};

Family classify(std::string_view tool, std::string_view kind) {
    (void)tool;
    (void)kind;
    // TODO: 按工具与错误类型分类，无法识别的组合返回 Family::unknown
    return Family::unknown;
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) {
        return 0;
    }

    std::array<int, kFamilyCount> family_counts{};
    std::map<std::string, int> kind_counts;

    for (int i = 0; i < n; ++i) {
        std::string tool;
        std::string kind;
        std::cin >> tool >> kind;

        const Family family = classify(tool, kind);
        ++family_counts[static_cast<std::size_t>(family)];
        ++kind_counts[kind];
    }

    // TODO: 选出出现次数最多的 kind，并列时取字典序最小者
    // TODO: 按 memory、race、ub、leak、unknown 的优先级计算 verdict

    std::cout << "total: " << n << '\\n';
    for (std::size_t i = 0; i < kFamilyCount; ++i) {
        std::cout << kFamilyNames[i] << ": " << family_counts[i] << '\\n';
    }
    // TODO: 输出 top 与 verdict
    return 0;
}`,
      solution: `#include <array>
#include <cstddef>
#include <iostream>
#include <map>
#include <string>
#include <string_view>

enum class Family { memory, race, ub, leak, unknown };

constexpr std::size_t kFamilyCount = 5;
constexpr const char* kFamilyNames[] = {"memory", "race", "ub", "leak", "unknown"};

Family classify(std::string_view tool, std::string_view kind) {
    if (tool == "asan") {
        if (kind == "heap-use-after-free" || kind == "heap-buffer-overflow" ||
            kind == "stack-buffer-overflow" || kind == "stack-use-after-return" ||
            kind == "use-after-poison") {
            return Family::memory;
        }
    } else if (tool == "tsan") {
        if (kind == "data-race" || kind == "lock-order-inversion") {
            return Family::race;
        }
    } else if (tool == "ubsan") {
        if (kind == "signed-integer-overflow" || kind == "misaligned-pointer" ||
            kind == "null-pointer") {
            return Family::ub;
        }
    } else if (tool == "lsan") {
        if (kind == "direct-leak" || kind == "indirect-leak") {
            return Family::leak;
        }
    }
    return Family::unknown;
}

int main() {
    int n = 0;
    if (!(std::cin >> n) || n < 0) {
        return 0;
    }

    std::array<int, kFamilyCount> family_counts{};
    std::map<std::string, int> kind_counts;

    for (int i = 0; i < n; ++i) {
        std::string tool;
        std::string kind;
        std::cin >> tool >> kind;

        const Family family = classify(tool, kind);
        ++family_counts[static_cast<std::size_t>(family)];
        ++kind_counts[kind];
    }

    std::string top_kind;
    int top_count = 0;
    for (const auto& [kind, count] : kind_counts) {
        if (count > top_count) {
            top_count = count;
            top_kind = kind;
        }
    }

    const char* verdict = "clean";
    if (family_counts[static_cast<std::size_t>(Family::memory)] > 0) {
        verdict = "fix-memory";
    } else if (family_counts[static_cast<std::size_t>(Family::race)] > 0) {
        verdict = "fix-race";
    } else if (family_counts[static_cast<std::size_t>(Family::ub)] > 0) {
        verdict = "fix-ub";
    } else if (family_counts[static_cast<std::size_t>(Family::leak)] > 0) {
        verdict = "fix-leak";
    } else if (family_counts[static_cast<std::size_t>(Family::unknown)] > 0) {
        verdict = "review-unknown";
    }

    std::cout << "total: " << n << '\\n';
    for (std::size_t i = 0; i < kFamilyCount; ++i) {
        std::cout << kFamilyNames[i] << ": " << family_counts[i] << '\\n';
    }
    if (top_kind.empty()) {
        std::cout << "top: none\\n";
    } else {
        std::cout << "top: " << top_kind << " (" << top_count << ")\\n";
    }
    std::cout << "verdict: " << verdict << '\\n';
    return 0;
}`,
      hint: "分类函数只相信工具与错误类型的组合，不要看到 overflow 就归入 memory。统计 kind 时用 std::map，遍历顺序天然按字典序，严格大于才更新即可实现并列取最小。verdict 的优先级用 else if 串起来，顺序就是 memory、race、ub、leak、unknown。",
      success: "你已经能把一份混合报告拆成可排序、可决策的工作队列。记住：先修内存，再谈竞争与未定义行为。",
      tests: [
        {
          name: "四类混合",
          stdin:
            "4\nasan heap-use-after-free\ntsan data-race\nubsan signed-integer-overflow\nlsan direct-leak\n",
          expected:
            "total: 4\nmemory: 1\nrace: 1\nub: 1\nleak: 1\nunknown: 0\ntop: data-race (1)\nverdict: fix-memory\n",
        },
        {
          name: "同类聚合与 UB",
          stdin:
            "4\nasan stack-buffer-overflow\nasan stack-buffer-overflow\nubsan misaligned-pointer\nlsan direct-leak\n",
          expected:
            "total: 4\nmemory: 2\nrace: 0\nub: 1\nleak: 1\nunknown: 0\ntop: stack-buffer-overflow (2)\nverdict: fix-memory\n",
        },
        {
          name: "仅泄漏与未知工具",
          stdin: "3\nlsan direct-leak\nlsan direct-leak\nfoo bar\n",
          expected:
            "total: 3\nmemory: 0\nrace: 0\nub: 0\nleak: 2\nunknown: 1\ntop: direct-leak (2)\nverdict: fix-leak\n",
        },
        {
          name: "综合：空报告",
          stdin: "0\n",
          expected:
            "total: 0\nmemory: 0\nrace: 0\nub: 0\nleak: 0\nunknown: 0\ntop: none\nverdict: clean\n",
        },
        {
          name: "综合：竞争优先于 UB 与泄漏",
          stdin:
            "5\ntsan lock-order-inversion\ntsan lock-order-inversion\nubsan null-pointer\nlsan direct-leak\nfoo bar\n",
          expected:
            "total: 5\nmemory: 0\nrace: 2\nub: 1\nleak: 1\nunknown: 1\ntop: lock-order-inversion (2)\nverdict: fix-race\n",
        },
      ],
    },
    quiz: [
      {
        q: "ASan 与 TSan 能在同一次构建中同时开启吗？",
        options: [
          "能，用 -fsanitize=address,thread 即可",
          "不能，两者的影子内存与运行期库互相冲突",
          "能，但只能在 macOS 上",
          "能，只要关闭优化",
        ],
        answer: 1,
        explanation:
          "ASan 与 TSan 都需要接管内存布局与运行期，影子内存方案互不兼容，链接阶段或运行期就会冲突。正确做法是分成两个构建、两个 CI 任务。",
      },
      {
        q: "面对第三方库里已经确认的误报，最合适的处理方式是？",
        options: [
          "全局关闭对应的消毒器",
          "写带 owner、原因与过期时间的 suppression，并定期复查",
          "删除触发误报的测试",
          "在源码里加注释说明可以忽略",
        ],
        answer: 1,
        explanation:
          "suppression 是针对已知误报的最小豁免，必须可追踪、可过期。全局关闭会让后续真实错误静默通过，删除测试则直接丢掉覆盖。",
      },
    ],
    interview: [
      {
        q: "ASan、UBSan、TSan、MSan 各自能发现什么，为什么不能互相替代？",
        a: "ASan 检查内存访问的合法性，覆盖越界、use-after-free、重复释放、栈使用后返回，靠红区与影子内存。UBSan 检查语言层面的未定义行为，例如有符号溢出、非法移位、空指针解引用、对齐错误，它不跟踪对象生命周期。TSan 检查多线程间的数据竞争与锁顺序问题，靠 happens-before 关系。MSan 跟踪未初始化内存的传播，能发现读取未初始化值。四者插桩点与运行期模型不同，覆盖的错误集合几乎不重叠；ASan 与 TSan 还不能同时开启。工程上按需要组合成多个构建，而不是期待一个开关解决所有问题。",
      },
      {
        q: "拿到一份 sanitizer 报告，你的 triage 流程是什么？",
        a: "先确认报告来自哪个工具、哪类错误，保留完整输出、二进制与符号，避免只截最后一行。再做最小复现：固定输入、线程数、构建选项，必要时降到 -O1 -g。然后按类别决定优先级：内存安全优先，其次是数据竞争、未定义行为、泄漏。阅读时把访问栈与分配、释放栈对照起来，确认所有权或同步契约在哪一步被破坏。修复根因后，把最小用例加入回归测试，并在 CI 的消毒器任务中固化。最后检查是否有同类路径，避免只修一个调用点。",
      },
    ],
  },
];
