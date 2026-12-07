// Native Atlas · Android 应用与架构 · 架构与工程（Plus 2 / C）
// 6 个进阶专题：Clean Architecture、MVI 状态、UseCase 层、Repository 缓存、Hilt Module 与作用域。
// 每个专题按机制、取舍、失败模式与可观测性展开；代码为示意，省略 import 与样板代码。
// 全部使用普通字符串书写，不使用模板字面量与插值。

export const ANDROID_APP_PLUS2_C_TOPICS = [
  {
    id: "clean-architecture",
    domainId: "android-app",
    module: "架构与工程",
    title: "Clean Architecture 的依赖方向与边界成本",
    subtitle: "分层不是目录美学：依赖只能向内，边界必须为变更服务。",
    minutes: 42,
    difficulty: 3,
    tags: ["Clean Architecture", "依赖倒置", "模块边界", "领域模型", "架构测试"],
    keyPoints: [
      "依赖规则只约束源码依赖方向：外层可以调用内层，内层不能认识外层",
      "仓库接口由内层定义、外层实现，接口所有权决定替换成本与测试切入点",
      "Context、Bundle、Room Entity 等平台类型必须止步于边界，不能进入 domain",
      "跨层模型映射只在语义真正变化时做，机械逐层复制只增加维护面",
      "模块依赖与架构测试把规则变成构建失败，否则边界会随迭代腐烂",
    ],
    sections: [
      {
        type: "p",
        text: "Clean Architecture 常被简化成 presentation、domain、data 三个目录，但目录不构成架构，真正起作用的是依赖规则：源码依赖只能由外向内，内层不知道外层的存在。domain 定义实体、用例与仓库接口，data 实现接口并处理网络与数据库，presentation 把状态翻译成界面。运行时调用可以从外到内，编译期依赖不能从内到外。这条规则的价值在替换与测试：换掉网络库、换掉数据库、把功能拆成独立模块时，内层不需要改。它也解释了为什么分层本身不产生收益：如果内层仍然引用 Context、Room Entity 或 Retrofit Response，依赖方向只是被目录伪装了，边界并没有建立。边界真正的产物是可替换性与测试缝隙，而不是一组更好看的包名；判断一个边界是否成立，可以问三个问题：内层能否脱离 Android 编译，实现能否在不改业务代码的情况下替换，失败与副作用能否在边界处被拦截。三个问题里有两个答不上来，这层边界就还只是目录。",
      },
      {
        type: "h",
        text: "依赖规则约束源码，不约束调用顺序",
      },
      {
        type: "p",
        text: "运行时，界面调用 UseCase，UseCase 调用仓库接口，实现在 data 层，调用链从外到内再返回，这没有问题。规则约束的是编译期：domain 的构建脚本里不能出现 data 模块，也不能出现 Android 框架依赖。要做到这一点，接口必须由内层拥有。BookmarkRepository 声明在 domain，RoomBookmarkRepository 在 data 实现它，Hilt 在组装层把两者绑定。反过来，如果接口定义在 data，domain 要用它就得依赖 data，依赖箭头立刻反转，模块拆分也失去意义。接口所有权是依赖倒置最容易被忽略的一半：不是有个接口就够了，接口放在哪一层决定了谁能替换谁，也决定了测试时替换的成本。把接口留在内层还有一个附带收益：domain 的单测只需要一个 fake，不必启动 Room、Robolectric 或 MockWebServer，测试反馈从秒级降到毫秒级。判断接口归属有个简单办法：删掉 data 模块，domain 还能不能编译并通过测试；答案是否定的，就说明抽象放错了位置。",
      },
      {
        type: "code",
        title: "接口在内层，平台实现留在 data",
        language: "kotlin",
        code: "// domain 模块：纯 Kotlin，不 import Android 与 data 实现\ninterface BookmarkRepository {\n    fun observe(id: String): Flow<Bookmark?>\n    suspend fun set(id: String, on: Boolean): Result<Unit>\n}\n\nclass ToggleBookmark(\n    private val repository: BookmarkRepository,\n) {\n    suspend operator fun invoke(id: String, signedIn: Boolean): Result<Boolean> {\n        if (!signedIn) return Result.failure(NotSignedIn)\n        val next = repository.observe(id).first()?.on != true\n        return repository.set(id, next).map { next }\n    }\n}\n\n// data 模块：实现内层接口，Room 类型不越过边界\nclass RoomBookmarkRepository(\n    private val dao: BookmarkDao,\n) : BookmarkRepository {\n    override fun observe(id: String): Flow<Bookmark?> =\n        dao.observe(id).map { it?.toDomain() }\n\n    override suspend fun set(id: String, on: Boolean): Result<Unit> =\n        runCatching { dao.upsert(BookmarkEntity(id, on)) }\n}",
      },
      {
        type: "p",
        text: "边界处的模型转换要服务于语义，而不是仪式。网络 DTO 承担序列化与兼容，数据库 Entity 承担表结构与索引，领域模型承担业务不变量，界面状态承担渲染。四者完全合并会让改一个字段牵连全栈，四份机械复制又会让每次加字段改四个文件。判断标准是语义是否变化：如果 DTO 的 createdAt 是字符串、领域模型要 Instant，转换有真实价值；如果两个类字段完全一样，只是名字不同，转换只是噪音。空值、单位、时区、枚举兼容这些差异必须在这一层收敛，否则它们会以 if 判断的形式散落到 UseCase 与 UI 里，最终没人说得清哪个字段可能为空。映射还应明确失败语义：服务端返回了未知枚举、金额字符串无法解析、时间戳越界时，是在 data 层丢弃、降级还是抛领域错误，必须由边界统一决定。把这类判断留给上层，每个调用点都会写出略微不同的版本，线上表现就会变成同一份数据在不同页面显示不同结果。映射函数本身也应被单测覆盖，尤其是默认值、缺字段与版本兼容这几条分支，它们是线上脏数据最常见的入口。",
      },
      {
        type: "h",
        text: "模块与构建：把规则变成编译约束",
      },
      {
        type: "table",
        headers: ["层", "所在模块", "允许依赖", "典型内容"],
        rows: [
          ["presentation", ":feature:detail", ":core:domain、:core:ui", "ViewModel、UiState、Composable"],
          ["domain", ":core:domain", "仅 Kotlin 与协程", "实体、UseCase、仓库接口"],
          ["data", ":core:data", ":core:domain、Retrofit、Room", "Repository 实现、DTO、DAO"],
          ["组装", ":app", "全部模块", "Hilt 入口、导航图、BuildConfig"],
          ["共享 UI", ":core:ui", "仅 UI 工具链", "主题、通用组件，不含业务"],
        ],
      },
      {
        type: "p",
        text: "模块化的意义是把依赖规则变成构建失败，而不是靠评审记忆。feature 模块只依赖 domain 与共享 UI，data 模块实现 domain 接口，app 负责组装。这样 domain 里误写一个 android.net.Uri，编译就会失败；feature 想直接拿 DAO，也会因为没声明依赖而失败。进一步可以用架构测试固化规则：扫描 domain 的 import，禁止 android、retrofit、room 前缀；扫描模块依赖图，禁止 feature 之间互相依赖。Gradle 的 api 与 implementation 也要分清，api 会把依赖泄漏给下游，等于悄悄扩大内层的可见范围。约束只有落在构建系统里才会长期有效，写在文档里的规则通常撑不过两个迭代。模块拆得对不对，还可以看构建图是否可并行：domain 与 data 能并行编译、feature 之间没有边，增量构建才会真正变快；如果拆完后每次改动仍触发全量重编，说明模块之间还留着隐藏耦合。",
      },
      {
        type: "h",
        text: "代价、失败模式与演进路径",
      },
      {
        type: "callout",
        tone: "warn",
        title: "目录不是边界",
        text: "把类放进 domain 包，却让 domain 依赖 data 的模型，依赖箭头仍然是反的。判断边界只看 import 与模块依赖，不看包名。",
      },
      {
        type: "p",
        text: "Clean 的成本是真实的：模块数量增加、增量编译变慢、跨模块导航需要契约、映射代码需要维护。两人维护的单模块应用引入五层结构，收益很可能为负；十人并行、多团队交付时，没有边界就会出现改一个字段跑全量回归。演进路径比一次到位可靠：先把领域模型与仓库接口抽成纯 Kotlin 模块，让 domain 真正不依赖 Android；再把 data 拆出去；最后按变更频率拆 feature。每一步都以这次改动的影响半径是否缩小为验收，而不是以模块数量为目标。过度设计与技术债一样昂贵，区别只是前者看起来更整齐。还有一个常被忽略的成本是组织成本：模块边界意味着接口变更需要跨团队沟通，如果团队本身没有按模块划分，代码边界会与沟通边界错位，最终靠临时补丁绕过约束。先把团队与代码的边界对齐，再决定拆到哪一层，通常比先画架构图更有效。",
      },
      {
        type: "list",
        items: [
          "domain 模块的依赖里是否出现 android、retrofit、room",
          "仓库接口是否由 domain 拥有，实现是否在 data",
          "DTO、Entity、领域模型之间是否存在无语义的机械映射",
          "feature 之间是否通过导航契约通信，而不是直接互相依赖",
          "架构规则是否有自动化测试或构建约束兜底",
        ],
      },
    ],
    interview: [
      {
        q: "依赖规则约束的到底是运行时的调用链，还是源码的依赖方向？",
        a: "约束的是源码依赖方向。运行时必然存在外层调用内层，否则用例无法被触发；编译期则要求内层不能 import 外层类型。判断是否违反规则，不看调用栈，看 domain 的构建脚本与 import。违反后代码可能仍能运行，但内层被外层绑架，独立编译、替换实现与单测都会变难。",
        level: "高频",
      },
      {
        q: "仓库接口应该定义在哪一层，为什么？",
        a: "定义在 domain，由 data 实现。domain 的 UseCase 只依赖接口，不知道 Retrofit 与 Room；data 的依赖箭头指向 domain。若接口放 data，domain 依赖 data 才能编译，依赖方向反转，替换数据源会牵动业务层。接口归属也决定测试替身放在哪：fake 实现 domain 接口即可，无需启动数据库。",
        level: "高频",
      },
      {
        q: "DTO、Entity 与领域模型必须一一对应吗？",
        a: "不必。三者职责不同，字段可以不同；只有在语义真正变化时才需要转换，例如时间格式、金额单位、可空性、枚举兼容。若三者完全同构，保留一层到两层即可，机械复制会增加改动面。关键是让平台类型止步于边界，不要让 Room Entity 或网络 DTO 进入 UI 与 UseCase。",
        level: "进阶",
      },
      {
        q: "两人团队做 Clean 如何避免过度设计？",
        a: "先满足两条硬约束：domain 纯 Kotlin、接口由内层拥有；模块数量按变更频率逐步增加。单模块内用包分层也能获得大部分收益，等某个 feature 的改动开始频繁牵连其他人，再拆模块。用影响半径验收：一次需求碰了几个模块、跑多久回归。若拆分后构建更慢、映射更多、沟通更重，就说明拆早了。",
        level: "进阶",
      },
      {
        q: "domain 需要 Context、字符串资源或当前时间时怎么办？",
        a: "时间用注入的 Clock，ID 用 IdGenerator，字符串用资源 id 或领域错误类型，由 presentation 翻译；确实需要平台能力时，在 domain 定义窄接口（如 Clock、FileStore），在 data 或平台层实现。不要把 Context 传进 domain，它会带来生命周期、泄漏与可测性问题。domain 的方法应能在纯 JVM 单测里运行。",
        level: "系统",
      },
      {
        q: "如何在 CI 里防止依赖规则回退？",
        a: "三层：Gradle 模块依赖本身是第一道，未声明的依赖无法编译；架构测试扫描 import 与包依赖，禁止 domain 出现 android、retrofit、room；模块图测试禁止 feature 横向依赖与循环。把规则做成测试而不是文档，失败信息指向具体文件与依赖。对 api 与 implementation 的审计也要纳入，避免依赖通过 api 泄漏到下游。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "domain 模块直接引用 Room 的 Entity，最直接的后果是？",
        options: [
          "domain 无法在纯 JVM 单测中构造，且依赖方向被数据层绑架",
          "Room 会在编译期报错，因为 Entity 不能跨模块",
          "应用启动时会重复创建数据库",
          "Entity 会被自动序列化进 Bundle",
        ],
        answer: 0,
        explanation: "Entity 带着 Room 注解与平台类型进入 domain，domain 的编译与测试都被数据层拖住，依赖箭头也从内向外反转。",
      },
      {
        q: "仓库接口定义在 data 层、由 domain 的 UseCase 使用，会发生什么？",
        options: [
          "domain 必须依赖 data 才能编译，依赖箭头反转",
          "data 会自动实现接口，无需 Hilt",
          "UseCase 无法被 ViewModel 调用",
          "接口会被编译器内联，没有影响",
        ],
        answer: 0,
        explanation: "接口位置决定了谁拥有抽象；放在 data 层时，domain 为了引用它只能依赖 data，内层不再独立。",
      },
      {
        q: "关于跨层模型映射，哪条最准确？",
        options: [
          "每一层都必须有独立模型，字段完全一致也不能省略",
          "只有语义发生变化时才需要映射，平台类型必须止步于边界",
          "映射应尽量放在 UI 层，方便展示",
          "DTO 可以直接作为领域模型，减少样板代码",
        ],
        answer: 1,
        explanation: "映射的价值是隔离语义与平台差异；同构模型可以合并，而 Context、Entity、Response 这类类型不能穿过边界。",
      },
    ],
  },
  {
    id: "mvi-state",
    domainId: "android-app",
    module: "架构与工程",
    title: "MVI 状态机：单一 State、Reducer 与副作用",
    subtitle: "把屏幕当成状态机：所有变化可推导，所有副作用可追踪。",
    minutes: 44,
    difficulty: 3,
    tags: ["MVI", "单向数据流", "Reducer", "StateFlow", "副作用"],
    keyPoints: [
      "单一不可变 State 让非法组合无法表示，渲染退化为状态到视图的纯映射",
      "Reducer 必须是纯函数：不挂起、不访问 IO、不读取当前时间或随机数",
      "副作用与状态分离，Effect 只消费一次，不能塞进 State 等待重放",
      "StateFlow 会合并中间值，因此不能当事件总线，也不能当审计日志",
      "异步结果要带请求序号或取消旧任务，否则旧响应会覆盖新状态",
    ],
    sections: [
      {
        type: "p",
        text: "MVI 常被理解成“把所有字段塞进一个 data class”，但真正的变化是约束：用户操作被建模为 Intent，状态只能由 reducer 从旧状态推导，副作用被推到状态机之外。这样屏幕变成一台可重放的机器：给定初始状态与 Intent 序列，输出唯一。收益在调试与协作：线上收到一段 Intent 日志就能本地重放；新增状态时编译器会逼你处理所有分支；UI 只做状态到视图的映射，不再持有业务判断。代价是样板代码与抽象成本：每个点击都要定义 Intent，每个异步结果都要回到 reducer，简单页面会被流程放大。判断是否值得，看状态是否存在多来源并发、是否存在难以复现的时序问题、是否有多个入口修改同一屏幕。若只是一个静态表单，MVVM 的方法调用更经济。另一个常被忽略的收益是可测试性：状态机的输入输出都是普通对象，不需要启动 Activity，也不依赖真实网络；这让“连续点击两次会发生什么”这类问题可以在毫秒级单测里回答，而不是靠手工复现。",
      },
      {
        type: "h",
        text: "从 Intent 到 State：一条可重放的链",
      },
      {
        type: "p",
        text: "Intent 描述发生了什么，不描述怎么做；State 描述屏幕当前是什么，不携带 Channel 或 View；Effect 描述只能发生一次的事，例如导航、Toast、震动。Reducer 的签名是旧状态加 Intent 得到新状态，必须是纯函数：不读数据库、不发请求、不取当前时间，所有不确定性都由调用方放进 Intent 或通过依赖注入传入。纯函数带来两个直接能力：单测不需要协程与框架，日志可以按序重放。状态迁移还要定义非法路径：未加载完成时点击提交应该被忽略还是排队，重复提交应该合并还是拒绝，这些规则写在 reducer 里，而不是散落在按钮的 enabled 判断中。初始状态要能区分“尚未加载”与“加载完成但为空”，否则首帧会闪空态。Intent 的命名也要面向业务而不是控件：AmountChanged 比 EditTextChanged 更容易在日志里读懂，也避免 UI 改版时状态机跟着改名。粗粒度的 Intent 能减少分支，细粒度的 Intent 便于重放，取舍点在于这个动作是否需要被单独观测。",
      },
      {
        type: "code",
        title: "纯 reducer 加一次性 Effect",
        language: "kotlin",
        code: "sealed interface PaymentIntent {\n    data class AmountChanged(val raw: String) : PaymentIntent\n    data object Submit : PaymentIntent\n    data class Succeeded(val orderId: String) : PaymentIntent\n    data class Failed(val message: String) : PaymentIntent\n}\n\ndata class PaymentState(\n    val amount: String = \"\",\n    val submitting: Boolean = false,\n    val error: String? = null,\n    val paidOrderId: String? = null,\n)\n\nfun PaymentState.reduce(intent: PaymentIntent): PaymentState = when (intent) {\n    is PaymentIntent.AmountChanged -> copy(amount = intent.raw, error = null)\n    PaymentIntent.Submit ->\n        if (submitting) this else copy(submitting = true, error = null)\n    is PaymentIntent.Succeeded -> copy(submitting = false, paidOrderId = intent.orderId)\n    is PaymentIntent.Failed -> copy(submitting = false, error = intent.message)\n}\n\nclass PaymentViewModel(\n    private val pay: PayOrderUseCase,\n) : ViewModel() {\n    private val _state = MutableStateFlow(PaymentState())\n    val state: StateFlow<PaymentState> = _state.asStateFlow()\n\n    private val _effect = Channel<PaymentEffect>(Channel.BUFFERED)\n    val effect: Flow<PaymentEffect> = _effect.receiveAsFlow()\n\n    private var submitJob: Job? = null\n\n    fun dispatch(intent: PaymentIntent) {\n        val next = _state.value.reduce(intent)\n        if (next == _state.value) return\n        _state.value = next\n        when (intent) {\n            PaymentIntent.Submit -> submit()\n            is PaymentIntent.Succeeded -> _effect.trySend(PaymentEffect.OpenOrder(intent.orderId))\n            else -> Unit\n        }\n    }\n\n    private fun submit() {\n        submitJob?.cancel()\n        submitJob = viewModelScope.launch {\n            pay(_state.value.amount)\n                .onSuccess { dispatch(PaymentIntent.Succeeded(it)) }\n                .onFailure { dispatch(PaymentIntent.Failed(it.readable())) }\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "副作用最容易破坏单向数据流。网络请求、写数据库、发通知都应发生在 reducer 之外：ViewModel 收到 Intent 后先 reduce 出 loading，再启动协程，结果以新的 Intent 回到 reducer。Effect 通道只负责一次性动作，不进入 State；若把导航写进 State，进程恢复或旋转后就会重复跳转。Channel 保证单消费者但不广播，SharedFlow(replay = 0) 支持多订阅却可能在订阅者离场时丢事件；更稳的做法是把“待处理动作”作为 State 字段，UI 执行后回调 consume，代价是必须显式清理。要区分“可重建的状态”与“不可重放的效果”：前者应进 SavedStateHandle，后者只活一次。判断标准是动作重复执行的后果，重复导航与重复扣款不可接受，重复提示通常可以容忍。Effect 的消费端也要绑定生命周期：用 repeatOnLifecycle 在 STARTED 时收集，避免页面不可见时弹窗；如果 Effect 可能在高频路径产生，通道容量与背压策略要显式选择，否则 send 会挂起或丢弃。",
      },
      {
        type: "h",
        text: "并发、时序与状态一致性",
      },
      {
        type: "table",
        headers: ["问题", "典型症状", "处理方式"],
        rows: [
          ["旧请求覆盖新结果", "快速切换筛选后列表回退", "给请求打 generation，丢弃过期响应"],
          ["重复提交", "连点按钮产生两笔订单", "reducer 拒绝 submitting 中的 Submit"],
          ["中间态丢失", "进度从 0 直接跳到 100", "StateFlow 会合并，进度改用独立通道"],
          ["旋转后重复导航", "结果页被压入两次", "导航走 Effect 或消费型状态"],
          ["大 State 重组", "每敲一个字整屏闪烁", "按区块拆分 State 或下沉读取"],
        ],
      },
      {
        type: "p",
        text: "StateFlow 是 conflated 的：收集慢时只会看到最新值，中间状态被合并。这对渲染是优点，对审计与动画是缺点，所以不要把 StateFlow 当事件总线，也不要用它记录每一次状态变化。异步结果乱序是 MVI 最常见的线上问题：用户先点 A 再点 B，A 的响应晚到，把 B 的结果覆盖。解决办法不是加 delay，而是让每次请求带上递增序号或使用 flatMapLatest 取消旧任务，reducer 只接受与当前序号匹配的结果。取消要透传，不能把 CancellationException 当成业务失败弹提示。输入类 Intent 还应做 debounce 或采样，避免每个字符都触发一次网络请求；对分页列表，序号还要与页码绑定，避免第二页的结果覆盖第一页；刷新时则要清空页码与旧条目，否则会出现重复 key。提交类 Intent 要在 reducer 里做幂等，防止重复点击产生两笔订单。并发还要考虑共享状态的竞争：多个协程同时 dispatch 时，先读后写可能丢失更新，可以在 ViewModel 内用 Mutex 串行化 reducer 调用，或把所有修改都投递到单线程的 actor；这两种做法都比在 UI 层加锁可靠。",
      },
      {
        type: "h",
        text: "可观测性与测试",
      },
      {
        type: "callout",
        tone: "tip",
        title: "Reducer 是唯一允许改状态的地方",
        text: "如果某段代码绕过 reducer 直接给 State 赋值，重放与测试就失效了。把所有状态变更收口到一个纯函数，是 MVI 最值得坚持的纪律。",
      },
      {
        type: "p",
        text: "可观测性来自 Intent 与 State 的配对日志：记录 Intent 类型、关键参数、耗时与结果状态，而不是把整个 State 打印出来。State 里可能有手机号、地址与令牌，日志必须脱敏；生产环境可以只记哈希或字段名。排查时序问题时，把同一会话的 Intent 按序重放，比在 UI 层加日志更快定位。测试分三层：reducer 是纯函数，直接断言输入输出；ViewModel 用虚拟调度器验证 Intent 到 Effect 的顺序；UI 只测状态到渲染的映射。单一 State 的代价是重组范围：Compose 中读取整个 State 的组件会因任意字段变化而重组，应按区块拆分或把读取下沉到叶子节点。粒度不是越细越好，拆得太碎会失去跨字段一致性，也会让一次业务变化变成多次状态提交。测试异步逻辑时用 StandardTestDispatcher 控制虚拟时间，断言状态序列而不是最终值；只断言最终状态会漏掉“先闪错再正确”这类 UI 事故，而状态序列能把中间态固化成回归用例。",
      },
      {
        type: "list",
        items: [
          "reducer 中是否出现 IO、suspend 调用或 System.currentTimeMillis",
          "导航与 Toast 是否走一次性 Effect，而不是留在 State 中",
          "重复点击、快速切换与旧响应是否有明确的丢弃规则",
          "State 是否可序列化，进程恢复后能否重建首帧",
          "日志是否脱敏，能否按 Intent 序列复现一次线上问题",
        ],
      },
    ],
    interview: [
      {
        q: "MVI 与 MVVM 的核心差别是什么，什么规模下值得选 MVI？",
        a: "MVVM 暴露多个可观察字段，View 调方法改状态；MVI 把操作收敛为 Intent，由纯 reducer 推导单一 State。MVI 的收益是状态一致性、可重放与可日志化，代价是样板代码与学习成本。状态来源多、并发时序复杂、多人改同一屏幕时收益明显；单表单、字段少于五个时 MVVM 更经济。也可以折中：单一 State 加方法调用，不引入完整 reducer。",
        level: "高频",
      },
      {
        q: "为什么 reducer 必须是纯函数，副作用应该放在哪里？",
        a: "纯函数才能重放与单测：同样的旧状态与 Intent 必须得到同样的新状态，因此不能读时间、随机数、数据库或网络。副作用放在 reducer 之外：ViewModel 接收 Intent 后先 reduce 出 loading，再启动协程执行请求，结果以新 Intent 回到 reducer；导航与提示走 Effect 通道。这样副作用只发生一次，状态仍可重放。",
        level: "高频",
      },
      {
        q: "为什么不能把 StateFlow 当事件总线？一次性事件怎么发？",
        a: "StateFlow 持有当前值并向新订阅者重放，配置变更或重新订阅会让上一次导航、Toast 再次触发。事件语义是发生过一次，与当前状态不同。可以用 Channel(BUFFERED) 加 receiveAsFlow，保证单消费者不重放；需要多订阅时用 SharedFlow(replay = 0)，但订阅者离场期间会丢事件。更稳的是把待处理动作放进 State，UI 执行后显式 consume。",
        level: "进阶",
      },
      {
        q: "用户快速切换筛选条件，旧请求晚到覆盖了新结果，如何解决？",
        a: "给每次请求分配递增序号或保存当前 Job，响应回来时只接受序号匹配的结果；也可以用 flatMapLatest 在切换到新条件时取消旧请求。关键是让丢弃成为显式规则，而不是靠 delay 或祈祷网络顺序。取消异常要原样透传，不能当作业务失败。若请求不可取消，仍需在 reducer 入口校验 generation，避免旧结果写回。",
        level: "进阶",
      },
      {
        q: "旋转或进程恢复后，如何避免重复导航又保住用户状态？",
        a: "把可重建的状态放进 SavedStateHandle 或 SavedStateRegistry，例如已支付的订单号；把只能发生一次的动作放 Effect，并在消费后立即清除标记。若用状态表达导航，需要定义消费语义，恢复时先判断该状态是否已被处理。重复导航的根因通常是把一次性动作留在普通 State 中，恢复后 UI 又读到了它。",
        level: "系统",
      },
      {
        q: "单一 State 在 Compose 中有什么性能代价，如何拆分？",
        a: "Compose 以 State 对象为订阅粒度，读取整个 State 的组件会因任意字段变化而重组；大对象 copy 也有成本。可以按屏幕区块拆成两三个 State，各自独立更新；或把读取下沉到叶子组件，用 derivedStateOf 只暴露需要的字段。但拆得太碎会失去跨字段一致性，也增加状态提交次数。拆分应沿消费边界，而不是按字段机械切开。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "StateFlow 的 conflated 特性意味着什么？",
        options: [
          "每个中间值都会被收集，适合做审计日志",
          "收集慢时只保留最新值，中间状态可能被跳过",
          "它会在订阅者离开时缓存所有事件",
          "它保证每个值只被一个订阅者消费",
        ],
        answer: 1,
        explanation: "StateFlow 只保留当前值并合并快速更新，适合渲染最新状态，不适合记录每一次变化或投递一次性事件。",
      },
      {
        q: "在 reducer 中直接调用下单接口，最直接的后果是？",
        options: [
          "状态无法重放，测试与线上问题定位失去确定性",
          "接口会自动重试两次",
          "State 会被序列化进 Bundle",
          "Compose 无法读取该 State",
        ],
        answer: 0,
        explanation: "reducer 变成有副作用的函数后，同样的输入可能得到不同结果，重放、单测与日志比对都不再可靠。",
      },
      {
        q: "防止连点按钮产生两笔订单，最可靠的落点是？",
        options: [
          "在按钮上设置 500 毫秒的防抖",
          "在 reducer 中拒绝 submitting 状态下的重复 Submit",
          "在请求返回后比较订单金额",
          "在页面上显示加载动画",
        ],
        answer: 1,
        explanation: "防抖只是减少概率，真正的幂等要落在状态机入口；服务端仍应使用幂等键兜底。",
      },
    ],
  },
  {
    id: "usecase-layer",
    domainId: "android-app",
    module: "架构与工程",
    title: "UseCase 层：业务事务的边界与编排",
    subtitle: "UseCase 不是 Repository 的转发器，而是一次用户意图的事务边界。",
    minutes: 40,
    difficulty: 3,
    tags: ["UseCase", "领域层", "事务边界", "幂等", "可测试性"],
    keyPoints: [
      "UseCase 的粒度是一次用户意图或一个业务事务，而不是一个仓库方法",
      "跨仓库编排、规则校验、幂等与顺序保证应收敛在 UseCase",
      "UseCase 保持无状态与平台无关，时间、ID、调度器通过构造注入",
      "事务原子性由数据层实现，但事务边界与失败语义由 UseCase 定义",
      "纯透传的 UseCase 应删除；UseCase 调 UseCase 要警惕循环与层级膨胀",
    ],
    sections: [
      {
        type: "p",
        text: "UseCase 层最常见的两种失败是空壳与上帝类。空壳把仓库方法原样转发，多一个文件、多一次跳转，读代码的人还要确认它到底做了什么；上帝类把登录、下单、埋点、导航全塞进一个 invoke，任何改动都要回归整条链路。真正的边界应该按用户意图划分：一次点击、一次提交、一次同步，对应一个业务事务。这个事务可能只用一个仓库，也可能组合库存、价格、订单三个仓库，还可能包含权限校验、幂等键生成与失败补偿。粒度判断不看代码行数，而看“这件事失败时，用户需要重试整体还是局部”，以及“这段规则是否会被多个入口复用”。还有一个实用信号：如果这个 UseCase 的方法名无法用一个动词短语概括，需要加 And 才能描述，通常说明它承担了多个事务，应该拆开。",
      },
      {
        type: "h",
        text: "粒度：用户意图，而不是仓库方法",
      },
      {
        type: "p",
        text: "如果删掉一个 UseCase，调用方只需要把 repository 换进来、少一行代码，它大概率没有存在价值；如果删掉后调用方要自己组合三个仓库、补两段校验、处理一次回滚，那它就在承担真实职责。组合之外，UseCase 还适合承载领域规则：未登录不能收藏、优惠券不能叠加、库存不足要给出可替换商品、重复提交必须命中同一幂等键。这些规则如果散落在 ViewModel，每个入口都会实现一遍，最终出现详情页能下单、活动页不能下单的差异。UseCase 的命名应该是动词短语，例如 PlaceOrder、ToggleBookmark、SyncInbox，而不是 OrderRepositoryWrapper。规则校验还应返回结构化错误，而不是布尔值：库存不足要带可售数量，价格变化要带新总价，优惠券失效要带原因。这样调用方不需要再查一次，也能把“为什么失败”准确传给用户。",
      },
      {
        type: "code",
        title: "一次下单事务：校验、比价、幂等与创建",
        language: "kotlin",
        code: "class PlaceOrderUseCase(\n    private val cart: CartRepository,\n    private val pricing: PricingRepository,\n    private val orders: OrderRepository,\n    private val ids: IdGenerator,\n    private val clock: Clock,\n) {\n    suspend operator fun invoke(request: PlaceOrder): Result<OrderId> {\n        val lines = cart.lines(request.cartId)\n        if (lines.isEmpty()) return Result.failure(EmptyCart)\n\n        val quote = pricing.quote(lines, request.coupon)\n            .getOrElse { return Result.failure(it) }\n        if (quote.payable != request.expectedTotal) {\n            return Result.failure(PriceChanged(quote.payable))\n        }\n\n        val id = ids.newId()\n        return orders.create(\n            OrderDraft(\n                id = id,\n                lines = lines,\n                amount = quote.payable,\n                idempotencyKey = request.idempotencyKey,\n                createdAt = clock.now(),\n            ),\n        )\n    }\n}",
      },
      {
        type: "p",
        text: "事务边界是最容易争执的地方。UseCase 定义“哪些步骤必须一起成功、失败后用户看到什么”，但原子性通常由数据层实现：Room 的 withTransaction 保证订单与明细同写同败，服务端的幂等键保证重试不会重复扣款。如果跨了网络与数据库，就不存在真正的本地事务，只能做补偿：先创建待支付订单，再扣库存，失败时把订单标记为取消并释放库存；补偿动作本身也要幂等，否则重试会释放两次。UseCase 还要定义失败语义：库存不足是可重试还是换商品，价格变化是提示用户确认还是直接失败，网络超时是保持 pending 还是回滚。把这些写进返回类型或领域错误，比让 UI 根据字符串猜要可靠得多。跨进程边界时还要考虑“未知结果”：请求已经发出但响应丢失，此时既不能当成功也不能当失败，应该以幂等键查询服务端状态，再决定继续、回滚还是等待。未知结果被当成失败并触发补偿，是重复扣款与库存错乱的常见来源。",
      },
      {
        type: "h",
        text: "编排：并行、失败与事务",
      },
      {
        type: "table",
        headers: ["场景", "策略", "主要代价"],
        rows: [
          ["价格与库存互不依赖", "coroutineScope 内并行请求", "任一失败要取消另一支，错误需合并"],
          ["先扣库存再建单", "顺序执行加补偿", "中间态需要持久化，补偿要幂等"],
          ["网络超时未知结果", "带幂等键重试并查询状态", "需要服务端支持幂等查询"],
          ["多步骤部分失败", "Saga 或状态机推进", "实现复杂，需对账与人工兜底"],
          ["高频重复提交", "UseCase 入口合并或拒绝", "要区分用户意图与网络重试"],
        ],
      },
      {
        type: "p",
        text: "并行编排要用 coroutineScope 或 supervisorScope 明确失败策略：coroutineScope 下一支失败会取消其余分支，适合“缺一不可”的聚合；supervisorScope 允许各自失败，适合“头部失败不影响列表”的场景。无论哪种，都要处理取消传播，不能把 CancellationException 吞掉当成业务错误。重试也要有边界：只对幂等操作重试，指数退避并设上限，重试前先查状态，避免“请求已成功但响应丢失”导致重复执行。UseCase 还要决定顺序：先校验再扣减，先落单再支付，顺序错了会让补偿变得不可能。并发与顺序不是实现细节，而是业务语义的一部分。还要给整个事务设超时预算：单步超时之和可能远超用户耐心，应该在 UseCase 层用 withTimeout 包住整体，并把剩余预算传给下游；超时后同样要按未知结果处理，而不是直接重试。",
      },
      {
        type: "h",
        text: "无状态、可测试与演进",
      },
      {
        type: "p",
        text: "UseCase 应保持无状态：每次调用所需的一切都从参数或构造依赖获得，不在字段里缓存当前用户、当前订单或上一次结果。单例 UseCase 加可变字段会在并发调用时串数据，测试也会因为顺序依赖变得脆弱。需要串行化的场景用 Mutex 或 actor 包住临界区，而不是把状态挂在 UseCase 上。平台无关同样重要：不持有 Context、不读资源、不直接取系统时间，时间用 Clock、ID 用 IdGenerator、调度器从构造注入。这样 UseCase 可以在纯 JVM 里用 fake 仓库测试，虚拟时间一推，重试与超时都能在毫秒内验证。错误也应返回领域类型而不是资源字符串：把文案留给 presentation，同一错误在详情页可以提示重试，在结算页可以引导换货，domain 不需要知道这些差异。",
      },
      {
        type: "p",
        text: "UseCase 调 UseCase 并非绝对禁止：下单前调用 CalculateDiscount、登录后调用 SyncProfile 都是合理的复用。风险在于层级膨胀与循环依赖：A 调 B、B 又调 A，编译能过，运行时递归；或者为了复用把参数塞成一个大对象，最后每个 UseCase 都依赖整张图。控制方法是让被调用的 UseCase 保持窄输入输出，调用方只组合结果；出现循环时，把共享规则下沉到领域服务或仓库，而不是互相调用。纯透传的 UseCase 应该合并回仓库或直接由 ViewModel 调用，层级不是越多越清晰，能说清职责的层才有价值。演进时可以先用一个较粗的 UseCase 包住整条流程，等某个步骤开始被复用或独立变化，再把它抽成更细的用例，而不是一开始就画出十几个类。",
      },
      {
        type: "list",
        items: [
          "删掉这个 UseCase，调用方是否只少了一行转发代码",
          "事务边界与失败语义是否在类型上显式表达",
          "重试是否只作用于幂等操作，是否先查询未知结果",
          "UseCase 是否持有 Context、资源字符串或可变字段",
          "UseCase 之间是否存在循环调用或共享大参数对象",
        ],
      },
    ],
    interview: [
      {
        q: "UseCase 与 Repository 的职责边界在哪里？",
        a: "Repository 负责数据访问与数据源组合，回答“数据从哪来、怎么存”；UseCase 负责一次用户意图的业务编排，回答“这件事按什么规则、什么顺序完成”。校验、跨仓库组合、幂等、补偿与失败语义属于 UseCase；缓存、分页、事务实现属于 Repository。若 UseCase 只是转发一个仓库方法，就该删除；若 Repository 开始判断优惠券能否叠加，规则就放错了层。",
        level: "高频",
      },
      {
        q: "UseCase 为什么应该无状态？有状态会出什么问题？",
        a: "无状态让每次调用相互独立，并发安全、可重试、可测试。若在字段里缓存当前用户或上一次结果，单例注入下多个页面会共享同一份可变状态，出现串数据与竞态；测试也会依赖调用顺序。需要串行化时用局部 Mutex 或 actor，而不是把状态挂在 UseCase 上。依赖如 Clock、IdGenerator、Dispatcher 也应通过构造注入，保持确定性与平台无关。",
        level: "高频",
      },
      {
        q: "事务边界应该放在 UseCase 还是 Repository？",
        a: "边界语义在 UseCase，原子性实现 Repository。UseCase 决定哪些步骤必须一起成功、失败后如何补偿、用户看到什么错误；Repository 用 Room 的 withTransaction 或服务端事务保证同写同败。跨网络与数据库时没有本地事务，只能用 Saga 与补偿，补偿动作必须幂等。把事务注解随手加在 Repository 的每个方法上，会让跨仓库操作失去整体语义。",
        level: "进阶",
      },
      {
        q: "下单链路部分失败，如何设计补偿与重试？",
        a: "先把流程拆成可持久化的步骤，每步有明确状态：待扣库存、已扣库存、待建单、已完成、已取消。失败时按状态回退，补偿前先查当前状态，避免重复释放。重试只对幂等步骤开放，使用幂等键与指数退避；超时属于未知结果，要先查询再决定重试。无法自动恢复的进入对账或人工队列，并记录每一步的输入与结果。补偿不是万能的，能通过顺序设计避免的中间态优先避免。",
        level: "进阶",
      },
      {
        q: "UseCase 调用 UseCase 什么时候合理，如何避免循环？",
        a: "复用一段稳定的业务规则时合理，例如下单前计算折扣、登录后同步资料。前提是被调用方输入输出窄、无副作用耦合。避免循环的做法是保持调用方向单一：编排型 UseCase 调规则型 UseCase，规则型不再回调编排型；出现双向依赖时，把共享规则下沉为领域服务，或把数据准备上移到调用方。分层测试也能暴露问题：为每个 UseCase 单独写测试时，如果必须构造一整棵调用树，说明耦合过深。",
        level: "系统",
      },
      {
        q: "如何测试 UseCase 的并发、重试与幂等？",
        a: "用 fake 仓库精确控制返回顺序与异常，用 runTest 的虚拟调度器推进时间，验证重试次数、退避间隔与最终状态。并发用多个协程同时调用，断言只产生一次副作用或结果一致；幂等用同一幂等键调用两次，断言仓库只写入一次。还要测取消：在挂起点取消后，确认没有残留写入与未释放资源。测试关注行为契约，不 mock 到每一行实现。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "下列哪个 UseCase 最应该被删除或合并？",
        options: [
          "组合库存、价格、订单并生成幂等键的下单用例",
          "只调用 repository.getUser(id) 并原样返回的用户用例",
          "校验优惠券叠加规则并计算最终价的计价用例",
          "登出时清理会话、取消同步并上报的用例",
        ],
        answer: 1,
        explanation: "纯透传不承载规则、组合或事务语义，只会增加层级；其余三个都在做真实编排或校验。",
      },
      {
        q: "跨仓库下单要求订单与明细同写同败，事务实现最应该放在？",
        options: [
          "ViewModel 中依次调用两个仓库",
          "Repository 内用数据库事务保证原子性，UseCase 定义边界与失败语义",
          "UseCase 中手动 try-catch 后删除已写入的数据",
          "UI 层在失败时提示用户重试",
        ],
        answer: 1,
        explanation: "原子性属于数据层能力，事务边界与补偿语义属于 UseCase；手动删除无法保证并发与崩溃场景。",
      },
      {
        q: "UseCase 返回资源字符串或直接弹 Toast，主要违反了什么？",
        options: [
          "单一职责，因为 UseCase 只能做一件事",
          "平台无关与展示分离，domain 不应依赖 Android 资源",
          "开闭原则，因为文案会变化",
          "依赖倒置，因为 Toast 是接口",
        ],
        answer: 1,
        explanation: "UseCase 应返回领域错误，由 presentation 翻译成文案；直接依赖资源与 UI 会让 domain 无法纯 JVM 测试。",
      },
    ],
  },
  {
    id: "repository-cache",
    domainId: "android-app",
    module: "架构与工程",
    title: "Repository 缓存：单一数据源与失效策略",
    subtitle: "缓存不是加一层 Map，而是定义新鲜度、所有权与失败语义。",
    minutes: 45,
    difficulty: 3,
    tags: ["Repository", "缓存", "单一数据源", "缓存失效", "离线优先"],
    keyPoints: [
      "UI 只订阅单一数据源，网络结果写回数据源，而不是直接回给界面",
      "缓存键必须包含用户、语言与查询参数，否则会跨账号或跨环境串数据",
      "新鲜度用时间戳与 ETag 显式表达，stale-while-revalidate 要向上暴露 refreshing",
      "并发未命中要单飞合并，避免缓存击穿在瞬间把后端打垮",
      "失效要覆盖登出、写操作与 schema 升级；失败时保留旧数据而不是清空",
    ],
    sections: [
      {
        type: "p",
        text: "Repository 缓存最常见的误区，是把缓存当成“在仓库里加一个 Map”。真正需要定义的是三件事：谁是数据的唯一来源、数据什么时候算新鲜、失效由谁触发。移动端的缓存通常有三层：内存缓存负责同一会话内的快速读取，数据库负责跨进程与离线，HTTP 缓存负责条件请求与带宽。三层如果各自为政，UI 会看到同一份数据在不同页面不一致。可靠的做法是选定一个单一数据源，通常是可以观察的数据库，网络结果先写库，界面只订阅库的变更；内存缓存与 HTTP 缓存退化为加速手段，而不是第二份真相。选择哪一层作为单一数据源，取决于数据是否需要跨进程存活与离线可读：用户资料、消息、订单这类需要离线与多页面共享的数据应落在数据库；纯展示的远程配置可以用内存加 TTL。无论选哪层，都要保证写入路径唯一，不能让推送、刷新与分页各自维护一份副本。",
      },
      {
        type: "h",
        text: "单一数据源与读写路径",
      },
      {
        type: "p",
        text: "读路径应该只有一条：界面订阅仓库暴露的 Flow，仓库把数据库的变更映射成领域对象。写路径也尽量收敛：网络响应解析后在一个事务里写入相关表，数据库的 invalidation tracker 会自动通知订阅者，界面不需要知道这次更新来自下拉刷新、推送还是分页。内存缓存可以放在仓库内部，但只能作为数据库之前的短路，不能绕过数据库成为唯一副本，否则进程重建后数据就消失。分页、排序与筛选也应落在查询层，而不是在内存里对全量列表做过滤，否则缓存与查询会各算一套。写入时还要注意原子性：一个页面的数据可能涉及列表、作者与统计三张表，分三次写入会让订阅者看到中间态，应该用事务或批量 upsert 收敛成一次可见变更。",
      },
      {
        type: "code",
        title: "单飞刷新：同一 key 的并发请求只打一次网络",
        language: "kotlin",
        code: "class ArticleRepository(\n    private val api: ArticleApi,\n    private val dao: ArticleDao,\n    private val clock: Clock,\n    private val scope: CoroutineScope,\n) {\n    private val lock = Mutex()\n    private val inFlight = mutableMapOf<String, Deferred<Unit>>()\n\n    fun observe(id: String): Flow<Article> =\n        dao.observe(id).map { it.toDomain() }\n\n    suspend fun refresh(id: String): Result<Unit> = try {\n        val job = lock.withLock {\n            inFlight[id] ?: scope.async(start = CoroutineStart.LAZY) {\n                try {\n                    fetch(id)\n                } finally {\n                    lock.withLock { inFlight.remove(id) }\n                }\n            }.also { inFlight[id] = it }\n        }\n        job.start()\n        job.await()\n        Result.success(Unit)\n    } catch (e: CancellationException) {\n        throw e\n    } catch (e: Exception) {\n        Result.failure(e)\n    }\n\n    private suspend fun fetch(id: String) {\n        val cached = dao.find(id)\n        val response = api.get(id, etag = cached?.etag)\n        when {\n            response.code == 304 && cached != null -> dao.touch(id, clock.now())\n            response.body != null -> dao.upsert(response.body.toEntity(clock.now()))\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "缓存键是第二个容易出事的地方。键至少要包含用户 id、语言或地区、查询参数与 schema 版本；漏掉用户 id，登出再登录会读到上一个账号的数据；漏掉语言，切换系统语言后标题仍是旧语言；漏掉 schema 版本，升级后旧结构会被当成新数据解析。键还要规范化：参数顺序、空值、大小写与分页游标都要统一，否则同一个查询会生成多个键，命中率骤降。写入时同步更新键索引，删除时按前缀清理，避免残留数据占满磁盘。对于包含个人信息的数据，缓存还应加密或至少放在应用私有目录，并在登出时主动清除。键的数量也要有上限：无限增长的键会让数据库与索引持续膨胀，最终拖慢查询；可以按最近访问时间淘汰，或按用户与业务域分表，避免一张表承载所有缓存。",
      },
      {
        type: "h",
        text: "新鲜度、键与失效",
      },
      {
        type: "table",
        headers: ["策略", "读路径", "适用场景", "主要风险"],
        rows: [
          ["cache-first", "先读本地，缺失再请求", "详情页、离线优先", "首次可能读到旧数据"],
          ["network-first", "先请求，失败回退本地", "订单状态、强一致", "弱网首屏慢"],
          ["stale-while-revalidate", "先返回旧值并后台刷新", "首页、列表", "要暴露 refreshing，避免静默跳变"],
          ["TTL", "过期后重新请求", "配置、字典", "过期边界集中，易雪崩"],
          ["ETag/304", "带条件请求，未变则 touch", "大对象、频繁刷新", "服务端需支持，键要稳定"],
        ],
      },
      {
        type: "p",
        text: "新鲜度不能靠“感觉旧了就刷”，要有可计算的依据：写入时间、服务端返回的 max-age、ETag 或版本号。时间戳要来自可注入的 Clock，测试才能控制过期边界；设备时间被用户修改时，单调时钟与服务器时间要分开处理。stale-while-revalidate 的语义是先返回旧值，再在后台刷新，界面必须能区分“这是旧数据、正在刷新”和“这是新数据”，否则用户会看到内容突然跳变。刷新失败时，正确策略通常是保留旧数据并提示离线，而不是清空缓存显示错误页；只有鉴权失效这类不可恢复错误才应该清空并跳登录。ETag 的使用也有前提：它必须与用户和资源版本绑定，不能跨账号复用；服务端返回 304 时只更新时间戳而不重写正文，可以显著减少写放大。对高频刷新的列表，后台刷新还应做节流与随机抖动，避免所有客户端在同一秒集中请求。",
      },
      {
        type: "h",
        text: "并发、失败与观测",
      },
      {
        type: "p",
        text: "并发未命中会引发缓存击穿：十个页面同时刷新同一个 key，十个请求一起打到后端。单飞（single-flight）用一个按 key 的 in-flight 表合并请求，后来者等待同一个 Deferred，而不是各自发车。实现时注意三点：创建与登记要在同一把锁内完成，避免竞态产生两个任务；任务要在独立 scope 里执行，不能随第一个调用方取消而取消其他等待者；完成后必须从表中移除，失败也要移除，否则后续请求会永远拿到失败的旧任务。更粗的做法是一把全局 Mutex，简单但会把不同 key 的刷新串行化，只适合低并发场景。等待者还应支持取消：页面退出时不再等待刷新，但底层任务要继续完成并写库，避免下个页面进来又打一次网络；这要求任务运行在比调用方更长的 scope 中，并对异常做兜底，否则未捕获异常会取消整个 scope。",
      },
      {
        type: "p",
        text: "写操作与离线会让一致性变复杂。乐观更新先改本地再发请求，失败时要有回滚快照；离线队列要保证顺序与幂等，重放时不能重复创建订单。多表写入要用数据库事务，避免订单写成功、明细失败。缓存还要有容量与淘汰策略：数据库按时间或条数清理，内存缓存用 LRU 并设上限，图片缓存单独管理。观测指标至少包括命中率、平均 stale 时长、刷新成功率、单飞合并次数与缓存体积；没有这些指标，缓存是否生效只能靠猜。测试用 fake Clock 与内存 DAO 覆盖过期、并发、失败回退与登出清理，才能把策略固化成回归。观测之外还要设阈值告警：命中率骤降往往意味着键发生变化或写入失败，数据年龄持续上升说明刷新链路被节流或鉴权挡住；把这两条指标接到看板，比事后排查用户投诉更快。",
      },
      {
        type: "list",
        items: [
          "界面是否只订阅一个数据源，网络结果是否先写回该数据源",
          "缓存键是否包含用户、语言、参数与 schema 版本",
          "stale-while-revalidate 是否向 UI 暴露 refreshing 与数据年龄",
          "并发刷新是否单飞，失败任务是否从 in-flight 表移除",
          "登出、写操作与升级是否触发对应范围的失效",
        ],
      },
    ],
    interview: [
      {
        q: "什么是单一数据源，为什么界面不应该直接消费网络响应？",
        a: "单一数据源是某一类数据唯一可信的持有者，通常是可观察的数据库。界面只订阅它，网络结果先写回它，再由它通知界面。若界面直接消费网络响应，同一份数据会同时存在于响应、内存缓存与数据库，刷新、分页、离线与多页面共享时就会出现不一致。单一数据源把同步问题收敛到写入路径，读路径永远只有一条。",
        level: "高频",
      },
      {
        q: "缓存键应该包含哪些维度，登出后如何避免串号？",
        a: "键至少包含用户 id、语言或地区、规范化后的查询参数与 schema 版本。登出时应清空用户维度的内存缓存、数据库分区与 HTTP 缓存，并取消进行中的请求；只清内存不够，数据库里仍可能残留上一个账号的数据。切换账号时使用新的用户命名空间，而不是复用同一个 key，能从结构上避免串号。",
        level: "高频",
      },
      {
        q: "stale-while-revalidate 如何实现，UI 需要哪些状态？",
        a: "读时先返回本地数据并带上写入时间或 etag，同时触发后台刷新；刷新成功后写库，订阅者收到新值。UI 状态至少要区分首次加载、有旧数据正在刷新、刷新失败但可继续阅读、彻底无数据四种。若只返回数据不返回 freshness，用户会看到内容静默跳变，也无法判断是否该重试。刷新失败应保留旧数据并提示离线。",
        level: "进阶",
      },
      {
        q: "缓存击穿与惊群如何产生，单飞怎么实现？",
        a: "热点 key 过期或冷启动时，多个调用方同时未命中，各自发请求，后端瞬间收到成倍流量。单飞用一张按 key 的 in-flight 表：第一个调用创建任务并登记，后来者拿到同一个 Deferred 等待结果。创建与登记必须原子，任务要在独立 scope 执行，完成或失败都要移除登记。更细的优化是加随机抖动与后台预刷新，避免所有 key 同时过期。",
        level: "进阶",
      },
      {
        q: "离线优先下，写操作与冲突如何处理？",
        a: "本地先写入并标记 pending，放入持久化队列，联网后按顺序重放；每个操作带幂等键，服务端重复收到也只生效一次。冲突策略要按业务选：最后写入获胜简单但会丢更新，版本号或向量时钟能检测冲突，人工合并适合高价值数据。重放失败要能回滚或标记为待处理，不能静默丢失。UI 应显示同步状态，让用户知道数据是否已经上云。",
        level: "系统",
      },
      {
        q: "如何观测缓存是否真的有效，并验证失效逻辑正确？",
        a: "指标包括命中率、平均数据年龄、刷新成功率与耗时、单飞合并次数、缓存体积与淘汰次数。命中率高但数据年龄大，说明新鲜度策略有问题；刷新失败率高但界面正常，可能一直在吃旧数据。验证失效要覆盖登出、写后读、schema 升级、时区与语言切换，并用 fake Clock 推进过期边界。只测“能读到数据”无法发现串号与脏读。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "界面直接消费网络响应、同时又把结果写进数据库，最主要的问题是？",
        options: [
          "网络请求会变慢",
          "同一份数据存在多个副本，刷新与多页面共享时容易不一致",
          "数据库无法再被观察",
          "HTTP 缓存会失效",
        ],
        answer: 1,
        explanation: "多个副本各自更新，读路径不再唯一；应让数据库成为单一数据源，界面只订阅它。",
      },
      {
        q: "缓存键漏掉用户 id，最可能的线上表现是？",
        options: [
          "缓存命中率下降，但数据正确",
          "登出再登录后读到上一个账号的数据",
          "应用启动时崩溃",
          "数据库写入变慢",
        ],
        answer: 1,
        explanation: "键不区分用户，不同账号会命中同一份缓存，造成串号与隐私事故；登出还应主动清理用户分区。",
      },
      {
        q: "并发刷新同一个 key 时，单飞实现的关键是？",
        options: [
          "给每个请求加随机延迟",
          "把数据库查询也放到网络线程",
          "在同一临界区内登记 in-flight 任务，后来者等待同一结果",
          "每次刷新都清空缓存再请求",
        ],
        answer: 2,
        explanation: "单飞的核心是原子地创建并登记任务，让并发调用共享一个结果；延迟只能降低概率。",
      },
    ],
  },
  {
    id: "hilt-modules",
    domainId: "android-app",
    module: "架构与工程",
    title: "Hilt Module：绑定方式、组件归属与多绑定",
    subtitle: "Module 不是配置文件的替代品，它决定谁能拿到什么、活多久。",
    minutes: 38,
    difficulty: 2,
    tags: ["Hilt", "Dagger", "@Binds", "组件", "多绑定"],
    keyPoints: [
      "@Binds 用于接口到实现的零成本绑定，@Provides 用于第三方类型或需要工厂逻辑的场景",
      "@InstallIn 决定绑定进入哪个组件，也决定可用范围与生命周期，而不是使用位置",
      "限定符解决同类型多实例，多绑定把扩展点从 when 分支变成集合注入",
      "重复绑定与缺失绑定在编译期暴露，模块必须进入对应组件的依赖图",
      "测试用 @UninstallModules 与 @BindValue 替换绑定，不要为测试改生产模块",
    ],
    sections: [
      {
        type: "p",
        text: "Hilt 的 Module 本质是 Dagger 的绑定声明，不是“依赖配置表”。一个类型进入依赖图有三条路径：构造函数加 @Inject，由 Dagger 直接生成工厂；@Binds 把接口映射到实现；@Provides 用一段代码构造实例。优先级应该是构造函数注入、@Binds、@Provides，越靠前越少样板，也越容易让编译器检查构造参数。Module 只在该类型无法直接构造时才有必要出现：接口、第三方 SDK、需要 Builder 的对象、需要在构造时做选择的场景。把所有类型都塞进 Module，会让依赖图变成一堆手写工厂，失去编译期校验的优势。另一个误区是用 Module 隐藏构造依赖：构造函数明明需要三个仓库，却在 Module 里用单例去取，最后既看不出依赖，也无法在测试里替换。Module 应该是薄的，只负责“怎么构造”，不负责“业务怎么组装”。",
      },
      {
        type: "h",
        text: "@Binds 与 @Provides 的选择",
      },
      {
        type: "p",
        text: "@Binds 写在抽象函数上，没有函数体，返回类型是接口，参数是实现；Dagger 直接生成转发工厂，几乎没有运行时开销。@Provides 写在有函数体的方法上，每次注入都会调用一次，除非配合作用域缓存；它适合构造 Retrofit、OkHttp、Room 这类不能加注解的第三方类型，也适合需要读取配置或做条件判断的工厂。两者的键都是“返回类型加限定符”，因此同一个类型的不同实例必须用 @Named 或自定义 @Qualifier 区分，否则会出现重复绑定。限定符与作用域是两件事：作用域控制实例复用，限定符区分同类型的多个实例；一个 @Provides 方法可以既加 @Singleton 又加 @ApiClient。若忘记作用域，每次注入都会新建对象，连接池与缓存会在不知不觉中被复制多份。限定符要定义在靠近使用方的地方，命名表达用途而不是实现，例如 @ApiClient 比 @Named(\"okhttp2\") 更稳定。",
      },
      {
        type: "code",
        title: "接口用 @Binds，第三方客户端用 @Provides 加限定符",
        language: "kotlin",
        code: "@Qualifier\n@Retention(AnnotationRetention.BINARY)\nannotation class ApiClient\n\n@Qualifier\n@Retention(AnnotationRetention.BINARY)\nannotation class BaseUrl\n\n@Module\n@InstallIn(SingletonComponent::class)\nabstract class DataModule {\n    @Binds\n    @Singleton\n    abstract fun bindArticleRepository(impl: RoomArticleRepository): ArticleRepository\n}\n\n@Module\n@InstallIn(SingletonComponent::class)\nobject NetworkModule {\n    @Provides\n    @Singleton\n    @ApiClient\n    fun provideClient(@ApplicationContext context: Context): OkHttpClient =\n        OkHttpClient.Builder()\n            .cache(Cache(context.cacheDir.resolve(\"http\"), 20L * 1024 * 1024))\n            .build()\n\n    @Provides\n    @Singleton\n    @BaseUrl\n    fun provideBaseUrl(): String = AppConfig.API_BASE_URL\n\n    @Provides\n    @Singleton\n    fun provideApi(\n        @ApiClient client: OkHttpClient,\n        @BaseUrl baseUrl: String,\n    ): ArticleApi =\n        Retrofit.Builder()\n            .baseUrl(baseUrl)\n            .client(client)\n            .build()\n            .create(ArticleApi::class.java)\n}",
      },
      {
        type: "p",
        text: "组件归属比绑定写法更容易出错。@InstallIn 声明的是“这个绑定活在哪一层”，不是“我在哪里用它”。装进 SingletonComponent 的绑定在整个进程内可用，适合数据库、OkHttp、仓库实现；装进 ActivityRetainedComponent 的绑定跨配置变更存活，适合会话状态与共享的页面依赖；装进 ViewModelComponent 的绑定随 ViewModel 销毁，适合 UseCase 与页内协调器。把页面级对象装进 Singleton，即使能编译，也会让它在进程里一直存活，持有 Activity 或 View 时直接变成泄漏。反过来，把应用级单例装进 ActivityComponent，会在每次旋转时重建，缓存与连接池全部失效。组件之间还有层级关系：子组件可以依赖父组件的绑定，父组件不能依赖子组件；自定义组件必须显式挂到某个父组件上，否则其中的绑定无法被访问。理解这张层级图，比记住注解名字更重要。",
      },
      {
        type: "h",
        text: "组件归属与多绑定",
      },
      {
        type: "table",
        headers: ["@InstallIn", "组件生命周期", "典型绑定", "常见误用"],
        rows: [
          ["SingletonComponent", "进程", "数据库、OkHttp、Repository", "持有 Activity 上下文"],
          ["ActivityRetainedComponent", "跨配置变更", "会话状态、共享协调器", "当作页面级缓存无限增长"],
          ["ViewModelComponent", "ViewModel", "UseCase、页内状态机", "注入 Activity 导致泄漏"],
          ["ActivityComponent", "Activity", "Activity 上下文相关依赖", "把单例装进来导致重复创建"],
          ["FragmentComponent", "Fragment", "Fragment 级展示逻辑", "跨 Fragment 共享实例"],
        ],
      },
      {
        type: "p",
        text: "多绑定解决“同一接口有多个实现，调用方需要全部拿到”的问题。用 @IntoSet 把实现注入 Set，用 @IntoMap 配合 @StringKey 或 @ClassKey 注入 Map，消费方直接声明 Set<SyncTask> 或 Map<String, Exporter>，新增实现只需要加一个绑定，不用改 when 分支。它适合同步任务、埋点处理器、文件导出器这类可插拔扩展点。代价是顺序不确定：Set 的遍历顺序没有保证，需要顺序时用 Map 加显式 key，或在消费方排序。多绑定还会让依赖图更难追踪，排查时要在生成的代码里找对应的集合贡献者。Map 的 key 必须唯一，重复 key 会在编译期报错，这比 Set 的静默去重更安全；但 key 用字符串时容易拼写漂移，可以用枚举或 @ClassKey 降低风险。消费方注入空集合不会报错，因此要明确“没有实现”时是禁用功能还是启动失败，别让空集合悄悄吞掉扩展点。多绑定也适合按构建变体贡献不同实现，但要注意 debug 与 release 的集合差异，避免测试通过、线上缺少处理器。",
      },
      {
        type: "h",
        text: "模块化、测试与失败模式",
      },
      {
        type: "p",
        text: "多模块项目里，Module 应该跟着它提供的能力走：数据库与网络绑定放在 core:data，功能级协调器可以放在 feature 的 ActivityRetained 组件。Gradle 的 implementation 会限制模块可见性，feature 看不到 data 的 Module 是正常的，也不应该为了注入去暴露实现类；通过接口与限定符在 domain 或 core 中约定即可。测试替换绑定有三种方式：@UninstallModules 卸载生产模块后补测试模块，@BindValue 直接替换某个类型的值，@TestInstallIn 在所有测试中替换实现。优先用 @BindValue 做小范围替换，@TestInstallIn 适合全局 fake，避免每个测试重复搭图。Module 可见性也要设计：把接口与限定符放在 core 模块，实现 Module 留在 data，feature 只依赖抽象；这样替换实现不需要改 feature，测试也能注入 fake。若为了省事把 Module 全放 app，依赖图会重新集中，模块化只剩目录。",
      },
      {
        type: "p",
        text: "编译期错误是最有价值的反馈。缺绑定通常表现为“cannot be provided without an @Provides-annotated method”，要沿着报错类型检查构造函数、Module 是否被包含、组件是否可见；重复绑定会明确列出两个来源，常见于两个 Module 都提供 OkHttp，或 @Binds 与 @Provides 同时声明同一键。作用域不匹配也会在编译期失败：Singleton 组件不能依赖 Activity 级绑定。运行期才暴露的问题则多是作用域选错或持有错误上下文，例如单例里注入 @ActivityContext。把 Module 的职责按能力而不是按页面切分，能显著减少这类冲突。运行期问题更隐蔽：同一类型被两个 Module 以不同作用域提供，编译能过，但注入点拿到的实例与预期不同；或 @ApplicationContext 与 @ActivityContext 用反，短生命周期上下文被单例持有。排查时先看生成的组件与作用域，再检查注入点的限定符，最后才怀疑 Hilt 本身。",
      },
      {
        type: "list",
        items: [
          "能构造函数注入的类型是否被不必要地放进了 Module",
          "同一类型的多实例是否用限定符区分，命名是否表达用途",
          "Module 所在组件与对象真实生命周期是否一致",
          "多绑定的消费方是否依赖了不保证的顺序",
          "测试是否用 @BindValue 或 @UninstallModules 替换，而不是改生产代码",
        ],
      },
    ],
    interview: [
      {
        q: "@Binds 与 @Provides 的核心差别是什么，如何选择？",
        a: "@Binds 是抽象函数的声明式绑定，把接口映射到实现，Dagger 生成零开销工厂；@Provides 是有函数体的工厂，每次调用都会执行，适合第三方类型、Builder 或需要条件判断的构造。能用构造函数注入时优先构造函数，其次 @Binds，最后 @Provides。两者都以返回类型加限定符为键，因此同类型多实例必须加限定符，否则编译期重复绑定。",
        level: "高频",
      },
      {
        q: "@InstallIn 的选择依据是什么？",
        a: "依据是对象应该活多久、需要什么上下文，而不是在哪里被注入。进程级共享放 SingletonComponent，跨配置变更的界面状态放 ActivityRetainedComponent，随 ViewModel 的放 ViewModelComponent，依赖 Activity 上下文的放 ActivityComponent。装错方向的后果不同：应用级对象装进短生命周期组件会反复重建，短生命周期对象装进 Singleton 会泄漏并持有过期上下文。",
        level: "高频",
      },
      {
        q: "多绑定适合什么场景，有哪些代价？",
        a: "适合同一接口的多实现需要被统一消费的场景，例如同步任务、埋点处理器、导出器。@IntoSet 注入集合，@IntoMap 配合 key 注入映射，新增实现只需加绑定，不用改消费方的分支。代价是顺序不保证、依赖图更难追踪、重复贡献可能静默合并。需要稳定顺序时用 Map 加显式 key 并排序，测试要覆盖空集合与多实现两种情况。",
        level: "进阶",
      },
      {
        q: "多模块项目中 Module 应该放在哪里？",
        a: "跟着能力走：数据库、网络、仓库实现放在 core:data；功能级协调器可以放在对应 feature，并装进 ActivityRetained 或 ViewModel 组件。跨模块只暴露接口与限定符，不暴露实现类；Gradle 的 implementation 负责可见性。不要为了“好注入”把所有 Module 堆到 app 模块，那会让 app 重新变成依赖中心，模块边界形同虚设。",
        level: "进阶",
      },
      {
        q: "遇到重复绑定或缺失绑定，如何系统排查？",
        a: "先读完整报错：缺失绑定会给出请求链，重复绑定会列出两个来源。缺失时检查类型是否有 @Inject 构造、Module 是否被包含、组件是否可见、限定符是否写错；重复时检查是否有两个 @Provides 返回同一键，或 @Binds 与 @Provides 并存。作用域不匹配也会以类似形式出现，要看组件层级。修复优先删掉多余绑定或加限定符，而不是用 @Provides 强塞一个实现。",
        level: "系统",
      },
      {
        q: "测试中替换 Hilt 绑定的几种方式如何取舍？",
        a: "@BindValue 适合在单个测试里替换某个类型的值，范围最小、可读性最好；@UninstallModules 卸载生产模块后补一个测试模块，适合需要完全替换实现的场景；@TestInstallIn 在所有测试中替换，适合全局 fake，但会影响整个测试套件。优先小范围替换，避免测试之间互相污染。无论哪种，都要保证替换后的图仍然完整，必要时补上缺失的依赖。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一个接口只有一个实现，且实现类可以用构造函数注入，最合适的绑定方式是？",
        options: [
          "在 Module 里写 @Provides 手动 new",
          "给实现类加 @Inject 构造函数，必要时用 @Binds 绑定接口",
          "用 @Named 区分两个实现",
          "在 Activity 里直接创建",
        ],
        answer: 1,
        explanation: "构造函数注入让 Dagger 生成工厂，接口再用 @Binds 映射即可；手写 @Provides 只会增加样板。",
      },
      {
        q: "把页面级协调器装进 SingletonComponent，最可能的后果是？",
        options: [
          "每次旋转都会重新创建，状态丢失",
          "对象在进程内长期存活，持有 Activity 时造成泄漏",
          "编译期直接报重复绑定",
          "Hilt 会自动降级为 Activity 作用域",
        ],
        answer: 1,
        explanation: "组件决定生命周期；装进 Singleton 就等于承诺进程级存活，页面对象与其上下文都会被留住。",
      },
      {
        q: "关于 @IntoSet 多绑定，哪条描述准确？",
        options: [
          "集合中的元素按绑定声明顺序排列",
          "消费方注入 Set，新增实现只需增加绑定，但顺序不保证",
          "它只能用于 String 类型",
          "它要求每个实现都加 @Singleton",
        ],
        answer: 1,
        explanation: "多绑定把贡献者聚合成集合，扩展方便；Set 不承诺顺序，需要顺序时用 Map 或显式排序。",
      },
    ],
  },
  {
    id: "hilt-scopes",
    domainId: "android-app",
    module: "架构与工程",
    title: "Hilt 作用域：生命周期、缓存与泄漏边界",
    subtitle: "作用域是生命周期的承诺：写错不会编译失败，只会在线上多活一会儿。",
    minutes: 42,
    difficulty: 3,
    tags: ["Hilt", "Scope", "生命周期", "内存泄漏", "自定义组件"],
    keyPoints: [
      "作用域决定实例缓存的生命周期；不加作用域时每次注入都会创建新实例",
      "组件层级决定可用作用域：短生命周期组件可以依赖长生命周期绑定，反之编译失败",
      "@Singleton 持有 Activity、View 或监听器，会把整棵界面树钉在进程里",
      "@ActivityRetainedScoped 跨配置变更存活，@ActivityScoped 随 Activity 销毁",
      "自定义作用域要显式释放组件，例如登出时销毁用户组件，否则等同进程级缓存",
    ],
    sections: [
      {
        type: "p",
        text: "Hilt 的作用域不是“单例开关”，而是一份生命周期承诺：被某个作用域标注的绑定，会在对应组件的存活期内复用同一个实例。没有作用域时，每次注入都会调用一次工厂，拿到新对象；这未必是错误，无状态工具类本来就应该每次新建。问题出在需要共享状态的对象上：连接池、数据库、会话缓存如果每次新建，会重复初始化、重复占内存；反过来，页面级对象如果被标成进程级单例，就会在退出页面后继续持有上下文。作用域选错通常不会编译失败，只会在旋转、退出或切换账号时以泄漏、状态串号或重复初始化的形式出现。判断一个对象该不该加作用域，可以问它是否持有需要复用的资源或状态：OkHttpClient、数据库、用户会话缓存需要；格式化器、无状态 UseCase 不需要。加了作用域却不共享，只是多一层缓存；该共享却不加，才会出现重复连接与状态不一致。",
      },
      {
        type: "h",
        text: "作用域就是缓存边界",
      },
      {
        type: "p",
        text: "Hilt 的内置组件构成一条生命周期链：SingletonComponent 跟随进程，ActivityRetainedComponent 跨配置变更存活但在 Activity 真正结束时销毁，ViewModelComponent 跟随 ViewModel，ActivityComponent 与 FragmentComponent 分别跟随 Activity 与 Fragment，ViewComponent 跟随 View。@Singleton 的实例全进程一份；@ActivityRetainedScoped 的实例在旋转后仍是同一个，适合草稿、播放状态这类不该因旋转丢失的对象；@ActivityScoped 的实例随 Activity 销毁，适合必须使用 Activity 上下文的对象。ViewModel 天然跨配置变更，因此页内依赖应优先放 ViewModelComponent，而不是把 ViewModel 再塞进单例。Fragment 与 View 的作用域更短：@FragmentScoped 随 Fragment 销毁，@ViewScoped 随 View 的生命周期结束，适合只在视图存在期间有效的适配器与监听器。组件之间还有隐式约束：子组件可以访问父组件的绑定，父组件不能反向访问；把只该在页面内使用的对象装进 ActivityRetained，会让它跨页面存活，退出后仍占用内存。选择作用域时先画生命周期，再选注解，而不是反过来。",
      },
      {
        type: "code",
        title: "自定义用户作用域：登录创建，登出释放",
        language: "kotlin",
        code: "@Scope\n@Retention(AnnotationRetention.RUNTIME)\nannotation class UserScope\n\n@UserScope\n@DefineComponent(parent = SingletonComponent::class)\ninterface UserComponent {\n    @DefineComponent.Builder\n    interface Builder {\n        fun user(@BindsInstance user: User): Builder\n        fun build(): UserComponent\n    }\n}\n\n@EntryPoint\n@InstallIn(SingletonComponent::class)\ninterface UserEntryPoint {\n    fun userComponentBuilder(): UserComponent.Builder\n}\n\n@Singleton\nclass SessionManager @Inject constructor(\n    @ApplicationContext private val context: Context,\n) {\n    private var component: UserComponent? = null\n\n    fun login(user: User) {\n        logout()\n        component = EntryPoints.get(context, UserEntryPoint::class.java)\n            .userComponentBuilder()\n            .user(user)\n            .build()\n    }\n\n    fun logout() {\n        component = null\n    }\n}",
      },
      {
        type: "p",
        text: "自定义作用域适合“比进程短、比页面长”的边界，最典型的是登录会话：用户登录后创建组件，会话内的仓库、缓存、WebSocket 都挂在 @UserScope 下；登出时把组件引用置空，整棵用户级对象图随之可回收，下个账号重新创建，不会串数据。实现要点有三：用 @DefineComponent 声明父组件与 Builder，用 @BindsInstance 把当前用户传进去，用 @EntryPoint 从 Singleton 取得 Builder。释放不是自动的，Hilt 不会因为你不引用就销毁作用域；如果 SessionManager 一直持有旧组件，或者某个单例持有 UserScope 的实例，用户级缓存就会退化成进程级缓存。自定义组件的绑定也只能被该组件及其子组件访问，页面若需要用户级对象，应通过 SessionManager 暴露窄接口，而不是把整个组件传出去。销毁组件前要先取消其内部协程、关闭连接、清理临时文件，否则对象引用没了，后台任务仍在用旧会话跑。",
      },
      {
        type: "h",
        text: "组件层级与作用域匹配",
      },
      {
        type: "table",
        headers: ["作用域", "所属组件", "跨配置变更", "实例释放时机", "典型对象"],
        rows: [
          ["@Singleton", "SingletonComponent", "是", "进程结束", "数据库、OkHttp、全局缓存"],
          ["@ActivityRetainedScoped", "ActivityRetainedComponent", "是", "Activity 真正结束", "跨旋转的草稿、播放状态"],
          ["@ViewModelScoped", "ViewModelComponent", "是", "ViewModel 被清除", "页内 UseCase、状态协调器"],
          ["@ActivityScoped", "ActivityComponent", "否", "Activity 销毁", "依赖 Activity 上下文的展示对象"],
          ["@UserScope（自定义）", "UserComponent", "由父组件决定", "显式销毁组件", "登录会话、用户级缓存"],
        ],
      },
      {
        type: "p",
        text: "Dagger 在编译期校验作用域方向：一个带作用域的绑定不能依赖生命周期更短的绑定。Singleton 不能注入 ActivityScoped 的对象，因为单例活得比 Activity 长；反过来，ActivityScoped 可以注入 Singleton，因为短生命周期组件可以安全地引用长生命周期对象。这条规则挡住了最危险的一类泄漏，但挡不住“把 Activity 上下文传进单例”这种间接泄漏：单例依赖的是 Context，而注入时用了 @ActivityContext，编译能过，运行时就可能持有已销毁的 Activity。避免方法是默认使用 @ApplicationContext，确实需要 Activity 时把对象限制在 Activity 作用域内。还有一种间接泄漏：单例持有一个回调或监听器，回调捕获了 Activity；编译器看不到这层引用，只有内存分析能发现。注册监听器时就要设计解绑点，或使用生命周期感知的观察者，让解绑随生命周期自动发生。",
      },
      {
        type: "h",
        text: "泄漏、会话与验证",
      },
      {
        type: "p",
        text: "验证作用域是否选对，可以看三个信号：旋转后对象是否被意外重建、退出页面后对象是否仍被引用、切换账号后是否读到上一个用户的数据。LeakCanary 能抓到 Activity 被单例持有的引用链；内存分析里如果某个页面对象被 SessionManager 或全局缓存引用，基本就是作用域放错。协程也要跟着作用域走：viewModelScope 随 ViewModel 取消，自定义用户组件里的 scope 要在登出时取消，否则后台同步会继续用旧令牌请求。进程死亡后，自定义组件不会自动恢复，会话需要从持久化的令牌重建，而不是假设内存里的组件还在。验证时还可以看对象图：登录后连续打开两个页面，确认拿到的是同一个用户级缓存；登出后触发 GC，确认旧组件与其中的大对象都能被回收。若某个对象始终无法回收，沿着引用链找持有者，通常是一个忘了清理的伴生单例。",
      },
      {
        type: "p",
        text: "测试作用域时，重点不是“能否注入”，而是“是否在正确的时机关闭”。可以写一个测试：登录后取两个 UserScope 实例，断言是同一个；登出再登录，断言拿到新的实例且旧缓存不可见。对 ActivityRetainedScoped，用配置变更验证实例不重建；对 ActivityScoped，验证 Activity 结束后引用可被回收。作用域滥用还有一种隐蔽形式：为了让某个对象“全局可访问”而给它加 @Singleton，最后所有页面都通过它拿状态，架构退化成全局变量。作用域应该由生命周期决定，而不是由访问便利决定。还有一个容易忽略的点：测试里的组件生命周期同样要匹配，若用 Singleton 组件测 Activity 级对象，测试会意外复用实例，掩盖真实的重建问题。写测试时显式创建与销毁组件，断言实例身份与释放后的行为，才能把作用域契约固定下来。",
      },
      {
        type: "list",
        items: [
          "对象应该活多久，是否与所在组件的作用域一致",
          "Singleton 是否直接或间接持有了 Activity、View 或监听器",
          "自定义作用域是否有明确的创建与释放点",
          "VM 作用域的依赖是否被错误地提升到 Activity 或进程级",
          "登出、切换账号与进程重建后，会话状态是否按预期清空或恢复",
        ],
      },
    ],
    interview: [
      {
        q: "Hilt 的作用域到底是什么，不加作用域会发生什么？",
        a: "作用域是实例缓存的生命周期边界：带作用域的绑定在对应组件存活期内复用同一个实例，不加作用域则每次注入都调用工厂创建新对象。无状态工具类不需要作用域；连接池、数据库、会话缓存需要。作用域不是单例语法糖，它承诺对象能活多久，也因此要求对象不能依赖更短生命周期的资源。",
        level: "高频",
      },
      {
        q: "@Singleton、@ActivityRetainedScoped 与 @ActivityScoped 有什么区别？",
        a: "@Singleton 跟随进程，全应用一份；@ActivityRetainedScoped 跟随 ActivityRetainedComponent，跨配置变更存活，但在 Activity 真正结束时销毁；@ActivityScoped 跟随 Activity，旋转就会重建。跨旋转的草稿与播放状态适合 Retained，必须使用 Activity 上下文的展示对象适合 ActivityScoped。选错会导致状态丢失或对象活得过久。",
        level: "高频",
      },
      {
        q: "什么时候需要自定义作用域，如何实现？",
        a: "当生命周期既不是进程也不是单个页面，而是“一次登录会话”或“一个功能流程”时，需要自定义作用域。用 @Scope 定义注解，用 @DefineComponent 声明父组件与 Builder，用 @BindsInstance 传入会话参数，用 @EntryPoint 从父组件取得 Builder。创建后由持有者负责释放，并在释放时取消该作用域内的协程与连接。",
        level: "进阶",
      },
      {
        q: "为什么 Singleton 不能依赖 ActivityScoped，反过来可以吗？",
        a: "Dagger 要求带作用域的绑定不能依赖生命周期更短的绑定，否则单例会长期持有短生命周期对象，造成泄漏与状态错乱。反过来，ActivityScoped 可以依赖 Singleton，因为短生命周期组件引用长生命周期对象是安全的。这条规则是编译期检查，能挡住显式注入，但挡不住通过 Context 或回调间接持有 Activity。",
        level: "进阶",
      },
      {
        q: "单例持有 Activity 上下文会怎样，如何定位？",
        a: "Activity 的视图树、Window、监听器都会被单例引用，退出页面后无法回收，反复进出会累积内存，严重时触发 OOM。定位可以用 LeakCanary 看引用链，或在内存分析中查 Activity 实例的 GC Root 路径。修复方式是改用 @ApplicationContext，或把对象限制在 Activity 作用域；若确实需要 Activity 能力，用回调或弱引用并明确解绑时机。",
        level: "系统",
      },
      {
        q: "登录会话组件如何做到登出即释放，进程死亡后如何恢复？",
        a: "会话组件由 SessionManager 持有，登录时创建，登出时置空并取消会话内协程、关闭连接；任何单例都不能缓存 UserScope 的实例，否则组件无法回收。进程死亡后内存中的组件消失，恢复时要先读持久化令牌，验证后再重建组件，不能假设旧对象还在。切换账号要先释放旧组件再创建新组件，避免两个会话的缓存同时存在。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一个对象需要在屏幕旋转后保持同一实例，但退出页面后应销毁，最合适的作用域是？",
        options: [
          "@Singleton",
          "@ActivityScoped",
          "@ActivityRetainedScoped 或 @ViewModelScoped",
          "不加作用域",
        ],
        answer: 2,
        explanation: "Retained 与 ViewModel 都能跨配置变更，并在页面真正结束时释放；Singleton 会活到进程结束，ActivityScoped 旋转就重建。",
      },
      {
        q: "Singleton 组件尝试注入 @ActivityScoped 的依赖，会发生什么？",
        options: [
          "编译期报作用域不匹配",
          "运行期自动降级为 Singleton",
          "注入成功，但每次拿到新实例",
          "Hilt 会自动创建子组件",
        ],
        answer: 0,
        explanation: "Dagger 禁止长生命周期组件依赖短生命周期绑定，避免单例持有 Activity 级对象。",
      },
      {
        q: "自定义 @UserScope 组件在登出后没有释放，最可能的后果是？",
        options: [
          "编译失败",
          "用户级缓存退化成进程级缓存，切换账号可能读到旧数据",
          "Hilt 会自动调用 onCleared",
          "下次登录会创建两个 Singleton 组件",
        ],
        answer: 1,
        explanation: "作用域不会自动销毁；只要还有人持有组件或其实例，用户级对象就会继续存活。",
      },
    ],
  },
];

