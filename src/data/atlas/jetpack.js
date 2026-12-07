// Native Atlas · Jetpack Compose 领域
// 面向 Staff 级 Android 工程师：解释运行期真实发生的事、API 为何长成这样、
// 生产里会在哪里坏、以及用什么手段测量。

export const JETPACK_TOPICS = [
  {
    id: "compose-runtime",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "Composition、Slot Table 与重组",
    subtitle: "从 $composer 参数到 restart group，理解 Compose 为什么只重算该重算的部分。",
    minutes: 42,
    difficulty: 3,
    tags: ["composer", "slot-table", "recomposition", "stability"],
    keyPoints: [
      "@Composable 改变的是调用协议：多一个 Composer 参数和一个 $changed 位掩码，函数体被包进 restart group。",
      "组合结果不是 View 树，而是 SlotTable 里的 group 与槽位；重组是按位置做 diff 后复用槽位。",
      "失效由 Snapshot 的 apply 通知驱动，最小重组单位是最近的 restartable group。",
      "跳过能力取决于参数稳定与相等判断；strong skipping 把风险从「漏跳过」换成了「误跳过」。",
      "衡量重组要用 Layout Inspector 计数与 Perfetto 的 composition tracing，而不是靠肉眼观察。",
    ],
    sections: [
      {
        type: "p",
        text: "把 Compose 理解成「声明式 UI」只解释了 API 形状，解释不了它的性能曲线。运行期真正存在的只有三样东西：一棵被记录下来的调用树（Composition）、存放这次调用结果的 SlotTable、以及在状态变化后重放部分调用的 Recomposer。@Composable 不是可有可无的注解，它改变了函数的调用协议——多一个 Composer 参数、多一个位掩码，函数体被包进一对 group 调用里。",
      },
      {
        type: "h",
        text: "一次 @Composable 调用被编译成什么",
      },
      {
        type: "p",
        text: "编译器插件给每个 composable 加上 Composer 与 $changed 位掩码，并在函数体首尾插入 startRestartGroup(key) 与 endRestartGroup()。endRestartGroup 返回的 scope 会在参数可能变化时通过 updateScope 重新登记，这就是「这个函数可以被单独重启」的登记点。$changed 的每一位是调用点预先算好的「该参数是否与上次相同」，运行期只做位运算，不做反射、不做类型检查。这套设计的目的是把比较成本压到几乎为零：跳过与否在一次 if 里就能决定。",
      },
      {
        type: "code",
        title: "编译器生成的大致形状",
        language: "kotlin",
        code: `// 你写的
@Composable
fun Price(amount: Int, label: String) {
    Text("\$label: \$amount")
}

// 插件生成的大致形状（默认参数与 bitmask 细节已简化）
fun Price(amount: Int, label: String, \$composer: Composer, \$changed: Int) {
    \$composer.startRestartGroup(0x4f21a9)
    if (\$changed and 0b1011 != 0b1010 || !\$composer.skipping) {
        Text("\$label: \$amount", \$composer, 0b0000)
    }
    \$composer.endRestartGroup()?.updateScope { next, changes ->
        Price(amount, label, next, changes or 0b0001)
    }
}`,
      },
      {
        type: "p",
        text: "SlotTable 是 IntArray 实现的 gap buffer：游标左侧是已写入的 group 与槽位，右侧是待写入区。重组时 Composer 以 diff 模式前进，key 相同就复用槽位，key 不同就丢弃并重建，重建会让该 group 内所有 remember 失效。key 由源码位置哈希与同级调用序号共同决定，所以 remember 的语义是「按位置记忆」，不是「按变量名记忆」。这也解释了为什么 for 循环里直接写 remember 会串状态：位置随迭代复用，身份却没有跟着数据走。",
      },
      {
        type: "table",
        headers: ["概念", "运行期角色", "出问题时看到的症状"],
        rows: [
          ["Composition", "一次组合的结果树，绑定 Recomposer 与 Applier", "多处 setContent 各建一棵树，状态互不可见"],
          ["SlotTable", "存 group、槽位与 remember 值的 IntArray", "结构漂移，remember 读到别的分支留下的值"],
          ["Group", "key + 子节点范围 + 数据槽", "列表重排后状态错位、动画乱跳"],
          ["Composer", "写入与读取 slot table 的游标", "在 composable 外调用直接编译失败"],
          ["Recomposer", "消费失效 scope，驱动 applyChanges", "主线程卡顿、无效重组堆积"],
          ["Applier", "把节点变更应用到 UiNode 树", "节点复用错误、旧属性残留"],
        ],
      },
      {
        type: "h",
        text: "失效从哪里来，又在哪里被消费",
      },
      {
        type: "p",
        text: "mutableStateOf 的读会把当前 recompose scope 登记为该 state 的观察者，写只在当前 Snapshot 内可见，Snapshot apply 之后才统一 sendApplyNotifications。Recomposer 在帧时钟上批量取走失效 scope，按顺序重组，再把变更交给 Applier。最小重组单位是最近的 restartable group，所以「state 读在哪一层」直接决定「脏到哪一层」。Android 上 Recomposer 跑在主线程的 AndroidUiDispatcher 上，重组从不发生在后台线程，这也是为什么在组合里做重活会直接掉帧。",
      },
      {
        type: "code",
        title: "读的位置决定脏的范围",
        language: "kotlin",
        code: `@Composable
fun Screen(vm: ScreenViewModel) {
    val query by vm.query.collectAsStateWithLifecycle()
    Header()                              // 与 query 无关
    SearchField(query, vm::onQueryChange)
    ResultList(vm.results)                // query 每变一次，这三个一起重组
}

@Composable
fun Screen(vm: ScreenViewModel) {
    Header()                              // 落在自己的作用域里，不受 query 影响
    SearchField(vm)                       // 读发生在这里，失效被限制在这里
    ResultList(vm.results)
}`,
      },
      {
        type: "p",
        text: "跳过（skipping）依赖两件事：参数稳定，且 equals 判定相等。编译期推断规则偏保守：primitive、String、函数类型稳定；含 var 的属性、或类型是 List/Map/Set 这类接口的属性不稳定。不稳定参数在旧编译器下会让整个 scope 失去跳过能力，父层任何变化都要重算子层。strong skipping（Kotlin 2.0.20 起默认开启）改为用 === 比较不稳定参数并对 lambda 做记忆化，代价是把「该跳过却没跳过」换成了「不该跳过却跳过」：同一个可变对象原地改了字段，=== 仍然成立，UI 不会更新。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "重组不等于重绘",
        text: "重组只重新执行函数、更新 slot table 与节点属性；重绘是把 draw 指令重新录入 RenderNode 并提交。读 state 的位置决定后果：读在 composition 里触发重组，读在 graphicsLayer、drawBehind 的 lambda 里只触发重绘。反过来，重组之后算出的属性若与上一帧相同，绘制阶段可以整段跳过。优化目标通常是「把读推迟到更晚的阶段」，而不是笼统地「减少重绘」。",
      },
      {
        type: "h",
        text: "生产里真正会坏的地方",
      },
      {
        type: "list",
        items: [
          "把 state 读在页面顶层：任何一个输入字符都让整棵子树重组，表现为输入框越用越卡",
          "在 composable 里新建 Modifier 链或临时对象：equals 恒不成立，子组件永远无法跳过",
          "remember 写在条件分支里：分支为 false 时 group 被移除，状态按预期丢失，却被误判成 bug",
          "把 List 传给子组件并原地 add：strong skipping 下 === 相等，界面纹丝不动",
          "在组合体内发请求、打日志：重组一次执行一次，副作用次数与 UI 刷新次数耦合",
        ],
      },
      {
        type: "p",
        text: "CompositionLocal 是 Compose 的隐式参数机制，分两种实现，代价完全不同。compositionLocalOf 建立订阅：谁读了它，值变化时只有那些读取者失效；staticCompositionLocalOf 不建立订阅，它假设值在整个生命周期内不变，一旦 Provider 换了值，覆盖范围内的整棵子树都会被重组。选择标准就是「变不变」：主题、密度、布局方向、字体缩放这类几乎不变的值用 static，省掉每个读取者的登记开销；会随状态变化的值必须用 dynamic，否则一次切换会把整页拖进重组。它适合传递横切关注点，不适合当依赖注入容器——用 Local 传仓库会让依赖关系隐形、单测替换困难，只有环境确实提供的东西（LocalContext、LocalLifecycleOwner、LocalView）才该这样传。默认值也是边界：每个 Local 都要给默认值或在读取时显式报错，读在 Provider 之外不会崩，而是静默拿到默认值，这类问题在预览里最难发现。作用域只覆盖 Provider 的 content 子树，跨 Activity 或独立窗口（Dialog、Popup）时要重新提供，否则读到的是外层或默认值。工程上还有一个隐性成本：Provider 的 value 若在每次重组时新建（例如直接传一个 data class），dynamic Local 的每个读取者都会收到「变了」的信号，比较走 equals，所以要么让值稳定，要么用 remember 固定。跨模块传递配置时优先用显式参数，Local 只留给真正全局的东西，否则线上排查时根本追不到「这个值从哪来」。预览与测试环境里 Provider 往往是缺失的，默认值应当「安全但明显」，例如空字符串或 no-op lambda，而不是默默可用的真实实现——后者会让预览看起来正常、真机行为却不同。",
      },
      {
        type: "list",
        items: [
          "先看单帧里 recompose 的 slice 数量与总时长，判断瓶颈在组合还是测量、绘制",
          "按 scope 名排序找 top，注意首次组合记在 compose 而非 recompose 上，不要混为一谈",
          "用 Layout Inspector 的重组计数交叉验证，确认该 scope 确实在同一帧被执行多次",
          "检查同一帧是否收到多批失效：effect 里又写状态，会让一次交互触发两轮重组",
          "把 tracing 的时间轴对齐 Choreographer 帧边界，超出的那段才是真正的掉帧来源",
          "最后才改代码：先定位 scope，再判断是读取位置、参数不稳定还是结构变化导致",
          "验证 Local 的影响面时，临时把 static 换成 dynamic 再对比重组计数，差值就是这个隐式依赖的真实成本",
          "怀疑结构漂移时，在 tracing 里看该 scope 的子 group 数量是否随数据变化而抖动",
        ],
      },
      {
        type: "p",
        text: "测量要分层。Layout Inspector 的 recomposition counts 告诉你谁被重组了几次；Perfetto 里的 composition tracing 能展开到具体 scope 与耗时；线上用 JankStats 抓坏帧，再用 Macrobenchmark 的 FrameTimingMetric 把「重组多」翻译成「掉帧多」。健康的信号不是重组次数少，而是重组次数与状态变更次数同阶——状态变 100 次、重组 100 次是正常的；变 1 次却重组 100 次，才是需要修的问题。",
      },
    ],
    interview: [
      {
        q: "为什么 @Composable 函数只能从另一个 @Composable 函数里调用？",
        level: "高频",
        a: "因为它需要调用点上的 Composer 来定位自己在 slot table 中的位置、写入槽位、登记 restart scope。普通函数调用没有这个游标，硬传一个假 Composer 进去，位置身份就全乱了，remember 会读到别人的槽位。编译期强制这条规则，本质是在保护「位置即身份」这个前提。确实需要脱离组合执行逻辑时，用 rememberCoroutineScope、rememberUpdatedState 这类桥接，而不是把 composable 当普通函数调用。",
      },
      {
        q: "重组和重绘的区别是什么？什么情况下只发生其中一个？",
        level: "高频",
        a: "重组是重新执行 composable 函数、更新 slot table 与节点属性；重绘是把 draw 指令重新录制到 RenderNode 并提交。读 state 的位置决定触发哪一种：读在 composition 里会重组，读在 graphicsLayer、drawBehind 的 lambda 里只失效绘制。反过来，重组后算出的属性若与上一帧完全一致，绘制阶段可以整段跳过。所以性能优化常常是「把读推迟到 layout 或 draw 阶段」，而不是简单减少重绘次数。",
      },
      {
        q: "remember 的失效时机是什么？为什么把 remember 放在 if 分支里，条件变化后状态会丢？",
        level: "进阶",
        a: "remember 的值挂在 slot table 某个 group 的槽位上，group 的身份由位置与 key 决定。条件为 false 时该 group 不再被写入，重组的 diff 阶段会把它连同槽位一起移除，值自然没了；条件再次为 true 时是一个全新的 group，remember 重新执行初值。这是设计使然而不是 bug：状态生命周期与它在组合中的存在性绑定。想跨分支保留，就把 remember 提到分支外，或者改用 rememberSaveable 并接受它也存在同样语义。",
      },
      {
        q: "什么让一个 composable 变得不可跳过？strong skipping 改变了什么，又引入了什么风险？",
        level: "进阶",
        a: "不可跳过通常来自不稳定参数：含 var 的属性、List/Map/Set 这类接口类型、跨 module 无法推断的类型，以及传入了每次新建的 lambda。旧编译器对这些参数只能保守地认为「可能变化」，于是整个 scope 每次都执行。strong skipping 把不稳定参数改用 === 比较、并自动记忆化 lambda，让这些 scope 重新可跳过。风险随之而来：同一个可变对象原地修改字段后 === 依然相等，重组被跳过，UI 停留在旧值。规避方式是不可变数据、持久化集合，或对可变容器显式做拷贝。",
      },
      {
        q: "Recomposer 和 Snapshot 是怎么协作的？为什么失效通知天然是批量的？",
        level: "系统",
        a: "写 state 只改当前 Snapshot 的修改集，不直接通知任何人；Snapshot apply 时把修改合并到全局，再统一调用 sendApplyNotifications，此时观察者才被标脏。Recomposer 在帧时钟上收集这些失效 scope，批量重组，最后把变更交给 Applier。批量不是优化手段而是语义要求：一帧内多次写状态，UI 只应看到最终一致的结果，中途状态不该被渲染。也正因为如此，重组时机与帧对齐，手工在写入后立刻读 UI 是不成立的。",
      },
      {
        q: "线上一份页面出现「输入一个字，整页卡一下」，你如何系统性地定位并证明修复有效？",
        level: "系统",
        a: "先确认是重组还是绘制：用 Perfetto 开 composition tracing，看单帧内 recompose 的 scope 数量与耗时，若 scope 数量与字符数线性相关，基本是读取位置太靠上。接着用 Layout Inspector 的 recomposition counts 找出被反复重组的子树，回到代码确认 state 读在哪一层、参数是否不稳定。修复通常是把读取下沉到最小叶子、用 derivedStateOf 减少下游失效、或把 lambda 用 remember 固定。验证要闭环：同一台设备、同一个宏基准脚本，跑 Macrobenchmark 的 FrameTimingMetric，对比 P90 帧时长与丢帧率，而不是看主观感受。",
      },
    ],
    quiz: [
      {
        q: "编译器插入的 $changed 位掩码，主要作用是？",
        options: [
          "在运行期通过反射比较参数是否变化",
          "预先记录参数是否变化，供运行期决定能否跳过",
          "标记 composable 的可见性，供工具链生成预览",
          "统计每个 composable 的重组次数",
        ],
        answer: 1,
        explanation:
          "位掩码是调用点在编译期算好的「哪些参数与上次相同」，运行期只做位运算即可判断能否跳过；它不做反射，也不承担统计职责。",
      },
      {
        q: "重组的最小单位是什么？",
        options: ["整个 Composition 树", "最近的 restartable group", "单个 State 对象", "当前 Activity 的窗口"],
        answer: 1,
        explanation:
          "失效被记录到最近的 restartable group 上，重组从该 group 开始向下执行；因此 state 读在哪一层，决定了脏的范围有多大。",
      },
      {
        q: "把 state 的读取放进 Modifier.graphicsLayer 的 lambda 里，state 变化后最可能发生什么？",
        options: ["触发父作用域重组", "只失效绘制，不触发重组", "触发重新测量与布局", "抛出 Snapshot 冲突异常"],
        answer: 1,
        explanation:
          "graphicsLayer 的 lambda 在绘制阶段执行，读取被记录到绘制作用域，因此只失效绘制；这正是延迟读取（deferred read）能绕开重组的原因。",
      },
    ],
  },

  {
    id: "compose-state-snapshot",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "状态、Snapshot 与结构性身份",
    subtitle: "remember 记住了什么、rememberSaveable 能活多久，以及一次组合为什么必须看到一致的世界。",
    minutes: 40,
    difficulty: 3,
    tags: ["snapshot", "remember", "derivedStateOf", "state-hoisting"],
    keyPoints: [
      "Snapshot 用 MVCC 隔离读写，apply 时才让新值可见并统一通知 Recomposer。",
      "remember 的生命周期绑定在 slot table 的位置身份上，key 变化等于换一个身份。",
      "rememberSaveable 依赖 SaveableStateRegistry 与 Bundle，能存的东西受 Bundle 限制。",
      "derivedStateOf 把高频输入折叠成低频输出，但读在组合外就失去意义。",
      "状态提升的本质是把单一数据源放到「活得比 UI 久」的那一层。",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 里最容易写错的不是 API，而是「状态归谁、活多久」。remember 决定它活在组合里，rememberSaveable 决定它能否穿过进程死亡，ViewModel 决定它穿过配置变更，而 Snapshot 决定一次组合看到的世界是否一致。这四个决定互不替代：把大对象塞进 Bundle 会 TransactionTooLarge，把临时 UI 状态塞进 ViewModel 会让它在该销毁时没销毁，而不理解 Snapshot 的人会把「偶发的状态错乱」归因成玄学。",
      },
      {
        type: "h",
        text: "Snapshot：一次组合只看到一个版本",
      },
      {
        type: "p",
        text: "每个 mutableStateOf 背后是一串带版本号的 StateRecord。读操作在当前 Snapshot 里找到可见的 record，并把当前 recompose scope 登记为观察者；写操作不修改旧 record，而是新建一条并标记当前 Snapshot 的 id，因此其他 Snapshot 完全看不到这次修改。apply 时把修改合并进全局 Snapshot，冲突按 policy 解决，然后统一发通知。这套 MVCC 保证组合、布局、绘制各自迭代时都读到一个自洽版本，不会出现「计数器和它的标签对不上」这类只在特定帧才复现的错。",
      },
      {
        type: "p",
        text: "需要一次性原子地改多个字段时，用 Snapshot.withMutableSnapshot { } 包起来，否则中间态会被观察者看到，产生「已选中但还没更新标题」的闪烁。这也解释了为什么批量失效是内建行为：一帧内的多次写合并成一次 apply，UI 只渲染最终结果。把多个 state 合并成一个不可变数据类，是同一诉求的另一种写法，代价是更新时要拷贝整个对象。",
      },
      {
        type: "h",
        text: "结构身份：remember 到底记住了什么",
      },
      {
        type: "p",
        text: "remember 的值存放在 slot table 某个 group 的槽位里，group 身份由源码位置与 key 决定。这带来两个直接推论。第一，同一个 composable 在循环中被多次调用时，每次迭代占据不同位置，但位置只跟「第几次调用」有关，不跟数据有关，所以增删排序会让状态错位——必须用 key(item.id) 把身份绑到数据上。第二，remember(key) 的 key 变化会丢弃旧槽位重新执行，这是「重置状态」的标准写法，比在 LaunchedEffect 里手工 reset 更可靠。",
      },
      {
        type: "code",
        title: "key 与 Saver：把身份和持久化写清楚",
        language: "kotlin",
        code: `@Composable
fun Checklist(items: List<Item>) {
    items.forEach { item ->
        // 错：位置身份，重排后勾选状态会串到别的行
        var checked by remember { mutableStateOf(false) }
        Row { Checkbox(checked, { checked = it }); Text(item.title) }
    }
    items.forEach { item ->
        // 对：身份跟着 id 走
        key(item.id) {
            var checked by rememberSaveable { mutableStateOf(false) }
            Row { Checkbox(checked, { checked = it }); Text(item.title) }
        }
    }
}

// 复杂对象用 Saver 显式声明「怎么存、怎么还原」
val FilterSaver = listSaver<Filter, Any>(
    save = { listOf(it.query, it.minPrice, it.sort) },
    restore = { Filter(it[0] as String, it[1] as Int, it[2] as String) },
)
var filter by rememberSaveable(stateSaver = FilterSaver) {
    mutableStateOf(Filter("", 0, "price"))
}`,
      },
      {
        type: "table",
        headers: ["容器", "活过重组", "活过配置变更", "活过进程死亡", "适合放什么"],
        rows: [
          ["remember", "是", "否", "否", "纯 UI 临时状态、昂贵的计算结果"],
          ["rememberSaveable", "是", "是", "是（需被保存）", "可 Bundle 化的小状态、输入框内容"],
          ["ViewModel", "是", "是", "否（除 SavedStateHandle）", "业务状态、进行中的请求"],
          ["SavedStateHandle", "是", "是", "是", "导航参数、需要恢复的最小标识"],
        ],
      },
      {
        type: "h",
        text: "派生状态：让下游少失效一次",
      },
      {
        type: "p",
        text: "derivedStateOf 返回一个只读 State，它的值在读取时计算，并把依赖记在内部。上游变化不会立刻通知下游，只有当下游再次读取、发现计算结果与上次不同时，才继续向下失效。因此它适合「高频输入、低频输出」：滚动位置每帧都变，但「是否显示回到顶部按钮」只在跨过阈值时变一次。反过来，如果派生结果每次都不同，它只是多了一层计算和一次比较，收益为零。",
      },
      {
        type: "code",
        title: "derivedStateOf 与 snapshotFlow 的分工",
        language: "kotlin",
        code: `val listState = rememberLazyListState()

// 滚动时每帧都在读 firstVisibleItemIndex，但下游只在「是否越过首屏」翻转时重组
val showJumpButton by remember {
    derivedStateOf { listState.firstVisibleItemIndex > 3 }
}

// 副作用走 snapshotFlow：它把 State 的读取变成冷流，去重后交给协程
LaunchedEffect(listState) {
    snapshotFlow { listState.firstVisibleItemIndex }
        .distinctUntilChanged()
        .collect { index -> analytics.onScrollDepth(index) }
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "在组合里写自己读过的状态",
        text: "组合过程中修改本轮已经读过的 state，会让当前 scope 立刻再次失效，轻则一帧内多轮重组，重则形成无限循环。Compose 在 debug 下会给出明显的告警。正确做法是把写操作放进事件回调、SideEffect 或 LaunchedEffect。另一个高频错误是把 derivedStateOf 当成 effect 用：它内部只该做纯计算，任何 IO、日志、状态写入都会在每次读取时重复执行。",
      },
      {
        type: "list",
        items: [
          "对 List 原地 add 后赋值回同一个 mutableStateOf：引用没变、equals 相等，界面不刷新",
          "把 Bitmap、大 JSON 塞进 rememberSaveable：TransactionTooLargeException，且只在低端机复现",
          "在 Activity 里 new ViewModel 而不用 viewModel()：配置变更后状态全丢，还查不到原因",
          "derivedStateOf 依赖了一个每次新建的 List：缓存永远失效，等同于没加",
          "从后台线程直接写 state：不经过 Snapshot 的调度，失效通知时机不可控",
        ],
      },
      {
        type: "p",
        text: "嵌套 Snapshot 决定了「别的观察者能看到什么」。takeMutableSnapshot 创建一个子快照，子快照里的写只对自己可见，apply 时才合并进父快照，最外层 apply 之后才广播通知。由此得到两个工程结论。第一，想让多个字段要么都可见、要么都不可见，必须放进同一个 withMutableSnapshot，两次独立写就是两次 apply，中间的半成品状态完全可能被别的读取者看到，表现为「勾选了但标题还没变」的瞬闪。第二，冲突是常态而非异常：如果目标 record 在子快照创建之后被别的快照改过，apply 会按冲突策略失败，默认实现直接抛异常，所以「先读后写」的乐观更新必须准备重试或收敛策略。snapshotFlow 内部就是用子快照读值、用 apply observer 判断变化，只在值不同时发射，因此它比手写轮询省电，也比在组合里做副作用安全。状态恢复是另一条链路：SavedStateRegistry 在 onStop 之前收集数据，写进 Bundle 交给系统，重建时按 key 还原；rememberSaveable 与 SavedStateHandle 最终都落到同一份 Bundle，所以两者都受 TransactionTooLarge 限制，也都会在进程被杀后丢失未写入的部分——记住「保存发生在 onStop 前」，就能解释为什么在 onDestroy 里写 SavedStateHandle 不生效。另一个常见问题是双写：同一个值既放 rememberSaveable 又放 ViewModel，旋转屏幕后两者都还原，谁覆盖谁取决于执行顺序，最终状态可能自相矛盾。规则是「一个事实只有一个所有者」：纯 UI 状态归 rememberSaveable，业务状态归 ViewModel，跨进程恢复只需保留标识，大对象一律进持久层。需要自定义时实现 Saver 或 SavedStateProvider，显式声明 key 与版本，避免升级后反序列化失败直接崩溃。多线程更新同一个字段时冲突策略尤其重要：两个后台任务各自在 withMutableSnapshot 里读改写，后 apply 的那个会失败，正确写法是用 Snapshot 的原子更新接口一次完成，而不是先 get 再 set。测试里也可以手动 takeSnapshot 推进版本，验证「写两次、读一次」的可见性，但只有 sendApplyNotifications 之后订阅者才会被通知。",
      },
      {
        type: "list",
        items: [
          "给每个 state 的写入加日志或用 snapshotFlow 收集，先拿到「一次点击写了几次、分别写了什么」",
          "用 StateRestorationTester 复现保存与重建，确认 rememberSaveable 与 SavedStateHandle 真的还原",
          "在 Layout Inspector 里对比该节点的重组次数与状态变更次数，差值大说明有人在放大失效",
          "检查写线程：后台协程直接写 state 却不经过 withMutableSnapshot 时，通知时机不可控",
          "把可变集合统一改成不可变替换，再按 strong skipping 的 === 语义复核是否还有原地修改",
          "若状态来自 Flow，确认 stateIn 的 scope 与 SharingStarted，WhileSubscribed 在无订阅时会停，恢复时重发可能多一次重组",
          "持久化前估算 Bundle 大小，接近百 KB 就该拆分，别等线上抛 TransactionTooLarge 再回头",
        ],
      },
      {
        type: "p",
        text: "验证状态问题要靠可重复的手段。StateRestorationTester 可以模拟「保存后重建」，断言 rememberSaveable 真的还原；snapshotFlow 加一个收集器，把每次变化打成日志，能看清一次点击到底触发了几次写入；Layout Inspector 则把「状态变了但 UI 没动」和「UI 动了但状态没变」区分开。判断标准很简单：状态变更次数、重组次数、可见帧数三者应当能互相对上，对不上就是有一层被跳过了或者被放大了。",
      },
    ],
    interview: [
      {
        q: "remember 和 rememberSaveable 的差别是什么？什么场景必须用后者？",
        level: "高频",
        a: "remember 的值存在 slot table 的槽位里，离开组合或进程重建就没了；rememberSaveable 额外接入了 SaveableStateRegistry，会把值写进 Bundle，在配置变更与进程被回收后重建时还原。必须用后者的典型场景是：输入框内容、滚动位置、用户已填但未提交的表单，这些丢了用户会立刻感知。但它只能存 Bundle 能表达的东西，复杂对象要写 Saver，大对象则应该放 ViewModel 或持久层。",
      },
      {
        q: "为什么对 mutableStateOf 里的 List 调用 add 之后界面不刷新？",
        level: "高频",
        a: "因为 state 持有的仍是同一个 List 实例，赋值时 equals 判定相等，Snapshot 认为没有发生变化，不会通知观察者。strong skipping 下更隐蔽，因为比较退化成 ===，连内容都不想看了。修复方式是用不可变集合、toList() 拷贝后赋新值，或者把列表包成一个 data class 并整体替换。根本原则是：让「变化」在引用或值上可被观察到，而不是藏在可变对象的内部。",
      },
      {
        q: "Snapshot 是什么？为什么 Compose 需要 MVCC 而不是简单的可观察字段？",
        level: "进阶",
        a: "Snapshot 是一次读取的版本视图，每个 state 保留多条带版本号的 record，写不影响其他版本，apply 时才合并可见。需要 MVCC 是因为 UI 的多个阶段（组合、测量、绘制）会交错迭代，简单可观察字段会让后半程读到前半程之后的新值，出现自相矛盾的帧。MVCC 还让「一次原子更新多个字段」成为可能：withMutableSnapshot 里的中间态对外不可见。代价是每次写都要分配一条 record，高频写入需要留意。",
      },
      {
        q: "derivedStateOf 为什么能减少重组？什么情况下它反而更慢？",
        level: "进阶",
        a: "它把依赖的读取延迟到取值时，并在结果与上次相等时不再向下失效，于是「上游每帧变、下游很少变」的场景能省掉大量重组。当派生值每次都不同、或者派生逻辑本身很重时，它只是多加了一层计算与比较，收益为负。另一个常见误用是读在组合之外却没有触发点，此时应当改用 snapshotFlow 在协程里消费。它也不是缓存工具，不能被当作 remember 的替代品。",
      },
      {
        q: "结构性身份是怎么决定 remember 生命周期的？key() 在 slot table 里做了什么？",
        level: "系统",
        a: "slot table 按位置匹配 group：同一父 group 下第 n 个位置的 key 相同就复用，不同就重建。remember 的值挂在这个位置上，所以身份就是位置。key(value) 会生成一个 movable group，把身份从「第几次调用」换成「这个 value」，使得数据移动时 group 跟着移动而不是被重建。这也是为什么列表必须给 key：没有它，删除中间一项会让后面所有项的位置前移，状态整体错位，表现出来就是勾选串行、动画乱飞。",
      },
      {
        q: "从后台线程写 Compose 状态会发生什么？正确做法与代价分别是什么？",
        level: "系统",
        a: "直接写会修改当前 Snapshot，但 apply 与通知依赖 Recomposer 的调度，时机不可控，极端情况下同一帧内多次写只保留最后一次，或者读到撕裂的中间态。稳妥做法是切到主线程写，或用 Snapshot.withMutableSnapshot 包成原子更新，或干脆把数据源换成 StateFlow 由 UI 侧 collectAsStateWithLifecycle 消费。代价是引入一次线程切换或一层流；如果写入频率很高（例如传感器），应当先做节流再进入 Compose，而不是让每一帧都触发失效。",
      },
    ],
    quiz: [
      {
        q: "下列哪种数据放进 rememberSaveable 最容易在线上出问题？",
        options: ["一个 Boolean 展开状态", "一个 String 输入内容", "一张已解码的 Bitmap", "一个 Int 滚动位置"],
        answer: 2,
        explanation:
          "rememberSaveable 最终写入 Bundle，受 Binder 事务大小限制；Bitmap 这类大对象会触发 TransactionTooLargeException，应在 ViewModel 或缓存层持有。",
      },
      {
        q: "对 mutableStateOf(listOf<Item>()) 持有的列表执行 list.add(x) 后界面无变化，根本原因是？",
        options: [
          "Compose 不支持 List 类型的状态",
          "state 引用未变且 equals 判定相等，未产生可见变化",
          "add 操作被 Snapshot 拒绝",
          "必须调用 notifyDataSetChanged",
        ],
        answer: 1,
        explanation:
          "Snapshot 通过比较新旧值判断是否失效，同一个可变列表实例在引用与内容上都未体现「替换」，因此不会通知观察者；应赋新列表或使用不可变集合。",
      },
      {
        q: "关于 derivedStateOf，下列说法正确的是？",
        options: [
          "它会主动在后台线程重算，因此线程安全",
          "它适合把高频变化的输入折叠成低频变化的输出",
          "它必须配合 rememberSaveable 使用才有意义",
          "它在组合之外读取时会自动启动协程",
        ],
        answer: 1,
        explanation:
          "derivedStateOf 在读取时重算，并在结果相等时停止向下失效，价值在于降低下游失效频率；它不管理线程，也不会自动启动协程，组合外消费应使用 snapshotFlow。",
      },
    ],
  },

  {
    id: "compose-layout-modifier",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "Modifier 顺序、测量与 Lazy 布局",
    subtitle: "一条修饰符链就是一次约束协商，顺序错了，点击区域和裁剪都会跟着错。",
    minutes: 44,
    difficulty: 3,
    tags: ["modifier", "measure", "subcompose", "lazy-layout"],
    keyPoints: [
      "Modifier 是不可变链表，调用顺序决定谁包裹谁：先写的在外层。",
      "测量阶段传递的是 Constraints，size 会写死约束，requiredSize 会无视父约束。",
      "一个 layout 必须对每个子节点恰好测量一次，SubcomposeLayout 是唯一在测量期组合的例外。",
      "Lazy 布局只组合可见项与预取项，key 决定状态身份，contentType 决定复用分桶。",
      "offset {}、graphicsLayer {} 把读取推迟到 layout/draw，是跳过重组的常规手段。",
    ],
    sections: [
      {
        type: "p",
        text: "Modifier 经常被当成样式数组，这是绝大多数布局 bug 的源头。它其实是一条不可变链表，每个元素在测量、布局、绘制、指针输入中的某一阶段介入，按链上的顺序包裹后面的内容。padding(16.dp).background(Red) 和 background(Red).padding(16.dp) 画出来完全不同，不是因为 API 怪，而是因为「谁先拿到约束、谁负责画背景」被顺序决定了。",
      },
      {
        type: "h",
        text: "一条链是怎么被折叠出来的",
      },
      {
        type: "p",
        text: "Modifier.then 把两条链拼成一条，组合期通过 foldIn 把每个 Element 依次折叠成一个包装后的节点；布局类修饰符实现 LayoutModifierNode，绘制类实现 DrawModifierNode，输入类实现 PointerInputModifierNode。链从左到右，前者包住后者：外层的 padding 先收缩约束，再把收缩后的约束交给内层，所以内层的背景只覆盖内容区。同一元素既有测量又有绘制职责时（例如 clip），它会在对应阶段各介入一次。",
      },
      {
        type: "code",
        title: "顺序决定几何",
        language: "kotlin",
        code: `// 背景只覆盖内容区，padding 是「外面那一圈」
Box(Modifier.padding(16.dp).background(Color.Red).size(48.dp))

// 背景覆盖含 padding 的整块，视觉上大了一圈
Box(Modifier.background(Color.Red).padding(16.dp).size(48.dp))

// 点击热区比视觉大：clickable 在 clip 之前介入
Box(
    Modifier
        .clickable { onClick() }
        .clip(RoundedCornerShape(12.dp))
        .size(40.dp)
)`,
      },
      {
        type: "h",
        text: "测量：约束是怎么被改写的",
      },
      {
        type: "p",
        text: "父节点传下来的是 Constraints(minWidth, maxWidth, minHeight, maxHeight)，每个布局修饰符都可以改它再传给子节点。size 把四个值写成同一个数并强制子节点接受；requiredSize 更进一步，直接无视父给的上下限，因此可能溢出并可被父节点裁剪；wrapContentSize 放松约束让子节点按自己想要的尺寸测量。IntrinsicSize 会触发一次额外的 intrinsics 测量，用来回答「如果宽度给定，你最小需要多高」，代价是两遍测量，在长列表里要慎用。MeasurePolicy 里对每个子节点必须恰好调用一次 measure，否则直接抛异常。",
      },
      {
        type: "code",
        title: "自定义 Layout：约束进，尺寸与位置出",
        language: "kotlin",
        code: `@Composable
fun FlowRow(
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    Layout(content = content, modifier = modifier) { measurables, constraints ->
        val maxWidth = constraints.maxWidth
        val placeables = measurables.map { it.measure(Constraints(maxWidth = maxWidth)) }

        var x = 0
        var y = 0
        var lineHeight = 0
        val positions = placeables.map { placeable ->
            if (x + placeable.width > maxWidth) {
                x = 0
                y += lineHeight
                lineHeight = 0
            }
            val offset = IntOffset(x, y)
            x += placeable.width
            lineHeight = maxOf(lineHeight, placeable.height)
            offset
        }

        layout(maxWidth, y + lineHeight) {
            placeables.forEachIndexed { index, placeable ->
                placeable.placeRelative(positions[index])
            }
        }
    }
}`,
      },
      {
        type: "table",
        headers: ["修饰符", "介入阶段", "典型误用"],
        rows: [
          ["padding / size", "测量", "与 background 顺序颠倒，背景范围不符预期"],
          ["offset(dp)", "布局，组合期读取", "用它做动画位移，每帧触发重组"],
          ["offset { }", "布局，布局期读取", "在 lambda 里写状态，导致布局被反复标脏"],
          ["graphicsLayer { }", "绘制", "用非 lambda 的 alpha 参数，位移仍走重组"],
          ["clickable + clip", "输入 / 绘制", "顺序颠倒，热区超出视觉边界"],
          ["semantics", "语义", "自定义绘制不写语义，读屏完全读不到"],
        ],
      },
      {
        type: "h",
        text: "SubcomposeLayout 与 Lazy：在测量期组合",
      },
      {
        type: "p",
        text: "普通布局的测量不允许组合，因为组合发生在测量之前。但有一类需求必须在知道尺寸之后才决定组合什么：LazyColumn 要先知道视口高度才能算可见项数量，Scaffold 要先量出 topBar 高度才能给内容区留空间。SubcomposeLayout 因此允许在测量阶段发起子组合，代价很直接——它破坏了「组合一次、测量多次」的假设，每次测量都可能产生新的组合工作，且无法被跳过。所以不要在普通场景滥用它，Lazy 的 item 里更不该再嵌一层。Lazy 又在这个机制上加了预取与复用：滚动方向上的下一项会在空闲时提前组合与测量，离开视口的槽位则被回收进池子并按 contentType 分桶复用。key 决定状态身份，contentType 决定复用分桶，两者写错的表现完全不同——key 写错是状态串行，contentType 写错是复用效率下降甚至复用出错误布局。",
      },
      {
        type: "code",
        title: "延迟读取：把状态读取移出组合",
        language: "kotlin",
        code: `// 位移每帧都在变，但只有 layout 阶段需要知道它
Box(
    Modifier.offset {
        IntOffset(animatedX.roundToInt(), 0)
    }
)

// 透明度同理：lambda 版本在绘制阶段读，避免整棵子树重组
Box(
    Modifier.graphicsLayer {
        alpha = animatedAlpha
        translationY = animatedY
    }
)

// 高频读取 + 低频输出：只有越过阈值才重组一次
val isScrolled by remember { derivedStateOf { listState.firstVisibleItemIndex > 0 } }`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "同向嵌套滚动 = 无限约束",
        text: "把 LazyColumn 放进可垂直滚动的 Column，子布局会收到高度无上限的约束，Lazy 无法计算可见项，直接抛「Vertically scrollable component was measured with an infinity maximum height constraints」。修法不是加一个魔法高度，而是让滚动只由一层负责：改用单个 LazyColumn 承载所有区块，或用 Modifier.height 显式给定高度并接受它不再是「撑满内容」。",
      },
      {
        type: "list",
        items: [
          "Modifier.fillMaxSize() 用在 Lazy item 里，导致每项都撑满视口，滚动像卡住",
          "weight 写在 Row/Column 之外的作用域，编译期就报错，却被误认为布局不生效",
          "IntrinsicSize.Min 用在 Lazy 列表的父层，触发两遍测量，滚动帧率腰斩",
          "rememberLazyListState 写在 if 分支里，切换 tab 后滚动位置归零",
          "自定义 Layout 里对同一个子节点 measure 两次，直接抛 IllegalStateException",
        ],
      },
      {
        type: "p",
        text: "Baseline 与 intrinsics 是两条最容易被忽略的测量路径。对齐基线的前提是子节点在测量结果里暴露 baseline，Row 作用域的 alignByBaseline 只是读取它；如果自己写 Layout 却只 place 不把 baseline 传下去，对齐会静默失效，表现是文字「看起来差一点」而不是报错。intrinsics 是另一条独立通道：父节点问「给定宽度，你至少要多高」，子节点必须实现 minIntrinsicHeight 之类的查询，这意味着额外一轮测量，成本随层级线性增长。典型场景是 Row 里用 IntrinsicSize.Min 让卡片等高，代价是每个 item 两遍测量；Lazy 布局不支持 intrinsics，把它放进这类容器会直接抛异常。还有一个更隐蔽的边界：Constraints 的 Infinity 不是一个大数而是一个标记，任何算术都会溢出，做计算前必须先判 hasBoundedWidth 与 hasBoundedHeight，否则会出现「负数尺寸」这种看似不可能的结果。测量约束是可被上游改写的，所以排查尺寸问题永远从「这个节点拿到的 constraints 是什么」开始，而不是从「我明明写了 48dp」开始。wrapContentSize 与 requiredSize 的区别也值得背下来：前者放松约束、让子节点按自身意愿测量，后者无视父约束、强行给出尺寸并接受被裁剪。布局修饰符的另一个代价是链越长测量调用越多：每个 LayoutModifierNode 都会包一层 measure，深度嵌套的可滚动列表里这层开销会随 item 数量叠加，把常用的几个修饰符合并成一个自定义节点是大型列表里常见的收敛手段，但它也会让调试变难。放置阶段还有两条纪律：placeRelative 会自动处理 RTL 而 place 不会，支持阿拉伯语等语言时用错会得到镜像错误；绘制顺序由 place 的调用顺序决定，后放置的覆盖先放置的，这与 zIndex 只在同一父节点内调整顺序的语义并不相同。最后记住测量是一个契约：同一组约束下多次 measure 必须得到相同结果，任何依赖父节点状态或外部可变数据的测量都会让预取与复用拿到过期尺寸，也会让 Compose 无法安全跳过未变化的子树。",
      },
      {
        type: "list",
        items: [
          "先在 Layout Inspector 看该节点拿到的 constraints 与实际尺寸，确认是约束被改写还是结果被忽略",
          "再核对修饰符顺序，尤其是 padding 与 background、clickable 与 clip 的相对位置",
          "怀疑两遍测量时，在 MeasurePolicy 里计数，并在 Perfetto 里看 measure 时间是否翻倍",
          "Lazy 内出现异常高度或崩溃，先查是否有同向滚动容器或 fillMaxSize 造成的无限约束",
          "对齐异常先查 baseline 是否被自定义 layout 丢弃，而不是先怀疑字体或行高",
          "涉及 RTL 时检查用了 place 还是 placeRelative，前者不会镜像",
          "把 item 高度固定或给出明确上限，往往比调优测量代码更能消除滚动抖动",
          "自定义 Layout 之前先确认能否用内置布局组合出来，自研测量的维护成本常被低估",
          "measure 里不要读可变全局状态或做 IO，预取与复用会拿到过期尺寸",
        ],
      },
      {
        type: "p",
        text: "排查布局问题要按阶段看。Layout Inspector 能给出每个节点的测量尺寸、约束来源与放置位置，比读代码快得多；怀疑测量次数过多时，在 MeasurePolicy 里打点计数，配合 Perfetto 的 measure/layout slice 看单帧耗时；怀疑无效重组导致布局反复执行，就看该节点的 recomposition count 是否与滚动帧数同阶。最后用 Macrobenchmark 的滚动场景做回归，指标是 P90 帧时长与丢帧率——布局问题的修复必须能在数字上体现，否则很可能只是换了个地方卡。",
      },
    ],
    interview: [
      {
        q: "Modifier 的顺序为什么重要？请用 padding 和 background 举例。",
        level: "高频",
        a: "Modifier 是一条从外到内的链，每个元素包裹它后面的内容，并在不同阶段介入。padding 在测量阶段收缩约束再交给内层，background 在绘制阶段按自己拿到的尺寸画底色。padding 在前时，background 拿到的是收缩后的区域，所以只覆盖内容；background 在前时，它拿到外层完整区域，padding 只是把内容往里推。同理，clickable 放在 clip 之前，热区就大于视觉边界。记住「先写的在外层」，绝大多数顺序问题都能推出来。",
      },
      {
        q: "size、requiredSize、wrapContentSize 在约束处理上有什么不同？",
        level: "高频",
        a: "size 把约束写成固定的 min=max=指定值再传给子节点，子节点必须在这个尺寸内布局，但父节点最终仍可能裁剪它。requiredSize 直接忽略父节点给的上下限，强行按指定尺寸测量，因此内容可能溢出父容器。wrapContentSize 相反，它放松约束，让子节点按自身期望的尺寸测量，再由自己决定如何对齐。三者都改约束，区别在于「以谁的意愿为准」，以及溢出时由谁负责。",
      },
      {
        q: "SubcomposeLayout 解决了什么问题？为什么不能滥用？",
        level: "进阶",
        a: "它允许在测量阶段发起子组合，从而根据已测出的尺寸决定组合什么，典型场景是 Lazy 列表按视口高度决定可见项、Scaffold 根据 topBar 高度给内容区留白。滥用的问题在于它打破了「组合先于测量」的假设：每次测量都可能触发新的组合工作，这部分工作无法被跳过，也无法被常规的重组优化覆盖。在滚动场景里嵌套使用，会让测量与组合互相驱动，帧时间不可预测。能用普通 Layout 表达的，就不要用 SubcomposeLayout。",
      },
      {
        q: "Lazy 列表的 key 和 contentType 分别影响什么？",
        level: "进阶",
        a: "key 影响状态身份：item 的 remember、动画、焦点都挂在 key 上，重排或删除时 Compose 靠它把状态搬到正确的位置，没有 key 就会按位置串。contentType 影响复用分桶：滚动时回收的槽位按类型归类，只有同类型才能复用组合结构与测量结果，类型混在一起会让复用效率下降，严重时复用到布局假设不同的结构上，出现错位。实践上 key 用稳定业务 id，contentType 用「布局结构」而不是「数据类型」，同一结构的不同数据应共享类型。",
      },
      {
        q: "为什么把 LazyColumn 放进可滚动的 Column 会崩溃？背后的约束语义是什么？",
        level: "系统",
        a: "可滚动容器在测量子节点时会把自身方向的最大高度设为 Infinity，因为它不知道内容有多高，也不打算限制。Lazy 布局需要知道视口高度才能计算可见项数量与预取范围，拿到无限约束就无法完成这个计算，于是主动抛出异常而不是给出错误结果。这不是实现缺陷，而是约束语义冲突：两个都想「由内容决定高度」的滚动容器不能嵌套。正确做法是只保留一层滚动，或者给内层一个确定高度。",
      },
      {
        q: "如何定位一次滚动掉帧是测量、组合还是绘制的问题？",
        level: "系统",
        a: "先在 Perfetto 里看单帧的 slice 分布：recompose 占比高说明组合在反复执行，measure/layout 占比高说明约束不稳定或触发了 intrinsics 两遍测量，draw 占比高说明绘制指令过多或存在每帧分配。再用 Layout Inspector 的 recomposition counts 对照，若某个 item 的重组次数与滚动帧数同阶，基本可以确定是读取位置太靠上或参数不稳定。最后用 Macrobenchmark 的 FrameTimingMetric 在 release 构建上量化，注意 debug 构建的 Compose 开销要大得多，用它下结论会误判。",
      },
    ],
    quiz: [
      {
        q: "Box(Modifier.padding(16.dp).background(Color.Red)) 的实际效果是？",
        options: [
          "红色背景覆盖含 padding 的整块区域",
          "红色背景只覆盖 padding 内部的内容区",
          "padding 被忽略，背景覆盖整个父容器",
          "编译期报错，background 必须在 padding 之前",
        ],
        answer: 1,
        explanation:
          "padding 在链的前面，先收缩约束再交给内层，background 只拿到收缩后的区域，因此背景不包含 padding 那一圈。",
      },
      {
        q: "把 LazyColumn 放进垂直可滚动的 Column 中，最可能发生什么？",
        options: [
          "自动变成嵌套滚动，正常工作",
          "子项全部一次性组合，内存暴涨",
          "抛出无限高度约束异常",
          "滚动方向被自动改为水平",
        ],
        answer: 2,
        explanation:
          "外层滚动容器给子节点的高度上限是 Infinity，Lazy 无法据此计算可见项，于是主动抛出「infinity maximum height constraints」异常。",
      },
      {
        q: "用 Modifier.offset { IntOffset(x, 0) } 替代 Modifier.offset(x.dp) 的主要收益是？",
        options: [
          "支持负数偏移",
          "位移在布局阶段读取，避免每帧重组",
          "自动处理 RTL 布局",
          "减少一次测量",
        ],
        answer: 1,
        explanation:
          "lambda 版本把状态读取推迟到布局阶段，只有布局被标脏而不触发组合；参数版本在组合期读取，位移每帧变化就会每帧重组。",
      },
    ],
  },

  {
    id: "compose-effects",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "Effect 的时序、取消与作用域",
    subtitle: "副作用不是「组合完成后顺手执行」，它有明确的阶段、键与生命周期。",
    minutes: 38,
    difficulty: 3,
    tags: ["LaunchedEffect", "DisposableEffect", "rememberUpdatedState", "lifecycle"],
    keyPoints: [
      "组合 → 应用变更 → 执行副作用，这个顺序是 Compose 保证的，也是所有时序推理的起点。",
      "key 表达的是身份而非参数：key 变化意味着取消旧工作、清理旧资源、从头再来。",
      "长生命周期协程必须用 rememberUpdatedState 取最新回调，否则捕获的是启动时的闭包。",
      "rememberCoroutineScope 绑定组合，离开即取消；跨页面存活的工作不属于它。",
      "LaunchedEffect 不感知页面可见性，前台后台的生命周期语义要交给 lifecycle 库补上。",
    ],
    sections: [
      {
        type: "p",
        text: "把 effect 当成「组件挂载后执行」是 React 的心智模型，套到 Compose 上会立刻错位：Compose 没有挂载与卸载的概念，只有组合的出现与消失，而且一次重组可能只重跑整个函数体的一部分。effect 存在的理由，是 composable 函数必须保持幂等：它只描述界面，不能顺手发请求、注册监听。把副作用挤进明确的 API，运行时才能替你决定何时执行、何时取消。",
      },
      {
        type: "h",
        text: "一次重组的完整时序",
      },
      {
        type: "p",
        text: "状态变化触发 Recomposer 重组后，流程是：在 Snapshot 的变更上下文中执行 composable 函数，把节点变更写入 Composition；随后 applyChanges 把这些变更提交给 Applier，并在这期间按声明顺序执行 SideEffect、DisposableEffect 的注册与清理；最后进入测量、布局、绘制。LaunchedEffect 的协程在 apply 之后才被启动并派发，所以它的第一段代码不会在组合函数返回前同步执行。记住这个顺序，就能推断出「为什么副作用里读到的状态一定是已提交的版本」。",
      },
      {
        type: "code",
        title: "用日志看清执行顺序",
        language: "kotlin",
        code: `@Composable
fun Demo(flag: Boolean) {
    Log.d("fx", "composition")                 // 每次重组都执行

    SideEffect { Log.d("fx", "side-effect") }  // 每次成功 apply 后执行一次

    LaunchedEffect(flag) {                     // flag 变 → 取消旧协程、启动新协程
        Log.d("fx", "launched start")
        delay(1_000)
        Log.d("fx", "launched end")
    }

    DisposableEffect(flag) {
        Log.d("fx", "attach")
        onDispose { Log.d("fx", "detach") }    // 离开组合或 flag 变化时先执行
    }
}`,
      },
      {
        type: "table",
        headers: ["API", "执行时机", "清理方式", "适合做什么"],
        rows: [
          ["SideEffect", "每次成功重组之后", "无", "把状态同步给非 Compose 世界"],
          ["LaunchedEffect", "进入组合或 key 变化时启动", "协程取消", "挂起加载、动画、收集流"],
          ["DisposableEffect", "进入组合或 key 变化时注册", "onDispose", "注册/注销监听、绑定生命周期"],
          ["rememberCoroutineScope", "组合时创建", "离开组合取消", "事件回调里发起一次性工作"],
          ["produceState", "进入组合时启动", "离开组合取消", "把异步源转成 State"],
        ],
      },
      {
        type: "h",
        text: "key 是身份，不是依赖",
      },
      {
        type: "p",
        text: "LaunchedEffect(key) 的 key 变化时，旧协程被取消、新协程被启动，中间没有「等待上一次结束」的保证；DisposableEffect 同理，先 onDispose 再重新注册。因此 key 应该表达「这份工作的身份」：对着 userId 加载就传 userId，不要传整个 UI state，否则每次输入都重启请求。多个值组合成 key 时要显式包一层，并接受「一个变化就整体重启」的语义。多个 effect 之间的清理顺序没有可靠约定，不要写出依赖顺序的代码。",
      },
      {
        type: "code",
        title: "rememberUpdatedState 与资源清理",
        language: "kotlin",
        code: `@Composable
fun PlayerScreen(player: Player, onPrepared: () -> Unit) {
    // 回调每次重组都可能是新实例；长协程里必须读最新的那一个
    val currentOnPrepared by rememberUpdatedState(onPrepared)

    LaunchedEffect(player) {
        player.prepare()
        currentOnPrepared()          // 而不是捕获启动时的 onPrepared
    }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(state: Int) {
                analytics.onState(state)
            }
        }
        player.addListener(listener)
        onDispose { player.removeListener(listener) }   // 注册与注销用同一个实例
    }
}`,
      },
      {
        type: "p",
        text: "rememberUpdatedState 解决的是闭包捕获问题：协程启动时捕获的是那一刻的 lambda，之后父组件传入新 lambda 也不会自动生效。把 lambda 放进 State，在协程内部通过 State 读取，就总能拿到最新值，而且不会因为 lambda 变化而重启协程。与之相对的是 rememberCoroutineScope：它给你的 scope 在组合消失时被取消，所以任何「用户离开页面也要继续」的工作（上传、下载、写库）都应该放到 ViewModel 或 WorkManager。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要在组合体里直接启动协程或发请求",
        text: "组合函数会被频繁调用，甚至在一次帧内被多次调用，任何写在函数体里的 IO 都会按重组次数放大。正确位置只有三类：event 回调（点击、滑动）、effect（LaunchedEffect/DisposableEffect）、以及 ViewModel 的 init 或显式方法。判断标准很简单——这段代码执行两次会不会产生重复副作用？如果会，它就不该出现在函数体里。",
      },
      {
        type: "h",
        text: "生命周期与取消边界",
      },
      {
        type: "p",
        text: "LaunchedEffect 只感知「是否还在组合里」，不感知页面是否在前台。应用退到后台时组合仍然存在，协程继续跑，collect 也继续收。要让收集随可见性暂停，用 collectAsStateWithLifecycle，或在 effect 内部包 repeatOnLifecycle(Lifecycle.State.STARTED)。一次性事件（弹 snackbar、导航）可以用 LifecycleEventEffect 或 Channel/SharedFlow 配合 repeatOnLifecycle，而不是把事件塞进 State 里让它在旋转屏幕后重放。",
      },
      {
        type: "list",
        items: [
          "LaunchedEffect(Unit) 里读了一个会变的参数：永远读到首帧的旧值",
          "DisposableEffect 里注册了监听但没有 onDispose：页面来回进出后回调被调用 N 次",
          "用 rememberCoroutineScope 启动上传任务：用户一返回列表，任务被静默取消",
          "把整个 UiState 当 key：每敲一个字就取消并重启一次网络请求",
          "在 LaunchedEffect 里写 while(true) 轮询但不检查 isActive：协程取消后仍在跑一轮",
        ],
      },
      {
        type: "p",
        text: "effect 的存活单位是 group，而不是「这段代码」。if/else 的两个分支各自是独立 group，切换时旧分支的 effect 被 dispose、新分支的 effect 重新启动——哪怕两段代码语义上是同一个任务，也会完整经历一次取消与重建，所以「切换 tab 后请求又发了一遍」不是 bug，而是身份变了。要让一段 UI（连同它的 remember 与 effect）在树中换位置时保持存活，用 movableContentOf 把内容变成可移动的：它被移到新位置时不重建组合，只有真正离开才销毁，共享元素转场、拖拽重排、小屏页面转大屏详情都靠它。反过来用 key 去「固定」一个 effect，得到的是「状态跟着 key 走」而不是「跟着数据走」，数据换了 key 没换时就会读到上一份数据。produceState 可以当作模板读：一个 remember 出来的 mutableStateOf，加一个 LaunchedEffect 启动生产者，再加 awaitDispose 在取消时收尾——它把「effect 负责生命周期、State 负责结果」这个分工写死了。snapshotFlow 是反向的桥：把 State 的读取变成冷流，收集开始时才订阅、取消时退订，因此它适合把状态变化交给协程侧处理，而不是在组合里做副作用。取消是协作式的：协程被 cancel 之后挂起点抛 CancellationException，但阻塞在 IO 或 native 调用里的代码不会立刻停，所以清理要放在 finally 或 onDispose，而不是取消后的下一行。同一组合里多个 effect 按声明顺序注册，但协程的调度顺序没有保证，不要写出「B 依赖 A 已启动」的代码。rememberCoroutineScope 与组合同生命周期，可它启动的协程不会因 key 变化而重启：事件驱动的短任务适合它，持续性的工作不适合。还有一个常见边界：在 LaunchedEffect 里调用挂起的 UI 操作（showSnackbar、animateScrollToItem）会随 effect 取消而中断，若希望它跑完，就不该把 scope 绑在可能被重启的 key 上。判断一段逻辑该放哪里，可以问三个问题：它需要读写 Compose 状态吗？它的生命周期该跟着页面还是跟着数据？它失败时要不要在 UI 上呈现？答案都指向页面时用 effect，指向数据时用 ViewModel，指向进程时用 WorkManager。",
      },
      {
        type: "list",
        items: [
          "key 每次重建（传了新建 lambda 或含 List 的 data class），协程被反复取消重启",
          "effect 写在条件分支里，分支切换时旧 effect dispose、新 effect 启动，看起来像执行两次",
          "组合体内直接发请求或注册监听，重组几次就执行几次",
          "DisposableEffect 注销时用了新实例，remove 失败，回调随注册次数累积",
          "用 SideEffect 做一次性初始化，每次重组都重跑且无法取消",
          "在 LaunchedEffect 里 while(true) 轮询却不检查 isActive，取消后仍跑完一轮",
          "ViewModel 里 launch 的任务在页面销毁后继续持有 UI 引用，LeakCanary 会指到这条链",
          "把 flow.collect 直接写在 effect 里，缺少 repeatOnLifecycle，退到后台仍在收",
          "把网络请求写在 LaunchedEffect 而不是 ViewModel，旋转屏幕会取消并重发",
          "两个 effect 之间用共享变量传状态，调度顺序不保证时会读到 null",
        ],
      },
      {
        type: "p",
        text: "测试 effect 的关键是控制时钟。ComposeTestRule 的 mainClock.autoAdvance 关掉之后，可以精确推进帧，断言「第几帧时协程执行到了哪一步」，避免依赖 Thread.sleep 的脆弱用例。线上则靠 Perfetto：composition tracing 会把 effect 的执行挂到对应 scope 下，配合 logcat 的时间戳能看出「一次点击触发了多少次副作用」。一个健康的页面，副作用次数应当与用户意图次数一致，而不是与重组次数一致。",
      },
    ],
    interview: [
      {
        q: "LaunchedEffect 和 rememberCoroutineScope 的本质区别是什么？",
        level: "高频",
        a: "LaunchedEffect 在进入组合或 key 变化时自动启动协程，并在离开组合或 key 变化时取消，它是「声明式」的：你描述这段工作依附于什么身份。rememberCoroutineScope 只是给你一个与组合同生共死的 scope，什么时候启动由你决定，通常用于事件回调里的一次性工作。选型标准是触发源：由状态或身份驱动的持续工作用 LaunchedEffect，由用户事件驱动的短任务用 scope.launch。两者都不适合「用户离开也要继续」的任务。",
      },
      {
        q: "SideEffect 和 LaunchedEffect(Unit) 看起来都是「执行一次」，区别在哪？",
        level: "高频",
        a: "SideEffect 在每一次成功重组之后都会执行，它是「把当前组合的结果同步出去」的钩子，不涉及挂起，也不能取消。LaunchedEffect(Unit) 只在进入组合时启动一次协程，之后重组不再重新执行，直到离开组合。前者适合把状态同步给分析或非 Compose 组件，后者适合挂起加载。把 SideEffect 当一次性初始化用，会在每次重组时重复执行；把 LaunchedEffect(Unit) 当同步钩子用，则拿不到后续的变化。",
      },
      {
        q: "为什么在长协程里直接使用外部传入的 lambda 会出问题？rememberUpdatedState 怎么修？",
        level: "进阶",
        a: "协程启动时捕获的是那一刻的闭包，之后父组件重组传入新的 lambda，旧协程仍然持有旧的引用，表现为「回调里读到的状态永远是旧的」或者「点击后执行的还是上一次的逻辑」。rememberUpdatedState 把 lambda 放进一个 State，协程内部通过 State 读取，于是每次执行都拿到最新值，同时因为 key 没变，协程不会被重启。这是「用读取代替重启动」的典型手法，代价是多一次状态读，别放在每帧热路径里。",
      },
      {
        q: "effect 的 key 应该怎么选？把整个 UiState 当 key 会怎样？",
        level: "进阶",
        a: "key 应当表达这段工作的身份，例如要加载的对象 id、要监听的连接、要绑定的生命周期节点。把整个 UiState 当 key，意味着任何字段变化都会取消旧协程并重启，输入框每敲一个字就发一次请求，而且旧请求被取消、结果丢失。正确做法是把 key 收敛到真正决定「这是不是同一份工作」的字段上，其余变化通过 rememberUpdatedState 或 snapshotFlow 读取。若确实需要「变化即重启」，也要确认取消语义是可接受的。",
      },
      {
        q: "页面退到后台，LaunchedEffect 里的收集会停吗？正确的生命周期感知写法是什么？",
        level: "系统",
        a: "不会。LaunchedEffect 只与组合的存在性绑定，应用进入后台时组合还在，协程继续运行，Flow 继续收集，可能造成后台耗电与无谓请求。生命周期感知的做法是用 collectAsStateWithLifecycle，它在 STARTED 以下自动停止收集、回到前台再恢复；或者在 effect 内用 repeatOnLifecycle(STARTED) 包住收集逻辑。注意这解决的是「收集的启停」，不解决「状态的存活」——状态该在 ViewModel 里，随进程而不是随页面存活。",
      },
      {
        q: "线上出现「退出页面后回调还在触发，导致崩溃」，你如何定位并给出修复方案？",
        level: "系统",
        a: "先确认回调来源：若是系统服务或第三方 SDK 的监听，几乎一定是 DisposableEffect 注册了却没在 onDispose 注销，或者 onDispose 里注销的对象与注册的不是同一个实例。修复是把注册与注销写在同一对括号里，并用同一个局部变量持有监听器，避免每次重组 new 一个新的导致 remove 失败。再往深一层，要检查是否有单例持有了 Activity 或 View 的引用，这种泄漏会让「页面已销毁但对象还活着」，LeakCanary 能直接给出引用链。验证方式是在测试里反复进出页面 N 次，断言回调次数不随次数增长。",
      },
    ],
    quiz: [
      {
        q: "SideEffect 的执行时机是？",
        options: [
          "只在首次进入组合时执行一次",
          "每次成功重组并应用变更之后执行",
          "在组合函数执行之前执行",
          "在页面 onResume 时执行",
        ],
        answer: 1,
        explanation:
          "SideEffect 挂在 applyChanges 阶段，每次成功重组都会执行一次，用于把当前结果同步给非 Compose 世界，不具备一次性语义。",
      },
      {
        q: "LaunchedEffect(key) 的 key 发生变化时，会发生什么？",
        options: [
          "旧协程继续运行，新协程并行启动",
          "旧协程被取消，新协程启动",
          "协程暂停直到 key 恢复",
          "只有副作用被跳过，协程不变",
        ],
        answer: 1,
        explanation:
          "key 变化被视为身份变化，Compose 取消旧协程并启动新协程，且不保证等待旧协程结束，因此清理逻辑不能依赖它的完成。",
      },
      {
        q: "长生命周期协程需要调用外部最新的回调，正确做法是？",
        options: [
          "把回调作为 LaunchedEffect 的 key",
          "用 rememberUpdatedState 包裹回调并在协程内读取",
          "在协程里用 @Volatile 修饰回调",
          "每次重组时重启协程以获取新回调",
        ],
        answer: 1,
        explanation:
          "rememberUpdatedState 让协程通过 State 读取最新 lambda，既避免捕获旧闭包，也不会因为回调变化而重启协程；把回调当 key 会导致每次重组都重启。",
      },
    ],
  },

  {
    id: "compose-navigation-hilt",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "Navigation Compose 与 Hilt 作用域",
    subtitle: "返回栈条目就是一个 ViewModelStoreOwner，作用域选错，状态就会跨页面乱窜。",
    minutes: 41,
    difficulty: 3,
    tags: ["navigation", "hilt", "viewmodel", "deep-link"],
    keyPoints: [
      "NavBackStackEntry 同时是 LifecycleOwner、ViewModelStoreOwner 与 SavedStateRegistryOwner。",
      "hiltViewModel() 以最近的 ViewModelStoreOwner 为准，默认绑定到当前 destination。",
      "类型安全路由把参数变成可序列化对象，但 SavedStateHandle 仍然受 Bundle 大小限制。",
      "深链直达时返回栈需要合成，否则用户按返回会直接退出应用。",
      "跨页面共享状态要么提升到 graph 作用域，要么显式接受 activity 作用域的生命周期。",
    ],
    sections: [
      {
        type: "p",
        text: "Navigation 的常见误解是「它负责跳转」。它真正负责的是返回栈：一个有序的 NavBackStackEntry 列表，每次导航都是对这份列表的变更，NavHost 观察它并组合栈顶目的地的内容。因为每个 entry 自己实现了 LifecycleOwner、ViewModelStoreOwner 与 SavedStateRegistryOwner，返回栈天然就是作用域边界——出栈意味着生命周期销毁、ViewModel 清理、保存状态回收。把这三件事理解了，Hilt 的作用域问题基本不会再错。",
      },
      {
        type: "h",
        text: "NavHost 里到底有什么",
      },
      {
        type: "p",
        text: "NavController 持有 NavGraph 与返回栈，图里每个 destination 有唯一 route。navigate 时创建新 entry 并压栈，旧的 entry 退出前台状态，NavHost 只组合栈顶的内容，但旧 entry 的 ViewModel 仍然存活，直到出栈才被清除。这也是「返回上一页时状态还在」的原因：页面被移出组合，但它的 ViewModelStore 没有被销毁。popUpTo、launchSingleTop、saveState/restoreState 都是在操作这份栈与对应的状态保存策略。",
      },
      {
        type: "code",
        title: "类型安全路由与底部导航的状态保存",
        language: "kotlin",
        code: `@Serializable data object Home
@Serializable data object Settings
@Serializable data class Profile(val id: String)

NavHost(navController, startDestination = Home) {
    composable<Home> {
        HomeScreen(onOpen = { id -> navController.navigate(Profile(id)) })
    }
    composable<Profile> { entry ->
        val profile: Profile = entry.toRoute()   // 参数即对象，编译期校验
        ProfileScreen(id = profile.id)
    }
}

// 切换 tab：保存离开者的栈，恢复进入者的栈
navController.navigate(Settings) {
    popUpTo(navController.graph.findStartDestination().id) { saveState = true }
    launchSingleTop = true
    restoreState = true
}`,
      },
      {
        type: "table",
        headers: ["作用域", "获取方式", "销毁时机", "典型用途"],
        rows: [
          ["Destination", "hiltViewModel()", "该 entry 出栈", "页面级状态、加载逻辑"],
          ["Graph", "hiltViewModel(navController.getBackStackEntry<G>())", "整张子图出栈", "结算流程内多页共享"],
          ["Activity", "viewModel() 在 Activity 层获取", "Activity 销毁", "跨导航栏的会话级状态"],
          ["Application", "Hilt Singleton", "进程结束", "缓存、数据库、网络客户端"],
        ],
      },
      {
        type: "h",
        text: "深链与返回栈合成",
      },
      {
        type: "p",
        text: "从外部直接打开 Profile/42，如果没有为它准备返回路径，返回栈里就只有这一页，用户按返回会退出应用。Navigation 支持 declarative deep link：在 composable 上声明 deepLinks，并在 manifest 里配 intent-filter，NavController 会在处理时尝试把中间节点合成进栈。这个合成依赖图的层级，因此目标必须是某个图的子节点；扁平图里的兄弟页面不会被自动补上。经验做法是把深链入口当成图的入口节点，或在 handleDeepLink 之前手动 navigate 到父级并 popUpTo。",
      },
      {
        type: "h",
        text: "Hilt 的注入路径",
      },
      {
        type: "p",
        text: "hiltViewModel() 先取 LocalViewModelStoreOwner，通常是当前 NavBackStackEntry，再用 HiltViewModelFactory 创建实例。Hilt 通过 CreationExtras 把 SavedStateHandle 的默认参数、Application 以及 entry 的作用域信息传进去，所以构造函数里可以直接声明 SavedStateHandle 并读到导航参数。ViewModel 的作用域由 owner 决定，与在哪个 composable 里调用无关；两个页面各自调用 hiltViewModel() 会拿到两个不同实例，因为它们的 owner 不同。",
      },
      {
        type: "code",
        title: "构造参数、作用域与状态",
        language: "kotlin",
        code: `@HiltViewModel
class ProfileViewModel @Inject constructor(
    private val repo: ProfileRepository,
    savedStateHandle: SavedStateHandle,
) : ViewModel() {
    private val id: String = checkNotNull(savedStateHandle.toRoute<Profile>().id)
    val state: StateFlow<UiState> = repo.observe(id)
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), UiState.Loading)
}

