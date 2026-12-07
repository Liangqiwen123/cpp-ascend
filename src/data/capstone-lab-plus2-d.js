// Native Lab · 综合篇扩建 D 卷：系统与边界挑战。
// 六节挑战课：ELF 体检、栈回溯、core dump 判读、JNI 线程、加固审计、增量构建。
// 与 capstones.js 共用同一套 schema：concepts / deepDive 只使用
// p / h / code / callout / table / list 六种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，仅依赖标准库。

export const CAPSTONE_LAB_PLUS2_D_LESSONS = [
  {
    id: "capstone-elf-inspector",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：ELF 体检与地址地图",
    subtitle: "把魔数、节区间、符号偏移与 BSS 放进同一份可核对报告。",
    difficulty: 3,
    minutes: 42,
    tags: [
      "ELF",
      "section",
      "symbol",
      "BSS",
      "address-space",
    ],
    objectives: [
      "校验 ELF 头的魔数、位宽、字节序与文件类型，并给出首个失败原因",
      "用半开区间把虚拟地址映射到节，正确处理相邻节与 one-past-end 边界",
      "区分文件字节、BSS 字节与可执行字节，识别同时可写可执行的节",
    ],
    concepts: [
      {
        type: "h",
        text: "先验头，再读表",
      },
      {
        type: "p",
        text: "ELF 头是整份文件的入口。它用四个字节的魔数声明身份，再用位宽、字节序、文件类型和机器类型描述后续所有结构的读法。魔数不对，后面的偏移、尺寸和地址都可能只是恰好能读出来的噪声。因此体检报告的第一行永远是可解析性结论，而不是符号数量。真实工具在魔数失败时也会给出十六进制转储，但不会假装自己还能完成符号解析。",
      },
      {
        type: "table",
        headers: [
          "字段",
          "本课取值",
          "读错的后果",
        ],
        rows: [
          [
            "magic",
            "0x7f454c46",
            "文件身份不成立，后续偏移不可信",
          ],
          [
            "class",
            "32 或 64",
            "字长未知，地址与结构体步长都会算错",
          ],
          [
            "endian",
            "LSB 或 MSB",
            "多字节字段按相反顺序解释",
          ],
          [
            "type",
            "EXEC、DYN、REL",
            "把可执行文件、共享对象与目标文件混为一谈",
          ],
          [
            "entry",
            "入口虚拟地址",
            "调试器在错误位置下断点",
          ],
        ],
      },
      {
        type: "p",
        text: "调试信息里常见的另一组概念是节表与程序头表。节表服务链接器、调试器和静态分析工具，按 .text、.data、.bss 这类逻辑单位切分文件；程序头表服务加载器，按 PT_LOAD 这类段描述内存映射。两者描述同一批字节，却不是同一张地图。本挑战按节表建模，因为符号与地址查询都以节为单位；真正执行时，内核只看程序头。",
      },
      {
        type: "code",
        title: "体检一个可执行文件的三条命令",
        code: `readelf -h ./app
readelf -SW ./app
readelf -sW ./app

# 需要段视图时再加一条
readelf -lW ./app`,
      },
      {
        type: "p",
        text: "地址到节的映射必须使用半开区间：start 小于等于 address，address 严格小于 start 加 size。相邻两节首尾相接时，边界地址属于后一节，不属于前一节。这个约定和数组的 one-past-end、迭代器的 end 完全一致。若写成闭区间，边界地址会同时命中两节，查询结果就依赖遍历顺序，报告无法复现。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "区间加法也会溢出",
        text: "start 加 size 在 64 位地址空间里可能回绕。生产级解析器会先判断 size 是否大于最大值减 start，再决定是否信任这个节。测试数据通常不会走到这一步，但格式解析器一旦接受外部输入，溢出检查就是安全边界，而不是可选的健壮性优化。",
      },
      {
        type: "p",
        text: "符号表里的 st_value 有两套语义。在可执行文件或共享对象里，它通常是虚拟地址；在可重定位目标文件里，它常常是节内偏移。本挑战把换算拆开，输入直接给节名与节内偏移，输出统一成节名加偏移的形式。这样既避免依赖具体链接阶段的语义，又能把边界判断单独测清楚。",
      },
      {
        type: "table",
        headers: [
          "条件",
          "输出",
          "含义",
        ],
        rows: [
          [
            "节存在且 offset 小于 size",
            "name: .text+0x10",
            "符号落在节内",
          ],
          [
            "offset 等于 size",
            "name: ?",
            "刚过末尾，属于 one-past-end",
          ],
          [
            "offset 大于 size",
            "name: ?",
            "越界，符号表或输入已损坏",
          ],
          [
            "节名不存在",
            "name: ?",
            "无法建立映射，不能猜",
          ],
        ],
      },
      {
        type: "p",
        text: "BSS 是最容易被算错的部分。类型为 NOBITS 的节在文件里不占字节，加载时却要占内存，并由内核清零。把 NOBITS 的尺寸加进文件体积会高估磁盘占用，把它忽略又会低估内存占用。报告因此分成 file-bytes 与 bss-bytes 两行：前者回答文件多大，后者回答加载后多出多少零页。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "W+X 是值得追查的信号",
        text: "同时可写又可执行的节在 JIT、旧式 trampoline 或手写汇编里偶尔出现，但在普通业务二进制里非常少见。它意味着攻击者一旦拿到写原语，就可能直接把指令写进可执行页。体检报告不必直接判恶意，但应该把这个信号显式标出来，交给后续审计。",
      },
      {
        type: "p",
        text: "真实工具还会检查节重叠、节对齐、符号表字符串越界、重定位目标缺失和动态段一致性。本挑战只保留四个可验证指标：头部是否自洽、文件与 BSS 各占多少、符号能否落到节内、地址能否唯一映射。指标少，但每一条都能用一份手工构造的输入证伪，这正是最小体检器的价值。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "为什么 strip 之后程序仍然能跑",
      },
      {
        type: "p",
        text: "strip 删除的是符号表、调试节和节名这类分析信息，程序头表与真正的代码字节仍然保留。加载器按程序头把文件映射进内存，跳到入口，全程不需要节名。反过来说，只要程序头还在，即使 readelf -S 只剩一个空表，进程依然可以启动。理解这一点，就不会把节表当成运行时必需品。做二进制分析时，先读程序头建立映射图，再用节表补充语义，顺序不能反。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "报告要能指向证据",
        text: "体检结论若只写“文件可疑”，没人能复核。把魔数、位宽、entry、每个节的区间和符号偏移都打印出来，读者才能沿着某一行回到原始字节。安全工具的可信度来自可复查的中间量，而不是最终那一句判定。",
      },
    ],
    quiz: [
      {
        q: "魔数不匹配时，最合理的处理方式是？",
        options: [
          "忽略魔数，继续按节表解析",
          "立即报告魔数错误，后续结果只作参考",
          "自动把文件当成 32 位 ELF",
          "把魔数改写成正确值再继续",
        ],
        answer: 1,
        explanation: "魔数决定后续结构的解释方式，失败后所有偏移都失去依据。正确做法是显式报告首个失败原因，而不是猜测或修补输入。",
      },
      {
        q: "符号偏移恰好等于所在节的 size，应判定为？",
        options: [
          "节内最后一个字节",
          "节外，属于 one-past-end",
          "下一节的第一个字节",
          "自动归入 BSS",
        ],
        answer: 1,
        explanation: "节区间是半开区间，合法偏移必须严格小于 size。等于 size 表示刚好越过末尾，不能算作节内符号。",
      },
    ],
    interview: [
      {
        q: "readelf -S 与 readelf -l 的输出为什么经常对不上？",
        a: "两者描述不同视图。节表按链接与调试的逻辑单位切分文件，一个节可以落在某个段的文件范围内，也可以完全不进入任何段，例如调试节。程序头表按加载器的映射单位描述内存，一个段可以覆盖多个节。比较时应该先把节的地址区间投影到段上，再检查覆盖关系，而不是逐行对齐名字。",
      },
      {
        q: "拿到一个符号的 st_value，如何还原到源码位置？",
        a: "先确认文件类型与 st_value 语义：可执行文件里通常是虚拟地址，可重定位文件里是节内偏移。虚拟地址要先减去所在段的加载基址，得到文件内偏移，再查调试行表把地址映射到编译单元、行号和列号。若二进制被 strip 但没有删调试信息，仍可用行表；若调试信息也被剥离，就只能退回到符号表加反汇编推断。",
      },
    ],
    exercise: {
      title: "ELF 体检报告",
      brief: "读取一份文本化的 ELF 头、节表、符号表与地址查询，输出可复核的体检报告。所有十六进制输出使用小写 0x 前缀。",
      requirements: [
        "第一行读取 magic class endian machine type entry 六个字段，magic 与 entry 接受十进制或 0x 前缀十六进制",
        "第二行读取节数 n，随后 n 行是 name start size perm kind，perm 形如 r-x，kind 为 PROGBITS 或 NOBITS",
        "第三行读取符号数 m，随后 m 行是 name section offset；再读取查询数 q 与 q 个地址",
        "valid 依次检查 magic、class、endian、type，输出首个失败原因；全部通过时 reason 为 ok，非法 class 时 bits 输出 0",
        "file-bytes 累加非 NOBITS 节的 size，bss-bytes 累加 NOBITS 节的 size，exec-bytes 累加 perm 含 x 的节，wx 表示是否存在同时含 w 与 x 的节",
        "符号在节存在且 offset 小于 size 时输出 name: section+0xoffset，否则输出 name: ?",
        "地址按输入顺序命中第一个满足 start <= address < start+size 的节，输出 addr 0xaddress: section+0xoffset，否则输出 addr 0xaddress: ?",
      ],
      starter: `#include <cstdint>
#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

constexpr std::uint64_t kElfMagic = 0x7f454c46ULL;

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

struct Section {
    std::string name;
    std::uint64_t start = 0;
    std::uint64_t size = 0;
    std::string perm;
    std::string kind;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    std::string magicText;
    std::string classText;
    std::string endian;
    std::string machine;
    std::string type;
    std::string entryText;
    if (!(std::cin >> magicText >> classText >> endian >> machine >> type >> entryText)) return 0;

    const std::uint64_t magic = parse(magicText);
    const std::uint64_t entry = parse(entryText);
    (void)machine;

    bool valid = true;
    std::string reason = "ok";
    if (magic != kElfMagic) {
        valid = false;
        reason = "magic";
    } else if (classText != "32" && classText != "64") {
        valid = false;
        reason = "class";
    } else if (endian != "LSB" && endian != "MSB") {
        valid = false;
        reason = "endian";
    } else if (type != "EXEC" && type != "DYN" && type != "REL") {
        valid = false;
        reason = "type";
    }
    const int bits = (classText == "32") ? 32 : (classText == "64" ? 64 : 0);

    int n = 0;
    std::cin >> n;
    std::vector<Section> sections(static_cast<std::size_t>(n));
    std::unordered_map<std::string, std::size_t> index;
    std::uint64_t fileBytes = 0;
    std::uint64_t bssBytes = 0;
    std::uint64_t execBytes = 0;
    bool wx = false;

    for (int i = 0; i < n; ++i) {
        Section& sec = sections[static_cast<std::size_t>(i)];
        std::string startText;
        std::string sizeText;
        std::cin >> sec.name >> startText >> sizeText >> sec.perm >> sec.kind;
        sec.start = parse(startText);
        sec.size = parse(sizeText);
        index[sec.name] = static_cast<std::size_t>(i);
        if (sec.kind == "NOBITS") {
            bssBytes += sec.size;
        } else {
            fileBytes += sec.size;
        }
        if (sec.perm.find('x') != std::string::npos) execBytes += sec.size;
        if (sec.perm.find('w') != std::string::npos && sec.perm.find('x') != std::string::npos) wx = true;
    }

    // 头部结论与三个字节统计已就绪，接着完成符号表和地址查询。
    (void)valid;
    (void)reason;
    (void)bits;
    (void)entry;
    (void)fileBytes;
    (void)bssBytes;
    (void)index;
    (void)execBytes;
    (void)wx;
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

namespace {

constexpr std::uint64_t kElfMagic = 0x7f454c46ULL;

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << value << std::dec;
}

struct Section {
    std::string name;
    std::uint64_t start = 0;
    std::uint64_t size = 0;
    std::string perm;
    std::string kind;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    std::string magicText;
    std::string classText;
    std::string endian;
    std::string machine;
    std::string type;
    std::string entryText;
    if (!(std::cin >> magicText >> classText >> endian >> machine >> type >> entryText)) return 0;

    const std::uint64_t magic = parse(magicText);
    const std::uint64_t entry = parse(entryText);

    bool valid = true;
    std::string reason = "ok";
    if (magic != kElfMagic) {
        valid = false;
        reason = "magic";
    } else if (classText != "32" && classText != "64") {
        valid = false;
        reason = "class";
    } else if (endian != "LSB" && endian != "MSB") {
        valid = false;
        reason = "endian";
    } else if (type != "EXEC" && type != "DYN" && type != "REL") {
        valid = false;
        reason = "type";
    }
    const int bits = (classText == "32") ? 32 : (classText == "64" ? 64 : 0);

    int n = 0;
    std::cin >> n;
    std::vector<Section> sections(static_cast<std::size_t>(n));
    std::unordered_map<std::string, std::size_t> index;
    std::uint64_t fileBytes = 0;
    std::uint64_t bssBytes = 0;
    std::uint64_t execBytes = 0;
    bool wx = false;

    for (int i = 0; i < n; ++i) {
        Section& sec = sections[static_cast<std::size_t>(i)];
        std::string startText;
        std::string sizeText;
        std::cin >> sec.name >> startText >> sizeText >> sec.perm >> sec.kind;
        sec.start = parse(startText);
        sec.size = parse(sizeText);
        index[sec.name] = static_cast<std::size_t>(i);
        if (sec.kind == "NOBITS") {
            bssBytes += sec.size;
        } else {
            fileBytes += sec.size;
        }
        if (sec.perm.find('x') != std::string::npos) execBytes += sec.size;
        if (sec.perm.find('w') != std::string::npos && sec.perm.find('x') != std::string::npos) wx = true;
    }

    std::cout << "valid: " << (valid ? "yes" : "no") << '\\n';
    std::cout << "reason: " << reason << '\\n';
    std::cout << "bits: " << bits << '\\n';
    std::cout << "entry: ";
    printHex(entry);
    std::cout << '\\n';
    std::cout << "file-bytes: ";
    printHex(fileBytes);
    std::cout << '\\n';
    std::cout << "bss-bytes: ";
    printHex(bssBytes);
    std::cout << '\\n';
    std::cout << "exec-bytes: ";
    printHex(execBytes);
    std::cout << '\\n';
    std::cout << "wx: " << (wx ? "yes" : "no") << '\\n';

    int m = 0;
    std::cin >> m;
    for (int i = 0; i < m; ++i) {
        std::string name;
        std::string section;
        std::string offsetText;
        std::cin >> name >> section >> offsetText;
        const std::uint64_t offset = parse(offsetText);
        const auto it = index.find(section);
        std::cout << name << ": ";
        if (it == index.end() || offset >= sections[it->second].size) {
            std::cout << "?\\n";
        } else {
            std::cout << section << '+';
            printHex(offset);
            std::cout << '\\n';
        }
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string addressText;
        std::cin >> addressText;
        const std::uint64_t address = parse(addressText);
        std::cout << "addr ";
        printHex(address);
        std::cout << ": ";
        const Section* hit = nullptr;
        for (const Section& sec : sections) {
            if (address >= sec.start && address < sec.start + sec.size) {
                hit = &sec;
                break;
            }
        }
        if (hit == nullptr) {
            std::cout << "?\\n";
        } else {
            std::cout << hit->name << '+';
            printHex(address - hit->start);
            std::cout << '\\n';
        }
    }
    return 0;
}`,
      hint: "统一用 stoull(text, nullptr, 0) 解析带或不带 0x 的整数。先算 valid，再统计三个字节数；符号与地址查询都要用严格小于判断右边界。十六进制输出交给 std::hex，默认就是小写。",
      success: "你能把一份 ELF 拆成可复核的头部结论、节区间与符号落点。下一关沿着栈帧指针，把运行时调用链还原出来。",
      tests: [
        {
          name: "常规 64 位可执行文件",
          stdin: "0x7f454c46 64 LSB x86_64 DYN 0x1040\n5\n.text 0x1000 0x220 r-x PROGBITS\n.rodata 0x1220 0x60 r-- PROGBITS\n.data 0x1280 0x40 rw- PROGBITS\n.bss 0x12c0 0x80 rw- NOBITS\n.eh_frame 0x1340 0x30 r-- PROGBITS\n4\nmain .text 0x10\nhelper .text 0x80\ntable .data 0x0\nghost .plt 0x0\n4\n0x1010\n0x1288\n0x12c0\n0x1400\n",
          expected: "valid: yes\nreason: ok\nbits: 64\nentry: 0x1040\nfile-bytes: 0x2f0\nbss-bytes: 0x80\nexec-bytes: 0x220\nwx: no\nmain: .text+0x10\nhelper: .text+0x80\ntable: .data+0x0\nghost: ?\naddr 0x1010: .text+0x10\naddr 0x1288: .data+0x8\naddr 0x12c0: .bss+0x0\naddr 0x1400: ?\n",
        },
        {
          name: "边界与半开区间",
          stdin: "0x7f454c46 32 MSB arm REL 0x100\n2\n.text 0x100 0x10 r-x PROGBITS\n.data 0x110 0x8 rw- PROGBITS\n3\na .text 0x0\nb .text 0x10\nc .data 0x8\n4\n0x100\n0x10f\n0x110\n0x118\n",
          expected: "valid: yes\nreason: ok\nbits: 32\nentry: 0x100\nfile-bytes: 0x18\nbss-bytes: 0x0\nexec-bytes: 0x10\nwx: no\na: .text+0x0\nb: ?\nc: ?\naddr 0x100: .text+0x0\naddr 0x10f: .text+0xf\naddr 0x110: .data+0x0\naddr 0x118: ?\n",
        },
        {
          name: "魔数错误与可写可执行节",
          stdin: "0x12345678 64 LSB x86_64 EXEC 0x400000\n3\n.text 0x400000 0x100 rwx PROGBITS\n.data 0x400100 0x20 rw- PROGBITS\n.bss 0x400120 0x40 rw- NOBITS\n2\nstart .text 0x0\ngone .missing 0x0\n3\n0x400000\n0x400120\n0x400200\n",
          expected: "valid: no\nreason: magic\nbits: 64\nentry: 0x400000\nfile-bytes: 0x120\nbss-bytes: 0x40\nexec-bytes: 0x100\nwx: yes\nstart: .text+0x0\ngone: ?\naddr 0x400000: .text+0x0\naddr 0x400120: .bss+0x0\naddr 0x400200: ?\n",
        },
        {
          name: "综合：多节布局与符号边界",
          stdin: "0x7f454c46 32 LSB arm DYN 0x8100\n6\n.plt 0x8000 0x40 r-x PROGBITS\n.text 0x8040 0x2c0 r-x PROGBITS\n.rodata 0x8300 0x90 r-- PROGBITS\n.data 0x8390 0x70 rw- PROGBITS\n.bss 0x8400 0x100 rw- NOBITS\n.tdata 0x8500 0x20 rw- PROGBITS\n6\njit .plt 0x20\nentry .text 0x0\nhot .text 0x2bf\nboundary .text 0x2c0\ncounter .bss 0xff\ntls .tdata 0x20\n6\n0x8020\n0x82ff\n0x8300\n0x83ff\n0x8400\n0x8600\n",
          expected: "valid: yes\nreason: ok\nbits: 32\nentry: 0x8100\nfile-bytes: 0x420\nbss-bytes: 0x100\nexec-bytes: 0x300\nwx: no\njit: .plt+0x20\nentry: .text+0x0\nhot: .text+0x2bf\nboundary: ?\ncounter: .bss+0xff\ntls: ?\naddr 0x8020: .plt+0x20\naddr 0x82ff: .text+0x2bf\naddr 0x8300: .rodata+0x0\naddr 0x83ff: .data+0x6f\naddr 0x8400: .bss+0x0\naddr 0x8600: ?\n",
        },
        {
          name: "综合：非法位宽与未知节",
          stdin: "0x7f454c46 48 LSB riscv64 EXEC 0x0\n4\n.init 0x200 0x30 r-x PROGBITS\n.text 0x230 0x1d0 r-x PROGBITS\n.data 0x400 0x40 rw- PROGBITS\n.bss 0x440 0x200 rw- NOBITS\n4\n_start .init 0x0\n_fini .text 0x1cf\nvec .data 0x3f\nlost .debug 0x0\n4\n0x0\n0x200\n0x42f\n0x440\n",
          expected: "valid: no\nreason: class\nbits: 0\nentry: 0x0\nfile-bytes: 0x240\nbss-bytes: 0x200\nexec-bytes: 0x200\nwx: no\n_start: .init+0x0\n_fini: .text+0x1cf\nvec: .data+0x3f\nlost: ?\naddr 0x0: ?\naddr 0x200: .init+0x0\naddr 0x42f: .data+0x2f\naddr 0x440: .bss+0x0\n",
        },
      ],
    },
  },
  {
    id: "capstone-stack-unwind",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：栈帧回溯与停止条件",
    subtitle: "沿 rbp 链读出调用栈，并在越界、空指针与成环时安全停下。",
    difficulty: 3,
    minutes: 40,
    tags: [
      "stack",
      "backtrace",
      "frame-pointer",
      "CFA",
      "debug",
    ],
    objectives: [
      "解释 rbp 指向的保存帧指针与返回地址在栈帧中的位置",
      "按 CFA 规则逐帧恢复 pc 与 rbp，并输出可读回溯",
      "用空帧指针、缺失内存、零返回地址、回退与深度上限五类条件终止展开",
    ],
    concepts: [
      {
        type: "h",
        text: "一帧就是一条链",
      },
      {
        type: "p",
        text: "在保留帧指针的调用约定里，rbp 指向当前帧的栈底，栈向低地址增长。rbp 指向的位置保存调用者的 rbp，rbp 加 8 保存返回地址，局部变量位于 rbp 之下。函数序言把旧 rbp 压栈、把 rsp 赋给 rbp，函数尾声再反向恢复。正因为这套约定固定，调试器只靠两个内存读取就能走上一层。",
      },
      {
        type: "p",
        text: "展开一帧需要三个量：当前 pc、当前 rbp、以及下一帧的 rbp 与返回地址。当前 pc 用来打印帧号和符号；rbp 用来定位保存值；返回地址决定调用者从哪里继续执行。frame 0 是正在执行的函数，frame 1 是它的调用者，依次向上。真实回溯还要恢复 rsp，但在纯帧指针链里，CFA 等于 rbp 加 16，已经足够描述调用者的栈顶。",
      },
      {
        type: "code",
        title: "两行内存读取完成一次展开",
        code: `saved_rbp = *(uint64_t*)rbp;
return_address = *(uint64_t*)(rbp + 8);

next_pc = return_address;
next_rbp = saved_rbp;
cfa = rbp + 16;`,
      },
      {
        type: "table",
        headers: [
          "停止原因",
          "触发条件",
          "说明",
        ],
        rows: [
          [
            "null-fp",
            "当前 rbp 为 0",
            "已经到达线程栈顶，没有更早的帧",
          ],
          [
            "missing-word",
            "rbp 或 rbp+8 不在内存快照里",
            "快照被截断，继续读会得到垃圾",
          ],
          [
            "zero-ra",
            "返回地址为 0",
            "调用链到此结束，常见于线程入口",
          ],
          [
            "bad-fp",
            "保存的 rbp 小于等于当前 rbp",
            "栈向低地址增长，回退值必然非法",
          ],
          [
            "depth",
            "已输出 8 帧仍可继续",
            "防止异常数据造成无限展开",
          ],
        ],
      },
      {
        type: "p",
        text: "停止条件必须按固定顺序检查，否则同一份数据会得到不同结论。例如返回地址为 0 且保存的 rbp 也非法时，应该先报告 zero-ra，因为这是正常的链尾；只有返回地址非零而 rbp 回退时才报告 bad-fp。测试会刻意构造这类重叠条件，确保实现的优先级与文档一致。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "省略帧指针会让这条路断掉",
        text: "开启帧指针省略后，rbp 被当成普通通用寄存器使用，不再指向保存的旧 rbp。此时继续按 rbp 链展开，会把局部变量或临时值当成返回地址，得到一串看似合理却完全错误的帧。现代发行版常用 DWARF 调用帧信息代替帧指针，代价是需要额外的元数据。",
      },
      {
        type: "p",
        text: "符号化返回地址时要注意它指向的是 call 指令的下一条指令。若函数最后一条指令是调用，返回地址可能已经落在下一个函数的第一条指令上，直接查表会显示成调用者的下一行甚至下一个符号。工程上通常用返回地址减一再去查符号，这样能稳定落回 call 指令所在的函数。",
      },
      {
        type: "list",
        items: [
          "先确认 rbp 位于当前线程的栈映射内，避免把堆地址当成帧",
          "每一步都检查 rbp 是否按 8 字节或 16 字节对齐",
          "要求保存的 rbp 严格大于当前 rbp，拒绝回退与自环",
          "记录已访问的 rbp 集合，作为深度上限之外的第二道保险",
          "限制最大帧数，输出被截断时要显式说明，而不是静默停止",
        ],
      },
      {
        type: "p",
        text: "深度上限不是形式主义。损坏的栈可能让 rbp 每次增加一个很小的值，既不复用也不越界，但足以让展开循环几百万次。固定上限把最坏情况钳住，保证崩溃处理器在毫秒级返回。上限之内的帧仍然完整输出，调用方可以据此判断信息是否足够。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "栈内容可能被攻击者控制",
        text: "缓冲区溢出可以覆写保存的 rbp 和返回地址。若崩溃处理器无条件信任这些值，就会跟随攻击者构造的指针读取任意地址，甚至把敏感内存打印进日志。展开器应把栈快照当成不可信输入：越界不读、回退即停、输出前做符号区间校验。",
      },
      {
        type: "p",
        text: "DWARF 的 CFI 用一组规则描述每个 pc 区间内如何计算 CFA 与寄存器恢复位置，不依赖 rbp。它支持热点分离、信号帧和手写汇编，代价是解析器复杂、运行时需要查表。Android 与 Linux 上的现代回溯通常优先使用 CFI，帧指针链则作为快速路径或降级方案。两种方式都需要同一套停止条件来兜底。",
      },
      {
        type: "p",
        text: "生产环境的崩溃采集还要考虑异步信号安全。信号处理器里不能调用 malloc、printf 或大多数标准库函数，否则可能死锁。常见做法是在信号处理器里只把栈指针和信号上下文写入预分配缓冲区，把符号化与格式化推迟到独立进程。回溯本身是推断，不是事实；把原始地址与展开结果一起保存，才能事后复核。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "返回地址为什么常常要减一",
      },
      {
        type: "p",
        text: "call 指令先把下一条指令的地址压栈，再跳到被调函数。因此栈里的返回地址精确指向 call 之后的那条指令。如果被调函数紧接着调用另一个函数，返回地址可能正好落在新函数的第一条指令上，符号表会把它归到新函数。用返回地址减一查表，可以回到 call 指令内部，得到真正发起调用的函数。减一只影响符号查询，不改变实际执行流。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先保存原始值，再做任何推断",
        text: "日志里同时写下原始 pc、恢复出的 rbp、CFA 和符号化结果。符号化可能因为缺少调试信息而失败，原始值却永远可用于离线分析。把推断结果覆盖原始值，是崩溃报告最常见的不可逆损失。",
      },
    ],
    quiz: [
      {
        q: "在标准帧指针布局中，rbp 加 8 的位置保存的是？",
        options: [
          "调用者的 rbp",
          "当前函数的返回地址",
          "当前函数的第一个局部变量",
          "栈保护 canary",
        ],
        answer: 1,
        explanation: "rbp 指向保存的调用者 rbp，rbp 加 8 才是 call 指令压入的返回地址。局部变量位于 rbp 之下。",
      },
      {
        q: "展开时发现保存的 rbp 小于当前 rbp，应该？",
        options: [
          "继续展开，栈可能被重排",
          "报告 bad-fp 并停止",
          "把保存值加 16 后继续",
          "改用返回地址作为下一帧 rbp",
        ],
        answer: 1,
        explanation: "栈向低地址增长，调用者的 rbp 必须更大。保存值回退说明帧已损坏或输入伪造，继续读只会产生错误帧。",
      },
    ],
    interview: [
      {
        q: "帧指针链与 DWARF CFI 各适合什么场景？",
        a: "帧指针链实现简单、运行时零元数据，适合快速路径、嵌入式或调试构建；代价是占用一个通用寄存器，并且对省略帧指针的代码失效。CFI 不占寄存器，能描述热点分离、信号帧与手写汇编，适合发行版和性能敏感场景；代价是需要解析 eh_frame 或 debug_frame，运行时查表更复杂。工程上常两者并存，先尝试 CFI，失败再退回帧指针。",
      },
      {
        q: "如果让你在信号处理器里采集回溯，你会怎么设计？",
        a: "信号处理器只做异步信号安全的工作：从 ucontext 取出 pc、sp、bp，写入预分配的环形缓冲区，最多记录固定数量的原始字，然后返回。符号化、去重和格式化放到独立进程或崩溃后的下次启动。缓冲区用原子下标发布，避免锁。还要设置最大展开深度和地址范围校验，防止损坏的栈把处理器拖死。",
      },
    ],
    exercise: {
      title: "手工栈回溯",
      brief: "读取初始寄存器与栈内存快照，沿 rbp 链展开调用栈，输出每一帧与最终停止原因。",
      requirements: [
        "第一行读取 rip rsp rbp，三者均为十六进制；第二行读取内存单元数 n，随后 n 行是 addr value",
        "frame 0 始终输出，格式为 frame i: pc=0x... rbp=0x... cfa=0x...，rbp 为 0 时 cfa 输出 -",
        "每帧读取 [rbp] 作为调用者 rbp、[rbp+8] 作为返回地址；CFA 等于 rbp+16",
        "停止条件按 depth、null-fp、missing-word、zero-ra、bad-fp 的顺序检查，最多输出 8 帧",
        "保存的 rbp 必须严格大于当前 rbp，否则报告 bad-fp；返回地址为 0 报告 zero-ra",
        "最后输出 stop: 原因与 frames: 帧数两行，所有地址使用小写十六进制",
      ],
      starter: `#include <cstdint>
#include <iostream>
#include <map>
#include <string>

namespace {

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

void printFrame(int index, std::uint64_t pc, std::uint64_t fp) {
    std::cout << "frame " << index << ": pc=0x" << std::hex << pc << " rbp=0x" << fp;
    if (fp == 0) {
        std::cout << " cfa=-";
    } else {
        std::cout << " cfa=0x" << (fp + 16);
    }
    std::cout << std::dec << '\\n';
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    std::string ripText;
    std::string rspText;
    std::string rbpText;
    if (!(std::cin >> ripText >> rspText >> rbpText)) return 0;
    const std::uint64_t pc = parse(ripText);
    const std::uint64_t fp = parse(rbpText);

    int n = 0;
    std::cin >> n;
    std::map<std::uint64_t, std::uint64_t> memory;
    for (int i = 0; i < n; ++i) {
        std::string addressText;
        std::string valueText;
        std::cin >> addressText >> valueText;
        memory[parse(addressText)] = parse(valueText);
    }
    (void)rspText;

    printFrame(0, pc, fp);
    // 从当前 rbp 读取保存帧指针与返回地址，按停止条件逐帧展开。
    return 0;
}`,
      solution: `#include <cstdint>
#include <iostream>
#include <map>
#include <string>

namespace {

constexpr int kMaxFrames = 8;

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << value << std::dec;
}

void printFrame(int index, std::uint64_t pc, std::uint64_t fp) {
    std::cout << "frame " << index << ": pc=";
    printHex(pc);
    std::cout << " rbp=";
    printHex(fp);
    std::cout << " cfa=";
    if (fp == 0) {
        std::cout << '-';
    } else {
        printHex(fp + 16);
    }
    std::cout << '\\n';
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    std::string ripText;
    std::string rspText;
    std::string rbpText;
    if (!(std::cin >> ripText >> rspText >> rbpText)) return 0;
    std::uint64_t pc = parse(ripText);
    std::uint64_t fp = parse(rbpText);

    int n = 0;
    std::cin >> n;
    std::map<std::uint64_t, std::uint64_t> memory;
    for (int i = 0; i < n; ++i) {
        std::string addressText;
        std::string valueText;
        std::cin >> addressText >> valueText;
        memory[parse(addressText)] = parse(valueText);
    }

    int frames = 0;
    printFrame(0, pc, fp);
    frames = 1;

    std::string stop;
    while (true) {
        if (frames >= kMaxFrames) {
            stop = "depth";
            break;
        }
        if (fp == 0) {
            stop = "null-fp";
            break;
        }
        const auto saved = memory.find(fp);
        const auto ret = memory.find(fp + 8);
        if (saved == memory.end() || ret == memory.end()) {
            stop = "missing-word";
            break;
        }
        if (ret->second == 0) {
            stop = "zero-ra";
            break;
        }
        if (saved->second <= fp) {
            stop = "bad-fp";
            break;
        }
        pc = ret->second;
        fp = saved->second;
        printFrame(frames, pc, fp);
        ++frames;
    }

    std::cout << "stop: " << stop << '\\n';
    std::cout << "frames: " << frames << '\\n';
    return 0;
}`,
      hint: "用 map 保存地址到值的快照，查找时先确认 fp 与 fp+8 都存在。frame 0 先打印，再从当前 rbp 开始循环；每轮先查深度，再查空指针，最后才读取内存。bad-fp 的判断是 saved <= fp，而不是小于。",
      success: "你能从一屏原始栈字里恢复调用路径，并在数据损坏时给出确定的停止原因。下一关把同样的地址判断放进 core dump 的映射表里。",
      tests: [
        {
          name: "三级调用链",
          stdin: "0x401200 0x7ffd1000 0x7ffd1000\n6\n0x7ffd1000 0x7ffd1020\n0x7ffd1008 0x401300\n0x7ffd1020 0x7ffd1040\n0x7ffd1028 0x401400\n0x7ffd1040 0x0\n0x7ffd1048 0x0\n",
          expected: "frame 0: pc=0x401200 rbp=0x7ffd1000 cfa=0x7ffd1010\nframe 1: pc=0x401300 rbp=0x7ffd1020 cfa=0x7ffd1030\nframe 2: pc=0x401400 rbp=0x7ffd1040 cfa=0x7ffd1050\nstop: zero-ra\nframes: 3\n",
        },
        {
          name: "空帧指针",
          stdin: "0x401000 0x7ffd0000 0x0\n1\n0x7ffd0000 0x0\n",
          expected: "frame 0: pc=0x401000 rbp=0x0 cfa=-\nstop: null-fp\nframes: 1\n",
        },
        {
          name: "缺失返回地址",
          stdin: "0x401000 0x7ffd0000 0x7ffd0000\n1\n0x7ffd0000 0x7ffd0100\n",
          expected: "frame 0: pc=0x401000 rbp=0x7ffd0000 cfa=0x7ffd0010\nstop: missing-word\nframes: 1\n",
        },
        {
          name: "综合：回退帧指针成环",
          stdin: "0x401000 0x7ffd2000 0x7ffd2000\n8\n0x7ffd2000 0x7ffd2020\n0x7ffd2008 0x401100\n0x7ffd2020 0x7ffd2040\n0x7ffd2028 0x401200\n0x7ffd2040 0x7ffd2060\n0x7ffd2048 0x401300\n0x7ffd2060 0x7ffd2020\n0x7ffd2068 0x401400\n",
          expected: "frame 0: pc=0x401000 rbp=0x7ffd2000 cfa=0x7ffd2010\nframe 1: pc=0x401100 rbp=0x7ffd2020 cfa=0x7ffd2030\nframe 2: pc=0x401200 rbp=0x7ffd2040 cfa=0x7ffd2050\nframe 3: pc=0x401300 rbp=0x7ffd2060 cfa=0x7ffd2070\nstop: bad-fp\nframes: 4\n",
        },
        {
          name: "综合：深度上限与长链",
          stdin: "0x401000 0x7ffd3000 0x7ffd3000\n16\n0x7ffd3000 0x7ffd3010\n0x7ffd3008 0x401100\n0x7ffd3010 0x7ffd3020\n0x7ffd3018 0x401200\n0x7ffd3020 0x7ffd3030\n0x7ffd3028 0x401300\n0x7ffd3030 0x7ffd3040\n0x7ffd3038 0x401400\n0x7ffd3040 0x7ffd3050\n0x7ffd3048 0x401500\n0x7ffd3050 0x7ffd3060\n0x7ffd3058 0x401600\n0x7ffd3060 0x7ffd3070\n0x7ffd3068 0x401700\n0x7ffd3070 0x7ffd3080\n0x7ffd3078 0x401800\n",
          expected: "frame 0: pc=0x401000 rbp=0x7ffd3000 cfa=0x7ffd3010\nframe 1: pc=0x401100 rbp=0x7ffd3010 cfa=0x7ffd3020\nframe 2: pc=0x401200 rbp=0x7ffd3020 cfa=0x7ffd3030\nframe 3: pc=0x401300 rbp=0x7ffd3030 cfa=0x7ffd3040\nframe 4: pc=0x401400 rbp=0x7ffd3040 cfa=0x7ffd3050\nframe 5: pc=0x401500 rbp=0x7ffd3050 cfa=0x7ffd3060\nframe 6: pc=0x401600 rbp=0x7ffd3060 cfa=0x7ffd3070\nframe 7: pc=0x401700 rbp=0x7ffd3070 cfa=0x7ffd3080\nstop: depth\nframes: 8\n",
        },
      ],
    },
  },
  {
    id: "capstone-coredump",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：Core dump 故障地址判读",
    subtitle: "用映射表、访问类型与 si_code 把一次崩溃归入可行动的类别。",
    difficulty: 3,
    minutes: 44,
    tags: [
      "coredump",
      "SIGSEGV",
      "mapping",
      "guard-page",
      "debug",
    ],
    objectives: [
      "从映射表判断故障地址是否落在已映射区间及其权限",
      "区分空指针、guard page、未映射、权限不足与页内异常五类故障",
      "结合 rip 与 rsp 的落点给出下一步排查建议",
    ],
    concepts: [
      {
        type: "h",
        text: "先分类，再猜原因",
      },
      {
        type: "p",
        text: "崩溃现场最危险的做法是看到 SIGSEGV 就直接断言空指针。信号只说明进程触碰了不允许访问的地址，具体原因可能是解引用空指针、越过数组末尾、写只读页、踩到栈 guard page，或者访问了已被 munmap 的映射。把故障地址放进进程的映射表，先回答它到底属于哪一类，再谈业务代码哪里写错。",
      },
      {
        type: "p",
        text: "core dump 不是一整块内存拷贝，而是若干 PT_LOAD 段加上一组 note。note 里通常有 NT_PRSTATUS 保存寄存器与信号信息，NT_PRPSINFO 保存进程身份，NT_FILE 保存文件映射与偏移。分析时先读 note 得到 fault address、signal 与寄存器，再读 PT_LOAD 建立地址到内容的映射。缺少 NT_FILE 时仍可判断地址是否映射，但很难还原具体文件页。",
      },
      {
        type: "table",
        headers: [
          "字段",
          "来源",
          "用途",
        ],
        rows: [
          [
            "fault address",
            "siginfo.si_addr",
            "判定故障落在哪个映射",
          ],
          [
            "signal",
            "NT_PRSTATUS",
            "SIGSEGV、SIGBUS、SIGILL 等",
          ],
          [
            "si_code",
            "siginfo.si_code",
            "区分 MAPERR 与 ACCERR",
          ],
          [
            "rip",
            "NT_PRSTATUS",
            "定位出错指令",
          ],
          [
            "rsp",
            "NT_PRSTATUS",
            "判断栈指针是否仍然有效",
          ],
        ],
      },
      {
        type: "p",
        text: "访问类型决定权限判断。读操作需要 r，写操作需要 w，取指需要 x。映射表里权限为 r-x 的代码页可读可执行但不可写，向其中写入就会触发 SEGV_ACCERR。反过来，权限为 rw- 的堆页上执行代码会触发取指异常。若不记录访问类型，只看地址是否落在映射内，就会把权限错误误判成正常访问。",
      },
      {
        type: "code",
        title: "分类逻辑的主干",
        code: `mapping = find(fault)
if mapping is None:
    if fault < 0x1000: class = null
    elif gap_to_next_mapping <= 0x1000: class = guard
    else: class = unmapped
elif mapping.perm == '---': class = guard
elif not allowed(mapping.perm, access): class = permission
else: class = inside`,
      },
      {
        type: "p",
        text: "si_code 是第二层证据。SEGV_MAPERR 表示地址没有对应的映射，SEGV_ACCERR 表示映射存在但权限不允许。两者都不是绝对真理：内核在缺页处理失败时可能给出与直觉不同的组合，用户态也可能用软件方式主动抛信号。把 si_code 与映射表交叉验证，才能发现“地址在可写页内却报 ACCERR”这类需要继续追查的异常。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "guard page 通常紧贴映射边界",
        text: "线程栈末尾会留一页不可访问的保护页，用来把栈溢出变成立即崩溃，而不是悄悄改写相邻内存。故障地址落在某个映射起点之下、且距离不超过一页时，优先怀疑 guard page。此时真正的问题往往不是坏指针，而是递归过深、超大栈上数组或栈指针被破坏。",
      },
      {
        type: "p",
        text: "映射表要按区间匹配，起点包含、终点不包含。同一个地址可能被多个映射覆盖的情况在正常进程里不应出现，但损坏的 core 或手工构造的输入可能重叠。实现应固定选择输入顺序中的第一个命中，保证结果可复现，并在报告里保留原始映射，方便人工复核。",
      },
      {
        type: "table",
        headers: [
          "类别",
          "判定条件",
          "建议动作",
        ],
        rows: [
          [
            "null",
            "未映射且地址小于 0x1000",
            "检查空指针与可选链",
          ],
          [
            "guard",
            "命中 --- 映射，或紧贴映射下方一页",
            "检查递归深度与栈上大对象",
          ],
          [
            "unmapped",
            "未命中任何映射且不靠近边界",
            "检查生命周期、越界与悬垂指针",
          ],
          [
            "permission",
            "命中映射但缺少所需权限",
            "检查只读页写入与执行权限",
          ],
          [
            "inside",
            "命中映射且权限允许",
            "检查 si_code、并发写与硬件异常",
          ],
        ],
      },
      {
        type: "p",
        text: "rsp 是否仍落在可写映射里，是判断栈是否可继续使用的快速信号。rsp 落在 --- 页、未映射区或堆上，说明栈已经损坏，继续在崩溃处理器里调用复杂函数非常危险。rip 的落点则告诉你出错指令在哪个模块；若 rip 落在 [vdso] 或 JIT 页，符号化会失败，但映射名仍然有价值。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "core 可能被裁剪",
        text: "coredump_filter、ulimit 与容器配置都会影响哪些页被写入 core。匿名页可能被省略，文件页可能只保留元数据，超大堆还可能被截断。看到地址落在 PT_LOAD 范围内却读不到内容，不一定是映射判断错，可能只是 core 本身不完整。报告应同时记录 core 的完整性假设。",
      },
      {
        type: "p",
        text: "在 gdb 里可以用 info proc mappings 看映射，用 x/i 看 rip 附近指令，用 bt 看调用栈，用 p 打印寄存器。命令行的 readelf -n 能直接列出 note。把本挑战的分类逻辑映射到这些工具，就是一条从原始 core 到可行动结论的路径：先定位地址，再确认权限，最后回到源码。",
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "core 里没有整块内存",
      },
      {
        type: "p",
        text: "ELF core 只为实际需要保存的页建立 PT_LOAD。文件映射的干净页可以从原文件重新读取，通常不写入 core；全零的匿名页也可能被压缩或省略。coredump_filter 的位图控制匿名私有页、文件私有页、共享页与大页是否包含。容器里 ulimit -c 为 0 时根本不会生成 core，所谓“没有崩溃现场”往往只是采集配置问题，而不是程序没有崩。",
      },
      {
        type: "p",
        text: "先看 si_code，再看 fault。fault address 为 0 且 si_code 为 MAPERR，基本可以确认空指针；fault address 非零但紧贴栈映射下界，更像 guard page；fault address 在映射内、si_code 却是 ACCERR，需要检查访问类型与页权限是否在运行中被 mprotect 改过。把三者放在一起看，比任何单一字段都可靠。",
      },
    ],
    quiz: [
      {
        q: "故障地址落在权限为 r-x 的代码页内，访问类型为写，最可能的类别是？",
        options: [
          "null",
          "guard",
          "unmapped",
          "permission",
        ],
        answer: 3,
        explanation: "地址已映射但缺少写权限，属于权限错误。若继续把它当成空指针，会完全走错排查方向。",
      },
      {
        q: "故障地址紧贴线程栈映射下界、距离不超过一页，应优先怀疑？",
        options: [
          "堆上的悬垂指针",
          "栈 guard page 被踩到",
          "只读数据段写入",
          "动态库卸载后的地址",
        ],
        answer: 1,
        explanation: "栈末尾通常有一页不可访问的保护页，用来捕获栈溢出。地址紧贴映射下界是 guard page 的典型特征。",
      },
    ],
    interview: [
      {
        q: "拿到一份 core dump，你会按什么顺序定位崩溃原因？",
        a: "先用 file 与 readelf -n 确认架构、信号、fault address 与寄存器；再用 readelf -l 或 gdb 的 info proc mappings 建立映射表，判断 fault 属于空指针、guard、未映射、权限还是页内异常；然后用 rip 定位出错指令与模块，用 bt 检查调用链是否合理；最后结合源码与寄存器还原变量。整个过程先把地址事实固定下来，再做符号化与业务推断。",
      },
      {
        q: "为什么不能只根据 SIGSEGV 判断是空指针？",
        a: "SIGSEGV 只表示访问违例，触发原因包括空指针、越界、写只读页、执行不可执行页、栈 guard page、访问已卸载映射等。fault address 是否为 0、是否落在映射内、权限是否匹配、si_code 是 MAPERR 还是 ACCERR，这些证据组合起来才能区分。单看信号会把大量非空指针问题误诊。",
      },
    ],
    exercise: {
      title: "故障地址分类器",
      brief: "读取信号、访问类型、si_code、映射表与寄存器，输出故障地址的归属、类别与排查建议。",
      requirements: [
        "第一行读取 signal access code fault，access 为 R、W 或 X，fault 接受十进制或 0x 前缀十六进制",
        "第二行读取映射数 n，随后 n 行是 start end perm name，区间为左闭右开",
        "随后一行读取 rip rsp rbp，均为十六进制",
        "命中映射且 perm 为 --- 时 class 为 guard、advice 为 check-guard；权限不满足访问类型时为 permission 与 check-perm；权限满足时为 inside 与 check-corruption",
        "未命中映射时，fault 小于 0x1000 为 null 与 check-null；距离某个映射起点不超过一页为 guard 与 check-stack-overflow；否则为 unmapped 与 check-bounds",
        "输出 signal、access、code、fault、mapping、offset、class、advice、ip-in、stack 十行；offset 未命中时为 -，ip-in 未命中时为 none",
        "stack 在 rsp 落在含 w 权限的映射内时输出 yes，否则输出 no",
      ],
      starter: `#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

struct Mapping {
    std::uint64_t start = 0;
    std::uint64_t end = 0;
    std::string perm;
    std::string name;
};

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

std::string hexString(std::uint64_t value) {
    std::ostringstream out;
    out << "0x" << std::hex << value;
    return out.str();
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    std::string signal;
    std::string access;
    std::string code;
    std::string faultText;
    if (!(std::cin >> signal >> access >> code >> faultText)) return 0;
    const std::uint64_t fault = parse(faultText);

    int n = 0;
    std::cin >> n;
    std::vector<Mapping> mappings(static_cast<std::size_t>(n));
    for (Mapping& mapping : mappings) {
        std::string startText;
        std::string endText;
        std::cin >> startText >> endText >> mapping.perm >> mapping.name;
        mapping.start = parse(startText);
        mapping.end = parse(endText);
    }

    std::string ripText;
    std::string rspText;
    std::string rbpText;
    std::cin >> ripText >> rspText >> rbpText;
    (void)rbpText;

    std::cout << "signal: " << signal << '\\n';
    std::cout << "access: " << access << '\\n';
    std::cout << "code: " << code << '\\n';
    std::cout << "fault: " << hexString(fault) << '\\n';
    // 接着按映射表、访问类型与寄存器完成分类与建议输出。
    return 0;
}`,
      solution: `#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

struct Mapping {
    std::uint64_t start = 0;
    std::uint64_t end = 0;
    std::string perm;
    std::string name;
};

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

std::string hexString(std::uint64_t value) {
    std::ostringstream out;
    out << "0x" << std::hex << value;
    return out.str();
}

const Mapping* findMapping(const std::vector<Mapping>& mappings, std::uint64_t address) {
    for (const Mapping& mapping : mappings) {
        if (address >= mapping.start && address < mapping.end) return &mapping;
    }
    return nullptr;
}

bool allows(const std::string& perm, char access) {
    if (access == 'R') return perm.find('r') != std::string::npos;
    if (access == 'W') return perm.find('w') != std::string::npos;
    if (access == 'X') return perm.find('x') != std::string::npos;
    return false;
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    std::string signal;
    std::string access;
    std::string code;
    std::string faultText;
    if (!(std::cin >> signal >> access >> code >> faultText)) return 0;
    const std::uint64_t fault = parse(faultText);

    int n = 0;
    std::cin >> n;
    std::vector<Mapping> mappings(static_cast<std::size_t>(n));
    for (Mapping& mapping : mappings) {
        std::string startText;
        std::string endText;
        std::cin >> startText >> endText >> mapping.perm >> mapping.name;
        mapping.start = parse(startText);
        mapping.end = parse(endText);
    }

    std::string ripText;
    std::string rspText;
    std::string rbpText;
    std::cin >> ripText >> rspText >> rbpText;
    const std::uint64_t ip = parse(ripText);
    const std::uint64_t sp = parse(rspText);

    const Mapping* faultMapping = findMapping(mappings, fault);
    std::string mappingName = "none";
    std::string offset = "-";
    std::string klass;
    std::string advice;

    if (faultMapping != nullptr) {
        mappingName = faultMapping->name;
        offset = hexString(fault - faultMapping->start);
        if (faultMapping->perm == "---") {
            klass = "guard";
            advice = "check-guard";
        } else if (!allows(faultMapping->perm, access.empty() ? 'R' : access[0])) {
            klass = "permission";
            advice = "check-perm";
        } else {
            klass = "inside";
            advice = "check-corruption";
        }
    } else if (fault < 0x1000) {
        klass = "null";
        advice = "check-null";
    } else {
        bool nearMapping = false;
        for (const Mapping& mapping : mappings) {
            if (mapping.start >= fault && mapping.start - fault <= 0x1000) {
                nearMapping = true;
                break;
            }
        }
        if (nearMapping) {
            klass = "guard";
            advice = "check-stack-overflow";
        } else {
            klass = "unmapped";
            advice = "check-bounds";
        }
    }

    const Mapping* ipMapping = findMapping(mappings, ip);
    const Mapping* spMapping = findMapping(mappings, sp);

    std::cout << "signal: " << signal << '\\n';
    std::cout << "access: " << access << '\\n';
    std::cout << "code: " << code << '\\n';
    std::cout << "fault: " << hexString(fault) << '\\n';
    std::cout << "mapping: " << mappingName << '\\n';
    std::cout << "offset: " << offset << '\\n';
    std::cout << "class: " << klass << '\\n';
    std::cout << "advice: " << advice << '\\n';
    std::cout << "ip-in: ";
    if (ipMapping == nullptr) {
        std::cout << "none\\n";
    } else {
        std::cout << ipMapping->name << '+' << hexString(ip - ipMapping->start) << '\\n';
    }
    std::cout << "stack: " << ((spMapping != nullptr && allows(spMapping->perm, 'W')) ? "yes" : "no") << '\\n';
    return 0;
}`,
      hint: "先写一个 findMapping 做左闭右开匹配。分类时先处理命中映射的三种情况，再处理未命中时的 null、guard 与 unmapped。stack 判断复用同一个 findMapping，但检查的是 w 权限。",
      success: "你能把一次崩溃从信号名推进到具体映射与建议动作。下一关进入 JNI 边界，看线程附着与局部引用如何决定调用能否继续。",
      tests: [
        {
          name: "空指针写",
          stdin: "SIGSEGV W SEGV_MAPERR 0x0\n4\n0x400000 0x401000 r-x [text]\n0x10000000 0x10010000 rw- [heap]\n0x7ffd0000 0x7ffe0000 rw- [stack]\n0x7ffcf000 0x7ffd0000 --- [guard]\n0x400234 0x7ffd1000 0x7ffd1000\n",
          expected: "signal: SIGSEGV\naccess: W\ncode: SEGV_MAPERR\nfault: 0x0\nmapping: none\noffset: -\nclass: null\nadvice: check-null\nip-in: [text]+0x234\nstack: yes\n",
        },
        {
          name: "只读页写入",
          stdin: "SIGSEGV W SEGV_ACCERR 0x400100\n2\n0x400000 0x401000 r-x [text]\n0x7ffd0000 0x7ffe0000 rw- [stack]\n0x400080 0x500000 0x500000\n",
          expected: "signal: SIGSEGV\naccess: W\ncode: SEGV_ACCERR\nfault: 0x400100\nmapping: [text]\noffset: 0x100\nclass: permission\nadvice: check-perm\nip-in: [text]+0x80\nstack: no\n",
        },
        {
          name: "未映射地址",
          stdin: "SIGSEGV R SEGV_MAPERR 0x12000000\n2\n0x400000 0x401000 r-x [text]\n0x7ffd0000 0x7ffe0000 rw- [stack]\n0x400080 0x7ffd1000 0x7ffd1000\n",
          expected: "signal: SIGSEGV\naccess: R\ncode: SEGV_MAPERR\nfault: 0x12000000\nmapping: none\noffset: -\nclass: unmapped\nadvice: check-bounds\nip-in: [text]+0x80\nstack: yes\n",
        },
        {
          name: "综合：可访问页上的异常",
          stdin: "SIGSEGV R SEGV_ACCERR 0x10000040\n4\n0x400000 0x401000 r-x [text]\n0x10000000 0x10010000 rw- [heap]\n0x7ffd0000 0x7ffe0000 rw- [stack]\n0x7ffcf000 0x7ffd0000 --- [guard]\n0x400120 0x7ffd1000 0x7ffd1000\n",
          expected: "signal: SIGSEGV\naccess: R\ncode: SEGV_ACCERR\nfault: 0x10000040\nmapping: [heap]\noffset: 0x40\nclass: inside\nadvice: check-corruption\nip-in: [text]+0x120\nstack: yes\n",
        },
        {
          name: "综合：显式 guard 页",
          stdin: "SIGBUS X SEGV_MAPERR 0x7ffcf800\n3\n0x400000 0x401000 r-x [text]\n0x7ffd0000 0x7ffe0000 rw- [stack]\n0x7ffcf000 0x7ffd0000 --- [guard]\n0x400fff 0x500000 0x500000\n",
          expected: "signal: SIGBUS\naccess: X\ncode: SEGV_MAPERR\nfault: 0x7ffcf800\nmapping: [guard]\noffset: 0x800\nclass: guard\nadvice: check-guard\nip-in: [text]+0xfff\nstack: no\n",
        },
      ],
    },
  },
  {
    id: "capstone-jni-thread",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：JNI 线程、局部引用与异常挂起",
    subtitle: "用一个状态机模拟 Attach、局部帧预算与 pending exception 的相互作用。",
    difficulty: 3,
    minutes: 46,
    tags: [
      "JNI",
      "thread",
      "local-ref",
      "exception",
      "Android",
    ],
    objectives: [
      "区分 JavaVM 的进程级生命周期与 JNIEnv 的线程级生命周期",
      "用局部引用帧的容量解释溢出，并在 POP 与 DETACH 时正确回收",
      "把 pending exception 作为阻断后续 JNI 调用的显式状态",
    ],
    concepts: [
      {
        type: "h",
        text: "线程边界不是函数调用",
      },
      {
        type: "p",
        text: "JNI 把 Java 虚拟机与 native 代码放在同一个进程里，但线程模型仍然是分开的。JavaVM 是进程级句柄，可以在任意线程保存和传递；JNIEnv 是线程级句柄，内部包含指向线程局部状态的指针，不能跨线程复用。把启动线程里拿到的 JNIEnv 缓存到全局变量，再让工作线程使用，是 Android native 崩溃里非常经典的一类错误。",
      },
      {
        type: "p",
        text: "native 线程如果从未附着到 VM，就无法调用 JNI 函数，也无法安全地持有 Java 对象引用。正确流程是通过 JavaVM 调用 AttachCurrentThread 取得当前线程的 JNIEnv，完成工作后调用 DetachCurrentThread。附着会把线程登记到 VM，分离会释放该线程的局部引用与监视器状态。附着与分离必须成对，否则线程退出时 VM 仍认为它存活。",
      },
      {
        type: "code",
        title: "把附着封装成 RAII",
        code: `class ScopedEnv {
public:
    explicit ScopedEnv(JavaVM* vm) : vm_(vm) {
        vm_->AttachCurrentThread(&env_, nullptr);
    }
    ~ScopedEnv() {
        vm_->DetachCurrentThread();
    }
    JNIEnv* get() const { return env_; }
private:
    JavaVM* vm_;
    JNIEnv* env_ = nullptr;
};`,
      },
      {
        type: "table",
        headers: [
          "引用类型",
          "生命周期",
          "跨线程",
          "释放方式",
        ],
        rows: [
          [
            "局部引用",
            "当前 native 调用或当前局部帧",
            "否",
            "自动释放或 DeleteLocalRef",
          ],
          [
            "全局引用",
            "直到显式删除",
            "是",
            "DeleteGlobalRef",
          ],
          [
            "弱全局引用",
            "不阻止 GC，可能被回收",
            "是",
            "DeleteWeakGlobalRef",
          ],
        ],
      },
      {
        type: "p",
        text: "每次从 Java 进入 native，VM 都会建立一个局部引用帧。在这个帧里创建的对象引用默认在函数返回时自动释放。循环里不断 NewObject 或 FindClass 却不删除，局部引用表会持续增长。表满时 VM 不会抛出一个可捕获的 C++ 异常，而是直接终止进程并打印 local reference table overflow。这类崩溃没有栈可退，因为进程已经不在可控状态。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "局部引用表溢出是 abort",
        text: "不要把它当成内存不足来处理。局部引用表有硬上限，常见默认值是 512 或 1024 项。一个每秒执行数万次、每次创建几个引用的回调，几分钟内就能把表撑满。修复方式不是加大上限，而是每轮释放，或用 PushLocalFrame 设定明确的预算。",
      },
      {
        type: "p",
        text: "PushLocalFrame 在栈上压入一个新的局部帧并指定容量，PopLocalFrame 弹出并释放其中所有引用。它适合“这一批最多创建 N 个对象”的场景。容量用满后继续创建仍然会失败，所以预算要与循环上界匹配。嵌套使用时，内层帧只影响内层，外层引用在内层弹出后仍然有效。",
      },
      {
        type: "table",
        headers: [
          "操作",
          "前置条件",
          "结果与计数",
        ],
        rows: [
          [
            "ATTACH",
            "线程未附着",
            "建立容量 16 的基础帧，peak 可能更新",
          ],
          [
            "DETACH",
            "线程已附着",
            "释放全部引用，丢弃 pending 异常并计入 dropped",
          ],
          [
            "PUSH cap",
            "线程已附着",
            "压入指定容量的局部帧",
          ],
          [
            "POP",
            "栈内多于一个帧",
            "释放该帧全部引用；基础帧不可弹出",
          ],
          [
            "NEW",
            "当前帧仍有容量",
            "占用一个引用；否则计入 overflow",
          ],
          [
            "THROW",
            "当前没有挂起异常",
            "置位 pending；重复置位计入 errors",
          ],
          [
            "CALL",
            "线程已附着且无挂起异常",
            "输出 ok；否则计入 blocked",
          ],
        ],
      },
      {
        type: "p",
        text: "Java 方法抛出异常后，native 侧不会收到 C++ 异常，只会看到 JNIEnv 处于异常挂起状态。此时继续调用大多数 JNI 函数是未定义行为，很多实现会直接返回错误或中止。正确做法是调用 ExceptionCheck，必要时 ExceptionDescribe 打印，再 ExceptionClear 清除，最后把错误码返回给 Java 层。挂起状态是显式状态，不是隐式副作用。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "Detach 会丢弃未处理异常",
        text: "线程带着 pending exception 直接 Detach，VM 会清理该线程的状态，异常不会自动传回 Java 调用者。表面上看线程安全退出了，实际调用方永远不知道失败发生过。分离前必须决定异常的去向：清理并记录、转成返回值，或在 Java 层重新抛出。",
      },
      {
        type: "p",
        text: "附着与分离都有成本。每次 Attach 都要在 VM 内部注册线程、分配 TLS 与初始局部帧；频繁短任务反复附着，开销可能超过实际工作。线程池通常让工作线程长期附着，任务结束后只弹出局部帧，不分离；只有线程真正退出时才 Detach。这样既避免重复注册，也保证局部引用有明确的回收点。",
      },
      {
        type: "list",
        items: [
          "启动线程时缓存 JavaVM，不要缓存 JNIEnv",
          "每个 native 入口确认当前线程已附着，并用 RAII 保证分离",
          "循环内逐次 DeleteLocalRef，或整批 PushLocalFrame 与 PopLocalFrame",
          "跨调用存活的对象转成全局引用，并与 DeleteGlobalRef 配对",
          "每次可能抛异常的 JNI 调用后检查 ExceptionCheck",
          "分离前处理 pending exception，禁止静默丢弃",
        ],
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "为什么 JNIEnv 不能跨线程",
      },
      {
        type: "p",
        text: "JNIEnv 本质上是一个指向线程局部 JNI 函数表与状态块的指针。不同线程看到的函数表可能相同，但内部保存的局部引用帧、异常状态和监视器记录都绑定到具体线程。把 A 线程的 JNIEnv 传给 B 线程，B 线程调用时就会操作 A 的局部帧，轻则引用错乱，重则直接崩溃。跨线程传递的只能是 JavaVM、全局引用和 jmethodID 这类不绑定线程的句柄。",
      },
      {
        type: "p",
        text: "把附着做成 RAII。手写 Attach 与 Detach 最容易在异常路径上漏掉分离。用一个栈对象在构造时附着、析构时分离，可以把清理绑定到作用域，无论正常返回还是提前 return 都能执行。若线程池选择长期附着，则把 RAII 的粒度改成局部帧：构造时 PushLocalFrame，析构时 PopLocalFrame，效果类似且成本更低。",
      },
    ],
    quiz: [
      {
        q: "下面哪个句柄可以安全地跨线程保存和传递？",
        options: [
          "JNIEnv*",
          "JavaVM*",
          "局部引用 jstring",
          "当前线程的局部帧指针",
        ],
        answer: 1,
        explanation: "JavaVM 是进程级句柄，可以跨线程使用；JNIEnv 与局部引用都绑定线程或局部帧，不能跨线程传递。",
      },
      {
        q: "线程存在 pending exception 时继续调用 JNI 函数，正确做法是？",
        options: [
          "继续调用，异常会自动排队",
          "先 ExceptionCheck 并清除或处理，再继续",
          "立即 DetachCurrentThread",
          "把 JNIEnv 传给另一个线程处理",
        ],
        answer: 1,
        explanation: "挂起异常会让后续 JNI 调用处于未定义状态。必须先检查并清除，或把错误传回 Java 层，不能忽略。",
      },
    ],
    interview: [
      {
        q: "Android 上 native 工作线程如何正确使用 JNI？",
        a: "线程启动时通过 JavaVM 的 AttachCurrentThread 取得 JNIEnv，并用 RAII 保证退出时 Detach。需要跨任务存活的对象转成全局引用；每个任务的临时对象用局部帧管理，循环内及时删除或整批 Push/Pop。每次可能抛异常的调用后检查 ExceptionCheck，分离前处理挂起异常。若使用线程池，让线程长期附着，任务边界只弹局部帧，避免反复附着。",
      },
      {
        q: "线上出现 local reference table overflow，你会怎么定位与修复？",
        a: "先看崩溃日志里的线程名和 native 栈，确认是哪个 JNI 入口；再审查该路径的循环，找出 FindClass、NewObject、GetObjectArrayElement 等创建局部引用的调用。修复优先在循环内 DeleteLocalRef，或把整批操作包进固定容量的 PushLocalFrame/PopLocalFrame。还要检查是否把局部引用存进了全局容器，这种泄漏不会被函数返回自动回收。最后用压力测试验证引用数量随迭代次数保持平稳。",
      },
    ],
    exercise: {
      title: "JNI 线程状态机",
      brief: "按命令序列模拟多个 native 线程的附着、局部引用帧、异常挂起与分离，输出每条命令的结果和累计统计。",
      requirements: [
        "第一行读取操作数 q，随后 q 行命令；线程 id 为不含空格的字符串",
        "ATTACH 在线程未附着时建立容量 16 的基础帧；重复附着输出 attach id: already 并计入 errors",
        "DETACH 释放全部引用并丢弃 pending 异常计入 dropped；未附着输出 detach id: missing 并计入 errors",
        "PUSH id cap 压入局部帧；POP id 弹出并释放该帧引用，基础帧不可弹出，输出 pop id: base 并计入 errors",
        "NEW id 在当前帧容量未满时占用一个引用，否则输出 new id: overflow 并计入 overflow",
        "THROW id 置位 pending，重复置位输出 throw id: pending 并计入 errors；CLEAR id 在无异常时输出 clear id: empty 并计入 errors",
        "CALL id 在已附着且无 pending 时输出 call id: ok，否则输出 blocked 或 detached 并计入 blocked",
        "最后依次输出 peak、live、allocated、released、overflow、blocked、dropped、errors 八行累计值",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <map>
#include <string>
#include <vector>

namespace {

struct Frame {
    int capacity = 0;
    int used = 0;
};

struct Thread {
    bool attached = false;
    bool pending = false;
    std::vector<Frame> frames;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    int operations = 0;
    if (!(std::cin >> operations)) return 0;

    std::map<std::string, Thread> threads;
    for (int i = 0; i < operations; ++i) {
        std::string command;
        std::string tid;
        std::cin >> command >> tid;
        Thread& thread = threads[tid];
        (void)thread;
        if (command == "PUSH") {
            int capacity = 0;
            std::cin >> capacity;
            (void)capacity;
        }
        // 按命令更新附着状态、局部帧与异常状态，并累计八项统计。
    }
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <map>
#include <string>
#include <vector>

namespace {

constexpr int kBaseCapacity = 16;

struct Frame {
    int capacity = 0;
    int used = 0;
};

struct Thread {
    bool attached = false;
    bool pending = false;
    std::vector<Frame> frames;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    int operations = 0;
    if (!(std::cin >> operations)) return 0;

    std::map<std::string, Thread> threads;
    int attachedNow = 0;
    int peak = 0;
    int live = 0;
    int allocated = 0;
    int released = 0;
    int overflow = 0;
    int blocked = 0;
    int dropped = 0;
    int errors = 0;

    auto releaseTop = [&](Thread& thread) {
        const int used = thread.frames.back().used;
        live -= used;
        released += used;
        thread.frames.pop_back();
    };

    for (int i = 0; i < operations; ++i) {
        std::string command;
        std::string tid;
        std::cin >> command >> tid;
        Thread& thread = threads[tid];

        if (command == "ATTACH") {
            if (thread.attached) {
                std::cout << "attach " << tid << ": already\\n";
                ++errors;
            } else {
                thread.attached = true;
                thread.pending = false;
                thread.frames.clear();
                thread.frames.push_back(Frame{kBaseCapacity, 0});
                ++attachedNow;
                peak = std::max(peak, attachedNow);
                std::cout << "attach " << tid << ": ok\\n";
            }
        } else if (command == "DETACH") {
            if (!thread.attached) {
                std::cout << "detach " << tid << ": missing\\n";
                ++errors;
            } else {
                for (const Frame& frame : thread.frames) {
                    live -= frame.used;
                    released += frame.used;
                }
                if (thread.pending) ++dropped;
                thread.attached = false;
                thread.pending = false;
                thread.frames.clear();
                --attachedNow;
                std::cout << "detach " << tid << ": ok\\n";
            }
        } else if (command == "PUSH") {
            int capacity = 0;
            std::cin >> capacity;
            if (!thread.attached) {
                std::cout << "push " << tid << ": detached\\n";
                ++errors;
            } else {
                thread.frames.push_back(Frame{capacity, 0});
                std::cout << "push " << tid << ": ok\\n";
            }
        } else if (command == "POP") {
            if (!thread.attached) {
                std::cout << "pop " << tid << ": detached\\n";
                ++errors;
            } else if (thread.frames.size() == 1) {
                std::cout << "pop " << tid << ": base\\n";
                ++errors;
            } else {
                releaseTop(thread);
                std::cout << "pop " << tid << ": ok\\n";
            }
        } else if (command == "NEW") {
            if (!thread.attached) {
                std::cout << "new " << tid << ": detached\\n";
                ++errors;
            } else if (thread.frames.back().used >= thread.frames.back().capacity) {
                std::cout << "new " << tid << ": overflow\\n";
                ++overflow;
            } else {
                ++thread.frames.back().used;
                ++live;
                ++allocated;
                std::cout << "new " << tid << ": ok\\n";
            }
        } else if (command == "THROW") {
            if (!thread.attached) {
                std::cout << "throw " << tid << ": detached\\n";
                ++errors;
            } else if (thread.pending) {
                std::cout << "throw " << tid << ": pending\\n";
                ++errors;
            } else {
                thread.pending = true;
                std::cout << "throw " << tid << ": ok\\n";
            }
        } else if (command == "CLEAR") {
            if (!thread.attached) {
                std::cout << "clear " << tid << ": detached\\n";
                ++errors;
            } else if (!thread.pending) {
                std::cout << "clear " << tid << ": empty\\n";
                ++errors;
            } else {
                thread.pending = false;
                std::cout << "clear " << tid << ": ok\\n";
            }
        } else if (command == "CALL") {
            if (!thread.attached) {
                std::cout << "call " << tid << ": detached\\n";
                ++blocked;
            } else if (thread.pending) {
                std::cout << "call " << tid << ": blocked\\n";
                ++blocked;
            } else {
                std::cout << "call " << tid << ": ok\\n";
            }
        }
    }

    std::cout << "peak: " << peak << '\\n';
    std::cout << "live: " << live << '\\n';
    std::cout << "allocated: " << allocated << '\\n';
    std::cout << "released: " << released << '\\n';
    std::cout << "overflow: " << overflow << '\\n';
    std::cout << "blocked: " << blocked << '\\n';
    std::cout << "dropped: " << dropped << '\\n';
    std::cout << "errors: " << errors << '\\n';
    return 0;
}`,
      hint: "每个线程保存 attached、pending 与一个帧数组，基础帧容量 16。所有会释放引用的路径都要同时更新 live 与 released。DETACH 时先遍历帧扣减 live，再处理 pending 与 attached。",
      success: "你能把跨语言边界的线程状态、引用预算与异常传播拆成可观测的计数。下一关回到二进制，给加固选项打一份可解释的分数。",
      tests: [
        {
          name: "挂起异常阻断回调",
          stdin: "6\nATTACH 1\nNEW 1\nPUSH 1 2\nNEW 1\nTHROW 1\nCALL 1\n",
          expected: "attach 1: ok\nnew 1: ok\npush 1: ok\nnew 1: ok\nthrow 1: ok\ncall 1: blocked\npeak: 1\nlive: 2\nallocated: 2\nreleased: 0\noverflow: 0\nblocked: 1\ndropped: 0\nerrors: 0\n",
        },
        {
          name: "局部帧容量与溢出",
          stdin: "8\nATTACH 7\nPUSH 7 1\nNEW 7\nNEW 7\nPOP 7\nNEW 7\nDETACH 7\nDETACH 7\n",
          expected: "attach 7: ok\npush 7: ok\nnew 7: ok\nnew 7: overflow\npop 7: ok\nnew 7: ok\ndetach 7: ok\ndetach 7: missing\npeak: 1\nlive: 0\nallocated: 2\nreleased: 2\noverflow: 1\nblocked: 0\ndropped: 0\nerrors: 1\n",
        },
        {
          name: "异常清理与线程分离",
          stdin: "8\nATTACH 2\nTHROW 2\nTHROW 2\nCALL 2\nCLEAR 2\nCLEAR 2\nDETACH 2\nNEW 2\n",
          expected: "attach 2: ok\nthrow 2: ok\nthrow 2: pending\ncall 2: blocked\nclear 2: ok\nclear 2: empty\ndetach 2: ok\nnew 2: detached\npeak: 1\nlive: 0\nallocated: 0\nreleased: 0\noverflow: 0\nblocked: 1\ndropped: 0\nerrors: 3\n",
        },
        {
          name: "综合：双线程、丢异常与重连",
          stdin: "15\nATTACH 1\nATTACH 2\nPUSH 1 2\nPUSH 2 0\nNEW 1\nNEW 2\nNEW 2\nPOP 1\nPOP 1\nTHROW 2\nDETACH 2\nATTACH 2\nCALL 2\nDETACH 1\nNEW 1\n",
          expected: "attach 1: ok\nattach 2: ok\npush 1: ok\npush 2: ok\nnew 1: ok\nnew 2: overflow\nnew 2: overflow\npop 1: ok\npop 1: base\nthrow 2: ok\ndetach 2: ok\nattach 2: ok\ncall 2: ok\ndetach 1: ok\nnew 1: detached\npeak: 2\nlive: 0\nallocated: 1\nreleased: 1\noverflow: 2\nblocked: 0\ndropped: 1\nerrors: 2\n",
        },
        {
          name: "综合：多帧回收与分离调用",
          stdin: "18\nATTACH 5\nPUSH 5 3\nNEW 5\nNEW 5\nNEW 5\nNEW 5\nPOP 5\nPOP 5\nNEW 5\nTHROW 5\nATTACH 5\nCALL 5\nDETACH 5\nCALL 5\nCLEAR 5\nATTACH 5\nNEW 5\nPOP 5\n",
          expected: "attach 5: ok\npush 5: ok\nnew 5: ok\nnew 5: ok\nnew 5: ok\nnew 5: overflow\npop 5: ok\npop 5: base\nnew 5: ok\nthrow 5: ok\nattach 5: already\ncall 5: blocked\ndetach 5: ok\ncall 5: detached\nclear 5: detached\nattach 5: ok\nnew 5: ok\npop 5: base\npeak: 1\nlive: 1\nallocated: 5\nreleased: 4\noverflow: 1\nblocked: 2\ndropped: 1\nerrors: 4\n",
        },
      ],
    },
  },
  {
    id: "capstone-security-audit",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：二进制加固审计与评分",
    subtitle: "把 PIE、NX、RELRO、Canary 与危险链接选项折算成可解释的分数。",
    difficulty: 3,
    minutes: 38,
    tags: [
      "hardening",
      "PIE",
      "NX",
      "RELRO",
      "audit",
    ],
    objectives: [
      "解释 PIE、NX、RELRO、Canary、FORTIFY 各自挡住哪类攻击",
      "按扣分模型计算加固分数，并用致命项对分数封顶",
      "输出按严重度排序的问题清单与最差目标，支撑修复排期",
    ],
    concepts: [
      {
        type: "h",
        text: "加固不是勾选框",
      },
      {
        type: "p",
        text: "二进制加固是一组互相独立的缓解措施，每一项都有明确的攻击面，也都有绕过路径。把它们打成 yes 或 no 只能得到检查表，不能得到优先级。审计报告要回答三个问题：缺了哪一项、这一项让哪类利用变容易、在现有威胁模型下应该先修谁。分数只是把这三个问题压缩成一个可比较的数字。",
      },
      {
        type: "p",
        text: "PIE 让可执行文件以位置无关方式链接，加载时由内核选择基址，配合 ASLR 让代码段、数据段和 GOT 的地址随机化。没有 PIE 时，代码地址固定，攻击者可以用硬编码地址构造 ROP 链。PIE 不是万能的：信息泄露可以还原基址，非 PIE 的共享库也可能提供固定 gadget。它降低的是利用的可预测性，不是内存错误的可能性。",
      },
      {
        type: "p",
        text: "NX 把数据页标为不可执行，栈上的 shellcode 与堆上的注入代码无法直接运行。它迫使攻击者转向代码复用，例如 ROP 与 JOP。关闭 NX 意味着一个可控的栈溢出就可能直接变成任意代码执行，因此在评分模型里应当视为致命项。检查时看 GNU_STACK 的程序头权限，而不是只看编译器开关。",
      },
      {
        type: "p",
        text: "RELRO 保护的是动态链接器使用的重定位表与 GOT。部分 RELRO 在重定位完成后只把部分区域设为只读，采用延迟绑定的 .got.plt 仍然可写；完全 RELRO 配合 BIND_NOW 在启动时完成全部绑定，再把整段设为只读。攻击者常通过覆写 GOT 项劫持函数调用，因此完全 RELRO 的价值取决于程序是否真的启用了立即绑定。",
      },
      {
        type: "p",
        text: "Stack Canary 在返回地址之前放一个随机值，函数返回前检查它是否被改写。它能拦住连续的栈溢出，但对堆溢出、格式化字符串和非连续写入无能为力。Canary 失效时会调用 __stack_chk_fail 并终止进程，因此它把静默的内存破坏变成可观测的崩溃。审计时要确认二进制里确实存在 canary 检查，而不只是编译选项里写了 yes。",
      },
      {
        type: "table",
        headers: [
          "项目",
          "取值",
          "扣分",
          "说明",
        ],
        rows: [
          [
            "PIE",
            "no",
            "-20",
            "代码与 GOT 地址固定",
          ],
          [
            "NX",
            "no",
            "-20",
            "数据页可执行，直接代码注入",
          ],
          [
            "RELRO",
            "partial",
            "-7",
            "GOT 仍有可写窗口",
          ],
          [
            "RELRO",
            "no",
            "-15",
            "重定位表与 GOT 均可写",
          ],
          [
            "CANARY",
            "no",
            "-15",
            "连续栈溢出缺少检测",
          ],
          [
            "FORTIFY",
            "no",
            "-10",
            "缺少带边界检查的库调用",
          ],
          [
            "RPATH",
            "yes",
            "-10",
            "可能加载攻击者可控目录的库",
          ],
          [
            "TEXTREL",
            "yes",
            "-15",
            "代码段含运行时重定位，破坏只读约束",
          ],
        ],
      },
      {
        type: "p",
        text: "评分从 100 开始，按缺失项扣分，再夹到 0 到 100。这个模型的价值不在绝对数值，而在可解释性：每一分都能对应到一条可复查的证据。不同团队可以调整权重，但必须把权重写在报告里，否则“分数 72”只是一个无法比较的魔数。严重度与扣分也不必完全一致，致命项用封顶规则处理更直接。",
      },
      {
        type: "code",
        title: "评分与封顶",
        code: `score = 100
if not pie: score -= 20
if not nx: score -= 20
if relro == 'partial': score -= 7
elif relro != 'full': score -= 15
if not canary: score -= 15
if not fortify: score -= 10
if rpath: score -= 10
if textrel: score -= 15
score = clamp(score, 0, 100)
if critical_issues: score = min(score, 49)`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "致命项必须封顶",
        text: "如果 NX 关闭但其他项齐全，累加模型可能给出 80 分，看起来像“良好”。实际上一个栈溢出就可能直接执行 shellcode，风险远高于缺少 FORTIFY。把致命项单独计数并封顶到 49 分，可以让报告在排序时始终把这类目标排到前面，而不必依赖权重调参。",
      },
      {
        type: "p",
        text: "FORTIFY 依赖编译器在编译期识别可带边界检查的库函数，并在运行时用 __chk 系列函数替换。它需要优化开启与头文件配合，否则宏不会展开。审计时不能只看编译命令里有没有 -D_FORTIFY_SOURCE，还要看符号表里是否存在 __memcpy_chk、__printf_chk 这类引用。没有实际替换，就没有实际保护。",
      },
      {
        type: "p",
        text: "RPATH 与 RUNPATH 决定动态库搜索路径。把当前目录或用户可写目录放进 RPATH，会让程序在启动时加载攻击者放置的同名库。TEXTREL 表示代码段里存在运行时重定位，意味着代码段需要被运行时改写，破坏只读代码约束，常见于老旧的非 PIE 共享库，是明确的告警信号。这两项不直接对应内存破坏，却经常是提权链的起点，审计必须覆盖。",
      },
      {
        type: "p",
        text: "一份可用的审计报告至少包含：目标名称、每项检查的原始证据、分数、严重度与修复建议。证据可以是 readelf 的程序头、符号表里的 __stack_chk_fail、动态段里的 BIND_NOW 标志。只有结论没有证据，修复者无法确认自己改对了；只有证据没有优先级，排期又无法决定先做哪一项。",
      },
      {
        type: "list",
        items: [
          "先确认文件类型与架构，避免把脚本或目标文件当成可执行文件",
          "检查 PIE 与 NX，这两项决定利用的基础难度",
          "检查 RELRO 级别与 BIND_NOW，确认 GOT 是否真正只读",
          "检查 canary 与 FORTIFY 的实际符号，而不是只看编译选项",
          "检查 RPATH、RUNPATH 与 TEXTREL，排除加载路径与代码段异常",
          "把致命项与普通项分开计数，报告中同时给出分数与封顶原因",
        ],
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "为什么 RELRO 还要分 full 与 partial",
      },
      {
        type: "p",
        text: "部分 RELRO 只保护 .init_array、.fini_array、.dynamic 等区域，延迟绑定的 .got.plt 仍然可写，因为第一次调用外部函数时动态链接器要往里面填地址。完全 RELRO 通过 BIND_NOW 在启动时解析全部符号，然后把这整段重定位区域设为只读。两者对 GOT 覆写的抵抗力差别很大，用一个布尔值表示会丢失关键信息。",
      },
      {
        type: "p",
        text: "分数必须能回到证据。报告里每一个扣分项都应附上一条可复查的证据，例如 GNU_STACK 为 RWE、动态段缺少 BIND_NOW、符号表没有 __stack_chk_fail。这样修复者改完后可以逐项复核，而不是盯着总分猜哪里变了。分数用于排序，证据用于行动，两者缺一不可。",
      },
    ],
    quiz: [
      {
        q: "在评分模型里，哪一项最应该被视为致命项并触发封顶？",
        options: [
          "缺少 FORTIFY",
          "关闭 NX",
          "RELRO 为 partial",
          "没有 RPATH",
        ],
        answer: 1,
        explanation: "关闭 NX 意味着数据页可执行，一个可控的栈溢出就可能直接执行注入代码，风险远高于缺少边界检查或部分 RELRO。",
      },
      {
        q: "完全 RELRO 与部分 RELRO 的关键差别是？",
        options: [
          "完全 RELRO 只保护代码段",
          "完全 RELRO 配合立即绑定，使 GOT 在重定位后整体只读",
          "部分 RELRO 会关闭 ASLR",
          "两者没有实际差别",
        ],
        answer: 1,
        explanation: "完全 RELRO 使用 BIND_NOW 在启动时完成绑定，再把整个重定位区域设为只读；部分 RELRO 仍保留可写的延迟绑定 GOT。",
      },
    ],
    interview: [
      {
        q: "给你一个陌生二进制，如何完整审计它的加固情况？",
        a: "先用 file 与 readelf -h 确认类型和架构，再看 readelf -lW 的 GNU_STACK、GNU_RELRO 与 LOAD 权限，判断 NX、PIE 和 RELRO；用 readelf -dW 看 BIND_NOW、RPATH、RUNPATH、TEXTREL；用 readelf -sW 查 __stack_chk_fail 与 __memcpy_chk 等符号，确认 canary 与 FORTIFY 的真实存在。最后把证据、分数、封顶原因和修复建议写进报告，并对关键项做一次运行时复核。",
      },
      {
        q: "为什么启用了 PIE 仍然可能被固定地址攻击？",
        a: "PIE 只随机化主可执行文件的加载基址，若进程泄漏了某个模块地址，攻击者仍可算出基址。非 PIE 的共享库、固定地址的 JIT 区、未随机化的 vsyscall 页都可能提供稳定 gadget。此外，ASLR 熵不足、fork 后地址复用、核心转储泄漏也会削弱效果。PIE 是必要项，但不是充分项。",
      },
    ],
    exercise: {
      title: "加固评分与问题清单",
      brief: "读取多个二进制的加固选项，按固定扣分模型计算分数、严重度与问题清单，并输出最差目标。",
      requirements: [
        "第一行读取二进制数 m，随后每个目标先读 name 与选项数 k，再读 k 行 key value",
        "key 包括 PIE、NX、RELRO、CANARY、FORTIFY、RPATH、TEXTREL，缺失的 key 按 no 处理",
        "分数从 100 开始：PIE no 扣 20，NX no 扣 20，RELRO partial 扣 7、非 full 扣 15，CANARY no 扣 15，FORTIFY no 扣 10，RPATH yes 扣 10，TEXTREL yes 扣 15，最后夹到 0 到 100",
        "问题按 nx、textrel、relro、rpath、pie、canary、fortify 的固定顺序输出；NX no 与 TEXTREL yes 计为 critical",
        "存在 critical 时分数封顶 49；分数大于等于 80 为 hardened，大于等于 50 为 moderate，否则为 weak",
        "每个目标输出 name: score=分数 verdict=结论 critical=数量 issues=数量 [问题列表]，无问题输出空方括号",
        "最后输出 worst: name (分数)，分数相同取名字字典序更小者",
      ],
      starter: `#include <algorithm>
#include <iostream>
#include <map>
#include <string>
#include <vector>

namespace {

struct Report {
    std::string name;
    int score = 0;
    std::string verdict;
    int critical = 0;
    std::vector<std::string> issues;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    int binaries = 0;
    if (!(std::cin >> binaries)) return 0;

    std::vector<Report> reports;
    for (int i = 0; i < binaries; ++i) {
        Report report;
        int count = 0;
        std::cin >> report.name >> count;
        std::map<std::string, std::string> flags;
        for (int j = 0; j < count; ++j) {
            std::string key;
            std::string value;
            std::cin >> key >> value;
            flags[key] = value;
        }
        reports.push_back(report);
    }
    (void)reports;
    // 按扣分模型计算 score、verdict、critical 与 issues，再输出最差目标。
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <map>
#include <string>
#include <vector>

namespace {

struct Report {
    std::string name;
    int score = 0;
    std::string verdict;
    int critical = 0;
    std::vector<std::string> issues;
};

std::string verdictOf(int score) {
    if (score >= 80) return "hardened";
    if (score >= 50) return "moderate";
    return "weak";
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    int binaries = 0;
    if (!(std::cin >> binaries)) return 0;

    std::vector<Report> reports;
    for (int i = 0; i < binaries; ++i) {
        Report report;
        int count = 0;
        std::cin >> report.name >> count;
        std::map<std::string, std::string> flags;
        for (int j = 0; j < count; ++j) {
            std::string key;
            std::string value;
            std::cin >> key >> value;
            flags[key] = value;
        }

        auto valueOf = [&](const std::string& key) -> std::string {
            const auto it = flags.find(key);
            return it == flags.end() ? "no" : it->second;
        };

        const bool pie = valueOf("PIE") == "yes";
        const bool nx = valueOf("NX") == "yes";
        const std::string relro = valueOf("RELRO");
        const bool canary = valueOf("CANARY") == "yes";
        const bool fortify = valueOf("FORTIFY") == "yes";
        const bool rpath = valueOf("RPATH") == "yes";
        const bool textrel = valueOf("TEXTREL") == "yes";

        int score = 100;
        if (!pie) score -= 20;
        if (!nx) score -= 20;
        if (relro == "partial") {
            score -= 7;
        } else if (relro != "full") {
            score -= 15;
        }
        if (!canary) score -= 15;
        if (!fortify) score -= 10;
        if (rpath) score -= 10;
        if (textrel) score -= 15;
        score = std::clamp(score, 0, 100);

        if (!nx) {
            report.issues.push_back("nx");
            ++report.critical;
        }
        if (textrel) {
            report.issues.push_back("textrel");
            ++report.critical;
        }
        if (relro != "full") report.issues.push_back("relro");
        if (rpath) report.issues.push_back("rpath");
        if (!pie) report.issues.push_back("pie");
        if (!canary) report.issues.push_back("canary");
        if (!fortify) report.issues.push_back("fortify");

        if (report.critical > 0) score = std::min(score, 49);
        report.score = score;
        report.verdict = verdictOf(score);
        reports.push_back(report);

        std::cout << report.name << ": score=" << report.score << " verdict=" << report.verdict
                  << " critical=" << report.critical << " issues=" << report.issues.size() << " [";
        for (std::size_t k = 0; k < report.issues.size(); ++k) {
            if (k != 0) std::cout << ' ';
            std::cout << report.issues[k];
        }
        std::cout << "]\\n";
    }

    if (reports.empty()) return 0;
    const Report* worst = &reports.front();
    for (const Report& report : reports) {
        if (report.score < worst->score || (report.score == worst->score && report.name < worst->name)) {
            worst = &report;
        }
    }
    std::cout << "worst: " << worst->name << " (" << worst->score << ")\\n";
    return 0;
}`,
      hint: "先用 map 存选项并提供一个缺省为 no 的读取函数。扣分完成后先夹到 0 到 100，再判断 critical 并封顶。问题列表按固定顺序 push，最差目标在输出过程中同步比较即可。",
      success: "你能把一组加固开关变成带证据、带优先级、可复核的审计结论。最后一关把这些二进制放进构建图，计算一次确定性的增量构建。",
      tests: [
        {
          name: "常规服务与日志库",
          stdin: "2\ndemo 7\nPIE yes\nNX yes\nRELRO full\nCANARY yes\nFORTIFY no\nRPATH no\nTEXTREL no\nliblog 7\nPIE no\nNX no\nRELRO partial\nCANARY no\nFORTIFY no\nRPATH yes\nTEXTREL no\n",
          expected: "demo: score=90 verdict=hardened critical=0 issues=1 [fortify]\nliblog: score=18 verdict=weak critical=1 issues=6 [nx relro rpath pie canary fortify]\nworst: liblog (18)\n",
        },
        {
          name: "满分基线",
          stdin: "1\nfort 7\nPIE yes\nNX yes\nRELRO full\nCANARY yes\nFORTIFY yes\nRPATH no\nTEXTREL no\n",
          expected: "fort: score=100 verdict=hardened critical=0 issues=0 []\nworst: fort (100)\n",
        },
        {
          name: "全面失守",
          stdin: "1\nlegacy 7\nPIE no\nNX no\nRELRO no\nCANARY no\nFORTIFY no\nRPATH yes\nTEXTREL yes\n",
          expected: "legacy: score=0 verdict=weak critical=2 issues=7 [nx textrel relro rpath pie canary fortify]\nworst: legacy (0)\n",
        },
        {
          name: "综合：三份报告与最差目标",
          stdin: "3\nalpha 7\nPIE yes\nNX yes\nRELRO partial\nCANARY yes\nFORTIFY yes\nRPATH no\nTEXTREL no\nbeta 7\nPIE yes\nNX yes\nRELRO full\nCANARY yes\nFORTIFY yes\nRPATH yes\nTEXTREL no\ngamma 7\nPIE no\nNX no\nRELRO full\nCANARY no\nFORTIFY yes\nRPATH no\nTEXTREL no\n",
          expected: "alpha: score=93 verdict=hardened critical=0 issues=1 [relro]\nbeta: score=90 verdict=hardened critical=0 issues=1 [rpath]\ngamma: score=45 verdict=weak critical=1 issues=3 [nx pie canary]\nworst: gamma (45)\n",
        },
        {
          name: "综合：致命项封顶",
          stdin: "2\ncapped 7\nPIE yes\nNX no\nRELRO full\nCANARY yes\nFORTIFY yes\nRPATH no\nTEXTREL no\nclean 7\nPIE yes\nNX yes\nRELRO partial\nCANARY no\nFORTIFY yes\nRPATH no\nTEXTREL no\n",
          expected: "capped: score=49 verdict=weak critical=1 issues=1 [nx]\nclean: score=78 verdict=moderate critical=0 issues=2 [relro canary]\nworst: capped (49)\n",
        },
      ],
    },
  },
  {
    id: "capstone-build-system",
    trackId: "capstone",
    module: "系统与边界挑战",
    title: "挑战：增量构建与循环依赖",
    subtitle: "在依赖图上做确定性的拓扑排序，再用时间戳判断谁真的需要重编。",
    difficulty: 3,
    minutes: 42,
    tags: [
      "build-system",
      "topological-sort",
      "incremental",
      "cycle",
      "DAG",
    ],
    objectives: [
      "把目标与依赖建模成有向图，用后序 DFS 得到依赖优先的构建顺序",
      "用缺失、依赖重建与时间戳更新三条规则做增量判定",
      "用三色标记检测环并输出具体环路，而不是只报告失败",
    ],
    concepts: [
      {
        type: "h",
        text: "构建是一张有向图",
      },
      {
        type: "p",
        text: "构建系统的核心数据结构不是命令列表，而是目标与输入之间的有向图。边从输入指向输出：源文件生成目标文件，目标文件链接成可执行文件。只要图是无环的，就存在至少一个拓扑序，使每个目标都排在它依赖的目标之后。构建器按这个顺序执行，才能保证读取到的输入已经是最新版本。",
      },
      {
        type: "p",
        text: "每个目标有两个关键属性：修改时间与依赖列表。修改时间表示这份产物最后一次被写入的时间；依赖列表表示它由哪些文件计算而来。如果产物不存在，修改时间记为 0，必须构建；如果任一依赖比产物新，说明输入变了，必须重建；如果任一依赖在本次构建中被重建，即使时间戳没有变大，也必须重建，因为内容已经改变。",
      },
      {
        type: "code",
        title: "后序 DFS 生成依赖优先顺序",
        code: `void dfs(name) {
    state[name] = GRAY;
    for (dep : sorted(deps[name])) {
        if (state[dep] == WHITE) dfs(dep);
        else if (state[dep] == GRAY) report_cycle(dep);
    }
    state[name] = BLACK;
    postorder.push_back(name);
}`,
      },
      {
        type: "p",
        text: "只要求拓扑序时，任何合法顺序都能工作；但构建系统需要可复现，所以必须固定平局规则。把每个目标的依赖按名字排序，再按请求目标的输入顺序启动 DFS，同一张图在每台机器上都会得到同一个后序。字典序不是最优顺序，却是最容易解释和比对的一种。缓存命中率、并行度这些优化可以在此之上再做，但不能破坏确定性。",
      },
      {
        type: "table",
        headers: [
          "条件",
          "判定",
          "原因",
        ],
        rows: [
          [
            "mtime 为 0",
            "build missing",
            "产物不存在，没有可复用的旧版本",
          ],
          [
            "任一依赖本次已重建",
            "build dep",
            "输入内容变了，旧产物不可信",
          ],
          [
            "任一依赖 mtime 更大",
            "build newer",
            "输入比产物新，可能已修改",
          ],
          [
            "以上都不满足",
            "skip",
            "产物与全部输入都保持原样",
          ],
        ],
      },
      {
        type: "p",
        text: "时间戳比较有三个经典陷阱。第一是粒度：文件系统只记录秒或毫秒，同一时间单位内的连续修改可能得到相同时间，构建器会误判为未变化。第二是时钟回拨：依赖的时间戳可能比产物更旧，即使内容刚改过。第三是网络文件系统的时间偏差：不同机器看到的 mtime 不一致。内容哈希能规避这些问题，代价是每次都要读取全部输入。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "未来时间戳会破坏增量判定",
        text: "如果某个源文件的 mtime 被设到未来，所有依赖它的目标都会认为输入更新，从而反复重建；反过来，如果产物被设到未来，它会一直判定为最新，即使输入已经变化也不会重建。构建器应该对明显异常的时间戳发出告警，而不是默默接受。",
      },
      {
        type: "p",
        text: "循环依赖必须被检测，而不是靠递归深度或超时兜底。三色标记法在 DFS 中维护白、灰、黑三种状态：白色未访问，灰色在当前递归栈上，黑色已完成。遇到灰色节点就说明存在回边，环路就是当前栈中从该节点到栈顶的片段再加上这个节点。只输出“存在环”对修复没有帮助，输出具体路径才能让人立刻定位到哪两个目标互相依赖。",
      },
      {
        type: "code",
        title: "从递归栈还原环路",
        code: `if (state[dep] == GRAY) {
    auto begin = find(stack.begin(), stack.end(), dep);
    cycle.assign(begin, stack.end());
    cycle.push_back(dep);
    // 输出 a -> b -> c -> a
}`,
      },
      {
        type: "p",
        text: "缺失产物用 mtime 为 0 表示，是一个足够清晰的约定。真实构建系统还会区分“文件不存在”与“文件存在但为空”，因为空文件也可能是合法输出。把缺失编码成 0 让判定逻辑统一，但也要求输入里的 0 不被当成 1970 年的正常时间。测试与生产都应该把 0 视为哨兵值，而不是可比较的时间。",
      },
      {
        type: "p",
        text: "Ninja 用构建文件描述边，运行时只做最小重建；Bazel 把动作与内容哈希绑定，强调可复现与远程缓存；Make 用时间戳与模式规则，简单但容易受时钟与缺失依赖影响。它们的共同点都是：图、顺序、增量判定、环检测。把这四件事写清楚，再去看任何一个构建系统的文档，结构都会非常熟悉。",
      },
      {
        type: "list",
        items: [
          "读取全部目标与依赖，建立名字到节点的映射",
          "对依赖排序，保证同一张图得到确定的遍历顺序",
          "用三色 DFS 检测环，并保留递归栈以输出完整环路",
          "按后序依次判定 missing、dep、newer 与 skip",
          "只对请求目标的闭包做构建，未涉及的节点不参与",
          "把判定原因写进输出，方便解释为什么这一次没有增量",
        ],
      },
    ],
    deepDive: [
      {
        type: "h",
        text: "拓扑顺序不等于构建顺序",
      },
      {
        type: "p",
        text: "拓扑序只保证依赖排在依赖者之前，却可能把两个无关分支交错。后序 DFS 给出的是一个具体可行的顺序：先递归完成全部依赖，再把当前节点追加到结果。它天然满足依赖优先，也天然对同一份输入稳定。若从多个请求目标出发，按输入顺序依次 DFS，并在全局记录已完成节点，就能去重并保持各根之间的相对顺序。",
      },
      {
        type: "p",
        text: "环检测要给出路径。只打印 cycle detected 会让修复者从几百个目标里猜。把递归栈从重复节点开始截取，再补上重复节点，输出 a -> b -> c -> a，读者可以立刻沿着这条链检查依赖声明。路径长度通常很短，日志成本可以忽略，排障收益却很大。",
      },
    ],
    quiz: [
      {
        q: "三色标记中，遇到哪种颜色的节点说明发现了环？",
        options: [
          "白色",
          "灰色",
          "黑色",
          "任意颜色",
        ],
        answer: 1,
        explanation: "灰色表示节点仍在当前递归栈上，从它出发又回到它自己就构成回边，也就是环。",
      },
      {
        q: "目标 mtime 为 0 时，正确的增量判定是？",
        options: [
          "跳过，视为最新",
          "构建，原因记为 missing",
          "只有当依赖变化时才构建",
          "把 mtime 改成当前时间后跳过",
        ],
        answer: 1,
        explanation: "0 是缺失产物的哨兵值，没有旧版本可复用，必须构建。",
      },
    ],
    interview: [
      {
        q: "如何保证增量构建既正确又可复现？",
        a: "正确性依赖完整的依赖声明与可靠的变更检测。时间戳方案要实现缺失、依赖重建传播与新于产物三条规则，并对时钟回拨和粒度问题设置告警；更严格的系统用内容哈希。可复现性依赖确定的遍历顺序：依赖排序、根按输入顺序、去重后输出固定。最后把判定原因写进日志，出现跳过错误时能追溯到具体比较。",
      },
      {
        q: "构建图里出现环，你会怎么排查和修复？",
        a: "先让构建器输出完整环路，而不是只报失败；再检查环路中每条边的声明，确认是生成文件依赖了使用它的目标，还是两个库互相引用。常见修复是拆出公共依赖、引入生成阶段或把接口与实现分离。若环来自通配符或自动扫描，收紧输入集合，避免把构建产物再次当成源文件。",
      },
    ],
    exercise: {
      title: "增量构建计划器",
      brief: "读取目标、修改时间与依赖，针对请求目标计算依赖优先的构建顺序与每个目标的增量判定。",
      requirements: [
        "第一行读取目标数 n，随后 n 行是 name mtime depcount dep1 ... depk，mtime 为非负十进制整数，0 表示缺失",
        "随后读取请求数 q 与 q 个目标名，按输入顺序作为 DFS 根",
        "对每个目标的依赖按名字字典序排序，用后序 DFS 生成闭包顺序；重复依赖只构建一次",
        "若闭包内存在环，只输出一行 cycle: a -> b -> ... -> a 并结束，路径从递归栈中重复节点开始",
        "无环时先输出 order: 后接闭包顺序，再按同一顺序输出每个目标的判定",
        "判定规则依次为：mtime 为 0 输出 build missing；任一依赖本次已重建输出 build dep；任一依赖 mtime 更大输出 build newer；否则输出 skip",
        "最后输出 build、skip、missing 三行累计值",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <functional>
#include <iostream>
#include <map>
#include <string>
#include <vector>

namespace {

struct Node {
    std::uint64_t mtime = 0;
    std::vector<std::string> deps;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::map<std::string, Node> nodes;
    for (int i = 0; i < n; ++i) {
        std::string name;
        std::uint64_t mtime = 0;
        int count = 0;
        std::cin >> name >> mtime >> count;
        Node node;
        node.mtime = mtime;
        node.deps.resize(static_cast<std::size_t>(count));
        for (std::string& dep : node.deps) std::cin >> dep;
        std::sort(node.deps.begin(), node.deps.end());
        nodes[name] = node;
    }

    int q = 0;
    std::cin >> q;
    std::vector<std::string> roots(static_cast<std::size_t>(q));
    for (std::string& root : roots) std::cin >> root;
    (void)roots;
    // 用三色 DFS 生成闭包顺序、检测环路，再完成增量判定与统计。
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <functional>
#include <iostream>
#include <map>
#include <string>
#include <vector>

namespace {

struct Node {
    std::uint64_t mtime = 0;
    std::vector<std::string> deps;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);

    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::map<std::string, Node> nodes;
    for (int i = 0; i < n; ++i) {
        std::string name;
        std::uint64_t mtime = 0;
        int count = 0;
        std::cin >> name >> mtime >> count;
        Node node;
        node.mtime = mtime;
        node.deps.resize(static_cast<std::size_t>(count));
        for (std::string& dep : node.deps) std::cin >> dep;
        std::sort(node.deps.begin(), node.deps.end());
        nodes[name] = node;
    }

    int q = 0;
    std::cin >> q;
    std::vector<std::string> roots(static_cast<std::size_t>(q));
    for (std::string& root : roots) std::cin >> root;

    std::map<std::string, int> state;
    std::vector<std::string> stack;
    std::vector<std::string> postorder;
    std::vector<std::string> cycle;
    bool foundCycle = false;

    std::function<void(const std::string&)> dfs = [&](const std::string& name) {
        if (foundCycle) return;
        state[name] = 1;
        stack.push_back(name);

        const auto nodeIt = nodes.find(name);
        if (nodeIt != nodes.end()) {
            for (const std::string& dep : nodeIt->second.deps) {
                const int depState = state[dep];
                if (depState == 0) {
                    dfs(dep);
                    if (foundCycle) return;
                } else if (depState == 1) {
                    const auto begin = std::find(stack.begin(), stack.end(), dep);
                    cycle.assign(begin, stack.end());
                    cycle.push_back(dep);
                    foundCycle = true;
                    return;
                }
            }
        }

        stack.pop_back();
        state[name] = 2;
        postorder.push_back(name);
    };

    for (const std::string& root : roots) {
        if (state[root] == 0) dfs(root);
        if (foundCycle) break;
    }

    if (foundCycle) {
        std::cout << "cycle: ";
        for (std::size_t i = 0; i < cycle.size(); ++i) {
            if (i != 0) std::cout << " -> ";
            std::cout << cycle[i];
        }
        std::cout << '\\n';
        return 0;
    }

    std::cout << "order:";
    for (const std::string& name : postorder) std::cout << ' ' << name;
    std::cout << '\\n';

    std::map<std::string, bool> rebuilt;
    int built = 0;
    int skipped = 0;
    int missing = 0;

    for (const std::string& name : postorder) {
        const Node& node = nodes.at(name);
        bool needBuild = false;
        std::string reason;

        if (node.mtime == 0) {
            needBuild = true;
            reason = "missing";
            ++missing;
        } else {
            bool depBuilt = false;
            for (const std::string& dep : node.deps) {
                if (rebuilt[dep]) {
                    depBuilt = true;
                    break;
                }
            }
            if (depBuilt) {
                needBuild = true;
                reason = "dep";
            } else {
                for (const std::string& dep : node.deps) {
                    const auto depIt = nodes.find(dep);
                    if (depIt != nodes.end() && depIt->second.mtime > node.mtime) {
                        needBuild = true;
                        reason = "newer";
                        break;
                    }
                }
            }
        }

        if (needBuild) {
            rebuilt[name] = true;
            ++built;
            std::cout << name << ": build " << reason << '\\n';
        } else {
            ++skipped;
            std::cout << name << ": skip\\n";
        }
    }

    std::cout << "build: " << built << '\\n';
    std::cout << "skip: " << skipped << '\\n';
    std::cout << "missing: " << missing << '\\n';
    return 0;
}`,
      hint: "用 map 保存节点与三色状态，递归时把当前节点压栈以便还原环路。后序结果就是闭包顺序。判定时先扫描所有依赖是否已重建，再扫描是否有依赖更新，顺序不能反。",
      success: "你完成了从依赖图到可复现构建计划的闭环。六关走完，系统与边界这条线已经能串起文件、进程、跨语言调用与构建流程。",
      tests: [
        {
          name: "混合新旧时间戳",
          stdin: "6\nbase 100 0\nutil 90 1 base\nlib 95 2 util base\napp 95 1 lib\ndoc 500 0\nmanual 600 1 doc\n2\napp manual\n",
          expected: "order: base util lib app doc manual\nbase: skip\nutil: build newer\nlib: build dep\napp: build dep\ndoc: skip\nmanual: skip\nbuild: 3\nskip: 3\nmissing: 0\n",
        },
        {
          name: "缺失产物触发链式重建",
          stdin: "4\nsrc 0 0\ngen 50 1 src\npack 60 1 gen\nkeep 100 0\n1\npack\n",
          expected: "order: src gen pack\nsrc: build missing\ngen: build dep\npack: build dep\nbuild: 3\nskip: 0\nmissing: 1\n",
        },
        {
          name: "整条链保持最新",
          stdin: "3\nsrc 10 0\nmid 20 1 src\ntop 30 1 mid\n1\ntop\n",
          expected: "order: src mid top\nsrc: skip\nmid: skip\ntop: skip\nbuild: 0\nskip: 3\nmissing: 0\n",
        },
        {
          name: "综合：分叉依赖与增量传播",
          stdin: "8\na 0 0\nb 100 1 a\nc 80 2 a b\nd 70 1 c\ne 200 0\nf 150 2 d e\ng 400 1 e\nh 500 2 g f\n2\nh c\n",
          expected: "order: a b c d e f g h\na: build missing\nb: build dep\nc: build dep\nd: build dep\ne: skip\nf: build dep\ng: skip\nh: build dep\nbuild: 6\nskip: 2\nmissing: 1\n",
        },
        {
          name: "综合：循环依赖检测",
          stdin: "5\napp 100 2 lib core\nlib 90 1 util\nutil 95 1 lib\ncore 80 0\ndocs 10 0\n1\napp\n",
          expected: "cycle: lib -> util -> lib\n",
        },
      ],
    },
  },
];
