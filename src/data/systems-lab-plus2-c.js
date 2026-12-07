// Native Lab · 系统篇扩建 C 卷：链接与加载
// 六节实验课：ELF 程序头、解释器链、重定位、初始化顺序、符号版本、搜索路径。
// 与 systems.js 共用同一套 schema：concepts / deepDive 只使用
// p / h / code / callout / table / list / pipeline 七种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，仅依赖标准库。

export const SYSTEMS_LAB_PLUS2_C_LESSONS = [
  {
    id: "loader-elf",
    trackId: "systems",
    chapter: "L01 / 程序头",
    title: "ELF 头与程序头：加载器看到的第一张地图",
    subtitle: "e_type、e_machine、PT_LOAD 与 p_align：内核只读这几项就能把文件变成内存。",
    difficulty: 2,
    minutes: 22,
    tags: ["ELF", "program-header", "PT_LOAD", "load-bias", "page-align"],
    objectives: [
      "说清 ELF 头里 e_type、e_machine、e_entry、e_phoff 各自决定什么",
      "把 PT_LOAD 的 vaddr/filesz/memsz 换算成页对齐的映射区间与 bss 大小",
      "用 p_align 一致性检查识别畸形可执行文件，并解释 W+X 段的风险",
    ],
    concepts: [
      {
        type: "p",
        text: "内核在 execve 里只做三件事：读 ELF 头、按程序头表建立映射、跳到入口地址。它完全不看节头表（section header table），那是链接器、调试器和 objdump 才需要的索引。于是同一份文件有了两套视图：链接视图按节切成 .text、.data、.bss，执行视图按段切成若干 PT_LOAD。理解链接与加载的第一道分水岭，就是承认这两套视图描述的是同一批字节，但用途完全不同。",
      },
      {
        type: "h",
        text: "ELF 头决定“怎么读这个文件”",
      },
      {
        type: "table",
        headers: ["字段", "作用", "典型取值", "读错会怎样"],
        rows: [
          ["e_ident", "魔数与位宽、字节序、ABI 版本", "7f 45 4c 46 02 01 01", "直接 ENOEXEC"],
          ["e_type", "文件类型", "ET_EXEC、ET_DYN、ET_REL", "把可执行文件当目标文件链接"],
          ["e_machine", "目标指令集", "EM_X86_64、EM_AARCH64", "架构不匹配，无法执行"],
          ["e_entry", "入口虚拟地址", "ET_EXEC 为绝对地址，ET_DYN 为偏移", "跳到错误位置"],
          ["e_phoff/e_phnum", "程序头表偏移与条目数", "通常 0x40 起", "映射不出任何段"],
          ["e_shoff", "节头表偏移", "仅静态分析与调试使用", "strip 后为 0，程序照跑"],
        ],
      },
      {
        type: "p",
        text: "e_type 是第一个要看的字段。ET_EXEC 的程序被链接到固定地址，加载器必须把它放在那组地址上；ET_DYN 从虚拟地址 0 开始描述自己，加载器可以挑任意基址（load bias），再把每个段平移到基址之上。位置无关可执行文件（PIE）就是 ET_DYN 加上一个入口偏移，现代发行版默认全量 PIE，所以你用 readelf 看到的 e_entry 常常是一个很小的数，而不是 0x401000 这类绝对地址。",
      },
      {
        type: "code",
        title: "两分钟读完一个可执行文件的骨架",
        code: `# 头：类型、入口、程序头表位置
readelf -h ./app

# 程序头：真正的加载视图，关注 LOAD 行的 Offset、VirtAddr、FileSiz、MemSiz
readelf -lW ./app

# 节视图：链接器与调试器的视角，strip 后可能消失
readelf -SW ./app

# 反汇编入口附近，确认第一条指令
objdump -d --start-address=0x401000 ./app`,
      },
      {
        type: "p",
        text: "PT_LOAD 的三个尺寸字段是加载的全部秘密。p_offset 是文件里的起点，p_vaddr 是它要落到的虚拟地址，p_filesz 表示文件里真正有内容的字节数，p_memsz 表示这段在内存里占多大。memsz 大于 filesz 的差额就是 bss：文件里不存这些零，加载器映射一段匿名页并清零，进程启动后再由内核按需分配物理页。filesz 为 0 的 LOAD 段是纯 bss，常见于巨大的静态数组。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "映射区间是页对齐的，不是字节对齐的",
        text: "内核以页为单位映射，所以真实占用是 [alignDown(base+vaddr), alignUp(base+vaddr+memsz))。两个段即使虚拟地址相邻，只要跨页就会各自占满页边界；反过来，落在同一页的两个段会被合并成一次映射。看 /proc/self/maps 时看到的区间，永远比 readelf -l 里的 VirtAddr 更粗。",
      },
      {
        type: "h",
        text: "p_align 是加载器与链接器的握手",
      },
      {
        type: "p",
        text: "对于带文件内容的段，ELF 规范要求 p_vaddr 与 p_offset 对 p_align 同余：vaddr 减去 offset 必须是 align 的整数倍。原因是 mmap 只能按页映射，若两者不同余，加载器无法用一段连续的文件内容覆盖目标页，只能退化成逐段拷贝。链接器正常情况下会保证这条约束，一旦看到不满足的段，基本可以判定文件被改坏或由非标准工具生成，加载可能失败，也可能悄悄映射错位。",
      },
      {
        type: "list",
        items: [
          "先用 readelf -h 确认 e_type 与 e_machine，排除架构与类型错误",
          "再用 readelf -lW 逐行检查 LOAD 的 Offset 与 VirtAddr 是否对页同余",
          "memsz 明显大于 filesz 的段，几乎一定是大块 bss 或未初始化数组",
          "出现 rwx 权限的 LOAD 段，说明代码与数据混在一起，是加固检查的重点",
          "GNU_STACK 的权限决定栈是否可执行，缺省的 RWE 会直接触发告警",
        ],
      },
      {
        type: "p",
        text: "安全加固里还有两个与程序头直接相关的机制。其一是 NX：GNU_STACK 段若带执行权限，内核会把栈标为可执行，攻击者就能把 shellcode 放进栈上执行；现代工具链默认只给 rw-。其二是 RELRO：PT_GNU_RELRO 标出的区间会在重定位完成后被 mprotect 成只读，保护 GOT 不被覆写。它们都不是编译器魔法，而是链接器写进程序头、加载器照着执行的约定。",
      },
      {
        type: "code",
        title: "用链接器符号观察段的边界",
        code: `#include <cstdio>

// 链接器预定义符号，取地址即为段边界
extern char __executable_start;
extern char etext, edata, end;

int main() {
    std::printf("text  %p - %p\\n", static_cast<void*>(&__executable_start),
                static_cast<void*>(&etext));
    std::printf("data  %p - %p\\n", static_cast<void*>(&etext),
                static_cast<void*>(&edata));
    // end 之后是 bss 末尾，也就是堆的起点附近
    std::printf("bss   %p - %p\\n", static_cast<void*>(&edata),
                static_cast<void*>(&end));
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把节表当成加载依据",
        text: "strip 之后节头表可能被删掉，但程序头表必须保留，否则文件无法执行。反过来说，只要程序头还在，即使所有符号与节名都没了，内核依然能把程序跑起来。做二进制分析时先读程序头，再决定要不要相信节表。",
      },
      {
        type: "p",
        text: "把程序头读成映射图之后，下一个问题自然出现：动态链接的程序并不会直接跳到自己的入口，内核会先加载一个解释器。下一节就看 PT_INTERP 指向的那个文件如何接管启动流程。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么同余条件不能省" },
      {
        type: "p",
        text: "假设页大小 4096，某个 LOAD 段 p_offset 为 0x1000、p_vaddr 为 0x2010、p_align 为 0x1000。vaddr 与 offset 对 0x1000 的余数分别是 0x10 与 0，不同余。内核若强行映射，文件第 0x1000 页会被放到虚拟页 0x2000，而程序期望内容出现在 0x2010，整段数据偏移 0x10 字节——指针、字符串、重定位全部错位。规范要求同余，正是为了让“文件页到虚拟页”的映射不需要任何字节级修补。",
      },
      {
        type: "code",
        title: "一次快速的一致性检查",
        code: `# 打印每个 LOAD 段的 offset、vaddr 与 align
readelf -lW ./app | awk '/LOAD/ {print $2, $3, $NF}'

# 用 Python 复核同余：余数不同即报警
# 生产环境里这类检查通常交给 hardening 脚本或签名校验`,
      },
    ],
    exercise: {
      title: "程序头映射报告",
      brief:
        "把一个可执行文件的程序头表读成加载器眼中的映射图：哪些页会被映射、bss 占多少、哪些段违反了对齐约定、有没有可写又可执行的段。",
      requirements: [
        "第一行两个整数 entry 与 base，接受十进制或 0x 前缀十六进制",
        "第二行整数 n，随后 n 行：type offset vaddr filesz memsz perm align",
        "只处理 type 为 LOAD 的条目，页大小固定 4096，区间为 alignDown(base+vaddr) 到 alignUp(base+vaddr+memsz)",
        "按起始地址升序输出，起点相同则保持输入顺序；kind 为 file、file+bss 或 bss",
        "bss-bytes 输出所有 LOAD 的 memsz-filesz 之和；misaligned 先输出个数，再按输入顺序输出 1 起编号",
        "wx 表示是否存在同时含 w 与 x 权限的 LOAD 段，输出 yes 或 no",
      ],
      starter: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

namespace {

constexpr std::uint64_t kPage = 4096;

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

struct Segment {
    std::string type;
    std::uint64_t offset = 0;
    std::uint64_t vaddr = 0;
    std::uint64_t filesz = 0;
    std::uint64_t memsz = 0;
    std::string perm;
    std::uint64_t align = 1;
};

}  // namespace

int main() {
    std::string entryText;
    std::string baseText;
    if (!(std::cin >> entryText >> baseText)) return 0;
    const std::uint64_t entry = parse(entryText);
    const std::uint64_t base = parse(baseText);

    int n = 0;
    std::cin >> n;
    std::vector<Segment> segments(static_cast<std::size_t>(n));
    for (Segment& seg : segments) {
        std::string offset, vaddr, filesz, memsz, align;
        std::cin >> seg.type >> offset >> vaddr >> filesz >> memsz >> seg.perm >> align;
        seg.offset = parse(offset);
        seg.vaddr = parse(vaddr);
        seg.filesz = parse(filesz);
        seg.memsz = parse(memsz);
        seg.align = parse(align);
    }

    // 待补全：筛选 LOAD，计算页区间、bss、对齐与 W+X 标记
    return 0;
}`,
      solution: `#include <algorithm>
#include <cstdint>
#include <iostream>
#include <string>
#include <vector>

namespace {

constexpr std::uint64_t kPage = 4096;

std::uint64_t parse(const std::string& text) {
    return std::stoull(text, nullptr, 0);
}

std::uint64_t alignDown(std::uint64_t value) { return value & ~(kPage - 1); }

std::uint64_t alignUp(std::uint64_t value) {
    return alignDown(value + kPage - 1);
}

struct Segment {
    std::string type;
    std::uint64_t offset = 0;
    std::uint64_t vaddr = 0;
    std::uint64_t filesz = 0;
    std::uint64_t memsz = 0;
    std::string perm;
    std::uint64_t align = 1;
};

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << value << std::dec;
}

struct Load {
    std::uint64_t start = 0;
    std::uint64_t end = 0;
    std::string perm;
    std::string kind;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::string entryText;
    std::string baseText;
    if (!(std::cin >> entryText >> baseText)) return 0;
    const std::uint64_t entry = parse(entryText);
    const std::uint64_t base = parse(baseText);

    int n = 0;
    std::cin >> n;
    std::vector<Segment> segments(static_cast<std::size_t>(n));
    for (Segment& seg : segments) {
        std::string offset;
        std::string vaddr;
        std::string filesz;
        std::string memsz;
        std::string align;
        std::cin >> seg.type >> offset >> vaddr >> filesz >> memsz >> seg.perm >> align;
        seg.offset = parse(offset);
        seg.vaddr = parse(vaddr);
        seg.filesz = parse(filesz);
        seg.memsz = parse(memsz);
        seg.align = parse(align);
    }

    std::vector<Load> loads;
    std::uint64_t bssBytes = 0;
    std::vector<std::size_t> misaligned;
    bool wx = false;

    for (std::size_t i = 0; i < segments.size(); ++i) {
        const Segment& seg = segments[i];
        if (seg.type != "LOAD") continue;
        Load load;
        load.start = alignDown(base + seg.vaddr);
        load.end = alignUp(base + seg.vaddr + seg.memsz);
        load.perm = seg.perm;
        if (seg.filesz == 0) load.kind = "bss";
        else if (seg.filesz < seg.memsz) load.kind = "file+bss";
        else load.kind = "file";
        loads.push_back(load);
        if (seg.memsz > seg.filesz) bssBytes += seg.memsz - seg.filesz;
        if (seg.align > 1 && (seg.vaddr % seg.align) != (seg.offset % seg.align)) {
            misaligned.push_back(i + 1);
        }
        if (seg.perm.find('w') != std::string::npos &&
            seg.perm.find('x') != std::string::npos) {
            wx = true;
        }
    }

    std::stable_sort(loads.begin(), loads.end(), [](const Load& a, const Load& b) {
        return a.start < b.start;
    });

    std::cout << "loads: " << loads.size() << '\\n';
    for (const Load& load : loads) {
        printHex(load.start);
        std::cout << '-';
        printHex(load.end);
        std::cout << ' ' << load.perm << ' ' << load.kind << '\\n';
    }
    std::cout << "entry: ";
    printHex(base + entry);
    std::cout << '\\n';
    std::cout << "bss-bytes: " << bssBytes << '\\n';
    std::cout << "misaligned: " << misaligned.size();
    for (std::size_t index : misaligned) std::cout << ' ' << index;
    std::cout << '\\n';
    std::cout << "wx: " << (wx ? "yes" : "no") << '\\n';
    return 0;
}`,
      hint: "先筛出 LOAD 再算区间：起点用 base+vaddr 向下取整到页，终点用 base+vaddr+memsz 向上取整。kind 只看 filesz 与 memsz 的关系；对齐检查用 vaddr 与 offset 对 align 取模比较；W+X 只需在权限串里同时找到 w 和 x。",
      success: "你已经能把一个可执行文件翻译成加载器的映射表。下一节看内核加载完成之后，把控制权交给了谁。",
      tests: [
        {
          name: "非 PIE 的三个 LOAD",
          stdin:
            "0x401126 0x0\n5\nLOAD 0x0 0x400000 0x400 0x400 r-- 0x1000\nLOAD 0x1000 0x401000 0x200 0x200 r-x 0x1000\nLOAD 0x2000 0x402000 0x100 0x120 rw- 0x1000\nINTERP 0x318 0x400318 0x1c 0x1c r-- 0x1\nGNU_STACK 0x0 0x0 0x0 0x0 rw- 0x10\n",
          expected:
            "loads: 3\n0x400000-0x401000 r-- file\n0x401000-0x402000 r-x file\n0x402000-0x403000 rw- file+bss\nentry: 0x401126\nbss-bytes: 32\nmisaligned: 0\nwx: no\n",
        },
        {
          name: "PIE 基址、纯 bss 与 W+X",
          stdin:
            "0x1149 0x555555554000\n6\nLOAD 0x0 0x0 0x7c0 0x7c0 r-- 0x1000\nLOAD 0x1000 0x1000 0x400 0x400 r-x 0x1000\nLOAD 0x2000 0x2000 0x200 0x210 rw- 0x1000\nLOAD 0x10 0x5000 0x40 0x40 rw- 0x1000\nLOAD 0x4000 0x4000 0x0 0x1000 rwx 0x1000\nGNU_STACK 0x0 0x0 0x0 0x0 rw- 0x10\n",
          expected:
            "loads: 5\n0x555555554000-0x555555555000 r-- file\n0x555555555000-0x555555556000 r-x file\n0x555555556000-0x555555557000 rw- file+bss\n0x555555558000-0x555555559000 rwx bss\n0x555555559000-0x55555555a000 rw- file\nentry: 0x555555555149\nbss-bytes: 4112\nmisaligned: 1 4\nwx: yes\n",
        },
        {
          name: "没有可加载段",
          stdin:
            "0x0 0x0\n2\nINTERP 0x318 0x400318 0x1c 0x1c r-- 0x1\nDYNAMIC 0x3d0 0x4003d0 0x1e0 0x1e0 rw- 0x8\n",
          expected: "loads: 0\nentry: 0x0\nbss-bytes: 0\nmisaligned: 0\nwx: no\n",
        },
        {
          name: "综合：乱序段、双 bss 与对齐违规",
          stdin:
            "0x555555555040 0x555555554000\n7\nLOAD 0x3000 0x5000 0x120 0x200 rw- 0x1000\nLOAD 0x0 0x1000 0x600 0x600 r-x 0x1000\nGNU_RELRO 0x3000 0x5000 0x100 0x100 r-- 0x1\nLOAD 0x2000 0x3000 0x0 0x180 rw- 0x1000\nLOAD 0x10 0x2000 0x300 0x300 r-- 0x1000\nLOAD 0x4000 0x5000 0x40 0x40 rwx 0x1000\nLOAD 0x2000 0x3000 0x0 0x20 rw- 0x1000\n",
          expected:
            "loads: 6\n0x555555555000-0x555555556000 r-x file\n0x555555556000-0x555555557000 r-- file\n0x555555557000-0x555555558000 rw- bss\n0x555555557000-0x555555558000 rw- bss\n0x555555559000-0x55555555a000 rw- file+bss\n0x555555559000-0x55555555a000 rwx file\nentry: 0xaaaaaaaa9040\nbss-bytes: 640\nmisaligned: 1 5\nwx: yes\n",
        },
        {
          name: "综合：页内重叠与超大 bss",
          stdin:
            "0x2000 0x7f0000000000\n5\nLOAD 0x0 0x0 0x1000 0x1000 r-x 0x1000\nLOAD 0x40 0x2000 0x80 0x80 rw- 0x1000\nLOAD 0x0 0x2000 0x0 0x4000 rw- 0x2000\nLOAD 0x80 0x2100 0x20 0x20 rwx 0x1000\nLOAD 0x1000 0x1000 0x200 0x200 r-- 0x1000\n",
          expected:
            "loads: 5\n0x7f0000000000-0x7f0000001000 r-x file\n0x7f0000001000-0x7f0000002000 r-- file\n0x7f0000002000-0x7f0000003000 rw- file\n0x7f0000002000-0x7f0000006000 rw- bss\n0x7f0000002000-0x7f0000003000 rwx file\nentry: 0x7f0000002000\nbss-bytes: 16384\nmisaligned: 2 2 4\nwx: yes\n",
        },
      ],
    },
    quiz: [
      {
        q: "内核加载 ET_DYN 可执行文件时，ELF 头里的 e_entry 表示什么？",
        options: [
          "绝对入口地址",
          "相对加载基址的入口偏移",
          "动态链接器的入口",
          "程序头表的偏移",
        ],
        answer: 1,
        explanation:
          "ET_DYN 从虚拟地址 0 描述自己，e_entry 是相对基址的偏移；加载器选好基址后才能得到绝对入口。ET_EXEC 才直接给绝对地址。",
      },
      {
        q: "p_align 一致性检查要求哪两个值对页大小同余？",
        options: [
          "p_vaddr 与 p_offset",
          "p_filesz 与 p_memsz",
          "e_entry 与 p_vaddr",
          "p_flags 与 p_type",
        ],
        answer: 0,
        explanation:
          "只有 vaddr 与 offset 对 align 同余，文件页才能原封不动地映射到对应虚拟页；不同余就意味着加载器必须做字节级搬运，规范因此直接禁止。",
      },
    ],
    interview: [
      {
        q: "为什么 strip 掉节头表之后程序仍然可以运行？",
        a: "执行路径只依赖 ELF 头与程序头表，内核按 PT_LOAD 建映射、按 e_entry 跳转，从不读取节头表。strip 删除的是符号表、调试信息与节名，不改变程序头描述的段布局。代价是之后无法再链接、反汇编缺少符号、崩溃栈也难以恢复函数名，但已经链接好的映像照常启动。",
      },
      {
        q: "bss 为什么不在文件里占空间？",
        a: "bss 的语义是“运行时要一块全零的内存”，全零内容不需要存进文件。链接器把 memsz 设得比 filesz 大，加载器映射匿名页并清零，内核再按需分配物理页。这样巨大的全局数组只增加虚拟地址占用，不会让可执行文件膨胀，也不会在启动时真的读写几 MB 零。",
      },
    ],
  },
  {
    id: "loader-interp",
    trackId: "systems",
    chapter: "L02 / 解释器",
    title: "PT_INTERP 与解释器链：内核把控制权交给谁",
    subtitle: "静态、static-pie 与动态三条启动路径，以及 execve 那几个 errno 的真实来源。",
    difficulty: 2,
    minutes: 20,
    tags: ["PT_INTERP", "ld.so", "execve", "static-pie", "errno"],
    objectives: [
      "说清 PT_INTERP 如何在 e_entry 之前接管启动，并解释 AT_BASE 的含义",
      "区分 static、static-pie 与 dynamic 三种可执行文件的启动路径",
      "把 execve 的 ENOENT、EACCES 映射回解释器路径、权限与架构问题",
    ],
    concepts: [
      {
        type: "p",
        text: "动态链接的程序并不是由内核直接跳到 e_entry 的。内核读完 ELF 头、建好 PT_LOAD 映射之后，会检查程序头表里有没有 PT_INTERP；如果有，就把那个路径的文件也映射进来，并把控制权交给解释器的入口。这个解释器就是 ld.so（glibc）或 ld-musl.so，它负责重定位、加载 DT_NEEDED 列出的共享库、跑初始化数组，最后才跳到主程序的入口。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "读头", text: "校验魔数、架构、e_type" },
          { key: "02", title: "映射主程序", text: "按 PT_LOAD 建立只读/可执行/可写映射" },
          { key: "03", title: "找解释器", text: "读取 PT_INTERP 的路径字符串" },
          { key: "04", title: "映射解释器", text: "同样按它自己的程序头建立映射" },
          { key: "05", title: "传 auxv 跳转", text: "把 AT_PHDR、AT_ENTRY、AT_BASE 交给 ld.so" },
        ],
      },
      {
        type: "table",
        headers: ["类型", "PT_INTERP", "谁做重定位", "典型用途"],
        rows: [
          ["static", "无", "链接时确定，无运行期重定位", "容器里的单文件工具、救援 shell"],
          ["static-pie", "无", "启动代码自重定位", "需要 ASLR 又不依赖 libc 的场景"],
          ["dynamic (PIE)", "有", "ld.so 在启动时完成", "发行版默认的可执行文件"],
          ["shared object", "无（由宿主加载）", "ld.so 在 dlopen 时完成", "插件、libc 本身"],
        ],
      },
      {
        type: "p",
        text: "内核与解释器之间靠 auxv（辅助向量）传递启动信息。AT_PHDR 是主程序程序头表在内存里的地址，AT_ENTRY 是主程序的绝对入口，AT_BASE 是解释器自己的加载基址，静态链接时为 0。还有 AT_PHENT、AT_PHNUM 描述程序头表条目大小与数量，AT_EXECFN 指向可执行文件路径字符串。ld.so 靠这些值找到主程序的动态段，而不是靠猜测。",
      },
      {
        type: "code",
        title: "确认解释器与依赖",
        code: `# 看 PT_INTERP 到底指向哪个文件
readelf -lW ./app | grep INTERP

# 让解释器自己报告依赖解析结果
/lib64/ld-linux-x86-64.so.2 --list ./app

# 观察加载与重定位过程
LD_DEBUG=libs,reloc ./app 2>&1 | head -40`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "No such file or directory 不一定在说主程序",
        text: "execve 返回 ENOENT 时，很可能是 PT_INTERP 指向的 ld.so 不存在，而不是你启动的文件不存在。交叉编译、从 glibc 镜像切到 musl 镜像、把二进制拷进精简容器，都会触发这种误导性错误。readelf -lW 看一眼 INTERP 路径，比反复检查文件权限快得多。",
      },
      {
        type: "p",
        text: "PIE 的 e_entry 是一个小偏移，内核把它加上主程序基址后写入 AT_ENTRY，所以解释器拿到的是可直接跳转的绝对地址。同理，AT_PHDR 也是绝对地址，ld.so 用它读取主程序的 PT_DYNAMIC，从中取得 DT_NEEDED、DT_STRTAB 等表项。如果 AT_PHDR 被破坏，动态链接会在最早期失败，错误往往表现为段错误而不是清晰的诊断。",
      },
      {
        type: "p",
        text: "static-pie 是一条容易被忽略的路径。它静态链接，没有 PT_INTERP，也没有 DT_NEEDED，但仍然保持位置无关；启动代码在 _start 里用自己的重定位表修正 GOT 与指针，然后直接调用 libc 的初始化与 main。因为不经过 ld.so，它无法 dlopen，也无法使用共享库，但能享受 ASLR，适合放进最小容器。",
      },
      {
        type: "list",
        items: [
          "先看文件是否真的存在、是否有执行权限，排除最朴素的原因",
          "用 readelf -lW 确认 PT_INTERP 路径在当前 rootfs 里存在",
          "用 readelf -h 确认 e_machine 与本机一致，排除交叉编译产物",
          "用 file 与 ldd 交叉验证解释器类型（glibc 或 musl）",
          "在容器里检查是否缺 /lib64/ld-linux-x86-64.so.2 这类符号链接",
        ],
      },
      {
        type: "code",
        title: "从 auxv 读出解释器基址（Linux）",
        code: `#include <sys/auxv.h>

#include <cstdio>

int main() {
    // 静态链接时 AT_BASE 为 0，动态链接时为解释器的加载基址
    const unsigned long base = getauxval(AT_BASE);
    const unsigned long entry = getauxval(AT_ENTRY);
    std::printf("AT_BASE=0x%lx AT_ENTRY=0x%lx\\n", base, entry);
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要硬编码解释器路径",
        text: "把 /lib64/ld-linux-x86-64.so.2 写进构建脚本，换到 Alpine 或 arm64 就会失效。让工具链决定解释器，交叉编译时用 --dynamic-linker 显式指定，并在目标 rootfs 里验证该路径存在。",
      },
      {
        type: "p",
        text: "解释器把依赖加载进来之后，紧接着要处理的是重定位：链接时留下的占位地址必须改成运行时的真实地址。下一节进入 GOT 与重定位表。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么 static-pie 可以没有解释器" },
      {
        type: "p",
        text: "位置无关代码假设自身可能被放在任意基址，所有对全局数据的引用都通过 GOT 或 PC 相对寻址完成。动态链接时，修正 GOT 的活由 ld.so 干；static-pie 没有 ld.so，于是链接器在 .init_array 之前插入一段自重定位代码，遍历自己的相对重定位表，把每一项按“基址加原值”修正。修完之后内存布局与普通静态程序一样，只是基址是随机的。",
      },
      {
        type: "code",
        title: "对比三种产物的程序头",
        code: `# 动态 PIE：能看到 INTERP 与 DYNAMIC
readelf -lW ./app-dynamic | grep -E 'INTERP|DYNAMIC'

# 普通静态：没有 INTERP，也没有 DYNAMIC
readelf -lW ./app-static | grep -E 'INTERP|DYNAMIC'

# static-pie：没有 INTERP，但保留重定位表供自举使用
readelf -r ./app-static-pie | head`,
      },
    ],
    exercise: {
      title: "解释器链裁决器",
      brief:
        "给定一组文件的元信息与多个启动请求，按 execve 的真实检查顺序判断每个请求能否启动、失败原因是什么，并指出最终加载的解释器。",
      requirements: [
        "第一行整数 k，随后 k 行：path exists exec arch，其中 exists/exec 为 0 或 1，arch 为 native 或 foreign",
        "接着一行整数 q，随后 q 组：target kind arch 与单独的 interp 路径（- 表示没有 PT_INTERP）",
        "kind 取 static、static-pie、dynamic；每组按目标存在、可执行、架构、解释器的顺序检查，先失败先返回",
        "static 与 static-pie 不需要解释器，输出 interp: none 且 verdict: run direct",
        "失败输出 verdict: fail，reason 为 target-missing、target-not-executable、foreign-target、no-interp、missing、not-executable、wrong-arch 之一",
        "同名路径在表中出现多次时，以第一次出现为准",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

struct FileInfo {
    std::string path;
    bool exists = false;
    bool executable = false;
    bool foreign = false;
};

struct Query {
    std::string target;
    std::string kind;
    std::string targetArch;
    std::string interp;
};

int main() {
    int k = 0;
    if (!(std::cin >> k)) return 0;

    std::vector<FileInfo> files;
    for (int i = 0; i < k; ++i) {
        FileInfo info;
        std::string existsText, execText, archText;
        std::cin >> info.path >> existsText >> execText >> archText;
        // 待补全：把文本转成布尔值
        files.push_back(info);
    }

    int q = 0;
    std::cin >> q;
    std::vector<Query> queries(static_cast<std::size_t>(q));
    for (Query& query : queries) {
        std::cin >> query.target >> query.kind >> query.targetArch >> query.interp;
    }

    // 待补全：按顺序裁决每个请求并输出四行
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

namespace {

struct FileInfo {
    std::string path;
    bool exists = false;
    bool executable = false;
    bool foreign = false;
};

struct Query {
    std::string target;
    std::string kind;
    std::string targetArch;
    std::string interp;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    int k = 0;
    if (!(std::cin >> k)) return 0;

    std::vector<FileInfo> files;
    for (int i = 0; i < k; ++i) {
        FileInfo info;
        std::string existsText;
        std::string execText;
        std::string archText;
        std::cin >> info.path >> existsText >> execText >> archText;
        info.exists = existsText == "1";
        info.executable = execText == "1";
        info.foreign = archText == "foreign";
        files.push_back(info);
    }

    int q = 0;
    std::cin >> q;
    std::vector<Query> queries(static_cast<std::size_t>(q));
    for (Query& query : queries) {
        std::cin >> query.target >> query.kind >> query.targetArch >> query.interp;
    }

    auto find = [&files](const std::string& path) -> const FileInfo* {
        for (const FileInfo& info : files) {
            if (info.path == path) return &info;
        }
        return nullptr;
    };

    for (const Query& query : queries) {
        const bool wantsInterp = query.kind == "dynamic";
        std::string verdict;
        std::string reason;
        std::string shownInterp = "none";

        const FileInfo* targetInfo = find(query.target);
        if (targetInfo == nullptr || !targetInfo->exists) {
            reason = "target-missing";
        } else if (!targetInfo->executable) {
            reason = "target-not-executable";
        } else if (query.targetArch == "foreign") {
            reason = "foreign-target";
        } else if (!wantsInterp) {
            reason = "ok";
            verdict = "run direct";
        } else if (query.interp == "-") {
            reason = "no-interp";
        } else {
            shownInterp = query.interp;
            const FileInfo* info = find(query.interp);
            if (info == nullptr || !info->exists) {
                reason = "missing";
            } else if (!info->executable) {
                reason = "not-executable";
            } else if (info->foreign) {
                reason = "wrong-arch";
            } else {
                reason = "ok";
                verdict = "run " + query.interp;
            }
        }

        if (verdict.empty()) verdict = "fail";
        std::cout << "target: " << query.target << '\\n';
        std::cout << "interp: " << shownInterp << '\\n';
        std::cout << "verdict: " << verdict << '\\n';
        std::cout << "reason: " << reason << '\\n';
    }
    return 0;
}`,
      hint: "先查目标文件，再决定要不要查解释器；static 与 static-pie 直接判定 run direct，把 interp 显示成 none。失败原因用固定字符串，别把 errno 名字混进去。同名条目第一次命中即返回。",
      success: "你已经能把一次失败的 execve 拆成目标、架构、解释器三段来定位。下一节看 ld.so 接手之后改写了哪些内存。",
      tests: [
        {
          name: "动态成功与 static-pie 直连",
          stdin:
            "4\n/opt/app/bin/tool 1 1 native\n/lib64/ld-linux-x86-64.so.2 1 1 native\n/opt/app/lib/libfmt.so 1 1 native\n/opt/app/bin/static-tool 1 1 native\n2\n/opt/app/bin/tool dynamic native\n/lib64/ld-linux-x86-64.so.2\n/opt/app/bin/static-tool static-pie native\n/opt/phony-ld.so\n",
          expected:
            "target: /opt/app/bin/tool\ninterp: /lib64/ld-linux-x86-64.so.2\nverdict: run /lib64/ld-linux-x86-64.so.2\nreason: ok\ntarget: /opt/app/bin/static-tool\ninterp: none\nverdict: run direct\nreason: ok\n",
        },
        {
          name: "解释器缺失与无 PT_INTERP",
          stdin:
            "3\n./demo 1 1 native\n/opt/ld.so 0 0 native\n/usr/lib/ld.so 1 0 native\n2\n./demo dynamic native\n/opt/ld.so\n./demo dynamic native\n-\n",
          expected:
            "target: ./demo\ninterp: /opt/ld.so\nverdict: fail\nreason: missing\ntarget: ./demo\ninterp: none\nverdict: fail\nreason: no-interp\n",
        },
        {
          name: "权限不足与架构不符",
          stdin:
            "4\n./demo 1 1 native\n/opt/ld.so 1 0 native\n/lib/ld.so 1 1 foreign\n/lib64/ld-linux.so 1 1 native\n2\n./demo dynamic native\n/opt/ld.so\n./demo dynamic native\n/lib/ld.so\n",
          expected:
            "target: ./demo\ninterp: /opt/ld.so\nverdict: fail\nreason: not-executable\ntarget: ./demo\ninterp: /lib/ld.so\nverdict: fail\nreason: wrong-arch\n",
        },
        {
          name: "综合：三种目标错误优先于解释器",
          stdin:
            "5\n./tool 1 1 native\n/lib/ld.so 1 1 native\n/tmp/gone 0 0 native\n./bad 1 0 native\n/opt/foreign-ld.so 1 1 foreign\n3\n./tool dynamic native\n/lib/ld.so\n./gone dynamic native\n/lib/ld.so\n./bad static native\n/lib/ld.so\n",
          expected:
            "target: ./tool\ninterp: /lib/ld.so\nverdict: run /lib/ld.so\nreason: ok\ntarget: ./gone\ninterp: none\nverdict: fail\nreason: target-missing\ntarget: ./bad\ninterp: none\nverdict: fail\nreason: target-not-executable\n",
        },
        {
          name: "综合：重复条目、架构不符与 foreign 目标",
          stdin:
            "5\n./a 1 1 native\n./b 1 0 native\n./c 0 0 native\n/ld-first 1 0 native\n/ld-second 1 1 native\n4\n./a dynamic native\n/ld-first\n./b dynamic native\n/ld-first\n./c dynamic native\n/ld-second\n./a dynamic foreign\n/ld-second\n",
          expected:
            "target: ./a\ninterp: /ld-first\nverdict: fail\nreason: not-executable\ntarget: ./b\ninterp: none\nverdict: fail\nreason: target-not-executable\ntarget: ./c\ninterp: none\nverdict: fail\nreason: target-missing\ntarget: ./a\ninterp: none\nverdict: fail\nreason: foreign-target\n",
        },
      ],
    },
    quiz: [
      {
        q: "动态链接的可执行文件启动时，内核第一次把控制权交给用户态代码，执行的是哪里？",
        options: [
          "主程序的 main",
          "主程序的 _start",
          "PT_INTERP 指向的解释器入口",
          "libc 的 __libc_start_main",
        ],
        answer: 2,
        explanation:
          "内核先跳到解释器入口，由 ld.so 完成重定位与依赖加载，再跳到主程序的 e_entry（_start），之后才是 __libc_start_main 与 main。",
      },
      {
        q: "动态可执行文件的 PT_INTERP 指向的文件不存在，execve 返回哪个错误？",
        options: ["ENOENT", "EACCES", "ENOEXEC", "ELIBBAD"],
        answer: 0,
        explanation:
          "内核找不到解释器时返回 ENOENT，错误文本是 No such file or directory，很容易被误读成主程序不存在。EACCES 才是权限问题。",
      },
    ],
    interview: [
      {
        q: "static-pie 与动态 PIE 的本质区别是什么？",
        a: "两者都位置无关，但重定位的执行者不同。动态 PIE 带 PT_INTERP 与 DT_NEEDED，由 ld.so 完成重定位、加载依赖、跑初始化；static-pie 没有解释器也没有依赖，链接器插入的自重定位代码在启动时修正自己的 GOT 与指针，然后直接进 libc 初始化。代价是 static-pie 不能 dlopen，也无法共享 libc。",
      },
      {
        q: "容器里换基础镜像后，程序报 No such file or directory，如何定位？",
        a: "先区分是文件本身缺失还是解释器缺失。readelf -lW 看 PT_INTERP 路径，再到目标 rootfs 里确认该路径存在；glibc 与 musl 的解释器路径不同，交叉编译产物也可能指向构建机的路径。其次检查动态库依赖是否齐全，可以用解释器的 --list 选项或 ldd 在容器内验证。",
      },
    ],
  },
  {
    id: "loader-reloc",
    trackId: "systems",
    chapter: "L03 / 重定位",
    title: "重定位：把占位地址改成真实地址",
    subtitle: "RELATIVE、GLOB_DAT、JUMP_SLOT 与 RELRO，加载器在几毫秒里改写了哪些内存。",
    difficulty: 3,
    minutes: 28,
    tags: ["relocation", "GOT", "PLT", "RELRO", "lazy-binding"],
    objectives: [
      "说清重定位条目里的 offset、type、symbol、addend 各自参与哪一步计算",
      "区分 RELATIVE、GLOB_DAT、JUMP_SLOT 与 ABS64 的公式和写入位置",
      "解释 lazy binding、RELRO 与符号插入如何改变同一份重定位表的执行效果",
    ],
    concepts: [
      {
        type: "p",
        text: "链接器生成共享库或 PIE 时，并不知道模块最终会被放在哪个地址，于是所有跨模块的地址引用都不能写成常量。它留下两种东西：一个占位值，以及一条重定位条目，说明“运行时要在这个偏移处，按这个公式，用这个符号和加数算出一个新值写回去”。加载器拿到基址后逐条执行，整个动态链接的核心就是这张表。",
      },
      {
        type: "table",
        headers: ["类型", "公式", "写入位置", "典型用途"],
        rows: [
          ["R_X86_64_RELATIVE", "B + A", "任意数据槽", "指向本模块内部的指针、vtable"],
          ["R_X86_64_GLOB_DAT", "S + A", ".got 的数据槽", "全局变量地址"],
          ["R_X86_64_JUMP_SLOT", "S + A", ".got.plt 的函数槽", "外部函数调用"],
          ["R_X86_64_64", "S + A", "8 字节数据", "显式取符号地址"],
          ["R_X86_64_IRELATIVE", "resolver(B + A)", "函数指针槽", "ifunc 分派"],
        ],
      },
      {
        type: "code",
        title: "把重定位表读出来",
        code: `# 完整重定位表，注意 Offset、Type 与 Addend
readelf -rW ./app

# 典型片段：
# Offset          Info           Type            Sym. Value  Symbol + Addend
# 000000003fd8  000000000008 R_X86_64_RELATIVE                    401100
# 000000003fe0  000200000006 R_X86_64_GLOB_DAT 0000000000000000 puts + 0
# 000000003fe8  000300000007 R_X86_64_JUMP_SLOT 0000000000000000 printf + 0

# 只看 GOT 的最终布局
objdump -R ./app`,
      },
      {
        type: "p",
        text: "B 是模块的加载基址，S 是符号的运行时地址，A 是加数。RELATIVE 的公式 B+A 说明它只关心“相对于我自己的位置”，所以不需要查符号表；GLOB_DAT 与 JUMP_SLOT 的 S+A 说明它们必须先在全局符号表里解析出符号，再加上加数。PIE 里绝大多数重定位都是 RELATIVE，因为模块内部指针远多于跨模块引用；这也是为什么 PIE 的额外启动开销通常小到难以测量，却换来了整个地址空间的随机化。",
      },
      {
        type: "p",
        text: "函数调用走的是另一条链路。编译器不直接生成对共享库函数的直接调用，而是调用 PLT 桩；PLT 桩从 GOT 槽里取地址并跳转。默认的 lazy binding 让 GOT 槽初始指向“解析器桩”，第一次调用时才查符号表、写回真实地址，之后就是一次间接跳转。这让启动变快，但也意味着第一次调用可能触发加载器代码，实时性敏感的场景要提前绑定。",
      },
      {
        type: "code",
        title: "PLT 桩与 GOT 槽",
        code: `0000000000401040 <puts@plt>:
  401040: ff 25 12 2f 00 00   jmp    QWORD PTR [rip+0x2f12]  # 403f58
  401046: 68 00 00 00 00      push   0x0
  40104b: e9 e0 ff ff ff      jmp    401030 <_init+0x20>

# 首次调用：GOT 指向 push/jmp 桩，解析后写回真实地址
# 之后调用：GOT 直接指向 libc 的 puts，只剩一次间接跳转`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "用 LD_BIND_NOW 提前暴露绑定错误",
        text: "lazy binding 会把缺失符号的报错推迟到第一次调用，线上表现就是“跑了几小时突然 undefined symbol”。启动时加 LD_BIND_NOW=1，或链接时加 -z now，可以把这个错误提前到进程启动的第一秒，配合 LD_DEBUG=bindings 能直接看到每个符号绑定到了哪个库。",
      },
      {
        type: "p",
        text: "GOT 可写是 lazy binding 的前提，也成了攻击面。RELRO 把 .got 与 .init_array 等区间在重定位完成后 mprotect 成只读；部分 RELRO 只保护 .got，full RELRO（-z relro -z now）连 .got.plt 一起保护，代价是启动时要解析所有 JUMP_SLOT。检查一个二进制是否 full RELRO，看程序头里 GNU_RELRO 段是否覆盖到 .got.plt，以及动态段里有没有 BIND_NOW。",
      },
      {
        type: "p",
        text: "解析符号时还有符号插入（interposition）这层语义：默认情况下，可执行文件里的同名定义会覆盖共享库里的定义，甚至能覆盖 libc 的函数。GOT 里最终写入的是解析结果，而不是“这个库自己的实现”。-Bsymbolic 让库内引用优先绑定自身定义，能减少一次查找并避免被插入，但会改变语义，和进程里其他定义混用时可能出现两个状态不一致的副本。",
      },
      {
        type: "list",
        items: [
          "运行时 undefined symbol：先用 LD_DEBUG=bindings 确认是哪个库在找哪个符号",
          "检查 DT_NEEDED 是否包含提供该符号的库，链接顺序是否让 --as-needed 把它丢掉",
          "确认符号版本：需要 GLIBC_2.34 却跑在更老的 libc 上，报错会直接指向版本",
          "怀疑 RELRO 写入崩溃时，看崩溃是否发生在 .init_array 或第一次函数调用",
          "跨模块单例出现两份状态时，检查是否有 -Bsymbolic 或隐藏可见性造成重复定义",
        ],
      },
      {
        type: "code",
        title: "观察绑定到底发生在何时",
        code: `# 记录每一次符号绑定与库加载
LD_DEBUG=bindings,libs ./app 2>&1 | head -60

# 强制启动期绑定，复现 lazy 掩盖的问题
LD_BIND_NOW=1 ./app

# 检查加固项：RELRO 与 BIND_NOW
readelf -lW ./app | grep GNU_RELRO
readelf -dW ./app | grep -E 'BIND_NOW|FLAGS'`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "重定位写错位置是静默的数据损坏",
        text: "偏移算错、加数符号搞反，程序不会在加载时报错，而是某个全局指针指向错误位置，直到很久以后才在无关的函数里崩溃。调试这类问题时不要只看崩溃点，先怀疑最近变更过的链接参数、可见性与库版本。",
      },
      {
        type: "p",
        text: "重定位完成、依赖加载完毕之后，加载器还要按顺序执行每个模块的初始化代码。谁先构造、谁后构造，并不是链接命令行的顺序那么简单，下一节把依赖图摊开来看。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么 RELATIVE 不需要符号表" },
      {
        type: "p",
        text: "模块内部指针的语义是“从我这个模块的某个位置偏移若干字节”，加载时整个模块平移了 B，指针也要跟着平移 B，所以只需 B+A。它不关心符号最终解析到谁，也不参与插入，这也是 PIE 能做到“加载即可用”的原因。反过来，一旦一个内部指针被写成 GLOB_DAT，它就暴露在符号解析规则下，语义从“我这里的数据”变成“全局可见的那个符号”，这是可见性与链接选项最容易改错的地方。",
      },
      {
        type: "code",
        title: "用 -z now 把绑定提前",
        code: `# 默认：JUMP_SLOT 在首次调用时解析
clang++ -std=c++20 app.cpp -o app-lazy

# 立即绑定，并启用 full RELRO
clang++ -std=c++20 -Wl,-z,now -Wl,-z,relro app.cpp -o app-now

# 对比两者的动态段标志
readelf -dW app-lazy | grep FLAGS
readelf -dW app-now | grep FLAGS`,
      },
    ],
    exercise: {
      title: "重定位计算器",
      brief:
        "模拟加载器处理一张重定位表：给定基址、符号表与若干条重定位，按类型算出每个槽的最终值，并统计各类数量与无法解析的符号。",
      requirements: [
        "第一行 base nsym nreloc，数字接受十进制或 0x 前缀十六进制",
        "随后 nsym 行：name value，同名符号以第一次出现为准",
        "随后 nreloc 行：offset type symbol addend，type 为 RELATIVE、GLOB_DAT、JUMP_SLOT 或 ABS64",
        "每条输出一行：槽地址 <- 值，均为 0x 前缀小写十六进制；RELATIVE 忽略 symbol 与符号表，公式为 base+addend",
        "其余类型公式为 base+value+addend；符号不存在时输出 missing:name，并计入 missing",
        "最后输出 relative、glob-dat、jump-slot、abs64、missing 五项的计数",
      ],
      starter: `#include <cstdint>
#include <iostream>
#include <map>
#include <string>

int main() {
    std::string baseText, symCountText, relocCountText;
    if (!(std::cin >> baseText >> symCountText >> relocCountText)) return 0;
    const std::uint64_t base = std::stoull(baseText, nullptr, 0);
    const int symCount = std::stoi(symCountText);
    const int relocCount = std::stoi(relocCountText);

    std::map<std::string, std::uint64_t> symbols;
    for (int i = 0; i < symCount; ++i) {
        std::string name, valueText;
        std::cin >> name >> valueText;
        // 待补全：记录符号，重复时保留第一次
    }

    // 待补全：逐条处理重定位并输出
    return 0;
}`,
      solution: `#include <cstdint>
#include <iostream>
#include <map>
#include <string>

namespace {

void printHex(std::uint64_t value) {
    std::cout << "0x" << std::hex << value << std::dec;
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::string baseText;
    std::string symCountText;
    std::string relocCountText;
    if (!(std::cin >> baseText >> symCountText >> relocCountText)) return 0;
    const std::uint64_t base = std::stoull(baseText, nullptr, 0);
    const int symCount = std::stoi(symCountText);
    const int relocCount = std::stoi(relocCountText);

    std::map<std::string, std::uint64_t> symbols;
    for (int i = 0; i < symCount; ++i) {
        std::string name;
        std::string valueText;
        std::cin >> name >> valueText;
        symbols.emplace(name, std::stoull(valueText, nullptr, 0));
    }

    std::map<std::string, int> counts{{"relative", 0}, {"glob-dat", 0}, {"jump-slot", 0}, {"abs64", 0}};
    int missing = 0;

    for (int i = 0; i < relocCount; ++i) {
        std::string offsetText;
        std::string type;
        std::string symbol;
        std::string addendText;
        std::cin >> offsetText >> type >> symbol >> addendText;
        const std::uint64_t offset = std::stoull(offsetText, nullptr, 0);
        const std::uint64_t addend = std::stoull(addendText, nullptr, 0);

        printHex(base + offset);
        std::cout << " <- ";

        if (type == "RELATIVE") {
            ++counts["relative"];
            printHex(base + addend);
        } else {
            const char* label = nullptr;
            if (type == "GLOB_DAT") label = "glob-dat";
            else if (type == "JUMP_SLOT") label = "jump-slot";
            else if (type == "ABS64") label = "abs64";
            if (label != nullptr) ++counts[label];

            const auto it = symbols.find(symbol);
            if (it == symbols.end()) {
                ++missing;
                std::cout << "missing:" << symbol;
            } else {
                printHex(base + it->second + addend);
            }
        }
        std::cout << '\\n';
    }

    for (const char* key : {"relative", "glob-dat", "jump-slot", "abs64"}) {
        std::cout << key << ": " << counts[key] << '\\n';
    }
    std::cout << "missing: " << missing << '\\n';
    return 0;
}`,
      hint: "先打印槽地址 base+offset，再分类型算值。RELATIVE 完全不查符号表；其余三种查不到符号就输出 missing:名字并计数。addend 允许负数，用无符号 64 位承接即可得到补码结果。",
      success: "你已经亲手执行了一遍加载器的重定位循环。下一节看这些模块的初始化代码按什么顺序执行。",
      tests: [
        {
          name: "非 PIE 的四类重定位",
          stdin:
            "0x0 3 5\nadd 0x401100\nmain 0x401000\nputs 0x401030\n0x3fd8 RELATIVE - 0x401100\n0x3fe0 JUMP_SLOT puts 0\n0x3fe8 GLOB_DAT add 0\n0x3ff0 ABS64 main -8\n0x3ff8 GLOB_DAT printf 0\n",
          expected:
            "0x3fd8 <- 0x401100\n0x3fe0 <- 0x401030\n0x3fe8 <- 0x401100\n0x3ff0 <- 0x400ff8\n0x3ff8 <- missing:printf\nrelative: 1\nglob-dat: 2\njump-slot: 1\nabs64: 1\nmissing: 1\n",
        },
        {
          name: "PIE 基址与负加数",
          stdin:
            "0x555555554000 2 3\ncounter 0x4040\nhelper 0x4060\n0x3fc0 RELATIVE - 0x0\n0x3fc8 RELATIVE - 0x30\n0x3fd0 JUMP_SLOT helper -16\n",
          expected:
            "0x555555557fc0 <- 0x555555554000\n0x555555557fc8 <- 0x555555554030\n0x555555557fd0 <- 0x555555558050\nrelative: 2\nglob-dat: 0\njump-slot: 1\nabs64: 0\nmissing: 0\n",
        },
        {
          name: "零基址与小偏移",
          stdin:
            "0x1000 1 2\nonly 0x20\n0x8 RELATIVE - 0x40\n0x10 GLOB_DAT only 0x0\n",
          expected:
            "0x1008 <- 0x1040\n0x1010 <- 0x1020\nrelative: 1\nglob-dat: 1\njump-slot: 0\nabs64: 0\nmissing: 0\n",
        },
        {
          name: "综合：重复符号、零值符号与缺失引用",
          stdin:
            "0x0 4 6\nalpha 0x401200\nalpha 0x999999\nbeta 0x401300\ngamma 0x0\n0x3000 GLOB_DAT alpha 0\n0x3008 ABS64 beta 0x10\n0x3010 ABS64 alpha 4\n0x3018 JUMP_SLOT gamma 0\n0x3020 JUMP_SLOT delta 0\n0x3028 RELATIVE - 0x0\n",
          expected:
            "0x3000 <- 0x401200\n0x3008 <- 0x401310\n0x3010 <- 0x401204\n0x3018 <- 0x0\n0x3020 <- missing:delta\n0x3028 <- 0x0\nrelative: 1\nglob-dat: 1\njump-slot: 2\nabs64: 2\nmissing: 1\n",
        },
        {
          name: "综合：高位基址与负十六进制加数",
          stdin:
            "0x7f001000 2 4\na 0x100\nb 0x200\n0x40 JUMP_SLOT b -0x10\n0x48 GLOB_DAT a 0x8\n0x50 RELATIVE - 0x1000\n0x58 ABS64 a 0x0\n",
          expected:
            "0x7f001040 <- 0x7f0011f0\n0x7f001048 <- 0x7f001108\n0x7f001050 <- 0x7f002000\n0x7f001058 <- 0x7f001100\nrelative: 1\nglob-dat: 1\njump-slot: 1\nabs64: 1\nmissing: 0\n",
        },
      ],
    },
    quiz: [
      {
        q: "R_X86_64_RELATIVE 的计算公式是什么？",
        options: ["S + A", "B + A", "B + S + A", "GOT(B) + A"],
        answer: 1,
        explanation:
          "RELATIVE 只描述“相对本模块基址的偏移”，不需要符号解析，因此是 B+A；S 是符号地址，只有 GLOB_DAT、JUMP_SLOT、ABS64 这类才需要它。",
      },
      {
        q: "默认 lazy binding 下，一个函数第一次被调用之前，它的 JUMP_SLOT 槽指向哪里？",
        options: [
          "真实函数地址",
          "PLT 里的解析器桩，解析完成后被改写",
          "空指针 0",
          "解释器入口",
        ],
        answer: 1,
        explanation:
          "GOT 槽初始指向 PLT 的 push/jmp 解析桩，第一次调用时才解析符号并把真实地址写回槽里；之后调用直接走 GOT。",
      },
    ],
    interview: [
      {
        q: "full RELRO 的代价是什么？",
        a: "full RELRO 要求在启动时解析所有 JUMP_SLOT（等价于 -z now），再把整个 GOT 连同 .got.plt 一起设为只读，因此牺牲了惰性绑定的启动优势，换来 GOT 不可写、难以被覆写劫持。对启动时间敏感、依赖大量库的程序，这部分开销可以测量到；对长期运行的服务，收益通常大于成本。",
      },
      {
        q: "-Bsymbolic 与 -fno-plt 分别改变了什么？",
        a: "-Bsymbolic 让共享库内部的引用优先绑定自身定义，不再走全局符号插入，减少查找并让状态一致，但可能与进程内其他同名定义产生两个副本，破坏单例与类型假设。-fno-plt 让调用方通过 GOT 间接调用，省掉 PLT 桩与一次跳转，同时把绑定时机与 GOT 写入行为暴露给调用方，需要配合 RELRO 评估。",
      },
    ],
  },
  {
    id: "loader-init",
    trackId: "systems",
    chapter: "L04 / 初始化顺序",
    title: "初始化顺序：依赖拓扑决定谁先跑",
    subtitle: "ld.so 按 DT_NEEDED 深度优先加载、后序初始化，环与孤立节点如何收场。",
    difficulty: 2,
    minutes: 22,
    tags: ["DT_NEEDED", "init-order", "topological-sort", "DFS", "dlopen"],
    objectives: [
      "区分加载顺序与初始化顺序，并说清后序遍历为什么满足依赖优先",
      "按 DT_NEEDED 的声明顺序推出某个程序的 init 日志",
      "处理依赖环、重复边与未被引用的库，并解释 dlopen 的引用计数",
    ],
    concepts: [
      {
        type: "p",
        text: "进程启动时，ld.so 先做“加载”：把主程序与 DT_NEEDED 递归列出的共享库映射进地址空间，并在映射每个对象时完成它的重定位。等所有对象就绪，才做“初始化”：按依赖关系依次执行每个模块的 .init_array。加载顺序是遍历的访问顺序，初始化顺序是遍历的后序，两者不是一回事；日志里先被 mmap 的库，未必先执行构造函数。",
      },
      {
        type: "p",
        text: "DT_NEEDED 的顺序就是链接命令行里库出现的顺序，ld.so 按这个顺序深度优先展开。一个库的所有依赖都初始化完成之后，它自己才初始化，因此后序序列天然满足“被依赖者先于依赖者”。同一层里谁先谁后取决于 DT_NEEDED 的排列，这也是为什么调整链接顺序能改变构造日志，却不应被当成可靠的初始化手段。",
      },
      {
        type: "code",
        title: "看清加载与初始化两条时间线",
        code: `# libs 显示加载与查找，init 显示构造函数调用
LD_DEBUG=libs,init ./app 2>&1 | head -60

# 只看初始化调用顺序
LD_DEBUG=init ./app 2>&1 | grep calling

# 查看一个库依赖了谁，顺序即 DT_NEEDED 顺序
readelf -dW ./app | grep NEEDED`,
      },
      {
        type: "table",
        headers: ["阶段", "动作", "顺序来源"],
        rows: [
          ["加载", "映射主程序与依赖闭包", "DT_NEEDED 深度优先"],
          ["重定位", "修正 GOT 与数据指针", "按模块逐个处理"],
          ["依赖初始化", "执行被依赖库的 .init_array", "后序，依赖先行"],
          ["自身初始化", "执行本模块的 .init_array", "后序的最后一步"],
          ["main", "进入用户入口", "全部初始化完成后"],
        ],
      },
      {
        type: "p",
        text: "依赖图里出现环时，ld.so 不会死循环：它在遍历时记录状态，遇到仍在栈上的节点就跳过这条回边。代价是环上模块的初始化顺序不再由依赖关系决定，而由遍历起点与边顺序决定，属于“能跑但不可推理”的灰色地带。工程上应通过拆分公共依赖或引入显式 init 函数消除环，而不是依赖加载器的宽容。",
      },
      {
        type: "p",
        text: "dlopen 把同一套规则搬到运行期。加载一个库时，ld.so 会先加载并初始化它的依赖（若尚未加载），再执行它自己的初始化；dlclose 在引用计数归零时按注册的逆序执行析构。注意引用计数是进程级的：另一个库也依赖它时，dlclose 只是减计数，析构不会发生。插件系统要靠这套计数判断真正的卸载时机。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "需要顺序就把它写成显式依赖",
        text: "与其赌链接顺序，不如让两个库之间真的存在符号引用，或把初始化收敛到一个显式的 init 函数里按依赖调用。构造函数只做不依赖他人的准备，把需要协作的部分交给 main，顺序问题就从“链接器的心情”变成“代码里的调用图”。",
      },
      {
        type: "p",
        text: "链接器的 --as-needed 会改变这张图：只有真正被引用的库才写进 DT_NEEDED。日志里少了一个库，可能不是它没被链接，而是它的符号一个都没用到。反过来说，为了让某个库的构造函数执行而强行引用它的符号，是一种脆弱但常见的做法，升级链接器或调整代码就可能失效。",
      },
      {
        type: "list",
        items: [
          "用 readelf -d 确认 DT_NEEDED 的顺序，与日志中的加载顺序对照",
          "用 LD_DEBUG=init 找到第一个执行构造函数的库，确认它没有依赖",
          "检查是否因为 --as-needed 丢掉了本以为会初始化的库",
          "遇到环时先画出依赖图，找出可以下沉的公共依赖",
          "插件卸载前先停线程、调显式 shutdown，再依赖 dlclose 的计数",
        ],
      },
      {
        type: "p",
        text: "静态库不参与动态初始化顺序：被链接进来的目标文件在同一个映像里，构造函数仍然按 .init_array 的拼接顺序执行，跨翻译单元依旧未定义。也就是说，把动态库改成静态库并不会消除静态初始化顺序问题，只是把问题从加载器搬回了链接器。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "互相依赖的库没有安全顺序",
        text: "两个库互相引用时，无论怎么排，总有一方在对方尚未初始化时运行。加载器只能保证“不成环的部分”有序，环内的顺序不是契约。把共享状态抽到第三个库，或改成运行期显式注册，才是可维护的解法。",
      },
      {
        type: "p",
        text: "初始化完成之后，程序进入 main，但链接的故事还没有结束：同一个符号可能在不同版本之间共存，运行时要决定绑定哪一代实现。下一节看符号版本。",
      },
    ],
    deepDive: [
      { type: "h", text: "后序为什么等于依赖优先" },
      {
        type: "p",
        text: "把依赖图看成有向边“使用者指向被依赖者”。深度优先遍历时，一个节点只有在所有子节点都完成之后才被加入结果，因此任何一条边 u 指向 v 都满足 v 在结果中位于 u 之前——这正是拓扑序的定义。遇到回边说明图不是 DAG，后序仍然是一个合法序列，但不再满足所有边，加载器只能保证不崩溃，不能保证语义。",
      },
      {
        type: "code",
        title: "用日志验证后序",
        code: `LD_DEBUG=init ./app 2>&1 | grep -E 'calling init|initialize program'

# 输出中的顺序应当是依赖在前、使用者在后
# 若最前面的库仍出现在别人之后，检查是否有环或引用计数未归零`,
      },
    ],
    exercise: {
      title: "初始化顺序推导器",
      brief:
        "给定依赖图与根模块，按 DT_NEEDED 的声明顺序做深度优先遍历，输出加载序列、初始化序列、是否存在环，以及没有被引用到的库。",
      requirements: [
        "第一行 n m，随后一行根模块名，再随后 n 行库名",
        "随后 m 行 parent child，表示 parent 的 DT_NEEDED 中按顺序包含 child",
        "从根开始深度优先：首次进入时记录到 load，所有子节点处理完后记录到 init",
        "child 仍在当前递归栈上时视为回边，标记存在环并跳过该边；已完成的节点不重复处理",
        "输出四行：load、init、cycle、unused；列表为空时写 none，名字之间用单个空格分隔",
        "unused 按声明顺序列出从未被访问到的库",
      ],
      starter: `#include <functional>
#include <iostream>
#include <map>
#include <string>
#include <vector>

int main() {
    int n = 0;
    int m = 0;
    if (!(std::cin >> n >> m)) return 0;
    std::string root;
    std::cin >> root;

    std::vector<std::string> declared(static_cast<std::size_t>(n));
    for (std::string& name : declared) std::cin >> name;

    std::map<std::string, std::vector<std::string>> needs;
    for (int i = 0; i < m; ++i) {
        std::string parent, child;
        std::cin >> parent >> child;
        needs[parent].push_back(child);
    }

    // 待补全：深度优先遍历，维护状态、加载序列、初始化序列与环标记
    return 0;
}`,
      solution: `#include <functional>
#include <iostream>
#include <map>
#include <string>
#include <vector>

int main() {
    std::ios::sync_with_stdio(false);
    int n = 0;
    int m = 0;
    if (!(std::cin >> n >> m)) return 0;
    std::string root;
    std::cin >> root;

    std::vector<std::string> declared(static_cast<std::size_t>(n));
    for (std::string& name : declared) std::cin >> name;

    std::map<std::string, std::vector<std::string>> needs;
    for (int i = 0; i < m; ++i) {
        std::string parent;
        std::string child;
        std::cin >> parent >> child;
        needs[parent].push_back(child);
    }

    std::map<std::string, int> state;
    std::vector<std::string> loadOrder;
    std::vector<std::string> initOrder;
    bool cycle = false;

    std::function<void(const std::string&)> visit = [&](const std::string& node) {
        state[node] = 1;
        loadOrder.push_back(node);
        for (const std::string& child : needs[node]) {
            if (state[child] == 1) {
                cycle = true;
            } else if (state[child] != 2) {
                visit(child);
            }
        }
        state[node] = 2;
        initOrder.push_back(node);
    };
    visit(root);

    auto printList = [](const char* label, const std::vector<std::string>& items) {
        std::cout << label << ':';
        if (items.empty()) std::cout << " none";
        for (const std::string& item : items) std::cout << ' ' << item;
        std::cout << '\\n';
    };
    printList("load", loadOrder);
    printList("init", initOrder);
    std::cout << "cycle: " << (cycle ? "yes" : "no") << '\\n';

    std::vector<std::string> unused;
    for (const std::string& name : declared) {
        if (state[name] != 2) unused.push_back(name);
    }
    printList("unused", unused);
    return 0;
}`,
      hint: "状态用三值：未访问、在栈上、已完成。进入节点时置 1 并写入 load；子节点状态为 1 说明有环，置标记后跳过；状态不为 2 就递归；退出前置 2 并写入 init。unused 遍历声明列表，状态不是 2 的全部收进来。",
      success: "你已经能把一组 DT_NEEDED 还原成真实的构造日志。下一节处理另一类共存问题：同名符号的不同版本。",
      tests: [
        {
          name: "链式依赖与菱形依赖",
          stdin:
            "5 4\napp\napp libui libfmt libc libm\napp libui\napp libc\nlibui libfmt\nlibc libm\n",
          expected:
            "load: app libui libfmt libc libm\ninit: libfmt libui libm libc app\ncycle: no\nunused: none\n",
        },
        {
          name: "共享依赖只初始化一次",
          stdin:
            "6 6\napp\napp core math io plugin orphan\napp core\napp plugin\nplugin core\ncore math\nmath io\napp io\n",
          expected:
            "load: app core math io plugin\ninit: io math core plugin app\ncycle: no\nunused: orphan\n",
        },
        {
          name: "回边成环",
          stdin:
            "4 4\napp\napp base plug orphan\napp base\napp plug\nplug base\nbase app\n",
          expected:
            "load: app base plug\ninit: base plug app\ncycle: yes\nunused: orphan\n",
        },
        {
          name: "综合：环、重复边与孤立库",
          stdin:
            "7 8\napp\napp net db cache worker timer unused\napp net\napp db\nnet db\ndb cache\ncache net\nworker timer\napp worker\napp net\n",
          expected:
            "load: app net db cache worker timer\ninit: cache db net timer worker app\ncycle: yes\nunused: unused\n",
        },
        {
          name: "综合：单节点无依赖",
          stdin: "1 0\nsolo\nsolo\n",
          expected: "load: solo\ninit: solo\ncycle: no\nunused: none\n",
        },
      ],
    },
    quiz: [
      {
        q: "依赖图上的初始化顺序对应哪种遍历结果？",
        options: [
          "与加载顺序完全一致",
          "依赖先于使用者的后序（拓扑序）",
          "按库名字典序",
          "由内核随机决定",
        ],
        answer: 1,
        explanation:
          "加载是访问顺序，初始化必须在所有依赖完成之后，因此是深度优先的后序，也就是依赖图上的拓扑序。",
      },
      {
        q: "dlopen 一个尚未加载的库时，它的依赖在什么时候初始化？",
        options: [
          "首次调用该库函数时",
          "dlopen 返回之前",
          "进程退出时",
          "永不初始化",
        ],
        answer: 1,
        explanation:
          "dlopen 返回前会先加载并初始化尚未加载的依赖，再执行该库自己的初始化；引用计数归零时才在 dlclose 中逆序析构。",
      },
    ],
    interview: [
      {
        q: "为什么加载顺序与初始化顺序不一致？",
        a: "加载只需要把依赖闭包映射进地址空间并完成重定位，按 DT_NEEDED 深度优先访问即可；初始化必须保证被依赖者先完成，所以只能在所有子节点处理完之后再处理自己，也就是后序。两者共用同一次遍历，但记录时机不同，日志里看起来就像两份不同的顺序。",
      },
      {
        q: "--as-needed 如何影响初始化日志？",
        a: "未真正引用符号的库不会写进 DT_NEEDED，因此既不加载也不执行构造函数，日志里会消失。它可能让某个“靠链接顺序保证的初始化”悄悄失效，也可能让依赖环少一条边。排查初始化顺序问题时，先确认日志里的库集合与预期一致，再看顺序。",
      },
    ],
  },
  {
    id: "symbol-version",
    trackId: "systems",
    chapter: "L05 / 符号版本",
    title: "符号版本：同名的两代接口如何共存",
    subtitle: "name@@VERSION 与 name@VERSION：旧二进制为什么还能绑定到旧实现。",
    difficulty: 3,
    minutes: 26,
    tags: ["symbol-versioning", "GLIBC", "DT_VERNEED", "dlvsym", "ABI"],
    objectives: [
      "说清 name@@VERSION 与 name@VERSION 的差别，以及默认版本给谁用",
      "解释链接期记录、运行期按名字加版本查找的完整链路",
      "用版本脚本或 inline namespace 设计可演进的 ABI，并避免删掉旧版本",
    ],
    concepts: [
      {
        type: "p",
        text: "同一个库可能需要在不同年代提供语义不同的同名函数。glibc 的 memcpy 就有 GLIBC_2.2.5 与 GLIBC_2.14 两个版本：前者兼容老 ABI，后者用上了更新的实现约定。如果只靠符号名区分，老二进制升级系统后就会绑定到新实现，行为可能变化；符号版本让“名字 + 版本”共同构成查找键，新旧实现可以并存。",
      },
      {
        type: "table",
        headers: ["记号或机制", "含义", "出现在哪里"],
        rows: [
          ["name@@VERSION", "默认版本，新链接默认绑定它", "objdump -T、nm -D"],
          ["name@VERSION", "非默认版本，只有显式要求才绑定", "版本脚本、.symver 指令"],
          [".symver", "汇编层指令，把实现绑定到指定版本名", "C 源文件中的 __asm__"],
          ["版本脚本", "链接时声明哪些符号属于哪个版本节点", "链接器的 --version-script"],
          ["DT_VERNEED", "本模块需要哪些名字加版本", "动态段"],
          ["dlvsym", "运行期按名字加版本取地址", "libdl"],
        ],
      },
      {
        type: "code",
        title: "同一个名字，两代实现",
        code: `objdump -T /lib/x86_64-linux-gnu/libc.so.6 | grep -E 'memcpy|pthread_create'

# 输出（节选）：
# 00000000000a2c60 g    DF .text  0000000000000010  GLIBC_2.14  memcpy
# 0000000000089d10 g    DF .text  0000000000000010 (GLIBC_2.2.5) memcpy
# 0000000000099b60 g    DF .text  0000000000000000  GLIBC_2.34  pthread_create

# 括号表示非默认版本；没有括号的是默认版本`,
      },
      {
        type: "p",
        text: "链接器在生成可执行文件时，会把它引用到的每个外部符号连同版本写进 DT_VERNEED。运行期 ld.so 解析符号时，先按名字找到候选，再按版本号筛选；如果需要的版本在库里不存在，进程会在启动阶段直接失败，错误信息形如 version GLIBC_2.34 not found。这就是“在新系统上编译、在旧系统上运行”最常见的崩溃方式之一。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "version not found 说明需求比系统新",
        text: "报错指向的是一个版本节点，而不是某个函数。它表示二进制在更新 glibc 的机器上链接，却要在更老的机器上运行。解决办法是在目标最低版本的环境里构建，或用容器固定构建镜像，而不是在运行机器上手工拷贝 libc。",
      },
      {
        type: "p",
        text: "库作者用版本脚本给符号分组，再用 .symver 把不同实现绑定到不同版本。新实现通常同时提供默认版本与旧版本，旧版本内部转调新实现；这样老二进制继续工作，新链接拿到新语义。版本节点一旦发布就应视为冻结，后续只能新增节点，不能把旧节点里的符号搬走或删除。",
      },
      {
        type: "code",
        title: "版本脚本与 .symver 的配合",
        code: `# 版本脚本：声明节点与归属
MYLIB_1.0 {
    global: compute_v1; init_state;
    local: *;
};
MYLIB_2.0 {
    global: compute_v2;
} MYLIB_1.0;

# C 源码：把实现绑定到指定版本
__asm__(".symver compute_v1,compute@MYLIB_1.0");
__asm__(".symver compute_v2,compute@@MYLIB_2.0");`,
      },
      {
        type: "p",
        text: "默认版本的切换是一次 ABI 决策。把 @@ 从旧实现移到新实现，意味着所有重新链接的程序都会拿到新语义，而已编译好的程序仍按 DT_VERNEED 里的旧版本绑定。真正危险的是“新实现悄悄改变行为却不升版本号”，这时老程序也会被影响，版本机制完全失效。",
      },
      {
        type: "list",
        items: [
          "用 objdump -T 看默认版本与非默认版本，括号是重要线索",
          "用 readelf -V 看 DT_VERNEED 与 DT_VERDEF 的完整依赖",
          "用 nm -D --with-symbol-versions 快速列出带版本的动态符号",
          "排查启动失败时，先确认报错版本是否高于目标系统的 libc",
          "设计新库时先规划版本节点，避免发布后才发现无法兼容",
        ],
      },
      {
        type: "p",
        text: "C++ 还有一条平行的路：inline namespace。把类型与函数放进 inline namespace v2，符号名里就带上了 v2 前缀，不同版本的类型在链接层就是不同的名字。它由编译器在名字修饰阶段完成，不需要 ELF 版本机制，适合头文件与模板密集的库；代价是 ABI 标签会泄漏到类型名里，跨版本传递对象需要显式转换或类型擦除。",
      },
      {
        type: "code",
        title: "inline namespace 做 ABI 标签",
        code: `namespace mylib {
inline namespace v2 {

struct Buffer {
    int size;
};

int compute(const Buffer& buffer);

}  // namespace v2
}  // namespace mylib

// 符号名里包含 v2；旧版本可以同时存在 v1，调用方按需选择`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "已发布的版本节点不能删",
        text: "删除旧版本符号，等于让所有按旧版本链接的二进制在启动时失败。哪怕旧实现只是转发，也要保留符号与版本节点；等到确认没有二进制依赖它，再通过新的主版本号一次性清理。",
      },
      {
        type: "p",
        text: "符号能按版本共存之后，下一个问题是：运行期到底去哪些目录找这些库。最后一节把搜索路径的优先级和陷阱一次讲清。",
      },
    ],
    deepDive: [
      { type: "h", text: "运行期查找到底比了什么" },
      {
        type: "p",
        text: "ld.so 的查找键是符号名加上版本索引，而不是简单的字符串。它先在对象的动态符号表里按哈希找到同名候选，再用版本索引过滤：默认版本与指定版本都可能命中，但必须与 DT_VERNEED 中的需求一致。弱符号、可执行文件覆盖、LD_PRELOAD 都会参与候选排序，版本只是其中一层过滤。",
      },
      {
        type: "code",
        title: "读版本需求与定义",
        code: `readelf -V ./app

# 节选：
# Version needs section '.gnu.version_r' contains 2 entries:
#  0x0010: Version: 1  File: libc.so.6  Cnt: 3
#  0x0020:   Name: GLIBC_2.2.5  Flags: none  Version: 3
#  0x0028:   Name: GLIBC_2.34   Flags: none  Version: 5

# 版本定义在库一侧
readelf -V /lib/x86_64-linux-gnu/libc.so.6 | head -30`,
      },
    ],
    exercise: {
      title: "符号版本绑定器",
      brief:
        "模拟动态加载器的符号查找：给定一组带版本的符号定义与若干引用，按精确版本或默认版本的规则决定每条引用绑定到哪个实现，并统计成功与失败。",
      requirements: [
        "第一行整数 ndef，随后 ndef 行：name version isDefault，isDefault 为 0 或 1，1 表示 @@ 默认版本",
        "接着一行整数 nref，随后 nref 行：name version，version 为 * 表示引用未指定版本",
        "指定版本的引用必须精确匹配同名同版本的定义，匹配不到就是 unresolved，即使同名存在其他版本",
        "引用为 * 时优先选默认版本；没有默认版本则选版本字符串字典序最小的那个",
        "每条输出 name@version -> name@@version 或 name@version -> unresolved，随后输出 resolved 与 unresolved 两行计数",
        "同名同版本定义重复时，以第一次出现为准",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

struct Definition {
    std::string name;
    std::string version;
    bool isDefault = false;
};

struct Reference {
    std::string name;
    std::string version;
};

int main() {
    int defCount = 0;
    if (!(std::cin >> defCount)) return 0;

    std::vector<Definition> definitions;
    for (int i = 0; i < defCount; ++i) {
        Definition def;
        std::string defaultText;
        std::cin >> def.name >> def.version >> defaultText;
        // 待补全：记录定义与默认标记
        definitions.push_back(def);
    }

    int refCount = 0;
    std::cin >> refCount;
    std::vector<Reference> references(static_cast<std::size_t>(refCount));
    for (Reference& ref : references) std::cin >> ref.name >> ref.version;

    // 待补全：逐条绑定并输出结果
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

namespace {

struct Definition {
    std::string name;
    std::string version;
    bool isDefault = false;
};

struct Reference {
    std::string name;
    std::string version;
};

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    int defCount = 0;
    if (!(std::cin >> defCount)) return 0;

    std::vector<Definition> definitions;
    for (int i = 0; i < defCount; ++i) {
        Definition def;
        std::string defaultText;
        std::cin >> def.name >> def.version >> defaultText;
        def.isDefault = defaultText == "1";
        definitions.push_back(def);
    }

    int refCount = 0;
    std::cin >> refCount;
    std::vector<Reference> references(static_cast<std::size_t>(refCount));
    for (Reference& ref : references) std::cin >> ref.name >> ref.version;

    int resolved = 0;
    int unresolved = 0;

    for (const Reference& ref : references) {
        const Definition* picked = nullptr;
        if (ref.version != "*") {
            for (const Definition& def : definitions) {
                if (def.name == ref.name && def.version == ref.version) {
                    picked = &def;
                    break;
                }
            }
        } else {
            for (const Definition& def : definitions) {
                if (def.name == ref.name && def.isDefault) {
                    picked = &def;
                    break;
                }
            }
            if (picked == nullptr) {
                for (const Definition& def : definitions) {
                    if (def.name != ref.name) continue;
                    if (picked == nullptr || def.version < picked->version) picked = &def;
                }
            }
        }

        std::cout << ref.name << '@' << ref.version << " -> ";
        if (picked == nullptr) {
            std::cout << "unresolved\\n";
            ++unresolved;
        } else {
            std::cout << picked->name << '@' << '@' << picked->version << '\\n';
            ++resolved;
        }
    }

    std::cout << "resolved: " << resolved << '\\n';
    std::cout << "unresolved: " << unresolved << '\\n';
    return 0;
}`,
      hint: "精确版本只比 name 与 version 是否同时相等；通配引用先找 isDefault 为真的定义，找不到再在全部同名定义里挑版本字符串最小者。注意输出里有两个 @ 连写，表示默认版本的写法。",
      success: "你现在能解释旧二进制为什么能在新系统上继续绑定旧实现，也能读懂启动时那行 version not found。最后一节解决库到底从哪个目录来的问题。",
      tests: [
        {
          name: "旧版本引用与默认版本",
          stdin:
            "3\nmemcpy GLIBC_2.14 1\nmemcpy GLIBC_2.2.5 0\nmalloc GLIBC_2.2.5 1\n4\nmemcpy GLIBC_2.2.5\nmemcpy GLIBC_2.14\nmemcpy *\nmalloc GLIBC_2.2.5\n",
          expected:
            "memcpy@GLIBC_2.2.5 -> memcpy@@GLIBC_2.2.5\nmemcpy@GLIBC_2.14 -> memcpy@@GLIBC_2.14\nmemcpy@* -> memcpy@@GLIBC_2.14\nmalloc@GLIBC_2.2.5 -> malloc@@GLIBC_2.2.5\nresolved: 4\nunresolved: 0\n",
        },
        {
          name: "版本不存在时精确匹配失败",
          stdin:
            "2\npthread_create GLIBC_2.34 1\npthread_create GLIBC_2.2.5 0\n3\npthread_create GLIBC_2.0\npthread_create GLIBC_2.34\npthread_create GLIBC_2.2.5\n",
          expected:
            "pthread_create@GLIBC_2.0 -> unresolved\npthread_create@GLIBC_2.34 -> pthread_create@@GLIBC_2.34\npthread_create@GLIBC_2.2.5 -> pthread_create@@GLIBC_2.2.5\nresolved: 2\nunresolved: 1\n",
        },
        {
          name: "没有默认版本时取字典序最小",
          stdin:
            "2\nclock_gettime GLIBC_2.17 0\nclock_gettime GLIBC_2.3.2 0\n3\nclock_gettime *\nclock_gettime GLIBC_2.3.2\ngetrandom *\n",
          expected:
            "clock_gettime@* -> clock_gettime@@GLIBC_2.17\nclock_gettime@GLIBC_2.3.2 -> clock_gettime@@GLIBC_2.3.2\ngetrandom@* -> unresolved\nresolved: 2\nunresolved: 1\n",
        },
        {
          name: "综合：多名字、多版本与未知符号",
          stdin:
            "5\nmemcpy GLIBC_2.14 1\nmemcpy GLIBC_2.2.5 0\npthread_create GLIBC_2.34 1\npthread_create GLIBC_2.2.5 0\n__libc_start_main GLIBC_2.34 1\n6\nmemcpy GLIBC_2.14\nmemcpy GLIBC_2.2.5\nmemcpy *\npthread_create *\npthread_create GLIBC_2.2.5\nold_api GLIBC_2.0\n",
          expected:
            "memcpy@GLIBC_2.14 -> memcpy@@GLIBC_2.14\nmemcpy@GLIBC_2.2.5 -> memcpy@@GLIBC_2.2.5\nmemcpy@* -> memcpy@@GLIBC_2.14\npthread_create@* -> pthread_create@@GLIBC_2.34\npthread_create@GLIBC_2.2.5 -> pthread_create@@GLIBC_2.2.5\nold_api@GLIBC_2.0 -> unresolved\nresolved: 5\nunresolved: 1\n",
        },
        {
          name: "综合：默认版本优先于更高版本号",
          stdin:
            "4\ngetrandom GLIBC_2.25 1\nstatx GLIBC_2.28 1\nstatx GLIBC_2.33 0\nopen GLIBC_2.2.5 0\n5\ngetrandom *\nstatx *\nstatx GLIBC_2.33\nopen GLIBC_2.33\nopen *\n",
          expected:
            "getrandom@* -> getrandom@@GLIBC_2.25\nstatx@* -> statx@@GLIBC_2.28\nstatx@GLIBC_2.33 -> statx@@GLIBC_2.33\nopen@GLIBC_2.33 -> unresolved\nopen@* -> open@@GLIBC_2.2.5\nresolved: 4\nunresolved: 1\n",
        },
      ],
    },
    quiz: [
      {
        q: "objdump -T 输出中 memcpy@@GLIBC_2.14 的双 @ 表示什么？",
        options: [
          "该符号已弃用",
          "它是默认版本，重新链接时优先绑定",
          "它是弱符号",
          "它是非默认版本，只能显式引用",
        ],
        answer: 1,
        explanation:
          "双 @ 是默认版本，新链接默认绑定它；单 @ 才是非默认版本，只在引用显式要求该版本时使用。",
      },
      {
        q: "旧二进制需要 memcpy@GLIBC_2.2.5，而新系统只提供 @@GLIBC_2.14 与更新的默认版本，会发生什么？",
        options: [
          "自动绑定到新版本并继续运行",
          "启动时报 version GLIBC_2.2.5 not found",
          "链接期就报错",
          "静默使用错误的实现",
        ],
        answer: 1,
        explanation:
          "运行期按名字加版本查找，缺少所需版本节点会导致加载失败；这也是在新系统构建、在旧系统运行时的典型故障。",
      },
    ],
    interview: [
      {
        q: "版本脚本发布之后，为什么不能删除旧版本符号？",
        a: "已编译的二进制在 DT_VERNEED 里记录了名字加版本，运行期按这个键查找。删除旧版本节点或符号会让这些程序在启动时直接失败，而且失败发生在 main 之前，业务代码无法兜底。正确做法是保留旧节点与转发实现，直到确认没有依赖，再通过一次主版本升级统一清理。",
      },
      {
        q: "inline namespace 与 ELF 符号版本各适合什么场景？",
        a: "inline namespace 由 C++ 编译器在名字修饰阶段完成，适合以头文件与模板为主、需要类型级 ABI 标签的库，标签会出现在类型名与符号名里。ELF 符号版本由链接器与动态加载器处理，适合 C 接口与需要跨语言、跨版本共存的库，能在不改调用方源码的情况下绑定旧实现。两者可以叠加，但不要互相替代。",
      },
    ],
  },
  {
    id: "rpath-runpath",
    trackId: "systems",
    chapter: "L06 / 搜索路径",
    title: "rpath、runpath 与搜索顺序：库到底从哪来",
    subtitle: "$ORIGIN、LD_LIBRARY_PATH、RUNPATH 与 cache 的优先级，以及同名库事故的根源。",
    difficulty: 3,
    minutes: 26,
    tags: ["rpath", "runpath", "$ORIGIN", "ld.so.cache", "LD_LIBRARY_PATH"],
    objectives: [
      "按真实优先级复述 ld.so 的库搜索顺序，并说明含斜杠的 DT_NEEDED 为何跳过搜索",
      "区分 DT_RPATH 与 DT_RUNPATH 的作用范围，解释 RUNPATH 为何不传递给间接依赖",
      "用 $ORIGIN 设计可重定位安装，并说明 setuid 程序为何忽略相关环境变量",
    ],
    concepts: [
      {
        type: "p",
        text: "DT_NEEDED 里只存库的名字，例如 libfmt.so.9，不存路径。运行期 ld.so 必须拿这个名字去一组目录里找，找到哪个文件就映射哪个。搜索顺序是硬编码在加载器里的，任何一个环节被环境变量或 ELF 属性改写，都可能让程序加载到另一个同名库——这类事故的表现往往是“符号版本不匹配”或“行为突然不同”，而不是找不到库。",
      },
      {
        type: "pipeline",
        items: [
          { key: "01", title: "含斜杠直取", text: "名字里有 / 就按路径打开，不再搜索" },
          { key: "02", title: "LD_LIBRARY_PATH", text: "按冒号分隔的顺序逐个尝试" },
          { key: "03", title: "RUNPATH 或 RPATH", text: "有 RUNPATH 时 RPATH 被忽略" },
          { key: "04", title: "ld.so.cache", text: "ldconfig 生成的全局索引" },
          { key: "05", title: "默认目录", text: "/lib 与 /usr/lib 等内置路径" },
        ],
      },
      {
        type: "p",
        text: "DT_RPATH 与 DT_RUNPATH 的差别不只是名字。RPATH 会被间接依赖继承：可执行文件的 RPATH 会参与它加载的库再去加载依赖时的搜索；RUNPATH 只作用于直接依赖，不向下传递。并且只要对象里存在 DT_RUNPATH，加载器就完全忽略它的 DT_RPATH。新工具链默认生成 RUNPATH，所以老文章里“RPATH 优先于 LD_LIBRARY_PATH”的经验往往已经过时。",
      },
      {
        type: "code",
        title: "确认路径属性与实际加载结果",
        code: `# 看对象声明的搜索路径
readelf -dW ./app | grep -E 'RPATH|RUNPATH|NEEDED'

# 看每个库最终从哪个文件加载
LD_DEBUG=libs ./app 2>&1 | grep -E 'trying file|calling init'

# 看缓存里有哪些候选
ldconfig -p | grep libfmt`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "$ORIGIN 让安装目录可搬移",
        text: "把 RUNPATH 写成 $ORIGIN/../lib，加载器会把它展开成可执行文件所在目录再拼接。整个目录树搬到别处仍然能用，不需要重写绝对路径。注意 $ORIGIN 用的是可执行文件（或库自身）的路径，不是当前工作目录。",
      },
      {
        type: "p",
        text: "安全模型对这一套有严格限制。setuid 或 setgid 程序启动时，加载器进入安全模式，忽略 LD_LIBRARY_PATH、LD_PRELOAD 等环境变量，也不信任包含 $ORIGIN 的可写路径。否则任何本地用户都能通过环境变量让高权限程序加载自己的库。同理，把 RUNPATH 指向 /tmp 这类所有人可写的目录，等于给攻击者留了一个稳定的劫持点。",
      },
      {
        type: "p",
        text: "ld.so.cache 是 ldconfig 扫描 /etc/ld.so.conf 里的目录后生成的二进制索引，保存库名到路径的映射以及 ABI 标记。它让查找不必遍历整个文件系统，也正因如此，新装的库如果没有跑 ldconfig，就可能搜不到。容器镜像常在构建末尾执行 ldconfig，就是为了补上这一步。",
      },
      {
        type: "list",
        items: [
          "先用 readelf -d 看 NEEDED、RPATH、RUNPATH 三组条目",
          "用 LD_DEBUG=libs 确认实际加载路径，而不是猜测搜索顺序",
          "检查 RUNPATH 是否使用了绝对路径，能否改成 $ORIGIN 相对布局",
          "确认目标机器上 ldconfig 已执行，缓存里有对应条目",
          "排查同名库冲突时，对比两个文件的 SONAME 与符号版本",
        ],
      },
      {
        type: "p",
        text: "同名库冲突的根源是“先找到的赢”。如果两个目录里都有 libfoo.so.1，先命中的那个被映射，另一个即使 ABI 不兼容也不会报错，直到某个符号解析失败或行为异常。此时 ldd 与 LD_DEBUG=libs 输出的路径就是唯一可信的事实；不要用安装路径推测，符号链接与缓存都可能改写结果。",
      },
      {
        type: "table",
        headers: ["配置", "作用范围", "优先级与限制"],
        rows: [
          ["DT_NEEDED 中的绝对路径", "该依赖", "最高，直接打开，不搜索"],
          ["LD_LIBRARY_PATH", "整个进程", "仅次于直接路径，安全模式下被忽略"],
          ["DT_RUNPATH", "直接依赖", "存在时忽略 RPATH，且不传递"],
          ["DT_RPATH", "直接与间接依赖", "仅在无 RUNPATH 时生效"],
          ["ld.so.cache", "全局", "在 RUNPATH 之后、默认目录之前"],
          ["/lib、/usr/lib", "全局", "最后兜底"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用 LD_LIBRARY_PATH 修生产问题",
        text: "它会影响进程启动的每一个子进程，把调试用的库路径扩散到整棵进程树，还会掩盖真正的打包问题。优先修正 RUNPATH、安装布局或 ld.so.conf，把环境变量限制在一次性调试命令里。",
      },
      {
        type: "p",
        text: "到这里，链接与加载的六个环节已经串成一条线：程序头决定映射，解释器接管启动，重定位改写地址，依赖图决定初始化顺序，符号版本决定绑定哪一代实现，搜索路径决定这些库来自哪里。下一次遇到 undefined symbol、version not found 或同名库冲突，先判断它落在哪一环，再去看对应的表。",
      },
    ],
    deepDive: [
      { type: "h", text: "为什么 RUNPATH 不传递" },
      {
        type: "p",
        text: "RPATH 的老语义会把可执行文件的搜索路径传给所有间接依赖，结果是“祖父的安装布局决定了孙子加载哪个库”，库作者无法控制自己的依赖解析，使用者也可能在不知情时覆盖深层依赖。RUNPATH 把作用域收窄到直接依赖：每个对象只为自己的直接依赖负责，间接依赖由它自己的 RUNPATH 决定。这条规则让依赖解析更可预测，也让“用顶层 RUNPATH 修所有问题”的做法失效。",
      },
      {
        type: "code",
        title: "构造一个 RUNPATH 不传递的例子",
        code: `# app 依赖 liba，liba 依赖 libb，libb 只放在 app 的 RUNPATH 目录里
readelf -dW ./app | grep RUNPATH
readelf -dW ./liba.so | grep -E 'RUNPATH|RPATH'

# app 能加载 liba，但 liba 找 libb 时不会继承 app 的 RUNPATH
LD_DEBUG=libs ./app 2>&1 | grep libb

# 正确做法：给 liba 自己也声明 $ORIGIN 相对的 RUNPATH`,
      },
    ],
    exercise: {
      title: "库搜索路径模拟器",
      brief:
        "按 ld.so 的真实优先级解析一批 DT_NEEDED：展开 $ORIGIN、规范化路径、区分 RUNPATH 与 RPATH，并输出每个库最终命中的文件与来源。",
      requirements: [
        "第一行 origin，随后四行：LD_LIBRARY_PATH、RPATH、RUNPATH、cache 的冒号分隔目录列表，- 表示空",
        "接着一行 nexists，随后 nexists 行：dir name，表示该目录下存在该库文件",
        "接着一行 nneeded，随后 nneeded 行：库名，可能包含斜杠",
        "按顺序搜索：含斜杠直接打开；否则 LD_LIBRARY_PATH、RUNPATH（存在时）或 RPATH、cache、/lib 与 /usr/lib",
        "所有路径都要展开 $ORIGIN 并做词法规范化，处理 . 与 ..；命中多个目录时取最先出现的",
        "输出库名 -> 路径 (来源)，来源为 direct、ldpath、runpath、rpath、cache、default 之一；找不到输出 not found",
      ],
      starter: `#include <iostream>
#include <set>
#include <string>
#include <vector>

std::vector<std::string> splitColon(const std::string& text) {
    std::vector<std::string> parts;
    if (text == "-") return parts;
    std::string current;
    for (const char ch : text) {
        if (ch == ':') {
            if (!current.empty()) parts.push_back(current);
            current.clear();
        } else {
            current.push_back(ch);
        }
    }
    if (!current.empty()) parts.push_back(current);
    return parts;
}

int main() {
    std::string origin, ldpath, rpath, runpath, cache;
    if (!(std::cin >> origin >> ldpath >> rpath >> runpath >> cache)) return 0;

    int existsCount = 0;
    std::cin >> existsCount;
    std::set<std::string> existing;
    for (int i = 0; i < existsCount; ++i) {
        std::string dir, name;
        std::cin >> dir >> name;
        // 待补全：规范化后记录到 existing
    }

    int neededCount = 0;
    std::cin >> neededCount;
    std::vector<std::string> needed(static_cast<std::size_t>(neededCount));
    for (std::string& name : needed) std::cin >> name;

    // 待补全：展开 $ORIGIN、规范化目录、按优先级搜索并输出
    return 0;
}`,
      solution: `#include <iostream>
#include <set>
#include <string>
#include <vector>

namespace {

std::vector<std::string> splitColon(const std::string& text) {
    std::vector<std::string> parts;
    if (text == "-") return parts;
    std::string current;
    for (const char ch : text) {
        if (ch == ':') {
            if (!current.empty()) parts.push_back(current);
            current.clear();
        } else {
            current.push_back(ch);
        }
    }
    if (!current.empty()) parts.push_back(current);
    return parts;
}

std::string replaceOrigin(const std::string& dir, const std::string& origin) {
    std::string result = dir;
    const std::string token = "$ORIGIN";
    std::string::size_type pos = 0;
    while ((pos = result.find(token, pos)) != std::string::npos) {
        result.replace(pos, token.size(), origin);
        pos += origin.size();
    }
    return result;
}

std::string normalize(const std::string& path) {
    std::vector<std::string> stack;
    const bool absolute = !path.empty() && path.front() == '/';
    std::string current;
    auto flush = [&]() {
        if (current.empty() || current == ".") {
            current.clear();
            return;
        }
        if (current == "..") {
            if (!stack.empty() && stack.back() != "..") stack.pop_back();
            else if (!absolute) stack.push_back(current);
        } else {
            stack.push_back(current);
        }
        current.clear();
    };
    for (const char ch : path) {
        if (ch == '/') flush();
        else current.push_back(ch);
    }
    flush();

    std::string result;
    for (std::size_t i = 0; i < stack.size(); ++i) {
        if (i > 0) result.push_back('/');
        result += stack[i];
    }
    if (absolute) result.insert(result.begin(), '/');
    if (result.empty()) result = absolute ? "/" : ".";
    return result;
}

}  // namespace

int main() {
    std::ios::sync_with_stdio(false);
    std::string origin;
    std::string ldpath;
    std::string rpath;
    std::string runpath;
    std::string cache;
    if (!(std::cin >> origin >> ldpath >> rpath >> runpath >> cache)) return 0;

    int existsCount = 0;
    std::cin >> existsCount;
    std::set<std::string> existing;
    for (int i = 0; i < existsCount; ++i) {
        std::string dir;
        std::string name;
        std::cin >> dir >> name;
        existing.insert(normalize(dir + "/" + name));
    }

    int neededCount = 0;
    std::cin >> neededCount;
    std::vector<std::string> needed(static_cast<std::size_t>(neededCount));
    for (std::string& name : needed) std::cin >> name;

    auto expand = [&origin](const std::string& text) {
        std::vector<std::string> dirs;
        for (const std::string& dir : splitColon(text)) {
            dirs.push_back(normalize(replaceOrigin(dir, origin)));
        }
        return dirs;
    };
    const std::vector<std::string> ldDirs = expand(ldpath);
    const std::vector<std::string> rpathDirs = expand(rpath);
    const std::vector<std::string> runpathDirs = expand(runpath);
    const std::vector<std::string> cacheDirs = expand(cache);

    const std::vector<std::string> defaultDirs{"/lib", "/usr/lib"};
    const bool hasRunpath = runpath != "-";

    auto search = [&existing](const std::string& library, const std::vector<std::string>& dirs, const char* label) -> bool {
        for (const std::string& dir : dirs) {
            const std::string candidate = normalize(dir + "/" + library);
            if (existing.count(candidate) != 0) {
                std::cout << library << " -> " << candidate << " (" << label << ")\\n";
                return true;
            }
        }
        return false;
    };

    for (const std::string& name : needed) {
        if (name.find('/') != std::string::npos) {
            const std::string direct = normalize(replaceOrigin(name, origin));
            if (existing.count(direct) != 0) {
                std::cout << name << " -> " << direct << " (direct)\\n";
            } else {
                std::cout << name << " -> not found\\n";
            }
            continue;
        }

        if (search(name, ldDirs, "ldpath")) continue;
        if (hasRunpath) {
            if (search(name, runpathDirs, "runpath")) continue;
        } else if (search(name, rpathDirs, "rpath")) {
            continue;
        }
        if (search(name, cacheDirs, "cache")) continue;
        if (search(name, defaultDirs, "default")) continue;
        std::cout << name << " -> not found\\n";
    }
    return 0;
}`,
      hint: "先写一个词法 normalize：按斜杠切分，跳过空段与点段，遇到两点就弹栈。把 $ORIGIN 全部替换成 origin 后再 normalize。搜索时按 ldpath、runpath 或 rpath、cache、默认目录的顺序，第一个存在的候选立即返回。",
      success: "你已经能把一个库的加载路径从声明一路推到具体文件。下次看到同名库冲突或 version not found，按这六节的顺序逐层排查即可。",
      tests: [
        {
          name: "$ORIGIN 展开与 RUNPATH 命中",
          stdin:
            "/opt/app/bin\n-\n-\n$ORIGIN/../lib\n/usr/local/lib\n2\n/opt/app/lib libfmt.so\n/opt/app/lib libcore.so\n3\nlibfmt.so\nlibcore.so\nlibz.so\n",
          expected:
            "libfmt.so -> /opt/app/lib/libfmt.so (runpath)\nlibcore.so -> /opt/app/lib/libcore.so (runpath)\nlibz.so -> not found\n",
        },
        {
          name: "RUNPATH 存在时忽略 RPATH",
          stdin:
            "/opt/app/bin\n-\n/opt/app/rpathlib\n/opt/app/runpathlib\n/opt/cache/lib\n3\n/opt/app/rpathlib liba.so\n/opt/app/runpathlib libb.so\n/usr/lib libm.so\n3\nliba.so\nlibb.so\nlibm.so\n",
          expected:
            "liba.so -> not found\nlibb.so -> /opt/app/runpathlib/libb.so (runpath)\nlibm.so -> /usr/lib/libm.so (default)\n",
        },
        {
          name: "环境变量优先与直接路径",
          stdin:
            "/srv/bin\n/opt/env/lib:/srv/extra\n-\n-\n-\n4\n/opt/env/lib libnet.so\n/srv/extra libnet.so\n/srv/extra libssl.so\n/usr/lib libm.so\n4\nlibnet.so\nlibssl.so\nlibm.so\n/opt/missing/libfoo.so\n",
          expected:
            "libnet.so -> /opt/env/lib/libnet.so (ldpath)\nlibssl.so -> /srv/extra/libssl.so (ldpath)\nlibm.so -> /usr/lib/libm.so (default)\n/opt/missing/libfoo.so -> not found\n",
        },
        {
          name: "综合：路径规范化与缓存兜底",
          stdin:
            "/opt/suite/bin\n-\n-\n$ORIGIN/../lib:$ORIGIN/../third_party//lib\n/opt/suite/cache\n3\n/opt/suite/lib libalpha.so\n/opt/suite/third_party/lib libbeta.so\n/opt/suite/cache libgamma.so\n4\nlibalpha.so\nlibbeta.so\nlibgamma.so\nlibdelta.so\n",
          expected:
            "libalpha.so -> /opt/suite/lib/libalpha.so (runpath)\nlibbeta.so -> /opt/suite/third_party/lib/libbeta.so (runpath)\nlibgamma.so -> /opt/suite/cache/libgamma.so (cache)\nlibdelta.so -> not found\n",
        },
        {
          name: "综合：空目录段、直接依赖与默认目录",
          stdin:
            "/srv/app/bin\n$ORIGIN/../lib::/opt/shared\n/opt/old/lib\n-\n-\n4\n/srv/app/lib libx.so\n/opt/shared liby.so\n/srv/app/plugins libplug.so\n/usr/lib libc.so\n5\nlibx.so\nliby.so\n/srv/app/plugins/libplug.so\nlibc.so\nlibz.so\n",
          expected:
            "libx.so -> /srv/app/lib/libx.so (ldpath)\nliby.so -> /opt/shared/liby.so (ldpath)\n/srv/app/plugins/libplug.so -> /srv/app/plugins/libplug.so (direct)\nlibc.so -> /usr/lib/libc.so (default)\nlibz.so -> not found\n",
        },
      ],
    },
    quiz: [
      {
        q: "一个对象同时带有 DT_RPATH 与 DT_RUNPATH 时，加载器会怎么处理？",
        options: [
          "两者都搜索，RPATH 优先",
          "两者都搜索，RUNPATH 优先",
          "忽略 RPATH，只使用 RUNPATH",
          "直接报错拒绝加载",
        ],
        answer: 2,
        explanation:
          "只要存在 DT_RUNPATH，DT_RPATH 就被完全忽略；这是新旧语义更替时最容易踩的坑。",
      },
      {
        q: "RUNPATH 里的 $ORIGIN 会被展开成什么？",
        options: [
          "当前工作目录",
          "可执行文件或库自身所在目录",
          "ld.so 所在目录",
          "进程根目录",
        ],
        answer: 1,
        explanation:
          "$ORIGIN 指对象文件自身所在目录，用于构造可搬移的相对布局；它不是 shell 的工作目录。",
      },
    ],
    interview: [
      {
        q: "RPATH 与 RUNPATH 的传递性差异会带来什么实际后果？",
        a: "RPATH 会被间接依赖继承，可执行文件的搜索路径可能决定深层库加载哪个实现，排错时很难追踪；RUNPATH 只作用于直接依赖，每个对象为自己的直接依赖负责，行为更可预测，也意味着不能靠顶层 RUNPATH 修好所有间接依赖。迁移到新工具链时，原本依赖 RPATH 传递的安装布局需要给每一层补上自己的 RUNPATH。",
      },
      {
        q: "setuid 程序为什么忽略 LD_LIBRARY_PATH，应该怎样安全地提供私有库？",
        a: "安全模式下任何用户可控的环境变量都可能被用来让高权限进程加载恶意库，因此加载器忽略 LD_LIBRARY_PATH、LD_PRELOAD，并限制不可信路径。安全做法是把私有库放在受控的安装目录，用 RUNPATH 指向该目录并保证目录不可被普通用户写入，必要时配合 RPATH 或静态链接，而不是依赖环境变量。",
      },
    ],
  },
];