@Composable
fun ProfileScreen(navController: NavHostController) {
    val vm: ProfileViewModel = hiltViewModel()   // owner = 当前 destination
    val checkout: CheckoutViewModel = hiltViewModel(
        navController.getBackStackEntry<CheckoutGraph>()  // 提升到子图作用域
    )
}`,
      },
      {
        type: "p",
        text: "模块化之后，导航图通常由各 feature 模块各自贡献：每个模块暴露一个扩展函数，把目的地注册进同一个 NavGraphBuilder，宿主只负责组装与决定起始页。这样做的代价是 route 成了跨模块契约，改名就是破坏性变更；收益是导航关系可被编译期检查，深链、埋点与登录拦截能收在一处处理。判断分层是否合理，看 graph 的层级是否与 feature 边界一致——如果不一致，「共享 ViewModel」就会被逼着提升到 Activity 作用域，作用域设计从此失控。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "hiltViewModel 在 NavHost 之外调用会落到 Activity",
        text: "如果把 hiltViewModel() 写在 NavHost 的父级可组合里，LocalViewModelStoreOwner 是 Activity，拿到的是 Activity 作用域的实例，不会被出栈销毁。表现是「退出页面再进来，状态还是上次的」，或者数据在用户之间串。需要页面级状态时，务必在 composable 目的地的内部获取 ViewModel；需要跨页共享时，显式用 graph 作用域，而不是靠位置碰运气。",
      },
      {
        type: "list",
        items: [
          "把 NavController 当参数层层下传：页面与导航耦合，无法单测与预览",
          "popUpTo 写错目标，导致返回栈越积越深，内存与状态一起膨胀",
          "深链进入二级页却没有父级，返回直接退出，被用户当成崩溃",
          "在 Activity 作用域持有页面 ViewModel，页面数据在用户间串",
          "saveState 开着但状态没有实现可保存，恢复后回到默认值，用户以为丢数据",
        ],
      },
      {
        type: "p",
        text: "路由参数的类型决定了能传什么。类型安全路由支持基本类型、String、枚举、可空与默认值；复杂对象要么自定义 NavType 完成序列化，要么只传 id 让目的地自己去取——后者几乎总是更好的选择，因为参数最终要进 Bundle，大对象会撞上 TransactionTooLarge。字段改名等于协议变更：老版本深链、已保存的返回栈在恢复时都会反序列化失败，需要 @SerialName 兼容或做迁移。SavedStateHandle 的写入发生在 onStop 之前，它和 rememberSaveable 一样受 Bundle 限制，所以「把列表塞进 SavedStateHandle」是典型的定时炸弹。图的作用域语义也常被误解：嵌套图里的目的地共享同一个 graph owner，把 ViewModel 提升到 graph 意味着整个流程共享、流程出栈才销毁；Activity 作用域在多窗口或分屏下可能承载多份流程，二者不是包含关系而是并列选择，依据是「这份状态的生命周期该由谁决定」。深链合成同样依赖图层级：NavController 只能沿已声明的父子关系补栈，扁平图里的兄弟页面补不出来，这也是深链入口通常被建模成图入口节点的原因。还有一个实践细节：导航发生在组合期间会抛异常（重组中直接 navigate），必须放进事件回调或 LaunchedEffect；多个入口同时触发导航时用 launchSingleTop 或去抖，否则会叠出两个相同目的地。返回手势与预测性返回在 Android 14 之后由系统驱动动画，自定义 NavHost 转场时要确认没有和系统返回冲突。另一个容易忽略的点是 entry 的 SavedStateHandle 与 rememberSaveable 共享同一份状态空间：同名 key 会互相覆盖，自定义 key 要带模块前缀。返回栈恢复时 Navigation 会重建整条栈，但每个 entry 的 ViewModel 都是新建的——恢复后的页面必须能从保存数据重建，而不能依赖内存里的旧实例。测试导航用 TestNavHostController 比真实 Activity 更可控：它能直接读取当前 route 序列，断言 popUpTo 与 saveState 的效果；ViewModel 侧用 HiltTestApplication 加 TestInstallIn 替换仓库，才能覆盖「出栈后 onCleared 被调用」这种生命周期断言。Hilt 与 Navigation 的版本也要一起升，hilt-navigation-compose 依赖 entry 的 API，版本错配的典型症状是找不到 getBackStackEntry 的泛型重载，或运行期 hiltViewModel 取到错误的 owner。还有一条纪律：不要把 NavController 作为参数层层下传给普通 composable，页面只暴露语义化回调，导航策略集中在 NavHost 层，这样页面才能预览、单测并复用到别的宿主。",
      },
      {
        type: "list",
        items: [
          "打印 currentBackStackEntry 的 route 序列，确认压栈出栈符合预期，而不是「看起来跳对了」",
          "确认 hiltViewModel 的 owner：在 NavHost 外调用会落到 Activity，出栈不销毁",
          "用 adb am start 发带 data 的 Intent 验证深链，再连按返回确认栈被合成",
          "打开开发者选项的「不保留活动」，验证进程死亡后的恢复路径",
          "用 LeakCanary 观察 NavBackStackEntry 与 ViewModel 是否在出栈后被回收",
          "检查 saveState 与 restoreState 是否成对使用，只开一个会导致状态既不保存也不恢复",
          "多个入口共享同一目的地时确认 launchSingleTop，避免重复入栈与重复请求",
          "route 里传大对象前先估 Bundle 大小，超过阈值就改成只传 id",
          "把 NavController 传进叶子组件会让页面无法预览与复用，改为暴露 onBack、onOpen 这类回调",
        ],
      },
      {
        type: "p",
        text: "验证导航问题要看栈本身。开发期打印 navController.currentBackStackEntry 的 route 序列，或在测试里用 TestNavHostController 断言「点击后栈顶是不是期望的 destination」。作用域问题用 LeakCanary 与实例计数最直接：在 ViewModel 的 init 与 onCleared 打点，反复进出页面五十次，实例数应当收敛而不是线性增长。启动性能则用 Macrobenchmark 的 StartupTimingMetric，把深链直达冷启动与正常冷启动分开测——深链合成返回栈本身是有成本的。",
      },
    ],
    interview: [
      {
        q: "为什么说 NavBackStackEntry 是作用域边界？它实现了哪几个接口？",
        level: "高频",
        a: "它同时实现 LifecycleOwner、ViewModelStoreOwner 与 SavedStateRegistryOwner，因此一个 entry 就能承载一套完整的「有生命周期的状态容器」。压栈时 entry 进入 RESUMED，出栈时先降到 DESTROYED 再清理 ViewModelStore，同时触发保存与恢复。这解释了为什么页面级 ViewModel 会随出栈销毁、为什么旋转屏幕后状态能恢复，也解释了 hiltViewModel() 为什么默认落在当前目的地。",
      },
      {
        q: "hiltViewModel() 如何决定作用域？跨页面共享状态有哪些做法？",
        level: "高频",
        a: "它读取 LocalViewModelStoreOwner，通常是当前的 NavBackStackEntry，然后把 owner 交给 HiltViewModelFactory 创建实例，因此实例生命周期等于该 entry。跨页面共享有三条路：提升到 graph 作用域，用 navController.getBackStackEntry<Graph>() 作为 owner；提升到 Activity 作用域，直接在该层取 viewModel()；或者干脆下沉到数据层，用单例仓库加 Flow 让各页面各自持有 ViewModel。前两种改变的是 ViewModel 的存活范围，第三种改变的是状态归属，通常更干净。",
      },
      {
        q: "深链直接打开二级页面，为什么按返回会退出应用？怎么修？",
        level: "进阶",
        a: "因为外部 Intent 只指定了目标，系统不会自动补齐中间的导航层级，返回栈里只有目标页，pop 之后自然退出。修复依赖图的层级设计：把二级页挂在某个图下，声明 deepLinks 让 NavController 合成父级；或者在 handleDeepLink 前手动 navigate 到首页再导航到目标，并用 popUpTo 控制栈的形状。还要注意 launchMode 与 onNewIntent，避免同一页面被压入多次。测法很直接：用 adb 发一条带 data 的 Intent，然后连按返回，看是否回到首页。",
      },
      {
        q: "类型安全路由相比字符串路由解决了什么？它没解决什么？",
        level: "进阶",
        a: "它把参数从字符串拼装换成可序列化对象，路由与参数在编译期校验，重构时不会漏改，也不用再手写 URL 编码与默认值。它没有改变底层限制：参数最终仍要进 Bundle，大对象、复杂嵌套、非 Parcelable 类型依然有 TransactionTooLarge 的风险；进程重建后参数要能反序列化，版本升级导致 schema 变化时需要迁移策略。所以最佳实践是只传 id 这类稳定标识，内容由 ViewModel 从数据层加载。",
      },
      {
        q: "为什么把 NavController 传给每个页面是个坏设计？替代方案是什么？",
        level: "系统",
        a: "它把页面与具体导航实现绑死，页面无法在预览、测试或其它宿主中复用，还会让「谁能去哪」变得不可追踪，返回栈行为散落在各处。替代方案是页面只暴露语义化回调，例如 onBack、onOpenProfile(id)，由 NavHost 层统一决定这些回调对应哪次导航。这样页面可单测、可预览，导航策略集中在一处，也更容易做深链与多窗口等场景的适配。",
      },
      {
        q: "线上出现「同一用户的页面显示了上一个账号的数据」，你如何排查作用域问题？",
        level: "系统",
        a: "先看 ViewModel 的 owner 是谁：如果它被创建在 Activity 或更上层，出栈不会销毁，登录切换后旧实例仍然存活，状态自然串。用实例计数验证——在 init 与 onCleared 打点，切换账号后旧实例应当被清理；没有清理就说明 owner 选错了。同时检查单例层是否缓存了用户相关的数据而没有在登出时失效，这类缓存比 ViewModel 更隐蔽。修复后再补一条回归测试：登录 A、退出、登录 B，断言首页不出现 A 的数据。",
      },
    ],
    quiz: [
      {
        q: "在 NavHost 的目的地内部调用 hiltViewModel()，默认作用域是？",
        options: ["Application", "Activity", "当前 NavBackStackEntry", "整个 NavGraph"],
        answer: 2,
        explanation:
          "hiltViewModel() 以最近的 LocalViewModelStoreOwner 为准，目的地内部通常就是当前 NavBackStackEntry，出栈即销毁。",
      },
      {
        q: "从外部深链直接打开二级页面后，按返回键直接退出应用，原因是？",
        options: [
          "深链没有权限访问首页",
          "返回栈里只有目标页，缺少中间层级",
          "NavController 未初始化",
          "目标页没有声明 launchSingleTop",
        ],
        answer: 1,
        explanation:
          "深链只指定目标，返回栈需要靠图的层级合成父级；扁平图或未配置 deepLinks 时栈里只有目标页，pop 后即退出。",
      },
      {
        q: "底部导航切换 tab 时，要保留各 tab 自己的返回栈与滚动位置，应该？",
        options: [
          "每次都 popUpTo(0) 清空返回栈",
          "使用 popUpTo(startDestination) { saveState = true } 配合 restoreState = true",
          "把 NavHost 拆成多个 Activity",
          "关闭 launchSingleTop 让页面重复入栈",
        ],
        answer: 1,
        explanation:
          "saveState 保存离开 tab 的栈与状态，restoreState 在回来时恢复；配合 popUpTo 起始目的地可避免栈无限增长，launchSingleTop 防止重复入栈。",
      },
    ],
  },

  {
    id: "compose-performance",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "稳定性、跳过与可测量的性能",
    subtitle: "先把「谁在重组」变成数字，再谈优化；没有基线的优化都是猜测。",
    minutes: 45,
    difficulty: 3,
    tags: ["stability", "strong-skipping", "baseline-profile", "macrobenchmark"],
    keyPoints: [
      "跳过 = 参数稳定 + 相等，不稳定参数是绝大多数过度重组的根因。",
      "strong skipping 用 === 比较并记忆化 lambda，同时放大了可变对象不更新的风险。",
      "编译器报告能列出 stable/unstable 类型与 skippable 函数，是最快的静态诊断。",
      "延迟读取把状态读取移出组合，是比「减少重组」更直接的性能手段。",
      "Baseline Profile 决定启动路径是否被 AOT，Macrobenchmark 决定结论是否可信。",
    ],
    sections: [
      {
        type: "p",
        text: "性能话题最容易滑向玄学：改了一个 remember、把 List 换成 ImmutableList、加了个 derivedStateOf，然后说「感觉流畅了」。工程上要反过来：先定义指标（启动耗时、滚动帧时长、丢帧率），再在 release 构建上测出基线，然后才允许改代码。Compose 的性能问题有相当固定的几类，每一类都有对应的观测手段，把它们串成流程，比背优化清单有用得多。",
      },
      {
        type: "h",
        text: "从 stability 到 skippability",
      },
      {
        type: "p",
        text: "编译器在推断每个参数的类型是否稳定：primitive、String、函数类型视为稳定；含 var 的属性、接口类型（List、Map、Set）、跨模块无法看到实现的类型视为不稳定。一个 composable 只有在所有参数都稳定且相等时才能被跳过。@Immutable 与 @Stable 是开发者对编译器的承诺：前者表示值永不改变、equals 可信，后者表示属性变化可被观察。承诺错了比不承诺更危险，因为编译器会信任你并据此跳过重组。",
      },
      {
        type: "code",
        title: "用不可变集合让参数真正稳定",
        language: "kotlin",
        code: `// List 是接口，编译器推断为 unstable；换不可变实现并显式声明
