// Native Atlas · Jetpack Compose 领域 · 质量与适配扩展
// 四个主题：动画与手势、测试、无障碍、自适应布局。
// 保持与 jetpack.js 相同的叙事密度：机制、失效方式、取舍、测量。

export const JETPACK_EXTENDED_TOPICS = [
  {
    id: "compose-animation",
    domainId: "jetpack",
    module: "质量与适配",
    title: "动画与手势：帧时钟、可中断性与测量",
    subtitle: "动画不是「加个 duration」，而是一条每帧写状态、随时可被重新定向的帧时钟管线。",
    minutes: 43,
    difficulty: 3,
    tags: ["animation", "transition", "gesture", "infinite-transition", "frame-clock"],
    keyPoints: [
      "animate*AsState 是目标值驱动的单值动画：内部用 Animatable 在协程里逐帧写 State，读取位置决定每帧是重组还是只重绘。",
      "Transition 负责多值协同与子动画规格，AnimatedVisibility 只是它的语法糖；enter/exit 必须成对，否则内容会被瞬间移除。",
      "可中断性来自「从当前值和当前速度重新定向」：spring 保留速度，tween 不保留，需要惯性时用 Animatable 并显式传入速度。",
      "手势要用 awaitEachGesture 管完一次完整手势，显式处理 touch slop、速度追踪与事件消费，避免与嵌套滚动打架。",
      "动画性能看帧预算与重组次数：优先用 graphicsLayer、offset 的 lambda 延迟读取，再用 Perfetto 与 JankStats 证明。",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 没有独立于状态的「动画对象」。所有动画最终都归约成同一件事：在帧时钟上算出新值，把新值写进 State，读取它的地方因此失效。animate*AsState、Transition、AnimatedVisibility、rememberInfiniteTransition 的差别，只在于谁持有这个 State、几个属性共享同一条时间线、以及每帧失效的是组合还是绘制。把这条管线想清楚，选型和排障就不用靠试。这也解释了三个常见现象：动画值可以被测试时钟精确推进；在组合之外修改同一个 State 会让读取者失效；同一个 Animatable 可以同时驱动多个读取者，但每个读取者都要为自己的失效范围负责。把动画当作会随时间变化的 State，排障时就能沿着读取链找到帧。",
      },
      {
        type: "h",
        text: "animate*AsState：目标值驱动的单值动画",
      },
      {
        type: "p",
        text: "animateFloatAsState 内部 remember 一个 Animatable，用 LaunchedEffect 观察目标值，变化时调用 animateTo，返回 animatable.asState()。因此它天然可中断：新目标到来时从当前值继续，而不是回到起点。代价是它只有目标值一个输入，没有进度回调、不能并行编排，也不适合需要 snapTo 或精确控制协程的场景。默认规格是 spring，所谓「Material 动效」来自阻尼与刚度，不是固定 300ms；只有需要严格时长与缓动曲线时才用 tween。首次组合时目标值就是初始值，不会播放动画，只有目标值变化才会启动。visibilityThreshold 让浮点动画在足够接近目标时提前收敛，避免为 0.001 的差值多跑几帧；label 会出现在工具与测试里，生产代码也应该填写。需要知道动画何时结束，用 Animatable 的挂起调用或 finishedListener，不要在组合里轮询值。",
      },
      {
        type: "code",
        title: "同样的动画值，读在组合里与读在绘制里",
        language: "kotlin",
        code: `@Composable
fun ExpandButton(expanded: Boolean) {
    val rotation by animateFloatAsState(
        targetValue = if (expanded) 180f else 0f,
        animationSpec = spring(dampingRatio = 0.7f, stiffness = 400f),
        label = "arrow-rotation",
    )
    Icon(
        imageVector = Icons.Default.KeyboardArrowDown,
        contentDescription = null,
        modifier = Modifier.graphicsLayer { rotationZ = rotation }, // 只失效绘制
    )
}

@Composable
fun Badge(count: Int) {
    val scale by animateFloatAsState(if (count > 0) 1f else 0f)
    // 读在组合里：动画每一帧都会让 Badge 重组
    Box(Modifier.scale(scale)) { Text(count.toString()) }
}`,
      },
      {
        type: "p",
        text: "读取位置是第一个性能分水岭。把动画值读在组合里，例如 Modifier.scale(scale)，每一帧都会让该 composable 重组；读在 graphicsLayer { }、offset { }、drawBehind { } 的 lambda 里，只让绘制或布局阶段失效。旋转、缩放、透明度、位移这类纯视觉属性，延迟读取能把每帧的重组成本降到零，只剩一次属性写入。注意 Modifier.offset(dp) 在组合期求值，Modifier.offset { } 才是布局期读取，两个 API 的重量级不同。更隐蔽的是「读在组合里但只用于绘制」：把动画颜色算好后传给 Text 的 color，读取仍发生在组合期，重组无法避免。这类场景要么把颜色读取放进 drawBehind，要么接受重组但把子树压到最小。布局阶段的读取每帧仍会触发一次布局，成本低于重组但高于绘制，选择要按属性类型决定，而不是一律延迟。",
      },
      {
        type: "table",
        headers: ["API", "谁持有动画状态", "适合的场景", "典型失效点"],
        rows: [
          ["animate*AsState", "内部 Animatable + LaunchedEffect", "单值、目标驱动、可中断", "每帧读在组合里，拖着整棵子树重组"],
          ["Animatable", "调用方协程持有", "snapTo、速度控制、串并行编排", "在组合外启动，忘记与生命周期绑定"],
          ["Transition", "TransitionState 持有一条时间线", "多属性共享进度、统一编排", "子动画规格不一致，结束时不同步"],
          ["AnimatedVisibility", "内部 Transition<Boolean>", "进入、退出与延迟移除内容", "exit 为 null 或被父层提前删除"],
          ["rememberInfiniteTransition", "组合期创建、随组合存活", "呼吸灯、骨架屏等循环动效", "离屏或不可见时仍在请求帧"],
        ],
      },
      {
        type: "h",
        text: "Transition：一条时间线，多个属性",
      },
      {
        type: "p",
        text: "updateTransition(targetState) 把「当前状态」变成一条可被多个子动画订阅的时间线。transition.animateFloat、animateDp、animateColor 各自声明插值规格，却共享同一个进度来源，因此颜色、位移、圆角能同时开始、同时结束。AnimatedVisibility 就是 Transition<Boolean> 的封装：visible 变 false 时先播 exit，播完才把内容移出组合；exit 为 null 时内容在下一帧直接消失，看起来像闪一下。AnimatedContent 则在这条时间线上再做 targetState 映射，对新旧两棵树分别执行 enter 与 exit。AnimatedContent 还要处理尺寸变化：默认的 SizeTransform 会在新旧内容之间做裁剪动画，clip 为 true 时能看到边界收缩，为 false 时内容可能溢出。transitionSpec 返回的 ContentTransform 里可以分别配置 targetContentEnter、initialContentExit 与 sizeTransform，它们共享同一条 Transition，但各有规格。内容 key 不稳定会让 AnimatedContent 误判为换了新内容，每次重组都重播动画，这是列表场景里最常见的性能 bug。",
      },
      {
        type: "code",
        title: "Transition 统一编排，AnimatedVisibility 负责移除时机",
        language: "kotlin",
        code: `@Composable
fun FilterHeader(selected: Boolean) {
    val transition = updateTransition(targetState = selected, label = "filter")
    val elevation by transition.animateDp(label = "elevation") { on ->
        if (on) 8.dp else 0.dp
    }
    val container by transition.animateColor(label = "container") { on ->
        if (on) MaterialTheme.colorScheme.primaryContainer
        else MaterialTheme.colorScheme.surface
    }
    Surface(shadowElevation = elevation, color = container) {
        AnimatedVisibility(
            visible = selected,
            enter = fadeIn() + expandVertically(),
            exit = fadeOut() + shrinkVertically(), // 成对声明，内容才留到退出完成
        ) {
            Text("已启用")
        }
    }
}`,
      },
      {
        type: "p",
        text: "AnimatedVisibility 最常见的线上问题不是动画不好看，而是退出动画没机会播。父层在 visible 变 false 的同一帧把整个子树从组合里删掉，exit 自然被跳过；把 visible 绑到瞬时布尔值、又在副作用里改结构，也会让顺序不可控。需要「先播完再销毁」时，用 MutableTransitionState 观察 isIdle，或者让父层保留内容直到 currentState == false 且 isIdle。另一个边界是初始状态：MutableTransitionState(false) 再把 targetState 置为 true，会在首次组合就播 enter；普通 visible = true 则不会。如果内容在 exit 期间还需要响应交互，要显式禁用点击，否则用户能在淡出中的按钮上再点一次。AnimatedVisibility 的 scope 里可以用 animateEnterExit 给子元素追加独立的进入退出动画，让整块内容与内部元素有不同节奏；但内外都用 Transition 时，要确认时间线是否应该共享，否则会出现外层已结束、内层还在动的错位。",
      },
      {
        type: "h",
        text: "手势：一次完整手势的所有权",
      },
      {
        type: "p",
        text: "pointerInput 的 block 是挂起函数，detectTapGestures、detectDragGestures 都是封装好的循环；需要自定义时用 awaitEachGesture，它保证一次手势从 down 到 up/cancel 被完整消费，不会因为重组在中途重启。拖动要处理三件事：touch slop（viewConfiguration.touchSlop，越过之前不能算拖动）、速度（VelocityTracker 采样，松手后用 animateDecay 或带 initialVelocity 的 animateTo 做惯性）、事件消费（consume() 阻止父层同时滚动）。嵌套滚动交给 nestedScroll 与 NestedScrollConnection，按 pre/post 阶段分配剩余距离，不要在 pointerInput 里手写父容器偏移。事件分发有三个 pass：Initial 从根到叶、Main 从叶到根、Final 再从根到叶，默认在 Main 消费。需要抢在父容器之前处理时用 Initial，需要等所有子节点处理完再兜底时用 Final；awaitHorizontalTouchSlopOrCancellation 这类 API 把「越过 slop 才认拖动」封装好了。消费不是越多越好，把不归自己的事件 consume 掉，会让同一手势里的其他识别器永远收不到。",
      },
      {
        type: "code",
        title: "拖动、速度与惯性：draggable + animate",
        language: "kotlin",
        code: `@Composable
fun SwipeCard(onDismiss: () -> Unit) {
    var offsetX by remember { mutableFloatStateOf(0f) }

    Box(
        Modifier
            .offset { IntOffset(offsetX.roundToInt(), 0) } // 布局阶段读取
            .draggable(
                orientation = Orientation.Horizontal,
                state = rememberDraggableState { delta -> offsetX += delta },
                onDragStopped = { velocity ->
                    // onDragStopped 本身就是 suspend，可以直接跑动画
                    if (abs(offsetX) > 300f || abs(velocity) > 1200f) {
                        animate(offsetX, sign(offsetX) * 1200f, velocity) { value, _ ->
                            offsetX = value
                        }
                        onDismiss()
                    } else {
                        animate(offsetX, 0f, velocity) { value, _ -> offsetX = value }
                    }
                },
            )
    ) { CardContent() }
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "无限动画不免费",
        text: "rememberInfiniteTransition 随组合存活：页面在返回栈里仍被组合、被对话框盖住、或处在离屏 pager 页时，它依旧请求帧。用生命周期或可见性显式启停，否则骨架屏会变成后台的持续功耗。测试里它还会让空闲判定不稳定，截图与断言期间应冻结时钟或直接关掉。",
      },
      {
        type: "list",
        items: [
          "在 LazyColumn 的 item 里创建 infiniteTransition 且不按可见性启停：离屏项照样占帧",
          "手势回调里每个事件都 launch 一个协程去改 Animatable：顺序错乱，快速拖动会回跳",
          "Transition 的子动画用不同 duration 又没有统一编排：结束时颜色到了、位移没到",
          "用 animateContentSize 包频繁变宽的文本：测量动画叠加，滚动时出现抖动",
          "测试里用 Thread.sleep 等动画结束：设备一慢就 flaky，应推进 mainClock 或等语义状态",
        ],
      },
      {
        type: "p",
        text: "测量要分层。单帧预算先算清楚：60Hz 是 16.6ms，120Hz 只有 8.3ms，动画期间每帧的重组、测量、绘制都要塞进这个预算。Perfetto 的 frame timeline 能看出是应用提交晚还是合成晚；composition tracing 能展开到具体 scope，确认动画值是不是被读在了组合里；JankStats 把线上坏帧与页面状态一起上报，验证实验室结论。测试层用 mainClock 推进动画，断言最终语义状态，而不是断言中间帧的像素。判断标准不是「动画看起来顺」，而是动画期间的重组次数与动画属性数量同阶，且 P90 帧时长没有越过预算。同一段动画要在低端机与高刷机上各测一次：高刷机的帧预算只有 8.3ms，低端机的 GPU 合成更慢，两个数字都达标才算稳。只在高刷旗舰上看，等于把问题留给大多数用户。装饰动画的状态通常不需要跨进程恢复，别为了它引入 SavedStateHandle。",
      },
    ],
    interview: [
      {
        q: "animate*AsState 和 Animatable 都能做动画，选型标准是什么？",
        level: "高频",
        a: "animate*AsState 适合「一个目标值驱动一个属性」的场景，它内部持有 Animatable，目标变化时自动从当前值重定向，调用方不需要协程。Animatable 适合需要手动控制的场景：snapTo、animateTo 串行编排、传入 initialVelocity，或者把动画状态放在组合之外。两者都支持中断，差别在控制权与生命周期归属。若动画需要被手势反复打断，优先 Animatable；若只是展开、选中状态变化，animate*AsState 更少样板。还要注意 animate*AsState 返回 State，读在组合里就会每帧重组。",
      },
      {
        q: "Transition 与 AnimatedVisibility 是什么关系？exit 为什么会被跳过？",
        level: "高频",
        a: "AnimatedVisibility 内部就是一个 Transition<Boolean>，visible 是目标状态，enter 与 exit 是这条时间线上的分支。它比裸 Transition 多做了一件事：在 exit 播完之前保留内容，播完才从组合移除。exit 被跳过通常不是动画本身的问题，而是父层提前把子树删了，或者 exit 传了 null，导致没有可播放的退出规格。另一种情况是 visible 的来源在同一帧被多次改写，组合看到的是最终值，中间那次 false 从未进入动画。排查时先确认内容在 exit 期间是否仍在组合里，再检查 visible 的写入时序。",
      },
      {
        q: "动画的可中断性来自什么？spring 与 tween 在速度继承上有什么差异？",
        level: "进阶",
        a: "可中断的本质是动画状态持有「当前值 + 当前速度」，新目标到来时以它们为初值重新求解，而不是重置到起点。spring 是物理模型，速度是状态的一部分，重定向时自然连续，所以拖拽后松手、再被新目标打断都不会突兀。tween 只按时间插值，默认不保留速度，重定向会从当前值以新曲线重新开始，视觉上可能出现速度突变。需要惯性时用 Animatable.animateTo(initialVelocity) 或 animateDecay，把速度显式传进去。选型时先问「这个动画会不会被用户中途打断」，会，就必须把速度纳入设计。",
      },
      {
        q: "手势和嵌套滚动冲突时，如何决定谁消费事件？",
        level: "进阶",
        a: "先明确所有权：一次手势从 down 开始就应该有一个明确的拥有者，awaitEachGesture 保证这个生命周期不被重组打断。拖动越界时是否交给父容器，取决于 nestedScroll 的连接方式：子节点在 preScroll 里先消费自己能消化的部分，把剩余距离交给父节点；在 postScroll 里则相反。pointerInput 里手动 consume 会直接掐断父容器，除非你确定不需要嵌套滚动。实践上优先用 draggable、scrollable 这些已经接好 nestedScroll 的 Modifier，只有自定义手势才下到 pointerInput。判定标准是快速甩动、反向拖动、拖到边界三种操作都不粘手。",
      },
      {
        q: "线上反馈「动画页面掉帧」，如何从指标定位到具体代码？",
        level: "系统",
        a: "先在 release 构建上用 Macrobenchmark 复刻进入、退出动画，拿 FrameTimingMetric 的 P50、P90 与 frameOverrunMs，确认掉帧发生在动画区间而不是启动或网络等待。再用 Perfetto 的 frame timeline 对齐应用与 GPU 的 deadline，区分是提交晚还是合成晚；如果是提交晚，开 composition tracing 看动画期间 recompose 的 scope 数量与耗时，scope 数随帧线性增长通常意味着动画值读在了组合里。接着用 Layout Inspector 的重组计数确认具体子树，把它改成 graphicsLayer、offset 的延迟读取，或把动画下沉到叶子。修完用同一脚本复测 P90 与丢帧率，并观察 JankStats 上线上坏帧是否同步下降。最后补一条宏基准门禁，防止有人把延迟读取改回组合期读取。",
      },
      {
        q: "无限动画在离屏或后台仍在运行，如何从架构上约束？",
        level: "系统",
        a: "无限动画应该被视为「有生命周期的资源」，而不是一个纯 UI 表达式。组合存在不等于用户可见：返回栈下层、Dialog 后面、Pager 离屏页都仍在组合里，infiniteTransition 会继续请求帧。做法是把可见性作为输入，用 Lifecycle.currentStateAsState 或列表的可见性判断来启停动画，必要时用 Animatable 在 enter、exit 时手动开始与取消。测试上不要在无限动画运行时依赖自动空闲，显式关闭 autoAdvance 或让动画在测试配置下停用。度量则看动画期间的帧提交是否与页面可见时间一致，离屏仍占帧是最容易被忽略的功耗问题。",
      },
    ],
    quiz: [
      {
        q: "animateFloatAsState 返回的 State 在组合中被读取时，动画运行期间会发生什么？",
        options: [
          "每帧触发一次重组",
          "只触发绘制，不触发重组",
          "只在动画结束时重组一次",
          "动画在后台线程改状态，不会失效",
        ],
        answer: 0,
        explanation:
          "返回值是 Animatable.asState()，读取发生在组合作用域就会在每帧值变化时标脏该作用域；把读取移到 graphicsLayer 或 offset 的 lambda 才能只失效布局或绘制。",
      },
      {
        q: "AnimatedVisibility 的 exit 动画最可能因为什么而完全不播放？",
        options: [
          "enter 与 exit 使用了不同的 animationSpec",
          "visible 变 false 的同一帧父层把内容移出了组合",
          "没有设置 label 参数",
          "内容里使用了 Modifier.alpha",
        ],
        answer: 1,
        explanation:
          "exit 依赖内容在组合中继续存在以推进 Transition；父层提前移除子树，或 exit 为 null，都会让退出阶段没有机会执行。",
      },
      {
        q: "下列哪种写法能把动画的每帧成本限制在绘制阶段？",
        options: [
          "Modifier.scale(animatedScale)",
          "Modifier.offset(animatedDp)",
          "Modifier.graphicsLayer { scaleX = animatedScale; scaleY = animatedScale }",
          "在 composable 顶部读取 animatedScale 再传给子组件",
        ],
        answer: 2,
        explanation:
          "graphicsLayer 的 lambda 在绘制阶段执行，读取被登记到绘制作用域，只失效绘制；scale 与 offset(dp) 在组合期求值，会触发重组。",
      },
    ],
  },

  {
    id: "compose-testing",
    domainId: "jetpack",
    module: "质量与适配",
    title: "Compose 测试：语义树、时钟与可重复的断言",
    subtitle: "测试的难点不是写断言，而是让「什么时候算稳定」变成可判定的。",
    minutes: 41,
    difficulty: 3,
    tags: ["compose-test", "semantics", "test-clock", "idling-resource", "screenshot-test"],
    keyPoints: [
      "Compose 测试查询的是语义树而不是 View 树；testTag 只服务测试，contentDescription 才是无障碍契约。",
      "createComposeRule 与 createAndroidComposeRule 的差别在宿主 Activity：需要权限、Intent、Hilt 时用后者。",
      "空闲判定由待重组、待测量布局、待绘制与所有 IdlingResource 共同决定；动画与真实异步是两大破坏者。",
      "mainClock 控制帧时钟；autoAdvance 关闭后必须显式推进，并且要分清帧时钟与协程 delay 不是同一个时间源。",
      "截图测试守住布局回归，Hilt 与 ViewModel 测试负责隔离依赖与状态迁移，三者不能互相替代。",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 测试跑在同一套运行期上：组合、SlotTable、Recomposer、帧时钟都在。所谓「测试稳定」，本质是让「现在可以断言了」成为一个可判定的状态，而不是靠睡一会儿。框架提供的三样东西——语义树、空闲判定、可控时钟——分别解决「查什么」「等到什么时候」「时间怎么走」。理解它们的边界，比记住一堆 Matcher 更重要。测试要回答的是「用户能看到什么、操作后发生什么」，而不是「哪个函数被调用」。因此 Compose 测试天然偏向行为断言：给定状态，语义树应该长什么样；执行动作，应该发出什么事件。把实现细节写进断言，重构就会变成改测试，最终团队会为了绿而绿。",
      },
      {
        type: "h",
        text: "语义树是唯一的查询面",
      },
      {
        type: "p",
        text: "Compose 测试不查 View 树，查的是 semantics 树。每个节点带 text、contentDescription、role、stateDescription、onClick 等属性，测试 Matcher 与 TalkBack 消费的是同一套数据。默认使用合并树：clickable 的父节点会把子节点的文本合并成一个可聚焦单元，所以 onNodeWithText 往往能在父节点上命中；要查被合并前的子节点，必须显式 useUnmergedTree = true。testTag 只服务测试，不会进入无障碍播报；contentDescription 是产品契约，两者不要混用。给关键控件加稳定 tag，给图标按钮加有意义的描述，测试才能既稳又真实。语义树还能用 printToLog 打印出来，排查「为什么查不到」时先看真实结构，比猜合并规则快。onAllNodes 适合断言数量或做过滤，但不要用下标取「第几个」来绕开不稳定的顺序。对动态内容，等待节点出现要用语义条件，而不是等某个内部标志。还要注意 testTag 在生产里是否被保留：R8 不会删除字符串，但设计系统如果把 tag 当 API 暴露，就会变成隐式契约。",
      },
      {
        type: "code",
        title: "按语义查询、按用户行为操作",
        language: "kotlin",
        code: `@get:Rule
val composeRule = createComposeRule()

@Test
fun submitForm_showsWelcome() {
    composeRule.setContent {
        AppTheme { LoginScreen(onSubmit = {}) }
    }

    composeRule.onNodeWithTag("email").performTextInput("dev@example.com")
    composeRule.onNodeWithTag("submit").performClick()

    // 结果断言用用户可见文本，不用内部状态
    composeRule.onNodeWithText("欢迎回来").assertIsDisplayed()
}`,
      },
      {
        type: "table",
        headers: ["API", "用途", "常见陷阱"],
        rows: [
          ["createComposeRule", "最小宿主，快速验证渲染与语义", "拿不到 Activity，权限与 Intent 场景不够用"],
          ["createAndroidComposeRule", "启动真实 Activity，接 Hilt 与 ActivityResult", "启动更慢，生命周期更复杂"],
          ["onNodeWithTag", "稳定定位交互入口", "tag 字符串散落，改名后测试静默失效"],
          ["useUnmergedTree", "查询被合并的子节点", "默认树里查不到就误判节点不存在"],
          ["waitUntil", "等待业务状态出现", "没有超时说明或条件写错，只留下超时"],
          ["registerIdlingResource", "等待网络、数据库等外部异步", "忘记 unregister，后续用例全部超时"],
        ],
      },
      {
        type: "h",
        text: "空闲、时钟与异步",
      },
      {
        type: "p",
        text: "waitForIdle 的判定由几部分组成：Recomposer 没有待处理的重组、没有待执行的测量与布局、没有待提交的绘制，并且注册的 IdlingResource 都空闲。它不认识网络、数据库、SharedFlow 的挂起，也不认识你用 Thread.sleep 等的那个未来。外部异步要么用 IdlingResource 包起来，要么把可观察的业务状态作为等待条件。动画是另一个破坏者：自动推进时钟会一直追帧，无限动画尤其容易让空闲判定永远不成立；这时要关掉 autoAdvance，手动推进到目标时间再断言。IdlingResource 的正确用法是「计数 + 状态」：任务开始计数加一，结束减一，isIdleNow 返回计数为零，并在状态变化时通知回调；忘记 unregister 会让后续所有测试超时。Espresso 的 onIdle 只保证 UI 线程与 Espresso 队列空闲，不等你的后台线程。Compose 的 recomposer 空闲也不等于数据加载完成。最稳的模型是「让可断言的状态成为唯一的等待条件」，IdlingResource 只用于无法暴露状态的第三方 SDK。",
      },
      {
        type: "code",
        title: "冻结时钟，显式推进，再断言",
        language: "kotlin",
        code: `@Test
fun splash_advancesToHome() {
    composeRule.mainClock.autoAdvance = false
    composeRule.setContent { App() }

    // 只推进帧时钟；若启动延迟来自协程 delay，要配合测试调度器
    composeRule.mainClock.advanceTimeBy(1_500)
    composeRule.onNodeWithTag("home").assertIsDisplayed()
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用 sleep 换稳定",
        text: "Thread.sleep 只保证「过了多久」，不保证「状态到了」。设备慢、CI 负载高、动画帧率不同，都会让同一段 sleep 在不同机器上有不同结果。正确的等待条件是语义状态：节点出现、文本变化、按钮可点击。waitUntil 也要有明确超时与失败信息，否则超时只会留下一句无用的断言失败。",
      },
      {
        type: "h",
        text: "Hilt 与 ViewModel：把依赖变成可控输入",
      },
      {
        type: "p",
        text: "UI 测试要隔离网络与数据库，Hilt 的价值在于替换绑定而不是替换构造函数。测试跑在 HiltTestApplication 上，用自定义 Runner 指定 application，再用 @BindValue 把真实仓库换成 Fake，或者用 @UninstallModules 拆掉生产模块。Compose 侧用 createAndroidComposeRule<HiltTestActivity>()，Activity 必须标注 @AndroidEntryPoint 并在 test manifest 里声明。ViewModel 单测则更轻：用 StandardTestDispatcher 接管 Main，runTest 推进虚拟时间，StateFlow 用 Turbine 逐个断言，避免只断言最终值而漏掉中间状态。Hilt 规则有顺序：HiltAndroidRule 要先于 Activity 规则执行，测试组件才能在 Activity 启动前就绪；@BindValue 字段必须可被生成的模块捕获，Kotlin 里通常加 @JvmField。测试宿主 Activity 要放在 androidTest 的 manifest 里，否则 createAndroidComposeRule 启动时会找不到。ViewModel 测试不要用 UnconfinedTestDispatcher 掩盖调度问题，StandardTestDispatcher 加 advanceUntilIdle 才能暴露真实时序；Flow 的 conflate 与 StateFlow 的相等去重也要在断言里体现。测试数据要覆盖失败分支，而不只是 happy path。",
      },
      {
        type: "code",
        title: "Hilt 替换绑定，Compose 只断言语义",
        language: "kotlin",
        code: `@HiltAndroidTest
class LoginScreenTest {
    @get:Rule(order = 0)
    val hiltRule = HiltAndroidRule(this)

    @get:Rule(order = 1)
    val composeRule = createAndroidComposeRule<HiltTestActivity>()

    @BindValue
    @JvmField
    val repository: UserRepository = FakeUserRepository()

    @Before
    fun setUp() {
        hiltRule.inject()
    }

    @Test
    fun cachedUser_isRenderedWithoutNetwork() {
        composeRule.setContent { LoginRoute() }
        composeRule.onNodeWithText("Liang").assertIsDisplayed()
    }
}`,
      },
      {
        type: "code",
        title: "ViewModel 测试：Main 调度器与虚拟时间",
        language: "kotlin",
        code: `class LoginViewModelTest {
    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() = Dispatchers.setMain(dispatcher)

    @After
    fun tearDown() = Dispatchers.resetMain()

    @Test
    fun invalidEmail_emitsError() = runTest(dispatcher) {
        val viewModel = LoginViewModel(FakeUserRepository())
        viewModel.onEmailChange("not-an-email")
        viewModel.submit()
        advanceUntilIdle()

        assertEquals(LoginStatus.Error, viewModel.state.value.status)
    }
}`,
      },
      {
        type: "p",
        text: "截图测试解决的是「布局与视觉回归」，不是「功能正确」。Paparazzi 跑在 JVM 的 layoutlib 上，快、无需设备，但字体渲染与真实设备不完全一致；Roborazzi 走 Robolectric，覆盖更多运行期；AGP 的 Compose Preview Screenshot Testing 直接把 @Preview 变成测试用例。三者都要求固定设备配置、字号、语言、主题与动画状态，否则金图会因环境漂移而红。金图要进版本库并在 PR 里 review 差异，只对结构性变化更新；文案与业务断言仍交给语义测试。Paparazzi 的 DeviceConfig 要显式指定屏幕尺寸、密度与字体缩放，默认配置在不同机器上可能不同；Roborazzi 要固定 Robolectric 的 qualifiers；Preview Screenshot Testing 则要把 @Preview 的 device 与 fontScale 写清楚。金图差异要能定位到具体区域，而不是只给一个百分比；对阴影、抗锯齿这类渲染差异设置合理阈值，否则团队会被噪声逼到关闭测试。截图测试最适合设计系统与关键页面，不适合每个小组件都铺一遍。对 Compose，Paparazzi 要把内容包在真实主题与固定 Locale 里，否则字体会回退到默认字体，金图与真机差异更大；截图前还要把动画与无限动画停掉，避免同一用例两次运行截到不同帧。",
      },
      {
        type: "list",
        items: [
          "用固定 sleep 等网络返回：CI 一慢就红，本地却永远过",
          "断言写在 useUnmergedTree 的父节点上：节点根本不存在，误判为功能坏了",
          "测试里跑无限动画还依赖自动空闲：waitForIdle 超时，或被框架策略悄悄跳过",
          "Hilt 测试忘记自定义 Runner：跑的是生产 Application，绑定没替换",
          "ViewModel 测试没重置 Main dispatcher：污染后续用例，出现随机失败",
        ],
      },
      {
        type: "p",
        text: "把测试分层：ViewModel 与 reducer 用纯 JVM 测试，覆盖状态迁移与错误分支；Compose UI 测试只验证「给定状态渲染什么、交互发出什么事件」；截图测试守住布局；少量端到端测试跑关键路径。CI 上按成本分层执行，单元测试每次提交都跑，仪器测试按需或夜间跑，截图测试在 PR 上跑并输出 diff。度量上关注 flaky rate 与执行时长，而不是用例数量：一个经常被忽略的失败会训练团队习惯性重跑，最终让整套测试失去信号。对 Compose 测试，最值得监控的是 waitUntil 超时率与 IdlingResource 注册泄漏。CI 上还要固定设备型号与系统版本，仪器测试按模块分片，失败重试只用于确认 flaky 而不是掩盖。测试数量不是目标，能稳定复现线上回归的用例才有价值；每加一个用例，都要问它失败时能否指向一个具体的产品风险。对 Compose，优先补语义断言与关键交互，少写依赖像素与时间的测试。本地不必跑全量仪器测试，按 PR 影响面选模块，夜间跑全量，才能同时保证反馈速度与覆盖。",
      },
    ],
    interview: [
      {
        q: "createComposeRule 与 createAndroidComposeRule 该怎么选？",
        level: "高频",
        a: "createComposeRule 提供一个最小的宿主，只关心 Compose 内容，启动快，适合纯 UI 与语义测试；createAndroidComposeRule 会真正启动指定 Activity，能拿到 Activity、处理 Intent、权限、ActivityResult，也是 Hilt 测试的入口。选择标准是测试是否需要 Activity 的真实行为：需要就后者，不需要就前者。createEmptyComposeRule 则用于已有自定义宿主或只想接管时钟的场景。不要为了「统一」全部用 Android 规则，启动成本与不稳定性都会上升。",
      },
      {
        q: "默认的合并语义树有什么影响？testTag 与 contentDescription 分别承担什么职责？",
        level: "高频",
        a: "默认的合并树把 clickable 父节点与子节点文本合成一个语义节点，这更接近 TalkBack 看到的结构，所以 onNodeWithText 常常在父节点命中。useUnmergedTree = true 才暴露被合并的子节点，适合断言图标、子标题这类不独立聚焦的内容。testTag 只给测试用，不参与无障碍；contentDescription 会被读屏播报，是产品语义的一部分。把两者混用会导致「测试过了但读屏读不出来」，或者为了测试给生产 UI 加无意义的描述。稳定做法是：交互入口用常量 tag，可访问名称用真实文案或 contentDescription，两者各自断言。",
      },
      {
        q: "waitForIdle 到底在等什么？为什么 Compose 测试仍然会 flaky？",
        level: "进阶",
        a: "waitForIdle 等的是 Compose 内部待办清空加 IdlingResource 空闲，它不知道你的网络请求、数据库事务或 SharedFlow 收集。外部异步要用 IdlingResource 显式建模，或者把「可断言的状态」暴露成语义节点，用 waitUntil 等它出现。动画与无限动画会让自动推进一直有帧任务，应该关掉 autoAdvance 手动推进。最常见的 flaky 来源是固定 sleep 和依赖执行顺序的测试数据，前者换成条件等待，后者让每个用例自建设备状态。CI 上还要限制并行度与设备负载，否则时钟推进与真实异步的竞争会更明显。",
      },
      {
        q: "mainClock 与协程的 delay 是什么关系？测试里应该怎么推进时间？",
        level: "进阶",
        a: "mainClock 推进的是 Compose 的帧时钟，animate*、Transition、withFrameNanos 这类按帧调度的逻辑会跟着走；协程里的 delay 走的是调度器的时间，两者不是同一个来源。autoAdvance = false 后，重组、布局、绘制都不会自动发生，必须 advanceTimeBy 或 advanceTimeByFrame 显式推进，再 runOnIdle 做断言。测试动画时最好断言最终语义状态，而不是中间帧的像素；如果业务逻辑依赖 delay，用测试调度器或把时间抽象成注入的 Clock。搞混这两个时钟，会出现「明明推进了时间，协程还没跑」的假失败。",
      },
      {
        q: "如何组织 Hilt、ViewModel 与 Compose UI 三层测试，避免仪器测试变成大杂烩？",
        level: "系统",
        a: "把测试金字塔落到 Compose：ViewModel 与 UseCase 用纯 JVM 测试，MainDispatcherRule 统一替换 Main，runTest 控制虚拟时间，Turbine 校验 Flow 的每个发射；Repository 用 Fake 而不是 mock 框架，避免验证实现细节。UI 层用 Hilt 替换绑定，@BindValue 注入 Fake，createAndroidComposeRule 启动带 @AndroidEntryPoint 的宿主，只断言语义与事件。这样 UI 测试不需要真实网络，失败能定位到渲染或交互，而不是数据源。最后用少量端到端测试覆盖跨模块契约，避免所有问题都堆在仪器测试里。",
      },
      {
        q: "截图测试的边界在哪里？Paparazzi、Roborazzi 与设备端截图如何取舍？",
        level: "系统",
        a: "先明确截图测试的边界：它能发现布局、间距、颜色、字体缩放导致的视觉回归，不能证明交互正确或数据正确。选型上，Paparazzi 快、适合 PR 门禁，但 layoutlib 与真机存在字体与阴影差异；Roborazzi 走 Robolectric，覆盖更接近运行期；设备端截图最真实但最慢、最不稳定。无论哪种，都要固定设备尺寸、密度、语言、主题、字体缩放与动画状态，并把金图纳入版本控制、在 PR 中 review diff。更新金图必须有人确认是预期变化，否则截图测试会退化成「点一下全部通过」。度量上关注 diff 误报率与评审耗时，而不是截图数量。",
      },
    ],
    quiz: [
      {
        q: "在默认（合并）语义树中，一个 clickable 的 Row 包含三个 Text，onNodeWithText 最可能命中谁？",
        options: ["三个 Text 各自", "根节点", "合并后的 Row 节点", "什么都命中不了"],
        answer: 2,
        explanation:
          "clickable 会合并子节点语义，文本被收集到 Row 的语义节点；要分别查子 Text 需 useUnmergedTree = true。",
      },
      {
        q: "设置 mainClock.autoAdvance = false 后，下列哪项是必须的？",
        options: [
          "测试会自动变快，无需其他操作",
          "必须关闭 IdlingResource",
          "所有动画都会立即结束",
          "显式调用 advanceTimeBy 或 advanceTimeByFrame 推进时钟",
        ],
        answer: 3,
        explanation:
          "关闭自动推进后，帧与重组不会自行发生，必须手动推进时钟再断言；否则界面停留在初始帧。",
      },
      {
        q: "Hilt 仪器测试中，自定义 AndroidJUnitRunner 的主要作用是？",
        options: [
          "把测试 Application 替换为 HiltTestApplication",
          "生成 Hilt 组件代码",
          "自动注册 IdlingResource",
          "让 Compose 测试支持截图",
        ],
        answer: 0,
        explanation:
          "Runner 通过 newApplication 返回 HiltTestApplication，测试才能用 Hilt 规则注入与替换绑定；组件代码由注解处理器生成。",
      },
    ],
  },

  {
    id: "compose-accessibility",
    domainId: "jetpack",
    module: "质量与适配",
    title: "无障碍语义：TalkBack 看到的另一棵树",
    subtitle: "semantics 不是给测试加的标签，而是无障碍服务消费的公开接口。",
    minutes: 37,
    difficulty: 2,
    tags: ["semantics", "talkback", "content-description", "traversal-order", "accessibility-testing"],
    keyPoints: [
      "semantics 是与布局树并行的第二棵树，TalkBack、Switch Access 与自动化测试都消费它。",
      "mergeDescendants 把子节点合并成一个可聚焦单元；clearAndSetSemantics 是清空并替换，而不是叠加。",
      "有可见文本时不要再写 contentDescription；图标按钮才需要，装饰性图片显式传 null。",
      "遍历顺序默认跟随布局几何；traversalIndex 只能修正组内顺序，不能掩盖混乱的布局层级。",
      "无障碍要两条腿验证：ATF 与 AccessibilityChecks 抓规则问题，TalkBack 手测抓语义、顺序与任务完成度。",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 画出来的是像素，暴露给系统的却是另一棵树：semantics 树。TalkBack、Switch Access、语音控制、UI 自动化都通过它理解界面。布局树回答「东西画在哪」，语义树回答「这是什么、能不能点、现在什么状态、按什么顺序读」。很多「无障碍不好」的问题不是没加 contentDescription，而是语义树的结构与视觉结构对不上。语义树还是测试的查询面：同一个 contentDescription，TalkBack 用来朗读，Compose 测试用来定位，二者不一致时，测试通过也可能意味着读屏体验是坏的。",
      },
      {
        type: "h",
        text: "语义树：UI 的第二套 API",
      },
      {
        type: "p",
        text: "每个 composable 都可以通过 Modifier.semantics 追加属性与动作，框架把它们汇总成节点，再桥接成 AccessibilityNodeInfo。属性包括 text、contentDescription、role、stateDescription、progressBarRangeInfo、heading、paneTitle、liveRegion；动作包括 onClick、onLongClick、setProgress、customActions。默认情况下父节点不合并子节点，读屏会逐个聚焦；clickable、toggleable、selectable 这类 Modifier 会自动开启合并，把一行内容变成一个焦点。合并不是视觉分组，而是焦点粒度：合并错了，用户要么一次听到一长串，要么要在十几个碎片间滑动。语义属性有优先级：contentDescription 通常覆盖可见文本成为朗读名称，stateDescription 追加在名称与角色之后，role 决定读屏是否说「按钮」「开关」。这些不是 UI 文案，不能靠字符串拼接临时凑；设计系统应该提供带语义的组件，让业务代码只传业务含义。",
      },
      {
        type: "code",
        title: "一行邮件：一个焦点，装饰性图片不参与朗读",
        language: "kotlin",
        code: `@Composable
fun MailRow(mail: Mail, onClick: () -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick) // clickable 自带合并，整行一个焦点
            .padding(16.dp)
    ) {
        Image(
            painter = painterResource(R.drawable.avatar),
            contentDescription = null, // 装饰性图片，避免重复朗读
            modifier = Modifier.size(40.dp).clip(CircleShape),
        )
        Column {
            Text(mail.sender, style = MaterialTheme.typography.titleMedium)
            Text(mail.subject, maxLines = 1)
            Text(mail.timeLabel, style = MaterialTheme.typography.labelSmall)
        }
    }
}`,
      },
      {
        type: "table",
        headers: ["语义属性", "作用", "常见误用"],
        rows: [
          ["contentDescription", "给无可读文本的控件提供名称", "有可见文本仍重复设置，朗读两遍或文案不一致"],
          ["role", "声明 Button、Switch、Tab 等类型", "用 clickable 冒充开关，状态读不出来"],
          ["stateDescription", "播报选中、开关、进度等状态", "只改颜色不播报，用户不知道当前状态"],
          ["onClick label", "给自定义动作一个可读标签", "标签写成实现细节，例如「执行 handleTap」"],
          ["heading", "支持按标题快速导航", "所有文本都标 heading，导航被噪音淹没"],
          ["traversalIndex", "在同组内修正朗读顺序", "用来掩盖布局问题，视觉与朗读顺序分叉"],
          ["liveRegion", "动态内容变化时主动播报", "用在每秒更新的倒计时，读屏被刷屏"],
        ],
      },
      {
        type: "p",
        text: "状态变化要能被听见，而不是只被看见。开关用 toggleable 会自带选中状态；自定义控件用 stateDescription 播报「已开启」「3 星」；表单错误用 error 语义，让读屏在焦点进入时读出原因，而不是只把边框变红。动态区域用 liveRegion：Snackbar、上传进度、倒计时这类内容变化需要主动播报，但 Polite 只在一段话结束后插入，Assertive 会打断当前朗读，后者只留给真正的紧急错误。列表插入新项时，不要每项都设 liveRegion，否则一次刷新会连播十几条；用一条汇总播报，或让用户主动进入列表后再读，更合适。",
      },
      {
        type: "h",
        text: "merge 与 clearAndSet：控制焦点粒度",
      },
      {
        type: "p",
        text: "mergeDescendants = true 的语义是「把我的属性与子节点的文本合并成一个节点」，适合一行邮件、一个设置项、一张卡片。它不会让子节点消失，只是让读屏默认聚焦到合并后的父节点；子节点若自己可点击，仍可能成为独立焦点，于是出现「行点击」和「图标点击」两个动作竞争。clearAndSetSemantics 则是清空后代语义再写入新的，适合 Canvas 画出来的自定义控件：视觉上有五个星星，语义上应该是一个可调节的评分条，而不是五个无意义的图形。两者的选择标准是「用户心里的一个控件是什么」，不是「代码里几个 composable」。一个实用判断：如果用户会用「这一个」来指代它，就该合并；如果用户会说「里面的那个按钮」，就该拆开。合并后仍要保证整块有可读名称与明确动作，否则读屏会读出一长串文本却不知道能做什么。对列表项，合并通常是对的；对工具栏，合并会把多个独立动作吞掉，应该保持分离并给每个动作标签。",
      },
      {
        type: "code",
        title: "自绘评分：清空图形语义，暴露一个可调节控件",
        language: "kotlin",
        code: `@Composable
fun RatingBar(rating: Int, onRatingChange: (Int) -> Unit) {
    Row(
        Modifier.clearAndSetSemantics {
            contentDescription = "评分"
            stateDescription = rating.toString() + " 星，共 5 星"
            progressBarRangeInfo = ProgressBarRangeInfo(rating.toFloat(), 0f..5f)
            setProgress { target ->
                onRatingChange(target.roundToInt().coerceIn(0, 5))
                true
            }
        }
    ) {
        repeat(5) { index -> Star(filled = index < rating) }
    }
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "contentDescription 不是注释",
        text: "有可见文本的按钮再写 contentDescription，读屏可能重复朗读，或者读出的文案与屏幕上的不一致；图标按钮才需要它，而且应该描述动作结果而不是图形本身，例如「删除邮件」而不是「垃圾桶图标」。装饰性图片传 null，让语义树保持干净。描述要随语言本地化，不要把中文硬编码进设计系统组件。",
      },
      {
        type: "h",
        text: "遍历顺序与焦点",
      },
      {
        type: "p",
        text: "读屏的遍历顺序默认跟随几何位置：在 LTR 下从左到右、从上到下，按布局边界排序。绝对定位、重叠、浮动按钮会打破这个直觉，于是需要 isTraversalGroup 划定一个组，再用 traversalIndex 在组内排序。但 traversalIndex 是修正手段，不是布局设计手段：如果视觉顺序本身就混乱，调 index 只会让读屏顺序与视觉顺序分叉，用户更困惑。键盘与 Switch Access 走的是 focus 系统，focusRequester、focusGroup、focusProperties 决定 Tab 与方向键的落点；可点击但不可聚焦的自定义控件，对键盘用户等于不存在。TalkBack 的焦点与键盘焦点不是同一个：读屏有 accessibility focus，键盘有 input focus，两者可以落在不同节点。自定义控件要同时处理 focusable 与 onClick，必要时用 focusRequester 在页面进入时把焦点送到标题，而不是让用户从导航栏开始 Tab。遍历组也会影响按标题导航与按控件导航的结果，改完顺序要用真实读屏复核。",
      },
      {
        type: "code",
        title: "浮动关闭按钮：用组与索引修正朗读起点",
        language: "kotlin",
        code: `Box(Modifier.semantics { isTraversalGroup = true }) {
    Content()
    CloseButton(
        Modifier
            .align(Alignment.TopEnd)
            .semantics { traversalIndex = -1f }, // 先读关闭，再读正文
    )
}`,
      },
      {
        type: "p",
        text: "验证要两条腿走路。自动检查用 AccessibilityChecks 或 ATF，它能抓触摸目标小于 48dp、文本对比度不足、可点击节点没有可读文本、重复点击边界等问题；但它的规则是通用的，Compose 自绘控件容易误报，也会漏掉「顺序不对」「状态不播报」这类语义问题。因此必须配合 TalkBack 手测：打开读屏，按真实任务走一遍，记录焦点顺序、每个焦点的播报、操作后的状态变化，以及是否能把焦点移出去。键盘与 Switch Access 也要各走一遍，它们暴露的是 focus 系统的问题，和读屏不是同一套。ATF 的报告要逐条看规则与节点，不要只看通过率；Compose 的合并节点常常让「可点击但无名称」的检查落在父节点上，误报与漏报都可能出现。手测脚本要写成任务，而不是控件清单：从打开页面到完成操作，记录每一步听到什么、需要几次滑动、能否撤销。",
      },
      {
        type: "list",
        items: [
          "给有可见文字的按钮再加 contentDescription：读屏重复或文案不一致",
          "整张卡片用 clickable 合并，里面又放 IconButton：两个点击动作抢焦点",
          "Canvas 自绘图表没有任何语义：读屏只看到一个空白区域",
          "用 traversalIndex 硬调顺序，却不改布局：视觉与朗读顺序分叉",
          "固定高度容器配大字号：字体缩放后文字被裁掉，读屏还在读被裁的内容",
        ],
      },
      {
        type: "p",
        text: "度量上，自动检查适合做门禁：把 AccessibilityChecks 接到关键页面的 Espresso 流程里，规则失败就红；但要有白名单与人工复核，否则团队会整体关掉它。手测适合做版本验收：每次大改版按同一份脚本走读屏、键盘、Switch Access，记录焦点数与顺序变化。线上则看无障碍相关反馈与崩溃，尤其是自定义 View 与 Compose 混排页面。真正的完成标准不是「检查全绿」，而是「不看屏幕也能完成核心任务」：登录、搜索、下单、取消，这四条路径能走通，语义树才算合格。另一个常被忽略的指标是焦点数量：一个页面从十几个焦点降到五六个，往往比多写几句描述更能提升体验。焦点越多，用户越容易迷路；合并、隐藏装饰、把重复信息收进摘要，都是减法。把这项指标纳入设计评审，语义树才不会在迭代中重新长乱。",
      },
    ],
    interview: [
      {
        q: "Compose 的 semantics 是什么？它和布局树是什么关系？",
        level: "高频",
        a: "semantics 是 Compose 在布局之外维护的第二棵树，节点由 Modifier.semantics 与内置组件共同生成，最终桥接成 AccessibilityNodeInfo 给 TalkBack 等服务和测试框架消费。布局树决定位置、尺寸与绘制，语义树决定角色、名称、状态、动作与顺序，两者不是一一对应：一个视觉卡片可能是一个语义节点，也可能被拆成标题、正文、按钮三个焦点。理解这一点，才能判断该合并还是该拆分。调试时用 Layout Inspector 的语义层或测试的 printToLog 看真实结构，而不是凭代码猜。",
      },
      {
        q: "contentDescription 应该在什么时候使用？有可见文本时为什么通常不写？",
        level: "高频",
        a: "只有在控件没有可读文本时才需要，例如纯图标按钮、自绘图形、图片链接。有可见文本时，文本本身已经进入语义树，再写 contentDescription 可能造成重复朗读或标签与视觉不一致。描述应该表达动作或结果，而不是图形外观，例如「删除」而不是「垃圾桶」；装饰性图片传 null。描述还要本地化，并且不要依赖颜色或形状来传达唯一信息。判断标准是：把屏幕关掉，用户听到这句话能否知道按下去会发生什么。",
      },
      {
        q: "mergeDescendants 与 clearAndSetSemantics 分别解决什么问题？粒度怎么定？",
        level: "进阶",
        a: "mergeDescendants 把父节点与子节点的语义合成一个焦点，适合「用户认知上是一个整体」的条目，例如一行邮件或一个设置项；它减少滑动次数，也让整行的点击区域与朗读一致。clearAndSetSemantics 则是替换：清空后代语义，再写入一套新的，适合自绘控件，避免读屏读到一堆无意义的图形节点。风险在粒度：合并过度会把行内独立按钮吞掉，拆分过度会让用户滑很多次才读完一条信息。选择时先画出用户心里的控件边界，再决定合并到哪一层。",
      },
      {
        q: "读屏的遍历顺序由什么决定？traversalIndex 能修到什么程度？",
        level: "进阶",
        a: "默认顺序由几何位置决定，按布局边界从上到下、从左到右排序，这符合大多数线性布局。绝对定位、重叠、浮动操作按钮会让几何顺序与视觉意图不一致，这时用 isTraversalGroup 划组、traversalIndex 在组内排序。traversalIndex 只影响同一组内的排序，不能修复跨组的层级错误；如果布局本身混乱，调 index 只会制造两套顺序。键盘焦点是另一套系统，focusRequester、focusGroup 与 focusProperties 决定 Tab 和方向键，必须单独验证。最终以真实 TalkBack 的朗读顺序为准，不能只看代码。",
      },
      {
        q: "如何把无障碍从上线前补丁变成研发流程的一部分？",
        level: "系统",
        a: "把无障碍当成验收项而不是补丁：设计阶段定义每个控件的角色、名称、状态与顺序，开发用语义 API 落地，测试用 ATF 做规则门禁、用 TalkBack 脚本做任务验收。CI 里跑自动检查并保留白名单，PR 模板要求说明无障碍影响；大改版做一次键盘、读屏、Switch Access 三通道回归。线上收集无障碍反馈，重点关注自绘控件与 Compose、View 混排页面。度量可以看核心任务在不看屏幕时的完成率、焦点数量与误报率，而不是只看检查通过数。",
      },
      {
        q: "自绘图表或复杂控件应该如何设计语义？",
        level: "系统",
        a: "先问用户需要从图表得到什么结论，再把结论变成语义，而不是把每个像素都描述出来。折线图通常需要一个概括性描述（趋势、峰值、异常点），加上可探索的摘要或数据表入口；如果每个数据点都独立聚焦，读屏用户会被淹没。用 clearAndSetSemantics 替换掉无意义的图形节点，提供 contentDescription、stateDescription 与 customActions，例如「查看数据表」。交互式图表还要保证键盘可达，并让状态变化通过 liveRegion 或主动播报传达。最后用真实读屏用户或至少闭眼任务测试验证信息是否足够。",
      },
    ],
    quiz: [
      {
        q: "对一个包含三行文本的 clickable 卡片，默认语义树会如何呈现？",
        options: ["三个独立焦点，逐个朗读", "只朗读第一行", "合并为一个焦点，朗读三行文本", "完全不朗读"],
        answer: 2,
        explanation:
          "clickable 会合并后代语义，三行文本被收集到同一个可聚焦节点，读屏一次读完；需要拆分时不应在父层合并。",
      },
      {
        q: "按钮已有可见文字「提交」，再设置 contentDescription =「提交订单按钮」，最可能的结果是？",
        options: [
          "读屏更清楚，推荐这样做",
          "会让按钮无法点击",
          "自动翻译成英文",
          "可能重复朗读或与可见文案不一致",
        ],
        answer: 3,
        explanation:
          "可见文本已经进入语义树，额外描述可能被重复播报，或让朗读内容与屏幕文案不一致；图标按钮才需要补充描述。",
      },
      {
        q: "clearAndSetSemantics 与 semantics(mergeDescendants = true) 的关键区别是？",
        options: [
          "前者清空后代语义并替换，后者合并后代语义",
          "前者只影响测试，后者影响读屏",
          "两者完全等价",
          "前者只能用于 Text",
        ],
        answer: 0,
        explanation:
          "clearAndSetSemantics 会清除后代已有语义再写入新的，适合自绘控件；mergeDescendants 只是把后代语义合并到父节点。",
      },
    ],
  },

  {
    id: "compose-adaptive",
    domainId: "jetpack",
    module: "质量与适配",
    title: "自适应布局：断点、窗格与折叠姿态",
    subtitle: "适配不是把布局放大，而是让信息架构随可用空间与姿态改变。",
    minutes: 45,
    difficulty: 3,
    tags: ["window-size-class", "list-detail", "adaptive-navigation", "foldable", "compose-multiplatform"],
    keyPoints: [
      "WindowSizeClass 是窗口断点而非设备分类：compact、medium、expanded 由可用宽高决定，多窗口与折叠都会改变它。",
      "断点在 Activity 或根层算一次并向下传，不要在每个叶子里读 LocalConfiguration 或滥用 BoxWithConstraints。",
      "List-Detail 的关键是选择状态属于谁：宽屏双栏、窄屏单栏，选中项要能跨配置变化存活。",
      "导航形态随断点切换，但 NavController 与回退栈只能有一份，不能每个布局各建一套。",
      "折叠屏看姿态与遮挡，CMP 要自己接平台窗口尺寸；验证靠断点矩阵与伪造 FoldingFeature 的测试工具。",
    ],
    sections: [
      {
        type: "p",
        text: "自适应不是把同一张布局放大。窗口变宽时，信息架构应该变：单栏变双栏、底部导航变侧边栏、列表与详情从「压栈」变成「并置」。Compose 提供了断点、窗格脚手架、折叠姿态三类原语，但它们只描述可用空间，不替你做产品决策。真正的难点是状态放在哪里、返回行为如何随窗格变化、以及配置变化后哪些东西必须活下来。一个反例是把手机布局整体放大：文字变大、留白变多，但信息层级没变，平板用户仍然要在一个巨大的单栏里滚动。适配的产出应该是「同一任务在不同窗口下的最优路径」，而不是「同一路径的不同尺寸」。",
      },
      {
        type: "h",
        text: "WindowSizeClass：把「多大」变成可判定的枚举",
      },
      {
        type: "p",
        text: "Material 3 的断点以可用宽高为准：宽度小于 600dp 是 compact，600 到 839dp 是 medium，840dp 及以上是 expanded；高度小于 480dp 是 compact，480 到 899dp 是 medium，900dp 及以上是 expanded。它描述的是窗口而不是设备，所以分屏、自由窗口、折叠姿态变化都会改变分类。获取方式有两种：calculateWindowSizeClass(activity) 直接读 Activity 的窗口指标，currentWindowAdaptiveInfo() 从 Compose 环境拿 WindowAdaptiveInfo，后者还带 WindowPosture，适合在组合里消费。无论哪种，都应该在根层算一次再往下传，而不是每个叶子里各算一遍。断点计算依赖窗口指标而不是屏幕指标：分屏时窗口可能只有 400dp 宽，此时应按 compact 处理，而不是因为设备是平板就用双栏。insets 也要算进去，状态栏、导航栏、铰链都会吃掉可用空间；WindowMetrics 给的是包含系统栏的边界，真正可布局的区域要减去 insets。用 LocalConfiguration.screenWidthDp 看似方便，但它在配置变化时会让所有读取者失效，也拿不到铰链等窗口级信息，只适合做粗粒度判断。",
      },
      {
        type: "code",
        title: "在根层消费断点，只做一次决策",
        language: "kotlin",
        code: `@Composable
fun AppRoot() {
    val adaptiveInfo = currentWindowAdaptiveInfo()
    val width = adaptiveInfo.windowSizeClass.windowWidthSizeClass

    when (width) {
        WindowWidthSizeClass.Compact -> PhoneShell()
        WindowWidthSizeClass.Medium -> TabletShell(showDetail = false)
        WindowWidthSizeClass.Expanded -> TabletShell(showDetail = true)
        else -> PhoneShell()
    }
}`,
      },
      {
        type: "table",
        headers: ["窗口断点", "典型场景", "信息架构", "导航形态"],
        rows: [
          ["< 600dp compact", "竖屏手机、分屏半宽", "单栏，详情压栈", "底部导航"],
          ["600–839dp medium", "小折叠展开、平板分屏", "列表加可选详情", "导航栏 rail"],
          ["≥ 840dp expanded", "平板横屏、桌面窗口", "列表与详情并置，可三栏", "drawer 或扩展 rail"],
          ["高度 < 480dp compact", "手机横屏", "压缩纵向留白，隐藏大标题", "保持宽度对应的导航"],
        ],
      },
      {
        type: "h",
        text: "List-Detail：选择状态属于谁",
      },
      {
        type: "p",
        text: "ListDetailPaneScaffold 把「列表 + 详情」抽象成窗格，由 scaffoldDirective 决定当前宽度下显示几个窗格、如何分隔。导航器 rememberListDetailPaneScaffoldNavigator 记录当前选中的 destination，navigateTo(Detail, id) 在窄屏会推入详情、宽屏则并置显示；返回时先看当前窗格是否并置（scaffoldValue），再决定是回列表还是退出页面；canNavigateBack 只负责栈是否还有上一层。关键设计是选中项不能被两个窗格各自 remember：旋转、分屏、折叠姿态变化都可能让窗格重组甚至重建，选中项应该放在 ViewModel 或导航参数里，让「当前选了什么」比「当前显示几个窗格」活得更久。Scaffold 的 directive 还会决定分隔线与窗格间距，ThreePaneScaffold 在 expanded 下可以显示 list、detail 与 extra 三栏；extra 适合放辅助信息，而不是把详情再拆一层。AnimatedPane 负责窗格切换动画，但不要在动画期间做数据加载，否则快速切换会产生竞态。选中项变化时先更新状态再导航，保证重组时列表高亮与详情内容来自同一个来源。",
      },
      {
        type: "code",
        title: "ListDetailPaneScaffold：窗格负责渲染，选中项放在 ViewModel",
        language: "kotlin",
        code: `@Composable
fun MailScreen(viewModel: MailViewModel) {
    val navigator = rememberListDetailPaneScaffoldNavigator<String>()
    val selected by viewModel.selectedId.collectAsStateWithLifecycle()

    BackHandler(navigator.canNavigateBack()) {
        navigator.navigateBack()
    }

    ListDetailPaneScaffold(
        directive = navigator.scaffoldDirective,
        value = navigator.scaffoldValue,
        listPane = {
            AnimatedPane {
                MailList(
                    selectedId = selected,
                    onSelect = { id ->
                        viewModel.select(id)
                        navigator.navigateTo(ListDetailPaneScaffoldRole.Detail, id)
                    },
                )
            }
        },
        detailPane = {
            AnimatedPane {
                selected?.let { MailDetail(it) } ?: EmptyDetail()
            }
        },
    )
}`,
      },
      {
        type: "p",
        text: "窄屏与宽屏的返回语义不同，是这类页面最容易出错的地方。窄屏下详情是压在列表上的一层，返回应该回到列表；宽屏下两栏并置，返回应该退出页面而不是「取消选中」，否则用户会觉得返回键没反应。用 scaffoldValue 判断当前是否并置，再决定返回语义；canNavigateBack 只回答导航栈里还有没有上一层，不能单独决定用户心里的「返回」。同时把「选中项」与「详情是否可见」分开：选中项可以一直存在，详情窗格是否显示由 scaffoldDirective 决定。这样从宽屏缩到窄屏时，列表与详情能自然过渡，而不是丢掉当前上下文。预测性返回还会在用户手势刚开始时就播放退出动画，页面必须能承受「提前取消」：数据加载、播放器、相机都要在 onPause 或生命周期回调里正确暂停与恢复。宽屏并置时，详情窗格的返回不应该被当作页面返回，否则用户会在两栏之间来回弹。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用两个 remember 维护选中项",
        text: "列表窗格与详情窗格可能在不同时间被组合、销毁、重建；各自 remember 的选中项会在配置变化后分叉，出现「列表高亮 A、详情显示 B」。选中项提升到 ViewModel 或导航参数，窗格只负责渲染与发事件。同理，滚动位置用 rememberSaveable 或列表状态提升，别假设窗格一直存在。",
      },
      {
        type: "h",
        text: "导航形态与折叠姿态",
      },
      {
        type: "p",
        text: "导航形态应该随断点切换，但 NavController 只能有一份。compact 用 NavigationBar，medium 用 NavigationRail，expanded 用 NavigationDrawer 或扩展 rail；NavigationSuiteScaffold 会根据 currentWindowAdaptiveInfo 自动选型，省掉手写 when。无论外观怎么变，NavHost 与回退栈必须挂在同一个 NavController 上，否则旋转一次就会丢栈或出现两套历史。选中态从 currentBackStackEntryAsState 推导，点击用 launchSingleTop 加 restoreState、saveState，保证切换导航形态时页面状态不丢。NavigationSuiteScaffold 的布局类型可以由 calculateFromAdaptiveInfo 推导，也可以显式指定，便于测试与产品定制。导航项多时，rail 需要滚动或分组；drawer 需要处理返回键与遮罩。选中态不要自己再维护一份 mutableState，否则会出现导航已切换、UI 还高亮旧项的分叉；从 NavController 的当前目的地推导是唯一真相。",
      },
      {
        type: "p",
        text: "折叠屏要处理的是姿态与遮挡，而不只是宽度。WindowInfoTracker.windowLayoutInfo(activity) 给出 FoldingFeature：orientation 为 HORIZONTAL 且 state 为 HALF_OPENED 通常是桌面模式，VERTICAL 且 HALF_OPENED 是书本模式；occlusionType 为 FULL 表示铰链区域物理遮挡内容，不能把控件放在那里。WindowPosture 把这些归约成 tabletop、book 与遮挡区域，适合在 Compose 里消费。多窗口还要处理 Activity 的 resize 与重建：rememberSaveable 保存瞬时 UI 状态，ViewModel 保存业务状态，SavedStateHandle 兜住进程死亡。不要假设 onConfigurationChanged 一定会来，也不要假设窗口只会变大。折叠姿态变化可能只触发配置变化而不重建 Activity，此时 ViewModel 里的状态还在，但组合可能被重新创建；不要依赖 init 只执行一次来加载数据。布局分支用 WindowPosture，精确避让用原始 FoldingFeature，两者可以同时用。多窗口下还要处理焦点变化，失去焦点的窗口不应该继续播放视频或动画。",
      },
      {
        type: "code",
        title: "订阅 WindowLayoutInfo，按姿态切换布局",
        language: "kotlin",
        code: `@Composable
fun FoldableAwareContent(activity: Activity) {
    val layoutInfo by WindowInfoTracker.getOrCreate(activity)
        .windowLayoutInfo(activity)
        .collectAsStateWithLifecycle(initialValue = null)

    val hinge = layoutInfo?.displayFeatures
        ?.filterIsInstance<FoldingFeature>()
        ?.firstOrNull()

    when {
        hinge == null -> StandardLayout()
        hinge.isSeparating &&
            hinge.orientation == FoldingFeature.Orientation.HORIZONTAL ->
            TabletopLayout(hinge)
        hinge.occlusionType == FoldingFeature.OcclusionType.FULL ->
            BookLayout(hinge)
        else -> StandardLayout()
    }
}`,
      },
      {
        type: "list",
        items: [
          "只在平板模拟器上手动看一遍，分屏与折叠姿态完全没覆盖",
          "每个断点各建一个 NavController：旋转后回退栈丢失或重复",
          "选中项放在列表 composable 的 remember 里：配置变化后列表与详情不一致",
          "把控件放在铰链遮挡区：FULL occlusion 下用户根本看不到",
          "用 BoxWithConstraints 在 LazyColumn 的 item 里做自适应：每个 item 一次 subcomposition，滚动掉帧",
        ],
      },
      {
        type: "p",
        text: "Compose Multiplatform 把这套原语带到桌面与 iOS，但窗口尺寸来源不同：CMP 较新版本通过 LocalWindowInfo.containerSize 暴露容器尺寸，material3-window-size-class 可以据此算断点；更早版本或特殊平台仍要 expect/actual 接平台窗口 API。桌面要处理可拖拽缩放与多窗口，iOS 要处理旋转与分屏，断点逻辑可以共享，窗口监听不能假设一致。验证靠矩阵而不是单点：320、600、840、1200dp 四档宽度，配 1.0、1.3、2.0 字体缩放、横竖屏、折叠与分屏，各跑一遍关键任务与截图。度量上看 resize 期间的掉帧、断点切换是否丢状态、以及返回行为是否符合平台直觉。如果共享代码需要为某个平台写 expect/actual 的窗口适配，就把差异限制在一个薄层，不要让业务 Composable 里出现平台判断。适配的复杂度应该集中在壳层，而不是扩散到每个页面。",
      },
    ],
    interview: [
      {
        q: "WindowSizeClass 描述的是什么？应该在什么层级消费？",
        level: "高频",
        a: "WindowSizeClass 是 Material 3 定义的窗口断点：宽度 compact 小于 600dp、medium 为 600 到 839dp、expanded 为 840dp 及以上，高度另有一套阈值。它描述可用窗口而不是设备，所以分屏、自由窗口、折叠展开都会改变结果。消费方式是在根层用 calculateWindowSizeClass(activity) 或 currentWindowAdaptiveInfo() 算一次，把结果或派生的布局模式往下传。不要在叶子里反复读 LocalConfiguration 或到处用 BoxWithConstraints，前者让每个读取者订阅配置变化，后者引入额外的 subcomposition。断点只是输入，真正的适配决策还是信息架构。",
      },
      {
        q: "List-Detail 页面里，选中项应该放在哪里？返回行为如何随窗格变化？",
        level: "高频",
        a: "选中项应该在 ViewModel 或导航参数里，而不是列表窗格的 remember 里，因为窗格会随宽度变化被组合、销毁、重建。窄屏下详情是压栈的一层，返回先回列表；宽屏下两栏并置，返回应该退出页面，这个差异要结合 scaffoldValue 判断当前是否并置，canNavigateBack 只回答导航栈里还有没有上一层，不能单独决定返回语义。ListDetailPaneScaffold 的 directive 负责当前显示几个窗格，选中项负责「看哪一条」，两者分开，缩小窗口时才能自然过渡。还要保证进程死亡后能恢复选中项，必要时把 id 放进 SavedStateHandle。",
      },
      {
        q: "NavigationSuiteScaffold 如何避免切换导航形态时丢掉回退栈？",
        level: "进阶",
        a: "NavigationSuiteScaffold 根据 currentWindowAdaptiveInfo 在 NavigationBar、NavigationRail、NavigationDrawer 之间切换，适合「导航项固定、只是形态变化」的应用。关键约束是 NavController 与 NavHost 只能有一份，外观切换不能重建导航图，否则回退栈会丢。选中态从 currentBackStackEntryAsState 推导，点击时用 launchSingleTop 与 saveState、restoreState，保证切换形态后页面内部状态还在。它不适合导航项本身随断点变化的场景，那种情况要自己拆信息架构，而不是硬套组件。最后要验证窄屏到宽屏再回来的往返，回退栈与滚动位置都不能丢。",
      },
      {
        q: "折叠屏适配要处理哪些信号？如何测试桌面模式与铰链遮挡？",
        level: "进阶",
        a: "折叠屏的关键不是「更宽」，而是姿态与物理分隔。用 WindowInfoTracker 订阅 WindowLayoutInfo，从 displayFeatures 里取 FoldingFeature：HORIZONTAL 加 HALF_OPENED 是桌面模式，VERTICAL 加 HALF_OPENED 是书本模式；occlusionType 为 FULL 表示铰链区域完全遮挡，不能放内容。Compose 侧可以把姿态归约成 tabletop、book 两种布局，把内容分到两侧，控件避开铰链。要处理姿态变化时的状态连续性，不能因为重建把播放中的视频或输入框内容丢掉。测试用 window-testing 的 publisher 伪造 FoldingFeature，覆盖 FLAT、HALF_OPENED、FULL occlusion 三种情况。",
      },
      {
        q: "多窗口、配置变化与进程死亡，三种状态恢复策略如何分工？",
        level: "系统",
        a: "先区分三类状态：瞬时 UI 状态（滚动位置、展开状态）用 rememberSaveable；业务状态（列表数据、选中项）放 ViewModel，跨配置变化存活；进程死亡后必须恢复的最小上下文放 SavedStateHandle。多窗口下窗口可以随时 resize，Activity 可能重建，也可能只收到配置变化，不能假设生命周期顺序。布局要从当前 WindowMetrics 与 insets 推导，不要缓存一次屏幕尺寸用到底。返回行为也要按窗口形态判断，宽屏并置时返回退出页面，窄屏压栈时返回列表。测试要覆盖分屏、自由窗口、旋转、折叠展开与进程死亡恢复。",
      },
      {
        q: "Compose Multiplatform 的自适应与 Android 有什么不同？如何验证？",
        level: "系统",
        a: "CMP 共享的是断点逻辑与 UI 描述，不共享窗口系统：Android 用 Activity 与 WindowMetrics，Desktop 用可拖拽窗口，iOS 用 scene 与旋转，窗口尺寸来源必须各平台接。较新版本通过 LocalWindowInfo.containerSize 提供容器尺寸，可以复用 material3-window-size-class；旧版本或特殊平台仍需 expect/actual。测试不能只靠大屏模拟器手看，要建矩阵：320、600、840、1200dp 宽度，1.0、1.3、2.0 字体缩放，横竖屏、折叠与分屏，配合 DeviceConfigurationOverride 与截图测试。度量看 resize 掉帧、断点切换丢状态、返回行为是否符合平台直觉。共享收益要用这些回归成本来折算，而不是追求 100% 复用。",
      },
    ],
    quiz: [
      {
        q: "Material 3 中宽度断点 expanded 的起始值是？",
        options: ["600dp", "720dp", "840dp", "1200dp"],
        answer: 2,
        explanation:
          "宽度 compact 小于 600dp、medium 为 600 到 839dp、expanded 为 840dp 及以上；高度断点另有一套阈值。",
      },
      {
        q: "宽屏双栏并置时，按下系统返回键最合理的行为是？",
        options: ["取消详情选中，停留在列表", "退出当前页面或回到上一级", "旋转到竖屏", "清空回退栈"],
        answer: 1,
        explanation:
          "宽屏下详情不是压栈层，取消选中会让返回键看起来无效；返回应遵循页面级回退，窄屏才先回列表。",
      },
      {
        q: "FoldingFeature.occlusionType 为 FULL 意味着？",
        options: [
          "铰链区域会遮挡内容，不能在那里放控件",
          "屏幕完全关闭",
          "应用进入后台",
          "折叠屏处于桌面模式",
        ],
        answer: 0,
        explanation:
          "FULL occlusion 表示物理铰链覆盖该区域，内容放进去用户看不到；桌面模式由 HORIZONTAL 加 HALF_OPENED 判定。",
      },
    ],
  },
];
