// Native Lab · 系统篇扩展包 A：编译、链接与加载的六个可运行实验。
// 前四课归入 curriculum.js 的 systems-compile（编译与目标文件），
// 后两课归入 systems-load（链接与加载）。
// 所有练习都是纯 C++20 的 stdin/stdout 模拟，不依赖真实链接器、
// 动态加载器或操作系统接口，可在任意桌面环境编译运行。
export const SYSTEMS_LAB_PLUS_A_LESSONS = [
  {
    "id": "object-file",
    "trackId": "systems",
    "title": "目标文件：一个 .o 里到底装了什么",
    "subtitle": "节、对齐、符号与文件偏移，链接器眼中的原材料。",
    "difficulty": 2,
    "minutes": 34,
    "tags": [
      "object-file",
      "ELF",
      "section",
      "symbol",
      "linker"
    ],
    "objectives": [
      "列出可重定位目标文件里最常见的节，并说清各自的用途",
      "解释 sh_addralign 如何决定节的起始偏移与填充",
      "区分 .bss 的内存大小与文件大小，说明 PROGBITS 与 NOBITS 的差别",
      "读懂符号表中的 Ndx 与 Value，判断符号属于哪个节"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "把 .cpp 编译成 .o，只完成了从源码到可重定位目标文件的第一步。这个文件里还没有最终地址：每个节都从 0 开始描述自己的偏移，每个外部符号都留着一个待填的坑。链接器的工作就是把这些坑填上，再把同类节拼到一起。读懂 .o 的结构，等于拿到了链接错误的现场地图：undefined reference、multiple definition、运行期崩溃，几乎都能在这些表里找到线索。"
      },
      {
        "type": "table",
        "headers": [
          "节",
          "内容",
          "关键属性"
        ],
        "rows": [
          [
            ".text",
            "机器指令",
            "AX：可执行、可读"
          ],
          [
            ".rodata",
            "字符串与只读常量",
            "A：只读，可被多个进程共享"
          ],
          [
            ".data",
            "已初始化的全局与静态变量",
            "WA：可写，占文件空间"
          ],
          [
            ".bss",
            "零初始化的全局与静态变量",
            "WA 且 NOBITS：占内存，不占文件"
          ],
          [
            ".symtab / .strtab",
            "符号表与字符串表",
            "链接后通常被 strip 删除"
          ],
          [
            ".rela.text",
            "代码段重定位条目",
            "告诉链接器在哪个偏移改哪个值"
          ]
        ]
      },
      {
        "type": "code",
        "code": "$ readelf -S main.o\n[Nr] Name       Type      Address    Off  Size  ES Flg Lk Inf Al\n[ 1] .text      PROGBITS  00000000  0040 0075  00  AX  0   0 16\n[ 2] .rodata    PROGBITS  00000000  00b8 000d  00   A  0   0  1\n[ 3] .data      PROGBITS  00000000  00c8 0008  00  WA  0   0  8\n[ 4] .bss       NOBITS    00000000  00d0 0004  00  WA  0   0  4\n[ 5] .rela.text RELA      00000000  02a8 0018  18   I  8   1  8\n\n# 符号表：Ndx 是所属节，Value 是节内偏移\n$ readelf -s main.o\n   Num: Value    Size  Type    Bind   Ndx Name\n     8: 00000000    27  FUNC    GLOBAL    1 add\n     9: 00000000     0  NOTYPE  GLOBAL  UND puts",
        "language": "bash",
        "title": "用 readelf 看一个真实的 .o"
      },
      {
        "type": "p",
        "text": "对齐不是可选项。节头里的 sh_addralign 规定了该节起始地址必须是几的倍数，链接器布置时把当前游标向上取整，空出来的字节就是填充。一段长度不是 8 的倍数的 .text 后面接 8 字节对齐的 .data，就要补出最多 7 字节；若两个节都要求 16 字节对齐，填充最多可到 15 字节。反过来，把大对齐的节放在前面能减少碎片。结构体布局、缓存行对齐、页边界，用的都是同一套向上取整规则。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "size 命令与 ls 为什么对不上",
        "text": ".bss 的 size 计入内存占用（p_memsz），却不占文件字节（p_filesz）。加载器把这段映射成匿名零页，真正写入时才分配物理页。所以 ls -l 看到的是文件大小，size 看到的 text 加 data 加 bss 是内存足迹，两者本来就不该相等。"
      },
      {
        "type": "p",
        "text": "符号表是链接器的账本。每个条目记录名字、绑定强度（LOCAL、GLOBAL、WEAK）、所属节 st_shndx 和节内偏移 st_value。局部符号（static、匿名命名空间）只在文件内可见，不参与跨文件解析；未定义符号的 st_shndx 是 SHN_UNDEF，等链接器去别处找定义。C++ 还会把命名空间和参数类型编码进名字，所以同一个函数名在不同签名下是不同符号。"
      },
      {
        "type": "p",
        "text": "工程上最有用的一条推论：链接器以输入节为单位做回收。默认整个 .text 是一个节，--gc-sections 只能整块保留或丢弃；加上 -ffunction-sections -fdata-sections 后，每个函数、每个变量各自成节，未引用的部分才能被单独删掉。代价是节头和重定位条目变多，链接变慢，二进制里也可能出现更多小对齐空洞。"
      },
      {
        "type": "p",
        "text": "节是给链接器看的，段是给加载器看的。程序头表把多个属性相同的节合并成一个 PT_LOAD 段，例如 .text 与 .rodata 放进只读可执行段，.data 与 .bss 放进可读写段。加载器按页映射段，不关心节的边界；所以节的对齐会影响段内布局，而段的权限决定了你能不能改写 GOT。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "面试追问：为什么 .bss 不占文件空间"
      },
      {
        "type": "p",
        "text": "因为零不需要被存储。链接器只需在段头记下 .bss 的大小和对齐，加载器用匿名零页填充这段虚拟地址；进程第一次写入时才触发缺页并分配物理页。这也是大数组定义成全局未初始化时二进制不会膨胀的原因。反过来说，把它初始化成 0，编译器通常仍会放进 .bss；初始化成非零才会进 .data 并真实占用文件字节。"
      },
      {
        "type": "table",
        "headers": [
          "你想确认",
          "命令",
          "看什么"
        ],
        "rows": [
          [
            ".o 有哪些节",
            "readelf -S",
            "类型、大小、对齐、文件偏移"
          ],
          [
            "符号属于哪个节",
            "readelf -s 或 nm -C",
            "Ndx、Bind、Value"
          ],
          [
            "节里的实际字节",
            "objdump -s -j .rodata",
            "内容与填充"
          ],
          [
            "最终段布局",
            "readelf -l",
            "VirtAddr、FileSiz、MemSiz、权限"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "先用 size 看体积构成",
        "text": "怀疑二进制膨胀时，先跑 size 看 text、data、bss 各占多少，再用 nm --size-sort 找最大的符号。多数体积异常来自模板实例化、内联展开和静态初始化，而不是节对齐的几字节填充。"
      }
    ],
    "exercise": {
      "title": "目标文件布局模拟器",
      "brief": "读取一组节的名称、大小、对齐与类型，按输入顺序模拟链接器布置内存偏移和文件偏移，再把符号解析成节内地址。",
      "requirements": [
        "读取 n，随后 n 行：name size align kind，kind 为 P（PROGBITS）或 N（NOBITS）",
        "内存游标从 0 开始，每节的 mem 偏移向上取整到 align 的倍数，再前进 size",
        "只有 P 节分配文件偏移；N 节的文件偏移输出为 -，不推高文件游标",
        "输出每节的 mem、size、align、kind、file，再输出 memory 与 file 两行总量",
        "读取 m 个符号：name section offset；所属节不存在或 offset 不在 [0, size) 内时输出 invalid"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    long long align = 1;\n    char kind = 'P';\n    long long memOff = 0;\n    long long fileOff = -1;\n};\n\nstatic long long alignUp(long long value, long long align) {\n    // TODO: 把 value 向上取整到 align 的倍数\n    (void)align;\n    return value;\n}\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    std::vector<Section> sections(n);\n    for (auto& section : sections) {\n        std::cin >> section.name >> section.size >> section.align >> section.kind;\n    }\n\n    long long memCursor = 0;\n    long long fileCursor = 0;\n    for (auto& section : sections) {\n        // TODO: 分别推进内存游标与文件游标\n        // PROGBITS（P）分配文件偏移，NOBITS（N）不占文件空间\n        section.memOff = memCursor;\n        memCursor += section.size;\n        (void)fileCursor;\n    }\n\n    for (const auto& section : sections) {\n        std::cout << section.name << \" mem=\" << section.memOff\n                  << \" size=\" << section.size << \" align=\" << section.align\n                  << \" kind=\" << section.kind << \" file=\";\n        if (section.fileOff < 0) std::cout << '-';\n        else std::cout << section.fileOff;\n        std::cout << '\\n';\n    }\n    std::cout << \"memory: \" << memCursor << '\\n';\n    std::cout << \"file: \" << fileCursor << '\\n';\n\n    int m = 0;\n    if (!(std::cin >> m)) return 0;\n    for (int i = 0; i < m; ++i) {\n        std::string name, sectionName;\n        long long offset = 0;\n        std::cin >> name >> sectionName >> offset;\n        // TODO: 找到所属节，检查 offset 是否落在 [0, size) 内\n        std::cout << name << ' ' << sectionName << '+' << offset << \" = invalid\\n\";\n    }\n    return 0;\n}",
      "solution": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    long long align = 1;\n    char kind = 'P';\n    long long memOff = 0;\n    long long fileOff = -1;\n};\n\nstatic long long alignUp(long long value, long long align) {\n    if (align <= 1) return value;\n    const long long rem = value % align;\n    return rem == 0 ? value : value + (align - rem);\n}\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    std::vector<Section> sections(n);\n    for (auto& section : sections) {\n        std::cin >> section.name >> section.size >> section.align >> section.kind;\n    }\n\n    long long memCursor = 0;\n    long long fileCursor = 0;\n    for (auto& section : sections) {\n        section.memOff = alignUp(memCursor, section.align);\n        memCursor = section.memOff + section.size;\n        if (section.kind == 'P') {\n            section.fileOff = alignUp(fileCursor, section.align);\n            fileCursor = section.fileOff + section.size;\n        }\n    }\n\n    for (const auto& section : sections) {\n        std::cout << section.name << \" mem=\" << section.memOff\n                  << \" size=\" << section.size << \" align=\" << section.align\n                  << \" kind=\" << section.kind << \" file=\";\n        if (section.fileOff < 0) std::cout << '-';\n        else std::cout << section.fileOff;\n        std::cout << '\\n';\n    }\n    std::cout << \"memory: \" << memCursor << '\\n';\n    std::cout << \"file: \" << fileCursor << '\\n';\n\n    int m = 0;\n    if (!(std::cin >> m)) return 0;\n    for (int i = 0; i < m; ++i) {\n        std::string name, sectionName;\n        long long offset = 0;\n        std::cin >> name >> sectionName >> offset;\n\n        const Section* owner = nullptr;\n        for (const auto& section : sections) {\n            if (section.name == sectionName) { owner = &section; break; }\n        }\n\n        std::cout << name << ' ' << sectionName << '+' << offset << \" = \";\n        if (owner == nullptr || offset < 0 || offset >= owner->size) {\n            std::cout << \"invalid\";\n        } else {\n            std::cout << owner->memOff + offset;\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}",
      "hint": "分别维护 memCursor 与 fileCursor，两个游标互不影响。符号地址等于所属节的 mem 偏移加 offset，边界检查用 offset >= size 判越界。",
      "success": "你已经能把一个 .o 的节表换算成实际布局。下一课看链接器如何改写指令里的占位值，把符号地址真正填进去。",
      "tests": [
        {
          "name": "常规四节布局",
          "stdin": "4\n.text 120 16 P\n.rodata 40 8 P\n.data 16 8 P\n.bss 64 16 N\n3\nmain .text 0\nmsg .rodata 8\ncounter .bss 32\n",
          "expected": ".text mem=0 size=120 align=16 kind=P file=0\n.rodata mem=120 size=40 align=8 kind=P file=120\n.data mem=160 size=16 align=8 kind=P file=160\n.bss mem=176 size=64 align=16 kind=N file=-\nmemory: 240\nfile: 176\nmain .text+0 = 0\nmsg .rodata+8 = 128\ncounter .bss+32 = 208\n"
        },
        {
          "name": "对齐填充与尾部符号",
          "stdin": "3\n.text 10 16 P\n.data 5 4 P\n.bss 32 8 N\n2\na .text 9\nb .bss 31\n",
          "expected": ".text mem=0 size=10 align=16 kind=P file=0\n.data mem=12 size=5 align=4 kind=P file=12\n.bss mem=24 size=32 align=8 kind=N file=-\nmemory: 56\nfile: 17\na .text+9 = 9\nb .bss+31 = 55\n"
        },
        {
          "name": "非法符号引用",
          "stdin": "2\n.text 4 1 P\n.bss 8 1 N\n2\nok .text 3\nbad .data 0\n",
          "expected": ".text mem=0 size=4 align=1 kind=P file=0\n.bss mem=4 size=8 align=1 kind=N file=-\nmemory: 12\nfile: 4\nok .text+3 = 3\nbad .data+0 = invalid\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "关于 .bss，哪项描述是准确的？",
        "options": [
          "存放已初始化的全局变量",
          "在文件中占据与内存相同的字节数",
          "只记录大小，加载时映射为零页，不占文件字节",
          "不能被链接器与其他 .bss 合并"
        ],
        "answer": 2,
        "explanation": ".bss 是 NOBITS 节，文件里只留下大小与对齐信息；加载器把它映射成匿名零页，写入时才分配物理页。"
      },
      {
        "q": ".text 大小为 100 字节、对齐 16，紧接着放大小为 8 字节、对齐 8 的 .data，.data 的内存偏移是多少？",
        "options": [
          "100",
          "104",
          "108",
          "112"
        ],
        "answer": 1,
        "explanation": "100 向上取整到 8 的倍数得到 104；若 .data 要求 16 字节对齐才会变成 112。"
      }
    ],
    "interview": [
      {
        "q": "为什么加了 -ffunction-sections 之后，二进制反而可能变大？",
        "a": "拆节会引入额外的节头、符号与重定位条目，还会让每个函数按自己的对齐起点排布，产生更多填充。它本身不删代码，只有配合 --gc-sections 且确实存在未引用函数时才净收益；如果所有函数都被引用，增加的元数据就是纯开销。"
      },
      {
        "q": "nm 看到 .o 里 add 的地址是 0，能说明什么？",
        "a": "说明这是可重定位文件，符号值只是节内偏移，不是最终虚拟地址。链接后同一个符号会被改写成输出节基址加偏移；共享库里还要经过重定位和 GOT 间接访问。判断一个地址能否直接使用，要先看文件类型。"
      }
    ]
  },
  {
    "id": "relocation",
    "trackId": "systems",
    "title": "重定位：链接器如何改写你的指令",
    "subtitle": "符号地址未定，先留占位；布局定了，再按公式回填。",
    "difficulty": 3,
    "minutes": 38,
    "tags": [
      "relocation",
      "R_X86_64",
      "linker",
      "addend",
      "PIC"
    ],
    "objectives": [
      "说清 S、A、P 三个量在一次重定位中的含义",
      "区分 64 位绝对、32 位绝对与 PC 相对重定位的适用场景",
      "解释 x86 相对调用里 addend 常为 -4 的原因",
      "判断 relocation truncated 类错误的根因与修法"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "编译器生成一条 call 指令时，并不知道被调用函数最终落在哪个地址：它可能在同一个 .o、另一个静态库，或某个共享库。于是它先写一个占位值，并在 .rela.text 里留下一条记录：在哪个偏移、用哪种公式、针对哪个符号、加多少。链接器完成布局后，逐条读出这些记录，把占位改成真实值。这个过程叫重定位。"
      },
      {
        "type": "table",
        "headers": [
          "类型",
          "计算",
          "典型用途"
        ],
        "rows": [
          [
            "R_X86_64_64",
            "S + A",
            "64 位绝对地址，如指针表"
          ],
          [
            "R_X86_64_32",
            "S + A",
            "32 位绝对地址，PIE 下受限"
          ],
          [
            "R_X86_64_PC32",
            "S + A - P",
            "同一模块内的相对跳转与取址"
          ],
          [
            "R_X86_64_PLT32",
            "S + A - P（可经 PLT）",
            "调用外部函数"
          ],
          [
            "R_X86_64_GOTPCREL",
            "GOT 槽相对当前指令的偏移",
            "PIC 下访问外部数据"
          ]
        ]
      },
      {
        "type": "code",
        "code": "$ objdump -dr main.o\n0000000000000000 <main>:\n   0: 55                    push   %rbp\n   1: e8 00 00 00 00        call   6 <main+0x6>\n      2: R_X86_64_PLT32  add-0x4\n   6: 48 8b 05 00 00 00 00  mov    0x0(%rip),%rax\n      9: R_X86_64_PC32   counter-0x4\n\n# 占位是 0，addend 常写成 -4：P 指向重定位字段本身，\n# 而 CPU 以字段末尾（P+4）为相对寻址基准。",
        "language": "bash",
        "title": "反汇编里的占位与重定位条目"
      },
      {
        "type": "p",
        "text": "S 是符号最终地址，A 是 addend，P 是被改写字段的地址。PC32 之所以要减去 P，是因为 x86 的相对寻址以下一条指令为基准：call 的位移字段位于指令末尾，P 指向这个字段，而 CPU 用 P+4 作为基准，所以汇编器把 -4 写进 addend 抵消。理解这一点，才能解释 objdump 里为什么总看到 add-0x4。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "relocation truncated to fit",
        "text": "32 位重定位把 64 位结果截断时会报这个错。常见于把大于 2GB 的地址塞进 R_X86_64_32，或者 PIE 下使用绝对地址。改用 -fPIC、GOT 间接访问或 64 位重定位；不要用 -mcmodel=large 掩盖设计问题。"
      },
      {
        "type": "p",
        "text": "静态链接在链接时完成全部重定位；动态链接把一部分推迟到加载甚至首次调用。可执行文件里的 .rela.dyn 由加载器处理，.rela.plt 由延迟绑定处理。PIE 可执行文件本身也像共享库一样需要重定位，所以它的代码不能假设固定基址，编译器必须生成位置无关的寻址序列。"
      },
      {
        "type": "p",
        "text": "PIC 的核心约束是代码段不能被改写。访问外部数据时，编译器生成从 GOT 取地址的指令，GOT 在数据段，加载器可以写；访问外部函数时走 PLT。代价是多一次访存或跳转，收益是同一份代码可以被任意进程映射到任意地址，物理内存也只需保留一份。"
      },
      {
        "type": "p",
        "text": "排查重定位问题有一套固定顺序：先 readelf -r 看有哪些条目，再 objdump -dr 看占位与 addend，最后 nm 确认符号是否存在、绑定强弱。若链接器说 undefined，问题在符号；若说 truncated，问题在宽度；若运行时报 symbol lookup error，问题通常在动态库路径或符号版本。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "为什么 PIE 下不能随便用绝对地址"
      },
      {
        "type": "p",
        "text": "PIE 的加载基址由内核随机选择，链接时只能假定相对偏移。R_X86_64_32 要求写入一个 32 位绝对地址，链接器在未知基址时无法给出确定值，于是报错或要求 -no-pie。正确做法是 -fPIC 加 GOT 或 PC 相对寻址；确实需要绝对地址时，用 64 位重定位并在运行期计算。老代码里把指针存进 int 的写法，在 PIE 下会同时触发宽度与语义两类问题。"
      },
      {
        "type": "table",
        "headers": [
          "症状",
          "常见含义",
          "处理方向"
        ],
        "rows": [
          [
            "undefined reference",
            "符号无人定义，或静态库顺序不对",
            "补实现、调整 -l 顺序、检查命名空间"
          ],
          [
            "relocation truncated",
            "结果超出重定位字段宽度",
            "改 PIC、换 64 位、检查 mcmodel"
          ],
          [
            "multiple definition",
            "强符号重复定义",
            "改 inline 或 static、移入匿名命名空间"
          ],
          [
            "symbol lookup error",
            "运行期找不到带版本的符号",
            "检查 LD_LIBRARY_PATH 与符号版本"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "先看 readelf -r 再看反汇编",
        "text": "反汇编里的 0 占位很容易让人以为指令写错了，其实它只是在等待回填。把 readelf -r 的 offset 与 objdump 的地址对齐，就能把每条重定位映射回具体指令，这比盯着机器码猜快得多。"
      }
    ],
    "exercise": {
      "title": "重定位计算器",
      "brief": "读取节基址、符号表与一组重定位条目，按各类型的公式算出回填值，并对 32 位类型做范围检查。",
      "requirements": [
        "读取 base，随后读取符号数 n 与 n 行 name value（十进制）",
        "读取重定位数 m，每行：offset type symbol addend",
        "type 支持 ABS32、ABS64、PC32、PLT32；P 等于 base + offset",
        "ABS 类型用 S + A；PC32 与 PLT32 用 S + A - P",
        "32 位类型结果超出 int32 范围时输出 overflow 并计数，最后输出 overflow 行"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <map>\n#include <climits>\n\nint main() {\n    long long base = 0;\n    if (!(std::cin >> base)) return 0;\n\n    int n = 0;\n    std::cin >> n;\n    std::map<std::string, long long> symbols;\n    for (int i = 0; i < n; ++i) {\n        std::string name;\n        long long value = 0;\n        std::cin >> name >> value;\n        symbols[name] = value;\n    }\n\n    int m = 0;\n    std::cin >> m;\n    int overflow = 0;\n    for (int i = 0; i < m; ++i) {\n        long long offset = 0;\n        long long addend = 0;\n        std::string type, symbol;\n        std::cin >> offset >> type >> symbol >> addend;\n\n        // TODO: 查符号值 S，算出 P = base + offset\n        // TODO: ABS32/ABS64 用 S + A；PC32/PLT32 再减去 P\n        // TODO: 32 位类型做范围检查，越界计入 overflow\n        (void)type;\n        (void)symbol;\n        (void)addend;\n        std::cout << offset << ' ' << type << ' ' << symbol << \" = 0\\n\";\n    }\n    std::cout << \"overflow: \" << overflow << '\\n';\n    return 0;\n}",
      "solution": "#include <iostream>\n#include <string>\n#include <map>\n#include <climits>\n\nint main() {\n    long long base = 0;\n    if (!(std::cin >> base)) return 0;\n\n    int n = 0;\n    std::cin >> n;\n    std::map<std::string, long long> symbols;\n    for (int i = 0; i < n; ++i) {\n        std::string name;\n        long long value = 0;\n        std::cin >> name >> value;\n        symbols[name] = value;\n    }\n\n    int m = 0;\n    std::cin >> m;\n    int overflow = 0;\n    for (int i = 0; i < m; ++i) {\n        long long offset = 0;\n        long long addend = 0;\n        std::string type, symbol;\n        std::cin >> offset >> type >> symbol >> addend;\n\n        const auto it = symbols.find(symbol);\n        const long long s = (it == symbols.end()) ? 0 : it->second;\n        const long long p = base + offset;\n\n        long long value = s + addend;\n        if (type == \"PC32\" || type == \"PLT32\") value -= p;\n\n        bool fits = true;\n        if (type == \"ABS32\" || type == \"PC32\" || type == \"PLT32\") {\n            if (value < INT32_MIN || value > INT32_MAX) fits = false;\n        }\n\n        std::cout << offset << ' ' << type << ' ' << symbol << \" = \";\n        if (fits) std::cout << value;\n        else { std::cout << \"overflow\"; ++overflow; }\n        std::cout << '\\n';\n    }\n    std::cout << \"overflow: \" << overflow << '\\n';\n    return 0;\n}",
      "hint": "用 long long 存中间结果，最后再判断是否落在 INT32_MIN 与 INT32_MAX 之间。PC 相对类型的 P 是待改写字段的地址，不是函数入口。",
      "success": "你已经亲手完成了一次符号回填。下一课进入 inline 与 ODR：当同一个函数在多个目标文件里都有定义，链接器又该如何选择。",
      "tests": [
        {
          "name": "三种类型混合",
          "stdin": "4096\n2\nfoo 8192\nbar 1000\n3\n16 PC32 bar -4\n24 PLT32 foo 0\n32 ABS32 foo 0\n",
          "expected": "16 PC32 bar = -3116\n24 PLT32 foo = 4072\n32 ABS32 foo = 8192\noverflow: 0\n"
        },
        {
          "name": "32 位截断",
          "stdin": "0\n2\nbig 2147418112\nsmall 16\n2\n0 ABS32 big 65536\n8 PC32 small -4\n",
          "expected": "0 ABS32 big = overflow\n8 PC32 small = 4\noverflow: 1\n"
        },
        {
          "name": "负 addend 与 64 位",
          "stdin": "1000\n2\na 0\nb 5000\n3\n100 PC32 b 0\n104 ABS64 a -8\n108 PLT32 b 0\n",
          "expected": "100 PC32 b = 3900\n104 ABS64 a = -8\n108 PLT32 b = 3892\noverflow: 0\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "R_X86_64_PC32 的计算式是？",
        "options": [
          "S + A",
          "S + A - P",
          "S - A",
          "P - A"
        ],
        "answer": 1,
        "explanation": "PC 相对重定位要减去字段地址 P，得到相对位移；A 常为 -4 用来补偿 CPU 以下一条指令为基准的约定。"
      },
      {
        "q": "为什么 call 的重定位 addend 常常是 -4？",
        "options": [
          "指令长度固定为 4 字节",
          "P 指向位移字段本身，而 CPU 以下一条指令为基准",
          "为了 4 字节对齐",
          "符号表里存的是负偏移"
        ],
        "answer": 1,
        "explanation": "位移字段位于 call 指令末尾，CPU 用 P+4 作为相对基准；addend 写 -4 正好抵消这个偏移。"
      }
    ],
    "interview": [
      {
        "q": "静态库的链接顺序为什么重要？",
        "a": "链接器从左到右扫描，只从静态库里抽取当前未解析符号需要的成员。若 -lfoo 出现在引用它的目标文件之前，扫描时还没有未定义符号，整个库被跳过；之后出现的引用就无人满足。把库放在引用者之后，或用 --start-group 与 --end-group 处理循环依赖。"
      },
      {
        "q": "共享库里的函数调用一定要经过 PLT 吗？",
        "a": "不一定。默认生成 PLT 调用以支持符号插入与延迟绑定；用 -fno-plt 或 -fvisibility=hidden 加直接绑定可以省掉一跳，但会失去运行期替换语义。静态链接、-Bsymbolic 或 protected 可见性也能减少间接跳转，代价是牺牲部分动态链接灵活性。"
      }
    ]
  },
  {
    "id": "inline-odr",
    "trackId": "systems",
    "title": "inline 与 ODR：同一个函数，多个定义",
    "subtitle": "头文件里的 inline 为什么不会重复定义，又为什么可能悄悄破坏程序。",
    "difficulty": 3,
    "minutes": 36,
    "tags": [
      "inline",
      "ODR",
      "weak-symbol",
      "COMDAT",
      "linker"
    ],
    "objectives": [
      "解释 inline 函数在多个翻译单元中出现定义时链接器如何处理",
      "复述 ODR 对多个定义必须逐 token 相同的要求",
      "区分 inline、static 与普通函数在链接属性上的差异",
      "定位 ODR 违例为何在优化或 LTO 下才暴露"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "头文件里的 inline 函数会被每个包含它的翻译单元各编译一份，链接时却只能留一份。语言用 ODR（单一定义规则）解决这个矛盾：允许多个翻译单元出现同一 inline 函数的定义，但要求这些定义逐 token 相同；链接器把它们标记为 weak（COMDAT），任选一份，其余丢弃。"
      },
      {
        "type": "p",
        "text": "ODR 是程序员必须保证、编译器无法完全检查的契约。分开编译时，编译器看不到另一个 TU 里的定义，自然无法比较；链接器只认符号名，也不比较函数体。于是两份不同的实现会静默地合并成一份，最终调用哪份取决于链接顺序和优化决策。"
      },
      {
        "type": "code",
        "code": "// widget.h\ninline int scale(int x) { return x * 2; }   // 每个 TU 各生成一份\n\n// a.cpp\n#include \"widget.h\"\nint a(int v) { return scale(v); }\n\n// b.cpp\n#include \"widget.h\"\nint b(int v) { return scale(v); }\n\n$ nm -C a.o | grep scale\n0000000000000000 W scale(int)      # W 表示 weak，可被合并",
        "language": "bash",
        "title": "weak 符号与 COMDAT"
      },
      {
        "type": "table",
        "headers": [
          "写法",
          "链接属性",
          "副本数",
          "跨 TU 可见"
        ],
        "rows": [
          [
            "inline 函数",
            "weak / COMDAT",
            "合并为 1",
            "是"
          ],
          [
            "static 函数",
            "local",
            "每个 TU 各 1 份",
            "否"
          ],
          [
            "普通函数定义",
            "global strong",
            "必须恰好 1 份",
            "是"
          ],
          [
            "inline 变量（C++17）",
            "weak",
            "合并为 1",
            "是"
          ],
          [
            "模板实例化",
            "weak",
            "合并为 1",
            "是"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "ODR 违例为什么难查",
        "text": "两份定义不同不会报错，链接器随手挑一份。若某个 TU 在 -O2 下把 inline 函数内联展开，它用的是自己那份；另一个 TU 调用的是被保留的那份。同一个函数在同一进程里出现两种行为，断点和日志都对不上。GCC 的 -Wodr 只在 LTO 下有效。"
      },
      {
        "type": "p",
        "text": "最常见的三类违例：用 #ifdef 在头文件里改变函数体；不同 TU 用了不同的编译宏或 -std；inline 函数的签名里出现只在某个 TU 可见的匿名命名空间类型。第三种尤其隐蔽：类型名字相同但链接属性不同，函数体里的行为就可能分叉。"
      },
      {
        "type": "p",
        "text": "static 函数是另一条路：每个 TU 各有一份，天然不会冲突，代价是代码重复、无法跨 TU 内联、地址比较不可靠。头文件里的小工具函数若只在本 TU 使用，放匿名命名空间更符合 C++ 习惯；需要跨 TU 共享又希望内联，才用 inline。"
      },
      {
        "type": "p",
        "text": "C++17 的 inline 变量把同样的规则扩展到全局对象：头文件里定义 inline constexpr 配置表，多个 TU 包含也只有一个实例。它解决的是头文件定义全局变量会重复定义的老问题，但同样受 ODR 约束：初始化器必须一致，否则又回到静默分叉。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "为什么 -O2 会让 ODR 违例更容易暴露"
      },
      {
        "type": "p",
        "text": "低优化级别下，调用点多半真的跳到合并后的那份实现，两份代码的差异被掩盖；开启内联后，编译器在各自 TU 内直接展开自己看到的版本，差异立刻变成可见的行为分叉。LTO 把两份定义放进同一个模块，反而更容易被工具发现并报 -Wodr，所以开了 LTO 才报错不是新 bug，而是旧 bug 终于被看见。"
      },
      {
        "type": "table",
        "headers": [
          "症状",
          "常见原因",
          "检查手段"
        ],
        "rows": [
          [
            "同一函数两种行为",
            "不同 TU 的定义不一致",
            "-Wodr、对比预处理结果"
          ],
          [
            "链接报 multiple definition",
            "头文件里写了非 inline 定义",
            "加 inline 或移到 .cpp"
          ],
          [
            "调试时行号错位",
            "COMDAT 选中了另一份",
            "统一编译选项、清理增量产物"
          ],
          [
            "静态变量地址不一致",
            "static 函数或变量各自一份",
            "改 inline 或集中定义"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "用预处理结果对比两个 TU",
        "text": "怀疑宏导致定义分叉时，分别对两个 TU 跑 g++ -E，把 inline 函数体截出来 diff；比重编整个项目快得多。构建系统里把关键宏写进编译命令日志，也能快速定位哪次构建换了配置。"
      }
    ],
    "exercise": {
      "title": "链接期 inline 合并模拟器",
      "brief": "读取多个翻译单元里 inline 与 static 函数的定义，按链接器规则合并 weak 副本、统计局部分身，并找出函数体不一致的 ODR 违例。",
      "requirements": [
        "读取翻译单元数 t；每个 TU 先读 k，再读 k 行：kind name body",
        "kind 为 I 表示 inline（weak），S 表示 static（local）",
        "同名 inline 副本合并为一份，保留首次出现的函数体并累计副本数",
        "函数体集合大小大于 1 时标记 status=odr，并记入违例名单",
        "输出按名字排序的 inline 行、local 总数、以及 odr 名单（无违例输出 none）"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\n#include <set>\n\nstruct InlineInfo {\n    int copies = 0;\n    std::string firstBody;\n    std::set<std::string> bodies;\n};\n\nint main() {\n    int t = 0;\n    if (!(std::cin >> t)) return 0;\n\n    std::map<std::string, InlineInfo> inlines;\n    int locals = 0;\n\n    for (int tu = 0; tu < t; ++tu) {\n        int k = 0;\n        std::cin >> k;\n        for (int i = 0; i < k; ++i) {\n            char kind = 0;\n            std::string name, body;\n            std::cin >> kind >> name >> body;\n            // TODO: S 只累加局部分身；I 记录副本数、首个函数体和函数体集合\n            (void)kind;\n            (void)name;\n            (void)body;\n        }\n    }\n\n    // TODO: 按名字顺序输出 inline 汇总，函数体不一致时标记 status=odr\n    // TODO: 输出 local 总数与 odr 名单（无违例输出 none）\n    (void)locals;\n    (void)inlines;\n    return 0;\n}",
      "solution": "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\n#include <set>\n\nstruct InlineInfo {\n    int copies = 0;\n    std::string firstBody;\n    std::set<std::string> bodies;\n};\n\nint main() {\n    int t = 0;\n    if (!(std::cin >> t)) return 0;\n\n    std::map<std::string, InlineInfo> inlines;\n    int locals = 0;\n\n    for (int tu = 0; tu < t; ++tu) {\n        int k = 0;\n        std::cin >> k;\n        for (int i = 0; i < k; ++i) {\n            char kind = 0;\n            std::string name, body;\n            std::cin >> kind >> name >> body;\n            if (kind == 'S') {\n                ++locals;\n                continue;\n            }\n            InlineInfo& info = inlines[name];\n            if (info.copies == 0) info.firstBody = body;\n            ++info.copies;\n            info.bodies.insert(body);\n        }\n    }\n\n    std::vector<std::string> violations;\n    for (const auto& [name, info] : inlines) {\n        const bool bad = info.bodies.size() > 1;\n        std::cout << \"inline \" << name << \" copies=\" << info.copies\n                  << \" body=\" << info.firstBody\n                  << \" status=\" << (bad ? \"odr\" : \"ok\") << '\\n';\n        if (bad) violations.push_back(name);\n    }\n\n    std::cout << \"local: \" << locals << '\\n';\n    std::cout << \"odr: \";\n    if (violations.empty()) {\n        std::cout << \"none\";\n    } else {\n        for (std::size_t i = 0; i < violations.size(); ++i) {\n            if (i) std::cout << ' ';\n            std::cout << violations[i];\n        }\n    }\n    std::cout << '\\n';\n    return 0;\n}",
      "hint": "用 map 天然获得名字排序；set 存函数体用于判断是否一致。static 函数不进 map，只累计数量，因为它本来就在每个 TU 各有一份。",
      "success": "你已经看清 weak 符号如何被合并，以及不一致的定义如何逃过链接器。下一课把视野扩大到整个程序，看 LTO 如何利用全程序信息做内联与删除。",
      "tests": [
        {
          "name": "函数体分叉",
          "stdin": "3\n2\nI add x+1\nS tmp a\n2\nI add x+1\nS tmp b\n2\nI add x+2\nI mul x*2\n",
          "expected": "inline add copies=3 body=x+1 status=odr\ninline mul copies=1 body=x*2 status=ok\nlocal: 2\nodr: add\n"
        },
        {
          "name": "一致定义",
          "stdin": "2\n1\nI f a\n1\nI f a\n",
          "expected": "inline f copies=2 body=a status=ok\nlocal: 0\nodr: none\n"
        },
        {
          "name": "多函数部分违规",
          "stdin": "2\n3\nI g p\nI h q\nS s1 t\n2\nI g p\nI h r\n",
          "expected": "inline g copies=2 body=p status=ok\ninline h copies=2 body=q status=odr\nlocal: 1\nodr: h\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "inline 函数在目标文件里的链接属性通常是？",
        "options": [
          "strong global",
          "weak（COMDAT）",
          "local",
          "undefined"
        ],
        "answer": 1,
        "explanation": "inline 函数生成 weak 符号，链接器允许重复定义并合并为一份；普通函数是 strong 符号，重复即报错。"
      },
      {
        "q": "下列哪一项不是 ODR 违例？",
        "options": [
          "两个 TU 的 inline 函数体不同",
          "头文件里的 static 函数被多个 TU 包含",
          "同一 inline 函数在 a.cpp 与 b.cpp 定义不同",
          "inline 变量的初始化器不同"
        ],
        "answer": 1,
        "explanation": "static 函数是内部链接，每个 TU 一份，天然合法；其余三项都违反了“多个定义必须一致”的要求。"
      }
    ],
    "interview": [
      {
        "q": "为什么模板和 inline 函数可以直接写在头文件里？",
        "a": "它们的定义被标记为 weak 或 COMDAT，链接器允许重复并合并；普通函数是 strong 符号，重复即报错。模板还需要在每个使用点可见才能实例化，所以放头文件是语义要求，不只是习惯。"
      },
      {
        "q": "两个共享库各自内联了同一个头文件函数，会有问题吗？",
        "a": "只要定义一致就没问题，各自保留一份副本，符号可见性由 -fvisibility 控制。若定义不一致，跨库调用可能落到不同实现；更麻烦的是 inline 函数返回的静态局部变量会按副本各有一份，单例语义被破坏。跨库边界应优先用非 inline 的稳定 ABI。"
      }
    ]
  },
  {
    "id": "lto",
    "trackId": "systems",
    "title": "LTO：把优化推迟到链接期",
    "subtitle": "全程序视野换来跨 TU 内联，也带来链接时间与 ODR 风险。",
    "difficulty": 3,
    "minutes": 40,
    "tags": [
      "LTO",
      "whole-program",
      "inlining",
      "dead-code",
      "ThinLTO"
    ],
    "objectives": [
      "解释 LTO 为什么能让优化器看到其他翻译单元",
      "区分 Full LTO 与 ThinLTO 的范围、成本与适用场景",
      "说明跨 TU 内联的收益与代码膨胀代价",
      "描述链接期死代码消除的判定条件"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "传统构建以翻译单元为单位：编译器只能看到当前 .cpp 和它包含的头文件，跨文件的函数体、常量实参、类型关系统统不可见。LTO 把中间表示（LLVM bitcode 或 GCC GIMPLE）写进目标文件，把内联、过程间常量传播、去虚化和死代码消除推迟到链接期，于是优化器第一次拥有全程序视野。"
      },
      {
        "type": "p",
        "text": "收益很直接：小函数跨 TU 内联后，常量实参能让整条分支消失；只被一处调用的函数内联后可以删除原体；类型传播能证明虚调用目标唯一，从而去虚化。对大项目，这些优化常带来个位数到十几个百分点的提升，但前提是热路径真的跨了 TU 边界。"
      },
      {
        "type": "table",
        "headers": [
          "模式",
          "范围",
          "编译与链接成本",
          "适用场景"
        ],
        "rows": [
          [
            "无 LTO",
            "单个 TU",
            "最低",
            "日常增量构建"
          ],
          [
            "Full LTO",
            "全程序合并",
            "链接慢、内存高",
            "中小项目发布构建"
          ],
          [
            "ThinLTO",
            "函数摘要加按需导入",
            "接近普通链接",
            "大型项目与 CI"
          ],
          [
            "PGO 加 LTO",
            "全程序加运行数据",
            "需要训练流程",
            "对性能敏感的发布"
          ]
        ]
      },
      {
        "type": "code",
        "code": "# Full LTO：目标文件里存 IR，链接时统一优化\nclang++ -O2 -flto -fuse-ld=lld a.cpp b.cpp -o app\n\n# ThinLTO：并行、按需导入，适合大仓库\nclang++ -O2 -flto=thin -fuse-ld=lld a.cpp b.cpp -o app\n\n# 只生成 bitcode，不生成可链接的本地目标文件\nclang++ -O2 -flto -c a.cpp -o a.o",
        "language": "bash",
        "title": "两种 LTO 的开启方式"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "LTO 会放大 ODR 违例",
        "text": "分开编译时，链接器只按符号名合并 inline 函数，不比较函数体；LTO 把多个 TU 的定义放进同一模块，工具终于能发现不一致并报 -Wodr。很多开了 LTO 才崩的问题，其实是长期存在的 ODR 违例被暴露出来。"
      },
      {
        "type": "p",
        "text": "内联在 LTO 下依然受代价模型约束。编译器会估算函数体大小、调用次数、寄存器压力与指令缓存影响；全程序可见只是让可以内联成立，不代表值得内联。盲目调大内联阈值会让二进制膨胀、i-cache 命中率下降，端到端反而变慢。"
      },
      {
        "type": "p",
        "text": "死代码消除是另一项常被低估的收益。链接期能证明某个函数从 main 不可达，就整段删除；配合 -ffunction-sections 与 --gc-sections，还能回收未被引用的数据。服务端二进制体积下降，往往来自这里而不是内联。"
      },
      {
        "type": "p",
        "text": "代价同样真实：链接时间变长、峰值内存升高、增量构建失效、调试信息与优化后代码的对应关系更差。ThinLTO 用函数摘要和按需导入把成本压回可接受范围，所以大型工程更常见；Full LTO 更适合模块少、追求极限性能的场景。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "为什么开了 LTO 二进制有时反而更大"
      },
      {
        "type": "p",
        "text": "内联把函数体复制到每个调用点，跨 TU 的激进内联会显著增加代码量；同时 LTO 可能保留更多为后续优化准备的元数据。若热路径没有增加，多出来的体积只会挤占指令缓存。判断标准是真实负载的端到端数据，而不是链接日志里的优化次数。"
      },
      {
        "type": "table",
        "headers": [
          "现象",
          "常见原因",
          "对策"
        ],
        "rows": [
          [
            "链接时间暴涨",
            "Full LTO 全量合并",
            "改用 ThinLTO 或分模块链接"
          ],
          [
            "二进制变大",
            "过度内联与展开",
            "收紧内联阈值，按大小排序复查"
          ],
          [
            "行为改变",
            "ODR 违例被合并",
            "开启 -Wodr，统一宏与编译选项"
          ],
          [
            "调试困难",
            "指令被重排",
            "保留 -g 与 build-id，另存符号"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "用 --print-gc-sections 看删了什么",
        "text": "链接时加 -Wl,--print-gc-sections，可以逐条看到被回收的节。若输出为空，说明没有函数被判定为不可达，此时体积收益只能来自内联与常量传播，不要期待死代码消除。"
      }
    ],
    "exercise": {
      "title": "LTO 内联预算模拟器",
      "brief": "读取调用图与函数大小，从 main 做可达性分析删除死代码，再在预算内挑选跨 TU 的内联候选，输出最终体积。",
      "requirements": [
        "读取 budget 与 threshold，再读取 n 个函数：name size tu",
        "读取 m 条调用边：caller callee calls；从 main 出发标记可达函数",
        "不可达函数计入 removed，字节数为它们的大小之和",
        "候选边要求两端可达、跨 TU、callee 大小不超过 threshold",
        "单次内联成本为 calls * (size - 5)，callee 在可达图中入度为 1 时再减 size；按成本升序贪心接受，累计不超过 budget，final 为可达字节加已接受成本"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\n#include <set>\n#include <queue>\n#include <algorithm>\n\nstruct Function {\n    long long size = 0;\n    int tu = 0;\n};\n\nstruct Edge {\n    std::string caller;\n    std::string callee;\n    long long calls = 0;\n    long long cost = 0;\n};\n\nint main() {\n    long long budget = 0;\n    long long threshold = 0;\n    if (!(std::cin >> budget >> threshold)) return 0;\n\n    int n = 0;\n    std::cin >> n;\n    std::map<std::string, Function> functions;\n    for (int i = 0; i < n; ++i) {\n        std::string name;\n        Function fn;\n        std::cin >> name >> fn.size >> fn.tu;\n        functions[name] = fn;\n    }\n\n    int m = 0;\n    std::cin >> m;\n    std::vector<Edge> edges(m);\n    for (auto& edge : edges) {\n        std::cin >> edge.caller >> edge.callee >> edge.calls;\n    }\n\n    // TODO: 从 main 出发做可达性分析，统计删除的函数数量与字节数\n    // TODO: 收集跨 TU 且 callee.size <= threshold 的候选边，计算内联成本\n    // TODO: 按成本从小到大贪心接受，总成本不超过 budget\n    // TODO: 输出 removed / inlined / 每条 inline / final\n    (void)budget;\n    (void)threshold;\n    (void)functions;\n    (void)edges;\n    return 0;\n}",
      "solution": "#include <iostream>\n#include <string>\n#include <vector>\n#include <map>\n#include <set>\n#include <queue>\n#include <algorithm>\n\nstruct Function {\n    long long size = 0;\n    int tu = 0;\n};\n\nstruct Edge {\n    std::string caller;\n    std::string callee;\n    long long calls = 0;\n    long long cost = 0;\n};\n\nint main() {\n    long long budget = 0;\n    long long threshold = 0;\n    if (!(std::cin >> budget >> threshold)) return 0;\n\n    int n = 0;\n    std::cin >> n;\n    std::map<std::string, Function> functions;\n    for (int i = 0; i < n; ++i) {\n        std::string name;\n        Function fn;\n        std::cin >> name >> fn.size >> fn.tu;\n        functions[name] = fn;\n    }\n\n    int m = 0;\n    std::cin >> m;\n    std::vector<Edge> edges(m);\n    for (auto& edge : edges) {\n        std::cin >> edge.caller >> edge.callee >> edge.calls;\n    }\n\n    std::set<std::string> reachable;\n    std::queue<std::string> work;\n    if (functions.count(\"main\")) {\n        reachable.insert(\"main\");\n        work.push(\"main\");\n    }\n    while (!work.empty()) {\n        const std::string current = work.front();\n        work.pop();\n        for (const auto& edge : edges) {\n            if (edge.caller != current) continue;\n            if (!functions.count(edge.callee)) continue;\n            if (reachable.insert(edge.callee).second) work.push(edge.callee);\n        }\n    }\n\n    long long reachableBytes = 0;\n    long long removedBytes = 0;\n    int removedCount = 0;\n    for (const auto& [name, fn] : functions) {\n        if (reachable.count(name)) reachableBytes += fn.size;\n        else { removedBytes += fn.size; ++removedCount; }\n    }\n\n    std::map<std::string, int> indegree;\n    for (const auto& edge : edges) {\n        if (reachable.count(edge.caller) && reachable.count(edge.callee)) {\n            ++indegree[edge.callee];\n        }\n    }\n\n    std::vector<Edge> candidates;\n    for (const auto& edge : edges) {\n        if (!reachable.count(edge.caller) || !reachable.count(edge.callee)) continue;\n        if (edge.caller == edge.callee) continue;\n        const Function& caller = functions[edge.caller];\n        const Function& callee = functions[edge.callee];\n        if (caller.tu == callee.tu) continue;\n        if (callee.size > threshold) continue;\n\n        Edge candidate = edge;\n        candidate.cost = edge.calls * (callee.size - 5);\n        if (indegree[edge.callee] == 1) candidate.cost -= callee.size;\n        candidates.push_back(candidate);\n    }\n\n    std::sort(candidates.begin(), candidates.end(), [](const Edge& a, const Edge& b) {\n        if (a.cost != b.cost) return a.cost < b.cost;\n        if (a.callee != b.callee) return a.callee < b.callee;\n        return a.caller < b.caller;\n    });\n\n    std::vector<Edge> accepted;\n    long long total = 0;\n    for (const auto& candidate : candidates) {\n        if (total + candidate.cost > budget) continue;\n        total += candidate.cost;\n        accepted.push_back(candidate);\n    }\n\n    std::sort(accepted.begin(), accepted.end(), [](const Edge& a, const Edge& b) {\n        if (a.caller != b.caller) return a.caller < b.caller;\n        return a.callee < b.callee;\n    });\n\n    std::cout << \"removed: \" << removedCount << \" bytes=\" << removedBytes << '\\n';\n    std::cout << \"inlined: \" << accepted.size() << '\\n';\n    for (const auto& edge : accepted) {\n        std::cout << \"inline \" << edge.caller << \"->\" << edge.callee\n                  << \" calls=\" << edge.calls << \" cost=\" << edge.cost << '\\n';\n    }\n    std::cout << \"final: \" << reachableBytes + total << '\\n';\n    return 0;\n}",
      "hint": "先做 BFS 得到可达集合，再只统计可达边上的入度，否则被删掉的调用者会让入度判断失真。成本可能为负，负成本边应当优先接受。",
      "success": "你已经模拟了一次全程序决策：删掉不可达代码，再为跨 TU 内联分配预算。下一课转向动态链接，看运行期如何用 PLT 与 GOT 解决地址未知的问题。",
      "tests": [
        {
          "name": "预算内跨 TU 内联",
          "stdin": "100 60\n4\nmain 40 0\nhot 30 1\ncold 200 2\nhelper 20 1\n3\nmain hot 3\nmain cold 1\nhot helper 1\n",
          "expected": "removed: 0 bytes=0\ninlined: 1\ninline main->hot calls=3 cost=45\nfinal: 335\n"
        },
        {
          "name": "删除不可达并内联",
          "stdin": "100 60\n4\nmain 40 0\ndead 100 1\nhot 50 2\nhelper 30 2\n3\nmain hot 2\nhot helper 1\ndead hot 1\n",
          "expected": "removed: 1 bytes=100\ninlined: 1\ninline main->hot calls=2 cost=40\nfinal: 160\n"
        },
        {
          "name": "单调用函数净收益",
          "stdin": "0 60\n3\nmain 40 0\nhelper 20 1\nutil 10 1\n3\nmain helper 1\nmain util 1\nhelper util 4\n",
          "expected": "removed: 0 bytes=0\ninlined: 2\ninline main->helper calls=1 cost=-5\ninline main->util calls=1 cost=5\nfinal: 70\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "LTO 最主要的性能收益来自？",
        "options": [
          "减少头文件包含",
          "跨翻译单元的过程间优化",
          "加快编译速度",
          "自动并行化循环"
        ],
        "answer": 1,
        "explanation": "LTO 让优化器在链接期看到全程序，从而做跨 TU 内联、常量传播、去虚化与死代码消除。它通常让编译和链接更慢。"
      },
      {
        "q": "ThinLTO 相对 Full LTO 的核心特点是？",
        "options": [
          "完全不做内联",
          "用函数摘要按需导入，链接更快、内存更省",
          "只能用于静态库",
          "不支持 PGO"
        ],
        "answer": 1,
        "explanation": "ThinLTO 为每个函数生成摘要，链接时按需导入被优化的函数体，避免全量合并，适合大型工程。"
      }
    ],
    "interview": [
      {
        "q": "LTO 下 inline 函数一定会在每个调用点展开吗？",
        "a": "不会。可见性只是必要条件，是否展开由代价模型决定：函数体大小、调用频次、寄存器压力、调试选项都会影响。always_inline 可以强制，但滥用会膨胀代码；对冷函数强行内联通常得不偿失。"
      },
      {
        "q": "为什么很多团队只在发布构建开 LTO？",
        "a": "LTO 让链接变慢、内存占用高，增量构建几乎失效，日常开发迭代会被拖垮；调试体验也变差。发布构建对体积和性能敏感，愿意承担一次长链接。ThinLTO 加分布式缓存可以缓解，但仍建议把 LTO 与普通构建分开验证。"
      }
    ]
  },
  {
    "id": "plt-got",
    "trackId": "systems",
    "title": "PLT 与 GOT：一次外部调用的两次跳转",
    "subtitle": "代码段不能改，地址又要延迟确定，于是有了两张表。",
    "difficulty": 3,
    "minutes": 38,
    "tags": [
      "PLT",
      "GOT",
      "dynamic-link",
      "ASLR",
      "RELRO"
    ],
    "objectives": [
      "解释 PLT 放在代码段、GOT 放在数据段的原因",
      "描述首次调用外部函数时 PLT0 与解析器的协作过程",
      "说清 PLT 桩、GOT 槽与 .rela.plt 条目的一一对应关系",
      "判断 Full RELRO 对延迟绑定与安全性的影响"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "共享库在进程里的加载地址由加载器和 ASLR 决定，链接时无法写死。可代码段又必须是只读的，不能运行时改写。PLT 与 GOT 就是这对矛盾的产物：GOT 放在可写的数据段，存真实地址；PLT 放在只读代码段，存一小段跳转桩。调用外部函数时，先跳到 PLT，再从 GOT 取地址间接跳转。"
      },
      {
        "type": "p",
        "text": "每个外部函数对应一个 PLT 桩和一个 GOT 槽。首次调用时，GOT 槽还指回 PLT 桩的第二条指令，桩把符号索引压栈并跳到 PLT0；PLT0 调用动态链接器的解析器，解析器找到真实地址后回填 GOT。之后再调用，桩的第一条 jmp 直接命中真实地址，只剩一次间接跳转。"
      },
      {
        "type": "code",
        "code": "# 调用点\ncall printf@plt\n\n# PLT 桩（简化）\nprintf@plt:\n    jmp  *printf@got(%rip)   # 首次指向下一条指令\n    push $index              # 符号在 .rela.plt 中的下标\n    jmp  PLT0                # 进入解析器\n\n# 解析完成后，GOT 槽被改写为 libc 中 printf 的真实地址",
        "language": "bash",
        "title": "调用、桩与 GOT 槽"
      },
      {
        "type": "table",
        "headers": [
          "结构",
          "所在段",
          "作用"
        ],
        "rows": [
          [
            "PLT0",
            "只读代码段",
            "保存 link_map 与解析器入口，所有桩共用"
          ],
          [
            "PLT[n]",
            "只读代码段",
            "单个符号的跳转桩，首次负责触发解析"
          ],
          [
            "GOT[0..2]",
            "可写数据段",
            ".dynamic、link_map、解析器地址"
          ],
          [
            "GOT[n]",
            "可写数据段",
            "外部符号的真实地址，解析后被回填"
          ],
          [
            ".rela.plt",
            "只读数据段",
            "每个 GOT 槽对应的符号与重定位类型"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "为什么不能直接 call GOT",
        "text": "因为代码段只读，链接时无法把未知地址写进 call 指令；即使能写，也会让同一份库代码无法在不同进程间共享。PLT 把可变的部分隔离到数据段，代码段保持只读且可共享，这是动态链接能工作的前提。"
      },
      {
        "type": "p",
        "text": "延迟绑定的代价是首次调用要进解析器，收益是启动时不必解析从未用到的符号。对启动敏感的程序，这种摊薄很重要；对实时性敏感的程序，首次调用的抖动可能不可接受。LD_BIND_NOW=1 或链接时 -z now 会强制启动时全部解析。"
      },
      {
        "type": "p",
        "text": "安全加固与这套机制直接相关。Full RELRO 在启动时解析完全部符号，然后把 GOT 所在页改成只读，攻击者无法覆写函数指针；代价是失去延迟绑定。Partial RELRO 只保护 .got 的一部分。现代发行版默认多为 Full RELRO，这也是很多利用手法失效的原因。"
      },
      {
        "type": "p",
        "text": "观测手段很直接：objdump -d 看 .plt 段，readelf -r 看重定位条目，LD_DEBUG=bindings 看运行期绑定过程。若某个符号的调用异常慢，先确认它是否反复触发解析，通常意味着 GOT 被错误地重置，或者你用了 dlopen 后重新加载的库。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "PLT 下标与 GOT 槽如何对应"
      },
      {
        "type": "p",
        "text": "第 n 个 PLT 桩对应 .rela.plt 的第 n 条重定位，重定位里的 r_offset 指向对应 GOT 槽。桩里的 push 立即数就是这个下标，解析器据此知道该解析哪个符号。因此 .rela.plt 的顺序、PLT 桩的顺序、GOT 槽的顺序必须一致，链接器生成时会把它们绑定在一起。"
      },
      {
        "type": "table",
        "headers": [
          "症状",
          "常见原因",
          "检查手段"
        ],
        "rows": [
          [
            "首次调用明显变慢",
            "延迟绑定触发解析",
            "LD_DEBUG=bindings 观察"
          ],
          [
            "symbol lookup error",
            "符号版本或路径不匹配",
            "ldd、readelf -V、LD_LIBRARY_PATH"
          ],
          [
            "GOT 覆写崩溃",
            "RELRO 未开启或只保护了一部分",
            "checksec、readelf -l 看 GNU_RELRO"
          ],
          [
            "PLT 调用开销大",
            "高频小函数跨库调用",
            "-fno-plt、合并调用、静态链接"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "不要用 GOT 地址做函数比较",
        "text": "同一个函数在不同库、不同加载次序下可能拿到不同 PLT 或 GOT 地址；函数指针比较应比较真实地址，而不是桩地址。跨共享库传递函数指针时，注意符号插入可能让它指向另一个实现。"
      }
    ],
    "exercise": {
      "title": "PLT 与 GOT 解析轨迹",
      "brief": "按调用顺序模拟动态链接：首次调用分配 PLT 桩与 GOT 槽并触发解析，之后走 GOT 快路径，最后统计两张表与解析次数。",
      "requirements": [
        "读取调用次数 n，随后读取 n 个函数名（每行一个）",
        "PLT 桩从 1 开始编号，GOT 槽从 3 开始编号，0 到 2 预留给解析器",
        "每个符号在首次调用时分配桩与槽，输出 resolve 并计入解析次数",
        "同一符号再次调用复用已有编号，输出 fast 并计入快路径次数",
        "输出每行 call i name plt=N got=M resolve 或 fast，最后输出四项统计"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <map>\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    std::map<std::string, int> pltSlot;\n    std::map<std::string, int> gotSlot;\n    int nextPlt = 1;   // PLT0 留给解析器，普通桩从 1 开始\n    int nextGot = 3;   // GOT[0..2] 保留，普通槽从 3 开始\n    int resolvers = 0;\n    int fastCalls = 0;\n\n    for (int i = 1; i <= n; ++i) {\n        std::string name;\n        std::cin >> name;\n\n        // TODO: 首次调用分配 PLT 桩与 GOT 槽，并计一次解析\n        // TODO: 再次调用走 GOT 快路径\n        // TODO: 输出 call i name plt=N got=M resolve|fast\n        (void)name;\n    }\n\n    (void)nextPlt;\n    (void)nextGot;\n    std::cout << \"plt_stubs: \" << pltSlot.size() << '\\n';\n    std::cout << \"got_entries: \" << gotSlot.size() << '\\n';\n    std::cout << \"resolver_calls: \" << resolvers << '\\n';\n    std::cout << \"fast_calls: \" << fastCalls << '\\n';\n    return 0;\n}",
      "solution": "#include <iostream>\n#include <string>\n#include <map>\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    std::map<std::string, int> pltSlot;\n    std::map<std::string, int> gotSlot;\n    int nextPlt = 1;\n    int nextGot = 3;\n    int resolvers = 0;\n    int fastCalls = 0;\n\n    for (int i = 1; i <= n; ++i) {\n        std::string name;\n        std::cin >> name;\n\n        const bool first = pltSlot.find(name) == pltSlot.end();\n        if (first) {\n            pltSlot[name] = nextPlt++;\n            gotSlot[name] = nextGot++;\n            ++resolvers;\n        } else {\n            ++fastCalls;\n        }\n\n        std::cout << \"call \" << i << ' ' << name\n                  << \" plt=\" << pltSlot[name]\n                  << \" got=\" << gotSlot[name]\n                  << (first ? \" resolve\" : \" fast\") << '\\n';\n    }\n\n    std::cout << \"plt_stubs: \" << pltSlot.size() << '\\n';\n    std::cout << \"got_entries: \" << gotSlot.size() << '\\n';\n    std::cout << \"resolver_calls: \" << resolvers << '\\n';\n    std::cout << \"fast_calls: \" << fastCalls << '\\n';\n    return 0;\n}",
      "hint": "用两个 map 分别记录名字到 PLT 编号与 GOT 编号；判断首次调用只需查 PLT 表是否存在。编号只在首次分配时自增，后续调用直接复用。",
      "success": "你已经把一次外部调用的两条路径走了一遍。下一课比较延迟绑定与立即绑定，看这笔解析成本放在启动时还是首次调用时更合适。",
      "tests": [
        {
          "name": "首次解析与快路径",
          "stdin": "5\nprintf\nmalloc\nprintf\nfree\nmalloc\n",
          "expected": "call 1 printf plt=1 got=3 resolve\ncall 2 malloc plt=2 got=4 resolve\ncall 3 printf plt=1 got=3 fast\ncall 4 free plt=3 got=5 resolve\ncall 5 malloc plt=2 got=4 fast\nplt_stubs: 3\ngot_entries: 3\nresolver_calls: 3\nfast_calls: 2\n"
        },
        {
          "name": "重复调用同一符号",
          "stdin": "4\nfoo\nfoo\nfoo\nfoo\n",
          "expected": "call 1 foo plt=1 got=3 resolve\ncall 2 foo plt=1 got=3 fast\ncall 3 foo plt=1 got=3 fast\ncall 4 foo plt=1 got=3 fast\nplt_stubs: 1\ngot_entries: 1\nresolver_calls: 1\nfast_calls: 3\n"
        },
        {
          "name": "多符号交错调用",
          "stdin": "6\nopen\nread\nopen\nclose\nread\nwrite\n",
          "expected": "call 1 open plt=1 got=3 resolve\ncall 2 read plt=2 got=4 resolve\ncall 3 open plt=1 got=3 fast\ncall 4 close plt=3 got=5 resolve\ncall 5 read plt=2 got=4 fast\ncall 6 write plt=4 got=6 resolve\nplt_stubs: 4\ngot_entries: 4\nresolver_calls: 4\nfast_calls: 2\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "GOT 为什么必须位于可写的数据段？",
        "options": [
          "用来存放字符串常量",
          "保存运行期解析出来的真实地址，需要被回填",
          "保存栈帧指针",
          "供编译器做常量折叠"
        ],
        "answer": 1,
        "explanation": "解析器在首次调用后要把真实地址写进 GOT，因此它必须可写；代码段只读，只能放 PLT 桩。"
      },
      {
        "q": "首次调用一个尚未解析的外部函数时，会发生什么？",
        "options": [
          "直接跳到 libc 中的实现",
          "PLT 桩跳到 PLT0，解析器解析后回填 GOT",
          "加载器重新映射整个代码段",
          "编译器在运行期内联该函数"
        ],
        "answer": 1,
        "explanation": "首次调用走 PLT 桩的慢路径：压入符号索引、跳到 PLT0，由动态链接器解析并把地址写入 GOT。"
      }
    ],
    "interview": [
      {
        "q": "为什么动态链接的函数调用比静态链接慢？",
        "a": "多了一次间接跳转和一次 GOT 访存，首次还有解析开销；此外 PLT 阻碍了跨库内联。静态链接在链接期就能确定地址，编译器甚至能把小函数内联。差距在热路径上可测，但通常远小于算法与缓存的影响。"
      },
      {
        "q": "-fno-plt 做了什么，代价是什么？",
        "a": "它让调用点直接从 GOT 取地址并间接 call，省掉 PLT 桩这一跳，同时让编译器有机会做更多优化。代价是失去延迟绑定，GOT 必须在调用前解析，并且需要 GOT 可读；配合 -z now 使用时安全性与性能都更好。"
      }
    ]
  },
  {
    "id": "lazy-binding",
    "trackId": "systems",
    "title": "延迟绑定：把符号解析挪到第一次调用",
    "subtitle": "启动更快还是更可预测，LD_BIND_NOW 背后的取舍。",
    "difficulty": 3,
    "minutes": 34,
    "tags": [
      "lazy-binding",
      "PLT",
      "startup",
      "LD_BIND_NOW",
      "RELRO"
    ],
    "objectives": [
      "比较延迟绑定与立即绑定的成本分布",
      "解释首次调用抖动对交互式程序的影响",
      "说明 -z now 与 Full RELRO 的配合关系",
      "根据启动时间、实时性与安全要求选择绑定策略"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "延迟绑定把符号解析从加载时推迟到第一次调用。程序启动时，动态链接器只把 GOT 槽填成指向对应 PLT 桩的初始值；哪个函数第一次被调用，才真正去符号表里找地址并回填。思路是把成本摊到真正使用的地方，让启动路径只做最少的事。"
      },
      {
        "type": "p",
        "text": "代价模型很简单：立即绑定在启动时付出所有符号的解析成本，换来确定性和可预测的首次调用；延迟绑定把这些成本分散到首次调用点，启动更快，但首次调用会出现一次明显的抖动。总成本在所有符号都被调用时接近，差别主要在时间分布和失败时机。"
      },
      {
        "type": "code",
        "code": "# 延迟绑定（默认）：首次调用才解析\n./app\n\n# 立即绑定：启动时解析全部符号，失败也会立刻暴露\nLD_BIND_NOW=1 ./app\n\n# 链接期固化，配合 Full RELRO 把 GOT 变成只读\nclang++ -Wl,-z,now -Wl,-z,relro app.cpp -o app",
        "language": "bash",
        "title": "切换绑定时机"
      },
      {
        "type": "table",
        "headers": [
          "维度",
          "延迟绑定",
          "立即绑定"
        ],
        "rows": [
          [
            "启动时间",
            "更短",
            "更长，需要解析全部符号"
          ],
          [
            "首次调用",
            "有一次解析抖动",
            "稳定，无额外解析"
          ],
          [
            "缺符号",
            "用到才报错",
            "启动即失败"
          ],
          [
            "安全",
            "GOT 可写窗口更长",
            "配合 RELRO 后只读"
          ],
          [
            "适用",
            "客户端、冷启动敏感",
            "服务端、实时、加固"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "首帧抖动从哪里来",
        "text": "游戏或相机这类应用，第一帧可能触发大量首次调用：图形 API、解码器、日志。每个符号一次解析，累加起来就是几十毫秒的卡顿。常见做法是启动后预热关键路径，或在发布构建直接用 -z now 把成本前移。"
      },
      {
        "type": "p",
        "text": "延迟绑定还会改变错误的表现形式。某个符号在库里缺失，延迟绑定下只有走到那条调用才会崩，测试没覆盖就发现不了；立即绑定在启动时就报 symbol lookup error，失败更早也更接近根因。对可靠性要求高的服务，这一点往往比几毫秒启动时间更重要。"
      },
      {
        "type": "p",
        "text": "实现上，延迟绑定依赖 GOT 槽的初始值指向 PLT 桩，解析器需要知道这是第几个符号，所以桩里会压入索引并跳到 PLT0。解析完成后 GOT 被改写，后续调用直接命中。若开启了 Full RELRO，这一步必须在 mprotect 把 GOT 改为只读之前完成，于是只剩立即绑定一条路。"
      },
      {
        "type": "p",
        "text": "选择策略时先问三个问题：启动时间是否敏感、首次调用是否在用户可见路径上、是否要求快速失败。客户端冷启动通常选延迟绑定并做预热；服务端、实时系统、安全加固场景选立即绑定。两种模式可以按二进制分别配置，不必全项目统一。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "为什么总成本相同，体验却不同"
      },
      {
        "type": "p",
        "text": "解析成本是固定的，差别在它落在时间轴的哪里。启动时集中支付，用户看到的是应用启动慢一点；分散到首次调用，支付发生在交互过程中，体感更差。对冷启动敏感的产品，宁可把成本前移到启动阶段并做进度提示，也不要在点击按钮时卡一下。"
      },
      {
        "type": "table",
        "headers": [
          "场景",
          "建议",
          "理由"
        ],
        "rows": [
          [
            "移动端冷启动",
            "延迟绑定加关键路径预热",
            "减少启动期解析"
          ],
          [
            "实时音视频",
            "立即绑定",
            "避免首帧抖动"
          ],
          [
            "安全加固",
            "-z now 与 -z relro",
            "GOT 启动后只读"
          ],
          [
            "插件系统",
            "按需 dlopen 加延迟",
            "未加载插件不解析"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "用 LD_DEBUG=statistics 量化",
        "text": "LD_DEBUG=statistics 会打印重定位数量与耗时，LD_DEBUG=bindings 能看到每次绑定的符号。先用数据确认解析成本占比，再决定是否切换绑定策略；多数程序的解析开销远小于业务初始化。"
      }
    ],
    "exercise": {
      "title": "绑定策略成本模拟器",
      "brief": "读取符号解析成本与一段调用序列，分别按立即绑定和延迟绑定计算启动开销、解析次数与总成本。",
      "requirements": [
        "读取模式 L 或 E，随后读取符号数 n 与 n 行 name cost",
        "读取调用次数 m 与 m 个被调用符号名",
        "每次调用固定计 1 次开销；立即绑定的 startup 为全部解析成本之和",
        "延迟绑定 startup 为 0，符号在首次调用时解析并额外计入其 cost",
        "延迟绑定按首次使用顺序输出 bind 行，最后输出 mode、startup、resolved、total"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <map>\n#include <vector>\n\nint main() {\n    char mode = 'L';\n    if (!(std::cin >> mode)) return 0;\n\n    int n = 0;\n    std::cin >> n;\n    std::map<std::string, long long> resolveCost;\n    long long eagerStartup = 0;\n    for (int i = 0; i < n; ++i) {\n        std::string name;\n        long long cost = 0;\n        std::cin >> name >> cost;\n        resolveCost[name] = cost;\n        eagerStartup += cost;\n    }\n\n    int m = 0;\n    std::cin >> m;\n    std::vector<std::string> calls(m);\n    for (auto& name : calls) std::cin >> name;\n\n    // TODO: eager 模式在启动时解析全部符号，lazy 模式在首次调用时解析\n    // TODO: 每次调用都记 1 次固定开销；首次解析额外加上该符号的解析成本\n    // TODO: lazy 模式按首次使用顺序输出 bind 行\n    // TODO: 输出 mode / startup / resolved / total\n    (void)eagerStartup;\n    (void)calls;\n    (void)resolveCost;\n    return 0;\n}",
      "solution": "#include <iostream>\n#include <string>\n#include <map>\n#include <vector>\n\nint main() {\n    char mode = 'L';\n    if (!(std::cin >> mode)) return 0;\n\n    int n = 0;\n    std::cin >> n;\n    std::map<std::string, long long> resolveCost;\n    long long eagerStartup = 0;\n    for (int i = 0; i < n; ++i) {\n        std::string name;\n        long long cost = 0;\n        std::cin >> name >> cost;\n        resolveCost[name] = cost;\n        eagerStartup += cost;\n    }\n\n    int m = 0;\n    std::cin >> m;\n    std::vector<std::string> calls(m);\n    for (auto& name : calls) std::cin >> name;\n\n    const bool eager = (mode == 'E');\n    std::cout << \"mode: \" << (eager ? \"eager\" : \"lazy\") << '\\n';\n    std::cout << \"startup: \" << (eager ? eagerStartup : 0) << '\\n';\n\n    int resolved = 0;\n    long long total = 0;\n    if (eager) {\n        resolved = n;\n        total = eagerStartup + m;\n    } else {\n        std::map<std::string, bool> bound;\n        for (int i = 0; i < m; ++i) {\n            const std::string& name = calls[i];\n            ++total;\n            if (bound[name]) continue;\n            bound[name] = true;\n            ++resolved;\n            const auto it = resolveCost.find(name);\n            const long long cost = (it == resolveCost.end()) ? 0 : it->second;\n            total += cost;\n            std::cout << \"bind \" << name << \" at \" << (i + 1)\n                      << \" cost \" << cost << '\\n';\n        }\n    }\n\n    std::cout << \"resolved: \" << resolved << '\\n';\n    std::cout << \"total: \" << total << '\\n';\n    return 0;\n}",
      "hint": "先累加 eagerStartup，再按模式分支。延迟绑定用 bound 表判断是否首次；注意 total 里每次调用都要先加 1，再叠加解析成本。",
      "success": "你已经量化了两种绑定策略的取舍。把这一课与 PLT 与 GOT 连起来，就能完整解释一次外部调用从链接到运行的全过程。",
      "tests": [
        {
          "name": "延迟绑定全量使用",
          "stdin": "L\n2\nfoo 30\nbar 50\n4\nfoo foo bar foo\n",
          "expected": "mode: lazy\nstartup: 0\nbind foo at 1 cost 30\nbind bar at 3 cost 50\nresolved: 2\ntotal: 84\n"
        },
        {
          "name": "立即绑定与未用符号",
          "stdin": "E\n2\nfoo 30\nbaz 70\n2\nfoo foo\n",
          "expected": "mode: eager\nstartup: 100\nresolved: 2\ntotal: 102\n"
        },
        {
          "name": "延迟绑定乱序调用",
          "stdin": "L\n3\na 10\nb 20\nc 30\n4\nb a b a\n",
          "expected": "mode: lazy\nstartup: 0\nbind b at 1 cost 20\nbind a at 2 cost 10\nresolved: 2\ntotal: 34\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "LD_BIND_NOW=1 的效果是什么？",
        "options": [
          "禁用共享库加载",
          "启动时解析全部动态符号",
          "关闭地址随机化",
          "只解析 main 中的符号"
        ],
        "answer": 1,
        "explanation": "它让动态链接器在启动阶段完成所有重定位与符号绑定，而不是等到首次调用；缺符号会立刻暴露。"
      },
      {
        "q": "延迟绑定下，缺失的符号什么时候暴露？",
        "options": [
          "编译时",
          "静态链接时",
          "第一次调用该符号时",
          "永远不会暴露"
        ],
        "answer": 2,
        "explanation": "延迟绑定只在使用时解析，因此缺符号错误会推迟到首次调用，测试覆盖不到就可能漏到线上。"
      }
    ],
    "interview": [
      {
        "q": "为什么 Full RELRO 通常意味着放弃延迟绑定？",
        "a": "Full RELRO 在启动时解析完所有重定位，然后把 GOT 所在页设为只读。延迟绑定要求首次调用时还能改写 GOT，两者在时间上冲突。所以 -z relro 与 -z now 一起使用时，绑定必须在 mprotect 之前完成，等价于立即绑定。"
      },
      {
        "q": "客户端如何缓解延迟绑定带来的首帧卡顿？",
        "a": "在启动后、进入交互前主动触发关键路径的首次调用，把解析成本前移；或用 -z now 直接立即绑定。也可以减少跨库调用、合并小函数、用 -fno-plt 降低单次开销。关键是先用 LD_DEBUG=statistics 量化解析占比，避免优化错对象。"
      }
    ]
  }
];
