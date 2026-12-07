// Native Atlas · Jetpack 与 Compose · 工程与跨端（Plus 2 / C）
// 6 个进阶专题：导航图、返回结果、Hilt EntryPoint、ViewModel Factory、Compose 测试与模块边界。
// 每个专题按机制、时序、失败模式与可观测性展开；代码为示意，省略 import 与样板代码。
// 全部使用普通字符串书写，不使用模板字面量与插值。

export const JETPACK_PLUS2_C_TOPICS = [
  {
    id: "compose-navigation-graph",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "导航图与嵌套图：把返回栈画成一棵可推理的树",
    subtitle: "NavHost 不是页面清单，嵌套图决定栈形状、作用域与深链落点。",
    minutes: 43,
    difficulty: 3,
    tags: ["Navigation", "NavGraph", "嵌套图", "深链", "返回栈"],
    keyPoints: [
      "NavHost 持有一棵 NavGraph 树，嵌套图本身是目的地，拥有自己的起始目的地、栈节点与 ViewModel 作用域",
      "子图内共享 ViewModel 必须显式取父 entry 作为 owner，否则每个页面各自的 entry 会各自创建实例",
      "目的地由 route 标识，重复声明在图构建期就会失败；图的组装必须发生在 setGraph 或 NavHost 组合之前",
      "栈形状由 launchSingleTop、popUpTo、saveState 与 restoreState 四个参数决定，按钮防抖不能替代它们",
      "图应声明为可单测的纯函数并随路由契约放在 feature 的 api 模块，深链模板从契约派生而不是另写一份",
    ],
    sections: [
      {
        type: "p",
        text: "很多团队把 NavHost 当成页面清单：每加一个屏幕，就在里面多写一个 composable。这种写法在三个页面以内不会出问题，一旦出现登录流、设置分组、多 Tab，就会同时暴露三个症状：返回键要按很多次才退出、子页面之间共享的状态取到旧实例、深链进来落在错误的起始页。根源不在 API，而在于没有把导航图当成一棵树来设计。树意味着每个节点有父节点，父节点决定子节点的返回行为与作用域，也决定从外部进入时栈从哪里开始生长。把图当列表，栈就只能在运行时靠 popUpTo 反复修补，而每次修补都会留下一个没人说得清的特殊分支，最后连作者也不敢改动那张图。更麻烦的是，这些修补无法被单测覆盖，只能靠人肉回归；图一旦变复杂，改动它的人就只能靠记忆判断影响面，团队越大，回归成本越高。",
      },
      {
        type: "h",
        text: "嵌套图是子图，不是命名空间",
      },
      {
        type: "p",
        text: "NavGraph 由 NavDestination 组成，navigation 声明的嵌套图自身也是目的地，因此可以继续挂子目的地。它有独立的起始目的地，从外部进入时栈上会同时出现父图节点与起始子节点，返回时先退子节点再退父节点。这个结构带来两个真实能力：作用域与深链前缀。子图内的 NavBackStackEntry 是 ViewModel 的 owner，子图整体出栈时，作用域内的实例一起清除；深链前缀则让外部链接落到某个流程内部，而不是永远从首页重建。嵌套图不是包名分层，它改变的是运行时栈与 owner。若把每个页面都包一层图，只会得到更深的栈和更多的 owner，换不来任何作用域收益，还会让返回动画多出一层看不出效果的过渡。此外，嵌套图会影响转场与返回动画的选择：同一张图内的跳转可以共享转场，跨图跳转则需要各图自己声明，这也是很多转场失效的隐藏原因。",
      },
      {
        type: "code",
        title: "子图声明、深链与父 entry 取用",
        language: "kotlin",
        code: "// route 契约与图同源，深链模板由 basePath 统一给出\nNavHost(navController = navController, startDestination = Home) {\n    composable<Home> { HomeScreen() }\n\n    navigation<AccountGraph>(startDestination = Profile) {\n        composable<Profile> { ProfileScreen() }\n        composable<Orders> { OrdersScreen() }\n    }\n\n    composable<Detail>(\n        deepLinks = listOf(navDeepLink<Detail>(basePath = \"acme://item\")),\n    ) { DetailScreen() }\n}\n\n// 子图内共享：owner 必须是子图 entry，而不是当前页面的 entry\n@Composable\nfun OrdersScreen(navController: NavController) {\n    val graphEntry = remember(navController) {\n        navController.getBackStackEntry<AccountGraph>()\n    }\n    val viewModel: AccountViewModel = hiltViewModel(graphEntry)\n    OrdersList(state = viewModel.state)\n}",
      },
      {
        type: "p",
        text: "上面这段代码里，navigation 与 composable 都用了类型安全的路由类，深链只写到 basePath，路径段由序列化器补全。关键是最后几行：hiltViewModel 默认按最近的 ViewModelStoreOwner 创建实例，也就是当前页面的 entry，而每个页面 entry 都有自己的 store。不在同一个 owner 下，两个页面拿到的就是两个对象。忘记传父 entry 的典型症状是：设置页改完昵称，返回订单页仍显示旧昵称，可数据库里已经是新值，排查时会误以为是缓存或 Flow 没订阅。把一个 entry 当成 owner 传下去，这类问题从结构上消失；同时也要记住 owner 不能跨图复用，子图出栈后旧 entry 已失效，继续持有只会拿到过期状态或抛异常。判断 owner 是否用对，有一个简单办法：在子图外再打开同一个页面，如果状态被意外共享，说明 owner 被提到了更高的层级，作用域边界已经画错。",
      },
      {
        type: "h",
        text: "栈形状由四个参数决定",
      },
      {
        type: "p",
        text: "navigate 的核心参数只有四个：route、launchSingleTop、popUpTo 与 restoreState。launchSingleTop 让重复导航到同一目的地时不叠加实例；popUpTo 指定退到哪个目的地，inclusive 决定是否连它一起弹出；saveState 与 restoreState 配合，把被弹出的页面状态保留下来供下次还原。底部导航的经典组合是 popUpTo(图的起始目的地) 加 saveState，再在进入时 restoreState。误用同样典型：只写 popUpTo 不配 saveState，切 Tab 回来滚动位置与输入全丢；只加 launchSingleTop 却不禁用按钮，快速双击仍可能在两次导航之间插入重组，导致入栈两次；返回上一页时再 navigate 回首页，栈会越来越深，最终返回键要按很多次。还有一种隐蔽情况是把 popUpTo 的目标写成当前页面，等于没退栈，日志里看不出异常，只有用户能感觉到返回变慢。这四个参数最好在导航封装的扩展函数里一次性组合好，而不是散落在每个点击回调里；散落的后果是同一类页面行为不一致，排查时只能逐个对比调用点。还有一条与图结构相关的硬约束：同一张图里每个目的地的 route 必须唯一，重复声明会在图组装时抛异常，因此动态拼图的场景要先去重再注册，否则崩溃点会落在进入首页的那一刻，而不是新增页面的调用处。",
      },
      {
        type: "table",
        headers: ["参数或机制", "作用", "常见误用与后果"],
        rows: [
          ["launchSingleTop", "栈顶已是目标时不新建实例", "当作防连点手段，实际仍重复入栈"],
          ["popUpTo + inclusive", "退栈到指定目的地", "把起始页也弹掉，返回直接退出应用"],
          ["saveState / restoreState", "保存并还原被弹出页面的状态", "只 save 不 restore，切 Tab 后滚动与输入丢失"],
          ["deepLink 前缀", "从 URI 直接构造栈", "与路由契约脱节，链接落到错误起始页"],
          ["父 entry 作 owner", "让子图共享同一个 ViewModel", "漏传后每个页面各建实例，状态互不可见"],
        ],
      },
      {
        type: "h",
        text: "图与契约必须同源",
      },
      {
        type: "p",
        text: "导航图最容易腐烂的地方，是它与路由契约各自演化。路由类改了字段名，深链模板没改；接口文档里的路径参数与 navArgument 里的名字不一致；测试用字符串拼 URI，线上走另一套模板。办法是把图声明成纯函数：输入是依赖，输出是一段 NavGraphBuilder 配置，深链模板由契约字段派生，测试直接对该函数断言目的地集合与参数类型，不必启动 Activity。图还应放在各 feature 的 api 模块，由 app 统一组装，任何 feature 都不认识别人的实现。能编译、能单测、能被约束，导航才谈得上可维护。至于参数类型，枚举、时间戳、自定义 ID 都需要 NavType，缺一个就在运行期崩溃，而崩溃点往往在用户点进详情页时才出现；把这类值收敛成 String 或 Long 作为路由参数，在目标页再转回领域类型，图的边界会更薄，深链与推送的构造也更简单。若某个目的地只被深链访问，也要在图里声明它是可到达的，否则链接打开后会落到起始页，而日志里只有一条看不出原因的重定向。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "图不是路由注册表",
        text: "把三十个 composable 平铺在同一个 NavHost 里，编译器不会报错，但栈、owner 与深链全部退化成隐式约定。嵌套图的意义是让这些约定显式化，而不是让目录更好看。",
      },
      {
        type: "list",
        items: [
          "每个嵌套图是否有明确而唯一的用途，而不是为分层而分层",
          "子图内共享 ViewModel 时是否显式传入子图 entry 作为 owner",
          "深链模板是否由路由契约派生，并有断言覆盖",
          "popUpTo 是否与 saveState、restoreState 成对出现",
          "图是否有可单测的纯函数入口，并且归属在正确的模块",
        ],
      },
    ],
    interview: [
      {
        q: "嵌套图和普通 composable 目的地相比，真正的差别是什么？",
        a: "嵌套图本身是一个目的地，拥有自己的起始目的地与 NavBackStackEntry，因此提供 ViewModel 作用域与深链前缀；它不改变 composable 的渲染方式，改变的是栈结构、owner 归属与外部进入时的落点。只为目录整齐而嵌套，只会增加栈深度。",
        level: "高频",
      },
      {
        q: "子图内多个页面共享 ViewModel，为什么默认拿到的不是同一个实例？",
        a: "hiltViewModel 与 viewModel 默认使用最近的 ViewModelStoreOwner，在 Compose 导航里就是当前页面的 NavBackStackEntry，每个 entry 各自持有 store。要共享必须通过 getBackStackEntry 取到子图 entry 并显式作为 owner 传入，作用域才会收敛到子图生命周期。",
        level: "高频",
      },
      {
        q: "底部导航切换 Tab 后滚动位置与输入丢失，最可能缺了什么？",
        a: "缺少 popUpTo 与 saveState、restoreState 的配合，或者用错了 popUpTo 的目标。saveState 让被弹出的 entry 状态留存，restoreState 在重新进入时还原；少了任何一半，行为都会退化成重建，而重建后的滚动位置与输入框内容不会自动恢复。",
        level: "进阶",
      },
      {
        q: "深链直接落到子图内部的页面，返回键会回到哪里？",
        a: "返回落点由 NavController 合成的栈决定。进入子图时系统会按父图与子图的起始目的地补全栈，因此返回通常回到子图起始页，而不是发起深链的外部页面。若产品要求返回直接回到首页，需要在深链处理处显式 popUpTo 或调整子图起始目的地，而不是依赖默认行为。",
        level: "进阶",
      },
      {
        q: "导航图放在哪个模块，如何防止图与路由契约漂移？",
        a: "路由契约与图声明放在 feature 的 api 模块，app 只做组装。深链模板由契约字段派生，图的构建写成纯函数并对目的地集合、参数类型、深链前缀做单测；接口文档与测试引用同一份契约，改名时编译失败或测试失败，漂移才会被拦住。",
        level: "系统",
      },
      {
        q: "多团队并行时，为什么不应让所有页面共享一个全局 NavController？",
        a: "全局单例会抹掉流程边界：栈形状无法按流程隔离，测试之间互相污染，深链也难以落到正确的子图。更稳的结构是按流程或模块划分图，每个图有自己的起始目的地与作用域，由 app 组装成单 Activity 多图，流程之间只通过契约跳转。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "嵌套图带来的主要运行时收益是？",
        options: [
          "让 composable 的渲染层级更浅",
          "提供 ViewModel 作用域与统一的深链前缀，并影响返回栈结构",
          "自动为所有页面生成转场动画",
          "把字符串路由升级成类型安全路由",
        ],
        answer: 1,
        explanation: "嵌套图是目的地，其 entry 成为 owner 并承载深链前缀；渲染层级与类型安全由别的机制决定。",
      },
      {
        q: "子图内两个页面要共享同一个 ViewModel，正确做法是？",
        options: [
          "把 ViewModel 声明成 object 单例",
          "两次调用都用 hiltViewModel()，框架会自动复用",
          "取子图的 NavBackStackEntry 作为 owner 传给 hiltViewModel",
          "把参数通过 SavedStateHandle 互相传递",
        ],
        answer: 2,
        explanation: "默认 owner 是当前页面 entry，只有显式指定子图 entry，两个页面才会命中同一个 store。",
      },
      {
        q: "底部导航切换 Tab 后要保留各自栈与状态，最合理的参数组合是？",
        options: [
          "launchSingleTop 加 popUpTo 起始页",
          "popUpTo 起始页加 saveState，进入时 restoreState",
          "每次切换都调用 popBackStack 再 navigate",
          "关闭 Activity 重建来重置栈",
        ],
        answer: 1,
        explanation: "saveState 保存被弹出 entry 的状态，restoreState 在重新进入时还原，二者必须成对使用。",
      },
    ],
  },
  {
    id: "compose-navigation-result",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "返回结果：把数据写进上一个 entry 的状态",
    subtitle: "结果属于栈上某个 entry，不属于调用者的闭包。",
    minutes: 41,
    difficulty: 2,
    tags: ["Navigation", "SavedStateHandle", "返回结果", "生命周期", "状态恢复"],
    keyPoints: [
      "返回结果的本质是向调用方 entry 的 SavedStateHandle 写入键值，再由调用方观察并消费，而不是持有回调或全局事件总线",
      "写入发生在 popBackStack 之前，通过 previousBackStackEntry 拿到调用方；读取方用 getStateFlow 观察并立即移除键以保证一次性",
      "SavedStateHandle 随 entry 保存与恢复，进程被杀后结果仍在，但语义只属于该 entry 的生命周期，回到首页后不应再依赖它",
      "字符串键必须有统一常量与类型约定，否则同图不同页面写入的类型不一致，读出来就是空值或崩溃",
      "跨图或复杂结果用共享图作用域 ViewModel 或类型安全的结果契约，避免键值对散落在多处",
    ],
    sections: [
      {
        type: "p",
        text: "从 A 页跳到 B 页选一个值，再带回 A 页，是导航里最常见也最容易写坏的需求。直觉方案是给 B 页传一个 lambda，选完调用它把值送回 A。这个方案在旋转、进程回收、返回栈被系统重建时会失效：lambda 属于某次组合的对象图，重建之后指向的是旧实例，甚至已经泄漏。第二个直觉方案是全局事件总线或共享单例，结果是任何页面都能收到本不属于它的结果，测试之间互相污染，还很难说清谁该负责清理。Navigation 给出的答案更克制：结果写在栈上调用方 entry 的 SavedStateHandle 里，由 entry 的生命周期负责保存与恢复，调用方自己决定何时消费、消费几次。还有一个隐形成本：回调把两页的 UI 生命周期绑在一起，B 页在 A 页被回收后调用回调，往往直接崩溃，而栈上的状态不会。",
      },
      {
        type: "h",
        text: "结果落在调用方的 entry 上",
      },
      {
        type: "p",
        text: "导航栈是 entry 的列表，每个 entry 都带一个 SavedStateHandle。B 页在返回前通过 previousBackStackEntry 拿到调用方的 entry，把值写进它的 handle，然后 popBackStack。此时 B 页出栈，A 页重新成为栈顶并回到 RESUMED，A 页的组合读到的就是新值。整个过程没有回调引用，也没有跨页面共享的可变单例；值挂在 A 的 entry 上，A 出栈时随之消失。写入必须在 pop 之前完成，因为 pop 之后 previousBackStackEntry 已经改变，写进去的可能是另一个页面的 handle，表现为结果莫名出现在更早的页面上。如果 B 页是弹出式对话框目的地，previousBackStackEntry 仍然指向 A，这个模型不会因为展示形式不同而改变。反过来，如果 B 页被多次打开，previous 永远只指向紧邻的那一个，结果不会串到更早的页面，这一点比事件总线可预测得多。",
      },
      {
        type: "code",
        title: "写入、观察与一次性消费",
        language: "kotlin",
        code: "// B 页：先写调用方的 handle，再出栈\n@Composable\nfun PickerScreen(navController: NavController) {\n    val caller = remember(navController) { navController.previousBackStackEntry }\n    Button(onClick = {\n        caller?.savedStateHandle?.set(PICKED_ID, selectedId)\n        navController.popBackStack()\n    }) { Text(\"确定\") }\n}\n\n// A 页：观察键值，消费后立即移除，避免旋转与重进时重复触发\n@Composable\nfun EditorScreen(navController: NavController) {\n    val entry = remember(navController) { navController.currentBackStackEntry }\n    val picked by entry.savedStateHandle\n        .getStateFlow<String?>(PICKED_ID, null)\n        .collectAsStateWithLifecycle()\n\n    LaunchedEffect(picked) {\n        val value = picked ?: return@LaunchedEffect\n        entry.savedStateHandle.remove<String>(PICKED_ID)\n        onPicked(value)\n    }\n}",
      },
      {
        type: "p",
        text: "这段代码有两个容易忽略的细节。第一，观察用 getStateFlow 而不是一次性读取，因为写入可能发生在 A 页处于 STOPPED 的时候，一次性读取会错过；而 collectAsStateWithLifecycle 保证只在可见时收集，避免后台无谓工作。第二，消费后立刻 remove，否则旋转屏幕、返回再进入、甚至重组导致的重新收集都会再触发一次，表现为选择器返回后弹了两次 Toast，或者把同一个商品加了两次购物车。移除与处理放在同一个副作用里，顺序是移除在前、业务在后，业务抛异常时不会无限重试同一条结果。若业务必须保证不丢，可以在移除前先把值落进 ViewModel 的状态，再执行有副作用的操作。这也解释了为什么观察点应该放在 A 页的组合里而不是 ViewModel 的 init：init 只执行一次，而 entry 可能经历多次 STOPPED 与 RESUMED，结果可能在不同可见周期到达。",
      },
      {
        type: "h",
        text: "恢复语义与容量边界",
      },
      {
        type: "p",
        text: "SavedStateHandle 会被写入 Bundle 并参与进程重建，所以小对象、ID、枚举字符串是合适的；大图、列表、JSON 字符串不合适，它们会撑大 savedInstanceState，在低端机上触发 TransactionTooLargeException，或者让冷启动明显变慢。结果也不该承担跨会话的职责：用户从 A 进 B 选完返回 A，再退出到首页，A 的 entry 已经出栈，结果自然消失，这是正确行为。如果产品要求跨页面持久共享，那属于数据层或共享 ViewModel，不该塞进导航结果。理解这条边界，能避免把 SavedStateHandle 当成全局缓存使用，也能避免在结果里塞入整个列表对象。容量之外还有时序：Bundle 的恢复发生在组合之前，因此读取方第一次组合就能看到恢复后的值，不需要额外延迟一帧。另一个容量陷阱是列表：把选中的多个 ID 拼成字符串再解析，看起来省事，实际上既难校验类型，又容易在数量变多后超限；改用短 ID 列表或让数据层保存选择结果更稳。",
      },
      {
        type: "table",
        headers: ["方案", "进程重建后", "重复消费风险", "适用场景"],
        rows: [
          ["lambda 回调", "丢失且可能泄漏旧宿主", "低，但引用不可靠", "同屏弹窗、无导航的临时交互"],
          ["全局事件总线", "事件丢失或重复投递", "高，订阅方无法判定归属", "不推荐用于导航结果"],
          ["SavedStateHandle", "随 entry 恢复", "需显式移除键", "单次选择、单值返回"],
          ["共享图作用域 ViewModel", "随图恢复，可持有复杂状态", "取决于消费约定", "多页协作、跨图流程"],
        ],
      },
      {
        type: "h",
        text: "把键值与类型收敛成契约",
      },
      {
        type: "p",
        text: "字符串键最大的问题是无声失败：写的时候用 picked_id，读的时候用 pickedId，编译器不会报错，运行时永远读到 null。工程上的做法是把键定义在路由契约旁边，用 const val 统一定义，并在同一个文件里提供读写扩展函数，让调用方看不到裸字符串。更进一步，可以把结果声明为可序列化的类型安全对象，键由类名派生，读取时做类型校验并记录不符合预期的类型，而不是静默返回空。这样当有人改了写入端的类型，问题会在开发期暴露，而不是等用户反馈选择不生效。测试返回结果也不需要真机：用 TestNavHostController 设置图，手动把 entry 压栈，调用页面逻辑后断言 savedStateHandle 中的键值，再断言 popBackStack 被调用，覆盖写入、消费、旋转三类分支即可。契约还可以承担校验职责：写入前检查类型与长度，读取时对不匹配的值记录一次可观测事件，而不是静默忽略；否则线上只会表现为偶发的选择无效，很难定位到具体版本。",
      },
      {
        type: "callout",
        tone: "info",
        title: "结果的归属是栈，不是页面",
        text: "结果写在调用方 entry 上，因此 A 页必须真正在栈上。若 A 用 popUpTo 把自己弹掉再进 B，B 的 previousBackStackEntry 指向的是别的页面，写完也没人读。测试这类流程时，断言栈而不是断言回调。",
      },
      {
        type: "list",
        items: [
          "写入是否发生在 popBackStack 之前",
          "读取是否用 getStateFlow 而不是一次性取值",
          "消费后是否移除键，移除是否在同一次副作用中",
          "结果体积是否足够小，是否会在 Bundle 里超限",
          "键与类型是否有统一常量或类型安全契约",
        ],
      },
    ],
    interview: [
      {
        q: "为什么用 lambda 回调从 B 页把结果带回 A 页不可靠？",
        a: "回调属于某次组合与某个宿主实例，旋转、进程回收或返回栈重建后，A 页会以新实例重建，旧 lambda 指向的宿主已经失效，轻则丢结果，重则泄漏 Activity。SavedStateHandle 挂在 entry 上，随 entry 保存与恢复，生命周期边界清晰。",
        level: "高频",
      },
      {
        q: "写入返回结果时，为什么必须通过 previousBackStackEntry？",
        a: "结果的读者是调用方，而调用方的状态存放于它自己的 NavBackStackEntry。B 页只能通过 previousBackStackEntry 拿到这个 entry；若写到自己的 handle，A 页永远读不到。且写入要在 pop 之前，pop 之后 previous 已经变成别的页面。",
        level: "高频",
      },
      {
        q: "结果被重复消费的典型原因是什么？",
        a: "读到了键但没有移除，旋转、返回再进入或重新收集时又触发一次；也可能是把结果写进了可重放的 StateFlow 而没有一次性语义。解决方式是在消费的同一副作用里先 remove 再处理，并让处理逻辑幂等。",
        level: "进阶",
      },
      {
        q: "SavedStateHandle 适合放多大的数据，为什么？",
        a: "只适合小对象：ID、枚举、短字符串、少量基本类型。它会被序列化进 Bundle，进程重建时由系统传递，体积过大会触发 TransactionTooLargeException 或拖慢重建。列表、图片、JSON 应放在数据层，用 ID 作为结果传递。",
        level: "进阶",
      },
      {
        q: "跨图或需要多页协作的结果，应该怎么设计？",
        a: "用共享图作用域的 ViewModel 承载协作状态，或定义类型安全的结果契约并统一键与类型；跨进程恢复时再配合 SavedStateHandle 保存必要字段。关键是明确 owner 与消费点，避免多个页面同时观察同一个键而互相抢消费。",
        level: "系统",
      },
      {
        q: "如何为返回结果写不依赖真机的测试？",
        a: "用 TestNavHostController 或直接构造 NavBackStackEntry，压入调用方与目标 entry，执行写入逻辑后断言调用方 savedStateHandle 的键值，再断言 pop 行为；Compose 测试则断言消费后 UI 更新且键被清除。重点是断言状态与栈，而不是断言回调被调用。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "B 页要把选择结果带回 A 页，应该写入哪里？",
        options: [
          "B 页自己的 savedStateHandle",
          "A 页 entry 的 savedStateHandle，通过 previousBackStackEntry 获取",
          "NavController 的全局 SavedStateHandle",
          "Application 级的 SharedPreferences",
        ],
        answer: 1,
        explanation: "结果属于调用方 entry；写自己的 handle 或全局存储，A 页都读不到或读到了不该属于它的值。",
      },
      {
        q: "读取结果时使用 getStateFlow 而不是直接 get，主要因为？",
        options: [
          "get 在协程外不可调用",
          "写入可能发生在读取方不可见时，状态流能在恢复可见后补上最新值",
          "getStateFlow 会自动移除键",
          "get 不支持可空类型",
        ],
        answer: 1,
        explanation: "状态流保留最新值，配合生命周期收集可在回到前台时拿到结果；自动移除仍需显式调用。",
      },
      {
        q: "关于结果的生命周期，哪条描述正确？",
        options: [
          "结果会一直保留到应用退出",
          "结果随 entry 保存与恢复，entry 出栈后不再可用",
          "结果会自动同步到数据层",
          "结果只在同一进程内有效，旋转后必然丢失",
        ],
        answer: 1,
        explanation: "SavedStateHandle 绑定 entry，出栈即消失；它参与进程重建，因此旋转与重建后仍可恢复。",
      },
    ],
  },
  {
    id: "compose-hilt-entrypoint",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "Hilt EntryPoint：在注入点之外取依赖",
    subtitle: "EntryPoint 不是后门，而是把非托管对象接进依赖图的显式契约。",
    minutes: 39,
    difficulty: 3,
    tags: ["Hilt", "EntryPoint", "依赖注入", "作用域", "Compose"],
    keyPoints: [
      "EntryPoint 让 Hilt 无法构造的宿主按组件作用域取依赖：ContentProvider、BroadcastReceiver、第三方回调与纯工具类都靠它接入",
      "EntryPointAccessors 只有 Application、Activity、Fragment、View 四个宿主入口，选错宿主会拿到错误作用域或直接抛异常",
      "入口方法应返回具体依赖而不是整个组件，否则 EntryPoint 会退化成服务定位器，依赖关系从构造函数移到调用点",
      "InstallIn 决定入口挂在哪个组件上，组件销毁后旧引用取到的对象已经失效，长生命周期对象不能持有 Activity 级入口",
      "在 Compose 里优先用宿主注入与 hiltViewModel，EntryPoint 只留给框架回调、启动初始化与测试替换三类场景",
    ],
    sections: [
      {
        type: "p",
        text: "Hilt 的注入点是有边界的：带 AndroidEntryPoint 的 Activity、Fragment、View、Service 可以字段注入，带 HiltViewModel 的 ViewModel 可以构造注入，其余对象一律不在图的构造范围里。可现实中总有对象不由 Hilt 创建：第三方 SDK 的回调、系统在进程启动时调用的 ContentProvider、广播接收器、纯 Kotlin 工具类，它们要么被系统 new 出来，要么被库用自己的工厂创建，构造函数注入根本无从谈起。EntryPoint 就是为这些位置准备的出口：声明一个接口，告诉 Hilt 从这个组件里能取到哪些依赖，再用 EntryPointAccessors 在运行时拿到实现。它解决的是可达性，不是设计问题。滥用会把依赖关系从构造函数搬到调用点，让读代码的人再也看不出这个类依赖了什么，也让测试必须先搭起整套组件才能构造对象。所以判断标准很朴素：能不能通过构造函数或宿主注入拿到，能就不该开入口。入口一旦打开就很难收回：调用点分散之后，删掉它需要改动多处，而保留它的成本几乎为零。",
      },
      {
        type: "h",
        text: "入口是一份显式的依赖清单",
      },
      {
        type: "p",
        text: "EntryPoint 的声明包含两个信息：接口暴露哪些依赖，以及从哪个组件里取。InstallIn(SingletonComponent) 表示入口挂在应用级组件上，方法返回的实例由该组件提供，可以是单例，也可以是未加作用域的临时对象；换成 ActivityComponent，取到的对象就只在当前 Activity 的组件里有效。方法签名应尽量窄，只返回真正需要的那一个依赖，而不是把整个组件或一组依赖都暴露出去。窄入口的好处是调用点能看清依赖，测试替换时也只需要实现一个小接口。把入口写成大而全的门面，等价于在应用里埋了一个服务定位器：时间一长，谁都可以从任何地方取任何对象，模块之间的依赖图变成一张任意连通的网，最终没人能说清某个功能的真实依赖，也没人敢删任何一个看似无用的绑定。另一个判据是入口方法的数量：一个接口只暴露一个能力是契约，暴露五个就成了门面。",
      },
      {
        type: "code",
        title: "广播接收器通过应用级入口取调度器",
        language: "kotlin",
        code: "@EntryPoint\n@InstallIn(SingletonComponent::class)\ninterface SyncEntryPoint {\n    fun scheduler(): SyncScheduler\n}\n\nclass BootReceiver : BroadcastReceiver() {\n    override fun onReceive(context: Context, intent: Intent) {\n        // 系统创建 Receiver，构造注入不可用，只能从应用组件取\n        val entry = EntryPointAccessors.fromApplication(\n            context.applicationContext,\n            SyncEntryPoint::class.java,\n        )\n        entry.scheduler().enqueue(SyncReason.BOOT)\n    }\n}\n\n// 需要 Activity 级依赖时，入口必须挂在对应组件上\n@EntryPoint\n@InstallIn(ActivityComponent::class)\ninterface ScreenEntryPoint {\n    fun screenAnalytics(): ScreenAnalytics\n}\n\n// 在非注入宿主里取：宿主必须真的是 Activity\nval analytics = EntryPointAccessors\n    .fromActivity(activity, ScreenEntryPoint::class.java)\n    .screenAnalytics()",
      },
      {
        type: "p",
        text: "这段代码里最值得记住的是两个匹配关系。第一，InstallIn 的组件与 Accessors 的宿主必须对应：SingletonComponent 用 fromApplication，ActivityComponent 用 fromActivity，FragmentComponent 用 fromFragment，ViewComponent 用 fromView。用 fromApplication 去取 Activity 级依赖，Hilt 找不到对应组件，运行期直接抛 IllegalStateException，而不是返回空。第二，Service 与 BroadcastReceiver 没有专用的 Accessor：它们要么自身标注 AndroidEntryPoint 改用字段注入，要么就用 fromApplication 取应用级依赖。把 Activity 级对象缓存进单例是另一个常见错误，Activity 销毁后对象仍被引用，轻则持有失效的 Context，重则整条页面泄漏；更隐蔽的是，这个错误在端上表现为偶发的空指针，日志里只留下一个与页面无关的栈，排查成本极高。还有一点常被忽略：ContentProvider 在进程启动的早期被调用，此时应用组件虽已可用，但从入口取对象不应触发过重的初始化，否则会直接把冷启动拖慢，而问题往往在低端机上才显形。",
      },
      {
        type: "table",
        headers: ["宿主", "可用入口", "对应组件", "注意事项"],
        rows: [
          ["ContentProvider、工具类", "fromApplication", "SingletonComponent", "只能取应用级依赖"],
          ["Activity 内的非注入对象", "fromActivity", "ActivityComponent 及父组件", "入口随 Activity 销毁而失效"],
          ["Fragment、自定义 View", "fromFragment / fromView", "FragmentComponent / ViewComponent", "View 级对象不要外传给长生命周期"],
          ["Service、BroadcastReceiver", "无专用入口", "字段注入或应用级入口", "取 Activity 级依赖会抛异常"],
          ["Compose 页面", "优先不用", "宿主注入或 hiltViewModel", "入口只用于无法注入的边界"],
          ["Worker、推送回调", "fromApplication", "SingletonComponent", "与 HiltWorker 并存时避免重复初始化"],
        ],
      },
      {
        type: "h",
        text: "作用域决定对象能活多久",
      },
      {
        type: "p",
        text: "EntryPoint 不改变作用域规则，它只是换了一个取对象的入口。从 Activity 组件取到的对象，其生命周期与 Activity 绑定；如果有人把它塞进单例缓存或静态字段，引用就跨越了组件边界，泄漏与失效状态会同时出现。反过来，从应用级入口取 Activity 级依赖根本取不到，异常会在调用点立刻抛出，这反而是好事，问题暴露得足够早。判断一个入口该挂在哪，看的是使用者的生命周期而不是调用点的方便：广播接收器、ContentProvider 这类系统级对象只能用应用级入口；页面内的一次性分析器才用 Activity 级入口。若两个生命周期不匹配，正确做法是缩小依赖，或者把状态放进数据层，而不是用缓存把短命对象续命，后者只会在灰度里变成难以复现的崩溃。灰度和线上事故里，这类错误通常表现为某个页面偶发崩溃，堆栈却指向与页面无关的工具类，只有把组件的创建与销毁时间对齐，才能确认是作用域串了。",
      },
      {
        type: "h",
        text: "在 Compose 与测试里收窄使用面",
      },
      {
        type: "p",
        text: "Compose 页面本身不需要 EntryPoint：宿主 Activity 标注 AndroidEntryPoint 后，hiltViewModel 与字段注入已经覆盖绝大多数场景。真正需要入口的是组合之外的代码：图片加载器的自定义组件、WorkManager 的 Worker、推送回调，以及 Compose Preview 或非 Hilt 的测试宿主。测试里更推荐用 HiltTestApplication 加 TestInstallIn 替换绑定，而不是在测试代码里到处写 Accessors；如果被测对象本来就不依赖 Android，直接传 fake 实现比搭一套组件便宜得多。入口越多，依赖图越难在测试中替换，最终测试会退化成半个集成环境。一个实用的检查是统计入口方法的调用点数量：超过两三个且分散在无关模块，就说明依赖结构本身需要调整，而不是继续加出口。Preview 需要的是假数据而不是真实依赖，这时直接传假实现，比接一个入口再替换绑定更简单。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "入口不是全局容器",
        text: "EntryPoint 暴露的每一个方法，都会成为别人绕过构造函数的理由。评审入口接口时先问：这个对象为什么不能通过构造函数或宿主注入拿到？答不上来就不该加。",
      },
      {
        type: "list",
        items: [
          "入口方法的返回类型是否足够窄，是否暴露了整个组件",
          "InstallIn 的组件与 Accessors 的宿主是否严格对应",
          "取到的对象是否被缓存在生命周期更长的位置",
          "Compose 页面是否误用入口而不是 hiltViewModel",
          "测试是否用 TestInstallIn 替换绑定而不是复制组件",
          "入口的调用点是否集中在一两个边界类里",
        ],
      },
    ],
    interview: [
      {
        q: "什么情况下必须用 EntryPoint，什么情况下不该用？",
        a: "宿主由系统或第三方库创建、构造注入不可达时必须用，例如 ContentProvider、BroadcastReceiver、Worker、推送回调。页面、ViewModel、可注入的 Repository 不该用；它们本就能通过宿主注入或构造函数拿到依赖，走入口只会隐藏依赖关系。",
        level: "高频",
      },
      {
        q: "EntryPointAccessors 的四个宿主分别对应哪个组件？",
        a: "fromApplication 对应 SingletonComponent，fromActivity 对应 ActivityComponent，fromFragment 对应 FragmentComponent，fromView 对应 ViewComponent。组件必须与入口的 InstallIn 匹配，否则运行期抛 IllegalStateException；Service 与 Receiver 没有专用入口。",
        level: "高频",
      },
      {
        q: "为什么入口应该返回具体依赖而不是整个组件？",
        a: "返回组件等于把依赖图变成可任意查询的容器，调用点不再声明自己需要什么，模块边界与测试替换都会失效。窄接口让依赖显式、可替换，也让评审能判断这个入口是否必要。",
        level: "进阶",
      },
      {
        q: "把 Activity 级入口取到的对象缓存到单例里会发生什么？",
        a: "对象随 Activity 销毁而失效，但单例仍持有引用，导致 Activity 与 View 泄漏；后续调用还可能访问已销毁的 Context 或已清空的状态。作用域不匹配时应该缩小依赖或下沉状态，而不是缓存续命。",
        level: "进阶",
      },
      {
        q: "Compose 页面为什么通常不需要 EntryPoint？",
        a: "页面由宿主 Activity 承载，宿主注入与 hiltViewModel 已覆盖字段与 ViewModel 两种注入方式，组合内部还能通过参数传递依赖。把入口写进组合，等于绕过 owner 与作用域，还会让 Preview 与测试更难构造。",
        level: "系统",
      },
      {
        q: "如何在测试中替换 EntryPoint 提供的依赖？",
        a: "优先用 HiltTestApplication 配合 TestInstallIn 替换模块绑定，让入口自然返回 fake；若被测对象不依赖 Android，直接构造并传入 fake 更轻。避免在测试里复制 Accessors 调用，那会把测试绑死在组件结构上。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "BroadcastReceiver 里需要应用级依赖，正确做法是？",
        options: [
          "在 onReceive 里 new 一个 Repository",
          "用 EntryPointAccessors.fromApplication 取声明了 SingletonComponent 的入口",
          "用 EntryPointAccessors.fromActivity 取当前 Activity 的入口",
          "把依赖存进静态字段，在 Application 里赋值",
        ],
        answer: 1,
        explanation: "Receiver 由系统创建且没有专用 Accessor，应用级入口是唯一匹配的取法；静态字段会带来初始化顺序与泄漏问题。",
      },
      {
        q: "入口声明 InstallIn(ActivityComponent)，却用 fromApplication 取，结果是？",
        options: [
          "返回 null，调用方需要判空",
          "自动降级到应用级组件",
          "运行期抛异常，因为应用组件里没有这个入口",
          "编译期报错，无法通过构建",
        ],
        answer: 2,
        explanation: "组件与宿主不匹配时，Hilt 在运行时找不到入口实例并抛异常，编译器不会检查这种字符串式的对应关系。",
      },
      {
        q: "关于入口的粒度，哪条最符合依赖注入的意图？",
        options: [
          "入口应返回整个组件，方便以后扩展",
          "入口应只返回当前调用点真正需要的依赖",
          "入口应把依赖都声明成可空，避免异常",
          "每个类都应该有自己的入口，方便测试",
        ],
        answer: 1,
        explanation: "窄入口保持依赖可见、可替换；返回组件会让入口退化为服务定位器，可空则掩盖配置错误。",
      },
    ],
  },
  {
    id: "compose-viewmodel-factory",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "ViewModel Factory：构造参数、Extras 与状态还原",
    subtitle: "工厂只做两件事：造实例、还原状态，其余交给注入。",
    minutes: 40,
    difficulty: 2,
    tags: ["ViewModel", "Factory", "CreationExtras", "SavedStateHandle", "Compose"],
    keyPoints: [
      "Factory.create(modelClass, extras) 是唯一创建入口，CreationExtras 携带 Application、SavedStateRegistry owner 与 ViewModelStore owner",
      "在 viewModelFactory 的 initializer 里调用 createSavedStateHandle 依赖 extras 中的 owner 键，缺失时抛异常而不是返回空",
      "viewModel(key) 决定实例身份：同一 owner 下相同 key 复用，不同 key 得到不同实例，适合同一屏幕的多份草稿",
      "工厂必须处理未知 modelClass，返回 null 或抛出明确异常，否则错误会推迟到运行期才暴露",
      "只有需要运行时参数时才引入工厂；静态依赖交给构造注入，否则工厂会变成隐藏的服务定位器",
    ],
    sections: [
      {
        type: "p",
        text: "ViewModel 由框架创建，构造函数不能带任意参数，这是它能在配置变更中存活的前提，也是它最难用的地方。早年的写法是自定义 Factory，在 create 里判断 Class，再手动 new 出实例；需要 Application 就实现 AndroidViewModelFactory，需要状态就再套一层 SavedStateViewModelFactory，组合起来很容易漏掉某个分支。引入 CreationExtras 之后，工厂拿到的是一份显式的上下文：Application、SavedStateRegistry 的 owner、ViewModelStore 的 owner 都在里面，SavedStateHandle 也由这份上下文创建。理解 Extras 里有什么、由谁提供，比记住某个 API 的写法更重要，因为绝大多数工厂相关的崩溃都源于这份上下文不完整：要么 owner 没填，要么填的是别的页面的 owner，结果状态写进了错误的 registry。还有一个隐性差异：旧工厂的 create(Class) 在各个 owner 下行为一致，而 Extras 里的 owner 决定状态存到哪里，填错不会报错，只会静默写到别处。判断 Extras 是否完整，最简单的方式是在测试里直接调用 createSavedStateHandle，看它是否抛异常。",
      },
      {
        type: "h",
        text: "Extras 是工厂的输入上下文",
      },
      {
        type: "p",
        text: "CreationExtras 本质是一个带类型键的 Map，生命周期的组件在创建 ViewModel 之前把 owner、Application 与默认参数放进去。SavedStateHandleSupport 读取其中的 SAVED_STATE_REGISTRY_OWNER_KEY 与 VIEW_MODEL_STORE_OWNER_KEY，用它创建带状态恢复能力的 handle；如果调用方没有提供这两个键，createSavedStateHandle 会立刻抛 IllegalArgumentException。这不是框架苛刻，而是状态恢复必须知道存到哪个 registry。因此在 Compose 里通过 viewModel 或 hiltViewModel 创建时一切正常，一旦在纯 JVM 测试或自定义 owner 里手动调用，就必须自己构造 Extras 并填入对应 owner，否则失败点会出现在 ViewModel 的构造里，看起来像构造函数写错，实际是上下文缺项。顺带一提，SavedStateHandle 的默认值只在首次创建时生效，之后以恢复值为准；把默认值当成业务初始化逻辑，往往会在重建后失效。",
      },
      {
        type: "code",
        title: "带运行时参数与状态恢复的工厂",
        language: "kotlin",
        code: "class DraftViewModel(\n    private val draftId: String,\n    private val repository: DraftRepository,\n    private val handle: SavedStateHandle,\n) : ViewModel() {\n    val title: StateFlow<String> = handle.getStateFlow(KEY_TITLE, \"\")\n\n    fun update(value: String) {\n        handle[KEY_TITLE] = value\n    }\n}\n\nfun draftFactory(draftId: String, repository: DraftRepository) =\n    viewModelFactory {\n        initializer {\n            DraftViewModel(\n                draftId = draftId,\n                repository = repository,\n                handle = createSavedStateHandle(),\n            )\n        }\n    }\n\n@Composable\nfun DraftScreen(draftId: String, repository: DraftRepository) {\n    // key 与 draftId 绑定：同一 owner 下不同草稿互不复用\n    val viewModel: DraftViewModel = viewModel(\n        key = \"draft-\" + draftId,\n        factory = draftFactory(draftId, repository),\n    )\n    DraftEditor(title = viewModel.title, onTitleChange = viewModel::update)\n}",
      },
      {
        type: "p",
        text: "这段代码把三种关注点分开了：draftId 是运行时参数，repository 是图里能给的依赖，handle 是框架能还原的状态。initializer 只在需要创建实例时执行，若同一个 owner 下已经有相同 key 的实例，工厂根本不会被调用，因此把 repository 传进去并不会导致重复创建。这也解释了为什么每次重组都新建一个 factory 没有问题：工厂只是创建策略，实例缓存发生在 ViewModelStore 里，key 与类型才是身份。真正需要小心的是把可变参数塞进工厂闭包，比如用列表下标或临时选择值，key 不变而参数变了，用户看到的仍是旧实例，表现为切换草稿后标题不变，而数据库里其实已经换了文档。这也是为什么参数化工厂最好写成普通函数而不是对象：函数天然按参数生成，调用点不会误以为它是全局单例。key 里拼接参数时还要保证分隔符与长度可控，否则不同参数可能拼出同一个 key。同理，key 变更会创建新实例而不是复用旧实例，切换草稿时要确保 key 真的变了，否则用户会看到上一份内容。",
      },
      {
        type: "table",
        headers: ["场景", "工厂写法", "key 策略", "状态来源"],
        rows: [
          ["无参数、依赖可注入", "不需要工厂", "默认", "构造注入或 Hilt"],
          ["需要 ID 等运行时参数", "viewModelFactory + initializer", "参数拼进 key", "参数加 SavedStateHandle"],
          ["同屏多份草稿", "同一工厂，不同 key", "草稿 ID", "各自独立的 handle"],
          ["需要 Application", "Extras 中读取 APPLICATION_KEY", "默认", "Application 或数据层"],
          ["纯 JVM 测试", "直接构造实例", "不需要", "传入 fake handle"],
          ["参数需持久化", "initializer + createSavedStateHandle", "参数拼进 key", "Extras 提供 owner"],
        ],
      },
      {
        type: "h",
        text: "key 决定实例身份",
      },
      {
        type: "p",
        text: "同一个 ViewModelStoreOwner 下，ViewModel 的身份由类型与 key 共同决定。默认 key 由类名派生，因此一个 owner 里同类型只有一个实例；想在同一屏幕里维护多份草稿，就必须给每份一个稳定的 key。key 不稳定是常见 bug：用随机数或递增计数器当 key，旋转后重建，计数器归零，旧实例被复用或新实例被反复创建，草稿内容时有时无。正确做法是从业务标识派生 key，比如草稿 ID 或导航参数，保证同一次编辑在重建前后命中同一个实例。反过来，如果两个页面需要各自独立的状态，就不要共享 owner，把 owner 收敛到子图 entry，实例自然隔离；共享 owner 再加不同 key 也能实现，但清理时机更难推断，容易留下永不回收的实例。多实例还会带来清理问题：草稿关闭时要主动 clear 或让 owner 出栈，否则实例会一直留在 store 里直到页面销毁；在 Compose 里可以靠 key 变化触发重建，但更可靠的是让每份草稿拥有独立的 entry 或 store。",
      },
      {
        type: "h",
        text: "工厂的边界与可测性",
      },
      {
        type: "p",
        text: "工厂不应该成为依赖的藏身处。凡是能在编译期确定的依赖，都应该走构造注入，让 Hilt 或调用方传入；只有运行期才知道的参数，比如草稿 ID、扫描结果、导航参数，才值得写进工厂。这样 ViewModel 的构造函数就能完整表达它的依赖，单测可以直接 new 出实例并传入 fake，不需要构造 Extras，也不需要真实 owner。需要测试状态恢复时，再单独构造 SavedStateHandle 并传入初始值，断言写回后的映射。把这两类测试分开，工厂代码会变得非常薄，薄到几乎不需要测试，而真正的业务逻辑仍然可以被完整覆盖。若某个工厂开始出现分支判断、默认值拼装或网络调用，说明它已经承担了不属于它的职责，应该把逻辑移回 ViewModel 或数据层。工厂的正确性基本只体现在失败路径上：未知类型、缺 owner、参数为空。把这些分支写成带 modelClass 的显式异常，排障时能省下大量时间。",
      },
      {
        type: "callout",
        tone: "info",
        title: "先问要不要工厂",
        text: "如果 ViewModel 的参数全部来自依赖图，hiltViewModel 已经够用；只有当参数来自运行时数据时才写工厂。工厂越多，创建路径越分散，状态恢复的入口也越多。",
      },
      {
        type: "list",
        items: [
          "Extras 是否包含 SavedStateRegistry 与 ViewModelStore 的 owner",
          "key 是否由稳定业务标识派生，而不是随机值或下标",
          "未知 modelClass 是否有明确的失败路径",
          "静态依赖是否仍在工厂里被手工拼装",
          "ViewModel 是否能脱离 Android 环境直接构造并单测",
          "参数为空或非法时是否有显式的失败路径",
        ],
      },
    ],
    interview: [
      {
        q: "CreationExtras 解决了旧工厂的什么问题？",
        a: "旧工厂只能拿到 Class，需要 Application 或 SavedStateHandle 时得换不同的基类并层层包装，组合容易遗漏。Extras 把 Application、两个 owner 与默认参数统一成带类型键的上下文，SavedStateHandle 也从中派生，工厂只需读取而不用猜测。",
        level: "高频",
      },
      {
        q: "createSavedStateHandle 抛异常的最常见原因是什么？",
        a: "Extras 中缺少 SavedStateRegistry 或 ViewModelStore 的 owner 键。通过 viewModel、hiltViewModel 创建时框架会填好；手动构造 Extras、在纯 JVM 测试或自定义 owner 中调用时常常遗漏，异常会直接出现在 ViewModel 构造阶段。",
        level: "高频",
      },
      {
        q: "viewModel 的 key 在什么场景下必须自定义？",
        a: "同一个 owner 内需要多份同类型实例时，比如同屏多份草稿、多个编辑标签页；默认 key 由类名派生，同类型只会有一个实例。key 必须由稳定业务标识派生，否则重建后会命中错误实例或反复创建。",
        level: "进阶",
      },
      {
        q: "为什么每次重组都新建 factory 通常没有问题？",
        a: "工厂只描述如何创建，实例缓存发生在 ViewModelStore 中，由类型与 key 定位。只要 key 稳定，工厂对象本身不会被保存，也不会导致重复创建；真正有害的是把变化的值塞进闭包却沿用同一个 key。",
        level: "进阶",
      },
      {
        q: "哪些依赖不该通过工厂传入？",
        a: "编译期就能确定的依赖，如仓库、时钟、分析器，应由构造注入或依赖图提供。工厂只承载运行期参数。把所有依赖塞进工厂会让创建路径分叉，测试与状态恢复都要跟着复制一套。",
        level: "系统",
      },
      {
        q: "如何为带 SavedStateHandle 的 ViewModel 写测试？",
        a: "业务逻辑测试直接构造 ViewModel 并传入 SavedStateHandle(mapOf()) 与 fake 依赖，断言状态变化；恢复测试预置 handle 的初始值，构造后断言读到的状态。只有需要验证工厂本身时才构造 Extras，避免把简单逻辑测成集成测试。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "ViewModel 需要导航传入的 ID 与 SavedStateHandle，最合适的创建方式是？",
        options: [
          "无参构造，在 init 里从全局单例读 ID",
          "用 viewModelFactory 的 initializer 传入 ID，并调用 createSavedStateHandle",
          "把 ID 存进静态字段，再由 ViewModel 读取",
          "用 Application 作为构造参数，从 Intent 里取 ID",
        ],
        answer: 1,
        explanation: "运行时参数经 initializer 传入，状态由 createSavedStateHandle 从 Extras 派生；全局或静态字段会破坏隔离与重建语义。",
      },
      {
        q: "同屏需要两份互不干扰的编辑草稿，关键是什么？",
        options: [
          "为每份草稿使用不同的 key，且 key 由草稿 ID 派生",
          "把 ViewModel 声明成单例",
          "每次重组都创建新的 ViewModelStore",
          "关闭配置变更时的状态恢复",
        ],
        answer: 0,
        explanation: "实例身份由类型与 key 决定；稳定 key 让两份草稿各自持有状态，重建后仍能命中正确实例。",
      },
      {
        q: "关于工厂里应该放什么，哪条最准确？",
        options: [
          "所有依赖都放进工厂，集中管理更清晰",
          "只放运行期参数，静态依赖交给构造注入",
          "只放 Application，其余在 ViewModel 里 new",
          "工厂应尽量做成单例，缓存所有 ViewModel",
        ],
        answer: 1,
        explanation: "工厂的职责是补上运行期参数；静态依赖走注入才能保持构造签名完整、测试简单。",
      },
    ],
  },
  {
    id: "compose-testing-fakes",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "Compose 测试与 Fake：把不确定性挡在组合之外",
    subtitle: "可测性是依赖形状的产物，不是测试框架的赠品。",
    minutes: 42,
    difficulty: 3,
    tags: ["Compose 测试", "Fake", "语义树", "协程调度器", "快照测试"],
    keyPoints: [
      "createComposeRule 提供宿主、时钟与语义树，组合本身只应依赖状态与回调，任何内部直接构造的依赖都会让用例退化成集成测试",
      "Fake 实现真实接口并保留状态与调用记录，比 mock 更适合验证状态迁移、请求次数与重试顺序",
      "viewModelScope 默认跑在 Dispatchers.Main 上，单测必须替换主调度器并用虚拟时间推进，waitUntil 优于固定 sleep",
      "断言的载体是语义树：结构稳定的组件用 testTag，图标用内容描述，文本断言依赖文案常量，避免硬编码",
      "快照测试覆盖视觉回归但不能替代行为断言，二者共用同一份 Fake 与测试数据，按测试金字塔分层摆放",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 测试最常见的问题不是断言写错，而是测试对象根本不可测：页面在组合里直接创建 ViewModel、在 ViewModel 里直接 new 仓库、在协程里直接用真实时钟。这样的代码接上 createComposeRule 也能跑，但它测的是一次完整的装配，任何一处真实依赖抖动都会让用例随机失败，最后团队只能把它标记为不稳定并跳过。可测性来自依赖形状：组合只接收状态与回调，ViewModel 只接收接口，时间与调度器可替换。把这条形状定下来，测试代码会变得很薄，断言也只剩一句话：给定这份状态，语义树应该长成什么样。反过来说，如果为了写测试而给页面加一堆测试专用开关，说明依赖形状错了，先改结构再补用例，比在测试里堆条件更省时间。同样地，把用例按页面与状态分支命名，失败时能一眼看出是哪个状态退化，而不是去读一大段堆栈。",
      },
      {
        type: "h",
        text: "Fake 比 mock 更适合状态迁移",
      },
      {
        type: "p",
        text: "Fake 与 mock 的差别在这里很实际。mock 关注某个方法是否被调用、参数是什么，适合验证协议；Fake 实现真实接口，保留内部状态与调用记录，更适合验证状态迁移：加载中是否显示骨架、失败后是否出现重试、重试时是否只请求一次。写 Fake 时容易偷懒，只实现成功路径，结果错误、空列表、慢响应三条分支从未被覆盖，线上第一次超时就出问题。一个可用的 Fake 至少要有可设置的返回值与可读取的调用记录，返回值覆盖成功、空、失败与挂起四类；挂起用可控的 CompletableDeferred 实现，测试才能在请求未完成时断言界面。Fake 也可以记录请求顺序，用来验证切换筛选条件时旧请求是否被取消，这类问题在手工测试里几乎发现不了。调用记录也要注意线程安全，测试里并发写入普通列表会出现偶发异常，让本来稳定的用例变得可疑。",
      },
      {
        type: "code",
        title: "用 Fake 驱动状态断言",
        language: "kotlin",
        code: "class FakeFeedRepository : FeedRepository {\n    val requests = mutableListOf<String>()\n    var response: Result<List<Item>> = Result.success(emptyList())\n\n    override suspend fun load(page: String): Result<List<Item>> {\n        requests += page\n        return response\n    }\n}\n\n@get:Rule val composeRule = createComposeRule()\n@get:Rule val mainRule = MainDispatcherRule()\n\n@Test\nfun offline_shows_retry() {\n    val repository = FakeFeedRepository().apply {\n        response = Result.failure(IOException(\"offline\"))\n    }\n    val viewModel = FeedViewModel(repository)\n\n    composeRule.setContent { FeedScreen(viewModel) }\n    viewModel.refresh()\n\n    composeRule.onNodeWithText(RetryLabel).assertIsDisplayed()\n    assertEquals(listOf(\"0\"), repository.requests)\n}",
      },
      {
        type: "p",
        text: "这段测试能成立的前提是主调度器被替换。viewModelScope 默认跑在 Dispatchers.Main 上，本地单测没有主线程，直接执行会抛异常；用 MainDispatcherRule 把 Main 换成测试调度器，再配合 runTest 推进虚拟时间，加载中、成功、失败三个状态才能稳定复现。断言等待也不要用固定 sleep：慢机器上会偶发失败，快机器上会白等；waitUntil 会在条件满足时立即返回，超时后给出可读的失败信息。判断标准很简单：同一份用例在本机与 CI 上各跑十次，结果必须一致。如果某个用例需要 sleep 才能过，它测的其实是时序巧合，而不是行为。另一个细节是 runTest 与 setContent 的配合：组合发生在测试线程，若 ViewModel 在 init 里就发起请求，断言前必须先让虚拟时间走完，否则看到的是初始态。把请求触发交给显式的 refresh 或 UI 事件，测试的时序会更可控，也更容易构造二次请求的用例。",
      },
      {
        type: "h",
        text: "断言写在语义树上",
      },
      {
        type: "table",
        headers: ["测试手段", "能覆盖", "覆盖不了", "使用建议"],
        rows: [
          ["语义树断言", "交互、状态分支、可访问性", "像素级视觉偏差", "主力用例，按页面组织"],
          ["快照测试", "布局、配色、间距回归", "点击后的状态正确性", "设计系统与关键页面"],
          ["ViewModel 单测", "规则、顺序、重试与取消", "渲染与用户可见性", "放在金字塔底层，数量最多"],
          ["端到端测试", "真实导航与跨页流程", "单页细节，运行成本高", "只覆盖主链路"],
        ],
      },
      {
        type: "p",
        text: "断言的载体是语义树，不是像素。onNodeWithText 依赖文案，文案一改用例就碎，因此业务文案应通过常量或资源引用，避免测试里出现硬编码字符串；结构稳定的组件用 testTag，图标与纯视觉元素用 contentDescription，二者同时承担无障碍职责。断言要尽量具体：assertIsDisplayed 比 exists 更接近用户可见性，assertCountEquals 能发现重复渲染，assertHasClickAction 能确认可交互。对异步内容用 waitUntil 等待节点出现，而不是断言第一次组合的结果。语义树也会暴露实现问题：如果一个容器没有语义、子节点却各自可点击，测试写起来别扭，往往说明无障碍结构本身需要调整，这比测试失败的信号更有价值。定位器也要避免层级假设：hasParent 或 hasAnyAncestor 只在结构稳定时使用，否则一次布局调整会让一批用例同时失败。必要时把语义树打印出来再断言，比逐条查找更容易定位结构问题。",
      },
      {
        type: "h",
        text: "快照与行为测试各管一段",
      },
      {
        type: "p",
        text: "快照测试与行为测试解决不同问题。快照记录渲染结果，能发现配色、间距、字体的意外变化，适合设计系统与关键页面；但它不告诉你点击后状态是否正确，也不覆盖协程时序。反过来，行为测试断言语义树，却看不见一个像素的偏差。成熟的组合是：语义测试覆盖交互与状态分支，快照测试覆盖视觉回归，二者共用同一份 Fake 与测试数据。还要注意测试金字塔：能在纯 JVM 验证的规则不要放到 Compose 测试里，能在 ViewModel 测试里断言的顺序问题不要靠 UI 点击复现，否则用例会慢到没人愿意跑。最后是稳定性：把随机数、当前时间、网络与动画都变成可注入或可关闭的开关，测试才不会因为环境差异而忽红忽绿。至于动画，测试配置里关闭或缩短，避免断言与转场赛跑。",
      },
      {
        type: "callout",
        tone: "info",
        title: "测试写不出来时先改结构",
        text: "如果为了断言一个加载状态需要等三秒、翻两层私有字段，问题通常不在测试框架，而在状态与副作用混在了一起。把状态收进一个可观察对象，用例自然变短。",
      },
      {
        type: "list",
        items: [
          "组合是否只依赖状态与回调，没有内部创建 ViewModel 或仓库",
          "Fake 是否覆盖成功、空、失败与挂起四类返回",
          "主调度器是否被替换，等待是否使用 waitUntil",
          "断言是否落在语义树上，定位是否稳定",
          "快照测试是否与行为测试分层，避免互相替代",
        ],
      },
    ],
    interview: [
      {
        q: "为什么在 Compose 测试里直接 new 依赖会让用例不可靠？",
        a: "直接构造意味着测试同时验证页面与真实依赖，网络、数据库、时钟的抖动都会传导到断言上，失败原因无法区分。依赖应从参数或注入传入，测试用 Fake 控制返回值，页面只负责把状态渲染成语义树。",
        level: "高频",
      },
      {
        q: "Fake 与 mock 在 Compose 测试中如何取舍？",
        a: "验证状态迁移、请求次数与顺序时用 Fake：实现真实接口、保留状态与记录，断言的是行为结果。验证协议细节或难以构造的调用序列时用 mock。多数页面测试用 Fake 更稳，也不依赖 mock 框架的运行时魔法。",
        level: "高频",
      },
      {
        q: "测试异步加载时为什么必须替换主调度器？",
        a: "viewModelScope 绑定 Dispatchers.Main，本地单测没有 Android 主线程，直接运行会抛异常；用测试调度器替代后，虚拟时间可以推进，加载中与完成态都能确定性地复现，不必依赖真实延时。",
        level: "进阶",
      },
      {
        q: "为什么不应使用固定 sleep 等待界面更新？",
        a: "sleep 把测试绑在机器速度上：慢机器偶发失败，快机器浪费时间，而且无法证明条件真的满足。waitUntil 轮询条件并在满足时立即返回，超时信息还能指出哪个节点没出现。",
        level: "进阶",
      },
      {
        q: "语义树断言与快照测试分别适合覆盖什么？",
        a: "语义树断言覆盖交互、状态分支与可访问性，能回答点击后是否正确；快照覆盖布局、配色、间距的视觉回归，能发现像素级偏差。两者互补，不能互相替代，且应共用同一份测试数据。",
        level: "系统",
      },
      {
        q: "如何让 Compose 测试在 CI 上长期稳定？",
        a: "固定调度器与虚拟时间，关闭或注入随机与时钟，动画在测试配置中禁用，等待统一用 waitUntil 并设置超时；用例之间不共享状态，每个用例自建 Fake 与 ViewModel。再把不稳定的用例当作缺陷修，而不是重跑。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "页面测试要断言离线时的重试按钮，最稳的做法是？",
        options: [
          "连接真实网络，断开后运行测试",
          "注入返回失败的 Fake 仓库，用语义断言检查重试按钮",
          "在测试里 sleep 三秒再查找节点",
          "直接断言 ViewModel 的私有字段",
        ],
        answer: 1,
        explanation: "Fake 让失败路径确定可复现，语义断言验证用户可见结果；真实网络与 sleep 都会引入不确定性。",
      },
      {
        q: "viewModelScope 在本地单测中直接运行会怎样？",
        options: [
          "自动切换到 IO 调度器",
          "因缺少主线程而抛异常，需要替换 Main 调度器",
          "协程被静默取消",
          "测试会变慢但能通过",
        ],
        answer: 1,
        explanation: "viewModelScope 使用 Dispatchers.Main，单测环境没有主线程，必须用测试调度器替换后才能推进。",
      },
      {
        q: "关于快照测试的定位，哪条最准确？",
        options: [
          "可以替代行为测试，只要截图一致就说明功能正确",
          "覆盖视觉回归，但不能验证交互与状态逻辑",
          "只能在真机上运行，模拟器不支持",
          "与语义树断言完全等价",
        ],
        answer: 1,
        explanation: "快照只能发现渲染差异，点击后的状态正确性仍需行为断言。",
      },
    ],
  },
  {
    id: "compose-module-boundaries",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "模块边界：导航契约、DI 契约与资源归属",
    subtitle: "拆模块不是搬文件，是把编译期可见性变成设计约束。",
    minutes: 44,
    difficulty: 3,
    tags: ["模块化", "api/impl", "导航契约", "依赖注入", "构建约束"],
    keyPoints: [
      "导航契约（route 类与参数）放在 api 模块，impl 只负责实现，feature 之间只依赖契约而不依赖彼此的界面与 ViewModel",
      "DI 契约同样在 api：接口由 impl 绑定，app 只做组装，不认识任何实现类，替换实现不需要改调用方",
      "资源与主题不能跨模块裸引用 R 类，通用资源下沉到 core:ui，feature 私有资源留在 impl，避免 R 类耦合与资源冲突",
      "api 与 implementation 的选择决定依赖是否泄漏，convention plugin 统一 Kotlin、Compose 编译器与编译选项",
      "边界要靠构建约束守住：依赖图测试禁止 feature 横向依赖与 impl 泄漏，feature 不得依赖 app",
    ],
    sections: [
      {
        type: "p",
        text: "模块化的讨论常停在构建速度与目录整洁，但真正决定成败的是可见性：一个模块里声明为 internal 的实现，跨模块就不可见；一个用 implementation 引入的依赖，不会传给下游。Compose 让这件事更敏感，因为组合函数、状态类与资源都可能成为事实上的公共 API，一旦被别的模块引用，再想改就要全仓搜索。合理的拆法是每个 feature 分成 api 与 impl 两层：api 只放路由契约、入口 composable 与对外接口，impl 放界面、ViewModel、数据实现与私有资源。app 模块负责把两者接起来，其余模块只认识 api。这样编译期就能拦住越界引用，评审也不必靠记忆判断某个类能不能用。判断某个类该放哪一层，只需问一句：它是否会被 feature 之外的模块直接引用？会，就属于契约；不会，就该藏进 impl。",
      },
      {
        type: "h",
        text: "三类契约：导航、依赖、资源",
      },
      {
        type: "p",
        text: "导航契约是最容易先拆出来的一类：route 类、参数类型与深链模板放在 api，调用方只需要 navigate 到契约，不需要知道目标页怎么实现。依赖契约紧随其后：仓库接口、用例接口放在 api，Hilt 的绑定写在 impl 的模块里，app 通过聚合模块把绑定带进图。第三类是资源：颜色、字体、间距这类通用资源放 core:design，feature 私有文案与图片留在 impl。资源不能像代码那样靠 import 约束，R 类一旦被跨模块引用，改名或删除都会连带编译失败，而且不同模块的同名资源会在合并时互相覆盖。把资源归属写进约定并在评审中执行，比事后治理便宜得多。三类契约的共同点是稳定：契约一旦发布就要兼容多个版本的调用方，因此参数宁少勿多，接口宁窄勿宽，任何实现细节都不该出现在签名里。导航契约还应包含结果类型，否则返回值又会退化成散落各处的键值对。",
      },
      {
        type: "code",
        title: "api 与 impl 的构建脚本（Kotlin DSL）",
        language: "kotlin",
        code: "// :feature:feed:api/build.gradle.kts\nplugins {\n    id(\"acme.compose.api\")\n}\n\nandroid {\n    namespace = \"com.acme.feed.api\"\n}\n\ndependencies {\n    // 契约要被下游看到，因此用 api\n    api(project(\":core:navigation\"))\n    api(libs.androidx.navigation.compose)\n}\n\n// :feature:feed:impl/build.gradle.kts\nplugins {\n    id(\"acme.compose.library\")\n}\n\nandroid {\n    namespace = \"com.acme.feed.impl\"\n}\n\ndependencies {\n    implementation(project(\":feature:feed:api\"))\n    implementation(project(\":core:design\"))\n    implementation(libs.hilt.android)\n    ksp(libs.hilt.compiler)\n}",
      },
      {
        type: "p",
        text: "这段脚本里有两个决定值得注意。第一，api 模块对外用 api 依赖，因为它暴露的路由类型引用了 navigation 的注解与类型，下游必须能解析；impl 模块一律用 implementation，Hilt 与设计系统都不该泄漏给调用方。第二，namespace 与包名一致，资源因此天然隔离，impl 的 R 类不会被 api 的消费者看到。很多团队把 api 模块写成空壳，只放一个路由类，这没有问题，甚至更好：契约越薄，演化越自由。需要警惕的是把入口 composable 也放进 api 却直接引用 impl 的实现类，那等于把实现暴露成 API，下次重构就会牵动所有调用方。约定是 api 只依赖更底层的 api，绝不依赖任何 impl。还有一个实践细节：impl 的模块名与 namespace 最好包含 impl 字样，构建产物里一眼就能看出它不该被引用；api 模块则应避免出现 ui、screen 这类实现词，名字会不断提醒作者这里只能放契约。另一个常见错误是把 Hilt 绑定写进 api 模块，绑定会把实现类名带进契约，下游即使只依赖 api 也会看到实现，替换实现的自由随之消失。",
      },
      {
        type: "table",
        headers: ["内容", "归属", "可见性", "常见错误"],
        rows: [
          ["route 类与深链模板", "feature api", "公开", "把实现参数塞进 route"],
          ["入口 composable", "feature api", "公开但薄", "内部直接引用 impl 类型"],
          ["ViewModel、界面细节", "feature impl", "internal", "被别的模块 import"],
          ["仓库接口与绑定", "api 接口 / impl 模块", "接口公开，实现隐藏", "接口写在 impl 导致反向依赖"],
          ["通用颜色与字体", "core:design", "公开资源", "feature 各自复制一份"],
          ["返回结果类型", "feature api", "公开", "用字符串键在模块间传值"],
        ],
      },
      {
        type: "h",
        text: "api 与 implementation 是边界开关",
      },
      {
        type: "p",
        text: "api 与 implementation 的差别不只是构建速度，它是可见性声明。用 api 引入的依赖会出现在下游的编译类路径上，下游可以直接使用；用 implementation 引入的依赖只在本模块内可见。把 Hilt、Room、Retrofit 这类实现细节用 api 暴露出去，下游就会不自觉地直接使用它们，模块边界名存实亡。反过来，api 模块里暴露的类型如果出现在公共签名里，就必须用 api 引入对应依赖，否则下游编译失败。判断方法很直接：问这个依赖是否出现在本模块的公共 API 签名里，是就用 api，否则一律 implementation。定期跑一次依赖分析，能看到哪些模块悄悄扩大了暴露面，用依赖任务的实际输出确认，比读代码更准。",
      },
      {
        type: "h",
        text: "用构建约束守住边界",
      },
      {
        type: "p",
        text: "约定写在文档里通常撑不过两个迭代，边界要变成构建失败才有效。可行的三层约束是：模块依赖图本身，未声明的依赖无法编译；依赖分析规则，禁止 feature 之间横向依赖、禁止 impl 被 api 之外的模块引用；架构测试，扫描源码确认 impl 的类没有出现在 api 的公共签名里。再加一条 convention plugin，把 Kotlin 版本、Compose 编译器、JDK 目标与测试依赖统一，避免各模块自行其是导致行为漂移。约束报错时要指向具体模块与依赖边，团队才会把它当工具而不是障碍。落地顺序建议从依赖分析开始，它成本最低、收益最直接；架构测试补在关键规则上，避免一开始就写一套复杂的静态分析。还有一条常被忽略：测试模块也不该依赖 impl 的内部类，否则测试会成为越界引用的合法通道，边界在测试代码里先烂掉。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "拆得越细不等于越好",
        text: "模块数量增加会带来构建配置、资源合并与导航组装的成本。按变更频率与团队边界拆，而不是按概念完整性拆；一个模块只有一个类，通常说明拆早了。用真实需求触碰的模块数与增量构建时间验收，而不是数模块个数。",
      },
      {
        type: "list",
        items: [
          "api 模块是否只含契约，没有引用任何 impl 类型",
          "公共签名里的类型是否有对应的 api 依赖",
          "资源是否有明确归属，是否存在跨模块引用 R 类",
          "依赖图测试是否禁止 feature 横向依赖与 impl 泄漏",
          "convention plugin 是否统一了编译器与目标版本",
          "导航注册是否由各 feature 提供图构建函数，而不是集中写死",
        ],
      },
    ],
    interview: [
      {
        q: "为什么要把 feature 拆成 api 与 impl 两个模块？",
        a: "api 暴露路由契约与入口，impl 隐藏界面、ViewModel 与数据实现，app 负责组装。这样调用方只能依赖契约，编译期就能阻止越界引用；实现可以独立重构，构建也能并行。只拆一个模块时，internal 与可见性无法跨模块生效。",
        level: "高频",
      },
      {
        q: "api 与 implementation 的选择依据是什么？",
        a: "看该依赖是否出现在本模块的公共 API 签名里：出现就用 api，让下游能解析类型；否则用 implementation，避免实现细节泄漏到下游编译类路径。滥用 api 会让 Hilt、Room 等实现细节变成事实标准，边界失效。",
        level: "高频",
      },
      {
        q: "资源为什么不能随便跨模块引用？",
        a: "R 类引用会把模块的资源名变成编译期契约，改名或删除会连带编译失败；多个模块的同名资源在合并时会互相覆盖，问题往往到运行期才显现。通用资源应下沉到设计系统模块，feature 私有资源留在 impl。",
        level: "进阶",
      },
      {
        q: "拆模块后构建没有变快，可能的原因有哪些？",
        a: "存在隐藏耦合：共享的生成代码、全局常量、注解处理器配置迫使全量重编；或者模块之间仍有横向依赖导致无法并行；也可能是 convention plugin 把大量逻辑放在配置阶段。需要看构建扫描，而不是凭感觉继续拆。",
        level: "进阶",
      },
      {
        q: "如何用自动化手段防止边界回退？",
        a: "模块依赖图是第一道，未声明的依赖无法编译；再加依赖分析规则禁止横向依赖与 impl 泄漏；架构测试扫描公共签名，确认没有 impl 类型。规则要给出具体模块与依赖边，并纳入 CI，否则很快被人绕过。",
        level: "系统",
      },
      {
        q: "模块边界与团队边界如何对齐？",
        a: "按变更频率与团队归属拆：一个团队长期负责的流程适合作为模块边界，接口变更的沟通成本与代码边界一致。若代码边界与团队边界错位，跨模块改动会退化成跨团队协调，最终靠临时依赖绕过约束。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "feature 之间共享页面跳转，正确做法是？",
        options: [
          "在 A 的 impl 里直接 import B 的 ViewModel",
          "把 route 契约放在各自的 api 模块，通过契约导航",
          "把所有页面合并进 app 模块",
          "用反射调用 B 的入口函数",
        ],
        answer: 1,
        explanation: "契约在 api、实现在 impl，调用方只依赖契约，才能避免横向依赖与循环。",
      },
      {
        q: "impl 模块里的 Hilt 依赖应该用哪种声明？",
        options: [
          "api，方便下游直接注入",
          "implementation，避免实现细节泄漏",
          "compileOnly，减少体积",
          "runtimeOnly，编译期不需要",
        ],
        answer: 1,
        explanation: "Hilt 是实现细节，不应出现在公共签名里；用 implementation 才能把它限制在本模块。",
      },
      {
        q: "关于模块拆分收益，哪条判断最可靠？",
        options: [
          "模块数量越多越规范",
          "典型需求的改动模块数、增量构建时间与并行度是否有改善",
          "目录层级是否与官方示例一致",
          "每个类是否都有独立模块",
        ],
        answer: 1,
        explanation: "拆分的目的是缩小影响半径与构建成本，要用真实需求与构建数据验收，而不是数量与形式。",
      },
    ],
  },
];

