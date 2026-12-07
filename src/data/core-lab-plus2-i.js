// Native Lab · Core 扩充（I 部分：文本与工程）。
// 三课分别覆盖子串检索、字符串分词与正则捕获。
// 全部练习为纯 C++20、确定性 stdin/stdout，不依赖第三方库。
// concepts 只使用 p / h / code / callout / table / list 六种块。

export const CORE_LAB_PLUS2_I_LESSONS = [
  {
    id: "string-search",
    trackId: "core",
    chapter: "C09 / 文本检索",
    title: "std::string::find：在边界上做检索",
    subtitle: "npos、pos 参数与重叠匹配，决定统计结果是否正确。",
    difficulty: 2,
    minutes: 22,
    tags: ["find", "rfind", "npos", "重叠匹配", "大小写"],
    objectives: [
      "用 find 与 rfind 定位子串，用 npos 区分「没找到」和下标 0",
      "用 pos 参数分别统计不重叠与重叠出现，保证循环一定推进",
      "实现 ASCII 大小写不敏感检索，并说明字节下标与字符下标的差别",
    ],
    concepts: [
      {
        type: "p",
        text: "子串检索看起来只是调用一次 find，真正容易出错的却是边界：没找到时返回什么，从哪个位置继续找，重叠的出现算一次还是两次，大小写不同的文本怎么比较。这四个问题没有统一答案，必须由你根据业务语义先定义清楚，再落到循环的推进方式上。很多统计错误不是 find 用错了，而是「下一次从哪里开始」没有想明白。",
      },
      {
        type: "h",
        text: "npos 是越界哨兵，不是普通下标",
      },
      {
        type: "p",
        text: "std::string::find 找不到目标时返回 std::string::npos。它的类型是 size_type，值等于该类型能表示的最大值，因此可以安全地参与比较，但不能当成 -1 去做算术。若把返回值先存进 int，再与 -1 比较，在 64 位平台上会因截断而得到错误结论。正确做法是始终用 std::string::npos 或 auto 接收，需要输出时再显式转换。",
      },
      {
        type: "code",
        title: "最基本的定位",
        code: `#include <iostream>
#include <string>

int main() {
    const std::string text = "banana";
    const std::string key = "ana";

    const std::size_t first = text.find(key);   // 1
    const std::size_t last = text.rfind(key);   // 3

    if (first == std::string::npos) {
        std::cout << "not found\\n";
    } else {
        std::cout << first << ' ' << last << '\\n';
    }
    return 0;
}`,
      },
      {
        type: "table",
        headers: ["成员函数", "语义", "典型用途"],
        rows: [
          ["find", "从左向右找子串", "首次出现位置"],
          ["rfind", "从右向左找子串", "最后一次出现位置"],
          ["find_first_of", "找任意一个给定字符", "扫描分隔符或非法字符"],
          ["find_last_of", "从右向左找任意一个给定字符", "取最后一段路径"],
          ["find_first_not_of", "找第一个不在集合中的字符", "跳过前导空白"],
          ["find_last_not_of", "从右向左找不在集合中的字符", "去掉尾部空白"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "空模式永远能匹配",
        text: "对任意字符串调用 find 传入空串，结果都是 0，rfind 传入空串则返回长度。空模式在语义上确实可以匹配每个位置，但如果你用「命中后 pos 加上模式长度」来推进，长度是 0，循环就不会前进。工程代码要么在入口拒绝空模式，要么单独定义空模式的统计规则，不能让它悄悄进入循环。",
      },
      {
        type: "h",
        text: "pos 参数决定下一次从哪里开始",
      },
      {
        type: "code",
        title: "不重叠与重叠两种统计",
        code: `#include <iostream>
#include <string>

int main() {
    const std::string text = "aaaaa";
    const std::string key = "aa";

    std::size_t non_overlap = 0;
    for (std::size_t pos = 0; pos <= text.size();) {
        const std::size_t hit = text.find(key, pos);
        if (hit == std::string::npos) break;
        ++non_overlap;
        pos = hit + key.size();   // 跳过整个匹配
    }

    std::size_t overlap = 0;
    for (std::size_t pos = 0; pos <= text.size();) {
        const std::size_t hit = text.find(key, pos);
        if (hit == std::string::npos) break;
        ++overlap;
        pos = hit + 1;            // 只前进一个字节
    }

    std::cout << non_overlap << ' ' << overlap << '\\n';  // 2 4
    return 0;
}`,
      },
      {
        type: "p",
        text: "不重叠统计把起点推进到 hit 加模式长度，重叠统计只推进到 hit 加 1。前者适合统计「出现了多少个独立的关键词」，后者适合找所有可能的匹配位置，例如在 DNA 序列里搜索短片段。两种循环都必须保证 pos 严格增大：模式非空时上述写法自然满足；模式可能为空时则要额外拦截，否则 find 会在同一位置反复返回，循环永不结束。",
      },
      {
        type: "h",
        text: "大小写与字节边界",
      },
      {
        type: "code",
        title: "ASCII 折叠后再检索",
        code: `#include <cctype>
#include <iostream>
#include <string>

std::string lower_ascii(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return s;
}

int main() {
    const std::string text = "AbCabcABC";
    const std::string key = "abc";

    const std::string lt = lower_ascii(text);
    const std::string lk = lower_ascii(key);
    std::cout << lt.find(lk) << '\\n';  // 0
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "下标是字节，不是字符",
        text: "std::string 的 find 返回的是字节下标。对纯 ASCII 文本，字节下标等于字符下标；对 UTF-8 中文，一个汉字通常占三个字节，于是第 2 个字符的起始下标可能是 3。把 find 的结果直接当成人眼看到的列号去截断或高亮，就会错位。真正按 Unicode 字符或字素簇检索需要额外的库，标准库的 string 只提供字节视图。",
      },
      {
        type: "p",
        text: "把检索放回工程现场：如果只是找固定子串，find 是最稳的选择；如果要在长文本里反复搜索同一模式，可以预编译 std::boyer_moore_searcher 或 std::boyer_moore_horspool_searcher 再交给 std::search；如果模式本身是语法，例如「三个数字加一个横线」，才应该考虑正则。选型的分界线是模式是否固定，而不是哪个接口看起来更高级。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "为什么 find 不返回 int",
      },
      {
        type: "p",
        text: "字符串长度在标准库里用 size_type 表示，它通常是无符号的 std::size_t。find 需要在「合法下标」之外再表达一个「不存在」，于是选择了该无符号类型能表示的最大值作为哨兵，也就是 npos。这个设计避免了引入额外的布尔返回值，也让所有下标保持同一类型。代价是无符号数没有负数：把 npos 赋给 int 会发生实现定义的截断，把它与 -1 比较也可能因为隐式转换而得到意外结果。写检索代码时，把所有位置变量都保持为 std::size_t 或 auto，只在最终输出时做一次显式转换，是最省心的纪律。",
      },
      {
        type: "list",
        items: [
          "入口处确认模式是否允许为空，若允许则单独定义空模式的计数与位置语义。",
          "每次命中后检查 pos 是否严格增大，重叠统计用 hit 加 1，不重叠统计用 hit 加模式长度。",
          "位置变量保持 size_type，需要打印时再转成有符号类型，避免 npos 被截断成看似合法的小下标。",
        ],
      },
    ],
    exercise: {
      title: "子串检索报告",
      brief:
        "读取一段文本和一个模式，输出首次位置、末次位置、不重叠次数、重叠次数、非重叠起点列表，以及大小写不敏感的首个位置。所有下标按字节计算，找不到统一写 -1。",
      requirements: [
        "读取两行：第一行是文本 text，第二行是模式 pattern；两者都不含空白字符且非空",
        "输出 first=、last=、count=、overlap=、positions=、ci_first= 六行",
        "first 与 last 分别是 find 与 rfind 的结果，找不到写 -1",
        "count 是非重叠出现次数，positions 是这些出现的起点，按升序用逗号分隔，没有出现时写 none",
        "overlap 是允许重叠的出现次数，循环用命中位置加 1 推进",
        "ci_first 是把文本与模式都折叠成 ASCII 小写后 find 的结果，找不到写 -1",
      ],
      starter: `#include <cctype>
#include <iostream>
#include <string>
#include <vector>

std::string lower_ascii(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return s;
}

int main() {
    std::string text;
    std::string pattern;
    if (!(std::cin >> text >> pattern)) return 0;

    // 在这里计算 first、last、非重叠位置与重叠次数

    // 在这里计算 ASCII 大小写不敏感的首个位置

    // 按 first、last、count、overlap、positions、ci_first 的顺序输出

    return 0;
}`,
      solution: `#include <cctype>
#include <iostream>
#include <string>
#include <vector>

std::string lower_ascii(std::string s) {
    for (char& c : s) {
        c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    }
    return s;
}

int main() {
    std::string text;
    std::string pattern;
    if (!(std::cin >> text >> pattern)) return 0;

    const std::size_t first = text.find(pattern);
    const std::size_t last = text.rfind(pattern);

    std::vector<std::size_t> positions;
    if (!pattern.empty()) {
        for (std::size_t pos = 0; pos <= text.size();) {
            const std::size_t hit = text.find(pattern, pos);
            if (hit == std::string::npos) break;
            positions.push_back(hit);
            pos = hit + pattern.size();
        }
    }

    std::size_t overlap = 0;
    if (!pattern.empty()) {
        for (std::size_t pos = 0; pos <= text.size();) {
            const std::size_t hit = text.find(pattern, pos);
            if (hit == std::string::npos) break;
            ++overlap;
            pos = hit + 1;
        }
    }

    const std::string lowered_text = lower_ascii(text);
    const std::string lowered_pattern = lower_ascii(pattern);
    const std::size_t ci = lowered_text.find(lowered_pattern);

    const auto as_index = [](std::size_t value) -> long long {
        return value == std::string::npos ? -1LL : static_cast<long long>(value);
    };

    std::cout << "first=" << as_index(first) << '\\n';
    std::cout << "last=" << as_index(last) << '\\n';
    std::cout << "count=" << positions.size() << '\\n';
    std::cout << "overlap=" << overlap << '\\n';

    std::cout << "positions=";
    if (positions.empty()) {
        std::cout << "none\\n";
    } else {
        for (std::size_t i = 0; i < positions.size(); ++i) {
            if (i != 0) std::cout << ',';
            std::cout << positions[i];
        }
        std::cout << '\\n';
    }

    std::cout << "ci_first=" << as_index(ci) << '\\n';
    return 0;
}`,
      hint: "不重叠统计把 pos 设为 hit 加模式长度，重叠统计设为 hit 加 1。first 与 last 可以直接用 find 和 rfind，找不到时返回 npos，输出前用辅助 lambda 转成 -1。大小写不敏感检索先复制两份小写副本再 find，注意 tolower 的实参先转成 unsigned char。",
      success: "你已经把「找到」和「从哪里继续」分开处理。现在位置、重叠与大小写三种语义都能被明确表达，而不是靠一次 find 猜结果。",
      tests: [
        {
          name: "基础重叠",
          stdin: "banana\nana\n",
          expected: "first=1\nlast=3\ncount=1\noverlap=2\npositions=1\nci_first=1\n",
        },
        {
          name: "完全找不到",
          stdin: "abcdef\ngh\n",
          expected: "first=-1\nlast=-1\ncount=0\noverlap=0\npositions=none\nci_first=-1\n",
        },
        {
          name: "单字符高度重叠",
          stdin: "aaaaa\naa\n",
          expected: "first=0\nlast=3\ncount=2\noverlap=4\npositions=0,2\nci_first=0\n",
        },
        {
          name: "综合：大小写折叠、首次与末次位置",
          stdin: "AbCabcABC\nabc\n",
          expected: "first=3\nlast=3\ncount=1\noverlap=1\npositions=3\nci_first=0\n",
        },
        {
          name: "综合：大小写分段、重叠与末次位置",
          stdin: "ababABABabab\nabab\n",
          expected: "first=0\nlast=8\ncount=2\noverlap=2\npositions=0,8\nci_first=0\n",
        },
      ],
    },
    quiz: [
      {
        q: "对非空字符串调用 find 并传入空串，返回值是什么？",
        options: ["0", "npos", "字符串长度", "1"],
        answer: 0,
        explanation:
          "空串可以匹配任意位置，标准规定 find 从位置 0 开始尝试，因此返回 0。rfind 传入空串则返回字符串长度。空模式必须单独定义语义，不能直接进入「命中后按模式长度推进」的循环。",
      },
      {
        q: "统计允许重叠的出现次数时，命中之后应如何推进搜索起点？",
        options: [
          "pos 加上模式长度",
          "pos 设为命中位置加 1",
          "pos 设为命中位置本身",
          "pos 直接设为字符串长度",
        ],
        answer: 1,
        explanation:
          "重叠统计要让下一次匹配可以从命中位置的下一个字节开始，因此 pos 设为 hit 加 1。若加上模式长度，就会跳过相邻的重叠出现；若保持 hit 不变，则会永远在同一位置命中。",
      },
    ],
    interview: [
      {
        q: "子串查找、正则匹配和 Boyer-Moore 搜索分别适合什么场景？",
        a: "固定子串、单次或少量查找直接用 find，语义最清楚，也没有额外依赖。需要在长文本中反复搜索同一个固定模式时，可以预编译 std::boyer_moore_searcher 或 std::boyer_moore_horspool_searcher，再用 std::search 调用，利用坏字符与好后缀规则跳过不可能的位置。模式本身是语法时才用正则，例如可选字段、字符类与分组捕获，但正则有编译成本和回溯风险，不适合放在最内层热循环。选型的核心是模式是否固定、文本有多长、失败路径是否常见，而不是哪个接口更强。",
      },
      {
        q: "在 C++ 里实现大小写不敏感检索，有哪些容易忽略的坑？",
        a: "首先要区分 ASCII 折叠与 Unicode 大小写映射。标准库的 std::tolower 依赖当前 locale，对非 ASCII 字节可能返回原值或未定义行为，因此实参必须先转成 unsigned char，并且只对 ASCII 场景使用。其次，某些 Unicode 字符的大小写转换会改变字节长度，例如德语 sharp s 转成两个 s，简单的逐字节折叠无法处理；土耳其语的 i 也有特殊规则。工程上应明确输入是否是 ASCII，若不是，应使用 ICU 等库做规范化与大小写折叠，并明确采用哪套 locale 规则。最后，折叠后得到的下标是折叠串的下标，不一定能直接映射回原串的字节位置。",
      },
    ],
  },
  {
    id: "string-tokenize",
    trackId: "core",
    chapter: "C10 / 字符串分词",
    title: "切分一行文本：getline、分隔符与空字段",
    subtitle: "分词的正确性取决于空字段、连续分隔符和两端空白怎么定义。",
    difficulty: 2,
    minutes: 20,
    tags: ["getline", "string_view", "分词", "trim", "空字段"],
    objectives: [
      "用 getline 读取整行，并用 find 循环按分隔符切分且保留空字段",
      "用 string_view 做零拷贝的 trim 与子串切片",
      "明确连续分隔符、首尾分隔符与全空白字段各自的语义",
    ],
    concepts: [
      {
        type: "p",
        text: "分词的第一步不是写循环，而是定义语法：分隔符是什么，连续两个分隔符之间算不算一个空字段，行首或行尾的分隔符要不要产生字段，字段两端的空白是否属于内容。这些规则一旦确定，实现只有十几行；规则没定清楚，同一份输入在不同实现里就会得到不同数量甚至不同顺序的结果。面试里让候选人 split 一行 CSV，真正考察的往往是这些边界是否被主动说出来。",
      },
      {
        type: "h",
        text: "先读整行，不要用流提取切字段",
      },
      {
        type: "code",
        title: "读取分隔符行与文本行",
        code: `#include <iostream>
#include <string>

int main() {
    std::string delimiter_line;
    std::string raw;
    if (!std::getline(std::cin, delimiter_line)) return 0;
    if (!std::getline(std::cin, raw)) raw.clear();

    const char delimiter = delimiter_line.empty() ? ',' : delimiter_line.front();
    std::cout << "delimiter=" << delimiter << " bytes=" << raw.size() << '\\n';
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "operator>> 不会消费行尾换行",
        text: "先用 std::cin 读取一个整数或单词，再调用 std::getline，第一次 getline 往往立刻返回空串，因为流里还留着上一次输入末尾的换行符。混用流提取与 getline 时，要么在两者之间显式调用 ignore 跳过换行，要么统一用 getline 读入再自行解析。这个坑在交互式程序和评测输入里都极其常见。",
      },
      {
        type: "h",
        text: "手写切分：保留每一个空字段",
      },
      {
        type: "code",
        title: "用 find 推进，不丢尾部空字段",
        code: `#include <iostream>
#include <string>
#include <string_view>
#include <vector>

int main() {
    const std::string raw = "a,,b,";
    const char delimiter = ',';

    std::vector<std::string_view> fields;
    std::size_t start = 0;
    while (true) {
        const std::size_t hit = raw.find(delimiter, start);
        if (hit == std::string::npos) {
            fields.emplace_back(std::string_view(raw).substr(start));
            break;
        }
        fields.emplace_back(std::string_view(raw).substr(start, hit - start));
        start = hit + 1;
    }

    std::cout << fields.size() << '\\n';  // 4
    return 0;
}`,
      },
      {
        type: "p",
        text: "循环的关键是最后一次 find 失败时仍要把 start 到末尾的部分作为字段加入。如果只在命中时 push，末尾字段会被丢掉；如果命中后直接 break，连续分隔符之间的空字段会消失。上面的写法对 a,,b, 会得到 a、空、b、空共四个字段，因为最后一个逗号之后还有一个长度为 0 的尾字段。",
      },
      {
        type: "table",
        headers: ["输入（分隔符为逗号）", "字段数", "字段内容"],
        rows: [
          ["a,b,c", "3", "a / b / c"],
          ["a,,b", "3", "a / 空 / b"],
          [",a", "2", "空 / a"],
          ["a,", "2", "a / 空"],
          ["空行", "1", "空"],
        ],
      },
      {
        type: "p",
        text: "空行是特例，但不是例外：它没有分隔符，因此按「一段连续文本加若干分隔符」的定义，应当产生一个空字段。若业务上希望空行产生零个字段，就要在切分前显式判断并提前返回。把这种选择写进注释和测试，比事后争论哪种更自然更有价值。",
      },
      {
        type: "h",
        text: "string_view 让 trim 零拷贝",
      },
      {
        type: "code",
        title: "原地收缩视图的两端",
        code: `#include <iostream>
#include <string>
#include <string_view>

std::string_view trim(std::string_view text) {
    while (!text.empty() && (text.front() == ' ' || text.front() == '\\t')) {
        text.remove_prefix(1);
    }
    while (!text.empty() && (text.back() == ' ' || text.back() == '\\t')) {
        text.remove_suffix(1);
    }
    return text;
}

int main() {
    const std::string raw = "  beta gamma  ";
    const std::string_view field = trim(raw);
    std::cout << '[' << field << "] size=" << field.size() << '\\n';
    return 0;
}`,
      },
      {
        type: "p",
        text: "trim 不需要创建新字符串，只需把视图的左边界右移、右边界左移。remove_prefix 与 remove_suffix 都只修改视图内部的位置和长度，不触碰原始字节，因此对大量字段做清洗时几乎没有分配成本。代价是视图不拥有数据：原始字符串一旦销毁、扩容或被修改，视图就会悬空，这是使用 string_view 时必须始终盯住的约束。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "CSV 引号不是靠 split 能解决的",
        text: "如果字段可能被双引号包裹，引号内允许出现分隔符，连续两个双引号表示一个字面双引号，那么这已经不是简单的分隔符切分，而是一套带状态的小语法。此时应使用专门的状态机或成熟的 CSV 解析库，而不是在 split 之后再用 find 打补丁。把问题定义清楚，往往比多写二十行 if 更重要。",
      },
      {
        type: "p",
        text: "分词结果要不要保留空字段，取决于下游：解析配置文件时通常跳过空字段；解析表格或命令行参数时，空字段可能代表「显式留空」，丢掉就会改变列的含义。实现层面可以先完整切分，再在消费端决定是否过滤，这样切分逻辑保持纯粹，过滤策略也能单独测试。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "分词是在实现一套小语法",
      },
      {
        type: "p",
        text: "分隔符切分看似是字符串操作，本质上是词法分析：输入是字节流，输出是字段序列，分隔符是终止符。既然是小语法，就应该先写清楚产生式与边界条件，再写代码。连续分隔符对应空字段，行首分隔符对应前导空字段，行尾分隔符对应尾部空字段，这些都不是实现细节，而是语法的一部分。把它们写进测试，等于给这段小语法留下了可执行的规格说明。",
      },
      {
        type: "list",
        items: [
          "先写清楚空行、连续分隔符、行首与行尾分隔符各自的期望结果，再决定字段数量。",
          "切分使用 string_view 只借用原始缓冲区，确保原始字符串在所有视图使用完毕之前保持有效。",
          "trim 只处理明确列出的空白字符，不要用 isspace 顺手吞掉换行或垂直制表符，除非规格允许。",
        ],
      },
    ],
    exercise: {
      title: "字段切分与统计",
      brief:
        "读取一个分隔符和一行文本，按分隔符切分并保留空字段，去掉每个字段两端的空格与制表符，然后输出字段总数、非空字段数、最长字段的下标以及每个字段的内容。最长字段并列时取下标更小的一个。",
      requirements: [
        "第一行是单个分隔符字符，第二行是待切分的文本，文本可以包含空格与制表符",
        "按分隔符切分时保留空字段；空文本视为一个空字段",
        "每个字段只去掉两端的空格与制表符，内部空白保持原样",
        "输出 count=<字段总数>、nonempty=<非空字段数>、longest=<最长字段下标或 none>",
        "随后按顺序为每个字段输出一行 <下标>=<内容>，空字段输出为下标后直接跟等号",
        "最长字段按 trim 之后的长度比较，并列时取下标更小的一个",
      ],
      starter: `#include <iostream>
#include <string>
#include <string_view>
#include <vector>

std::string_view trim(std::string_view text) {
    while (!text.empty() && (text.front() == ' ' || text.front() == '\\t')) {
        text.remove_prefix(1);
    }
    while (!text.empty() && (text.back() == ' ' || text.back() == '\\t')) {
        text.remove_suffix(1);
    }
    return text;
}

int main() {
    std::string delimiter_line;
    std::string raw;
    if (!std::getline(std::cin, delimiter_line)) return 0;
    if (!std::getline(std::cin, raw)) raw.clear();

    const char delimiter = delimiter_line.empty() ? ',' : delimiter_line.front();

    // 在这里按分隔符切分，保留空字段

    // 在这里 trim 每个字段并统计 count、nonempty、longest

    // 在这里输出统计与每个字段

    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <string_view>
#include <vector>

std::string_view trim(std::string_view text) {
    while (!text.empty() && (text.front() == ' ' || text.front() == '\\t')) {
        text.remove_prefix(1);
    }
    while (!text.empty() && (text.back() == ' ' || text.back() == '\\t')) {
        text.remove_suffix(1);
    }
    return text;
}

int main() {
    std::string delimiter_line;
    std::string raw;
    if (!std::getline(std::cin, delimiter_line)) return 0;
    if (!std::getline(std::cin, raw)) raw.clear();

    const char delimiter = delimiter_line.empty() ? ',' : delimiter_line.front();

    std::vector<std::string_view> fields;
    std::size_t start = 0;
    while (true) {
        const std::size_t hit = raw.find(delimiter, start);
        if (hit == std::string::npos) {
            fields.emplace_back(std::string_view(raw).substr(start));
            break;
        }
        fields.emplace_back(std::string_view(raw).substr(start, hit - start));
        start = hit + 1;
    }

    std::vector<std::string_view> trimmed;
    trimmed.reserve(fields.size());
    std::size_t nonempty = 0;
    std::size_t longest = 0;
    bool has_longest = false;

    for (std::size_t i = 0; i < fields.size(); ++i) {
        const std::string_view field = trim(fields[i]);
        trimmed.push_back(field);
        if (!field.empty()) {
            ++nonempty;
            if (!has_longest || field.size() > trimmed[longest].size()) {
                longest = i;
                has_longest = true;
            }
        }
    }

    std::cout << "count=" << trimmed.size() << '\\n';
    std::cout << "nonempty=" << nonempty << '\\n';
    std::cout << "longest=";
    if (has_longest) {
        std::cout << longest << '\\n';
    } else {
        std::cout << "none\\n";
    }

    for (std::size_t i = 0; i < trimmed.size(); ++i) {
        std::cout << i << '=' << trimmed[i] << '\\n';
    }
    return 0;
}`,
      hint: "切分循环在 find 返回 npos 时也要把 start 到末尾加入字段，否则会丢掉最后一个字段。trim 返回的是原始 raw 上的视图，不要对临时字符串取视图。最长字段并列时不要更新下标，因为条件用的是严格大于，天然保留最早出现的那个。",
      success: "你已经能把「按什么切、空字段怎么算、两端空白怎么处理」写成可执行的规则。分词从此是一个明确的小语法，而不是一串碰运气的 find。",
      tests: [
        {
          name: "基础三段",
          stdin: ",\na, b ,c\n",
          expected: "count=3\nnonempty=3\nlongest=0\n0=a\n1=b\n2=c\n",
        },
        {
          name: "连续与首尾分隔符",
          stdin: ",\n,a,,b,\n",
          expected: "count=5\nnonempty=2\nlongest=1\n0=\n1=a\n2=\n3=b\n4=\n",
        },
        {
          name: "全空白字段",
          stdin: ",\n , \t , \n",
          expected: "count=3\nnonempty=0\nlongest=none\n0=\n1=\n2=\n",
        },
        {
          name: "综合：内部空白、空字段与最长字段",
          stdin: ",\nalpha, beta gamma ,delta,,epsilon\n",
          expected:
            "count=5\nnonempty=4\nlongest=1\n0=alpha\n1=beta gamma\n2=delta\n3=\n4=epsilon\n",
        },
        {
          name: "综合：多空字段、两端空白与并列最长",
          stdin: "|\n | a |  bb  | | cc |  \n",
          expected: "count=6\nnonempty=3\nlongest=2\n0=\n1=a\n2=bb\n3=\n4=cc\n5=\n",
        },
      ],
    },
    quiz: [
      {
        q: "执行 std::cin >> n 之后直接调用 std::getline，第一次通常会读到什么？",
        options: [
          "一个空字符串，因为流里残留着上一次的换行符",
          "下一行的完整内容",
          "编译错误",
          "直接读到文件末尾",
        ],
        answer: 0,
        explanation:
          "operator>> 会跳过前导空白并在最后一个非空白字符处停下，不会消费行尾换行。紧接着的 getline 遇到这个换行就返回空串。混用时应在两者之间忽略到行尾，或者统一用 getline 读入再解析。",
      },
      {
        q: "trim 返回 std::string_view 时，调用方必须保证什么？",
        options: [
          "原始字符串在所有视图使用完毕之前一直有效",
          "视图必须比原始字符串更长",
          "原始字符串必须按值传给函数",
          "视图会自动复制一份原始数据",
        ],
        answer: 0,
        explanation:
          "string_view 只保存指针和长度，不拥有数据。若原始字符串被销毁、扩容或修改，视图就会悬空。因此视图的生命周期必须被原始缓冲区严格覆盖，也不能返回指向局部临时字符串的视图。",
      },
    ],
    interview: [
      {
        q: "如何设计一个 split 函数的接口，才能既安全又不过度分配？",
        a: "常见做法是返回 std::vector<std::string_view>，视图指向前提是输入缓冲区在消费期间保持有效，这样切分本身不做堆分配，适合解析后立即使用的场景。如果结果需要长期保存，就应返回 std::vector<std::string>，或者让调用方传入输出容器并复用容量，避免每次调用都重新分配。接口还应显式接收分隔符与「是否保留空字段」的策略，而不是把语义藏在实现里。对于分隔符可能是字符串的情况，要单独提供重载并说明空分隔符的处理。最后用文档或类型名写清楚视图的生命周期约束，这是 string_view 接口最重要的契约。",
      },
      {
        q: "解析 CSV 时，为什么简单地按逗号 split 往往会失败？",
        a: "CSV 的字段可以被双引号包裹，引号内部允许出现逗号、换行和转义的双引号。按逗号切分会把引号内的逗号也当成分隔符，把字段切碎；同时字段内的换行会让按行读取的前提失效。正确实现需要一个小状态机：区分字段内与引号内，处理连续两个引号表示一个字面引号，并处理引号闭合后的非法字符。还要考虑编码、行尾格式与首行表头。生产环境通常使用成熟库，因为 CSV 看似简单，实际方言很多，自己写的解析器很容易在边界输入上出错。",
      },
    ],
  },
  {
    id: "regex-capture",
    trackId: "core",
    chapter: "C11 / 正则与捕获",
    title: "std::regex：用捕获组拆开结构化文本",
    subtitle: "先定义整行的形状，再用捕获组取字段，最后补上语义校验。",
    difficulty: 2,
    minutes: 25,
    tags: ["regex", "regex_match", "smatch", "捕获组", "日志解析"],
    objectives: [
      "用 regex_match 锚定整行形状，并用 smatch 按下标取出捕获组",
      "用可选捕获组处理缺失字段，区分「空匹配」与「整行不匹配」",
      "在正则之外补齐日期等语义边界，避免形状合法但值非法",
    ],
    concepts: [
      {
        type: "p",
        text: "正则最容易被误用成万能校验器：写出一长串字符类，就以为输入已经安全。实际上正则擅长描述形状，不擅长表达「二月在闰年有二十九天」这类语义。把两者混在一起，模式会变得难以阅读，错误信息也只剩一句不匹配。更稳的做法是分两层：正则负责切出字段并确认基本格式，代码负责范围、日历和业务规则。",
      },
      {
        type: "h",
        text: "regex_match 与 regex_search 的分工",
      },
      {
        type: "table",
        headers: ["接口", "匹配范围", "典型用途"],
        rows: [
          ["regex_match", "整个输入必须匹配", "校验并解析一整行固定格式"],
          ["regex_search", "输入中任意位置匹配即可", "在自由文本里找片段"],
          ["regex_iterator", "遍历所有不重叠匹配", "提取全部关键词或键值对"],
          ["regex_replace", "替换所有匹配", "批量改写文本"],
        ],
      },
      {
        type: "p",
        text: "解析日志行应当用 regex_match：只有整行都符合格式，捕获组的位置才有意义。若用 regex_search，模式可能只命中行首的一小段，后面的垃圾字符被忽略，解析结果看似成功实则不完整。反过来，在长文里找所有邮箱地址时，regex_search 或 regex_iterator 才是正确工具。",
      },
      {
        type: "code",
        title: "一个最小的整行匹配",
        code: `#include <iostream>
#include <regex>
#include <string>

int main() {
    const std::regex pattern("^([0-9]{4})-([0-9]{2})-([0-9]{2})$");
    const std::string line = "2026-01-02";

    std::smatch match;
    if (std::regex_match(line, match, pattern)) {
        std::cout << match[1] << ' ' << match[2] << ' ' << match[3] << '\\n';
    } else {
        std::cout << "no match\\n";
    }
    return 0;
}`,
      },
      {
        type: "h",
        text: "捕获组从 1 开始编号",
      },
      {
        type: "p",
        text: "smatch 的下标 0 表示整个匹配，下标 1 开始才是捕获组，编号按左括号出现的顺序递增。非捕获组写作左括号后紧跟问号和冒号，它只分组不占编号，适合给可选片段加括号而不打乱后续下标。改正则时一定要重新核对编号，这类错位不会编译失败，只会安静地取错字段。",
      },
      {
        type: "code",
        title: "可选组与编号",
        code: `#include <iostream>
#include <regex>
#include <string>

int main() {
    const std::regex pattern("^user=([A-Za-z0-9_]+)(?: path=([^ ]+))?$");
    const std::string line = "user=alice";

    std::smatch match;
    if (std::regex_match(line, match, pattern)) {
        std::cout << "user=" << match[1] << '\\n';
        if (match[2].matched) {
            std::cout << "path=" << match[2] << '\\n';
        } else {
            std::cout << "path=-\\n";
        }
    }
    return 0;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "未参与的捕获组不会抛异常",
        text: "可选组没有出现在输入中时，对应的 sub_match 的 matched 成员为 false，str 返回空串。它不会抛异常，也不会让整次匹配失败。因此不能只用 str 是否为空来判断字段缺失，因为字段本身也可能合法地匹配到空串。正确做法是先看 matched，再取内容。",
      },
      {
        type: "h",
        text: "正则只保证形状，语义要另外检查",
      },
      {
        type: "code",
        title: "补上日历校验",
        code: `bool is_leap_year(int year) {
    return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
}

int days_in_month(int year, int month) {
    static const int days[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (month < 1 || month > 12) return 0;
    if (month == 2 && is_leap_year(year)) return 29;
    return days[month - 1];
}`,
      },
      {
        type: "p",
        text: "模式里的两个数字只能保证「两位数字」，不能保证月份在一到十二之间，也不能保证二月在平年不超过二十八天。2026-13-01 与 2025-02-29 都能通过形状检查，却都是非法日期。把捕获组转成整数后，用 days_in_month 这样的函数做一次语义校验，失败路径与格式错误共用同一个处理分支即可。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "原始字符串字面量能少写反斜杠",
        text: "正则里的反斜杠在普通 C++ 字符串里还要再转义一层，稍不留神就会少写。使用原始字符串字面量可以让正则保持原样，可读性明显更好。另一个细节是 std::regex 默认使用 ECMAScript 语法，字符类与量词的行为应以该语法为准，不要凭其他语言的经验猜测。",
      },
      {
        type: "p",
        text: "std::regex 的构造会编译模式，开销远大于一次匹配，因此要把 regex 对象放在循环外，只构造一次。匹配失败不是异常，regex_match 返回 false 即可，不要用异常做常规控制流。对每行日志都构造一次 regex，是常见的性能事故；对不可信输入使用带回溯的复杂模式，则可能遇到灾难性回溯。热路径上如果格式固定，手写扫描器往往更快，也更容易给出精确的错误位置。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "为什么正则引擎会成为性能陷阱",
      },
      {
        type: "p",
        text: "ECMAScript 风格的正则引擎在遇到量词嵌套与可选分支时，可能对同一段输入反复尝试不同切分方式，最坏情况呈指数级回溯。一个看似无害的模式，例如多个可选组相互重叠，就可能让短输入也消耗大量时间。防御方式包括：避免嵌套量词、尽量用锚点限制范围、把大而复杂的模式拆成几步、对输入长度设上限，以及在不可信输入上优先使用手写解析器。正则的便利性与可预测性之间需要主动权衡，而不是默认它一定够快。",
      },
      {
        type: "list",
        items: [
          "正则对象在循环外构造一次，匹配循环内只复用，不重复编译模式。",
          "所有捕获组编号在修改模式后重新核对，可选组先用 matched 判断再取值。",
          "涉及日期、金额、枚举等语义时，在正则之后补一层显式校验，并让两类失败进入同一处理分支。",
        ],
      },
    ],
    exercise: {
      title: "日志行解析器",
      brief:
        "读取 n 行日志，每行形如 2026-01-02 03:04:05 INFO user=alice code=200 path=/api。用正则匹配整行并取出日期、时间、级别、用户、状态码与可选路径；格式或日期语义非法的行输出 SKIP 加行号。最后输出匹配统计、状态码去重数与总和，以及各级别计数。",
      requirements: [
        "读取 n，随后读取 n 行；每行格式为 日期 时间 级别 user=用户名 code=三位数字，末尾可选 path=非空路径",
        "日期形如 YYYY-MM-DD，时间形如 HH:MM:SS，级别只能是 INFO、WARN、ERROR，用户名由字母、数字与下划线组成",
        "用 regex_match 匹配整行，用捕获组取字段；path 缺失时输出短横线",
        "正则通过后还要校验月份、日期、闰年、小时、分钟与秒的合法范围，非法则按格式错误处理",
        "非法行输出 SKIP <行号>，行号从 1 开始；合法行输出 日期 时间 级别 用户名 状态码 路径",
        "最后三行依次输出 total=<n> matched=<m> skipped=<s>、unique_codes=<u> code_sum=<sum>、levels=INFO:<i> WARN:<w> ERROR:<e>",
      ],
      starter: `#include <iostream>
#include <regex>
#include <set>
#include <string>

bool is_leap_year(int year) {
    return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
}

int days_in_month(int year, int month) {
    static const int days[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (month < 1 || month > 12) return 0;
    if (month == 2 && is_leap_year(year)) return 29;
    return days[month - 1];
}

int main() {
    const std::regex pattern("^([0-9]{4})-([0-9]{2})-([0-9]{2}) ([0-9]{2}):([0-9]{2}):([0-9]{2}) (INFO|WARN|ERROR) user=([A-Za-z0-9_]+) code=([0-9]{3})(?: path=([^ ]+))?$");

    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::string rest;
    std::getline(std::cin, rest);

    // 在这里逐行匹配、校验日历并输出合法记录或 SKIP

    // 在这里输出三行统计

    return 0;
}`,
      solution: `#include <iostream>
#include <regex>
#include <set>
#include <string>

bool is_leap_year(int year) {
    return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
}

int days_in_month(int year, int month) {
    static const int days[] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (month < 1 || month > 12) return 0;
    if (month == 2 && is_leap_year(year)) return 29;
    return days[month - 1];
}

int main() {
    const std::regex pattern("^([0-9]{4})-([0-9]{2})-([0-9]{2}) ([0-9]{2}):([0-9]{2}):([0-9]{2}) (INFO|WARN|ERROR) user=([A-Za-z0-9_]+) code=([0-9]{3})(?: path=([^ ]+))?$");

    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::string rest;
    std::getline(std::cin, rest);

    int matched = 0;
    int skipped = 0;
    int info = 0;
    int warn = 0;
    int error = 0;
    long long code_sum = 0;
    std::set<int> codes;

    for (int i = 1; i <= n; ++i) {
        std::string line;
        std::getline(std::cin, line);

        std::smatch match;
        bool ok = std::regex_match(line, match, pattern);

        if (ok) {
            const int year = std::stoi(match[1].str());
            const int month = std::stoi(match[2].str());
            const int day = std::stoi(match[3].str());
            const int hour = std::stoi(match[4].str());
            const int minute = std::stoi(match[5].str());
            const int second = std::stoi(match[6].str());

            if (month < 1 || month > 12 ||
                day < 1 || day > days_in_month(year, month) ||
                hour > 23 || minute > 59 || second > 59) {
                ok = false;
            }
        }

        if (!ok) {
            ++skipped;
            std::cout << "SKIP " << i << '\\n';
            continue;
        }

        ++matched;
        const int code = std::stoi(match[9].str());
        code_sum += code;
        codes.insert(code);

        const std::string level = match[7].str();
        if (level == "INFO") {
            ++info;
        } else if (level == "WARN") {
            ++warn;
        } else {
            ++error;
        }

        std::cout << match[1].str() << '-' << match[2].str() << '-' << match[3].str()
                  << ' ' << match[4].str() << ':' << match[5].str() << ':'
                  << match[6].str() << ' ' << level << ' ' << match[8].str()
                  << ' ' << code << ' '
                  << (match[10].matched ? match[10].str() : "-") << '\\n';
    }

    std::cout << "total=" << n << " matched=" << matched
              << " skipped=" << skipped << '\\n';
    std::cout << "unique_codes=" << codes.size()
              << " code_sum=" << code_sum << '\\n';
    std::cout << "levels=INFO:" << info << " WARN:" << warn
              << " ERROR:" << error << '\\n';
    return 0;
}`,
      hint: "捕获组 1 到 9 依次是年、月、日、时、分、秒、级别、用户名、状态码，路径是第 10 组。path 可选，因此要先看 match[10].matched。正则通过不代表日期合法，用 days_in_month 检查月份与当月天数，闰年交给 is_leap_year。正则对象放在循环外，只构造一次。",
      success: "你已经把「形状匹配」和「语义校验」拆成两层。正则负责切字段，代码负责守边界，失败路径也不再是一句笼统的 no match。",
      tests: [
        {
          name: "两条合法记录",
          stdin:
            "2\n2026-01-02 03:04:05 INFO user=alice code=200 path=/api/v1/items\n2026-01-02 03:05:00 WARN user=bob_2 code=404\n",
          expected:
            "2026-01-02 03:04:05 INFO alice 200 /api/v1/items\n2026-01-02 03:05:00 WARN bob_2 404 -\ntotal=2 matched=2 skipped=0\nunique_codes=2 code_sum=604\nlevels=INFO:1 WARN:1 ERROR:0\n",
        },
        {
          name: "月份与闰年边界",
          stdin:
            "3\n2026-13-01 10:00:00 INFO user=x code=200\n2024-02-29 23:59:59 ERROR user=y code=500 path=/boom\n2025-02-29 00:00:00 WARN user=z code=404\n",
          expected:
            "SKIP 1\n2024-02-29 23:59:59 ERROR y 500 /boom\nSKIP 3\ntotal=3 matched=1 skipped=2\nunique_codes=1 code_sum=500\nlevels=INFO:0 WARN:0 ERROR:1\n",
        },
        {
          name: "格式错误的四行",
          stdin:
            "4\n2026-01-01 00:00:00 info user=a code=200\n2026-01-01 00:00:00 INFO  user=a code=200\n2026-01-01 00:00:00 INFO user=a code=20\n2026-01-01 00:00:00 DEBUG user=a code=200\n",
          expected:
            "SKIP 1\nSKIP 2\nSKIP 3\nSKIP 4\ntotal=4 matched=0 skipped=4\nunique_codes=0 code_sum=0\nlevels=INFO:0 WARN:0 ERROR:0\n",
        },
        {
          name: "综合：路径、用户名与状态码统计",
          stdin:
            "3\n2026-06-30 12:00:00 INFO user=Alice_01 code=599 path=/a/b?x=1&y=2\n2026-06-30 12:00:01 ERROR user=root code=500 path=/\n2026-06-30 12:00:02 WARN user=bob code=404\n",
          expected:
            "2026-06-30 12:00:00 INFO Alice_01 599 /a/b?x=1&y=2\n2026-06-30 12:00:01 ERROR root 500 /\n2026-06-30 12:00:02 WARN bob 404 -\ntotal=3 matched=3 skipped=0\nunique_codes=3 code_sum=1503\nlevels=INFO:1 WARN:1 ERROR:1\n",
        },
        {
          name: "综合：闰年、非法日、秒越界与缺失路径",
          stdin:
            "6\n2026-02-28 23:59:59 INFO user=a1 code=200 path=/ok\n2026-02-29 00:00:00 WARN user=b2 code=404\n2024-02-29 08:30:00 ERROR user=c3 code=500 path=/x?q=1\n2024-02-30 08:30:00 ERROR user=d4 code=500\n1999-12-31 23:59:60 INFO user=e5 code=200\n2026-01-01 00:00:00 INFO user=f6 code=200\n",
          expected:
            "2026-02-28 23:59:59 INFO a1 200 /ok\nSKIP 2\n2024-02-29 08:30:00 ERROR c3 500 /x?q=1\nSKIP 4\nSKIP 5\n2026-01-01 00:00:00 INFO f6 200 -\ntotal=6 matched=3 skipped=3\nunique_codes=2 code_sum=900\nlevels=INFO:2 WARN:0 ERROR:1\n",
        },
      ],
    },
    quiz: [
      {
        q: "要校验一整行是否符合固定格式并取出字段，应优先使用哪个接口？",
        options: ["regex_match", "regex_search", "regex_replace", "regex_iterator"],
        answer: 0,
        explanation:
          "regex_match 要求整个输入都匹配，因此适合整行校验与字段解析。regex_search 只要求任意位置命中，行尾的垃圾字符会被忽略；regex_iterator 适合遍历多个匹配；regex_replace 用于替换。",
      },
      {
        q: "可选捕获组没有出现在输入中时，对应的 sub_match 处于什么状态？",
        options: [
          "matched 为 false，str 返回空串",
          "matched 为 true，str 返回空串",
          "抛出 std::regex_error",
          "整次匹配直接失败",
        ],
        answer: 0,
        explanation:
          "未参与匹配的捕获组会得到 matched 为 false，str 返回空串，整次匹配仍然成功。判断字段缺失要先看 matched，不能只看 str 是否为空，因为空串也可能是合法内容。",
      },
    ],
    interview: [
      {
        q: "std::regex 在工程使用中有哪些性能与安全风险？如何规避？",
        a: "首先是编译成本：构造 std::regex 会解析并编译模式，开销远大于单次匹配，因此必须把对象放在循环外复用。其次是回溯风险：ECMAScript 引擎在嵌套量词或重叠可选分支上可能指数级回溯，恶意构造的输入可以拖垮线程。规避手段包括简化模式、用锚点限制范围、限制输入长度、把复杂匹配拆成多步，并在不可信输入上改用状态机或手写扫描器。第三是异常：模式写错会抛 std::regex_error，应在初始化阶段捕获并快速失败，而不是在请求路径里临时构造。最后要明确语法方言，std::regex 默认是 ECMAScript，与其他语言的扩展语法并不完全兼容。",
      },
      {
        q: "什么时候应该放弃正则，改用手写解析器？",
        a: "当格式是固定且线性的，例如固定列宽、固定关键字顺序，手写扫描器通常更快，也能给出精确到字节的错误位置。当需要处理嵌套结构，例如 JSON、表达式或带引号的 CSV，正则无法表达递归与状态，应当使用状态机或专门的解析器。当输入不可信且模式复杂时，为了避免灾难性回溯，也应优先手写。判断标准不是正则能不能写出来，而是它是否可读、可测、性能可预测，以及失败时能否给出有用的诊断信息。正则适合中等复杂度、格式稳定、输入规模可控的场景。",
      },
    ],
  },
];