@Immutable
data class FeedUiState(
    val items: ImmutableList<Post> = persistentListOf(),
    val loading: Boolean = false,
)

@Composable
fun FeedList(state: FeedUiState) {   // 参数稳定，可以真正跳过
    LazyColumn {
        items(state.items, key = { it.id }) { post -> PostRow(post) }
    }
}`,
      },
      {
        type: "table",
        headers: ["手段", "解决的瓶颈", "代价与风险"],
        rows: [
          ["不可变状态 + @Immutable", "参数不稳定导致的无法跳过", "承诺错误会造成不更新"],
          ["derivedStateOf", "高频输入触发下游重组", "派生值每次都变时纯亏"],
          ["lambda 修饰符 / 延迟读取", "滚动动画期间的重组", "逻辑分散，调试更绕"],
          ["remember 缓存计算", "重复的格式化与解析", "key 漏写导致结果过期"],
          ["Baseline Profile", "冷启动与首屏的 JIT 成本", "与代码版本绑定，需持续生成"],
        ],
      },
      {
        type: "h",
        text: "延迟读取与分配",
      },
      {
        type: "p",
        text: "比「让重组更快」更有效的是「根本不重组」。滚动偏移、动画进度这类每帧变化的值，如果读在组合里，就会把整棵子树拖进重组；把它们读在 layout 或 draw 的 lambda 里，只失效对应阶段。Modifier.offset { }、graphicsLayer { }、drawBehind { } 都是这个套路。另一半开销来自分配：在组合或绘制里创建对象（字符串格式化、Paint、Path、颜色列表）会让 GC 在滚动时介入，用 remember 或 drawWithCache 把这些对象缓存下来。",
      },
      {
        type: "code",
        title: "把高频读取压到布局与绘制阶段",
        language: "kotlin",
        code: `val listState = rememberLazyListState()

