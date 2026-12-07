export const JETPACK_EXTRA = {
  "compose-runtime": [
    { type: "h", sub: true, text: "Slot Table 与 $changed：重组为什么不是重新执行整个函数" },
    {
      type: "p",
      text: "Compose 编译器会把 Composable 函数改写成带 Composer 参数的函数，并在函数体内插入 startRestartGroup/endRestartGroup。运行时用 slot table 保存每个 group 的状态、节点和结构信息；slot table 底层是 gap buffer，便于在任意位置插入和移动 group。所谓“重组”，是重新执行被标记为 invalid 的 group，而不是把整棵 UI 树重新创建一遍。",
    },
    {
      type: "p",
      text: "编译器还会为参数生成 $changed 位掩码，记录每个参数是否是稳定类型、是否与上次相等。Composer 可以据此判断某个 group 能否跳过；这也是为什么不稳定参数、每次新建的 lambda 和可变集合会让跳过失效。理解 $changed 后，很多“为什么这里还是重组了”的问题就能从参数稳定性直接定位。",
    },
    {
      type: "callout",
      tone: "tip",
      title: "重组范围由读取状态的 group 决定",
      text: "状态读取发生在哪个 Composable 的 Composer 范围内，失效就会向上找到最近的可重启 group。把状态读取尽量下沉到真正使用它的子组件，可以缩小失效范围，而不是把状态都提到页面根部。",
    },
  ],
  "compose-state-snapshot": [
    { type: "h", sub: true, text: "Snapshot 的 MVCC 与结构身份" },
    {
      type: "p",
      text: "Compose 的 state 不是简单的观察者列表，而是 Snapshot 系统的一部分。每个 snapshot 看到一份一致的全局状态视图；写入发生在可写 snapshot 中，apply 时再合并。多个 snapshot 并发修改同一 state 会触发冲突检测，而不是静默覆盖。这也解释了为什么在后台线程修改 state 需要谨慎处理 snapshot 边界。",
    },
    {
      type: "p",
      text: "remember 以调用点的结构身份作为 key。同一个 Composable 在 if/else 分支中处于不同调用位置，会被视为不同的 group；循环中的 remember 需要显式 key 才能稳定对应。把可变对象本身当 key 也不可靠，因为对象内容变化不一定改变身份。",
    },
    {
      type: "callout",
      tone: "danger",
      title: "rememberSaveable 不是所有对象的保险箱",
      text: "它只支持 Bundle 可保存的类型或自定义 Saver。复杂对象、大图、数据库实体不应该塞进 saved state；保存 ID 或可重建参数，重建后重新加载，才能避免 TransactionTooLargeException。",
    },
  ],
  "compose-layout-modifier": [
    { type: "h", sub: true, text: "Constraints 协商、Modifier 顺序与 SubcomposeLayout" },
    {
      type: "p",
      text: "Compose 布局是自顶向下传约束、自底向上报尺寸。父布局给子项一个 Constraints，子项在允许范围内选择自己的尺寸；Modifier 链从外到内包裹，padding 在 size 之前和之后会得到不同结果。理解顺序的关键不是背 API，而是把每个 Modifier 看成一个会改变约束或绘制层的包装节点。",
    },
    {
      type: "p",
      text: "SubcomposeLayout 允许在测量阶段根据可用空间再组合子内容，LazyColumn 的 item 就依赖这种能力。但它把组合推迟到测量阶段，增加了状态一致性和性能成本；不要在普通布局中随意使用 SubcomposeLayout。Lazy 布局还会缓存已测量的 item，滚动时复用组合槽位，因此 item key 的稳定性直接影响状态是否正确跟随。",
    },
    {
      type: "callout",
      tone: "warn",
      title: "Modifier 顺序会影响点击区域和背景",
      text: "clickable().padding() 与 padding().clickable() 的点击热区不同；background().clip() 与 clip().background() 的圆角裁切也不同。调试布局时先画出 Modifier 链，再判断约束在哪一层被修改。",
    },
  ],
  "compose-effects": [
    { type: "h", sub: true, text: "Effect 调度、取消与 rememberUpdatedState" },
    {
      type: "p",
      text: "LaunchedEffect 在进入组合后启动协程，key 变化时取消旧协程并启动新协程；DisposableEffect 在离开组合时执行 onDispose。副作用不会在组合函数返回前同步完成，因此不要假设它们与某次重组严格一一对应。effect 的顺序按声明顺序调度，但涉及多个 effect 的时序仍应通过状态依赖显式表达。",
    },
    {
      type: "p",
      text: "长生命周期 effect 捕获旧 lambda 是常见 bug：如果 LaunchedEffect 的 key 不变，它内部的回调不会自动更新。用 rememberUpdatedState 保存最新回调，再在协程中读取 currentLambda，可以避免重启协程又拿到旧闭包。对监听器、回调式 API 尤其重要。",
    },
    {
      type: "callout",
      tone: "tip",
      title: "能不用 effect 就不用",
      text: "如果只是由状态推导 UI，用派生状态或直接在组合中计算；只有需要与外部世界同步（网络、数据库、监听器、生命周期）时才使用 effect。Effect 越多，时序和取消越难推理。",
    },
  ],
  "compose-navigation-hilt": [
    { type: "h", sub: true, text: "NavBackStackEntry 的三种 Owner 与 Hilt 作用域" },
    {
      type: "p",
      text: "每个 NavBackStackEntry 同时实现 ViewModelStoreOwner、SavedStateRegistryOwner 和 LifecycleOwner。NavHost 把当前 destination 的 entry 作为 LocalViewModelStoreOwner，因此 navBackStackEntry 作用域的 ViewModel 会随 entry 出栈而清除；hiltViewModel() 默认挂在这个 owner 上，而不是 Activity。",
    },
    {
      type: "p",
      text: "如果错误地把页面 ViewModel 提升到 Activity 作用域，返回栈中多个实例会共享同一份状态，导致返回后数据串页。需要跨 destination 共享时，应显式使用父 entry 或 Activity owner，并写清生命周期。Deep link 还要区分入口参数与页面内部状态，避免重建时丢参。",
    },
    {
      type: "callout",
      tone: "warn",
      title: "导航参数不是持久化存储",
      text: "导航参数适合小、可序列化的标识；大对象、敏感数据应通过 Repository 或 SavedStateHandle 重新获取。预测性返回会让页面在真正退出前就进入动画，effect 必须能承受提前取消。",
    },
  ],
  "compose-performance": [
    { type: "h", sub: true, text: "稳定性、跳过与延迟读取" },
    {
      type: "p",
      text: "Compose 编译器会推断参数稳定性。稳定参数在同一实例下可跳过；不稳定参数（如没有稳定注解的可变集合、每次新建的 lambda）会让 $changed 无法证明相等。Strong skipping 在较新版本放宽了跳过规则，但它不是免费优化：不稳定参数仍会带来比较和重组成本，且 === 语义可能让内容更新被误跳过。",
    },
    {
      type: "p",
      text: "延迟读取把状态读取移到绘制或布局阶段，例如用 lambda 包住 graphicsLayer 的参数，避免读取状态导致组合失效。Baseline Profile 则优化启动和首屏的类加载/编译路径，Macrobenchmark 测量真实帧时间；两者解决的是不同层面的问题，不能互相替代。",
    },
    {
      type: "callout",
      tone: "danger",
      title: "不要用 remember 隐藏错误依赖",
      text: "用 remember 缓存一个依赖状态的计算结果，却忘记把依赖放进 key，会把旧值永久留在 UI 上。性能优化前先确认正确性和失效范围，再用 Layout Inspector、composition tracing 和 Macrobenchmark 验证。",
    },
  ],
  "compose-interop": [
    { type: "h", sub: true, text: "AndroidView 与 ComposeView 的生命周期" },
    {
      type: "p",
      text: "AndroidView 的 factory 只在首次创建时调用，update 在每次重组时调用，onRelease 在离开组合时释放。把 View 的初始化放在 update 里会重复注册监听器；把生命周期绑定放在 factory 里又可能拿不到最新的 LifecycleOwner。正确做法是 factory 只创建，update 只做幂等同步，onRelease 清理监听和资源。",
    },
    {
      type: "p",
      text: "ComposeView 嵌入传统 View 时，要通过 ViewTreeLifecycleOwner、ViewTreeSavedStateRegistryOwner 和 ViewTreeViewModelStoreOwner 提供 owner，否则 Compose 的生命周期、状态保存和 ViewModel 会失效。无障碍方面，AndroidView 需要把 semantics 桥接到 View 的 contentDescription/importantForAccessibility，否则混合页面的读屏顺序会断裂。",
    },
    {
      type: "callout",
      tone: "tip",
      title: "互操作边界越窄越好",
      text: "把 View 包在一个稳定的 Composable 边界内，内部状态不要跨边界双向驱动。Compose 驱动 View 用 update，View 回调 Compose 用事件 lambda，避免两边各自维护一份状态。",
    },
  ],
  "compose-multiplatform": [
    { type: "h", sub: true, text: "Skia 管线、平台视图与主线程约束" },
    {
      type: "p",
      text: "Compose Multiplatform 在 Android 上走原生 View/Compose 管线，在 iOS/Desktop 上通常通过 Skia 渲染。相同 Composable 在不同平台的字体、文本测量、滚动惯性和无障碍行为并不完全一致。跨端共享的是 UI 描述和状态逻辑，不是像素级渲染结果；验收必须分平台做视觉和交互回归。",
    },
    {
      type: "p",
      text: "UIKitView 等平台视图通常要求在主线程创建和更新，Compose 的组合线程与平台 UI 线程之间需要调度。资源系统、Lifecycle、ViewModel 的 expect/actual 也要按平台语义实现；不要把 Android 的 lifecycle 假设直接带到 iOS。",
    },
    {
      type: "callout",
      tone: "warn",
      title: "共享 UI 不等于共享所有实现",
      text: "把业务状态、网络、数据库和设计系统共享，平台特有的导航、权限、后台任务和无障碍保留原生实现，通常比追求 100% 共享更稳。先量化共享收益，再决定边界。",
    },
  ],
};
