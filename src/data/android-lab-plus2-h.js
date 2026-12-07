// Native Lab · Android 扩容 H 组：JNI 异常清理、调用成本与 native 内存。
// 三课均可用纯 C++20 编译运行：stdin/stdout、确定性输入输出，不依赖 Android runtime。
// JNI 课用状态机与账本模拟真实 API 的配对语义，真实调用写在讲解与代码片段中。
// 字符串统一使用普通双引号，不使用模板字面量。

export const ANDROID_LAB_PLUS2_H_LESSONS = [
  {
    id: "jni-exception-clear",
    trackId: "android",
    module: "构建与 JNI 边界",
    title: "JNI 异常清除：先检查，再清场",
    subtitle: "ExceptionClear 不是收尾动作，它决定了后面每一次 JNI 调用是否合法。",
    difficulty: 3,
    minutes: 34,
    tags: ["JNI", "ExceptionCheck", "ExceptionClear", "局部引用", "异常翻译"],
    objectives: [
      "说清挂起异常是线程私有状态，以及白名单之外的调用为什么会失效",
      "按检查、取信息、清除、释放引用的顺序写出异常安全出口",
      "在返回错误码、翻译新异常与继续上抛之间做出有依据的选择",
    ],
    concepts: [
      {
        type: "p",
        text: "JNI 的异常模型和 C++ 不一样。native 调用 Java 方法失败时，JVM 不会立刻中断当前函数，而是在当前线程上挂起一个异常，然后让调用返回一个占位值，例如 0、false 或 null。native 代码如果不检查就继续执行，后续的 JNI 调用就处在未定义状态；CheckJNI 会直接报 JNI called with pending exception 并 abort，release 版则可能静默失效。异常真正抛给 Java，是在 native 方法返回的那一刻。",
      },
      {
        type: "code",
        title: "只判空不查异常，等于把错误当成数据",
        code: "jstring name = static_cast<jstring>(\n    env->CallObjectMethod(handle, get_name));\n\nif (name == nullptr) {\n    // 可能是 Java 抛了异常，也可能方法本来就返回 null\n    return -1;\n}",
      },
      {
        type: "h",
        text: "挂起异常时，哪些调用还能做",
      },
      {
        type: "table",
        headers: ["场景", "仍然允许", "不要调用"],
        rows: [
          ["查询与清理异常", "ExceptionCheck、ExceptionOccurred、ExceptionDescribe、ExceptionClear", "对同一个异常再次 ThrowNew"],
          ["释放引用", "DeleteLocalRef、DeleteGlobalRef、DeleteWeakGlobalRef", "NewGlobalRef、NewLocalRef"],
          ["释放数组与字符串", "ReleaseStringUTFChars、ReleaseArrayElements、ReleasePrimitiveArrayCritical", "GetStringUTFChars、GetArrayElements、GetPrimitiveArrayCritical"],
          ["栈帧与监视器", "PushLocalFrame、PopLocalFrame、MonitorExit", "MonitorEnter、FindClass、GetMethodID、Call 系列"],
        ],
      },
      {
        type: "p",
        text: "四个与异常相关的函数职责不同。ExceptionCheck 只返回布尔值，最便宜。ExceptionOccurred 返回异常对象的局部引用，没有异常时返回空指针，拿到后必须 DeleteLocalRef。ExceptionDescribe 把异常栈输出到 logcat 或 stderr，它不改变挂起状态，而且开销不小，不适合放在高频循环里。ExceptionClear 才真正清除挂起状态。很多人只调 Describe 不调 Clear，于是 native 以为已经处理完，后面每个 JNI 调用都在非法状态下执行。",
      },
      {
        type: "code",
        title: "检查、打印、清除、释放",
        code: "jclass cls = env->GetObjectClass(obj);\njmethodID mid = env->GetMethodID(cls, \"load\", \"(I)I\");\njint value = env->CallIntMethod(obj, mid, arg);\n\nif (env->ExceptionCheck()) {\n    env->ExceptionDescribe();   // 只打印，不清除\n    env->ExceptionClear();      // 清除后，普通 JNI 调用才恢复合法\n    env->DeleteLocalRef(cls);\n    return -1;\n}\nenv->DeleteLocalRef(cls);",
      },
      {
        type: "h",
        text: "清除之后，错误信息怎么带出去",
      },
      {
        type: "p",
        text: "有三条常见路线。第一，返回错误码，由 Java 层判断并决定是否抛异常，适合库内部已经有统一错误体系的情况。第二，在边界内翻译成新的 Java 异常，用 ThrowNew 抛出，最贴近 Java 调用者的习惯。第三，什么都不清，直接清理引用后返回，让原来的 Java 异常继续向调用者传播。三条路线不能混着用：既返回错误码又 ThrowNew，调用方通常只会处理其中一个。",
      },
      {
        type: "p",
        text: "如果要保留原始异常的信息，顺序很关键。异常挂起时不能调用 getMessage，因为那本身也是一次 JNI 调用。正确做法是先用 ExceptionOccurred 拿到 jthrowable 局部引用，再 ExceptionClear，然后在这个对象上调用 getMessage 或 printStackTrace。局部引用会让异常对象继续存活，Clear 清掉的只是线程的挂起状态，不是对象本身。信息复制到 std::string 之后，再删除 jthrowable 与临时 jclass。",
      },
      {
        type: "code",
        title: "先取引用，再清除，最后读 message",
        code: "if (env->ExceptionCheck()) {\n    jthrowable error = env->ExceptionOccurred();\n    env->ExceptionClear();                    // 先清，才能继续调用 JNI\n\n    jclass cls = env->GetObjectClass(error);\n    jmethodID mid = env->GetMethodID(cls, \"getMessage\",\n                                     \"()Ljava/lang/String;\");\n    auto message = static_cast<jstring>(\n        env->CallObjectMethod(error, mid));\n    // 把 message 复制进 std::string，再释放下面两个局部引用\n    env->DeleteLocalRef(cls);\n    env->DeleteLocalRef(error);\n}",
      },
      {
        type: "code",
        title: "在导出函数最外层翻译 C++ 异常",
        code: "extern \"C\" JNIEXPORT jint JNICALL\nJava_com_example_Native_decode(JNIEnv* env, jclass, jlong handle) {\n    try {\n        return static_cast<jint>(decode(handle));\n    } catch (const std::bad_alloc&) {\n        jclass cls = env->FindClass(\"java/lang/OutOfMemoryError\");\n        if (cls != nullptr) {\n            env->ThrowNew(cls, \"decode: out of memory\");\n            env->DeleteLocalRef(cls);\n        }\n        return 0;\n    } catch (const std::exception& e) {\n        jclass cls = env->FindClass(\"java/lang/IllegalStateException\");\n        if (cls != nullptr) {\n            env->ThrowNew(cls, e.what());\n            env->DeleteLocalRef(cls);\n        }\n        return 0;\n    } catch (...) {\n        return 0;\n    }\n}",
      },
      {
        type: "callout",
        tone: "warn",
        title: "两个最容易犯的收尾错误",
        text: "第一个是只 Describe 不 Clear：日志里能看到异常，但 native 仍在挂起状态下调用 FindClass 与 Call，CheckJNI 会 abort。第二个是 Clear 之后把默认值当成功返回：Java 层看到 0 或 null，以为调用成功，问题被推迟到更远的地方。清除异常的同时必须把失败状态传出去，二者缺一不可。",
      },
      {
        type: "p",
        text: "循环回调 Java 时要特别小心局部引用。局部引用在 native 方法返回时才会统一释放，循环里每一轮创建的 jclass、jstring、jobject 都会累积；ART 的局部引用表通常只有 512 个槽位，超过就崩溃。每一轮结束前 DeleteLocalRef，或者用 PushLocalFrame 与 PopLocalFrame 包住一轮，异常路径也要保证 Pop。每轮还要 ExceptionCheck，一旦挂起就停止回调，不要继续创建新引用。",
      },
      {
        type: "p",
        text: "异常状态属于线程，不属于 JavaVM。把 JNIEnv 或挂起状态跨线程共享，是另一类常见崩溃。native 自己创建的线程要先 AttachCurrentThread 拿到 env；在这个线程里调用 Java 失败产生的异常，没有 Java 调用者可以接收，必须在 detach 之前处理掉。detach 时仍有挂起异常，可能导致 detach 失败，甚至在 ART 里直接 abort。",
      },
    ],
    exercise: {
      title: "异常挂起下的调用白名单",
      brief:
        "浏览器沙箱里没有 JVM，这里用纯 C++ 模拟当前线程的异常状态与局部引用表。规则和 JNI 一致：挂起异常期间只允许白名单操作，FindClass 与 Call 被拒绝，ThrowNew 不能覆盖已有异常，DeleteLocalRef 仍可执行。真实代码里这些分支就是 ExceptionCheck、ExceptionClear、ExceptionOccurred 与 ThrowNew 的组合。",
      requirements: [
        "读取操作数 q，随后 q 条操作：find 名称、call 序号、throw 类名、check、describe、clear、delete 名称",
        "每个线程只有一个挂起异常；已有挂起时 find、call、throw 输出 blocked，状态不变",
        "find 成功时增加一个同名局部引用并输出 local；delete 总是允许，存在则减一，否则输出 unknown",
        "check 与 describe 是只读操作；describe 不改变挂起状态；clear 输出被清除的类名",
        "clear 在没有异常时输出 no-pending；结束时输出 finish 行，包含状态、局部引用总数与清除次数",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <string>\n\n// 用纯 C++ 模拟 JNIEnv：挂起异常是线程私有的，局部引用按名字计数。\nclass JniEnvSim {\npublic:\n    void find(const std::string& name) {\n        if (hasPending()) {\n            std::cout << \"find \" << name << \": blocked\\n\";\n            return;\n        }\n        // TODO: 增加一个局部引用，并输出 local 行\n        (void)name;\n    }\n\n    void call(int id) {\n        if (hasPending()) {\n            std::cout << \"call \" << id << \": blocked\\n\";\n            return;\n        }\n        // TODO: 输出 ok 行\n        (void)id;\n    }\n\n    void throwNew(const std::string& cls) {\n        if (hasPending()) {\n            std::cout << \"throw \" << cls << \": blocked\\n\";\n            return;\n        }\n        // TODO: 挂起异常并输出 pending 行\n        (void)cls;\n    }\n\n    void check() const {\n        // TODO: 按挂起状态输出 pending 或 clear\n    }\n\n    void describe() const {\n        // TODO: 只读输出，不改变状态\n    }\n\n    void clear() {\n        // TODO: 清除并输出类名；没有异常时输出 no-pending\n    }\n\n    void del(const std::string& name) {\n        // TODO: 总是允许；删除成功输出 ok，否则未知引用输出 unknown\n        (void)name;\n    }\n\n    void finish() const {\n        // TODO: 输出 finish 行\n        (void)cleared_;\n    }\n\nprivate:\n    bool hasPending() const { return !pending_.empty(); }\n\n    std::string pending_;\n    std::map<std::string, int> locals_;\n    int cleared_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    JniEnvSim env;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"find\") {\n            std::string name;\n            std::cin >> name;\n            env.find(name);\n        } else if (op == \"call\") {\n            int id = 0;\n            std::cin >> id;\n            env.call(id);\n        } else if (op == \"throw\") {\n            std::string cls;\n            std::cin >> cls;\n            env.throwNew(cls);\n        } else if (op == \"check\") {\n            env.check();\n        } else if (op == \"describe\") {\n            env.describe();\n        } else if (op == \"clear\") {\n            env.clear();\n        } else if (op == \"delete\") {\n            std::string name;\n            std::cin >> name;\n            env.del(name);\n        }\n    }\n    env.finish();\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <string>\n\n// 用纯 C++ 模拟 JNIEnv：挂起异常是线程私有的，局部引用按名字计数。\nclass JniEnvSim {\npublic:\n    void find(const std::string& name) {\n        if (hasPending()) {\n            std::cout << \"find \" << name << \": blocked\\n\";\n            return;\n        }\n        ++locals_[name];\n        std::cout << \"find \" << name << \": local \" << name << \"\\n\";\n    }\n\n    void call(int id) {\n        if (hasPending()) {\n            std::cout << \"call \" << id << \": blocked\\n\";\n            return;\n        }\n        std::cout << \"call \" << id << \": ok\\n\";\n    }\n\n    void throwNew(const std::string& cls) {\n        if (hasPending()) {\n            std::cout << \"throw \" << cls << \": blocked\\n\";\n            return;\n        }\n        pending_ = cls;\n        std::cout << \"throw \" << cls << \": pending\\n\";\n    }\n\n    void check() const {\n        if (hasPending()) std::cout << \"check: pending \" << pending_ << \"\\n\";\n        else std::cout << \"check: clear\\n\";\n    }\n\n    void describe() const {\n        if (hasPending()) std::cout << \"describe: \" << pending_ << \"\\n\";\n        else std::cout << \"describe: clear\\n\";\n    }\n\n    void clear() {\n        if (!hasPending()) {\n            std::cout << \"clear: no-pending\\n\";\n            return;\n        }\n        std::cout << \"clear: \" << pending_ << \"\\n\";\n        pending_.clear();\n        ++cleared_;\n    }\n\n    void del(const std::string& name) {\n        auto it = locals_.find(name);\n        if (it == locals_.end()) {\n            std::cout << \"delete \" << name << \": unknown\\n\";\n            return;\n        }\n        --it->second;\n        if (it->second == 0) locals_.erase(it);\n        std::cout << \"delete \" << name << \": ok\\n\";\n    }\n\n    void finish() const {\n        long long total = 0;\n        for (const auto& entry : locals_) total += entry.second;\n        std::cout << \"finish: \";\n        if (hasPending()) std::cout << \"pending \" << pending_;\n        else std::cout << \"clear\";\n        std::cout << \", locals \" << total << \", cleared \" << cleared_ << \"\\n\";\n    }\n\nprivate:\n    bool hasPending() const { return !pending_.empty(); }\n\n    std::string pending_;\n    std::map<std::string, int> locals_;\n    int cleared_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    JniEnvSim env;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"find\") {\n            std::string name;\n            std::cin >> name;\n            env.find(name);\n        } else if (op == \"call\") {\n            int id = 0;\n            std::cin >> id;\n            env.call(id);\n        } else if (op == \"throw\") {\n            std::string cls;\n            std::cin >> cls;\n            env.throwNew(cls);\n        } else if (op == \"check\") {\n            env.check();\n        } else if (op == \"describe\") {\n            env.describe();\n        } else if (op == \"clear\") {\n            env.clear();\n        } else if (op == \"delete\") {\n            std::string name;\n            std::cin >> name;\n            env.del(name);\n        }\n    }\n    env.finish();\n    return 0;\n}",
      hint: "用一个 std::string 保存挂起类名，空串表示没有异常。find、call、throw 先查 hasPending；clear 打印后清空并计数；describe 只打印；delete 在 map 里减计数，减到零就 erase。finish 遍历 map 求和。",
      success: "你现在能解释「异常被吞掉」往往不是 JVM 的问题，而是 native 在挂起状态下继续调用。下一节把注意力从正确性转到成本：一次跨边界调用到底值多少。",
      tests: [
        {
          name: "挂起、检查与清除",
          stdin: "5\nfind jobject\nthrow java/lang/IllegalStateException\ncheck\nclear\ncheck\n",
          expected:
            "find jobject: local jobject\nthrow java/lang/IllegalStateException: pending\ncheck: pending java/lang/IllegalStateException\nclear: java/lang/IllegalStateException\ncheck: clear\nfinish: clear, locals 1, cleared 1\n",
        },
        {
          name: "白名单与阻断",
          stdin: "7\nthrow java/lang/OutOfMemoryError\ncall 7\nfind jclass\ndelete jclass\ndescribe\nclear\ndelete jclass\n",
          expected:
            "throw java/lang/OutOfMemoryError: pending\ncall 7: blocked\nfind jclass: blocked\ndelete jclass: unknown\ndescribe: java/lang/OutOfMemoryError\nclear: java/lang/OutOfMemoryError\ndelete jclass: unknown\nfinish: clear, locals 0, cleared 1\n",
        },
        {
          name: "重复抛出与清理空状态",
          stdin: "4\nfind jstring\nthrow java/lang/RuntimeException\nthrow java/lang/Error\nclear\n",
          expected:
            "find jstring: local jstring\nthrow java/lang/RuntimeException: pending\nthrow java/lang/Error: blocked\nclear: java/lang/RuntimeException\nfinish: clear, locals 1, cleared 1\n",
        },
        {
          name: "综合：清理后恢复调用与引用残留",
          stdin:
            "9\nfind jclass\nthrow java/lang/IllegalArgumentException\ncheck\nclear\ndelete jclass\ncall 1\nfind jclass\ncall 2\ndelete jclass\n",
          expected:
            "find jclass: local jclass\nthrow java/lang/IllegalArgumentException: pending\ncheck: pending java/lang/IllegalArgumentException\nclear: java/lang/IllegalArgumentException\ndelete jclass: ok\ncall 1: ok\nfind jclass: local jclass\ncall 2: ok\ndelete jclass: ok\nfinish: clear, locals 0, cleared 1\n",
        },
        {
          name: "综合：两次清除与未知引用",
          stdin:
            "9\nfind a\nthrow java/lang/IllegalStateException\nclear\nthrow java/io/IOException\ndescribe\nclear\ndelete a\ndelete b\nfinish\n",
          expected:
            "find a: local a\nthrow java/lang/IllegalStateException: pending\nclear: java/lang/IllegalStateException\nthrow java/io/IOException: pending\ndescribe: java/io/IOException\nclear: java/io/IOException\ndelete a: ok\ndelete b: unknown\nfinish: clear, locals 0, cleared 2\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：异常与返回值怎么配合",
      },
      {
        type: "p",
        text: "成熟的 native 库通常把 JNI 导出函数设计成返回状态码，异常只用于真正的意外。混用会出问题：如果函数既返回错误码又 ThrowNew，Java 调用方往往只检查其中一个，另一个信号被忽略。约定必须二选一：要么返回错误码且不抛异常，要么抛异常且返回值无意义。跨语言边界上，后者更贴近 Java 习惯，但要在文档里写明异常时返回值固定为 0 或 null。",
      },
      {
        type: "p",
        text: "还有一类细节是局部引用的生命周期。ExceptionOccurred 返回的 jthrowable 是局部引用，native 方法返回后自动失效；如果要把异常对象保存到下一次调用，必须在 Clear 之后用 NewGlobalRef 保活，并约定由谁 DeleteGlobalRef。多数场景不需要保存对象，只需要在 Clear 之前或之后把 message 复制成 std::string。顺序错了，日志里只剩一个空指针，栈信息也随 Clear 一起消失。",
      },
    ],
    quiz: [
      {
        q: "native 调用 Java 方法返回 null，第一步应该做什么？",
        options: [
          "直接判空并返回默认值",
          "调用 ExceptionCheck 确认是否有挂起异常",
          "立刻调用 ExceptionClear",
          "调用 DetachCurrentThread",
        ],
        answer: 1,
        explanation:
          "JNI 的占位返回值与真实空值无法区分，必须先查挂起异常；直接清或直接返回都会掩盖错误。",
      },
      {
        q: "想保留被挂起异常的 message，正确顺序是哪一组？",
        options: [
          "挂起时直接调用 getMessage，再 ExceptionClear",
          "ExceptionOccurred 取引用，ExceptionClear，再在异常对象上调用 getMessage，最后 DeleteLocalRef",
          "ExceptionDescribe 之后直接 ThrowNew",
          "ExceptionClear 之后异常对象立即失效，无法再读取",
        ],
        answer: 1,
        explanation:
          "挂起时不能调用其他 JNI 函数；先拿到 jthrowable 局部引用再 Clear，对象仍被引用保活，之后可以安全读取 message。",
      },
    ],
    interview: [
      {
        q: "为什么 ExceptionClear 之前不能 FindClass 或 ThrowNew？",
        a: "挂起异常是线程状态，JVM 规定此时只有一组白名单函数可以安全调用，FindClass、GetMethodID、Call 系列、ThrowNew 都不在其中。FindClass 可能因为类加载器或分配失败而返回空，CheckJNI 会直接以 JNI called with pending exception 终止进程。要抛新异常，必须先用 ExceptionClear 清掉旧状态，再 FindClass 并 ThrowNew；如果还想保留旧异常的信息，就在 Clear 之前用 ExceptionOccurred 保存 jthrowable，Clear 之后读取。",
      },
      {
        q: "如何把 C++ 异常翻译成 Java 异常，同时不泄漏资源？",
        a: "在每个导出函数的最外层包 try/catch，catch 到之后先确认没有挂起异常，再 FindClass 目标异常类、ThrowNew，并返回一个文档化的默认值。所有局部引用与 native 资源交给 RAII，保证 catch 路径也会释放。不要把 C++ 异常直接抛过 JNI 边界，那是未定义行为；如果工程用 -fno-exceptions 编译，就把分配改成 nothrow 并显式判空。最后用 catch(...) 兜底，避免异常逃出导出函数导致 abort。",
      },
    ],
  },
  {
    id: "jni-performance",
    trackId: "android",
    module: "构建与 JNI 边界",
    title: "JNI 调用成本：把逐元素跨边界改成批量",
    subtitle: "一次 JNI 调用比你想象的贵，数组访问尤其不能一个元素一次。",
    difficulty: 3,
    minutes: 32,
    tags: ["JNI", "GetIntArrayRegion", "Critical", "调用开销", "DirectByteBuffer"],
    objectives: [
      "估算逐元素、分块拷贝与临界区三条路径的调用次数与成本",
      "用 GetIntArrayRegion 分块替代逐元素访问，并处理余数",
      "说清 GetPrimitiveArrayCritical 的限制与适用场景",
    ],
    concepts: [
      {
        type: "p",
        text: "JNI 调用不是普通的函数调用。每次从 native 进入 Java 或反向返回，都要切换执行状态、检查参数、处理 GC 安全点，局部引用与异常状态也要维护。单次成本可能只有几十到几百纳秒，但逐元素访问会把一次成本乘以元素个数：一百万个元素就是一百万次跨边界，几十毫秒就这样消失了。JNI 性能优化的第一原则不是写更快的循环，而是减少跨边界的次数。",
      },
      {
        type: "table",
        headers: ["路径", "调用次数", "拷贝量", "适合场景"],
        rows: [
          ["逐元素 GetArrayRegion", "n 次", "n 个元素", "只读单个元素，n 很小"],
          ["分块 GetArrayRegion", "ceil(n / 块大小) 次", "n 个元素", "流式处理，需要本地缓冲"],
          ["GetArrayElements", "2 次（取与放）", "可能 0 或 n 个元素", "整块原地修改，持有时间短"],
          ["GetPrimitiveArrayCritical", "2 次", "通常 0 个元素", "极热循环，只做纯计算"],
          ["DirectByteBuffer", "2 次（地址与容量）", "0 个元素", "长期共享的大缓冲"],
        ],
      },
      {
        type: "code",
        title: "同样是读数组，调用次数差一个数量级",
        code: "constexpr jint kChunk = 256;\n\n// 差：每个元素一次 JNI 调用\nfor (jint i = 0; i < n; ++i) {\n    jint value = 0;\n    env->GetIntArrayRegion(arr, i, 1, &value);\n    sum += value;\n}\n\n// 好：一次拷一块，块内用普通循环\njint buffer[kChunk];\nfor (jint offset = 0; offset < n; offset += kChunk) {\n    const jint count = std::min(kChunk, n - offset);\n    env->GetIntArrayRegion(arr, offset, count, buffer);\n    for (jint i = 0; i < count; ++i) sum += buffer[i];\n}",
      },
      {
        type: "h",
        text: "三种数组访问方式，各有各的代价",
      },
      {
        type: "p",
        text: "GetIntArrayElements 返回一个 jint 指针，JVM 可能直接钉住 Java 数组，也可能返回一份副本。调用 ReleaseIntArrayElements 时，mode 为 0 会把修改复制回 Java 数组，mode 为 JNI_ABORT 则丢弃修改直接释放。它的优势是整块访问、代码直观；风险是忘记 Release、在持有时调用可能阻塞的 JNI 函数，或者在异常路径上直接返回导致指针泄漏。",
      },
      {
        type: "p",
        text: "GetIntArrayRegion 永远把指定区间复制到调用者提供的缓冲区，不 pin 数组，因此不存在忘记释放的问题，也不会阻碍 GC 移动对象。代价是每个元素都要复制一次，而且每次调用仍有固定开销，所以块不能太小。它适合流式处理：按固定大小分块，最后一块用 n 减 offset 处理余数。写回时用 SetIntArrayRegion，同样可以分块。区间越界时 JNI 会挂起 ArrayIndexOutOfBoundsException，调用后要检查异常。",
      },
      {
        type: "p",
        text: "GetPrimitiveArrayCritical 试图直接拿到数组内存而不复制，代价是进入临界区。临界区内不能调用其他 JNI 函数，不能阻塞，不能分配可能触发 GC 的对象，也不能嵌套获取另一个临界区。它可能让 GC 暂停或无法压缩堆，所以持有时间必须尽可能短。只读场景用 JNI_ABORT 释放，避免无意义的回写；需要写回时用 mode 0。它适合纯计算的紧凑循环，不适合回调、日志、锁等待。",
      },
      {
        type: "code",
        title: "临界区只做纯计算",
        code: "jint* data = static_cast<jint*>(\n    env->GetPrimitiveArrayCritical(arr, nullptr));\nif (data == nullptr) return 0;   // 通常已经挂起 OOM 异常\n\njint sum = 0;\nfor (jint i = 0; i < n; ++i) sum += data[i];\n\n// 区间内没有调用任何 JNI；只读所以用 JNI_ABORT\nenv->ReleasePrimitiveArrayCritical(arr, data, JNI_ABORT);\nreturn sum;",
      },
      {
        type: "h",
        text: "比循环更贵的是重复查找",
      },
      {
        type: "p",
        text: "FindClass 与 GetMethodID 都是查找操作，成本远高于一次普通 Call。把它们放在每次调用的热路径里，等于把缓存全部浪费。常见做法是在 JNI_OnLoad 里找到类，用 NewGlobalRef 保存为全局引用，方法 ID 直接缓存；方法 ID 在类未被卸载期间保持有效。多线程首次初始化要用 std::once_flag 或互斥量保护，避免重复 NewGlobalRef 造成泄漏。",
      },
      {
        type: "code",
        title: "缓存 jclass 与 jmethodID",
        code: "static jclass g_cls = nullptr;\nstatic jmethodID g_load = nullptr;\n\njint callLoad(JNIEnv* env, jobject obj) {\n    if (g_cls == nullptr) {\n        jclass local = env->GetObjectClass(obj);\n        g_cls = static_cast<jclass>(env->NewGlobalRef(local));\n        env->DeleteLocalRef(local);\n        g_load = env->GetMethodID(g_cls, \"load\", \"()I\");\n    }\n    return env->CallIntMethod(obj, g_load);\n}",
      },
      {
        type: "p",
        text: "字符串是另一个高频开销。GetStringUTFChars 要把 UTF-16 转成 modified UTF-8，可能分配内存，还必须用 ReleaseStringUTFChars 释放；把结果保存到 std::string 是正确做法，但保存 jchar 指针或忘记 Release 就会泄漏。只需要片段时，用 GetStringUTFRegion 把指定区间转换到栈上的缓冲区，避免整串分配；只需要 UTF-16 时用 GetStringRegion。回调密集的接口应尽量传 byte 数组或直接缓冲区，而不是每次构造字符串。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先测量，再决定改哪一层",
        text: "用 simpleperf 或 Perfetto 看 JNI 帧在热点中的占比，再决定是减少调用、减少拷贝还是缓存查找。成本模型里的常数只是教学单位，真实设备上不同 ART 版本、不同参数类型差异很大。微基准要防止编译器把结果优化掉，也要用有代表性的数据规模。",
      },
      {
        type: "p",
        text: "DirectByteBuffer 把 native 内存直接暴露给 Java，读写不经过数组拷贝，适合大缓冲与长期共享。native 侧用 GetDirectBufferAddress 拿地址，用 GetDirectBufferCapacity 拿容量，两者都要判空；地址在 Java 对象存活期间有效，因此必须持有强引用，不能只保存裸指针。跨语言共享还要约定字节序与对齐，Java 默认是大端，native 结构体通常按本机字节序解释。",
      },
    ],
    exercise: {
      title: "数组扫描的调用账本",
      brief:
        "读入数组长度 n、块大小 b、访问路径 mode 与 callback 标记，按教学成本模型算出调用次数与总成本。模型规定：每次 JNI 调用 12 单位；逐元素路径每个元素一次调用并额外 1 单位访问；分块路径每块一次调用，拷贝每个元素 2 单位；临界区一次进场，直接访问每个元素 1 单位。若请求 critical 但 callback 为 1，说明临界区内需要回调 Java，这是非法的，必须回退到分块路径。",
      requirements: [
        "第一行读 n、b、mode、callback，随后读 n 个整数；n 为 0 时不读数据",
        "mode 取 scalar、region、critical；callback 为 1 且 mode 为 critical 时输出非法说明并回退 region",
        "scalar 的调用次数与块数都是 n，成本为 13 乘以 n",
        "region 的块数为 ceil(n / b)，调用次数等于块数，成本为块数乘 12 加 n 乘 2",
        "critical 的调用次数与块数都是 1，成本为 12 加 n；n 为 0 时仍算一次进场",
        "依次输出 requested、可选的非法说明、effective、calls、chunks、sum、cost",
      ],
      starter: "#include <iostream>\n#include <string>\n#include <vector>\n\nint main() {\n    long long n = 0;\n    long long b = 1;\n    std::string mode;\n    int callback = 0;\n    if (!(std::cin >> n >> b >> mode >> callback)) return 0;\n    if (n < 0) n = 0;\n    if (b < 1) b = 1;\n\n    std::vector<long long> values(static_cast<std::size_t>(n));\n    long long sum = 0;\n    for (long long i = 0; i < n; ++i) {\n        std::cin >> values[static_cast<std::size_t>(i)];\n        sum += values[static_cast<std::size_t>(i)];\n    }\n\n    // TODO: 判断 critical 与 callback 是否冲突，确定 effective\n    std::string effective = mode;\n    bool illegal = false;\n\n    long long calls = 0;\n    long long chunks = 0;\n    long long cost = 0;\n\n    // TODO: 按 effective 计算 calls、chunks、cost\n\n    std::cout << \"requested \" << mode << \"\\n\";\n    if (illegal) {\n        std::cout << \"critical: illegal (callback inside critical section)\\n\";\n    }\n    std::cout << \"effective \" << effective << \"\\n\";\n    std::cout << \"calls \" << calls << \"\\n\";\n    std::cout << \"chunks \" << chunks << \"\\n\";\n    std::cout << \"sum \" << sum << \"\\n\";\n    std::cout << \"cost \" << cost << \"\\n\";\n    return 0;\n}",
      solution: "#include <iostream>\n#include <string>\n#include <vector>\n\nint main() {\n    long long n = 0;\n    long long b = 1;\n    std::string mode;\n    int callback = 0;\n    if (!(std::cin >> n >> b >> mode >> callback)) return 0;\n    if (n < 0) n = 0;\n    if (b < 1) b = 1;\n\n    std::vector<long long> values(static_cast<std::size_t>(n));\n    long long sum = 0;\n    for (long long i = 0; i < n; ++i) {\n        std::cin >> values[static_cast<std::size_t>(i)];\n        sum += values[static_cast<std::size_t>(i)];\n    }\n\n    std::string effective = mode;\n    bool illegal = false;\n    if (mode == \"critical\" && callback != 0) {\n        illegal = true;\n        effective = \"region\";\n    }\n\n    long long calls = 0;\n    long long chunks = 0;\n    long long cost = 0;\n    if (effective == \"scalar\") {\n        calls = n;\n        chunks = n;\n        cost = n * 13;\n    } else if (effective == \"region\") {\n        chunks = (n + b - 1) / b;\n        calls = chunks;\n        cost = chunks * 12 + n * 2;\n    } else if (effective == \"critical\") {\n        calls = 1;\n        chunks = 1;\n        cost = 12 + n;\n    } else {\n        effective = \"region\";\n        chunks = (n + b - 1) / b;\n        calls = chunks;\n        cost = chunks * 12 + n * 2;\n    }\n\n    std::cout << \"requested \" << mode << \"\\n\";\n    if (illegal) {\n        std::cout << \"critical: illegal (callback inside critical section)\\n\";\n    }\n    std::cout << \"effective \" << effective << \"\\n\";\n    std::cout << \"calls \" << calls << \"\\n\";\n    std::cout << \"chunks \" << chunks << \"\\n\";\n    std::cout << \"sum \" << sum << \"\\n\";\n    std::cout << \"cost \" << cost << \"\\n\";\n    return 0;\n}",
      hint: "先用一个 if 处理 critical 与 callback 的冲突，把结果写进 effective。三个分支各自算 calls 与 chunks，cost 按题目给的公式。注意 region 的向上取整写法 (n + b - 1) / b，以及 n 为 0 时不要读元素。",
      success: "你已经能把 JNI 成本拆成调用次数与拷贝量。下一节继续往下：跨边界拿到的指针、malloc 的块和直接缓冲区，分别该由谁释放。",
      tests: [
        {
          name: "分块拷贝基本路径",
          stdin: "4 2 region 0\n1 2 3 4\n",
          expected:
            "requested region\neffective region\ncalls 2\nchunks 2\nsum 10\ncost 32\n",
        },
        {
          name: "逐元素路径与负数",
          stdin: "5 1 scalar 0\n-1 -2 3 4 -5\n",
          expected:
            "requested scalar\neffective scalar\ncalls 5\nchunks 5\nsum -1\ncost 65\n",
        },
        {
          name: "临界区一次进场",
          stdin: "6 4 critical 0\n2 4 6 8 10 12\n",
          expected:
            "requested critical\neffective critical\ncalls 1\nchunks 1\nsum 42\ncost 18\n",
        },
        {
          name: "综合：临界区带回调回退分批",
          stdin: "7 3 critical 1\n1 2 3 4 5 6 7\n",
          expected:
            "requested critical\ncritical: illegal (callback inside critical section)\neffective region\ncalls 3\nchunks 3\nsum 28\ncost 50\n",
        },
        {
          name: "综合：空数组与零调用",
          stdin: "0 8 scalar 0\n",
          expected:
            "requested scalar\neffective scalar\ncalls 0\nchunks 0\nsum 0\ncost 0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：临界区为什么必须短",
      },
      {
        type: "p",
        text: "GetPrimitiveArrayCritical 可能直接钉住 Java 堆里的数组，使 GC 无法移动它；在某些实现里还会让 GC 等待或让其他线程停在一个安全点上。临界区里做一次长循环、等一把锁、写日志或回调 Java，都会把这段等待放大成整个进程的停顿。正确用法是把临界区压缩到纯计算：拿指针、跑紧凑循环、立刻 Release，需要回调就退出临界区再调用。",
      },
      {
        type: "p",
        text: "还需要分清教学成本模型与真实数字。真实开销取决于参数类型、ART 版本、是否 CheckJNI、CPU 频率与缓存状态。用 simpleperf 看 JNI 帧占比，用 Perfetto 看线程时间线，再用接近线上分布的数据做微基准。微基准要防止结果被优化掉，也要包含热身与多次迭代；只看一次运行的数字，很容易把噪声当成收益。",
      },
    ],
    quiz: [
      {
        q: "逐元素调用 GetIntArrayRegion 的主要问题是什么？",
        options: [
          "每次调用都有固定开销，n 个元素会把开销放大 n 倍",
          "它一定会复制整个数组",
          "它会永久钉住 Java 数组",
          "它只能在主线程调用",
        ],
        answer: 0,
        explanation:
          "GetIntArrayRegion 只复制指定区间，不会 pin 数组；真正的问题是每个元素一次调用，固定开销乘以元素个数。",
      },
      {
        q: "GetPrimitiveArrayCritical 的临界区内适合做什么？",
        options: [
          "调用 Java 回调更新进度",
          "只做纯计算，并尽快 Release",
          "嵌套获取另一个数组的临界区",
          "阻塞等待另一把锁",
        ],
        answer: 1,
        explanation:
          "临界区内不能调用其他 JNI 函数、不能阻塞、不能嵌套；它只适合紧凑的纯计算，并且要尽快释放。",
      },
    ],
    interview: [
      {
        q: "GetArrayElements 与 GetArrayRegion 应该怎么选？",
        a: "需要整块原地读写、并且能在很短时间内 Release 时，用 GetArrayElements；它可能 pin 住数组，也可能给副本，所以必须配对 Release，只读时用 JNI_ABORT，写回用 mode 0，异常路径也要释放。只是读一段或流式处理时，用 GetArrayRegion 更稳：它总是复制到本地缓冲，不阻碍 GC，也不存在忘记释放的问题，代价是拷贝成本，所以要选合适的块大小。极热且纯计算的循环才考虑 Critical；长期共享的大缓冲用 DirectByteBuffer。",
      },
      {
        q: "如何系统性地降低一段 JNI 代码的开销？",
        a: "先量化：用 simpleperf 或 Perfetto 确认 JNI 帧在热点中的占比，避免优化错对象。然后按顺序做：合并调用与分块，减少跨边界次数；减少拷贝，选择 Region、Elements、Critical 或 DirectByteBuffer；减少字符串与对象的构造；缓存 jclass 与 jmethodID，避免热路径 FindClass；最后才考虑 Android 的 FastNative 或 CriticalNative 注解。每改一步都复测，并记录设备、数据规模与 ART 版本。",
      },
    ],
  },
  {
    id: "jni-native-memory",
    trackId: "android",
    module: "构建与 JNI 边界",
    title: "Native 内存：谁分配，谁释放，何时失效",
    subtitle: "GetByteArrayElements 的指针、malloc 的块与 DirectBuffer 的地址，各有各的释放方式。",
    difficulty: 3,
    minutes: 36,
    tags: ["JNI", "GetByteArrayElements", "DirectByteBuffer", "泄漏", "所有权"],
    objectives: [
      "区分钉住指针、native 堆与直接缓冲区的生命周期和释放方式",
      "用配对记账发现泄漏、重复释放与错误释放",
      "解释为什么不能把 JNI 返回的指针保存到下一次调用",
    ],
    concepts: [
      {
        type: "p",
        text: "JNI 边界上同时存在三类内存。Java 堆由 GC 管理，native 只能通过 JNI 间接访问；native 堆由 malloc 或 new 分配，必须手动释放；直接缓冲区是一块 native 内存，被一个 Java 对象引用，释放责任取决于谁分配了它。崩溃与泄漏大多不是算法错误，而是把某类内存交给了错误的释放者，或者释放得太早、太晚。",
      },
      {
        type: "table",
        headers: ["资源", "获取方式", "释放方式", "常见错误"],
        rows: [
          ["Java 数组元素", "GetByteArrayElements", "ReleaseByteArrayElements，mode 0 或 JNI_ABORT", "忘记 Release，异常路径直接返回"],
          ["临界区数组", "GetPrimitiveArrayCritical", "ReleasePrimitiveArrayCritical", "临界区内调用 JNI 或阻塞"],
          ["字符串字符", "GetStringUTFChars", "ReleaseStringUTFChars", "复制到 std::string 后忘记释放"],
          ["全局引用", "NewGlobalRef", "DeleteGlobalRef", "重复创建，旧引用无人释放"],
          ["直接缓冲区", "NewDirectByteBuffer", "由创建者显式 free，或交给 Java 的 close 协议", "Java 还在用就 free"],
          ["native 堆", "malloc 或 new", "free 或 delete", "配对错误，重复释放"],
        ],
      },
      {
        type: "code",
        title: "取数组元素必须配对释放",
        code: "jbyte* data = env->GetByteArrayElements(arr, nullptr);\nif (data == nullptr) return;   // 通常已经挂起 OOM 异常\n\nstd::memcpy(data, source, n);\n// mode 0 表示把修改复制回 Java 数组\nenv->ReleaseByteArrayElements(arr, data, 0);",
      },
      {
        type: "h",
        text: "钉住的内存为什么危险",
      },
      {
        type: "p",
        text: "GetByteArrayElements 可能直接返回指向 Java 堆内部的指针，这会把数组钉住，使 GC 无法移动或压缩它；也可能返回一份副本，调用者根本无法预知是哪一种。指针只在 Release 之前有效，native 方法返回后一定失效，不能存进成员变量留给下一次调用。钉住期间越长，GC 停顿与堆碎片的风险越大，所以取用要短，Release 要在同一线程完成。",
      },
      {
        type: "code",
        title: "用 RAII 保证所有路径都释放",
        code: "class ScopedByteArray {\npublic:\n    // mode 传 0 表示写回，传 JNI_ABORT 表示丢弃修改\n    ScopedByteArray(JNIEnv* env, jbyteArray array, jint mode = JNI_ABORT)\n        : env_(env), array_(array), mode_(mode),\n          data_(env->GetByteArrayElements(array, nullptr)) {}\n\n    ~ScopedByteArray() {\n        if (data_ != nullptr) {\n            env_->ReleaseByteArrayElements(array_, data_, mode_);\n        }\n    }\n\n    ScopedByteArray(const ScopedByteArray&) = delete;\n    ScopedByteArray& operator=(const ScopedByteArray&) = delete;\n\n    jbyte* data() const { return data_; }\n    bool valid() const { return data_ != nullptr; }\n\nprivate:\n    JNIEnv* env_;\n    jbyteArray array_;\n    jint mode_;\n    jbyte* data_;\n};",
      },
      {
        type: "h",
        text: "native 堆与直接缓冲区",
      },
      {
        type: "p",
        text: "native 堆的规则很朴素：malloc 配 free，new 配 delete，new[] 配 delete[]，不能混用。真正难的是所有权：一块内存可能被 native 结构体、Java 对象和后台线程同时引用，谁都不知道该由谁释放。工程上要么规定唯一所有者，要么用引用计数，要么把释放集中到一个显式的 close 接口；依赖 GC 回收 native 内存，通常意味着泄漏会拖到进程退出。",
      },
      {
        type: "p",
        text: "NewDirectByteBuffer 把一块 native 内存包装成 Java 的 DirectByteBuffer，读写不再经过数组拷贝。关键点是 JVM 不接管这块内存的释放：它不知道你是用 malloc、mmap 还是内存池分配的，所以 GC 不会替你 free。必须由创建者提供显式释放路径，并保证 Java 侧不再访问之后才执行。反过来说，如果 native 提前 free，而 Java 还持有缓冲区，下一次读写就是悬垂指针。",
      },
      {
        type: "code",
        title: "直接缓冲区的所有权要写清楚",
        code: "jobject makeBuffer(JNIEnv* env, std::size_t capacity) {\n    void* memory = std::malloc(capacity);\n    if (memory == nullptr) return nullptr;\n\n    jobject buffer = env->NewDirectByteBuffer(\n        memory, static_cast<jlong>(capacity));\n    if (buffer == nullptr) {\n        std::free(memory);\n        return nullptr;\n    }\n    // 返回给 Java 后，由 close 接口回调 native 释放这块 memory\n    return buffer;\n}\n\nextern \"C\" JNIEXPORT void JNICALL\nJava_com_example_Native_freeBuffer(JNIEnv*, jclass, jlong address) {\n    std::free(reinterpret_cast<void*>(address));\n}",
      },
      {
        type: "p",
        text: "全局引用同样是资源。NewGlobalRef 会让被引用的类或对象一直存活，直到 DeleteGlobalRef；它还会把 ClassLoader 一起钉住，泄漏多了就是 metaspace 增长。局部引用则在 native 方法返回或线程 detach 时统一释放，循环里创建的要手动删除。把 jclass 缓存成全局引用是常见优化，但缓存的生命周期必须和模块生命周期一致，卸载模块时要成对清理。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三个最像「已经写好」的泄漏",
        text: "第一，GetStringUTFChars 之后把内容复制进 std::string，却忘了 ReleaseStringUTFChars。第二，把 GetByteArrayElements 返回的 jbyte 指针存进成员变量，下一次调用继续使用，此时它可能已经被 GC 移动或释放。第三，NewDirectByteBuffer 包装 malloc 内存后，既没有 close 协议，也没有在 native 析构里 free，内存一直涨到 OOM。",
      },
      {
        type: "p",
        text: "异常与提前返回是释放逻辑最容易漏的地方。任何 Get 之后都可能失败并挂起异常，任何 C++ 异常都可能从中间跳出；如果释放写在函数末尾，这些路径就全漏了。做法是把每个资源包进 RAII 对象，让析构负责释放；对于必须显式 close 的直接缓冲区，用一个幂等的 close 函数，重复调用只生效一次，避免 double free。释放顺序也要注意：先停掉使用该内存的线程或回调，再 free。",
      },
      {
        type: "p",
        text: "排查 native 内存问题，先分清是泄漏还是缓存。ASan 能抓越界、悬垂与 double free，HWASan 在真机上对越界与悬垂访问更友好；Android 的 malloc_debug 与 heapprofd 能看分配栈与增长趋势；CheckJNI 能把错误的 JNI 用法变成明确报错。RSS 上涨不一定是泄漏，allocator 可能保留空闲页；反过来，RSS 不涨也不代表没有泄漏，小块内存可能被复用掩盖。要结合分配栈与复现路径判断。",
      },
    ],
    exercise: {
      title: "Native 内存与引用账本",
      brief:
        "模拟 native 侧的资源账本：alloc 对应 malloc，pin 对应 GetByteArrayElements，free 只释放 native 块，release 与 abort 对应 ReleaseByteArrayElements 的两种 mode。任何没有配对的区域都会在结束时作为 leak 列出。真实代码里这些配对关系就是排查泄漏时最该先画的表。",
      requirements: [
        "读操作数 q，随后 q 条操作：alloc 名称 字节数、pin 名称 字节数、write 名称 偏移 值、read 名称 偏移、free 名称、release 名称、abort 名称",
        "alloc 与 pin 遇到重名输出 duplicate，字节数小于等于 0 输出 invalid-size；成功时记录区域并输出字节数",
        "write 与 read 先判断区域是否存在，再判断偏移是否越界；成功时输出偏移与值",
        "free 只接受 native 区域，遇到 pinned 输出 wrong-release；release 与 abort 只接受 pinned 区域，遇到 native 输出 not-pinned",
        "release 与 abort 输出 dirty 的偏移个数；结束时输出 live 数量、live 字节数、累计分配与累计释放",
        "仍有存活区域时按名称升序逐个输出 leak 行，否则输出 leak: none",
      ],
      starter: "#include <iostream>\n#include <map>\n#include <set>\n#include <string>\n#include <vector>\n\nstruct Region {\n    std::string kind;\n    long long bytes = 0;\n    std::vector<int> data;\n    std::set<long long> dirty;\n};\n\nclass Ledger {\npublic:\n    void alloc(const std::string& name, long long bytes) {\n        create(\"alloc\", name, bytes, \"native\");\n    }\n\n    void pin(const std::string& name, long long bytes) {\n        create(\"pin\", name, bytes, \"pinned\");\n    }\n\n    void write(const std::string& name, long long offset, int value) {\n        // TODO: 未知区域、越界、正常写入三种输出\n        (void)name; (void)offset; (void)value;\n    }\n\n    void read(const std::string& name, long long offset) const {\n        // TODO: 未知区域、越界、正常读取三种输出\n        (void)name; (void)offset;\n    }\n\n    void free(const std::string& name) {\n        // TODO: 只释放 native 区域；pinned 区域报 wrong-release\n        (void)name;\n    }\n\n    void release(const std::string& name, bool commit) {\n        // TODO: 只处理 pinned 区域；native 区域报 not-pinned\n        (void)name; (void)commit;\n    }\n\n    void summary() const {\n        // TODO: 输出汇总与 leak 行\n        (void)allocated_;\n        (void)released_;\n    }\n\nprivate:\n    void create(const std::string& op, const std::string& name, long long bytes,\n                const std::string& kind) {\n        // TODO: 重名、非法大小、正常创建\n        (void)op; (void)name; (void)bytes; (void)kind;\n    }\n\n    std::map<std::string, Region> regions_;\n    long long allocated_ = 0;\n    long long released_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    Ledger ledger;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"alloc\" || op == \"pin\") {\n            std::string name;\n            long long bytes = 0;\n            std::cin >> name >> bytes;\n            if (op == \"alloc\") ledger.alloc(name, bytes);\n            else ledger.pin(name, bytes);\n        } else if (op == \"write\") {\n            std::string name;\n            long long offset = 0;\n            int value = 0;\n            std::cin >> name >> offset >> value;\n            ledger.write(name, offset, value);\n        } else if (op == \"read\") {\n            std::string name;\n            long long offset = 0;\n            std::cin >> name >> offset;\n            ledger.read(name, offset);\n        } else if (op == \"free\") {\n            std::string name;\n            std::cin >> name;\n            ledger.free(name);\n        } else if (op == \"release\") {\n            std::string name;\n            std::cin >> name;\n            ledger.release(name, true);\n        } else if (op == \"abort\") {\n            std::string name;\n            std::cin >> name;\n            ledger.release(name, false);\n        }\n    }\n    ledger.summary();\n    return 0;\n}",
      solution: "#include <iostream>\n#include <map>\n#include <set>\n#include <string>\n#include <vector>\n\nstruct Region {\n    std::string kind;\n    long long bytes = 0;\n    std::vector<int> data;\n    std::set<long long> dirty;\n};\n\nclass Ledger {\npublic:\n    void alloc(const std::string& name, long long bytes) {\n        create(\"alloc\", name, bytes, \"native\");\n    }\n\n    void pin(const std::string& name, long long bytes) {\n        create(\"pin\", name, bytes, \"pinned\");\n    }\n\n    void write(const std::string& name, long long offset, int value) {\n        auto it = regions_.find(name);\n        if (it == regions_.end()) {\n            std::cout << \"write \" << name << \": unknown\\n\";\n            return;\n        }\n        if (offset < 0 || offset >= it->second.bytes) {\n            std::cout << \"write \" << name << \": out-of-bounds\\n\";\n            return;\n        }\n        it->second.data[static_cast<std::size_t>(offset)] = value;\n        it->second.dirty.insert(offset);\n        std::cout << \"write \" << name << \"[\" << offset << \"] = \" << value << \"\\n\";\n    }\n\n    void read(const std::string& name, long long offset) const {\n        auto it = regions_.find(name);\n        if (it == regions_.end()) {\n            std::cout << \"read \" << name << \": unknown\\n\";\n            return;\n        }\n        if (offset < 0 || offset >= it->second.bytes) {\n            std::cout << \"read \" << name << \": out-of-bounds\\n\";\n            return;\n        }\n        std::cout << \"read \" << name << \"[\" << offset << \"] = \"\n                  << it->second.data[static_cast<std::size_t>(offset)] << \"\\n\";\n    }\n\n    void free(const std::string& name) {\n        auto it = regions_.find(name);\n        if (it == regions_.end()) {\n            std::cout << \"free \" << name << \": unknown\\n\";\n            return;\n        }\n        if (it->second.kind == \"pinned\") {\n            std::cout << \"free \" << name << \": wrong-release (pinned)\\n\";\n            return;\n        }\n        released_ += it->second.bytes;\n        std::cout << \"free \" << name << \": freed \" << it->second.bytes << \" bytes\\n\";\n        regions_.erase(it);\n    }\n\n    void release(const std::string& name, bool commit) {\n        auto it = regions_.find(name);\n        if (it == regions_.end()) {\n            std::cout << (commit ? \"release \" : \"abort \") << name << \": unknown\\n\";\n            return;\n        }\n        if (it->second.kind == \"native\") {\n            std::cout << (commit ? \"release \" : \"abort \") << name << \": not-pinned\\n\";\n            return;\n        }\n        const long long dirty = static_cast<long long>(it->second.dirty.size());\n        released_ += it->second.bytes;\n        if (commit) {\n            std::cout << \"release \" << name << \": committed, dirty \" << dirty << \"\\n\";\n        } else {\n            std::cout << \"abort \" << name << \": discarded, dirty \" << dirty << \"\\n\";\n        }\n        regions_.erase(it);\n    }\n\n    void summary() const {\n        long long liveBytes = 0;\n        for (const auto& entry : regions_) liveBytes += entry.second.bytes;\n        std::cout << \"summary: live \" << regions_.size() << \", live-bytes \" << liveBytes\n                  << \", allocated \" << allocated_ << \", released \" << released_ << \"\\n\";\n        if (regions_.empty()) {\n            std::cout << \"leak: none\\n\";\n            return;\n        }\n        for (const auto& entry : regions_) {\n            std::cout << \"leak \" << entry.first << \": \" << entry.second.kind << \" \"\n                      << entry.second.bytes << \"\\n\";\n        }\n    }\n\nprivate:\n    void create(const std::string& op, const std::string& name, long long bytes,\n                const std::string& kind) {\n        if (regions_.count(name)) {\n            std::cout << op << \" \" << name << \": duplicate\\n\";\n            return;\n        }\n        if (bytes <= 0) {\n            std::cout << op << \" \" << name << \": invalid-size\\n\";\n            return;\n        }\n        Region region;\n        region.kind = kind;\n        region.bytes = bytes;\n        region.data.assign(static_cast<std::size_t>(bytes), 0);\n        regions_.emplace(name, std::move(region));\n        allocated_ += bytes;\n        std::cout << op << \" \" << name << \": \" << bytes << \" bytes\\n\";\n    }\n\n    std::map<std::string, Region> regions_;\n    long long allocated_ = 0;\n    long long released_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    Ledger ledger;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"alloc\" || op == \"pin\") {\n            std::string name;\n            long long bytes = 0;\n            std::cin >> name >> bytes;\n            if (op == \"alloc\") ledger.alloc(name, bytes);\n            else ledger.pin(name, bytes);\n        } else if (op == \"write\") {\n            std::string name;\n            long long offset = 0;\n            int value = 0;\n            std::cin >> name >> offset >> value;\n            ledger.write(name, offset, value);\n        } else if (op == \"read\") {\n            std::string name;\n            long long offset = 0;\n            std::cin >> name >> offset;\n            ledger.read(name, offset);\n        } else if (op == \"free\") {\n            std::string name;\n            std::cin >> name;\n            ledger.free(name);\n        } else if (op == \"release\") {\n            std::string name;\n            std::cin >> name;\n            ledger.release(name, true);\n        } else if (op == \"abort\") {\n            std::string name;\n            std::cin >> name;\n            ledger.release(name, false);\n        }\n    }\n    ledger.summary();\n    return 0;\n}",
      hint: "用 map 保存区域，value 里再放 data 与 dirty 集合。create 先查重名，再判字节数。write 与 read 的顺序都是先 unknown 再 out-of-bounds。free、release、abort 按 kind 分派，成功时累加 released_ 并从 map 删除。summary 遍历 map 输出 leak，map 本身已按名称排序。",
      success: "你已经能画出 native 侧的配对表。把同样的账本用在真实工程里，先问每个指针的所有者是谁、释放点在哪，再写代码。",
      tests: [
        {
          name: "分配、写入与释放",
          stdin:
            "5\nalloc scratch 8\nwrite scratch 3 42\nread scratch 3\nfree scratch\nread scratch 3\n",
          expected:
            "alloc scratch: 8 bytes\nwrite scratch[3] = 42\nread scratch[3] = 42\nfree scratch: freed 8 bytes\nread scratch: unknown\nsummary: live 0, live-bytes 0, allocated 8, released 8\nleak: none\n",
        },
        {
          name: "pin 的提交与丢弃",
          stdin:
            "6\npin a 4\nwrite a 1 7\nrelease a\npin b 4\nwrite b 2 9\nabort b\n",
          expected:
            "pin a: 4 bytes\nwrite a[1] = 7\nrelease a: committed, dirty 1\npin b: 4 bytes\nwrite b[2] = 9\nabort b: discarded, dirty 1\nsummary: live 0, live-bytes 0, allocated 8, released 8\nleak: none\n",
        },
        {
          name: "错误释放与越界",
          stdin:
            "6\npin buf 4\nwrite buf 4 1\nfree buf\nrelease buf\nread buf 0\nabort buf\n",
          expected:
            "pin buf: 4 bytes\nwrite buf: out-of-bounds\nfree buf: wrong-release (pinned)\nrelease buf: committed, dirty 0\nread buf: unknown\nabort buf: unknown\nsummary: live 0, live-bytes 0, allocated 4, released 4\nleak: none\n",
        },
        {
          name: "综合：泄漏、重复释放与追加分配",
          stdin:
            "7\nalloc a 8\nalloc b 16\nwrite b 0 5\nfree a\nfree a\nfree b\nalloc c 4\n",
          expected:
            "alloc a: 8 bytes\nalloc b: 16 bytes\nwrite b[0] = 5\nfree a: freed 8 bytes\nfree a: unknown\nfree b: freed 16 bytes\nalloc c: 4 bytes\nsummary: live 1, live-bytes 4, allocated 28, released 24\nleak c: native 4\n",
        },
        {
          name: "综合：非法大小、重名与 pin 释放",
          stdin:
            "8\npin x 0\npin x 2\npin y 2\nalloc x 8\nrelease y\nfree x\nabort x\nread y 0\n",
          expected:
            "pin x: invalid-size\npin x: 2 bytes\npin y: 2 bytes\nalloc x: duplicate\nrelease y: committed, dirty 0\nfree x: wrong-release (pinned)\nabort x: discarded, dirty 0\nread y: unknown\nsummary: live 0, live-bytes 0, allocated 4, released 4\nleak: none\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：pin 与 GC 的相互影响",
      },
      {
        type: "p",
        text: "钉住一块 Java 数组，等于告诉 GC 这段时间不能移动它。移动是压缩堆、消除碎片的关键步骤，长时间 pin 会让 GC 选择更保守的策略，停顿变长，堆更容易碎。GetPrimitiveArrayCritical 还可能让 GC 直接等待，所以临界区里不能做长循环、不能阻塞、不能回调 Java。复制到本地缓冲区会多一次拷贝，但把 GC 的自由度还了回去，大数组与长时间处理时反而更稳。",
      },
      {
        type: "p",
        text: "直接缓冲区把所有权问题暴露得最清楚。new 出来的内存必须有唯一的释放点，Java 侧的 close 与 native 侧的 free 要能对应上；重复 close 要幂等，close 之后 Java 侧不能再读写，后台线程也要先停。即使某些直接缓冲区带有 Cleaner，依赖它也只能保证最终释放，无法保证及时；而 NewDirectByteBuffer 包装的内存根本没有 Cleaner，不显式 free 就是一直泄漏。把协议写进接口文档，比事后用 sanitizer 抓 double free 便宜得多。",
      },
    ],
    quiz: [
      {
        q: "GetByteArrayElements 返回的指针，正确释放方式是什么？",
        options: [
          "用 std::free 释放",
          "用 ReleaseByteArrayElements，mode 取 0 或 JNI_ABORT",
          "用 delete[] 释放",
          "不需要释放，GC 会处理",
        ],
        answer: 1,
        explanation:
          "元素指针可能指向钉住的 Java 堆，也可能是 JVM 分配的副本，只能交回 ReleaseByteArrayElements；mode 决定是否写回。",
      },
      {
        q: "NewDirectByteBuffer 包装一块 malloc 内存后，谁负责释放？",
        options: [
          "Java GC 会自动释放",
          "JVM 的 Cleaner 会自动释放",
          "native 代码显式释放，并保证 Java 侧不再访问",
          "调用 DeleteGlobalRef 即可",
        ],
        answer: 2,
        explanation:
          "JVM 不知道这块内存的分配方式，不会替你 free；必须由创建者提供释放路径，并与 Java 侧的使用生命周期对齐。",
      },
    ],
    interview: [
      {
        q: "GetByteArrayElements 返回的指针能保存到下一次调用吗？",
        a: "不能。这个指针只在 Release 之前有效，native 方法返回后一定失效；它可能指向被钉住的 Java 堆，GC 在 Release 之后可以移动或回收数组。把它存进成员变量、后台线程或缓存，下一次使用就是悬垂指针。正确做法是每次使用都重新获取并在同一线程 Release，或者复制到自己的 native 缓冲区，或者改用 DirectByteBuffer 明确所有权。只读时用 JNI_ABORT，避免无意义的回写。",
      },
      {
        q: "如何为 JNI 层设计一套不容易泄漏的内存所有权？",
        a: "先给每类资源定唯一所有者：Java 数组元素归 JNIEnv 的获取与释放对，native 块归创建它的模块，直接缓冲区归显式 close 协议。再用 RAII 包住获取与释放，保证异常与提前返回也会执行；对必须跨调用存活的资源用引用计数或明确的生命周期接口。不要让 GC 决定 native 内存的释放时机，也不要让 Java 与 native 同时拥有 free 的权力。最后用 ASan、HWASan、CheckJNI 与 heapprofd 在 CI 和真机上验证，重点覆盖异常路径与重复 close。",
      },
    ],
  },
];
