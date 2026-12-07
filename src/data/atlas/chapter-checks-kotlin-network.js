// Native Atlas · 章节检查（Kotlin / KMP / 跨端 + 网络域）
// 每个主题恰好 5 条，keyPoint 0..4 各一条，chapter 指向该知识点所在的非子标题章节。
// 题目只考机制、失效位置与权衡，不考 API 记忆；代码只做机制佐证。

export const KOTLIN_NETWORK_CHAPTER_CHECKS = {
  // ===== kotlin-cross: kotlin-language =====
  "kotlin-language": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于 inline 函数的非局部返回，哪项描述正确？",
      options: [
        "任何 lambda 参数都允许非局部 return",
        "只有 inline 函数的 lambda 参数允许非局部 return，crossinline 会禁止它",
        "非局部 return 需要给 lambda 标注 noinline",
        "非局部 return 靠抛异常实现，所以有稳定性能损耗",
      ],
      answer: 1,
      explanation:
        "非局部 return 是 inline 的语义特权：函数体连同 lambda 被复制到调用点，return 可以直接跳出发起调用的函数。crossinline 表示 lambda 会被传到另一个执行上下文，因此禁止这种返回。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "下列哪种写法一定无法使用 reified？",
      code: "class Repo<T> {\n    fun load() = T::class.java   // 类级类型参数\n}",
      options: [
        "在 inline 函数里调用 T::class.java",
        "在 inline 扩展函数里做 as T 转换",
        "在 inline 函数里写 value is T",
        "在非 inline 的泛型类方法里使用类级类型参数 T",
      ],
      answer: 3,
      explanation:
        "reified 的实现是把调用点的类型实参固化成常量再复制进函数体，类级类型参数没有调用点可注入，因此必须 inline 且类型在调用点可见。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "一个 @JvmInline value class UserId(val raw: Long)，下列哪个位置不会装箱？",
      code: "@JvmInline value class UserId(val raw: Long)\nfun load(id: UserId) = id.raw\nfun loadAll(ids: List<UserId>) = ids.size",
      options: [
        "作为非空、非泛型、非接口的函数参数时",
        "放进 arrayOf(UserId(1)) 时",
        "参数声明为 UserId? 时",
        "作为泛型实参 List<UserId> 时",
      ],
      answer: 0,
      explanation:
        "在底层类型足以表达语义的位置，value class 被擦除成裸类型；可空、泛型实参、接口与数组位置编译器必须装箱才能保留类型区分。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "已发布的库给 sealed 类新增一个子类，用旧版本编译的 App 运行到穷尽 when 时会怎样？",
      options: [
        "链接期报 NoSuchMethodError",
        "编译期直接报错，无法安装",
        "走到编译器生成的兜底分支，抛 NoWhenBranchMatchedException",
        "自动进入 else 分支，行为保持不变",
      ],
      answer: 2,
      explanation:
        "编译器会为穷尽 when 插入一个抛 NoWhenBranchMatchedException 的兜底分支，所以对已编译的使用方这是运行期崩溃。库作者新增 sealed 子类应按不兼容变更发布。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "关于声明处型变与 Java 互操作，哪项正确？",
      options: [
        "应该全局开启 @JvmSuppressWildcards 来统一签名",
        "Java 侧看到的泛型签名与 Kotlin 完全一致",
        "List<out T> 在 Java 侧签名表现为 List<? extends T>",
        "MutableList 也可以安全地声明为协变",
      ],
      answer: 2,
      explanation:
        "声明处型变在字节码里落成 use-site wildcard，Java 侧因此看到 ? extends T；MutableList 同时读写必须不变，@JvmSuppressWildcards 只能局部用于对不上的框架。",
    },
  ],

  // ===== kotlin-cross: coroutines-internals =====
  "coroutines-internals": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "suspend 函数编译后的签名变化是什么？",
      options: [
        "增加一个 Continuation 参数，返回 Object 以承载 COROUTINE_SUSPENDED",
        "返回 CompletableFuture，由调用方阻塞等待",
        "增加一个 Job 参数用于传播取消",
        "编译成普通方法，挂起状态由 ThreadLocal 记录",
      ],
      answer: 0,
      explanation:
        "编译器把 suspend fun 改写成多一个 Continuation 参数、返回 Any? 的方法，用单例 COROUTINE_SUSPENDED 表示已挂起，这也是 Java 侧看不到该签名的主要原因。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一个含三个挂起点的 suspend 函数会产生什么？",
      code: "override fun invokeSuspend(result: Any?): Any? {\n    this.result = result\n    when (label) {\n        0 -> { label = 1; return api.fetch(id) }\n        1 -> return result as User\n    }\n    return Unit\n}",
      options: [
        "不生成状态机，由调度器保存线程栈帧",
        "挂起点数量不影响生成代码的结构",
        "三个独立的状态机类，每个挂起点一个",
        "一个状态机类，label 记录位置，跨挂起点存活的局部变量提升为字段",
      ],
      answer: 3,
      explanation:
        "同一个函数的所有挂起点编进一个 ContinuationImpl 子类，label 表示执行到第几个挂起点；需要跨挂起点使用的局部变量变成字段，字段越多对象越大。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "关于 withContext(Dispatchers.IO)，哪项正确？",
      options: [
        "它会新起一个线程并阻塞当前协程所在的线程",
        "它切换协程的上下文，挂起当前协程并在目标调度器上恢复，异常抛给调用者",
        "它等价于 launch，异常走未捕获异常通道",
        "它只能在主线程上调用",
      ],
      answer: 1,
      explanation:
        "withContext 是串行的挂起调用，切换的是 CoroutineContext 而不是抽象意义上的线程，结果与异常都回到调用者；launch 才是并发启动新协程。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "协程里执行 while (true) { cpuHeavy() }，调用 cancel 之后会怎样？",
      code: "while (true) {\n    cpuHeavy()          // 没有挂起点，也没有 isActive 检查\n}",
      options: [
        "立刻抛 CancellationException 退出循环",
        "循环继续执行，因为没有挂起点也没有 isActive 检查",
        "下一个挂起点会抛异常，所以循环必然中断",
        "JVM 会中断该线程并抛 InterruptedException",
      ],
      answer: 1,
      explanation:
        "取消是协作式的，cancel 只把 Job 置为 cancelling；纯计算循环必须自己插入 ensureActive 或 yield 才能响应取消。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "在 coroutineScope 内用 async 启动子协程抛异常且从未 await，结果是什么？",
      options: [
        "CoroutineExceptionHandler 立即收到该异常",
        "只在垃圾回收时才报告",
        "异常被静默忽略",
        "coroutineScope 取消其余子协程并把该异常抛给调用者",
      ],
      answer: 3,
      explanation:
        "async 把异常存进 Deferred，但它仍是作用域的子节点，失败会取消作用域并向上传播；CoroutineExceptionHandler 只对根协程的未捕获异常生效。",
    },
  ],

  // ===== kotlin-cross: kmp-architecture =====
  "kmp-architecture": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "commonMain 里声明了 expect class，某个 target 没有提供 actual，什么时候失败？",
      options: [
        "该 target 参与编译时报错",
        "运行时抛 NotImplementedError",
        "永远不会失败，链接期自动补齐",
        "IDE 在任何 target 下都会立即标红",
      ],
      answer: 0,
      explanation:
        "expect 只在该 target 编译时被解析，缺失 actual 会在那个 target 的编译阶段报错；如果这个 target 从未参与构建，问题会一直潜伏。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "下列哪种 actual 写法是合法的？",
      code: "expect class AtomicLong(initial: Long)\nactual typealias AtomicLong = java.util.concurrent.atomic.AtomicLong",
      options: [
        "actual 类省略 expect 中声明的构造器",
        "expect 函数带函数体，actual 只写声明",
        "actual typealias 指向构造器与成员都匹配的平台类型",
        "actual 函数返回比 expect 更窄的子类型",
      ],
      answer: 2,
      explanation:
        "typealias 是官方支持的 actual 形态，前提是被指向的类型提供一致的构造器与成员；其余三种都违反签名匹配或 expect 不能带实现的规则。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "层级模板生成的 appleMain 源集，其 API 可见性由什么决定？",
      options: [
        "由 framework 的 baseName 决定",
        "由 target 的数量决定",
        "由 dependsOn 关系决定：上层声明对下层可见，下层不能被上层引用",
        "所有源集默认互相可见",
      ],
      answer: 2,
      explanation:
        "源集通过 dependsOn 组成层级，commonMain 的声明对 appleMain 可见，反向不可见；中间源集因此能同时服务 iosArm64 与 iosSimulatorArm64。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "为什么 Hilt 不能直接用于 Kotlin/Native 共享模块？",
      options: [
        "它依赖 JVM 注解处理与运行时反射/类加载，Native 上两者都不存在",
        "Kotlin/Native 不支持接口",
        "Hilt 的许可证不允许用于 iOS",
        "Hilt 只支持 Java 语言",
      ],
      answer: 0,
      explanation:
        "Kotlin/Native 没有 java.lang.reflect 与 JVM 注解处理链路，依赖运行期反射的容器无法跨端；替代是 Koin（运行期解析）或 kotlin-inject（KSP 编译期生成）。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "Kotlin 2.0 之后 Compose 编译器插件版本错配，典型表现是什么？",
      options: [
        "编译直接通过，问题只在运行期崩溃",
        "Gradle 会自动把 Kotlin 降级到匹配版本",
        "只有 iOS target 会失败",
        "报错指向插件而不是具体 API，因为编译器插件随 Kotlin 版本发布",
      ],
      answer: 3,
      explanation:
        "Kotlin 2.0 起 Compose 编译器插件与 Kotlin 同版本发布，错配时报错往往指向插件；把 Kotlin、AGP、Compose、Gradle 收敛到 version catalog 加 convention plugin 才可维护。",
    },
  ],

  // ===== kotlin-cross: kmp-memory-interop =====
  "kmp-memory-interop": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "新内存模型下跨线程共享可变状态会怎样？",
      options: [
        "运行时自动加锁，保证线性一致",
        "允许共享，竞争是未定义行为，正确性由开发者用原子类型或锁保证",
        "编译期直接报错",
        "仍然必须先 freeze 才能共享",
      ],
      answer: 1,
      explanation:
        "新模型取消了冻结，任意对象可跨线程访问，但不会替你检测数据竞争；atomicfu 与 Mutex 因此从可选优化变成默认写法。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "旧内存模型里 freeze 的实际行为是什么？",
      code: "val state = mutableListOf(1, 2)\nstate.freeze()\n// state.add(3)   // InvalidMutabilityException",
      options: [
        "只冻结对象本身的字段",
        "传递性冻结对象及其可达图，AtomicReference 只能保存冻结对象",
        "复制出一份不可变副本，原对象仍可修改",
        "只影响当前线程的可见性",
      ],
      answer: 1,
      explanation:
        "freeze 沿可达图递归，之后修改任何可达对象都会抛 InvalidMutabilityException；旧模型的 AtomicReference 也只接受冻结对象。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Kotlin 的 suspend 函数导出到 Swift 后，异常如何传递？",
      code: "- (void)loadId:(long long)id\n    completionHandler:(void (^)(SharedUser * _Nullable, NSError * _Nullable))handler;",
      options: [
        "通过全局错误回调传递",
        "无法传递，异常一律导致崩溃",
        "直接变成 Swift 的 throws",
        "变成带 completionHandler 的 ObjC 方法，只有标注 @Throws 的异常才会被放进 NSError",
      ],
      answer: 3,
      explanation:
        "生成的是 completionHandler 形态，未标 @Throws 的异常属于未捕获异常；回调线程也不保证是主线程，UI 更新必须自己切回主队列。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "cinterop 里把 CPointer 存进长生命周期单例的主要风险是什么？",
      options: [
        "C 内存不受 GC 管理，指针悬垂或泄漏且没有任何告警",
        "GC 会自动复制一份 C 内存",
        "只影响 Debug 构建，Release 会被优化掉",
        "编译期就会报类型不匹配",
      ],
      answer: 0,
      explanation:
        "cinterop 生成的绑定不管理 C 内存，必须用 memScoped、Arena 或手动释放；指针逃逸出作用域就是悬垂，存进单例则是持续泄漏。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "Kotlin 对象被 ObjC 强引用、ObjC 对象又被 Kotlin 强引用时，会发生什么？",
      options: [
        "ARC 会自动打破循环",
        "tracing GC 会自动打破循环",
        "两套内存管理都不会主动打破，泄漏只能在 Memory Graph 里看到",
        "编译期会直接报循环引用错误",
      ],
      answer: 2,
      explanation:
        "跨边界时两套内存管理交汇，各自的循环回收都不覆盖对方持有的强引用；设计上应让回调可注销、长生命周期对象持弱引用。",
    },
  ],

  // ===== kotlin-cross: kmp-network-storage =====
  "kmp-network-storage": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Ktor 中 expectSuccess = true 的作用是什么？",
      options: [
        "校验响应 JSON 的结构",
        "自动重试非 2xx 响应",
        "把非 2xx 响应转成对应的 ResponseException 子类",
        "开启 HTTP 磁盘缓存",
      ],
      answer: 2,
      explanation:
        "开启后调用方不必逐处判状态码，3xx、4xx、5xx 会抛出对应异常；关闭时所有响应都正常返回，很容易漏判。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "explicitNulls = false 且字段有默认值时，服务端显式下发 null 的结果是什么？",
      options: [
        "字段回落默认值，无法区分「想清空」与「没下发」",
        "字段值为 null",
        "整个响应被丢弃",
        "反序列化抛异常",
      ],
      answer: 0,
      explanation:
        "explicitNulls = false 把显式 null 当作缺失处理，有默认值就回落；这提高了健壮性但改写了数据语义，必须作为显式决策写进契约测试。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "SQLDelight 查询包成 Flow 后，在哪个线程发射取决于什么？",
      code: "queries.selectFresh(since)\n    .asFlow()\n    .mapToList(io)",
      options: [
        "由驱动内部固定的线程",
        "总是主线程",
        "总是 IO 线程",
        "mapToList 传入的 CoroutineContext，不传则跟随收集者上下文",
      ],
      answer: 3,
      explanation:
        "asFlow 只是把同步查询包成流，mapToList 接收 CoroutineContext 决定执行与发射线程；驱动本身是阻塞的，必须自己切调度器，否则会占住计算线程。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "以数据库为单一真源的主要收益是什么？",
      options: [
        "减小安装包体积",
        "离线、分页、去重与跨页面共享收敛到一处，UI 只观察一个流",
        "不再需要网络层",
        "自动解决所有写冲突",
      ],
      answer: 1,
      explanation:
        "网络结果先落库、刷新是写库的副作用，避免 UI 状态在网络层、内存缓存与数据库三处各一份；代价是首屏多一次写库与查询。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "SQLDelight 迁移里删除一个列的正确做法是什么？",
      options: [
        "直接 ALTER TABLE DROP COLUMN，所有支持的版本都可以",
        "新建表、拷贝数据、改名，因为旧版 SQLite 不支持 DROP COLUMN",
        "直接删掉 .sq 里的字段，运行时会自动迁移",
        "清空数据库让客户端重新同步",
      ],
      answer: 1,
      explanation:
        "迁移脚本只增不改：新增列给默认值，删除列走重建表三步；直接删字段会让旧库与新 schema 不一致，上线即崩。",
    },
  ],

  // ===== kotlin-cross: kmp-compose =====
  "kmp-compose": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "iOS 上 Compose Multiplatform 的绘制路径是什么？",
      options: [
        "由 WebKit 渲染",
        "Core Animation 直接解释 Compose 指令",
        "UIKit 逐视图用 CALayer 绘制",
        "Skia（Skiko）把绘制指令渲染到 Metal 表面，系统只看到一个宿主视图",
      ],
      answer: 3,
      explanation:
        "iOS 与桌面用 Skia 自绘，Android 复用原生 Compose 管线；自绘带来一致性，也带来 Skiko 初始化以及文本、无障碍、输入法桥接的成本。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把 List 作为 Composable 参数最可能导致什么？",
      options: [
        "类型被判为 unstable，父级重组时子级无法跳过",
        "状态无法保存",
        "协程泄漏",
        "编译错误",
      ],
      answer: 0,
      explanation:
        "List 是接口类型，编译器无法保证其不可变与稳定相等性，会标记 unstable；换成 ImmutableList 或用 @Immutable 包装可恢复跳过重组。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "关于 CMP 的资源系统，哪项描述正确？",
      options: [
        "资源不参与各平台产物打包",
        "资源靠字符串路径在运行时查找",
        "Gradle 插件生成类型安全的 Res 对象，动态文件要用 Res.readBytes 读取",
        "所有平台共享同一套稳定的数值资源 ID",
      ],
      answer: 2,
      explanation:
        "Res.string、Res.drawable 由插件在构建期生成，拼错编译不过；Android 走 assets、iOS 走 bundle，共享代码不应假设能拿到稳定数值 ID。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "UIKitView 嵌进 Compose 后圆角裁剪与 z 序常失效，原因是什么？",
      options: [
        "缺少稳定的 key",
        "Compose 本身不支持圆角",
        "原生视图在 Compose 绘制层之外的独立图层，两套渲染只做合成，不共享布局与裁剪",
        "iOS 不支持 Metal",
      ],
      answer: 2,
      explanation:
        "互操作视图由系统单独合成，Compose 的裁剪、透明度与变换对它可能不生效；应把它限制在叶子节点并显式协调手势与滚动优先级。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "共享 UI 的导航选型，核心问题是什么？",
      options: [
        "返回栈与状态恢复由谁负责：进程重建、深链、返回手势能否给出确定答案",
        "是否支持转场动画",
        "包体积增量",
        "API 写起来是否顺手",
      ],
      answer: 0,
      explanation:
        "进程被杀后返回栈丢失是最常见的线上问题，需要把导航状态变成可序列化数据由共享层持有；返回手势与深链还要和平台壳层对齐。",
    },
  ],

  // ===== kotlin-cross: flutter-rn-hybrid =====
  "flutter-rn-hybrid": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Flutter 的 Widget、Element、RenderObject 分工是什么？",
      options: [
        "RenderObject 是 Widget 的子类",
        "三者一一对应，永远不能复用",
        "Widget 持有状态并负责绘制",
        "Widget 是不可变配置，Element 持有生命周期并通过 canUpdate 复用，RenderObject 承担布局与绘制",
      ],
      answer: 3,
      explanation:
        "分开的目的是让频繁重建的配置与昂贵的布局绘制解耦；key 与 runtimeType 决定 Element 能否复用，进而影响滚动时状态是否错位。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "JSI 相比旧 Bridge 的关键变化与代价是什么？",
      options: [
        "仍用 JSON 批处理，只是把线程数提高了",
        "JS 可直接持有 C++ HostObject 并同步调用，代价是线程安全责任转移给开发者",
        "取消序列化后不再需要 JS 线程",
        "只影响 Android 侧的渲染",
      ],
      answer: 1,
      explanation:
        "JSI 省掉序列化与排队，但所有 JS 调用仍必须在 JS 线程执行，跨线程回调要经 RuntimeExecutor marshal，否则就是崩溃。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Hermes 预编译字节码的取舍是什么？",
      options: [
        "不需要把字节码打进安装包",
        "启动更快、内存更省，但没有 JIT，长时间计算型任务峰值性能较低",
        "带 JIT，启动比 JSC 更慢",
        "只支持 iOS 平台",
      ],
      answer: 1,
      explanation:
        "构建期编译成字节码省掉运行时解析与编译，适合 UI 与 IO 为主的移动端；重计算应下沉到原生或 worker，而不是指望 JS 峰值性能。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "WebView 混合方案性能天花板的主要来源是什么？",
      options: [
        "HTTP/2 多路复用",
        "图片编码格式",
        "原生容器的启动速度",
        "浏览器内核初始化、JS 单线程与 DOM 重排、以及原生与 Web 的通信",
      ],
      answer: 3,
      explanation:
        "三层瓶颈分别对应容器预热、渲染模型与桥调用；首屏优化要按层拆，白屏时间必须在真机上测量，模拟器数字没有参考价值。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "三条跨端路线在成本结构上的正确定位是什么？",
      options: [
        "Flutter 前期投入低、一致性好，但深入平台特性要写通道，引擎升级牵动整个 App",
        "RN 没有原生依赖，大版本升级没有成本",
        "WebView 适合复杂动画与高性能交互",
        "三者包体积基本一致",
      ],
      answer: 0,
      explanation:
        "RN 的升级成本主要在原生依赖与新架构迁移，WebView 只适合运营页与轻交互；选型要把平台保真度、包体、崩溃归因与升级成本一起算。",
    },
  ],

  // ===== kotlin-cross: cross-platform-engineering =====
  "cross-platform-engineering": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "判断一段代码是否该放进共享层，最可用的标准是什么？",
      options: [
        "是否包含 UI",
        "是否用 Kotlin 编写",
        "两端是否必须行为一致、多久改一次、改动是否要求两端同时发版",
        "代码行数是否足够多",
      ],
      answer: 2,
      explanation:
        "边界按变更频率与团队归属切，而不是按技术分层；「shared 放所有非 UI 代码」会让共享模块变成分布式单体，两端发版被强行绑定。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "为什么说版本矩阵是跨端项目最大的隐性技术债？",
      options: [
        "因为只有 iOS 侧会受影响",
        "因为 Gradle 本身很慢",
        "因为约束是网状的：Kotlin 决定 Compose 插件、AGP 决定 Gradle 与 compileSdk、Xcode 决定 Swift，错配常报成 API 找不到",
        "因为版本号字符串太长",
      ],
      answer: 2,
      explanation:
        "错配往往不报「版本不对」，而是链接失败或某个 API 找不到，排查成本很高；对策是 version catalog 加 convention plugin，并自动验证组合。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "跨端 CI 成本控制最有效的组合是什么？",
      options: [
        "Android 与 JVM 跑 Linux、iOS 跑 macOS，缓存 konan 与 Gradle，PR 只跑受影响模块",
        "直接关闭 iOS 测试以节省时间",
        "每次提交都全量构建",
        "所有任务都放在 macOS 上跑",
      ],
      answer: 0,
      explanation:
        "iOS 模拟器测试成本高，通常只在主干与发布分支跑全量；缓存 key 要随 libs.versions.toml 失效，否则会出现本地能编、CI 编不过的幽灵问题。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "原生能力接入时，「接口加平台注入」相对 expect/actual 的优势是什么？",
      options: [
        "不需要写平台侧代码",
        "可以省略依赖注入",
        "编译速度更快",
        "测试可替换 fake、平台实现可独立演进，改一个 expect 不会迫使所有 target 重编",
      ],
      answer: 3,
      explanation:
        "expect/actual 适合必须存在的平台原语（时钟、UUID、日志、路径），有多个实现或需要替换的业务能力用接口注入更灵活，测试成本也更低。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "跨端可观测性在 common 层最该先统一的是什么？",
      options: [
        "UI 主题与配色",
        "日志分级、事件名、用户属性与 trace id 等契约，以及指标口径",
        "数据库 schema",
        "图片缓存策略",
      ],
      answer: 1,
      explanation:
        "没有统一 trace id 与指标口径，Android 的 Crashlytics 与 iOS 的 MetricKit 各说各话，跨端问题无法归因；dSYM 与 mapping 也要在流水线归档。",
    },
  ],

  // ===== network: tcp-ip =====
  "tcp-ip": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "客户端出现大量 CLOSE_WAIT，最合理的解释是什么？",
      options: [
        "本端已发 FIN，正在等待对端关闭",
        "对端已发 FIN，本端应用没有调用 close",
        "网络丢包导致 ACK 无法送达",
        "本地端口耗尽，无法完成握手",
      ],
      answer: 1,
      explanation:
        "CLOSE_WAIT 是被动关闭方收到 FIN 后等待本端 close 的状态，堆积说明代码路径漏关 socket；本端主动关闭会进入 FIN_WAIT 系列。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "关于 cwnd 与 ssthresh，哪项描述正确？",
      code: "cwnd < ssthresh  -> cwnd += MSS        // 慢启动，每 RTT 约翻倍\ncwnd >= ssthresh -> cwnd += MSS/cwnd   // 拥塞避免，近似线性\nRTO 超时          -> ssthresh = cwnd/2; cwnd = MSS",
      options: [
        "慢启动线性增长，拥塞避免指数增长",
        "三个重复 ACK 会把 cwnd 清零",
        "接收窗口与拥塞窗口在数值上总是相等",
        "慢启动每个 RTT 翻倍，到 ssthresh 后转近似线性；RTO 超时把 cwnd 打回 1 MSS",
      ],
      answer: 3,
      explanation:
        "慢启动每 ACK 加一个 MSS，等效每 RTT 翻倍；拥塞避免每 RTT 约加一个 MSS。实际在途字节数取 cwnd 与接收窗口的较小值。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "请求-响应型小包出现稳定的 40ms 台阶，最可能的协议层原因是什么？",
      options: [
        "Nagle 与延迟 ACK 叠加：发送端攒小包，接收端等 40ms 才确认",
        "服务端线程池已满",
        "TIME_WAIT 数量过多",
        "DNS 解析慢",
      ],
      answer: 0,
      explanation:
        "分两次 write 时第二个小包被 Nagle 挡住，接收端的延迟 ACK 又在等第二个段或 40ms 定时器；设 TCP_NODELAY 或合并写可消除。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "长连接约 5 分钟必断，最合理的原因是什么？",
      options: [
        "MSS 协商失败导致重传",
        "TCP keepalive 默认 7200 秒太短",
        "运营商 NAT 的映射老化在分钟级，保活必须靠应用层心跳",
        "服务端 socket 缓冲区太小",
      ],
      answer: 2,
      explanation:
        "Linux 默认 7200 秒才发第一个 keepalive 探测，挡不住分钟级的 NAT 老化；保活要靠应用层心跳或 HTTP/2 PING，而不是调整 keepalive。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "在 UDP 上自研可靠传输，下列哪项不是必须自己补的能力？",
      options: [
        "拥塞控制与路径 MTU 发现",
        "连接标识、迁移与防放大",
        "TIME_WAIT 状态机",
        "序列号、选择性 ACK 与重传缓冲",
      ],
      answer: 2,
      explanation:
        "UDP 没有握手与连接状态，也不存在 TIME_WAIT；但序号、ACK、重传、拥塞控制、PMTUD、加密与防放大全都要自己实现，这正是 QUIC 的工作量。",
    },
  ],

  // ===== network: http-quic =====
  "http-quic": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "HTTP/1.1 时代每个域名开 6 条并发连接，主要代价是什么？",
      options: [
        "6 次 DNS、TCP、TLS，以及 6 个各自从慢启动开始的拥塞窗口",
        "无法再使用 keep-alive",
        "请求头无法压缩",
        "服务端无法识别请求来源",
      ],
      answer: 0,
      explanation:
        "6 条连接只是绕过应用层队头阻塞，握手与拥塞窗口的成本成倍重复，弱网下还会互相踩踏、一起触发重传。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "HTTP/2 已有流级复用，仍存在队头阻塞的原因是什么？",
      options: [
        "浏览器仍然限制每域名 6 条连接",
        "服务端只能单线程处理请求",
        "HPACK 动态表的锁竞争",
        "底层仍是一条 TCP 字节流，丢包后内核必须按序交付，所有流一起等重传",
      ],
      answer: 3,
      explanation:
        "h2 把队头阻塞从应用层下移到传输层；这正是把可靠性下沉到 QUIC、让丢包只影响单条流的直接动机。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "HPACK 动态表为什么会成为安全风险？",
      options: [
        "它会明文传输 Cookie",
        "它是连接级共享状态，注入可控头部并观察压缩后长度可做 BREACH 类推断",
        "它强制对所有头部做 Huffman 编码",
        "它不能压缩重复出现的头部",
      ],
      answer: 1,
      explanation:
        "动态表让后续请求只发索引，长度变化会泄露内容信息；Authorization、Cookie 应标记 never indexed，服务端也要限制 HEADER_TABLE_SIZE。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "HTTP/3 的连接迁移依赖什么？",
      options: [
        "保持四元组不变",
        "connection id 标识连接，地址变化后仍可继续",
        "TLS session ticket",
        "Alt-Svc 的缓存时长",
      ],
      answer: 1,
      explanation:
        "QUIC 用 connection id 而不是四元组标识连接，WiFi 切蜂窝时可以迁移；这也是 h3 下切网不必重建全部连接的原因。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "下列哪类请求适合走 0-RTT？",
      options: [
        "修改密码的 PUT",
        "上传用户隐私照片",
        "支付下单的 POST",
        "获取公开静态资源的幂等 GET",
      ],
      answer: 3,
      explanation:
        "early data 可被重放且不具备完整前向保密，只适合幂等、无副作用的请求；服务端还要用一次性 token 或时间窗防重放。",
    },
  ],

  // ===== network: tls-security =====
  "tls-security": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "不带 PSK 的 TLS 1.3 完整握手需要几个 RTT，删掉了什么？",
      options: [
        "1 RTT，移除 RSA 密钥交换、CBC、压缩与重协商",
        "0 RTT，移除证书校验",
        "3 RTT，保留重协商机制",
        "2 RTT，保留 RSA 密钥交换",
      ],
      answer: 0,
      explanation:
        "TLS 1.3 把 ServerHello 之后的握手消息合并进一个往返，只保留 (EC)DHE 以获得前向保密；0-RTT 仅用于会话恢复的早期数据。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "服务端只下发叶子证书，浏览器能打开但 App 报证书错误，原因是什么？",
      options: [
        "叶子证书缺少 SAN 字段",
        "设备系统时间不准确",
        "Android 的 PKIX 构建器不会通过 AIA 自动补齐中间证书",
        "App 不支持 TLS 1.3",
      ],
      answer: 2,
      explanation:
        "桌面浏览器可能靠 AIA 扩展补链，Android 的链构建不会；服务端必须下发完整链，中间 CA 过期同样会让整条链失效。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "关于 SNI 与 ECH，哪项描述正确？",
      options: [
        "SNI 只用于 HTTP/1.1 的连接",
        "SNI 在 ClientHello 里是加密传输的",
        "SNI 明文传输并决定服务端出示哪张证书；ECH 用 DNS 取回的公钥加密它，但目标 IP 仍可见",
        "ECH 能同时隐藏目标 IP",
      ],
      answer: 2,
      explanation:
        "SNI 是域名泄露与按域名封锁的入口；ECH 需要 DNS 侧发布 HTTPS 记录且两端支持，落地成本高、覆盖率有限。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "证书锁定应该锁什么，怎样避免把自己锁死？",
      options: [
        "锁 SPKI 的 SHA-256，至少保留一个备份 pin，并把过期时间纳入发版节奏",
        "锁根证书的公钥",
        "锁住域名字符串即可",
        "锁整张证书的 DER，换证即失效",
      ],
      answer: 0,
      explanation:
        "锁公钥可以在换证但复用密钥时继续有效；备份 pin 让轮换期新旧都能通过，过期时间避免旧版本永久失败。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Android 7 起，应用默认信任哪些 CA？",
      options: [
        "仅用户安装的 CA",
        "由服务端证书的签发者决定",
        "系统预置 CA 与用户通过设置安装的 CA",
        "仅系统预置 CA，用户 CA 需在网络安全配置中显式声明",
      ],
      answer: 3,
      explanation:
        "API 24 起默认信任锚只有系统 CA，这既是中间人防护，也是抓包必须改配置或 root 的原因；debug-overrides 只对 debuggable 构建生效。",
    },
  ],

  // ===== network: dns-cdn =====
  "dns-cdn": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把域名 TTL 从 600 秒改成 30 秒后，改记录多久对全部用户生效？",
      options: [
        "立即生效",
        "不一定，还受递归缓存、客户端进程内地址缓存与连接复用的影响",
        "30 秒内",
        "最迟 60 秒",
      ],
      answer: 1,
      explanation:
        "TTL 只约束递归解析器的缓存时长，旧值可能仍在客户端进程内，已建立的连接也不会因为解析变化而重建。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "CDN 把用户调度到很远的节点，最常见的原因是什么？",
      options: [
        "用户带宽太高导致限速",
        "调度依据是递归出口 IP 而非用户真实位置，用 8.8.8.8 或集中 NAT 出口时尤其明显",
        "CDN 边缘节点数量太少",
        "没有开启 HTTP/3",
      ],
      answer: 1,
      explanation:
        "GSLB 看到的是递归器出口地址，可能位于中心城市机房；解法是 ECS、HTTPDNS 加服务端按真实客户端 IP 调度，或 302 二次调度。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "只上线 HTTPDNS 而不改调度策略，常见的反效果是什么？",
      options: [
        "TLS 证书校验失败",
        "无法再使用 HTTPS",
        "解析变慢但节点更近",
        "解析准了但节点更远，因为丢失了 LocalDNS 的出口与 ECS 位置信息",
      ],
      answer: 3,
      explanation:
        "HTTPDNS 让客户端直连 IP，调度系统拿不到用户子网位置，需要服务端按真实客户端 IP 兜底；它同时引入新的单点，必须保留 LocalDNS 降级。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Anycast 对长连接的主要风险是什么？",
      options: [
        "路由变化可能让同一四元组的后续包落到另一台设备，那台设备没有连接状态只能回 RST",
        "会增加 DNS 解析次数",
        "不支持 IPv6 地址",
        "无法用于抗 DDoS",
      ],
      answer: 0,
      explanation:
        "Anycast 靠 BGP 就近宣告，路由是动态的；长连接应放到单播域名，或依赖 QUIC 的连接迁移能力。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "弱网下的缓存分层，哪项组合正确？",
      options: [
        "接口数据用 immutable 长期缓存",
        "HTML 用一年期 immutable，带哈希的 JS 用 no-cache",
        "HTML 用 no-cache 加 ETag，带哈希的静态资源用一年期 immutable，接口用短 max-age 加 stale-while-revalidate",
        "所有资源统一 no-store",
      ],
      answer: 2,
      explanation:
        "入口需要每次校验但命中只回 304，带哈希的资源可长期缓存，接口先出旧数据再后台刷新；stale-if-error 还能在回源失败时兜底。",
    },
  ],

  // ===== network: okhttp-retrofit =====
  "okhttp-retrofit": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "每次请求都 new 一个 OkHttpClient，代价不包括下列哪项？",
      options: [
        "TLS 会话无法共享，握手成本上升",
        "磁盘缓存互相覆盖，超时与拦截器无法统一治理",
        "自动获得更好的 HTTP/2 多路复用",
        "连接池与线程池各建一套，连接无法复用",
      ],
      answer: 2,
      explanation:
        "多实例意味着多套连接池、Dispatcher、缓存与 DNS，握手与线程数成倍增长；正确做法是单例加 newBuilder() 派生少量变体共享连接池。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "一次被 302 重定向的调用，应用拦截器与网络拦截器各执行几次？",
      options: [
        "应用拦截器 1 次，网络拦截器 2 次",
        "应用拦截器 2 次，网络拦截器 1 次",
        "都执行 2 次",
        "都只执行 1 次",
      ],
      answer: 0,
      explanation:
        "应用拦截器位于重试与重定向之外，每个逻辑 Call 一次；网络拦截器包裹每次真实往返，重定向与重试会让它多跑。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "OkHttp 连接复用的判定条件是什么？",
      options: [
        "只要解析到同一个 IP 就可以复用",
        "由服务端在响应头里决定",
        "只要域名相同就可以复用",
        "Address 相等：scheme、host、port、代理、DNS 与 TLS 配置都一致",
      ],
      answer: 3,
      explanation:
        "复用按 Address 匹配，任何一项不同都会新建连接；HTTP/2 下一条连接可承载多条流，所以池里常常只有一两条连接。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "Dispatcher 的 maxRequestsPerHost 默认值与含义是什么？",
      options: [
        "64，限制进程内总并发",
        "5，限制单个 host 的在途请求数，是并发闸门而非吞吐上限",
        "不限制，由服务端决定",
        "10，限制每秒请求数",
      ],
      answer: 1,
      explanation:
        "默认 maxRequests 为 64、maxRequestsPerHost 为 5；它约束同时在途的请求数，调大只是把排队从客户端搬到服务端。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Retrofit 的 suspend 函数被取消后会发生什么？",
      options: [
        "取消被忽略，请求继续执行",
        "触发 call.cancel()，OkHttp 关闭 socket 与流，挂起点抛 CancellationException",
        "只取消回调，连接保持可用",
        "进程直接崩溃",
      ],
      answer: 1,
      explanation:
        "suspend 版本由 suspendCancellableCoroutine 适配，取消会向下传播到 socket；由此取消后连接通常不可复用，CancellationException 也不能被 runCatching 吞掉。",
    },
  ],

  // ===== network: weak-network =====
  "weak-network": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "切网后所有请求都失败的协议层原因是什么？",
      options: [
        "DNS 一定被污染",
        "TLS 证书过期",
        "服务端触发限流",
        "源 IP 改变使 TCP 四元组失效，旧连接无法再被匹配",
      ],
      answer: 3,
      explanation:
        "TCP 没有连接迁移能力，切网后旧连接只能收到 RST 或超时；正确处置是取消在途请求、清空连接池并重建。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "判断当前是否弱网，最可靠的做法是什么？",
      options: [
        "组合信号：连接耗时、TTFB、超时率与失败率的滑动分位数，辅以主动探测与系统带宽估计",
        "只看是否连上了 WiFi",
        "只看 linkDownstreamBandwidthKbps",
        "只看信号强度格数",
      ],
      answer: 0,
      explanation:
        "单一信号会误判，系统带宽估计粒度粗且经常为 0；判定结果要分级并与业务动作绑定，例如降画质、延长超时、减少并发。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "非幂等 POST 重试的正确做法是什么？",
      code: "Request.Builder()\n    .header(\"Idempotency-Key\", key)   // 服务端按 key 去重\n    .post(body)",
      options: [
        "超时后换一个新键立即重发",
        "直接打开 retryOnConnectionFailure 就够了",
        "客户端生成幂等键放请求头，服务端用唯一索引或去重表保证同一键只执行一次",
        "无限重试直到成功",
      ],
      answer: 2,
      explanation:
        "超时后立刻换新键重发仍可能重复下单；应先用同一个键查询结果，确认未执行再重试，键要有作用域与过期时间。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "callTimeout 与 readTimeout 的关系是什么？",
      options: [
        "callTimeout 只对同步请求生效",
        "两者等价，设一个即可",
        "callTimeout 是整个 Call 的墙钟上限（含 DNS、重定向、重试），readTimeout 只约束单次读",
        "readTimeout 覆盖整个调用，callTimeout 只约束连接",
      ],
      answer: 2,
      explanation:
        "只设 readTimeout 无法约束总时长，callTimeout 设 0 表示不限，线上几乎不该这么做；超时值应按网络类型分档而不是照抄。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "断点续传要保证文件一致性，关键机制是什么？",
      options: [
        "Range 加 If-Range 带 ETag 或 Last-Modified，资源变化时服务端返回 200 完整内容，客户端丢弃旧分片",
        "用 offset 做分片并发下载",
        "下载完成后不做任何摘要校验",
        "只发 Range，不校验资源是否已经变化",
      ],
      answer: 0,
      explanation:
        "206 要校验 Content-Range 与本地记录一致，416 直接重置；完成后用整体摘要校验并原子替换，否则拼出来的文件可能是坏的。",
    },
  ],

  // ===== network: webview-hybrid =====
  "webview-hybrid": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "WebView 冷启动首次加载常多出数百毫秒，主要原因是什么？",
      options: [
        "HTTP 缓存未命中",
        "Cookie 尚未同步",
        "DNS 解析一定很慢",
        "Chromium 初始化与渲染进程创建是惰性的，首次加载时才拉起",
      ],
      answer: 3,
      explanation:
        "new WebView 只是创建壳，真正的内核初始化发生在首次加载；它还有独立于 OkHttp 的网络栈与连接池，原生预热帮不到 H5。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于 shouldInterceptRequest，哪项描述正确？",
      code: "override fun shouldInterceptRequest(\n    view: WebView,\n    request: WebResourceRequest,\n): WebResourceResponse? = loader.shouldInterceptRequest(request.url)",
      options: [
        "它在主线程调用，可以直接更新 UI",
        "它在 WebView 的子线程调用，返回 WebResourceResponse 可接管资源，但拿不到 POST 请求体",
        "它只能拦截主文档，无法拦截 JS 与图片",
        "返回 null 表示阻断这次加载",
      ],
      answer: 1,
      explanation:
        "它会被高频调用，内部要做缓存与快速失败，不能长时间阻塞；返回 null 表示交回默认加载，且它确实读不到请求体。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "addJavascriptInterface 的安全边界是什么？",
      options: [
        "任何 Android 版本上都是安全的",
        "API 16 及以下注入对象可被反射调用任意方法；17 起只有 @JavascriptInterface 方法可见，但仍须校验来源",
        "只要方法名不与页面冲突就安全",
        "只暴露 loadUrl 才算安全",
      ],
      answer: 1,
      explanation:
        "桥只应暴露业务语义，不暴露 exec、readFile 这类通用能力；返回值同样不可信，原生侧要按 schema 校验而不是直接强转。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "原生登录成功后 H5 仍是未登录态，最可能的原因是什么？",
      options: [
        "SameSite 只影响原生请求",
        "WebView 不支持 Cookie",
        "WebView 没有网络权限",
        "CookieManager 与 OkHttp 的 CookieJar 是两套独立存储，需要显式同步并 flush",
      ],
      answer: 3,
      explanation:
        "同步时要补齐 domain、path、Secure、HttpOnly，写完 flush 落盘；Chromium 80 起 SameSite 默认 Lax，跨站 POST 需要显式 None 加 Secure。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "离线包要避免白屏，关键做法是什么？",
      code: "fun install(stage: File, target: File, version: String): Boolean {\n    if (!verifySignature(stage)) return false   // 先验签，再启用\n    if (!stage.renameTo(target)) return false   // 同分区 rename 原子生效\n    prefs.edit().putString(\"active\", target.path).apply()\n    return true\n}",
      options: [
        "下载到临时目录、解压、验签，确认入口存在后同分区 rename 原子切换，并保留旧版本用于回滚",
        "跳过签名校验以加快启动",
        "只保留最新版本，失败就白屏等待下次启动",
        "直接覆盖当前正在使用的目录",
      ],
      answer: 0,
      explanation:
        "先验签再启用，切换失败时保留旧版本天然回滚；启动时还要校验指针指向的目录完整，失败回退内置包或线上地址。",
    },
  ],

  // ===== network: network-troubleshooting =====
  "network-troubleshooting": [
    {
      chapter: 1,
      keyPoint: 0,
      q: "一次复用连接成功的请求，时间分解里哪几段为零？",
      options: [
        "所有分段都为零",
        "只有 DNS 一段",
        "DNS、TCP 建连与 TLS 握手",
        "TTFB 与 body 传输",
      ],
      answer: 2,
      explanation:
        "复用连接跳过 DNS、TCP 与 TLS，此时 TTFB 才是主指标；若把优化目标定在握手，就是打空了。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "在 Android 上抓 HTTPS，哪项描述正确？",
      options: [
        "装了 Charles 就能看到所有 App 的明文",
        "只需在设备上装代理 CA，所有应用都会自动信任",
        "设备走代理并信任代理 CA；Android 7 起应用默认只信任系统 CA，需要网络安全配置或把证书装进系统分区",
        "必须 root 才能抓任何 HTTPS 流量",
      ],
      answer: 2,
      explanation:
        "API 24 起用户安装的 CA 默认不被应用信任，这是「装了证书还是抓不到」的常见原因；此外证书锁定与双向认证还会让代理直接失败。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "代理与 CA 都配好仍然看不到明文，最先怀疑什么？",
      options: [
        "应用做了证书锁定或双向认证",
        "响应使用了 gzip",
        "启用了 HTTP/2 多路复用",
        "DNS 被污染",
      ],
      answer: 0,
      explanation:
        "证书锁定会拒绝代理出示的证书，双向认证则要求客户端证书，代理都无法伪造；这不是 Bug 而是设计，调试应使用可关闭 pinning 的 debug 变体。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "线上偶发失败且难以复现，优先怀疑的对象不包括下列哪项？",
      options: [
        "网络切换与路径 MTU 不匹配",
        "连接复用失败，复用了已被对端关闭的空闲连接",
        "DNS 轮询到坏 IP，或 AAAA 记录指向不可达地址",
        "服务端某个业务分支写错导致的稳定失败",
      ],
      answer: 3,
      explanation:
        "偶发、跨版本、跨网络的失败通常来自连接复用、DNS、切网与 MTU；稳定复现的业务错误应直接看服务端日志与 traceid。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "线上网络监控的正确做法是什么？",
      options: [
        "线上全量抓包，事后分析",
        "采样埋点，记录时间分解与错误类型，按网络类型、运营商、版本切片看 P95 与失败率",
        "只看平均耗时一个指标",
        "只上报崩溃，网络问题靠用户反馈",
      ],
      answer: 1,
      explanation:
        "线上抓包有隐私、体积与性能代价；均值会被大量快速成功的请求稀释，长尾必须靠 P95、P99 与分维度切片才看得见。",
    },
  ],

};