// 每帧都在变，但只在 layout 阶段被读取
Box(Modifier.offset { IntOffset(scrollPx.roundToInt(), 0) })

// 折叠成低频输出：越过阈值才重组一次
val showFab by remember {
    derivedStateOf { listState.firstVisibleItemIndex > 2 }
}

// 绘制期缓存：避免每帧重新分配 Path 与 Paint
Spacer(
    Modifier.drawWithCache {
        val path = Path()
        onDrawBehind { drawPath(path, brush) }
    }
)`,
      },
      {
        type: "h",
        text: "启动：Baseline Profile 与 Macrobenchmark",
      },
      {
        type: "p",
        text: "Baseline Profile 是一份「哪些类与方法在启动与关键路径上会被执行」的清单，安装时由 profileinstaller 交给 ART 做 AOT 编译，从而减少首次运行的解释与 JIT 开销。它由 Macrobenchmark 的 BaselineProfileRule 在真机上跑出来，随 APK 或 AAB 一起分发。它有两个现实约束：与代码版本强绑定，改动大的版本要重新生成；覆盖率不足时收益有限。因此在 CI 里把它做成固定任务，比一次性生成更有价值。",
      },
      {
        type: "p",
        text: "Macrobenchmark 是唯一可信的量化手段：FrameTimingMetric 给出帧时长分布，StartupTimingMetric 给出冷启动时间，CompilationMode 控制是否使用 Baseline Profile 与是否全量 AOT。测试必须跑在 release 或 profileable 构建上，因为 debug 构建的 Compose 带有额外检查与实时字面量，数字会差出数倍。measureRepeated 默认多次迭代取中位数，报告 P50 与 P90，而不是平均值——卡顿是尾部分布问题。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "用 debug 构建下性能结论，等于没测",
        text: "debug 下 Compose 关闭了部分优化、开启了额外校验，Kotlin 也没有内联与优化，帧时间可能是 release 的三到五倍。更隐蔽的是「在高端机上感觉不卡」：帧预算在 120Hz 设备上只有 8ms，同样的重组量在低端机上就是连续丢帧。结论必须来自 release 构建 + 中低端真机 + 固定脚本，三者缺一不可。",
      },
      {
        type: "list",
        items: [
          "给子组件传 List 并在父层原地修改：strong skipping 下直接不更新",
          "在组合里做字符串拼接与日期格式化：每次重组都分配，滚动时 GC 抖动",
          "用 derivedStateOf 包了一个每次都不同的值：多一层计算，零收益",
          "只在高配机上验证：低端机的帧预算只有一半，问题被完全掩盖",
          "Baseline Profile 生成后长期不更新：代码早已漂移，收益归零",
        ],
      },
      {
        type: "p",
        text: "编译器报告是投入产出比最高的静态诊断。打开 reportsDestination 后会得到两类文件：classes 报告列出每个类的稳定性判定与原因，composables 报告列出每个函数是否 restartable、是否 skippable 以及每个参数的稳定性。读法是先找被大量引用的 unstable 类（通常是 UI model），再看哪些标了 skippable 的函数参数仍是不稳定类型——这两类就是过度重组的源头。metrics 给出 restartable 与 skippable 的比例，可以做成 CI 趋势线：比例骤降往往意味着有人给共享 model 加了 var 或换成了 List。但报告是静态推断，不能替代运行时测量：一个 skippable 的函数照样可能被父层重组带着重新调用，只是它快速返回，所以必须与 Layout Inspector 的计数对照，才能区分「无法跳过」与「被父层拖着跑」。帧预算要先算清楚：120Hz 是 8.3ms，60Hz 是 16.6ms，中低端机的实际预算还要扣掉系统合成与调度抖动。Macrobenchmark 的 FrameTimingMetric 给出 frameDurationCpuMs 与 frameOverrunMs，后者为负说明还有余量；Perfetto 的 frame timeline 把应用与 GPU 的 deadline 对齐，能看出是提交晚还是合成晚；Recomposer 跑在 Choreographer 回调里，重组超时通常表现为整帧后移。JankStats 则把线上 jank 帧与当时状态一起上报，用来验证实验室结论是否成立。另一半开销来自分配：组合与绘制里每次 new 的 Path、Paint、字符串、颜色列表，会把 GC 拉进滚动帧；用 drawWithCache 缓存绘制对象、用 remember 缓存格式化结果、用不可变集合减少防御性拷贝，都是把分配移出热路径的具体手段。最后把这些指标固化成门禁：启动时间与滚动帧率各设一条回归阈值，在 CI 里跑 baseline profile 变体的 Macrobenchmark，超阈值就红；阈值不要定太紧，设备差异会让 CI 抖动，更稳的是同一台机器上做 A/B，只看相对变化。还有一类常被忽略的成本是文本：每次改文案都会触发重新排版，复杂样式与自动换行尤其贵；长列表里固定行高、避免在绘制阶段改文本，比优化组合更有效。稳定性判定还会跨模块失效：debug 实现里的类型在 release 中可能被内联，同一份代码在两个构建里报告不同，做门禁时要用 release 变体的报告。另一个边界是观测工具本身——Layout Inspector 与 tracing 都会拖慢帧，采样前先关掉，否则会把观测成本算进基线。",
      },
      {
        type: "list",
        items: [
          "先算帧预算：120Hz 是 8.3ms、60Hz 是 16.6ms，中低端机还要扣掉系统合成",
          "FrameTimingMetric 看 frameOverrunMs，为负说明有余量，为正要乘以出现频率评估影响",
          "Perfetto 的 frame timeline 对齐应用与 GPU deadline，先判断提交晚还是合成晚",
          "recompose 超时通常整帧后移；measure 超时查 intrinsics 与约束；draw 超时查分配与层级",
          "Layout Inspector 计数与编译器报告交叉验证，区分「无法跳过」与「被父层拖着跑」",
          "JankStats 上报线上 jank 与业务状态，验证实验室结论是否成立",
          "CI 里跑 baseline profile 变体的 Macrobenchmark，设相对阈值而不是绝对值",
          "release 构建、中低端真机、固定脚本，三者缺一不可",
          "文本每帧重新排版是隐形大头，固定行高与避免动态样式能显著降低 draw 成本",
          "采样前关掉 Layout Inspector 与 tracing，观测工具本身会改变帧时间",
        ],
      },
      {
        type: "p",
        text: "把流程固定下来：Macrobenchmark 证明有问题 → Perfetto 定位到帧与阶段 → 编译器报告与 Layout Inspector 定位到 composable → 改读取位置或稳定性 → 同一脚本复测。每一步都要留下数字，否则团队无法判断这次改动是优化还是碰巧。真正的 Staff 级判断不是「知道更多技巧」，而是「知道哪个技巧在这个代码库、这台设备、这个版本上真的有效」。",
      },
    ],
    interview: [
      {
        q: "什么情况下一个 composable 无法被跳过？为什么？",
        level: "高频",
        a: "当参数类型被推断为不稳定，或者参数虽然稳定但 equals 判定不等时，编译器无法证明「输入没变」，只能每次都执行。不稳定来源包括含 var 的属性、List/Map/Set 这类接口类型、跨模块看不到实现的类型，以及每次新建的 lambda。修复方向有两个：让数据不可变（data class + 不可变集合 + @Immutable），或者把不稳定的部分下沉到更小的 composable，让父层保持可跳过。",
      },
      {
        q: "strong skipping 是什么？它带来了什么新风险？",
        level: "高频",
        a: "strong skipping 是 Compose 编译器的模式（Kotlin 2.0.20 起默认开启），对不稳定参数改用 === 比较、并自动记忆化 lambda，使大量原本不可跳过的 composable 恢复跳过能力。风险在于 === 只比较引用：同一个可变对象原地修改字段后，引用没变，跳过发生，UI 不更新。因此开启它之后，可变数据结构的隐患从「性能问题」升级为「正确性问题」，团队需要更严格地约束不可变性。",
      },
      {
        q: "derivedStateOf 与 remember 都能避免重复计算，它们的分工是什么？",
        level: "进阶",
        a: "remember 缓存的是「与 key 绑定的计算结果」，只要 key 不变就不重算，但它不知道上游 State 的变化。derivedStateOf 缓存的是「依赖某些 State 的派生值」，上游变化后会在下次读取时重算，并在结果相等时不再向下失效。前者用于昂贵但不依赖状态的计算，后者用于把高频变化折叠成低频输出。把 derivedStateOf 用在恒定输入上，或用 remember 包住依赖 State 的计算，都会得到错误或过期的结果。",
      },
      {
        q: "延迟读取为什么能减少重组？有哪些常见写法，代价是什么？",
        level: "进阶",
        a: "Compose 的读取是按阶段记录观察者的：读在组合里就登记到组合作用域，读在 layout 或 draw 的 lambda 里就登记到对应阶段。把滚动偏移、动画进度放到 offset { }、graphicsLayer { }、drawBehind { } 里读，状态变化只让该阶段失效，不触发函数重新执行。代价是逻辑被拆散、状态读取不再直观，且这些 lambda 里不能做重活或写状态，否则会把布局/绘制阶段变成新的瓶颈。",
      },
      {
        q: "Baseline Profile 的原理是什么？为什么它有时没有效果？",
        level: "系统",
        a: "它是一份人类可读的方法与类清单，来自在真机上跑启动与关键用户路径的采样。安装时 profileinstaller 把它交给 ART，ART 据此对这些代码做 AOT 编译，减少首次执行时的解释与 JIT。没有效果通常有三个原因：清单没覆盖真正的热点（例如首屏的序列化与图片解码没被采到）、代码版本变化导致 profile 失效、或者设备本身已有云编译（cloud profiles）覆盖了大部分收益。它优化的是「首次执行」，对稳态帧率帮助有限。",
      },
      {
        q: "给你一个「列表滚动偶发卡顿」的线上反馈，如何建立可复现的测量并定位到具体 composable？",
        level: "系统",
        a: "先在 release 构建上用 Macrobenchmark 复刻滚动脚本，拿到 FrameTimingMetric 的 P50/P90 与丢帧率，确认问题能在实验室复现。再用 Perfetto 看坏帧的时间分布：recompose 占比高就用 Layout Inspector 的计数找反复重组的子树，measure/layout 占比高就查约束与 intrinsics，draw 占比高就查每帧分配与过度绘制。定位到具体 composable 后，检查它的参数稳定性、state 读取位置与 key 的正确性。修完用同一脚本复测，并补一条 CI 门禁，防止回退。",
      },
    ],
    quiz: [
      {
        q: "编译器通常把 List<T> 类型的参数判定为不稳定，主要原因是？",
        options: [
          "List 的实现类一定是可变的",
          "List 是接口，编译器无法确认其实现是否不可变",
          "List 不支持 equals 比较",
          "List 的元素数量在编译期未知",
        ],
        answer: 1,
        explanation:
          "稳定性推断基于类型声明，接口无法保证实现不可变，因此编译器保守地判为不稳定；使用 ImmutableList 等具体不可变类型才能被推断为稳定。",
      },
      {
        q: "Baseline Profile 的核心作用是？",
        options: [
          "压缩 APK 体积",
          "让启动与关键路径上的代码提前 AOT 编译，减少首次执行成本",
          "在运行时替代 R8 做混淆",
          "提高应用在前台的帧率上限",
        ],
        answer: 1,
        explanation:
          "它把热点方法清单交给 ART 做预编译，优化的是首次执行与启动路径；对稳态帧率没有直接作用，且与代码版本绑定。",
      },
      {
        q: "关于 Compose 性能测量，下列做法正确的是？",
        options: [
          "在 debug 构建上测帧率，数值更有代表性",
          "只测高端机，避免设备差异干扰",
          "在 release 或 profileable 构建上，用 Macrobenchmark 在真机多次迭代取分布",
          "用肉眼观察滑动是否顺滑即可",
        ],
        answer: 2,
        explanation:
          "debug 构建带有额外检查与未优化代码，数字会严重失真；性能结论必须来自 release/profileable 构建、真机、固定脚本与多次迭代的分布指标。",
      },
    ],
  },

  {
    id: "compose-interop",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "AndroidView、ComposeView 与无障碍桥接",
    subtitle: "两套 UI 体系共享一棵 View 树，边界上的每一处都需要显式管理。",
    minutes: 39,
    difficulty: 3,
    tags: ["AndroidView", "ComposeView", "semantics", "accessibility"],
    keyPoints: [
      "AndroidView 的 factory 只执行一次，update 每次重组都执行，onRelease/onReset 决定 View 的生命周期。",
      "ComposeView 嵌进 View 树时必须显式设置 ViewCompositionStrategy，否则组合会活过页面。",
      "每嵌一个原生 View 就多一层测量与一次桥接，放进列表项后成本会被放大。",
      "自定义绘制不会自动产生语义节点，读屏能力必须手写。",
      "互操作问题要用 Layout Inspector 的语义树、View 树与 Perfetto 的跨体系调用栈一起看。",
    ],
    sections: [
      {
        type: "p",
        text: "两套 UI 体系并存是现实：老页面用 View 与 XML，新页面用 Compose，中间还有只提供 View 的第三方 SDK。互操作不是「粘一下」，而是两套生命周期、测量、无障碍模型在同一棵 View 树上对接。每一处 AndroidView 都是一个真实 View，每一处 ComposeView 都是一棵真实 Composition，边界上的成本必须被显式管理，否则泄漏、状态残留、读屏缺失会一个个冒出来。",
      },
      {
        type: "h",
        text: "两个方向的桥",
      },
      {
        type: "p",
        text: "AndroidView 负责 Compose 到 View：factory 在首次组合时执行并返回 View，update 在每次成功重组后执行且拿到同一个实例，onRelease 在 View 离开组合时调用，onReset 在 View 被回收进池子时调用，用来把状态清干净再交给下一次使用。只有 factory 里创建的 View 才需要在这里释放资源，update 里做创建动作会让每次重组都泄漏一份。方向反过来是 ComposeView：在 XML 或代码里创建它，setContent 之后它自己持有组合，但销毁时机由策略决定。",
      },
      {
        type: "code",
        title: "AndroidView 的四个回调各管什么",
        language: "kotlin",
        code: `@Composable
