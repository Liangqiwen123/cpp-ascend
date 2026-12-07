// Native Lab · 现代 C++ 错误与系统接口专题
// 错误码、expected 错误传播与 noexcept 移动三个主题，全部是纯 C++20 stdin/stdout 实验。
// 每课五组自动测试，其中后两组为综合测试，覆盖多个学习目标。

export const MODERN_LAB_PLUS2_I_LESSONS = [
  {
    id: "error-code",
    trackId: "modern",
    module: "错误与系统接口",
    order: 0,
    chapter: "M16 / 错误码",
    title: "错误码：把失败当作返回值",
    subtitle: "errno、error_code 与自定义 error_category，让失败在函数签名里可见。",
    difficulty: 2,
    minutes: 22,
    tags: [
      "error_code",
      "errno",
      "error_category",
      "system_error",
      "错误处理",
    ],
    objectives: [
      "说清 errno 的全局状态陷阱与 std::error_code 的值语义差别",
      "定义自定义 error_category，把领域错误映射成可比较、可打印的 error_code",
      "设计返回错误码的接口，让漏检失败在编译期或评审中被抓住",
    ],
    concepts: [
      {
        type: "p",
        text: "错误码把失败编码进返回值，函数签名因此同时表达「结果」与「失败原因」。最朴素的形态是返回 int：0 表示成功，非 0 表示某类失败。它没有隐藏控制流，能穿过 C ABI，也不要求调用方承担栈展开成本，所以在系统调用、驱动、嵌入式与跨语言边界上仍然是主流。代价是每一条调用路径都要显式检查，而编译器默认不会提醒你漏检。",
      },
      {
        type: "code",
        title: "errno 的典型用法",
        code: `const int fd = ::open(path, O_RDONLY);
if (fd == -1) {
    const int saved = errno;   // 必须在失败分支立即保存
    std::cerr << "open failed: " << std::strerror(saved) << '\\n';
    return saved;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "errno 是线程局部的，但不是「最后一次错误」",
        text: "成功的库函数不会把 errno 清零，所以判断失败只能看返回值，不能看 errno 是否为 0。失败之后也要立刻读走它：中间只要再调用别的库函数，拿到的可能就是无关的旧值。strerror 返回的指针可能指向静态缓冲区，多线程下并不安全；可移植的写法是用 std::system_category().message(errno) 生成 std::string。",
      },
      {
        type: "h",
        text: "error_code：一个值，两个字段",
      },
      {
        type: "p",
        text: "std::error_code 由两部分组成：一个 int 值，加上一个指向 const std::error_category 的指针。它没有全局状态，拷贝只是一个 int 加一个指针，可以存进结构体、跨线程传递、作为返回值的一部分。system_category() 表示操作系统的具体错误，generic_category() 表示 std::errc 定义的可移植错误。两者的数值可能相同，含义却不同，所以比较时永远先看 category。",
      },
      {
        type: "code",
        title: "error_code 的构造、比较与打印",
        code: `std::error_code ec = std::make_error_code(std::errc::not_enough_memory);
if (ec == std::errc::not_enough_memory) {
    // 比较的是等价关系，不是简单的数值相等
}
std::cout << ec.category().name() << ':' << ec.value()
          << ' ' << ec.message() << '\\n';`,
      },
      {
        type: "p",
        text: "error_code 描述「某个实现下的具体错误」，error_condition 描述「可移植的错误类别」。operator== 在两者之间做等价判断，由 category 的 equivalent() 决定，因此 ec == std::errc::invalid_argument 能工作，即使 ec 的数值与 errc 的枚举值并不相同。这个设计让底层可以保留精确错误，上层仍然用通用条件判断，不必认识底层的枚举。",
      },
      {
        type: "h",
        text: "自定义 error_category",
      },
      {
        type: "code",
        title: "把领域错误接进标准错误体系",
        code: `enum class ConfigErrc { empty_key = 1, malformed = 2 };

class ConfigCategory : public std::error_category {
public:
    const char* name() const noexcept override { return "config"; }
    std::string message(int value) const override {
        return value == 1 ? "key is empty" : "malformed line";
    }
};

std::error_code make_error_code(ConfigErrc code) {
    return std::error_code(static_cast<int>(code), config_category());
}

namespace std {
template <> struct is_error_code_enum<ConfigErrc> : true_type {};
}`,
      },
      {
        type: "p",
        text: "自定义 category 要继承 std::error_category，实现 name、message，必要时重写 default_error_condition。name 是日志里的稳定前缀，通常全小写、不含空格；message 只负责人类可读文本，不要拿它做逻辑判断；default_error_condition 把领域错误映射到通用类别，让上层可以写 ec == std::errc::invalid_argument。枚举值从 1 开始，0 永远留给成功。",
      },
      {
        type: "table",
        headers: [
          "维度",
          "errno",
          "error_code",
          "error_condition",
          "异常",
        ],
        rows: [
          [
            "存储位置",
            "线程局部的全局状态",
            "返回值里的值",
            "返回值里的值",
            "栈展开携带",
          ],
          [
            "跨线程传递",
            "需要立刻复制",
            "天然可以",
            "天然可以",
            "可以，但成本更高",
          ],
          [
            "比较语义",
            "整数相等",
            "category 与值都相同",
            "按类别等价",
            "类型与内容",
          ],
          [
            "能否忽略",
            "容易漏检",
            "容易漏检",
            "容易漏检",
            "不能忽略",
          ],
          [
            "典型场景",
            "C 库与系统调用",
            "系统接口边界",
            "跨平台错误判断",
            "构造失败与不变量",
          ],
        ],
      },
      {
        type: "h",
        text: "把接口设计成难以忽略失败",
      },
      {
        type: "list",
        items: [
          "成功返回默认构造的 std::error_code{}，它在条件判断里为 false，不要另外定义成功枚举值。",
          "给返回 error_code 的函数加 [[nodiscard]]，让漏检在编译期变成警告，而不是线上事故。",
          "错误枚举从 1 开始，并特化 std::is_error_code_enum，这样调用方可以直接把返回值与枚举比较。",
          "需要同时返回数据时，用明确的 Result 结构把值与 error_code 放在一起，不要让调用方猜哪个输出参数有效。",
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "把错误码当值，而不是当全局状态",
        text: "一旦错误码是返回值，它就可以被组合：重试策略、日志、指标都能拿到同一个 error_code。让 category 成为无状态的进程级单例，message 里不要拼接动态上下文；需要上下文时，在 Result 里额外放字段，而不是把上下文塞进 category。",
      },
    ],
    exercise: {
      title: "用 error_code 校验配置行",
      brief: "实现 ConfigErrc 与自定义 error_category，逐行解析 key=value。空键、缺分隔符、非数字与越界必须映射为不同的错误码，并输出每一行的结果与总数统计。",
      requirements: [
        "定义 enum class ConfigErrc，至少包含 empty_key、malformed、bad_value、out_of_range，且没有 0 值",
        "特化 std::is_error_code_enum，并提供 make_error_code，使 error_code 可以直接与枚举比较",
        "category 的 name 返回 config，message 返回对应的英文说明",
        "每行输出 line=<序号> status=ok value=<值>，失败时输出 line=<序号> status=error code=<名字> message=<说明>",
        "键与值两侧的空白要忽略，值必须是 0 到 100 之间的十进制整数；最后输出 ok=<成功数> error=<失败数>",
      ],
      starter: `#include <charconv>
#include <cstddef>
#include <iostream>
#include <string>
#include <string_view>
#include <system_error>

enum class ConfigErrc {
    empty_key = 1,
    malformed = 2,
    bad_value = 3,
    out_of_range = 4,
};

const char* code_name(ConfigErrc code) {
    switch (code) {
        case ConfigErrc::empty_key:
            return "empty_key";
        case ConfigErrc::malformed:
            return "malformed";
        case ConfigErrc::bad_value:
            return "bad_value";
        case ConfigErrc::out_of_range:
            return "out_of_range";
    }
    return "unknown";
}

class ConfigCategory : public std::error_category {
public:
    const char* name() const noexcept override { return "config"; }

    std::string message(int value) const override {
        // TODO: 按 ConfigErrc 返回对应的英文说明
        (void)value;
        return "todo";
    }
};

const std::error_category& config_category() {
    static const ConfigCategory instance;
    return instance;
}

std::error_code make_error_code(ConfigErrc code) {
    // TODO: 用 code 与 config_category() 构造 error_code
    (void)code;
    return {};
}

namespace std {
template <>
struct is_error_code_enum<ConfigErrc> : true_type {};
}  // namespace std

std::string_view trim(std::string_view text) {
    const auto first = text.find_first_not_of(" \\t\\r\\n");
    if (first == std::string_view::npos) return {};
    const auto last = text.find_last_not_of(" \\t\\r\\n");
    return text.substr(first, last - first + 1);
}

std::error_code parse_line(std::string_view line, int& value) {
    // TODO: 找到 '='，裁剪键值，校验范围 0..100，返回对应错误码
    (void)line;
    value = 0;
    return {};
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string line;
    std::getline(std::cin, line);

    int ok = 0;
    int bad = 0;
    for (int i = 1; i <= n; ++i) {
        if (!std::getline(std::cin, line)) line.clear();

        int value = 0;
        const std::error_code code = parse_line(line, value);
        if (code) {
            ++bad;
            std::cout << "line=" << i
                      << " status=error code=" << code_name(static_cast<ConfigErrc>(code.value()))
                      << " message=" << code.message() << '\\n';
        } else {
            ++ok;
            std::cout << "line=" << i << " status=ok value=" << value << '\\n';
        }
    }

    std::cout << "ok=" << ok << " error=" << bad << '\\n';
    return 0;
}`,
      solution: `#include <charconv>
#include <cstddef>
#include <iostream>
#include <string>
#include <string_view>
#include <system_error>

enum class ConfigErrc {
    empty_key = 1,
    malformed = 2,
    bad_value = 3,
    out_of_range = 4,
};

const char* code_name(ConfigErrc code) {
    switch (code) {
        case ConfigErrc::empty_key:
            return "empty_key";
        case ConfigErrc::malformed:
            return "malformed";
        case ConfigErrc::bad_value:
            return "bad_value";
        case ConfigErrc::out_of_range:
            return "out_of_range";
    }
    return "unknown";
}

class ConfigCategory : public std::error_category {
public:
    const char* name() const noexcept override { return "config"; }

    std::string message(int value) const override {
        switch (static_cast<ConfigErrc>(value)) {
            case ConfigErrc::empty_key:
                return "key is empty";
            case ConfigErrc::malformed:
                return "missing '=' separator";
            case ConfigErrc::bad_value:
                return "value is not an integer";
            case ConfigErrc::out_of_range:
                return "value out of range 0..100";
        }
        return "unknown config error";
    }
};

const std::error_category& config_category() {
    static const ConfigCategory instance;
    return instance;
}

std::error_code make_error_code(ConfigErrc code) {
    return std::error_code(static_cast<int>(code), config_category());
}

namespace std {
template <>
struct is_error_code_enum<ConfigErrc> : true_type {};
}  // namespace std

std::string_view trim(std::string_view text) {
    const auto first = text.find_first_not_of(" \\t\\r\\n");
    if (first == std::string_view::npos) return {};
    const auto last = text.find_last_not_of(" \\t\\r\\n");
    return text.substr(first, last - first + 1);
}

std::error_code parse_line(std::string_view line, int& value) {
    const auto sep = line.find('=');
    if (sep == std::string_view::npos) {
        return make_error_code(ConfigErrc::malformed);
    }

    const std::string_view key = trim(line.substr(0, sep));
    const std::string_view raw = trim(line.substr(sep + 1));
    if (key.empty()) return make_error_code(ConfigErrc::empty_key);
    if (raw.empty()) return make_error_code(ConfigErrc::bad_value);

    long long parsed = 0;
    const char* begin = raw.data();
    const char* end = begin + raw.size();
    const auto result = std::from_chars(begin, end, parsed);
    if (result.ec == std::errc::result_out_of_range) {
        return make_error_code(ConfigErrc::out_of_range);
    }
    if (result.ec != std::errc() || result.ptr != end) {
        return make_error_code(ConfigErrc::bad_value);
    }
    if (parsed < 0 || parsed > 100) {
        return make_error_code(ConfigErrc::out_of_range);
    }

    value = static_cast<int>(parsed);
    return {};
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string line;
    std::getline(std::cin, line);

    int ok = 0;
    int bad = 0;
    for (int i = 1; i <= n; ++i) {
        if (!std::getline(std::cin, line)) line.clear();

        int value = 0;
        const std::error_code code = parse_line(line, value);
        if (code) {
            ++bad;
            std::cout << "line=" << i
                      << " status=error code=" << code_name(static_cast<ConfigErrc>(code.value()))
                      << " message=" << code.message() << '\\n';
        } else {
            ++ok;
            std::cout << "line=" << i << " status=ok value=" << value << '\\n';
        }
    }

    std::cout << "ok=" << ok << " error=" << bad << '\\n';
    return 0;
}`,
      hint: "先裁剪，再判断，顺序决定错误码：没有 '=' 是 malformed，键为空是 empty_key，值为空或含非数字是 bad_value，解析成功但超出 0..100 是 out_of_range。from_chars 不会跳过空白，也不会接受 '+'，正好用来做严格解析；它返回 result_out_of_range 时同样归到 out_of_range。",
      success: "你让失败变成了可比较、可打印、可存储的值。error_code 的真正价值不是少写 try，而是把「哪个环节失败、属于哪类失败」完整地交回调用方，而且不依赖任何全局状态。",
      tests: [
        {
          name: "基础成功解析与统计",
          stdin: `3
level=3
timeout=30
score=99
`,
          expected: `line=1 status=ok value=3
line=2 status=ok value=30
line=3 status=ok value=99
ok=3 error=0
`,
        },
        {
          name: "四类错误各自的码与消息",
          stdin: `4
=5
foo
name=abc
rate=200
`,
          expected: `line=1 status=error code=empty_key message=key is empty
line=2 status=error code=malformed message=missing '=' separator
line=3 status=error code=bad_value message=value is not an integer
line=4 status=error code=out_of_range message=value out of range 0..100
ok=0 error=4
`,
        },
        {
          name: "空白裁剪与负数越界",
          stdin: `2
  host = 80
x = -1
`,
          expected: `line=1 status=ok value=80
line=2 status=error code=out_of_range message=value out of range 0..100
ok=1 error=1
`,
        },
        {
          name: "综合：边界值、空值与非法数值",
          stdin: `6
min=0
max=100
gap=101
empty=
 spaced = 42
url=http://x
`,
          expected: `line=1 status=ok value=0
line=2 status=ok value=100
line=3 status=error code=out_of_range message=value out of range 0..100
line=4 status=error code=bad_value message=value is not an integer
line=5 status=ok value=42
line=6 status=error code=bad_value message=value is not an integer
ok=3 error=3
`,
        },
        {
          name: "综合：前导零、负零与超大整数",
          stdin: `5
zero=000
neg=-0
huge=9999999999999999999999
plus=+7
tab	=	99
`,
          expected: `line=1 status=ok value=0
line=2 status=ok value=0
line=3 status=error code=out_of_range message=value out of range 0..100
line=4 status=error code=bad_value message=value is not an integer
line=5 status=ok value=99
ok=3 error=2
`,
        },
      ],
    },
    deepDive: [
      {
        type: "p",
        text: "重写 default_error_condition 后，底层可以保留精确的领域错误，上层却能用通用条件判断。比如空键在语义上就是参数非法，映射到 std::errc::invalid_argument 之后，调用方写 ec == std::errc::invalid_argument 即可，不需要包含你的头文件。注意这项映射只影响 condition 的比较，不会改变 error_code 的 value 与 message，日志里仍然能看到原始错误。",
      },
      {
        type: "code",
        title: "把领域错误映射到通用类别",
        code: `std::error_condition default_error_condition(int value) const noexcept override {
    if (value == static_cast<int>(ConfigErrc::empty_key)) {
        return std::make_error_condition(std::errc::invalid_argument);
    }
    return std::error_condition(value, *this);
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "错误码跨动态库时，category 指针必须稳定",
        text: "error_code 的相等依赖 category 对象身份。同一个 category 在可执行文件与插件里各有一份静态实例时，指针不同，比较就会失败。跨 .so 边界传递错误时，要么在边界处转换成整数加稳定字符串，要么把 category 收敛到唯一的宿主模块里；不要指望两个动态库里的同名 category 会自动合并。",
      },
    ],
    quiz: [
      {
        q: "两个 std::error_code 在什么条件下比较相等？",
        options: [
          "只要 value() 相同就相等，category 不参与比较",
          "category 是同一个对象且 value() 相同",
          "category().name() 字符串相同且 value() 相同",
          "message() 字符串相同就相等",
        ],
        answer: 1,
        explanation: "error_code 的 operator== 先比较 category 的地址，再比较 value。name 与 message 只是给人看的文本，既不保证唯一，也不参与相等判断。这正是跨动态库使用时要小心 category 身份的原因。",
      },
      {
        q: "关于 errno 的使用，哪项描述正确？",
        options: [
          "成功的库函数会把 errno 清零，所以可以随时检查它是否为 0",
          "errno 是进程级全局变量，所有线程共享同一个值",
          "errno 只在失败时被设置，成功时保持原值，因此必须在失败分支立即保存",
          "strerror 返回的指针指向线程局部缓冲区，可以长期保存",
        ],
        answer: 2,
        explanation: "errno 是线程局部的，且成功调用不会清零。判断失败只能看返回值，读取 errno 必须紧跟失败分支。strerror 的返回值可能是静态缓冲区，多线程下应改用 std::system_category().message(errno) 得到独立的 std::string。",
      },
    ],
    interview: [
      {
        q: "什么时候返回 error_code，什么时候抛异常？在禁用异常的构建里怎么设计错误处理？",
        a: "错误码适合「失败是常态、调用方必须就地处理」的场景：解析输入、系统调用封装、网络读写、跨语言与跨 ABI 边界。异常适合「失败罕见、且当前层无法处理」的场景，它能自动跳过中间层，保证构造函数失败时对象不会被创建。在 -fno-exceptions 的构建里，所有失败都必须走返回值：用 error_code 或 expected 承载，构造函数改成返回工厂函数，析构函数里不允许失败，容器扩容失败则直接终止。设计时把错误码定义成枚举加 category，接口加 [[nodiscard]]，并在边界处统一转换成日志与指标，避免错误码在层与层之间被翻译丢失。",
      },
      {
        q: "自定义 error_category 时，name、message、default_error_condition 各自承担什么责任？跨动态库要注意什么？",
        a: "name 是稳定的短标识，用于日志与诊断，不随语言变化；message 把数值翻译成人类可读文本，只用于展示，不能参与逻辑判断；default_error_condition 把领域错误映射到通用条件，让上层用 std::errc 判断而不必依赖你的枚举。category 必须是无状态单例，因为 error_code 只保存指针。跨动态库时，category 的对象身份必须在整个进程里唯一：否则同一个数值配不同指针，error_code 比较会失败。做法是把 category 收到唯一的宿主模块，或在边界处把错误降级成整数加字符串再重新构造。",
      },
    ],
  },
  {
    id: "expected-error",
    trackId: "modern",
    module: "错误与系统接口",
    order: 0,
    chapter: "M17 / expected 与错误传播",
    title: "expected：把错误放进返回类型",
    subtitle: "用 and_then 与 map 串起可能失败的步骤，让第一个错误带着原因短路返回。",
    difficulty: 3,
    minutes: 28,
    tags: [
      "expected",
      "and_then",
      "错误传播",
      "monadic",
      "C++23",
    ],
    objectives: [
      "用 variant 实现一个最小的 Expected<T,E>，正确保存值或错误",
      "用 and_then 与 map 组合解析步骤，并在首个失败处短路",
      "判断 expected、异常与 error_code 三者的适用边界",
    ],
    concepts: [
      {
        type: "p",
        text: "有些失败不是异常，而是正常的控制流：用户输入格式不对、配置项缺失、端口越界。把这些失败塞进异常，会让热路径付出栈展开成本，也让调用方难以枚举所有失败原因。expected 的思路是把「成功值」与「错误值」放进同一个返回类型，调用方必须先看判别位才能取到值，忽略失败会变得非常显眼。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "C++20 还没有 std::expected",
        text: "std::expected 是 C++23 才进入标准库的设施。本课在 C++20 下手写一个最小版本，接口刻意贴近标准：has_value、operator bool、value、error，以及 and_then 与 map。理解了它的实现，迁移到 std::expected 或 tl::expected 只是换名字。",
      },
      {
        type: "h",
        text: "存储：variant 是最小实现",
      },
      {
        type: "code",
        title: "Expected 的骨架",
        code: `template <typename T, typename E>
class Expected {
public:
    Expected(T value) : data_(std::in_place_index<0>, std::move(value)) {}

    static Expected from_error(E error) {
        return Expected(ErrorTag{}, std::move(error));
    }

    bool has_value() const { return data_.index() == 0; }
    explicit operator bool() const { return has_value(); }
    const T& value() const { return std::get<0>(data_); }
    const E& error() const { return std::get<1>(data_); }

private:
    struct ErrorTag {};
    Expected(ErrorTag, E error) : data_(std::in_place_index<1>, std::move(error)) {}

    std::variant<T, E> data_;
};`,
      },
      {
        type: "p",
        text: "用 std::variant 保存两种状态，索引 0 表示成功、索引 1 表示失败。对象大小是 max(sizeof(T), sizeof(E)) 加上判别位与对齐开销，没有任何堆分配。私有标签构造函数把「构造错误」与「构造值」区分开，否则 T 与 E 类型相同或可互相转换时会产生歧义。from_error 是静态工厂，让调用点读起来像在声明失败。",
      },
      {
        type: "h",
        text: "and_then 与 map",
      },
      {
        type: "code",
        title: "and_then：成功才继续，失败原样传递",
        code: `template <typename F>
auto and_then(F&& next) && {
    using Next = std::invoke_result_t<F, T&&>;
    if (has_value()) {
        return std::forward<F>(next)(std::move(std::get<0>(data_)));
    }
    return Next::from_error(error());
}`,
      },
      {
        type: "p",
        text: "and_then 的参数是一个返回另一个 Expected 的函数，适合串联可能失败的步骤。失败分支不调用回调，直接把当前错误交给下一个 Expected 类型，因此第一个错误会一路短路到终点，后面的解析、校验、副作用全部不执行。这也是链式风格最重要的语义：错误优先级由步骤顺序决定，而不是由最后一步决定。",
      },
      {
        type: "code",
        title: "map：只变换成功值",
        code: `template <typename F>
auto map(F&& next) && {
    using U = std::invoke_result_t<F, T&&>;
    if (has_value()) {
        return Expected<U, E>(std::forward<F>(next)(std::move(std::get<0>(data_))));
    }
    return Expected<U, E>::from_error(error());
}`,
      },
      {
        type: "p",
        text: "map 与 and_then 的分工很清楚：map 的回调返回普通值，用于把成功结果变形；and_then 的回调返回 Expected，用于接入下一个可能失败的步骤。两者都只在有值时调用回调，也都会把错误原样传递。把两者混用不会立刻报错，但会让链式调用的类型越来越难读，通常的规则是：可能失败用 and_then，纯变换用 map。",
      },
      {
        type: "table",
        headers: [
          "维度",
          "异常",
          "error_code",
          "expected",
        ],
        rows: [
          [
            "失败是否可忽略",
            "不能忽略",
            "容易漏检",
            "容易漏检，但可取回值",
          ],
          [
            "携带上下文",
            "任意类型",
            "int 加 category",
            "任意错误类型",
          ],
          [
            "运行期成本",
            "栈展开较贵",
            "几乎为零",
            "一次判别加分支",
          ],
          [
            "适用边界",
            "构造失败与不变量",
            "系统调用与 C ABI",
            "解析、校验、业务失败",
          ],
          [
            "组合方式",
            "try / catch",
            "手写 if 判断",
            "and_then / map 链",
          ],
        ],
      },
      {
        type: "list",
        items: [
          "给 Expected 加 [[nodiscard]]，或在调用点立即处理，不要让它悄悄变成临时对象。",
          "错误类型优先用小枚举，需要跨模块时再换成 error_code；错误类型一旦发布就不要改枚举值。",
          "需要默认值时用 value_or，但要想清楚默认值是否掩盖了真正的失败。",
          "无返回值的失败用 Expected<void, E> 特化，不要返回 Expected<int, E> 再约定 0 表示成功。",
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "与 std::expected 的差异",
        text: "标准版的 value() 在失败时抛出 bad_expected_access<E>，本课的 variant 版本会抛出 std::bad_variant_access；标准版从 C++23 起提供 and_then、map、or_else、transform_error，语义与本课一致。迁移时注意标准版要求 E 不是 void、T 不是引用，并且 value() 依赖异常；禁用异常的构建里要改用 error() 判断。",
      },
    ],
    exercise: {
      title: "用 Expected 组合端点解析",
      brief: "每行输入一个 host:port。先校验主机，再解析端口并检查范围，最后组合成 Endpoint；任何一步失败都必须短路，并输出该步的错误原因。",
      requirements: [
        "实现 Expected<T,E>，至少提供 has_value、operator bool、value、error，以及 and_then 与 map",
        "错误枚举包含 missing_colon、empty_host、bad_host、bad_port、port_out_of_range",
        "主机不能为空、不能含空白；端口只接受十进制数字，范围 1 到 65535，允许前导零",
        "每行输出 line=<序号> endpoint=<host>:<port>，失败时输出 line=<序号> error=<名字> message=<说明>",
        "最后输出 valid=<成功数> invalid=<失败数>；主机错误优先于端口错误",
      ],
      starter: `#include <charconv>
#include <cstddef>
#include <iostream>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>
#include <variant>

enum class ConfigError {
    missing_colon,
    empty_host,
    bad_host,
    bad_port,
    port_out_of_range,
};

const char* error_name(ConfigError error) {
    switch (error) {
        case ConfigError::missing_colon:
            return "missing_colon";
        case ConfigError::empty_host:
            return "empty_host";
        case ConfigError::bad_host:
            return "bad_host";
        case ConfigError::bad_port:
            return "bad_port";
        case ConfigError::port_out_of_range:
            return "port_out_of_range";
    }
    return "unknown";
}

const char* message(ConfigError error) {
    switch (error) {
        case ConfigError::missing_colon:
            return "missing ':' separator";
        case ConfigError::empty_host:
            return "host is empty";
        case ConfigError::bad_host:
            return "host contains whitespace";
        case ConfigError::bad_port:
            return "port is not a number";
        case ConfigError::port_out_of_range:
            return "port out of range 1..65535";
    }
    return "unknown error";
}

template <typename T, typename E>
class Expected {
public:
    Expected(T value) : data_(std::in_place_index<0>, std::move(value)) {}

    static Expected from_error(E error) {
        return Expected(ErrorTag{}, std::move(error));
    }

    bool has_value() const { return data_.index() == 0; }
    explicit operator bool() const { return has_value(); }
    const T& value() const { return std::get<0>(data_); }
    const E& error() const { return std::get<1>(data_); }

    template <typename F>
    auto and_then(F&& next) && {
        using Next = std::invoke_result_t<F, T&&>;
        // TODO: 有值时调用 next，失败时把当前错误传给 Next
        (void)next;
        return Next::from_error(error());
    }

    template <typename F>
    auto map(F&& next) && {
        using U = std::invoke_result_t<F, T&&>;
        // TODO: 有值时用 next 的结果构造 Expected<U, E>
        (void)next;
        return Expected<U, E>::from_error(error());
    }

private:
    struct ErrorTag {};
    Expected(ErrorTag, E error) : data_(std::in_place_index<1>, std::move(error)) {}

    std::variant<T, E> data_;
};

template <typename T, typename E>
Expected<T, E> fail(E error) {
    return Expected<T, E>::from_error(std::move(error));
}

struct Endpoint {
    std::string host;
    int port = 0;
};

bool has_whitespace(std::string_view text) {
    return text.find_first_of(" \\t\\r\\n") != std::string_view::npos;
}

Expected<std::string, ConfigError> parse_host(std::string_view text) {
    // TODO: 空主机返回 empty_host，含空白返回 bad_host
    (void)text;
    return fail<std::string>(ConfigError::empty_host);
}

Expected<int, ConfigError> parse_port(std::string_view text) {
    // TODO: 严格解析十进制端口并检查 1..65535
    (void)text;
    return fail<int>(ConfigError::bad_port);
}

Expected<Endpoint, ConfigError> parse_endpoint(std::string_view line) {
    // TODO: 找到第一个 ':'，把主机与端口两步用 and_then 和 map 组合起来
    (void)line;
    return fail<Endpoint>(ConfigError::missing_colon);
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string line;
    std::getline(std::cin, line);

    int valid = 0;
    int invalid = 0;
    for (int i = 1; i <= n; ++i) {
        if (!std::getline(std::cin, line)) line.clear();

        const auto endpoint = parse_endpoint(line);
        if (endpoint) {
            ++valid;
            std::cout << "line=" << i << " endpoint=" << endpoint.value().host
                      << ':' << endpoint.value().port << '\\n';
        } else {
            ++invalid;
            std::cout << "line=" << i << " error=" << error_name(endpoint.error())
                      << " message=" << message(endpoint.error()) << '\\n';
        }
    }

    std::cout << "valid=" << valid << " invalid=" << invalid << '\\n';
    return 0;
}`,
      solution: `#include <charconv>
#include <cstddef>
#include <iostream>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>
#include <variant>

enum class ConfigError {
    missing_colon,
    empty_host,
    bad_host,
    bad_port,
    port_out_of_range,
};

const char* error_name(ConfigError error) {
    switch (error) {
        case ConfigError::missing_colon:
            return "missing_colon";
        case ConfigError::empty_host:
            return "empty_host";
        case ConfigError::bad_host:
            return "bad_host";
        case ConfigError::bad_port:
            return "bad_port";
        case ConfigError::port_out_of_range:
            return "port_out_of_range";
    }
    return "unknown";
}

const char* message(ConfigError error) {
    switch (error) {
        case ConfigError::missing_colon:
            return "missing ':' separator";
        case ConfigError::empty_host:
            return "host is empty";
        case ConfigError::bad_host:
            return "host contains whitespace";
        case ConfigError::bad_port:
            return "port is not a number";
        case ConfigError::port_out_of_range:
            return "port out of range 1..65535";
    }
    return "unknown error";
}

template <typename T, typename E>
class Expected {
public:
    Expected(T value) : data_(std::in_place_index<0>, std::move(value)) {}

    static Expected from_error(E error) {
        Expected result(ErrorTag{}, std::move(error));
        return result;
    }

    bool has_value() const { return data_.index() == 0; }
    explicit operator bool() const { return has_value(); }

    const T& value() const { return std::get<0>(data_); }
    const E& error() const { return std::get<1>(data_); }

    template <typename F>
    auto and_then(F&& next) && {
        using Next = std::invoke_result_t<F, T&&>;
        if (has_value()) {
            return std::forward<F>(next)(std::move(std::get<0>(data_)));
        }
        return Next::from_error(error());
    }

    template <typename F>
    auto map(F&& next) && {
        using U = std::invoke_result_t<F, T&&>;
        if (has_value()) {
            return Expected<U, E>(std::forward<F>(next)(std::move(std::get<0>(data_))));
        }
        return Expected<U, E>::from_error(error());
    }

private:
    struct ErrorTag {};

    Expected(ErrorTag, E error) : data_(std::in_place_index<1>, std::move(error)) {}

    std::variant<T, E> data_;
};

template <typename T, typename E>
Expected<T, E> fail(E error) {
    return Expected<T, E>::from_error(std::move(error));
}

struct Endpoint {
    std::string host;
    int port = 0;
};

bool has_whitespace(std::string_view text) {
    return text.find_first_of(" \\t\\r\\n") != std::string_view::npos;
}

Expected<std::string, ConfigError> parse_host(std::string_view text) {
    if (text.empty()) return fail<std::string>(ConfigError::empty_host);
    if (has_whitespace(text)) return fail<std::string>(ConfigError::bad_host);
    return std::string(text);
}

Expected<int, ConfigError> parse_port(std::string_view text) {
    if (text.empty()) return fail<int>(ConfigError::bad_port);

    long long parsed = 0;
    const char* begin = text.data();
    const char* end = begin + text.size();
    const auto result = std::from_chars(begin, end, parsed);
    if (result.ec != std::errc() || result.ptr != end) {
        return fail<int>(ConfigError::bad_port);
    }
    if (parsed < 1 || parsed > 65535) {
        return fail<int>(ConfigError::port_out_of_range);
    }
    return static_cast<int>(parsed);
}

Expected<Endpoint, ConfigError> parse_endpoint(std::string_view line) {
    const auto sep = line.find(':');
    if (sep == std::string_view::npos) {
        return fail<Endpoint>(ConfigError::missing_colon);
    }

    const std::string_view host_text = line.substr(0, sep);
    const std::string_view port_text = line.substr(sep + 1);

    return parse_host(host_text).and_then([port_text](std::string host) {
        return parse_port(port_text).map([host = std::move(host)](int port) {
            return Endpoint{host, port};
        });
    });
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string line;
    std::getline(std::cin, line);

    int valid = 0;
    int invalid = 0;
    for (int i = 1; i <= n; ++i) {
        if (!std::getline(std::cin, line)) line.clear();

        const auto endpoint = parse_endpoint(line);
        if (endpoint) {
            ++valid;
            std::cout << "line=" << i << " endpoint=" << endpoint.value().host
                      << ':' << endpoint.value().port << '\\n';
        } else {
            ++invalid;
            std::cout << "line=" << i << " error=" << error_name(endpoint.error())
                      << " message=" << message(endpoint.error()) << '\\n';
        }
    }

    std::cout << "valid=" << valid << " invalid=" << invalid << '\\n';
    return 0;
}`,
      hint: "and_then 的返回类型由回调决定，所以失败分支要写成 Next::from_error(error())。parse_endpoint 里先切出 host 与 port 两段 string_view，再把 parse_host 的结果用 and_then 接到一个返回 Expected<Endpoint, E> 的 lambda；lambda 内部用 parse_port 的 map 把 int 变成 Endpoint。捕获 host 时用 host = std::move(host)，否则会多一次拷贝。",
      success: "你没有用一个布尔值加输出参数糊过去，而是让类型系统记住「可能失败」。链式组合把错误优先级、短路位置和成功路径都写在了代码结构里，读起来就是解析流程本身。",
      tests: [
        {
          name: "三个合法端点",
          stdin: `3
localhost:8080
127.0.0.1:443
example.com:80
`,
          expected: `line=1 endpoint=localhost:8080
line=2 endpoint=127.0.0.1:443
line=3 endpoint=example.com:80
valid=3 invalid=0
`,
        },
        {
          name: "四类解析错误",
          stdin: `4
localhost
:8080
bad host:80
host:abc
`,
          expected: `line=1 error=missing_colon message=missing ':' separator
line=2 error=empty_host message=host is empty
line=3 error=bad_host message=host contains whitespace
line=4 error=bad_port message=port is not a number
valid=0 invalid=4
`,
        },
        {
          name: "端口范围边界",
          stdin: `4
host:0
host:1
host:65535
host:65536
`,
          expected: `line=1 error=port_out_of_range message=port out of range 1..65535
line=2 endpoint=host:1
line=3 endpoint=host:65535
line=4 error=port_out_of_range message=port out of range 1..65535
valid=2 invalid=2
`,
        },
        {
          name: "综合：错误优先级与多冒号",
          stdin: `5
:abc
bad host:70000
a:b:80
a:80
:
`,
          expected: `line=1 error=empty_host message=host is empty
line=2 error=bad_host message=host contains whitespace
line=3 error=bad_port message=port is not a number
line=4 endpoint=a:80
line=5 error=empty_host message=host is empty
valid=1 invalid=4
`,
        },
        {
          name: "综合：前导零与端口边界",
          stdin: `6
h:00080
h:65535
h:65536
h:00000
:80
h:80:1
`,
          expected: `line=1 endpoint=h:80
line=2 endpoint=h:65535
line=3 error=port_out_of_range message=port out of range 1..65535
line=4 error=port_out_of_range message=port out of range 1..65535
line=5 error=empty_host message=host is empty
line=6 error=bad_port message=port is not a number
valid=2 invalid=4
`,
        },
      ],
    },
    deepDive: [
      {
        type: "p",
        text: "取值必须先判别。std::expected 的 value() 在失败时抛 bad_expected_access<E>，本课的 variant 版本则抛 std::bad_variant_access。两者都把「误用」变成可见的失败，而不是悄悄返回默认值。如果调用点已经确定有值，用 value()；不确定就用 value_or 或先判断；在禁用异常的构建里，任何可能抛出的取值都要换成显式判断 error()。",
      },
      {
        type: "p",
        text: "variant 让实现变得简短，代价是判别索引与对齐开销，而且它必须为最坏情况预留空间。生产级实现通常用匿名 union 加 placement new，手写析构、拷贝与移动，把 Expected<int, SmallEnum> 压到 8 字节左右，并让可平凡复制的情况保持平凡复制。手写时要格外小心：析构只能销毁活跃成员，拷贝赋值要先销毁旧值再构造新值，异常安全靠先构造临时再交换。这些正是标准库替你做的事，也是自己实现 expected 的主要成本。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "错误类型要稳定，链式接口要克制",
        text: "expected 的错误类型会出现在函数签名里，一旦发布就应保持稳定：枚举值只增不改，跨模块时改用 error_code。and_then 的链越长，类型推导与报错越难读，超过四五步就该拆成具名函数。不要把 expected 当成异常替代品到处传播：它适合边界清晰、调用方确实要处理失败的场景。",
      },
    ],
    quiz: [
      {
        q: "and_then 与 map 的关键区别是什么？",
        options: [
          "and_then 只能在右值上调用，map 只能在左值上调用",
          "map 的回调返回普通值，and_then 的回调返回另一个 Expected",
          "map 会吞掉错误，and_then 会保留错误",
          "and_then 在失败时也会调用回调，map 不会",
        ],
        answer: 1,
        explanation: "两者的短路规则一致：失败都不调用回调。区别在回调的返回类型——map 用普通值构造新的 Expected，and_then 直接把回调返回的 Expected 接过来，因此可以继续串联可能失败的步骤。",
      },
      {
        q: "链式调用 parse_host(...).and_then(parse_port_step) 中，如果主机解析就失败了，会发生什么？",
        options: [
          "端口解析仍会执行，最后返回端口错误",
          "主机错误被转换成默认值，链继续执行",
          "端口步骤不执行，主机错误原样传给最终的 Expected",
          "程序抛出 bad_expected_access",
        ],
        answer: 2,
        explanation: "and_then 在失败分支直接返回 Next::from_error(error())，不会调用回调。因此第一个失败决定最终错误，后续步骤（包括副作用）全部跳过。这正是「错误优先级由顺序决定」的含义。",
      },
    ],
    interview: [
      {
        q: "什么情况下用 expected 而不是异常？跨模块 API 应该如何设计错误类型？",
        a: "当失败是调用方必须就地处理的正常分支时用 expected：解析用户输入、校验配置、查表未命中、网络请求返回业务错误。异常的强项是跨层跳过与构造函数失败，如果每一层都要 catch 再翻译，说明这个失败本来就该是返回值。跨模块 API 我倾向用 expected<T, error_code>：error_code 的数值与 category 可以稳定地跨动态库传递，T 用不透明句柄或 POD，避免把内部枚举暴露出去。如果模块之间共享枚举，就把枚举值当作 ABI 固定下来，只增不改，并在边界处把内部错误映射成公开错误。",
      },
      {
        q: "实现 Expected 时，拷贝、移动与异常安全分别要注意什么？variant 方案有哪些代价？",
        a: "拷贝要先判断来源是否持有值：有值时复制 T，否则复制 E，不能两个都复制。移动同理，并且移动后来源仍要处于可析构状态。赋值要处理「旧值是 T、新值是 E」这类状态切换，variant 会自动销毁旧成员并构造新成员，手写 union 则必须先 destroy 再 construct。异常安全上，构造新值可能抛出，赋值最好用 copy-and-swap 或先构造临时再替换。variant 的代价是对象大小至少是 max(sizeof(T), sizeof(E)) 加判别位，可能失去平凡复制，也可能因为对齐产生空洞；它的好处是正确性由标准库保证，代码短、易审查。",
      },
    ],
  },
  {
    id: "nothrow-move",
    trackId: "modern",
    module: "错误与系统接口",
    order: 0,
    chapter: "M18 / noexcept 移动",
    title: "noexcept 移动：容器为什么敢搬你的对象",
    subtitle: "move_if_noexcept 在强异常安全与性能之间做选择，答案写在移动构造的异常规格上。",
    difficulty: 3,
    minutes: 26,
    tags: [
      "noexcept",
      "move_if_noexcept",
      "异常安全",
      "vector",
      "异常规格",
    ],
    objectives: [
      "解释 vector 扩容为什么在移动可能抛异常时退回拷贝",
      "用 noexcept 与条件 noexcept 正确标注移动构造和移动赋值",
      "实现按 move_if_noexcept 决策的扩容逻辑，并验证拷贝与移动次数",
    ],
    concepts: [
      {
        type: "p",
        text: "vector 扩容时要把旧缓冲区的元素搬到新缓冲区。只要元素可拷贝或移动不抛，它就承诺强异常安全：如果扩容失败，原 vector 必须保持原样。问题在于搬移不是原子的：搬到第 k 个元素时抛出异常，前 k-1 个元素已经被搬走，新缓冲区又要销毁，旧元素的内容已经不在原处，无法回滚。于是标准库在「搬」之前先问一句：这个类型的移动构造会不会抛？",
      },
      {
        type: "code",
        title: "扩容时的搬运循环",
        code: `template <typename T>
void transfer(T* old_buffer, std::size_t count, T* fresh) {
    std::size_t built = 0;
    try {
        for (; built < count; ++built) {
            std::construct_at(fresh + built, std::move_if_noexcept(old_buffer[built]));
        }
    } catch (...) {
        std::destroy_n(fresh, built);
        throw;   // 旧缓冲区最多被移动了一部分，强保证已经破产
    }
}`,
      },
      {
        type: "p",
        text: "如果直接对每个元素 std::move，移动构造一旦抛出，旧缓冲区里被移动过的元素只剩有效但未指定的状态，调用方看到的 vector 已经被破坏。拷贝则没有这个问题：拷贝失败时源对象不变，只要销毁新缓冲区就能回到扩容前的状态。所以只有在移动一定不抛时，搬移才既快又安全。",
      },
      {
        type: "h",
        text: "move_if_noexcept 的决策",
      },
      {
        type: "table",
        headers: [
          "移动构造",
          "可拷贝",
          "move_if_noexcept 返回",
          "结果",
        ],
        rows: [
          [
            "noexcept(true)",
            "是",
            "T&&",
            "移动，强保证成立",
          ],
          [
            "noexcept(false)",
            "是",
            "const T&",
            "拷贝，牺牲性能换安全",
          ],
          [
            "noexcept(false)",
            "否",
            "T&&",
            "只能移动，抛出就失败",
          ],
          [
            "noexcept(true)",
            "否",
            "T&&",
            "移动，强保证成立",
          ],
        ],
      },
      {
        type: "code",
        title: "标准库的签名（简化）",
        code: `template <typename T>
std::conditional_t<!std::is_nothrow_move_constructible_v<T> &&
                       std::is_copy_constructible_v<T>,
                   const T&, T&&>
move_if_noexcept(T& value) noexcept;`,
      },
      {
        type: "p",
        text: "决策只看两个编译期属性：is_nothrow_move_constructible_v 与 is_copy_constructible_v。移动是 noexcept 就移动；移动可能抛但类型可拷贝，就退化成拷贝；移动可能抛且不可拷贝，那没有选择，只能移动，异常会传播出去。这也是为什么给移动构造加 noexcept 不是风格问题，而是直接决定容器在扩容时走哪条路径。",
      },
      {
        type: "h",
        text: "把 noexcept 写对",
      },
      {
        type: "code",
        title: "条件 noexcept：跟着成员走",
        code: `class Record {
public:
    Record(Record&& other) noexcept(
        std::is_nothrow_move_constructible_v<std::string> &&
        std::is_nothrow_move_constructible_v<std::vector<int>>)
        : name_(std::move(other.name_)), values_(std::move(other.values_)) {}

private:
    std::string name_;
    std::vector<int> values_;
};`,
      },
      {
        type: "p",
        text: "noexcept 从 C++17 起是函数类型的一部分，参与重载解析，也能被 noexcept 运算符查询。写移动操作时，最稳妥的方式是把异常规格写成成员属性的合取：成员都 noexcept，外层才是 noexcept。如果类里有自定义的资源获取，比如移动时仍要分配内存，那就不要标 noexcept，让容器老老实实退回拷贝。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "标了 noexcept 却抛异常，会直接 std::terminate",
        text: "异常规格是契约，不是优化提示。函数体内一旦有异常逃出 noexcept 函数，运行期不会给你 catch 的机会，程序立刻终止。移动构造里不要做可能失败的分配、不要调用可能抛的第三方代码；如果做不到，就不要标记 noexcept，让 move_if_noexcept 帮你选拷贝。",
      },
      {
        type: "list",
        items: [
          "移动构造与移动赋值：确定不抛才标 noexcept，不确定就用条件 noexcept 跟随成员。",
          "自定义 swap 也标 noexcept，它是许多泛型算法与容器实现的基本假设。",
          "在 CI 里用 static_assert(std::is_nothrow_move_constructible_v<T>) 锁住契约，避免后续改动悄悄退化。",
          "不要把 noexcept 加到会分配内存或调用回调的移动操作上，那是给自己埋 terminate。",
          "移动后的对象必须保持可析构、可赋值；标准只保证有效但未指定，不要依赖具体内容。",
        ],
      },
      {
        type: "p",
        text: "还有一个常见误判：vector 自身的移动构造是 noexcept 的，它只偷三个指针，不搬元素。所以 vector<vector<T>> 扩容时移动内层 vector 永远安全，不会因为 T 的移动可能抛而退化。真正会退化的是直接存放 T 的容器，判断时要看清楚被搬的到底是哪一层对象。",
      },
    ],
    exercise: {
      title: "实现按 move_if_noexcept 扩容的缓冲区",
      brief: "手写一个用 std::allocator 管理内存的 Buffer，容量按 1、2、4 倍增。扩容时必须用 std::move_if_noexcept 搬运元素，并统计三种元素类型的拷贝与移动次数。",
      requirements: [
        "Buffer 用 std::allocator 管理未初始化内存，size 等于 capacity 时扩容，容量从 1 开始翻倍",
        "扩容搬运必须写成 std::move_if_noexcept，不能直接 std::move，也不能一律拷贝",
        "元素类型有三种：移动 noexcept 且可拷贝、移动可能抛且可拷贝、移动可能抛且不可拷贝",
        "依次用三种类型各跑一遍，输出 safe、risky、move_only 三行，包含 size、capacity、moves、copies、first",
        "first 是第一个元素的文本，空输入输出 first=-；次数统计必须每次运行前清零",
      ],
      starter: `#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

struct Counters {
    static inline int moves = 0;
    static inline int copies = 0;

    static void reset() {
        moves = 0;
        copies = 0;
    }
};

template <bool NoexceptMove>
class CopyableItem {
public:
    explicit CopyableItem(std::string text) : text_(std::move(text)) {}

    CopyableItem(const CopyableItem& other) : text_(other.text_) { ++Counters::copies; }

    CopyableItem(CopyableItem&& other) noexcept(NoexceptMove)
        : text_(std::move(other.text_)) {
        ++Counters::moves;
    }

    CopyableItem& operator=(const CopyableItem&) = default;
    CopyableItem& operator=(CopyableItem&&) = default;

    const std::string& text() const { return text_; }

private:
    std::string text_;
};

class MoveOnlyItem {
public:
    explicit MoveOnlyItem(std::string text) : text_(std::move(text)) {}

    MoveOnlyItem(const MoveOnlyItem&) = delete;
    MoveOnlyItem& operator=(const MoveOnlyItem&) = delete;

    MoveOnlyItem(MoveOnlyItem&& other) noexcept(false) : text_(std::move(other.text_)) {
        ++Counters::moves;
    }

    const std::string& text() const { return text_; }

private:
    std::string text_;
};

template <typename T>
class Buffer {
public:
    Buffer() = default;
    Buffer(const Buffer&) = delete;
    Buffer& operator=(const Buffer&) = delete;

    ~Buffer() {
        if (size_ > 0) std::destroy_n(data_, size_);
        if (data_ != nullptr) alloc_.deallocate(data_, capacity_);
    }

    void push(const std::string& text) {
        if (size_ == capacity_) grow();
        std::construct_at(data_ + size_, text);
        ++size_;
    }

    std::size_t size() const { return size_; }
    std::size_t capacity() const { return capacity_; }
    bool empty() const { return size_ == 0; }
    const T& front() const { return data_[0]; }

private:
    void grow() {
        const std::size_t next = capacity_ == 0 ? 1 : capacity_ * 2;
        T* fresh = alloc_.allocate(next);

        // TODO: 改成 std::move_if_noexcept，并处理构造中途抛出
        for (std::size_t i = 0; i < size_; ++i) {
            std::construct_at(fresh + i, std::move(data_[i]));
        }

        if (size_ > 0) std::destroy_n(data_, size_);
        if (data_ != nullptr) alloc_.deallocate(data_, capacity_);
        data_ = fresh;
        capacity_ = next;
    }

    std::allocator<T> alloc_{};
    T* data_ = nullptr;
    std::size_t size_ = 0;
    std::size_t capacity_ = 0;
};

template <typename T>
void run(const std::vector<std::string>& values, const char* label) {
    Counters::reset();
    Buffer<T> buffer;
    for (const std::string& text : values) buffer.push(text);

    std::cout << label << " size=" << buffer.size() << " capacity=" << buffer.capacity()
              << " moves=" << Counters::moves << " copies=" << Counters::copies
              << " first=" << (buffer.empty() ? std::string("-") : buffer.front().text())
              << '\\n';
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::string> values;
    values.reserve(static_cast<std::size_t>(n < 0 ? 0 : n));
    for (int i = 0; i < n; ++i) {
        std::string text;
        std::cin >> text;
        values.push_back(std::move(text));
    }

    run<CopyableItem<true>>(values, "safe");
    run<CopyableItem<false>>(values, "risky");
    run<MoveOnlyItem>(values, "move_only");
    return 0;
}`,
      solution: `#include <cstddef>
#include <iostream>
#include <memory>
#include <string>
#include <utility>
#include <vector>

struct Counters {
    static inline int moves = 0;
    static inline int copies = 0;

    static void reset() {
        moves = 0;
        copies = 0;
    }
};

template <bool NoexceptMove>
class CopyableItem {
public:
    explicit CopyableItem(std::string text) : text_(std::move(text)) {}

    CopyableItem(const CopyableItem& other) : text_(other.text_) { ++Counters::copies; }

    CopyableItem(CopyableItem&& other) noexcept(NoexceptMove)
        : text_(std::move(other.text_)) {
        ++Counters::moves;
    }

    CopyableItem& operator=(const CopyableItem&) = default;
    CopyableItem& operator=(CopyableItem&&) = default;

    const std::string& text() const { return text_; }

private:
    std::string text_;
};

class MoveOnlyItem {
public:
    explicit MoveOnlyItem(std::string text) : text_(std::move(text)) {}

    MoveOnlyItem(const MoveOnlyItem&) = delete;
    MoveOnlyItem& operator=(const MoveOnlyItem&) = delete;

    MoveOnlyItem(MoveOnlyItem&& other) noexcept(false) : text_(std::move(other.text_)) {
        ++Counters::moves;
    }

    const std::string& text() const { return text_; }

private:
    std::string text_;
};

template <typename T>
class Buffer {
public:
    Buffer() = default;
    Buffer(const Buffer&) = delete;
    Buffer& operator=(const Buffer&) = delete;

    ~Buffer() {
        if (size_ > 0) std::destroy_n(data_, size_);
        if (data_ != nullptr) alloc_.deallocate(data_, capacity_);
    }

    void push(const std::string& text) {
        if (size_ == capacity_) grow();
        std::construct_at(data_ + size_, text);
        ++size_;
    }

    std::size_t size() const { return size_; }
    std::size_t capacity() const { return capacity_; }
    bool empty() const { return size_ == 0; }
    const T& front() const { return data_[0]; }

private:
    void grow() {
        const std::size_t next = capacity_ == 0 ? 1 : capacity_ * 2;
        T* fresh = alloc_.allocate(next);

        std::size_t built = 0;
        try {
            for (; built < size_; ++built) {
                std::construct_at(fresh + built, std::move_if_noexcept(data_[built]));
            }
        } catch (...) {
            std::destroy_n(fresh, built);
            alloc_.deallocate(fresh, next);
            throw;
        }

        if (size_ > 0) std::destroy_n(data_, size_);
        if (data_ != nullptr) alloc_.deallocate(data_, capacity_);
        data_ = fresh;
        capacity_ = next;
    }

    std::allocator<T> alloc_{};
    T* data_ = nullptr;
    std::size_t size_ = 0;
    std::size_t capacity_ = 0;
};

template <typename T>
void run(const std::vector<std::string>& values, const char* label) {
    Counters::reset();
    Buffer<T> buffer;
    for (const std::string& text : values) buffer.push(text);

    std::cout << label << " size=" << buffer.size() << " capacity=" << buffer.capacity()
              << " moves=" << Counters::moves << " copies=" << Counters::copies
              << " first=" << (buffer.empty() ? std::string("-") : buffer.front().text())
              << '\\n';
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::string> values;
    values.reserve(static_cast<std::size_t>(n < 0 ? 0 : n));
    for (int i = 0; i < n; ++i) {
        std::string text;
        std::cin >> text;
        values.push_back(std::move(text));
    }

    run<CopyableItem<true>>(values, "safe");
    run<CopyableItem<false>>(values, "risky");
    run<MoveOnlyItem>(values, "move_only");
    return 0;
}`,
      hint: "把 grow 里的循环改成 construct_at(fresh + built, std::move_if_noexcept(data_[built]))，外面包一层 try。catch 里只销毁已经构造成功的 built 个元素，再释放 fresh，然后把异常继续抛出去；成功路径才销毁旧缓冲区。safe 走移动，risky 走拷贝，move_only 没有拷贝可用，所以即使移动声明为 noexcept(false) 也仍然走移动。",
      success: "你亲手复现了标准库的决策：能不能移动，不取决于你写了多少 std::move，而取决于移动构造的异常规格。noexcept 在这里不是性能开关，而是「扩容失败时旧数据还在不在」的保证。",
      tests: [
        {
          name: "可拷贝类型的三次搬运",
          stdin: `3
alpha beta gamma
`,
          expected: `safe size=3 capacity=4 moves=3 copies=0 first=alpha
risky size=3 capacity=4 moves=0 copies=3 first=alpha
move_only size=3 capacity=4 moves=3 copies=0 first=alpha
`,
        },
        {
          name: "单元素不触发扩容",
          stdin: `1
solo
`,
          expected: `safe size=1 capacity=1 moves=0 copies=0 first=solo
risky size=1 capacity=1 moves=0 copies=0 first=solo
move_only size=1 capacity=1 moves=0 copies=0 first=solo
`,
        },
        {
          name: "空输入不分配",
          stdin: `0
`,
          expected: `safe size=0 capacity=0 moves=0 copies=0 first=-
risky size=0 capacity=0 moves=0 copies=0 first=-
move_only size=0 capacity=0 moves=0 copies=0 first=-
`,
        },
        {
          name: "综合：连续扩容的搬运次数",
          stdin: `9
w1 w2 w3 w4 w5 w6 w7 w8 w9
`,
          expected: `safe size=9 capacity=16 moves=15 copies=0 first=w1
risky size=9 capacity=16 moves=0 copies=15 first=w1
move_only size=9 capacity=16 moves=15 copies=0 first=w1
`,
        },
        {
          name: "综合：容量翻倍边界不扩容",
          stdin: `7
n1 n2 n3 n4 n5 n6 n7
`,
          expected: `safe size=7 capacity=8 moves=7 copies=0 first=n1
risky size=7 capacity=8 moves=0 copies=7 first=n1
move_only size=7 capacity=8 moves=7 copies=0 first=n1
`,
        },
      ],
    },
    deepDive: [
      {
        type: "p",
        text: "vector 的移动构造只做三件事：把源对象的指针、大小、容量接过来，再把源对象置空。这个过程不分配内存、不搬元素，因此标准规定它是 noexcept。理解这一点能解释很多现象：vector<vector<T>> 扩容时移动内层 vector 永远不抛，不会退化；而 vector<T> 扩容时要搬 T 本身，才会看 T 的移动是否 noexcept。判断性能问题时，先分清被搬的是容器还是元素。",
      },
      {
        type: "code",
        title: "移动赋值也要跟着成员走",
        code: `Record& operator=(Record&& other) noexcept(
    std::is_nothrow_move_assignable_v<std::string> &&
    std::is_nothrow_move_assignable_v<std::vector<int>>) {
    name_ = std::move(other.name_);
    values_ = std::move(other.values_);
    return *this;
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "noexcept 会沿着类型传染",
        text: "一个成员没有 noexcept 移动，外层类型的移动就失去 noexcept；外层再被放进容器，整条链路都会退回拷贝。这种退化没有编译错误，也没有运行期警告，只会在性能剖析里表现为莫名其妙的拷贝峰值。用 static_assert 在 CI 里锁住关键类型的异常规格，比事后 profile 便宜得多。",
      },
    ],
    quiz: [
      {
        q: "vector 扩容时，元素的移动构造可能抛异常且元素可拷贝，标准库会怎么做？",
        options: [
          "直接移动，抛出异常时让 vector 进入无效状态",
          "先拷贝所有元素，成功后销毁旧元素；失败则销毁新缓冲区",
          "把元素拆成多个小块分别移动，失败时回滚",
          "拒绝扩容并抛出 length_error",
        ],
        answer: 1,
        explanation: "move_if_noexcept 在「移动可能抛且可拷贝」时返回 const T&，vector 因此走拷贝。拷贝失败时源对象不变，销毁新缓冲区即可维持强异常安全。直接移动则无法回滚已被移动的旧元素。",
      },
      {
        q: "关于 noexcept 与移动语义，哪项描述正确？",
        options: [
          "标了 noexcept 的函数如果抛出异常，异常会继续向上传播",
          "move_if_noexcept 优先选择移动，只有移动不存在时才拷贝",
          "移动构造没有标 noexcept 时，is_nothrow_move_constructible_v 为 false，容器可能退回拷贝",
          "noexcept 只影响优化，不影响重载解析与容器行为",
        ],
        answer: 2,
        explanation: "noexcept(false) 的移动构造让 is_nothrow_move_constructible_v 为 false，于是 move_if_noexcept 在类型可拷贝时返回 const T&。noexcept 从 C++17 起进入函数类型并参与重载解析；异常逃出 noexcept 函数会直接 terminate，不会继续传播。",
      },
    ],
    interview: [
      {
        q: "请解释 vector 扩容的强异常安全保证，以及 move_if_noexcept 在其中扮演的角色。",
        a: "vector 扩容先分配新缓冲区，再把旧元素逐个构造到新缓冲区。如果中途抛出，已经构造的新元素要销毁、新缓冲区要释放，而旧 vector 必须保持调用前的样子。直接移动的问题是源元素已被修改，无法回滚，所以标准库用 move_if_noexcept 决策：T 的移动构造 noexcept 时移动，既快又不会抛；移动可能抛但 T 可拷贝时改成拷贝，源元素不变，失败可以完全回滚；T 不可拷贝时没有退路，只能移动，此时强保证只能降级为基本保证。结论是移动构造的 noexcept 直接决定容器扩容走哪条路径，这也是给移动操作标 noexcept 最重要的理由。",
      },
      {
        q: "什么情况下不应该给移动构造加 noexcept？如何用条件 noexcept 正确传播异常规格？",
        a: "移动构造需要分配内存、需要调用可能抛的第三方代码、或者需要做可能失败的系统调用时，不应该标 noexcept，否则异常逃出会直接 terminate。正确做法是把异常规格写成成员与基类属性的合取：noexcept(is_nothrow_move_constructible_v<Member> && ...)，移动赋值则用 is_nothrow_move_assignable_v。如果类里有自定义容器或 pimpl，指针交换本身不抛，可以放心标 noexcept；如果移动后还要做清理，就要确认清理不抛。最后用 static_assert 把契约固化在测试里，避免成员类型变化时悄悄退化。",
      },
    ],
  },
];
