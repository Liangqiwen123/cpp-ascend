// Native Atlas · Kotlin / KMP / 跨端工程
// 内容口径：机制解释 + 兼容性边界 + 构建/运行期权衡 + 失败模式 + 迁移策略。
// sections 中的代码块只做机制佐证，正文不重复代码已说清的事。

export const KOTLIN_CROSS_TOPICS = [
  {
    id: "kotlin-language",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "Kotlin 语言机制：inline、value class 与类型系统的边界",
    subtitle: "把语法糖还原成字节码、调用约定与互操作成本。",
    minutes: 40,
    difficulty: 3,
    tags: ["inline", "value-class", "sealed", "variance", "java-interop"],
    keyPoints: [
      "inline 是把函数体复制到调用点：省掉 lambda 对象与调用开销，换来代码体积和非局部返回语义",
      "reified 只在 inline 内成立，类型实参在调用点被固化为常量，无法在运行时被外部注入",
      "value class 在可空、泛型、接口与数组位置会装箱，JVM 上还要面对方法名 mangling",
      "sealed 的穷尽性由编译器检查，但对库作者来说新增子类仍是破坏性变更",
      "variance 在声明处表达，Java 侧表现为 use-site wildcard，跨语言签名要单独验证",
    ],
    sections: [
      {
        type: "p",
        text: "Kotlin 的「零成本抽象」都带着前提。inline、value class、SAM 转换只在特定位置消除开销，一旦越过编译单元、可空性或泛型边界，就会退回装箱、分配或虚调用。面试里区分深度的问题不是「inline 有什么用」，而是「什么情况下它失效，以及你如何证明收益真实存在」。三个后端共享同一套语义，但产物形态不同：JVM 有字节码可以反编译验证，Native 与 JS 只能靠编译产物和运行期分配来观察。",
      },
      { type: "h", text: "inline 与 reified：把代码和类型搬到调用点" },
      {
        type: "p",
        text: "inline 函数在编译期把函数体连同 lambda 参数一起复制到每个调用点。lambda 不再生成 Function 对象，捕获的变量变成局部变量，因此 return 可以直接跳出发起调用的函数——这是 inline 独有的语义，任何「编译器优化」都无法等价提供。代价同样真实：每个调用点一份字节码，大函数内联会推高方法数、dex 体积和 JIT 预算；public inline 不能访问 private 成员，因为它会被复制进别人的模块，编译器会直接拒绝；调试栈里出现合成帧，断点与堆栈都不再对应源码。所以判断标准是三条：需要 reified、需要非局部返回、高阶参数所在函数体极小；其余情况先不写，等 profiler 证明 lambda 分配真的出现在热点上再动手。它和 suspend 的组合也要小心：inline suspend 会把挂起点并进调用者，少一层状态机，但函数体一旦变大，增量编译的重编成本会抵消这点收益。另外要记住 inline 与 Java 的关系：带 inline 的函数对 Java 来说仍然是普通静态方法，内联只发生在 Kotlin 编译期，跨语言调用时它一分钱都省不下来。",
      },
      {
        type: "code",
        title: "inline / crossinline / noinline 与 reified",
        language: "kotlin",
        code: `inline fun <T> timed(block: () -> T): T {
    val start = System.nanoTime()
    try {
        return block()                    // 允许非局部 return
    } finally {
        val cost = System.nanoTime() - start
        println("cost=" + cost)
    }
}

// crossinline：lambda 会被传到另一层上下文，禁止非局部返回
inline fun retry(times: Int, crossinline block: () -> Unit) {
    repeat(times) { block() }
}

inline fun <reified T> Gson.decode(json: String): T =
    fromJson(json, object : TypeToken<T>() {}.type)`,
      },
      {
        type: "p",
        text: "reified 让类型参数在函数体内可以当值使用：is T、as T、T::class 都合法，JVM 上还能取到 T::class.java。实现方式很朴素——编译器在调用点把类型实参写成常量，塞进复制后的函数体，因此它必须 inline，且具体类型必须在调用点可见。这条约束划出了失效边界：类型参数属于类而不属于函数时无法 reified；从字符串或配置在运行时解析出 T 也不可能；跨模块 ABI 里不保留类型信息。这也是 kotlinx.serialization 要求显式序列化器的根本原因——它不依赖运行时令牌，而由编译器插件为每个 @Serializable 类型生成 serializer 再沿泛型结构组合，代价是每个泛型入口都要能拿到 serializer，好处是 Native 与 JS 上没有反射也能工作。reified 也不能用于构造函数、属性或注解参数，因为这些位置都要求类型在声明处就确定，而 reified 的本质是「调用点注入常量」。",
      },
      {
        type: "table",
        headers: ["机制", "消除的开销", "失效位置", "主要风险"],
        rows: [
          ["inline", "lambda 对象与调用帧", "体积大的函数、跨模块 public API", "代码膨胀、private 访问受限"],
          ["reified", "运行期类型令牌与反射", "类级类型参数、运行时字符串", "类型信息无法跨 ABI 保留"],
          ["value class", "单字段包装对象", "可空、泛型、接口、数组", "mangling、装箱回归"],
          ["sealed", "else 分支与运行期校验", "跨模块扩展、插件式实现", "新增子类使穷尽 when 失效"],
          ["fun interface", "匿名类样板代码", "多方法接口、需要保存状态", "indy 首次链接成本"],
        ],
      },
      { type: "h", text: "擦除、型变与兼容性" },
      {
        type: "p",
        text: "@JvmInline value class 只有一个 val 属性，在「底层类型足以表达语义」的位置被擦除成裸类型，不产生对象。编译器无法保证这一点时会插入装箱：可空类型、作为泛型实参、作为接口类型使用、放进数组。工程上最常踩的是前两个——UserId? 和 List<UserId> 都会退化成包装对象，热路径上大量可空 ID 会让收益全部抵消。JVM 上还有隐藏成本：为避免与接受裸类型的重载冲突，编译器给函数名加后缀（mangling，形如 load-<hash>），Java 因此无法按原名调用，反射也找不到预期方法；value class 同样没有稳定的引用身份，=== 直接编译错误，依赖对象同一性的缓存与去重逻辑会失效。折中方案是把类型安全留在 Kotlin 内部，在 Java 边界用 @JvmName 提供普通签名的桥接函数。还有一个容易忽视的细节：value class 的 init 校验会被编译进构造路径，装箱与拆箱两条路径都会执行，所以不要把重活放进 init。另一个约束是 value class 只能有一个属性，需要多字段就退回普通类，硬凑成嵌套 value class 只会让装箱点变多。",
      },
      {
        type: "p",
        text: "Kotlin 把型变放在声明处：List<out T> 只读，T 只出现在返回位置，List<String> 因此可以赋给 List<Any>；Comparable<in T> 相反。Java 没有声明处型变，只能在每个使用点写通配符，同一个 API 在两种语言里签名不同，依赖泛型签名的序列化框架与 DI 容器经常因此报「找不到方法」，@JvmSuppressWildcards 就是给这种场景准备的手动阀门，但只能局部使用，全局加上会让所有泛型失去型变信息。MutableList 不变不是设计缺陷而是类型安全的必然：允许它协变就能把 Int 写进去再从原引用读出。所以公共 API 应默认返回只读接口，把修改能力收敛到持有者手里。星投影 List<*> 相当于 List<out Any?>，保留读取、丢弃写入；确实需要绕过检查时用 @UnsafeVariance，但那等于把正确性责任从编译器转移到 code review。型变还有一个实践后果：参数位置声明为 List<T> 的 API，在 Java 侧签名会变成 List<? extends T>，对方如果想把元素写进去就会编译失败，这时应该改用 MutableList 或具体元素类型。",
      },
      {
        type: "p",
        text: "sealed 的兼容性要分两层看：新增子类会让使用方的穷尽 when 变成编译错误，这是可控的源码级破坏；已经编译发布的使用方则会走到编译器生成的兜底分支，抛 NoWhenBranchMatchedException——运行期崩溃而不是编译错误，所以库作者新增 sealed 子类必须按不兼容变更发布。另外 sealed 的子类必须与父类同包同模块，模块怎么拆会直接限制它能表达的状态集合。类委托 by 只为接口成员生成转发方法，委托对象上的额外成员不会被转发，这是最常见的误解。属性委托是 getValue/setValue 的语法糖，by lazy 默认 SYNCHRONIZED，单线程场景换 NONE 能省锁，但多线程下可能重复初始化。SAM 转换只对单一抽象方法接口成立，Kotlin 侧需要 fun interface；1.5 之后 lambda 默认走 invokedynamic，类加载与元数据开销下降，但首次调用仍有链接成本。还有一点值得记住：sealed 的 when 在没有 else 时，编译器会插入一个抛 NoWhenBranchMatchedException 的分支，这个分支就是「新增子类导致线上崩溃」的物理位置，反编译就能看到。",
      },
      {
        type: "code",
        title: "value class、协变与委托",
        language: "kotlin",
        code: `@JvmInline
value class UserId(val raw: Long) {
    init { require(raw > 0) { "invalid id" } }
}

fun load(id: UserId) = id.raw                  // 擦除为 long
fun loadAll(ids: List<UserId>) = ids.size      // 装箱
// val a = UserId(1); val b = UserId(1); a === b   // 编译错误

interface Source<out T> { fun next(): T }      // 协变：只出现在返回位
interface Sink<in T> { fun accept(v: T) }      // 逆变
fun copy(from: Source<String>, to: Sink<Any>) = to.accept(from.next())

class Timestamped(private val delegate: Logger) : Logger by delegate {
    // 只转发接口成员，delegate 的额外方法不会被转发
    override fun log(msg: String) =
        delegate.log("[" + System.currentTimeMillis() + "] " + msg)
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "JVM 上的非空是「约定 + 入口检查」",
        text: "Java 传 null 进 Kotlin 的非空参数，会在方法入口由 Intrinsics 检查抛 NPE，堆栈指向 Kotlin 声明而不是调用方；默认参数在 Java 侧必须全量传参，除非加 @JvmOverloads；受检异常必须 @Throws 才会出现在 Java 的 throws 子句里。这三条决定了共享库的 Java 表面是否真的可用。",
      },
      {
        type: "p",
        text: "把这些特性落到工程决策上，判断只有三条：是否在热路径、是否跨语言或跨模块、是否锁死 ABI。inline 与 value class 是局部优化，可以后加；sealed 与 variance 是 API 契约，改动要全量重编译；SAM 与默认参数是互操作表面，从第一天就该约束。反过来做——先到处 inline、先给泛型全加 suppress——通常会在第一次大版本升级时连本带利还回去。另一个常被忽略的维度是增量编译：inline 函数体一改，所有调用点都要重编，把大段逻辑塞进 inline 会显著拖慢构建，这在多模块项目里比运行期开销更贵。验证手段也很具体：JVM 上反编译看是否还残留 Function 实例，Native 上看分配采样，构建侧看增量编译耗时。说到底，任何「零成本」的说法都应该有测量支撑：方法数、分配次数、帧耗时，三者至少测一个，否则只是把信仰换了个名字。这套判断也可以反向用：当你发现某个 API 需要大量 @Suppress 才能跨语言使用，问题通常不在语言特性，而在接口边界设计错了。",
      },
      {
        type: "list",
        items: [
          "public inline 访问 private 成员：编译期报错，提示指向 inline 声明而非调用点",
          "把 value class 塞进 List 或当 Map key：语义没错，装箱分配全回来了",
          "用 sealed 表达插件扩展点：每加一个实现都要改共享模块并重新发布",
          "Java 侧调用带默认参数的构造器：没有 @JvmOverloads 就只能全量传参",
          "跨语言暴露带 out 投影的泛型：Java 侧看到通配符，反射签名对不上",
        ],
      },
    ],
    interview: [
      {
        q: "inline 函数解决了什么问题？代价是什么？",
        a: "它解决的是高阶函数的对象分配与间接调用：lambda 被复制进调用点，不再生成 Function 实例，捕获变量变成局部变量。附带能力是非局部返回，return 可以跳出发起调用的函数，这是编译器优化提供不了的语义。代价有三块：每个调用点一份字节码导致体积与方法数上涨，public inline 不能访问 private 成员，调试栈里出现合成帧。所以它适合「函数体小、lambda 参数多、需要 reified 或非局部返回」的场景，不适合大函数和稳定 API。",
        level: "高频",
      },
      {
        q: "reified 为什么必须配合 inline？它做不到什么？",
        a: "因为 reified 的实现方式就是把类型实参在调用点写成常量，再复制进函数体，这要求编译器在调用点能看到具体类型，所以函数必须 inline。做不到的事情同样源于这个机制：类型参数属于类而不属于函数时无法 reified，运行时从字符串解析出 T 不可能，跨模块 ABI 也不保留类型信息。kotlinx.serialization 因此选择编译期生成 serializer，而不是依赖运行时类型令牌，这也是它能在 Native 与 JS 上工作的原因。",
        level: "高频",
      },
      {
        q: "value class 在哪些位置会装箱？mangling 会造成什么互操作问题？",
        a: "必装箱位置是可空类型、泛型实参、接口类型、数组，跨模块以非 inline 方式传递时也可能装箱。mangling 是为了避免与接受底层类型的重载冲突，编译器给函数名加后缀，结果是 Java 无法按原名调用，反射也找不到预期方法名。所以给 Java 用的 API 要么在边界转成普通类，要么提供 @JvmName 的桥接函数。还要注意 value class 没有稳定引用身份，=== 编译不过，依赖同一性的缓存逻辑必须改成按底层值比较。",
        level: "进阶",
      },
      {
        q: "sealed 类新增一个子类，算不算二进制兼容？",
        a: "对已经编译发布的使用方来说不算。旧的穷尽 when 会被编译器生成一个兜底分支，走到那里就抛 NoWhenBranchMatchedException，这是运行期崩溃而不是编译错误。对源码依赖的使用方来说，穷尽 when 会直接编译失败，属于可控的源码级破坏。所以库作者新增 sealed 子类应当按不兼容变更处理，至少升一个次版本号并在 release note 写明。反过来说，这也是 sealed 的价值：编译器强制所有使用方显式处理新状态。",
        level: "进阶",
      },
      {
        q: "设计一个同时给 Kotlin、Java、Swift 使用的 ID 类型，你会怎么做？",
        a: "核心判断是边界在哪。Kotlin 内部用 @JvmInline value class 表达类型安全，避免把 Long 和 String 混用；对 Java 暴露普通类或顶层函数，因为 value class 的方法名被 mangling，Java 调用体验很差；对 Swift 通过共享模块的普通类暴露，ObjC 头文件里泛型会被擦除，value class 也更适合在边界处转成具体类型。如果这个 ID 需要序列化，把序列化器显式挂在伴生对象上，避免依赖反射。最后用 api dump 工具锁住签名，防止内部类型无意泄漏到公共 API。",
        level: "系统",
      },
      {
        q: "为什么 MutableList 不变而 List 协变？API 需要返回可变集合时怎么设计？",
        a: "协变只允许读出，List<out T> 的 T 只出现在返回位置，所以 List<String> 可以安全地当 List<Any> 用。MutableList 同时有读和写，一旦允许协变，就能往 MutableList<Any> 里塞任意对象，再从原始引用读出来造成类型错乱，所以它必须不变。工程设计上应该默认返回只读接口，把修改能力收敛到持有者手里，通过方法而不是暴露集合来表达变更意图。确实需要可变集合时，返回类型写明 MutableList 并接受它不能被协变使用，或者提供 copy-on-write 的只读快照。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "以下哪个位置不会让 @JvmInline value class 发生装箱？",
        options: ["可空类型 UserId?", "泛型实参 List<UserId>", "非空且非泛型的函数参数", "接口类型引用"],
        answer: 2,
        explanation: "在底层类型足以表达语义的位置（非空、非泛型、非接口、非数组）value class 被擦除成裸类型；另外三种位置编译器必须装箱才能保留类型区分。",
      },
      {
        q: "inline 函数的 lambda 参数标记为 crossinline 后，哪项能力被取消？",
        options: ["lambda 不再被内联", "禁止在 lambda 内使用非局部 return", "lambda 不能被调用多次", "lambda 必须声明返回类型"],
        answer: 1,
        explanation: "crossinline 表示这个 lambda 会被传到另一个执行上下文，因此不允许非局部返回，否则控制流会跨越不该跨越的栈帧。",
      },
      {
        q: "Java 调用 Kotlin 的 fun greet(name: String = \"world\")，不加 @JvmOverloads 时会发生什么？",
        options: ["Java 可以使用默认值", "编译失败，因为 Java 没有默认参数", "Java 必须显式传入 name", "运行期抛异常"],
        answer: 2,
        explanation: "默认值被编译进 $default 合成方法，Java 侧看不到重载，只能全量传参；加 @JvmOverloads 才会生成省略参数的桥接重载。",
      },
    ],
  },
  {
    id: "coroutines-internals",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "协程实现原理：CPS 变换、状态机与结构化并发",
    subtitle: "从字节码看 suspend 到底做了什么，以及取消与异常为何必须成对设计。",
    minutes: 42,
    difficulty: 3,
    tags: ["coroutines", "cps", "structured-concurrency", "cancellation", "dispatchers"],
    keyPoints: [
      "suspend 函数被编译成多一个 Continuation 参数的方法，返回 Object 以承载 COROUTINE_SUSPENDED",
      "每个挂起点对应状态机的一个 label，跨挂起点存活的局部变量被提升为字段",
      "调度器决定恢复发生在哪个线程，withContext 切换的是上下文而非「切线程」本身",
      "取消是协作式的，只在挂起点或显式检查处生效，阻塞代码不会被打断",
      "异常沿 Job 树向上传播，CoroutineExceptionHandler 只对根协程有效",
    ],
    sections: [
      {
        type: "p",
        text: "suspend 不是线程切换的语法糖，而是一次编译期的代码变换。理解它需要同时看三样东西：方法签名多了什么参数、挂起时哪些状态被保存、恢复由谁驱动。把这三件事说清楚，调度器、取消与异常传播就都能推导出来，而不是背结论。很多人能背出「挂起不阻塞线程」，却说不清挂起时线程去了哪、又是谁把它唤醒。",
      },
      { type: "h", text: "CPS 变换与状态机" },
      {
        type: "p",
        text: "编译器把 suspend fun load(id: String): User 改写成 load(id: String, cont: Continuation<User>): Any?。返回值是 Any?，因为它要么是真正的结果，要么是单例标记 COROUTINE_SUSPENDED。函数体被重写成继承 ContinuationImpl 的状态机：label 记录执行到第几个挂起点，跨越挂起点存活的局部变量被提升为字段，completion 指向调用者的续体。挂起时保存 label、把中间结果留在字段里、返回 COROUTINE_SUSPENDED；恢复时由续体再次调用 invokeSuspend，switch 跳到对应 label 继续执行。状态机字段的数量直接决定对象大小，把大对象捕获进协程会延长它的生命周期，这是协程版内存泄漏最常见的来源。反过来，同一个函数里的多个挂起点会被编进同一个状态机，而不是每个挂起点一个类，所以挂起点越多，状态机字段越多、类体积越大。这也解释了为什么在循环里反复调用 suspend 函数代价不低：每次迭代都会生成新的状态机，挂起频率本身就是成本。",
      },
      {
        type: "code",
        title: "状态机结构示意（非真实字节码）",
        language: "kotlin",
        code: `class LoadContinuation(
    private val id: String,
    val completion: Continuation<User>,
) : ContinuationImpl(completion) {
    var label = 0
    var result: Any? = null

    override fun invokeSuspend(result: Any?): Any? {
        this.result = result
        when (label) {
            0 -> {
                label = 1
                val user = api.fetch(id)          // 真正挂起时返回标记
                if (user == COROUTINE_SUSPENDED) return COROUTINE_SUSPENDED
                return user
            }
            1 -> return this.result as User        // 恢复：取回结果
        }
        return Unit
    }
}`,
      },
      {
        type: "p",
        text: "这套机制解释了三个常见现象。第一，每个含挂起点的 suspend 调用都会分配一个状态机对象，且它必须逃逸出方法，JVM 的逃逸分析帮不上忙；只有尾调用形态和 inline 场景能省掉这一层。第二，suspend 不能省——它改变的是调用约定，Java 侧根本看不到这个方法签名。第三，在 suspend 函数里调用阻塞 API 依然是灾难：状态机只在挂起点让出线程，阻塞期间线程被占住，调度器无法把线程还给别人，池子很快被打满。调试模式下编译器还会注入 DebugMetadata 保存局部变量名，让调试器能显示变量，代价是类变大、编译变慢，release 构建会去掉它。还有一处细节：接口里的 suspend 函数会生成 $suspendImpl 静态桥接，反射或 AOP 框架需要识别这类合成方法，否则会误判方法数量与签名；suspend 函数引用也不能赋给普通函数类型，因为两者的调用约定不兼容。这些成本在高频路径上可以用分配采样直接观察到：一次看着很轻的 suspend 调用，背后是一次对象分配加一条续体链的建立。还有一个跨语言细节：suspend 方法不能作为普通方法被 Java 调用，除非显式传 Continuation，所以共享库对外要么全 Kotlin，要么在边界包一层回调式接口。",
      },
      {
        type: "table",
        headers: ["调度器", "定位", "线程模型", "典型误用"],
        rows: [
          ["Default", "CPU 密集计算", "共享线程池，并行度为核数（至少 2）", "在里面做阻塞 IO，占满计算线程"],
          ["IO", "阻塞式 IO", "按需扩容，上限约 64 线程（或核数）", "当成万能池，把计算任务也丢进来"],
          ["Main", "UI 线程", "Android 主线程 / Darwin 主队列", "在主线程等待挂起结果，形成死锁"],
          ["Unconfined", "立即执行", "不切线程，在恢复者线程上继续", "用于生产逻辑，导致上下文不可预测"],
          ["limitedParallelism", "限流视图", "复用底层线程，不新建池", "误以为它能隔离资源或降低线程数"],
        ],
      },
      { type: "h", text: "取消是协作式的" },
      {
        type: "p",
        text: "Job.cancel 把状态置为 cancelling 并向下取消子协程，但它不会中断正在执行的代码。只有挂起点和显式检查会响应：suspendCancellableCoroutine 在取消时回调 invokeOnCancellation，isActive 与 ensureActive 提供手动检查点。CPU 密集循环、Thread.sleep、阻塞 IO 都不会被打断，所以长循环里必须自己插入 ensureActive 或 yield。cancel 本身是异步的，要等任务真正结束得用 cancelAndJoin 或 join。withTimeout 的实现是启动一个负责计时的子协程，到点取消当前协程，抛出的 TimeoutCancellationException 是 CancellationException 的子类。取消的传播还是单向的：父取消会递归到所有子协程，子协程取消却不会影响父协程，除非它以异常结束。cancelAndJoin 同样会挂起，不能在 UI 线程上把它当成同步操作来写。取消还有一个容易被忽略的副作用：被取消的协程如果持有资源，必须保证 finally 里释放，否则取消越频繁，泄漏越快。",
      },
      {
        type: "code",
        title: "超时、重抛与不可取消的清理",
        language: "kotlin",
        code: `suspend fun fetchWithRetry(block: suspend () -> String): String =
    try {
        withTimeout(3_000) { block() }
    } catch (e: TimeoutCancellationException) {
        throw IOException("timeout", e)      // 转成领域异常
    } catch (e: CancellationException) {
        throw e                              // 必须重抛，否则父协程永远等不到结束
    } finally {
        withContext(NonCancellable) { metrics.flush() }   // 取消后仍要执行的清理
    }`,
      },
      {
        type: "p",
        text: "结构化并发给出四条保证：父协程等待所有子协程结束；失败向下传播取消、向上传播异常；取消不可被悄悄吞掉；作用域结束即无泄漏。coroutineScope 里任一子协程失败会取消其余兄弟并向上抛；supervisorScope 与 SupervisorJob 让兄弟之间互不影响，但失败仍要由自己的 CoroutineExceptionHandler 或调用方处理。async 的异常不立即抛，而是存进 Deferred，在 await 时抛出，所以给 async 配 handler 是无效的——handler 只对根协程生效。GlobalScope 之所以危险，正是因为它既不属于任何作用域，也无法被结构化取消。还要记住 SupervisorJob 只阻断兄弟之间的取消传播，根协程自身失败依然会走 handler。分层上更稳的做法是基础设施抛原始异常、仓库层转成 Result 或密封错误、UI 层只处理可展示类型，这样取消异常不会在转换中被误吞。另外，异常在协程之间的传播不是免费的：一次失败要取消整棵子树，子树很大时取消风暴本身就会造成卡顿，supervisorScope 在这里既是语义选择也是性能选择。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "Main.immediate 与 runBlocking 是两个极端",
        text: "Dispatchers.Main.immediate 在已经处于主线程时不重新派发，能省掉一帧延迟，但要求调用点确实在主线程。runBlocking 则相反，它阻塞当前线程等待协程结束，在 Android 主线程上会直接卡死或 ANR，只适合测试与进程入口桥接。",
      },
      {
        type: "p",
        text: "把这些拼起来就是一套默认纪律：所有挂起入口都从受控作用域启动；跨层只暴露 suspend 函数或 Flow，不暴露 Job；清理逻辑一律 NonCancellable；超时与重试放在边界层而不是每层都加；异常在领域层转换成密封类型，基础设施层保留原始堆栈。做到这些，协程的「取消」才真的等于「停止工作」，而不是「停止等待」。把调度器选择收敛到一个地方（例如所有 IO 都走注入的 dispatcher），测试时换成 TestDispatcher 就能避免真实等待；另一个常被忽视的纪律是不要在 suspend 函数里依赖 ThreadLocal，切线程后它不会跟着走，请求级数据应该通过 CoroutineContext 传递。作用域还应该显式声明超时：用 withTimeout 包住整个页面加载，比给每个请求单独设超时更容易保证总时长可控。还有一点：Dispatchers.IO 的线程上限不代表可以无限并发，真正的限流要放在业务层，用信号量或 limitedParallelism 控制在途请求数。另一个常被忽略的成本是上下文切换本身：每次 withContext 都要在新调度器上排队，高频小任务上比合并成一次调用更慢。",
      },
      {
        type: "p",
        text: "排错时先分清两类问题。协程泄漏的表现是页面销毁后仍在跑、Job 数量随时间增长，排查手段是给每个作用域命名（CoroutineName）并在退出时断言 isActive 为 false，同时用 DebugProbes 打印活跃协程快照。线程饥饿的表现是延迟整体上升而 CPU 不高，通常是有人在 Default 里做了阻塞调用，或者 withContext(IO) 嵌套过多导致线程数暴涨。还有一种隐蔽情况：catch (Throwable) 把 OutOfMemoryError 也吞了，表面看是请求没返回，实际进程已经在崩溃边缘。第三种症状是「假死」：所有协程都在等一个永远不会完成的 Deferred，CPU 与线程都空闲，最后只有超时能救。定位工具之外还要看线程 dump：大量线程停在同一个阻塞调用上时，问题在调度器选择而不是协程本身。最后，协程问题的复现成本很高，能在单测里用 TestDispatcher 复现的场景，不要留到线上去猜。",
      },
      {
        type: "list",
        items: [
          "在 finally 里直接调用挂起函数：取消状态下立即失败，必须包 NonCancellable",
          "用 catch (Exception) 包裹业务代码：吞掉 CancellationException，父协程永远等不到结束",
          "把 Job 存进单例或全局变量：作用域泄漏，页面销毁后仍在跑",
          "在 Dispatchers.Default 里做阻塞 IO：线程池被占满，CPU 任务排队",
          "给 async 配 CoroutineExceptionHandler：不会生效，异常在 await 时才抛出",
        ],
      },
    ],
    interview: [
      {
        q: "suspend 函数编译后长什么样？挂起时保存了什么？",
        a: "它多了一个 Continuation 参数，返回类型变成 Object，用单例 COROUTINE_SUSPENDED 表示「已挂起」。函数体被改写成继承 ContinuationImpl 的状态机，label 记录执行位置，跨挂起点存活的局部变量被提升为字段，completion 指向调用者续体。挂起时保存 label 与中间结果后直接返回标记，控制权交还给调用者；恢复时续体再次进入 invokeSuspend，按 label 跳转继续执行。代价是每次调用分配一个状态机对象，且它必须逃逸出方法，逃逸分析优化不掉。",
        level: "高频",
      },
      {
        q: "协程取消为什么可能不生效？",
        a: "因为取消是协作式的，只有挂起点或显式检查会响应。纯计算循环、Thread.sleep、阻塞 IO 都不会被中断，cancel 只是把 Job 状态置为 cancelling 并通知子协程。正确写法是在长循环里插入 ensureActive 或 yield，把阻塞调用包在 withContext(IO) 里并选用可中断的 API。另一个常见原因是 catch (Exception) 把 CancellationException 吞掉了，父协程收不到取消完成的信号，表现为「取消失败」。",
        level: "高频",
      },
      {
        q: "CoroutineExceptionHandler 为什么对 async 无效？",
        a: "因为 async 的语义是把异常保存在 Deferred 里，延迟到 await 时抛给调用方，这是它和 launch 的核心区别。handler 只在异常未被任何调用方捕获、需要交给根协程处理时才被调用，所以 async 的异常走的是「返回值」通道而不是「未捕获异常」通道。如果确实希望 async 的失败立刻按 launch 的方式处理，要么用 supervisorScope 加显式 await，要么改用 launch 并在内部处理结果。这也提醒一点：只启动不 await 的 async 是泄漏与静默失败的源头。",
        level: "进阶",
      },
      {
        q: "withContext 和 launch 的区别是什么？什么场景会选错？",
        a: "withContext 是挂起调用，串行地切换上下文并返回结果，异常直接抛给调用者，它创建的 DispatchedCoroutine 会在结束时把结果写回；launch 是并发地启动一个新协程，返回 Job，异常走未捕获通道。常见选错是用 launch 包住一段需要返回值的 IO 逻辑，然后靠回调或共享变量取结果，既丢了顺序也丢了异常。另一个选错是在 withContext 里启动子协程却不等待，导致作用域结束时任务被取消。判断标准很简单：需要结果就用 withContext，需要并发就用 launch 或 async。",
        level: "进阶",
      },
      {
        q: "设计一个页面级作用域：退出即取消、异常可归因、清理不丢。",
        a: "在 ViewModel 或 presenter 里创建 SupervisorJob 加 Dispatchers.Main.immediate 的作用域，让单个子协程失败不牵连其他模块，同时给作用域挂 CoroutineName 便于排错。onCleared 或页面销毁时调用 cancel，并在测试中断言没有活跃子协程。异常归因靠两层：基础设施层保留原始异常与堆栈，领域层用密封类型表达可展示的错误，最外层统一上报并带上页面与请求标识。清理逻辑放在 finally 并用 NonCancellable 包裹，保证取消路径也能完成资源释放。最后给作用域设一个超时上限，避免某个网络请求永久挂起拖住整个页面。",
        level: "系统",
      },
      {
        q: "线上出现协程泄漏和线程饥饿，你怎么定位？",
        a: "先区分症状：泄漏表现为内存与 Job 数量持续增长、页面退出后仍有日志；饥饿表现为延迟整体抬升、CPU 利用率不高但队列堆积。泄漏的定位手段是 DebugProbes 抓活跃协程快照并打印堆栈，配合 CoroutineName 找到创建点，重点查 GlobalScope、未取消的 launch、以及 finally 里遗漏的清理。饥饿则要统计各调度器的线程数与排队任务，检查是否有人在 Default 里做阻塞调用，或者 withContext(IO) 层层嵌套。修复通常不是加线程，而是把阻塞点移到正确的调度器、加限流，并用超时兜底。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一个 suspend 函数内部执行 while (true) { cpuHeavy() }，调用方 cancel() 后会发生什么？",
        options: ["立即抛 CancellationException", "循环继续直到自然结束", "下一个挂起点抛异常", "编译期报错"],
        answer: 1,
        explanation: "循环里既没有挂起点也没有 isActive 检查，取消只是把 Job 置为 cancelling；必须显式插入 ensureActive 或 yield 才能响应。",
      },
      {
        q: "在 coroutineScope 内用 async 启动的子协程抛异常且从未 await，会怎样？",
        options: ["异常被忽略", "立即崩溃", "coroutineScope 取消其余子协程并抛出该异常", "只在 GC 时报告"],
        answer: 2,
        explanation: "async 把异常存进 Deferred，但它仍是 coroutineScope 的子节点，失败会取消作用域并向上传播；不 await 不会让异常消失。",
      },
      {
        q: "withContext(Dispatchers.IO) 相比 launch(Dispatchers.IO) 的关键差别是？",
        options: ["withContext 挂起当前协程并返回结果", "launch 会阻塞当前线程", "withContext 不能被取消", "两者完全等价"],
        answer: 0,
        explanation: "withContext 是串行的挂起调用，切换上下文、等待结果并把异常抛给调用者；launch 并发启动新协程并返回 Job，异常走未捕获通道。",
      },
    ],
  },
  {
    id: "kmp-architecture",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "KMP 工程架构：expect/actual、源集与构建契约",
    subtitle: "共享代码的边界不是语言问题，而是编译单元、依赖与发布节奏的问题。",
    minutes: 44,
    difficulty: 3,
    tags: ["expect-actual", "source-sets", "gradle", "di", "version-catalog"],
    keyPoints: [
      "每个 target 独立编译 commonMain 加自己的源集，expect/actual 在编译期逐 target 解析",
      "expect 只能约束签名不能带实现，actual 可以是 typealias，但要满足构造器与可见性匹配",
      "层级模板自动生成 appleMain、iosMain 等中间源集，dependsOn 关系决定 API 可见性",
      "Native 上没有反射可用，DI 要么编译期生成，要么手写容器",
      "version catalog 加 convention plugin 是锁住 Kotlin/AGP/Compose 版本矩阵的唯一可维护方式",
    ],
    sections: [
      {
        type: "p",
        text: "KMP 的复杂度不在语言，而在编译单元。每个 target 都会把 commonMain 和自己的源集拼成一次独立编译，expect/actual 就在这一次编译里被解析成具体实现。想清楚「哪段代码被编译进哪个产物、哪个依赖出现在哪条 classpath 上」，绝大多数构建报错和依赖冲突都能自己解释，而不用靠试。实际项目里最常见的失败也不是「KMP 不支持某功能」，而是「依赖只有 JVM 版本」或「某段代码在 common 里悄悄引用了平台 API」，所以架构设计的第一步是做依赖盘点，而不是先画模块图。",
      },
      { type: "h", text: "expect/actual 是编译期契约" },
      {
        type: "p",
        text: "expect 只声明签名，不带实现；actual 必须逐字匹配可见性、参数类型、可空性与返回类型。actual 可以是 typealias，这时被指向的类型必须提供一致的构造器与成员，这也是复用平台类型最省事的方式：JDK 的原子类、Foundation 的日期类型都可以直接别名过去。expect class 的构造器要在 actual 侧用 actual constructor 显式声明，不能只靠主构造器推导。签名一旦漂移，报错往往出现在 iOS 编译期或链接期而不是 IDE 里，所以 expect/actual 最好成对出现在同一次提交中。可见性上还有一条硬规则：internal 的 expect 只能配 internal 的 actual，public 的 expect 不能有 internal 的 actual，拆分模块时最容易被这条卡住。",
      },
      {
        type: "code",
        title: "expect 声明与两种 actual 形态",
        language: "kotlin",
        code: `// commonMain
expect class AtomicLong(initial: Long) {
    fun get(): Long
    fun incrementAndGet(): Long
}

// jvmMain：签名完全匹配，直接复用 JDK 实现
actual typealias AtomicLong = java.util.concurrent.atomic.AtomicLong

// iosMain：手写实现
actual class AtomicLong actual constructor(initial: Long) {
    private val box = atomic(initial)
    actual fun get(): Long = box.value
    actual fun incrementAndGet(): Long = box.incrementAndGet()
}`,
      },
      {
        type: "p",
        text: "几处硬限制值得记住：expect 声明不能有函数体，需要共享行为就抽成普通函数或委托；expect enum 不支持，跨端枚举要么定义在 common 里，要么用密封类加映射；expect 类的成员不能带默认实现，Kotlin 不会为它生成桥接；actual 的类型不能比 expect 更窄，也不能把返回类型改成平台特有的子类型。另一个隐蔽的坑是异常声明：JVM 的受检异常在 Native 上不存在，expect 函数如果声明 throws，actual 侧的行为差异只能靠文档约束，编译器帮不上忙。还有一条容易低估的约束：expect/actual 是一对一的，一个 expect 在每个 target 都恰好需要一个 actual，不存在「Android 有、iOS 复用 JVM 实现」的结构；需要复用实现时，把逻辑抽到 common 的普通函数，让各平台的 actual 只做薄薄一层适配。还有一个跨模块细节：库作者改了 expect 的签名，所有下游模块必须一起升级，因为 actual 的匹配是在使用方编译期检查的，这让 expect 声明实质上成为公共 ABI 的一部分。另外 expect 与 actual 必须处在对应的源集层级里，expect 在 commonMain、actual 在 jvmMain 才是合法的；把 actual 写进 commonMain 会被判定为重复声明。",
      },
      {
        type: "table",
        headers: ["源集", "参与哪些 target 的编译", "可用 API", "典型内容"],
        rows: [
          ["commonMain", "全部 target", "stdlib 与显式声明的公共库", "领域模型、用例、接口定义"],
          ["commonTest", "全部 target 的测试编译", "kotlin.test、协程测试库", "共享逻辑的单元测试"],
          ["androidMain", "仅 Android", "Android SDK、Java 标准库", "Context 相关实现、权限、通知"],
          ["iosMain / appleMain", "仅 Apple 平台", "Foundation、UIKit、Darwin 库", "NSUserDefaults、钥匙串、主队列"],
          ["nativeMain", "所有 Kotlin/Native target", "POSIX、cinterop 产物", "内存与线程相关的公共封装"],
        ],
      },
      { type: "h", text: "共享模块、DI 与版本矩阵" },
      {
        type: "p",
        text: "共享模块同时是 Android library 与 iOS framework 的生产者：Android 侧产出 aar，iOS 侧产出 framework 或 XCFramework，baseName 决定 ObjC 前缀与 Swift 侧的模块名。isStatic = true 能减少启动时的动态链接开销、让链接器裁掉未用符号，但每个宿主都会重复链接一份；动态 framework 在多个扩展共享时更省体积，代价是 dyld 在启动时的工作量。给 Xcode 集成时用 embedAndSignAppleFrameworkForXcode 脚本阶段，而不是手动拷 framework，否则签名与架构切片迟早出错。符号可见性也要管：默认所有 public 声明都会导出到 ObjC 头文件，内部 API 应标 internal，否则头文件膨胀、Swift 自动补全里全是噪音；Release 构建开 strip 与 LTO，Debug 保留符号用于崩溃定位。framework 还要按架构切片：模拟器用 iosSimulatorArm64，真机用 iosArm64，XCFramework 把这些切片打成一个包，否则上架时会被拒。命名冲突也要提前处理：两个 Kotlin 类同名时会被框架前缀区分，但 Swift 侧的模块名与类名组合仍可能撞车，必要时用 @ObjCName 显式指定导出名。还有一点：framework 的模块名会出现在 Swift 的 import 语句里，改名等于破坏下游所有 import，发版之后就不要动。",
      },
      {
        type: "code",
        title: "共享模块的构建骨架",
        language: "kotlin",
        code: `kotlin {
    androidTarget {
        compilerOptions { jvmTarget.set(JvmTarget.JVM_17) }
    }
    iosArm64()
    iosSimulatorArm64()
    listOf(iosArm64(), iosSimulatorArm64()).forEach { target ->
        target.binaries.framework {
            baseName = "Shared"
            isStatic = true
        }
    }
    sourceSets {
        commonMain.dependencies {
            implementation(libs.ktor.client.core)
            implementation(libs.kotlinx.serialization.json)
        }
        commonTest.dependencies { implementation(kotlin("test")) }
    }
}`,
      },
      {
        type: "p",
        text: "DI 在 Kotlin/Native 上没有反射可用，依赖运行期反射的容器（Hilt、Dagger 的反射路径）无法跨端，这也是「为什么不能直接用 Hilt」的标准答案。Koin 用显式 DSL，可以在 Native 上跑，代价是缺绑定从编译期推到运行期，第一次解析时才炸。kotlin-inject 基于 KSP 生成代码，能在编译期发现缺失绑定，更适合大型共享模块，代价是构建变慢、对 KSP 版本敏感。无论哪种，共享模块都应该暴露「组装好的依赖图入口」，由平台壳层注入平台实现，而不是让平台侧自己 new 一堆对象。初始化顺序也要固定：Koin 的 startKoin 必须在任何解析之前完成，iOS 放在 AppDelegate 或 SwiftUI 的 init，Android 放在 Application.onCreate，两边都要有「重复初始化直接抛错」的保护，否则测试之间会互相污染。选择容器时还要权衡测试成本：手写容器能在测试里直接替换任意依赖，Koin 靠 module 覆盖，kotlin-inject 需要重新生成组件，复杂度递增但类型安全也递增。如果团队规模不大，我会先推荐手写容器：没有额外依赖、错误在编译期暴露、测试替换最直接；等模块数量超过二三十个，再考虑引入框架。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "版本矩阵是隐形技术债",
        text: "Kotlin、AGP、Compose Multiplatform、Xcode、Gradle 五者相互约束。Kotlin 2.0 之后 Compose 编译器插件随 Kotlin 发布，版本错配的报错通常指向插件而不是具体 API；AGP 的 compileSdk 与 Gradle 版本也有硬性区间。把这些版本集中写进 libs.versions.toml 并用 convention plugin 固化，是唯一能长期维护的方式。经验法则是升级顺序固定为「共享模块 → 依赖库 → App」，每一步保留一个可回滚的 tag，不要试图一次性对齐所有工程。",
      },
      {
        type: "p",
        text: "测试必须在每个 target 上都跑。commonTest 里的 kotlin.test 断言会被编到各平台，协程用 runTest 配虚拟时间避免真实等待，HTTP 用 Ktor 的 MockEngine，SQLDelight 在 JVM 上用内存驱动、在 iOS 上用临时文件。只跑 jvmTest 是最常见的自欺：Native 的线程与内存差异恰恰只在 iosTest 里暴露。MockK 只能在 JVM 用，跨端要面向接口写 fake，或用 KSP 方案在编译期生成 mock；Turbine 对 Flow 的断言在 KMP 上同样可用，是测试状态流最省事的工具。还有一个盲区是主线程调度器：commonTest 里没有 Main，涉及 viewModelScope 的代码一跑就抛「Main dispatcher had failed to initialize」，必须用 Dispatchers.setMain 注入测试调度器，这类失败在 CI 上很常见却常被误判成依赖缺失。断言的粒度也要注意：共享层测试应该验证行为而不是实现，否则平台差异会被 mock 掩盖，测试全绿但线上照崩。契约测试是折中：同一份用例跑在 fake 与真实实现上，保证接口语义在各平台一致。测试数据也要共享：把 fixtures 放在 commonTest 里，各平台测试复用同一份样本，能显著减少「Android 过了 iOS 没过」这类问题。如果某个平台的行为差异无法消除，就把它写进测试名，让差异可见，而不是用条件跳过把它静音。",
      },
      {
        type: "p",
        text: "从现有 Android 项目迁移到 KMP，安全的顺序是：先把纯 Kotlin 的领域模型与校验逻辑抽成一个 jvm-only 模块，确认没有 Android 依赖；再把它改成 multiplatform 但只保留 jvm target；然后加 iOS target 并为每个 expect 补 actual；最后才把网络与存储搬进来。每一步都要保证现有 App 可发布，出问题时能退回上一步。反过来一次性搬空，通常会得到一个既不能发版、也说不清哪层坏了的中间态，而回滚成本比一开始就分步做高得多。迁移中最容易被低估的是回调式 API：平台侧的回调要转成 suspend 或 Flow，转换层是 bug 高发区，值得单独写测试覆盖。迁移完成后还要做一次反向验证：把共享模块的 public API 从平台侧全部调用一遍，确认没有「只在测试里用过」的接口。",
      },
      {
        type: "list",
        items: [
          "expect 与 actual 签名不一致：IDE 不报错，iOS 链接期才失败",
          "commonMain 里误用 java.time 或 android.*：只有 jvm target 通过，其他 target 编译失败",
          "共享 framework 与宿主 App 的 Kotlin 版本不一致：Swift 侧报 incompatible version of Kotlin",
          "jvmToolchain 与 Android 的 compileOptions 版本不一致：运行期直接抛 NoSuchMethodError",
          "只在 jvmTest 验证并发逻辑：Native 上的行为从未被覆盖",
          "framework 只导出 release 切片：Debug 与 Release 行为不一致，问题在真机上才暴露",
        ],
      },
    ],
    interview: [
      {
        q: "expect/actual 和「接口 + 平台实现」该怎么选？",
        a: "expect/actual 适合「每个平台都必须有、且签名一致」的能力，比如时钟、UUID、日志、文件路径，它的优势是调用点不需要注入，编译器强制所有 target 提供实现。接口加平台实现适合「有多个实现或需要替换」的业务能力，因为可以在测试里注入 fake，也能在不改 common 的情况下新增实现。我的默认选择是后者，只有在一眼能看出「这就是平台原语」时才用 expect/actual。混用的代价是抽象层次不一致，新人很难判断某段代码为什么有两种写法。",
        level: "高频",
      },
      {
        q: "给项目新增一个 iOS target，需要动哪些地方？",
        a: "构建脚本里声明 iosArm64 与 iosSimulatorArm64，配置 framework 的 baseName 与是否静态，把新的源集接入层级模板，并确认所有第三方依赖都有对应 artifact。Xcode 侧要加一个 Run Script 阶段执行 embedAndSignAppleFrameworkForXcode，或者在打包流程里生成 XCFramework。然后检查 commonMain 是否有仅在 JVM 成立、之前被 android target 掩盖的引用。最后在 CI 上加 macOS 的 iOS 编译与模拟器测试任务，否则这个 target 会长期处于「能编但不验证」的状态。",
        level: "高频",
      },
      {
        q: "为什么 Native 上不能用 Hilt？替代方案是什么？",
        a: "Hilt 与 Dagger 的代码生成依赖 JVM 注解处理器，运行时依赖反射与类加载，这两样在 Kotlin/Native 上都不存在：没有 java.lang.reflect，也没有 JVM 的注解处理链路。可行方案有两类：Koin 这种用显式 DSL 注册、运行时解析的容器，它在 Native 上能跑，但错误推迟到运行期；kotlin-inject 这种用 KSP 生成构造代码的方案，编译期就能报缺失绑定，更适合大型项目。另一条路是完全手写容器：共享模块暴露一个工厂，平台壳层把平台实现传进来，代码量不大但边界最清楚，很多团队最后都回到这个方案。",
        level: "进阶",
      },
      {
        q: "共享模块升级 Kotlin 版本，如何不阻塞两个 App 的发版？",
        a: "核心是让共享模块的 ABI 与 Kotlin 版本解耦到「可并存的窗口期」。做法是共享模块按语义化版本发布，先在 CI 里同时用两个 App 当前使用的 Kotlin 版本各编译一次，确认都通过；如果新版本需要破坏性变更，就走弃用周期而不是直接改。发布产物用 XCFramework 固定，宿主 App 只升级依赖版本，不跟 Kotlin 编译器版本绑定。iOS 侧必须注意 framework 的 metadata 版本兼容窗口，跨大版本升级要留出至少一个发版周期。最后把「哪个 App 在哪个 Kotlin 版本」记录进版本矩阵文档，否则半年后没人说得清。",
        level: "进阶",
      },
      {
        q: "设计一个能被 Android、iOS、Desktop 同时消费的共享模块结构。",
        a: "按「稳定度」分模块而不是按技术分层：core 放纯 Kotlin 的模型与工具，无第三方依赖；data 放网络、存储与仓库实现，依赖 core；feature 模块按业务域切，暴露用例接口；app 壳层负责组装与 UI。所有平台相关能力在 core 里定义接口，由壳层注入实现，只有真正的原语才用 expect/actual。构建上统一用 convention plugin 注入 Kotlin 版本、编译选项与测试依赖，版本写在 catalog 里。发布上每个模块独立版本号，用 api dump 锁住公共签名，避免内部类型泄漏出去。",
        level: "系统",
      },
      {
        q: "commonTest 覆盖不到什么？你怎么补？",
        a: "覆盖不到的主要是平台运行时差异：Native 的线程模型与内存回收、iOS 的后台挂起与主队列约束、Android 的进程重建与 Doze、以及各平台文件系统的大小写与路径语义。补充手段分三层：在每个 target 的测试源集里写平台专属测试，尤其是 iosTest 里的并发与生命周期用例；用契约测试保证同一接口在各平台行为一致，比如同一组仓库测试跑在内存实现与真实实现上；再用端到端脚本在真机或模拟器上跑关键路径。最后把「哪些行为只在某平台成立」写进模块文档，而不是靠记忆。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "commonMain 中的 expect class 在某个 target 没有提供 actual，会在什么时候失败？",
        options: ["IDE 立即标红", "该 target 编译时报错", "运行时抛异常", "永远不会失败"],
        answer: 1,
        explanation: "expect 只在编译对应 target 时被解析，缺失 actual 会在该 target 的编译阶段报错；如果这个 target 从未参与构建，问题会一直潜伏。",
      },
      {
        q: "以下哪种 actual 写法是合法的？",
        options: ["actual 函数返回比 expect 更窄的子类型", "actual typealias 指向签名匹配的平台类型", "actual 类省略 expect 中声明的构造器", "expect 函数带默认实现，actual 只写声明"],
        answer: 1,
        explanation: "typealias 是官方支持的 actual 形态，前提是被指向的类型提供一致的构造器与成员；其余三种都违反签名匹配或 expect 不能有实现的规则。",
      },
      {
        q: "把共享逻辑放在 commonMain 后，Android 编译通过但 iOS 失败，最可能的原因是？",
        options: ["iOS 不支持协程", "commonMain 间接引用了 JVM 专有 API", "framework 没有设置 isStatic", "Xcode 版本过低"],
        answer: 1,
        explanation: "commonMain 只能使用所有 target 都支持的 API；一旦引用了 java.* 之类只在 JVM 存在的类型，只有 Android 编译能通过，iOS 编译会暴露问题。",
      },
    ],
  },
  {
    id: "kmp-memory-interop",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "Kotlin/Native 内存与互操作：从冻结模型到 Swift 边界",
    subtitle: "旧内存模型的坑已经进博物馆，但它留下的约束仍在塑造今天的 API 形状。",
    minutes: 43,
    difficulty: 3,
    tags: ["kotlin-native", "memory-model", "swift-interop", "cinterop", "arc"],
    keyPoints: [
      "新内存模型下对象可自由跨线程，代价是数据竞争重新由开发者负责",
      "旧模型的 freeze 是传递性的，AtomicReference 只能存冻结对象，Worker 靠所有权转移通信",
      "Kotlin 到 Swift 只经过 Objective-C 头文件，泛型擦除、默认参数、sealed 语义都会丢失",
      "cinterop 用 .def 描述 C 头文件并生成 klib，C 内存必须用 Arena 或手动释放",
      "跨边界生命周期由两套内存管理交汇决定，循环引用不会被任何一方回收",
    ],
    sections: [
      {
        type: "p",
        text: "Kotlin/Native 的内存模型在 1.7.20 换过一次，1.9.20 移除了旧实现。今天写新代码不需要 freeze，但你需要知道旧模型为什么存在、它留下了哪些 API 形状，以及新模型把哪些责任还给了开发者。面试里问「Kotlin/Native 怎么处理多线程」，真正想听的是「共享可变状态怎么保证正确」，而不是背一句「新内存模型没有冻结」。",
      },
      { type: "h", text: "旧模型：冻结与所有权转移" },
      {
        type: "p",
        text: "旧模型的核心规则是可变状态不能跨线程。对象要么被冻结——freeze 是传递性的，连同所有可达对象一起变成不可变，要么通过 Worker 的 transfer 把所有权整体交出去，交出方之后不能再访问。AtomicReference 只能保存冻结对象，全局变量必须标 @ThreadLocal 或 @SharedImmutable。违反规则的报错是 InvalidMutabilityException 与 FreezingException，两者都只在运行时出现，堆栈指向的往往是某个无关的 getter，定位成本极高。ensureNeverFrozen 是当时的排错工具：先把对象标记为永不冻结，之后任何试图冻结它的路径都会立刻抛异常，从而把问题钉在真正的调用点。Worker 之间传递对象时用 TransferMode 控制所有权：TAKE 表示交出后原线程不能再碰，UNSAFE 则完全跳过检查，后者只应该在性能敏感的底层代码里出现，因为一旦用错就是静默的数据错乱。还有一个历史细节：旧模型下 Worker 的创建与销毁都有成本，很多团队维护了 Worker 池，这套代码在新模型下基本可以删掉，但删除前要确认没有依赖「每线程一份状态」的隐式假设。",
      },
      {
        type: "code",
        title: "旧模型写法（仅历史上有意义）",
        language: "kotlin",
        code: `// 仅适用于 Kotlin 1.9.0 之前的旧内存模型
fun legacyShare() {
    val state = mutableListOf("a", "b")
    state.freeze()                    // 传递性冻结，元素也一起冻结
    // state.add("c")                 // InvalidMutabilityException

    val ref = AtomicReference(state)  // 旧模型下只能放冻结对象
    ensureNeverFrozen(state)          // 之后的 freeze 会抛 FreezingException
}`,
      },
      {
        type: "p",
        text: "这套设计的代价是「想共享就得复制或冻结」，与 JVM 的共享可变内存直觉正面冲突。大量库为了同时兼容两种模型写了两套实现，这也是 KMP 生态在 2021 年前后推进缓慢的原因之一。新模型取消了冻结，任意对象都可以跨线程访问，代价是数据竞争重新变成开发者的问题：和 JVM 一样，非同步的并发写是未定义行为，不会有人替你抛异常。原子类型不再受限，@ThreadLocal 仍然表示「每个线程一份」，@SharedImmutable 被废弃。Worker 还在，但不再是跨线程通信的唯一手段，协程可以直接 withContext 切到别的线程并返回值。代价是排错方式变了：以前冻结会在越界的第一时间抛异常，现在同样的越界可能表现为一个偶尔错乱的字段，只有在高并发压测或线上才暴露。所以新模型的工程实践里，atomicfu 与 Mutex 不是可选优化，而是共享状态的默认写法。这也是 interview 里区分「读过文档」和「真写过 Native」的分水岭：前者说没有冻结了，后者会说共享状态要自己保证可见性与原子性。另一个变化是 GC 时机的不可预测性：新模型下回收可能发生在任意分配点，依赖 finalizer 或析构时机释放资源在 Native 上同样不可靠，必须显式管理。",
      },
      {
        type: "table",
        headers: ["维度", "旧模型", "新模型"],
        rows: [
          ["跨线程共享对象", "必须先 freeze 或 transfer", "直接共享，无运行时限制"],
          ["可变性", "冻结后不可变，违反即抛异常", "可变，竞争是未定义行为"],
          ["原子类型", "只能持有冻结对象", "任意引用，无限制"],
          ["GC 策略", "引用计数加循环收集器", "tracing GC，默认并行标记压缩"],
          ["典型异常", "InvalidMutabilityException", "无专属异常，表现为数据错乱或崩溃"],
        ],
      },
      { type: "h", text: "互操作只经过 Objective-C" },
      {
        type: "p",
        text: "Kotlin 到 Swift 没有直接通道，中间永远是 Objective-C。这决定了所有语义损失：泛型被擦除成 id，sealed 在 Swift 侧不是 sealed，默认参数不导出，data class 的 copy 之类成员会以奇怪的名字出现，suspend 函数被改写成带 completionHandler 的回调，异常要标 @Throws 才能变成 NSError。命名上，框架 baseName 会作为前缀加到每个导出的类上，所以 SharedUserRepository 在 Swift 里就是这么长。理解这一点，就不会指望「Kotlin 写完 Swift 直接当原生 API 用」，而是会主动为 Swift 侧设计一层薄封装。容器类型也会变味：List 变成 NSArray、Map 变成 NSDictionary，Swift 侧拿到的不是泛型集合，取值要自己做类型转换；Kotlin 的枚举导出成类而不是 Swift enum，switch 无法穷尽。类型映射的细节也要记：Kotlin 的 Long 对应 int64_t、Boolean 对应 BOOL、Unit 返回在 ObjC 里是 void，写 Swift facade 时这些都要显式转换而不是靠隐式桥接。",
      },
      {
        type: "code",
        title: "生成的头文件与 Swift 调用",
        language: "swift",
        code: `// Shared.h（Kotlin 生成，节选）
@interface SharedUserRepository : SharedBase
- (void)loadId:(long long)id
    completionHandler:(void (^)(SharedUser * _Nullable, NSError * _Nullable))completionHandler;
@end

// Swift 侧：回调线程不保证是主线程
let repo = UserRepository()
repo.load(id: 42) { user, error in
    guard let user else { return }
    DispatchQueue.main.async { self.render(user) }
}`,
      },
      {
        type: "p",
        text: "cinterop 处理 C 库：.def 文件声明头文件与链接参数，编译产出 klib，Kotlin 侧通过 CPointer、CValue 与 memScoped 访问。C 内存不归 GC 管，必须显式释放或用 Arena 批量回收；把 C 指针存进长生命周期对象是典型泄漏源，而 usePinned 固定 Kotlin 对象地址时忘了释放，会让 GC 无法移动该对象。顶层函数、结构体、枚举都能映射，宏、位域、可变参数函数基本不可用，通常要写一层 C wrapper 把复杂签名收敛成朴素函数。链接方式也要提前定：静态库要把 .a 与头文件一起打进 klib，动态库则要处理运行时查找路径；iOS 上还要考虑 bitcode 与架构切片的兼容性，这些在做 PoC 时不会暴露，集成进主工程才会集中爆发。如果 C 库本身有全局状态，还要确认多线程调用是否安全：cinterop 不做任何同步，头文件没写线程安全的库一律当作不安全处理。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要在 iOS 主线程上做重活",
        text: "Kotlin/Native 的 Dispatchers.Main 就是主队列，阻塞它会触发 watchdog 终止，崩溃日志里的终止原因是 0x8badf00d，看不到任何 Kotlin 栈。重计算必须在 Default 上做，结果再切回 Main 更新 UI。",
      },
      {
        type: "p",
        text: "生命周期是另一处交汇点：Kotlin 对象被 ObjC 强引用、ObjC 对象又被 Kotlin 强引用时，两套内存管理谁都不会主动打破循环，泄漏就这么产生。典型场景是 Kotlin 侧注册了回调闭包、闭包里捕获 Swift 的 self，而 self 又持有那个 Kotlin 对象。排查靠 Xcode 的 Memory Graph 与 Kotlin 侧的弱引用工具，设计上则应让回调可注销、让长生命周期对象持有弱引用。Swift 侧的闭包捕获尤其危险，因为捕获列表写不写 weak 在编译期没有任何提示，只会在 Instruments 的泄漏模板里体现。",
      },
      {
        type: "p",
        text: "从旧模型迁移到新模型，最危险的不是编译错误而是「以前靠冻结保证的线程安全，现在没人保证了」。迁移步骤应该是：全量搜索 freeze、isFrozen、@SharedImmutable，逐个删除或替换；把依赖冻结语义的全局缓存改成 Mutex 或 atomicfu；给跨线程共享的状态补上同步原语；最后在真实并发负载下跑一遍竞态检测。只删 freeze 不改同步，等于把编译期约束换成了随机崩溃。迁移完成后建议保留一段时间的双跑对比：同一批请求在旧实现与新实现上各跑一遍，结果一致再切换，这比任何静态检查都可靠。体积与启动也是 Native 独有的账。Kotlin/Native 运行时加上标准库，Release 产物通常在数 MB 量级；静态 framework 能减少启动时的动态链接，但每个宿主都会重复链接；动态 framework 在多扩展共享时更省。分配器可以通过编译选项切换，切换前要用真实负载测，而不是只跑微基准，因为不同分配器在高并发小对象场景下的表现差异远大于顺序分配。这些数字最好在项目早期就建立基线，否则等到上架前才发现包体超标，可选项会少很多。启动时间上还有一个隐性成本：Kotlin/Native 运行时初始化与全局对象构造都在冷启动路径上，把重初始化逻辑挪到首次使用时能省下可观的毫秒数。如果体积仍然超标，最后的手段是拆分共享模块，把只在某个平台用到的依赖隔离出去，而不是靠裁剪符号这种治标手段。",
      },
      {
        type: "list",
        items: [
          "只删 freeze 不补同步：旧代码的线程安全假设被静默打破",
          "把 CPointer 存进单例：C 内存不受 GC 管理，泄漏且无告警",
          "在后台线程回调里直接更新 UI：iOS 上不会立刻崩，但会错乱或卡死",
          "Kotlin 与 ObjC 互相强引用：两侧都不回收，Memory Graph 里才看得到",
          "模拟器切片与真机切片混用：上架校验阶段才被拒",
        ],
      },
    ],
    interview: [
      {
        q: "Kotlin/Native 的旧内存模型为什么要求冻结？新模型怎么解决同一个问题？",
        a: "旧模型用「冻结 + 所有权转移」来在编译期和运行期共同保证没有数据竞争：对象一旦跨线程共享就必须不可变，或者整体转移给另一个 Worker。这套规则安全但代价大，与 JVM 的共享可变内存直觉冲突，库要写两套实现。新模型改为允许自由共享，把并发正确性的责任交还给开发者，用原子类型和锁来保证，GC 也从引用计数加循环收集器换成 tracing GC。本质上是从「语言强制安全」退到「工具提供能力」，灵活性和生态兼容性提升，但审查成本上升。",
        level: "高频",
      },
      {
        q: "Kotlin 的 suspend 函数导出到 Swift 是什么样子？异常怎么传？",
        a: "它会变成一个带 completionHandler 的 Objective-C 方法，回调参数是结果与 NSError 两个可选值。异常只有在 Kotlin 侧标了 @Throws 时才会被捕获并转成 NSError，否则就是未捕获异常，在 Swift 侧表现为崩溃而不是 throw。所以共享模块的公开 API 应该显式标注可能抛出的异常类型，并为 Swift 侧提供一个 Result 风格的封装，避免调用方被迫处理 NSError 的隐式解包。回调线程也不保证是主线程，UI 更新必须自己切回主队列。",
        level: "高频",
      },
      {
        q: "为什么说 Kotlin 与 Swift 的互操作「只是一层 ObjC」？这带来哪些限制？",
        a: "因为 Kotlin/Native 生成的是 Objective-C 头文件与实现，Swift 通过 Clang importer 消费它，中间没有 Swift 原生的桥接层。限制由此而来：泛型被擦除成 id，失去类型参数；sealed 类在 Swift 里只是普通类，模式匹配无法穷尽；默认参数、扩展函数、操作符重载的呈现方式都不直观；Swift 的 struct、枚举关联值、协议扩展也无法反向暴露给 Kotlin，要调用只能再包一层 ObjC。工程上的应对是给 Swift 写一层手写 facade，把 Kotlin API 翻译成符合 Swift 习惯的接口，而不是让业务代码直接消费生成的头文件。",
        level: "进阶",
      },
      {
        q: "cinterop 生成的绑定有哪些坑？什么情况下必须写 C wrapper？",
        a: "cinterop 通过 .def 描述头文件与链接参数，生成 klib，能映射函数、结构体、枚举与不透明指针，但宏、位域、可变参数函数、复杂的内联函数基本无法直接使用。C 内存不受 GC 管理，必须用 memScoped 或 Arena 管理生命周期，指针逃逸出作用域就是悬垂。当接口涉及回调函数指针、变长结构体、或者需要在 C 与 Kotlin 之间来回传所有权时，写一层薄 C wrapper 把签名收敛成简单类型通常比在 Kotlin 侧硬凑更省事，也更容易做单元测试。",
        level: "进阶",
      },
      {
        q: "线上出现 Kotlin/Native 的内存增长，你怎么定位？",
        a: "先分清是 GC 不及时还是真泄漏：用平台工具看堆增长曲线，如果是锯齿状且能回落，多半是分配速率高而不是泄漏；如果单调上升且不回落，才是泄漏。泄漏的常见来源有三类：C 指针没有释放、Kotlin 与 ObjC 的循环强引用、以及全局集合只增不减。前两类要靠 Memory Graph 与手动标记排查，第三类靠给缓存设上限并加监控。修复后要在真实并发负载下回归，因为 Native 上的问题往往只在多线程竞争时才暴露。",
        level: "系统",
      },
      {
        q: "共享模块的二进制体积和启动时间怎么控制？",
        a: "先建立基线：Release 产物的 framework 大小、冷启动到首帧的时间、以及动态链接的耗时。控制手段按收益排序：用静态 framework 减少动态链接、标 internal 缩小导出符号与头文件、Release 开 strip 与 LTO、按需拆分模块避免把桌面端依赖带进移动端。分配器与 GC 参数可以在编译期调整，但必须用真实负载验证，微基准的结论经常相反。最后把这些指标接进 CI，超过阈值就失败，否则体积只会单向增长。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "旧内存模型下对一个 list 调用 freeze() 后，以下哪项必然发生？",
        options: ["只有 list 本身不可变", "list 及其可达对象都不可变", "list 被复制一份", "freeze 只影响当前线程"],
        answer: 1,
        explanation: "freeze 是传递性的：对象及其可达图整体变为不可变，之后再修改任何可达对象都会抛 InvalidMutabilityException。",
      },
      {
        q: "Kotlin 的 suspend 函数导出到 Swift 后，异常通过什么方式传递？",
        options: ["Swift 的 throws", "completionHandler 的 NSError 参数", "全局错误回调", "无法传递，直接崩溃"],
        answer: 1,
        explanation: "生成的是带 completionHandler 的 ObjC 方法，只有标注 @Throws 的异常才会被捕获并放进 NSError；未标注的异常是未捕获异常。",
      },
      {
        q: "以下哪项是新内存模型下仍然存在的约束？",
        options: ["对象必须先冻结才能跨线程", "AtomicReference 只能存不可变对象", "跨线程共享可变状态需要自己同步", "Worker 是唯一的跨线程手段"],
        answer: 2,
        explanation: "新模型取消了冻结与 transfer 的强制要求，但非同步的并发写仍是未定义行为，正确性由开发者用原子类型或锁保证。",
      },
    ],
  },
  {
    id: "kmp-network-storage",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "KMP 网络与存储：Ktor、SQLDelight 与缓存一致性",
    subtitle: "跨端复用数据层，真正的难点是失败语义、迁移与真源归属。",
    minutes: 41,
    difficulty: 3,
    tags: ["ktor", "sqldelight", "serialization", "caching", "migration"],
    keyPoints: [
      "Ktor 的引擎按平台替换，插件顺序与 expectSuccess 决定异常形态",
      "序列化的默认值语义必须在「字段缺失」与「显式 null」之间显式选择",
      "SQLDelight 把 SQL 编译成类型安全 API，但驱动是阻塞的，调度要自己管",
      "以数据库为单一真源比「网络直出加内存缓存」更容易处理离线与并发",
      "schema 迁移与缓存失效必须一起设计，否则升级即崩",
    ],
    sections: [
      {
        type: "p",
        text: "数据层是最值得共享的一层，也是最容易「看起来共享了、实际各写一份」的一层。Ktor、SQLDelight、kotlinx.serialization 提供的是机制，真正的设计问题是：谁是真源、失败怎么表达、schema 变了怎么办。这三个问题在 Android 与 iOS 上的答案往往不同，共享层要做的是把它们统一成一个可测试的契约，而不是把平台差异藏起来。",
      },
      { type: "h", text: "Ktor：引擎替换与错误形态" },
      {
        type: "p",
        text: "Ktor 的 HttpClient 由引擎驱动：Android 用 OkHttp、iOS 用 Darwin 封装的 NSURLSession、桌面可用 OkHttp 或 CIO、JS 用 Fetch。引擎差异不只是实现，连接池、HTTP/2、代理行为、超时语义都不同，所以共享层只能依赖 Ktor 的公共抽象，不能假设某个引擎的特性。expectSuccess 设为 true 会把非 2xx 响应转成对应的 ResponseException 子类（3xx 在关闭自动重定向时也会抛），这是让错误统一的前提，否则每个调用点都要自己判状态码，最后必然有人漏判。引擎还决定了 DNS 与代理行为，企业内网场景经常需要在引擎层注入自定义 DNS，这层定制没法跨平台共享，只能各平台各写一份，设计上要预留注入点。引擎的另一个隐性差异是 TLS 与证书校验，自签证书场景下各平台的信任链配置不同，需要在引擎层统一注入。超时要分三个维度设置：connect 管建连、socket 管两次读之间的间隔、request 管整体耗时。只设 request 会让「连不上」与「服务端慢」表现成同一种超时，排障时无法区分。HttpCache 默认只做内存缓存且不跨进程，离线场景必须落到数据库；它适合减少重复请求，不适合当离线方案。另外，请求取消要跟着作用域走，页面退出时未完成的请求必须一起取消，否则 iOS 上会出现回调打到已释放视图的情况。还有一个跨平台差异：iOS 的 Darwin 引擎进入后台后会被系统挂起，请求可能永远不回调，共享层必须用 requestTimeout 兜底，而不是只依赖 socket 超时。",
      },
      {
        type: "code",
        title: "客户端配置与序列化开关",
        language: "kotlin",
        code: `val client = HttpClient {
    expectSuccess = true
    install(ContentNegotiation) {
        json(Json {
            ignoreUnknownKeys = true      // 前向兼容：服务端加字段不崩
            explicitNulls = false         // 显式 null 视作缺失，回落默认值
            encodeDefaults = true
        })
    }
    install(HttpTimeout) {
        requestTimeoutMillis = 15_000
        connectTimeoutMillis = 5_000
        socketTimeoutMillis = 15_000
    }
    defaultRequest { url("https://api.example.com/") }
}

@Serializable
data class Article(
    val id: String,
    val title: String,
    @SerialName("published_at") val publishedAt: String,
    val tags: List<String> = emptyList(),
)`,
      },
      {
        type: "p",
        text: "序列化的默认值语义必须显式决定，这是跨端最容易踩的坑。explicitNulls = false 时，服务端显式下发的 null 会被当成缺失并回落到默认值，看起来更健壮，但也掩盖了「服务端确实想清空这个字段」的情况；explicitNulls = true 则要求类型可空，否则直接抛异常。ignoreUnknownKeys 保证服务端加字段不会崩，代价是字段改名会被静默忽略，直到有人发现某个值永远是默认值。枚举遇到未知值仍然抛异常，除非属性有默认值并开启 coerceInputValues，这是服务端新增枚举导致客户端崩溃的经典路径。命名策略也值得统一：服务端 snake_case 与 Kotlin camelCase 用 @SerialName 逐个标注太啰嗦，可以配 JsonNamingStrategy，但它对多态与嵌套结构的影响要单独测。另外 decodeFromString 对超大 payload 是一次性读入内存的，几百 KB 以上就该考虑流式解析，否则低端机上会直接 OOM。",
      },
      {
        type: "table",
        headers: ["方案", "适用数据", "异步与观察", "迁移能力", "主要风险"],
        rows: [
          ["Settings", "少量键值、开关", "同步读，需自己包 Flow", "无 schema，靠 key 约定", "类型不安全，容易写错 key"],
          ["DataStore", "配置、偏好设置", "基于 Flow，事务写", "无 schema，需自己版本化", "iOS 侧路径与文件系统要自己接"],
          ["SQLDelight", "结构化业务数据", "查询可转 Flow", "sqm 迁移加回调", "驱动阻塞、并发写要调参"],
          ["文件加 okio", "大对象、缓存包", "手动管理", "靠文件名与目录版本", "清理策略与并发写容易出错"],
        ],
      },
      { type: "h", text: "SQLDelight：类型安全与阻塞驱动" },
      {
        type: "p",
        text: "SQLDelight 把 .sq 编译成类型安全的查询 API，列类型、可空性、返回结构都在编译期确定。它不做 ORM 的对象图映射，因此没有隐式的 N+1，代价是 join 结果要自己组装。驱动分平台：Android 用 AndroidSqliteDriver、iOS 用 NativeSqliteDriver、JVM 用 JdbcSqliteDriver。所有驱动 API 都是阻塞的，必须自己切到 IO 调度器；asFlow 加 mapToList 能把查询变成可观察流，但要在 mapToList 里显式传 dispatcher，否则发射线程不可控。并发写入是 SQLDelight 最常见的线上问题。默认 journal 模式下读写会互相阻塞，多线程写很容易撞上 SQLiteException；正确做法是开启 WAL 并设置 busy_timeout，把写操作串行化到一个专用调度器上。事务用 transaction 或 transactionWithResult，嵌套事务会被合并成外层事务，回滚语义要按外层理解。iOS 上还要注意数据库文件所在目录必须可写且不被系统清理，放在 Caches 里迟早会被回收。查询性能上，给高频过滤与排序列建索引是收益最大的一步，索引要写进 .sq 并跟着迁移一起发布，事后补加会在大表上锁住写入。还有一点：SQLDelight 生成的查询是同步的，包成 Flow 只是形式上的响应式，取消要等查询返回才生效，所以慢查询只能靠索引解决，不能指望取消。",
      },
      {
        type: "code",
        title: ".sq 声明与仓库层",
        language: "kotlin",
        code: `-- Article.sq
-- ON CONFLICT DO UPDATE 需要 SQLite 3.24+；
-- 若 minSdk 覆盖更老的系统，改用 INSERT OR REPLACE
CREATE TABLE article (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT NOT NULL,
  payload TEXT NOT NULL,
  fetched_at INTEGER NOT NULL
);

upsert:
INSERT INTO article(id, title, payload, fetched_at)
VALUES (?, ?, ?, ?)
ON CONFLICT(id) DO UPDATE SET
  title = excluded.title,
  payload = excluded.payload,
  fetched_at = excluded.fetched_at;

selectFresh:
SELECT * FROM article WHERE fetched_at > ? ORDER BY title;

// 仓库层：数据库是唯一真源
class ArticleStore(db: AppDatabase, private val io: CoroutineDispatcher) {
    private val queries = db.articleQueries
    fun observe(since: Long): Flow<List<Article>> =
        queries.selectFresh(since).asFlow().mapToList(io)
}`,
      },
      {
        type: "p",
        text: "缓存策略我倾向单一真源：网络结果先落库，UI 只观察数据库，刷新是「拉取并写库」而不是「拉取并直接渲染」。这样离线、分页、去重、跨页面共享都只在一个地方处理。配合 fetched_at 做 TTL、ETag 做条件请求，就能实现 stale-while-revalidate：先出旧数据，再在后台换新。分页要用 keyset 而不是 offset，否则数据插入时必然重复或丢页；并发刷新要加 in-flight 去重，同一个 key 同时只允许一个请求，否则冷启动时几个页面一起拉同一份数据。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "敏感数据不要放普通偏好存储",
        text: "Android 的 SharedPreferences 是明文 XML，iOS 的 NSUserDefaults 是明文 plist。token 应放 Keychain 或 Keystore 加密后再落盘；数据库里的敏感字段要么整体 SQLCipher，要么字段级加密。加密会带来密钥轮换与迁移问题，必须在设计初期就留出版本位。",
      },
      {
        type: "p",
        text: "失败模式大多不在「请求成功」路径上：设备时钟偏移让 TTL 判断失真，用户改时间就能绕过缓存过期；服务端返回部分页面时，分页游标可能已经失效；iOS 进入后台后请求被系统挂起，回调永远不会到达，仓库层必须有超时兜底；Android 的 Doze 会延迟网络，重试策略要考虑退避而不是固定间隔。另一个跨端差异是错误形态：iOS 的 NSURLError 与 Android 的 IOException 语义不同，共享层要先把它们归一成网络不可达、超时、协议错误几类，再向上暴露。这些都不是框架能替你解决的，需要在共享层用测试固定住行为，而不是让平台侧各写一套兜底。重试策略也要区分幂等性：GET 可以自动重试，POST 必须由业务提供幂等键，否则一次网络抖动就会造成重复提交。另一个坑是响应体的字符集：服务端未声明 charset 时各引擎的默认解码并不一致，中文会出现乱码；共享层应在请求头显式声明 Accept-Charset，并在解析失败时给出可诊断的错误，而不是静默乱码。",
      },
      {
        type: "p",
        text: "迁移要当成一等公民。SQLDelight 的 .sqm 文件按版本号顺序执行，AfterVersion 回调适合做数据回填；新增列要给默认值，删除列要走「新建表、拷贝、改名」的三步，因为旧版 SQLite 不支持 DROP COLUMN。迁移必须可重复执行、可回滚到上一版本的数据形态，并且在上线前用真实体量的数据跑一遍，而不是拿三条测试数据验证。缓存格式变更同样要版本化 key，否则新版本读到旧结构会直接反序列化失败。迁移还要有监控：上报时带上库版本、数据量与失败阶段，否则线上只能看到「启动崩溃」这一个笼统结果。迁移还要准备降级路径：新版本迁移失败时至少要保证 App 能启动并提示用户，而不是卡在启动页。缓存格式也要版本化：key 里带上 schema 版本，升级后旧缓存自然失效，而不是靠手动清理或祈祷。",
      },
      {
        type: "list",
        items: [
          "只设 request 超时：连接失败与服务端慢无法区分，排障时只能猜",
          "把 HttpCache 当离线方案：进程重启即失效，且不跨平台共享",
          "在 Default 调度器里跑 SQLDelight 查询：阻塞计算线程，UI 掉帧",
          "用 offset 做分页：数据插入时重复或丢页，用户会看到同一条两次",
          "迁移脚本没在真实数据上跑过：上线当天启动即崩，回滚也救不回已损坏的库",
          "枚举未做兼容：服务端加一个新值，客户端整页数据反序列化失败",
        ],
      },
    ],
    interview: [
      {
        q: "Ktor 的 HttpClient 为什么要按平台换引擎？共享层要注意什么？",
        a: "因为每个平台的网络栈不同：Android 上 OkHttp 有成熟的连接池与拦截器，iOS 上 Darwin 引擎复用系统代理与 TLS 配置，桌面与 JS 又各有可用实现。换引擎的收益是行为贴近平台、体积可控，代价是超时、重定向、HTTP/2 的细节不一致。共享层要只依赖 Ktor 的公共 API，不假设引擎特性，并且在 CI 里对每个目标都跑一遍契约测试。我的做法是把引擎创建收敛到一个 expect 函数，其他代码一律通过注入的 HttpClient 使用，这样替换引擎只改一处。",
        level: "高频",
      },
      {
        q: "explicitNulls 设为 false 会带来什么问题？你怎么选？",
        a: "它会把服务端显式下发的 null 当成字段缺失，从而回落到默认值，这会让「服务端想清空字段」和「服务端没给这个字段」变得无法区分。好处是客户端更抗造，坏处是数据语义被悄悄改写。我的选择是：对可空字段保留 explicitNulls 的严格语义，对确实有默认值的集合或标量才开启 false，并且在契约测试里固定住这两种情况。真正危险的是不显式设置、跟着默认值走，团队里没人说得清当前行为。",
        level: "高频",
      },
      {
        q: "为什么建议以数据库为单一真源，而不是网络结果直接渲染？",
        a: "因为直接渲染意味着 UI 状态在网络层、内存缓存和数据库三处各有一份，离线、分页、跨页面共享都要各写一遍，且必然出现不一致。以数据库为真源后，UI 只观察一个流，刷新是写库的副作用，离线、去重、增量更新都收敛到一处。代价是首次渲染要等一次写库与查询，通常用内存里的 in-flight 缓存或先出旧数据来掩盖。另一个隐性收益是可测试性：仓库层的行为可以用内存数据库完整覆盖，不需要 mock 网络。",
        level: "进阶",
      },
      {
        q: "SQLDelight 的并发写入怎么处理？",
        a: "先认清驱动是阻塞的，所有写操作应该在专用调度器上串行执行，避免多线程同时写导致 SQLITE_BUSY。数据库层开启 WAL 模式，让读不阻塞写、写不阻塞读，同时设置 busy_timeout 给竞争留出等待窗口。事务用 transactionWithResult 表达，嵌套事务会被合并，回滚语义按最外层理解。iOS 上还要确认数据库路径不在 Caches 目录，并且文件保护等级允许后台访问。这些参数应该在初始化时集中配置，而不是散落在各仓库里。",
        level: "进阶",
      },
      {
        q: "设计一个支持离线、增量刷新和冲突处理的共享数据层。",
        a: "结构上分三层：远端 API 只负责拉取与条件请求，本地库保存规范化后的实体与同步元数据，仓库层把两者合成可观察流。同步用 outbox 记录待推送的变更，配合服务端时间戳或版本号做冲突检测，冲突策略要按业务选：评论可以后写覆盖，订单状态必须服务端裁决。增量刷新用 ETag 或游标，避免全量拉取；离线时读库并标记 stale，恢复网络后先推 outbox 再拉增量。所有状态转换都要能在内存数据库上重放测试，否则离线逻辑一旦出错就是数据丢失。",
        level: "系统",
      },
      {
        q: "数据库 schema 升级如何做到不丢数据、可回滚？",
        a: "原则是迁移脚本只增不改：新增列给默认值，删除列走新建表、拷贝、改名三步，类型变更也按同样方式重建。每个版本一个 .sqm，按顺序执行，AfterVersion 回调做数据回填与校验。上线前用真实体量的数据跑迁移，并记录耗时，大表迁移要考虑分批与事务大小。回滚方面，应用版本可以回退，但数据库结构不能简单回退，所以要么保证新结构向后兼容旧代码，要么准备一份降级脚本。最后，迁移失败要有明确的兜底：重建缓存库并重新同步，而不是让 App 起不来。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Ktor 中 expectSuccess = true 的作用是？",
        options: ["自动重试失败请求", "把非 2xx 响应转成异常", "开启 HTTP 缓存", "校验响应 JSON 结构"],
        answer: 1,
        explanation: "开启后 3xx/4xx/5xx 会抛出对应的 ResponseException 子类，调用方不需要每次手动判状态码；关闭时所有响应都正常返回。",
      },
      {
        q: "SQLDelight 查询返回的 Flow 在什么线程上发射，取决于？",
        options: ["总是主线程", "总是 IO 线程", "mapToList 传入的 CoroutineContext", "驱动内部固定线程"],
        answer: 2,
        explanation: "asFlow 只是把查询包成流，mapToList 接收一个 CoroutineContext 决定在哪个调度器上执行查询并发射结果，不传就跟随收集者上下文。",
      },
      {
        q: "服务端给某个非空字段显式下发 null，客户端 explicitNulls = false 且该字段有默认值，结果是？",
        options: ["反序列化抛异常", "字段取默认值", "字段为 null", "整个响应被丢弃"],
        answer: 1,
        explanation: "explicitNulls = false 把显式 null 当作缺失处理，属性有默认值就回落到默认值；这也意味着无法区分「想清空」和「没下发」。",
      },
    ],
  },
  {
    id: "kmp-compose",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "Compose Multiplatform：渲染、资源与平台互操作",
    subtitle: "共享 UI 的可行性取决于渲染路径、输入法与无障碍这些「非绘制」的部分。",
    minutes: 42,
    difficulty: 3,
    tags: ["compose-multiplatform", "skia", "resources", "navigation", "ios"],
    keyPoints: [
      "Android 复用原生 Compose 管线，iOS 与桌面用 Skia 自绘，两端性能特征不同",
      "重组范围由参数稳定性决定，List 之类接口类型默认不稳定会导致整棵子树重组",
      "资源由 Gradle 插件生成类型安全的 Res，字符串与图片按 target 分别打包",
      "平台视图是独立原生视图，与 Compose 绘制层不共享层级，裁剪与手势都要单独处理",
      "导航选型的核心问题是返回栈与状态恢复由谁负责，而不是 API 是否好写",
    ],
    sections: [
      {
        type: "p",
        text: "Compose Multiplatform 让 UI 也能共享，但「能画出来」和「能在生产上用」之间隔着渲染路径、输入法、无障碍和平台视图。这一节不谈 API 教程，只谈这些边界在哪、代价多大、以及什么时候该放弃共享。判断标准很实际：如果界面上有大量原生控件、复杂手势或严格的滚动联动，共享 UI 的维护成本可能高于写两遍。",
      },
      { type: "h", text: "渲染路径决定性能形状" },
      {
        type: "p",
        text: "Android 上 CMP 直接复用 Jetpack Compose 与原生渲染管线；iOS 与桌面用 Skia 自绘，Compose 的布局与绘制指令最终落到 Metal 或 OpenGL 表面。同一段 UI 在两端行为一致，但性能特征不同：iOS 上文字排版、阴影、模糊都要经过 Skia，首帧还要付 Skiko 初始化的成本；桌面端在无 GPU 或远程桌面环境可能退回软件渲染，动画会明显变卡。这些差异不会在模拟器的简单页面上暴露，只在长列表、复杂动画和低端机上体现。反过来，Android 侧虽然复用原生管线，但混排原生 View 时又会被 View 体系拖慢，所以「哪个平台更快」没有统一答案，只能按界面结构分别测。而真正的主要开销来源是重组，不是绘制。Compose 只重组读取了变化状态的 composable，但前提是参数稳定：data class 且字段全是 val 与不可变类型时，编译器才能推断 stable；List 这类接口类型默认 unstable，会导致整棵子树重组，需要用 ImmutableList 或 @Stable 包装。derivedStateOf 把「频繁变化的值」折叠成「偶尔变化的布尔」，避免无意义的重组。LazyColumn 的 items 一定要给稳定的 key，否则滚动时的复用会退化成重建，表现为滑动掉帧且状态丢失。另一个差异是字体渲染：iOS 上原生页面走 CoreText，Skia 自己排版，行高与换行位置可能差几个像素，视觉走查时容易被当成 bug 反复返工。",
      },
      {
        type: "code",
        title: "列表状态与稳定 key",
        language: "kotlin",
        code: `@Composable
fun FeedScreen(vm: FeedViewModel) {
    val state by vm.state.collectAsState()
    LazyColumn(contentPadding = PaddingValues(16.dp)) {
        items(state.items, key = { it.id }) { item ->
            ArticleRow(item)          // key 稳定：滚动时复用而非重建
        }
    }
}`,
      },
      {
        type: "p",
        text: "资源系统由 Gradle 插件在构建期生成类型安全的 Res 对象：composeResources/drawable 下的图片变成 Res.drawable.xxx，values/strings.xml 变成 Res.string.xxx，字体用 Font(Res.font.xxx)。好处是资源名拼错编译不过，坏处是资源要重新打包进各平台产物，Android 走 assets、iOS 走 bundle，动态读取文件要用 Res.readBytes 而不是拼路径。本地化按 values-zh 这类限定符组织，但 plurals 与格式化在不同平台的行为有差异，涉及数量的文案要单独测试。资源体积也要盯：iOS 的 bundle 会把所有语言的字符串一起打进去，语言多了之后启动扫描也会变慢，必要时按需拆包。还有一点：资源 ID 在 Android 上是编译期常量，在 iOS 上是字符串查表，共享代码不要假设能拿到稳定的数值 ID，也不要把 Res 当反射入口。",
      },
      {
        type: "table",
        headers: ["平台", "渲染方式", "文本与输入", "互操作入口", "主要成本"],
        rows: [
          ["Android", "原生 Compose 管线", "系统输入法，成熟", "AndroidView", "与原生控件混排时的层级问题"],
          ["iOS", "Skia + Metal 自绘", "需桥接 UIKit 输入与会话", "UIKitView / UIViewController", "首帧初始化、无障碍桥接"],
          ["Desktop", "Skia，可退回软件渲染", "AWT 输入法，行为差异大", "SwingPanel", "打包体积与图形驱动兼容性"],
        ],
      },
      { type: "h", text: "导航与平台视图" },
      {
        type: "p",
        text: "navigation-compose 已经支持 KMP 与类型安全路由，用 @Serializable 的对象作为 route，比字符串拼接安全得多；Decompose 提供组件化与生命周期树，更适合大型多模块与复杂的返回栈；Voyager 轻量但生态较小。选型的核心问题是「返回栈与状态恢复由谁负责」：系统返回手势、深链进入、进程重建这三种场景，哪个方案能给出确定答案，而不是靠临时补丁。我见过最多的线上问题是进程被杀后返回栈丢失，用户点返回直接退出应用。还有一个跨端差异：iOS 的侧滑返回是系统手势，与 Compose 的手势识别容易冲突，需要在容器层显式声明优先级。深链的处理应该留在平台壳层：Android 的 intent-filter 与 iOS 的 URL scheme 语义不同，共享层只接收已经解析好的目标页面与参数。返回时是否重建页面也影响体感：每次重建会闪，完全缓存又占内存，需要按页面等级决定策略。",
      },
      {
        type: "code",
        title: "资源访问与类型安全路由",
        language: "kotlin",
        code: `Text(stringResource(Res.string.article_title))
Image(painterResource(Res.drawable.cover), contentDescription = null)

@Serializable data object Feed
@Serializable data class Detail(val id: String)

NavHost(navController, startDestination = Feed) {
    composable<Feed> {
        FeedScreen(onOpen = { navController.navigate(Detail(it)) })
    }
    composable<Detail> { entry ->
        DetailScreen(entry.toRoute<Detail>().id)
    }
}`,
      },
      {
        type: "p",
        text: "平台视图是共享 UI 最贵的部分。AndroidView 与 UIKitView 把原生视图嵌进 Compose 树，但它是独立的原生视图，与 Compose 的绘制层不共享层级：裁剪、透明度、z 序、动画同步都要单独处理，嵌套滚动尤其容易冲突。iOS 上还有一层现实约束，原生视图与 Compose 内容的合成顺序由系统决定，「盖在上面」的需求往往要靠布局规避，而不是靠 zIndex。地图、相机预览、视频播放器这三类控件几乎一定会遇到这些问题，评估共享 UI 时必须把它们算进去。另一个常被忽略的是键盘：iOS 的键盘避让由系统与滚动视图协作完成，Compose 自绘界面需要自己接键盘高度变化，否则输入框会被遮住。如果一屏里平台视图占比过高，更划算的选择是这一屏用原生实现，共享层只提供状态与用例，而不是硬凑互操作。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别把「UI 共享 100%」当目标",
        text: "更现实的配比是共享设计系统与业务组件，平台特有的导航壳、权限引导、支付与相机流程各自实现。强行共享的结果通常是两端的体验都不像原生，而且每加一个平台特性就要在共享层加一堆平台判断。",
      },
      {
        type: "p",
        text: "性能上要关注三件事：首帧、滚动、动画。首帧受 Skiko 初始化与首屏组合成本影响，启动路径上不要做重量级初始化；滚动取决于 item 的稳定性与图片解码策略，图片要按显示尺寸解码而不是原图直出；动画在低端机上要用 rememberInfiniteTransition 之外的轻量方案，避免每帧触发重组。测试方面，Compose 的 UI 测试可以在 JVM 与 iOS 模拟器上跑，截图测试在 JVM 上最成熟，Android 的 Paparazzi 无法覆盖 iOS，跨端视觉回归需要单独方案。我的做法是给关键页面各存一份基线截图，在 JVM 上跑 Roborazzi 做像素对比，iOS 侧则用模拟器截图做人工抽检，先保证「变化可见」再谈自动化。启动指标要分阶段打点：进程启动、首个 Compose 帧、内容就绪，三段数据分开看，才知道该优化初始化还是组合。图片解码也要按平台配置：Android 用采样率，iOS 用缩略图 API，共享层统一「目标尺寸」的概念，避免两端各自拍脑袋。冷启动还要区分「首帧」与「可交互」：首帧快但点不动，体感依然差，两者要分别设阈值、分别优化。",
      },
      {
        type: "p",
        text: "采用策略上，我建议先共享设计系统与无状态组件，再逐步共享页面，最后才碰导航壳。每一步都要能独立回退：设计系统可以两端各自渲染，页面可以在平台侧包一层原生容器。反过来直接重写整个 App 的 UI，会在最不确定的阶段同时承担渲染差异、导航迁移与团队学习成本，一旦进度落后就很难回头。判断是否继续推进的指标应该是明确的：崩溃率、掉帧率、以及同一需求的交付时间，而不是「代码共享率」这个自我安慰的数字。灰度也要按页面而不是按平台推进：先在设置页、详情页这类低风险界面验证，再推到首页与交易路径。每次灰度的对照指标要提前定好，否则讨论会退回到「我觉得不够原生」这种无法收敛的争论。组织上还有一条：共享 UI 的代码评审要同时有 Android 与 iOS 的人参与，否则很容易在某一端埋下只有那一端才懂的补丁。",
      },
      {
        type: "list",
        items: [
          "用 List 作为 Composable 参数：类型不稳定，父级任何状态变化都会重组整棵子树",
          "LazyColumn 不给 key：滚动时复用失效，条目状态错乱且掉帧",
          "在启动路径做重量级初始化：首帧直接多出几百毫秒",
          "把地图或相机放进共享 UI 却不评估层级：两端都要打补丁",
          "以共享率作为目标：数字好看，平台体验与交付速度都可能变差",
          "忽略键盘与返回手势：输入框被遮挡、侧滑返回与页面手势冲突",
        ],
      },
    ],
    interview: [
      {
        q: "Compose Multiplatform 在 iOS 上是怎么渲染的？和 Android 有什么本质差异？",
        a: "iOS 上用 Skia（通过 Skiko）把 Compose 的绘制指令渲染到 Metal 表面，整棵 UI 对系统来说只是一个视图；Android 上则是原生 Compose，与 View 体系共存。本质差异在于「谁拥有像素」：iOS 自绘意味着完全可控的绘制与一致的布局，但也意味着文字排版、无障碍、输入法都要自己桥接系统能力。这带来两个后果：首帧要付 Skiko 与字体初始化的成本，平台控件必须通过互操作视图嵌入，而互操作视图的层级不受 Compose 控制。",
        level: "高频",
      },
      {
        q: "Compose 的重组是怎么被触发的？为什么 List 参数会导致性能问题？",
        a: "重组由状态读取驱动：某个 State 变化后，Compose 标记读取过它的 composable 为 invalid，在下一帧重新执行。是否跳过取决于参数是否「稳定」：编译器能证明类型不可变且相等性可靠时，参数没变就跳过重组。List 是接口类型，实现可能是可变的 ArrayList，编译器无法保证，于是标记为 unstable，父级每次重组都会连带重组子级。解决办法是换成 ImmutableList、用 @Immutable 包装，或者把列表内容提升为稳定的快照类型。这也是为什么「同样的 UI，换个参数类型帧率就变了」。",
        level: "高频",
      },
      {
        q: "平台视图（UIKitView / AndroidView）为什么容易出问题？",
        a: "因为它是真正的原生视图，被放在 Compose 绘制层之外的独立图层里，两套渲染体系只做合成而不共享布局与裁剪。结果是圆角裁剪、透明度、变换、z 序这些在 Compose 里理所当然的能力，对互操作视图可能不生效；手势与滚动的优先级也要显式协调，嵌套滚动经常出现「抢事件」。iOS 上还受合成顺序限制，某些覆盖效果只能靠布局规避。工程上的做法是把互操作视图限制在叶子节点、避免多层嵌套，并给它明确的尺寸与背景。",
        level: "进阶",
      },
      {
        q: "CMP 的资源系统是怎么工作的？跨端有什么坑？",
        a: "Gradle 插件扫描 composeResources 目录，在构建期生成类型安全的 Res 对象，代码里通过 Res.string、Res.drawable 访问，编译期就能发现拼写错误。打包时资源会分别进入 Android 的 assets 与 iOS 的 bundle，读取方式由生成的代码封装，动态文件要用 Res.readBytes 而不是自己拼路径。坑主要在本地化与格式化：复数形式、日期格式、RTL 布局在各平台的行为不完全一致，涉及数量的文案必须逐语言验证。另外资源变更会触发重新生成，增量构建偶发不同步，清理后重建是常规操作。",
        level: "进阶",
      },
      {
        q: "共享 UI 的导航方案怎么选？进程重建后返回栈怎么保证？",
        a: "先明确约束：是否需要多模块组件化、是否需要深链、是否要支持桌面多窗口。navigation-compose 的 KMP 版本适合中小项目，类型安全路由降低了参数错误；Decompose 适合大型项目，组件树与生命周期显式建模，返回栈可以持久化；Voyager 更轻但生态小。进程重建的关键是把「当前导航状态」变成可序列化的数据并由共享层持有，而不是依赖平台的内存恢复机制。测试要覆盖冷启动直达深层页面、返回手势、以及被杀后恢复这三条路径，否则线上一定出问题。",
        level: "系统",
      },
      {
        q: "如果让你评估「这个 App 能不能共享 UI」，你会看哪些信号？",
        a: "先看界面构成：原生控件占比、地图相机视频这类互操作需求、自定义绘制的复杂度。再看交互：是否有大量手势联动、嵌套滚动、以及与系统控件深度耦合的输入场景。然后看团队与节奏：是否有能力同时维护两套设计系统，发布节奏是否允许 UI 层先分叉再收敛。最后看指标基线：当前两端的掉帧率、崩溃率、以及同类需求的平均交付时间。如果互操作控件占比高、交互复杂、团队又没有 Compose 经验，共享 UI 的收益很可能被维护成本吃掉，这时候共享逻辑加原生 UI 是更稳的选择。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Compose 中把一个 List 类型的参数传给 Composable，最可能导致？",
        options: ["编译错误", "该 Composable 无法被跳过重组", "状态无法保存", "协程泄漏"],
        answer: 1,
        explanation: "List 是接口类型，编译器无法保证其不可变与稳定相等性，会标记为 unstable，父级重组时子级无法跳过，造成多余重组。",
      },
      {
        q: "iOS 上 Compose 的绘制是由谁完成的？",
        options: ["UIKit 的 CALayer 逐视图绘制", "Skia 渲染到 Metal 表面", "WebKit 渲染", "Core Animation 直接解释 Compose 指令"],
        answer: 1,
        explanation: "CMP 在 iOS 上用 Skia（Skiko）自绘，把整棵 UI 合成到一个由 Metal 支持的表面上，系统只看到一个宿主视图。",
      },
      {
        q: "LazyColumn 的 items 不提供 key 会带来什么后果？",
        options: ["无法滚动", "条目复用退化为重建，状态可能错乱", "无法使用分隔线", "列表长度受限"],
        answer: 1,
        explanation: "key 决定条目身份，缺失时列表只能按位置复用，插入或删除后状态会错位，滚动时也更容易触发重建。",
      },
    ],
  },
  {
    id: "flutter-rn-hybrid",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "Flutter、React Native 与 WebView：三条路线的机制与代价",
    subtitle: "选型不是选 API，而是选渲染归属、线程模型与升级节奏。",
    minutes: 45,
    difficulty: 3,
    tags: ["flutter", "react-native", "fabric", "hermes", "webview"],
    keyPoints: [
      "Flutter 自绘三棵树，UI 线程与光栅线程分离，平台视图要用合成层嵌入",
      "RN 新架构用 JSI 与 Fabric 把异步桥换成 C++ 直接调用与并发渲染",
      "Hermes 预编译字节码换取启动与内存，代价是没有 JIT 的峰值性能",
      "WebView 方案的天花板是浏览器内核与 JS 单线程，优势是发布速度",
      "三条路线的差异最终落在平台保真度、包体积、崩溃归因与升级成本上",
    ],
    sections: [
      {
        type: "p",
        text: "Flutter、React Native、WebView 混编解决的是同一个问题：用一套代码覆盖多端。差别不在语法，而在「谁负责渲染、状态在哪个线程、原生能力怎么过桥」。这三件事决定了性能上限、平台保真度和升级成本，也决定了出问题时你能不能在三小时内定位，而不是靠猜。",
      },
      { type: "h", text: "Flutter：自绘三棵树" },
      {
        type: "p",
        text: "Flutter 的 Widget 是不可变配置，Element 是持有生命周期的实例，RenderObject 负责布局与绘制。三者分开的意义是：Widget 可以频繁重建，Element 通过 canUpdate 复用，RenderObject 只在真正需要时重新布局。UI 线程跑 Dart 与 build/layout/paint，光栅线程把图层树合成上屏，平台线程处理原生事件，三者通过任务队列交互。自绘带来像素级一致，也带来两个代价：包体起步就是数 MB，平台保真要靠桥接——文本选择、输入法候选、无障碍朗读都得自己接系统能力。这也是为什么 Flutter 应用「看起来一样」但「用起来不一样」：一致性买到了，原生手感没买到。还有一点：Element 的复用依赖 runtimeType 与 key，列表里混用不同 Widget 类型又没给 key，状态就会在滚动时错位。",
      },
      {
        type: "code",
        title: "通道调用与类型安全绑定",
        language: "dart",
        code: `final channel = MethodChannel('app/native');

Future<String> deviceModel() async =>
    await channel.invokeMethod<String>('deviceModel') ?? 'unknown';

// 用 Pigeon 生成类型安全的绑定，避免字符串方法名漂移
@HostApi()
abstract class NativeApi {
  String deviceModel();
  Future<void> openSettings();
}`,
      },
      {
        type: "p",
        text: "卡顿主要来自三处：着色器编译、build 开销、平台视图合成。Skia 时代首次绘制新效果会编译 shader，表现为第一次进入页面时卡一下，Impeller 改为预编译以消除这类 jank，但会带来包体与启动成本。build 开销过大多半是 setState 范围过宽或 const 用得少，DevTools 的 rebuild stats 能直接指出哪些 Widget 在无谓重建。平台视图在 Android 上要用 hybrid composition 把原生视图纹理化再合成，滚动时容易掉帧；iOS 上走 texture 层则有额外拷贝。这三类问题的修法完全不同，先定位再动手。还有一个跨版本陷阱：引擎升级后 jank 的成因会变，之前调好的参数可能失效，回归测试要覆盖首屏与长列表两条路径。图片解码也是常被忽略的一环：没有尺寸约束时会按原图解码，一张大图能瞬间吃掉几十 MB，表现为进入页面就卡。Flutter 的热重载只重建 Dart 侧状态，原生通道与平台视图的改动仍需完整重启，这也是混合开发时最常见的困惑来源。测量工具也要用对：Flutter 的 timeline 能区分 UI 与 raster 线程，只有先看是哪条线程超时，优化才不会打偏。",
      },
      {
        type: "table",
        headers: ["路线", "渲染归属", "语言与线程", "包体积", "平台保真", "升级成本"],
        rows: [
          ["Flutter", "自绘（Skia/Impeller）", "Dart，单 UI 线程加 isolate", "较大，引擎数 MB", "控件需桥接，一致性强", "引擎与 Dart 版本绑定"],
          ["React Native", "原生视图", "JS/Hermes 加 Fabric C++", "中等", "原生控件，保真度高", "新老架构迁移期最痛"],
          ["KMP", "平台原生 UI", "Kotlin，协程", "较小", "完全原生", "版本矩阵约束强"],
          ["WebView 混合", "浏览器内核", "JS 单线程", "最小", "受内核与手势限制", "前端可独立发版"],
        ],
      },
      { type: "h", text: "RN：从 Bridge 到 JSI/Fabric" },
      {
        type: "p",
        text: "旧架构的 Bridge 是异步批处理的 JSON 通道：JS 线程把 UI 操作序列化，批量送到 shadow 线程算布局，再送 UI 线程执行。三次线程切换加上序列化，让高频手势与长列表很容易跟不上，而且错误跨桥后堆栈会丢。新架构把链路拆成三块：JSI 让 JS 直接持有 C++ HostObject 并同步调用，Fabric 用 C++ 维护 shadow tree 并支持并发渲染，TurboModules 按需加载、由 codegen 从类型定义生成绑定。桥不再是唯一通道，但「JS 调用必须在 JS 线程执行」这条规则没变，RuntimeExecutor 负责把任务 marshal 回去，写原生模块时踩错线程就是崩溃。桥的消失也改变了调试方式：旧桥时代跨桥错误会丢堆栈，新架构下 C++ 层的栈能看到，但符号化配置更复杂。还有一点：新架构的同步调用虽然快，但会阻塞 JS 线程，在滚动与动画里做同步原生调用反而更容易掉帧。",
      },
      {
        type: "code",
        title: "TurboModule 的类型定义",
        language: "typescript",
        code: `import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  getDeviceModel(): string;
  openSettings(): Promise<void>;
}

// codegen 依据 package.json 的 codegenConfig 生成 C++ 与平台绑定
export default TurboModuleRegistry.getEnforcing<Spec>('NativeDevice');`,
      },
      {
        type: "p",
        text: "Hermes 是 RN 的默认引擎：预编译成字节码，省掉启动时的解析与编译，内存占用更低，代价是没有 JIT，长时间计算型任务的峰值性能不如 JSC。这对「UI 为主、逻辑较轻」的 App 是划算的，对需要在 JS 里做大量数据处理的应用则要考虑搬到原生或 worker。Fabric 的渲染分三个阶段：render 阶段在 JS 侧生成 React 元素树并同步到 C++ shadow tree，commit 阶段计算差异，mount 阶段把变更应用到平台视图。理解这三段，才能判断一次卡顿是 React 渲染太重、布局太复杂，还是 mount 时创建了太多原生视图。长列表的优化重点通常在 mount：复用池不够、每个 item 都新建原生视图，是 RN 列表卡顿最常见的原因。Hermes 还影响调试：字节码模式下 source map 与断点的行为与 JSC 不同，团队要提前统一调试配置，否则新人第一天就会踩坑。Fabric 的并发渲染也不是免费的，并发意味着优先级与顺序要显式管理，写错就是闪烁或状态覆盖。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "桥不是免费的，自绘也不是",
        text: "每次跨语言调用都有序列化或线程切换成本，高频调用（滚动回调、动画帧）必须批量化或下沉到原生。自绘则把成本转移到包体与平台桥接上，看起来「没有桥」，实际上输入法、无障碍、文本选择每一处都是桥。",
      },
      {
        type: "p",
        text: "WebView 方案的本质是把渲染交给浏览器内核，原生只提供容器与能力。优势是发布速度：改一个页面不需要发版；劣势是性能天花板与体验落差：JS 单线程、DOM 重排、手势与滚动的惯性曲线都与原生不同，复杂动画很容易掉帧。JSBridge 的设计决定可维护性：Android 的 addJavascriptInterface 在旧版本有反射注入风险，现代做法是 WebMessageListener 并限定 origin；iOS 用 WKScriptMessageHandler。消息要定协议、带版本、可超时，否则前端与原生会陷入「谁先改」的扯皮。协议还要区分「调用」与「通知」：调用要有请求 id、超时与错误码，通知则要保证顺序与幂等，否则页面重放会重复触发原生动作。白屏时间靠预加载、离线包与首屏直出优化，而不是靠加 loading。",
      },
      {
        type: "p",
        text: "三条路线的成本结构完全不同。Flutter 前期投入低、一致性好，但平台特性一旦深入就要写平台通道，且引擎升级会牵动整个 App；RN 贴近原生、生态大，代价是新老架构并存期的迁移成本与依赖升级的连锁反应；WebView 迭代最快，但复杂交互与性能敏感页面撑不住，通常只适合运营页与轻交互。真正要问的不是「哪个框架更好」，而是「我的界面里有多少比例是标准控件、多少是深度定制」，以及团队能不能承担对应语言的维护成本。除了技术，团队与组织因素往往比技术指标更决定成败。Flutter 要求团队学 Dart，RN 要求懂 React 与原生两端，KMP 要求懂 Kotlin 且能同时调 Android 与 Xcode。升级节奏也要算进去：Flutter 的引擎与 Dart SDK 绑定，RN 的大版本升级经常要改原生工程，KMP 受 Kotlin 与 AGP 矩阵约束。选型时把这些写进 ADR（架构决策记录），一年后回头看才知道当初的假设是否还成立，而不是凭印象争论。还有一个现实约束是招聘与外包：三门语言的候选池大小不同，长期维护成本往往由这一点决定，而不是由基准测试决定；外包团队的技术栈通常已经固定，换栈意味着重新招标。RN 的升级成本主要在原生依赖：第三方库滞后于新架构时只能自己 fork 或等待，迁移计划必须为此留出缓冲。选型报告里也应该写明哪些页面会被退回原生，否则半年后没人记得这条边界为什么存在。最后，任何跨端方案都要预留「局部退回原生」的通道，否则一个性能热点就能把整个技术栈判死刑。",
      },
      {
        type: "list",
        items: [
          "在滚动回调里跨桥调用：每帧一次序列化，帧率必然崩",
          "Flutter 里嵌套多层平台视图：合成层叠加，掉帧且手势冲突",
          "RN 新架构下在非 JS 线程直接调用 JS：崩溃且堆栈难读",
          "WebView 不限定 origin：任意页面都能调到原生桥，安全风险",
          "把引擎升级当成小版本升级：原生工程与依赖要一起动",
          "JSBridge 只做单向通知却当请求用：拿不到结果，也无法重试",
        ],
      },
    ],
    interview: [
      {
        q: "Flutter 的三棵树分别解决什么问题？为什么不合并成一棵？",
        a: "Widget 是不可变配置，重建成本极低；Element 持有生命周期与状态，负责在配置变化时决定复用还是重建；RenderObject 承担布局与绘制，是真正有成本的对象。分开的核心目的是让「频繁重建」与「昂贵计算」解耦：Widget 每帧重建也无所谓，只要 Element 能通过 canUpdate 复用，RenderObject 就不用重新布局。合并成一棵会让每次配置变化都触发昂贵的布局与绘制，也会让状态与配置混在一起，难以做局部更新。理解这一点，才能解释为什么 key 会影响状态复用。",
        level: "高频",
      },
      {
        q: "RN 的 JSI 相比旧 Bridge 解决了什么？又带来了什么新问题？",
        a: "JSI 让 JS 直接持有 C++ 对象并同步调用，省掉了序列化与批量排队，延迟从「一帧以上」降到接近函数调用，也让 TurboModules 可以按需加载。代价是线程安全责任转移给开发者：所有 JS 调用必须在 JS 线程执行，原生模块如果从任意线程回调就必须经过 RuntimeExecutor marshal，否则就是崩溃。另一个新问题是生命周期，jsi::Value 与 Runtime 绑定，Runtime 销毁后还持有引用就是悬垂。旧桥虽然有性能问题，但它的异步批处理天然隔离了线程，这是一个常被忽略的取舍。",
        level: "高频",
      },
      {
        q: "Hermes 为什么默认关闭 JIT？这对应用意味着什么？",
        a: "Hermes 在构建期把 JS 编译成字节码，运行时直接解释执行，省掉解析与编译，启动更快、内存更省，这对中低端 Android 设备意义很大。没有 JIT 意味着长时间运行的计算型代码峰值性能较低，但移动端大部分时间是 UI 与 IO，真正需要重计算的部分应该下沉到原生或 worker。实际影响是：短任务与启动路径受益明显，纯 JS 的大数据处理会变慢，需要评估是否迁移。开启 JIT 的变体存在，但会牺牲启动与内存优势，属于权衡而不是免费升级。",
        level: "进阶",
      },
      {
        q: "WebView 混合方案的性能瓶颈在哪？怎么优化首屏？",
        a: "瓶颈有三层：浏览器内核的初始化（首次创建 WebView 就要几百毫秒）、JS 单线程与 DOM 重排、以及原生与 Web 之间的通信。首屏优化要按层拆：容器层做预创建与预热，资源层用离线包与 HTTP 缓存，渲染层做首屏直出与骨架屏，通信层减少初始化阶段的桥调用。白屏时间要用真实设备测，模拟器上的数字没有参考价值。另一个常被忽略的点是 WebView 进程崩溃后的恢复，必须有兜底页面与重建逻辑，否则用户看到的是永久白屏。离线包要处理版本与回滚：包损坏时必须有内置兜底版本，否则用户会卡在白屏且无法自愈。",
        level: "进阶",
      },
      {
        q: "如果要从 RN 迁移到 Flutter，或者反过来，你会怎么评估？",
        a: "先看迁移的边界：是整体重写，还是按页面渐进替换。整体重写要评估存量页面的复杂度、原生模块的数量、以及团队对目标语言的熟悉度；渐进替换则要解决双运行时共存、导航互通、状态共享与包体膨胀。然后算三笔账：迁移期间的功能冻结成本、双份代码的维护成本、以及迁移后能拿到的收益（启动、帧率、交付速度）。我的经验是，除非现有方案已经在关键指标上明显不达标，否则渐进替换的性价比远高于重写，因为重写最容易被低估的是那些「没人记得为什么这么写」的历史逻辑。",
        level: "系统",
      },
      {
        q: "跨端方案的技术选型，你会用哪些指标做最终决策？",
        a: "我会分四组：体验指标（冷启动、掉帧率、页面切换时延）、工程指标（包体积增量、构建时长、崩溃率与归因能力）、组织指标（招聘难度、学习曲线、双端人力配比）、演进指标（升级频率、生态活跃度、与平台新特性的跟进速度）。技术演示只能证明「能做」，这些指标才决定「能维护三年」。决策要写成 ADR，明确当时的假设与失效条件，比如「如果 iOS 新特性跟进超过两个版本，就重新评估」。这样选型不是一次性赌博，而是可回滚的工程决策。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Flutter 中 Widget 与 RenderObject 的关系是？",
        options: ["Widget 直接持有 RenderObject 并负责绘制", "Widget 是不可变配置，通过 Element 关联 RenderObject", "RenderObject 是 Widget 的子类", "两者互不相关"],
        answer: 1,
        explanation: "Widget 只是配置，Element 是实例化后的中间层，负责在配置变化时复用或重建，RenderObject 才承担布局与绘制。",
      },
      {
        q: "RN 新架构中 Fabric 的主要职责是？",
        options: ["替代 Hermes 执行 JS", "用 C++ 维护 shadow tree 并支持并发渲染", "提供 WebView 容器", "管理原生模块的下载"],
        answer: 1,
        explanation: "Fabric 把 shadow tree 移到 C++，渲染分 render/commit/mount 三阶段，支持并发与同步布局，减少对旧桥的依赖。",
      },
      {
        q: "WebView 混合方案中，addJavascriptInterface 的主要风险是？",
        options: ["性能比 JSBridge 差", "旧版本 Android 上可被页面脚本反射调用任意方法", "无法传递字符串", "只支持 HTTPS"],
        answer: 1,
        explanation: "在 API 17 之前，注入的对象可被页面通过反射访问其他类，形成远程代码执行风险；现代做法是 WebMessageListener 并限制 origin。",
      },
    ],
  },
  {
    id: "cross-platform-engineering",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "跨端工程化：共享边界、交付流水线与可观测性",
    subtitle: "决定成败的不是技术选型，而是边界划分、版本矩阵和故障归因能力。",
    minutes: 45,
    difficulty: 3,
    tags: ["monorepo", "ci-cd", "abi", "observability", "release"],
    keyPoints: [
      "共享的是行为与契约，不是屏幕；边界应按变更频率与团队归属切分",
      "Kotlin、AGP、Compose、Xcode 的版本矩阵是跨端项目最大的隐性技术债",
      "CI 要按 target 矩阵拆分，缓存 konan 与 Gradle，iOS 测试成本必须显式预算",
      "原生插件用接口加平台实现，比到处 expect/actual 更容易测试与替换",
      "可观测性要在 common 层定义契约，否则跨端崩溃无法归因",
    ],
    sections: [
      {
        type: "p",
        text: "跨端项目的失败很少是技术选型错误，更多是边界划错、版本矩阵失控、故障无法归因。这一节讨论工程决策：共享什么、怎么交付、出问题怎么定位。这些问题的答案不写在框架文档里，只在事故复盘和发布计划里出现，也最能区分「做过跨端」和「搭过跨端 demo」。下面按边界、交付、归因三块展开，每块都给出可执行的判断标准，而不是原则口号。这些能力很难用一句「我做过 KMP」证明，但会在第一次跨端事故里暴露。",
      },
      { type: "h", text: "共享边界按变更频率切，不按技术分层切" },
      {
        type: "p",
        text: "常见的错误切法是「shared 放所有非 UI 代码」。结果是共享模块变成分布式单体：任何业务改动都要动它，两个 App 的发版被强行绑在一起，共享模块的负责人变成全公司的瓶颈。更可用的切法是按变更频率与团队归属：领域模型、网络契约、校验规则、实验开关这类变化慢、跨端必须一致的放共享层；权限流程、后台任务、推送、深链入口这类强平台语义的留在壳层。判断标准是「这段代码多久改一次、改的时候谁要跟着发版」。还有一个反向指标：如果共享模块的 PR 平均要两天以上才能合并，说明边界太粗或所有权不清，而不是代码质量问题。",
      },
      {
        type: "table",
        headers: ["内容", "建议归属", "理由", "常见反例"],
        rows: [
          ["领域模型与校验", "共享层", "两端必须一致，变化慢", "各写一套规则，边界值不一致"],
          ["网络契约与序列化", "共享层", "字段语义统一，便于测试", "两端各自定义 DTO"],
          ["设计系统与基础组件", "共享或各自实现", "看 UI 方案是否统一", "强行共享导致两端都不像原生"],
          ["权限、推送、后台任务", "平台壳层", "强平台语义，系统接口差异大", "在 common 里塞满平台判断"],
          ["导航与页面生命周期", "平台壳层", "返回栈与系统行为绑定", "共享导航导致手势与深链错乱"],
        ],
      },
      {
        type: "p",
        text: "接口放 common、实现放平台，通常比到处 expect/actual 更好维护：common 只依赖接口，测试时替换成 fake，平台侧实现可以独立演进，也不会因为一个 expect 改动迫使所有 target 重新编译。expect/actual 适合「必须存在的平台原语」，比如时钟、UUID、日志、文件路径；有多个实现的业务能力用接口注入更灵活。混用本身不是问题，问题是没有统一标准，新人无法判断某段代码为什么用这种写法。我的团队规则是：能在 common 里用接口表达的，一律不用 expect/actual，只有无法用接口抽象的进程级能力才例外。接口粒度也要控制：一个接口十个方法，平台实现会被迫写一堆空方法，按用例拆成多个小接口更合适。",
      },
      { type: "h", text: "版本矩阵与交付流水线" },
      {
        type: "p",
        text: "Kotlin、AGP、Compose Multiplatform、Xcode、Gradle 五者互相约束，而且约束关系会随版本变化。Kotlin 2.0 之后 Compose 编译器插件随 Kotlin 发布，版本错配的报错往往指向插件而不是具体 API；AGP 的 compileSdk 与 Gradle 版本有硬性区间；iOS 侧还受 Xcode 与 Swift 版本影响。把这些集中写进 libs.versions.toml，再用 convention plugin 固化编译选项与测试依赖，是唯一能长期维护的方式。散落在各模块 build.gradle.kts 里的版本号，半年后一定对不上，而且没人敢删。convention plugin 还有一个隐性收益：升级时只改一处，CI 立刻能告诉你哪个模块不兼容，而不是等到出包才发现。升级要分批：先在一个 App 上验证，再推另一个；两个 App 同时炸会让回滚决策变得非常困难。版本矩阵的验证也应该自动化，一组编译任务跑完就能确认组合可用，而不是靠人肉记忆。",
      },
      {
        type: "code",
        title: "用 convention plugin 固化共享配置",
        language: "kotlin",
        code: `// build-logic/src/main/kotlin/kmp.library.gradle.kts
plugins {
    id("org.jetbrains.kotlin.multiplatform")
    id("com.android.library")
}

kotlin {
    jvmToolchain(17)
    androidTarget()
    iosArm64()
    iosSimulatorArm64()
}

android {
    namespace = "com.example.shared"
    compileSdk = 35
    defaultConfig { minSdk = 26 }
}`,
      },
      {
        type: "code",
        title: "按 target 拆分的流水线",
        language: "yaml",
        code: `jobs:
  shared:
    runs-on: macos-14
    steps:
      - uses: actions/checkout@v4
      - uses: gradle/actions/setup-gradle@v4
      - name: Cache Kotlin/Native toolchain
        uses: actions/cache@v4
        with:
          path: ~/.konan
          key: konan-\${{ hashFiles('gradle/libs.versions.toml') }}
      - run: ./gradlew :shared:allTests :shared:apiCheck --no-daemon`,
      },
      {
        type: "p",
        text: "流水线要按 target 矩阵拆：Android 与 JVM 在 Linux 上跑，iOS 必须在 macOS 上跑，konan 工具链与 Gradle 缓存都要显式缓存，否则每次全量编译能把流水线拖到几十分钟。iOS 模拟器测试成本高，通常只在主干与发布分支跑全量，PR 只跑共享层单测与 Android 侧。缓存也要能失效：libs.versions.toml 变化时 konan 与依赖缓存必须重建，否则会出现本地能编、CI 编不过的幽灵问题。发布要考虑 ABI：共享库用语义化版本，binary-compatibility-validator 生成 api dump 并在 CI 校验，破坏性变更走 Deprecated 的 WARNING、ERROR、HIDDEN 三级阶梯，让下游有时间迁移而不是被迫同时升级。发布流程上还要固定「先升共享库、再升 App」的顺序，中间保留可回滚的 tag，出问题能退回到上一组验证过的组合。发布节奏上，共享库的版本号应该独立于 App 的版本号；把两者绑在一起，会让回滚与热修复变得不可能。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先量化，再共享",
        text: "共享率不是目标。用缺陷归属（跨端 bug 占比）、构建时长、发版阻塞天数、同一需求的交付时间四个指标来衡量，才能判断一次共享是赚了还是赔了。没有基线就不要谈收益。",
      },
      {
        type: "p",
        text: "原生能力接入有三条路：expect/actual、接口加平台注入、独立插件包。前两条适合项目内，第三条适合跨项目复用。插件包的难点在构建集成：Android 侧要 aar 与 consumer-rules，iOS 侧要 XCFramework 加 SPM 的 binaryTarget 或 CocoaPods 描述，任何一处版本不对都会在宿主工程里表现为「找不到模块」。这类问题最耗时的不是写代码，而是把构建产物正确塞进两个宿主的构建系统，所以插件包的模板与验证脚本要一次做好，后面每个新插件都受益。可观测性必须在 common 层定义契约：日志分级、事件名、用户属性、trace id。否则 Android 的 Crashlytics 与 iOS 的 MetricKit 各说各话，同一个线上问题要在两套后台里对时间线。Kotlin/Native 的崩溃栈需要 dSYM 才能符号化，Kotlin 帧显示为 kfun: 开头，没符号化就只能看到地址；Android 侧的混淆映射同理。指标上除了崩溃率，还要看启动耗时、掉帧率与首屏就绪时间，这些才是用户真正感知到的部分。指标口径要在 common 层对齐，例如「启动耗时」统一定义为进程创建到首个可交互帧，否则两端的数字根本不可比。插件包的接口也要尽量窄：一个插件只做一件事，暴露的方法越少，升级时的兼容负担越小。可观测性最怕归因断裂：没有统一的 trace id，跨端问题永远只能靠猜。覆盖率也要看口径：commonTest 里的纯函数测试再多，也覆盖不到平台集成路径，真正的信心来自端到端冒烟。这条原则同样适用于文档，写清楚「哪些组合验证过」，比写一百页架构说明更有用。",
      },
      {
        type: "p",
        text: "仓库结构上，单仓多模块加 composite build 适合共享代码频繁协作的团队：build-logic 作为 included build，公共配置只写一次；CI 用 git diff 判断受影响模块，只跑相关的测试与构建，否则单仓会慢到没人愿意提交。多仓则在权限与发布节奏上更清晰，代价是跨仓改动要开多个 PR，版本对齐靠发布流程而不是同一次提交。选择哪种取决于团队规模与发布耦合度，而不是哪种更时髦；多数中等规模团队最终会落在「单仓 + 严格模块边界 + CODEOWNERS」这个折中上，因为它同时解决了协作效率与责任归属。模块边界要用构建约束而不是口头约定：用 api 与 implementation 区分依赖暴露，禁止跨模块直接引用实现类，否则「分层」很快会退化成一张网。仓库结构还要配套权限：谁能改 build-logic、谁能发版，必须比代码所有权更严格，因为构建配置的影响面是整个仓库。边界、版本、归因这三件事做好，技术选型的容错空间会大很多；反之，再好的框架也会被工程问题拖垮。",
      },
      {
        type: "list",
        items: [
          "把共享模块做成什么都装的抽屉：任何改动都触发两端发版",
          "版本号散落在各模块：升级时没人知道哪个组合是验证过的",
          "CI 不缓存 konan：每次冷编译，反馈时间以小时计",
          "插件包只提供源码不提供产物：宿主工程集成成本转嫁给使用方",
          "崩溃日志不符号化：Native 栈全是地址，线上问题无法定位",
          "共享模块没有 api dump：别人删了一个符号，下游出包时才报错",
          "CI 缓存不随版本失效：本地与流水线编出不同产物，排查方向被带偏",
        ],
      },
    ],
    interview: [
      {
        q: "跨端项目里，你怎么决定哪些代码放进共享层？",
        a: "我用三个问题筛：这段逻辑两端是否必须有完全相同的行为、它多久改一次、改动时是否要求两端同时发版。三个答案都指向「必须一致且变化慢」时才放共享层，比如领域模型、校验规则、网络契约。变化快或强平台语义的留在壳层，比如权限引导、推送、后台任务。另一个判断依据是团队归属：如果一段代码主要由 iOS 同学维护，放进共享层反而会降低效率。边界定错比技术选错更难挽回，因为它会固化成组织流程。",
        level: "高频",
      },
      {
        q: "为什么说版本矩阵是跨端项目最大的隐性债？",
        a: "因为约束是网状的而不是线性的：Kotlin 版本决定 Compose 编译器插件版本，AGP 决定 Gradle 区间与 compileSdk，Xcode 决定 Swift 与 framework 的兼容窗口，任何一个升级都会牵动其他几个。更麻烦的是错配往往不报「版本不对」，而是报某个 API 找不到或链接失败，排查成本很高。控制手段是把版本集中到 catalog 与 convention plugin，并在 CI 里固定一组验证过的组合。没有这层约束，半年后没人说得清哪个组合真的能出包。",
        level: "高频",
      },
      {
        q: "iOS 与 Android 的 CI 应该怎么拆？成本怎么控制？",
        a: "按 target 拆而不是按仓库拆：Android 与 JVM 任务跑 Linux，iOS 编译与模拟器测试跑 macOS，两者共享同一份 Gradle 缓存与 konan 工具链缓存。成本控制靠三件事：PR 只跑受影响模块的单测，主干跑全量，发布分支跑真机冒烟；iOS 模拟器测试用固定机型与系统版本，避免矩阵爆炸；把 konan 与 Gradle 缓存做成跨 job 复用，冷启动时间能从小时级降到分钟级。这些优化的前提是模块边界清晰，否则「受影响模块」根本算不出来。",
        level: "进阶",
      },
      {
        q: "共享库怎么做 ABI 兼容与弃用管理？",
        a: "先把公共 API 显式化：用 api dump 工具把签名固化成文件，CI 里比对，任何变化都要显式批准。破坏性变更走三级弃用：先标 WARNING 并给出替代方案，下一个大版本升到 ERROR，再下一个版本 HIDDEN 移除。这样下游有两个版本窗口迁移，而不是被迫同步升级。版本号按语义化规则，预发布版本允许破坏性变更但要在文档里写清楚。最后，内部实现一律 internal，避免无意中把实现细节变成公共契约，这类泄漏是最难回收的技术债。",
        level: "进阶",
      },
      {
        q: "设计一个跨端项目的可观测性方案。",
        a: "在 common 层定义最小契约：结构化日志（级别、事件名、属性）、指标（启动、帧率、接口耗时）、以及贯穿请求的 trace id。平台侧各自接原生能力：Android 用 Crashlytics 或自建上报，iOS 用 MetricKit 加崩溃收集，两边都把 trace id 带进上报，后端才能把一次用户操作的两端日志串起来。崩溃符号化要提前做：Native 的 dSYM、Android 的 mapping 文件都要在发布流水线里归档，否则线上栈不可读。日志还要做采样与脱敏：全量上报会打爆后端，敏感字段必须在 common 层就过滤掉，而不是指望各平台自觉。最后定义几个用户可感知的核心指标并设告警阈值，而不是只盯崩溃率。",
        level: "系统",
      },
      {
        q: "单仓还是多仓？你怎么选，怎么防止单仓变慢？",
        a: "看发布耦合度与团队规模：共享代码频繁协作、需要原子提交时选单仓；团队与权限边界清晰、发布节奏独立时多仓更省心。单仓变慢的根因通常不是仓库大，而是每次 CI 都全量构建。解法是三步：用 git diff 计算受影响模块，只跑相关任务；把公共构建逻辑抽到 build-logic 的 included build，避免重复配置；缓存依赖与编译产物，并给缓存命中率设监控。再加 CODEOWNERS 明确模块负责人，避免「谁都能改、谁都不负责」。做到这些，单仓在中等规模下反而比多仓更快。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "以下哪类内容最适合放在共享层？",
        options: ["推送权限引导流程", "领域模型与校验规则", "页面导航与返回栈", "后台任务调度"],
        answer: 1,
        explanation: "领域模型与校验规则要求两端行为完全一致且变化慢，适合共享；其余三项强依赖平台语义与系统接口，留在壳层更稳。",
      },
      {
        q: "binary-compatibility-validator 在 CI 里的作用是？",
        options: ["检查二进制体积", "比对公共 API 签名，变化即失败", "生成混淆规则", "校验 framework 架构切片"],
        answer: 1,
        explanation: "它把公共 API 固化成 dump 文件，签名变化会让校验失败，迫使作者显式确认这是否是有意的破坏性变更。",
      },
      {
        q: "单仓 CI 变慢，最有效的第一步是？",
        options: ["换更快的机器", "按 git diff 只构建受影响模块", "拆成多仓", "关闭测试"],
        answer: 1,
        explanation: "全量构建是根因，先做受影响模块的增量构建与缓存复用，收益最大且不改变仓库结构。",
      },
    ],
  },
];
