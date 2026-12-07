// Native Atlas · Jetpack Compose 领域 · 第三组扩展
// 三个模块各补四章：Compose 核心、工程与跨端、质量与适配。
// 延续 jetpack.js 的写法：讲机制、讲失效、讲取舍、讲测量，不写 API 复述。
// 本文件只提供数据，不修改任何既有模块。

export const JETPACK_PLUS_TOPICS = [
  {
    id: "compose-remember-keys",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "remember 的键与身份：位置记忆的边界",
    subtitle: "remember 记住的是调用位置，不是变量名；key 换掉的是身份，不是参数。",
    minutes: 38,
    difficulty: 3,
    tags: ["remember", "slot-table", "rememberSaveable", "movableContentOf", "state-hoisting"],
    keyPoints: [
      "remember 的 key 是调用点的结构身份：源码位置加同级序号，重组按位置复用槽位，位置漂移就读到别处留下的值。",
      "remember(key) 表达的是 key 变即丢弃重建，而不是值变了才更新；传可变对象或每次新建的 lambda，缓存会永远失效。",
      "循环与条件分支里的 remember 必须用 key() 绑定数据身份，否则列表重排、分支切换会把状态串到另一个数据上。",
      "rememberSaveable 走 SavedStateRegistry，只解决进程重建，不解决跨页面共享；存的是可序列化快照，不是对象引用。",
      "rememberUpdatedState 用 State 桥接稳定引用与最新值，是长生命周期回调避免闭包捕获旧值的标准解法。",
    ],
    sections: [
      {
        type: "p",
        text: "remember 常被理解成「这个变量只初始化一次」，这句话只在调用位置永远不变时成立。Compose 运行期没有变量名，只有 SlotTable 里的 group 与槽位；remember 把值写进当前 group 的槽位，下次重组走到同一个 group 就取回它。所以它的真实语义是按位置记忆：位置的判定依据是源码位置哈希与同级调用序号，二者任一变化都算换了身份。这也解释了为什么把 remember 写进 if 分支、写进 for 循环、或把一段 UI 挪到另一个父节点下，状态会莫名其妙地丢失或被复用。不是状态系统出错，而是它忠实地按位置认人。换句话说，remember 不是变量级别的缓存，而是位置级别的缓存；把同一段代码复制到另一个分支，两份值不会共享，也不会相互覆盖。",
      },
      {
        type: "h",
        text: "位置身份：SlotTable 如何认人",
      },
      {
        type: "p",
        text: "编译器给每个 group 生成 key，由调用点的源码位置与同级序号共同决定；带 key() 时运行期参数参与比较。重组进入 group 时，Composer 用 key 在当前位置附近匹配，匹配上就复用槽位，匹配不上就丢弃整段 slot 并重建。remember 的计算发生在 group 内部，因此生命周期与 group 完全一致：group 被移除，槽位连同值一起消失；group 被复用，值原样返回，初始化 lambda 不会再执行。还要区分两件事：被跳过的 group 不执行函数体，但槽位仍然在，下次进入还是原值；被重建的 group 才会清空槽位。key() 只改变身份，不改变读取位置，因此它修不了读得太高导致的重组，那是状态提升要解决的问题。",
      },
      {
        type: "code",
        title: "循环里的 remember：位置复用与数据身份",
        language: "kotlin",
        code: `@Composable
fun TagRow(tags: List<Tag>) {
    // 错误：位置随迭代复用，身份没有跟着数据走
    tags.forEach { tag ->
        val selected = remember { mutableStateOf(false) }
        FilterChip(selected.value, { selected.value = it }, tag.label)
    }

    // 正确：key 显式绑定数据身份，重排与增删都不会串
    tags.forEach { tag ->
        key(tag.id) {
            val selected = remember { mutableStateOf(false) }
            FilterChip(selected.value, { selected.value = it }, tag.label)
        }
    }
}`,
      },
      {
        type: "p",
        text: "key() 与 remember(key) 经常被混为一谈，其实职责不同。key() 改变的是这段子树在 SlotTable 里的身份，作用范围覆盖它内部的 remember、effect 与节点；remember(key) 只影响这一个值，key 变化时丢弃旧值重新计算，其余槽位不动。LazyColumn 的 items(key = ...) 又是第三种：它是列表项的复用身份，决定滚动时哪个 item 的槽位被复用。三者共同点是拿什么当身份，区别在作用粒度。选错粒度会带来两种反向问题：用 key() 包住整块内容，任何参数变化都重建整棵子树；只用 remember 而不用 key()，列表重排后状态留在原位，数据却换了。还有一个边界：remember 与 rememberSaveable 混用时，恢复发生在首次组合之前，初始化 lambda 拿到的是恢复值而不是默认值，任何依赖默认值的判断都要放在恢复之后。",
      },
      {
        type: "table",
        headers: ["写法", "身份由谁决定", "何时丢弃", "典型用途"],
        rows: [
          ["remember { }", "调用点位置与同级序号", "group 被移除或重建", "纯 UI 的局部状态"],
          ["remember(key) { }", "调用点位置加显式 key", "key 不相等时", "按 id 缓存、按输入重算"],
          ["key(id) { }", "显式 key 覆盖整段子树", "id 变化时", "列表项、分支内容、动画身份"],
          ["items(key = ...)", "列表项自身的 key", "item 离屏且被回收", "Lazy 列表的滚动状态跟随"],
          ["rememberSaveable", "位置加 SavedStateRegistry", "进程死亡重建后仍恢复", "输入框、筛选条件"],
          ["rememberCoroutineScope", "组合作用域", "离开组合即取消", "事件回调中的一次性任务"],
          ["movableContentOf", "显式移动的组合", "内容真正离开树", "跨布局移动并保留状态"],
        ],
      },
      {
        type: "h",
        text: "key 的三种用途与误用",
      },
      {
        type: "p",
        text: "把可变对象当 key 是最常见的误用。remember(list) 里 list 是同一个 MutableList 实例、内容却变了，equals 与引用比较都成立，于是缓存永不刷新，界面停在旧数据上；反过来每次重组都新建 lambda 或 data class 当 key，equals 恒为 false，缓存每次都重建，remember 等于没写。判断标准是：key 应当是不可变的值类型或稳定 id，且它的变化精确对应这份缓存该失效了。另一个隐蔽点是 key 的求值时机：remember(a, b) 在组合期比较两个值，若 a 来自上游的派生计算，比较本身也可能触发额外的读取。想让一组内容在树中换位置时保持存活，正确工具是 movableContentOf，它移动的是整段组合而不是重建。把 key 当成刷新按钮同样不可取：手动改 key 强制重建，短期有效，长期会让状态归属无法推理，身份应当来自数据本身。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "保存的不是对象，是可重建的输入",
        text: "rememberSaveable 只接受 Bundle 能承载的类型，或你显式提供的 Saver。把大图、数据库实体、包含回调的 UiState 塞进去，轻则序列化失败，重则触发 TransactionTooLargeException。正确做法是保存 id 与最小参数，重建后重新加载。它也不跨页面共享：离开组合即清理，需要跨页面就用 ViewModel 或 SavedStateHandle。保存键默认由位置生成，同一页面出现两份相同组件时要显式传 key 区分，否则恢复会互相覆盖。",
      },
      {
        type: "h",
        text: "状态提升与保存边界",
      },
      {
        type: "p",
        text: "状态放哪里由谁需要读、活多久决定：只在一个 composable 内用且不需要恢复，remember 足够；需要跨配置变更存活，放 ViewModel；需要跨进程死亡恢复，放 rememberSaveable 或 SavedStateHandle。三者不是替代关系，而是不同寿命的容器。状态提升的本质是把写上移、把读留在叶子：父层持有 State，子层通过参数接收值、通过 lambda 上报事件，子层因此无状态、可预览、可测试。提升过头会让父层重组范围变大，提升不足则状态无法共享。折中办法是按最小共同祖先放置，并让读取尽量下沉到真正使用它的地方。保存边界还要考虑安全：SavedState 会跨进程写入系统 Bundle，令牌与密码不应交给它，重建时重新换取比直接保存更稳妥。",
      },
      {
        type: "list",
        items: [
          "for 循环里直接 remember，列表重排后勾选状态留在原下标",
          "把整个 UiState 当 remember 的 key，每次输入都丢弃并重建整块状态",
          "在 if 分支里 remember，切回分支时值已丢，被误判为状态不同步",
          "用 rememberSaveable 保存含 lambda 的对象，进程重建后反序列化崩溃",
          "以为 remember 能跨页面缓存，返回列表后详情页状态已清空",
          "把 remember 当单例用，多个页面各持一份，数据互不同步",
          "在 Lazy 列表的 item 里保存选中态，滚动回收后状态错位",
          "把它当成全局缓存放在 Activity 级，配置变更后整份丢失",
        ],
      },
    ],
    interview: [
      {
        q: "remember 与 rememberSaveable 的边界在哪里？什么场景必须用后者？",
        level: "高频",
        a: "remember 只活在一次组合的生命周期里：配置变更会重建 Activity，组合重新创建，值随之丢失。rememberSaveable 把值写进 SavedStateRegistry，进程被回收后也能恢复，因此输入框内容、筛选条件、滚动位置这类用户可感知的状态必须用它。判断依据是「进程死亡后丢掉它，用户会不会觉得东西没了」。反过来，能从服务端或数据库重新拉取的数据不该存进去，只存 id 与最小参数。rememberSaveable 还要求类型可被 Bundle 承载，复杂对象必须提供 Saver。",
      },
      {
        q: "为什么在 LazyColumn 的 item 里直接 remember 会串状态？",
        level: "高频",
        a: "Lazy 列表按位置复用组合槽位，滚动时离开屏幕的 item 被回收，新 item 复用的是同一个 group。remember 认位置不认数据，于是上一个 item 的值留在了槽位里。Compose 通过 items(key = { it.id }) 把数据身份交给列表，回收与复用按 key 匹配，状态才跟着数据走。若 key 不稳定（用了下标或每次新建的对象），列表会退化成按位置复用，问题依旧。另一条路是把状态提升到 ViewModel，按 id 索引，item 本身保持无状态。",
      },
      {
        q: "remember(key) 的 key 传了可变对象会发生什么？如何设计 key？",
        level: "进阶",
        a: "key 的比较用 equals，可变对象原地修改后 equals 往往仍成立，缓存不会刷新，UI 停在旧值上；反过来每次重组新建 key 实例，equals 恒为 false，缓存每次都重建。两种失效方向相反，症状却都是「remember 好像没生效」。key 应当是不可变值或稳定 id，且变化精确对应缓存该失效的时机。多个输入组合成 key 时接受任一变化即整体重建的语义，不要试图只失效其中一部分。用 List 当 key 时尤其危险：同一实例内容变化是最容易被忽略的泄漏点。",
      },
      {
        q: "rememberUpdatedState 与 remember 有什么区别？它为什么能拿到最新 lambda？",
        level: "进阶",
        a: "remember 保存的是一个固定引用，初始化后不再更新；rememberUpdatedState 保存的是一个 MutableState，每次重组都把新值写进去，读它时总能拿到最新值，而 State 对象的引用始终不变。长生命周期的 LaunchedEffect 只启动一次，闭包捕获的是启动那一刻的 lambda，父层后续传入的新 lambda 不会生效；把 lambda 放进 rememberUpdatedState 再在协程内部读取，就同时满足了「不重启协程」与「用最新回调」两个约束。它不解决线程问题，写入仍发生在组合线程。",
      },
      {
        q: "线上出现旋转屏幕后输入丢失，以及返回列表后筛选条件错乱，如何分别定位？",
        level: "系统",
        a: "输入丢失先看状态放在哪：remember 在配置变更时必然丢，改用 rememberSaveable 或提升到 ViewModel，并确认重建后恢复的是输入而不是整个页面对象。筛选条件错乱则更像身份问题：列表项用下标当 key、或状态存在 item 内部而没有跟随 id，重排与增删后状态错位。定位手段是打开 Layout Inspector 看重组范围，配合在 key 变化处打点，确认槽位是按位置还是按 id 复用。修完后补两条用例：旋转屏幕后断言输入仍在，列表倒序后断言勾选跟着数据走。",
      },
      {
        q: "团队如何约束 remember 的使用，避免状态身份类 bug 反复出现？",
        level: "系统",
        a: "把规则写进代码评审清单，而不是靠个人经验。三条硬约束：列表项状态必须由 items 的稳定 key 承载，item 内部不保存跨项语义的状态；可恢复的 UI 状态一律用 rememberSaveable 并提供 Saver，禁止把实体对象塞进 Bundle；长生命周期回调一律通过 rememberUpdatedState 读取，禁止直接捕获参数 lambda。再配合一组截图或行为测试覆盖旋转、重排、进程重建三个场景，把约束变成可执行的回归。最后用 lint 自定义规则拦截明显的可变 key，成本低且能挡住大多数重复问题。",
      },
    ],
    quiz: [
      {
        q: "remember 与 key(id) 的作用范围有什么差别？",
        options: [
          "key 改变整段子树的身份，remember(key) 只影响单个值",
          "remember 只能用在列表项里",
          "key 只影响绘制，不影响状态",
          "两者完全等价，只是写法不同",
        ],
        answer: 0,
        explanation:
          "key 覆盖它内部所有 remember、effect 与节点；remember(key) 只让这一个缓存失效，其余槽位保持不动。",
      },
      {
        q: "rememberSaveable 的值在什么时候被恢复？",
        options: [
          "由 ViewModel 转发恢复",
          "页面可见后由副作用写入",
          "首次组合之前，初始化 lambda 直接拿到恢复值",
          "用户首次交互时懒恢复",
        ],
        answer: 2,
        explanation:
          "SavedState 在组合开始前就已就绪，因此初始化 lambda 读到的是恢复值而不是默认值，依赖默认值的逻辑要放在其后。",
      },
      {
        q: "想让一段 UI 在父节点更换位置时保留 remember 与 effect，应该用？",
        options: [
          "rememberSaveable",
          "给这段 UI 加更多 key",
          "把状态提升到全局单例",
          "movableContentOf",
        ],
        answer: 3,
        explanation:
          "movableContentOf 移动的是整段组合，换位置不重建；提升到单例与加 key 都会改变语义而非保留身份。",
      },
    ],
  },

  {
    id: "compose-derived-state",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "derivedStateOf 与状态派生：把重组挡在门外",
    subtitle: "上游每帧都在变，下游只关心一个布尔值——派生状态就是这道闸门。",
    minutes: 40,
    difficulty: 3,
    tags: ["derivedStateOf", "snapshotFlow", "recomposition", "state-hoisting", "distinctUntilChanged"],
    keyPoints: [
      "derivedStateOf 返回派生 State：依赖变化会重新求值，但只有结果与上次不相等时才通知下游失效。",
      "它适合高频输入、低频输出的场景，例如滚动位置映射成是否显示回到顶部、输入映射成是否可提交。",
      "直接写 val x = state.value.foo 会让读取者随上游每次变化失效；派生 State 把依赖追踪推迟到读取时。",
      "不要在 derivedStateOf 里做重活或读非 State 源：它可能被多次求值，也不具备协程与生命周期能力。",
      "snapshotFlow 方向相反：它把状态变化推成冷流，适合在协程侧做防抖、聚合与副作用。",
    ],
    sections: [
      {
        type: "p",
        text: "状态派生看起来只是少写几行代码，实际决定的是失效范围。Compose 的失效传播按读取关系走：谁读了 State，谁就在它变化时被标脏。如果父层读了滚动位置再算出布尔值传给子层，父层每次都失效，子层即使只关心布尔值也会被拖着重组。derivedStateOf 把计算包进一个新的 State，下游读的是这个派生 State，只有派生结果变化时才失效。它没有减少计算本身，减少的是无效的重组。理解这一点，就不会把它当成性能银弹到处套。判断它有没有价值只看一件事：下游是否真的少失效了；如果读取位置本来就在叶子，包一层派生只是多了一次间接。",
      },
      {
        type: "h",
        text: "derivedStateOf 到底缓存了什么",
      },
      {
        type: "p",
        text: "创建时它记录一个计算 lambda，第一次被读取时执行，并把读取过程中访问到的 State 登记为依赖。依赖变化会把派生 State 标记为待重算，但不会立刻执行；真正求值发生在下一次读取，也就是读取者重组的时候。求值后与上次结果做 equals 比较，相等就不向下游发失效通知。因此它缓存的是结果与依赖关系，不是中间对象；lambda 里创建新集合每次都会产生不相等的结果，等于绕过闸门。用 remember 包住派生对象也必不可少，否则每次重组都新建一个派生 State，依赖记录与缓存全部作废。写入发生在读取时所在的快照里，因此同一快照内多次读取只求值一次，跨快照才会重新比较。",
      },
      {
        type: "code",
        title: "把高频滚动位置收敛成一个布尔值",
        language: "kotlin",
        code: `@Composable
fun ResultScreen(listState: LazyListState, onJumpTop: () -> Unit) {
    // 依赖 firstVisibleItemIndex，但只在跨过阈值时通知一次
    val showJump by remember(listState) {
        derivedStateOf { listState.firstVisibleItemIndex > 8 }
    }

    Box {
        LazyColumn(state = listState) { items(200) { Text("row " + it) } }
        AnimatedVisibility(visible = showJump) {
            SmallFloatingActionButton(onClick = onJumpTop) {
                Icon(Icons.Default.ArrowUpward, contentDescription = "回到顶部")
            }
        }
    }
}`,
      },
      {
        type: "p",
        text: "这段代码里，滚动每帧都会改 firstVisibleItemIndex，但只有当它越过 8 的那一帧，showJump 才从不等于变成等于，AnimatedVisibility 才重组。若把条件直接写在 Box 的内容里，整个 ResultScreen 会随滚动每帧重组，LazyColumn 的参数被重新求值，列表项也要重新比较。差别不在计算量，而在失效面。注意 remember(listState) 的 key：列表状态换了实例就该重建派生对象，否则会继续观察旧列表。也不要为了省一次重组把派生逻辑塞进 graphicsLayer，那只适用于纯视觉属性。举个对照：表单的 canSubmit 由三个字段派生，只有布尔翻转时按钮才重组；把条件写进按钮外层，则每个字符都会让整个表单重新求值。",
      },
      {
        type: "table",
        headers: ["手段", "失效粒度", "适合的输入", "代价"],
        rows: [
          ["derivedStateOf", "结果变化时才通知", "高频 State，低频结果", "多一层 State 与依赖记录"],
          ["组合内直接推导", "随读取的 State 每次失效", "低频、廉价计算", "父层重组范围大"],
          ["snapshotFlow", "由收集方决定", "需要防抖、聚合、异步", "多一个协程与生命周期"],
          ["collectAsStateWithLifecycle", "每次上游发射", "Flow 型数据源", "生命周期感知，但不去重"],
          ["StateFlow.map + stateIn", "由下游流决定", "业务层派生", "需要作用域与初始值"],
          ["produceState", "由生产者写入", "把异步源转成 State", "要管协程与取消"],
          ["remember 加条件判断", "随读取的 State 每次失效", "一次性开关", "完全不具去重能力"],
        ],
      },
      {
        type: "h",
        text: "该用与不该用的场景",
      },
      {
        type: "p",
        text: "适用的判据只有两条：上游变化频率明显高于下游需要的频率，且计算足够廉价。滚动位置判断是否显示悬浮按钮、输入框内容判断按钮是否可用、多选集合判断全选状态，都符合。不适用的场景同样明确：一次性转换（把 DTO 映射成 UI 模型）应该在 ViewModel 里做一次，而不是每次读取都重算；依赖数据库或网络的结果不属于 State 派生，应该走 Flow；lambda 里读写其他可变对象会破坏依赖追踪，因为普通字段的变化不会通知快照系统。更隐蔽的是在派生里调用 remember 或创建集合，前者不允许，后者让 equals 永远不成立。还要注意首帧：派生没有显式初始值，首次读取会同步执行一次 lambda，冷启动路径上要避免把昂贵计算放在这里。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "派生不是节流，也不保证只算一次",
        text: "derivedStateOf 可能在一次帧内被多个读取者各求值一次，也可能因结果不相等而连续通知。它不是防抖工具，真正的节流要在流上用 debounce 或 conflate。反过来，若把耗时计算放进去，重组次数下降但单帧成本上升，掉帧反而更隐蔽。正确姿势是让 lambda 只做常数级判断。衡量标准也很朴素：去掉这层派生后，重组次数是否明显上升；没有上升，说明读取位置本来就足够低。",
      },
      {
        type: "h",
        text: "与 ViewModel 的分工",
      },
      {
        type: "p",
        text: "分界线是数据来源。完全由 UI 状态推导、且只在当前组合内有意义的值，放 derivedStateOf；需要跨页面、需要测试、或依赖仓库数据的值，放 ViewModel 并用 StateFlow 派生。ViewModel 侧用 map 加 stateIn 配合 WhileSubscribed，既能去重也能控制上游订阅；UI 侧用 collectAsStateWithLifecycle 消费，退到后台自动停收。两边都做一次去重并不浪费：流层去重减少跨线程投递，组合层去重减少重组。需要警惕的是重复派生同一份数据，导致两处结果不一致，排查时无从对齐。UI 侧的派生对象应当 remember 到具体输入实例上，输入换了就重建；ViewModel 侧的 stateIn 要给出合理的 SharingStarted，避免页面不可见时仍持有上游。",
      },
      {
        type: "list",
        items: [
          "在 derivedStateOf 里创建 List 或 Map，结果每次都不相等，下游照旧每帧失效",
          "忘记 remember 包一层，每次重组新建派生对象，依赖记录全部丢失",
          "把网络请求或数据库查询塞进派生 lambda，读取时阻塞主线程",
          "派生里读普通可变字段而不是 State，字段变化不会触发重算",
          "在 ViewModel 与 UI 各派生一份相同数据，两处结果不一致难以定位",
          "用 derivedStateOf 包一个恒定返回新对象的表达式，等于没有闸门",
          "在派生里再读另一个派生，链条过长时一次变化被多次求值",
          "把派生结果再包一层 collectAsState，多了一次无谓的跨层投递",
        ],
      },
    ],
    interview: [
      {
        q: "derivedStateOf 和直接在组合里计算有什么区别？为什么前者能减少重组？",
        level: "高频",
        a: "直接计算发生在读取者自己的组合作用域里，上游 State 每次变化都会让该作用域失效，哪怕算出来的值没变。derivedStateOf 把计算放进一个独立的 State，依赖变化只把它标记为待重算，等下游读取时再算，并用 equals 与上次结果比较，相等就不发失效通知。于是下游只在结果真正变化时重组。它减少的是无效失效，不是计算次数；如果 lambda 里每次都创建新集合，比较永远不相等，收益立刻消失。",
      },
      {
        q: "什么场景不该用 derivedStateOf？举两个反例。",
        level: "高频",
        a: "第一类是一次性映射：把网络 DTO 转成 UI 模型应该在上游做一次，放进派生会导致每次读取都重算，且结果对象若每次新建则毫无去重效果。第二类是耗时或阻塞操作：派生 lambda 在组合线程上执行，读数据库、解析大 JSON 会直接卡帧，而且可能被多个读取者重复触发。第三类是依赖非 State 源，比如普通可变字段或全局单例，变化不会通知快照系统，派生永远不会重算。判断标准是：输入是否为 State、计算是否廉价、结果是否会被多次读取。",
      },
      {
        q: "snapshotFlow 与 derivedStateOf 各自解决什么问题？如何配合？",
        level: "进阶",
        a: "derivedStateOf 是拉模型：下游读取时求值，适合同步的 UI 派生。snapshotFlow 是推模型：收集开始时订阅快照读取，把变化作为流发射，适合在协程侧做防抖、合并、写盘或上报。常见配合是先用 snapshotFlow 观察某个 State 的变化，再 distinctUntilChanged 与 debounce，最后在 LaunchedEffect 里收集并执行副作用。要注意 snapshotFlow 只在收集期间观察，且发射的是值而不是变更事件；取消收集即退订，不会泄漏。",
      },
      {
        q: "为什么在 derivedStateOf 里创建集合是常见错误？",
        level: "进阶",
        a: "派生 State 用 equals 判断结果是否变化，ArrayList 的 equals 是按内容比较，看似没问题，但若每次返回新实例且内容相同，equals 成立，还是能去重；真正的问题在于内容会变的集合与可变对象：返回同一个 MutableList 实例并原地修改，equals 与引用都相等，派生永远认为没变，下游不更新。另一种情况是 lambda 每次都构造新对象但字段含 lambda 或数组，equals 退化为引用比较，导致每帧都通知。稳妥做法是返回不可变的值类型，或者返回布尔、数字、字符串这类天然可比较的结果。",
      },
      {
        q: "一个页面滚动时整体卡顿，怀疑是状态读取位置不当，如何系统排查？",
        level: "系统",
        a: "先用 Perfetto 看滚动区间的帧，确认是应用提交晚还是合成晚；若是提交晚，开 composition tracing 观察每帧重组的作用域数量，数量随滚动线性增长基本可以断定读取发生在过高层级。再用 Layout Inspector 的重组计数定位具体子树，检查滚动位置是否被父层读取后作为参数下传。修复方向是把读取下沉到叶子，或用 derivedStateOf 收敛成低频结果，或把纯视觉属性改为 graphicsLayer 的延迟读取。修完用同一段滚动脚本复测 P90 帧时长与重组次数，并在 CI 加一条宏基准防止回退。",
      },
      {
        q: "如何在架构上划分「UI 派生」与「业务派生」，避免两处重复计算？",
        level: "系统",
        a: "按数据来源与生命周期划线：只依赖当前组合内 State、且离开页面即无意义的值属于 UI 派生，放在 composable 里用 derivedStateOf；依赖仓库、数据库、跨页面共享的值属于业务派生，放在 ViewModel 里用 Flow 算子，并以 stateIn 暴露。两边都只保留唯一事实来源，UI 不重新计算业务字段，ViewModel 不感知具体控件。接口上让 ViewModel 暴露不可变 UiState，UI 只做展示映射与局部交互派生。团队层面用评审规则约束：出现第二处相同派生即视为设计问题，合并到上游。",
      },
    ],
    quiz: [
      {
        q: "derivedStateOf 与 remember 的关系是？",
        options: [
          "remember 会自动把普通值变成派生状态",
          "派生状态不能放进 remember",
          "必须用 remember 包住派生对象，否则每次重组都会重建依赖记录",
          "两者功能等价，可以互相替代",
        ],
        answer: 2,
        explanation:
          "派生对象本身也需要身份，没被 remember 就会在每次重组时重建，依赖追踪与缓存全部失效。",
      },
      {
        q: "把 derivedStateOf 放进 ViewModel 合适吗？",
        options: [
          "合适，只要传入 viewModelScope",
          "不合适，因为它是线程不安全的",
          "合适，可以替代 stateIn",
          "不合适，它依赖快照读取，应留在组合内",
        ],
        answer: 3,
        explanation:
          "derivedStateOf 观察的是 Compose 快照读写，属于 UI 层工具；ViewModel 侧应使用 Flow 算子加 stateIn。",
      },
      {
        q: "派生结果与上次相等时，下游读取者会怎样？",
        options: [
          "不会失效",
          "仍然重组一次",
          "抛出异常",
          "派生对象被销毁",
        ],
        answer: 0,
        explanation:
          "相等就不发失效通知，这正是它能挡住高频上游的原因；若结果每次都新建且不相等，这条闸门就失效了。",
      },
    ],
  },

  {
    id: "compose-intrinsics",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "Intrinsics 测量：分隔线为什么要多测一遍",
    subtitle: "在还不知道兄弟节点多高之前，先问一句「你自然状态下想要多高」。",
    minutes: 39,
    difficulty: 3,
    tags: ["intrinsics", "measure", "layout", "custom-layout", "divider"],
    keyPoints: [
      "Intrinsics 是在给定宽度、但高度未定时询问子项自然尺寸的预测量，用来让兄弟节点互相对齐。",
      "Modifier.height(IntrinsicSize.Min) 会触发子树的 minIntrinsicHeight 查询，代价是一次额外的测量遍历。",
      "Intrinsic 查询沿 Modifier 链递归向下，自定义 Layout 必须实现 min/maxIntrinsic，否则返回 0 导致布局塌陷。",
      "LazyList 与 SubcomposeLayout 不支持 intrinsics，在可滚动容器里请求通常得到 0 或直接抛异常。",
      "能用固定尺寸、weight 或 matchParentSize 解决的，不要用 intrinsics；它只在必须知道内容自然尺寸时才合理。",
    ],
    sections: [
      {
        type: "p",
        text: "布局的常规流程是父层给约束、子层在约束内挑尺寸、父层再摆放。可有些需求天然要求「先知道别人的尺寸」：一行左侧是标题、右侧是内容，中间一条竖线要跟整行一样高。此时父层还不知道行高，因为行高取决于两个文本的自然高度。Intrinsics 就是为此存在的预测量通道：父层先问子项「如果宽度是这些，你最小需要多高」，拿到数字后再做真正的测量。它不产生布局结果，只提供决策依据。理解这一点，就能明白为什么它贵、为什么有些容器不支持。这也决定了它的定位：intrinsic 是布局协商的补丁，不是常规测量的一部分；用得越多，说明布局契约设计得越含糊。",
      },
      {
        type: "h",
        text: "intrinsic 是谁在问，问到了什么",
      },
      {
        type: "p",
        text: "IntrinsicSize.Min 与 IntrinsicSize.Max 分别对应「最紧凑」与「最宽松」两种假设。Row 测量时发现某个子项用 fillMaxHeight 却没有确定高度，就会以自身可用宽度向所有子项请求 minIntrinsicHeight，取最大值作为行高，再把这个高度作为固定约束重新测量。查询会穿过 Modifier 链：padding 会加上内边距，weight 会参与分配，Text 会根据字体与换行计算。整个过程是递归的，嵌套越深，查询成本越高，某些组合下会接近指数级。查询方向与测量方向一致，父层问子层、子层再问自己的子层，因此 intrinsic 实现必须是无副作用的纯计算；任何一次读取 State 都可能让两次遍历得到不同答案，表现为布局跳动。IntrinsicSize.Max 用于至少要容纳内容，Min 用于尽量紧凑。",
      },
      {
        type: "code",
        title: "标准写法与自定义 Layout 的 intrinsic 实现",
        language: "kotlin",
        code: `@Composable
fun KeyValueRow(key: String, value: String) {
    Row(Modifier.height(IntrinsicSize.Min)) {
        Text(key, Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
        VerticalDivider(Modifier.fillMaxHeight())
        Text(value, Modifier.weight(1f).padding(12.dp))
    }
}

class DividerRow : Layout {
    override fun MeasureScope.measure(
        measurables: List<Measurable>,
        constraints: Constraints,
    ): MeasureResult {
        val placeables = measurables.map { it.measure(constraints) }
        val height = placeables.maxOf { it.height }
        return layout(constraints.maxWidth, height) {
            var x = 0
            placeables.forEach { placeable ->
                placeable.placeRelative(x, 0)
                x += placeable.width
            }
        }
    }

    override fun IntrinsicMeasureScope.minIntrinsicHeight(
        measurables: List<IntrinsicMeasurable>,
        width: Int,
    ): Int = measurables.maxOf { it.minIntrinsicHeight(width) }
}`,
      },
      {
        type: "p",
        text: "自定义 Layout 若不覆写 minIntrinsicHeight 与 minIntrinsicWidth，基类返回 0，外层一旦用 IntrinsicSize 包住就会得到高度 0，表现为整块内容消失。这不是崩溃，所以更难查。实现要点是：把查询按同样的方向转发给子 measurable，并加上自己引入的装饰尺寸；不要在这里做真正的测量或读取会变化的 State。DividerRow 这类容器还要注意 maxIntrinsicHeight 的语义是「在给定宽度下最多需要多高」，通常与 min 相同，但对可换行文本会不同。同时不要忘记覆写 minIntrinsicWidth 与 maxIntrinsicWidth，否则横向协商时同样拿到 0；测试时用一个固定宽度的父容器包住自定义布局并断言高度非 0，能挡住大部分遗漏。",
      },
      {
        type: "table",
        headers: ["写法", "是否触发 intrinsic", "适合场景", "风险"],
        rows: [
          ["height(IntrinsicSize.Min)", "是，递归查询子树", "兄弟节点需要等高", "深层嵌套时测量成本陡增"],
          ["fillMaxHeight()", "否，直接用父约束", "父层高度已确定", "父层未定时退化为 0"],
          ["weight(1f)", "否", "Row/Column 内分配剩余空间", "与 intrinsic 混用易循环"],
          ["matchParentSize()", "否", "Box 内与父同尺寸", "只在 BoxScope 有效"],
          ["自定义 intrinsic 覆写", "是，由你决定精度", "自定义容器", "实现错误导致塌陷"],
          ["baseline 对齐", "否", "文本基线对齐", "与 intrinsic 无关"],
          ["自定义 Layout 未覆写", "是，但返回 0", "无", "布局整体塌陷"],
        ],
      },
      {
        type: "h",
        text: "成本、缓存与失效方式",
      },
      {
        type: "p",
        text: "Intrinsic 查询与真正的测量是两条路径，同一次布局里可能被多次调用，Compose 只在测量作用域内做有限缓存，跨帧不复用。文本的 intrinsic 计算涉及字体度量与换行，代价不低；图片在未解码时返回 0 或占位尺寸。更麻烦的是语义漂移：父层用 intrinsic 得到高度后，会把它当作确定高度重新约束子项，若子项内容在两次测量之间变化（例如异步加载完成），最终尺寸与预测量不一致，表现为分隔线短一截或文本被裁。稳定性来自「预测量与实测使用同一份输入」，不要在 intrinsic 实现里读取会变化的状态。缓存只在一次测量作用域内有效；动画驱动的尺寸变化会让每帧重新协商，这就是动画期间 intrinsic 布局抖动的来源。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "可滚动容器里请求 intrinsic 得不到答案",
        text: "LazyColumn 的子项数量与尺寸在测量前未知，因此它不实现 intrinsic 查询。给 LazyColumn 套 height(IntrinsicSize.Min) 通常会得到 0 高度，或在嵌套场景直接抛异常。SubcomposeLayout 同理：它的子内容要等测量阶段才组合，无法提前回答自然尺寸。需要等高布局时，把 intrinsic 限制在有限内容的容器内。确实要在可滚动内容里做等高，只能把关系限制在单个 item 内部，或直接改成固定高度；容器越惰性，越无法预知尺寸。",
      },
      {
        type: "h",
        text: "替代方案与取舍",
      },
      {
        type: "p",
        text: "大多数 intrinsic 需求都有更便宜的解法。固定行高最直接，代价是内容换行时被裁；让分隔线用背景绘制而不是占位，可以避免为它做高度协商；weight 与 matchParentSize 在已知父尺寸时不需要预测量；文本等高可以用 maxLines 与固定 lineHeight 约束。真正非它不可的场景是「内容自然高度必须参与兄弟对齐」且内容规模有限，例如设置项列表、标签流式布局、表格行。判断标准是：去掉 intrinsic 后是否只能靠硬编码尺寸，若是，它才是合理选择。还有一种绕开协商的做法：把等高需求交给绘制，用背景画一条竖线而不是新增节点，既不需要协商，也没有测量往返；代价是它不参与点击与语义，只适合纯装饰。",
      },
      {
        type: "list",
        items: [
          "给 LazyColumn 套 IntrinsicSize，得到 0 高度或异常",
          "自定义 Layout 忘记覆写 intrinsic，包在 IntrinsicSize 里整块消失",
          "在 intrinsic 实现里读取动画值，预测量与实测不一致导致抖动",
          "多层嵌套 intrinsic 容器，测量次数呈指数增长",
          "用 intrinsic 实现固定行高，文本放大后内容被裁切",
          "把 weight 与 IntrinsicSize 混用在同一条轴上，出现循环约束警告",
          "在 intrinsic 里做字符串格式化，测量期间产生大量临时对象",
          "用 IntrinsicSize.Max 包住可换行文本，宽度不足时高度暴涨",
          "把它当成自适应高度的通用方案，滚动列表里逐项协商",
        ],
      },
    ],
    interview: [
      {
        q: "Intrinsic 测量解决什么问题？为什么普通测量流程不够用？",
        level: "高频",
        a: "普通流程是自顶向下给约束、自底向上报尺寸，父层在测量子项之前不知道子项会多大。当兄弟节点需要互相对齐（例如竖线要与整行等高），父层必须先知道「内容自然状态下多高」才能决定约束。Intrinsic 查询提供了这个预测量：给定宽度，子项报出最小或最大需要的高度。它不产生实际布局，只用于让父层构造更准确的约束。代价是额外遍历，所以只在必须时使用。",
      },
      {
        q: "为什么 LazyColumn 里不能用 IntrinsicSize，正确做法是什么？",
        level: "高频",
        a: "Lazy 容器的子项是惰性组合与测量的，数量与尺寸在测量前不可知，无法回答「自然高度是多少」，因此不支持 intrinsic 查询。给它套 IntrinsicSize 通常得到 0 高度或异常。正确做法是给 item 设定明确高度或用 fillParentMaxHeight 之类的 Lazy 专属修饰符，把等高需求下沉到 item 内部；如果确实需要按内容决定整列高度，说明它不该是 Lazy 容器，应换成普通 Column 并接受全量测量。",
      },
      {
        q: "自定义 Layout 不实现 intrinsic 会发生什么？如何正确实现？",
        level: "进阶",
        a: "基类的默认实现返回 0，外层使用 IntrinsicSize 时会认为该容器自然尺寸为零，最终高度塌陷，内容整体不可见，而且不会抛异常。实现时在 IntrinsicMeasureScope 里把查询转发给子 IntrinsicMeasurable，按与测量一致的规则合并（通常取最大值再加自身装饰），并且只做尺寸计算，不触发组合、不读会变化的 State。min 与 max 的语义不同：min 是最紧凑，max 是最宽松，对可换行文本二者会不一致，需要分别实现。",
      },
      {
        q: "Intrinsic 查询为什么会贵？什么情况下会指数级放大？",
        level: "进阶",
        a: "每次查询都要沿 Modifier 链递归到叶子，文本还要做字体度量与换行计算，而真正的测量随后还会再来一遍，等于一个子树被遍历两次以上。若容器层层嵌套且每层都用 IntrinsicSize，父层查询会触发子层查询，子层再触发下一层，调用次数随深度相乘，接近指数。再加上每帧重复，滚动时很容易掉帧。缓解手段是限制 intrinsic 的层级、缓存可缓存的结果、或改用固定尺寸与绘制替代。",
      },
      {
        q: "线上出现「设置页分隔线在部分机型上短一截」，如何定位到 intrinsic？",
        level: "系统",
        a: "先确认现象是否与字体缩放、语言换行相关：这类差异通常来自预测量与实测使用了不同输入。用 Layout Inspector 检查该行的测量约束，看父层是否用 IntrinsicSize 得出高度后又以固定高度约束子项，而文本在第二次测量时换行更多。再检查自定义 Layout 是否覆写了 maxIntrinsicHeight，是否在 intrinsic 实现里读了动画或异步状态。修复方向是让预测量与实测共享同一份输入，或改用不依赖预测量的绘制方案。最后补一条大字体、长文案的截图用例。",
      },
      {
        q: "在性能敏感的列表里，如何系统性避免 intrinsic 带来的测量开销？",
        level: "系统",
        a: "先量化：用 Perfetto 的 layout 区间统计每帧测量耗时，对比去掉 IntrinsicSize 前后的差异，确认它确实是瓶颈。结构上把 intrinsic 限制在内容有限的容器，列表项内部避免再用；能用固定行高、maxLines、lineHeight 约束的，优先用约束代替协商。设计上把「等高」需求前移到设计规范，减少运行期协商。最后加一条宏基准覆盖滚动场景，防止后续有人为了对齐方便重新引入 intrinsic。",
      },
    ],
    quiz: [
      {
        q: "为什么 intrinsic 会让滚动列表掉帧？",
        options: [
          "它会触发额外的重组",
          "每帧递归测量子树，成本随嵌套深度放大",
          "它会禁用 strong skipping",
          "它强制使用软件渲染",
        ],
        answer: 1,
        explanation:
          "intrinsic 是测量遍历，不是重组；嵌套越深调用次数越多，滚动时每帧重复，很容易吃掉帧预算。",
      },
      {
        q: "Row 中同时使用 weight 与 IntrinsicSize，可能出现什么？",
        options: [
          "weight 自动失效",
          "IntrinsicSize 被静默忽略",
          "两者互不影响",
          "约束循环，测量异常或布局抖动",
        ],
        answer: 3,
        explanation:
          "weight 依赖父层已确定的主轴尺寸，intrinsic 又在向子项询问尺寸，两者互相依赖时容易形成循环或抖动。",
      },
      {
        q: "自定义 Layout 实现 intrinsic 时，最需要避免的是？",
        options: [
          "按测量方向传递约束",
          "转发查询给子 measurable",
          "在实现里读取会变化的 State",
          "同时实现 min 与 max",
        ],
        answer: 2,
        explanation:
          "intrinsic 必须是纯计算；读 State 会让预测量与实测得到不同答案，表现为布局跳动。",
      },
    ],
  },

  {
    id: "compose-subcompose",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "SubcomposeLayout：把组合推迟到测量阶段",
    subtitle: "内容放几个、放多大，取决于量出来的结果——这类布局只能先测量再组合。",
    minutes: 41,
    difficulty: 3,
    tags: ["SubcomposeLayout", "subcompose", "custom-layout", "slot-id", "measure"],
    keyPoints: [
      "subcompose(slotId) 把子内容的组合推迟到测量阶段，因此可以先用父级约束决定组合哪些内容、组合多少。",
      "slotId 是独立的组合槽：id 不稳定会让旧内容被丢弃、状态重建，动态增加数量还会残留无效槽位。",
      "BoxWithConstraints、LazyList 与 TabRow 都建立在它之上，这也是它们无法支持 intrinsic 与无界测量的根因。",
      "测量期组合打破了组合、测量、绘制三阶段的假设，成本高且容易读到不一致状态，不能当成常规手段。",
      "只有当布局尺寸必须由已测量的内容决定时才值得用；能用普通 Layout 加约束推导的都不要用。",
    ],
    sections: [
      {
        type: "p",
        text: "普通 Layout 在测量时只能操作已经存在的 measurable，因为组合早在测量之前就结束了。可有些容器必须先知道子项多大，才能决定放几个：流式标签要按每个标签的宽度换行，列表详情要按可用宽度决定是否分栏。而子项宽度又依赖父容器给的约束，这就形成了一个循环：不知道宽度就无法组合，不组合就量不出宽度。SubcomposeLayout 用「把组合挪进测量」打破这个循环，先测量、再组合、再测量子项。它不是一个更灵活的 Layout，而是一个把两个阶段交织起来的工具，代价也随之而来。换个角度说，它把组合变成了可被布局调用的操作：测量不再只是对既有节点做被动计算，而是一次会创造节点的主动行为。这种反转正是它强大与危险并存的原因，用之前先确认没有更简单的表达。",
      },
      {
        type: "h",
        text: "为什么需要测量期组合",
      },
      {
        type: "p",
        text: "在普通布局里，父层拿到的 measurables 已经在组合阶段确定，数量与内容都不可更改。SubcomposeLayout 允许在 measure 里调用 subcompose(slotId) 现场组合一段内容，于是「先根据宽度判断要不要分栏，再组合右侧面板」成为可能。关键约束是组合必须发生在测量作用域内，且不能跨越到绘制；一旦在测量里写状态，测量与写入互相触发，就会出现反复测量甚至栈溢出。理解它的定位很重要：这是为少数必须依赖测量结果的布局准备的后门，不是自定义布局的默认选项。还有一个容易被忽略的约束：subcompose 只能出现在测量作用域里，绘制阶段调用会直接抛异常，因此不能在 drawBehind 里临时补内容。被推迟的内容仍然遵循组合规则，读取 State 会登记依赖，依赖变化会让该 slot 在下一次测量时重新组合。",
      },
      {
        type: "code",
        title: "按可用宽度决定是否组合右侧面板",
        language: "kotlin",
        code: `@Composable
fun ListDetailPane(
    list: @Composable () -> Unit,
    detail: (@Composable () -> Unit)?,
    modifier: Modifier = Modifier,
) {
    SubcomposeLayout(
        state = remember { SubcomposeLayoutState() },
        modifier = modifier,
    ) { constraints ->
        val wide = constraints.maxWidth >= 600.dp.roundToPx()
        val listPlaceable = subcompose(SlotId("list"), list)
            .first().measure(constraints.copy(minWidth = 0))

        if (!wide || detail == null) {
            return@SubcomposeLayout layout(listPlaceable.width, listPlaceable.height) {
                listPlaceable.placeRelative(0, 0)
            }
        }

        val detailPlaceable = subcompose(SlotId("detail"), detail)
            .first().measure(constraints.copy(minWidth = 0))
        val height = maxOf(listPlaceable.height, detailPlaceable.height)
        layout(constraints.maxWidth, height) {
            listPlaceable.placeRelative(0, 0)
            detailPlaceable.placeRelative(listPlaceable.width, 0)
        }
    }
}`,
      },
      {
        type: "p",
        text: "这段代码展示了它的真实价值：窄屏只组合列表，宽屏才组合详情，被省掉的那部分不只是不显示，而是根本没有进入组合，它的 remember、effect 与数据订阅都不存在。如果换成普通 Row 加 if 判断，判断依据只能来自外部传入的配置，而不是测量结果。注意 subcompose 的返回值是 Measurable 列表，必须显式 measure 才会得到尺寸；没有 measure 的子项既没有布局也没有绘制，容易造成「组合了却看不见」的错觉。还要注意约束的传递：给子项传 constraints.copy(minWidth = 0) 是为了避免子项被迫撑满父宽，这类细节决定了最终布局是否符合预期。另外要注意 effect 的归属：详情在窄屏时未组合，它的 effect 也随之取消；若详情依赖自身 effect 加载数据，切回窄屏就会中断请求。把数据加载放在父层或 ViewModel，布局切换才只影响 UI。",
      },
      {
        type: "table",
        headers: ["容器", "组合时机", "能否用 intrinsic", "典型用途"],
        rows: [
          ["Layout", "组合阶段一次完成", "可以实现", "常规自定义布局"],
          ["SubcomposeLayout", "测量阶段按需组合", "不支持", "流式布局、分栏、标签"],
          ["BoxWithConstraints", "测量阶段组合内容", "不支持", "按尺寸切换 UI 结构"],
          ["LazyColumn", "滚动时按需组合 item", "不支持", "长列表"],
          ["TabRow", "测量阶段组合指示器", "不支持", "标签页指示器对齐"],
        ],
      },
      {
        type: "h",
        text: "slotId 与状态的生命周期",
      },
      {
        type: "p",
        text: "slotId 是子组合的身份。相同 id 再次 subcompose 会复用上一次的组合与槽位，id 变了就当新内容重建，里面的 remember 全部丢失。因此 id 必须由内容身份决定，不能用自增序号或临时对象：内容重排时序号跟着位置走，状态又串了。另一个陷阱是数量：在同一帧里对越来越多的 id 调用 subcompose，旧的槽位不会自动清理，长时间运行会积累无效组合。正确做法是把 slot 数量控制在稳定集合内，并在内容减少时显式清掉不再需要的 id，或者干脆用 Lazy 容器承担按需组合的职责。SlotId 用值比较，字符串或数据类都可行，但不要传每次新建且 equals 不成立的实例。同一帧内被多次测量时 subcompose 会命中缓存而不是重复组合，缓存的寿命只到本次测量结束，跨帧仍要重来一遍。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "在 subcompose 内容里写状态会引发无限测量",
        text: "测量阶段组合出的内容如果读取了在测量中会被修改的 State，就会形成测量、写状态、再测量的循环。典型症状是帧内测量次数暴涨、CPU 飙高，甚至 StackOverflowError。规则很简单：subcompose 的内容只读测量结果与外部传入的不可变值，不在其中修改任何影响尺寸的状态。",
      },
      {
        type: "h",
        text: "性能边界与替代方案",
      },
      {
        type: "p",
        text: "测量期组合意味着 slot table 的写入与布局计算交织在同一帧，无法像普通组合那样批量优化；每次测量都可能触发一次组合，滚动时尤其昂贵。LazyList 已经把这套机制做到极致：只组合可见项、按 key 复用、离屏即回收。如果需求只是按屏幕宽度切换布局，BoxWithConstraints 更直接；如果需要动画前后两种测量结果，LookaheadLayout 提供了另一条路径；如果只是想让兄弟等高，用 intrinsic 而不是 subcompose。选型时先问一句：这个布局是否真的必须在知道测量结果之后才能决定内容？答案是否，就不该用它。另一个常被忽略的替代是普通 Layout 加约束推导：如果目标尺寸只依赖父约束而不依赖子内容，就完全不需要测量期组合。真正需要它的场景有一个共同特征，布局结构会随可用空间改变，而不只是尺寸变化。",
      },
      {
        type: "list",
        items: [
          "用自增序号当 slotId，列表重排后状态串到别的项上",
          "在 subcompose 内容里读取并修改尺寸相关的 State，触发无限测量",
          "subcompose 之后忘记 measure，子项已组合但没有尺寸",
          "对动态增长的 id 集合反复 subcompose，槽位只增不减",
          "在普通布局里为了少写一个 if 就用 SubcomposeLayout，白白付出组合成本",
          "把 SubcomposeLayout 放进 Lazy 列表的 item，滚动时组合与测量反复交织",
          "在测量中用 layout 的返回值反推子项数量，再回头 subcompose 新内容",
          "把 slotId 存进集合长期不清理，页面停留越久槽位越多",
        ],
      },
    ],
    interview: [
      {
        q: "SubcomposeLayout 解决了什么普通 Layout 解决不了的问题？",
        level: "高频",
        a: "普通 Layout 在测量阶段只能操作已经组合好的 measurable，无法根据测量结果新增内容。SubcomposeLayout 允许在 measure 里调用 subcompose，把组合推迟到测量阶段，于是可以先拿到父级约束、判断可用空间，再决定组合哪些子项、组合几个。流式布局按宽度换行、分栏布局按宽度决定是否显示详情，都属于这一类。它的代价是组合与测量交织、成本更高、不能使用 intrinsic，因此只适合确有必要的场景。",
      },
      {
        q: "slotId 为什么必须稳定？不稳定会导致什么？",
        level: "高频",
        a: "slotId 参与子组合的身份判定：相同 id 复用上一次的组合与槽位，不同 id 视为新内容并重建，原有的 remember 与 effect 全部丢弃。如果 id 来自自增序号或临时对象，内容重排时身份跟着位置漂移，状态就会串到别的数据上，表现为输入框内容错位、开关状态乱跳。正确做法是用内容自身的稳定标识作为 id，并保证同一份内容在多次测量中得到同一个 id。",
      },
      {
        q: "为什么 BoxWithConstraints 里不能读取会在测量中变化的 State？",
        level: "进阶",
        a: "BoxWithConstraints 的内部就是 SubcomposeLayout，它的内容组合发生在测量阶段。若内容读取的 State 会在测量过程中被修改，就会形成测量、写状态、重新测量的循环，轻则一帧内多次测量，重则栈溢出。它还会让测量结果不稳定：同一帧内不同次数测量可能得到不同尺寸。正确用法是只读约束与外部传入的不可变配置，把需要随尺寸变化的状态放在测量之外计算。",
      },
      {
        q: "SubcomposeLayout 与 LazyColumn 的按需组合有什么异同？",
        level: "进阶",
        a: "两者都在需要时才组合子内容，但触发条件不同：SubcomposeLayout 由测量结果触发，Lazy 容器由滚动位置与可见性触发。Lazy 容器有一套完整的复用与回收机制，按 key 保存 item 状态、离屏回收槽位、预取下一屏；SubcomposeLayout 只提供 slot 的组合入口，复用与清理要自己负责。因此能用 Lazy 容器解决的列表问题不要自己写 SubcomposeLayout，后者更适合「布局结构随尺寸变化」而不是「内容随滚动变化」。",
      },
      {
        q: "某个自适应页面在折叠屏展开后卡顿，怀疑与 SubcomposeLayout 有关，如何验证与修复？",
        level: "系统",
        a: "先用 Perfetto 看展开瞬间的帧：测量区间是否异常长、是否出现同一帧多次测量。再用 Layout Inspector 检查该布局的测量次数与子组合数量，确认是否存在动态 slotId 增长或测量中写状态。若确认是测量期组合导致，优先降级为普通 Layout 加约束推导，或用 BoxWithConstraints 只在尺寸真正变化时切换结构。修复后用同一台折叠设备复测展开动画的 P90 帧时长，并补一条尺寸切换的回归用例。",
      },
      {
        q: "如何在团队里划定「可以用 SubcomposeLayout」的标准？",
        level: "系统",
        a: "把它当成需要说明理由的例外，而不是可选工具。准入条件可以写成三条：布局结构必须依赖测量结果才能决定；用普通 Layout、intrinsic 或 Lazy 容器都无法表达；已经评估过测量期组合的成本并有基准数据。落地时封装成有名字的组件，禁止在业务代码里直接写 subcompose，同时提供替代方案清单。评审时看是否满足准入条件，而不是看实现是否巧妙。这样能把「炫技式自定义布局」挡在代码库之外。",
      },
    ],
    quiz: [
      {
        q: "把 BoxWithConstraints 放进 LazyColumn 的 item，需要注意什么？",
        options: [
          "它会让 item 无法复用",
          "它只能在宽屏下使用",
          "没有额外成本，可以放心使用",
          "它引入测量期组合，且 Lazy 不支持 intrinsic，需要评估滚动成本",
        ],
        answer: 3,
        explanation:
          "测量期组合与惰性测量叠加，滚动时每帧都可能重新组合；能用约束推导或尺寸断点就别放进 item。",
      },
      {
        q: "slotId 用自增序号，会出现什么问题？",
        options: [
          "性能更好",
          "列表重排后状态串到别的项上",
          "自动去重",
          "编译失败",
        ],
        answer: 1,
        explanation:
          "序号跟着位置走而不跟数据走，身份漂移后 remember 留在原位，状态就串了；slotId 应由内容标识决定。",
      },
      {
        q: "SubcomposeLayout 与 LazyColumn 的按需组合，关键区别是？",
        options: [
          "前者支持 intrinsic，后者不支持",
          "后者无法复用槽位",
          "前者由测量结果触发，后者由滚动与可见性触发",
          "两者机制完全相同",
        ],
        answer: 2,
        explanation:
          "触发条件不同：SubcomposeLayout 为结构随尺寸变化而生，Lazy 为内容随滚动出现而生，复用与回收机制也不同。",
      },
    ],
  },

  {
    id: "compose-navigation-typesafe",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "类型安全导航：把路由变成可编译的契约",
    subtitle: "字符串路由的错误只能等到运行期，序列化路由把它提前到编译期。",
    minutes: 42,
    difficulty: 3,
    tags: ["navigation", "type-safe-route", "kotlinx-serialization", "deep-link", "modularization"],
    keyPoints: [
      "Navigation 2.8 起用 @Serializable 的 route 对象替代字符串，参数类型、可空性与默认值同时受编译期与运行期校验。",
      "composable<Route> 声明目的地，entry.toRoute<Route>() 还原参数；自定义类型必须注册 NavType，否则运行期崩溃。",
      "路由参数应传 id 等轻量值而不是对象；参数最终进入 Bundle，受类型、大小与序列化规则限制。",
      "route 类就是模块之间的契约：放在独立的导航模块，feature 只依赖契约，不依赖彼此的实现。",
      "深链、hiltViewModel 与 SavedStateHandle 仍以 NavBackStackEntry 为中心，类型安全只解决入口参数怎么表达。",
    ],
    sections: [
      {
        type: "p",
        text: "字符串路由的问题不在于难写，而在于错误出现的时机太晚。路径拼错、参数名写错、把 String 当 Int 传，全都要等到用户点下按钮、NavController 解析参数时才暴露，而这时线上已经发出去了。Navigation 2.8 引入的类型安全 API 换了一个思路：用 Kotlin 的可序列化类描述目的地与参数，让编译器参与校验，让 IDE 提供补全。它没有改变导航的运行模型，栈、entry、生命周期都还是原来的机制，改变的只是目的地与参数的表达与解析方式。还有一层隐性收益：路由变成了可被工具分析的数据，既能生成导航图，也能被静态检查与测试覆盖，而字符串路由只能靠人和运行期日志。",
      },
      {
        type: "h",
        text: "字符串路由的三个失效点",
      },
      {
        type: "p",
        text: "第一是拼写：路径与参数名都是普通字符串，编译器无从检查，重命名后旧调用点静默失效。第二是缺失：可选参数与必填参数混在模板里，忘记传值时直到解析才抛异常。第三是类型：所有参数在路由层都是字符串，转 Int、转枚举、转自定义类型全靠手写解析，转换失败只能在运行期发现。类型安全路由把这三件事一起解决：参数是构造函数的字段，缺失无法通过编译；类型由序列化器保证；默认值写在类里，与方法签名保持一致。代价是引入序列化插件与一套新的 API 形状。类型安全并不免费：它要求序列化插件与 Navigation 版本匹配，也要求每个目的地都有明确的 route 类型。混合迁移期间两套 API 并存，最容易写出参数语义不一致的调用。它也不会阻止在组合里直接 navigate 造成的重复入栈，运行时问题仍要运行时手段解决。",
      },
      {
        type: "code",
        title: "从声明目的地到还原参数",
        language: "kotlin",
        code: `@Serializable
data class DetailRoute(val id: String, val tab: Int = 0)

@Serializable
object HomeRoute

@Composable
fun AppNavHost(navController: NavHostController) {
    NavHost(navController = navController, startDestination = HomeRoute) {
        composable<HomeRoute> {
            HomeScreen(onOpen = { id -> navController.navigate(DetailRoute(id)) })
        }
        composable<DetailRoute> { entry ->
            val route = entry.toRoute<DetailRoute>()
            DetailScreen(id = route.id, initialTab = route.tab)
        }
    }
}`,
      },
      {
        type: "p",
        text: "这段代码里没有任何字符串，HomeRoute 与 DetailRoute 是编译期可见的类型，导航调用就是一次普通构造。entry.toRoute 在内部用序列化器把 Bundle 还原成对象，因此字段类型、可空性与默认值都必须与序列化规则一致。注意 route 对象会被写进 back stack 的 arguments，它应当是数据而不是行为：带方法、带 lambda、带大对象的类不适合做 route。还要注意 navigate 的时机，在组合期间直接调用会重复入栈，通常包在事件回调或 LaunchedEffect 里，并配合 launchSingleTop 控制重复导航。toRoute 在缺参时抛异常而不是悄悄给默认值，这比静默容错更容易暴露问题，也意味着深链必须保证参数完整。确实需要容错时，把可空字段与默认值写进 route 类，让缺失在解析阶段成为合法状态。",
      },
      {
        type: "table",
        headers: ["方案", "参数校验时机", "自定义类型", "适合的场景"],
        rows: [
          ["字符串路由", "运行期解析时", "手写解析代码", "存量项目、极简页面"],
          ["类型安全路由", "编译期加运行期", "注册 NavType", "新页面、多模块工程"],
          ["自定义 NavType", "运行期", "完全自定义", "枚举、时间、复杂 id"],
          ["深链", "进入时解析", "同样受 NavType 约束", "外部跳转、通知落地"],
        ],
      },
      {
        type: "h",
        text: "参数、序列化与深链",
      },
      {
        type: "p",
        text: "可在路由里传递的类型有边界：基本类型、String、枚举、可序列化的数据类，以及通过 NavType 注册的自定义类型。List 与 Map 需要显式提供 NavType，否则运行期报错；可空类型要谨慎，null 在路径模板里的表示与普通值不同。更重要的是体积：所有参数最终都会被写进 Bundle，而 Bundle 受 Binder 事务大小限制，传一整个列表或一段 JSON 很容易在低端机上触发 TransactionTooLargeException。正确做法是只传 id，页面自己从仓库加载；如果数据已经在内存里，也应该通过共享 ViewModel 或内存缓存传递，而不是塞进路由。判断一个值该不该进路由，可以问：重启应用后它还能从别处拿到吗？能，就传 id；不能，说明它是临时 UI 状态，本就不该跨页面。深链还要考虑参数缺失与非法值，入口处校验并落到错误页，好过让页面在半初始化状态下渲染。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "把对象序列化成 JSON 塞进路由，是把问题推迟到线上",
        text: "JSON 字符串能绕过类型检查，也让路由参数失去契约意义：字段改了没人知道，体积随数据增长，深链解析时还要处理非法输入。传 id 加一次查询，成本远低于一次线上崩溃。",
      },
      {
        type: "h",
        text: "多模块工程里的路由契约",
      },
      {
        type: "p",
        text: "类型安全路由最大的收益出现在多模块工程：route 类可以放在一个只依赖序列化库的导航契约模块里，feature 模块依赖契约而不依赖彼此。宿主模块负责把 composable 注册到 NavHost，feature 只暴露入口 composable 与导航回调，这样 feature 之间没有编译依赖，拆包与并行编译都成立。渐进迁移时可以让字符串路由与类型安全路由共存，一段段替换，但要保证同一个目的地只有一种声明，否则会出现两套参数解析逻辑。测试上值得为每个 route 写一条往返用例：构造对象、序列化、还原、断言字段相等，能提前发现默认值与可空性问题。这类测试跑在纯 JVM 上，不需要启动 Activity，几秒就能覆盖全部参数契约；字段改名或默认值调整时，它会第一时间失败。契约模块的另一个好处是测试不再依赖 UI，导航参数的正确性可以被独立验证。",
      },
      {
        type: "list",
        items: [
          "在 route 类里放业务方法或回调，序列化时失败或语义错位",
          "忘记给自定义类型注册 NavType，运行期抛 IllegalArgumentException",
          "把整个列表或 JSON 塞进参数，触发 TransactionTooLargeException",
          "在组合体内直接 navigate，重组一次就多压一层栈",
          "字符串路由与类型安全路由并存描述同一页面，参数行为不一致",
          "深链参数没有默认值也没有校验，外部传入非法值时页面白屏",
          "route 类字段改名后没有同步深链配置，外部入口全部失效",
          "为了省事把 ViewModel 传进 route，序列化时直接崩溃",
        ],
      },
    ],
    interview: [
      {
        q: "类型安全导航相比字符串路由，实际解决了哪些问题？没有解决哪些？",
        level: "高频",
        a: "它把目的地与参数变成类型：拼错、漏传、类型不匹配从运行期错误变成编译错误，IDE 还能补全参数名。参数解析交给序列化器，默认值与可空性有统一来源。它没有改变导航的运行模型：back stack、entry 生命周期、深链解析仍然照旧；也没有解决参数体积问题，route 依然要进 Bundle。跨模块的注册关系、导航时机、重复入栈这些工程问题仍需自己约束。",
      },
      {
        q: "为什么不应该把复杂对象或列表直接放进路由参数？",
        level: "高频",
        a: "路由参数最终写入 NavBackStackEntry 的 arguments，也就是 Bundle，而 Bundle 跨进程传递受 Binder 缓冲区限制。对象越大，越容易在低端机或参数叠加时触发 TransactionTooLargeException。此外对象字段变化会让旧深链失效，序列化成本也会进入导航路径。稳妥做法是只传稳定 id，目标页面自己从仓库或缓存加载；需要在页面间共享的内存数据交给共享 ViewModel。",
      },
      {
        q: "自定义 NavType 什么时候必须写？怎么写才安全？",
        level: "进阶",
        a: "当参数类型不在默认支持范围内时必须写，例如枚举、时间戳包装类型、值类 id、列表。实现要覆盖解析与序列化两个方向，并处理好 null 与非法输入：解析失败应当给出明确异常或回退值，而不是让页面拿到半成品。注册方式是在 NavHost 的 typeMap 里声明，或在 route 字段上标注。安全的关键是往返一致：序列化再解析应当得到相等对象，建议为每个 NavType 写单元测试。",
      },
      {
        q: "多模块工程里，route 契约应该放在哪一层？为什么？",
        level: "进阶",
        a: "放在独立的导航契约模块，只依赖序列化库与最小核心库，不依赖任何 feature 实现。feature 依赖契约来发起导航，宿主依赖所有 feature 来完成注册。这样 feature 之间没有直接编译依赖，可以独立编译、独立拆包，也避免了循环依赖。契约模块应当只包含 route 类与必要的常量，不放 UI 与业务逻辑，否则会把实现细节泄漏给所有使用方。",
      },
      {
        q: "线上出现「点击通知后页面白屏」，怀疑深链参数问题，如何定位？",
        level: "系统",
        a: "先确认深链是否成功匹配到目的地：用 adb 触发同一条深链，观察 NavController 的当前目的地与 back stack，判断是没匹配上还是匹配后参数为空。再检查 route 字段的可空性与默认值：外部链接不保证提供所有参数，缺少默认值时解析会失败。接着看 toRoute 的异常日志与序列化器配置，确认类型是否一致。修复方向是给可选参数合理默认值、对必填参数做入口校验并落到错误页，同时补一条深链的仪器化测试覆盖缺参场景。",
      },
      {
        q: "如何把存量字符串路由渐进迁移到类型安全路由，而不冻结业务迭代？",
        level: "系统",
        a: "按目的地而不是按模块迁移，一次只改一个页面：先新增 route 类与 composable 声明，把该页面的所有入口改为类型安全调用，确认深链与参数行为一致后再删除旧的字符串声明。两套声明并存期间，用一个映射表保证同一个目的地只有一个真实来源，避免参数解析分叉。迁移顺序优先选参数多、线上出过问题的页面，收益最明显。每迁一个页面补一条往返测试与一条深链测试，迁移完成后再统一清理常量与旧 API。",
      },
    ],
    quiz: [
      {
        q: "route 类里放一个带 @Composable 方法的对象，会有什么问题？",
        options: [
          "会自动生成深链",
          "NavHost 会忽略这些方法",
          "序列化失败或语义错位，route 应当是纯数据",
          "性能更好，因为方法被内联",
        ],
        answer: 2,
        explanation:
          "route 要进 Bundle 并参与序列化，行为与 UI 依赖都不该出现在其中；它只是参数契约。",
      },
      {
        q: "类型安全路由能完全避免重复入栈吗？",
        options: [
          "不能，仍需 launchSingleTop 等运行时手段",
          "能，只要参数是可序列化的",
          "不能，因为参数会丢失",
          "能，导航 API 会自动去重",
        ],
        answer: 0,
        explanation:
          "它只保证目的地与参数的类型正确，入栈策略仍是运行时行为，需要显式配置 singleTop 或 popUpTo。",
      },
      {
        q: "多模块工程中，宿主模块对 route 契约的职责是？",
        options: [
          "直接依赖每个 feature 的实现",
          "把 route 序列化成字符串",
          "定义所有 route 类",
          "只负责把各 feature 的入口注册到 NavHost",
        ],
        answer: 3,
        explanation:
          "契约由独立模块提供，宿主聚合注册；feature 之间不互相依赖，宿主也不该反向定义业务契约。",
      },
    ],
  },

  {
    id: "compose-hilt-scopes",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "Hilt 作用域：谁真正持有那个 ViewModel",
    subtitle: "注入点不决定生命周期，ViewModelStoreOwner 才决定。",
    minutes: 40,
    difficulty: 3,
    tags: ["hilt", "hiltViewModel", "viewmodel-store", "nav-back-stack-entry", "scope"],
    keyPoints: [
      "hiltViewModel() 解析当前的 LocalViewModelStoreOwner；在 NavHost 内它是当前 NavBackStackEntry，出了宿主才轮到 Activity。",
      "作用域跟着 owner 走而不是跟着注入点走：同一 owner 下多次调用返回同一实例，不同 owner 各持一份。",
      "把页面级 ViewModel 提升到 Activity 作用域，会让返回栈中多个实例共享状态，返回后出现串页与脏数据。",
      "@HiltViewModel 只在创建时构造注入一次；Compose 侧拿非 ViewModel 依赖应当用 EntryPoint，而不是把对象塞进 ViewModel。",
      "进程死亡恢复靠 SavedStateHandle，配置变更靠 ViewModel 存活，两者边界不同，不能互相替代。",
    ],
    sections: [
      {
        type: "p",
        text: "hiltViewModel() 看起来像一个全局工厂，实际上它是一个非常局部的解析器：读当前组合里的 LocalViewModelStoreOwner，用它的 ViewModelStore 取实例，再用 Hilt 的 ViewModelFactory 完成构造注入。因此实例是谁、活多久，完全取决于那个 owner 是谁。在 NavHost 的 composable 目标里，NavHost 会把 owner 覆盖成当前的 NavBackStackEntry，于是每个目的地各有一份 ViewModel，出栈即清除。离开 NavHost 之后，owner 回落为 Activity，这才是很多人误以为的默认行为。这也解释了一个常见困惑：同一个 ViewModel 在 Activity 里注入与在 NavHost 里注入，类型相同、构造相同，实例与寿命却完全不同。判断归属不要看注入写法，要看此刻谁在提供 LocalViewModelStoreOwner。",
      },
      {
        type: "h",
        text: "owner 链与实例归属",
      },
      {
        type: "p",
        text: "owner 的层级通常是这样：Activity 持有自己的 ViewModelStore，Fragment 也可以成为 owner，NavHost 为每个 NavBackStackEntry 创建一个 store，并把 LocalViewModelStoreOwner 提供给内容。查找顺序由最近的一层决定，因此同一个 composable 放在 NavHost 内与放在 NavHost 外，拿到的可能是两个完全不同的实例。想要跨目的地共享，正确做法是显式传入父 entry 作为 owner，而不是把 ViewModel 提升到 Activity：前者共享范围明确、可随父目的地销毁，后者会活到整个 Activity 结束。显式共享还要处理父 entry 不存在的情况：用户经深链直接进入详情时，首页可能从未入栈，getBackStackEntry 会抛异常。稳妥做法是先判断 back stack 是否包含该目的地，或用嵌套图把共享关系表达成结构事实。",
      },
      {
        type: "code",
        title: "显式指定 owner 的两种共享方式",
        language: "kotlin",
        code: `@Composable
fun AppNavHost(navController: NavHostController) {
    NavHost(navController, startDestination = HomeRoute) {
        composable<HomeRoute> { entry ->
            // 默认 owner：当前 entry，离开 Home 即清除
            val home: HomeViewModel = hiltViewModel()
            HomeScreen(home)
        }
        composable<DetailRoute> {
            // 共享 Home 的实例：显式把父 entry 当作 owner
            val parent = remember(it) { navController.getBackStackEntry<HomeRoute>() }
            val home: HomeViewModel = hiltViewModel(parent)
            DetailScreen(home)
        }
    }
}`,
      },
      {
        type: "p",
        text: "这段代码里两个 hiltViewModel 调用写法相同，实例却分属不同 owner。显式共享的关键是 getBackStackEntry 拿到的是同一个 entry 实例，从而命中同一个 ViewModelStore，共享范围因此与导航图结构严格对应。另一种常见需求是跨配置变更保留，这由 ViewModel 天然保证，不需要额外作用域；@ActivityRetainedScoped 适合与 Activity 同寿命但不随配置变更重建的对象，它与页面级 ViewModel 的边界不同，混用会让本该销毁的状态活到进程结束。还有一种常被忽视的共享是 Application 级单例：它不随任何页面销毁，适合无状态工具与缓存，不适合承载用户可见的页面状态。一旦把筛选条件放进去，返回、切换账号、重新登录都会看到残留，作用域越短越不容易出现这种幽灵状态。",
      },
      {
        type: "table",
        headers: ["owner", "存活范围", "典型用途", "主要风险"],
        rows: [
          ["NavBackStackEntry", "该目的地入栈到出栈", "页面级 ViewModel", "父 entry 出栈后再取会抛异常"],
          ["Activity", "配置变更后仍存活", "跨页面共享的会话状态", "多个实例共享，返回后串页"],
          ["Fragment", "Fragment 生命周期内", "传统视图体系混用", "与 Compose 宿主边界不清"],
          ["自定义 owner", "由你控制", "局部作用域、测试替身", "忘记清理导致泄漏"],
          ["@ActivityRetainedScoped", "跨配置变更，随 Activity 销毁", "耗时任务持有者", "误当页面状态，活得太久"],
        ],
      },
      {
        type: "h",
        text: "串页、泄漏与错误共享",
      },
      {
        type: "p",
        text: "串页的典型链路是：Home 与 Detail 都注入 Activity 作用域的同一个 ViewModel，用户从 Home 进 Detail 修改了筛选条件，返回 Home 时看到的是 Detail 改过的状态，因为根本没有第二份实例。反过来，泄漏的典型链路是：在 composable 里用 remember 保存一个手动 new 出来的对象，或在 ViewModel 里持有 Activity Context，前者随组合消失而丢，后者活过整个页面。判断一个对象该属于谁，只需问两个问题：它应该在用户离开这个页面时销毁吗？它需要在多个页面之间保持一致吗？两个答案不能同时为是。换成依赖注入的视角：作用域本质上是生命周期的声明，Hilt 只是把它变成编译期可检查的依赖图。图上任何一条从长生命周期指向短生命周期的边都是潜在泄漏，例如单例持有 Activity，或 Application 级对象持有页面 ViewModel。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要在 Composable 里 remember 一个 ViewModel",
        text: "remember 的寿命是组合，配置变更后组合重建，remember 的实例丢失而 ViewModelStore 里的实例还在，于是状态出现两份，行为变得不可预测。ViewModel 只应该通过 viewModel() 或 hiltViewModel() 从 owner 获取。同理，也不要在 composable 里手动构造仓库或数据库，那些依赖应当由容器提供；把 Activity 或 View 传给任何长寿对象都是同一个问题的变体。",
      },
      {
        type: "h",
        text: "恢复边界、测试与替换",
      },
      {
        type: "p",
        text: "ViewModel 能活过配置变更，但活不过进程死亡；进程被回收后重建，构造参数还在，内存状态却没了，能恢复的只有 SavedStateHandle 里的内容。因此「用户输入到一半被系统杀掉」这类场景必须把关键字段写进 SavedStateHandle，而不是指望 ViewModel 字段。测试上，Hilt 提供了替换绑定与测试入口的能力：用 @TestInstallIn 替换模块、用自定义 EntryPoint 在测试里取依赖、用 TestNavHostController 驱动导航并断言 owner 对应的实例。想验证作用域行为，最直接的方式是写一条「进详情再返回」的测试，断言首页状态未被详情修改。还有一个实践细节：hiltViewModel 的 key 默认由类型推导，同一 owner 下同类型只会有一份。确实需要同类型多实例时要显式传 key，并想清楚两份实例分别代表什么，否则会出现「以为是两个页面各一份，其实是同一个」的错觉。",
      },
      {
        type: "list",
        items: [
          "把页面 ViewModel 注入到 Activity 作用域，返回栈中多个页面共享同一份状态",
          "用 remember 保存手动构造的 ViewModel，配置变更后状态出现两份",
          "共享父 entry 时父目的地已出栈，getBackStackEntry 抛异常导致崩溃",
          "在 ViewModel 里持有 Activity Context，页面销毁后泄漏",
          "把大对象放进 SavedStateHandle，进程重建时序列化失败或超限",
          "测试中不替换绑定，直接用真实网络与数据库，用例不稳定",
          "在 Activity 级 composable 里取页面 ViewModel，所有页面共享同一份",
          "用 Application 单例保存筛选条件，切换账号后旧数据仍在",
          "共享父 entry 时没有判断是否已入栈，深链进入直接崩溃",
        ],
      },
    ],
    interview: [
      {
        q: "hiltViewModel() 是怎么决定返回哪个实例的？",
        level: "高频",
        a: "它读取当前组合的 LocalViewModelStoreOwner，拿到对应的 ViewModelStore，用 key 查找已有实例，没有则通过 Hilt 生成的 ViewModelFactory 构造并存入。NavHost 会把 owner 覆盖为当前 NavBackStackEntry，所以在目的地内部拿到的实例属于该 entry，出栈即清除。换句话说，注入点只决定「从哪里取」，owner 才决定「属于谁、活多久」。理解这一点，共享与隔离都可以通过显式选择 owner 来控制。",
      },
      {
        q: "为什么把页面 ViewModel 提升到 Activity 作用域会导致串页？",
        level: "高频",
        a: "Activity 作用域的 ViewModelStore 只有一份实例，返回栈里的多个页面拿到的是同一个对象，状态自然互相覆盖。用户在详情页改了筛选条件，返回首页看到的是改过的值，看起来像「状态没重置」，本质是从来没有第二份实例。修复方式是让每个目的地用自己的 entry 作为 owner，确实需要共享时显式传父 entry，让共享范围与导航图结构一致。",
      },
      {
        q: "需要跨页面共享数据时，有哪几种做法？各自边界是什么？",
        level: "进阶",
        a: "第一种是共享父 entry 的 ViewModel，范围由导航图决定，父目的地出栈即销毁，适合列表与详情这类天然关联的页面。第二种是 Activity 作用域的 ViewModel，活到 Activity 结束，适合会话级状态，但要接受所有页面共享同一份。第三种是仓库层缓存或持久化，适合跨进程、跨会话的数据，ViewModel 只做读取与转换。选择依据是数据的生命周期与共享范围，而不是哪个写起来方便。",
      },
      {
        q: "SavedStateHandle 与 ViewModel 的存活边界有什么不同？",
        level: "进阶",
        a: "ViewModel 在配置变更时被保留，因为 ViewModelStore 挂在 NonConfigurationInstance 上；进程死亡时整个进程内存消失，ViewModel 随之消失。SavedStateHandle 的内容会被写进 SavedStateRegistry，随系统恢复流程保存与重建，因此能跨进程死亡。结论是：可重建的 UI 状态放 ViewModel 字段，必须跨进程恢复的最小输入放 SavedStateHandle，两者配合而不是互相替代。",
      },
      {
        q: "线上报告「从详情页返回后首页筛选条件被改掉」，如何定位到作用域问题？",
        level: "系统",
        a: "先复现并观察实例数量：在 ViewModel 的 init 与 onCleared 打日志，进详情再返回，看是否只创建了一次、是否从未清理。若只创建一次，说明两个页面用的是同一个 owner，检查 hiltViewModel 是否在 NavHost 外调用，或 Activity 是否被当作 owner。再用 Layout Inspector 或调试器确认 LocalViewModelStoreOwner 的实际类型。修复后补一条导航往返测试，断言首页状态在进入详情前后保持一致，并把该断言纳入回归。",
      },
      {
        q: "如何在架构上约束 Hilt 作用域的使用，避免团队各自发挥？",
        level: "系统",
        a: "先定义作用域规范：页面级状态一律用 NavBackStackEntry，跨页面共享只能通过父 entry 或显式命名的共享模块，Activity 作用域只允许放会话级对象并需要评审。再把这些规则变成可检查的约定，例如统一封装 hiltViewModel 的调用入口、禁止在 feature 内直接引用 Activity 作用域绑定。测试上要求每条共享链路都有往返用例。最后用依赖图检查工具审视作用域依赖方向，避免短生命周期对象被长生命周期持有。",
      },
    ],
    quiz: [
      {
        q: "同一目的地内两个组件想共享同一个 ViewModel，应该怎么做？",
        options: [
          "在共同父级获取一次，通过参数下传",
          "把 ViewModel 改成单例",
          "用 rememberSaveable 保存",
          "各自调用 hiltViewModel，框架会自动合并",
        ],
        answer: 0,
        explanation:
          "同一 owner 下同类型只有一个实例，因此在共同父级取一次即可；改成单例会活过页面，语义更糟。",
      },
      {
        q: "hiltViewModel 的 key 默认如何确定？",
        options: [
          "由调用位置哈希生成",
          "由 SavedStateHandle 生成",
          "随机 UUID",
          "由 ViewModel 类型推导，同类型同 owner 只有一份",
        ],
        answer: 3,
        explanation:
          "默认 key 来自类型，因此同 owner 内同类型只会有一份；需要多实例时必须显式传 key 并说明用途。",
      },
      {
        q: "旋转屏幕时，下列哪项会丢失？",
        options: [
          "SavedStateHandle 中的内容",
          "remember 保存的临时 UI 状态",
          "NavBackStackEntry",
          "ViewModel 中的字段",
        ],
        answer: 1,
        explanation:
          "组合随配置变更重建，remember 的值丢失；ViewModel 与 SavedStateHandle 都会被保留。",
      },
    ],
  },

  {
    id: "compose-viewmodel-state",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "ViewModel 状态建模：单一 UiState 与一次性事件",
    subtitle: "状态可以重放，事件不能；两者混在一起，重订阅就会重放事故。",
    minutes: 43,
    difficulty: 3,
    tags: ["viewmodel", "stateflow", "ui-state", "savedstatehandle", "lifecycle"],
    keyPoints: [
      "StateFlow 有当前值且可重放，适合界面状态；SharedFlow 与 Channel 适合一次性事件，语义差别决定重订阅行为。",
      "collectAsStateWithLifecycle 在 STARTED 时收集、STOPPED 时取消，比 collectAsState 更省电，也更符合页面可见性。",
      "UiState 用不可变 data class 表达，加载、错误与空态是字段的组合，而不是几个互斥布尔开关。",
      "把事件塞进 State 会在旋转屏幕或重订阅时重放，导致重复弹窗与重复导航。",
      "SavedStateHandle 保存重建所需的最小输入；stateIn 的初始值决定首帧是否闪烁。",
    ],
    sections: [
      {
        type: "p",
        text: "页面状态建模最容易犯的错，是把所有东西都塞进一个可变对象：列表、加载中、错误文案、弹窗标记、导航目标，全在一份 data class 里，再配几个布尔开关。短期能跑，长期会出现三类问题：状态之间可以组合出非法情况，例如同时加载中又有错误；每次改动都复制整份对象，读取者无法只关心自己那段；事件与状态混在一起，重订阅时把已经消费过的弹窗又弹一遍。把状态与事件分开、把 UiState 收敛成单一不可变快照，是解决这三类问题的同一条路径。还有一种隐性成本是测试：字段越多、组合越自由，构造一个「加载中又有错误」的用例就越容易，而这类用例本不该存在。用密封类或单一状态字段把非法组合从类型层面排除，比在界面里到处判空更省事。",
      },
      {
        type: "h",
        text: "State 与 Event 的分界",
      },
      {
        type: "p",
        text: "界面的本质是对当前状态的渲染，因此状态必须是幂等的：给定同一份数据，渲染结果应当一致，重复渲染不会产生额外副作用。事件不同，它描述的是「刚刚发生了一件事」，例如弹一次提示、跳一次页面、播一次动画，消费一次就该消失。StateFlow 会向新订阅者重放当前值，这对状态是优点，对事件就是灾难；Channel 的 receive 是点对点消费，转成 Flow 后每个收集者拿到的是后续事件，不会重放历史。选择哪种容器，取决于这份数据被重新订阅时应该发生什么。Channel 还有容量与背压的取舍：无界缓冲会在消费者缺席时堆积，挂起式发送会阻塞生产者，默认缓冲是折中。SharedFlow 的 replay 与额外缓冲组合更灵活，也更容易写出「看起来是事件、实际被重放」的配置。选容器之前先写清楚重订阅语义，代码才不会随心情变化。",
      },
      {
        type: "code",
        title: "单一 UiState 与独立事件通道",
        language: "kotlin",
        code: `data class FeedUiState(
    val items: List<FeedItem> = emptyList(),
    val loading: Boolean = false,
    val error: String? = null,
)

class FeedViewModel(
    private val repo: FeedRepository,
    savedState: SavedStateHandle,
) : ViewModel() {
    private val query = savedState.getStateFlow("query", "")

    val state: StateFlow<FeedUiState> = query
        .flatMapLatest { repo.observe(it) }
        .map { FeedUiState(items = it) }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), FeedUiState(loading = true))

    private val eventChannel = Channel<FeedEvent>(Channel.BUFFERED)
    val events: Flow<FeedEvent> = eventChannel.receiveAsFlow()

    fun retry() {
        viewModelScope.launch { eventChannel.send(FeedEvent.RetryStarted) }
    }
}`,
      },
      {
        type: "p",
        text: "这段代码把三件事分开了：UiState 只描述界面长什么样，事件走独立通道，输入参数存在 SavedStateHandle 里。stateIn 的第三个参数是初始值，它决定首帧渲染：给空列表会先闪一下空态，给 loading 为 true 的快照则更接近真实。whileSubscribed 的五秒是权衡，页面短暂不可见时不立刻取消上游，返回时能复用缓存；设成零则每次离开都重新请求，设得太大则后台占用资源。这些数字没有标准答案，但必须是有意识的选择，而不是随手写下的默认值。事件通道同样有容量问题：发送方在 viewModelScope 里挂起等待消费，页面不可见时可能堆积；用 trySend 丢弃或加缓冲，则要接受事件丢失。更稳妥的是让事件尽量少，能由状态推导的提示就不要发事件，列表为空本身就是状态。",
      },
      {
        type: "table",
        headers: ["容器", "是否重放", "多订阅者", "适合的内容"],
        rows: [
          ["StateFlow", "总是重放当前值", "共享同一份", "界面状态、可恢复的字段"],
          ["SharedFlow", "可配置重放数", "广播给所有收集者", "全局通知、配置变更"],
          ["Channel", "不重放，消费即消失", "点对点竞争", "一次性事件、导航指令"],
          ["SavedStateHandle", "跨进程恢复", "随 owner 一份", "最小输入参数"],
          ["rememberSaveable", "跨进程恢复", "随组合位置", "纯 UI 局部状态"],
        ],
      },
      {
        type: "h",
        text: "收集、重放与生命周期",
      },
      {
        type: "p",
        text: "collectAsState 会在组合存在期间持续收集，即使页面已经退到后台；collectAsStateWithLifecycle 则以 STARTED 为界，后台时取消收集，回到前台重新订阅。对 StateFlow 而言重新订阅拿到的是最新值，行为正确；对 SharedFlow 而言，取消期间的事件可能被丢弃。这正是为什么导航类事件不应该用带重放的流，也不应该在后台被消费。另一个细节是收集发生在哪个调度器：UI 层收集默认在主线程，上游的 map 与 flatMapLatest 可以用 flowOn 切到 IO，避免在主线程做解析与合并。还要注意重复收集：Compose 里多处订阅同一个 StateFlow 不会重复请求上游，因为 stateIn 已经把它变成共享流；若每个页面各自 stateIn 一次，上游就会被订阅多份。把状态在 ViewModel 暴露一次，页面只负责收集与渲染，是最直接的解法。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "把弹窗标记放进 UiState，等于允许它被重放",
        text: "showDialog 这类布尔字段一旦写进 UiState，旋转屏幕或返回页面时重新订阅就会读到 true，弹窗再弹一次。用户点掉之后必须有人把它改回 false，而这个「改回」本身又是状态写入，容易与真正的状态变化缠在一起。用一次性事件通道，消费即消失，语义清晰得多。",
      },
      {
        type: "h",
        text: "配置变更、进程死亡与测试",
      },
      {
        type: "p",
        text: "ViewModel 活过配置变更，但活不过进程死亡，这条边界决定了什么该放哪里：可重建的列表、加载状态放 ViewModel 字段；用户输入的关键字、滚动位置、选中的筛选条件放 SavedStateHandle，重建后据此重新加载。不要试图把整份 UiState 序列化进 SavedState，体积与类型限制都会惩罚这种做法。测试上，给 ViewModel 一个 TestDispatcher 与假仓库，就能在纯 JVM 上断言状态序列与事件顺序；比在仪器化测试里点按钮稳定得多，也快得多。SavedStateHandle 的键名是字符串，改名不会有编译错误，建议集中定义常量；值的类型要与 getStateFlow 的默认值一致，否则恢复时拿到的是默认值而不是旧值。这些细节不构成架构问题，却经常是偶发丢状态的真正原因。",
      },
      {
        type: "list",
        items: [
          "把导航目标放进 UiState，返回页面时重复跳转",
          "用 SharedFlow 的 replay 大于零发送一次性事件，新订阅者收到历史事件",
          "在组合里直接 collect 而不带生命周期，后台仍在上报与刷新",
          "stateIn 初始值给空列表，首帧闪一下空态再出现内容",
          "用多个布尔字段表达互斥状态，组合出加载中又有错误的非法态",
          "在 ViewModel 里持有 Context 或 View，页面销毁后泄漏",
          "用 trySend 发送导航事件，缓冲区满时事件被静默丢弃",
          "多个页面各自 stateIn 同一上游，请求被放大数倍",
        ],
      },
    ],
    interview: [
      {
        q: "UiState 为什么推荐用单一 data class，而不是多个独立 StateFlow？",
        level: "高频",
        a: "单一不可变快照保证界面看到的是同一时刻的一致状态，不会出现列表已更新而 loading 还没结束的中间态。多个独立流各自发射时，组合层要自己处理时序与合并，很容易渲染出自相矛盾的画面。data class 还让状态可比较、可测试，配合 copy 可以做细粒度更新。代价是每次变化复制整份对象，但对象通常很轻，远小于不一致带来的排查成本。",
      },
      {
        q: "一次性事件为什么不能用 StateFlow 承载？",
        level: "高频",
        a: "StateFlow 会向每个新订阅者重放当前值，旋转屏幕、返回页面或重新收集时，已经消费过的事件会被再次收到，表现为重复弹窗、重复导航。事件语义是消费一次即消失，应该用 Channel 或 replay 为零的 SharedFlow。若同时需要状态与事件，把它们分成两条通道，而不是给事件加一个已消费标记塞进状态里。",
      },
      {
        q: "collectAsStateWithLifecycle 与 collectAsState 的差异会带来什么实际问题？",
        level: "进阶",
        a: "前者在 STARTED 时收集、STOPPED 时取消，后者只要组合存在就持续收集。页面退到后台时组合仍然存在，用后者会继续接收上游数据并触发重组与副作用，浪费电量的同时也可能在不该响应的时候响应，例如后台弹出提示。对 StateFlow 来说切换回来能拿到最新值，问题不大；对事件流来说，后台期间可能消费掉本该在可见时处理的事件。",
      },
      {
        q: "stateIn 的三个参数分别影响什么？如何选？",
        level: "进阶",
        a: "scope 决定上游与缓存的生命周期，通常用 viewModelScope；started 决定何时开始与停止上游订阅，WhileSubscribed 可以带超时，兼顾页面短暂不可见与资源释放；initialValue 决定首帧读到的值，选得不好会闪烁或显示错误空态。选择依据是数据的时效性与页面切换频率：返回频繁的列表页适合带几秒超时，一次性详情页可以用 Lazily 加显式加载态。",
      },
      {
        q: "线上出现「每次旋转屏幕都弹一次错误提示」，如何定位与修复？",
        level: "系统",
        a: "先看错误提示由什么驱动：如果它来自 UiState 里的一个布尔字段，旋转后重新订阅读到 true，就会再弹一次，这是状态承载了事件。检查该字段是否在消费后被复位，以及复位是否与真正的状态变化耦合。修复方式是把它改成一次性事件通道，收集处消费即结束，并在 ViewModel 里保证事件只在业务发生时发送一次。补一条旋转屏幕的回归测试，断言提示只出现一次。",
      },
      {
        q: "如何在团队层面统一状态建模，避免每个页面一套写法？",
        level: "系统",
        a: "先定一个最小模板：每个页面一个 UiState data class、一个 StateFlow 暴露状态、一个事件通道暴露一次性动作，输入参数放 SavedStateHandle。再把模板做成代码生成或脚手架，让新建页面天然符合约定。评审时重点看三件事：状态是否可组合出非法情况、事件是否混进状态、初始值是否会造成闪烁。最后用测试基线约束，例如每个 ViewModel 都要有状态序列断言，把约定变成可执行的检查。",
      },
    ],
    quiz: [
      {
        q: "导航事件用 SharedFlow 且 replay 设为 1，会出现什么？",
        options: [
          "事件被丢弃",
          "上游被取消",
          "事件只消费一次",
          "新订阅者收到旧事件，可能重复跳转",
        ],
        answer: 3,
        explanation:
          "replay 会把历史事件重放给新订阅者；一次性事件应当用 Channel 或 replay 为 0 的流。",
      },
      {
        q: "WhileSubscribed(5_000) 的含义是？",
        options: [
          "启动延迟 5 秒",
          "收集者全部离开 5 秒后停止上游",
          "每 5 秒强制刷新一次",
          "缓存最近 5 条数据",
        ],
        answer: 1,
        explanation:
          "它给订阅停止加一个宽限期，页面短暂不可见时不立刻取消上游，返回时可以复用缓存。",
      },
      {
        q: "UiState 用密封类表达加载、成功、失败，主要收益是？",
        options: [
          "非法状态无法被构造，渲染分支互斥",
          "自动保存到 Bundle",
          "可以省略 ViewModel",
          "减少重组次数",
        ],
        answer: 0,
        explanation:
          "密封类的子类型互斥，从类型层面排除「加载中又有错误」；它与重组次数无关，也不负责持久化。",
      },
    ],
  },

  {
    id: "compose-modularization",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "Compose 模块化：编译边界也是架构边界",
    subtitle: "模块不只划分目录，它决定编译器能看到什么、能优化什么。",
    minutes: 44,
    difficulty: 3,
    tags: ["modularization", "stability-config", "convention-plugin", "api-impl", "build-speed"],
    keyPoints: [
      "Compose 的编译单元是模块：跨模块调用看不到内部实现，稳定性推断也因此变得更保守。",
      "跨模块类型被推断为 unstable 会让 composable 失去跳过能力，可用 stability configuration file 或 @Stable 显式声明。",
      "feature 按 api/impl 拆分，api 只暴露路由契约与入口 composable，impl 隐藏 UI 与数据实现。",
      "Compose 编译器插件版本随 Kotlin 版本绑定，多模块必须统一，否则会出现行为漂移甚至编译失败。",
      "模块化换来并行编译与依赖收敛，代价是资源、导航与依赖注入的额外样板，需要约定插件兜底。",
    ],
    sections: [
      {
        type: "p",
        text: "把代码拆成模块，通常被当作构建速度与团队协作的手段，对 Compose 来说它还多一层含义：模块是编译器的可见性边界。Compose 编译器在编译每个模块时只能看到该模块的源码与依赖的二进制接口，它据此推断类型是否稳定、函数能否跳过。跨模块的类型如果没有被显式标注，编译器只能保守处理，于是「在单模块里能跳过的组件，拆完模块后开始重组」这类退化会悄悄发生。模块化的收益是真的，代价也是真的，关键是知道代价落在哪里。还有一个常被忽略的收益：模块边界迫使团队把「契约」与「实现」分开，接口稳定了，feature 才能独立演进与并行开发，而这与 Compose 的稳定性声明恰好是同一件事的两个侧面。",
      },
      {
        type: "h",
        text: "模块边界如何影响跳过",
      },
      {
        type: "p",
        text: "稳定性推断需要看类型的字段：全部是 val、类型稳定、equals 可靠，才判定为 stable。跨模块时编译器拿到的是编译后的接口，字段信息可能不完整，尤其当类型来自 Java 或未开启稳定性推断的库时，只能标成 unstable。unstable 参数会让调用方失去跳过能力，父层每次重组都要重算子层。Kotlin 2.0.20 之后 strong skipping 默认开启，用引用比较兜底，缓解了大部分问题，但代价是原地修改的对象不再触发更新。真正稳妥的做法是把关键模型显式声明为稳定，或用配置文件告诉编译器哪些类可以信任。另一个容易被忽略的点是函数类型：跨模块传递的 lambda 若每次重组都新建，即使 strong skipping 会记忆化，语义上仍然依赖编译器版本，不能当作免费午餐。",
      },
      {
        type: "code",
        title: "用稳定性配置文件补上跨模块信息",
        language: "kotlin",
        code: `// stability-config.txt
// 每行一个类名，编译器会把它当作 stable 处理
com.example.core.model.Money
com.example.core.model.UserId

// app/build.gradle.kts
composeCompiler {
    stabilityConfigurationFiles.add(
        layout.projectDirectory.file("stability-config.txt")
    )
}`,
      },
      {
        type: "p",
        text: "把类名写进配置文件等于向编译器作保证：这个类型的 equals 可靠，实例内容不会在组合之外被修改。一旦保证被打破，界面就会出现「数据变了但 UI 没动」的怪异现象，而且比 unstable 更难查，因为它不再有明显的性能症状。因此这份文件应该由模型的所有者维护，并在模型改成可变时同步移除。相比之下，@Stable 注解写在类上更直接，适合自己维护的模型；对无法修改字段的第三方类型，配置文件才是更可靠的兜底。代价是它让「稳定」从编译期推断变成人工声明，声明错了不会报错，只会安静地少刷新一次界面，因此这份文件应当尽量短，并有专人复核。",
      },
      {
        type: "table",
        headers: ["结构", "编译并行度", "跳过能力", "主要成本"],
        rows: [
          ["单模块", "低，全量编译", "推断最完整", "代码耦合，构建慢"],
          ["按层拆分", "中", "跨层类型可能退化", "依赖方向需要约束"],
          ["feature 加 api/impl", "高", "契约层需显式稳定", "样板与导航契约增多"],
          ["动态特性", "最高，按需下发", "同上，且有资源隔离", "安装体积与调试复杂度"],
          ["约定插件统一配置", "高", "统一编译器参数", "插件本身需要维护"],
        ],
      },
      {
        type: "h",
        text: "约定插件与版本对齐",
      },
      {
        type: "p",
        text: "模块一多，构建脚本的重复会迅速失控：每个模块都要声明 Kotlin、Compose、序列化、单元测试，稍有遗漏就出现「这个模块能编译、那个模块报错」的漂移。约定插件把这些配置收敛成一个可复用的插件，模块只声明「我是 Compose 库」或「我是 feature」，其余由插件注入。版本对齐同样重要：Compose 编译器插件与 Kotlin 版本强绑定，混用版本会出现难以理解的编译错误，甚至生成行为不一致的代码。把版本写进版本目录，由约定插件统一引用，是最省心的做法。还要注意编译器参数的一致性：稳定性配置、强跳过开关、Compose 目标版本这些选项一旦在模块间分叉，同一份代码在不同模块里会生成不同形状的产物，排查成本极高。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "用依赖图检查，而不是靠记忆",
        text: "feature 之间互相依赖是模块化最常见的腐蚀方式：先是为了复用一个小工具，后来变成两个 feature 直接引用彼此的页面。定期跑一次模块依赖图检查，把「feature 不得依赖 feature」写成脚本门禁，比在评审里靠人盯更可靠。",
      },
      {
        type: "h",
        text: "导航、资源与拆包",
      },
      {
        type: "p",
        text: "拆模块后有三处需要额外设计。导航：route 契约放在独立模块，feature 只依赖契约，宿主负责注册，避免 feature 之间产生编译依赖。资源：每个模块有自己的资源命名空间，跨模块引用要显式暴露，字符串与图片的归属要跟随使用方，而不是全部堆在 app 模块。依赖注入：模块自己声明绑定，宿主只负责聚合，避免一个巨大的 DI 模块知道所有实现。拆包到动态特性时还要考虑类加载与资源加载的边界，入口必须收敛到很少的几个类。feature 内部再按 api/impl 拆分时，api 只放路由契约与入口 composable 签名，impl 放页面与数据实现，宿主只依赖 api。模块化不是越细越好：过细的模块会让配置阶段与依赖解析的开销超过编译收益，也会逼出大量只为转发而存在的接口。判断粒度是否合适的标准，是模块能否独立编译、独立测试、独立预览。",
      },
      {
        type: "list",
        items: [
          "feature 之间直接依赖，改一个页面要重新编译半个工程",
          "跨模块模型没有声明稳定，拆完模块后列表开始掉帧",
          "稳定性配置文件写了可变类，界面停止更新却查不到原因",
          "各模块 Compose 编译器版本不一致，编译报错难以定位",
          "资源全部堆在 app 模块，feature 无法独立编译与预览",
          "动态特性里直接引用宿主实现类，拆包后运行期崩溃",
          "模块切得过碎，配置与依赖解析开销超过编译收益",
          "跨模块传递大量新建 lambda，稳定性语义依赖编译器版本",
        ],
      },
    ],
    interview: [
      {
        q: "为什么单模块里正常的 Compose 代码，拆成多模块后可能出现性能退化？",
        level: "高频",
        a: "Compose 编译器在编译每个模块时只能看到依赖的二进制接口，无法像同模块源码那样完整推断类型稳定性。跨模块模型若信息不足会被标为 unstable，参数不稳定会让调用方失去跳过能力，父层每次重组都重算子层。strong skipping 用引用比较缓解了大部分场景，但原地修改的对象因此不再触发更新。解决办法是显式标注稳定或用稳定性配置文件，而不是把模块合回去。",
      },
      {
        q: "stability configuration file 适合放哪些类？放了之后有什么责任？",
        level: "高频",
        a: "适合放被大量 composable 当作参数、且在多个模块间共享的不可变模型，例如金额、id 包装类型、只读的展示模型。写进去等于向编译器保证该类型的 equals 可靠、实例内容不会被原地修改。责任在于模型所有者：一旦类型变成可变，必须同步移除，否则界面会出现数据变了却不刷新的静默 bug。它不适合用来掩盖设计问题，例如把一个巨大的可变状态对象标成稳定。",
      },
      {
        q: "feature 的 api 与 impl 应该怎么切分？",
        level: "进阶",
        a: "api 模块只放跨 feature 需要的东西：路由契约、入口 composable 的函数签名、少量共享模型，依赖尽量少。impl 模块放页面实现、ViewModel、数据访问与资源，依赖 api 与基础设施。宿主只依赖 api 完成导航注册，运行时再加载 impl。这样 feature 之间没有编译依赖，可以独立编译、独立预览、独立测试，也为动态下发留出边界。切分时要克制，api 变大意味着耦合又回来了。",
      },
      {
        q: "多模块工程里，Compose 相关构建配置如何避免漂移？",
        level: "进阶",
        a: "用约定插件把 Kotlin、Compose、序列化、测试依赖与编译器参数集中声明，模块只声明自身类型，不重复写版本。版本统一放在版本目录里，由插件引用，确保 Compose 编译器与 Kotlin 版本严格对齐。再加一条 CI 检查：所有模块的编译参数与插件版本必须一致，出现分叉直接失败。这样新增模块的成本降到一行声明，也避免了「某个模块忘了开某个开关」的隐性差异。",
      },
      {
        q: "拆模块后构建时间反而变长，可能是什么原因？如何排查？",
        level: "系统",
        a: "常见原因有三类：模块粒度过细导致配置阶段开销超过编译收益；依赖图出现环或大面积交叉依赖，任务无法并行；注解处理与编译器插件在每个模块重复执行。排查时先看构建扫描，区分配置、执行与缓存命中，再看关键任务的并行度与增量命中率。优化方向是合并过碎模块、用 api 与 implementation 收敛依赖、把注解处理集中到必要的模块，并确保开启构建缓存与配置缓存。",
      },
      {
        q: "如何设计一条从单模块到多模块的渐进迁移路线？",
        level: "系统",
        a: "先做基础设施再拆业务：建立版本目录、约定插件、模块依赖检查，保证新模块天然合规。然后按依赖方向自底向上拆，先抽 core 与 design system，再抽 feature，最后处理导航与 DI 聚合。每一步都要能独立编译与运行，避免长时间的分支地狱。迁移期间用依赖图门禁阻止反向依赖，用截图与行为测试守住 UI 回归。完成标准不是模块数量，而是 feature 能独立编译、独立测试、独立预览。",
      },
    ],
    quiz: [
      {
        q: "stability configuration file 应该由谁维护？",
        options: [
          "由 Compose 编译器自动更新",
          "构建团队统一维护所有类",
          "模型所有者维护，模型变可变时同步移除",
          "由 CI 自动生成",
        ],
        answer: 2,
        explanation:
          "文件是对编译器的承诺，只有模型所有者知道 equals 与可变性；承诺失效时必须同步删除，否则会出现静默不刷新。",
      },
      {
        q: "strong skipping 对不稳定参数的处理方式是？",
        options: [
          "仍然每次重组",
          "用引用比较并记忆化 lambda",
          "直接跳过整个父级",
          "编译期报错",
        ],
        answer: 1,
        explanation:
          "它把比较从 equals 换成引用并缓存 lambda，缓解了漏跳过，但让原地修改的对象不再触发更新。",
      },
      {
        q: "约定插件与版本目录的关系是？",
        options: [
          "版本目录只能管理 Kotlin 版本",
          "约定插件会替代版本目录",
          "两者互斥，只能选一个",
          "约定插件引用版本目录，模块只声明自身类型",
        ],
        answer: 3,
        explanation:
          "版本目录集中声明版本，约定插件读取并注入；两者配合才能让新增模块只写一行声明。",
      },
    ],
  },

  {
    id: "compose-screenshot-testing",
    domainId: "jetpack",
    module: "质量与适配",
    title: "截图测试：把「看起来对」变成可回归的断言",
    subtitle: "像素回归能守住布局，但前提是渲染结果足够确定。",
    minutes: 42,
    difficulty: 2,
    tags: ["screenshot-test", "paparazzi", "roborazzi", "golden", "ci"],
    keyPoints: [
      "截图测试把 Compose 树渲染成位图并与基准图比对，守的是布局与视觉回归，不替代行为断言。",
      "Paparazzi 在 JVM 上用 layoutlib 渲染，快，但与真机在字体、阴影与裁剪上有差异；Roborazzi 走 Robolectric。",
      "稳定性来自固定设备参数、密度、Locale 与字体缩放，以及关闭动画、冻结时钟。",
      "阈值只能吸收抗锯齿差异，不能掩盖字体替换；CI 必须固定字体资源，并禁止自动更新基准图。",
      "截图与语义测试互补：截图管像素，语义管网关行为、无障碍与交互。",
    ],
    sections: [
      {
        type: "p",
        text: "UI 回归最难自动化的部分，是「看起来对不对」。语义测试能断言按钮存在、点击有回调，却看不出间距少了两像素、深色模式下文字与背景撞色。截图测试补上这一块：把界面渲染成位图，与仓库里的基准图逐像素比较，差异超过阈值就失败。它便宜、跑得快、覆盖广，但也有明确边界——它只能证明「和上次一样」，不能证明「这样是对的」，更不能替代交互与无障碍测试。把它放进正确的层，收益才成立。还有一层价值常被低估：截图测试是设计与工程的共同语言。评审时争论「这里是不是偏了」，一张 diff 图就能结束讨论；它把主观的视觉判断变成可复核的事实，也让设计规范的变更有了落地证据。",
      },
      {
        type: "h",
        text: "渲染管线与基准图",
      },
      {
        type: "p",
        text: "Compose 的截图测试有两种主流路径。Paparazzi 在 JVM 上用 layoutlib 渲染，不需要设备或模拟器，秒级出图，适合每个 PR 都跑；代价是渲染结果与真机存在差异，尤其是阴影、字体栅格化、裁剪与硬件加速相关的效果。Roborazzi 基于 Robolectric，能跑更接近 Android 运行时的代码，也可以与现有单元测试共存。无论哪条路径，基准图都要入库、要评审，更新基准图必须是一次显式的、可追溯的提交，而不是 CI 上自动覆盖。基准图的组织同样重要：按页面或组件分目录，文件名带上主题与状态，避免出现无法辨认的序号命名。录制任务应当幂等，同一份代码重复录两次结果一致，否则说明渲染条件还没有完全固定。",
      },
      {
        type: "code",
        title: "一个最小可用的截图用例",
        language: "kotlin",
        code: `class ProfileCardScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig.PIXEL_5,
        theme = "android:Theme.Material.Light.NoActionBar",
    )

    @Test
    fun profileCard_dark() {
        paparazzi.snapshot(name = "profile-card-dark") {
            AppTheme(darkTheme = true) {
                ProfileCard(name = "Lin", role = "Staff Engineer")
            }
        }
    }
}`,
      },
      {
        type: "p",
        text: "用例要显式声明渲染条件：设备尺寸、密度、主题、Locale、字体缩放。默认值在不同机器上可能不同，一旦默认值变化，基准图就会集体失配。时间与随机也是常见变量：把当前时间格式化成日期、用随机占位图、依赖网络图片，都会让结果不可重复。做法是把这些依赖注入成固定值，或用测试专用的假数据。断言失败时不要只看「差异百分比」，要看 diff 图：整体位移通常意味着字体或密度变了，局部色块往往是真的样式回归。另一个经验是给截图固定容器尺寸：wrapContent 的组件在不同内容下宽度不同，整图尺寸一变就全屏飘红。固定宽度、背景与内边距，能把差异集中在真正改动的地方；失败时先看尺寸再看像素，顺序反了会浪费很多时间。",
      },
      {
        type: "table",
        headers: ["方案", "运行环境", "速度", "主要偏差来源"],
        rows: [
          ["Paparazzi", "JVM 加 layoutlib", "秒级", "阴影、字体、硬件加速效果"],
          ["Roborazzi", "JVM 加 Robolectric", "较快", "部分原生绘制与动画"],
          ["仪器化截图", "真机或模拟器", "慢", "设备差异、系统版本"],
          ["设备农场", "多台真机", "很慢、贵", "覆盖广，但维护成本高"],
          ["Preview 截图测试", "Gradle 任务", "中等", "与预览渲染一致"],
        ],
      },
      {
        type: "h",
        text: "不稳定的来源",
      },
      {
        type: "p",
        text: "最常见的 flaky 来源是字体。CI 机器缺少应用使用的字体时会回退到系统字体，字宽变化导致整段文本重排，diff 看起来像布局炸了。解决办法是把字体随仓库提供，或在测试配置里显式加载，并锁定字体缩放比例。其次是动画与无限循环：骨架屏、呼吸灯、加载指示器每帧都在变，截图前必须冻结时钟或直接换成静态替身。第三是环境差异：同一份代码在不同 JDK、不同 layoutlib 版本下渲染结果可能不同，因此容器镜像与依赖版本也要锁定。第四是并发：多线程渲染或异步图片加载未完成就截图，结果取决于调度顺序。测试里应当禁用图片异步加载或换成同步假实现，把这些变量显式化之后，截图测试的稳定性会接近普通单元测试。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要在 CI 上自动更新基准图",
        text: "自动更新会让截图测试退化成「永远通过」：样式回归被静默接受，基准图逐渐偏离设计。正确流程是本地显式录制、人工审查 diff、单独提交基准图，CI 只负责比对。审查基准图的变更应当和审查代码一样认真，因为它就是视觉契约。另一个底线是不要用阈值掩盖问题：阈值只能吸收抗锯齿与渲染器差异，调大到能覆盖字体替换，就等于放弃了这层保护。",
      },
      {
        type: "h",
        text: "策略与治理",
      },
      {
        type: "p",
        text: "不要给每个组件都截图。优先覆盖三类：设计系统的原子组件在亮暗两套主题下的状态、关键页面的空态与错误态、曾经出过视觉事故的界面。状态矩阵比数量更重要：同一页面在加载、成功、空、错误、长文本、大字体下的表现，才是回归的高发区。运行成本上，把截图测试放在 PR 流水线，失败即阻断；把多设备、多语言的矩阵放到夜间任务，兼顾覆盖与速度。最后要为基准图建立归属，谁改样式谁更新，避免无人负责的陈旧图片。成本控制还有一个维度是时间：PR 上的截图测试要控制在分钟级，否则开发者会绕过它。把矩阵拆成快速集与完整集，快速集只保留最关键的状态，完整集放到夜间跑，是兼顾覆盖率与体验的常见做法。",
      },
      {
        type: "list",
        items: [
          "CI 缺少字体导致文本重排，diff 看起来像布局整体错位",
          "截图时动画仍在运行，每次结果都不一样",
          "基准图自动更新，视觉回归被静默接受",
          "用例没有固定 Locale 与字体缩放，换台机器就失败",
          "给每个组件都截图，维护成本超过收益",
          "只截图不审查 diff，基准图逐渐偏离设计稿",
          "异步图片未加载完成就截图，结果随时序变化",
          "截图容器使用 wrapContent，内容一变就全屏 diff",
        ],
      },
    ],
    interview: [
      {
        q: "截图测试能覆盖什么，不能覆盖什么？",
        level: "高频",
        a: "它能覆盖布局、间距、颜色、层级与主题切换带来的视觉回归，而且成本低、跑得快，适合每个 PR 都执行。它不能证明交互正确：点击是否触发回调、焦点顺序是否合理、TalkBack 是否能读出内容，都需要语义测试与无障碍测试。它也不能证明业务逻辑正确，截图里的数据是构造出来的。把它当作视觉层的回归网，与行为测试互补，而不是替代。",
      },
      {
        q: "Paparazzi 与 Roborazzi 怎么选？",
        level: "高频",
        a: "Paparazzi 直接在 JVM 上用 layoutlib 渲染，速度最快、依赖最少，适合设计系统组件与静态页面的高频回归；但它与真机渲染存在差异，复杂阴影、模糊与硬件加速效果可能不准。Roborazzi 基于 Robolectric，能运行更多 Android 运行时行为，适合需要真实资源加载或与现有单元测试集成的场景。选择依据是测试目标：追求速度与稳定选前者，追求更接近真机选后者，关键页面仍应保留少量真机截图。",
      },
      {
        q: "截图测试最常见的 flaky 原因有哪些？如何消除？",
        level: "进阶",
        a: "字体缺失导致回退与重排是第一大原因，解决方式是把字体随仓库提供并锁定字体缩放。动画与无限循环是第二类，截图前冻结时钟或替换成静态内容。第三是环境差异，包括 JDK、layoutlib、系统主题与 Locale，需要固定容器镜像与测试配置。第四是数据不确定，例如当前时间、随机数、网络图片，应该注入固定值。把这些变量全部显式化之后，截图测试的稳定性会接近普通单元测试。",
      },
      {
        q: "基准图的更新流程应该怎么设计？",
        level: "进阶",
        a: "基准图是视觉契约，更新必须显式且可审查。流程是：开发者本地运行录制任务生成新图，逐张查看 diff，确认变化符合设计意图，然后把图片与代码改动一起提交，并在 PR 描述里说明为什么变。CI 只做比对，绝不自动提交。评审者要像看代码一样看图片差异，尤其是间距与颜色的微小变化。基准图还应该有归属人与清理机制，页面下线时同步删除，避免仓库里堆积无人认领的图片。",
      },
      {
        q: "一个页面在本地截图通过、CI 上稳定失败，如何定位？",
        level: "系统",
        a: "先拿 CI 产出的 diff 图与本地对比，判断是整体位移还是局部色差：整体位移多半是字体或密度差异，局部色差多半是主题、颜色空间或渲染版本差异。再核对 CI 的 JDK、layoutlib、字体与 Locale 配置是否与本地一致，容器镜像是否被悄悄升级。必要时在 CI 里输出渲染参数与字体列表。修复方向是锁定环境、内置字体、显式声明所有渲染条件，而不是调大阈值把问题盖住。",
      },
      {
        q: "如何在团队里落地截图测试而不拖慢交付？",
        level: "系统",
        a: "先选高价值范围：设计系统组件与三条核心链路，控制在几十张图以内，保证 PR 阶段一分钟内跑完。把录制与审查流程写进文档，基准图与代码同 PR 提交，CI 只比对。再建立失败处理规范：先看 diff 图判断是预期变更还是回归，预期变更走录制，回归走修复，禁止直接调阈值。最后定期清理过期基准图，并为视觉事故补用例，让测试集随事故演进，而不是一次性铺开。",
      },
    ],
    quiz: [
      {
        q: "截图 diff 只有 0.2% 的像素不同，且集中在一个图标边缘，最合理的处理是？",
        options: [
          "确认是否为抗锯齿差异，再决定局部忽略或修样式",
          "删除这条截图用例",
          "直接更新基准图",
          "把阈值调到 5% 让它通过",
        ],
        answer: 0,
        explanation:
          "小面积边缘差异多半来自渲染器抗锯齿，应先确认来源；直接更新或调阈值都可能掩盖真实回归。",
      },
      {
        q: "Paparazzi 相比真机截图，主要优势是？",
        options: [
          "能覆盖 TalkBack 播报",
          "渲染结果与真机完全一致",
          "在 JVM 上运行，速度快且不需要设备",
          "可以测试点击交互",
        ],
        answer: 2,
        explanation:
          "速度与零设备依赖是它的价值，代价是与真机存在渲染差异；交互与无障碍不在它的覆盖范围内。",
      },
      {
        q: "截图测试与语义测试的关系是？",
        options: [
          "可以互相替代",
          "互补：截图管像素，语义管行为与无障碍",
          "语义测试更贵，所以优先截图",
          "截图测试能覆盖点击回调",
        ],
        answer: 1,
        explanation:
          "两者观察的层面不同：截图看渲染结果，语义看节点与交互，关键页面应当同时具备。",
      },
    ],
  },

  {
    id: "compose-baseline-profiles",
    domainId: "jetpack",
    module: "质量与适配",
    title: "Baseline Profiles：让首帧不再解释执行",
    subtitle: "Profile 不缩小包体，它只是告诉 ART 哪段代码值得提前编译。",
    minutes: 44,
    difficulty: 3,
    tags: ["baseline-profile", "macrobenchmark", "startup", "art", "r8"],
    keyPoints: [
      "Baseline Profile 是随 APK 下发的 AOT 编译提示，ART 在安装或后台编译时据此预编译热点方法。",
      "Compose 的收益集中在编译器生成的 composable、Modifier 链与重组路径，profile 必须覆盖真实交互而不是只有启动。",
      "生成依赖 Macrobenchmark 的 BaselineProfileRule 在受控设备上跑关键旅程，产出的规则要入库并随代码演进。",
      "验证要对比 CompilationMode.None 与 Partial 下的启动与帧指标，而不是看 profile 文件大小。",
      "Profile 会被 R8 重写，规则中的类名要能经受混淆；发布后用 ProfileInstaller 日志确认是否真正生效。",
    ],
    sections: [
      {
        type: "p",
        text: "Android 的应用代码默认以解释执行加 JIT 的方式运行，热点方法要跑够次数才会被编译成本地码。这意味着用户第一次打开页面、第一次滚动列表时，CPU 在做大量额外工作：解释字节码、采样热点、后台编译。Baseline Profile 把这一步提前到安装阶段，让 ART 在设备空闲时按 profile 里列出的方法做 AOT 编译。它不是银弹，不会让冷启动从两秒变成两百毫秒，但能把首帧与首次交互的解释开销削掉一大块，对 Compose 这种由大量小函数与 lambda 组成的框架尤其明显。它也不解决启动阶段的 IO、初始化与布局膨胀，那些要靠别的手段。把它当成编译策略的一环，而不是性能优化的全部；profiling 与 trace 仍然是用来看清瓶颈在哪的第一工具。",
      },
      {
        type: "h",
        text: "为什么 Compose 特别依赖 profile",
      },
      {
        type: "p",
        text: "Compose 生成的代码有两个特征：函数多而小，调用链深。一个页面可能由上百个 composable 与 Modifier 节点组成，每个都带 $composer 参数与位掩码判断，JIT 需要大量采样才能覆盖这些路径。更麻烦的是首次组合会触发 SlotTable 分配、Applier 变更、布局与绘制，热点分散在很多短函数上，JIT 的采样窗口很难一次命中。Baseline Profile 把这些方法一次性标出来，安装时就编译好，首帧因此少了大量解释与编译抖动。滚动同理：Lazy 列表的复用、测量与重组路径都在 profile 里，前几屏的帧率会明显更稳。这也解释了为什么低端机收益更大：解释执行比例更高、JIT 编译资源更紧张，提前编译省下的时间更可观；旗舰机上差距可能只有几个百分点，不代表 profile 没生效。",
      },
      {
        type: "code",
        title: "用 BaselineProfileRule 采集真实旅程",
        language: "kotlin",
        code: `@RunWith(AndroidJUnit4::class)
class BaselineProfileGenerator {
    @get:Rule
    val profileRule = BaselineProfileRule()

    @Test
    fun collect() = profileRule.collect(packageName = "com.example.app") {
        pressHome()
        startActivityAndWait()
        device.wait(Until.hasObject(By.text("Feed")), 5_000)
        repeat(3) {
            device.swipe(500, 1500, 500, 500, 10)
            device.waitForIdle()
        }
        device.findObject(By.text("Profile")).click()
        device.wait(Until.hasObject(By.text("Settings")), 3_000)
    }
}`,
      },
      {
        type: "p",
        text: "这段脚本是 profile 质量的来源：它走的路径越接近真实用户，覆盖的方法越有价值。只启动、不交互的 profile 只能优化首帧，滚动、点击、页面切换这些热点路径全部漏掉；相反，把所有页面都点一遍会让 profile 变大、安装编译时间变长，收益被摊薄。实践上按核心旅程组织，每个旅程一条 collect 脚本，分别覆盖冷启动、列表滚动、详情进入、搜索输入。脚本里要等待界面稳定再操作，否则采集到的调用栈可能落在动画中间，写入一堆无意义的临时方法。采集环境也要干净：关闭系统动画、固定亮度、清空后台，否则规则里会混入系统进程与桌面启动器的调用栈，白白增加编译量。",
      },
      {
        type: "table",
        headers: ["概念", "作用", "生效时机", "常见误区"],
        rows: [
          ["Baseline Profile", "安装时 AOT 编译热点方法", "安装或空闲维护", "以为能优化所有代码"],
          ["Startup Profile", "优化启动路径的组件", "安装时", "与 baseline 混为一谈"],
          ["JIT", "运行期采样热点并编译", "运行过程中", "首帧享受不到"],
          ["AOT", "预编译成本地码", "安装或后台", "包体与编译时间上升"],
          ["R8", "混淆与裁剪，重写类名", "构建期", "profile 规则因此失效"],
        ],
      },
      {
        type: "h",
        text: "生成、合并与验证",
      },
      {
        type: "p",
        text: "profile 的生成要在受控设备或 Gradle Managed Device 上跑，避免被其他进程干扰；采集完成后规则文件会写到指定目录，需要提交到仓库，并作为构建输入打进 APK。多模块工程要为每个 feature 提供自己的 profile 规则，最后由构建合并，否则只有主模块的路径被覆盖。验证方式是同一台设备上分别用 CompilationMode.None 与 Partial 跑 Macrobenchmark，比较冷启动的 timeToInitialDisplay 与滚动帧的 P90；差异显著才说明 profile 真正生效。只看文件大小或规则条数没有意义，那只能说明采集到了东西，不能说明它被用上了。另一个指标是安装时间与磁盘占用：profile 越大，安装时编译越久，首次启动反而可能变慢，需要在收益与成本之间取平衡，而不是无脑堆规则。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "profile 会被混淆改写，也会被设备差异稀释",
        text: "R8 会重命名类与方法，规则文件里的原始类名必须通过映射处理才能对应到最终产物，否则编译时静默忽略。不同芯片与系统版本的编译策略也不同，低端机上收益更大、旗舰机上可能不明显。评估时要按设备分层看数据，而不是用一台旗舰机的结果下结论。",
      },
      {
        type: "h",
        text: "线上度量与持续维护",
      },
      {
        type: "p",
        text: "profile 不是一次性产物。代码演进后热点会迁移，旧的规则逐渐失效，新页面又没有覆盖，收益会悄悄回落。做法是把采集脚本纳入 CI 的定期任务，每次大版本前重新生成并比对指标；发布后用 ProfileInstaller 的回调与日志确认编译状态，结合 Play Vitals 观察冷启动与 ANR 的变化。度量要区分首装与升级：升级安装的编译时机不同，收益表现也不一样。最后要把 profile 的维护责任写清楚，否则它会变成仓库里一个没人敢动的二进制文件。工程上建议把 profile 与性能基线一起版本化，每次发布记录指标，形成可回溯的趋势；没有趋势数据，就无法判断某次回退是新代码导致还是 profile 失效。",
      },
      {
        type: "list",
        items: [
          "只采集启动不采集交互，滚动与点击仍然解释执行",
          "profile 未随代码更新，热点迁移后收益回落",
          "规则被 R8 重写后未处理映射，编译时被静默忽略",
          "在受干扰的设备上采集，规则里混入大量无关方法",
          "用一台旗舰机的数据评估收益，忽略低端机差异",
          "profile 体积失控，安装编译时间抵消了启动收益",
          "采集设备上开着动画与后台应用，规则混入无关方法",
          "把 profile 当成启动优化全部，忽略初始化与 IO 成本",
        ],
      },
    ],
    interview: [
      {
        q: "Baseline Profile 到底做了什么？和直接把代码 AOT 编译有什么区别？",
        level: "高频",
        a: "它是一份方法列表，随 APK 下发，ART 在安装或空闲维护时按列表把这些方法编译成本地码，其余代码仍走解释与 JIT。全量 AOT 会把所有方法都编译，安装时间与磁盘占用都不可接受；profile 只挑热点，用很小的代价换取首帧与首次交互的体验。它不改变代码逻辑，也不减小包体，本质是把编译时机从运行期提前到安装期。",
      },
      {
        q: "为什么 Compose 应用从 profile 中获益特别明显？",
        level: "高频",
        a: "Compose 生成的代码函数多、粒度细、调用链深，组合、测量、绘制路径上散布着大量短方法，JIT 需要足够采样才能覆盖。首帧恰恰发生在采样还没积累起来的时候，于是大量解释执行与编译抖动集中爆发。profile 把这些方法提前编译，首帧与首次滚动就不用等预热。反过来说，如果 profile 只覆盖启动不覆盖滚动，收益就只兑现一半。",
      },
      {
        q: "如何生成一份高质量的 profile？",
        level: "进阶",
        a: "用 BaselineProfileRule 在受控设备上跑真实用户旅程：冷启动到首屏可见、列表滚动若干屏、进入详情、搜索输入。脚本要等待界面稳定再操作，避免采集到动画中间态。按核心旅程拆成多条用例，分别采集再合并。多模块工程让每个 feature 提供自己的规则，由构建统一合并。采集完成后把规则入库，作为构建输入，并在 CI 里定期重跑，保证热点迁移后仍然有效。",
      },
      {
        q: "怎么验证 profile 真的生效了，而不是只生成了一个文件？",
        level: "进阶",
        a: "用 Macrobenchmark 在同一台设备上对比 CompilationMode.None 与 Partial：冷启动看 timeToInitialDisplay，滚动看帧时长 P90 与丢帧率。若差异明显，说明 profile 覆盖到了关键路径；若没有差异，可能是规则未被打进 APK、被 R8 改写后失配，或采集的路径与测试路径不一致。发布后还可以通过 ProfileInstaller 的回调与日志确认编译状态，并结合线上启动指标观察。",
      },
      {
        q: "线上冷启动指标没有改善，怀疑 profile 没生效，如何系统排查？",
        level: "系统",
        a: "先确认 APK 里是否包含 profile 资产，以及构建是否把它作为输入传给打包流程；再检查 R8 映射后类名是否仍能匹配，规则是否被裁剪。接着在受控设备上用 Partial 与 None 对比，排除设备与系统编译策略的干扰。若实验室有效而线上无效，要看升级安装比例、后台编译窗口是否被系统限制，以及是否被省电策略打断。逐层排除后再决定是补采集还是改打包流程。",
      },
      {
        q: "如何把 profile 的维护变成可持续的工程实践？",
        level: "系统",
        a: "把采集脚本当成测试代码维护，跟着功能一起演进；在 CI 里设置定期任务重新采集并产出指标报告，版本发布前比对基线。明确责任人，规则文件变更需要评审。把 profile 覆盖率纳入性能门禁：关键旅程必须有对应脚本，指标回退则阻断发布。最后定期清理失效规则，避免文件无限膨胀。这样 profile 才不会退化成一次性交付物。",
      },
    ],
    quiz: [
      {
        q: "Macrobenchmark 中把 CompilationMode 设为 None 的目的是？",
        options: [
          "让测试运行得更快",
          "模拟没有 profile 的表现，作为对照基线",
          "关闭所有编译以测试解释器极限",
          "禁用 R8 混淆",
        ],
        answer: 1,
        explanation:
          "None 表示不预编译，用来对比 Partial 下的指标；差异才说明 profile 真的改变了执行方式。",
      },
      {
        q: "下列哪项最可能削弱 profile 的长期收益？",
        options: [
          "在低端机上验证收益",
          "使用受控设备采集",
          "采集脚本覆盖冷启动与滚动",
          "代码演进后未重新采集，热点已经迁移",
        ],
        answer: 3,
        explanation:
          "profile 是对某一版代码的热点快照，热点迁移后旧规则逐渐失效，需要定期重采并比对指标。",
      },
      {
        q: "profile 体积失控，最直接的代价是？",
        options: [
          "安装时编译时间与磁盘占用上升，抵消部分收益",
          "ART 会拒绝加载",
          "APK 体积反而变小",
          "每次启动都要解析列表，启动变慢",
        ],
        answer: 0,
        explanation:
          "规则越多，安装期编译越久、占用越大；profile 要在覆盖度与成本之间取平衡，而不是越多越好。",
      },
    ],
  },

  {
    id: "compose-gestures",
    domainId: "jetpack",
    module: "质量与适配",
    title: "手势冲突与嵌套滚动：谁拥有这一次按下",
    subtitle: "一次手势只能有一个主人，冲突的本质是所有权没有谈清楚。",
    minutes: 43,
    difficulty: 3,
    tags: ["pointerInput", "gesture", "nested-scroll", "slop", "touch-target"],
    keyPoints: [
      "一次手势从 down 到 up 由同一个 gesture 循环拥有，awaitEachGesture 保证它不被重组打断。",
      "touch slop 决定何时算拖动，速度追踪决定松手后的惯性，事件消费决定父容器还能不能收到。",
      "事件分发有 Initial、Main、Final 三个阶段，默认在 Main 从叶到根；要抢在父容器之前处理就用 Initial。",
      "嵌套滚动交给 nestedScroll 连接按 pre 与 post 分配剩余距离，不要在 pointerInput 里手写父容器偏移。",
      "手势要留退路：触摸目标不小于 48dp，滑动手势要提供可点击的替代路径。",
    ],
    sections: [
      {
        type: "p",
        text: "手势问题的表象是「滑不动」或「两个都能滑」，本质是所有权没有定义清楚。一次按下从 down 开始，到 up 或 cancel 结束，这段时间里事件会沿着树分发，谁先处理、谁消费、谁放弃，决定了最终行为。Compose 把这套流程暴露成 pointerInput 与 nestedScroll 两层：前者管一次手势的识别与消费，后者管滚动距离在父子之间的分配。理解这两层的边界，比记住一堆 Modifier 名字更有用，因为冲突往往不是 API 用错，而是所有权在两层之间被重复声明。还有一层是时序：down 之后、判定之前事件仍在分发，父容器可能已经开始滚动，等子层想接管时距离已经被吃掉一部分。手势设计要接受这种竞争，并在判定完成的那一刻立刻明确所有权，而不是含糊地各让一半。所有识别器最终跑在同一条分发链上，先注册的不一定先拿到，消费与所处的阶段才是决定顺序的因素。",
      },
      {
        type: "h",
        text: "一次手势的所有权",
      },
      {
        type: "p",
        text: "pointerInput 的 block 是挂起函数，detectTapGestures 与 detectDragGestures 都是封装好的循环；需要组合多个识别器或自定义判定时，用 awaitEachGesture，它保证一次手势从 down 到 up 被完整处理，不会因为重组在中途重启。拖动要处理三件事：越过 touch slop 才算拖动，否则会被误判为点击；用 VelocityTracker 采样速度，松手后据此做惯性；在合适的时机 consume 事件，阻止父容器同时响应。三者缺一，手感就会变得粘滞或抖动。速度追踪尤其影响观感：采样点太少或时间戳来源不对，计算出的速度会失真，惯性要么冲过头要么立刻停住。多指场景要按 pointer id 分别追踪，混在一起算会得到无意义的速度，表现为两指同时滑动时页面乱飞。松手速度超过阈值时用 animateDecay 接住，比手动拟合曲线自然得多，也更容易与系统手势保持一致。",
      },
      {
        type: "code",
        title: "自定义拖动：slop、速度与消费",
        language: "kotlin",
        code: `Modifier.pointerInput(Unit) {
    awaitEachGesture {
        val down = awaitFirstDown(requireUnconsumed = false)
        val slop = viewConfiguration.touchSlop
        var dragged = false
        var offsetX = 0f

        val tracker = VelocityTracker()
        tracker.addPosition(down.uptimeMillis, down.position)

        while (true) {
            val event = awaitPointerEvent()
            val change = event.changes.firstOrNull { it.id == down.id } ?: break
            tracker.addPosition(event.changes.first().uptimeMillis, change.position)
            offsetX += change.positionChange().x

            if (!dragged && abs(offsetX) > slop) dragged = true
            if (dragged) change.consume()

            if (change.changedToUpIgnoreConsumed()) break
        }

        if (dragged) {
            val velocity = tracker.calculateVelocity().x
            onDragEnd(offsetX, velocity)
        }
    }
}`,
      },
      {
        type: "p",
        text: "这段代码把三个决策点摊开了：slop 之前不消费，父容器仍有机会接管；越过 slop 之后才 consume，明确所有权；松手时把位移与速度一起回调，让动画做惯性。真实项目里更推荐用 draggable 或 transformable，它们已经处理好 slop、轴锁定与松手速度；嵌套滚动仍要自己用 nestedScroll 连接，别指望它们代劳。只有多指变换、复杂判定或需要组合多个识别器时，才值得下到 pointerInput 手写循环，而此时要特别注意事件 id：多指场景下必须跟踪同一根手指，否则会出现「拖到一半换手」的诡异行为。封装 API 的另一个好处是可组合：draggable 与 clickable 可以共存，框架会按优先级与 slop 协调；手写 pointerInput 时这些协调要自己做，漏掉一个就会出现点击与拖动抢事件。",
      },
      {
        type: "table",
        headers: ["API", "识别什么", "是否处理 slop", "典型场景"],
        rows: [
          ["detectTapGestures", "点击、长按、双击", "不涉及", "按钮、卡片点击"],
          ["detectDragGestures", "拖动位移", "是", "简单拖拽"],
          ["draggable", "单轴拖动与速度", "是", "滑动删除、抽屉"],
          ["transformable", "缩放、旋转、平移", "是", "图片查看器"],
          ["nestedScroll", "滚动距离分配", "不涉及", "折叠标题、嵌套列表"],
        ],
      },
      {
        type: "h",
        text: "嵌套滚动的距离分配",
      },
      {
        type: "p",
        text: "嵌套滚动的核心是一个问题：子容器滚到边界后，剩下的距离给谁。nestedScroll 用 NestedScrollConnection 描述这个分配：onPreScroll 在子容器消费之前调用，父层可以先拿走一部分；onPostScroll 在子容器消费之后调用，父层拿走剩余部分；onPreFling 与 onPostFling 处理惯性。折叠标题栏就是典型用法：列表上滑时先由父层收起头部，收完之后子列表才开始滚动。不要在 pointerInput 里手动改父容器的偏移，那会绕过嵌套滚动协议，导致惯性断裂与边界抖动。post 阶段还要注意不要重复消费：父层拿走剩余距离后应如实返回 consumed，否则子层会以为还有距离可滚，出现回弹抖动。惯性阶段同理，preFling 与 postFling 要成对处理，否则收起动画会和列表惯性打架。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "无条件 consume 会让兄弟识别器永远收不到事件",
        text: "consume 是排他的声明，一旦消费，同一手势里的其他识别器就看不到这个事件。常见错误是在 down 阶段就 consume，导致点击、长按、双击全部失效。正确做法是只在确认所有权之后消费，例如越过 slop、判定为拖动之后，再把后续事件标记为已消费。",
      },
      {
        type: "h",
        text: "冲突排查与可达性",
      },
      {
        type: "p",
        text: "横向 Pager 里嵌纵向列表是最常见的冲突场景：两个方向不同，理论上互不干扰，但如果内层错误地消费了所有事件，外层的滑动就会失效。排查时先确认每个识别器的方向与消费时机，再用最简复现逐层剥离 Modifier，定位是谁先消费。另一个易忽略的点是可访问性：纯手势操作对无法精确滑动的用户不友好，触摸目标至少 48dp，并为滑动提供按钮替代。手势可以提升效率，但不应该是完成任务的唯一方式。排查冲突还有一个低成本手段：把可疑的 Modifier 逐个注释，二分定位。手势问题往往不是单个 API 用错，而是两三个 Modifier 的消费顺序叠加，二分比通读文档更快，也更容易留下最小复现。",
      },
      {
        type: "list",
        items: [
          "在 down 阶段就 consume，点击与长按识别器全部失效",
          "越过 slop 之前就开始位移，轻微抖动被当成拖动",
          "在 pointerInput 里手写父容器偏移，破坏嵌套滚动协议",
          "多指场景不追踪事件 id，拖动中途换手指",
          "滑动删除没有提供按钮替代，无障碍用户无法操作",
          "触摸目标小于 48dp，误触率高且不符合规范",
          "在 onPostScroll 中消费了距离却没有返回 consumed，子层反复回弹",
          "把 draggable 与手写 pointerInput 叠加，两个识别器同时抢事件",
        ],
      },
    ],
    interview: [
      {
        q: "Compose 的手势识别为什么要用 awaitEachGesture，而不是自己写 while 循环？",
        level: "高频",
        a: "awaitEachGesture 保证一次手势从第一个 down 到最后一个 up 或 cancel 被完整处理，即使中途发生重组也不会重启循环。自己写 while 循环时，重组可能取消协程并重新启动，导致手势被截断，出现拖动到一半失效的现象。它还统一了多指场景的边界处理。需要组合多个识别器时，它提供了清晰的嵌套语义，比裸循环更容易推理。",
      },
      {
        q: "touch slop 与事件消费分别解决什么问题？",
        level: "高频",
        a: "slop 是判定阈值：手指移动超过这个距离才被认为是拖动，之前的微小抖动仍按点击处理，避免误触。消费是所有权声明：一旦 consume，同一手势里的其他识别器就收不到这个事件，父容器也不会再滚动。两者配合决定手感：slop 之前不消费，给父容器机会；越过 slop 后消费，明确由我处理。只在确认所有权之后消费，是无冲突手势设计的基本原则。",
      },
      {
        q: "嵌套滚动中 pre 与 post 分别适合做什么？",
        level: "进阶",
        a: "onPreScroll 在子容器消费之前调用，适合让父层先拿走一部分距离，例如折叠标题栏在列表滚动前先收起。onPostScroll 在子容器消费之后调用，适合处理子容器滚到边界后的剩余距离，例如列表到底后继续上拉触发加载更多。onPreFling 与 onPostFling 对应惯性阶段，用于让父层的折叠动画与子列表的惯性衔接。选择 pre 还是 post，取决于你希望父层优先还是兜底。",
      },
      {
        q: "横向 Pager 内嵌纵向列表，什么情况下会互相干扰？",
        level: "进阶",
        a: "方向不同时理论上由各自的识别器按轴锁定，互不干扰。干扰通常来自错误消费：内层无条件 consume 所有事件，外层就收不到横向滑动；或者外层在 down 阶段就抢走事件，内层滚动失效。另一种情况是斜向滑动，两个识别器都可能认为自己该处理，取决于谁先越过 slop。排查时先确认消费时机，再用最简布局逐层剥离 Modifier 定位来源。",
      },
      {
        q: "线上反馈「滑动删除经常滑不动」，如何定位？",
        level: "系统",
        a: "先确认是识别问题还是性能问题：在低端机上录屏并观察是否有掉帧，掉帧会让位移采样稀疏，松手速度计算异常。再检查手势实现是否在 down 阶段消费、是否正确处理 slop、是否与父容器滚动冲突。用最简复现剥离 Modifier，逐个排除。修复后在不同刷新率与不同尺寸的设备上各测一次，因为 slop 与速度阈值都与密度相关。最后补一条仪器化测试，模拟慢速与快速滑动两种手势。",
      },
      {
        q: "如何为手势交互建立可访问性规范？",
        level: "系统",
        a: "三条底线：所有手势操作都要有非手势的替代入口，例如滑动删除同时提供菜单按钮；触摸目标不小于 48dp，间距足够避免误触；操作结果要有语义反馈，让 TalkBack 能播报状态变化。设计评审时把这三条作为检查项，测试里用无障碍扫描工具验证。手势是效率增强，不是唯一路径，这条原则能避免大多数无障碍问题。",
      },
    ],
    quiz: [
      {
        q: "draggable 相比手写 pointerInput，优势不包括？",
        options: [
          "自动处理轴锁定与速度",
          "自动接入嵌套滚动",
          "自动生成无障碍语义",
          "自动处理 touch slop",
        ],
        answer: 2,
        explanation:
          "这三个「自动」都是 draggable 提供的，但语义与无障碍仍需显式声明；手势本身不会生成描述。",
      },
      {
        q: "多指缩放时把不同手指的速度混在一起计算，会怎样？",
        options: [
          "得到无意义的速度，动画乱飞",
          "自动识别为双击",
          "速度更准确",
          "手势更灵敏",
        ],
        answer: 0,
        explanation:
          "速度必须按 pointer id 分别追踪，混算得到的值没有物理意义，惯性阶段会表现失控。",
      },
      {
        q: "触摸目标小于 48dp，主要问题是？",
        options: [
          "增加重组次数",
          "误触率高，且不满足无障碍规范",
          "无法被 TalkBack 读取",
          "一定导致崩溃",
        ],
        answer: 1,
        explanation:
          "48dp 是可点击区域的下限，过小会让精细操作困难的用户频繁误触；这与重组、崩溃无关。",
      },
    ],
  },

  {
    id: "compose-window-insets",
    domainId: "jetpack",
    module: "质量与适配",
    title: "WindowInsets：edge-to-edge 之后谁来让位",
    subtitle: "内容画到系统栏后面只是第一步，让出安全区是另一件事。",
    minutes: 41,
    difficulty: 2,
    tags: ["window-insets", "edge-to-edge", "ime", "scaffold", "foldable"],
    keyPoints: [
      "enableEdgeToEdge 只让内容延伸到系统栏后面，不会自动避让；避让要显式消费 insets。",
      "safeDrawing 合并系统栏、IME 与刘海，safeContent 再加上手势区；imePadding 只处理键盘，用途各不相同。",
      "Insets 沿树向下传递并且可以被消费，父层 consumeWindowInsets 之后子层就读不到。",
      "Scaffold 默认消费 contentWindowInsets 并通过 paddingValues 交还，混用 padding 与 insets 会重复让位。",
      "键盘动画、多窗口与折叠屏会让 insets 动态变化，输入框要用 imePadding 配合 BringIntoView 保证可见。",
    ],
    sections: [
      {
        type: "p",
        text: "从 Android 15（targetSdk 35）开始，edge-to-edge 成为默认行为，应用内容会绘制到状态栏与导航栏后面。很多团队的第一反应是给根布局加一层 padding，结果在键盘弹出、横屏、折叠屏展开时全部错位。问题在于 insets 不是一个固定数值，而是随窗口状态动态变化的一组区域；它也不是全局配置，而是沿组合树向下传递、可被消费的值。理解「谁消费、谁让位、谁不该重复让位」，比记住几个 padding 修饰符更重要。还有一个历史包袱：很多存量页面是在非 edge-to-edge 时代写的，根布局默认从状态栏下方开始，迁移时只加 enableEdgeToEdge 而没改布局，内容会立刻上移。迁移应当按页面推进，先把根容器换成会消费 insets 的 Scaffold，再逐块检查自定义栏位，最后删掉写死的系统栏高度。另一个常见误解是 insets 等于状态栏高度，实际上它描述的是窗口与系统区域的关系，同一个界面在分屏、悬浮窗与全屏下的值并不相同。",
      },
      {
        type: "h",
        text: "edge-to-edge 到底改变了什么",
      },
      {
        type: "p",
        text: "enableEdgeToEdge 做的是两件事：把系统栏设成透明，并允许窗口内容延伸到系统栏区域。它不会替你避让，也不会改变布局约束。于是状态栏文字可能与标题重叠，导航条可能盖住底部按钮。要让位，需要读取 WindowInsets 并把它转成 padding 或 margin。Compose 提供了 safeDrawing、safeContent、systemBars、displayCutout、ime 等类型，safeDrawing 是系统栏、IME 与刘海的并集，适合做整页避让；safeContent 再把 safeGestures 并进来；imePadding 只关心键盘，适合输入区域。这些类型可以组合，也可以被消费：safeDrawing 已经包含 ime，嵌套使用时 imePadding 只会拿到尚未被消费的剩余部分，因此不会重复让位。判断用哪个，先问这块内容需要躲开什么；读到的值要用 toPadding 或 asPaddingValues 转成布局参数，而不是自己拿 px 换算 dp。",
      },
      {
        type: "code",
        title: "edge-to-edge 下的标准骨架",
        language: "kotlin",
        code: `class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge()
        super.onCreate(savedInstanceState)
        setContent {
            AppTheme {
                Scaffold(
                    modifier = Modifier.fillMaxSize(),
                    contentWindowInsets = WindowInsets.safeDrawing,
                ) { innerPadding ->
                    LazyColumn(
                        modifier = Modifier.fillMaxSize(),
                        contentPadding = innerPadding,
                    ) {
                        items(50) { Text("row " + it, Modifier.padding(16.dp)) }
                    }
                }
            }
        }
    }
}

@Composable
fun CommentBar(modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().imePadding().navigationBarsPadding()) {
        TextField(value = "", onValueChange = {}, modifier = Modifier.weight(1f))
    }
}`,
      },
      {
        type: "p",
        text: "这段代码的关键是让 insets 只被消费一次。Scaffold 把 safeDrawing 转成 innerPadding 交给内容，内容用 contentPadding 而不是 padding，使背景与分隔线延伸到底部系统栏，滚动内容本身却不会被导航条遮挡。底部输入栏单独用 imePadding 与 navigationBarsPadding，是因为它需要跟随键盘上移，而列表不需要。如果 Scaffold 已经消费了 safeDrawing，子层再调 navigationBarsPadding 就会重复让位，表现为底部多出一条空白。contentPadding 与 padding 的区别正在这里：前者把留白放进滚动内容内部，后者把整个列表往里推，滚动区域变小，视觉上出现一条永远不滚动的空白带。沉浸式背景这类需求应当按元素分别避让，而不是在根布局统一加 padding。",
      },
      {
        type: "table",
        headers: ["Insets 类型", "包含什么", "典型用途", "注意"],
        rows: [
          ["safeDrawing", "系统栏、IME、刘海", "整页避让", "范围大，容易过度留白"],
          ["safeContent", "safeDrawing 加上手势区", "同时避开视觉与手势重叠", "比 safeDrawing 更大"],
          ["systemBars", "状态栏与导航栏", "自定义栏位", "不含键盘与刘海"],
          ["ime", "软键盘区域", "输入框上移", "需要用 imePadding 读取"],
          ["displayCutout", "刘海与挖孔", "全屏与横屏", "部分设备与 systemBars 重叠"],
        ],
      },
      {
        type: "h",
        text: "消费、重复让位与嵌套",
      },
      {
        type: "p",
        text: "Insets 是可以被消费的：父层调用 consumeWindowInsets 之后，子树读到的值会被扣减，从而避免重复让位。Scaffold、TopAppBar、BottomAppBar 都会做这件事，所以把它们组合使用时通常不需要再手动加 padding。问题往往出在自定义容器：自己写了一层栏位，又把整页包在 Scaffold 里，两边各让一次，界面就多出双倍留白。排查方法是在可疑层级打印 WindowInsets 的值，确认在哪一层被扣减，而不是靠肉眼猜。还有一个隐蔽的重复消费：父层 windowInsetsPadding(safeDrawing) 之后子层又 safeDrawingPadding，后者的值已被扣减，通常表现为留白消失而不是加倍，于是有人再加固定 dp 补回来，越改越乱。正确的心智模型是 insets 是预算，花掉就少了，每层只处理自己负责的区域，并把剩余部分明确交给下一层。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "padding 与 insets 混用是最常见的双倍留白",
        text: "给根布局加固定 padding，再用 navigationBarsPadding，等于让两次。固定值在键盘弹出、横屏、折叠屏展开时都会失效，因为它假设系统栏高度不变，而手势导航与折叠形态都会改变这个高度。正确做法是全链路使用 insets，只有内容内边距才用 dp。",
      },
      {
        type: "h",
        text: "键盘、多窗口与折叠屏",
      },
      {
        type: "p",
        text: "键盘是最容易出错的部分。adjustResize 与 edge-to-edge 的组合在不同 API 级别行为不同，有的版本会在键盘弹出时缩小窗口，有的只更新 insets；依赖窗口 resize 做布局，会在部分设备上出现输入框被遮挡。稳妥做法是用 imePadding 跟随键盘高度，并让输入框在获得焦点时通过 BringIntoView 滚入可视区。多窗口与折叠屏则要求布局对 insets 的变化做出响应：分屏时系统栏位置会变，折叠态与展开态的可用区域也不同，固定 dp 的假设几乎必然失效。输入法还有个细节：键盘高度在动画过程中是渐变的，imePadding 会跟随这个动画，若外层同时有手写的键盘高度监听，两者会打架，表现为输入栏跳动。多窗口下还要考虑焦点变化，配置变更时 insets 会重新计算，布局必须响应而不是缓存首帧的值。输入框还要避免被导航条遮挡：imePadding 与 navigationBarsPadding 叠加时，键盘弹出后后者通常已为 0，不会重复让位，这正是按区域组合而不是整体相加的好处。",
      },
      {
        type: "list",
        items: [
          "根布局写死状态栏高度的 padding，换机型后错位",
          "Scaffold 已消费 safeDrawing，子层又 navigationBarsPadding",
          "输入框只依赖 adjustResize，键盘弹出时被遮挡",
          "横屏与折叠屏下沿用竖屏的固定留白",
          "Dialog 与 Popup 未处理 insets，内容被系统栏裁切",
          "列表用 padding 而不是 contentPadding，最后一项被导航条盖住",
          "自己监听键盘高度再叠加 imePadding，输入栏跳动",
          "在首帧缓存 insets 值，折叠屏展开后仍用旧的留白",
        ],
      },
    ],
    interview: [
      {
        q: "enableEdgeToEdge 之后，为什么内容会和系统栏重叠？",
        level: "高频",
        a: "因为它只做两件事：系统栏透明、允许内容延伸到系统栏区域。它不会自动给内容加避让，布局仍然从窗口左上角开始。要与系统栏共存，必须显式读取 WindowInsets 并转成 padding，或者使用会替你消费 insets 的容器如 Scaffold。重叠本身不是 bug，而是 edge-to-edge 的预期行为，问题在于没有做避让。",
      },
      {
        q: "safeDrawing 与 imePadding 应该怎么选？",
        level: "高频",
        a: "safeDrawing 是系统栏、IME 与刘海的并集，适合整页避让，保证内容不被任何会遮挡它的系统区域盖住。imePadding 只处理键盘，适合底部输入栏这类需要跟随键盘上移、但不需要为状态栏留白的区域。整页用 safeDrawing、输入区叠加 imePadding 是常见组合。若整页都用 safeDrawing，键盘弹出时页面会整体压缩，未必是想要的效果。",
      },
      {
        q: "什么是 insets 的消费？为什么会出现双倍留白？",
        level: "进阶",
        a: "insets 沿树向下传递，父层可以声明自己已经处理了某部分区域，子树读到的值相应扣减。Scaffold 与系统栏组件都会消费。双倍留白通常是因为父层已经消费，子层又手动加了一次 padding，或者根布局用了固定 dp 再叠加 insets 修饰符。排查时在关键层级打印 insets 值，确认扣减发生在哪一层，比反复试 padding 更快。",
      },
      {
        q: "键盘弹出时输入框被遮挡，可能有哪些原因？",
        level: "进阶",
        a: "常见原因有三类：只依赖 adjustResize 而没有处理 ime insets，部分系统版本不会缩小窗口；输入框所在的滚动容器没有跟随 insets 调整，焦点落在可视区之外；外层容器消费了 insets 但内层又用了固定高度。解决方式是 imePadding 加 BringIntoView，让焦点元素滚入可视区，并在不同 API 级别与输入法上验证。",
      },
      {
        q: "折叠屏展开后布局错位，如何从 insets 角度排查？",
        level: "系统",
        a: "先确认错位是留白问题还是尺寸问题：折叠态与展开态的可用宽高、系统栏位置、摄像头挖孔都可能变化。在两种状态下分别打印 safeDrawing 与 displayCutout 的值，检查是否有写死的 dp 假设。再看布局是否使用了固定宽高比或绝对定位，这些在尺寸突变时最容易失效。修复方向是用 insets 驱动留白、用约束驱动尺寸，并在两种形态下各跑一遍截图测试。",
      },
      {
        q: "如何为 edge-to-edge 建立统一的工程规范？",
        level: "系统",
        a: "先定义消费层级：由 Scaffold 或自定义根容器统一消费 safeDrawing，业务页面只使用交还的 paddingValues，禁止在页面内再叠加 insets 修饰符。再提供封装好的输入栏组件，内置 imePadding 与 BringIntoView。测试上覆盖键盘弹出、横屏、折叠屏、多窗口四种状态，用截图比对留白。最后在评审清单里加上「是否出现固定系统栏高度」这一条，把规范变成可检查项。",
      },
    ],
    quiz: [
      {
        q: "safeContent 比 safeDrawing 多包含了什么？",
        options: [
          "displayCutout",
          "captionBar",
          "IME 区域",
          "safeGestures，即系统手势与可点击元素占用的区域",
        ],
        answer: 3,
        explanation:
          "safeContent 是 safeDrawing 与 safeGestures 的并集，同时避免视觉遮挡与手势冲突；IME 与刘海已经在 safeDrawing 里。",
      },
      {
        q: "列表最后一项被导航条遮住，最可能的原因是？",
        options: [
          "使用了 contentPadding",
          "用了 padding 而不是 contentPadding，或未消费导航栏 insets",
          "Scaffold 未设置 contentWindowInsets",
          "列表没有设置 key",
        ],
        answer: 1,
        explanation:
          "padding 把整个列表往里推，滚动内容仍可能落到系统栏下；contentPadding 把留白放进内容内部才正确。",
      },
      {
        q: "insets 在组合树中的传递方式是？",
        options: [
          "只在首帧计算，之后不变",
          "全局单例，任何层级读到的值都相同",
          "沿树向下传递，并可被父层消费",
          "只能由 Activity 读取一次",
        ],
        answer: 2,
        explanation:
          "它是逐层传递且可扣减的预算，父层消费后子层读到剩余值；也正因如此，它能随窗口状态动态变化。",
      },
    ],
  },

];

