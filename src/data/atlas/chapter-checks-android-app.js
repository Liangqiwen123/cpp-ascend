// Native Atlas · Android 应用与架构 · 章节自测
// 每个专题 5 道检查题，按 keyPoint 0..4 一一对应；chapter 为该知识点所在 h 标题的 0 基下标。
// 题目聚焦机制、行为、失败模式与取舍，不考 API 名称拼写。

export const ANDROID_APP_CHAPTER_CHECKS = {
  "android-lifecycle": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "应用已经走完 onStop，进程随后被 LMK 回收且没有任何回调。对其机制的准确描述是？",
      options: [
        "onStop 之后进程 adj 固定为 0，只有系统内存彻底耗尽才会被杀",
        "进程优先级由 AMS 按 adj 计算，cached 进程在内存压力下可被直接杀死，杀前不给应用回调",
        "onStop 之后进程进入 empty 状态，adj 变为负值所以最先被回收",
        "LMK 只在 onTrimMemory 返回之后才行动，未返回则不会杀进程",
      ],
      answer: 1,
      explanation:
        "adj 由系统按进程承载的组件与可见性计算；cached 只是「可杀」而非「不会杀」，所以必须留下的数据要早于 onStop 落盘。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "用户填到一半的表单需要在进程被系统回收后恢复。最可靠的承载方式是？",
      options: [
        "放在 ViewModel 的普通字段里，配置变更后仍然存在",
        "存进 Application 级单例，进程重建后会自动恢复",
        "放进 SavedStateHandle 或 onSaveInstanceState 的 Bundle，由系统在重建时回投",
        "用 remember 缓存，重组后仍然保留",
      ],
      answer: 2,
      explanation:
        "ViewModel、单例与 remember 都随进程消失；Bundle 由 system_server 的 ActivityRecord 持有，能跨进程死亡，但只适合小数据。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "Fragment 中把 Flow 收集写在 fragment.lifecycleScope 而不是 viewLifecycleOwner.lifecycleScope，会发生什么？",
      code: "override fun onViewCreated(view: View, savedInstanceState: Bundle?) {\n    // 错误：作用域是 Fragment 而不是 View\n    lifecycleScope.launch {\n        vm.uiState.collect { binding.title.text = it.title }\n    }\n}",
      options: [
        "onDestroyView 时收集自动取消，没有区别",
        "Fragment 会因此阻止 View 被销毁，不会出问题",
        "lifecycleScope 会检测到 View 分离并抛出异常",
        "View 销毁后收集仍在运行，继续访问已分离的 binding，造成泄漏或空指针",
      ],
      answer: 3,
      explanation:
        "Fragment 实例可能比 View 活得久；只有 viewLifecycleOwner 会在 onDestroyView 时取消收集并断开 View 引用。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "任务栈为 A→B→C，A 的 launchMode 是 singleTask。从通知再次启动 A，结果是什么？",
      options: [
        "系统找到 A 的实例，clear top 销毁 B、C，复用 A 并回调 onNewIntent",
        "新建一个 A 实例压在 C 之上，旧栈保持不变",
        "只把 A 移到栈顶，B、C 保留并回调 onNewIntent",
        "抛出 IllegalStateException，因为任务栈中已经存在该 Activity",
      ],
      answer: 0,
      explanation:
        "singleTask 会在 taskAffinity 对应的任务栈中查找实例，命中后 clear top 复用；只移栈顶不销毁是 REORDER_TO_FRONT 的语义。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "在 NavHost 中从 A 导航到 B，再 popBackStack 回到 A。A 的 ViewModel 生命周期如何变化？",
      options: [
        "B 入栈时 A 的 ViewModel 被销毁，返回时重新创建",
        "A 与 Activity 共用 ViewModelStore，pop 后立即 onCleared",
        "A 的 entry 仍在返回栈中，ViewModel 保持存活；只有该 entry 出栈才 onCleared",
        "只有发生配置变更时 ViewModel 才会被销毁",
      ],
      answer: 2,
      explanation:
        "每个 NavBackStackEntry 拥有独立的 ViewModelStore，作用域是 destination；B 出栈只清理 B 的 entry。",
    },
  ],

  "view-system": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "父容器测得 EXACTLY 100px，子 View 的 layout_width 是 wrap_content。getChildMeasureSpec 下发给子 View 的 MeasureSpec 是什么？",
      options: [
        "AT_MOST 100",
        "EXACTLY 100",
        "UNSPECIFIED 100",
        "AT_MOST 父容器的最大宽度，与 100 无关",
      ],
      answer: 0,
      explanation:
        "父为 EXACTLY 且子为 wrap_content 时，子得到 AT_MOST(parentSize)；EXACTLY 只会给 match_parent 或固定尺寸。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "只修改背景颜色（不影响尺寸）却调用了 requestLayout，与调用 invalidate 相比多做了什么？",
      options: [
        "两者完全等价，只是命名不同",
        "requestLayout 立即同步执行 measure，阻塞当前帧",
        "requestLayout 只标脏当前 View，不会向上传播",
        "打上 FORCE_LAYOUT 并向上合并到 ViewRootImpl，下一帧多跑一次 measure 与 layout",
      ],
      answer: 3,
      explanation:
        "requestLayout 进入 traversal 的测量布局阶段；invalidate 只标脏绘制区域，不会重新测量。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "子 View 消费了 ACTION_DOWN，父容器在后续 ACTION_MOVE 中决定接管手势。正确机制是？",
      options: [
        "父容器重新向子 View 分发一次 DOWN",
        "子 View 必须重新收到 DOWN 才能被拦截",
        "父容器在 onInterceptTouchEvent 返回 true，系统给子 View 发 ACTION_CANCEL 后由父接管",
        "父容器调用 requestDisallowInterceptTouchEvent 强制接管",
      ],
      answer: 2,
      explanation:
        "DOWN 时已建立 mFirstTouchTarget；父在 MOVE 拦截会给子发 CANCEL，之后的事件直接交给父容器。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "在 onCreate 里 setContentView 之后立刻读取 decorView.getWidth() 得到 0，原因是？",
      options: [
        "布局 XML 还没有被 inflate",
        "DecorView 尚未 attach 到 WindowManager，ViewRootImpl 还没执行第一次 traversal",
        "getWidth 返回的是 content 容器宽度，不包含 DecorView",
        "必须在 onStart 之后才能调用 setContentView",
      ],
      answer: 1,
      explanation:
        "setContentView 只把布局挂到 contentParent；真正 addView 与 attach 发生在 handleResumeActivity，遍历之后才有尺寸。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "RecyclerView 中 mCachedViews 命中与 RecycledViewPool 命中的关键差别是？",
      options: [
        "两者都需要重新 bind，只是执行线程不同",
        "Pool 命中不需要 bind，mCachedViews 命中必须 bind",
        "mCachedViews 只缓存 View，不缓存 ViewHolder",
        "mCachedViews 按 position 命中且不需要重新 bind，Pool 命中必须重新 bind",
      ],
      answer: 3,
      explanation:
        "mCachedViews 保存刚离屏的 ViewHolder，position 一致即原样复用；Pool 按 viewType 存放，取出后必须重新绑定数据。",
    },
  ],

  "recyclerview-performance": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "调用 notifyItemChanged(position) 后，布局阶段对未变化条目的复用走哪层缓存，是否需要重新 bind？",
      options: [
        "RecycledViewPool，需要重新 bind",
        "mCachedViews，需要重新 bind",
        "mAttachedScrap，不需要重新 bind",
        "ViewCacheExtension，必须重新 bind",
      ],
      answer: 2,
      explanation:
        "scrap 缓存布局期间临时 detach 的 ViewHolder 并按 position 复用；只有进入 Pool 的 ViewHolder 才需要重新绑定。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把 mCachedViews 的容量从默认的 2 调大，最直接的影响是？",
      options: [
        "滑回刚看过的条目时更多命中、减少重新 bind，代价是持有更多 View 与数据引用",
        "减少 ViewHolder 的创建次数，内存占用不变",
        "提高 GapWorker 的预取速度，减少首帧 bind",
        "让 RecyclerView 支持更多 viewType",
      ],
      answer: 0,
      explanation:
        "mCachedViews 按 position 缓存离屏 ViewHolder，容量换命中率；它持有整棵 View，过大反而增加内存压力。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "关于 GapWorker 预取，哪项描述是准确的？",
      options: [
        "它把 bind 移到后台线程，能消除 bind 中的磁盘 IO",
        "它提前创建 ViewHolder 并跳过 bind",
        "它在 RenderThread 上预解码图片",
        "它在主线程处理滚动事件时提前 bind 即将进入屏幕的条目，bind 里的重活仍会卡主线程",
      ],
      answer: 3,
      explanation:
        "预取只是把 bind 分摊到前几帧，执行线程仍是主线程；IO、解码等必须移出 bind 或改为异步。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "对 5000 条数据在主线程调用 DiffUtil.calculateDiff，主要风险是什么？",
      code: "// 先复制成不可变快照，再在后台计算\nval before = items.toList()\nval after = incoming.toList()\nval diff = withContext(Dispatchers.Default) {\n    DiffUtil.calculateDiff(Callback(before, after))\n}\nwithContext(Dispatchers.Main) {\n    diff.dispatchUpdatesTo(adapter)\n    items = after\n}",
      options: [
        "结果一定错误，因为 DiffUtil 不是线程安全的",
        "计算量随差异增长，最坏接近 O(N²)，阻塞主线程导致掉帧甚至 ANR",
        "会退化成 notifyDataSetChanged，丢失所有动画",
        "只能比较同一个 List 引用，否则直接抛异常",
      ],
      answer: 1,
      explanation:
        "DiffUtil 是 Myers 差分，成本与差异量相关；应放后台线程计算并传入不可变快照，避免计算期间被修改。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "在垂直 RecyclerView 的每个 item 里再放一个垂直 RecyclerView，核心问题是什么？",
      options: [
        "会编译失败，RecyclerView 不允许嵌套",
        "只影响 item 动画，不影响性能",
        "内层高度测量不确定、两层回收池互相干扰，外层复用与滚动位置都会受损",
        "内层一定无法滚动，因为嵌套滑动被系统禁用",
      ],
      answer: 2,
      explanation:
        "内层 wrap_content 需要一次测量全部条目，外层回收失效并产生滑动冲突；应合并为多 viewType 或使用 ConcatAdapter。",
    },
  ],

  "compose-state": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "屏幕级 composable 直接读取 scrollState.value，列表滚动时会发生什么？",
      options: [
        "只有显示滚动数值的 Text 会重组",
        "不会重组，只有 layout 阶段变化",
        "只在首次读取时重组一次",
        "读取发生在屏幕级作用域，整个屏幕级 composable 被标脏并重组",
      ],
      answer: 3,
      explanation:
        "快照系统按读取位置登记观察者，写入会把该 scope 标脏；把读取下沉到叶子才能缩小重组范围。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "remember 与 rememberSaveable 的存活边界，哪项正确？",
      options: [
        "remember 只跨重组；rememberSaveable 通过 SavedStateRegistry 的 Bundle 跨配置变更与进程死亡",
        "两者都跨配置变更，只是 rememberSaveable 序列化更快",
        "remember 能跨进程死亡，rememberSaveable 只跨重组",
        "两者都只跨重组，没有实质区别",
      ],
      answer: 0,
      explanation:
        "remember 的值存在 SlotTable 中，随组合销毁；rememberSaveable 写入 Bundle，受可序列化与大小限制。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "为什么不能在 composable 函数体里直接发起网络请求？",
      options: [
        "编译器禁止在普通函数中调用 suspend 函数，无法通过编译",
        "网络请求一定运行在后台线程，UI 不会更新",
        "组合可能被频繁重启或取消，函数体的副作用会重复执行，且发生在快照应用之前",
        "Compose 会自动缓存函数体结果，请求只会执行一次",
      ],
      answer: 2,
      explanation:
        "组合应是纯函数；副作用放在 LaunchedEffect 或 DisposableEffect 中，由 key 与生命周期控制执行与取消。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Kotlin 2.0 的 strong skipping 下，传入一个不稳定可变对象并原地修改其内容（引用不变），UI 会怎样？",
      options: [
        "仍会重组，因为编译器会深比较对象内容",
        "可能不重组，因为不稳定参数按引用相等比较，引用未变即视为未变化",
        "编译失败，strong skipping 禁止可变参数",
        "每次组合都会重组，strong skipping 只影响 lambda",
      ],
      answer: 1,
      explanation:
        "strong skipping 用引用相等判断不稳定参数，原地修改不会触发重组；应使用不可变数据或创建新实例。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "用 animateFloatAsState 每帧写 offset state，与用 Modifier.graphicsLayer 的 lambda 读取动画值相比，差别在哪？",
      code: "// A：每帧写 state\nval x by animateFloatAsState(target)\nBox(Modifier.offset(x.dp))\n\n// B：绘制阶段读取\nBox(Modifier.graphicsLayer { translationX = anim.value })",
      options: [
        "A 每帧触发重组与快照通知；B 在绘制阶段读取，跳过重组与布局",
        "A 只触发绘制；B 每帧触发重组",
        "两者完全相同，只是 API 风格不同",
        "B 需要主线程 IO，性能更差",
      ],
      answer: 0,
      explanation:
        "graphicsLayer 的 lambda 在绘制阶段执行，适合高频动画；逐帧写 state 的成本主要在重组与快照通知。",
    },
  ],

  "architecture-mvvm-mvi": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "用 data class(isLoading, data, error) 表达页面状态，主要问题是什么？",
      options: [
        "无法被 Compose 观察，UI 不会刷新",
        "多个互斥标志可以同时成立，产生大量非法组合，UI 被迫写防御分支",
        "不能序列化进 Bundle",
        "每次 copy 都会触发整棵树重组",
      ],
      answer: 1,
      explanation:
        "互斥状态用 sealed interface 让 when 穷尽；n 个布尔字段有 2^n 种组合，其中多数在业务上非法。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把「跳转详情页」这类一次性事件放进 StateFlow<UiState>，会有什么后果？",
      options: [
        "新订阅者会收到当前值，旋转或重新收集时重放，导致重复导航",
        "StateFlow 会自动去重，事件只会执行一次",
        "事件类型无法放入 StateFlow，编译失败",
        "StateFlow 会自动把它转成 Channel",
      ],
      answer: 0,
      explanation:
        "StateFlow 始终持有当前值并向新订阅者重放；一次性事件应用 Channel、replay=0 的 SharedFlow，或带消费确认的状态。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "一个只把 Repository 方法原样转发的 UseCase，主要代价是什么？",
      options: [
        "破坏依赖倒置，让 domain 依赖 data",
        "无法被单元测试",
        "增加一层没有业务价值的间接与导航成本，阅读和维护变差",
        "强制调用方使用协程",
      ],
      answer: 2,
      explanation:
        "UseCase 的边界应是一个用户意图，可组合仓库、做校验或注入时间源；纯透传直接依赖 Repository 更诚实。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "把单一 UiState 拆成多个独立 StateFlow 的主要风险是什么？",
      options: [
        "重组范围一定变大",
        "无法使用 stateIn",
        "每个 flow 都需要独立线程",
        "跨字段更新不是原子的，收集方可能看到一帧不一致的中间态",
      ],
      answer: 3,
      explanation:
        "多个 flow 各自发射，组合时缺少一致性快照；按屏幕区块拆成少量状态可兼顾一致性与重组范围。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "ViewModel 持有 NavController 并直接调用 navigate，主要问题是什么？",
      options: [
        "会导致编译期循环依赖",
        "表现层失去返回栈控制权，ViewModel 依赖 Android 框架，难以纯 JVM 测试且易泄漏",
        "NavController 只能在主线程创建",
        "会让 SavedStateHandle 失效",
      ],
      answer: 1,
      explanation:
        "导航应由状态或一次性事件表达，由 UI 执行；ViewModel 持有 NavController 会把框架与生命周期耦合进来。",
    },
  ],

  "coroutines-flow": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "viewModelScope 中启动的协程又 launch 了子协程，取消 viewModelScope 时会发生什么？",
      options: [
        "只取消直接子协程，孙协程继续运行",
        "子协程自动转入 GlobalScope 继续执行",
        "取消沿 Job 树递归传播到所有后代，并等待它们完成清理",
        "只有调用 join 之后才会取消",
      ],
      answer: 2,
      explanation:
        "结构化并发形成父子 Job 树，取消向下递归；父在 Completing 状态等待子协程结束。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "协程里捕获 Exception 后只记录日志、不重新抛出，会破坏什么？",
      code: "viewModelScope.launch {\n    try {\n        repository.sync()\n    } catch (e: Exception) {\n        log(e) // 没有重新抛出\n    }\n}",
      options: [
        "没有影响，协程会正常结束",
        "吞掉 CancellationException，取消信号无法完成，结构化并发失效",
        "编译错误，CancellationException 不是 Exception 的子类",
        "只影响 async，不影响 launch",
      ],
      answer: 1,
      explanation:
        "CancellationException 是取消控制流而非业务失败；捕获后必须重新抛出，或只捕获明确的业务异常。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "Dispatchers.Main.immediate 相对 Dispatchers.Main 的优化点是什么？",
      options: [
        "使用独立线程池，避免阻塞主线程",
        "把协程切换到后台线程执行",
        "保证协程在主线程消息队列末尾执行",
        "已在主线程时直接执行，省去一次 Handler 投递与排队",
      ],
      answer: 3,
      explanation:
        "immediate 先检查当前线程，已在主线程则内联执行；否则仍投递到主线程队列。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "在 flow builder 之后调用 flowOn(Dispatchers.IO) 再 collect，collect 会在哪个线程执行？",
      options: [
        "调用 collect 的上下文，flowOn 只改变上游的上下文",
        "IO 线程，flowOn 作用于整条链",
        "主线程，flowOn 对 collect 无效但会强制切主",
        "由 Flow 内部随机选择",
      ],
      answer: 0,
      explanation:
        "上下文只向上游传播；要让收集在后台需在 collect 外层 withContext，但 UI 收集通常应留在主线程。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "stateIn 使用 WhileSubscribed(0) 时，屏幕旋转会造成什么？",
      options: [
        "上游永不停止，持续消耗资源",
        "抛出 IllegalStateException",
        "订阅者瞬间归零，上游被取消，旋转后重新订阅触发新的请求与闪烁",
        "只影响 SharedFlow，不影响 StateFlow",
      ],
      answer: 2,
      explanation:
        "给 5 秒左右的宽限期可覆盖旋转与短暂切后台；0 会让每次配置变更都重启上游。",
    },
  ],

  "jetpack-data": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "进程死亡后重建页面，ViewModel 与 SavedStateHandle 的行为分别是什么？",
      options: [
        "ViewModel 重建为空，SavedStateHandle 从系统保存的 Bundle 中恢复",
        "两者都完整保留",
        "ViewModel 保留，SavedStateHandle 丢失",
        "两者都丢失，只能重新读数据库",
      ],
      answer: 0,
      explanation:
        "ViewModelStore 随进程消失；SavedStateHandle 底层是 SavedStateRegistry 与 Bundle，由系统在重建时回投。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Room 中一个只观察 users 表的 Flow 查询，在向无关的 orders 表写入后会不会重新发射？",
      options: [
        "会，Room 按行级追踪，任何写入都会通知",
        "不会，只有调用 notifyDataSetChanged 才会刷新",
        "只在同一线程写入时才会刷新",
        "不会，失效通知以表为粒度，只有查询涉及的表被写才重新执行",
      ],
      answer: 3,
      explanation:
        "InvalidationTracker 以表为粒度匹配活跃查询；orders 的写入不会触发 users 查询，但 users 表的任何写入都会触发。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "同一个 DataStore 文件被创建了两个实例，会发生什么？",
      options: [
        "两个实例共享内存缓存，读写正常",
        "抛 IllegalStateException，同一文件只允许一个活跃实例，应通过顶层属性或 Hilt 单例提供",
        "第二个实例自动降级为只读",
        "数据会静默丢失，但不会报错",
      ],
      answer: 1,
      explanation:
        "DataStore 用文件锁保证单实例；重复创建会在初始化时失败，这是约束而不是建议。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "业务需要每 5 分钟同步一次，用 PeriodicWorkRequest 实现会怎样？",
      options: [
        "可以，把间隔设为 5 分钟即可",
        "会抛 IllegalArgumentException，无法创建",
        "最小周期是 15 分钟，设置更短会被提升到 15 分钟，实际触发还受 Doze 与厂商策略影响",
        "会自动退化成一次性任务",
      ],
      answer: 2,
      explanation:
        "PeriodicWork 最小间隔 15 分钟且不保证准时；分钟级定时应使用 AlarmManager 或前台服务。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "把 PagingData 存进 StateFlow 并被多个收集者重复收集，会发生什么？",
      code: "// 每次收集都得到独立的 PagingData\nval items = repository.pagingFlow().cachedIn(viewModelScope)\n\n// UI 层\nval lazyItems = items.collectAsLazyPagingItems()",
      options: [
        "PagingData 是消耗型流，第二次收集会抛异常或得到空状态，应为每次收集提供独立实例",
        "StateFlow 会自动复制 PagingData，多次收集都正常",
        "只会重复加载第一页，不影响后续分页",
        "PagingData 只能放在 SharedFlow 中，StateFlow 无法编译",
      ],
      answer: 0,
      explanation:
        "应暴露 Flow<PagingData<T>>，在 UI 层用 collectAsLazyPagingItems，需要共享时用 cachedIn。",
    },
  ],

  "android-performance-anr": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "用 debug 包测得的冷启动时间作为优化基线，主要问题是什么？",
      options: [
        "debug 包启动更快，会低估真实问题",
        "debug 包无法测量启动耗时",
        "debug 关闭 R8、开启调试校验且编译策略不同，数据可能差一倍，不能作为基线",
        "只影响帧率，不影响启动",
      ],
      answer: 2,
      explanation:
        "启动测量必须用 release 构建并固定口径（冷/温/热、首帧还是完全可交互），否则优化没有可比性。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Baseline Profile 的作用机制是什么？",
      options: [
        "把关键路径方法在 dexopt 时提前 AOT 编译，减少首次启动的解释执行",
        "在运行时把热点方法编译成机器码并写入磁盘缓存",
        "压缩 APK 体积，间接缩短安装时间",
        "替代 R8 完成代码混淆与裁剪",
      ],
      answer: 0,
      explanation:
        "BaselineProfileRule 生成 profile 文件，profileinstaller 写入后由 dexopt 使用；Play 还会下发 cloud profile。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "前台服务发生 ANR 的超时阈值是多少？",
      options: ["5 秒", "10 秒", "200 秒", "20 秒"],
      answer: 3,
      explanation:
        "输入事件 5 秒、前台广播 10 秒、前台服务 20 秒、后台服务 200 秒；判定发生在 system_server。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "traces 显示主线程栈空闲，但应用发生了 ANR。最可能的原因是什么？",
      options: [
        "主线程正在等一把应用内的锁",
        "Binder 对端阻塞或 InputDispatcher 未能送达事件，应用栈里看不到根因",
        "GC 停顿导致主线程暂停",
        "应用在后台被冻结，无法调度",
      ],
      answer: 1,
      explanation:
        "主线程空闲说明它在等 Binder 回复或等输入事件；需要结合系统 trace 看对端与调度状态。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "主线程耗时正常但帧仍然超时，应优先怀疑什么？",
      options: [
        "bind 中做了 JSON 解析",
        "ViewModel 里发起了网络请求",
        "Room 查询在主线程执行",
        "RenderThread 的过度绘制、纹理上传或 Shader 编译",
      ],
      answer: 3,
      explanation:
        "主线程只负责把绘制命令录进 DisplayList，GPU 提交与纹理工作在 RenderThread；用 Perfetto frame timeline 区分。",
    },
  ],

  "android-permissions-privacy": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "用户授予了某权限组中的一个 dangerous 权限，同组另一个权限的状态是？",
      options: [
        "自动授予，因为权限组就是授权单位",
        "仍未授予，运行时校验按单个权限判定，组只影响弹窗的聚合展示",
        "在 Android 8 之后同组会自动授予",
        "需要重启应用后同组权限才生效",
      ],
      answer: 1,
      explanation:
        "权限组用于聚合弹窗文案；checkSelfPermission 与 AppOps 都按单个权限判断，不能假设同组已授权。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "shouldShowRequestPermissionRationale 返回 false，可能意味着什么？",
      code: "// 先记录「已申请过」，再读 rationale\nprefs.setAskedBefore(permission)\nval rationale = activity.shouldShowRequestPermissionRationale(permission)\nif (askedBefore && !rationale) {\n    // 推断为永久拒绝：引导到设置页\n}",
      options: [
        "一定是永久拒绝",
        "一定是首次申请",
        "一定是系统不支持该权限",
        "既可能是首次申请（还没问过），也可能是永久拒绝（已问过两次），无法单独区分",
      ],
      answer: 3,
      explanation:
        "需配合自己持久化的「是否申请过」标记；更稳的做法是直接发起申请并根据回调决定后续路径。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "Android 11 起，用户连续拒绝同一个运行时权限两次后再次申请，会怎样？",
      options: [
        "系统不再弹框，回调直接返回 denied，应用必须引导用户去设置页",
        "继续弹系统对话框，直到用户同意",
        "抛出 SecurityException",
        "系统自动授予一次临时权限",
      ],
      answer: 0,
      explanation:
        "两次拒绝被视为不再询问；应用应提前设计降级路径并提供设置页入口，而不是反复调用申请。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "只需要用户选几张照片上传，最佳方案是什么？",
      options: [
        "申请 READ_MEDIA_IMAGES 后遍历相册",
        "申请 MANAGE_EXTERNAL_STORAGE 读取全部文件",
        "使用 PickVisualMedia 照片选择器，只获得用户选中 URI 的授权",
        "申请 READ_EXTERNAL_STORAGE 并直接读取相册目录",
      ],
      answer: 2,
      explanation:
        "选择器把「读整个相册」变成「用户选择若干文件」，无需媒体读权限，是权限最小化的首选。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "应用要把自己生成的图片保存到系统相册，正确的通道与权限是什么？",
      options: [
        "写外部存储根目录，需要 WRITE_EXTERNAL_STORAGE",
        "只能写应用私有目录，其他位置都需要 MANAGE_EXTERNAL_STORAGE",
        "每次都必须用 SAF 让用户选目录，否则无法保存",
        "通过 MediaStore 插入条目并配合 IS_PENDING，不需要存储权限",
      ],
      answer: 3,
      explanation:
        "Scoped Storage 下私有目录、MediaStore、SAF 是三条通道；自己创建的媒体经 MediaStore 写入无需权限。",
    },
  ],

  "android-background-work": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Doze 与 App Standby 的区别，哪项准确？",
      options: [
        "Doze 是设备级休眠，熄屏静止后整体延后任务；App Standby 按应用使用频率分配配额，两者叠加生效",
        "两者都是按应用使用频率限制执行",
        "Doze 只限制网络，App Standby 只限制 CPU",
        "App Standby 只对新安装的应用生效",
      ],
      answer: 0,
      explanation:
        "Doze 由设备状态触发，App Standby 由应用活跃度分桶；后台任务必须同时满足两套限制。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "WorkManager 的执行保证边界是什么？",
      options: [
        "保证在指定时间点准时执行",
        "只在应用处于前台时执行",
        "保证最终会执行并在重启后恢复，但不保证立刻执行；即时性要用 expedited 或前台服务",
        "进程被杀后任务会丢失，需要重新入队",
      ],
      answer: 2,
      explanation:
        "WorkManager 把任务持久化在本地数据库，可靠性来自最终执行；调度时延受约束、Doze 与厂商策略影响。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "targetSdk 34 的应用从后台启动数据同步的前台服务，缺少什么会直接崩溃？",
      options: [
        "只需要创建通知渠道",
        "必须声明 foregroundServiceType 并持有对应权限（如 dataSync），Android 12 起后台启动本身也受限制",
        "只需要 POST_NOTIFICATIONS 权限",
        "前台服务在 Android 14 已被废除，应改用 WorkManager",
      ],
      answer: 1,
      explanation:
        "12 起后台启动 FGS 会抛 ForegroundServiceStartNotAllowedException（有例外）；14 起类型与权限强制校验。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "Worker 返回 Result.retry() 而服务端持续返回 5xx，会发生什么？",
      options: [
        "WorkManager 在 3 次后自动标记 failure",
        "任务被立即丢弃并回调 failure",
        "任务转为前台服务继续重试",
        "按退避策略无限重排（单次上限 5 小时），形成重试风暴与耗电",
      ],
      answer: 3,
      explanation:
        "重试次数本身没有上限，必须用 runAttemptCount 自限，并区分可重试与永久错误。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "把数据新鲜度完全押在后台调度器上，主要风险是什么？",
      options: [
        "后台任务一定不会执行",
        "WorkManager 不支持周期任务",
        "Doze 与厂商策略让执行时延不可控，用户打开应用可能看到旧数据；需要前台补同步与可观测时延",
        "会导致应用无法启动",
      ],
      answer: 2,
      explanation:
        "调度器只保证最终执行；进入前台时应主动补一次同步，并采集入队到执行的时延分布。",
    },
  ],

  "android-connectivity-offline": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "onAvailable 已经回调，但应用请求全部失败。最可能的原因是什么？",
      options: [
        "没有在 manifest 申请 INTERNET 权限",
        "必须使用 registerNetworkCallback 才能访问外网",
        "onAvailable 只在 Wi-Fi 网络下触发",
        "该网络只有路由可达，NET_CAPABILITY_VALIDATED 仍为 false，例如强制门户尚未认证",
      ],
      answer: 3,
      explanation:
        "onAvailable 只表示路由可用；能否上网要看 VALIDATED，最终应以一次真实请求裁决。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "应用用 requestNetwork 把下载绑定到蜂窝，而系统默认网络是 Wi-Fi。回调应该跟踪哪条网络？",
      options: [
        "只跟踪默认网络即可，绑定不影响出口",
        "必须跟踪实际绑定或使用的 Network，默认网络回调可能与真实出口不一致",
        "两者永远一致，随便跟踪一个",
        "绑定之后不需要任何网络回调",
      ],
      answer: 1,
      explanation:
        "多网络下默认网络不等于进程实际使用的网络；绑定进程或 socket 后要针对该 Network 注册回调。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "离线优先架构中，UI 的数据来源应该是什么？",
      options: [
        "本地数据库作为单一可信源，网络结果先落库，再由数据库驱动 UI",
        "网络响应直接渲染，失败时才读缓存",
        "内存中的 Repository 缓存",
        "SharedPreferences 中的上次响应",
      ],
      answer: 0,
      explanation:
        "在线与离线走同一条渲染路径，避免两套状态机；写入用 outbox 与业务表在同一事务提交。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "同步请求的幂等键应该在什么时机生成？",
      code: "// 与业务写入同一事务，键只生成一次\nval key = UUID.randomUUID().toString()\ndb.withTransaction {\n    orderDao.insert(order)\n    outboxDao.insert(PendingOp(order.id, key, payload))\n}",
      options: [
        "每次重试时重新生成，保证唯一",
        "服务端收到请求时生成",
        "创建业务操作时生成并持久化，重试复用同一个键",
        "应用启动时生成一个全局键",
      ],
      answer: 2,
      explanation:
        "每次重试重新生成会让服务端无法识别重复；键必须随 outbox 记录一起持久化。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "对 401 与 503 两类失败，正确的重试策略是什么？",
      options: [
        "两者都无限重试，直到成功",
        "401 视为永久错误不重试；503 可重试，并加指数退避与抖动",
        "两者都不重试，直接提示用户",
        "401 重试一次，503 立即重试",
      ],
      answer: 1,
      explanation:
        "要区分可恢复与永久错误，避免队列堆积注定失败的请求；抖动防止服务端恢复瞬间被同时打满。",
    },
  ],

  "android-media-camera": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "CameraX 的 bindToLifecycle 相比在 onResume/onPause 手动开关相机，关键优势是什么？",
      options: [
        "能获得更高的拍照分辨率",
        "跟随 STARTED/STOPPED 开关，多窗口下 onPause 仍可见时不会误释放，配置变更后自动重建会话",
        "不再需要 CAMERA 权限",
        "自动把图像分析放到后台线程",
      ],
      answer: 1,
      explanation:
        "相机是独占资源，onPause 在多窗口与多恢复下不代表不可见；生命周期绑定避免黑屏与资源争抢。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "ImageAnalysis 的 Analyzer 中没有 close 每一帧 ImageProxy，会出现什么？",
      code: "imageAnalysis.setAnalyzer(executor) { proxy ->\n    try {\n        useFrame(proxy)\n    } finally {\n        proxy.close() // 必须释放，否则缓冲区耗尽\n    }\n}",
      options: [
        "分析帧率会提升",
        "只有内存轻微上涨，GC 会处理",
        "图像缓冲区耗尽，预览静默卡死或停止出帧",
        "系统会自动重建相机会话",
      ],
      answer: 2,
      explanation:
        "ImageProxy 持有有限的图像缓冲，未 close 会让管线无缓冲可用；每帧必须消费并关闭。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "只有 ExoPlayer 而没有 MediaSessionService，应用退到后台后最可能出现什么？",
      options: [
        "进程容易被回收，通知栏、蓝牙耳机与锁屏都无法控制播放",
        "播放继续，且媒体控制完全正常",
        "无法解码音频",
        "系统会自动把播放器转为前台服务",
      ],
      answer: 0,
      explanation:
        "MediaSession 暴露状态与命令，MediaSessionService 托管前台服务保活；三者组合才形成后台播放闭环。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "收到 AUDIOFOCUS_LOSS_TRANSIENT 与 AUDIOFOCUS_LOSS 时，处理方式有何不同？",
      options: [
        "两者都应立即停止并释放播放器",
        "两者都应降低音量继续播放",
        "transient 忽略，permanent 暂停",
        "transient 应暂停并在重新获得焦点时恢复；permanent 应停止播放并放弃焦点",
      ],
      answer: 3,
      explanation:
        "transient 是来电等短暂打断，可恢复；permanent 表示其他播放器接管，必须停止并放弃焦点。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "targetSdk 34 的应用要做后台音频播放，前台服务必须满足什么？",
      options: [
        "只需要 POST_NOTIFICATIONS 权限",
        "声明 foregroundServiceType=mediaPlayback 并持有 FOREGROUND_SERVICE_MEDIA_PLAYBACK 权限",
        "只需在 manifest 注册 Service 即可",
        "改用 WorkManager 就能后台播放",
      ],
      answer: 1,
      explanation:
        "Android 14 起前台服务类型与权限强制校验，缺失会在启动时崩溃；媒体播放还需如实上报 MediaSession 状态。",
    },
  ],

  "android-large-screens": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "在分屏模式下用 smallestScreenWidthDp 判断「是不是平板」，会怎样？",
      options: [
        "结果始终正确，因为它是设备固有属性",
        "会抛异常，分屏下该值不可读",
        "判断失效：分屏与自由窗口改变的是窗口尺寸，设备最小宽度无法反映当前可用空间",
        "只有折叠屏会失效，普通平板不受影响",
      ],
      answer: 2,
      explanation:
        "布局决策应读当前窗口宽度（WindowMetrics 或 WindowSizeClass），设备属性无法反映分屏、浮窗与桌面模式。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Material 3 窗口宽度档位在 1200–1599dp 与 1600dp 以上分别叫什么？",
      options: ["medium 与 expanded", "large 与 extra-large", "expanded 与 extra-expanded", "tablet 与 desktop"],
      answer: 1,
      explanation:
        "M3 原有 compact、medium、expanded，Android 15 起补充 large（1200–1599）与 extra-large（1600 以上）。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "折叠屏处于半折叠状态，要判断内容能否跨折痕排布，关键信号是什么？",
      options: [
        "只判断当前屏幕宽度",
        "判断 Build.MODEL 是否属于折叠屏",
        "判断当前是否横屏",
        "FoldingFeature 的 state、orientation 与 isSeparating/bounds，判断折痕是否真正分隔窗口",
      ],
      answer: 3,
      explanation:
        "水平折痕常形成上下两区，垂直折痕形成左右两区；isSeparating 决定能否跨界布局，bounds 给出可用区域。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "targetSdk 36 的应用在平板/大屏上锁定竖屏，Android 16 会怎样？",
      options: [
        "系统忽略方向锁定与不可调整大小限制，应用会被拉伸到当前窗口，硬编码竖屏布局失效",
        "方向锁定仍然生效，不受影响",
        "应用会直接崩溃",
        "只在小屏设备上忽略",
      ],
      answer: 0,
      explanation:
        "Android 16 起大屏忽略 orientation 与 resizeable 限制，必须保证任意宽高比下内容不被裁切。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "自适应布局的正确做法是什么？",
      options: [
        "为手机和平板各写一套独立页面与状态",
        "同一份状态用 WindowSizeClass 驱动不同排布（单栏/双栏），共享数据与交互",
        "用 configChanges 拦截尺寸变化，避免重建",
        "只放大字体和间距",
      ],
      answer: 1,
      explanation:
        "自适应是同一状态在更大画布上的重新排布；两套独立实现会产生状态不一致与维护成本。",
    },
  ],

  "android-accessibility": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "无障碍的核心模型是什么？",
      options: [
        "给每个 View 都加 contentDescription",
        "提高颜色对比度即可",
        "只适配 TalkBack 的私有 API",
        "构建一棵可被读屏遍历、朗读与操作的语义树，暴露角色、文本、状态与动作",
      ],
      answer: 3,
      explanation:
        "读屏感知的是语义树而不是布局代码；没有注册语义的自绘内容在 TalkBack 里等于空白。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一个带可见文字的 Button 又设置了 contentDescription，读屏会怎样？",
      options: [
        "可能重复朗读或只读描述，覆盖可见文本，属于过度标注",
        "自动合并成更完整的描述",
        "忽略 contentDescription，只读文字",
        "编译报错",
      ],
      answer: 0,
      explanation:
        "文本本身已进入语义树，额外描述会造成重复或覆盖；contentDescription 用于无文本的图标与图片。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "Canvas 自绘的评分控件，读屏用户无法操作。最少要补什么？",
      options: [
        "只加 contentDescription 说明当前分数",
        "暴露 role、当前状态与可执行动作，并支持焦点，让读屏能增减评分",
        "把触控区域加大",
        "把控件改成一张图片",
      ],
      answer: 1,
      explanation:
        "只描述不可操作；自绘控件需通过 semantics 或 AccessibilityNodeInfo 暴露角色、状态与动作。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "图标视觉尺寸只有 24dp，如何满足触控目标要求？",
      options: [
        "把图标本身放大到 48dp",
        "只加 margin 即可",
        "保持视觉 24dp，把可点击容器扩大到至少 48×48dp",
        "24dp 已经足够，无需处理",
      ],
      answer: 2,
      explanation:
        "视觉尺寸与可点击区域可以解耦；padding 加在外层 clickable 容器上，而不是图标内层。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "把无障碍检查放进 CI 的可行方式是什么？",
      options: [
        "只能人工用 TalkBack 逐页验证",
        "用 lint 检查 UnusedResources",
        "用截图对比代替",
        "用 Accessibility Scanner、Espresso AccessibilityChecks 或 Compose enableAccessibilityChecks 自动拦截触控目标、对比度与缺失描述",
      ],
      answer: 3,
      explanation:
        "自动检查覆盖可规则化的问题，人工 TalkBack 验证补充流程与语义正确性。",
    },
  ],

  "android-testing": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "测试分层的依据是什么？",
      options: [
        "覆盖率越高越好",
        "反馈速度与保真度的取舍：JVM 单测快、仪器测试真、截图测试居中",
        "所有测试都应在真机上跑",
        "只写端到端测试",
      ],
      answer: 1,
      explanation:
        "分层是按成本与保真度购买反馈；PR 跑大量单测与截图测试，仪器测试留给核心链路与夜间回归。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Repository 需要表达「第一次超时、第二次成功」，应该用什么？",
      options: [
        "Mock 验证调用次数",
        "真实网络请求",
        "状态型 Fake，内部维护调用次数与返回序列",
        "只断言最终结果，不控制时序",
      ],
      answer: 2,
      explanation:
        "Fake 是可工作的简化实现，能表达时序与状态；Mock 更适合验证某个副作用是否发生。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "ViewModel 测试依赖 Robolectric 的主要问题是什么？",
      options: [
        "引入 Android 框架模拟，速度慢且掩盖了对框架的隐式依赖，应注入调度器与依赖做纯 JVM 测试",
        "Robolectric 无法测试协程",
        "Robolectric 不能运行在 CI",
        "会导致 ViewModel 无法编译",
      ],
      answer: 0,
      explanation:
        "ViewModel 不应持有 Context 或资源；用 runTest、StandardTestDispatcher 与 MainDispatcherRule 即可。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "截图测试出现随机像素差异，以下哪项最不可能是原因？",
      options: [
        "字体渲染与系统版本差异",
        "动画进度未固定",
        "网络图片未替换为占位图",
        "断言使用语义树查找节点",
      ],
      answer: 3,
      explanation:
        "语义查找与像素无关；确定性要求固定 locale、字体缩放、时钟，禁用动画并替换网络图。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "对 flaky 测试直接加重试策略，主要问题是什么？",
      options: [
        "会增加耗时，但能根治竞态",
        "掩盖真实的竞态与时序问题，降低红灯可信度；应隔离并修根因",
        "会导致编译失败",
        "只影响单元测试，不影响仪器测试",
      ],
      answer: 1,
      explanation:
        "重试把不确定性藏起来；应注入时钟、使用虚拟时间、隔离共享状态，必要时用 Test Orchestrator。",
    },
  ],

  "android-security": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Android Keystore 的核心保证是什么？",
      options: [
        "密钥材料在 TEE 或 StrongBox 中生成与使用，进程只拿到句柄，无法导出明文",
        "密钥加密后存放在 SharedPreferences",
        "密钥可以导出，用于服务端校验",
        "密钥每次启动重新生成",
      ],
      answer: 0,
      explanation:
        "Keystore 把密钥运算留在安全硬件内；root 设备也无法直接读出密钥，只能在授权条件下调用。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "AES-GCM 加密时复用同一个 IV，会有什么后果？",
      code: "val cipher = Cipher.getInstance('AES/GCM/NoPadding')\ncipher.init(Cipher.ENCRYPT_MODE, key)\nval iv = cipher.iv // 每次随机\nval ct = cipher.doFinal(plain)\n// IV 与密文一起保存，解密时交给 GCMParameterSpec",
      options: [
        "只会降低加解密性能",
        "只影响解密速度",
        "泄露明文异或关系并可能被伪造认证标签，IV 必须每次随机并随密文保存",
        "Keystore 会自动拒绝该操作，无需处理",
      ],
      answer: 2,
      explanation:
        "GCM 的安全性依赖 IV 唯一；复用会破坏机密性与完整性，这是灾难性错误而非性能问题。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "证书固定只配置一个 pin 且不设过期时间，主要风险是什么？",
      options: [
        "增加流量消耗",
        "会被系统直接忽略",
        "只影响 Android 7 以下的设备",
        "服务端轮换证书后全量客户端连接失败，必须预置备用 pin 与过期策略",
      ],
      answer: 3,
      explanation:
        "pin 绑定 SPKI，换证即失配；备用 pin 与过期时间给轮换留出窗口，避免全量故障。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "WebView 加固的最小集合是什么？",
      options: [
        "开启 JavaScript 与文件访问以兼容更多页面",
        "关文件访问、禁混合内容、域名白名单、SSL 错误直接取消，桥接只暴露必要方法",
        "只设置一个 WebViewClient",
        "用 addJavascriptInterface 暴露全部原生方法",
      ],
      answer: 1,
      explanation:
        "WebView 能执行脚本、访问网络与文件，必须最小能力；桥接方法对页面里的任何脚本可见。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "客户端完整性检测的正确定位是什么？",
      options: [
        "只能提高攻击成本，真正的权限与风控判断必须放在服务端",
        "可以作为授权依据，检测通过即放行",
        "能完全阻止重打包与 Hook",
        "只在 root 设备上才需要",
      ],
      answer: 0,
      explanation:
        "客户端不可信，完整性检测可被绕过；它用于提高成本与收集信号，不能替代服务端授权。",
    },
  ],
};
