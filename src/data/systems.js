export const SYSTEMS_LESSONS = [
  {
    id: "build-pipeline",
    trackId: "systems",
    order: 25,
    chapter: "25 / 构建全景",
    title: "从源文件到进程：编译、链接与加载",
    subtitle: "把 IDE 背后那条看不见的生产线拆成可观察的五个阶段。",
    difficulty: 2,
    minutes: 28,
    tags: ["toolchain", "ELF", "linker", "loader"],
    objectives: [
      "说清预处理、编译、汇编、链接、加载各自输入输出",
      "区分目标文件、静态库、共享库与可执行文件",
      "理解符号解析与未定义引用的真实含义",
    ],
    concepts: [
      {
        type: "p",
        text: "《程序员的自我修养》把程序的一生拆成几个阶段：源代码经过预处理器变成翻译单元，编译器生成汇编，汇编器生成目标文件，链接器把多个目标文件和库拼成可执行文件或共享库，加载器在进程启动时把段映射进虚拟地址空间。每一层都有自己的输入输出和错误形态。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "预处理", text: ".cpp + 头文件 → 展开后的 .i" },
          { key: "02", title: "编译", text: ".i → 汇编 .s，做语法检查与优化" },
          { key: "03", title: "汇编", text: ".s → 可重定位目标文件 .o" },
          { key: "04", title: "链接", text: ".o + .a/.so → 可执行文件" },
          { key: "05", title: "加载", text: "execve → 映射段 → 跳转入口" },
        ],
      },
      {
        type: "code",
        title: "把每个阶段留下来观察",
        code: `# 预处理：看宏展开与头文件搜索
g++ -E main.cpp -o main.i

# 编译到汇编
g++ -S -O2 main.i -o main.s

# 汇编到目标文件
g++ -c main.s -o main.o

# 链接，并保留未剥离符号
g++ main.o -o main

# 查看目标文件结构
readelf -h -S -s main.o
objdump -dr main.o`,
      },
      {
        type: "table",
        headers: ["阶段", "典型工具", "典型错误"],
        rows: [
          ["预处理", "g++ -E", "头文件找不到、宏冲突"],
          ["编译", "cc1plus", "语法错误、类型错误、模板实例化失败"],
          ["汇编", "as", "非法指令、重定位表达式错误"],
          ["链接", "ld / lld", "undefined reference、multiple definition"],
          ["加载", "ld-linux / dyld", "缺 .so、符号版本不匹配、权限错误"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "undefined reference 不是编译错误",
        text: "它表示“这个符号有人使用，但没人定义”。先确认函数是否真的实现、目标文件是否参与链接、库的链接顺序是否正确。C++ 还要检查命名空间、参数列表和 const 是否让符号名不同。",
      },
      {
        type: "p",
        text: "现代构建系统把这条流水线隐藏在 CMake、Gradle 或 Bazel 后面，但错误仍然发生在同一组阶段。看到构建日志时，先定位失败阶段，再去读具体命令，比盲目改代码有效得多。",
      },
    ],
    exercise: {
      title: "迷你符号解析器",
      brief:
        "模拟链接器第一项工作：收集定义与未定义引用，找出无法解析的符号和重复定义。输入一组 D/U 记录，输出排序后的结果。",
      requirements: [
        "读取整数 n，随后 n 行：D name 表示定义，U name 表示未定义引用",
        "同一符号可以被多次 U 引用，但只要有 D 定义即可解析",
        "输出 unresolved: 未解析符号，按字典序、空格分隔；没有则输出 none",
        "输出 duplicates: 被定义超过一次的符号，按字典序；没有则输出 none",
      ],
      starter: `#include <iostream>
#include <map>
#include <string>
#include <vector>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::map<std::string, int> definitions;
    std::map<std::string, int> references;

    for (int i = 0; i < n; ++i) {
        char kind = 0;
        std::string name;
        std::cin >> kind >> name;
        // TODO: 收集定义与引用
    }

    // TODO: 计算 unresolved 与 duplicates
    return 0;
}`,
      solution: `#include <iostream>
#include <map>
#include <string>
#include <vector>
#include <algorithm>

int main() {
    int n = 0;
    std::cin >> n;
    std::map<std::string, int> definitions;
    std::map<std::string, int> references;

    for (int i = 0; i < n; ++i) {
        char kind = 0;
        std::string name;
        std::cin >> kind >> name;
        if (kind == 'D') ++definitions[name];
        else ++references[name];
    }

    std::vector<std::string> unresolved;
    std::vector<std::string> duplicates;
    for (const auto& [name, count] : references) {
        if (definitions.find(name) == definitions.end()) unresolved.push_back(name);
    }
    for (const auto& [name, count] : definitions) {
        if (count > 1) duplicates.push_back(name);
    }
    std::sort(unresolved.begin(), unresolved.end());
    std::sort(duplicates.begin(), duplicates.end());

    std::cout << "unresolved: ";
    if (unresolved.empty()) std::cout << "none";
    for (std::size_t i = 0; i < unresolved.size(); ++i) {
        if (i) std::cout << ' ';
        std::cout << unresolved[i];
    }
    std::cout << '\\n';

    std::cout << "duplicates: ";
    if (duplicates.empty()) std::cout << "none";
    for (std::size_t i = 0; i < duplicates.size(); ++i) {
        if (i) std::cout << ' ';
        std::cout << duplicates[i];
    }
    std::cout << '\\n';
    return 0;
}`,
      hint: "map 已经按 key 排序，但输出前再 sort 更明确。只要 symbols 中存在 D，所有同名 U 都被解析；D 出现两次就是重复定义。",
      success: "你已经亲手完成了一次符号解析。下一节进入目标文件内部，看看这些符号和节到底放在哪里。",
      tests: [
        {
          name: "未解析与重复定义",
          stdin: "7\nD main\nD add\nU puts\nU printf\nU puts\nD add\nD printf\n",
          expected: "unresolved: puts\nduplicates: add\n",
        },
        {
          name: "缺少入口引用",
          stdin: "5\nD main\nD foo\nU bar\nD foo\nU main\n",
          expected: "unresolved: bar\nduplicates: foo\n",
        },
        {
          name: "全部可解析",
          stdin: "5\nU a\nU b\nU a\nD b\nD c\n",
          expected: "unresolved: a\nduplicates: none\n",
        },
      ],
    },
  },
  {
    id: "elf-sections",
    trackId: "systems",
    order: 26,
    chapter: "26 / ELF 解剖",
    title: "ELF、节与段：目标文件的内部地图",
    subtitle: "理解 .text、.data、.bss、符号表和重定位表如何组成一个可链接单元。",
    difficulty: 3,
    minutes: 30,
    tags: ["ELF", "section", "alignment"],
    objectives: [
      "区分 section 与 segment 的视角",
      "理解节对齐如何影响文件偏移",
      "能读懂 readelf -S / -s 的关键字段",
    ],
    concepts: [
      {
        type: "p",
        text: "目标文件不是“一堆机器码”，而是一组有名字、有权限、有对齐要求的节。链接器按节合并相同属性的内容，再把节组织成加载器能映射的段。section 面向链接，segment 面向运行。",
      },
      {
        type: "table",
        headers: ["节", "内容", "典型属性"],
        rows: [
          [".text", "可执行指令", "ALLOC + EXEC"],
          [".rodata", "只读常量、字符串字面量", "ALLOC"],
          [".data", "已初始化的全局/静态变量", "ALLOC + WRITE"],
          [".bss", "零初始化全局/静态变量", "ALLOC + WRITE，不占文件空间"],
          [".symtab", "符号表", "非 ALLOC，链接后可剥离"],
          [".rela.text", "重定位表", "非 ALLOC，链接时使用"],
        ],
      },
      {
        type: "code",
        title: "观察一个目标文件",
        code: `readelf -h main.o          # ELF 头：类型、入口、节头表位置
readelf -S main.o          # 节头表：名字、大小、偏移、对齐
readelf -s main.o          # 符号表：绑定、类型、所在节
readelf -r main.o          # 重定位表
objdump -d -r main.o       # 反汇编并标注重定位

# 查看加载视角的段
readelf -l ./main`,
      },
      {
        type: "p",
        text: "每个节都有 sh_addralign。布局器必须把当前位置向上对齐到该值的整数倍，否则后续指令或数据可能跨缓存行，甚至违反硬件对齐要求。对齐会在文件中制造空洞，这是“目标文件比源码大”的常见原因之一。",
      },
      {
        type: "callout",
        tone: "warn",
        title: ".bss 不等于不存在",
        text: ".bss 在文件里通常只记录大小，不存储实际的零；加载器会为它保留匿名零页。把大数组定义成全局未初始化变量，可执行文件不会变大，但进程的内存占用仍然会增加。",
      },
      {
        type: "p",
        text: "C++ 的 inline 变量、模板实例、虚函数表和 typeinfo 都会产生符号。理解节与符号，才能解释为什么两个看似相同的模板实例可能被合并，或者为什么某个静态变量在多个翻译单元中各有一份。",
      },
    ],
    exercise: {
      title: "计算节的布局偏移",
      brief:
        "给定若干节的名称、大小和对齐要求，按输入顺序计算每个节在文件中的起始与结束偏移，并输出总大小。",
      requirements: [
        "读取 n，随后 n 行 name size align",
        "每个节起点向上对齐到 align 的整数倍",
        "输出 name: start-end，最后输出 total: size",
        "偏移和大小都使用十进制",
      ],
      starter: `#include <iostream>
#include <string>
#include <cstdint>
#include <vector>

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    // TODO: 向上取整到 alignment 的倍数
    return value;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::uint64_t cursor = 0;

    for (int i = 0; i < n; ++i) {
        std::string name;
        std::uint64_t size = 0, align = 1;
        std::cin >> name >> size >> align;
        // TODO: 对齐、输出、推进 cursor
    }

    std::cout << "total: " << cursor << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <cstdint>

std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {
    if (alignment <= 1) return value;
    return (value + alignment - 1) / alignment * alignment;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::uint64_t cursor = 0;

    for (int i = 0; i < n; ++i) {
        std::string name;
        std::uint64_t size = 0, align = 1;
        std::cin >> name >> size >> align;
        cursor = alignUp(cursor, align);
        const std::uint64_t start = cursor;
        cursor += size;
        std::cout << name << ": " << start << '-' << cursor << '\\n';
    }

    std::cout << "total: " << cursor << '\\n';
    return 0;
}`,
      hint: "alignUp 的通用写法是 (value + align - 1) / align * align。先对齐 cursor，再记录 start，最后加上 size。align 为 0 时应按 1 处理。",
      success: "你已经在用链接器的视角思考文件布局。接下来把符号引用真正写回地址：重定位。",
      tests: [
        {
          name: "三个常见节",
          stdin: "3\n.text 100 16\n.rodata 40 8\n.data 24 4\n",
          expected: ".text: 0-100\n.rodata: 104-144\n.data: 144-168\ntotal: 168\n",
        },
        {
          name: "制造对齐空洞",
          stdin: "2\na 10 4\nb 5 16\n",
          expected: "a: 0-10\nb: 16-21\ntotal: 21\n",
        },
        {
          name: "包含 .bss",
          stdin: "4\n.text 100 16\n.rodata 40 8\n.data 24 4\n.bss 64 16\n",
          expected: ".text: 0-100\n.rodata: 104-144\n.data: 144-168\n.bss: 176-240\ntotal: 240\n",
        },
      ],
    },
  },
  {
    id: "static-link",
    trackId: "systems",
    order: 27,
    chapter: "27 / 静态链接",
    title: "符号解析与重定位：链接器做了什么",
    subtitle: "把多个 .o 合成一个地址空间，修正每一条跨文件引用。",
    difficulty: 3,
    minutes: 30,
    tags: ["static-link", "relocation", "symbol"],
    objectives: [
      "理解 S + A 的重定位公式",
      "区分绝对重定位与 PC 相对重定位",
      "能解释静态库链接顺序与未定义符号",
    ],
    concepts: [
      {
        type: "p",
        text: "编译单个源文件时，编译器并不知道 `printf` 或另一个 .o 中函数的最终地址。它会先留下一个占位值和一条重定位记录。链接器确定每个节的最终地址后，再按重定位类型把正确的值写回去。",
      },
      {
        type: "code",
        title: "重定位的常见公式",
        code: `R_X86_64_64:       S + A
R_X86_64_PC32:     S + A - P
R_X86_64_PLT32:    PLT(S) + A - P
R_AARCH64_CALL26:  按指令位域编码分支偏移

S = 符号最终地址
A = addend（加数）
P = 重定位发生的位置`,
      },
      {
        type: "p",
        text: "静态链接器会把同名节合并，例如所有 .text 合并成一个大的 .text，然后重新计算符号地址。它还需要处理强符号、弱符号、COMMON 符号和尚未解析的引用。多个强定义会产生 multiple definition，未定义引用会产生 undefined reference。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "静态库的顺序有讲究",
        text: "传统 Unix 链接器从左到右扫描静态库，只提取当前仍未解析符号所需的成员。如果库 A 依赖库 B，A 必须出现在 B 前面；或者使用 --start-group / --end-group 让链接器反复扫描。",
      },
      {
        type: "table",
        headers: ["重定位类型", "使用场景", "注意"],
        rows: [
          ["R_X86_64_64", "绝对地址、指针表", "PIE 下通常需要相对重定位"],
          ["R_X86_64_PC32", "同模块函数/变量相对调用", "受 ±2GB 距离限制"],
          ["R_X86_64_PLT32", "外部函数调用", "经 PLT 间接跳转"],
          ["R_AARCH64_ABS64", "64 位绝对地址", "arm64 常见"],
        ],
      },
      {
        type: "p",
        text: "理解重定位后，很多现象就不再神秘：为什么 PIE 更安全但地址不固定，为什么 `-fPIC` 会引入 GOT，为什么链接错误总在最后一步爆发，为什么调试版二进制里保留了大量非 ALLOC 的节。",
      },
    ],
    exercise: {
      title: "应用绝对重定位",
      brief:
        "模拟链接器把模块加载到基址 base 后，对每条 64 位绝对重定位写入 S + A。输入十六进制基址与重定位表，输出每条记录的目标地址。",
      requirements: [
        "第一行读取十六进制 base 与记录数 n",
        "随后 n 行读取十六进制 offset 与 addend",
        "对每条记录计算 value = base + addend",
        "输出 offset -> value，均使用 0x 前缀的十六进制",
      ],
      starter: `#include <iostream>
#include <iomanip>
#include <string>
#include <cstdint>

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << std::uppercase << value << std::dec;
}

int main() {
    std::string baseText;
    int n = 0;
    std::cin >> baseText >> n;
    const std::uint64_t base = parseHex(baseText);

    for (int i = 0; i < n; ++i) {
        std::string offsetText, addendText;
        std::cin >> offsetText >> addendText;
        // TODO: 计算并输出
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <iomanip>
#include <string>
#include <cstdint>

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << std::uppercase << value << std::dec;
}

int main() {
    std::string baseText;
    int n = 0;
    std::cin >> baseText >> n;
    const std::uint64_t base = parseHex(baseText);

    for (int i = 0; i < n; ++i) {
        std::string offsetText, addendText;
        std::cin >> offsetText >> addendText;
        const std::uint64_t offset = parseHex(offsetText);
        const std::uint64_t addend = parseHex(addendText);
        printHex(offset);
        std::cout << " -> ";
        printHex(base + addend);
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "offset 只用于输出定位，不参与 value 的计算。绝对重定位是 S + A；这里的 S 就是模块基址 base。注意输出后恢复十进制，避免影响后续。",
      success: "你已经把符号地址写回了引用点。接下来进入动态链接：地址在加载时才确定，GOT 和 PLT 如何协作。",
      tests: [
        {
          name: "两个绝对重定位",
          stdin: "0x400000 2\n0x1000 0x20\n0x2000 0x120\n",
          expected: "0x1000 -> 0x400020\n0x2000 -> 0x400120\n",
        },
        {
          name: "低基址",
          stdin: "0x10000 2\n0 0x8\n0x100 0x20\n",
          expected: "0x0 -> 0x10008\n0x100 -> 0x10020\n",
        },
        {
          name: "零基址",
          stdin: "0x0 1\n0x1234 0x10\n",
          expected: "0x1234 -> 0x10\n",
        },
      ],
    },
  },
  {
    id: "dynamic-link",
    trackId: "systems",
    order: 28,
    chapter: "28 / 动态链接",
    title: "PIC、GOT 与 PLT：地址在加载时才确定",
    subtitle: "共享库如何让同一份代码被多个进程映射，又保持地址独立。",
    difficulty: 3,
    minutes: 32,
    tags: ["dynamic-link", "PIC", "GOT", "PLT"],
    objectives: [
      "理解位置无关代码与 GOT 的作用",
      "解释 PLT 延迟绑定的过程",
      "能读懂 ldd、readelf -d 与 LD_DEBUG 的关键输出",
    ],
    concepts: [
      {
        type: "p",
        text: "共享库会被多个进程映射到不同虚拟地址，因此代码不能写死绝对地址。位置无关代码（PIC）通过 RIP 相对寻址访问本模块数据，通过 GOT（全局偏移表）间接访问外部符号，通过 PLT（过程链接表）跳转到外部函数。",
      },
      {
        type: "code",
        title: "一次外部函数调用大致发生什么",
        code: `call printf@PLT
  → 跳转到 .plt 中的桩代码
  → 第一次：动态链接器解析 printf，写入 GOT
  → 后续：GOT 已缓存真实地址，直接跳转

# 观察
readelf -r ./main | grep printf
objdump -d -j .plt ./main
LD_DEBUG=bindings ./main`,
      },
      {
        type: "table",
        headers: ["机制", "解决的问题", "代价"],
        rows: [
          ["PIC", "代码不依赖固定加载地址", "少量寄存器/指令开销"],
          ["GOT", "存放外部符号的运行时地址", "一次额外内存间接访问"],
          ["PLT", "延迟绑定外部函数", "第一次调用有解析成本"],
          ["RPATH/RUNPATH", "告诉加载器去哪找依赖库", "配置不当会引入安全风险"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "为什么要用 ldd 和 readelf -d 对照",
        text: "ldd 展示运行时依赖解析结果，readelf -d 展示 DT_NEEDED、RPATH、SONAME 等静态元数据。线上“找不到 .so”时，先确认这两者是否一致，再检查 LD_LIBRARY_PATH 与加载器缓存。",
      },
      {
        type: "p",
        text: "动态库升级还会遇到符号版本与 ABI 兼容问题。删除一个导出函数、改变结构体布局或修改 inline 函数语义，都可能让旧二进制在新库上崩溃。SONAME 和符号版本就是为这种演进设计的边界。",
      },
      {
        type: "p",
        text: "Android 上的 `.so` 同样遵循 ELF 与动态链接模型，但加载器、命名空间、页面大小和打包规则不同。理解 GOT/PLT 后，再看 JNI 的符号查找与 `dlopen` 会顺畅很多。",
      },
    ],
    exercise: {
      title: "模拟 PLT 延迟绑定",
      brief:
        "记录一组外部函数调用。某个符号第一次出现时发生一次绑定，之后命中 GOT；输出每个符号的调用/绑定次数和总绑定数。",
      requirements: [
        "读取 n 与 n 个函数名，按出现顺序处理",
        "第一次出现：binds 加 1；每次出现：calls 加 1",
        "按首次出现顺序输出 name calls=<c> binds=<b>",
        "最后输出 total_bindings: <不同符号数>",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

struct CallStat {
    int calls = 0;
    int binds = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<std::string> order;
    std::unordered_map<std::string, CallStat> stats;

    for (int i = 0; i < n; ++i) {
        std::string name;
        std::cin >> name;
        // TODO: 维护首次出现顺序与调用/绑定计数
    }

    // TODO: 输出
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

struct CallStat {
    int calls = 0;
    int binds = 0;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<std::string> order;
    std::unordered_map<std::string, CallStat> stats;

    for (int i = 0; i < n; ++i) {
        std::string name;
        std::cin >> name;
        auto [it, inserted] = stats.try_emplace(name);
        if (inserted) {
            order.push_back(name);
            it->second.binds = 1;
        }
        ++it->second.calls;
    }

    for (const std::string& name : order) {
        const CallStat& stat = stats[name];
        std::cout << name << " calls=" << stat.calls
                  << " binds=" << stat.binds << '\\n';
    }
    std::cout << "total_bindings: " << order.size() << '\\n';
    return 0;
}`,
      hint: "用 try_emplace 判断是否首次出现；首次出现时记录顺序并把 binds 设为 1。之后无论多少次调用都不再绑定。",
      success: "你已经理解延迟绑定为何能降低启动成本。下一节把视角拉到进程：ELF 段如何被加载器映射进虚拟内存。",
      tests: [
        {
          name: "混合调用",
          stdin: "5\nprintf printf malloc printf free\n",
          expected: "printf calls=3 binds=1\nmalloc calls=1 binds=1\nfree calls=1 binds=1\ntotal_bindings: 3\n",
        },
        {
          name: "重复调用",
          stdin: "3\nputs puts puts\n",
          expected: "puts calls=3 binds=1\ntotal_bindings: 1\n",
        },
        {
          name: "两个符号交替",
          stdin: "5\nmalloc free malloc free malloc\n",
          expected: "malloc calls=3 binds=1\nfree calls=2 binds=1\ntotal_bindings: 2\n",
        },
      ],
    },
  },
  {
    id: "program-load",
    trackId: "systems",
    order: 29,
    chapter: "29 / 程序加载",
    title: "虚拟内存、段映射与进程启动",
    subtitle: "execve 之后，操作系统如何把 ELF 变成可运行的进程。",
    difficulty: 3,
    minutes: 30,
    tags: ["loader", "virtual-memory", "segment", "execve"],
    objectives: [
      "区分文件大小 filesz 与内存大小 memsz",
      "理解 .bss 的零填充与按需分页",
      "说清从 execve 到 main 的启动路径",
    ],
    concepts: [
      {
        type: "p",
        text: "加载器并不把所有文件一次性读进内存。它读取 ELF 的程序头表，把每个 PT_LOAD 段映射到进程虚拟地址空间；文件中有内容的部分映射文件页，超出 filesz 但小于 memsz 的部分映射匿名零页。真正访问时再触发缺页中断，按需从磁盘读取。",
      },
      {
        type: "code",
        title: "一个 PT_LOAD 段的两个大小",
        code: `LOAD 0x000000 0x400000 0x400000
     0x0005b0 0x0007d8 RW  0x1000

vaddr = 0x400000
filesz = 0x5b0   // 文件中实际有内容
memsz  = 0x7d8   // 进程内需要的大小

[0x400000, 0x4005b0) 文件映射
[0x4005b0, 0x4007d8) 零页 (.bss)`,
      },
      {
        type: "h",
        text: "从 execve 到 main",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "execve", text: "内核校验 ELF，销毁旧地址空间" },
          { key: "02", title: "映射", text: "建立代码、数据、栈、vDSO、解释器映射" },
          { key: "03", title: "入口", text: "跳到 ELF e_entry，通常是 _start" },
          { key: "04", title: "CRT", text: "初始化 libc、构造全局对象，调用 main" },
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "虚拟地址不是物理地址",
        text: "两个进程可以把同一个共享库映射到不同虚拟地址，也可以把同一份只读代码页共享到不同进程。看懂 /proc/self/maps，才算真正看见进程的内存布局。",
      },
      {
        type: "p",
        text: "ASLR 会在每次启动时随机化栈、堆、共享库和 PIE 可执行文件的基址，降低利用固定地址漏洞的成功率。它不改变 ELF 的逻辑结构，只改变映射位置。",
      },
    ],
    exercise: {
      title: "查询地址落在文件段还是零页",
      brief:
        "给定若干 PT_LOAD 段的 vaddr、filesz、memsz，判断查询地址属于文件内容、.bss 零填充，还是未映射。",
      requirements: [
        "读取 n，随后 n 行十六进制 vaddr filesz memsz",
        "读取 q，随后 q 个十六进制地址",
        "地址在 [vaddr, vaddr+filesz) 输出 file",
        "地址在 [vaddr+filesz, vaddr+memsz) 输出 bss，否则输出 unmapped",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>
#include <cstdint>

struct Segment {
    std::uint64_t vaddr = 0;
    std::uint64_t filesz = 0;
    std::uint64_t memsz = 0;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Segment> segments(n);
    for (Segment& segment : segments) {
        std::string v, f, m;
        std::cin >> v >> f >> m;
        segment = {parseHex(v), parseHex(f), parseHex(m)};
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string addressText;
        std::cin >> addressText;
        // TODO: 查找并分类
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>
#include <cstdint>

struct Segment {
    std::uint64_t vaddr = 0;
    std::uint64_t filesz = 0;
    std::uint64_t memsz = 0;
};

std::uint64_t parseHex(const std::string& text) {
    return std::stoull(text, nullptr, 16);
}

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Segment> segments(n);
    for (Segment& segment : segments) {
        std::string v, f, m;
        std::cin >> v >> f >> m;
        segment = {parseHex(v), parseHex(f), parseHex(m)};
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string addressText;
        std::cin >> addressText;
        const std::uint64_t address = parseHex(addressText);
        std::string kind = "unmapped";
        for (const Segment& segment : segments) {
            if (address >= segment.vaddr && address < segment.vaddr + segment.filesz) {
                kind = "file";
                break;
            }
            if (address >= segment.vaddr + segment.filesz &&
                address < segment.vaddr + segment.memsz) {
                kind = "bss";
                break;
            }
        }
        std::cout << addressText << ": " << kind << '\\n';
    }
    return 0;
}`,
      hint: "先判断 filesz 区间，再判断 memsz 中多出来的零填充区间。输出时保留原始查询字符串，避免前导零被格式化掉。",
      success: "你已经在用加载器的方式看地址。下一节把栈、堆、BSS 和写时复制放进同一张进程内存地图。",
      tests: [
        {
          name: "文件段与零页",
          stdin: "2\n0x1000 0x200 0x300\n0x2000 0x100 0x180\n4\n0x1100\n0x1250\n0x2150\n0x3000\n",
          expected: "0x1100: file\n0x1250: bss\n0x2150: bss\n0x3000: unmapped\n",
        },
        {
          name: "边界查询",
          stdin: "1\n0x1000 0x100 0x200\n3\n0x1000\n0x11ff\n0x1200\n",
          expected: "0x1000: file\n0x11ff: bss\n0x1200: unmapped\n",
        },
      ],
    },
  },
  {
    id: "memory-layout",
    trackId: "systems",
    order: 30,
    chapter: "30 / 进程内存",
    title: "栈、堆、BSS 与写时复制",
    subtitle: "进程的地址空间不是一整块内存，而是有边界、有权限、有生命周期的区域。",
    difficulty: 3,
    minutes: 30,
    tags: ["stack", "heap", "BSS", "COW"],
    objectives: [
      "描述 text/data/bss/heap/stack 的相对位置与权限",
      "理解栈帧对齐与栈溢出的原因",
      "解释 fork 后写时复制发生了什么",
    ],
    concepts: [
      {
        type: "p",
        text: "一个典型 Linux 进程从低地址到高地址依次包括：只读代码与常量、可读写数据、BSS、堆（向高地址增长）、共享库映射、栈（向低地址增长）以及内核映射。每一段都有独立的权限，越权访问会触发段错误。",
      },
      {
        type: "code",
        title: "在进程内观察布局",
        code: `cat /proc/self/maps

# 也可以直接打印不同对象的地址
int global_init = 1;      // .data
int global_zero;          // .bss
int main() {
    int local = 0;        // stack
    int* heap = new int;  // heap
    const char* s = "hi"; // .rodata
}`,
      },
      {
        type: "p",
        text: "函数调用时，编译器会在栈上分配局部变量、保存返回地址和寄存器。大多数 ABI 要求栈指针在调用边界保持 16 字节对齐，因此帧大小往往会被向上取整。栈大小有限，深递归或超大局部数组会导致栈溢出。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "fork 之后的写时复制",
        text: "fork 不会立刻复制整个地址空间，而是让父子进程共享只读物理页。任一方写入时触发缺页，内核才复制该页。理解 COW 就能解释为什么 fork 很快，但大量写入后内存会迅速上升。",
      },
      {
        type: "p",
        text: "堆由 malloc/new 管理，分配器通常向操作系统申请较大的 arena，再切分成小块。频繁分配释放会造成碎片和锁竞争。推理引擎因此常使用预分配内存池和 arena，把生命周期相同的张量放在一起。",
      },
      {
        type: "table",
        headers: ["区域", "增长方向", "典型内容", "权限"],
        rows: [
          [".text/.rodata", "固定", "指令、字符串常量", "R-X / R--"],
          [".data/.bss", "固定", "全局、静态变量", "RW-"],
          ["heap", "低 → 高", "new/malloc", "RW-"],
          ["stack", "高 → 低", "局部变量、返回地址", "RW-"],
        ],
      },
    ],
    exercise: {
      title: "计算栈帧对齐后的栈指针",
      brief:
        "模拟一次函数调用链：每个栈帧大小按 16 字节向上对齐，栈从 0x100000 向低地址增长。输出最终 SP 与总占用。",
      requirements: [
        "读取 n 与 n 个帧大小（字节）",
        "每个帧大小向上对齐到 16 的整数倍",
        "初始 SP = 0x100000，每层调用减去对齐后的帧大小",
        "输出 sp: 0x... 与 total: 字节数，十六进制大写",
      ],
      starter: `#include <iostream>
#include <iomanip>
#include <cstdint>
#include <string>

std::uint64_t align16(std::uint64_t value) {
    return (value + 15) / 16 * 16;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::uint64_t sp = 0x100000;
    std::uint64_t total = 0;

    for (int i = 0; i < n; ++i) {
        std::uint64_t frame = 0;
        std::cin >> frame;
        // TODO: 对齐并压栈
    }

    std::cout << "sp: 0x" << std::hex << std::uppercase << sp << std::dec << '\\n';
    std::cout << "total: " << total << '\\n';
    return 0;
}`,
      solution: `#include <iostream>
#include <iomanip>
#include <cstdint>

std::uint64_t align16(std::uint64_t value) {
    return (value + 15) / 16 * 16;
}

int main() {
    int n = 0;
    std::cin >> n;
    std::uint64_t sp = 0x100000;
    std::uint64_t total = 0;

    for (int i = 0; i < n; ++i) {
        std::uint64_t frame = 0;
        std::cin >> frame;
        const std::uint64_t aligned = align16(frame);
        total += aligned;
        sp -= aligned;
    }

    std::cout << "sp: 0x" << std::hex << std::uppercase << sp << std::dec << '\\n';
    std::cout << "total: " << total << '\\n';
    return 0;
}`,
      hint: "每一层都先对齐再减，不能先累加原始大小最后只对齐一次；两者在多层调用下结果不同。",
      success: "你已经能把调用链映射成栈的变化。下一节看跨语言边界最容易出错的地方：ABI 与结构体布局。",
      tests: [
        {
          name: "三层调用",
          stdin: "3\n10 24 50\n",
          expected: "sp: 0xFFF90\ntotal: 112\n",
        },
        {
          name: "小帧对齐",
          stdin: "2\n1 1\n",
          expected: "sp: 0xFFFE0\ntotal: 32\n",
        },
        {
          name: "四个对齐帧",
          stdin: "4\n16 16 16 16\n",
          expected: "sp: 0xFFFC0\ntotal: 64\n",
        },
      ],
    },
  },
  {
    id: "abi-layout",
    trackId: "systems",
    order: 31,
    chapter: "31 / ABI",
    title: "结构体布局、对齐与跨语言 ABI",
    subtitle: "为什么两个编译器都“正确”，结构体大小却可能不同。",
    difficulty: 3,
    minutes: 30,
    tags: ["ABI", "alignment", "struct", "padding"],
    objectives: [
      "按对齐规则计算结构体偏移与大小",
      "理解 padding 与 ABI 稳定性的关系",
      "知道 JNI/FFI 边界为什么应使用固定宽度类型",
    ],
    concepts: [
      {
        type: "p",
        text: "ABI（Application Binary Interface）规定函数调用约定、寄存器使用、名称修饰、异常传播、结构体布局和基本类型大小。C++ 源码兼容不等于二进制兼容；只要 ABI 变了，旧目标文件就不能与新库安全链接。",
      },
      {
        type: "code",
        title: "一个结构体如何排布",
        code: `struct Example {
    char  a;  // offset 0
    int   b;  // 需要 4 字节对齐 → offset 4
    char  c;  // offset 8
};            // 总大小对齐到 4 → 12

// 字段顺序会改变 padding
struct Reordered {
    int   b;  // 0
    char  a;  // 4
    char  c;  // 5
};            // size 8`,
      },
      {
        type: "p",
        text: "每个字段的偏移必须满足自身对齐要求，结构体总大小必须是最大对齐的整数倍，这样数组中相邻元素才能保持正确对齐。为了减少 padding，通常把大对齐字段放在前面；但这会改变布局，不能随意用于已发布的 ABI。",
      },
      {
        type: "table",
        headers: ["类型", "常见大小", "对齐"],
        rows: [
          ["char / int8_t", "1", "1"],
          ["short / int16_t", "2", "2"],
          ["int / int32_t", "4", "4"],
          ["long long / int64_t", "8", "8"],
          ["double", "8", "8"],
          ["指针（64 位）", "8", "8"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "跨 JNI 不要传 C++ 容器",
        text: "std::string、std::vector 的布局属于标准库实现细节，不能直接跨语言传递。JNI 边界应使用 jint、jlong、jbyteArray、DirectByteBuffer 等稳定类型，并明确字节序、所有权和生命周期。",
      },
      {
        type: "p",
        text: "Android 的 arm64-v8a 与 armeabi-v7a 在指针大小、对齐和调用约定上不同；同一个结构体在两个 ABI 下可能大小不同。发布 native 库时，必须为每个目标 ABI 单独编译并测试。",
      },
    ],
    exercise: {
      title: "计算结构体布局",
      brief:
        "给定字段类型序列，按标准对齐规则计算每个字段的偏移、结构体总大小和最大对齐。",
      requirements: [
        "读取 n 与 n 个类型：char/short/int/long/double/ptr",
        "按声明顺序放置字段，每个字段偏移向上对齐到自身对齐",
        "结构体总大小向上对齐到最大字段对齐",
        "输出 size、align 与 offset 三行，偏移空格分隔",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>
#include <algorithm>
#include <cstdint>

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
    std::uint64_t offset = 0;
    std::uint64_t maxAlign = 1;
    std::vector<std::uint64_t> offsets;

    for (int i = 0; i < n; ++i) {
        std::string type;
        std::cin >> type;
        const TypeInfo info = infoFor(type);
        // TODO: 对齐 offset，记录字段偏移
    }

    // TODO: 计算总大小并输出
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>
#include <algorithm>
#include <cstdint>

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
    std::cin >> n;
    std::uint64_t offset = 0;
    std::uint64_t maxAlign = 1;
    std::vector<std::uint64_t> offsets;

    for (int i = 0; i < n; ++i) {
        std::string type;
        std::cin >> type;
        const TypeInfo info = infoFor(type);
        offset = alignUp(offset, info.align);
        offsets.push_back(offset);
        offset += info.size;
        maxAlign = std::max(maxAlign, info.align);
    }

    const std::uint64_t size = alignUp(offset, maxAlign);
    std::cout << "size: " << size << '\\n';
    std::cout << "align: " << maxAlign << '\\n';
    std::cout << "offset:";
    for (std::uint64_t value : offsets) std::cout << ' ' << value;
    std::cout << '\\n';
    return 0;
}`,
      hint: "每个字段先对齐当前 offset，再记录，再增加字段大小。最后用最大对齐把结构体总大小向上取整。long/double/ptr 都按 8 字节处理。",
      success: "你已经能解释 padding 和 ABI 兼容的代价。最后一节把符号、调试信息与性能工具串起来。",
      tests: [
        {
          name: "char-int-char",
          stdin: "3\nchar int char\n",
          expected: "size: 12\nalign: 4\noffset: 0 4 8\n",
        },
        {
          name: "double-char",
          stdin: "2\ndouble char\n",
          expected: "size: 16\nalign: 8\noffset: 0 8\n",
        },
        {
          name: "交错类型",
          stdin: "4\nchar short char int\n",
          expected: "size: 12\nalign: 4\noffset: 0 2 4 8\n",
        },
      ],
    },
  },
  {
    id: "symbol-tools",
    trackId: "systems",
    order: 32,
    chapter: "32 / 工具链",
    title: "符号、调试信息与性能工具",
    subtitle: "从崩溃地址到函数名，从构建产物到线上性能证据。",
    difficulty: 3,
    minutes: 28,
    tags: ["symbol", "addr2line", "sanitizer", "perf"],
    objectives: [
      "用 nm/readelf 定位符号与节",
      "理解调试信息、剥离与 addr2line 的关系",
      "建立 sanitizer + profiler 的排查流程",
    ],
    concepts: [
      {
        type: "p",
        text: "崩溃栈里通常只有一串地址。要把地址翻译成函数名和行号，需要符号表与调试信息。发布包常剥离符号以减小体积，但必须把未剥离的符号文件归档，否则线上崩溃将无法定位。",
      },
      {
        type: "code",
        title: "常用排查命令",
        code: `nm -C ./app | grep Engine        # -C 还原 C++ 符号
readelf -sW ./app | grep FUNC
addr2line -Cfipe ./app 0x4011a0

# 运行期检查
g++ -fsanitize=address,undefined -g main.cpp
valgrind --tool=memcheck ./app

# 性能采样
perf record -g ./app
perf report`,
      },
      {
        type: "table",
        headers: ["工具", "回答的问题", "代价"],
        rows: [
          ["nm/readelf", "符号在哪、是什么类型", "静态查看，无运行开销"],
          ["addr2line", "这个地址对应哪一行源码", "需要调试信息"],
          ["ASan/UBSan", "有没有越界、UB、泄漏", "运行变慢、内存增加"],
          ["perf/simpleperf", "时间花在哪些函数", "采样精度与符号质量相关"],
          ["strace", "程序发起了哪些系统调用", "跟踪开销大"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先复现，再定位，最后优化",
        text: "没有稳定复现和证据的优化，通常只是把复杂度从一处搬到另一处。先用 sanitizer 排除正确性问题，再用 profiler 找热点，最后用基准测试证明改动有效。",
      },
      {
        type: "p",
        text: "符号解析也发生在程序内部。Linux 的 backtrace、Android 的 unwind、C++ 的 RTTI 和异常表都依赖地址与元数据。理解符号表后，你会更容易读懂崩溃日志里的偏移、内联帧和调用栈缺失。",
      },
      {
        type: "p",
        text: "发布构建应保留一份带调试信息的产物，并按 build-id 与线上二进制对应。只保留 `.debug` 文件、运行时剥离 `.symtab`，是兼顾体积与可诊断性的常见方案。",
      },
    ],
    exercise: {
      title: "把地址翻译成最近函数",
      brief:
        "模拟 addr2line 的符号查找：给定按地址排序的函数符号和查询地址，找到不大于该地址的最近函数。",
      requirements: [
        "读取 n，随后 n 行十六进制地址与函数名",
        "读取 q 与 q 个十六进制查询地址",
        "对每个地址输出 addr -> name；早于所有符号则输出 ?",
        "输出保留查询地址的原始字符串",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>
#include <algorithm>
#include <cstdint>

struct Symbol {
    std::uint64_t address;
    std::string name;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Symbol> symbols(n);
    for (Symbol& symbol : symbols) {
        std::string address;
        std::cin >> address >> symbol.name;
        symbol.address = std::stoull(address, nullptr, 16);
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string query;
        std::cin >> query;
        // TODO: 二分查找最近符号
    }
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>
#include <algorithm>
#include <cstdint>

struct Symbol {
    std::uint64_t address;
    std::string name;
};

int main() {
    int n = 0;
    std::cin >> n;
    std::vector<Symbol> symbols(n);
    for (Symbol& symbol : symbols) {
        std::string address;
        std::cin >> address >> symbol.name;
        symbol.address = std::stoull(address, nullptr, 16);
    }
    std::sort(symbols.begin(), symbols.end(), [](const Symbol& a, const Symbol& b) {
        return a.address < b.address;
    });

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string query;
        std::cin >> query;
        const std::uint64_t address = std::stoull(query, nullptr, 16);
        const auto it = std::upper_bound(
            symbols.begin(), symbols.end(), address,
            [](std::uint64_t value, const Symbol& symbol) {
                return value < symbol.address;
            });
        std::cout << query << " -> ";
        if (it == symbols.begin()) {
            std::cout << '?';
        } else {
            std::cout << std::prev(it)->name;
        }
        std::cout << '\\n';
    }
    return 0;
}`,
      hint: "用 upper_bound 找第一个地址严格大于查询的符号，再回退一个就是最近函数；如果迭代器等于 begin，说明查询地址在所有函数之前。",
      success: "你已经打通了从地址到符号的路径。接下来用四个综合挑战，把 C++、链接器和推理内核放到同一个问题里。",
      tests: [
        {
          name: "三个函数区间",
          stdin: "3\n0x1000 main\n0x1200 foo\n0x1400 bar\n3\n0x1210\n0x13ff\n0x900\n",
          expected: "0x1210 -> foo\n0x13ff -> foo\n0x900 -> ?\n",
        },
        {
          name: "边界地址",
          stdin: "2\n0x1000 main\n0x2000 helper\n3\n0x1000\n0x1fff\n0x2000\n",
          expected: "0x1000 -> main\n0x1fff -> main\n0x2000 -> helper\n",
        },
        {
          name: "未排序输入",
          stdin: "3\n0x2000 c\n0x1000 a\n0x1800 b\n2\n0x1900\n0x2100\n",
          expected: "0x1900 -> b\n0x2100 -> c\n",
        },
      ],
    },
  },
];