// 每个主题 5 题，与 keyPoints[0..4] 一一对应；
// chapter 指向 sections 中第几个 h 标题（0 基），每个 chapter 至少命中一次。
// 题目只考机制、失效方式与取舍。
export const JETPACK_PLUS_CHECKS = {
  "compose-remember-keys": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "同一次重组中，Composer 判断某个 remember 所在的 group 能否复用，依据是什么？",
      options: [
        "变量名与声明类型是否与上次一致",
        "调用点的结构身份，即源码位置哈希与同级调用序号",
        "初始化 lambda 的返回值是否 equals 上次结果",
        "父 composable 本轮是否被跳过",
      ],
      answer: 1,
      explanation:
        "remember 按位置记忆，运行期没有变量名；group key 由源码位置与同级序号生成，匹配上就复用槽位，匹配不上才重建。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "remember(key) 的 key 从一个值变为另一个值后，会发生什么？",
      options: [
        "旧值继续保留，直到 lambda 再次被执行",
        "抛出 IllegalStateException，提示 key 冲突",
        "旧值被丢弃，初始化 lambda 重新执行得到新值",
        "只有 lambda 返回值也变化时才会重建",
      ],
      answer: 2,
      explanation:
        "key 表达的是身份，不相等即视为新缓存：旧值丢弃、lambda 重跑，而不是等返回值变化才更新。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "列表项内部保存选中状态，且要求重排后状态跟着数据走，最可靠的做法是？",
      options: [
        "用 key(item.id) 包住 remember，或给 items 传入稳定 key",
        "把 remember 提到列表外部，按迭代顺序索引",
        "用 itemsIndexed 的下标作为 remember 的 key",
        "把选中状态存进全局单例，页面退出时清空",
      ],
      answer: 0,
      explanation:
        "下标与迭代位置都不表达数据身份；key(item.id) 或 items(key) 才能让槽位随数据移动，避免重排后串状态。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "把 200KB 的图片对象放进 rememberSaveable，最可能的线上后果是？",
      options: [
        "系统自动压缩图片后保存",
        "进程重建后图片丢失但不报错",
        "Compose 编译器直接拒绝该调用",
        "SavedState 超过 Binder 限制，抛 TransactionTooLargeException",
      ],
      answer: 3,
      explanation:
        "SavedState 通过 Bundle 跨进程传递并受事务大小限制，大对象应当只保存 id 或 Uri，重建后重新加载。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "LaunchedEffect 只启动一次，但需要调用最近一次传入的回调，正确写法是？",
      options: [
        "把回调作为 LaunchedEffect 的 key，变化时重启协程",
        "在协程里保存首次捕获的 lambda 并重复使用",
        "用 rememberUpdatedState 保存回调，在协程内部读取",
        "把回调提升为全局变量，由页面赋值",
      ],
      answer: 2,
      explanation:
        "rememberUpdatedState 提供稳定引用与最新值：协程不重启也能拿到新 lambda；把回调当 key 会导致每次重组都取消重启。",
    },
  ],

  "compose-derived-state": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "derivedStateOf 的依赖变化之后，计算 lambda 什么时候真正执行？",
      options: [
        "依赖变化的同一帧立即执行",
        "由 Recomposer 每帧固定执行一次",
        "下一次有读取者读取该派生 State 时",
        "只有显式调用 snapshotFlow 时才执行",
      ],
      answer: 2,
      explanation:
        "依赖变化只做待重算标记，真正求值发生在读取时，因此没有读取者就不会产生计算与通知。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "下列哪个场景最适合使用 derivedStateOf？",
      options: [
        "把网络 DTO 映射成 UI 模型",
        "滚动位置每帧变化，但只在越过阈值时需要通知界面",
        "需要在 300 毫秒防抖后上报的埋点",
        "依赖数据库查询结果的派生标题",
      ],
      answer: 1,
      explanation:
        "高频上游加低频结果是它的典型场景；一次性映射应在 ViewModel 做一次，防抖属于流操作，数据库依赖属于 Flow 派生。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "在 derivedStateOf 里每次都创建新的集合实例，为什么去重会失效？",
      options: [
        "派生 State 不允许返回集合类型",
        "集合的 hashCode 恒为 0",
        "Snapshot 只比较基本类型",
        "每次求值都是新实例，equals 不成立，下游持续收到失效通知",
      ],
      answer: 3,
      explanation:
        "派生 State 用 equals 判断结果是否变化；每次新实例即使内容相同，只要类型未定义值相等就永远不相等，闸门形同虚设。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "在派生 lambda 里读取一个普通可变字段而不是 State，会发生什么？",
      options: [
        "字段变化不会通知快照系统，派生不会重算",
        "字段每次被读都会触发一次重组",
        "编译期会报错，禁止读取普通字段",
        "派生会自动把字段包装成 State",
      ],
      answer: 0,
      explanation:
        "派生只追踪快照读取，普通字段的写入不产生失效通知，因此读到的值会一直停留在上次求值的结果。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "需要在滚动停止 500 毫秒后上报埋点，最合适的实现是？",
      options: [
        "在组合体里记录时间戳并判断间隔",
        "给派生状态加 remember，让它延迟失效",
        "snapshotFlow 配合 debounce，在 LaunchedEffect 中收集",
        "在 onScroll 回调里直接发起网络请求",
      ],
      answer: 2,
      explanation:
        "防抖是时间维度的流操作，snapshotFlow 把状态变化转成冷流后可直接 debounce；派生只做结果去重，不做节流。",
    },
  ],

  "compose-intrinsics": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Intrinsics 查询回答的是什么问题？",
      options: [
        "父容器最终会被分配多大",
        "在给定一个维度的约束时，子项自然状态下另一个维度需要多大",
        "子项绘制需要多少条 draw 指令",
        "当前帧还能否在预算内完成",
      ],
      answer: 1,
      explanation:
        "它是预测量：给定宽度问高度，或给定高度问宽度，用于在真正测量之前让兄弟节点互相对齐。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "Modifier.height(IntrinsicSize.Min) 的主要成本是什么？",
      options: [
        "触发一次额外的重组",
        "把子项强制测量两次并缓存到下一帧",
        "需要关闭 strong skipping",
        "额外的测量遍历，且随嵌套深度放大",
      ],
      answer: 3,
      explanation:
        "intrinsic 查询沿树递归，嵌套越深调用次数越多，某些组合接近指数级；它不触发重组，也不影响跳过。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "自定义 Layout 没有覆写 minIntrinsicHeight，被 IntrinsicSize 包裹时最可能的表现是？",
      options: [
        "返回 0，布局高度塌陷且不抛异常",
        "编译失败，提示缺少实现",
        "运行时抛 UnsupportedOperationException",
        "自动退化为普通测量，结果不变",
      ],
      answer: 0,
      explanation:
        "基类默认返回 0，父层据此构造零高度约束，内容整体不可见；因为是静默失败，排查时容易漏掉。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "把 LazyColumn 包在 height(IntrinsicSize.Min) 里，通常会得到什么？",
      options: [
        "按可见 item 数量自动算出高度",
        "按全部 item 总高度测量",
        "得不到有效 intrinsic，高度为 0 或抛异常",
        "自动切换为普通 Column 再测量",
      ],
      answer: 2,
      explanation:
        "Lazy 容器在测量前不知道子项数量与尺寸，因此不实现 intrinsic 查询；等高需求应下沉到 item 内部或改用固定高度。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "除了 intrinsic，实现「分隔线与整行等高」还有一种更便宜的思路是？",
      options: [
        "把整行改成 SubcomposeLayout",
        "用绘制画一条竖线，不新增需要协商高度的布局节点",
        "给分隔线设置 fillMaxHeight 即可",
        "把文本改成固定行高再测一次",
      ],
      answer: 1,
      explanation:
        "纯装饰的分隔线用背景绘制可以完全绕开高度协商；fillMaxHeight 在父层高度未确定时仍会退化。",
    },
  ],

  "compose-subcompose": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SubcomposeLayout 与普通 Layout 的根本差别是？",
      options: [
        "它只能用于可滚动容器",
        "它会跳过测量阶段直接绘制",
        "它不允许自定义 MeasurePolicy",
        "它可以在测量阶段按需组合子内容",
      ],
      answer: 3,
      explanation:
        "普通 Layout 只能操作已组合的 measurable；SubcomposeLayout 允许在 measure 中调用 subcompose，从而依据测量结果决定组合什么内容。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "同一次测量中把 slotId 从 A 换成 B，会导致什么？",
      options: [
        "旧子组合被丢弃，其中的 remember 与 effect 重新创建",
        "两个槽位同时存在并共享状态",
        "自动复用旧槽位，只是换个名字",
        "测量直接失败并抛异常",
      ],
      answer: 0,
      explanation:
        "slotId 是子组合的身份，变化即视为新内容，旧组合销毁；因此 id 必须由内容的稳定标识决定。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "BoxWithConstraints 内部依赖的机制是？",
      options: [
        "在绘制阶段读取约束",
        "普通的 Layout 加 intrinsic 查询",
        "SubcomposeLayout，按测量结果组合内容",
        "Lazy 容器的按可见性组合",
      ],
      answer: 2,
      explanation:
        "它是 SubcomposeLayout 的封装，内容在测量阶段组合，因此不支持 intrinsic，也不能在其中写影响尺寸的状态。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "在 subcompose 的内容里修改一个影响布局尺寸的 State，最可能的后果是？",
      options: [
        "状态更新被推迟到下一帧，没有影响",
        "测量与写入互相触发，出现重复测量甚至栈溢出",
        "Compose 自动忽略这次写入",
        "只会多一次重组，不影响测量",
      ],
      answer: 1,
      explanation:
        "组合发生在测量阶段，写入会再次请求测量，形成循环；这是使用 SubcomposeLayout 时最常见的崩溃与卡顿来源。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "下列需求中最适合用 SubcomposeLayout 实现的是？",
      options: [
        "长列表滚动时按需组合 item",
        "兄弟节点需要等高对齐",
        "标签按可用宽度自动换行排列",
        "页面进入时的淡入动画",
      ],
      answer: 2,
      explanation:
        "换行位置取决于每个标签的测量宽度，属于结构依赖测量结果；长列表归 Lazy 容器，等高归 intrinsic，动画归 Transition。",
    },
  ],

  "compose-navigation-typesafe": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "类型安全路由把哪类错误从运行期提前到了编译期？",
      options: [
        "深链域名配置错误",
        "参数缺失与类型不匹配",
        "back stack 重复入栈",
        "NavHost 未注册目的地",
      ],
      answer: 1,
      explanation:
        "route 类是构造函数，参数缺失或类型不符无法通过编译；重复入栈与注册关系仍属运行期行为。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "一个自定义值类作为路由参数但没有注册 NavType，运行时会发生什么？",
      options: [
        "自动调用 toString 与 valueOf 完成转换",
        "参数被静默置为 null",
        "编译直接失败",
        "导航时抛出异常，提示无法完成序列化或缺少 NavType",
      ],
      answer: 3,
      explanation:
        "Bundle 与对象之间的转换依赖序列化器与 NavType，缺失注册只会在运行期暴露，因此需要为自定义类型补上并测试往返。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把整个商品对象序列化成 JSON 字符串放进路由参数，主要风险是？",
      options: [
        "参数进入 Bundle，体积过大时触发 TransactionTooLargeException",
        "Navigation 会拒绝字符串类型的参数",
        "序列化结果无法被 toRoute 还原",
        "back stack 会自动清空",
      ],
      answer: 0,
      explanation:
        "路由参数最终写入 Bundle 并跨进程传递，受 Binder 事务大小限制；只传 id 再由页面加载更稳妥。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "多模块工程里，route 契约应该放在哪里？",
      options: [
        "放在 app 模块，由宿主统一导出",
        "放在每个 feature 内部，各自定义一份",
        "放在独立模块，只依赖序列化与最小核心库",
        "放在设计系统模块，和 UI 组件一起维护",
      ],
      answer: 2,
      explanation:
        "契约模块让 feature 只依赖契约、不依赖彼此实现，避免编译耦合与循环依赖，也为独立拆包留出边界。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "即使改用类型安全路由，深链与 hiltViewModel 仍然以什么为组织中心？",
      options: [
        "Application 级单例",
        "NavBackStackEntry",
        "序列化器实例",
        "Activity 的 Intent",
      ],
      answer: 1,
      explanation:
        "类型安全只改变目的地与参数的表达；entry 仍是 back stack 的单元，持有 arguments、ViewModelStore 与 SavedStateRegistry。",
    },
  ],

  "compose-hilt-scopes": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "在 NavHost 的 composable 目标内调用 hiltViewModel()，默认的 ViewModelStoreOwner 是？",
      options: [
        "Application",
        "当前 NavBackStackEntry",
        "宿主 Activity",
        "最近一个 Fragment",
      ],
      answer: 1,
      explanation:
        "NavHost 会把 LocalViewModelStoreOwner 覆盖为当前目的地的 entry，因此每个目的地各一份实例，出栈即清除。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "同一个 owner 下两次调用 hiltViewModel<HomeViewModel>()，结果是？",
      options: [
        "返回同一实例，由 ViewModelStore 按 key 缓存",
        "每次创建新实例，除非手动加单例注解",
        "第二次抛异常，提示重复创建",
        "返回两个实例但共享 SavedStateHandle",
      ],
      answer: 0,
      explanation:
        "实例由 owner 的 ViewModelStore 持有，构造参数不参与缓存；拿到不同实例说明 owner 不同。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把页面级 ViewModel 提升到 Activity 作用域，最直接的后果是？",
      options: [
        "配置变更后状态丢失",
        "ViewModel 无法注入仓库",
        "返回栈中多个页面共享状态，出现串页",
        "SavedStateHandle 失效",
      ],
      answer: 2,
      explanation:
        "Activity 作用域只有一份实例，多个页面拿到同一对象，状态互相覆盖；共享范围应由 entry 或父 entry 明确表达。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "在 Compose 里需要注入一个非 ViewModel 的依赖，推荐做法是？",
      options: [
        "把它塞进最近的 ViewModel 再取出来",
        "定义 EntryPoint 并通过 EntryPointAccessors 获取",
        "在 composable 里直接 new",
        "用 remember 缓存一个全局单例",
      ],
      answer: 1,
      explanation:
        "@HiltViewModel 只负责 ViewModel 的构造注入；非 ViewModel 依赖应通过 @EntryPoint 暴露，避免把无关对象塞进 ViewModel。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "进程被系统回收后重建，下列哪份数据最可能仍然存在？",
      options: [
        "SavedStateHandle 中保存的查询关键字",
        "ViewModel 里的 MutableStateFlow 当前值",
        "remember 保存的滚动位置",
        "单例仓库里的内存缓存",
      ],
      answer: 0,
      explanation:
        "只有 SavedStateHandle 随 SavedStateRegistry 跨进程恢复；其余都随进程内存消失。",
    },
  ],

  "compose-viewmodel-state": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "下列哪种数据最适合用 Channel 承载而不是 StateFlow？",
      options: [
        "当前登录用户信息",
        "列表的加载状态",
        "一次性的导航指令",
        "筛选条件的关键字",
      ],
      answer: 2,
      explanation:
        "导航指令消费一次即应消失，重放会导致重复跳转；用户信息、加载状态与筛选条件都需要当前值。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "页面退到后台时，collectAsStateWithLifecycle 会怎样？",
      options: [
        "停止收集，回到前台时重新订阅",
        "继续保持收集，只是不重组",
        "清空上游的所有缓存",
        "抛出异常要求手动取消",
      ],
      answer: 0,
      explanation:
        "它以 STARTED 为界：后台取消收集、前台重新订阅；对 StateFlow 会拿到最新值，对事件流则可能错过期间的事件。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "用多个布尔字段表达加载中、成功、失败三种状态，主要问题是？",
      options: [
        "会增加重组次数",
        "StateFlow 会拒绝发射",
        "无法被 Compose 观察",
        "可以组合出互斥的非法状态，界面渲染自相矛盾",
      ],
      answer: 3,
      explanation:
        "布尔字段彼此独立，调用方可能同时置位；用密封类或单一状态字段可以把非法组合从类型层面排除。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "把错误提示写成 UiState 的布尔字段，旋转屏幕后最可能出现什么？",
      options: [
        "错误提示不再出现",
        "重新订阅读到 true，提示再弹一次",
        "ViewModel 被重建",
        "布尔字段自动复位",
      ],
      answer: 1,
      explanation:
        "StateFlow 会重放当前值，布尔字段未被复位就会再次触发提示；一次性提示应走事件通道。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "stateIn 的 initialValue 设置不当，会直接导致什么？",
      options: [
        "上游永远不会被订阅",
        "SavedStateHandle 失效",
        "首帧闪烁或显示错误的空态",
        "ViewModel 无法通过 Hilt 注入",
      ],
      answer: 2,
      explanation:
        "收集者第一帧读到初始值并渲染；给空列表会闪一下空态，给 loading 快照更接近真实，但都要有意识地选择。",
    },
  ],

  "compose-modularization": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把代码拆成多模块后，Compose 编译器对跨模块类型的稳定性推断通常会？",
      options: [
        "更保守，可能把类型判定为 unstable",
        "更激进，默认把依赖类型视为 stable",
        "与单模块完全一致",
        "改为运行期反射判断",
      ],
      answer: 0,
      explanation:
        "编译器只能看到依赖的二进制接口，字段信息可能不足，于是保守处理；unstable 参数会让调用方失去跳过能力。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把一个可变的类写进 stability configuration file，最可能的后果是？",
      options: [
        "编译器报错，拒绝该配置",
        "运行期自动加锁保证线程安全",
        "该类被自动改为不可变",
        "界面可能不更新，且没有明显的性能症状",
      ],
      answer: 3,
      explanation:
        "配置文件是对编译器的承诺，承诺被打破时跳过判断会误判，表现为数据变了 UI 不动；这比 unstable 更难查。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "feature 按 api/impl 拆分时，api 模块应当只包含？",
      options: [
        "页面实现与 ViewModel",
        "路由契约、入口 composable 签名与少量共享模型",
        "数据库与网络实现",
        "全部资源文件",
      ],
      answer: 1,
      explanation:
        "api 是对外契约，impl 才放实现；api 一旦膨胀，feature 之间又会重新耦合，独立编译与拆包也就失去意义。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Compose 编译器插件与 Kotlin 版本的关系是？",
      options: [
        "完全独立，可任意组合",
        "只要 Navigation 版本匹配即可",
        "强绑定，混用会导致编译错误或行为不一致",
        "只在 release 构建时绑定",
      ],
      answer: 2,
      explanation:
        "编译器插件随 Kotlin 版本发布，多模块必须统一；混用会生成不一致的产物，排查成本很高。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "模块化在获得并行编译与依赖收敛的同时，主要代价是？",
      options: [
        "无法继续使用 Compose",
        "资源、导航与依赖注入的额外样板",
        "编译速度必然变慢",
        "不能使用动态特性",
      ],
      answer: 1,
      explanation:
        "拆模块需要契约模块、资源命名空间与 DI 聚合，样板随模块数增长；收益与成本要一起评估，而不是只看模块数量。",
    },
  ],

  "compose-screenshot-testing": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "截图测试主要守住哪一类回归？",
      options: [
        "点击回调是否被触发",
        "间距、颜色、层级等视觉回归",
        "TalkBack 的播报顺序",
        "网络请求的耗时",
      ],
      answer: 1,
      explanation:
        "它比对的是渲染出来的像素，能发现语义测试看不到的视觉偏差；交互与无障碍仍需语义测试覆盖。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Paparazzi 与真机渲染结果存在差异，主要来源是？",
      options: [
        "它不执行 Compose 的组合过程",
        "它只能渲染单色界面",
        "它强制使用深色主题",
        "layoutlib 对阴影、字体与硬件加速效果的模拟差异",
      ],
      answer: 3,
      explanation:
        "Paparazzi 在 JVM 上用 layoutlib 渲染，速度快但与真机存在渲染差异，关键页面仍应保留少量真机截图。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "CI 上截图稳定失败，diff 显示整段文本位置偏移，最可能的原因是？",
      options: [
        "CI 缺少应用字体，回退字体导致字宽与换行变化",
        "业务逻辑改错了",
        "截图阈值设得太小",
        "Compose 编译器版本过新",
      ],
      answer: 0,
      explanation:
        "字体回退会改变字宽与换行，进而让整段布局位移；应内置字体并锁定字体缩放，而不是调大阈值掩盖。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "截图时页面仍在播放动画，导致每次结果不同，正确做法是？",
      options: [
        "把阈值调大到任何差异都通过",
        "改用语义测试替代截图",
        "冻结时钟或把动画替换为静态内容",
        "在 CI 上循环重试直到通过",
      ],
      answer: 2,
      explanation:
        "不确定的渲染输入必须被固定：冻结时钟、关闭动画或替换静态替身，否则测试只会变成随机数。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "基准图更新的正确流程是？",
      options: [
        "CI 失败时自动覆盖基准图，保证流水线通过",
        "本地录制、人工审查 diff 后与代码一起提交，CI 只比对",
        "基准图不入库，每次运行时重新生成",
        "把阈值调到极大，避免频繁失败",
      ],
      answer: 1,
      explanation:
        "基准图是视觉契约，更新必须显式且可审查；自动覆盖会让测试永远通过，调大阈值则掩盖真实回归。",
    },
  ],

  "compose-baseline-profiles": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Baseline Profile 的生效方式是？",
      options: [
        "编译期把字节码替换成本地码",
        "每次启动时由应用进程解析并加载",
        "随 APK 下发，ART 在安装或空闲时编译列表中的方法",
        "用户首次点击时由 JIT 触发编译",
      ],
      answer: 2,
      explanation:
        "它是一份方法列表，由 ART 在安装或空闲维护时消费并做 AOT 编译，其余代码仍走解释与 JIT。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "只采集冷启动、不采集滚动交互的 profile，最可能的后果是？",
      options: [
        "首帧改善，但列表滚动的前几屏仍然解释执行",
        "应用无法启动",
        "profile 文件被系统拒绝加载",
        "冷启动反而变慢",
      ],
      answer: 0,
      explanation:
        "profile 只覆盖采集到的方法；滚动、复用与点击路径不在其中，收益只兑现一半，因此要按真实旅程采集。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "编写 profile 采集脚本时，最重要的原则是？",
      options: [
        "尽量把所有页面都点一遍",
        "只采集启动，避免交互干扰",
        "在真机上手动操作，不用脚本",
        "覆盖真实旅程，并等待界面稳定后再操作",
      ],
      answer: 3,
      explanation:
        "覆盖关键旅程才能命中热点，等待稳定能避免把动画中间态的方法写进规则；全量点击会让 profile 膨胀、收益摊薄。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "验证 profile 是否真正生效，最可靠的对照方式是？",
      options: [
        "统计 profile 文件的行数",
        "同一设备对比 CompilationMode.None 与 Partial 的启动与帧指标",
        "比较 APK 体积变化",
        "查看构建日志中是否出现 profile 字样",
      ],
      answer: 1,
      explanation:
        "只有运行时指标能证明编译策略改变了执行方式；文件大小与构建日志都不能说明规则被正确应用。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "R8 对 profile 的主要影响是？",
      options: [
        "会把 profile 自动转换为 dex 指令",
        "会删除 profile 文件",
        "会重写类名，规则需要经映射处理才能匹配最终产物",
        "只在 debug 构建生效",
      ],
      answer: 2,
      explanation:
        "混淆会改名，未处理映射的规则会失配并被静默忽略；发布前应确认 profile 中的类名能在最终产物中解析。",
    },
  ],

  "compose-gestures": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "awaitEachGesture 相比自己写 while 循环，关键优势是？",
      options: [
        "保证一次手势从 down 到 up 被完整处理，不因重组中途重启",
        "自动处理所有嵌套滚动",
        "自动计算惯性动画",
        "可以让手势在后台线程执行",
      ],
      answer: 0,
      explanation:
        "它把一次手势的生命周期封装成不可分割的单元，重组取消协程时不会把手势截断；嵌套滚动与惯性仍需自己接。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "在越过 touch slop 之前就 consume 事件，最直接的后果是？",
      options: [
        "拖动更灵敏",
        "速度计算更准确",
        "自动触发长按",
        "父容器与兄弟识别器收不到事件，点击或滚动可能失效",
      ],
      answer: 3,
      explanation:
        "consume 是排他的所有权声明，过早消费会掐断其他识别器；应在确认是拖动之后再消费。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "Compose 指针事件默认在哪个阶段、按什么方向分发？",
      options: [
        "Initial 阶段，从根到叶",
        "Main 阶段，从叶到根",
        "Final 阶段，从根到叶",
        "随机顺序，由 Modifier 数量决定",
      ],
      answer: 1,
      explanation:
        "默认走 Main 阶段并自叶向根冒泡，子节点先有机会处理；要抢在父容器之前处理需要显式使用 Initial。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "希望列表上滑时父容器先收起头部，应在哪个回调处理距离？",
      options: [
        "onPreScroll",
        "onPostScroll",
        "onPreFling 的返回值",
        "pointerInput 的 down 回调",
      ],
      answer: 0,
      explanation:
        "onPreScroll 在子容器消费之前调用，父层可先拿走距离；onPostScroll 适合处理子容器消费后的剩余部分。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "关于手势交互的可访问性，下列哪条做法是不应采用的？",
      options: [
        "触摸目标不小于 48dp",
        "为滑动手势提供按钮等替代入口",
        "用滑动作为完成任务的唯一方式",
        "为手势结果提供可播报的语义反馈",
      ],
      answer: 2,
      explanation:
        "手势是效率增强而非唯一路径；纯手势操作会让无法精确滑动的用户无法完成任务。",
    },
  ],

  "compose-window-insets": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "调用 enableEdgeToEdge 之后，应用内容默认会怎样？",
      options: [
        "自动避开状态栏与导航栏",
        "延伸到系统栏后面，需要显式处理 insets 才能避让",
        "被强制加上状态栏高度的 padding",
        "只在 Android 15 以下生效",
      ],
      answer: 1,
      explanation:
        "它只做系统栏透明与允许内容延伸，不负责避让；重叠是预期行为，避让要由布局读取 insets 完成。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "底部输入栏需要随键盘上移，最合适的修饰符是？",
      options: [
        "imePadding",
        "statusBarsPadding",
        "displayCutoutPadding",
        "safeDrawingPadding 加固定 dp",
      ],
      answer: 0,
      explanation:
        "imePadding 只跟随软键盘区域；statusBarsPadding 处理状态栏，刘海与固定 dp 都无法跟随键盘。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "父层调用 consumeWindowInsets 之后，子层读到的 insets 是？",
      options: [
        "与父层完全相同的原始值",
        "总是为 0",
        "被重置为系统默认值",
        "扣除父层已消费部分后的剩余值",
      ],
      answer: 3,
      explanation:
        "insets 沿树向下传递并可被消费，子层拿到的是预算减去已花费的部分，这正是避免重复让位的机制。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Scaffold 已通过 safeDrawing 计算 innerPadding，子内容又调用 navigationBarsPadding，最可能的结果是？",
      options: [
        "布局完全正常",
        "insets 自动去重",
        "底部出现双倍留白",
        "编译失败",
      ],
      answer: 2,
      explanation:
        "Scaffold 已消费对应区域，子层再让一次就会叠加；子内容应只使用交还的 paddingValues。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "键盘弹出时输入框被遮挡，最稳妥的处理组合是？",
      options: [
        "只依赖 adjustResize，不处理 insets",
        "imePadding 配合 BringIntoView，让焦点元素滚入可视区",
        "给根布局加固定高度的底部 padding",
        "把输入框移到 Dialog 中",
      ],
      answer: 1,
      explanation:
        "不同系统版本的 adjustResize 行为不一致，imePadding 能跟随键盘，BringIntoView 能保证焦点元素可见。",
    },
  ],
};
