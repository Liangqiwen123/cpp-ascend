// Native Lab · 系统篇扩展包 2B：编译与目标文件的六个可运行实验。
// 全部归入 curriculum.js 的 systems-compile（编译与目标文件）。
// 所有练习都是纯 C++20 的 stdin/stdout 模拟，不依赖真实链接器、
// 归档工具或操作系统接口，可在任意桌面环境编译运行。
export const SYSTEMS_LAB_PLUS2_B_LESSONS = [
  {
    "id": "elf-segments",
    "trackId": "systems",
    "title": "ELF 段：加载器看到的另一张地图",
    "subtitle": "节服务于链接，段服务于映射：程序头表把权限、偏移与内存对齐绑在一起。",
    "difficulty": 3,
    "minutes": 34,
    "tags": [
      "ELF",
      "program-header",
      "segment",
      "p_align",
      "page"
    ],
    "objectives": [
      "区分节表与程序头表，说清链接器和加载器各自消费哪一张表",
      "用 p_offset 与 p_vaddr 的同余关系解释段对齐与文件空洞",
      "根据 FileSiz 与 MemSiz 的差值判断 .bss 与匿名零页的来源"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "同一份可执行文件有两套描述。节表把文件切成 .text、.rodata、.data、.bss，供链接器合并同类项；程序头表把文件切成若干 LOAD 段，供内核在 execve 时建立虚拟内存映射。readelf -S 读的是前者，readelf -l 读的是后者。链接器关心节，加载器只认段，两套视图的粒度不同，用途也不同。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "程序头表：内核真正读取的部分",
        "code": "$ readelf -l hello\n\nType           Offset   VirtAddr           PhysAddr           FileSiz  MemSiz   Flg Align\nPHDR           0x000040 0x0000000000000040 0x0000000000000040 0x0002d8 0x0002d8 R   0x8\nINTERP         0x000318 0x0000000000000318 0x0000000000000318 0x00001c 0x00001c R   0x1\nLOAD           0x000000 0x0000000000000000 0x0000000000000000 0x000618 0x000618 R E 0x1000\nLOAD           0x001000 0x0000000000001000 0x0000000000001000 0x0001c0 0x0001c0 RW  0x1000\nDYNAMIC        0x001dd0 0x0000000000001dd0 0x0000000000001dd0 0x0001e0 0x0001e0 RW  0x8\nGNU_STACK      0x000000 0x0000000000000000 0x0000000000000000 0x000000 0x000000 RW  0x10\n\n# 只有 LOAD 段会被 mmap；其余段描述加载器自己要做的事"
      },
      {
        "type": "table",
        "headers": [
          "段类型",
          "作用",
          "是否映射内存"
        ],
        "rows": [
          [
            "PHDR",
            "程序头表自身的位置与大小",
            "随第一个 LOAD 一起映射"
          ],
          [
            "INTERP",
            "动态加载器的路径字符串",
            "只读，供内核 exec 使用"
          ],
          [
            "LOAD",
            "真正的代码与数据",
            "是，按 Flg 设置页权限"
          ],
          [
            "DYNAMIC",
            "动态链接所需的表项",
            "是，通常在 RW 段内"
          ],
          [
            "GNU_STACK",
            "声明栈是否需要可执行",
            "否，只传递权限意图"
          ],
          [
            "GNU_RELRO",
            "重定位后需改为只读的范围",
            "是，启动时 mprotect"
          ]
        ]
      },
      {
        "type": "p",
        "text": "p_offset 与 p_vaddr 必须对 p_align 同余，也就是页内偏移完全一致。内核用 mmap 把文件区间 [p_offset, p_offset + p_filesz) 映射到 [p_vaddr, p_vaddr + p_filesz)，mmap 的偏移必须是页大小的整数倍，虚拟地址也必须页对齐；只有两者页内偏移一致，才能一次映射完成。链接器因此把 LOAD 段的文件偏移也按 p_align 对齐，必要时在文件里插入空洞。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "同余关系的手工验算",
        "code": "# 合法：页大小 0x1000，偏移与虚拟地址页内偏移都是 0\n0x2000 % 0x1000 = 0\n0x402000 % 0x1000 = 0\n\n# 合法：页内偏移都是 0x200\n0x1200 % 0x1000 = 0x200\n0x403200 % 0x1000 = 0x200\n\n# 非法：页内偏移不同，内核无法直接映射\n0x2100 % 0x1000 = 0x100\n0x403000 % 0x1000 = 0\n\n# 读 readelf -l 时，把 Offset 与 VirtAddr 的低位对比即可"
      },
      {
        "type": "p",
        "text": "FileSiz 与 MemSiz 的差值就是 .bss 一类 NOBITS 节的长度。p_filesz 到 .data 结束就停了，p_memsz 还要多出 .bss 的空间。内核建立映射时把最后一页超出文件的部分清零，后续整页用匿名零页补齐；进程第一次写入才触发缺页并分配物理页。这就是全局大数组不会撑大文件、却在进程里实实在在占用地址空间的原因。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "段权限就是页表权限",
        "text": "LOAD 段的 Flg 决定页表项：R E 可执行不可写，RW 可写不可执行。出现 RWX 段通常意味着链接脚本把代码和数据混在一起，或者用了 -z execstack。检查 readelf -l 的 Flg 列，比事后对着崩溃现场猜要省力得多。"
      },
      {
        "type": "p",
        "text": "默认链接脚本会把 .rodata 和 .text 放进同一个 R E 段：两者都只读，合起来少一个页对齐空洞，还能共享同一批页表项。代价是只读数据也落进了可执行映射，攻击面变大。-z separate-code 会把代码单独放一段，让 R E 段里不再出现字符串常量。段的划分是安全与体积的权衡，不是固定不变的自然规律。"
      },
      {
        "type": "list",
        "items": [
          "Flg 列：有没有不该出现的 W 或 X",
          "Align 列：是否大于页，Offset 与 VirtAddr 是否同余",
          "MemSiz 与 FileSiz 的差：能否对上 .bss 与 .tbss 的大小",
          "LOAD 段数量：段越多，页对齐造成的文件空洞越大"
        ]
      },
      {
        "type": "p",
        "text": "p_align 可以大于 4KB。设成 2MB 时，加载器有机会使用大页，减少 TLB miss；但文件偏移也必须按 2MB 对齐，中间的空洞会实打实占磁盘。多数发行版默认仍是 4KB，只在特定场景调整。看到 Align 为 0x200000 时，先确认文件是不是被对齐撑大，再判断大页收益是否值得。"
      },
      {
        "type": "table",
        "headers": [
          "现象",
          "先查什么",
          "常见结论"
        ],
        "rows": [
          [
            "写只读常量触发 SIGSEGV",
            "该地址落在哪个 LOAD 段",
            "页属于 R E 段，没有写权限"
          ],
          [
            "执行栈上数据崩溃",
            "GNU_STACK 的 Flg",
            "栈不可执行，N X 生效"
          ],
          [
            "mmap 失败 cannot map",
            "Offset 与 VirtAddr 是否同余",
            "链接脚本或对齐参数破坏了对齐"
          ],
          [
            "RSS 远小于 VSZ",
            "MemSiz 与已触碰页",
            ".bss 未写，按需调页尚未分配"
          ]
        ]
      },
      {
        "type": "p",
        "text": "非 PIE 可执行文件通常把第一个 LOAD 放在 0x400000，给空指针解引用留出不可映射的低地址；PIE 则从 0 开始，加载时整体加一个随机基址。段内相对关系不变，变的只是基址。调试时看到 0x55 或 0x7f 开头的高地址，多半是 PIE 加 ASLR 的结果，不要把它当成符号地址去硬编码。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "段对齐为什么按页而不是按节"
      },
      {
        "type": "p",
        "text": "mmap 的最小单位是页，段起点必须页对齐，否则内核无法把文件区间直接映射到目标虚拟地址。节的对齐只是链接期约束，通常 8 或 16 字节，远小于页；因此段内可以容纳大量节，但段与段之间一定按页拉开。一个段哪怕只有 1 字节内容，也要占一页文件和至少一页内存，这正是拆分 LOAD 段的成本。"
      },
      {
        "type": "table",
        "headers": [
          "节",
          "默认归属段",
          "权限",
          "备注"
        ],
        "rows": [
          [
            ".text",
            "第一个 LOAD",
            "R E",
            "指令"
          ],
          [
            ".rodata",
            "第一个 LOAD",
            "R E",
            "separate-code 时单独成段"
          ],
          [
            ".data",
            "第二个 LOAD",
            "RW",
            "有初值，占文件"
          ],
          [
            ".bss",
            "第二个 LOAD",
            "RW",
            "NOBITS，只占 MemSiz"
          ],
          [
            ".tdata / .tbss",
            "PT_TLS",
            "RW",
            "每个线程一份副本"
          ],
          [
            ".init_array",
            "RW LOAD",
            "RW",
            "RELRO 后可能被改为只读"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "ELF 段布局模拟器",
      "brief": "读取页大小与节列表，把节按权限归入两个 LOAD 段，模拟页对齐、段内偏移以及 FileSiz 与 MemSiz 的差异。",
      "requirements": [
        "先读 page，再读 n；随后 n 行：name size align kind flags，kind 为 P 或 N，flags 为 AX、A 或 WA",
        "flags 为 AX 或 A 的节归入 RE 段，flags 为 WA 的节归入 RW 段；段按 RE、RW 顺序排布",
        "每段虚拟地址从全局游标向上取整到 page 的倍数开始，段内节偏移按各自 align 向上取整",
        "P 节同时推进文件游标，N 节只推进内存游标，因此 filesz 可能小于 memsz",
        "按输入顺序输出每节的 seg 与 vaddr，再输出非空段的 vaddr、filesz、memsz 与 align"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    long long align = 1;\n    char kind = 'P';\n    std::string flags;\n    std::string segment;\n    long long offset = 0;\n    long long vaddr = 0;\n};\n\n[[maybe_unused]] static long long alignUp(long long value, long long align) {\n    // TODO: 把 value 向上取整到 align 的倍数\n    (void)align;\n    return value;\n}\n\nint main() {\n    long long page = 0;\n    if (!(std::cin >> page)) return 0;\n    if (page < 1) page = 1;\n\n    int n = 0;\n    std::cin >> n;\n    std::vector<Section> sections(static_cast<std::size_t>(n));\n    for (auto& section : sections) {\n        std::cin >> section.name >> section.size >> section.align >> section.kind >> section.flags;\n    }\n\n    long long memCursor[2] = {0, 0};\n    long long fileCursor[2] = {0, 0};\n    bool used[2] = {false, false};\n    const char* segName[2] = {\"RE\", \"RW\"};\n\n    for (auto& section : sections) {\n        const int slot = (section.flags == \"WA\") ? 1 : 0;\n        used[slot] = true;\n        section.segment = segName[slot];\n        // TODO: 用 alignUp 算出节在段内的偏移，并推进 memCursor\n        // TODO: kind 为 P 时还要推进 fileCursor，N 节只占内存\n        section.offset = 0;\n    }\n\n    long long segVaddr[2] = {0, 0};\n    [[maybe_unused]] long long cursor = 0;\n    for (int slot = 0; slot < 2; ++slot) {\n        if (!used[slot]) continue;\n        // TODO: 段基址按 page 向上取整，然后更新全局 cursor\n    }\n    (void)memCursor;\n    (void)fileCursor;\n\n    for (auto& section : sections) {\n        const int slot = (section.flags == \"WA\") ? 1 : 0;\n        section.vaddr = segVaddr[slot] + section.offset;\n        std::cout << section.name << \" seg=\" << section.segment\n                  << \" vaddr=\" << section.vaddr << '\\n';\n    }\n\n    for (int slot = 0; slot < 2; ++slot) {\n        if (!used[slot]) continue;\n        std::cout << \"LOAD \" << segName[slot]\n                  << \" vaddr=\" << segVaddr[slot]\n                  << \" filesz=\" << fileCursor[slot]\n                  << \" memsz=\" << memCursor[slot]\n                  << \" align=\" << page << '\\n';\n    }\n    return 0;\n}\n",
      "solution": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    long long align = 1;\n    char kind = 'P';\n    std::string flags;\n    std::string segment;\n    long long offset = 0;\n    long long vaddr = 0;\n};\n\nstatic long long alignUp(long long value, long long align) {\n    if (align <= 1) return value;\n    const long long rem = value % align;\n    return rem == 0 ? value : value + (align - rem);\n}\n\nint main() {\n    long long page = 0;\n    if (!(std::cin >> page)) return 0;\n    if (page < 1) page = 1;\n\n    int n = 0;\n    std::cin >> n;\n    std::vector<Section> sections(static_cast<std::size_t>(n));\n    for (auto& section : sections) {\n        std::cin >> section.name >> section.size >> section.align >> section.kind >> section.flags;\n    }\n\n    long long memCursor[2] = {0, 0};\n    long long fileCursor[2] = {0, 0};\n    bool used[2] = {false, false};\n    const char* segName[2] = {\"RE\", \"RW\"};\n\n    for (auto& section : sections) {\n        const int slot = (section.flags == \"WA\") ? 1 : 0;\n        used[slot] = true;\n        section.segment = segName[slot];\n        section.offset = alignUp(memCursor[slot], section.align);\n        memCursor[slot] = section.offset + section.size;\n        if (section.kind == 'P') {\n            const long long fileOffset = alignUp(fileCursor[slot], section.align);\n            fileCursor[slot] = fileOffset + section.size;\n        }\n    }\n\n    long long segVaddr[2] = {0, 0};\n    long long cursor = 0;\n    for (int slot = 0; slot < 2; ++slot) {\n        if (!used[slot]) continue;\n        segVaddr[slot] = alignUp(cursor, page);\n        cursor = segVaddr[slot] + memCursor[slot];\n    }\n\n    for (auto& section : sections) {\n        const int slot = (section.flags == \"WA\") ? 1 : 0;\n        section.vaddr = segVaddr[slot] + section.offset;\n        std::cout << section.name << \" seg=\" << section.segment\n                  << \" vaddr=\" << section.vaddr << '\\n';\n    }\n\n    for (int slot = 0; slot < 2; ++slot) {\n        if (!used[slot]) continue;\n        std::cout << \"LOAD \" << segName[slot]\n                  << \" vaddr=\" << segVaddr[slot]\n                  << \" filesz=\" << fileCursor[slot]\n                  << \" memsz=\" << memCursor[slot]\n                  << \" align=\" << page << '\\n';\n    }\n    return 0;\n}\n",
      "hint": "先按 flags 决定 slot，再分别维护 memCursor 与 fileCursor。段基址必须等所有节偏移确定后再算，因为 RE 段的 memsz 决定 RW 段的起点。",
      "success": "你已经能从节表推出加载视图。下一课换一个方向：用链接脚本主动决定每个节落在哪个地址。",
      "tests": [
        {
          "name": "常规两段布局",
          "stdin": "4096\n4\n.text 120 16 P AX\n.rodata 40 8 P A\n.data 16 8 P WA\n.bss 64 16 N WA\n",
          "expected": ".text seg=RE vaddr=0\n.rodata seg=RE vaddr=120\n.data seg=RW vaddr=4096\n.bss seg=RW vaddr=4112\nLOAD RE vaddr=0 filesz=160 memsz=160 align=4096\nLOAD RW vaddr=4096 filesz=16 memsz=80 align=4096\n"
        },
        {
          "name": "页对齐与段内对齐",
          "stdin": "64\n4\n.text 30 16 P AX\n.rodata 10 4 P A\n.data 7 8 P WA\n.bss 20 4 N WA\n",
          "expected": ".text seg=RE vaddr=0\n.rodata seg=RE vaddr=32\n.data seg=RW vaddr=64\n.bss seg=RW vaddr=72\nLOAD RE vaddr=0 filesz=42 memsz=42 align=64\nLOAD RW vaddr=64 filesz=7 memsz=28 align=64\n"
        },
        {
          "name": "只有只读代码段",
          "stdin": "4096\n2\n.text 100 32 P AX\n.rodata 12 1 P A\n",
          "expected": ".text seg=RE vaddr=0\n.rodata seg=RE vaddr=100\nLOAD RE vaddr=0 filesz=112 memsz=112 align=4096\n"
        },
        {
          "name": "综合：段内空洞与尾部 BSS",
          "stdin": "256\n5\n.text 200 16 P AX\n.rodata 8 8 P A\n.data 24 8 P WA\n.bss 40 32 N WA\n.tdata 16 16 P WA\n",
          "expected": ".text seg=RE vaddr=0\n.rodata seg=RE vaddr=200\n.data seg=RW vaddr=256\n.bss seg=RW vaddr=288\n.tdata seg=RW vaddr=336\nLOAD RE vaddr=0 filesz=208 memsz=208 align=256\nLOAD RW vaddr=256 filesz=48 memsz=96 align=256\n"
        },
        {
          "name": "综合：零长度节与纯 BSS 段",
          "stdin": "16\n4\n.b 5 16 P AX\n.a 0 1 P AX\n.c 0 8 P A\n.d 4 4 N WA\n",
          "expected": ".b seg=RE vaddr=0\n.a seg=RE vaddr=5\n.c seg=RE vaddr=8\n.d seg=RW vaddr=16\nLOAD RE vaddr=0 filesz=8 memsz=8 align=16\nLOAD RW vaddr=16 filesz=0 memsz=4 align=16\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "程序头表里 p_filesz 小于 p_memsz，最可能的原因是什么？",
        "options": [
          "文件被压缩，加载时再解压",
          "加载器会丢弃段尾的对齐填充",
          "段里有 .bss 这类 NOBITS 节，只占内存不占文件",
          "p_memsz 包含了整个进程的堆空间"
        ],
        "answer": 2,
        "explanation": ".bss 在节表里是 NOBITS，文件偏移不前进，但 p_memsz 必须覆盖它。差值就是需要由零页补齐的部分。"
      },
      {
        "q": "p_offset 与 p_vaddr 必须满足同余关系，根本原因是？",
        "options": [
          "mmap 以页为单位映射，文件偏移与虚拟地址的页内偏移必须一致",
          "链接器习惯把两者设成相等",
          "ELF 规范强制两者逐字节相等",
          "CPU 要求所有段地址连续"
        ],
        "answer": 0,
        "explanation": "mmap 的 offset 必须页对齐，映射目标也必须页对齐；只有页内偏移相同，文件区间才能直接对应到虚拟地址区间。"
      }
    ],
    "interview": [
      {
        "q": "readelf -l 看到一个 LOAD 段的 Flg 是 RWE，你会怎么排查和修复？",
        "a": "先确认是不是 -z execstack 或嵌套函数的 trampoline 把栈/代码段标成了可执行；再看链接脚本是否把 .text、.data、.bss 塞进同一个段。修复方向是拆段：代码放 R E，数据放 RW，必要时用 PHDRS 或 -z separate-code；JIT 场景应显式 mprotect，而不是让整个段长期 RWX。"
      },
      {
        "q": "两个可执行文件的 LOAD 段数量不同，为什么 RSS 可能几乎一样？",
        "a": "RSS 只统计真正触碰过的页。段多会拉大 VSZ 和文件空洞，但如果新增段里的页从未被读写，就不会分配物理页；反过来，段少但热数据集中，RSS 可能更高。判断内存占用要看实际触碰的页，而不是段数量。"
      }
    ]
  },
  {
    "id": "linker-script",
    "trackId": "systems",
    "title": "链接脚本：亲手安排每一段的地址",
    "subtitle": "MEMORY 划地盘，SECTIONS 排座位，location counter 决定谁落在哪里。",
    "difficulty": 3,
    "minutes": 37,
    "tags": [
      "linker-script",
      "MEMORY",
      "SECTIONS",
      "LMA",
      "map"
    ],
    "objectives": [
      "读懂 MEMORY 与 SECTIONS 的基本结构，说清 origin、length 与 location counter 的关系",
      "解释 ALIGN 产生的填充如何消耗区域预算并导致 overflow",
      "区分 VMA 与 LMA，说明启动代码为什么必须搬运 .data"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "链接器默认使用一份内置脚本，决定节的排列、对齐、入口符号以及程序头。clang 或 gcc 驱动把脚本隐式传给 ld，加 -Wl,--verbose 可以把它打印出来。嵌入式与引导程序会用 -T 换成自己的脚本，把代码放进 Flash、数据放进 RAM，因为默认脚本的地址布局在裸机上根本不可用。"
      },
      {
        "type": "code",
        "language": "ld",
        "title": "一个能跑在裸机上的最小脚本",
        "code": "MEMORY\n{\n    FLASH (rx)  : ORIGIN = 0x08000000, LENGTH = 256K\n    RAM   (rwx) : ORIGIN = 0x20000000, LENGTH = 64K\n}\n\nSECTIONS\n{\n    .text : {\n        KEEP(*(.vectors))\n        *(.text*)\n        *(.rodata*)\n    } > FLASH\n\n    .data : {\n        _sdata = .;\n        *(.data*)\n        _edata = .;\n    } > RAM AT > FLASH\n\n    .bss : {\n        _sbss = .;\n        *(.bss*)\n        *(COMMON)\n        _ebss = .;\n    } > RAM\n\n    _sidata = LOADADDR(.data);\n}"
      },
      {
        "type": "p",
        "text": "点号 . 是 location counter，也就是当前地址游标。输出节开始时它等于区域游标或显式给出的地址，每放入一个输入节就前进该节大小；ALIGN(n) 把游标向上取整到 n 的倍数，跳过的字节就是填充。填充同样消耗区域预算，所以在紧凑区域里，一个 64 字节对齐的要求可能让后面的节直接溢出。"
      },
      {
        "type": "table",
        "headers": [
          "语法元素",
          "作用",
          "容易踩的坑"
        ],
        "rows": [
          [
            "MEMORY",
            "声明区域的名字、起始与长度",
            "属性 rx/rwx 只是声明，不改变硬件权限"
          ],
          [
            "> region",
            "把输出节放进区域",
            "区域名拼错会报 not declared"
          ],
          [
            "AT > region",
            "单独指定加载地址 LMA",
            "忘记搬运代码，运行读到 Flash 旧值"
          ],
          [
            "ALIGN(n)",
            "游标向上取整到 n 的倍数",
            "填充计入 used，紧凑区域易溢出"
          ],
          [
            "KEEP",
            "阻止 --gc-sections 回收",
            "漏掉中断向量表，运行即崩"
          ],
          [
            "PROVIDE",
            "符号未定义时才定义",
            "与 C 里的强定义同名会被忽略"
          ],
          [
            "ASSERT",
            "链接期条件检查",
            "表达式写错时反而掩盖问题"
          ]
        ]
      },
      {
        "type": "p",
        "text": "区域放不下时 ld 报 region FLASH overflowed by N bytes。N 包含对齐填充，不只是节大小之和。默认情况下链接仍会产出文件，但地址已经越界，烧录后必然出错；加 --fatal-warnings 或 ASSERT 可以把警告升级为失败。定位时把 map 文件里该区域的 used 与 length 对比，再逐节看是谁吃掉了预算。"
      },
      {
        "type": "code",
        "language": "cpp",
        "title": "启动代码按脚本符号搬运 .data",
        "code": "extern char _sdata[];\nextern char _edata[];\nextern char _sidata[];\n\nvoid copy_data() {\n    char* dst = _sdata;\n    const char* src = _sidata;\n    while (dst < _edata) {\n        *dst++ = *src++;\n    }\n}\n\nvoid zero_bss() {\n    extern char _sbss[], _ebss[];\n    for (char* p = _sbss; p < _ebss; ++p) *p = 0;\n}"
      },
      {
        "type": "p",
        "text": ".data 的初值必须保存在非易失存储里，运行时又必须可写，于是一节两址：VMA 是运行地址，落在 RAM；LMA 是加载地址，落在 FLASH。启动代码按 _sidata、_sdata、_edata 把初值搬过去，再把 .bss 清零。链接脚本用 AT> 表达这个关系，objdump -h 会同时显示 VMA 与 LMA 两列，两个值不同就说明存在搬运。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "不要把 .bss 放进只读区域",
        "text": "NOBITS 不占文件，但加载器仍要按 memsz 分配内存；若区域对应只读 Flash，对 .bss 的写入会失败，表现为莫名的 HardFault。正确做法是把 .bss 放进 RAM，并由启动代码清零。"
      },
      {
        "type": "p",
        "text": "链接时加 -Wl,-Map=app.map，map 会列出每个输出节的地址、大小、来源输入节，以及每个符号的最终地址。地址错乱时 map 比反汇编更快：先确认节落在预期区域，再看符号是否被脚本改写，最后核对 used 是否与预期一致。加 -Wl,--print-memory-usage 还能直接打印每个区域的占用百分比。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "生成 map 并查看区域占用",
        "code": "$ clang++ -T board.ld -Wl,-Map=app.map -Wl,--print-memory-usage main.cpp -o app\nMemory region         Used Size  Region Size  %age Used\n           FLASH:      152 KB       256 KB     59.38%\n             RAM:       18 KB        64 KB     28.13%\n\n$ grep -A 6 '\\.data' app.map"
      },
      {
        "type": "p",
        "text": "PROVIDE(_etext = .) 只在符号尚未定义时生效，避免与 C 里的强定义冲突。边界符号让运行时代码知道段的范围，但链接器不携带类型信息，只给地址，所以声明时必须自己保证指针或数组类型匹配。符号名写错不会报错，只会在运行时得到 0 或野地址。"
      },
      {
        "type": "list",
        "items": [
          "用 -Wl,--verbose 打印默认脚本，确认区域与节顺序",
          "看 map 里的 used 与 length，对照 overflow 提示",
          "objdump -h 核对 VMA 与 LMA 是否如预期",
          "nm 检查 _sdata、_edata、_sidata 是否都落在区域内",
          "确认启动代码真的拷贝了 .data 并清零了 .bss"
        ]
      },
      {
        "type": "table",
        "headers": [
          "报错或现象",
          "根因",
          "处理"
        ],
        "rows": [
          [
            "region overflowed by N bytes",
            "预算不足或对齐填充过大",
            "缩小节、放宽对齐、扩大区域"
          ],
          [
            "undefined symbol _sdata",
            "脚本没 PROVIDE 或 C 未 extern",
            "补符号声明并核对拼写"
          ],
          [
            "section .foo not found",
            "输入节名不匹配",
            "用 -ffunction-sections 后名字变成 .text.foo"
          ],
          [
            "memory region not declared",
            "MEMORY 名字拼错或缺失",
            "核对区域声明与 > 后的名字"
          ],
          [
            "LOAD segment with RWX",
            "代码与数据混在同一区域",
            "拆区域或调整节归属"
          ]
        ]
      },
      {
        "type": "p",
        "text": "对齐不只是美观问题。Cortex-M 的 MPU 区域按 2 的幂对齐，栈顶按 8 字节对齐，DMA 缓冲区常要求 32 字节或缓存行对齐。把这些约束写进脚本，再用 ASSERT 检查，比写在文档里可靠：约束被破坏时链接期就失败，而不是等到现场 HardFault 再回头猜。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "VMA 与 LMA 分离后，调试信息指向哪一个"
      },
      {
        "type": "p",
        "text": "DWARF 里的地址是 VMA，也就是变量运行时所在的 RAM 地址；LMA 只描述烧录时字节放在哪里。用 gdb 连板子调试，看到的是 VMA，这和符号表一致。反过来，从 Flash 镜像里直接按地址取初值，必须按 LMA 换算，否则读到的是相邻的代码或常量。理解两个地址的分工，才能解释为什么 objdump -h 里 .data 的 VMA 在 RAM、LMA 却在 Flash。"
      },
      {
        "type": "table",
        "headers": [
          "区域",
          "典型内容",
          "属性",
          "备注"
        ],
        "rows": [
          [
            "FLASH",
            ".text、.rodata、.data 初值",
            "rx",
            "只读，掉电保留"
          ],
          [
            "RAM",
            ".data、.bss、heap、stack",
            "rwx",
            "启动时初始化"
          ],
          [
            "CCM / TCM",
            "热代码或中断栈",
            "rwx",
            "零等待，容量小"
          ],
          [
            "备份域",
            "RTC 变量、掉电计数",
            "rw",
            "需单独脚本与初始化"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "内存区域布置器",
      "brief": "读取若干内存区域与待放置的节，按输入顺序模拟 location counter、对齐填充与区域溢出。",
      "requirements": [
        "先读 m，再读 m 行：name origin length；随后读 k 与 k 行：name size align region",
        "按输入顺序放置：addr 等于区域当前游标向上取整到 align 的倍数",
        "若 addr + size 超过 origin + length，输出 overflow 与 overflow_by，且不推进游标",
        "区域名不存在时输出 unknown，不参与后续统计",
        "最后按输入顺序输出每个区域的 used（游标减起点）与 free（length 减 used）"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Region {\n    std::string name;\n    long long origin = 0;\n    long long length = 0;\n    long long cursor = 0;\n};\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    long long align = 1;\n    std::string region;\n};\n\n[[maybe_unused]] static long long alignUp(long long value, long long align) {\n    // TODO: 把 value 向上取整到 align 的倍数\n    (void)align;\n    return value;\n}\n\nint main() {\n    int regionCount = 0;\n    if (!(std::cin >> regionCount)) return 0;\n    std::vector<Region> regions(static_cast<std::size_t>(regionCount));\n    for (auto& region : regions) {\n        std::cin >> region.name >> region.origin >> region.length;\n        region.cursor = region.origin;\n    }\n\n    int sectionCount = 0;\n    std::cin >> sectionCount;\n    std::vector<Section> sections(static_cast<std::size_t>(sectionCount));\n    for (auto& section : sections) {\n        std::cin >> section.name >> section.size >> section.align >> section.region;\n    }\n\n    for (const auto& section : sections) {\n        Region* owner = nullptr;\n        for (auto& region : regions) {\n            if (region.name == section.region) { owner = &region; break; }\n        }\n        if (owner == nullptr) {\n            std::cout << section.name << \" unknown region=\" << section.region << '\\n';\n            continue;\n        }\n\n        const long long addr = owner->cursor;  // TODO: 游标按 section.align 向上取整\n        [[maybe_unused]] const long long limit = owner->origin + owner->length;\n        // TODO: 若 addr + size 超过 limit，输出 overflow 与 overflow_by，不推进游标\n        // TODO: 否则推进游标并输出 addr、end、region\n        std::cout << section.name << \" addr=\" << addr\n                  << \" end=\" << owner->cursor\n                  << \" region=\" << section.region << '\\n';\n    }\n\n    for (const auto& region : regions) {\n        const long long used = region.cursor - region.origin;\n        std::cout << \"region \" << region.name\n                  << \" used=\" << used\n                  << \" free=\" << (region.length - used) << '\\n';\n    }\n    return 0;\n}\n",
      "solution": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Region {\n    std::string name;\n    long long origin = 0;\n    long long length = 0;\n    long long cursor = 0;\n};\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    long long align = 1;\n    std::string region;\n};\n\nstatic long long alignUp(long long value, long long align) {\n    if (align <= 1) return value;\n    const long long rem = value % align;\n    return rem == 0 ? value : value + (align - rem);\n}\n\nint main() {\n    int regionCount = 0;\n    if (!(std::cin >> regionCount)) return 0;\n    std::vector<Region> regions(static_cast<std::size_t>(regionCount));\n    for (auto& region : regions) {\n        std::cin >> region.name >> region.origin >> region.length;\n        region.cursor = region.origin;\n    }\n\n    int sectionCount = 0;\n    std::cin >> sectionCount;\n    std::vector<Section> sections(static_cast<std::size_t>(sectionCount));\n    for (auto& section : sections) {\n        std::cin >> section.name >> section.size >> section.align >> section.region;\n    }\n\n    for (const auto& section : sections) {\n        Region* owner = nullptr;\n        for (auto& region : regions) {\n            if (region.name == section.region) { owner = &region; break; }\n        }\n        if (owner == nullptr) {\n            std::cout << section.name << \" unknown region=\" << section.region << '\\n';\n            continue;\n        }\n        const long long addr = alignUp(owner->cursor, section.align);\n        const long long limit = owner->origin + owner->length;\n        if (addr + section.size > limit) {\n            std::cout << section.name << \" overflow region=\" << section.region\n                      << \" addr=\" << addr\n                      << \" overflow_by=\" << (addr + section.size - limit) << '\\n';\n            continue;\n        }\n        owner->cursor = addr + section.size;\n        std::cout << section.name << \" addr=\" << addr\n                  << \" end=\" << owner->cursor\n                  << \" region=\" << section.region << '\\n';\n    }\n\n    for (const auto& region : regions) {\n        const long long used = region.cursor - region.origin;\n        std::cout << \"region \" << region.name\n                  << \" used=\" << used\n                  << \" free=\" << (region.length - used) << '\\n';\n    }\n    return 0;\n}\n",
      "hint": "游标初始等于 origin。对齐用向上取整，别用整除；溢出后保持游标不变，这样后续节仍按原位置继续尝试。",
      "success": "你已经能用脚本思维解释每一个地址。下一课看静态库：同样的符号解析，在归档文件里如何按需抽取。",
      "tests": [
        {
          "name": "常规两区域",
          "stdin": "2\nFLASH 134217728 262144\nRAM 536870912 65536\n5\n.text 12000 16 FLASH\n.rodata 3000 8 FLASH\n.data 2000 8 RAM\n.bss 4000 16 RAM\n.heap 8192 8 RAM\n",
          "expected": ".text addr=134217728 end=134229728 region=FLASH\n.rodata addr=134229728 end=134232728 region=FLASH\n.data addr=536870912 end=536872912 region=RAM\n.bss addr=536872912 end=536876912 region=RAM\n.heap addr=536876912 end=536885104 region=RAM\nregion FLASH used=15000 free=247144\nregion RAM used=14192 free=51344\n"
        },
        {
          "name": "对齐填充",
          "stdin": "1\nROM 4096 256\n3\n.a 3 8 ROM\n.b 5 4 ROM\n.c 10 16 ROM\n",
          "expected": ".a addr=4096 end=4099 region=ROM\n.b addr=4100 end=4105 region=ROM\n.c addr=4112 end=4122 region=ROM\nregion ROM used=26 free=230\n"
        },
        {
          "name": "区域溢出",
          "stdin": "1\nRAM 0 32\n3\n.a 16 8 RAM\n.b 16 8 RAM\n.c 4 1 RAM\n",
          "expected": ".a addr=0 end=16 region=RAM\n.b addr=16 end=32 region=RAM\n.c overflow region=RAM addr=32 overflow_by=4\nregion RAM used=32 free=0\n"
        },
        {
          "name": "综合：未知区域与溢出后继续",
          "stdin": "2\nA 1000 100\nB 2000 64\n4\n.x 40 8 A\n.y 16 32 Z\n.z 100 4 A\n.w 4 8 B\n",
          "expected": ".x addr=1000 end=1040 region=A\n.y unknown region=Z\n.z overflow region=A addr=1040 overflow_by=40\n.w addr=2000 end=2004 region=B\nregion A used=40 free=60\nregion B used=4 free=60\n"
        },
        {
          "name": "综合：长对齐挤爆紧凑区域",
          "stdin": "1\nTIGHT 7 64\n4\n.hdr 1 1 TIGHT\n.code 6 8 TIGHT\n.ro 1 64 TIGHT\n.vec 8 32 TIGHT\n",
          "expected": ".hdr addr=7 end=8 region=TIGHT\n.code addr=8 end=14 region=TIGHT\n.ro addr=64 end=65 region=TIGHT\n.vec overflow region=TIGHT addr=96 overflow_by=33\nregion TIGHT used=58 free=6\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "location counter 遇到 ALIGN(16) 时会怎样？",
        "options": [
          "直接报错，要求手工填充",
          "把下一个节的大小改成 16",
          "重新排序输入节以获得更紧凑的布局",
          "把当前地址向上取整到 16 的倍数，跳过的字节成为填充"
        ],
        "answer": 3,
        "explanation": "ALIGN 只移动游标，不改变节内容；跳过的字节仍然占用区域预算，所以 used 会包含填充。"
      },
      {
        "q": ".data 的 LMA 与 VMA 不同，根本原因是什么？",
        "options": [
          "调试信息需要两个地址",
          "初值存放在非易失的 Flash，运行时变量必须位于可写的 RAM",
          "链接器为了缓存友好随机分配",
          "共享库要求两份副本"
        ],
        "answer": 1,
        "explanation": "VMA 是运行地址，LMA 是加载地址。启动代码按脚本提供的边界符号把初值从 Flash 搬到 RAM，之后所有访问都用 VMA。"
      }
    ],
    "interview": [
      {
        "q": "如果链接脚本把 .text 与 .data 放进同一个 RAM 区域，会带来什么问题？",
        "a": "权限被合并，无法给代码页设置只读，W^X 失效；启动时的 .data 初始化与代码加载纠缠在一起，map 难以阅读；运行期写越界可能直接改坏指令。正确做法是按权限分区域，代码放 rx，数据放 rw，确实需要 RAM 执行时再单独安排并显式说明理由。"
      },
      {
        "q": "map 文件里某区域的 used 明显大于所有节大小之和，可能是什么原因？",
        "a": "对齐填充是首要嫌疑：每个 ALIGN 和每个节的 align 都会留下空隙，used 是游标差，不是节大小之和。其次是脚本里显式留白、符号占用或段间空洞。把 used 与逐节累加值对比，再用 ALIGN 的位置倒推，通常能定位到具体那一次对齐。"
      }
    ]
  },
  {
    "id": "archive-link",
    "trackId": "systems",
    "title": "静态库：归档、符号索引与按需抽取",
    "subtitle": "链接器不会把 .a 整个搬走，它像点菜一样只取需要的成员。",
    "difficulty": 3,
    "minutes": 36,
    "tags": [
      "archive",
      "ar",
      "ranlib",
      "static-link",
      "undefined-reference"
    ],
    "objectives": [
      "说清 .a 的构成：成员目标文件与符号索引各自的作用",
      "复述链接器抽取成员的规则与反复扫描的终止条件",
      "判断 undefined reference 是缺库、顺序错误还是根本没有定义"
    ],
    "concepts": [
      {
        "type": "p",
        "text": ".a 是 ar 归档格式：一串成员，通常每个成员是一个 .o，外加一份符号索引。索引记录每个全局符号由哪个成员定义，链接器据此快速判断某个成员是否值得展开，而不必逐个解析全部目标文件。索引缺失时 ld 会提示 archive has no index; run ranlib，随后退化成线性扫描，大库的链接时间明显变长。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "创建、查看与修复归档",
        "code": "$ clang++ -c math.cpp -o math.o\n$ ar rcs libmath.a math.o      # r 插入，c 创建，s 建索引\n$ ar t libmath.a               # 列出成员\nmath.o\n$ nm -s libmath.a              # 打印成员符号与索引\n$ ranlib libmath.a             # 单独重建索引"
      },
      {
        "type": "p",
        "text": "链接器维护一个未定义符号集合。它按顺序扫描归档成员：若某成员定义了集合中的符号，就把整个成员拉进链接，再把该成员的未定义符号并入集合；然后继续扫描，直到一轮没有任何成员被拉入为止。抽取单位是成员而不是符号：一个 .o 里有十个函数，只要需要其中一个，十个都会进入最终产物。"
      },
      {
        "type": "table",
        "headers": [
          "成员情况",
          "是否抽取",
          "原因"
        ],
        "rows": [
          [
            "定义了当前未定义的符号",
            "抽取",
            "成员能消除一个未定义引用"
          ],
          [
            "只定义已经被满足的符号",
            "跳过",
            "再拉进来会造成重复定义"
          ],
          [
            "只引用别的成员，没有新定义",
            "跳过",
            "无法解决当前缺失"
          ],
          [
            "定义了弱符号且被引用",
            "抽取",
            "弱定义也能满足普通的未定义引用"
          ],
          [
            "完全未被引用",
            "跳过",
            "不进入最终产物"
          ]
        ]
      },
      {
        "type": "p",
        "text": "GNU ld 从左到右处理命令行上的库：处理完一个库就继续下一个，不会自动回头。因此 -lfoo 必须放在引用它的目标文件之后；两个库互相依赖时，要么调整顺序，要么用 --start-group 与 --end-group 让 ld 反复扫描组内成员直到收敛。顺序问题在小型项目里常被掩盖，等到拆出公共库才集中爆发。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "顺序错误的典型现象与修法",
        "code": "# 失败：库排在目标文件之前\n$ clang++ -lmath main.o -o app\n# 报错：undefined reference to add\n\n# 修复：把库放到引用者之后\n$ clang++ main.o -lmath -o app\n\n# 循环依赖：让 ld 反复扫描组内成员\n$ clang++ main.o -Wl,--start-group -la -lb -Wl,--end-group -o app"
      },
      {
        "type": "p",
        "text": "成员粒度是静态库膨胀的常见原因。工具库如果把所有功能塞进一个巨大的 .o，调用方只用一个函数也会把全部代码带进来。源头做法是按功能拆成多个 .o，让链接器只抽取需要的成员；兜底做法是配合 -ffunction-sections 与 --gc-sections，在链接期再删掉成员内部没被引用的函数。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "模板与 inline 函数不在归档里等你去抽",
        "text": "模板实例化和 inline 函数在使用方翻译单元生成，不会因为库里存在同名定义就自动可用；只有显式实例化才需要库提供符号。反过来，头文件里的 static 函数每个翻译单元各有一份，容易造成体积膨胀与地址不一致，却与归档抽取无关。"
      },
      {
        "type": "p",
        "text": "声明为 weak 的未定义符号不会强制解析：链接器允许它保持未定义，运行时地址为 0。这让可选功能可以在不引入强依赖的情况下探测，例如声明 weak 的 plugin_init 并在调用前判断地址是否为空。代价是拼写错误不会在链接期暴露，只会在运行时安静地跳过。"
      },
      {
        "type": "p",
        "text": "两个归档互相引用时，单遍扫描会失败：先扫描的库把符号留给后一个库，后一个库又需要前一个库的符号，但前一个库已经处理完毕。--start-group 与 --end-group 让组内库被反复扫描，直到不再抽取成员。它解决的是扫描顺序问题，符号真的缺失时仍然报 undefined reference。"
      },
      {
        "type": "table",
        "headers": [
          "错误信息",
          "根因",
          "处理方式"
        ],
        "rows": [
          [
            "undefined reference to foo",
            "没有定义、库顺序错或库没链上",
            "nm -A 确认定义，调整 -l 位置"
          ],
          [
            "multiple definition of foo",
            "两个强定义，常见于头文件里写函数体",
            "加 inline 或移到单个源文件"
          ],
          [
            "archive has no index; run ranlib",
            "符号索引丢失",
            "ranlib 重建，或 ar s"
          ],
          [
            "cannot find -lfoo",
            "搜索路径或库名错误",
            "补 -L 路径，确认文件名"
          ],
          [
            "undefined reference to vtable for X",
            "虚函数或析构未定义",
            "补齐定义，检查键函数"
          ]
        ]
      },
      {
        "type": "p",
        "text": "nm -A libfoo.a 会按成员列出符号，-A 表示同时打印归档名。先定位符号属于哪个成员，再用 ar x 解包、objdump -dr 看它的引用，多数链接问题到这一步就能定性：符号根本不存在，还是存在但没被抽取。比起反复改编译命令试错，这条路径稳定得多。"
      },
      {
        "type": "p",
        "text": "静态库与共享库的取舍取决于部署模型。静态库在链接期把成员复制进产物，部署简单、启动无解析开销，但升级要重新链接，多进程也无法共享代码页；共享库在加载期映射，体积小、可共享，却引入版本与搜索路径问题。先明确发布与升级方式，再谈性能数字。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "用 --trace-symbol 观察抽取过程",
        "text": "链接时加 -Wl,--trace-symbol=foo，ld 会打印该符号在哪个文件被引用、由哪个成员满足。它比读 map 更直接，适合确认某个成员到底有没有被拉进来。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "为什么把 -lfoo 放在前面会失败，而 --start-group 能救"
      },
      {
        "type": "p",
        "text": "ld 是流式处理：读到 main.o 时收集未定义符号，读到 -lfoo 时才会尝试用归档满足它们。若 -lfoo 出现在 main.o 之前，当时没有任何未定义引用，归档被直接跳过，之后再出现引用也没人回头处理。--start-group 把一组库放进循环，反复扫描，直到一轮没有新成员被抽取，本质上是用重复扫描换取顺序无关。"
      },
      {
        "type": "table",
        "headers": [
          "形态",
          "何时解析",
          "体积",
          "升级",
          "典型场景"
        ],
        "rows": [
          [
            "目标文件 .o",
            "链接期直接合并",
            "最大",
            "重新链接",
            "单模块小工具"
          ],
          [
            "静态库 .a",
            "链接期按需抽取",
            "较大",
            "重新链接",
            "嵌入式、单文件发布"
          ],
          [
            "共享库 .so",
            "加载期映射与重定位",
            "最小",
            "替换文件",
            "桌面与服务器多进程"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "静态库抽取模拟器",
      "brief": "读取归档成员的定义与引用，从主目标文件的未定义符号出发，模拟链接器反复扫描、按需抽取成员的过程。",
      "requirements": [
        "先读 m，再读 m 行：name defs undefs，符号列表用逗号分隔，没有符号写 -",
        "随后读一行主目标：mainName defs undefs，它的定义先进入已定义集合",
        "反复按归档顺序扫描未被抽取的成员，若成员定义了任一当前未定义的符号就抽取它，输出 pull 加成员名",
        "抽取后把成员的定义加入已定义集合，把它的未定义符号按顺序追加到待解析队列（去重）",
        "一轮扫描没有任何抽取时停止，按队列顺序输出仍未定义的符号，每行 undefined 加符号名，最后输出 done"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n\nstatic std::vector<std::string> splitList(const std::string& text) {\n    std::vector<std::string> out;\n    if (text == \"-\") return out;\n    std::string current;\n    for (const char ch : text) {\n        if (ch == ',') {\n            if (!current.empty()) out.push_back(current);\n            current.clear();\n        } else {\n            current += ch;\n        }\n    }\n    if (!current.empty()) out.push_back(current);\n    return out;\n}\n\n[[maybe_unused]] static bool contains(const std::vector<std::string>& items, const std::string& value) {\n    for (const auto& item : items) {\n        if (item == value) return true;\n    }\n    return false;\n}\n\nstruct Member {\n    std::string name;\n    std::vector<std::string> defs;\n    std::vector<std::string> undefs;\n    bool pulled = false;\n};\n\nint main() {\n    int memberCount = 0;\n    if (!(std::cin >> memberCount)) return 0;\n\n    std::vector<Member> members(static_cast<std::size_t>(memberCount));\n    for (auto& member : members) {\n        std::string defs;\n        std::string undefs;\n        std::cin >> member.name >> defs >> undefs;\n        member.defs = splitList(defs);\n        member.undefs = splitList(undefs);\n    }\n\n    std::string mainName;\n    std::string mainDefs;\n    std::string mainUndefs;\n    std::cin >> mainName >> mainDefs >> mainUndefs;\n\n    std::vector<std::string> defined = splitList(mainDefs);\n    std::vector<std::string> pending = splitList(mainUndefs);\n\n    bool changed = true;\n    while (changed) {\n        changed = false;\n        for (auto& member : members) {\n            if (member.pulled) continue;\n            // TODO: 判断该成员是否定义了 pending 中仍缺少的符号\n            // TODO: 抽取成员并输出 pull，合并 defs，把新的 undefs 追加到 pending\n            (void)member;\n        }\n    }\n\n    // TODO: 按 pending 顺序输出仍未定义的符号\n    std::cout << \"done\\n\";\n    return 0;\n}\n",
      "solution": "#include <iostream>\n#include <string>\n#include <vector>\n\nstatic std::vector<std::string> splitList(const std::string& text) {\n    std::vector<std::string> out;\n    if (text == \"-\") return out;\n    std::string current;\n    for (const char ch : text) {\n        if (ch == ',') {\n            if (!current.empty()) out.push_back(current);\n            current.clear();\n        } else {\n            current += ch;\n        }\n    }\n    if (!current.empty()) out.push_back(current);\n    return out;\n}\n\nstatic bool contains(const std::vector<std::string>& items, const std::string& value) {\n    for (const auto& item : items) {\n        if (item == value) return true;\n    }\n    return false;\n}\n\nstruct Member {\n    std::string name;\n    std::vector<std::string> defs;\n    std::vector<std::string> undefs;\n    bool pulled = false;\n};\n\nint main() {\n    int memberCount = 0;\n    if (!(std::cin >> memberCount)) return 0;\n\n    std::vector<Member> members(static_cast<std::size_t>(memberCount));\n    for (auto& member : members) {\n        std::string defs;\n        std::string undefs;\n        std::cin >> member.name >> defs >> undefs;\n        member.defs = splitList(defs);\n        member.undefs = splitList(undefs);\n    }\n\n    std::string mainName;\n    std::string mainDefs;\n    std::string mainUndefs;\n    std::cin >> mainName >> mainDefs >> mainUndefs;\n\n    std::vector<std::string> defined = splitList(mainDefs);\n    std::vector<std::string> pending = splitList(mainUndefs);\n\n    bool changed = true;\n    while (changed) {\n        changed = false;\n        for (auto& member : members) {\n            if (member.pulled) continue;\n            bool needed = false;\n            for (const auto& def : member.defs) {\n                if (contains(defined, def)) continue;\n                if (contains(pending, def)) { needed = true; break; }\n            }\n            if (!needed) continue;\n\n            member.pulled = true;\n            changed = true;\n            std::cout << \"pull \" << member.name << '\\n';\n            for (const auto& def : member.defs) {\n                if (!contains(defined, def)) defined.push_back(def);\n            }\n            for (const auto& undef : member.undefs) {\n                if (!contains(defined, undef) && !contains(pending, undef)) {\n                    pending.push_back(undef);\n                }\n            }\n        }\n    }\n\n    for (const auto& undef : pending) {\n        if (!contains(defined, undef)) std::cout << \"undefined \" << undef << '\\n';\n    }\n    std::cout << \"done\\n\";\n    return 0;\n}\n",
      "hint": "待解析队列要保持插入顺序并去重；成员只扫描一次，拉入后标记，避免循环依赖导致重复抽取。",
      "success": "你已经看清了静态库的抽取规则。下一课处理更微妙的解析：强符号、弱符号与 COMMON 谁说了算。",
      "tests": [
        {
          "name": "按需抽取链",
          "stdin": "4\narith.o add,sub -\nprint.o print add\nutil.o helper print\nunused.o unused -\nmain - print\n",
          "expected": "pull print.o\npull arith.o\ndone\n"
        },
        {
          "name": "重复定义取最早成员",
          "stdin": "3\na.o foo -\nb.o foo -\nc.o bar foo\nmain - bar\n",
          "expected": "pull c.o\npull a.o\ndone\n"
        },
        {
          "name": "循环依赖",
          "stdin": "2\nleft.o left right\nright.o right left\nmain - left\n",
          "expected": "pull left.o\npull right.o\ndone\n"
        },
        {
          "name": "综合：部分抽取与缺失符号",
          "stdin": "2\na.o foo -\nb.o bar -\nmain - foo,baz\n",
          "expected": "pull a.o\nundefined baz\ndone\n"
        },
        {
          "name": "综合：已定义符号与空成员",
          "stdin": "4\ncore.o base -\nextra.o extra base\ndup.o base -\nempty.o - -\nmain main base,extra\n",
          "expected": "pull core.o\npull extra.o\ndone\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "归档成员被抽取的粒度是什么？",
        "options": [
          "整个成员目标文件",
          "单个函数，按需细分",
          "单个节，由 --gc-sections 决定",
          "单个符号，其余符号留在归档里"
        ],
        "answer": 0,
        "explanation": "抽取以成员为单位：成员一旦被拉入，里面的所有函数与数据都进入链接，不管实际用到几个。"
      },
      {
        "q": "链接命令中 -lfoo 应该放在哪里？",
        "options": [
          "命令行最前面，便于尽早加载",
          "任意位置，ld 会自动回头",
          "引用它的目标文件之后",
          "必须在 -o 之后"
        ],
        "answer": 2,
        "explanation": "ld 从左到右单遍处理库，只有已经出现的未定义符号才会促使归档抽取成员。"
      }
    ],
    "interview": [
      {
        "q": "为什么静态库里的某个符号在最终二进制里完全找不到？",
        "a": "最常见的原因是没有被引用，归档成员根本没有被抽取；其次是被 --gc-sections 回收，或 LTO 把符号内部化后改名；模板未实例化也会导致符号从未生成。用 nm -A 确认库里确实有定义，再用 --trace-symbol 看引用是否出现，就能区分是没抽还是被删。"
      },
      {
        "q": "如何快速判断 undefined reference 是缺定义还是链接顺序问题？",
        "a": "先用 nm -A 在候选库里搜索符号：搜不到就是缺定义；搜得到就怀疑顺序。把库移到目标文件之后再试，或用 --start-group 验证；如果换顺序后通过，就是顺序问题。再看库是否真的出现在命令行上，排除 -L 路径与名字写错。"
      }
    ]
  },
  {
    "id": "weak-symbol",
    "trackId": "systems",
    "title": "弱符号：默认实现与可选依赖的边界",
    "subtitle": "强、弱、COMMON 三种绑定排在同一条解析规则里，谁胜出由链接器说了算。",
    "difficulty": 3,
    "minutes": 35,
    "tags": [
      "weak-symbol",
      "common",
      "linker",
      "nm",
      "override"
    ],
    "objectives": [
      "区分强定义、弱定义与 COMMON 的语义与产生方式",
      "按强优先于 COMMON、COMMON 优先于弱的顺序预测解析结果",
      "判断弱符号适合与不适合的场景，避免静默覆盖带来的线上问题"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "ELF 符号有一个绑定属性。普通的全局定义是强符号；用 __attribute__((weak)) 标出的定义是弱符号；C 里未初始化的全局变量在 -fcommon 下会生成 COMMON 符号，等链接时再合并成一份。C++ 没有 tentative definition，全局变量默认就是强定义，两个同名强定义会直接触发 multiple definition。"
      },
      {
        "type": "code",
        "language": "cpp",
        "title": "提供可被覆盖的默认实现",
        "code": "// platform.cpp：默认实现，允许业务方覆盖\n__attribute__((weak)) int platform_tick_ms() {\n    return 10;\n}\n\n// app.cpp：同名强定义，覆盖默认实现\nint platform_tick_ms() {\n    return 1;\n}\n\n// 调用方无需改动，链接器自动选择强定义"
      },
      {
        "type": "p",
        "text": "解析规则可以按优先级记：出现两个及以上强定义直接报错；有一个强定义时强定义胜出，弱定义被忽略；没有强定义但有 COMMON 时，取大小最大的 COMMON，大小相同取先出现的；只剩弱定义时取先出现的那个；一个定义都没有则保持未定义，弱引用在运行时取值为 0。"
      },
      {
        "type": "table",
        "headers": [
          "定义组合",
          "结果",
          "说明"
        ],
        "rows": [
          [
            "一个强 + 若干弱",
            "强定义",
            "弱定义不参与"
          ],
          [
            "两个及以上强",
            "multiple definition",
            "链接失败"
          ],
          [
            "COMMON + 弱",
            "COMMON",
            "COMMON 优先于弱定义"
          ],
          [
            "多个 COMMON",
            "最大的那个",
            "大小相同取先出现的"
          ],
          [
            "只有弱定义",
            "第一个弱定义",
            "无强定义可用"
          ],
          [
            "只有弱未定义引用",
            "地址为 0",
            "不报错，运行时需判空"
          ]
        ]
      },
      {
        "type": "p",
        "text": "COMMON 的合并规则是大小取最大、对齐取最大。它源于 C 的 tentative definition：多个翻译单元都写 int counter; 时，早期编译器不报错，而是各自生成 COMMON，交给链接器合并成一份。GCC 10 起默认 -fno-common，未初始化的全局变量变成强定义，重复定义会直接报错，这也让不少老代码在升级编译器后暴露了隐藏的重复定义。"
      },
      {
        "type": "code",
        "language": "cpp",
        "title": "弱引用探测：先判空再调用",
        "code": "extern \"C\" int plugin_init() __attribute__((weak));\n\nvoid maybe_start_plugin() {\n    if (plugin_init != nullptr) {\n        plugin_init();\n    }\n}\n\n// 注意：判空的是函数地址，不是调用结果；\n// 未链接到插件时该地址为 0。"
      },
      {
        "type": "p",
        "text": "弱符号最常见的用途是提供默认实现：平台层给出通用版本，业务方链接自己的强定义即可覆盖，调用方代码完全不用改。插件与可选功能也常用弱未定义引用做探测。它的优点是零运行时开销、无需注册表；缺点是覆盖是静默发生的，谁最终胜出取决于链接进来的文件，排查时常常反直觉。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "弱符号会让错误推迟到运行时",
        "text": "拼错符号名、忘记链接插件、两个强定义争抢，这些问题在弱符号世界里可能表现为功能悄悄不生效，而不是链接错误。上线前用 nm 检查关键符号的绑定，比事后加日志更划算。"
      },
      {
        "type": "table",
        "headers": [
          "nm 字母",
          "含义",
          "典型来源"
        ],
        "rows": [
          [
            "W",
            "弱定义（非对象）",
            "__attribute__((weak)) 函数"
          ],
          [
            "V",
            "弱对象",
            "弱变量"
          ],
          [
            "w",
            "弱未定义引用",
            "weak extern 声明"
          ],
          [
            "C",
            "COMMON 符号",
            "-fcommon 下的未初始化全局"
          ],
          [
            "U",
            "未定义",
            "普通 extern 引用"
          ],
          [
            "T / D / B",
            "强定义",
            "普通函数、已初始化/未初始化全局"
          ]
        ]
      },
      {
        "type": "p",
        "text": "弱符号与静态库的交互也值得注意：弱未定义引用不会促使归档抽取成员，因为链接器允许它保持未定义。因此把可选实现放在 .a 里、只靠弱引用探测，很可能永远探测不到。要么用强引用加条件编译，要么显式把库链进来并保证成员被抽取。"
      },
      {
        "type": "p",
        "text": "C++ 里要谨慎使用弱符号。虚函数、内联函数、模板实例化的符号名经过名字修饰且可能被 COMDAT 合并，覆盖哪一个、是否生效都难以保证；跨共享库时还受符号可见性（-fvisibility）影响。弱符号适合 C 风格的钩子与平台适配，不适合替代类成员或虚函数。"
      },
      {
        "type": "p",
        "text": "链接顺序会放大弱符号的不确定性：多个弱定义同时存在时，先被链接进来的那个胜出；如果中间夹着一个来自第三方库的强定义，覆盖就会静默发生。用 -Wl,--trace-symbol 可以看到符号由哪个文件满足，用 readelf -s 看 Bind 列确认是 GLOBAL 还是 WEAK。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "覆盖失败时先看绑定与顺序",
        "text": "预期被覆盖却没有生效，按三步查：readelf -s 看 Bind 是否为 WEAK、nm 看最终二进制里符号是否为 W、链接命令行里强定义所在文件是否真的被包含。多数问题是强定义在另一个库，或者根本没链进来。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "弱符号能不能替代依赖注入"
      },
      {
        "type": "p",
        "text": "弱符号是编译期绑定：最终选哪个实现由链接命令行决定，进程内无法切换，也无法为不同模块提供不同实现。测试时想替换实现，只能重新链接一份二进制，隔离性差。依赖注入用接口加运行时注册，能在同一进程里为不同场景装配不同实现，也更容易打桩。弱符号适合平台默认值这种全局唯一、覆盖频率低的场景，不适合业务级替换。"
      },
      {
        "type": "table",
        "headers": [
          "平台",
          "弱定义写法",
          "弱引用写法",
          "备注"
        ],
        "rows": [
          [
            "ELF / GCC / Clang",
            "__attribute__((weak))",
            "extern 声明加 weak",
            "最常见"
          ],
          [
            "Mach-O",
            "__attribute__((weak))",
            "__attribute__((weak_import))",
            "缺符号不报错"
          ],
          [
            "MSVC",
            "__declspec(selectany)",
            "__declspec(dllimport) 无弱引用",
            "语义不同"
          ],
          [
            "链接器层面",
            "归档里的弱定义",
            "-Wl,--defsym",
            "可用于注入别名"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "符号解析模拟器",
      "brief": "读取多个同名符号的定义与绑定，按强、COMMON、弱的优先级输出每个查询符号最终由哪个目标文件提供。",
      "requirements": [
        "先读 n，再读 n 行：name kind object，kind 为 S（强）或 W（弱）；kind 为 C 时再读一个 size",
        "再读 q 与 q 个查询符号名",
        "同一符号有至少两个强定义时输出 multiple strong 并列出全部对象名，顺序按输入顺序",
        "否则按强、COMMON、弱的优先级选择：COMMON 取 size 最大者，size 相同取先出现的",
        "没有任何定义时输出 undefined；结果行格式为 名字 -> 对象 (绑定)，COMMON 额外带 size"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Definition {\n    std::string name;\n    std::string kind;\n    std::string object;\n    long long size = 0;\n};\n\nint main() {\n    int definitionCount = 0;\n    if (!(std::cin >> definitionCount)) return 0;\n\n    std::vector<Definition> definitions(static_cast<std::size_t>(definitionCount));\n    for (auto& definition : definitions) {\n        std::cin >> definition.name >> definition.kind >> definition.object;\n        if (definition.kind == \"C\") std::cin >> definition.size;\n    }\n\n    int queryCount = 0;\n    std::cin >> queryCount;\n    std::vector<std::string> queries(static_cast<std::size_t>(queryCount));\n    for (auto& query : queries) std::cin >> query;\n\n    for (const auto& query : queries) {\n        // TODO: 收集该符号的强定义、COMMON 定义与弱定义\n        // TODO: 两个以上强定义输出 multiple strong；否则按优先级选一个\n        // TODO: 都没有时输出 undefined\n        std::cout << query << \" -> undefined\\n\";\n    }\n    (void)definitions;\n    return 0;\n}\n",
      "solution": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Definition {\n    std::string name;\n    std::string kind;\n    std::string object;\n    long long size = 0;\n};\n\nint main() {\n    int definitionCount = 0;\n    if (!(std::cin >> definitionCount)) return 0;\n\n    std::vector<Definition> definitions(static_cast<std::size_t>(definitionCount));\n    for (auto& definition : definitions) {\n        std::cin >> definition.name >> definition.kind >> definition.object;\n        if (definition.kind == \"C\") std::cin >> definition.size;\n    }\n\n    int queryCount = 0;\n    std::cin >> queryCount;\n    std::vector<std::string> queries(static_cast<std::size_t>(queryCount));\n    for (auto& query : queries) std::cin >> query;\n\n    for (const auto& query : queries) {\n        std::vector<const Definition*> strong;\n        std::vector<const Definition*> common;\n        std::vector<const Definition*> weak;\n        for (const auto& definition : definitions) {\n            if (definition.name != query) continue;\n            if (definition.kind == \"S\") strong.push_back(&definition);\n            else if (definition.kind == \"C\") common.push_back(&definition);\n            else weak.push_back(&definition);\n        }\n\n        std::cout << query << \" -> \";\n        if (strong.size() >= 2) {\n            std::cout << \"multiple strong (\";\n            for (std::size_t i = 0; i < strong.size(); ++i) {\n                if (i) std::cout << ' ';\n                std::cout << strong[i]->object;\n            }\n            std::cout << ')';\n        } else if (strong.size() == 1) {\n            std::cout << strong.front()->object << \" (strong)\";\n        } else if (!common.empty()) {\n            const Definition* best = common.front();\n            for (const auto* candidate : common) {\n                if (candidate->size > best->size) best = candidate;\n            }\n            std::cout << best->object << \" (common size=\" << best->size << ')';\n        } else if (!weak.empty()) {\n            std::cout << weak.front()->object << \" (weak)\";\n        } else {\n            std::cout << \"undefined\";\n        }\n        std::cout << '\\n';\n    }\n    return 0;\n}\n",
      "hint": "先按名字分组，组内保持输入顺序；强定义要单独计数，两个以上就报错，不要先入为主地选第一个。",
      "success": "你已经能预测符号解析的结果。下一课把视角放大到节：链接器如何从入口出发，丢掉整片不可达的代码。",
      "tests": [
        {
          "name": "强符号优先",
          "stdin": "4\nfoo S a.o\nfoo W b.o\nbar W c.o\nbar W d.o\n3\nfoo\nbar\nbaz\n",
          "expected": "foo -> a.o (strong)\nbar -> c.o (weak)\nbaz -> undefined\n"
        },
        {
          "name": "COMMON 取最大",
          "stdin": "3\nbuf C a.o 16\nbuf C b.o 64\nbuf W c.o\n2\nbuf\nq\n",
          "expected": "buf -> b.o (common size=64)\nq -> undefined\n"
        },
        {
          "name": "多个强符号",
          "stdin": "3\ndup S a.o\ndup S b.o\nok S c.o\n2\ndup\nok\n",
          "expected": "dup -> multiple strong (a.o b.o)\nok -> c.o (strong)\n"
        },
        {
          "name": "综合：强覆盖 COMMON 与弱符号缺失",
          "stdin": "5\ncfg C mem.o 8\ncfg S cfg.o\nlog W log.o\ntrace W t1.o\ntrace W t2.o\n3\ncfg\nlog\ntrace\n",
          "expected": "cfg -> cfg.o (strong)\nlog -> log.o (weak)\ntrace -> t1.o (weak)\n"
        },
        {
          "name": "综合：COMMON 同尺寸取先定义",
          "stdin": "4\npool C x.o 32\npool C y.o 32\nhook W w.o\nhook S s.o\n3\npool\nhook\nmissing\n",
          "expected": "pool -> x.o (common size=32)\nhook -> s.o (strong)\nmissing -> undefined\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "同一个符号有一个强定义和一个弱定义，链接结果是什么？",
        "options": [
          "报 multiple definition",
          "使用强定义，弱定义被忽略",
          "使用弱定义，强定义被降级",
          "随机选择其中一个"
        ],
        "answer": 1,
        "explanation": "强定义优先于弱定义，且这种覆盖是允许的，不会报错。"
      },
      {
        "q": "弱未定义引用最终没有得到定义时，运行时的符号地址是多少？",
        "options": [
          "链接直接失败",
          "指向任意有效页",
          "指向 PLT 桩，调用时崩溃",
          "0，调用前必须判空"
        ],
        "answer": 3,
        "explanation": "弱未定义引用允许保持未定义，解析结果为 0；直接调用会跳到空地址，因此必须先判断。"
      }
    ],
    "interview": [
      {
        "q": "为什么用弱符号做可选插件探测，经常探测不到？",
        "a": "弱未定义引用不会促使静态库抽取成员，插件实现留在 .a 里时根本不会被拉进链接，地址自然还是 0。也可能插件库压根没出现在命令行上，或者被 --gc-sections 回收。解决办法是显式链接并强引用，或用 -u 强制保留，或改成运行时注册。"
      },
      {
        "q": "两个模块各自提供了同名弱实现，如何确定最终生效的是哪一个？",
        "a": "按链接顺序，先被处理的目标文件里的弱定义胜出；混入强定义时强定义胜出。用 nm 看最终二进制里符号是否为 W，用 --trace-symbol 看由哪个文件满足，用 readelf -s 确认绑定。不要依赖构建系统碰巧的顺序，最好只保留一个默认实现。"
      }
    ]
  },
  {
    "id": "section-gc",
    "trackId": "systems",
    "title": "节回收：从入口出发的可达性分析",
    "subtitle": "-ffunction-sections 把函数拆开，--gc-sections 沿着引用删掉够不着的部分。",
    "difficulty": 3,
    "minutes": 35,
    "tags": [
      "gc-sections",
      "function-sections",
      "dead-code",
      "KEEP",
      "size"
    ],
    "objectives": [
      "说清 --gc-sections 的可达性模型与根集合的来源",
      "解释函数指针、虚表与注册表为什么需要 KEEP 或 -u 才能保活",
      "用 --print-gc-sections 与 size 验证回收效果，并判断收益是否为正"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "默认情况下一个源文件的代码都落在同一个 .text 节里，链接器只能整节保留或整节丢弃，无法只删其中一个函数。-ffunction-sections 让每个函数独占一个节，-fdata-sections 对变量做同样的事，--gc-sections 才有按函数回收的粒度。三者通常一起使用，缺一则回收效果大打折扣。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "开启回收并对比体积",
        "code": "$ clang++ -O2 -ffunction-sections -fdata-sections main.cpp -o before\n$ clang++ -O2 -ffunction-sections -fdata-sections \\\n    -Wl,--gc-sections main.cpp -o after\n$ size before after\n   text    data     bss     dec     hex filename\n  18432    1024     512   19968    4e00 before\n  12288    1024     512   13824    3600 after"
      },
      {
        "type": "p",
        "text": "回收本质是图可达性：把每个节看成节点，重定位引用看成有向边，从根集合出发做遍历，未被标记的节在输出时丢弃。根包括入口符号、被动态导出的符号、链接脚本里 KEEP 的节，以及运行时由加载器直接使用的节。根定义得越窄，能删掉的东西越多，误删的风险也越高。"
      },
      {
        "type": "table",
        "headers": [
          "根来源",
          "触发方式",
          "典型场景"
        ],
        "rows": [
          [
            "入口符号",
            "-e 或 _start",
            "可执行文件起点"
          ],
          [
            "动态导出符号",
            "-rdynamic 或 version script",
            "插件被宿主查找"
          ],
          [
            "KEEP 标记",
            "链接脚本 KEEP(*(.foo))",
            "中断向量表、注册表"
          ],
          [
            "retain 属性",
            "__attribute__((retain))",
            "新工具链支持的显式保活"
          ],
          [
            "-u 参数",
            "-Wl,-u,symbol",
            "强制保留某个符号"
          ],
          [
            "构造函数数组",
            ".init_array 引用",
            "全局对象与初始化钩子"
          ]
        ]
      },
      {
        "type": "p",
        "text": "函数指针与虚表是回收事故的高发区。只要代码里对函数取过地址，就会产生一条从所在节到函数节的重定位，函数因此可达；但如果地址是在运行时按名字查出来的，例如 dlsym、JNI RegisterNatives、脚本注册表，编译器与链接器都看不到这条边，函数就会被当成死代码删除。表现是运行时找不到符号或跳到空地址，而编译链接一路无警告。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "回收单位是节，不是函数",
        "text": "两个函数如果被放进同一个节，其中一个被引用就会把另一个一起保活，回收效果归零；反过来，把强关联的代码拆得太散，又可能因为漏掉根而误删。拆节粒度与链接脚本的 KEEP 必须一起设计。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "观察哪些节被删掉",
        "code": "$ clang++ -O2 -ffunction-sections -fdata-sections \\\n    -Wl,--gc-sections -Wl,--print-gc-sections main.cpp -o app\nld: Removing unused section (main.o):(.text.unlikely._ZN3Foo3barEv)\nld: Removing unused section (main.o):(.data._ZL9g_unused)\n\n# 只看被删节时，可以把它接到 grep\n$ ... 2>&1 | grep Removing | wc -l"
      },
      {
        "type": "p",
        "text": "回收不是免费的。每个函数单独成节会带来更多节头、符号表项与重定位条目，节与节之间还要按对齐留缝。如果程序本来就引用了绝大多数函数，拆节只会让文件变大。判断收益要看 size 的 text 段变化与 --print-gc-sections 的删除量，而不是凭感觉开开关。"
      },
      {
        "type": "table",
        "headers": [
          "现象",
          "可能原因",
          "处理"
        ],
        "rows": [
          [
            "运行时找不到注册的函数",
            "函数只被运行时按名字引用",
            "KEEP、-u 或改为显式引用"
          ],
          [
            "JNI 方法找不到",
            "RegisterNatives 表在数据节被回收",
            "KEEP 表或用静态注册"
          ],
          [
            "虚函数调用崩溃",
            "虚表所在节不可达",
            "保留构造入口或 -u 关键符号"
          ],
          [
            "体积反而变大",
            "拆节元数据超过删除收益",
            "只对热点模块开启"
          ],
          [
            "链接时间变长",
            "节数量暴增，重定位变多",
            "控制拆节范围，或改用 LTO"
          ]
        ]
      },
      {
        "type": "p",
        "text": "LTO 与 gc 的组合顺序值得注意：LTO 先做跨模块内联与死代码消除，再进入链接期回收，此时很多函数已经被内联进调用者，回收能删掉的独立节更少。ICF（相同代码折叠）则把内容相同的节合并，进一步压缩体积，但它改变地址唯一性，对依赖函数地址做区分的代码要谨慎。"
      },
      {
        "type": "p",
        "text": "嵌入式场景里，中断向量表通常由启动文件放在 .vectors 或 .isr_vector，只有链接脚本的 KEEP 才能保证它不被回收；向量表里的函数地址本身是数据，只要表被保留，对应的中断函数就可达。若只 KEEP 了表却把处理函数拆到别的节，处理函数仍可能因为表里的引用是弱符号而被丢弃，需要一起检查。"
      },
      {
        "type": "p",
        "text": "验证回收是否正确，顺序应当是：先用 --print-gc-sections 审查删除列表，再跑冒烟测试覆盖注册与回调路径，最后用 size 与 nm 确认关键符号仍在。只跑单元测试容易漏掉运行时注册，只看看体积又无法发现误删，两者必须结合。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "先审查删除列表，再谈优化",
        "text": "把 --print-gc-sections 的输出接到构建日志里，每次发布比对删除列表的变化。新增的删除项往往就是下一次运行时崩溃的候选，比等到线上报警再回滚便宜得多。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "为什么 --gc-sections 会删掉看起来在用的函数"
      },
      {
        "type": "p",
        "text": "因为可达性是静态的。链接器只知道重定位表里写下的边：直接调用、取地址、数据引用都算，但通过字符串查表、通过外部配置文件指定、通过宿主进程 dlsym 找到的符号都不算。只要函数所在节没有任何静态引用通向它，就会被判定不可达。判断方法是看 nm 里该符号是否还在，以及 --print-gc-sections 是否列出了它所在节，而不是猜链接器的心情。"
      },
      {
        "type": "table",
        "headers": [
          "保活手段",
          "粒度",
          "优点",
          "代价"
        ],
        "rows": [
          [
            "KEEP 链接脚本",
            "节",
            "精确、可审查",
            "需要维护脚本"
          ],
          [
            "-Wl,-u,symbol",
            "符号所在节",
            "无需改源码",
            "命令行膨胀"
          ],
          [
            "retain 属性",
            "节",
            "源码内表达意图",
            "依赖工具链版本"
          ],
          [
            "显式引用",
            "函数",
            "无额外机制",
            "可能引入无用调用"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "节可达性回收器",
      "brief": "读取节的大小与引用关系，从根集合出发做可达性遍历，输出保留与丢弃的节以及回收的字节数。",
      "requirements": [
        "先读 n，再读 n 行：name size refCount ref1 ref2 ...，refCount 为 0 时行内不再有引用",
        "再读 rootCount 与 rootCount 个根节名",
        "从根出发沿引用做遍历，标记所有可达节；引用不存在的节名直接忽略",
        "按输入顺序输出每个节的 keep 或 drop，一行一个",
        "最后输出 kept 与 dropped 两行，分别包含字节总数与节数量"
      ],
      "starter": "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    std::vector<std::string> refs;\n    bool kept = false;\n};\n\nint main() {\n    int sectionCount = 0;\n    if (!(std::cin >> sectionCount)) return 0;\n\n    std::vector<Section> sections(static_cast<std::size_t>(sectionCount));\n    std::map<std::string, int> index;\n    for (int i = 0; i < sectionCount; ++i) {\n        int refCount = 0;\n        std::cin >> sections[i].name >> sections[i].size >> refCount;\n        sections[i].refs.resize(static_cast<std::size_t>(refCount));\n        for (auto& ref : sections[i].refs) std::cin >> ref;\n        index[sections[i].name] = i;\n    }\n\n    int rootCount = 0;\n    std::cin >> rootCount;\n    std::vector<std::string> roots(static_cast<std::size_t>(rootCount));\n    for (auto& root : roots) std::cin >> root;\n\n    std::vector<int> stack;\n    // TODO: 把存在的根标记为 kept 并压栈\n    // TODO: 不断弹栈，沿引用标记所有可达节\n    (void)roots;\n    (void)stack;\n\n    long long keptBytes = 0;\n    long long droppedBytes = 0;\n    int keptCount = 0;\n    int droppedCount = 0;\n    for (const auto& section : sections) {\n        if (section.kept) {\n            std::cout << \"keep \" << section.name << '\\n';\n            keptBytes += section.size;\n            ++keptCount;\n        } else {\n            std::cout << \"drop \" << section.name << '\\n';\n            droppedBytes += section.size;\n            ++droppedCount;\n        }\n    }\n    std::cout << \"kept bytes=\" << keptBytes << \" sections=\" << keptCount << '\\n';\n    std::cout << \"dropped bytes=\" << droppedBytes << \" sections=\" << droppedCount << '\\n';\n    return 0;\n}\n",
      "solution": "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nstruct Section {\n    std::string name;\n    long long size = 0;\n    std::vector<std::string> refs;\n    bool kept = false;\n};\n\nint main() {\n    int sectionCount = 0;\n    if (!(std::cin >> sectionCount)) return 0;\n\n    std::vector<Section> sections(static_cast<std::size_t>(sectionCount));\n    std::map<std::string, int> index;\n    for (int i = 0; i < sectionCount; ++i) {\n        int refCount = 0;\n        std::cin >> sections[i].name >> sections[i].size >> refCount;\n        sections[i].refs.resize(static_cast<std::size_t>(refCount));\n        for (auto& ref : sections[i].refs) std::cin >> ref;\n        index[sections[i].name] = i;\n    }\n\n    int rootCount = 0;\n    std::cin >> rootCount;\n    std::vector<std::string> roots(static_cast<std::size_t>(rootCount));\n    for (auto& root : roots) std::cin >> root;\n\n    std::vector<int> stack;\n    for (const auto& root : roots) {\n        const auto it = index.find(root);\n        if (it == index.end()) continue;\n        if (sections[it->second].kept) continue;\n        sections[it->second].kept = true;\n        stack.push_back(it->second);\n    }\n\n    while (!stack.empty()) {\n        const int current = stack.back();\n        stack.pop_back();\n        for (const auto& ref : sections[current].refs) {\n            const auto it = index.find(ref);\n            if (it == index.end()) continue;\n            Section& target = sections[it->second];\n            if (target.kept) continue;\n            target.kept = true;\n            stack.push_back(it->second);\n        }\n    }\n\n    long long keptBytes = 0;\n    long long droppedBytes = 0;\n    int keptCount = 0;\n    int droppedCount = 0;\n    for (const auto& section : sections) {\n        if (section.kept) {\n            std::cout << \"keep \" << section.name << '\\n';\n            keptBytes += section.size;\n            ++keptCount;\n        } else {\n            std::cout << \"drop \" << section.name << '\\n';\n            droppedBytes += section.size;\n            ++droppedCount;\n        }\n    }\n    std::cout << \"kept bytes=\" << keptBytes << \" sections=\" << keptCount << '\\n';\n    std::cout << \"dropped bytes=\" << droppedBytes << \" sections=\" << droppedCount << '\\n';\n    return 0;\n}\n",
      "hint": "用显式的栈或队列做遍历即可；要用一个映射把节名换成下标。根可能重复或不存在，都要能安全跳过。",
      "success": "你能按可达性判断哪些节该留下。最后一课把视角放到构建产物本身：如何让两次编译得到同一个哈希。",
      "tests": [
        {
          "name": "入口链",
          "stdin": "4\nentry 16 1 init\ninit 40 1 main\nmain 100 0\ndead 64 1 helper\n1\nentry\n",
          "expected": "keep entry\nkeep init\nkeep main\ndrop dead\nkept bytes=156 sections=3\ndropped bytes=64 sections=1\n"
        },
        {
          "name": "共享节与多根",
          "stdin": "5\na 10 1 b\nb 20 1 shared\nc 30 0\nshared 40 0\ndead 50 1 a\n2\na\nc\n",
          "expected": "keep a\nkeep b\nkeep c\nkeep shared\ndrop dead\nkept bytes=100 sections=4\ndropped bytes=50 sections=1\n"
        },
        {
          "name": "全部可达",
          "stdin": "3\nx 1 1 y\ny 1 1 z\nz 1 0\n1\nx\n",
          "expected": "keep x\nkeep y\nkeep z\nkept bytes=3 sections=3\ndropped bytes=0 sections=0\n"
        },
        {
          "name": "综合：缺失引用与未引用根",
          "stdin": "4\nr 8 2 r2 ghost\nr2 16 0\nkeep 4 1 r\nfree 32 0\n2\nr\nghost\n",
          "expected": "keep r\nkeep r2\ndrop keep\ndrop free\nkept bytes=24 sections=2\ndropped bytes=36 sections=2\n"
        },
        {
          "name": "综合：零长度节与菱形引用",
          "stdin": "5\ntop 0 2 left right\nleft 12 1 bottom\nright 8 1 bottom\nbottom 20 0\nisolated 0 0\n1\ntop\n",
          "expected": "keep top\nkeep left\nkeep right\nkeep bottom\ndrop isolated\nkept bytes=40 sections=4\ndropped bytes=0 sections=1\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "--gc-sections 判定一个节是否保留的依据是什么？",
        "options": [
          "节名是否以 .text 开头",
          "节大小是否超过阈值",
          "从根集合出发沿重定位引用是否可达",
          "节的权限是否为可执行"
        ],
        "answer": 2,
        "explanation": "回收是图上的可达性问题：从入口、导出符号、KEEP 等根出发，沿引用标记，未标记的节被丢弃。"
      },
      {
        "q": "只被 dlsym 按名字查找的函数，为什么容易被回收？",
        "options": [
          "名字查找不产生静态重定位，链接器看不到这条引用边",
          "dlsym 只能查共享库",
          "函数指针不能取地址",
          "回收会保留所有函数，问题不存在"
        ],
        "answer": 0,
        "explanation": "链接器只依据重定位表判断引用关系，字符串里的名字不构成可达边，需要 KEEP、-u 或导出符号来保活。"
      }
    ],
    "interview": [
      {
        "q": "开启 --gc-sections 后二进制反而变大，可能的原因是什么？",
        "a": "拆节带来的元数据开销超过了删除收益：每个函数多一个节头、符号与重定位，节间还要按对齐填充。如果程序几乎引用了全部函数，就只有开销没有收益。可以先只对插件或可选模块拆节，或者用 size 对比 text 与文件总大小，确认收益方向再决定是否全面开启。"
      },
      {
        "q": "如何安全地给 JNI 注册表加回收保护？",
        "a": "注册表本身是数据节，必须被某个可达节引用或显式 KEEP；表里指向的函数要确保所在节可达，单靠 KEEP 表不够，因为表项是重定位，能保活函数，但前提是表真的被保留。更稳妥的是用静态注册让符号进入导出表，或用 -u 固定关键入口，最后用冒烟测试覆盖每个 JNI 方法。"
      }
    ]
  },
  {
    "id": "build-repro",
    "trackId": "systems",
    "title": "可重复构建：让两次编译得到同一个哈希",
    "subtitle": "时间、路径、顺序与随机种子，四个变量决定产物能不能被复现。",
    "difficulty": 3,
    "minutes": 36,
    "tags": [
      "reproducible-build",
      "SOURCE_DATE_EPOCH",
      "prefix-map",
      "build-id",
      "fnv"
    ],
    "objectives": [
      "列出常见的不可复现来源，并给出对应的工具链开关",
      "用路径重映射、时间截断与排序去重把构建输入规范化",
      "设计规范化加哈希的校验流程，判断两次构建是否等价"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "可重复构建指的是：同一份源码、同一套工具链、同一环境下，无论何时何地构建，产出的文件逐字节相同。它不是洁癖，而是供应链验证、构建缓存与增量编译的基础。没有它，二进制哈希无法作为发布凭证，缓存也无法安全复用，因为没人能判断两个产物是否来自同一份输入。"
      },
      {
        "type": "p",
        "text": "常见的污染源有四类。时间类：__DATE__、__TIME__、文件 mtime、归档时间戳；路径类：调试信息与断言里的绝对路径、构建目录名；顺序类：并行遍历目录、哈希表迭代、未排序的链接输入；随机类：build-id、随机种子、临时文件名。任何一类泄漏进产物，逐字节比较就会失败。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "把路径与时间从产物里赶出去",
        "code": "# 路径重映射：调试信息、宏、文件路径一起改\n$ clang++ -ffile-prefix-map=/home/ci/app=/src \\\n    -fdebug-prefix-map=/home/ci/app=/src main.cpp -c\n\n# 固定时间戳：GCC 与 Clang 都会遵守\n$ SOURCE_DATE_EPOCH=1700000000 clang++ -c main.cpp -o main.o\n\n# 归档确定性：D 表示时间与属主都写 0\n$ ar rcsD libfoo.a main.o"
      },
      {
        "type": "table",
        "headers": [
          "污染源",
          "表现",
          "对策"
        ],
        "rows": [
          [
            "__DATE__ / __TIME__",
            "字符串里出现构建日期",
            "SOURCE_DATE_EPOCH 或改用版本号"
          ],
          [
            "绝对路径",
            "debug 信息与 assert 含构建目录",
            "-ffile-prefix-map"
          ],
          [
            "文件 mtime",
            "ar、tar、zip 内时间不同",
            "ar D、tar --mtime"
          ],
          [
            "遍历顺序",
            "符号或节顺序抖动",
            "排序输入、固定 locale"
          ],
          [
            "随机 build-id",
            "每次构建 ID 不同",
            "--build-id=sha1"
          ],
          [
            "并行调度",
            "节顺序随线程完成顺序变化",
            "固定链接顺序或用确定性链接器"
          ]
        ]
      },
      {
        "type": "p",
        "text": "SOURCE_DATE_EPOCH 是一个约定：构建工具读取该环境变量，把所有内嵌时间戳截断到它指定的秒数。GCC 与 Clang 用它决定 __DATE__ 与 __TIME__，打包工具用它决定归档时间。构建系统应在入口处固定导出这个值，最好取源码提交时间，而不是构建时刻。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "两次构建的逐字节比较",
        "code": "$ SOURCE_DATE_EPOCH=1700000000 make clean all\n$ cp app app.first\n$ SOURCE_DATE_EPOCH=1700000000 make clean all\n$ cmp app.first app\n$ sha256sum app.first app\n\n# 不一致时用 diffoscope 定位差异\n$ diffoscope app.first app | head -40"
      },
      {
        "type": "p",
        "text": "归档与压缩包是最容易忽略的一环。ar 默认会写入成员 mtime、uid、gid 与文件 mode，GNU ar 的 D 修饰符把这些字段归零，现代发行版多数默认开启确定性模式；tar 需要 --sort=name、--mtime、--owner=0、--group=0、--numeric-owner 才能稳定；zip 至少要用 -X 去掉额外属性。只固定编译器参数而不管打包，产物依然不可复现。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "哈希与逐字节比较都要做",
        "text": "哈希适合分发与索引，但它只覆盖被哈希的字节；逐字节比较能发现哈希未覆盖的元数据差异。把两者都放进 CI：先规范化输入，再比较哈希，最后用 cmp 兜底。只比哈希会漏掉哈希函数的输入范围问题。"
      },
      {
        "type": "p",
        "text": "build-id 是最常见的随机源之一。GNU ld 支持 --build-id=sha1，用输入内容派生 ID；也支持 uuid 模式，每次随机生成。默认值随发行版与链接器而变，因此要显式指定。build-id 的用途是让调试器与符号服务器快速匹配二进制，一旦随机化，debug 包与发布包就对不上。"
      },
      {
        "type": "code",
        "language": "bash",
        "title": "查看 build-id 与调试信息",
        "code": "$ readelf -n app | grep -A 1 'Build ID'\n      Build ID: 3f2a...\n\n$ clang++ -g -Wl,--build-id=sha1 main.cpp -o app\n$ objcopy --only-keep-debug app app.debug\n$ objcopy --strip-debug app\n$ objcopy --add-gnu-debuglink=app.debug app"
      },
      {
        "type": "table",
        "headers": [
          "工具",
          "开关",
          "作用"
        ],
        "rows": [
          [
            "clang / gcc",
            "-ffile-prefix-map=OLD=NEW",
            "统一源码路径"
          ],
          [
            "gcc",
            "-frandom-seed=STRING",
            "稳定内部随机命名"
          ],
          [
            "GNU ld",
            "--build-id=sha1",
            "由内容派生构建 ID"
          ],
          [
            "GNU ar",
            "D 修饰符",
            "归档时间与属主归零"
          ],
          [
            "tar",
            "--sort=name --mtime",
            "成员顺序与时间固定"
          ],
          [
            "strip",
            "--strip-debug",
            "去掉调试信息但保留 build-id"
          ]
        ]
      },
      {
        "type": "p",
        "text": "规范化的一般做法是：先排序再拼接，能去重就去重；路径统一成相对形式；时间统一截断到约定值；数值统一格式，避免前导零或进制差异；最后再计算指纹。规范化函数本身要可测试：给定同一组输入的不同排列，输出必须相同，这正是可重复构建的核心性质。"
      },
      {
        "type": "p",
        "text": "可重复构建与缓存相互依赖。缓存键必须覆盖所有影响产物的输入：源码、编译选项、工具链版本、环境变量、路径映射规则。少算一项，就可能复用错误的产物，而且症状往往延迟到运行期才出现。把规范化后的输入直接作为缓存键，比手写哈希字段更不容易漏。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "缓存命中不等于结果正确",
        "text": "缓存键漏掉环境变量或工具链小版本，可能命中旧产物，表现为某些机器行为异常而重编就好。排查时先禁用缓存复现，再检查缓存键的组成，不要只在代码里找原因。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "为什么只比较 build-id 不够"
      },
      {
        "type": "p",
        "text": "build-id 只覆盖链接器选择的一部分内容。uuid 模式下它每次随机，完全不能用于复现判断；sha1 模式下它由参与哈希的段派生，但数据段布局、调试信息、注释段与打包元数据未必都进入哈希。两个文件的 build-id 相同、字节却不同，是可能发生的。可靠做法是逐字节比较，或比较覆盖完整文件的哈希，再把 build-id 当作辅助索引。"
      },
      {
        "type": "table",
        "headers": [
          "生态",
          "关键机制",
          "可借鉴的点"
        ],
        "rows": [
          [
            "Debian",
            "reprotest、SOURCE_DATE_EPOCH",
            "多环境交叉验证"
          ],
          [
            "Bazel",
            "hermetic 工具链与沙箱",
            "输入显式化，路径不泄漏"
          ],
          [
            "Nix",
            "内容寻址存储",
            "哈希即身份"
          ],
          [
            "Android",
            "确定性 ar、固定 build-id",
            "打包环节也要管"
          ]
        ]
      }
    ],
    "exercise": {
      "title": "构建指纹规范化器",
      "brief": "读取两次构建的元数据，按固定规则归一化路径、时间与选项，拼接规范串并计算 FNV-1a 指纹，最后判断两次构建是否等价。",
      "requirements": [
        "先读 epoch 与 root；随后读两行构建记录，每行格式为 name mtime nsrc 源文件... nflags 选项...",
        "源文件若以 root 加斜杠开头则去掉该前缀；随后排序并去重",
        "编译选项排序并去重；mtime 取自身与 epoch 的较小值",
        "规范串格式为 name|mtime|源文件列表|选项列表，空列表写 -",
        "对规范串计算 FNV-1a 64 位哈希，输出为 0x 加 16 位小写十六进制；逐字段比较后输出 diff 或 identical"
      ],
      "starter": "#include <algorithm>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Build {\n    std::string name;\n    long long mtime = 0;\n    std::vector<std::string> sources;\n    std::vector<std::string> flags;\n    long long normalizedMtime = 0;\n    std::vector<std::string> normalizedSources;\n    std::vector<std::string> normalizedFlags;\n    std::string canonical;\n    unsigned long long hash = 0;\n};\n\nstatic std::string join(const std::vector<std::string>& items) {\n    if (items.empty()) return \"-\";\n    std::string out;\n    for (std::size_t i = 0; i < items.size(); ++i) {\n        if (i) out += ',';\n        out += items[i];\n    }\n    return out;\n}\n\nstatic unsigned long long fnv1a(const std::string& text) {\n    unsigned long long hash = 14695981039346656037ULL;\n    for (const unsigned char ch : text) {\n        hash ^= ch;\n        hash *= 1099511628211ULL;\n    }\n    return hash;\n}\n\nint main() {\n    long long epoch = 0;\n    std::string root;\n    if (!(std::cin >> epoch >> root)) return 0;\n\n    Build builds[2];\n    for (auto& build : builds) {\n        int sourceCount = 0;\n        std::cin >> build.name >> build.mtime >> sourceCount;\n        build.sources.resize(static_cast<std::size_t>(sourceCount));\n        for (auto& source : build.sources) std::cin >> source;\n        int flagCount = 0;\n        std::cin >> flagCount;\n        build.flags.resize(static_cast<std::size_t>(flagCount));\n        for (auto& flag : build.flags) std::cin >> flag;\n    }\n\n    for (auto& build : builds) {\n        // TODO: 去掉 root 前缀，源文件排序去重，选项排序去重\n        // TODO: mtime 取 min(mtime, epoch)\n        // TODO: 拼出 name|mtime|sources|flags 并计算 FNV-1a\n        build.normalizedMtime = build.mtime;\n        build.normalizedSources = build.sources;\n        build.normalizedFlags = build.flags;\n        build.canonical = build.name;\n        build.hash = fnv1a(build.canonical);\n    }\n\n    for (std::size_t i = 0; i < 2; ++i) {\n        std::cout << \"build \" << static_cast<char>('a' + i)\n                  << \" canonical=\" << builds[i].canonical << \" hash=0x\";\n        std::cout.width(16);\n        std::cout.fill('0');\n        std::cout << std::hex << builds[i].hash << std::dec << '\\n';\n    }\n\n    std::vector<std::string> diffs;\n    if (builds[0].name != builds[1].name) diffs.push_back(\"name\");\n    if (builds[0].normalizedMtime != builds[1].normalizedMtime) diffs.push_back(\"mtime\");\n    if (join(builds[0].normalizedSources) != join(builds[1].normalizedSources)) diffs.push_back(\"sources\");\n    if (join(builds[0].normalizedFlags) != join(builds[1].normalizedFlags)) diffs.push_back(\"flags\");\n\n    for (const auto& field : diffs) std::cout << \"diff \" << field << '\\n';\n    std::cout << (diffs.empty() ? \"result: identical\" : \"result: differs\") << '\\n';\n    return 0;\n}\n",
      "solution": "#include <algorithm>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Build {\n    std::string name;\n    long long mtime = 0;\n    std::vector<std::string> sources;\n    std::vector<std::string> flags;\n    long long normalizedMtime = 0;\n    std::vector<std::string> normalizedSources;\n    std::vector<std::string> normalizedFlags;\n    std::string canonical;\n    unsigned long long hash = 0;\n};\n\nstatic std::string join(const std::vector<std::string>& items) {\n    if (items.empty()) return \"-\";\n    std::string out;\n    for (std::size_t i = 0; i < items.size(); ++i) {\n        if (i) out += ',';\n        out += items[i];\n    }\n    return out;\n}\n\nstatic unsigned long long fnv1a(const std::string& text) {\n    unsigned long long hash = 14695981039346656037ULL;\n    for (const unsigned char ch : text) {\n        hash ^= ch;\n        hash *= 1099511628211ULL;\n    }\n    return hash;\n}\n\nint main() {\n    long long epoch = 0;\n    std::string root;\n    if (!(std::cin >> epoch >> root)) return 0;\n\n    Build builds[2];\n    for (auto& build : builds) {\n        int sourceCount = 0;\n        std::cin >> build.name >> build.mtime >> sourceCount;\n        build.sources.resize(static_cast<std::size_t>(sourceCount));\n        for (auto& source : build.sources) std::cin >> source;\n        int flagCount = 0;\n        std::cin >> flagCount;\n        build.flags.resize(static_cast<std::size_t>(flagCount));\n        for (auto& flag : build.flags) std::cin >> flag;\n    }\n\n    for (auto& build : builds) {\n        build.normalizedMtime = std::min(build.mtime, epoch);\n        build.normalizedSources = build.sources;\n        for (auto& source : build.normalizedSources) {\n            const std::string prefix = root + \"/\";\n            if (source.rfind(prefix, 0) == 0) source = source.substr(prefix.size());\n        }\n        std::sort(build.normalizedSources.begin(), build.normalizedSources.end());\n        build.normalizedSources.erase(\n            std::unique(build.normalizedSources.begin(), build.normalizedSources.end()),\n            build.normalizedSources.end());\n        build.normalizedFlags = build.flags;\n        std::sort(build.normalizedFlags.begin(), build.normalizedFlags.end());\n        build.normalizedFlags.erase(\n            std::unique(build.normalizedFlags.begin(), build.normalizedFlags.end()),\n            build.normalizedFlags.end());\n        build.canonical = build.name + \"|\" + std::to_string(build.normalizedMtime) + \"|\" +\n                          join(build.normalizedSources) + \"|\" + join(build.normalizedFlags);\n        build.hash = fnv1a(build.canonical);\n    }\n\n    for (std::size_t i = 0; i < 2; ++i) {\n        std::cout << \"build \" << static_cast<char>('a' + i)\n                  << \" canonical=\" << builds[i].canonical << \" hash=0x\";\n        std::cout.width(16);\n        std::cout.fill('0');\n        std::cout << std::hex << builds[i].hash << std::dec << '\\n';\n    }\n\n    std::vector<std::string> diffs;\n    if (builds[0].name != builds[1].name) diffs.push_back(\"name\");\n    if (builds[0].normalizedMtime != builds[1].normalizedMtime) diffs.push_back(\"mtime\");\n    if (join(builds[0].normalizedSources) != join(builds[1].normalizedSources)) diffs.push_back(\"sources\");\n    if (join(builds[0].normalizedFlags) != join(builds[1].normalizedFlags)) diffs.push_back(\"flags\");\n\n    for (const auto& field : diffs) std::cout << \"diff \" << field << '\\n';\n    std::cout << (diffs.empty() ? \"result: identical\" : \"result: differs\") << '\\n';\n    return 0;\n}\n",
      "hint": "先归一化两行记录，再拼串；比较时分字段进行，才能指出到底哪一项不同。FNV-1a 的初值是 14695981039346656037，质数是 1099511628211。",
      "success": "你已经能把构建输入规范成可比对的指纹。六个实验串起来，就是从源码到可复现货物的完整链路。",
      "tests": [
        {
          "name": "路径归一化",
          "stdin": "1700000000 /build/root\nprog 1700000000 2 /build/root/src/a.cpp /build/root/src/b.cpp 2 -O2 -g\nprog 1700000000 2 /build/root/src/b.cpp /build/root/src/a.cpp 2 -g -O2\n",
          "expected": "build a canonical=prog|1700000000|src/a.cpp,src/b.cpp|-O2,-g hash=0xc17ae7a1b63f4abc\nbuild b canonical=prog|1700000000|src/a.cpp,src/b.cpp|-O2,-g hash=0xc17ae7a1b63f4abc\nresult: identical\n"
        },
        {
          "name": "时间戳截断",
          "stdin": "1700000000 /w\ntool 1750000000 1 /w/m.cpp 1 -O2\ntool 1800000000 1 /w/m.cpp 1 -O2\n",
          "expected": "build a canonical=tool|1700000000|m.cpp|-O2 hash=0x66b6967cf6957497\nbuild b canonical=tool|1700000000|m.cpp|-O2 hash=0x66b6967cf6957497\nresult: identical\n"
        },
        {
          "name": "标志差异",
          "stdin": "1700000000 /w\napp 1700000000 1 /w/x.cpp 2 -O2 -g\napp 1700000000 1 /w/x.cpp 3 -O2 -g -fPIC\n",
          "expected": "build a canonical=app|1700000000|x.cpp|-O2,-g hash=0x1b2bb0e824cc041f\nbuild b canonical=app|1700000000|x.cpp|-O2,-fPIC,-g hash=0x02e32bd869034df0\ndiff flags\nresult: differs\n"
        },
        {
          "name": "综合：根目录外路径与重复项",
          "stdin": "1600000000 /work\napp 1700000000 3 /work/x.cpp /other/y.cpp /work/x.cpp 3 -g -g -O1\napp 1600000000 3 /other/y.cpp /work/x.cpp /work/x.cpp 2 -O1 -g\n",
          "expected": "build a canonical=app|1600000000|/other/y.cpp,x.cpp|-O1,-g hash=0x56277ed49603e7c5\nbuild b canonical=app|1600000000|/other/y.cpp,x.cpp|-O1,-g hash=0x56277ed49603e7c5\nresult: identical\n"
        },
        {
          "name": "综合：全部字段不同",
          "stdin": "100 /srv\none 100 1 /srv/a.cpp 1 -O0\ntwo 99 2 /srv/b.cpp /srv/a.cpp 2 -O2 -g\n",
          "expected": "build a canonical=one|100|a.cpp|-O0 hash=0x6f8fcbcc686226cc\nbuild b canonical=two|99|a.cpp,b.cpp|-O2,-g hash=0xd414b5246036fab2\ndiff name\ndiff mtime\ndiff sources\ndiff flags\nresult: differs\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "SOURCE_DATE_EPOCH 的主要作用是什么？",
        "options": [
          "设置系统时钟，让构建机时间一致",
          "加密构建产物",
          "强制使用 UTC 时区编译",
          "让工具链把所有内嵌时间戳截断到约定值"
        ],
        "answer": 3,
        "explanation": "它是一个约定值，编译器与打包工具据此生成固定的时间字段，避免 __DATE__、归档 mtime 等随时间变化。"
      },
      {
        "q": "为什么可重复构建不能只比较 build-id？",
        "options": [
          "build-id 只存在于共享库",
          "build-id 可能随机生成，也未必覆盖全部产物内容",
          "build-id 是加密哈希，无法比较",
          "build-id 会随 ASLR 改变"
        ],
        "answer": 1,
        "explanation": "uuid 模式的 build-id 每次不同；sha1 模式也未必覆盖调试信息与打包元数据。判断等价仍要逐字节比较。"
      }
    ],
    "interview": [
      {
        "q": "同一个项目在 CI 上可复现，开发机却不行，你会从哪里查起？",
        "a": "先比环境：工具链版本与路径、locale、时区、文件系统大小写。再比输入：是否都设置了 SOURCE_DATE_EPOCH 与 prefix-map，缓存是否被复用，构建目录是否不同。最后比产物：用 diffoscope 看差异落在调试信息、字符串还是归档元数据，逐项对应到开关。CI 与开发机的差异通常就在路径与缓存两处。"
      },
      {
        "q": "可重复构建对供应链安全的价值体现在哪？",
        "a": "第三方可以独立构建并逐字节比对，验证发布包确实来自声称的源码，而不是夹带私货；出现漏洞时能确认受影响范围；缓存与增量构建可以安全复用。它不能替代签名，但让签名有了可验证的语义：签名保护的是可复现的输入到输出的映射。"
      }
    ]
  }
];
