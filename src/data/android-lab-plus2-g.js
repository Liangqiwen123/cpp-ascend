// Native Lab · Android 扩展包 G。
// 三课都归入 curriculum.js 的 android-jni（构建与 JNI 边界）。
// 所有练习都是纯 C++20 的 stdin/stdout 程序：用表结构模拟 ClassLoader、回调分发与
// 线程附着状态，真实 JNI API 在正文中说明，不依赖 Android 运行时。
// 字符串统一使用普通双引号，不使用模板字面量。
export const ANDROID_LAB_PLUS2_G_LESSONS = [
  {
    id: "jni-classloader",
    trackId: "android",
    module: "构建与 JNI 边界",
    title: "ClassLoader：FindClass 的上下文与缓存",
    subtitle: "FindClass 不是按名字全局搜索，它站在某个 ClassLoader 的肩膀上。",
    difficulty: 3,
    minutes: 33,
    tags: ["JNI", "FindClass", "ClassLoader", "双亲委派", "GlobalRef"],
    objectives: [
      "说清 FindClass 在 Java 调用、native 线程与 JNI_OnLoad 三种上下文里分别使用哪个 ClassLoader",
      "用双亲委派解释同一类名为什么可能解析失败，或者产生两个不同的 Class 对象",
      "在 JNI_OnLoad 直接缓存 jclass 与缓存 ClassLoader 再 loadClass 之间做出选择，并正确释放全局引用",
    ],
    concepts: [
      {
        type: "p",
        text: "FindClass 的行为取决于调用它的那一刻线程处在什么上下文。由 Java 调用进入 native 方法时，FindClass 使用声明该 native 方法的类所属的 ClassLoader；native 线程自己 attach 之后没有 Java 帧，FindClass 退回系统 ClassLoader，只能看到 boot classpath 与系统库，看不到应用自己的类。很多「本地调试正常、线上 native 线程报 ClassNotFound」的问题，就出在这条规则上。",
      },
      {
        type: "table",
        headers: ["调用场景", "使用的 ClassLoader", "能否找到应用类"],
        rows: [
          ["Java 调 native", "声明 native 方法的类的 loader", "能"],
          ["native 线程（已 attach）", "系统 ClassLoader", "通常不能"],
          ["JNI_OnLoad", "加载动态库的 loader", "能"],
          ["ClassLoader.loadClass", "显式指定的 loader", "取决于该 loader 的可见范围"],
        ],
      },
      {
        type: "h",
        text: "双亲委派：先问父亲，再自己定义",
      },
      {
        type: "p",
        text: "ClassLoader 在加载一个名字时，先把请求交给 parent，parent 再交给它的 parent，直到 bootstrap；只有所有祖先都找不到，才由当前 loader 自己查找。于是 app loader 能看到 boot 里的 java/lang/String，boot 却看不到 app 里的 com/example/Engine。这个方向性很重要：子加载器对父可见，父对子不可见，兄弟之间也互不可见。",
      },
      {
        type: "p",
        text: "同一个类名被两个 loader 各自定义，会产生两个完全不同的 Class 对象：静态字段不共享，instanceof 互相为假，强转抛 ClassCastException。插件化、热修复与多 ClassLoader 容器里，「类找不到」和「类重复」往往是同一个根因：解析时用的 loader 与对象实际所属的 loader 不是同一个。",
      },
      {
        type: "code",
        title: "在 JNI_OnLoad 里缓存 jclass",
        code: "extern \"C\" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {\n    JNIEnv* env = nullptr;\n    if (vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK) {\n        return JNI_ERR;\n    }\n    jclass local = env->FindClass(\"com/example/Engine\");\n    if (local == nullptr) return JNI_ERR;  // 此时线程上已有挂起异常\n    g_engine_class = static_cast<jclass>(env->NewGlobalRef(local));\n    env->DeleteLocalRef(local);\n    return JNI_VERSION_1_6;\n}",
      },
      {
        type: "p",
        text: "JNI_OnLoad 是缓存 jclass 的最佳位置：它发生在 loadLibrary 期间，上下文 loader 正确；此时把局部引用升级成全局引用，后续所有 native 方法都能复用。局部引用在 JNI_OnLoad 返回后自动失效，直接存进全局变量是典型错误。全局引用要与之配对 DeleteGlobalRef，通常在 JNI_OnUnload 或库的销毁路径上执行。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "native 线程里的 FindClass 会抛 ClassNotFoundException",
        text: "失败时返回 nullptr，同时线程上挂起一个异常。若不检查就继续调用，后续 JNI 调用全部失效。正确顺序是 ExceptionCheck、取信息、ExceptionClear，再决定回退到缓存的 jclass，还是把错误传回 Java。",
      },
      {
        type: "code",
        title: "缓存 ClassLoader 再 loadClass",
        code: "jclass loader_class = env->FindClass(\"java/lang/ClassLoader\");\njmethodID load = env->GetMethodID(\n    loader_class, \"loadClass\", \"(Ljava/lang/String;)Ljava/lang/Class;\");\njstring name = env->NewStringUTF(\"com.example.Engine\");\njclass engine = static_cast<jclass>(env->CallObjectMethod(g_loader, load, name));\nenv->DeleteLocalRef(name);\nif (env->ExceptionCheck()) {\n    env->ExceptionClear();\n    return nullptr;\n}",
      },
      {
        type: "p",
        text: "另一条路是保存应用 ClassLoader 的全局引用（通过任意应用类的 getClassLoader 拿到），调用它的 loadClass。它不依赖当前线程的上下文，因此 native 线程也能用。代价是每次都要走一次 Java 调用、字符串查找与可能的异常，所以更常见的做法是启动时解析一次，把 jclass 缓存下来。loadClass 默认不初始化类，需要初始化时用 Class.forName(name, true, loader)。",
      },
      {
        type: "table",
        headers: ["现象", "根因", "处理"],
        rows: [
          ["FindClass 返回 nullptr", "类不在当前上下文 loader 的可见范围", "先 ExceptionCheck，再改用缓存的 loader"],
          ["NoSuchMethodError", "方法名或签名不匹配", "用 javap -s 核对签名"],
          ["ClassCastException", "同名类由不同 loader 定义", "统一解析入口，按 loader 分别缓存"],
          ["缓存后偶发崩溃", "把局部引用存成了全局变量", "NewGlobalRef 之后再保存"],
        ],
      },
      {
        type: "p",
        text: "缓存的键要把 loader 也算进去。同一个类名在 app 与 plugin 两个 loader 下是两个 jclass；只按类名做全局缓存，会把 A loader 的类交给 B loader 的对象，运行时才炸。缓存值用 jclass 全局引用，键用 loader 身份加类名，或者为每个模块维护独立缓存。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "在日志里打印 loader",
        text: "排查类加载问题时，把 obj.getClass().getClassLoader() 与 Thread.currentThread().getContextClassLoader() 打出来，比反复猜「是不是没打包」有效得多。boot 类打印为 null。",
      },
    ],
    exercise: {
      title: "类加载器解析器",
      brief: "浏览器沙箱里没有 JVM，这里用一个加载器表模拟双亲委派：每个 loader 有一个父加载器，类被 define 到某个 loader 上，find 从指定 loader 开始沿父链向上找。thread 代表已附着的 native 线程，它只能从系统加载器 sys 开始解析，这正是真实 JNI 里最容易踩的坑。",
      requirements: [
        "读取操作数 q，随后 q 条操作：loader 名字 父加载器、define 加载器 类名、find 加载器 类名、thread 类名、cache 加载器 类名、use 类名、drop 类名",
        "父加载器用短横线表示无父；loader 重名输出 duplicate，父加载器不存在输出 bad-parent，find 的起点不存在输出 no-loader",
        "find 从给定加载器开始沿父链向上解析，先命中者胜出；成功输出 find 类名 from 加载器: 归属，失败输出 miss",
        "thread 用系统加载器 sys 解析，sys 不存在输出 no-sys；cache 解析成功才记入缓存，重复 cache 输出 already，use 只查缓存",
        "drop 释放全局引用；结束输出 cached: 数量",
      ],
      starter: "#include <iostream>\n#include <string>\n#include <unordered_map>\n#include <unordered_set>\n\n// 模拟 ClassLoader 的双亲委派：每个 loader 有一个父加载器，类定义在某个 loader 上。\n// find 从起点沿父链向上找；native 线程只能从系统加载器 sys 开始。\nclass LoaderRegistry {\npublic:\n    void addLoader(const std::string& name, const std::string& parent) {\n        // TODO: 重名输出 loader 名字: duplicate，父加载器不存在输出 bad-parent\n        // TODO: 成功后记录父子关系并输出 loader 名字: ok\n        (void)name;\n        (void)parent;\n    }\n\n    void define(const std::string& loader, const std::string& cls) {\n        // TODO: 未定义的 loader 输出 define 类名: no-loader\n        // TODO: 同一个 loader 重复定义输出 define 类名: duplicate\n        (void)loader;\n        (void)cls;\n    }\n\n    void find(const std::string& loader, const std::string& cls) {\n        // TODO: 起点不存在输出 find 类名 from 加载器: no-loader\n        // TODO: 沿父链解析，成功输出归属，失败输出 miss\n        (void)loader;\n        (void)cls;\n    }\n\n    void native(const std::string& cls) {\n        // TODO: 从 sys 解析；sys 不存在输出 thread 类名: no-sys\n        (void)cls;\n    }\n\n    void cache(const std::string& loader, const std::string& cls) {\n        // TODO: 已缓存输出 cache 类名: already；解析失败输出 fail\n        (void)loader;\n        (void)cls;\n    }\n\n    void use(const std::string& cls) {\n        // TODO: 输出 use 类名: hit 或 miss\n        (void)cls;\n    }\n\n    void drop(const std::string& cls) {\n        // TODO: 输出 drop 类名: ok 或 miss\n        (void)cls;\n    }\n\n    void finish() const {\n        // TODO: 输出 cached: 数量\n        std::cout << \"cached: 0\\n\";\n    }\n\nprivate:\n    std::string resolve(const std::string& loader, const std::string& cls) const {\n        // TODO: 沿 parent 向上查表，返回第一个定义该类的 loader，找不到返回空串\n        (void)loader;\n        (void)cls;\n        return {};\n    }\n\n    std::unordered_map<std::string, std::string> loaders_;\n    std::unordered_map<std::string, std::unordered_set<std::string>> classes_;\n    std::unordered_set<std::string> cache_;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    LoaderRegistry registry;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"loader\") {\n            std::string name, parent;\n            std::cin >> name >> parent;\n            registry.addLoader(name, parent);\n        } else if (op == \"define\") {\n            std::string loader, cls;\n            std::cin >> loader >> cls;\n            registry.define(loader, cls);\n        } else if (op == \"find\") {\n            std::string loader, cls;\n            std::cin >> loader >> cls;\n            registry.find(loader, cls);\n        } else if (op == \"thread\") {\n            std::string cls;\n            std::cin >> cls;\n            registry.native(cls);\n        } else if (op == \"cache\") {\n            std::string loader, cls;\n            std::cin >> loader >> cls;\n            registry.cache(loader, cls);\n        } else if (op == \"use\") {\n            std::string cls;\n            std::cin >> cls;\n            registry.use(cls);\n        } else if (op == \"drop\") {\n            std::string cls;\n            std::cin >> cls;\n            registry.drop(cls);\n        }\n    }\n    registry.finish();\n    return 0;\n}",
      solution: "#include <iostream>\n#include <string>\n#include <unordered_map>\n#include <unordered_set>\n\n// 模拟 ClassLoader 的双亲委派：每个 loader 有一个父加载器，类定义在某个 loader 上。\nclass LoaderRegistry {\npublic:\n    void addLoader(const std::string& name, const std::string& parent) {\n        if (loaders_.count(name) != 0) {\n            std::cout << \"loader \" << name << \": duplicate\\n\";\n            return;\n        }\n        if (parent != \"-\" && loaders_.count(parent) == 0) {\n            std::cout << \"loader \" << name << \": bad-parent\\n\";\n            return;\n        }\n        loaders_[name] = parent;\n        std::cout << \"loader \" << name << \": ok\\n\";\n    }\n\n    void define(const std::string& loader, const std::string& cls) {\n        if (loaders_.count(loader) == 0) {\n            std::cout << \"define \" << cls << \": no-loader\\n\";\n            return;\n        }\n        if (!classes_[loader].insert(cls).second) {\n            std::cout << \"define \" << cls << \": duplicate\\n\";\n            return;\n        }\n        std::cout << \"define \" << cls << \" in \" << loader << \"\\n\";\n    }\n\n    void find(const std::string& loader, const std::string& cls) {\n        if (loaders_.count(loader) == 0) {\n            std::cout << \"find \" << cls << \" from \" << loader << \": no-loader\\n\";\n            return;\n        }\n        const std::string owner = resolve(loader, cls);\n        if (owner.empty()) {\n            std::cout << \"find \" << cls << \" from \" << loader << \": miss\\n\";\n            return;\n        }\n        std::cout << \"find \" << cls << \" from \" << loader << \": \" << owner << \"\\n\";\n    }\n\n    void native(const std::string& cls) {\n        if (loaders_.count(\"sys\") == 0) {\n            std::cout << \"thread \" << cls << \": no-sys\\n\";\n            return;\n        }\n        const std::string owner = resolve(\"sys\", cls);\n        if (owner.empty()) {\n            std::cout << \"thread \" << cls << \": miss\\n\";\n            return;\n        }\n        std::cout << \"thread \" << cls << \": \" << owner << \"\\n\";\n    }\n\n    void cache(const std::string& loader, const std::string& cls) {\n        if (cache_.count(cls) != 0) {\n            std::cout << \"cache \" << cls << \": already\\n\";\n            return;\n        }\n        if (loaders_.count(loader) == 0) {\n            std::cout << \"cache \" << cls << \" via \" << loader << \": no-loader\\n\";\n            return;\n        }\n        const std::string owner = resolve(loader, cls);\n        if (owner.empty()) {\n            std::cout << \"cache \" << cls << \" via \" << loader << \": fail\\n\";\n            return;\n        }\n        cache_.insert(cls);\n        std::cout << \"cache \" << cls << \" via \" << loader << \": \" << owner << \"\\n\";\n    }\n\n    void use(const std::string& cls) {\n        if (cache_.count(cls) != 0) {\n            std::cout << \"use \" << cls << \": hit\\n\";\n            return;\n        }\n        std::cout << \"use \" << cls << \": miss\\n\";\n    }\n\n    void drop(const std::string& cls) {\n        if (cache_.erase(cls) != 0) {\n            std::cout << \"drop \" << cls << \": ok\\n\";\n            return;\n        }\n        std::cout << \"drop \" << cls << \": miss\\n\";\n    }\n\n    void finish() const {\n        std::cout << \"cached: \" << cache_.size() << \"\\n\";\n    }\n\nprivate:\n    std::string resolve(const std::string& loader, const std::string& cls) const {\n        std::string current = loader;\n        while (current != \"-\") {\n            const auto it = loaders_.find(current);\n            if (it == loaders_.end()) return {};\n            const auto classes = classes_.find(current);\n            if (classes != classes_.end() && classes->second.count(cls) != 0) {\n                return current;\n            }\n            current = it->second;\n        }\n        return {};\n    }\n\n    std::unordered_map<std::string, std::string> loaders_;\n    std::unordered_map<std::string, std::unordered_set<std::string>> classes_;\n    std::unordered_set<std::string> cache_;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    LoaderRegistry registry;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"loader\") {\n            std::string name, parent;\n            std::cin >> name >> parent;\n            registry.addLoader(name, parent);\n        } else if (op == \"define\") {\n            std::string loader, cls;\n            std::cin >> loader >> cls;\n            registry.define(loader, cls);\n        } else if (op == \"find\") {\n            std::string loader, cls;\n            std::cin >> loader >> cls;\n            registry.find(loader, cls);\n        } else if (op == \"thread\") {\n            std::string cls;\n            std::cin >> cls;\n            registry.native(cls);\n        } else if (op == \"cache\") {\n            std::string loader, cls;\n            std::cin >> loader >> cls;\n            registry.cache(loader, cls);\n        } else if (op == \"use\") {\n            std::string cls;\n            std::cin >> cls;\n            registry.use(cls);\n        } else if (op == \"drop\") {\n            std::string cls;\n            std::cin >> cls;\n            registry.drop(cls);\n        }\n    }\n    registry.finish();\n    return 0;\n}",
      hint: "用 map 保存 loader 到 parent 的映射，用 map 保存 loader 到类集合的映射。resolve 就是沿 parent 一直走，每层查一次类集合；loader 只能引用已存在的 parent，所以不会成环。cache 记录的是类名集合，drop 直接 erase。",
      success: "你能把「类找不到」定位到具体是哪个 loader 的可见范围问题，而不是笼统地怀疑打包。下一课把方向反过来：native 主动回调 Java。",
      tests: [
        {
          name: "双亲委派与 native 线程",
          stdin: "10\nloader boot -\nloader sys boot\nloader app sys\ndefine boot java/lang/String\ndefine app com/example/Engine\nfind app java/lang/String\nfind app com/example/Engine\nthread com/example/Engine\ncache app com/example/Engine\nuse com/example/Engine\n",
          expected: "loader boot: ok\nloader sys: ok\nloader app: ok\ndefine java/lang/String in boot\ndefine com/example/Engine in app\nfind java/lang/String from app: boot\nfind com/example/Engine from app: app\nthread com/example/Engine: miss\ncache com/example/Engine via app: app\nuse com/example/Engine: hit\ncached: 1\n",
        },
        {
          name: "可见性方向与同级隔离",
          stdin: "9\nloader boot -\nloader app boot\nloader plugin app\ndefine boot java/lang/Object\ndefine app com/example/Engine\ndefine plugin com/example/Plugin\nfind plugin java/lang/Object\nfind plugin com/example/Engine\nfind app com/example/Plugin\n",
          expected: "loader boot: ok\nloader app: ok\nloader plugin: ok\ndefine java/lang/Object in boot\ndefine com/example/Engine in app\ndefine com/example/Plugin in plugin\nfind java/lang/Object from plugin: boot\nfind com/example/Engine from plugin: app\nfind com/example/Plugin from app: miss\ncached: 0\n",
        },
        {
          name: "缓存生命周期与错误输入",
          stdin: "10\nloader app -\ndefine app com/example/A\nloader app -\ndefine ghost com/example/B\ncache ghost com/example/B\ncache app com/example/A\ncache app com/example/A\nuse com/example/B\ndrop com/example/A\nuse com/example/A\n",
          expected: "loader app: ok\ndefine com/example/A in app\nloader app: duplicate\ndefine com/example/B: no-loader\ncache com/example/B via ghost: no-loader\ncache com/example/A via app: app\ncache com/example/A: already\nuse com/example/B: miss\ndrop com/example/A: ok\nuse com/example/A: miss\ncached: 0\n",
        },
        {
          name: "综合：同名类身份与重新缓存",
          stdin: "17\nloader boot -\nloader sys boot\nloader app sys\nloader plugin app\ndefine boot java/lang/String\ndefine app com/example/Engine\ndefine plugin com/example/Engine\nfind plugin com/example/Engine\nfind app com/example/Engine\nthread com/example/Engine\ncache app com/example/Engine\nthread com/example/Engine\nuse com/example/Engine\ndrop com/example/Engine\ncache plugin com/example/Engine\nuse com/example/Engine\nthread java/lang/String\n",
          expected: "loader boot: ok\nloader sys: ok\nloader app: ok\nloader plugin: ok\ndefine java/lang/String in boot\ndefine com/example/Engine in app\ndefine com/example/Engine in plugin\nfind com/example/Engine from plugin: plugin\nfind com/example/Engine from app: app\nthread com/example/Engine: miss\ncache com/example/Engine via app: app\nthread com/example/Engine: miss\nuse com/example/Engine: hit\ndrop com/example/Engine: ok\ncache com/example/Engine via plugin: plugin\nuse com/example/Engine: hit\nthread java/lang/String: boot\ncached: 1\n",
        },
        {
          name: "综合：深层父链与缓存回收",
          stdin: "16\nloader boot -\nloader sys boot\nloader app sys\nloader plugin app\ndefine boot java/lang/Object\ndefine plugin com/example/Hook\nfind plugin com/example/Hook\nfind app com/example/Hook\nfind plugin java/lang/Object\nthread com/example/Hook\ncache plugin com/example/Hook\nuse com/example/Hook\ndrop com/example/Hook\nuse com/example/Hook\nthread java/lang/Object\nfind nope java/lang/Object\n",
          expected: "loader boot: ok\nloader sys: ok\nloader app: ok\nloader plugin: ok\ndefine java/lang/Object in boot\ndefine com/example/Hook in plugin\nfind com/example/Hook from plugin: plugin\nfind com/example/Hook from app: miss\nfind java/lang/Object from plugin: boot\nthread com/example/Hook: miss\ncache com/example/Hook via plugin: plugin\nuse com/example/Hook: hit\ndrop com/example/Hook: ok\nuse com/example/Hook: miss\nthread java/lang/Object: boot\nfind java/lang/Object from nope: no-loader\ncached: 0\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么 JNI_OnLoad 里能拿到应用类",
      },
      {
        type: "p",
        text: "因为 JNI_OnLoad 是在 System.loadLibrary 的调用链里执行的，此时 VM 知道是哪个类的 loader 触发了加载，FindClass 就以它为上下文。这也解释了一个反直觉现象：同一个 .so 被两个 ClassLoader 各加载一次，JNI_OnLoad 会执行两次，各自缓存到的是各自 loader 下的类；如果 .so 里用进程级单例保存 jclass，后加载的会覆盖先加载的，先加载的模块随后拿到错误 loader 的类。",
      },
      {
        type: "p",
        text: "所以库级缓存要按 loader 分桶，或者干脆不缓存跨 loader 的 jclass，只缓存基础类型与 java.* 的类。判断能否安全长期持有，标准不是「类名稳定」，而是「定义它的 loader 在进程剩余生命周期里不会被回收」。Android 的 PathClassLoader 通常活到进程结束，插件框架的 DexClassLoader 则可能被卸载。",
      },
    ],
    quiz: [
      {
        q: "native 线程 attach 之后直接 FindClass 应用类，最可能的结果是？",
        options: [
          "正常找到，和 Java 调用时一样",
          "返回 nullptr，并在当前线程挂起 ClassNotFoundException",
          "自动切换到应用的 ClassLoader",
          "编译期就报错，无法通过编译",
        ],
        answer: 1,
        explanation: "native 线程没有 Java 帧，FindClass 使用系统 ClassLoader，应用类不在其可见范围；失败时返回 nullptr 并挂起异常。",
      },
      {
        q: "为什么 JNI_OnLoad 适合缓存 jclass？",
        options: [
          "它运行在正确的 ClassLoader 上下文，而且可以用全局引用长期持有",
          "它只在主线程运行，所以线程安全",
          "它会自动释放 JNI_OnLoad 里创建的所有引用",
          "它可以绕过双亲委派，直接读取 dex",
        ],
        answer: 0,
        explanation: "JNI_OnLoad 的上下文 loader 就是加载该库的 loader，FindClass 能命中应用类；把局部引用升级成全局引用后即可长期复用。",
      },
    ],
    interview: [
      {
        q: "FindClass 和 ClassLoader.loadClass 该怎么选？",
        a: "Java 调用进入 native 时，FindClass 简单直接，上下文正确，适合在 JNI_OnLoad 或 native 方法里一次性解析。native 自建线程没有 Java 帧，FindClass 走系统 loader，应用类会失败；此时要么使用启动时缓存的 jclass，要么保存应用 ClassLoader 的全局引用并调用 loadClass。loadClass 更通用，但每次都有一次跨界调用和字符串解析，适合启动阶段解析，不适合热路径。两者失败都会挂异常，必须检查并清除。",
      },
      {
        q: "为什么不能只按类名缓存 jclass？",
        a: "Class 的身份由「类名 + 定义它的 ClassLoader」共同决定。同一个名字被两个 loader 定义时，会产生两个不同的 jclass，静态状态与类型检查都不互通。只按类名缓存，会把先解析到的 loader 的类交给另一个 loader 的对象，轻则 ClassCastException，重则调用到错误的静态方法。缓存键要包含 loader 身份，或者为每个模块维护独立缓存；跨 loader 共享时，优先缓存 java.* 等 boot 类。",
      },
    ],
  },
  {
    id: "jni-callback",
    trackId: "android",
    module: "构建与 JNI 边界",
    title: "回调 Java：方法 ID、全局引用与异常",
    subtitle: "从 native 调 Java 只有三步，难的是每一步的生命周期。",
    difficulty: 3,
    minutes: 35,
    tags: ["JNI", "jmethodID", "回调", "GlobalRef", "ExceptionCheck"],
    objectives: [
      "说清 jmethodID 的有效范围，以及它为什么既该缓存、又不能阻止类卸载",
      "用全局引用持有监听器，并在解绑时正确释放，避免悬垂与泄漏",
      "在每次回调返回后检查挂起异常，并处理回调重入与解绑竞态",
    ],
    concepts: [
      {
        type: "p",
        text: "从 native 回调 Java 只有三步：拿到 jclass 或 jobject、用名字与签名取 jmethodID、用 Call 系列调用。难的不是这三步，而是它们的生命周期：jclass 不能是局部引用，jmethodID 在类被卸载后失效，回调返回后必须立刻检查异常，参数里的局部引用要在循环里及时释放。任何一步假设错了，表现都是偶发崩溃或静默失效。",
      },
      {
        type: "code",
        title: "绑定监听器并回调",
        code: "void bind(JNIEnv* env, jobject listener) {\n    g_listener = env->NewGlobalRef(listener);\n    jclass cls = env->GetObjectClass(listener);\n    g_on_event = env->GetMethodID(cls, \"onEvent\", \"(I)V\");\n    env->DeleteLocalRef(cls);\n}\n\nvoid emit(JNIEnv* env, jint value) {\n    env->CallVoidMethod(g_listener, g_on_event, value);\n    if (env->ExceptionCheck()) {\n        env->ExceptionDescribe();\n        env->ExceptionClear();\n    }\n}",
      },
      {
        type: "h",
        text: "jmethodID 是什么，不是什么",
      },
      {
        type: "p",
        text: "jmethodID 不是引用，不参与 GC，也不能 NewGlobalRef。它只是方法表里的一个偏移或指针，在类被卸载前保持有效；因此缓存它是安全的，但缓存它并不会阻止类卸载。它还与具体类绑定：拿 A 类的 jmethodID 去调用 B 类对象，是未定义行为。接口方法与重写方法在 CallVoidMethod 下走虚分派，会调到实际类型的实现，这也是回调能生效的前提。",
      },
      {
        type: "p",
        text: "GetMethodID 每次调用都要做名字与签名的字符串比较，失败还会抛 NoSuchMethodError。把它放在逐帧循环里是常见的性能浪费；正确做法是在 JNI_OnLoad 或首次绑定时解析并缓存。缓存键至少包含类与方法签名，跨 ClassLoader 时还要带上 loader，理由与 jclass 缓存相同。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "回调之后必须立刻查异常",
        text: "Java 回调里抛出的异常不会让 native 栈展开，它只是挂起。挂起状态下继续 CallVoidMethod、GetMethodID 都是未定义行为。检查、清理、决定是否继续，这三件事要在同一次回调返回后完成，不能攒到函数末尾。",
      },
      {
        type: "p",
        text: "回调是重入点。Java 代码可能立刻回调同一个 native 对象，甚至再次触发回调。持有互斥锁去调用 Java，很容易与 Java 层的锁形成交叉死锁；正确做法是在锁内复制必要状态与全局引用，出锁后再调用，回调返回后重新加锁校验对象是否已被释放。",
      },
      {
        type: "p",
        text: "监听器必须用全局引用保活。局部引用只在当前 native 调用内有效，存进成员变量后下一次调用就是悬垂指针。解绑时 DeleteGlobalRef 并置空；重复绑定新监听器时，也要先释放旧的全局引用，否则旧对象会被永久保活。如果监听器是可选的，可以用弱全局引用，使用前 NewLocalRef 判空，避免阻止 GC。全局引用与普通对象引用一样会延长对象寿命，忘记释放就是泄漏。",
      },
      {
        type: "code",
        title: "循环回调与局部帧",
        code: "for (int i = 0; i < count; ++i) {\n    env->PushLocalFrame(8);\n    jstring text = env->NewStringUTF(items[i]);\n    env->CallVoidMethod(listener, on_item, text);\n    const bool failed = env->ExceptionCheck();\n    env->PopLocalFrame(nullptr);\n    if (failed) break;\n}",
      },
      {
        type: "table",
        headers: ["调用 API", "用途", "注意点"],
        rows: [
          ["CallVoidMethod", "调用实例方法，虚分派", "需要 jobject 与 jmethodID"],
          ["CallNonvirtualVoidMethod", "调用指定类的实现", "绕过重写，常用于 super 调用"],
          ["CallStaticVoidMethod", "调用静态方法", "需要 jclass，而不是 jobject"],
          ["CallObjectMethod", "返回对象", "返回值是局部引用，必须释放"],
        ],
      },
      {
        type: "p",
        text: "签名写错是回调失败的头号原因。int 是 I，long 是 J，boolean 是 Z，对象用 L 加全限定名加分号，数组在前面加左方括号。GetMethodID 找不到时返回 nullptr 并挂起 NoSuchMethodError；如果忽略返回值继续 Call，就是空指针解引用。用 javap -s 或 IDE 生成签名，比手写可靠。",
      },
      {
        type: "p",
        text: "回调的粒度决定性能。每次 JNI 调用都有固定的跨界成本，逐元素回调几千次，开销可能超过计算本身。批量接口（一次传数组或 DirectByteBuffer）通常快一个数量级；必须在主线程更新 UI 时，让 Java 侧自己 post，而不是在 native 里频繁切线程。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把方法 ID 缓存在哪儿",
        text: "按类缓存在一个结构体里，JNI_OnLoad 时填充；不要在每次调用时重新 GetMethodID。缓存不持有引用，不需要释放，但会在类卸载时失效，所以不要跨 ClassLoader 复用同一个缓存。",
      },
    ],
    exercise: {
      title: "回调分发模拟器",
      brief: "这里用一个绑定表模拟 native 主动回调 Java 的过程：bind 对应 NewGlobalRef 与 GetMethodID，resolve 对应按签名解析方法，emit 对应 CallVoidMethod，fail 模拟 Java 回调抛出异常，clear 对应 ExceptionClear。没有监听器、方法未解析、异常未清除，是真实代码里最常见的三种失败。",
      requirements: [
        "读取操作数 q，随后 q 条操作：bind 名字、resolve 签名、emit 事件 值、fail 事件、clear、unbind",
        "bind 在已有监听器时输出 replaced，否则输出 ok；unbind 在未绑定时输出 none，否则释放并输出 ok",
        "resolve 只在已绑定时解析，重复解析输出 cached，首次成功输出 resolved；emit 只认 (I)V",
        "emit 依次检查未绑定、挂起异常、方法缺失，成功才输出 ok 值；fail 在未绑定时输出 no-listener，挂起时输出 already-pending",
        "结束输出 delivered、resolved、bound 三行",
      ],
      starter: "#include <iostream>\n#include <string>\n#include <unordered_set>\n\n// 模拟 native 侧持有的回调状态：一个全局引用、一张方法 ID 表、一个挂起异常标志。\nclass CallbackHarness {\npublic:\n    void bind(const std::string& name) {\n        // TODO: 已绑定输出 bind 名字: replaced，否则 ok\n        (void)name;\n    }\n\n    void resolve(const std::string& sig) {\n        // TODO: 未绑定输出 no-listener；重复输出 cached；首次输出 resolved\n        (void)sig;\n    }\n\n    void emit(const std::string& event, long long value) {\n        // TODO: 依次检查未绑定、挂起异常、是否解析过 (I)V\n        (void)event;\n        (void)value;\n    }\n\n    void fail(const std::string& event) {\n        // TODO: 未绑定输出 no-listener；已挂起输出 already-pending\n        (void)event;\n    }\n\n    void clear() {\n        // TODO: 输出 clear: ok 或 clear: none\n    }\n\n    void unbind() {\n        // TODO: 输出 unbind: ok 或 unbind: none\n    }\n\n    void finish() const {\n        // TODO: 输出 delivered、resolved、bound 三行\n        (void)delivered_;\n        (void)resolved_;\n        (void)bound_;\n        (void)pending_;\n    }\n\nprivate:\n    bool bound_ = false;\n    bool pending_ = false;\n    std::unordered_set<std::string> methods_;\n    int delivered_ = 0;\n    int resolved_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    CallbackHarness harness;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"bind\") {\n            std::string name;\n            std::cin >> name;\n            harness.bind(name);\n        } else if (op == \"resolve\") {\n            std::string sig;\n            std::cin >> sig;\n            harness.resolve(sig);\n        } else if (op == \"emit\") {\n            std::string event;\n            long long value = 0;\n            std::cin >> event >> value;\n            harness.emit(event, value);\n        } else if (op == \"fail\") {\n            std::string event;\n            std::cin >> event;\n            harness.fail(event);\n        } else if (op == \"clear\") {\n            harness.clear();\n        } else if (op == \"unbind\") {\n            harness.unbind();\n        }\n    }\n    harness.finish();\n    return 0;\n}",
      solution: "#include <iostream>\n#include <string>\n#include <unordered_set>\n\n// 模拟 native 侧持有的回调状态：一个全局引用、一张方法 ID 表、一个挂起异常标志。\nclass CallbackHarness {\npublic:\n    void bind(const std::string& name) {\n        if (bound_) {\n            std::cout << \"bind \" << name << \": replaced\\n\";\n            return;\n        }\n        bound_ = true;\n        std::cout << \"bind \" << name << \": ok\\n\";\n    }\n\n    void resolve(const std::string& sig) {\n        if (!bound_) {\n            std::cout << \"resolve \" << sig << \": no-listener\\n\";\n            return;\n        }\n        if (!methods_.insert(sig).second) {\n            std::cout << \"resolve \" << sig << \": cached\\n\";\n            return;\n        }\n        ++resolved_;\n        std::cout << \"resolve \" << sig << \": resolved\\n\";\n    }\n\n    void emit(const std::string& event, long long value) {\n        if (!bound_) {\n            std::cout << \"emit \" << event << \": no-listener\\n\";\n            return;\n        }\n        if (pending_) {\n            std::cout << \"emit \" << event << \": pending-exception\\n\";\n            return;\n        }\n        if (methods_.count(\"(I)V\") == 0) {\n            std::cout << \"emit \" << event << \": no-method\\n\";\n            return;\n        }\n        ++delivered_;\n        std::cout << \"emit \" << event << \": ok \" << value << \"\\n\";\n    }\n\n    void fail(const std::string& event) {\n        if (!bound_) {\n            std::cout << \"fail \" << event << \": no-listener\\n\";\n            return;\n        }\n        if (pending_) {\n            std::cout << \"fail \" << event << \": already-pending\\n\";\n            return;\n        }\n        pending_ = true;\n        std::cout << \"fail \" << event << \": pending\\n\";\n    }\n\n    void clear() {\n        if (!pending_) {\n            std::cout << \"clear: none\\n\";\n            return;\n        }\n        pending_ = false;\n        std::cout << \"clear: ok\\n\";\n    }\n\n    void unbind() {\n        if (!bound_) {\n            std::cout << \"unbind: none\\n\";\n            return;\n        }\n        bound_ = false;\n        std::cout << \"unbind: ok\\n\";\n    }\n\n    void finish() const {\n        std::cout << \"delivered: \" << delivered_ << \"\\n\";\n        std::cout << \"resolved: \" << resolved_ << \"\\n\";\n        std::cout << \"bound: \" << (bound_ ? 1 : 0) << \"\\n\";\n    }\n\nprivate:\n    bool bound_ = false;\n    bool pending_ = false;\n    std::unordered_set<std::string> methods_;\n    int delivered_ = 0;\n    int resolved_ = 0;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    CallbackHarness harness;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"bind\") {\n            std::string name;\n            std::cin >> name;\n            harness.bind(name);\n        } else if (op == \"resolve\") {\n            std::string sig;\n            std::cin >> sig;\n            harness.resolve(sig);\n        } else if (op == \"emit\") {\n            std::string event;\n            long long value = 0;\n            std::cin >> event >> value;\n            harness.emit(event, value);\n        } else if (op == \"fail\") {\n            std::string event;\n            std::cin >> event;\n            harness.fail(event);\n        } else if (op == \"clear\") {\n            harness.clear();\n        } else if (op == \"unbind\") {\n            harness.unbind();\n        }\n    }\n    harness.finish();\n    return 0;\n}",
      hint: "用三个状态就够：是否绑定、是否挂起异常、方法签名集合。emit 的检查顺序决定输出，必须先判监听器，再判异常，最后判方法。resolve 的 insert 返回值可以直接区分首次与重复；unbind 只改绑定标志，方法缓存仍然有效。",
      success: "你现在能把回调失败拆成「没绑定、没解析、异常没清」三类，而不是一句「回调没生效」。下一课处理 env 本身的租约：线程附着与失效。",
      tests: [
        {
          name: "绑定、解析与交付",
          stdin: "8\nemit tick 1\nbind engine\nresolve (I)V\nemit tick 2\nemit tick 3\nfail tick\nemit tick 4\nclear\n",
          expected: "emit tick: no-listener\nbind engine: ok\nresolve (I)V: resolved\nemit tick: ok 2\nemit tick: ok 3\nfail tick: pending\nemit tick: pending-exception\nclear: ok\ndelivered: 2\nresolved: 1\nbound: 1\n",
        },
        {
          name: "签名不匹配与解绑",
          stdin: "9\nbind a\nresolve (J)V\nemit e 7\nresolve (I)V\nresolve (I)V\nemit e 8\nunbind\nemit e 9\nresolve (I)V\n",
          expected: "bind a: ok\nresolve (J)V: resolved\nemit e: no-method\nresolve (I)V: resolved\nresolve (I)V: cached\nemit e: ok 8\nunbind: ok\nemit e: no-listener\nresolve (I)V: no-listener\ndelivered: 1\nresolved: 2\nbound: 0\n",
        },
        {
          name: "替换监听器与重复清理",
          stdin: "8\nbind x\nbind y\nfail boom\nemit e 1\nclear\nclear\nunbind\nunbind\n",
          expected: "bind x: ok\nbind y: replaced\nfail boom: pending\nemit e: pending-exception\nclear: ok\nclear: none\nunbind: ok\nunbind: none\ndelivered: 0\nresolved: 0\nbound: 0\n",
        },
        {
          name: "综合：异常阻断、解绑与重绑",
          stdin: "14\nbind listener\nresolve (I)V\nemit progress 10\nfail oom\nresolve (I)V\nemit progress 20\nclear\nunbind\nbind listener2\nresolve (I)V\nemit progress 30\nfail late\nemit progress 40\nclear\n",
          expected: "bind listener: ok\nresolve (I)V: resolved\nemit progress: ok 10\nfail oom: pending\nresolve (I)V: cached\nemit progress: pending-exception\nclear: ok\nunbind: ok\nbind listener2: ok\nresolve (I)V: cached\nemit progress: ok 30\nfail late: pending\nemit progress: pending-exception\nclear: ok\ndelivered: 2\nresolved: 1\nbound: 1\n",
        },
        {
          name: "综合：多轮绑定、异常与空方法表",
          stdin: "16\nbind a\nresolve (I)V\nemit e 0\nfail e\nemit e 1\nclear\nemit e 2\nbind b\nunbind\nemit e 3\nresolve (I)V\nbind c\nemit e 4\nfail e\nfail e\nclear\n",
          expected: "bind a: ok\nresolve (I)V: resolved\nemit e: ok 0\nfail e: pending\nemit e: pending-exception\nclear: ok\nemit e: ok 2\nbind b: replaced\nunbind: ok\nemit e: no-listener\nresolve (I)V: no-listener\nbind c: ok\nemit e: ok 4\nfail e: pending\nfail e: already-pending\nclear: ok\ndelivered: 3\nresolved: 1\nbound: 1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：回调里抛异常，native 该怎么收场",
      },
      {
        type: "p",
        text: "先 ExceptionCheck，再决定是吞掉还是转成错误码。吞掉意味着 Java 层永远不知道失败；正确做法通常是记录日志、清理本次回调分配的局部引用与 native 资源，然后把错误码返回给上层，或者用 ThrowNew 抛一个新的、带上下文的异常。不要 ExceptionDescribe 之后不清除就继续跑，也不要清除了却假装成功。",
      },
      {
        type: "p",
        text: "另一个坑是回调期间对象被解绑。Java 回调可能触发 unbind，等回到 native 时 g_listener 已经是空指针；如果调用前只判一次空，调用后继续用旧 jobject，就会访问已释放的全局引用。稳妥的模式是调用前把全局引用复制到局部变量并 NewLocalRef 保活，调用后重新校验状态，而不是假设回调期间世界不变。",
      },
    ],
    quiz: [
      {
        q: "关于 jmethodID，哪一项描述正确？",
        options: [
          "它是全局引用，必须配对 DeleteGlobalRef",
          "它在类卸载前保持有效，缓存是安全的，但缓存它不会阻止类卸载",
          "它可以在任意两个类之间通用",
          "每次 JNI 调用都会重新分配，不能缓存",
        ],
        answer: 1,
        explanation: "jmethodID 不是引用，不参与 GC；它在类卸载前有效，缓存安全但不能延长类的寿命，也不能跨类使用。",
      },
      {
        q: "调用 CallVoidMethod 触发 Java 回调之后，最先要做什么？",
        options: [
          "立刻再调用一次，确认回调生效",
          "ExceptionCheck，确认是否挂起异常",
          "DeleteGlobalRef 释放监听器",
          "DetachCurrentThread 解除附着",
        ],
        answer: 1,
        explanation: "Java 异常只是挂起在当前线程，必须先检查；挂起状态下继续 JNI 调用属于未定义行为。",
      },
    ],
    interview: [
      {
        q: "为什么监听器必须用 NewGlobalRef，而 jmethodID 不需要？",
        a: "监听器是 Java 对象，局部引用只在当前 native 调用内有效，存进成员变量后下一次调用就会悬垂，所以要用全局引用延长生命周期，并在解绑时 DeleteGlobalRef。jmethodID 不是引用，它是方法表里的标识，不参与 GC，也不存在释放问题；它的有效性由类的生命周期决定，类被卸载后失效。两者都不要跨 ClassLoader 混用，否则会拿到错误类的成员。",
      },
      {
        q: "native 回调 Java 时如何避免死锁？",
        a: "不要在持锁状态下调用 Java。回调会进入 Java 代码，可能获取 Java 层锁、再次回调 native，形成锁顺序反转。正确做法是在锁内复制需要的数据与全局引用，释放锁后再调用；回调返回后重新加锁，校验对象是否已被销毁或解绑。若必须串行化回调，用单独的派发线程或队列，而不是把业务锁跨过 JNI 边界。",
      },
    ],
  },
  {
    id: "jni-thread-attach",
    trackId: "android",
    module: "构建与 JNI 边界",
    title: "线程附着：env 的租约与失效",
    subtitle: "JNIEnv 不属于线程池，它属于线程附着的那一段时间。",
    difficulty: 3,
    minutes: 34,
    tags: ["JNI", "AttachCurrentThread", "GetEnv", "JavaVM", "DetachCurrentThread"],
    objectives: [
      "区分 JavaVM 与 JNIEnv 的共享范围，说清 GetEnv 与 AttachCurrentThread 的分工",
      "用只在自己 attach 时才 detach 的守卫，避免误伤 VM 管理的 Java 线程",
      "解释 detach 后 env 立即失效，以及线程退出前必须解除附着的原因",
    ],
    concepts: [
      {
        type: "p",
        text: "JavaVM 是进程级句柄，JNI_OnLoad 的第一个参数就是它；JNIEnv 是线程级上下文，里面是函数表、局部引用栈和异常状态。Java 调 native 时 env 由参数传入；native 自己创建的线程没有 env，必须先 attach。把两者混为一谈，是「缓存 env 给别的线程用」这类错误的起点。",
      },
      {
        type: "code",
        title: "在 JNI_OnLoad 保存 JavaVM",
        code: "static JavaVM* g_vm = nullptr;\n\nextern \"C\" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {\n    g_vm = vm;\n    JNIEnv* env = nullptr;\n    if (vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK) {\n        return JNI_ERR;\n    }\n    return JNI_VERSION_1_6;\n}",
      },
      {
        type: "h",
        text: "GetEnv 与 AttachCurrentThread",
      },
      {
        type: "p",
        text: "GetEnv 只查询：已附着返回 JNI_OK 并写出 env，未附着返回 JNI_EDETACHED，版本不匹配返回 JNI_EVERSION。AttachCurrentThread 在未附着时创建 Java 线程状态并返回 env，已附着时直接返回同一个 env，不会重复计数。因此 attach 是幂等的，但一次 detach 就彻底解除，不需要也不能配对多次。",
      },
      {
        type: "code",
        title: "只在自己 attach 时 detach",
        code: "class ScopedEnv {\npublic:\n    explicit ScopedEnv(JavaVM* vm) : vm_(vm) {\n        if (vm_->GetEnv(reinterpret_cast<void**>(&env_), JNI_VERSION_1_6) == JNI_OK) {\n            return;\n        }\n        if (vm_->AttachCurrentThread(&env_, nullptr) == JNI_OK) {\n            owns_ = true;\n        }\n    }\n    ~ScopedEnv() {\n        if (owns_) vm_->DetachCurrentThread();\n    }\n    JNIEnv* get() const { return env_; }\n\nprivate:\n    JavaVM* vm_ = nullptr;\n    JNIEnv* env_ = nullptr;\n    bool owns_ = false;\n};",
      },
      {
        type: "p",
        text: "这段代码的关键是 owns_：只有当前对象真正执行了 attach，析构时才 detach。如果 GetEnv 成功就置位，那么从 Java 调进来的线程在离开作用域时会被 detach，而它本该由 VM 管理，DetachCurrentThread 会直接报错。很多封装库在这里写反，表现是偶发的 JNI 错误或线程状态损坏。",
      },
      {
        type: "p",
        text: "env 的有效期等于这次附着。detach 之后再使用旧 env 是未定义行为；重新 attach 可能拿到相同地址，但局部引用、异常状态、监视器都已经重置。不要把它存进 static 或跨线程传递；按线程用 thread_local 缓存时，必须在 detach 时清空，线程池复用线程时尤其容易踩到。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "线程退出前必须 detach",
        text: "native 线程直接 return 而不 DetachCurrentThread，VM 里的 Java 线程对象与局部引用不会被回收，CheckJNI 会报 Native thread exited without detaching。正确做法是在线程入口 attach，在线程函数所有退出路径上 detach，通常用 RAII 或 pthread_key 的析构函数兜底。",
      },
      {
        type: "p",
        text: "AttachCurrentThreadAsDaemon 让线程不阻止 VM 退出：进程结束时 JVM 不会等它。daemon 线程仍然是一个 Java 线程，会出现在 dumpsys、调试器与 ANR trace 里，也仍然需要 detach；区别只在退出语义。后台常驻的采集、解码线程适合 daemon，参与业务事务的线程不应是 daemon，否则进程退出时可能丢数据。",
      },
      {
        type: "p",
        text: "每条附着线程有自己的局部引用表。attach 之后创建的 jstring、jclass 都属于这条线程，detach 时统一释放；在长循环里仍然要 DeleteLocalRef 或 PushLocalFrame，否则表满会崩。局部引用不能跨线程传递，跨线程共享对象必须用全局引用。",
      },
      {
        type: "table",
        headers: ["API", "用途", "失败或边界"],
        rows: [
          ["GetEnv", "查询当前线程是否已附着", "未附着返回 JNI_EDETACHED"],
          ["AttachCurrentThread", "附着当前线程并取 env", "已附着时幂等，返回同一个 env"],
          ["AttachCurrentThreadAsDaemon", "以 daemon 身份附着", "不阻止 VM 退出，仍需 detach"],
          ["DetachCurrentThread", "解除附着并释放线程状态", "Java 线程调用会报错"],
          ["GetJavaVM", "从 env 取回 JavaVM", "适合在 native 方法里保存"],
        ],
      },
      {
        type: "p",
        text: "VM 关闭时 attach 会失败。进程退出、Runtime.exit 或 System.exit 之后，再 AttachCurrentThread 返回 JNI_ERR；此时不要重试，也不要调用任何 JNI 函数。正确顺序是先停止接受新任务，再 join 工作线程，让它们在退出前 detach，最后才允许 VM 结束。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "给线程起名",
        text: "pthread_setname_np 最多 15 个字符，但它是 Perfetto、tombstone 与 ANR trace 里区分线程的主要线索，例如 jni-decode、jni-upload。attach 之后也可以用 Java 的 Thread.currentThread().setName 改 Java 侧名字，两边对上，排查会快很多。",
      },
    ],
    exercise: {
      title: "附着状态机与退出审计",
      brief: "这里用一个登记表模拟 JavaVM 的线程附着：main 是 VM 自己管理的 Java 线程，spawn 创建 native 线程，attach 发放一个带序号的 env 租约，detach 立即作废，use 校验租约是否仍然有效。shutdown 对应 VM 退出：还有 native 线程附着时会被拦住，因为 VM 要等它们结束。",
      requirements: [
        "读取操作数 q，随后 q 条操作：spawn 名字、attach 名字、env 名字、use 名字 租约、detach 名字、exit 名字、shutdown",
        "spawn 重名输出 duplicate；attach 未创建的线程输出 no-thread，已附着输出 already-attached，成功发放 env-序号",
        "env 未附着输出 detached，已附着输出当前租约；use 在租约不匹配时输出 stale，未附着输出 detached",
        "detach main 输出 java-thread；exit 时仍附着输出 leaked 租约并计入泄漏；shutdown 在还有 native 线程附着时输出 blocked 数量",
        "结束输出 attaches、detaches、leaks 三行",
      ],
      starter: "#include <iostream>\n#include <string>\n#include <unordered_map>\n\n// 模拟 JavaVM 的附着登记表：main 由 VM 管理，native 线程要先 attach 才能拿 env。\n// 每次 attach 发放一个租约，detach 后旧租约立即失效。\nclass AttachTable {\npublic:\n    AttachTable() {\n        threads_[\"main\"] = true;\n        env_[\"main\"] = \"env-0\";\n    }\n\n    void spawn(const std::string& name) {\n        // TODO: 已停止输出 vm-stopped；重名输出 duplicate\n        (void)name;\n    }\n\n    void attach(const std::string& name) {\n        // TODO: 已停止 vm-stopped；main 与已附着 already-attached；未知 no-thread\n        // TODO: 成功时分配 env-序号 并输出\n        (void)name;\n    }\n\n    void getEnv(const std::string& name) {\n        // TODO: 已停止 vm-stopped；未知 no-thread；未附着 detached\n        (void)name;\n    }\n\n    void use(const std::string& name, const std::string& token) {\n        // TODO: 已停止 vm-stopped；未知 no-thread；未附着 detached；租约不符 stale\n        (void)name;\n        (void)token;\n    }\n\n    void detach(const std::string& name) {\n        // TODO: main 输出 java-thread；未知 no-thread；未附着 detached\n        (void)name;\n    }\n\n    void exit(const std::string& name) {\n        // TODO: main 输出 vm-owned；仍附着时输出 leaked 租约并计数\n        (void)name;\n    }\n\n    void shutdown() {\n        // TODO: 统计仍附着的 native 线程，输出 blocked 数量或 ok\n    }\n\n    void finish() const {\n        // TODO: 输出 attaches、detaches、leaks 三行\n        (void)attaches_;\n        (void)detaches_;\n        (void)leaks_;\n        (void)stopped_;\n        (void)serial_;\n    }\n\nprivate:\n    bool stopped_ = false;\n    int serial_ = 0;\n    int attaches_ = 0;\n    int detaches_ = 0;\n    int leaks_ = 0;\n    std::unordered_map<std::string, bool> threads_;\n    std::unordered_map<std::string, std::string> env_;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    AttachTable table;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"spawn\") {\n            std::string name;\n            std::cin >> name;\n            table.spawn(name);\n        } else if (op == \"attach\") {\n            std::string name;\n            std::cin >> name;\n            table.attach(name);\n        } else if (op == \"env\") {\n            std::string name;\n            std::cin >> name;\n            table.getEnv(name);\n        } else if (op == \"use\") {\n            std::string name, token;\n            std::cin >> name >> token;\n            table.use(name, token);\n        } else if (op == \"detach\") {\n            std::string name;\n            std::cin >> name;\n            table.detach(name);\n        } else if (op == \"exit\") {\n            std::string name;\n            std::cin >> name;\n            table.exit(name);\n        } else if (op == \"shutdown\") {\n            table.shutdown();\n        }\n    }\n    table.finish();\n    return 0;\n}",
      solution: "#include <iostream>\n#include <string>\n#include <unordered_map>\n\n// 模拟 JavaVM 的附着登记表：main 由 VM 管理，native 线程要先 attach 才能拿 env。\n// 每次 attach 发放一个租约，detach 后旧租约立即失效。\nclass AttachTable {\npublic:\n    AttachTable() {\n        threads_[\"main\"] = true;\n        env_[\"main\"] = \"env-0\";\n    }\n\n    void spawn(const std::string& name) {\n        if (stopped_) {\n            std::cout << \"spawn \" << name << \": vm-stopped\\n\";\n            return;\n        }\n        if (threads_.count(name) != 0) {\n            std::cout << \"spawn \" << name << \": duplicate\\n\";\n            return;\n        }\n        threads_[name] = false;\n        std::cout << \"spawn \" << name << \": ok\\n\";\n    }\n\n    void attach(const std::string& name) {\n        if (stopped_) {\n            std::cout << \"attach \" << name << \": vm-stopped\\n\";\n            return;\n        }\n        const auto thread = threads_.find(name);\n        if (thread == threads_.end()) {\n            std::cout << \"attach \" << name << \": no-thread\\n\";\n            return;\n        }\n        if (thread->second) {\n            std::cout << \"attach \" << name << \": already-attached\\n\";\n            return;\n        }\n        thread->second = true;\n        env_[name] = \"env-\" + std::to_string(++serial_);\n        ++attaches_;\n        std::cout << \"attach \" << name << \": \" << env_[name] << \"\\n\";\n    }\n\n    void getEnv(const std::string& name) {\n        if (stopped_) {\n            std::cout << \"env \" << name << \": vm-stopped\\n\";\n            return;\n        }\n        const auto thread = threads_.find(name);\n        if (thread == threads_.end()) {\n            std::cout << \"env \" << name << \": no-thread\\n\";\n            return;\n        }\n        if (!thread->second) {\n            std::cout << \"env \" << name << \": detached\\n\";\n            return;\n        }\n        std::cout << \"env \" << name << \": \" << env_[name] << \"\\n\";\n    }\n\n    void use(const std::string& name, const std::string& token) {\n        if (stopped_) {\n            std::cout << \"use \" << name << ' ' << token << \": vm-stopped\\n\";\n            return;\n        }\n        const auto thread = threads_.find(name);\n        if (thread == threads_.end()) {\n            std::cout << \"use \" << name << ' ' << token << \": no-thread\\n\";\n            return;\n        }\n        if (!thread->second) {\n            std::cout << \"use \" << name << ' ' << token << \": detached\\n\";\n            return;\n        }\n        if (env_[name] != token) {\n            std::cout << \"use \" << name << ' ' << token << \": stale\\n\";\n            return;\n        }\n        std::cout << \"use \" << name << ' ' << token << \": ok\\n\";\n    }\n\n    void detach(const std::string& name) {\n        if (name == \"main\") {\n            std::cout << \"detach main: java-thread\\n\";\n            return;\n        }\n        const auto thread = threads_.find(name);\n        if (thread == threads_.end()) {\n            std::cout << \"detach \" << name << \": no-thread\\n\";\n            return;\n        }\n        if (!thread->second) {\n            std::cout << \"detach \" << name << \": detached\\n\";\n            return;\n        }\n        thread->second = false;\n        env_.erase(name);\n        ++detaches_;\n        std::cout << \"detach \" << name << \": ok\\n\";\n    }\n\n    void exit(const std::string& name) {\n        if (name == \"main\") {\n            std::cout << \"exit main: vm-owned\\n\";\n            return;\n        }\n        const auto thread = threads_.find(name);\n        if (thread == threads_.end()) {\n            std::cout << \"exit \" << name << \": no-thread\\n\";\n            return;\n        }\n        if (thread->second) {\n            ++leaks_;\n            std::cout << \"exit \" << name << \": leaked \" << env_[name] << \"\\n\";\n        } else {\n            std::cout << \"exit \" << name << \": clean\\n\";\n        }\n        threads_.erase(thread);\n    }\n\n    void shutdown() {\n        if (stopped_) {\n            std::cout << \"shutdown: already-stopped\\n\";\n            return;\n        }\n        int attached = 0;\n        for (const auto& entry : threads_) {\n            if (entry.first != \"main\" && entry.second) ++attached;\n        }\n        if (attached != 0) {\n            std::cout << \"shutdown: blocked \" << attached << \"\\n\";\n            return;\n        }\n        stopped_ = true;\n        std::cout << \"shutdown: ok\\n\";\n    }\n\n    void finish() const {\n        std::cout << \"attaches: \" << attaches_ << \"\\n\";\n        std::cout << \"detaches: \" << detaches_ << \"\\n\";\n        std::cout << \"leaks: \" << leaks_ << \"\\n\";\n    }\n\nprivate:\n    bool stopped_ = false;\n    int serial_ = 0;\n    int attaches_ = 0;\n    int detaches_ = 0;\n    int leaks_ = 0;\n    std::unordered_map<std::string, bool> threads_;\n    std::unordered_map<std::string, std::string> env_;\n};\n\nint main() {\n    int q = 0;\n    if (!(std::cin >> q)) return 0;\n    AttachTable table;\n    for (int i = 0; i < q; ++i) {\n        std::string op;\n        std::cin >> op;\n        if (op == \"spawn\") {\n            std::string name;\n            std::cin >> name;\n            table.spawn(name);\n        } else if (op == \"attach\") {\n            std::string name;\n            std::cin >> name;\n            table.attach(name);\n        } else if (op == \"env\") {\n            std::string name;\n            std::cin >> name;\n            table.getEnv(name);\n        } else if (op == \"use\") {\n            std::string name, token;\n            std::cin >> name >> token;\n            table.use(name, token);\n        } else if (op == \"detach\") {\n            std::string name;\n            std::cin >> name;\n            table.detach(name);\n        } else if (op == \"exit\") {\n            std::string name;\n            std::cin >> name;\n            table.exit(name);\n        } else if (op == \"shutdown\") {\n            table.shutdown();\n        }\n    }\n    table.finish();\n    return 0;\n}",
      hint: "用 map 保存每条 native 线程是否附着，另一个 map 保存当前租约。attach 只在未附着时递增序号；detach 删租约；exit 先判是否仍附着，再删线程记录。shutdown 遍历 map，只统计非 main 且仍附着的线程。",
      success: "你现在能说清 env 的租约边界：谁 attach，谁 detach，什么时候失效。三课合起来，FindClass 的上下文、回调的生命周期与线程附着就串成了一条完整的 JNI 边界。",
      tests: [
        {
          name: "附着、查询与解除",
          stdin: "8\nspawn worker\nenv worker\nattach worker\nenv worker\nuse worker env-1\ndetach worker\nuse worker env-1\nshutdown\n",
          expected: "spawn worker: ok\nenv worker: detached\nattach worker: env-1\nenv worker: env-1\nuse worker env-1: ok\ndetach worker: ok\nuse worker env-1: detached\nshutdown: ok\nattaches: 1\ndetaches: 1\nleaks: 0\n",
        },
        {
          name: "重复附着与退出泄漏",
          stdin: "9\nspawn a\nspawn a\nattach a\nattach a\nuse a env-9\ndetach a\nattach a\nenv a\nexit a\n",
          expected: "spawn a: ok\nspawn a: duplicate\nattach a: env-1\nattach a: already-attached\nuse a env-9: stale\ndetach a: ok\nattach a: env-2\nenv a: env-2\nexit a: leaked env-2\nattaches: 2\ndetaches: 1\nleaks: 1\n",
        },
        {
          name: "Java 线程与未知线程",
          stdin: "8\nattach main\nenv main\ndetach main\nattach ghost\nexit main\nenv ghost\nshutdown\n",
          expected: "attach main: already-attached\nenv main: env-0\ndetach main: java-thread\nattach ghost: no-thread\nexit main: vm-owned\nenv ghost: no-thread\nshutdown: ok\nattaches: 0\ndetaches: 0\nleaks: 0\n",
        },
        {
          name: "综合：退出被阻塞与停止后的调用",
          stdin: "12\nspawn w1\nspawn w2\nattach w1\nattach w2\nshutdown\nattach w2\ndetach w1\ndetach w2\nshutdown\nattach w1\nenv w1\n",
          expected: "spawn w1: ok\nspawn w2: ok\nattach w1: env-1\nattach w2: env-2\nshutdown: blocked 2\nattach w2: already-attached\ndetach w1: ok\ndetach w2: ok\nshutdown: ok\nattach w1: vm-stopped\nenv w1: vm-stopped\nattaches: 2\ndetaches: 2\nleaks: 0\n",
        },
        {
          name: "综合：租约失效、重附着与泄漏审计",
          stdin: "14\nspawn t1\nattach t1\nuse t1 env-1\nexit t1\nenv t1\nspawn t2\nattach t2\nuse t2 env-1\ndetach t2\nuse t2 env-1\nattach t2\nattach t2\nuse t2 env-3\nshutdown\n",
          expected: "spawn t1: ok\nattach t1: env-1\nuse t1 env-1: ok\nexit t1: leaked env-1\nenv t1: no-thread\nspawn t2: ok\nattach t2: env-2\nuse t2 env-1: stale\ndetach t2: ok\nuse t2 env-1: detached\nattach t2: env-3\nattach t2: already-attached\nuse t2 env-3: ok\nshutdown: blocked 1\nattaches: 3\ndetaches: 1\nleaks: 1\n",
        },
      ],
    },
    deepDive: [
      {
        type: "h",
        text: "面试追问：为什么 attach 之后还要 detach",
      },
      {
        type: "p",
        text: "attach 会在 VM 里创建 Java 线程状态：Thread 对象、局部引用表、异常状态，还要把这条线程注册为 GC 根。线程结束时如果不 detach，这些状态不会被回收，CheckJNI 会直接报错；在长生命周期进程里反复创建不 detach 的线程，VM 的线程列表会持续增长。detach 不是可选的清理，而是线程生命周期的一部分，应该和 attach 成对出现在同一条所有权边界内。",
      },
      {
        type: "p",
        text: "另一个常见设计是把 attach 做成引用计数，让多个模块各自请求 env。JNI 本身不计数，重复 AttachCurrentThread 不会增加计数，一次 Detach 就彻底解除；自己实现计数必须在同一线程上加一减一，并保证最后一次 detach 发生在所有使用者退出之后。更简单的做法是让线程的所有者负责 attach，模块只接收 env 参数，生命周期问题就消失了。",
      },
    ],
    quiz: [
      {
        q: "ScopedEnv 在 GetEnv 返回 JNI_OK 时，析构函数是否应该 DetachCurrentThread？",
        options: [
          "应该，只要拿到 env 就要负责释放",
          "不应该，只有自己执行过 AttachCurrentThread 才 detach",
          "应该，但只能在主线程执行",
          "取决于 JNI 版本，1.6 之后必须 detach",
        ],
        answer: 1,
        explanation: "GetEnv 成功说明线程已经附着，可能是 VM 管理的 Java 线程；detach 它属于越权，会破坏 VM 的线程状态。",
      },
      {
        q: "在已经附着的线程上再次调用 AttachCurrentThread，会发生什么？",
        options: [
          "返回同一个 env，不会增加附着计数",
          "返回 JNI_ERR，必须先 detach 才能继续",
          "为线程创建第二份独立的 Java 状态",
          "自动把线程转换成 daemon",
        ],
        answer: 0,
        explanation: "attach 是幂等的：已附着时直接返回当前 env；一次 detach 就彻底解除，不需要配对多次。",
      },
    ],
    interview: [
      {
        q: "AttachCurrentThread 与 GetEnv 有什么区别？",
        a: "GetEnv 只查询当前线程的附着状态：已附着返回 JNI_OK 并写出 env，未附着返回 JNI_EDETACHED，不会改变状态。AttachCurrentThread 会真正建立 Java 线程状态并返回 env；如果已经附着，它直接返回同一个 env，不会重复计数，所以 attach 是幂等的。工程上先用 GetEnv 判断，只有未附着才 attach，并记录「是我 attach 的」，退出时只 detach 自己 attach 的线程，避免误伤 Java 线程。",
      },
      {
        q: "AttachCurrentThreadAsDaemon 与普通 attach 有什么区别，什么时候该用？",
        a: "普通 attach 的线程是非 daemon，JVM 正常退出时会等它结束；daemon attach 的线程不阻止 VM 退出，进程结束时 JVM 不会等它跑完。两者都会创建完整的 Java 线程状态，都必须 detach（除非 VM 已经在关闭），也都会出现在调试器与 ANR trace 里。后台常驻的采集、日志、解码线程适合 daemon，避免拖住退出；参与业务事务、需要保证数据落盘的线程不应是 daemon。Android 上进程被系统杀死通常不走正常 shutdown，daemon 的差异更多体现在 JVM 正常退出与测试环境。",
      },
    ],
  },
];
