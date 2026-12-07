// Native Lab · 综合挑战扩展包 C：系统与边界挑战的六个可运行实验。
// 对应 curriculum.js 的 capstone-systems（系统与边界挑战）模块。
// 全部练习是纯 C++20 的 stdin/stdout 模拟，不依赖真实 ELF 解析库、
// 链接器、调试器或 Android 运行时，可在任意桌面环境用 clang++ -std=c++20 编译运行。
// concepts 与 deepDive 只使用 p / h / code / callout / table / list 六种块。

export const CAPSTONE_LAB_PLUS2_C_LESSONS = [
  {
    "id": "capstone-elf-loader",
    "trackId": "capstone",
    "module": "系统与边界挑战",
    "chapter": "K01 / ELF 装载",
    "title": "挑战：ELF 程序头与装载视图",
    "subtitle": "从程序头表到内存镜像，装载器只做映射、清零与入口校验三件事。",
    "difficulty": 3,
    "minutes": 30,
    "tags": [
      "ELF",
      "loader",
      "program header",
      "mmap",
      "bss"
    ],
    "objectives": [
      "说清节头表与程序头表的分工，读出 PT_LOAD 的 offset、vaddr、filesz 与 memsz",
      "按文件偏移完成字节级映射，并把 memsz 大于 filesz 的部分清零",
      "校验越界、重叠与入口地址，输出可复核的装载统计"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "同一个 ELF 文件有两套视图。链接视图由节头表描述，关注 .text、.rodata、.data、.bss 这些节，供链接器和调试器使用；执行视图由程序头表描述，关注带权限的段，供内核与动态装载器使用。装载器不关心节名，只认 PT_LOAD 段。理解这一点，才能解释为什么 strip 掉节头表之后程序仍然能跑。"
      },
      {
        "type": "code",
        "title": "一个 PT_LOAD 程序头的关键字段",
        "code": "p_type   = PT_LOAD\np_offset = 0x1000   // 在文件中的起始偏移\np_vaddr  = 0x401000 // 映射到的虚拟地址\np_filesz = 0x0200   // 文件中有副本的字节数\np_memsz  = 0x0300   // 内存中占用的字节数\np_flags  = R | X    // 读、写、执行权限"
      },
      {
        "type": "p",
        "text": "filesz 与 memsz 的差值就是需要清零的部分。文件的字节被原样复制到 vaddr，剩下的 memsz - filesz 字节必须写零。.bss 里的未初始化全局变量并不占文件空间，它们依赖装载器提供零页；少清一块，程序读到的就是上一个进程留下的残留数据，这类错误往往只在特定启动顺序下复现。"
      },
      {
        "type": "table",
        "headers": [
          "字段",
          "含义",
          "装载时的检查"
        ],
        "rows": [
          [
            "offset",
            "文件内偏移",
            "offset + filesz 不得超过文件长度"
          ],
          [
            "vaddr",
            "目标虚拟地址",
            "段区间必须落在用户地址空间内"
          ],
          [
            "filesz",
            "文件副本字节数",
            "不得大于 memsz"
          ],
          [
            "memsz",
            "内存占用字节数",
            "决定映射长度与清零范围"
          ],
          [
            "flags",
            "R/W/X 权限",
            "入口地址必须落在可执行段内"
          ]
        ]
      },
      {
        "type": "p",
        "text": "真实映射以页为单位，mmap 要求文件偏移按页对齐，并且 vaddr 与 offset 对页大小同余。链接器会精心安排段，使这个条件成立。本课为了把语义讲清楚，按字节精确映射；等你回到真实工具链，只需在映射前多做一次页对齐与同余检查。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "损坏的文件必须拒绝",
        "text": "filesz 大于 memsz、offset + filesz 越过文件末尾，都属于损坏输入。装载器不能静默截断，也不能读越界内存后继续执行；正确做法是带着段下标报错并终止。安全边界上的工具，处理坏输入的能力和正常路径同样重要。"
      },
      {
        "type": "p",
        "text": "多个 PT_LOAD 段的地址区间原则上不应重叠。重叠意味着同一块虚拟内存有两个来源，最终内容取决于装载顺序，行为不可复现。手工构造的加壳文件有时故意重叠，但通用装载器应当把它当成异常报告出来，而不是后写覆盖先写。"
      },
      {
        "type": "p",
        "text": "入口点 e_entry 是虚拟地址。对 ET_EXEC 它已经是最终地址；对 ET_DYN 它是相对基址的偏移，ASLR 之后必须加上实际装载偏移。判断入口是否合法，不能只看它是否小于文件长度，而要检查它是否落在某个带 X 权限的段区间内。"
      },
      {
        "type": "code",
        "title": "装载循环的骨架",
        "code": "cursor = 0\nfor each PT_LOAD segment:\n    validate(offset, filesz, memsz, file_size)\n    for i in [0, filesz):\n        image[vaddr + i] = file[offset + i]\n    for i in [filesz, memsz):\n        image[vaddr + i] = 0\n\nentry_ok = any(entry in [vaddr, vaddr + memsz) and X in flags)"
      },
      {
        "type": "p",
        "text": "校验和是装载结果最便宜的指纹。把所有映射后的字节相加，BSS 记为 0，就能在不打印整块内存的前提下发现映射偏移、清零范围或字节序的错误。真实系统还会用页表项、内存区间和 build-id 做更强的验证。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "用两条命令对照装载视图",
        "text": "readelf -l 打印程序头表，/proc/self/maps 打印进程实际的内存区间。把 vaddr、memsz、flags 与 maps 里的行列对照，就能看到程序头如何一步步变成页表项；这比死记字段含义有效得多。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么按段装载而不是按节装载"
      },
      {
        "type": "p",
        "text": "节是链接与调试概念，段是权限与映射概念。一个可执行段可能同时包含 .text、.rodata 和 .plt；把它们合并成一次映射，页表项更少，系统调用更少，权限也只需设置一次。反过来，.data 与 .bss 需要可写，就必须和只读代码分开。装载器按段工作，是因为页表只认权限，不认节名。"
      },
      {
        "type": "list",
        "items": [
          "节头表在运行时可以完全不存在，程序头表必须存在，否则内核无法建立映射",
          "同一段内的节共享权限，跨段合并会破坏 W^X 之类的安全策略",
          "按段映射还便于实现按需分页：只有真正访问到的页才从文件读入"
        ]
      }
    ],
    "exercise": {
      "title": "装载一个迷你 ELF",
      "brief": "读取程序头表与文件内容，计算每个段的映射、BSS 清零量与镜像校验和，并校验入口地址。",
      "requirements": [
        "第一行读取 entry、程序头数量 phnum、文件大小 filesize，entry 与 filesize 为十六进制，phnum 为十进制",
        "随后 phnum 行读取 offset vaddr filesz memsz flags，前四个为十六进制，flags 由 R、W、X 组成",
        "最后一行读取 filesize 字节的十六进制串，每字节两位",
        "依次检查 filesz 不得大于 memsz、offset + filesz 不得越过文件、任意两段不得重叠；失败时输出 error 行并结束",
        "每个段输出一行 segment i: vaddr=0x地址 memsz=0x大小 flags=权限，地址用大写十六进制",
        "随后输出 entry、entry_ok、mapped、bss、checksum 五个字段",
        "mapped 为各段 memsz 之和，bss 为 memsz - filesz 之和，checksum 为所有映射字节之和且 BSS 记为 0"
      ],
      "starter": "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\n[[maybe_unused]] std::uint64_t parseHex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nstruct Segment {\n    std::uint64_t offset = 0;\n    std::uint64_t vaddr = 0;\n    std::uint64_t filesz = 0;\n    std::uint64_t memsz = 0;\n    std::string flags;\n};\n\n}  // namespace\n\nint main() {\n    std::string entryText;\n    int phnum = 0;\n    std::string fileSizeText;\n    if (!(std::cin >> entryText >> phnum >> fileSizeText)) return 0;\n\n    std::vector<Segment> segments;\n    for (int i = 0; i < phnum; ++i) {\n        Segment segment;\n        std::string offsetText, vaddrText, fileszText, memszText;\n        std::cin >> offsetText >> vaddrText >> fileszText >> memszText >> segment.flags;\n        // TODO: 用 parseHex 把四个十六进制字段写入 segment\n        segments.push_back(segment);\n    }\n\n    std::string payload;\n    std::cin >> payload;\n\n    // TODO: 校验段、建立内存镜像、统计 mapped/bss/checksum，并判断入口是否可执行\n    return 0;\n}\n",
      "solution": "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstd::uint64_t parseHex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nvoid printHex(std::uint64_t value) {\n    std::cout << \"0x\" << std::hex << std::uppercase << value << std::dec;\n}\n\nstruct Segment {\n    std::uint64_t offset = 0;\n    std::uint64_t vaddr = 0;\n    std::uint64_t filesz = 0;\n    std::uint64_t memsz = 0;\n    std::string flags;\n};\n\n}  // namespace\n\nint main() {\n    std::string entryText;\n    int phnum = 0;\n    std::string fileSizeText;\n    if (!(std::cin >> entryText >> phnum >> fileSizeText)) return 0;\n    const std::uint64_t fileSize = parseHex(fileSizeText);\n\n    std::vector<Segment> segments;\n    for (int i = 0; i < phnum; ++i) {\n        std::string offsetText, vaddrText, fileszText, memszText, flags;\n        std::cin >> offsetText >> vaddrText >> fileszText >> memszText >> flags;\n        segments.push_back({parseHex(offsetText), parseHex(vaddrText), parseHex(fileszText),\n                            parseHex(memszText), flags});\n    }\n\n    std::string payload;\n    std::cin >> payload;\n\n    for (int i = 0; i < phnum; ++i) {\n        const Segment& seg = segments[i];\n        if (seg.filesz > seg.memsz) {\n            std::cout << \"error: segment \" << i << \" filesz exceeds memsz\\n\";\n            return 0;\n        }\n        if (seg.offset + seg.filesz > fileSize ||\n            payload.size() < (seg.offset + seg.filesz) * 2) {\n            std::cout << \"error: segment \" << i << \" exceeds file\\n\";\n            return 0;\n        }\n    }\n\n    for (int i = 0; i < phnum; ++i) {\n        for (int j = i + 1; j < phnum; ++j) {\n            const Segment& a = segments[static_cast<std::size_t>(i)];\n            const Segment& b = segments[static_cast<std::size_t>(j)];\n            if (a.vaddr < b.vaddr + b.memsz && b.vaddr < a.vaddr + a.memsz) {\n                std::cout << \"error: overlap \" << i << ' ' << j << '\\n';\n                return 0;\n            }\n        }\n    }\n\n    std::map<std::uint64_t, unsigned> image;\n    for (const Segment& seg : segments) {\n        for (std::uint64_t k = 0; k < seg.filesz; ++k) {\n            const std::size_t pos = static_cast<std::size_t>((seg.offset + k) * 2);\n            image[seg.vaddr + k] = static_cast<unsigned>(std::stoul(payload.substr(pos, 2), nullptr, 16));\n        }\n        for (std::uint64_t k = seg.filesz; k < seg.memsz; ++k) {\n            image[seg.vaddr + k] = 0;\n        }\n    }\n\n    std::uint64_t mapped = 0;\n    std::uint64_t bss = 0;\n    for (const Segment& seg : segments) {\n        mapped += seg.memsz;\n        bss += seg.memsz - seg.filesz;\n    }\n\n    std::uint64_t checksum = 0;\n    for (const auto& entry : image) {\n        checksum += entry.second;\n    }\n\n    const std::uint64_t entry = parseHex(entryText);\n    bool entryOk = false;\n    for (const Segment& seg : segments) {\n        if (seg.flags.find('X') != std::string::npos && entry >= seg.vaddr &&\n            entry < seg.vaddr + seg.memsz) {\n            entryOk = true;\n        }\n    }\n\n    for (int i = 0; i < phnum; ++i) {\n        const Segment& seg = segments[static_cast<std::size_t>(i)];\n        std::cout << \"segment \" << i << \": vaddr=\";\n        printHex(seg.vaddr);\n        std::cout << \" memsz=\";\n        printHex(seg.memsz);\n        std::cout << \" flags=\" << seg.flags << '\\n';\n    }\n\n    std::cout << \"entry: \";\n    printHex(entry);\n    std::cout << '\\n';\n    std::cout << \"entry_ok: \" << (entryOk ? \"yes\" : \"no\") << '\\n';\n    std::cout << \"mapped: \" << mapped << '\\n';\n    std::cout << \"bss: \" << bss << '\\n';\n    std::cout << \"checksum: \" << checksum << '\\n';\n    return 0;\n}\n",
      "hint": "先把四个十六进制字段全部用 parseHex 读入，再按 filesz 大于 memsz、文件越界、段重叠的顺序做校验。映射用 map<uint64_t, unsigned> 最省事，BSS 写 0 之后校验和自然正确。入口判断用半开区间，并且只认 flags 里含 X 的段。",
      "success": "你已经把程序头表变成了可核对的内存镜像。下一关处理链接阶段：节布局、符号解析与重定位写回。",
      "tests": [
        {
          "name": "单段只读装载",
          "stdin": "0x401000 1 8\n0 0x401000 8 8 RX\n9090C3CCCCCCCCCC\n",
          "expected": "segment 0: vaddr=0x401000 memsz=0x8 flags=RX\nentry: 0x401000\nentry_ok: yes\nmapped: 8\nbss: 0\nchecksum: 1503\n"
        },
        {
          "name": "代码段与数据段",
          "stdin": "0x401008 2 20\n0 0x400000 10 10 R\n10 0x401000 8 18 RW\n00112233445566778899AABBCCDDEEFFDEADBEEF012345670000000000000000\n",
          "expected": "segment 0: vaddr=0x400000 memsz=0x10 flags=R\nsegment 1: vaddr=0x401000 memsz=0x18 flags=RW\nentry: 0x401008\nentry_ok: no\nmapped: 40\nbss: 16\nchecksum: 3072\n"
        },
        {
          "name": "入口不在任何段",
          "stdin": "0x401000 2 10\n0 0x400000 8 8 RX\n8 0x402000 8 8 RW\n11111111111111112222222222222222\n",
          "expected": "segment 0: vaddr=0x400000 memsz=0x8 flags=RX\nsegment 1: vaddr=0x402000 memsz=0x8 flags=RW\nentry: 0x401000\nentry_ok: no\nmapped: 16\nbss: 0\nchecksum: 408\n"
        },
        {
          "name": "综合：多段装载与 BSS 清零",
          "stdin": "0x401000 3 30\n0 0x400000 10 10 R\n10 0x401000 8 28 RX\n18 0x402000 8 8 RW\n00112233445566778899AABBCCDDEEFF0F1E2D3C4B5A6978A1A2A3A4A5A6A7A800000000000000000000000000000000\n",
          "expected": "segment 0: vaddr=0x400000 memsz=0x10 flags=R\nsegment 1: vaddr=0x401000 memsz=0x28 flags=RX\nsegment 2: vaddr=0x402000 memsz=0x8 flags=RW\nentry: 0x401000\nentry_ok: yes\nmapped: 64\nbss: 32\nchecksum: 3896\n"
        },
        {
          "name": "综合：越界段与错误报告",
          "stdin": "0x400000 2 18\n0 0x400000 8 8 RX\n10 0x401000 10 10 RW\n9090909090909090AABBCCDDEEFF00112233445566778899\n",
          "expected": "error: segment 1 exceeds file\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "一个 PT_LOAD 段的 filesz 为 0x200、memsz 为 0x300，装载器应当如何处理？",
        "options": [
          "只复制 0x200 字节，剩余 0x100 字节写零",
          "复制 0x300 字节，文件不够就补零",
          "只映射 0x200 字节，memsz 仅用于校验",
          "把 memsz 改成 filesz 后映射"
        ],
        "answer": 0,
        "explanation": "filesz 是文件中有副本的字节数，memsz 是内存中占用的字节数。多出来的 0x100 字节属于 .bss，必须显式清零，不能从文件里多读。"
      },
      {
        "q": "判断入口地址是否合法时，最可靠的依据是？",
        "options": [
          "入口小于文件长度",
          "入口落在某个带 X 权限段的半开区间内",
          "入口是页大小的整数倍",
          "入口等于第一个 PT_LOAD 的 vaddr"
        ],
        "answer": 1,
        "explanation": "入口是虚拟地址，文件长度与页对齐都不能说明它可执行。只有落在带执行权限段的 [vaddr, vaddr + memsz) 内，入口才可能被取指。"
      }
    ],
    "interview": [
      {
        "q": "线上出现「全局变量初值随机」的问题，你会怎么排查装载路径？",
        "a": "先确认变量是否真的落在 .bss：用 nm 看符号类型，用 readelf -S 看它属于哪个节。接着核对程序头里对应段的 filesz 与 memsz，以及装载器是否清零了 memsz - filesz 的部分。如果清零被优化掉，或者自定义装载器只复制文件内容，就会读到上一进程的残留。最后用 /proc/self/maps 对照段区间与权限，确认没有重叠映射。"
      },
      {
        "q": "为什么真实装载器要求文件偏移与虚拟地址按页同余？",
        "a": "mmap 的最小映射单位是页，映射时只能指定一个页对齐的文件偏移，页内偏移由虚拟地址的低位决定。若 vaddr 与 offset 的低位不一致，文件内容就会错位。链接器通过把段按页对齐来保证这个条件，装载器则把它当作输入契约来校验。"
      }
    ]
  },
  {
    "id": "capstone-linker",
    "trackId": "capstone",
    "module": "系统与边界挑战",
    "chapter": "K02 / 符号解析与重定位",
    "title": "挑战：符号解析与两类重定位",
    "subtitle": "给节分配地址、给符号算出值，再把 32 位重定位写回指令流。",
    "difficulty": 4,
    "minutes": 34,
    "tags": [
      "linker",
      "relocation",
      "symbol",
      "PC32",
      "layout"
    ],
    "objectives": [
      "按输入顺序与对齐规则为每个节分配虚拟地址",
      "区分已定义与未定义符号，计算 ABS32 与 PC32 的重定位值",
      "用最终的字节序列与校验和验证链接结果"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "链接器做三件事：布局、符号解析、重定位。布局给每个输入节分配输出地址；符号解析把每个引用绑定到唯一的定义；重定位把占位值改写成最终地址。三者顺序不能颠倒，因为重定位需要符号的最终值，而符号值又依赖节布局。"
      },
      {
        "type": "code",
        "title": "先布局，再算符号",
        "code": "cursor = 0\nfor section in input_order:\n    cursor = align_up(cursor, section.align)\n    section.addr = cursor\n    cursor += section.size\n\nsymbol.value = base + section.addr + symbol.offset"
      },
      {
        "type": "p",
        "text": "符号的值由三部分相加：模块基址、节起始地址、符号在节内的偏移。模块基址为 0 时得到的是链接时地址，加载时再加实际基址。未定义符号没有值，引用它的重定位只能标记为未解析，等待运行期绑定或最终报错。"
      },
      {
        "type": "p",
        "text": "ABS32 写入 S + A，其中 S 是符号值、A 是加数，结果是一个绝对地址。PC32 写入 S + A - P，其中 P 是被改写字段自身的地址。x86-64 的 call 与 jmp 使用 PC 相对编码，因为指令流和目标的差值在整体搬移时保持不变，位置无关代码才能成立。"
      },
      {
        "type": "code",
        "title": "把 32 位结果按小端写回",
        "code": "std::uint32_t value = static_cast<std::uint32_t>(S + A - P);\nfor (int byte = 0; byte < 4; ++byte) {\n    text[offset + byte] = (value >> (byte * 8)) & 0xFF;\n}"
      },
      {
        "type": "table",
        "headers": [
          "类型",
          "公式",
          "典型用途"
        ],
        "rows": [
          [
            "ABS32",
            "S + A",
            "全局变量地址、绝对跳转表"
          ],
          [
            "PC32",
            "S + A - P",
            "call、jmp、RIP 相对寻址"
          ],
          [
            "ABS64",
            "S + A",
            "64 位指针常量"
          ],
          [
            "GOTPCREL",
            "GOT 项 + A - P",
            "位置无关代码访问外部符号"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "P 是字段地址，不是节地址",
        "text": "PC32 里最容易错的是 P。它是被改写的那 4 个字节的运行时地址，等于节基址加重定位偏移。用成节基址，call 会稳定地跳错几个字节；用成符号地址，差值恒为零。写完先用「同一节内 call 自身偏移 0，结果应为 -4」做一次自检。"
      },
      {
        "type": "p",
        "text": "C++ 里对无符号数直接做减法再截断，虽然大多数平台得到期望的补码，但语义上容易踩坑。稳妥写法是先把三部分转成有符号的 64 位中间值，算完再 static_cast 到 uint32_t，让截断行为显式可见。"
      },
      {
        "type": "p",
        "text": "未定义符号不是立刻失败。静态链接器会继续在其它目标文件和静态库里找，只有全部输入都处理完仍找不到，才报 undefined reference。本课保留 unresolved 计数，模拟这个中间状态：已解析的重定位照常写回，未解析的保持原样并计数。"
      },
      {
        "type": "code",
        "title": "用 readelf 观察真实重定位",
        "code": "readelf -r app.o\n# 偏移      类型            符号\n# 000000000004  R_X86_64_PC32   func - 4\n# 000000000018  R_X86_64_64     table + 0"
      },
      {
        "type": "callout",
        "title": "先对拍最小例子",
        "text": "布局、符号值、重定位三类错误会互相掩盖。先构造一个节、一个符号、一条 PC32 的最小输入，确认输出字节与手算一致，再逐步增加节、未定义符号与负加数。每加一个维度就固定一组期望输出，排查成本会低一个数量级。",
        "tone": "tip"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么链接器不直接生成绝对地址"
      },
      {
        "type": "p",
        "text": "因为地址要到加载时才知道。PIE 可执行文件与共享库会被映射到随机基址，ASLR 让每次运行的绝对地址都不同。若代码里写死绝对地址，加载器就必须逐条改写指令，这会污染只读代码页，也会让多个进程无法共享同一份物理页。PC 相对寻址与 GOT 把「地址」推迟到运行期，才换来位置无关与页面共享。"
      },
      {
        "type": "list",
        "items": [
          "PC 相对编码让代码段与数据段一起搬移时差值不变",
          "外部符号走 GOT，动态链接器只需改数据页里的一列指针",
          "文本重定位会破坏只读页共享，是安全与性能都要避免的形态"
        ]
      }
    ],
    "exercise": {
      "title": "迷你链接器：布局、符号与重定位",
      "brief": "读取节表、符号表与重定位表，计算符号地址，应用 ABS32 与 PC32 重定位，输出 .text 字节与校验和。",
      "requirements": [
        "第一行读取 base 与节数量，base 为十六进制，节数量为十进制",
        "随后每行读取 name size align，按输入顺序布局，size 与 align 为十进制",
        "读取符号数量，随后每行读取 name section offset，offset 为十六进制，section 为 - 表示未定义",
        "读取重定位数量，随后每行读取 offset type symbol addend，offset 为十六进制，type 为 ABS32 或 PC32，addend 为十进制可负",
        "只改写 .text；重定位偏移相对 .text 起点，必须能容纳 4 字节",
        "第一行输出 .text: 后跟空格分隔的两位大写十六进制字节，随后输出 symbols: 与每行 name=0x地址 或 name=UND",
        "每条重定位输出 reloc i: TYPE symbol -> 0x结果 或 reloc i: TYPE symbol -> unresolved，最后输出 unresolved 计数与 8 位十六进制 checksum"
      ],
      "starter": "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\n[[maybe_unused]] std::uint64_t parseHex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\n[[maybe_unused]] std::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {\n    if (alignment <= 1) return value;\n    return (value + alignment - 1) / alignment * alignment;\n}\n\nstruct SectionInput {\n    std::string name;\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n};\n\nstruct SymbolInput {\n    std::string name;\n    std::string section;\n    std::uint64_t offset = 0;\n};\n\nstruct RelocationInput {\n    std::uint64_t offset = 0;\n    std::string type;\n    std::string symbol;\n    long long addend = 0;\n};\n\n}  // namespace\n\nint main() {\n    std::string baseText;\n    int sectionCount = 0;\n    if (!(std::cin >> baseText >> sectionCount)) return 0;\n\n    std::vector<SectionInput> sections;\n    for (int i = 0; i < sectionCount; ++i) {\n        SectionInput section;\n        std::cin >> section.name >> section.size >> section.align;\n        sections.push_back(section);\n    }\n\n    int symbolCount = 0;\n    std::cin >> symbolCount;\n    std::vector<SymbolInput> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        SymbolInput symbol;\n        std::string offsetText;\n        std::cin >> symbol.name >> symbol.section >> offsetText;\n        // TODO: 用 parseHex 写入 symbol.offset\n        symbols.push_back(symbol);\n    }\n\n    int relocationCount = 0;\n    std::cin >> relocationCount;\n    std::vector<RelocationInput> relocations;\n    for (int i = 0; i < relocationCount; ++i) {\n        RelocationInput relocation;\n        std::string offsetText;\n        std::cin >> offsetText >> relocation.type >> relocation.symbol >> relocation.addend;\n        relocations.push_back(relocation);\n    }\n\n    // TODO: 布局节、解析符号、应用重定位并输出\n    return 0;\n}\n",
      "solution": "#include <cstdint>\n#include <iomanip>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstd::uint64_t parseHex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nstd::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {\n    if (alignment <= 1) return value;\n    return (value + alignment - 1) / alignment * alignment;\n}\n\nstruct Section {\n    std::uint64_t addr = 0;\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n};\n\nstruct Symbol {\n    std::string name;\n    std::string section;\n    std::uint64_t offset = 0;\n    bool defined = false;\n    std::uint64_t value = 0;\n};\n\nstruct Relocation {\n    std::uint64_t offset = 0;\n    std::string type;\n    std::string symbol;\n    long long addend = 0;\n};\n\n}  // namespace\n\nint main() {\n    std::string baseText;\n    int sectionCount = 0;\n    if (!(std::cin >> baseText >> sectionCount)) return 0;\n    const std::uint64_t base = parseHex(baseText);\n\n    std::map<std::string, Section> sections;\n    std::uint64_t cursor = 0;\n    for (int i = 0; i < sectionCount; ++i) {\n        std::string name;\n        std::uint64_t size = 0;\n        std::uint64_t align = 1;\n        std::cin >> name >> size >> align;\n        cursor = alignUp(cursor, align);\n        sections[name] = Section{cursor, size, align};\n        cursor += size;\n    }\n\n    const auto textIt = sections.find(\".text\");\n    if (textIt == sections.end()) {\n        std::cout << \"error: missing .text\\n\";\n        return 0;\n    }\n\n    int symbolCount = 0;\n    std::cin >> symbolCount;\n    std::vector<Symbol> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        Symbol symbol;\n        std::string offsetText;\n        std::cin >> symbol.name >> symbol.section >> offsetText;\n        symbol.offset = parseHex(offsetText);\n        const auto sectionIt = sections.find(symbol.section);\n        if (symbol.section != \"-\" && sectionIt != sections.end()) {\n            symbol.defined = true;\n            symbol.value = base + sectionIt->second.addr + symbol.offset;\n        }\n        symbols.push_back(symbol);\n    }\n\n    int relocationCount = 0;\n    std::cin >> relocationCount;\n    std::vector<Relocation> relocations;\n    for (int i = 0; i < relocationCount; ++i) {\n        Relocation relocation;\n        std::string offsetText;\n        std::cin >> offsetText >> relocation.type >> relocation.symbol >> relocation.addend;\n        relocation.offset = parseHex(offsetText);\n        relocations.push_back(relocation);\n    }\n\n    std::vector<std::uint8_t> text(static_cast<std::size_t>(textIt->second.size), 0);\n    std::vector<bool> applied(relocations.size(), false);\n    std::vector<std::uint32_t> values(relocations.size(), 0);\n\n    for (std::size_t i = 0; i < relocations.size(); ++i) {\n        const Relocation& relocation = relocations[i];\n        const Symbol* target = nullptr;\n        for (const Symbol& symbol : symbols) {\n            if (symbol.name == relocation.symbol) {\n                target = &symbol;\n                break;\n            }\n        }\n        if (target == nullptr || !target->defined) continue;\n        if (relocation.offset + 4 > textIt->second.size) {\n            std::cout << \"error: relocation \" << i << \" out of range\\n\";\n            return 0;\n        }\n\n        const std::uint64_t place = base + textIt->second.addr + relocation.offset;\n        std::int64_t value = 0;\n        if (relocation.type == \"PC32\") {\n            value = static_cast<std::int64_t>(target->value) + relocation.addend -\n                    static_cast<std::int64_t>(place);\n        } else {\n            value = static_cast<std::int64_t>(target->value) + relocation.addend;\n        }\n        const std::uint32_t encoded = static_cast<std::uint32_t>(value);\n        values[i] = encoded;\n        applied[i] = true;\n        for (int byte = 0; byte < 4; ++byte) {\n            text[static_cast<std::size_t>(relocation.offset) + static_cast<std::size_t>(byte)] =\n                static_cast<std::uint8_t>((encoded >> (byte * 8)) & 0xFFU);\n        }\n    }\n\n    std::cout << \".text:\";\n    for (const std::uint8_t byte : text) {\n        std::cout << ' ' << std::hex << std::uppercase << std::setw(2) << std::setfill('0')\n                  << static_cast<int>(byte) << std::dec;\n    }\n    std::cout << '\\n';\n\n    std::cout << \"symbols:\\n\";\n    for (const Symbol& symbol : symbols) {\n        std::cout << symbol.name << '=';\n        if (symbol.defined) {\n            std::cout << \"0x\" << std::hex << std::uppercase << symbol.value << std::dec;\n        } else {\n            std::cout << \"UND\";\n        }\n        std::cout << '\\n';\n    }\n\n    std::uint64_t checksum = 0;\n    for (const std::uint8_t byte : text) checksum += byte;\n\n    int unresolved = 0;\n    for (std::size_t i = 0; i < relocations.size(); ++i) {\n        const Relocation& relocation = relocations[i];\n        std::cout << \"reloc \" << i << \": \" << relocation.type << ' ' << relocation.symbol << \" -> \";\n        if (applied[i]) {\n            std::cout << \"0x\" << std::hex << std::uppercase << values[i] << std::dec;\n        } else {\n            std::cout << \"unresolved\";\n            ++unresolved;\n        }\n        std::cout << '\\n';\n    }\n\n    std::cout << \"unresolved: \" << unresolved << '\\n';\n    std::cout << \"checksum: 0x\" << std::hex << std::uppercase << std::setw(8)\n              << std::setfill('0') << checksum << std::dec << '\\n';\n    return 0;\n}\n",
      "hint": "先按输入顺序算出每个节的 addr，再算符号值。PC32 的 P 是 .text 基址加重定位偏移，不是节基址。重定位结果先放 int64_t，再 static_cast 到 uint32_t，最后按小端写四个字节；未解析的符号跳过写回但保留顺序与计数。",
      "success": "你完成了从节布局到重定位写回的闭环。下一关换到 ABI 视角：同样的源码，字段顺序不同就会得到不同的二进制布局。",
      "tests": [
        {
          "name": "两个符号与两类重定位",
          "stdin": "0x400000 2\n.text 16 16\n.data 8 8\n2\nmain .text 0\nmsg .data 0\n2\n0 ABS32 msg 0\n8 PC32 main -4\n",
          "expected": ".text: 10 00 40 00 00 00 00 00 F4 FF FF FF 00 00 00 00\nsymbols:\nmain=0x400000\nmsg=0x400010\nreloc 0: ABS32 msg -> 0x400010\nreloc 1: PC32 main -> 0xFFFFFFF4\nunresolved: 0\nchecksum: 0x00000441\n"
        },
        {
          "name": "未定义符号",
          "stdin": "0x400000 1\n.text 8 4\n1\nstart .text 0\n2\n0 ABS32 ext 0\n4 PC32 start 0\n",
          "expected": ".text: 00 00 00 00 FC FF FF FF\nsymbols:\nstart=0x400000\nreloc 0: ABS32 ext -> unresolved\nreloc 1: PC32 start -> 0xFFFFFFFC\nunresolved: 1\nchecksum: 0x000003F9\n"
        },
        {
          "name": "节对齐与地址计算",
          "stdin": "0x1000 2\n.data 8 8\n.text 16 16\n2\nmain .text 0\ng .data 4\n1\n0 ABS32 g 0\n",
          "expected": ".text: 04 10 00 00 00 00 00 00 00 00 00 00 00 00 00 00\nsymbols:\nmain=0x1010\ng=0x1004\nreloc 0: ABS32 g -> 0x1004\nunresolved: 0\nchecksum: 0x00000014\n"
        },
        {
          "name": "综合：负加数与多处重定位",
          "stdin": "0x8000 2\n.text 24 16\n.data 16 8\n2\ncode .text 0\nvalue .data 8\n3\n0 PC32 code 0\n4 ABS32 value 12\nC PC32 code -16\n",
          "expected": ".text: 00 00 00 00 2C 80 00 00 00 00 00 00 E4 FF FF FF 00 00 00 00 00 00 00 00\nsymbols:\ncode=0x8000\nvalue=0x8020\nreloc 0: PC32 code -> 0x0\nreloc 1: ABS32 value -> 0x802C\nreloc 2: PC32 code -> 0xFFFFFFE4\nunresolved: 0\nchecksum: 0x0000048D\n"
        },
        {
          "name": "综合：未定义符号与部分应用",
          "stdin": "0x200000 2\n.text 12 4\n.data 4 4\n3\nmain .text 0\nmissing - 0\ndata .data 0\n3\n0 ABS32 missing 0\n4 ABS32 data 4\n8 ABS32 main 0\n",
          "expected": ".text: 00 00 00 00 10 00 20 00 00 00 20 00\nsymbols:\nmain=0x200000\nmissing=UND\ndata=0x20000C\nreloc 0: ABS32 missing -> unresolved\nreloc 1: ABS32 data -> 0x200010\nreloc 2: ABS32 main -> 0x200000\nunresolved: 1\nchecksum: 0x00000050\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "PC32 重定位的计算公式 S + A - P 中，P 指的是？",
        "options": [
          "符号所在节的起始地址",
          "被改写字段自身的地址",
          "模块基址",
          "符号值"
        ],
        "answer": 1,
        "explanation": "P 是 place，即那 4 个字节在运行时的地址。PC 相对编码记录的是「从这条指令到目标」的差值，所以减去的必须是字段自身地址。"
      },
      {
        "q": "某个符号在符号表里标为未定义，链接器在输出中应当？",
        "options": [
          "把它的地址当成 0 并写回重定位",
          "跳过重定位写回，保留未解析状态并计数",
          "直接删除这条重定位",
          "随机选一个已定义符号替代"
        ],
        "answer": 1,
        "explanation": "未定义符号没有最终值，不能写回。正确做法是保留重定位、计为 unresolved，等所有输入处理完仍无定义时再报 undefined reference。"
      }
    ],
    "interview": [
      {
        "q": "链接时报 undefined reference，但符号明明在头文件里声明了，你会按什么顺序排查？",
        "a": "先确认声明只是声明，定义是否真的存在于某个翻译单元或库中。再用 nm -C 看目标文件里符号是 U 还是 T，确认名字与命名空间、重载签名一致。接着检查链接顺序：静态库只解析它出现之前未定义的符号，库放在使用者之后常常是根因。最后确认是否被 --gc-sections 或 visibility 设置裁掉。"
      },
      {
        "q": "为什么共享库里的全局变量访问通常要经过 GOT？",
        "a": "共享库的加载基址在编译时未知，代码段又必须保持只读与可共享，不能把绝对地址写进指令。编译器生成一条经 GOT 的间接访问，把最终地址放在可写的数据页里，由动态链接器在加载时填好。这样同一份代码页可以被多个进程共享，ASLR 也能正常工作。"
      }
    ]
  },
  {
    "id": "capstone-abi-checker",
    "trackId": "capstone",
    "module": "系统与边界挑战",
    "chapter": "K03 / 结构体布局与 ABI",
    "title": "挑战：结构体布局与 ABI 兼容检查",
    "subtitle": "对齐、填充与字段顺序决定二进制接口，换一个编译单元就可能读错偏移。",
    "difficulty": 3,
    "minutes": 28,
    "tags": [
      "ABI",
      "layout",
      "alignment",
      "padding",
      "struct"
    ],
    "objectives": [
      "按类型对齐逐字段计算偏移、结构体对齐与总大小",
      "解释内部填充与尾部填充的来源，说明字段重排为什么能省内存",
      "比较两份声明，定位第一个布局差异并判定二进制兼容性"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "ABI 是二进制层面的契约：类型大小、字段偏移、结构体对齐、调用约定、名字修饰、异常传播方式。两个编译单元源码相同，不代表 ABI 相同；编译器版本、目标平台、打包属性、甚至一个新增的虚函数，都可能改变布局。跨库边界传结构体，本质上是在传一份双方必须逐字节认同的协议。"
      },
      {
        "type": "table",
        "headers": [
          "类型",
          "大小",
          "对齐"
        ],
        "rows": [
          [
            "char",
            "1",
            "1"
          ],
          [
            "short",
            "2",
            "2"
          ],
          [
            "int",
            "4",
            "4"
          ],
          [
            "long",
            "8",
            "8"
          ],
          [
            "double",
            "8",
            "8"
          ],
          [
            "ptr",
            "8",
            "8"
          ]
        ]
      },
      {
        "type": "p",
        "text": "布局规则只有两条：每个字段的偏移必须向上取整到它的对齐；结构体总大小必须向上取整到结构体的对齐，而结构体对齐等于所有字段对齐的最大值。第一条产生内部填充，第二条产生尾部填充。填充字节的内容是未指定的，不能拿来比较，也不能直接写进文件或网络包。"
      },
      {
        "type": "code",
        "title": "布局计算",
        "code": "cursor = 0\nalign = 1\nfor field in fields:\n    cursor = align_up(cursor, field.align)\n    field.offset = cursor\n    cursor += field.size\n    align = max(align, field.align)\nsize = align_up(cursor, align)\npadding = size - sum(field.size)"
      },
      {
        "type": "p",
        "text": "数组的对齐等于元素对齐，不是整个数组的大小。int v[3] 占 12 字节，但只要求 4 字节对齐；如果按 12 对齐，后面的字段会被推远，结构体白白变大。这是手写布局代码最常见的错误之一。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "不要 memcpy 结构体做序列化",
        "text": "填充字节未初始化、端序随平台变化、指针宽度不同、ABI 版本可能升级，这四个问题会让 memcpy 出来的字节在另一端完全无法解释。跨进程、跨语言、落盘的数据必须用显式编码：逐字段写定点宽度整数，明确端序，并带上版本号。"
      },
      {
        "type": "p",
        "text": "字段重排能显著减少填充。把 8 字节对齐的成员放前面，4 字节、2 字节、1 字节依次靠后，通常可以把填充压到最少。代价是字段顺序变化本身就是 ABI 变化：已经编译好的调用方仍按旧偏移读写，重排后必须整体重编。"
      },
      {
        "type": "p",
        "text": "空结构体在 C++ 中大小为 1，这是为了保证同类型的不同对象拥有不同地址；C 语言里空结构体是扩展，大小由实现决定。布局检查器必须显式处理这个边界，不能简单地用「字段总大小」作为结果，否则空结构体会算成 0，数组下标与指针运算都会出错。"
      },
      {
        "type": "code",
        "title": "把布局假设写成编译期断言",
        "code": "struct Header {\n    std::uint32_t magic;\n    std::uint16_t version;\n    std::uint64_t length;\n};\n\nstatic_assert(sizeof(Header) == 16);\nstatic_assert(offsetof(Header, length) == 8);"
      },
      {
        "type": "table",
        "headers": [
          "来源",
          "对布局的影响"
        ],
        "rows": [
          [
            "#pragma pack",
            "取消填充，可能产生非对齐访问"
          ],
          [
            "虚函数",
            "对象头部多一个虚表指针"
          ],
          [
            "继承",
            "基类子对象按声明顺序排在前部"
          ],
          [
            "位域",
            "位级打包规则由 ABI 规定，跨编译器不稳定"
          ]
        ]
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "让编译器把布局打印出来",
        "text": "clang 可以用 -Xclang -fdump-record-layouts 打印每个记录类型的字段偏移、大小与对齐；GCC 有对应的 -fdump-lang-class。把输出和手算结果对照，比在调试器里逐个看地址快得多，也更不容易漏掉尾部填充。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：同一个结构体在两个编译单元里会不会布局不同"
      },
      {
        "type": "p",
        "text": "会，只要两个编译单元看到的定义或编译选项不同。常见触发条件包括：头文件版本不一致、条件编译分支不同、打包属性只加在一边、对齐设置不同、继承层次在一边被修改。这类问题不会在编译期报错，因为两边各自都是合法的；它只在运行时表现为字段读错、崩溃或数据错乱，是最难排查的一类 ABI 事故。"
      },
      {
        "type": "p",
        "text": "防御手段有三层：公共头文件只暴露稳定的前置声明与不透明指针；必须在边界传结构体时，用 static_assert 固定大小与关键偏移；发布前用 ABI 检查工具对比导出符号与类型布局。把假设写成编译期断言，问题就会在构建阶段暴露，而不是在用户设备上。"
      }
    ],
    "exercise": {
      "title": "结构体布局与 ABI 对照",
      "brief": "读取两份结构体声明，按对齐规则计算偏移、大小与填充，比较两者是否二进制兼容并给出第一个差异。",
      "requirements": [
        "第一行读取第一份声明的字段数，随后每行读取 type name count",
        "再读取第二份声明的字段数与字段，格式相同",
        "支持 char、short、int、long、double、ptr 六种类型，count 表示数组元素个数",
        "每个字段按自身对齐向上取整，结构体对齐取字段最大对齐，总大小向上取整到结构体对齐",
        "每份声明输出一行：A: size=总大小 align=对齐 padding=填充 offsets=字段:偏移，字段之间用空格分隔",
        "逐字段比较偏移与字段大小，输出 compatible 与第一个差异下标，完全一致时 diff 为 -1"
      ],
      "starter": "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Field {\n    std::string type;\n    std::string name;\n    long long count = 1;\n};\n\nstruct Layout {\n    std::vector<std::uint64_t> offsets;\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n    std::uint64_t padding = 0;\n};\n\n[[maybe_unused]] Layout layoutOf(const std::vector<Field>& fields) {\n    (void)fields;\n    Layout layout;\n    // TODO: 查表得到类型大小与对齐，再逐字段布局\n    return layout;\n}\n\n}  // namespace\n\nint main() {\n    int count = 0;\n    std::vector<Field> fields;\n    if (!(std::cin >> count)) return 0;\n    for (int i = 0; i < count; ++i) {\n        Field field;\n        std::cin >> field.type >> field.name >> field.count;\n        fields.push_back(field);\n    }\n\n    // TODO: 读取第二份声明，计算两份布局并输出比较结果\n    return 0;\n}\n",
      "solution": "#include <algorithm>\n#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Field {\n    std::string type;\n    std::string name;\n    long long count = 1;\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n};\n\nstruct Layout {\n    std::vector<std::uint64_t> offsets;\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n    std::uint64_t padding = 0;\n};\n\nstd::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {\n    if (alignment <= 1) return value;\n    return (value + alignment - 1) / alignment * alignment;\n}\n\nbool typeInfo(const std::string& type, std::uint64_t& size, std::uint64_t& align) {\n    if (type == \"char\") {\n        size = align = 1;\n    } else if (type == \"short\") {\n        size = align = 2;\n    } else if (type == \"int\") {\n        size = align = 4;\n    } else if (type == \"long\" || type == \"double\" || type == \"ptr\") {\n        size = align = 8;\n    } else {\n        return false;\n    }\n    return true;\n}\n\nLayout layoutOf(const std::vector<Field>& fields) {\n    Layout layout;\n    if (fields.empty()) {\n        layout.size = 1;\n        layout.align = 1;\n        return layout;\n    }\n\n    std::uint64_t cursor = 0;\n    std::uint64_t structAlign = 1;\n    std::uint64_t payload = 0;\n    for (const Field& field : fields) {\n        cursor = alignUp(cursor, field.align);\n        layout.offsets.push_back(cursor);\n        cursor += field.size;\n        payload += field.size;\n        structAlign = std::max(structAlign, field.align);\n    }\n    layout.align = structAlign;\n    layout.size = alignUp(cursor, structAlign);\n    layout.padding = layout.size - payload;\n    return layout;\n}\n\nvoid printLayout(const char* label, const std::vector<Field>& fields, const Layout& layout) {\n    std::cout << label << \": size=\" << layout.size << \" align=\" << layout.align\n              << \" padding=\" << layout.padding << \" offsets=\";\n    for (std::size_t i = 0; i < fields.size(); ++i) {\n        if (i != 0) std::cout << ' ';\n        std::cout << fields[i].name << ':' << layout.offsets[i];\n    }\n    std::cout << '\\n';\n}\n\nbool readStruct(std::vector<Field>& fields) {\n    int count = 0;\n    if (!(std::cin >> count)) return false;\n    for (int i = 0; i < count; ++i) {\n        Field field;\n        std::cin >> field.type >> field.name >> field.count;\n        if (field.count < 1) field.count = 1;\n        std::uint64_t elementSize = 0;\n        std::uint64_t elementAlign = 1;\n        if (!typeInfo(field.type, elementSize, elementAlign)) {\n            std::cout << \"error: unknown type \" << field.type << '\\n';\n            return false;\n        }\n        field.size = elementSize * static_cast<std::uint64_t>(field.count);\n        field.align = elementAlign;\n        fields.push_back(field);\n    }\n    return true;\n}\n\n}  // namespace\n\nint main() {\n    std::vector<Field> first;\n    if (!readStruct(first)) return 0;\n    std::vector<Field> second;\n    if (!readStruct(second)) return 0;\n\n    const Layout firstLayout = layoutOf(first);\n    const Layout secondLayout = layoutOf(second);\n    printLayout(\"A\", first, firstLayout);\n    printLayout(\"B\", second, secondLayout);\n\n    long long diff = -1;\n    const std::size_t shared = std::min(first.size(), second.size());\n    for (std::size_t i = 0; i < shared; ++i) {\n        if (firstLayout.offsets[i] != secondLayout.offsets[i] ||\n            first[i].size != second[i].size) {\n            diff = static_cast<long long>(i);\n            break;\n        }\n    }\n    if (diff == -1) {\n        if (first.size() != second.size()) {\n            diff = static_cast<long long>(shared);\n        } else if (firstLayout.size != secondLayout.size) {\n            diff = static_cast<long long>(shared);\n        }\n    }\n\n    std::cout << \"compatible: \" << (diff == -1 ? \"yes\" : \"no\") << '\\n';\n    std::cout << \"diff: \" << diff << '\\n';\n    return 0;\n}\n",
      "hint": "先把类型映射写成一张小表，再写一个 layoutOf 复用两次。数组字段的大小是元素大小乘 count，但对齐仍取元素对齐。比较时同时看偏移与字段大小，第一个不同即可判定不兼容；字段数不同就用较短的字段数作为差异下标。",
      "success": "你已经能用偏移与填充解释 ABI 兼容性。下一关把地址放进符号表：崩溃栈里的绝对地址如何还原成函数名。",
      "tests": [
        {
          "name": "基础布局",
          "stdin": "3\nint a 1\nchar b 1\ndouble c 1\n3\nint a 1\nchar b 1\ndouble c 1\n",
          "expected": "A: size=16 align=8 padding=3 offsets=a:0 b:4 c:8\nB: size=16 align=8 padding=3 offsets=a:0 b:4 c:8\ncompatible: yes\ndiff: -1\n"
        },
        {
          "name": "数组与尾部填充",
          "stdin": "3\nint v 3\nchar tag 1\ndouble d 1\n3\nint v 3\nchar tag 1\ndouble d 1\n",
          "expected": "A: size=24 align=8 padding=3 offsets=v:0 tag:12 d:16\nB: size=24 align=8 padding=3 offsets=v:0 tag:12 d:16\ncompatible: yes\ndiff: -1\n"
        },
        {
          "name": "空结构与单字段",
          "stdin": "0\n1\nlong value 1\n",
          "expected": "A: size=1 align=1 padding=0 offsets=\nB: size=8 align=8 padding=0 offsets=value:0\ncompatible: no\ndiff: 0\n"
        },
        {
          "name": "综合：字段顺序不同导致的差异",
          "stdin": "3\nint a 1\nchar b 1\ndouble c 1\n3\ndouble c 1\nint a 1\nchar b 1\n",
          "expected": "A: size=16 align=8 padding=3 offsets=a:0 b:4 c:8\nB: size=16 align=8 padding=3 offsets=c:0 a:8 b:12\ncompatible: no\ndiff: 0\n"
        },
        {
          "name": "综合：数组成员与对齐修正",
          "stdin": "4\nchar tag 1\nlong id 1\nint v 3\nchar flag 1\n4\nchar tag 1\nlong id 1\nint v 3\nshort flag 1\n",
          "expected": "A: size=32 align=8 padding=10 offsets=tag:0 id:8 v:16 flag:28\nB: size=32 align=8 padding=9 offsets=tag:0 id:8 v:16 flag:28\ncompatible: no\ndiff: 3\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "结构体 struct { char c; int i; } 在 4 字节 int、自然对齐下的大小是？",
        "options": [
          "5",
          "8",
          "12",
          "16"
        ],
        "answer": 1,
        "explanation": "char 占 0 号字节，int 需要 4 字节对齐，因此在偏移 4 处，占 4 到 7；总大小 8，结构体对齐为 4，恰好整除，尾部无额外填充。"
      },
      {
        "q": "关于填充字节，下面哪项说法正确？",
        "options": [
          "填充字节总是 0，可以安全比较",
          "填充字节内容未指定，不能参与逐字节比较或序列化",
          "填充字节一定会被编译器写入 0xCC",
          "填充只出现在结构体末尾"
        ],
        "answer": 1,
        "explanation": "标准不规定填充字节的值，它可能是栈上的残留。逐字节比较会得到随机结果，直接落盘还会泄露内存内容。内部填充与尾部填充都可能存在。"
      }
    ],
    "interview": [
      {
        "q": "两个模块用同一个头文件编译，运行时却读到错位的字段，可能是什么原因？",
        "a": "先查两边实际看到的头文件是否一致：版本、include 路径、条件编译宏都可能不同。再查编译选项，特别是打包属性、对齐设置、-m32/-m64 与 ABI 变体。接着用 sizeof 与 offsetof 的静态断言在两边各打一份布局，对比第一个不同的字段。最后确认是否有一方在头文件里加了虚函数或改变了继承结构。"
      },
      {
        "q": "设计跨进程共享内存的结构体时，你会做哪些约束？",
        "a": "只用定宽整数与显式填充字段，不用指针、虚函数和标准容器；把所有字段的偏移写成 static_assert；明确端序并在读写时转换；用版本号与大小字段支持演进；对对齐与缓存行做取舍时把填充显式写出来。共享内存的布局一旦发布就是协议，任何字段变化都需要新版本而不是原地修改。"
      }
    ]
  },
  {
    "id": "capstone-symbolizer",
    "trackId": "capstone",
    "module": "系统与边界挑战",
    "chapter": "K04 / 地址符号化",
    "title": "挑战：崩溃地址的符号化",
    "subtitle": "减去装载偏移、在符号区间里定位，再把偏移还原成函数名。",
    "difficulty": 3,
    "minutes": 26,
    "tags": [
      "symbolizer",
      "backtrace",
      "ASLR",
      "addr2line",
      "symbol"
    ],
    "objectives": [
      "用装载偏移把运行时地址换算成模块内相对地址",
      "分别处理有大小与零大小符号的区间规则",
      "对未知地址输出占位符并统计解析率"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "崩溃栈里打印的是运行时绝对地址，符号表里保存的是模块内相对地址，两者相差一个装载偏移 load bias。符号化的第一步永远是做减法：relative = runtime - bias。少了这一步，所有地址都会落到模块之外，工具只会回一个问号。"
      },
      {
        "type": "code",
        "title": "先减偏移，再查表",
        "code": "relative = runtime_address - load_bias;\nsymbol = last symbol with symbol.addr <= relative;\nif relative < symbol.addr + symbol.size:\n    return symbol.name + \"+0x\" + (relative - symbol.addr);\nreturn \"??\";"
      },
      {
        "type": "p",
        "text": "符号大小来自符号表的 st_size。有大小的符号严格按半开区间 [addr, addr + size) 命中；大小为 0 的符号没有长度信息，只能把区间延伸到下一个符号的起始地址。汇编函数、手写启动代码和部分链接脚本产物经常是零大小符号，符号化器必须支持这种退化。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "区间是半开的",
        "text": "符号区间不能写成 addr <= x <= addr + size。相邻两个符号共享一个边界时，闭区间会让同一个地址同时属于两个函数，结果取决于遍历顺序。统一使用 addr <= x < addr + size，边界自然归后一个符号。"
      },
      {
        "type": "p",
        "text": "地址落在符号之间的空洞时，不应该硬套最近的符号，除非产品明确要求 best-effort。空洞可能来自对齐填充、被裁剪的函数或热补丁。本课对空洞输出 ??，把「不知道」如实报告出来；错误地显示一个相邻函数名，比显示问号更容易误导排查。"
      },
      {
        "type": "p",
        "text": "ASLR 让每次运行的绝对地址都不同，但同一模块内的相对地址稳定。符号化必须在同一进程里读取 bias，或者从 /proc/pid/maps 解析模块基址；事后拿另一台机器的地址去符号化，几乎一定失败。"
      },
      {
        "type": "table",
        "headers": [
          "输入",
          "含义",
          "单位"
        ],
        "rows": [
          [
            "bias",
            "模块装载基址",
            "十六进制地址"
          ],
          [
            "addr",
            "符号在模块内的起始地址",
            "十六进制"
          ],
          [
            "size",
            "符号占用字节数，0 表示未知",
            "十进制"
          ],
          [
            "query",
            "崩溃栈里的绝对地址",
            "十六进制"
          ]
        ]
      },
      {
        "type": "code",
        "title": "二分找到候选符号",
        "code": "auto it = std::upper_bound(symbols.begin(), symbols.end(), relative,\n    [](std::uint64_t value, const Symbol& symbol) {\n        return value < symbol.addr;\n    });\nif (it == symbols.begin()) return unknown;\n--it;"
      },
      {
        "type": "p",
        "text": "符号表不保证有序，链接器输出、合并多个目标文件、手工拼接符号时都可能乱序。实现必须自己排序，并且给出确定的次序规则：地址相同再按名字排序。否则同一份输入在不同运行中可能得到不同函数名，日志无法复现。"
      },
      {
        "type": "p",
        "text": "内联、尾调用合并与相同代码折叠会让一个地址对应多个名字。符号化结果只是最接近的静态信息，不是精确的调用事实；要还原内联层次，需要 DWARF 调试信息与专门的栈展开库。把符号化定位成「缩小范围的线索」，而不是「唯一真相」。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "用 addr2line 交叉验证",
        "text": "addr2line -e binary -f -C 0x相对地址 可以同时给出函数名、文件与行号，-C 负责还原 C++ 名字。把自己的输出与它对照，能快速发现偏移算错、区间端点写错或符号表读取错位的问题。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么 release 包经常符号化失败"
      },
      {
        "type": "p",
        "text": "release 构建通常会 strip 掉 .symtab，只保留动态链接必需的 .dynsym。.dynsym 只包含导出符号，数量远少于完整符号表，很多内部函数根本不在里面。于是地址还能落在模块范围内，却找不到任何名字。解决办法不是关掉 strip，而是保留一份带完整符号的文件，用 build-id 与线上二进制精确匹配。"
      },
      {
        "type": "list",
        "items": [
          "符号文件与线上二进制必须来自同一次构建，build-id 是匹配依据",
          "保留 debug 信息可以进一步拿到文件、行号与内联栈",
          "发布流程要把符号文件归档，不能和二进制一起打进安装包"
        ]
      }
    ],
    "exercise": {
      "title": "把崩溃地址还原成符号",
      "brief": "读取装载偏移、符号表与查询地址，按半开区间规则输出每个地址对应的符号与偏移，并统计解析结果。",
      "requirements": [
        "第一行读取 bias 与符号数量，bias 为十六进制，数量为十进制",
        "随后每行读取 addr size name，addr 为十六进制，size 为十进制，name 不含空格",
        "读取查询数量，随后每行一个十六进制绝对地址",
        "地址先减去 bias 得到模块内相对地址，再在按 addr 升序排列的符号表中查找",
        "有大小符号使用 [addr, addr + size)，零大小符号延伸到下一个符号起始，最后一个零大小符号不设上界",
        "每行输出 0x地址 -> 名字+0x偏移 或 0x地址 -> ??，地址与偏移均为大写十六进制",
        "最后输出 resolved 与 unknown 计数"
      ],
      "starter": "#include <algorithm>\n#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Symbol {\n    std::uint64_t addr = 0;\n    std::uint64_t size = 0;\n    std::string name;\n};\n\n}  // namespace\n\nint main() {\n    std::string biasText;\n    int symbolCount = 0;\n    if (!(std::cin >> biasText >> symbolCount)) return 0;\n\n    std::vector<Symbol> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        Symbol symbol;\n        std::string addrText;\n        std::cin >> addrText >> symbol.size >> symbol.name;\n        symbol.addr = std::stoull(addrText, nullptr, 16);\n        symbols.push_back(symbol);\n    }\n\n    int queryCount = 0;\n    std::cin >> queryCount;\n    int unknown = 0;\n    for (int i = 0; i < queryCount; ++i) {\n        std::string queryText;\n        std::cin >> queryText;\n        // TODO: 排序符号、减去 bias、按区间规则解析\n        std::cout << queryText << \" -> ??\\n\";\n        ++unknown;\n    }\n\n    std::cout << \"resolved: 0\\n\";\n    std::cout << \"unknown: \" << unknown << \"\\n\";\n    return 0;\n}\n",
      "solution": "#include <algorithm>\n#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstd::uint64_t parseHex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nstruct Symbol {\n    std::uint64_t addr = 0;\n    std::uint64_t size = 0;\n    std::string name;\n};\n\n}  // namespace\n\nint main() {\n    std::string biasText;\n    int symbolCount = 0;\n    if (!(std::cin >> biasText >> symbolCount)) return 0;\n    const std::uint64_t bias = parseHex(biasText);\n\n    std::vector<Symbol> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        Symbol symbol;\n        std::string addrText;\n        std::cin >> addrText >> symbol.size >> symbol.name;\n        symbol.addr = parseHex(addrText);\n        symbols.push_back(symbol);\n    }\n\n    std::sort(symbols.begin(), symbols.end(), [](const Symbol& a, const Symbol& b) {\n        if (a.addr != b.addr) return a.addr < b.addr;\n        return a.name < b.name;\n    });\n\n    int queryCount = 0;\n    std::cin >> queryCount;\n\n    int resolved = 0;\n    int unknown = 0;\n    for (int i = 0; i < queryCount; ++i) {\n        std::string queryText;\n        std::cin >> queryText;\n        const std::uint64_t query = parseHex(queryText);\n\n        std::cout << \"0x\" << std::hex << std::uppercase << query << std::dec << \" -> \";\n\n        if (query < bias) {\n            std::cout << \"??\\n\";\n            ++unknown;\n            continue;\n        }\n\n        const std::uint64_t relative = query - bias;\n        const Symbol* hit = nullptr;\n        for (const Symbol& symbol : symbols) {\n            if (symbol.addr <= relative) hit = &symbol;\n        }\n\n        if (hit == nullptr) {\n            std::cout << \"??\\n\";\n            ++unknown;\n            continue;\n        }\n\n        std::uint64_t extent = 0;\n        if (hit->size > 0) {\n            extent = hit->addr + hit->size;\n        } else {\n            const Symbol* next = nullptr;\n            for (const Symbol& symbol : symbols) {\n                if (symbol.addr > hit->addr) {\n                    next = &symbol;\n                    break;\n                }\n            }\n            extent = next == nullptr ? UINT64_MAX : next->addr;\n        }\n\n        if (relative >= extent) {\n            std::cout << \"??\\n\";\n            ++unknown;\n            continue;\n        }\n\n        std::cout << hit->name << \"+0x\" << std::hex << std::uppercase << (relative - hit->addr)\n                  << std::dec << '\\n';\n        ++resolved;\n    }\n\n    std::cout << \"resolved: \" << resolved << '\\n';\n    std::cout << \"unknown: \" << unknown << '\\n';\n    return 0;\n}\n",
      "hint": "先把符号按 addr 升序、同地址按名字升序排序。每个查询先判断是否小于 bias，再减出相对地址；用 upper_bound 找到最后一个 addr 不大于它的符号。零大小符号的上界取下一个符号的起始，没有下一个就不设上界。",
      "success": "你已经把裸地址变成了可读的函数名。下一关面对成批的消毒器报告：先去重分级，再决定先修什么。",
      "tests": [
        {
          "name": "精确命中与段内偏移",
          "stdin": "0x0 2\n0x1000 16 main\n0x1040 8 helper\n3\n0x1000\n0x1004\n0x1044\n",
          "expected": "0x1000 -> main+0x0\n0x1004 -> main+0x4\n0x1044 -> helper+0x4\nresolved: 3\nunknown: 0\n"
        },
        {
          "name": "装载偏移非零",
          "stdin": "0x1000 3\n0x100 8 main\n0x200 0 helper\n0x280 4 done\n3\n0x1100\n0x1205\n0x1300\n",
          "expected": "0x1100 -> main+0x0\n0x1205 -> helper+0x5\n0x1300 -> ??\nresolved: 2\nunknown: 1\n"
        },
        {
          "name": "未知地址",
          "stdin": "0x400000 1\n0x2000 4 only\n2\n0x401000\n0x403000\n",
          "expected": "0x401000 -> ??\n0x403000 -> ??\nresolved: 0\nunknown: 2\n"
        },
        {
          "name": "综合：乱序符号表与零长度符号",
          "stdin": "0x0 4\n0x120 8 third\n0x100 0 first\n0x110 0 second\n0x140 4 last\n4\n0x100\n0x108\n0x118\n0x13F\n",
          "expected": "0x100 -> first+0x0\n0x108 -> first+0x8\n0x118 -> second+0x8\n0x13F -> ??\nresolved: 3\nunknown: 1\n"
        },
        {
          "name": "综合：末尾符号与边界查询",
          "stdin": "0x800000 3\n0x10 4 alpha\n0x20 0 beta\n0x40 0 omega\n4\n0x800010\n0x80002F\n0x800040\n0x800100\n",
          "expected": "0x800010 -> alpha+0x0\n0x80002F -> beta+0xF\n0x800040 -> omega+0x0\n0x800100 -> omega+0xC0\nresolved: 4\nunknown: 0\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "运行时地址为 0x7f0130，模块装载偏移为 0x7f0000，符号表里 main 位于 0x100 且大小为 0x40，符号化结果是？",
        "options": [
          "main+0x30",
          "main+0x130",
          "??",
          "main+0x40"
        ],
        "answer": 0,
        "explanation": "相对地址是 0x7f0130 - 0x7f0000 = 0x130，落在 main 的半开区间 [0x100, 0x140) 内，偏移为 0x130 - 0x100 = 0x30。若忘记减 bias 就会得到错误的 main+0x130。"
      },
      {
        "q": "零大小符号的区间应当如何界定？",
        "options": [
          "只命中起始地址一个点",
          "延伸到下一个符号的起始地址，最后一个不设上界",
          "直接视为未知符号",
          "按页大小向上取整"
        ],
        "answer": 1,
        "explanation": "st_size 为 0 表示没有长度信息，而不是长度为零。工程上把区间延伸到下一个符号起始，可让汇编函数与启动代码至少获得 best-effort 的名字。"
      }
    ],
    "interview": [
      {
        "q": "符号化工具把崩溃地址显示成问号，你会怎么定位是哪一环出了问题？",
        "a": "先确认地址是否属于该模块：用 /proc/pid/maps 或崩溃日志里的模块列表核对区间。再确认 bias 是否取对，尤其是动态库被多次加载或地址被重定位的情况。接着检查符号文件是否与二进制同源，可用 build-id 比对。最后看符号表是否被 strip、查询地址是否落在符号空洞里。逐层排除，通常能在一两轮内定位。"
      },
      {
        "q": "为什么符号化结果只能当作线索，而不能当作精确调用栈？",
        "a": "内联会把多个函数合并进同一段代码，尾调用会复用栈帧，相同代码折叠会让不同函数共享地址。符号表只记录地址与名字的映射，不记录这些优化。要还原真实调用层次，需要 DWARF 的 inline 信息与可靠的栈展开，而优化后的栈本身就可能不完整。"
      }
    ]
  },
  {
    "id": "capstone-sanitizer-report",
    "trackId": "capstone",
    "module": "系统与边界挑战",
    "chapter": "K05 / 消毒器报告聚合",
    "title": "挑战：消毒器报告的聚合与分级",
    "subtitle": "把成百上千条 ASan 与 UBSan 记录去重、分级、排序，先修最值得修的那一类。",
    "difficulty": 3,
    "minutes": 24,
    "tags": [
      "ASan",
      "UBSan",
      "dedup",
      "report",
      "severity"
    ],
    "objectives": [
      "以错误类型与函数为键聚合重复报告并保留首次位置",
      "按错误类别划分风险级别并计算整体风险",
      "用多关键字排序输出稳定、可复现的修复优先级"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "消毒器一行报告一条记录，字段通常包括错误类型、访问类型、函数名与源码位置。一次测试跑下来，同一处越界可能刷出几百条，裸日志几乎不可读。工程化的第一步不是逐条看，而是聚合：把同一类问题压成一条，带上出现次数与首次位置。"
      },
      {
        "type": "code",
        "title": "一条报告的最小字段",
        "code": "heap-buffer-overflow load a.cpp:12\nuse-after-free free a.cpp:30\nsigned-integer-overflow add b.cpp:40\nmisaligned-access read a.cpp:5"
      },
      {
        "type": "p",
        "text": "去重键选错误类型加函数名，而不是整行。同一函数里同一类错误的不同行号，往往来自同一个根因，比如一次越界写破坏了相邻字段；按整行去重会把这些记录拆散，反而看不出规模。位置保留首次出现，方便回查源码；次数则用来判断影响面。"
      },
      {
        "type": "table",
        "headers": [
          "错误类型",
          "风险级别",
          "理由"
        ],
        "rows": [
          [
            "heap-buffer-overflow",
            "high",
            "越界写可直接破坏堆元数据"
          ],
          [
            "stack-buffer-overflow",
            "high",
            "可覆盖返回地址与局部变量"
          ],
          [
            "use-after-free",
            "high",
            "对象已释放，行为不可预测"
          ],
          [
            "null-dereference",
            "high",
            "通常直接崩溃，也可能被攻击者利用"
          ],
          [
            "signed-integer-overflow",
            "medium",
            "未定义行为，优化后结果可能突变"
          ],
          [
            "misaligned-access",
            "low",
            "多数平台能跑，但性能与可移植性受损"
          ],
          [
            "未知类型",
            "low",
            "保留原始名字，等待人工确认"
          ]
        ]
      },
      {
        "type": "p",
        "text": "排序必须是全序：次数降序、类型升序、函数名升序。只按次数排序时，相同计数的条目顺序取决于哈希表遍历，今天和明天的报告顺序不同，CI 对比就会产生虚假差异。把次级关键字写死，输出才可复现，也才能做基线比较。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "未知类型不能当高危，也不能当没有",
        "text": "新版本消毒器可能引入新的错误类别。把它归为 high 会让整批报告立刻失败，归为 none 又会悄悄漏掉。合理做法是单独归为 low 并保留原始类型名，让统计里看得见它，同时不阻塞既有基线。"
      },
      {
        "type": "p",
        "text": "整体风险取最高级别，而不是平均值。一个 use-after-free 足以让整批报告不能放行，即使另外九十条都是低危。风险是布尔门禁式的判断，不是可以互相抵消的分数。"
      },
      {
        "type": "p",
        "text": "真实 ASan 报告还包含 shadow 字节、分配栈与释放栈。聚合时最有价值的往往不是出错位置，而是分配点与释放点，因为修复通常发生在所有权转移的地方。只保留报错行，会把「谁该负责释放」这个关键信息丢掉。"
      },
      {
        "type": "code",
        "title": "聚合与排序",
        "code": "std::map<std::string, Issue> issues;\nstd::string key = kind + '\\x1f' + function;\nissues[key].count += 1;\n\nstd::sort(items.begin(), items.end(), [](const Issue& a, const Issue& b) {\n    if (a.count != b.count) return a.count > b.count;\n    if (a.kind != b.kind) return a.kind < b.kind;\n    return a.function < b.function;\n});"
      },
      {
        "type": "p",
        "text": "报告里的函数名可能被内联掉，也可能因为符号化失败退化成地址。聚合键要允许这种形态，不能假设它一定是可读标识符。用地址做键同样有效，只是人读起来费劲；关键是不要因为格式不理想就丢弃记录。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "CI 门禁按新增高危判断",
        "text": "设置「本次新增 high 级别即失败」比设置总告警数阈值稳定得多。总阈值会被历史债务占满，新问题反而挤不进去；按新增高危判断，既尊重存量，又能阻止新的严重缺陷进入主干。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么同一处 bug 会刷出很多条报告"
      },
      {
        "type": "p",
        "text": "三个原因叠加：循环里每次迭代都触发一次越界，消毒器默认继续执行而不是首次即停，同一根因又可能在不同调用栈上出现。于是日志被同一类记录淹没。聚合解决可读性，限流解决性能，按根因归组才解决修复顺序。三者缺一不可。"
      },
      {
        "type": "list",
        "items": [
          "halt_on_error 适合定位首个问题，继续执行适合统计整体影响面",
          "按（类型，函数）聚合能把同一根因的记录压到一起",
          "保留分配栈与释放栈，才能判断是越界写还是生命周期错误"
        ]
      }
    ],
    "exercise": {
      "title": "消毒器报告聚合器",
      "brief": "读取若干条消毒器记录，按错误类型与函数聚合，计算风险级别并按次数、类型、函数稳定排序。",
      "requirements": [
        "第一行读取记录数 n，随后 n 行读取 kind function location",
        "以 kind 与 function 为键聚合，count 累加，location 保留首次出现",
        "风险分级：heap-buffer-overflow、stack-buffer-overflow、use-after-free、null-dereference 为 high",
        "signed-integer-overflow 与 unsigned-integer-overflow 为 medium，其余类型为 low",
        "按 count 降序、kind 升序、function 升序排序，每条输出 kind function location count=N risk=级别",
        "最后输出整体 risk（取最高级别，无记录时为 none）与 reports 总数"
      ],
      "starter": "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Report {\n    std::string kind;\n    std::string function;\n    std::string location;\n};\n\nint main() {\n    int reportCount = 0;\n    if (!(std::cin >> reportCount)) return 0;\n\n    std::vector<Report> reports;\n    for (int i = 0; i < reportCount; ++i) {\n        Report report;\n        std::cin >> report.kind >> report.function >> report.location;\n        reports.push_back(report);\n    }\n\n    // TODO: 聚合、分级、排序\n    std::cout << \"unique: 0\\n\";\n    std::cout << \"risk: none\\n\";\n    std::cout << \"reports: \" << reportCount << \"\\n\";\n    return 0;\n}\n",
      "solution": "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Issue {\n    std::string kind;\n    std::string function;\n    std::string location;\n    int count = 0;\n};\n\nint riskRank(const std::string& kind) {\n    if (kind == \"heap-buffer-overflow\" || kind == \"stack-buffer-overflow\" ||\n        kind == \"use-after-free\" || kind == \"null-dereference\") {\n        return 2;\n    }\n    if (kind == \"signed-integer-overflow\" || kind == \"unsigned-integer-overflow\") {\n        return 1;\n    }\n    return 0;\n}\n\nstd::string riskName(int rank) {\n    if (rank >= 2) return \"high\";\n    if (rank == 1) return \"medium\";\n    return \"low\";\n}\n\n}  // namespace\n\nint main() {\n    int reportCount = 0;\n    if (!(std::cin >> reportCount)) return 0;\n\n    std::map<std::string, Issue> issues;\n    for (int i = 0; i < reportCount; ++i) {\n        std::string kind;\n        std::string function;\n        std::string location;\n        std::cin >> kind >> function >> location;\n        const std::string key = kind + '\\x1f' + function;\n        auto it = issues.find(key);\n        if (it == issues.end()) {\n            Issue issue;\n            issue.kind = kind;\n            issue.function = function;\n            issue.location = location;\n            issue.count = 1;\n            issues.emplace(key, issue);\n        } else {\n            ++it->second.count;\n        }\n    }\n\n    std::vector<Issue> ordered;\n    ordered.reserve(issues.size());\n    for (const auto& entry : issues) ordered.push_back(entry.second);\n\n    std::sort(ordered.begin(), ordered.end(), [](const Issue& a, const Issue& b) {\n        if (a.count != b.count) return a.count > b.count;\n        if (a.kind != b.kind) return a.kind < b.kind;\n        return a.function < b.function;\n    });\n\n    int overall = -1;\n    for (const Issue& issue : ordered) {\n        overall = std::max(overall, riskRank(issue.kind));\n    }\n\n    std::cout << \"unique: \" << ordered.size() << '\\n';\n    for (const Issue& issue : ordered) {\n        std::cout << issue.kind << ' ' << issue.function << ' ' << issue.location\n                  << \" count=\" << issue.count << \" risk=\" << riskName(riskRank(issue.kind))\n                  << '\\n';\n    }\n    std::cout << \"risk: \" << (overall < 0 ? \"none\" : riskName(overall)) << '\\n';\n    std::cout << \"reports: \" << reportCount << '\\n';\n    return 0;\n}\n",
      "hint": "用 map 以 kind + 分隔符 + function 为键聚合，保留首次 location。排序时先比 count，再比 kind，最后比 function。整体风险取所有条目里的最高级别，不要做平均；没有条目时输出 none。",
      "success": "你已经能把噪声变成优先级。最后一关回到跨语言边界：JNI 签名怎么解析，参数桥又怎么对齐。",
      "tests": [
        {
          "name": "重复报告聚合",
          "stdin": "4\nheap-buffer-overflow load a.cpp:12\nheap-buffer-overflow load a.cpp:12\nuse-after-free free a.cpp:30\nuse-after-free free a.cpp:30\n",
          "expected": "unique: 2\nheap-buffer-overflow load a.cpp:12 count=2 risk=high\nuse-after-free free a.cpp:30 count=2 risk=high\nrisk: high\nreports: 4\n"
        },
        {
          "name": "按次数与名字排序",
          "stdin": "5\nmisaligned-access read a.cpp:5\nsigned-integer-overflow add b.cpp:9\nmisaligned-access read a.cpp:5\nsigned-integer-overflow add b.cpp:9\nmisaligned-access read a.cpp:5\n",
          "expected": "unique: 2\nmisaligned-access read a.cpp:5 count=3 risk=low\nsigned-integer-overflow add b.cpp:9 count=2 risk=medium\nrisk: medium\nreports: 5\n"
        },
        {
          "name": "混合严重级别",
          "stdin": "3\nmisaligned-access read a.cpp:5\nsigned-integer-overflow add b.cpp:9\nnull-dereference deref c.cpp:1\n",
          "expected": "unique: 3\nmisaligned-access read a.cpp:5 count=1 risk=low\nnull-dereference deref c.cpp:1 count=1 risk=high\nsigned-integer-overflow add b.cpp:9 count=1 risk=medium\nrisk: high\nreports: 3\n"
        },
        {
          "name": "综合：并列计数与多函数",
          "stdin": "8\nheap-buffer-overflow load a.cpp:12\nuse-after-free load a.cpp:12\nheap-buffer-overflow store c.cpp:7\nuse-after-free load a.cpp:12\nheap-buffer-overflow load a.cpp:12\nsigned-integer-overflow add b.cpp:40\nsigned-integer-overflow sub b.cpp:44\ntrailing-space read d.cpp:2\n",
          "expected": "unique: 6\nheap-buffer-overflow load a.cpp:12 count=2 risk=high\nuse-after-free load a.cpp:12 count=2 risk=high\nheap-buffer-overflow store c.cpp:7 count=1 risk=high\nsigned-integer-overflow add b.cpp:40 count=1 risk=medium\nsigned-integer-overflow sub b.cpp:44 count=1 risk=medium\ntrailing-space read d.cpp:2 count=1 risk=low\nrisk: high\nreports: 8\n"
        },
        {
          "name": "综合：未知类型与风险汇总",
          "stdin": "7\ncustom-violation alpha z.cpp:1\nsigned-integer-overflow beta z.cpp:2\ncustom-violation alpha z.cpp:1\nmisaligned-access gamma z.cpp:3\nmisaligned-access gamma z.cpp:3\nnull-dereference delta z.cpp:4\ncustom-violation alpha z.cpp:1\n",
          "expected": "unique: 4\ncustom-violation alpha z.cpp:1 count=3 risk=low\nmisaligned-access gamma z.cpp:3 count=2 risk=low\nnull-dereference delta z.cpp:4 count=1 risk=high\nsigned-integer-overflow beta z.cpp:2 count=1 risk=medium\nrisk: high\nreports: 7\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "同一函数里同一类错误出现在三个不同行号，聚合时应当？",
        "options": [
          "按整行去重，算三条独立问题",
          "按类型与函数聚合，count 为三，保留首次位置",
          "只保留最后一条",
          "把行号拼进函数名后再去重"
        ],
        "answer": 1,
        "explanation": "同一函数同一类错误通常共享根因，按类型与函数聚合才能反映影响面；位置保留首次出现便于回查，同时用 count 记录规模。"
      },
      {
        "q": "整体风险级别应该如何计算？",
        "options": [
          "所有条目风险的平均值",
          "出现次数最多的级别",
          "所有条目中的最高级别",
          "只要没有 high 就是 low"
        ],
        "answer": 2,
        "explanation": "风险是门禁式判断，一条 use-after-free 就足以阻塞发布，不能被大量低危条目稀释。因此取最高级别，而不是平均或众数。"
      }
    ],
    "interview": [
      {
        "q": "CI 里消毒器报告太多，团队开始忽略它，你会怎么改？",
        "a": "先把历史报告做成基线，只对新增条目失败，避免一上来就要求清零。再按类型与函数聚合，把高频低危与低频高危分开呈现，让修复顺序可见。对确认无害的类别做显式白名单并写明理由，而不是整体静音。最后给每条门禁配一个负责人和期限，否则基线会重新腐烂。"
      },
      {
        "q": "ASan 报 use-after-free，但崩溃点离真正的 bug 很远，你怎么找根因？",
        "a": "看报告里的分配栈与释放栈，先确定对象的生命周期归属：谁分配、谁释放、谁还持有指针。再检查是否存在跨线程共享、回调未注销、容器扩容导致迭代器失效等常见模式。用最小复现配合 halt_on_error 定位首次非法访问，必要时引入引用计数或所有权明确的智能指针来消除悬垂。"
      }
    ]
  },
  {
    "id": "capstone-jni-bridge",
    "trackId": "capstone",
    "module": "系统与边界挑战",
    "chapter": "K06 / JNI 签名与参数桥",
    "title": "挑战：JNI 签名解析与参数桥布局",
    "subtitle": "把 (ILjava/lang/String;[J)J 拆成类型、偏移与引用计数，跨语言边界先对齐再调用。",
    "difficulty": 3,
    "minutes": 30,
    "tags": [
      "JNI",
      "signature",
      "marshalling",
      "alignment",
      "descriptor"
    ],
    "objectives": [
      "解析 JNI 描述符中的基本类型、对象、数组与返回类型",
      "按自然对齐为参数分配偏移，统计对象引用与基本类型数量",
      "识别缺失括号、空类名、非法类型与数组缺少元素类型等错误"
    ],
    "concepts": [
      {
        "type": "p",
        "text": "JNI 用描述符而不是源码里的类型名来表示签名。基本类型各有单字母：Z 是 boolean、B 是 byte、C 是 char、S 是 short、I 是 int、J 是 long、F 是 float、D 是 double。对象写成 L 加全限定类名加分号，数组在元素类型前加左方括号，void 只在返回位置出现。"
      },
      {
        "type": "table",
        "headers": [
          "描述符",
          "Java 类型",
          "宽度"
        ],
        "rows": [
          [
            "Z",
            "boolean",
            "1"
          ],
          [
            "B",
            "byte",
            "1"
          ],
          [
            "C",
            "char",
            "2"
          ],
          [
            "S",
            "short",
            "2"
          ],
          [
            "I",
            "int",
            "4"
          ],
          [
            "J",
            "long",
            "8"
          ],
          [
            "F",
            "float",
            "4"
          ],
          [
            "D",
            "double",
            "8"
          ],
          [
            "L...;",
            "对象引用",
            "8"
          ],
          [
            "[X",
            "数组引用",
            "8"
          ],
          [
            "V",
            "void",
            "仅返回位置"
          ]
        ]
      },
      {
        "type": "p",
        "text": "签名语法是左括号、参数描述符序列、右括号、返回描述符。对象以 L 开头，必须找到分号才能结束；数组以左方括号开头，可以连续多个维度，最后必须跟一个基本类型或对象类型。解析器要按字符推进，不能按空格切分，因为描述符本身不允许空格。"
      },
      {
        "type": "code",
        "title": "解析状态机的骨架",
        "code": "if (signature[0] != '(') return missing_open;\n++index;\nwhile (signature[index] != ')') {\n    parse_type(signature, index, allow_void = false);\n}\n++index;  // 跳过右括号\nparse_type(signature, index, allow_void = true);\nif (index != signature.size()) return trailing;"
      },
      {
        "type": "p",
        "text": "参数桥的布局按自然对齐：每个参数先把自己的偏移向上取整到对齐，再占用对应宽度；对象与数组在 64 位进程里一律 8 字节；整个参数块最后按 8 字节收尾。这样每个字段都能被直接加载，不需要非对齐访问，也便于与汇编的调用约定对接。"
      },
      {
        "type": "callout",
        "tone": "warn",
        "title": "boolean 的宽度有两种约定",
        "text": "jboolean 在内存里是 1 字节，但可变参数调用会把它提升为 int。自己设计参数桥时必须明确采用哪一种：按紧凑布局就是 1 字节，按调用约定就是 4 字节。混用会让后续所有参数错位，而且编译器不会报错。"
      },
      {
        "type": "p",
        "text": "对象参数传的是引用句柄，不是对象内容。每次 JNI 调用返回的对象都会在本地引用表里占一个槽位，表容量有限；循环里创建引用而不调用 DeleteLocalRef，很快就会撞上 local reference table overflow。桥接代码要在每次迭代结束前释放，或改用 PushLocalFrame 成批管理。"
      },
      {
        "type": "p",
        "text": "签名错误要尽早拒绝。缺少右括号会让解析器越界，L 后面没有分号会吞掉后面的参数，L; 空类名会产生一个无法解析的引用，数组后面没有元素类型则连宽度都无法确定。把这些情况映射成稳定的错误码，比抛异常更适合跨语言边界。"
      },
      {
        "type": "code",
        "title": "错误码比异常更适合边界",
        "code": "enum class SignatureError {\n    None,\n    MissingOpen,\n    MissingClose,\n    MissingReturn,\n    BadType,\n    EmptyClass,\n    BadArray,\n    Trailing,\n};"
      },
      {
        "type": "p",
        "text": "重载方法由名字与签名共同确定。RegisterNatives 时只按名字注册，后一个会覆盖前一个，运行期调用另一个重载就找不到实现。注册表的键必须是 name 加 signature，或者用一张二级表按签名索引。"
      },
      {
        "type": "callout",
        "tone": "tip",
        "title": "用 javap -s 拿到权威签名",
        "text": "javap -s 会打印 class 文件里真实的描述符，和运行时 JNI 查找用的字符串完全一致。手写签名容易把 Ljava/lang/String; 写成 Ljava.lang.String;，一个字符的差异就会让注册失败，而错误信息通常只告诉你方法没找到。"
      }
    ],
    "deepDive": [
      {
        "type": "h",
        "text": "追问：为什么 JNI 注册要按签名而不是只按名字"
      },
      {
        "type": "p",
        "text": "Java 支持重载，同一个类里可以有两个同名但参数不同的 native 方法。JVM 查找 native 实现时用的是名字加描述符，注册时若只给名字，JVM 无法区分两个重载，只能后者覆盖前者。按签名注册等于把完整的类型信息带过边界，也让 native 侧能在注册阶段就发现参数布局不匹配。"
      },
      {
        "type": "list",
        "items": [
          "注册键使用 name 与 signature 的组合，缺一不可",
          "签名必须与 class 文件里的描述符逐字符一致",
          "初始化阶段集中注册并检查返回值，比首次调用时才发现失败更可控"
        ]
      }
    ],
    "exercise": {
      "title": "JNI 签名解析与参数桥",
      "brief": "解析一个 JNI 方法签名，按自然对齐计算参数偏移与总大小，统计对象与基本类型数量，并诊断非法签名。",
      "requirements": [
        "第一行读取方法名，第二行读取签名，签名中不含空格",
        "支持 Z、B、C、S、I、J、F、D 八种基本类型，L...; 对象，[X 数组，以及返回位置的 V",
        "参数按自身对齐向上取整分配偏移，引用类型宽度与对齐均为 8，整个参数块按 8 字节收尾",
        "合法签名依次输出 method、sig、params、ret、size、objects、primitives、valid: yes",
        "params 行中每个参数写成 描述符@偏移，参数之间用空格分隔",
        "非法签名输出 method、sig、valid: no 与 reason，错误包括 missing_open、missing_close、missing_return、bad_type、missing_semicolon、empty_class、bad_array、trailing",
        "objects 统计 L 与 [ 开头的参数数量，primitives 为其余参数数量"
      ],
      "starter": "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Param {\n    std::string desc;\n    std::uint64_t offset = 0;\n};\n\nint main() {\n    std::string method;\n    std::string signature;\n    if (!(std::cin >> method >> signature)) return 0;\n\n    std::vector<Param> params;\n\n    // TODO: 解析参数描述符、按自然对齐计算偏移与总大小、校验返回类型\n    std::cout << \"method: \" << method << '\\n';\n    std::cout << \"sig: \" << signature << '\\n';\n    std::cout << \"params:\";\n    for (const Param& param : params) std::cout << ' ' << param.desc << '@' << param.offset;\n    std::cout << '\\n';\n    return 0;\n}\n",
      "solution": "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Param {\n    std::string desc;\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n    std::uint64_t offset = 0;\n};\n\nstd::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {\n    if (alignment <= 1) return value;\n    return (value + alignment - 1) / alignment * alignment;\n}\n\nbool primitiveInfo(char type, std::uint64_t& size, std::uint64_t& align) {\n    switch (type) {\n        case 'Z':\n        case 'B':\n            size = align = 1;\n            return true;\n        case 'C':\n        case 'S':\n            size = align = 2;\n            return true;\n        case 'I':\n        case 'F':\n            size = align = 4;\n            return true;\n        case 'J':\n        case 'D':\n            size = align = 8;\n            return true;\n        default:\n            return false;\n    }\n}\n\nbool parseType(const std::string& signature, std::size_t& index, bool allowVoid, Param& param,\n               std::string& reason) {\n    if (index >= signature.size()) {\n        reason = \"bad_type\";\n        return false;\n    }\n\n    const char type = signature[index];\n    if (type == 'V') {\n        if (!allowVoid) {\n            reason = \"bad_type\";\n            return false;\n        }\n        param.desc = \"V\";\n        param.size = 0;\n        param.align = 1;\n        ++index;\n        return true;\n    }\n\n    if (type == 'L') {\n        const std::size_t semicolon = signature.find(';', index);\n        if (semicolon == std::string::npos) {\n            reason = \"missing_semicolon\";\n            return false;\n        }\n        if (semicolon == index + 1) {\n            reason = \"empty_class\";\n            return false;\n        }\n        param.desc = signature.substr(index, semicolon - index + 1);\n        param.size = 8;\n        param.align = 8;\n        index = semicolon + 1;\n        return true;\n    }\n\n    if (type == '[') {\n        std::size_t cursor = index;\n        while (cursor < signature.size() && signature[cursor] == '[') ++cursor;\n        if (cursor >= signature.size()) {\n            reason = \"bad_array\";\n            return false;\n        }\n        if (signature[cursor] == 'L') {\n            const std::size_t semicolon = signature.find(';', cursor);\n            if (semicolon == std::string::npos) {\n                reason = \"missing_semicolon\";\n                return false;\n            }\n            if (semicolon == cursor + 1) {\n                reason = \"empty_class\";\n                return false;\n            }\n            param.desc = signature.substr(index, semicolon - index + 1);\n            index = semicolon + 1;\n        } else {\n            std::uint64_t elementSize = 0;\n            std::uint64_t elementAlign = 1;\n            if (!primitiveInfo(signature[cursor], elementSize, elementAlign)) {\n                reason = \"bad_array\";\n                return false;\n            }\n            param.desc = signature.substr(index, cursor - index + 1);\n            index = cursor + 1;\n        }\n        param.size = 8;\n        param.align = 8;\n        return true;\n    }\n\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n    if (!primitiveInfo(type, size, align)) {\n        reason = \"bad_type\";\n        return false;\n    }\n    param.desc = std::string(1, type);\n    param.size = size;\n    param.align = align;\n    ++index;\n    return true;\n}\n\nvoid printInvalid(const std::string& method, const std::string& signature,\n                  const std::string& reason) {\n    std::cout << \"method: \" << method << '\\n';\n    std::cout << \"sig: \" << signature << '\\n';\n    std::cout << \"valid: no\\n\";\n    std::cout << \"reason: \" << reason << '\\n';\n}\n\n}  // namespace\n\nint main() {\n    std::string method;\n    std::string signature;\n    if (!(std::cin >> method >> signature)) return 0;\n\n    if (signature.empty() || signature[0] != '(') {\n        printInvalid(method, signature, \"missing_open\");\n        return 0;\n    }\n\n    std::vector<Param> params;\n    std::uint64_t cursor = 0;\n    std::size_t index = 1;\n    std::string reason;\n\n    while (index < signature.size() && signature[index] != ')') {\n        Param param;\n        if (!parseType(signature, index, false, param, reason)) {\n            printInvalid(method, signature, reason);\n            return 0;\n        }\n        param.offset = alignUp(cursor, param.align);\n        cursor = param.offset + param.size;\n        params.push_back(param);\n    }\n\n    if (index >= signature.size()) {\n        printInvalid(method, signature, \"missing_close\");\n        return 0;\n    }\n    ++index;\n\n    if (index >= signature.size()) {\n        printInvalid(method, signature, \"missing_return\");\n        return 0;\n    }\n\n    Param returned;\n    if (!parseType(signature, index, true, returned, reason)) {\n        printInvalid(method, signature, reason);\n        return 0;\n    }\n    if (index != signature.size()) {\n        printInvalid(method, signature, \"trailing\");\n        return 0;\n    }\n\n    int objects = 0;\n    for (const Param& param : params) {\n        if (param.desc.front() == 'L' || param.desc.front() == '[') ++objects;\n    }\n    const int primitives = static_cast<int>(params.size()) - objects;\n\n    std::cout << \"method: \" << method << '\\n';\n    std::cout << \"sig: \" << signature << '\\n';\n    std::cout << \"params:\";\n    for (const Param& param : params) {\n        std::cout << ' ' << param.desc << '@' << param.offset;\n    }\n    std::cout << '\\n';\n    std::cout << \"ret: \" << returned.desc << '\\n';\n    std::cout << \"size: \" << alignUp(cursor, 8) << '\\n';\n    std::cout << \"objects: \" << objects << '\\n';\n    std::cout << \"primitives: \" << primitives << '\\n';\n    std::cout << \"valid: yes\\n\";\n    return 0;\n}\n",
      "hint": "用一个 index 沿签名推进，解析参数时不允许 V，解析返回值时允许 V。对象类型要找到分号，L; 视为空类名，数组要确认后面还有元素类型。偏移用 align_up(cursor, align) 计算，最后总大小再对 8 取整；非法签名直接按原因提前返回。",
      "success": "你走完了从装载、链接、ABI、符号化、消毒器到跨语言桥的整条系统链路。回到任意一关，都能用输出反推实现是否真的符合契约。",
      "tests": [
        {
          "name": "基本签名解析",
          "stdin": "sum\n(II)I\n",
          "expected": "method: sum\nsig: (II)I\nparams: I@0 I@4\nret: I\nsize: 8\nobjects: 0\nprimitives: 2\nvalid: yes\n"
        },
        {
          "name": "空参数与 void 返回",
          "stdin": "ping\n()V\n",
          "expected": "method: ping\nsig: ()V\nparams:\nret: V\nsize: 0\nobjects: 0\nprimitives: 0\nvalid: yes\n"
        },
        {
          "name": "对象与数组引用",
          "stdin": "convert\n(ILjava/lang/String;[J)J\n",
          "expected": "method: convert\nsig: (ILjava/lang/String;[J)J\nparams: I@0 Ljava/lang/String;@8 [J@16\nret: J\nsize: 24\nobjects: 2\nprimitives: 1\nvalid: yes\n"
        },
        {
          "name": "综合：混合类型与对齐",
          "stdin": "dispatch\n([JLjava/lang/String;D)Ljava/lang/Object;\n",
          "expected": "method: dispatch\nsig: ([JLjava/lang/String;D)Ljava/lang/Object;\nparams: [J@0 Ljava/lang/String;@8 D@16\nret: Ljava/lang/Object;\nsize: 24\nobjects: 2\nprimitives: 1\nvalid: yes\n"
        },
        {
          "name": "综合：非法签名诊断",
          "stdin": "broken\n(IL;)V\n",
          "expected": "method: broken\nsig: (IL;)V\nvalid: no\nreason: empty_class\n"
        }
      ]
    },
    "quiz": [
      {
        "q": "JNI 描述符 ([JLjava/lang/String;D)Ljava/lang/Object; 中有几个引用类型参数？",
        "options": [
          "1",
          "2",
          "3",
          "4"
        ],
        "answer": 1,
        "explanation": "[J 是 long 数组引用，Ljava/lang/String; 是对象引用，两者都算引用类型；D 是 double，属于基本类型。因此引用类型参数是 2 个。"
      },
      {
        "q": "关于 JNI 本地引用，下面哪项说法正确？",
        "options": [
          "本地引用会在函数返回后自动全部释放，循环里不需要处理",
          "本地引用表容量有限，循环里创建引用需要及时 DeleteLocalRef",
          "本地引用就是全局引用，必须手动释放",
          "每次 JNI 调用最多只能创建一个本地引用"
        ],
        "answer": 1,
        "explanation": "本地引用在 native 方法返回时随栈帧释放，但方法执行期间表容量有限。循环里持续创建而不释放会触发 local reference table overflow，应在每次迭代结束前删除或使用 PushLocalFrame。"
      }
    ],
    "interview": [
      {
        "q": "RegisterNatives 返回失败，你会怎么排查？",
        "a": "先确认类名与类加载器一致，同一个类被两个加载器加载时会得到不同的 jclass。再逐字符核对方法名与签名，用 javap -s 的输出做基准，重点检查对象描述符里的斜杠与分号。然后确认注册的方法在 Java 侧确实是 native 且非 static 的绑定方式正确。最后看返回值与 JNI 异常，ExceptionCheck 往往能给出更具体的原因。"
      },
      {
        "q": "设计 native 与 Java 之间的参数桥时，为什么要显式规定对齐而不是直接按字节紧排？",
        "a": "按字节紧排会让 8 字节的 long 或 double 落在任意偏移，某些架构上产生非对齐访问，性能下降甚至触发异常。自然对齐保证每个字段都能用一条普通加载指令读取，也便于与汇编调用约定对接。代价是填充字节，但这些字节本来就不会被传输，真正的成本只是地址计算。"
      }
    ]
  }
];
