// Native Lab · Core 扩充（J 部分：流状态、二进制 I/O 与 CSV 解析）。
// 三课都落在「文本与工程」模块：先学会读懂流状态，再处理无类型字节，
// 最后把带引号与换行的 CSV 拆成有类型的记录。
// 全部练习为纯 C++20、确定性 stdin/stdout，不依赖第三方库。
// concepts 与 deepDive 只使用 p / h / code / callout / table / list / pipeline 七种块。

export const CORE_LAB_PLUS2_J_LESSONS = [
  {
    id: "stream-state",
    trackId: "core",
    order: 9,
    chapter: "C09 / 流状态",
    title: "流状态：good、eof、fail 与 bad 的完整生命周期",
    subtitle: "读取失败不是异常，而是状态；恢复读取要清状态，还要清掉坏字符。",
    difficulty: 2,
    minutes: 24,
    tags: ["iostream", "流状态", "eof", "failbit", "getline"],
    objectives: [
      "说清 eofbit、failbit、badbit 的置位条件与组合关系",
      "诊断格式化读取与整行读取混用时产生的空行与状态残留",
      "写出能区分正常 EOF、格式错误与底层 I/O 错误的读取循环",
    ],
    concepts: [
      {
        type: "p",
        text: "标准库的输入输出不是一次孤立的函数调用，而是一台带状态机的对象。每次格式化读写都会先构造 sentry：它负责跳过前导空白、同步绑定的输出流，然后才尝试解析或写出字符。解析成功就继续；遇到文件末尾、类型不匹配或底层设备错误，就在流对象里置位对应的状态位。之后所有读写都会先检查状态，失败状态下的操作通常直接返回，不会自动恢复。理解这一点，才能解释为什么一次失败的读取会像多米诺骨牌一样影响后面所有代码。",
      },
      {
        type: "table",
        headers: ["状态位", "何时置位", "检查方式", "典型含义"],
        rows: [
          ["goodbit", "没有任何错误时保持为零", "good()", "一切正常"],
          ["eofbit", "一次读取试图越过文件末尾", "eof()", "到达输入末尾"],
          ["failbit", "格式解析失败、打开失败或类型不匹配", "fail()", "通常可恢复的输入问题"],
          ["badbit", "底层 I/O 失败，例如设备错误或缓冲区损坏", "bad()", "流可能已经不可继续使用"],
        ],
      },
      {
        type: "h",
        text: "把读取表达式放进循环条件",
      },
      {
        type: "p",
        text: "最常见的错误循环是 while (!in.eof())。eofbit 只有在一次读取真正碰到文件末尾之后才会置位，所以循环体会在末尾多执行一次，而那一轮拿到的往往是上一次的旧值。更糟的是，如果读取在中途因为格式错误失败，eofbit 仍然是假，循环可能永远不结束。正确做法是把 getline 或 operator>> 本身放进条件：读取失败时表达式为假，循环自然退出。循环结束后再检查 bad()、eof() 与 fail()，才能判断是正常读完、格式坏了，还是设备出了问题。",
      },
      {
        type: "code",
        title: "正确的读取循环与结束后的诊断",
        code: `std::string line;
while (std::getline(in, line)) {
    // 处理一行
}
if (in.bad()) {
    // 底层 I/O 错误
} else if (!in.eof()) {
    // 解析失败，但还没到文件末尾
}

int value = 0;
while (in >> value) {
    // 处理一个整数
}
// 循环结束时：eof() 为真通常是正常读完
// fail() 为真且 eof() 为假，说明遇到了非法 token`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "fail() 比 bad() 宽，eof() 也不代表成功",
        text: "fail() 在 failbit 或 badbit 任一置位时都为真，bad() 只反映 badbit。一次在末尾失败的读取通常同时置 eofbit 与 failbit，所以不要把 fail() 与 eof() 当成互斥条件。判断正常结束要看 eof() 为真且 bad() 为假；判断格式错误要看 fail() 为真且 eof() 为假。最稳妥的方式是直接检查读取表达式的结果，而不是事后猜状态。",
      },
      {
        type: "h",
        text: "格式化读取与整行读取不能随手混用",
      },
      {
        type: "p",
        text: "operator>> 会跳过前导空白，包括换行；getline 则一直读到分隔符，把分隔符取走但不存进结果。于是先读取一个整数、紧接着调用 getline，缓冲区里残留的换行会让 getline 立刻返回空串。这不是 getline 的缺陷，而是两种读取方式对空白的约定不同。解决办法是用 std::ws 跳过残留空白，或者用 ignore 丢弃到行尾。注意：流处于 failbit 时 ignore 也不会工作，必须先 clear()。",
      },
      {
        type: "code",
        title: "清理行尾与逐行解析",
        code: `int n = 0;
if (!(std::cin >> n)) return 0;

std::string line;
std::getline(std::cin, line);  // 丢弃第一行剩余内容

for (int i = 0; i < n; ++i) {
    if (!std::getline(std::cin, line)) break;

    std::istringstream row(line);
    std::string name;
    long long value = 0;
    if (!(row >> name >> value)) {
        // 这一行格式不对
    }
}`,
      },
      {
        type: "list",
        items: [
          "确认失败：用读取表达式或 fail() 判断，而不是看目标变量有没有被赋值",
          "清状态：调用 clear() 把 failbit 与 eofbit 复位",
          "丢坏字符：用 ignore 丢弃到下一个换行或分隔符，避免同一段坏输入被反复解析",
          "重新定位：需要回到文件中间时，先 clear() 再 seekg，顺序反了仍然读不动",
        ],
      },
      {
        type: "p",
        text: "标准流默认不抛异常，这也是很多线上事故的源头：打开文件失败、解析整数失败都只是设置状态位，程序继续往下跑。可以通过 exceptions() 设置异常掩码，让 failbit 或 badbit 触发 std::ios_base::failure。代价是每个失败点都变成异常路径，调用方必须准备好捕获。对可预期的用户输入错误，返回错误码或 std::optional 往往比异常更清晰；对不可恢复的设备错误，异常反而更合适。选择的关键是区分「输入内容不对」与「环境已经坏了」。",
      },
      {
        type: "code",
        title: "用 istringstream 做整行校验",
        code: `std::istringstream row("42abc");
long long value = 0;
row >> value;                    // 读到 42 就停住
if (row.fail()) {
    // 一个数字都没读到
} else {
    std::string tail;
    if (row >> tail) {
        // 数字后面还有 abc，说明整行不合法
    }
}

// 整行必须只有一个整数时，更直接的写法是：
std::istringstream strict("42");
if (!(strict >> value) || !strict.eof()) {
    // 解析失败，或后面还有内容
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "clear() 只清标志，不移动读位置",
        text: "调用 clear() 之后，流里的坏字符仍然原封不动地躺在缓冲区里；不把它们 ignore 掉，下一次读取会在同一个位置再次失败，形成死循环。另一个陷阱是 seekg 本身不清状态：读到 EOF 后想回到开头，必须先 clear() 再 seekg(0, std::ios::beg)。失败后的 tellg() 会返回 -1，不能直接当作有效偏移使用。",
      },
    ],
    deepDive: [
      { type: "h", text: "状态位、异常与性能的真实边界" },
      {
        type: "p",
        text: "格式化 I/O 的 sentry、locale 与虚函数调用都有成本，所以高频日志或大数据解析通常不会逐项使用 operator>>。可以关闭 sync_with_stdio(false) 并解除 cin 与 cout 的绑定，减少与 C 标准库的同步和自动刷新；也可以先用 rdbuf() 把整个文件读进缓冲区，再用 istringstream 或 from_chars 在内存里解析。但关闭同步后不能再混用 printf 与 cout 并依赖输出顺序。异常掩码同样要谨慎设置：把 eofbit 放进掩码会让正常的文件结束也抛异常，通常只把 badbit 或 failbit 纳入。状态位本身不携带「哪个字符出错」的信息，要给出可定位的错误，必须自己维护行号与列号。把状态机放回工程现场：网络包、串口、压缩流都可能出现短读或暂时无数据，这些不是文件结束，而是这次只拿到一部分。因此真实代码通常把读取失败拆成三层：传输层是否还能继续、当前记录是否完整、字段内容是否合法。三层混在一起，就会出现把网络抖动当成格式错误、或者把坏字段当成连接断开的误判。",
      },
      {
        type: "code",
        title: "整块读取与异常掩码",
        code: `#include <fstream>
#include <sstream>
#include <string>

std::string readAll(const std::string& path) {
    std::ifstream in(path, std::ios::binary);
    in.exceptions(std::ios::badbit);  // 只把严重错误变成异常
    if (!in) return {};

    std::ostringstream buffer;
    buffer << in.rdbuf();
    return buffer.str();
}`,
      },
    ],
    exercise: {
      title: "报表行的状态分诊",
      brief:
        "把标准输入当成一份库存报表，每行是一条记录，格式为 name qty unit。逐行解析并区分空行、字段不足、非法数字、多余字段与负数，最后汇总有效记录。",
      requirements: [
        "先读取整数 n，随后恰好处理 n 行；每行用 std::getline 读入，再用 std::istringstream 拆分",
        "空行输出 blank i；字段不足输出 short i；数字非法输出 invalid i；多余字段输出 trailing i name；负数输出 negative i name",
        "行号 i 从 1 开始，与输入顺序一致；判断顺序为先空行、再解析、再多字段、最后负数",
        "有效行输出 ok i name qty unit line_total，并累加有效条数、总数量与总金额；金额以分为单位，line_total 为 qty 乘 unit",
        "最后输出 total valid total_qty total_cents 一行",
        "不使用异常，不依赖 locale，不输出任何额外提示文字",
      ],
      starter: `#include <iostream>
#include <sstream>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::string line;
    std::getline(std::cin, line);

    long long valid = 0;
    long long totalQty = 0;
    long long totalCents = 0;

    for (int i = 1; i <= n; ++i) {
        if (!std::getline(std::cin, line)) break;
        // TODO: 按空行、缺字段、非法数字、多余字段、负数分类处理
    }

    // TODO: 输出汇总行

    return 0;
}`,
      solution: `#include <iostream>
#include <sstream>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::string line;
    std::getline(std::cin, line);

    long long valid = 0;
    long long totalQty = 0;
    long long totalCents = 0;

    for (int i = 1; i <= n; ++i) {
        if (!std::getline(std::cin, line)) {
            std::cout << "short " << i << '\\n';
            continue;
        }
        if (line.empty()) {
            std::cout << "blank " << i << '\\n';
            continue;
        }

        std::istringstream ss(line);
        std::string name;
        long long qty = 0;
        long long unit = 0;
        if (!(ss >> name >> qty >> unit)) {
            if (ss.eof()) std::cout << "short " << i << '\\n';
            else std::cout << "invalid " << i << '\\n';
            continue;
        }

        std::string extra;
        if (ss >> extra) {
            std::cout << "trailing " << i << ' ' << name << '\\n';
            continue;
        }
        if (qty < 0 || unit < 0) {
            std::cout << "negative " << i << ' ' << name << '\\n';
            continue;
        }

        ++valid;
        totalQty += qty;
        totalCents += qty * unit;
        std::cout << "ok " << i << ' ' << name << ' ' << qty << ' ' << unit
                  << ' ' << qty * unit << '\\n';
    }

    std::cout << "total " << valid << ' ' << totalQty << ' ' << totalCents << '\\n';
    return 0;
}`,
      hint: "先用 ss.eof() 区分「字段不够」与「数字非法」：解析在到达行尾后失败会置 eofbit，遇到字母或逗号则不会。成功解析后还要再读一个 token，才能发现尾部多余内容。每行新建 istringstream，行与行之间天然隔离，不需要 clear。",
      success: "你已经能把流状态翻译成具体的错误分类。真实工程里的输入校验，靠的就是这种先判断、再消费、最后再确认的顺序。",
      tests: [
        {
          name: "基础累加",
          stdin: "3\napple 2 150\npear 3 99\nplum 1 250\n",
          expected:
            "ok 1 apple 2 150 300\nok 2 pear 3 99 297\nok 3 plum 1 250 250\ntotal 3 6 847\n",
        },
        {
          name: "空行与字段不足",
          stdin: "5\napple 2 150\n\nkiwi 3\npear x 99\nfig 1 2 3\n",
          expected:
            "ok 1 apple 2 150 300\nblank 2\nshort 3\ninvalid 4\ntrailing 5 fig\ntotal 1 2 300\n",
        },
        {
          name: "负数与零值",
          stdin: "4\nzero 0 0\nneg -2 100\nbadunit 3 -5\nspace   4   25\n",
          expected:
            "ok 1 zero 0 0 0\nnegative 2 neg\nnegative 3 badunit\nok 4 space 4 25 100\ntotal 2 4 100\n",
        },
        {
          name: "综合：混合错误与边界数字",
          stdin:
            "6\n+7 2 10\nhuge 1000000 1\noverflow 9223372036854775808 1\n  leading 5 20\ncomma 1,5 2\ntail 1 2 x\n",
          expected:
            "ok 1 +7 2 10 20\nok 2 huge 1000000 1 1000000\ninvalid 3\nok 4 leading 5 20 100\ninvalid 5\ntrailing 6 tail\ntotal 3 1000007 1000120\n",
        },
        {
          name: "综合：空行、连续错误与汇总",
          stdin:
            "8\nalpha 1 1\n\nbeta 2\ngamma 3 4 5\ndelta -1 2\nepsilon 2 -3\nzeta 7 8\neta 0 0\n",
          expected:
            "ok 1 alpha 1 1 1\nblank 2\nshort 3\ntrailing 4 gamma\nnegative 5 delta\nnegative 6 epsilon\nok 7 zeta 7 8 56\nok 8 eta 0 0 0\ntotal 3 8 57\n",
        },
      ],
    },
    quiz: [
      {
        q: "读取循环结束后，如何区分正常读完与格式错误？",
        options: [
          "eof() 为真且 bad() 为假通常是正常读完；fail() 为真且 eof() 为假说明遇到非法 token",
          "只要 fail() 为真就说明正常读完",
          "eof() 为真一定是格式错误",
          "看 tellg() 是否等于 0",
        ],
        answer: 0,
        explanation:
          "正常到达末尾时 eofbit 置位，badbit 不应置位；格式错误会置 failbit，但读取还没走到末尾，所以 eof() 为假。tellg() 在失败时返回 -1，不能用来判断读取是否正常。",
      },
      {
        q: "一次 std::cin >> value 失败后，想继续读取下一行，正确的顺序是？",
        options: [
          "直接继续读取，failbit 会自动清除",
          "先 clear() 清状态，再 ignore 掉当前行剩余字符，然后继续",
          "先 seekg(0)，再读取",
          "调用 eof() 会自动恢复",
        ],
        answer: 1,
        explanation:
          "failbit 不会自动清除，流处于失败状态时后续读取都会直接返回。必须先 clear()，再把导致失败的字符从缓冲区里丢掉，否则下一次读取会卡在同一个位置。",
      },
    ],
    interview: [
      {
        q: "为什么 while (!in.eof()) 是错误的读取循环？还会带来哪些隐蔽问题？",
        a: "eofbit 只在一次读取真正越过文件末尾之后才置位，所以循环体会在末尾多执行一次，那一轮使用的可能是上一次的旧值。如果读取在中途因格式错误失败，eofbit 仍然为假，循环可能永远不结束。正确写法是把 getline 或 operator>> 放进循环条件，让读取结果直接控制循环。循环结束后还要区分 bad、eof 与 fail，才能知道是设备错误、正常结束还是格式错误。",
      },
      {
        q: "设计一个从不可信文本读取结构化记录的方案，你会如何处理错误与恢复？",
        a: "先按行框定记录边界，再用独立的 istringstream 解析字段，避免一行失败污染下一行。对每个字段校验数量、类型与取值范围，错误信息带上行号并跳过该行。对 std::cin 本身的失败，先 clear 再 ignore 到下一个换行，必要时限制单行长度防止内存膨胀。可预期的输入错误用错误码或 optional 表达，真正的 I/O 故障才走异常。最后用日志记录被跳过的行，保证问题可追踪。",
      },
    ],
  },
  {
    id: "binary-io",
    trackId: "core",
    order: 10,
    chapter: "C10 / 二进制 I/O",
    title: "二进制 I/O：定长记录、字节序与短读",
    subtitle: "文件里只有字节；结构、宽度和顺序都必须由格式显式规定。",
    difficulty: 3,
    minutes: 26,
    tags: ["binary", "序列化", "字节序", "gcount", "校验和"],
    objectives: [
      "用 write 与 read 完成定长记录的序列化与反序列化",
      "按大端约定手工编码多字节整数，避免依赖主机字节序",
      "用 gcount、长度字段与校验和识别短读和损坏数据",
    ],
    concepts: [
      {
        type: "p",
        text: "文本文件由字符组成，二进制文件由字节组成。文本模式在部分平台上会做换行转换甚至字符集处理，二进制模式则按字节原样读写。对于图片、压缩包、网络包和自定义记录格式，必须使用 std::ios::binary，否则字节数和偏移都可能对不上。需要记住的是：文件本身没有类型，所谓记录、整数和字符串，都是读的人按照约定解释出来的。",
      },
      {
        type: "table",
        headers: ["模式", "含义", "常见陷阱"],
        rows: [
          ["in", "只读打开", "文件不存在时只置 failbit，不抛异常"],
          ["out", "只写打开", "默认隐含 trunc，会清空已有文件"],
          ["app", "追加写入", "每次写都定位到末尾，不能随意 seekp 回头覆盖"],
          ["trunc", "截断文件", "与 in 同用时行为依赖实现"],
          ["binary", "按字节读写，不做换行转换", "结构化数据必须显式加上"],
        ],
      },
      {
        type: "h",
        text: "序列化不是把结构体 memcpy 出去",
      },
      {
        type: "p",
        text: "把结构体对象直接 write 出去，看起来最省事，实际上把编译器、ABI 和对齐规则一起写进了文件。成员之间可能有填充字节，bool 的大小与表示不固定，long 在 32 位与 64 位平台上宽度不同，多字节整数还受主机字节序影响。正确做法是逐字段规定宽度与顺序：用 cstdint 里的定宽类型，用 unsigned char 缓冲区拼接字节，读取时再按同样的规则还原。这样文件格式独立于编译器和机器。",
      },
      {
        type: "code",
        title: "写一个带头部的大端记录",
        code: `#include <cstdint>
#include <fstream>
#include <string>

void writeU16(std::ostream& out, std::uint16_t value) {
    const char bytes[2] = {
        static_cast<char>((value >> 8) & 0xff),
        static_cast<char>(value & 0xff),
    };
    out.write(bytes, 2);
}

void writeRecord(std::ostream& out, std::uint16_t id,
                 std::uint8_t score, const std::string& name) {
    writeU16(out, id);
    out.put(static_cast<char>(score));
    out.put(static_cast<char>(name.size()));
    std::string padded = name.substr(0, 4);
    padded.resize(4, '\\0');
    out.write(padded.data(), 4);
}`,
      },
      {
        type: "table",
        headers: ["类型", "字节数", "可表示范围", "备注"],
        rows: [
          ["std::uint8_t", "1", "0 到 255", "常用来存标志位与小整数"],
          ["std::uint16_t", "2", "0 到 65535", "需要显式决定大端或小端"],
          ["std::uint32_t", "4", "0 到约 42 亿", "长度字段要防止溢出"],
          ["std::uint64_t", "8", "0 到约 1.8e19", "文件偏移与时间戳常用"],
        ],
      },
      {
        type: "h",
        text: "字节序是格式的一部分",
      },
      {
        type: "p",
        text: "多字节整数在内存里的排列方式叫字节序。小端机器把最低有效字节放在低地址，大端机器把最高有效字节放在低地址。网络协议通常采用大端，因此也常被称为网络字节序。C++20 在 bit 头文件里提供 std::endian，可以在编译期判断 native 是 little 还是 big。写入文件时不要直接写内存，而要用移位把每个字节按格式规定的顺序放进去；读取时再用相反的移位拼回来。这样无论程序跑在哪种机器上，文件内容都一致。",
      },
      {
        type: "code",
        title: "手工编码与解码大端整数",
        code: `#include <cstdint>
#include <string>

std::uint16_t readU16(const unsigned char* p) {
    return static_cast<std::uint16_t>((p[0] << 8) | p[1]);
}

std::uint32_t readU32(const unsigned char* p) {
    return (static_cast<std::uint32_t>(p[0]) << 24) |
           (static_cast<std::uint32_t>(p[1]) << 16) |
           (static_cast<std::uint32_t>(p[2]) << 8) |
           static_cast<std::uint32_t>(p[3]);
}

void appendU16(std::string& out, std::uint16_t value) {
    out.push_back(static_cast<char>((value >> 8) & 0xff));
    out.push_back(static_cast<char>(value & 0xff));
}`,
      },
      {
        type: "h",
        text: "read 的返回值不是读到的字节数",
      },
      {
        type: "p",
        text: "istream::read 返回的是流本身，不是字节数。真正的字节数要用 gcount() 取得。read 要求读满指定长度，否则会置 failbit 或 eofbit；在管道、socket 和压缩流上，短读是正常现象，不代表数据损坏。稳健的读取函数会循环调用 read，累计 gcount，直到读满或遇到真正的 EOF。写方向同理：write 之后要检查流状态，重要文件还应 flush 并检查关闭结果。",
      },
      {
        type: "code",
        title: "读满一条记录再解释",
        code: `bool readExact(std::istream& in, char* data, std::streamsize size) {
    in.read(data, size);
    return in.gcount() == size;
}

char record[10];
if (!readExact(in, record, sizeof(record))) {
    // 短读：文件被截断，或底层流暂时没有更多数据
    return false;
}
const auto* bytes = reinterpret_cast<const unsigned char*>(record);
const std::uint16_t id = readU16(bytes);`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要相信文件里的长度",
        text: "count 与 length 字段来自不可信输入。用 count 乘以记录大小之前，先检查乘法是否溢出、结果是否超过文件剩余字节数，再决定是否分配内存。对 length 字段还要设置上限，避免一个精心构造的小文件让程序申请几个 GB。解析顺序应当是：读固定头部、验证魔数与版本、验证长度、再逐条读取。任何一步失败都停止解释，而不是继续往下猜。",
      },
      {
        type: "list",
        items: [
          "魔数：用几个固定字节快速排除完全不对的文件",
          "版本：让新旧格式可以共存，未知版本要明确拒绝而不是硬解",
          "定宽字段：所有整数写明宽度与字节序，不使用 long 或裸结构体",
          "长度与数量：先验证再分配，防止溢出和超大分配",
          "校验和：检测截断与传输损坏，但不能替代认证",
          "保留字段：为未来扩展留位置，读取时忽略但写入时清零",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "从内存映射到黄金字节测试" },
      {
        type: "p",
        text: "大文件常用内存映射避免一次拷贝，但映射得到的指针只保证按字节访问安全；直接把某段地址 reinterpret_cast 成结构体指针，会踩到对齐与别名规则，跨平台还可能因为严格别名优化产生未定义行为。稳妥做法仍是用 unsigned char 指针加移位读取，或者用 memcpy 拷进定宽字段。端序处理还要配合黄金字节测试：为每个字段准备一小段已知的十六进制序列，断言编码结果逐字节相等。这样重构优化时，格式不会被悄悄改掉。真实文件格式还需要考虑版本演进：新增字段时放在尾部并靠 header_length 跳过未知部分，删除字段时保留占位，读取端遇到未知版本要给出清晰错误。校验和可以用简单的加权和，也可以用 CRC32；前者实现小、查错能力有限，后者更适合传输完整性。无论选哪种，都要把算法写进格式文档，并用一组固定的测试向量锁住结果。",
      },
      {
        type: "code",
        title: "编译期端序判断与十六进制输出",
        code: `#include <bit>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <string>

static_assert(std::endian::native == std::endian::little ||
              std::endian::native == std::endian::big);

void dump(const std::string& bytes) {
    for (const unsigned char byte : bytes) {
        std::cout << std::hex << std::setw(2) << std::setfill('0')
                  << static_cast<int>(byte) << ' ';
    }
    std::cout << '\\n';
}`,
      },
    ],
    exercise: {
      title: "解码 AT 二进制镜像",
      brief:
        "标准输入是一段十六进制字节流，按 AT 格式解码记录：4 字节头包含魔数 AT、版本 1 与记录数，随后每条记录 10 字节。验证长度、名字长度与校验和，输出解码结果。",
      requirements: [
        "读取空白分隔的两位十六进制 token，大小写均可；token 不是两位合法十六进制时输出 error hex 并结束",
        "字节数少于 4 输出 error short header；魔数不是 AT 输出 error magic；版本不是 1 输出 error version N；负载长度不等于 count 乘 10 输出 error length",
        "每条记录布局为 id 大端 2 字节、score 1 字节、name_len 1 字节、name 固定 4 字节、checksum 大端 2 字节",
        "校验和公式为 id 乘 3 加 score 乘 7 加 name_len 乘 13 加 4 个 name 字节之和，结果取低 16 位",
        "先输出 record 后接记录号、id、score 与 name 字段；空名字输出 name=-；name_len 大于 4 或校验和不匹配时再输出 checksum i bad，并让最终状态为 bad",
        "最后输出 status ok 或 status bad；所有错误路径都只输出规定内容",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

int main() {
    std::vector<unsigned char> bytes;
    std::string token;
    while (std::cin >> token) {
        // TODO: 把两位十六进制 token 转成字节，非法时输出 error hex
    }

    // TODO: 校验头部、长度与每条记录的校验和

    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

namespace {

int hexDigit(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

}  // namespace

int main() {
    std::vector<unsigned char> bytes;
    std::string token;
    while (std::cin >> token) {
        if (token.size() != 2) {
            std::cout << "error hex\\n";
            return 0;
        }
        const int hi = hexDigit(token[0]);
        const int lo = hexDigit(token[1]);
        if (hi < 0 || lo < 0) {
            std::cout << "error hex\\n";
            return 0;
        }
        bytes.push_back(static_cast<unsigned char>((hi << 4) | lo));
    }

    if (bytes.size() < 4) {
        std::cout << "error short header\\n";
        return 0;
    }
    if (bytes[0] != 'A' || bytes[1] != 'T') {
        std::cout << "error magic\\n";
        return 0;
    }
    if (bytes[2] != 1) {
        std::cout << "error version " << static_cast<int>(bytes[2]) << '\\n';
        return 0;
    }

    const int count = bytes[3];
    const std::size_t payload = bytes.size() - 4;
    if (payload != static_cast<std::size_t>(count) * 10) {
        std::cout << "error length\\n";
        return 0;
    }

    bool bad = false;
    for (int i = 1; i <= count; ++i) {
        const std::size_t offset = 4 + static_cast<std::size_t>(i - 1) * 10;
        const int id = (bytes[offset] << 8) | bytes[offset + 1];
        const int score = bytes[offset + 2];
        const int nameLen = bytes[offset + 3];

        std::string name;
        if (nameLen <= 4) {
            for (int k = 0; k < nameLen; ++k) {
                name.push_back(static_cast<char>(bytes[offset + 4 + k]));
            }
        } else {
            name = "?";
        }

        const int stored = (bytes[offset + 8] << 8) | bytes[offset + 9];
        int sum = id * 3 + score * 7 + nameLen * 13;
        for (int k = 0; k < 4; ++k) sum += bytes[offset + 4 + k];
        const int calculated = sum & 0xffff;

        std::cout << "record " << i << " id=" << id << " score=" << score
                  << " name=" << (name.empty() ? "-" : name) << '\\n';
        if (nameLen > 4) {
            std::cout << "checksum " << i << " bad\\n";
            bad = true;
        } else if (stored != calculated) {
            std::cout << "checksum " << i << " bad\\n";
            bad = true;
        }
    }

    std::cout << "status " << (bad ? "bad" : "ok") << '\\n';
    return 0;
}`,
      hint: "先写一个小函数把单个十六进制字符转成 0 到 15，再把两个字符拼成一个字节。解码多字节整数时不要依赖主机字节序，用移位把高字节放在前面。校验和里的四个 name 字节包含补零，这样名字长度变化也会影响结果。",
      success: "你已经把一段无类型字节流还原成有约束的记录。真实文件格式的第一课，就是永远先验证，再解释。",
      tests: [
        {
          name: "单条记录",
          stdin: "41 54 01 01 00 07 5A 04 62 6F 6C 74 04 70",
          expected: "record 1 id=7 score=90 name=bolt\nstatus ok\n",
        },
        {
          name: "三条记录与大端 id",
          stdin:
            "41 54 01 03 01 2C 05 01 61 00 00 00 04 15 FF FF FF 01 51 00 00 00 07 54 00 00 00 00 00 00 00 00 00 00",
          expected:
            "record 1 id=300 score=5 name=a\nrecord 2 id=65535 score=255 name=Q\nrecord 3 id=0 score=0 name=-\nstatus ok\n",
        },
        {
          name: "魔数错误",
          stdin: "42 49 4E 31",
          expected: "error magic\n",
        },
        {
          name: "综合：截断的负载与小写 token",
          stdin: "41 54 01 02 00 01 02 02 61 61 00 00 00 ed",
          expected: "error length\n",
        },
        {
          name: "综合：多条记录与坏校验和",
          stdin:
            "41 54 01 03 00 09 01 01 78 00 00 00 00 A6 00 0A 02 02 79 79 00 00 01 38 00 0B 03 03 7A 7A 7A 00 01 CA",
          expected:
            "record 1 id=9 score=1 name=x\nchecksum 1 bad\nrecord 2 id=10 score=2 name=yy\nrecord 3 id=11 score=3 name=zzz\nchecksum 3 bad\nstatus bad\n",
        },
      ],
    },
    quiz: [
      {
        q: "为什么不能把结构体对象直接 write 到文件再原样读回？",
        options: [
          "结构体可能有填充字节、类型宽度与字节序差异，跨编译器和平台不可移植",
          "write 只能写字符串",
          "结构体对象一定比文件大",
          "必须先调用 printf 转换",
        ],
        answer: 0,
        explanation:
          "直接写对象会把 ABI、对齐、填充和主机字节序一起固化到文件里。换编译器、换架构或改变编译选项后，同一份数据可能无法解释。正确做法是逐字段按固定宽度和字节序编码。",
      },
      {
        q: "调用 in.read(buf, 10) 之后，如何知道实际读到了多少字节？",
        options: ["in.tellg()", "in.gcount()", "sizeof(buf)", "in.eof()"],
        answer: 1,
        explanation:
          "read 返回流本身，不返回字节数。gcount() 返回最近一次无格式读取实际取得的字符数。短读时它可能小于请求长度，必须检查。",
      },
    ],
    interview: [
      {
        q: "设计一个二进制记录格式时，如何保证可验证性与向前兼容？",
        a: "固定头部放魔数、版本、头部长度、记录数与保留字段，所有多字节整数写明字节序，所有字段使用定宽类型。每条记录带长度与校验和，读取时先验证头部与总长度，再按记录循环，任何越界都停止。新版本把字段追加到尾部并靠头部长度跳过未知区域；旧版本遇到更高版本应明确拒绝。最后用黄金字节测试固定编码结果，防止重构悄悄改变格式。",
      },
      {
        q: "文本模式与二进制模式在跨平台读写中有什么区别？",
        a: "Windows 的文本模式会把换行转换成回车加换行，还可能把特定字符当作文件结束；二进制模式不做这些转换，按字节原样读写。于是同一个文件在两种模式下的字节数和偏移都可能不同，seekg 之后读到的内容也会不同。结构化数据、压缩包和网络包一律用 std::ios::binary，并且不要在同一个文件上混用两种模式。",
      },
    ],
  },
  {
    id: "csv-parse",
    trackId: "core",
    order: 11,
    chapter: "C11 / CSV 解析",
    title: "CSV 解析：引号、逗号与换行的状态机",
    subtitle: "按逗号切分只对玩具数据成立；真实 CSV 要靠状态机逐字符解释。",
    difficulty: 3,
    minutes: 25,
    tags: ["csv", "解析", "引号", "状态机", "from_chars"],
    objectives: [
      "说清 CSV 中引号字段、双引号转义与记录边界的规则",
      "用状态机逐字符解析带逗号、引号与换行嵌入的字段",
      "用 from_chars 做严格类型转换，并按字段数区分错误行",
    ],
    concepts: [
      {
        type: "p",
        text: "CSV 看起来只是逗号分隔的文本，但它并不是「按逗号 split」那么简单。字段里可以包含逗号，只要整个字段用双引号包起来；字段里可以包含双引号，写法是两个连续的双引号；字段里甚至可以包含换行。于是记录边界不再等于行边界，必须先判断当前是否在引号内部，才能决定一个换行是字段内容还是记录结束。RFC 4180 给了常见约定，但现实中的导出工具各有偏差，解析器需要明确自己支持哪一档。",
      },
      {
        type: "table",
        headers: ["输入片段", "字段值", "关键规则"],
        rows: [
          ["Ada,42", "Ada 与 42", "普通字段按逗号分隔"],
          ["\"Doe, Jane\",42", "Doe, Jane 与 42", "引号内的逗号不是分隔符"],
          ["\"He said \"\"hi\"\"\",42", "He said \"hi\" 与 42", "两个双引号表示一个字面双引号"],
          ["\"multi\\nline\",42", "multi 换行 line 与 42", "引号内的换行属于字段内容"],
          ["\"\",42", "空串与 42", "一对空引号表示空字段，而不是缺失"],
        ],
      },
      {
        type: "code",
        title: "朴素切分为什么会失败",
        code: `// 输入： "Doe, Jane",42
std::istringstream row(line);
std::string field;
while (std::getline(row, field, ',')) {
    // 依次得到 "Doe、 Jane" 与 42，
    // 引号没有被去掉，逗号也切错了位置
}`,
      },
      {
        type: "p",
        text: "正确的解析器是一个小状态机。它至少需要区分四种状态：字段开始、无引号字段、引号字段内部、引号刚结束。字段开始时看到双引号才进入引号模式；引号内部看到两个连续双引号就写入一个字面双引号并继续；看到单个双引号则离开引号模式；离开引号后只允许逗号、换行或文件结束。无引号模式遇到逗号或换行就结束当前字段。状态决定了每个字符是数据还是语法。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "字段开始", text: "清空当前字段；若首字符是双引号则进入引号模式，否则按无引号字段处理" },
          { key: "02", title: "无引号字段", text: "逗号结束字段，换行结束记录；其余字符原样追加" },
          { key: "03", title: "引号字段", text: "两个连续双引号写入一个字面双引号；单个双引号切换到引号结束状态" },
          { key: "04", title: "引号结束", text: "只接受逗号、换行或文件结束；其它字符说明格式可疑，应报错或保留待查" },
        ],
      },
      {
        type: "code",
        title: "状态机骨架",
        code: `bool inQuotes = false;
bool afterQuote = false;
std::string field;
std::vector<std::string> fields;

for (std::size_t i = 0; i < input.size(); ++i) {
    const char c = input[i];
    if (inQuotes) {
        if (c == '"') {
            if (i + 1 < input.size() && input[i + 1] == '"') {
                field.push_back('"');
                ++i;
            } else {
                inQuotes = false;
                afterQuote = true;
            }
        } else {
            field.push_back(c);
        }
        continue;
    }
    if (afterQuote && c == ',') {
        fields.push_back(field);
        field.clear();
        afterQuote = false;
        continue;
    }
    if (c == ',') {
        fields.push_back(field);
        field.clear();
    } else if (c == '\\n') {
        fields.push_back(field);
        field.clear();
        // 一条记录结束
    } else {
        field.push_back(c);
    }
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "引号只在字段开头有特殊含义",
        text: "无引号字段中间出现的双引号按普通字符处理，不要一看到双引号就切换状态。反过来，引号结束后若紧跟非逗号、非换行的字符，说明这份 CSV 不符合约定，应该记录下来而不是悄悄拼回去。字段前后的空格也不会被自动删除：是否 trim 取决于业务，解析器不应替调用方做决定。",
      },
      {
        type: "h",
        text: "记录边界不是行边界",
      },
      {
        type: "p",
        text: "因为引号字段可以包含换行，按 getline 逐行读取会直接把一条记录拆成两条。要完整支持 CSV，必须读入整个字符流，或者写一个流式状态机，把换行也交给状态判断。Windows 导出的文件常用回车加换行作为记录分隔，解析时应在记录结束时去掉末尾的回车，而不是在字段内部随意删除。文件末尾可能没有换行，最后一条记录仍要提交；UTF-8 BOM 也需要在开头识别并跳过，否则第一个列名会多出不可见字节。",
      },
      {
        type: "code",
        title: "一次性读入全部字符",
        code: `#include <iostream>
#include <iterator>
#include <string>

std::string input((std::istreambuf_iterator<char>(std::cin)),
                  std::istreambuf_iterator<char>());

// 大文件应改为固定大小的缓冲区分块读取，
// 但状态机需要跨块保留 inQuotes、field 与 fields。`,
      },
      {
        type: "p",
        text: "字段拆分完成后还要做类型转换与业务校验。整数解析推荐 std::from_chars：它不抛异常、不分配、不受 locale 影响，并且能通过返回的指针判断是否整段消费。只检查转换是否成功是不够的，像 12abc 这样的输入会成功解析出 12，必须要求指针到达字符串末尾。字段数量错误、数字非法、取值越界应该分别报错，并带上记录序号，否则用户无法定位问题行。",
      },
      {
        type: "list",
        items: [
          "明确分隔符、引号规则与是否允许引号内换行",
          "统一处理 CRLF、末尾无换行与 UTF-8 BOM",
          "先校验字段数量，再做类型转换与范围检查",
          "保留原始记录号，错误信息要能定位到具体行",
          "限制单字段与单条记录的最大长度，防止内存被拖垮",
          "用真实导出文件做回归测试，而不是只测手写的理想样例",
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "导出 CSV 时的公式注入",
        text: "如果字段来自用户输入，而值以等号、加号、减号或艾特符号开头，电子表格软件可能把它当作公式执行。这不是解析器的问题，而是导出环节的安全边界。常见缓解方式是在危险前缀前加一个单引号或空格、强制把字段当作文本，并在导入导出文档里说明。不要把未经处理的用户输入直接拼进 CSV 再交给办公软件打开。",
      },
    ],
    deepDive: [
      { type: "h", text: "RFC 4180 没规定的部分才是工程难点" },
      {
        type: "p",
        text: "RFC 4180 规定了逗号分隔、双引号包裹与双引号转义，但现实世界还有分号分隔、制表符分隔、反斜杠转义、字段前后空格、注释行和不等长的列。真正难的不是写状态机，而是决定兼容范围：遇到引号结束后还有杂字符，是报错、原样保留还是尽力修复；遇到字段数不一致，是整份文件失败还是跳过该行。把这些策略写进文档并用测试固定下来，比追求一个「什么都能读」的解析器更可靠。性能方面，逐字符状态机本身已经是线性的，瓶颈通常在字符串分配与拷贝。可以用 string_view 指向输入缓冲区，等字段真正需要拥有数据时再构造 string；但要注意输入缓冲区在解析期间必须保持有效。流式解析适合超大文件，代价是状态要跨读取块保存；一次性读入实现简单，却要求文件能放进内存。选择哪一种，取决于文件大小上限与延迟要求，而不是个人偏好。",
      },
      {
        type: "code",
        title: "严格解析整数",
        code: `#include <charconv>
#include <string>

bool parseInt(const std::string& text, int& value) {
    const char* begin = text.data();
    const char* end = text.data() + text.size();
    const auto [ptr, ec] = std::from_chars(begin, end, value);
    return ec == std::errc{} && ptr == end;
}`,
      },
    ],
    exercise: {
      title: "CSV 记录解析器",
      brief:
        "从标准输入读取整份 CSV，首行是 id,name,score。解析带引号、逗号、双引号转义与引号内换行的字段，输出去掉引号后的记录，并统计有效行与总分。",
      requirements: [
        "读取整个标准输入，用状态机解析；支持双引号包裹的字段、两个连续双引号表示一个字面双引号，以及引号内的换行",
        "记录分隔符为换行，兼容回车加换行；完全为空的行跳过，字段内的空格原样保留",
        "首条记录必须是 id,name,score 三列，否则输出 header invalid 并结束",
        "数据行字段数不是 3 时输出 row i error fields=N；id 或 score 不是完整整数时输出 row i error number",
        "有效行输出 row 后接记录号、id、name 与 score 字段，name 中的双引号写成两个连续双引号；空名字输出一对空引号",
        "最后输出 rows N valid V errors E total_score S；i 从 1 开始，按数据记录计数",
      ],
      starter: `#include <iostream>
#include <iterator>
#include <string>
#include <vector>

int main() {
    std::string input((std::istreambuf_iterator<char>(std::cin)),
                      std::istreambuf_iterator<char>());

    std::vector<std::vector<std::string>> records;
    std::vector<std::string> fields;
    std::string field;
    bool inQuotes = false;

    // TODO: 用状态机逐字符解析 input，填满 records

    // TODO: 校验表头，转换 id 与 score，输出记录与汇总

    return 0;
}`,
      solution: `#include <charconv>
#include <iostream>
#include <iterator>
#include <string>
#include <vector>

int main() {
    std::string input((std::istreambuf_iterator<char>(std::cin)),
                      std::istreambuf_iterator<char>());

    std::vector<std::vector<std::string>> records;
    std::vector<std::string> fields;
    std::string field;
    bool inQuotes = false;
    bool afterQuote = false;

    for (std::size_t i = 0; i < input.size(); ++i) {
        const char c = input[i];
        if (inQuotes) {
            if (c == '"') {
                if (i + 1 < input.size() && input[i + 1] == '"') {
                    field.push_back('"');
                    ++i;
                } else {
                    inQuotes = false;
                    afterQuote = true;
                }
            } else {
                field.push_back(c);
            }
            continue;
        }

        if (afterQuote) {
            if (c == ',') {
                fields.push_back(field);
                field.clear();
                afterQuote = false;
            } else if (c == '\\n') {
                fields.push_back(field);
                records.push_back(fields);
                fields.clear();
                field.clear();
                afterQuote = false;
            } else if (c == '\\r') {
                // 记录末尾的回车由随后的换行统一处理
            } else {
                field.push_back(c);
            }
            continue;
        }

        if (c == '"' && field.empty()) {
            inQuotes = true;
        } else if (c == ',') {
            fields.push_back(field);
            field.clear();
        } else if (c == '\\n') {
            if (!field.empty() && field.back() == '\\r') field.pop_back();
            if (!field.empty() || !fields.empty()) {
                fields.push_back(field);
                records.push_back(fields);
                fields.clear();
            }
            field.clear();
        } else {
            field.push_back(c);
        }
    }

    if (!field.empty() && field.back() == '\\r') field.pop_back();
    if (!field.empty() || !fields.empty()) {
        fields.push_back(field);
        records.push_back(fields);
    }

    if (records.empty() || records[0].size() != 3 ||
        records[0][0] != "id" || records[0][1] != "name" || records[0][2] != "score") {
        std::cout << "header invalid\\n";
        return 0;
    }

    const auto parseInt = [](const std::string& text, int& out) {
        const char* begin = text.data();
        const char* end = text.data() + text.size();
        const auto [ptr, ec] = std::from_chars(begin, end, out);
        return ec == std::errc{} && ptr == end;
    };

    long long valid = 0;
    long long errors = 0;
    long long totalScore = 0;

    for (std::size_t r = 1; r < records.size(); ++r) {
        const auto& row = records[r];
        if (row.size() != 3) {
            ++errors;
            std::cout << "row " << r << " error fields=" << row.size() << '\\n';
            continue;
        }

        int id = 0;
        int score = 0;
        if (!parseInt(row[0], id) || !parseInt(row[2], score)) {
            ++errors;
            std::cout << "row " << r << " error number\\n";
            continue;
        }

        ++valid;
        totalScore += score;
        std::cout << "row " << r << " id=" << id << " name=";
        std::cout << '"';
        for (const char ch : row[1]) {
            if (ch == '"') std::cout << '"' << '"';
            else std::cout << ch;
        }
        std::cout << '"' << " score=" << score << '\\n';
    }

    std::cout << "rows " << (records.size() - 1) << " valid " << valid
              << " errors " << errors << " total_score " << totalScore << '\\n';
    return 0;
}`,
      hint: "先处理引号内部：连续两个双引号写入一个字面双引号，单个双引号只负责关闭字段。引号关闭后要单独记住这个状态，才能正确接受逗号与换行。行尾回车只在记录结束时去掉，字段内部的回车要保留。",
      success: "你已经把一份带语法结构的文本拆成了类型明确的记录。解析器的可靠性，不取决于样例多漂亮，而取决于边界条件是否被逐条说清。",
      tests: [
        {
          name: "基础三行",
          stdin: "id,name,score\n1,Ada,90\n2,Bob,80\n3,Cyd,70\n",
          expected:
            "row 1 id=1 name=\"Ada\" score=90\nrow 2 id=2 name=\"Bob\" score=80\nrow 3 id=3 name=\"Cyd\" score=70\nrows 3 valid 3 errors 0 total_score 240\n",
        },
        {
          name: "引号、逗号与双引号转义",
          stdin:
            "id,name,score\n1,\"Doe, Jane\",88\n2,\"He said \"\"hi\"\"\",77\n3,Plain,66\n",
          expected:
            "row 1 id=1 name=\"Doe, Jane\" score=88\nrow 2 id=2 name=\"He said \"\"hi\"\"\" score=77\nrow 3 id=3 name=\"Plain\" score=66\nrows 3 valid 3 errors 0 total_score 231\n",
        },
        {
          name: "空字段与字段数错误",
          stdin: "id,name,score\n1,,10\n2,NoScore,\n3,Too,Many,9\n4,Good,42\n",
          expected:
            "row 1 id=1 name=\"\" score=10\nrow 2 error number\nrow 3 error fields=4\nrow 4 id=4 name=\"Good\" score=42\nrows 4 valid 2 errors 2 total_score 52\n",
        },
        {
          name: "综合：CRLF、空白与空行",
          stdin:
            "id,name,score\r\n10,\"Line, one\",5\r\n11,\" quote \"\"x\"\" \",6\r\n12,  padded  ,7\r\n\r\n13,last,8\r\n",
          expected:
            "row 1 id=10 name=\"Line, one\" score=5\nrow 2 id=11 name=\" quote \"\"x\"\" \" score=6\nrow 3 id=12 name=\"  padded  \" score=7\nrow 4 id=13 name=\"last\" score=8\nrows 4 valid 4 errors 0 total_score 26\n",
        },
        {
          name: "综合：引号内换行与错误行",
          stdin:
            "id,name,score\n20,\"multi\nline\",9\n21,\"a,b\",10\n22,oops\n23,\"\",11\n",
          expected:
            "row 1 id=20 name=\"multi\nline\" score=9\nrow 2 id=21 name=\"a,b\" score=10\nrow 3 error fields=2\nrow 4 id=23 name=\"\" score=11\nrows 4 valid 3 errors 1 total_score 30\n",
        },
      ],
    },
    quiz: [
      {
        q: "在带引号的 CSV 字段里，表示一个字面双引号的正确写法是？",
        options: ["一个反斜杠加双引号", "两个连续的双引号", "一个单引号", "不需要转义"],
        answer: 1,
        explanation:
          "CSV 不使用反斜杠转义。引号字段内部的两个连续双引号表示一个字面双引号，单个双引号则表示字段结束。",
      },
      {
        q: "为什么不能直接用逗号 split 整行来解析 CSV？",
        options: [
          "引号字段里可以出现逗号，字段里还可能包含换行，记录边界必须由引号状态决定",
          "std::getline 不支持逗号分隔",
          "逗号在 UTF-8 中是非法字符",
          "split 一定会抛异常",
        ],
        answer: 0,
        explanation:
          "按逗号切分无法区分语法逗号与字段内容里的逗号，也无法处理引号内的换行。必须先判断是否在引号内部，再决定逗号与换行的含义。",
      },
    ],
    interview: [
      {
        q: "如何设计一个健壮且可维护的 CSV 解析器？",
        a: "用显式状态机逐字符解析，状态至少覆盖字段开始、无引号字段、引号内部与引号结束；区分语法逗号与数据逗号，支持双引号转义和引号内换行，统一处理 CRLF 与 BOM。解析层只负责拆字段，类型转换与业务校验放在上层，错误信息带记录号。对超大文件采用流式读取并让状态跨缓冲块保存，同时限制单字段长度。最后用真实导出文件、畸形输入和黄金输出做回归测试。",
      },
      {
        q: "CSV 导出时的公式注入是什么？应该如何缓解？",
        a: "当用户可控的字段以等号、加号、减号或艾特符号开头时，电子表格软件可能把单元格当作公式执行，造成数据泄露或命令执行。缓解方式包括在危险前缀前加单引号或空格、把字段强制作为文本导出、对制表符与回车等控制字符做转义，并在文档中说明导入风险。这不是 CSV 语法问题，而是导出环节的安全边界，不能只靠解析器解决。",
      },
    ],
  },
];