export const ANDROID_APP_PLUS2_C_CHECKS = {
  "clean-architecture": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "团队把 domain 拆成独立模块，但 domain 的构建脚本依赖了 data 模块，代码仍能编译和运行。对依赖规则的准确判断是？",
      options: [
        "可以接受，只要 domain 不 import Android 框架",
        "源码依赖已经反向，内层被外层绑架，独立编译与替换实现都会失效",
        "只要运行时调用顺序是 UI 到 domain，就不算违反",
        "依赖规则只约束测试代码，生产代码不受限制",
      ],
      answer: 1,
      explanation:
        "依赖规则看的是编译期箭头：domain 依赖 data 后，内层无法脱离外层单独编译，接口所有权与替换能力都被破坏，能运行不代表边界成立。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "收藏功能同时被详情页与个人页使用。仓库接口放在哪一层最符合依赖规则？",
      options: [
        "data 层，因为实现也在 data，放一起方便",
        "feature 层，谁用谁定义，避免 domain 膨胀",
        "domain 层，由 data 实现，feature 只依赖接口",
        "app 层，由 Hilt 在组装时生成",
      ],
      answer: 2,
      explanation:
        "接口由内层拥有，外层实现；放 data 会让 domain 反向依赖 data，放 feature 则无法被多个功能共享抽象。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "domain 的 Article 模型里出现 android.net.Uri 字段，最隐蔽的代价是？",
      options: [
        "Uri 无法被 Room 持久化，编译立即失败",
        "domain 单测必须跑在 Android 设备上，且内层绑定平台类型，替换与复用变难",
        "Uri 会自动触发网络请求",
        "Compose 无法渲染该字段",
      ],
      answer: 1,
      explanation:
        "Uri 会把 domain 拖进 Android 运行时，纯 JVM 单测无法构造；平台类型应止步于边界，由映射函数转换。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "DTO 与领域模型的字段完全一致，团队仍逐层复制并写映射。最合理的判断是？",
      options: [
        "必须保留，这是 Clean 的硬性要求",
        "可以合并或省略这一层映射，除非存在语义转换；机械复制只增加维护面",
        "应把领域模型直接暴露给网络层，减少类数量",
        "应把映射移到 UI，避免 domain 依赖 data",
      ],
      answer: 1,
      explanation:
        "映射的价值是隔离语义与平台差异；同构模型可以合并，而 Context、Entity、Response 这类类型不能穿过边界。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "feature A 直接依赖 feature B 的 ViewModel，构建出现循环依赖。最符合架构约束的修复是？",
      options: [
        "把 B 的 ViewModel 复制一份到 A",
        "把两个 feature 合并成一个大模块",
        "抽出导航契约或共享领域接口，让 A 依赖抽象而不是 B 的实现",
        "在 app 模块用反射调用 B",
      ],
      answer: 2,
      explanation:
        "横向依赖会破坏模块独立编译；共享契约或领域接口把依赖指向抽象，既解开循环，也保留各自的增量构建能力。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "新增离线收藏：断网可读、登出清空、可在纯 JVM 单测验证。最合理的落点组合是？",
      options: [
        "UI 直接读写 Room，UseCase 只做转发",
        "domain 定义仓库接口与 ToggleBookmark 规则，data 用 Room 实现并按用户分区，presentation 只消费状态",
        "把收藏状态放进 Application 单例，登出时手动清空",
        "在 domain 里直接使用 Room 的 DAO，减少一层接口",
      ],
      answer: 1,
      explanation:
        "规则与接口在内层，存储与用户隔离在 data，UI 不碰数据库；断网、登出与单测三个要求因此都有明确归属。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "评审发现 domain 的 PlaceOrderUseCase 直接 new Retrofit 并读取 BuildConfig.BASE_URL。最小且正确的修复是？",
      options: [
        "把 BASE_URL 改成硬编码常量，避免 BuildConfig 进入 domain",
        "把网络调用抽成 domain 接口，由 data 实现并在组装层注入，UseCase 只依赖接口",
        "允许 domain 依赖 Android，因为 BuildConfig 是生成的",
        "把 UseCase 移到 data 层，问题自然消失",
      ],
      answer: 1,
      explanation:
        "问题不是某个常量，而是内层直接构造了外层实现；抽接口并注入既消除平台依赖，也保留可测试性，移动 UseCase 只是把违规藏起来。",
    },
  ],

  "mvi-state": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "某页面把 loading、data、error 三个字段放在同一个 data class 里。这类建模最主要的问题是？",
      options: [
        "允许出现既 loading 又有 error 还有 data 的非法组合，UI 必须写防御分支",
        "字段太少，无法表达加载失败",
        "data class 不能被 StateFlow 持有",
        "必须使用 Compose 才能渲染",
      ],
      answer: 0,
      explanation:
        "多个独立字段可以组合出大量非法状态，类型系统无法排除；互斥状态用 sealed interface 表达，when 才能穷尽。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "reducer 中调用 System.currentTimeMillis 决定是否显示倒计时，会破坏什么？",
      options: [
        "只会影响性能，不影响正确性",
        "纯函数性：同样输入得到不同输出，重放与单测不再确定",
        "会让 StateFlow 停止发射",
        "会阻止 Compose 重组",
      ],
      answer: 1,
      explanation:
        "时间是不可注入的副作用；应把当前时间或剩余秒数放进 Intent，reducer 只做确定性计算。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "支付成功后用 StateFlow 发导航事件，旋转屏幕后最可能发生什么？",
      options: [
        "导航不会执行",
        "StateFlow 会自动去重，只导航一次",
        "新订阅者收到当前值，结果页被再次压入返回栈",
        "应用会直接崩溃",
      ],
      answer: 2,
      explanation:
        "StateFlow 会向新订阅者重放当前值；一次性导航应走 Effect 或消费型状态，执行后立即清除。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "关于 StateFlow 的 conflated 特性，哪条描述准确？",
      options: [
        "每个中间状态都会被收集，适合做审计日志",
        "收集慢时只保留最新值，中间状态可能被跳过",
        "它保证每个值只被一个订阅者消费",
        "它会在订阅者离开时缓存所有事件",
      ],
      answer: 1,
      explanation:
        "conflated 意味着快速更新会被合并，渲染拿到最新值即可，但审计、动画与一次性事件不能依赖它保序保量。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "用户快速切换筛选条件，旧请求晚到并覆盖新结果。最可靠的修复是？",
      options: [
        "给请求加随机延迟，错开返回顺序",
        "在 UI 层比较列表长度，长度不同就丢弃",
        "给请求分配递增序号，reducer 只接受与当前序号匹配的结果",
        "禁止用户快速切换筛选",
      ],
      answer: 2,
      explanation:
        "用序号或 flatMapLatest 显式丢弃过期响应；延迟与长度比较都依赖偶然条件，无法覆盖真正的乱序。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "收银台连续点击提交，要求只产生一笔订单，且失败后可重试。最完整的组合是？",
      options: [
        "按钮加 300 毫秒防抖，服务端不做处理",
        "reducer 拒绝 submitting 状态下的重复 Submit，UseCase 带幂等键，服务端按幂等键去重",
        "提交前清空金额，防止重复计算",
        "失败后自动无限重试，直到成功",
      ],
      answer: 1,
      explanation:
        "客户端状态机挡住连点，幂等键让网络重试也安全，服务端去重是最后一道；只做防抖无法覆盖超时重试。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "支付结果页在进程恢复后重复弹出“支付成功”并再次跳转订单详情。最可能的原因与修复是？",
      options: [
        "Effect 通道容量太小；把容量调大即可",
        "把一次性结果放进了可重放的 State；应改为消费型状态或 Effect，并在恢复时检查订单是否已处理",
        "StateFlow 没有设置 replay；设置 replay = 1 即可",
        "ViewModel 没有加 @Singleton；加上即可",
      ],
      answer: 1,
      explanation:
        "恢复后 UI 读到旧的“成功”状态并再次执行导航；一次性动作必须有消费语义，或根据已处理订单号跳过。",
    },
  ],

  "usecase-layer": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "团队为每个仓库方法都建了一个 UseCase，例如 GetUserUseCase、GetOrderUseCase。最准确的评价是？",
      options: [
        "粒度正确，一个方法一个用例最符合单一职责",
        "多数是纯透传，增加层级而不承载规则，应合并或删除",
        "必须保留，否则 ViewModel 无法调用仓库",
        "只要加 @Singleton 就合理",
      ],
      answer: 1,
      explanation:
        "UseCase 的边界是用户意图或业务事务；只转发一个仓库方法不产生规则、组合或事务价值，只会增加跳转。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "判断一个 UseCase 是否有存在价值，最有效的信号是？",
      options: [
        "类名是否以 UseCase 结尾",
        "删掉它后，调用方是否需要自己组合多个仓库、补校验或处理补偿",
        "它是否被至少两个页面引用",
        "它是否超过一百行代码",
      ],
      answer: 1,
      explanation:
        "价值来自它承担的规则与编排；删掉后调用方要补的越多，说明它越不可替代，反之就是空壳。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "下单要求订单与明细同写同败，同时跨库存服务。事务边界应如何划分？",
      options: [
        "UseCase 手动依次写两个仓库，失败时删除已写数据",
        "依赖数据库自动跨网络事务",
        "全部放进 ViewModel 的 try-catch",
        "Repository 用本地事务保证订单与明细原子性，UseCase 定义整体流程、补偿与失败语义",
      ],
      answer: 3,
      explanation:
        "本地原子性由数据库事务实现，跨服务的整体流程只能靠 UseCase 编排与补偿；手动删除无法应对并发与崩溃。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "并行请求价格与库存，任一失败都不应继续下单。最合适的结构化并发写法是？",
      options: [
        "GlobalScope 启动两个请求，不等待结果",
        "coroutineScope 内 async 并行，任一失败取消其余分支并返回整体失败",
        "supervisorScope 让两个请求各自失败，忽略错误继续下单",
        "串行执行，牺牲延迟换取简单",
      ],
      answer: 1,
      explanation:
        "缺一不可的聚合适合 coroutineScope：一支失败会取消其余分支，避免部分成功继续走下去；supervisorScope 适合互不影响的场景。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "单例 UseCase 在字段里缓存当前订单，多个页面并发调用。最可能的问题是？",
      options: [
        "并发调用共享可变状态，出现串单与不可复现的结果",
        "编译失败，因为 UseCase 不能有字段",
        "Hilt 会自动为每个调用创建新实例",
        "只会影响日志顺序，不影响业务",
      ],
      answer: 0,
      explanation:
        "单例加可变字段会在调用之间串数据；UseCase 应无状态，需要串行化时用局部 Mutex 或 actor。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "大促下单要求：价格变化时让用户确认、库存不足可换货、网络超时不能重复扣款。这些规则最应该落在？",
      options: [
        "UI 层根据错误码弹不同对话框，UseCase 只转发",
        "UseCase 返回结构化领域错误并定义流程，UI 只负责呈现与用户选择",
        "Repository 直接弹 Toast 提示",
        "服务端返回什么就展示什么，客户端不做建模",
      ],
      answer: 1,
      explanation:
        "失败语义与流程属于业务事务，应建模成领域错误；UI 负责展示与选择，Repository 不承担交互，客户端也不能把差异化交给字符串。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "客户端重试导致重复下单，最有效的组合修复是？",
      options: [
        "把重试次数改成一次",
        "在按钮上禁用五百毫秒",
        "UseCase 生成幂等键并随请求发送，服务端按键去重；超时先查询结果再决定是否重试",
        "失败后清空本地订单记录",
      ],
      answer: 2,
      explanation:
        "重试不可能完全避免，必须让重复请求安全：幂等键覆盖网络层重试，未知结果先查询再决定，禁用只能减少概率。",
    },
  ],
  "repository-cache": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "界面直接消费网络响应，同时又把结果写入数据库。最主要的风险是？",
      options: [
        "网络请求会变慢",
        "同一份数据出现多个副本，刷新与多页面共享时不一致",
        "数据库无法再被观察",
        "HTTP 缓存会失效",
      ],
      answer: 1,
      explanation:
        "响应、内存与数据库各自更新，读路径不再唯一；应让数据库成为单一数据源，界面只订阅它。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "列表页与详情页都展示同一篇文章，最符合单一数据源的做法是？",
      options: [
        "两个页面各自请求网络，谁先到用谁",
        "列表页请求后把对象放进内存缓存，详情页读缓存",
        "网络结果写入数据库，两个页面都订阅数据库的同一查询",
        "详情页从列表页的 Intent 里取序列化对象",
      ],
      answer: 2,
      explanation:
        "数据库作为单一数据源，两个页面共享同一份可观察数据；内存缓存与 Intent 传递都会产生第二份真相。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "缓存键只包含文章 id，没有用户与语言。最可能的线上事故是？",
      options: [
        "缓存命中率下降，但数据仍正确",
        "切换账号或语言后读到上一个用户、上一种语言的缓存",
        "应用启动时崩溃",
        "数据库写入变慢",
      ],
      answer: 1,
      explanation:
        "键不区分用户与语言，不同上下文会命中同一份缓存，造成串号与错误文案；登出还应主动清理用户分区。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "stale-while-revalidate 策略下，UI 状态至少需要表达什么？",
      options: [
        "数据内容、数据年龄或 refreshing 标记、刷新失败但可读的状态",
        "只需要最终数据，刷新过程对用户不可见",
        "只需要 loading 与 error 两个布尔值",
        "只需要网络是否连接",
      ],
      answer: 0,
      explanation:
        "先返回旧值再刷新时，必须让用户知道数据可能过期、正在刷新或刷新失败；否则内容会静默跳变，也无法引导重试。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "热点 key 过期瞬间，多个页面同时刷新，后端流量翻倍。最有效的处理是？",
      options: [
        "把所有请求串行化到主线程",
        "直接关闭缓存",
        "按 key 单飞合并请求，后来者等待同一个结果",
        "给每个请求加固定一秒延迟",
      ],
      answer: 2,
      explanation:
        "单飞把并发未命中合并成一次请求，完成或失败都要清理登记；固定延迟只能错峰，无法消除重复请求。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "社交首页要求离线可读、下拉刷新不闪白、切换账号不串数据。最合理的组合是？",
      options: [
        "内存缓存加 Application 单例，登出时清空",
        "每次进入页面都请求网络，失败显示空列表",
        "把响应存进 ViewModel 字段，旋转后重新请求",
        "数据库作为单一数据源，网络写库；刷新时保留旧列表并标记 refreshing；缓存键带用户 id",
      ],
      answer: 3,
      explanation:
        "数据库保证离线与多页面一致，刷新标记避免闪白，用户维度键与登出清理防止串号；单例与 ViewModel 字段都无法跨进程存活。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "用户反馈登出再登录后偶尔看到上一个账号的私信。最需要检查的失效路径是？",
      options: [
        "数据库索引是否损坏",
        "是否开启了 R8 混淆",
        "登出是否清理用户维度的内存缓存、数据库分区与 HTTP 缓存，并取消进行中的请求",
        "是否使用了协程",
      ],
      answer: 2,
      explanation:
        "串号通常来自未清理的用户分区或仍在回写的旧请求；三层缓存与在途请求都要按用户隔离并在登出时处理。",
    },
  ],

  "hilt-modules": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一个接口只有一个实现，且实现类构造函数可以注入。最合适的绑定方式是？",
      options: [
        "在 Module 里用 @Provides 手动 new",
        "给实现类加 @Inject 构造函数，必要时用 @Binds 绑定接口",
        "用 @Named 区分两个实现",
        "在 Activity 里直接创建",
      ],
      answer: 1,
      explanation:
        "构造函数注入让 Dagger 生成工厂，接口再用 @Binds 映射即可；手写 @Provides 只会增加样板并绕过构造参数校验。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于 @Provides 方法，哪条描述准确？",
      options: [
        "它只能返回接口类型",
        "它必须写在 abstract class 中",
        "每次注入都会调用一次，除非配合作用域缓存",
        "它会自动把返回值注册为 Singleton",
      ],
      answer: 2,
      explanation:
        "@Provides 是工厂方法，默认每次注入都执行；作用域决定是否复用。它适合第三方类型与需要条件的构造。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把一个页面级协调器装进 SingletonComponent，最可能的后果是？",
      options: [
        "每次旋转都会重建，状态丢失",
        "编译期直接报重复绑定",
        "Hilt 会自动降级为 Activity 作用域",
        "对象在进程内长期存活，持有 Activity 时造成泄漏",
      ],
      answer: 3,
      explanation:
        "InstallIn 决定生命周期；装进 Singleton 就等于承诺进程级存活，页面对象与其上下文都会被留住。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "关于 @IntoSet 多绑定，哪条描述准确？",
      options: [
        "消费方注入 Set，新增实现只需增加绑定，但顺序不保证",
        "集合元素按绑定声明顺序排列",
        "它只能用于 String 类型",
        "它要求每个实现都加 @Singleton",
      ],
      answer: 0,
      explanation:
        "多绑定把贡献者聚合成集合，扩展方便；Set 不承诺顺序，需要顺序时用 Map 加显式 key 或由消费方排序。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "测试中只想替换一个仓库实现，最小侵入的方式是？",
      options: [
        "修改生产 Module，加一个 if 判断 BuildConfig",
        "用 @BindValue 在该测试中替换对应类型",
        "把所有 Module 从生产代码删除",
        "在每个测试里手动 new 整棵依赖树",
      ],
      answer: 1,
      explanation:
        "@BindValue 只影响当前测试，范围最小；改生产 Module 会把测试逻辑带进发布包，手动搭树则容易漏依赖。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "多模块项目中，OkHttp 需要两个不同 baseUrl 的客户端，且都要进程级复用。最合理的组合是？",
      options: [
        "两个 Module 都提供 OkHttpClient，不加限定符",
        "在每次请求时 new OkHttpClient",
        "用自定义 @Qualifier 区分两个客户端，各自 @Singleton；Retrofit 构造注入对应客户端与 baseUrl",
        "把 baseUrl 写死在一个全局常量里",
      ],
      answer: 2,
      explanation:
        "同类型多实例必须用限定符区分，作用域保证连接池复用；每次 new 会丢连接池，双绑定则直接编译失败。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "编译报错“ArticleRepository cannot be provided”，最不该做的第一反应是？",
      options: [
        "检查实现类是否有 @Inject 构造或 @Binds 绑定",
        "检查 Module 是否被包含、组件是否可见",
        "直接再加一个 @Provides 返回空实现把编译糊过去",
        "检查限定符是否写错",
      ],
      answer: 2,
      explanation:
        "空实现会把配置错误变成运行时空指针；应先沿请求链确认构造、Module、组件与限定符，再决定补绑定。",
    },
  ],

  "hilt-scopes": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一个无状态的格式化工具类被加了 @Singleton，最直接的影响是？",
      options: [
        "编译失败，因为工具类不能加作用域",
        "每次调用都会创建新实例",
        "Hilt 会自动移除作用域",
        "实例被全进程复用，通常没有收益，还可能掩盖它持有的状态",
      ],
      answer: 3,
      explanation:
        "无状态对象不需要缓存，加单例只是多一层全局引用；若它悄悄持有了上下文或缓存，反而会变成泄漏源。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "对象需要在旋转后保持同一实例，但退出页面后销毁，最合适的作用域是？",
      options: [
        "@Singleton",
        "@ActivityScoped",
        "@ActivityRetainedScoped 或 @ViewModelScoped",
        "不加作用域",
      ],
      answer: 2,
      explanation:
        "Retained 与 ViewModel 都能跨配置变更，并在页面真正结束时释放；Singleton 活到进程结束，ActivityScoped 旋转就重建。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Singleton 组件尝试注入 @ActivityScoped 依赖，会发生什么？",
      options: [
        "编译期报作用域不匹配",
        "运行期自动降级为 Singleton",
        "注入成功，但每次拿到新实例",
        "Hilt 会自动创建子组件",
      ],
      answer: 0,
      explanation:
        "Dagger 禁止长生命周期组件依赖短生命周期绑定，避免单例持有 Activity 级对象；这是编译期检查。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "@ActivityRetainedScoped 与 @ActivityScoped 的关键差别是？",
      options: [
        "前者只用于 Fragment，后者只用于 Activity",
        "两者完全等价，只是命名不同",
        "后者活得更久",
        "前者跨配置变更存活，后者随 Activity 销毁",
      ],
      answer: 3,
      explanation:
        "Retained 组件在旋转时保留，Activity 真正结束才销毁；ActivityScoped 与 Activity 同生共死，旋转即重建。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "自定义 @UserScope 组件在登出后没有释放，最可能的后果是？",
      options: [
        "编译失败",
        "用户级缓存退化成进程级缓存，切换账号可能读到旧数据",
        "Hilt 会自动调用 onCleared",
        "下次登录会创建两个 Singleton 组件",
      ],
      answer: 1,
      explanation:
        "作用域不会自动销毁；只要还有人持有组件或其实例，用户级对象就会继续存活并跨账号复用。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "某单例通过 @ActivityContext 注入 Context 并缓存，退出页面后内存持续上涨。最小修复是？",
      options: [
        "改用 @ApplicationContext，或把该对象限制在 Activity 作用域并解除对 View 的引用",
        "把单例改成每次 new",
        "增加 GC 调用频率",
        "把 Activity 设为 singleInstance",
      ],
      answer: 0,
      explanation:
        "根因是长生命周期对象持有 Activity 上下文；换应用上下文或缩短作用域，才能从引用链上断开，GC 与启动模式都不解决所有权问题。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "多账号切换后，上一账号的草稿仍出现在新会话中。最需要检查的是？",
      options: [
        "数据库索引是否失效",
        "是否使用了 Compose",
        "会话组件是否在登出时释放、用户级缓存是否按账号隔离、单例是否缓存了 UserScope 实例",
        "是否开启了混淆",
      ],
      answer: 2,
      explanation:
        "草稿串号通常来自会话组件未释放或用户维度未隔离；作用域与缓存键要一起检查，单例持有旧组件会让问题持续存在。",
    },
  ],
};

