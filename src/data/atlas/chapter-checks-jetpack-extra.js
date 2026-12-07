// Native Atlas · Jetpack Compose 领域 · 章节集成检查扩展
// 为原有 24 个 Jetpack 专题各补 2 道集成题，共 48 题；chapter 取该专题非 sub h 标题的 0 基下标。
// 集成题强调跨知识点组合：机制、时序与失败模式，不复用原有检查的提问角度。

export const JETPACK_CHAPTER_CHECKS_EXTRA = {
  "compose-runtime": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "LazyColumn 的 item 用 key(item.id) 包住，item 内部按 expanded 在 if 与 else 两个分支里各写一份输入框并各自 remember。用户展开再收起后输入内容消失，而 item.id 没有变化。最准确的解释是？",
      options: [
        "if 与 else 是不同 group，分支切换会丢弃原 group 的槽位，remember 不会跨分支保留",
        "key(item.id) 只影响滚动位置，分支切换会重建整个 LazyColumn",
        "remember 的值存放在 ViewModel，分支切换只是重新订阅",
        "把 if 改成 when 就能让 remember 跨分支复用同一份槽位",
      ],
      answer: 0,
      explanation:
        "key 保证 item 身份，但分支各自是独立 group；切分支等于换 group，槽位与 remember 一起丢弃。要跨分支保留状态，应把它提升到分支之外，或用 key 把状态绑定到数据身份。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "父 composable 把 MutableState<Int> 对象本身作为参数传给子 composable，子组件在内部读取 state.value，父组件自己并没有读取 value。点击修改后，为什么通常只有子组件重组？",
      options: [
        "MutableState 写入后会替换对象，父组件因参数引用变化而重组",
        "父组件也会重组，只是跳过判断让它看起来没有执行",
        "读取发生在子组件的组合作用域，子组件被登记为观察者，失效只上报到最近的可重启 group",
        "State 的写入只在子组件中可见，父组件拿到的是快照副本",
      ],
      answer: 2,
      explanation:
        "观察者登记在真正读取 value 的作用域；把 State 往下传等于把读取与失效范围一起下沉。若父组件也读同一个 value，父作用域同样会被登记。",
    },
  ],

  "compose-state-snapshot": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "LazyColumn 的 item 用 key(item.id)，item 内部的展开状态用 rememberSaveable 保存。滚动到 item 离屏销毁再滚回来，状态仍在；若把 key 改成用下标，状态会串到别的数据上。原因组合最准确的是？",
      options: [
        "rememberSaveable 把状态写进全局 Bundle，与 item 身份无关",
        "Lazy 通过 SaveableStateHolder 按 item key 保存状态；key 稳定时状态跟着数据，位置 key 在插入删除后会指向另一项",
        "Lazy 布局只组合可见项，remember 不会销毁，所以与 key 无关",
        "rememberSaveable 依赖 ViewModel，key 只决定动画身份",
      ],
      answer: 1,
      explanation:
        "销毁的是组合槽位，不是保存记录；SaveableStateHolder 以 key 为索引存取。位置 key 在重排后仍指向同一序号，于是把旧状态交给了新数据。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "两个后台协程同时对同一个 MutableState<Int> 执行 count.value = count.value + 1，最终结果经常小于预期。最准确的原因与修法是？",
      options: [
        "MutableState 不是线程安全的，必须用 synchronized 包住每一次赋值",
        "Compose 会在 apply 时自动合并并发写，结果偏小只是统计误差",
        "后台线程写 state 不会触发 apply，必须以主线程 Handler 重放",
        "每次读取与写入各自解析到当时的快照版本，两次读可能看到同一个旧值；应把读改写放进同一个可变快照或收敛到单一线程",
      ],
      answer: 3,
      explanation:
        "快照隔离保证单次读或写看到一致版本，但不保证跨两次操作的原子性；读改写要在同一快照内完成，或把写收敛到 ViewModel 的单线程上下文。",
    },
  ],

  "compose-layout-modifier": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "LazyColumn 中两种结构完全不同的 item，一种单行文本，一种带图片与按钮，共用同一个 item 内容函数，并且都设置了稳定的 key。快速滚动时仍偶发闪烁，两种结构还会反复重建组合。最该补充的设置是？",
      options: [
        "把 key 改成下标，保证同位置复用同一槽位",
        "给 LazyColumn 设置更大的 beyondBoundsItemCount",
        "给两种 item 返回不同的 contentType，让 Lazy 按类型分桶复用",
        "把两种 item 拆成两个 LazyColumn 并嵌套",
      ],
      answer: 2,
      explanation:
        "key 决定状态身份，contentType 决定复用分桶；结构不同的 item 混在同一桶里会让 Lazy 跨结构复用节点，增加重建与闪烁。稳定 key 不能替代 contentType。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "自定义 Layout 在 measure 里先以 UNSPECIFIED 测量子项拿到自然高度，再以 EXACTLY 该高度测量同一个子项。除了多一次测量，还有什么风险？",
      options: [
        "子项在同一测量流程里收到两套约束，内部缓存与 intrinsic 结果可能不一致，最终布局与预测量对不上",
        "第二次测量会抛 IllegalStateException，因为 Compose 禁止对同一子项测量两次",
        "UNSPECIFIED 会让子项永远返回 0，第二次测量没有意义",
        "只要两次测量之间不发生重组就不会有问题，可以放心使用",
      ],
      answer: 0,
      explanation:
        "布局契约要求每个子项在一次布局中按一套约束测量；用两套约束测同一子项会让缓存、intrinsic 与最终摆放脱节。需要自然尺寸应走 intrinsic 或 SubcomposeLayout。",
    },
  ],

  "compose-effects": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "每次成功重组后都要把最新的主色调同步给一个非 Compose 的绘制对象。用 LaunchedEffect(color) 与 SideEffect 的关键差别是？",
      options: [
        "SideEffect 只执行一次，LaunchedEffect 每次重组都执行",
        "两者都在组合阶段同步执行，差别只是能否调用挂起函数",
        "LaunchedEffect 会在组合前执行，因此拿到的总是旧值",
        "SideEffect 在每次成功重组后同步执行；LaunchedEffect 在进入组合或 key 变化时启动协程，中间值可能被跳过且有调度延迟",
      ],
      answer: 3,
      explanation:
        "SideEffect 是提交后的同步钩子，适合把状态推给外部对象；LaunchedEffect 是协程作用域，按 key 重启，不保证每个中间值都被处理。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "DisposableEffect 的 onDispose 里需要调用一个挂起函数才能完成注销，直接调用会编译失败。最合理的处理原则是？",
      options: [
        "用 runBlocking 在 onDispose 里同步等待注销完成",
        "为资源提供同步的注销入口，或把注销交给比组合更长寿的作用域，在 onDispose 里触发而不是挂起等待",
        "把 onDispose 声明为 suspend，Compose 会在取消时挂起等待",
        "用 GlobalScope.launch 启动注销，让它在后台完成即可",
      ],
      answer: 1,
      explanation:
        "onDispose 是同步回调；runBlocking 会阻塞主线程，GlobalScope 则失去顺序与生命周期保证。把注销做成同步入口，或委托给长寿作用域，才可控。",
    },
  ],

  "compose-navigation-hilt": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "详情页从 SavedStateHandle 读取路由传入的商品 id，页面数据由 ViewModel 在初始化时请求。配置变更后页面正常，进程被回收后恢复时 id 还在但数据为空。最准确的解释是？",
      options: [
        "SavedStateHandle 在进程死亡后会被清空，id 能恢复说明它被写进了其他存储",
        "ViewModel 在进程死亡后仍然存活，只是网络请求被取消",
        "SavedStateHandle 只保存 id 这类轻量参数，业务数据不在其中，重建后必须重新请求",
        "路由参数会被序列化进数据库，所以 id 一定存在",
      ],
      answer: 2,
      explanation:
        "路由参数进入 NavBackStackEntry 的 saved state，能跨进程恢复；ViewModel 里的业务数据不随之保存，重建后要由 repository 重新加载。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "Activity 根 composable 调用 hiltViewModel<CartViewModel>() 显示购物车角标，某个 destination 内又调用一次并修改数量。两处显示经常不一致，退出该页面后角标也不更新。根因是？",
      options: [
        "两次调用命中了不同的 ViewModelStoreOwner，各自持有一个实例；应统一到同一 owner 或把数据放进共享的 repository",
        "hiltViewModel 在同一进程内总是返回新实例，两次调用必然不同",
        "Compose 的 remember 把角标实例缓存住了，需要手动刷新",
        "Hilt 的 @Singleton 注解必须加在 ViewModel 上才能共享",
      ],
      answer: 0,
      explanation:
        "作用域跟着 owner 走：Activity 与 NavBackStackEntry 是两个 owner。跨页面共享要么提升到同一 graph 或 Activity 作用域，要么共享数据源而不是各自持有状态。",
    },
  ],

  "compose-performance": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "一个 composable 接收 List<Item> 与 onClick 回调，开启 strong skipping 后仍每次重组。编译器报告显示 List 被推断为 unstable，而 lambda 已经被记忆化。最可能的原因与修法是？",
      options: [
        "strong skipping 对 unstable 参数直接跳过比较，必须关闭该特性",
        "lambda 记忆化会阻止所有参数比较，应移除 lambda",
        "编译器报告不适用于 release 构建，实际已经跳过",
        "unstable 参数按实例比较，调用点每次新建 List 导致不等；应改用不可变集合或在调用点 remember 列表",
      ],
      answer: 3,
      explanation:
        "strong skipping 对不稳定参数用 === 比较；每次新建的集合实例必然不等。换成持久化或不可变集合，或在调用点稳定住实例，才能真正跳过。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "Debug 构建里 Layout Inspector 的重组计数看起来正常，但 release 包的 Macrobenchmark 仍报告滚动掉帧，Perfetto 显示 composition 占比偏高。下一步最合理的做法是？",
      options: [
        "以 debug 计数为准，判定掉帧来自绘制而不是重组",
        "在 release 或 profileable 构建上用 Perfetto 的 composition tracing 对齐帧，再结合 Macrobenchmark 验证修改",
        "关闭 strong skipping 后重新测 debug 包",
        "把 minifyEnabled 关掉，让方法名可读后再看计数",
      ],
      answer: 1,
      explanation:
        "debug 构建的解释执行与编译器行为都和 release 不同，重组计数不能直接外推；结论要在可发布构建上用帧级 trace 与宏基准交叉验证。",
    },
  ],

  "compose-interop": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "AndroidView 的 update 块里每次都调用 setOnClickListener 新建 lambda。功能看似正常，但滚动时分配明显增多。最准确的解释与修法是？",
      options: [
        "factory 会因此执行多次，View 被重复创建",
        "setOnClickListener 只能调用一次，第二次会抛异常",
        "update 每次成功重组都执行，监听被反复替换并产生分配；应只在 factory 注册一次，用 rememberUpdatedState 取最新回调",
        "update 只在首次组合执行，问题来自别处",
      ],
      answer: 2,
      explanation:
        "factory 只负责创建，update 随重组执行；监听注册应下沉到一次性的创建阶段，最新回调通过 rememberUpdatedState 读取，避免每次重组重新注册。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "把 ComposeView 作为 RecyclerView 的 item，使用默认的 ViewCompositionStrategy。滚动复用后出现旧内容残留与组合数量持续增长。最合适的修法是？",
      options: [
        "改用 DisposeOnDetachedFromWindowOrReleasedFromPool，让 View 进入复用池时释放组合",
        "在 onViewRecycled 里把 ComposeView 从父布局移除",
        "把 ComposeView 的 layerType 设为软件渲染",
        "给 RecyclerView 关闭 item 复用",
      ],
      answer: 0,
      explanation:
        "RecyclerView 的回收是 detach 后进入 pool，默认策略要等 detached from window 才释放，池中的组合会继续存活；池策略在 released from pool 时释放，正好匹配复用语义。",
    },
  ],

  "compose-multiplatform": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "在 iOS 端用 UIKitView 嵌入相机预览，进入后台后预览协程仍在跑，回前台时偶发黑屏。最准确的解释与修法是？",
      options: [
        "Compose 在 iOS 上会随应用进入后台自动暂停组合，黑屏是 UIKit 自身缓存导致",
        "UIKitView 的 factory 必须在后台线程创建，黑屏是线程问题",
        "只要把相机封装成 expect 与 actual，生命周期就会自动跟随",
        "CMP 不会因切后台自动暂停组合，需要监听平台生命周期显式停止采集，并在回到前台时重建 session",
      ],
      answer: 3,
      explanation:
        "组合的生命周期不等于应用可见性；iOS 上没有 Android 那样的自动后台语义，UIKitView 里的原生资源要由平台层监听通知后显式暂停与恢复。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "同一张插图在 Android 上正常显示，iOS 包内却找不到。资源分别放在 commonMain 的 composeResources 与 androidMain 的 res/drawable。最可能的原因是？",
      options: [
        "compose-resources 只支持字符串，图片必须放 androidMain",
        "androidMain 的 res 只随 Android 资源表打包，iOS 读不到；跨端资源应放在 commonMain 的 composeResources 由插件为各平台打包",
        "iOS 不支持位图，必须改用矢量图",
        "Res 访问器在运行期反射查找，iOS 需要额外注册资源名",
      ],
      answer: 1,
      explanation:
        "compose-resources 在编译期为 common 资源生成跨平台访问器并按平台打包；androidMain 的 res 属于 Android 资源体系，其他平台没有对应产物。",
    },
  ],

  "compose-animation": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "卡片跟随手指拖动，松手后要按当前速度继续滑动并回弹。用 animateFloatAsState 与 Animatable.animateTo 的关键差别是？",
      options: [
        "Animatable.animateTo 可以接收初始速度并从当前值继续，animateFloatAsState 只接受目标值，松手时会断掉惯性",
        "animateFloatAsState 只能用于颜色，位移必须用 Animatable",
        "两者都能接收速度，差别只在协程作用域",
        "animateFloatAsState 会在松手时自动读取 VelocityTracker",
      ],
      answer: 0,
      explanation:
        "可中断与惯性依赖把当前值与速度交给动画；Animatable 暴露 initialVelocity 与 snapTo，目标值驱动的 animate 系列没有这个入口。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "列表项里用 AnimatedVisibility 做展开内容的进出场，item 滚出屏幕再滚回来时退出动画从未播放。最可能的原因是？",
      options: [
        "exit 规格没有成对声明，内容被立即移除",
        "AnimatedVisibility 只在首次组合时播放动画",
        "Lazy 布局在 item 离开可见范围时销毁其组合，AnimatedVisibility 随宿主一起被移除，没有机会播放退出",
        "Transition 的帧时钟在滚动时被暂停",
      ],
      answer: 2,
      explanation:
        "退出动画需要宿主仍在组合中；Lazy 的销毁是即时的。要让退出可见，需延迟移除数据、保持在组合内，或改用 item 级动画能力。",
    },
  ],

  "compose-testing": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "要验证页面在进程被系统回收后能依靠 SavedStateHandle 恢复，测试里调用 ActivityScenario.recreate。为什么这个用例测不到目标路径？",
      options: [
        "recreate 会清空所有 Bundle，因此无法测试任何恢复",
        "SavedStateHandle 只能在真实设备上工作，模拟器无效",
        "recreate 会重启进程，但不会重新创建 Activity",
        "recreate 只模拟配置变更，ViewModel 与 saved state 都被保留，没有走进程重建的恢复流程",
      ],
      answer: 3,
      explanation:
        "配置变更与进程死亡是两条恢复路径；recreate 保留 ViewModel 实例，SavedStateHandle 的读取不会重新走注册与反序列化。进程恢复应在 ViewModel 层测保存与恢复，或用支持进程重建的工具。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "点击按钮触发 viewModelScope 请求，测试里用 Thread.sleep 等待结果，CI 偶发失败。最可靠的替代组合是？",
      options: [
        "把 sleep 时间加长到 5 秒，覆盖最慢的网络",
        "给 ViewModel 注入 TestDispatcher，用 runTest 推进虚拟时间，并在 Compose 侧用 IdlingResource 或条件等待",
        "关闭 waitForIdle，改用固定次数的主线程轮询",
        "把请求改成在组合里直接发起，绕开 ViewModel 调度",
      ],
      answer: 1,
      explanation:
        "sleep 依赖真实时间且不可判定；测试调度器让延迟可控，IdlingResource 把异步完成纳入空闲判定，二者结合才能稳定。",
    },
  ],

  "compose-accessibility": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "系统字体放大到 200% 后，固定高度的按钮文字被裁切，读屏焦点顺序也开始混乱。最准确的机制解释是？",
      options: [
        "字体缩放改变文本测量结果，固定高度约束会裁切内容；语义节点的顺序跟随布局几何，裁切与重叠会让焦点顺序失真",
        "字体缩放只影响绘制，不影响测量，因此焦点顺序与布局无关",
        "TalkBack 会忽略被裁切的节点，所以顺序变化是预期行为",
        "contentDescription 缺失会导致字体无法缩放",
      ],
      answer: 0,
      explanation:
        "sp 随字体缩放变化，固定 dp 高度不再容纳内容；语义树按布局位置生成遍历顺序，布局被裁切或重叠时顺序自然混乱。应使用最小高度并做大字体回归。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "自绘的拖拽排序列表在 TalkBack 下只能读出条目，无法完成排序。除了补充描述，还必须提供什么？",
      options: [
        "在 Canvas 上设置 clickable，让读屏模拟拖拽",
        "把 traversalIndex 按视觉顺序重排即可",
        "为每个条目提供自定义无障碍动作或可点击的上移下移替代路径，并在操作后播报结果",
        "关闭该页面的无障碍支持，提示用户使用手势",
      ],
      answer: 2,
      explanation:
        "读屏用户无法执行连续拖拽，必须把操作暴露成语义动作或等价按钮；只改描述或顺序不能完成任务。",
    },
  ],

  "compose-adaptive": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "折叠屏从半折展开后，Activity 没有重建，页面仍停留在旧的单栏布局。最可能的原因是？",
      options: [
        "WindowSizeClass 只在 Activity 创建时计算一次，之后不会变化",
        "窗口尺寸与折叠姿态可以在不重建 Activity 的情况下变化，断点必须来自可观察的窗口信息而不是启动时的快照",
        "折叠屏展开一定会触发进程重启，页面状态本应丢失",
        "只有横竖屏切换才会改变断点",
      ],
      answer: 1,
      explanation:
        "分屏、自由窗口与折叠姿态都会改变可用窗口尺寸；把断点算一次并缓存会过期，应在根层读取可观察的窗口自适应信息并向下传。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "双栏布局下深链直接打开详情页，列表栏仍停在默认项，与详情内容不一致。最合理的修法是？",
      options: [
        "在详情 composable 里再 remember 一份选中项",
        "深链打开时强制退回单栏布局",
        "给两个窗格各建一个 NavController，分别维护选中项",
        "让详情路由参数成为选中项的唯一来源，列表从同一状态读取并高亮，窄屏与宽屏共用这一份状态",
      ],
      answer: 3,
      explanation:
        "List-Detail 的选择状态必须只有一个来源，才能跨断点与深链保持一致；窗格各自 remember 或各自建 NavController 都会分叉。",
    },
  ],

  "compose-remember-keys": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "用 movableContentOf 把一段包含输入框的表单从单栏移动到双栏的另一侧，输入内容没有丢失。原因是？",
      options: [
        "movableContentOf 把这段内容的 slot table 一起移动，remember 跟随内容而不是跟随位置",
        "movableContentOf 会把状态复制一份到新位置，旧位置继续保留",
        "输入框的状态保存在 ViewModel，与组合位置无关",
        "只要调用点在同一文件内，Composer 就会按函数名匹配 group",
      ],
      answer: 0,
      explanation:
        "普通 remember 绑定位置身份；movable content 把整段 group 与槽位搬到新位置，状态随内容走。它不是复制，也不会自动持久化。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "Pager 的某一页滚出预加载范围后被移出组合，页内用一个普通 remember 保存的自定义阅读位置随之丢失。要让位置在移出后仍能恢复，正确做法是？",
      options: [
        "增大 beyondBoundsPageCount 到足够大，让所有页永不离开组合",
        "把位置保存到 Activity 的静态字段，所有页面共享同一份",
        "用 rememberSaveable 保存位置，并在页面重新进入组合时恢复；它走 SavedStateRegistry，不依赖组合存活",
        "用 derivedStateOf 包住滚动位置即可跨组合保存",
      ],
      answer: 2,
      explanation:
        "beyondBoundsPageCount 只是扩大组合范围，不能保证任意距离；rememberSaveable 通过保存与恢复机制跨销毁存活，适合这类可序列化的小状态。",
    },
  ],

  "compose-derived-state": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "一个 derivedStateOf 的结果被两个 composable 读取。上游依赖每秒变化多次，但派生结果只在阈值跨越时改变。这段时间里谁会重组？",
      options: [
        "两个读取者每次都重组，因为依赖变化会直接通知它们",
        "两个读取者都不会重组，derivedStateOf 会替代它们更新界面",
        "只有第一个读取者重组，第二个读取缓存",
        "只有派生结果与上次不相等时，读取它的作用域才失效；依赖变化本身不会直接通知读取者",
      ],
      answer: 3,
      explanation:
        "派生 State 把上游依赖与下游读取者隔开，只有结果变化才向下发通知；这也是它适合高频输入、低频输出的原因。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "在 derivedStateOf 的 lambda 里读取系统时间并写日志，用于判断是否超时。为什么会出现重复日志与不稳定结果？",
      options: [
        "derivedStateOf 只求值一次，日志重复是因为日志库缓冲",
        "派生 lambda 在依赖变化后可能被多次求值，读取时机分散在组合与读取阶段；副作用应放到 effect 或 snapshotFlow 的协程里",
        "读取系统时间会让派生 State 变成可变状态",
        "只要包在 remember 里就只执行一次",
      ],
      answer: 1,
      explanation:
        "派生 State 只承诺结果去重，不承诺计算只执行一次，也不提供协程与生命周期能力；把副作用放在 lambda 里会产生重复调用与不可预测的时序。",
    },
  ],

  "compose-intrinsics": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "在 Row 的同一根轴上同时使用 weight(1f) 与 height(IntrinsicSize.Min)。最可能出现什么？",
      options: [
        "weight 会让 intrinsic 自动失效，布局正常",
        "IntrinsicSize 会把 weight 转换成固定 dp，行为等价",
        "两者互相依赖对方尚未确定的尺寸，容易形成循环约束，出现测量异常或布局抖动",
        "只要子项是 Text，weight 与 intrinsic 就不会冲突",
      ],
      answer: 2,
      explanation:
        "weight 依赖父层主轴尺寸，intrinsic 又在向子项询问自然尺寸；同轴混用会让依赖成环。等高需求可以用绘制分隔线或固定行高替代。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "设置页的分隔线在部分机型上比整行短一截，尤其在大字体或图片异步加载完成后出现。最可能的原因与修法是？",
      options: [
        "intrinsic 预测量与最终测量使用了不同输入，父层把预测量高度当成固定约束；应让两次测量共享同一份输入，或改用绘制方案",
        "分隔线的 fillMaxHeight 在 Row 中无效，应改成 matchParentSize",
        "IntrinsicSize.Min 在深色模式下会返回 0",
        "分隔线需要显式设置 minIntrinsicHeight 才会占满高度",
      ],
      answer: 0,
      explanation:
        "预测量发生在内容尚未定型时，字体换行或图片尺寸变化会让预测量与实测不一致，行高被预测量锁死。稳定做法是让 intrinsic 只读稳定输入，或用背景绘制避免协商。",
    },
  ],

  "compose-subcompose": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "用 SubcomposeLayout 实现可增删的标签行，slotId 直接使用列表下标。删除第一项后，后面所有标签的内容与动画状态都错位。原因是？",
      options: [
        "SubcomposeLayout 不支持动态数量，必须一次性组合全部标签",
        "slotId 是组合槽的身份，下标变化会让原槽位内容被丢弃并按新 id 重建；应使用稳定的数据 id",
        "删除操作会触发整棵 Composition 重建，与 slotId 无关",
        "slotId 只是缓存 key，变化只会影响性能，不会影响状态",
      ],
      answer: 1,
      explanation:
        "subcompose(slotId) 的 id 决定子组合的槽位身份；用下标等于让身份随位置漂移，删除插入都会把状态交给错误的标签。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "用 SubcomposeLayout 按可用宽度决定网格列数，拖动窗口改变宽度时出现测量抖动与掉帧。更稳妥的做法是？",
      options: [
        "把列数计算放进 derivedStateOf 就能消除测量期组合",
        "给 subcompose 的 slotId 加随机数，强制每次重建",
        "把网格放进 LazyVerticalGrid 后就不再有测量成本",
        "列数本来可由约束直接算出，用普通 Layout 加约束推导列宽，避免在测量阶段反复组合",
      ],
      answer: 3,
      explanation:
        "只有当尺寸必须由已测量内容决定时才值得在测量期组合；列数由宽度公式决定时，用普通测量即可，SubcomposeLayout 会把组合与测量纠缠在一起。",
    },
  ],

  "compose-navigation-typesafe": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "类型安全路由在编译期校验了调用点参数，但外部深链 URL 仍可能缺少必填参数或类型不匹配。会发生什么？",
      options: [
        "编译期就会报错，因为深链也会生成类型检查",
        "缺失参数会被自动填成空字符串，页面正常打开",
        "运行期解析失败或抛异常，类型安全只约束代码内调用，不校验外部 URL",
        "NavController 会忽略非法深链并停留在当前页，不产生日志",
      ],
      answer: 2,
      explanation:
        "route 类把代码内导航变成可编译的契约，但深链入口是运行期输入；必填参数缺失、类型不匹配要在解析层处理并给出兜底。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "用户连续两次点击同一商品，详情页被推入两层，返回要按两次，两个页面各自持有独立的 ViewModel。最直接的修法是？",
      options: [
        "导航时使用 launchSingleTop，或先 popUpTo 当前 destination 再导航，避免重复 entry",
        "把详情页 ViewModel 提升到 Activity 作用域，让两层共享",
        "把 route 参数改成可空，第二次点击就复用第一层",
        "给详情页设置独立的 taskAffinity",
      ],
      answer: 0,
      explanation:
        "每次 navigate 默认 push 新 entry，entry 不同则 ViewModel 不同；launchSingleTop 或 popUpTo 控制栈内唯一性，而不是改变作用域掩盖问题。",
    },
  ],

  "compose-hilt-scopes": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "从列表进入详情页，在详情页的两个不同 composable 里都调用 hiltViewModel 得到同一实例；返回列表后再次进入同一详情页，却是全新实例。原因是？",
      options: [
        "hiltViewModel 在同一进程内缓存实例，只有进程死亡才清除",
        "第一次的实例属于被 pop 的 NavBackStackEntry，entry 销毁时 ViewModel 被清除；重新导航创建了新 entry",
        "两次进入的 route 参数不同，导致 ViewModel 类型不同",
        "Compose 的 remember 在页面退出时清除了实例",
      ],
      answer: 1,
      explanation:
        "同一 owner 内多次调用返回同一实例；owner 是当前 destination 的 entry，pop 后 entry 与其 ViewModel 一起销毁，重新导航是新的 entry。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "页面在 setContent 里把 Activity 作为回调参数传给 ViewModel 并保存在字段中。旋转屏幕后内存里出现多个 Activity 实例无法回收。机制是？",
      options: [
        "ViewModel 在配置变更时被销毁重建，旧 Context 应该一起释放",
        "Hilt 会阻止向 ViewModel 注入任何 Context，因此不可能发生",
        "协程作用域会自动把 Activity 替换成 Application",
        "ViewModel 跨配置变更存活，而 Activity 实例会被替换；字段持有旧 Activity 会让它无法回收",
      ],
      answer: 3,
      explanation:
        "配置变更时 Activity 重建但 ViewModel 保留；把 Activity 或 View 存进 ViewModel 字段会让旧实例无法回收。应使用 Application Context 或把回调留在 View 层。",
    },
  ],

  "compose-viewmodel-state": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "页面退到后台十分钟再回到前台，之前用 StateFlow 承载的已保存提示又弹了一次；换成 Channel 后配置变更时提示却丢了。更合适的做法是？",
      options: [
        "用带确认与重放控制的事件队列，或给事件加已消费 id，既避免重订阅重放，也不因组合重建丢事件",
        "继续用 StateFlow，在 UI 层用 remember 标记已消费",
        "把提示写进 UiState 的布尔字段，由界面自行判断是否展示",
        "把所有一次性事件都改成页面级 Toast，绕过状态容器",
      ],
      answer: 0,
      explanation:
        "StateFlow 有当前值，重订阅会重放；Channel 是点对点消费，配置变更时可能没有收集者。事件需要显式的确认与重放策略，而不是靠 UI 层记忆。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "页面用 stateIn(WhileSubscribed(5000)) 暴露 UiState，旋转屏幕不会重新请求，但退到后台超过 5 秒再回来会重新请求，并把已展示的成功内容替换成加载态。最合理的修法是？",
      options: [
        "把 stopTimeout 改成 0，让上游永不停止",
        "把 stateIn 改成 shareIn，问题就会消失",
        "把缓存数据与加载状态分开：重新订阅时保留最后一次成功数据并只标记刷新，不要让上游重新发射加载态",
        "在 UI 层用 remember 缓存 UiState，阻止新值覆盖",
      ],
      answer: 2,
      explanation:
        "WhileSubscribed 的停止与重启是设计行为；闪烁来自重启时把未知状态当成空。区分首次加载与后台刷新，并保留旧数据，才能既省资源又不闪。",
    },
  ],

  "compose-modularization": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "多模块项目里，某个 feature 的 Compose 编译器插件版本与根工程不一致。该模块能编译，但运行到某个 composable 时崩溃或行为异常。最准确的解释是？",
      options: [
        "Compose 编译器插件只影响代码提示，运行期不会出问题",
        "只要 app 模块版本正确，feature 模块可以任意",
        "运行时崩溃一定来自 R8，与编译器插件无关",
        "插件版本与 Kotlin 版本绑定并生成运行期协议代码，版本不一致会产生不兼容的调用约定；应由约定插件统一",
      ],
      answer: 3,
      explanation:
        "Compose 编译器生成 Composer 调用与 group 结构，属于运行期协议；多模块必须统一 Kotlin 与插件版本，否则会出现难以定位的行为漂移。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "每个 feature 模块各自用 @InstallIn 提供单例并在自己的入口初始化 Hilt，最后应用里出现重复的数据库实例与分散的导航图。根本问题是？",
      options: [
        "Hilt 不支持多模块，必须合并成一个模块",
        "组件与作用域应由 app 聚合，feature 只提供装配模块与入口；各自建组件会破坏单例边界与导航图的唯一性",
        "只要给每个 feature 加 @Singleton 就能共享同一实例",
        "导航图分散是 Compose 的限制，与依赖注入无关",
      ],
      answer: 1,
      explanation:
        "Hilt 的组件树在 app 层聚合，feature 提供安装模块；各自初始化会得到不同的组件与实例。导航图同理应集中注册，feature 只暴露契约。",
    },
  ],

  "compose-screenshot-testing": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "用 Paparazzi 给一个包含 WebView 地图的页面做截图，基准图里地图区域始终空白；同一页面在真机上正常。最准确的处理是？",
      options: [
        "调高 Paparazzi 的渲染精度，它就能渲染真实 View",
        "给 WebView 加 testTag，Paparazzi 就会渲染其内容",
        "把地图换成静态图片后再用 Paparazzi 测，互操作区域改用设备端截图测试",
        "关闭硬件加速后 Paparazzi 可以渲染所有原生 View",
      ],
      answer: 2,
      explanation:
        "Paparazzi 在 JVM 上用 layoutlib 渲染，依赖真实运行环境的 WebView 等原生内容没有实现；应拆出纯 Compose 部分在 JVM 测，互操作区域交给设备端截图。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "只维护默认字体、浅色、LTR 的基准图，上线后大字体与 RTL 语言出现文本裁切和图标错位。要系统性堵住这类回归，应该？",
      options: [
        "建立字体缩放、深色模式、RTL 与关键断点的截图矩阵，并对高风险页面固定用例",
        "把像素阈值放宽，让轻微差异不再失败",
        "只保留语义测试，删除截图测试以减少维护",
        "每次发版前人工在真机上看一遍即可",
      ],
      answer: 0,
      explanation:
        "截图守的是布局与视觉回归，覆盖不到未采集的配置；矩阵能把这些维度变成可回归的用例，阈值只能吸收抗锯齿，不能替代覆盖。",
    },
  ],

  "compose-baseline-profiles": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "启动流程从多个 ContentProvider 初始化改成 App Startup 延迟加载后，冷启动反而变慢，而旧的 Baseline Profile 仍在包里。最可能的原因是？",
      options: [
        "Profile 文件会让 ART 编译所有方法，导致启动变慢",
        "Profile 覆盖的是采集时的调用路径，初始化顺序改变后热点方法与调用链也变了；应重新采集并验证",
        "App Startup 与 Baseline Profile 不能同时使用",
        "Profile 只在安装后第一次启动生效，与代码变化无关",
      ],
      answer: 1,
      explanation:
        "Profile 是对特定版本热点路径的编译提示，不是通用加速；结构调整后原路径可能不再命中，需要重新生成并做宏基准对比。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "应用升级到新版本后，第一次冷启动仍然慢，第二次明显变快；ProfileInstaller 日志显示 profile 已写入。最合理的解释是？",
      options: [
        "Baseline Profile 只在 debug 包生效",
        "第二次变快只是因为进程缓存，与 profile 无关",
        "ProfileInstaller 日志只能说明文件存在，不能说明设备支持",
        "安装或升级后的编译与 dexopt 由系统在后台调度，首次启动可能尚未完成；应等待编译状态稳定后再测量",
      ],
      answer: 3,
      explanation:
        "profile 需要 ART 在安装或后台编译时消化；升级后的首次启动可能仍走解释执行。测量要控制编译状态，比较 Partial 与 None，并区分首次与稳定态。",
    },
  ],

  "compose-gestures": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "列表项里实现横向滑动删除，同时外层是纵向 LazyColumn。手指斜向滑动时，横向手势与列表滚动经常一起触发。最合理的修法是？",
      options: [
        "在 pointerInput 里一收到 down 就 consume，确保横向手势优先",
        "把 LazyColumn 的 userScrollEnabled 设为 false",
        "用 awaitEachGesture 配合横向 touch slop 判定，只有横向位移先超过阈值才消费，否则放行给纵向滚动",
        "给列表项加 clickable，让点击先于滚动手势",
      ],
      answer: 2,
      explanation:
        "所有权要在方向判定后决定；过早 consume 会杀死父容器滚动。按 slop 的方向与嵌套滚动连接分配距离，才能两者共存。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "拖拽排序后把每一项的位置存在普通 remember 里，旋转屏幕后顺序回到初始状态。要让结果在配置变更后保留，应该？",
      options: [
        "把排序结果作为可序列化的 id 列表保存到 rememberSaveable 或 ViewModel，恢复时按 id 重排",
        "把拖动中的像素偏移存进 rememberSaveable，恢复后继续拖动",
        "用 derivedStateOf 包住位置，Compose 会自动持久化",
        "给列表加 key，remember 就会跨配置变更存活",
      ],
      answer: 0,
      explanation:
        "remember 不跨配置变更；rememberSaveable 与 ViewModel 才能保存可重建的状态。应保存数据顺序而不是瞬时像素偏移。",
    },
  ],

  "compose-window-insets": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "底部操作栏用固定 48dp 的 padding 适配导航栏。三键导航机型上刚好，手势导航机型上留白过多。正确做法是？",
      options: [
        "按屏幕高度动态计算 padding",
        "所有机型统一改成 24dp 折中",
        "把手势导航机型加入黑名单，强制使用三键导航",
        "读取 navigationBars 或 safeDrawing 的 insets 动态设置 padding，而不是写死 dp",
      ],
      answer: 3,
      explanation:
        "导航栏高度随手势与三键、机型变化，固定 dp 必然在某些设备上过多或过少；insets 是运行期可读的真实占用。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "多窗口拖动改变应用高度时，页面底部的 insets 没有更新，之前缓存的 padding 值已经过期。最可能的原因是？",
      options: [
        "WindowInsets 只在 Activity 创建时计算一次",
        "把 insets 读进普通变量或只算一次的常量，组合不会因窗口变化重新读取；应在组合中读取可观察的 insets 值",
        "多窗口模式下系统不会下发 insets",
        "只有重新创建 Activity 才能获得新的 insets",
      ],
      answer: 1,
      explanation:
        "窗口尺寸、键盘与折叠姿态都会动态改变 insets；在组合中读取 WindowInsets 会建立依赖，缓存到普通变量就切断了更新。",
    },
  ],
};
