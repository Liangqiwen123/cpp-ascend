// Native Atlas · Jetpack Compose 领域 · 进阶专题 A
// 六个专题：CompositionLocal、重组作用域、Saver 协议、SlotTable 结构、约束传播、intrinsic 协议。
// 与 jetpack.js、jetpack-plus.js 同一写法：先讲机制与数据结构，再讲失效模式与取舍，最后给可观测性。
// 代码为示意，省略 import 与样板；全部使用普通字符串，不使用模板字面量。

export const JETPACK_PLUS2_A_TOPICS = [
  {
    id: "compose-composition-local",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "CompositionLocal：隐式传参的代价与边界",
    subtitle: "它省掉的是参数列表，代价是依赖关系从签名里消失。",
    minutes: 38,
    difficulty: 3,
    tags: ["CompositionLocal", "staticCompositionLocalOf", "Provider", "重组", "依赖注入"],
    keyPoints: [
      "dynamic local 把读取登记到当前 restart group，值变化只失效读取点；static local 不登记读取，值变化让 Provider 的整个 content 重组。",
      "Provider 只改变子树的取值映射，不创建新的组合作用域；嵌套时取最内层，同层重复提供后者覆盖前者。",
      "current 只能在组合期可靠读取，回调与协程里拿到的是组合期快照，要最新值必须用 rememberUpdatedState 桥接。",
      "默认值是契约而不是兜底：忘记 Provider 时静默返回默认值，UI 降级而不崩溃，是线上最难定位的一类问题。",
      "Local 只适合横切且少变的环境信息，业务状态与一次性事件应走 ViewModel 与显式参数，否则重组范围与依赖关系都不可推理。",
    ],
    sections: [
      {
        type: "p",
        text: "CompositionLocal 解决的问题很具体：主题色、字体缩放、用户身份这类信息要从组合树根部传到很深的位置，逐层显式传参会把每一层的签名都污染成中转站。它把这部分依赖从参数列表里移走，改成一次隐式的环境查找。代价是依赖关系从签名里消失了：读一个 composable 的声明，看不出它依赖哪些环境；改一个 Provider，也看不出会影响哪些节点。要安全地用它，必须知道读取是怎么被记录的、Provider 改变了什么、以及值变化时失效发给谁。真正需要警惕的不是它本身，而是它让「谁依赖了什么」变得不可见。它也不是依赖注入容器：没有注册、没有生命周期、没有作用域校验，只有一个按位置查找的映射。",
      },
      {
        type: "h",
        text: "动态 local 记录读取，静态 local 记录整片",
      },
      {
        type: "p",
        text: "compositionLocalOf 内部持有一个 State，current 的读取发生在哪个 restartable group，那个 group 就被登记为观察者；值变化时只有这些 group 失效。staticCompositionLocalOf 不做读取登记，它假设值几乎不变，因此值变化时直接让 Provider 的整个 content 重组。前者精确，但每次读取都要记一笔；后者便宜，影响面却是整棵子树。读取登记本身很轻，但在一个每帧重组的叶子里连读五个 local，登记与比较就不再是零成本，这也是静态 local 值得存在的原因。选择标准是变化频率：主题、字体缩放、布局方向用 static；登录用户、语言、权限这类运行期会切换的用动态。用反了不会立刻报错，只会表现为局部不刷新，或者读取点频繁失效。",
      },
      {
        type: "code",
        title: "两种 local 的定义、提供与读取",
        language: "kotlin",
        code: "val LocalAccent = staticCompositionLocalOf { Color.Blue }\nval LocalUser = compositionLocalOf<User?> { null }\n\n@Composable\nfun App(user: User?, content: @Composable () -> Unit) {\n    CompositionLocalProvider(\n        LocalAccent provides MaterialTheme.colorScheme.primary,\n        LocalUser provides user,\n        content = content,\n    )\n}\n\n@Composable\nfun Header() {\n    val accent = LocalAccent.current\n    val user = LocalUser.current\n    Text(text = user?.name ?: \"未登录\", color = accent)\n}",
      },
      {
        type: "p",
        text: "Provider 是就近覆盖的映射，不是继承下来的对象。同一个 local 在嵌套 Provider 里取最内层的值；同一层写两次，后者覆盖前者。content 是 lambda，必须被调用而不是提前执行，这也意味着 Provider 的 content 若是每次重组新建的 lambda，子树会整体重组——那是 lambda 不稳定的问题，不是 local 的问题。另一个常见误解是 Provider 会创建新的组合作用域，它不会：读取仍然发生在原来的 group 里，失效范围不变。如果 Provider 的 value 是每次新建且没有重写 equals 的对象，读取者会因为比较不成立而重组；反过来，值相等的 provide 不会触发失效，这一点常被误认为「local 一定会刷新」。所以 provide 的值应当来自 remember 或上游的稳定状态。",
      },
      {
        type: "table",
        headers: ["传参方式", "依赖可见性", "失效粒度", "测试成本", "适用场景"],
        rows: [
          ["显式参数", "签名里可见", "精确到参数读取点", "低，构造入参即可", "有明确层级关系的少数依赖"],
          ["CompositionLocal", "隐式，读时才知道", "动态到读取点，静态到整片", "中，必须包 Provider", "主题、密度、环境能力"],
          ["ViewModel", "通过参数或注入", "精确到读取点", "中，需要假实现", "跨页面共享的业务状态"],
          ["全局单例", "完全隐式", "不可控", "高，需要手动重置", "真正的进程级设施"],
          ["参数加局部覆盖", "局部可见", "精确到参数", "低", "可选能力的开关"],
        ],
      },
      {
        type: "h",
        text: "读取时机：current 是组合期的快照",
      },
      {
        type: "p",
        text: "current 只能在 @Composable 里可靠读取。在点击回调、协程、View 的 onDraw 里读，拿到的不是最新值，而是那次组合读到的快照；某些实现下还会直接抛异常。正确做法是在组合期把值读出来，再捕获进 lambda；需要在长生命周期回调里用最新值，就用 rememberUpdatedState 桥接。更隐蔽的是在 remember 的 init 里读 local：只有首次组合会读，local 变化不会让缓存失效，除非把值作为 key。主题切换后某块颜色不变，多半就是这条路径。把 local 的读取藏进 derivedStateOf 也一样：派生 lambda 若在非组合上下文求值，读到的是当时快照，之后不会因为 local 变化而重算。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "默认值是契约，不是兜底",
        text: "忘记写 Provider 时，current 会静默返回默认值。默认值写成 null 或空集合，UI 会渲染成空白而不是崩溃，线上表现为「某个入口进来没有主题」「用户信息是空的」。给 local 一个能自证的默认值，或者在 debug 构建里断言 Provider 存在。默认值还应是不可变对象，避免多个读取点共享同一个可变实例。另一个信号是同一个值在多个入口各提供一次，说明它其实是页面级参数而不是环境。",
      },
      {
        type: "h",
        text: "什么时候不该用",
      },
      {
        type: "p",
        text: "Local 适合环境类信息：密度、布局方向、是否可见、埋点上下文。不适合业务状态：购物车、播放进度、当前选中的条目。理由有三条：读取点隐式，重组范围难以推断；跨页面共享需要把 Provider 提到足够高的层级，很容易退化成全局可变单例；测试时必须记得包 Provider，忘了就走默认值，测试通过而线上行为不同。一次性事件更不该放 local，它需要消费语义，而 State 的重放会让旋转后重复弹窗。团队层面的约束比个人经验有效：命名统一以 Local 开头、类型不可变、默认值可用、只读或极少写；新增 local 要在评审里说明为什么不能走参数或 ViewModel；读取点尽量放在叶子。如果确实需要全局可变状态，用单例加 StateFlow 并显式订阅，至少依赖是可见的、可测的。团队还应该定期清理不再被读取的 local，它们的默认值与 Provider 会变成无人敢删的遗留物。",
      },
      {
        type: "list",
        items: [
          "在 remember 的 init 里读 local 且不把值当 key，切换后缓存不更新",
          "用 compositionLocalOf 存每秒变化的进度，读取点被高频失效",
          "用 staticCompositionLocalOf 存登录态，切换账号后局部不刷新",
          "默认值给 null，忘记 Provider 时静默渲染空内容",
          "在点击回调里读 current，拿到组合期旧值还不自知",
          "把 NavController 放进 local，导航逻辑散落且无法单测",
          "Provider 的 content 每次新建 lambda，子树跟着整体重组",
          "用 local 传一次性事件，旋转屏幕后重复消费",
          "把 local 当成跨进程的配置存储，重启后全部回到默认值",
          "在 Preview 里不包 Provider，预览效果与真机不一致",
        ],
      },
    ],
    interview: [
      {
        q: "CompositionLocal 和显式传参怎么选？",
        level: "高频",
        a: "看依赖的性质，不看传参的层数。主题、密度、布局方向这类横切且几乎不变的用 local；跨页面共享的业务状态用 ViewModel；只在父子之间传一层的，显式参数最清楚。判断标准是读的人是否需要知道它从哪来：环境值不需要，业务值需要。还有一个现实约束是测试，local 忘了 Provider 会静默走默认值，参数忘了传则编译不过。",
      },
      {
        q: "staticCompositionLocalOf 为什么会让整片内容重组？",
        level: "高频",
        a: "静态 local 不登记读取点，运行期无法知道谁读过它，因此只能在值变化时把 Provider 的 content 整体标记失效，靠重新执行保证所有读取者拿到新值。这是用精度换开销：省掉每次读取的登记与比较，代价是影响面变成整棵子树。它适合主题、字体缩放这类切换频率极低的配置，不适合会随交互变化的用户态。",
      },
      {
        q: "在回调里读 Local 会读到什么？",
        level: "进阶",
        a: "读到的是组合期那次读取的快照。回调执行时不在组合中，current 不会再触发一次查找，也不会登记依赖；值后来变了，回调里的旧引用不会更新。要拿最新值，在组合期用 rememberUpdatedState 桥接，或者把值作为参数传进回调。直接在非组合上下文读 current，在部分实现下还会抛异常。",
      },
      {
        q: "为什么在 remember 里读 local 会导致主题切换不生效？",
        level: "进阶",
        a: "remember 的 init 只在首次组合执行，读取发生在那一刻，之后 local 变化不会让这个缓存失效，因为缓存本身不是读取点。把 local 的值作为 remember 的 key 就能修：key 变化时丢弃重建。更根本的做法是不要在 remember 里读环境值，让读取发生在组合函数体里，由 group 承担依赖登记。",
      },
      {
        q: "新增一个 Local 的评审标准应该是什么？",
        level: "系统",
        a: "四个问题：值是否几乎不变、是否横切多层、默认值是否可用、读取点是否在叶子。四条都满足才允许新增，任一不满足就走参数或 ViewModel。再加两条硬约束：类型不可变、命名统一前缀。评审时还要看 Provider 的位置，放在会频繁重组的父层，会让整棵子树跟着重组。",
      },
      {
        q: "线上出现「某个入口进来没有主题」，如何定位？",
        level: "系统",
        a: "先确认该入口是否绕过了 Provider：深链直达、单独启动的 Activity、单独 setContent 的 ComposeView，都可能不在主题 Provider 之下。再看默认值，若默认值是 null 或空实现，UI 会静默降级而不是崩溃。定位手段是在 Provider 与读取点各打一条日志，或在 debug 构建给 local 加存在性断言。修法是让入口统一走同一个根组合，而不是在每处补 Provider。",
      },
    ],
    quiz: [
      {
        q: "staticCompositionLocalOf 的值变化时，失效范围是？",
        options: [
          "只有读取它的那些 group",
          "Provider 的整个 content",
          "所有使用该类型的页面",
          "不会失效，必须手动刷新",
        ],
        answer: 1,
        explanation:
          "静态 local 不记录读取点，无法精确失效，只能让 Provider 的 content 整体重跑；动态 local 才会精确到读取它的 restart group。",
      },
      {
        q: "在点击回调里读 LocalUser.current，拿到的是？",
        options: [
          "最新值，因为 State 会实时读取",
          "组合期读取的快照，不会随值变化更新",
          "默认值，回调中读取一律返回默认",
          "Provider 的值，同时触发一次重组",
        ],
        answer: 1,
        explanation:
          "回调不在组合中，读取不会登记依赖，也不会重新查找；它沿用组合期的快照。要最新值必须用 rememberUpdatedState 或在组合期取值后捕获。",
      },
      {
        q: "主题切换后某块颜色不更新，最可能的原因是？",
        options: [
          "local 的类型是不可变对象",
          "在 remember 的 init 里读了 local，且没把值当 key",
          "使用了 compositionLocalOf 而不是 static",
          "Provider 的嵌套层级太深",
        ],
        answer: 1,
        explanation:
          "remember 的缓存不是读取点，init 只执行一次；local 变化不会让它失效。把 local 值作为 key 即可，更稳妥的是把读取放回组合函数体。",
      },
    ],
  },
  {
    id: "compose-recomposition-scope",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "重组作用域：失效发给谁，谁就必须重跑",
    subtitle: "重组不是整棵树刷新，而是把失效精确投递给读过它的那几个 group。",
    minutes: 40,
    difficulty: 3,
    tags: ["recomposition", "restart-group", "invalidations", "deferred-read", "stability"],
    keyPoints: [
      "失效的接收者是最近的可重启 group，而不是组件、页面或整棵组合树；谁读，谁被登记。",
      "读取位置决定重组范围：在函数体顶部读 state，整个函数体都是失效范围；下沉到子 composable 才能缩小。",
      "被跳过的 group 不执行函数体但槽位仍在，因此「没重组」不等于「被销毁」，状态不会因跳过而丢失。",
      "延迟读取把 state 的读取挪到 layout 或 draw 阶段，offset、graphicsLayer、drawBehind 都不触发重组。",
      "不稳定参数会让跳过失效：每次新建的 lambda、List 接口类型、含 var 的类，都会把重组范围被动放大。",
    ],
    sections: [
      {
        type: "p",
        text: "线上说「这个页面卡」，多数时候不是绘制慢，而是失效范围过大：一个字符输入让整页重组，一次滚动让整个列表重新执行。Compose 的失效投递是精确的，但它只对「读在哪」负责，不对「该读在哪」负责。把读取放错位置，再多的 remember 也救不回来。这一节从失效的接收者讲起，说清楚重组范围由什么决定，以及哪些手段可以把读取挪出组合阶段。把失效范围当成一等指标，比事后加缓存有效得多。",
      },
      {
        type: "h",
        text: "失效的最小单位是 group",
      },
      {
        type: "p",
        text: "Snapshot 的 apply 之后，Recomposer 把被写过的 State 对应的观察者标为 invalid，下一帧按 scope 重跑。观察者不是组件，而是编译期生成的 restart group：函数体被包进 restart group 的开闭之间，任何在函数体内发生的读取都登记到这一层。同一个 State 被十个叶子读，写一次就有十个 scope 失效，但每个只重跑自己的函数体，兄弟子树不受影响。反过来，一个 State 在页面顶层被读，整页函数体都成了失效范围，即使只有一行文字依赖它。Recomposer 按帧合并失效，同一帧内多次写入只重跑一次，因此批量修改不会放大成本。被跳过的 group 不会重新登记读取，依赖关系保持上一次的结果，这也是跳过必须保证参数等价的原因。",
      },
      {
        type: "p",
        text: "把读取下沉是最便宜的重组优化。父层负责组装结构，叶子各自读自己需要的切片，失效就被限制在叶子里。典型反例是在 Screen 顶部 collectAsState 拿到整个 UiState，再逐字段传给子组件：任何字段变化都让 Screen 重跑，子组件即使能跳过，也要重新比较参数、重建传给它们的 lambda。collectAsState 本身的成本不高，高的是读取位置带来的连锁反应。更彻底的做法是把整个 UiState 拆成多个独立的 State，让每个叶子订阅自己那一个，而不是靠参数切分。父层如果还要把 lambda 传下去，先 remember 化再传，比在子层做 memo 更有效。",
      },
      {
        type: "code",
        title: "读取下沉与延迟读取",
        language: "kotlin",
        code: "// 反例：读取发生在页面顶部，任何字段变化都让整页重跑\n@Composable\nfun Screen(vm: FeedViewModel) {\n    val state by vm.uiState.collectAsState()\n    Header(state.title)\n    Feed(state.items, state.loading)\n}\n\n// 下沉：每个叶子只读自己需要的切片\n@Composable\nfun ScreenScoped(vm: FeedViewModel) {\n    HeaderScoped(vm)\n    FeedScoped(vm)\n}\n\n@Composable\nprivate fun HeaderScoped(vm: FeedViewModel) {\n    val title by vm.title.collectAsState()\n    Text(title)\n}\n\n// 延迟：偏移量只在 layout 阶段读，不经过组合\nBox(Modifier.offset { IntOffset(offsetPx, 0) })",
      },
      {
        type: "table",
        headers: ["读取位置", "失效范围", "触发阶段", "典型写法"],
        rows: [
          ["composable 函数体顶部", "整个函数体", "组合", "val s by state.collectAsState()"],
          ["子 composable 内部", "该子函数体", "组合", "参数传入后在内部读"],
          ["Modifier.offset 的 lambda", "仅布局", "layout", "offset { IntOffset(x, 0) }"],
          ["graphicsLayer 的 lambda", "仅绘制", "draw", "graphicsLayer { alpha = a }"],
          ["derivedStateOf", "读取它的 group", "组合，读取时求值", "派生布尔或计数"],
          ["SideEffect / LaunchedEffect", "不触发重组", "组合成功后", "把执行移出函数体"],
          ["lambda 内读取", "仅该 lambda", "组合", "事件回调里读 state"],
        ],
      },
      {
        type: "h",
        text: "跳过不是免费，参数稳定性决定它是否发生",
      },
      {
        type: "p",
        text: "一个 composable 只有在参数稳定且与上次相等时才会被跳过。稳定由编译器推断：全 val 的 data class、基本类型、函数类型算稳定；List、Map、Set 这类接口类型一律不稳定，因为实现可能是可变的；含 var 的类也不稳定。参数不稳定，子层每次都重跑，哪怕它读的 State 一个都没变。于是出现一种错觉：明明把读取下沉了，为什么还在重组——因为参数把失效带下去了。函数类型在 strong skipping 下会被编译器自动 remember，但前提是它捕获的变量也稳定；捕获了一个新建对象，稳定性照样被破坏。判断稳定性的工具是编译器报告，Compose 编译器插件能输出每个 composable 的可跳过性与每个参数的原因。稳定性的收益是跳过，而跳过只省组合，不省测量与绘制；布局本身很重时，还要配合延迟读取。",
      },
      {
        type: "p",
        text: "过滤、排序、映射这类操作最容易制造不稳定参数。父层把 items.filter { it.unread } 的结果传下去，每次重组都是新的 List，子列表永远无法跳过。两条修法：把过滤放进 ViewModel 的 State，用 derivedStateOf 或 Flow 保证只在输入变化时产出新值；或者让子层接收原始列表，在内部用 remember(items) 计算一次。前者更彻底，后者更局部，选择取决于这份派生是否还有其他读取者。如果这份派生被多个子节点读取，放进 ViewModel 更合适；如果只有一处用，remember(items) 的局部缓存就够了。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "inline 与 @NonRestartableComposable 会把失效冒泡",
        text: "inline composable（比如 Column 的 content）不生成独立的 restart group，它内部的读取登记在调用者身上，失效也就落在调用者。@NonRestartableComposable 显式声明「我不单独重启」，效果类似。两者都只适合极轻的包装函数；套在页面级函数上，等于把所有失效合并成一次整页重跑。把这类包装函数控制在三行以内，是一个可执行的判断标准。",
      },
      {
        type: "h",
        text: "把读取挪出组合阶段",
      },
      {
        type: "p",
        text: "动画、滚动、拖拽这类高频值，最好根本不经过组合。Modifier.offset { } 的 lambda 在 layout 阶段执行，读 State 只让布局失效；graphicsLayer { } 的 lambda 在绘制阶段，连布局都不碰；drawBehind 同理。它们都不触发重组，代价是把成本转移到 layout 或 draw。判断标准是：这个值是否影响兄弟节点的位置。只影响自己绘制的位置或透明度，就用延迟读取；影响兄弟布局，就必须在组合期知道。derivedStateOf 是另一种挪法：把计算推迟到读取时，并用 equals 去重，只有结果真的变了才通知下游。它适合多个 State 派生一个布尔，不适合一次性映射与耗时计算。SideEffect 与 LaunchedEffect 则负责把执行挪出组合，它们在组合成功后运行，而不是让函数体重跑。组合期只做取值与组装，把计算、IO、格式化都推到副作用或 ViewModel，是比任何 remember 技巧都稳的约束。延迟读取也有边界：它只影响自己的 layout 或 draw，改不了兄弟节点的位置。对于必须传下去的列表，传 State 或传一个稳定的包装类型，比传快照更稳，子层自己订阅就不受父层稳定性影响。把常用的读取下沉成小组件，比在父层加 derivedStateOf 更直接，也更少出现派生对象每次新建的问题。",
      },
    ],
    interview: [
      {
        q: "为什么把 state 读在页面顶部会让整页重组？",
        level: "高频",
        a: "失效投递给读取发生的 restart group。读在 Screen 的函数体里，Screen 的 group 就是观察者，任何写入都让它整体重跑，子节点重新执行、参数重新比较。把读取下沉到真正使用它的叶子，观察者变成叶子的 group，兄弟子树不受影响。这不是 API 差异，而是失效范围由读取位置决定。",
      },
      {
        q: "怎么确认哪些 composable 被重组了？",
        level: "高频",
        a: "Layout Inspector 的 recomposition counts 能按节点看次数，适合定位范围；Perfetto 的 composition tracing 能看每帧组合阶段的总时长与 slice 分布，适合定位成本。两者要一起看：次数多但时长短可能无害，次数少但单次很重才是瓶颈。自建计数用 SideEffect 递增，成本低，适合灰度期观察。",
      },
      {
        q: "derivedStateOf 和延迟读取分别适合什么？",
        level: "进阶",
        a: "derivedStateOf 解决「上游变了下游不该变」，用 equals 去重，适合多个 State 派生一个布尔或计数，仍然在组合阶段读取。延迟读取解决「这个值根本不需要经过组合」，offset、graphicsLayer、drawBehind 把读取放到 layout 或 draw 阶段。前者减少无效重组，后者绕开重组。滚动偏移、动画透明度用后者，筛选结果是否为空用前者。",
      },
      {
        q: "List 为什么被推断为不稳定？",
        level: "进阶",
        a: "接口类型无法保证不可变，实现可能是 MutableList，读取方无法确认内容不会在背后变化，因此编译器保守地判为 unstable。后果是参数比较永远不相等，子组件无法跳过。修法是用 kotlinx.collections.immutable 的不可变集合，或者把列表包进稳定的 data class，或者干脆不传列表、传 State 让子层自己读。",
      },
      {
        q: "列表滑动掉帧，如何区分是重组、测量还是绘制？",
        level: "系统",
        a: "先看 Perfetto 的帧内分布：composition 与 measure/layout 的 slice 占比高说明是组合或布局，draw 与 GPU 完成时间长说明是绘制。再看 Layout Inspector 的重组计数，判断是否有节点在每帧重跑。最后用 macrobenchmark 的 frame timing 做回归对比。顺序不能反，否则容易把绘制问题当成重组去优化。",
      },
      {
        q: "团队怎么给重组定预算并防回归？",
        level: "系统",
        a: "两层：静态规则进评审，比如禁止在页面顶部 collect 整个 UiState、列表参数必须稳定、高频值不得经过组合；动态门禁进 CI，用 macrobenchmark 采集目标页面的帧时长与重组计数，超过基线就失败。预算按页面类型分档，列表页和表单页标准不同。只有把「卡不卡」变成数字，优化才不会被下一次需求抵消。",
      },
    ],
    quiz: [
      {
        q: "一次 State 写入后，失效被投递给谁？",
        options: [
          "整棵组合树",
          "读过该 State 的最近可重启 group",
          "页面级 ViewModel",
          "所有 @Composable 函数",
        ],
        answer: 1,
        explanation:
          "读取时登记的是最内层 restartable group，写入后只有这些 scope 失效；兄弟子树与未读取过的节点不受影响。",
      },
      {
        q: "参数不稳定带来的直接后果是？",
        options: [
          "子组件无法跳过，每次重组都重跑",
          "状态槽位被清空",
          "布局约束失效",
          "快照无法 apply",
        ],
        answer: 0,
        explanation:
          "跳过要求参数稳定且相等，不稳定的参数让比较恒不相等，子组件的函数体每次都会执行，失效范围被动放大。",
      },
      {
        q: "滚动偏移用 Modifier.offset { } 而不是 offset(dp) 的原因是？",
        options: [
          "前者不改变布局，所以更快",
          "前者的读取发生在 layout 阶段，不触发重组",
          "后者已被废弃",
          "后者会强制重绘整棵树",
        ],
        answer: 1,
        explanation:
          "lambda 版本把读取推迟到 layout 阶段，State 变化只让布局失效；直接传 dp 会在组合期读取，导致组合重跑。",
      },
    ],
  },
  {
    id: "compose-remember-saver",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "Saver 协议：把对象拆成可重建的最小输入",
    subtitle: "保存的不是对象，是重建对象所需的那几块积木。",
    minutes: 42,
    difficulty: 3,
    tags: ["rememberSaveable", "Saver", "SavedStateRegistry", "mapSaver", "SaveableStateHolder"],
    keyPoints: [
      "Saver 的契约是 save 与 restore 互逆：save 产出的必须是 Bundle 能承载的类型，restore 必须能从它无损重建。",
      "mapSaver 与 listSaver 只是语法糖，真正的设计点在字段选择——存哪些字段等于声明哪些状态值得恢复。",
      "恢复发生在首次组合之前，init lambda 拿到的是恢复值；依赖默认值的逻辑必须放在恢复之后。",
      "rememberSaveable 只覆盖当前 SaveableStateRegistry，跨页面要 ViewModel 或 SaveableStateHolder。",
      "Bundle 走 Binder 且有进程级容量上限，只存 id 与最小参数，不存实体、位图与凭证。",
    ],
    sections: [
      {
        type: "p",
        text: "rememberSaveable 经常被描述成「能扛住进程死亡的 remember」，这个说法只描述了结果，没描述契约。它真正做的事是：在保存时机把值交给一个 Saver，Saver 把对象拆成 Bundle 能承载的表示；重建时再按同一个 key 取回这份表示，调用 restore 还原对象。缓存只是表象，序列化协议才是本质。理解了这一点，才能解释为什么有些对象存不进去、为什么升级后会崩、为什么恢复发生在组合之前。它保存的是重建所需的输入，不是对象当时的状态。这个区别决定了它适合存「用户可感知且重建昂贵」的状态，而不是所有状态。",
      },
      {
        type: "h",
        text: "save 与 restore 必须互逆",
      },
      {
        type: "p",
        text: "Saver 的定义只有两个函数：save 把 T 变成 Saveable，restore 把 Saveable 变回 T。Saveable 受 Bundle 约束：基本类型、String、Parcelable、Serializable，以及它们的数组与 ArrayList。save 里返回一个自定义对象，编译能过，运行期会在写入 Bundle 时失败，这就是「Saver 写了却没用」的最常见原因。判断标准很简单：这个类型能不能直接放进 Intent extras。放不进去，就得先拆成能放的字段。Bundle 的容量约束不是唯一限制，类型还必须能被系统进程反序列化，自定义 Parcelable 要保证 CREATOR 正确。save 可能被调用多次，所以它不能有累积副作用，比如往计数器里加一。Saver 的 save 里也不该抛异常，任何校验都放到 restore 侧兜底。",
      },
      {
        type: "code",
        title: "显式 Saver 与 MutableState 的 Saver",
        language: "kotlin",
        code: "data class CameraState(val lens: Int, val zoom: Float, val flash: Boolean)\n\nprivate val CameraStateSaver = mapSaver(\n    save = { mapOf(\"lens\" to it.lens, \"zoom\" to it.zoom, \"flash\" to it.flash) },\n    restore = {\n        CameraState(\n            lens = it[\"lens\"] as Int,\n            zoom = it[\"zoom\"] as Float,\n            flash = it[\"flash\"] as Boolean,\n        )\n    },\n)\n\nprivate val QuerySaver = listSaver<Query, Any>(\n    save = { listOf(it.text, it.page, it.sort) },\n    restore = { Query(it[0] as String, it[1] as Int, it[2] as String) },\n)\n\n@Composable\nfun CameraPanel() {\n    var state by rememberSaveable(stateSaver = CameraStateSaver) {\n        mutableStateOf(CameraState(lens = 0, zoom = 1f, flash = false))\n    }\n    val query = rememberSaveable(saver = QuerySaver) { Query.empty }\n    // ...\n}",
      },
      {
        type: "p",
        text: "mapSaver 与 listSaver 是语法糖，前者产出 Map，后者产出 List。选择只看可读性与体积：字段少、位置固定用 listSaver；字段多、需要按名读取用 mapSaver。stateSaver 与 saver 的区别常被忽略：前者保存的是 MutableState 里的 T，后者直接保存 T。用错的结果通常是恢复后拿到被包了一层的对象，或者类型转换崩溃。自动推断只对 Bundle 可承载类型生效，复杂类型必须显式给 Saver，否则首次组合就抛异常。字段选择还决定了灰度的兼容成本：多存一个字段，老版本的 restore 要能忽略它；少存一个，新版本要能补默认值。如果对象里有嵌套的可变集合，Saver 要把集合也拆成可承载类型，否则外层能存、内层崩溃。键名最好抽成常量，避免保存与恢复两侧拼错，拼错的表现是每次都恢复成默认值。",
      },
      {
        type: "table",
        headers: ["方案", "存活范围", "进程重建", "跨页面", "成本与容量"],
        rows: [
          ["remember", "当前组合", "丢失", "否", "内存"],
          ["rememberSaveable", "当前 registry", "恢复", "否", "Bundle，进程级共享上限"],
          ["SavedStateHandle", "destination", "恢复", "同导航图", "Bundle"],
          ["SaveableStateHolder", "按 key 分段", "恢复", "同 registry 内", "Bundle"],
          ["DataStore", "进程与设备", "保留", "是", "磁盘，异步读写"],
          ["静态字段", "永久", "不涉及", "是", "无"],
        ],
      },
      {
        type: "h",
        text: "恢复发生在首次组合之前",
      },
      {
        type: "p",
        text: "SavedStateRegistry 在页面创建流程的早期就完成了恢复，因此 rememberSaveable 的 init lambda 拿到的是恢复值，不是默认值。由此产生两类 bug：在 init 里按默认值做副作用，恢复后又被默认逻辑覆盖；把恢复值再写回 ViewModel，污染 ViewModel 的初始状态。正确分工是：VM 从 SavedStateHandle 读，UI 只展示；或者 UI 状态完全由 rememberSaveable 持有，不跨层复制。版本兼容是第二个坑：升级后字段增删，旧 Bundle 里可能没有新键，restore 必须对缺失键给默认值。修改键名等于让老用户的恢复数据全部失效，可以做，但要保留一次读取旧键的迁移分支。更隐蔽的是输入框：光标位置与选区也在 TextFieldValue 里，只存文本会让恢复后的光标跳到末尾。把 Saver 写成纯函数，save 不读外部可变状态，restore 不触发副作用，才能保证保存与恢复发生在任意时机都正确。版本迁移最稳的形态是新键优先、旧键兜底、都没有才用默认值，读一次就够，不要在多处重复迁移逻辑。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "Bundle 走 Binder，不是磁盘",
        text: "进程级共享的 1MB 左右上限，不是每个页面一份。一个页面存了大图，其他页面的保存就可能失败，抛 TransactionTooLargeException。存 id、筛选条件、滚动位置；不要存列表实体、Bitmap、异常堆栈。SavedState 也可能被系统 dump，令牌与密码不应交给它，重建时重新换取更稳妥。需要跨进程传递的大对象，用文件或数据库，再用 id 关联。",
      },
      {
        type: "h",
        text: "跨页面、跨进程与持久化边界",
      },
      {
        type: "p",
        text: "rememberSaveable 的作用域是当前 SaveableStateRegistry，通常是一个 Activity 或一个导航 destination。页面被 pop 出返回栈时，保存的值一起清理。要跨页面共享，用 ViewModel（同导航图作用域）或 SavedStateHandle（跟随 destination 且支持进程恢复）。要让每个页面各自记住自己的滚动位置，用 SaveableStateHolder：它按 key 维护独立的 registry，导航库内部就是这么实现的。最后是持久化边界：SavedState 只在系统回收进程后恢复，用户强杀、清理数据、换设备都不会有。需要长期保留的配置用 DataStore，业务数据用数据库。把 Saver 当持久化用，会在「用户手动清理后台」这种最常见的路径上丢数据。判断标准是丢一次会不会影响用户完成任务：会，就进 SavedState；不会，就重新加载。跨页面的共享还有一层隐性成本：ViewModel 的作用域一旦挂到导航图，它的生命周期就比页面长，里面的状态要在合适的时机清理，否则会带着旧数据进入下一次流程。",
      },
      {
        type: "list",
        items: [
          "save 返回自定义对象，写入 Bundle 时运行期失败",
          "restore 直接强转缺失的键，升级后打开即崩",
          "把整个列表实体交给 Saver，触发容量超限",
          "stateSaver 与 saver 用反，恢复后类型不符",
          "在 init 里按默认值覆盖了刚恢复的值",
          "以为 rememberSaveable 能跨页面，返回后数据消失",
          "把令牌写进 SavedState，被系统 dump 泄露",
          "用 Saver 承担持久化，用户清后台后数据全丢",
          "save 里读取了外部可变状态，保存结果随调用时机变化",
          "restore 触发了网络请求，恢复期做副作用",
          "用 rememberSaveable 保存一次性事件标志，旋转后重复触发",
        ],
      },
    ],
    interview: [
      {
        q: "Saver 的 save 与 restore 有什么硬性约束？",
        level: "高频",
        a: "save 的返回值必须能被 Bundle 承载，这是运行期约束而不是类型约束，写错不会编译失败，会在保存时崩。restore 必须能从 save 的产无损重建，且要容忍键缺失与旧版本数据。两者还要保持对称：save 里加了字段，restore 就要给默认值；只在一侧改，灰度期就会出现恢复后状态错乱。",
      },
      {
        q: "stateSaver 与 saver 有什么区别？",
        level: "高频",
        a: "stateSaver 用于 rememberSaveable 保存 MutableState，它的 save 与 restore 处理的是 State 里的 T；saver 直接保存 T 本身。用 stateSaver 时不要自己再包 mutableStateOf，否则恢复出来的是嵌套的 State。常见症状是恢复后读写不生效，或者强转失败。不确定时看返回类型：需要随组合读写就用 stateSaver。",
      },
      {
        q: "为什么恢复值会在 init lambda 里出现？",
        level: "进阶",
        a: "恢复在组合开始前完成，SavedStateRegistry 已经把值准备好，rememberSaveable 在首次组合时先查 registry，命中就直接返回恢复值，不执行 init。这带来一个约束：init 里不要做「只在首次进入时执行」的副作用，因为它可能在恢复场景下根本不执行；也不要在 init 里按默认值覆盖状态。",
      },
      {
        q: "什么时候该用 SaveableStateHolder？",
        level: "进阶",
        a: "当多段内容共享同一个 registry，但各自需要独立的保存空间时。典型场景是自己实现多页面容器、底部导航切换 tab、或者列表项内部有可恢复状态。它按 key 保存与恢复整段子树的 rememberSaveable 值，离开时保存、回来时恢复。导航库用它保存每个 destination 的状态，自己实现容器时也应该照做，否则切换 tab 会丢输入。",
      },
      {
        q: "一个页面保存了大图后，别的页面开始崩，怎么解释？",
        level: "系统",
        a: "SavedState 写入的是同一个进程的 Bundle 池，容量是进程级共享的，不是每页一份。某个页面塞进大对象后，其他页面在 onSaveInstanceState 时就会超过 Binder 事务上限，抛 TransactionTooLargeException。表现是「只有某些页面组合下才崩」，很容易误判成内存问题。修法是只存 id 与最小参数，把大对象放到文件或数据库。",
      },
      {
        q: "如何保证 Saver 在版本升级后仍然兼容？",
        level: "系统",
        a: "三条：restore 对所有键做存在性判断并给默认值，不直接强转；键名变更时保留一段读取旧键的迁移逻辑，至少跨一个版本；给 Saver 加单元测试，用旧版本的序列化结果做输入，断言能还原。发布前把「升级安装后恢复」纳入回归，比灰度后看崩溃率便宜得多。",
      },
    ],
    quiz: [
      {
        q: "Saver 的 save 返回值必须满足什么条件？",
        options: [
          "必须是 data class",
          "必须能被 Bundle 承载",
          "必须实现 Serializable",
          "必须是 String",
        ],
        answer: 1,
        explanation:
          "save 的结果会写进 SavedState 的 Bundle，类型不受支持时在保存阶段失败；Serializable 只是可承载类型之一，不是唯一要求。",
      },
      {
        q: "rememberSaveable 的恢复发生在什么时候？",
        options: [
          "首次组合之前，init lambda 直接拿到恢复值",
          "首次绘制之后由副作用写回",
          "用户第一次交互时懒恢复",
          "ViewModel 创建时转发恢复",
        ],
        answer: 0,
        explanation:
          "registry 在组合前就绪，命中时直接返回恢复值而不是执行 init；因此依赖默认值的初始化逻辑要放在恢复之后。",
      },
      {
        q: "跨页面共享可恢复状态，最合适的方案是？",
        options: [
          "把值存进静态变量",
          "rememberSaveable 加相同的 key",
          "ViewModel 或 SavedStateHandle",
          "SaveableStateHolder 加全局 key",
        ],
        answer: 2,
        explanation:
          "rememberSaveable 的作用域是当前 registry，离开页面即清理；跨页面共享要用 ViewModel，需要进程恢复则用 SavedStateHandle。",
      },
    ],
  },
  {
    id: "compose-slot-table",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "SlotTable 结构：group、槽位与锚点",
    subtitle: "重组之所以便宜，是因为结果被写进了一个可随机访问的稀疏数组。",
    minutes: 43,
    difficulty: 3,
    tags: ["SlotTable", "gap-buffer", "group", "anchor", "movableContentOf"],
    keyPoints: [
      "SlotTable 是带间隙缓冲的扁平数组，group 用区间描述结构，槽位按顺序存值，遍历靠区间跳过而不是对象树。",
      "group 的 key 由源码位置与同级序号生成，positional memoization 的前提就是「位置即身份」。",
      "anchor 是指向 group 的稳定引用，movableContentOf 靠它把整段内容连同槽位搬到新位置。",
      "槽位与节点的生命周期不同步：group 移除后槽位释放，LayoutNode 要等 Applier 执行才脱离。",
      "Lazy 列表离屏时销毁子组合，只有 rememberSaveable 的值被 registry 保留，普通 remember 会丢。",
    ],
    sections: [
      {
        type: "p",
        text: "把 Composition 想成函数调用记录还不够精确。运行期真正保存下来的是一份可编辑的扁平数组：group 描述结构，slot 保存值。它支持随机访问、支持在中间插入删除、支持把一段移动到别处而值不变。正是这三个能力，支撑了按位置复用、条件分支切换、以及 movableContentOf 这类语义。理解它的结构，才能解释为什么「位置」能当身份、为什么 anchor 会失效、为什么有些状态搬不走。它既是数据结构，也是版本管理的载体：每次组合都在同一份表上做增量修改。",
      },
      {
        type: "h",
        text: "group 里存了什么",
      },
      {
        type: "p",
        text: "SlotTable 由两组数组组成：groups 与 slots。每个 group 记录自己的 key、槽位区间、以及子 group 的范围；进入一个 composable 就是把指针移进新的 group，remember 把值写进当前槽位，结束时回填范围信息。遍历时靠 group 的 end 直接跳过整段子树，不需要访问子节点，这就是「跳过」几乎零成本的原因。写入用间隙缓冲：数组里始终留一个空洞，插入与删除只搬动空洞附近的部分，移动到目标位置的代价与距离成正比。实际项目里组合本身通常远大于搬移成本，只有超大列表、频繁结构变化时，搬移才会出现在 trace 里。槽位按写入顺序排列，参数、remember、effect 的相对顺序变了，读到的值就会错位，这也是不能有条件地跳过某次 remember 调用的原因。间隙缓冲的容量往往按峰值保留，不会随当前条目数立即收缩，滚动过的条目越多，表本身占用越高。",
      },
      {
        type: "code",
        title: "三种依赖身份的写法",
        language: "kotlin",
        code: "// 1) key()：显式指定 group 身份，重排不会串状态\nitems.forEach { item ->\n    key(item.id) { Row(item) }\n}\n\n// 2) movableContentOf：内容搬家时槽位与 remember 一起移动\nval toolbar = remember { movableContentOf { Toolbar() } }\nColumn {\n    if (expanded) Box { toolbar() } else Row { toolbar() }\n}\n\n// 3) ReusableContent：复用整段子组合，副作用不会重跑\n@OptIn(ExperimentalComposeUiApi::class)\n@Composable\nfun RowHost(item: RowItem) {\n    ReusableContent(hostKey = \"row\") { RowContent(item) }\n}",
      },
      {
        type: "p",
        text: "key 由源码位置与同级调用序号共同生成，带 key() 时运行期参数参与比较。既然 group 的 key 就是身份，那么「同一段代码在同一个位置」就等价于「同一个状态容器」。这也解释了三个现象：条件分支互换位置会串状态、循环里不写 key 会按顺序复用槽位、把一段 UI 包进 key(id) 之后 id 变化会重建整段子树。id 是数据身份，位置是结构身份，两者一致时状态才跟着数据走。key() 的参数参与比较，但它的作用是指定身份，不是缓存；把 key 当成刷新开关，会让状态归属变得不可推理。同一个 key() 内多个 remember 的顺序也不能变，否则槽位错位。group 的 key 只保证在同一个父级下唯一，跨父级比较没有意义。",
      },
      {
        type: "table",
        headers: ["结构元素", "保存内容", "变化时机", "代价"],
        rows: [
          ["group", "key、槽位区间、子范围", "结构增删与位置变化", "搬移与槽位重建"],
          ["slot", "remember 的值、参数", "每次写入", "按需分配"],
          ["anchor", "对 group 的稳定引用", "group 搬移时更新", "跨帧持有需谨慎"],
          ["Applier 队列", "节点的增删改", "组合提交后执行", "延迟到应用阶段"],
          ["Node", "已创建的 LayoutNode", "布局与绘制", "与槽位生命周期不同步"],
          ["ReusableContent", "可复用的子组合", "进入复用池时", "副作用不重跑"],
        ],
      },
      {
        type: "h",
        text: "anchor 与状态搬运",
      },
      {
        type: "p",
        text: "anchor 是指向某个 group 的稳定引用，记录位置与结构版本。SlotTable 在搬移 group 时会同步更新 anchor，因此持有 anchor 的一方在结构变化后仍然能找到目标。anchor 失效最典型的信号，是内容被移动到新的父级后状态被重置，这通常意味着发生了移除与重建，而不是移动。movableContentOf 的实现就是「把这段 group 连同槽位移动到新父节点」，所以 remember 的值、已启动的 effect 都不会重来。反过来，如果内容是「先移除再添加」，group 被释放、槽位清空，remember 重新初始化——这就是用 if 切换两个分支会丢状态的底层原因。用 when 在同一个位置切换内容也遵循同样的规则：分支不同，key 不同，槽位不同。判断一段内容会不会保留状态，看的是它在 SlotTable 里的位置与 key 是否稳定，而不是看代码是否长得一样。",
      },
      {
        type: "p",
        text: "列表的复用建立在这套机制上，但边界要说清楚：Lazy 在 item 离屏时会销毁对应的子组合，只有 rememberSaveable 的值被存进 registry；滚回来时按 key 取回。普通 remember 的展开状态、输入焦点滚走就没了，这不是 bug，而是「销毁」而不是「跳过」。key 稳定时取回的是同一份保存值；key 用下标，重排后就会串到别的 item 上。把「跳过」与「销毁」分开，能避免一大类错误归因。列表项内部如果需要跨离屏保留，除了 rememberSaveable，还可以把状态提升到按 id 索引的 ViewModel。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要直接读写 SlotTable",
        text: "内部 API 与 group 布局随版本变化，组合期间写入会破坏结构校验，debug 构建的结构校验器会直接抛异常。需要观测就用 Layout Inspector 的重组计数、composition tracing 的 slice，或者在 SideEffect 里自建计数，不要在业务代码里反射 SlotTable。",
      },
      {
        type: "h",
        text: "生命周期不同步的三处缝隙",
      },
      {
        type: "p",
        text: "组合、布局、绘制是三段流水线，SlotTable 只在组合段写。group 被移除后，对应的 LayoutNode 要等 Applier 执行 remove 才真正脱离树；自定义 Applier 或 ComposeView 的销毁顺序写错，就会出现「组合已空、节点还在」的泄漏。第二处是 SubcomposeLayout：它在测量阶段临时开子组合，group 嵌在主表里但执行时机不同，对读取时机的假设错了会拿到上一帧的结果。第三处是 ReusableContent：它复用整段子组合，副作用不会因为再次进入而重跑，任何「每次进入都要执行」的初始化都必须放在复用语义之外。观测建议：Layout Inspector 的计数按 group 统计，看到某段代码计数异常高，先确认它是否落在会整体重建的 group 里，再怀疑稳定性。结构校验器在 debug 构建会检查 group 的区间与槽位数量是否自洽，越界写入通常在这里第一次暴露。此外，不要只看节点数，槽位数与 group 数更能反映组合表的健康度。group 的数量会随分支切换增长，但被移除的 group 会进入空闲列表等待复用，不会无限膨胀。",
      },
    ],
    interview: [
      {
        q: "SlotTable 为什么能做到几乎零成本的跳过？",
        level: "高频",
        a: "结构是扁平的，每个 group 记录自己在数组中的结束位置；跳过时只移动指针到 end，不进入子树、不访问节点、不比较参数。真正的重执行只发生在被标记为 invalid 的 group 上。这也是为什么重组成本与「读了多少」相关，而不是与「树有多大」相关。",
      },
      {
        q: "位置为什么能当身份？",
        level: "高频",
        a: "group 的 key 由源码位置哈希与同级序号生成，同一个调用点每次组合都得到同一个 key，槽位就能被复用。这让 remember 有了「变量」的假象：它没有名字，只有位置。位置一变，key 就变，槽位重建，状态也就丢了。key() 的作用就是把数据 id 混进这个身份计算里，让身份跟着数据走而不是跟着顺序走。",
      },
      {
        q: "movableContentOf 与 key() 的区别是什么？",
        level: "进阶",
        a: "key() 改变身份，内容还是在那棵子树里重建或复用；movableContentOf 移动的是整段组合，槽位里的 remember 值与已启动的 effect 都跟着走，不会重新初始化。需要「同一段 UI 在不同父节点之间搬家且保持状态」时用后者，例如工具栏从顶部移到底部、视频窗口进入全屏。它要求内容只被调用一次。",
      },
      {
        q: "为什么用 if 切换两个分支会丢状态？",
        level: "进阶",
        a: "两个分支在 SlotTable 里是不同的 group，key 不同；切换时旧 group 被移除、槽位释放，新 group 新建、remember 重新执行。即使两段代码看起来一样，位置与分支标识也不同。想让状态跨分支保留，要么把状态提升到分支之外，要么用 movableContentOf 把内容搬过去而不是重建。",
      },
      {
        q: "Lazy 列表里 item 的 remember 为什么滚回来就没了？",
        level: "系统",
        a: "离屏时 item 的子组合被销毁，group 与槽位一起释放，只有 rememberSaveable 的值进入了 SaveableStateRegistry。滚回来时按 key 从 registry 取回可保存状态，普通 remember 没有这个通道。所以列表项的展开态、临时输入要么用 rememberSaveable，要么提升到按 id 索引的 ViewModel 状态里。",
      },
      {
        q: "如何排查「组合已销毁但节点还在」的泄漏？",
        level: "系统",
        a: "先看节点是否还挂在父节点上：用 Layout Inspector 观察层级，或在 onDetach 打点确认调用次数与组合销毁次数是否一致。常见原因是自定义 Applier 没有正确转发 remove、ComposeView 被移出窗口时没有 dispose、以及在 effect 里持有了 View 引用。修法是让节点的增删只由组合驱动，副作用里不直接操作视图树。",
      },
    ],
    quiz: [
      {
        q: "SlotTable 的 group 主要记录什么？",
        options: [
          "View 的绘制指令",
          "key、槽位区间与子 group 范围",
          "Composable 的参数类型",
          "线程与调度信息",
        ],
        answer: 1,
        explanation:
          "group 是结构单位，记录身份与区间；值存在槽位里，绘制指令与调度信息不属于 SlotTable。",
      },
      {
        q: "movableContentOf 能保留状态的关键是？",
        options: [
          "它把值序列化后重新写入",
          "它移动整段 group，槽位与 effect 一起搬走",
          "它给内容加了新的 key",
          "它把状态提升到了 ViewModel",
        ],
        answer: 1,
        explanation:
          "移动而非重建，槽位不释放，remember 的值与已启动的 effect 都保留；序列化与 key 重写都不是它的机制。",
      },
      {
        q: "为什么 Lazy 列表 item 里的普通 remember 滚回来会丢？",
        options: [
          "因为 key 不稳定",
          "因为离屏时子组合被销毁，只有 rememberSaveable 进入 registry",
          "因为 SlotTable 容量有限会淘汰旧值",
          "因为列表复用了同一个 group",
        ],
        answer: 1,
        explanation:
          "销毁会释放 group 与槽位；可恢复状态走 SaveableStateRegistry，普通 remember 没有这条通道。key 不稳定影响的是取回哪一份状态。",
      },
    ],
  },
  {
    id: "compose-layout-constraints",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "约束传播：Infinity 是从哪里漏进来的",
    subtitle: "每一层布局都在重写约束；写错的不是尺寸，是可行性区间。",
    minutes: 41,
    difficulty: 3,
    tags: ["Constraints", "measure", "Infinity", "weight", "Lazy"],
    keyPoints: [
      "Constraints 是四条边界的组合，表达「你可以多大」；子层只能在区间内挑，父层必须接受。",
      "滚动容器给子项无限高的约束，因此 fillMaxHeight、weight、matchParentSize 在其上都不成立。",
      "Box 传 loose 约束，Column 与 Row 主轴传 loose、交叉轴默认透传父约束，只有固定尺寸容器才传 tight。",
      "requiredWidth 会无视父约束并可能造成裁剪或重叠且不报错，只能在明确要溢出时使用。",
      "排查尺寸问题最有效的是逐层打印 constraints 与最终 size，而不是凭 dp 猜测。",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 的布局只有三步：父层给约束、子层在约束内测量、父层摆放。三步里唯一被「继承」的是约束，而约束最容易被误读成建议尺寸。它不是建议，是可行性区间：子层必须落在区间内，父层必须接受子层选的结果。约束的传递是单向的：子层可以决定自己的尺寸，但改不了父层给它的区间。几乎所有「尺寸不对」的问题，追到最后都是某一层重写区间时写错了，或者某个容器给了一个不可能的区间。理解约束的传递路径，比记住每个修饰符的效果更省事。约束错了，尺寸与点击区域都会跟着错。",
      },
      {
        type: "h",
        text: "约束是区间，不是尺寸",
      },
      {
        type: "p",
        text: "Constraints 由四条边组成：minWidth、maxWidth、minHeight、maxHeight，单位是像素。四边相等叫 tight，min 归零叫 loose。fillMaxWidth(0.5f) 的语义不是「宽度 50%」，而是「取父约束最大宽度的一半，并把这个值同时作为 min 与 max」；父层如果是 wrapContent，最大宽度先由子层内容决定，百分比就落在一个意外的小值上。padding 则先把约束向内收，再把自己的尺寸加回结果，所以内层看到的可用空间比外层小。不同容器传下去的约束也不一样：Box 给 loose，子项可以比内容大也可以小；Column 在主轴给 loose，交叉轴默认把父约束原样传下去；Row 同理。在 Column 里写 fillMaxWidth 会撑满父宽，在 Row 里写 fillMaxHeight 却可能拿到 0，因为交叉轴高度由最高子项决定。wrapContentSize(unbounded = true) 会把上界改成 Infinity 再居中，用在滚动容器里能让内容不被裁，但也让子项失去撑满的可能。约束的四个值都是像素，dp 只在进入测量前被密度换算一次。IntrinsicSize 也是一种约束：它先把某条轴固定，再重新测量。",
      },
      {
        type: "code",
        title: "在自定义 Layout 里读约束并重写约束",
        language: "kotlin",
        code: "class FixedAspectColumn(private val ratio: Float) : Layout {\n    override fun MeasureScope.measure(\n        measurables: List<Measurable>,\n        constraints: Constraints,\n    ): MeasureResult {\n        val width = if (constraints.hasBoundedWidth) constraints.maxWidth else constraints.minWidth\n        val childConstraints = Constraints(\n            minWidth = 0,\n            maxWidth = width,\n            minHeight = 0,\n            maxHeight = if (constraints.hasBoundedHeight) constraints.maxHeight else Constraints.Infinity,\n        )\n        val placeables = measurables.map { it.measure(childConstraints) }\n        val height = (width / ratio).roundToInt().coerceAtMost(constraints.maxHeight)\n        return layout(width, height) {\n            placeables.forEach { it.placeRelative(0, 0) }\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "自定义 Layout 里最重要的是别把区间写窄。上面的代码在高度无界时显式传 Infinity，在有界时传父上界，宽度固定为算出来的值；如果直接把父 constraints 透传，子项的换行行为会与预期不同。测量完成后用 layout(w, h) 报告尺寸，父层只做摆放，不再校验，所以越界的尺寸不会报错，只会表现为裁剪或重叠。如果容器自己也不知道要多大，就把上界如实传下去，而不是编一个固定值。约束改写要问三个问题：这个方向的上界是谁给的、子项需不需要知道它、我自己能不能接受越界。父层给 tight 时，你再算一个更小的值，最终会被 min 夹回去。另外，父层只认 layout 报告的值，不要拿子项尺寸拼接。",
      },
      {
        type: "table",
        headers: ["容器或修饰符", "传给子项的约束", "典型误用"],
        rows: [
          ["Box", "loose，min 归零", "以为子项会自动撑满父层"],
          ["Column / Row 主轴", "loose", "在无界主轴使用 weight"],
          ["LazyColumn item", "高度无界", "item 内使用 fillMaxHeight"],
          ["verticalScroll", "高度无界", "内部 Column 使用 weight"],
          ["Dialog / Popup", "窗口约束", "照搬页面内的百分比尺寸"],
          ["wrapContentSize(unbounded)", "上界改为 Infinity", "以为还能撑满父层"],
          ["padding", "内缩后加回自身尺寸", "把 padding 当成外边距使用"],
        ],
      },
      {
        type: "h",
        text: "Infinity 从哪里来",
      },
      {
        type: "p",
        text: "滚动容器的语义是内容可以任意长，因此它必须给子项无限高，自己再用视口裁剪。于是 LazyColumn 的 item 里写 fillMaxHeight，等于让子项填一个不存在的边界，结果是 0 或者约束不满足的异常；verticalScroll 里的 Column 用 weight 同理，主轴没有上界，权重无从分配。判断方法很直接：问自己这一层是否知道自己的高度，不知道就不要用依赖上界的修饰符。第二处来源是 Dialog 与 Popup：它们是独立窗口，约束来自窗口而不是父节点，所以在 Dialog 里 wrapContent 正常，在 Lazy item 里就可能塌陷。第三处是 intrinsic 与 SubcomposeLayout：它们在测量前先问尺寸，遇到惰性容器只能返回 0。还有一种来源是嵌套滚动：内层滚动容器给子项无限，外层又给有限，两层叠加时谁裁剪谁要先说清楚。判断是否无界，用 constraints.hasBoundedHeight 而不是猜。滚动容器自己通常给子项无限，但它的父层必须给它有限，否则它连视口都无法确定。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "fillMaxSize 在 Lazy item 里没反应不是 bug",
        text: "item 的可用高度是无限的，fillMaxSize 填的是一个不存在的边界。要么给 item 固定高度，要么让内容自己决定高度，要么把滚动交给外层而不是让 item 撑满。同理，无限主轴上的 weight、fillMaxHeight、matchParentSize 都不会按预期工作。",
      },
      {
        type: "h",
        text: "强制尺寸的代价",
      },
      {
        type: "p",
        text: "requiredWidth 与 requiredHeight 会把自己的尺寸强加给父层：父层收到一个超出约束的尺寸，通常表现为被裁剪或与兄弟重叠，而不会报错。它适合「故意溢出」的场景，比如全屏背景、超出卡片的角标，不适合「我以为父层会给这么多」。相对地，widthIn 表达的是意愿，父层仍有最终裁量权；想把内容限制在区间内又保留弹性，用 widthIn 而不是 requiredWidth。文字是另一类高频问题：Row 先测量没有 weight 的子项，长文本会把兄弟挤出屏幕。修法是给文本 weight(1f, fill = false) 或 widthIn(max = ...)，让约束在测量前收敛，并同时设置 maxLines 与 overflow。Text 的软换行受宽度约束，softWrap = false 会让它按无限宽测量，再把结果裁掉，这是长文本突然变单行的原因。测量顺序也重要：Row 先测无 weight 的子项，再分配剩余空间；如果先测的那个子项自己要求无限宽，剩下的就没有可分配的了。",
      },
      {
        type: "list",
        items: [
          "先确认目标节点是否在滚动容器或惰性容器内",
          "检查 fillMaxSize 是否落在无界的那条轴上",
          "检查 weight 是否与无界主轴共存",
          "检查 requiredSize 是否造成越界且无提示",
          "检查百分比尺寸的基准是不是 wrapContent",
          "检查 Dialog 与内联内容的约束来源不同",
          "在自定义 Layout 里打印 constraints 与最终 size",
          "用 Layout Inspector 看层级，用日志看约束",
          "检查 wrapContentSize 是否解除了上界",
          "检查 softWrap 与 overflow 的组合",
          "把约束问题抽成最小可复现样例再排查",
        ],
      },
    ],
    interview: [
      {
        q: "Constraints 的 tight 与 loose 分别意味着什么？",
        level: "高频",
        a: "tight 是 min 与 max 相等，子层没有选择余地，只能取这个尺寸；loose 是 min 归零、只给上界，子层可以在 0 到上界之间自选。父层用哪种取决于它是否关心子层的具体尺寸。fillMaxWidth 会把结果写成 tight，所以它既限制下界也限制上界，这也是百分比在 wrapContent 父层下失准的原因。",
      },
      {
        q: "为什么在 LazyColumn 的 item 里用 fillMaxHeight 会失效？",
        level: "高频",
        a: "滚动容器给子项的高度上界是 Infinity，语义是内容可以任意长。fillMaxHeight 要填满父约束，而 Infinity 不是一个可实现的尺寸，结果通常是测量为 0 或约束异常。要撑满屏幕高度，应该在滚动容器外层用 fillMaxSize，或者给 item 一个确定高度；在无界轴上做「充满」本身没有定义。",
      },
      {
        q: "requiredWidth 与 width 的区别是什么？",
        level: "进阶",
        a: "width 会在父约束内取固定值，父层给的区间是硬边界，冲突时实际尺寸被约束夹住；requiredWidth 直接无视父约束，把尺寸强加给父层，越界不会被纠正，只会被裁剪或与兄弟重叠。前者是协商，后者是覆盖。只有明确需要溢出效果时才用 required，否则会让布局层次之间的契约失效。",
      },
      {
        q: "自定义 Layout 里直接把父 constraints 透传给子项有什么问题？",
        level: "进阶",
        a: "透传意味着你把父层的边界当成了自己的边界，但容器通常要引入自己的约束：padding 要内缩、等分要按份数切、固定比例要先算宽度。透传会让子项按父层的最大值去排版，容器再裁剪，表现为内容被切、换行位置不对、或者测量结果与容器自己的尺寸不一致。正确做法是按容器的语义构造子约束，再显式处理无界的情况。",
      },
      {
        q: "线上出现「某些机型上卡片被裁」，怎么定位？",
        level: "系统",
        a: "先确认裁剪发生在哪一层：用 Layout Inspector 看节点的 bounds 是否超出父节点，再在可疑的自定义 Layout 里打印 constraints 与最终 size。常见原因是 requiredSize 越界、百分比基于 wrapContent、或者固定 dp 在小屏上超过可用宽度。还要排除字体缩放与显示尺寸设置，它们会改变文本的自然尺寸，把原本刚好放下的布局推过边界。",
      },
      {
        q: "如何为约束问题设计回归用例？",
        level: "系统",
        a: "覆盖三类输入：极小屏与大屏、字体缩放拉到最大、以及横竖屏切换。断言方式不要用截图比对像素，而是断言关键节点的尺寸关系，比如分隔线高度等于行高、卡片宽度不超过父宽。再补一条「在滚动容器内」的用例，专门验证无界轴上的修饰符不会塌陷。截图测试适合发现视觉回归，尺寸断言适合发现约束错误。",
      },
    ],
    quiz: [
      {
        q: "fillMaxWidth(0.5f) 在 wrapContent 的父层里，基准是什么？",
        options: [
          "屏幕宽度的一半",
          "父层最大宽度的一半，而该上界可能由子内容决定",
          "固定 50dp",
          "父层最小宽度的一半",
        ],
        answer: 1,
        explanation:
          "百分比基于父约束的 maxWidth；wrapContent 的父层上界先由子内容决定，因此结果往往小于预期。",
      },
      {
        q: "LazyColumn 的 item 拿到的约束特征是？",
        options: [
          "高度 tight",
          "高度上界为 Infinity",
          "宽度上界为 Infinity",
          "四边都固定",
        ],
        answer: 1,
        explanation:
          "滚动方向上的上界必须是无限的，容器自己用视口裁剪；因此依赖高度上界的修饰符在 item 内没有意义。",
      },
      {
        q: "requiredWidth 越界时通常的表现是？",
        options: [
          "抛出约束异常",
          "自动缩小到父约束内",
          "被裁剪或与兄弟重叠，且不报错",
          "父层自动扩展",
        ],
        answer: 2,
        explanation:
          "required 系列直接覆盖父约束，父层只负责摆放不校验，越界表现为裁剪或重叠；它不会自动回退，也不会抛异常。",
      },
    ],
  },
  {
    id: "compose-intrinsic-measure",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "intrinsic 协议：四个入口与转发契约",
    subtitle: "自定义容器要能被外层协商，就必须把四个方向的询问如实转达。",
    minutes: 44,
    difficulty: 3,
    tags: ["intrinsic", "custom-layout", "LayoutModifier", "measure-policy", "two-pass"],
    keyPoints: [
      "intrinsic 有四个入口：min/max 乘 width/height；漏答一个方向，外层在该方向就拿到 0。",
      "Layout 与 LayoutModifier 的默认实现相反：Layout 返回 0，LayoutModifier 默认原样转发。",
      "转发不是照抄：padding 加内边距、Row 求和、Box 取最大，语义错了尺寸就偏。",
      "intrinsic 查询在一次布局中可能被多次调用，且只在测量作用域内缓存，实现必须是纯函数。",
      "需要两遍协商的布局要保证预测量与实测输入一致，否则出现抖动与裁切。",
    ],
    sections: [
      {
        type: "p",
        text: "intrinsics 为什么存在，前面已经讲过；这一节讲它作为协议怎么实现。外层布局在真正测量前，会向子项发问：给你这些宽度，你最少需要多高。这个问题会沿 Modifier 链与容器树一路传下去，每个节点都要按自己的语义加工答案。协议有四个入口，缺一个方向，外层在那个方向就拿到 0。自定义容器出问题，多半不是算错，而是漏答。协议的设计意图是先问后测，而不是边测边问。",
      },
      {
        type: "h",
        text: "四个入口，谁在问，谁在答",
      },
      {
        type: "p",
        text: "四个方法成对出现：minIntrinsicWidth、maxIntrinsicWidth、minIntrinsicHeight、maxIntrinsicHeight。给定宽度问高度，给定高度问宽度；Min 表示最紧凑仍能放下内容，Max 表示不额外换行或拉伸时想要多少。对 Text，宽度的 max 是整段不换行的宽度，min 是最长不可断词的宽度；对 Row，宽度是子项求和、高度取最大；对 Box，两个方向都取最大。min 与 max 在 Box 上通常相同，在可换行文本上差别最大。写反不会崩溃，只会让外层算出一个偏大或偏小的值，再拿去做真正的测量，最终表现为留白或裁切。关键差异在默认实现：自定义 Layout 不覆写 intrinsic 时返回 0，外层一旦用 IntrinsicSize 包住就得到 0 高度，整块内容消失；LayoutModifier 的默认实现则是原样转发，漏写通常不会塌陷，但会算错。转发时还要注意方向：给定宽度问高度，不能拿宽度的答案去回答高度的问题。Text 的高度 intrinsic 与行数、行高、字体缩放都有关，所以它在不同系统设置下会给出不同的数。",
      },
      {
        type: "code",
        title: "自定义容器与修饰符的 intrinsic 实现",
        language: "kotlin",
        code: "class TwoPane(private val gap: Dp) : Layout {\n    override fun MeasureScope.measure(\n        measurables: List<Measurable>,\n        constraints: Constraints,\n    ): MeasureResult {\n        val gapPx = gap.roundToPx()\n        val available = if (constraints.hasBoundedWidth) constraints.maxWidth else constraints.minWidth\n        val paneWidth = ((available - gapPx) / 2).coerceAtLeast(0)\n        val left = measurables[0].measure(Constraints.fixedWidth(paneWidth))\n        val right = measurables[1].measure(Constraints.fixedWidth(paneWidth))\n        val height = maxOf(left.height, right.height)\n        return layout(available, height) {\n            left.placeRelative(0, 0)\n            right.placeRelative(paneWidth + gapPx, 0)\n        }\n    }\n\n    override fun IntrinsicMeasureScope.minIntrinsicHeight(\n        measurables: List<IntrinsicMeasurable>,\n        width: Int,\n    ): Int = measurables.maxOf { it.minIntrinsicHeight(width) }\n\n    override fun IntrinsicMeasureScope.minIntrinsicWidth(\n        measurables: List<IntrinsicMeasurable>,\n        height: Int,\n    ): Int = measurables.sumOf { it.minIntrinsicWidth(height) } + gap.roundToPx()\n\n    // maxIntrinsic 的两个入口语义相同，这里省略，实际实现要一起补齐\n}\n\nclass InsetModifier(private val inset: Dp) : LayoutModifier {\n    override fun MeasureScope.measure(\n        measurable: Measurable,\n        constraints: Constraints,\n    ): MeasureResult {\n        val px = inset.roundToPx()\n        val placeable = measurable.measure(constraints.offset(-px, -px))\n        return layout(placeable.width + px * 2, placeable.height + px * 2) {\n            placeable.placeRelative(px, px)\n        }\n    }\n\n    override fun IntrinsicMeasureScope.minIntrinsicWidth(\n        measurable: IntrinsicMeasurable,\n        height: Int,\n    ): Int = measurable.minIntrinsicWidth(height) + inset.roundToPx() * 2\n\n    // 其余三个入口同理：加上装饰尺寸后转发\n}",
      },
      {
        type: "p",
        text: "转发不是照抄。padding 要在答案上加内边距，weight 要参与分配，Row 求和、Column 求和、Box 取最大、分隔线取最大。自定义容器还要决定某个方向上是否可拆分：一个横向滚动的容器，宽度的 intrinsic 没有意义，应该返回 0 或直接抛异常，而不是编一个数。答错比不答更危险，因为外层会拿它当确定值使用，两遍测量的结果就对不上。自定义 Layout 里如果有多个子项，intrinsic 要遍历全部子项，不能只看第一个。返回 0 有时是正确答案：一个纯装饰的容器不参与尺寸协商，就应该明确返回 0 并注释原因，而不是随便编一个值。",
      },
      {
        type: "table",
        headers: ["节点", "宽度 intrinsic", "高度 intrinsic", "默认行为"],
        rows: [
          ["Row", "子项宽度求和", "子项高度取最大", "自定义容器需覆写"],
          ["Column", "子项宽度取最大", "子项高度求和", "自定义容器需覆写"],
          ["Box", "子项取最大", "子项取最大", "自定义容器需覆写"],
          ["padding 修饰符", "加上左右内边距", "加上上下内边距", "LayoutModifier 默认转发"],
          ["Text", "最长词到整行不换行", "按行数累加行高", "由文本测量实现"],
          ["自定义 Layout", "未覆写返回 0", "未覆写返回 0", "塌陷的根源"],
          ["IntrinsicSize.Min 包裹", "触发 min 查询", "触发 min 查询", "一次额外遍历"],
        ],
      },
      {
        type: "h",
        text: "成本、缓存与两遍协商",
      },
      {
        type: "p",
        text: "intrinsic 查询是递归的：每一层向所有子项发问，子项再向下问。嵌套越深，调用次数增长得越快，某些组合下接近指数级。Compose 只在一次测量作用域内做有限缓存，跨帧不复用，因此每帧都会重新协商。动画中的尺寸变化会让协商结果持续变化，表现为抖动；这不是缓存失效，而是输入真的在变。两遍协商的典型是等高行：第一遍问高度，第二遍用固定高度实测。稳定的前提是两次输入一致，若 intrinsic 实现里读了会变化的状态，第一遍和第二遍拿到不同的数，最终尺寸与预测量对不上，表现为分隔线短一截或文本被裁。所以 intrinsic 实现必须是纯函数：只依赖传入的宽高与自身配置，不做测量、不读快照状态、不分配大对象。两遍协商还会放大组合与测量的耦合：预测量发生在测量阶段，读取的状态必须在同一帧内稳定。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "惰性容器不回答 intrinsic",
        text: "LazyColumn 不知道子项数量，SubcomposeLayout 要等测量阶段才组合，两者都不实现 intrinsic 查询。给它们套 IntrinsicSize 会得到 0 高度或直接抛异常。可滚动内容里需要等高，只能把关系限制在单个 item 内部，或改用固定高度、背景绘制。",
      },
      {
        type: "h",
        text: "取舍：先问能不能不用",
      },
      {
        type: "p",
        text: "替代方案按成本从低到高排：固定尺寸、weight、matchParentSize、背景绘制，最后才是 intrinsic。判断标准是「去掉它之后是否只能硬编码」；如果只是想画一条和行等高的线，背景绘制比协商便宜得多，代价是不参与点击与语义。真正需要它的是内容自然尺寸必须参与兄弟对齐、且内容有限可预知的场景，例如设置项、键值表、流式标签。如果只是为了让一行里的两个文本等高，用 maxLines 与固定 lineHeight 往往比 intrinsic 更便宜。也可以量化：如果 intrinsic 让一次布局的测量次数翻倍，而收益只是省掉一个固定高度，就不值得投入，也不值得为它多增加一次协商。另一种替代是把等高交给表格类容器统一实现，让协商集中在一处，而不是散落在每个行组件里。",
      },
      {
        type: "p",
        text: "观测方式：在 intrinsic 实现里统计调用次数与传入的 width。一次布局被问六次、宽度每次不同，都是可以直接看到的信号。如果调用次数随嵌套层数快速上升，说明某处把本可以推迟到 measure 阶段的事提前到了协商阶段。修法通常是减少嵌套，或者把等高关系收敛到一个自定义容器里统一处理，让协商只发生一次。把 intrinsic 的调用次数纳入性能基线，比在出问题时才去翻代码更主动。",
      },
    ],
    interview: [
      {
        q: "为什么自定义 Layout 必须覆写 intrinsic？",
        level: "高频",
        a: "Layout 的默认实现四个 intrinsic 都返回 0。外层一旦用 IntrinsicSize 包住这个容器，问到的就是 0，然后拿 0 去测量，整块内容消失。它不崩溃，所以很难查。覆写时要按容器语义转发给子项：求和、取最大或加上装饰尺寸，四个方向最好一起补全，否则换一个方向协商又会塌。",
      },
      {
        q: "minIntrinsicWidth 与 maxIntrinsicWidth 的语义差别是什么？",
        level: "高频",
        a: "min 是「最紧凑仍能放下内容」的尺寸，max 是「不额外换行或拉伸时想要」的尺寸。对文本，min 宽度是最长不可断词的宽度，max 是整行不换行的宽度；对 Row，两者通常都等于子项求和减去可压缩部分。用错方向会让外层算出偏小或偏大的值，最终表现为挤压或留白，而不会报错。",
      },
      {
        q: "Layout 与 LayoutModifier 的默认 intrinsic 行为为什么不同？",
        level: "进阶",
        a: "Layout 是容器，它可能改变子项的数量与排布，无法给出通用答案，所以默认返回 0，逼你显式实现。LayoutModifier 只是包裹一层，子项仍是唯一内容，默认转发是合理近似。但「近似」会在引入装饰时失真，比如加内边距、加边框，必须自己把装饰尺寸加回答案，否则外层会把内容排得比实际小。",
      },
      {
        q: "一次布局里 intrinsic 会被调用几次？",
        level: "进阶",
        a: "取决于外层怎么问，可能一次也不问，也可能多次：横向协商问宽度、纵向协商问高度，嵌套容器还会逐层转发。同一次测量作用域内有有限缓存，跨帧不复用。调用次数多本身不是错，错的是实现有副作用或读快照状态，导致两次调用返回不同结果。用计数打点能直接看出调用规模。",
      },
      {
        q: "可滚动列表里要做等高行，怎么做？",
        level: "系统",
        a: "不能对整个列表用 IntrinsicSize，因为 Lazy 不回答 intrinsic。可行路径有三条：把等高关系限制在单个 item 内部，item 内是有限内容，intrinsic 可用；给行一个固定高度或最小高度，放弃内容自适应；用背景绘制代替独立的装饰节点，让线条不参与测量。选择取决于内容是静态还是动态，动态内容用固定高度最稳。",
      },
      {
        q: "线上出现「分隔线短一截」，如何判断是不是 intrinsic 引起的？",
        level: "系统",
        a: "先看布局结构里是否有 IntrinsicSize 包裹，以及分隔线是否用 fillMaxHeight。再看文本是否在协商之后发生了变化：异步加载、字体缩放、动态换行都会让实测高度大于预测量，于是线短一截。定位手段是在 intrinsic 实现里打印每次的 width 与返回高度，对比最终测量结果。修法是让预测量与实测输入一致，或改用背景绘制。",
      },
    ],
    quiz: [
      {
        q: "自定义 Layout 未覆写 intrinsic 时，外层问到的值是？",
        options: [
          "0",
          "子项的最大值",
          "父约束的上界",
          "抛出异常",
        ],
        answer: 0,
        explanation:
          "Layout 的默认实现返回 0，不会转发也不会抛异常；包在 IntrinsicSize 里就会塌陷成 0 高度，这是最难查的一类布局问题。",
      },
      {
        q: "给 Row 实现宽度 intrinsic 时，正确做法是？",
        options: [
          "取子项最大值",
          "子项宽度求和",
          "返回父约束上界",
          "固定返回 0",
        ],
        answer: 1,
        explanation:
          "Row 横向排列，宽度是子项之和，高度取最大；取最大是 Box 的语义，写反会让外层把行排窄。",
      },
      {
        q: "intrinsic 实现里读取会变化的 State 会导致？",
        options: [
          "编译失败",
          "预测量与实测不一致，出现抖动或裁切",
          "自动触发重组并修正",
          "缓存永久失效，但没有其他影响",
        ],
        answer: 1,
        explanation:
          "两遍协商要求输入一致；读快照状态会让两遍拿到不同的数，最终尺寸与预测量对不上，表现为抖动、线短一截或文本被裁。",
      },
    ],
  },
];

