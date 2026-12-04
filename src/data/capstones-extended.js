export const CAPSTONE_EXTENDED_LESSONS = [
  {
    id: "capstone-json",
    trackId: "capstone",
    order: 0,
    chapter: "37 / 综合挑战",
    title: "挑战五：最小 JSON 语法校验器",
    subtitle: "用递归下降与括号栈，把字符串转义、深度统计和错误定位一次做对。",
    difficulty: 3,
    minutes: 45,
    tags: ["JSON", "parser", "stack", "escaping"],
    objectives: [
      "手写递归下降解析器，区分词法错误与语法错误",
      "完整实现 JSON 字符串转义与数字语法",
      "统计最大嵌套深度并给出精确的零基错误位置",
      "分析递归深度风险，并说明迭代化与流式化的改造路径",
    ],
    concepts: [
      {
        type: "h",
        text: "从一段配置文本开始",
      },
      {
        type: "p",
        text: "端侧程序经常要读模型元数据、算子配置或调试描述，这些内容多半以 JSON 形式随包分发。引入一个完整解析库当然可以，但校验器的职责更窄：只回答“这段字节是否符合语法”，不构建 DOM、不做类型转换、不分配节点。把它写成一次线性扫描，既能嵌进启动路径，也能作为解析库的第一道防线。工程上常见的分层是：词法层识别字符串、数字、字面量与标点；语法层用括号栈约束它们的组合；语义层再处理重复键、代理对和 UTF-8 合法性。本挑战只实现语法层，但会把每一层的边界说清楚。选择递归下降而不是表驱动，是因为语法只有五六条产生式，代码与 RFC 8259 的条目几乎一一对应，出错时也容易在调用链上定位。",
      },
      {
        type: "code",
        title: "递归下降的骨架",
        code: `std::size_t pos = 0;

bool parseValue(int depth) {
    skipWhitespace();
    if (pos == text.size()) return fail();
    switch (text[pos]) {
    case '{': return parseObject(depth + 1);
    case '[': return parseArray(depth + 1);
    case '"': return parseString();
    case 't': return expectLiteral("true");
    case 'f': return expectLiteral("false");
    case 'n': return expectLiteral("null");
    default:  return parseNumber();
    }
}

// 进入容器时记录峰值；depth 是“外层容器个数”
bool parseObject(int depth) {
    peak = std::max(peak, depth);
    ++pos;  // '{'
    // 键、冒号、值、逗号或右括号
}`,
      },
      {
        type: "p",
        text: "括号栈不在别处，它就是递归调用栈：每进入一个对象或数组，就压入一帧；每消费一个右括号，就弹出一帧。最大深度因此可以在进入容器时更新为“当前层数”。根容器算第一层，标量根算零层，空容器也占一层。这个定义必须提前写进题面，否则 {\"a\":{}} 和 [] 的深度很容易各算各的。深度不是学术指标：它决定后续要用多大的静态栈、是否允许递归解析、以及恶意输入能否把进程打崩。还有一个容易忽略的细节：深度是“同时打开的容器数”，不是文档里的节点总数。解析器在任意时刻只需要保存当前路径，因此空间复杂度是 O(深度) 而不是 O(节点数)；这也是流式解析能够做到常数内存的原因。对调用方而言，失败信息还应区分“语法错误”和“深度超限”：前者可以直接展示，后者更像一条安全策略。",
      },
      {
        type: "table",
        headers: ["输入片段", "是否合法", "判定依据"],
        rows: [
          ["字符串中出现未转义换行", "非法", "码点小于 0x20 的控制字符必须转义"],
          ["`\\u12G4`", "非法", "\\u 后必须恰好四位十六进制"],
          ["`01`", "非法", "数字不允许前导零"],
          ["`[1,]`", "非法", "逗号之后必须还有一个值"],
          ["`{}`", "合法", "空对象合法，深度记为 1"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "错误位置要指向第一个不满足期望的字符",
        text: "解析器失败时，把位置停在“当前期待某物、却看到别物”的那个下标；输入提前结束时，位置等于字符串长度。不要报告最后消费成功的字符，也不要笼统输出 invalid。错误定位是可用性的一部分，测试里应当逐字符断言。",
      },
      {
        type: "h",
        text: "字符串与数字是最容易写错的两块",
      },
      {
        type: "p",
        text: "字符串只有八种合法转义：双引号、反斜杠、斜杠、b、f、n、r、t，加上四位十六进制的 \\u。反斜杠后出现别的字符要立即失败；\\u 的四位必须逐位检查，不能先收集再交给转换函数。原始控制字符（小于 0x20）一律非法，必须写成转义序列。反过来，大于等于 0x80 的字节本校验器直接放行：UTF-8 是否合法、代理对是否配对，属于更上一层的语义检查，别把两件事混成一个布尔值。代理对是另一个常见追问：像表情符号这样的字符在 JSON 里写成两个 \\u 转义，本校验器只检查每个转义的四位十六进制，不检查高低代理是否成对；如果业务需要，应在语义层解码后验证码点范围。",
      },
      {
        type: "p",
        text: "数字语法比 std::stod 严格得多：可选负号，整数部分只能是 0 或以 1 到 9 开头的数字串，小数点和指数部分不允许空尾。因此 1.、.5、+1、01 都非法，而 -0、1e+3、0.5e-2 合法。关键实现细节是不要真的把数字转成 double：校验阶段只关心字符序列，1e400 在 double 里会溢出成 inf，但语法完全合法。把“校验”和“求值”解耦，错误信息才不会受浮点边界影响。另一个细节是负数与零：JSON 允许 -0，也允许 0.0，但不允许负号后面没有数字。把符号、整数、小数、指数拆成四个独立状态，比写一个巨大的正则更容易覆盖边界。",
      },
      {
        type: "list",
        items: [
          "空输入、纯空白输入是否返回位置 0 的错误",
          "对象尾逗号、数组尾逗号、缺少冒号是否都能定位",
          "字符串中的合法与非法转义是否逐一覆盖",
          "前导零、孤立小数点、指数缺尾是否被拒绝",
          "合法输入之后的尾随垃圾是否被识别为 trailing 错误",
        ],
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "递归下降的栈风险与迭代化",
      },
      {
        type: "p",
        text: "递归下降的优点是语法和代码一一对应，缺点是深度由输入决定。默认线程栈通常只有几 MB，一个精心构造的“十万元素嵌套数组”就能把解析器推入栈溢出。修复方式有三种：解析前限制最大深度并返回明确错误；把递归改成显式状态栈，用 vector<Frame> 保存容器类型与期待状态；或者改成事件式流解析，只保留当前路径。第一种最省事，但要先和产品确认合法输入的最大深度；第二种最通用，代价是状态转移更多、更容易漏分支。工程上通常先设一个足够大的深度上限（例如 128），在超限时返回结构化错误；这既挡住了攻击，也避免正常配置触发不必要的堆分配。若产品确实需要任意深度，再上显式栈。",
      },
      {
        type: "code",
        title: "把调用栈变成数据栈",
        code: `enum class Expect { Value, Key, Colon, CommaOrEnd };

struct Frame {
    char kind;          // '{' 或 '['
    Expect expect;
};

std::vector<Frame> stack;
// 读到 '{' 时 push，读到 '}' 时校验栈顶类型再 pop
// 字符串/数字解析器保持无状态，跨块输入时才需要保存半成品`,
      },
      {
        type: "table",
        headers: ["方案", "空间", "可中断/流式", "主要代价"],
        rows: [
          ["递归下降", "O(深度) 调用栈", "否", "深度攻击、栈溢出"],
          ["显式状态栈", "O(深度) 堆内存", "是", "状态机代码更长"],
          ["SAX 事件流", "O(深度)", "是", "调用方要自己拼结构"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "语法合法不等于语义合法",
        text: "重复键、未配对的代理项、非法 UTF-8、超出业务范围的数字，都能通过本校验器，它们应在下一层被拒绝。性能上，单遍扫描已是最优复杂度，剩下的常数来自空白跳过与分支预测；不要在校验阶段做 substring 或正则匹配，否则干净路径会被堆分配拖慢。测试时除手写用例，还应对随机字节做 fuzz，确认不崩溃、不越界，且错误位置始终落在 [0, size] 内。",
      },
    ],
    quiz: [
      {
        q: "对输入 `{\"a\":1,}` 做校验，第一个错误位置（零基下标）是哪里？",
        options: ["5", "6", "7", "没有错误，尾逗号合法"],
        answer: 2,
        explanation:
          "下标 6 是逗号，消费后进入“期待键”的状态；下标 7 是右花括号，不符合“键必须是字符串”的期望，因此错误停在下标 7。",
      },
      {
        q: "关于 JSON 字符串与 \\u 转义，哪项正确？",
        options: [
          "字符串里可以直接出现换行符",
          "\\u 后必须跟四位十六进制数字，代理对是否配对属于语义检查",
          "反斜杠本身不需要转义",
          "深度统计只数数组，不数对象",
        ],
        answer: 1,
        explanation:
          "JSON 字符串禁止原始控制字符，\\u 的语法要求是恰好四位十六进制；代理对配对、UTF-8 合法性属于更上层的语义校验。",
      },
    ],
    interview: [
      {
        q: "为什么不用正则表达式来校验 JSON？",
        a: "JSON 是递归结构，任意深度嵌套无法用正则表达；即使使用支持递归的扩展语法，转义、数字边界和错误位置也很难维护，回溯还可能让最坏复杂度退化。手写状态机是线性时间、常数空间，并且能把错误精确定位到字节。",
      },
      {
        q: "如果要把这个校验器改造成支持分块输入的流式解析器，需要改哪里？",
        a: "把递归改成显式状态栈，让容器类型和期待状态可以跨块保存；字符串与 \\u 转义要保存“已读半成品”，因为一个 token 可能被切在块边界。输出改为 start/end 事件而不是构建 DOM，这样内存只与深度有关，与文档大小无关。",
      },
    ],
    exercise: {
      title: "校验 JSON 并统计深度",
      brief:
        "读取一行 JSON 文本，判断语法是否合法；合法时输出最大嵌套深度与值节点总数，非法时输出第一个错误位置。",
      requirements: [
        "从标准输入读取一整行文本（可能包含空格，不包含换行）",
        "按题目约定校验对象、数组、字符串、数字、true/false/null",
        "深度定义：根容器为 1，标量根为 0，空容器仍占一层",
        "合法时依次输出 valid、max_depth、nodes；nodes 统计所有值（含容器），不统计对象键",
        "非法时只输出 error at 下标；输入提前结束时下标等于文本长度",
      ],
      starter: `#include <cctype>
#include <cstddef>
#include <iostream>
#include <string>

class Validator {
public:
    explicit Validator(const std::string& text) : text_(text) {}

    bool run() {
        skipWhitespace();
        if (!parseValue(0)) return false;
        skipWhitespace();
        if (position_ != text_.size()) {
            error_ = position_;
            return false;
        }
        return true;
    }

    int maxDepth() const { return maxDepth_; }
    long long nodes() const { return nodes_; }
    std::size_t error() const { return error_; }

private:
    const std::string& text_;
    std::size_t position_ = 0;
    std::size_t error_ = 0;
    int maxDepth_ = 0;
    long long nodes_ = 0;

    bool atEnd() const { return position_ >= text_.size(); }
    char peek() const { return atEnd() ? '\\0' : text_[position_]; }

    void skipWhitespace() {
        while (!atEnd()) {
            const char c = text_[position_];
            if (c == ' ' || c == '\\t' || c == '\\r' || c == '\\n') ++position_;
            else break;
        }
    }

    bool fail() {
        error_ = position_;
        return false;
    }

    // TODO: 实现下列函数。进入容器时把深度记为 depth + 1 并更新 maxDepth_；
    // 每解析一个值（含容器）让 nodes_ 加一；对象键不计数。
    bool parseValue(int) { return fail(); }
    bool parseObject(int) { return fail(); }
    bool parseArray(int) { return fail(); }
    bool parseString() { return fail(); }
    bool parseNumber() { return fail(); }
};

int main() {
    std::string text;
    std::getline(std::cin, text);

    Validator validator(text);
    if (!validator.run()) {
        std::cout << "error at " << validator.error() << '\\n';
        return 0;
    }
    std::cout << "valid\\n";
    std::cout << "max_depth: " << validator.maxDepth() << '\\n';
    std::cout << "nodes: " << validator.nodes() << '\\n';
    return 0;
}`,
      solution: `#include <cctype>
#include <cstddef>
#include <iostream>
#include <string>

class Validator {
public:
    explicit Validator(const std::string& text) : text_(text) {}

    bool run() {
        skipWhitespace();
        if (!parseValue(0)) return false;
        skipWhitespace();
        if (position_ != text_.size()) {
            error_ = position_;
            return false;
        }
        return true;
    }

    int maxDepth() const { return maxDepth_; }
    long long nodes() const { return nodes_; }
    std::size_t error() const { return error_; }

private:
    const std::string& text_;
    std::size_t position_ = 0;
    std::size_t error_ = 0;
    int maxDepth_ = 0;
    long long nodes_ = 0;

    bool atEnd() const { return position_ >= text_.size(); }
    char peek() const { return atEnd() ? '\\0' : text_[position_]; }

    void skipWhitespace() {
        while (!atEnd()) {
            const char c = text_[position_];
            if (c == ' ' || c == '\\t' || c == '\\r' || c == '\\n') ++position_;
            else break;
        }
    }

    bool fail() {
        error_ = position_;
        return false;
    }

    bool expectLiteral(const char* literal) {
        for (const char* p = literal; *p != '\\0'; ++p) {
            if (atEnd() || text_[position_] != *p) return fail();
            ++position_;
        }
        return true;
    }

    bool parseValue(int depth) {
        skipWhitespace();
        if (atEnd()) return fail();
        const char c = peek();
        if (c == '{') return parseObject(depth);
        if (c == '[') return parseArray(depth);
        if (c == '"') {
            ++nodes_;
            return parseString();
        }
        if (c == 't') {
            ++nodes_;
            return expectLiteral("true");
        }
        if (c == 'f') {
            ++nodes_;
            return expectLiteral("false");
        }
        if (c == 'n') {
            ++nodes_;
            return expectLiteral("null");
        }
        if (c == '-' || (c >= '0' && c <= '9')) {
            ++nodes_;
            return parseNumber();
        }
        return fail();
    }

    bool parseObject(int depth) {
        const int current = depth + 1;
        if (current > maxDepth_) maxDepth_ = current;
        ++nodes_;
        ++position_;  // '{'
        skipWhitespace();
        if (peek() == '}') {
            ++position_;
            return true;
        }
        while (true) {
            skipWhitespace();
            if (atEnd() || peek() != '"') return fail();
            if (!parseString()) return false;  // 键不计数
            skipWhitespace();
            if (atEnd() || peek() != ':') return fail();
            ++position_;
            if (!parseValue(current)) return false;
            skipWhitespace();
            if (atEnd()) return fail();
            if (peek() == ',') {
                ++position_;
                continue;
            }
            if (peek() == '}') {
                ++position_;
                return true;
            }
            return fail();
        }
    }

    bool parseArray(int depth) {
        const int current = depth + 1;
        if (current > maxDepth_) maxDepth_ = current;
        ++nodes_;
        ++position_;  // '['
        skipWhitespace();
        if (peek() == ']') {
            ++position_;
            return true;
        }
        while (true) {
            if (!parseValue(current)) return false;
            skipWhitespace();
            if (atEnd()) return fail();
            if (peek() == ',') {
                ++position_;
                continue;
            }
            if (peek() == ']') {
                ++position_;
                return true;
            }
            return fail();
        }
    }

    bool parseString() {
        ++position_;  // 开引号
        while (!atEnd()) {
            const unsigned char c = static_cast<unsigned char>(text_[position_]);
            if (c == '"') {
                ++position_;
                return true;
            }
            if (c < 0x20) return fail();
            if (c == '\\\\') {
                ++position_;
                if (atEnd()) return fail();
                const char esc = text_[position_];
                if (esc == '"' || esc == '\\\\' || esc == '/' || esc == 'b' ||
                    esc == 'f' || esc == 'n' || esc == 'r' || esc == 't') {
                    ++position_;
                } else if (esc == 'u') {
                    ++position_;
                    for (int i = 0; i < 4; ++i) {
                        if (atEnd() || !std::isxdigit(static_cast<unsigned char>(text_[position_]))) {
                            return fail();
                        }
                        ++position_;
                    }
                } else {
                    return fail();
                }
            } else {
                ++position_;
            }
        }
        return fail();
    }

    bool parseNumber() {
        if (peek() == '-') ++position_;
        if (atEnd()) return fail();
        if (peek() == '0') {
            ++position_;
        } else if (peek() >= '1' && peek() <= '9') {
            while (!atEnd() && std::isdigit(static_cast<unsigned char>(peek()))) ++position_;
        } else {
            return fail();
        }
        if (!atEnd() && peek() == '.') {
            ++position_;
            if (atEnd() || !std::isdigit(static_cast<unsigned char>(peek()))) return fail();
            while (!atEnd() && std::isdigit(static_cast<unsigned char>(peek()))) ++position_;
        }
        if (!atEnd() && (peek() == 'e' || peek() == 'E')) {
            ++position_;
            if (!atEnd() && (peek() == '+' || peek() == '-')) ++position_;
            if (atEnd() || !std::isdigit(static_cast<unsigned char>(peek()))) return fail();
            while (!atEnd() && std::isdigit(static_cast<unsigned char>(peek()))) ++position_;
        }
        return true;
    }
};

int main() {
    std::string text;
    std::getline(std::cin, text);

    Validator validator(text);
    if (!validator.run()) {
        std::cout << "error at " << validator.error() << '\\n';
        return 0;
    }
    std::cout << "valid\\n";
    std::cout << "max_depth: " << validator.maxDepth() << '\\n';
    std::cout << "nodes: " << validator.nodes() << '\\n';
    return 0;
}`,
      hint: "深度在进入容器时更新为 depth + 1；nodes 在 parseValue 和两个容器函数里各加一次。错误位置停在第一个不满足期望的字符，EOF 时等于长度。",
      success:
        "你已经完成一个可定位、可统计、可解释的语法校验器。下一关把指针只能前进的分配器写出来，观察对齐与峰值。",
      tests: [
        {
          name: "嵌套对象",
          stdin: '{"a":[1,2,{"b":null}],"c":"x"}\n',
          expected: "valid\nmax_depth: 3\nnodes: 7\n",
        },
        {
          name: "字符串转义",
          stdin: '"a\\"b"\n',
          expected: "valid\nmax_depth: 0\nnodes: 1\n",
        },
        {
          name: "尾逗号错误",
          stdin: "[1,]\n",
          expected: "error at 3\n",
        },
      ],
    },
  },
  {
    id: "capstone-allocator",
    trackId: "capstone",
    order: 0,
    chapter: "38 / 综合挑战",
    title: "挑战六：Bump / Arena 分配器模拟",
    subtitle: "让指针只前进：对齐、reset、峰值与容量边界一次讲透。",
    difficulty: 3,
    minutes: 45,
    tags: ["allocator", "alignment", "arena", "memory"],
    objectives: [
      "实现 O(1) 的 bump 分配与对齐上取整",
      "区分容量失败与非法对齐两类错误",
      "跟踪历史峰值与 reset 后的活跃水位",
      "解释 arena 的适用场景与悬垂指针风险",
    ],
    concepts: [
      {
        type: "h",
        text: "一种只做加法的分配器",
      },
      {
        type: "p",
        text: "bump 分配器（也叫 arena、linear allocator）只维护一个游标：分配时先把游标对齐，再把游标向前推 size 字节，返回旧位置。没有空闲链表、没有元数据、没有锁，分配是常数时间。代价是它不支持单独释放，只能用 reset 把游标一次性拨回起点。这听起来很受限，却恰好匹配很多真实场景：一次请求内的临时对象、推理算子的 workspace、编译器一个编译单元内的 AST 节点。它们的共同点是生命周期一致，可以整批回收。它的另一个优点是缓存友好：连续分配的对象在内存里也连续，遍历时预取器能发挥作用；缺点是释放顺序被限制成 LIFO 或整体重置。在多线程场景里，每个线程一个 arena 还能避免锁竞争，代价是总容量要按线程数预留。",
      },
      {
        type: "code",
        title: "核心只有三步",
        code: `std::uintptr_t allocate(std::size_t size, std::size_t align) {
    // align 必须是 2 的幂
    const std::uintptr_t aligned = (cursor_ + align - 1) & ~(align - 1);
    if (aligned > capacity_ || size > capacity_ - aligned) return kInvalid;
    cursor_ = aligned + size;
    peak_ = std::max(peak_, cursor_);
    return aligned;
}

void reset() { cursor_ = 0; }  // peak_ 故意保留`,
      },
      {
        type: "p",
        text: "对齐不是可有可无的修饰。一个 8 字节的 double 如果落在 4 字节边界上，在某些架构上会触发总线错误，在另一些架构上则退化成两次访问。C++ 的 alignof(T) 给出类型的最小对齐要求，malloc 与 operator new 保证的是 max_align_t 对齐（通常是 16 字节）。当类型用 alignas(64) 声明时，普通 new 不再够用，需要 aligned new、posix_memalign，或者由 arena 自己按 64 字节推进游标。对齐的代价是填充字节：在 64 字节对齐的 arena 里连续分配 1 字节对象，每次都可能浪费几十字节，峰值估算必须把 padding 算进去。这也是为什么 arena 经常为小对象单独开一条 8 字节对齐的快车道：用一点代码复杂度换回可观的容量。",
      },
      {
        type: "table",
        headers: ["分配器", "分配", "释放", "典型场景"],
        rows: [
          ["bump / arena", "O(1) 指针推进", "只能整体 reset", "请求级临时内存、推理 workspace"],
          ["free-list pool", "O(1) 平均", "O(1) 归还固定块", "固定大小对象、对象池"],
          ["通用 malloc", "较慢，可能加锁", "free 带元数据", "通用堆分配"],
          ["tcmalloc / jemalloc", "线程缓存命中很快", "按 size class 回收", "高并发服务"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "峰值到底统计什么",
        text: "本挑战的 peak 是“自创建以来游标到达过的最大值”，reset 不会把它清零，因此它回答的是“这块 arena 至少需要多大”。如果业务关心的是“当前活跃多少”，那应该看 used，也就是 reset 后的游标。两个指标不要混用，否则容量规划会得到相反结论。",
      },
      {
        type: "p",
        text: "reset 之后，之前返回的所有指针立刻悬垂：地址还在，内容可能被下一次分配覆盖。arena 因此不适合返回指向内部的所有权对象，除非用生命周期标签、代数计数器或 RAII 句柄把“属于哪个 epoch”编码进去。一个常见事故是：解析器从 arena 分配了字符串视图，reset 之后日志系统还在异步引用它，读到的就是别的请求的数据。解决办法要么让 arena 与请求同生命周期，要么对跨阶段存活的数据做一次深拷贝到长期区。另一种方案是给 arena 加 epoch：每次 reset 递增，句柄携带 epoch，访问前校验，失败就报错而不是读脏数据。这比“靠文档约束”可靠，但会增加句柄宽度与一次比较。",
      },
      {
        type: "p",
        text: "容量判断要防溢出。aligned 与 size 都是无符号数时，aligned + size 可能回绕成一个小值，从而错误地通过检查。更稳妥的写法是先判断 aligned 是否已经超过 capacity，再用 size > capacity - aligned 判断剩余空间，全程只做减法。对齐上取整本身也有溢出风险：cursor + align - 1 在接近地址空间顶部时可能回绕。生产代码会同时检查上界，或者使用带溢出语义的内建函数。本挑战的数值很小，但思路必须按真实系统来。",
      },
      {
        type: "p",
        text: "什么时候不该用 arena？当对象生命周期参差不齐、需要单独释放，或者大小差异极大时，bump 会把大量空间浪费在“已经不用但还不能回收”的块上。此时 free-list、slab 或通用 malloc 更合适。另一个判断依据是分配频率：如果每次请求只分配几个对象，arena 带来的复杂度可能不划算；如果一次请求要分配上千个 AST 节点，省下的元数据与锁竞争就很可观。arena 还适合做“短生命周期、批量创建、批量销毁”的缓存，但不适合做长期驻留的对象仓库。",
      },
      {
        type: "list",
        items: [
          "容量刚好等于请求大小时应成功，而不是失败",
          "size 为 0 的分配是否允许，返回值是否仍满足对齐",
          "align 为 0 或非 2 的幂时是否明确拒绝",
          "多次 reset 后 peak 是否保持历史最大值",
          "分配失败后游标是否保持不变，不能留下半个块",
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "对齐是类型的属性，不是分配器的发明。alignof(double) 通常是 8，alignof(std::max_align_t) 通常是 16；SSE 的 __m128 要求 16 字节，AVX 的 __m256 要求 32 字节，缓存行通常是 64 字节。用 alignas(64) 声明的结构体，如果放在普通 new 返回的内存里，地址未必满足要求；C++17 起可以用 aligned new，或者让 arena 按 64 字节对齐后返回。验证方法很直接：打印 reinterpret_cast<std::uintptr_t>(ptr) % alignof(T)，在单元测试里断言为 0。对齐值还可以用 static_assert 在编译期检查，避免平台差异带来的意外。",
      },
      {
        type: "code",
        title: "标准库提供的对齐工具",
        code: `struct alignas(64) CacheLine { std::byte data[64]; };

void* raw = ::operator new(sizeof(CacheLine), std::align_val_t{64});
CacheLine* p = static_cast<CacheLine*>(raw);
::operator delete(p, std::align_val_t{64});

// 在一段缓冲区里找对齐位置
void* cursor = buffer;
std::size_t space = sizeof(buffer);
void* aligned = std::align(64, sizeof(CacheLine), cursor, space);`,
      },
      {
        type: "table",
        headers: ["类型/场景", "常见对齐", "注意点"],
        rows: [
          ["char / int8_t", "1", "几乎没有填充浪费"],
          ["double / int64_t", "8", "32 位 ARM 上未对齐访问可能异常"],
          ["max_align_t", "16", "malloc 与普通 new 的保证"],
          ["AVX __m256", "32", "需要 aligned load/store"],
          ["缓存行结构体", "64", "避免伪共享，但浪费空间"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "上取整表达式的两个陷阱",
        text: "第一，x & ~(a - 1) 只在 a 是 2 的幂时成立；第二，x + a - 1 可能无符号回绕。要么在入口校验 a 是 2 的幂并保证 x 不超过 SIZE_MAX - (a - 1)，要么改用 x / a * a 并接受一次除法。不要把“测试里没溢出”当成证明。",
      },
      {
        type: "p",
        text: "面试里常见的追问是“怎么在 arena 上支持临时回滚”。答案是保存一个 mark（当前游标），用完把游标拨回 mark，而不是 reset 到 0。这要求使用是栈式的：后分配的必须先回滚，否则会覆盖仍然存活的块。再进一步，可以给 arena 加代数计数器，每次 reset 递增，句柄同时保存 slot 与 generation，使用时校验代数，从而把悬垂访问变成可检测的错误而不是静默踩内存。面试官还可能问“arena 能否跨线程传递”。答案是可以传递内存块，但 reset 的时机必须由所有使用者协调，否则一个线程还在读、另一个线程已经重置。这也是为什么请求级 arena 通常与请求绑定，而不是做成全局单例。",
      },
    ],
    quiz: [
      {
        q: "alignUp(13, 8) 的结果是多少？",
        options: ["13", "14", "15", "16"],
        answer: 3,
        explanation:
          "大于等于 13 且能被 8 整除的最小值是 16；计算式为 (13 + 8 - 1) / 8 * 8。",
      },
      {
        q: "对 bump 分配器执行 reset 之后，之前返回的指针会怎样？",
        options: [
          "自动变成 nullptr",
          "地址不变，但内容可能被后续分配覆盖，属于悬垂指针",
          "自动迁移到新的地址",
          "引用计数归零并释放",
        ],
        answer: 1,
        explanation:
          "reset 只把游标拨回起点，不修改已分配内存，也不会追踪旧指针；后续分配会复用同一段地址。",
      },
    ],
    interview: [
      {
        q: "如何在不给每次分配增加元数据的前提下，检测 arena 中的越界写？",
        a: "在 debug 构建里于块尾放置固定 canary，reset 或销毁时统一校验；也可以利用 ASan 的 poisoning 接口把未分配区域标成不可访问。生产构建通常关闭这些检查，因此更根本的手段是接口层限制写入长度，并用 fuzz 覆盖边界。",
      },
      {
        q: "多线程环境下如何安全地使用 arena？",
        a: "首选每线程一个 arena，用 thread_local 持有，分配路径完全无锁；如果必须共享，就按线程分桶或加锁，但锁会成为热点。跨线程释放要求内存回到它所属的 arena，这也是为什么很多高性能分配器把 arena 绑定到线程而不是对象。",
      },
    ],
    exercise: {
      title: "模拟 bump 分配器",
      brief:
        "按顺序执行 alloc 与 reset 命令，输出每次分配的对齐偏移、失败原因，以及最终的历史峰值、当前水位和成功/失败次数。",
      requirements: [
        "第一行读取容量 capacity，随后读到 EOF 为止执行命令",
        "alloc size align：align 必须是大于 0 的 2 的幂，否则输出 bad_align",
        "对齐后空间不足输出 fail，且游标不得改变；成功输出 ok 偏移",
        "reset 把游标拨回 0 并输出 reset，历史峰值保留",
        "最后依次输出 peak、used、ok、fail 四行统计",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <string>

int main() {
    long long capacity = 0;
    std::cin >> capacity;

    long long cursor = 0;
    long long peak = 0;
    long long okCount = 0;
    long long failCount = 0;

    std::string op;
    while (std::cin >> op) {
        if (op == "reset") {
            // TODO: 回收全部空间，输出 reset
            continue;
        }

        long long size = 0;
        long long align = 1;
        std::cin >> size >> align;

        // TODO: 校验对齐是否为 2 的幂
        // TODO: 计算对齐后的偏移，判断容量并更新 cursor / peak / 统计
    }

    // TODO: 输出 peak、used、ok、fail
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <string>

int main() {
    long long capacity = 0;
    std::cin >> capacity;

    long long cursor = 0;
    long long peak = 0;
    long long okCount = 0;
    long long failCount = 0;

    std::string op;
    while (std::cin >> op) {
        if (op == "reset") {
            cursor = 0;
            std::cout << "reset\\n";
            continue;
        }

        if (op != "alloc") continue;

        long long size = 0;
        long long align = 1;
        std::cin >> size >> align;

        if (size < 0 || align <= 0 || (align & (align - 1)) != 0) {
            std::cout << "bad_align\\n";
            continue;
        }

        const long long aligned = (cursor + align - 1) / align * align;
        if (aligned > capacity || size > capacity - aligned) {
            std::cout << "fail\\n";
            ++failCount;
            continue;
        }

        cursor = aligned + size;
        peak = std::max(peak, cursor);
        ++okCount;
        std::cout << "ok " << aligned << '\\n';
    }

    std::cout << "peak: " << peak << '\\n';
    std::cout << "used: " << cursor << '\\n';
    std::cout << "ok: " << okCount << '\\n';
    std::cout << "fail: " << failCount << '\\n';
    return 0;
}`,
      hint: "先校验 align 是 2 的幂，再做 (cursor + align - 1) / align * align；容量判断用 size > capacity - aligned，避免加法溢出。失败时不要改 cursor。",
      success:
        "你掌握了只前进的分配器与对齐成本。下一关进入并发调度：用最小堆决定 k 个 worker 谁接下一个任务。",
      tests: [
        {
          name: "对齐与 reset",
          stdin: "64\nalloc 8 1\nalloc 8 8\nalloc 16 16\nreset\nalloc 32 32\n",
          expected:
            "ok 0\nok 8\nok 16\nreset\nok 0\npeak: 32\nused: 32\nok: 4\nfail: 0\n",
        },
        {
          name: "容量失败与非法对齐",
          stdin: "16\nalloc 8 1\nalloc 8 4\nalloc 1 1\nalloc 4 3\nreset\nalloc 1 1\n",
          expected:
            "ok 0\nok 8\nfail\nbad_align\nreset\nok 0\npeak: 16\nused: 1\nok: 3\nfail: 1\n",
        },
        {
          name: "零大小与精确装满",
          stdin: "8\nalloc 0 1\nalloc 8 8\nalloc 0 1\n",
          expected: "ok 0\nok 0\nok 8\npeak: 8\nused: 8\nok: 3\nfail: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-threadpool",
    trackId: "capstone",
    order: 0,
    chapter: "39 / 综合挑战",
    title: "挑战七：线程池任务调度模拟",
    subtitle: "用最小堆回答一个朴素问题：下一个任务该交给哪个 worker。",
    difficulty: 3,
    minutes: 45,
    tags: ["scheduling", "heap", "thread-pool", "greedy"],
    objectives: [
      "用最小堆实现最早空闲优先的任务分配",
      "计算每个任务的完成时间与整体 makespan",
      "处理同时空闲时的确定性平局规则",
      "分析贪心调度的复杂度与近似比",
    ],
    concepts: [
      {
        type: "h",
        text: "线程池的核心是一个队列加一组 worker",
      },
      {
        type: "p",
        text: "真实线程池通常由三部分组成：任务队列、固定数量的 worker 线程、以及唤醒/等待的同步原语。worker 循环从队列取任务、执行、再回来取；提交方把可调用对象放进队列并通知一个等待者。任务完成时间取决于它被哪个 worker 接走、前面排了多久、自身执行多久。这个挑战暂时不创建线程，只模拟调度决策本身：输入 k 个 worker 和 n 个已知耗时的任务，按顺序把每个任务交给“最早空闲”的 worker，算出完成时间。把调度算法与线程同步解耦，测试才能稳定复现。模拟器还允许做反事实实验：换一种平局规则、换一种排序，观察 makespan 与尾延迟如何变化，而不必改真实线程池。",
      },
      {
        type: "p",
        text: "为什么先模拟？因为真实线程的交错顺序不可控，用它来验证“某任务应该在 7 毫秒完成”几乎必然 flaky。模拟器把时间抽象成整数，把 worker 抽象成 (freeAt, id) 二元组，所有结果都是输入的确定函数。等调度逻辑被证明正确，再用条件变量、原子计数和 TSan 去验证并发实现，两类问题就不会混在一起。这也是性能工程里常用的方法：先建立可解释的模型，再让实现去逼近模型。还有一点：模拟器把时间显式化，能直观看到任务在哪个时刻被接走、哪个 worker 一直空闲；排查线上线程池问题时，这种时间线比日志里的时间戳更容易对齐。",
      },
      {
        type: "code",
        title: "最小堆维护“谁先空出来”",
        code: `struct Slot {
    long long freeAt;
    int id;
    bool operator>(const Slot& o) const {
        if (freeAt != o.freeAt) return freeAt > o.freeAt;
        return id > o.id;              // 同时空闲取小编号
    }
};

std::priority_queue<Slot, std::vector<Slot>, std::greater<Slot>> ready;
for (int i = 0; i < k; ++i) ready.push({0, i});

for (long long task : tasks) {
    Slot slot = ready.top(); ready.pop();
    long long finish = slot.freeAt + task;
    ready.push({finish, slot.id});
}`,
      },
      {
        type: "p",
        text: "平局规则不是细节，而是结果的一部分。两个 worker 在同一时刻空闲时，选编号小的还是选堆里先弹出的，会改变后续所有任务的落点。std::priority_queue 只保证堆序，不保证相等元素之间的顺序；如果比较器只比 freeAt，平局顺序就依赖插入历史，虽然在同一实现上可复现，却难以跨标准库移植。把 id 作为第二关键字写进比较器，结果才是输入的函数。面试里如果候选人说“随便选一个”，通常意味着他没有考虑过可测试性。更进一步，比较器必须满足严格弱序：不能出现 comp(a,b) 与 comp(b,a) 同时为真，否则堆的内部结构可能被破坏。这类比较器通常要在头文件里定义，避免不同翻译单元各写一份。",
      },
      {
        type: "table",
        headers: ["策略", "决策依据", "优点", "缺点"],
        rows: [
          ["FIFO 队列", "先到先服务", "实现最简单、公平", "长任务阻塞后续短任务"],
          ["最早空闲优先", "worker 的 freeAt", "负载自然均衡", "不看任务长度，可能次优"],
          ["LPT", "先排最长任务", "makespan 近似比更好", "需要预知耗时并排序"],
          ["工作窃取", "空闲者主动偷任务", "局部性好、伸缩性强", "实现复杂，需双端队列"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "贪心不等于最优",
        text: "k=2、任务为 3,3,2,2,2 时，按输入顺序的最早空闲策略得到 3+2+2=7 与 3+2=5，makespan 为 7；而最优解是 3+3 与 2+2+2，makespan 为 6。调度问题 P||Cmax 是 NP-hard 的，在线贪心只能争取一个有界的近似比。",
      },
      {
        type: "p",
        text: "复杂度是 O(n log k)：每个任务一次 pop 加一次 push，堆里始终只有 k 个元素。空间 O(k+n)（n 用于保存任务耗时；如果流式读入可以降到 O(k)）。除了 makespan，工程上还关心平均完成时间、等待时间、尾延迟和 worker 利用率。makespan 只看最后一个任务，可能掩盖某个 worker 长期空闲或某些任务等了很久。输出每个 worker 的任务数与 busy 时间，就是为了让这些不均衡暴露出来。如果任务耗时差异很大，单纯的平均值会掩盖长尾，这一类指标在压测报告里也应该分开列出。",
      },
      {
        type: "p",
        text: "在在线服务里，makespan 往往不是最重要的指标，尾延迟才是。一个任务等 3 毫秒还是 30 毫秒，用户感知完全不同；而平均完成时间可能被大量短任务拉得很漂亮。评估调度策略时，应同时看 P50、P99 和最长等待时间，并观察任务大小分布是否重尾。重尾分布下，先到先服务很容易让一个长任务堵住后面所有短任务，这时分优先级或按大小分队列会更有效。",
      },
      {
        type: "list",
        items: [
          "k=1 时完成时间应是耗时的前缀和",
          "n=0 时不应访问空堆，makespan 为 0",
          "耗时全为 0 时所有完成时间都应是 0",
          "多个 worker 同时空闲时，编号小的必须先被选中",
          "总耗时超过 32 位时是否仍用 long long 累加",
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "先看近似比。最早空闲优先本质上是 list scheduling：按某个顺序把任务放到当前负载最小的机器上。它的 makespan 有一个经典上界 (2 - 1/k) 倍最优，证明思路是“最后一个任务开始时所有机器都不闲”。如果把任务按耗时从长到短排序再调度（LPT），上界收紧到 4/3 - 1/(3k)。但 LPT 需要预知所有耗时并排序，在任务动态到达的线程池里并不现实；它更适合离线批处理。上面的 3,3,2,2,2 反例说明，即使 k=2，在线贪心也可能比最优差约 16%。",
      },
      {
        type: "table",
        headers: ["指标", "定义", "反映的问题"],
        rows: [
          ["makespan", "最后一个任务的完成时刻", "总吞吐/批处理时长"],
          ["平均完成时间", "所有任务完成时刻的均值", "整体体验"],
          ["平均等待时间", "完成时间减自身耗时", "排队长度"],
          ["尾延迟", "P99 完成时间", "长尾与饥饿"],
          ["利用率", "busy 时间除以 makespan", "资源是否闲置"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "真实线程池还有优先级与饥饿",
        text: "一旦引入优先级队列，低优先级任务可能被源源不断的高优先级任务饿死；固定优先级还会引发优先级反转。工程上通常用老化、公平队列或按权重分配来兜底，并单独监控排队时间而不是只看 CPU 利用率。",
      },
      {
        type: "code",
        title: "真实 worker 循环的骨架",
        code: `void worker() {
    for (;;) {
        Task task;
        {
            std::unique_lock lock(mutex_);
            cv_.wait(lock, [&] { return stopped_ || !queue_.empty(); });
            if (stopped_ && queue_.empty()) return;
            task = std::move(queue_.front());
            queue_.pop();
        }
        try {
            task();
        } catch (...) {
            // 记录异常，绝不能让 worker 退出
        }
    }
}`,
      },
      {
        type: "p",
        text: "面试里常被追问“如果任务有依赖怎么办”。这时调度对象从独立任务变成 DAG：每个节点记录入度，入度为零才进入就绪队列；worker 完成一个节点后递减后继的入度，减到零时入队。makespan 的下界变成关键路径长度，list scheduling 仍然是常用的启发式。再进一步还要处理优先级继承、取消传播和异常聚合，这些都不是一个最小堆能解决的。还有一个现实问题：任务耗时在提交时往往未知，只能按历史均值或用户给定预算估计；估计偏差会让“最早空闲”策略做出错误决策，因此生产系统通常结合运行时反馈动态调整优先级。",
      },
    ],
    quiz: [
      {
        q: "k=2、任务耗时为 3,3,2,2,2，按输入顺序使用最早空闲优先，makespan 是多少？",
        options: ["6", "7", "8", "10"],
        answer: 1,
        explanation:
          "两个 worker 先各拿 3，随后 2 分别加到两边变成 5 和 5，最后一个 2 落在任一 worker 上变成 7；最优解 3+3 与 2+2+2 的 6 需要重新排序。",
      },
      {
        q: "模拟器中“同时空闲取编号更小的 worker”这一规则的主要目的是什么？",
        options: [
          "提高 CPU 利用率",
          "让调度结果确定、可复现，便于测试",
          "减少堆的操作次数",
          "避免优先级反转",
        ],
        answer: 1,
        explanation:
          "优先队列不保证相等元素的相对顺序；把 id 作为第二关键字后，结果只由输入决定，换标准库实现也不会漂移。",
      },
    ],
    interview: [
      {
        q: "为什么不在这个挑战里直接启动 k 个线程来测完成时间？",
        a: "真实线程的交错、调度延迟和时钟精度都不可控，断言具体完成时间会非常 flaky。模拟器先验证调度策略本身，线程池则用压力测试、超时和 TSan 单独验证同步正确性；两者分开，失败原因才可定位。",
      },
      {
        q: "如果任务带依赖关系，调度器需要怎样改？",
        a: "把任务建成 DAG，维护每个节点的入度；只有入度为零的节点才进入就绪堆。worker 完成节点后递减后继入度，减到零时入队。此时 makespan 受关键路径约束，调度目标从简单的负载均衡变成兼顾优先级与关键路径。",
      },
    ],
    exercise: {
      title: "k 个 worker 的完成时间",
      brief:
        "读取 worker 数与任务耗时，按“最早空闲优先、同时空闲取小编号”分配，输出每个任务的完成时间、每个 worker 的汇总以及最终 makespan。",
      requirements: [
        "第一行读取 k 与 n，第二行读取 n 个非负任务耗时",
        "按输入顺序分配任务；每次都选 freeAt 最小的 worker，平局取编号小者",
        "对第 i 个任务输出 task i: worker w finish t（i 从 0 开始）",
        "按编号输出 worker w: c tasks, busy b",
        "最后输出 makespan: M；n 可以为 0",
      ],
      starter: `#include <functional>
#include <iostream>
#include <queue>
#include <vector>

struct Slot {
    long long freeAt = 0;
    int id = 0;

    bool operator>(const Slot& other) const {
        if (freeAt != other.freeAt) return freeAt > other.freeAt;
        return id > other.id;
    }
};

int main() {
    int k = 0;
    int n = 0;
    std::cin >> k >> n;

    std::vector<long long> durations(n);
    for (long long& d : durations) std::cin >> d;

    std::priority_queue<Slot, std::vector<Slot>, std::greater<Slot>> ready;
    std::vector<long long> busy(k, 0);
    std::vector<int> count(k, 0);

    // TODO: 初始化 k 个 worker 的 freeAt
    // TODO: 逐个任务取最早空闲的 worker，计算 finish 并回填堆
    // TODO: 输出每个任务、每个 worker 的汇总与 makespan
    return 0;
}`,
      solution: `#include <algorithm>
#include <functional>
#include <iostream>
#include <queue>
#include <vector>

struct Slot {
    long long freeAt = 0;
    int id = 0;

    bool operator>(const Slot& other) const {
        if (freeAt != other.freeAt) return freeAt > other.freeAt;
        return id > other.id;
    }
};

int main() {
    int k = 0;
    int n = 0;
    std::cin >> k >> n;

    std::vector<long long> durations(n);
    for (long long& d : durations) std::cin >> d;

    std::priority_queue<Slot, std::vector<Slot>, std::greater<Slot>> ready;
    for (int i = 0; i < k; ++i) ready.push({0, i});

    std::vector<long long> busy(k, 0);
    std::vector<int> count(k, 0);
    long long makespan = 0;

    for (int i = 0; i < n; ++i) {
        const Slot slot = ready.top();
        ready.pop();

        const long long finish = slot.freeAt + durations[i];
        std::cout << "task " << i << ": worker " << slot.id
                  << " finish " << finish << '\\n';

        busy[slot.id] += durations[i];
        ++count[slot.id];
        makespan = std::max(makespan, finish);
        ready.push({finish, slot.id});
    }

    for (int w = 0; w < k; ++w) {
        std::cout << "worker " << w << ": " << count[w]
                  << " tasks, busy " << busy[w] << '\\n';
    }
    std::cout << "makespan: " << makespan << '\\n';
    return 0;
}`,
      hint: "堆里只放 k 个 Slot，每次弹出后把新的 finish 推回同一个 worker。比较器先比 freeAt，再比 id，否则平局顺序不可控。",
      success:
        "你已经把调度策略从并发实现里剥离出来。下一关模拟 JNI 的本地引用预算，观察句柄复用与溢出。",
      tests: [
        {
          name: "两个 worker",
          stdin: "2 5\n3 1 4 1 5\n",
          expected:
            "task 0: worker 0 finish 3\ntask 1: worker 1 finish 1\ntask 2: worker 1 finish 5\ntask 3: worker 0 finish 4\ntask 4: worker 0 finish 9\nworker 0: 3 tasks, busy 9\nworker 1: 2 tasks, busy 5\nmakespan: 9\n",
        },
        {
          name: "同时空闲取小编号",
          stdin: "3 4\n2 2 2 2\n",
          expected:
            "task 0: worker 0 finish 2\ntask 1: worker 1 finish 2\ntask 2: worker 2 finish 2\ntask 3: worker 0 finish 4\nworker 0: 2 tasks, busy 4\nworker 1: 1 tasks, busy 2\nworker 2: 1 tasks, busy 2\nmakespan: 4\n",
        },
        {
          name: "单 worker 串行",
          stdin: "1 3\n1 2 3\n",
          expected:
            "task 0: worker 0 finish 1\ntask 1: worker 0 finish 3\ntask 2: worker 0 finish 6\nworker 0: 3 tasks, busy 6\nmakespan: 6\n",
        },
      ],
    },
  },
  {
    id: "capstone-jni",
    trackId: "capstone",
    order: 0,
    chapter: "40 / 综合挑战",
    title: "挑战八：JNI 本地引用预算与会话句柄",
    subtitle: "给每个 Java 对象引用记账：create、use、release 与溢出统计。",
    difficulty: 3,
    minutes: 45,
    tags: ["JNI", "handle", "resource-budget", "RAII"],
    objectives: [
      "模拟 JNI 局部引用表的固定容量与生命周期",
      "实现 create/use/release 与最小空闲槽复用",
      "统计峰值、溢出、悬垂使用等关键指标",
      "理解句柄代数与 RAII 在跨语言边界的价值",
    ],
    concepts: [
      {
        type: "h",
        text: "局部引用是一张有预算的表",
      },
      {
        type: "p",
        text: "JNI 的局部引用（local reference）是 native 代码访问 Java 对象的临时凭据。调用进入 native 方法时，VM 会为 this、参数以及之后 FindClass、NewObject、GetObjectField 等调用创建引用；方法返回时，这些引用统一失效。它们不是普通指针，也没有引用计数，而是存放在当前线程的局部引用表里。Android 的默认上限通常是 512 个，表满时 VM 会直接 abort，并打印 local reference table overflow。这意味着泄漏几个引用不是“多一点内存”，而是整个进程崩溃。更麻烦的是，溢出往往发生在最难复现的路径上：某个数组恰好有一千个元素，或者某次异常分支多创建了几个临时引用。把预算当成接口契约的一部分，比事后调大上限更可靠。",
      },
      {
        type: "code",
        title: "循环里最容易泄漏",
        code: `for (int i = 0; i < n; ++i) {
    jobject item = env->GetObjectArrayElement(array, i);
    process(item);
    env->DeleteLocalRef(item);        // 每轮必须还
}

// 或者整段包一个局部帧
env->PushLocalFrame(16);
// ... 创建至多 16 个局部引用 ...
env->PopLocalFrame(nullptr);          // 一次性释放`,
      },
      {
        type: "p",
        text: "本挑战把这张表抽象成固定容量的槽位数组：create 申请一个槽，use 检查句柄是否仍然有效，release 归还槽位。为了模拟真实分配器的行为，create 总是复用编号最小的空闲槽；容量用尽时记录一次 overflow，而不是扩容。峰值记录同时存活的引用数，它回答“这个 native 方法最坏需要多大的引用预算”。release 之后再用同名句柄，记为 stale——在真实 JNI 里这对应使用已失效的局部引用，是未定义行为。名字只是本挑战的简化，真实 JNI 句柄是不透明类型，不能做算术，也不应该被序列化后跨进程使用。",
      },
      {
        type: "table",
        headers: ["引用种类", "生命周期", "创建方式", "释放"],
        rows: [
          ["局部引用", "当前 native 调用", "VM 自动或 NewLocalRef", "方法返回或 DeleteLocalRef"],
          ["全局引用", "直到显式删除", "NewGlobalRef", "DeleteGlobalRef"],
          ["弱全局引用", "不阻止 GC", "NewWeakGlobalRef", "DeleteWeakGlobalRef"],
          ["局部帧", "Push 到 Pop 之间", "PushLocalFrame", "PopLocalFrame"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "溢出不是异常，是 abort",
        text: "局部引用表满时没有可捕获的 C++ 异常，进程直接终止。因此在进入可能创建大量引用的循环前，要么确保每轮 DeleteLocalRef，要么用 PushLocalFrame 设定明确预算，并在设计阶段就把峰值算出来。如果确实无法预估，宁可把循环拆小、分批处理，也不要赌上限不会被突破。",
      },
      {
        type: "p",
        text: "槽位复用带来一个经典问题：句柄只是一个整数下标，释放后如果立刻被新对象复用，旧的整数值会“恰好”指向新对象，悬垂使用就变成静默的错误。真实句柄系统通常把句柄编码成 index + generation：每次复用槽位时递增 generation，校验时同时比较两者。这样旧句柄会稳定地失败，而不是随机命中。代价是句柄变宽、需要维护代数，但换来的是可诊断性。本挑战只用名字判定 stale，正是为了先把语义讲清楚。真实实现里还会把槽位与类型绑定，避免把 A 类的句柄当 B 类使用；类型标签可以放在句柄高位，也可以放在旁路表里。",
      },
      {
        type: "p",
        text: "跨语言边界的资源管理最好交给 RAII。写一个 ScopedLocalRef，构造时保存引用，析构时调用 DeleteLocalRef，异常路径也能正确释放；全局引用同理，只是生命周期更长。不要在 native 层缓存 JNIEnv，它只在当前线程有效；需要跨线程时先 AttachCurrentThread，用完 Detach。把这些约束封装进类型，比在代码评审里靠记忆检查可靠得多。JNI 的异常也必须检查：调用 Java 方法后若发生异常，后续 JNI 调用大多无效，应先 ExceptionCheck/ExceptionClear 再决定返回还是继续。",
      },
      {
        type: "p",
        text: "预算应该怎么定？先数清一次 native 调用里可能创建的引用：参数、类、方法返回的临时对象、循环里的数组元素。对循环使用 PushLocalFrame(16) 并在每轮 Pop，既限制峰值也便于定位泄漏。Android 还提供 CheckJNI 模式，它会在调试构建里检查引用表、数组越界和类型错误，代价是性能下降，适合在 CI 或灰度包中开启。本挑战不模拟 CheckJNI，但保留了同样的三个指标：峰值告诉你预算够不够，溢出告诉你哪里越界，stale 告诉你生命周期判断错了。真实排查时，先看峰值是否贴近上限，再看溢出前的调用序列，通常能定位到忘记释放的那一行。",
      },
      {
        type: "list",
        items: [
          "容量为 0 时 create 必须失败并计入 overflow",
          "重复 create 同名对象应报 duplicate，不能悄悄覆盖槽位",
          "release 不存在的名字输出 missing，且不改动计数",
          "release 后立刻 create 应复用最小编号的空闲槽",
          "use 已释放的名字计入 stale，不能误判为 ok",
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "全局引用解决的是“跨调用存活”的问题，但它会阻止对象被 GC，因此必须配对释放。缓存 jclass 是典型场景：第一次调用时 FindClass 得到局部引用，立刻 NewGlobalRef 转成全局，之后所有调用复用它；卸载库时 DeleteGlobalRef。弱全局引用则允许对象被回收，使用前必须用 IsSameObject(weak, nullptr) 判断是否已失效，而且判断与使用之间存在竞态，通常还要配合 Java 层的强引用。",
      },
      {
        type: "code",
        title: "用 RAII 管住局部引用",
        code: `class ScopedLocalRef {
public:
    ScopedLocalRef(JNIEnv* env, jobject ref) : env_(env), ref_(ref) {}
    ~ScopedLocalRef() {
        if (ref_ != nullptr) env_->DeleteLocalRef(ref_);
    }
    ScopedLocalRef(const ScopedLocalRef&) = delete;
    ScopedLocalRef& operator=(const ScopedLocalRef&) = delete;
    jobject get() const { return ref_; }

private:
    JNIEnv* env_;
    jobject ref_;
};`,
      },
      {
        type: "table",
        headers: ["操作", "代价", "常见错误"],
        rows: [
          ["FindClass", "可能触发类加载", "在错误的 ClassLoader 下查找失败"],
          ["NewGlobalRef", "阻止 GC，需手动释放", "忘记 DeleteGlobalRef 导致泄漏"],
          ["PushLocalFrame", "固定预算，失败可抛 OOM", "预算太小，异常路径未 Pop"],
          ["AttachCurrentThread", "绑定线程到 VM", "忘记 Detach，线程无法退出"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "JNIEnv 不是全局变量",
        text: "JNIEnv 与线程绑定，跨线程共享同一个 JNIEnv 是未定义行为。JavaVM 可以全局保存，通过 GetEnv/AttachCurrentThread 取得当前线程的 JNIEnv。把这条规则写进类型系统或线程局部存储，能避免大量偶发崩溃。",
      },
      {
        type: "p",
        text: "如果句柄表要支持并发，最直接的方案是加锁，但 create/release 会成为热点。更常见的是分片：按线程或按哈希把表拆成多个桶，每个桶独立加锁；或者使用无锁的 freelist 加原子代数。无论哪种，都要处理 ABA：槽位被释放又被重新分配时，旧句柄的代数必须变化。面试里可以进一步讨论“句柄表与 GC 如何协作”“弱引用回调如何避免死锁”，这些都比背 API 更能体现系统性。还有一个容易忽略的点：局部引用是线程局部的，不能在 A 线程创建、B 线程释放；跨线程传递对象必须先转成全局引用。把这条规则封装进句柄类型，比 code review 更可靠。线程边界是 JNI 事故的高发区。把 Attach/Detach 也封装成 RAII，能省掉一类忘记清理的 bug。",
      },
    ],
    quiz: [
      {
        q: "在一个创建 1000 个局部引用的 native 循环里，最稳妥的做法是？",
        options: [
          "等 native 方法返回时自动释放，不需要处理",
          "每轮使用完立即 DeleteLocalRef，或用 PushLocalFrame 限制预算",
          "全部改成全局引用",
          "把线程栈调大",
        ],
        answer: 1,
        explanation:
          "局部引用在方法返回时才统一释放，循环中会持续累积并触发 local reference table overflow；应逐轮释放或使用局部帧。",
      },
      {
        q: "把句柄设计成 index + generation 的主要目的是什么？",
        options: [
          "加快哈希查找",
          "检测槽位复用后的悬垂句柄",
          "减少内存占用",
          "支持多线程并行分配",
        ],
        answer: 1,
        explanation:
          "槽位复用会让旧下标指向新对象；generation 变化后，旧句柄校验失败，悬垂使用从静默错误变成可检测错误。",
      },
    ],
    interview: [
      {
        q: "局部引用和全局引用应该如何取舍？",
        a: "局部引用生命周期短、由 VM 管理，适合单次调用内的临时对象；全局引用跨调用、跨线程存活，但会阻止 GC 且必须手动删除。缓存 jclass、jmethodID 关联的对象时用全局引用，并在卸载时配对释放；能用局部引用解决的问题不要升级成全局。",
      },
      {
        q: "如果必须在 native 层长期保存 Java 对象，怎样避免泄漏？",
        a: "用 NewGlobalRef 创建强引用，并用 RAII 包装确保每条路径都 DeleteGlobalRef；容器要有上限和清理策略。若对象可被回收，改用弱全局引用并在每次使用前检查失效，同时接受“检查后仍可能被回收”的竞态，必要时由 Java 层持强引用。",
      },
    ],
    exercise: {
      title: "模拟 JNI 局部引用表",
      brief:
        "按命令维护一张固定容量的引用表：create 申请最小空闲槽，use 检查有效性，release 归还槽位；最后输出峰值、溢出、悬垂使用与存活数。",
      requirements: [
        "第一行读取 cap 容量，随后读到 EOF 执行 create/use/release 命令",
        "create 成功输出 create 名字 槽号；重名输出 duplicate，容量满输出 overflow 并计数",
        "use 存活输出 use 名字 ok，否则输出 stale 并计数",
        "release 存活输出 release 名字 槽号，否则输出 missing；释放后槽位可被复用",
        "最后输出 peak、overflow、stale、live 四行统计",
      ],
      starter: `#include <algorithm>
#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <unordered_map>
#include <vector>

int main() {
    std::string tag;
    int capacity = 0;
    std::cin >> tag >> capacity;

    std::unordered_map<std::string, int> slots;
    std::vector<std::string> names(capacity);
    std::priority_queue<int, std::vector<int>, std::greater<int>> freeSlots;
    for (int i = 0; i < capacity; ++i) freeSlots.push(i);

    int live = 0;
    int peak = 0;
    int overflow = 0;
    int stale = 0;

    std::string op;
    std::string name;
    while (std::cin >> op >> name) {
        if (op == "create") {
            // TODO: 重名、容量满、分配最小空闲槽三种分支
        } else if (op == "use") {
            // TODO: 有效输出 ok，否则输出 stale 并计数
        } else if (op == "release") {
            // TODO: 有效则归还槽位，否则输出 missing
        }
    }

    // TODO: 输出 peak、overflow、stale、live
    return 0;
}`,
      solution: `#include <algorithm>
#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <unordered_map>
#include <vector>

int main() {
    std::string tag;
    int capacity = 0;
    std::cin >> tag >> capacity;

    std::unordered_map<std::string, int> slots;
    std::vector<std::string> names(capacity);
    std::priority_queue<int, std::vector<int>, std::greater<int>> freeSlots;
    for (int i = 0; i < capacity; ++i) freeSlots.push(i);

    int live = 0;
    int peak = 0;
    int overflow = 0;
    int stale = 0;

    std::string op;
    std::string name;
    while (std::cin >> op >> name) {
        if (op == "create") {
            if (slots.find(name) != slots.end()) {
                std::cout << "duplicate " << name << '\\n';
                continue;
            }
            if (live == capacity) {
                ++overflow;
                std::cout << "overflow " << name << '\\n';
                continue;
            }

            const int slot = freeSlots.top();
            freeSlots.pop();
            slots[name] = slot;
            names[slot] = name;
            ++live;
            peak = std::max(peak, live);
            std::cout << "create " << name << ' ' << slot << '\\n';
        } else if (op == "use") {
            if (slots.find(name) != slots.end()) {
                std::cout << "use " << name << " ok\\n";
            } else {
                ++stale;
                std::cout << "use " << name << " stale\\n";
            }
        } else if (op == "release") {
            const auto it = slots.find(name);
            if (it == slots.end()) {
                std::cout << "release " << name << " missing\\n";
                continue;
            }

            const int slot = it->second;
            std::cout << "release " << name << ' ' << slot << '\\n';
            names[slot].clear();
            slots.erase(it);
            freeSlots.push(slot);
            --live;
        }
    }

    std::cout << "peak: " << peak << '\\n';
    std::cout << "overflow: " << overflow << '\\n';
    std::cout << "stale: " << stale << '\\n';
    std::cout << "live: " << live << '\\n';
    return 0;
}`,
      hint: "create 先查重名，再查 live == capacity，最后从最小堆取槽位。release 时同时清理 names 并把槽位推回堆；live 可以直接用 slots.size()。",
      success:
        "你已经能给跨语言引用记账。下一关把崩溃地址翻译成函数与内联帧，做一次离线符号化。",
      tests: [
        {
          name: "复用最小槽位",
          stdin:
            "cap 2\ncreate a\ncreate b\ncreate c\nuse a\nrelease a\ncreate d\nuse a\nrelease a\n",
          expected:
            "create a 0\ncreate b 1\noverflow c\nuse a ok\nrelease a 0\ncreate d 0\nuse a stale\nrelease a missing\npeak: 2\noverflow: 1\nstale: 1\nlive: 2\n",
        },
        {
          name: "重名与重复释放",
          stdin: "cap 1\ncreate x\ncreate x\nrelease x\nrelease x\nuse x\n",
          expected:
            "create x 0\nduplicate x\nrelease x 0\nrelease x missing\nuse x stale\npeak: 1\noverflow: 0\nstale: 1\nlive: 0\n",
        },
        {
          name: "零容量",
          stdin: "cap 0\ncreate a\nuse a\n",
          expected: "overflow a\nuse a stale\npeak: 0\noverflow: 1\nstale: 1\nlive: 0\n",
        },
      ],
    },
  },
  {
    id: "capstone-debug",
    trackId: "capstone",
    order: 0,
    chapter: "41 / 综合挑战",
    title: "挑战九：崩溃栈符号化",
    subtitle: "把一串十六进制地址翻译成函数、偏移与内联帧。",
    difficulty: 3,
    minutes: 45,
    tags: ["debug", "symbolization", "DWARF", "address"],
    objectives: [
      "用半开区间把地址映射到函数与字节偏移",
      "按区间包含关系还原内联调用链",
      "处理未知地址、区间端点与别名符号",
      "理解 PIE/ASLR 对符号化的影响",
    ],
    concepts: [
      {
        type: "h",
        text: "崩溃日志里只有地址",
      },
      {
        type: "p",
        text: "Native 崩溃时，系统通常只能给出寄存器快照和一串返回地址。要把它们变成可读的函数名，需要两样东西：模块的符号表（每个函数的起始地址与大小）和可选的 DWARF 调试信息（行号、内联展开、变量位置）。符号化的本质是一次区间查询：地址落在哪个 [start, end) 区间里，就用该函数名加“地址减起始地址”的偏移表示。偏移很重要，因为函数名只说明“大概在哪”，偏移才能对应到具体指令。这段偏移通常写成 +0x… 的形式。如果没有符号表，地址只是一串数字；如果没有调试信息，至少还能知道函数名和偏移，这已经能覆盖大部分“哪个模块、哪个函数”的定位需求。",
      },
      {
        type: "code",
        title: "一次区间查询与内联排序",
        code: `struct Symbol {
    std::string name;
    std::uint64_t start = 0;
    std::uint64_t end = 0;
};

std::vector<const Symbol*> hits;
for (const Symbol& s : symbols) {
    if (address >= s.start && address < s.end) hits.push_back(&s);
}

// 区间越窄，越可能是被内联进外层的函数
std::sort(hits.begin(), hits.end(), [](const Symbol* a, const Symbol* b) {
    return (a->end - a->start) < (b->end - b->start);
});`,
      },
      {
        type: "p",
        text: "内联让一个地址对应多个帧。编译器把 tick 内联进 work，再把 work 内联进 main 之后，0x400025 同时落在三个函数的地址范围内。真实调试信息用 DW_TAG_inlined_subroutine 记录这些嵌套区间，符号化工具会从最内层开始，依次输出 tick、work、main。用“区间越窄越内层”来排序，是对这个结构的简化模拟：外层函数覆盖的地址范围必然更宽，内层函数是它的子区间。若两个区间等宽且都命中，说明存在别名或区间重叠，需要额外的确定性规则。真实工具还会用 DWARF 的调用文件与行号补充“从哪个内联点进入”，本挑战只保留函数名与偏移这一层。",
      },
      {
        type: "table",
        headers: ["工具", "平台", "输入", "说明"],
        rows: [
          ["addr2line", "GNU/LLVM", "可执行文件 + 地址", "输出文件:行号，支持 -f -i"],
          ["llvm-symbolizer", "LLVM", "对象文件 + 地址", "内联帧友好，可批量"],
          ["atos", "Apple", "dSYM + 加载地址", "需要正确的 slide"],
          ["ndk-stack", "Android", "符号目录 + tombstone", "按 ABI 自动匹配"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "区间是半开的",
        text: "函数覆盖 [start, end)，地址恰好等于 end 时不属于该函数。很多崩溃栈在返回地址上会加一或减一，就是为了避开调用指令后一字节落在下一个函数里的边界情况。题目统一按半开区间处理，不做 ±1 修正。",
      },
      {
        type: "p",
        text: "偏移用十六进制输出，且不带前导零：0x5 比 0x00000005 更容易读，也避免不同工具格式不一致。未知地址统一输出 ?? +0x0，而不是让程序崩溃或打印未初始化的名字。符号名本身可能包含命名空间、模板参数和参数类型（mangled name 经过 demangle 之后），本挑战只处理简单标识符，把重点放在区间与顺序上。输出格式也要稳定：同一地址在不同平台上应产生同样的文本，方便脚本聚合和去重；本挑战固定小写十六进制、固定箭头与加号，就是为了让结果可以直接 diff。",
      },
      {
        type: "p",
        text: "复杂度取决于查询方式。对每个地址线性扫描 m 个符号是 O(mq)，在几十个符号、几十个地址的崩溃栈上完全够用；真实符号化器会把区间按起点排序，二分找到最后一个 start <= addr 的符号，再在可能重叠的区间里回溯，平均 O(log m + k)。如果地址很多，还可以批量排序后做扫描线。实现选择应当由数据规模决定，而不是一上来就写最复杂的结构。对本挑战的数据规模，线性扫描更不容易写错。",
      },
      {
        type: "p",
        text: "符号化服务还需要处理“同名不同版本”的问题：同一个函数在两次发布里地址完全不同。Build ID（ELF 的 .note.gnu.build-id、Mach-O 的 UUID）是唯一定位符号文件的键，不能用文件名或版本号代替。线上采集时把 Build ID 与相对地址一起上报，服务端就能在符号仓库里精确匹配；匹配不到时宁可显示 ??，也不要猜一个函数名。另一个实践是保留“未剥离但未公开”的符号包，只在内网使用；对外发布的二进制仍然 strip，减少体积与信息泄露。符号包按版本归档，和制品一起做生命周期管理，否则半年后出现崩溃就无从查起。",
      },
      {
        type: "list",
        items: [
          "地址等于 start 时应命中，偏移为 0",
          "地址等于 end 时不应命中",
          "地址落在所有区间之外时输出 ?? +0x0",
          "嵌套区间应按由内到外的顺序输出",
          "两个符号区间完全相同时，用名字字典序打破平局",
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "现代可执行文件大多是 PIE，运行时会被 ASLR 随机加载。崩溃日志里的地址是运行时虚拟地址，而符号表里记录的是链接时地址；两者相差一个模块加载基址（slide）。所以符号化前必须先减去基址，否则会查到完全错误的函数。Android 上可以从 /proc/self/maps 或 tombstone 里拿到基址，iOS 上要看 __TEXT 段的加载地址，桌面 Linux 则常用 dladdr 或 /proc/pid/maps。把“相对地址 + Build ID”上报，比上报绝对地址更可靠。",
      },
      {
        type: "code",
        title: "命令行符号化的最小流程",
        code: `# 1. 找到模块加载基址（示例：0x7f3a40000000）
# 2. 运行时地址减去基址，得到链接时地址
# 3. 交给 addr2line，-f 输出函数，-i 展开内联帧
addr2line -e app -f -i -C 0x1234

# 4. 没有调试信息时，至少可以看符号表范围
nm -C -S --defined-only app | sort`,
      },
      {
        type: "table",
        headers: ["现场", "可用信息", "符号化能力"],
        rows: [
          ["带 DWARF 的未剥离二进制", "符号表 + 行号 + 内联", "函数、文件行、内联链"],
          ["仅符号表（stripped 但保留 symtab）", "函数名与范围", "函数 + 偏移"],
          ["完全 stripped", "只有导出符号", "可能只剩 ??，需符号服务器"],
          ["Release 优化 + 内联", "DWARF 仍在", "需要 -i 才能看到内联帧"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "尾调用会改写栈的形状",
        text: "编译器做尾调用优化后，被调用函数会复用当前栈帧，崩溃栈里可能看不到逻辑上的调用者。这不是符号化错误，而是优化改变了可观察的调用链。排查时可以用 -fno-omit-frame-pointer 或关闭特定优化做对照构建。",
      },
      {
        type: "p",
        text: "如果要把符号化做成在线服务，协议通常只传模块标识（Build ID 或 UUID）、相对地址和架构，服务端按版本找到对应的符号文件，查询后缓存结果。这样既避免上传整个二进制，也能处理多版本共存。面试里可以继续追问：符号文件与二进制版本不匹配会怎样（地址全错）、如何处理缺失的 Build ID（回退到文件名加哈希）、以及如何保护符号文件里的源码路径隐私。最后别忘了验证：拿一个已知函数地址跑一遍，确认输出的函数名与偏移符合预期；符号化工具本身也会出错，尤其是版本不匹配或架构选错时。符号文件缺失时，先确认构建产物是否被 strip，再检查符号仓库的上传流水线。",
      },
    ],
    quiz: [
      {
        q: "符号区间为 [0x1000, 0x1010)，查询地址 0x1010 的结果是什么？",
        options: ["命中，偏移 0x10", "命中，偏移 0", "不命中", "取决于对齐方式"],
        answer: 2,
        explanation:
          "区间是半开的，end 本身不属于该函数；0x1010 应继续查找下一个区间或输出未知。",
      },
      {
        q: "在 PIE 可执行文件上做符号化，为什么通常要先减去模块加载基址？",
        options: [
          "地址被加密了",
          "运行时地址等于加载基址加链接时地址，符号表记录的是后者",
          "符号表按页存储，需要页对齐",
          "减去基址可以提高缓存命中率",
        ],
        answer: 1,
        explanation:
          "ASLR 让模块被加载到随机基址，崩溃地址是运行时虚拟地址；符号表里的区间是链接时地址，必须换算到同一坐标系。",
      },
    ],
    interview: [
      {
        q: "只有 stripped 的二进制时，还能做符号化吗？",
        a: "通常拿不到函数名与内联信息，但仍可通过 Build ID 从符号服务器取回对应的 dSYM/符号包；若连符号包都没有，只能依赖导出符号表，很多地址会显示为 ??。因此发布流程应保留每个 Build ID 对应的符号文件，而不是依赖线上二进制本身。",
      },
      {
        q: "如何把符号化实现成一个可扩展的在线服务？",
        a: "客户端只上报模块 Build ID、架构和相对地址，服务端按版本定位符号文件，用按起点排序的区间索引做二分查询，并缓存热点结果。关键点是版本匹配与缺失回退：Build ID 对不上时宁可报未知，也不要返回错误函数名。",
      },
    ],
    exercise: {
      title: "地址区间符号化",
      brief:
        "读取若干函数区间与若干崩溃地址，对每个地址输出由内到外的函数帧与十六进制偏移；未命中输出 ??。",
      requirements: [
        "第一行读取符号数 m，随后 m 行读取 name start end（十六进制）",
        "读取查询数 q，随后 q 行读取十六进制地址",
        "命中条件为 start <= addr < end，偏移为 addr - start",
        "同一地址可能有多个命中，按区间长度升序输出；长度相同按 start 降序、再按名字升序",
        "每帧输出 0x地址 -> 名字 +0x偏移，全部小写十六进制且无前导零；无命中输出 ?? +0x0",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Symbol {
    std::string name;
    std::uint64_t start = 0;
    std::uint64_t end = 0;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

std::string toHex(std::uint64_t value) {
    std::ostringstream out;
    out << std::hex << std::nouppercase << value;
    return out.str();
}

int main() {
    int m = 0;
    std::cin >> m;
    std::vector<Symbol> symbols(m);
    for (Symbol& s : symbols) {
        std::string start;
        std::string end;
        std::cin >> s.name >> start >> end;
        s.start = parseHex(start);
        s.end = parseHex(end);
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string addrText;
        std::cin >> addrText;
        // TODO: 查找所有命中区间，按内层优先排序并输出
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Symbol {
    std::string name;
    std::uint64_t start = 0;
    std::uint64_t end = 0;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

std::string toHex(std::uint64_t value) {
    std::ostringstream out;
    out << std::hex << std::nouppercase << value;
    return out.str();
}

int main() {
    int m = 0;
    std::cin >> m;
    std::vector<Symbol> symbols(m);
    for (Symbol& s : symbols) {
        std::string start;
        std::string end;
        std::cin >> s.name >> start >> end;
        s.start = parseHex(start);
        s.end = parseHex(end);
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string addrText;
        std::cin >> addrText;
        const std::uint64_t address = parseHex(addrText);

        std::vector<const Symbol*> hits;
        for (const Symbol& s : symbols) {
            if (address >= s.start && address < s.end) hits.push_back(&s);
        }

        std::sort(hits.begin(), hits.end(), [](const Symbol* a, const Symbol* b) {
            const std::uint64_t sizeA = a->end - a->start;
            const std::uint64_t sizeB = b->end - b->start;
            if (sizeA != sizeB) return sizeA < sizeB;
            if (a->start != b->start) return a->start > b->start;
            return a->name < b->name;
        });

        if (hits.empty()) {
            std::cout << "0x" << toHex(address) << " -> ?? +0x0\\n";
            continue;
        }

        for (const Symbol* s : hits) {
            std::cout << "0x" << toHex(address) << " -> " << s->name
                      << " +0x" << toHex(address - s->start) << '\\n';
        }
    }
    return 0;
}`,
      hint: "先按半开区间收集命中，再按区间长度升序排序；同长度时 start 大的更内层，最后用名字兜底。偏移可能为 0，输出 +0x0。",
      success:
        "你已经能把地址翻译成可读帧。下一关离开整数世界，处理浮点 softmax 的溢出、下溢与 Top-K。",
      tests: [
        {
          name: "三层内联与未知地址",
          stdin:
            "3\nmain 0x400000 0x400100\nwork 0x400010 0x400060\ntick 0x400020 0x400030\n4\n0x400025\n0x400030\n0x400080\n0x500000\n",
          expected:
            "0x400025 -> tick +0x5\n0x400025 -> work +0x15\n0x400025 -> main +0x25\n0x400030 -> work +0x20\n0x400030 -> main +0x30\n0x400080 -> main +0x80\n0x500000 -> ?? +0x0\n",
        },
        {
          name: "半开区间边界",
          stdin: "1\nonly 0x10 0x20\n2\n0x10\n0x20\n",
          expected: "0x10 -> only +0x0\n0x20 -> ?? +0x0\n",
        },
        {
          name: "同区间别名按名字排序",
          stdin:
            "2\nbeta 0x2000 0x2010\nalpha 0x2000 0x2010\n1\n0x2008\n",
          expected: "0x2008 -> alpha +0x8\n0x2008 -> beta +0x8\n",
        },
      ],
    },
  },
  {
    id: "capstone-softmax",
    trackId: "capstone",
    order: 0,
    chapter: "42 / 综合挑战",
    title: "挑战十：数值稳定 Softmax 与 Top-K",
    subtitle: "减掉最大值、用 FP32 算概率，再选出最可能的 K 个类别。",
    difficulty: 3,
    minutes: 45,
    tags: ["softmax", "floating-point", "top-k", "numerics"],
    objectives: [
      "推导并实现数值稳定的 softmax",
      "解释减最大值为什么不改变结果",
      "在 FP32 下处理上溢、下溢与累加误差",
      "实现带确定平局规则的 Top-K 选择",
    ],
    concepts: [
      {
        type: "h",
        text: "把分数变成概率",
      },
      {
        type: "p",
        text: "分类模型的最后一层通常输出 logits，也就是未归一化的实数分数。Softmax 把它们变成概率：p_i = exp(x_i) / Σ exp(x_j)。指数保证所有输出为正，归一化保证总和为 1，于是可以解释成“属于第 i 类的置信度”。它也是交叉熵、知识蒸馏和采样策略的基础。问题在于，这个定义在浮点世界里非常脆弱：logits 稍大一点，exp 就会上溢成 inf；稍小一点，又会下溢成 0。更准确地说，FP32 能安全表示的指数范围大约是 exp(-87) 到 exp(88)，超出就进入次正规数或 0；logits 的量级只要接近 90 就会出问题，而模型在温度很低或 logit 未经归一化时完全可能达到这个范围，因此稳定实现不是可选的优化，而是正确性的前提。",
      },
      {
        type: "p",
        text: "解决办法是分子分母同时乘以 exp(-m)，其中 m 是 logits 的最大值：p_i = exp(x_i - m) / Σ exp(x_j - m)。这是恒等变形，数学结果完全不变；但最大项变成 exp(0)=1，其余项都小于等于 1，指数不会再上溢，分母也至少为 1，不会出现 0/0。每一步都先减最大值，是数值计算里“把量级搬到安全区”的典型手法。减完之后指数都落在负半轴，这是所有稳定实现共同的起点，也是面试里最值得先讲清楚的一步。这个变换还有一个副产品：最大项的概率至少是 1/n，因此即使其他项全部下溢，归一化仍然有意义。注意是“减去最大值”而不是“减去均值”，均值可能让最大项仍然很大，无法保证安全。",
      },
      {
        type: "code",
        title: "稳定版 softmax",
        code: `const float m = *std::max_element(logits.begin(), logits.end());

std::vector<float> probs(n);
double sum = 0.0;
for (int i = 0; i < n; ++i) {
    probs[i] = std::exp(logits[i] - m);  // 参数 <= 0
    sum += probs[i];
}
for (float& p : probs) p = static_cast<float>(p / sum);`,
      },
      {
        type: "table",
        headers: ["输入", "不减 max 的直接实现", "稳定实现"],
        rows: [
          ["[1000, 999]", "inf/inf → NaN", "0.731059 / 0.268941"],
          ["[0, 0, 0, 0]", "0.25 均匀", "0.25 均匀"],
          ["[10000, -10000]", "上溢/下溢混杂", "1.0 / 0.0"],
          ["[-1000, -1001]", "下溢成全 0，0/0", "0.731059 / 0.268941"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "概率下溢为 0 是合理的",
        text: "当某个 logit 远低于最大值时，exp 下溢成 0，输出概率就是 0。这不是 bug，而是 FP32 动态范围的真实限制。若后续要算对数概率，应使用 log_softmax 的稳定形式，而不是 log(softmax)，否则会得到 -inf。同理，如果要比较两个极小概率的比值，应先在对数域相减，而不是先算两个 0 再相除。",
      },
      {
        type: "p",
        text: "Top-K 是在概率向量上再选前 K 个。最直接的做法是对 (概率, 下标) 排序，O(n log n)；n 是类别数，通常几百到几万，排序完全可接受。若要更低延迟，可以用大小为 K 的小顶堆，O(n log k)；或者用 quickselect 做平均 O(n) 的选择，再对选出的 K 个排序。无论哪种，平局规则都必须写死：概率相同时取下标更小者，结果才可复现。浮点比较不要用容差把不同概率误判为相等，除非业务明确接受。另一个边界是 K=0：应输出空集合而不是崩溃；K 大于 n 时输出全部，顺序仍要稳定。对浮点排序来说，NaN 的处理也要提前定义；本挑战假设输入都是有限值。",
      },
      {
        type: "p",
        text: "FP32 的累加误差值得单独说明。每个 exp 结果都有约 1e-7 的相对误差，求和顺序不同会让最后几位漂移；类别很多时，误差按 O(nε) 增长。可以用 double 累加、分块求和（ pairwise/Kahan）来降低误差，但在端侧推理里，FP32 向量指令的吞吐更重要，通常接受这点误差。测试时不要断言“概率和恰好等于 1.000000”，而应断言它与 1 的差小于容差；本挑战输出六位小数，是为了让结果可读且可比较。若用 -ffast-math，编译器可能假设没有 NaN/Inf 并重排运算，测试基线会随之变化，发布构建与调试构建要用同一组编译选项。如果换用 double 重算，最好只作为诊断步骤，不要悄悄改变线上行为。",
      },
      {
        type: "p",
        text: "Top-K 之外，采样策略也建立在 softmax 上。温度缩放改变分布的陡峭程度；top-p（nucleus）先按概率排序、取累计和刚超过 p 的最小集合，再在这个集合里重新归一化采样。它们都要求概率计算稳定，否则一个 NaN 会污染整个候选集合。工程上还要处理“所有概率都为 0”的退化情况，通常回退到均匀分布或直接报错。另一个常见需求是批量 softmax：一个 batch 里每行独立归一化。实现时按行遍历，避免跨行依赖；如果矩阵很大，按行分块能让缓存更友好。无论批量还是一行，减最大值的步骤都不能省。",
      },
      {
        type: "list",
        items: [
          "所有 logits 相等时，概率应均匀分布",
          "只有一个类别时，概率必须是 1",
          "logits 含 10000 与 -10000 时不能出现 NaN",
          "Top-K 的 K 大于 n 时应输出全部类别",
          "概率并列时下标更小的排在前面",
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "把 softmax 和交叉熵放在一起看，会发现很多实现直接计算 log_softmax：log p_i = (x_i - m) - log Σ exp(x_j - m)。这样既避免了先归一化再取对数的下溢，也让梯度形式更简洁（∂L/∂x_i = p_i - y_i）。如果你在面试里被问“为什么训练框架不直接算 softmax 再取 log”，答案就在数值范围：概率可能小到 1e-40，取对数后仍然可表示，但先存成 FP32 概率就已经损失精度了。这也解释了为什么很多推理引擎直接暴露 logits 而不是概率。",
      },
      {
        type: "code",
        title: "在线 softmax：一次遍历更新最大值与和",
        code: `float m = -INFINITY;
double s = 0.0;
for (float x : logits) {
    const float newM = std::max(m, x);
    s = s * std::exp(m - newM) + std::exp(x - newM);
    m = newM;
}
// 最终 p_i = exp(x_i - m) / s`,
      },
      {
        type: "table",
        headers: ["场景", "风险", "对策"],
        rows: [
          ["logits 很大", "exp 上溢成 inf", "减最大值"],
          ["logits 很负且集中", "分母下溢为 0", "减最大值后最大项为 1"],
          ["类别极多", "累加误差、速度慢", "double/分块累加、向量化"],
          ["需要对数概率", "log(0) = -inf", "直接算 log_softmax"],
          ["需要采样", "Top-K 之外的长尾", "温度、top-p、Gumbel"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "温度只是缩放 logits",
        text: "带温度的 softmax 是 softmax(x / T)。T > 1 让分布更平，T < 1 让它更尖。数值稳定的做法不变：先除以 T，再减最大值。温度不会改变 Top-1，但会改变 Top-K 的概率与采样多样性。",
      },
      {
        type: "p",
        text: "如果只要 Top-K 而不需要全部概率，可以用一次遍历维护大小为 K 的小顶堆：堆未满就插入，堆满后只有大于堆顶的元素才替换。复杂度 O(n log k)，额外空间 O(k)。但要注意，这样得到的是 K 个最大值，不一定带有归一化概率；如果输出要求概率，仍需先算分母。工程上常见的组合是：先求 max 与 sum（一次遍历），再求 Top-K（第二次遍历），把两次访存的代价控制在可接受范围内。如果只要 Top-1，甚至不必算分母：比较 exp(x_i - m) 与比较 x_i 等价，因为 exp 单调。但一旦需要概率、阈值或 Top-K 之间的相对大小，就必须归一化。",
      },
    ],
    quiz: [
      {
        q: "计算 softmax 前减去 logits 的最大值，最直接的作用是什么？",
        options: [
          "保证概率之和为 1",
          "防止 exp 上溢，同时不改变数学结果",
          "让排序更快",
          "减少内存占用",
        ],
        answer: 1,
        explanation:
          "分子分母同乘 exp(-max) 是恒等变形；最大项变成 exp(0)=1，其余项不超过 1，从而避免 exp 溢出。",
      },
      {
        q: "logits 为 [1000, 999]，如果不减最大值直接计算 exp 再归一化，最可能得到什么？",
        options: [
          "正确的 0.731059 / 0.268941",
          "inf / inf，结果为 NaN",
          "两个概率都为 0",
          "编译错误",
        ],
        answer: 1,
        explanation:
          "exp(1000) 超出 FP32 范围变成 inf，分子分母都是 inf，除法得到 NaN；减最大值后指数参数为 0 与 -1，结果正常。",
      },
    ],
    interview: [
      {
        q: "FP32 softmax 的主要误差来源有哪些？",
        a: "exp 的近似误差、求和顺序带来的累加误差、以及除法与最终舍入。减最大值只解决上溢，不解决精度；类别很多时可用 double 或分块累加降低误差。若下游需要对数概率，直接算 log_softmax 比先算概率再取对数更稳。",
      },
      {
        q: "如何在不排序全部类别的情况下得到 Top-K？",
        a: "维护大小为 K 的小顶堆，遍历一次，只有大于堆顶才替换，复杂度 O(n log k)；或者用 quickselect 在平均 O(n) 内选出第 K 大，再对 K 个元素排序。若还要求输出概率，需要先求 max 与 sum，再做选择。",
      },
    ],
    exercise: {
      title: "稳定 Softmax 与 Top-K",
      brief:
        "读取 n 个 FP32 logits 与 K，先做减最大值的稳定 softmax，再按概率降序、下标升序输出 Top-K 与概率总和。",
      requirements: [
        "第一行读取 n 与 k，第二行读取 n 个浮点 logits",
        "使用减最大值的稳定公式计算概率，所有中间量用 float 或 double 明确声明",
        "第一行输出 probs: 后跟 n 个概率，固定六位小数、空格分隔",
        "随后输出 K 行 top 序号: 类别下标 概率，序号从 1 开始；k 大于 n 时输出 n 行",
        "最后输出 sum: 概率总和，固定六位小数",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <vector>

int main() {
    int n = 0;
    int k = 0;
    std::cin >> n >> k;

    std::vector<float> logits(n);
    for (float& value : logits) std::cin >> value;

    // TODO: 求最大值，减最大值后计算 exp 与总和
    // TODO: 归一化得到概率
    // TODO: 按概率降序、下标升序排序并输出 Top-K
    // TODO: 输出 probs、top 行与 sum
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <iomanip>
#include <iostream>
#include <numeric>
#include <vector>

int main() {
    int n = 0;
    int k = 0;
    std::cin >> n >> k;

    std::vector<float> logits(n);
    for (float& value : logits) std::cin >> value;

    const float maxLogit = *std::max_element(logits.begin(), logits.end());

    std::vector<float> probs(n);
    double sum = 0.0;
    for (int i = 0; i < n; ++i) {
        probs[i] = std::exp(logits[i] - maxLogit);
        sum += probs[i];
    }
    for (float& p : probs) p = static_cast<float>(p / sum);

    std::vector<int> order(n);
    std::iota(order.begin(), order.end(), 0);
    std::sort(order.begin(), order.end(), [&](int a, int b) {
        if (probs[a] != probs[b]) return probs[a] > probs[b];
        return a < b;
    });

    std::cout << std::fixed << std::setprecision(6);
    std::cout << "probs:";
    for (float p : probs) std::cout << ' ' << p;
    std::cout << '\\n';

    const int limit = std::min(k, n);
    for (int r = 0; r < limit; ++r) {
        const int index = order[r];
        std::cout << "top " << (r + 1) << ": " << index << ' ' << probs[index] << '\\n';
    }

    double total = 0.0;
    for (float p : probs) total += p;
    std::cout << "sum: " << total << '\\n';
    return 0;
}`,
      hint: "先减最大值再 exp，避免上溢；排序比较器先比概率降序，再比下标升序。输出使用 fixed 与 setprecision(6)。",
      success:
        "你已经处理了浮点概率的稳定性与选择问题。下一关回到整数世界，执行一张带拓扑排序的计算图。",
      tests: [
        {
          name: "均匀分布与平局",
          stdin: "4 2\n1000 1000 1000 1000\n",
          expected:
            "probs: 0.250000 0.250000 0.250000 0.250000\ntop 1: 0 0.250000\ntop 2: 1 0.250000\nsum: 1.000000\n",
        },
        {
          name: "单类别",
          stdin: "1 1\n-5\n",
          expected: "probs: 1.000000\ntop 1: 0 1.000000\nsum: 1.000000\n",
        },
        {
          name: "极端量级",
          stdin: "3 3\n10000 -10000 0\n",
          expected:
            "probs: 1.000000 0.000000 0.000000\ntop 1: 0 1.000000\ntop 2: 1 0.000000\ntop 3: 2 0.000000\nsum: 1.000000\n",
        },
      ],
    },
  },
  {
    id: "capstone-graph",
    trackId: "capstone",
    order: 0,
    chapter: "43 / 综合挑战",
    title: "挑战十一：迷你计算图执行器",
    subtitle: "用拓扑排序把 CONST、ADD、MUL 节点按依赖顺序求值。",
    difficulty: 3,
    minutes: 50,
    tags: ["graph", "topological-sort", "DAG", "executor"],
    objectives: [
      "把计算图表示为邻接表与入度",
      "用 Kahn 算法生成确定的拓扑序",
      "检测环并区分“未执行”与“执行失败”",
      "在拓扑序上完成常量求值与结果校验",
    ],
    concepts: [
      {
        type: "h",
        text: "图执行器只做两件事",
      },
      {
        type: "p",
        text: "深度学习框架在运行前会把算子连成一张有向图：节点是算子，边表示数据依赖。执行器要做的事可以概括为“按依赖顺序调用每个节点，把输出交给下游”。只要图是无环的，就存在至少一个拓扑序；在这个顺序上，每个节点被求值时，它的所有输入都已经算好。常量节点没有输入，是天然的起点；ADD 与 MUL 各需要两个输入。真实框架还要处理形状推断、内存分配、设备放置和算子融合，但骨架就是这个拓扑排序加逐节点求值。",
      },
      {
        type: "code",
        title: "Kahn 算法的骨架",
        code: `std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
for (int i = 0; i < n; ++i)
    if (indegree[i] == 0) ready.push(i);

std::vector<int> order;
while (!ready.empty()) {
    int u = ready.top(); ready.pop();
    order.push_back(u);
    for (int v : children[u])
        if (--indegree[v] == 0) ready.push(v);
}

if (static_cast<int>(order.size()) != n) {
    // 剩下的节点都在环里或依赖环
}`,
      },
      {
        type: "p",
        text: "拓扑序通常不唯一。三个互不依赖的常量可以以任意顺序求值，结果都一样。但“结果一样”不等于“执行过程可以随便”。如果输出要逐行比对，或者要做确定性的性能分析，就必须固定一个顺序。本挑战用最小堆，每次从入度为零的节点里取编号最小的那个，于是同一个图永远得到同一个序列。这个规则简单、可解释，也避免了依赖哈希表遍历顺序这种隐蔽的不确定性。如果业务要求“同样输入产生同样日志”，这个规则还要写进文档与测试，而不是依赖实现细节。",
      },
      {
        type: "table",
        headers: ["节点", "输入", "求值规则", "备注"],
        rows: [
          ["CONST v", "无", "value = v", "拓扑起点，可并行"],
          ["ADD a b", "节点 a、b", "value = value[a] + value[b]", "两输入都完成后才能算"],
          ["MUL a b", "节点 a、b", "value = value[a] * value[b]", "注意 long long 溢出"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "有环时不能“算到哪算哪”",
        text: "如果图里有环，Kahn 算法最终只能弹出所有不依赖环的节点，处理数量小于 n。此时必须明确报错，而不是给环内节点填默认值继续跑。静默的默认值会让模型输出看似正常、实则错误的结果，比直接失败更难排查。如果业务允许部分执行，也应把未执行的节点标记出来，而不是输出半张图的结果。",
      },
      {
        type: "p",
        text: "复杂度是 O(V + E log V)：每条边让入度减一次，每个节点进出堆一次，堆操作是 log V。若使用普通队列，复杂度降到 O(V+E)，但顺序依赖插入顺序；若用 DFS 后序反转，也能得到拓扑序，且常数更小，但递归深度受图深度限制。求值本身是 O(V)，每个节点只算一次。数值上要用 64 位整数，因为乘法链增长很快；如果业务允许溢出，也要在文档里写清楚是回绕还是饱和，不能依赖未定义行为。",
      },
      {
        type: "p",
        text: "真实框架还会在这张图上做常量折叠、死代码消除和算子融合。常量折叠是在编译期把“输入全是常量”的节点直接算掉，减少运行时工作；死代码消除是从输出反向标记可达节点，删掉无用分支；融合是把相邻的逐元素算子合成一个 kernel，减少中间张量与访存。三者都依赖同一件事：正确理解依赖关系。把迷你执行器写对，是理解这些优化的前提。把这三步分开实现，也便于逐项对拍。真实框架的优化顺序通常是先常量折叠、再融合、最后做内存规划；这条经验同样适用于任何“先并行化再说”的重构。",
      },
      {
        type: "p",
        text: "执行器并不总是串行。没有依赖的节点可以并行，调度器可以把就绪队列分给多个 worker；这时要保证每个节点的前驱全部完成，通常用原子计数或事件通知。并行会带来新的问题：某个分支失败时如何取消其他分支、如何避免死锁、如何让日志仍然按拓扑序可读。最稳妥的做法是先把串行版本和参考结果跑通，再逐层引入并行，并用确定性回放验证。",
      },
      {
        type: "list",
        items: [
          "单节点 CONST 应输出 order 0、对应值与 result",
          "菱形依赖中，节点必须等两个前驱都完成",
          "互不依赖的节点按小编号优先，保证顺序可复现",
          "自环与多节点环都必须输出 cycle",
          "n=0 时不应访问越界，输出空的 order 与 values",
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "Kahn 与 DFS 是拓扑排序的两条常见路线。Kahn 从入度为零的节点出发，天然适合“边生成边执行”，也容易检测环：处理数量不足 n 就说明剩下的节点互相依赖。这个判据比“看有没有回边”更直接，也不依赖遍历方式。DFS 则沿着出边深入，在回溯时把节点加入结果，最后反转；它不需要显式维护入度，但如果图很深，递归会耗尽栈。工程上，执行器更常用 Kahn，因为它可以在每个节点就绪时立刻调度，适合与线程池结合；编译器做依赖分析时更常用 DFS，因为可以顺手记录时间戳和强连通分量。两种算法都能正确工作，选择取决于你要的是“可调度”还是“可分析”。",
      },
      {
        type: "code",
        title: "在拓扑序上求值",
        code: `for (int node : order) {
    if (op[node] == Op::Const) {
        value[node] = constant[node];
    } else if (op[node] == Op::Add) {
        value[node] = value[left[node]] + value[right[node]];
    } else {
        value[node] = value[left[node]] * value[right[node]];
    }
}`,
      },
      {
        type: "table",
        headers: ["方法", "复杂度", "优点", "缺点"],
        rows: [
          ["Kahn + 队列", "O(V+E)", "易检测环、可就绪即调度", "需要入度数组"],
          ["Kahn + 最小堆", "O(V+E log V)", "顺序确定、可复现", "多一层堆开销"],
          ["DFS 后序反转", "O(V+E)", "代码短、常数小", "递归深度风险、顺序依赖遍历"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把哈希表的遍历顺序当成拓扑序",
        text: "用 unordered_map 存节点、再遍历它来“找起点”，顺序在不同标准库和不同运行之间都可能变化。调度、日志和测试都应当基于显式排序的容器，否则问题会在换编译器或换机器时才暴露。",
      },
      {
        type: "p",
        text: "当图变大，执行器还要考虑内存。最朴素的做法是给每个节点分配一块输出，生命周期一直持续到图结束，峰值内存等于所有张量之和。更好的做法是做生命周期分析：记录每个张量的首次使用与最后使用，在最后一次使用后立即回收，或者复用同一块 workspace。这与前面 arena 挑战的思路一致——先算出峰值，再决定池子多大。若还要多线程执行，就必须保证就绪队列的并发安全，并处理某个线程失败时如何取消其余分支。",
      },
    ],
    quiz: [
      {
        q: "用 Kahn 算法处理一个有环图，最终会发生什么？",
        options: [
          "仍然输出全部节点",
          "只输出入度能降到 0 的节点，处理数量小于 n",
          "程序一定崩溃",
          "随机输出一部分节点",
        ],
        answer: 1,
        explanation:
          "环内节点的入度永远无法降到 0，队列耗尽时处理数量小于 n；应据此报告 cycle。",
      },
      {
        q: "本挑战用最小堆而不是普通队列选取就绪节点，主要目的是什么？",
        options: [
          "降低时间复杂度",
          "让拓扑序由输入唯一决定，便于复现与比对",
          "自动检测环",
          "减少内存占用",
        ],
        answer: 1,
        explanation:
          "最小堆按节点编号打破平局，同一个图总是得到同一个序列；普通队列的顺序依赖入队历史。",
      },
    ],
    interview: [
      {
        q: "如果计算图非常深，递归 DFS 有什么风险？如何规避？",
        a: "每一层递归都占调用栈，深度上万时可能栈溢出。可以改成显式栈的迭代 DFS，或者直接用 Kahn 算法；Kahn 只依赖入度数组和队列，内存与图规模线性相关，不受调用栈限制。",
      },
      {
        q: "如何在计算图上做常量折叠与死代码消除？",
        a: "先按拓扑序求值并标记常量节点，把输入全为常量的节点替换成 CONST；再从输出节点反向遍历标记可达节点，删除不可达分支。注意带副作用的算子（如打印、随机数）不能因为“结果没人用”就删除。",
      },
    ],
    exercise: {
      title: "执行迷你计算图",
      brief:
        "读取 n 个节点（CONST/ADD/MUL），按最小堆拓扑排序求值，输出执行顺序、各节点值与最后一个节点的结果；有环则输出 cycle。",
      requirements: [
        "第一行读取节点数 n，随后 n 行读取节点，节点编号为 0 到 n-1",
        "CONST v 读取一个整数；ADD a b 与 MUL a b 读取两个前驱节点编号",
        "按 Kahn 算法求拓扑序，就绪节点用最小堆，编号小者优先",
        "输出 order: 后跟拓扑序，values: 后跟按编号排列的节点值",
        "最后输出 result: 第 n-1 个节点的值；若存在环只输出 cycle",
      ],
      starter: `#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::string> op(n);
    std::vector<long long> constant(n, 0);
    std::vector<int> left(n, -1);
    std::vector<int> right(n, -1);
    std::vector<std::vector<int>> children(n);
    std::vector<int> indegree(n, 0);

    for (int i = 0; i < n; ++i) {
        std::cin >> op[i];
        if (op[i] == "CONST") {
            std::cin >> constant[i];
        } else {
            std::cin >> left[i] >> right[i];
            // TODO: 建立邻接表并维护入度
        }
    }

    // TODO: 最小堆 + Kahn 求拓扑序
    // TODO: 有环输出 cycle；否则按拓扑序求值并输出
    return 0;
}`,
      solution: `#include <functional>
#include <iostream>
#include <queue>
#include <string>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::string> op(n);
    std::vector<long long> constant(n, 0);
    std::vector<int> left(n, -1);
    std::vector<int> right(n, -1);
    std::vector<std::vector<int>> children(n);
    std::vector<int> indegree(n, 0);

    for (int i = 0; i < n; ++i) {
        std::cin >> op[i];
        if (op[i] == "CONST") {
            std::cin >> constant[i];
        } else {
            std::cin >> left[i] >> right[i];
            children[left[i]].push_back(i);
            children[right[i]].push_back(i);
            indegree[i] += 2;
        }
    }

    std::priority_queue<int, std::vector<int>, std::greater<int>> ready;
    for (int i = 0; i < n; ++i) {
        if (indegree[i] == 0) ready.push(i);
    }

    std::vector<int> order;
    std::vector<long long> value(n, 0);
    while (!ready.empty()) {
        const int node = ready.top();
        ready.pop();
        order.push_back(node);

        if (op[node] == "CONST") {
            value[node] = constant[node];
        } else if (op[node] == "ADD") {
            value[node] = value[left[node]] + value[right[node]];
        } else if (op[node] == "MUL") {
            value[node] = value[left[node]] * value[right[node]];
        }

        for (int child : children[node]) {
            if (--indegree[child] == 0) ready.push(child);
        }
    }

    if (static_cast<int>(order.size()) != n) {
        std::cout << "cycle\\n";
        return 0;
    }

    std::cout << "order:";
    for (int node : order) std::cout << ' ' << node;
    std::cout << '\\n';

    std::cout << "values:";
    for (long long v : value) std::cout << ' ' << v;
    std::cout << '\\n';

    std::cout << "result: " << (n > 0 ? value[n - 1] : 0) << '\\n';
    return 0;
}`,
      hint: "ADD/MUL 有两条入边，所以 indegree 一次加 2；求值必须在弹出节点时进行，此时所有前驱都已算好。最后用 order.size() 是否等于 n 判断环。",
      success:
        "你已经写出了一个能检测环、顺序确定的图执行器。最后一关把量化、ReLU、argmax 与内存预算串成端到端运行时。",
      tests: [
        {
          name: "顺序链",
          stdin: "4\nCONST 2\nCONST 3\nADD 0 1\nMUL 2 0\n",
          expected: "order: 0 1 2 3\nvalues: 2 3 5 10\nresult: 10\n",
        },
        {
          name: "菱形依赖与小编号优先",
          stdin: "5\nADD 1 2\nCONST 4\nCONST 5\nMUL 0 2\nCONST 7\n",
          expected: "order: 1 2 0 3 4\nvalues: 9 4 5 45 7\nresult: 7\n",
        },
        {
          name: "检测环",
          stdin: "3\nADD 1 2\nADD 2 0\nCONST 1\n",
          expected: "cycle\n",
        },
      ],
    },
  },
  {
    id: "capstone-edge-runtime",
    trackId: "capstone",
    order: 0,
    chapter: "44 / 综合挑战",
    title: "挑战十二：端侧量化推理运行时",
    subtitle: "把 FC、requantization、ReLU、argmax 与内存峰值拼成一条可验证的推理链。",
    difficulty: 3,
    minutes: 55,
    tags: ["quantization", "inference", "ReLU", "argmax", "memory"],
    objectives: [
      "实现 int8 输入与 int8 权重的 int32 累加",
      "完成 requantization、饱和与 ReLU 的正确组合",
      "从反量化分数中选出分类并处理平局",
      "按真实生命周期核算推理过程的内存峰值",
    ],
    concepts: [
      {
        type: "h",
        text: "把模型压缩成整数运算",
      },
      {
        type: "p",
        text: "端侧推理要在有限的算力、内存和功耗下跑完模型。量化把 FP32 的权重与激活映射到 int8：用 scale 表示“一个整数单位对应多少实数”，用 zero point 表示实数 0 对应的整数。全连接层的核心就变成 int8 乘 int8、累加到 int32。这样做的好处不只是权重小四倍，还能利用处理器的点积指令，把一次乘加压缩成几个周期。代价是数值范围和精度都变窄，每一个转换步骤都必须明确。真实模型还会带 zero point：累加前要把输入与权重的零点减掉，或者把零点项折叠进偏置，否则结果会整体偏移。本挑战为了聚焦主流程省略了 zero point，但设计时必须知道它存在。",
      },
      {
        type: "code",
        title: "一个输出通道的计算",
        code: `std::int32_t acc = bias[o];
for (int i = 0; i < in_dim; ++i)
    acc += x[i] * w[o][i];            // int32 累加

const double multiplier = in_scale * w_scale / out_scale;
int q = clamp(llround(acc * multiplier), -128, 127);
q = std::max(0, q);                   // ReLU
double deq = q * out_scale;           // 反量化`,
      },
      {
        type: "p",
        text: "requantization 的顺序最容易写错。累加结果在 int32 域，先乘浮点 multiplier 把它换算到输出量化域，再四舍五入、再 clamp 到 int8 范围。如果先把 int32 截断到某个中间宽度，信息已经丢了；如果先 clamp 到 int8 再乘 scale，比例就完全错了。四舍五入用 llround（半数远离零），不要用截断，因为截断会系统性地把结果拉向零，累积成偏差。饱和是 requantization 的最后一步，随后再做 ReLU，才能保证负值被压成 0 且不会越界。另一个细节是 ReLU 的位置：如果在 requantization 之前对 int32 做 ReLU，结果等价；但若先反量化再 ReLU，再量化回去，会多一次舍入，可能改变边界值。融合实现应当只保留一次舍入。",
      },
      {
        type: "table",
        headers: ["缓冲区", "元素类型", "字节数", "生命周期"],
        rows: [
          ["输入 x", "int8", "in_dim", "整个推理过程"],
          ["权重 w", "int8", "out_dim × in_dim", "整个推理过程"],
          ["偏置 bias", "int32", "4 × out_dim", "整个推理过程"],
          ["累加器 acc", "int32", "4 × out_dim", "FC 计算期间"],
          ["输出 q", "int8", "out_dim", "requantization 之后"],
        ],
      },
      {
        type: "p",
        text: "内存峰值不是“权重加输入”这么简单，而是“在任意时刻同时存活的缓冲区之和的最大值”。本挑战里五个缓冲区在 requantization 阶段同时存在，因此峰值等于 in_dim + out_dim×in_dim + 4×out_dim + 4×out_dim + out_dim。真实运行时的峰值还要加上对齐填充、临时 workspace、线程栈和框架元数据。端侧模型往往权重占大头：一个 4096×4096 的 int8 权重矩阵就是 16 MB，而激活可能只有几十 KB。所以优化内存的第一步通常是压缩权重或分块流式加载，而不是抠激活。分块流式加载的代价是额外的控制逻辑与更复杂的峰值计算：同一块权重可能被多次读取，带宽换内存。是否值得，要看设备的内存上限与解码速度。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "峰值要按生命周期算",
        text: "本挑战要求 acc 与输出同时存活，所以峰值包含两者；如果实现改为先释放 acc 再分配输出，峰值会小 4×out_dim 字节。题目给定了缓冲区清单，必须严格按清单求和，不能凭直觉估一个“差不多”的数。如果预算超标，优先砍权重或分块，而不是牺牲输出缓冲区。",
      },
      {
        type: "p",
        text: "性能上，这一层是典型的访存受限：每个输出元素要读 in_dim 个权重和一个输入向量，计算量是 2×in_dim 次操作，算术强度很低。优化方向包括权重分块以适配缓存、一次加载输入供多个输出通道复用、用 SIMD 点积指令，以及把 requantization 与 ReLU 融进同一个循环，避免多写一遍输出。多线程可以按输出通道切分，因为各通道之间没有依赖；但线程数超过物理核数后，上下文切换会抵消收益。",
      },
      {
        type: "p",
        text: "正确性验证要分层做。先用一组小尺寸、手算得出的 golden 数据验证 FC 的累加与 requantization；再验证 ReLU 只影响负值、argmax 在平局时取小编号；最后用随机数据与 FP32 参考实现对比，统计最大绝对误差、平均误差和饱和比例。只看 argmax 是否一致是不够的：两个类别分数都错了但排序碰巧正确，会被这种测试放过。端到端还要检查内存峰值是否符合预算，否则模型能跑通却在低端机上 OOM。把峰值写进测试断言，能让每次改动都受到同样的约束。",
      },
      {
        type: "list",
        items: [
          "单位 scale、全零权重时输出应全为 0",
          "累加结果为负且被 ReLU 截断时，反量化值必须是 0",
          "超过 int8 范围时饱和到 127 或 -128，再参与 ReLU",
          "两个类别分数相同时 argmax 取下标更小者",
          "峰值字节数必须包含输入、权重、偏置、累加器与输出五部分",
        ],
      },
    ],
    deepDive: [
      {
        type: "p",
        text: "端到端误差可以拆成三块：量化误差（把实数压成整数）、舍入误差（requantization 的 llround）和饱和误差（超出 int8 范围被截断）。排查时逐层 dump 中间结果，与 FP32 参考逐元素比较，先看误差从哪一层开始放大。常见原因是 scale 用错（输入、权重、输出不属于同一校准域）、zero point 没参与减法、或者累加器在 int32 之外被提前截断。把这三类原因分开验证，比盯着最终精度数字有效。",
      },
      {
        type: "code",
        title: "与浮点参考对拍",
        code: `double ref = bias_f[o];
for (int i = 0; i < in_dim; ++i)
    ref += x_f[i] * w_f[o][i];
ref = std::max(0.0, ref);

const double diff = std::abs(ref - deq[o]);
max_abs_error = std::max(max_abs_error, diff);
if (q[o] == 127 || q[o] == -128) ++saturated;`,
      },
      {
        type: "table",
        headers: ["阶段", "输入", "输出", "常见故障"],
        rows: [
          ["加载权重", "int8 文件", "内存缓冲", "布局与维度顺序不一致"],
          ["FC 累加", "int8 × int8", "int32", "累加器溢出、zero point 漏减"],
          ["Requantize", "int32", "int8", "先截断后缩放、round 方向错"],
          ["ReLU", "int8", "int8", "在反量化之后才做，负值已污染 argmax"],
          ["Argmax", "FP32 分数", "类别下标", "平局规则不固定，结果漂移"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "工作区也要算进峰值",
        text: "真实内核常常需要打包权重、暂存部分和或做多线程分块，这些 workspace 会与输入输出同时存活。只按张量大小估算峰值，到了设备上很容易超出预算。上线前用分配器 hook 实测峰值，和静态估算互相印证。",
      },
      {
        type: "p",
        text: "如果要继续优化，可以从三个方向入手：算子融合（FC + ReLU + requantize 一个循环完成）、内存复用（acc 与输出共用一块对齐缓冲区，按生命周期规划）、以及权重压缩（分块、稀疏或更低比特）。每做一步都要保留与参考实现对拍的能力，否则优化很容易变成“更快但更不准”。面试里常问“为什么量化后 argmax 通常不变”，答案是 scale 为正数、反量化是单调变换；但若中间发生饱和，排序仍可能改变，这正是需要端到端测试的原因。如果饱和比例很高，优先检查校准数据的分布是否覆盖了线上输入；如果最大误差集中在少数通道，可能是某个 scale 过小导致量化步长太粗。",
      },
    ],
    quiz: [
      {
        q: "int32 累加结果做 requantization 时，正确的顺序是？",
        options: [
          "先 clamp 到 int8 再乘 multiplier",
          "先乘 multiplier 并四舍五入，再 clamp 到 int8 范围",
          "先转成 int8 再乘 out_scale",
          "不需要四舍五入，直接截断",
        ],
        answer: 1,
        explanation:
          "宽位累加值要先换算到输出量化域再饱和；提前 clamp 会丢失信息，截断会引入系统性偏差。",
      },
      {
        q: "选出 argmax 时，通常不需要对分数做反量化的原因是？",
        options: [
          "反量化会改变排序",
          "输出 scale 为正数，量化值的顺序与实数顺序一致",
          "argmax 只接受整数",
          "反量化只对概率有效",
        ],
        answer: 1,
        explanation:
          "反量化是乘以正常数，单调不减，因此比较量化值即可确定最大类别；但输出概率或阈值时仍需反量化。",
      },
    ],
    interview: [
      {
        q: "端到端推理精度下降时，如何定位是哪一层的问题？",
        a: "逐层保存反量化输出，与 FP32 参考实现逐元素比较，统计最大误差、平均误差和饱和比例；先确认 scale 与 zero point 的数值域一致，再检查累加器宽度和 requantization 顺序。把误差归因到具体层，比反复调校准参数更快。",
      },
      {
        q: "如何降低这条推理链的内存峰值？",
        a: "按生命周期复用缓冲区，例如 acc 用完立即释放再分配输出；把 requantization 与 ReLU 融进 FC 循环，省掉中间张量；权重分块流式加载，避免一次性常驻；同时把对齐填充和线程 workspace 计入预算。优化后用分配器 hook 实测峰值验证。",
      },
    ],
    exercise: {
      title: "端到端量化推理",
      brief:
        "读取维度、scale、int8 输入、int8 权重与 int32 偏置，完成 FC、requantization、ReLU、反量化与 argmax，并输出理论内存峰值。",
      requirements: [
        "第一行读取 in_dim 与 out_dim，第二行读取 in_scale、w_scale、out_scale",
        "随后读取 in_dim 个输入、out_dim×in_dim 个权重（输出行优先）、out_dim 个 int32 偏置",
        "acc = bias + Σ x[i]×w[o][i]，multiplier = in_scale×w_scale/out_scale",
        "q = clamp(llround(acc×multiplier), -128, 127)，再执行 ReLU；deq = q×out_scale",
        "输出 q、deq（三位小数）、argmax 与 peak_bytes 四行；峰值包含输入、权重、偏置、累加器、输出",
      ],
      starter: `#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int inDim = 0;
    int outDim = 0;
    std::cin >> inDim >> outDim;

    double inScale = 0.0;
    double wScale = 0.0;
    double outScale = 0.0;
    std::cin >> inScale >> wScale >> outScale;

    std::vector<int> input(inDim);
    for (int& value : input) std::cin >> value;

    std::vector<int> weights(outDim * inDim);
    for (int& value : weights) std::cin >> value;

    std::vector<std::int32_t> bias(outDim);
    for (std::int32_t& value : bias) std::cin >> value;

    // TODO: 每个输出通道做 int32 累加
    // TODO: requantization + 饱和 + ReLU + 反量化
    // TODO: argmax、输出与峰值计算
    return 0;
}`,
      solution: `#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int main() {
    int inDim = 0;
    int outDim = 0;
    std::cin >> inDim >> outDim;

    double inScale = 0.0;
    double wScale = 0.0;
    double outScale = 0.0;
    std::cin >> inScale >> wScale >> outScale;

    std::vector<int> input(inDim);
    for (int& value : input) std::cin >> value;

    std::vector<int> weights(outDim * inDim);
    for (int& value : weights) std::cin >> value;

    std::vector<std::int32_t> bias(outDim);
    for (std::int32_t& value : bias) std::cin >> value;

    const double multiplier = inScale * wScale / outScale;
    std::vector<int> q(outDim, 0);
    std::vector<double> deq(outDim, 0.0);

    for (int o = 0; o < outDim; ++o) {
        long long acc = bias[o];
        for (int i = 0; i < inDim; ++i) {
            acc += static_cast<long long>(input[i]) * weights[o * inDim + i];
        }

        long long rounded = std::llround(acc * multiplier);
        rounded = std::clamp<long long>(rounded, -128, 127);
        q[o] = static_cast<int>(std::max<long long>(0, rounded));
        deq[o] = q[o] * outScale;
    }

    int best = 0;
    for (int i = 1; i < outDim; ++i) {
        if (deq[i] > deq[best]) best = i;
    }

    std::cout << "q:";
    for (int value : q) std::cout << ' ' << value;
    std::cout << '\\n';

    std::cout << std::fixed << std::setprecision(3);
    std::cout << "deq:";
    for (double value : deq) std::cout << ' ' << value;
    std::cout << '\\n';

    std::cout << "argmax: " << best << '\\n';

    const long long peak = static_cast<long long>(inDim) +
                           static_cast<long long>(outDim) * inDim +
                           4LL * outDim + 4LL * outDim + outDim;
    std::cout << "peak_bytes: " << peak << '\\n';
    return 0;
}`,
      hint: "累加用 64 位；先乘 multiplier 再 llround，然后 clamp 到 [-128,127]，接着 max(0,q)。argmax 只在严格更大时更新，平局自然保留小编号。",
      success:
        "你完成了从语法校验、内存、调度、JNI、符号化、浮点到图执行的完整闭环。现在可以任选一关，追问它的性能上限与失效模式。",
      tests: [
        {
          name: "负值被 ReLU 截断",
          stdin:
            "4 3\n0.5 0.25 0.5\n2 -4 6 -8\n1 2 3 4\n-1 0 1 0\n2 -2 2 -2\n10 -5 0\n",
          expected: "q: 0 0 10\ndeq: 0.000 0.000 5.000\nargmax: 2\npeak_bytes: 43\n",
        },
        {
          name: "饱和与负输出",
          stdin: "2 2\n1 1 1\n100 100\n2 2\n-2 -2\n0 0\n",
          expected: "q: 127 0\ndeq: 127.000 0.000\nargmax: 0\npeak_bytes: 24\n",
        },
        {
          name: "平局取小编号",
          stdin: "1 3\n1 1 1\n5\n2 2 1\n0 0 0\n",
          expected: "q: 10 10 5\ndeq: 10.000 10.000 5.000\nargmax: 0\npeak_bytes: 31\n",
        },
      ],
    },
  },
];
