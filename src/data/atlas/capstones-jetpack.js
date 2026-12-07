// Native Atlas · Jetpack Compose 领域 · 章末综合场景
// 每个主题一组场景题，分别考察定位根因、方案取舍、验证指标三个角度。
// 题面只描述工程现场，需要同时用到该章多个概念；答案位置在 0..3 之间分散。

export const JETPACK_CAPSTONES = {
  "compose-runtime": {
    title: "场景：直播间输入框越打字越卡",
    scenario:
      "直播互动页把输入框文本 state 读在页面顶部，用户每输入一个字符，礼物榜与弹幕列表都跟着重组；把读取下沉到统计栏后仍然偶发卡顿，因为发送回调每次重组都是新 lambda。更麻烦的是，输入框的光标位置也被上层的另一个 state 读取，两个失效源在同一帧叠加，输入法组词时最明显，团队一度怀疑是输入法自身的问题。要沿 SlotTable 的 group 与 changed 位掩码判断失效范围，分清是读取位置问题还是参数不稳定，而不是先加 remember 掩盖症状。",
    questions: [
      {
        q: "该页每输入一个字符都触发整棵子树重组，最符合运行期机制的解释是哪一项？",
        options: [
          "因为 recompose scope 按页面注册，任何 state 写入都会让整页失效",
          "因为 Composer 每次重组都会重新执行整个 Composition，与读取位置无关",
          "因为文本 state 被页面根部的 restartable group 读取，apply 后该 group 整体失效并重新执行函数体，子节点随之重建",
          "因为 SlotTable 的 gap buffer 在输入时发生搬移，所有 group 的 key 同时失效",
        ],
        answer: 2,
        explanation:
          "失效只发给读取该 state 的 scope，读取发生得越靠上，重执行的范围越大。gap buffer 搬移与整页重执行不是同一件事，前者不改变 key。",
      },
      {
        q: "把文本读取下沉到叶子后，父层传入的发送 lambda 每次重组都是新实例，此时最合理的做法是？",
        options: [
          "把 lambda 提到稳定作用域或用 remember 包装，并确认参数可被推断为稳定，让子组件恢复跳过",
          "给子组件再加一层 @Composable 注解，注解本身会让参数变稳定",
          "用 derivedStateOf 包住 lambda，引用就不会再变化",
          "关闭 strong skipping，让编译器退回按 equals 比较参数",
        ],
        answer: 0,
        explanation:
          "跳过的前提是参数稳定且相等，新 lambda 每次都破坏第二个条件。注解不改变稳定性推断，strong skipping 关闭只会让比较更保守。",
      },
      {
        q: "要证明过度重组已经被消除，最可信的证据组合是哪一项？",
        options: [
          "在低端机上肉眼看滑动是否顺滑，对比改动前后的主观感受",
          "统计 remember 数量与代码行数，数量下降即说明重组减少",
          "用 release 包跑一次冷启动耗时，启动变快即证明优化有效",
          "Perfetto 里单帧 recompose 的 slice 数量与总时长，加上 Layout Inspector 的 recomposition counts 逐节点对比",
        ],
        answer: 3,
        explanation:
          "recompose slice 给出帧内组合阶段的真实开销，counts 给出具体节点被重组的次数。启动耗时与代码量都无法区分组合、测量与绘制。",
      },
    ],
  },

  "compose-state-snapshot": {
    title: "场景：结算页多字段写入与勾选错位",
    scenario:
      "结算页一次性写入地址、优惠券与运费三个 state，用户偶尔看到运费按旧地址计算；同一页面的优惠券列表重排后，勾选状态跑到别的券上，而列表本身是同一个 MutableList 实例，原地排序后 equals 仍然相等。用户路径是先改地址、再选券、最后提交，三步之间页面还渲染过一次。排查要回到 Snapshot 的版本可见性与 remember 的位置身份，确认中间态是否被别的观察者读到，以及循环里的槽位是否按位置被复用。",
    questions: [
      {
        q: "运费按旧地址计算，最符合 Snapshot 语义的解释是哪一项？",
        options: [
          "MutableState 没有线程安全保证，并发写入被直接丢弃",
          "三次写入分属不同 Snapshot 被分别 apply，观察者在两次 apply 之间读到了半新半旧的组合",
          "derivedStateOf 缓存了旧值，必须手动调用 invalidate 才会更新",
          "Recomposer 在同一帧只允许一次 apply，多余的写入被静默合并",
        ],
        answer: 1,
        explanation:
          "每次写入各自 apply 都会产生一个可见版本，跨字段的一致性需要同一个 Snapshot 保证。派生状态不会凭空返回旧值，合并写入也不是自动行为。",
      },
      {
        q: "要让三个字段对观察者表现为一次原子更新，应该怎么做？",
        options: [
          "把三个 state 合成一个 data class，但仍分三次赋值，靠 strong skipping 保证一致",
          "放进 LaunchedEffect 里依次写入，协程调度会保证原子性",
          "给每个 state 加 @Stable 注解，编译器会合并同一帧的写入",
          "用 Snapshot.withMutableSnapshot 包住三次写入，让观察者只看到一次 apply 后的结果",
        ],
        answer: 3,
        explanation:
          "withMutableSnapshot 把多次写合并成一个提交点，中间态不会对外可见。注解只影响稳定性推断，协程切换反而会把中间态暴露得更明显。",
      },
      {
        q: "勾选错位要靠哪组手段验证，才能在下一次重排时稳住？",
        options: [
          "重排数据后断言勾选跟随数据 id 而不是下标，并用 StateRestorationTester 覆盖保存恢复",
          "在真机上反复重排列表，观察是否复现",
          "给列表加 key 后运行 lint，检查通过即说明身份正确",
          "打印 recomposition counts，次数下降即说明状态不再串位",
        ],
        answer: 0,
        explanation:
          "把身份绑到数据 id 上，断言才与顺序解耦；StateRestorationTester 能复现保存后重建的路径。lint 与重组计数都不会检查状态属于哪条数据。",
      },
    ],
  },

  "compose-layout-modifier": {
    title: "场景：商品卡片点击区域与留白都不对",
    scenario:
      "商品卡片要求背景在 padding 之内、点击响应覆盖整张卡，当前写法先 clickable 再 background 再 padding，水波纹只覆盖内容区；列表项又用了 fillMaxSize，每项撑满视口像卡住。定位要同时看 Modifier 链的折叠顺序、约束怎样被改写，以及 Lazy 项复用时测量与组合的关系。还要确认卡片高度是内容决定还是被父层的固定高度压死，否则调顺序只能治标；同一张卡片在横屏下留白还会翻倍，长文案换行时更明显，低端机滚动时能直接看到卡顿。",
    questions: [
      {
        q: "水波纹不覆盖四周留白，根因落在哪一环？",
        options: [
          "链的折叠顺序决定包裹关系，先写的在外层；clickable 写在 padding 之前才会把留白纳入点击与指示范围",
          "clickable 必须声明在 semantics 之后，否则不会生成点击节点",
          "padding 会裁剪绘制层，水波纹落在裁剪外必然不可见",
          "Lazy 项复用导致 clickable 的 interactionSource 被多项共享",
        ],
        answer: 0,
        explanation:
          "每条 Modifier 都会包装后一个节点，顺序即嵌套关系。padding 不负责裁剪，指示范围由 clickable 所在的包裹层决定。",
      },
      {
        q: "列表项撑满视口，哪种处理在正确性与代价之间最合理？",
        options: [
          "把 fillMaxSize 换成 requiredSize，强制无视父约束即可",
          "在 item 外套一层 BoxWithConstraints，用测量结果反推高度",
          "去掉无意义的 fillMaxSize，让约束在 Lazy 项内按内容协商，确实要撑满时才用 fillMaxHeight",
          "把 contentPadding 设为 0，避免约束被 padding 改写",
        ],
        answer: 2,
        explanation:
          "Lazy 项的高度本应由内容与传入约束协商，requiredSize 会直接破坏协商。BoxWithConstraints 在每项里多一次子组合，代价更高。",
      },
      {
        q: "要定位是约束被改写还是多测了一轮，应该看什么？",
        options: [
          "用截图对比前后差异，肉眼看间距是否一致",
          "Layout Inspector 看节点拿到的 constraints 与实际尺寸，结合 Perfetto 的 layout 阶段确认是否多测",
          "在 onGloballyPositioned 里打印尺寸，就能知道约束来自哪里",
          "打开 StrictMode 的线程检测，主线程阻塞会表现为布局错位",
        ],
        answer: 1,
        explanation:
          "约束来源与最终尺寸要一起看，才能判断是约束被谁改写。onGloballyPositioned 只给结果，Perfetto 才能区分测量轮次。",
      },
    ],
  },

  "compose-effects": {
    title: "场景：曝光重复上报与回调读到旧值",
    scenario:
      "详情页用 LaunchedEffect(Unit) 上报曝光，用户从后台返回后重复上报；长按收藏的回调在协程里捕获了首帧的 lambda，收藏状态永远停在进入页面那一刻。页面上还有一个每秒刷新一次的倒计时，用于判断优惠剩余时间。两个问题都表现为日志里的上报次数与收藏状态对不上，返回前台后页面还会重建一次，曝光计数因此翻倍。把 effect 当成挂载后执行会立刻错位，需要区分 key 表达的身份、组合存活与页面可见性，以及如何桥接最新回调。",
    questions: [
      {
        q: "从后台返回后曝光被重复上报，根因是哪一项？",
        options: [
          "LaunchedEffect(Unit) 的 key 是 Unit，每次重组都会重启协程",
          "onDispose 没有被调用，旧协程泄漏导致重复执行",
          "上报代码跑在 IO 调度器上，重复来自调度器的重试",
          "LaunchedEffect 只感知是否还在组合里，不感知可见性；退到后台组合仍存活，回到前台后若发生重建就会再次执行",
        ],
        answer: 3,
        explanation:
          "Unit 作为 key 表示身份不变，正常重组不会重启。effect 的存活单位是 group，与页面是否在前台没有关系。",
      },
      {
        q: "既要只上报一次又要拿到最新回调，哪种组合最合适？",
        options: [
          "给 LaunchedEffect 加上 remember 的 lambda 作为 key，让闭包刷新",
          "用 rememberUpdatedState 取最新回调，并把上报挂在生命周期感知的收集里，进入 STARTED 才执行",
          "把上报移进 SideEffect，保证每次重组都同步执行",
          "用 DisposableEffect 包住上报，在 onDispose 里再上报一次",
        ],
        answer: 1,
        explanation:
          "rememberUpdatedState 用 State 把稳定引用与最新值分开，生命周期感知收集补齐可见性语义。把 lambda 当 key 会让上报被反复取消重启。",
      },
      {
        q: "要证明 effect 只执行一次且时序正确，怎么做？",
        options: [
          "用 sleep 等待两秒，再断言上报次数",
          "只在上报接口加计数，次数正确即说明时序正确",
          "在组合、apply 与 effect 各打时间戳日志，用 mainClock 关闭 autoAdvance 后手动推进帧，断言只执行一次",
          "把页面放进 ViewPager 反复滑动，观察日志是否刷屏",
        ],
        answer: 2,
        explanation:
          "日志能还原组合、应用变更与副作用三段的先后，冻结时钟让帧推进可控。计数只能证明次数，证明不了执行时机。",
      },
    ],
  },

  "compose-navigation-hilt": {
    title: "场景：深链进详情页后返回直接退出",
    scenario:
      "运营推送到详情页，用户点开后按返回直接退出应用；同一次会话里首页与详情页又共用了一份 Activity 作用域的 ViewModel，返回首页看到的是详情页的筛选条件。首页的 ViewModel 还持有一个协程作用域，返回后仍在轮询订单状态，页面重建时又启动了一份，灰度环境里问题反复出现，日志里能看到两个协程在同时刷新。排查要同时看返回栈怎样合成、hiltViewModel 解析到哪个 owner，以及共享状态该提到 graph 还是接受 Activity 生命周期。",
    questions: [
      {
        q: "深链直达详情页后返回退出应用，根因是哪一项？",
        options: [
          "NavGraph 未设置 startDestination，返回栈一开始就是空的",
          "详情页的 launchMode 是 singleTop，系统复用了旧任务栈",
          "深链直达时返回栈里只有详情页这一个 entry，没有为它准备上级路径，需要合成返回栈",
          "hiltViewModel 在深链场景返回空实例，页面被立即结束",
        ],
        answer: 2,
        explanation:
          "返回栈的内容由导航图与入栈方式决定，深链只会压入目标页。合成上级路径后，返回才有可回退的层级。",
      },
      {
        q: "两个页面需要共享筛选条件，哪种做法在作用域上最合理？",
        options: [
          "把两个页面的 ViewModel 都提升到 Activity，共享最省事",
          "需要跨页面共享时把状态放进导航 graph 作用域的 ViewModel，只在确实要活过整个流程时才用 Activity 作用域",
          "用单例保存筛选条件，退出应用时再清理",
          "把筛选条件放进 NavController 的 arguments，每次读取",
        ],
        answer: 1,
        explanation:
          "graph 作用域的生命周期与流程一致，既能共享又不会跨流程残留。Activity 作用域会让返回栈里的多个实例共享同一份状态。",
      },
      {
        q: "要确认返回栈压栈出栈符合预期，最直接的验证是？",
        options: [
          "打印 currentBackStackEntry 的 route 序列，覆盖深链直达与正常进入两条路径，断言返回逐层回退",
          "手动点一次返回，没退出应用就算通过",
          "用 Espresso 的 pressBack 断言页面标题变化即可",
          "检查清单文件里的 parentActivityName 是否配置",
        ],
        answer: 0,
        explanation:
          "route 序列能直接暴露合成路径是否生效，两条入口路径都要覆盖。标题变化与清单配置都看不到栈的真实内容。",
      },
    ],
  },

  "compose-performance": {
    title: "场景：长列表滚动掉帧，加 remember 无效",
    scenario:
      "商品列表滚动时中低端机掉到四十帧，团队先加了一批 remember 与 derivedStateOf，收益很小；真正的问题是把可变 List 直接传给卡片，父层原地修改后 strong skipping 让卡片不再更新，滚动偏移又读在组合里。列表项里还有一处时间格式化与字符串拼接，每帧都在分配新对象，低端机的回收压力明显变大，而帧预算本来就紧，同一张卡片还会因为图片加载回调再次失效。要从稳定性、跳过与延迟读取三条线同时收口，并用可量化手段下结论。",
    questions: [
      {
        q: "加了一批 remember 却几乎没有收益，最可能的原因是？",
        options: [
          "瓶颈不在单个计算而在失效范围：可变 List 参数不稳定或原地修改后不再比较出变化，滚动偏移又读在组合里，每帧都在重组",
          "remember 只能缓存对象，对重组没有任何影响",
          "derivedStateOf 会自动节流，失效次数与它无关",
          "低端机没有 JIT，Compose 只能解释执行",
        ],
        answer: 0,
        explanation:
          "remember 降低的是单次执行成本，解决不了读取位置造成的重复失效。原地修改同一实例还会让 strong skipping 认为内容没变。",
      },
      {
        q: "参数与滚动偏移要一起收口，哪种组合最有效？",
        options: [
          "把所有 data class 标成 @Immutable，风险由注释承担",
          "用 remember 缓存整个列表的渲染结果，滚动时不再重组",
          "关闭 strong skipping，让编译器回到 equals 比较",
          "参数改用不可变集合与持久化列表，滚动偏移用 graphicsLayer 或 offset 的 lambda 延迟到绘制，必要时补 Baseline Profile 覆盖滚动",
        ],
        answer: 3,
        explanation:
          "不可变参数恢复跳过能力，延迟读取把每帧写入挡在组合之外。无依据地标注不可变会引入不更新事故。",
      },
      {
        q: "要让帧率结论站得住，应该怎么测？",
        options: [
          "debug 包肉眼对比滑动流畅度",
          "统计单帧重组次数，次数下降即认为帧率提升",
          "Macrobenchmark 的 FrameTimingMetric 在 release 下对比改动前后，并对拍 CompilationMode 的差异排除 profile 干扰",
          "看 APK 体积与构建时间的变化",
        ],
        answer: 2,
        explanation:
          "帧时长分布才是用户感知的指标，release 与编译模式对拍能排除编译产物差异。重组次数与帧率之间没有固定映射。",
      },
    ],
  },

  "compose-interop": {
    title: "场景：地图 SDK 嵌进列表后卡顿且读屏失灵",
    scenario:
      "列表项里用 AndroidView 承载地图 SDK，滚动时白屏与掉帧，退出页面后偶发泄漏；读屏用户在地图上找不到任何可操作入口。列表滚动时还会触发地图的重新布局，父容器每次尺寸变化都被当成新约束，测试同学反馈整块区域像是不存在，地图自身的加载态也需要朗读，横竖屏切换后错误更明显。要同时处理 factory 与 update 的职责、复用项没有 onReset 造成的状态串位、ComposeView 的销毁策略，以及自绘内容必须手写语义节点这几件事。",
    questions: [
      {
        q: "滚动时白屏且状态串到别的项，根因是哪一项？",
        options: [
          "AndroidView 不支持在 Lazy 列表中使用，框架会直接抛异常",
          "factory 只执行一次而 update 每次重组都执行，复用项没有 onReset 清理旧状态，View 实例被错误复用",
          "Compose 的测量没有把约束翻译给 View，导致尺寸恒为零",
          "地图 SDK 必须运行在独立进程，否则一定白屏",
        ],
        answer: 1,
        explanation:
          "Lazy 会复用项，View 实例被换绑到新数据时必须重置内部状态。onReset 正是为复用场景提供的清理入口。",
      },
      {
        q: "要让读屏用户能操作地图标记，哪种做法成立？",
        options: [
          "为包裹层设置 mergeDescendants 与 contentDescription，或把标记暴露成独立语义节点，自绘区域必须手写",
          "给 AndroidView 加 testTag，读屏会读取 tag 内容",
          "把地图整体设成 importantForAccessibility 为 no 即可",
          "只要 View 里有文字，Compose 会自动同步语义",
        ],
        answer: 0,
        explanation:
          "语义树与 View 树是两套结构，tag 不参与朗读。自绘内容不会自动产生节点，需要显式声明属性与动作。",
      },
      {
        q: "度量互操作成本，应该看哪组数字？",
        options: [
          "统计代码里 AndroidView 的出现次数，越少越好",
          "在低端机上滑动一遍，记录主观卡顿次数",
          "只跑 Espresso 的 View 断言，通过即说明桥接正常",
          "Layout Inspector 里数 View 节点与语义节点比例，滚动场景统计 update 调用次数，再用 Perfetto 看跨体系调用栈",
        ],
        answer: 3,
        explanation:
          "节点比例说明嵌入深度与语义缺失，update 次数说明桥接频率。只看出现次数会漏掉嵌套层级带来的放大效应。",
      },
    ],
  },

  "compose-multiplatform": {
    title: "场景：共享 UI 迁到 iOS 后首帧慢且控件崩",
    scenario:
      "团队把 Compose 页面放进 commonMain 共享到 iOS，Android 正常，iOS 冷启动首帧要八百毫秒，嵌入的相机预览偶发在主线程断言崩溃；另外 expect 对应的 actual 直接引用了 Android 的 Context，编译期才炸。资源里的字体与图片在两端尺寸不一致，深色主题下又出现色差；iOS 的生命周期回调与 Android 的前台通知并不同步，页面进入前台时数据还没准备好，两端各有一半页面仍需单独适配，冷启动的测量口径也要统一。要理清复用边界、资源打包、平台入口与线程约束。",
    questions: [
      {
        q: "iOS 上相机预览偶发主线程断言崩溃，根因是哪一项？",
        options: [
          "Kotlin/Native 的新内存模型禁止跨线程共享对象，必须重新 freeze",
          "compose-resources 在 iOS 上必须离开主线程读取",
          "ComposeUIViewController 必须在后台线程创建",
          "UIKitView 等平台视图的创建与更新要求主线程，组合线程与平台 UI 线程之间需要显式调度",
        ],
        answer: 3,
        explanation:
          "平台视图有线程亲和性，跨线程调用会触发断言。新内存模型下对象可自由共享，freeze 是旧模型的约束。",
      },
      {
        q: "expect 与 actual 把平台类型泄漏进 common 层，应该怎么收口？",
        options: [
          "在 commonMain 用反射调用平台 API，避免编译期报错",
          "把所有平台代码放进 commonMain 并加抑制注解",
          "expect 只声明能力，actual 收敛平台实现，common 层只依赖抽象，不让平台类型出现在公共签名里",
          "给 iOS 单独复制一份 UI 代码，放弃共享",
        ],
        answer: 2,
        explanation:
          "边界应该收在声明层，公共签名一旦出现平台类型，共享层就被反向绑定。复制 UI 会失去共享的主要收益。",
      },
      {
        q: "评估跨端行为与性能，哪种验证组合最合理？",
        options: [
          "以 Android 的帧率为准，iOS 只要不崩就算通过",
          "UI 行为用 runComposeUiTest 在 commonTest 做语义级用例，性能在 iOS 用 Instruments、Android 用 Macrobenchmark 各自建基线",
          "只统计两端代码共享率，共享率越高越可信",
          "在 iOS 模拟器上跑一遍冷启动，看表计时",
        ],
        answer: 1,
        explanation:
          "共享逻辑用同一套语义用例保证行为一致，性能必须各平台用自己的工具建基线。共享率不能说明任何运行时表现。",
      },
    ],
  },

  "compose-animation": {
    title: "场景：购物车角标弹跳与卡片展开动画",
    scenario:
      "加入购物车时角标要弹一下，卡片点击要展开详情；现在角标动画每帧都让整个底部栏重组，展开时内容又被瞬间移除，看不到退出动画。设计稿要求角标在两百毫秒内完成一次缩放回弹，展开动画与列表滚动同时进行，底部栏还包含一个每秒刷新的实时价格，两者叠加时最容易看出掉帧。要区分动画值读取在组合还是绘制、AnimatedVisibility 的 enter 与 exit 是否配对，以及可中断动画如何保留速度重新定向。",
    questions: [
      {
        q: "角标动画会让整个底部栏每帧重组，根因是哪一项？",
        options: [
          "动画值读在组合里，每帧写 State 都会让读取它的 scope 失效，整段 UI 重新组合",
          "animateFloatAsState 内部没有协程，只能靠重组驱动",
          "Transition 会强制所有子节点每帧重组",
          "角标文字变化触发了字体的重新测量",
        ],
        answer: 0,
        explanation:
          "读取位置决定失效范围，把动画值放到绘制 lambda 里就能只重绘。animateFloatAsState 内部正是用协程逐帧写值。",
      },
      {
        q: "展开内容被瞬间移除，应该怎么改？",
        options: [
          "把可见性判断改成普通 if 与 else，移除更干脆",
          "让父层保留 AnimatedVisibility 的容器、enter 与 exit 成对声明，移除时机交给 Transition 播完",
          "给内容加一个 alpha 动画来替代退出动画",
          "把 exit 规格换成 enter，复用同一套参数",
        ],
        answer: 1,
        explanation:
          "退出动画需要容器在不可见之后仍然存在一段时间。父层提前替换内容或分支直接移除，动画都没有机会播放。",
      },
      {
        q: "可中断性怎么实现，又如何证明动画期间没有掉帧？",
        options: [
          "全部用 tween 并缩短时长，掩盖中断带来的跳变",
          "中断时先取消协程再从头播放，保证视觉一致",
          "只看录屏是否顺滑，不做量化",
          "用 Animatable 保留当前速度重新定向，并用 Perfetto 与 JankStats 看动画期间的帧耗时与重组次数",
        ],
        answer: 3,
        explanation:
          "保留速度才谈得上连续，spring 比 tween 更适合被中途打断的交互。帧耗时与重组次数能把观感变成可比较的数字。",
      },
    ],
  },

  "compose-testing": {
    title: "场景：CI 上的 UI 测试隔三差五变红",
    scenario:
      "结账流程的 Compose 测试在本地稳定，CI 上偶发失败：等待网络返回用了固定 sleep，页面上有无限旋转的进度条，断言又写在 testTag 上；还有一处用当前时间做断言，跨零点运行时结果不同。团队希望保持覆盖的前提下把单次执行压到十秒以内，目前跑完要四十秒，CI 容器里也没有硬件加速。需要把空闲判定、帧时钟与协程时间分开处理，用 Hilt 替换依赖，并把语义树当作断言面而不是测试专用标记。",
    questions: [
      {
        q: "同一份用例在 CI 上时好时坏，最可能的机制解释是？",
        options: [
          "CI 机器没有 GPU，Compose 无法完成渲染",
          "testTag 在 release 变体被移除，查询必然失败",
          "固定 sleep 与无限动画破坏了空闲判定，waitForIdle 可能提前返回或迟迟不返回，断言依赖了时序",
          "createComposeRule 不支持协程，必须换成 Espresso",
        ],
        answer: 2,
        explanation:
          "空闲由待重组、待布局、待绘制与所有 IdlingResource 共同决定，无限动画会让它永远不空闲。sleep 与真实进度之间没有稳定对应关系。",
      },
      {
        q: "要让用例在本地与 CI 上同样可重复，哪种做法最有效？",
        options: [
          "把 sleep 从两秒加到十秒，给足等待时间",
          "关闭所有动画后继续用 sleep，因为时钟不可控",
          "把断言全部改成截图比对，绕开时序问题",
          "关闭 autoAdvance 后手动推进 mainClock，把无限动画换成可控状态，用 HiltTestApplication 替换网络绑定",
        ],
        answer: 3,
        explanation:
          "手动推进帧时钟让渲染与断言解耦，替换绑定消除真实网络的不确定性。加长等待只会把偶发变成更慢的偶发。",
      },
      {
        q: "测试分层怎么切，才既不重复也不漏？",
        options: [
          "ViewModel 与 reducer 用纯 JVM 测试覆盖状态迁移，Compose 测试只断言语义与交互，截图测试单独守视觉回归",
          "全部逻辑放进 UI 测试，覆盖最接近真实",
          "只保留截图测试，视觉正确即说明功能正确",
          "用 monkey 随机点击替代所有断言",
        ],
        answer: 0,
        explanation:
          "状态迁移用纯 JVM 测试最快最稳，UI 测试守住交互契约，截图守住像素。三者覆盖的目标不同，不能相互替代。",
      },
    ],
  },

  "compose-accessibility": {
    title: "场景：商品卡片读屏逐字朗读且顺序错乱",
    scenario:
      "商品卡片由标题、价格、评分星标和加入按钮组成，TalkBack 会把每段文本单独聚焦，星标因为是自绘图形完全不发声；右下角浮动按钮在遍历时排到了卡片中间，右上角的限时折扣标签对比度也偏低。运营希望整张卡片一次朗读完，加入按钮仍能单独聚焦，验收要用读屏完成一次加购，读屏用户现在完成一次加购要十几步。要处理语义合并、自绘控件的状态暴露与组内遍历顺序，而不是给每个节点补 contentDescription。",
    questions: [
      {
        q: "卡片被拆成多个焦点、星标完全无声，根因是哪一项？",
        options: [
          "Compose 的语义树默认关闭合并，只能靠代码逐个设置",
          "没有设 mergeDescendants，父节点与子文本各自成为可聚焦单元，自绘星标又没有语义节点",
          "TalkBack 会忽略 Compose 的语义树，只读原生 View 树",
          "缺少 contentDescription 导致框架拆分了已有节点",
        ],
        answer: 1,
        explanation:
          "合并决定焦点粒度，绘制决定有没有节点，两件事都不在 contentDescription 上。补文案会让朗读重复，而不是恢复一个焦点。",
      },
      {
        q: "自绘评分控件要能被读屏读出并调整，哪种写法成立？",
        options: [
          "给整张卡片加一个 contentDescription，把评分写进文案",
          "把星标换成图片资源，读屏就会自动识别",
          "用 clearAndSetSemantics 清空图形语义，暴露 progressBarRangeInfo 与可调节动作，让读屏能改值",
          "把该区域设成不参与无障碍，避免读错",
        ],
        answer: 2,
        explanation:
          "自绘内容必须显式提供值与动作，clearAndSetSemantics 是清空后重建，不是叠加。隐藏节点等于让这部分功能对读屏用户消失。",
      },
      {
        q: "怎样验证无障碍质量，才能既进 CI 又覆盖真实任务？",
        options: [
          "用 TalkBack 听一遍，能读出来就算通过",
          "跑 lint 的 contentDescription 检查即可",
          "把遍历顺序写成固定列表，不依赖几何位置",
          "AccessibilityChecks 或 ATF 做门禁抓触摸目标与对比度，再用 TalkBack 手测任务完成度与朗读顺序",
        ],
        answer: 3,
        explanation:
          "自动检查适合做规则门禁，能稳定拦住触摸目标过小之类的问题。语义是否可完成任务，只能靠读屏实测判断。",
      },
    ],
  },

  "compose-adaptive": {
    title: "场景：平板双栏下选中项丢失且返回退出",
    scenario:
      "邮件应用在平板上是列表加详情双栏，折叠屏展开后详情栏突然消失、选中项回到第一条；窄屏切宽屏时返回键直接退出应用。列表用 LazyColumn 承载，详情页有自己的 ViewModel，两者都在 Activity 里被创建。问题同时牵扯断点在哪里计算、选中状态归谁持有，以及导航形态切换时回退栈是否只有一份。设计团队给出的验收标准是任意姿态下选中项不丢、返回逐层回退，窗口从分屏拖到全屏时同样复现。",
    questions: [
      {
        q: "折叠屏展开后选中项丢失、侧栏消失，根因是哪一项？",
        options: [
          "WindowSizeClass 只反映设备分类，折叠屏不会改变它",
          "ListDetailPaneScaffold 不支持折叠屏，必须自己实现布局",
          "详情页的 ViewModel 在配置变更时被销毁",
          "选中项由页面内 remember 持有，尺寸变化触发重建时身份漂移；断点又可能在叶子节点各自计算，两侧判断不一致",
        ],
        answer: 3,
        explanation:
          "窗口尺寸变化会走重建路径，页面内状态无法自然存活。断点分散计算会让同一帧里两个组件对宽窄得出不同结论。",
      },
      {
        q: "宽窄两套布局要共用一份回退栈，哪种方案正确？",
        options: [
          "断点在根层算一次向下传，选中项放进 ViewModel，宽窄布局共用同一个 NavController 与回退栈",
          "为每种断点各建一个 NavController，互不干扰",
          "在每次组合里读 LocalConfiguration，保证拿到实时值",
          "把选中项存进单例，避免重建时丢失",
        ],
        answer: 0,
        explanation:
          "断点只应决策一次，避免同帧不一致；回退栈全局一份才谈得上返回语义。各建一套 NavController 会让返回行为分裂。",
      },
      {
        q: "这类页面的验证应该怎么设计？",
        options: [
          "在平板模拟器上手点一遍，看起来正常即可",
          "只测 compact 断点，其余断点复用同一套逻辑",
          "跑断点矩阵并伪造 FoldingFeature 覆盖姿态，断言配置变更后选中项与回退栈不变",
          "看布局是否报错，不报错即通过",
        ],
        answer: 2,
        explanation:
          "断点与姿态是两组独立变量，需要组合覆盖。配置变更后状态与回退栈是否保持，是这类页面最核心的断言。",
      },
    ],
  },

  "compose-remember-keys": {
    title: "场景：搜索历史重排后勾选跑到别的条目",
    scenario:
      "搜索历史支持多选删除，用户勾选第三条后新增一条历史，勾选标记跳到新条目上；另一个页面把整个 UiState 当作 remember 的 key，任何字段变化都让缓存重建。搜索页还有一层吸顶的筛选栏，展开收起会改变列表的起始位置，位置身份更容易漂移；删除历史后下标整体前移，线上反馈集中在低端机，复现步骤往往说不清。要区分位置身份与数据身份，理解 key 与 remember(key) 的职责差异，并明确 rememberSaveable 能存什么。",
    questions: [
      {
        q: "勾选状态跟着下标走、不跟数据走，根因是哪一项？",
        options: [
          "循环里直接用 remember，槽位按位置复用，列表插入后身份整体后移，状态留在原下标",
          "MutableState 的 equals 不比较布尔值，勾选被忽略",
          "LazyColumn 的 key 必须与 remember 的 key 一致，否则编译失败",
          "rememberSaveable 在进程重建时恢复了旧下标",
        ],
        answer: 0,
        explanation:
          "位置身份在列表增删时会漂移，槽位被新数据复用。把 key 绑定到数据 id 上，身份才跟着数据走。",
      },
      {
        q: "要让这段子树的状态跟随条目而不是位置，应该怎么改？",
        options: [
          "把勾选状态存进全局单例，按标题查找",
          "每次列表变化时手动清空所有勾选",
          "给每个条目加 testTag，用 tag 作为身份",
          "用 key(条目 id) 包住这段子树让身份跟随数据，或用 remember(id) 显式声明 key 变化即重建",
        ],
        answer: 3,
        explanation:
          "key 改变子树在 SlotTable 里的身份，remember(key) 改变槽位的失效条件，两者解决的层次不同。tag 只是查找标记，不参与身份。",
      },
      {
        q: "怎么验证状态身份在重排与重建后都正确？",
        options: [
          "反复插入删除，观察是否复现",
          "重排数据后断言勾选跟随 id 而不是下标，并用 StateRestorationTester 验证保存恢复后的身份",
          "打印 remember 的返回类型，确认缓存生效",
          "把 key 改成随机数，保证每次重建",
        ],
        answer: 1,
        explanation:
          "断言要绑定数据 id，才能与顺序解耦；StateRestorationTester 复现保存后重建的路径。随机 key 会让状态每次都丢。",
      },
    ],
  },

  "compose-derived-state": {
    title: "场景：滚动显隐悬浮按钮抖动与按钮误启用",
    scenario:
      "商品列表滚动时回到顶部按钮频繁闪烁，输入框的提交按钮在内容合法后仍偶尔灰一下。代码里直接写了 firstVisibleItemIndex 大于阈值，又在 derivedStateOf 里做字符串格式化与网络判断。两个页面都跑在中低端机上，滚动时帧耗时接近预算上限，回到顶部按钮还带一个渐显动画。需要判断哪些派生该留在组合、哪些该交给 ViewModel 的流处理。阈值判断本身还在组合里做字符串格式化，两处叠加让失效次数翻倍。",
    questions: [
      {
        q: "按钮闪烁的根因是哪一项？",
        options: [
          "firstVisibleItemIndex 变化太频繁，Compose 无法处理这种频率",
          "derivedStateOf 只计算一次，之后不再随上游更新",
          "派生值在组合里直接读取上游 State，上游每帧变化都让读取者失效，阈值判断没有折叠成低频输出",
          "LazyListState 不是 State，读取它不会触发重组",
        ],
        answer: 2,
        explanation:
          "失效跟着读取关系走，读在组合里就等于每帧订阅。derivedStateOf 的价值是把高频输入折叠成低频输出，而不是加快计算。",
      },
      {
        q: "哪些该留在组合、哪些该交给 ViewModel，怎么切？",
        options: [
          "把所有派生都改成 derivedStateOf，包括需要协程的请求",
          "高频输入低频输出用 derivedStateOf 折叠，需要防抖或副作用的用 snapshotFlow 落到 ViewModel，重活不放派生",
          "在派生里加 sleep 做节流，保证下游少更新",
          "把派生结果写回 mutableStateOf，形成双向同步",
        ],
        answer: 1,
        explanation:
          "derivedStateOf 只适合纯计算，可能被多次求值且没有生命周期。需要协程、防抖与跨页面共享的，属于 ViewModel 的职责。",
      },
      {
        q: "要怎么证明失效次数确实下降了？",
        options: [
          "滚动时肉眼看按钮是否还闪",
          "统计代码里 derivedStateOf 的数量",
          "把阈值从八改成十，看是否还闪",
          "用 snapshotFlow 计数下游失效次数，配合单帧 recompose 次数对比改造前后",
        ],
        answer: 3,
        explanation:
          "失效次数是可观测的量化指标，snapshotFlow 正好能在状态变化侧计数。数量与阈值调整都说明不了失效传播的范围。",
      },
    ],
  },

  "compose-intrinsics": {
    title: "场景：双列卡片的分隔线高度对不齐",
    scenario:
      "一行两列卡片中间有一条竖分隔线，右侧文案可能换行，要求分隔线与较高一侧等高；当前用 height(IntrinsicSize.Min) 后列表滚动明显变慢，自定义 Layout 里分隔线高度还是零。列表还要求卡片等高等宽，上线前需要在低端机上确认滚动帧率没有回退。要理解 intrinsic 查询的递归代价、必须覆写的方法，以及可滚动容器里为什么问不到答案。分隔线用背景绘制还要处理圆角与颜色，两列卡片的文案长度差异很大。",
    questions: [
      {
        q: "自定义 Layout 里分隔线高度为零，根因是哪一项？",
        options: [
          "IntrinsicSize.Min 只对 Row 生效，放在 Column 里必须换成 Max",
          "自定义 Layout 没有覆写 minIntrinsicHeight，基类返回零，父层据此得到零高度",
          "分隔线的背景没有设颜色，测量阶段被跳过",
          "height 与 fillMaxHeight 冲突，后者覆盖了前者",
        ],
        answer: 1,
        explanation:
          "intrinsic 查询沿 Modifier 链递归到 Layout，未实现就按零处理。背景色只影响绘制，与测量无关。",
      },
      {
        q: "在成本与正确性之间，哪种处理最合理？",
        options: [
          "优先用固定行高、weight 或背景绘制分隔线；必须用 intrinsic 时收窄子树范围，并接受一次额外测量遍历",
          "把所有列表项都套上 IntrinsicSize.Min，统一行为",
          "在 LazyColumn 上请求 intrinsic，让框架缓存结果",
          "给分隔线设置 requiredHeight，绕过测量协商",
        ],
        answer: 0,
        explanation:
          "intrinsic 的代价是递归预测量，范围越大越贵。可滚动容器不支持这种查询，requiredHeight 则直接破坏约束协商。",
      },
      {
        q: "要确认分隔线高度正确且没有多测，看什么？",
        options: [
          "检查代码里是否还出现 IntrinsicSize 关键字",
          "在 Lazy 项里打印 intrinsic 值，非零即正确",
          "Layout Inspector 看两侧实际高度与约束来源，Perfetto 对比加 intrinsic 前后的测量耗时",
          "把屏幕旋转一次，布局不错位即通过",
        ],
        answer: 2,
        explanation:
          "高度正确性与测量成本要分别验证，前者看尺寸与约束来源，后者看测量阶段耗时。关键字是否存在与结果无关。",
      },
    ],
  },

  "compose-subcompose": {
    title: "场景：宽屏才组合的批注面板状态串位",
    scenario:
      "阅读器在宽屏时右侧显示批注面板，窄屏时不组合；实现用 SubcomposeLayout 按可用宽度决定是否 subcompose，slotId 用了自增序号，窗口拉伸后批注输入框的内容跑到别的槽里，测量次数还会暴涨。面板里有一个可编辑输入框和一个表情选择器，面板宽度还会影响选择器的列数，窗口从八百 dp 拉到一千二百 dp 时问题最明显，测量次数与槽位数量要分开看。要判断该不该在测量期组合，以及 slotId 与状态生命周期的关系。",
    questions: [
      {
        q: "窗口拉伸后批注内容跑到别的槽位，根因是哪一项？",
        options: [
          "subcompose 的内容不支持 remember，状态本来就不该放在里面",
          "宽窄切换时 Composition 被整体销毁，属于预期行为",
          "SubcomposeLayout 必须在主线程之外调用",
          "slotId 用自增序号，窗口变化后同一 id 对应的内容变了，旧槽位被复用或残留，状态跟着错位",
        ],
        answer: 3,
        explanation:
          "slotId 是子组合的身份，内容与身份必须稳定对应。复用或残留的槽位会把上一次的状态带给新内容。",
      },
      {
        q: "这段实现要不要保留 SubcomposeLayout，怎么判断？",
        options: [
          "slotId 绑定稳定的业务标识，能用普通 Layout 加约束推导的就不要用 SubcomposeLayout",
          "把所有子内容都提前组合，靠可见性控制显示",
          "在 subcompose 内容里读写尺寸相关状态，保证同步",
          "把 slotId 改成随机数，避免复用",
        ],
        answer: 0,
        explanation:
          "测量期组合只有在尺寸必须由已测内容决定时才值得，普通约束推导能解决就该用普通 Layout。随机 id 会让状态每次都重建。",
      },
      {
        q: "测量次数暴涨这类问题，怎么验证并定位？",
        options: [
          "拖动窗口宽度，看是否复现",
          "统计单帧 subcompose 与测量次数，断言宽窄切换后状态跟随业务标识，并用 Layout Inspector 看槽位归属",
          "只看首帧截图是否正确",
          "把 SubcomposeLayout 换成 Column，视觉一致即通过",
        ],
        answer: 1,
        explanation:
          "测量次数与槽位归属是两个独立证据，能区分是重复测量还是身份错位。视觉一致掩盖不了状态与成本问题。",
      },
    ],
  },

  "compose-navigation-typesafe": {
    title: "场景：多模块重构后路由参数静默丢失",
    scenario:
      "团队把字符串路由改成类型安全路由，详情页偶尔拿不到商品 id，深链打开时直接崩在参数还原；另有同事把整个商品对象序列化进路由，低端机上跳转明显变慢。导航图由三个 feature 模块各自贡献，路径与参数名散落在各处，灰度期间崩溃率上升到千分之三。要从编译期契约、参数序列化边界与多模块依赖方向三处一起收口。另有用户反馈参数被截断，日志里只剩一半的 id。",
    questions: [
      {
        q: "参数丢失与深链崩溃，根因落在哪一环？",
        options: [
          "类型安全路由不支持可空参数，缺失属于设计限制",
          "NavController 在配置变更时会清空 arguments",
          "字符串路由的拼写与参数名错误要到运行期才暴露，可选与必填混在模板里；改成类型路由时又漏了默认值与 NavType 注册",
          "hiltViewModel 会覆盖 SavedStateHandle 里的原始参数",
        ],
        answer: 2,
        explanation:
          "字符串路由把校验推迟到运行期，类型路由把参数变成构造契约，但自定义类型仍需注册才能还原。默认值缺失会被当成必填。",
      },
      {
        q: "路由契约该怎么放，才能既类型安全又不拖慢跳转？",
        options: [
          "把 @Serializable 的 route 类放在独立导航契约模块，feature 只依赖契约，自定义类型注册 NavType，路由只传 id 等轻量值",
          "把对象转成 JSON 塞进路由，避免定义 NavType",
          "在 route 类里放业务方法与回调，减少参数数量",
          "把所有参数都设成 String，运行期再解析",
        ],
        answer: 0,
        explanation:
          "契约模块让 feature 之间不互相依赖，轻量参数避免 Bundle 膨胀。JSON 与全字符串方案只是把类型问题推迟到运行期。",
      },
      {
        q: "这套改造要怎么验证才算过关？",
        options: [
          "手动跳转几次，能打开页面即可",
          "编译期检查路由构造，深链与进程重建各跑一遍断言参数还原，并检查 SavedStateHandle 的体积",
          "只跑单元测试，UI 跳转不必覆盖",
          "看导航图生成的文件大小是否变小",
        ],
        answer: 1,
        explanation:
          "编译期能拦下拼写与类型错误，还原路径必须覆盖深链与重建。体积检查能发现把大对象塞进参数的退化。",
      },
    ],
  },

  "compose-hilt-scopes": {
    title: "场景：列表页与详情页串页且返回后数据脏",
    scenario:
      "订单列表与订单详情都注入了同一个 ViewModel，用户从列表点进详情改了筛选，返回列表看到的是详情页的条件；另一个页面在 Composable 里 remember 了一个 ViewModel，旋转后实例与 owner 对不上。订单详情还需要一个只在本次流程内有效的草稿，用户返回列表再进来时希望保留；测试环境用同一个 Activity 承载所有页面，串页更难发现，断言要落在实例身份上。要顺着 owner 链判断实例归属，并区分配置变更与进程死亡的恢复边界。",
    questions: [
      {
        q: "返回列表后看到详情页的筛选条件，根因是哪一项？",
        options: [
          "hiltViewModel 解析最近的 LocalViewModelStoreOwner，页面 ViewModel 被提升到 Activity 作用域后，返回栈中多个页面共享同一份状态",
          "Hilt 默认给每个注入点创建新实例，导致状态不一致",
          "NavBackStackEntry 不实现 ViewModelStoreOwner，状态只能存在 Activity",
          "remember 的 ViewModel 会被 Hilt 重复注入并覆盖原实例",
        ],
        answer: 0,
        explanation:
          "作用域跟着 owner 走，同一 owner 下多次调用返回同一实例。把页面级状态提到 Activity，就等于让整个返回栈共享。",
      },
      {
        q: "确实需要跨页面共享时，哪种做法边界最清楚？",
        options: [
          "所有页面统一用 Activity 作用域，简单一致",
          "在 Composable 里直接 new 一个 ViewModel，避免共享",
          "把状态改成全局单例，退出登录时清理",
          "默认留在 destination 作用域，需要跨页面时显式用 graph 作用域或 getBackStackEntry 指定 owner，非 ViewModel 依赖走 EntryPoint",
        ],
        answer: 3,
        explanation:
          "默认最小作用域，共享时显式声明，实例归属才可推理。单例与手动 new 都绕开了 Hilt 的销毁时机。",
      },
      {
        q: "怎样验证实例确实归属正确的 owner？",
        options: [
          "断言不同 destination 拿到不同实例、同一 owner 多次调用拿到同一实例，并用 StateRestorationTester 覆盖重建",
          "在页面上打印哈希值，相同即说明正确",
          "只要旋转后不崩溃就算通过",
          "用 lint 检查 hiltViewModel 的调用位置",
        ],
        answer: 0,
        explanation:
          "实例身份要按 owner 分组断言，正反两个方向都要覆盖。哈希相同只能说明拿到同一对象，说明不了它属于谁。",
      },
    ],
  },

  "compose-viewmodel-state": {
    title: "场景：旋转屏幕后重复弹窗与重复跳转",
    scenario:
      "支付结果页在旋转后重复弹出成功提示，返回上一页时又自动跳到结果页；团队把所有东西塞进一个可变 UiState，加载、错误、弹窗标记与导航目标混在一起。页面还依赖一个一次性的埋点事件，失败时要弹重试对话框，首帧会短暂显示上一次的订单金额。要划清 State 与 Event 的边界，理解重放语义与生命周期感知收集的差别，以及首帧初始值的影响。深色模式与分屏下同样会复现，首帧还会闪一下旧数据。",
    questions: [
      {
        q: "旋转后重复弹窗，根因是哪一项？",
        options: [
          "StateFlow 没有当前值，重新订阅时补发了旧值",
          "一次性事件被放进 UiState，配置变更后重新收集会重放该状态，渲染又触发一次副作用",
          "collectAsStateWithLifecycle 在旋转时会重复发送同一事件",
          "Channel 的缓冲区太小，事件被重复投递",
        ],
        answer: 1,
        explanation:
          "状态本应幂等，事件放进状态就会被重放。StateFlow 有当前值且可重放，正是它不适合一次性事件的原因。",
      },
      {
        q: "要同时解决重放与后台收集，哪种组合最合适？",
        options: [
          "把事件改成 StateFlow，保证不丢",
          "在 UiState 里加一个已展示的布尔标记",
          "用 replay 大于零的 SharedFlow，让新订阅者补看",
          "状态用不可变单一 UiState，事件走 Channel 或 replay 为零的 SharedFlow，界面用 collectAsStateWithLifecycle 收集",
        ],
        answer: 3,
        explanation:
          "事件通道不重放，生命周期感知收集只在可见时消费。布尔标记只能压住一次，换一个入口又会重放。",
      },
      {
        q: "这类页面要验证哪些点，才算覆盖了边界？",
        options: [
          "旋转与重订阅各跑一遍，断言事件只消费一次、UiState 幂等，并检查 stateIn 初始值是否造成首帧闪烁",
          "手动旋转三次，没崩就算通过",
          "只看首次进入页面的表现",
          "统计 ViewModel 的字段数量是否减少",
        ],
        answer: 0,
        explanation:
          "重放与首帧都只在特定路径暴露，必须显式构造。字段数量与行为正确性没有因果关系。",
      },
    ],
  },

  "compose-modularization": {
    title: "场景：拆模块后列表开始掉帧",
    scenario:
      "单体应用按 feature 拆成 api 与 impl 后构建变快，构建时间从十二分钟降到四分钟，团队不愿回退这次拆分；但商品列表滚动掉帧，编译器报告显示跨模块的模型类型全部是 unstable。列表卡片分散在多个 feature 模块里，另外两个模块的 Compose 编译器插件版本还不一致，偶尔出现行为差异。要在编译边界、稳定性声明与版本对齐之间做取舍。列表卡片的模型同时被首页与搜索页引用，改一处要动三个模块。",
    questions: [
      {
        q: "拆分完成后列表掉帧，最可能的机制解释是？",
        options: [
          "跨模块时编译器看不到内部实现，稳定性推断更保守，模型被判 unstable 后 composable 失去跳过能力",
          "模块化后 R8 无法内联，所有调用都退化成反射",
          "api 与 impl 的拆分让 Compose 运行期多了一层代理对象",
          "跨模块的 composable 一律不允许跳过，与稳定性推断无关",
        ],
        answer: 0,
        explanation:
          "稳定性推断需要看字段，跨模块只剩公开签名，推断自然更保守。跳过能力缺失会把局部更新放大成整段重组。",
      },
      {
        q: "既要保留拆分又要恢复跳过，哪种做法可控？",
        options: [
          "把所有模型放回 app 模块，放弃拆分",
          "给每个类都加 @Stable，不做任何约束",
          "用稳定性配置文件或 @Immutable 显式声明并承担 equals 约定，同时用约定插件统一 Kotlin 与 Compose 编译器版本",
          "关闭 strong skipping，绕开稳定性问题",
        ],
        answer: 2,
        explanation:
          "显式声明等于向编译器作保证，必须配套不可变约定；版本统一避免插件行为漂移。滥用注解会把风险转成不更新事故。",
      },
      {
        q: "怎么验证拆分没有引入性能退化？",
        options: [
          "看模块数量与构建时间的变化",
          "只跑单元测试，通过即可",
          "对比 APK 体积的变化",
          "读编译器报告里的 unstable 类型与 skippable 函数，再用 Macrobenchmark 对比拆分前后的帧指标",
        ],
        answer: 3,
        explanation:
          "编译器报告给出静态证据，帧指标给出运行时证据，两者要对得上。构建时间与体积说明不了重组行为。",
      },
    ],
  },

  "compose-screenshot-testing": {
    title: "场景：CI 上截图 diff 整片错位",
    scenario:
      "设计系统组件接入截图测试后，CI 上的 diff 经常是整段文本重排，本地永远通过；把阈值放宽后又漏掉真实的间距回归。组件库里既有纯 Compose 组件，也有包装原生 View 的组件，CI 跑在无头容器里，只装了系统默认字体。团队还要决定用 JVM 渲染还是 Robolectric，以及基准图该不该自动更新。核心是固定渲染条件、处理字体回退，并定好覆盖策略。上一次合并还漏掉了深色模式下的对比度回归，基准图评审也流于形式。",
    questions: [
      {
        q: "CI 上出现整段文本重排，根因是哪一项？",
        options: [
          "没有 GPU 的机器上 Compose 渲染结果必然不同",
          "基准图分辨率过高，比对算法自动缩放导致偏移",
          "CI 缺少应用字体发生回退，字宽变化让整段文本重排，密度与 Locale 也没有固定",
          "JVM 渲染方案只能在真机运行，CI 环境本身不合法",
        ],
        answer: 2,
        explanation:
          "字体回退改变字宽，重排会被放大成整体错位；密度与 Locale 决定换行位置。渲染后端差异通常表现为抗锯齿级别的细微差别。",
      },
      {
        q: "基准图的更新策略，哪种在工程上可持续？",
        options: [
          "把阈值调到能过为止，避免打扰开发",
          "在 CI 上每次失败自动更新基准图，保持流水线绿色",
          "放弃截图测试，只保留语义断言",
          "固定设备尺寸、密度、Locale 与字体缩放并关闭动画，阈值只吸收抗锯齿差异，基准图变更必须人工评审",
        ],
        answer: 3,
        explanation:
          "基准图是断言而不是产物，自动更新等于取消断言。阈值只能吸收渲染噪声，掩盖不了真实布局变化。",
      },
      {
        q: "覆盖范围怎么定，才既有收益又不拖慢流水线？",
        options: [
          "优先覆盖设计系统原子组件的亮暗主题、关键页面空态与错误态、出过事故的页面，并与语义测试互补",
          "给每个组件都截图，覆盖率越高越好",
          "只截首屏，滚动与弹窗不必覆盖",
          "截图通过后删除语义测试，避免重复验证",
        ],
        answer: 0,
        explanation:
          "截图成本高、维护重，应聚焦视觉风险最高的地方。语义测试管行为与无障碍，与像素断言互补而非互斥。",
      },
    ],
  },

  "compose-baseline-profiles": {
    title: "场景：首帧慢，profile 只覆盖启动",
    scenario:
      "应用首帧比竞品慢两百毫秒，团队加了 Baseline Profile 后冷启动有改善，但进入商品列表仍然掉帧，滚动时明显在解释执行；profile 文件是半年前生成的，规则里还有些类被 R8 改名。首屏包含首页、列表与详情三条主要路径，其中详情页冷启动最慢，团队每两周发一次版。要判断收益边界，重采关键旅程，并确认线上真正生效。灰度包与全量包的启动数据差异很大，结论难以复现，发布检查单里要写清验证方式。",
    questions: [
      {
        q: "冷启动有改善但滚动仍慢，最合理的解释是？",
        options: [
          "Baseline Profile 只对 debug 构建生效，release 下无效",
          "profile 只覆盖启动路径，滚动与点击涉及的 composable 与 Modifier 链没有被预编译，热点迁移后旧规则逐渐失效",
          "ART 只在安装时编译一次，运行时无法再做优化",
          "Compose 生成的代码不能被 AOT 编译，只能长期解释执行",
        ],
        answer: 1,
        explanation:
          "profile 是一份方法清单，覆盖到哪就收益到哪。代码演进后热点迁移，半年前的清单自然对不上现在的关键路径。",
      },
      {
        q: "要让滚动也进入编译范围，哪种做法正确？",
        options: [
          "手工编辑 profile 文件，把列表相关的类全部补进去",
          "只采集更长的启动过程，覆盖更多类",
          "关闭 R8 混淆，保证类名与规则一致",
          "用 BaselineProfileRule 在受控设备上跑真实旅程采集，规则入库并随版本重采，校验类名能经受混淆",
        ],
        answer: 3,
        explanation:
          "旅行越接近真实用户，覆盖的方法越有价值，且必须在受控设备上采集。手写清单无法知道真实的调用路径。",
      },
      {
        q: "怎么确认 profile 真的生效并带来收益？",
        options: [
          "看 profile 文件的体积是否变大",
          "在低端机上反复冷启动，取最快的一次",
          "对拍 CompilationMode.None 与 Partial 下的启动与帧指标，并用 ProfileInstaller 日志确认线上生效",
          "只统计首帧时间，不看滚动",
        ],
        answer: 2,
        explanation:
          "两种编译模式对拍才能隔离 profile 的贡献，安装日志能确认规则被采用。取最快一次与只看首帧都会得出片面结论。",
      },
    ],
  },

  "compose-gestures": {
    title: "场景：横滑 Pager 里的纵向列表抢事件",
    scenario:
      "首页用横向 Pager 承载多个纵向列表，用户斜着滑动时两个方向同时位移，松手后列表停不住；自研的拖动卡片在按下阶段就 consume，导致点击与长按全部失效。首页顶部还有一条可横向滑动的运营位，与 Pager 方向相同，卡片拖动的设计又要求长按后进入编辑态。现有实现里 slop 用默认值，速度追踪没有开启。要理清一次手势的所有权、slop 与速度追踪，以及嵌套滚动的距离分配。斜滑时两个识别器同时响应，冲突更明显。",
    questions: [
      {
        q: "斜滑时两个方向同时位移，根因是哪一项？",
        options: [
          "Pager 与列表方向不同，框架本应自动分流",
          "pointerInput 的 block 是普通函数，重组时会重复注册",
          "nestedScroll 只能处理同方向嵌套",
          "内层在越过 slop 之前就开始位移或过早消费事件，外层收不到剩余距离，所有权没有定义清楚",
        ],
        answer: 3,
        explanation:
          "方向不同不代表互不干扰，谁先消费决定谁拥有这次手势。slop 是判断意图的阈值，越过之前不应该产生位移。",
      },
      {
        q: "既要保留点击又要支持嵌套滚动，哪种实现正确？",
        options: [
          "在 down 阶段就 consume，保证内层优先响应",
          "用 awaitEachGesture 管完整手势，slop 之后才 consume，嵌套滚动交给 nestedScroll 的 pre 与 post 分配剩余距离",
          "在手势里手写父容器的偏移量，绕过嵌套滚动",
          "两个方向各加一个拖动识别器，谁先响应算谁的",
        ],
        answer: 1,
        explanation:
          "按下即消费会让点击与长按识别器收不到事件。手写父容器偏移等于放弃嵌套滚动的分配协议。",
      },
      {
        q: "手势与可达性的验证应该包含什么？",
        options: [
          "断言触摸目标不小于 48dp、滑动有可点击的替代路径，并用注入事件的手势测试覆盖斜滑与边界",
          "在真机上用手指多滑几次，感觉顺手即可",
          "只看点击是否还有回调",
          "把 slop 调到最大，避免误触",
        ],
        answer: 0,
        explanation:
          "手势是可达性的一部分，触摸目标与替代路径都要能断言。主观手感无法覆盖斜滑、边界与嵌套场景。",
      },
    ],
  },

  "compose-window-insets": {
    title: "场景：edge-to-edge 之后输入框被键盘挡住",
    scenario:
      "从 Android 15 起 edge-to-edge 成为默认，输入框被键盘挡住、页面又出现双倍留白；根布局写死了状态栏高度的 padding，Scaffold 已经消费过 safeDrawing，子层又加了一次。键盘弹出时列表还会整体跳动，横屏与分屏下留白的方向也不一样，折叠屏展开后输入框又被新的遮挡物盖住，用户在连续输入时最容易察觉。要理清 insets 的消费与传递、imePadding 与 adjustResize 的关系，以及多窗口下的动态变化。验收要覆盖三种窗口形态，留白与遮挡都要断言。",
    questions: [
      {
        q: "页面出现双倍留白，根因是哪一项？",
        options: [
          "Scaffold 已经消费 safeDrawing 并通过 paddingValues 交还，子层又按写死的高度补了一次 padding，导致重复让位",
          "edge-to-edge 会让内容无法延伸到系统栏，留白是系统强制加的",
          "safeDrawing 与 safeContent 的差值就是双倍留白的来源",
          "imePadding 会把键盘高度写进布局状态，键盘收起后仍保留空白",
        ],
        answer: 0,
        explanation:
          "insets 可被消费，父层消费后子层读到的值会扣减。写死高度既绕过了消费，也无法适配不同机型。",
      },
      {
        q: "键盘遮挡与动态 insets 应该怎么处理？",
        options: [
          "把 adjustResize 关掉，让页面自己监听键盘高度",
          "在根布局写死一个足够大的底部 padding，覆盖大多数机型",
          "让 insets 只被消费一次，输入区域用 imePadding 跟随键盘，并配合 BringIntoView 保证焦点可见",
          "把输入框固定在屏幕顶部，彻底避开键盘",
        ],
        answer: 2,
        explanation:
          "键盘是动态 insets，必须由同一套消费链路处理。写死 padding 在键盘弹出、多窗口与折叠姿态下都会错位。",
      },
      {
        q: "这类适配的验证矩阵应该包含什么？",
        options: [
          "在主流机型上手动看一遍首页",
          "覆盖不同 API 级别、多窗口与折叠姿态，断言内容不被系统栏或键盘遮挡，并用截图守住关键页面",
          "只看深色模式下的显示是否正常",
          "检查布局文件里是否还有写死的 dp 值",
        ],
        answer: 1,
        explanation:
          "insets 随系统版本、窗口形态与姿态变化，必须组合覆盖。写死值检查只是静态线索，证明不了可见性。",
      },
    ],
  },
};