export const JETPACK_PLUS2_A_CHECKS = {
  "compose-composition-local": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "staticCompositionLocalOf 的值变化时，为什么失效范围是整片内容？",
      options: [
        "它不登记读取点，只能让 Provider 的 content 整体失效",
        "它内部没有 State，无法发出通知",
        "它每次读取都会创建新的组合作用域",
        "它的值必须实现 Parcelable，变化时重建整棵树",
      ],
      answer: 0,
      explanation:
        "静态 local 省掉了读取登记，运行期不知道谁读过它，只能在值变化时让 Provider 的 content 整体重跑。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Provider 每次重组都 provide 一个新创建、且没有重写 equals 的对象，读取者会怎样？",
      options: [
        "不会重组，local 只在首次组合时读取一次",
        "因为结构相等比较不成立，读取者被失效并重组",
        "Provider 会抛出异常",
        "只有 static local 会受影响",
      ],
      answer: 1,
      explanation:
        "读取者把 local 的值当作 State 读取，默认按结构相等比较；没有重写 equals 的新实例比较不成立，于是失效。若值相等，这次 provide 不会触发重组。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "主题切换后某块颜色不变，代码在 remember 的 init 里读了 LocalAccent.current，根因是？",
      options: [
        "static local 不支持主题切换",
        "init 只在首次组合执行，local 变化不会让缓存失效",
        "Provider 的层级不够深",
        "颜色值不是稳定类型",
      ],
      answer: 1,
      explanation:
        "缓存本身不是读取点；把 local 值当作 key，或者把读取放回组合函数体，才会随值变化重新执行。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "在点击回调里读 LocalUser.current，得到的是？",
      options: [
        "始终是最新值",
        "组合期那次读取的快照",
        "总是默认值",
        "每次读取都会触发一次重组",
      ],
      answer: 1,
      explanation:
        "非组合上下文读取不会登记依赖，也不会重新查找，只沿用组合期快照；要最新值就用 rememberUpdatedState 桥接。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "下面哪类数据最适合放进 CompositionLocal？",
      options: [
        "购物车条目列表",
        "当前页面的播放进度",
        "字体缩放与布局方向",
        "一次性 Snackbar 事件",
      ],
      answer: 2,
      explanation:
        "环境类、横切、少变的值适合 local；业务状态走 ViewModel，一次性事件需要消费语义，不能放在 State 里。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "推送直达的详情页偶发「没有主题」，同时切换账号后头像不刷新。已知详情页由独立 Activity 承载，Provider 只在主壳根组合里，登录态用 static local 提供。最合理的修复组合是？",
      options: [
        "详情页补齐 Provider，并把登录态改成 compositionLocalOf",
        "把所有 local 改成 static，减少读取开销",
        "在详情页读取处补默认值，登录态继续用 static",
        "把 Provider 移到每个叶子节点，登录态改成全局单例",
      ],
      answer: 0,
      explanation:
        "入口缺少 Provider 要补齐或统一根组合；static 存会变的登录态无法精确失效，必须改成动态 local 或交给 ViewModel。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "某页每帧重组，团队把三个环境值都改成 dynamic local 后读取点频繁失效；另一页用 static local 存登录态，切换账号后局部不刷新。要同时解决，正确判断是？",
      options: [
        "两者都应该用 static，读取开销最低",
        "少变环境用 static，会变状态用 dynamic 或移出 local",
        "两者都应该用 dynamic，精度最高",
        "禁用 local，全部改成普通参数",
      ],
      answer: 1,
      explanation:
        "选择依据是变化频率与是否需要精确失效；static 省开销但影响整片，dynamic 精确但每次读取都要登记与比较。",
    },
  ],
  "compose-recomposition-scope": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一次 State 写入后，失效被投递给谁？",
      options: [
        "整棵组合树",
        "读过该 State 的最近可重启 group",
        "页面级 ViewModel",
        "所有 @Composable 函数",
      ],
      answer: 1,
      explanation:
        "读取时登记的是最内层 restartable group，写入后只有这些 scope 失效，兄弟子树与未读取过的节点不受影响。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把读取从页面顶部下沉到子组件，主要收益是？",
      options: [
        "减少状态数量",
        "缩小失效范围，兄弟子树不再重跑",
        "把重组变成只绘制",
        "让快照无法再通知",
      ],
      answer: 1,
      explanation:
        "失效范围由读取位置决定；读取下沉后只有叶子的 group 被登记，父层与其他子节点不再因为这份状态而重跑。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "List 为什么会被推断为不稳定？",
      options: [
        "接口类型可能是可变实现，编译器无法保证内容不变",
        "List 一定比数组慢",
        "List 不能作为参数传递",
        "List 的 equals 总是返回 false",
      ],
      answer: 0,
      explanation:
        "稳定性推断基于类型能否保证不可变；接口类型允许 MutableList 实现，只能保守判为不稳定，导致子组件无法跳过。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "父层把 items.filter { it.unread } 的结果传给子列表，子列表始终无法跳过，根因是？",
      options: [
        "filter 会修改原列表",
        "每次重组都产生新 List，equals 不相等",
        "子列表没有加 remember",
        "filter 只能用于不可变集合",
      ],
      answer: 1,
      explanation:
        "新实例让参数比较恒不相等；把过滤放进 ViewModel 的 State，或让子层用 remember(items) 自己算，才能恢复跳过。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "滚动偏移使用 Modifier.offset { } 而不是 offset(dp) 的关键收益是？",
      options: [
        "lambda 版本不改变布局，所以不需要测量",
        "读取发生在 layout 阶段，不触发重组",
        "直接传 dp 会导致绘制错位",
        "lambda 版本会自动 remember 偏移值",
      ],
      answer: 1,
      explanation:
        "lambda 把读取推迟到 layout 阶段，State 变化只让布局失效；直接传 dp 会在组合期读取，从而触发组合重跑。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "输入框每敲一个字礼物榜就抖动，同时悬浮按钮的缩放动画也在每帧走组合。最合理的修复组合是？",
      options: [
        "把输入状态提升到页面顶部，统一管理",
        "文本读取下沉到输入框、动画用 graphicsLayer 延迟读取、回调 lambda 做稳定化",
        "给礼物榜加更多 remember 缓存",
        "关闭 strong skipping，减少误跳过",
      ],
      answer: 1,
      explanation:
        "三条分别对应失效范围、读取阶段与参数稳定性；提升到顶部只会扩大范围，加缓存不改变失效投递。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "已经把整页 UiState 拆成多个 State 并下沉读取，仍有节点每帧重跑。最可能的剩余原因是？",
      options: [
        "State 拆得不够细，必须继续拆",
        "父层仍读取了高频值，或传下去的 lambda 与集合每次新建",
        "SlotTable 的间隙缓冲发生搬移",
        "Recomposer 每帧都会重跑全部 group",
      ],
      answer: 1,
      explanation:
        "读取下沉只解决读取位置，参数不稳定仍会把失效带进子层；需要检查 lambda 是否 remember 化、集合是否稳定类型。",
    },
  ],
  "compose-remember-saver": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Saver 的 save 返回值必须满足什么条件？",
      options: [
        "必须是 data class",
        "必须能被 Bundle 承载",
        "必须实现 Serializable",
        "必须是 String",
      ],
      answer: 1,
      explanation:
        "save 的结果会写进 SavedState 的 Bundle，类型不受支持时在保存阶段失败；Serializable 只是可承载类型之一。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把 rememberSaveable(stateSaver = X) 换成 rememberSaveable(saver = X) 后恢复失败，最可能的原因是？",
      options: [
        "saver 只能保存基本类型",
        "两者保存的对象层级不同，恢复出来的类型不符合预期",
        "stateSaver 已被废弃",
        "saver 不支持进程重建",
      ],
      answer: 1,
      explanation:
        "stateSaver 处理 MutableState 里的 T，saver 直接处理 T；混用会让保存与恢复的对象层级错位，表现为类型不符或读写不生效。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "rememberSaveable 的恢复发生在什么时候？",
      options: [
        "首次组合之前，init lambda 直接拿到恢复值",
        "首次绘制之后由副作用写回",
        "用户第一次交互时懒恢复",
        "ViewModel 创建时转发恢复",
      ],
      answer: 0,
      explanation:
        "registry 在组合前就绪，命中时直接返回恢复值而不执行 init；依赖默认值的逻辑必须放在恢复之后。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "restore 里对旧版本可能缺失的键直接强转，后果通常是？",
      options: [
        "自动补上默认值",
        "升级安装后打开页面即崩溃",
        "键会被忽略，不影响结果",
        "Bundle 会自动迁移旧键",
      ],
      answer: 1,
      explanation:
        "缺失键强转会抛类型转换异常；restore 必须对每个键做存在性判断并给默认值，这是灰度期最常见的崩溃来源之一。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要在两个页面之间共享可恢复的筛选条件，最合适的方案是？",
      options: [
        "两个页面用同一个 rememberSaveable key",
        "ViewModel 或 SavedStateHandle",
        "把值写进静态变量",
        "用 SaveableStateHolder 加全局 key",
      ],
      answer: 1,
      explanation:
        "rememberSaveable 的作用域是当前 registry，离开页面即清理；跨页面共享要用 ViewModel，需要进程恢复则用 SavedStateHandle。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "某页把商品列表与缩略图都塞进 Saver，灰度后其他页面在后台切换时偶发 TransactionTooLargeException。最合理的修复是？",
      options: [
        "给 Saver 加 try-catch，失败就跳过保存",
        "只保存商品 id 与筛选参数，大对象重建时重新加载",
        "把 Bundle 换成 SharedPreferences 同步写入",
        "减少页面数量，避免同时保存",
      ],
      answer: 1,
      explanation:
        "SavedState 走 Binder 且容量是进程级共享的，塞大对象会波及其他页面；只存最小输入，重建时重新加载才是根因修复。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用升级后部分用户恢复即崩，另一些用户恢复后输入框光标跳到末尾。要同时修复，最合理的组合是？",
      options: [
        "restore 对缺失键给默认值并保留旧键迁移，输入框改存 TextFieldValue",
        "关闭 rememberSaveable，全部改用静态变量",
        "把崩溃处加 try-catch，光标问题交给系统",
        "升级时清空所有用户数据",
      ],
      answer: 0,
      explanation:
        "崩溃来自缺失键强转，光标来自只保存了文本；前者做键迁移与默认值，后者要保存包含选区与光标位置的完整值。",
    },
  ],
  "compose-slot-table": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SlotTable 的 group 主要记录什么？",
      options: [
        "View 的绘制指令",
        "key、槽位区间与子 group 范围",
        "Composable 的参数类型",
        "线程与调度信息",
      ],
      answer: 1,
      explanation:
        "group 是结构单位，记录身份与区间；值存在槽位里，绘制指令与调度信息不属于 SlotTable。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "「位置即身份」成立的原因是？",
      options: [
        "每个 composable 都有唯一的类名",
        "group 的 key 由源码位置与同级序号生成，同一调用点每次得到同一个 key",
        "SlotTable 用对象引用作为键",
        "编译器给每个函数分配了递增 id",
      ],
      answer: 1,
      explanation:
        "位置哈希加同级序号决定了 group 的 key，槽位才能按位置复用；这也是条件分支互换位置会串状态的原因。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "movableContentOf 能保留 remember 值的关键是？",
      options: [
        "它把值序列化后重新写入",
        "它移动整段 group，槽位与已启动的 effect 一起搬走",
        "它给内容加了新的 key",
        "它把状态提升到了 ViewModel",
      ],
      answer: 1,
      explanation:
        "移动而不是重建，槽位不释放，remember 的值与已启动的 effect 都保留；序列化与 key 重写都不是它的机制。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Lazy 列表 item 里的普通 remember 滚回来为什么丢了？",
      options: [
        "因为 items 的 key 不稳定",
        "因为离屏时子组合被销毁，只有 rememberSaveable 进入 registry",
        "因为 SlotTable 容量有限会淘汰旧值",
        "因为列表复用了同一个 group",
      ],
      answer: 1,
      explanation:
        "销毁会释放 group 与槽位；可恢复状态走 SaveableStateRegistry，普通 remember 没有这条通道。key 影响的是取回哪一份状态。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "出现「组合已销毁但节点还在」的泄漏，最可能的原因是？",
      options: [
        "SlotTable 的间隙缓冲没有压缩",
        "Applier 没有执行 remove，节点未脱离父节点",
        "remember 的 key 不稳定",
        "reusableContent 被调用两次",
      ],
      answer: 1,
      explanation:
        "节点增删由组合提交后经 Applier 执行；自定义 Applier 或宿主销毁顺序错误，会让槽位已释放而节点仍挂在树上。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "底部导航切换 tab 后输入内容与滚动位置都丢失，且内存中节点数量持续上涨。最合理的修复组合是？",
      options: [
        "用 SaveableStateHolder 按 tab 保存状态，并检查 Applier 的 remove 是否执行",
        "把 tab 内容全部改成 remember，减少销毁",
        "每次切换都重建 Activity",
        "给 tab 内容加更多 key()",
      ],
      answer: 0,
      explanation:
        "切换会销毁子组合，需要 SaveableStateHolder 保留可恢复状态；节点上涨说明 Applier 侧有未释放的节点，要单独修。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "用 if 在两个分支间切换后状态总是重置，改成在同一个位置用 key 区分仍未解决。最可能的解释是？",
      options: [
        "两个分支本来就是不同 group，key 只改身份不会复用另一分支的槽位",
        "key 必须与 remember 一起使用",
        "SlotTable 不支持 if 语句",
        "分支切换会清空整个 SlotTable",
      ],
      answer: 0,
      explanation:
        "分支是不同 group，切换即移除与新建；要保留状态得把状态提升到分支之外，或用 movableContentOf 移动内容。",
    },
  ],
  "compose-layout-constraints": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "fillMaxWidth(0.5f) 放在 wrapContent 的父层里，基准是？",
      options: [
        "屏幕宽度的一半",
        "父约束最大宽度的一半，而上界可能由子内容决定",
        "固定 50dp",
        "父层最小宽度的一半",
      ],
      answer: 1,
      explanation:
        "百分比基于父约束的 maxWidth；wrapContent 的上界先由子内容决定，因此结果往往小于预期。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "requiredWidth 超出父约束时，通常的表现是？",
      options: [
        "抛出约束异常",
        "自动缩小到父约束内",
        "被裁剪或与兄弟重叠，且不报错",
        "父层自动扩展",
      ],
      answer: 2,
      explanation:
        "required 系列直接覆盖父约束，父层只负责摆放不校验，越界表现为裁剪或重叠，不会自动回退也不会抛异常。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "LazyColumn 的 item 拿到的约束特征是？",
      options: [
        "高度 tight",
        "高度上界为 Infinity",
        "宽度上界为 Infinity",
        "四边都固定",
      ],
      answer: 1,
      explanation:
        "滚动方向的上界必须是无限的，容器自己用视口裁剪；因此依赖高度上界的修饰符在 item 内没有意义。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "在 Row 里给第二个子项写 fillMaxHeight，结果高度为 0，原因是？",
      options: [
        "Row 不支持垂直方向的填充",
        "交叉轴高度由最高的子项决定，父层没有给定高度上界",
        "fillMaxHeight 只能用于 Column",
        "子项的顺序写反了",
      ],
      answer: 1,
      explanation:
        "Row 在交叉轴传给子项的是父约束，高度上界取决于最高的子项；没有确定上界时，填满高度就退化为 0。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Row 里的长文本把旁边的按钮挤出屏幕，最合理的修法是？",
      options: [
        "给按钮加 requiredWidth",
        "给文本加 weight(1f, fill = false) 或宽度上限",
        "把 Row 换成 Box",
        "给文本设置 softWrap = false",
      ],
      answer: 1,
      explanation:
        "Row 先测量无 weight 的子项，文本按自己的宽度需求取尺寸；用 weight 或宽度上限先收敛约束，按钮才有空间。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "卡片在 LazyColumn 的 item 里高度塌陷，同组件放进 Dialog 后又出现百分比宽度异常。最可能的原因是？",
      options: [
        "两处的约束来源不同：item 高度无界，Dialog 用窗口约束",
        "Dialog 不支持 Compose 布局",
        "LazyColumn 的 item 不支持 wrapContent",
        "卡片的 Modifier 顺序写错了",
      ],
      answer: 0,
      explanation:
        "惰性容器的 item 高度上界无限，Dialog 是独立窗口；同一段布局在两种约束下表现不同，要按各自的上界设计。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "自定义 Layout 直接透传父 constraints 后，子文本的换行位置与预期不符，外层还出现裁剪。最合理的修复是？",
      options: [
        "按容器语义重新构造子约束，并显式处理无界方向",
        "改用 requiredWidth 强制宽度",
        "把文本换成单行显示",
        "给容器加固定高度",
      ],
      answer: 0,
      explanation:
        "透传把父层边界当成自己的边界，容器没有引入自己的约束；按语义重写并处理 Infinity，才能让子项正确换行且不越界。",
    },
  ],
  "compose-intrinsic-measure": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "自定义 Layout 未覆写 intrinsic 时，外层问到的值是？",
      options: [
        "0",
        "子项的最大值",
        "父约束的上界",
        "抛出异常",
      ],
      answer: 0,
      explanation:
        "Layout 的默认实现返回 0，不转发也不抛异常；包在 IntrinsicSize 里就会塌陷成 0 高度，这是最难查的一类布局问题。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "LayoutModifier 默认的 intrinsic 行为是？",
      options: [
        "返回 0",
        "原样转发给被包裹的内容",
        "返回父约束上界",
        "抛异常要求显式实现",
      ],
      answer: 1,
      explanation:
        "修饰符只包裹一层，默认把问题转发给唯一子项；但引入内边距或边框后必须自己加上装饰尺寸，否则会算小。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "给 Row 实现宽度 intrinsic 时，正确做法是？",
      options: [
        "取子项最大值",
        "子项宽度求和",
        "返回父约束上界",
        "固定返回 0",
      ],
      answer: 1,
      explanation:
        "Row 横向排列，宽度是子项之和、高度取最大；取最大是 Box 的语义，写反会让外层把行排窄。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "intrinsic 实现里读取会变化的 State 会导致？",
      options: [
        "编译失败",
        "预测量与实测不一致，出现抖动或裁切",
        "自动触发重组并修正",
        "缓存永久失效但没有其他影响",
      ],
      answer: 1,
      explanation:
        "两遍协商要求输入一致；读快照状态会让两遍拿到不同的数，最终尺寸与预测量对不上，表现为抖动、线短一截或文本被裁。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "关于 intrinsic 的调用次数与缓存，正确的描述是？",
      options: [
        "一次布局只会问一次，结果跨帧缓存",
        "可能被多次询问，只在当前测量作用域内有限缓存",
        "只有 Text 会触发 intrinsic",
        "每个 composable 每帧只问一次且永久缓存",
      ],
      answer: 1,
      explanation:
        "外层可能按宽高分别询问并逐层转发，跨帧不复用；实现必须是纯函数，否则多次调用会返回不一致的结果。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "要在 LazyColumn 里做「每行右侧分隔线与文本等高」，最可行的方案是？",
      options: [
        "给整个 LazyColumn 套 height(IntrinsicSize.Min)",
        "把等高关系限制在单个 item 内实现，或改用背景绘制装饰线",
        "给每个 item 加 fillMaxHeight",
        "在 item 里调用 minIntrinsicHeight",
      ],
      answer: 1,
      explanation:
        "Lazy 不实现 intrinsic 查询，整体套 IntrinsicSize 会得到 0 或异常；把关系限制在 item 内部，或用绘制代替独立的装饰节点，才可行。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "设置页的分隔线比文本短一截，同一行的自定义 Modifier 还加了上下内边距。最可能的根因组合是？",
      options: [
        "自定义 Layout 漏写 intrinsic 返回 0，且 Modifier 未把内边距计入答案",
        "文本的 maxLines 设置过小",
        "分隔线没有使用 fillMaxWidth",
        "Lazy 列表的 key 不稳定",
      ],
      answer: 0,
      explanation:
        "漏写会让预测量偏小甚至为 0，未加内边距会让答案偏小；两者都会让实际行高大于预测量，于是线短一截。",
    },
  ],
};

