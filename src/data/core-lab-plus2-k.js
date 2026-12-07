// Native Lab · Core 文本与工程扩充（K 部分：日志级别 / 契约编程 / CMake 目标图）。
// 与 core.js 共用同一套 schema：concepts 只使用 p / h / code / callout / table / list / pipeline 七种块。
// 三课均为纯 C++20、确定性 stdin/stdout，不依赖第三方库。

export const CORE_LAB_PLUS2_K_LESSONS = [
  {
    id: "log-level",
    trackId: "core",
    order: 9,
    chapter: "C13 / 日志级别",
    title: "日志级别：把噪声挡在门外",
    subtitle: "级别定义的是注意力预算，阈值的比较必须建立在显式的严重度顺序上。",
    difficulty: 3,
    minutes: 26,
    tags: ["logging", "level", "severity", "filter", "structured-log"],
    objectives: [
      "说清 TRACE 到 ERROR 的严重度顺序与阈值语义",
      "实现大小写无关的级别解析并拒绝未知级别",
      "用固定的结构化格式输出，同时统计各级别与丢弃数量",
    ],
    concepts: [
      {
        type: "p",
        text: "日志的第一成本不是磁盘，而是注意力。一个每秒写入十万行的服务，真正的故障信号会被淹没在 DEBUG 噪声里。级别系统的价值在于把「现在要让人看见什么」编码成一条单调的阈值：阈值以下的记录仍然留在代码里，但默认不输出；阈值以上的记录必须足够少、足够可行动。级别不是代码作者的心情，而是面向值班者的过滤契约。",
      },
      {
        type: "table",
        headers: ["级别", "严重度", "典型用途", "生产默认"],
        rows: [
          ["TRACE", "0", "逐语句追踪、协议细节", "关闭"],
          ["DEBUG", "1", "开发期诊断、缓存命中与分支选择", "关闭"],
          ["INFO", "2", "启动、连接、配置生效等关键状态", "开启"],
          ["WARN", "3", "可恢复异常、降级与重试", "开启"],
          ["ERROR", "4", "需要人工介入的失败", "开启"],
        ],
      },
      { type: "h", text: "阈值是一条单调线，不是字符串排序" },
      {
        type: "p",
        text: "设置 WARN 阈值意味着输出 WARN 与 ERROR，丢弃 TRACE、DEBUG 与 INFO。这个判断依赖严重度的全序，而不是级别名的字典序。把 ERROR 与 INFO 直接按字符串比较，会得到 ERROR 小于 INFO 的荒谬结果，因为大写 E 的编码小于大写 I。正确做法是用枚举固定顺序，解析字符串时映射到枚举，然后只比较枚举的序号。未知级别不能被悄悄当成 INFO 或 ERROR，否则拼写错误会改变生产环境的可见性，应单独计数并暴露出来。",
      },
      {
        type: "code",
        title: "用枚举固定严重度顺序",
        code: `#include <optional>
#include <string_view>

enum class Level { trace, debug, info, warn, error };

std::optional<Level> parseLevel(std::string_view text) {
    if (text == "TRACE") return Level::trace;
    if (text == "DEBUG") return Level::debug;
    if (text == "INFO") return Level::info;
    if (text == "WARN") return Level::warn;
    if (text == "ERROR") return Level::error;
    return std::nullopt;
}

bool passes(Level level, Level threshold) {
    return static_cast<int>(level) >= static_cast<int>(threshold);
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "字典序会悄悄反转级别",
        text: "按字符串比较时，ERROR 排在 INFO 前面，WARN 与 ERROR 的相对顺序也不可靠。只要级别名还是英文单词，就必须先映射成语义序号再比较；不要依赖字母表，也不要把比较逻辑散落在各个调用点。",
      },
      { type: "h", text: "结构化字段比自然语言更耐检索" },
      {
        type: "p",
        text: "一条适合机器处理的日志至少包含级别、类别、消息和可关联的上下文。固定字段顺序、使用 key=value 形式，能让 grep、日志平台与告警规则稳定解析；把变量拼进一句自然语言，字段边界会随内容变化，后续统计几乎无法维护。输出到标准错误还是标准输出要统一，否则重定向后一半日志会丢失。高频路径还应避免在关闭级别时构造昂贵参数，先判断级别再格式化。",
      },
      {
        type: "code",
        title: "稳定的输出格式",
        code: `#include <iostream>
#include <string_view>

void emit(Level level, std::string_view name,
          std::string_view category, std::string_view message) {
    std::cout << "level=" << name
              << " category=" << category
              << " message=" << message << '\\n';
}`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "先判断级别，再拼参数",
        text: "如果一条 DEBUG 日志需要序列化大对象才能生成，就直接调用格式化函数会在级别关闭时白付成本。把级别判断放在构造消息之前，或者提供惰性求值的日志宏，才是真正的运行期裁剪。",
      },
      {
        type: "p",
        text: "级别解决「哪些该看」，采样与限流解决「看多少」。同一个错误在循环里每秒重复一万次，并不会比一次更有信息量，反而会拖慢服务并冲掉其他记录。常见策略是按 key 聚合、按时间窗口限流、只保留首条与末条，并附带被抑制的次数。限流本身也要输出一条汇总日志，否则读者会误以为故障只发生了一次。",
      },
      {
        type: "list",
        items: [
          "级别名大小写不敏感地解析，但输出统一成大写，避免同一级别出现多种写法。",
          "未知级别单独计数并拒绝输出，不要静默降级成 INFO 或 ERROR。",
          "阈值比较只依赖枚举序号，不依赖字符串长度、哈希或字母顺序。",
          "日志字段使用固定顺序的 key=value，消息中避免空格与换行，便于逐行解析。",
          "高频路径先判断级别再构造参数，必要时按 key 做限流并输出抑制计数。",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：日志级别应该在编译期还是运行期判断" },
      {
        type: "p",
        text: "两者解决不同问题。编译期裁剪通过宏或条件编译把整段日志代码移除，适合资源极紧、确定不需要诊断的固件；代价是同一份源码在不同构建里行为不同，排障时必须重新出包。运行期判断保留代码但跳过格式化，适合需要现场调整级别的服务端与移动端，代价是一次分支与可能的参数构造。工程上通常组合使用：级别常量参与编译期优化，真正的过滤仍在运行期完成；昂贵的消息构造延迟到确认级别通过之后。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "级别语义先于性能",
        text: "如果一个团队对 INFO 与 WARN 的边界没有共识，再快的过滤也只是更快地产生噪声。先把每个级别的判定标准写进规范，再谈阈值、采样与异步落盘。",
      },
    ],
    quiz: [
      {
        q: "阈值设为 WARN 时，下面哪些记录会被输出？",
        options: [
          "只有 ERROR",
          "WARN 与 ERROR",
          "INFO、WARN 与 ERROR",
          "所有级别",
        ],
        answer: 1,
        explanation:
          "阈值是一条单调线：严重度大于等于 WARN 的记录通过，也就是 WARN 与 ERROR；TRACE、DEBUG、INFO 都被丢弃。",
      },
      {
        q: "为什么不能直接用字符串比较来判断级别高低？",
        options: [
          "字符串比较一定会编译失败",
          "字母顺序与严重度顺序无关，可能把 ERROR 判成低于 INFO",
          "字符串比较只支持小写",
          "字符串比较会产生内存泄漏",
        ],
        answer: 1,
        explanation:
          "字典序由字符编码决定，与业务严重度无关。ERROR 的首字母 E 小于 INFO 的首字母 I，直接比较会得到相反的结论；必须先映射成枚举序号。",
      },
    ],
    interview: [
      {
        q: "移动端日志系统应该如何设计级别与开关？",
        a: "默认在 release 只保留 INFO 及以上，debug 构建打开 DEBUG；TRACE 只允许在本地诊断包中启用。级别开关应支持按模块覆盖，而不是全局一刀切，这样排查网络问题时不必被渲染日志淹没。开关变更要能在不重启的情况下生效，并有默认值与回滚策略。输出格式固定为级别、时间、进程线程、模块与 key=value 上下文，落盘前做大小与条数上限，敏感字段在进入日志函数前完成脱敏。",
      },
      {
        q: "线上日志量突然暴涨，你会怎么治理？",
        a: "先按级别、模块和消息模板聚合，找出贡献最大的来源，而不是直接调高全局阈值。对重复错误按 key 与时间窗口限流，保留首条、末条和抑制计数；对高频 DEBUG 改为采样或按需开启；检查是否在循环里记录了完整请求体。治理后要保留足够的错误上下文与关联 id，否则只是把噪声换成了盲区。最后用磁盘配额与异步落盘兜底，避免日志反过来拖垮主流程。",
      },
    ],
    exercise: {
      title: "按阈值过滤结构化日志",
      brief:
        "读取一个级别阈值与若干条日志记录，按严重度过滤，输出规范化的 key=value 行，并统计每个级别的数量、丢弃数与非法级别数。",
      requirements: [
        "第一行读取阈值，第二行读取记录数 n（0 到 1000），随后 n 行每行是 level category message 三个不含空格的记号",
        "级别名大小写不敏感；只接受 TRACE、DEBUG、INFO、WARN、ERROR，其他拼写计入 invalid 且不输出",
        "只输出严重度大于等于阈值的记录，格式为 level=<大写级别> category=<类别> message=<消息>，保持输入顺序",
        "随后输出 emitted、dropped、invalid 三个计数，dropped 只统计合法但低于阈值的记录",
        "最后输出 counts，按 TRACE、DEBUG、INFO、WARN、ERROR 的固定顺序给出各级别数量，包含被丢弃的记录",
      ],
      starter: `#include <algorithm>
#include <array>
#include <cctype>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>

enum class Level { trace, debug, info, warn, error };

std::optional<Level> parseLevel(std::string_view text) {
    std::string lower;
    lower.reserve(text.size());
    for (char ch : text) {
        lower.push_back(static_cast<char>(
            std::tolower(static_cast<unsigned char>(ch))));
    }
    // 依次比较 trace、debug、info、warn、error，命中时返回对应枚举
    return std::nullopt;
}

int rank(Level level) {
    return static_cast<int>(level);
}

std::string_view name(Level level) {
    static constexpr std::array<std::string_view, 5> names{
        "TRACE", "DEBUG", "INFO", "WARN", "ERROR"};
    return names[static_cast<std::size_t>(rank(level))];
}

int main() {
    std::string threshold_text;
    int n = 0;
    if (!(std::cin >> threshold_text >> n)) return 0;

    const auto threshold = parseLevel(threshold_text);
    if (!threshold) {
        std::cout << "error: invalid threshold\\n";
        return 0;
    }

    std::array<int, 5> counts{};
    int emitted = 0;
    int dropped = 0;
    int invalid = 0;

    for (int i = 0; i < n; ++i) {
        std::string level_text;
        std::string category;
        std::string message;
        std::cin >> level_text >> category >> message;

        const auto level = parseLevel(level_text);
        if (!level) {
            ++invalid;
            continue;
        }

        ++counts[static_cast<std::size_t>(rank(*level))];
        // 比较 rank(*level) 与 rank(*threshold)：
        // 达到阈值就输出规范化行并递增 emitted，否则递增 dropped
    }

    std::cout << "emitted: " << emitted << '\\n';
    std::cout << "dropped: " << dropped << '\\n';
    std::cout << "invalid: " << invalid << '\\n';
    std::cout << "counts:";
    for (std::size_t i = 0; i < counts.size(); ++i) {
        std::cout << ' ' << name(static_cast<Level>(i)) << '=' << counts[i];
    }
    std::cout << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <array>
#include <cctype>
#include <iostream>
#include <optional>
#include <string>
#include <string_view>

enum class Level { trace, debug, info, warn, error };

std::optional<Level> parseLevel(std::string_view text) {
    std::string lower;
    lower.reserve(text.size());
    for (char ch : text) {
        lower.push_back(static_cast<char>(
            std::tolower(static_cast<unsigned char>(ch))));
    }
    if (lower == "trace") return Level::trace;
    if (lower == "debug") return Level::debug;
    if (lower == "info") return Level::info;
    if (lower == "warn") return Level::warn;
    if (lower == "error") return Level::error;
    return std::nullopt;
}

int rank(Level level) {
    return static_cast<int>(level);
}

std::string_view name(Level level) {
    static constexpr std::array<std::string_view, 5> names{
        "TRACE", "DEBUG", "INFO", "WARN", "ERROR"};
    return names[static_cast<std::size_t>(rank(level))];
}

int main() {
    std::string threshold_text;
    int n = 0;
    if (!(std::cin >> threshold_text >> n)) return 0;

    const auto threshold = parseLevel(threshold_text);
    if (!threshold) {
        std::cout << "error: invalid threshold\\n";
        return 0;
    }

    std::array<int, 5> counts{};
    int emitted = 0;
    int dropped = 0;
    int invalid = 0;

    for (int i = 0; i < n; ++i) {
        std::string level_text;
        std::string category;
        std::string message;
        std::cin >> level_text >> category >> message;

        const auto level = parseLevel(level_text);
        if (!level) {
            ++invalid;
            continue;
        }

        ++counts[static_cast<std::size_t>(rank(*level))];
        if (rank(*level) < rank(*threshold)) {
            ++dropped;
            continue;
        }

        std::cout << "level=" << name(*level)
                  << " category=" << category
                  << " message=" << message << '\\n';
        ++emitted;
    }

    std::cout << "emitted: " << emitted << '\\n';
    std::cout << "dropped: " << dropped << '\\n';
    std::cout << "invalid: " << invalid << '\\n';
    std::cout << "counts:";
    for (std::size_t i = 0; i < counts.size(); ++i) {
        std::cout << ' ' << name(static_cast<Level>(i)) << '=' << counts[i];
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "parseLevel 先把每个字符转成小写再比较五个名字。合法级别一定要先累加 counts，再判断是否低于阈值；invalid 只属于无法解析的记录，不能进入 counts。",
      success: "你完成了一条稳定、可统计的日志过滤链路。下一步，把「不可能发生」的条件写成可检查的契约。",
      tests: [
        {
          name: "INFO 阈值与常规过滤",
          stdin: "INFO\n4\nDEBUG net cache-miss\nINFO net connected\nWARN io slow\nERROR io failed\n",
          expected:
            "level=INFO category=net message=connected\nlevel=WARN category=io message=slow\nlevel=ERROR category=io message=failed\nemitted: 3\ndropped: 1\ninvalid: 0\ncounts: TRACE=0 DEBUG=1 INFO=1 WARN=1 ERROR=1\n",
        },
        {
          name: "ERROR 阈值只保留错误",
          stdin: "ERROR\n2\nWARN db retry\nERROR db down\n",
          expected:
            "level=ERROR category=db message=down\nemitted: 1\ndropped: 1\ninvalid: 0\ncounts: TRACE=0 DEBUG=0 INFO=0 WARN=1 ERROR=1\n",
        },
        {
          name: "小写阈值与未知级别",
          stdin: "debug\n3\ninfo App started\nverbose App noise\nWARN App retry\n",
          expected:
            "level=INFO category=App message=started\nlevel=WARN category=App message=retry\nemitted: 2\ndropped: 0\ninvalid: 1\ncounts: TRACE=0 DEBUG=0 INFO=1 WARN=1 ERROR=0\n",
        },
        {
          name: "综合：阈值裁剪与全级别统计",
          stdin:
            "WARN\n7\ntrace t a\ndebug t b\ninfo t c\nwarn t d\nerror t e\nWARN t f\nERROR t g\n",
          expected:
            "level=WARN category=t message=d\nlevel=ERROR category=t message=e\nlevel=WARN category=t message=f\nlevel=ERROR category=t message=g\nemitted: 4\ndropped: 3\ninvalid: 0\ncounts: TRACE=1 DEBUG=1 INFO=1 WARN=2 ERROR=2\n",
        },
        {
          name: "综合：TRACE 全量输出与非法级别隔离",
          stdin:
            "TRACE\n6\nTRACE core enter\nDEBUG core enter\nINFO core enter\nWARN core enter\nERROR core enter\nFATAL core exit\n",
          expected:
            "level=TRACE category=core message=enter\nlevel=DEBUG category=core message=enter\nlevel=INFO category=core message=enter\nlevel=WARN category=core message=enter\nlevel=ERROR category=core message=enter\nemitted: 5\ndropped: 0\ninvalid: 1\ncounts: TRACE=1 DEBUG=1 INFO=1 WARN=1 ERROR=1\n",
        },
      ],
    },
  },
  {
    id: "assert-contract",
    trackId: "core",
    order: 10,
    chapter: "C14 / 契约编程",
    title: "契约式编程：前置、后置与不变量",
    subtitle: "把调用方的义务、实现的承诺与对象的恒真条件写成可检查的代码。",
    difficulty: 4,
    minutes: 32,
    tags: ["assert", "contract", "precondition", "postcondition", "invariant"],
    objectives: [
      "区分前置条件、后置条件与不变量，并写出可求值的检查表达式",
      "解释 NDEBUG 移除 assert 后哪些检查必须保留为运行期错误处理",
      "在契约失败时输出可定位的证据，而不是静默返回错误结果",
    ],
    concepts: [
      {
        type: "p",
        text: "契约是调用方与被调用方之间的双向约定：调用方保证传入满足条件的状态，被调用方保证返回满足条件的结果。把契约写进代码，调试时就能在错误发生的最近位置停下来，而不是让一个坏值穿过五层调用后才在别处爆炸。C++ 没有内建的契约语法，但前置条件、后置条件与不变量可以用断言、检查函数和类型来表达。",
      },
      {
        type: "table",
        headers: ["契约种类", "谁负责", "检查时机", "例子"],
        rows: [
          ["前置条件", "调用方", "函数入口", "指针非空、下标在范围内、区间已排序"],
          ["后置条件", "被调用方", "函数返回前", "结果非空、输出个数等于输入个数、查找结果确实命中"],
          ["不变量", "对象自身", "每个公开操作前后", "余额不小于零、链表头尾指针一致"],
        ],
      },
      { type: "h", text: "前置条件是调用方的义务" },
      {
        type: "p",
        text: "前置条件不满足时，函数没有义务给出有意义的结果。它通常由调用方在同一边界上校验：用户输入、文件内容、网络报文都不可信，必须返回错误码或抛出异常；而内部函数之间的不变量，可以用 assert 在开发期快速失败。把两者混在一起，要么在发布构建里丢掉对用户输入的检查，要么在线上因为一条脏数据直接终止进程。判断标准是失败来源：外部世界的问题要可恢复，程序自身的逻辑错误才适合断言。",
      },
      {
        type: "code",
        title: "入口断言与编译期约束",
        code: `#include <cassert>
#include <cstddef>
#include <vector>

int at(const std::vector<int>& values, std::size_t index) {
    assert(index < values.size() && "index out of range");
    return values[index];
}

static_assert(sizeof(void*) == 8, "only 64-bit builds are supported");`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "断言里的副作用在发布构建中会消失",
        text: "定义 NDEBUG 后，assert 的整个参数表达式都会被预处理掉。写成 assert(++i < n) 时，发布构建连自增都不会执行，程序行为随之改变。断言只能读取状态，不能修改状态，也不能调用带副作用的函数。",
      },
      { type: "h", text: "后置条件验证结果，而不是重复过程" },
      {
        type: "p",
        text: "后置条件描述函数返回时必须成立的事实，例如「返回的下标要么越界表示未找到，要么指向目标值」。它适合检查容易写错的边界：二分查找是否返回第一个相等元素、排序结果是否真的有序、解析出的字段数量是否与输入一致。后置检查可能比函数本身更贵，通常只在调试构建开启；如果某项后置条件在生产环境也必须成立，就应该写成普通检查并返回错误，而不是依赖断言。",
      },
      {
        type: "code",
        title: "检查查找结果而不是重跑查找",
        code: `#include <cassert>
#include <cstddef>
#include <vector>

void checkResult(const std::vector<int>& values, int target,
                 std::size_t pos, bool found) {
    if (found) {
        assert(pos < values.size());
        assert(values[pos] == target);
        assert(pos == 0 || values[pos - 1] < target);
    } else {
        assert(pos == values.size() || values[pos] > target);
    }
}`,
      },
      { type: "h", text: "不变量贯穿对象生命周期" },
      {
        type: "p",
        text: "不变量是对象在所有可观察时刻都必须满足的条件，例如「账户余额不小于零」「环形缓冲区的读写下标都在容量范围内」「树的父指针与子指针互相一致」。构造函数负责建立不变量，析构函数负责释放资源，每个修改状态的公开成员函数都要在入口和出口维持它。只在一个函数里检查远远不够；把不变量封装成私有的 checkInvariant 函数，在调试构建的入口与出口调用，才能抓住中途被破坏的状态。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "契约不是输入校验的替代品",
        text: "用户可能输入空字符串、超大数字或畸形 JSON，这些都不是程序 bug，而是必须处理的正常失败。契约描述的是「调用方已经保证了什么」，不能把未经验证的外部数据直接喂给带前置条件的内部函数。",
      },
      {
        type: "p",
        text: "契约失败之后怎么办，取决于失败的性质与运行环境。开发期可以立即终止并打印文件、行号与表达式，让问题无法被忽略；生产环境通常记录错误上下文、返回失败或降级，避免一个断言把整个进程带走。硬实时、嵌入式与移动端尤其要谨慎：fail fast 适合状态已经不可信的场景，可恢复的输入错误则应走返回码或异常。把策略写进团队规范，而不是每个函数各自决定。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：assert、异常与返回码如何分工" },
      {
        type: "p",
        text: "assert 处理程序 bug：调用方违反了前置条件，或内部不变量被破坏，继续运行只会产生更难诊断的错误。异常处理调用方可能恢复、但本层无法处理的失败，例如临时资源不足、网络中断；它携带类型化信息并自动展开栈。返回码与 expected 适合失败频繁、需要显式分支、或异常被禁用的场景。三者不是替代关系：边界层用返回码或异常接收外部失败，内部核心用契约守住不变量，最外层再把不可恢复的状态转成崩溃报告或告警。发布构建是否保留检查，还要看它保护的是什么：内存安全边界不能因为 NDEBUG 消失，纯调试用的后置检查则可以留在 assert 中。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "让失败信息自带定位",
        text: "断言消息里写清变量名、期望范围与实际值，比只打印一个条件表达式有用得多。契约检查的输出应该让下一位值班者不看源码也能判断是调用方传错，还是实现破坏了承诺。",
      },
    ],
    quiz: [
      {
        q: "「二分查找要求输入数组已经有序」属于哪类契约？",
        options: ["前置条件", "后置条件", "对象不变量", "编译期契约"],
        answer: 0,
        explanation:
          "有序是调用方在调用前必须保证的事实，属于前置条件。后置条件描述返回时的结果，不变量描述对象在生命周期内始终成立的状态。",
      },
      {
        q: "一项开销较大的后置条件检查，在发布构建中通常应该怎么处理？",
        options: [
          "无论开销多大都永久保留",
          "放在调试构建的断言中，生产环境改用必要的显式检查或直接移除",
          "改成前置条件",
          "用 static_assert 在编译期检查运行期结果",
        ],
        answer: 1,
        explanation:
          "后置检查常用于抓住实现错误，开销大时通常只在调试构建开启。若某项结果在生产环境也必须保证，就写成普通检查并返回错误，而不是依赖会被 NDEBUG 移除的 assert。",
      },
    ],
    interview: [
      {
        q: "你如何在项目里落地契约式编程？",
        a: "先把契约写进接口文档与函数命名，再区分外部边界和内部核心：外部输入用返回码、optional 或异常显式处理，内部前置条件与不变量用断言表达。为对象提供私有的不变量检查函数，在调试构建的公开操作入口与出口调用。后置条件优先检查结果的关键性质，而不是重跑一遍实现。发布构建明确哪些断言会消失，对不能消失的检查改成显式错误处理。最后用测试覆盖契约违反的路径，确保错误信息包含足够的上下文。",
      },
      {
        q: "断言失败时应该让程序崩溃还是继续运行？",
        a: "要看失败是否意味着状态已经不可信。程序 bug 导致的不变量破坏通常应该 fail fast，继续运行可能写坏数据、发送错误响应，反而扩大故障。可恢复的外部输入错误不应该用断言，而应返回错误或抛异常。生产环境还需要考虑崩溃上报、降级与用户影响：在移动端，主线程关键路径上的断言要慎用，可以把不可恢复错误转成受控的崩溃报告；在服务端，则要避免单个请求的脏数据拖垮整个进程。",
      },
    ],
    exercise: {
      title: "契约化二分查找",
      brief:
        "实现带前置与后置检查的二分查找：先验证输入非递减，再用下界查找定位目标，最后检查返回位置确实满足契约。",
      requirements: [
        "读取 n（0 到 1000）与 n 个整数，再读取查询数 q 与 q 个目标整数",
        "前置条件：数组必须非递减；违反时只输出 precondition: input is not sorted、queries: 0、violations: 1、status: broken",
        "对每个目标查找第一个相等元素的位置；命中输出 target <值>: index <下标>，未命中输出 target <值>: absent，保持查询顺序",
        "后置条件：命中时该位置的值必须等于目标且前一个元素更小；未命中时插入位置之前不能有大于等于目标的值，之后必须严格更大",
        "最后输出 queries: q、violations: 后置条件失败次数、status: ok 或 status: broken",
      ],
      starter: `#include <algorithm>
#include <cstddef>
#include <iostream>
#include <vector>

bool isSorted(const std::vector<int>& values) {
    return std::is_sorted(values.begin(), values.end());
}

std::size_t lowerBound(const std::vector<int>& values, int target) {
    std::size_t lo = 0;
    std::size_t hi = values.size();
    (void)target;
    while (lo < hi) {
        const std::size_t mid = lo + (hi - lo) / 2;
        // values[mid] 小于 target 时收缩左边界，否则收缩右边界
        (void)mid;
        break;
    }
    return lo;
}

bool postconditionHolds(const std::vector<int>& values, int target,
                        std::size_t pos, bool found) {
    // 命中时检查下标、目标值与前一元素；未命中时检查插入位置两侧
    (void)values;
    (void)target;
    (void)pos;
    (void)found;
    return true;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<int> values(static_cast<std::size_t>(n));
    for (int& value : values) std::cin >> value;

    if (!isSorted(values)) {
        std::cout << "precondition: input is not sorted\\n";
        std::cout << "queries: 0\\n";
        std::cout << "violations: 1\\n";
        std::cout << "status: broken\\n";
        return 0;
    }

    int q = 0;
    std::cin >> q;

    int violations = 0;
    for (int i = 0; i < q; ++i) {
        int target = 0;
        std::cin >> target;

        const std::size_t pos = lowerBound(values, target);
        const bool found = pos < values.size() && values[pos] == target;
        if (!postconditionHolds(values, target, pos, found)) {
            ++violations;
        }

        if (found) {
            std::cout << "target " << target << ": index " << pos << '\\n';
        } else {
            std::cout << "target " << target << ": absent\\n";
        }
    }

    std::cout << "queries: " << q << '\\n';
    std::cout << "violations: " << violations << '\\n';
    std::cout << "status: " << (violations == 0 ? "ok" : "broken") << '\\n';
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstddef>
#include <iostream>
#include <vector>

bool isSorted(const std::vector<int>& values) {
    return std::is_sorted(values.begin(), values.end());
}

std::size_t lowerBound(const std::vector<int>& values, int target) {
    std::size_t lo = 0;
    std::size_t hi = values.size();
    while (lo < hi) {
        const std::size_t mid = lo + (hi - lo) / 2;
        if (values[mid] < target) {
            lo = mid + 1;
        } else {
            hi = mid;
        }
    }
    return lo;
}

bool postconditionHolds(const std::vector<int>& values, int target,
                        std::size_t pos, bool found) {
    if (found) {
        if (pos >= values.size() || values[pos] != target) return false;
        return pos == 0 || values[pos - 1] < target;
    }

    for (std::size_t i = 0; i < pos; ++i) {
        if (values[i] >= target) return false;
    }
    return pos == values.size() || values[pos] > target;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<int> values(static_cast<std::size_t>(n));
    for (int& value : values) std::cin >> value;

    if (!isSorted(values)) {
        std::cout << "precondition: input is not sorted\\n";
        std::cout << "queries: 0\\n";
        std::cout << "violations: 1\\n";
        std::cout << "status: broken\\n";
        return 0;
    }

    int q = 0;
    std::cin >> q;

    int violations = 0;
    for (int i = 0; i < q; ++i) {
        int target = 0;
        std::cin >> target;

        const std::size_t pos = lowerBound(values, target);
        const bool found = pos < values.size() && values[pos] == target;
        if (!postconditionHolds(values, target, pos, found)) {
            ++violations;
        }

        if (found) {
            std::cout << "target " << target << ": index " << pos << '\\n';
        } else {
            std::cout << "target " << target << ": absent\\n";
        }
    }

    std::cout << "queries: " << q << '\\n';
    std::cout << "violations: " << violations << '\\n';
    std::cout << "status: " << (violations == 0 ? "ok" : "broken") << '\\n';
    return 0;
}`,
      hint: "下界查找结束时 lo 等于第一个不小于 target 的下标。命中后要额外验证前一个元素更小，才能保证找到的是第一个相等元素；未命中时 pos 两侧的元素分别小于与大于 target。",
      success: "你把前置条件、查找实现与后置验证拆成了三层。下一步，把这些目标放进 CMake 的依赖图里。",
      tests: [
        {
          name: "基础命中与未命中",
          stdin: "5\n1 3 5 7 9\n3\n1 5 10\n",
          expected:
            "target 1: index 0\ntarget 5: index 2\ntarget 10: absent\nqueries: 3\nviolations: 0\nstatus: ok\n",
        },
        {
          name: "重复值取第一个位置",
          stdin: "4\n2 2 2 4\n3\n2 4 3\n",
          expected:
            "target 2: index 0\ntarget 4: index 3\ntarget 3: absent\nqueries: 3\nviolations: 0\nstatus: ok\n",
        },
        {
          name: "空数组与全部未命中",
          stdin: "0\n2\n5 0\n",
          expected:
            "target 5: absent\ntarget 0: absent\nqueries: 2\nviolations: 0\nstatus: ok\n",
        },
        {
          name: "综合：未排序输入触发前置条件",
          stdin: "3\n3 1 2\n2\n1 3\n",
          expected:
            "precondition: input is not sorted\nqueries: 0\nviolations: 1\nstatus: broken\n",
        },
        {
          name: "综合：重复值、负值与多查询",
          stdin: "5\n-5 -5 0 3 9\n5\n-5 0 9 -3 10\n",
          expected:
            "target -5: index 0\ntarget 0: index 2\ntarget 9: index 4\ntarget -3: absent\ntarget 10: absent\nqueries: 5\nviolations: 0\nstatus: ok\n",
        },
      ],
    },
  },
  {
    id: "cmake-target",
    trackId: "core",
    order: 11,
    chapter: "C15 / CMake 目标图",
    title: "CMake target：依赖图而不是目录",
    subtitle: "用 target 描述谁依赖谁、哪些使用要求向下游传播，再让构建系统去排链接顺序。",
    difficulty: 4,
    minutes: 38,
    tags: ["cmake", "target", "public", "private", "interface", "link-order"],
    objectives: [
      "用 target_* 把源文件、头文件路径与依赖挂在具体目标上",
      "区分 PUBLIC、PRIVATE、INTERFACE 对下游的传播范围",
      "从依赖图推导链接闭包，并识别未知目标与依赖环",
    ],
    concepts: [
      {
        type: "p",
        text: "现代 CMake 的世界里，目录只是组织源码的容器，真正参与构建与依赖解析的单位是 target。一个可执行文件、一个共享库、一个只含头文件的接口库，都是图上的节点；target_link_libraries 与 target_include_directories 描述的是节点之间的边。把依赖挂在 target 上，构建系统才能知道改一个文件要重编哪些目标，也才能把使用要求准确传给下游。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "声明", text: "add_executable 或 add_library 创建目标" },
          { key: "02", title: "填充", text: "target_sources 加源文件，target_include_directories 加路径" },
          { key: "03", title: "连接", text: "target_link_libraries 声明依赖与可见性" },
          { key: "04", title: "生成", text: "CMake 计算传递闭包，生成构建规则与链接行" },
        ],
      },
      { type: "h", text: "使用要求沿消费者传播" },
      {
        type: "table",
        headers: ["关键字", "当前目标使用", "下游继承", "典型场景"],
        rows: [
          ["PUBLIC", "是", "是", "公共头文件目录、语言标准、公共依赖"],
          ["PRIVATE", "是", "否", "内部实现依赖、仅自己使用的宏"],
          ["INTERFACE", "否", "是", "header-only 库、只给下游用的编译定义"],
        ],
      },
      {
        type: "p",
        text: "把库 A 以 PUBLIC 方式连到库 B，表示 B 的实现需要 A，而且任何链接 B 的目标也需要 A。改成 PRIVATE，只表示 B 自己需要 A：B 的消费者不会自动获得 A 的头文件路径与编译定义。INTERFACE 则相反，当前目标不使用，但所有消费者都要使用，典型例子是只有头文件的工具库。选错可见性最常见的结果是下游找不到头文件，或者下游被迫链接一个本应隐藏的实现细节。",
      },
      {
        type: "code",
        title: "一个共享库与一个可执行文件",
        language: "cmake",
        code: `add_library(core SHARED src/core.cpp)
target_include_directories(core PUBLIC include)
target_compile_features(core PUBLIC cxx_std_20)
target_link_libraries(core PRIVATE zlib)

add_executable(app src/main.cpp)
target_link_libraries(app PRIVATE core)`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "全局命令让依赖图失去边界",
        text: "include_directories、link_directories、add_definitions 会影响目录下所有目标，还会被之后创建的目标继承。它们看起来省事，实际让依赖关系不可追踪。统一改用 target_* 命令，每个目标只声明自己真正需要的东西。",
      },
      { type: "h", text: "环与未知目标在配置期暴露" },
      {
        type: "p",
        text: "CMake 在生成阶段构建依赖图，遇到不存在的目标或依赖环会直接报错，而不是等到链接器给出难以理解的符号错误。这是 target 模型的优势：错误尽早、定位具体。依赖环通常来自两个库互相引用，正确做法是抽出第三个库承载共享部分，或者用接口目标表达纯头文件依赖；用全局链接命令强行绕开，只会把问题推迟到链接阶段。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要用链接顺序掩盖设计问题",
        text: "静态库之间存在循环依赖时，链接器可能需要重复库或分组参数。这能救急，但会掩盖模块边界不清的事实。先尝试把公共部分下沉成独立库，确实无法拆分时，再在最终可执行文件上显式处理链接顺序。",
      },
      { type: "h", text: "链接顺序是另一张图" },
      {
        type: "p",
        text: "传统 Unix 链接器从左到右扫描静态库，只抽取当前未解析符号需要的目标文件。因此依赖方必须出现在被依赖方之前：可执行文件在前，库在后；上层库在前，底层库在后。CMake 会根据 target 依赖自动排列链接行，并处理重复库与传递依赖，这也是不要手写链接命令的理由。共享库的符号在运行期解析，顺序通常不敏感，但构建期的依赖关系仍然需要正确声明。",
      },
      {
        type: "list",
        items: [
          "每个 target 只声明自己的源文件、头文件目录、编译定义与依赖。",
          "公共头文件路径用 PUBLIC 或 INTERFACE，内部实现依赖用 PRIVATE。",
          "header-only 库用 INTERFACE 目标，不要伪造一个空源文件。",
          "不要在目录级别设置全局编译选项，改用 target_compile_options。",
          "依赖环优先通过拆分公共库解决，而不是依赖链接器的重复扫描。",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：PRIVATE 依赖为什么还会出现在最终链接行" },
      {
        type: "p",
        text: "PRIVATE 控制的是使用要求是否向下游传播，不是依赖是否被构建。共享库 B 用 PRIVATE 链接 zlib 时，zlib 的符号被解析进 B 或记录在 B 的动态依赖里，可执行文件不需要也不应该再次链接 zlib。静态库则不同：静态库只是目标文件的归档，没有完成链接，B 的 PRIVATE 依赖会以 LINK_ONLY 的形式记录在 B 的接口属性里，最终链接可执行文件时仍需把 zlib 放上链接行。CMake 正是用生成器表达式区分这两种情况，所以同一份 PRIVATE 声明在共享库与静态库下表现不同。排查链接错误时，先看依赖是共享库还是静态库，再看 target_link_libraries 的可见性，比盲目调整链接顺序有效。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把依赖图打印出来",
        text: "CMake 支持用 graphviz 输出目标依赖图，构建目录里也能查看 link.txt 了解最终链接行。遇到传递依赖问题时，先看图上实际的边，再检查每个 target 的可见性，往往比反复改 CMakeLists 更快。",
      },
    ],
    quiz: [
      {
        q: "共享库 B 用 PRIVATE 链接 zlib，可执行文件只链接 B。最终链接可执行文件时，链接行会包含 zlib 吗？",
        options: [
          "会，PRIVATE 只影响编译选项",
          "不会，共享库已经把 zlib 记录为自己的动态依赖",
          "只有 B 是静态库时才会包含",
          "只有可执行文件也声明 zlib 时才会包含",
        ],
        answer: 1,
        explanation:
          "共享库在构建时已经完成与 zlib 的链接，并把 zlib 记录为动态依赖。PRIVATE 阻止 zlib 的使用要求继续传给消费者，因此可执行文件的链接行不需要重复出现 zlib。",
      },
      {
        q: "静态库 A 依赖静态库 B，最终链接命令中两者的常见顺序是？",
        options: [
          "先 B 后 A",
          "先 A 后 B，因为链接器从左到右解析未定义符号",
          "顺序完全无关",
          "只写 B 即可",
        ],
        answer: 1,
        explanation:
          "传统链接器从左到右扫描，处理 A 时产生的未解析符号需要由后面的 B 满足，所以依赖方 A 在前、被依赖方 B 在后。CMake 会根据 target 依赖自动处理这个顺序。",
      },
    ],
    interview: [
      {
        q: "为什么现代 CMake 强调 target 而不是目录？",
        a: "目录是源码组织方式，不是依赖边界。目录级命令会把头文件路径、宏和编译选项无差别地推给其下所有目标，目标之间的真实依赖被隐藏，改一个选项可能影响几十个目标。target 把源文件、使用要求和依赖收敛到具体节点，PUBLIC、PRIVATE、INTERFACE 精确描述传播范围，构建系统可以据此生成正确的编译与链接规则。评审时只看 target_link_libraries 与 target_include_directories，就能还原依赖图。",
      },
      {
        q: "遇到 undefined reference 时，你会如何从 CMake 依赖图排查？",
        a: "先确认缺失符号属于哪个库，以及该库是否真的出现在最终链接行。检查声明依赖的 target 是否漏写 target_link_libraries，可见性是否写反导致使用要求没有传下来，静态库顺序是否让被依赖方出现在依赖方之前，或者依赖环是否需要拆分。再看共享库与静态库的差异：静态库的 PRIVATE 依赖仍会以 LINK_ONLY 进入最终链接，共享库则不会。最后查看构建目录里的 link.txt 与依赖图，确认实际链接行与预期一致，而不是只看 CMakeLists 的文本。",
      },
    ],
    exercise: {
      title: "目标图链接闭包",
      brief:
        "解析一组 target 及其依赖可见性，从可执行文件出发计算实际需要出现在链接行上的库，检测重复目标、未知目标与依赖环。",
      requirements: [
        "第一行读取目标数 n（1 到 100），随后 n 行，每行格式为 name dep_count 以及 dep_count 个 dep:visibility",
        "第一个目标是可执行文件；其余目标按共享库处理，PRIVATE 边不向消费者传播，PUBLIC 与 INTERFACE 边继续传播",
        "从可执行文件做深度优先遍历，按边的声明顺序首次遇到库时加入结果，同一个库只出现一次；可执行文件自己的直接依赖无论可见性都加入",
        "出现重复目标名、未知依赖或依赖环时，只输出 error: 具体原因 与 status: failed，不输出 link 与 count",
        "成功时输出 link: 后接空格分隔的库名、count: 库数量、status: ok；没有依赖时 link: 后不再输出空格",
      ],
      starter: `#include <iostream>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <vector>

enum class Visibility { public_, private_, interface_ };

struct Dependency {
    std::string name;
    Visibility visibility = Visibility::public_;
};

struct Target {
    std::string name;
    std::vector<Dependency> dependencies;
};

std::optional<Visibility> parseVisibility(std::string_view text) {
    if (text == "PUBLIC") return Visibility::public_;
    if (text == "PRIVATE") return Visibility::private_;
    if (text == "INTERFACE") return Visibility::interface_;
    return std::nullopt;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Target> targets(static_cast<std::size_t>(n));
    for (Target& target : targets) {
        int count = 0;
        std::cin >> target.name >> count;
        for (int i = 0; i < count; ++i) {
            std::string token;
            std::cin >> token;
            const std::size_t colon = token.find(':');
            // 按冒号拆出依赖名与可见性，无法解析时输出错误并结束
            (void)colon;
        }
    }

    // 先检查重名、未知依赖与环，再从下标 0 收集链接闭包

    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <vector>

enum class Visibility { public_, private_, interface_ };

struct Dependency {
    std::string name;
    Visibility visibility = Visibility::public_;
};

struct Target {
    std::string name;
    std::vector<Dependency> dependencies;
};

std::optional<Visibility> parseVisibility(std::string_view text) {
    if (text == "PUBLIC") return Visibility::public_;
    if (text == "PRIVATE") return Visibility::private_;
    if (text == "INTERFACE") return Visibility::interface_;
    return std::nullopt;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Target> targets(static_cast<std::size_t>(n));
    for (Target& target : targets) {
        int count = 0;
        std::cin >> target.name >> count;

        for (int i = 0; i < count; ++i) {
            std::string token;
            std::cin >> token;

            const std::size_t colon = token.find(':');
            if (colon == std::string::npos || colon == 0 ||
                colon + 1 >= token.size()) {
                std::cout << "error: malformed dependency " << token << '\\n';
                std::cout << "status: failed\\n";
                return 0;
            }

            const std::string dep_name = token.substr(0, colon);
            const auto visibility = parseVisibility(token.substr(colon + 1));
            if (!visibility) {
                std::cout << "error: unknown visibility "
                          << token.substr(colon + 1) << '\\n';
                std::cout << "status: failed\\n";
                return 0;
            }

            target.dependencies.push_back({dep_name, *visibility});
        }
    }

    std::map<std::string, int> index;
    for (int i = 0; i < n; ++i) {
        const auto [it, inserted] =
            index.emplace(targets[static_cast<std::size_t>(i)].name, i);
        if (!inserted) {
            std::cout << "error: duplicate target " << it->first << '\\n';
            std::cout << "status: failed\\n";
            return 0;
        }
    }

    for (const Target& target : targets) {
        for (const Dependency& dep : target.dependencies) {
            if (index.find(dep.name) == index.end()) {
                std::cout << "error: unknown target " << dep.name << '\\n';
                std::cout << "status: failed\\n";
                return 0;
            }
        }
    }

    enum class Color { white, gray, black };
    std::vector<Color> colors(static_cast<std::size_t>(n), Color::white);

    auto hasCycle = [&](auto&& self, int node) -> bool {
        colors[static_cast<std::size_t>(node)] = Color::gray;
        for (const Dependency& dep : targets[static_cast<std::size_t>(node)].dependencies) {
            const int next = index.at(dep.name);
            if (colors[static_cast<std::size_t>(next)] == Color::gray) return true;
            if (colors[static_cast<std::size_t>(next)] == Color::white &&
                self(self, next)) {
                return true;
            }
        }
        colors[static_cast<std::size_t>(node)] = Color::black;
        return false;
    };

    for (int i = 0; i < n; ++i) {
        if (colors[static_cast<std::size_t>(i)] == Color::white &&
            hasCycle(hasCycle, i)) {
            std::cout << "error: dependency cycle\\n";
            std::cout << "status: failed\\n";
            return 0;
        }
    }

    std::vector<std::string> link;
    std::set<std::string> seen;

    auto collect = [&](auto&& self, int node, bool root) -> void {
        for (const Dependency& dep : targets[static_cast<std::size_t>(node)].dependencies) {
            if (!root && dep.visibility == Visibility::private_) continue;
            if (!seen.insert(dep.name).second) continue;

            link.push_back(dep.name);
            self(self, index.at(dep.name), false);
        }
    };

    collect(collect, 0, true);

    std::cout << "link:";
    for (const std::string& name : link) {
        std::cout << ' ' << name;
    }
    std::cout << '\\n';
    std::cout << "count: " << link.size() << '\\n';
    std::cout << "status: ok\\n";
    return 0;
}`,
      hint: "先用 map 建立名字到下标的映射，再按顺序检查重复、未知与环。收集闭包时，可执行文件的直接依赖全部加入；进入库之后只跟随 PUBLIC 与 INTERFACE 边，seen 保证每个库只出现一次。",
      success: "你完成了一次从 target 声明到链接闭包的完整推导。真实工程里，CMake 做的正是同一类图计算。",
      tests: [
        {
          name: "可执行文件与传递依赖",
          stdin: "3\napp 1 core:PRIVATE\ncore 1 fmt:PUBLIC\nfmt 0\n",
          expected: "link: core fmt\ncount: 2\nstatus: ok\n",
        },
        {
          name: "PRIVATE 截断与 INTERFACE 传播",
          stdin:
            "5\napp 2 core:PRIVATE util:INTERFACE\ncore 2 hidden:PRIVATE fmt:PUBLIC\nutil 0\nhidden 0\nfmt 0\n",
          expected: "link: core fmt util\ncount: 3\nstatus: ok\n",
        },
        {
          name: "未知依赖导致失败",
          stdin: "2\napp 1 missing:PUBLIC\ncore 0\n",
          expected: "error: unknown target missing\nstatus: failed\n",
        },
        {
          name: "综合：多层传播、前向引用与去重",
          stdin:
            "10\napp 3 net:PRIVATE ui:INTERFACE log:PUBLIC\nnet 2 tls:PRIVATE codec:PUBLIC\nui 2 theme:PUBLIC core:INTERFACE\nlog 2 core:PRIVATE format:PUBLIC\ncore 1 base:PRIVATE\nformat 0\ntheme 0\ntls 0\ncodec 0\nbase 0\n",
          expected:
            "link: net codec ui theme core log format\ncount: 7\nstatus: ok\n",
        },
        {
          name: "综合：依赖环被配置期拒绝",
          stdin: "3\napp 1 a:PUBLIC\na 1 b:PUBLIC\nb 1 app:PUBLIC\n",
          expected: "error: dependency cycle\nstatus: failed\n",
        },
      ],
    },
  },
];
