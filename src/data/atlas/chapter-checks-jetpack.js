// Native Atlas · Jetpack Compose 领域 · 章节检查
// 每个主题 5 题，与 keyPoints[0..4] 一一对应；chapter 指向 sections 中第几个 h 标题（0 基）。
// 题目只考机制、失效方式与取舍，答案位置在 0..3 之间均匀分布。

export const JETPACK_CHAPTER_CHECKS = {
  "compose-runtime": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于编译器为 @Composable 函数生成的调用协议，哪项描述准确？",
      options: [
        "注解在运行期由反射读取，每次调用都重新解析参数类型",
        "changed 位掩码由 Composer 在运行期用 equals 计算，因此跳过成本随参数数量线性增长",
        "函数签名多出 Composer 参数与 changed 位掩码，函数体被包进 restart group，跳过判断只做位运算",
        "composable 会被编译成挂起函数，由 Recomposer 在后台线程恢复执行",
      ],
      answer: 2,
      explanation:
        "插件把参数比较的结果预先编码进位掩码，运行期不做反射也不做类型检查。挂起化与后台重组都不是这套协议的工作方式。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "同一次重组中，Composer 在 SlotTable 上做 diff 时如何决定复用还是重建一个 group？",
      options: [
        "按 key 匹配：源码位置哈希与同级调用序号相同就复用槽位，不同就丢弃并重建",
        "比较 group 内每个槽位的值，全部相等才复用",
        "按 remember 变量名匹配，改名才触发重建",
        "由 Applier 根据 View 树节点 id 决定，SlotTable 只负责存储",
      ],
      answer: 0,
      explanation:
        "key 表达的是位置身份，而不是业务身份；重建会移除该 group 的全部槽位，其中的 remember 随之失效。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "关于失效的产生与消费，哪项正确？",
      options: [
        "写 state 会同步触发重组，因此同一帧内读写必然一致",
        "Recomposer 在后台线程消费失效 scope，再切主线程提交节点变更",
        "最小重组单位是整棵 Composition，state 读在哪一层不影响失效范围",
        "读 state 会把当前 recompose scope 登记为观察者，写只在当前 Snapshot 内可见，apply 后统一通知",
      ],
      answer: 3,
      explanation:
        "失效在快照 apply 之后批量广播；最小单位是最近的 restartable group，所以读取位置直接决定脏的范围。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "参数是含 var 属性与 List 字段的 data class 时，为什么该 composable 可能无法跳过？strong skipping 又改变了什么？",
      options: [
        "编译器只看运行期 equals，与类型是否稳定无关",
        "含 var 与 List 等接口字段会被推断为不稳定；strong skipping 改用 === 比较并记忆化 lambda，但原地修改同一实例后不再触发更新",
        "strong skipping 会把所有参数强制标记为 stable，因此不更新的问题彻底消失",
        "只有 private composable 参与跳过，public 的一律重组",
      ],
      answer: 1,
      explanation:
        "跳过需要类型稳定且相等；strong skipping 把风险从漏跳翻转为误跳，可变对象原地修改是最典型的翻车场景。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要在生产环境证明某次点击让同一 scope 在一帧内被重组多次，最直接的证据组合是？",
      options: [
        "用 Layout Inspector 的重组计数确认次数，再用 Perfetto 的 composition tracing 对齐同一帧内的 scope 执行",
        "在 onClick 外层包 System.nanoTime，统计点击回调耗时",
        "比较 APK 体积与 dex 方法数，判断重组是否过多",
        "在 release 包开启 StrictMode，捕获主线程磁盘读写",
      ],
      answer: 0,
      explanation:
        "次数与帧内分布必须交叉验证；单看耗时或包体无法区分重组过多与测量、绘制过慢。",
    },
  ],

  "compose-state-snapshot": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "组合读取 mutableStateOf 时，为什么同一次组合看到的是同一个版本？",
      options: [
        "因为 state 用 synchronized 加锁，组合期间禁止其他线程写入",
        "因为每次读都会把全局值复制到局部变量，读的是副本",
        "因为 Recomposer 在组合前会阻塞所有写线程直到帧结束",
        "读在快照内解析到可见的 StateRecord，其他快照的写不可见；apply 时才合并并统一通知",
      ],
      answer: 3,
      explanation:
        "MVCC 让组合、布局、绘制各自看到稳定版本，写不会穿到正在读的快照里。这也解释了批量的写入为什么只产生一次通知。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "在 LazyColumn 的 item 里直接 remember 保存展开状态，重排或删除后状态串位，根因是？",
      code: "items.forEach { item ->\n    key(item.id) { ChecklistRow(item) }\n}",
      options: [
        "remember 的值存放在 ViewModel 中，被所有列表项共享",
        "mutableStateOf 不允许在 Lazy 列表中使用",
        "remember 绑定 slot table 的位置身份，列表位置随顺序变化，身份没有跟着数据走",
        "LazyColumn 每次滚动都会重建整棵 Composition",
      ],
      answer: 2,
      explanation:
        "位置身份只认第几次调用，不认数据本身；用 key(item.id) 或把状态按 id 提升到上层才能让身份跟随数据。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "关于 rememberSaveable 的边界，哪项正确？",
      options: [
        "它可以把任意 Serializable 安全写入，因此大 JSON 也没有风险",
        "它经 SaveableStateRegistry 写入 Bundle，受类型与大小限制，大对象可能触发 TransactionTooLargeException",
        "它只在配置变更时生效，进程死亡后一定丢失",
        "它保存对象引用，进程重启后仍指向同一实例",
      ],
      answer: 1,
      explanation:
        "能存什么由 Bundle 决定；跨进程死亡恢复需要可序列化的小数据，而不是大对象或引用。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "用 derivedStateOf 包装滚动位置来判断是否显示回到顶部，收益来自哪里？",
      options: [
        "读取时计算并缓存，只有结果与上次不同才继续失效下游，把高频输入折叠成低频输出",
        "它把上游每次变化立即通知下游，因此动画更及时",
        "它在后台线程计算，避免主线程开销",
        "它能替代 snapshotFlow，直接在组合中产生副作用",
      ],
      answer: 0,
      explanation:
        "价值在结果不变就不向下失效；若派生值每次都不同，只剩一层计算与比较的额外成本。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "一个只在该页面使用的输入框草稿，放在哪一层最合适？",
      options: [
        "放进全局单例，保证任何页面都能读到",
        "提升到 Activity 的 ViewModel，保证进程死亡后也能恢复",
        "留在页面级 ViewModel 或 rememberSaveable，让容器生命周期与页面、可保存状态对齐",
        "用 staticCompositionLocalOf 提供，避免参数传递",
      ],
      answer: 2,
      explanation:
        "状态提升本质是选容器：临时 UI 状态留在组合，跨配置变更交给 ViewModel，跨进程死亡才需要可保存状态。",
    },
  ],

  "compose-layout-modifier": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Modifier.padding(16.dp).background(Red) 与 Modifier.background(Red).padding(16.dp) 的差异，正确解释是？",
      options: [
        "两者完全等价，只是可读性不同",
        "先 padding 时外层先收缩约束，背景只覆盖内容区；先 background 时背景包裹整块，再在内层留白",
        "先 background 会编译失败，background 必须写在链首",
        "顺序只影响点击热区，不影响绘制结果",
      ],
      answer: 1,
      explanation:
        "链上先写的元素包住后写的元素，谁先拿到约束决定了 padding 被算在背景内还是背景外。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "自定义 Layout 的子项写了 size(48.dp)，父约束 maxWidth 为 32.dp，最终尺寸与原因是？",
      options: [
        "一定是 48dp，size 会无视父约束",
        "一定是 0dp，约束冲突时布局放弃测量",
        "由子节点内部的 requestLayout 决定",
        "会被父约束夹到 32dp；要突破必须用 requiredSize，并接受溢出或被裁剪的风险",
      ],
      answer: 3,
      explanation:
        "size 只是把期望值写进约束，仍受父约束夹取；requiredSize 才直接无视上下限。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "SubcomposeLayout 的主要代价是什么？",
      options: [
        "它无法读取子节点尺寸，只能做固定布局",
        "它强制所有子节点使用同一尺寸",
        "它在测量阶段发起子组合，破坏组合一次、测量多次的假设，每次测量都可能产生新的组合工作且难以跳过",
        "它只能在 Lazy 列表内部使用",
      ],
      answer: 2,
      explanation:
        "Lazy 与 Scaffold 这类必须先知道尺寸再决定组合内容的需求才值得付这个代价，普通布局滥用会直接拖慢测量。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "LazyColumn 中 contentType 的作用是？",
      options: [
        "给复用池分桶：contentType 相同的项才可能复用同一套组合结构，减少类型切换带来的重建",
        "决定 item 的 key，从而决定状态身份",
        "决定预取的数量与方向",
        "设置语义角色，供读屏朗读",
      ],
      answer: 0,
      explanation:
        "key 管状态身份，contentType 管复用分桶；把两者混用会让状态与复用行为一起失控。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要让随滚动每帧变化的位移只失效布局阶段，正确写法是？",
      code: "Box(\n    Modifier.offset { IntOffset(scrollX.roundToInt(), 0) },\n)",
      options: [
        "Modifier.offset(x.dp)，dp 版本会在布局期读取",
        "在组合中先读出 x，再传给 Modifier.padding",
        "用 derivedStateOf 包住 x，再在组合里读取",
        "Modifier.offset { IntOffset(x.roundToInt(), 0) }，lambda 版本在布局阶段求值",
      ],
      answer: 3,
      explanation:
        "带 lambda 的 offset 把读取推迟到布局期，只让布局失效；dp 版本在组合期求值，每帧都会触发重组。",
    },
  ],

  "compose-effects": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一次成功重组中，副作用与提交的顺序是？",
      options: [
        "组合函数，随后 LaunchedEffect 协程，再 applyChanges，最后测量绘制",
        "applyChanges，随后组合函数，再绘制，最后副作用",
        "组合函数，随后 applyChanges 并执行 SideEffect/DisposableEffect，再派发 LaunchedEffect 协程，最后测量布局绘制",
        "副作用与组合并行，顺序由调度器决定",
      ],
      answer: 2,
      explanation:
        "副作用发生在变更提交阶段，LaunchedEffect 的协程在提交之后才启动，因此首段代码不会早于组合函数返回。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "LaunchedEffect(userId) 里把整个 UiState 当作 key，会带来什么问题？",
      code: "LaunchedEffect(userId) {\n    viewModel.load(userId)\n}",
      options: [
        "key 只能是 Unit，传其他类型会编译失败",
        "key 表达的是工作身份：UiState 每次输入都变，旧协程被取消、请求被反复重启",
        "协程会并发执行多份，且都不会被取消",
        "key 变化不会重启协程，只会让它读到新值",
      ],
      answer: 1,
      explanation:
        "需要最新参数时用 rememberUpdatedState；把易变状态当 key，等于把每次输入都当成一次新任务。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "长生命周期协程需要调用父层最新传入的 onPrepared，正确做法是？",
      options: [
        "用 rememberUpdatedState(onPrepared) 保存，在协程内读取当前值，回调变化不重启协程",
        "直接把 onPrepared 捕获进 LaunchedEffect(Unit)，闭包每次重组都会自动更新",
        "把 onPrepared 作为 LaunchedEffect 的 key，回调一变就重启",
        "改用 rememberCoroutineScope 启动协程，回调就会自动更新",
      ],
      answer: 0,
      explanation:
        "协程捕获的是启动时的 lambda；把 lambda 放进 State 再读，既拿最新值又不触发重启。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "用户点击上传后离开页面，任务仍需继续，应该用哪个作用域？",
      options: [
        "rememberCoroutineScope，它绑定组合，离开页面会自动取消",
        "LaunchedEffect(Unit)，它跟随组合存活",
        "在 onClick 里直接 GlobalScope.launch 并持有 Activity 引用",
        "ViewModel 的 viewModelScope 或应用级作用域，生命周期长于页面",
      ],
      answer: 3,
      explanation:
        "rememberCoroutineScope 随组合消失而取消，只适合与界面同生共死的工作；上传这类任务要放到更长的作用域。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "页面退到后台但仍在返回栈中，LaunchedEffect 里的 collect 会怎样？",
      options: [
        "会自动暂停，因为组合已被销毁",
        "继续运行：LaunchedEffect 只感知是否还在组合中，不感知前后台；需要 collectAsStateWithLifecycle 或 repeatOnLifecycle 补可见性语义",
        "被 Recomposer 挂起，直到回到前台才恢复",
        "立刻抛出 CancellationException，协程结束",
      ],
      answer: 1,
      explanation:
        "退到后台不等于离开组合，收集会继续；可见性语义必须由 lifecycle 库显式补上。",
    },
  ],

  "compose-navigation-hilt": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "为什么说 NavBackStackEntry 天然是作用域边界？",
      options: [
        "它同时是 LifecycleOwner、ViewModelStoreOwner 与 SavedStateRegistryOwner，出栈会销毁生命周期并清理 ViewModel 与保存状态",
        "它持有 Activity 引用，因此能控制 Activity 的生命周期",
        "它每次导航都会重建整个 NavHost",
        "它按 route 字符串缓存全局状态，与生命周期无关",
      ],
      answer: 0,
      explanation:
        "返回栈就是作用域边界：出栈意味着生命周期销毁、ViewModel 清理与保存状态回收。",
    },
    {
      chapter: 2,
      keyPoint: 1,
      q: "在 NavHost 外层的父 composable 调用 hiltViewModel()，ViewModel 会落到哪？",
      options: [
        "当前 destination 的 NavBackStackEntry",
        "一个随组合销毁的匿名 ViewModelStore",
        "Hilt 会直接抛异常，禁止在 NavHost 外调用",
        "落到最近的 ViewModelStoreOwner，通常是宿主 Activity，因此出栈不会销毁它",
      ],
      answer: 3,
      explanation:
        "hiltViewModel 只看 LocalViewModelStoreOwner；写在 NavHost 外层就会把页面级状态绑到 Activity 上。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "类型安全路由把参数变成 @Serializable 对象，为什么仍不建议传大对象？",
      options: [
        "序列化对象无法被 Navigation 识别",
        "参数最终要进 Bundle/SavedStateHandle，大对象会撞上 TransactionTooLarge；只传 id 让目的地自取通常更好",
        "类型安全路由只支持基本类型，对象参数无法编译",
        "Bundle 对对象大小没有限制，问题只在于序列化速度",
      ],
      answer: 1,
      explanation:
        "类型安全只改变声明方式，不改变底层传输；字段改名还等于协议变更，需要兼容或迁移。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "从外部深链直接打开二级详情页，用户按返回却退出应用，最可能的原因与修法是？",
      options: [
        "NavController 没有设置 graph，需要重建 NavHost",
        "Activity 没有配置 singleTask，改启动模式即可",
        "返回栈里只有目标页，缺少父级合成；应把深链目标声明为图的子节点让 Navigation 合成中间节点，或把深链入口设计成图入口",
        "详情页没有 ViewModel，返回时栈被清空",
      ],
      answer: 2,
      explanation:
        "深链合成依赖图的层级，扁平图里的兄弟页面不会被自动补进栈；栈里只有一页时返回自然退出。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "两个页面需要共享筛选条件，且希望离开这段流程后释放，正确做法是？",
      options: [
        "提升到共同父 graph 的作用域，让生命周期与这段流程对齐",
        "各自 remember，靠回退栈恢复",
        "提升到 Activity 作用域的 ViewModel，生命周期越长越安全",
        "用 staticCompositionLocalOf 在 Activity 层提供可变状态",
      ],
      answer: 0,
      explanation:
        "作用域应与业务边界一致；放到 Activity 会让状态活得过久，甚至在不同流程之间串数据。",
    },
  ],

  "compose-performance": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于跳过重组成立的条件，哪项正确？",
      options: [
        "只要参数是 data class 就一定稳定",
        "只要函数没有返回值就一定可以跳过",
        "需要所有参数稳定且 equals 判定相等；List 等接口类型常被推断为不稳定",
        "跳过由 Applier 在运行期决定，与参数类型无关",
      ],
      answer: 2,
      explanation:
        "稳定性看类型与属性，跳过还要求相等；任一条件不满足，父层变化就会把子层一起拖下水。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "strong skipping 开启后，哪种风险上升？",
      options: [
        "不稳定参数改用 === 比较且 lambda 被记忆化，原地修改同一可变对象后界面可能不更新",
        "所有 lambda 都会在每次重组时重新分配，内存明显升高",
        "编译器不再生成 changed 掩码，跳过能力完全失效",
        "只在 debug 构建生效，release 行为不变",
      ],
      answer: 0,
      explanation:
        "strong skipping 把风险从漏跳换成误跳；传可变集合又在外部原地修改，是最常见的翻车方式。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "编译器报告的 classes 与 composables 文件，最有效的读法是？",
      options: [
        "只看 restartable 数量，越多性能越好",
        "只看函数总耗时，报告里没有类型信息",
        "报告只对 debug 有效，release 无法生成",
        "先找被大量引用的 unstable 类，再看 skippable 函数里仍为不稳定类型的参数",
      ],
      answer: 3,
      explanation:
        "这两类最可能是过度重组的源头；报告给静态证据，还要用运行时数据确认它确实落在热路径上。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "滚动列表每帧更新透明度，哪种改动最直接地消除重组开销？",
      code: "Modifier.drawBehind {\n    drawRect(color, alpha = value)\n}",
      options: [
        "把 alpha 读进组合，用 Modifier.alpha(alpha)",
        "在 drawBehind 的 lambda 里读取 alpha，只失效绘制",
        "用 remember 包住 alpha 的读取",
        "把 alpha 转成字符串后传给 Text",
      ],
      answer: 1,
      explanation:
        "绘制阶段读取只让绘制失效；读进组合会让整段 composable 每帧重组，成本随子树规模放大。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "关于 Baseline Profile 与 Macrobenchmark，哪项正确？",
      options: [
        "Baseline Profile 与代码版本无关，生成一次可长期复用",
        "Macrobenchmark 可以直接在 debug 构建上得到与线上一致的帧时间",
        "Baseline Profile 是启动与关键路径方法的清单，安装时交给 ART 做 AOT；Macrobenchmark 必须在 release 或 profileable 构建上跑",
        "Baseline Profile 会替代 R8，因此不再需要混淆配置",
      ],
      answer: 2,
      explanation:
        "profile 与代码强绑定，改版后要重新生成；debug 构建的额外检查与未优化代码会让数字差出数倍。",
    },
  ],

  "compose-interop": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "AndroidView 中 factory 与 update 的职责，哪项正确？",
      options: [
        "factory 每次重组都执行，update 只执行一次",
        "factory 只在首次组合创建 View，update 在每次成功重组后对同一实例执行；在 update 里创建对象或注册监听会随重组累积",
        "update 负责创建 View，factory 负责销毁",
        "onRelease 在每次重组时调用，用于刷新状态",
      ],
      answer: 1,
      explanation:
        "把创建放在 factory、把同步放在 update，才能避免重复分配与监听泄漏；onReset 负责池化复用前的清理。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "ComposeView 放进 Fragment 的布局却不设置 ViewCompositionStrategy，后果是？",
      options: [
        "编译期报错，必须显式指定策略",
        "ComposeView 无法在 XML 布局中使用",
        "只影响首帧渲染速度，不影响生命周期",
        "组合可能活过 Fragment 的视图生命周期，协程与订阅在页面销毁后继续运行",
      ],
      answer: 3,
      explanation:
        "策略决定组合何时销毁；Fragment 场景常用跟随 ViewTreeLifecycle 的策略来避免组合泄漏。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "在 LazyColumn 的每个 item 里放 AndroidView，成本主要来自哪里？",
      options: [
        "每个 AndroidView 都是一次真实的 View 测量与跨体系桥接，列表复用还会放大 update 与状态清理成本",
        "只是多一个函数调用，成本可以忽略",
        "只影响内存，不影响帧时间",
        "AndroidView 会自动把多个 item 合并成一个 View",
      ],
      answer: 0,
      explanation:
        "边界成本是结构性的：节点越多、复用越频繁，测量与状态同步的账越贵，应减少边界而不是微调边界。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "用 Canvas 自绘的进度环，读屏用户完全感知不到，正确补法是？",
      options: [
        "在 Canvas 上设置 contentDescription 属性，Canvas 会自动生成语义节点",
        "把进度值写进日志，读屏会朗读日志",
        "给绘制容器加 semantics，必要时用 clearAndSetSemantics 提供描述、角色与进度状态",
        "在读屏设置里忽略自绘内容",
      ],
      answer: 2,
      explanation:
        "绘制指令不会产生语义节点；自绘控件必须手动暴露一个控件的语义与当前状态。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "排查 Compose 页面里嵌入的 View 点击无效且读屏读不全，最有效的工具组合是？",
      options: [
        "只看 Logcat 里的 Exception",
        "用 APK 分析器统计方法数",
        "关闭硬件加速后重测",
        "用 Layout Inspector 同时看 View 树、布局边界与语义树，再用 Perfetto 看跨体系 measure/layout 调用",
      ],
      answer: 3,
      explanation:
        "点击无效常是语义节点缺失或触摸目标被遮挡；读屏问题看语义树，成本问题看跨体系测量栈。",
    },
  ],

  "compose-multiplatform": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Compose Multiplatform 中哪些层是真正共享的？",
      options: [
        "所有平台共用 Android 的 RenderNode 渲染管线",
        "只有业务逻辑共享，UI 在每个平台各写一套",
        "runtime、foundation、material3 与 ui 的布局、绘制、手势、动画共享，平台提供窗口、输入、渲染表面与部分文本输入细节",
        "iOS 复用 UIKit 的布局系统，因此测量结果与 Android 完全一致",
      ],
      answer: 2,
      explanation:
        "共享的是与平台无关的 UI 层，替换的是入口、渲染后端与平台能力；文本与滚动手感差异正来自后者。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "compose-resources 的 Res 相比 Android 的 R，关键差异是？",
      options: [
        "Res 在运行期通过反射查找资源，因此更灵活",
        "Res 访问器在编译期生成、跨平台同名，拼错资源名直接编译失败；资源仍按平台打包",
        "Res 只能访问字符串，不能访问图片与字体",
        "Res 会把所有资源内联进 Kotlin 代码，因此没有资源表",
      ],
      answer: 1,
      explanation:
        "编译期生成换来类型安全，代价是资源仍需按平台打包并按限定符组织。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "expect/actual 的边界设计，哪项是健康的？",
      options: [
        "在 expect 函数里实现整段业务逻辑，actual 只做转发",
        "在 commonMain 直接引用 android.*，用 expect 掩盖耦合",
        "用 actual 返回平台 View，让 common 层直接操作",
        "expect 只声明最小的平台能力接口，actual 在平台层实现，且不把平台类型泄漏回 common",
      ],
      answer: 3,
      explanation:
        "边界越窄越好维护；平台类型一旦回流 common，测试与多端编译都会被迫依赖具体平台。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "iOS 上使用 UIKitView 的约束，哪项正确？",
      options: [
        "Compose 渲染在 Metal 承载的 Skia 画布上，UIKitView 是原生嵌入点，UIView 的创建与更新必须在主线程",
        "UIKitView 的 factory 可以在任意线程创建 UIView，Compose 会负责加锁",
        "UIKitView 会把 UIKit 视图转换成 Compose 节点，因此没有测量成本",
        "iOS 上不能嵌入任何原生控件，只能全部用 Compose 绘制",
      ],
      answer: 0,
      explanation:
        "平台约束来自 UIKit 的主线程要求，而不是 Kotlin/Native 的内存模型；跨线程更新会随机崩溃。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "关于 CMP 在 iOS 上的生命周期与状态恢复，哪项正确？",
      options: [
        "组合会随应用进入后台自动暂停，协程被取消",
        "组合不会因切后台自动暂停，需要监听 UIApplication 通知并把状态桥接到 Lifecycle；进程级恢复也与 Android 的 SavedState 不等价",
        "rememberSaveable 在 iOS 上等价于 Android 的进程死亡恢复",
        "iOS 上无法使用 ViewModel，只能全部用 remember",
      ],
      answer: 1,
      explanation:
        "前后台语义要显式补，保存能力也要按平台重新评估；照搬 Android 的心智模型会得到错误预期。",
    },
  ],

  "compose-animation": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "animateFloatAsState 的内部机制，哪项正确？",
      options: [
        "它返回一个可变 float，由调用方在每帧手动赋值",
        "内部 remember 一个 Animatable，用 LaunchedEffect 观察目标值并 animateTo，返回 asState；读取位置决定每帧失效组合还是绘制",
        "它直接操作 RenderNode，不经过 State",
        "它每次重组都重建 Animatable，因此动画总是从头播放",
      ],
      answer: 1,
      explanation:
        "目标值驱动是它的模型：只有目标变化才启动动画，首次组合直接落在初始值。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "AnimatedVisibility 的退出动画经常没播就消失，根因通常是？",
      options: [
        "enter/exit 没有成对声明，或父层在 visible 变 false 的同一帧把子树移出组合，exit 被跳过",
        "AnimatedVisibility 本身不支持退出动画",
        "visible 必须是 State 才能播放退出",
        "退出动画只在首次组合时播放",
      ],
      answer: 0,
      explanation:
        "退出依赖内容在组合里多留几帧；需要精确控制时用 MutableTransitionState 观察 isIdle 再移除。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "快速连续改变目标值时，关于可中断性的描述哪项正确？",
      options: [
        "tween 会保留当前速度，spring 不保留",
        "所有规格都会先回到起点再重新开始",
        "spring 基于当前值与当前速度重新定向，tween 从当前值按固定时长重新计时且不保留速度；需要惯性时用 Animatable 显式传入速度",
        "可中断性只取决于 duration 的长短",
      ],
      answer: 2,
      explanation:
        "速度是否延续决定了快速连续操作的手感；默认 spring 的效果来自阻尼与刚度，不是固定时长。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "自定义拖拽手势时，awaitEachGesture 解决了什么问题？",
      options: [
        "它自动处理多点触控的旋转",
        "它替代 pointerInput，不需要再声明 Modifier",
        "它会把所有事件自动标记为已消费，避免与嵌套滚动冲突",
        "它保证一次手势从 down 到 up/cancel 被完整处理，不因重组中途重启；touch slop、速度与事件消费仍需自己处理",
      ],
      answer: 3,
      explanation:
        "完整手势的所有权是自定义拖拽的前提；消费与嵌套滚动的协调仍要显式判断。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "一个旋转动画每帧都让整块卡片重组，最有效的修复是？",
      code: "Icon(\n    imageVector = icon,\n    contentDescription = null,\n    modifier = Modifier.graphicsLayer { rotationZ = angle },\n)",
      options: [
        "把 rotationZ 的读取移进 graphicsLayer 的 lambda，让每帧只失效绘制",
        "缩短动画时长",
        "用 remember 缓存 rotation 值",
        "把动画改成 infiniteRepeatable",
      ],
      answer: 0,
      explanation:
        "延迟读取把每帧成本从重组降为一次属性写入；缩短时长只是减少帧数，没有改变每帧的失效范围。",
    },
  ],

  "compose-testing": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Compose 测试里 onNodeWithText 找不到子节点文本，最可能的原因是？",
      options: [
        "文本没有被翻译，测试环境缺少语言资源",
        "必须改用 View 树查找，语义树不支持文本",
        "testTag 会覆盖 text，导致文本消失",
        "默认使用合并语义树，clickable 父节点把子文本合并了；要查被合并前的子节点需 useUnmergedTree = true",
      ],
      answer: 3,
      explanation:
        "测试与读屏消费同一棵语义树；先确认节点在合并树里的位置，再怀疑功能。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "createComposeRule 与 createAndroidComposeRule 的选择标准是？",
      options: [
        "前者更快，任何场景都应优先使用",
        "后者提供真实宿主 Activity，需要 Intent、权限、Hilt 注入或与 Espresso 互操作时使用；前者适合纯 Compose 内容",
        "两者完全等价，只是命名不同",
        "createAndroidComposeRule 只能测 View 体系，不能测 Compose",
      ],
      answer: 1,
      explanation:
        "差别在宿主与额外依赖；需要 Activity 级能力时，纯 Compose 的 rule 无法替代。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "关于 waitForIdle 的空闲判定，哪项正确？",
      options: [
        "它会等待所有协程与网络请求结束",
        "它固定等待一秒后返回",
        "它等待待重组、待测量布局、待绘制清空且 IdlingResource 空闲，不识别网络、数据库与手写 sleep",
        "它只在 debug 构建生效",
      ],
      answer: 2,
      explanation:
        "空闲是框架可判定的状态；外部异步要包成 IdlingResource 或用可观察状态作为等待条件。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "关闭 autoAdvance 后推进 mainClock，为什么仍等不到某个延迟后的状态？",
      code: "composeRule.mainClock.autoAdvance = false\ncomposeRule.mainClock.advanceTimeBy(500)",
      options: [
        "mainClock 推进的是帧时钟，与协程 delay 的时间源不同；delay 需要 TestDispatcher 的虚拟时间或真实等待条件",
        "mainClock 只能推进动画，不能推进任何协程",
        "关闭 autoAdvance 会让组合停止工作",
        "必须调用 Thread.sleep 才能让协程继续",
      ],
      answer: 0,
      explanation:
        "帧时钟与协程调度器是两套时间；混用会让用例在本地通过、在 CI 上随机失败。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "关于测试分层，哪项正确？",
      options: [
        "截图测试能验证业务逻辑，因此可以替代 ViewModel 单测",
        "Hilt 测试不需要自定义 Runner，默认就会替换绑定",
        "ViewModel 测试应直接使用 Dispatchers.Main，无需 TestDispatcher",
        "截图守布局回归，Hilt 替换绑定隔离依赖，ViewModel 测试覆盖状态迁移，三者职责不同不能互相替代",
      ],
      answer: 3,
      explanation:
        "测试要按成本与职责分层；任何一层都无法覆盖另外两层的失败模式。",
    },
  ],

  "compose-accessibility": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Compose 的无障碍语义树与布局树是什么关系？",
      options: [
        "语义树是与布局树并行的第二棵树，由 semantics 汇总并桥接为 AccessibilityNodeInfo，读屏、Switch Access 与测试都消费它",
        "语义树就是布局树，节点一一对应",
        "语义树只在开启 TalkBack 时才构建",
        "语义树由 View 树自动生成，Compose 不参与",
      ],
      answer: 0,
      explanation:
        "布局树回答画在哪，语义树回答是什么、能否操作、当前什么状态；两者结构不要求一致。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "clearAndSetSemantics 与 mergeDescendants 的差别是？",
      options: [
        "两者完全等价，只是参数名不同",
        "mergeDescendants 会删除子节点的全部语义数据",
        "clearAndSetSemantics 清空后代语义再写入新的，适合把自绘控件表达成一个整体；mergeDescendants 只是把子语义合并到父节点",
        "clearAndSetSemantics 只能用于纯文本节点",
      ],
      answer: 2,
      explanation:
        "选择标准是用户心里这里是一个控件还是多个；合并不会让子节点消失，清空则是替换。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "一个按钮已有可见文字「删除」，无障碍处理哪项正确？",
      options: [
        "再加 contentDescription 等于「删除」，确保读屏一定读到",
        "不要再写 contentDescription，避免重复朗读或文案不一致；图标按钮才需要，装饰性图片显式传 null",
        "把文字颜色调深即可，无需额外语义",
        "用 testTag 代替 contentDescription 供读屏使用",
      ],
      answer: 1,
      explanation:
        "可见文本已经提供了朗读内容；testTag 只服务测试，不进入无障碍契约。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "浮动关闭按钮在读屏里顺序混乱，正确修法是？",
      options: [
        "用 traversalIndex 直接改成 0，不必管布局结构",
        "调换绘制顺序即可改变读屏顺序",
        "关闭读屏的遍历顺序设置",
        "先用 isTraversalGroup 划定语义组，再用 traversalIndex 修正组内顺序；若视觉层级本身混乱，应先改布局",
      ],
      answer: 3,
      explanation:
        "索引只是修正手段；视觉顺序与朗读顺序分叉会让用户更困惑。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "为什么自动无障碍检查不能替代 TalkBack 手测？",
      options: [
        "自动检查只能检测崩溃",
        "ATF/AccessibilityChecks 抓的是通用规则，无法判断语义顺序、状态播报与任务能否完成，必须手测补齐",
        "手测只用于检查性能",
        "自动检查在 Compose 上完全不可用",
      ],
      answer: 1,
      explanation:
        "规则检查适合做门禁，真实任务走查才回答不看屏幕能不能完成这个完成标准。",
    },
  ],

  "compose-adaptive": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于 WindowSizeClass，哪项正确？",
      code: "val info = currentWindowAdaptiveInfo()\nval width = info.windowSizeClass.windowWidthSizeClass",
      options: [
        "它按设备物理尺寸分类，手机永远是 compact",
        "它由屏幕密度决定，与窗口大小无关",
        "它按窗口可用宽高分类，分屏、自由窗口与折叠姿态变化都会改变断点",
        "它只有 expanded 一档，其余都是兼容值",
      ],
      answer: 2,
      explanation:
        "断点描述的是窗口而不是设备；同一台设备在不同多窗口状态下会落到不同档位。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "在每个叶子 composable 里读 LocalConfiguration 或套 BoxWithConstraints 判断断点，问题是什么？",
      options: [
        "没有任何问题，Compose 会自动去重",
        "会导致编译失败，LocalConfiguration 只能在 Activity 中读取",
        "只影响深色模式的判断",
        "判断分散且可能不一致，BoxWithConstraints 还会引入额外子组合与测量开销；应在根层算一次再向下传",
      ],
      answer: 3,
      explanation:
        "断点是全局决策，叶子各算一次既浪费又容易在窗口变化时短暂不一致。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "ListDetailPaneScaffold 中，选中项应该放在哪里？",
      options: [
        "提升到 ViewModel 或导航器可保存的状态，让列表与详情共享同一数据源，配置变化后不分叉",
        "放在列表窗格的 remember 中，详情窗格通过回调读取",
        "放在 Activity 的静态字段，保证全局唯一",
        "每个窗格各存一份，渲染时取第一个",
      ],
      answer: 0,
      explanation:
        "窗格可能在不同时间被组合与销毁，各自 remember 会在配置变化后出现列表高亮 A、详情显示 B。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "手机用底部栏、平板用侧边栏时，哪项必须保持不变？",
      options: [
        "每个断点各建一个 NavController，保证各自的栈独立",
        "NavHost 与回退栈挂在同一个 NavController 上，只切换导航外观",
        "平板必须禁用系统返回键",
        "断点变化时要重建 Activity",
      ],
      answer: 1,
      explanation:
        "外观可以随断点变，历史只能有一份；否则旋转或多窗口切换就会丢栈或出现两套历史。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "折叠屏适配中，occlusionType 为 FULL 意味着什么？",
      options: [
        "应用处于全屏模式",
        "折叠屏完全展开",
        "铰链区域物理遮挡内容，不能把可交互控件放在那里",
        "只有水平折叠才可能出现",
      ],
      answer: 2,
      explanation:
        "FULL occlusion 表示那块区域用户根本看不到；布局要绕开，而不是把控件藏到铰链下。",
    },
  ],
};
