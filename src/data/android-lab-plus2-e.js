// Native Lab · Android 扩容 E 组：动态注册与 JNI 引用生命周期
// 三节都归入 curriculum.js 的 android-jni（构建与 JNI 边界）。
// 练习不依赖 jni.h 与 Android 运行时：用纯 C++20 模拟注册表、引用寿命与局部引用表。
// 字符串一律使用双引号，不使用模板字面量。

export const ANDROID_LAB_PLUS2_E_LESSONS = [
  {
    id: "jni-register", trackId: "android", chapter: "16 / JNI",
    title: "动态注册：RegisterNatives 与签名表",
    subtitle: "名字对了不等于绑定对了，签名才是 native 方法的身份证。",
    difficulty: 3, minutes: 26,
    tags: ["JNI", "RegisterNatives", "JNI_OnLoad", "方法签名", "符号名"],
    objectives: [
      "说清静态注册与动态注册各自的绑定时机与失败暴露位置",
      "解释 JNI 符号名的转义规则，以及重载为什么需要长符号",
      "用名字与签名的组合定位 RegisterNatives 的匹配错误，并写出带返回值检查的 JNI_OnLoad",
    ],
    concepts: [
      { type: "p", text: "静态注册与动态注册都在做同一件事：把 Java 的 native 方法声明和 C/C++ 函数地址对上。静态注册依赖符号名，函数名必须严格写成 Java_包名_类名_方法名，由链接器导出；动态注册在 JNI_OnLoad 里调用 RegisterNatives，把名字、签名、函数指针组成数组显式交给虚拟机。前者由构建工具生成头文件，后者把绑定关系写进代码，失败暴露的时机完全不同。" },
      { type: "code", title: "真实 API：一次注册两个方法", code: "static const JNINativeMethod kMethods[] = {\n    {\"load\", \"(Ljava/lang/String;)I\", reinterpret_cast<void*>(nativeLoad)},\n    {\"save\", \"(I[B)V\", reinterpret_cast<void*>(nativeSave)},\n};\n\nextern \"C\" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {\n    JNIEnv* env = nullptr;\n    if (vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK) {\n        return JNI_ERR;\n    }\n    jclass cls = env->FindClass(\"com/example/NativeBridge\");\n    if (cls == nullptr) return JNI_ERR;\n    if (env->RegisterNatives(cls, kMethods, 2) != JNI_OK) return JNI_ERR;\n    return JNI_VERSION_1_6;\n}" },
      { type: "h", text: "符号名会做转义" },
      { type: "p", text: "静态注册的符号名不是简单拼接。包名里的点与斜杠都变成下划线；类名或方法名里已有的下划线要写成 _1，分号写成 _2，左方括号写成 _3，非 ASCII 字符写成 _0xxxx。于是 com/example/NativeBridge.get_value 对应的短符号是 Java_com_example_NativeBridge_get_1value。手写这个字符串几乎没有意义，应该让 javac -h 生成。" },
      { type: "p", text: "重载是静态注册的硬伤。短符号不携带参数信息，两个同名 native 方法会抢同一个符号；javac -h 会为每个重载额外生成带参数后缀的长符号，虚拟机先找短名再找长名。只要有一个符号写错，运行期就是 UnsatisfiedLinkError，而且错误信息里通常只有方法名，没有你期望的行号。" },
      { type: "callout", tone: "warn", title: "动态注册最常见的失败是签名写错", text: "RegisterNatives 的匹配键是方法名加签名的精确字符串。把 (I)V 写成 (J)V 不会编译报错，只会在注册时返回非零，随后 System.loadLibrary 抛 UnsatisfiedLinkError。签名应当从 javap -s 或 javac -h 的输出里复制，不要凭记忆手写。" },
      { type: "p", text: "RegisterNatives 是覆盖式的。对同一个类再次注册同名同签名的方法，旧绑定会被直接替换，返回值仍然是 0；这既是热替换与插件化的基础，也是重复注册悄悄改变行为的来源。UnregisterNatives 会解除一个类的全部绑定，之后调用抛 UnsatisfiedLinkError，正常业务代码不应依赖它。" },
      { type: "h", text: "FindClass 与类加载器" },
      { type: "p", text: "JNI_OnLoad 由系统在加载 so 时调用，此时 FindClass 走的是系统类加载器，找不到应用自己的类。常见做法是由 Java 层把 Class 对象传进 native 再注册，或者在 JNI_OnLoad 里通过 Class.forName 指定应用类加载器。注册成功后缓存的 jclass 必须用 NewGlobalRef 提升，不能直接保存局部引用。" },
      {
        type: "table",
        headers: ["场景", "静态注册", "动态注册"],
        rows: [
          ["绑定时机", "加载时按符号名解析", "JNI_OnLoad 里显式登记"],
          ["失败暴露", "首次调用才报 UnsatisfiedLinkError", "加载库时立即失败"],
          ["重载方法", "需要长符号，手写易错", "名字加签名，天然区分"],
          ["混淆与改名", "符号名随包名变化，脆弱", "字符串集中维护，但要 keep 规则"],
        ],
      },
      { type: "p", text: "选择建议：方法少、名字稳定、团队习惯用生成头文件，静态注册足够；方法多、要统一入口、需要按 ABI 或版本分支、希望启动时校验签名，选动态注册。动态注册的代价是 JNI_OnLoad 必须正确返回版本号，任何一步失败都会让整个 loadLibrary 失败。" },
      { type: "code", title: "注册失败时立刻报错，不留半注册状态", code: "const jint rc = env->RegisterNatives(cls, kMethods, kMethodCount);\nif (rc != JNI_OK) {\n    __android_log_print(ANDROID_LOG_ERROR, \"NativeLab\", \"RegisterNatives: %d\", rc);\n    return JNI_ERR;\n}" },
      { type: "p", text: "另一个容易忽略的细节：JNINativeMethod 里的函数指针类型是 void*，C++ 里必须用 reinterpret_cast，不能直接赋值。注册数组通常声明为 static const，生命周期覆盖整个进程，不要用栈上的临时数组；函数指针指向的函数也要保证在库卸载前一直有效。" },
    ],
    exercise: {
      title: "注册表与签名匹配",
      brief: "浏览器沙箱里没有 JVM，这里用一张 (名字, 签名) 表模拟 native 方法登记：declare 是 Java 侧的 native 声明，register 对应 RegisterNatives，static 对应按符号名解析，call 是一次跨边界调用。真实代码里，匹配失败会变成 UnsatisfiedLinkError。",
      requirements: [
        "读取操作数 q，随后 q 条操作：declare 名字 签名、register 名字 签名 函数名、static 名字 函数名、call 名字 签名、unregister",
        "声明以名字与签名的组合为键；重复声明输出 duplicate，保留原记录",
        "register 只对已声明的方法生效：未声明输出 no-such-method，首次绑定输出 ok，覆盖已有绑定输出 replaced",
        "static 按名字查找：唯一声明绑定并输出 ok 与签名，多个同名声明输出 ambiguous 与数量，没有声明输出 no-such-method",
        "call 未声明输出 no-such-method，已声明未绑定输出 unsatisfied，已绑定输出 ok 与函数名",
        "unregister 清除全部绑定并输出数量；结束时输出 summary 与 calls 两行统计",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n\n// 用一张 (name, signature) 表模拟 JVM 的 native 方法登记。\n// register 对应 RegisterNatives，static 对应按符号名解析。\nclass NativeRegistry {\npublic:\n    void declare(const std::string& name, const std::string& sig) {\n        // TODO: 已存在同名同签名输出 duplicate，否则登记为未绑定并输出 ok\n        (void)name;\n        (void)sig;\n    }\n\n    void registerMethod(const std::string& name, const std::string& sig,\n                        const std::string& fn) {\n        // TODO: 未声明输出 no-such-method；覆盖已有绑定输出 replaced；否则 ok\n        (void)name;\n        (void)sig;\n        (void)fn;\n    }\n\n    void staticBind(const std::string& name, const std::string& fn) {\n        // TODO: 按名字统计重载：0 个 no-such-method，多个 ambiguous，唯一则绑定\n        (void)name;\n        (void)fn;\n    }\n\n    void call(const std::string& name, const std::string& sig) {\n        // TODO: 未声明 no-such-method；未绑定 unsatisfied；否则 ok 加函数名\n        (void)name;\n        (void)sig;\n    }\n\n    void unregister() {\n        // TODO: 清除所有绑定并输出数量\n    }\n\n    void summary() const {\n        // TODO: 输出 summary 与 calls 两行\n        (void)entries_;\n        (void)okCalls_;\n        (void)failedCalls_;\n    }\n\nprivate:\n    using Key = std::pair<std::string, std::string>;\n    struct Entry {\n        bool bound = false;\n        std::string fn;\n    };\n    std::map<Key, Entry> entries_;\n    int okCalls_ = 0;\n    int failedCalls_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    NativeRegistry registry;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"declare\") {\n            std::string name;\n            std::string sig;\n            std::cin >> name >> sig;\n            registry.declare(name, sig);\n        } else if (op == \"register\") {\n            std::string name;\n            std::string sig;\n            std::string fn;\n            std::cin >> name >> sig >> fn;\n            registry.registerMethod(name, sig, fn);\n        } else if (op == \"static\") {\n            std::string name;\n            std::string fn;\n            std::cin >> name >> fn;\n            registry.staticBind(name, fn);\n        } else if (op == \"call\") {\n            std::string name;\n            std::string sig;\n            std::cin >> name >> sig;\n            registry.call(name, sig);\n        } else if (op == \"unregister\") {\n            registry.unregister();\n        }\n    }\n    registry.summary();\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <string>\n#include <utility>\n\n// 用一张 (name, signature) 表模拟 JVM 的 native 方法登记。\n// 真实代码里 register 对应 RegisterNatives，static 对应按符号名解析。\nclass NativeRegistry {\npublic:\n    void declare(const std::string& name, const std::string& sig) {\n        const Key key{name, sig};\n        if (entries_.find(key) != entries_.end()) {\n            std::cout << \"declare \" << name << sig << \": duplicate\\n\";\n            return;\n        }\n        entries_.emplace(key, Entry{});\n        std::cout << \"declare \" << name << sig << \": ok\\n\";\n    }\n\n    void registerMethod(const std::string& name, const std::string& sig,\n                        const std::string& fn) {\n        auto it = entries_.find(Key{name, sig});\n        if (it == entries_.end()) {\n            std::cout << \"register \" << name << sig << \" -> \" << fn\n                      << \": no-such-method\\n\";\n            return;\n        }\n        const bool replaced = it->second.bound;\n        it->second.bound = true;\n        it->second.fn = fn;\n        std::cout << \"register \" << name << sig << \" -> \" << fn << \": \"\n                  << (replaced ? \"replaced\" : \"ok\") << \"\\n\";\n    }\n\n    void staticBind(const std::string& name, const std::string& fn) {\n        int matches = 0;\n        Key only{};\n        for (const auto& item : entries_) {\n            if (item.first.first == name) {\n                ++matches;\n                only = item.first;\n            }\n        }\n        if (matches == 0) {\n            std::cout << \"static \" << name << \" -> \" << fn\n                      << \": no-such-method\\n\";\n            return;\n        }\n        if (matches > 1) {\n            std::cout << \"static \" << name << \" -> \" << fn << \": ambiguous \"\n                      << matches << \"\\n\";\n            return;\n        }\n        Entry& entry = entries_.at(only);\n        entry.bound = true;\n        entry.fn = fn;\n        std::cout << \"static \" << name << \" -> \" << fn << \": ok \" << only.second\n                  << \"\\n\";\n    }\n\n    void call(const std::string& name, const std::string& sig) {\n        auto it = entries_.find(Key{name, sig});\n        if (it == entries_.end()) {\n            ++failedCalls_;\n            std::cout << \"call \" << name << sig << \": no-such-method\\n\";\n            return;\n        }\n        if (!it->second.bound) {\n            ++failedCalls_;\n            std::cout << \"call \" << name << sig << \": unsatisfied\\n\";\n            return;\n        }\n        ++okCalls_;\n        std::cout << \"call \" << name << sig << \": ok \" << it->second.fn << \"\\n\";\n    }\n\n    void unregister() {\n        int cleared = 0;\n        for (auto& item : entries_) {\n            if (item.second.bound) {\n                item.second.bound = false;\n                item.second.fn.clear();\n                ++cleared;\n            }\n        }\n        std::cout << \"unregister: cleared \" << cleared << \"\\n\";\n    }\n\n    void summary() const {\n        int bound = 0;\n        for (const auto& item : entries_) {\n            if (item.second.bound) ++bound;\n        }\n        std::cout << \"summary: declared \" << entries_.size() << \" bound \" << bound\n                  << \"\\n\";\n        std::cout << \"calls: ok \" << okCalls_ << \" failed \" << failedCalls_\n                  << \"\\n\";\n    }\n\nprivate:\n    using Key = std::pair<std::string, std::string>;\n    struct Entry {\n        bool bound = false;\n        std::string fn;\n    };\n    std::map<Key, Entry> entries_;\n    int okCalls_ = 0;\n    int failedCalls_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    NativeRegistry registry;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"declare\") {\n            std::string name;\n            std::string sig;\n            std::cin >> name >> sig;\n            registry.declare(name, sig);\n        } else if (op == \"register\") {\n            std::string name;\n            std::string sig;\n            std::string fn;\n            std::cin >> name >> sig >> fn;\n            registry.registerMethod(name, sig, fn);\n        } else if (op == \"static\") {\n            std::string name;\n            std::string fn;\n            std::cin >> name >> fn;\n            registry.staticBind(name, fn);\n        } else if (op == \"call\") {\n            std::string name;\n            std::string sig;\n            std::cin >> name >> sig;\n            registry.call(name, sig);\n        } else if (op == \"unregister\") {\n            registry.unregister();\n        }\n    }\n    registry.summary();\n    return 0;\n}",
      hint: "用 map 以 pair<名字, 签名> 为键，值里放 bound 与函数名。static 遍历一遍统计同名数量即可；unregister 遍历置空并计数。call 里注意先判存在再判绑定。",
      success: "你现在能说清动态注册为什么把失败提前到加载期，以及重载方法为什么会逼你使用名字加签名。下一节看引用本身的生命周期。",
      tests: [
        {
          name: "动态注册与调用",
          stdin: "9\ndeclare load (I)I\ndeclare save (Ljava/lang/String;)V\nregister load (I)I native_load\nregister save (Ljava/lang/String;)V native_save\ncall load (I)I\ncall save (Ljava/lang/String;)V\ncall load (J)I\ncall save (I)V\nunregister\n",
          expected: "declare load(I)I: ok\ndeclare save(Ljava/lang/String;)V: ok\nregister load(I)I -> native_load: ok\nregister save(Ljava/lang/String;)V -> native_save: ok\ncall load(I)I: ok native_load\ncall save(Ljava/lang/String;)V: ok native_save\ncall load(J)I: no-such-method\ncall save(I)V: no-such-method\nunregister: cleared 2\nsummary: declared 2 bound 0\ncalls: ok 2 failed 2\n",
        },
        {
          name: "静态重载与签名不匹配",
          stdin: "10\ndeclare load (I)V\ndeclare load (J)V\nregister load (J)V native_j\ncall load (I)V\ncall load (J)V\nstatic load native_short\ndeclare save (I)V\nstatic save native_save\ncall save (I)V\nunregister\n",
          expected: "declare load(I)V: ok\ndeclare load(J)V: ok\nregister load(J)V -> native_j: ok\ncall load(I)V: unsatisfied\ncall load(J)V: ok native_j\nstatic load -> native_short: ambiguous 2\ndeclare save(I)V: ok\nstatic save -> native_save: ok (I)V\ncall save(I)V: ok native_save\nunregister: cleared 2\nsummary: declared 3 bound 0\ncalls: ok 2 failed 1\n",
        },
        {
          name: "覆盖注册与反注册",
          stdin: "10\ndeclare ping ()V\ndeclare ping ()V\nregister ping ()V first\nregister ping ()V second\ncall ping ()V\nunregister\ncall ping ()V\nregister ping ()V third\nunregister\ncall ping ()V\n",
          expected: "declare ping()V: ok\ndeclare ping()V: duplicate\nregister ping()V -> first: ok\nregister ping()V -> second: replaced\ncall ping()V: ok second\nunregister: cleared 1\ncall ping()V: unsatisfied\nregister ping()V -> third: ok\nunregister: cleared 1\ncall ping()V: unsatisfied\nsummary: declared 1 bound 0\ncalls: ok 1 failed 2\n",
        },
        {
          name: "综合：静态绑定与动态覆盖",
          stdin: "15\ndeclare start ()V\ndeclare stop ()V\ndeclare start (I)V\nstatic start native_short\nstatic stop native_stop\ncall stop ()V\nregister start (I)V native_start_i\ncall start (I)V\ncall start ()V\ndeclare start ()V\nregister start ()V native_start\ncall start ()V\nstatic start native_again\nunregister\ncall start (I)V\n",
          expected: "declare start()V: ok\ndeclare stop()V: ok\ndeclare start(I)V: ok\nstatic start -> native_short: ambiguous 2\nstatic stop -> native_stop: ok ()V\ncall stop()V: ok native_stop\nregister start(I)V -> native_start_i: ok\ncall start(I)V: ok native_start_i\ncall start()V: unsatisfied\ndeclare start()V: duplicate\nregister start()V -> native_start: ok\ncall start()V: ok native_start\nstatic start -> native_again: ambiguous 2\nunregister: cleared 3\ncall start(I)V: unsatisfied\nsummary: declared 3 bound 0\ncalls: ok 3 failed 2\n",
        },
        {
          name: "综合：完整注册表生命周期",
          stdin: "16\ndeclare init ()V\ndeclare decode (I[BI)I\nregister decode (I[BI)I native_decode\nstatic decode native_short\ncall decode (I[BI)I\nregister decode (I[BI)I native_decode2\ncall decode (I[BI)I\nregister missing ()V ghost\nstatic missing ghost\nunregister\nunregister\ncall init ()V\nregister init ()V native_init\ncall init ()V\ndeclare init ()V\ncall init (I)V\n",
          expected: "declare init()V: ok\ndeclare decode(I[BI)I: ok\nregister decode(I[BI)I -> native_decode: ok\nstatic decode -> native_short: ok (I[BI)I\ncall decode(I[BI)I: ok native_short\nregister decode(I[BI)I -> native_decode2: replaced\ncall decode(I[BI)I: ok native_decode2\nregister missing()V -> ghost: no-such-method\nstatic missing -> ghost: no-such-method\nunregister: cleared 1\nunregister: cleared 0\ncall init()V: unsatisfied\nregister init()V -> native_init: ok\ncall init()V: ok native_init\ndeclare init()V: duplicate\ncall init(I)V: no-such-method\nsummary: declared 2 bound 1\ncalls: ok 3 failed 2\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "面试追问：JNI_OnLoad 返回 JNI_ERR 之后" },
      { type: "p", text: "System.loadLibrary 会抛 UnsatisfiedLinkError，类的静态初始化失败；如果库被多个类加载器分别加载，JNI_OnLoad 会为每个命名空间执行一次。注册逻辑与全局缓存要做成幂等，重复 NewGlobalRef 会泄漏，重复 RegisterNatives 会覆盖。用静态标志位或按 class loader 记录，避免二次初始化。" },
      { type: "p", text: "混淆是另一条暗线。R8 可以改 Java 方法名，但改不了你写在 C 字符串里的名字与签名；一旦方法被改名，动态注册就会找不到目标。要么给 native 方法加 keep 规则，要么让注册表由注解处理器在编译期生成，把名字与签名收敛到一处。" },
      { type: "callout", tone: "tip", title: "让注册表在启动时自证", text: "在 debug 包里把 JNINativeMethod 表逐条打印出来，并断言 RegisterNatives 返回 0；这比线上抓 UnsatisfiedLinkError 的堆栈便宜得多。" },
    ],
    quiz: [
      {
        q: "动态注册时 RegisterNatives 用什么来匹配 Java 方法？",
        options: ["只看方法名", "方法名与签名的精确组合", "函数指针地址", "返回类型"],
        answer: 1,
        explanation: "同名重载必须靠签名区分，所以匹配键是名字加签名的完整字符串。",
      },
      {
        q: "静态注册遇到两个同名重载的 native 方法会怎样？",
        options: ["虚拟机按参数个数自动分派", "短符号冲突，需要带签名的长符号", "编译期直接报错", "只保留第一个声明"],
        answer: 1,
        explanation: "短符号不含参数信息，重载必须依赖 javac -h 生成的长符号；手写时最容易在这里出错。",
      },
    ],
    interview: [
      {
        q: "动态注册与静态注册如何选择？",
        a: "看方法数量与失败时机。静态注册依赖符号名，适合方法少、包名稳定的库，构建时用 javac -h 生成头文件即可；缺点是重载要长符号、混淆后易断。动态注册在 JNI_OnLoad 里集中登记，名字与签名是字符串，能提前失败、能按 ABI 分支、也便于统一日志，适合方法多或需要热替换的场景；代价是启动逻辑复杂，任何一条注册失败都要让 loadLibrary 失败，避免半注册状态。",
      },
      {
        q: "JNI_OnLoad 里 FindClass 找不到应用类，怎么办？",
        a: "因为 JNI_OnLoad 使用的类加载器不是应用自己的。可以让 Java 层在首次调用时把 Class 对象传进来，再对该类 RegisterNatives；也可以在 JNI_OnLoad 中通过 JNIEnv 调 Class.forName，传入应用类加载器。注册后把 jclass 提升为全局引用。不要把 FindClass 失败当成类名写错，先确认类加载器边界。",
      },
    ],
  },
  {
    id: "jni-global-local", trackId: "android", chapter: "17 / JNI 生命周期",
    title: "全局引用与局部引用：谁保活，谁释放",
    subtitle: "局部引用活过一次调用，全局引用活过一次 delete。",
    difficulty: 3, minutes: 27,
    tags: ["JNI", "局部引用", "全局引用", "弱全局引用", "GC root"],
    objectives: [
      "区分局部、全局与弱全局引用的生命周期和 GC 语义",
      "用 NewGlobalRef 缓存 jclass，并解释为什么局部引用不能跨调用",
      "用 NewLocalRef 安全解析弱全局引用，并说清 methodID 与线程对引用的约束",
    ],
    concepts: [
      { type: "p", text: "JNI 引用是句柄，不是对象指针。Java 堆里的对象会被 GC 移动，native 代码持有的只是引用表里的一个槽位，解引用由虚拟机完成。因此不要把 jstring 强转成 char*，也不要假设句柄的数值在两次调用之间保持不变。" },
      { type: "p", text: "局部引用在 native 方法调用期间有效，方法返回时由虚拟机统一释放；数量受线程局部引用表容量限制。函数内部任意位置创建的局部引用，在这次调用结束前都有效，不需要层层往上传递；但也正因为如此，把它存进成员变量或全局变量，下一次调用就会拿到失效句柄。" },
      { type: "code", title: "错误与正确的缓存方式", code: "// 错误：方法返回后局部引用失效\nvoid cacheWrong(JNIEnv* env, jobject obj) {\n    g_cls = env->GetObjectClass(obj);\n}\n\n// 正确：提升为全局引用，并在卸载时删除\nvoid cacheRight(JNIEnv* env, jobject obj) {\n    jclass local = env->GetObjectClass(obj);\n    g_cls = static_cast<jclass>(env->NewGlobalRef(local));\n    env->DeleteLocalRef(local);\n}" },
      { type: "p", text: "全局引用是 GC root，会阻止对象被回收。它不占局部引用表的名额，但必须手动 DeleteGlobalRef；泄漏的典型表现是 Java 堆里的类或对象一直增长，native 内存却看不出异常。用 MAT 或 Android Studio 的 heap dump 看 GC root 到 native 的路径，往往能找到忘记释放的那一条。" },
      { type: "p", text: "弱全局引用用 NewWeakGlobalRef 创建，它不阻止回收，适合缓存类、监听器这类可以重建的对象。使用前必须用 NewLocalRef 取一个局部引用并判空，或者用 IsSameObject(weak, nullptr) 判断是否已被回收；直接把弱引用当对象用是未定义行为。" },
      { type: "callout", tone: "danger", title: "局部引用跨调用保存", text: "这是 JNI 崩溃最常见的原因之一。CheckJNI 会报 use of deleted local reference；release 版本可能读到垃圾或直接 SIGSEGV，堆栈还常常指向一次无关的 JNI 调用。看到崩溃点飘忽不定，先检查有没有把局部引用存进静态变量。" },
      { type: "h", text: "methodID 不是引用" },
      { type: "p", text: "jmethodID 与 jfieldID 是不透明标识，不增加引用计数，也不阻止类卸载；它们只在对应类被卸载后失效。缓存 jclass 要用全局引用，缓存 methodID 则不需要也不能删除。插件化或动态加载场景里类可能被卸载，此时必须重新解析，不能假设缓存永远有效。" },
      { type: "code", title: "弱引用的安全解析", code: "jclass resolveWeak(JNIEnv* env, jweak weak) {\n    jclass local = static_cast<jclass>(env->NewLocalRef(weak));\n    if (local == nullptr) return nullptr;  // 已被回收\n    return local;  // 用完 DeleteLocalRef\n}" },
      {
        type: "table",
        headers: ["类型", "生命周期", "是否 GC root", "释放方式"],
        rows: [
          ["局部引用", "一次 native 调用", "是（调用期间）", "方法返回自动释放"],
          ["全局引用", "直到 DeleteGlobalRef", "是", "手动 DeleteGlobalRef"],
          ["弱全局引用", "直到 DeleteWeakGlobalRef", "否", "手动删除或随进程结束"],
        ],
      },
      { type: "p", text: "引用属于线程。局部引用只能在创建它的线程里使用，跨线程传递必须先用 NewGlobalRef 提升；native 线程 attach 后创建的局部引用，在 detach 时统一释放。把 JNIEnv 缓存到全局给别的线程用，是 CheckJNI 一眼就能抓到的错误。" },
      { type: "p", text: "嵌套调用会形成新的局部帧。native 调 Java 再回调 native 时，内层方法有自己的帧，返回时只释放内层创建的引用；外层引用在内层仍然有效。但有效不等于可以缓存：一旦外层方法返回，所有外层局部引用同时失效。" },
      { type: "p", text: "排查手段：调试包打开 CheckJNI，让失效引用立即报错；对全局引用做配对计数，在 NewGlobalRef 与 DeleteGlobalRef 处打日志，跑一轮业务后看差值；heap dump 里按类统计对象数量，确认增长曲线是否与 native 缓存一致。" },
    ],
    exercise: {
      title: "引用注册表：局部、全局与弱全局",
      brief: "浏览器沙箱里没有 JVM，这里用一个注册表模拟三种 JNI 引用：local 在当前 native 调用帧里创建局部引用，global 与 weak 从局部引用提升为全局与弱全局引用，gc 模拟一次回收。真实代码里，这些动作对应 NewGlobalRef、NewWeakGlobalRef 与 NewLocalRef。",
      requirements: [
        "读取操作数 q，随后 q 条操作：enter、leave、local 对象名、global 局部句柄、weak 局部句柄、resolve 弱句柄、use 句柄、gc、del 全局或弱句柄",
        "句柄编号全程递增：局部 l1、全局 g1、弱全局 w1；没有活动帧时 local 输出 no-frame",
        "enter 建立新帧并输出深度；leave 释放当前帧全部局部引用并输出数量，没有帧输出 no-frame",
        "global 与 weak 只在局部句柄有效时成功并输出新句柄，否则输出 stale",
        "use 对局部与全局输出 ok 与对象名；已释放或已删除输出 stale；弱句柄输出 weak-needs-local，已回收输出 collected",
        "gc 回收只被弱引用指向的对象并输出失效的弱句柄数量；resolve 有效时在当前帧新建局部引用，已回收输出 collected，已删除输出 stale",
        "结束时输出 frames、locals、globals、weak 四个计数",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\n// 模拟一个线程的引用注册表：局部引用按 native 调用帧分组，\n// 全局引用与弱全局引用独立于帧存活。\nclass RefRegistry {\npublic:\n    void enter() {\n        // TODO: 建立新帧并输出帧深度\n    }\n\n    void leave() {\n        // TODO: 没有帧时输出 no-frame；否则释放本帧局部引用并输出数量\n    }\n\n    void local(const std::string& obj) {\n        // TODO: 没有帧时输出 no-frame；否则分配 l 编号并登记到当前帧\n        (void)obj;\n    }\n\n    void makeGlobal(const std::string& localId) {\n        // TODO: 局部句柄有效则分配 g 编号，否则 stale\n        (void)localId;\n    }\n\n    void makeWeak(const std::string& localId) {\n        // TODO: 局部句柄有效则分配 w 编号，否则 stale\n        (void)localId;\n    }\n\n    void resolve(const std::string& weakId) {\n        // TODO: stale / collected / no-frame / 新建局部引用\n        (void)weakId;\n    }\n\n    void use(const std::string& id) {\n        // TODO: 局部与全局输出 ok 与对象名；弱句柄输出 weak-needs-local\n        (void)id;\n    }\n\n    void collect() {\n        // TODO: 回收只有弱引用的对象，输出失效的弱句柄数量\n    }\n\n    void remove(const std::string& id) {\n        // TODO: 删除全局或弱句柄，输出 ok 或 stale\n        (void)id;\n    }\n\n    void summary() const {\n        // TODO: 输出 summary 一行\n        (void)frames_;\n        (void)locals_;\n        (void)globals_;\n        (void)weaks_;\n        (void)localCounter_;\n        (void)globalCounter_;\n        (void)weakCounter_;\n    }\n\nprivate:\n    std::vector<std::vector<std::string>> frames_;\n    std::map<std::string, std::string> locals_;\n    std::map<std::string, std::string> globals_;\n    std::map<std::string, std::string> weaks_;\n    int localCounter_ = 0;\n    int globalCounter_ = 0;\n    int weakCounter_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    RefRegistry registry;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"enter\") {\n            registry.enter();\n        } else if (op == \"leave\") {\n            registry.leave();\n        } else if (op == \"local\") {\n            std::string obj;\n            std::cin >> obj;\n            registry.local(obj);\n        } else if (op == \"global\") {\n            std::string id;\n            std::cin >> id;\n            registry.makeGlobal(id);\n        } else if (op == \"weak\") {\n            std::string id;\n            std::cin >> id;\n            registry.makeWeak(id);\n        } else if (op == \"resolve\") {\n            std::string id;\n            std::cin >> id;\n            registry.resolve(id);\n        } else if (op == \"use\") {\n            std::string id;\n            std::cin >> id;\n            registry.use(id);\n        } else if (op == \"gc\") {\n            registry.collect();\n        } else if (op == \"del\") {\n            std::string id;\n            std::cin >> id;\n            registry.remove(id);\n        }\n    }\n    registry.summary();\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\n// 模拟一个线程的引用注册表：局部引用按 native 调用帧分组，\n// 全局引用与弱全局引用独立于帧存活。真实代码里这些操作对应\n// NewLocalRef、NewGlobalRef、NewWeakGlobalRef 与 DeleteGlobalRef。\nclass RefRegistry {\npublic:\n    void enter() {\n        frames_.emplace_back();\n        std::cout << \"enter: frame \" << frames_.size() << \"\\n\";\n    }\n\n    void leave() {\n        if (frames_.empty()) {\n            std::cout << \"leave: no-frame\\n\";\n            return;\n        }\n        int released = 0;\n        for (const std::string& id : frames_.back()) {\n            released += static_cast<int>(locals_.erase(id));\n        }\n        frames_.pop_back();\n        std::cout << \"leave: released \" << released << \"\\n\";\n    }\n\n    void local(const std::string& obj) {\n        if (frames_.empty()) {\n            std::cout << \"local \" << obj << \": no-frame\\n\";\n            return;\n        }\n        const std::string id = \"l\" + std::to_string(++localCounter_);\n        locals_.emplace(id, obj);\n        frames_.back().push_back(id);\n        std::cout << \"local \" << obj << \": \" << id << \"\\n\";\n    }\n\n    void makeGlobal(const std::string& localId) {\n        auto it = locals_.find(localId);\n        if (it == locals_.end()) {\n            std::cout << \"global \" << localId << \": stale\\n\";\n            return;\n        }\n        const std::string id = \"g\" + std::to_string(++globalCounter_);\n        globals_.emplace(id, it->second);\n        std::cout << \"global \" << localId << \": \" << id << \"\\n\";\n    }\n\n    void makeWeak(const std::string& localId) {\n        auto it = locals_.find(localId);\n        if (it == locals_.end()) {\n            std::cout << \"weak \" << localId << \": stale\\n\";\n            return;\n        }\n        const std::string id = \"w\" + std::to_string(++weakCounter_);\n        weaks_.emplace(id, it->second);\n        std::cout << \"weak \" << localId << \": \" << id << \"\\n\";\n    }\n\n    void resolve(const std::string& weakId) {\n        auto it = weaks_.find(weakId);\n        if (it == weaks_.end()) {\n            std::cout << \"resolve \" << weakId << \": stale\\n\";\n            return;\n        }\n        if (it->second.empty()) {\n            std::cout << \"resolve \" << weakId << \": collected\\n\";\n            return;\n        }\n        if (frames_.empty()) {\n            std::cout << \"resolve \" << weakId << \": no-frame\\n\";\n            return;\n        }\n        const std::string id = \"l\" + std::to_string(++localCounter_);\n        locals_.emplace(id, it->second);\n        frames_.back().push_back(id);\n        std::cout << \"resolve \" << weakId << \": \" << id << \"\\n\";\n    }\n\n    void use(const std::string& id) {\n        if (id.empty()) {\n            std::cout << \"use \" << id << \": unknown\\n\";\n            return;\n        }\n        if (id[0] == 'l') {\n            auto it = locals_.find(id);\n            if (it == locals_.end()) {\n                std::cout << \"use \" << id << \": stale\\n\";\n            } else {\n                std::cout << \"use \" << id << \": ok \" << it->second << \"\\n\";\n            }\n        } else if (id[0] == 'g') {\n            auto it = globals_.find(id);\n            if (it == globals_.end()) {\n                std::cout << \"use \" << id << \": stale\\n\";\n            } else {\n                std::cout << \"use \" << id << \": ok \" << it->second << \"\\n\";\n            }\n        } else if (id[0] == 'w') {\n            auto it = weaks_.find(id);\n            if (it == weaks_.end()) {\n                std::cout << \"use \" << id << \": stale\\n\";\n            } else if (it->second.empty()) {\n                std::cout << \"use \" << id << \": collected\\n\";\n            } else {\n                std::cout << \"use \" << id << \": weak-needs-local\\n\";\n            }\n        } else {\n            std::cout << \"use \" << id << \": unknown\\n\";\n        }\n    }\n\n    void collect() {\n        std::map<std::string, int> strong;\n        for (const auto& item : locals_) ++strong[item.second];\n        for (const auto& item : globals_) ++strong[item.second];\n        int collected = 0;\n        for (auto& item : weaks_) {\n            if (!item.second.empty() && strong[item.second] == 0) {\n                item.second.clear();\n                ++collected;\n            }\n        }\n        std::cout << \"gc: collected \" << collected << \"\\n\";\n    }\n\n    void remove(const std::string& id) {\n        if (!id.empty() && id[0] == 'g') {\n            std::cout << \"del \" << id << \": \"\n                      << (globals_.erase(id) != 0 ? \"ok\" : \"stale\") << \"\\n\";\n        } else if (!id.empty() && id[0] == 'w') {\n            std::cout << \"del \" << id << \": \"\n                      << (weaks_.erase(id) != 0 ? \"ok\" : \"stale\") << \"\\n\";\n        } else {\n            std::cout << \"del \" << id << \": use-leave\\n\";\n        }\n    }\n\n    void summary() const {\n        std::cout << \"summary: frames \" << frames_.size() << \" locals \"\n                  << locals_.size() << \" globals \" << globals_.size() << \" weak \"\n                  << weaks_.size() << \"\\n\";\n    }\n\nprivate:\n    std::vector<std::vector<std::string>> frames_;\n    std::map<std::string, std::string> locals_;\n    std::map<std::string, std::string> globals_;\n    std::map<std::string, std::string> weaks_;\n    int localCounter_ = 0;\n    int globalCounter_ = 0;\n    int weakCounter_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    RefRegistry registry;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"enter\") {\n            registry.enter();\n        } else if (op == \"leave\") {\n            registry.leave();\n        } else if (op == \"local\") {\n            std::string obj;\n            std::cin >> obj;\n            registry.local(obj);\n        } else if (op == \"global\") {\n            std::string id;\n            std::cin >> id;\n            registry.makeGlobal(id);\n        } else if (op == \"weak\") {\n            std::string id;\n            std::cin >> id;\n            registry.makeWeak(id);\n        } else if (op == \"resolve\") {\n            std::string id;\n            std::cin >> id;\n            registry.resolve(id);\n        } else if (op == \"use\") {\n            std::string id;\n            std::cin >> id;\n            registry.use(id);\n        } else if (op == \"gc\") {\n            registry.collect();\n        } else if (op == \"del\") {\n            std::string id;\n            std::cin >> id;\n            registry.remove(id);\n        }\n    }\n    registry.summary();\n    return 0;\n}",
      hint: "用三张 map 保存句柄到对象名的映射，帧用一个 vector 套 vector 记录每帧创建的局部句柄。leave 只清理栈顶帧；gc 先统计所有局部与全局引用指向的对象，再把没有强引用的弱引用置空。",
      success: "引用边界清楚之后，最后一节把局部引用表本身当作资源来管理。",
      tests: [
        {
          name: "局部引用随帧释放",
          stdin: "8\nenter\nlocal box\nuse l1\nleave\nuse l1\nenter\nlocal pen\nuse l2\n",
          expected: "enter: frame 1\nlocal box: l1\nuse l1: ok box\nleave: released 1\nuse l1: stale\nenter: frame 1\nlocal pen: l2\nuse l2: ok pen\nsummary: frames 1 locals 1 globals 0 weak 0\n",
        },
        {
          name: "全局引用跨调用保活",
          stdin: "9\nenter\nlocal node\nglobal l1\nleave\nuse g1\ndel g1\nuse g1\nuse l1\nleave\n",
          expected: "enter: frame 1\nlocal node: l1\nglobal l1: g1\nleave: released 1\nuse g1: ok node\ndel g1: ok\nuse g1: stale\nuse l1: stale\nleave: no-frame\nsummary: frames 0 locals 0 globals 0 weak 0\n",
        },
        {
          name: "弱引用与 GC",
          stdin: "10\nenter\nlocal temp\nweak l1\ngc\nresolve w1\nuse w1\nleave\ngc\nresolve w1\ngc\n",
          expected: "enter: frame 1\nlocal temp: l1\nweak l1: w1\ngc: collected 0\nresolve w1: l2\nuse w1: weak-needs-local\nleave: released 2\ngc: collected 1\nresolve w1: collected\ngc: collected 0\nsummary: frames 0 locals 0 globals 0 weak 1\n",
        },
        {
          name: "综合：嵌套帧与弱引用回收",
          stdin: "19\nenter\nlocal session\nglobal l1\nenter\nlocal token\nweak l2\nglobal l2\nleave\nuse g1\nuse g2\ngc\nresolve w1\nuse l2\nleave\nuse l1\ndel g2\nuse g2\ngc\nresolve w1\n",
          expected: "enter: frame 1\nlocal session: l1\nglobal l1: g1\nenter: frame 2\nlocal token: l2\nweak l2: w1\nglobal l2: g2\nleave: released 1\nuse g1: ok session\nuse g2: ok token\ngc: collected 0\nresolve w1: l3\nuse l2: stale\nleave: released 2\nuse l1: stale\ndel g2: ok\nuse g2: stale\ngc: collected 1\nresolve w1: collected\nsummary: frames 0 locals 0 globals 1 weak 1\n",
        },
        {
          name: "综合：错误路径与句柄失效",
          stdin: "19\nlocal stray\nenter\nuse l1\nglobal l1\nweak l1\nlocal app\nweak l1\ndel w1\nresolve w1\nuse w1\nlocal data\nglobal l2\ngc\nleave\nuse g1\ndel g1\ndel g1\nenter\nleave\n",
          expected: "local stray: no-frame\nenter: frame 1\nuse l1: stale\nglobal l1: stale\nweak l1: stale\nlocal app: l1\nweak l1: w1\ndel w1: ok\nresolve w1: stale\nuse w1: stale\nlocal data: l2\nglobal l2: g1\ngc: collected 0\nleave: released 2\nuse g1: ok data\ndel g1: ok\ndel g1: stale\nenter: frame 1\nleave: released 0\nsummary: frames 0 locals 0 globals 0 weak 0\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "面试追问：为什么 jclass 必须用全局引用缓存" },
      { type: "p", text: "jclass 本身也是局部引用，native 方法返回后即失效。把 FindClass 的结果直接存进静态变量，下一次调用解引用就是未定义行为。正确做法是 NewGlobalRef 后保存，并在库卸载或明确的生命周期结束时 DeleteGlobalRef。若在 JNI_OnLoad 里缓存，还要考虑多个类加载器各自加载一份 so 的情况。" },
      { type: "p", text: "全局引用不是越多越好。每个全局引用都是一个 GC root，缓存大量对象会让 GC 无法回收，甚至出现 Java 堆持续增长而 native 内存正常的错觉。缓存键要能失效，最好配一条显式的释放路径，而不是等进程结束。" },
      { type: "callout", tone: "tip", title: "用 RAII 管住每一条全局引用", text: "构造时 NewGlobalRef，析构时 DeleteGlobalRef，禁用拷贝或让拷贝重新提升。这样即使异常路径提前返回，也不会漏删。" },
    ],
    quiz: [
      {
        q: "native 方法返回后，方法内部创建的局部引用会怎样？",
        options: ["一直有效，直到手动删除", "由虚拟机自动释放，句柄失效", "自动升级为全局引用", "只在主线程失效"],
        answer: 1,
        explanation: "局部引用的生命周期绑定一次 native 调用，返回时统一释放。",
      },
      {
        q: "使用弱全局引用前，正确的做法是？",
        options: ["直接强转为 jobject 使用", "用 NewLocalRef 取局部引用并判空", "调用 DeleteGlobalRef 后再用", "把它赋给静态变量长期保存"],
        answer: 1,
        explanation: "弱引用不阻止回收，必须先提升为局部引用并检查是否为 null。",
      },
    ],
    interview: [
      {
        q: "为什么不能把 JNIEnv 或局部引用保存到全局变量里？",
        a: "JNIEnv 是线程级上下文，绑定当前线程；局部引用绑定当前 native 调用帧，方法返回即失效。把它们存到全局，下一次调用或另一个线程使用就是未定义行为。跨线程要共享的是 JavaVM 与全局引用：JavaVM 进程级共享，线程用时先 attach 拿自己的 JNIEnv；对象要跨调用存活就先 NewGlobalRef。",
      },
      {
        q: "全局引用泄漏如何定位？",
        a: "先做配对计数：在 NewGlobalRef 与 DeleteGlobalRef 处记录数量和调用栈，跑一轮业务看差值是否持续增长。再用 heap dump 看哪些类的实例数量异常，沿 GC root 找 native 引用路径。修的时候优先用 RAII 包装，确保异常路径也会释放；缓存要有明确的失效与重建策略。",
      },
    ],
  },
  {
    id: "jni-reference-table", trackId: "android", chapter: "17 / JNI 生命周期",
    title: "局部引用表：容量、帧与溢出",
    subtitle: "循环里少一次 DeleteLocalRef，几百个引用之后就是崩溃。",
    difficulty: 3, minutes: 24,
    tags: ["JNI", "局部引用表", "PushLocalFrame", "DeleteLocalRef", "溢出"],
    objectives: [
      "说清局部引用表的容量、归属线程与释放时机",
      "识别循环与递归里最容易造成引用堆积的调用",
      "用 DeleteLocalRef 与 Push/Pop 帧控制引用数量，并区分 EnsureLocalCapacity 与真正的释放手段",
    ],
    concepts: [
      { type: "p", text: "每个线程有一张局部引用表，Android 上默认容量约为 512 条，打开 CheckJNI 后越界与失效使用都会立即报错。每次 JNI 调用返回时，虚拟机统一释放这次调用创建的局部引用；但一次调用内部循环创建几百个引用，就会在返回之前把表撑满。" },
      { type: "p", text: "会创建局部引用的调用比想象中多：FindClass、GetObjectClass、NewString、NewObject、CallObjectMethod、GetObjectField、NewObjectArray、GetObjectArrayElement 等，只要返回 jobject 及其子类型就占一个槽位。基本类型返回值不创建引用，所以纯计算的循环是安全的。" },
      { type: "code", title: "循环里立即释放", code: "for (jint i = 0; i < count; ++i) {\n    jstring item = env->NewStringUTF(items[i]);\n    env->CallVoidMethod(listener, onItem, item);\n    env->DeleteLocalRef(item);  // 每轮结束就还回去\n}" },
      { type: "p", text: "PushLocalFrame 与 PopLocalFrame 提供成对的批量释放。push 时申请一段容量，pop 释放当前帧内创建的所有局部引用；即使中途提前 return，只要保证 pop 被执行，帧内引用就不会泄漏。它适合回调循环、递归遍历这类生命周期天然成段的代码。" },
      { type: "code", title: "用帧包住一段回调", code: "if (env->PushLocalFrame(16) != JNI_OK) return;\nfor (jint i = 0; i < count; ++i) {\n    jstring item = env->NewStringUTF(items[i]);\n    env->CallVoidMethod(listener, onItem, item);\n}\nenv->PopLocalFrame(nullptr);" },
      { type: "callout", tone: "warn", title: "删除之后句柄立刻失效", text: "DeleteLocalRef 之后不能再使用这个句柄，即使对象还被全局引用保活。句柄失效与对象存活是两件事；CheckJNI 会报 use of deleted local reference，release 版可能读到垃圾。把删除放在最后一次使用之后，是唯一安全的顺序。" },
      { type: "p", text: "EnsureLocalCapacity 只表示确保还能创建 n 个局部引用，失败时返回负数并抛 OutOfMemoryError；它不是释放手段，也不能替代 DeleteLocalRef。适合在已知要创建大量引用的入口处提前失败，而不是在循环里反复调用。把容量调大只能推迟崩溃，不能解决引用堆积。" },
      { type: "p", text: "局部引用表本身也是 GC 根。表里的每个引用都会让对应对象存活，并增加 GC 扫描成本；即使没有溢出，循环里堆积几百个引用也会抬高内存峰值、拖慢回收。溢出只是最响亮的症状，不是唯一代价。" },
      { type: "h", text: "帧的代价与边界" },
      { type: "p", text: "PushLocalFrame 与 PopLocalFrame 本身有开销，深递归里层层 push 不一定比在一层统一 delete 更快；帧也不会改变引用属于线程的规则，不能把帧内引用传到别的线程。pop 之后帧内所有句柄同时失效，包括你提前存进 vector 的那些。" },
      {
        type: "table",
        headers: ["手段", "适用场景", "注意点"],
        rows: [
          ["DeleteLocalRef", "每轮循环创建少量引用", "必须放在最后一次使用之后"],
          ["PushLocalFrame", "一段代码批量创建引用", "异常路径也要 Pop"],
          ["EnsureLocalCapacity", "入口处提前暴露容量不足", "不能替代释放"],
          ["NewGlobalRef", "引用要跨调用存活", "必须配对 DeleteGlobalRef"],
        ],
      },
      { type: "p", text: "典型节奏：每次迭代创建少量引用，就在迭代末尾 DeleteLocalRef；一次迭代创建一组相关引用，用 Push/Pop 把释放变成一条语句；需要跨调用存活，才提升为全局引用；只是想让容量不足早点暴露，用 EnsureLocalCapacity。四种手段解决的是不同问题，混用会掩盖真正的泄漏。" },
      { type: "p", text: "调试时先打开 CheckJNI，它会让越界与失效使用立即报错；tombstone 里搜索 local reference table overflow 可以确认崩溃原因，日志会打印当前数量与上限。常规内存面板看不到引用表，但 native 崩溃日志和 CheckJNI 的输出足够定位到具体循环。" },
    ],
    exercise: {
      title: "局部引用表与帧栈",
      brief: "浏览器沙箱里没有 JVM，这里用一张固定容量的表模拟线程局部引用表：new 是 NewString 之类的分配，del 是 DeleteLocalRef，push 与 pop 对应 PushLocalFrame 与 PopLocalFrame。真实 VM 在表满时会直接 abort，这里改成记录 overflow 后继续运行，方便观察修复手段。",
      requirements: [
        "读取操作数 q，随后 q 条操作：push、pop、new、del 局部句柄、use 局部句柄、ensure 容量",
        "表初始容量为 8，硬上限为 64；new 在表满时输出 overflow 并计数，不分配句柄",
        "push 建立新帧并输出帧号；pop 释放当前帧全部引用并输出数量，基准帧不可 pop",
        "del 可以删除任意帧中的存活句柄，输出 ok，否则输出 stale；use 同理",
        "ensure n 在 n 不超过硬上限时把容量提升到至少 n，输出 ok 与当前容量；超过硬上限输出 failed",
        "结束时输出 capacity、peak、live、overflows 四项统计",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\n// 模拟一个线程的局部引用表：容量固定，push / pop 按帧批量释放。\nclass LocalTable {\npublic:\n    LocalTable() { frames_.emplace_back(); }\n\n    void push() {\n        // TODO: 建立新帧并输出帧号\n    }\n\n    void pop() {\n        // TODO: 基准帧不可 pop；否则释放本帧全部引用并输出数量\n    }\n\n    void create() {\n        // TODO: 表满输出 overflow 并计数；否则分配 l 编号\n    }\n\n    void remove(const std::string& id) {\n        // TODO: 删除存活句柄并输出 ok，否则 stale\n        (void)id;\n    }\n\n    void use(const std::string& id) const {\n        // TODO: 句柄存活输出 ok，否则 stale\n        (void)id;\n    }\n\n    void ensure(int n) {\n        // TODO: 超过硬上限输出 failed；否则把容量提升到至少 n\n        (void)n;\n    }\n\n    void summary() const {\n        // TODO: 输出 capacity、peak、live、overflows\n        (void)capacity_;\n        (void)peak_;\n        (void)overflows_;\n        (void)counter_;\n        (void)refs_;\n        (void)frames_;\n    }\n\nprivate:\n    static constexpr int kHardLimit = 64;\n    int capacity_ = 8;\n    int peak_ = 0;\n    int overflows_ = 0;\n    int counter_ = 0;\n    std::map<std::string, int> refs_;\n    std::vector<std::vector<std::string>> frames_;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    LocalTable table;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"push\") {\n            table.push();\n        } else if (op == \"pop\") {\n            table.pop();\n        } else if (op == \"new\") {\n            table.create();\n        } else if (op == \"del\") {\n            std::string id;\n            std::cin >> id;\n            table.remove(id);\n        } else if (op == \"use\") {\n            std::string id;\n            std::cin >> id;\n            table.use(id);\n        } else if (op == \"ensure\") {\n            int n = 0;\n            std::cin >> n;\n            table.ensure(n);\n        }\n    }\n    table.summary();\n    return 0;\n}",
      solution: "#include <algorithm>\n#include <iostream>\n#include <map>\n#include <string>\n#include <vector>\n\n// 模拟一个线程的局部引用表：容量固定，push / pop 按帧批量释放。\n// 真实代码里这些操作对应 PushLocalFrame、PopLocalFrame 与 DeleteLocalRef。\nclass LocalTable {\npublic:\n    LocalTable() { frames_.emplace_back(); }\n\n    void push() {\n        frames_.emplace_back();\n        std::cout << \"push: frame \" << frames_.size() - 1 << \"\\n\";\n    }\n\n    void pop() {\n        if (frames_.size() == 1) {\n            std::cout << \"pop: no-frame\\n\";\n            return;\n        }\n        int released = 0;\n        for (const std::string& id : frames_.back()) {\n            released += static_cast<int>(refs_.erase(id));\n        }\n        frames_.pop_back();\n        std::cout << \"pop: released \" << released << \"\\n\";\n    }\n\n    void create() {\n        if (static_cast<int>(refs_.size()) >= capacity_) {\n            ++overflows_;\n            std::cout << \"new: overflow\\n\";\n            return;\n        }\n        const std::string id = \"l\" + std::to_string(++counter_);\n        refs_.emplace(id, static_cast<int>(frames_.size()) - 1);\n        frames_.back().push_back(id);\n        if (static_cast<int>(refs_.size()) > peak_) {\n            peak_ = static_cast<int>(refs_.size());\n        }\n        std::cout << \"new: \" << id << \"\\n\";\n    }\n\n    void remove(const std::string& id) {\n        auto it = refs_.find(id);\n        if (it == refs_.end()) {\n            std::cout << \"del \" << id << \": stale\\n\";\n            return;\n        }\n        const int frame = it->second;\n        auto& list = frames_[static_cast<std::size_t>(frame)];\n        list.erase(std::remove(list.begin(), list.end(), id), list.end());\n        refs_.erase(it);\n        std::cout << \"del \" << id << \": ok\\n\";\n    }\n\n    void use(const std::string& id) const {\n        std::cout << \"use \" << id << \": \"\n                  << (refs_.count(id) != 0 ? \"ok\" : \"stale\") << \"\\n\";\n    }\n\n    void ensure(int n) {\n        if (n > kHardLimit) {\n            std::cout << \"ensure \" << n << \": failed\\n\";\n            return;\n        }\n        if (n > capacity_) capacity_ = n;\n        std::cout << \"ensure \" << n << \": ok cap \" << capacity_ << \"\\n\";\n    }\n\n    void summary() const {\n        std::cout << \"summary: capacity \" << capacity_ << \" peak \" << peak_\n                  << \" live \" << refs_.size() << \" overflows \" << overflows_\n                  << \"\\n\";\n    }\n\nprivate:\n    static constexpr int kHardLimit = 64;\n    int capacity_ = 8;\n    int peak_ = 0;\n    int overflows_ = 0;\n    int counter_ = 0;\n    std::map<std::string, int> refs_;\n    std::vector<std::vector<std::string>> frames_;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    LocalTable table;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"push\") {\n            table.push();\n        } else if (op == \"pop\") {\n            table.pop();\n        } else if (op == \"new\") {\n            table.create();\n        } else if (op == \"del\") {\n            std::string id;\n            std::cin >> id;\n            table.remove(id);\n        } else if (op == \"use\") {\n            std::string id;\n            std::cin >> id;\n            table.use(id);\n        } else if (op == \"ensure\") {\n            int n = 0;\n            std::cin >> n;\n            table.ensure(n);\n        }\n    }\n    table.summary();\n    return 0;\n}",
      hint: "用 map 保存句柄到帧号的映射，frames 用 vector 套 vector 保存每帧的句柄。del 时同时从 map 和所属帧的列表里删除；pop 遍历栈顶帧逐个 erase。peak 在每次成功 new 之后更新。",
      success: "到这里，JNI 的三条主线——注册、引用寿命、引用表容量——都能用一个可运行的小模型说清楚了。",
      tests: [
        {
          name: "填表、删除与失效句柄",
          stdin: "9\nnew\nnew\nnew\ndel l2\nuse l2\nnew\nuse l1\nuse l3\ndel l9\n",
          expected: "new: l1\nnew: l2\nnew: l3\ndel l2: ok\nuse l2: stale\nnew: l4\nuse l1: ok\nuse l3: ok\ndel l9: stale\nsummary: capacity 8 peak 3 live 3 overflows 0\n",
        },
        {
          name: "嵌套帧的批量释放",
          stdin: "13\npush\nnew\nnew\npush\nnew\nnew\nuse l1\npop\nuse l3\nuse l1\npop\npop\nnew\n",
          expected: "push: frame 1\nnew: l1\nnew: l2\npush: frame 2\nnew: l3\nnew: l4\nuse l1: ok\npop: released 2\nuse l3: stale\nuse l1: ok\npop: released 2\npop: no-frame\nnew: l5\nsummary: capacity 8 peak 4 live 1 overflows 0\n",
        },
        {
          name: "容量、ensure 与溢出",
          stdin: "18\nensure 12\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\ndel l1\nnew\nensure 100\nuse l13\n",
          expected: "ensure 12: ok cap 12\nnew: l1\nnew: l2\nnew: l3\nnew: l4\nnew: l5\nnew: l6\nnew: l7\nnew: l8\nnew: l9\nnew: l10\nnew: l11\nnew: l12\nnew: overflow\ndel l1: ok\nnew: l13\nensure 100: failed\nuse l13: ok\nsummary: capacity 12 peak 12 live 12 overflows 1\n",
        },
        {
          name: "综合：帧内批量清理",
          stdin: "18\npush\nnew\nnew\npush\nnew\nnew\nnew\npop\nuse l3\ndel l1\nnew\nnew\nnew\nnew\nnew\npop\nnew\nuse l2\n",
          expected: "push: frame 1\nnew: l1\nnew: l2\npush: frame 2\nnew: l3\nnew: l4\nnew: l5\npop: released 3\nuse l3: stale\ndel l1: ok\nnew: l6\nnew: l7\nnew: l8\nnew: l9\nnew: l10\npop: released 6\nnew: l11\nuse l2: stale\nsummary: capacity 8 peak 6 live 1 overflows 0\n",
        },
        {
          name: "综合：扩容与跨帧删除",
          stdin: "22\nensure 4\npush\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nnew\nensure 10\nnew\nnew\ndel l5\ndel l99\npop\nuse l1\npush\nnew\npop\nensure 64\n",
          expected: "ensure 4: ok cap 8\npush: frame 1\nnew: l1\nnew: l2\nnew: l3\nnew: l4\nnew: l5\nnew: l6\nnew: l7\nnew: l8\nnew: overflow\nensure 10: ok cap 10\nnew: l9\nnew: l10\ndel l5: ok\ndel l99: stale\npop: released 9\nuse l1: stale\npush: frame 1\nnew: l11\npop: released 1\nensure 64: ok cap 64\nsummary: capacity 64 peak 10 live 0 overflows 1\n",
        },
      ],
    },
    deepDive: [
      { type: "h", text: "面试追问：为什么溢出总发生在回调循环" },
      { type: "p", text: "一次 native 调用里循环创建引用，虚拟机只在方法返回时统一释放，循环次数一多就超限。修复不是把容量调大，而是每轮 delete 或用帧；调大容量只是把崩溃推迟到更大的输入，GC 扫描成本也会同步上升。" },
      { type: "p", text: "递归遍历树结构同样危险：每次递归都创建引用，深度优先很容易堆积。可以改成显式栈加帧，或在每层用完立即 DeleteLocalRef；异常路径要用 RAII 保证 PopLocalFrame 一定执行，否则一次异常就会留下整帧引用。" },
      { type: "callout", tone: "danger", title: "pop 之后还拿着帧内引用", text: "这是典型的 use-after-free。需要保留的东西在 pop 之前提升为全局引用，或者把回调移到帧内完成。" },
    ],
    quiz: [
      {
        q: "循环里创建 600 个 jstring 且不释放，最可能的结果是？",
        options: ["虚拟机自动扩容，没有问题", "local reference table overflow 并 abort", "自动转为全局引用", "只在 Debug 包崩溃"],
        answer: 1,
        explanation: "局部引用表容量有限，单次调用内持续创建而不释放会溢出并终止进程。",
      },
      {
        q: "PushLocalFrame 与 PopLocalFrame 的主要作用是？",
        options: ["把局部引用提升为全局引用", "成对地批量管理一段代码的局部引用", "扩大 Java 堆上限", "替代 NewGlobalRef"],
        answer: 1,
        explanation: "pop 会释放自 push 以来创建的全部局部引用，适合生命周期成段的代码。",
      },
    ],
    interview: [
      {
        q: "局部引用表溢出如何定位与修复？",
        a: "先看 tombstone 或 CheckJNI 日志里的 local reference table overflow，确认是哪个 native 调用；再检查该调用内的循环与递归，找出返回 jobject 却没有 DeleteLocalRef 的位置。修复优先每轮释放，其次用 Push/Pop 把一段代码的释放收敛成一条语句；不要靠调大容量掩盖问题，因为 GC 扫描成本会随表增长。",
      },
      {
        q: "EnsureLocalCapacity 能替代 DeleteLocalRef 吗？",
        a: "不能。它只保证还能创建 n 个引用，失败时抛 OutOfMemoryError，既不释放已有引用，也不改变引用的生命周期。它适合在入口处提前失败，让人知道这段代码需要更多容量；真正的资源管理仍然要靠 DeleteLocalRef、Push/Pop 或全局引用。",
      },
    ],
  },
];