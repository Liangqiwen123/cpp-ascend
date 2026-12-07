// 系统篇补充课时 B：链接与加载 / ABI、安全与工具
// 纯 C++20 stdin/stdout，示例与习题均可直接交给 Native Lab 编译器运行。

export const SYSTEMS_LAB_PLUS_B_LESSONS = [
  {
    id: "init-fini",
    trackId: "systems",
    module: "链接与加载",
    title: "init 与 fini：构造、析构与加载器的时刻表",
    subtitle: "全局对象何时构造、按什么顺序析构，以及 dlopen 与 exit 如何改写这张时间表。",
    difficulty: 2,
    minutes: 32,
    tags: ["init_array", "fini_array", "atexit", "dlopen"],
    objectives: [
      "说清 .init_array/.fini_array 与 DT_INIT/DT_FINI 的触发时机",
      "解释同一翻译单元与跨翻译单元的构造顺序规则",
      "用 atexit 栈解释析构为何逆序，以及 exit 与 _exit 的差别",
      "判断 dlopen/dlclose 对构造与析构顺序的影响",
    ],
    concepts: [
      {
        type: "p",
        text: "程序启动时，内核把控制权交给动态加载器；加载器解析依赖、映射段、完成重定位，再把控制权交给入口 _start。_start 初始化 libc，依次跑预初始化数组、.init_array，最后调用 main。每个带构造函数的全局对象都会在 .init_array 里占一个函数指针槽，析构则通过 __cxa_atexit 注册到 atexit 栈。理解这条时间表，才能解释为什么日志对象在 main 之前就打印，以及为什么一个全局对象会在另一个对象析构后继续使用它。",
      },
      {
        type: "p",
        text: "同一翻译单元里，全局对象严格按定义顺序构造、逆序析构；跨翻译单元的顺序标准未规定，实际由链接器拼接 .init_array 的顺序决定，通常就是目标文件的链接顺序。依赖这种顺序就是静态初始化顺序问题（SIOF）。构造函数还支持 priority 属性：0 到 100 保留给实现，101 到 65535 可用，同一优先级内仍按出现顺序。priority 只影响构造，析构始终是构造的逆序，不会按优先级反向排。",
      },
      {
        type: "code",
        title: "三种注册构造与析构的方式",
        code: `struct Logger {
    Logger() { /* 先于 main 执行 */ }
    ~Logger() { /* 后于 main 执行 */ }
};
Logger g_logger;  // .init_array，跨 TU 次序由链接顺序决定

__attribute__((constructor(200))) void early() {
    // 更早的初始化，priority 数字小的先跑
}
__attribute__((destructor)) void late() {
    // 与 .fini_array 一起执行
}

// 运行期注册，LIFO：最后注册的最先执行
std::atexit([] { /* 时刻取决于注册点 */ });`,
      },
      {
        type: "table",
        headers: ["阶段", "触发点", "执行顺序"],
        rows: [
          ["加载器重定位", "exec 或 dlopen", "依赖先于使用者"],
          [".init_array", "映像映射完成后", "链接顺序，priority 升序"],
          ["main", "初始化完成后", "单线程起点"],
          [".fini_array / atexit", "exit 或 dlclose", "构造的逆序（LIFO）"],
          ["_exit / _Exit", "直接进内核", "不执行任何析构"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "构造期不要碰其他全局对象",
        text: "构造顺序跨翻译单元未定义，你无法保证依赖的对象已经构造完成。构造期只做不依赖外部状态的事，把需要协作的初始化推迟到 main，或改用函数内 static。",
      },
      {
        type: "p",
        text: "dlopen 的语义是：加载时立刻跑新模块的依赖与 .init_array；dlclose 在引用计数归零时跑 .fini_array，并按注册的逆序执行。但插件里注册的 atexit 回调不会随 dlclose 撤销——它们留在进程的 atexit 栈上，等到 exit 才执行，此时模块代码可能已被卸载。这是插件系统里最隐蔽的 use-after-unload。glibc 用 __cxa_atexit 保存模块句柄，能处理一部分场景，但不能完全依赖；插件应自己提供 shutdown，并在卸载前调用。",
      },
    ],
    deepDive: [
      { type: "h", text: "exit、_exit 与 fork" },
      {
        type: "p",
        text: "exit 会 flush stdio、跑 atexit 栈、跑 .fini_array，最后调用 _exit 进内核；_exit 与 _Exit 跳过全部清理。fork 出的子进程如果调用 exit，会把从父进程继承来的 stdio 缓冲区再 flush 一次，造成重复输出；子进程的正确做法是 _exit。同理，信号处理函数里只能调用异步信号安全的函数，exit 不在其中，在信号里 exit 可能死锁。",
      },
      {
        type: "p",
        text: "构造函数抛异常时，已经构造完成的部分会逆序析构，但 .init_array 抛出的异常会终止进程——main 还没开始，没有处理器能接住它。所以构造期只做不会失败的事，把可能失败的操作（打开文件、连接网络）挪到显式 init 函数里，让失败可以被 main 处理。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "析构顺序不是依赖顺序",
        text: "两个全局对象互相引用时，无论怎么排都会有一个先析构。把生命周期收进明确的 owner，或者用函数内 static 单例，让首次使用决定构造、程序结束决定析构，避免跨翻译单元的顺序赌博。",
      },
      {
        type: "p",
        text: "工程上还有一条经验：能编译期算出来的全局状态用 constexpr；必须运行期初始化的，收敛到少数显式 init 函数，由 main 按依赖顺序调用。把隐式初始化改成显式调用，也让测试可以反复初始化与清理。",
      },
    ],
    quiz: [
      {
        q: "同一翻译单元内依次定义全局对象 A、B，析构顺序是？",
        options: ["与构造同序", "与构造逆序", "按对象名字典序", "标准未定义"],
        answer: 1,
        explanation:
          "同一翻译单元内构造按定义顺序，析构按严格逆序；跨翻译单元才未定义。",
      },
      {
        q: "dlclose 之后，插件里用 atexit 注册的回调会怎样？",
        options: [
          "立即全部执行",
          "随模块卸载被自动移除",
          "留在进程的 atexit 栈上，exit 时可能调用已卸载的代码",
          "一定不会被执行",
        ],
        answer: 2,
        explanation:
          "atexit 栈属于整个进程，dlclose 不会清理它。回调里若访问已卸载模块的数据或代码，就是 use-after-unload。",
      },
    ],
    interview: [
      {
        q: "为什么函数内 static 能规避静态初始化顺序问题？",
        a: "C++11 起，函数内 static 在首次控制流经过定义点时构造，且初始化是线程安全的。构造发生在确定需要它之后，析构在 exit 时按注册逆序执行，生命周期与使用绑定，不依赖跨翻译单元的链接顺序。代价是每次访问多一次 guard 检查，通常被预测为不跳转；递归进入同一初始化是未定义行为。",
      },
      {
        q: "插件系统应该如何安全卸载？",
        a: "先停止向插件派发任务并 join 它的线程，再调用插件显式提供的 shutdown 取消定时器与回调，最后 dlclose。不要依赖 .fini_array 处理跨模块资源。注册的 atexit 应尽可能少，必须注册时用模块句柄配合 __cxa_atexit，确保卸载时被摘除，避免回调在代码已卸载后执行。",
      },
    ],
    exercise: {
      title: "加载与退出顺序模拟器",
      brief:
        "模拟一个进程的构造与析构日志：支持普通全局构造、dlopen 加载模块、dlclose 卸载模块，以及正常退出与快速退出。按真实顺序输出 init 与 fini 两条日志。",
      requirements: [
        "读取操作数 n，随后 n 行，每行一个操作",
        "I name 表示构造一个全局对象；L name 表示 dlopen 模块，模块名与对象名相同",
        "U name 表示 dlclose：该模块的对象按构造逆序析构，其他对象保持原有相对顺序",
        "E 表示 exit，剩余对象全部按逆序析构；X 表示 _exit，不执行任何析构",
        "输出 init: 与 fini: 两行，空列表写 none，名字之间用单个空格分隔",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<std::string> init_log;
    std::vector<std::string> fini_log;

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "I" || op == "L") {
            std::string name;
            std::cin >> name;
            // TODO: 记录构造，并把对象压入待析构栈
        } else if (op == "U") {
            std::string module;
            std::cin >> module;
            // TODO: 只析构该模块的对象，保持其余对象顺序
        } else if (op == "E") {
            // TODO: 逆序析构全部剩余对象
        } else if (op == "X") {
            // TODO: 快速退出，不执行析构
        }
    }

    std::cout << "init:";
    if (init_log.empty()) std::cout << " none";
    for (const std::string& name : init_log) std::cout << ' ' << name;
    std::cout << "\\n";

    std::cout << "fini:";
    if (fini_log.empty()) std::cout << " none";
    for (const std::string& name : fini_log) std::cout << ' ' << name;
    std::cout << "\\n";
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

struct Object {
    std::string name;
    std::string module;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Object> stack;
    std::vector<std::string> init_log;
    std::vector<std::string> fini_log;

    for (int i = 0; i < n; ++i) {
        std::string op;
        std::cin >> op;
        if (op == "I" || op == "L") {
            std::string name;
            std::cin >> name;
            init_log.push_back(name);
            stack.push_back({name, op == "L" ? name : std::string()});
        } else if (op == "U") {
            std::string module;
            std::cin >> module;
            std::vector<Object> kept;
            for (const Object& obj : stack) {
                if (obj.module != module) kept.push_back(obj);
            }
            for (auto it = stack.rbegin(); it != stack.rend(); ++it) {
                if (it->module == module) fini_log.push_back(it->name);
            }
            stack = kept;
        } else if (op == "E") {
            while (!stack.empty()) {
                fini_log.push_back(stack.back().name);
                stack.pop_back();
            }
        } else if (op == "X") {
            stack.clear();
        }
    }

    std::cout << "init:";
    if (init_log.empty()) std::cout << " none";
    for (const std::string& name : init_log) std::cout << ' ' << name;
    std::cout << "\\n";

    std::cout << "fini:";
    if (fini_log.empty()) std::cout << " none";
    for (const std::string& name : fini_log) std::cout << ' ' << name;
    std::cout << "\\n";
    return 0;
}`,
      hint: "把待析构对象放进一个栈里，每个对象记住自己属于哪个模块。dlclose 时从栈顶向下扫描，匹配模块的对象立即进入 fini 日志并从栈中删除；其余对象保持相对顺序。正常 exit 就是不断弹栈，快速退出直接清空。",
      success: "你已经能把构造、析构、dlopen 与 exit 放进同一条时间线。下一步，把插件里的 atexit 换成显式 shutdown，验证卸载顺序真的可控。",
      tests: [
        {
          name: "两个对象正常退出",
          stdin: "3\nI a\nI b\nE\n",
          expected: "init: a b\nfini: b a\n",
        },
        {
          name: "卸载插件后继续构造",
          stdin: "5\nI log\nL plugin\nU plugin\nI cache\nE\n",
          expected: "init: log plugin cache\nfini: plugin cache log\n",
        },
        {
          name: "快速退出不析构",
          stdin: "2\nI a\nX\n",
          expected: "init: a\nfini: none\n",
        },
      ],
    },
  },
  {
    id: "tls-model",
    trackId: "systems",
    module: "链接与加载",
    title: "TLS 访问模型：同一条访问的四条路径",
    subtitle: "在可执行文件、启动期共享库与 dlopen 插件里，thread_local 会被编译成完全不同的寻址序列。",
    difficulty: 3,
    minutes: 36,
    tags: ["TLS", "thread_local", "DTV", "dynamic-link"],
    objectives: [
      "说清四种 TLS 模型的寻址方式与适用边界",
      "解释 .tdata/.tbss、线程指针与 DTV 的关系",
      "判断 dlopen 插件为何不能用 initial-exec",
      "估算不同模型下的访问成本并做出取舍",
    ],
    concepts: [
      {
        type: "p",
        text: "thread_local 让每个线程拥有独立实例，但独立如何落地取决于模块怎么被加载。链接器把所有 TLS 变量合并成每模块一个 TLS 块，分为有初值的 .tdata 与零初始化的 .tbss；线程指针（x86-64 的 %fs、AArch64 的 TPIDR_EL0）指向每个线程的 TLS 区域。变量地址等于线程指针加模块偏移加变量偏移，这三个部分在哪一步确定，决定了访问要几条指令。",
      },
      {
        type: "p",
        text: "访问模型本质是偏移能否在链接期或加载期算死。local-exec 假设变量就在主可执行文件里，偏移在链接期固定，一条相对线程指针的 mov 就够；initial-exec 把偏移放进 GOT，加载时填好，多一次访存；local-dynamic 用于同一模块内多次访问，第一次调用 __tls_get_addr 拿到块地址后缓存；general-dynamic 最通用，每次都查 DTV，因为模块可能在运行期才出现。",
      },
      {
        type: "code",
        title: "线程局部变量与访问模型",
        code: `thread_local int tls_counter = 0;      // .tdata，每线程一份
thread_local std::string tls_name;     // 动态初始化，首次使用构造
thread_local char tls_buf[4096];       // .tbss，只占地址不占文件

void on_request() {
    ++tls_counter;                     // 无锁、无原子
    if (tls_name.empty()) tls_name = "worker";
}

// 模型由编译选项决定：
// -ftls-model=initial-exec`,
      },
      {
        type: "table",
        headers: ["模型", "寻址方式", "成本", "限制"],
        rows: [
          ["local-exec", "线程指针加链接期常量", "一条指令", "只能用于可执行文件"],
          ["initial-exec", "GOT 中的偏移", "一次额外访存", "模块必须启动时已加载"],
          ["local-dynamic", "模块内缓存加 __tls_get_addr", "首次调用后接近 IE", "仅同模块内有效"],
          ["general-dynamic", "每次 __tls_get_addr 查 DTV", "函数调用加查表", "任意模块，dlopen 安全"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "initial-exec 是插件加载失败的常见原因",
        text: "静态 TLS 预留空间有限，dlopen 的模块若被编译成 initial-exec，glibc 在空间不足时会直接拒绝加载，报 cannot allocate memory in static TLS block。插件、JNI 库等按需加载的 .so 应使用 general-dynamic，热路径改为缓存指针。",
      },
      {
        type: "p",
        text: "DTV 是动态线程向量：每个线程有一个数组，按模块 ID 索引，存放该模块 TLS 块的地址。general-dynamic 的 __tls_get_addr 做两件事：查 DTV 得到块基址，加上变量在块内的偏移。模块第一次被某个线程访问时会分配并填入 DTV 项，这正是它比 initial-exec 慢的原因。local-dynamic 缓存模块内偏移，避免重复查 DTV，但仍要处理模块基址。",
      },
      {
        type: "p",
        text: "动态初始化的 thread_local 需要 guard：编译器生成一个字节的 guard 变量，首次进入时调用 __cxa_guard_acquire，构造完成后 release；若构造抛异常，guard 被释放，下次重试。带析构的 thread_local 还会通过 __cxa_thread_atexit 注册回调，线程退出时逆序析构。这也意味着线程池里的长驻线程，其 TLS 对象生命周期与线程一样长，不要把请求级的大对象塞进去。",
      },
      {
        type: "p",
        text: "成本不是唯一维度。local-exec 最快，但把变量绑死在可执行文件里，破坏了共享库的通用性；很多发行版给主程序默认用 initial-exec，给共享库用 general-dynamic。对延迟敏感的热路径可以启动时把 TLS 地址取一次存进普通指针，之后按线程使用，既避开每次查表，也不依赖链接器模型。",
      },
    ],
    deepDive: [
      { type: "h", text: "TLS 块是怎么排布的" },
      {
        type: "p",
        text: "链接器按对齐要求依次放置 .tdata 与 .tbss 中的变量，算出每个变量的 tpoff（相对线程指针的偏移），并把整个块的大小写进 PT_TLS 段。加载器为每个线程分配静态 TLS 区，主程序与启动期库的块在这里；dlopen 的模块用动态 TLS，由 DTV 指向单独分配的块。线程指针并不总指向块首，x86-64 的 variant II 把 TP 放在块尾，所以偏移可以是负数。",
      },
      {
        type: "p",
        text: "对齐很容易被忽略：alignas(64) 的 thread_local 变量会强制整个块按 64 字节对齐，可能让每个线程多占几百字节，线程数上千时不是小数。另一个坑是 TLS 的构造顺序：同一线程内，不同模块的 thread_local 按首次使用顺序构造，析构按注册逆序，跨模块没有全局顺序。",
      },
      {
        type: "table",
        headers: ["场景", "推荐模型", "理由"],
        rows: [
          ["主可执行文件热路径", "local-exec", "一条指令，无 GOT 依赖"],
          ["启动即加载的 .so", "initial-exec", "加载期定偏移，成本可接受"],
          ["dlopen 插件", "general-dynamic", "运行期模块，必须能动态分配"],
          ["同模块内循环访问", "local-dynamic", "缓存块地址，减少查表"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测量，再选模型",
        text: "-ftls-model 的收益通常在个位数百分比，而错误选择会让插件直接加载失败。先用 perf 确认 TLS 访问真的是热点，再考虑缓存指针这种更可控的优化。",
      },
    ],
    quiz: [
      {
        q: "哪种模型要求模块在进程启动时就已经加载？",
        options: ["local-exec", "general-dynamic", "initial-exec", "local-dynamic"],
        answer: 2,
        explanation:
          "initial-exec 的偏移在加载期填入 GOT，dlopen 之后可能分不到静态 TLS 空间，因此不能用于按需加载的模块。",
      },
      {
        q: "general-dynamic 的一次访问需要做什么？",
        options: [
          "直接读线程指针加常量",
          "调用 __tls_get_addr 查 DTV 得到块地址",
          "读一次 GOT 中的偏移",
          "在编译期折叠成常量",
        ],
        answer: 1,
        explanation:
          "general-dynamic 必须支持运行期新增模块，所以每次访问都通过 __tls_get_addr 查动态线程向量，再叠加变量偏移。",
      },
    ],
    interview: [
      {
        q: "为什么共享库默认不用 local-exec？",
        a: "local-exec 的偏移是相对主程序 TLS 块的链接期常量，共享库无法预知自己会被映射到哪个进程、TLS 块位于何处，同一个 .so 还可能被多个进程加载。共享库要么用 initial-exec（启动期加载，GOT 存偏移），要么用 general-dynamic（运行期查 DTV）。前者快但限制 dlopen，后者通用但每次访问都要查表。",
      },
      {
        q: "线程池里的 thread_local 对象要注意什么？",
        a: "生命周期等于线程而不是请求，复用线程会让状态跨请求残留，必须显式重置。析构只在线程退出时发生，线程若永不退出，带析构的对象也不会析构，可能泄漏资源。动态初始化有一次性 guard 成本，热路径应在首次访问后缓存。不要在线程里持有指向已 dlclose 模块的 TLS 指针。",
      },
    ],
    exercise: {
      title: "TLS 模型裁决与访问成本",
      brief:
        "给定若干模块的类型、访问次数与是否走热路径，为每个模块选择 TLS 模型并计算总访问成本。插件在热路径上可以缓存块地址，第一次访问仍要付查表代价。",
      requirements: [
        "读取模块数 n，随后 n 行：name kind accesses hot",
        "kind 为 exe 时用 local-exec，每次访问成本 1",
        "kind 为 preload 时用 initial-exec，每次访问成本 2",
        "kind 为 plugin 时用 general-dynamic，每次成本 3；若 hot 为 1 且 accesses 大于 0，首次成本 3、之后每次 1",
        "按输入顺序输出 name: model cost，最后输出 total: 总成本",
      ],
      starter: `#include <iostream>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    long long total = 0;
    for (int i = 0; i < n; ++i) {
        std::string name;
        std::string kind;
        long long accesses = 0;
        int hot = 0;
        std::cin >> name >> kind >> accesses >> hot;

        std::string model;
        long long cost = 0;
        // TODO: 按 kind 选择模型并计算成本
        // TODO: plugin 且 hot 时走缓存路径

        total += cost;
        std::cout << name << ": " << model << ' ' << cost << "\\n";
    }
    std::cout << "total: " << total << "\\n";
    return 0;
}`,
      solution: `#include <iostream>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    long long total = 0;
    for (int i = 0; i < n; ++i) {
        std::string name;
        std::string kind;
        long long accesses = 0;
        int hot = 0;
        std::cin >> name >> kind >> accesses >> hot;

        std::string model;
        long long cost = 0;
        if (kind == "exe") {
            model = "local-exec";
            cost = accesses;
        } else if (kind == "preload") {
            model = "initial-exec";
            cost = accesses * 2;
        } else {
            model = "general-dynamic";
            if (hot == 1 && accesses > 0) {
                cost = accesses + 2;
            } else {
                cost = accesses * 3;
            }
        }

        total += cost;
        std::cout << name << ": " << model << ' ' << cost << "\\n";
    }
    std::cout << "total: " << total << "\\n";
    return 0;
}`,
      hint: "注意三个分支的成本公式不同：exe 是 accesses，preload 是 accesses 乘 2，plugin 的缓存路径是首次 3 加上其余每次 1，也就是 accesses 加 2。accesses 为 0 时不要套用缓存公式，否则会凭空多出 3。",
      success: "你已经能把模型选择翻译成可核算的成本。下一步，在真实产物上用 readelf 看 TLS 段，确认插件链接时没有被强制成 initial-exec。",
      tests: [
        {
          name: "可执行文件与启动期库",
          stdin: "2\napp exe 100 0\nlibcore preload 50 0\n",
          expected: "app: local-exec 100\nlibcore: initial-exec 100\ntotal: 200\n",
        },
        {
          name: "热插件与零访问插件",
          stdin: "2\nplug plugin 10 1\ncold plugin 0 1\n",
          expected: "plug: general-dynamic 12\ncold: general-dynamic 0\ntotal: 12\n",
        },
        {
          name: "三种模型混合",
          stdin: "3\nhot plugin 1000 1\ncold plugin 5 0\napp exe 7 0\n",
          expected: "hot: general-dynamic 1002\ncold: general-dynamic 15\napp: local-exec 7\ntotal: 1024\n",
        },
      ],
    },
  },
  {
    id: "calling-convention",
    trackId: "systems",
    module: "ABI、安全与工具",
    title: "调用约定：参数落在寄存器还是栈上",
    subtitle: "从 System V AMD64 到 AArch64，函数调用背后有一份精确到字节的搬运合同。",
    difficulty: 3,
    minutes: 38,
    tags: ["ABI", "SystemV", "registers", "stack-frame"],
    objectives: [
      "复述 System V AMD64 的整数与 SSE 参数寄存器顺序",
      "判断结构体按寄存器、寄存器对还是内存传递",
      "解释栈对齐、red zone 与返回值寄存器的约定",
      "对比 x86-64、AArch64 与 Windows x64 的差异",
    ],
    concepts: [
      {
        type: "p",
        text: "调用约定是编译器之间的合同：调用者把参数放到约定位置，被调用者知道去哪里取；返回值放在约定寄存器；谁清理栈、如何对齐栈指针，都有规定。合同不一致，函数能链接成功却在运行期读到垃圾，这是跨语言、跨编译器边界最常见的事故。extern \"C\" 只规定名字修饰，不改变参数传递规则，规则由目标平台的 psABI 决定。",
      },
      {
        type: "p",
        text: "System V AMD64 把参数分成两类：INTEGER 类（整数、指针、布尔）依次用 RDI、RSI、RDX、RCX、R8、R9，SSE 类（float、double）依次用 XMM0 到 XMM7。两类各自计数、互不占用，超出的参数从右往左压栈。返回值整数在 RAX（大整数用 RDX:RAX），浮点在 XMM0。调用前栈指针必须 16 字节对齐，call 压入返回地址后，被调用者看到的是 rsp 模 16 等于 8。",
      },
      {
        type: "code",
        title: "参数寄存器顺序（System V AMD64）",
        code: `long f(int a, int b, int c, int d, int e, int f6,
       int g, double x, double y);

// a → RDI   b → RSI   c → RDX
// d → RCX   e → R8    f6 → R9
// g → 栈    x → XMM0  y → XMM1

// 结构体按字段分类：
// 两个 8 字节整数 → RDI + RSI
// 超过 16 字节或非平凡拷贝 → 隐藏指针`,
      },
      {
        type: "table",
        headers: ["平台", "整数参数", "浮点参数", "返回值", "备注"],
        rows: [
          ["System V AMD64", "RDI RSI RDX RCX R8 R9", "XMM0-7", "RAX / XMM0", "16 字节栈对齐，128 字节 red zone"],
          ["Windows x64", "RCX RDX R8 R9", "XMM0-3", "RAX / XMM0", "调用者预留 32 字节 shadow space"],
          ["AArch64", "X0-X7", "V0-V7", "X0 / V0", "16 字节对齐，前 8 个参数成对分配"],
          ["x86 cdecl", "全部压栈", "栈", "EAX", "调用者清栈"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "结构体不要跨 ABI 裸传",
        text: "结构体的传递方式取决于大小、字段类型与是否有非平凡拷贝构造。同一个 struct 在 GCC 与 MSVC、在 x86-64 与 ARM64 上可能走完全不同的路径。跨语言边界应传指针加显式长度，或者拆成基本类型。",
      },
      {
        type: "p",
        text: "结构体分类规则值得单独记：大小超过 16 字节、含未对齐字段、含非平凡拷贝或析构，一律按内存传递，调用者在栈上构造副本或传隐藏指针。不超过 16 字节时，按每个 8 字节的分类结果分配寄存器：全整数用两个 INTEGER 寄存器，全浮点用两个 SSE 寄存器，混合则按字段顺序各取所需。空结构体在 C++ 里至少占 1 字节，作为基类会影响布局。",
      },
      {
        type: "p",
        text: "成员函数比自由函数多一个隐式参数 this，在 System V 里它占用第一个 INTEGER 寄存器，所以成员函数实际可用的整数寄存器少一个。返回大对象时，调用者分配空间并把指针作为隐藏的第一个参数（sret），这解释了为什么返回 std::string 的函数在汇编里看起来像 void f(std::string*, ...)。虚函数还多一次查表，但参数位置不变。",
      },
      {
        type: "p",
        text: "red zone 是叶子函数可用、返回地址之下 128 字节的区域，信号处理会破坏它，所以内核或信号敏感代码要加 -mno-red-zone。栈对齐同样关键：SSE 的 movaps 要求 16 字节对齐，错了就是 SIGSEGV；手写汇编调用 C++ 函数时要保证调用点 rsp 对齐，并遵守 callee-saved 寄存器的保存责任。",
      },
    ],
    deepDive: [
      { type: "h", text: "从源码到寄存器：一次调用的完整路径" },
      {
        type: "p",
        text: "调用者先计算参数，把前六个整数放进寄存器，其余压栈；参数里若有大型结构体，还要在栈上复制。然后 call 把返回地址压栈，被调用者保存 callee-saved 寄存器、调整栈帧、执行函数体，把返回值放进 RAX 或 XMM0，恢复现场后 ret。整个过程没有类型信息参与，类型只在编译期决定放哪里，运行期只剩字节。",
      },
      {
        type: "p",
        text: "变参函数是例外。System V 规定可变参数调用要把 AL 设为使用的 SSE 寄存器个数，因为被调用者不知道参数类型，只能靠 va_list 的寄存器保存区逐类读取。printf 会先把六个整数寄存器与八个 SSE 寄存器存进栈上的保存区，再按格式串解析，这也是它偏慢的原因之一。",
      },
      {
        type: "table",
        headers: ["参数形态", "传递位置", "易错点"],
        rows: [
          ["6 个以内整数", "RDI 到 R9", "第 7 个开始才是栈"],
          ["8 个以内浮点", "XMM0 到 XMM7", "与整数寄存器独立计数"],
          ["不超过 16 字节的 POD", "1 到 2 个寄存器", "字段顺序决定分类"],
          ["大于 16 字节或非平凡", "栈或隐藏指针", "复制构造可能抛异常"],
          ["变参", "寄存器加保存区", "AL 必须设为 SSE 个数"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "看汇编验证，而不是猜",
        text: "用 g++ -S 生成汇编，数一数参数到底进了哪些寄存器。面试里能说出第 7 个整数参数在栈上、成员函数的 this 占 RDI，比背概念更有说服力。",
      },
    ],
    quiz: [
      {
        q: "System V AMD64 下第 7 个整数参数放在哪里？",
        options: ["R10", "栈上", "XMM6", "复用 RDI"],
        answer: 1,
        explanation:
          "六个 INTEGER 寄存器用完后，后续整数参数从右往左压栈，而不是继续使用 R10 或其他寄存器。",
      },
      {
        q: "成员函数的第一个整数参数寄存器通常为什么不能给业务参数？",
        options: ["编译器保留", "this 指针占用", "返回值占用", "栈对齐需要"],
        answer: 1,
        explanation:
          "this 是隐式第一个参数，在 System V 中占 RDI，因此成员函数只剩 RSI 到 R9 五个整数参数寄存器。",
      },
    ],
    interview: [
      {
        q: "extern \"C\" 能保证跨编译器调用安全吗？",
        a: "它只关闭名字修饰，参数传递仍遵循平台 psABI。两边都遵循同一份 System V 或 AAPCS 时，基本类型与 POD 结构可以互通；但 C++ 的异常、RTTI、std::string 布局不在 ABI 覆盖范围内。跨边界只能传 C 兼容类型，并由同一套运行库管理内存，否则会出现一边 new 一边 free 的灾难。",
      },
      {
        q: "为什么返回大结构体的函数看起来多了一个参数？",
        a: "超过寄存器容量的返回对象由调用者分配空间，把地址作为隐藏的第一个参数（sret）传给被调用者。被调用者原地构造后返回该指针。这就是 RVO/NRVO 能省掉拷贝的底层原因，也解释了为什么返回对象的函数在 ABI 层面等价于 void f(T*, ...)。",
      },
    ],
    exercise: {
      title: "参数落位模拟器",
      brief:
        "按 System V AMD64 的简化规则，为函数参数分配位置：整数用六个 INTEGER 寄存器，double 用八个 SSE 寄存器，24 字节结构体按内存类放栈上，溢出部分依次占用栈空间。",
      requirements: [
        "读取参数个数 n，随后一行 n 个类型标记",
        "i 表示整数参数，依次使用 RDI、RSI、RDX、RCX、R8、R9，用完后放栈上",
        "d 表示 double，依次使用 XMM0 到 XMM7，用完后放栈上",
        "s 表示 24 字节结构体，始终放栈上，占 24 字节",
        "每个参数输出一行 arg编号: 位置，最后输出 stack: 栈字节数",
      ],
      starter: `#include <iostream>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    const char* int_regs[6] = {"RDI", "RSI", "RDX", "RCX", "R8", "R9"};
    int int_used = 0;
    int sse_used = 0;
    int stack_bytes = 0;

    for (int i = 0; i < n; ++i) {
        std::string type;
        std::cin >> type;
        std::cout << "arg" << i << ": ";
        // TODO: 按类型分配寄存器或栈槽
        std::cout << "\\n";
    }
    std::cout << "stack: " << stack_bytes << "\\n";
    return 0;
}`,
      solution: `#include <iostream>
#include <string>

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    const char* int_regs[6] = {"RDI", "RSI", "RDX", "RCX", "R8", "R9"};
    int int_used = 0;
    int sse_used = 0;
    int stack_bytes = 0;

    for (int i = 0; i < n; ++i) {
        std::string type;
        std::cin >> type;
        std::cout << "arg" << i << ": ";
        if (type == "i") {
            if (int_used < 6) {
                std::cout << int_regs[int_used++];
            } else {
                std::cout << "stack+" << stack_bytes;
                stack_bytes += 8;
            }
        } else if (type == "d") {
            if (sse_used < 8) {
                std::cout << "XMM" << sse_used++;
            } else {
                std::cout << "stack+" << stack_bytes;
                stack_bytes += 8;
            }
        } else {
            std::cout << "stack+" << stack_bytes;
            stack_bytes += 24;
        }
        std::cout << "\\n";
    }
    std::cout << "stack: " << stack_bytes << "\\n";
    return 0;
}`,
      hint: "整数与浮点各用一个计数器，互不影响。栈空间是一个连续递增的偏移，遇到 s 时一次加 24，遇到溢出的 i 或 d 时加 8。结构体始终走内存类，不因为寄存器还有空位就塞进去。",
      success: "你已经能手工完成一次参数落位。下一步，用 g++ -S 生成真实汇编，对照看看编译器把第 7 个参数放在了哪里。",
      tests: [
        {
          name: "全部落在寄存器",
          stdin: "3\ni i d\n",
          expected: "arg0: RDI\narg1: RSI\narg2: XMM0\nstack: 0\n",
        },
        {
          name: "整数寄存器溢出",
          stdin: "8\ni i i i i i i i\n",
          expected:
            "arg0: RDI\narg1: RSI\narg2: RDX\narg3: RCX\narg4: R8\narg5: R9\narg6: stack+0\narg7: stack+8\nstack: 16\n",
        },
        {
          name: "结构体与双精度混合",
          stdin: "4\nd s d s\n",
          expected:
            "arg0: XMM0\narg1: stack+0\narg2: XMM1\narg3: stack+24\nstack: 48\n",
        },
      ],
    },
  },
  {
    id: "vtable-layout",
    trackId: "systems",
    module: "ABI、安全与工具",
    title: "虚表布局：一个对象如何找到正确的函数",
    subtitle: "vptr、槽位顺序、覆盖与 thunk，决定了虚调用最终跳到哪一行代码。",
    difficulty: 3,
    minutes: 36,
    tags: ["vtable", "vptr", "RTTI", "Itanium-ABI"],
    objectives: [
      "画出单继承下 vptr 与虚表的槽位顺序",
      "判断覆盖与新增虚函数分别落在哪个槽",
      "解释构造与析构期间 vptr 的切换",
      "说清多重继承的多个 vptr 与 this 调整",
    ],
    concepts: [
      {
        type: "p",
        text: "含虚函数的对象通常在最前面放一个 vptr，指向该类的虚表；虚表是一组函数指针，槽位顺序由基类声明顺序决定。调用 p->f() 时，编译器生成取 vptr、按固定偏移取槽、间接调用三步，具体跳到哪个实现由对象动态类型决定。虚表放在只读数据段，每个多态类一份，所有实例共享；对象里只多了一个指针。",
      },
      {
        type: "p",
        text: "单继承的规则很整齐：派生类复制基类的槽位顺序，覆盖的函数替换同一槽的实现，新增的虚函数追加到末尾。因此槽位编号在整条继承链上保持稳定，基类指针不需要知道派生类就能调用。反过来，基类新增虚函数会让所有派生类槽位移动，二进制兼容性被破坏，这是库作者必须把虚表当作 ABI 管理的原因。",
      },
      {
        type: "code",
        title: "单继承的槽位与对象布局",
        code: `struct A {
    virtual void f();
    virtual void g();
    virtual ~A();
};
struct B : A {
    void f() override;   // 替换 A::f 的槽
    virtual void h();    // 追加到末尾
};

// B 的虚表（Itanium ABI，示意）
// [-1] typeinfo for B
// [ 0] B::f   [1] A::g
// [ 2] B::~B() complete   [3] B::~B() deleting
// [ 4] B::h
// 对象：[vptr][A 数据][B 数据]`,
      },
      {
        type: "table",
        headers: ["槽位", "内容", "说明"],
        rows: [
          ["-1", "typeinfo 指针", "dynamic_cast 与 typeid 的依据"],
          ["0 到 n", "虚函数指针", "按基类声明顺序，覆盖就地替换"],
          ["析构", "两个槽", "complete 与 deleting"],
          ["新增", "追加到末尾", "只有派生类静态类型能看到"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "构造与析构期间不要调虚函数",
        text: "构造基类子对象时 vptr 指向基类虚表，派生类部分还不存在；析构时 vptr 逐层退回。此时虚调用只会进基类版本，纯虚函数甚至直接 terminate。需要多态就放到构造完成后的显式 init。",
      },
      {
        type: "p",
        text: "多重继承下对象里会有多个 vptr，每个非主基类子对象一个，指向该子对象视角的虚表。把派生类指针转成第二基类指针时，编译器要加固定偏移调整 this；对应槽里存放 thunk，先调整 this 再跳到真实实现。所以多重继承的虚调用可能多几条指令，跨基类指针转换也不再是零成本。",
      },
      {
        type: "p",
        text: "RTTI 与虚表绑在一起：typeinfo 指针放在 vtable[-1]，dynamic_cast 先取 typeinfo 再沿继承图搜索，失败返回 nullptr 或抛 bad_cast。这也是 -fno-rtti 会同时禁掉 dynamic_cast 与 typeid 的原因。虚继承更复杂：虚基类子对象的位置要在运行期通过偏移表计算。",
      },
      {
        type: "p",
        text: "优化会改变这张图。编译器在能确定动态类型时做去虚化，把间接调用换成直接调用甚至内联；final 与 PGO/LTO 给了它更强的假设。理解虚表布局不在于手写 vtable，而在于知道哪些改动破坏 ABI、哪些调用无法被优化掉。",
      },
    ],
    deepDive: [
      { type: "h", text: "从 vptr 到 thunk：多重继承的真实开销" },
      {
        type: "p",
        text: "考虑 struct C : A, B，A 是主基类。C 对象布局是 vptr_A、A 数据、vptr_B、B 数据、C 数据。A* 指向对象首地址，B* 指向中间某个偏移。通过 B* 调用虚函数时，vtable 槽里的 thunk 先把 this 减去偏移还原成 C*，再跳转。调整量编译期已知，运行期只是一次加法和一次跳转，但破坏了内联与分支预测。",
      },
      {
        type: "p",
        text: "虚继承把共享基类子对象的位置推迟到运行期：对象里保存相对偏移，构造时由最派生类初始化虚基类。这也是虚继承的构造函数不能直接调用虚基类构造函数的原因，且布局在不同编译器间差异很大，几乎不能作为 ABI 边界。",
      },
      {
        type: "table",
        headers: ["场景", "调用成本", "能否去虚化"],
        rows: [
          ["单继承、静态类型已知", "可直接调用", "能"],
          ["单继承、通过基类指针", "一次间接跳转", "有 LTO/PGO 时可能"],
          ["多重继承、非主基类", "间接跳转加 thunk 调整", "较难"],
          ["final 类或 final 函数", "直接调用", "能"],
          ["跨 DSO 调用", "间接跳转，不能内联", "否"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "ABI 兼容从虚函数顺序开始",
        text: "给基类插入虚函数、调整声明顺序、改变析构可见性，都会改变槽位编号。对外发布的库，新增虚函数只能追加，或用非虚接口隔离变化。",
      },
    ],
    quiz: [
      {
        q: "派生类覆盖基类虚函数后，新实现放在虚表的哪个位置？",
        options: ["追加到末尾", "与基类相同的槽位", "新建一张虚表", "直接内联进对象"],
        answer: 1,
        explanation:
          "覆盖是就地替换同一槽的函数指针，这样基类指针按固定偏移调用时才能派发到派生类实现。",
      },
      {
        q: "vtable[-1] 通常存放什么？",
        options: ["析构函数指针", "typeinfo 指针", "基类 vptr", "引用计数"],
        answer: 1,
        explanation:
          "Itanium ABI 把 typeinfo 指针放在虚表前一个槽，dynamic_cast 与 typeid 依赖它完成运行期类型识别。",
      },
    ],
    interview: [
      {
        q: "为什么构造函数里调用虚函数不会派发到派生类？",
        a: "构造顺序是基类先于派生类，基类构造期间对象的动态类型仍是基类，vptr 指向基类虚表；派生类成员尚未构造，派发过去会访问未初始化内存。析构同理，vptr 逐层回退。标准因此规定构造与析构期间的虚调用只到当前构造层次，纯虚调用会直接 terminate。",
      },
      {
        q: "虚表是每个对象一份还是每个类一份？",
        a: "每个多态类一份，放在只读段；每个对象只多一个 vptr。多重继承时每个基类子对象视角需要一个 vptr，所以对象里可能有多个指针。虚表本身不包含数据成员，数据成员按声明顺序排在 vptr 之后，这也是空类至少占一字节的原因。",
      },
    ],
    exercise: {
      title: "虚表构建与派发模拟器",
      brief:
        "按单继承规则构建每个类的虚表：覆盖的函数留在原槽，新的虚函数追加到末尾。随后回答若干次虚调用查询，输出最终命中的实现。",
      requirements: [
        "读取类数 n，随后 n 行：name base m 以及 m 个虚函数名",
        "base 为减号表示根类；否则先复制基类虚表，再按顺序处理本类声明的虚函数",
        "函数名已存在则覆盖该槽，不存在则追加；实现名写成 类名::函数名",
        "读取查询数 q，随后 q 行：类名 函数名，输出 类名.函数名 -> 实现",
        "按声明顺序输出每个类的虚表，格式为 类名: 实现 实现",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

struct VTable {
    std::vector<std::string> names;
    std::vector<std::string> impls;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::unordered_map<std::string, VTable> tables;
    std::vector<std::string> order;

    for (int i = 0; i < n; ++i) {
        std::string name;
        std::string base;
        int m = 0;
        std::cin >> name >> base >> m;
        VTable table;
        // TODO: 继承基类槽位
        for (int j = 0; j < m; ++j) {
            std::string token;
            std::cin >> token;
            // TODO: 覆盖已有槽或追加新槽
        }
        tables[name] = table;
        order.push_back(name);
    }
    // TODO: 输出每个类的虚表
    // TODO: 处理查询并输出最终实现
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

struct VTable {
    std::vector<std::string> names;
    std::vector<std::string> impls;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::unordered_map<std::string, VTable> tables;
    std::vector<std::string> order;

    for (int i = 0; i < n; ++i) {
        std::string name;
        std::string base;
        int m = 0;
        std::cin >> name >> base >> m;

        VTable table;
        if (base != "-") {
            table = tables[base];
        }
        for (int j = 0; j < m; ++j) {
            std::string token;
            std::cin >> token;
            bool overridden = false;
            for (std::size_t slot = 0; slot < table.names.size(); ++slot) {
                if (table.names[slot] == token) {
                    table.impls[slot] = name + "::" + token;
                    overridden = true;
                    break;
                }
            }
            if (!overridden) {
                table.names.push_back(token);
                table.impls.push_back(name + "::" + token);
            }
        }
        tables[name] = table;
        order.push_back(name);
    }

    for (const std::string& name : order) {
        const VTable& table = tables[name];
        std::cout << name << ":";
        for (const std::string& impl : table.impls) std::cout << ' ' << impl;
        std::cout << "\\n";
    }

    int q = 0;
    std::cin >> q;
    for (int i = 0; i < q; ++i) {
        std::string cls;
        std::string fn;
        std::cin >> cls >> fn;
        std::string owner = "none";
        const VTable& table = tables[cls];
        for (std::size_t slot = 0; slot < table.names.size(); ++slot) {
            if (table.names[slot] == fn) {
                owner = table.impls[slot];
                break;
            }
        }
        std::cout << cls << "." << fn << " -> " << owner << "\\n";
    }
    return 0;
}`,
      hint: "派生类先整体复制基类的 names 与 impls，再逐条处理本类声明：在 names 里线性查找同名项，找到就改对应 impl，找不到就在两个数组末尾各追加一项。查询就是在这个数组里按名字找槽。",
      success: "你已经能手工重建虚表与派发结果。下一步，把同样的继承关系写成真实代码，用 g++ -fdump-lang-class 看看编译器生成的槽位是否一致。",
      tests: [
        {
          name: "单继承覆盖与新增",
          stdin: "2\nA - 2 f g\nB A 2 f h\n2\nB f\nB g\n",
          expected:
            "A: A::f A::g\nB: B::f A::g B::h\nB.f -> B::f\nB.g -> A::g\n",
        },
        {
          name: "三层继承",
          stdin: "3\nA - 2 f g\nB A 1 f\nC B 2 g h\n2\nC f\nC h\n",
          expected:
            "A: A::f A::g\nB: B::f A::g\nC: B::f C::g C::h\nC.f -> B::f\nC.h -> C::h\n",
        },
        {
          name: "先新增再覆盖",
          stdin: "2\nA - 1 f\nD A 2 h f\n1\nD h\n",
          expected: "A: A::f\nD: D::f D::h\nD.h -> D::h\n",
        },
      ],
    },
  },
  {
    id: "stack-unwind",
    trackId: "systems",
    module: "ABI、安全与工具",
    title: "栈展开：异常穿过帧时发生了什么",
    subtitle: "从抛出点到 catch，每一层栈帧都要按顺序完成清理，然后才轮到处理器。",
    difficulty: 3,
    minutes: 38,
    tags: ["exception", "unwind", "eh_frame", "RAII", "noexcept"],
    objectives: [
      "描述两阶段展开：先搜索处理器，再执行清理",
      "说清 .eh_frame、LSDA 与 personality routine 的分工",
      "判断 catch 命中前本帧的析构是否已经执行",
      "解释 noexcept 违反与跨 C 边界抛异常的后果",
    ],
    concepts: [
      {
        type: "p",
        text: "抛出异常后，运行期要做两件事：找到能接住它的 catch，以及把途经栈帧里已经构造的对象按逆序析构。这两件事分两阶段。第一阶段只看不拆：从抛出点沿调用栈向上，逐帧查询展开信息，判断该帧有没有匹配的处理器；找到后进入第二阶段，逐帧执行清理，最后跳到处理器。",
      },
      {
        type: "p",
        text: "编译器为每个函数生成展开信息，放在 .eh_frame（或 .debug_frame）里，描述当前 PC 对应哪个栈帧、返回地址存在哪里、哪些寄存器被保存。LSDA 记录 try 区间、catch 类型表与清理动作。personality routine 是运行库提供的回调，展开器每经过一帧就调用它，由它决定继续搜索、执行清理还是接管控制。",
      },
      {
        type: "code",
        title: "异常穿过两层帧",
        code: `void inner() {
    std::string buf(1024, 'x');   // 构造
    throw std::runtime_error("boom");
}                                 // 展开时 buf 析构

void middle() {
    Guard g;                      // 清理动作
    inner();                      // 异常穿过
}

int main() {
    try {
        middle();
    } catch (const std::exception& e) {
        // 到这里时，g 与 buf 都已经析构
    }
}`,
      },
      {
        type: "table",
        headers: ["阶段", "动作", "是否析构"],
        rows: [
          ["抛出", "分配异常对象", "否"],
          ["第一阶段", "逐帧查 LSDA，找匹配处理器", "否"],
          ["第二阶段", "向上执行清理", "是，逐帧逆序"],
          ["进入处理器", "清理完成后接管", "本帧已清理"],
          ["无匹配", "调用 std::terminate", "已展开的帧已清理"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "noexcept 不是优化提示，是契约",
        text: "标了 noexcept 的函数抛异常，运行期直接 std::terminate，不给 catch 机会。析构默认 noexcept，析构里抛异常几乎必然终止进程；移动构造标了 noexcept，vector 扩容才会选择移动而非拷贝。",
      },
      {
        type: "p",
        text: "catch 的匹配按声明顺序进行，而非最精确匹配：第一个类型兼容的 catch 胜出。基类 catch 能接住派生类异常，所以 catch (const std::exception&) 放在最前面会吞掉后面所有更具体的处理器。catch (...) 接住一切，但拿不到异常对象。异常对象的生命周期到最后一个处理器结束为止，重新 throw; 会继续传播原对象。",
      },
      {
        type: "p",
        text: "跨语言边界是高风险区。C 代码没有展开信息，异常穿过 C 帧会导致未定义行为，常常直接崩溃；JNI 边界必须把 C++ 异常翻译成 Java 异常再返回，不能让异常越过 JNI 函数。反过来，从 C 回调进 C++ 时，要在入口用 try/catch 包住函数体，把异常挡在边界内。",
      },
      {
        type: "p",
        text: "异常路径的开销主要在栈展开与类型匹配，正常路径几乎为零，这就是零成本异常。但展开信息会增加二进制体积，-fno-exceptions 能去掉这部分并禁止 throw，适合内核与嵌入式。RTTI 与异常可以只关其中一个。异步信号里抛异常、在栈已损坏时展开，都是未定义行为。",
      },
    ],
    deepDive: [
      { type: "h", text: "landing pad 与清理顺序" },
      {
        type: "p",
        text: "函数里可能有多个 try 区间和局部对象，编译器把它们组织成清理链：每个可能抛出的调用点关联一个 landing pad，pad 里按构造逆序调用析构，再根据展开器状态决定继续上抛还是进入 catch。同一函数内，析构顺序永远是构造的逆序，与异常从哪个调用点抛出无关。",
      },
      {
        type: "p",
        text: "如果析构函数自己抛异常，而此时已有异常在传播，就会同时存在两个活动异常，运行期调用 std::terminate。这就是析构不要抛异常的底层原因，不是风格建议。需要报告错误时，把操作拆成显式 close 并记录错误码，析构只做不会失败的事。",
      },
      {
        type: "table",
        headers: ["写法", "展开行为", "建议"],
        rows: [
          ["局部 RAII 对象", "自动逆序析构", "默认选择"],
          ["catch 后重新 throw", "保留原异常对象", "记录日志再抛"],
          ["noexcept 函数内抛出", "直接 terminate", "不要过度标注 noexcept"],
          ["析构中抛出", "已有活动异常时 terminate", "析构不抛"],
          ["异常穿过 C 帧", "未定义行为", "边界处捕获并翻译"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "进入 catch 时本帧已经清理完了",
        text: "处理器开始执行时，try 块内的局部对象都已析构，只有 try 块外、函数作用域内的对象还活着。若处理器需要访问某个资源，必须在 try 外持有，或提前转移所有权。",
      },
    ],
    quiz: [
      {
        q: "两阶段展开中，第一阶段做什么？",
        options: [
          "执行各帧的析构",
          "搜索匹配的处理器但不析构",
          "分配异常对象",
          "直接调用 terminate",
        ],
        answer: 1,
        explanation:
          "第一阶段只查询展开信息、寻找能接住异常的帧；确认有处理器后才进入第二阶段，真正展开并执行清理。",
      },
      {
        q: "进入 catch 时，本帧 try 块内的局部对象处于什么状态？",
        options: ["仍然存活", "已经按逆序析构", "只析构了一半", "状态未定义"],
        answer: 1,
        explanation:
          "本帧清理在处理器接管前完成，try 块内的 RAII 对象都已逆序析构，处理器不能再访问。",
      },
    ],
    interview: [
      {
        q: "为什么析构函数默认是 noexcept？",
        a: "析构常在栈展开过程中被调用，如果它再抛异常，就会出现两个同时活动的异常，标准规定此时调用 terminate。默认 noexcept 把这个约束写进类型系统，也让编译器能省略一部分展开信息。需要失败信息的析构应提供显式 close，把错误码交给调用者。",
      },
      {
        q: "异常穿过 JNI 或 C 回调会发生什么？",
        a: "C 代码没有为 C++ 异常准备展开信息，异常穿过 C 帧是未定义行为，通常表现为崩溃或栈损坏。JNI 规范要求所有异常在返回 Java 前被捕获并翻译成 Java 异常；C 回调进 C++ 时要在入口用 try/catch 包住，保证异常不越过边界，也不要跨边界抛到另一个运行库。",
      },
    ],
    exercise: {
      title: "栈展开与清理顺序",
      brief:
        "模拟一次异常从最内层帧向外传播：每经过一帧，先按构造逆序执行该帧的清理，再检查这一帧有没有处理器。命中则停止，否则一路展开到 terminate。",
      requirements: [
        "读取帧数 n，帧按从内到外排列",
        "每行格式为 name k c1...ck handler，k 是本帧清理对象个数，按构造顺序给出",
        "展开一帧时，清理对象按给出的逆序输出 fini: 对象名",
        "该帧 handler 为 1 时，清理后输出 caught: 帧名并结束",
        "所有帧都没有处理器时，输出 terminate",
      ],
      starter: `#include <iostream>
#include <string>
#include <vector>

struct Frame {
    std::string name;
    std::vector<std::string> cleanups;
    int handler = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Frame> frames(n);
    for (int i = 0; i < n; ++i) {
        int k = 0;
        std::cin >> frames[i].name >> k;
        frames[i].cleanups.resize(k);
        for (int j = 0; j < k; ++j) std::cin >> frames[i].cleanups[j];
        std::cin >> frames[i].handler;
    }

    // TODO: 从最内层帧开始，逆序执行清理
    // TODO: 命中处理器则输出 caught 并结束
    // TODO: 全部展开完输出 terminate
    return 0;
}`,
      solution: `#include <iostream>
#include <string>
#include <vector>

struct Frame {
    std::string name;
    std::vector<std::string> cleanups;
    int handler = 0;
};

int main() {
    int n = 0;
    if (!(std::cin >> n)) return 0;

    std::vector<Frame> frames(n);
    for (int i = 0; i < n; ++i) {
        int k = 0;
        std::cin >> frames[i].name >> k;
        frames[i].cleanups.resize(k);
        for (int j = 0; j < k; ++j) std::cin >> frames[i].cleanups[j];
        std::cin >> frames[i].handler;
    }

    for (int i = 0; i < n; ++i) {
        for (int j = static_cast<int>(frames[i].cleanups.size()) - 1; j >= 0; --j) {
            std::cout << "fini: " << frames[i].cleanups[j] << "\\n";
        }
        if (frames[i].handler == 1) {
            std::cout << "caught: " << frames[i].name << "\\n";
            return 0;
        }
    }
    std::cout << "terminate\\n";
    return 0;
}`,
      hint: "外层循环按输入顺序从内到外走，内层循环用反向迭代器执行清理。关键细节是同一个帧里先清理、再判断 handler：捕获帧自身的局部对象也在进入 catch 之前析构。任何一帧命中就立即结束，外层帧不受影响。",
      success: "你已经能手工重现一次栈展开。下一步，用 g++ -fdump-lang-class 之外的工具看 .eh_frame，或写一个 RAII 析构里打日志的程序，观察真实顺序。",
      tests: [
        {
          name: "中间帧捕获",
          stdin: "3\ninner 1 buf 0\nmiddle 2 a b 1\nmain 0 0\n",
          expected: "fini: buf\nfini: b\nfini: a\ncaught: middle\n",
        },
        {
          name: "无人捕获",
          stdin: "2\nworker 2 t1 t2 0\nmain 0 0\n",
          expected: "fini: t2\nfini: t1\nterminate\n",
        },
        {
          name: "抛出帧自己捕获",
          stdin: "1\nmain 1 guard 1\n",
          expected: "fini: guard\ncaught: main\n",
        },
      ],
    },
  },
  {
    id: "hardening",
    trackId: "systems",
    module: "ABI、安全与工具",
    title: "二进制加固：把利用链一环一环剪断",
    subtitle: "PIE、NX、Canary、RELRO、CFI 各自挡住哪一步，又各自留下什么缺口。",
    difficulty: 2,
    minutes: 34,
    tags: ["PIE", "ASLR", "canary", "RELRO", "CFI"],
    objectives: [
      "复述典型内存漏洞的利用链",
      "说清每种加固切断链条上的哪一环",
      "解释 full RELRO 与立即绑定的启动代价",
      "给出一份可以放进 CI 的检查清单",
    ],
    concepts: [
      {
        type: "p",
        text: "一次典型的栈溢出利用分几步：用越界写覆盖返回地址或函数指针；把控制流导向攻击者选定的位置；用 ROP 或 JOP 串联 gadget 绕过不可执行栈；再借信息泄漏绕过地址随机化。加固手段不是互相替代，而是分别切断其中一步，所以评估二进制时要问它让攻击者少了哪条路，而不是数勾。",
      },
      {
        type: "p",
        text: "PIE 让可执行文件变成位置无关的 ET_DYN，代码段与数据段一起参与 ASLR。非 PIE 的程序通常固定在 0x400000 附近，攻击者可以直接使用二进制里的 gadget 地址；开启 PIE 后必须先泄漏一个地址才能算出基址。注意 PIE 只随机化基址，段内相对偏移不变，泄漏一个代码指针就等于泄漏整个代码段布局。",
      },
      {
        type: "p",
        text: "NX 把栈和堆标记为不可执行，shellcode 无法原地运行，攻击者被迫转向 ROP。Canary 在函数入口把一个随机值写进栈帧，返回前校验，线性溢出必须先覆盖 canary 才能碰到返回地址；但 canary 防不了任意地址写、堆溢出，也防不了先泄漏再精确覆盖。FORTIFY_SOURCE 在编译期检查已知大小的缓冲区操作，必须配合优化才有实际效果。",
      },
      {
        type: "code",
        title: "一套典型的加固选项与检查",
        code: `-fstack-protector-strong     # 有数组或取地址局部变量的函数插 canary
-D_FORTIFY_SOURCE=2          # 需要 -O1 以上
-fPIE -pie                   # 位置无关可执行文件
-fvisibility=hidden          # 收窄导出符号
-Wl,-z,relro,-z,now          # full RELRO
-Wl,-z,noexecstack           # 不可执行栈

readelf -hW app | grep Type          # 期望 DYN
readelf -lW app | grep GNU_RELRO     # 期望存在
readelf -dW app | grep BIND_NOW      # 期望存在`,
      },
      {
        type: "table",
        headers: ["加固", "切断哪一步", "典型绕过"],
        rows: [
          ["NX", "栈上执行 shellcode", "ROP / JOP"],
          ["PIE 加 ASLR", "固定地址跳转", "一次信息泄漏"],
          ["Canary", "线性栈溢出", "泄漏 canary、跳过检查"],
          ["full RELRO", "覆写 GOT", "其他可写函数指针"],
          ["CFI", "伪造间接调用目标", "类型兼容的 gadget"],
          ["FORTIFY", "危险 libc 调用越界", "未优化、非 glibc 环境"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "检查全绿不等于安全",
        text: "加固只提高利用门槛，不修复漏洞本身。逻辑漏洞、供应链投毒、JIT 产生的可写可执行内存都不在覆盖范围内。真正的安全是输入校验、最小权限、沙箱与监控的叠加。",
      },
      {
        type: "p",
        text: "RELRO 保护的是 GOT。延迟绑定让 .got.plt 在第一次调用前可写，攻击者只要有一次任意写，就能把某个 GOT 项改成 system。partial RELRO 只保护 .got，full RELRO 在启动时解析全部符号（-z now 或 BIND_NOW），然后把整个 GOT 设为只读。代价是启动变慢，大型程序可能多出几十毫秒，这也是它默认不总是开启的原因。",
      },
      {
        type: "p",
        text: "CFI 针对间接调用：函数指针、虚函数、回调的目标在编译期不确定，攻击者改一个指针就能绕过 canary。CFI 给每个函数类型签名，间接调用前比较目标签名是否匹配，虚调用还要检查 vtable 槽。它通常需要全程序 LTO 做类型分析，代价是编译变慢、体积变大，并可能拒绝合法的跨模块回调，所以生产上常留显式逃生舱。",
      },
    ],
    deepDive: [
      { type: "h", text: "加固的代价与取舍" },
      {
        type: "p",
        text: "每项加固都有成本：canary 增加函数序言与尾声的指令，占用一个寄存器或 TLS 槽；full RELRO 把重定位全部提前，拖慢启动；CFI 需要 LTO，编译时间与产物体积都上升；FORTIFY 依赖内联与已知大小，对指针算术无能为力。工程上要按威胁模型排序：面向网络的解析器优先 full RELRO 加 canary 加 CFI，本地小工具可以只开 PIE 与 NX。",
      },
      {
        type: "p",
        text: "检查应该自动化。把 readelf 断言写进构建脚本：ELF 类型必须是 DYN、存在 GNU_RELRO、动态段有 BIND_NOW、符号表有 __stack_chk_fail、GNU_STACK 不可执行、导出符号数量在预期范围。任一项失败就让 CI 红掉，比上线前人工跑一遍检查脚本可靠得多。",
      },
      {
        type: "table",
        headers: ["检查项", "命令", "期望"],
        rows: [
          ["文件类型", "readelf -h", "DYN"],
          ["RELRO", "readelf -l", "存在 GNU_RELRO"],
          ["立即绑定", "readelf -d", "BIND_NOW"],
          ["栈保护", "readelf -s", "__stack_chk_fail"],
          ["栈可执行", "readelf -l", "GNU_STACK 无 E"],
          ["导出面", "nm -D", "数量受控"],
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先修漏洞，再谈加固",
        text: "加固不能让一个有漏洞的程序变安全，只能让利用更难。修复越界与释放后使用，永远优先于加编译选项。",
      },
    ],
    quiz: [
      {
        q: "full RELRO 的主要代价是什么？",
        options: [
          "运行期变慢",
          "启动时解析全部符号",
          "二进制体积翻倍",
          "不能使用动态库",
        ],
        answer: 1,
        explanation:
          "full RELRO 打开立即绑定，启动阶段解析所有动态符号并把 GOT 设为只读，因此增加的是启动时间。",
      },
      {
        q: "攻击者想在栈上执行 shellcode，首先被哪项挡住？",
        options: ["PIE", "NX", "Canary", "RELRO"],
        answer: 1,
        explanation:
          "NX 让栈与堆不可执行，shellcode 无法原地运行，攻击者只能转向 ROP 之类的代码复用技术。",
      },
    ],
    interview: [
      {
        q: "PIE 和 ASLR 是一回事吗？",
        a: "不是。ASLR 是内核把栈、堆、映射库随机化的机制；PIE 让可执行文件本身成为可重定位的 ET_DYN，从而能被 ASLR 随机化基址。没有 PIE 时，主程序代码段固定在链接地址，ASLR 对其他区域仍然有效。两者要配合，并且都需要防住信息泄漏才有意义。",
      },
      {
        q: "canary 能被绕过吗？",
        a: "能。常见方式包括通过格式化字符串或越界读泄漏 canary，覆盖不经过 canary 的指针比如函数指针或 GOT，利用不检查 canary 的线程栈，或者直接攻击堆。canary 只提高线性栈溢出的门槛，不能替代边界检查与 CFI。",
      },
    ],
    exercise: {
      title: "二进制加固评分",
      brief:
        "读取一份二进制的加固开关，按权重计算得分，给出等级、风险标记与缺失项。缺失项按权重从高到低排列，同权重按名字字典序。",
      requirements: [
        "读取开关数 n，随后 n 行：名称 取值，取值为 0 或 1",
        "权重：PIE、NX、CANARY 各 2 分，RELRO、FORTIFY、CFI 各 1 分",
        "得分大于等于 8 为 strong，大于等于 5 为 moderate，否则 weak",
        "PIE 与 CANARY 同时为 0 时 risk 为 high，否则为 normal",
        "输出 score、level、risk、missing 四行；无缺失时写 none",
      ],
      starter: `#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

int main() {
    std::unordered_map<std::string, int> weight = {
        {"PIE", 2}, {"NX", 2}, {"CANARY", 2},
        {"RELRO", 1}, {"FORTIFY", 1}, {"CFI", 1},
    };
    std::vector<std::string> flags = {"PIE", "NX", "CANARY", "RELRO", "FORTIFY", "CFI"};
    std::unordered_map<std::string, int> value;

    int n = 0;
    if (!(std::cin >> n)) return 0;
    for (int i = 0; i < n; ++i) {
        std::string name;
        int on = 0;
        std::cin >> name >> on;
        value[name] = on;
    }

    int score = 0;
    std::vector<std::string> missing;
    // TODO: 累计得分并收集缺失项
    // TODO: 按权重降序、同权重按名字升序排序
    // TODO: 输出 score、level、risk、missing
    return 0;
}`,
      solution: `#include <algorithm>
#include <iostream>
#include <string>
#include <unordered_map>
#include <vector>

int main() {
    std::unordered_map<std::string, int> weight = {
        {"PIE", 2}, {"NX", 2}, {"CANARY", 2},
        {"RELRO", 1}, {"FORTIFY", 1}, {"CFI", 1},
    };
    std::vector<std::string> flags = {"PIE", "NX", "CANARY", "RELRO", "FORTIFY", "CFI"};
    std::unordered_map<std::string, int> value;

    int n = 0;
    if (!(std::cin >> n)) return 0;
    for (int i = 0; i < n; ++i) {
        std::string name;
        int on = 0;
        std::cin >> name >> on;
        value[name] = on;
    }

    int score = 0;
    std::vector<std::string> missing;
    for (const std::string& flag : flags) {
        if (value[flag] == 1) {
            score += weight[flag];
        } else {
            missing.push_back(flag);
        }
    }

    std::sort(missing.begin(), missing.end(),
              [&](const std::string& a, const std::string& b) {
                  if (weight[a] != weight[b]) return weight[a] > weight[b];
                  return a < b;
              });

    std::string level = score >= 8 ? "strong" : (score >= 5 ? "moderate" : "weak");
    bool critical = value["PIE"] == 0 && value["CANARY"] == 0;

    std::cout << "score: " << score << "\\n";
    std::cout << "level: " << level << "\\n";
    std::cout << "risk: " << (critical ? "high" : "normal") << "\\n";
    std::cout << "missing:";
    if (missing.empty()) std::cout << " none";
    for (const std::string& flag : missing) std::cout << ' ' << flag;
    std::cout << "\\n";
    return 0;
}`,
      hint: "按固定的六项顺序遍历，开着的加权重，关着的进缺失列表。排序用带捕获的 lambda 比较器：权重不同时权重大的在前，权重相同时比较名字。风险标记与得分相互独立，不要混进 level 的判断。",
      success: "你已经能把加固开关换算成可比较的分数。下一步，把同样的断言写成脚本接进构建，让缺失的 RELRO 或 canary 在合并前就暴露。",
      tests: [
        {
          name: "全部开启",
          stdin: "6\nPIE 1\nNX 1\nCANARY 1\nRELRO 1\nFORTIFY 1\nCFI 1\n",
          expected: "score: 9\nlevel: strong\nrisk: normal\nmissing: none\n",
        },
        {
          name: "缺少地址随机化与栈保护",
          stdin: "6\nPIE 0\nNX 1\nCANARY 0\nRELRO 1\nFORTIFY 0\nCFI 0\n",
          expected:
            "score: 3\nlevel: weak\nrisk: high\nmissing: CANARY PIE CFI FORTIFY\n",
        },
        {
          name: "缺少 RELRO 与 CFI",
          stdin: "6\nPIE 1\nNX 1\nCANARY 1\nRELRO 0\nFORTIFY 1\nCFI 0\n",
          expected: "score: 7\nlevel: moderate\nrisk: normal\nmissing: CFI RELRO\n",
        },
      ],
    },
  },
];
