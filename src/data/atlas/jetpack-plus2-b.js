// Native Atlas · Jetpack Compose 领域 · 模块「Compose 核心」· 进阶扩容 B 组
// 六个专题：子组合状态、副作用顺序、DisposableEffect、SideEffect 与事件、稳定性、strong skipping。
// 写法延续 jetpack-plus.js：先讲运行期机制，再讲失效路径与取舍，最后落到可观测性与面试追问。
// 代码片段为示意，省略 import 与部分样板代码；全部使用普通字符串书写，避免模板字面量。

export const JETPACK_PLUS2_B_TOPICS = [
  {
    id: "compose-subcompose-state",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "子组合里的状态：slotId 是身份，不是缓存键",
    subtitle: "SubcomposeLayout 在测量时组合内容，remember 跟着 slot 走；该留的状态要抬到测量之外。",
    minutes: 42,
    difficulty: 3,
    tags: ["SubcomposeLayout", "subcompose", "slotId", "state-hoisting", "remember"],
    keyPoints: [
      "subcompose(slotId) 的 slotId 决定这段子组合的身份，相同 id 复用槽位，id 变化会丢弃其中的 remember 与 effect。",
      "子组合在测量阶段建立，它的 remember 生命周期绑定到 slot，而不是绑定到调用它的 composable 函数。",
      "在 subcompose 内容或 measure 块里写入会改变尺寸的 State，会形成测量、失效、再测量的循环。",
      "按内容 id 建立 slot 并显式释放不再使用的 id，状态才会跟随数据，而不是跟随遍历顺序。",
      "跨尺寸切换仍需保留的状态应提升到父组合、ViewModel 或可保存状态，而不是留在会被回收的 slot 里。",
    ],
    sections: [
      {
        type: "p",
        text: "SubcomposeLayout 把子内容的组合推迟到测量阶段，这个设计常被用来做流式标签、分栏和按宽度切换的布局。真正难的不是写出 measure 里的循环，而是想清楚这些被推迟的组合归谁管：里面的 remember 存在哪里、什么时候被丢弃、尺寸变化时该不该保留。很多人第一次用会发现，旋转屏幕或数据重排之后，选中态、展开态、滚动位置全乱了，于是怀疑状态系统有 bug。其实 slotId 已经说明了答案：子组合按 id 认身份，状态跟着身份走，身份不稳定，状态就不稳定。先把状态的归属定下来，再谈布局怎么写，否则调布局只是在掩盖状态被重建的事实。",
      },
      {
        type: "h",
        text: "slotId 是子组合的身份",
      },
      {
        type: "p",
        text: "subcompose(slotId) 的 slotId 不是缓存键，而是这段子组合在 SubcomposeLayoutState 里的身份。相同 id 再次调用会复用上一次的槽位，里面的 remember、effect 与节点都还在；id 变了就视为全新内容，旧槽位被丢弃，状态从头开始。它和普通组合里的 key() 解决的是同一类问题，只是作用域从父组合换成了测量期子组合。有人用遍历下标当 id，数据一重排，第 0 个槽位还是第 0 个槽位，内容却换了人，选中态就串了；有人用每次新建的对象当 id，equals 不成立，每次测量都重建，状态永远存不住。正确做法是拿内容自身的稳定标识，比如数据库 id 或业务主键，并保证同一份内容在多次测量中得到同一个值。还要注意槽位数量：子组合不会因为这次没有调用某个 id 就自动把它忘掉，长时间只增不减会让无效槽位越积越多，内存与后续测量的遍历成本都上升。内容集合缩小时，调用方要显式释放不再需要的 id；如果布局本身就是长列表，优先用 Lazy 容器，它已经内置了按 key 复用与离屏回收。slot 里如果挂了 effect，槽位被丢弃时 effect 会被取消，这一点和普通组合一致，但它发生的时机是测量阶段，不是页面退出，调试时容易误判。",
      },
      {
        type: "code",
        title: "按数据身份建 slot，把选中态留在子组合之外",
        language: "kotlin",
        code: "@Composable\nfun TagCloud(\n    tags: List<Tag>,\n    selectedIds: Set<String>,\n    onToggle: (String) -> Unit,\n    modifier: Modifier = Modifier,\n) {\n    SubcomposeLayout(modifier) { constraints ->\n        val gap = 8.dp.roundToPx()\n        var x = 0\n        var y = 0\n        var lineHeight = 0\n        val placed = tags.map { tag ->\n            val measurable = subcompose(SlotId(tag.id)) {\n                FilterChip(\n                    selected = tag.id in selectedIds,\n                    onClick = { onToggle(tag.id) },\n                    label = { Text(tag.label) },\n                )\n            }.first()\n            val placeable = measurable.measure(Constraints())\n            if (x > 0 && x + placeable.width > constraints.maxWidth) {\n                x = 0\n                y += lineHeight + gap\n                lineHeight = 0\n            }\n            val offset = IntOffset(x, y)\n            x += placeable.width + gap\n            lineHeight = maxOf(lineHeight, placeable.height)\n            placeable to offset\n        }\n        val height = if (placed.isEmpty()) 0 else y + lineHeight\n        layout(constraints.maxWidth, height) {\n            placed.forEach { (placeable, offset) -> placeable.place(offset) }\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "这段代码把选中态放在 TagCloud 的父层，子组合只负责画。slotId 用 tag.id，标签重排、增删都不会让某个标签的选中态跑到别人身上；selectedIds 变化时，读取它的子组合会失效，下一次测量重新组合对应的 chip。反过来，如果把 selected 写成 subcompose 内容里的 remember，它会绑在 slot 上：id 不变时能活，id 一变或槽位被清理就归零。代码里没有在测量过程中写任何状态，onToggle 只是把点击回调交给上层，真正写入发生在事件回调里。布局部分只做几何计算：按行累加宽度，超过约束就换行，最后统一 place。这里还有一个容易忽略的点：subcompose 的内容 lambda 会在测量阶段被调用，若它捕获了每次测量都新建的对象，虽然 slot 身份没变，内容也可能因为捕获值变化而重新组合，所以回调与配置应尽量来自稳定来源。",
      },
      {
        type: "table",
        headers: ["状态放在哪", "生命周期", "适合的内容", "主要风险"],
        rows: [
          ["subcompose 内的 remember", "slotId 对应的槽位", "纯视觉、可重建的临时态", "slot 重建即丢失"],
          ["父组合的 remember", "父 composable 存活期", "跨测量、跨尺寸切换的 UI 态", "父层重建仍会丢"],
          ["ViewModel", "页面或导航目的地", "选中项、草稿、业务状态", "作用域过大易残留"],
          ["rememberSaveable", "进程重建后的恢复", "少量可序列化 UI 态", "Bundle 大小与类型限制"],
        ],
      },
      {
        type: "h",
        text: "测量期的读写边界",
      },
      {
        type: "p",
        text: "测量阶段组合出的内容仍然可以读 State，读操作会把当前子组合登记为观察者，值变化后这个 slot 会重新组合并触发重新测量。这是正常机制，按宽度切换布局就依赖它。边界在于写：如果在 subcompose 内容里或者 measure 块里修改一个会影响尺寸的 State，就会形成测量、失效、再测量的循环，轻则一帧测很多次，重则栈溢出。判断标准不是有没有写，而是这次写会不会反过来改变本次测量的输入。如果会，就把决策值提到测量之外，用普通组合算出模式，再让布局只读这个模式。动画值属于高频输入，读它意味着每帧重新测量，能接受才读；只影响绘制透明度的动画应该走 graphicsLayer，让绘制层去读，而不是让测量层去读。同一次测量里对同一个 id 多次 subcompose 会命中缓存，但跨帧不会，不要指望它替代 remember。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "测量中写状态是循环的入口",
        text: "在 measure 或 subcompose 内容里写入一个会改变约束、尺寸或 slot 集合的 State，等于在测量内部制造新的失效源。Compose 不会替你打断这个循环，症状通常是一帧内测量次数暴涨、CPU 飙高，严重时栈溢出。把写入移回事件回调或 LaunchedEffect，测量阶段只读快照。",
      },
      {
        type: "h",
        text: "把状态抬到子组合之外",
      },
      {
        type: "p",
        text: "判断一个状态该不该留在子组合里，可以问三个问题。第一，slot 被重建时，这个值是否应该保留？应该保留就不能放在里面。第二，这个值是否会在不同尺寸模式下被另一段 UI 读取？会的话它属于父层或更上层。第三，它是否需要在进程重建后恢复？需要就走 rememberSaveable 或 ViewModel，并接受序列化限制。按这三条划线，子组合里通常只剩悬停、按压、局部展开这类可丢弃的视觉状态。跨尺寸切换的选中项、滚动位置、编辑草稿都应该提升。提升之后，子组合只接收不可变的值与回调，slot 的身份变化只影响节点，不影响业务状态。这样做还有一个附带收益：状态变化引发的重组范围落在父层，测量期组合不必因为一个点击而整体重来。最后要提醒的是，提升不等于全部塞进 ViewModel；临时视觉态留在组合里更轻，关键是让它的生命周期与真正需要它的那段 UI 对齐。",
      },
      {
        type: "list",
        items: [
          "slotId 用业务主键，不用遍历下标或每次新建的对象",
          "子组合只留可丢弃的视觉状态，选中项与草稿提升到父层",
          "不在 measure 与 subcompose 内容里写影响尺寸的 State",
          "内容集合缩小时显式释放不再使用的 slot",
          "动画只影响绘制时走 graphicsLayer，不让测量层读动画值",
          "需要跨进程恢复的状态走 rememberSaveable 或 ViewModel",
          "排查状态串位时先看 slotId，再看读取位置，最后才看 remember",
        ],
      },
    ],
    interview: [
      {
        q: "subcompose 的 slotId 为什么不能用列表下标？",
        level: "高频",
        a: "slotId 表达的是子组合的身份，不是这次遍历的位置。用下标时，数据重排后同一个 id 仍然对应第几个槽位，但内容已经换成了另一条数据，里面的 remember 会被错误复用，表现为选中态、展开态串到别的条目上。增删也会让后续所有下标平移，状态大面积错位。应该用内容自身的稳定标识，例如数据库 id 或业务主键，并保证同一份内容在多次测量中得到同一个 id。只有在内容集合永远不重排、不增删时，下标才勉强可用，但这是把未来维护成本留给别人。",
      },
      {
        q: "为什么子组合里的 remember 会随着尺寸变化消失？",
        level: "高频",
        a: "remember 的生命周期绑定它所在的 group 与槽位，而子组合的槽位由 slotId 决定。尺寸变化本身不一定丢状态，但如果布局在不同模式下用了不同的 slotId，或者内容集合变化后旧 slot 被释放，槽位就没了，remember 也随之丢弃。另一种情况是父 composable 被重建，整个子组合树一起重建。要区分这两种路径：看 slotId 是否变化、slot 是否被释放、父层是否换了实例。跨模式要保留的状态不应放在 slot 里，应提升到父组合或 ViewModel。",
      },
      {
        q: "在测量阶段读 State 和在测量阶段写 State，后果有什么不同？",
        level: "进阶",
        a: "读是受支持的：子组合会登记依赖，值变化后该 slot 失效并在下一次测量时重新组合，按宽度切换布局正是靠这条路径。写则危险：如果写入的值会影响约束、尺寸或 slot 集合，就会在测量内部产生新的失效，触发再次测量，形成测量、写入、再测量的循环。即使写入的值不影响尺寸，也可能让状态与本次测量结果不一致。规则是测量阶段只读，写入放到事件回调、SideEffect 或 LaunchedEffect 中，并确认写入不会反过来改变本次测量的输入。",
      },
      {
        q: "SubcomposeLayout 里的 effect 在什么时候被取消？",
        level: "进阶",
        a: "effect 绑定子组合的槽位，槽位被释放或 slotId 变化时取消，而不是等页面退出才取消。这意味着布局模式切换、内容集合缩小、父层重建都可能提前取消 effect。如果 effect 负责加载数据或订阅，取消会中断请求；如果它负责注册监听，onDispose 会执行。把这种取消当成正常的生命周期，不要假设 effect 一定活到页面结束。需要跨布局模式存活的数据加载应放在 ViewModel，布局层只负责展示。",
      },
      {
        q: "折叠屏展开后标签选中态丢失，如何定位与修复？",
        level: "系统",
        a: "先确认窄屏与宽屏是否用了不同的 slotId 或不同的子组合结构，再用 Layout Inspector 看展开瞬间 slot 是否被重建。若选中态写在 subcompose 内容里，基本可以确定是槽位重建导致的。修复分两步：把选中态提升到父组合或 ViewModel，让 slot 只读；如果两种模式必须共用同一段内容，统一 slotId 的生成规则，避免模式切换时身份变化。最后补一条展开、收起、再展开的回归用例，断言选中项仍然跟随数据 id。",
      },
      {
        q: "如果让你设计一个对外暴露的 SubcomposeLayout 组件，状态 API 应该怎么定？",
        level: "系统",
        a: "组件内部只保留不可丢弃的测量缓存与 slot 管理，所有业务状态通过参数传入、通过回调传出，不把 remember 藏在子组合里。slotId 由调用方通过稳定的 key 函数提供，组件负责在集合变化时释放旧 slot，并在文档里写清楚哪些状态会在模式切换时保留。对于确实需要内部维护的视觉态，明确它的生命周期与重置条件。这样调用方能在不了解测量细节的情况下正确管理状态，组件也不会因为隐藏的状态所有权而难以测试。",
      },
    ],
    quiz: [
      {
        q: "下列哪个值最适合直接作为 subcompose 的 slotId？",
        options: [
          "标签在列表中的遍历下标",
          "每次测量时新建的 SlotId 包装对象",
          "当前时间戳与随机数的组合",
          "标签在数据库中的稳定 id",
        ],
        answer: 3,
        explanation:
          "slotId 要稳定且能代表内容身份。下标会随重排漂移，每次新建的对象 equals 不成立，时间戳加随机数每次都变，都会让槽位反复重建。",
      },
      {
        q: "标签的选中态放在哪里，才能在折叠屏展开与数据重排后都保持正确？",
        options: [
          "父组合或 ViewModel 中按标签 id 索引的状态",
          "subcompose 内容里的 remember",
          "SubcomposeLayoutState 的私有字段",
          "Layout 的 measure 结果里",
        ],
        answer: 0,
        explanation:
          "状态要跟着数据身份而不是槽位存活。提升到父层或 ViewModel 后，slot 重建只影响节点，选中项仍按 id 对应到正确的标签。",
      },
      {
        q: "在 measure 块里修改一个会改变布局宽度的 State，最可能的现象是？",
        options: [
          "Compose 自动合并写入，只测量一次",
          "编译期报错，无法通过构建",
          "测量次数暴涨，严重时栈溢出",
          "只影响绘制，不影响测量",
        ],
        answer: 2,
        explanation:
          "测量中写入会制造新的失效源，框架再次测量又再次写入，形成循环；它不会被自动合并，也不是编译期能发现的问题。",
      },
    ],
  },
  {
    id: "compose-effect-order",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "副作用执行顺序：组合提交之后才轮到它们",
    subtitle: "SideEffect、LaunchedEffect、DisposableEffect 各有触发点，别把相对顺序当成契约。",
    minutes: 40,
    difficulty: 3,
    tags: ["SideEffect", "LaunchedEffect", "DisposableEffect", "RememberObserver", "effect-order"],
    keyPoints: [
      "副作用不在组合函数体里执行，而是在组合成功提交后统一分发；组合失败时不会执行。",
      "SideEffect 每次成功重组后同步执行且没有清理；LaunchedEffect 启动协程，随 key 变化或离开组合取消。",
      "DisposableEffect 在进入时执行注册块，在 key 变化或离开组合时调用 onDispose，适合成对资源。",
      "同一子树内多个副作用的相对顺序属于实现细节，跨 key、跨分支时不能依赖，应该用数据依赖表达先后。",
      "需要先注册后使用的时序，应让注册完成后的状态去驱动下一步，而不是在组合体里 sleep、轮询或假设顺序。",
    ],
    sections: [
      {
        type: "p",
        text: "副作用这个词容易让人以为代码会在组合函数执行到那一行时立刻运行，实际恰好相反。Compose 先执行组合、算出变更，再由 applier 把变更提交到节点树，最后才分发副作用。这个顺序保证了副作用看到的是已经提交的树，而不是半成品；也意味着副作用不能参与本次组合的计算，它只能影响之后的世界。理解这一点，很多看似玄学的现象就有了统一解释：为什么在 LaunchedEffect 里读到的状态是新的，为什么 key 变化会先清理再启动，为什么组合抛异常时副作用一个都没跑。把副作用当成提交后的回调，而不是组合中的语句，是读懂执行顺序的起点。",
      },
      {
        type: "h",
        text: "提交之后才执行",
      },
      {
        type: "p",
        text: "一次重组大致分成三段：执行 composable 函数并记录变更、把变更应用到节点树、分发副作用。remember 的观察者在这一步收到 onRemembered 或 onForgotten，LaunchedEffect 与 DisposableEffect 都是通过这套机制工作的；SideEffect 则被记录进本次组合的副作用队列，在提交成功后同步执行。关键推论有三条。第一，副作用只在它所在的 group 真正执行时登记，如果这个 composable 被跳过，SideEffect 不会重跑，LaunchedEffect 也不会重启。第二，组合过程中抛异常时提交不会发生，本次登记的副作用不会执行，已经存在的副作用也不会被无故清理。第三，副作用看到的是提交后的状态快照，不会读到只应用了一半的树。把这三条记住，比背 API 的调用时机更有用。还有一条实践推论：如果一段逻辑必须在副作用里读取某个状态，应确认它在提交时已经稳定；在 effect 内部再写入它，会触发下一轮重组，形成链式执行。副作用之间用状态串联时，每一跳都会多一次重组，设计时要控制跳数。",
      },
      {
        type: "code",
        title: "用日志观察三类副作用的触发点",
        language: "kotlin",
        code: "@Composable\nfun EffectOrderDemo(key: String) {\n    SideEffect {\n        Log.d(TAG, \"side effect\")\n    }\n\n    LaunchedEffect(key) {\n        Log.d(TAG, \"launched enter\")\n        delay(1_000)\n        Log.d(TAG, \"launched finish\")\n    }\n\n    DisposableEffect(key) {\n        Log.d(TAG, \"disposable enter\")\n        onDispose {\n            Log.d(TAG, \"disposable dispose\")\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "首次进入组合时，能观察到 disposable enter、launched enter 与 side effect 各自出现一次；它们的先后受调度与登记顺序影响，不应作为设计依据。重组但 key 未变时，只有 side effect 会再次出现，两个带 key 的 effect 不会重启；key 变化时，旧 effect 被清理、新 effect 被登记，同一次提交里既有 onDispose 又有新的 enter，二者的相对次序并不是公开契约。不要把日志顺序当成规范，它受调用位置、跳过、父层重组与调度器影响。真正稳定的规则只有触发条件：SideEffect 跟着成功重组走，LaunchedEffect 与 DisposableEffect 跟着 group 的进入、离开与 key 变化走。日志适合验证某次改动有没有让 effect 意外重启，不适合用来推导业务顺序。",
      },
      {
        type: "table",
        headers: ["机制", "触发时机", "是否有清理", "典型用途"],
        rows: [
          ["SideEffect", "每次成功重组提交后，同步执行", "没有", "把状态发布给非 Compose 系统"],
          ["LaunchedEffect", "进入组合或 key 变化时启动协程", "取消协程", "挂起加载、收集数据流"],
          ["DisposableEffect", "进入时执行注册块", "key 变化或离开时 onDispose", "注册监听、绑定生命周期"],
          ["rememberCoroutineScope", "调用时创建，随组合离开取消", "取消作用域内所有任务", "事件回调里启动协程"],
        ],
      },
      {
        type: "h",
        text: "触发条件与取消",
      },
      {
        type: "p",
        text: "LaunchedEffect 的 block 是一个挂起函数，它被启动在组合自己的协程上下文里，key 变化或 group 离开时整个 Job 被取消。启动发生在提交之后，但协程真正开始执行取决于调度器，因此不要假设它一定在本次布局或绘制之前跑完；需要与帧对齐就用 withFrameNanos，需要等布局结果就用 onGloballyPositioned 或 snapshotFlow。DisposableEffect 的注册块是同步执行的，返回一个带 onDispose 的对象，onDispose 必须短小且不能挂起，它在提交阶段被调用，通常在主线程，但不要依赖具体线程，也不要在里面做 IO 或等锁。多个 effect 的清理顺序在实现上通常是后进先出，但跨 group、跨分支时不要依赖；如果资源之间有依赖，应该让它们共享同一个 effect，或者用显式状态表达释放顺序。另外，注册块里不要做耗时初始化，初始化应提前完成，effect 只负责绑定与解绑，否则每次 key 变化都会阻塞提交。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "顺序是现象，不是契约",
        text: "依赖两个兄弟 effect 的执行先后，在简单页面里可能一直正常，一旦加入条件分支、key 变化或父层跳过就会翻转。需要先后关系时，用状态、produceState 或同一个 effect 内的顺序语句表达，让编译器与运行时都能看懂依赖，而不是把调试时看到的日志顺序写进设计。",
      },
      {
        type: "h",
        text: "用数据依赖替代顺序依赖",
      },
      {
        type: "p",
        text: "真正需要先注册后使用的场景，正确的建模是把注册结果变成状态。例如先由 DisposableEffect 注册监听并把 ready 置为 true，另一个 LaunchedEffect 观察 ready，只有为真才开始消费；或者干脆把注册与消费放进同一个 effect，用顺序语句保证先后。父子的 effect 也是如此：子组合的 effect 可能在父层之后或之前登记，不要用父层 effect 去初始化子层依赖的数据，应该把数据准备好再组合子层，或者让子层自己等待。与生命周期相关的顺序更应该交给 repeatOnLifecycle，而不是靠 effect 的调用位置。最后，调试顺序问题时先在 Perfetto 里看组合、布局、绘制的帧内位置，再决定是调度问题还是依赖建模问题；只盯着日志时间戳，很容易把调度延迟误判成执行顺序错误。如果确实要观察顺序，建议同时记录组合位置、key 与触发重组的原因，否则无法区分是 effect 重启还是整页重建。",
      },
      {
        type: "list",
        items: [
          "SideEffect 只做同步、幂等、无清理的状态发布",
          "LaunchedEffect 的 key 用资源身份，不用每次新建的对象",
          "DisposableEffect 的注册与释放必须成对，onDispose 不挂起",
          "不要依赖兄弟 effect 的相对顺序，用状态表达先后",
          "需要等布局或帧时用 onGloballyPositioned 与 withFrameNanos",
          "effect 被跳过时不会重启，别把日志缺失当成取消",
          "组合失败时本次副作用不执行，异常处理要放在 effect 之外",
        ],
      },
    ],
    interview: [
      {
        q: "SideEffect、LaunchedEffect、DisposableEffect 的执行时机分别是什么？",
        level: "高频",
        a: "三者都在组合提交之后才轮到。SideEffect 在每次成功重组后同步执行一次，没有清理动作；LaunchedEffect 在进入组合或 key 变化时启动一个协程，离开或 key 变化时取消；DisposableEffect 在进入时同步执行注册块，在 key 变化或离开组合时调用 onDispose。共同点是它们都不参与本次组合计算，也不该在组合函数体里直接执行。区别在于是否需要挂起、是否需要清理、以及是否随每次重组重复。",
      },
      {
        q: "DisposableEffect 的 key 变化时，到底发生了什么？",
        level: "高频",
        a: "旧 effect 被标记为离开，onDispose 被调用，资源释放；新 effect 被登记，注册块执行，建立新的资源。两者发生在同一次提交的副作用分发阶段，但相对顺序不是公开契约，不要假设一定先释放再注册。如果资源不能短暂并存，应该把释放与注册放进同一个 effect，或者用状态串行化。key 用错会导致该重启时不重启，例如捕获了旧的 client 却只用 Unit 做 key，切换 client 后监听仍然挂在旧对象上。",
      },
      {
        q: "为什么副作用要等组合提交后才执行？这带来了什么保证？",
        level: "进阶",
        a: "组合阶段只负责计算变更，节点树还没有更新。如果此时执行副作用，它可能读到新旧混合的树，甚至触发对正在组合中的状态的写入。提交后再执行，副作用看到的是完整的新树与新的快照，注册、测量、读取都有一致的前提。另一个保证是失败隔离：组合抛异常时提交不发生，本次登记的副作用不会执行，不会留下注册了一半的资源。代价是副作用不能影响本次组合的结果，需要参与计算的逻辑必须留在组合内。",
      },
      {
        q: "LaunchedEffect 一定会在下一帧绘制前执行完吗？",
        level: "进阶",
        a: "不一定。LaunchedEffect 在提交后启动协程，但协程何时被调度取决于组合使用的调度器。在 Android 上通常接近主线程消息队列的时机，可能落在布局前，也可能落在绘制后，挂起之后更无法预测。需要与帧对齐时用 withFrameNanos 或 rememberInfiniteTransition 这类帧时钟 API；需要布局结果时用 onGloballyPositioned 或 snapshotFlow 观察布局状态。把 LaunchedEffect 当成帧同步回调，是很多闪烁与首帧空白的来源。",
      },
      {
        q: "线上出现退出页面后监听仍在回调，如何用执行顺序解释并修复？",
        level: "系统",
        a: "监听通常注册在 DisposableEffect 里，如果 onDispose 没有移除，或者 effect 的 key 让它在页面退出时没有离开组合，监听就会继续持有页面对象。先确认注册与释放是否在同一个 effect、是否用了 rememberUpdatedState 而不是频繁重启、页面是否真的离开了组合。修复时把 add 与 remove 写成严格对称的一对，onDispose 只做移除与取消，不在里面启动新的协程。用进出页面多次的脚本统计注册与释放次数，确认相等后再看内存引用是否释放。",
      },
      {
        q: "团队要制定副作用使用规范，你会写哪几条硬规则？",
        level: "系统",
        a: "第一，组合函数体内禁止启动协程、注册监听、写日志埋点，所有副作用必须有明确入口。第二，需要清理的资源只能用 DisposableEffect，add 与 remove 必须相邻出现，review 时成对检查。第三，需要挂起或按 key 重启的逻辑用 LaunchedEffect，key 必须是资源身份。第四，不允许依赖兄弟 effect 的执行顺序，需要先后就用状态表达。第五，onDispose 禁止挂起与耗时操作。把这几条做成 lint 或模板，比在评审里反复解释更可靠。",
      },
    ],
    quiz: [
      {
        q: "一个 composable 因为参数未变被跳过，它内部的 SideEffect 会怎样？",
        options: [
          "不会执行，因为函数体没有运行，副作用没有登记",
          "仍然执行一次，因为副作用与跳过无关",
          "会被排队到下一帧补执行",
          "会抛出异常提示副作用被跳过",
        ],
        answer: 0,
        explanation:
          "SideEffect 在函数体执行时登记；composable 被跳过意味着函数体没有运行，本次不会登记新的副作用，也不会执行。",
      },
      {
        q: "DisposableEffect(Unit) 中捕获了外部传入的 client，client 变化后会发生什么？",
        options: [
          "effect 自动重启并绑定新 client",
          "onDispose 立即执行，然后重新注册",
          "effect 不重启，仍然持有旧 client",
          "编译失败，因为 Unit 不能作为 key",
        ],
        answer: 2,
        explanation:
          "key 为 Unit 表示 effect 只在进入与离开时运行，client 变化不会触发重启，闭包继续持有首次捕获的旧 client。",
      },
      {
        q: "两个 effect 需要严格的先后关系，最稳妥的做法是？",
        options: [
          "把两个 effect 相邻书写，按源码顺序保证",
          "用 delay 在第一个 effect 里等待第二个完成",
          "把两个 effect 都改成 SideEffect",
          "把第一步的结果变成状态，让第二步观察状态后再开始",
        ],
        answer: 3,
        explanation:
          "显式状态把顺序变成数据依赖，不依赖调度与登记顺序；相邻书写、delay 与 SideEffect 都无法提供可靠保证。",
      },
    ],
  },
  {
    id: "compose-disposable-effect",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "DisposableEffect：把注册与释放写成一对",
    subtitle: "onDispose 是唯一确定的清理时机，key 决定它何时提前发生。",
    minutes: 38,
    difficulty: 2,
    tags: ["DisposableEffect", "onDispose", "lifecycle", "rememberUpdatedState", "resource"],
    keyPoints: [
      "DisposableEffect 的注册块在进入组合时执行一次，onDispose 在 key 变化或离开组合时执行，二者必须成对。",
      "key 应该表示资源身份；用 Unit 会让资源变化时不重启，用每次新建的对象会让它每帧重启。",
      "onDispose 不能挂起、不能做耗时操作，只应完成移除监听、注销回调、取消订阅这类快速清理。",
      "观察者需要读取最新值时用 rememberUpdatedState，不要为了拿新值而把整个 effect 重启。",
      "能与 ViewModel 或结构化协程共生命的资源不要塞进 DisposableEffect，它只适合与组合同生共死的非协程资源。",
    ],
    sections: [
      {
        type: "p",
        text: "DisposableEffect 是 Compose 为清理而设的副作用入口。它的形态很朴素：进入组合时执行一段注册代码，返回一个带 onDispose 的对象；key 变化或离开组合时，onDispose 被调用。真正容易出问题的地方不在 API，而在配对关系：注册了什么，就必须在 onDispose 里释放什么；key 代表什么，就决定了这段资源何时被重建。很多泄漏并不是忘记写 onDispose，而是注册与释放用了不同的对象，或者 key 让 effect 在不该重启的时候重启、在该重启的时候没重启。把这两个问题分开看，DisposableEffect 的行为就完全可预测了。需要强调的是，onDispose 只覆盖 key 变化与组合离开这两种受控路径，进程被杀、崩溃与系统回收都不会给它执行机会；把它当成万能兜底，会在最需要清理的时候失效。",
      },
      {
        type: "h",
        text: "注册与释放的对称性",
      },
      {
        type: "p",
        text: "onDispose 的调用时机只有两类：key 变化导致 effect 重启，或者 group 离开组合。它不会因为重组而调用，也不保证在页面 onDestroy 之后才发生。注册块里拿到的对象必须被 onDispose 记住，否则就会出现监听加上了却移不掉、回调注册了却注销不了的情况。更隐蔽的是捕获旧值：注册时用了一个局部变量，onDispose 里却引用了另一个重新计算的值，释放的就不是同一个资源。解决办法是让注册与释放共享同一个不可变引用，并用 rememberUpdatedState 处理需要在回调中读取的最新值。onDispose 还可能在同一帧里被多次调用，例如快速切换 key，因此清理逻辑要幂等，重复移除不能抛异常。如果清理依赖注册时创建的局部对象，就把这些对象一起捕获到 onDispose 的闭包里，不要依赖字段或全局变量在清理时仍指向同一个实例。",
      },
      {
        type: "code",
        title: "生命周期观察者的注册与释放",
        language: "kotlin",
        code: "@Composable\nfun PlayerScreen(\n    player: Player,\n    lifecycleOwner: LifecycleOwner = LocalLifecycleOwner.current,\n) {\n    val currentPlayer by rememberUpdatedState(player)\n\n    DisposableEffect(lifecycleOwner) {\n        val observer = LifecycleEventObserver { _, event ->\n            when (event) {\n                Lifecycle.Event.ON_START -> currentPlayer.resume()\n                Lifecycle.Event.ON_STOP -> currentPlayer.pause()\n                else -> Unit\n            }\n        }\n        lifecycleOwner.lifecycle.addObserver(observer)\n\n        onDispose {\n            lifecycleOwner.lifecycle.removeObserver(observer)\n            currentPlayer.pause()\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "这段代码有三个值得注意的选择。key 用 lifecycleOwner 而不是 player，因为观察者绑定的是生命周期宿主，player 切换不应该导致观察者反复注册；最新 player 通过 rememberUpdatedState 读取，回调里拿到的永远是当前实例。onDispose 移除同一个 observer 引用，并在离开时暂停播放，避免页面已退出声音还在。如果把 player 也放进 key，切歌时观察者会先移除再注册，短暂窗口里可能错过 ON_STOP；如果 key 只用 Unit，换了宿主后观察者还挂在旧宿主上，新宿主的事件收不到。注册与释放使用的是同一个 observer 与同一个 owner，这是对称性的核心。把注册与释放封装进一个 remember 的资源持有者可以让配对更明显，但封装不改变生命周期，只是把分散的代码收拢到一处。",
      },
      {
        type: "h",
        text: "key 决定重启时机",
      },
      {
        type: "p",
        text: "key 不是用来触发更新的，而是用来声明资源身份。资源身份没变，effect 就应该一直活着；资源身份变了，旧资源必须先释放再建立新资源。用 Unit 表示这个 effect 与任何参数无关，只随组合进入与离开；用 owner、client、dispatcher 这类稳定对象表示资源跟着它们走；用每次重组都会新建的 lambda，会让 effect 每帧重启，表现为监听反复注册、协程反复取消。还有一个常见误区是把 key 当成刷新按钮：想让回调读到新值就换 key，结果资源不断重建，既丢失了内部状态，也放大了开销。正确做法是 key 保持稳定，用 rememberUpdatedState 桥接最新值。判断 key 是否选对，可以做一个思想实验：资源身份不变时，effect 是否应该一直活着？如果应该，就不要把变化频繁的值放进去；如果资源一变就该重建，就必须把它放进 key。",
      },
      {
        type: "table",
        headers: ["key 写法", "行为", "适用场景", "风险"],
        rows: [
          ["Unit", "只随组合进入与离开执行", "与参数无关的全局注册", "参数变化后仍持有旧值"],
          ["owner 或 client", "身份变化时释放并重建", "监听、连接、绑定", "对象 equals 不稳定会误重启"],
          ["每次新建的 lambda", "几乎每次重组都重启", "不应出现", "资源抖动、状态丢失"],
          ["player 等业务对象", "对象变化即重建", "资源确实随对象切换", "切换频繁时窗口期漏事件"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "onDispose 不是 try-finally 的替代品",
        text: "onDispose 只保证在 effect 离开时被调用，不保证进程被杀、崩溃或系统回收时执行。需要跨进程或跨崩溃保存的资源不能只靠它；需要可靠释放的文件句柄、数据库事务应该用 use 或 try-finally 包住。onDispose 里也不能挂起、不能 runBlocking，更不能启动新的长任务，它应该在一帧内快速结束。",
      },
      {
        type: "h",
        text: "边界与替代方案",
      },
      {
        type: "p",
        text: "DisposableEffect 适合与组合生命周期一致的非协程资源：生命周期观察者、广播接收器、传感器回调、系统服务绑定、第三方 SDK 的 listener。它不适合管理需要跨配置变更存活的数据加载，那属于 ViewModel；也不适合收集数据流，repeatOnLifecycle 加 LaunchedEffect 更合适；更不适合替代结构化并发，协程的取消应该由作用域负责。判断标准是资源的生命周期是否与这段 UI 完全重合：完全重合才用它，超出组合范围就应该上移。跨配置变更时组合会销毁重建，onDispose 会执行，新组合会重新注册；如果资源本身很贵，应该放在 ViewModel，而不是在 effect 里做单例缓存。如果资源需要跨页面共享，应该由依赖注入容器或 ViewModel 持有，UI 只借用引用并在离开时归还，而不是让 effect 承担全局生命周期。",
      },
      {
        type: "list",
        items: [
          "add 与 remove 使用同一个引用，写在相邻的代码块里",
          "key 用资源身份，不用每次新建的 lambda 或临时对象",
          "回调读最新值用 rememberUpdatedState，不靠换 key",
          "onDispose 保持幂等，重复清理不能抛异常",
          "onDispose 不挂起、不阻塞、不启动长任务",
          "跨配置变更要存活的资源交给 ViewModel",
          "用进出页面多次的测试统计注册与释放次数是否相等",
        ],
      },
    ],
    interview: [
      {
        q: "DisposableEffect 和 LaunchedEffect 应该怎么选？",
        level: "高频",
        a: "需要挂起、需要按顺序执行、或者只是启动一个随组合取消的协程，用 LaunchedEffect；需要注册一个必须显式释放的资源，用 DisposableEffect。前者关注任务，后者关注配对：注册块与 onDispose 必须成对出现。两者都会随 key 变化或离开组合而结束，但 LaunchedEffect 通过取消协程结束，DisposableEffect 通过调用 onDispose 结束。如果一个需求既需要挂起又需要释放资源，通常用 LaunchedEffect 加 try-finally，或者把资源封装成可关闭对象再用 DisposableEffect。",
      },
      {
        q: "key 变化时 onDispose 与新的注册块谁先执行？",
        level: "高频",
        a: "两者发生在同一次提交的副作用分发阶段，但相对顺序不是公开契约，不同版本或不同嵌套结构下可能变化。工程上不要依赖谁先谁后：如果新旧资源可以短暂并存，顺序无关紧要；如果不能并存，就把释放与建立放进同一个 effect，用显式状态串行化。把顺序当成契约，会在升级 Compose 或调整组合结构后出现难查的竞态。",
      },
      {
        q: "为什么 onDispose 里不能调用挂起函数？",
        level: "进阶",
        a: "onDispose 是普通同步回调，没有可挂起的协程上下文，框架也不会等待它完成。调用挂起函数只能借助 runBlocking，而 runBlocking 会阻塞主线程的提交阶段，可能造成掉帧甚至 ANR。需要异步清理时，应该在 onDispose 里取消一个已有的 Job 或关闭一个 Channel，让真正的异步收尾在协程作用域里完成；清理动作本身只做移除引用、注销监听这类同步操作。",
      },
      {
        q: "配置变更后监听被注册了两次，可能是什么原因？",
        level: "进阶",
        a: "常见原因是注册写在组合函数体里而不是 DisposableEffect 里，配置变更后新组合又执行一次，旧组合的注册没有对应释放；或者 onDispose 移除的对象与注册的不是同一个，旧监听实际上没被移除；还有一种是把 Activity 或 Fragment 实例放进 key，配置变更后对象变了，effect 重启，但旧实例的监听仍然挂着。排查时统计注册与释放次数，确认每次 add 都有同一个引用的 remove，并检查 key 是否绑定到了会随配置变更重建的对象。",
      },
      {
        q: "一个第三方 SDK 要求在页面可见时注册、不可见时注销，怎么实现最稳？",
        level: "系统",
        a: "用 DisposableEffect 绑定 lifecycleOwner，在注册块里添加 LifecycleEventObserver，ON_START 时调用 SDK 的注册、ON_STOP 时注销，onDispose 里移除观察者并兜底注销。key 用 lifecycleOwner，SDK 实例通过 rememberUpdatedState 读取，避免切换实例时反复重启观察者。不要用 LaunchedEffect 加 delay 轮询生命周期，也不要把注册放在组合体里。最后用切后台、回前台、旋转、退出四条路径验证注册与注销严格配对。",
      },
      {
        q: "如何测试一个 DisposableEffect 的清理逻辑？",
        level: "系统",
        a: "用 Compose 测试规则把组件放进组合，通过测试调度器推进重组，然后断言注册与释放的计数相等；再用 StateRestorationTester 或重建组合模拟配置变更，确认旧实例被清理、新实例只注册一次。对于依赖生命周期的逻辑，用 TestLifecycleOwner 驱动 ON_START 与 ON_STOP，断言 SDK 的调用序列。最后补一条异常路径：注册块抛异常时，已经完成的部分要能被 onDispose 清理，避免半注册状态。",
      },
    ],
    quiz: [
      {
        q: "DisposableEffect(Unit) 中读取外部传入的 listener，listener 更新后回调仍然用旧值，最合理的修复是？",
        options: [
          "把 key 改成 listener，让 effect 每次更新都重启",
          "用 rememberUpdatedState 包裹 listener，在回调里读最新值",
          "把 DisposableEffect 改成 SideEffect",
          "在 onDispose 里重新赋值 listener",
        ],
        answer: 1,
        explanation:
          "key 保持稳定、用 rememberUpdatedState 桥接最新值，既避免资源反复重建，又保证回调拿到当前实例；换 key 会带来重启窗口。",
      },
      {
        q: "下列哪项最适合放进 DisposableEffect 的 onDispose？",
        options: [
          "调用挂起函数把缓存写入数据库",
          "启动一个新的协程上报退出日志",
          "执行一次网络请求确认资源已释放",
          "移除生命周期观察者并注销回调",
        ],
        answer: 3,
        explanation:
          "onDispose 必须同步、快速、可重复，移除观察者与注销回调符合要求；挂起、启动协程与网络请求都会延长或阻塞清理。",
      },
      {
        q: "把 Activity 实例作为 DisposableEffect 的 key，旋转屏幕后最可能发生什么？",
        options: [
          "effect 不重启，监听继续有效",
          "旧 Activity 的监听未释放，新 Activity 再注册一次",
          "Compose 自动迁移监听到新 Activity",
          "onDispose 不会执行，因为 key 是系统对象",
        ],
        answer: 1,
        explanation:
          "旋转后新旧 Activity 是不同实例，key 变化会重启 effect，但旧组合的清理若引用了新实例或漏掉移除，旧监听就会残留，形成重复注册。",
      },
    ],
  },
  {
    id: "compose-sideeffect-event",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "SideEffect 与事件：状态同步和一次性动作要分开",
    subtitle: "SideEffect 负责发布状态，事件走回调或流；混用就会重复上报与丢事件。",
    minutes: 39,
    difficulty: 3,
    tags: ["SideEffect", "one-shot-event", "SharedFlow", "Channel", "event-vs-state"],
    keyPoints: [
      "SideEffect 在每次成功重组后同步执行且没有清理，适合把 Compose 状态发布给非 Compose 系统。",
      "事件是发生过一次的事实，状态是当前是什么；把事件建模成 State 会在重组、配置变更与恢复时重放。",
      "在组合函数体里直接调用回调、启动协程或上报埋点，会在每次重组时重复执行。",
      "一次性事件用 Channel 或 replay 为 0 的 SharedFlow 加 LaunchedEffect 收集，导航类事件优先用可消费的状态。",
      "长生命周期收集器要用 rememberUpdatedState 读取最新回调，避免闭包捕获旧值。",
    ],
    sections: [
      {
        type: "p",
        text: "SideEffect 经常被当成万能的提交后回调：埋点、导航、弹窗、发请求都往里塞。它确实在每次成功重组后执行，也确实能看到提交后的状态，但它没有清理、没有 key、不处理挂起，只适合做一件事：把当前状态同步给 Compose 之外的世界。事件与状态是两种不同的东西，状态回答现在是什么，事件回答刚刚发生了什么。把事件塞进 State，会在重组时重复弹窗、在旋转后重放、在进程恢复后出现幽灵导航；把事件塞进 SideEffect，会随着每一次无关重组重复上报。把这两类东西分开建模，页面才会既可预测又可测试。下面先划清 SideEffect 的职责，再讨论事件容器的取舍，最后给出一套可回归的工程做法。",
      },
      {
        type: "h",
        text: "SideEffect 的职责边界",
      },
      {
        type: "p",
        text: "SideEffect 的语义是每次成功重组提交后同步执行一次，它没有清理动作，也不会因为 key 变化而重启。适合它的场景有一个共同特征：操作是幂等的，结果只取决于当前状态。例如把当前主题同步给系统栏、把当前布局模式告诉分析 SDK、把滚动位置写进一个非 Compose 的控制器。即使重复执行，结果也一样。反过来，发送一次支付成功埋点、弹一次对话框、导航到下一页，这些操作重复执行就会产生副作用，不能放进来。SideEffect 里也不能启动长任务或挂起，它会阻塞提交阶段；需要异步就用 LaunchedEffect，需要清理就用 DisposableEffect。SideEffect 也不能读取只在布局阶段才确定的尺寸，它执行时布局还没有发生；需要布局结果应使用布局回调。",
      },
      {
        type: "code",
        title: "状态发布与事件收集各走各的通道",
        language: "kotlin",
        code: "@Composable\nfun EditorRoute(\n    state: EditorUiState,\n    events: Flow<EditorEvent>,\n    onEvent: (EditorEvent) -> Unit,\n    analytics: AnalyticsClient,\n) {\n    val latestOnEvent by rememberUpdatedState(onEvent)\n\n    // 幂等的状态发布：每次成功重组后同步一次\n    SideEffect {\n        analytics.setLayoutMode(state.layoutMode)\n    }\n\n    // 一次性事件：由组合管理的协程收集，离开页面即取消\n    LaunchedEffect(events) {\n        events.collect { event -> latestOnEvent(event) }\n    }\n}",
      },
      {
        type: "p",
        text: "这段代码把两类副作用分得很清楚。布局模式是当前状态，重复同步没有危害，所以放在 SideEffect；编辑事件是发生过的事实，重复消费会重复弹窗，所以走 Flow，由 LaunchedEffect 收集。onEvent 用 rememberUpdatedState 包了一层，收集协程不会因为回调换了实例而重启，但每次消费拿到的都是最新回调。events 作为 key，流实例变化时重新收集，旧收集被取消。要注意 LaunchedEffect 只跟随组合生命周期，页面进入后台但组合还在时仍会收集；如果事件涉及弹窗或导航，应改成 repeatOnLifecycle(STARTED) 或在 ViewModel 侧排队。这段代码的关键不是用了哪个 API，而是把幂等发布与一次性消费分开；只要这条边界在，换容器也不会改变语义。",
      },
      {
        type: "h",
        text: "事件不是状态",
      },
      {
        type: "p",
        text: "把事件建模成 State 的典型写法是 MutableState<Event?>，UI 读到非空就弹窗，弹完置空。它在简单路径下能工作，但会遇到三类问题。第一，重组重放：任何无关状态变化都可能让 UI 再次读到同一个事件，弹窗重复出现。第二，配置变更重放：新组合从 ViewModel 读到仍然非空的事件，旋转后弹窗又出现一次。第三，进程恢复重放或丢失：如果事件被保存，恢复后会重放；如果没有保存，恢复后事件消失。事件真正的语义是消费一次，状态则要持续可读，两者不应该共用同一个容器。导航尤其如此，页面已经在目标页，旧事件还在，返回时可能再次跳转。判断一个东西是事件还是状态，可以问：新观察者订阅时，应不应该收到它？应该收到的是状态，不应该收到的是事件。这条判断也能解释为什么导航不适合用 SharedFlow 长期重放：状态可以反复读，事件只应被处理一次。",
      },
      {
        type: "table",
        headers: ["投递方式", "语义", "配置变更", "进程死亡", "适用场景"],
        rows: [
          ["Channel(BUFFERED)", "单消费者队列，消费即移除", "队列在 ViewModel 中可续投", "丢失", "弹窗、Toast、一次性提示"],
          ["SharedFlow(replay = 0)", "广播，无重放", "收集间隙中的事件会丢", "丢失", "多个收集者共享的瞬时事件"],
          ["SharedFlow(replay = 1)", "广播并重放最近一条", "新收集者会收到旧事件", "丢失", "状态类事件的兜底，不推荐做导航"],
          ["State + 已消费标记", "事件作为可读状态，显式消费", "依赖保存策略", "可恢复，但需去重", "导航、支付结果等需要可靠的场景"],
        ],
      },
      {
        type: "p",
        text: "选择投递方式时先问事件丢失能否接受。Toast、埋点提示丢一条通常可以接受，Channel 或 replay 为 0 的 SharedFlow 足够；支付结果、导航这类事件不能丢，应该把结果做成状态，带上事件 id 与已消费标记，让 UI 在恢复后能判断是否已经处理过。Channel 的优势是每个事件只被一个消费者拿走，适合页面内单消费者；SharedFlow 适合多个观察者，但要注意 replay 与 extraBufferCapacity 的组合，replay 大于 0 时新收集者会重放旧事件，配置变更后就可能重复。没有一种容器同时满足不丢、不重、可恢复，必须按业务语义取舍并显式处理幂等。如果业务要求绝对不丢，还应把事件落盘或用结果状态兜底；容器只能解决进程内的投递，不能替代持久化。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "组合体里直接调用回调，等于把事件绑在重组上",
        text: "在 composable 函数体里写 onEvent(...)、analytics.log(...) 或 navController.navigate(...)，每次重组都会执行一次。页面越复杂，重组越频繁，重复越明显。把这些动作移进事件回调、LaunchedEffect 或 ViewModel，组合体只负责描述 UI。",
      },
      {
        type: "h",
        text: "可靠投递的工程做法",
      },
      {
        type: "list",
        items: [
          "状态同步用 SideEffect，保证幂等且无清理",
          "一次性事件用 Channel 或 replay 为 0 的 SharedFlow",
          "导航与支付结果做成可消费状态，带事件 id 去重",
          "收集器用 rememberUpdatedState 读最新回调",
          "后台仍需处理的事件用 repeatOnLifecycle 限定收集时机",
          "不要在组合体里直接调用导航、埋点或弹窗",
          "为事件补一条旋转与进程恢复的回归用例",
        ],
      },
    ],
    interview: [
      {
        q: "SideEffect 和 LaunchedEffect 都能在提交后执行，为什么不能互换？",
        level: "高频",
        a: "SideEffect 是同步、无清理、每次成功重组都执行的；LaunchedEffect 会启动协程、支持挂起、随 key 与组合离开取消。把一次性事件放进 SideEffect，会因为无关重组重复触发；把幂等的状态发布放进 LaunchedEffect，会多一次协程调度，且可能错过本帧。选择标准是操作是否需要挂起、是否需要清理、重复执行是否安全。状态发布用 SideEffect，异步任务与事件收集用 LaunchedEffect，资源注册用 DisposableEffect。",
      },
      {
        q: "为什么把事件放进 State 会在旋转屏幕后重复弹窗？",
        level: "高频",
        a: "State 的生命周期通常比单次组合长，旋转后新组合从同一个 ViewModel 读到仍然非空的事件值，UI 的逻辑是看到非空就弹，于是又弹一次。事件被当成状态保存，却没有消费标记，新组合无法区分这是新事件还是已经处理过的旧事件。修复方式有两种：用 Channel 这类消费即移除的容器；或者保留状态但带上事件 id 与已消费标记，UI 处理后写回标记，恢复时先判断是否已消费。",
      },
      {
        q: "Channel 与 SharedFlow 在一次性事件上有什么取舍？",
        level: "进阶",
        a: "Channel 是队列，每个事件只被一个消费者取走，适合页面内单消费者，消费即移除，配置变更后队列还在 ViewModel 里，未消费的事件可以续投。SharedFlow 是广播，可以有多个收集者，replay 为 0 时不在收集期间的事件会丢，replay 大于 0 时新收集者会收到旧事件，配置变更后可能重复。选择时先确定消费者数量与丢失容忍度：单消费者、不能丢用 Channel；多消费者、可丢用 replay 为 0 的 SharedFlow；需要重放最新状态则更接近 State 而不是事件。",
      },
      {
        q: "LaunchedEffect 收集事件时，页面切到后台还会继续收集吗？",
        level: "进阶",
        a: "会。LaunchedEffect 跟随组合生命周期，页面进入后台但组合还在时并不会取消，收集协程继续运行。如果事件会触发弹窗、导航或动画，后台消费可能导致状态错乱或用户回到前台时看到过期 UI。需要在可见时才处理的事件，应该用 repeatOnLifecycle(Lifecycle.State.STARTED) 包住收集，或者用 collectAsStateWithLifecycle 处理状态流。后台也必须处理的事件则保持在 ViewModel 侧排队，回到前台再消费。",
      },
      {
        q: "支付结果页既要防重复弹窗，又不能丢事件，怎么设计？",
        level: "系统",
        a: "把支付结果建模成带唯一 id 的状态，而不是瞬时事件：ViewModel 保存 resultId、金额、状态与 consumed 标记，UI 观察到未消费的结果时展示，展示后调用 consume(resultId)。恢复或旋转后，UI 读到同一个结果，但 consumed 已置位，不会重复展示；如果进程被杀，结果可以从持久化存储恢复，仍能提示用户。导航到结果页也由这个状态驱动，目标页根据 resultId 判断是否已经处理。这样既不依赖事件容器的重放语义，也能在异常路径下保持幂等。",
      },
      {
        q: "如何在 code review 中发现事件与状态混用？",
        level: "系统",
        a: "看三类信号：组合函数体里是否有直接调用导航、弹窗、埋点或网络请求；ViewModel 是否暴露 MutableState<Event?> 或 SingleLiveEvent 这类一次性事件容器；事件收集是否没有消费标记却会被重组重复读取。再追问事件的丢失与重放语义：配置变更后会不会重复，进程恢复后会不会丢，多个收集者会不会互相抢。把这些问题写进评审清单，比事后排查弹窗重复更省成本。",
      },
    ],
    quiz: [
      {
        q: "下列哪项最适合放在 SideEffect 里？",
        options: [
          "支付成功后导航到结果页",
          "上报一次按钮点击埋点",
          "弹出一次网络错误提示",
          "把当前主题色同步给系统状态栏",
        ],
        answer: 3,
        explanation:
          "主题色是当前状态，重复同步结果一致，符合幂等要求；导航、点击埋点与错误提示都是一次性动作，重复执行会产生副作用。",
      },
      {
        q: "使用 SharedFlow(replay = 1) 投递一次性事件，旋转屏幕后最可能出现什么？",
        options: [
          "事件丢失，页面没有任何提示",
          "新收集者收到旧事件，提示重复出现",
          "事件被自动标记为已消费",
          "SharedFlow 会阻止配置变更",
        ],
        answer: 1,
        explanation:
          "replay 为 1 会把最近一条事件重放给新收集者，旋转后新组合重新收集，就会再次处理同一条事件。",
      },
      {
        q: "在 composable 函数体里直接调用 navController.navigate，主要风险是？",
        options: [
          "导航一定发生在绘制之后",
          "每次重组都可能重复导航",
          "导航会在后台线程执行",
          "Compose 会编译失败",
        ],
        answer: 1,
        explanation:
          "函数体在每次重组时执行，直接调用导航会把重组次数变成导航次数；导航应该由事件回调或状态变化驱动，并做幂等保护。",
      },
    ],
  },
  {
    id: "compose-stability",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "稳定性推断：编译器为什么不敢跳过你",
    subtitle: "稳定不是性能标签，而是“值变了 equals 一定看得出来”的承诺。",
    minutes: 41,
    difficulty: 3,
    tags: ["stability", "@Stable", "@Immutable", "skipping", "ImmutableList"],
    keyPoints: [
      "稳定性回答的是这个类型的值变化能否被可靠观察，稳定类型才能参与参数比较与跳过。",
      "var 属性、List/Set/Map 接口与未参与 Compose 编译的类型会被推断为不稳定，全 val 的 data class 与不可变集合才是稳定的。",
      "@Stable 与 @Immutable 是开发者对编译器的承诺，违反承诺会让 UI 该更新时不更新，比不跳过更危险。",
      "不稳定参数会让整个 composable 失去跳过能力，代价沿调用链向上扩散，而不只是这一层多一次比较。",
      "稳定性要用编译器报告与重组计数验证，不能靠“我用了 data class”来判断。",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 的跳过判断建立在两个前提上：参数类型是稳定的，且参数变化能用 equals 可靠地比较出来。稳定性不是给类型贴的性能标签，而是编译器对“变化可观察”的信任：这个类型的公开属性发生变化时，组合一定能知道；两个值相等时，UI 一定可以安全地沿用上次结果。编译器看不到运行期行为，只能根据类型结构推断。推断不出来就保守地标成不稳定，代价是这个 composable 不能跳过。于是很多人发现，自己明明用了 data class，页面还是一重组就整棵子树跟着跑，原因往往是一个 List 字段或一个 var 把稳定性打破了。下面从推断规则、传播代价与验证手段三方面拆开，最后给出一套可以落地的稳定性治理顺序。",
      },
      {
        type: "h",
        text: "推断规则与承诺",
      },
      {
        type: "p",
        text: "编译器的推断从字段开始：所有公开属性都是 val，且属性类型本身稳定，这个类才稳定；出现 var 或可变集合接口，就按不稳定处理。String 与基本类型是稳定的；lambda 的稳定性取决于捕获值，捕获值稳定的 lambda 通常也被视为稳定。List、Set、Map 这些接口不稳定，因为运行期可能是可变实现，equals 也可能不反映内部变化；kotlinx.collections.immutable 的 ImmutableList 这类真正不可变的类型可以稳定。来自未参与 Compose 编译模块的类，编译器没有足够信息，默认也不稳定，可以用 stability configuration file 声明，但那是白名单，不是修复。@Stable 与 @Immutable 是两条人工通道：前者承诺公开属性的变化会通知组合，后者承诺所有公开属性不可变且稳定。还有一个常被忽略的细节：泛型参数也会参与稳定性推断，Box<MutableList<Item>> 不会因为外层是 val 就变稳定。",
      },
      {
        type: "code",
        title: "把不稳定字段换成不可变类型",
        language: "kotlin",
        code: "// 不稳定：接口类型 + var，编译器无法确认变化可被观察\ndata class LegacyFeedState(\n    var items: List<Item> = emptyList(),\n    var loading: Boolean = false,\n)\n\n// 稳定：全部 val + 不可变集合\n@Immutable\ndata class FeedState(\n    val items: ImmutableList<Item> = persistentListOf(),\n    val loading: Boolean = false,\n)\n\n// 可变但变化可观察：属性由 snapshot state 支撑\n@Stable\nclass SelectionTracker {\n    var selectedId by mutableStateOf<String?>(null)\n        private set\n\n    fun select(id: String) {\n        selectedId = id\n    }\n}\n\n@Composable\nfun Feed(state: FeedState, tracker: SelectionTracker) {\n    LazyColumn {\n        items(state.items, key = { it.id }) { item ->\n            FeedRow(item, selected = tracker.selectedId == item.id)\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "LegacyFeedState 看起来只是个数据类，但 var 让编译器无法保证属性变化会通知组合，List 接口又无法保证 equals 与内容一致，两个字段都把类型推向不稳定。FeedState 换成全 val 与 ImmutableList 后，编译器可以确认值不可变、相等可比较，类型稳定，Feed 才有跳过的基础。SelectionTracker 是另一条路径：它可变，但每个属性的读写都经过 snapshot state，变化会通知读取者，所以标 @Stable 是诚实的。注意 @Immutable 只是承诺，不是机制：如果 FeedState 里塞一个可变的 MutableList 再标 @Immutable，编译器会相信你，运行期却可能在原地修改后不触发重组，这种错误比不跳过难查得多。如果目标 composable 同时被稳定与不稳定参数调用，编译器可能生成多个版本；报告里要看清是哪一个重载被标成不可跳过。",
      },
      {
        type: "table",
        headers: ["类型或字段", "推断结果", "原因", "常见修复"],
        rows: [
          ["全 val、字段稳定的 data class", "稳定", "属性不可变且可比较", "保持，不要引入可变字段"],
          ["含 var 的普通类", "不稳定", "变化无法被组合观察", "改为 snapshot state 或不可变类"],
          ["List / Set / Map 接口", "不稳定", "运行期可能是可变实现", "改用 ImmutableList 等不可变集合"],
          ["未参与 Compose 编译的类型", "不稳定", "编译器缺少信息", "加注解或配置 stability 白名单"],
          ["无捕获或只捕获稳定值的 lambda", "稳定", "捕获值可比较", "避免捕获可变对象"],
          ["State 与 MutableState", "稳定", "读写都经过快照系统", "可直接作为参数"],
        ],
      },
      {
        type: "h",
        text: "不稳定的传播与代价",
      },
      {
        type: "p",
        text: "一个不稳定参数会让整个 composable 失去跳过能力，因为编译器无法安全判断“参数没变”。这不是这一层多一次 equals 的小开销：父层每次重组都会重新执行这个 composable，它内部的布局、子组合、effect 登记都跟着重来。若这个 composable 又在列表项里，滚动时每一帧都可能重复执行。代价还会向上扩散：调用方为了传稳定参数，可能被迫把状态提升、拆分组件或引入包装类。优化时不要只盯着叶子，先用编译器报告找出不稳定参数的源头，再判断是类型问题、集合问题还是 lambda 捕获问题。把整个模块都标成 stable 只是把风险藏起来，并没有让变化变得可观察。反过来，也不能因为一次报告变绿就认为优化完成，运行时是否真的少执行，要靠重组计数确认。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "@Immutable 是承诺，不是保险",
        text: "给一个内部持有 MutableList 的类标 @Immutable，编译器会按稳定类型处理，跳过判断改用 equals。若外部原地修改了这个列表，equals 仍然为真，UI 就会停在旧值。承诺必须由实现保证：所有公开属性真正不可变，集合用不可变实现，不暴露可变引用。做不到就用 @Stable 并确保变化经过 snapshot state。",
      },
      {
        type: "h",
        text: "用报告与计数验证",
      },
      {
        type: "p",
        text: "验证稳定性有三层手段。第一层是编译器报告：在 Gradle 的 composeCompiler 配置里打开 reportsDestination 与 metricsDestination，classes.txt 会列出每个类的 stable、unstable 与原因，composables.txt 会标出哪些 composable 可跳过。第二层是运行时计数：Layout Inspector 的重组计数或自定义的计数器，确认某次交互后目标节点的重组次数确实下降，而不是只改了注解。第三层是回归测试：对原地修改、集合替换、lambda 捕获变化分别构造用例，断言 UI 与数据一致。三层都过，才能说稳定性真的修好了；只看报告里的 stable 字样，可能只是把不稳定藏进了更深一层。对于第三方类型，白名单只是让编译器相信你，仍需用回归测试保证它真的不可变或变化可观察。",
      },
      {
        type: "list",
        items: [
          "优先用全 val 的 data class 与不可变集合表达 UI 状态",
          "List、Set、Map 字段视为不稳定，必要时换 ImmutableList",
          "可变模型用 @Stable，并确保属性由 snapshot state 支撑",
          "不要给内部可变的类标 @Immutable",
          "用编译器报告定位不稳定源头，而不是猜",
          "用重组计数验证收益，避免只改注解",
          "stability 白名单只用于无法修改的第三方类型",
        ],
      },
    ],
    interview: [
      {
        q: "Compose 的稳定性到底在保证什么？",
        level: "高频",
        a: "它保证两件事：这个类型的公开属性发生变化时，组合能够观察到；两个值相等时，UI 可以安全地沿用上次的组合结果。满足这两点，编译器才敢在参数相等时跳过这个 composable。稳定不等于不可变，@Stable 的可变类也可以稳定，只要变化经过 snapshot state 并能通知读取者。反过来，一个类即使所有字段都是 val，只要字段类型本身不稳定，它也会被推断为不稳定。稳定性是类型层面的信任，不是运行期检查。",
      },
      {
        q: "为什么 data class 里有 List 字段就不稳定？",
        level: "高频",
        a: "List 是接口，运行期可能是 ArrayList 这类可变实现，编译器无法保证它的内容变化会通知组合，也无法保证 equals 与 UI 关心的内容一致。因此整个类被推断为不稳定，带这个参数的 composable 不能跳过。修复不是把 List 换成 MutableList，而是换成 kotlinx.collections.immutable 的 ImmutableList，或者用 @Immutable 明确承诺并确保不原地修改。只加注解而不改实现，会把漏跳变成误跳。",
      },
      {
        q: "@Stable 与 @Immutable 有什么区别？",
        level: "进阶",
        a: "@Immutable 要求所有公开属性不可变且稳定，是最强的承诺，适合纯数据模型；@Stable 允许可变，但要求公开属性的变化能被组合观察，equals 行为一致，适合内部用 snapshot state 的控制器。两者都是对编译器的契约，不是运行期注解处理器。选错方向的典型是给可变列表模型标 @Immutable，编译器相信了，原地修改却不会触发重组；另一个极端是给纯数据类标 @Stable，虽然没有危害，但语义不准确，评审时容易误导。",
      },
      {
        q: "不稳定参数的影响为什么不止这一层？",
        level: "进阶",
        a: "参数不稳定意味着这个 composable 不能被跳过，父层每次重组都会重新执行它，连带它内部的子组合、布局与 effect 登记。若它在列表项里，滚动或任意父层状态变化都会放大成本。更麻烦的是调用方为了让它稳定，可能被迫调整状态归属与组件边界，形成连锁改动。所以优化要找到源头：是字段 var、集合接口、lambda 捕获，还是第三方类型。只在这一层加 remember 或注解，通常只是把问题推到下一层。",
      },
      {
        q: "如何用编译器报告证明一次稳定性优化有效？",
        level: "系统",
        a: "先在优化前导出 classes.txt 与 composables.txt，记录目标类被标为 unstable 的原因，以及目标 composable 是否 skippable。修改类型后重新导出，确认类变成 stable、composable 变成 skippable，且没有把不稳定隐藏到新的包装类里。再用同一段交互采集重组计数与帧时间，确认运行时确实减少。最后补一条原地修改的回归用例，防止有人后来把不可变集合换回可变实现。报告证明推断，计数证明行为，两者缺一不可。",
      },
      {
        q: "团队想批量给模型加 @Immutable，你会怎么劝阻或规范？",
        level: "系统",
        a: "先承认注解能快速让报告变绿，但指出它把风险从性能转移到了正确性：一旦模型内部有可变集合或延迟变化的字段，UI 会静默停在旧值。规范应该是先改结构再加注解：集合换不可变实现，可变字段收敛到 snapshot state，暴露只读接口。对于确实无法修改的第三方类型，用 stability configuration file 做白名单，并在注释里写明原因。评审时看实现是否配得上承诺，而不是看注解是否存在。",
      },
    ],
    quiz: [
      {
        q: "下列哪个类型最可能被推断为稳定？",
        options: [
          "所有属性都是 val，且字段为 String 与 Int 的 data class",
          "含 var items: List<Item> 的 data class",
          "持有 MutableList 并暴露为 List 的普通类",
          "来自未参与 Compose 编译模块的普通类",
        ],
        answer: 0,
        explanation:
          "全 val 且字段本身稳定的 data class 满足推断条件；var、可变集合接口与未知模块类型都会被保守地标成不稳定。",
      },
      {
        q: "把一个内部持有 MutableList 的类标为 @Immutable，最可能的后果是？",
        options: [
          "编译器拒绝编译",
          "列表原地修改后 UI 不更新",
          "自动把 MutableList 转成不可变集合",
          "每次重组都会抛异常",
        ],
        answer: 1,
        explanation:
          "@Immutable 只是承诺，编译器会按稳定类型跳过；原地修改不改变实例与 equals，组合不会收到失效，UI 就停在旧值。",
      },
      {
        q: "验证稳定性优化是否真正生效，最可靠的组合是？",
        options: [
          "看代码里是否加了 @Immutable 注解",
          "看 APK 体积是否变小",
          "对照编译器报告的可跳过标记与运行时重组计数",
          "在高端机上肉眼观察是否更流畅",
        ],
        answer: 2,
        explanation:
          "报告证明编译器的推断，重组计数证明运行期行为；注解与包体积都不能说明目标 composable 是否真的减少了执行。",
      },
    ],
  },
  {
    id: "compose-strong-skipping",
    domainId: "jetpack",
    module: "Compose 核心",
    title: "Strong Skipping：默认跳过之后的新风险",
    subtitle: "不稳定参数也敢跳了，代价是比较改用引用相等，原地修改会被当成没变。",
    minutes: 42,
    difficulty: 3,
    tags: ["strong-skipping", "skipping", "lambda-memoization", "instance-equality", "Compose-Compiler-2.0"],
    keyPoints: [
      "Strong skipping 让含不稳定参数的 composable 也能被跳过，不稳定参数改用引用相等比较。",
      "同一个可变实例原地修改后重新传入，会被判定为没变，界面停在旧值；修复方式是复制出新实例。",
      "lambda 会被自动记忆化，捕获值变化时生成新实例；捕获可变对象并原地修改同样会破坏更新。",
      "稳定参数仍按 equals 比较，strong skipping 没有降低稳定性的价值，只是把风险从漏跳转成误跳。",
      "它从 Compose Compiler 2.0 起默认开启，升级后要重点回归复用同一对象的更新路径，而不是只看帧率。",
    ],
    sections: [
      {
        type: "p",
        text: "在 strong skipping 之前，一个 composable 只要含有不稳定参数，就会被判定为不可跳过：编译器无法可靠比较参数，只能每次都执行。这个策略保守但安全，代价是大量使用普通类的页面几乎享受不到跳过。strong skipping 改变了规则：不稳定参数不再阻止跳过，而是改用引用相等来比较；lambda 也会被自动记忆化。收益很直接，整棵子树的重复执行减少了。但它同时把一类错误从“多跑几次”变成了“该跑不跑”：只要传入的是同一个可变实例，即使内容已经变了，也会被当成没变。升级到 Compose Compiler 2.0 之后，这类问题会安静地出现在界面上，没有编译错误，也没有崩溃。下面先讲规则，再讲 lambda 捕获与升级回归，最后给出迁移时可以直接执行的检查清单。",
      },
      {
        type: "h",
        text: "规则变化：谁能跳，怎么比",
      },
      {
        type: "p",
        text: "新规则可以拆成三条。第一，composable 是否可跳过不再取决于参数是否全部稳定，含不稳定参数也可以跳过。第二，比较方式按类型分组：稳定参数继续用 equals，不稳定参数用引用相等，也就是判断是不是同一个实例。第三，lambda 由编译器自动 remember，捕获值作为 key，捕获值变化时生成新的 lambda 实例。稳定性的价值没有消失，只是从“能不能跳”变成了“怎么比”：稳定类型仍然享受内容相等，不稳定类型只剩引用相等这一道粗略判断。理解这三条，就能推断出哪些更新会生效、哪些会被吞掉。判断一次更新会不会生效，可以只看两点：参数是否走内容相等，以及传入的是不是同一个引用。如果类型不稳定且引用相同，内容变化就不会变成重组。",
      },
      {
        type: "code",
        title: "同一个实例原地修改，会被跳过",
        language: "kotlin",
        code: "// 不稳定：普通类 + 可变集合，strong skipping 下按引用比较\nclass LegacyFeedModel {\n    var title: String = \"\"\n    val items = mutableListOf<Item>()\n}\n\n@Composable\nfun LegacyFeed(model: LegacyFeedModel) {\n    Text(model.title)\n    LazyColumn {\n        items(model.items) { FeedRow(it) }\n    }\n}\n\n// 正确：每次发布新快照，引用变化一定参与比较\ndata class FeedUiState(\n    val title: String,\n    val items: List<Item>,\n)\n\n@Composable\nfun Feed(state: FeedUiState) {\n    Text(state.title)\n    LazyColumn {\n        items(state.items, key = { it.id }) { FeedRow(it) }\n    }\n}",
      },
      {
        type: "p",
        text: "LegacyFeedModel 的实例被父层持有，刷新时原地改 title、清空并重填 items。如果父层因为另一个状态变化而重组，strong skipping 会拿同一个 model 引用去比较，判定没变，LegacyFeed 被跳过，界面仍然显示旧标题与旧列表；在 strong skipping 之前，model 不稳定，LegacyFeed 不可跳过，父层一重组它就会重新读一遍，反而能看到新值。FeedUiState 走的是另一条路：刷新时 copy 出新实例，引用不同，即使 List 字段仍被推断为不稳定，也会因为引用变化而重新组合。这里的重点不是把 List 变成稳定类型，而是保证每次发布都产生新实例，让引用比较有意义。这段对比说明，strong skipping 不是让不稳定类型变稳定，而是改变了跳过的门槛；门槛降低后，更新方式必须更严谨。",
      },
      {
        type: "table",
        headers: ["更新方式", "比较结果", "是否重组", "说明"],
        rows: [
          ["稳定类型 copy 出新值", "equals 为 false", "是", "内容变化可被比较"],
          ["不稳定类型新建实例", "引用不同", "是", "strong skipping 下仍然生效"],
          ["不稳定类型原地修改", "引用相同", "否", "最典型的静默失效"],
          ["lambda 捕获稳定值变化", "捕获 key 变化", "是", "生成新的 lambda 实例"],
          ["lambda 捕获可变对象原地改", "捕获 key 未变", "否", "闭包看到旧内容"],
          ["稳定参数内容未变", "equals 为 true", "否", "正常的跳过"],
        ],
      },
      {
        type: "h",
        text: "lambda 记忆化与捕获",
      },
      {
        type: "p",
        text: "strong skipping 会自动把 composable 内的 lambda 包进 remember，捕获值作为 key，因此不需要再手写 remember 包一层回调。捕获值变化时，key 变化，生成新的 lambda，子组件收到新引用后可以重新组合；捕获值不变时复用同一个 lambda，子组件可以跳过。问题出在捕获可变对象：lambda 捕获的是对象引用，对象内容原地变化不会改变 key，lambda 还是同一个，子组件继续跳过，闭包里读到的却是新内容，表现为显示与行为不一致。另一个容易忽略的点是长生命周期 effect：lambda 被记忆化不等于 effect 会重启，LaunchedEffect(Unit) 仍然持有首次捕获的 lambda，需要 rememberUpdatedState 才能读到最新回调。如果捕获的是 State 对象而不是它的 value，读到的是稳定引用，内容变化仍会通过快照失效通知，这是另一种避免捕获旧值的方式。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "没有编译错误，只有过期 UI",
        text: "strong skipping 的失效是静默的：引用相同就跳过，不会校验对象内部是否变化。列表原地追加、对象属性直接赋值、缓存池复用同一个实例，都可能让界面停在旧状态。把“发布新快照”作为状态更新的硬规则，比在每个组件上补 remember 更可靠。",
      },
      {
        type: "h",
        text: "升级与回归",
      },
      {
        type: "p",
        text: "从旧版本升级到 Compose Compiler 2.0 时，重点不是看帧率有没有提升，而是找出所有依赖“不稳定参数必然导致重组”的路径。做法是搜索可变模型与原地修改：MutableList 的 clear、addAll，var 属性的直接赋值，单例缓存对象的复用。把它们改成 copy 出新实例，或者把可变字段收敛到 snapshot state。再补三类回归用例：同一实例原地修改后父层因别处状态重组、lambda 捕获对象原地修改、稳定类型内容变化。最后用重组计数确认修复生效，用编译器报告确认没有因为改结构引入新的不稳定。不要试图关闭 strong skipping 来回避问题，新版本默认开启，回避只会把债务留到下一次升级。迁移时还应关注跨模块边界：库模块升级了编译器，应用模块的调用方可能立刻继承新的跳过规则，回归范围要覆盖到调用方。",
      },
      {
        type: "list",
        items: [
          "状态更新一律发布新实例，不原地修改后回传",
          "可变集合字段改为不可变集合或 snapshot state",
          "lambda 捕获值保持稳定，避免捕获可变对象",
          "长生命周期 effect 用 rememberUpdatedState 读最新回调",
          "升级后回归原地修改、缓存复用与单例路径",
          "用重组计数验证，不只看帧率与编译器报告",
          "不要依赖关闭 strong skipping 作为长期方案",
        ],
      },
    ],
    interview: [
      {
        q: "strong skipping 到底改变了什么比较规则？",
        level: "高频",
        a: "它让含不稳定参数的 composable 也能被跳过，并把不稳定参数的比较从“无法比较、只能重组”改为引用相等；稳定参数仍然用 equals。lambda 同时被自动记忆化，捕获值作为 key。结果是跳过覆盖率提高，但比较变得更粗：同一个可变实例即使内容变了，也会被判定为没变。它没有让不稳定类型变稳定，也没有改变 snapshot state 的失效机制，只是改变了参数比较与跳过决策。",
      },
      {
        q: "为什么升级后列表原地刷新反而不显示了？",
        level: "高频",
        a: "旧版本里不稳定参数让列表 composable 不可跳过，父层每次重组都会重新执行它，于是能读到原地修改后的内容。strong skipping 下列表 composable 可以跳过，父层因别处状态重组时，传入的还是同一个列表或同一个模型实例，引用相等，跳过发生，界面就停在旧值。修复不是关掉 strong skipping，而是刷新时 copy 出新实例，或者把数据写进 snapshot state 让读取者直接失效。",
      },
      {
        q: "lambda 被自动记忆化后，还需要手写 remember 吗？",
        level: "进阶",
        a: "大多数情况下不需要，编译器已经按捕获值做了 remember。手写 remember 反而容易漏 key，或者在捕获值变化时保留旧 lambda。需要额外注意两类场景：捕获可变对象时，对象内容变化不会改变 key，lambda 仍然复用；把 lambda 传给长生命周期 effect 时，effect 不会因为 lambda 新实例而重启，必须用 rememberUpdatedState 读取最新值。所以记忆化解决的是子组件参数稳定性，不解决 effect 的闭包捕获问题。",
      },
      {
        q: "strong skipping 下，@Immutable 还有意义吗？",
        level: "进阶",
        a: "有。稳定类型仍然按 equals 比较，内容相等时可以跳过，内容变化时能精确重组；不稳定类型只能按引用比较，同一个实例的内容变化会被漏掉。@Immutable 让编译器敢于用内容相等，也让代码意图更清晰。但注解必须与实现一致：内部持有可变集合却标 @Immutable，strong skipping 会相信这个承诺，把误跳的风险进一步放大。稳定性的价值从“能否跳过”变成了“比较是否精确”。",
      },
      {
        q: "升级 Compose Compiler 2.0 时，如何系统排查 strong skipping 的回归？",
        level: "系统",
        a: "先盘点可变模型：普通类、含 var 的 data class、MutableList 字段、单例缓存。再搜索原地修改：clear、addAll、属性赋值、对象池复用。把这些路径改成发布新实例或 snapshot state。然后补回归用例，覆盖父层因别处状态重组、lambda 捕获对象、稳定类型内容变化三种触发方式，断言 UI 与数据一致。最后用重组计数对比升级前后，确认目标组件确实跳过且没有漏更新。只跑现有 UI 测试通常发现不了，因为测试往往不触发“别处状态变化导致父层重组”的路径。",
      },
      {
        q: "如果团队必须支持旧版本编译器，代码要怎么写才两边都安全？",
        level: "系统",
        a: "把“发布新实例、不原地修改”作为统一规则，它在新旧规则下都正确：旧版本不稳定参数本来就会重组，新版本引用变化也会重组。避免依赖“不稳定必然重组”这一旧行为，也不要为了旧版本给所有组件加 @Stable 掩盖问题。lambda 仍然按捕获值保持稳定，长生命周期回调用 rememberUpdatedState。这样代码不依赖编译器的具体跳过策略，升级时只需要验证，不需要重写。",
      },
    ],
    quiz: [
      {
        q: "strong skipping 下，传入同一个可变对象并原地修改，什么情况下会看到界面不更新？",
        options: [
          "父层因其他状态重组，而该对象引用未变时",
          "任何修改都会立即触发重组",
          "只有进程重启后才会出现",
          "只有稳定类型才会出现",
        ],
        answer: 0,
        explanation:
          "需要一次重组来触发跳过判断，父层因别处状态重组时，引用相同导致子组件被跳过，原地修改就不会反映到界面。",
      },
      {
        q: "升级后要避免 strong skipping 带来的漏更新，最根本的做法是？",
        options: [
          "关闭 strong skipping",
          "给所有参数加 @Stable",
          "每次更新发布新实例，不原地修改后回传",
          "把所有 composable 改成不可跳过",
        ],
        answer: 2,
        explanation:
          "引用变化能让不稳定参数也参与比较，新旧编译器下都正确；关闭功能、乱加注解或强制不可跳过都只是回避问题。",
      },
      {
        q: "strong skipping 自动记忆化 lambda 后，哪个场景仍然需要 rememberUpdatedState？",
        options: [
          "lambda 只捕获常量",
          "lambda 作为普通参数传给子组件",
          "lambda 被 LaunchedEffect(Unit) 长期持有",
          "lambda 没有捕获任何值",
        ],
        answer: 2,
        explanation:
          "effect 的 key 为 Unit 时不会因为 lambda 新实例而重启，闭包会一直持有首次捕获的 lambda，需要 rememberUpdatedState 桥接最新值。",
      },
    ],
  },
];
// 每个专题 7 个检查：5 个知识点检查覆盖 keyPoints 0—4 与三个章节，
// 2 个综合检查（kind: integration，keyPoint 5 与 6）要求跨章节组合判断。
export const JETPACK_PLUS2_B_CHECKS = {
  "compose-subcompose-state": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "subcompose 的 slotId 从稳定 id 换成一个每次新建的对象，最直接的后果是？",
      options: [
        "布局位置变化，但 remember 保留",
        "状态自动迁移到新的 slotId",
        "旧槽位连同其中的 remember 与 effect 被丢弃",
        "只有下一次测量会跳过组合",
      ],
      answer: 2,
      explanation:
        "slotId 是子组合身份，id 变化即视为新内容，旧槽位被释放，里面的 remember 与 effect 一并消失。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于 subcompose 内容里 remember 的生命周期，哪项正确？",
      options: [
        "与调用它的 composable 函数相同，函数在值就在",
        "与 slotId 对应的子组合槽位相同，槽位释放即丢失",
        "与进程相同，除非手动清理否则一直存在",
        "每次测量都会重置，因此不能保存任何状态",
      ],
      answer: 1,
      explanation:
        "remember 绑定所在 group 与槽位，子组合槽位由 slotId 决定，槽位释放或重建时值随之丢失。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "在 measure 块里写入一个会改变布局宽度的 State，最可能发生什么？",
      options: [
        "只多一次绘制，测量不受影响",
        "写入被自动延迟到下一帧",
        "编译期报错，无法通过构建",
        "测量、失效、再测量的循环，严重时栈溢出",
      ],
      answer: 3,
      explanation:
        "测量中写入会制造新的失效源，框架再次测量又再次写入；这不是编译期问题，也不会自动合并。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "内容集合缩小后不释放旧 slotId，长期运行的后果是？",
      options: [
        "无效槽位累积，内存与后续测量成本上升",
        "框架自动回收所有未使用的槽位",
        "下一次测量立即抛出异常",
        "状态自动迁移到仍然存在的槽位",
      ],
      answer: 0,
      explanation:
        "子组合不会因为本次未调用就忘记旧 id，无效槽位会保留；需要调用方显式释放，或改用 Lazy 容器。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "折叠屏展开后仍要保留标签选中态，最合理的放置位置是？",
      options: [
        "subcompose 内容里的 remember",
        "以遍历下标为 slotId 的私有槽位",
        "父组合或 ViewModel 中按标签 id 索引的状态",
        "SubcomposeLayoutState 的临时缓存",
      ],
      answer: 2,
      explanation:
        "选中态要跟随数据身份而不是槽位存活；提升到父层或 ViewModel，布局模式切换只影响节点，不影响选中项。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "列表详情页窄屏用单个 list 槽位，宽屏改用 list 与 detail 两个槽位。展开后列表选中态丢失，最可能的原因是？",
      options: [
        "宽屏的 detail 槽位抢走了选中态",
        "两种模式给列表用了不同的 slotId，列表槽位被重建",
        "rememberSaveable 没有及时写入 Bundle",
        "测量缓存把旧约束带到了新布局",
      ],
      answer: 1,
      explanation:
        "模式切换时列表的 slotId 变化，旧槽位被释放，里面的 remember 重置；应统一身份或把选中态提升出去。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "流式布局滚动时动画进度每帧变化，测量次数居高不下。最合理的优化是？",
      options: [
        "减少 slot 数量，把多个标签合并成一个",
        "把动画状态提升到 ViewModel，减少重组",
        "改用普通 Layout，完全禁用动画",
        "让动画只被绘制层读取，通过 graphicsLayer 应用，测量阶段不读",
      ],
      answer: 3,
      explanation:
        "subcompose 内容读取动画值会让每个 slot 每帧失效并重新测量；把动画移到绘制层，测量只依赖尺寸与内容。",
    },
  ],
  "compose-effect-order": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于副作用与组合提交的关系，哪项正确？",
      options: [
        "副作用在组合函数执行到对应行时立即运行",
        "副作用与组合同时运行，只是顺序不确定",
        "副作用在组合成功提交后统一分发，组合失败则不执行",
        "副作用在绘制完成后才运行，因此总能读到布局结果",
      ],
      answer: 2,
      explanation:
        "组合先算出变更，提交到节点树后再分发副作用；组合抛异常时提交不发生，本次登记的副作用不执行。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一个 composable 因参数未变被跳过，它内部的 SideEffect 会怎样？",
      options: [
        "不会执行，因为函数体没有运行，副作用没有登记",
        "仍然执行一次，副作用与跳过无关",
        "被排队到下一帧补执行",
        "执行两次，一次用于跳过一次用于补帧",
      ],
      answer: 0,
      explanation:
        "SideEffect 在函数体执行时登记，跳过意味着函数体没有运行，本次不会登记也不会执行。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "DisposableEffect 的 key 变化时，会发生什么？",
      options: [
        "旧 effect 的 onDispose 执行，新 effect 的注册块执行",
        "只有新的注册块执行，旧资源留给 GC",
        "整个组合被销毁并重建",
        "onDispose 被跳过，因为 key 变化不算离开组合",
      ],
      answer: 0,
      explanation:
        "key 变化等价于旧 effect 离开、新 effect 进入，onDispose 与注册块都会执行；相对顺序不是公开契约。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "在 onDispose 里调用挂起函数，最严重的问题是什么？",
      options: [
        "挂起函数会自动切换线程，导致状态错乱",
        "Compose 会把 onDispose 改成协程执行",
        "挂起函数无法访问组合状态",
        "只能借助 runBlocking，阻塞提交阶段，可能掉帧或 ANR",
      ],
      answer: 3,
      explanation:
        "onDispose 是同步回调，没有可挂起的上下文；用 runBlocking 会阻塞主线程提交，清理应保持快速同步。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "两个 effect 需要严格的先后关系，最稳妥的做法是？",
      options: [
        "把第一步的结果变成状态，让第二步观察状态后再开始",
        "把两个 effect 相邻书写，按源码顺序保证",
        "在第一个 effect 里 delay 一段时间等第二个完成",
        "把两个 effect 都改成 SideEffect",
      ],
      answer: 0,
      explanation:
        "显式状态把顺序变成数据依赖，不依赖调度与登记顺序；相邻书写、delay 与 SideEffect 都无法提供保证。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "启动页先注册监听再上报 ready，日志里偶尔出现 ready 早于注册。两个逻辑分别写在相邻的 LaunchedEffect 与 DisposableEffect 中。最合理的修复是？",
      options: [
        "把两个 effect 的顺序对调，让注册写在前面",
        "给 LaunchedEffect 加 delay，等注册完成再上报",
        "把注册结果变成状态，让上报逻辑观察 ready 后再执行",
        "把两个 effect 合并成 SideEffect，按顺序同步执行",
      ],
      answer: 2,
      explanation:
        "两个兄弟 effect 的相对顺序不是契约，调换位置或 delay 都不可靠；用状态表达依赖，让上报等待注册完成。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "需要在首帧绘制后读取某个节点的最终尺寸再决定后续动画，最合适的入口是？",
      options: [
        "在 LaunchedEffect(Unit) 里直接读 size，读不到就 delay 一帧",
        "在 SideEffect 里读 size，提交后一定有值",
        "在组合函数体里读 size，组合阶段已经完成布局",
        "用 onGloballyPositioned 或 snapshotFlow 观察布局结果，再驱动动画",
      ],
      answer: 3,
      explanation:
        "LaunchedEffect 不保证在布局后执行，SideEffect 也在布局前；布局结果要通过布局回调或快照观察获得。",
    },
  ],
  "compose-disposable-effect": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "DisposableEffect 的注册与释放保持对称，最关键的要求是？",
      options: [
        "注册块与 onDispose 必须使用同一个资源引用",
        "注册块必须挂起，onDispose 必须异步",
        "每次重组都要重新注册一次",
        "onDispose 必须在页面 onDestroy 后执行",
      ],
      answer: 0,
      explanation:
        "释放的必须是注册的那个对象；引用不一致会出现监听加上了却移不掉，注册与释放要共享同一个不可变引用。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "DisposableEffect(Unit) 捕获了外部传入的 client，client 变化后会发生什么？",
      options: [
        "effect 自动重启并绑定新 client",
        "onDispose 立即执行，然后重新注册",
        "effect 不重启，闭包继续持有旧 client",
        "编译失败，Unit 不能作为 key",
      ],
      answer: 2,
      explanation:
        "key 为 Unit 表示 effect 只随组合进入与离开运行，client 变化不触发重启，闭包保留首次捕获的实例。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "监听回调需要读取最新的 player，但又不想频繁重启 effect，应该怎么做？",
      options: [
        "用 rememberUpdatedState 包裹 player，在回调里读最新值",
        "把 player 放进 key，让 effect 每次变化都重启",
        "把 player 存进全局单例",
        "在 onDispose 里重新赋值 player",
      ],
      answer: 0,
      explanation:
        "key 保持资源身份稳定，用 rememberUpdatedState 桥接最新值，既避免重启又保证回调读到当前实例。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "下列哪项适合放在 onDispose 里？",
      options: [
        "调用挂起函数把缓存写入数据库",
        "启动一个新协程上报退出日志",
        "执行一次网络请求确认资源释放",
        "移除生命周期观察者并注销回调",
      ],
      answer: 3,
      explanation:
        "onDispose 必须同步、快速、可重复；挂起、启动协程与网络请求都会延长或阻塞清理。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "一个第三方播放器需要跨旋转继续播放，DisposableEffect 应该怎么处理？",
      options: [
        "把播放器实例保存在 effect 内，旋转后重新创建",
        "把播放器放进 ViewModel，effect 只负责绑定与解绑 UI 回调",
        "用 rememberSaveable 保存播放器引用",
        "把 key 设为 Activity，让旋转自动迁移",
      ],
      answer: 1,
      explanation:
        "播放器生命周期长于组合，应放在 ViewModel；DisposableEffect 只管理与 UI 生命周期一致的监听与解绑。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "旋转屏幕后同一个监听被注册两次，最可能的原因是？",
      options: [
        "Compose 在旋转时会重复执行所有 effect",
        "注册写在组合体里，或 onDispose 移除的不是同一个实例",
        "onDispose 一定在 onDestroy 之后才执行",
        "ViewModel 在旋转时被销毁，导致重复注册",
      ],
      answer: 1,
      explanation:
        "effect 本身不会无故重复；常见根因是注册不在 DisposableEffect 内，或移除引用了新实例，旧监听实际未释放。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要验证一个生命周期观察者的清理逻辑可靠，最有效的组合是？",
      options: [
        "用测试生命周期驱动 ON_START 与 ON_STOP，统计注册与释放次数，并覆盖旋转与退出",
        "在真机上反复旋转十次，观察是否崩溃",
        "只检查 onDispose 代码是否存在",
        "统计页面首次渲染耗时，耗时下降即说明清理正确",
      ],
      answer: 0,
      explanation:
        "清理正确性看注册与释放是否守恒；受控生命周期与重建组合能稳定覆盖旋转、退出与重复注册路径。",
    },
  ],
  "compose-sideeffect-event": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "下列哪项最适合放进 SideEffect？",
      options: [
        "支付成功后导航到结果页",
        "上报一次按钮点击埋点",
        "把当前主题色同步给系统状态栏",
        "弹出一次网络错误提示",
      ],
      answer: 2,
      explanation:
        "主题色是当前状态，重复同步结果一致，符合幂等要求；导航、点击埋点与错误提示都是一次性动作。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把一次性事件放进 State，旋转屏幕后重复弹窗，根因是？",
      options: [
        "State 在旋转时会被强制重置",
        "新组合仍读到未消费的事件值，把它当成新事件",
        "Compose 会在旋转时重放所有 State 的写入",
        "SideEffect 在旋转时执行了两次",
      ],
      answer: 1,
      explanation:
        "事件被保存成状态却没有消费标记，新组合从同一个 ViewModel 读到非空值，就会再次展示。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "页面内单消费者、不能丢的一次性事件，较合适的容器是？",
      options: [
        "Channel(BUFFERED)，消费即移除",
        "SharedFlow(replay = 1)，保证新收集者能收到",
        "MutableState<Event?>，UI 读完不置空",
        "普通 MutableList，UI 自己删除",
      ],
      answer: 0,
      explanation:
        "Channel 是队列，单消费者、消费即移除，ViewModel 持有时可跨配置变更续投；replay 为 1 会重复，State 不消费会重放。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "用 LaunchedEffect 收集事件时，为什么回调要用 rememberUpdatedState 包一层？",
      options: [
        "让事件流自动重放最近一条",
        "避免事件收集协程被取消",
        "让 Compose 在后台继续收集",
        "让长生命周期协程读到最新回调，而不是首次捕获的旧实例",
      ],
      answer: 3,
      explanation:
        "收集协程只启动一次，闭包会捕获首次传入的回调；rememberUpdatedState 提供稳定引用并指向最新值。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "页面进入后台后不应弹窗，但事件也不能丢，最合理的处理是？",
      options: [
        "在组合体里直接判断生命周期再弹窗",
        "让 LaunchedEffect 一直收集，后台照常弹窗",
        "后台暂停收集，事件在 ViewModel 侧排队，回到前台再消费",
        "把事件改成 State，让 UI 随时读取",
      ],
      answer: 2,
      explanation:
        "后台不消费才能避免错误弹窗，事件在 ViewModel 侧排队保证不丢；回到前台再按可见性消费。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "支付结果页既要防重复弹窗，又要在进程恢复后仍能提示，最合理的设计是？",
      options: [
        "用 SharedFlow(replay = 1) 投递结果",
        "把结果建模成带唯一 id 与已消费标记的状态，处理后写回标记",
        "在组合函数体里判断结果并弹窗",
        "用 Channel 投递，进程死亡后重新发起支付",
      ],
      answer: 1,
      explanation:
        "可恢复、不重复需要持久状态加消费标记；replay 会重复，组合体弹窗会随重组重复，Channel 在进程死亡后丢失。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "code review 中，哪个信号最直接地说明事件与状态被混用了？",
      options: [
        "ViewModel 暴露了 StateFlow<UiState>",
        "页面使用 collectAsStateWithLifecycle",
        "事件流使用了 Channel",
        "组合函数体里直接调用导航，同时 ViewModel 暴露 MutableState<Event?>",
      ],
      answer: 3,
      explanation:
        "组合体直接导航会随重组重复，MutableState 承载一次性事件会重放；两者同时出现是典型的混用信号。",
    },
  ],
  "compose-stability": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Compose 的稳定性在保证什么？",
      options: [
        "类型的所有字段都不可变",
        "类型一定会被编译器跳过",
        "值变化能被组合观察，且相等时能安全复用上次结果",
        "类型只能在主线程读写",
      ],
      answer: 2,
      explanation:
        "稳定性是对变化可观察与相等可比对的信任；它不要求不可变，也不保证一定跳过。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "为什么 data class 里有一个 List 字段就会被推断为不稳定？",
      options: [
        "List 是接口，运行期可能是可变实现，内容变化无法保证被观察",
        "List 的 equals 永远返回 false",
        "data class 不允许持有集合",
        "List 只能在主线程读取",
      ],
      answer: 0,
      explanation:
        "接口无法保证实现不可变，也无法保证 equals 反映 UI 关心的内容，编译器只能保守地标成不稳定。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "给一个内部持有 MutableList 的类标 @Immutable，最可能的后果是？",
      options: [
        "编译器拒绝编译",
        "列表原地修改后 UI 不更新",
        "自动把 MutableList 转成不可变集合",
        "每次重组都会抛异常",
      ],
      answer: 1,
      explanation:
        "@Immutable 只是承诺，编译器按稳定类型跳过；原地修改不改变实例与 equals，组合不会收到失效。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "一个不稳定参数为什么会拖累整棵子树？",
      options: [
        "Compose 会把整棵子树标记为不稳定并禁止绘制",
        "不稳定参数会触发额外的垃圾回收",
        "它只会让这一层多一次 equals，影响有限",
        "该 composable 不能跳过，父层每次重组都会重新执行它及其内部内容",
      ],
      answer: 3,
      explanation:
        "不稳定参数使 composable 失去跳过能力，父层重组会重新执行它，连带内部布局、子组合与 effect 登记。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "验证稳定性优化是否真正生效，最可靠的组合是？",
      options: [
        "看代码里是否加了 @Immutable 注解",
        "看 APK 体积是否变小",
        "对照编译器报告的可跳过标记与运行时重组计数",
        "在高端机上肉眼观察是否更流畅",
      ],
      answer: 2,
      explanation:
        "报告证明编译器的推断，重组计数证明运行期行为；注解与包体积都不能说明目标 composable 是否真的少执行。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "列表页每个 item 都传同一个 FeedState，编译器报告显示它不稳定，滚动时 item 频繁重组。最合理的改造是？",
      options: [
        "把 List 字段换成 ImmutableList，去掉 var，必要时只传 item 需要的字段",
        "给 FeedState 标 @Stable，保持内部可变",
        "给每个 item 包一层 remember",
        "把 LazyColumn 换成 Column",
      ],
      answer: 0,
      explanation:
        "不稳定来自可变字段与集合接口；换成不可变类型并收窄参数，item 才能稳定比较与跳过。乱标注解只是掩盖。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "团队想给所有模型批量加 @Immutable 让报告变绿，最合理的应对是？",
      options: [
        "同意，注解越多跳过越多",
        "先改结构再注解：集合换不可变实现，可变字段收敛到 snapshot state，第三方类型用白名单",
        "关闭编译器报告，避免误导",
        "把所有模型改成普通类，放弃跳过",
      ],
      answer: 1,
      explanation:
        "注解必须由实现兑现；先保证真正不可变或变化可观察，再声明稳定。批量注解会把性能问题变成正确性问题。",
    },
  ],
  "compose-strong-skipping": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Strong skipping 下，不稳定参数用什么方式比较？",
      options: [
        "仍然无法比较，所以一律不跳过",
        "用 equals 比较内容",
        "用引用相等判断是不是同一个实例",
        "用序列化后的字节比较",
      ],
      answer: 2,
      explanation:
        "strong skipping 让含不稳定参数的 composable 也能跳过，不稳定参数按引用相等比较；稳定参数仍用 equals。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "传入同一个可变对象并原地修改，什么情况下会看到界面不更新？",
      options: [
        "父层因其他状态重组，而该对象引用未变时",
        "任何修改都会立即触发重组",
        "只有进程重启后才会出现",
        "只有稳定类型才会出现",
      ],
      answer: 0,
      explanation:
        "需要一次重组触发跳过判断；父层因别处状态重组时，引用相同导致子组件被跳过，原地修改不反映到界面。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "strong skipping 自动记忆化 lambda 后，哪个场景仍然需要 rememberUpdatedState？",
      options: [
        "lambda 只捕获常量",
        "lambda 作为普通参数传给子组件",
        "lambda 没有捕获任何值",
        "lambda 被 LaunchedEffect(Unit) 长期持有",
      ],
      answer: 3,
      explanation:
        "effect 的 key 为 Unit 时不会因为 lambda 新实例而重启，闭包一直持有首次捕获的 lambda，需要桥接最新值。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "strong skipping 下，稳定参数还有价值吗？",
      options: [
        "没有，所有参数都按引用比较了",
        "有，稳定参数仍按 equals 比较，内容变化能被精确识别",
        "只在 debug 包有价值",
        "只有集合类型需要稳定",
      ],
      answer: 1,
      explanation:
        "稳定参数继续使用 equals，内容相等可跳过、内容变化能重组；不稳定参数只剩粗略的引用比较。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "升级 Compose Compiler 2.0 后，最应该优先回归哪类路径？",
      options: [
        "所有使用 Modifier 的页面",
        "只使用稳定 data class 的纯展示页",
        "复用同一可变实例、原地修改后再传入的更新路径",
        "只包含静态文本的启动页",
      ],
      answer: 2,
      explanation:
        "strong skipping 的漏更新集中在引用未变的原地修改；纯稳定类型与静态页面不受这条规则影响。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "升级后消息列表偶发不刷新：父层角标变化时列表不更新，单独下拉刷新却正常。列表传入的是同一个 controller，刷新时原地改内部列表。最可能的原因是？",
      options: [
        "角标重组时 controller 引用未变，列表被 strong skipping 跳过",
        "LazyColumn 不支持内部可变列表",
        "角标状态把列表的 snapshot 写坏了",
        "下拉刷新触发了进程重启",
      ],
      answer: 0,
      explanation:
        "角标变化只重组父层，列表参数引用相同被跳过；下拉刷新可能触发了列表自身可观察状态，所以看起来正常。修复是发布新快照。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "团队要迁移到默认 strong skipping 的编译器，最稳妥的策略是？",
      options: [
        "继续依赖旧行为，等线上出问题再修",
        "给所有参数加 @Stable，强制回到旧规则",
        "关闭 strong skipping，保持现状",
        "统一发布新实例、收敛可变状态，补原地修改与缓存复用的回归用例",
      ],
      answer: 3,
      explanation:
        "新规则默认开启，回避不可持续；从状态更新方式入手让代码在新旧规则下都正确，并用回归用例覆盖静默失效路径。",
    },
  ],
};
export const JETPACK_PLUS2_B_CAPSTONES = {
  "compose-subcompose-state": {
    title: "场景：折叠屏分栏后的标签选中态",
    scenario:
      "标签库页面在窄屏是单栏列表，宽屏展开为列表加详情两栏。选中标签的状态写在 subcompose 内容里，展开后选中态消失；团队把 slotId 改成遍历下标后，重排标签又出现选中态串位。详情面板只在宽屏才 subcompose，里面的加载 effect 在收起时被取消，已经加载的数据也丢了。布局检查器还显示展开动画期间同一批标签被重复测量，帧时间明显上升。代码里没有明显的状态写入，问题集中在 slot 身份与状态归属上。",
    questions: [
      {
        q: "选中态在展开后消失、改成下标后又串位，最准确的解释是？",
        options: [
          "折叠屏的窗口尺寸变化会清空所有 remember",
          "SubcomposeLayout 不支持任何状态，只能读不能写",
          "subcompose 内容里的 remember 绑在 slot 上，模式切换重建槽位；下标又让身份随位置漂移",
          "详情面板抢占了列表的槽位，导致选中态迁移",
        ],
        answer: 2,
        explanation:
          "槽位随 slotId 重建，状态就丢；下标作为身份无法跟随数据，重排后同一槽位换了内容，状态于是串位。",
      },
      {
        q: "要让选中态跨尺寸切换保留、加载不因收起而中断，最合理的组合是？",
        options: [
          "把选中态与加载结果都提升到 ViewModel，slotId 统一绑定标签 id",
          "给 subcompose 内容加 rememberSaveable，其余不动",
          "把列表与详情合并成一个始终组合的槽位",
          "把 slotId 改成随机数，强制每次重建避免串位",
        ],
        answer: 0,
        explanation:
          "状态与数据加载的生命周期长于布局模式，应上移到 ViewModel；slotId 用稳定业务 id，模式切换只影响节点。",
      },
      {
        q: "验证修复效果，最该采集的证据组合是？",
        options: [
          "在多台折叠屏上肉眼观察是否闪烁",
          "展开、收起、重排后断言选中项仍对应同一标签 id，并对比展开动画期间的测量次数",
          "统计页面代码里 remember 的数量是否减少",
          "只看首次冷启动时间是否下降",
        ],
        answer: 1,
        explanation:
          "正确性要按数据 id 断言，性能要看展开路径的测量次数；肉眼与代码数量都无法区分状态串位与重建。",
      },
    ],
  },
  "compose-effect-order": {
    title: "场景：启动页埋点顺序与重复上报",
    scenario:
      "启动页把监听注册写在 DisposableEffect，把 ready 上报写在相邻的 LaunchedEffect，并假设注册一定先完成。日志里偶尔出现 ready 早于注册，配置变更后还会重复上报一次。页面另外在 SideEffect 里上报曝光，产品反馈曝光量随页面状态变化而上涨，冷启动一次能上报三四次。团队尝试调换两个 effect 的书写顺序、在 LaunchedEffect 里加 delay，问题只是变得不那么稳定复现，并没有消失。",
    questions: [
      {
        q: "ready 偶尔早于注册，根本原因是什么？",
        options: [
          "LaunchedEffect 总在 DisposableEffect 之前执行",
          "两个兄弟 effect 的相对顺序不是公开契约，不能靠书写位置保证",
          "DisposableEffect 在配置变更时不会执行",
          "SideEffect 抢占了主线程消息队列",
        ],
        answer: 1,
        explanation:
          "副作用在提交后统一分发，兄弟 effect 的先后受调度、跳过与结构影响，书写顺序与 delay 都不是可靠契约。",
      },
      {
        q: "要同时消除顺序不确定与曝光重复，最合理的改造是？",
        options: [
          "把三个 effect 合并成一个 SideEffect，全部同步执行",
          "给 LaunchedEffect 的 delay 加到一秒",
          "关闭配置变更时的重组",
          "注册完成后把 ready 置为状态，上报观察该状态；曝光从 SideEffect 移到一次性事件回调",
        ],
        answer: 3,
        explanation:
          "用状态表达先后，让上报等待注册完成；曝光是一次性动作，放 SideEffect 会随每次重组重复。",
      },
      {
        q: "验证修复，最直接的指标组合是？",
        options: [
          "多次冷启动与旋转后，注册先于 ready 的比例为百分百，曝光次数与页面进入次数一致",
          "启动页首帧时间是否下降",
          "APK 体积是否减小",
          "effect 的代码行数是否减少",
        ],
        answer: 0,
        explanation:
          "顺序问题看事件序列，重复问题看次数是否与页面进入次数一致；帧时间与包体积无法反映副作用契约。",
      },
    ],
  },
  "compose-disposable-effect": {
    title: "场景：地图页定位监听泄漏与重复绑定",
    scenario:
      "地图页用 DisposableEffect(Unit) 注册定位监听，回调里直接引用首次传入的 locationClient。用户可以切换定位源，切换后旧 client 的监听仍在，新 client 收不到回调；旋转屏幕后日志里出现两次注册，退出页面后仍有定位回调进来。onDispose 里移除的是从组合参数重新读取的 client，而不是注册时的那个实例。团队还在回调里更新 Compose 状态，退出后偶尔能看到状态写入的异常日志。",
    questions: [
      {
        q: "切换定位源后新 client 收不到回调、退出后仍有回调，根因组合是？",
        options: [
          "定位回调只能在主线程注册，切源时线程错了",
          "DisposableEffect 不支持位置权限",
          "Compose 状态不能在定位回调里更新",
          "key 为 Unit 导致 effect 不随 client 重启，onDispose 又移除了错误的实例",
        ],
        answer: 3,
        explanation:
          "Unit 让 effect 只注册一次，闭包持有旧 client；释放时引用了新实例，旧监听没有移除，形成泄漏与失联。",
      },
      {
        q: "要同时解决切换失联、旋转重复与退出泄漏，最合理的改造是？",
        options: [
          "把 key 改成 Activity，旋转时自动重建",
          "key 绑定 client 身份，回调用 rememberUpdatedState 读最新 client，onDispose 移除注册时的同一个 observer",
          "在 onDispose 里用 runBlocking 等待注销完成",
          "把注册改到组合函数体里，确保每次重组都执行",
        ],
        answer: 1,
        explanation:
          "key 跟随资源身份保证切换时重建，闭包读最新值避免捕获旧实例，释放使用注册时的同一引用保证对称。",
      },
      {
        q: "验证这次修复，最该断言的是？",
        options: [
          "地图首帧渲染时间是否下降",
          "定位权限弹窗是否只出现一次",
          "切换、旋转、退出后注册与释放次数相等，且退出后不再有回调写入状态",
          "是否还使用 DisposableEffect",
        ],
        answer: 2,
        explanation:
          "泄漏看注册与释放是否守恒，退出后的回调看是否仍有状态写入；渲染时间与权限弹窗都不能证明资源已释放。",
      },
    ],
  },
  "compose-sideeffect-event": {
    title: "场景：订单结果页的重复弹窗与丢事件",
    scenario:
      "订单结果页把支付结果放进 MutableState<Result?>，UI 读到非空就弹窗，并在 SideEffect 里导航回订单列表。旋转屏幕后弹窗再次出现；从后台回来时偶发连续弹两次；进程被系统回收后重新进入，结果页空白，用户不知道支付是否成功。团队尝试把 State 换成 SharedFlow(replay = 1)，重复弹窗更稳定地复现了，导航也偶尔回到已经关闭的页面。",
    questions: [
      {
        q: "旋转后重复弹窗、进程死亡后结果丢失，分别对应什么问题？",
        options: [
          "Compose 不支持在结果页弹窗",
          "SharedFlow 的 replay 太小导致丢事件",
          "事件被当成状态保存却未消费，且没有持久化；恢复后既重放又丢失",
          "SideEffect 在旋转时一定执行两次",
        ],
        answer: 2,
        explanation:
          "未消费的状态会被新组合再次读到，造成重放；未持久化则在进程死亡后丢失，两个问题需要消费标记与持久化分别解决。",
      },
      {
        q: "要同时做到不重复、不丢失、可恢复，最合理的设计是？",
        options: [
          "把结果建模成带唯一 id 与已消费标记的持久状态，导航也由该状态驱动",
          "把 SharedFlow 的 replay 调到最大，保证任何收集者都能收到",
          "在 SideEffect 里先判断是否弹过窗，再决定是否导航",
          "每次进页面都重新发起支付查询，不用保存结果",
        ],
        answer: 0,
        explanation:
          "可恢复与幂等需要持久状态加消费标记；replay 会重复，SideEffect 判断无法跨进程，重新查询也不能替代结果记录。",
      },
      {
        q: "验证方案是否可靠，最有效的路径组合是？",
        options: [
          "在单台设备上手动点几次确认不闪",
          "检查代码里是否还使用 MutableState",
          "统计页面重组次数是否下降",
          "旋转、后台回前台、杀进程重建、重复进入结果页，断言弹窗次数与导航次数都为一",
        ],
        answer: 3,
        explanation:
          "事件可靠性要在重放与恢复路径上断言幂等；单次点击与重组次数都无法覆盖旋转、后台与进程死亡。",
      },
    ],
  },
  "compose-stability": {
    title: "场景：直播间礼物榜不刷新",
    scenario:
      "直播间礼物榜的数据模型是 data class，内部用 var 保存榜单，items 字段是 MutableList。滚动时榜单频繁重组，礼物动画一来整块榜单跟着抖；团队给模型加了 @Immutable，编译器报告仍然标成不稳定，界面偶尔还出现该更新时不更新。榜单只展示前二十名，但每次传入整个模型，任意字段变化都会让所有行重新执行。房间里还有另一个独立的状态在频繁变化，进一步放大了重组范围。",
    questions: [
      {
        q: "加了 @Immutable 后报告仍不稳定、界面还会漏更新，最可能的原因是？",
        options: [
          "编译器报告有缓存，需要清理构建目录",
          "模型内部有 var 与 MutableList，注解没有改变字段结构，承诺与实现不一致",
          "@Immutable 只能用在接口上",
          "LazyColumn 不支持 data class",
        ],
        answer: 1,
        explanation:
          "稳定性看字段结构与类型，注解只是承诺；可变字段仍在，编译器仍判不稳定，漏更新则来自承诺被违反。",
      },
      {
        q: "要降低重组并保证正确，最合理的改造组合是？",
        options: [
          "给每一行加 remember 包住整个模型",
          "把 LazyColumn 换成 Column 以避免复用",
          "去掉 var，items 换成 ImmutableList，并只向行传递该行需要的字段与稳定回调",
          "关闭 strong skipping，让所有行都重组",
        ],
        answer: 2,
        explanation:
          "稳定类型加收窄参数才能让行跳过；remember 不能修复参数不稳定，换容器与关闭跳过只是反向优化。",
      },
      {
        q: "验证改造，最可信的证据组合是？",
        options: [
          "编译器报告显示模型稳定、行可跳过，同时滚动路径的重组计数与帧时间下降",
          "模型代码行数减少，说明结构更简单",
          "礼物动画的帧率提升，说明榜单已优化",
          "APK 体积下降，说明重组减少",
        ],
        answer: 0,
        explanation:
          "报告证明推断，重组计数与帧时间证明行为；代码行数、动画帧率与包体积都无法定位榜单的重组来源。",
      },
    ],
  },
  "compose-strong-skipping": {
    title: "场景：升级编译器后购物车原地刷新失效",
    scenario:
      "购物车页把 CartController 传给列表，刷新时 controller 原地清空并重填内部列表。升级到默认开启 strong skipping 的 Compose Compiler 2.0 后，用户领券触发页面重组，优惠金额更新了，商品列表却停在旧数据；单独点刷新按钮有时又正常。回滚编译器版本问题消失，团队因此想长期关闭 strong skipping。代码里还有捕获 controller 的 lambda 被 LaunchedEffect(Unit) 持有，埋点偶尔读到旧商品数。",
    questions: [
      {
        q: "领券后优惠更新、列表不更新，最符合新规则的解释是？",
        options: [
          "领券重组时 CartController 引用未变，列表 composable 被引用相等跳过",
          "LazyColumn 在重组时不会读取列表内容",
          "优惠状态覆盖了购物车状态",
          "编译器把列表字段优化成了常量",
        ],
        answer: 0,
        explanation:
          "strong skipping 对不稳定参数用引用相等；同一 controller 原地修改后引用未变，列表被跳过，而优惠金额是另一个状态所以更新了。",
      },
      {
        q: "要修复列表刷新与埋点旧值，最合理的组合是？",
        options: [
          "给 CartController 加 @Immutable，保持原地修改",
          "把 LaunchedEffect 的 key 改成 Unit 并加 delay",
          "关闭 strong skipping，继续原地修改",
          "刷新时发布新的不可变快照，lambda 用 rememberUpdatedState 读取最新数据",
        ],
        answer: 3,
        explanation:
          "新快照让引用变化参与比较，rememberUpdatedState 解决长生命周期闭包捕获旧值；注解不能修复原地修改，关闭功能不可持续。",
      },
      {
        q: "升级验证阶段，最该补的回归用例是？",
        options: [
          "只测冷启动首屏是否渲染",
          "父层因别处状态重组、controller 原地修改后，断言列表显示新数据",
          "只测静态页面的截图是否一致",
          "只统计编译器报告的 stable 类数量",
        ],
        answer: 1,
        explanation:
          "漏更新只在父层重组且参数引用未变时暴露；静态页面与报告数量都覆盖不到这条路径。",
      },
    ],
  },
};
