// Native Lab · 系统篇扩容 F 组：ABI、安全与工具
// 六个课时覆盖交叉编译与 QEMU、控制流完整性、地址随机化、RELRO、
// DWARF 展开与 Itanium 符号还原，全部是纯 C++20、确定性 stdin/stdout，
// 不依赖真实目标机、动态链接器或外部工具。
// 与 systems.js 共用同一套 lesson schema；字符串使用普通双引号，避免模板字面量。

export const SYSTEMS_LAB_PLUS2_F_LESSONS = [
  {
    id: "cross-qemu",
    trackId: "systems",
    module: "ABI、安全与工具",
    chapter: "43 / 交叉编译与模拟",
    title: "交叉编译与 QEMU：在 x86 主机上跑 ARM 二进制",
    subtitle: "三元组决定工具链，sysroot 决定运行库，QEMU 用户态补上指令集。",
    difficulty: 3,
    minutes: 36,
    tags: ["cross-compile", "triple", "sysroot", "qemu", "loader"],
    objectives: [
      "拆解 target triple 的四个字段，说清每一段影响工具链的哪个部分",
      "解释 sysroot 与动态加载器路径为什么必须和目标根文件系统一致",
      "用 QEMU 用户态模式验证交叉产物，并从 ELF 头判断兼容性"
    ],
    concepts: [
      {
        type: "p",
        text: "交叉编译是在一种机器上生成另一种机器可执行的代码：主机（host）负责运行编译器，目标（target）负责运行产物。两者可以有不同的指令集、字长、端序和 C 库。把这件事做对，需要同时对齐三样东西：编译器选择的目标架构、链接时使用的目标库、运行时加载器与内核接口。任何一项错位，产物要么链接失败，要么在目标机上以一句 Exec format error 结束。"
      },
      {
        type: "table",
        headers: ["字段", "示例", "影响"],
        rows: [
          ["arch", "aarch64", "指令集、字长、寄存器与调用约定"],
          ["vendor", "unknown / apple", "厂商特有的工具链约定，多数场景不参与代码生成"],
          ["os", "linux / darwin", "可执行文件格式、系统调用与 C 运行时"],
          ["abi", "gnu / musl / gnueabihf", "C 库实现、浮点 ABI、加载器与符号版本"]
        ]
      },
      {
        type: "p",
        text: "三元组并不总是三段。aarch64-linux-gnu 这种写法省略了 vendor，工具链会按默认值补全；而 arm-linux-gnueabihf 把 ABI 直接写成第三段，靠 hf 后缀表明使用硬浮点调用约定。真正的规则由工具链自己解释，所以排错时不要凭字面猜，直接让编译器打印它理解的目标配置。"
      },
      {
        type: "code",
        title: "一次完整的交叉构建",
        code:
          "# 1. 指定目标与 sysroot\n" +
          "clang++ --target=aarch64-linux-gnu \\\n" +
          "        --sysroot=/opt/sysroot \\\n" +
          "        -std=c++20 -O2 main.cpp -o app\n" +
          "\n" +
          "# 2. 确认目标架构与解释器\n" +
          "file app\n" +
          "readelf -h app | grep Machine\n" +
          "readelf -l app | grep interpreter\n" +
          "\n" +
          "# 3. 在主机上用用户态模拟器验证\n" +
          "qemu-aarch64 -L /opt/sysroot ./app\n"
      },
      {
        type: "p",
        text: "sysroot 是一棵按目标根文件系统组织的目录树，里面放着头文件、目标平台的静态库与共享库、以及动态加载器。编译器用它解决 include 和 link，QEMU 用它解决运行期的库搜索。注意编译器选项 --sysroot 与 QEMU 选项 -L 指向的是同一棵树，但由两个不同程序读取；只给其中一个，另一阶段就会找不到东西。"
      },
      {
        type: "callout",
        tone: "warn",
        title: "-L 不会替你修好加载器路径",
        text: "QEMU 用户态的 -L 只是给动态加载器换一个搜索根，ELF 里 PT_INTERP 记录的解释器路径仍然会被拼到该根下。如果 sysroot 里没有 /lib/ld-linux-aarch64.so.1，你会看到 No such file or directory，而不是 Exec format error。这两个报错指向完全不同的阶段：前者是加载器缺失，后者是架构不匹配。"
      },
      {
        type: "p",
        text: "动态加载器的路径写死在 ELF 的 PT_INTERP 段里，常见形式是 /lib/ld-linux-aarch64.so.1 或 /lib64/ld-linux-x86-64.so.2。它由链接时使用的目标 C 库决定，而不是由运行命令决定。目标机上的根文件系统必须在这个绝对路径上提供加载器；容器或 chroot 环境常常因为只拷了 .so 而漏掉加载器本身。"
      },
      {
        type: "table",
        headers: ["arch", "字长", "端序", "典型加载器", "QEMU 用户态"],
        rows: [
          ["x86_64", "64", "little", "/lib64/ld-linux-x86-64.so.2", "qemu-x86_64"],
          ["i386", "32", "little", "/lib/ld-linux.so.2", "qemu-i386"],
          ["aarch64", "64", "little", "/lib/ld-linux-aarch64.so.1", "qemu-aarch64"],
          ["arm", "32", "little", "/lib/ld-linux-armhf.so.3", "qemu-arm"],
          ["riscv64", "64", "little", "/lib/ld-linux-riscv64-lp64d.so.1", "qemu-riscv64"],
          ["musl 目标", "随架构", "随架构", "/lib/ld-musl-<arch>.so.1", "同上"]
        ]
      },
      {
        type: "p",
        text: "QEMU 有两种常用模式。用户态模式（qemu-aarch64）只翻译单个进程的指令，把系统调用转给宿主内核，启动快、开销小，适合验证交叉编译产物；系统模式（qemu-system-aarch64）模拟整台机器，能跑内核与驱动，但慢得多。判断该用哪种模式，看你要验证的是应用逻辑还是内核与板级支持。"
      },
      {
        type: "code",
        title: "从 ELF 头读出兼容性结论",
        code:
          "readelf -h app\n" +
          "# Class:    ELF64\n" +
          "# Data:     2's complement, little endian\n" +
          "# Machine:  AArch64\n" +
          "\n" +
          "readelf -l app | grep -A1 INTERP\n" +
          "# [Requesting program interpreter: /lib/ld-linux-aarch64.so.1]\n" +
          "\n" +
          "qemu-aarch64 -L /opt/sysroot ./app\n"
      },
      {
        type: "p",
        text: "最常见的四类失败各有明确含义。Exec format error 表示内核不认识 ELF 的机器类型，通常是产物架构与当前内核不一致；No such file or directory 在可执行文件明明存在时出现，多半是 PT_INTERP 指向的加载器缺失；version GLIBC_2.34 not found 表示目标机 C 库比链接时更旧；undefined symbol 则要检查是否漏链了目标库。先分清阶段，再改命令。"
      },
      {
        type: "list",
        items: [
          "用 --target 明确写出四段式三元组，避免依赖工具链默认值",
          "把 sysroot 里的加载器、共享库与头文件版本一起纳入构建镜像",
          "构建后用 file 与 readelf -h 检查 Class、Data、Machine 三项",
          "用 readelf -l 确认 PT_INTERP 路径在目标根文件系统中真实存在",
          "首次运行先用最小 hello 程序验证工具链，再排查业务代码"
        ]
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么交叉编译的二进制经常卡在加载器"
      },
      {
        type: "p",
        text: "因为链接与加载是两个阶段，使用的根目录可以不同。链接时 --sysroot 让链接器找到目标库，于是 PT_INTERP 被写成目标系统的绝对路径；运行时如果换了机器、容器或 chroot，那个路径未必存在。更隐蔽的情况是符号链接：加载器本身是 libc.so 的软链，只拷贝实体或只拷贝链接都会坏。可靠的验证方式是在目标根文件系统里用 chroot 跑一次 ldd，或者直接让 QEMU 带 -L 启动最小程序。"
      },
      {
        type: "p",
        text: "另一个高频问题是 C 库版本。交叉工具链自带的 sysroot 往往比目标设备新，链接时用到了新符号，运行时才发现 GLIBC_2.34 not found。解决办法不是降级编译器，而是使用与目标系统一致的 sysroot，或者把新符号替换为兼容实现。构建流水线里应当把 sysroot 的版本号固定下来，并与设备镜像的版本一起发布。"
      }
    ],
    exercise: {
      title: "交叉目标与模拟器选择器",
      brief: "读取一个 target triple、一个 sysroot 与若干 ELF 头，输出目标配置、加载器与模拟器，再逐个判断产物能否在目标上运行。",
      requirements: [
        "三元组必须是四段：arch-vendor-os-abi；否则只输出 invalid-triple 并结束",
        "按架构表输出 bits、endian、emulator；未知架构输出 bits=0、endian=unknown、emulator=none",
        "os 为 linux 时按架构与 abi 推导加载器；abi 含 musl 时使用 ld-musl-<arch>.so.1",
        "sysroot 去掉末尾多余的斜杠，根目录保留为 /，并输出 sysroot= 行",
        "每个探针输出一行：非法 ELF 头为 invalid-elf；未知架构为 unsupported；否则依次检查 machine、class、endian，全部匹配时输出 ok 与完整 qemu 命令"
      ],
      starter: "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct ArchInfo {\n    int bits = 0;\n    std::string endian = \"unknown\";\n    std::string emulator = \"none\";\n};\n\nArchInfo archInfo(const std::string& arch) {\n    // TODO: 按架构表返回字长、端序与模拟器\n    return {};\n}\n\nint main() {\n    std::string triple;\n    if (!(std::cin >> triple)) return 0;\n    // TODO: 拆分四段，非法时输出 invalid-triple\n    return 0;\n}",
      solution: "#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstd::vector<std::string> split(const std::string& text, char sep) {\n    std::vector<std::string> parts;\n    std::string current;\n    for (char c : text) {\n        if (c == sep) {\n            parts.push_back(current);\n            current.clear();\n        } else {\n            current.push_back(c);\n        }\n    }\n    parts.push_back(current);\n    return parts;\n}\n\nstruct ArchInfo {\n    int bits = 0;\n    std::string endian = \"unknown\";\n    std::string emulator = \"none\";\n};\n\nArchInfo archInfo(const std::string& arch) {\n    if (arch == \"x86_64\") return {64, \"little\", \"qemu-x86_64\"};\n    if (arch == \"i386\") return {32, \"little\", \"qemu-i386\"};\n    if (arch == \"aarch64\") return {64, \"little\", \"qemu-aarch64\"};\n    if (arch == \"arm\") return {32, \"little\", \"qemu-arm\"};\n    if (arch == \"riscv64\") return {64, \"little\", \"qemu-riscv64\"};\n    return {};\n}\n\nstd::string loaderPath(const std::string& arch, const std::string& os, const std::string& abi) {\n    if (os != \"linux\") return \"none\";\n    if (abi.find(\"musl\") != std::string::npos) return \"/lib/ld-musl-\" + arch + \".so.1\";\n    if (arch == \"x86_64\") return \"/lib64/ld-linux-x86-64.so.2\";\n    if (arch == \"i386\") return \"/lib/ld-linux.so.2\";\n    if (arch == \"aarch64\") return \"/lib/ld-linux-aarch64.so.1\";\n    if (arch == \"arm\") {\n        return abi.find(\"hf\") != std::string::npos ? \"/lib/ld-linux-armhf.so.3\"\n                                                   : \"/lib/ld-linux.so.3\";\n    }\n    if (arch == \"riscv64\") return \"/lib/ld-linux-riscv64-lp64d.so.1\";\n    return \"none\";\n}\n\nstd::string normalizeSysroot(const std::string& sysroot) {\n    std::string result = sysroot;\n    while (result.size() > 1 && result.back() == '/') result.pop_back();\n    if (result.empty()) result = \"/\";\n    return result;\n}\n\n}  // namespace\n\nint main() {\n    std::string triple;\n    if (!(std::cin >> triple)) return 0;\n\n    const std::vector<std::string> parts = split(triple, '-');\n    if (parts.size() != 4) {\n        std::cout << \"invalid-triple\\n\";\n        return 0;\n    }\n\n    const std::string arch = parts[0];\n    const std::string vendor = parts[1];\n    const std::string os = parts[2];\n    const std::string abi = parts[3];\n    const ArchInfo info = archInfo(arch);\n\n    std::string sysroot;\n    std::cin >> sysroot;\n    sysroot = normalizeSysroot(sysroot);\n\n    std::cout << \"arch=\" << arch << '\\n';\n    std::cout << \"vendor=\" << vendor << '\\n';\n    std::cout << \"os=\" << os << '\\n';\n    std::cout << \"abi=\" << abi << '\\n';\n    std::cout << \"bits=\" << info.bits << '\\n';\n    std::cout << \"endian=\" << info.endian << '\\n';\n    std::cout << \"loader=\" << loaderPath(arch, os, abi) << '\\n';\n    std::cout << \"emulator=\" << info.emulator << '\\n';\n    std::cout << \"sysroot=\" << sysroot << '\\n';\n\n    int m = 0;\n    if (!(std::cin >> m)) return 0;\n    for (int i = 0; i < m; ++i) {\n        std::string name;\n        int elfClass = 0;\n        int data = 0;\n        std::string machine;\n        std::cin >> name >> elfClass >> data >> machine;\n\n        if (!((elfClass == 1 || elfClass == 2) && (data == 1 || data == 2))) {\n            std::cout << name << \": invalid-elf\\n\";\n            continue;\n        }\n        if (info.bits == 0) {\n            std::cout << name << \": unsupported\\n\";\n            continue;\n        }\n        if (machine != arch) {\n            std::cout << name << \": machine-mismatch\\n\";\n            continue;\n        }\n        const int probeBits = elfClass == 1 ? 32 : 64;\n        if (probeBits != info.bits) {\n            std::cout << name << \": class-mismatch\\n\";\n            continue;\n        }\n        const std::string probeEndian = data == 1 ? \"little\" : \"big\";\n        if (probeEndian != info.endian) {\n            std::cout << name << \": endian-mismatch\\n\";\n            continue;\n        }\n        std::cout << name << \": ok -> \" << info.emulator << \" -L \" << sysroot\n                  << \" ./\" << name << '\\n';\n    }\n    return 0;\n}",
      hint: "先拆三元组并校验段数，再查架构表；加载器只依赖 arch、os、abi 三个字段。探针的判断顺序固定为 invalid-elf、unsupported、machine、class、endian，最后才输出完整命令。",
      success: "你已经能把三元组翻译成工具链与模拟器配置。下一课进入控制流完整性：为什么一次间接调用会在运行期被直接拒绝。",
      tests: [
        {
          name: "aarch64 目标与三类探针",
          stdin: "aarch64-unknown-linux-gnu\n/opt/sysroot\n3\napp 2 1 aarch64\nold 1 1 aarch64\nbe 2 2 aarch64\n",
          expected: "arch=aarch64\nvendor=unknown\nos=linux\nabi=gnu\nbits=64\nendian=little\nloader=/lib/ld-linux-aarch64.so.1\nemulator=qemu-aarch64\nsysroot=/opt/sysroot\napp: ok -> qemu-aarch64 -L /opt/sysroot ./app\nold: class-mismatch\nbe: endian-mismatch\n"
        },
        {
          name: "musl 目标与 sysroot 归一化",
          stdin: "riscv64-unknown-linux-musl\n/srv/sysroot/\n2\ntool 2 1 riscv64\nwrong 2 1 aarch64\n",
          expected: "arch=riscv64\nvendor=unknown\nos=linux\nabi=musl\nbits=64\nendian=little\nloader=/lib/ld-musl-riscv64.so.1\nemulator=qemu-riscv64\nsysroot=/srv/sysroot\ntool: ok -> qemu-riscv64 -L /srv/sysroot ./tool\nwrong: machine-mismatch\n"
        },
        {
          name: "x86_64 与非法 ELF 头",
          stdin: "x86_64-pc-linux-gnu\n/\n2\nx 2 1 x86_64\nweird 3 1 x86_64\n",
          expected: "arch=x86_64\nvendor=pc\nos=linux\nabi=gnu\nbits=64\nendian=little\nloader=/lib64/ld-linux-x86-64.so.2\nemulator=qemu-x86_64\nsysroot=/\nx: ok -> qemu-x86_64 -L / ./x\nweird: invalid-elf\n"
        },
        {
          name: "综合：路径归一、架构与端序混合",
          stdin: "aarch64-unknown-linux-gnu\n/data/sysroot//\n4\nqemu 2 1 aarch64\narmv7 2 1 arm\nilp32 1 1 aarch64\nbig 2 2 aarch64\n",
          expected: "arch=aarch64\nvendor=unknown\nos=linux\nabi=gnu\nbits=64\nendian=little\nloader=/lib/ld-linux-aarch64.so.1\nemulator=qemu-aarch64\nsysroot=/data/sysroot\nqemu: ok -> qemu-aarch64 -L /data/sysroot ./qemu\narmv7: machine-mismatch\nilp32: class-mismatch\nbig: endian-mismatch\n"
        },
        {
          name: "综合：未知架构与非法探针",
          stdin: "sparc-sun-solaris-none\n/opt/sysroot\n3\nsun 2 2 sparc\njunk 9 1 sparc\nother 2 1 x86_64\n",
          expected: "arch=sparc\nvendor=sun\nos=solaris\nabi=none\nbits=0\nendian=unknown\nloader=none\nemulator=none\nsysroot=/opt/sysroot\nsun: unsupported\njunk: invalid-elf\nother: unsupported\n"
        }
      ]
    },
    quiz: [
      {
        q: "三元组 riscv64-unknown-linux-musl 中的 musl 主要影响什么？",
        options: [
          "指令集与寄存器数量",
          "动态加载器路径与 C 库实现",
          "ELF 文件的端序",
          "内核版本号"
        ],
        answer: 1,
        explanation: "musl 表示目标使用 musl C 库，加载器路径与符号版本都随之变化；指令集由 arch 字段决定。"
      },
      {
        q: "QEMU 用户态模式的 -L 选项作用是什么？",
        options: [
          "把目标程序编译到指定目录",
          "指定动态加载器的库搜索根目录",
          "设置日志级别",
          "锁定 CPU 核心"
        ],
        answer: 1,
        explanation: "-L 把 sysroot 前缀交给动态加载器，用它定位共享库；它不改变 ELF 中记录的 PT_INTERP 路径。"
      }
    ],
    interview: [
      {
        q: "交叉编译产物在目标机上报 Exec format error，你会怎么排查？",
        a: "先读 ELF 头：readelf -h 看 Class、Data、Machine 是否与目标内核一致，再看 file 输出。Exec format error 是内核拒绝识别该 ELF，通常意味着架构或端序不匹配，也可能是文件被当成了脚本或权限位异常。确认产物正确后，再检查内核是否开启对应架构的兼容层，例如 32 位支持或 binfmt_misc 注册。"
      },
      {
        q: "为什么 sysroot 里必须包含动态加载器，而不仅仅是 libc.so？",
        a: "因为内核执行 ELF 时先读 PT_INTERP，按其中的绝对路径加载解释器，加载器再去解析 DT_NEEDED。sysroot 里只有 libc.so 时，链接可以通过，运行却找不到解释器而报 No such file or directory。正确做法是保留目标根文件系统的 lib 目录结构，包括加载器的软链接，再用 chroot 或 QEMU -L 验证整条链路。"
      }
    ]
  },
  {
    id: "security-cfi",
    trackId: "systems",
    module: "ABI、安全与工具",
    chapter: "44 / 安全：CFI",
    title: "CFI：间接调用为什么会被拦下",
    subtitle: "类型签名、虚表槽位与最终覆盖者，共同决定一次间接调用是否合法。",
    difficulty: 4,
    minutes: 38,
    tags: ["CFI", "vtable", "indirect-call", "LTO", "type-hash"],
    objectives: [
      "说清 forward-edge 与 back-edge 保护的对象有什么不同",
      "解释细粒度 CFI 如何用类型签名匹配间接调用点与目标函数",
      "判断协变返回、最终覆盖者与跨 DSO 调用在 CFI 下的合法性"
    ],
    concepts: [
      {
        type: "p",
        text: "控制流完整性（CFI）要解决的问题是：程序里所有间接跳转的目标都必须来自编译期可知的合法集合。函数指针调用、虚函数调用、回调注册都属于间接调用；攻击者一旦能改写函数指针或对象的 vptr，就能让下一次调用跳到任意地址。CFI 在每次间接调用前插入检查，把任意跳转收窄为若干合法目标，显著提高利用门槛。"
      },
      {
        type: "table",
        headers: ["类型", "保护对象", "典型破坏方式"],
        rows: [
          ["forward-edge", "间接调用与间接跳转", "改写函数指针、vptr、GOT 槽"],
          ["back-edge", "函数返回地址", "栈溢出覆盖返回地址"],
          ["coarse-grained", "只区分函数指针与虚调用等大类", "在同类目标间仍可跳转"],
          ["fine-grained", "按完整函数类型签名匹配", "只能跳到签名完全兼容的函数"]
        ]
      },
      {
        type: "p",
        text: "细粒度 CFI 的核心是函数类型。编译器为每个函数计算一个基于参数与返回类型的签名，并在每个间接调用点记录它期望的签名。运行期比较两者：一致才允许调用。签名相同不代表函数相同，所以 CFI 允许在签名兼容的函数之间跳转；它阻止的是跨类型跳转，例如把一个 void(*)() 指向的函数当成 int(*)(int) 来调用。"
      },
      {
        type: "code",
        title: "用 Clang 打开 CFI",
        code:
          "clang++ -std=c++20 -O2 -flto \\\n" +
          "        -fsanitize=cfi \\\n" +
          "        -fvisibility=hidden \\\n" +
          "        main.cpp -o app\n" +
          "\n" +
          "# 只检查间接函数调用\n" +
          "clang++ -fsanitize=cfi-icall -flto main.cpp\n" +
          "\n" +
          "# 收集违规而不是直接终止\n" +
          "clang++ -fsanitize=cfi -fsanitize-trap=cfi main.cpp\n"
      },
      {
        type: "p",
        text: "为什么需要 LTO？因为 CFI 要知道整个程序的函数签名集合，才能为每个调用点生成精确的检查。没有 LTO 时，编译器看不到其他翻译单元里的候选目标，只能退化为 coarse-grained 检查，保护强度大幅下降。开启 -fvisibility=hidden 也是同一逻辑：隐藏符号让编译器确信函数不会被外部模块以不同签名调用。"
      },
      {
        type: "p",
        text: "虚调用比普通函数指针多一层结构。每个多态对象里有一个 vptr，指向该类的虚表；虚表按固定槽位排列函数地址。CFI 检查的不只是函数签名，还包括这个槽位是否属于调用点期望的虚表布局。Clang 的实现会在虚表前放置类型信息，并在调用点比较类型哈希；如果对象的动态类型不匹配，调用被拒绝。"
      },
      {
        type: "p",
        text: "合法覆盖必须满足两条：参数列表完全一致，返回类型相同或协变。协变返回允许派生类返回更具体的指针或引用，例如基类返回 Base*，派生类覆盖后返回 Derived*。这条规则在 ABI 层由返回指针的调整保证安全，因此 CFI 也接受它；但把 int 覆盖成 long，或把参数 int 改成 long，都会被判为签名不匹配。"
      },
      {
        type: "callout",
        tone: "warn",
        title: "CFI 不保护数据，也不阻止合法目标内的利用",
        text: "CFI 约束的是控制流去向，不是内存读写。攻击者仍可以改写对象里的业务字段、窃取密钥、或把调用导向一个签名合法的危险函数。它也不能阻止 return-oriented programming 在合法函数内部拼接指令。把 CFI 当成纵深防御的一层，而不是沙箱的替代品。"
      },
      {
        type: "p",
        text: "跨共享库边界是工程落地最痛的地方。动态库导出符号时，编译器无法假定调用者使用相同签名；插件系统还会在运行期加载未知模块。常见做法是把内部符号设为 hidden，只暴露 C 接口或经过版本化的稳定 ABI，然后对主程序开启完整 CFI。第三方预编译库通常无法参与，只能单独隔离。"
      },
      {
        type: "table",
        headers: ["检查结果", "含义", "常见原因"],
        rows: [
          ["no-virtual", "静态类型上找不到该虚函数", "函数名拼错、非虚函数、签名写错"],
          ["no-target", "目标类没有这个函数", "查询构造错误或符号被裁剪"],
          ["not-derived", "目标类型不是静态类型的派生类", "把基类指针指向了无关类型"],
          ["not-override", "目标不是该槽位的最终覆盖者", "跳到了另一个虚函数槽"],
          ["signature-mismatch", "参数或返回类型不兼容", "覆盖时改了参数、返回值不协变"]
        ]
      },
      {
        type: "p",
        text: "性能方面，每次间接调用多一次比较与分支预测压力，通常在中低个位数百分比；虚调用密集的代码可能更明显。二进制会因类型元数据和检查代码增大。是否开启要看威胁模型：面向不可信输入的解析器、浏览器内核、媒体解码器收益最大；纯内部批处理工具可以只开 icall 或暂不开启。"
      },
      {
        type: "list",
        items: [
          "先用 cfi-icall 覆盖函数指针，再逐步加入虚调用检查",
          "构建统一开启 LTO，并默认使用 hidden visibility",
          "为插件与第三方库设计 C ABI 边界，避免跨边界传递 C++ 虚表",
          "用 trap 模式在测试环境收集违规，再决定线上策略",
          "把 CFI 与 ASan、沙箱、最小权限一起部署，而不是单独依赖"
        ]
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么 CFI 常常要求整个程序一起编译"
      },
      {
        type: "p",
        text: "因为签名匹配是全局性质。一个调用点只知道自己的期望类型，它需要知道所有可能被调用的函数签名，才能在运行期判断目标是否合法。若某个翻译单元没有参与 LTO，编译器无法枚举其中的函数，只能放宽检查范围，否则会误杀合法调用。于是保护强度与构建范围直接相关：全量 LTO 最精确，按库分割只能做粗粒度，跨进程则完全失效。"
      },
      {
        type: "p",
        text: "这也是为什么大型项目常用「隐藏内部符号 + 稳定 C 接口」的策略。C 接口没有重载、没有虚表、类型信息简单，跨模块时不需要共享 C++ 类型哈希；内部则可以在 hidden 的前提下放心开启严格 CFI。代价是接口层需要手写封装与生命周期管理，但这部分成本远低于让整个插件体系无法使用 CFI。"
      }
    ],
    exercise: {
      title: "虚调用 CFI 检查器",
      brief: "读取类继承关系与虚函数表，对每次间接调用判断目标是否是该槽位的最终覆盖者，并检查参数与协变返回是否兼容。",
      requirements: [
        "读取 c 个类：Class Parent，Parent 为 - 表示根类；随后读取 f 个虚函数：Owner Name Ret N Param...，N 为 0 表示无参",
        "读取 q 个查询：StaticOwner StaticName TargetOwner TargetName，分别表示调用点静态类型与运行期目标",
        "判定顺序固定：静态类型上找不到函数为 no-virtual；目标类没有该函数为 no-target；目标类不派生自静态类型为 not-derived",
        "目标不是该名字在目标类上的最终覆盖者为 not-override；参数列表不同或返回类型不协变为 signature-mismatch；全部通过为 ok",
        "协变只允许返回类型相同，或同为指针/引用且目标类型派生自声明类型；输出格式为 A::f <- B::g: 结论"
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nstruct ClassInfo {\n    std::string name;\n    std::string parent;\n};\n\nstruct Function {\n    std::string ret;\n    std::vector<std::string> params;\n};\n\nint main() {\n    int c = 0;\n    if (!(std::cin >> c)) return 0;\n    // TODO: 读入继承关系与函数表，再处理查询\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct ClassInfo {\n    std::string name;\n    std::string parent;\n};\n\nstruct Function {\n    std::string ret;\n    std::vector<std::string> params;\n};\n\nstd::map<std::string, ClassInfo> classes;\nstd::map<std::string, std::map<std::string, Function>> functions;\n\nbool isDerivedFrom(const std::string& derived, const std::string& base) {\n    std::string current = derived;\n    int guard = 0;\n    while (!current.empty() && current != \"-\" && guard < 64) {\n        if (current == base) return true;\n        auto it = classes.find(current);\n        if (it == classes.end()) return false;\n        current = it->second.parent;\n        ++guard;\n    }\n    return false;\n}\n\nconst Function* findNearest(const std::string& owner, const std::string& name,\n                            std::string& foundOwner) {\n    std::string current = owner;\n    int guard = 0;\n    while (!current.empty() && current != \"-\" && guard < 64) {\n        auto ownerIt = functions.find(current);\n        if (ownerIt != functions.end()) {\n            auto fnIt = ownerIt->second.find(name);\n            if (fnIt != ownerIt->second.end()) {\n                foundOwner = current;\n                return &fnIt->second;\n            }\n        }\n        auto it = classes.find(current);\n        if (it == classes.end()) return nullptr;\n        current = it->second.parent;\n        ++guard;\n    }\n    return nullptr;\n}\n\nbool covariant(const std::string& declared, const std::string& actual) {\n    if (declared == actual) return true;\n    if (declared.size() < 2 || actual.size() < 2) return false;\n    const char suffix = declared.back();\n    if ((suffix != '*' && suffix != '&') || actual.back() != suffix) return false;\n    const std::string base = declared.substr(0, declared.size() - 1);\n    const std::string derived = actual.substr(0, actual.size() - 1);\n    if (base.empty() || derived.empty()) return false;\n    return isDerivedFrom(derived, base);\n}\n\nbool sameParams(const Function& a, const Function& b) {\n    return a.params == b.params;\n}\n\n}  // namespace\n\nint main() {\n    int c = 0;\n    if (!(std::cin >> c)) return 0;\n    for (int i = 0; i < c; ++i) {\n        std::string name, parent;\n        std::cin >> name >> parent;\n        classes[name] = {name, parent};\n    }\n\n    int f = 0;\n    std::cin >> f;\n    for (int i = 0; i < f; ++i) {\n        std::string owner, name, ret;\n        int count = 0;\n        std::cin >> owner >> name >> ret >> count;\n        Function fn;\n        fn.ret = ret;\n        for (int j = 0; j < count; ++j) {\n            std::string param;\n            std::cin >> param;\n            fn.params.push_back(param);\n        }\n        functions[owner][name] = fn;\n    }\n\n    int q = 0;\n    std::cin >> q;\n    for (int i = 0; i < q; ++i) {\n        std::string staticOwner, staticName, targetOwner, targetName;\n        std::cin >> staticOwner >> staticName >> targetOwner >> targetName;\n\n        std::string declaredOwner;\n        const Function* declared = findNearest(staticOwner, staticName, declaredOwner);\n        if (declared == nullptr) {\n            std::cout << staticOwner << \"::\" << staticName << \" <- \" << targetOwner << \"::\"\n                      << targetName << \": no-virtual\\n\";\n            continue;\n        }\n        const auto targetOwnerIt = functions.find(targetOwner);\n        if (targetOwnerIt == functions.end() ||\n            targetOwnerIt->second.find(targetName) == targetOwnerIt->second.end()) {\n            std::cout << staticOwner << \"::\" << staticName << \" <- \" << targetOwner << \"::\"\n                      << targetName << \": no-target\\n\";\n            continue;\n        }\n        if (!isDerivedFrom(targetOwner, staticOwner)) {\n            std::cout << staticOwner << \"::\" << staticName << \" <- \" << targetOwner << \"::\"\n                      << targetName << \": not-derived\\n\";\n            continue;\n        }\n        std::string finalOwner;\n        const Function* finalFn = findNearest(targetOwner, staticName, finalOwner);\n        if (finalFn == nullptr || finalOwner != targetOwner || targetName != staticName) {\n            std::cout << staticOwner << \"::\" << staticName << \" <- \" << targetOwner << \"::\"\n                      << targetName << \": not-override\\n\";\n            continue;\n        }\n        if (!sameParams(*declared, *finalFn)) {\n            std::cout << staticOwner << \"::\" << staticName << \" <- \" << targetOwner << \"::\"\n                      << targetName << \": signature-mismatch\\n\";\n            continue;\n        }\n        if (!covariant(declared->ret, finalFn->ret)) {\n            std::cout << staticOwner << \"::\" << staticName << \" <- \" << targetOwner << \"::\"\n                      << targetName << \": signature-mismatch\\n\";\n            continue;\n        }\n        std::cout << staticOwner << \"::\" << staticName << \" <- \" << targetOwner << \"::\"\n                  << targetName << \": ok\\n\";\n    }\n    return 0;\n}",
      hint: "findNearest 沿父链向上找第一个声明该名字的类；isDerivedFrom 同样沿父链走。判断目标时先确认目标函数存在，再比较最终覆盖者，最后才检查参数与协变返回。",
      success: "你已经能把一次虚调用拆成静态类型、动态类型与最终覆盖者三层。下一课换一个角度：地址空间随机化如何让攻击者连目标地址都猜不到。",
      tests: [
        {
          name: "基类与派生类覆盖",
          stdin: "2\nBase -\nDerived Base\n2\nBase draw void 0\nDerived draw void 0\n3\nBase draw Derived draw\nBase draw Base draw\nDerived draw Base draw\n",
          expected: "Base::draw <- Derived::draw: ok\nBase::draw <- Base::draw: ok\nDerived::draw <- Base::draw: not-derived\n"
        },
        {
          name: "协变返回与反向返回",
          stdin: "2\nBase -\nDerived Base\n4\nBase make Base* 0\nDerived make Derived* 0\nBase build Derived* 0\nDerived build Base* 0\n4\nBase make Derived make\nBase make Base make\nBase build Derived build\nDerived build Base build\n",
          expected: "Base::make <- Derived::make: ok\nBase::make <- Base::make: ok\nBase::build <- Derived::build: signature-mismatch\nDerived::build <- Base::build: not-derived\n"
        },
        {
          name: "参数与返回类型不匹配",
          stdin: "2\nBase -\nDerived Base\n4\nBase hit int 1 int\nDerived hit int 1 long\nBase draw void 0\nDerived draw int 0\n2\nBase hit Derived hit\nBase draw Derived draw\n",
          expected: "Base::hit <- Derived::hit: signature-mismatch\nBase::draw <- Derived::draw: signature-mismatch\n"
        },
        {
          name: "综合：多级继承与槽位错配",
          stdin: "3\nA -\nB A\nC B\n4\nA run void 0\nB run void 0\nC run void 0\nC jump void 0\n4\nA run C run\nA run C jump\nA run B run\nB run C run\n",
          expected: "A::run <- C::run: ok\nA::run <- C::jump: not-override\nA::run <- B::run: ok\nB::run <- C::run: ok\n"
        },
        {
          name: "综合：缺失虚函数与目标函数",
          stdin: "2\nBase -\nDerived Base\n2\nBase view Base& 0\nDerived view Derived& 0\n4\nBase missing Derived view\nBase view Derived ghost\nBase view Derived view\nBase view Base view\n",
          expected: "Base::missing <- Derived::view: no-virtual\nBase::view <- Derived::ghost: no-target\nBase::view <- Derived::view: ok\nBase::view <- Base::view: ok\n"
        }
      ]
    },
    quiz: [
      {
        q: "细粒度 CFI 在每次间接调用前比较的是什么？",
        options: [
          "调用者的栈指针与栈边界",
          "调用点期望的函数类型签名与目标函数的签名",
          "目标地址是否位于可执行段",
          "对象的引用计数"
        ],
        answer: 1,
        explanation: "细粒度 CFI 以函数类型签名作为合法目标集合的依据；地址范围检查属于更粗的保护。"
      },
      {
        q: "为什么开启完整 CFI 通常需要 LTO？",
        options: [
          "LTO 能减小二进制体积",
          "需要全局可见的函数签名集合才能生成精确检查",
          "LTO 会自动开启 ASLR",
          "只有 LTO 支持 C++20"
        ],
        answer: 1,
        explanation: "没有全局信息时，编译器无法枚举所有可能的间接调用目标，只能放宽检查或退化为粗粒度。"
      }
    ],
    interview: [
      {
        q: "CFI 为什么不能替代沙箱？",
        a: "CFI 只约束控制流能跳到哪些函数，不限制函数内部的行为。攻击者仍然可以读写内存、调用签名合法但危险的函数、把数据导向不该去的地方。沙箱限制的是系统调用、文件与网络等能力，两者保护的是不同平面。工程上应把 CFI 当作提高利用成本的一层，与最小权限、seccomp、地址随机化叠加使用。"
      },
      {
        q: "虚调用 CFI 如何校验目标，为什么允许协变返回？",
        a: "虚调用检查对象 vptr 指向的虚表类型是否与调用点期望的类型哈希匹配，并确认槽位对应同一个虚函数。协变返回允许派生类返回更具体的指针或引用，ABI 通过返回指针调整保证调用者拿到的是合法基类指针，因此不会破坏类型安全，CFI 也把它视为合法覆盖。相反，参数类型变化会改变调用约定，必须拒绝。"
      }
    ]
  },
  {
    id: "security-aslr",
    trackId: "systems",
    module: "ABI、安全与工具",
    chapter: "45 / 安全：ASLR",
    title: "ASLR：随机化到底随机了什么",
    subtitle: "熵、页对齐与碎片，决定攻击者需要猜多少次。",
    difficulty: 3,
    minutes: 34,
    tags: ["ASLR", "PIE", "entropy", "mmap", "memory-layout"],
    objectives: [
      "区分 PIE 基址、mmap 基址、栈与堆各自的随机化粒度",
      "用可选位置数计算随机化熵，并解释页对齐为何保留低位",
      "说明信息泄漏与暴力破解分别如何削弱 ASLR，以及放置失败的原因"
    ],
    concepts: [
      {
        type: "p",
        text: "地址空间布局随机化（ASLR）在每次进程启动时改变代码、共享库、栈与堆的基址，让攻击者无法在漏洞利用中写死跳转地址。它不改变程序语义，只改变地址分布；因此对正常代码几乎透明，对依赖固定地址的利用链则是第一道门槛。理解 ASLR，关键是理解“随机化的单位”和“可选的落点数量”。"
      },
      {
        type: "table",
        headers: ["区域", "随机化对象", "常见粒度", "典型熵"],
        rows: [
          ["可执行文件", "PIE 加载基址", "页（4 KiB）", "28 到 32 位"],
          ["共享库与 mmap", "mmap 基址", "页", "28 到 32 位"],
          ["栈", "栈顶附近偏移", "页或更大", "约 22 到 28 位"],
          ["堆", "brk 起始位置", "页", "约 13 位"],
          ["内核（KASLR）", "内核映像基址", "2 MiB 对齐", "独立于用户态"]
        ]
      },
      {
        type: "p",
        text: "随机化以页为单位，所以低 12 位永远不变。一个 64 位进程的 PIE 基址可能落在 0x550000000000 到 0x7f0000000000 之间的页边界上，攻击者即使猜中大致区域，也必须对齐到页。反过来，如果程序把指针打印出来，低 12 位就能帮助推断页内偏移，配合其他泄漏可以还原完整地址。"
      },
      {
        type: "p",
        text: "熵定义为 log2(可选位置数)。若有 2 的 16 次方个可能落点，熵就是 16 位，攻击者平均需要尝试 2 的 15 次方次。注意这是理想值：分配器可能把某些落点排除，实际分布并不均匀；而一次泄漏就能把熵降为零，因为攻击者已经知道真实地址。评估 ASLR 时要同时看理论熵与信息泄漏面。"
      },
      {
        type: "code",
        title: "观察一个进程的地址布局",
        code:
          "# 0 关闭，1 保守随机化，2 完全随机化\n" +
          "cat /proc/sys/kernel/randomize_va_space\n" +
          "\n" +
          "# 连续启动两次，对比各段基址\n" +
          "cat /proc/self/maps | head\n" +
          "cat /proc/self/maps | head\n" +
          "\n" +
          "# 查看 ELF 是否为 PIE\n" +
          "readelf -h ./app | grep Type\n"
      },
      {
        type: "p",
        text: "ASLR 与 PIE 是两件事，但常常一起出现。PIE 让可执行文件本身可以被加载到任意基址，代码必须使用位置无关寻址；ASLR 则是内核在加载时选择基址。非 PIE 的可执行文件被固定在链接地址，只有共享库、栈与堆参与随机化。开启 PIE 只是让随机化覆盖代码段，并不自动保证其他区域的安全。"
      },
      {
        type: "p",
        text: "32 位进程的地址空间只有 4 GiB，去掉内核与保留区后可用于随机化的位数很少，某些区域只有 8 到 12 位熵。攻击者可以在可接受时间内暴力尝试，尤其是服务端进程会反复重启或 fork。64 位把熵大幅提高，但如果程序自己关闭 ASLR、使用固定映射，或者存在信息泄漏，位数优势立刻消失。"
      },
      {
        type: "callout",
        tone: "warn",
        title: "一次地址泄漏就能让 ASLR 失效",
        text: "格式化字符串、越界读、未初始化内存、日志里打印指针，都会把真实地址交给攻击者。拿到一个地址后，攻击者按固定偏移推算出其他段的位置，随机化不再提供保护。修复泄漏比单纯调高熵更重要；发布构建应避免输出指针，并对不可信输入做严格边界检查。"
      },
      {
        type: "p",
        text: "用户态 ASLR 的落点由内核与动态加载器共同决定。内核在 mmap 区域维护一个随机起点，加载器按需向下或向上分配；分配器通常采用首次适配，从随机起点开始找足够大的空洞。因此实际地址不仅取决于随机种子，还取决于已有映射的布局。加载顺序、库数量与预留区域都会改变结果。"
      },
      {
        type: "p",
        text: "放置也可能失败。地址空间碎片化时，连续的大块请求找不到足够空洞，mmap 返回失败；随机起点靠近边界时，分配器需要回绕或放弃。模拟这类过程有助于理解：随机并不等于均匀，先到的请求会占住位置，后到的请求只能线性探测。安全上的含义是，攻击者可以通过反复触发分配来观察失败模式，进一步缩小猜测范围。"
      },
      {
        type: "list",
        items: [
          "确保构建开启 PIE，并检查内核 randomize_va_space 为 2",
          "发布版本不要打印指针，日志与崩溃信息要脱敏",
          "对不可信输入做边界检查，优先消除信息泄漏",
          "32 位服务尽量避免长期运行或可预测的 fork 模式",
          "用 /proc/self/maps 与多次启动对比，验证随机化真实生效"
        ]
      },
      {
        type: "p",
        text: "度量 ASLR 是否有效，不能只看文档。写一个小程序连续打印某段基址，启动上千次统计不同页的数量，再取 log2 估算实际熵；同时检查是否有固定映射把某些地址钉死。若发现某段地址几乎不变，通常是链接选项、容器配置或内核参数把它固定了。"
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：熵越大就越安全吗"
      },
      {
        type: "p",
        text: "不一定。熵衡量的是猜测难度，但攻击者未必需要猜。若程序存在信息泄漏，攻击者直接读到地址，熵再大也无意义；若攻击者能反复触发崩溃并观察结果，暴力破解的成本取决于重启速度而不是位数；若某个合法映射范围很小，实际可选落点远少于理论值。评估时要同时考虑泄漏面、重启策略与攻击者观测能力。"
      },
      {
        type: "p",
        text: "另一个误区是把 ASLR 当成隔离机制。它只增加不确定性，不阻止越界写、不限制系统调用、也不保护已经泄漏的地址。正确的位置是纵深防御的一层：与 NX 阻止执行数据、CFI 限制间接跳转、沙箱限制能力一起使用。单独依赖 ASLR 的系统，在遇到一次指针泄漏后就会退化为固定布局。"
      }
    ],
    exercise: {
      title: "ASLR 放置模拟器",
      brief: "用给定的 splitmix64 生成随机起点，在固定槽位空间中模拟连续 mmap 的首次适配放置，统计探测次数与最终占用。",
      requirements: [
        "读取 pageSize、slots、seed、n；输出 page、slots 与 bits，bits 为 floor(log2(slots))",
        "每个请求读取 name 与 pages；pages 为 0 或大于 slots 时输出 invalid，不占槽位",
        "起点为 splitmix64(seed) % slots；从起点线性探测，要求连续 pages 个槽位全部空闲",
        "放置成功输出 name: 0x地址 pages=N probes=K，地址为 0x400000 加槽位下标乘 pageSize，K 为本次探测次数",
        "找不到连续空位输出 name: failed；全部结束后输出 used 与 free 两个总量"
      ],
      starter: "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstd::uint64_t nextRandom(std::uint64_t& state) {\n    state += 0x9E3779B97F4A7C15ULL;\n    std::uint64_t z = state;\n    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;\n    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;\n    return z ^ (z >> 31);\n}\n\nint main() {\n    std::uint64_t pageSize = 0, slots = 0, seed = 0;\n    int n = 0;\n    if (!(std::cin >> pageSize >> slots >> seed >> n)) return 0;\n    // TODO: 维护槽位占用表，按首次适配放置\n    return 0;\n}",
      solution: "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstd::uint64_t nextRandom(std::uint64_t& state) {\n    state += 0x9E3779B97F4A7C15ULL;\n    std::uint64_t z = state;\n    z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9ULL;\n    z = (z ^ (z >> 27)) * 0x94D049BB133111EBULL;\n    z = z ^ (z >> 31);\n    return z;\n}\n\nint floorLog2(std::uint64_t value) {\n    int bits = 0;\n    while (value > 1) {\n        value >>= 1;\n        ++bits;\n    }\n    return bits;\n}\n\n}  // namespace\n\nint main() {\n    std::uint64_t pageSize = 0;\n    std::uint64_t slots = 0;\n    std::uint64_t seed = 0;\n    int n = 0;\n    if (!(std::cin >> pageSize >> slots >> seed >> n)) return 0;\n\n    const std::uint64_t base = 0x400000ULL;\n    std::vector<char> used(slots, 0);\n    std::uint64_t state = seed;\n\n    std::cout << \"page=\" << pageSize << '\\n';\n    std::cout << \"slots=\" << slots << '\\n';\n    std::cout << \"bits=\" << floorLog2(slots) << '\\n';\n\n    std::uint64_t usedPages = 0;\n    for (int i = 0; i < n; ++i) {\n        std::string name;\n        std::uint64_t pages = 0;\n        std::cin >> name >> pages;\n\n        if (pages == 0 || pages > slots) {\n            std::cout << name << \": invalid\\n\";\n            continue;\n        }\n\n        bool placed = false;\n        std::uint64_t probes = 0;\n        std::uint64_t start = 0;\n        if (slots > 0) start = nextRandom(state) % slots;\n\n        for (std::uint64_t attempt = 0; attempt < slots; ++attempt) {\n            const std::uint64_t pos = (start + attempt) % slots;\n            ++probes;\n            if (pos + pages > slots) continue;\n            bool free = true;\n            for (std::uint64_t k = 0; k < pages; ++k) {\n                if (used[pos + k]) {\n                    free = false;\n                    break;\n                }\n            }\n            if (!free) continue;\n            for (std::uint64_t k = 0; k < pages; ++k) used[pos + k] = 1;\n            usedPages += pages;\n            placed = true;\n            std::cout << name << \": 0x\" << std::hex << (base + pos * pageSize) << std::dec\n                      << \" pages=\" << pages << \" probes=\" << probes << '\\n';\n            break;\n        }\n        if (!placed) {\n            std::cout << name << \": failed\\n\";\n        }\n    }\n\n    std::cout << \"used=\" << usedPages << '\\n';\n    std::cout << \"free=\" << (slots - usedPages) << '\\n';\n    return 0;\n}",
      hint: "占用表用 vector<char>，每个请求先算起点再线性探测；探测时既检查越界也检查每个槽位是否空闲。输出完十六进制地址要立刻切回十进制，否则后面的数字会变成十六进制。",
      success: "你已经把随机化拆成熵、对齐与探测三件事。下一课看 RELRO：同样是地址，为什么 GOT 有的可写、有的只读。",
      tests: [
        {
          name: "小型放置与跨页请求",
          stdin: "4096 8 1 3\na 1\nb 2\nc 1\n",
          expected: "page=4096\nslots=8\nbits=3\na: 0x401000 pages=1 probes=1\nb: 0x402000 pages=2 probes=4\nc: 0x406000 pages=1 probes=1\nused=4\nfree=4\n"
        },
        {
          name: "连续探测直到占满",
          stdin: "4096 4 7 4\none 1\ntwo 1\nthree 1\nfour 1\n",
          expected: "page=4096\nslots=4\nbits=2\none: 0x403000 pages=1 probes=1\ntwo: 0x400000 pages=1 probes=1\nthree: 0x402000 pages=1 probes=1\nfour: 0x401000 pages=1 probes=3\nused=4\nfree=0\n"
        },
        {
          name: "空间不足与非法请求",
          stdin: "4096 4 99 3\nbig 3\ntail 2\nzero 0\n",
          expected: "page=4096\nslots=4\nbits=2\nbig: 0x400000 pages=3 probes=2\ntail: failed\nzero: invalid\nused=3\nfree=1\n"
        },
        {
          name: "综合：多尺寸分配与回绕探测",
          stdin: "4096 16 2024 6\nlibA 2\nlibB 3\nlibC 1\nlibD 4\nlibE 2\nlibF 1\n",
          expected: "page=4096\nslots=16\nbits=4\nlibA: 0x405000 pages=2 probes=1\nlibB: 0x402000 pages=3 probes=1\nlibC: 0x40f000 pages=1 probes=1\nlibD: 0x409000 pages=4 probes=1\nlibE: 0x40d000 pages=2 probes=4\nlibF: 0x400000 pages=1 probes=6\nused=13\nfree=3\n"
        },
        {
          name: "综合：单槽位、重复请求与超限",
          stdin: "4096 1 5 3\nsolo 1\nagain 1\nhuge 2\n",
          expected: "page=4096\nslots=1\nbits=0\nsolo: 0x400000 pages=1 probes=1\nagain: failed\nhuge: invalid\nused=1\nfree=0\n"
        }
      ]
    },
    quiz: [
      {
        q: "页大小为 4096 字节时，按页随机化意味着地址的低多少位保持不变？",
        options: ["8 位", "10 位", "12 位", "16 位"],
        answer: 2,
        explanation: "4096 等于 2 的 12 次方，页对齐地址的低 12 位恒为 0，随机化只改变更高位。"
      },
      {
        q: "哪个事件会让 ASLR 对某个进程基本失效？",
        options: [
          "程序开启 PIE",
          "日志打印了一个栈上的指针",
          "程序使用 musl",
          "内核 randomize_va_space 为 2"
        ],
        answer: 1,
        explanation: "泄漏一个真实地址后，攻击者可以按固定偏移推算出其他区域，随机化提供的不确定性被消除。"
      }
    ],
    interview: [
      {
        q: "为什么说 ASLR 不是隔离机制？",
        a: "ASLR 只改变地址分布，不限制程序能访问哪些内存或发起哪些系统调用。它能提高利用难度，但越界写、任意读、权限提升仍然可以发生。真正的隔离依赖页表权限、进程边界、沙箱与能力控制。把 ASLR 与 NX、CFI、seccomp 组合使用，才是纵深防御。"
      },
      {
        q: "32 位进程的 ASLR 为什么更弱？",
        a: "32 位虚拟地址空间只有 4 GiB，扣除内核保留区、栈、堆与库之后，可用于随机化的页数有限，很多区域只有 8 到 12 位熵。攻击者可以在可接受时间内暴力尝试，尤其是服务进程反复重启时。64 位把可选范围扩大了很多，但信息泄漏与固定映射仍会抵消这一优势。"
      }
    ]
  },
  {
    id: "security-relro",
    trackId: "systems",
    module: "ABI、安全与工具",
    chapter: "46 / 安全：RELRO",
    title: "RELRO：把 GOT 变成只读的时机",
    subtitle: "partial 与 full 的差别不在编译，而在加载器什么时候允许写。",
    difficulty: 3,
    minutes: 32,
    tags: ["RELRO", "GOT", "PLT", "lazy-binding", "hardening"],
    objectives: [
      "区分 .got 与 .got.plt 的用途，以及 partial 与 full RELRO 的权限差异",
      "解释 full RELRO 为什么要求启动时解析全部重定位，并与延迟绑定冲突",
      "判断一次 GOT 写入在加载、调用与加固之后是否被允许"
    ],
    concepts: [
      {
        type: "p",
        text: "重定位只读（RELRO）要解决的是 GOT 可写带来的风险。动态链接需要把符号地址写进全局偏移表（GOT），所以 GOT 在加载阶段必须可写；一旦重定位完成，它就不该再被修改。RELRO 在合适的时机把相关页设为只读，让攻击者无法通过一次任意写改写函数指针。关键问题是：什么时候算“完成”。"
      },
      {
        type: "table",
        headers: ["表", "内容", "写入时机", "RELRO 后"],
        rows: [
          [".got", "全局数据符号地址、GLOB_DAT 重定位", "加载时", "只读"],
          [".got.plt", "函数符号的 PLT 跳转槽", "加载或首次调用", "partial 下可写"],
          ["GNU_RELRO 段", "需要保护的重定位页", "加载器 mprotect", "页级只读"],
          [".dynamic", "动态链接元数据", "加载时", "只读"]
        ]
      },
      {
        type: "p",
        text: "partial RELRO 只保护 .got 与 .dynamic 等区域，.got.plt 仍然可写。原因很直接：延迟绑定要在首次调用某个函数时，把解析出的地址写回对应的 PLT 槽。如果整张表都只读，延迟绑定就失去了落点。partial 是默认选项，兼容性最好，但也留下了 .got.plt 这个可写目标。"
      },
      {
        type: "p",
        text: "full RELRO 要求链接器在启动阶段解析全部动态符号，然后由加载器把整个 GOT 设为只读。实现方式是 -z relro 与 -z now 一起使用，或者用环境变量 LD_BIND_NOW 强制立即绑定。代价是启动变慢：所有库函数在 main 之前都要完成查找与重定位；收益是运行期没有任何 GOT 槽可写，攻击者失去一个稳定的写目标。"
      },
      {
        type: "code",
        title: "开启并验证 full RELRO",
        code:
          "g++ -std=c++20 -O2 -fPIE -pie \\\n" +
          "    -Wl,-z,relro,-z,now main.cpp -o app\n" +
          "\n" +
          "# 是否生成 GNU_RELRO 段\n" +
          "readelf -l app | grep GNU_RELRO\n" +
          "\n" +
          "# 是否标记 BIND_NOW\n" +
          "readelf -d app | grep -E 'BIND_NOW|FLAGS'\n" +
          "\n" +
          "# 运行期查看 GOT 页权限\n" +
          "cat /proc/self/maps | grep '\\.got'\n"
      },
      {
        type: "p",
        text: "延迟绑定与 full RELRO 在时间上互斥：延迟绑定依赖“首次调用时还能写 GOT”，而 full RELRO 在启动结束就把 GOT 设为只读。两者不能同时满足，所以 -z now 实际上关闭了懒绑定。这也解释了为什么开启 full RELRO 后，缺符号会在启动时立刻暴露，而不是等到第一次调用。"
      },
      {
        type: "p",
        text: "除了链接选项，动态库自身也可以标记 BIND_NOW。DT_BIND_NOW 或 DT_FLAGS 中的 DF_BIND_NOW 会要求加载器立即解析该对象的全部重定位。当可执行文件与依赖库都带这个标记时，整条依赖链都不再使用懒绑定。检查时不能只看主程序，还要看每个 .so 的动态段。"
      },
      {
        type: "callout",
        tone: "tip",
        title: "full RELRO 的启动开销通常可接受",
        text: "立即绑定把解析成本从首次调用前移到启动阶段，总量相近，只是分布变了。对交互式应用，这意味着首帧更稳定；对短生命周期进程，启动时间可能明显增加。优化手段是减少跨库调用与符号数量，而不是放弃 RELRO。先用 LD_DEBUG=statistics 量化，再决定是否值得。"
      },
      {
        type: "p",
        text: "攻击者为什么盯着 GOT？因为它保存的是函数地址，且常常位于固定偏移。一次任意写把某个 GOT 槽改成 system 或 ROP 链的地址，下一次调用就会跳到那里。RELRO 把这张表变成只读，任意写就必须先改页权限，门槛提高了一个量级。它不能阻止所有利用，但能剪掉最省事的一条路径。"
      },
      {
        type: "p",
        text: "RELRO 要与 PIE、NX、Canary 一起看。PIE 让代码与 GOT 的地址不确定，NX 阻止在栈上执行，Canary 检测栈溢出，RELRO 保护函数指针表。任何一层单独使用都有缺口：例如有 PIE 但没有 RELRO，攻击者仍可在知道基址后改写 GOT；有 RELRO 但存在任意读，地址泄漏仍会帮助绕过 PIE。"
      },
      {
        type: "table",
        headers: ["模式", ".got", ".got.plt", "绑定时机", "典型选项"],
        rows: [
          ["none", "rw", "rw", "加载 + 首次调用", "无"],
          ["partial", "ro", "rw", "加载 + 首次调用", "-z relro"],
          ["full", "ro", "ro", "全部在启动时", "-z relro -z now"]
        ]
      },
      {
        type: "list",
        items: [
          "发布构建统一使用 -fPIE -pie 与 -Wl,-z,relro,-z,now",
          "用 readelf -l 确认 GNU_RELRO 段存在，用 readelf -d 确认 BIND_NOW",
          "检查依赖库是否也带 BIND_NOW，避免只保护主程序",
          "用 LD_DEBUG=statistics 评估启动期解析成本",
          "不要把 RELRO 当成万能药，同时消除任意写与信息泄漏"
        ]
      },
      {
        type: "p",
        text: "调试时有一条实用规则：如果某个函数在启动阶段就报 symbol lookup error，先看它是否被 -z now 提前解析；如果程序在运行很久后第一次调用才崩溃，则更可能是懒绑定路径。把绑定时机与 RELRO 模式对应起来，能快速判断问题出在链接选项、库路径还是符号版本。"
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么 partial RELRO 不把 .got.plt 一起设为只读"
      },
      {
        type: "p",
        text: "因为延迟绑定需要写 .got.plt。加载器在第一次调用某个 PLT 入口时，才去解析符号并把地址填进对应槽位；若此时页已只读，写入会触发段错误。partial 的选择是保留这块可写区域，用较小的攻击面换取启动速度与兼容性。full 则放弃懒绑定，在启动时解析完再统一设为只读。"
      },
      {
        type: "p",
        text: "另一个细节是页粒度。mprotect 只能按页修改权限，而 .got、.got.plt 与 .dynamic 可能落在同一页或相邻页。链接器会尽量把需要保护的重定位段集中到 GNU_RELRO 覆盖的页里，但布局受对齐与段合并影响。用 readelf -l 看 GNU_RELRO 的起止地址，再对照 /proc/self/maps 的权限，才能确认真实保护范围。"
      }
    ],
    exercise: {
      title: "GOT 与 RELRO 状态机",
      brief: "读取 RELRO 模式、符号槽位与事件序列，模拟加载期绑定、首次调用绑定、写入检查与再次加固后的状态。",
      requirements: [
        "第一行模式为 none、partial 或 full，其他值只输出 invalid-mode 并结束",
        "读取 n 个符号：symbol section，section 为 got 或 gotplt；槽位下标按输入顺序从 0 开始",
        "读取 m 个事件：load、call symbol、write symbol、protect",
        "load 时 none 不绑定且两表 rw；partial 绑定全部 got 槽、got 变 ro；full 绑定全部槽、两表都变 ro；输出 bind 数量与当前权限",
        "call 时 got 槽输出 direct，已绑定输出 hit，未绑定且 gotplt 可写输出 bind slot=下标，否则 blocked",
        "write 按当前段权限输出 allowed 或 denied；protect 幂等重应用加固；未知符号输出 unknown；末尾输出 bound=已绑定/总数"
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n\nstruct Slot {\n    std::string section;\n    int index = 0;\n    bool bound = false;\n};\n\nint main() {\n    std::string mode;\n    if (!(std::cin >> mode)) return 0;\n    // TODO: 读入槽位与事件，维护两段权限与绑定状态\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <string>\n\nnamespace {\n\nstruct Slot {\n    std::string section;\n    int index = 0;\n    bool bound = false;\n};\n\nbool writable(const std::string& section, bool gotWritable, bool gotPltWritable) {\n    if (section == \"got\") return gotWritable;\n    return gotPltWritable;\n}\n\n}  // namespace\n\nint main() {\n    std::string mode;\n    if (!(std::cin >> mode)) return 0;\n    if (mode != \"none\" && mode != \"partial\" && mode != \"full\") {\n        std::cout << \"invalid-mode\\n\";\n        return 0;\n    }\n\n    int n = 0;\n    std::cin >> n;\n    std::map<std::string, Slot> slots;\n    for (int i = 0; i < n; ++i) {\n        std::string symbol, section;\n        std::cin >> symbol >> section;\n        slots[symbol] = {section, i, false};\n    }\n\n    bool gotWritable = true;\n    bool gotPltWritable = true;\n    int boundCount = 0;\n\n    int m = 0;\n    std::cin >> m;\n    for (int i = 0; i < m; ++i) {\n        std::string event;\n        std::cin >> event;\n\n        if (event == \"load\") {\n            int boundNow = 0;\n            for (auto& [symbol, slot] : slots) {\n                if (slot.bound) continue;\n                const bool eager = mode == \"full\" || (mode == \"partial\" && slot.section == \"got\");\n                if (eager) {\n                    slot.bound = true;\n                    ++boundNow;\n                }\n            }\n            boundCount += boundNow;\n            if (mode == \"partial\") gotWritable = false;\n            if (mode == \"full\") {\n                gotWritable = false;\n                gotPltWritable = false;\n            }\n            std::cout << \"[load] bind=\" << boundNow << \" got=\" << (gotWritable ? \"rw\" : \"ro\")\n                      << \" gotplt=\" << (gotPltWritable ? \"rw\" : \"ro\") << '\\n';\n            continue;\n        }\n\n        if (event == \"protect\") {\n            if (mode == \"partial\") gotWritable = false;\n            if (mode == \"full\") {\n                gotWritable = false;\n                gotPltWritable = false;\n            }\n            std::cout << \"[protect] got=\" << (gotWritable ? \"rw\" : \"ro\")\n                      << \" gotplt=\" << (gotPltWritable ? \"rw\" : \"ro\") << '\\n';\n            continue;\n        }\n\n        std::string symbol;\n        std::cin >> symbol;\n        auto it = slots.find(symbol);\n        if (it == slots.end()) {\n            if (event == \"call\") std::cout << \"[call] \" << symbol << \": unknown\\n\";\n            else if (event == \"write\") std::cout << \"[write] \" << symbol << \": unknown\\n\";\n            else std::cout << \"unknown-event\\n\";\n            continue;\n        }\n        Slot& slot = it->second;\n\n        if (event == \"call\") {\n            if (slot.section == \"got\") {\n                std::cout << \"[call] \" << symbol << \": direct\\n\";\n            } else if (slot.bound) {\n                std::cout << \"[call] \" << symbol << \": hit\\n\";\n            } else if (gotPltWritable) {\n                slot.bound = true;\n                ++boundCount;\n                std::cout << \"[call] \" << symbol << \": bind slot=\" << slot.index << '\\n';\n            } else {\n                std::cout << \"[call] \" << symbol << \": blocked\\n\";\n            }\n            continue;\n        }\n\n        if (event == \"write\") {\n            const bool allowed = writable(slot.section, gotWritable, gotPltWritable);\n            std::cout << \"[write] \" << symbol << \": \" << (allowed ? \"allowed\" : \"denied\")\n                      << '\\n';\n            continue;\n        }\n\n        std::cout << \"unknown-event\\n\";\n    }\n\n    std::cout << \"bound=\" << boundCount << '/' << n << '\\n';\n    return 0;\n}",
      hint: "把绑定与保护分成两件事：load 先按模式决定哪些槽立即绑定，再改权限；protect 只重复权限动作。call 对 got 槽永远 direct，对 gotplt 才走绑定状态机。",
      success: "你已经能说清 GOT 在哪个时刻可写。下一课进入栈展开：没有帧指针时，调试器如何按 DWARF 规则重建每一帧。",
      tests: [
        {
          name: "partial：懒绑定与写检查",
          stdin: "partial\n3\nprintf gotplt\ncounter got\nmalloc gotplt\n6\nload\ncall printf\nwrite counter\nwrite printf\ncall printf\ncall malloc\n",
          expected: "[load] bind=1 got=ro gotplt=rw\n[call] printf: bind slot=0\n[write] counter: denied\n[write] printf: allowed\n[call] printf: hit\n[call] malloc: bind slot=2\nbound=3/3\n"
        },
        {
          name: "full：启动绑定与只读",
          stdin: "full\n3\nprintf gotplt\ncounter got\nmalloc gotplt\n3\nload\ncall printf\nwrite printf\n",
          expected: "[load] bind=3 got=ro gotplt=ro\n[call] printf: hit\n[write] printf: denied\nbound=3/3\n"
        },
        {
          name: "none：全部可写",
          stdin: "none\n3\nprintf gotplt\ncounter got\nmalloc gotplt\n4\nload\ncall printf\nwrite counter\nwrite printf\n",
          expected: "[load] bind=0 got=rw gotplt=rw\n[call] printf: bind slot=0\n[write] counter: allowed\n[write] printf: allowed\nbound=1/3\n"
        },
        {
          name: "综合：再次加固、未知符号与重复调用",
          stdin: "partial\n3\na got\nb gotplt\nc gotplt\n7\nload\ncall b\nwrite a\nprotect\ncall c\ncall b\nwrite b\n",
          expected: "[load] bind=1 got=ro gotplt=rw\n[call] b: bind slot=1\n[write] a: denied\n[protect] got=ro gotplt=rw\n[call] c: bind slot=2\n[call] b: hit\n[write] b: allowed\nbound=3/3\n"
        },
        {
          name: "综合：空槽位与未知操作数",
          stdin: "full\n0\n3\nload\ncall x\nwrite y\n",
          expected: "[load] bind=0 got=ro gotplt=ro\n[call] x: unknown\n[write] y: unknown\nbound=0/0\n"
        }
      ]
    },
    quiz: [
      {
        q: "full RELRO 与延迟绑定为什么不能同时成立？",
        options: [
          "full RELRO 会删除 .got.plt",
          "延迟绑定需要在首次调用时写 GOT，而 full RELRO 在启动后已把 GOT 设为只读",
          "延迟绑定只支持静态链接",
          "full RELRO 会关闭 PLT"
        ],
        answer: 1,
        explanation: "延迟绑定依赖运行期回填 .got.plt；full RELRO 在启动阶段完成解析并 mprotect 为只读，二者时间上冲突。"
      },
      {
        q: "partial RELRO 下哪块区域仍然可写？",
        options: [".got", ".got.plt", "GNU_RELRO 覆盖的页", ".dynamic"],
        answer: 1,
        explanation: "partial 只保护 .got 等区域，保留 .got.plt 可写以支持懒绑定。"
      }
    ],
    interview: [
      {
        q: "开启 full RELRO 后启动变慢，你会怎么定位与优化？",
        a: "先用 LD_DEBUG=statistics 看启动期重定位数量与耗时，再用 perf 或 strace 确认瓶颈在符号解析还是页保护。优化方向是减少依赖库数量、减少跨库符号引用、合并小库、避免在全局构造里触发大量动态调用；也可以对非关键库保留 partial。不要为了启动时间直接放弃 full RELRO，先量化收益与成本。"
      },
      {
        q: "RELRO 能阻止哪种利用，不能阻止哪种？",
        a: "它阻止通过改写 GOT 槽劫持函数调用的利用，因为运行期 GOT 已只读。它不能阻止栈溢出覆盖返回地址、不能阻止堆上的函数指针被改写、也不能阻止数据泄露或合法函数内的 ROP。RELRO 必须与 NX、Canary、CFI、ASLR 组合，才能覆盖不同的利用阶段。"
      }
    ]
  },
  {
    id: "unwind-dwarf",
    trackId: "systems",
    module: "ABI、安全与工具",
    chapter: "47 / 工具：DWARF 展开",
    title: "DWARF 展开：没有帧指针也能回溯",
    subtitle: "CFA 规则表让调试器在任意 PC 上重建栈帧。",
    difficulty: 4,
    minutes: 40,
    tags: ["DWARF", "eh_frame", "CFA", "unwind", "backtrace"],
    objectives: [
      "说清 CFA 与寄存器规则如何描述一帧的栈布局",
      "读懂 .eh_frame 中 advance、def_cfa、offset 与状态栈的作用",
      "按规则表在任意 PC 上计算 CFA 与返回地址位置"
    ],
    concepts: [
      {
        type: "p",
        text: "栈展开要回答一个问题：给定当前指令地址和寄存器状态，上一帧的栈顶在哪里，返回地址存在哪里。帧指针寄存器可以回答一部分问题，但现代编译器默认省略帧指针；于是编译器把每段代码的栈布局写成一张表，调试器与异常运行时按表重建。这张表就是 DWARF 的调用帧信息（CFI）。"
      },
      {
        type: "table",
        headers: ["节", "用途", "是否随程序加载", "典型消费者"],
        rows: [
          [".eh_frame", "异常展开与运行期回溯", "是，分配内存", "libgcc、libunwind"],
          [".debug_frame", "调试器回溯", "否，仅调试文件", "gdb、lldb"],
          [".eh_frame_hdr", "二分查找入口", "是", "展开器"],
          [".gcc_except_table", "异常捕获与清理", "是", "Itanium 异常运行时"]
        ]
      },
      {
        type: "p",
        text: "核心概念是规范帧地址（CFA）。CFA 不是某个寄存器的值，而是当前帧的栈顶基准，通常等于调用者在执行 call 之前的栈指针。每一帧的 CFA 由上一帧的寄存器计算得出，例如 rsp+8 或 rbp+16。有了 CFA，保存的返回地址、旧帧指针、被调用者保存寄存器都可以用“CFA 加偏移”描述。"
      },
      {
        type: "p",
        text: "CFI 指令不是机器指令，而是一组描述规则变化的操作。def_cfa 重新定义 CFA 的计算方式；offset 声明某个寄存器保存在 CFA 的某个偏移；advance 把当前位置推进若干字节；restore 撤销一条规则；remember_state 与 restore_state 保存和恢复整组规则。它们共同组成一张“地址区间到规则”的映射。"
      },
      {
        type: "code",
        title: "查看真实的展开表",
        code:
          "readelf --debug-dump=frames app | head -40\n" +
          "\n" +
          "# 关键行\n" +
          "# 00000000 0000000000000014 00000000 CIE\n" +
          "#   DW_CFA_def_cfa: r7 (rsp) ofs 8\n" +
          "#   DW_CFA_offset: r16 (rip) at cfa-8\n" +
          "\n" +
          "objdump --dwarf=frames app | head -40\n"
      },
      {
        type: "p",
        text: "规则表把地址切成区间：每条规则从某个位置开始生效，直到下一条规则改变它。查询某个 PC 时，展开器先定位包含该地址的 FDE，再从区间起点顺序执行 CFI 指令，直到当前位置超过 PC。因为规则通常是单调推进的，这个过程是线性的，代价很小。"
      },
      {
        type: "p",
        text: "返回地址是展开的关键输出。x86-64 调用指令会把返回地址压栈，因此初始规则通常是 CFA = rsp+8、rip 保存在 CFA-8。函数建立帧指针后，CFA 可能改为 rbp+16，旧 rbp 保存在 CFA-16。展开器据此读取返回地址，跳到调用者的指令继续下一轮。"
      },
      {
        type: "p",
        text: "异常展开与调试回溯都依赖这张表，但语义不同。异常展开是同步的：运行时沿调用链查找 catch 与清理代码，必须严格遵循 ABI 与 CFI；调试回溯是异步的：调试器可以在任意断点读取寄存器与栈。两者都要求 CFI 与真实代码一致；一旦编译器生成的表有误，异常会穿过错误的帧，回溯也会错位。"
      },
      {
        type: "callout",
        tone: "warn",
        title: "省掉帧指针不等于省掉展开信息",
        text: "-fomit-frame-pointer 只是不再把 rbp 当作帧指针，编译器仍然生成 .eh_frame。真正导致无法回溯的是剥离了 .eh_frame、用汇编手写函数却没有 CFI、或者栈被破坏。遇到回溯缺失，先确认 .eh_frame 是否存在，再检查是否有函数缺少 CFI 注解。"
      },
      {
        type: "p",
        text: "性能上，表驱动展开比帧指针链慢，但只在异常或采样时发生，正常路径没有开销。表本身会增加二进制体积，.eh_frame_hdr 用二分查找降低定位成本。对热路径而言，省略帧指针释放了一个通用寄存器，通常比保留帧指针更快；这也是发行版默认省略它的原因。"
      },
      {
        type: "p",
        text: "如果确实没有 CFI，还有一条退路：按帧指针链扫描栈。它依赖每个函数都保存 rbp 并形成链，遇到省略帧指针的函数就会断。另一种是启发式扫描栈上的返回地址，误报率高。这两种方法都不如 CFI 可靠，只适合调试器在信息缺失时的兜底。"
      },
      {
        type: "list",
        items: [
          "用 readelf --debug-dump=frames 确认目标函数存在 FDE",
          "手写汇编函数时用 .cfi_startproc 与 .cfi_endproc 标注",
          "不要把 .eh_frame 当作可随意剥离的调试信息",
          "异常频繁的代码关注表大小与查找结构，而不是正常路径开销",
          "回溯错位时先核对 CFA 规则与真实栈布局是否一致"
        ]
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么 .eh_frame 能在没有帧指针时工作"
      },
      {
        type: "p",
        text: "因为它不依赖运行期的链式结构，而是把“每个地址区间的栈布局”提前编码成表。展开器只需要当前 PC 和寄存器，就能查到 CFA 的计算方式与返回地址的保存位置，再读取内存得到上一帧。帧指针链把布局信息藏在寄存器里，省略帧指针后信息消失；CFI 把同一份信息放进了只读数据段。"
      },
      {
        type: "p",
        text: ".eh_frame 还使用了紧凑编码：地址与偏移多用有符号 LEB128，常见规则用单字节操作码表示，多个 FDE 共享 CIE 中的初始规则。这些设计让表在保持表达力的同时不至于膨胀。代价是解析器必须按字节流解码，不能像结构体数组那样直接索引；好在有 .eh_frame_hdr 提供二分查找入口。"
      }
    ],
    exercise: {
      title: "CFI 规则解释器",
      brief: "读取一段简化的调用帧信息指令与若干查询，按规则表计算指定 PC 上的 CFA、寄存器保存位置，并处理状态栈。",
      requirements: [
        "初始状态：CFA 为 rsp+8，rip 规则为 cfa-8，其余寄存器 unspecified",
        "指令包括 advance N、def_cfa R OFF、def_cfa_offset OFF、offset R OFF、restore R、same R、remember_state、restore_state",
        "指令在当前位置生效；advance 只推进位置，不改变规则；查询 PC 时应用所有位置不大于 PC 的指令",
        "remember_state 压入当前规则快照，restore_state 弹出并恢复；栈空时 restore_state 无效果",
        "输出 pc=<PC> cfa=<寄存器+偏移> <寄存器>=<cfa+N|in-register|unspecified>；偏移为 0 时只写 cfa，正偏移带加号"
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nstruct Rule {\n    std::string kind = \"unspecified\";\n    long long offset = 0;\n};\n\nstruct State {\n    std::string cfaReg = \"rsp\";\n    long long cfaOffset = 8;\n    std::map<std::string, Rule> rules;\n};\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    // TODO: 读入 CFI 指令并保存每条指令的位置\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <sstream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nenum class RuleKind { Unspecified, Same, Offset };\n\nstruct Rule {\n    RuleKind kind = RuleKind::Unspecified;\n    long long offset = 0;\n};\n\nstruct State {\n    std::string cfaReg = \"rsp\";\n    long long cfaOffset = 8;\n    std::map<std::string, Rule> rules;\n};\n\nstruct Instruction {\n    long long loc = 0;\n    std::string op;\n    std::string reg;\n    long long value = 0;\n};\n\nState initialState() {\n    State state;\n    state.rules[\"rip\"] = {RuleKind::Offset, -8};\n    return state;\n}\n\nstd::string formatCfa(const State& state) {\n    if (state.cfaOffset == 0) return state.cfaReg;\n    std::string text = state.cfaReg;\n    if (state.cfaOffset > 0) text += \"+\";\n    text += std::to_string(state.cfaOffset);\n    return text;\n}\n\nstd::string formatRule(const Rule& rule) {\n    if (rule.kind == RuleKind::Same) return \"in-register\";\n    if (rule.kind == RuleKind::Unspecified) return \"unspecified\";\n    if (rule.offset == 0) return \"cfa\";\n    std::string text = \"cfa\";\n    if (rule.offset > 0) text += \"+\";\n    text += std::to_string(rule.offset);\n    return text;\n}\n\n}  // namespace\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    std::string line;\n    std::getline(std::cin, line);\n\n    std::vector<Instruction> instructions;\n    long long loc = 0;\n    for (int i = 0; i < n; ++i) {\n        std::getline(std::cin, line);\n        std::istringstream in(line);\n        std::string op;\n        if (!(in >> op)) continue;\n        if (op == \"advance\") {\n            long long delta = 0;\n            in >> delta;\n            loc += delta;\n            continue;\n        }\n        Instruction ins;\n        ins.loc = loc;\n        ins.op = op;\n        if (op == \"def_cfa\") {\n            in >> ins.reg >> ins.value;\n        } else if (op == \"def_cfa_offset\") {\n            in >> ins.value;\n        } else if (op == \"offset\") {\n            in >> ins.reg >> ins.value;\n        } else if (op == \"restore\" || op == \"same\") {\n            in >> ins.reg;\n        }\n        instructions.push_back(ins);\n    }\n\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    for (int i = 0; i < q; ++i) {\n        long long pc = 0;\n        std::string reg;\n        std::cin >> pc >> reg;\n\n        State state = initialState();\n        std::vector<State> stack;\n        for (const auto& ins : instructions) {\n            if (ins.loc > pc) break;\n            if (ins.op == \"remember_state\") {\n                stack.push_back(state);\n            } else if (ins.op == \"restore_state\") {\n                if (!stack.empty()) {\n                    state = stack.back();\n                    stack.pop_back();\n                }\n            } else if (ins.op == \"def_cfa\") {\n                state.cfaReg = ins.reg;\n                state.cfaOffset = ins.value;\n            } else if (ins.op == \"def_cfa_offset\") {\n                state.cfaOffset = ins.value;\n            } else if (ins.op == \"offset\") {\n                state.rules[ins.reg] = {RuleKind::Offset, ins.value};\n            } else if (ins.op == \"restore\") {\n                state.rules.erase(ins.reg);\n            } else if (ins.op == \"same\") {\n                state.rules[ins.reg] = {RuleKind::Same, 0};\n            }\n        }\n\n        auto it = state.rules.find(reg);\n        const Rule rule = (it == state.rules.end()) ? Rule{} : it->second;\n        std::cout << \"pc=\" << pc << \" cfa=\" << formatCfa(state) << \" \" << reg << \"=\"\n                  << formatRule(rule) << '\\n';\n    }\n    return 0;\n}",
      hint: "先把每条非 advance 指令连同当前位置存下来，查询时从初始状态重放。remember_state 与 restore_state 也要带位置，否则状态栈会在错误的 PC 上生效。",
      success: "你已经能按表重建一帧。下一课换个方向：把编译器修饰过的符号名还原成人能读的函数签名。",
      tests: [
        {
          name: "函数序言与 CFA 切换",
          stdin: "5\nadvance 1\ndef_cfa_offset 16\noffset rbp -16\nadvance 3\ndef_cfa rbp 16\n2\n0 rsp\n4 rbp\n",
          expected: "pc=0 cfa=rsp+8 rsp=unspecified\npc=4 cfa=rbp+16 rbp=cfa-16\n"
        },
        {
          name: "same、restore 与位置推进",
          stdin: "6\noffset rbx -24\nsame r12\nadvance 2\nrestore rbx\nrestore r12\nadvance 2\n4\n0 rbx\n0 r12\n2 rbx\n4 rbx\n",
          expected: "pc=0 cfa=rsp+8 rbx=cfa-24\npc=0 cfa=rsp+8 r12=in-register\npc=2 cfa=rsp+8 rbx=unspecified\npc=4 cfa=rsp+8 rbx=unspecified\n"
        },
        {
          name: "状态栈的保存与恢复",
          stdin: "5\nremember_state\nadvance 2\noffset rbx -32\nadvance 3\nrestore_state\n3\n0 rbx\n2 rbx\n5 rbx\n",
          expected: "pc=0 cfa=rsp+8 rbx=unspecified\npc=2 cfa=rsp+8 rbx=cfa-32\npc=5 cfa=rsp+8 rbx=unspecified\n"
        },
        {
          name: "综合：多行规则与逐 PC 查询",
          stdin: "8\nadvance 1\ndef_cfa_offset 16\noffset rbp -16\noffset rbx -24\nadvance 2\nsame r12\nadvance 3\ndef_cfa rbp 16\n5\n1 rbp\n3 r12\n3 rbx\n6 rbp\n0 rip\n",
          expected: "pc=1 cfa=rsp+16 rbp=cfa-16\npc=3 cfa=rsp+16 r12=in-register\npc=3 cfa=rsp+16 rbx=cfa-24\npc=6 cfa=rbp+16 rbp=cfa-16\npc=0 cfa=rsp+8 rip=cfa-8\n"
        },
        {
          name: "综合：尾声恢复与默认规则",
          stdin: "7\nadvance 1\ndef_cfa_offset 16\noffset rbp -16\nadvance 4\ndef_cfa rsp 8\nrestore rbp\nadvance 2\n4\n0 rip\n1 rbp\n5 rbp\n7 rbp\n",
          expected: "pc=0 cfa=rsp+8 rip=cfa-8\npc=1 cfa=rsp+16 rbp=cfa-16\npc=5 cfa=rsp+8 rbp=unspecified\npc=7 cfa=rsp+8 rbp=unspecified\n"
        }
      ]
    },
    quiz: [
      {
        q: "CFA 在 DWARF 展开中表示什么？",
        options: [
          "当前函数的返回地址",
          "当前帧的规范栈顶基准，用于计算保存寄存器与返回地址的位置",
          "栈指针寄存器的固定别名",
          "异常处理器的入口地址"
        ],
        answer: 1,
        explanation: "CFA 是一个计算出来的基准地址，通常等于调用点的栈指针；各寄存器规则都以它为参照。"
      },
      {
        q: "为什么省略帧指针后仍然可以回溯？",
        options: [
          "编译器偷偷保留了 rbp",
          "操作系统保存了所有栈帧",
          ".eh_frame 提前编码了每个地址区间的 CFA 与寄存器规则",
          "调试器可以扫描整个栈并保证正确"
        ],
        answer: 2,
        explanation: "表驱动展开不依赖运行期链式结构，只需 PC 与寄存器即可查表重建上一帧。"
      }
    ],
    interview: [
      {
        q: ".eh_frame 与 .debug_frame 有什么区别，发布包该保留哪个？",
        a: ".eh_frame 参与运行期异常展开与回溯，必须随程序加载；.debug_frame 只服务调试器，通常放在独立的调试文件里。发布包应保留 .eh_frame 以保证异常与崩溃栈可用，同时把 .debug_frame 与符号一起归档，按 build-id 与线上二进制对应，需要时再用于定位。不要为了减小体积剥离 .eh_frame。"
      },
      {
        q: "手写汇编函数导致异常穿过时崩溃，怎么排查？",
        a: "先确认该函数是否有 .cfi_startproc 与 .cfi_endproc，以及是否正确描述栈调整与保存的寄存器。用 readelf --debug-dump=frames 查看对应地址是否有 FDE，再在异常路径上用 gdb 观察 CFA 是否落在合理范围。缺少 CFI 时展开器会按默认规则读取错误的返回地址，表现为跳到无效地址或无限循环。"
      }
    ]
  },
  {
    id: "symbol-demangle",
    trackId: "systems",
    module: "ABI、安全与工具",
    chapter: "48 / 工具：符号还原",
    title: "符号还原：从 _ZN3Foo3barEi 到 Foo::bar(int)",
    subtitle: "Itanium ABI 的名字修饰是一套可解析的语法，不是加密。",
    difficulty: 2,
    minutes: 30,
    tags: ["demangle", "Itanium-ABI", "symbol", "c++filt", "nm"],
    objectives: [
      "拆解 _Z 前缀、嵌套名与参数列表，手工还原简单符号",
      "读懂 i、P、R、K、N、E 等常见编码的含义",
      "在崩溃分析中正确使用 nm -C 与 c++filt，而不是手写正则"
    ],
    concepts: [
      {
        type: "p",
        text: "C++ 支持重载、命名空间与类成员，同一个名字可以对应多个函数。链接器需要一个全局唯一的名字，于是编译器把函数名、作用域与参数类型一起编码成修饰名（mangled name）。Linux 与多数 Unix 系统使用 Itanium C++ ABI 的规则；Windows 使用另一套。修饰不是加密，而是一套有明确文法的前缀编码。"
      },
      {
        type: "p",
        text: "Itanium 修饰名以 _Z 开头，后面是名字与参数类型。最简形式是长度加字符的名字，例如 _Z3addii 表示 add(int, int)：3add 是名字，i 是第一个参数，i 是第二个参数。名字长度前缀让解析器不必依赖分隔符，也允许名字里出现任意字符。返回值不参与修饰，因为重载决议不依赖返回类型。"
      },
      {
        type: "table",
        headers: ["编码", "含义", "示例"],
        rows: [
          ["3foo", "长度为 3 的名字 foo", "_Z3foov 表示 foo()"],
          ["i / l / d", "int / long / double", "_Z3addii 表示 add(int, int)"],
          ["c / b / f", "char / bool / float", "_Z4takec 表示 take(char)"],
          ["P / R", "指针 / 引用", "PKc 表示 const char*"],
          ["K", "const 限定", "_ZNK3Foo3getEv 中的 K"],
          ["N ... E", "嵌套名", "_ZN3Foo3barEi 表示 Foo::bar(int)"],
          ["v", "无参数", "_Z3foov 表示 foo()"]
        ]
      },
      {
        type: "p",
        text: "嵌套名用 N 开头、E 结尾，中间是若干个长度加字符的组件，组件之间用 :: 连接。_ZN3Foo3barEi 中，N 表示进入嵌套，3Foo 是类，3bar 是成员，E 结束嵌套，i 是参数。嵌套可以有多层，例如 _ZN2ns3Foo3barEv 表示 ns::Foo::bar()。解析时要按长度读取，不能按点号或大写字母切分。"
      },
      {
        type: "p",
        text: "函数与变量靠结尾区分。名字后面直接跟参数类型的是函数；名字读完就到字符串末尾的是变量。_ZN3Foo5valueE 表示变量 Foo::value，没有参数列表；_ZN3Foo3barEi 表示函数 Foo::bar(int)。同一个名字加上不同参数会得到不同的修饰名，这正是重载的实现方式。"
      },
      {
        type: "p",
        text: "const 成员函数的限定出现在嵌套名的开头：_ZNK3Foo3getEv 中，N 之后、组件之前的 K 表示这是一个 const 成员函数。还原时应输出 Foo::get() const。K 也可以出现在参数类型前表示 const 限定，例如 PKc 是 pointer to const char。两处 K 的位置不同，语义也不同，解析器必须按上下文区分。"
      },
      {
        type: "code",
        title: "不要手写解析器，先用现成工具",
        code:
          "nm -C app | grep Engine\n" +
          "c++filt _ZN3Foo3barEi\n" +
          "readelf -sW app | c++filt | grep FUNC\n" +
          "\n" +
          "# 代码里也可以调用 ABI 函数\n" +
          "#include <cxxabi.h>\n" +
          "char* name = abi::__cxa_demangle(mangled, nullptr, nullptr, &status);\n" +
          "std::free(name);\n"
      },
      {
        type: "p",
        text: "MSVC 的修饰名以 ? 开头，例如 ?bar@Foo@@QEAAHXZ，规则与 Itanium 完全不同。跨平台日志里混用两种符号会让排查更困难；构建时统一工具链、在符号化服务里按目标平台选择解析器，比试图写一个通用正则可靠得多。本文只讨论 Itanium 规则。"
      },
      {
        type: "callout",
        tone: "tip",
        title: "还原失败时先怀疑输入，而不是解析器",
        text: "常见的无效输入包括：缺少 _Z 前缀、长度数字与实际字符数不符、嵌套没有 E 结尾、参数编码未知。先用 c++filt 验证原始符号是否合法；如果 c++filt 也还原不了，问题在符号本身或工具链版本，而不是你的正则。"
      },
      {
        type: "p",
        text: "模板与 lambda 会让符号变得很长。模板实参、闭包类型、默认参数都会被编码进名字，导致符号长达数百字符。它们仍然遵循同一套文法，只是嵌套更深。二进制体积与符号表大小会因此膨胀；发布时用 strip 去掉 .symtab，但保留 .dynsym 中必要的导出符号。"
      },
      {
        type: "p",
        text: "在崩溃分析里，符号还原是链路的一环：地址先经 addr2line 或符号化服务映射到函数，再还原修饰名，最后结合偏移与内联信息定位源码。缺少调试信息时，至少可以用动态符号表还原导出函数；被内联的函数不会出现在栈里，需要依赖 DWARF 的内联记录。理解修饰规则，能帮你判断一个名字是函数、变量还是编译器生成的辅助符号。"
      },
      {
        type: "list",
        items: [
          "优先用 c++filt、nm -C 或 __cxa_demangle，不要用正则解析",
          "手工分析时先确认 _Z 前缀与长度前缀是否一致",
          "嵌套名从 N 读到 E，const 成员函数的 K 在 N 之后",
          "返回值不参与修饰，重载只由名字与参数决定",
          "发布包剥离 .symtab，但保留必要的动态符号与调试文件"
        ]
      }
    ],
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么返回值不参与名字修饰"
      },
      {
        type: "p",
        text: "因为 C++ 的重载决议只看函数名与参数类型，调用表达式在编译期已经确定了参数列表，返回类型由声明决定。如果返回值参与修饰，那么仅返回类型不同的两个函数会成为不同符号，但语言层面并不允许这样的重载，链接器也无法根据调用点选择。把它排除在外，既符合语言规则，也避免了无意义的符号膨胀。"
      },
      {
        type: "p",
        text: "代价是模板与转换运算符的某些场景需要额外编码，例如转换函数的目标类型必须出现在名字里。这也是为什么 operator int 与 operator double 的修饰名不同。理解这一点，就能明白为什么有些符号看起来包含了返回类型的信息，而普通函数没有。"
      }
    ],
    exercise: {
      title: "迷你 Itanium 符号还原器",
      brief: "读取若干修饰名，按简化的 Itanium 文法解析嵌套名、参数类型与 const 限定，输出可读签名；非法输入统一输出 invalid。",
      requirements: [
        "读取 n 与 n 个符号，每个符号输出一行；必须以 _Z 开头，否则输出 invalid",
        "嵌套名以 N 开始、E 结束，组件为长度数字加对应数量的字符；组件之间用 :: 连接",
        "类型支持 i、l、d、c、b、f、j、v、P、R、K；P 在类型后加星号，R 加引用号，K 在类型前加 const 空格",
        "名字后直接结束表示变量，只输出名字；只有一个 v 参数表示无参函数，输出空括号",
        "N 后紧跟 K 表示 const 成员函数，在参数列表后追加 const；任何长度越界、缺少 E 或未知编码都输出 invalid"
      ],
      starter: "#include <iostream>\n#include <string>\n\nstruct Parser {\n    const std::string& text;\n    std::size_t pos = 0;\n    bool ok = true;\n};\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    // TODO: 解析 _Z 前缀、嵌套名与参数列表\n    return 0;\n}",
      solution: "#include <cctype>\n#include <iostream>\n#include <string>\n#include <vector>\n\nnamespace {\n\nstruct Parser {\n    const std::string& text;\n    std::size_t pos = 0;\n    bool ok = true;\n\n    void fail() { ok = false; }\n\n    bool atEnd() const { return pos >= text.size(); }\n\n    char peek() const { return atEnd() ? '\\0' : text[pos]; }\n\n    std::string sourceName() {\n        if (atEnd() || !std::isdigit(static_cast<unsigned char>(text[pos]))) {\n            fail();\n            return {};\n        }\n        std::size_t length = 0;\n        while (!atEnd() && std::isdigit(static_cast<unsigned char>(text[pos]))) {\n            length = length * 10 + static_cast<std::size_t>(text[pos] - '0');\n            ++pos;\n        }\n        if (length == 0 || pos + length > text.size()) {\n            fail();\n            return {};\n        }\n        std::string name = text.substr(pos, length);\n        pos += length;\n        return name;\n    }\n\n    std::string type() {\n        if (atEnd()) {\n            fail();\n            return {};\n        }\n        const char c = text[pos];\n        if (c == 'P') {\n            ++pos;\n            return type() + \"*\";\n        }\n        if (c == 'R') {\n            ++pos;\n            return type() + \"&\";\n        }\n        if (c == 'K') {\n            ++pos;\n            return \"const \" + type();\n        }\n        if (c == 'i') { ++pos; return \"int\"; }\n        if (c == 'l') { ++pos; return \"long\"; }\n        if (c == 'd') { ++pos; return \"double\"; }\n        if (c == 'c') { ++pos; return \"char\"; }\n        if (c == 'b') { ++pos; return \"bool\"; }\n        if (c == 'f') { ++pos; return \"float\"; }\n        if (c == 'j') { ++pos; return \"unsigned int\"; }\n        if (c == 'v') { ++pos; return \"void\"; }\n        if (std::isdigit(static_cast<unsigned char>(c))) {\n            std::string name = sourceName();\n            return name;\n        }\n        fail();\n        return {};\n    }\n};\n\nstd::string demangle(const std::string& symbol) {\n    if (symbol.size() < 3 || symbol[0] != '_' || symbol[1] != 'Z') return \"invalid\";\n\n    Parser parser{symbol};\n    parser.pos = 2;\n    bool isConst = false;\n    std::vector<std::string> parts;\n\n    if (parser.peek() == 'N') {\n        ++parser.pos;\n        if (parser.peek() == 'K') {\n            isConst = true;\n            ++parser.pos;\n        }\n        while (parser.peek() != 'E') {\n            if (parser.atEnd()) return \"invalid\";\n            std::string part = parser.sourceName();\n            if (!parser.ok || part.empty()) return \"invalid\";\n            parts.push_back(part);\n        }\n        if (parts.empty()) return \"invalid\";\n        ++parser.pos;\n    } else {\n        std::string part = parser.sourceName();\n        if (!parser.ok || part.empty()) return \"invalid\";\n        parts.push_back(part);\n    }\n\n    std::string name;\n    for (std::size_t i = 0; i < parts.size(); ++i) {\n        if (i) name += \"::\";\n        name += parts[i];\n    }\n\n    if (parser.atEnd()) {\n        if (isConst) return \"invalid\";\n        return name;\n    }\n\n    std::vector<std::string> params;\n    if (parser.peek() == 'v' && parser.pos + 1 == symbol.size()) {\n        ++parser.pos;\n    } else {\n        while (!parser.atEnd()) {\n            std::string param = parser.type();\n            if (!parser.ok) return \"invalid\";\n            if (param == \"void\") return \"invalid\";\n            params.push_back(param);\n        }\n    }\n\n    std::string result = name + \"(\";\n    for (std::size_t i = 0; i < params.size(); ++i) {\n        if (i) result += \", \";\n        result += params[i];\n    }\n    result += \")\";\n    if (isConst) result += \" const\";\n    return result;\n}\n\n}  // namespace\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    for (int i = 0; i < n; ++i) {\n        std::string symbol;\n        std::cin >> symbol;\n        std::cout << demangle(symbol) << '\\n';\n    }\n    return 0;\n}",
      hint: "先解析名字部分：遇到 N 就循环读组件直到 E，否则读单个组件。名字结束后判断是否到末尾；剩下的字符按类型递归解析，P、R、K 都是前缀。成员函数的 K 只在 N 之后识别，不要和参数里的 K 混在一起。",
      success: "你已经能把修饰名还原成签名。把这一课与符号表、调试信息、栈展开串起来，就是一条完整的线上崩溃定位链路。",
      tests: [
        {
          name: "基础函数与无参函数",
          stdin: "3\n_Z3addii\n_Z3foov\n_Z4noopv\n",
          expected: "add(int, int)\nfoo()\nnoop()\n"
        },
        {
          name: "嵌套名与 const 成员",
          stdin: "3\n_ZN3Foo3barEi\n_ZNK3Foo3getEv\n_ZN2ns4funcEv\n",
          expected: "Foo::bar(int)\nFoo::get() const\nns::func()\n"
        },
        {
          name: "指针、引用与 const 参数",
          stdin: "4\n_Z3incRi\n_Z5storePPc\n_Z4takePKd\n_Z3setPKc\n",
          expected: "inc(int&)\nstore(char**)\ntake(const double*)\nset(const char*)\n"
        },
        {
          name: "综合：多参数混合与变量符号",
          stdin: "5\n_ZN2ns5mergeEPKcRi\n_Z3mixidPKcb\n_Z6matrixii\n_Z3getPKc\n_ZNK4Node4sizeEv\n",
          expected: "ns::merge(const char*, int&)\nmix(int, double, const char*, bool)\nmatrix(int, int)\nget(const char*)\nNode::size() const\n"
        },
        {
          name: "综合：合法变量与多类非法编码",
          stdin: "6\n_Z\n_Z0foo\n_Z3fooQ\n_ZN3Foo3bar\n_Z3fooE\n_ZN3FooE\n",
          expected: "invalid\ninvalid\ninvalid\ninvalid\ninvalid\nFoo\n"
        }
      ]
    },
    quiz: [
      {
        q: "_ZN3Foo3barEi 还原后是什么？",
        options: ["Foo::bar(int)", "bar(Foo, int)", "Foo::bar()", "Foo(int, bar)"],
        answer: 0,
        explanation: "N 开始嵌套，3Foo 与 3bar 是两个组件，E 结束嵌套，i 表示一个 int 参数。"
      },
      {
        q: "在崩溃分析中，为什么不应该用正则手写符号还原？",
        options: [
          "正则无法匹配下划线",
          "修饰文法包含嵌套、长度前缀与上下文相关规则，正则容易漏掉边界情况",
          "c++filt 只能处理变量",
          "正则运行太慢"
        ],
        answer: 1,
        explanation: "修饰名是有文法的嵌套编码，长度前缀与状态相关；应使用 c++filt 或 __cxa_demangle 这类成熟实现。"
      }
    ],
    interview: [
      {
        q: "nm 与 nm -C 的区别是什么，什么时候必须用后者？",
        a: "nm 直接输出符号表中的修饰名，nm -C 在输出前调用还原器显示可读签名。阅读模板、重载或命名空间内的符号时必须用 -C，否则同名函数无法区分；但排查链接错误时反而要看修饰名，因为链接器报的 undefined reference 使用修饰名，两者需要对照。"
      },
      {
        q: "为什么发布包剥离符号后，崩溃栈仍然可能可用？",
        a: "动态符号表 .dynsym 不能剥离，否则动态链接无法工作，所以导出函数仍能还原；同时 .eh_frame 保留，栈展开仍能进行。缺少的是 .symtab 与调试信息，导致内部函数与行号缺失。正确做法是把未剥离的调试文件按 build-id 归档，线上只保留必要符号，崩溃时再用归档文件做离线符号化。"
      }
    ]
  }
];