fun MapCard(center: LatLng, modifier: Modifier = Modifier) {
    AndroidView(
        modifier = modifier,
        factory = { context -> MapView(context) },       // 只执行一次
        update = { view -> view.moveCamera(center) },    // 每次重组都执行
        onReset = { view -> view.clearOverlays() },      // 被回收进池子时清理
        onRelease = { view -> view.onDestroy() },        // 离开组合时释放
    )
}`,
      },
      {
        type: "table",
        headers: ["边界", "机制", "典型陷阱"],
        rows: [
          ["Compose → View", "AndroidView 的 factory / update", "在 update 里 new 监听器并注册，回调累积"],
          ["View → Compose", "ComposeView + setContent", "未设销毁策略，组合活过页面"],
          ["嵌套滚动", "NestedScrollInteropConnection", "方向不一致时手势被吞掉"],
          ["输入法", "FocusRequester + WindowInsets", "键盘遮挡输入框，焦点跳错"],
          ["无障碍", "semantics ↔ AccessibilityNodeInfo", "自绘内容没有节点，读屏直接跳过"],
        ],
      },
      {
        type: "h",
        text: "ComposeView 的生命周期策略",
      },
      {
        type: "p",
        text: "ComposeView 附着到窗口时创建 Composition，但「什么时候销毁」必须由 ViewCompositionStrategy 决定。DisposeOnDetachedFromWindowOrReleasedFromPool 适合 RecyclerView 这类会池化的宿主；DisposeOnViewTreeLifecycleDestroyed 适合 Fragment，跟随 View 的生命周期；DisposeOnLifecycleDestroyed 适合你明确持有 LifecycleOwner 的场景。默认值在不同版本与宿主下行为并不一致，显式设置是唯一稳妥的做法。若 ViewTreeLifecycleOwner 没有设置，创建时会直接抛异常，这在自定义 View 与 Dialog 里很常见——把 ComposeView 放进没有 Lifecycle 的窗口，就等于让组合没有生命周期可依。",
      },
      {
        type: "h",
        text: "无障碍是两棵树",
      },
      {
        type: "p",
        text: "Compose 维护一棵语义树，最终由 AndroidComposeViewAccessibilityDelegateCompat 翻译成 AccessibilityNodeInfo 供 TalkBack 读取。Modifier.semantics 可以设置 contentDescription、role、stateDescription、liveRegion 与 traversalIndex；mergeDescendants 把子节点的语义合并成一个可聚焦节点，clearAndSetSemantics 清空后重建，适合「视觉复杂、语义简单」的卡片。Canvas、drawBehind 这类自绘内容不会自动产生节点，读屏用户看到的就是一片空白——这不是工具没测出来，而是语义树里真的什么都没有。",
      },
      {
        type: "code",
        title: "把一张卡片写成一个可朗读的节点",
        language: "kotlin",
        code: `Row(
    Modifier
        .semantics(mergeDescendants = true) {
            contentDescription = "订单 \${order.id}，金额 \${order.total}"
            stateDescription = if (order.paid) "已支付" else "待支付"
            role = Role.Button
            onClick(label = "查看订单") {
                onOpen(order.id)
                true
            }
        }
        .clickable { onOpen(order.id) }
) {
    Text(order.title)
    Text(order.total)
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "自绘内容没有语义，等于对读屏用户不存在",
        text: "用 Canvas 画的图表、进度环、自定义控件，在语义树里不产生任何节点。补充方式有两种：在绘制容器上挂 semantics { contentDescription = ... } 给出整体描述，或为每个可交互区域单独建立节点并设置 traversalIndex。只在视觉上「看起来能点」是不够的——辅助功能、自动化测试、以及部分系统能力都依赖语义树，不依赖像素。",
      },
      {
        type: "p",
        text: "工具要配套用。Layout Inspector 能同时看布局边界、View 树与语义树，是排查「点了没反应」和「读屏读不全」的第一站；ComposeTestRule 用语义匹配器定位节点，onNodeWithContentDescription 找不到，往往说明语义没写而不是测试写错；跨体系页面用 createAndroidComposeRule 让 Espresso 与 Compose 测试共享同一个 Activity。真机上的 Accessibility Scanner 能自动扫出可点击区域过小、缺少描述等问题，比人工走查覆盖得更全。",
      },
      {
        type: "list",
        items: [
          "在 LazyColumn 的 item 里放 AndroidView 却不实现 onReset：复用的 View 残留上一个 item 的状态",
          "update 里每次 new 监听器并注册：监听器越积越多，内存与回调一起爆",
          "ComposeView 不设策略：Fragment 销毁后组合仍在跑，协程继续执行",
          "自绘图表没有任何 semantics：读屏用户完全感知不到这块内容",
          "在自定义 View 的 onDraw 里读 Compose State：跨体系读取不受组合调度保护",
        ],
      },
      {
        type: "p",
        text: "跨体系的测量是显式翻译。AndroidView 在 Compose 里由一个 LayoutModifier 承担测量：把 Constraints 的上下限翻译成 View 的 MeasureSpec（EXACTLY、AT_MOST 或 UNSPECIFIED），调用 measure 与 layout，再把结果回报给父布局。这意味着 View 内部再怎么 requestLayout，也只能在父给的约束里取尺寸；如果它希望按内容撑开，父层必须传 UNSPECIFIED 或给足上限，否则会出现「内容被截断但 View 自己觉得没问题」。手势更麻烦：NestedScrollInteropConnection 把 Compose 的 nested scroll 协议接到 View 的 NestedScrollingParent 上，方向必须一致，否则滚动会被两边同时消费；pointerInteropFilter 与 pointerInput 混用时，事件先到链上靠前的那个，谁先返回 true 谁就吃掉这次手势，二者顺序写反是「点击丢失」最常见的原因。焦点与输入法是另一条隐式依赖：ComposeView 所在窗口没有正确的 WindowInsets 时，键盘弹出会把内容顶飞或遮住输入框，跨体系页面尤其容易翻车。还有一个结构性问题：每嵌一个 View 就多一层 measure/layout 与一次组合，放进列表后实例数随数据量增长；池化宿主必须实现 onReset，否则复用的 View 会带着上一个 item 的选中态与滚动位置。语义层面的桥接是单向的：Compose 的语义树会被翻译成 AccessibilityNodeInfo，View 的无障碍属性却不会反向进入语义树，所以混排页面的读屏顺序需要在 Compose 侧显式编排。评估要不要重写时看三个数字：该区域的 View 实例数、滚动时每帧 update 次数、以及它在帧时间里的占比；三者任一随数据量线性增长，就说明桥接结构本身不对，优化 update 只能缓解不能解决。版本差异也会咬人：onReset 是否被调用取决于宿主是否真的做了池化复用，不同宿主与 Compose 版本的行为并不完全一致，回归测试要覆盖「滚动出屏再回来」这条路径。还有一个常被忽略的成本是状态同步方向：Compose 状态到 View 属性是每次 update 的一次赋值，而 View 到 Compose 必须通过回调把值写回 state；若两边都能改同一个值，就会形成回环更新，表现为输入一个字符光标跳动或值被覆盖。跨体系页面最后要用 createAndroidComposeRule 写一条端到端用例，同时校验 Compose 语义与 View 的 id，避免两边各测一半。",
      },
      {
        type: "list",
        items: [
          "数 View 实例与语义节点数，两者比例失衡说明嵌入过深或语义缺失",
          "在滚动场景里统计 update 调用次数，超过每帧一次就说明参数不稳定或回调重复注册",
          "池化宿主必须实现 onReset，并验证复用后没有残留选中态与滚动位置",
          "逐个检查 ComposeView 的 ViewCompositionStrategy，确认组合生命周期不长于页面",
          "用 TalkBack 与 Accessibility Scanner 走主流程，确认自绘区域有描述、可点击区域够大",
          "嵌套滚动只保留一个方向上的消费方，确认 NestedScrollInteropConnection 已接上",
          "在低端机上用 Macrobenchmark 对比纯 Compose 版本，确认桥接成本可接受",
          "检查 View 的 MeasureSpec 是否被父约束夹死，内容截断往往源于此",
          "双向绑定要指定单一数据源，View 只上报事件、不回写状态，否则会出现回环更新",
          "升级 Compose 后回归「滚动出屏再回来」，确认 onReset 仍被调用",
          "update 里只做属性赋值，任何 addListener 都要配对 remove",
        ],
      },
      {
        type: "p",
        text: "度量互操作成本要先数结构：Layout Inspector 里 View 树节点数与语义节点数是最直接的两个数字，前者爆炸说明嵌入过深，后者稀疏说明无障碍有洞。再用 Perfetto 看 measure/layout 里跨体系的调用栈，若 AndroidView 的 measure 占比在滚动时显著上升，就该考虑把这块内容用 Compose 重写。互操作的成本是结构性的，正确策略是减少边界，而不是把边界优化到极致。",
      },
    ],
    interview: [
      {
        q: "AndroidView 的 factory、update、onRelease、onReset 分别在什么时候执行？",
        level: "高频",
        a: "factory 在首次组合时执行一次，负责创建并返回 View。update 在每次成功重组后执行，拿到的是同一个 View 实例，用来把最新参数同步进去。onRelease 在 View 离开组合时调用，适合释放资源、注销监听；onReset 在宿主把 View 回收进池子（例如 Lazy 列表复用）时调用，用来清空上一份内容的状态。把创建逻辑放在 factory、同步逻辑放在 update 是基本纪律，反过来就会每帧泄漏。",
      },
      {
        q: "在 Fragment 里用 ComposeView，为什么必须设置 ViewCompositionStrategy？",
        level: "高频",
        a: "ComposeView 附着窗口时创建组合，但组合的销毁时机不会自动跟随 Fragment 的 View 生命周期，默认策略在池化与分离场景下可能让组合活过页面，导致协程、监听器、状态一起泄漏。显式设置为 DisposeOnViewTreeLifecycleDestroyed，组合就会跟随 View 的生命周期销毁。另外要确保宿主设置了 ViewTreeLifecycleOwner，否则创建阶段就会抛异常。",
      },
      {
        q: "AndroidView 放在 LazyColumn 的 item 里，为什么容易出现状态残留？怎么修？",
        level: "进阶",
        a: "Lazy 列表会回收离开视口的 item，用于复用的 View 实例连同它的内部状态一起被交给下一个 item，而 update 只负责同步参数，不会重置内部状态，于是滚动之后旧数据、旧滚动位置、旧选中项都会残留。修复是实现 onReset，把所有与上一份数据相关的状态显式清空；更彻底的做法是给 item 设置稳定的 key 并避免跨 item 复用同一个 View 实例。onReset 不是可选项，只要宿主会池化就必须实现。",
      },
      {
        q: "Compose 的无障碍是怎么实现的？自定义绘制的内容怎么办？",
        level: "进阶",
        a: "Compose 在组合期维护一棵语义树，节点由 Modifier.semantics 产生，附带内容描述、角色、状态、操作等信息，最终由 AndroidComposeViewAccessibilityDelegateCompat 翻译成 AccessibilityNodeInfo 暴露给 TalkBack。自定义绘制不经过语义系统，除非你显式声明，否则它在语义树里不存在。补救方式是在容器上写 contentDescription 给出整体描述，或为每个交互区域建立独立节点并设置 traversalIndex 控制朗读顺序。只画不写语义，等于对辅助技术隐藏了这块内容。",
      },
      {
        q: "一个页面里同时有 Compose 与 View，用户反馈「点击没反应」，你如何分层定位？",
        level: "系统",
        a: "先确认点击落在哪套体系上：用 Layout Inspector 看该区域的节点属于 View 树还是语义树，再看它的可点击区域是否被上层透明视图或 clip 截断。若节点存在但事件没到，检查 AndroidView 是否被包在 pointerInput 或 clickable 里导致手势被消费，以及嵌套滚动是否吞掉了事件。若节点在语义树里根本没有，说明内容只画了没有声明，测试与读屏都定位不到。最后用 Espresso 与 ComposeTestRule 各写一条用例，确认是分发问题还是命中区域问题。",
      },
      {
        q: "什么时候应该停止桥接、直接用 Compose 重写那块 UI？",
        level: "系统",
        a: "当这块 UI 在列表里大量出现、滚动时跨体系测量占比高，或者它需要与 Compose 的状态、动画、手势深度联动时，桥接成本会超过重写成本。判断依据是结构性的：每个 AndroidView 都是一个真实 View，实例数随数据量增长，而 Compose 的节点成本低得多。反过来，涉及复杂原生渲染（地图、相机、视频、WebView）时，桥接是唯一选择，此时应该做的是减少实例数、固定尺寸、避免在 update 里做重活，而不是强行重写。",
      },
    ],
    quiz: [
      {
        q: "AndroidView 的 update 回调在什么时候执行？",
        options: ["只在首次组合时", "每次成功重组之后", "每次 View 附着窗口时", "只在参数变化且对象不等时"],
        answer: 1,
        explanation:
          "update 是重组驱动的同步钩子，每次成功重组都会执行，因此它必须幂等且轻量，不应在其中创建对象或注册监听。",
      },
      {
        q: "在 Fragment 中使用 ComposeView，最稳妥的销毁策略是？",
        options: [
          "DisposeOnDetachedFromWindowOrReleasedFromPool",
          "DisposeOnViewTreeLifecycleDestroyed",
          "DisposeOnLifecycleDestroyed(activity)",
          "不设置，使用默认值即可",
        ],
        answer: 1,
        explanation:
          "Fragment 的宿主 View 有自己的生命周期，DisposeOnViewTreeLifecycleDestroyed 让组合跟随 View 销毁，避免组合活过页面造成泄漏。",
      },
      {
        q: "用 Canvas 绘制的自定义图表，在无障碍上最可能的问题是？",
        options: [
          "会自动生成完整的语义节点",
          "语义树中没有任何节点，读屏无法感知",
          "只能被 TalkBack 读取，无法被测试框架定位",
          "会导致语义树整体崩溃",
        ],
        answer: 1,
        explanation:
          "自绘内容不经过语义系统，必须手写 Modifier.semantics 才能进入语义树；否则读屏、自动化测试与部分系统能力都无法感知这块内容。",
      },
    ],
  },

  {
    id: "compose-multiplatform",
    domainId: "jetpack",
    module: "工程与跨端",
    title: "Compose Multiplatform 的架构与 iOS 互操作",
    subtitle: "一套 UI 覆盖多端，难点不在渲染，而在生命周期、资源与平台边界。",
    minutes: 43,
    difficulty: 3,
    tags: ["CMP", "iOS", "expect-actual", "resources"],
    keyPoints: [
      "CMP 复用 Compose 的 runtime、foundation 与 material3，各平台只提供入口、渲染表面与输入。",
      "compose-resources 在编译期生成类型安全的 Res，资源按平台打包，访问方式统一。",
      "expect/actual 是平台能力的边界，actual 不应该反向泄漏进 common 层。",
      "iOS 上 Compose 渲染在 Skia 画布上，UIKitView 是原生嵌入点，所有 UIKit 调用必须主线程。",
      "生命周期与 ViewModel 由 lifecycle 的 KMP 版本桥接，但进程级恢复与 Android 并不等价。",
    ],
    sections: [
      {
        type: "p",
        text: "Compose Multiplatform 的价值不是「一套代码跑所有端」这句口号，而是把声明式 UI 的模型、状态管理与布局系统抽成与平台无关的层，平台只负责窗口、输入、渲染表面与生命周期。理解这个分工，才能判断哪些代码该放 commonMain，哪些必须下沉到 androidMain 或 iosMain。放错层的代价不是编译不过，而是「在两端表现不一致」这种最难排查的问题。",
      },
      {
        type: "h",
        text: "分层：什么被复用，什么被替换",
      },
      {
        type: "p",
        text: "compose.runtime、foundation、material3 与 ui 都在 commonMain，布局、绘制、手势、动画、文本排版共用一套实现。渲染表面则各平台不同：Android 上是 AndroidComposeView 加 RenderNode，iOS 上是 Metal 支持的 Skia 画布，桌面走 Skiko，Web 走 Canvas 与 Wasm。文本测量、字体回退、输入法、滚动惯性这些细节由平台提供，所以「看起来一样、手感不一样」几乎都出在文本与滚动物理上，而不是布局代码。",
      },
      {
        type: "code",
        title: "expect/actual：把平台差异收在一个函数里",
        language: "kotlin",
        code: `// commonMain：只声明能力，不泄漏任何平台类型
expect fun platformName(): String
expect class Haptics {
    fun tap()
}

// androidMain
actual fun platformName(): String = "Android \${Build.VERSION.SDK_INT}"
actual class Haptics {
    // 平台单例在内部获取 Vibrator，构造函数保持无参
    actual fun tap() = systemVibrator().vibrate(10)
}

// iosMain
actual fun platformName(): String = UIDevice.currentDevice.systemName()
actual class Haptics {
    actual fun tap() = UIImpactFeedbackGenerator().impactOccurred()
}`,
      },
      {
        type: "table",
        headers: ["平台", "入口", "渲染后端", "生命周期来源"],
        rows: [
          ["Android", "ComposeView / setContent", "RenderNode", "Activity / Fragment"],
          ["iOS", "ComposeUIViewController", "Skia + Metal", "UIViewController + 桥接"],
          ["Desktop", "singleWindowApplication", "Skiko", "Window 回调"],
          ["Web", "CanvasBasedWindow", "Canvas / Wasm", "浏览器页面事件"],
        ],
      },
      {
        type: "h",
        text: "资源系统",
      },
      {
        type: "p",
        text: "compose-resources 把 composeResources/ 下的文件在编译期生成类型安全的 Res 对象，drawable、string、font、files 各有访问器，字符串按语言与 region 的 qualifiers 目录组织。组合内用 stringResource、painterResource，组合外用 Res.readBytes 之类的 API。它比 Android 的 R 更安全的地方在于访问器在编译期生成、跨平台同名，拼错资源名直接编译失败；代价是资源参与构建，增量编译会变慢，图片解码与内存缓存仍需自己做。iOS 侧资源被打进 framework 的 bundle，读取走 NSBundle 而不是 AssetManager，路径大小写敏感、目录层级必须一致；Android 侧则映射进 assets。",
      },
      {
        type: "code",
        title: "共享资源与 ViewModel",
        language: "kotlin",
        code: `@Composable
fun ProfileScreen(vm: ProfileViewModel = viewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    Column {
        Image(
            painter = painterResource(Res.drawable.avatar),
            contentDescription = stringResource(Res.string.avatar_desc),
        )
        Text(stringResource(Res.string.profile_title))
        Text(state.name)
    }
}`,
      },
      {
        type: "h",
        text: "iOS 互操作：只有一个嵌入口",
      },
      {
        type: "p",
        text: "iOS 上没有可复用的 View 体系，ComposeUIViewController 返回一个 UIViewController，内部是一块由 Metal 承载的 Skia 画布，触摸、键盘、安全区都由它自己处理。需要嵌入原生控件时用 UIKitView 或 UIKitViewController：factory 在主线程创建 UIView，update 在 Compose 的帧回调里执行，尺寸变化通过 modifier 传导。Kotlin/Native 的新内存模型允许对象跨线程持有，但 UIKit 依然只能在主线程访问，违反的后果是随机崩溃而不是立刻报错。另一个接入期的坑是固有尺寸：原生控件如果不显式给出尺寸，测量会把它当成零高，表现为「白屏但控件确实创建了」，地图与相机预览尤其常见。",
      },
      {
        type: "code",
        title: "iOS 入口与原生控件嵌入",
        language: "kotlin",
        code: `// iosMain
fun MainViewController(): UIViewController = ComposeUIViewController {
    App()
}

@Composable
fun NativeMap(region: MKCoordinateRegion) {
    UIKitView(
        factory = { MKMapView() },
        modifier = Modifier.fillMaxSize(),
        update = { map -> map.setRegion(region, animated = false) },
    )
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "iOS 上没有自动的「进入后台」语义",
        text: "Compose 的组合不会因为应用切到后台而暂停，协程继续跑，动画继续调度。要把前后台语义补上，需要监听 UIApplication 的通知，把状态桥接到 Lifecycle，并让收集方使用 collectAsStateWithLifecycle 或 repeatOnLifecycle。另一个高频问题是 UIKitView 里的原生动画与 Compose 的帧不同步，视觉上会出现「两层动画各走各的」，需要把动画驱动统一到一侧。",
      },
      {
        type: "list",
        items: [
          "在 commonMain 直接引用 android.* 或 platform.UIKit：编译期就炸，或靠 expect 掩盖了真实耦合",
          "expect 函数里塞进整段业务逻辑：平台层变成第二个业务层，测试无从下手",
          "在 iOS 的后台线程更新 UIKitView：随机崩溃，堆栈指向渲染线程而非业务代码",
          "依赖 rememberSaveable 做进程级恢复：桌面与 iOS 没有等价的系统级恢复机制",
          "把大图资源直接打进 framework：包体积上涨，启动时解码又拖慢首帧",
        ],
      },
      {
        type: "p",
        text: "Kotlin/Native 的内存模型已经不是障碍，但旧资料仍在误导人。新内存模型下对象可以自由跨线程共享，freeze、@ThreadLocal、@SharedImmutable 都已废弃；真正的约束来自平台：UIKit 与 Core Animation 只能在主线程访问，Compose 的 recomposition 也在主线程，因此后台计算要切到 Default，再把结果发布回 Main，不能在后台上直接碰 UI 状态。跨语言回调还要注意生命周期：Swift 闭包捕获 Kotlin 对象、Kotlin 又持有 ViewController，很容易形成保留环，表现是页面退出后内存不降。调度器也有差异：iOS 上的 Dispatchers.Main 由主 run loop 支撑，语义与 Android 主线程一致，但没有 Choreographer，帧回调由 CADisplayLink 驱动，所以按帧节流的代码不能直接照搬。打包与分发是另一半现实：Skia 与 Kotlin/Native 运行时是实打实的体积增量，静态 framework 让符号与裁剪策略变得重要，首次渲染还要付出渲染栈初始化成本。资源与状态恢复同样与 Android 不完全等价：没有系统级的进程死亡恢复，SavedStateHandle 在冷启动后不一定有数据，前后台语义需要监听 UIApplication 通知手动桥接。共享到哪一层是独立决策：共享 UI 适合页面多、交互同质、团队小的场景；只共享业务逻辑、UI 各写各的，往往性价比更高。测试上 runComposeUiTest 能在 commonTest 里跑语义级用例，保证两端行为一致，但渲染差异、字体回退、输入法行为仍然只能在真机上用 Instruments 与截图 diff 验证。资源与平台能力还有一个异步边界：iOS 首帧之前要初始化 Metal 设备与 Skia 缓存，冷启动天然比原生 UIKit 慢一截，指望一帧内出内容不现实，合理做法是先渲染骨架再补数据。另一条渐进路径是在 SwiftUI 里用 UIViewControllerRepresentable 包住 ComposeUIViewController，让 Compose 只承担一个页面的内容，而不是整个应用。工程纪律上，commonMain 里不应该出现平台分支（if platform == ...），一旦出现就说明抽象层次选错了，差异应当收敛到 expect/actual 或依赖注入的实现里；共享逻辑的测试要跑在 commonTest，只在 Android 跑单测等于放弃 iOS 分支的覆盖率。评估收益时别只看代码行数：列表、表单、设置页这类交互同质的页面收益最大；相机、地图、视频编辑这类重度原生控件，桥接成本会吃掉大部分收益，此时共享业务逻辑更划算。升级节奏也要提前想清楚，CMP 与 Compose 版本绑定，Android 侧升 Compose 时可能被迫同步升级 iOS 运行时，回归范围比纯 Android 项目更大。如果团队没有 iOS 工程师兜底，共享 UI 的长期维护风险会被低估，至少要留一条「单页降级为原生」的退路。",
      },
      {
        type: "list",
        items: [
          "iOS 冷启动首帧与滚动帧率，用 Instruments 与 Macrobenchmark 各自建基线",
          "二进制体积增量：把 Skia 与 Kotlin/Native 运行时算进去，和原生实现对比",
          "双端同尺寸截图 diff，先排除字体与安全区造成的系统性偏差",
          "VoiceOver 与 TalkBack 各走一遍，确认语义桥接没有丢节点",
          "前后台切换与来电中断：验证生命周期桥接与协程取消",
          "输入法与返回手势：iOS 侧滑、Android 预测性返回都要实测",
          "构建时长与调试体验：多目标编译与跨语言栈的符号化成本要提前算",
          "跨语言回调检查保留环，页面退出后内存应当回落",
          "升级 CMP 时把双端回归写进发布清单，别只跑 Android 的 UI 测试",
          "保留单页回退原生的能力，避免共享层成为不可维护的单点",
        ],
      },
      {
        type: "p",
        text: "测量要分三层。UI 层用 runComposeUiTest 在 commonTest 里跑语义级用例，保证两端行为一致；平台层用 Instruments 的 Time Profiler 与 Allocations 看 iOS 首帧、滚动与内存；工程层看二进制体积与构建时长，CMP 引入的 Skia 与 Kotlin/Native 运行时都会体现在这里。评估是否引入 CMP 时，先把这三组数字在 PoC 里测出来，再决定共享到哪一层——共享 UI 与共享业务逻辑是两个独立决策，可以只做后者。",
      },
    ],
    interview: [
      {
        q: "Compose Multiplatform 在 iOS 上是如何渲染的？和原生 UIKit 比差在哪？",
        level: "高频",
        a: "它把 ComposeUIViewController 作为一个普通 UIViewController 暴露给 UIKit，内部用 Metal 承载 Skia 画布，所有绘制指令由 Skia 执行，触摸事件由 Compose 自己分发。和原生相比，差异主要在文本渲染与滚动物理：字体回退、行高、连字与系统控件的手感不会完全一致，系统级的可访问性与输入法集成也需要显式桥接。它的优势是布局与状态模型完全共享，复杂页面的开发效率远高于维护两套实现。",
      },
      {
        q: "compose-resources 相比 Android 的 R 类，安全性和代价分别是什么？",
        level: "高频",
        a: "安全性来自编译期生成：Res.drawable.avatar 这类访问器在构建时按实际文件生成，拼错即编译失败，而 R 类只是一个 int，运行时才可能找不到。跨平台也统一了访问方式，commonMain 里不需要写 expect。代价是资源要参与构建流程，增量编译变慢；资源目录结构由插件约定，迁移老项目要改路径；图片解码与缓存仍要自己做，它只负责找到并读出字节。",
      },
      {
        q: "expect/actual 应该怎么划边界？常见的反模式是什么？",
        level: "进阶",
        a: "它应该只包住「平台能力」这一层：震动、权限、通知、文件系统、设备信息，接口尽量小、语义尽量稳定。常见反模式是把整段业务流程塞进 expect 函数，导致两端各写一遍逻辑、无法共享测试；以及让 actual 返回平台类型（Context、UIViewController），把平台耦合泄漏回 common。正确做法是 common 定义与平台无关的接口与数据模型，actual 只做适配，具体实现再通过依赖注入提供，这样测试可以替换成假实现。",
      },
      {
        q: "iOS 上 ViewModel 与生命周期是怎么接起来的？有哪些和 Android 不等价的地方？",
        level: "进阶",
        a: "lifecycle 的 KMP 版本提供了 ViewModel 与 viewModel()，在 commonMain 里可以直接使用。ComposeUIViewController 会提供 LocalLifecycleOwner，collectAsStateWithLifecycle 因此可用。不等价的地方有三处：iOS 没有系统级的进程死亡恢复，rememberSaveable 与 SavedStateHandle 在冷启动后不一定有数据；应用进入后台不会自动把 Lifecycle 降到 STOPPED，需要监听 UIApplication 通知手动桥接；ViewController 的销毁时机由 UIKit 决定，与 Compose 组合的销毁不是同一时刻。",
      },
      {
        q: "同一套 common UI 在两端表现不一致，你如何定位是布局、字体还是平台 API？",
        level: "系统",
        a: "先分离变量：把同一份数据、同一个屏幕尺寸分别在两端截图，比较的是几何还是文本。几何差异通常来自安全区、密度换算或滚动容器的高度约束；文本差异来自字体回退、行高与字重映射，可以临时换成内置字体验证。若两者都一致但交互不同，就查平台 API 层：输入法、震动、返回手势、系统返回键在两端语义不同。定位手段是各平台的原生工具——Android 用 Layout Inspector，iOS 用 Xcode 的 View Debugger 与 Time Profiler——而不是只在 common 代码里猜。",
      },
      {
        q: "引入 CMP 的工程代价有哪些？你会怎么评估要不要上？",
        level: "系统",
        a: "代价包括包体积（Skia 与 Kotlin/Native 运行时是实打实的增量）、冷启动（首次初始化渲染栈）、构建时长（多目标编译）以及调试体验（跨语言栈、符号化）。评估方式是做一个覆盖真实页面复杂度的 PoC，测三组数字：iOS 首帧与滚动帧率、二进制增量、CI 构建时间；同时确认团队能否接受两端 UI 细节不再由原生控件保证。若目标只是共享业务逻辑，用 KMP 而不共享 UI 往往性价比更高；共享 UI 适合页面多、交互同质、团队小的场景。",
      },
    ],
    quiz: [
      {
        q: "Compose Multiplatform 在 iOS 上的渲染方式是？",
        options: [
          "把每个 Composable 映射成一个 UIView",
          "通过 ComposeUIViewController 内的 Skia 画布渲染",
          "调用 WebView 渲染 HTML",
          "完全复用 UIKit 的绘制管线",
        ],
        answer: 1,
        explanation:
          "CMP 在 iOS 上用 Skia 绘制到 Metal 承载的画布，ComposeUIViewController 只是宿主；它会为语义与原生嵌入建立桥，但不会把每个 Composable 变成 UIView。",
      },
      {
        q: "在 commonMain 中访问 compose-resources 生成的图片资源，正确写法是？",
        options: [
          "R.drawable.avatar",
          "painterResource(Res.drawable.avatar)",
          "resources.getDrawable(\"avatar\")",
          "UIImage(named = \"avatar\")",
        ],
        answer: 1,
        explanation:
          "compose-resources 在编译期生成类型安全的 Res 访问器，组合内用 painterResource 或 stringResource 读取，跨平台写法一致且拼错会编译失败。",
      },
      {
        q: "关于 expect/actual，下列说法正确的是？",
        options: [
          "actual 可以返回任意平台类型，common 层可直接使用",
          "每个目标平台都必须提供 actual 实现，否则编译失败",
          "expect 函数只能有一个 actual 实现",
          "expect/actual 可以用来替代依赖注入",
        ],
        answer: 1,
        explanation:
          "expect 声明是契约，每个参与编译的目标平台都必须给出 actual 实现；把平台类型泄漏到 common 会破坏共享性，它也不应替代依赖注入去做实现替换。",
      },
    ],
  },
];
