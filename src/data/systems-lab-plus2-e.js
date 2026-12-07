// Native Lab · 系统篇扩建 E 卷：ABI 深水区与交叉编译
// 六课均归入 curriculum.js 的 systems-abi（ABI、安全与工具）。
// 纯 C++20、stdin/stdout、确定性输入，无第三方依赖与文件系统访问。

export const SYSTEMS_LAB_PLUS2_E_LESSONS = [
  {
    id: "abi-struct",
    trackId: "systems",
    chapter: "37 / ABI：结构体",
    title: "结构体的二进制形状：偏移、填充与跨语言契约",
    subtitle: "sizeof 只是结果，偏移、填充字节与对齐规则才是 ABI 契约本身。",
    difficulty: 3,
    minutes: 26,
    tags: ["ABI", "struct", "padding", "offsetof", "serialization"],
    objectives: [
      "按对齐规则算出每个字段的偏移、结构体大小与填充位置",
      "解释填充字节为何不确定，以及 memcmp、哈希与直接发送结构体的风险",
      "用固定宽度类型、静态断言与逐字段序列化设计稳定的跨语言结构体",
    ],
    concepts: [
      {
        type: "p",
        text: "结构体在源码里是一组有名字的字段，在二进制里却是一段带空洞的字节。编译器按每个字段的对齐要求放置它：字段偏移必须是自身对齐的整数倍，结构体总大小必须是最大字段对齐的整数倍。源码兼容只保证重新编译能通过，二进制兼容要求这些偏移与大小在调用方与被调方之间完全一致。ABI 一旦发布，字段顺序、类型宽度和对齐方式就被写进了所有已编译的目标文件。",
      },
      {
        type: "code",
        title: "把布局写成编译期断言",
        code: `#include <cstddef>
#include <cstdint>

struct Header {
    std::uint8_t  tag;      // offset 0
    std::uint32_t length;   // 对齐到 4，offset 4
    std::uint64_t stamp;    // 对齐到 8，offset 8
};

static_assert(offsetof(Header, tag) == 0);
static_assert(offsetof(Header, length) == 4);
static_assert(offsetof(Header, stamp) == 8);
static_assert(sizeof(Header) == 16);
static_assert(alignof(Header) == 8);`,
      },
      {
        type: "table",
        headers: ["类型", "LP64 大小/对齐", "ILP32 大小/对齐", "ABI 备注"],
        rows: [
          ["char", "1 / 1", "1 / 1", "唯一宽度由标准固定的整型"],
          ["short", "2 / 2", "2 / 2", "通常 16 位"],
          ["int", "4 / 4", "4 / 4", "通常 32 位"],
          ["long", "8 / 8", "4 / 4", "跨平台最危险的整型"],
          ["long long", "8 / 8", "8 / 8", "至少 64 位"],
          ["指针", "8 / 8", "4 / 4", "决定整个结构体布局"],
        ],
      },
      {
        type: "p",
        text: "填充字节不是零，也不是任何确定值。编译器只负责让字段落在正确偏移，padding 里可能是上一次栈帧留下的数据、堆分配器的元数据，甚至密钥片段。赋值语句只写字段本身，不会顺手清空字段之间的空洞。于是同一个结构体在不同进程、不同调用路径下可能拥有不同的字节表示，而它的字段值却完全相同。",
      },
      {
        type: "code",
        title: "先清零，再逐字段赋值",
        code: `Header header{};
header.tag = 1;
header.length = payload.size();
header.stamp = now;

// 需要整块字节时，用明确的缓冲区承接
std::array<std::byte, sizeof(Header)> wire{};
std::memcpy(wire.data(), &header, sizeof(Header));

// 但跨机器发送仍不安全的字段：长度、时间戳的字节序
// 更稳妥的做法是逐字段写入固定宽度的小端编码`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要对带填充的结构体做 memcmp",
        text: "memcmp 比较的是字节，不是字段。两个字段值完全相同的对象，只要 padding 不同就会判为不等。把结构体直接哈希、直接写入文件或直接通过网络发送，还会把 padding 里的残留内存一起泄露出去，这类问题在安全审计里通常按信息泄露处理。",
      },
      {
        type: "p",
        text: "在结构体中间插入字段、交换两个字段的顺序、把 int 改成 long、把枚举的底层类型从 int 换成 uint8_t，都会改变后续字段的偏移与总大小。调用方按旧头文件计算偏移，被调方按新头文件读写，结果不是编译错误，而是运行期读错字段。这正是 ABI 破坏最典型的形态：源码全部重新编译时一切正常，只有预编译的二进制暴露问题。",
      },
      {
        type: "list",
        items: [
          "跨模块边界的结构体只使用固定宽度类型：int32_t、uint64_t，而不是 int、long",
          "发布后不重排、不删除字段；新增字段只追加到末尾，并用保留字段占位",
          "在头文件里用 static_assert 固定 offsetof、sizeof 与 alignof",
          "首字段放一个 version 或 size 字段，让接收方能识别布局版本",
          "需要紧凑传输时逐字段编码，不直接发送内存映像",
          "结构体内部避免出现 std::string、std::vector 等实现相关的类型",
        ],
      },
      {
        type: "p",
        text: "packed 属性会移除字段之间的填充，让结构体按 1 字节对齐。它能让布局变得紧凑，也会制造未对齐访问：在 x86 上只是变慢，在某些 ARM 配置上会触发总线错误，取字段地址还会产生未定义行为。更隐蔽的问题是 packed 具有传染性，一个 packed 结构体被别的结构体包含时，对齐要求会一起改变。除非在解析外部二进制格式且逐字节读取，否则不要用 packed 设计公开接口。",
      },
      {
        type: "table",
        headers: ["变更", "是否破坏 ABI", "原因"],
        rows: [
          ["末尾追加字段", "破坏 sizeof，但旧字段偏移不变", "调用方按旧大小分配或拷贝"],
          ["中间插入字段", "破坏", "后续所有偏移改变"],
          ["交换字段顺序", "破坏", "同类型字段也无法互换语义"],
          ["int 改 int32_t", "通常不破坏", "在常见平台宽度相同"],
          ["int 改 long", "破坏", "宽度与对齐同时改变"],
          ["加 packed", "破坏", "对齐与布局整体改变"],
        ],
      },
      {
        type: "p",
        text: "跨语言边界时，C++ 的类布局、名字修饰和异常模型都不属于通用 ABI。JNI、FFI、共享内存和网络协议只应看到 extern C 的扁平结构体与不透明句柄。bool 的大小、枚举的底层类型、位域的顺序在不同编译器之间都可能不同，接口里应换成 uint8_t 与 uint32_t。所有权与生命周期也要写清楚：谁分配、谁释放、字符串是拷贝还是借用。",
      },
      {
        type: "p",
        text: "工程上的收尾动作是把布局假设变成可执行的检查：头文件里放静态断言，CI 里对关键结构体打印 sizeof 与 offsetof，跨版本升级时保留旧布局的兼容测试。这样做不会让 ABI 永远不变，但能让变化在提交时暴露，而不是在用户的崩溃现场暴露。",
      },
    ],
    deepDive: [
      { type: "h", text: "从内存映像到 wire format" },
      {
        type: "p",
        text: "内存映像适合同一台机器、同一个进程族内的快速传递，wire format 适合跨机器、跨版本、跨语言的长期契约。两者之间隔着一层显式编码：固定小端字节序、固定字段宽度、显式长度前缀、逐字段写入。编码层多做一次拷贝，换来的是布局不再受编译器、对齐规则和语言运行时影响。协议字段一旦发布，就只能追加不能重排，这与结构体 ABI 的规则完全一致。如果确实需要直接映射共享内存，至少要做三件事：用固定宽度类型、用 static_assert 锁死偏移、在映射区头部记录布局版本与结构体大小。读取方先校验版本与大小，再决定是否按该布局解释内存。不要把指针写进共享结构体，因为不同进程的地址空间里同一个指针没有任何意义。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "sizeof 不是版本号",
        text: "用 sizeof 判断布局版本只在追加字段时勉强有效。字段重排、类型替换、对齐变化都可能保持相同大小却改变语义。显式的 layout_version 字段配合静态断言，才能表达真正的兼容边界。",
      },
    ],
    exercise: {
      title: "结构体内存映像导出器",
      brief:
        "按标准对齐规则排布字段，输出结构体大小、对齐、每个字段的字节偏移，以及带零填充的完整字节映像。字节按小端序输出，负值用补码。",
      requirements: [
        "读取整数 n，随后 n 行：类型与十进制值，类型为 char、short、int、long、ptr",
        "char 占 1 字节，short 占 2 字节，int 占 4 字节，long 与 ptr 占 8 字节，各自按自身大小对齐",
        "字段之间与结构体末尾的填充字节一律输出 00",
        "依次输出 size、align、offset、bytes 四行，数值用空格分隔",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct TypeInfo {
    std::uint64_t size;
    std::uint64_t align;
};

TypeInfo infoFor(const std::string& type) {
    if (type == "char") return {1, 1};
    if (type == "short") return {2, 2};
    if (type == "int") return {4, 4};
    return {8, 8};
}

int main() {
    int n = 0;
    std::cin >> n;
    std::uint64_t cursor = 0;
    std::vector<std::uint8_t> image;
    // TODO: 逐个字段对齐、记录偏移并写入小端字节
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <string>
#include <vector>

struct TypeInfo {
    std::uint64_t size;
    std::uint64_t align;
};

TypeInfo infoFor(const std::string& type) {
    if (type == "char") return {1, 1};
    if (type == "short") return {2, 2};
    if (type == "int") return {4, 4};
    return {8, 8};
}

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    return (value + alignment - 1) / alignment * alignment;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::uint64_t cursor = 0;
    std::uint64_t maxAlign = 1;
    std::vector<std::uint64_t> offsets;
    std::vector<std::uint8_t> image;

    for (int i = 0; i < n; ++i) {
        std::string type;
        long long value = 0;
        std::cin >> type >> value;

        const TypeInfo info = infoFor(type);
        cursor = alignUp(cursor, info.align);
        offsets.push_back(cursor);

        if (image.size() < cursor) image.resize(cursor, 0);
        const std::uint64_t bits = static_cast<std::uint64_t>(value);
        for (std::uint64_t byte = 0; byte < info.size; ++byte) {
            image.push_back(static_cast<std::uint8_t>((bits >> (8 * byte)) & 0xFF));
        }

        cursor += info.size;
        maxAlign = std::max(maxAlign, info.align);
    }

    const std::uint64_t size = alignUp(cursor, maxAlign);
    image.resize(size, 0);

    std::cout << "size: " << size << '\\n';
    std::cout << "align: " << maxAlign << '\\n';
    std::cout << "offset:";
    for (std::uint64_t offset : offsets) std::cout << ' ' << offset;
    std::cout << '\\n';
    std::cout << "bytes:";
    for (std::uint8_t byte : image) {
        std::cout << ' ' << std::hex << std::setw(2) << std::setfill('0')
                  << static_cast<int>(byte);
    }
    std::cout << std::dec << '\\n';
    return 0;
}`,
      hint: "每放一个字段前先把 cursor 向上对齐到该字段的对齐值，记录此时偏移；填充字节就是 cursor 跳过的那段。最后用最大对齐把总大小向上取整，并用 resize 补齐末尾。",
      success: "你已经把编译器脑中的布局算法写成了代码。接下来进入位域，看看同一套规则在更细的比特粒度上如何失效。",
      tests: [
        {
          name: "char-int-char 的填充",
          stdin: `3
char 65
int 16909060
char 66
`,
          expected: `size: 12
align: 4
offset: 0 4 8
bytes: 41 00 00 00 04 03 02 01 42 00 00 00
`,
        },
        {
          name: "short 与 long 的对齐空洞",
          stdin: `2
short 258
long 1
`,
          expected: `size: 16
align: 8
offset: 0 8
bytes: 02 01 00 00 00 00 00 00 01 00 00 00 00 00 00 00
`,
        },
        {
          name: "指针后接窄字段",
          stdin: `3
ptr 255
char 66
int 5
`,
          expected: `size: 16
align: 8
offset: 0 8 12
bytes: ff 00 00 00 00 00 00 00 42 00 00 00 05 00 00 00
`,
        },
        {
          name: "综合：负值的补码与填充",
          stdin: `4
char -1
int -2
short -3
char 4
`,
          expected: `size: 12
align: 4
offset: 0 4 8 10
bytes: ff 00 00 00 fe ff ff ff fd ff 04 00
`,
        },
        {
          name: "综合：重排字段压缩空洞",
          stdin: `5
char 1
char 2
short 3
int 4
long 5
`,
          expected: `size: 16
align: 8
offset: 0 1 2 4 8
bytes: 01 02 03 00 04 00 00 00 05 00 00 00 00 00 00 00
`,
        },
      ],
    },
    quiz: [
      {
        q: "结构体总大小为什么常常比字段大小之和大？",
        options: [
          "编译器为每个字段额外保存名字",
          "字段偏移要满足对齐，末尾要补齐到最大对齐的整数倍",
          "C++ 标准要求结构体至少 16 字节",
          "为了给虚函数表留位置",
        ],
        answer: 1,
        explanation:
          "字段必须落在自身对齐的整数倍偏移上，结构体总大小也必须是最大对齐的整数倍，数组中的下一个元素才能保持对齐。",
      },
      {
        q: "两个字段值完全相同的结构体，为什么 memcmp 可能返回不等？",
        options: [
          "memcmp 会跳过第一个字节",
          "padding 字节的值不确定，赋值不会清空它们",
          "memcmp 只比较指针",
          "结构体必须先转成字符串",
        ],
        answer: 1,
        explanation:
          "赋值只写字段本身，padding 保留原有内存内容；两个对象的 padding 不同就会导致字节比较不等。",
      },
    ],
    interview: [
      {
        q: "如果要设计一个跨语言、跨版本稳定的结构体 ABI，你会怎么做？",
        a: "只用固定宽度整型与不透明句柄，禁用 STL 类型与裸指针；首字段放 layout_version 与 total_size；字段只追加不重排；在头文件里用 static_assert 固定 offsetof、sizeof、alignof；跨机器传输时逐字段编码为固定小端序，并显式写出长度。接收方先校验版本与大小，再解释后续字段。最后用兼容性测试固定旧布局，防止后续提交悄悄破坏。",
      },
      {
        q: "字段重排为什么在源码层面看不出问题，却会破坏已编译的调用方？",
        a: "调用方在编译时把字段偏移直接编进指令，例如 mov 0x8(%rdi)。重排后被调方按新偏移读写，调用方仍按旧偏移访问，类型系统完全看不到这层契约。只有所有代码用同一份新头文件重新编译，偏移才会同步更新；预编译的库、插件或跨进程共享内存不会自动更新。",
      },
    ],
  },
  {
    id: "abi-bitfield",
    trackId: "systems",
    chapter: "38 / ABI：位域",
    title: "位域布局：分配单元、零宽边界与实现定义",
    subtitle: "位域不是简单的按位打包，分配单元与跨单元规则共同决定每个比特落在哪里。",
    difficulty: 3,
    minutes: 26,
    tags: ["bitfield", "ABI", "allocation-unit", "layout", "implementation-defined"],
    objectives: [
      "说清位域的分配单元、单元内剩余位数与跨单元规则",
      "解释零宽无名位域如何强制切换分配单元",
      "判断位域布局为何不能作为稳定的网络协议或跨编译器 ABI",
    ],
    concepts: [
      {
        type: "p",
        text: "位域允许把多个小整数塞进同一个存储单元，例如用 1 位表示就绪、3 位表示模式、12 位表示计数。它的语法很简单，布局规则却属于实现定义：标准只规定同一单元内相邻位域的分配顺序由实现决定，跨单元如何推进、能否跨越存储单元边界、零宽位域如何影响对齐，都没有统一答案。把位域布局当成可移植契约，是系统代码里常见的错误假设。",
      },
      {
        type: "code",
        title: "一个典型的标志结构",
        code: `#include <cstdint>

struct Flags {
    std::uint32_t ready : 1;   // 第 0 位
    std::uint32_t mode  : 3;   // 第 1 到 3 位
    std::uint32_t count : 12;  // 第 4 到 15 位
    std::uint32_t       : 0;   // 强制从下一个 32 位单元开始
    std::uint32_t flag  : 1;   // 新单元的第 0 位
};`,
      },
      {
        type: "p",
        text: "在 Itanium C++ ABI（GCC 与 Clang 在 Linux、macOS、Android 上遵循）里，位域按声明类型的大小划分分配单元。一个 32 位类型的位域只能落在某个 32 位单元的边界内，不能跨越单元边界；如果当前单元剩余位数不够，编译器就跳到下一个单元边界继续放置。单元内部的比特顺序则由目标平台的小端或大端决定。",
      },
      {
        type: "table",
        headers: ["声明类型", "分配单元", "对齐", "典型用途"],
        rows: [
          ["uint8_t", "8 位", "1 字节", "紧凑标志字节"],
          ["uint16_t", "16 位", "2 字节", "协议头标志"],
          ["uint32_t", "32 位", "4 字节", "寄存器映射"],
          ["uint64_t", "64 位", "8 字节", "页表项、描述符"],
          ["unsigned int", "通常 32 位", "4 字节", "但宽度由实现决定"],
        ],
      },
      {
        type: "p",
        text: "零宽无名位域是一个纯布局指令：它不占存储，也不产生可访问的名字，只把当前游标向上推进到声明类型的下一个分配单元边界。它常被用来让两组标志从不同的 32 位字开始，方便硬件按字访问。需要注意，零宽位域必须无名；给零宽位域起名字在 C++ 中是非法声明。",
      },
      {
        type: "p",
        text: "跨单元规则是布局差异的主要来源。假设当前游标停在某个 32 位单元的第 30 位，接下来要放一个 4 位字段，剩余只有 2 位，放不下。Itanium ABI 的做法是跳到下一个 32 位边界，而不是把这 4 位拆成两段。某些编译器的 packed 模式则允许跨越单元，甚至跨越字节，这会让布局与默认模式完全不同。",
      },
      {
        type: "code",
        title: "布局模拟的核心三步",
        code: `std::uint64_t unitBits = 8 * sizeof(DeclaredType);
std::uint64_t cursor = 0;

// 1. 零宽位域：只推进到下一个单元边界
if (width == 0) {
    cursor = alignUp(cursor, unitBits);
    continue;
}

// 2. 当前单元剩余空间不足：跳到下一个单元
if (cursor % unitBits != 0 &&
    unitBits - cursor % unitBits < width) {
    cursor = alignUp(cursor, unitBits);
}

// 3. 在 cursor 处放置，随后推进 width 位
offset = cursor;
cursor += width;`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "位域不是 wire format",
        text: "网络协议与文件格式里的位字段有明确的字节序与位序定义，必须用移位和掩码逐位读写。直接把位域结构体 memcpy 到报文里，布局会随编译器、目标架构和优化选项变化，字节序也无法控制。协议解析代码应当显式写出第几位到第几位，而不是依赖语言层面的位域。",
      },
      {
        type: "p",
        text: "位域的符号性也会制造意外。声明为 int 的 1 位位域只能表示 0 和 -1，因为带符号的 1 位补码里没有正数 1 的位置；要表示布尔值应使用 unsigned 或 bool。位域的取值范围由宽度决定，赋值超出范围时按实现定义的方式截断或符号扩展，不能假设它会饱和。",
      },
      {
        type: "p",
        text: "位域没有地址，不能对单个位域取地址或绑定引用，也不能把它传给需要指针的接口。编译器更新一个位域时通常要对整个存储单元做读取、掩码、写回，因此两个线程同时写同一个单元里的不同位域，即使逻辑上互不相干，也可能互相覆盖。C++ 内存模型把相邻位域视为独立内存位置，但现实中的读改写仍然需要同步；高并发场景应改用独立的原子变量或显式加锁。",
      },
      {
        type: "p",
        text: "不同编译器对同一位域声明的布局可能不同，同一编译器的不同目标架构也可能不同。ARM 与 x86 的字节序、位序、单元推进策略都可能产生差异。跨平台代码若必须使用位域，应把它限制在单个编译单元内部，并在边界处转换为显式的整数编码；对外暴露的接口只使用 uint32_t 这样的完整类型。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么标准不统一位域布局" },
      {
        type: "p",
        text: "位域最初服务于硬件寄存器映射与编译器内部数据结构，各平台的指令集对位操作的支持差异很大。有的架构擅长从高位开始分配，有的从低位开始；有的允许跨字节，有的要求按字对齐。标准选择把这些细节留给实现，换取编译器针对目标平台生成最高效的代码。代价是位域天然不适合作为跨平台的二进制接口。即便在同一平台，优化等级与 packed 属性也会改变布局。调试版与发布版如果对同一个头文件的宏展开不同，位域结构体的大小就可能不一致，跨模块传递时直接错位。把位域布局纳入 ABI 检查，至少要在 CI 中固定编译器版本与目标三元组，并对关键结构体做静态断言。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要用位域解析外部输入",
        text: "外部输入的字节序、位序由协议规定，与编译器布局无关。用位域直接映射报文，会在大小端、位序和对齐上同时出错，还可能因为未对齐访问触发崩溃。正确做法是先读入字节数组，再用移位与掩码提取字段。",
      },
    ],
    exercise: {
      title: "位域布局模拟器",
      brief:
        "按 Itanium ABI 的分配单元规则模拟一组位域的布局：零宽位域推进到下一个单元边界，放不下的字段跳到下一个单元，最后按最大对齐把结构体大小向上取整。",
      requirements: [
        "读取整数 n，随后 n 行：类型与宽度，类型为 u8、u16、u32、u64，宽度为 0 到该类型位数",
        "零宽位域不占存储，只把游标推进到该类型分配单元的下一个边界",
        "非零位域若在当前单元剩余空间放不下，先跳到下一个单元边界再放置",
        "输出 size（字节）、align（字节）、used（比特）与 offset（非零位域的比特偏移）四行",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

struct Unit {
    std::uint64_t bits;
    std::uint64_t align;
};

Unit unitFor(const std::string& type) {
    if (type == "u8") return {8, 1};
    if (type == "u16") return {16, 2};
    if (type == "u32") return {32, 4};
    return {64, 8};
}

int main() {
    int n = 0;
    std::cin >> n;
    std::uint64_t cursor = 0;
    std::vector<std::uint64_t> offsets;
    // TODO: 处理零宽位域、跨单元与普通放置
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

struct Unit {
    std::uint64_t bits;
    std::uint64_t align;
};

Unit unitFor(const std::string& type) {
    if (type == "u8") return {8, 1};
    if (type == "u16") return {16, 2};
    if (type == "u32") return {32, 4};
    return {64, 8};
}

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    return (value + alignment - 1) / alignment * alignment;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::uint64_t cursor = 0;
    std::uint64_t maxAlign = 1;
    std::vector<std::uint64_t> offsets;

    for (int i = 0; i < n; ++i) {
        std::string type;
        std::uint64_t width = 0;
        std::cin >> type >> width;

        const Unit unit = unitFor(type);
        maxAlign = std::max(maxAlign, unit.align);

        if (width == 0) {
            cursor = alignUp(cursor, unit.bits);
            continue;
        }
        if (cursor % unit.bits != 0 && unit.bits - cursor % unit.bits < width) {
            cursor = alignUp(cursor, unit.bits);
        }
        offsets.push_back(cursor);
        cursor += width;
    }

    const std::uint64_t used = cursor;
    const std::uint64_t size = alignUp((used + 7) / 8, maxAlign);

    std::cout << "size: " << size << '\\n';
    std::cout << "align: " << maxAlign << '\\n';
    std::cout << "used: " << used << '\\n';
    std::cout << "offset:";
    for (std::uint64_t offset : offsets) std::cout << ' ' << offset;
    std::cout << '\\n';
    return 0;
}`,
      hint: "先更新最大对齐，再处理宽度。零宽分支只做对齐；非零分支先判断当前单元剩余位数是否够放，不够就跳到下一个单元边界，然后记录偏移并推进宽度。",
      success: "你已经能预测编译器如何摆放位域，也看到了它与协议字节序的鸿沟。下一课转向可变参数，看看调用方与被调方如何在类型信息缺失时仍然对齐寄存器。",
      tests: [
        {
          name: "八位单元里跨单元的六位字段",
          stdin: `3
u8 3
u8 6
u8 3
`,
          expected: `size: 3
align: 1
used: 19
offset: 0 8 16
`,
        },
        {
          name: "三十二位单元内的二十位字段",
          stdin: `2
u32 20
u32 20
`,
          expected: `size: 8
align: 4
used: 52
offset: 0 32
`,
        },
        {
          name: "零宽位域强制换单元",
          stdin: `3
u16 10
u8 0
u16 6
`,
          expected: `size: 4
align: 2
used: 22
offset: 0 16
`,
        },
        {
          name: "综合：混合基类型的边界",
          stdin: `4
u64 1
u32 31
u8 5
u16 9
`,
          expected: `size: 8
align: 8
used: 46
offset: 0 1 32 37
`,
        },
        {
          name: "综合：零宽位域与跨单元",
          stdin: `4
u8 0
u8 4
u8 0
u16 12
`,
          expected: `size: 4
align: 2
used: 28
offset: 0 16
`,
        },
      ],
    },
    quiz: [
      {
        q: "无名零宽位域的作用是什么？",
        options: [
          "占用一个完整的存储单元",
          "把游标推进到声明类型的下一个分配单元边界",
          "让后续位域按大端存放",
          "关闭结构体对齐",
        ],
        answer: 1,
        explanation:
          "零宽无名位域不占存储，只做对齐：它把当前比特游标推进到该声明类型的下一个分配单元边界。",
      },
      {
        q: "为什么不能把位域结构体直接写入网络报文？",
        options: [
          "位域不能赋值",
          "位域布局与位序是实现定义的，且字节序不可控",
          "网络不允许小于一字节的字段",
          "位域会自动压缩成字符串",
        ],
        answer: 1,
        explanation:
          "分配顺序、跨单元规则、字节序都由实现决定，不同编译器或架构会把同一位域放到不同位置。协议必须用移位与掩码显式编码。",
      },
    ],
    interview: [
      {
        q: "位域布局在 C++ 标准里为什么是 implementation-defined？",
        a: "不同指令集对位操作、字节序和寄存器映射的支持差异很大，标准把分配顺序、跨单元规则、零宽位域的精确效果留给实现，编译器才能为目标架构生成高效代码。代价是位域不能作为跨平台 ABI 或 wire format。工程上应把位域限制在单个编译单元或明确的平台层内，对外只暴露完整整数类型。",
      },
      {
        q: "两个线程分别写同一结构体中相邻的两个位域，需要同步吗？",
        a: "需要。虽然 C++ 内存模型把相邻位域视为不同的内存位置，但编译器更新位域通常要对整个存储单元做读取、掩码、写回，两个线程的读改写会互相覆盖。正确做法是把并发状态拆成独立的原子变量，或用互斥量保护整个单元，不要依赖位域的独立性。",
      },
    ],
  },
  {
    id: "abi-varargs",
    trackId: "systems",
    chapter: "39 / ABI：可变参数",
    title: "可变参数：默认提升与 va_list 的隐形契约",
    subtitle: "调用方按提升后的类型放寄存器，被调方按格式串取，任何不一致都是未定义行为。",
    difficulty: 3,
    minutes: 28,
    tags: ["varargs", "va_list", "default-promotion", "printf", "ABI"],
    objectives: [
      "说清省略号参数的默认实参提升规则与 float、char 的落点",
      "解释 va_start、va_arg、va_end 在 AArch64 与 x86-64 上的大致实现",
      "识别格式串与实参类型不匹配导致的未定义行为，并给出类型安全的替代方案",
    ],
    concepts: [
      {
        type: "p",
        text: "C 风格可变参数函数用省略号接收任意数量的实参，函数体内通过 va_list 逐个取出。语言在这里主动放弃了类型信息：编译器不知道调用方传了几个参数、每个参数是什么类型，唯一能依据的是调用方与被调方共同遵守的 ABI 约定。约定一旦错位，程序不会给出漂亮的类型错误，而是读到错误的寄存器、错误的宽度，甚至直接崩溃。",
      },
      {
        type: "p",
        text: "进入省略号之前，实参先经过默认实参提升：char、signed char、unsigned char、short 以及对应的无符号类型提升为 int；float 提升为 double；bool 提升为 int。其余类型保持不变。这是调用方必须遵守的第一步，也是被调方读参数时的前提。也就是说，va_arg(ap, char) 与 va_arg(ap, float) 在标准里都是错误用法，因为实际放进去的已经是 int 与 double。",
      },
      {
        type: "table",
        headers: ["调用方实参类型", "提升后类型", "va_arg 应读取", "常见错误"],
        rows: [
          ["char / short", "int", "int", "读成 char，宽度不足"],
          ["unsigned short", "int", "int", "读成 unsigned short"],
          ["float", "double", "double", "读成 float，寄存器解释错误"],
          ["bool", "int", "int", "读成 bool"],
          ["int / long", "不变", "对应类型", "%d 与 %ld 混用"],
          ["数组名", "退化为指针", "对应指针类型", "读成数组类型"],
        ],
      },
      {
        type: "p",
        text: "va_list 的具体形态由 ABI 决定。在 AArch64 上，前八个整数参数放在 x0 到 x7，前八个浮点参数放在 v0 到 v7，超出部分放在栈上；可变参数函数通常会在序言里把可能被用到的寄存器保存到一块连续的寄存器保存区，va_list 记录当前整数槽与浮点槽的位置。va_arg 根据请求的类型决定从整数槽还是浮点槽取，并按 8 字节或 16 字节步进。这就是为什么类型错误会读到完全无关的数据：取错类别就取错了槽位。",
      },
      {
        type: "code",
        title: "把 va_list 交给另一个函数",
        code: `#include <cstdarg>

void logValues(const char* format, ...) {
    va_list ap;
    va_start(ap, format);
    vlog(format, ap);   // 传递的是当前读取位置
    va_end(ap);
}

// 需要遍历两遍时，必须复制一份
void logTwice(const char* format, ...) {
    va_list ap;
    va_start(ap, format);
    va_list copy;
    va_copy(copy, ap);
    vlog(format, ap);
    vlog(format, copy);
    va_end(copy);
    va_end(ap);
}`,
      },
      {
        type: "p",
        text: "格式串是可变参数函数的事实契约。printf 家族用 %d 表示 int、%ld 表示 long、%f 表示 double、%s 表示字符指针、%p 表示指针。被调方按格式串逐项调用 va_arg，调用方按实参列表逐个放寄存器。两者对不上时，后面的所有参数都会错位：用 %d 读一个 long 只会读低 32 位，用 %f 读一个 int 会把整数位模式当成浮点数，用 %s 读一个整数会把该整数当地址解引用。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "格式串不匹配不是警告，是未定义行为",
        text: "编译器对字面量格式串通常能给出警告，但格式串来自变量、资源文件或网络时检查会失效。运行时读到错误槽位可能立刻崩溃，也可能安静地输出垃圾数据，甚至在读到伪造指针时造成任意地址读取。安全审计里，用户可控的格式串是最严重的一类漏洞。",
      },
      {
        type: "p",
        text: "GCC 与 Clang 提供 format 属性，让编译器像检查 printf 一样检查自定义函数：__attribute__((format(printf, 1, 2))) 表示第一个参数是格式串，可变参数从第二个开始。把这类属性加到日志封装上，能在编译期抓住大部分类型不匹配。MSVC 使用 _Printf_format_string_ 等注解，思路相同。属性不是标准语法，但属于工程上性价比最高的防线。",
      },
      {
        type: "p",
        text: "格式串漏洞的根源是把用户输入直接当成格式串。攻击者传入 %x %x %s 就能读取栈上的数据，配合 %n 甚至能写内存。正确做法永远是 printf(\"%s\", user_input)，把用户数据放在参数位置，而不是格式位置。日志系统、错误信息拼接、国际化字符串都要遵守这条规则。",
      },
      {
        type: "p",
        text: "C++ 提供了更安全的替代。可变参数模板在编译期展开，每个参数保留完整类型；std::format 用编译期检查的格式串，类型不匹配直接编译失败；std::tuple 与折叠表达式可以表达任意数量的同构或异构参数。新代码没有与 C 互操作的需求时，优先使用这些工具，把省略号留给必须兼容 C 的边界。",
      },
      {
        type: "p",
        text: "平台细节还会带来额外差异。System V x86-64 ABI 要求可变参数函数在 al 寄存器里传入使用的向量寄存器数量，调用方漏设会导致浮点参数读取错误；Apple 的 arm64 ABI 则把可变参数全部放在栈上，与标准 AAPCS64 的寄存器保存区不同。这些差异意味着手写汇编或跨平台 FFI 时，必须按目标平台分别验证，不能假设一套 va_list 逻辑处处成立。",
      },
      {
        type: "list",
        items: [
          "省略号参数读取前先确认默认提升：窄整型读 int，float 读 double",
          "每个 va_start 配对唯一的 va_end，异常路径也要保证执行",
          "需要二次遍历时用 va_copy，不要重复 va_start 或复制指针",
          "给自研可变参数函数加 format 属性，让编译器参与检查",
          "绝不把用户输入直接作为格式串",
          "能改用可变参数模板或 std::format 时，不要使用省略号",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "寄存器保存区为什么存在" },
      {
        type: "p",
        text: "可变参数函数不知道调用方实际传了多少参数，也无法在编译期为每个 va_arg 生成不同的取参代码。为了让 va_list 可以像指针一样前进，序言会把 x0 到 x7 以及 v0 到 v7 这批可能承载参数的寄存器连续保存到栈上的固定区域。va_list 里记录整数槽指针、浮点槽指针和栈上溢出区的起始位置，va_arg 按类型选择槽并推进指针。这套机制让取参变成普通的指针运算，代价是每次进入可变参数函数都要保存一批寄存器。这也解释了为什么 va_arg 的类型必须与提升后的实际类型完全一致：取 int 与取 double 不仅宽度不同，走的槽位也不同，整数槽与浮点槽是两条独立的指针。用错类别时，读到的不是同一个参数的另一种解释，而是另一个参数甚至未初始化寄存器保存区的内容。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "va_list 可能是指针，也可能是数组",
        text: "不同 ABI 下 va_list 的底层类型不同，有的是结构体，有的是指向结构体的指针，还有的是数组类型。把 va_list 按值传给函数、对它赋值或假定它可复制，都可能在不同平台上失效。标准只保证 va_copy、va_arg、va_end 这套接口，其他操作都不可移植。",
      },
    ],
    exercise: {
      title: "可变参数类型检查器",
      brief:
        "模拟一次 printf 风格调用：先对实参做默认提升，再按格式符逐个检查类型。类型匹配时输出格式化结果，不匹配或参数不足时输出错误并停止。",
      requirements: [
        "读取 n 与 n 行实参：类型和值，类型为 char、short、int、long、float、double、string、ptr",
        "读取 m 与 m 个格式符：%d、%ld、%c、%f、%s、%p",
        "先做默认提升：char/short 变 int，float 变 double；再与格式符要求的类型比较",
        "每成功一项输出序号、原始类型、提升后类型、格式符与格式化值；最后输出 result 行",
        "类型不匹配输出 error 行；参数不足输出 missing argument 行，均不带 result 行",
      ],
      starter: `#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Arg {
    std::string type;
    long long integer = 0;
    double real = 0.0;
    std::string text;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Arg> args(n);
    for (Arg& arg : args) {
        // TODO: 按类型读取整数、浮点或字符串
    }
    // TODO: 读取格式符，做提升与匹配，输出结果
    return 0;
}`,
      solution: `#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

struct Arg {
    std::string type;
    long long integer = 0;
    double real = 0.0;
    std::string text;
};

std::string promotedType(const std::string& type) {
    if (type == "char" || type == "short") return "int";
    if (type == "float") return "double";
    return type;
}

std::string requiredType(const std::string& spec) {
    if (spec == "%d" || spec == "%c") return "int";
    if (spec == "%ld") return "long";
    if (spec == "%f") return "double";
    if (spec == "%s") return "string";
    if (spec == "%p") return "ptr";
    return "";
}

std::string render(const Arg& arg, const std::string& spec) {
    std::ostringstream out;
    if (spec == "%d" || spec == "%ld") {
        out << arg.integer;
    } else if (spec == "%c") {
        out << static_cast<char>(arg.integer);
    } else if (spec == "%f") {
        out << std::fixed << std::setprecision(2) << arg.real;
    } else if (spec == "%s") {
        out << arg.text;
    } else if (spec == "%p") {
        out << "0x" << std::hex << arg.integer;
    }
    return out.str();
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;
    std::vector<Arg> args(static_cast<std::size_t>(n));
    for (Arg& arg : args) {
        std::cin >> arg.type;
        if (arg.type == "float" || arg.type == "double") {
            std::cin >> arg.real;
        } else if (arg.type == "string") {
            std::cin >> arg.text;
        } else {
            std::cin >> arg.integer;
        }
    }

    int m = 0;
    std::cin >> m;
    std::vector<std::string> specs(static_cast<std::size_t>(m));
    for (std::string& spec : specs) std::cin >> spec;

    std::vector<std::string> results;
    for (std::size_t i = 0; i < specs.size(); ++i) {
        const std::string& spec = specs[i];
        const std::string required = requiredType(spec);
        if (required.empty()) {
            std::cout << "error: unknown specifier " << spec << '\\n';
            return 0;
        }
        if (i >= args.size()) {
            std::cout << "error: missing argument for " << spec << '\\n';
            return 0;
        }
        const std::string promoted = promotedType(args[i].type);
        if (promoted != required) {
            std::cout << "error: " << spec << " expects " << required
                      << ", got " << promoted << '\\n';
            return 0;
        }
        const std::string value = render(args[i], spec);
        std::cout << (i + 1) << ": " << args[i].type << "->" << promoted
                  << " " << spec << " = " << value << '\\n';
        results.push_back(value);
    }

    std::cout << "result:";
    for (const std::string& value : results) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "先把类型映射成提升后的名字，再把格式符映射成要求的类型，两者相等才允许消费。渲染时按格式符选择整数、字符、定点小数、字符串或十六进制输出。",
      success: "你已经把格式串契约变成可执行的检查。接下来看看向量类型如何在寄存器层面被分类，以及 HFA 为什么能整块走 SIMD 寄存器。",
      tests: [
        {
          name: "默认提升后的整数与浮点",
          stdin: `3
char 65
float 2.5
int 7
3
%d %f %d
`,
          expected: `1: char->int %d = 65
2: float->double %f = 2.50
3: int->int %d = 7
result: 65 2.50 7
`,
        },
        {
          name: "窄类型与字符串",
          stdin: `4
short 66
int 5
double 3.14159
string hello
4
%c %d %f %s
`,
          expected: `1: short->int %c = B
2: int->int %d = 5
3: double->double %f = 3.14
4: string->string %s = hello
result: B 5 3.14 hello
`,
        },
        {
          name: "类型不匹配立即失败",
          stdin: `2
char 65
long 9
2
%d %d
`,
          expected: `1: char->int %d = 65
error: %d expects int, got long
`,
        },
        {
          name: "综合：参数不足",
          stdin: `1
int 5
2
%d %d
`,
          expected: `1: int->int %d = 5
error: missing argument for %d
`,
        },
        {
          name: "综合：指针与字符",
          stdin: `3
ptr 255
char 67
short 68
3
%p %c %c
`,
          expected: `1: ptr->ptr %p = 0xff
2: char->int %c = C
3: short->int %c = D
result: 0xff C D
`,
        },
      ],
    },
    quiz: [
      {
        q: "float 实参传进省略号后，被调方应该用什么类型读取？",
        options: ["float", "double", "int", "long double"],
        answer: 1,
        explanation:
          "默认实参提升会把 float 提升为 double；用 va_arg(ap, float) 读取属于未定义行为。",
      },
      {
        q: "格式串 %d 遇到 long 实参时会发生什么？",
        options: [
          "自动截断为 int，结果正确",
          "编译一定失败",
          "未定义行为，可能只读到低 32 位或读错槽位",
          "运行期自动转换并打印完整 long",
        ],
        answer: 2,
        explanation:
          "被调方按 %d 读取 int，调用方放入的是 long，宽度与槽位都可能不一致，属于未定义行为。",
      },
    ],
    interview: [
      {
        q: "请解释 AArch64 上 va_list 大致如何定位下一个参数。",
        a: "可变参数函数的序言把 x0 到 x7 与 v0 到 v7 保存到栈上的寄存器保存区。va_list 记录整数槽指针、浮点槽指针以及栈上溢出参数的地址。va_arg 先看请求类型属于整数还是浮点，再从对应槽读取并向前推进；寄存器槽用完后转到调用方压栈的溢出区。因此类型类别必须与提升后的实际类型一致，否则会读错槽位。",
      },
      {
        q: "如何在不改变调用方代码的前提下，给自研日志函数增加类型检查？",
        a: "给声明加上 format 属性，例如 __attribute__((format(printf, 1, 2)))，让 GCC 与 Clang 按 printf 规则检查字面量格式串与后续实参。再把内部实现改为接受 va_list 的 vlog，并保证 va_start 与 va_end 成对。若格式串是动态的，属性检查不到，仍需在运行期校验或改用 std::format 这类编译期检查的接口。",
      },
    ],
  },
  {
    id: "abi-vector",
    trackId: "systems",
    chapter: "40 / ABI：向量",
    title: "向量与 HFA：寄存器里的聚合体",
    subtitle: "AArch64 把同构浮点聚合体整块放进 SIMD 寄存器，形状决定走哪条传参路径。",
    difficulty: 3,
    minutes: 26,
    tags: ["SIMD", "HFA", "HVA", "AArch64", "vector", "calling-convention"],
    objectives: [
      "计算向量类型的大小与对齐，理解 16 字节对齐对布局的影响",
      "按成员构成判断 HFA、HVA 与通用寄存器、间接传递四条路径",
      "说明为什么向量类型不能随意出现在跨编译器或跨语言接口中",
    ],
    concepts: [
      {
        type: "p",
        text: "向量类型不是 C++ 标准的一部分，而是编译器扩展：GCC 与 Clang 用 vector_size 属性声明定长向量，Clang 还提供 ext_vector_type。它们让一个表达式同时作用于多个 lane，编译器据此生成 SIMD 指令。一旦向量类型出现在函数签名或结构体里，它就不再只是优化细节，而成为 ABI 的一部分：大小、对齐、传参寄存器都由目标平台的调用约定规定。",
      },
      {
        type: "code",
        title: "声明一个 128 位向量",
        code: `// GCC / Clang 扩展，不属于标准 C++
typedef float    v4sf __attribute__((vector_size(16)));
typedef double   v2df __attribute__((vector_size(16)));
typedef int32_t  v4si __attribute__((vector_size(16)));

static_assert(sizeof(v4sf) == 16);
static_assert(alignof(v4sf) == 16);

v4sf add(v4sf a, v4sf b) {
    return a + b;   // 生成一条向量加法
}`,
      },
      {
        type: "table",
        headers: ["类型", "lane 数", "大小", "对齐", "AArch64 寄存器视图"],
        rows: [
          ["v4sf / float32x4", "4", "16", "16", "q0 或 v0.4s"],
          ["v2df / float64x2", "2", "16", "16", "q0 或 v0.2d"],
          ["v4si / int32x4", "4", "16", "16", "q0 或 v0.4s"],
          ["v8hi / int16x8", "8", "16", "16", "q0 或 v0.8h"],
          ["单 float", "1", "4", "4", "s0"],
          ["单 double", "1", "8", "8", "d0"],
        ],
      },
      {
        type: "p",
        text: "AArch64 有 32 个 128 位向量寄存器 v0 到 v31，它们可以按 q、d、s、h、b 等宽度查看。整数参数走 x0 到 x7，浮点与向量参数走 v0 到 v7，超出部分压栈。调用约定关心的不是源码里写的是 float4 还是 struct，而是这个对象在寄存器层面占几个槽、属于哪一类。编译器会把聚合体拆成基本元素，再按分类规则决定去向。",
      },
      {
        type: "p",
        text: "HFA（Homogeneous Floating-point Aggregate）是同构浮点聚合体：所有成员都是同一种浮点类型（全 float 或全 double），成员数量在一到四之间，且没有其他字段。满足条件时，整个结构体按成员逐个放进 SIMD 寄存器，三个 float 用 v0、v1、v2，两个 double 用 v0、v1。这样调用方与被调方都不需要访问内存，寄存器直接承载全部数据。",
      },
      {
        type: "p",
        text: "HVA（Homogeneous Vector Aggregate）把同构规则扩展到短向量：所有成员都是同一种向量类型，数量一到四。四个 float32x4 组成的结构体是 HVA，会占用 v0 到 v3。HFA 与 HVA 的共同点是形状整齐，编译器可以在寄存器层面整体搬运；一旦成员类型混杂，或者数量超过四个，规则就退回通用路径。",
      },
      {
        type: "code",
        title: "三个 float 的结构体是 HFA",
        code: `struct Point3 {
    float x;
    float y;
    float z;
};

// AAPCS64：HFA，成员依次放入 s0、s1、s2
Point3 makePoint(float x, float y, float z);

// 成员类型混杂后不再是 HFA
struct Mixed {
    float  x;
    double y;
};   // 16 字节，但不是同构，走通用寄存器或间接传递`,
      },
      {
        type: "table",
        headers: ["聚合体形状", "分类", "传参位置", "备注"],
        rows: [
          ["1 到 4 个同型 float", "HFA float", "v0 到 v3", "每个成员一个 SIMD 寄存器"],
          ["1 到 4 个同型 double", "HFA double", "v0 到 v3", "同上，按 64 位视图"],
          ["1 到 4 个同型短向量", "HVA", "v0 到 v3", "整个向量占一个寄存器"],
          ["大小不超过 16 字节且无向量", "通用寄存器", "x0、x1", "按 8 字节切块"],
          ["超过 16 字节或含向量但不规则", "间接", "x0 指向副本", "调用方分配临时对象"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "向量类型不要跨编译器边界",
        text: "vector_size 的对齐、lane 顺序、传参分类都是编译器与目标 ABI 的约定，不是 C++ 标准。不同编译器、不同版本、不同目标架构可能给出不同布局。跨动态库或 JNI 边界传递 SIMD 数据时，应传字节缓冲区加长度，由接收方显式加载，而不是把向量类型写进公开头文件。",
      },
      {
        type: "p",
        text: "过对齐类型会改变内存分配方式。alignof 为 16、32 或 64 的类型不能随便用 malloc 分配，因为 malloc 只保证最大基础对齐；C++17 起要用 std::aligned_alloc、posix_memalign 或带 align_val_t 的 operator new。把过对齐类型放进容器时，分配器必须支持对应对齐，否则运行期可能触发对齐异常或性能骤降。栈上的过对齐局部变量通常由编译器自动处理，但结构体数组仍要满足每个元素的对齐。",
      },
      {
        type: "p",
        text: "自动向量化不会改变函数 ABI。编译器把循环编译成 SIMD 指令，只影响函数体内部，参数仍然按标量或聚合体规则传递。真正改变 ABI 的是把向量类型写进签名、结构体或返回值。理解这条边界，才能在享受 SIMD 性能的同时，不把平台相关的布局泄漏到接口层。",
      },
    ],
    deepDive: [
      { type: "h", text: "HFA 为什么值得单独优化" },
      {
        type: "p",
        text: "图形、物理与信号处理代码里充斥着由两到四个 float 或 double 组成的小对象：坐标、颜色、四元数、复数。如果每个这样的对象都按内存聚合体处理，函数调用要先在栈上构造副本，再把指针传给被调方，每次访问都要解引用。HFA 规则让这些对象直接落在 SIMD 寄存器里，调用方与被调方都不碰内存，寄存器重命名还能消除大部分拷贝。代价是规则必须被所有编译器一致实现，否则调用方放寄存器、被调方读栈就会错位。这也是 HFA 被写进 AAPCS64 而不是留给各编译器自由发挥的原因。工程上如果要利用 HFA，结构体应保持成员同型、数量不超过四、不加 packed、不混入指针或整数；任何一条不满足，分类就会退回通用路径。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要假设 HFA 在所有平台都成立",
        text: "x86-64 System V 的聚合体分类规则与 AArch64 完全不同，Windows x64 又有一套自己的规则。同一段代码在 ARM 上走 SIMD 寄存器，在 x86 上可能走通用寄存器或内存。把性能假设写进基准测试，而不是写进接口契约。",
      },
    ],
    exercise: {
      title: "AArch64 聚合体分类器",
      brief:
        "按简化后的 AAPCS64 规则计算聚合体布局并分类：同构浮点聚合体走 SIMD 寄存器，同构短向量聚合体走 HVA，规则的小聚合体走通用寄存器，其余间接传递。",
      requirements: [
        "读取整数 n，随后 n 个成员类型：float、double、i32、i64、ptr、vec4f、vec2d",
        "按自然对齐依次放置成员，结构体大小向上取整到最大对齐",
        "一到四个同型 float 或 double 判为 hfa-float 或 hfa-double，同型 vec4f 或 vec2d 判为 hva",
        "否则大小不超过 16 字节且不含向量时判为 gpr，按 8 字节分块使用 x 寄存器；其余判为 indirect",
        "输出 size、align、kind、regs 四行，寄存器用空格分隔",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

struct TypeInfo {
    std::uint64_t size;
    std::uint64_t align;
};

TypeInfo infoFor(const std::string& type) {
    if (type == "float") return {4, 4};
    if (type == "double") return {8, 8};
    if (type == "i32") return {4, 4};
    if (type == "i64") return {8, 8};
    if (type == "ptr") return {8, 8};
    return {16, 16};
}

int main() {
    int n = 0;
    std::cin >> n;
    // TODO: 计算布局，统计成员形状并分类
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

struct TypeInfo {
    std::uint64_t size;
    std::uint64_t align;
};

TypeInfo infoFor(const std::string& type) {
    if (type == "float") return {4, 4};
    if (type == "double") return {8, 8};
    if (type == "i32") return {4, 4};
    if (type == "i64") return {8, 8};
    if (type == "ptr") return {8, 8};
    return {16, 16};
}

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    return (value + alignment - 1) / alignment * alignment;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::uint64_t cursor = 0;
    std::uint64_t maxAlign = 1;
    bool allFloat = true;
    bool allDouble = true;
    bool allVec4 = true;
    bool allVec2 = true;
    bool hasVector = false;

    for (int i = 0; i < n; ++i) {
        std::string type;
        std::cin >> type;
        const TypeInfo info = infoFor(type);
        cursor = alignUp(cursor, info.align);
        cursor += info.size;
        maxAlign = std::max(maxAlign, info.align);

        if (type != "float") allFloat = false;
        if (type != "double") allDouble = false;
        if (type != "vec4f") allVec4 = false;
        if (type != "vec2d") allVec2 = false;
        if (type == "vec4f" || type == "vec2d") hasVector = true;
    }

    const std::uint64_t size = alignUp(cursor, maxAlign);
    std::string kind;
    std::vector<std::string> regs;

    if (n >= 1 && n <= 4 && allFloat) {
        kind = "hfa-float";
        for (int i = 0; i < n; ++i) regs.push_back("v" + std::to_string(i));
    } else if (n >= 1 && n <= 4 && allDouble) {
        kind = "hfa-double";
        for (int i = 0; i < n; ++i) regs.push_back("v" + std::to_string(i));
    } else if (n >= 1 && n <= 4 && (allVec4 || allVec2)) {
        kind = "hva";
        for (int i = 0; i < n; ++i) regs.push_back("v" + std::to_string(i));
    } else if (size <= 16 && !hasVector) {
        kind = "gpr";
        const std::uint64_t chunks = (size + 7) / 8;
        for (std::uint64_t i = 0; i < chunks; ++i) {
            regs.push_back("x" + std::to_string(i));
        }
    } else {
        kind = "indirect";
        regs.push_back("x0");
    }

    std::cout << "size: " << size << '\\n';
    std::cout << "align: " << maxAlign << '\\n';
    std::cout << "kind: " << kind << '\\n';
    std::cout << "regs:";
    for (const std::string& reg : regs) std::cout << ' ' << reg;
    std::cout << '\\n';
    return 0;
}`,
      hint: "布局与结构体练习相同：先对齐再放置。分类看三个条件：是否一到四个成员、是否全部同型、是否含向量。HFA 与 HVA 优先，其次是十六字节内的纯标量聚合体，最后才是间接传递。",
      success: "你已经能按形状判断聚合体走哪条传参路径。下一课进入异常，看看 throw 之后运行时如何依靠一张表穿过栈帧找到处理器。",
      tests: [
        {
          name: "三个 float 的 HFA",
          stdin: `3
float float float
`,
          expected: `size: 12
align: 4
kind: hfa-float
regs: v0 v1 v2
`,
        },
        {
          name: "两个 double 的 HFA",
          stdin: `2
double double
`,
          expected: `size: 16
align: 8
kind: hfa-double
regs: v0 v1
`,
        },
        {
          name: "混合浮点退化为间接传递",
          stdin: `3
float double float
`,
          expected: `size: 24
align: 8
kind: indirect
regs: x0
`,
        },
        {
          name: "综合：四个 float32x4 的 HVA",
          stdin: `4
vec4f vec4f vec4f vec4f
`,
          expected: `size: 64
align: 16
kind: hva
regs: v0 v1 v2 v3
`,
        },
        {
          name: "综合：float 与 int 走通用寄存器",
          stdin: `2
float i32
`,
          expected: `size: 8
align: 4
kind: gpr
regs: x0
`,
        },
      ],
    },
    quiz: [
      {
        q: "一个由三个 float 组成的结构体在 AArch64 上属于哪一类？",
        options: ["通用寄存器聚合体", "HFA，使用 v0 到 v2", "间接传递", "HVA，使用 q0 到 q2"],
        answer: 1,
        explanation:
          "成员全是 float、数量在一到四之间，满足 HFA 条件，三个成员依次放入 SIMD 寄存器 v0、v1、v2。",
      },
      {
        q: "下面哪种聚合体会被判为间接传递？",
        options: [
          "两个 double",
          "三个 float",
          "四个 vec4f",
          "五个 float",
        ],
        answer: 3,
        explanation:
          "五个 float 超过了 HFA 最多四个成员的限制，大小二十字节又超过直接放入通用寄存器的上限，因此按间接传递处理：调用方构造副本，用 x0 传入地址。",
      },
    ],
    interview: [
      {
        q: "为什么 HFA 能把整个结构体放进寄存器？",
        a: "HFA 要求所有成员同型且数量不超过四，编译器因此知道每个成员的宽度和相对位置，可以按元素逐个映射到 SIMD 寄存器。调用方与被调方遵循同一条 AAPCS64 规则，不需要在内存里构造聚合体，也不需要指针间接访问。这种规则特别适合坐标、颜色、复数等小对象，能减少栈拷贝并让寄存器重命名发挥作用。",
      },
      {
        q: "向量类型为什么不适合出现在公开的跨平台头文件里？",
        a: "vector_size 是编译器扩展，标准没有规定它的布局、对齐和传参分类。不同编译器、不同版本、不同目标架构可能给出不同结果，跨动态库边界时调用方与被调方可能按不同规则解释同一份数据。公开接口应传连续字节缓冲区加长度与元素类型，由接收方显式加载为向量，避免把平台 ABI 写进契约。",
      },
    ],
  },
  {
    id: "abi-exception",
    trackId: "systems",
    chapter: "41 / ABI：异常",
    title: "异常穿越栈帧：LSDA、清理与 noexcept 的硬边界",
    subtitle: "throw 之后没有魔法，只有一张表告诉运行时该清理谁、在哪里接住。",
    difficulty: 3,
    minutes: 28,
    tags: ["exception", "unwind", "LSDA", "noexcept", "ABI"],
    objectives: [
      "描述 throw 到 catch 之间运行时的两阶段展开流程",
      "解释 .eh_frame 与 LSDA 如何描述清理动作和捕获类型",
      "判断 noexcept、析构函数与 C 边界上的异常会如何终止或破坏程序",
    ],
    concepts: [
      {
        type: "p",
        text: "C++ 异常在二进制层面是一套约定，而不是一条 CPU 指令。throw 表达式先分配异常对象，再调用运行时入口 __cxa_throw；运行时从当前栈帧开始，依靠每个函数附带的展开信息判断该帧有没有清理动作、有没有匹配的 catch。找到处理器后，运行时第二次遍历栈帧执行析构，最后跳进 catch 块。源码里的 try 与 catch 在机器码里表现为表项和 landing pad。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "抛出", text: "__cxa_allocate_exception 分配异常对象，__cxa_throw 启动展开" },
          { key: "02", title: "第一阶段", text: "从 throw 点向外扫描 .eh_frame 与 LSDA，只查找处理器，不执行清理" },
          { key: "03", title: "第二阶段", text: "再次遍历，对经过的栈帧执行析构与 cleanup landing pad" },
          { key: "04", title: "交接", text: "跳到 catch 的 landing pad，异常对象在 catch 结束时释放" },
        ],
      },
      {
        type: "p",
        text: ".eh_frame 描述每个函数的栈帧范围、调用帧地址和 personality routine 的入口；LSDA（Language Specific Data Area）则记录 try 区间、landing pad 地址、清理动作以及 catch 能匹配的类型。运行时不是靠反射扫描代码，而是查这些表。编译器开启异常支持时，会为每个可能抛异常的函数生成这些元数据，即使函数体里没有 try。",
      },
      {
        type: "table",
        headers: ["结构", "位置", "作用"],
        rows: [
          [".eh_frame", "可执行文件的只读段", "描述栈帧边界与展开指令"],
          [".gcc_except_table", "只读段", "存放 LSDA，try 区间与 catch 类型"],
          ["personality routine", "libstdc++ / libc++abi", "解释 LSDA，决定是否捕获"],
          ["__cxa_throw", "C++ 运行时", "启动展开并管理异常对象"],
          ["landing pad", "函数代码内", "清理或进入 catch 的汇合点"],
        ],
      },
      {
        type: "code",
        title: "析构与 noexcept 在展开中的位置",
        code: `struct Guard {
    ~Guard() { /* 第二阶段展开时执行 */ }
};

void mayThrow();          // 可能抛出
void nothrowFn() noexcept; // 抛出即 terminate

void worker() {
    Guard guard;
    mayThrow();           // 抛出后 guard 的析构由展开执行
}

void boundary() noexcept {
    worker();             // 异常传到这里时调用 std::terminate
}`,
      },
      {
        type: "p",
        text: "两阶段展开的意义在于把查找与清理分开。第一阶段只问有没有处理器，避免在确定能捕获之前就破坏栈；第二阶段才真正执行析构。这样如果最终没有处理器，运行时可以直接调用 terminate，不必保证所有局部对象都已析构。标准允许实现不做完整清理，因为程序即将终止，继续展开只会增加复杂度。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "析构函数在展开中抛出会 terminate",
        text: "异常正在展开时，如果经过的某个析构函数又抛出异常，程序同时存在两个活动异常，C++ 运行时直接调用 std::terminate。析构函数默认是 noexcept 的，这不是风格建议，而是硬性语义。析构里只做不会失败的事；必须记录错误时，捕获后写入日志或错误码。",
      },
      {
        type: "p",
        text: "noexcept 从 C++17 起成为函数类型的一部分，影响重载、函数指针类型与移动语义。声明 noexcept 等于承诺异常不会穿过这个边界；一旦违背，运行时调用 terminate，而不是继续向外找 catch。标准库据此在 vector 扩容时选择移动还是拷贝：移动构造是 noexcept 才会被优先使用，否则为了强异常保证会退回拷贝。",
      },
      {
        type: "p",
        text: "异常不能随意穿越 C 代码。C 没有展开表，也不认识 C++ 的异常对象；让异常穿过一个用 C 编译器编译的栈帧是未定义行为，可能直接崩溃，也可能跳过清理造成资源泄漏。JNI、FFI、回调边界必须在 C++ 侧捕获全部异常，转换成错误码或 Java 异常，再返回 C 接口。反过来，C 代码也不应该向 C++ 抛异常。",
      },
      {
        type: "p",
        text: "关闭异常支持（-fno-exceptions）后，throw 与 try 不再可用，标准库中依赖异常的部分会退化或编译失败。嵌入式与部分移动端构建为了减小体积会选择这条路，代价是所有错误都必须走返回值或错误码，且不能使用会抛异常的标准设施。关闭异常也意味着 new 失败不再抛 bad_alloc，而要检查返回值。",
      },
      {
        type: "p",
        text: "异常对象的生命周期也由 ABI 管理。throw 时运行时在特殊区域分配异常对象，引用计数由 __cxa_exception 结构维护；catch 按引用捕获可以避免切片，catch 结束时运行时释放对象。rethrow 用 throw; 重新抛出当前异常，不会复制对象。理解这层生命周期，才能解释为什么 catch 里保存的指针在 catch 结束后会悬垂。",
      },
      {
        type: "list",
        items: [
          "析构函数保持 noexcept，内部捕获所有可能抛出的异常",
          "移动构造与移动赋值尽量标记 noexcept，容器才会优先使用",
          "C 接口边界用 try/catch 包住实现，返回错误码而不是让异常穿越",
          "不要在 catch 中保存指向异常对象的指针，catch 结束即失效",
          "需要重新抛出时用 throw;，不要 throw e; 触发一次拷贝",
          "对异常路径做基准测试，确认表体积与展开成本可接受",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "零成本异常到底零在哪" },
      {
        type: "p",
        text: "零成本指的是正常路径不插入额外的分支与检查：没有 throw 时，函数照常执行，不为每个 try 维护标志位。代价转移到二进制体积与异常路径：每个可能展开的函数都要有 .eh_frame 与 LSDA，抛出时的查表与两次遍历远比一次函数调用昂贵。所谓零成本，是正常路径零开销，不是异常本身免费。这种设计让异常适合表达罕见的失败，而不适合做高频控制流。用异常在循环里跳出、用异常做参数校验，都会把成本压在热路径之外的表查询上，同时让代码难以推理。错误码适合可预期、可恢复的失败；异常适合跨越多个层次、调用方无法就地处理的失败。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "catch 的顺序就是类型匹配的顺序",
        text: "catch 按书写顺序匹配，基类写在派生类前面会遮蔽派生类的处理器。按引用捕获避免切片，按 const 引用捕获避免意外修改。捕获所有异常用 catch (...)，但要在其中重新抛出或记录后终止，不要静默吞掉。",
      },
    ],
    exercise: {
      title: "异常展开模拟器",
      brief:
        "给定从外层到内层的栈帧、每个帧的清理动作、可捕获类型与 noexcept 标记，模拟一次 throw 的展开：先找最近的边界，再清理内层帧，最后捕获或终止。",
      requirements: [
        "读取整数 n，随后 n 行：帧名、是否有析构（0/1）、可捕获类型（逗号分隔或 -）、是否 noexcept（0/1）",
        "读取一个抛出类型；帧按从外层到内层的顺序给出",
        "从最内层向外找最近的边界：noexcept 帧优先于捕获帧，找到即停止",
        "边界之内的帧按从内到外执行清理，随后输出 catch 或 terminate；没有边界时只输出 terminate",
        "捕获类型支持逗号分隔的多个类型，noexcept 帧不执行自身清理",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

struct Frame {
    std::string name;
    bool cleanup = false;
    std::vector<std::string> catches;
    bool noex = false;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Frame> frames(n);
    // TODO: 读取每个帧，找到最近的边界并模拟展开
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

struct Frame {
    std::string name;
    bool cleanup = false;
    std::vector<std::string> catches;
    bool noex = false;
};

bool catchesType(const Frame& frame, const std::string& type) {
    for (const std::string& item : frame.catches) {
        if (item == type) return true;
    }
    return false;
}

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Frame> frames(static_cast<std::size_t>(n));
    for (Frame& frame : frames) {
        int cleanup = 0;
        int noex = 0;
        std::string catches;
        std::cin >> frame.name >> cleanup >> catches >> noex;
        frame.cleanup = cleanup != 0;
        frame.noex = noex != 0;
        if (catches != "-") {
            std::string current;
            for (char ch : catches) {
                if (ch == ',') {
                    if (!current.empty()) frame.catches.push_back(current);
                    current.clear();
                } else {
                    current.push_back(ch);
                }
            }
            if (!current.empty()) frame.catches.push_back(current);
        }
    }

    std::string thrown;
    std::cin >> thrown;

    int boundary = -1;
    bool boundaryNoexcept = false;
    for (int i = n - 1; i >= 0; --i) {
        if (frames[static_cast<std::size_t>(i)].noex) {
            boundary = i;
            boundaryNoexcept = true;
            break;
        }
        if (catchesType(frames[static_cast<std::size_t>(i)], thrown)) {
            boundary = i;
            boundaryNoexcept = false;
            break;
        }
    }

    if (boundary < 0) {
        std::cout << "terminate\\n";
        return 0;
    }

    for (int i = n - 1; i > boundary; --i) {
        const Frame& frame = frames[static_cast<std::size_t>(i)];
        if (frame.cleanup) std::cout << "cleanup " << frame.name << '\\n';
    }

    if (boundaryNoexcept) {
        std::cout << "terminate at " << frames[static_cast<std::size_t>(boundary)].name << '\\n';
    } else {
        std::cout << "catch " << frames[static_cast<std::size_t>(boundary)].name << '\\n';
    }
    return 0;
}`,
      hint: "先从最内层向外扫描，遇到 noexcept 帧或能捕获该类型的帧就定为边界。然后只清理边界内侧的帧，按从内到外的顺序输出。没有边界时，未捕获异常不保证清理，直接输出 terminate。",
      success: "你已经把异常展开从语言概念还原成栈帧与表项。最后一课离开语言，进入交叉编译：sysroot 如何保证头文件、库与目标架构严格对齐。",
      tests: [
        {
          name: "清理后在外层捕获",
          stdin: `3
main 0 int 0
middle 1 - 0
inner 1 - 0
int
`,
          expected: `cleanup inner
cleanup middle
catch main
`,
        },
        {
          name: "noexcept 边界直接终止",
          stdin: `3
main 0 int 0
middle 1 - 0
inner 1 - 1
int
`,
          expected: `terminate at inner
`,
        },
        {
          name: "无人捕获时不保证清理",
          stdin: `2
main 0 double 0
inner 1 - 0
int
`,
          expected: `terminate
`,
        },
        {
          name: "综合：多类型捕获与多层清理",
          stdin: `4
main 1 double,char 0
worker 1 - 0
helper 1 - 0
leaf 0 - 0
char
`,
          expected: `cleanup helper
cleanup worker
catch main
`,
        },
        {
          name: "综合：内层 noexcept 截断外层捕获",
          stdin: `4
main 0 int 0
service 1 int 0
callback 1 - 1
leaf 1 - 0
int
`,
          expected: `cleanup leaf
terminate at callback
`,
        },
      ],
    },
    quiz: [
      {
        q: "异常展开的第一阶段做什么？",
        options: [
          "执行所有析构函数",
          "从抛出点向外查找能处理该异常的栈帧，不执行清理",
          "释放异常对象",
          "调用 std::terminate",
        ],
        answer: 1,
        explanation:
          "第一阶段只搜索处理器，确定捕获位置后第二阶段才执行经过栈帧的清理与析构。",
      },
      {
        q: "noexcept 函数中抛出异常会发生什么？",
        options: [
          "异常被自动转换为错误码",
          "继续向外层查找 catch",
          "调用 std::terminate",
          "忽略该异常",
        ],
        answer: 2,
        explanation:
          "noexcept 是硬边界，异常试图穿过它时运行时直接调用 std::terminate，不会继续向外层搜索。",
      },
    ],
    interview: [
      {
        q: "为什么 C++ 异常不能穿越 C 代码？",
        a: "C 编译器不生成 .eh_frame 中的 C++ 展开信息与 LSDA，也没有 personality routine 来解释异常。让展开过程经过这样的栈帧属于未定义行为，运行时可能找不到下一帧而崩溃，也可能跳过清理造成泄漏。正确做法是在 C++ 一侧捕获所有异常，转换成错误码或语言特定的异常对象，再返回 C 接口。",
      },
      {
        q: "析构函数里为什么不能抛出异常？",
        a: "C++11 起析构函数默认是 noexcept 的，异常穿出会直接 terminate。更关键的是，如果析构发生在另一个异常展开期间，程序会同时拥有两个活动异常，运行时无法决定继续传播哪一个，只能终止。析构函数应把可能失败的操作移到显式的 close 或 commit 中，内部捕获异常并记录，绝不向外抛。",
      },
    ],
  },
  {
    id: "cross-sysroot",
    trackId: "systems",
    chapter: "42 / 交叉编译：sysroot",
    title: "sysroot 与交叉工具链：别让主机头文件混进目标构建",
    subtitle: "交叉编译的第一步不是改编译器，而是隔离一整套目标根文件系统。",
    difficulty: 2,
    minutes: 22,
    tags: ["cross-compile", "sysroot", "toolchain", "ABI", "include-path"],
    objectives: [
      "说清 host、target 与三元组，以及 sysroot 在交叉工具链中的位置",
      "按搜索顺序解析头文件，识别主机路径污染与静默遮蔽",
      "用工具链文件、--sysroot 与显式搜索路径搭出可复现的目标构建",
    ],
    concepts: [
      {
        type: "p",
        text: "交叉编译是在一种机器上生成另一种机器可执行的代码。构建机叫 host，产物运行的机器叫 target，工具链用三元组描述目标，例如 aarch64-linux-gnu、armv7a-linux-androideabi、x86_64-w64-mingw32。编译器前端可以跑在 host 上，但它必须使用 target 的头文件、target 的库和 target 的启动文件。sysroot 就是这些目标文件的根目录，把 usr/include、usr/lib、lib 等路径整体搬到另一个前缀下。",
      },
      {
        type: "code",
        title: "显式指定目标与根目录",
        code: `# 目标三元组决定指令集、ABI 与默认搜索路径
clang++ --target=aarch64-linux-gnu \\
        --sysroot=/opt/sysroots/aarch64 \\
        -isystem /opt/sysroots/aarch64/usr/include \\
        -c widget.cpp -o widget.o

# 链接时仍然使用同一个 sysroot
clang++ --target=aarch64-linux-gnu \\
        --sysroot=/opt/sysroots/aarch64 \\
        widget.o -o widget -lwidget`,
      },
      {
        type: "p",
        text: "一个可用的 sysroot 至少要包含目标 libc 的头文件与共享库、C++ 标准库、内核或系统调用头文件、启动对象 crt1.o 与动态加载器。Android 的 sysroot 来自 NDK，按 API level 分目录；Linux 的 sysroot 常由 Buildroot、Yocto 或交叉发行版提供；嵌入式环境还可能只有 musl 与精简的 busybox。缺少任何一块，编译或链接都会在看似无关的地方失败。",
      },
      {
        type: "table",
        headers: ["路径", "内容", "缺失后的典型症状"],
        rows: [
          ["usr/include", "libc 与系统头文件", "找不到 stdio.h，或误用主机 glibc 头"],
          ["usr/include/c++/v1", "libc++ 头文件", "C++ 标准库类型未定义"],
          ["usr/lib 或 lib", "目标共享库与静态库", "链接时找不到 -lxxx"],
          ["usr/lib/crt1.o", "启动对象", "链接报 undefined _start"],
          ["lib/ld-linux-*.so", "动态加载器", "运行时报 no such file"],
        ],
      },
      {
        type: "p",
        text: "头文件搜索顺序决定了最终用到哪一份文件。编译器先看 -I 指定的目录，再看 -isystem 指定的系统目录，最后才是工具链内置路径。交叉工具链如果混入了 host 的 /usr/include，或者某个依赖的 pkg-config 文件把 host 路径塞进编译命令，构建就会悄悄使用主机的 glibc 头文件。编译可能成功，链接也可能成功，直到运行时才因为结构体布局或符号版本不匹配而崩溃。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "主机头文件污染往往没有编译错误",
        text: "host 与 target 的 glibc 版本接近时，头文件里的结构体、宏与函数声明可能完全兼容，编译器不会报错。但目标库的符号版本、结构体字段顺序或 ABI 细节可能不同，产物在设备上才暴露问题。把编译命令中的每个 -I 与 -isystem 打印出来，逐条确认它们都位于 sysroot 内。",
      },
      {
        type: "code",
        title: "用 CMake 工具链文件固定目标",
        code: `# toolchains/aarch64.cmake
set(CMAKE_SYSTEM_NAME Linux)
set(CMAKE_SYSTEM_PROCESSOR aarch64)

set(CMAKE_C_COMPILER   clang)
set(CMAKE_CXX_COMPILER clang++)
set(CMAKE_C_COMPILER_TARGET   aarch64-linux-gnu)
set(CMAKE_CXX_COMPILER_TARGET aarch64-linux-gnu)

set(CMAKE_SYSROOT /opt/sysroots/aarch64)
set(CMAKE_FIND_ROOT_PATH /opt/sysroots/aarch64)

# 只在 sysroot 中找头文件与库
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_PACKAGE ONLY)`,
      },
      {
        type: "p",
        text: "pkg-config 与 find_package 是污染的高发区。主机上的 .pc 文件默认写出 /usr/include 与 /usr/lib，直接喂给交叉编译器就会把 host 路径带进来。正确做法是为 target 单独准备 pkg-config 目录，设置 PKG_CONFIG_SYSROOT_DIR 与 PKG_CONFIG_LIBDIR，让所有 -I 与 -L 都相对 sysroot 展开。CMake 则通过 CMAKE_FIND_ROOT_PATH 与 ONLY 模式限制查找范围。",
      },
      {
        type: "p",
        text: "libc 的选择会改变整个 ABI。glibc 功能完整但体积大，依赖符号版本与动态加载器；musl 更小、静态链接友好，但某些接口行为不同；Android 的 bionic 有自己的加载器、符号可见性与 API level 约束。三者生成的二进制不能互换，头文件也不能混用。选型必须在项目开始前确定，并贯穿编译器、sysroot、第三方库与测试设备。",
      },
      {
        type: "p",
        text: "链接阶段还要处理动态加载器路径与运行时搜索路径。交叉链接器默认写入目标系统的加载器路径，例如 /lib/ld-linux-aarch64.so.1；如果 sysroot 里的加载器位置不同，就要用 --dynamic-linker 显式指定。rpath 与 RUNPATH 应使用目标设备上的绝对路径，而不是构建机上的 sysroot 路径，否则程序换到设备上会找不到库。",
      },
      {
        type: "list",
        items: [
          "用 --target 或工具链文件固定三元组，不用默认编译器碰运气",
          "所有 -I、-isystem、-L 都检查是否位于 sysroot 内",
          "为 target 单独配置 pkg-config，禁用 host 的 .pc 文件",
          "CMake 用 CMAKE_SYSROOT 与 ONLY 查找模式隔离 host",
          "用 file 与 readelf 检查产物架构、解释器与依赖库",
          "在真实设备或目标模拟器上跑一遍最小程序，验证加载器与 libc",
        ],
      },
    ],
    deepDive: [
      { type: "h", text: "sysroot 不是把 /usr 拷一份" },
      {
        type: "p",
        text: "直接把 host 的 /usr 拷进一个目录并不能得到可用的 sysroot。目标 libc 必须与目标内核接口、加载器和编译器运行时匹配；C++ 标准库必须用同一套目标 ABI 编译；启动对象必须为目标架构生成。真正的 sysroot 通常来自目标发行版的开发包、NDK 或构建系统，它内部的文件彼此配套，而不是从多台机器拼凑。验证 sysroot 是否自洽，可以从一个最小程序开始：只包含 stdio.h，打印一行字，分别做编译、链接、在目标上运行三步。任何一步失败都说明 sysroot 缺件或路径不对。再用 readelf -l 检查解释器路径，用 readelf -d 查看 NEEDED 与 RPATH，用 file 确认架构。最小程序跑通之前，不要急着编译整个项目。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "编译通过不等于 ABI 正确",
        text: "host 与 target 的 glibc 头文件版本接近时，编译器可能完全接受主机头文件，链接也能找到同名符号。但结构体布局、符号版本、TLS 模型与异常表格式都可能不同。把搜索路径审计与目标机冒烟测试纳入 CI，才能在合并前发现污染，而不是在发布后。",
      },
    ],
    exercise: {
      title: "头文件搜索与污染检测器",
      brief:
        "按给定顺序解析一组头文件查询，输出第一个提供该文件的目录；如果命中的目录不在 sysroot 内，标记为主机污染。用于检查交叉编译命令是否混入了 host 路径。",
      requirements: [
        "读取 sysroot 路径、搜索目录数量 n 与 n 个目录（按优先级从高到低）",
        "读取文件条目数量 m，随后 m 对「目录 文件」，表示该目录下存在该文件",
        "读取查询数量 q 与 q 个文件名",
        "每个查询输出「文件 -> 目录」；目录不在 sysroot 内时追加「 [host]」",
        "没有目录提供该文件时输出「文件 -> not found」",
      ],
      starter: `#include <iostream>
#include <map>
#include <set>
#include <string>
#include <vector>

int main() {
    std::string sysroot;
    std::cin >> sysroot;
    int n = 0;
    std::cin >> n;
    std::vector<std::string> dirs(n);
    // TODO: 读取搜索目录、文件表与查询，按顺序解析
    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <set>
#include <string>
#include <vector>

int main() {
    std::string sysroot;
    if (!(std::cin >> sysroot)) return 0;

    int n = 0;
    std::cin >> n;
    std::vector<std::string> dirs(static_cast<std::size_t>(n));
    for (std::string& dir : dirs) std::cin >> dir;

    int m = 0;
    std::cin >> m;
    std::map<std::string, std::set<std::string>> files;
    for (int i = 0; i < m; ++i) {
        std::string dir;
        std::string file;
        std::cin >> dir >> file;
        files[dir].insert(file);
    }

    std::string prefix = sysroot;
    if (prefix.empty() || prefix.back() != '/') prefix += '/';

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string file;
        std::cin >> file;
        std::string found;
        for (const std::string& dir : dirs) {
            const auto it = files.find(dir);
            if (it != files.end() && it->second.count(file) != 0) {
                found = dir;
                break;
            }
        }
        if (found.empty()) {
            std::cout << file << " -> not found\\n";
            continue;
        }
        const bool inside = found == sysroot || found.rfind(prefix, 0) == 0;
        std::cout << file << " -> " << found;
        if (!inside) std::cout << " [host]";
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "目录顺序就是优先级，命中第一个就停止。判断是否在 sysroot 内时，先给 sysroot 补上末尾斜杠，再比较前缀，避免 /opt/sys 把 /opt/sys2 误判为内部路径。",
      success: "你已经能审计一条交叉编译命令的头文件来源。六课到此结束：从结构体、位域、可变参数、向量到异常与 sysroot，ABI 的每一层都对应一组可验证的假设。",
      tests: [
        {
          name: "sysroot 内外的头文件",
          stdin: `/opt/sys
2
/opt/sys/usr/include
/usr/include
2
/opt/sys/usr/include stdio.h
/usr/include stdlib.h
2
stdio.h stdlib.h
`,
          expected: `stdio.h -> /opt/sys/usr/include
stdlib.h -> /usr/include [host]
`,
        },
        {
          name: "搜索顺序决定遮蔽",
          stdin: `/opt/sys
2
/opt/sys/usr/local/include
/opt/sys/usr/include
2
/opt/sys/usr/include zlib.h
/opt/sys/usr/local/include zlib.h
1
zlib.h
`,
          expected: `zlib.h -> /opt/sys/usr/local/include
`,
        },
        {
          name: "缺失头文件",
          stdin: `/opt/sys
1
/opt/sys/usr/include
1
/opt/sys/usr/include a.h
2
a.h b.h
`,
          expected: `a.h -> /opt/sys/usr/include
b.h -> not found
`,
        },
        {
          name: "综合：主机路径优先造成污染",
          stdin: `/opt/sys
3
/usr/include
/opt/sys/usr/include
/opt/sys/usr/local/include
3
/usr/include openssl/ssl.h
/opt/sys/usr/include openssl/ssl.h
/opt/sys/usr/local/include zlib.h
3
openssl/ssl.h zlib.h missing.h
`,
          expected: `openssl/ssl.h -> /usr/include [host]
zlib.h -> /opt/sys/usr/local/include
missing.h -> not found
`,
        },
        {
          name: "综合：前缀相似的目录不算 sysroot",
          stdin: `/opt/sys
3
/opt/sys2/usr/include
/opt/sys/usr/include
/opt/sys/usr/lib
3
/opt/sys2/usr/include foo.h
/opt/sys/usr/include bar.h
/opt/sys/usr/lib libx.so
3
foo.h bar.h libx.so
`,
          expected: `foo.h -> /opt/sys2/usr/include [host]
bar.h -> /opt/sys/usr/include
libx.so -> /opt/sys/usr/lib
`,
        },
      ],
    },
    quiz: [
      {
        q: "--sysroot 的主要作用是什么？",
        options: [
          "把源码目录挂载到编译器里",
          "指定目标根文件系统，让头文件与库从目标路径解析",
          "关闭所有编译警告",
          "自动生成 CMake 工程",
        ],
        answer: 1,
        explanation:
          "sysroot 是目标根目录，编译器据此定位目标头文件、库与启动对象，避免误用构建机的 host 文件。",
      },
      {
        q: "交叉编译时混入主机头文件，最常见的后果是什么？",
        options: [
          "编译器一定立即报错",
          "可能编译链接都成功，运行期才因 ABI 不一致崩溃",
          "产物自动变成目标架构",
          "只会增加编译时间",
        ],
        answer: 1,
        explanation:
          "host 与 target 头文件版本接近时编译器不会报错，但结构体布局、符号版本与 ABI 细节可能不同，问题往往在目标设备上才暴露。",
      },
    ],
    interview: [
      {
        q: "从零为一个 aarch64 Linux 目标准备交叉编译环境，你会按什么顺序做？",
        a: "先确定三元组、libc 选型与目标内核版本；再获取与该目标配套的 sysroot，包含 libc 头文件、C++ 标准库、启动对象与动态加载器；然后配置编译器 --target 与 --sysroot，配置 CMake 工具链文件并限制 find 只在 sysroot 内查找；把 pkg-config 指向 target 专用目录；用一个只包含 stdio.h 的最小程序做编译、链接、目标机运行三步验证；最后用 readelf 检查解释器、NEEDED 与 RPATH，并把路径审计加入 CI。",
      },
      {
        q: "为什么不能把主机上的 .so 直接拷进目标设备使用？",
        a: "共享库与架构、libc、动态加载器和 ABI 绑定。主机的 x86-64 指令目标设备无法执行；即使架构相同，glibc 版本、符号版本、TLS 模型与异常表格式也可能不同。动态加载器路径与依赖库同样需要匹配。正确做法是使用目标 sysroot 中为该目标编译的库，或从源码用同一套工具链交叉编译。",
      },
    ],
  },
];
