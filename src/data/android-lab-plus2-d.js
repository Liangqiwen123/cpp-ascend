// Native Lab · Android 扩建 D 卷：SIMD 字符串、水平运算与 NEON 卷积
// 三课均归入 curriculum.js 的 android-performance（Native 性能基础）。
// 纯 C++20、stdin/stdout、确定性输入，不依赖 Android runtime 或 ARM intrinsics。
// 字符串统一使用普通双引号，避免模板字面量。

export const ANDROID_LAB_PLUS2_D_LESSONS = [
  {
    id: "simd-string",
    trackId: "android",
    module: "Native 性能基础",
    order: 0,
    chapter: "扩展 07 / SIMD 字符串",
    title: "SIMD 字符串扫描：块比较与掩码",
    subtitle: "一次比较 16 个字节，让逐字符分支变成一张位图。",
    difficulty: 2,
    minutes: 30,
    tags: ["SIMD", "字符串扫描", "掩码", "NEON", "UTF-8"],
    objectives: [
      "说清逐字节扫描在分支与依赖上的成本，以及分块处理为什么能摊薄它",
      "用 16 字节块的比较掩码同时完成计数、定位与字节分类",
      "正确处理尾部、空串与 UTF-8 多字节序列，绝不读到文本末尾之外",
    ],
    concepts: [
      {
        type: "p",
        text: "字符串扫描看起来是字符问题，实际上是访存问题。逐字节循环每处理一个字符都要做一次比较和一次分支，分支结果又和输入内容相关，预测器很难提前判断。对长度可观的文本，这种循环的吞吐通常被加载与分支拖住，而不是被算术拖住。SIMD 的思路是把 16 个字节装进一个向量寄存器，用一条比较指令同时得到 16 个结果，再把这 16 个结果压缩成一张位图。",
      },
      { type: "h", text: "比较结果为什么能变成整数" },
      {
        type: "p",
        text: "NEON 的 vceqq_u8 对 16 个 lane 分别比较，命中 lane 的所有位都是 1，未命中是 0。要把这种向量结果变成可计数的整数，需要把每个 lane 的最高位收集起来，NEON 用 vgetq_lane 或位压缩指令完成，x86 上对应 movemask。得到的 16 位掩码里，第 k 位对应第 k 个字节。于是计数变成 popcount，定位变成找最低有效位，逐 lane 分支彻底消失。",
      },
      {
        type: "code",
        title: "块内构建命中掩码与高字节掩码",
        code: "#include <bit>\n#include <cstdint>\n#include <string>\n\n// 处理 base 开始的完整 16 字节块\nfor (std::size_t base = 0; base + 16 <= text.size(); base += 16) {\n    std::uint32_t hit_mask = 0;\n    std::uint32_t high_mask = 0;\n    for (int lane = 0; lane < 16; ++lane) {\n        const auto byte = static_cast<std::uint8_t>(text[base + lane]);\n        if (byte == wanted) hit_mask |= (1u << lane);\n        if (byte >= 128) high_mask |= (1u << lane);\n    }\n    matches += static_cast<int>(std::popcount(hit_mask));\n    high += static_cast<int>(std::popcount(high_mask));\n}",
      },
      {
        type: "p",
        text: "掩码不只是为了少写循环。它把「第几个位置命中」这种依赖顺序的信息保留了下来：popcount 给出总数，countr_zero 给出最左命中，两者的代价都是常数级。若同时关心多类字符，可以并行维护多张掩码，例如字母掩码、数字掩码、空白掩码，最后用按位与或或组合出「标识符首字符」这样的条件，而不必为每种组合再扫一遍文本。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别为了凑满向量而多读",
        text: "块循环的条件必须是 base + 16 <= size。读取 std::string 末尾之后即使只多读一个字节，也可能跨过页边界触发段错误；C++ 只保证 data() 指向 size 个连续字符，不保证后面可读。确实需要整块加载时，应把尾部复制到 16 字节缓冲区并显式补零，再用 lane 掩码排除补出来的位置。",
      },
      { type: "h", text: "尾部、空串与终止符" },
      {
        type: "p",
        text: "尾部有三种常见写法。第一种是标量循环，代码最直白，尾部最多 15 个字节，成本可以忽略。第二种是掩码加载：只把有效字节读进寄存器，其余 lane 置零，再按有效 lane 数截断掩码。第三种是复制到临时缓冲区补齐，适合尾部也要走同一段向量代码的实现。三种写法都要回答同一个问题：补出来的零会不会被当成真实字符。如果目标字符正好是零字节，补零就会制造假命中，必须用 lane 掩码排除。空串则要单独保证 blocks 与 tail 都为 0、first 为 -1，不能让 size 减去 blocks 乘 16 出现负数。",
      },
      {
        type: "table",
        headers: ["动作", "NEON 思路", "标量等价物"],
        rows: [
          ["整块加载", "vld1q_u8 读 16 字节", "std::string::data() 加偏移"],
          ["逐字节比较", "vceqq_u8 生成 0xFF 掩码", "逐字节比较后写位图"],
          ["压缩掩码", "vgetq_lane 或位压缩", "把 1u 左移 lane 位后按位或"],
          ["统计数量", "vcntq_u8 后水平求和", "std::popcount"],
          ["定位首个命中", "掩码最低有效位", "std::countr_zero"],
        ],
      },
      {
        type: "p",
        text: "文本一旦包含 UTF-8 多字节序列，按字节扫描的语义就要重新审视。汉字、emoji 与重音字母占 2 到 4 个字节，首字节高位为 1，后续字节也以 10 开头。统计「字符数」不能直接数命中字节；查找 ASCII 分隔符（逗号、换行、冒号）则通常安全，因为 UTF-8 的后续字节不会等于这些 ASCII 值。真正危险的是把字节当字符做大小写转换或截断，可能把一个多字节序列劈成两半。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "短字符串可能越优化越慢",
        text: "向量化有固定开销：加载、掩码、popcount，以及处理尾部的分支。文本只有几个字节时，这些开销会超过收益；长度达到几十字节后收益才稳定出现。标准库的 memchr 与 find_first_of 往往已经针对页边界和短串做了特殊处理，自写实现前先用真实长度的输入做基准测试，别用 1 KB 以上的理想输入证明一个只在 8 字节场景使用的函数。",
      },
      {
        type: "p",
        text: "落地时先明确要输出什么：只要布尔「是否存在」，可以提前返回；要全部位置，就得完整扫描；要计数，掩码加 popcount 最省。端侧日志脱敏、协议头解析、CSV 分隔符定位都属于前两类。把「扫描」和「处理」分开，扫描阶段只产出位置与计数，后续阶段再做替换或切片，代码更容易测试，也更容易在不同 SIMD 宽度之间移植。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：SIMD 字符串为什么常常跑不过 memchr" },
      {
        type: "p",
        text: "glibc 与 bionic 的 memchr 会按机器字长或向量宽度扫描，并且先做页对齐，保证跨页读不会越界；它还针对「首字节就命中」的短查找做了快速路径。自己写的 16 字节块版本如果每次调用都重新检查尾部、重建掩码，短串上反而更慢。更关键的是，memchr 的目标是「找一个字节」，而业务常常需要「找多个分隔符之一」，这才是自写掩码真正有价值的地方。比较基线时要选同语义的标准函数，而不是拿自己的全能实现去比一个只做单字节查找的函数。",
      },
      {
        type: "code",
        title: "一次比较多个候选分隔符",
        code: "std::uint32_t compare_mask(const std::string& text,\n                           std::size_t base, std::uint8_t wanted) {\n    std::uint32_t mask = 0;\n    for (int lane = 0; lane < 16; ++lane) {\n        const auto byte = static_cast<std::uint8_t>(text[base + lane]);\n        if (byte == wanted) mask |= (1u << lane);\n    }\n    return mask;\n}\n\n// 三个分隔符各得到一张掩码，再按位或合并\nconst std::uint32_t hit = compare_mask(text, base, ',') |\n                          compare_mask(text, base, ';') |\n                          compare_mask(text, base, '\\n');",
      },
    ],
    exercise: {
      title: "16 字节块扫描文本",
      brief:
        "读取一个目标字符与一整行文本，按 16 字节分块统计命中次数、首个命中的下标、完整块数量、尾部长以及高位字节数量。重点是掩码语义与尾部边界。",
      requirements: [
        "先读目标字符，再读一整行文本，行内空格与符号都要保留",
        "以 16 字节为一块处理完整块，块内先构建命中掩码与高字节掩码，再用 popcount 统计",
        "首个命中位置取掩码中最低的有效位加块起始偏移，保证是最左下标",
        "不足 16 字节的尾部用标量处理，不得读取文本末尾之外的内存",
        "输出 matches、first、blocks、tail、high 五行，没有命中时 first 为 -1",
      ],
      starter: "#include <bit>\n#include <cstdint>\n#include <iostream>\n#include <limits>\n#include <string>\n\nstruct ScanReport {\n    int matches = 0;\n    int first = -1;\n    int blocks = 0;\n    int tail = 0;\n    int high = 0;\n};\n\nScanReport scan(const std::string& text, char target) {\n    ScanReport report;\n    const std::size_t size = text.size();\n    const std::size_t blocks = size / 16;\n    report.blocks = static_cast<int>(blocks);\n    report.tail = static_cast<int>(size - blocks * 16);\n\n    // 完整块：块内构建命中掩码与高字节掩码，各做一次 popcount\n    // 尾部：用标量循环处理，首次命中只在 first 为 -1 时写入\n    (void)target;\n    return report;\n}\n\nint main() {\n    std::string target;\n    if (!(std::cin >> target)) return 0;\n    std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\\n');\n    std::string text;\n    std::getline(std::cin, text);\n\n    const char wanted = target.empty() ? '\\0' : target[0];\n    const ScanReport report = scan(text, wanted);\n    std::cout << \"matches: \" << report.matches << '\\n';\n    std::cout << \"first: \" << report.first << '\\n';\n    std::cout << \"blocks: \" << report.blocks << '\\n';\n    std::cout << \"tail: \" << report.tail << '\\n';\n    std::cout << \"high: \" << report.high << '\\n';\n    return 0;\n}",
      solution: "#include <bit>\n#include <cstdint>\n#include <iostream>\n#include <limits>\n#include <string>\n\nstruct ScanReport {\n    int matches = 0;\n    int first = -1;\n    int blocks = 0;\n    int tail = 0;\n    int high = 0;\n};\n\nScanReport scan(const std::string& text, char target) {\n    ScanReport report;\n    const std::uint8_t wanted = static_cast<std::uint8_t>(target);\n    const std::size_t size = text.size();\n\n    // 完整块：一次构建两张掩码，再各做一次 popcount\n    for (std::size_t base = 0; base + 16 <= size; base += 16) {\n        std::uint32_t hit_mask = 0;\n        std::uint32_t high_mask = 0;\n        for (int lane = 0; lane < 16; ++lane) {\n            const std::uint8_t byte =\n                static_cast<std::uint8_t>(text[base + lane]);\n            if (byte == wanted) hit_mask |= (1u << lane);\n            if (byte >= 128) high_mask |= (1u << lane);\n        }\n        report.matches += static_cast<int>(std::popcount(hit_mask));\n        report.high += static_cast<int>(std::popcount(high_mask));\n        if (report.first < 0 && hit_mask != 0) {\n            report.first = static_cast<int>(base) + std::countr_zero(hit_mask);\n        }\n        report.blocks += 1;\n    }\n\n    // 尾部：标量处理，绝不越过 size\n    const std::size_t tail_begin =\n        static_cast<std::size_t>(report.blocks) * 16;\n    for (std::size_t i = tail_begin; i < size; ++i) {\n        const std::uint8_t byte = static_cast<std::uint8_t>(text[i]);\n        if (byte == wanted) {\n            report.matches += 1;\n            if (report.first < 0) report.first = static_cast<int>(i);\n        }\n        if (byte >= 128) report.high += 1;\n    }\n    report.tail = static_cast<int>(size - tail_begin);\n    return report;\n}\n\nint main() {\n    std::string target;\n    if (!(std::cin >> target)) return 0;\n    std::cin.ignore(std::numeric_limits<std::streamsize>::max(), '\\n');\n    std::string text;\n    std::getline(std::cin, text);\n\n    const char wanted = target.empty() ? '\\0' : target[0];\n    const ScanReport report = scan(text, wanted);\n    std::cout << \"matches: \" << report.matches << '\\n';\n    std::cout << \"first: \" << report.first << '\\n';\n    std::cout << \"blocks: \" << report.blocks << '\\n';\n    std::cout << \"tail: \" << report.tail << '\\n';\n    std::cout << \"high: \" << report.high << '\\n';\n    return 0;\n}",
      hint: "块循环里同时维护 hit_mask 与 high_mask，每块结束各做一次 popcount；countr_zero 只在 first 仍为 -1 时取。尾部从 blocks 乘 16 开始，逐个字节判断，不要为省事读整块。",
      success:
        "你已经能把字符串扫描写成掩码与计数，也知道了尾部越界的代价。下一节把 lane 内的结果进一步合并：水平运算。",
      tests: [
        {
          name: "空文本",
          stdin: "x\n\n",
          expected: "matches: 0\nfirst: -1\nblocks: 0\ntail: 0\nhigh: 0\n",
        },
        {
          name: "不足一块的尾部",
          stdin: "a\nbanana\n",
          expected: "matches: 3\nfirst: 1\nblocks: 0\ntail: 6\nhigh: 0\n",
        },
        {
          name: "正好一块且含 UTF-8",
          stdin: "a\ncafé-native-lab\n",
          expected: "matches: 3\nfirst: 1\nblocks: 1\ntail: 0\nhigh: 2\n",
        },
        {
          name: "综合：跨两块与长尾部",
          stdin: "a\nnative simd scanning: masks beat branches!\n",
          expected: "matches: 5\nfirst: 1\nblocks: 2\ntail: 10\nhigh: 0\n",
        },
        {
          name: "综合：全高字节且目标缺失",
          stdin: "z\nééééééééé\n",
          expected: "matches: 0\nfirst: -1\nblocks: 1\ntail: 2\nhigh: 18\n",
        },
      ],
    },
    quiz: [
      {
        q: "16 字节块比较得到掩码后，统计命中数量的正确做法是？",
        options: [
          "对 16 个 lane 逐个 if 判断",
          "用 std::popcount 统计掩码里的置位数",
          "用 std::countr_zero 统计置位数",
          "把掩码右移 16 位再相加",
        ],
        answer: 1,
        explanation:
          "掩码里每个置位对应一个命中 lane，popcount 一次就能得到总数。countr_zero 只给出最低置位的位置，用来定位第一个命中，不是计数工具。",
      },
      {
        q: "关于尾部处理，哪项说法正确？",
        options: [
          "可以多读最多 15 字节，只要不写入就行",
          "必须只处理 size 以内的字节；若补零凑块，要用 lane 掩码排除补出来的位置",
          "std::string 的 data() 保证末尾总有 16 个可读字节",
          "尾部元素直接丢弃不会影响计数",
        ],
        answer: 1,
        explanation:
          "多读可能跨页触发段错误，标准也不保证末尾之后可读。补零凑块可以让尾部走同一段向量代码，但补出来的零必须用有效 lane 掩码排除，否则统计与定位都会出错。",
      },
    ],
    interview: [
      {
        q: "在端侧做日志脱敏，需要从长文本里找出手机号、邮箱等模式，你会怎么设计扫描器？",
        a: "先把问题拆成「定位候选起点」和「验证模式」两段。定位阶段用块级掩码同时匹配多个 ASCII 分隔符或模式首字符，一个 16 字节块产出多张掩码，按位或后 popcount 得到候选数量，countr_zero 逐个取出候选位置；验证阶段再回退到标量，用有限状态机或正则检查完整模式。块循环只处理完整块，尾部用标量兜底，任何加载都不越过缓冲区末尾。基线要选同语义的标准函数或简单逐字节循环，用真实长度的日志做基准，并专门测试空串、超长行、UTF-8 昵称和页边界附近的输入。最后把扫描与替换分离，扫描只产出位置区间，替换阶段统一处理重叠与转义。",
      },
      {
        q: "SIMD 字符串扫描在 UTF-8 文本上有哪些坑？",
        a: "第一，字节不等于字符：一个汉字或 emoji 占 2 到 4 个字节，数命中字节得到的不是字符数。第二，ASCII 分隔符通常可以安全地按字节查找，因为 UTF-8 的后续字节不会落在 0x00 到 0x7F 的 ASCII 区间，但把 0x80 以上的字节当分隔符就会误伤多字节序列。第三，大小写转换与截断不能按字节做，否则可能把序列劈成两半，产生非法 UTF-8。第四，统计高位字节只能用来粗略判断「是否含非 ASCII」，不能替代解码。需要真正按字符处理时，应该先解码出码点，或使用专门的 UTF-8 库；SIMD 只负责快速定位候选区间，语义判断交回标量代码。",
      },
    ],
  },
  {
    id: "simd-horizontal",
    trackId: "android",
    module: "Native 性能基础",
    order: 0,
    chapter: "扩展 08 / 水平运算",
    title: "水平运算：掩码计数与跨 lane 极值",
    subtitle: "比较留在 lane 内，答案必须在 lane 之间合并出来。",
    difficulty: 3,
    minutes: 32,
    tags: ["SIMD", "水平归约", "movemask", "popcount", "极值"],
    objectives: [
      "区分垂直的逐元素运算与水平的跨 lane 合并",
      "用比较掩码、popcount 与 countr_zero 一次求出计数和首个命中下标",
      "用树形合并求极值，并用 64 位计算跨度避免有符号溢出",
    ],
    concepts: [
      {
        type: "p",
        text: "向量指令有两种使用方式。逐元素相加、相乘、比较属于垂直运算：第 k 条 lane 只和第 k 条 lane 打交道，处理器可以把它们排成流水。水平运算则要跨 lane 合并：求和、求极值、数一数有多少个 lane 满足条件。真正难的通常不是垂直部分，而是最后这次合并，以及合并之前的掩码解释。",
      },
      { type: "h", text: "比较产生掩码，而不是布尔值" },
      {
        type: "p",
        text: "标量比较得到一个 bool，向量比较得到一张掩码：每个 lane 的所有位都被置成 1 或 0。要把它变成可计数的整数，需要把每个 lane 的最高位收集到一个整数里，这一步在 x86 叫 movemask，在 NEON 上通过 vgetq_lane 或位压缩完成。得到的位图有一位对应一个 lane，位序必须和 lane 顺序一致。之后计数是 popcount，找第一个命中是 countr_zero 加块偏移，都是常数时间。",
      },
      {
        type: "code",
        title: "四路比较掩码与首个命中",
        code: "std::uint32_t mask = 0;\nfor (int lane = 0; lane < 4; ++lane) {\n    const std::int32_t value = data[i + lane];\n    lane_min[lane] = std::min(lane_min[lane], value);\n    lane_max[lane] = std::max(lane_max[lane], value);\n    if (value >= threshold) mask |= (1u << lane);\n}\ncount += static_cast<long long>(std::popcount(mask));\nif (first < 0 && mask != 0) {\n    first = i + std::countr_zero(mask);\n}",
      },
      {
        type: "p",
        text: "水平极值有专门的指令：vminvq_s32 与 vmaxvq_s32 可以把四个 int32 lane 一次合并成一个标量，vaddvq_s32 做水平加法。没有这类指令时，就用树形合并：先两两合并，再合并中间结果，依赖深度是 log2(4) 等于 2，而不是顺序相加的 3 层。合并顺序对整数极值没有影响，对浮点求和则会影响末位。",
      },
      {
        type: "p",
        text: "lane 初值决定正确性。求最小值时用 INT32_MAX 初始化，求最大值时用 INT32_MIN，或统一用首元素初始化；如果数组可能为空，必须先单独返回，否则 min 与 max 都没有定义。用 0 初始化最小值是一个常见错误：全正数输入看起来正常，一旦出现负数就会得到 0。尾部处理同样不能把补出来的 0 参与极值，否则负数数组的最小值会凭空变成 0。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "跨度可能超出 32 位",
        text: "max 减 min 在 int32 上会溢出：2147483647 减 (-2147483648) 等于 4294967295，超出 int32 的正数范围，属于有符号溢出，是未定义行为。只要输入可能覆盖整个 int32 范围，跨度就必须用 int64 保存，并且先转宽再相减。普通求和同理：n 个接近上限的值相加，int32 累加器很快就会溢出。",
      },
      { type: "h", text: "首个命中的下标与位序" },
      {
        type: "p",
        text: "「第一个大于阈值的元素在哪」是掩码最容易出错的地方。掩码的 bit0 必须对应块内第 0 个 lane；如果加载时做了字节序转换，或把掩码当成大端整数处理，countr_zero 找到的就是镜像位置。正确做法是逐 lane 写入 1u 左移 lane 位，让位序与内存顺序一致，再用 countr_zero 取最低有效位，最后加上块起始下标。跨块时只在 first 仍为 -1 时写入，才能保证全局最左。",
      },
      {
        type: "table",
        headers: ["需求", "水平原语", "常见陷阱"],
        rows: [
          ["求和", "vaddvq_s32 或树形合并", "浮点顺序改变末位；int32 溢出"],
          ["最小与最大", "vminvq / vmaxvq", "空数组；用 0 当初值"],
          ["计数", "比较掩码加 popcount", "掩码宽度与 lane 数不一致"],
          ["首个命中", "countr_zero 加块偏移", "位序镜像；忘记只在未命中时写入"],
        ],
      },
      {
        type: "p",
        text: "水平运算的收益取决于归约次数与数据量。一次处理几千个元素、最后只归约一次，合并成本可以忽略；每次处理 4 个元素就归约一次，等于把向量指令又拆回了标量依赖链。写内核时把「块循环」和「归约」分成两段，块循环里只更新 lane 累加器与掩码，归约留到循环之后，这样编译器才能把块循环展开、把归约摊薄。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先想清楚输出，再选归约",
        text: "如果最终只要一个总数，就用 lane 累加器加一次树形归约；如果要每个块的结果，就让归约发生在块边界；如果要在结果里保留位置，掩码比数值更合适。把「算什么」和「怎么合并」分开设计，通常比背指令清单更有效。",
      },
      {
        type: "p",
        text: "还有一类容易被忽略的成本是数据搬运。NEON 的水平加法需要在 lane 之间做置换，微架构上常常被拆成多次 shuffle 与加法；x86 的 movemask 也要把向量搬到通用寄存器。频繁在向量域与标量域之间往返，会让流水线不断停顿。设计内核时尽量把能留在向量域的计算做完，最后一次性取回标量结果，而不是每处理几个元素就取一次。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：水平归约为什么不是免费的" },
      {
        type: "p",
        text: "垂直运算里每个 lane 各算各的，指令吞吐可以叠满；水平归约要把不同 lane 的数据搬到一起，NEON 的 vaddvq、vminvq 在微架构上被拆成多次 shuffle 与加法，延迟通常比一条普通向量加法高一个数量级。把归约放进循环体会让每次迭代都等待上一次合并结果，依赖链重新变长，向量化的收益被吃光。正确写法是循环内只更新 lane 累加器，循环结束再做一次归约。若一次循环要产出多个归约值，优先考虑让它们共享同一棵树，或把结果留在向量里交给下一步。",
      },
      {
        type: "code",
        title: "八路部分和的树形合并",
        code: "#include <array>\n#include <cstdint>\n\nstd::int64_t reduce_tree(std::array<std::int64_t, 8> lane) {\n    for (int width = 4; width >= 1; width /= 2) {\n        for (int i = 0; i < width; ++i) {\n            lane[i] += lane[i + width];\n        }\n    }\n    return lane[0];\n}",
      },
    ],
    exercise: {
      title: "四路水平统计",
      brief:
        "读取数组长度、阈值与 n 个 int32 元素，按 4 个元素一块做水平统计：命中数量、全局最小、全局最大、跨度与首个命中下标。",
      requirements: [
        "读取 n、阈值 threshold，再读取 n 个 int32 元素",
        "以 4 个元素为一块，lane 内维护最小值和最大值，块内比较生成命中掩码",
        "计数用 popcount，首个命中下标用掩码最低有效位加块偏移",
        "尾部不足 4 个元素用标量处理，不能把补零 lane 计入极值",
        "输出 count、min、max、span、first 五行，span 用 64 位有符号整数",
      ],
      starter: "#include <algorithm>\n#include <bit>\n#include <cstdint>\n#include <iostream>\n#include <vector>\n\nstruct Stats {\n    long long count = 0;\n    std::int32_t min = 0;\n    std::int32_t max = 0;\n    long long span = 0;\n    int first = -1;\n};\n\nStats analyze(const std::vector<std::int32_t>& data, std::int32_t threshold) {\n    Stats stats;\n    const int n = static_cast<int>(data.size());\n    if (n == 0) return stats;\n\n    // 4 个 lane 的 min 与 max 初值都取 data[0]\n    // 完整块：更新 lane 极值并构建命中掩码，块末 popcount\n    // 尾部：标量更新极值、计数与 first\n    (void)threshold;\n    return stats;\n}\n\nint main() {\n    int n = 0;\n    std::int32_t threshold = 0;\n    if (!(std::cin >> n >> threshold)) return 0;\n    std::vector<std::int32_t> data(static_cast<std::size_t>(n));\n    for (std::int32_t& value : data) std::cin >> value;\n\n    const Stats stats = analyze(data, threshold);\n    std::cout << \"count: \" << stats.count << '\\n';\n    std::cout << \"min: \" << stats.min << '\\n';\n    std::cout << \"max: \" << stats.max << '\\n';\n    std::cout << \"span: \" << stats.span << '\\n';\n    std::cout << \"first: \" << stats.first << '\\n';\n    return 0;\n}",
      solution: "#include <algorithm>\n#include <bit>\n#include <cstdint>\n#include <iostream>\n#include <vector>\n\nstruct Stats {\n    long long count = 0;\n    std::int32_t min = 0;\n    std::int32_t max = 0;\n    long long span = 0;\n    int first = -1;\n};\n\nStats analyze(const std::vector<std::int32_t>& data, std::int32_t threshold) {\n    Stats stats;\n    const int n = static_cast<int>(data.size());\n    if (n == 0) return stats;\n\n    std::int32_t lane_min[4] = {data[0], data[0], data[0], data[0]};\n    std::int32_t lane_max[4] = {data[0], data[0], data[0], data[0]};\n\n    int i = 0;\n    for (; i + 4 <= n; i += 4) {\n        std::uint32_t mask = 0;\n        for (int lane = 0; lane < 4; ++lane) {\n            const std::int32_t value = data[static_cast<std::size_t>(i) + lane];\n            lane_min[lane] = std::min(lane_min[lane], value);\n            lane_max[lane] = std::max(lane_max[lane], value);\n            if (value >= threshold) mask |= (1u << lane);\n        }\n        stats.count += static_cast<long long>(std::popcount(mask));\n        if (stats.first < 0 && mask != 0) {\n            stats.first = i + std::countr_zero(mask);\n        }\n    }\n\n    std::int32_t tail_min = lane_min[0];\n    std::int32_t tail_max = lane_max[0];\n    for (; i < n; ++i) {\n        const std::int32_t value = data[static_cast<std::size_t>(i)];\n        tail_min = std::min(tail_min, value);\n        tail_max = std::max(tail_max, value);\n        if (value >= threshold) {\n            stats.count += 1;\n            if (stats.first < 0) stats.first = i;\n        }\n    }\n\n    const std::int32_t final_min = std::min(\n        {lane_min[0], lane_min[1], lane_min[2], lane_min[3], tail_min});\n    const std::int32_t final_max = std::max(\n        {lane_max[0], lane_max[1], lane_max[2], lane_max[3], tail_max});\n    stats.min = final_min;\n    stats.max = final_max;\n    stats.span = static_cast<long long>(final_max) -\n                 static_cast<long long>(final_min);\n    return stats;\n}\n\nint main() {\n    int n = 0;\n    std::int32_t threshold = 0;\n    if (!(std::cin >> n >> threshold)) return 0;\n    std::vector<std::int32_t> data(static_cast<std::size_t>(n));\n    for (std::int32_t& value : data) std::cin >> value;\n\n    const Stats stats = analyze(data, threshold);\n    std::cout << \"count: \" << stats.count << '\\n';\n    std::cout << \"min: \" << stats.min << '\\n';\n    std::cout << \"max: \" << stats.max << '\\n';\n    std::cout << \"span: \" << stats.span << '\\n';\n    std::cout << \"first: \" << stats.first << '\\n';\n    return 0;\n}",
      hint: "块循环里四条 lane 各管一个值，掩码用 1u 左移 lane 位累或。块结束后再做 popcount 与 countr_zero，不要在每个 lane 里判断。尾部从 i 继续，用标量更新 tail_min 与 tail_max，最后和 lane 数组一起取极值，span 先转 long long 再相减。",
      success:
        "你已经能区分垂直计算与水平合并，也知道跨度为什么会溢出。下一节把这种乘加思路装进卷积的滑动窗口。",
      tests: [
        {
          name: "单块全命中",
          stdin: "4 5\n5 6 7 8\n",
          expected: "count: 4\nmin: 5\nmax: 8\nspan: 3\nfirst: 0\n",
        },
        {
          name: "尾部与全未命中",
          stdin: "6 10\n1 2 3 4 5 6\n",
          expected: "count: 0\nmin: 1\nmax: 6\nspan: 5\nfirst: -1\n",
        },
        {
          name: "int32 两端极值",
          stdin: "4 0\n-2147483648 2147483647 0 -1\n",
          expected: "count: 2\nmin: -2147483648\nmax: 2147483647\nspan: 4294967295\nfirst: 1\n",
        },
        {
          name: "综合：多块与尾部命中",
          stdin: "9 3\n-5 -4 -3 -2 -1 0 1 2 3\n",
          expected: "count: 1\nmin: -5\nmax: 3\nspan: 8\nfirst: 8\n",
        },
        {
          name: "综合：全负数与负阈值",
          stdin: "7 -5\n-9 -8 -7 -6 -5 -4 -3\n",
          expected: "count: 3\nmin: -9\nmax: -3\nspan: 6\nfirst: 4\n",
        },
      ],
    },
    quiz: [
      {
        q: "水平运算与垂直运算的区别是？",
        options: [
          "水平运算只能处理整数，垂直运算只能处理浮点",
          "垂直运算会把不同 lane 的结果合并成一个值",
          "水平运算需要跨 lane 合并，垂直运算在 lane 内逐元素独立计算",
          "垂直运算必须依赖比较掩码才能执行",
        ],
        answer: 2,
        explanation:
          "垂直运算的第 k 条 lane 只处理第 k 个元素，彼此独立；水平运算要把多个 lane 的结果合并成一个标量，例如求和、求极值或统计命中数量。",
      },
      {
        q: "为什么 span 等于 max 减 min 时要用 int64？",
        options: [
          "int32 减法比 int64 慢",
          "极值跨越整个 int32 范围时差值超出 int32，有符号溢出属于未定义行为",
          "int64 能自动处理空数组",
          "popcount 只接受 64 位参数",
        ],
        answer: 1,
        explanation:
          "2147483647 减 (-2147483648) 等于 4294967295，超出 int32 的正数范围。先把两个操作数转成 int64 再相减，才能得到定义明确的结果。",
      },
    ],
    interview: [
      {
        q: "如何设计一个「统计大于阈值的元素个数并给出第一个位置」的向量内核？",
        a: "先选 lane 宽度，例如 4 个 int32，保证块内比较、累加与尾部处理都清晰。块循环里用 4 个 lane 分别与阈值比较，把结果写进掩码的对应位；块结束后对掩码做一次 popcount 累加到计数，若 first 仍为 -1 且掩码非零，用 countr_zero 取最低置位加块偏移。尾部用标量循环补上，注意补出来的 lane 不能参与比较，否则会制造假命中。若数据很长，把计数留在向量累加器里、最后再水平归约，避免每块都调用一次水平指令。验证时覆盖阈值等于最小值、等于最大值、全部命中、全部未命中、n 小于一个块这些边界，并用随机数据与标量实现逐位对比。",
      },
      {
        q: "水平归约为什么会成为性能瓶颈？如何避免？",
        a: "水平归约要把多个 lane 的值搬到一起，硬件通常用多次置换加加法实现，延迟明显高于一条普通向量加法；更糟的是它把原本独立的 lane 重新串成一条依赖链。如果每次循环迭代都做一次归约，向量化的并行度就被抹平，甚至比标量还慢。避免方式是把归约移出热循环：循环内只维护 lane 累加器、掩码或极值，循环结束再做一次树形合并；如果需要多个统计量，让它们共享同一棵归约树；如果结果还要继续参与向量计算，就尽量留在向量寄存器里，减少向量域与标量域之间的往返。",
      },
    ],
  },
  {
    id: "neon-conv",
    trackId: "android",
    module: "Native 性能基础",
    order: 0,
    chapter: "扩展 09 / NEON 卷积",
    title: "NEON 风格一维卷积：滑动窗口与乘加",
    subtitle: "每个输出都是同一串乘加，差别只在窗口怎么滑。",
    difficulty: 3,
    minutes: 34,
    tags: ["NEON", "卷积", "滑动窗口", "int8", "零填充"],
    objectives: [
      "把 same 卷积写成可复用的滑动窗口乘加",
      "解释 int8 乘加为什么必须在 int32 域累加",
      "处理零填充、偶数核与核长超过输入这些边界",
    ],
    concepts: [
      {
        type: "p",
        text: "一维卷积的每个输出都是「窗口内输入与核系数的乘加」。same 卷积保持输出长度等于输入长度，左侧填充 k/2 个零，右侧自然补齐。卷积的计算量是 n 乘 k 次乘加，但相邻输出共享 k-1 个输入，这个重叠正是优化的入口：与其为每个输出重新加载整个窗口，不如让窗口滑过去，只加载新进入的一个元素。",
      },
      {
        type: "code",
        title: "same 卷积的标量定义",
        code: "// left = k / 2，越界位置按 0 处理\nfor (int i = 0; i < n; ++i) {\n    std::int32_t acc = 0;\n    for (int j = 0; j < k; ++j) {\n        const int index = i + j - left;\n        if (index < 0 || index >= n) continue;\n        acc += static_cast<std::int32_t>(input[index]) * kernel[j];\n    }\n    out[i] = acc;\n}",
      },
      { type: "h", text: "int8 乘加为什么必须扩宽" },
      {
        type: "p",
        text: "两个 int8 相乘，最大是 (-128) 乘 (-128) 等于 16384，已经超出 int8；累加 k 项后更容易超出 int16。所以量化卷积的标准做法是：输入与核保持 int8，乘法用 vmovl 扩到 int16，再用 vmlal_s16 把乘积累加到 int32。ARMv8.2 的 SDOT 与 UDOT 更进一步，一条指令完成四组 int8 乘加并累加到 int32，但它要求设备支持 dotprod 特性，使用时要做运行期检测或编译期分流。",
      },
      {
        type: "p",
        text: "扩宽时最容易错的是符号。int8 是有符号的，vmovl_s8 会做符号扩展；如果量化方案用的是 uint8 加零点，就应该用 vmovl_u8。把无符号数据按有符号扩展，128 会变成 -128，整个窗口的结果都会偏掉。混合使用有符号与无符号指令时，先确认数据域，再选指令，不要凭函数名里的 s 或 u 猜。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "累加器宽度是硬约束",
        text: "以 int8 输入、长度 64 的核为例，最坏情况每个乘积 16384，64 项相加约 1048576，仍在 int32 范围内；但若把多个通道的卷积结果继续累加，或核更长，就要重新估算。用 int16 累加几乎必然溢出。写成 int32 并在测试里放入 -128 与 127 的极值组合，比事后怀疑精度更可靠。",
      },
      { type: "h", text: "零填充与偶数核" },
      {
        type: "p",
        text: "same 卷积的左侧填充量通常取 k/2。k 为奇数时窗口对称；k 为偶数时，k/2 让窗口偏左，右侧少一个元素，这是约定而不是数学必然，实现与训练框架必须一致。边界处理有三种：在每个输出里判断下标是否越界，代码简单但分支多；先把输入复制到带 k/2 个零的缓冲区，热循环里不再判断；用掩码加载，把越界 lane 置零。端侧实现常选第二种，因为卷积核通常很小，复制成本可控。",
      },
      {
        type: "table",
        headers: ["实现方式", "额外内存", "适合的场景", "主要风险"],
        rows: [
          ["直接卷积", "无", "小核、depthwise、端侧", "边界分支多，寄存器复用不足"],
          ["im2col 加 GEMM", "k 乘 k 倍输入", "大核、批量、通用 GPU 与 NPU", "内存放大，带宽成为瓶颈"],
          ["Winograd", "变换缓冲区", "3x3 小核、对精度不敏感", "变换误差，实现复杂"],
          ["depthwise 直接卷积", "无", "移动端 3x3 深度卷积", "通道并行度低，需按通道展开"],
        ],
      },
      {
        type: "p",
        text: "量化卷积还要处理零点与 requantization。若输入零点为 za、核零点为 zw，累加项要写成 (a 减 za) 乘 (w 减 zw)，工程上先把零点折进偏置，再在 int32 域累加，最后乘组合 scale 并饱和回 int8。零点处理错一位，输出可能整体偏移，而小规模测试很难发现；用带零点的随机输入与浮点参考对比，是更可靠的验证方式。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先对齐语义，再换指令",
        text: "手写 NEON 之前，先写一个标量参考实现，并用随机输入、边界输入与极值输入验证两者逐位一致。语义对齐之后，再把内层循环替换成 vld1q、vmovl、vmlal，性能才有意义。反过来先写 intrinsics，出错时你无法判断是算法错、边界错还是 lane 顺序错。",
      },
      {
        type: "p",
        text: "端侧部署时，卷积的瓶颈往往在内存而不是乘加。NHWC 布局让同一像素的通道连续，适合 depthwise 与逐通道量化；NCHW 在某些 GEMM 实现里更整齐。选择布局要把卷积、激活与后续算子一起看，单看一个算子最优的布局，可能让整条链路多出两次转换。缓存分块与核展开则决定了寄存器复用率，通常比换一条指令带来的收益更大。",
      },
      {
        type: "p",
        text: "把卷积展开成乘加以后，还可以观察到一个结构：内层循环对每个输出重复计算同样的核系数。把核放进寄存器、把输入按滑动窗口读，就能让每次乘加只加载一个新输入。真正的手写内核里，这一步靠寄存器轮转完成；标量代码里，它表现为内层循环的下标只移动一位，而不是每次从头计算窗口地址。",
      },
    ],
    deepDive: [
      { type: "h", text: "面试追问：直接卷积、im2col 与 Winograd 怎么选" },
      {
        type: "p",
        text: "直接卷积不增加内存，边界与量化都好控制，适合小核与 depthwise；缺点是每次输出都要重新遍历窗口，寄存器复用靠手写。im2col 把每个窗口摊成一行，卷积变成大矩阵乘，能直接复用高度优化的 GEMM，但输入会被放大 k 乘 k 倍，带宽压力大，小核时尤其不划算。Winograd 用变换减少乘法次数，在 3x3 小核上收益明显，代价是额外的变换、数值误差与实现复杂度。端侧选型通常先看核大小与通道数，再看内存预算，而不是只看理论乘加数。量化也必须参与选型：直接卷积可以把零点折进偏置，im2col 会改变累加顺序，Winograd 的浮点变换会放大量化误差；把量化方案与算法一起选，能避免性能达标但精度回不去的返工。",
      },
      {
        type: "table",
        headers: ["维度", "直接卷积", "im2col 加 GEMM", "Winograd"],
        rows: [
          ["额外内存", "无", "高，约 k 乘 k 倍输入", "中，需要变换缓冲区"],
          ["小核效率", "好", "一般，带宽受限", "很好"],
          ["实现复杂度", "低", "中", "高"],
          ["数值风险", "低", "低", "中，变换引入误差"],
        ],
      },
    ],
    exercise: {
      title: "same 卷积的标量基线",
      brief:
        "读取输入长度、核长、输入与核系数，实现 same 卷积：左侧填充 k/2 个零，越界位置按零处理，每个输出用 int32 累加。",
      requirements: [
        "读取 n 与 k，再读取 n 个输入与 k 个核系数（用 int 读入后转 int8）",
        "实现 same 卷积，左侧填充 k/2 个零，越界位置按零处理",
        "用 int32 累加每个输出，乘积先提升到 int32 再相加",
        "第一行输出 out: 后接 n 个结果，用空格分隔",
        "第二行输出 sum: 所有输出的 int64 总和",
      ],
      starter: "#include <cstdint>\n#include <iostream>\n#include <vector>\n\nstd::vector<std::int32_t> convolve_same(\n    const std::vector<std::int8_t>& input,\n    const std::vector<std::int8_t>& kernel) {\n    const int n = static_cast<int>(input.size());\n    const int k = static_cast<int>(kernel.size());\n    const int left = k / 2;\n    std::vector<std::int32_t> out(static_cast<std::size_t>(n), 0);\n\n    // 对每个输出，遍历核窗口；越界位置跳过，等价于补零\n    // 累加器用 int32，乘积累加前先转宽\n    (void)left;\n    return out;\n}\n\nint main() {\n    int n = 0, k = 0;\n    if (!(std::cin >> n >> k)) return 0;\n    std::vector<std::int8_t> input(static_cast<std::size_t>(n));\n    std::vector<std::int8_t> kernel(static_cast<std::size_t>(k));\n    for (int i = 0; i < n; ++i) {\n        int value = 0;\n        std::cin >> value;\n        input[static_cast<std::size_t>(i)] = static_cast<std::int8_t>(value);\n    }\n    for (int i = 0; i < k; ++i) {\n        int value = 0;\n        std::cin >> value;\n        kernel[static_cast<std::size_t>(i)] = static_cast<std::int8_t>(value);\n    }\n\n    const std::vector<std::int32_t> out = convolve_same(input, kernel);\n    std::cout << \"out:\";\n    long long sum = 0;\n    for (const std::int32_t value : out) {\n        std::cout << ' ' << value;\n        sum += value;\n    }\n    std::cout << '\\n';\n    std::cout << \"sum: \" << sum << '\\n';\n    return 0;\n}",
      solution: "#include <cstdint>\n#include <iostream>\n#include <vector>\n\nstd::vector<std::int32_t> convolve_same(\n    const std::vector<std::int8_t>& input,\n    const std::vector<std::int8_t>& kernel) {\n    const int n = static_cast<int>(input.size());\n    const int k = static_cast<int>(kernel.size());\n    const int left = k / 2;\n    std::vector<std::int32_t> out(static_cast<std::size_t>(n), 0);\n\n    for (int i = 0; i < n; ++i) {\n        std::int32_t acc = 0;\n        for (int j = 0; j < k; ++j) {\n            const int index = i + j - left;\n            if (index < 0 || index >= n) continue;\n            acc += static_cast<std::int32_t>(\n                       input[static_cast<std::size_t>(index)]) *\n                   static_cast<std::int32_t>(\n                       kernel[static_cast<std::size_t>(j)]);\n        }\n        out[static_cast<std::size_t>(i)] = acc;\n    }\n    return out;\n}\n\nint main() {\n    int n = 0, k = 0;\n    if (!(std::cin >> n >> k)) return 0;\n    std::vector<std::int8_t> input(static_cast<std::size_t>(n));\n    std::vector<std::int8_t> kernel(static_cast<std::size_t>(k));\n    for (int i = 0; i < n; ++i) {\n        int value = 0;\n        std::cin >> value;\n        input[static_cast<std::size_t>(i)] = static_cast<std::int8_t>(value);\n    }\n    for (int i = 0; i < k; ++i) {\n        int value = 0;\n        std::cin >> value;\n        kernel[static_cast<std::size_t>(i)] = static_cast<std::int8_t>(value);\n    }\n\n    const std::vector<std::int32_t> out = convolve_same(input, kernel);\n    std::cout << \"out:\";\n    long long sum = 0;\n    for (const std::int32_t value : out) {\n        std::cout << ' ' << value;\n        sum += value;\n    }\n    std::cout << '\\n';\n    std::cout << \"sum: \" << sum << '\\n';\n    return 0;\n}",
      hint: "内层 j 从 0 到 k 减 1，index 等于 i 加 j 减 k/2，越界就跳过，相当于补零。acc 用 int32，乘之前把两个 int8 都转成 int32。最后按顺序输出并用 long long 累加总和。",
      success:
        "你已经把卷积拆成了可验证的滑动窗口乘加。下一步是让它跑满 NEON 的乘加单元：扩宽、累加与 requantization。",
      tests: [
        {
          name: "三点全一核",
          stdin: "5 3\n1 2 3 4 5\n1 1 1\n",
          expected: "out: 3 6 9 12 9\nsum: 39\n",
        },
        {
          name: "负核与负输入",
          stdin: "3 3\n10 20 30\n-1 0 1\n",
          expected: "out: 20 20 -20\nsum: 20\n",
        },
        {
          name: "边界：int8 极值与奇数长核",
          stdin: "4 5\n-128 -128 -128 -128\n-128 -128 -128 -128 -128\n",
          expected: "out: 49152 65536 65536 49152\nsum: 229376\n",
        },
        {
          name: "综合：偶数核且核长超过输入",
          stdin: "3 4\n1 2 3\n1 2 3 4\n",
          expected: "out: 11 20 14\nsum: 45\n",
        },
        {
          name: "综合：混合极值与三点核",
          stdin: "6 3\n-128 127 -128 127 -128 127\n-128 127 -1\n",
          expected: "out: -16383 32641 -32639 32641 -32639 32513\nsum: 16134\n",
        },
      ],
    },
    quiz: [
      {
        q: "same 卷积中，k 为奇数时左侧通常填充多少个零？",
        options: ["k 个", "k 减 1 个", "k 除以 2 个", "0 个"],
        answer: 2,
        explanation:
          "左侧填充 k/2 个零，右侧自然补齐，输出长度与输入一致。k 为偶数时这是偏左的约定，实现必须与训练框架保持一致。",
      },
      {
        q: "int8 卷积为什么用 int32 累加？",
        options: [
          "int32 指令比 int8 指令更快",
          "int8 乘积可达 16384，累加多项会超出 int8 与 int16，必须扩宽",
          "NEON 不支持 int16 累加",
          "为了和浮点结果逐位相等",
        ],
        answer: 1,
        explanation:
          "两个 int8 相乘最大 16384，已经超出 int8；累加若干项后也很容易超出 int16。量化卷积用 int32 累加，最后再做 requantization 与饱和。",
      },
    ],
    interview: [
      {
        q: "3x3 depthwise 卷积在 arm64 上如何优化？",
        a: "先确认布局：NHWC 下同一像素的通道连续，depthwise 可以按通道并行，neon 一次处理 8 个 int16 或 4 个 int32 通道，输入与核都用 vld1q 连续加载。每个输出通道只依赖自己的 3x3 窗口，没有跨通道求和，因此可以把 9 个乘加摊到 9 条 vmlal 上，累加器留在 int32。边界用补零缓冲区或掩码加载处理，避免热循环里出现 9 次分支。若数据是 int8，先 vmovl_s8 扩到 int16，再用 vmlal_s16 累加；若设备支持 dotprod，可以用 SDOT 把 4 组 int8 乘加压成一条指令，但要先做特性检测。最后用标量参考实现逐位对比，测试覆盖 3x3 全负核、极值输入与不足一个向量的通道数。",
      },
      {
        q: "量化卷积的零点与 requantization 如何影响正确性？如何测试？",
        a: "非对称量化里，真实值是 (q 减 zero_point) 乘 scale。卷积的乘加必须在整数域完成，所以要么在加载时先减零点，要么把零点折进偏置项：sum(a 乘 w) 减 za 乘 sum(w) 减 zw 乘 sum(a) 加 za 乘 zw 乘 k。折错符号或漏掉某一项，输出会整体偏移。requantization 则要把 int32 累加结果乘组合 scale，做四舍五入并饱和回 int8，饱和顺序错了会出现回绕而不是截断。测试时不能只用全正数小输入：要构造带非零零点、含 -128 与 127、核长跨过多个 lane、边界不足一个块的数据，用同一份输入的浮点参考实现比较误差，并对输出做逐元素的上界检查。",
      },
    ],
  },
];
