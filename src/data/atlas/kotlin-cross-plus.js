// Native Atlas · Kotlin / KMP / 跨端工程（扩展篇）
// 口径与 kotlin-cross.js 一致：机制解释 + 兼容性边界 + 构建/运行期权衡 + 失败模式。
// 8 个章节：Kotlin 与 KMP 与 跨端工程 各 4 章，每章 5 条检查，keyPoint 0..4 各一条。
// domainId 统一为 kotlin-cross，由 atlas/index.js 合并进同一领域。

export const KOTLIN_CROSS_PLUS_TOPICS = [
  {
    id: "kotlin-inline-reified",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "inline 与 reified 的工程边界：调用点注入的收益与账单",
    subtitle: "把「零成本」拆成字节码体积、ABI 承诺与增量编译三笔账。",
    minutes: 38,
    difficulty: 3,
    tags: ["inline", "reified", "abi", "incremental-build", "dsl"],
    keyPoints: [
      "inline 把函数体复制进每个调用点：省掉 lambda 对象与调用帧，换来按调用点线性增长的字节码",
      "reified 只能靠调用点固化类型常量实现，所以类型必须在编译期可见、函数必须内联",
      "public inline 是一份二进制承诺：函数体一改，所有下游模块都要重编",
      "crossinline 与 noinline 调整的是控制流与逃逸规则，不是性能开关",
      "是否值得内联要用分配采样、方法数与增量构建时间来判定，而不是凭函数长短",
    ],
    sections: [
      {
        type: "p",
        text: "inline 在 Kotlin 里长期被当成性能开关，但它真正改变的是调用约定：函数体连同 lambda 一起被复制到调用点，类型实参被固化成常量，控制流可以跨函数返回。收益发生在运行期，账单却开在别处——字节码体积、二进制兼容和增量编译时间。所以工程判断要从「这个函数小不小」升级为「调用点多不多、是否需要 reified、会不会把 ABI 焊死」。这三问的答案一旦写进公共 API，就很难在不升大版本的前提下收回。",
      },
      { type: "h", text: "调用点注入：inline 改写了什么" },
      {
        type: "p",
        text: "编译后的 inline 函数依然存在，只是函数体被复制进每个调用点：lambda 参数变成一段局部代码，捕获的变量提升为局部变量，函数调用帧消失。由此产生三个可观察的结果。第一，lambda 不再生成 Function 对象，热路径上的分配下降；第二，return 可以直接跳出发起调用的函数，这是编译器优化给不了的语义；第三，每个调用点一份字节码，方法数、安装包体积与 JIT 编译预算随调用点线性增长。约束同样具体：public inline 不能访问 private 成员，因为代码会被复制到别的模块，编译器在声明处就直接拒绝；调试栈里出现合成帧，断点位置与源码不再一一对应；inline 函数不能递归调用自己。还有一个容易忽略的组合：suspend inline 能省掉一层状态机，但函数体一旦变大，重建范围也跟着变大。JIT 侧也有代价：方法体被展开后处处变大，可能超过内联阈值，热点方法的编译预算被摊薄，收益未必比一次普通虚调用更好。",
      },
      {
        type: "code",
        title: "三种典型写法：计时包装、crossinline 限制与 reified 取类型",
        language: "kotlin",
        code:
          "inline fun <T> measured(label: String, block: () -> T): T {\n" +
          "    val begin = System.nanoTime()\n" +
          "    try {\n" +
          "        return block()                        // 允许非局部 return\n" +
          "    } finally {\n" +
          "        println(label + \" cost=\" + (System.nanoTime() - begin))\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "// lambda 会被交给另一层上下文，必须禁止非局部返回\n" +
          "inline fun retry(times: Int, crossinline attempt: () -> Unit) {\n" +
          "    repeat(times) { attempt() }\n" +
          "}\n" +
          "\n" +
          "// reified 只在 inline 里成立：类型实参在调用点被写成常量\n" +
          "inline fun <reified T : Any> Map<String, Any>.typed(key: String): T {\n" +
          "    val raw = this[key] ?: error(\"missing \" + key)\n" +
          "    return raw as? T ?: error(\"type mismatch on \" + key)\n" +
          "}",
      },
      { type: "h", text: "reified 的成立条件与替代方案" },
      {
        type: "p",
        text: "reified 的实现方式决定了它的边界：编译器必须在调用点看到具体类型，才能把类型实参写成常量塞进函数体。由此推出三类不可用——类型参数属于类而不属于函数（泛型类的方法里没有可注入的调用点）、类型来自运行期字符串或配置、以及只保留二进制签名而看不到调用点源码的场景。这不是实现缺陷，而是编译期注入的必然后果。需要运行期类型信息时要换工具：显式传 KClass、用匿名子类保留泛型签名（TypeToken 那一类做法），或者让框架在编译期为每个类型生成序列化器。kotlinx.serialization 选最后一条，代价是每个泛型入口都要能拿到 serializer，收益是 Native 与 JS 上不依赖反射也能工作。还有一个常见误区是把 reified 当成路由表，以为类型安全能延伸到反射注册——类型安全只到编译期，注册表仍然要靠注解扫描或显式登记来建。替代方案越重，越说明这个 API 的方向可能错了：把类型参数或解析器移到调用方，比让库去猜类型更稳。",
      },
      {
        type: "table",
        headers: ["写法", "类型信息来源", "运行期可用", "主要问题"],
        rows: [
          ["inline + reified", "调用点固化的类型常量", "函数体内可用", "类级泛型与运行期字符串用不了"],
          ["显式 KClass 参数", "调用方传入", "可用", "每个调用点都要写，容易漏传"],
          ["匿名子类保留签名", "TypeToken 一类捕获", "可用", "依赖反射，Native 与 JS 不可用"],
          ["编译期生成序列化器", "编译器插件产物", "可用", "构建变慢，泛型入口要传 serializer"],
          ["字符串类名 + 反射", "运行期解析", "可用", "混淆后失效，首次调用成本高"],
        ],
      },
      {
        type: "p",
        text: "选择顺序可以按「信息从哪来」排：能在编译期确定的走 reified，需要调用方声明的传 KClass，需要跨进程或跨语言的用显式序列化器，只有调试与脚本场景才动字符串类名。顺序反了就会出现「为了省一个参数而让整个模块内联」的连锁反应，最终连混淆配置都要跟着改。",
      },
      { type: "h", text: "构建代价与判断标准" },
      {
        type: "p",
        text: "public inline 还是一份二进制承诺：函数体被复制进下游模块的字节码，任何一行改动都会让所有调用点重新编译，而下游拿到的行为在编译那一刻就固定了——只升级库不重编调用方，跑的是旧函数体的副本。这解释了两个常见现象：修复 inline 函数里的 bug 必须推动所有依赖方重编；在 inline 里调用实验性 API，等于把实验性签名暴露给每一个调用点。需要复用又不想扩大暴露面时，用 @PublishedApi internal 把辅助声明标记为可被内联引用，它仍是内部 API，但会进入二进制签名，改名同样是破坏性变更。横切能力也会失效：在 inline 函数上挂注解做事务、埋点或权限校验不会生效，因为 AOP 代理拦截的是方法调用，而调用点已经被展开成一段代码。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "小函数才配 inline",
        text: "内联的收益是省掉一次分配和一次调用，成本是按调用点复制的字节码与重编范围。函数超过十来行、或者一年要改好几次，收益基本被构建成本吃掉；真正值得内联的是那些又小又稳、且在采样里能看到 lambda 分配的高阶函数。",
      },
      {
        type: "p",
        text: "构建侧的账单更直观：inline 函数体变化会触发整个模块及其下游的重编，多模块项目里一次小改动可能换来几分钟的 CI 时间。把大段逻辑塞进 inline，等于把模块之间的依赖从「签名」升级成「实现」，并行编译的收益被吃掉大半。判断标准因此可以量化——这个函数一年改几次、有多少调用点、一次全量重编要多久。模块化设计可以主动化解这类成本：把可变逻辑收敛到普通函数，inline 只留一层薄壳负责接收 lambda 并转发，函数体变化就不会牵动整个下游。落地顺序建议是：先用普通高阶函数把语义写清楚，用分配采样确认 lambda 分配真的落在热路径上，再决定是否内联；需要类型令牌时优先显式传 KClass 或编译期生成，而不是把整个函数变成 inline；确实要内联的公共 API，把辅助逻辑收进 @PublishedApi internal，并接受它带来的二进制约束。反过来的顺序——先到处 inline、出了问题再解释构建为什么变慢——通常会在第一次大版本升级时集中还债。把这三问写成 PR 模板里的一行检查项，比事后开一次性能评审更有效。",
      },
    ],
    interview: [
      {
        q: "inline 在字节码层面到底改了什么？为什么只有它能做非局部返回？",
        a: "它把函数体连同 lambda 参数一起复制到每个调用点：lambda 变成一段局部代码，捕获变量提升为局部变量，Function 对象与调用帧都消失。非局部返回之所以成立，是因为控制流根本没有跨函数——return 就在发起调用的那个函数体里，编译器把它编译成对该函数的返回指令。任何运行期优化都做不到这一点，因为优化不能改变语义作用域。代价是每个调用点一份字节码，public inline 还限制了 private 访问，所以它适合「小、稳定、调用点多」的高阶函数。",
        level: "高频",
      },
      {
        q: "reified 为什么必须配合 inline？哪些场景注定用不了？",
        a: "reified 的实现就是「在调用点把类型实参写成常量再复制进函数体」，因此编译器必须看到具体类型，函数必须内联。用不了的场景都由这条推出：类级类型参数没有可注入的调用点；类型来自运行期字符串或配置；只保留二进制签名、看不到调用点源码的跨模块调用；以及构造函数、属性、注解参数这些必须在声明处确定类型的位置。需要运行期类型时应该显式传 KClass 或使用编译期生成的序列化器，而不是硬把函数改成 inline。",
        level: "高频",
      },
      {
        q: "public inline 改动一行，为什么要求下游全部重编？",
        a: "因为函数体被复制进了下游模块的字节码，下游编译时就把当时的实现固化下来了。升级库但不重编调用方，运行的是旧副本，bug 修复不会生效。这也是为什么 inline 的改动在语义上等同于 ABI 改动，语义化版本里应当按兼容性变更处理。需要共享内部实现又不想暴露，可以用 @PublishedApi internal，但它的名字同样进入二进制签名，重命名依旧是破坏性变更。",
        level: "进阶",
      },
      {
        q: "crossinline 与 noinline 分别解决什么问题？",
        a: "crossinline 用于「lambda 会被传到另一个执行上下文」的场景，它禁止非局部返回，因为控制流会跨越不该跨越的栈帧；noinline 则是让 lambda 继续作为对象存在，可以被保存、传递或返回，代价是恢复分配。两者都不是性能开关，而是对 lambda 用法施加的约束，编译器据此决定能否安全地复制代码。选错的表现通常是编译错误（不允许非局部返回）或行为不符合预期（lambda 在另一个线程执行时仍试图返回到调用者）。",
        level: "进阶",
      },
      {
        q: "一个公共库要不要把 DSL 全写成 inline？你会怎么评估？",
        a: "我会按三件事评估：调用点的规模（库的调用点在下游，数量不可控）、函数体的稳定性（DSL 往往改得频繁）、以及是否真的需要 reified 或非局部返回。DSL 的正确做法是把重逻辑放在普通函数里，inline 只包一层薄壳负责接收 lambda 并转发，这样大部分实现不进调用点字节码。全量内联的后果是下游每次升级都全量重编、包体积随调用点膨胀、私有实现被迫公开，收益却只是省掉几次 lambda 分配。",
        level: "系统",
      },
      {
        q: "如果性能团队要求把所有高阶函数都内联，你怎么回应？",
        a: "先接受目标，再换指标：让他们给出分配采样与方法数、包体积、增量编译耗时的基线数据，然后只对「采样里确实存在 lambda 分配、且调用点有限」的函数做内联，改完用同一套数据回归。多数情况下收益集中在少数几个热点上，全量内联反而会因为方法数上涨、JIT 预算摊薄、构建变慢而净亏。可以给出的替代方案是局部优化加架构调整，例如把每帧调用的 lambda 改成复用的回调对象或状态机，消除分配而不是消除调用。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "inline 函数体被复制到调用点，下列哪一项不是它的直接后果？",
        options: [
          "lambda 不再生成 Function 对象",
          "lambda 内可以使用非局部 return",
          "跨模块调用时下游不再需要重新编译",
          "方法数随调用点数量增长",
        ],
        answer: 2,
        explanation: "函数体被复制进下游字节码，所以下游必须重编才能拿到新实现；其余三项都是内联的直接结果。",
      },
      {
        q: "在泛型类的方法里写 T::class 会失败，根本原因是？",
        options: ["类级类型参数没有调用点可供固化", "忘记给函数加 reified 标注", "Kotlin/Native 不支持反射", "T 没有继承 Any"],
        answer: 0,
        explanation: "reified 依赖调用点注入类型常量，类级类型参数在声明处就固定，没有调用点可以写入，因此只能通过 KClass 参数或反射获取。",
      },
      {
        q: "@PublishedApi internal 的作用是？",
        options: [
          "让 internal 函数可以被 Java 直接调用",
          "跳过增量编译直接发布",
          "允许 public inline 引用它，并让它进入二进制签名",
          "把它标记为稳定 API",
        ],
        answer: 2,
        explanation: "public inline 的代码会被复制到下游，必须能引用到被调用的声明，@PublishedApi 放开这个限制，同时把该声明纳入二进制兼容性约束。",
      },
    ],
  },
  {
    id: "kotlin-value-class",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "value class 的装箱地图：擦除条件、mangling 与边界转换",
    subtitle: "类型安全能不能落地，取决于它有没有越过擦除边界。",
    minutes: 36,
    difficulty: 3,
    tags: ["value-class", "inline-class", "mangling", "jvm-abi", "serialization"],
    keyPoints: [
      "value class 只在底层类型足以表达语义的位置被擦除，其余位置静默装箱",
      "可空、泛型实参、接口引用与数组是四个稳定装箱点，热路径要单独测",
      "JVM 上的方法名 mangling 让 Java 与反射看不到原签名，边界必须提供桥接",
      "value class 没有引用身份，=== 编译不过，基于同一性的缓存与去重会失效",
      "序列化、数据库列与跨端 ABI 只认底层值，映射层要重新做校验",
    ],
    sections: [
      {
        type: "p",
        text: "value class 常被说成零开销的类型包装，但擦除是有条件的：编译器只在底层类型足以表达语义的位置去掉包装。一旦进入可空、泛型、接口或数组位置，对象就悄无声息地回来了。这类类型在领域模型里很自然，真正的问题是它在哪些边界上会退化成裸值。更麻烦的是 JVM 上的方法名 mangling 与缺失的引用身份——它们不影响 Kotlin 内部的正确性，却会卡住 Java 调用、反射与缓存设计。",
      },
      { type: "h", text: "擦除发生在哪些位置" },
      {
        type: "p",
        text: "单属性是硬约束：value class 只能有一个 val，需要多字段就退回普通类，硬凑成嵌套 value class 只会让装箱点变多。底层类型还必须能完整表达语义，否则可空位置无法用 null 表示缺失——UserId? 因此必然装箱成一个包装对象，热路径上大量可空 ID 会让收益归零。同理，作为泛型实参、接口类型引用或放进数组时，编译器必须保留对象身份才能通过类型检查。init 里的校验会被编进所有构造路径，装箱与拆箱两条都会执行，不要把重活放进去。擦除也并不总是彻底的：包装值先存进字段、再在另一个方法里读出时，装箱对象可能被保留到方法结束，逃逸分析未必消得掉。验证方式很具体：反编译看方法签名里是否还出现包装类型，或者用分配采样看热路径上是否仍有该类的实例。这两条检查应该在引入时做一次，之后每次升级编译器都复测，因为装箱策略会随版本变化。",
      },
      {
        type: "code",
        title: "擦除、装箱与 JVM 侧的桥接",
        language: "kotlin",
        code:
          "@JvmInline\n" +
          "value class UserId(val raw: Long) {\n" +
          "    init { require(raw > 0) }\n" +
          "}\n" +
          "\n" +
          "@JvmInline\n" +
          "value class Email private constructor(val raw: String) {\n" +
          "    companion object {\n" +
          "        fun parse(text: String): Email? =\n" +
          "            if (text.contains(\"@\")) Email(text) else null\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "fun load(id: UserId): Long = id.raw            // 擦除成 long\n" +
          "fun loadAll(ids: List<UserId>): Int = ids.size // 装箱\n" +
          "\n" +
          "// Java 侧看到的是 mangled 名字，用 @JvmName 给一个可读的桥接\n" +
          "@JvmName(\"loadAsLong\")\n" +
          "fun loadBridge(id: UserId): Long = id.raw",
      },
      { type: "h", text: "mangling、身份与可观测性" },
      {
        type: "p",
        text: "mangling 是为了避免与接受底层类型的重载冲突：fun load(id: UserId) 与 fun load(raw: Long) 在 JVM 上签名相同，编译器只能给前者加后缀（形如 load-<hash>）。结果是 Java 按原名调不到，反射也找不到预期方法名，依赖方法名的框架——某些序列化器、Mock 工具、AOP 代理——会集体失灵。折中做法是把类型安全留在 Kotlin 内部，在 Java 边界用 @JvmName 提供普通签名的桥接函数，或直接接受裸类型。身份问题更隐蔽：value class 没有稳定的对象身份，=== 直接编译不过，用对象同一性做缓存键、去重与幂等判断的逻辑全部失效；equals 与 hashCode 按底层值生成，所以缓存键要改成按值比较的容器。这两个问题叠在一起时最典型的表现是：单元测试全绿，接入方一调就报找不到方法，或者缓存命中率莫名其妙掉到零。",
      },
      {
        type: "table",
        headers: ["位置", "是否装箱", "原因", "对策"],
        rows: [
          ["非空参数与返回值", "否", "底层类型足以表达语义", "放心用，注意方法名 mangling"],
          ["可空类型 UserId?", "是", "null 需要与合法值区分", "改用哨兵值或非空设计"],
          ["泛型实参 List<UserId>", "是", "擦除后无法区分元素类型", "接受成本，避免放进热路径"],
          ["作为接口类型引用", "是", "需要虚分派", "在接口边界转成具体类型"],
          ["放进数组", "是", "数组元素类型必须统一", "用 LongArray 等原始数组"],
        ],
      },
      {
        type: "p",
        text: "还有一个副作用值得单独说：value class 的 toString 默认只打印包装值，日志里两个不同类型的 ID 看起来一模一样，排查时容易把订单号和用户号看串。需要区分时要么覆写 toString 带上类型前缀，要么在日志里显式标注字段名。测试侧也有影响，断言相等时比较的是底层值，把用户 ID 传进订单接口这类类型错误不会被断言抓住，所以关键边界上仍要保留一条编译期就能挡住的类型测试。跨语言边界同理：ObjC 头文件里看不到类型名，Swift 侧只能按底层类型处理，任何类型约束都要靠命名与文档补回来。",
      },
      { type: "h", text: "边界处如何转换" },
      {
        type: "p",
        text: "序列化与存储是最容易翻车的地方。多数序列化器按底层类型写值，这本身没问题，但反序列化时要么走装箱构造、要么跳过 init 校验，两条路径的校验强度不同，脏数据可能绕过 require。数据库同理：schema 里没有 value class 的位置，只能存底层值，再在映射层重新构造并校验；一旦映射层漏掉校验，脏数据就带着「类型正确」的外观流进业务。跨端更明显：导出到 ObjC 头文件时，多数工具链按底层类型导出，Swift 侧完全看不到类型区分，类型安全只在 Kotlin 内部成立。这些都不是 bug，而是擦除的必然后果；可接受的做法是划清边界——内部用 value class 表达约束，边界处显式转成底层类型并集中校验。真正的工程动作不是「用上 value class」，而是「定义清楚哪些层允许出现裸值」。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "运行期没有类型可查",
        text: "擦除之后，底层类型相同的两个 value class 在运行期无法区分，崩溃报告、埋点与日志里只会看到裸值。需要靠它做路由、反射或 schema 的地方，应该显式携带类型标记，而不是指望运行时拿到类名。",
      },
      {
        type: "p",
        text: "引入时机可以按三条判断：是否单字段、是否只在模块内部高频传递、是否不会成为公共 API 的签名。三条都成立时收益最干净；只要一条不成立，就要先算装箱与互操作的成本。标准库的 Duration 与 UInt 是正面样例——值域明确、运算封闭、边界处有显式转换；反例是把带单位的金额做成 value class，却又到处传 BigDecimal，既付了装箱又没拿到类型安全。真要落到团队规范上，可以约定「ID 与单位类型必须用 value class，DTO 与对外 API 不用」，这样既拿到内部约束，也不把 mangling 与装箱成本扩散到边界。把这条规范写进 review checklist，比事后追查类型混用便宜得多。若团队已经有统一的 DTO 层与映射层，value class 最适合待在「领域逻辑」这一段，两侧都是明确的转换点，收益与成本都容易度量。",
      },
    ],
    interview: [
      {
        q: "value class 在哪些位置会装箱？为什么这些位置无法避免？",
        a: "四个稳定位置：可空类型、泛型实参、接口类型引用、数组元素。原因是擦除后底层类型无法表达「这不是裸值」的语义——可空位置需要 null 与合法值并存，泛型与接口需要保留对象身份才能做类型检查与虚分派，数组要求元素类型统一。此外，跨模块以非内联方式传递、装箱后放进集合等操作也会产生包装对象。它不能彻底避免，因为擦除的前提就是「底层类型足够表达语义」，条件不成立时只剩装箱一条路。",
        level: "高频",
      },
      {
        q: "mangling 是什么？为什么它会影响 Java 互操作？",
        a: "mangling 是编译器为避免 JVM 签名冲突，给接收 value class 的函数名加后缀的机制：fun load(id: UserId) 与 fun load(raw: Long) 在字节码层面都是 (J)V，只能靠改名区分。Java 侧因此找不到 load，只能调用 load-<hash> 这种非法标识符，反射按名字也查不到。工程上的解法是在边界用 @JvmName 提供接收底层类型的桥接函数，或者干脆不把 value class 放进对外 API。它不影响 Kotlin 内部调用，这也是它容易被忽视的原因。",
        level: "高频",
      },
      {
        q: "value class 为什么没有引用身份？这对缓存意味着什么？",
        a: "因为它在多数位置被擦除成底层值，没有独立的对象头，自然谈不上地址同一性；即使装箱，两次构造也可能产生两个不同实例。所以 === 被编译器直接禁止，用对象身份做键的缓存、去重与幂等表都会失效。替代方案是按值比较：用底层值或 data class 当缓存键，用 equals 语义而不是引用语义做判重。涉及并发去重时还要注意，按值比较需要保证键的不可变性与哈希稳定。",
        level: "进阶",
      },
      {
        q: "把 value class 用在序列化与数据库映射上要注意什么？",
        a: "核心是「边界只认底层值」。序列化时多数框架写的是底层类型，反序列化可能绕过构造器直接写字段，于是 init 校验被跳过；数据库列没有 value class 的位置，只能存底层值，读回来必须在映射层重新构造并校验。稳妥做法是显式提供序列化器或映射函数，把校验集中在边界，并给脏数据准备明确的失败路径。不要把校验只放在 init 里就认为万事大吉，绕过构造器的路径依然存在。",
        level: "进阶",
      },
      {
        q: "设计一个跨 Kotlin、Java、Swift 的订单号类型，你会怎么做？",
        a: "Kotlin 内部用 value class 包住 String 或 Long，保证不会与用户号混用；对 Java 暴露普通类或顶层函数，因为 mangling 会让 Java 调用体验很差；对 Swift 通过共享模块导出普通类，ObjC 头文件里 value class 通常按底层类型出现，类型区分会消失。三个边界各写一层显式转换与校验，序列化统一走底层值并在反序列化后校验格式。最后用 API dump 工具锁住对外签名，防止内部类型意外泄漏到公共 API。",
        level: "系统",
      },
      {
        q: "什么时候不该用 value class？",
        a: "三种情况不用：需要多字段的类型（只能退回普通类，硬凑嵌套只会增加装箱）、需要反射或运行期类型区分的场景（擦除后拿不到类名）、以及以 Java 或 Swift 为主要调用方的公共 API（mangling 与类型擦除会抵消收益）。另外，如果这个类型在热路径上大量以可空或集合元素形式出现，装箱成本会吞掉全部收益，也应该先测量再决定。判断标准始终是「擦除条件是否成立」，而不是「包装看起来很优雅」。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "value class 只允许一个属性的根本原因是？",
        options: ["JVM 对字段数量有限制", "编译器没有实现多字段版本", "序列化框架不支持多字段", "擦除后必须能映射成单一底层类型"],
        answer: 3,
        explanation: "value class 的收益来自「用底层类型替代包装对象」，多字段就没有单一底层类型可替代，只能退回普通类。",
      },
      {
        q: "Java 代码调用 Kotlin 的 fun load(id: UserId): Long 时会看到什么？",
        options: [
          "正常的 load(long)",
          "带后缀的 mangled 方法名，按 load 调不到",
          "load(UserId) 且需要 new 一个包装对象",
          "编译期直接报错，无法调用",
        ],
        answer: 1,
        explanation: "为避免与接收 long 的重载冲突，编译器给方法名加后缀，Java 只能按 mangled 名字调用，通常需要 @JvmName 桥接。",
      },
      {
        q: "把一个 List<UserId> 传给共享函数，运行期实际形态最可能是？",
        options: ["原始 long 数组", "自动展开成可变参数", "编译失败", "包装对象列表"],
        answer: 3,
        explanation: "泛型实参位置无法擦除，编译器必须装箱才能保留元素类型，集合里存放的是包装对象。",
      },
    ],
  },
  {
    id: "kotlin-flow-operators",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "Flow 操作符的语义：背压、并发与取消的三种取舍",
    subtitle: "操作符不是集合函数，而是给上游套一层收集器。",
    minutes: 40,
    difficulty: 3,
    tags: ["flow", "backpressure", "stateflow", "sharedflow", "flowon"],
    keyPoints: [
      "Flow 是冷的：构建块只在 collect 时执行，每个操作符都在上游套一层收集器",
      "buffer、conflate 与 collectLatest 决定速率不匹配时谁等待、谁丢弃、谁取消",
      "flowOn 只改变上游的上下文，collect 所在的上下文不受影响",
      "StateFlow 合并相等值且必须有初值，SharedFlow 的 replay 决定新订阅者看到什么",
      "热流没有完成语义，泄漏来自作用域与订阅时机，而不是来自操作符",
    ],
    sections: [
      {
        type: "p",
        text: "Flow 的操作符看起来像集合的 map 与 filter，实际形态完全不同：每个操作符都返回一个新的 Flow，收集时才逐层建立一条从上游到下游的通道。真正决定行为的是三件事——速率不匹配时谁等待、上下文在哪里切换、取消如何传到上游。这三件事说不清，就会出现「代码看起来是并发的，实际全程串行」或者「加了 buffer 反而更慢」这类问题。更现实的一点是：Flow 的很多坑不会在单测里暴露，它们只在真机、弱网和高频事件下才显形。",
      },
      { type: "h", text: "冷流与操作符的真实形态" },
      {
        type: "p",
        text: "flow 构建块里是一段 suspend 代码，它不会在创建时执行，而是每次 collect 都重新跑一遍，因此每个收集者拿到的是一条独立的数据流。操作符在这个模型里只是包装：map 返回一个「收集上游、变换、再发给下游」的 Flow，buffer 返回一个中间夹了 channel 的 Flow，flowOn 返回一个把上游切到指定调度器的 Flow。理解这一点就能解释两个常见现象：在 flow 里直接写 withContext 会抛「Flow invariant is violated」，因为上下文必须由 flowOn 声明；而 shareIn 与 stateIn 之所以能变成热流，是因为它们在内部启动了一个上游收集协程，把结果写进共享容器。冷流与热流之间没有魔法，只有「什么时候启动上游」这一条分界线。还有一处容易误解：操作符链并不会自动并行，map 与 filter 都在收集者的上下文里顺序执行，想要并行必须显式引入 channel 或 flatMapMerge。理解这条，就不会用「多加几个操作符」来指望提速。",
      },
      {
        type: "code",
        title: "冷流、buffer 与 flowOn 的作用边界",
        language: "kotlin",
        code:
          "fun ticks(): Flow<Long> = flow {\n" +
          "    var n = 0L\n" +
          "    while (true) {\n" +
          "        emit(n++)\n" +
          "        delay(200)\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "fun consume(): Job = scope.launch {\n" +
          "    ticks()\n" +
          "        .map { it * 2 }\n" +
          "        .buffer(64)                    // 上下游各跑各的\n" +
          "        .flowOn(Dispatchers.Default)   // 只影响 emit 侧\n" +
          "        .collect { value -> println(value) } // collect 仍在调用者上下文\n" +
          "}",
      },
      { type: "h", text: "背压：谁等、谁丢、谁取消" },
      {
        type: "p",
        text: "默认组合是完全串行的：上游 emit 会挂起，直到下游处理完，这本身就是最严格的背压。buffer 在上游与下游之间插入一个有界 channel，让两侧并发跑，代价是内存与「处理的是旧值」的可能；容量给得太大，延迟与内存一起上涨，给小了退化成串行。conflate 更激进，它保留最新值、丢弃中间值，适合「只关心最终状态」的场景，比如进度条。collectLatest 换的是另一种语义：上游来新值时取消上一次尚未完成的处理块，适合搜索联想这类「新输入作废旧请求」的逻辑，但它要求处理块可被取消，阻塞代码不会被打断。时间维度上还有 debounce 与 sample：前者等静默期，后者按固定间隔取样，两者都不改变上游速率，只改变下游看到的值。选择之前先量一下两端耗时：上游每 10 毫秒一个值、下游每 200 毫秒处理一个，buffer 给 4 就够，给 1024 只是把内存当垃圾桶；反过来如果下游偶尔抖动，buffer 反而能削峰。",
      },
      {
        type: "table",
        headers: ["操作符", "速率不匹配时的行为", "典型场景", "代价或风险"],
        rows: [
          ["无操作符", "上游挂起等待下游", "默认，语义最清晰", "慢消费者拖慢整条链"],
          ["buffer(n)", "两侧并发，队列满则上游挂起", "IO 与计算重叠", "内存占用上升，值可能过期"],
          ["conflate", "只保留最新值，中间值丢弃", "进度、状态展示", "丢失中间态，不能用于计数"],
          ["collectLatest", "取消上一次处理块", "搜索联想、取消旧请求", "处理块必须可取消"],
          ["debounce/sample", "按时间窗口过滤", "输入防抖、埋点采样", "引入固定延迟"],
        ],
      },
      {
        type: "p",
        text: "如果需要真正的并发扇出，就不要靠 buffer 硬撑，而要用 channelFlow 或 flatMapMerge 明确表达：channelFlow 提供一个可并发 send 的作用域，退出时自动关闭；callbackFlow 用来把回调式 API 包成 Flow，配 awaitClose 注册与注销监听，忘记 awaitClose 会让上游永远不结束。取消在 channel 边界上是协作式的：下游取消后，send 会抛 CancellationException，上游必须让它继续向上传播，而不是 catch 住当成普通错误。另一个细节是缓冲溢出策略，SUSPEND 是默认值，DROP_OLDEST 与 DROP_LATEST 会静默丢值，只有确认业务能接受才用。callbackFlow 里还要处理 trySend 失败：没有订阅者或缓冲已满时它会直接返回失败，忽略返回值等于静默丢事件。",
      },
      { type: "h", text: "热流与生命周期" },
      {
        type: "p",
        text: "StateFlow 是一个带初值的可观察容器：相同值会被合并，collect 立刻拿到当前值，适合表达 UI 状态。它不适合当事件总线，因为重复的相等值会被吞掉，快速连续的事件会丢。SharedFlow 更底层：replay 决定新订阅者能补收多少历史，extraBufferCapacity 决定没有订阅者或订阅者慢时能缓多少，超出策略同样要显式选择；replay 大于零时，新订阅者会立刻收到历史值，这既是能力也是陷阱——页面重建后可能重复处理旧事件。shareIn 与 stateIn 的 started 参数决定上游何时启动：Eagerly 立刻启动、Lazily 等到第一个订阅者、WhileSubscribed 在最后一个订阅者离开后延时停止，那个超时值决定了旋转屏幕时要不要重建上游——给零会让每次重组都重启网络请求，给五秒能扛住旋转，给无限则永不停止，页面退出后上游还在跑。StateFlow 的初值也要认真选，用 null 或空状态代替「加载中」会让首帧闪一下空列表。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "StateFlow 不是事件总线",
        text: "相等值合并意味着「连续两次相同事件」只剩一次，初值意味着订阅者一定会先收到一个可能过期的值。事件要用 SharedFlow 配 replay 等于零，并在消费侧做一次性处理，否则重复弹窗与重复导航迟早会出现。",
      },
      {
        type: "p",
        text: "选择顺序可以固定下来：UI 状态用 StateFlow，一次性事件用 replay 为零的 SharedFlow，需要并发扇出用 channelFlow，需要把回调包成流用 callbackFlow。生命周期上只用一个原则——收集必须绑定到有明确结束点的作用域，Android 侧用 repeatOnLifecycle，iOS 侧随页面销毁取消，服务端则用请求作用域。测试时把调度器换成 TestDispatcher，虚拟时间能让 delay 与 debounce 瞬间推进；断言用收集到列表再比对，而不是在回调里写断言。线上排查泄漏时先看 Job 树与收集点数量，重复收集通常来自在 Composable 里直接 collect 而没有 remember 或 flowWithLifecycle。还有一类问题是「以为在处理，其实在丢弃」：conflate 之后下游处理慢，日志里看到的值会跳号，误判成上游丢数据。",
      },
    ],
    interview: [
      {
        q: "Flow 是冷的，这句话在实现上意味着什么？",
        a: "意味着 flow 构建块里的代码在创建 Flow 时一行都不会执行，每次 collect 才新建一条执行链：从下游往上游逐层调用 collect，最终触发构建块。所以同一个 Flow 被两个收集者收集会跑两遍，副作用也发生两遍。想共享执行结果必须显式转热：stateIn 或 shareIn 会在内部启动一个上游协程写进共享容器，代价是需要管理它的作用域与启动策略。理解这一点，才能解释为什么「Flow 只在 collect 时耗电」以及为什么冷流天然支持重试。",
        level: "高频",
      },
      {
        q: "buffer、conflate、collectLatest 三者的区别是什么？",
        a: "buffer 让上下游并发，用一个有界队列解耦速率，队列满时上游挂起，值不会被丢弃但可能变旧。conflate 保留最新值、丢弃未处理的中间值，本质是容量为一且溢出策略为丢旧的 buffer。collectLatest 换的是取消语义：新值到来时取消上一次尚未完成的处理块再启动新的，适合「新请求作废旧请求」。三者解决的问题不同：buffer 关注吞吐，conflate 关注延迟与内存，collectLatest 关注结果的有效性。",
        level: "高频",
      },
      {
        q: "flowOn 为什么只影响上游？在 flow 里直接 withContext 会怎样？",
        a: "因为 Flow 的上下文必须在构建时确定，flowOn 的实现是把上游包进一个新上下文再返回，所以它只作用在被它包裹的那一段。直接在构建块里 withContext 会破坏这条约定，运行时会抛「Flow invariant is violated」，因为下游可能在另一个上下文里收集，上下文无法被安全地中途替换。需要在上游切换线程就用 flowOn，需要在下游切换就用 collect 外层的作用域或 onEach 之后再加 flowOn，语义上等价于「只影响上游」。",
        level: "进阶",
      },
      {
        q: "StateFlow 与 SharedFlow 怎么选？StateFlow 会丢事件吗？",
        a: "StateFlow 表达状态：有初值、合并相等值、总是能读到最新值，适合 UI 渲染；SharedFlow 表达广播：replay 与缓冲策略可配，适合事件与多播。StateFlow 会丢事件——连续两次相同的值只会保留一次，而且用 conflate 语义更新，快速连发的中间值可能被跳过。所以导航、弹窗、Toast 这类一次性动作必须用 replay 为零的 SharedFlow 或单独的 Channel，并在消费侧立即消费，否则旋转屏幕或重组就会重复触发。",
        level: "进阶",
      },
      {
        q: "一个页面要同时订阅三个数据源并合并展示，你会怎么设计？",
        a: "我会先分清三个源的关系：需要全部到齐才展示的用 combine，任何一个变化都触发重算；只需要最新的用 combine 加去重；相互独立、谁先到先展示的用 merge。然后把合并结果 stateIn 到页面作用域，配 WhileSubscribed 加超时，避免旋转屏幕重建上游。错误处理按源区分：单个源失败不应该让整条链终止，可以在源头 catch 并转成错误状态，让 UI 显示局部失败。最后用一个 UiState 数据类承载，避免三个 Flow 各自触发一次重组。",
        level: "系统",
      },
      {
        q: "线上出现协程泄漏与 Flow 重复收集，你怎么定位？",
        a: "先量化：给每个作用域起 CoroutineName，用调试探针导出活跃 Job 快照，看数量是否随页面进出单调增长；再抓收集点，重复收集通常来自在 Composable 里直接 collect、或在 ViewModel 里用了 GlobalScope。然后看上游：shareIn 用了 Eagerly 且作用域是单例，上游永远不会停，这是最隐蔽的一类。修复原则是收集绑定生命周期、上游绑定有结束点的作用域、共享流显式设置 WhileSubscribed。最后加一条回归测试：页面销毁后断言 Job 数量回到基线。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "flow 构建块里的代码在什么时候执行？",
        options: [
          "每次 collect 时执行一遍",
          "创建 Flow 对象时立即执行",
          "第一次 collect 后缓存结果",
          "在 flowOn 指定的调度器创建时执行",
        ],
        answer: 0,
        explanation: "冷流不保存执行状态，collect 才建立执行链并运行构建块，多个收集者会各跑一遍。",
      },
      {
        q: "collectLatest 在上游发出新值时会做什么？",
        options: ["把新值排进队列等当前处理完", "丢弃新值", "取消上一次尚未完成的处理块并重新开始", "抛出并发修改异常"],
        answer: 2,
        explanation: "collectLatest 用取消实现「最新优先」，因此处理块必须是可取消的，阻塞代码不会被打断。",
      },
      {
        q: "StateFlow 的订阅者会看到什么？",
        options: ["当前值，且相等值被合并", "全部历史值", "只有订阅之后的新值", "最后一个值加上全部历史"],
        answer: 0,
        explanation: "StateFlow 有初值并做相等合并，订阅即拿到当前值；正因如此它不适合承载一次性事件。",
      },
    ],
  },
  {
    id: "kmp-ios-interop",
    domainId: "kotlin-cross",
    module: "Kotlin 与 KMP",
    title: "Kotlin/Native 与 Swift 互操作：线程、异常与生命周期",
    subtitle: "共享模块到了 iOS 侧，编译器替你决定一半，剩下的一半必须自己设计。",
    minutes: 42,
    difficulty: 3,
    tags: ["kotlin-native", "swift-interop", "objc", "callback", "lifecycle"],
    keyPoints: [
      "Kotlin 类被导出成 ObjC 头文件，Swift 只看得到框架生成的接口，泛型与默认参数都会丢失",
      "suspend 函数在 Swift 侧变成带 completionHandler 的回调，回调线程由调度器与调用方共同决定",
      "旧内存模型下跨线程访问未冻结对象会抛异常，新模型放宽了限制但主线程约束仍在",
      "Kotlin 异常不能跨语言抛出，未捕获异常直接终止进程，边界必须转成 Result 或错误码",
      "Flow 与 sealed class 在 Swift 侧没有对应物，需要回调封装或代码生成工具补齐",
    ],
    sections: [
      {
        type: "p",
        text: "KMP 的共享代码进入 iOS 时，编译器会把 Kotlin 类导出成 Objective-C 头文件，Swift 通过这个头文件调用。这条链上有四个约束：线程、异常、类型擦除与对象生命周期。它们不体现在 Kotlin API 上，却决定了 iOS 侧能不能稳定使用。把共享层当成一个要给外部团队用的 SDK 来设计，这些问题就会提前暴露，而不是等联调时才发现签名对不上。衡量标准很朴素：Swift 工程师不读 Kotlin 源码，也能从接口名与类型推断出线程、失败与生命周期。",
      },
      { type: "h", text: "导出的形状：头文件里剩下什么" },
      {
        type: "p",
        text: "导出的头文件是 ObjC 语法，Swift 侧看到的是 NSObject 子类：包名被压平进类名，顶层函数变成带前缀的静态方法，扩展函数也是静态方法，默认参数直接消失，泛型被擦成 NSArray 与 NSDictionary。sealed class 会导出成基类加若干子类，Swift 侧拿不到穷尽性检查，只能手写映射；enum 的导出形态与普通类相近，断言与伴生对象则变成静态成员。命名冲突要靠 @ObjCName 解决，跨模块接口最好显式加前缀。这些不是细节问题：Swift 团队看到的 API 质量，等于这份头文件的质量，而不是你在 Kotlin 里写的漂亮签名。打包形态也影响使用体验：XCFramework 要同时带模拟器与真机架构，体积会翻倍，交付前要确认切片与符号剥离策略。",
      },
      {
        type: "code",
        title: "给 iOS 用的桥接：把异常与回调收拢到一个入口",
        language: "kotlin",
        code:
          "sealed interface LoadState {\n" +
          "    data class Ok(val name: String) : LoadState\n" +
          "    data class Failed(val code: Int, val message: String) : LoadState\n" +
          "}\n" +
          "\n" +
          "class UserBridge(private val repo: UserRepository) {\n" +
          "    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)\n" +
          "\n" +
          "    // 回调线程不是主线程，iOS 侧需要自己切回主队列\n" +
          "    fun load(id: String, onResult: (LoadState) -> Unit) {\n" +
          "        scope.launch {\n" +
          "            val state = try {\n" +
          "                LoadState.Ok(repo.nameOf(id))\n" +
          "            } catch (e: CancellationException) {\n" +
          "                throw e\n" +
          "            } catch (e: Throwable) {\n" +
          "                LoadState.Failed(500, e.message ?: \"unknown\")\n" +
          "            }\n" +
          "            onResult(state)\n" +
          "        }\n" +
          "    }\n" +
          "\n" +
          "    fun close() = scope.cancel()\n" +
          "}",
      },
      { type: "h", text: "线程模型与内存" },
      {
        type: "p",
        text: "Kotlin/Native 的旧内存模型要求跨线程共享的对象被冻结，违反就直接抛 InvalidMutabilityException；1.7.20 之后新模型成为默认，对象可以跨线程共享，但这不是「没有约束」：可变全局状态依然要靠并发安全的数据结构，单例里的可变字段依然会被多线程同时写。另一个约束来自调度器——Dispatchers.Main 在 iOS 上映射到主队列，共享层如果在后台线程回调，Swift 侧必须显式切回主线程再碰 UI，否则崩溃或界面不刷新。写回调契约时要把线程写进注释，甚至写进接口名，例如 onResultOnMain，让调用方不可能误解。共享层内部的并发原语也要统一：要么全部走协程与 Mutex，要么全部走平台原子类型，两套混用最容易出现「本地必现、线上偶发」的竞态。",
      },
      {
        type: "table",
        headers: ["Kotlin 侧构造", "ObjC 头文件里", "Swift 侧体验", "建议"],
        rows: [
          ["suspend fun", "带 completionHandler 的方法", "回调嵌套，没有 async/await", "包成 Swift concurrency 或统一回调"],
          ["Flow<T>", "没有对应类型", "只能传闭包 collect", "封装成回调或代码生成工具"],
          ["sealed class", "基类加子类", "无穷尽 switch", "在 Swift 侧手写枚举映射"],
          ["默认参数", "消失", "必须全量传参", "显式写出重载"],
          ["List<User>", "NSArray", "元素类型丢失，需要强转", "边界使用具体类型"],
        ],
      },
      {
        type: "p",
        text: "异常是第二个硬约束：Kotlin 的异常不能跨 ObjC 边界抛出，未捕获的异常会直接终止进程，而不是变成 NSError。@Throws 只影响部分导出场景的声明，不能替代真正的错误建模。所以共享层的公开 API 应该把失败表达成返回值——Result、密封的结果类型或错误码加消息，内部再决定哪些异常需要重抛。取消异常必须继续向上传播，否则协程作用域永远等不到结束；其余异常在边界处统一转换，并保留类型与堆栈摘要，方便 iOS 侧上报。这条规则还有一个好处：Swift 侧不必猜测哪些调用会崩，所有失败都是可处理的值。注意 require 与 assert 失败同样以异常形式终止进程，参数校验要在边界显式返回错误，而不是依赖断言；这类崩溃在 iOS 侧看起来像框架层的 bug，实际是共享层没有把输入收住。",
      },
      { type: "h", text: "生命周期与回调契约" },
      {
        type: "p",
        text: "Swift 侧持有 Kotlin 对象就是强引用，Kotlin 对象又持有协程作用域，作用域里的闭包再捕获 Swift 的 self，环就形成了：页面退出后对象仍在跑，回调还在往已销毁的视图上写数据。解法是把生命周期显式化——共享层提供 close 或 cancel，Swift 侧在 deinit 或页面消失时调用；回调闭包用 weak self，切主线程时检查 self 是否还存在。大对象还要注意释放时机，跨语言边界上的临时集合容易在 autoreleasepool 之外堆积，循环里创建大量对象时应该显式加 autoreleasepool。最后，任何长生命周期的单例都应该避免持有页面级回调，这是跨端内存问题最常见的一类根因。Swift 的 deinit 也不保证及时调用，依赖 deinit 做资源释放要配合显式的生命周期回调，否则退出页面很久之后连接还开着。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "回调线程是契约的一部分",
        text: "同一个方法在不同平台可能从不同线程回调，Swift 侧如果在后台线程更新 UI，崩溃堆栈会指向 UIKit 而不是共享层，排查成本极高。把线程写进接口命名与文档，并在共享层能确定的地方主动切主线程。",
      },
      {
        type: "p",
        text: "测试与演进同样要按 SDK 的标准做：共享层用公共测试跑纯逻辑，iOS 侧补一条集成测试验证导出签名与回调线程；用二进制兼容性工具锁住公开 API，避免内部类型泄漏到 ObjC 头文件；把 Kotlin、Xcode 与 Gradle 的版本矩阵写进 README，因为 Kotlin/Native 的导出行为会随版本变化。给外部团队交付时，附一份「Swift 侧使用说明」比任何注释都有效——它同时也是一份验收清单，任何一条说不清，说明这个接口还没有到可以交付的状态。清单包括：哪些方法是同步的、回调在哪个线程、失败如何表达、对象什么时候需要 close。CI 上要把 XCFramework 的构建纳入流水线，每次共享层变更都产出一个可直接集成的产物，否则 iOS 团队永远在等一次本地编译。",
      },
    ],
    interview: [
      {
        q: "Kotlin 的 suspend 函数导出到 Swift 长什么样？",
        a: "它变成一个带 completionHandler 的普通方法：参数列表末尾多一个闭包，闭包里带结果与错误两个参数，调用后立即返回。Swift 侧因此拿不到 async/await，只能写回调嵌套，除非自己用 withCheckedThrowingContinuation 包一层。回调线程由调度器决定，如果协程在 Dispatchers.Default 上恢复，回调就在后台线程执行，调用方必须自己切主线程。另外，返回值类型被擦成 Any?，集合类型丢失元素信息，需要强转。",
        level: "高频",
      },
      {
        q: "为什么 Kotlin 异常不能直接抛给 Swift？边界上该怎么处理？",
        a: "因为 ObjC 没有异常传播机制，Kotlin/Native 的导出层无法把异常翻译成 NSError，未捕获的 Kotlin 异常会直接终止进程。所以公开 API 必须把失败建模成值：密封的结果类型、错误码加消息，或者带错误的回调参数。内部仍然可以抛异常，但在边界处统一 catch 并转换，同时重抛 CancellationException 以保证协程正确结束。这样 Swift 侧所有失败都是可处理的分支，而不是一次崩溃。",
        level: "高频",
      },
      {
        q: "Kotlin/Native 的内存模型对跨线程调用有什么约束？",
        a: "旧模型要求跨线程共享的对象被冻结，任何可变状态跨线程访问都会抛 InvalidMutabilityException，这让「后台计算、主线程更新」的写法非常别扭。新模型取消了冻结，对象可以自由跨线程，但并发安全责任回到开发者身上：单例里的可变字段、缓存、计数器仍然需要锁或原子类型。另一个常被忽略的约束是调度器：Dispatchers.Main 映射到主队列，如果共享层在后台线程回调，调用方必须自己切回去，框架不会替你做。",
        level: "进阶",
      },
      {
        q: "Flow 在 Swift 侧怎么消费？有哪些方案？",
        a: "Flow 没有 ObjC 对应物，最直接的做法是在共享层把它包成回调：collect 时把值转给闭包，返回一个可取消的句柄，Swift 侧保存句柄并在销毁时取消。进阶做法是用代码生成工具把 Flow 与 suspend 暴露成 Swift 的 AsyncSequence 与 async 函数，调用侧写起来接近原生。无论哪种方案，都要处理背压与取消：Swift 侧不消费时上游应该被挂起或取消，否则内存会持续增长。还要注意回调线程与重入，值可能在任意线程到达。",
        level: "进阶",
      },
      {
        q: "设计一个 KMP 共享层给 iOS 团队用，接口怎么定？",
        a: "我会把接口收敛成少量门面类：每个门面只暴露同步方法、带回调的异步方法与可取消句柄，不把内部模型类直接导出。所有失败用密封结果表达，所有回调注明线程，所有长生命周期对象提供 close。集合参数与返回值使用具体类型，避免泛型擦除；名字加前缀避免与 iOS 侧类型冲突。再配一份 Swift 使用示例与版本矩阵，让 iOS 团队不需要读 Kotlin 就能正确调用。最后用二进制兼容工具锁住签名，防止重构意外破坏导出 API。",
        level: "系统",
      },
      {
        q: "iOS 侧出现内存增长与崩溃，你怎么区分是共享层还是 Swift 层的问题？",
        a: "先看崩溃栈：如果栈顶是共享框架的符号，问题多半在导出层或协程作用域；如果是 UIKit，则更可能是回调在错误线程执行。再看内存曲线：用 Instruments 的分配工具按类型过滤，Kotlin 对象会以框架类名出现，持续增长说明共享层持有了不该持有的引用，常见原因是作用域没取消、回调闭包捕获了 self。最后做对照实验：断开共享层调用只保留壳，看曲线是否恢复。定位后用 close 与 weak self 修复，并补一条退出页面后断言对象释放的测试。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Kotlin 的 suspend 函数导出到 ObjC 后的形态是？",
        options: [
          "Swift 原生的 async 函数",
          "带 completionHandler 的普通方法",
          "返回 Deferred 的方法",
          "无法导出，必须手写包装",
        ],
        answer: 1,
        explanation: "导出层把挂起调用包成回调，末尾多一个 completionHandler，调用后立即返回，实际结果通过闭包回传。",
      },
      {
        q: "Kotlin 的未捕获异常跨到 Swift 侧会发生什么？",
        options: ["变成 NSError 交给调用方", "被静默忽略", "自动重试一次", "终止进程"],
        answer: 3,
        explanation: "ObjC 边界没有异常传播机制，导出层无法翻译异常，未捕获的 Kotlin 异常会直接终止进程，所以边界要返回结果值。",
      },
      {
        q: "Kotlin 的 List<User> 导出到 ObjC 头文件里是？",
        options: ["NSArray<User>，保留泛型", "NSArray，元素类型丢失", "User 的 C 数组", "无法导出"],
        answer: 1,
        explanation: "ObjC 的轻量泛型无法承载 Kotlin 的泛型信息，导出后退化成 NSArray，Swift 侧需要强转或改用具体类型。",
      },
    ],
  },
  {
    id: "kmp-ktor",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "Ktor Client 的工程化：引擎矩阵、插件管线与失败模式",
    subtitle: "可移植性来自可替换，坑也来自可替换。",
    minutes: 41,
    difficulty: 3,
    tags: ["ktor", "kmp-network", "http-client", "retry", "mockengine"],
    keyPoints: [
      "Ktor 的引擎按平台选择，OkHttp、Darwin 与 CIO 的超时与代理能力并不等价",
      "插件按安装顺序串成请求与响应管线，位置不同会改变序列化与日志看到的内容",
      "超时是分层的：请求、连接与引擎自身配置可能互相覆盖，只配一层等于没配",
      "重试只能作用于幂等请求，且要避开已被消费的响应体与不可重放的流式请求体",
      "MockEngine 让共享层的协议测试不依赖网络，是 KMP 测试里性价比最高的一环",
    ],
    sections: [
      {
        type: "p",
        text: "Ktor Client 是 KMP 里最常用的网络栈，它的可移植性来自两件事：引擎可替换、能力靠插件组合。这两点同时也是坑——不同引擎的超时、代理与 TLS 能力并不等价，插件的安装顺序会改变请求与响应在管线里被看到的样子。共享层出网络问题时，先确认用的是哪个引擎、装了哪些插件，比读业务代码更快。KMP 里没有统一的「系统网络栈」，同一份代码在两端跑出不同行为是常态，所以配置、降级与观测都要显式写出来，而不是期待默认值对齐。",
      },
      { type: "h", text: "引擎矩阵：同一套 API，不同的底层" },
      {
        type: "p",
        text: "Ktor 把「发请求」拆成引擎与客户端两层：HttpClient 负责管线与插件，引擎负责真正的 socket 与 TLS。Android 上通常用 OkHttp 引擎，能复用连接池、拦截器与证书固定；iOS 上用 Darwin 引擎，底层是 NSURLSession，系统代理与 ATS 策略跟着系统走；纯 Kotlin 的 CIO 不依赖平台库，适合桌面与服务端，但代理、HTTP/2 与部分 TLS 配置能力更弱。这些差异不会在编译期暴露，只会在弱网、企业代理或自签证书环境里显形。配置也要写两处：HttpTimeout 是 Ktor 层的超时，OkHttp 引擎还有自己的 connectTimeout 与 readTimeout，两者都设才会按预期生效，只设一处时另一处会静默覆盖。引擎还决定了包体积与依赖：OkHttp 会带进一整套拦截器与 Okio，Darwin 与 CIO 更轻，发布前要看一眼产物体积的增量。",
      },
      {
        type: "code",
        title: "客户端装配：超时、序列化与默认头",
        language: "kotlin",
        code:
          "val client = HttpClient {\n" +
          "    install(ContentNegotiation) {\n" +
          "        json(Json { ignoreUnknownKeys = true })\n" +
          "    }\n" +
          "    install(HttpTimeout) {\n" +
          "        requestTimeoutMillis = 15_000\n" +
          "        connectTimeoutMillis = 5_000\n" +
          "        socketTimeoutMillis = 15_000\n" +
          "    }\n" +
          "    install(DefaultRequest) {\n" +
          "        header(\"Accept\", \"application/json\")\n" +
          "    }\n" +
          "    expectSuccess = true\n" +
          "}\n" +
          "\n" +
          "suspend fun loadUser(id: String): User =\n" +
          "    client.get(\"https://api.example.com/users/\" + id).body()",
      },
      { type: "h", text: "插件管线、超时与重试" },
      {
        type: "p",
        text: "插件按安装顺序串成一条管线：请求从后往前经过插件，响应从前往后回来。DefaultRequest 负责补默认头，ContentNegotiation 负责序列化，Auth 负责加令牌并在 401 时刷新，Logging 负责记录。顺序错了会出现很具体的症状：Logging 装在 Auth 之前，日志里看不到 Authorization 头；ContentNegotiation 装在 Logging 之前，日志里是已经反序列化后的对象而不是原始 JSON。expectSuccess 打开后，非 2xx 会抛 ResponseException，方便统一处理，但也会让 304 这类语义被当成错误。观测上建议给每个请求带一个请求 id，日志里只打方法、路径、状态码与耗时，body 与头要脱敏。Auth 插件在 401 时会触发刷新，多个并发请求同时 401 可能导致重复刷新，需要用互斥或单飞机制合并，否则刷新接口自己会被打出一波流量。",
      },
      {
        type: "table",
        headers: ["引擎", "主要平台", "优势", "已知限制"],
        rows: [
          ["OkHttp", "Android / JVM", "连接池、拦截器、证书固定成熟", "体积较大，Android 之外收益有限"],
          ["Darwin", "iOS / macOS", "走 NSURLSession，系统代理与 ATS 原生", "配置项少，HTTP/2 细节不可控"],
          ["CIO", "通用 / 桌面 / 服务端", "纯 Kotlin，无平台依赖", "代理与 TLS 能力弱，HTTP/2 支持有限"],
          ["Js", "浏览器", "复用 fetch，体积小", "受同源与浏览器限制"],
        ],
      },
      {
        type: "p",
        text: "超时至少有三层：连接超时、请求总超时、socket 空闲超时。只配请求总超时，连接阶段可能卡在系统默认值上；只配连接超时，慢响应会一直挂着。重试要单独设计：只对幂等方法与网络层错误重试，4xx 一律不重试，5xx 要看业务语义；重试前必须确认响应体没有被消费，流式请求体也不可重放，直接重试会发一个空 body。次数与退避要有限，指数退避加抖动，避免故障时把下游打穿。还有一个常见错误是把超时当重试的替代：单次超时 15 秒、连续重试三次，用户已经等了 45 秒，体验和直接失败没有区别，正确做法是先设总预算再分配单次超时。socket 超时尤其容易被忽略，连接建立了但服务端迟迟不返回时，只有它能把请求切开，缺了它就会出现「一直转圈」的投诉。",
      },
      { type: "h", text: "可测试性与共享层边界" },
      {
        type: "p",
        text: "共享层的网络代码要被测试覆盖，最划算的手段是 MockEngine：它实现同一套引擎接口，按请求返回预置响应，序列化、插件、错误处理全都能真跑一遍，只有 socket 是假的。这样可以在公共测试里验证 DTO 兼容、错误码映射与重试逻辑，不需要搭服务端。设计上把网络客户端收敛到一个接口，业务层依赖接口而不是 HttpClient，测试时注入 MockEngine 版本即可。证书固定只能在支持的引擎上做，OkHttp 用 CertificatePinner，Darwin 走系统信任链或 ATS 配置，两边策略要对齐，否则会出现 Android 安全、iOS 裸奔的落差。错误映射也要在边界完成：网络异常、超时、序列化失败、业务错误分别对应不同的领域类型，UI 层只处理可展示的分类。DTO 演进上要给未知字段留余地，ignoreUnknownKeys 打开后新增字段不会让老客户端崩，但字段改名与类型变化仍要靠版本化接口解决，别指望容错配置能兜住所有变更。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "超时不是重试的替代品",
        text: "超时只结束一次等待，重试会放大流量与延迟。两者必须放在同一个预算里算：总时长由用户耐心决定，单次超时与重试次数由它推导。缺少总预算时，最坏情况是每个请求都等满三次超时，故障期间把客户端拖死。",
      },
      {
        type: "p",
        text: "落地顺序：先定引擎与平台能力矩阵，再定插件顺序与超时预算，最后补测试与观测。共享层不要暴露 HttpClient 给业务代码，暴露的是按领域划分的接口，错误已经映射成 Result 或领域异常。日志与埋点收敛在客户端内部，业务层只关心结果。版本升级时注意 Ktor 的 API 变动比较频繁，升级前先跑一遍 MockEngine 测试，再在真机上做一次弱网验证，两条都过才合并。最后留一条可观测的底线：客户端启动时把引擎类型、客户端版本与关键配置（超时、重试策略）打点上报，线上排查时这几项能直接排除一半猜测。",
      },
    ],
    interview: [
      {
        q: "KMP 里怎么选 Ktor 引擎？有哪些隐蔽差异？",
        a: "Android 用 OkHttp 引擎，能复用成熟的连接池、拦截器与证书固定；iOS 用 Darwin 引擎，底层是 NSURLSession，系统代理、ATS 与后台会话行为都跟着系统走；桌面与服务端可以用 CIO，避免引入平台库。隐蔽差异集中在超时、代理与 TLS：引擎自身的超时配置会和 HttpTimeout 叠加或覆盖，代理设置有的走系统有的必须显式配置，证书固定的 API 也完全不同。选型时要把这些差异列成矩阵，而不是只比较吞吐。",
        level: "高频",
      },
      {
        q: "插件安装顺序为什么重要？举两个具体的症状。",
        a: "插件按安装顺序组成请求与响应管线，顺序决定每一步看到的数据形态。典型症状一：Logging 装在 Auth 之前，日志里没有 Authorization 头，排查鉴权问题时被误导；症状二：ContentNegotiation 装在 Logging 之前，日志里打印的是反序列化后的对象，看不到原始 JSON，字段改名这类问题就查不出来。默认头、重试、超时也各有位置要求，一般原则是底层观测靠外、业务语义靠内。",
        level: "高频",
      },
      {
        q: "重试要注意什么？为什么不能对所有失败都重试？",
        a: "首先只能对幂等请求重试，POST 创建类请求重试可能产生重复数据；其次要区分错误类型，网络抖动与 5xx 可以重试，4xx 重试没有意义；再次要确认请求体可重放，流式 body 重试会发空内容；最后响应体只能消费一次，重试前要确保上一次没有读走 body。次数与退避也要设计，指数退避加抖动，并受总预算约束，否则故障时客户端会自己把下游打穿。",
        level: "进阶",
      },
      {
        q: "共享层的 HTTP 代码怎么做单元测试？",
        a: "用 MockEngine 替换真实引擎，其余管线原样保留：ContentNegotiation、状态码处理、重试插件、错误映射都会真实执行，只有网络传输是假的。测试用例覆盖典型协议场景——字段缺失、未知字段、4xx、5xx、超时、非法 JSON——断言映射后的领域错误类型。业务层依赖接口而不是 HttpClient，注入 MockEngine 版本即可。真机弱网与证书场景再补少量集成测试，两层加起来成本最低。",
        level: "进阶",
      },
      {
        q: "设计一个 KMP 网络层，你会怎么分层？",
        a: "分四层：引擎与客户端装配、协议适配（DTO 与序列化）、领域接口（按业务划分的 Repository）、错误与观测。客户端装配是唯一持有 HttpClient 的地方；协议适配负责版本兼容与字段演进；领域接口只暴露 suspend 函数与领域类型，不泄漏 Ktor 类型；错误层把网络、超时、序列化、业务错误映射成密封类型，并统一上报。观测埋点放在客户端内部，通过请求 id 串联日志与后端链路。这样换引擎、换序列化库都只影响一层。",
        level: "系统",
      },
      {
        q: "线上出现「部分用户网络一直失败、部分正常」，你怎么排查？",
        a: "先分层定位：看错误码分布，如果是超时为主，怀疑引擎与代理；如果是 TLS 握手失败，怀疑证书固定或系统根证书；如果是 4xx 集中，怀疑请求头或 token。然后按用户分群：机型、系统版本、是否企业网络、是否开了代理，这几项能覆盖大部分差异。共享层要能上报引擎类型与关键配置版本，否则只能猜。临时缓解可以降级到备用域名或关闭证书固定的强校验，但必须留审计。最后补一条弱网与代理的回归用例。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Ktor 中 HttpTimeout 与 OkHttp 引擎自身的超时是什么关系？",
        options: ["前者完全覆盖后者", "只有 HttpTimeout 生效", "两层独立，任一层先到都会结束请求", "只有引擎配置生效"],
        answer: 2,
        explanation: "Ktor 的超时插件与引擎自身配置是两套机制，任一侧先触发都会中断请求，所以两处都要按预算设置。",
      },
      {
        q: "下列哪种请求不适合自动重试？",
        options: ["POST 创建订单且请求体是流式上传", "GET 列表接口", "HEAD 健康检查", "GET 详情接口"],
        answer: 0,
        explanation: "非幂等且请求体不可重放，重试可能产生重复订单或发出空 body，必须由业务层显式处理。",
      },
      {
        q: "MockEngine 在 KMP 测试里的主要价值是？",
        options: ["提升真实网络速度", "替代服务端压测", "在无网络的情况下跑通完整客户端管线", "自动生成 DTO"],
        answer: 2,
        explanation: "它替换传输层但保留插件与序列化，让协议兼容、错误映射、重试逻辑都能在公共测试里验证。",
      },
    ],
  },
  {
    id: "kmp-sqldelight",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "SQLDelight：编译期 SQL 与多平台驱动的取舍",
    subtitle: "把 SQL 从字符串变成类型，把错误从运行期搬到构建期。",
    minutes: 43,
    difficulty: 3,
    tags: ["sqldelight", "sqlite", "kmp-storage", "migration", "transaction"],
    keyPoints: [
      ".sq 文件在编译期被解析并生成类型安全 API，列名与类型错误前移到构建阶段",
      "驱动按平台选择，Android 走 SupportSQLite、iOS 走原生 SQLite，行为差异要自己兜",
      "事务边界与协程调度必须显式绑定，跨线程写会撞上驱动的连接与锁限制",
      "迁移靠带版本号的 .sqm 文件推进，缺少验证会在升级用户身上炸开",
      "查询返回冷流或一次性列表，观察式查询的生命周期要由调用方控制",
    ],
    sections: [
      {
        type: "p",
        text: "SQLDelight 把 SQL 当成一等公民：查询写在 .sq 文件里，构建期被解析成语法树，再生成类型安全的 Kotlin API，schema 与查询共用同一份定义。它解决的是跨平台数据层里最脏的一段——SQL 字符串拼接、列名写错、类型不匹配这些问题，本该在编译期报错，却常常在运行期以「查不到数据」的形式出现。代价是引入一个代码生成步骤，以及一套与 Room 不同的心智模型：表结构、迁移与查询都在 Kotlin 之外，改一行 SQL 就要重新构建，团队需要接受「数据层也是编译期资产」这件事。",
      },
      { type: "h", text: "编译期 SQL：从 .sq 到生成的 API" },
      {
        type: "p",
        text: ".sq 文件里可以写建表语句与带标签的查询，标签会变成生成类里的方法名，参数用问号占位，返回类型由 SELECT 的列推导。构建插件解析这些语句，检查表名、列名、参数个数与类型，任何一处不匹配都直接让构建失败。生成的结果是一个 Queries 类，方法返回 Query 对象或列表，插入与更新返回受影响行数。与 Room 的注解处理相比，SQLDelight 的 SQL 是真正的 SQL，能写 JOIN、子查询与窗口函数，也更适合被 DBA 审阅，评审时看到的是能直接在产品库上跑的语句，而不是散落在注解里的片段；代价是生成的代码量更大，编译期多了一步，增量编译时 .sq 改动会触发较多重编。类型映射也要留意：SQLite 只有有限的存储类型，布尔、枚举、时间都要按约定映射成整数或文本，跨平台时两端的约定必须一致，否则同一份文件在 iOS 上读出来会差一天。",
      },
      {
        type: "code",
        title: "驱动装配与观察式查询",
        language: "kotlin",
        code:
          "val driver = AndroidSqliteDriver(\n" +
          "    schema = AppDatabase.Schema,\n" +
          "    context = context,\n" +
          "    name = \"app.db\",\n" +
          ")\n" +
          "\n" +
          "val db = AppDatabase(driver)\n" +
          "val users = db.userQueries\n" +
          "\n" +
          "fun observe(id: String): Flow<User?> =\n" +
          "    users.selectById(id)\n" +
          "        .asFlow()\n" +
          "        .mapToOneOrNull(Dispatchers.IO)\n" +
          "\n" +
          "suspend fun save(user: User) = withContext(Dispatchers.IO) {\n" +
          "    users.upsert(user.id, user.name, user.updatedAt)\n" +
          "}",
      },
      { type: "h", text: "驱动、线程与事务" },
      {
        type: "p",
        text: "驱动是平台差异的集中点：Android 用 AndroidSqliteDriver，底层走 SupportSQLite，能兼容 Room 时代的数据库文件；iOS 用 NativeSqliteDriver，直接调系统 SQLite，链接时需要把 sqlite3 带进工程；桌面与服务端用 JdbcSqliteDriver。差异体现在并发、WAL 与忙等策略上：SQLite 同一时刻只允许一个写者，长事务会阻塞其他写，默认的忙等超时到了就抛异常。因此事务必须短，且要显式包在 withContext 里切到 IO 线程，驱动 API 是阻塞的，在主线程调用会直接卡顿甚至 ANR。事务内部不要再发起挂起调用，否则事务被拉长，锁竞争放大。只读查询可以走独立连接，写操作串行化，读多写少的场景能明显降低锁等待；WAL 模式能让读写并行，但要在建库时就确定，中途切换需要额外处理。",
      },
      {
        type: "table",
        headers: ["平台或场景", "驱动", "底层", "需要注意"],
        rows: [
          ["Android", "AndroidSqliteDriver", "SupportSQLite", "与 Room 共用文件时版本要对齐"],
          ["iOS", "NativeSqliteDriver", "系统 SQLite", "链接 sqlite3，注意内存与线程"],
          ["JVM / 桌面", "JdbcSqliteDriver", "JDBC", "开发期可用内存库加速测试"],
          ["多线程写", "同一驱动实例", "单写者模型", "短事务加锁，避免长事务"],
        ],
      },
      {
        type: "p",
        text: "迁移是最容易埋雷的部分：schema 每次变更都要新增一个带版本号的迁移文件，按顺序执行，版本号与当前 schema 必须严格对应。SQLDelight 能在构建期校验迁移链是否完整，也能在测试里对空库与旧版本库分别跑一遍验证。常见错误是改了建表语句却没有补迁移，开发机上删库重建看不出问题，升级用户一启动就崩。破坏性变更要单独设计：要么写数据搬迁语句，要么接受丢数据的方案并在发布说明里写清楚。迁移是不可逆的，发布前一定要在真实旧版本数据库的副本上跑一遍。还要给迁移留超时与降级：大表加索引可能耗时数秒，启动时同步执行会让用户以为卡死，必要时改成后台迁移并在此期间禁用相关功能。",
      },
      { type: "h", text: "查询模型与生命周期" },
      {
        type: "p",
        text: "生成的查询有两种消费方式：一次性读取返回列表，观察式查询返回 Query 对象，可以 asFlow 变成冷流，每次表变动时重新发射。选哪种取决于界面语义：一次性读取适合「进入页面拉一次」，观察式适合「列表随本地写入实时更新」，混用会导致同一条数据出现两份不一致的状态。asFlow 依赖驱动发出的表变更通知，所以写入必须走同一个驱动实例，否则通知不会到达。流本身是冷的：没人收集就不会执行，页面销毁后要随作用域一起取消。大结果集不要一次性读进内存，用分页查询配合 LIMIT 与 OFFSET，或者用游标逐行处理。关联查询要留意 N+1：在循环里逐条查关联表，在移动端能轻易把一帧拖到几百毫秒。索引也同样重要，WHERE 与 ORDER BY 用到的列没有索引时，数据量一上来查询就从毫秒变成秒级，而这类问题在开发期的小数据集上完全看不出来。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "构建期挡语法，运行期挡数据",
        text: "SQLDelight 保证列名与类型正确，但不保证数据符合业务约束。唯一索引冲突、外键缺失、迁移后的脏数据都要靠约束与校验兜住，别把「编译通过」当成「数据正确」。",
      },
      {
        type: "p",
        text: "选型上可以这样分：只在 Android 且已经在用 Room，没必要换；需要 KMP 共享数据层，SQLDelight 是默认选项；需要复杂对象图与跨端同步，再考虑更高层的方案。落地时把数据库封装在一个接口后面，暴露领域方法而不是 Queries 对象，迁移与驱动替换才有余地。表结构与领域模型要分开，避免领域对象直接带数据库字段，否则一次 schema 调整会波及整个上层。测试用内存驱动跑公共测试，真机上补一条迁移验证，两条都过再合并。",
      },
    ],
    interview: [
      {
        q: "SQLDelight 相比 Room 的核心差异是什么？",
        a: "SQLDelight 在编译期解析真正的 SQL 文件并生成类型安全 API，SQL 是手写的、可被 DBA 审阅、能写复杂 JOIN 与窗口函数；Room 用注解把方法映射到 SQL，抽象层更高，但复杂查询仍要写字符串。平台支持是第二个差异：SQLDelight 面向 KMP，一套 .sq 生成多平台代码；Room 目前主要在 Android。代价上，SQLDelight 多一步代码生成、生成的类更多，Room 与 Android 生态集成更紧。",
        level: "高频",
      },
      {
        q: "SQLDelight 的迁移怎么做？为什么说它容易埋雷？",
        a: "每次 schema 变更新增一个带版本号的迁移文件，运行时按顺序执行到当前版本，当前 schema 与迁移链必须严格对应。容易埋雷是因为开发期通常删库重建，看不到迁移问题，而线上用户是从旧版本升上来的。一旦漏写迁移或顺序错乱，升级即崩或数据错位。防护手段是构建期校验迁移完整性，并在测试里对旧版本库副本跑迁移，发布前必须过这一关。",
        level: "高频",
      },
      {
        q: "为什么事务必须短，并且要切到 IO 线程？",
        a: "SQLite 是单写者模型，事务持有写锁期间其他写会阻塞或失败，事务越长，锁竞争与超时概率越高；事务里再发起挂起调用会把锁持有时间拉长到不可控。驱动 API 本身是阻塞的，在主线程执行会直接卡 UI，在协程里也要 withContext 切到 IO。正确做法是把一组写操作收敛成一个短事务，事务内只做数据库操作，网络与计算放到事务外。",
        level: "进阶",
      },
      {
        q: "asFlow 的观察式查询是怎么拿到更新的？有什么前提？",
        a: "驱动在写操作后发出表变更通知，Query 的 asFlow 订阅这个通知并在相关表变动时重新执行查询、发射新结果。前提是写和读走同一个驱动实例，跨实例或跨进程写不会触发通知。它也是冷流：没有收集者就不查询，收集者所在作用域取消后停止。多个收集者会各自执行查询，热点表要注意合并订阅或改用共享流。",
        level: "进阶",
      },
      {
        q: "设计一个 KMP 数据层，SQLDelight 放在哪一层？",
        a: "放在最底层，只对上暴露仓储接口：Queries 与驱动封装在实现里，上层拿到的是一组 suspend 方法与 Flow，不感知 SQL 与表结构。实体映射在数据层完成，领域模型不带数据库注解。迁移与 schema 版本属于基础设施关注点，通过构建配置与测试保证。这样上层可以替换实现，测试时用内存驱动，未来换存储方案也只改一层。",
        level: "系统",
      },
      {
        q: "线上出现数据库损坏或升级崩溃，你怎么兜底？",
        a: "先区分是迁移失败还是文件损坏：迁移失败通常在启动时抛异常且可复现，损坏则表现为随机 IO 错误。兜底策略是「备份、重建、上报」：启动前备份数据库文件，迁移失败时回滚到备份并用空库加重新同步恢复；损坏时删除文件重建，把本地未同步数据标脏。所有异常要上报版本号与迁移步骤，否则无法定位。长期方案是缩短迁移链、每次发布前在旧库副本上跑迁移测试。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "SQLDelight 在什么阶段发现列名写错？",
        options: ["运行期首次查询", "只有单元测试能发现", "应用启动建库时", "编译期解析 .sq 文件时"],
        answer: 3,
        explanation: "构建插件会解析 SQL 并与 schema 比对，列名、参数与类型错误都在编译期报出。",
      },
      {
        q: "为什么数据库写操作要包在 withContext(Dispatchers.IO) 里？",
        options: ["SQLite 不支持后台线程", "驱动 API 是阻塞的，会占用调用线程", "只有 IO 调度器能开事务", "为了触发 Flow 通知"],
        answer: 1,
        explanation: "驱动是同步阻塞实现，在主线程执行会卡 UI，必须切到 IO 线程，事务本身也应尽量短。",
      },
      {
        q: "asFlow 的观察式查询能收到更新，前提是？",
        options: ["查询必须返回 List", "必须使用 Room 的注解", "必须开启 WAL", "写操作使用同一个驱动实例"],
        answer: 3,
        explanation: "更新通知由驱动在写操作后发出，跨驱动实例或跨进程的写不会触发同一实例上的通知。",
      },
    ],
  },
  {
    id: "cmp-resources",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "Compose Multiplatform 资源系统：把 res 目录翻译成共享代码",
    subtitle: "资源在编译期变成访问器，平台差异留在打包环节。",
    minutes: 37,
    difficulty: 2,
    tags: ["compose-multiplatform", "resources", "i18n", "density", "asset"],
    keyPoints: [
      "composeResources 目录在编译期被扫描并生成 Res 访问器，路径即 API，改名会直接编译失败",
      "多语言、深色主题与密度的变体靠目录约定与限定符，不走 Android 的 res 解析器",
      "字符串格式化与复数规则在共享层完成，参数顺序与占位标记必须显式声明",
      "图片解码与缓存仍由平台实现，资源系统只负责定位与读取",
      "打包产物按平台不同，资源缺失往往在运行期才暴露，需要构建期或启动期校验",
    ],
    sections: [
      {
        type: "p",
        text: "Compose Multiplatform 的资源系统要解决一个跨平台问题：Android 有 res 目录与限定符解析，iOS 有 bundle 与 asset catalog，桌面把文件打进 jar。CMP 的做法是在共享模块里放 composeResources 目录，构建期扫描并生成访问器，运行期按平台打包。它把「资源定位」变成了编译期常量，代价是资源组织方式必须遵循它的约定，而不是各平台的历史习惯。它也不试图抹平平台差异，只是把差异收敛到打包与解码两个环节，其余部分交给主题与布局层。",
      },
      { type: "h", text: "目录约定与生成的访问器" },
      {
        type: "p",
        text: "资源放在 composeResources 下，按类型分目录：drawable 放图片与矢量，values 放 strings.xml，files 放原始文件，font 放字体。目录结构就是 API 的一部分，调整目录等于改接口。构建插件扫描这些目录，生成一个 Res 对象，每种资源对应一个属性，访问时写 Res.string.app_title 或 Res.drawable.logo。因为没有字符串 key，改名、删资源都会在编译期报错，这比 Android 的反射式查找安全得多。代价是资源访问变成强类型 API：动态拼接资源名不再可行，需要动态资源时只能自己维护映射表。这张映射表本身也要纳入代码评审，否则它会变成一条绕过类型检查的后门。与 Android res 的对应关系也并不总是一一对应，迁移时要把字符串、颜色、尺寸分开处理，主题相关的值通常要挪进 MaterialTheme 而不是资源文件。另一个实际好处是可搜索性：资源名直接出现在代码里，全局搜索能定位每一处使用，删除之前可以先确认没有引用。",
      },
      {
        type: "code",
        title: "在 Compose 里读取字符串与图片资源",
        language: "kotlin",
        code:
          "@Composable\n" +
          "fun BrandHeader(subtitle: String, userName: String) {\n" +
          "    Row(verticalAlignment = Alignment.CenterVertically) {\n" +
          "        Image(\n" +
          "            painter = painterResource(Res.drawable.logo),\n" +
          "            contentDescription = stringResource(Res.string.logo_desc),\n" +
          "        )\n" +
          "        Column {\n" +
          "            Text(stringResource(Res.string.app_title))\n" +
          "            Text(stringResource(Res.string.hello_user, userName))\n" +
          "            Text(subtitle, style = MaterialTheme.typography.bodySmall)\n" +
          "        }\n" +
          "    }\n" +
          "}",
      },
      { type: "h", text: "变体、格式化与平台差异" },
      {
        type: "p",
        text: "多语言靠目录后缀：values-en、values-zh 之类的变体在构建期合并，运行时按 Locale 选择；主题变体用类似 -dark 的后缀；地区差异再叠一层。命名要克制，变体越多，构建产物越大，缺失的变体也越难被发现。语言选择在 Android 上跟随系统或应用内设置，在 iOS 上要显式读 preferredLanguages，两端行为不一致时会出现「切了语言但部分文案没变」。字符串格式化要在共享层完成：占位标记写成 %1$s 这种带序号的形式，参数顺序才能随语言调整；复数规则各语言不同，能用变量拼接讲清楚就不要引入复数，非用不可时按语言写全变体。日期、数字与货币格式没有跨平台统一实现，通常要 expect/actual 到各平台的格式化器，共享层只负责传 Locale。切换语言后还要确保界面真的重组：Android 靠配置变更触发，iOS 需要自己发通知并重建根视图，漏掉这一步就会出现「设置里切了、页面上没变」。",
      },
      {
        type: "table",
        headers: ["资源类型", "目录", "访问方式", "平台差异"],
        rows: [
          ["字符串", "values/strings.xml", "stringResource", "语言切换来源不同，需统一 Locale"],
          ["图片", "drawable/", "painterResource", "解码与缓存由各平台实现"],
          ["字体", "font/", "Font(Res.font.x)", "行高与字重回退策略不同"],
          ["原始文件", "files/", "Res.readBytes", "大文件要留意内存峰值"],
        ],
      },
      {
        type: "p",
        text: "图片与字体的差异更隐蔽。painterResource 返回的是各平台自己的图像对象，解码发生在平台侧，缓存策略也由平台决定，所以同一张图在 Android 与 iOS 上的内存表现可能不同，团队需要按平台分别验证峰值内存。大图不做尺寸约束会按原图解码，一张几千万像素的图能瞬间吃掉几十 MB；需要缩放时优先传目标尺寸，或者用支持多平台的图片库接管解码与缓存。字体的行高、字重与回退策略两端不同，跨端一致的自定义字体要显式声明所有字重，否则 iOS 上会用系统字体回退。RTL 语言还要检查布局方向与图标镜像，资源系统不负责这些，它们属于布局层的责任。测量内存时用分析工具按解码后的位图统计，而不是看文件大小——一张几百 KB 的图片解码后可能是十几 MB。",
      },
      { type: "h", text: "打包、校验与迁移" },
      {
        type: "p",
        text: "打包环节是问题集中出现的地方：Android 把资源打进 assets，iOS 打进 bundle，桌面打进 jar，路径规则各不相同，构建配置漏一个目录，运行时就会在某个平台上抛资源缺失异常。这类异常通常在首屏或某个深层页面才触发，测试覆盖不到就会漏到线上。稳妥做法是在启动时做一次资源自检，把关键资源读一遍并上报失败项，同时在 CI 里加一条资源清单比对。清单可以由构建脚本产出，发布前与各平台产物比对，缺一项就卡住。资源缺失的兜底也要设计：缺图用占位图，缺文案用 key 而不是崩溃，至少让页面能打开。桌面端读 jar 内资源不能依赖文件路径，必须走类加载器，这条在本地开发时通常暴露不出来。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "资源缺失是运行期异常",
        text: "编译器只检查你引用的资源是否存在，不检查它有没有被打进产物。多平台打包脚本各写一套时，最容易出现「Android 正常、iOS 白屏」的情况，启动自检比事后排查便宜得多。",
      },
      {
        type: "p",
        text: "迁移顺序建议：先把字符串与图片搬进 composeResources，跑通两端；再处理主题相关的颜色与尺寸，把它们映射到 MaterialTheme；最后清理残留的 Android res 与 iOS asset 引用。迁移期间两套资源并存是正常的，但要有明确的截止时间，否则同一份文案改两处，迟早不一致。验收标准很简单：删除旧资源后两端都能构建、首屏无资源异常、切换语言与深色模式都正确。如果团队还维护发布分支，迁移要按分支合入，避免主干资源结构变了而分支仍在用旧路径。",
      },
    ],
    interview: [
      {
        q: "Compose Multiplatform 的资源系统与 Android res 有什么本质差异？",
        a: "Android 的 res 是运行期解析的：资源被编译成二进制表，通过 id 或名称查找，限定符在运行时按配置匹配。CMP 的资源是编译期生成的访问器：构建插件扫描目录生成 Res 对象，每个资源是强类型属性，引用即常量，改名与删除都会编译失败。前者灵活但容易出现找不到资源，后者安全但失去动态查找能力。迁移时最大的变化是字符串与图片都要走生成的 API，动态资源名需要自己维护映射。",
        level: "高频",
      },
      {
        q: "跨端资源的多语言与格式化要注意什么？",
        a: "多语言靠目录后缀变体，构建期合并，运行期按 Locale 选择；难点在于两端选择 Locale 的时机不同，Android 跟随系统配置，iOS 要显式读 preferredLanguages，应用内切语言必须自己触发重组。格式化要用带序号的占位标记，让参数顺序能随语言调整；复数规则各语言不同，简单场景优先避开复数。日期与货币没有统一实现，需要 expect/actual 到平台格式化器，并保证两端 Locale 一致。",
        level: "高频",
      },
      {
        q: "为什么资源缺失常常在运行期才发现？",
        a: "因为编译器只验证引用与生成的访问器匹配，不验证最终产物里有没有这个文件。各平台的打包脚本是分开维护的，Android 走 assets、iOS 走 bundle、桌面走 jar，任一处目录配置漏了，构建依然成功，只有运行到读取时才抛异常。它通常出现在首屏或深层页面，自动化测试覆盖不到就漏到线上。解法是启动自检加 CI 资源清单比对，把运行期问题前移。",
        level: "进阶",
      },
      {
        q: "共享层的图片解码与缓存应该怎么处理？",
        a: "资源系统只负责定位文件并返回字节或平台图像对象，解码与缓存要自己做决策。移动端必须按目标尺寸解码，原图直接解码很容易 OOM；需要网络图片与内存缓存时，用支持多平台的图片库统一处理，避免两端各写一套。缓存策略要考虑内存压力与页面生命周期，解码结果不要长期持有大图。跨端一致的做法是把「请求多大图」写进调用点，而不是让库自己猜。",
        level: "进阶",
      },
      {
        q: "如果要把一个成熟 Android 应用的 res 迁到 Compose Multiplatform，你会怎么排期？",
        a: "先做盘点：统计字符串、图片、颜色、尺寸、字体与原始文件的数量与被引用位置，区分高频与低频资源。第一期只迁字符串与图标，验证两端渲染与语言切换；第二期迁主题色与尺寸，把它们映射到 MaterialTheme；第三期清理旧资源并加启动自检。每期都要有可回滚点，避免一次大迁移把构建搞坏。排期里要预留打包脚本的调试时间，这是最容易低估的部分。",
        level: "系统",
      },
      {
        q: "资源系统如何与设计规范、主题系统配合？",
        a: "资源文件只承载「内容」——文案、图片、字体、原始数据；「样式」交给主题系统：颜色、间距、圆角、字号都应该是 MaterialTheme 的一部分，按主题变体切换，而不是拆成一堆资源值。这样深色模式与品牌换肤只需要切换主题，不用维护两套资源。真正需要按平台差异化的内容（例如某端特有的插画）才放进资源变体。边界清楚之后，设计规范改动不会引发大规模资源迁移。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "CMP 资源访问器带来的最大好处是？",
        options: ["资源引用在编译期校验，改名与删除会直接报错", "资源体积更小", "支持运行期动态拼接资源名", "不需要按平台打包"],
        answer: 0,
        explanation: "生成的是强类型属性，资源名错误在编译期就暴露，代价是失去动态查找能力。",
      },
      {
        q: "同一张图片在 Android 与 iOS 上内存表现不同，主要原因是？",
        options: ["资源文件被压缩了两次", "CMP 不支持图片", "解码与缓存由各平台实现", "像素密度算法不同导致文件不同"],
        answer: 2,
        explanation: "painterResource 最终交给平台解码，缓存与位图格式由平台决定，所以同一张图的内存占用可能不同。",
      },
      {
        q: "资源缺失为什么建议在启动时自检？",
        options: ["打包差异导致缺失只在运行期暴露", "可以提升加载速度", "编译器无法生成访问器", "自检能自动补齐缺失资源"],
        answer: 0,
        explanation: "编译期只校验引用，产物是否包含文件取决于各平台打包脚本，启动自检能把问题前移并上报。",
      },
    ],
  },
  {
    id: "hybrid-jsbridge-security",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "JSBridge 的安全边界：origin 校验、协议与能力收敛",
    subtitle: "页面是不可信输入，bridge 是它的能力出口。",
    minutes: 45,
    difficulty: 3,
    tags: ["webview", "jsbridge", "security", "origin", "hybrid"],
    keyPoints: [
      "addJavascriptInterface 把对象的公开方法整体暴露给页面，旧版本还能被反射逃逸，现代方案应换成消息通道",
      "每次调用都要校验页面来源与 frame，不能只比对 URL 前缀",
      "协议要带版本、请求 id、超时与错误码，否则既不能重试也无法归因",
      "原生能力要按方法白名单收敛，文件、剪贴板与支付类接口单独授权",
      "混合内容、文件访问与深度链接是三个高频攻击面，要在容器层关掉或严格校验",
    ],
    sections: [
      {
        type: "p",
        text: "JSBridge 把 Web 页面变成原生能力的调用方，安全问题的根源是「页面来源不可信」加上「原生能力过强」。设计 bridge 时真正要回答的是三件事：谁能调、能调什么、调用留下什么痕迹。这三个问题在 Demo 阶段都可以糊弄过去，但在有支付、登录态与文件访问的 App 里，任何一条含糊都会被放大成线上事故。把 bridge 当成对外 API 来设计，很多决定会自然收敛：鉴权、白名单与错误码都变成必须回答的问题，而不是实现时再补。",
      },
      { type: "h", text: "注入方式与逃逸面" },
      {
        type: "p",
        text: "最老的注入方式是 addJavascriptInterface：它把对象的公开方法整体暴露给页面脚本，页面里只要能执行 JS，就能调用这些方法，相当于把一段原生 API 直接挂到 window 上。API 17 之前还存在反射逃逸——拿到注入对象后可以反射到 Runtime，执行任意命令，这也是它被长期诟病的根源。现代做法是消息通道：Android 用 WebViewCompat.addWebMessageListener，同时声明允许的 origin 列表；iOS 用 WKScriptMessageHandler 配合 WKContentWorld，把消息限制在指定世界。即便换成消息通道，也要注意 frame：iframe 里的第三方页面同样可能拿到 bridge，必须结合 isMainFrame 与来源一起判断。注入时机也要管：页面加载中途被注入的 bridge 可能被后续脚本覆盖，也可能在前端初始化之前就被调用，两种都会表现为偶发失败。",
      },
      {
        type: "code",
        title: "受限的消息通道：只接受主 frame 与白名单 origin",
        language: "kotlin",
        code:
          "val listener = WebMessageListener { view, message, sourceOrigin, isMainFrame, reply ->\n" +
          "    if (!isMainFrame) return@WebMessageListener\n" +
          "    val request = BridgeCodec.parse(message.data) ?: run {\n" +
          "        reply.postMessage(BridgeCodec.error(\"bad_request\"))\n" +
          "        return@WebMessageListener\n" +
          "    }\n" +
          "    scope.launch {\n" +
          "        val result = bridge.dispatch(request, sourceOrigin.toString())\n" +
          "        reply.postMessage(result.toJson())\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "WebViewCompat.addWebMessageListener(\n" +
          "    webView,\n" +
          "    \"appBridge\",\n" +
          "    setOf(\"https://app.example.com\"),\n" +
          "    listener,\n" +
          ")",
      },
      { type: "h", text: "协议、鉴权与能力收敛" },
      {
        type: "p",
        text: "一个能被长期维护的协议至少要有五个字段：版本、请求 id、方法名、参数与超时。字段之外还要约定编码与大小上限，超长消息应该被拒绝而不是硬解析，否则一次畸形输入就能让页面卡死。这些约束要写在文档里，并让前后端各有一份可执行的校验。版本让新老页面共存，请求 id 让响应能对上并且支持并发，超时避免调用方永远等待。返回值要统一成「成功数据 + 错误码 + 消息」的结构，错误码分域，前端才能做重试或降级。来源校验必须用系统给出的 origin，而不是页面自己报的 URL，也不能用 startsWith 比对——app.example.com.evil.com 能以合法前缀通过。鉴权最好绑定会话令牌，由原生侧校验，页面脚本拿不到可直接复用的凭据。方法名建议带命名空间，例如 file.read，既能按前缀整组授权，也能按组下线，比一堆扁平方法名好管理。",
      },
      {
        type: "table",
        headers: ["攻击面", "触发条件", "缓解手段"],
        rows: [
          ["注入对象逃逸", "使用 addJavascriptInterface 且系统版本低", "改用消息通道并限制 origin"],
          ["第三方 iframe 调用", "bridge 对子 frame 开放", "只接受主 frame，校验来源"],
          ["任意页面跳转", "shouldOverrideUrlLoading 不做校验", "白名单 scheme 与 host"],
          ["本地文件读取", "开启 file 访问且允许 file scheme", "关闭文件访问，禁用跨源读取"],
          ["混合内容降级", "HTTPS 页面加载 HTTP 资源", "设置为不允许混合内容"],
        ],
      },
      {
        type: "p",
        text: "能力收敛是最后一道闸：给页面暴露的方法应该是一张白名单，而不是把某个 Service 的所有方法一次性开放。白名单要有人负责评审，新增一条就要说明用途、参数约束与失败处理，并写清楚最坏情况下的影响范围；评审记录也方便日后下线时判断谁还在用。文件读写、剪贴板、通讯录、支付这类敏感能力要单独授权，并且在原生侧做二次确认，不能让一个 JS 调用就直接完成扣款。方法内部还要做参数校验，别假设前端传来的 id 一定是数字、路径一定在沙箱内。日志与埋点要记录调用来源、方法名、结果码与耗时，但参数要做脱敏，避免把手机号与令牌写进日志。白名单最好由服务端下发而不是硬编码，新增能力不必发版，但配置要带签名，防止被中间人或本地篡改后提权。",
      },
      { type: "h", text: "容器加固与演进" },
      {
        type: "p",
        text: "容器层有几个开关必须显式设置：关闭 file 与 content 访问，禁止混合内容，按需开启 JavaScript，开启安全浏览，处理渲染进程崩溃后的恢复。这些开关默认值随系统版本变化，不能依赖默认。深度链接是另一条攻击路径：外部可以构造任意 URL 拉起页面，如果参数里带着跳转地址或令牌，就会被利用做钓鱼与越权，所以要在入口统一校验 scheme、host 与参数签名，并拒绝来自不可信来源的自动跳转。页面加载完成前不要注入 bridge，避免脚本在初始化阶段抢跑；页面销毁时要移除监听并取消挂起请求，否则回调会打到已销毁的视图上。调试开关在正式包里必须关闭，否则一次远程调试就能把页面变成任意代码的执行入口。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "origin 校验不能用前缀匹配",
        text: "startsWith 与 contains 都能被形似域名绕过，必须解析出完整 origin 再逐项比对协议、主机与端口。更稳妥的做法是让系统在注册监听时就限定允许来源，并在回调里再校验一次，两层都过才分发。",
      },
      {
        type: "p",
        text: "演进上要给协议留版本号与灰度能力：新方法先在小流量页面启用，旧页面继续走老协议，直到确认没有调用再下线。监控要能回答「哪个页面、哪个方法、什么错误码、多久超时」，缺了这些，线上问题只能靠复现。安全测试也别只做一次：把「第三方页面调用 bridge」「iframe 越权」「伪造 origin」写成固定的回归用例，每次改容器配置都跑一遍，这比事后审计有效得多。协议下线要留观察期，先用埋点确认调用量为零，再删除旧方法并同步通知前端团队。",
      },
    ],
    interview: [
      {
        q: "addJavascriptInterface 的风险到底是什么？替代方案是什么？",
        a: "它把注入对象的公开方法整体暴露给页面，页面里只要执行 JS 就能调用，权限边界等于「这个对象能做什么」。API 17 之前更严重：拿到该对象后可以通过反射访问 Runtime，执行任意命令。替代方案是消息通道，Android 用 WebMessageListener 并声明允许的 origin，iOS 用 WKScriptMessageHandler 配合 content world，消息以字符串传递，由原生侧解析与分发。通道本身不解决鉴权，方法白名单与来源校验仍要单独做。",
        level: "高频",
      },
      {
        q: "为什么 origin 校验不能用 startsWith？正确的校验方式是什么？",
        a: "因为域名可以被构造成前缀相同的形式，app.example.com.evil.com 以合法前缀开头，startsWith 会放行；user@app.example.com 这类畸形 URL 也能骗过字符串比较。正确做法是解析出完整的 origin，比对协议、主机与端口，主机必须是完全相等。更强的方式是利用系统能力：注册消息监听时声明 allowedOriginRules，系统在分发前就过滤一轮，回调里再校验一次。两层都过才执行，单层都可能被绕过。",
        level: "高频",
      },
      {
        q: "一个可维护的 bridge 协议应该包含哪些字段？",
        a: "至少五个：版本、请求 id、方法名、参数、超时。版本让新老页面共存并支持灰度；请求 id 让并发调用能对上响应，也方便日志串联；方法名对应白名单里的条目；参数要结构化并做校验；超时避免调用方永远悬挂。返回结构统一成数据加错误码，错误码分域，前端才能决定重试还是提示。协议还要定义幂等语义，重复请求不能重复扣款或重复提交。",
        level: "进阶",
      },
      {
        q: "敏感能力（文件、支付）怎么通过 bridge 暴露才安全？",
        a: "默认不暴露，按白名单逐条开放，每条都要有独立授权与二次确认。文件访问限制在沙箱目录内，路径做规范化并校验前缀，禁止符号链接穿越；支付类接口要求原生产生订单号，前端只传金额与商品标识，最终结果以服务端回调为准，不能相信页面传回的支付状态。所有敏感调用都记录审计日志，包含来源 origin、会话、方法与结果。权限判断放在原生侧，前端传来的角色标识一律不可信。",
        level: "进阶",
      },
      {
        q: "如何设计一套能长期演进的混合容器？",
        a: "把容器拆成四块：加载与缓存（离线包、预创建）、能力层（bridge 与白名单）、安全层（origin、文件访问、混合内容、深链校验）、观测层（调用日志、错误码、白屏监控）。协议带版本，能力按页面灰度，旧协议保留到下线的最后一个版本。安全配置集中在一处，禁止各业务自行改 WebView 设置。每季度做一次攻击面回归，把第三方页面、iframe、重定向、伪造来源写成用例。这样升级内核或换容器时，风险可控。",
        level: "系统",
      },
      {
        q: "线上出现「页面能调 bridge 但偶发失败」，你怎么定位？",
        a: "先看失败分布：集中在某机型、某系统版本还是某页面版本，这能区分是容器差异还是页面问题。再看时序：bridge 是否在页面加载完成前注入，回调是否打到已销毁的 WebView，主线程是否被长任务阻塞导致超时。然后看协议层：请求 id 是否重复、超时设置是否过短、错误码是否被前端吞掉。补上调用日志（来源、方法、耗时、结果码）后，这类问题通常能从偶发变成可统计。最后把复现路径固化成回归用例。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "关于 addJavascriptInterface，下列描述正确的是？",
        options: ["只暴露标注了注解的方法", "把对象的公开方法整体暴露给页面脚本", "只能传递字符串参数", "在 API 17 之后被完全移除"],
        answer: 1,
        explanation: "注入对象的公开方法都会被页面访问到，权限边界过大；旧系统上还存在反射逃逸，因此现代方案改用消息通道。",
      },
      {
        q: "校验页面来源时，为什么不能用 URL 前缀匹配？",
        options: ["前缀匹配性能太差", "前缀匹配无法处理 HTTPS", "系统不提供完整 URL", "形似域名可以构造出相同前缀"],
        answer: 3,
        explanation: "app.example.com.evil.com 这类域名能以合法前缀通过，必须解析出完整 origin 并逐项比对。",
      },
      {
        q: "bridge 协议里请求 id 的主要作用是？",
        options: ["加密参数", "让并发调用能对上响应并串联日志", "压缩消息体积", "替代 origin 校验"],
        answer: 1,
        explanation: "消息通道是异步的，请求 id 用于匹配响应、支持并发与超时控制，也方便日志关联。",
      },
    ],
  },
];

export const KOTLIN_CROSS_PLUS_CHECKS = {
  // ===== kotlin-inline-reified =====
  "kotlin-inline-reified": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把一个 20 行的函数整体标成 inline，最直接的成本出现在哪里？",
      options: ["每次调用都会分配一个状态机对象", "字节码按调用点复制，方法数与包体积随之增长", "反射将无法再找到这个函数", "编译器会关闭对该函数的逃逸分析"],
      answer: 1,
      explanation: "内联的代价是函数体被复制到每个调用点，代码量随调用点线性增长；状态机是 suspend 的产物，与内联无关。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "把 lambda 参数标成 crossinline，实际被取消的能力是？",
      options: [
        "lambda 不再被内联",
        "lambda 不能被调用多次",
        "禁止在 lambda 内做非局部 return",
        "lambda 必须显式声明返回类型",
      ],
      answer: 2,
      explanation: "crossinline 表示这个 lambda 会被传到另一个执行上下文，非局部返回会跨越不该跨越的栈帧，因此被禁止。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "下列哪种写法无法使用 reified？",
      code: "class Repo<T> {\n    fun kind() = T::class   // 类级类型参数\n}",
      options: [
        "inline 函数内做 value is T 判断",
        "inline 扩展函数里做 as T 转换",
        "inline 函数内取 T::class",
        "泛型类的方法里使用类级类型参数 T",
      ],
      answer: 3,
      explanation: "reified 依赖调用点注入类型常量，类级类型参数在声明处就固定下来，没有调用点可以写入。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "已发布的库把 public inline 函数体改了一行，未重编的下游 App 会怎样？",
      options: ["运行旧函数体的副本，改动不生效", "链接期抛 NoSuchMethodError", "启动时校验签名失败并崩溃", "自动热更新为新实现"],
      answer: 0,
      explanation: "函数体在下游编译时就被复制进字节码，升级库但不重编调用方，跑的是旧副本，bug 修复不会生效。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "判断一个高阶函数是否值得 inline，最可靠的依据是？",
      options: [
        "函数行数少于十行",
        "分配采样显示 lambda 分配落在热路径，且调用点数量有限",
        "它是 public API 的一部分",
        "它的参数里用到了泛型",
      ],
      answer: 1,
      explanation: "内联的收益只有在确实存在 lambda 分配、且复制成本可控时才成立，行数与可见性都不能证明收益。",
    },
  ],
  // ===== kotlin-value-class =====
  "kotlin-value-class": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "value class 被擦除成底层类型，前提是什么？",
      options: ["只要加了 @JvmInline 就总是擦除", "只在函数返回值位置擦除", "只在 JVM 后端才会擦除", "所在位置的底层类型足以完整表达语义"],
      answer: 3,
      explanation: "擦除的前提是底层类型能完整承载语义；越过可空、泛型、接口与数组边界后，编译器必须装箱。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "下列哪个位置会让 value class 发生装箱？",
      options: ["作为泛型实参放进 List", "非空的返回值", "非空、非泛型的函数参数", "直接读取它的底层属性"],
      answer: 0,
      explanation: "泛型实参位置需要保留元素类型区分，编译器只能装箱；其余三项都在可擦除的安全位置。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Java 调用 Kotlin 的 fun load(id: UserId): Long 时会看到什么？",
      code: "@JvmInline value class UserId(val raw: Long)\nfun load(id: UserId): Long = id.raw",
      options: [
        "正常的 load(long)",
        "带后缀的 mangled 方法名，按 load 调不到",
        "load(UserId)，需要先构造包装对象",
        "编译期直接报错，无法调用",
      ],
      answer: 1,
      explanation: "为避免与接收 long 的重载冲突，编译器给方法名加后缀，Java 按原名调不到，通常需要 @JvmName 桥接。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "把一个 value class 当作缓存的键，最容易出的问题是？",
      options: ["哈希值不稳定，无法作为键", "序列化时抛异常", "没有引用身份，按同一性判断的逻辑失效", "编译器拒绝把它放进 Map"],
      answer: 2,
      explanation: "value class 没有稳定的对象身份，=== 编译不过，所有依赖引用相等的缓存、去重与幂等判断都要改成按值比较。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "把 value class 直接当作数据库列类型使用，会发生什么？",
      options: [
        "驱动会自动展开成底层值，无需额外处理",
        "SQLite 拒绝建表，构建期报错",
        "会自动生成一张关联表",
        "返回的是底层值，映射层必须重新构造并校验",
      ],
      answer: 3,
      explanation: "schema 里没有 value class 的位置，只能存底层值；读回来时若映射层跳过校验，脏数据会绕过 init 进入业务。",
    },
  ],
  // ===== kotlin-flow-operators =====
  "kotlin-flow-operators": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "flow 构建块里的代码在什么时候执行？",
      options: ["创建 Flow 对象时立即执行", "每次 collect 时执行一遍", "第一次 collect 后缓存结果", "调用 flowOn 时执行"],
      answer: 1,
      explanation: "冷流不保存执行状态，collect 才建立执行链并运行构建块，多个收集者会各跑一遍。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "flowOn 的作用范围是？",
      options: ["只改变 collect 所在的上下文", "同时改变上游与 collect 的上下文", "只改变上游的上下文", "改变进程的默认调度器"],
      answer: 2,
      explanation: "flowOn 把上游包进一个新上下文，只作用于被它包裹的那一段；collect 仍在调用者的上下文里执行。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "collectLatest 在上游发出新值时做什么？",
      options: ["把新值排进队列等当前处理完", "抛出并发修改异常", "丢弃新值", "取消上一次尚未完成的处理块并重新开始"],
      answer: 3,
      explanation: "collectLatest 用取消实现最新优先，处理块必须可取消，阻塞代码不会被打断。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "StateFlow 与 SharedFlow 的关键差异是？",
      options: [
        "StateFlow 有初值并合并相等值",
        "StateFlow 支持多播，SharedFlow 不支持",
        "StateFlow 的 replay 可以配置",
        "StateFlow 必须手动关闭",
      ],
      answer: 0,
      explanation: "StateFlow 是带初值、做相等合并的状态容器；SharedFlow 的 replay 与缓冲策略可配，适合广播事件。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "热流泄漏最常见的来源是？",
      options: ["操作符链太长", "订阅绑定到了没有结束点的作用域", "使用了 conflate", "StateFlow 的初值为空"],
      answer: 1,
      explanation: "热流本身没有完成语义，泄漏来自收集协程或共享流的宿主作用域永不结束，而不是来自某个操作符。",
    },
  ],
  // ===== kmp-ios-interop =====
  "kmp-ios-interop": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Kotlin 的默认参数导出到 ObjC 头文件后会怎样？",
      options: ["变成可选参数", "变成可变参数", "变成带默认值的宏", "完全消失，调用方必须全量传参"],
      answer: 3,
      explanation: "ObjC 没有默认参数机制，导出层只保留完整签名，需要省略版本就得在 Kotlin 侧显式写重载。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "suspend 函数导出到 Swift 后的形态是？",
      options: [
        "带 completionHandler 的普通方法",
        "Swift 原生的 async 函数",
        "返回 Deferred 的方法",
        "无法导出，必须手写包装",
      ],
      answer: 0,
      explanation: "导出层把挂起调用包成回调，末尾多一个 completionHandler，调用立即返回，结果通过闭包回传。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "旧内存模型下跨线程访问未冻结的 Kotlin 对象会怎样？",
      options: ["驱动自动加锁", "抛出 InvalidMutabilityException", "静默复制一份给另一个线程", "降级为单线程执行"],
      answer: 1,
      explanation: "旧模型要求跨线程共享的对象被冻结，违反即抛异常；新模型放宽了限制，但并发安全责任回到开发者。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Kotlin 的未捕获异常跨到 Swift 侧会发生什么？",
      options: ["变成 NSError 交给调用方", "被静默忽略", "终止进程", "自动重试一次"],
      answer: 2,
      explanation: "ObjC 边界没有异常传播机制，导出层无法翻译异常，未捕获的 Kotlin 异常会直接终止进程。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "共享层把 Flow 包成回调之后，Swift 侧还必须自己管理什么？",
      code: "fun observe(onValue: (Item) -> Unit): CancellableHandle",
      options: [
        "用 KVC 监听 Kotlin 对象的属性",
        "在 Swift 里重新实现一遍背压",
        "把 Flow 转成 NSArray 后遍历",
        "持有一个可取消句柄，并在页面销毁时取消",
      ],
      answer: 3,
      explanation: "Flow 没有 ObjC 对应物，包成回调必须用句柄表达取消；页面销毁时不取消，共享层会继续跑并回调到已释放的视图。",
    },
  ],
  // ===== kmp-ktor =====
  "kmp-ktor": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Ktor 的 HttpTimeout 与 OkHttp 引擎自身的超时是什么关系？",
      options: ["前者完全覆盖后者", "两层独立，任一层先到都会结束请求", "只有引擎配置生效", "只有 HttpTimeout 生效"],
      answer: 1,
      explanation: "Ktor 的超时插件与引擎配置是两套机制，任一侧先触发都会中断请求，所以两处都要按预算设置。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "把 Logging 插件装在 Auth 插件之前，日志里最可能缺什么？",
      options: ["请求路径", "响应状态码", "Authorization 头", "请求耗时"],
      answer: 2,
      explanation: "插件按安装顺序处理请求，Logging 在前时 Auth 还没加头，日志里就看不到鉴权信息，排查会被误导。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "只配了请求总超时、漏掉 socket 超时，会出现什么现象？",
      options: ["连接阶段直接失败", "证书校验必然失败", "重试次数自动增加", "连接建立后服务端不返回时请求一直挂着"],
      answer: 3,
      explanation: "socket 超时管的是连接建立之后的空闲等待，缺了它，慢响应会让请求悬挂到总超时或一直转圈。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "下列哪种请求不适合自动重试？",
      options: ["POST 创建订单且请求体是流式上传", "HEAD 健康检查", "GET 列表接口", "GET 详情接口"],
      answer: 0,
      explanation: "非幂等且请求体不可重放，重试可能产生重复订单或发出空 body，必须由业务层显式处理。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "MockEngine 在 KMP 测试里的主要价值是？",
      options: ["提升真实网络请求速度", "在无网络环境下跑通完整客户端管线", "替代服务端压力测试", "自动生成 DTO"],
      answer: 1,
      explanation: "它只替换传输层，插件、序列化与错误映射都真实执行，适合在公共测试里验证协议兼容与失败处理。",
    },
  ],
  // ===== kmp-sqldelight =====
  "kmp-sqldelight": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SQLDelight 在哪个阶段发现列名写错？",
      options: ["运行期首次查询时", "应用启动建库时", "只有单元测试能发现", "编译期解析 .sq 文件时"],
      answer: 3,
      explanation: "构建插件解析 SQL 并与 schema 比对，列名、参数与类型错误都在编译期报出。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "在 iOS 上通常使用哪个驱动？",
      options: [
        "NativeSqliteDriver",
        "JdbcSqliteDriver",
        "AndroidSqliteDriver",
        "WebSqlDriver",
      ],
      answer: 0,
      explanation: "NativeSqliteDriver 直接调用系统的 SQLite，链接时需要把 sqlite3 带进工程。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "为什么数据库写操作要包在 withContext(Dispatchers.IO) 里？",
      options: ["SQLite 不支持后台线程", "驱动 API 是阻塞的，会占用调用线程", "只有 IO 调度器能开启事务", "为了触发 Flow 的更新通知"],
      answer: 1,
      explanation: "驱动是同步阻塞实现，在主线程执行会卡 UI，必须切到 IO 线程，事务本身也应尽量短。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "schema 变更后只改了建表语句、没有补迁移文件，会发生什么？",
      options: ["构建期直接失败", "运行时会自动补齐迁移", "开发机删库重建正常，升级用户启动时崩溃", "旧数据会被自动转换"],
      answer: 2,
      explanation: "开发期通常删库重建，看不到迁移缺失；线上用户从旧版本升级时，迁移链断裂会在启动时炸开。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "asFlow 的观察式查询能收到更新，前提是？",
      options: ["查询必须返回 List", "必须在主线程执行写操作", "必须开启 WAL 模式", "写操作使用同一个驱动实例"],
      answer: 3,
      explanation: "更新通知由驱动在写操作后发出，跨驱动实例或跨进程的写不会触发同一实例上的通知。",
    },
  ],
  // ===== cmp-resources =====
  "cmp-resources": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "CMP 资源生成访问器带来的核心收益是？",
      options: ["安装包体积更小", "资源引用在编译期校验，改名与删除会直接报错", "支持运行期动态拼接资源名", "不再需要按平台打包"],
      answer: 1,
      explanation: "生成的是强类型属性，资源名错误在编译期暴露；代价是失去动态查找能力，需要自己维护映射。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "CMP 里多语言资源是怎么组织的？",
      options: ["全部写进一个文件用 if 判断", "运行时下载语言包", "按目录后缀形成变体，构建期合并", "通过反射按名称查找"],
      answer: 2,
      explanation: "values-en 这类目录后缀在构建期合并成变体，运行时按 Locale 选择，不走 Android 的 res 解析器。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "共享层的字符串占位标记为什么写成带序号的形式？",
      code: "stringResource(Res.string.hello_user, userName)",
      options: ["为了压缩字符串体积", "避免使用 Unicode 字符", "编译器强制要求这种写法", "让参数顺序可以随语言调整"],
      answer: 3,
      explanation: "不同语言的语序不同，带序号的占位标记能让译文自由调整参数位置，而不会串参数。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "同一张图片在 Android 与 iOS 上内存表现不同，主要原因是？",
      options: ["解码与缓存由各平台实现", "资源文件被压缩了两次", "CMP 不支持图片资源", "像素密度算法不同导致文件不同"],
      answer: 0,
      explanation: "painterResource 最终交给平台解码，位图格式与缓存策略由平台决定，峰值内存需要分平台验证。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "资源缺失为什么常在运行期才暴露？",
      options: ["编译器不生成访问器", "编译期只校验引用，不校验产物是否包含文件", "资源只能从网络加载", "iOS 不支持资源文件"],
      answer: 1,
      explanation: "各平台打包脚本分开维护，漏配目录时构建依然成功，只有运行到读取时才抛异常，需要启动自检兜底。",
    },
  ],
  // ===== hybrid-jsbridge-security =====
  "hybrid-jsbridge-security": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "addJavascriptInterface 的主要风险是？",
      options: ["只暴露带注解的方法", "无法传递字符串参数", "只支持 HTTPS 页面", "对象的公开方法整体暴露给页面，旧版本还能反射逃逸"],
      answer: 3,
      explanation: "注入对象的公开方法都会被页面访问，权限边界过大；旧系统上还能通过反射执行任意命令，现代方案改用消息通道。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "校验页面来源时不能用前缀匹配，原因是？",
      options: ["形似域名可以构造出相同前缀", "系统不提供完整 URL", "前缀匹配无法处理 HTTPS", "前缀匹配性能太差"],
      answer: 0,
      explanation: "app.example.com.evil.com 以合法前缀开头，必须解析出完整 origin 并逐项比对协议、主机与端口。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "bridge 协议里的请求 id 主要用来做什么？",
      options: ["加密请求参数", "让并发调用对上响应并串联日志", "压缩消息体积", "替代 origin 校验"],
      answer: 1,
      explanation: "消息通道是异步的，请求 id 用于匹配响应、支持并发与超时控制，也方便把日志串成一条调用链。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "支付类 bridge 接口的正确做法是？",
      options: ["前端传最终支付状态，原生直接采用", "只校验金额是否为正数", "原生产生订单号，结果以服务端回调为准", "把签名密钥下发给页面自行计算"],
      answer: 2,
      explanation: "敏感能力的最终状态必须由可信端确认，页面传来的支付结果只是展示用，不能作为发货或记账依据。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "容器层必须显式关闭的开关是？",
      options: ["JavaScript 与 DOM 存储", "Cookie 与缓存", "自动播放媒体", "文件访问与混合内容"],
      answer: 3,
      explanation: "文件访问与混合内容是高频攻击面，默认值随系统版本变化，必须显式关闭而不是依赖默认。",
    },
  ],
};