export const JETPACK_PLUS2_C_CHECKS = {
  "compose-navigation-graph": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "设置流程新增了五个页面，团队把它们直接平铺进 NavHost，只用一个返回按钮串起来。这类改造最先暴露的结构问题是？",
      options: [
        "页面数量超过 NavHost 上限，构建会失败",
        "子流程缺少独立的作用域与起始目的地，栈形状只能靠 popUpTo 反复修补",
        "平铺后深链无法声明",
        "Compose 编译器无法推断稳定性",
      ],
      answer: 1,
      explanation:
        "平铺不会报错，但流程内部没有统一 owner 与起始点，共享状态与返回行为都退化成临时约定，后续只能靠参数修补。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "订单页与订单详情页需要共享同一个 ViewModel，从个人页进入订单页、再进入详情页又返回，状态应保持一致。owner 应该选谁？",
      options: [
        "Application 级单例，保证任何页面都拿到同一实例",
        "订单子图的 NavBackStackEntry",
        "每个页面各自的 NavBackStackEntry",
        "宿主 Activity 的 ViewModelStore",
      ],
      answer: 1,
      explanation:
        "子图 entry 是订单流程的作用域边界，两个页面命中同一 store，流程出栈时实例一起清除；应用级会跨流程泄漏状态，页面级则各自为政。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "两个 feature 各自把相同 route 的目的地注册进同一张图，构建能通过，进入首页时崩溃。最可能的原因是？",
      options: [
        "图在构建时要求目的地 id 唯一，重复注册导致图组装失败",
        "只有运行时才可能发现重复，因此这是预期行为",
        "Compose 无法在同一个 NavHost 中承载两个模块的页面",
        "深链模板冲突，与 route 无关",
      ],
      answer: 0,
      explanation:
        "目的地 id 由 route 派生且必须唯一，重复声明在 NavHost 组装图时就会失败，所以崩溃发生在进入首页时，而不是点击某个按钮时。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "五 Tab 应用切换后要求每个 Tab 保留自己的栈与滚动位置，最关键的配置是？",
      options: [
        "为每个 Tab 加 launchSingleTop",
        "popUpTo 起始目的地加 saveState，进入时 restoreState",
        "为每个 Tab 声明独立的 deepLink",
        "关闭 Activity 的配置变更重建",
      ],
      answer: 1,
      explanation:
        "saveState 与 restoreState 成对使用才能保存并还原被弹出 entry 的状态；launchSingleTop 只影响栈顶重复，深链与重建开关都不是栈状态方案。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要让导航图可单测、且不依赖 Activity，同时避免图与路由契约漂移，最合理的做法是？",
      options: [
        "把图的声明写进 Activity，测试时启动真机",
        "把图构建抽成接收 NavGraphBuilder 的纯函数，放在 feature api 模块并断言目的地与参数",
        "把 route 全部改成字符串常量，减少类型依赖",
        "用端到端 UI 测试覆盖所有路由组合",
      ],
      answer: 1,
      explanation:
        "纯函数让图可以脱离 Activity 构建并断言，放在 api 模块则与契约同源；字符串常量会放弃编译期校验，端到端测试成本过高且难定位。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "新接入一个设置流程：需要子图内共享 ViewModel、支持从外部深链进入、切换 Tab 后保留状态。最合理的设计组合是？",
      options: [
        "平铺五个页面，用全局单例共享状态，深链统一落到首页",
        "声明设置子图并指定起始目的地，子图内用其 entry 作 owner，深链前缀由契约派生，Tab 跳转配 popUpTo 与 saveState",
        "为每个页面建一张独立子图，各自声明深链，状态存进 Application",
        "把所有设置页合并成一个 composable，用内部状态切换内容",
      ],
      answer: 1,
      explanation:
        "子图同时提供作用域与深链前缀，owner 与栈参数决定状态保留；平铺、全局单例与合并页面都会把流程边界抹掉。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "线上反馈返回键要按五次才退出，日志显示每次返回都在 navigate 回首页。最合理的诊断与修复是？",
      options: [
        "把返回按钮的点击防抖时间调长",
        "返回应使用 popBackStack，检查 popUpTo 的目标与 inclusive，并让图的起始目的地与栈补全规则一致",
        "把 startDestination 改成首页的一个副本",
        "禁用系统返回键，改由页面自己处理退出",
      ],
      answer: 1,
      explanation:
        "反复 navigate 会把同一目的地的实例堆进栈，返回自然要按多次；退回栈操作并修正 popUpTo 与起始目的地，才是消除重复实例的办法。",
    },
  ],

  "compose-navigation-result": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "选择页需要把结果带回编辑页。用 lambda 回调在旋转后偶尔丢结果，根本原因是？",
      options: [
        "lambda 无法捕获非空变量",
        "回调绑定的是某次组合与宿主实例，重建后指向旧对象甚至已泄漏",
        "Compose 不支持跨页面回调",
        "lambda 在子线程执行导致结果被丢弃",
      ],
      answer: 1,
      explanation:
        "回调属于对象图而非栈，重建后引用失效；结果应写进调用方 entry 的状态，由 entry 负责保存与恢复。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "选择页在 popBackStack 之后才写入结果，最可能发生什么？",
      options: [
        "结果仍然正确，只是延迟一次组合",
        "previousBackStackEntry 已经变化，值可能写进更早的页面或写丢",
        "NavController 会缓存写入并自动纠正",
        "写入会抛异常，因此不会出错",
      ],
      answer: 1,
      explanation:
        "previousBackStackEntry 指向当前栈的上一项，pop 之后目标已改变；写入必须在 pop 之前完成，否则结果落到错误 entry 上。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "编辑页观察到结果后没有移除键，最典型的表现是？",
      options: [
        "结果只生效一次，没有任何副作用",
        "旋转或重新进入时同一条结果被再次处理，出现重复提示或重复提交",
        "SavedStateHandle 会自动去重，不会重复",
        "下一次导航会失败",
      ],
      answer: 1,
      explanation:
        "状态流保留最新值，重新收集会再次触发；消费后立即移除并在同一副作用中处理，才能保证一次性语义。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "选择结果需要带回两百条商品的完整对象，直接放进 SavedStateHandle 的风险是？",
      options: [
        "SavedStateHandle 不支持 List 类型",
        "Bundle 体积膨胀，可能触发 TransactionTooLargeException 或拖慢重建",
        "写入会被自动序列化到数据库",
        "读取时一定会抛 ClassCastException",
      ],
      answer: 1,
      explanation:
        "结果会进入 Bundle 并参与进程重建，只适合小对象；大量数据应存数据层，只传 ID 或摘要。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "多个页面需要协作完成一次下单，结果字段超过五个且需要跨图传递。更合适的设计是？",
      options: [
        "继续用字符串键散落在各页面，约定文档里说明",
        "用类型安全的结果契约，或让共享图作用域 ViewModel 承载协作状态",
        "把结果编码成一个 JSON 字符串放进键值",
        "把结果写进静态字段，由最后一个页面读取",
      ],
      answer: 1,
      explanation:
        "类型安全契约或共享作用域 ViewModel 能明确 owner 与消费点；散落键值与静态字段会让类型、时机和清理都失控。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "用户反馈选择商品返回后，购物车偶发被加两次。排查发现编辑页用 getStateFlow 观察结果，但从未移除。修复方案应包含？",
      options: [
        "在选择页加防抖，避免用户连点",
        "编辑页消费后立即移除键，并让加购操作以商品 ID 幂等",
        "把结果改成一次性事件总线，允许重复投递",
        "在 onResume 里加一个布尔标记，永久跳过后续结果",
      ],
      answer: 1,
      explanation:
        "重复触发来自可重放的键值，移除是止血；加购本身按 ID 幂等是兜底，二者结合才能同时覆盖重建与重复点击。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "编辑页用 popUpTo 把自己弹掉后进入选择页，选择页没有崩溃但结果无人接收。最可能的原因是？",
      options: [
        "选择页没有声明 previousBackStackEntry",
        "调用方 entry 已不在栈上，previousBackStackEntry 指向别的页面，结果写入后无人读取",
        "SavedStateHandle 在不同页面之间不共享",
        "popUpTo 会清空所有 entry 的状态，因此写入必然失败",
      ],
      answer: 1,
      explanation:
        "结果依赖调用方 entry 仍在栈上；把调用方弹掉后，previous 指向其他页面，写入成功但语义丢失。要么保留调用方，要么改为共享作用域状态。",
    },
  ],

  "compose-hilt-entrypoint": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "广播接收器需要触发一次后台同步，依赖由 Hilt 提供。为什么不能直接用构造注入？",
      options: [
        "接收器由系统创建，构造函数不受应用控制",
        "接收器不支持 Kotlin 构造参数",
        "Hilt 不允许向接收器提供依赖",
        "同步器必须是无状态对象",
      ],
      answer: 0,
      explanation:
        "系统按清单实例化接收器，构造注入没有入口；只能用字段注入或通过 EntryPoint 从应用组件取依赖。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "某个入口声明 InstallIn(ActivityComponent)，调用方用 fromApplication 获取。运行结果是？",
      options: [
        "返回 null，调用方判空即可",
        "Hilt 找不到入口实例并抛异常",
        "自动改用 SingletonComponent 中同名绑定",
        "编译期报错，无法构建",
      ],
      answer: 1,
      explanation:
        "组件与宿主必须匹配，Accessors 只在其宿主组件中查找入口；不匹配时运行时抛异常，编译器不会验证这层对应关系。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "入口接口同时暴露了调度器、数据库、分析器与整个组件。最直接的风险是？",
      options: [
        "Hilt 会为每个方法创建新组件",
        "入口退化为服务定位器，依赖关系不可见，模块边界与测试替换失效",
        "接口方法过多会导致编译变慢",
        "EntryPoint 不能返回值类型",
      ],
      answer: 1,
      explanation:
        "暴露组件相当于开放任意查询，调用点不再声明依赖；窄接口才能保持依赖显式、可替换、可评审。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "从 Activity 级入口取到屏幕分析器后，把它缓存进单例以便复用。会发生什么？",
      options: [
        "不会有事，Hilt 会自动重绑定",
        "Activity 销毁后单例仍持有引用，造成泄漏，并可能访问已销毁的 Context",
        "分析器会自动切换到应用级作用域",
        "下次取入口时会抛编译错误",
      ],
      answer: 1,
      explanation:
        "作用域不会因缓存而延长，短命对象被长命对象引用只会泄漏与失效；作用域不匹配时应下沉状态或缩小依赖。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Compose 页面需要 ViewModel 与一个分析器，最符合 Hilt 设计的取法是？",
      options: [
        "在 composable 里用 EntryPointAccessors 取整个组件",
        "宿主 Activity 注入后通过参数传递，ViewModel 用 hiltViewModel",
        "把两者都放进 Application 的静态字段",
        "用 remember 手动 new 出两者",
      ],
      answer: 1,
      explanation:
        "宿主注入与 hiltViewModel 已覆盖页面场景；入口会绕过 owner 与作用域，Preview 与测试也更难构造。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "进程启动时崩溃率上升，日志显示 ContentProvider 在 onCreate 里同步初始化网络与图片库。最合理的修复是？",
      options: [
        "把初始化移到 Application 的 onCreate，顺序不变",
        "延迟到首个页面按需初始化，或放进后台任务，并确保入口只在真正需要时取依赖",
        "把初始化放进 BroadcastReceiver",
        "增加一个 EntryPoint 让 Provider 取更多依赖",
      ],
      answer: 1,
      explanation:
        "Provider 在启动早期执行，重初始化会直接拖慢冷启动甚至触发 ANR；延迟或异步化才能缩短启动路径，移动位置不改变耗时。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "要为一个通过 EntryPoint 取依赖的 Worker 写测试，并替换成 fake。最合适的做法是？",
      options: [
        "在测试里直接调用 EntryPointAccessors，读取生产绑定",
        "用 HiltTestApplication 配合 TestInstallIn 替换模块绑定，或把依赖改为构造传入后直接传 fake",
        "把 Worker 里的依赖改成可空，测试时置空",
        "用反射修改单例字段",
      ],
      answer: 1,
      explanation:
        "测试替换应通过绑定完成；能改成构造传入时优先改结构。直接读生产绑定或反射改字段都会让测试依赖实现细节。",
    },
  ],

  "compose-viewmodel-factory": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "相比只接收 Class 的旧工厂，CreationExtras 最关键的价值是？",
      options: [
        "让工厂可以返回任意类型",
        "把 Application、状态注册表 owner 与 ViewModelStore owner 作为显式上下文传入",
        "自动把所有依赖注入 ViewModel",
        "省去 ViewModel 的构造参数",
      ],
      answer: 1,
      explanation:
        "Extras 提供创建所需的上下文，SavedStateHandle 由此派生；它不负责依赖注入，也不改变构造签名。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "在自定义 owner 中调用 createSavedStateHandle 抛 IllegalArgumentException，最可能的原因是？",
      options: [
        "SavedStateHandle 只能在 Activity 中使用",
        "Extras 缺少 SavedStateRegistry 或 ViewModelStore 的 owner 键",
        "ViewModel 没有继承 AndroidViewModel",
        "工厂没有声明 key",
      ],
      answer: 1,
      explanation:
        "createSavedStateHandle 依赖两个 owner 键来定位存储；手动构造 Extras 时未填入就会立刻抛异常。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "同一屏幕要同时编辑两份草稿，互不干扰。最关键的实现是？",
      options: [
        "为每份草稿使用由草稿 ID 派生的不同 key",
        "为每份草稿创建新的 Activity",
        "把两份草稿放进同一个 handle 的不同字段",
        "关闭配置变更时的状态恢复",
      ],
      answer: 0,
      explanation:
        "实例身份由类型与 key 决定，稳定且唯一的 key 让两份草稿各自持有实例；同一 handle 内分字段仍会共享生命周期。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "工厂收到一个未声明的 modelClass 时，最糟的处理方式是？",
      options: [
        "抛出带类名的 IllegalArgumentException",
        "返回 null，让调用方在别处崩溃",
        "声明为不支持的路径并记录日志",
        "在编译期用注解处理器拦截",
      ],
      answer: 1,
      explanation:
        "返回 null 会把错误推迟到难以定位的位置；显式抛出并带上类名，才能快速判断是工厂未覆盖还是调用方写错。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "某工厂里手工 new 了仓库、时钟与分析器，还用闭包捕获了当前时间。应如何调整？",
      options: [
        "保持不变，工厂集中创建便于管理",
        "静态依赖改为构造注入，工厂只保留运行期参数",
        "把捕获的时间改成静态常量",
        "把工厂声明为单例，缓存所有实例",
      ],
      answer: 1,
      explanation:
        "工厂的职责是补运行期参数；静态依赖走注入才能让构造签名完整、测试可替换，闭包捕获时间还会固化过期值。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "切换草稿后编辑页仍显示上一份内容，但数据层已切换到新草稿。最可能的原因是？",
      options: [
        "SavedStateHandle 没有开启加密",
        "key 未随草稿 ID 变化，命中了 store 中的旧实例，新参数没有生效",
        "ViewModel 被声明成了 open class",
        "Room 查询未使用 Flow",
      ],
      answer: 1,
      explanation:
        "实例按类型与 key 命中，key 不变则工厂不会被调用，闭包里的新参数自然无效；把草稿 ID 纳入 key 才能得到新实例。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "旋转屏幕后编辑内容全部丢失，而其他页面的 ViewModel 正常存活。最应该先检查什么？",
      options: [
        "Activity 是否配置了 configChanges",
        "编辑内容是否写进 SavedStateHandle，工厂是否真的从 Extras 创建了 handle",
        "是否使用了 remember 而不是 rememberSaveable",
        "ViewModel 是否被声明为 internal",
      ],
      answer: 1,
      explanation:
        "ViewModel 存活但内容丢失，说明状态只存在内存字段里或写进了错误的 registry；先确认 handle 的来源与写入路径，再考虑 UI 层保存。",
    },
  ],

  "compose-testing-fakes": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "页面在组合内部直接 new 出 ViewModel 与仓库，测试接上 createComposeRule 后经常随机失败。根本原因是？",
      options: [
        "createComposeRule 不支持协程",
        "测试同时验证了页面与真实依赖，抖动无法隔离，也无法替换失败路径",
        "组合函数必须声明为 internal",
        "语义树在测试进程中不可用",
      ],
      answer: 1,
      explanation:
        "内部构造让依赖变成硬编码，测试退化为集成测试；依赖应从参数或注入传入，才能用 Fake 控制状态。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "要验证重试按钮只在失败时出现，并且重试只发起一次请求，哪种测试替身更合适？",
      options: [
        "mock 框架，只断言方法被调用一次",
        "实现真实接口的 Fake，保留返回值与请求记录",
        "真实仓库连接测试服务器",
        "在测试里直接读取私有字段计数器",
      ],
      answer: 1,
      explanation:
        "Fake 能同时表达失败状态与请求次数，断言贴近行为；mock 难以覆盖状态迁移，真实仓库与私有字段都不可靠。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "本地单测里 viewModelScope 抛异常，最直接的原因是？",
      options: [
        "ViewModel 没有调用 clear",
        "viewModelScope 使用 Dispatchers.Main，而单测环境没有主线程",
        "协程版本与 Kotlin 不兼容",
        "SavedStateHandle 未初始化",
      ],
      answer: 1,
      explanation:
        "需要把 Main 替换为测试调度器并推进虚拟时间，协程才能在 JVM 上确定性执行。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "异步加载的用例用固定 sleep 等待界面，最严重的问题是？",
      options: [
        "会让测试进程内存上涨",
        "把结果绑在机器速度上，慢机器偶发失败，且无法证明条件真的满足",
        "sleep 会阻塞主线程导致崩溃",
        "sleep 会关闭协程调度器",
      ],
      answer: 1,
      explanation:
        "waitUntil 轮询条件并在满足时立即返回，超时还能给出具体节点信息，比固定等待更稳定也更快。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "关于快照测试与语义断言的分工，哪条最准确？",
      options: [
        "快照一致就说明交互逻辑正确",
        "语义断言验证交互与状态，快照验证视觉回归，二者不能互相替代",
        "快照测试可以完全取代 ViewModel 单测",
        "语义断言能发现像素级的间距偏差",
      ],
      answer: 1,
      explanation:
        "两者观察对象不同：语义树看不到像素，快照看不到状态逻辑；分层使用才能兼顾正确性与视觉回归。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "同一批 Compose 用例在 CI 上偶发失败、本机稳定。最可能的组合原因是？",
      options: [
        "CI 机器性能太好，虚拟时间推进过快",
        "等待使用固定 sleep、依赖真实时钟或网络、动画未关闭",
        "断言使用了 testTag",
        "测试之间共享了 Fake",
      ],
      answer: 1,
      explanation:
        "环境差异会把时序与真实依赖的抖动放大；统一虚拟时间、注入时钟、关闭动画后，用例才可在 CI 上重复通过。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "一次文案改版后，二十个语义断言同时失败。最合理的改进是？",
      options: [
        "把断言改成断言节点数量",
        "用 testTag 与内容描述定位稳定结构，文案通过常量引用",
        "删除这些断言，改用快照测试",
        "在测试里放宽为断言任意文本存在",
      ],
      answer: 1,
      explanation:
        "文案是易变内容，不该成为定位锚点；testTag 与内容描述表达结构语义，同时兼顾无障碍。放弃断言则失去行为覆盖。",
    },
  ],

  "compose-module-boundaries": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "feature 拆成 api 与 impl 两个模块，最核心的收益是？",
      options: [
        "编译产物体积减半",
        "调用方只能依赖契约，实现细节在编译期不可见，可独立重构",
        "自动生成导航图",
        "资源冲突自动消失",
      ],
      answer: 1,
      explanation:
        "拆分的价值是可见性约束与影响半径收缩；体积、导航生成与资源冲突都不是这层拆分直接解决的问题。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "订单 feature 的仓库接口与 Hilt 绑定应该放在哪里？",
      options: [
        "接口与绑定都放 api，方便其他模块注入",
        "接口放 api，绑定放 impl，app 负责组装",
        "接口与绑定都放 impl，调用方用 EntryPoint 取",
        "接口放 app，绑定放 api",
      ],
      answer: 1,
      explanation:
        "接口属于契约，实现与绑定属于装配；绑定放进 api 会把实现类名带进契约，替换实现的自由随之消失。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "feature 直接引用 core:design 的 R 类中的颜色与字符串，主要风险是？",
      options: [
        "编译会立即失败，因为 R 类不可跨模块",
        "资源名成为编译期契约，改名会连带失败，同名资源合并时还会互相覆盖",
        "会让 Compose 无法推断稳定性",
        "只影响运行期内存占用",
      ],
      answer: 1,
      explanation:
        "R 类引用把资源名固化成语义契约，且资源合并的覆盖问题往往到运行期才显现；通用资源应通过设计系统模块暴露。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "impl 模块引入了 Hilt 与 Room，正确的依赖声明是？",
      options: [
        "全部用 api，方便下游复用",
        "全部用 implementation，避免实现细节泄漏到下游编译类路径",
        "全部用 compileOnly，减少体积",
        "Hilt 用 api，Room 用 runtimeOnly",
      ],
      answer: 1,
      explanation:
        "不进入公共签名的依赖应一律 implementation；用 api 会让下游直接使用实现库，模块边界形同虚设。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要防止 feature 之间横向依赖回退，最有效的做法是？",
      options: [
        "在文档里写明规范，评审时人工检查",
        "把依赖规则做成构建失败：依赖分析规则加架构测试",
        "每周统计一次 import 数量",
        "把所有 feature 合并成一个模块",
      ],
      answer: 1,
      explanation:
        "规则只有变成构建失败才会长期有效；文档与人工检查撑不过几个迭代，合并模块则放弃了模块化本身。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "拆分完成后增量构建反而更慢，还出现循环依赖。最合理的处理顺序是？",
      options: [
        "继续拆更多模块，用并行度弥补",
        "先看构建扫描与依赖图，消除横向依赖与生成代码耦合，再决定是否回退过度拆分",
        "关闭增量编译，改为全量构建",
        "把所有 impl 依赖改成 api，简化配置",
      ],
      answer: 1,
      explanation:
        "循环与隐藏耦合会让任务图无法并行；先诊断依赖边与生成代码，再收敛拆分粒度，盲目加模块或改 api 只会放大问题。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "app 模块里出现了 impl 的实现类名，替换实现需要改多处。最符合边界设计的修复是？",
      options: [
        "把实现类改成 public，并在文档里注明可替换",
        "让 app 只依赖 api 与 DI 契约，实现绑定由 impl 提供，替换时只改绑定模块",
        "把实现类移到 app 里，减少一层依赖",
        "用反射按类名加载实现",
      ],
      answer: 1,
      explanation:
        "组装层只认识契约，实现通过绑定进入图；扩大可见性或下沉实现都会让调用方继续依赖具体类。",
    },
  ],
};
export const JETPACK_PLUS2_C_CAPSTONES = {
  "compose-navigation-graph": {
    title: "场景：单 Activity 的导航图治理",
    scenario:
      "一款电商应用把所有页面平铺在同一个 NavHost 里，包含登录、设置、下单三个流程与五个底部 Tab。灰度后出现三类问题：下单流程内的地址页与优惠页共享的状态在返回后丢失；从推送深链直接打开订单详情，返回键落在首页而不是订单列表；切换 Tab 后再切回，列表滚动位置与筛选条件全部重置。日志显示每次返回都会 navigate 回首页，深链的 URI 模板还停留在半年前的旧路径。",
    questions: [
      {
        q: "流程内状态丢失、深链落点错误、Tab 状态重置，这三类问题共同的根因最可能是？",
        options: [
          "Compose 的重组策略导致状态被回收",
          "导航图缺少流程级嵌套与正确的栈参数，栈形状只能靠 navigate 补丁维持",
          "推送服务没有正确设置通知渠道",
          "列表没有使用 LazyColumn 的 key",
        ],
        answer: 1,
        explanation:
          "嵌套图提供 owner 与深链前缀，popUpTo 与 saveState 决定状态保留；缺少这些结构，三处症状会同时出现，而重组与通知渠道都无法解释深链落点。",
      },
      {
        q: "要在保留现有页面的前提下修复 Tab 状态与返回行为，最合理的组合是？",
        options: [
          "禁用系统返回键，由各页面自行处理",
          "为每个流程声明子图并指定起始目的地，Tab 跳转配 popUpTo 加 saveState 与 restoreState，返回统一用 popBackStack",
          "把五个 Tab 合并成一个页面，用内部状态切换",
          "每次返回都重新创建 Activity，保证栈干净",
        ],
        answer: 1,
        explanation:
          "子图给出作用域与深链落点，saveState 与 restoreState 保留 Tab 状态，popBackStack 避免重复入栈；禁用返回与重建 Activity 都只是掩盖症状。",
      },
      {
        q: "如何验证导航图改造后不再回退？",
        options: [
          "手工点一遍主流程，确认没有崩溃",
          "把图构建写成纯函数并对目的地、参数、深链前缀做单测，再补返回栈形状的断言",
          "统计崩溃率是否下降",
          "只在发版前做一次全量回归",
        ],
        answer: 1,
        explanation:
          "图作为纯函数可被单测覆盖，栈形状与深链前缀能用断言固定下来；手工回归与崩溃率无法覆盖返回键这类确定性问题。",
      },
    ],
  },
  "compose-navigation-result": {
    title: "场景：三类返回结果同时出问题",
    scenario:
      "应用里有三处依赖返回结果：地址选择页把地址带回下单页、裁剪页把图片 URI 带回编辑页、支付页把订单状态带回订单列表。灰度反馈：地址选择返回后偶尔不生效；裁剪页在旋转后需要重新裁剪；支付成功后订单列表偶发弹出两次成功提示，客服还能看到重复的加购记录。排查发现三处分别用了 lambda 回调、静态单例和 SavedStateHandle，其中只有支付页用了 handle 但从未清理。",
    questions: [
      {
        q: "三处实现中，哪一处最符合导航结果的正确模型？",
        options: [
          "地址选择的 lambda 回调，因为它最直接",
          "裁剪页的静态单例，因为跨页面都能访问",
          "支付页写入调用方 entry 的 SavedStateHandle",
          "都不正确，返回结果只能用数据库同步",
        ],
        answer: 2,
        explanation:
          "结果属于调用方 entry 的状态，随栈保存与恢复；lambda 绑定宿主实例，静态单例会跨页面污染，数据库同步则引入不必要的耦合。",
      },
      {
        q: "地址选择返回后偶尔不生效，最可能的两个原因是？",
        options: [
          "写入发生在 pop 之后，或读取方用一次性取值而非状态流",
          "地址数据量太大，Bundle 拒绝写入",
          "裁剪页没有声明 deepLink",
          "下单页没有使用 launchSingleTop",
        ],
        answer: 0,
        explanation:
          "pop 之后 previousBackStackEntry 已变化，写入会落到别处；调用方不可见时一次性读取会错过结果，用状态流并配合生命周期收集才能补上。",
      },
      {
        q: "支付成功提示重复出现，最应该补上的两件事是？",
        options: [
          "加长 Toast 时长，并在成功后禁用按钮",
          "消费后立即移除结果键，并让后续动作按订单号幂等",
          "把结果改存进 Application 单例，减少重复读取",
          "在列表页 onResume 里清空所有状态",
        ],
        answer: 1,
        explanation:
          "移除键消除可重放的重复触发，按订单号幂等兜住重复点击与重建；Toast 时长与清空状态都不能解决重复消费。",
      },
    ],
  },
  "compose-hilt-entrypoint": {
    title: "场景：启动链路里的依赖获取",
    scenario:
      "应用冷启动耗时从 1.2 秒涨到 2.8 秒，低端机偶发启动 ANR。排查发现一个 ContentProvider 在 onCreate 里通过 EntryPoint 取图片库与网络库并同步初始化，一个广播接收器缓存了 Activity 级的分析器，还有一个 Worker 在每个任务里都新建 EntryPoint 并重复初始化数据库。团队同时准备为这些路径补测试，但测试一启动就要求完整组件。",
    questions: [
      {
        q: "Provider 启动变慢，最直接的原因与修复方向是？",
        options: [
          "Provider 不支持 EntryPoint，应改成静态字段",
          "在启动早期通过入口做了重初始化，应延迟到首次使用或移到后台任务",
          "EntryPoint 每次调用都会创建新组件，应换成单例",
          "Compose 的组合拖慢了启动，应关闭重组",
        ],
        answer: 1,
        explanation:
          "Provider 在进程启动早期执行，重初始化直接进入关键路径；入口本身不创建组件，延迟初始化才能缩短启动时间。",
      },
      {
        q: "广播接收器缓存 Activity 级分析器，会带来什么后果？",
        options: [
          "分析器自动升级为应用级作用域",
          "持有已销毁的 Activity，造成泄漏，并可能访问失效的 Context",
          "只会增加一次内存分配，没有其他影响",
          "EntryPoint 会拒绝提供该对象，直接崩溃",
        ],
        answer: 1,
        explanation:
          "生命周期不匹配的缓存会让短命对象被长命持有；Receiver 应使用应用级依赖，页面级对象只留在页面作用域。",
      },
      {
        q: "要为 Worker 的依赖替换写测试，最合适的做法是？",
        options: [
          "在测试里复制 EntryPointAccessors 调用，使用生产绑定",
          "用 HiltTestApplication 与 TestInstallIn 替换绑定，或改为构造传入后直接传 fake",
          "把依赖声明为可空，在测试里置空绕过",
          "启动真实应用进程，等 Worker 自然触发",
        ],
        answer: 1,
        explanation:
          "替换应通过绑定完成，能改构造则优先改结构；复制生产调用与启动真实进程都会让测试变慢且不可控。",
      },
    ],
  },
  "compose-viewmodel-factory": {
    title: "场景：多草稿编辑器的状态与实例",
    scenario:
      "笔记应用支持同时打开三份草稿，每份草稿是一个导航目的地，进入时通过草稿 ID 创建编辑 ViewModel。灰度反馈：从草稿 A 切到草稿 B，界面仍显示 A 的内容；旋转后正在输入的文字全部丢失；从列表再次进入同一草稿时，会新建一个实例并覆盖未保存的修改。代码里 factory 捕获了草稿 ID，但 key 固定为默认值，SavedStateHandle 由工厂手动传入空 map。",
    questions: [
      {
        q: "切换草稿后内容不变，问题出在哪一层？",
        options: [
          "数据库事务未提交",
          "key 固定导致命中了旧实例，工厂未被调用，新草稿 ID 没机会生效",
          "Compose 的 remember 缓存了文本",
          "SavedStateHandle 不支持字符串",
        ],
        answer: 1,
        explanation:
          "实例身份由类型与 key 决定，key 不变就不会重新创建；把草稿 ID 纳入 key，切换时才会得到对应实例。",
      },
      {
        q: "旋转后输入丢失，最可能的原因是？",
        options: [
          "ViewModel 被声明为 internal",
          "文字只存在可变的成员变量里，工厂传入的是空 handle，没有真正写入注册表",
          "Activity 没有设置 configChanges",
          "草稿 ID 是 String 类型",
        ],
        answer: 1,
        explanation:
          "ViewModel 存活但内容丢失，说明状态没有进入 SavedStateHandle；空 map 只能构造 handle，写入仍要经过它并绑定正确的 owner。",
      },
      {
        q: "重复进入时覆盖未保存修改，最合理的改造是？",
        options: [
          "每次进入都清空所有草稿",
          "用草稿 ID 派生的稳定 key 复用同一实例，并在离开时把内容落盘或显式保存",
          "把所有草稿放进 Application 单例",
          "禁止用户同时打开多份草稿",
        ],
        answer: 1,
        explanation:
          "稳定 key 让同一草稿命中同一实例，落盘保证跨会话不丢；单例会跨用户与页面泄漏，禁用多草稿则是砍需求而非修复。",
      },
    ],
  },
  "compose-testing-fakes": {
    title: "场景：反复变红的 Compose 用例",
    scenario:
      "团队为首页补了三十个 Compose 用例，两周后其中十一个被标记为不稳定。表现是：本机通过、CI 偶发失败；失败日志里多半是节点未找到。排查发现用例里用 sleep 等待网络返回、页面内部直接 new ViewModel、断言依赖中文字符串、动画未关闭，还有两个用例共享同一个 Fake 实例，执行顺序不同结果就不同。",
    questions: [
      {
        q: "节点未找到的偶发失败，最可能的直接原因是？",
        options: [
          "语义树在 CI 上不可用",
          "固定 sleep 的等待时间不足，且真实依赖的返回时间不受控制",
          "CI 的屏幕分辨率与本地不同",
          "testTag 在 release 构建中被移除",
        ],
        answer: 1,
        explanation:
          "sleep 把等待绑在固定时长上，真实网络与调度抖动会让节点晚到；应替换依赖并用 waitUntil 等待条件。",
      },
      {
        q: "要让这批用例稳定下来，优先级最高的三项改造是？",
        options: [
          "增加重试次数、延长 sleep、关闭 CI 检查",
          "注入 Fake 替换真实依赖、替换主调度器并用虚拟时间、关闭动画并消除用例间共享状态",
          "把语义断言全部改成快照",
          "把所有用例合并成一个长流程",
        ],
        answer: 1,
        explanation:
          "不稳定的根源是不确定性与共享状态；重试与延长等待会掩盖问题，快照也无法验证交互。",
      },
      {
        q: "文案改版导致大量断言失败，长期来看应如何组织断言？",
        options: [
          "断言节点数量，避免依赖文案",
          "用 testTag 与内容描述定位结构，文案通过常量引用，必要时对关键状态单独断言",
          "改用坐标点击，绕过语义树",
          "只保留快照测试",
        ],
        answer: 1,
        explanation:
          "结构定位与文案常量让断言稳定，同时保留对状态的验证；节点数量与坐标点击会削弱断言价值。",
      },
    ],
  },
  "compose-module-boundaries": {
    title: "场景：三十个模块后的构建与边界",
    scenario:
      "应用从单模块拆到三十个模块，构建时间却从 4 分钟涨到 12 分钟。依赖图里出现 feature 之间的循环引用，多个模块把 Hilt 与 Room 用 api 暴露出去，页面直接引用 core:design 的 R 类，app 模块里散落着 impl 的实现类名。团队一边继续拆模块，一边抱怨拆分没有收益，CI 上还经常因为资源冲突而失败。",
    questions: [
      {
        q: "构建变慢与循环依赖，最先应该做什么？",
        options: [
          "继续拆模块，用并行度抵消",
          "看构建扫描与依赖图，定位循环边与生成代码耦合，收敛 api 暴露面后再评估拆分粒度",
          "把所有模块合并回 app",
          "关闭增量编译与缓存",
        ],
        answer: 1,
        explanation:
          "循环依赖会让任务图无法并行，api 暴露面过宽又会放大重编范围；先用数据定位，再决定拆或合，而不是凭感觉加模块。",
      },
      {
        q: "页面直接引用 core:design 的 R 类导致资源冲突，正确的治理方式是？",
        options: [
          "把 R 类声明为 public 并加注释",
          "通用资源由设计系统模块以 API 形式暴露，feature 私有资源留在各自 impl，禁止跨模块裸引用 R",
          "为每个 feature 复制一份资源",
          "把资源全部放进 app 模块",
        ],
        answer: 1,
        explanation:
          "资源名不应成为编译期契约，通用资源需要稳定的公开入口；复制会造成覆盖，集中到 app 则让所有模块反向依赖。",
      },
      {
        q: "要阻止边界继续退化，最有效的机制是？",
        options: [
          "每周开一次架构评审会",
          "把规则做成构建约束：依赖分析禁止横向依赖，架构测试禁止 impl 出现在公共签名，convention plugin 统一编译配置",
          "在 README 里写一份模块规范",
          "要求每个 PR 附上架构图",
        ],
        answer: 1,
        explanation:
          "只有构建失败能长期约束行为；会议、文档与截图都依赖人的记忆，无法阻止下一次越界提交。",
      },
    ],
  },
};