export const JETPACK_PLUS2_A_CAPSTONES = {
  "compose-composition-local": {
    title: "场景：深链进入的详情页没有主题",
    scenario:
      "推送直达的详情页偶发「按钮全灰、字号偏小」，页面由独立 Activity 承载 ComposeView，主题 Provider 只写在主壳的根组合里。灰度还发现切换账号后头像不刷新，系统字体缩放变化要杀掉进程才生效。排查时有人主张把 local 全部改成 dynamic，有人建议在详情页再包一层 Provider，也有人认为默认值给 null 就够兜底了。",
    questions: [
      {
        q: "要确认详情页是否真的不在 Provider 之下，最直接的证据是？",
        options: [
          "在详情页读取点打印 local 值，并检查该 Activity 的根组合是否包了 Provider",
          "统计详情页的冷启动耗时",
          "查看 APK 里的主题资源文件",
          "对比主壳与详情页的重组次数",
        ],
        answer: 0,
        explanation:
          "读取点的实际值与根组合的 Provider 结构能直接区分「没提供」与「提供了但值不对」，其余三项都无法回答这个问题。",
      },
      {
        q: "要同时修复主题缺失与切换账号不刷新，最合理的组合是？",
        options: [
          "详情页补齐 Provider，并把登录态改成 compositionLocalOf",
          "把登录态也改成 static local，减少读取开销",
          "详情页每次进入都重建 Activity",
          "把 Provider 复制到每个按钮内部",
        ],
        answer: 0,
        explanation:
          "入口缺 Provider 要在入口补齐；static 存会变的登录态无法精确失效，必须改成动态 local 或交给 ViewModel。",
      },
      {
        q: "回归时最有价值的覆盖是？",
        options: [
          "只验证主壳入口的主题色",
          "覆盖推送、深链、桌面图标三个入口，切换账号并调整字体缩放，断言颜色与文本尺寸",
          "跑一次 monkey 随机点击",
          "只在模拟器上验证默认主题",
        ],
        answer: 1,
        explanation:
          "三个入口覆盖 Provider 缺失路径，账号切换覆盖动态值，字体缩放覆盖 static 值；只测主壳无法发现直达场景的问题。",
      },
    ],
  },
  "compose-recomposition-scope": {
    title: "场景：直播间输入框让礼物榜抖动",
    scenario:
      "直播互动页把输入文本的 State 读在页面顶部，每敲一个字，礼物榜、弹幕列表与在线人数一起重组；把读取下沉到输入框后仍有节点每帧重跑，因为发送回调每次重组都是新 lambda。悬浮按钮的缩放动画原本用动画值驱动 padding，每帧都在组合阶段算一遍，输入法组词时卡顿最明显，团队一度怀疑是输入法自身的问题。",
    questions: [
      {
        q: "要确认卡顿主要来自组合而不是绘制，应该先看什么？",
        options: [
          "Perfetto 帧内 composition 与 measure/draw slice 的占比，配合 Layout Inspector 的重组计数",
          "APK 的体积与方法数",
          "设备的 CPU 核心数与内存大小",
          "输入框的字数与候选词数量",
        ],
        answer: 0,
        explanation:
          "slice 占比能区分阶段成本，重组计数能定位具体节点；其余指标与单帧内的组合开销没有直接关系。",
      },
      {
        q: "要同时修复礼物榜抖动与动画掉帧，最合理的组合是？",
        options: [
          "把输入状态提升到页面顶部统一管理",
          "文本读取下沉到输入框，动画改用 graphicsLayer 或 offset 延迟读取，发送回调做 remember 化",
          "给礼物榜增加更多 remember 缓存",
          "关闭 strong skipping，让编译器少跳过",
        ],
        answer: 1,
        explanation:
          "三条分别对应失效范围、读取阶段与参数稳定性；提升读取位置会扩大范围，加缓存不改变失效投递。",
      },
      {
        q: "优化上线后，用什么证明效果且没有回归？",
        options: [
          "对比改动前后的主观流畅度评价",
          "macrobenchmark 的帧时长与重组计数基线，加上输入法组词场景的专项用例",
          "统计代码行数与 remember 数量变化",
          "只在旗舰机上录屏对比",
        ],
        answer: 1,
        explanation:
          "帧时长给出客观成本，重组计数证明失效范围收敛，输入法用例覆盖最差路径；主观评价与代码行数都无法量化。",
      },
    ],
  },
  "compose-remember-saver": {
    title: "场景：升级后恢复崩溃，缩略图撑爆 Bundle",
    scenario:
      "版本升级后，部分用户从后台回到商品详情页立刻崩溃，堆栈指向 Saver 的 restore 强转；另一批用户在提交订单后切后台，其他页面开始抛 TransactionTooLargeException。排查发现详情页的 Saver 把整个商品实体与三张缩略图都塞进了 Bundle，restore 还假设所有键都存在，输入框光标恢复后总是跳到末尾。",
    questions: [
      {
        q: "要确认崩溃是否来自键缺失，最直接的证据是？",
        options: [
          "用旧版本保存的 Bundle 回放 restore，观察缺失键处的类型转换异常",
          "统计详情页的打开次数",
          "查看商品接口的返回耗时",
          "对比不同机型的屏幕尺寸",
        ],
        answer: 0,
        explanation:
          "用旧数据回放能稳定复现缺失键路径；其余信息无法区分是键缺失、类型不符还是容量问题。",
      },
      {
        q: "要同时解决崩溃、容量超限与光标错位，最合理的组合是？",
        options: [
          "restore 判空并保留旧键迁移，只存 id 与筛选参数，输入框改存 TextFieldValue",
          "给 restore 加 try-catch，其余保持不变",
          "把 Bundle 换成静态变量保存",
          "升级时清空所有应用数据",
        ],
        answer: 0,
        explanation:
          "判空与迁移解决崩溃，最小输入解决容量，TextFieldValue 解决光标；try-catch 只是掩盖，静态变量无法跨进程恢复。",
      },
      {
        q: "上线前最该补的回归是？",
        options: [
          "只验证全新安装的首次启动",
          "升级安装后进程重建、低内存回收后返回、输入框中英文与表情的光标位置",
          "只跑一次冷启动耗时",
          "只在平板上验证布局",
        ],
        answer: 1,
        explanation:
          "升级安装暴露旧键缺失，低内存回收暴露恢复路径，表情与中英文暴露光标与选区；全新安装不会经过 restore。",
      },
    ],
  },
  "compose-slot-table": {
    title: "场景：底部导航切换后表单被清空",
    scenario:
      "设置页用底部导航承载四个 tab，内容用 when 在同一位置切换。灰度反馈：在通知 tab 填了一半的输入，切走再切回就没了；个人资料页的滚动位置也回到顶部。某次为了让工具栏在 tab 间共享，团队用了 movableContentOf，结果工具栏的展开状态在两个 tab 之间互相串，节点数还随切换次数缓慢上涨。",
    questions: [
      {
        q: "要判断 tab 状态是「被跳过」还是「被销毁」，最直接的依据是？",
        options: [
          "观察对应 group 是否被释放、remember 是否重新执行",
          "统计 tab 的点击次数",
          "查看页面是否发生了重组",
          "对比不同 tab 的布局层级深度",
        ],
        answer: 0,
        explanation:
          "销毁会释放 group 与槽位并让 remember 重新执行，跳过只保留槽位不执行函数体；重组本身无法区分两者。",
      },
      {
        q: "要同时修复输入丢失与工具栏状态互串，最合理的组合是？",
        options: [
          "每个 tab 用 SaveableStateHolder 按 key 保存状态，工具栏改用独立实例或按 tab 区分身份",
          "把四个 tab 全部改成普通 remember",
          "每次切换都重建 Activity",
          "把工具栏内容复制到每个 tab 里各写一份",
        ],
        answer: 0,
        explanation:
          "切换会销毁子组合，需要 SaveableStateHolder 保留可恢复状态；movableContentOf 要求内容只被调用一次，跨 tab 共享同一份会串状态。",
      },
      {
        q: "回归时最该断言的是？",
        options: [
          "切换 tab 后输入与滚动位置仍在、进程重建后能恢复、节点数不随切换增长",
          "只断言 tab 的选中颜色",
          "只验证首次进入各 tab 的布局",
          "只统计 APK 体积变化",
        ],
        answer: 0,
        explanation:
          "三条分别覆盖状态保留、可恢复性与泄漏；颜色与首次布局都无法发现销毁与节点未释放的问题。",
      },
    ],
  },
  "compose-layout-constraints": {
    title: "场景：小屏上卡片高度塌陷",
    scenario:
      "商品列表的卡片在 LazyColumn 的 item 里用了 fillMaxHeight，多数机型正常，小屏与折叠屏展开态出现 0 高；同一张卡片放进 Dialog 做快速预览时，百分比宽度从半屏变成了几乎全屏。设计还要求横向滚动容器里卡片等高，开发直接给整行加了 height(IntrinsicSize.Min)，结果整行消失。",
    questions: [
      {
        q: "要确认卡片高度为 0 是否由无界约束引起，最直接的做法是？",
        options: [
          "在 item 内打印 constraints.hasBoundedHeight 与最终 size",
          "统计列表的滚动帧率",
          "查看卡片背景图的尺寸",
          "对比不同机型的屏幕密度",
        ],
        answer: 0,
        explanation:
          "无界时 hasBoundedHeight 为 false，fillMaxHeight 就没有可填充的上界；最终 size 能确认是约束问题而不是绘制问题。",
      },
      {
        q: "要同时修复 item 塌陷、Dialog 百分比异常与横向等高，最合理的组合是？",
        options: [
          "item 内改为内容自适应或固定高度，Dialog 按窗口宽度算比例，横向行用固定高度或统一的自定义容器",
          "把所有 fillMaxHeight 改成 fillMaxSize",
          "给整行套 IntrinsicSize.Min，让子项自己协商",
          "统一改成 requiredHeight，强制撑满",
        ],
        answer: 0,
        explanation:
          "三处约束来源不同，要分别处理；IntrinsicSize 在横向滚动容器里无效，requiredHeight 会造成越界与重叠。",
      },
      {
        q: "回归覆盖最重要的是？",
        options: [
          "小屏与折叠屏、字体缩放最大、横竖屏切换，断言卡片高度大于 0 且不越界",
          "只在大屏上截图比对",
          "只跑一次冷启动",
          "只验证默认字体下的列表首屏",
        ],
        answer: 0,
        explanation:
          "约束问题在极端尺寸与字体缩放下才暴露；截图比对无法断言高度关系与越界，首屏也无法覆盖滚动与折叠态。",
      },
    ],
  },
  "compose-intrinsic-measure": {
    title: "场景：设置页分隔线短了一截",
    scenario:
      "设置页每行左侧标题、右侧开关，中间一条竖分隔线要与整行等高，行容器用了 Modifier.height(IntrinsicSize.Min)。上线后部分机型分隔线只画到文字一半，另一些行整块高度变成 0。排查发现行容器是自定义 Layout 且没有覆写 intrinsic，行内的自定义 Modifier 加了 12dp 内边距却没算进答案，列表页也照搬了同样的写法。",
    questions: [
      {
        q: "分隔线只画到一半，最可能的原因是？",
        options: [
          "intrinsic 返回的高度小于实际测量高度，比如漏写入口或漏加内边距",
          "分隔线没有使用 fillMaxWidth",
          "文本的 maxLines 设置过大",
          "行容器的 key 不稳定",
        ],
        answer: 0,
        explanation:
          "分隔线高度来自预测量，预测量偏小就会短一截；漏写 intrinsic 与漏加装饰尺寸都会让答案偏小。",
      },
      {
        q: "要同时修复塌陷与线短，最合理的组合是？",
        options: [
          "补全四个 intrinsic 入口，自定义 Modifier 把内边距计入答案，列表内改用背景绘制",
          "给行容器加 requiredHeight",
          "把分隔线改成固定 48dp",
          "把所有行改成固定高度并关闭换行",
        ],
        answer: 0,
        explanation:
          "补全入口解决塌陷，计入装饰解决线短，列表内改用绘制避开惰性容器的限制；固定高度会在字体放大时裁切内容。",
      },
      {
        q: "上线前最该做的验证是？",
        options: [
          "统计 intrinsic 调用次数与返回值，断言行高等于分隔线高，并在字体放大下复测",
          "只验证默认字号下的首屏截图",
          "只统计页面的重组次数",
          "只验证横屏布局",
        ],
        answer: 0,
        explanation:
          "调用次数暴露重复协商，返回值与行高断言直接验证协议是否正确，字体放大覆盖预测量与实测最容易分叉的场景。",
      },
    ],
  },
};
