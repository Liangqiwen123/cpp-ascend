// Native Lab · 系统篇扩建 D 卷：链接与加载
// 六节实验课：LD_PRELOAD、dlopen、动态 TLS、辅助向量、vDSO、延迟绑定。
// 与 systems.js 共用同一套 schema：concepts / deepDive 只使用
// p / h / code / callout / table / list / pipeline 七种块。
// 所有练习均为纯 C++20、确定性 stdin/stdout，仅依赖标准库。

export const SYSTEMS_LAB_PLUS2_D_LESSONS = [
  {
    id: "preload",
    trackId: "systems",
    module: "链接与加载",
    order: 0,
    chapter: "L09 / 预加载与插入",
    title: "LD_PRELOAD 与符号插入：谁先定义，谁赢",
    subtitle: "全局符号作用域是一条按加载顺序排的链，预加载只是把队伍往前挪。",
    difficulty: 3,
    minutes: 30,
    tags: ["LD_PRELOAD", "符号插入", "RTLD_NEXT", "visibility", "动态链接"],
    objectives: [
      "说清全局符号作用域的搜索顺序，以及预加载对象插入的位置",
      "解释为什么主程序自己定义的符号不会被 LD_PRELOAD 覆盖",
      "用 dlsym(RTLD_NEXT) 写出可组合的包装器，并识别无法插入的调用",
    ],
    concepts: [
      {
        type: "p",
        text: "动态链接器在进程启动时把可执行文件和一组共享对象组织成全局作用域。查找一个未定义符号时，它按这个作用域的顺序逐个对象查动态符号表，第一个匹配的定义获胜，后面的定义被遮蔽。LD_PRELOAD 并没有新增一条解析规则，它只是在 DT_NEEDED 列出的依赖之前插入若干对象，改变了扫描顺序。",
      },
      {
        type: "p",
        text: "顺序里最关键的一点是可执行文件排在最前。即使预加载库里也定义了 strong 的 malloc，只要主程序自己定义了同名符号，全局查找仍然先命中主程序。这解释了一个常见困惑：把函数写进主程序可以覆盖 libc，而用 LD_PRELOAD 反而覆盖不了主程序里的定义。真正能被预加载劫持的，是主程序没有定义、由共享库提供的符号。",
      },
      {
        type: "p",
        text: "作用域和可见性是两件事。RTLD_LOCAL 打开的对象只服务自己的依赖树，不进入全局链；符号的 hidden 可见性则让它根本不进动态符号表。预加载对象默认按全局方式加入，因此它能被后续加载的库解析到，也能被主程序解析到。反过来说，一个库把自己锁死在局部作用域里，预加载再早也不会影响它内部的绑定。",
      },
      {
        type: "table",
        headers: ["手段", "生效范围", "常见失效原因"],
        rows: [
          ["LD_PRELOAD", "全局链首，先于依赖", "主程序自定符号、secure-execution、静态链接"],
          ["dlopen 加 RTLD_GLOBAL", "运行期加入全局链", "只影响之后的解析，已绑定的调用不回退"],
          ["-Wl,-Bsymbolic", "库内引用就地绑定", "预加载层永远看不到这些调用"],
          ["protected 可见性", "库内引用不走 PLT", "插入只能截到外部调用"],
          ["静态链接或 LTO 内部化", "调用点直接绑定", "根本没有动态符号可查"],
          ["直接 syscall 或 vDSO", "绕过 libc 包装", "hook 库函数无法观测"],
        ],
      },
      {
        type: "code",
        title: "一个不会递归的 malloc 包装器",
        code: "static void* (*real_malloc)(std::size_t) = nullptr;\nstatic unsigned char bootstrap[1 << 16];\nstatic std::size_t bootstrap_used = 0;\n\nvoid* malloc(std::size_t size) {\n    if (!real_malloc) {\n        // 解析阶段自己也可能需要内存，先用静态缓冲区顶着\n        real_malloc = reinterpret_cast<void* (*)(std::size_t)>(\n            dlsym(RTLD_NEXT, \"malloc\"));\n        if (!real_malloc) {\n            void* p = bootstrap + bootstrap_used;\n            bootstrap_used += (size + 15) & ~std::size_t(15);\n            return p;\n        }\n    }\n    return real_malloc(size);\n}",
      },
      {
        type: "callout",
        tone: "warn",
        title: "在拦截器里调用 dlsym 或 printf 会递归",
        text: "dlsym 自身在首次解析时可能分配内存，printf 可能分配缓冲区；如果它们内部又调用 malloc，就会回到你的拦截器，形成递归甚至死锁。稳妥做法是用静态缓冲区做引导分配，把日志推迟到确认完成解析之后，并避免在拦截器里做任何可能加锁的事。",
      },
      {
        type: "p",
        text: "RTLD_NEXT 的语义是「从调用者所在对象之后继续找」，它是包装器能继续调用原实现的唯一干净方式。但 dlsym(RTLD_NEXT, ...) 依赖调用者的返回地址来定位自己，在构造函数里、或者被内联到别的对象里时，可能定位到错误的起点。工程上的做法是把解析推迟到第一次真实调用，并用 std::once_flag 保证只解析一次。",
      },
      {
        type: "p",
        text: "符号版本是另一道墙。glibc 给 memcpy 之类的符号打了版本，引用方要求的是 memcpy@GLIBC_2.14。预加载库如果只提供无版本定义，解析器可能仍然选择 libc 的默认版本；要让插入生效，必须用 .symver 提供匹配版本，或者用 dlvsym 查特定版本。跨发行版做插入时，版本不匹配通常表现为「代码明明加载了，行为却没变」。",
      },
      {
        type: "p",
        text: "secure-execution 模式是内核与加载器共同维护的安全边界。setuid、setgid 或带 capabilities 的程序启动时，辅助向量里的 AT_SECURE 非零，glibc 会忽略 LD_PRELOAD、LD_LIBRARY_PATH、LD_AUDIT，并且只从系统目录加载库。这不是配置问题，而是设计；绕过它需要改文件权限或使用调试器附加，而不是调整环境变量。",
      },
      {
        type: "p",
        text: "即使符号被成功插入，也不代表所有调用都会经过你。库内部对同库函数的调用，如果编译器把它绑定成本地调用（-Bsymbolic、protected 或 hidden 可见性、静态链接、LTO 内部化），就不会经过 PLT，预加载层看不到；直接发起系统调用或走 vDSO 的路径更是在 libc 之外。分析插入失效时，先判断调用点是「外部引用」还是「本地绑定」。",
      },
      {
        type: "p",
        text: "观测加载顺序最直接的工具是 LD_DEBUG。LD_DEBUG=libs 打印每个对象的加载与初始化，bindings 打印符号绑定，symbols 打印查找过程，statistics 给出重定位耗时。它们输出到 stderr，量很大，通常配合 grep 使用。生产环境不适合长期开启，更稳的方案是 LD_AUDIT 或基于 uprobe 的采样。",
      },
      {
        type: "p",
        text: "Android 的 bionic 链接器与 glibc 的规则不同：它按 namespace 隔离系统库与应用库，普通应用进程不能靠 LD_PRELOAD 往 zygote 里塞库，平台库的符号默认也不可见。做跨端插桩时，要先确认目标平台的加载器语义，再把「预加载」当成一个可移植性很差的技巧，而不是通用方案。",
      },
    ],
    exercise: {
      title: "符号插入裁决器",
      brief: "按加载顺序模拟全局符号查找：预加载对象、全局对象、局部对象混在一起，判断每个查询最终落到哪个对象，并统计预加载命中的次数。",
      requirements: [
        "第一行读取对象数 n，随后 n 行：name scope k sym1 ... symk",
        "scope 为 G 表示全局，L 表示局部（不参与外部查找），P 表示预加载",
        "读取查询数 q，随后 q 行，每行一个查询：sym 或 sym@obj",
        "sym 从链首扫描 G 与 P 对象，返回第一个导出该符号的对象",
        "sym@obj 只扫描 obj 之后的对象，obj 不存在时输出 unknown",
        "输出 sym -> 对象 或 sym@对象 -> 对象；没有定义时输出 none",
        "最后输出 preload= 解析到 P 对象的查询数",
      ],
      starter: "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Object {\n    std::string name;\n    char scope = 'G';\n    std::vector<std::string> symbols;\n};\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    std::vector<Object> objects(static_cast<std::size_t>(n));\n    for (int i = 0; i < n; ++i) {\n        Object& obj = objects[static_cast<std::size_t>(i)];\n        int k = 0;\n        std::cin >> obj.name >> obj.scope >> k;\n        obj.symbols.resize(static_cast<std::size_t>(k));\n        for (int j = 0; j < k; ++j) std::cin >> obj.symbols[static_cast<std::size_t>(j)];\n    }\n\n    int q = 0;\n    std::cin >> q;\n    for (int i = 0; i < q; ++i) {\n        std::string query;\n        std::cin >> query;\n        // TODO: 拆出 @ 之后的起点，按 scope 过滤，顺序扫描第一个定义。\n        std::cout << query << \" -> none\\n\";\n    }\n\n    // TODO: 输出 preload= 统计。\n    std::cout << \"preload=0\\n\";\n    return 0;\n}\n",
      solution: "#include <iostream>\n#include <string>\n#include <vector>\n\nstruct Object {\n    std::string name;\n    char scope = 'G';\n    std::vector<std::string> symbols;\n};\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    std::vector<Object> objects(static_cast<std::size_t>(n));\n    for (int i = 0; i < n; ++i) {\n        Object& obj = objects[static_cast<std::size_t>(i)];\n        int k = 0;\n        std::cin >> obj.name >> obj.scope >> k;\n        obj.symbols.resize(static_cast<std::size_t>(k));\n        for (int j = 0; j < k; ++j) std::cin >> obj.symbols[static_cast<std::size_t>(j)];\n    }\n\n    int q = 0;\n    std::cin >> q;\n    int preloaded = 0;\n\n    for (int i = 0; i < q; ++i) {\n        std::string query;\n        std::cin >> query;\n        std::string sym = query;\n        std::string after;\n        bool hasAfter = false;\n        const std::size_t at = query.find('@');\n        if (at != std::string::npos) {\n            sym = query.substr(0, at);\n            after = query.substr(at + 1);\n            hasAfter = true;\n        }\n\n        bool unknown = false;\n        std::size_t start = 0;\n        if (hasAfter) {\n            bool foundAfter = false;\n            for (std::size_t idx = 0; idx < objects.size(); ++idx) {\n                if (objects[idx].name == after) {\n                    start = idx + 1;\n                    foundAfter = true;\n                    break;\n                }\n            }\n            unknown = !foundAfter;\n        }\n\n        std::string winner;\n        int winnerIndex = -1;\n        if (!unknown) {\n            for (std::size_t idx = start; idx < objects.size(); ++idx) {\n                const Object& obj = objects[idx];\n                if (obj.scope != 'G' && obj.scope != 'P') continue;\n                for (const std::string& s : obj.symbols) {\n                    if (s == sym) {\n                        winner = obj.name;\n                        winnerIndex = static_cast<int>(idx);\n                        break;\n                    }\n                }\n                if (winnerIndex >= 0) break;\n            }\n        }\n\n        if (hasAfter) {\n            std::cout << sym << '@' << after << \" -> \";\n        } else {\n            std::cout << sym << \" -> \";\n        }\n        if (unknown) {\n            std::cout << \"unknown\\n\";\n        } else if (winnerIndex < 0) {\n            std::cout << \"none\\n\";\n        } else {\n            std::cout << winner << '\\n';\n            if (objects[static_cast<std::size_t>(winnerIndex)].scope == 'P') ++preloaded;\n        }\n    }\n\n    std::cout << \"preload=\" << preloaded << '\\n';\n    return 0;\n}\n",
      hint: "先拆 @，再决定起点：全局查询从 0 开始，RTLD_NEXT 查询从目标对象的下标加一开始。过滤条件只允许 G 与 P，L 对象永远不是候选。预加载计数按胜出对象的 scope 判断，与查询形式无关。",
      success: "你已经能手工推演一次符号插入。下一课把镜头拉远：dlopen 一族如何管理句柄、依赖与卸载。",
      tests: [
        {
          name: "基本插入",
          stdin: "3\napp G 1 main\nlibhook P 2 malloc free\nlibc G 2 malloc open\n4\nmalloc\nopen\nfree\nwrite\n",
          expected: "malloc -> libhook\nopen -> libc\nfree -> libhook\nwrite -> none\npreload=2\n",
        },
        {
          name: "可执行文件优先",
          stdin: "2\napp G 1 malloc\nlibhook P 1 malloc\n2\nmalloc\nmalloc@app\n",
          expected: "malloc -> app\nmalloc@app -> libhook\npreload=1\n",
        },
        {
          name: "LOCAL 对象不可见",
          stdin: "3\napp G 0\nliba G 1 foo\nlibb L 1 foo\n2\nfoo\nfoo@libb\n",
          expected: "foo -> liba\nfoo@libb -> none\npreload=0\n",
        },
        {
          name: "综合：预加载、局部作用域与逐级回退",
          stdin: "4\napp G 1 open\nlibpre P 2 open read\nlibssl G 2 read write\nplugin L 1 open\n6\nopen\nread\nwrite@libpre\nopen@plugin\nclose\nread@app\n",
          expected: "open -> app\nread -> libpre\nwrite@libpre -> libssl\nopen@plugin -> none\nclose -> none\nread@app -> libpre\npreload=2\n",
        },
        {
          name: "综合：同符号三层定义与未知起点",
          stdin: "4\napp G 0\nl1 G 1 sym\nl2 G 1 sym\nl3 G 1 sym\n4\nsym\nsym@l1\nsym@l3\nsym@nope\n",
          expected: "sym -> l1\nsym@l1 -> l2\nsym@l3 -> none\nsym@nope -> unknown\npreload=0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "为什么你的 malloc 统计少了一半",
      },
      {
        type: "p",
        text: "最常见的解释是「有些分配不经过 malloc」。C++ 的 operator new 默认调用 malloc，但如果程序替换了 operator new，或者用了 tcmalloc、jemalloc 这类自带分配器的库，调用路径会绕开你的包装。glibc 内部还有 __libc_malloc 之类的别名与直接走 arena 的路径，stdio 缓冲区、dlopen 的元数据、线程栈的缓存都可能不经过公开符号。静态链接进来的 libc 更彻底：根本没有动态符号给你插。",
      },
      {
        type: "table",
        headers: ["现象", "先查什么", "命令"],
        rows: [
          ["统计量明显偏小", "调用是否经过 PLT", "LD_DEBUG=bindings 看 malloc 绑定到谁"],
          ["启动即崩", "解析期递归", "在拦截器入口加静态计数器并写 stderr"],
          ["只有部分线程缺失", "线程是否绕过包装", "perf probe 挂在目标函数上对照"],
          ["free 时崩溃", "分配与释放实现不配对", "在 free 里打印返回地址，确认来源"],
        ],
      },
    ],
    quiz: [
      {
        q: "主程序自己定义了 malloc，同时 LD_PRELOAD 的库里也定义了 malloc，进程里对 malloc 的调用会落到哪里？",
        options: ["预加载库的实现", "主程序的实现", "两者随机", "libc 的实现"],
        answer: 1,
        explanation: "全局作用域从可执行文件开始扫描，预加载对象只是插在依赖之前。主程序的强定义先被找到，预加载库里的同名符号被遮蔽。想覆盖主程序的定义，只能改主程序或使用符号绑定层面的手段。",
      },
      {
        q: "关于 dlsym(RTLD_NEXT, ...)，哪项描述正确？",
        options: ["总是从全局链第一个对象开始查找", "从调用者所在对象之后继续查找", "只在当前对象的局部作用域里查找", "返回全局链里最后一个同名定义"],
        answer: 1,
        explanation: "RTLD_NEXT 依赖调用者的返回地址定位当前对象，然后向后继续搜索。它让包装器可以调用被遮蔽的原实现；但在构造函数或内联场景里定位可能不准，所以通常推迟到首次真实调用再解析。",
      },
    ],
    interview: [
      {
        q: "让你设计一个跨进程的 malloc 统计方案，LD_PRELOAD 有哪些坑？你会怎么验证它真的生效？",
        a: "坑集中在四类。第一是覆盖范围：主程序自定义的符号、静态链接、-Bsymbolic 或 hidden 可见性、直接 mmap 或 brk 的分配都不经过预加载层；C++ 的 operator new 被替换后也绕开 malloc。第二是递归与死锁：dlsym 与 printf 自身可能分配，拦截器里调用它们会回到自己，必须用静态缓冲区引导并延迟日志。第三是配对：只插 malloc 不插 free、realloc、calloc，堆记账会错；自己返回的指针还要能被 free 识别。第四是安全边界：setuid 或带 capabilities 的程序在 secure-execution 下直接忽略 LD_PRELOAD。验证时先让拦截器在首次调用打印一行到 stderr，确认符号确实被插入；再用 LD_DEBUG=bindings 看绑定目标，用 nm -D 确认符号在动态表里，最后用一个已知大小的分配对照统计值。如果统计仍然偏小，改用 perf probe 或 heaptrack 做交叉验证。",
      },
      {
        q: "为什么 setuid 程序里 LD_PRELOAD 不生效？如果必须在受控环境里注入，你会怎么做？",
        a: "内核在执行 setuid、setgid 或带 capabilities 的程序时会把辅助向量里的 AT_SECURE 置为非零。glibc 的加载器看到这个标志后进入 secure-execution 模式，忽略 LD_PRELOAD、LD_LIBRARY_PATH、LD_AUDIT 等环境变量，并且只从系统目录加载依赖，避免低权限用户通过环境变量把代码塞进高权限进程。要在受控环境里注入，正规做法是改文件权限或使用调试器附加，而不是和环境变量较劲：把目标改成普通可执行文件，用 ptrace 附加后注入；或者构建一个自带包装的测试副本，在受控 namespace 里运行。生产环境更安全的方向是用 eBPF uprobe 做观测，它不需要修改进程的加载行为，也不受 AT_SECURE 影响。",
      },
    ],
  },
  {
    id: "dlopen",
    trackId: "systems",
    module: "链接与加载",
    order: 0,
    chapter: "L10 / 运行时加载",
    title: "dlopen 与 dlclose：句柄、依赖与引用计数",
    subtitle: "句柄不是文件名，卸载也不是关灯：依赖边还牵着引用计数。",
    difficulty: 3,
    minutes: 32,
    tags: ["dlopen", "dlclose", "引用计数", "NODELETE", "插件系统"],
    objectives: [
      "说清 dlopen 的句柄语义、依赖加载顺序与 RTLD_LAZY 和 RTLD_NOW 的差别",
      "推导一次 dlclose 之后哪些模块会被真正卸载",
      "解释 NODELETE、依赖边与 unique 符号如何让 dlclose 失效",
    ],
    concepts: [
      {
        type: "p",
        text: "dlopen 返回的句柄本质上是加载器内部的 link map 指针，不是文件描述符，也不是路径字符串。同一个已加载对象再次 dlopen，加载器会复用已有的映射并把引用计数加一，加载器按名字与已加载对象匹配，名字解析到同一份文件时通常复用已有的映射；不同路径是否会被去重，取决于加载器实现与版本。判断「是不是同一个对象」看的是加载器登记的身份，而不是你手里的字符串。",
      },
      {
        type: "p",
        text: "加载依赖是深度优先的后序过程：先递归加载 DT_NEEDED 里的每个依赖，再完成当前对象的映射与重定位，所以构造函数从最底层开始执行，最后才是你要打开的那个库。dlopen 只有在所有依赖都成功之后才返回有效句柄，中途失败会返回空指针，并通过 dlerror 给出一条人类可读的原因。",
      },
      {
        type: "p",
        text: "RTLD_LAZY 只把函数符号的解析推迟到第一次调用，数据符号的 GLOB_DAT 重定位、ifunc 的选择以及 TLS 相关的准备仍然在加载期完成。RTLD_NOW 则在 dlopen 返回前解析所有函数符号，代价是启动更慢，好处是缺符号会立刻暴露，而不是在某个深夜的首次调用时崩溃。生产环境里新插件上线，通常先用 NOW 做一次冒烟加载。",
      },
      {
        type: "p",
        text: "RTLD_GLOBAL 会把对象放进全局作用域，之后加载的对象可以用它解析符号，已经在运行、尚未解析的调用也可能命中它；RTLD_LOCAL 只让对象进入自己的依赖树，不污染全局。默认是 LOCAL，这让两个插件可以各自携带不同版本的同名库而互不干扰。把插件提升为 GLOBAL 必须非常谨慎，符号冲突往往在很久之后才以奇怪的方式暴露。",
      },
      {
        type: "code",
        title: "标准用法与错误处理",
        code: "void* handle = dlopen(\"./libplugin.so\", RTLD_NOW | RTLD_LOCAL);\nif (!handle) {\n    std::fprintf(stderr, \"dlopen failed: %s\\n\", dlerror());\n    return false;\n}\n\ndlerror();  // 清空旧错误\nauto create = reinterpret_cast<Plugin* (*)()>(\n    dlsym(handle, \"plugin_create\"));\nconst char* error = dlerror();\nif (error) {\n    std::fprintf(stderr, \"dlsym failed: %s\\n\", error);\n    dlclose(handle);\n    return false;\n}\n\n// 卸载前必须确保没有线程还在调用插件里的代码\ndlclose(handle);",
      },
      {
        type: "p",
        text: "引用计数不等于 dlopen 的次数。一个已加载对象被其他对象依赖时，依赖边本身会阻止它被卸载；RTLD_NODELETE、ELF 里的 DF_1_NODELETE 标记、以及 STB_GNU_UNIQUE 符号都会让 dlclose 只减计数而不解除映射。glibc 还倾向于保留一部分已加载对象的结构，以便后续重新打开更快。看到「dlclose 之后内存没降」时，先把这些因素逐一排除，再怀疑泄漏。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "dlclose 之后函数指针就是悬垂指针",
        text: "如果还有线程持有插件导出的函数指针，卸载后调用它会跳进已解除映射的地址，表现为 SIGSEGV 或更难查的随机崩溃。插件系统要么不做卸载，要么在卸载前通过外部同步确认所有调用都已退出，并用引用计数把「正在调用」也纳入生命周期。",
      },
      {
        type: "table",
        headers: ["标志组合", "语义", "典型用途"],
        rows: [
          ["RTLD_LAZY | RTLD_LOCAL", "默认，函数延迟绑定，不进全局链", "普通插件加载"],
          ["RTLD_NOW | RTLD_LOCAL", "加载期解析全部函数符号", "上线前冒烟、尽早暴露缺符号"],
          ["RTLD_GLOBAL", "加入全局作用域", "框架库给后续插件共享符号"],
          ["RTLD_NODELETE", "计数归零也不解除映射", "常驻的基础运行时"],
          ["RTLD_NOLOAD", "只查询是否已加载，不真正加载", "探测与调试"],
          ["RTLD_DEEPBIND", "本对象及其依赖优先于全局", "隔离同名符号冲突"],
        ],
      },
      {
        type: "p",
        text: "dlsym 的查找顺序是先从传入句柄的依赖作用域开始做广度优先遍历，再退到全局作用域；RTLD_DEFAULT 直接从全局链开始，RTLD_NEXT 从调用者之后开始。查到的符号可能是函数也可能是数据，类型完全由调用方负责转换，加载器不做校验。C++ 的导出符号带名字修饰，插件接口要么声明 extern \"C\"，要么由使用方按修饰名查找。",
      },
      {
        type: "p",
        text: "构造函数与析构函数分别挂在 .init_array 与 .fini_array 上。dlopen 在返回之前执行完 init_array，dlclose 在解除映射之前执行 fini_array；通过 __cxa_atexit 注册的清理函数也会在卸载时被调用。跨共享库传播 C++ 异常要求两边使用兼容的 ABI 与同一套 C++ 运行时，否则异常对象会在边界处丢失，程序直接 terminate。",
      },
      {
        type: "p",
        text: "加载器内部有一把全局锁。dlopen 会持有它完成映射、重定位与构造，如果构造函数里再次 dlopen 另一个库，或者信号处理函数里调用了 dlopen，就可能在这把锁上死锁。dlclose 与正在执行的代码之间也没有自动同步：加载器不知道你的线程栈上还有没有指向该库的返回地址，生命周期必须由调用方自己保证。",
      },
      {
        type: "p",
        text: "观测加载行为可以用 LD_DEBUG=files 看每个对象的打开、映射与卸载，用 dl_iterate_phdr 在进程内枚举当前已加载的对象，用 /proc/self/maps 对照实际映射，用 lsof 看还有哪些文件句柄。NODELETE 的对象会一直出现在这些视图里，这比凭内存数字猜测可靠得多。",
      },
    ],
    exercise: {
      title: "加载、引用计数与卸载模拟器",
      brief: "模拟一个插件运行时：按依赖关系加载模块，处理重复打开、关闭与 NODELETE，并按真实顺序输出加载、卸载与保留事件。",
      requirements: [
        "第一行读取模块数 n，随后 n 行：name flag deps",
        "flag 为 N 表示 NODELETE，D 表示可卸载；deps 为逗号分隔的依赖，- 表示没有依赖",
        "读取操作数 q，随后 q 行：O name 表示 dlopen，C name 表示 dlclose",
        "dlopen 未加载的模块时，先按依赖列表深度优先加载依赖，再加载自己，每个新模块输出 load name",
        "dlopen 已加载的模块时引用计数加一，输出 hit name；模块不存在输出 miss name",
        "依赖名未定义时输出 missing name，并跳过该依赖",
        "dlclose 输出 close name 并把引用计数减一，然后按加载顺序的逆序卸载引用计数为零、没有已加载依赖者、且非 NODELETE 的模块，输出 unload name",
        "NODELETE 模块首次满足卸载条件时输出一次 keep name",
        "最后输出 loaded: 后接仍加载的模块（按加载顺序），没有则输出 none",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nstruct Module {\n    std::string name;\n    bool nodelete = false;\n    std::vector<std::string> deps;\n};\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n\n    std::map<std::string, Module> defs;\n    for (int i = 0; i < n; ++i) {\n        Module mod;\n        std::string flag;\n        std::string depText;\n        std::cin >> mod.name >> flag >> depText;\n        mod.nodelete = flag == \"N\";\n        // TODO: 把 depText 按逗号拆成依赖列表，- 表示没有依赖。\n        defs[mod.name] = mod;\n    }\n\n    int q = 0;\n    std::cin >> q;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::string name;\n        std::cin >> op >> name;\n        // TODO: 实现加载、引用计数与卸载级联。\n    }\n\n    // TODO: 输出 loaded: 汇总。\n    std::cout << \"loaded: none\\n\";\n    return 0;\n}\n",
      solution: "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <set>\n#include <string>\n#include <vector>\n\nstruct Module {\n    std::string name;\n    bool nodelete = false;\n    std::vector<std::string> deps;\n};\n\nstd::map<std::string, Module> defs;\nstd::map<std::string, bool> loaded;\nstd::map<std::string, int> refs;\nstd::map<std::string, int> loadIndex;\nstd::map<std::string, bool> keepPrinted;\nstd::vector<std::string> loadOrder;\nint nextIndex = 0;\n\nbool hasLoadedDependent(const std::string& name) {\n    for (const auto& entry : loaded) {\n        if (!entry.second || entry.first == name) continue;\n        for (const std::string& dep : defs[entry.first].deps) {\n            if (dep == name) return true;\n        }\n    }\n    return false;\n}\n\nvoid loadModule(const std::string& name) {\n    if (loaded[name]) return;\n    const auto it = defs.find(name);\n    if (it == defs.end()) {\n        std::cout << \"missing \" << name << '\\n';\n        return;\n    }\n    for (const std::string& dep : it->second.deps) loadModule(dep);\n    loaded[name] = true;\n    refs[name] = 0;\n    loadIndex[name] = nextIndex++;\n    loadOrder.push_back(name);\n    std::cout << \"load \" << name << '\\n';\n}\n\nvoid reportKeeps() {\n    std::vector<std::string> keep;\n    for (const auto& entry : loaded) {\n        if (!entry.second) continue;\n        if (refs[entry.first] != 0) continue;\n        if (!defs[entry.first].nodelete) continue;\n        if (keepPrinted[entry.first]) continue;\n        if (hasLoadedDependent(entry.first)) continue;\n        keepPrinted[entry.first] = true;\n        keep.push_back(entry.first);\n    }\n    std::sort(keep.begin(), keep.end(), [](const std::string& a, const std::string& b) {\n        return loadIndex[a] < loadIndex[b];\n    });\n    for (const std::string& name : keep) std::cout << \"keep \" << name << '\\n';\n}\n\nvoid cascade() {\n    bool changed = true;\n    while (changed) {\n        changed = false;\n        std::string victim;\n        int best = -1;\n        for (const auto& entry : loaded) {\n            const std::string& name = entry.first;\n            if (!entry.second) continue;\n            if (refs[name] != 0) continue;\n            if (defs[name].nodelete) continue;\n            if (hasLoadedDependent(name)) continue;\n            if (loadIndex[name] > best) {\n                best = loadIndex[name];\n                victim = name;\n            }\n        }\n        if (!victim.empty()) {\n            loaded[victim] = false;\n            refs[victim] = 0;\n            std::cout << \"unload \" << victim << '\\n';\n            changed = true;\n        }\n    }\n    reportKeeps();\n}\n\nvoid doOpen(const std::string& name) {\n    if (defs.find(name) == defs.end()) {\n        std::cout << \"miss \" << name << '\\n';\n        return;\n    }\n    if (loaded[name]) {\n        refs[name] += 1;\n        std::cout << \"hit \" << name << '\\n';\n        return;\n    }\n    loadModule(name);\n    refs[name] += 1;\n}\n\nvoid doClose(const std::string& name) {\n    if (!loaded[name]) {\n        std::cout << \"miss \" << name << '\\n';\n        return;\n    }\n    std::cout << \"close \" << name << '\\n';\n    if (refs[name] > 0) refs[name] -= 1;\n    cascade();\n}\n\nint main() {\n    int n = 0;\n    if (!(std::cin >> n)) return 0;\n    for (int i = 0; i < n; ++i) {\n        Module mod;\n        std::string flag;\n        std::string depText;\n        std::cin >> mod.name >> flag >> depText;\n        mod.nodelete = flag == \"N\";\n        if (depText != \"-\") {\n            std::string current;\n            for (char ch : depText) {\n                if (ch == ',') {\n                    if (!current.empty()) mod.deps.push_back(current);\n                    current.clear();\n                } else {\n                    current.push_back(ch);\n                }\n            }\n            if (!current.empty()) mod.deps.push_back(current);\n        }\n        defs[mod.name] = mod;\n        loaded[mod.name] = false;\n        refs[mod.name] = 0;\n    }\n\n    int q = 0;\n    std::cin >> q;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::string name;\n        std::cin >> op >> name;\n        if (op == \"O\") {\n            doOpen(name);\n        } else if (op == \"C\") {\n            doClose(name);\n        }\n    }\n\n    std::vector<std::string> current;\n    std::set<std::string> seen;\n    for (const std::string& name : loadOrder) {\n        if (loaded[name] && seen.insert(name).second) current.push_back(name);\n    }\n    std::cout << \"loaded:\";\n    if (current.empty()) {\n        std::cout << \" none\";\n    } else {\n        for (const std::string& name : current) std::cout << ' ' << name;\n    }\n    std::cout << '\\n';\n    return 0;\n}\n",
      hint: "加载用递归实现依赖后序：先 load 依赖，再 load 自己。卸载不要按依赖图递归，而是反复挑「引用计数为零、没有已加载依赖者、非 NODELETE」中加载序号最大的一个，这样天然得到构造的逆序，也覆盖菱形依赖。",
      success: "你已经能把 dlclose 的后果算清楚。下一课进入每线程的数据：动态 TLS 与 DTV。",
      tests: [
        {
          name: "单依赖的加载与卸载",
          stdin: "2\napp D libc\nlibc D -\n2\nO app\nC app\n",
          expected: "load libc\nload app\nclose app\nunload app\nunload libc\nloaded: none\n",
        },
        {
          name: "共享依赖保持存活",
          stdin: "3\nA D C\nB D C\nC D -\n4\nO A\nO B\nC A\nC B\n",
          expected: "load C\nload A\nload B\nclose A\nunload A\nclose B\nunload B\nunload C\nloaded: none\n",
        },
        {
          name: "NODELETE 阻止卸载",
          stdin: "2\nA D B\nB N -\n2\nO A\nC A\n",
          expected: "load B\nload A\nclose A\nunload A\nkeep B\nloaded: B\n",
        },
        {
          name: "综合：菱形依赖、重复打开与重新加载",
          stdin: "4\nA D B,C\nB D D\nC D D\nD D -\n7\nO A\nO A\nC A\nC A\nO B\nC B\nC B\n",
          expected: "load D\nload B\nload C\nload A\nhit A\nclose A\nclose A\nunload A\nunload C\nunload B\nunload D\nload D\nload B\nclose B\nunload B\nunload D\nmiss B\nloaded: none\n",
        },
        {
          name: "综合：NODELETE 残留在链尾与重复关闭",
          stdin: "3\nA D B\nB D C\nC N -\n5\nO A\nC A\nC A\nO C\nC C\n",
          expected: "load C\nload B\nload A\nclose A\nunload A\nunload B\nkeep C\nmiss A\nhit C\nclose C\nloaded: C\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "为什么 dlclose 之后内存没有降",
      },
      {
        type: "p",
        text: "先分清「解除映射」和「归还内存」不是一回事。dlclose 只负责减引用计数，计数不归零时映射还在；归零之后，glibc 也可能因为 NODELETE、unique 符号或依赖边而保留对象。即使映射真的解除，堆上的分配器缓存、页缓存、以及加载器自己保留的 link map 都不会立刻归还给系统。用 RSS 判断卸载是否成功，几乎一定会得到错误结论。",
      },
      {
        type: "table",
        headers: ["检查项", "手段", "结论"],
        rows: [
          ["模块是否还在", "dl_iterate_phdr 或 /proc/self/maps", "还在说明计数或标记未清"],
          ["谁在依赖", "readelf -d 看 NEEDED", "被依赖者会阻止卸载"],
          ["是否 NODELETE", "readelf -d 看 FLAGS_1", "NODELETE 永远不卸载"],
          ["是否有 unique 符号", "nm -D 看 u 类型", "unique 符号让对象常驻"],
          ["TLS 占用", "readelf -l 看 TLS 段", "每线程块随线程生命周期"],
        ],
      },
    ],
    quiz: [
      {
        q: "在 RTLD_LAZY 模式下，哪一类重定位仍然会在 dlopen 返回前完成？",
        options: ["函数符号的 JUMP_SLOT", "数据符号的 GLOB_DAT", "两者都延迟", "两者都立即"],
        answer: 1,
        explanation: "延迟绑定只针对函数调用。数据符号的地址可能在任何时刻被读取，必须在加载期就写好；ifunc 的选择与 TLS 准备同样不能推迟。",
      },
      {
        q: "同一个库被两个插件分别 dlopen 一次，其中一个插件 dlclose 之后会发生什么？",
        options: ["库立刻被卸载", "引用计数减一，库仍然驻留", "dlclose 返回错误", "库的析构函数立即执行"],
        answer: 1,
        explanation: "引用计数从二减到一，另一个插件仍然持有它，加载器不会解除映射，析构函数也不会执行。只有计数归零且没有其他阻止卸载的条件时，才会真正卸载。",
      },
    ],
    interview: [
      {
        q: "设计一个插件系统时，dlclose 该不该用？你会如何管理插件生命周期？",
        a: "默认不用。dlclose 的正确性依赖「卸载时没有任何线程还在执行该库的代码」，而加载器不会替你检查返回地址，函数指针、回调注册、线程池里的任务都可能变成悬垂引用。一旦有 NODELETE、unique 符号或依赖边，dlclose 还可能根本不生效，让人误以为已经卸载。工程上的做法是分层：插件常驻进程，用版本化接口、注册表和「逻辑卸载」摘掉回调，内存不回收但行为可预期；需要热更新或强隔离时，把插件放进独立进程，用 IPC 通信，崩溃和内存可以一起回收。确实要 dlclose 时，必须配合外部引用计数、停止新调用、等待在途调用退出，并在卸载前后用 dl_iterate_phdr 验证映射真的消失。",
      },
      {
        q: "两个插件依赖同一个库的不同版本，加载器会怎么处理？你如何隔离？",
        a: "默认情况下，加载器按 soname 与已加载对象匹配，同名同 soname 的库只会加载一次，第二个插件会复用第一个版本的映射，于是版本需求被静默满足成错误的实现；如果两个文件路径不同但 soname 相同，加载器仍可能判定为同一个对象。要隔离，有三条路：给两个版本不同的 soname，让它们被视为不同对象；用 RTLD_LOCAL 加载并配合 RTLD_DEEPBIND，让每个插件优先看自己的依赖树；或者把插件放进独立进程，从根上避免符号空间共享。RTLD_GLOBAL 是最危险的选择，它把冲突从局部扩大到整个进程。上线前用 LD_DEBUG=libs 和 dl_iterate_phdr 确认实际加载的是哪一份文件，而不是相信路径字符串。",
      },
    ],
  },
  {
    id: "tls-dynamic",
    trackId: "systems",
    module: "链接与加载",
    order: 0,
    chapter: "L11 / 动态 TLS",
    title: "动态 TLS：__tls_get_addr、DTV 与每线程块",
    subtitle: "thread_local 不是一个全局变量加偏移，而是每个线程各自的一张表。",
    difficulty: 4,
    minutes: 34,
    tags: ["TLS", "__tls_get_addr", "DTV", "dlopen", "thread_local"],
    objectives: [
      "说清静态 TLS 区、动态 TLS 块与 DTV 的分工",
      "按对齐规则推导每个线程的 TLS 块偏移与访问地址",
      "解释带 TLS 的 dlopen 库为什么会报静态 TLS 余量不足",
    ],
    concepts: [
      {
        type: "p",
        text: "TLS 的三种访问模型解决的是「编译器能不能把偏移写死」这个问题。local-exec 直接在当前模块里用线程指针加常量；initial-exec 把偏移放进 GOT，加载时填入；general-dynamic 则把解析推迟到运行时，通过 __tls_get_addr 查每线程的 DTV。前两种要求模块在进程启动时就已经存在，第三种才允许 dlopen 之后才出现的模块使用 TLS。",
      },
      {
        type: "p",
        text: "DTV 是 dynamic thread vector 的缩写，每个线程一份，本质是一个按模块索引的指针数组，外加一个 generation 计数。数组的第 0 项留给当前线程自己的 TCB，后面按模块 ID 存放该线程的 TLS 块地址。__tls_get_addr 收到一个 (module, offset) 描述符，取出 dtv[module]，加上 offset 返回，两次访存就完成了定位。",
      },
      {
        type: "code",
        title: "一次 general-dynamic 访问的指令形态",
        code: "// x86-64，访问外部模块的 thread_local int counter\nlea     rdi, [rip + counter@tlsgd]   // TLS 描述符 (module, offset)\ncall    __tls_get_addr@PLT\nmov     eax, dword ptr [rax]          // 取回地址后再访存\nadd     eax, 1\n\n// 描述符在链接时生成，运行时由 __tls_get_addr 解释\n// 返回的就是该线程这一块的地址",
      },
      {
        type: "table",
        headers: ["模型", "指令形态", "是否依赖 GOT", "能否用于 dlopen 库"],
        rows: [
          ["local-exec", "TP 相对常量偏移", "否", "否，必须启动时存在"],
          ["initial-exec", "从 GOT 载入 TP 偏移", "是", "有限制，占用静态余量"],
          ["general-dynamic", "调用 __tls_get_addr", "是，走 TLS 描述符", "是，运行时按需分配"],
          ["local-dynamic", "先取模块基址再加偏移", "是", "是，但只在本模块内"],
        ],
      },
      {
        type: "p",
        text: "静态 TLS 区在进程启动、每个线程创建时就已经划好。ABI 决定了它相对线程指针的方向：x86-64 的 variant II 把静态块放在 TP 之下，偏移是负数，TP 指向 TCB 的末端；AArch64 的 variant I 把 TP 放在 TCB 起点，静态块向上排。读汇编或调试时，负偏移不一定代表越界，先确认 ABI 的布局约定。",
      },
      {
        type: "p",
        text: "对于运行时才 dlopen 的库，general-dynamic 模块的 TLS 块不是在加载时一次分配好，而是每个线程第一次访问时按需从堆上分配，再把地址写进自己的 DTV。这意味着：只加载库而不访问，不占 TLS 内存；每个线程各有一份；分配走 malloc，因此不能在信号处理函数或 malloc 拦截器里安全触发。",
      },
      {
        type: "p",
        text: "静态 TLS 余量是另一个约束。initial-exec 的偏移必须在加载时写进 GOT，而 GOT 之后再改代价很大，所以 glibc 预留了一小块 surplus（x86-64 上 TLS_STATIC_SURPLUS 为 1664 字节）给后加载的 initial-exec 模块。余量耗尽时，dlopen 会失败并报 cannot allocate memory in static TLS block；把同样的库用 general-dynamic 重新编译，就能绕过这个限制。",
      },
      {
        type: "p",
        text: "访问成本差别很大。local-exec 是一条 TP 相对访存；initial-exec 多一次 GOT 载入；general-dynamic 是一次函数调用加两次访存，而且调用无法内联。热循环里反复访问同一个 thread_local，正确做法是在循环外取一次地址，循环内只用指针；C++ 里可以对引用取地址来强制只解析一次。",
      },
      {
        type: "p",
        text: "thread_local 的构造与析构也有生命周期。首次 odr-use 之前触发构造，通过一个隐藏的守卫变量保证只构造一次；线程退出时按构造的逆序析构。在构造函数里再次访问同一个 thread_local 会形成递归初始化；在析构函数里访问别的 thread_local，可能碰到已经被销毁的对象。这些顺序问题在单线程测试里完全看不出来。",
      },
      {
        type: "p",
        text: "fork 与 TLS 的交互更隐蔽。fork 只复制调用线程，子进程里其他线程的 TLS 块根本不存在；如果父进程把某个 thread_local 的地址传给了子进程逻辑，子进程读到的是一块不再属于任何线程的内存。多数运行时会在 fork 后重置线程相关状态，但用户自己的 thread_local 缓存不会自动失效。",
      },
      {
        type: "p",
        text: "模块卸载会让对应的 DTV 槽失效。glibc 用 generation 计数处理 DTV 扩容，但不会追踪「还有哪个线程手里握着旧地址」。如果插件在自己的 TLS 里存了回调指针，卸载后其他线程再访问就是悬垂。插件系统要么不卸载，要么在卸载前把每个线程的 TLS 状态显式清理。",
      },
      {
        type: "p",
        text: "观测 TLS 的手段比较有限但够用。readelf -l 能看到 PT_TLS 段的大小与对齐；objdump 里搜索 __tls_get_addr 能找出哪些访问走了动态路径；gdb 可以打印线程指针与 DTV；ASan 对 TLS 越界的检测能力弱于堆，不要指望它兜底。",
      },
    ],
    exercise: {
      title: "TLS 块布局与地址计算器",
      brief: "按模块的尺寸与对齐排出静态 TLS 区，再模拟动态模块在每个线程首次访问时的块分配与 DTV 槽，输出最终访问地址。",
      requirements: [
        "第一行读取模块数 m，随后 m 行：name size align kind",
        "kind 为 S 表示静态块，D 表示动态块；size 与 align 为十进制",
        "静态块按输入顺序布局，偏移从 0 开始向上对齐到 align，输出 static name off=0x偏移 size=0x大小",
        "动态块按输入顺序分配 DTV 槽，从 1 开始，输出 dynamic name slot=编号",
        "读取查询数 q，随后 q 行：thread name offset，offset 为十六进制",
        "线程 t 的 TLS 基址为 0x7F0000 加 t 乘 0x1000",
        "动态块在每个线程首次访问时从 0x900000 加 t 乘 0x10000 起按 align 向上对齐分配，同一线程同一模块只分配一次",
        "静态访问输出 t线程 name+0x偏移 = 0x地址 le；动态访问先输出 alloc t线程 name base=0x基址 slot=编号，再输出 t线程 name+0x偏移 = 0x地址 gd slot=编号",
        "所有十六进制使用小写并带 0x 前缀",
      ],
      starter: "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nstd::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {\n    if (alignment <= 1) return value;\n    // TODO: 向上取整到 alignment 的倍数。\n    return value;\n}\n\nint main() {\n    int m = 0;\n    if (!(std::cin >> m)) return 0;\n\n    struct Module {\n        std::string name;\n        std::uint64_t size = 0;\n        std::uint64_t align = 1;\n        char kind = 'S';\n    };\n    std::vector<Module> modules(static_cast<std::size_t>(m));\n    for (int i = 0; i < m; ++i) {\n        std::cin >> modules[static_cast<std::size_t>(i)].name\n                 >> modules[static_cast<std::size_t>(i)].size\n                 >> modules[static_cast<std::size_t>(i)].align\n                 >> modules[static_cast<std::size_t>(i)].kind;\n    }\n\n    // TODO: 布局静态块、分配动态槽并处理查询。\n    return 0;\n}\n",
      solution: "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n#include <vector>\n\nstd::uint64_t alignUp(std::uint64_t value, std::uint64_t alignment) {\n    if (alignment <= 1) return value;\n    return (value + alignment - 1) / alignment * alignment;\n}\n\nvoid printHex(std::uint64_t value) {\n    std::cout << \"0x\" << std::hex << std::nouppercase << value << std::dec;\n}\n\nstruct Module {\n    std::string name;\n    std::uint64_t size = 0;\n    std::uint64_t align = 1;\n    char kind = 'S';\n    std::uint64_t offset = 0;\n    int slot = 0;\n};\n\nint main() {\n    int m = 0;\n    if (!(std::cin >> m)) return 0;\n\n    std::vector<Module> modules(static_cast<std::size_t>(m));\n    std::map<std::string, std::size_t> index;\n    for (int i = 0; i < m; ++i) {\n        Module& mod = modules[static_cast<std::size_t>(i)];\n        std::cin >> mod.name >> mod.size >> mod.align >> mod.kind;\n        index[mod.name] = static_cast<std::size_t>(i);\n    }\n\n    std::uint64_t cursor = 0;\n    int slot = 0;\n    for (Module& mod : modules) {\n        if (mod.kind == 'S') {\n            mod.offset = alignUp(cursor, mod.align);\n            cursor = mod.offset + mod.size;\n            std::cout << \"static \" << mod.name << \" off=\";\n            printHex(mod.offset);\n            std::cout << \" size=\";\n            printHex(mod.size);\n            std::cout << '\\n';\n        } else {\n            mod.slot = ++slot;\n            std::cout << \"dynamic \" << mod.name << \" slot=\" << mod.slot << '\\n';\n        }\n    }\n\n    std::map<int, std::uint64_t> arena;\n    std::map<std::pair<int, std::size_t>, std::uint64_t> blockBase;\n\n    int q = 0;\n    std::cin >> q;\n    for (int i = 0; i < q; ++i) {\n        int thread = 0;\n        std::string name;\n        std::string offsetText;\n        std::cin >> thread >> name >> offsetText;\n        const std::uint64_t offset = std::stoull(offsetText, nullptr, 16);\n\n        const std::size_t idx = index[name];\n        const Module& mod = modules[idx];\n        const std::uint64_t tlsBase = 0x7F0000ULL + static_cast<std::uint64_t>(thread) * 0x1000ULL;\n\n        if (mod.kind == 'S') {\n            const std::uint64_t addr = tlsBase + mod.offset + offset;\n            std::cout << \"t\" << thread << ' ' << mod.name << '+';\n            printHex(offset);\n            std::cout << \" = \";\n            printHex(addr);\n            std::cout << \" le\\n\";\n        } else {\n            const std::pair<int, std::size_t> key{thread, idx};\n            if (blockBase.find(key) == blockBase.end()) {\n                const auto arenaIt = arena.find(thread);\n                const std::uint64_t arenaBase =\n                    arenaIt == arena.end()\n                        ? 0x900000ULL + static_cast<std::uint64_t>(thread) * 0x10000ULL\n                        : arenaIt->second;\n                const std::uint64_t base = alignUp(arenaBase, mod.align);\n                blockBase[key] = base;\n                arena[thread] = base + mod.size;\n                std::cout << \"alloc t\" << thread << ' ' << mod.name << \" base=\";\n                printHex(base);\n                std::cout << \" slot=\" << mod.slot << '\\n';\n            }\n            const std::uint64_t addr = blockBase[key] + offset;\n            std::cout << \"t\" << thread << ' ' << mod.name << '+';\n            printHex(offset);\n            std::cout << \" = \";\n            printHex(addr);\n            std::cout << \" gd slot=\" << mod.slot << '\\n';\n        }\n    }\n    return 0;\n}\n",
      hint: "静态块只按输入顺序排一次，偏移与线程无关；动态块的分配单元是「线程加模块」。先用 map 记下每个线程的分配游标，再判断该线程是否已经为这个模块分配过。十六进制输出前手动写 0x，避免 std::hex 影响后续数字。",
      success: "你已经把 TLS 的静态区与动态块分开算清。下一课往上走一层：内核在栈顶留下的 auxv。",
      tests: [
        {
          name: "三个静态块",
          stdin: "3\nmain 16 8 S\nfoo 8 16 S\nbar 24 8 S\n3\n0 main 0\n0 foo 4\n0 bar 20\n",
          expected: "static main off=0x0 size=0x10\nstatic foo off=0x10 size=0x8\nstatic bar off=0x18 size=0x18\nt0 main+0x0 = 0x7f0000 le\nt0 foo+0x4 = 0x7f0014 le\nt0 bar+0x20 = 0x7f0038 le\n",
        },
        {
          name: "动态块的首次分配",
          stdin: "3\napp 0 1 S\nplug 32 16 D\nplug2 8 8 D\n4\n0 plug 0\n0 plug 16\n1 plug 0\n0 plug2 4\n",
          expected: "static app off=0x0 size=0x0\ndynamic plug slot=1\ndynamic plug2 slot=2\nalloc t0 plug base=0x900000 slot=1\nt0 plug+0x0 = 0x900000 gd slot=1\nt0 plug+0x16 = 0x900016 gd slot=1\nalloc t1 plug base=0x910000 slot=1\nt1 plug+0x0 = 0x910000 gd slot=1\nalloc t0 plug2 base=0x900020 slot=2\nt0 plug2+0x4 = 0x900024 gd slot=2\n",
        },
        {
          name: "对齐产生空洞",
          stdin: "3\nb 10 4 S\na 10 16 S\nc 5 16 S\n3\n0 a 0\n0 b 10\n0 c 5\n",
          expected: "static b off=0x0 size=0xa\nstatic a off=0x10 size=0xa\nstatic c off=0x20 size=0x5\nt0 a+0x0 = 0x7f0010 le\nt0 b+0x10 = 0x7f0010 le\nt0 c+0x5 = 0x7f0025 le\n",
        },
        {
          name: "综合：混合布局与多线程",
          stdin: "4\ncore 24 8 S\nnet 0 8 S\ncache 48 32 D\nlog 12 4 D\n6\n2 cache 8\n2 core 16\n0 log 8\n1 log 0\n2 cache 28\n0 core 0\n",
          expected: "static core off=0x0 size=0x18\nstatic net off=0x18 size=0x0\ndynamic cache slot=1\ndynamic log slot=2\nalloc t2 cache base=0x920000 slot=1\nt2 cache+0x8 = 0x920008 gd slot=1\nt2 core+0x16 = 0x7f2016 le\nalloc t0 log base=0x900000 slot=2\nt0 log+0x8 = 0x900008 gd slot=2\nalloc t1 log base=0x910000 slot=2\nt1 log+0x0 = 0x910000 gd slot=2\nt2 cache+0x28 = 0x920028 gd slot=1\nt0 core+0x0 = 0x7f0000 le\n",
        },
        {
          name: "综合：全动态模块跨线程访问",
          stdin: "3\na 16 16 D\nb 8 8 D\nc 24 16 D\n5\n0 a 4\n0 b 0\n0 a 0xc\n1 c 8\n1 b 4\n",
          expected: "dynamic a slot=1\ndynamic b slot=2\ndynamic c slot=3\nalloc t0 a base=0x900000 slot=1\nt0 a+0x4 = 0x900004 gd slot=1\nalloc t0 b base=0x900010 slot=2\nt0 b+0x0 = 0x900010 gd slot=2\nt0 a+0xc = 0x90000c gd slot=1\nalloc t1 c base=0x910000 slot=3\nt1 c+0x8 = 0x910008 gd slot=3\nalloc t1 b base=0x910018 slot=2\nt1 b+0x4 = 0x91001c gd slot=2\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "为什么 dlopen 一个带 TLS 的库会报静态 TLS 不足",
      },
      {
        type: "p",
        text: "报错的库通常是用 initial-exec 编译的。initial-exec 的偏移必须在加载时写进 GOT，但静态 TLS 区在进程启动时就已经划好，能塞进后加载模块的空间只有那点 surplus。libgomp、部分 GPU 运行时和硬件驱动库喜欢用 initial-exec，因为它们假设自己启动即存在。余量一旦耗尽，加载器只能拒绝加载，而不是悄悄改成动态模型。",
      },
      {
        type: "table",
        headers: ["现象", "原因", "处置"],
        rows: [
          [
            "cannot allocate memory in static TLS block",
            "surplus 被 initial-exec 模块耗尽",
            "改 general-dynamic、早期预热或调整余量",
          ],
          ["只有新线程崩溃", "动态块按线程分配，新线程未初始化", "确认首次访问路径与线程创建顺序"],
          ["卸载后访问异常", "DTV 槽失效但线程仍持有地址", "卸载前清理每线程状态"],
          ["TLS 内存随线程数暴涨", "每线程块等于所有模块之和", "减少 thread_local 大对象，改为线程池"],
        ],
      },
    ],
    quiz: [
      {
        q: "general-dynamic 模型下访问一次外部 thread_local，运行时需要做什么？",
        options: ["一条 TP 相对访存指令", "调用 __tls_get_addr 查 DTV 后返回地址", "从 GOT 载入偏移后相加", "发起一次系统调用"],
        answer: 1,
        explanation: "general-dynamic 把模块与偏移打包成 TLS 描述符，交给 __tls_get_addr 在当前线程的 DTV 里查块基址，再加偏移返回。它无法内联，因此热路径应缓存地址。",
      },
      {
        q: "动态 TLS 块在什么时候被分配？",
        options: ["dlopen 返回之前", "进程启动时统一分配", "某个线程第一次访问该模块的 TLS 时", "每次访问都重新分配"],
        answer: 2,
        explanation: "动态块按线程惰性分配：第一次访问时 malloc 一块并写入该线程的 DTV，之后复用。只加载不访问不会占用 TLS 内存，分配路径也因此不能在信号处理函数里安全触发。",
      },
    ],
    interview: [
      {
        q: "为什么 initial-exec 不能用于运行时 dlopen 的库？glibc 的静态 TLS 余量是怎么工作的？",
        a: "initial-exec 把「当前线程指针到变量」的偏移放在 GOT 里，加载时填入，之后每次访问只多一次内存读。这个偏移必须在模块加载时确定，而静态 TLS 区在进程启动、线程创建时就已经划分完毕，运行时无法扩容，所以后加载的模块只能占用启动时预留的 surplus。glibc 在 x86-64 上预留 TLS_STATIC_SURPLUS 为 1664 字节，所有 initial-exec 模块共享这一块，用完就报 cannot allocate memory in static TLS block。general-dynamic 不受此限，因为它把解析推迟到运行时，按线程从堆上分配块。选择模型时，启动即存在的核心库可以用 initial-exec 换性能，插件一律用 general-dynamic；如果插件编译期被写死成 initial-exec，只能在早期预热或调整余量，不能指望加载器自动降级。",
      },
      {
        q: "设计一个每线程缓存，你会怎么选 TLS 模型并优化热路径访问？",
        a: "先看生命周期：进程启动就存在、且确定会被所有线程使用的缓存，用 initial-exec，代价是一次 GOT 载入；运行时才加载的插件，用 general-dynamic，接受一次函数调用。热路径优化不是反复调 __tls_get_addr，而是在进入循环或函数入口时取一次地址，循环里只解引用指针；对 C++ 的 thread_local 引用取地址可以强制它只解析一次。还要控制块的大小与对齐：每个线程的 TLS 总量是所有模块之和，放一个大数组会让线程数一多就吃掉可观内存，通常改成线程局部指针加堆上分配。最后是生命周期，缓存里不要保存可能被卸载的模块的回调，线程退出与 fork 后的状态都要显式处理。",
      },
    ],
  },
  {
    id: "auxv",
    trackId: "systems",
    module: "链接与加载",
    order: 0,
    chapter: "L12 / 辅助向量",
    title: "auxv：内核交给加载器的第一手参数",
    subtitle: "在 main 之前，栈顶上已经摆好了一份进程自描述表。",
    difficulty: 3,
    minutes: 28,
    tags: ["auxv", "AT_PHDR", "AT_SECURE", "启动", "ELF"],
    objectives: [
      "说清 auxv 在启动栈上的位置、格式与终止方式",
      "用 AT_PHDR、AT_PHNUM、AT_BASE 与 AT_ENTRY 定位程序头与解释器",
      "解释 AT_SECURE、AT_RANDOM 在安全与启动中的作用",
    ],
    concepts: [
      {
        type: "p",
        text: "进程刚被 execve 拉起时，内核在用户栈顶上按固定顺序摆好一组数据：argc、argv 指针数组、一个空指针、envp 指针数组、再一个空指针，然后是 auxv。auxv 是 Elf64_auxv_t 数组，每项两个机器字，type 在前 value 在后，以 AT_NULL 结束。之后才是随机字节、平台字符串与可执行文件名等内核对齐用的数据。",
      },
      {
        type: "table",
        headers: ["类型", "含义", "典型用途"],
        rows: [
          ["AT_PHDR", "程序头表在内存中的地址", "定位 PT_LOAD，找到 ELF 映像"],
          ["AT_PHENT", "单个程序头条目大小", "遍历程序头"],
          ["AT_PHNUM", "程序头数量", "遍历程序头"],
          ["AT_PAGESZ", "系统页大小", "对齐计算、映射校验"],
          ["AT_BASE", "解释器加载基址", "静态链接时为 0"],
          ["AT_ENTRY", "程序入口虚拟地址", "调试器、注入器定位入口"],
          ["AT_SECURE", "是否处于安全执行模式", "解释环境变量为何被忽略"],
          ["AT_RANDOM", "16 字节随机数地址", "栈保护 canary、指针保护"],
          ["AT_EXECFN", "可执行文件路径指针", "识别实际执行的文件"],
          ["AT_SYSINFO_EHDR", "vDSO 的 ELF 头地址", "解析 vDSO 符号"],
          ["AT_HWCAP", "CPU 特性位图", "ifunc 选择实现"],
        ],
      },
      {
        type: "p",
        text: "AT_PHDR 是内存地址，不是文件偏移。动态链接时它指向主程序映射里的程序头表副本，AT_BASE 是解释器被映射到的基址，两者描述的是不同的对象：主程序的加载基址要用 AT_PHDR 减去程序头表在文件中的偏移推得。静态链接的可执行文件没有解释器，AT_BASE 为 0；PIE 程序的主程序基址需要从 AT_PHDR 反推，不能假设是固定的 0x400000。",
      },
      {
        type: "p",
        text: "从代码里拿 auxv 有三条路。第一，main 的第三个参数之后就是 auxv，可以直接遍历，但要求你的入口函数签名能拿到 envp；第二，glibc 提供 getauxval，失败时返回 0 并设置 errno 为 ENOENT；第三，读 /proc/self/auxv 的二进制数组。getauxval 在静态链接时也能用，是应用代码的首选；解析 /proc 适合外部工具与调试脚本。",
      },
      {
        type: "code",
        title: "从 envp 后面直接遍历 auxv",
        code: "int main(int argc, char** argv, char** envp) {\n    char** env = envp;\n    while (*env) ++env;\n    auto* aux = reinterpret_cast<Elf64_auxv_t*>(env + 1);\n    for (; aux->a_type != AT_NULL; ++aux) {\n        if (aux->a_type == AT_PAGESZ) {\n            long page = static_cast<long>(aux->a_un.a_val);\n        }\n    }\n    return 0;\n}\n\n// 更简单的方式\nunsigned long phdr = getauxval(AT_PHDR);",
      },
      {
        type: "p",
        text: "AT_SECURE 是安全模式的开关。setuid、setgid 或带 capabilities 的程序启动时，内核把这个值置为非零，加载器据此忽略 LD_PRELOAD、LD_LIBRARY_PATH、LD_AUDIT，并且只从系统目录加载依赖。它还会影响 dlopen 的搜索路径与 locale 的读取方式。容器里排查「为什么注入没生效」时，先看这个值，比反复检查环境变量有效。",
      },
      {
        type: "p",
        text: "AT_RANDOM 给的是 16 字节高质量随机数的地址，glibc 用它初始化栈保护 canary 和指针保护位。它与 AT_SECURE 无关，普通进程也有。某些加固环境会尝试覆写这块内存来固定 canary，现代 glibc 用每进程随机值加异或，成本很高；与其打这个主意，不如直接检查编译选项里的 stack protector。",
      },
      {
        type: "p",
        text: "AT_EXECFN 指向栈上保存的可执行文件路径，最长受 PATH_MAX 限制，可能被截断，也可能是相对路径。要拿到可靠的真实路径，用 readlink(\"/proc/self/exe\")；要判断是否被 chroot 或 mount namespace 影响，对比 AT_EXECFN 与 /proc/self/exe 的结果往往能看出差异。",
      },
      {
        type: "p",
        text: "AT_SYSINFO_EHDR 指向 vDSO 的 ELF 头。加载器把这个地址当成一个特殊的共享对象登记进 link map，名字是 linux-vdso.so.1，所以 dlsym 能从中解析出 __vdso_clock_gettime 之类的符号。顺着这个指针可以自己解析 ELF 动态段，不依赖 dlsym，这在没有 libc 的早期启动代码里很有用。",
      },
      {
        type: "p",
        text: "AT_HWCAP 与 AT_HWCAP2 是 CPU 特性位图。加载器用它们选择 ifunc 的具体实现，比如不同版本的 memcpy、strlen。结果是同一个二进制在不同机器上跑的是不同指令序列，性能对比时如果不锁定 CPU 或禁用 ifunc，很难解释差异。审计时可以用 LD_DEBUG=bindings 看最终绑定了哪个实现。",
      },
      {
        type: "p",
        text: "虚拟化环境可能给出裁剪过的 auxv。gVisor 之类用户态内核、部分容器运行时、以及老的 WSL 实现，可能缺少 AT_PHDR，或者给出与实际映射不一致的值。健壮的解析代码应该把每个键都当成可选：缺失时走回退路径，而不是解引用空指针。解析 /proc/self/auxv 时还要注意，不同内核版本暴露的条目集合可能略有差异，不能假设每个键都存在。",
      },
      {
        type: "p",
        text: "校验 auxv 有一个简单的一致性检查：AT_PHDR 加上 AT_PHNUM 乘 AT_PHENT 不能越过映射边界，AT_PHDR 本身应该落在某个可读映射里。如果 AT_BASE 非零，说明存在解释器，主程序的基址需要另行计算；如果 AT_BASE 为零但程序明显是动态链接的，说明 auxv 被裁剪或伪造了。",
      },
    ],
    exercise: {
      title: "auxv 解析与栈地址推导",
      brief: "读取一份启动栈快照，按指针宽度推导 envp 与 auxv 的地址，解析辅助向量并输出关键键值，同时统计 AT_NULL 之前的条目数。",
      requirements: [
        "第一行读取 argc 与 argv0 地址（十六进制），随后读取 argc 个参数字符串",
        "读取环境变量数量 k 与 k 个环境变量字符串",
        "读取条目数 n，随后 n 行 type value，两者均为十六进制；遇到 type 为 0 的 AT_NULL 立即停止解析",
        "envp 地址等于 argv0 加上 8 乘以 argc 加 1 的和，auxv 地址等于 envp 加上 8 乘以 k 加 1 的和",
        "输出 argc、argv 与 env，argv 用单个空格连接，argc 为 0 时输出 none",
        "输出 envp 与 auxv 地址，使用小写十六进制并带 0x 前缀",
        "输出 phdr、phnum、phent、bytes，其中 bytes 为 phnum 乘 phent；任一缺失或为 0 时对应值输出 none",
        "输出 pagesz、base、entry，缺失输出 none；输出 secure，缺失按 0",
        "最后输出 entries，即 AT_NULL 之前实际解析的条目数",
      ],
      starter: "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstd::uint64_t parseHex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nint main() {\n    int argc = 0;\n    std::string argv0Text;\n    if (!(std::cin >> argc >> argv0Text)) return 0;\n\n    std::vector<std::string> argv(static_cast<std::size_t>(argc));\n    for (int i = 0; i < argc; ++i) std::cin >> argv[static_cast<std::size_t>(i)];\n\n    int envCount = 0;\n    std::cin >> envCount;\n    std::vector<std::string> env(static_cast<std::size_t>(envCount));\n    for (int i = 0; i < envCount; ++i) std::cin >> env[static_cast<std::size_t>(i)];\n\n    int rawCount = 0;\n    std::cin >> rawCount;\n    for (int i = 0; i < rawCount; ++i) {\n        std::string typeText, valueText;\n        std::cin >> typeText >> valueText;\n        // TODO: 解析 type 与 value，遇到 AT_NULL 停止。\n    }\n\n    // TODO: 推导 envp 与 auxv，输出各字段。\n    return 0;\n}\n",
      solution: "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nstd::uint64_t parseHex(const std::string& text) {\n    return std::stoull(text, nullptr, 16);\n}\n\nvoid printHex(std::uint64_t value) {\n    std::cout << \"0x\" << std::hex << std::nouppercase << value << std::dec;\n}\n\nstruct Entry {\n    std::uint64_t type = 0;\n    std::uint64_t value = 0;\n};\n\nint main() {\n    int argc = 0;\n    std::string argv0Text;\n    if (!(std::cin >> argc >> argv0Text)) return 0;\n    const std::uint64_t argv0 = parseHex(argv0Text);\n\n    std::vector<std::string> argv(static_cast<std::size_t>(argc));\n    for (int i = 0; i < argc; ++i) std::cin >> argv[static_cast<std::size_t>(i)];\n\n    int envCount = 0;\n    std::cin >> envCount;\n    std::vector<std::string> env(static_cast<std::size_t>(envCount));\n    for (int i = 0; i < envCount; ++i) std::cin >> env[static_cast<std::size_t>(i)];\n\n    int rawCount = 0;\n    std::cin >> rawCount;\n    std::vector<Entry> entries;\n    for (int i = 0; i < rawCount; ++i) {\n        std::string typeText;\n        std::string valueText;\n        std::cin >> typeText >> valueText;\n        const std::uint64_t type = parseHex(typeText);\n        const std::uint64_t value = parseHex(valueText);\n        if (type == 0) break;\n        entries.push_back({type, value});\n    }\n\n    const auto find = [&entries](std::uint64_t type, bool& found) -> std::uint64_t {\n        for (const Entry& entry : entries) {\n            if (entry.type == type) {\n                found = true;\n                return entry.value;\n            }\n        }\n        found = false;\n        return 0;\n    };\n\n    const std::uint64_t envp = argv0 + 8 * (static_cast<std::uint64_t>(argc) + 1);\n    const std::uint64_t auxv = envp + 8 * (static_cast<std::uint64_t>(envCount) + 1);\n\n    std::cout << \"argc=\" << argc << \" argv=\";\n    if (argv.empty()) {\n        std::cout << \"none\";\n    } else {\n        for (std::size_t i = 0; i < argv.size(); ++i) {\n            if (i != 0) std::cout << ' ';\n            std::cout << argv[i];\n        }\n    }\n    std::cout << \" env=\" << envCount << '\\n';\n\n    std::cout << \"envp=\";\n    printHex(envp);\n    std::cout << '\\n';\n    std::cout << \"auxv=\";\n    printHex(auxv);\n    std::cout << '\\n';\n\n    bool has = false;\n    const std::uint64_t phdr = find(3, has);\n    std::cout << \"phdr=\";\n    if (has) printHex(phdr); else std::cout << \"none\";\n\n    const std::uint64_t phnum = find(5, has);\n    std::cout << \" phnum=\";\n    if (has) printHex(phnum); else std::cout << \"none\";\n\n    const std::uint64_t phent = find(4, has);\n    std::cout << \" phent=\";\n    if (has) printHex(phent); else std::cout << \"none\";\n\n    std::cout << \" bytes=\";\n    if (phnum != 0 && phent != 0) printHex(phnum * phent); else std::cout << \"none\";\n    std::cout << '\\n';\n\n    const std::uint64_t pagesz = find(6, has);\n    std::cout << \"pagesz=\";\n    if (has) printHex(pagesz); else std::cout << \"none\";\n\n    const std::uint64_t base = find(7, has);\n    std::cout << \" base=\";\n    if (has) printHex(base); else std::cout << \"none\";\n\n    const std::uint64_t entry = find(9, has);\n    std::cout << \" entry=\";\n    if (has) printHex(entry); else std::cout << \"none\";\n\n    const std::uint64_t secure = find(23, has);\n    std::cout << \" secure=\" << (has ? secure : 0) << '\\n';\n    std::cout << \"entries=\" << entries.size() << '\\n';\n    return 0;\n}\n",
      hint: "先把 argv 与 env 读掉，再读 auxv，否则计数会错位。envp 紧跟在 argv 空指针之后，auxv 紧跟在 envp 空指针之后，所以两个加一都不能漏。解析循环里遇到 type 为 0 要立刻 break，后面的条目属于填充或内核数据，不能计入 entries。",
      success: "你读懂了启动栈上的自描述表。下一课顺着 AT_SYSINFO_EHDR 走进 vDSO。",
      tests: [
        {
          name: "带环境与常用键",
          stdin: "2\n0x7ffd0000 prog -v\n1\nHOME=/\n8\n0x6 0x1000\n0x3 0x400040\n0x5 0xd\n0x4 0x38\n0x7 0x0\n0x9 0x401000\n0x17 0x0\n0x0 0x0\n",
          expected: "argc=2 argv=prog -v env=1\nenvp=0x7ffd0018\nauxv=0x7ffd0028\nphdr=0x400040 phnum=0xd phent=0x38 bytes=0x2d8\npagesz=0x1000 base=0x0 entry=0x401000 secure=0\nentries=7\n",
        },
        {
          name: "静态链接缺少解释器与 secure",
          stdin: "1\n0x7fff1000 prog\n0\n6\n0x6 0x1000\n0x3 0x400000\n0x5 0x9\n0x4 0x38\n0x9 0x400b00\n0x0 0x0\n",
          expected: "argc=1 argv=prog env=0\nenvp=0x7fff1010\nauxv=0x7fff1018\nphdr=0x400000 phnum=0x9 phent=0x38 bytes=0x1f8\npagesz=0x1000 base=none entry=0x400b00 secure=0\nentries=5\n",
        },
        {
          name: "无参数无环境",
          stdin: "0\n0x7ffe2000\n0\n3\n0x6 0x4000\n0x9 0x401000\n0x0 0x0\n",
          expected: "argc=0 argv=none env=0\nenvp=0x7ffe2008\nauxv=0x7ffe2010\nphdr=none phnum=none phent=none bytes=none\npagesz=0x4000 base=none entry=0x401000 secure=0\nentries=2\n",
        },
        {
          name: "综合：AT_NULL 截断与多余条目",
          stdin: "3\n0x7ffc0000 app alpha beta\n2\nLANG=C PATH=/bin\n10\n0x21 0x7ffc1234\n0x6 0x1000\n0x3 0x400040\n0x4 0x38\n0x5 0x13\n0x7 0x7f000000\n0x9 0x401000\n0x17 0x1\n0x0 0x0\n0x0 0xdead\n",
          expected: "argc=3 argv=app alpha beta env=2\nenvp=0x7ffc0020\nauxv=0x7ffc0038\nphdr=0x400040 phnum=0x13 phent=0x38 bytes=0x428\npagesz=0x1000 base=0x7f000000 entry=0x401000 secure=1\nentries=8\n",
        },
        {
          name: "综合：大程序头表与 secure",
          stdin: "4\n0x7ffd4000 svc -d --json --port=80\n3\nA=1 B=2 C=3\n8\n0x3 0x555555554040\n0x4 0x38\n0x5 0x20\n0x6 0x1000\n0x7 0x7ffff7fc0000\n0x9 0x555555555120\n0x17 0x1\n0x0 0x0\n",
          expected: "argc=4 argv=svc -d --json --port=80 env=3\nenvp=0x7ffd4028\nauxv=0x7ffd4048\nphdr=0x555555554040 phnum=0x20 phent=0x38 bytes=0x700\npagesz=0x1000 base=0x7ffff7fc0000 entry=0x555555555120 secure=1\nentries=7\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "AT_PHDR 能不能当模块枚举用",
      },
      {
        type: "p",
        text: "不能。AT_PHDR 只描述主可执行文件的程序头表，拿不到共享库、也拿不到 vDSO。要枚举进程里的所有模块，用 dl_iterate_phdr；它回调里给的 dl_phdr_info 包含每个对象的基址、程序头、名字，vDSO 也会以 linux-vdso.so.1 的身份出现。AT_PHDR 更适合做「确认主程序被映射到哪」这一件事，比如反推 PIE 的加载基址。",
      },
      {
        type: "table",
        headers: ["你想知道", "用哪个接口", "注意"],
        rows: [
          ["主程序 phdr 在哪", "AT_PHDR 或 getauxval", "PIE 下是运行时地址"],
          ["有哪些模块", "dl_iterate_phdr", "包含 vDSO 与主程序"],
          ["解释器基址", "AT_BASE", "静态链接为 0"],
          ["入口地址", "AT_ENTRY", "跳过程序头，直接到代码"],
          ["是否安全模式", "AT_SECURE", "非零时环境变量被忽略"],
        ],
      },
    ],
    quiz: [
      {
        q: "静态链接的可执行文件，AT_BASE 的值通常是多少？",
        options: ["AT_PHDR 的地址", "0", "一个随机基址", "该键不存在"],
        answer: 1,
        explanation: "AT_BASE 表示解释器的加载基址。静态链接没有解释器，所以值为 0；动态链接时它指向 ld.so 被映射的位置。判断是否动态链接，看这个值比看文件更直接。",
      },
      {
        q: "AT_SECURE 非零时，加载器最可能做什么？",
        options: ["关闭地址空间随机化", "忽略 LD_PRELOAD 与 LD_LIBRARY_PATH", "清空所有环境变量", "禁用 vDSO"],
        answer: 1,
        explanation: "安全执行模式下，加载器拒绝来自环境变量的注入与搜索路径覆盖，只从系统目录加载依赖。它不会清空环境变量本身，也不会关闭 ASLR 或 vDSO。",
      },
    ],
    interview: [
      {
        q: "不调用 getauxval，如何在 main 之前拿到 AT_PHDR？为什么有些程序能做到？",
        a: "启动栈的布局是固定的：argc、argv 数组、空指针、envp 数组、空指针，紧接着就是 auxv。任何一个能拿到 envp 的入口，都可以数到 envp 的结尾，再往后一个指针就是 auxv 的起始，按 Elf64_auxv_t 遍历到 AT_NULL 即可。程序能在 main 之前做到，是因为动态链接器与 C 运行时启动代码本来就持有这个指针：ld.so 在调用入口前已经解析过 auxv，glibc 把它存在内部变量里供 getauxval 使用；用户自己的 .preinit_array 代码可以通过 __libc_stack_end 之类的内部符号或直接沿 envp 找。注意这只在主程序里可靠，共享库的构造函数拿不到原始栈指针，应该用 getauxval。",
      },
      {
        q: "AT_SECURE 对容器内的调试与注入有什么影响？你会如何排查？",
        a: "AT_SECURE 非零说明进程以提升的权限运行，加载器会忽略 LD_PRELOAD、LD_LIBRARY_PATH、LD_AUDIT，并且只信任系统目录里的库。容器里常见两种误判：一是镜像里的二进制带了 setuid 位，导致注入静默失效；二是 capability 被保留，同样触发安全模式。排查顺序是先用 /proc/self/status 看 Uid 与 CapEff，再用 LD_SHOW_AUXV=1 或 /proc/self/auxv 确认 AT_SECURE 的值，最后检查文件权限与挂载选项（nosuid）。解决方式不是绕过安全模式，而是去掉不必要的 setuid/capability，或者在受控的调试容器里以普通权限复现。确实需要观测高权限进程时，用 eBPF uprobe 或调试器附加，它们不受加载器的环境变量限制。",
      },
    ],
  },
  {
    id: "vdso",
    trackId: "systems",
    module: "链接与加载",
    order: 0,
    chapter: "L13 / vDSO",
    title: "vDSO：把系统调用搬进用户空间",
    subtitle: "clock_gettime 不进内核也能读时间，代价是它不再是一个普通的系统调用。",
    difficulty: 3,
    minutes: 30,
    tags: ["vDSO", "clock_gettime", "vvar", "seccomp", "auxv"],
    objectives: [
      "说清 vDSO 的映射方式、符号来源与 AT_SYSINFO_EHDR 的关系",
      "解释时间函数为什么能在用户态完成，以及何时退化为系统调用",
      "评估 vDSO 对观测、seccomp 与安全边界的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "vDSO 是内核在每个进程创建时映射进用户地址空间的一小段 ELF 共享对象，名字是 linux-vdso.so.1。它没有对应的磁盘文件，代码与数据来自内核镜像，映射由内核在 exec 时完成。它存在的理由很实际：时间、CPU 编号这类信息读取频繁、语义简单、且不需要真正的特权操作，每次都陷入内核太浪费。",
      },
      {
        type: "p",
        text: "时间函数能在用户态算出来的关键是一块共享只读页 vvar。内核把当前时间、时钟基准、序列号写进去，vDSO 里的代码按固定的数据结构读取，用 seqlock 判断读取期间有没有被内核更新，冲突就重试。整个过程中没有 trap、没有上下文切换，也没有权限切换，所以开销只有几十纳秒。",
      },
      {
        type: "table",
        headers: ["符号", "用途", "平台差异"],
        rows: [
          ["__vdso_clock_gettime", "读各类时钟", "各架构都有，支持时钟集合不同"],
          ["__vdso_gettimeofday", "旧的墙钟接口", "各架构都有"],
          ["__vdso_time", "秒级时间", "各架构都有"],
          ["__vdso_clock_getres", "查询时钟精度", "部分架构提供"],
          ["__vdso_getcpu", "当前 CPU 与 NUMA 节点", "x86 常见，arm64 不一定有"],
        ],
      },
      {
        type: "code",
        title: "从 vDSO 里取函数指针",
        code: "// 方式一：glibc 的 dlopen 特例\nvoid* vdso = dlopen(\"linux-vdso.so.1\", RTLD_LAZY | RTLD_LOCAL);\nauto clock_gettime_fn = reinterpret_cast<int (*)(clockid_t, timespec*)>(\n    dlsym(vdso, \"__vdso_clock_gettime\"));\n\n// 方式二：沿着 auxv 的 AT_SYSINFO_EHDR 自己解析 ELF\nunsigned long ehdr = getauxval(AT_SYSINFO_EHDR);\n\n// glibc 内部的做法：优先 vDSO，失败回退 syscall\nint rc = clock_gettime(CLOCK_MONOTONIC, &ts);",
      },
      {
        type: "p",
        text: "glibc 的 clock_gettime 是一个分发器：启动时解析 vDSO，找到函数就保存指针，之后直接调用；vDSO 缺失或该时钟不受支持时，回退到真正的系统调用。第一次解析有成本，需要遍历 vDSO 的动态符号表，之后就只是一次间接调用。你自己调用 dlsym 时如果不缓存指针，每次都会重复查找，反而比系统调用还慢。",
      },
      {
        type: "p",
        text: "不是所有时钟都能走 vDSO。REALTIME、MONOTONIC、BOOTTIME 以及 REALTIME_COARSE、MONOTONIC_COARSE 由 vvar 里的数据直接算出；PROCESS_CPUTIME_ID 与 THREAD_CPUTIME_ID 需要内核读取调度实体的累计运行时间，用户态没有对应数据，只能发起系统调用。测量代码里混用这些时钟，会看到完全不同的开销量级。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "seccomp 拦不到 vDSO 路径",
        text: "如果安全策略想审计或限制 clock_gettime，拦系统调用是无效的：正常调用根本不会产生系统调用。想强制走内核路径，需要在沙箱里不映射 vDSO，或者拦截函数本身；这也是为什么基于 seccomp 的沙箱不能假设「没有系统调用就等于没有行为」。",
      },
      {
        type: "p",
        text: "vvar 页是只读的，用户态改不了时间数据，也无法伪造时钟。但 vDSO 的调用最终落在用户态函数指针上，LD_PRELOAD 可以替换 clock_gettime 的公开符号，直接调用 __vdso_clock_gettime 的代码也可以被 hook。对时间敏感的安全逻辑，不能只依赖用户态读到的值，关键判断要回到内核提供的接口。",
      },
      {
        type: "p",
        text: "虚拟化与沙箱会影响 vDSO 的可用性。gVisor 这类用户态内核可能提供简化实现，甚至不映射 vDSO；老版本 WSL 的行为也与裸机不同；某些加固容器会刻意去掉 vDSO。健壮的代码不应该假设 AT_SYSINFO_EHDR 一定非零，也不应该假设符号一定存在，缺失时走回退路径。",
      },
      {
        type: "p",
        text: "性能量级要记清：vDSO 的 clock_gettime 在常见 x86 服务器上约二十到三十纳秒，系统调用在启用 Spectre 缓解后可能到几百纳秒，差了一个数量级。即便如此，高频打点仍然不可取：每秒百万次调用就是几十毫秒的纯开销，还会污染缓存。正确做法是采样、批量，或者用每线程计数器聚合后再上报。",
      },
      {
        type: "p",
        text: "getcpu 与 sched_getcpu 的关系类似。vDSO 版本读取当前 CPU 编号与 NUMA 节点，比系统调用快得多，但它反映的是读取瞬间的 CPU，线程随时可能被迁移。把 CPU 编号当作「接下来会在哪个核上跑」的保证是错误的，最多用于统计与近似绑核判断。",
      },
      {
        type: "p",
        text: "观测 vDSO 很直接：cat /proc/self/maps 能看到 [vdso] 与 [vvar] 两段映射；LD_SHOW_AUXV=1 能打印 AT_SYSINFO_EHDR；perf trace 里看不到 clock_gettime 的系统调用，恰好说明走了 vDSO；想确认 glibc 是否解析成功，可以在 gdb 里看它的函数指针，或者用 ltrace 观察调用是否发生。",
      },
    ],
    exercise: {
      title: "时钟调用路径与成本核算",
      brief: "根据 vDSO 是否存在、导出了哪些符号、时钟是否受支持，为每次调用选择用户态快路径或系统调用，并累计解析成本与总开销。",
      requirements: [
        "第一行读取 hasVdso 与 symbolCount，hasVdso 为 0 或 1",
        "随后读取 symbolCount 个 vDSO 导出的符号名",
        "读取调用数 n，随后 n 行：func 或 clock_gettime clock",
        "只有 clock_gettime 需要读时钟名，其他函数的时钟显示为 -",
        "vDSO 可用的条件：hasVdso 为 1、函数符号存在、且 clock_gettime 的时钟属于 REALTIME、MONOTONIC、BOOTTIME、MONOTONIC_COARSE、REALTIME_COARSE",
        "可用时输出序号 func(时钟) -> vdso cost=C，成本为 25，且每个函数首次走 vDSO 额外加 150 解析成本",
        "不可用时输出序号 func(时钟) -> syscall cost=400",
        "最后输出 vdso=次数 syscall=次数 total=总成本",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <set>\n#include <string>\n\nint main() {\n    int hasVdso = 0;\n    int symbolCount = 0;\n    if (!(std::cin >> hasVdso >> symbolCount)) return 0;\n\n    std::set<std::string> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        std::string name;\n        std::cin >> name;\n        symbols.insert(name);\n    }\n\n    int n = 0;\n    std::cin >> n;\n    for (int i = 0; i < n; ++i) {\n        std::string func;\n        std::cin >> func;\n        if (func == \"clock_gettime\") {\n            std::string clock;\n            std::cin >> clock;\n        }\n        // TODO: 判断走 vDSO 还是 syscall，计算成本并输出。\n    }\n\n    // TODO: 输出统计。\n    return 0;\n}\n",
      solution: "#include <iostream>\n#include <set>\n#include <string>\n\nint main() {\n    int hasVdso = 0;\n    int symbolCount = 0;\n    if (!(std::cin >> hasVdso >> symbolCount)) return 0;\n\n    std::set<std::string> symbols;\n    for (int i = 0; i < symbolCount; ++i) {\n        std::string name;\n        std::cin >> name;\n        symbols.insert(name);\n    }\n\n    const std::set<std::string> vdsoClocks = {\n        \"REALTIME\", \"MONOTONIC\", \"BOOTTIME\", \"MONOTONIC_COARSE\", \"REALTIME_COARSE\",\n    };\n\n    const long long vdsoCost = 25;\n    const long long syscallCost = 400;\n    const long long resolveCost = 150;\n\n    int n = 0;\n    std::cin >> n;\n\n    std::set<std::string> resolved;\n    long long total = 0;\n    int vdsoCount = 0;\n    int syscallCount = 0;\n\n    for (int i = 0; i < n; ++i) {\n        std::string func;\n        std::cin >> func;\n        std::string clock = \"-\";\n        if (func == \"clock_gettime\") std::cin >> clock;\n\n        bool supported = true;\n        if (func == \"clock_gettime\") supported = vdsoClocks.count(clock) > 0;\n        const bool usable = hasVdso != 0 && symbols.count(func) > 0 && supported;\n\n        long long cost = 0;\n        std::cout << (i + 1) << ' ' << func << '(' << clock << \") -> \";\n        if (usable) {\n            cost = vdsoCost;\n            if (resolved.insert(func).second) cost += resolveCost;\n            std::cout << \"vdso cost=\" << cost;\n            ++vdsoCount;\n        } else {\n            cost = syscallCost;\n            std::cout << \"syscall cost=\" << cost;\n            ++syscallCount;\n        }\n        total += cost;\n        std::cout << '\\n';\n    }\n\n    std::cout << \"vdso=\" << vdsoCount << \" syscall=\" << syscallCount\n              << \" total=\" << total << '\\n';\n    return 0;\n}\n",
      hint: "可用性是三条件与运算：开关打开、符号存在、时钟受支持。解析成本只加在每个函数的第一次成功调用上，失败走 syscall 不消耗解析。用 set 记录已解析函数最简单，不存在的符号不会被记录。",
      success: "你已经能判断一次 clock_gettime 的成本来自哪里。下一课回到加载期：PLT、GOT 与延迟绑定的账本。",
      tests: [
        {
          name: "vdso 全命中与时钟限制",
          stdin: "1\n3 clock_gettime gettimeofday getcpu\n5\nclock_gettime MONOTONIC\nclock_gettime MONOTONIC\ngettimeofday\nclock_gettime PROCESS_CPUTIME_ID\ngetcpu\n",
          expected: "1 clock_gettime(MONOTONIC) -> vdso cost=175\n2 clock_gettime(MONOTONIC) -> vdso cost=25\n3 gettimeofday(-) -> vdso cost=175\n4 clock_gettime(PROCESS_CPUTIME_ID) -> syscall cost=400\n5 getcpu(-) -> vdso cost=175\nvdso=4 syscall=1 total=950\n",
        },
        {
          name: "没有 vdso 时全部走系统调用",
          stdin: "0\n0\n3\nclock_gettime REALTIME\ngettimeofday\ntime\n",
          expected: "1 clock_gettime(REALTIME) -> syscall cost=400\n2 gettimeofday(-) -> syscall cost=400\n3 time(-) -> syscall cost=400\nvdso=0 syscall=3 total=1200\n",
        },
        {
          name: "不支持的时钟回退",
          stdin: "1\n2 clock_gettime gettimeofday\n4\nclock_gettime THREAD_CPUTIME_ID\nclock_gettime REALTIME_COARSE\ngettimeofday\nclock_gettime BOOTTIME\n",
          expected: "1 clock_gettime(THREAD_CPUTIME_ID) -> syscall cost=400\n2 clock_gettime(REALTIME_COARSE) -> vdso cost=175\n3 gettimeofday(-) -> vdso cost=175\n4 clock_gettime(BOOTTIME) -> vdso cost=25\nvdso=3 syscall=1 total=775\n",
        },
        {
          name: "综合：缺失符号与多函数混用",
          stdin: "1\n2 clock_gettime time\n6\ngettimeofday\ntime\nclock_gettime MONOTONIC\ngettimeofday\ntime\nclock_gettime MONOTONIC\n",
          expected: "1 gettimeofday(-) -> syscall cost=400\n2 time(-) -> vdso cost=175\n3 clock_gettime(MONOTONIC) -> vdso cost=175\n4 gettimeofday(-) -> syscall cost=400\n5 time(-) -> vdso cost=25\n6 clock_gettime(MONOTONIC) -> vdso cost=25\nvdso=4 syscall=2 total=1200\n",
        },
        {
          name: "综合：vdso 存在但零调用",
          stdin: "1\n1 time\n0\n",
          expected: "vdso=0 syscall=0 total=0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "vDSO 与 vsyscall 的区别",
      },
      {
        type: "p",
        text: "vsyscall 是更早的机制，页面被映射在固定的高地址，只实现 gettimeofday、time、getcpu 三个调用，靠页错误或内核里的跳板完成。固定地址给了攻击者稳定的 ROP 目标，所以现代内核默认把它设为 emulate 或 xonly，甚至关闭。vDSO 是随机基址的完整 ELF，能像普通共享对象一样被解析、重定位、用 dlsym 取符号，灵活性和安全性都更好。",
      },
      {
        type: "table",
        headers: ["现象", "原因", "排查"],
        rows: [
          ["perf 里没有 clock_gettime 系统调用", "走了 vDSO", "cat /proc/self/maps 看 [vdso]"],
          ["seccomp 规则没触发", "调用未进入内核", "改为拦截库函数或不映射 vDSO"],
          ["容器里明显变慢", "vDSO 缺失，回退 syscall", "LD_SHOW_AUXV=1 看 AT_SYSINFO_EHDR"],
          ["dlsym 返回空", "符号不存在或名字不是 __vdso_ 前缀", "readelf -s 查看 vDSO 导出"],
        ],
      },
    ],
    quiz: [
      {
        q: "vDSO 版本的 clock_gettime 为什么比系统调用快？",
        options: ["它缓存了上次的结果", "它读取共享的 vvar 页，不需要陷入内核", "它把多次调用合并成一次系统调用", "它由内核线程代跑"],
        answer: 1,
        explanation: "vDSO 在用户态读取内核维护的共享数据页，用 seqlock 保证一致性，整个过程没有特权级切换。它不缓存时间值，每次读到的都是当前数据。",
      },
      {
        q: "用 seccomp 拦截 clock_gettime 系统调用，能拦住正常的 vDSO 路径吗？",
        options: ["能", "不能", "取决于架构", "只在 x86 上能"],
        answer: 1,
        explanation: "vDSO 路径不产生系统调用，seccomp 只看得到真正的系统调用入口。要限制这类行为，需要在沙箱里不映射 vDSO，或者拦截用户态函数本身。",
      },
    ],
    interview: [
      {
        q: "如何判断一个进程的 clock_gettime 走的是 vDSO 还是系统调用？",
        a: "先看映射：/proc/self/maps 里有 [vdso] 与 [vvar]，说明内核映射了 vDSO；再用 LD_SHOW_AUXV=1 确认 AT_SYSINFO_EHDR 非零。运行时验证用 perf trace 或 strace，如果一段高频 clock_gettime 完全没有对应的系统调用记录，基本可以判定走了 vDSO；反之如果每次都出现 syscall，说明解析失败或该时钟不受支持。进一步可以在 gdb 里检查 glibc 保存的函数指针，或者直接 dlsym(\"linux-vdso.so.1\", \"__vdso_clock_gettime\") 看是否成功。注意 CLOCK_PROCESS_CPUTIME_ID 这类时钟本来就不走 vDSO，用它做测试会得到错误结论。",
      },
      {
        q: "设计一个高频时间戳服务，如何避免时钟调用成为瓶颈？",
        a: "先量化：vDSO 的 clock_gettime 约二三十纳秒，百万次每秒就是几十毫秒的纯开销，还要加上缓存污染。第一步是减少调用次数，用采样代替全量打点，或者只在关键路径两端取时间。第二步是换时钟源，热路径用 CLOCK_MONOTONIC_COARSE，它读的是内核定期更新的粗粒度数据，更便宜，代价是精度受 tick 限制；需要高精度时再退回 MONOTONIC。第三步是批量化，每线程维护计数器与时间桶，定期汇总上报，避免每次事件都调用。最后要考虑观测本身的影响：打开 tracing 后时钟开销会放大，压测结论必须在不开启观测的条件下复现，否则优化的是测量工具而不是业务。",
      },
    ],
  },
  {
    id: "plt-got-lazy",
    trackId: "systems",
    module: "链接与加载",
    order: 0,
    chapter: "L14 / 延迟绑定",
    title: "PLT/GOT 与延迟绑定：加载期的账本",
    subtitle: "同一个 GOT 槽，可能在你第一次调用时才被填上。",
    difficulty: 4,
    minutes: 34,
    tags: ["PLT", "GOT", "延迟绑定", "RELRO", "BIND_NOW"],
    objectives: [
      "区分 JUMP_SLOT、GLOB_DAT 与 RELATIVE 的绑定时机",
      "解释 -z now 与 RELRO 的组合如何决定哪些页可写",
      "从重定位表估算启动期写入量、首次调用抖动与安全属性",
    ],
    concepts: [
      {
        type: "p",
        text: "链接器为每个外部函数调用生成一个 PLT 桩，为每个需要间接访问的符号生成一个 GOT 槽。PLT 是代码，只读；GOT 是数据，需要可写（至少在某些阶段）。函数符号对应 JUMP_SLOT 重定位，数据符号对应 GLOB_DAT，PIE 内部的指针修正用 RELATIVE。三种类型的绑定时机不一样，这正是延迟绑定能存在的原因。",
      },
      {
        type: "p",
        text: "延迟绑定的机制是一个精巧的约定：.got.plt 里每个函数槽的初值不是真实地址，而是指向对应 PLT 桩的第二条指令。第一次调用时，桩先跳到 GOT 槽，落回桩内的 push 指令，把重定位索引压栈，再跳回 PLT0；PLT0 压入 link_map 并调用 _dl_runtime_resolve。解析器找到真实地址后写回 GOT 槽，返回时直接跳过去，下次调用就只剩一次间接跳转。",
      },
      {
        type: "p",
        text: "GLOB_DAT 不能延迟。程序可能在任何时刻读取一个全局变量的地址，比如取 &errno 或把某个函数指针初始化到结构体里，加载器无法预知第一次使用的时间，所以数据符号在加载期就必须写好。RELATIVE 同理，PIE 里的内部指针在映射后就要修正，否则程序无法运行。能延迟的只有函数入口，因为只有真正调用时才需要目标。",
      },
      {
        type: "table",
        headers: ["绑定模式", "加载期解析", "启动成本", "运行时抖动"],
        rows: [
          ["lazy + 无 RELRO", "只解析数据与内部指针", "低", "每次首次调用都有解析开销"],
          ["lazy + partial RELRO", "同上，.got 只读", "低", "同上，安全属性略好"],
          ["now + partial RELRO", "解析全部函数", "高", "无"],
          ["now + full RELRO", "解析全部函数，GOT 全部只读", "最高", "无，且 GOT 不可写"],
        ],
      },
      {
        type: "p",
        text: "-z now 或设置 LD_BIND_NOW=1 会把所有 JUMP_SLOT 提前到加载期解析。启动变慢，但运行期不再有解析抖动，也让 full RELRO 成为可能：既然加载后不再需要写 GOT，就可以把整页标成只读。对长驻服务，这点启动成本通常能换来更稳定的尾延迟。",
      },
      {
        type: "p",
        text: "RELRO 分两级。partial RELRO 只把 .got 段标为只读，.got.plt 仍然可写，因为延迟绑定还要往里写；full RELRO 在 -z now 的前提下把 .got.plt 也保护起来。判断一个二进制用的是哪一级，看 readelf -l 里 GNU_RELRO 段覆盖了哪些节，以及 readelf -d 里有没有 BIND_NOW 标志。",
      },
      {
        type: "code",
        title: "观察重定位与保护属性",
        code: "readelf -r ./app        # .rela.dyn 与 .rela.plt，看类型与偏移\nreadelf -d ./app        # BIND_NOW、FLAGS、NEEDED\nreadelf -l ./app        # GNU_RELRO 覆盖范围，LOAD 段权限\nobjdump -d -j .plt ./app  # PLT 桩与 PLT0 的形态\n\n# 运行时观察绑定时机\nLD_DEBUG=bindings ./app\nLD_DEBUG=statistics ./app",
      },
      {
        type: "p",
        text: "首次调用抖动是延迟绑定最容易被忽视的代价。解析要做符号查找、可能触发缺页、还可能拿加载器的锁；单次成本从几百纳秒到几十微秒不等。实时音频、游戏渲染、交易撮合这类对尾延迟敏感的场景，会在启动后主动预热关键调用，或者直接用 -z now 把成本挪到启动阶段。",
      },
      {
        type: "p",
        text: "安全上，可写的 GOT 是经典利用链的落点：攻击者先获得一次任意写，再把某个 GOT 槽改成 system 或 ROP  gadget，下一次调用就完成了控制流劫持。full RELRO 把 GOT 变成只读，直接掐断这条路径；BIND_NOW 顺带消除了「解析期间 GOT 可写」的竞态窗口。但 RELRO 不保护栈、堆与函数指针表，它不是万能的。",
      },
      {
        type: "p",
        text: "ifunc 是一个例外。STT_GNU_IFUNC 符号的「地址」由一段解析函数在加载时计算，对应 IRELATIVE 重定位，必须先执行解析函数才能得到结果，因此无法延迟。CPU 特性检测、SIMD 实现选择都靠它，这也是某些库启动时明显变慢的原因之一。用 LD_DEBUG=bindings 能看到 ifunc 的选择发生在很早的阶段。",
      },
      {
        type: "p",
        text: "重定位表的体积常被低估。ELF64 下每个 JUMP_SLOT 与 GLOB_DAT 条目占 24 字节，大型 C++ 程序可以有几十万条，仅表就有几 MB；PIE 里的 RELATIVE 更多。DT_RELR 用位图加基址的方式压缩连续的 RELATIVE，链接选项 -z pack-relative-relocs 能显著缩小体积、减少启动时的写操作。老内核不支持时要回退，不能盲目开启。",
      },
      {
        type: "p",
        text: "观测绑定行为用 LD_DEBUG=bindings 看每次解析的目标，statistics 看重定位耗时；perf 采样如果看到大量 _dl_runtime_resolve 或 PLT0 的栈，说明延迟绑定仍在发生；对比 -z now 前后的启动时间与首次请求延迟，能给出直接的收益数字。不要凭「加了 now 就一定更快」下结论，短命进程可能反而更慢。",
      },
    ],
    exercise: {
      title: "重定位规划与延迟绑定轨迹",
      brief: "读取重定位表与绑定模式，判断每条重定位是加载期解析还是延迟解析，推导 RELRO 等级，再模拟调用序列中的首次绑定与快路径命中。",
      requirements: [
        "第一行读取 mode、relro 与重定位数 n，mode 为 lazy 或 now，relro 为 0 或 1",
        "随后 n 行：offset type symbol，offset 为十六进制，type 为 J、G 或 R，R 的符号写作 -",
        "G 与 R 总是 eager，J 在 now 下 eager、在 lazy 下 lazy",
        "按输入顺序输出序号、0x偏移、类型全名、符号与 eager 或 lazy，类型全名为 JUMP_SLOT、GLOB_DAT、RELATIVE",
        "输出 eager=数量 lazy=数量 relro=等级；relro 为 1 且 mode 为 now 时等级为 full，relro 为 1 且 mode 为 lazy 时为 partial，否则为 none",
        "读取调用数 m 与 m 个符号；符号不在表中输出 unresolved 符号",
        "lazy 的 J 首次调用输出 bind 符号 slot=重定位序号，其余情况输出 hit 符号",
        "最后输出 binds=次数 hits=次数",
      ],
      starter: "#include <cstdint>\n#include <iostream>\n#include <string>\n#include <vector>\n\nint main() {\n    std::string mode;\n    int relro = 0;\n    int n = 0;\n    if (!(std::cin >> mode >> relro >> n)) return 0;\n\n    for (int i = 0; i < n; ++i) {\n        std::string offsetText;\n        char type = 'G';\n        std::string symbol;\n        std::cin >> offsetText >> type >> symbol;\n        // TODO: 判断 eager 或 lazy 并输出。\n    }\n\n    // TODO: 输出汇总与调用轨迹。\n    return 0;\n}\n",
      solution: "#include <cstdint>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\nvoid printHex(std::uint64_t value) {\n    std::cout << \"0x\" << std::hex << std::nouppercase << value << std::dec;\n}\n\nstruct Reloc {\n    std::uint64_t offset = 0;\n    char type = 'G';\n    std::string symbol;\n    bool eager = true;\n};\n\nconst char* typeName(char type) {\n    if (type == 'J') return \"JUMP_SLOT\";\n    if (type == 'G') return \"GLOB_DAT\";\n    return \"RELATIVE\";\n}\n\nint main() {\n    std::string mode;\n    int relro = 0;\n    int n = 0;\n    if (!(std::cin >> mode >> relro >> n)) return 0;\n\n    std::vector<Reloc> relocs(static_cast<std::size_t>(n));\n    for (int i = 0; i < n; ++i) {\n        Reloc& reloc = relocs[static_cast<std::size_t>(i)];\n        std::string offsetText;\n        std::cin >> offsetText >> reloc.type >> reloc.symbol;\n        reloc.offset = std::stoull(offsetText, nullptr, 16);\n        reloc.eager = reloc.type != 'J' || mode == \"now\";\n        std::cout << (i + 1) << ' ';\n        printHex(reloc.offset);\n        std::cout << ' ' << typeName(reloc.type) << ' ' << reloc.symbol << ' '\n                  << (reloc.eager ? \"eager\" : \"lazy\") << '\\n';\n    }\n\n    int eagerCount = 0;\n    int lazyCount = 0;\n    for (const Reloc& reloc : relocs) {\n        if (reloc.eager) ++eagerCount; else ++lazyCount;\n    }\n\n    std::string relroLabel = \"none\";\n    if (relro != 0) relroLabel = (mode == \"now\") ? \"full\" : \"partial\";\n    std::cout << \"eager=\" << eagerCount << \" lazy=\" << lazyCount\n              << \" relro=\" << relroLabel << '\\n';\n\n    std::map<std::string, std::size_t> bySymbol;\n    for (std::size_t i = 0; i < relocs.size(); ++i) {\n        if (bySymbol.find(relocs[i].symbol) == bySymbol.end()) {\n            bySymbol[relocs[i].symbol] = i;\n        }\n    }\n\n    int m = 0;\n    std::cin >> m;\n    std::map<std::string, bool> bound;\n    int binds = 0;\n    int hits = 0;\n    for (int i = 0; i < m; ++i) {\n        std::string symbol;\n        std::cin >> symbol;\n        const auto it = bySymbol.find(symbol);\n        if (it == bySymbol.end()) {\n            std::cout << \"unresolved \" << symbol << '\\n';\n            continue;\n        }\n        const Reloc& reloc = relocs[it->second];\n        const bool lazy = reloc.type == 'J' && mode != \"now\";\n        if (lazy && !bound[symbol]) {\n            bound[symbol] = true;\n            ++binds;\n            std::cout << \"bind \" << symbol << \" slot=\" << (it->second + 1) << '\\n';\n        } else {\n            ++hits;\n            std::cout << \"hit \" << symbol << '\\n';\n        }\n    }\n\n    std::cout << \"binds=\" << binds << \" hits=\" << hits << '\\n';\n    return 0;\n}\n",
      hint: "eager 的判定是「type 不是 J 或者 mode 是 now」，两者满足其一即可。slot 用的是重定位表里的序号，不是 .rela.plt 内单独的编号，所以直接用下标加一。调用符号查表时要记住首次命中的那条重定位，后续调用查同一个符号仍然用它判断是否还能延迟。",
      success: "你已经把加载期的重定位账本算清楚。把这六课串起来，就是一次从 execve 到 main 的完整加载旅程。",
      tests: [
        {
          name: "lazy 与部分 RELRO",
          stdin: "lazy 1 4\n0x1000 J printf\n0x1008 G stdout\n0x1010 R -\n0x1018 J malloc\n3\nprintf\nprintf\nstdout\n",
          expected: "1 0x1000 JUMP_SLOT printf lazy\n2 0x1008 GLOB_DAT stdout eager\n3 0x1010 RELATIVE - eager\n4 0x1018 JUMP_SLOT malloc lazy\neager=2 lazy=2 relro=partial\nbind printf slot=1\nhit printf\nhit stdout\nbinds=1 hits=2\n",
        },
        {
          name: "now 与完全 RELRO",
          stdin: "now 1 3\n0x2000 J printf\n0x2008 J malloc\n0x2010 G errno\n2\nprintf\nmalloc\n",
          expected: "1 0x2000 JUMP_SLOT printf eager\n2 0x2008 JUMP_SLOT malloc eager\n3 0x2010 GLOB_DAT errno eager\neager=3 lazy=0 relro=full\nhit printf\nhit malloc\nbinds=0 hits=2\n",
        },
        {
          name: "lazy 无 RELRO 与未解析符号",
          stdin: "lazy 0 2\n0x3000 J puts\n0x3008 G stdin\n4\nputs\nputs\nstdin\nfopen\n",
          expected: "1 0x3000 JUMP_SLOT puts lazy\n2 0x3008 GLOB_DAT stdin eager\neager=1 lazy=1 relro=none\nbind puts slot=1\nhit puts\nhit stdin\nunresolved fopen\nbinds=1 hits=2\n",
        },
        {
          name: "综合：五条重定位与交错调用",
          stdin: "lazy 1 5\n0x4000 J read\n0x4008 G stdout\n0x4010 R -\n0x4018 J write\n0x4020 J close\n8\nwrite\nread\nclose\nwrite\nstdout\nread\nmissing\nclose\n",
          expected: "1 0x4000 JUMP_SLOT read lazy\n2 0x4008 GLOB_DAT stdout eager\n3 0x4010 RELATIVE - eager\n4 0x4018 JUMP_SLOT write lazy\n5 0x4020 JUMP_SLOT close lazy\neager=2 lazy=3 relro=partial\nbind write slot=4\nbind read slot=1\nbind close slot=5\nhit write\nhit stdout\nhit read\nunresolved missing\nhit close\nbinds=3 hits=4\n",
        },
        {
          name: "综合：now 无 RELRO 且零调用",
          stdin: "now 0 4\n0x5000 J open\n0x5008 G errno\n0x5010 R -\n0x5018 J close\n0\n",
          expected: "1 0x5000 JUMP_SLOT open eager\n2 0x5008 GLOB_DAT errno eager\n3 0x5010 RELATIVE - eager\n4 0x5018 JUMP_SLOT close eager\neager=4 lazy=0 relro=none\nbinds=0 hits=0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "为什么 -z now 有时反而更快",
      },
      {
        type: "p",
        text: "延迟绑定把解析成本摊到运行时，但每一次解析都可能拿加载器的锁、走符号查找、触发缺页，单次成本远高于一次普通函数调用。长驻服务里，这些成本落在请求路径上，表现为偶发的尾延迟尖刺；改成 now 之后，全部解析集中在启动阶段，符号表与重定位页在启动时就被读热，运行期不再有抖动。启动多几毫秒，换来尾延迟曲线平滑，通常是值得的。",
      },
      {
        type: "table",
        headers: ["场景", "建议", "理由"],
        rows: [
          ["长驻网络服务", "-z now -z relro", "消除运行期解析抖动，GOT 只读"],
          ["命令行工具", "默认 lazy", "启动快，多数符号用不到"],
          ["实时音视频", "now 并预热关键调用", "首帧不能有解析毛刺"],
          ["安全敏感组件", "full RELRO", "移除可写 GOT 攻击面"],
          ["插件热加载", "插件本身用 now", "加载失败尽早暴露"],
        ],
      },
    ],
    quiz: [
      {
        q: "在 lazy 模式下，哪一类重定位仍然会在加载期完成？",
        options: ["JUMP_SLOT", "GLOB_DAT", "只有 RELATIVE", "全部延迟"],
        answer: 1,
        explanation: "数据符号可能在任意时刻被取地址，无法预知首次使用时间，因此 GLOB_DAT 必须立即解析；RELATIVE 用于 PIE 内部指针修正，同样在加载期完成。只有函数入口的 JUMP_SLOT 可以延迟。",
      },
      {
        q: "要得到 full RELRO，需要哪些链接选项？",
        options: ["只需要 -z relro", "只需要 -z now", "同时使用 -z relro 与 -z now", "只需要 -fPIC"],
        answer: 2,
        explanation: "RELRO 把 GOT 标为只读的前提是加载后不再写它，而这要求所有函数符号在加载期解析完毕，也就是 -z now。只加 relro 得到的是 partial RELRO，.got.plt 仍然可写。",
      },
    ],
    interview: [
      {
        q: "线上服务启动慢、首个请求有抖动，如何判断和 PLT 延迟绑定有关？",
        a: "先分阶段计时：用 LD_DEBUG=statistics 看重定位条目数与耗时，用 perf 或 strace 看启动阶段的缺页与系统调用，用火焰图看首个请求里是否出现 _dl_runtime_resolve 或 PLT0 的栈。如果抖动只在首次调用某些外部函数时出现，之后消失，且 LD_DEBUG=bindings 能看到对应的绑定发生在请求路径上，基本可以确认。验证方式是对比 -z now 构建：启动时间可能增加几毫秒，但首个请求的 p99 应该明显下降。要注意排除其他一次性成本，比如首次访问配置文件、连接池预热、JIT 编译，否则容易把别的问题算到延迟绑定头上。",
      },
      {
        q: "解释 GOT 覆盖攻击的原理，以及 RELRO 的防御边界。",
        a: "GOT 里存的是外部符号的最终地址，程序通过它做间接跳转。攻击者如果拿到一次任意写原语，可以把某个函数的 GOT 槽改成 system 或 ROP gadget 的地址，等程序下一次调用该函数时就完成了控制流劫持，不需要泄露代码地址之外的信息。full RELRO 在加载完成后把 .got 与 .got.plt 一起标为只读，写操作会触发段错误，直接掐断这条链；partial RELRO 只保护 .got，延迟绑定的函数槽仍然可写。边界在于：RELRO 不保护栈上的返回地址、堆里的函数指针、C++ 虚表，也不阻止攻击者改数据而不是改控制流。它是降低利用面的一层，不是完整的缓解方案，需要和 canary、ASLR、CFI 一起看。",
      },
    ],
  },
];