export const ANDROID_APP_PLUS2_C_CAPSTONES = {
  "clean-architecture": {
    title: "场景：从单模块到 Clean 拆分的构建与边界",
    scenario:
      "一款内容社区应用从单模块拆成 core:domain、core:data 与四个 feature。拆分后构建时间从 3 分钟涨到 9 分钟，domain 模块的依赖里出现了 room 与 android，详情页为了拿收藏状态直接依赖 data 的 DAO；两个 feature 互相引用对方的 ViewModel，导致循环依赖无法增量编译。团队争论是继续加模块还是回退单模块，同时灰度发现登出后仍能读到上一个账号的收藏。",
    questions: [
      {
        q: "domain 依赖 room、两个 feature 循环引用，最先应该确认哪条依赖链？",
        options: [
          "构建脚本的实际依赖图与 domain 的 import，确认是配置泄漏还是代码越界",
          "设计师是否新增了页面",
          "Gradle 版本是否升级",
          "是否有足够的单元测试",
        ],
        answer: 0,
        explanation:
          "先把实际依赖图与 import 对齐，才能区分是 Module 配置把 room 带进来，还是 domain 代码直接引用了平台类型；循环依赖也要看 feature 之间是代码依赖还是仅导航依赖。",
      },
      {
        q: "要在不推倒重来的前提下恢复增量编译并保留边界，最合理的动作是？",
        options: [
          "把所有 feature 合并回 app，彻底消除循环",
          "把 B 的 ViewModel 公开为全局单例供 A 调用",
          "抽出导航契约与共享领域接口，删除 domain 对 data、room、android 的依赖，用 implementation 收敛暴露面",
          "关闭增量编译，改用全量构建",
        ],
        answer: 2,
        explanation:
          "循环依赖要用抽象解开，而不是合并或暴露全局单例；domain 去平台化、依赖用 implementation 收敛，才能同时恢复并行编译与边界。",
      },
      {
        q: "如何验证拆分真正缩小了影响半径，而不是只换了目录？",
        options: [
          "统计模块数量与代码行数，越多越成功",
          "对比一次典型需求改动的模块数、构建时间与回归范围，并用架构测试断言依赖方向",
          "看架构图是否与官方示例一致",
          "只检查应用能否启动",
        ],
        answer: 1,
        explanation:
          "影响半径要用真实需求与构建数据衡量；架构测试把依赖方向固定下来，避免这次修好后下次迭代又反向。",
      },
    ],
  },
  "mvi-state": {
    title: "场景：收银台的重复支付与状态回放",
    scenario:
      "支付页改成 MVI 后，灰度出现三类问题：用户连点两次支付按钮，服务端收到两笔请求；切换优惠券后，上一张券的价格结果晚到，把新价格覆盖；支付成功页在旋转后再次弹出并重复跳转。日志显示状态里同时存在 submitting 与 success，导航由 StateFlow 的一个布尔字段驱动，网络请求在 reducer 里通过 runBlocking 发起，优惠券请求没有取消旧任务。",
    questions: [
      {
        q: "连点产生两笔请求、旧价格覆盖新价格，最可能的两处根因是？",
        options: [
          "按钮没有防抖，且页面没有显示 loading",
          "reducer 允许 submitting 中重复提交，优惠券请求缺少序号或取消机制",
          "StateFlow 使用了 replay，且 ViewModel 没有加 Singleton",
          "支付接口太慢，且服务端没有缓存",
        ],
        answer: 1,
        explanation:
          "重复提交要在状态机入口拒绝，旧响应要靠序号或 flatMapLatest 丢弃；防抖与 loading 只能降低概率，不能保证幂等与顺序。",
      },
      {
        q: "要在不引入完整 MVI 框架的前提下修复重复导航与副作用，最合理的做法是？",
        options: [
          "把导航布尔值改成 Int 计数，UI 每次加一就跳转",
          "在 Activity 的 onResume 里判断当前页面，重复就 finish",
          "把导航与提示移到一次性 Effect 通道，成功状态带已处理订单号，恢复时跳过已处理",
          "禁用旋转，锁定竖屏",
        ],
        answer: 2,
        explanation:
          "一次性动作离开可重放的 State，恢复时再用订单号判断是否已处理；计数与 onResume 判断都只是绕过症状，锁屏则牺牲体验。",
      },
      {
        q: "如何验证状态机在乱序与恢复场景下仍然正确？",
        options: [
          "手测点击几次，观察没有崩溃",
          "用虚拟调度器构造乱序响应与进程恢复，断言状态序列、只发一次 Effect、只产生一笔订单",
          "只统计接口成功率是否上升",
          "把按钮禁用时间调长，再看用户投诉",
        ],
        answer: 1,
        explanation:
          "状态序列能暴露“先错后对”的闪变，Effect 次数与订单数验证一次性语义，虚拟时间让乱序与超时可稳定复现。",
      },
    ],
  },
  "usecase-layer": {
    title: "场景：大促下单的重复扣款与补偿",
    scenario:
      "大促期间下单接口超时，客户端自动重试，结果产生两笔订单；另一批用户遇到库存已扣但订单未落库，客服只能手工退库存。排查发现价格校验放在 UI，优惠券叠加规则在 ViewModel 里复制了两份，下单 UseCase 只做仓库转发；超时被当成失败直接触发补偿，补偿又没有幂等保护。",
    questions: [
      {
        q: "重复下单与库存已扣但订单未落库，分别最可能缺少什么？",
        options: [
          "缺少数据库索引，缺少日志",
          "缺少幂等键与服务端去重，缺少跨步骤的补偿或对账机制",
          "缺少按钮防抖，缺少加载动画",
          "缺少 CDN，缺少缓存",
        ],
        answer: 1,
        explanation:
          "重试安全靠幂等键与服务端去重；跨库存与订单的中间态只能靠可持久化的补偿或对账，按钮与动画解决不了数据一致性。",
      },
      {
        q: "要收敛价格与优惠券规则、同时保证超时安全，最合理的落点是？",
        options: [
          "把规则继续放在 UI，保证响应速度",
          "在 UseCase 中统一校验与编排，生成幂等键，超时先查询状态再决定补偿",
          "让服务端返回最终文案，客户端不再建模",
          "把重试次数设为 0，彻底避免重复",
        ],
        answer: 1,
        explanation:
          "规则应在 UseCase 收敛，未知结果先查询再补偿；取消重试无法应对网络层自动重试，也会让弱网成功率下降。",
      },
      {
        q: "如何验证下单链路在超时、重试与部分失败下不会重复扣款？",
        options: [
          "在大促当天观察客服工单数量",
          "只跑一次成功路径的 UI 测试",
          "用故障注入模拟超时与丢响应，断言同一幂等键只产生一笔订单，并核对库存与订单最终一致",
          "把重试关掉，认为问题不会发生",
        ],
        answer: 2,
        explanation:
          "只有主动注入超时、丢响应与部分失败，才能验证幂等与补偿；最终一致性要同时核对订单、库存与流水。",
      },
    ],
  },
  "repository-cache": {
    title: "场景：信息流缓存的串号、白屏与刷新风暴",
    scenario:
      "社交应用的信息流增加了本地缓存。灰度后出现三类问题：切换账号后偶尔刷出上一个账号的关注内容；弱网下下拉刷新把列表清空，首屏只剩错误页；晚高峰大量用户同时冷启动，后端 QPS 瞬间翻倍。代码里缓存键只有分页游标，刷新时先清空数据库再请求，多个页面各自触发刷新，没有合并。",
    questions: [
      {
        q: "串号与刷新白屏，最可能的组合原因是？",
        options: [
          "缓存键缺少用户维度，刷新时先清空旧数据再请求",
          "数据库版本太低，且没有使用 Compose",
          "图片缓存太大，且没有 CDN",
          "分页游标重复，且没有索引",
        ],
        answer: 0,
        explanation:
          "键不含用户会跨账号命中，先清空再请求会让弱网首屏无数据可读；两者分别对应隔离与失败回退问题。",
      },
      {
        q: "要同时解决白屏与刷新风暴，最合理的改造是？",
        options: [
          "刷新时继续清空，但加长超时时间",
          "为每个页面单独建一份内存缓存，避免共享",
          "以数据库为单一数据源，刷新保留旧数据并标记 refreshing；按 key 单飞合并刷新，失败保留旧值",
          "关闭缓存，所有请求直连后端",
        ],
        answer: 2,
        explanation:
          "保留旧值并暴露刷新状态解决白屏，单飞合并解决冷启动风暴，数据库单一数据源保证多页面一致；每页一份缓存会重新制造不一致。",
      },
      {
        q: "如何验证缓存隔离与失效在真实故障下成立？",
        options: [
          "只检查正常网络下能否加载",
          "用 fake Clock 与内存 DAO 覆盖登出、切换账号、过期、并发刷新与失败回退，并断言不出现旧账号数据",
          "看崩溃率是否下降",
          "统计缓存类数量是否增加",
        ],
        answer: 1,
        explanation:
          "键、新鲜度、并发与失效都要能稳定复现；旧账号数据断言是防串号的关键，正常网络测试覆盖不到这些边界。",
      },
    ],
  },
  "hilt-modules": {
    title: "场景：多模块依赖图的重复绑定与测试替换",
    scenario:
      "应用拆成 app、core:data、feature:feed 与 feature:detail。接入 Hilt 后构建报 OkHttpClient 重复绑定：core:data 与 feature:feed 各提供了一个客户端；详情页为了拿图片加载器，直接依赖 data 的 Module；测试里为了替换仓库，团队复制了一份生产 Module，导致测试图与生产图漂移。另有一个 baseUrl 在 debug 与 release 下不同，被写死在 @Provides 里。",
    questions: [
      {
        q: "重复绑定与测试图漂移，最先应该确认什么？",
        options: [
          "两个 Module 是否提供同一类型且没有限定符，测试是否真的替换了绑定而不是复制生产模块",
          "Gradle 版本是否支持 Hilt",
          "设计师是否新增了页面",
          "是否开启了 R8",
        ],
        answer: 0,
        explanation:
          "重复绑定看键与限定符，测试漂移看替换方式；复制生产 Module 会让两边独立演化，应该用 @BindValue 或 @UninstallModules。",
      },
      {
        q: "要消除重复绑定并支持多环境 baseUrl，最合理的方案是？",
        options: [
          "删掉 feature 的客户端，全部改用全局单例",
          "用自定义限定符区分客户端，baseUrl 通过 @Provides 从构建配置注入，Module 按能力放在 core:data",
          "在每次请求时创建 OkHttpClient",
          "把 baseUrl 硬编码到每个 Repository",
        ],
        answer: 1,
        explanation:
          "限定符区分同类型多实例，构建配置经 Module 注入避免泄漏到业务层；每次 new 会丢连接池，硬编码则无法切环境。",
      },
      {
        q: "如何验证依赖图在测试与多环境构建下都正确？",
        options: [
          "只跑 debug 构建，能启动即可",
          "用 @BindValue 或 @UninstallModules 写替换测试，分别构建 debug/release 变体，断言注入的是预期实现与 baseUrl",
          "统计 Module 文件数量",
          "把 Hilt 换成手动 new，避免编译错误",
        ],
        answer: 1,
        explanation:
          "替换测试证明图可被安全改写，多环境构建证明绑定随变体变化；只看一个变体会漏掉 release 的配置差异。",
      },
    ],
  },
  "hilt-scopes": {
    title: "场景：登录会话、单例缓存与退出后的残留",
    scenario:
      "应用引入 @UserScope 管理登录会话：登录时创建组件，登出时只把 SessionManager 的引用置空。灰度发现退出账号后仍能收到上一个账号的推送，个人页偶尔显示旧昵称；内存分析显示某单例持有一个 UserScope 的仓库，仓库又持有 Activity 上下文。另一个页面把草稿放在 @ActivityScoped 中，旋转后草稿全部丢失。",
    questions: [
      {
        q: "退出后仍收到旧账号推送、个人页显示旧昵称，最可能的根因是？",
        options: [
          "推送服务没有网络权限",
          "会话组件未真正释放，单例仍持有 UserScope 实例，用户维度缓存未清理",
          "数据库索引损坏",
          "Activity 启动模式配置错误",
        ],
        answer: 1,
        explanation:
          "只要单例还持有用户级对象，置空 SessionManager 的引用并不能销毁作用域；推送与缓存仍会使用旧账号的会话。",
      },
      {
        q: "要修复泄漏并保住旋转后的草稿，最合理的组合是？",
        options: [
          "把草稿改成 @Singleton，会话组件继续不释放",
          "登出时只清内存缓存，单例保持不变",
          "登出时取消会话协程、释放组件并清理用户缓存；草稿改用 @ActivityRetainedScoped 或 ViewModel",
          "锁定屏幕方向，避免旋转",
        ],
        answer: 2,
        explanation:
          "释放组件要同时断开单例引用、取消任务并清理缓存；草稿放 Retained 或 ViewModel 才能跨旋转存活，放 Singleton 会跨账号残留。",
      },
      {
        q: "如何验证作用域生命周期与释放行为符合预期？",
        options: [
          "只看应用能否登录",
          "登录后断言同一 UserScope 返回同一实例，登出后断言旧缓存不可见且可被回收，旋转后断言 Retained 草稿仍在",
          "统计 Activity 数量是否减少",
          "用 monkey 随机点击十分钟",
        ],
        answer: 1,
        explanation:
          "作用域契约要同时验证复用与释放：实例身份证明缓存边界，回收证明没有残留引用，旋转用例证明生命周期选对。",
      },
    ],
  },
};
