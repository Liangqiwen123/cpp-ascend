// Native Atlas · Jetpack 与 Compose（domainId: jetpack）· 质量与适配
// 六个专题：动画与图形、过渡动画、测试时钟、语义测试、无障碍遍历、无障碍动作。
// 写法与 jetpack.js、jetpack-plus.js 一致：先讲运行时机制，再讲取舍与失败模式，最后给可观测性与面试追问。
// 代码片段为示意，省略 import 与部分样板代码；全部使用普通字符串书写，避免模板字面量与反引号。

export const JETPACK_PLUS2_E_TOPICS = [
  {
    id: "compose-animation-graphics",
    domainId: "jetpack",
    module: "质量与适配",
    title: "动画与图形：把每一帧的预算花在绘制上",
    subtitle: "动画不是换一个值，而是让状态变化在帧时钟上连续发生。",
    minutes: 42,
    difficulty: 3,
    tags: ["withFrameNanos", "Animatable", "graphicsLayer", "绘制阶段", "帧预算"],
    keyPoints: [
      "Compose 动画由帧时钟驱动，动画协程在 withFrameNanos 回调里推进数值并写入 State",
      "Animatable 适合需要中途查询、随时打断的命令式动画，animateFloatAsState 适合跟随目标值的声明式场景",
      "图形变换应交给 graphicsLayer，它在绘制阶段生效，不触发组合与布局",
      "动画值要尽量下沉到绘制或布局 lambda 中读取，避免每帧重组整棵子树",
      "无限动画与高开销绘制会挤占帧预算，页面不可见时必须停止，并对低端机降级",
    ],
    sections: [
      {
        type: "p",
        text: "动画在 Compose 里不是给控件补一段属性动画，而是让一个随时间变化的值参与组合。帧时钟每来一帧，动画协程把新值写进 State，读取该 State 的作用域随之失效：如果在组合里读，就重组；在布局里读，就重新测量；在绘制 lambda 里读，只重绘。这个区别决定了动画的开销上限。设计动画时先问一句：它改变的是内容、尺寸，还是纯粹的视觉变换。答案不同，载体就不同，帧预算也完全不同。把动画当成状态变化的一种呈现，而不是独立于状态的装饰，才能避免「动画能跑但列表一滑就掉帧」的常见结局。另一个容易被忽略的点是首帧：动画的初始值必须在第一次组合时就正确，否则用户会看到一次明显的跳动，后面的曲线再顺滑也救不回来。还有一个判断标准是动画是否解释了状态变化：从列表进入详情，放大与位移要指向同一个来源，否则用户只觉得页面闪了一下。",
      },
      {
        type: "h",
        text: "帧时钟与动画值",
      },
      {
        type: "p",
        text: "Compose 的动画时间来自 withFrameNanos，它把当前帧的时间戳交给协程，协程据此计算进度。Animatable 是最直接的命令式载体：snapTo 立即定位，animateTo 启动一段可被打断的动画，打断时旧协程取消、新目标接管，值不会跳变。animateFloatAsState 则是声明式包装，目标值一变就自动过渡，适合「状态驱动、不需要手动控制」的场景。两者都不应该在组合里随手创建：Animatable 要用 remember 保存，否则每次重组都会重置；animateFloatAsState 返回的 State 由框架记忆，但它的目标值必须来自稳定的状态。动画结束的回调要放在协程里执行，而不是在组合中发副作用，否则旋转屏幕或任意重组都可能重复触发。选择载体时还要考虑是否需要串联、并行与中途查询，需要这些能力就选 Animatable，只是跟随状态就选 animateFloatAsState。动画被打断时，速度也要连续：从当前速度接管比从零开始更自然，弹簧规格默认就处理了这一点，线性插值则容易看出折角。",
      },
      {
        type: "code",
        title: "用 Animatable 驱动位移，把读取下沉到绘制阶段",
        language: "kotlin",
        code: "val offset = remember { Animatable(0f) }\nval scope = rememberCoroutineScope()\n\nBox(\n    Modifier\n        .size(48.dp)\n        .graphicsLayer { translationX = offset.value }\n        .pointerInput(Unit) {\n            detectTapGestures {\n                scope.launch { offset.animateTo(240f, tween(300)) }\n            }\n        },\n)\n\n// offset.value 只在绘制阶段读取：动画期间不重组，也不重新测量。\n",
      },
      {
        type: "p",
        text: "动画值的读取位置比动画本身更影响性能。上面把 offset.value 读在 graphicsLayer 的 lambda 里，这个 lambda 属于绘制阶段，值变化只会让绘制层重新记录，不会触发重组，也不会重新测量。如果写成 Modifier.offset(x = offset.value.dp)，读取发生在组合或布局阶段，每帧都要走一遍组合与布局，成本高一个数量级。更隐蔽的是把动画值传进子组件参数：父组件每帧重组，子组件即使跳过重组，参数比较与作用域失效仍然要付钱。正确做法是把动画值尽量下沉到最接近绘制的地方，或者用 lambda 形式的 Modifier 把读取推迟到绘制。需要同时改多个属性时，用一个 graphicsLayer 块集中写入，避免多个 Modifier 各自触发一轮失效。如果这个值还要参与命中测试或无障碍定位，就不能只放在绘制层，需要在布局层同步一份，代价是重新引入测量。",
      },
      {
        type: "h",
        text: "选择正确的动画载体",
      },
      {
        type: "table",
        headers: ["场景", "推荐载体", "失效阶段", "主要成本"],
        rows: [
          ["透明度、位移、缩放、旋转", "graphicsLayer + animateFloatAsState", "绘制", "极低，不重组也不布局"],
          ["单个值的命令式控制", "Animatable", "取决于读取位置", "需要协程与 remember"],
          ["多值协同、进入退出", "Transition 或 updateTransition", "组合或绘制", "状态多，需要规划"],
          ["内容切换", "AnimatedContent", "组合与布局", "新旧内容同时测量"],
          ["尺寸变化", "animateContentSize 或 SizeTransform", "布局", "每帧测量，成本较高"],
        ],
      },
      {
        type: "p",
        text: "内容型动画与视觉型动画要分开看。AnimatedContent 切换的是不同的 composable，新旧内容会同时存在一段时间，测量与组合都会发生，成本明显高于纯绘制变换。列表项、图表、复杂卡片适合只做 graphicsLayer 变换；只有真正换了内容，才用 Crossfade 或 AnimatedContent。尺寸动画更贵，因为每帧都要重新测量子内容，animateContentSize 还会触发父布局重排；能通过固定高度加裁剪完成的过渡，就不要用尺寸动画。另一个判断标准是动画期间是否允许交互：位置与透明度动画不改变命中区域，用户仍可点击；尺寸与内容动画会移动控件，容易造成误触，必要时在动画期间禁用点击，动画结束后再恢复。能用共享元素表达的转场，往往比整页内容切换更便宜，因为它只动画少量节点，其余内容保持稳定。",
      },
      {
        type: "h",
        text: "性能与失败模式",
      },
      {
        type: "list",
        items: [
          "在组合中读取动画值，导致每帧重组整棵子树",
          "动画期间加载图片或解析大对象，挤占帧预算",
          "无限动画在页面不可见后仍在运行，持续耗电",
          "用 Modifier.offset 做高频位移动画，触发布局",
          "每次重组都新建 Animatable，动画反复从头开始",
          "动画目标值来自不稳定的 key，切换时抖动",
          "在动画回调里直接修改业务状态，形成状态回环",
          "低端机上不做降级，帧率跌到个位数",
        ],
      },
      {
        type: "p",
        text: "无限动画是最容易被忽视的功耗来源。呼吸灯、骨架屏、加载指示器在页面不可见时应当停止，可以用生命周期感知的协程包住动画，或在 onDispose 中取消。系统开启「移除动画」无障碍选项时，应该尊重设置，把动画时长降为零或改用淡入淡出，而不是继续播放。低端机与高刷新率设备要有不同的降级策略：缩短动画时长、减少同时动画的图层数、跳过非关键过渡。监控上可以记录掉帧与动画时长，但不要为每一帧打点，否则观测本身就成为开销。最后要接受一个事实：动画是体验的一部分，不是必须证明的技术点，能在中低端机上稳定跑完的简单动画，胜过在旗舰机上炫技的复杂编排。线上可以用宏基准与系统追踪抽样，确认动画没有把主线程占满，而不是等用户投诉才回头查。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "动画值不要写回业务状态",
        text: "动画过程中的中间值只属于表现层。把每帧的值写进 ViewModel 或持久化，会带来大量无意义写入与状态回环；动画结束后的最终值才应该进入业务状态。区分这两个层次，能避免「动画一跑就触发网络请求」这类问题。",
      },
    ],
    interview: [
      {
        q: "Compose 动画的时间来源是什么？withFrameNanos 起什么作用？",
        level: "高频",
        a: "时间来自宿主帧时钟。动画协程挂起在 withFrameNanos 上，每帧被唤醒一次并拿到纳秒级时间戳，据此计算插值进度并写入 State。它不是定时器，因此会随屏幕刷新率与掉帧自然调整：掉帧时动画按真实时间跳进，而不是变慢。理解这一点就能解释为什么不能在动画回调里做重活，以及为什么测试需要可控时钟。",
      },
      {
        q: "Animatable 与 animateFloatAsState 应该怎么选？",
        level: "高频",
        a: "Animatable 是命令式载体，可以 snapTo、animateTo、中途读取 value，也能被新动画打断并平滑接管，适合拖拽、手势跟随、需要串联或并行的场景。animateFloatAsState 是声明式包装，只跟随一个目标值，代码最少，适合状态驱动的显隐、颜色与透明度。两者都要求初始值稳定；Animatable 必须 remember，否则重组即重置。需要外部控制就选前者，只是跟随状态就选后者。",
      },
      {
        q: "为什么把动画值读在 graphicsLayer 里能避免重组？",
        level: "进阶",
        a: "graphicsLayer 的 lambda 在绘制阶段执行，读取其中的 State 只会让该绘制层失效，不会让组合作用域失效。Compose 的失效是分阶段的：组合读取触发重组，布局读取触发重新测量，绘制读取只触发重绘。把读取放进绘制 lambda，等于明确告诉框架这个值只影响像素，不影响结构。代价是布局与语义看不到这个值，所以命中区域与无障碍位置不会跟着变。",
      },
      {
        q: "AnimatedContent 的成本为什么比纯 graphicsLayer 变换高？",
        level: "进阶",
        a: "AnimatedContent 切换的是不同的内容树，新旧内容会在过渡期间同时存在，双方都要组合、测量与绘制，结束后旧内容才离开组合。它还涉及内容身份的判定、状态的保存与恢复，以及可能的尺寸变化。graphicsLayer 只改绘制矩阵，结构不变、测量不变，成本低一个数量级。选择时应先判断「内容是否真的换了」，只是视觉位移就不要用内容动画。",
      },
      {
        q: "列表滚动时动画掉帧，如何系统性排查？",
        level: "系统",
        a: "先分层定位：用布局检查器确认动画是否触发了重组或重新测量，用系统追踪看每帧的耗时落在组合、测量、绘制还是栅格化。常见根因是动画值读在组合里、阴影与圆角每帧重绘、图片解码与动画同帧、以及同时动画的项太多。修复方向依次是把读取下沉到绘制、用 graphicsLayer 承载变换、限制并发动画数量、对低端机降级。最后用帧率与掉帧率做灰度对比，而不是只看主观感受。",
      },
      {
        q: "如何为动画做降级与无障碍适配？",
        level: "系统",
        a: "先保证关闭动画后功能完整：页面能切换、状态能恢复、操作有反馈。尊重系统的「移除动画」设置，把时长降为零或改为短淡入；为低端机准备更短的时长与更少的并发图层；无限动画随生命周期停止。无障碍方面，动画不应是传达信息的唯一方式，错误与状态变化要有文本或语义兜底。降级不是删掉动画，而是让动画在弱设备与特殊偏好下仍然可用、可理解。",
      },
    ],
    quiz: [
      {
        q: "动画过程中把 offset.value 的读取从 graphicsLayer 移到 Modifier.offset，最可能的现象是？",
        options: [
          "动画更省电",
          "每帧重新测量与布局，滚动时掉帧",
          "动画立即停止",
          "代码无法编译",
        ],
        answer: 1,
        explanation:
          "Modifier.offset 在布局阶段读取动画值，每帧都要重新测量；graphicsLayer 只在绘制阶段生效，成本低得多。",
      },
      {
        q: "系统开启「移除动画」无障碍选项后，应用应该？",
        options: [
          "继续播放全部动画",
          "缩短或跳过动画，但保留状态变化与操作结果",
          "禁用整个页面",
          "只关闭动画声音",
        ],
        answer: 1,
        explanation:
          "移除动画是用户的明确偏好，应用应尊重；动画只影响过程，状态与结果必须照常完成。",
      },
      {
        q: "同一段 300ms 动画在 120Hz 与 60Hz 设备上，正确的理解是？",
        options: [
          "120Hz 下总时长翻倍",
          "帧时钟按真实时间推进，刷新率影响帧数与平滑度，不改变总时长",
          "60Hz 下动画一定更慢",
          "必须为两种刷新率各写一套时长",
        ],
        answer: 1,
        explanation:
          "动画进度按帧时间戳计算，真实时长一致；高刷新率带来更多中间帧，低刷新率则帧数更少。",
      },
    ],
  },

  {
    id: "compose-animation-transitions",
    domainId: "jetpack",
    module: "质量与适配",
    title: "过渡动画：让状态切换保持连续与可预期",
    subtitle: "显隐、内容替换与共享元素是三种不同语义，选错载体就会丢状态或抖动。",
    minutes: 40,
    difficulty: 3,
    tags: ["AnimatedVisibility", "AnimatedContent", "contentKey", "SizeTransform", "共享元素"],
    keyPoints: [
      "AnimatedVisibility 管存在性，AnimatedContent 管内容身份切换，Crossfade 只是最简单的淡入淡出",
      "EnterTransition 与 ExitTransition 可以相加组合，togetherWith 决定新旧过渡是并行还是串行",
      "contentKey 决定什么算同一份内容，key 不稳定会导致动画重播与内部状态重置",
      "SizeTransform 控制尺寸过渡，clip 与逐帧测量会带来额外布局成本，列表内慎用",
      "共享元素依赖 SharedTransitionLayout 作用域与两端稳定的 key，节点未布局完成就会退回硬切",
    ],
    sections: [
      {
        type: "p",
        text: "状态切换是 Compose 里最常见的动画需求：一个面板出现、一段内容换成另一段、一张图片在列表与详情之间共享。它们看起来都是「过渡」，语义却不同。AnimatedVisibility 管的是同一内容的存在与消失；AnimatedContent 管的是目标状态变化时旧内容退出、新内容进入；Crossfade 只是其中最简单的一种淡入淡出。共享元素则跨越两个页面，需要独立的容器与作用域。选错载体会带来两个后果：状态被意外重建，或者动画期间布局反复测量。先把「谁在变」说清楚，再选 API，比记住参数更重要。判断时还要看状态归属：内容切换往往意味着旧内容的滚动位置与输入内容需要保存或丢弃，这比动画本身更影响体验；把这些状态交给 ViewModel，动画层只负责呈现。",
      },
      {
        type: "h",
        text: "三种过渡语义",
      },
      {
        type: "p",
        text: "AnimatedVisibility 的 visible 是布尔值，true 时内容进入，false 时内容退出并在动画结束后移出组合。它适合展开面板、错误提示、浮动按钮这类存在性变化。AnimatedContent 的输入是 targetState，状态一变就把旧内容标记为退出、新内容标记为进入，两者会短暂共存；contentKey 决定「什么算同一个内容」，key 不变时只更新参数，不重播动画。Crossfade 等价于只做淡入淡出的 AnimatedContent，语义更窄也更便宜。三者都基于 Transition，因此可以共享 enter/exit 规格与 togetherWith 编排。真正需要区分的是内容身份：如果新旧状态其实是同一份数据的不同展示，用 AnimatedContent 并给出稳定 key；如果只是显隐，用 AnimatedVisibility，不要为了统一而全部塞进 AnimatedContent。如果两端内容结构差异很大，Crossfade 的短暂重叠会让布局跳动，此时应固定容器尺寸，或改用先淡出再淡入的分段过渡，让中间态有一个稳定的占位。",
      },
      {
        type: "code",
        title: "按状态类型切换内容，并用 contentKey 稳定身份",
        language: "kotlin",
        code: "AnimatedContent(\n    targetState = uiState,\n    transitionSpec = {\n        (fadeIn(tween(220)) + slideInVertically { it / 8 })\n            .togetherWith(fadeOut(tween(120)))\n    },\n    contentKey = { state -> state::class },\n    label = \"detail-state\",\n) { state ->\n    when (state) {\n        is Loading -> LoadingView()\n        is Content -> DetailBody(state.item)\n        is Error -> ErrorView(state.message)\n    }\n}\n",
      },
      {
        type: "p",
        text: "enter 与 exit 是 EnterTransition 与 ExitTransition，可以相加组合多个效果，组合方式由 togetherWith 决定：前者与后者并行开始，using 可以给某个过渡指定 SizeTransform。默认的 fadeIn 加 fadeOut 已经够用，slide 要给出方向函数，expand 要给出对齐方式。动画规格里的时长与缓动要统一成设计令牌，避免每个页面各写一套数字。退出动画通常应该比进入快，因为用户已经决定离开，等待越短越好；进入可以稍慢，给内容一个建立上下文的机会。AnimatedContent 的 transitionSpec 是 lambda，能读到初始状态与目标状态，可以据此做方向判断：前进左滑、返回右滑。把方向写死在规格里，返回手势就会看起来不对。把规格集中管理后，测试可以把动画时长替换为零，产品调整节奏时也不会连带改一堆用例；统一配置还能避免同一手势在不同页面快慢不一。",
      },
      {
        type: "h",
        text: "编排与内容身份",
      },
      {
        type: "table",
        headers: ["场景", "API", "关键配置", "常见坑"],
        rows: [
          ["面板显隐", "AnimatedVisibility", "enter 与 exit", "退出后内容离开组合，状态丢失"],
          ["状态页切换", "AnimatedContent", "contentKey", "key 不稳定导致动画重播"],
          ["简单内容替换", "Crossfade", "无", "仍会同时测量新旧内容"],
          ["尺寸变化", "animateContentSize", "对齐方式", "每帧测量，列表内慎用"],
          ["页面共享元素", "SharedTransitionLayout", "sharedBounds 与 key", "key 冲突或作用域缺失"],
        ],
      },
      {
        type: "p",
        text: "contentKey 是 AnimatedContent 最容易被忽略的参数。默认用 targetState 本身作为 key，如果状态是每次重建的数据类实例，即使内容一样也会被判定为新内容，动画反复播放，内部状态也会被重置，例如滚动位置与输入框文本。解决办法是给出稳定的 key，例如只取业务 id 或状态类型。反过来说，如果两个状态确实应该共享同一份内容，key 就要相同，否则会看到不必要的退场。AnimatedVisibility 没有 key 的概念，它的内容在退出动画结束后会离开组合，内部状态随之销毁；需要保留状态时，把状态提升到外部，或用 movableContentOf 搬运。SizeTransform 控制尺寸过渡，clip 决定动画期间是否裁剪；不裁剪会让内容溢出到相邻区域，裁剪又可能切掉阴影与焦点环，需要按视觉效果选择。AnimatedContent 默认会尝试保存旧内容的状态，但跨导航的页面级状态仍应由 ViewModel 持有，动画层不承担持久化职责；否则旋转屏幕或进程重建就会露馅。",
      },
      {
        type: "h",
        text: "共享元素与失败模式",
      },
      {
        type: "list",
        items: [
          "快速连点切换状态，旧动画未取消，画面来回跳",
          "contentKey 使用数据类实例，每次刷新都重播",
          "共享元素 key 在作用域内重复，动画映射到错误节点",
          "退出动画结束前父容器已移除，动画被硬切",
          "在 transitionSpec 里读取可变状态，规格随重组变化",
          "尺寸动画放在 LazyColumn 中，滚动时持续测量",
          "返回手势与动画方向不一致，观感割裂",
          "用动画延迟掩盖加载，用户等待反而更久",
        ],
      },
      {
        type: "p",
        text: "共享元素不是自动魔法。SharedTransitionLayout 提供作用域，sharedBounds 用于有边界变化的容器，sharedElement 用于内容本身；两端的 key 必须在作用域内唯一且稳定，通常用业务 id 拼类型。共享元素依赖两端同时存在，如果目标页面还没组合完成就触发返回，动画会找不到匹配节点而直接跳过；异步加载图片时，要先保证占位内容已经布局，再启动共享动画。共享元素还会跨越不同的导航容器，作用域必须包住两端，否则 key 找不到。它的性能成本也不低：动画期间两端的节点都要参与绘制，复杂页面会出现明显掉帧。共享元素适合一张图、一个标题这类少量元素，不适合整个页面一起飞。低端机上可以把共享元素退化为普通转场，优先保证返回不闪烁，再谈视觉连续性；降级开关应当可配置，而不是写死在代码里，方便灰度验证。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先保证没有动画也能用",
        text: "过渡动画是增强，不是功能前提。把动画关掉后，页面仍然要能正确切换、返回与恢复状态；用系统的「移除动画」设置验证一遍，往往能提前发现对时序的隐性依赖。",
      },
    ],
    interview: [
      {
        q: "AnimatedVisibility、AnimatedContent 与 Crossfade 的边界是什么？",
        level: "高频",
        a: "AnimatedVisibility 处理同一内容的存在性变化，输入是布尔值，退出结束后内容离开组合。AnimatedContent 处理目标状态变化，新旧内容短暂共存，需要 contentKey 定义内容身份。Crossfade 是只做淡入淡出的 AnimatedContent，语义最窄、成本最低。判断标准是「内容是否换了、是否需要保留各自状态」，只是显隐就不要用内容切换，只是换一段文字就不要用共享元素。",
      },
      {
        q: "togetherWith 与 using 分别解决什么问题？",
        level: "高频",
        a: "togetherWith 把进入与退出编排在一起，表示两者并行开始，前面的进入效果与后面的退出效果同时进行。using 则给某个过渡附加额外配置，最常见的是给 enter 指定 SizeTransform，控制尺寸如何过渡。需要串行时，可以在规格里用延迟或分段 Transition 实现，而不是指望 togetherWith 变成串行。理解它们的前提是区分「过渡效果」与「过渡编排」两层。",
      },
      {
        q: "contentKey 不稳定会带来哪些具体症状？",
        level: "进阶",
        a: "最直接的是动画每次都重播：用户只是刷新了同一份数据，界面却又淡入一次。其次是内部状态重置：滚动位置回到顶部、输入框清空、展开的面板收起。根因是 AnimatedContent 把新状态当成新内容，销毁旧内容并创建新内容。修复方式是给 contentKey 返回业务 id 或状态类型，让「同一份内容」在多次状态更新中保持同一个 key。",
      },
      {
        q: "共享元素生效需要满足哪些条件？",
        level: "进阶",
        a: "两端必须位于同一个 SharedTransitionLayout 作用域内；两端的 key 必须唯一且匹配；动画开始时两端节点都已经完成布局；容器不能被裁剪到不可见。任一条件不满足，共享动画就会退回硬切或直接跳过。异步图片要先有占位，导航返回要等目标页面布局完成。共享元素适合少量关键元素，元素越多，两端的绘制成本越高。",
      },
      {
        q: "过渡动画掉帧，应该按什么顺序排查？",
        level: "系统",
        a: "先确认动画是否触发了组合与测量：内容切换与尺寸动画必然测量，纯位移与透明度不应测量。再看是否有图片解码、阴影与模糊等昂贵绘制落在同一帧。然后看并发：是否多个元素同时做共享元素动画，是否列表项在滚动时还在过渡。修复优先级是换载体、减并发、错峰、降级。最后用系统追踪确认每帧耗时分布，而不是只看动画是否「看起来卡」。",
      },
      {
        q: "如何保证过渡动画可测试、可降级？",
        level: "系统",
        a: "把动画时长与规格抽成可注入的配置，测试里可以设为 0 或固定值；用语义测试验证关闭动画后的最终状态与导航结果，用可控时钟验证关键中间态。降级方面尊重系统的移除动画设置，提供短淡入或直接切换；共享元素在低端机上可以退化为普通转场。原则是动画只影响过程，不影响结果，任何依赖动画回调推进业务的设计都应重构。",
      },
    ],
    quiz: [
      {
        q: "AnimatedVisibility 的退出动画结束后，内容会？",
        options: [
          "离开组合，内部状态随之销毁",
          "保留在组合中但不可见",
          "自动转成 Crossfade",
          "保留全部内部状态",
        ],
        answer: 0,
        explanation:
          "退出动画完成后内容被移出组合，状态不再保留；需要保留时应把状态提升到外部或用 movableContentOf。",
      },
      {
        q: "Crossfade 与 AnimatedContent 的主要差别是？",
        options: [
          "Crossfade 只做淡入淡出，不支持方向与尺寸编排",
          "Crossfade 不测量内容",
          "AnimatedContent 不参与组合",
          "两者完全等价",
        ],
        answer: 0,
        explanation:
          "Crossfade 是简化的内容切换，只处理透明度；AnimatedContent 支持 enter/exit 组合、方向判断与 SizeTransform。",
      },
      {
        q: "共享元素跨越不同导航容器时，最关键的条件是？",
        options: [
          "两端位于同一个 SharedTransitionLayout 作用域",
          "两端动画时长完全一致",
          "关闭硬件加速",
          "改用 Crossfade",
        ],
        answer: 0,
        explanation:
          "作用域必须包住两端，key 才能匹配；容器不同但作用域缺失时，共享动画会直接跳过。",
      },
    ],
  },
  {
    id: "compose-test-clock",
    domainId: "jetpack",
    module: "质量与适配",
    title: "测试时钟：把动画与协程的时间握在手里",
    subtitle: "UI 测试不稳定，十有八九是时间没有受控，而不是断言写错。",
    minutes: 38,
    difficulty: 3,
    tags: ["mainClock", "autoAdvance", "advanceTimeBy", "waitUntil", "虚拟时间"],
    keyPoints: [
      "Compose 测试的时间由 mainClock 控制，autoAdvance 默认为 true，会在查找与断言前自动推进",
      "advanceTimeBy 推进指定时间并执行到期帧，advanceTimeByFrame 只推进一帧，适合观察中间态",
      "waitUntil 轮询条件并推进时钟，适合等待异步结果，不能用固定睡眠替代",
      "无限动画会让 waitForIdle 永远不空闲，需要关闭自动推进或替换成静态内容",
      "Compose 帧时钟与协程虚拟时间是两套机制，注入测试调度器才能让两者都受控",
    ],
    sections: [
      {
        type: "p",
        text: "Compose 的测试默认跑在一个可控的时间轴上。mainClock 让测试决定何时推进、推进多少，从而把「等 300 毫秒动画结束」变成确定的一步。很多不稳定的 UI 测试，根因不是断言写错，而是时间没有受控：真实线程睡了多久、动画跑了几帧、协程调度到哪一步，都取决于机器负载。理解 mainClock、waitUntil 与 runTest 虚拟时间的关系，才能写出在本地与 CI 都稳定的测试。需要先建立一个认知：测试里的「等待」不是被动地熬时间，而是主动驱动框架把待办工作执行完。确定性的核心不是「等得够久」，而是「知道现在推进到哪一帧」；一旦测试能回答这个问题，失败就能复现，修复也有方向。把时间当作测试的输入而不是环境，是从根上治理不稳定的开始。",
      },
      {
        type: "h",
        text: "mainClock 与自动推进",
      },
      {
        type: "p",
        text: "ComposeTestRule 暴露 mainClock，autoAdvance 默认为 true：每次查找节点、执行动作或断言前，测试框架会自动把时钟推进到空闲。这让大多数同步场景写起来很自然，但也意味着你无法观察动画中间态。把 autoAdvance 设为 false 后，时钟只在显式调用 advanceTimeBy 或 advanceTimeByFrame 时前进，测试可以逐帧检查。advanceTimeBy 推进指定毫秒，并执行这段时间内到期的帧与协程；advanceTimeByFrame 只推进一帧，适合验证动画的起点与中间值。注意 advanceTimeBy 不会自动等待重组完成，断言前通常还需要一次 waitForIdle 或再推进一帧。autoAdvance 为 true 时，waitForIdle 会反复推进直到没有待处理帧，因此它既可能帮你省掉显式等待，也可能把动画直接推过你想观察的位置。理解这一点，就能解释为什么同一个用例在关闭自动推进后会看到完全不同的值。",
      },
      {
        type: "code",
        title: "关闭自动推进，逐段验证展开动画",
        language: "kotlin",
        code: "@get:Rule\nval composeRule = createComposeRule()\n\n@Test\nfun panel_expands_over_300ms() {\n    composeRule.mainClock.autoAdvance = false\n    composeRule.setContent { ExpandablePanel(expanded = true) }\n\n    composeRule.mainClock.advanceTimeByFrame()\n    composeRule.onNodeWithTag(\"panel\").assertHeightIsEqualTo(0.dp)\n\n    composeRule.mainClock.advanceTimeBy(150)\n    composeRule.onNodeWithTag(\"panel\").assertHeightIsAtLeast(1.dp)\n\n    composeRule.mainClock.advanceTimeBy(200)\n    composeRule.onNodeWithTag(\"panel\").assertHeightIsEqualTo(240.dp)\n}\n",
      },
      {
        type: "p",
        text: "关闭自动推进后，所有等待都必须显式表达。performClick 本身只注入事件，不会推进时钟，如果点击触发的是动画，下一步断言看到的仍是旧状态。正确顺序是：注入动作、推进一帧让副作用启动、再按需推进时间。如果页面里有无限动画，waitForIdle 就永远不会空闲，测试最终超时。这不是框架的缺陷，而是「空闲」的定义与无限动画冲突。遇到这种情况，要么关闭自动推进、手动推进有限的时间，要么在测试环境把无限动画替换成静态内容。两种方案都比把超时调大更可靠。",
      },
      {
        type: "h",
        text: "等待异步结果",
      },
      {
        type: "table",
        headers: ["等待目标", "推荐方式", "注意"],
        rows: [
          ["动画到某个时间点", "mainClock.advanceTimeBy", "需要先关闭 autoAdvance"],
          ["条件最终成立", "composeRule.waitUntil", "轮询会推进时钟，条件要轻量"],
          ["协程 delay 到点", "注入测试调度器", "与帧时钟是两套时间"],
          ["组合稳定", "waitForIdle", "无限动画会卡住"],
          ["后台线程结果", "waitUntil 加超时", "不要用 Thread.sleep"],
        ],
      },
      {
        type: "p",
        text: "waitUntil 接收超时与条件，条件为真时返回，否则抛异常。它在轮询之间会让出并推进 Compose 时钟，因此适合等待「最终会出现」的节点或状态，比固定睡眠稳。但 waitUntil 的条件里不要做昂贵操作，也不要读取尚未同步的普通变量；应该读取 snapshot 状态或线程安全的可见结果。对于协程里的 delay，情况更复杂：runTest 有自己的虚拟调度器，而 Compose 的 mainClock 控制的是帧时钟。如果被测代码在 LaunchedEffect 里 delay，通常会被测试调度器接管，推进 mainClock 时连带推进；但如果在真实调度器上 delay，就变成真实时间。测试里应尽量把调度器注入，统一到可控的测试调度器上。如果被测代码直接使用主线程调度器，测试环境通常会替换；真正麻烦的是默认与 IO 调度器，它们不在虚拟时间体系里，必须显式注入。注入方式可以是通过构造参数传入，也可以使用测试规则提供的调度器，关键是不要在业务代码里直接引用全局调度器。",
      },
      {
        type: "h",
        text: "不稳定的来源与治理",
      },
      {
        type: "list",
        items: [
          "用 Thread.sleep 等待动画，机器慢就失败",
          "autoAdvance 开着却断言动画中间态",
          "无限动画让 waitForIdle 永不返回",
          "测试里使用真实网络或真实时钟",
          "多个测试共享全局状态，执行顺序影响结果",
          "动画时长写死在测试里，产品改时长就失败",
          "在 waitUntil 条件里做耗时查询",
          "协程调度器未注入，CI 上偶发超时",
        ],
      },
      {
        type: "p",
        text: "测试应该断言行为而不是帧数。除非专门验证动画曲线，否则不要写「第 12 帧透明度是 0.4」这种断言，它会把测试和实现细节绑死。更稳的做法是断言最终状态，或者断言「经过足够时间后到达目标值」。需要验证中间态时，用可控时钟推进到语义上的节点，例如展开动画的一半时长，而不是精确到某一帧。CI 上偶发失败，先看是否用了真实时间与真实调度器，再看测试之间是否共享了状态。把时钟控制、调度器注入与假数据统一起来，UI 测试的稳定性会接近纯逻辑测试。最后要给测试设置合理的超时，超时不是用来掩盖慢，而是为了让卡死快速暴露。对于只有最终态有意义的界面，可以把动画时长设为 0，让测试专注于状态迁移；失败时输出当前时钟值与待处理任务，比单纯打印超时更有助于定位。重复运行同一用例并统计失败率，能区分偶发竞态与稳定缺陷。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把 autoAdvance 当开关随手关",
        text: "关闭自动推进后，所有动画与协程都需要手动驱动，漏掉一次推进就会得到看似错误的断言。只在需要观察中间态或存在无限动画时关闭，并在测试结束前恢复，避免影响同一规则下的其他用例。",
      },
    ],
    interview: [
      {
        q: "Compose 测试里的 mainClock 是什么？autoAdvance 有什么影响？",
        level: "高频",
        a: "mainClock 是测试框架控制的帧时钟，决定虚拟时间如何前进。autoAdvance 为 true 时，查找、动作与断言前会自动推进到空闲，适合大多数同步场景；为 false 时，只有显式调用 advanceTimeBy 或 advanceTimeByFrame 才前进，适合观察动画中间态。默认值让代码更简洁，但也隐藏了时间推进的时机，理解它才能解释为什么某些断言会看到旧状态。",
      },
      {
        q: "waitUntil 与 waitForIdle 的区别是什么？",
        level: "高频",
        a: "waitForIdle 等待框架进入空闲，即没有待处理的组合、布局与帧；只要还有无限动画，它就永远不会返回。waitUntil 等待一个条件成立，轮询之间推进时钟，可以带超时，适合等待网络结果、数据库回调或某个节点出现。前者适合结构稳定的同步界面，后者适合异步结果。两者都不能替代对最终状态的明确断言。",
      },
      {
        q: "advanceTimeBy 与 advanceTimeByFrame 应该怎么用？",
        level: "进阶",
        a: "advanceTimeBy 推进指定毫秒，并执行这段时间内到期的帧与协程，适合「让动画走完一半」这类语义化等待。advanceTimeByFrame 只推进一帧，适合验证起点与逐帧变化。两者都不会自动保证重组完成，断言前可能需要再推进一帧。验证中间态时优先用按语义时间推进，而不是逐帧硬编码，否则动画时长一改测试就碎。",
      },
      {
        q: "LaunchedEffect 里的 delay 与 Compose 时钟是什么关系？",
        level: "进阶",
        a: "它们是两套机制：mainClock 控制帧，协程 delay 由调度器控制。测试环境下如果协程跑在测试调度器上，推进帧时钟通常会连带推进虚拟时间；如果跑在真实调度器上，delay 就是真实等待，CI 慢时必然不稳定。正确做法是把调度器作为依赖注入，测试里统一使用测试调度器，并避免在 UI 代码里硬编码真实调度器。",
      },
      {
        q: "页面有无限骨架动画，测试一直超时，怎么处理？",
        level: "系统",
        a: "先判断动画是否必要：测试环境可以注入开关，把无限动画替换成静态占位，这是最稳的做法。若必须保留，则关闭 autoAdvance，手动推进有限时间并断言目标状态，避免调用会等待空闲的 API。还可以用 waitUntil 等待具体条件，而不是等待整体空闲。把超时调大只是拖延失败，不能解决空闲定义与无限动画冲突的根本问题。",
      },
      {
        q: "如何系统性治理 flaky 的 Compose UI 测试？",
        level: "系统",
        a: "先把时间来源全部收口：禁用真实 sleep，注入测试调度器，统一用 mainClock 与 waitUntil。再消除共享状态与执行顺序依赖，每个用例独立建树、独立清理。然后为异步依赖提供假实现，避免真实网络与磁盘。最后用重复运行统计失败率，针对高频失败补日志与语义树快照。治理的目标不是让测试不失败，而是让失败可复现、可定位。",
      },
    ],
    quiz: [
      {
        q: "ComposeTestRule 的 mainClock.autoAdvance 默认值是？",
        options: [
          "true",
          "false",
          "取决于 Android 版本",
          "只在 CI 上为 false",
        ],
        answer: 0,
        explanation:
          "默认自动推进，查找、动作与断言前会把时钟推到空闲；需要观察中间态时才手动关闭。",
      },
      {
        q: "waitUntil 的超时参数作用是什么？",
        options: [
          "条件未成立时抛出异常，避免无限等待",
          "自动重试三次",
          "延长动画时长",
          "关闭帧时钟",
        ],
        answer: 0,
        explanation:
          "超时让卡死快速暴露，而不是把失败拖成十分钟；条件成立则立即返回。",
      },
      {
        q: "为什么不能用 Thread.sleep 等待 Compose 动画？",
        options: [
          "会阻塞主线程导致崩溃",
          "睡眠时长与真实帧推进没有必然关系，结果取决于机器负载",
          "会自动关闭 autoAdvance",
          "会让动画变慢",
        ],
        answer: 1,
        explanation:
          "动画由帧时钟驱动，真实睡眠期间推进了多少帧并不确定；应使用 mainClock 或 waitUntil。",
      },
    ],
  },

  {
    id: "compose-test-semantics",
    domainId: "jetpack",
    module: "质量与适配",
    title: "语义测试：断言用户真正能感知到的界面",
    subtitle: "语义树同时服务于测试与读屏，合并规则决定了你能找到什么。",
    minutes: 37,
    difficulty: 2,
    tags: ["SemanticsNode", "useUnmergedTree", "testTag", "performClick", "断言"],
    keyPoints: [
      "语义树是 Compose 暴露给测试与无障碍的公共结构，节点边界由合并规则决定",
      "onNodeWithText 匹配语义文本而非像素文字，找不到时先检查是否被父节点合并",
      "testTag 只用于测试定位，不进入读屏朗读；contentDescription 才面向用户",
      "断言应面向用户可感知的结果，例如显示、文本、可点击与数量",
      "performClick 走语义动作路径，performTouchInput 走真实触摸路径，二者验证目标不同",
    ],
    sections: [
      {
        type: "p",
        text: "语义树是 Compose 同时提供给测试框架与无障碍服务的公共结构。测试里查找节点、断言文本、执行点击，走的都是语义树；TalkBack 朗读与操作，走的也是同一棵树。理解合并规则，就理解了两件事：为什么测试找不到某个文本，以及为什么读屏会把一张卡片读成一长串。语义测试的价值不在于「能找到按钮」，而在于用接近用户的视角验证界面到底暴露了什么。把测试写成对内部实现的窥探，就会在重构时大面积失败，却漏掉真正的用户可见问题。语义树不是视图树的别名：一个视觉上的容器可能没有语义节点，一个语义节点也可能由多个 composable 合并而成。把两者混为一谈，就会在查找失败时怀疑框架。语义测试的断言越接近用户语言，越不容易被实现细节绑架；例如断言「错误提示可见」，而不是断言某个内部状态等于错误。",
      },
      {
        type: "h",
        text: "语义树与合并",
      },
      {
        type: "p",
        text: "每个 composable 可以向语义树贡献属性：文本、内容描述、角色、点击动作、状态描述、进度范围。默认情况下，带点击动作的父节点会合并子节点的语义，形成一个可聚焦单元；这就是为什么一个包含图标与文字的按钮，在测试里用文本能直接找到，而用 useUnmergedTree 才能看到内部的图标节点。合并是有意的：读屏用户不希望为一个按钮连续听到三段内容。但它也会隐藏信息，尤其是当父节点没有正确设置内容描述时，子节点的文本可能被合并成一段缺乏语境的朗读。测试里遇到「节点明明在但找不到」，第一反应应该是检查合并，而不是加 testTag 绕过。如果合并后的父节点需要自定义朗读，contentDescription 会覆盖子节点文本，此时要确认没有丢掉关键信息，例如数量、价格与状态。",
      },
      {
        type: "code",
        title: "合并树断言，以及用非合并树检查子节点",
        language: "kotlin",
        code: "composeRule.onNodeWithText(\"提交订单\").assertIsDisplayed()\ncomposeRule.onNodeWithText(\"提交订单\").assertHasClickAction()\ncomposeRule.onNodeWithText(\"提交订单\").performClick()\n\n// 价格行被父节点合并时，整体断言文本，子节点用非合并树检查\ncomposeRule.onNodeWithTag(\"price-row\")\n    .assertTextContains(\"¥128.00\")\n\ncomposeRule.onNodeWithTag(\"price-row\", useUnmergedTree = true)\n    .onChildren()\n    .assertCountEquals(2)\n",
      },
      {
        type: "p",
        text: "onNodeWithText 匹配的是语义文本，不是屏幕上的像素文字；如果文本被拆成多个 AnnotatedString 片段，匹配可能失败，需要用 substring 或合并后的节点。onNodeWithTag 依赖 testTag，只应在没有稳定用户可见标识时使用，因为 testTag 对用户不可见，改文案不会让它失败，改结构却会。onNodeWithContentDescription 面向图标按钮这类没有可见文本的控件，它匹配的是读屏朗读的内容。三者可以组合：hasText、hasContentDescription、hasClickAction 作为 matcher 叠加，比在大量节点里逐个查找更精确。",
      },
      {
        type: "h",
        text: "断言与动作",
      },
      {
        type: "table",
        headers: ["目标", "API", "说明"],
        rows: [
          ["是否显示", "assertIsDisplayed", "受视口、裁剪与透明度影响"],
          ["文本内容", "assertTextEquals 或 assertTextContains", "合并节点可能包含多段文本"],
          ["是否可点击", "assertHasClickAction", "检查语义动作而非视觉样式"],
          ["点击", "performClick", "直接调用语义动作"],
          ["手势", "performTouchInput", "注入真实触摸事件序列"],
          ["节点数量", "assertCountEquals", "配合 onAllNodes 使用"],
        ],
      },
      {
        type: "p",
        text: "performClick 与 performTouchInput 的区别常被忽略。performClick 直接调用语义树上的点击动作，不产生真实触摸事件，因此它能验证「这个节点是否注册了正确的点击语义」，但验证不了触摸目标大小、手势冲突与滑动拦截。performTouchInput 注入真实事件序列，能覆盖手势与命中测试，但更慢也更脆。多数行为测试用 performClick 就够，涉及拖拽、长按、嵌套滚动时再用 performTouchInput。断言显示状态时，assertIsDisplayed 会考虑节点是否在视口内、是否被裁剪；一个在 LazyColumn 里尚未组合的项，需要先滚动到可见位置再断言，而不是直接判断不存在。断言还要区分「存在」与「可见」：节点在语义树里但被裁剪到屏幕外时，assertIsDisplayed 会失败，这往往是布局问题而不是查找问题。先看可见性，再看内容，排查顺序更省时间。",
      },
      {
        type: "h",
        text: "测试标签与可维护性",
      },
      {
        type: "list",
        items: [
          "用文案定位，改文案就大面积失败",
          "用 testTag 定位，结构改了却静默通过",
          "断言实现细节，例如内部节点层级",
          "只为测试加 contentDescription，污染读屏",
          "不区分合并树与非合并树，查找随机失败",
          "一个测试覆盖整页，失败无法定位",
          "异步内容未等待就直接断言",
          "测试之间共享单例状态",
        ],
      },
      {
        type: "p",
        text: "定位策略要分层。用户可见且稳定的文案优先，例如「提交订单」；图标按钮用内容描述；复杂列表项用业务 id 生成 testTag，例如 item-42。不要把 testTag 写成位置序号，列表顺序一变就全错。断言要面向用户可感知的结果：文本出现、按钮可点、错误提示可见，而不是某个内部 State 的值。一个测试只验证一条行为，失败时才能快速定位。对于异步内容，先用 waitUntil 等到节点出现，再断言内容，顺序反了就会偶发失败。非合并树适合调试与精确断言，但不要把整页测试都建立在它上面，否则测试会与内部结构强耦合，重构时大面积失败。为测试专门添加的语义属性如果不能被用户感知，就只是测试钩子，不能算无障碍改进。最后，语义测试与截图测试互补：语义管网关行为与可访问性，截图管视觉回归，两者都不要试图替代对方。把关键流程的语义测试放在 PR 流水线，把全量遍历放到夜间任务，是控制时长的常见做法；失败时保留语义树快照，能显著缩短定位时间。每个用例只保留一个失败原因，排错时才能一眼看出是查找、时机还是内容问题。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "查找失败时先打印语义树",
        text: "调用 onRoot().printToLog 打印语义树，比反复猜测合并规则快得多。输出会显示每个节点的文本、描述、动作与合并边界，是调试测试与无障碍问题的第一手材料。",
      },
    ],
    interview: [
      {
        q: "语义树是什么？测试与无障碍为什么共用它？",
        level: "高频",
        a: "语义树是 Compose 在组合之后生成的辅助结构，描述每个节点对外的文本、描述、角色、状态与动作。测试框架通过它查找与操作节点，TalkBack 通过它朗读与执行动作。共用同一棵树意味着语义测试写得好，往往也能发现无障碍问题；反过来，读屏读不出的内容，测试通常也断言不到。它不是视图树，不包含绘制细节。",
      },
      {
        q: "mergeDescendants 对测试查找有什么影响？",
        level: "高频",
        a: "合并会把子节点的文本、描述与动作收拢到父节点，父节点成为单一可聚焦单元。测试在默认的合并树上用 onNodeWithText 能直接找到这个父节点，但找不到被合并的子节点；需要子节点时用 useUnmergedTree 切换。合并不是丢失，而是重新组织。理解这一点就不会用 testTag 到处打补丁，而是按语义边界设计结构。",
      },
      {
        q: "performClick 与 performTouchInput 分别验证什么？",
        level: "进阶",
        a: "performClick 调用节点的语义点击动作，验证动作是否正确注册、是否指向正确的处理逻辑，速度快且稳定。performTouchInput 注入按下、移动、抬起等真实事件，验证命中区域、手势识别、滑动拦截与长按。前者适合大多数行为断言，后者适合手势与嵌套滚动。两者都通过不代表真机体验一定正确，关键路径仍需人工验证。",
      },
      {
        q: "如何设计稳定又可维护的节点定位策略？",
        level: "进阶",
        a: "优先使用用户可见且稳定的文案，其次是无可见文本控件的内容描述，最后才是 testTag。testTag 用业务 id 而不是位置序号，避免列表顺序变化导致误匹配。定位时叠加 matcher，例如同时要求有文本与点击动作，减少歧义。不要在测试里依赖内部层级或私有状态。定位策略的目标是：重构实现时测试仍然表达用户行为，改文案时能明确知道哪些用例需要同步。",
      },
      {
        q: "语义测试覆盖不到哪些问题？",
        level: "系统",
        a: "它验证不了视觉细节，例如间距、颜色对比度、遮挡与裁切；也验证不了朗读是否连贯、语气是否自然，只能验证文本与描述是否存在。手势的物理体验、动画的流畅度、不同字号下的重排，也超出语义测试范围。这些需要截图测试、真机 TalkBack 走查与人工评审补位。语义测试是行为与可访问性的底线，不是全部。",
      },
      {
        q: "如何让语义测试同时提升无障碍质量？",
        level: "系统",
        a: "把断言写在用户可感知的语义上：标题是否有 heading、按钮是否有角色与状态、错误是否有 liveRegion、图片是否有恰当描述。用 printToLog 审查合并后的朗读文本，而不是只看节点存在。为关键流程补上「读屏能完成操作」的用例，例如用 performSemanticsAction 触发自定义动作。测试与无障碍共享同一棵树，认真写测试就是在给读屏用户铺路。",
      },
    ],
    quiz: [
      {
        q: "合并语义的主要目的是？",
        options: [
          "让读屏把一组内容作为一个单元朗读",
          "减少内存占用",
          "加快绘制速度",
          "隐藏所有子节点",
        ],
        answer: 0,
        explanation:
          "合并把相关文本与动作收拢为一个聚焦单元，减少读屏滑动次数；代价是子节点不再单独可聚焦。",
      },
      {
        q: "assertIsDisplayed 失败，但节点确实在语义树里，最可能的原因是？",
        options: [
          "节点被裁剪或不在视口内",
          "节点没有文本",
          "节点不可点击",
          "节点被合并",
        ],
        answer: 0,
        explanation:
          "显示断言会考虑视口与裁剪；节点存在但不可见时，应先滚动或修正布局，而不是改查找方式。",
      },
      {
        q: "onNodeWithContentDescription 最适合定位？",
        options: [
          "有可见文本的按钮",
          "只有图标的按钮",
          "普通输入框",
          "列表容器",
        ],
        answer: 1,
        explanation:
          "内容描述面向没有可见文本的控件；有文本时优先用文本定位，避免描述与文案不一致。",
      },
    ],
  },
  {
    id: "compose-accessibility-traversal",
    domainId: "jetpack",
    module: "质量与适配",
    title: "无障碍遍历：让朗读顺序与分组符合直觉",
    subtitle: "读屏用户不浏览像素，而是沿着语义树逐条听过去。",
    minutes: 41,
    difficulty: 3,
    tags: ["TalkBack", "mergeDescendants", "traversalIndex", "heading", "liveRegion"],
    keyPoints: [
      "TalkBack 按语义树遍历，顺序由节点结构、几何位置、分组与 traversalIndex 共同决定",
      "mergeDescendants 把子节点合成一个朗读单元，适合展示型卡片，但会吞掉内部独立操作",
      "traversalIndex 只调整同一父节点下的同级顺序，isTraversalGroup 划定局部排序边界",
      "heading、paneTitle 与 liveRegion 提供结构信息，帮助用户跳转与感知动态变化",
      "键盘与开关控制依赖焦点顺序，弹窗要移入焦点并在关闭后归还，触摸可用不代表无障碍可用",
    ],
    sections: [
      {
        type: "p",
        text: "读屏用户不「看」界面，而是按语义树逐个聚焦、逐条朗读。遍历顺序、合并边界与分组决定了他们理解页面的路径。视觉上从左到右、从上到下，在语义树里未必成立：绝对定位、重叠布局、LazyColumn 的复用、以及手动设置的 traversalIndex 都会改变顺序。无障碍遍历做得好，界面在读屏里是一条有逻辑的叙述；做得不好，用户听到的是零散词语的随机排列。更麻烦的是，这类问题在普通截图与语义存在性断言里都看不出来，必须真正用读屏走一遍才会暴露。一个朗读单元可能对应多个视觉元素，也可能只对应一个图标；判断标准是用户是否需要把它当作一个整体来理解。",
      },
      {
        type: "h",
        text: "遍历顺序从哪里来",
      },
      {
        type: "p",
        text: "TalkBack 默认按照语义树中节点的几何位置与组合顺序遍历，大致是从上到下、从左到右，但会被 mergeDescendants、isTraversalGroup 与 traversalIndex 改写。合并后的节点是一个聚焦单元，内部子节点不再单独获得焦点；遍历组划定一个局部范围，组内顺序独立计算。traversalIndex 只影响同一父节点下的同级顺序，不能跨组排序，值越小越靠前。很多人以为设置 traversalIndex 就能全局重排，结果发现跨容器无效。正确做法是先保证布局本身的阅读顺序合理，再用分组与索引修正局部，而不是用索引对抗整个布局。在从右到左的语言里，几何顺序会翻转，硬编码索引更容易出错，结构顺序才是更稳的基础。嵌套滚动容器还会引入遍历组的隐式边界，跨列表与底栏的索引几乎不会按预期生效。",
      },
      {
        type: "code",
        title: "用分组、合并与标题语义组织一张订单卡",
        language: "kotlin",
        code: "Column(Modifier.semantics { isTraversalGroup = true }) {\n    Text(\"订单号 20240617\", Modifier.semantics { heading() })\n\n    Row(Modifier.semantics(mergeDescendants = true) {}) {\n        Text(\"合计\")\n        Text(\"¥128.00\")\n    }\n\n    Button(\n        onClick = onPay,\n        modifier = Modifier.semantics { traversalIndex = 1f },\n    ) {\n        Text(\"去支付\")\n    }\n}\n",
      },
      {
        type: "p",
        text: "heading 让读屏用户按标题跳转，长页面应当给每个区块加标题语义；paneTitle 用于弹窗、抽屉这类独立面板，打开时读屏会先播报面板名称；liveRegion 用于会动态更新的区域，例如倒计时、错误提示、聊天消息，值变化时读屏会主动播报。liveRegion 要慎用，频繁更新会造成连续打断，倒计时可以改为礼貌模式并降低频率，或在用户主动聚焦时才播报。stateDescription 描述开关、选中、进度等状态，和 Role 一起使用能让控件被正确识别。把这些结构信息补齐，比单纯增加 contentDescription 更能提升可理解性。动态状态最好同时提供可聚焦的当前值，让用户主动查询时也能听到，而不是只依赖主动播报。",
      },
      {
        type: "h",
        text: "合并与分组的取舍",
      },
      {
        type: "table",
        headers: ["结构", "语义结果", "适用场景"],
        rows: [
          ["卡片整体 mergeDescendants", "一个聚焦单元", "信息展示型卡片"],
          ["卡片不合并", "多个可聚焦项", "含多个独立操作的卡片"],
          ["isTraversalGroup", "组内独立排序", "表单分区、工具栏"],
          ["traversalIndex", "同级重排", "视觉顺序与语义顺序不一致"],
          ["clearAndSetSemantics", "清空子树语义", "完全自绘控件"],
        ],
      },
      {
        type: "p",
        text: "合并的粒度是遍历设计的核心。一张商品卡片如果整体合并，读屏会一次读出标题、价格、评分与按钮，用户无法单独聚焦「加入购物车」；如果不合并，每个文本都成为一个焦点，用户要滑很多次才能听完一张卡片。合理的做法是：展示型区域合并为一个描述，操作按钮单独保留焦点。用 mergeDescendants 包住描述区域，按钮放在合并范围之外。列表项尤其要注意，LazyColumn 的复用不会改变语义顺序，但会把屏幕外的项从语义树移除，读屏滚动时按需加载。测试里可以用 onAllNodes(hasClickAction()) 统计可聚焦操作数量，验证没有把按钮吞进合并节点。列表项内部的分组要克制，过多的小组会让滑动节奏变得碎片化，用户需要反复确认自己在哪一段。对于可展开的卡片，标题与摘要可以合并，展开后的详情区域应重新成为一个组，避免朗读顺序随展开状态漂移。",
      },
      {
        type: "h",
        text: "焦点、键盘与失败模式",
      },
      {
        type: "list",
        items: [
          "弹窗打开后焦点仍在背景内容",
          "自定义绘制控件没有语义，读屏直接跳过",
          "卡片整体合并，内部按钮无法单独操作",
          "traversalIndex 跨容器设置，完全不生效",
          "动态错误提示没有 liveRegion，用户不知道失败",
          "图标按钮只有图形没有内容描述",
          "焦点顺序与视觉顺序相反，键盘用户迷失",
          "装饰性图片未标记为不可见，朗读冗余",
        ],
      },
      {
        type: "p",
        text: "键盘与开关控制用户依赖焦点顺序，而不是遍历顺序。Compose 的焦点系统与语义树是两套机制，但目标一致：让用户按逻辑移动。弹窗、对话框要把焦点移入并在关闭后归还，否则键盘用户会困在背景里。自定义控件要么用可聚焦的 Modifier 加语义动作，要么用现成的 Button、Switch 等组件，不要只画一个可点击的 Box。装饰性元素应标记为 invisibleToUser，避免读屏朗读无意义的图形。最后要在真机上用 TalkBack 走一遍主流程，语义测试能验证节点与动作，但验证不了朗读是否连贯、分组是否合理，这部分只能靠实际体验。自动化只能覆盖可枚举的语义属性，朗读是否自然、停顿是否合理，仍需人工判断。把无障碍走查纳入发版清单，比事后修复便宜得多，也能让设计阶段就考虑朗读路径。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要用 contentDescription 掩盖结构问题",
        text: "给容器硬写一段长描述，短期能让读屏「读出来」，长期会让所有子节点失去独立操作能力，也让文案与界面脱节。优先用真实的文本、标题、角色与分组表达结构，contentDescription 只用于没有可见文本的控件。",
      },
    ],
    interview: [
      {
        q: "TalkBack 的遍历顺序由什么决定？",
        level: "高频",
        a: "默认由语义树结构、节点的几何位置与组合顺序决定，大致从上到下、从左到右。mergeDescendants 会改变聚焦单元数量，isTraversalGroup 划定局部排序边界，traversalIndex 在同一父节点下重排同级节点。三者叠加，所以「视觉顺序」不等于「朗读顺序」。排查时应先看布局与合并，再用分组与索引修正，而不是一上来就全局设索引。",
      },
      {
        q: "mergeDescendants 应该在什么时候用？",
        level: "高频",
        a: "当一组内容对用户来说是一个整体时使用，例如展示型卡片的标题、摘要与价格，合并后一次读完，避免用户滑很多次。若组内还有独立操作，例如收藏、查看详情，就不要整体合并，应把描述区合并、操作按钮留在合并范围之外。判断标准是「用户是否需要单独聚焦其中某一项」，需要就不要合并。",
      },
      {
        q: "traversalIndex 与 isTraversalGroup 的关系是什么？",
        level: "进阶",
        a: "isTraversalGroup 划定一个分组，组内顺序独立计算；traversalIndex 只在同一父节点或同一组内对同级节点排序，不能跨组。想调整整块区域的位置，应该调整布局结构或分组，而不是给组内节点设一个跨越容器的索引。常见错误是给深层节点设了大范围索引却完全不生效，因为它的同级节点根本不在那个容器里。",
      },
      {
        q: "heading、paneTitle 与 liveRegion 各自解决什么问题？",
        level: "进阶",
        a: "heading 提供标题结构，让用户按标题快速跳转长页面；paneTitle 给弹窗、抽屉等独立面板命名，打开时先播报面板身份；liveRegion 让动态区域的变化被主动播报，适合错误提示与消息。三者都是结构信息，不能替代内容本身。liveRegion 要控制频率，否则会不断打断用户，倒计时这类高频更新应降频或改为聚焦时播报。",
      },
      {
        q: "弹窗打开后读屏与键盘焦点仍在背景，如何修复？",
        level: "系统",
        a: "打开时把焦点移入弹窗的第一个可聚焦元素或面板本身，并把背景内容标记为不可聚焦；关闭时把焦点归还给触发控件。Compose 的 Dialog 与 ModalBottomSheet 多数场景已处理，自定义浮层需要自己管理 FocusRequester 与语义分组。修复后要同时验证 TalkBack 滑动不会跑到背景、键盘 Tab 不会穿透，以及关闭后焦点确实回到原按钮。",
      },
      {
        q: "如何系统排查一个页面的遍历问题？",
        level: "系统",
        a: "先用语义树打印工具看结构与合并边界，确认每个朗读单元的内容是否符合预期；再在真机上用 TalkBack 从顶部滑到底部，记录顺序、重复与遗漏；然后检查弹窗、列表滚动、动态更新三类特殊场景；最后用键盘与开关控制再走一遍。常见修复是调整布局顺序、拆分过度合并、补标题与分组、管理弹窗焦点。遍历问题必须实测，单看代码很难发现。",
      },
    ],
    quiz: [
      {
        q: "isTraversalGroup 的作用是？",
        options: [
          "划定局部遍历范围，组内独立排序",
          "合并组内所有子节点",
          "隐藏装饰元素",
          "给页面设置标题",
        ],
        answer: 0,
        explanation:
          "分组只影响遍历顺序的计算边界，不改变合并；组内仍可各自聚焦。",
      },
      {
        q: "paneTitle 适合用在什么场景？",
        options: [
          "普通段落",
          "弹窗或抽屉等独立面板",
          "图标按钮",
          "列表项",
        ],
        answer: 1,
        explanation:
          "paneTitle 给独立面板命名，打开时读屏先播报面板身份，帮助用户建立上下文。",
      },
      {
        q: "装饰性图片应该如何处理？",
        options: [
          "加一段详细的 contentDescription",
          "标记为不可见或清空语义，避免朗读冗余",
          "设为可聚焦",
          "加 heading 语义",
        ],
        answer: 1,
        explanation:
          "纯装饰元素不承载信息，朗读它只会增加噪音；应标记为不可见，让用户跳过。",
      },
    ],
  },

  {
    id: "compose-accessibility-actions",
    domainId: "jetpack",
    module: "质量与适配",
    title: "无障碍动作：把自定义手势翻译成标准操作",
    subtitle: "触摸能完成的操作，读屏用户也必须能通过语义动作完成。",
    minutes: 36,
    difficulty: 3,
    tags: ["customActions", "Role", "stateDescription", "语义动作", "clearAndSetSemantics"],
    keyPoints: [
      "语义动作是无障碍服务操作界面的标准入口，clickable、toggleable、selectable 都会注册对应动作",
      "自定义手势要用 customActions 暴露为离散动作，并复用与触摸相同的业务逻辑",
      "Role 与 stateDescription 让控件类型和状态可被朗读，禁用与错误也要同步到语义",
      "clearAndSetSemantics 会清空子树语义，只能在完全自绘控件上谨慎使用并补齐所有信息",
      "动作要幂等、可从任意入口触发，触摸、读屏、键盘与测试应共用同一处理函数",
    ],
    sections: [
      {
        type: "p",
        text: "语义动作是无障碍服务操作界面的入口。读屏用户双击，实际触发的是节点上注册的点击动作；开关控制用户选择某个控件，走的也是同一套动作。只要控件通过 Modifier.clickable、toggleable、selectable 或 semantics 注册了动作，TalkBack、键盘与测试就能用一致的方式操作它。反过来，只写 pointerInput 而没有任何语义，触摸能用，读屏用户却完全无法触发。把自定义交互翻译成标准动作，是无障碍适配里收益最高的一步，也是最少被系统化处理的一步。动作契约还包括可用性：禁用、加载中与错误状态都应反映到语义里，否则用户会重复触发一个不会成功的操作。",
      },
      {
        type: "h",
        text: "标准动作从哪里来",
      },
      {
        type: "p",
        text: "Modifier.clickable 会注册点击动作、焦点能力与按压指示；toggleable 注册切换动作与选中状态；selectable 注册选择动作；progressSemantics 注册进度范围。这些语义不是装饰，而是控件的公共契约。使用现成组件时，动作通常已经正确注册，只需要补内容描述与状态描述。自定义组件则要显式声明：在 semantics 块里调用 onClick，返回 true 表示已处理；用 role 告诉读屏这是按钮、开关还是标签页；用 stateDescription 或 toggleableState 描述当前状态。动作的标签要动词化，例如「加入收藏」，而不是「收藏按钮」，读屏会把它读成可执行的操作。如果容器已经用 clickable 注册了动作，就不要再在 semantics 里重复 onClick，否则同一手势可能触发两次，状态被切换两遍。语义动作的返回值表示是否已处理，返回 false 会让服务认为操作失败，并可能在用户重试时重复执行。",
      },
      {
        type: "code",
        title: "自绘控件：注册点击、状态与一个自定义动作",
        language: "kotlin",
        code: "Box(\n    modifier = Modifier\n        .size(48.dp)\n        .clickable(onClickLabel = \"切换收藏\") { favorite = !favorite }\n        .semantics {\n            role = Role.Button\n            contentDescription = \"收藏\"\n            stateDescription = if (favorite) \"已收藏\" else \"未收藏\"\n            customActions = listOf(\n                CustomAccessibilityAction(\"清空收藏\") {\n                    favorite = false\n                    true\n                },\n            )\n        },\n)\n",
      },
      {
        type: "p",
        text: "自定义手势必须暴露为动作。双指旋转、长按拖拽、滑动删除这些交互，触摸用户能完成，读屏用户却无法执行，因为他们操作的是语义动作而不是原始指针事件。做法是用 customActions 提供等价的离散操作，例如「顺时针旋转 15 度」「删除这一项」，并在动作里复用同一段业务逻辑。动作要幂等、可重复执行，且不依赖触摸坐标。不要把整个手势序列硬塞进一个动作，读屏用户需要的是明确的结果，而不是模拟一次拖拽。对于确实无法离散化的交互，提供替代入口，例如编辑面板或菜单项，而不是要求用户切换模式。自定义动作不宜过多，读屏用户需要通过菜单逐项浏览，三到五个以内更容易发现和使用。离散动作的粒度要与用户目标一致，过细会让操作次数膨胀，过粗又失去控制感。",
      },
      {
        type: "h",
        text: "状态、角色与错误",
      },
      {
        type: "table",
        headers: ["语义", "作用", "常见错误"],
        rows: [
          ["role", "声明控件类型", "把按钮写成普通文本"],
          ["stateDescription", "朗读当前状态", "只改颜色不更新语义"],
          ["toggleableState", "开关状态", "自绘开关未注册"],
          ["error", "标记错误", "错误只显示在下方文本"],
          ["progressBarRangeInfo", "进度范围", "进度条没有总量"],
          ["disabled", "禁用状态", "视觉禁用但仍可点击"],
        ],
      },
      {
        type: "p",
        text: "状态必须同步到语义。自绘开关只改颜色，读屏用户听到的仍是「按钮」，不知道当前是开还是关；自定义进度条不注册范围，读屏只能读出一个百分比数字，无法判断总量。错误提示要同时设置 error 语义与 liveRegion，让用户在提交失败时立刻听到原因，而不是靠视觉寻找红字。禁用状态要用 enabled = false 或 disabled 语义，而不是只把颜色调淡、在点击回调里提前返回；后者在读屏里仍是可操作控件，用户会反复尝试。角色与状态描述要遵循平台惯例，自定义角色名不会让读屏更聪明，只会让它读出一个陌生的词。错误语义要与视觉错误同时出现、同时消失，避免读屏已经播报失败而界面还显示成功。动作执行后要有可感知的反馈，读屏用户看不到颜色变化，只能依赖播报与状态更新。",
      },
      {
        type: "h",
        text: "动作治理与验证",
      },
      {
        type: "list",
        items: [
          "只写 pointerInput，没有任何语义动作",
          "语义动作与触摸逻辑各写一份，行为不一致",
          "动作依赖触摸坐标，读屏调用时崩溃",
          "自定义动作标签是名词，用户不知道会做什么",
          "clearAndSetSemantics 清空后忘记补动作",
          "动作执行后不更新状态描述",
          "禁用只改颜色，语义仍可点击",
          "弹窗关闭后焦点未归还",
        ],
      },
      {
        type: "p",
        text: "动作逻辑要收敛到一处。触摸、读屏、键盘、测试最终都应该调用同一个函数，而不是各写一套分支；否则很容易出现「触摸能收藏、读屏不能」或「读屏能删除、触摸要长按」的割裂。semantics 里的 onClick 与 Modifier.clickable 不要重复注册同一个行为，前者用于完全自绘控件，后者用于常规可点击容器。clearAndSetSemantics 会清空整棵子树的语义，只在完全自绘、且你准备自己补齐所有动作与描述时使用；用在普通布局上，会把内部按钮与文本一起抹掉。验证时既要用 performSemanticsAction 调用动作，也要在真机上用 TalkBack 双击，确认朗读与结果一致。验证矩阵至少覆盖触摸、读屏、键盘与开关控制四种输入，任何一种缺失都可能藏着一个不可达的操作。把无障碍动作纳入组件库，而不是每个页面各写一遍，能显著降低遗漏率。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "clearAndSetSemantics 不是万能修复",
        text: "它解决的是「子树语义太吵」，代价是「子树语义全没了」。如果内部还有按钮、链接或输入框，清空后它们对读屏用户彻底消失。优先用合并与分组控制噪音，只有在自绘控件里才整体接管语义，并逐一补齐动作、角色与状态。",
      },
    ],
    interview: [
      {
        q: "语义动作是什么？Modifier.clickable 注册了哪些能力？",
        level: "高频",
        a: "语义动作是暴露给无障碍服务的标准操作接口，读屏与开关控制通过它触发点击、切换、选择、滚动等行为。clickable 不只注册点击动作，还提供焦点能力、按压状态与点击标签，使控件能被 TalkBack 聚焦并双击触发。如果只写 pointerInput，触摸事件能工作，但语义树里没有动作，读屏用户无法操作。",
      },
      {
        q: "自定义手势如何让读屏用户也能完成？",
        level: "高频",
        a: "用 customActions 把连续手势拆成离散、语义明确的操作，例如「顺时针旋转 15 度」「放大一档」「删除这一项」，每个动作复用同一段业务逻辑，不依赖触摸坐标。动作标签要动词化，执行后更新状态描述。无法合理离散化的交互，要提供替代入口，例如编辑面板或菜单，而不是要求读屏用户切换模式。",
      },
      {
        q: "stateDescription 与 Role 为什么重要？",
        level: "进阶",
        a: "Role 告诉读屏这是什么控件，按钮、开关、标签页的朗读方式与提示不同；stateDescription 告诉用户当前状态，例如已选中、已收藏、进度一半。只靠视觉样式表达状态，读屏用户无法得知操作是否生效。两者要与真实状态同步，不能写死，也不能只在初始化时设置一次。角色应遵循平台惯例，自定义名称只会增加理解成本。",
      },
      {
        q: "clearAndSetSemantics 的风险是什么？",
        level: "进阶",
        a: "它会清空当前节点及其子树的全部语义，只保留你重新声明的内容。用在包含按钮、链接或输入框的普通布局上，这些子控件会对读屏用户彻底消失，也无法被聚焦。它适合完全自绘、且你愿意接管所有描述、动作与状态补偿的控件。使用前应确认没有可交互子节点，使用后逐一补齐角色、状态与动作，并用真机验证。",
      },
      {
        q: "如何保证触摸、读屏与测试走同一套动作逻辑？",
        level: "系统",
        a: "把动作收敛成一个可复用的处理函数，触摸的 clickable、语义的 onClick、自定义动作与测试调用都指向它，避免各写分支。动作应幂等、不依赖坐标与手势中间态，执行后统一更新状态。测试用 performSemanticsAction 验证动作注册与结果，真机用 TalkBack 双击验证朗读与反馈。两条路径都通过，才能说明动作契约是一致的。",
      },
      {
        q: "如何验证一个页面的无障碍动作是否完整？",
        level: "系统",
        a: "先枚举所有可交互元素，确认每个都有语义动作、角色、状态与可读名称；再用 performSemanticsAction 逐个触发并断言结果；最后在真机上用 TalkBack 与开关控制走完整流程，检查朗读、焦点、禁用与错误提示。重点看自绘控件、手势交互与弹窗。动作完整不等于体验良好，还要确认标签可理解、状态及时更新、失败有反馈。",
      },
    ],
    quiz: [
      {
        q: "Modifier.toggleable 会注册什么？",
        options: [
          "切换动作与选中状态",
          "只注册长按",
          "只注册滚动",
          "只改变颜色",
        ],
        answer: 0,
        explanation:
          "toggleable 让控件可切换并被读屏识别状态；只改颜色不会产生切换语义。",
      },
      {
        q: "自定义无障碍动作的标签应该怎么写？",
        options: [
          "名词，例如「收藏按钮」",
          "动词，描述结果，例如「加入收藏」",
          "越短越好，例如「A」",
          "统一使用英文",
        ],
        answer: 1,
        explanation:
          "读屏会把标签读成可执行操作，动词加结果最易理解；名词标签会让用户不知道会发生什么。",
      },
      {
        q: "禁用按钮时，除了视觉变淡还应做什么？",
        options: [
          "在点击回调里直接 return",
          "设置 enabled=false 或 disabled 语义",
          "从语义树移除节点",
          "把透明度设为 0",
        ],
        answer: 1,
        explanation:
          "只改样式或提前返回，读屏仍认为控件可操作；禁用必须同步到语义，用户才不会反复尝试。",
      },
    ],
  },
];

export const JETPACK_PLUS2_E_CHECKS = {
  "compose-animation-graphics": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于 Compose 动画的时间来源，以下说法正确的是？",
      options: [
        "动画由 Choreographer 直接修改 View 的属性",
        "动画值在 withFrameNanos 回调中推进，并写入可观察的 State",
        "动画只在组合阶段推进，布局与绘制不参与",
        "动画时间来自系统墙上时钟，与帧无关",
      ],
      answer: 1,
      explanation:
        "Compose 动画基于帧时钟：协程在 withFrameNanos 拿到帧时间后计算新值并写入 State，读取该 State 的阶段随之失效。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "需要支持动画中途查询当前值、随时 snapTo 并连续切换目标，应该选？",
      options: [
        "animateContentSize",
        "animateFloatAsState",
        "Animatable",
        "Crossfade",
      ],
      answer: 2,
      explanation:
        "Animatable 提供命令式控制与中途读取，能被新动画平滑打断；其余三者都是声明式或内容级动画，无法满足这些操作。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "只改变透明度与位移，希望动画期间不重组也不重新布局，应该用？",
      options: [
        "Modifier.padding 加 animateDpAsState",
        "animateContentSize",
        "Modifier.offset 加 animateDpAsState",
        "Modifier.graphicsLayer 加 animateFloatAsState",
      ],
      answer: 3,
      explanation:
        "graphicsLayer 的变换在绘制阶段生效，读取动画值只触发重绘；offset 与 padding 会进入布局，每帧都要重新测量。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "把动画值读在 graphicsLayer 的 lambda 里，为什么能避免重组？",
      options: [
        "lambda 在绘制阶段执行，读取 State 只让绘制层失效",
        "因为 animateFloatAsState 不会触发任何失效",
        "因为绘制阶段根本不读取 State",
        "因为 graphicsLayer 会缓存整个界面",
      ],
      answer: 0,
      explanation:
        "Compose 的失效分阶段：组合读取触发重组，布局读取触发测量，绘制读取只触发重绘。绘制 lambda 属于最后一层。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "页面进入后台后，无限呼吸动画仍在运行，最合理的处理是？",
      options: [
        "改用 Thread.sleep 控制节奏",
        "保持运行，反正不可见就不耗电",
        "随生命周期停止动画协程，回到前台再恢复",
        "把动画时长调得更长",
      ],
      answer: 2,
      explanation:
        "不可见不等于不耗电，动画仍占用帧与 CPU。应把动画绑定到生命周期，离开页面时取消，回来时按需恢复。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "商品列表滚动时，每个可见项都做缩放与阴影动画，低端机明显掉帧。最有效的改造是？",
      options: [
        "把 LazyColumn 换成 Column 一次性组合",
        "关闭列表的滚动监听",
        "把所有动画时长减半",
        "用 graphicsLayer 承载变换，限制同时动画的项数，并对低端机降级",
      ],
      answer: 3,
      explanation:
        "缩放与阴影应尽量留在绘制层，同时动画的项越多每帧越重；限制并发并降级，才能在中低端机上稳住帧率。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "进入详情页的转场动画从错误位置开始，第一帧明显跳动，最可能的根因是？",
      options: [
        "初始值在首帧之后才写入，动画从默认值起步",
        "没有使用 Crossfade",
        "设备刷新率太高",
        "动画时长太短",
      ],
      answer: 0,
      explanation:
        "动画初始值必须在第一次组合时就正确；若等副作用执行后才设置，首帧会先渲染默认值，再跳到起点。",
    },
  ],
  "compose-animation-transitions": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "同一位置在加载、成功、失败三种内容间切换，并希望各自保留内部状态，应该用？",
      options: [
        "AnimatedVisibility",
        "AnimatedContent 配稳定的 contentKey",
        "Crossfade",
        "animateContentSize",
      ],
      answer: 1,
      explanation:
        "三种状态是不同内容，需要 AnimatedContent 管理进出；contentKey 稳定才能避免每次刷新重播并保留内部状态。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "transitionSpec 中 a togetherWith b 的语义是？",
      options: [
        "b 会反转 a 的方向",
        "a 结束后 b 才开始",
        "a 与 b 并行开始",
        "只保留 b，忽略 a",
      ],
      answer: 2,
      explanation:
        "togetherWith 把进入与退出编排在一起并行执行；需要串行时应使用延迟或分段过渡，而不是改变这个组合子的语义。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "AnimatedContent 的 contentKey 返回每次新建的数据类实例，最可能的后果是？",
      options: [
        "动画自动变成无限循环",
        "退出动画被禁用",
        "编译失败",
        "每次状态更新都重播动画并重置内部状态",
      ],
      answer: 3,
      explanation:
        "内容身份由 key 判定，新实例意味着新内容，框架会销毁旧内容、重播进入动画，滚动位置等状态也随之丢失。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "SizeTransform 的 clip 参数控制什么？",
      options: [
        "是否裁剪子节点的点击区域",
        "是否缓存动画期间的位图",
        "是否启用硬件加速",
        "动画期间是否裁剪超出边界的内容",
      ],
      answer: 3,
      explanation:
        "clip 决定尺寸过渡时是否裁剪超出目标边界的内容；不裁剪可能溢出到相邻区域，裁剪则可能切掉阴影与焦点环。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "共享元素动画没有生效，最先应该检查什么？",
      options: [
        "是否使用了 Crossfade",
        "设备是否支持硬件加速",
        "两端 key 是否匹配、是否在同一作用域且已完成布局",
        "动画时长是否大于 300 毫秒",
      ],
      answer: 2,
      explanation:
        "共享元素依赖作用域、key 匹配与两端已布局；任一条件缺失都会退回硬切，与时长和硬件加速无关。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "用户快速连点切换筛选条件，内容动画来回跳。最合理的改造是？",
      options: [
        "禁用所有点击直到动画结束",
        "把动画时长调到两秒",
        "每次点击都启动一个新动画并叠加",
        "以目标状态为准，取消旧动画并合并快速输入",
      ],
      answer: 3,
      explanation:
        "状态驱动应以最新目标为准，旧过渡被取消而不是叠加；合并快速输入能避免中间状态排队造成来回跳。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "从详情返回列表，共享图片先消失再出现在原位置，最可能的根因是？",
      options: [
        "目标列表项尚未布局完成就启动共享动画",
        "返回手势没有注册",
        "动画时长太短",
        "图片尺寸太大",
      ],
      answer: 0,
      explanation:
        "共享动画需要两端节点都已布局；列表项还没回到可见位置就启动，找不到匹配节点，只能先隐藏再硬切。",
    },
  ],
  "compose-test-clock": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "autoAdvance 设为 false 后，performClick 触发了动画，下一步断言仍是旧值，应该？",
      options: [
        "把断言改成 sleep 一秒",
        "先 advanceTimeByFrame 启动动画，再按需推进时间",
        "重新创建 ComposeTestRule",
        "把 autoAdvance 改回 true 再断言中间态",
      ],
      answer: 1,
      explanation:
        "关闭自动推进后时钟不会自己走，点击只注入事件；需要显式推进帧与时间，动画值才会更新。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "advanceTimeBy 与 advanceTimeByFrame 的区别是？",
      options: [
        "后者会重启应用",
        "两者完全等价",
        "前者推进指定时间并执行到期帧，后者只推进一帧",
        "前者只推进一帧，后者推进一秒",
      ],
      answer: 2,
      explanation:
        "advanceTimeBy 适合按语义时间推进并执行这段时间内到期的工作；advanceTimeByFrame 精确到单帧，适合逐帧观察。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "等待网络请求返回后界面出现某个节点，最稳的等待方式是？",
      options: [
        "连续调用 waitForIdle",
        "把测试超时调到十分钟",
        "Thread.sleep 固定毫秒",
        "composeRule.waitUntil 轮询条件并设置超时",
      ],
      answer: 3,
      explanation:
        "waitUntil 在轮询之间推进时钟并在条件成立时返回，带超时能快速失败；固定睡眠只是把不确定性换成更长的等待。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "页面含无限骨架动画，waitForIdle 一直超时，根本原因是？",
      options: [
        "无限动画让空闲状态永远不成立",
        "没有申请网络权限",
        "动画时长超过 16 毫秒",
        "测试框架的 bug",
      ],
      answer: 0,
      explanation:
        "空闲意味着没有待处理帧，无限动画每帧都安排下一帧，因此永远不会空闲；应关闭自动推进或替换成静态内容。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "LaunchedEffect 中的 delay 与 Compose 的 mainClock 是什么关系？",
      options: [
        "delay 不受任何时钟影响",
        "它们是完全相同的机制",
        "两套机制，注入测试调度器才能让协程与帧时钟一起受控",
        "mainClock 会强制中断所有协程",
      ],
      answer: 2,
      explanation:
        "mainClock 控制帧，delay 由协程调度器控制；只有把调度器注入为测试调度器，虚拟时间才会与帧时钟协同推进。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "需要验证展开动画进行到一半时的中间态，最合理的做法是？",
      options: [
        "只断言动画结束后的最终状态",
        "把动画时长改成 0 再断言",
        "Thread.sleep 一半时长后断言",
        "关闭 autoAdvance，推进到语义上的中间时间点再断言",
      ],
      answer: 3,
      explanation:
        "可控时钟能稳定停在中间时间点；真实睡眠受负载影响，无法保证停在同一帧。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "同一用例本地稳定、CI 偶发超时，优先排查什么？",
      options: [
        "真实 sleep、真实调度器与无限动画",
        "设备屏幕分辨率",
        "断言使用的字符串长度",
        "测试文件的行数",
      ],
      answer: 0,
      explanation:
        "CI 与本地最大的差异是时间与调度：固定睡眠在慢机器上不够、真实调度器不受控、无限动画让空闲等待失效，这三类最可疑。",
    },
  ],
  "compose-test-semantics": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "文本明明在卡片里，onNodeWithText 却找不到，最可能的原因是？",
      options: [
        "文本颜色太浅",
        "文本被父节点合并，需要非合并树或改断言目标",
        "设备没有安装字体",
        "测试没有申请存储权限",
      ],
      answer: 1,
      explanation:
        "合并会把子节点文本收拢到父节点；默认树中该文本不再是独立节点，查找自然失败，应改用非合并树或断言父节点。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "onNodeWithText 匹配的是什么？",
      options: [
        "视图层级中的 TextView 实例",
        "屏幕上的像素文字",
        "语义树中的文本属性",
        "资源 id",
      ],
      answer: 2,
      explanation:
        "它读取语义节点的文本属性，而不是做图像识别；因此文本被拆分、合并或替换都会影响匹配结果。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "需要验证拖拽手势与嵌套滚动是否冲突，应该用？",
      options: [
        "assertHasClickAction",
        "onNodeWithTag",
        "performClick",
        "performTouchInput",
      ],
      answer: 3,
      explanation:
        "只有真实触摸事件序列才能覆盖命中测试、手势识别与滚动拦截；语义点击不会产生这些交互。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "LazyColumn 中尚未滚动到的项，断言其不存在为什么不合理？",
      options: [
        "因为未组合的项本来就不在语义树，应先滚动到可见再断言",
        "因为文本一定被合并",
        "因为测试不能访问列表",
        "因为 LazyColumn 不支持语义",
      ],
      answer: 0,
      explanation:
        "懒加载只组合可见项，屏幕外的项不在语义树中；不滚动就断言不存在，会把「未加载」误判为「不存在」。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "testTag 的正确用途是？",
      options: [
        "标记节点是否可点击",
        "替代 contentDescription 供读屏朗读",
        "仅用于测试定位，不进入用户可感知的朗读",
        "作为文本显示在界面上",
      ],
      answer: 2,
      explanation:
        "testTag 是测试专用语义，不参与读屏朗读；面向用户的描述应使用文本或 contentDescription。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "按钮的语义点击测试通过，但真机点击无响应，优先检查什么？",
      options: [
        "是否使用了深色主题",
        "测试设备的系统版本",
        "屏幕刷新率",
        "语义动作与触摸逻辑是否指向同一处理函数",
      ],
      answer: 3,
      explanation:
        "语义动作与触摸逻辑各写一份时，很容易只修好其中一条路径；两者应共用同一处理函数，才能保证行为一致。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "语义测试全绿，但视障用户听不到优惠金额，最可能的原因是？",
      options: [
        "优惠金额的颜色太浅",
        "设备音量太小",
        "没有申请通知权限",
        "测试没有断言合并后的朗读内容，只验证了节点存在",
      ],
      answer: 3,
      explanation:
        "节点存在不等于读屏能读到；合并边界与描述内容才决定朗读结果，测试应审查合并后的语义文本。",
    },
  ],
  "compose-accessibility-traversal": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "TalkBack 的遍历顺序主要由什么决定？",
      options: [
        "只有代码书写顺序",
        "语义树结构、几何位置、分组与 traversalIndex 共同决定",
        "只有屏幕分辨率",
        "只有主题颜色",
      ],
      answer: 1,
      explanation:
        "默认按结构与位置遍历，合并改变聚焦单元，分组与索引改写局部顺序；视觉顺序不等于朗读顺序。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一张商品卡片含标题、价格与「加入购物车」按钮，合理的语义结构是？",
      options: [
        "只给卡片设置一段 contentDescription",
        "整张卡片合并为一个节点",
        "描述区域合并，按钮单独保留焦点",
        "所有文本都不合并，逐条朗读",
      ],
      answer: 2,
      explanation:
        "展示信息合并可以减少滑动次数，按钮必须独立聚焦才能被单独操作；整体合并会让按钮消失。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "traversalIndex 的作用范围是？",
      options: [
        "跨页面的所有节点",
        "只对标题节点生效",
        "整个应用全局",
        "同一父节点或同一遍历组内的同级节点",
      ],
      answer: 3,
      explanation:
        "它只重排同级节点，不能跨容器；跨组排序需要调整布局或分组结构。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "倒计时每秒更新，直接设置 liveRegion 的主要风险是？",
      options: [
        "读屏被高频播报不断打断",
        "颜色对比度下降",
        "节点从语义树消失",
        "倒计时会停止",
      ],
      answer: 0,
      explanation:
        "liveRegion 会在内容变化时主动播报，每秒一次会持续打断用户；应降频或改为用户聚焦时播报。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "弹窗打开后键盘焦点仍在背景，正确的处理是？",
      options: [
        "把弹窗改成普通文本",
        "保持现状，用户自己能找到弹窗",
        "打开时把焦点移入弹窗，关闭后归还触发控件",
        "禁用整个应用的焦点",
      ],
      answer: 2,
      explanation:
        "模态内容必须接管焦点，否则键盘与读屏用户会困在背景；关闭后归还焦点才能继续原流程。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "账单列表滚动后读屏顺序错乱，最先应该检查什么？",
      options: [
        "是否开启了深色模式",
        "设备的 CPU 型号",
        "列表项内部的合并与分组，以及是否跨容器设置了 traversalIndex",
        "账单金额的字体大小",
      ],
      answer: 2,
      explanation:
        "滚动复用不会改变语义顺序，错乱通常来自项内过度合并或排序索引超出作用域；先修结构，再谈索引。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "自绘折线图被读屏完全跳过，最合理的补法是？",
      options: [
        "提供整体描述，并把关键数据点暴露为可聚焦语义",
        "把折线图改成图片并隐藏",
        "要求用户使用放大手势",
        "给整张图设置一段超长 contentDescription",
      ],
      answer: 0,
      explanation:
        "图形需要概览与可探索的细节两层信息；只给一段长描述无法查询具体数据点，逐像素朗读也不现实。",
    },
  ],
  "compose-accessibility-actions": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Modifier.clickable 除了点击，还注册了哪些无障碍能力？",
      options: [
        "只注册点击，没有其他能力",
        "点击动作、焦点能力与按压状态",
        "只注册长按",
        "只注册内容描述",
      ],
      answer: 1,
      explanation:
        "clickable 让节点可聚焦、可被 TalkBack 双击触发，并提供按压与点击标签；只写 pointerInput 则没有这些语义。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "双指旋转的自定义手势，最合适的无障碍替代是？",
      options: [
        "在界面上加一行说明",
        "要求用户改用单指",
        "用 customActions 提供顺时针、逆时针等离散动作",
        "把旋转角度显示在文本里",
      ],
      answer: 2,
      explanation:
        "读屏用户无法执行多点手势，需要离散、语义明确的动作，并复用同一套旋转逻辑。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "自绘开关只把颜色从灰改成绿，读屏最可能的问题是？",
      options: [
        "完全无法聚焦",
        "颜色对比度不足",
        "朗读速度变慢",
        "仍读成普通按钮，不知道当前开关状态",
      ],
      answer: 3,
      explanation:
        "视觉状态没有同步到 stateDescription 或 toggleableState，读屏只能按角色朗读，无法告知开关状态。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "把 clearAndSetSemantics 用在包含按钮的普通布局上，后果是？",
      options: [
        "子树语义被清空，按钮对读屏消失",
        "只会清空文本，不影响按钮",
        "布局会重新测量",
        "按钮会自动获得新的语义",
      ],
      answer: 0,
      explanation:
        "它清空当前节点及子树的语义；内部按钮、链接与输入框都会失去焦点与动作，除非逐一重新声明。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "触摸、读屏与测试的动作逻辑应该如何组织？",
      options: [
        "只在测试里实现",
        "各自实现，互不干扰",
        "收敛到同一处理函数，保证行为一致",
        "只在触摸路径实现，读屏走默认行为",
      ],
      answer: 2,
      explanation:
        "多套分支容易出现某条路径行为缺失或不一致；统一处理函数并保持幂等，才能让所有入口得到相同结果。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "地图的双指缩放读屏用户无法使用，最合理的改造是？",
      options: [
        "把地图截图后显示",
        "要求用户使用外接键盘",
        "关闭地图的双指手势",
        "提供放大、缩小等自定义动作，并复用同一套缩放逻辑",
      ],
      answer: 3,
      explanation:
        "离散动作能让读屏用户完成同一目标；复用缩放逻辑可避免触摸与无障碍两条路径行为不一致。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "performSemanticsAction 通过，但真机 TalkBack 双击无反应，优先检查什么？",
      options: [
        "设备的屏幕尺寸",
        "是否使用了深色主题",
        "动画时长是否为零",
        "动作是否注册在可聚焦节点上，且未被 clearAndSetSemantics 清除",
      ],
      answer: 3,
      explanation:
        "测试可以直接调用动作，读屏则要求节点可聚焦且语义未被清空；两者路径不同，注册位置与清空操作最可疑。",
    },
  ],
};

export const JETPACK_PLUS2_E_CAPSTONES = {
  "compose-animation-graphics": {
    title: "场景：商品详情转场在低端机上掉帧",
    scenario:
      "详情页从列表卡片放大进入：卡片同时做位移、缩放、圆角与阴影动画，图片淡入，价格数字滚动，底部购买栏上滑。旗舰机上流畅，低端机进入动画掉到 20fps，列表滚动时也出现卡顿。团队先把所有动画时长翻倍，结果卡顿变成更长时间的卡顿；又给每个动画加延迟错峰，观感更差，用户觉得页面在分批加载。",
    questions: [
      {
        q: "对掉帧根因最完整的判断是？",
        options: [
          "图片分辨率不够",
          "低端机 GPU 太弱，无法优化",
          "多个布局阶段动画叠加，阴影与圆角每帧重绘，且同时动画的元素过多",
          "动画时长太短导致跳帧",
        ],
        answer: 2,
        explanation:
          "位移、缩放若走布局阶段会逐帧测量，阴影与圆角增加绘制成本，多元素同时动画进一步放大每帧开销。",
      },
      {
        q: "针对低端机掉帧，最合理的改造方案是？",
        options: [
          "删除所有动画，只保留页面跳转",
          "把详情页改成 WebView",
          "把所有动画时长翻倍，让每帧变化更小",
          "合并为 graphicsLayer 变换，按重要性错峰，并对低端机缩短或跳过非关键动画",
        ],
        answer: 3,
        explanation:
          "先把变换留在绘制层，再控制并发与时长；降级保留关键反馈，比全删或全放慢更平衡。",
      },
      {
        q: "验证改造是否有效，最有价值的做法是？",
        options: [
          "按设备档位采集帧率与掉帧率，验证关闭动画后的可用性，并做灰度对照",
          "只在高配机上跑一遍",
          "把动画时长固定为 300 毫秒",
          "只看产品经理的主观感受",
        ],
        answer: 0,
        explanation:
          "分层帧率能证明性能收益，关闭动画验证功能不依赖动画，灰度对照排除大盘波动。",
      },
    ],
  },
  "compose-animation-transitions": {
    title: "场景：订单列表与详情的共享图片闪烁",
    scenario:
      "订单列表点击卡片进入详情，图片用共享元素放大；返回时图片先消失再出现在列表原位置。快速切换筛选标签时，内容动画来回跳，偶尔停在中间状态。设计还要求开启系统「移除动画」时页面仍能正常切换，但当前返回逻辑依赖共享动画结束回调才恢复列表滚动位置。",
    questions: [
      {
        q: "返回时共享图片闪烁，最可能的根因是？",
        options: [
          "动画时长大于 300 毫秒",
          "图片缓存未命中",
          "列表项尚未布局完成就启动返回共享动画，找不到匹配节点",
          "返回手势没有注册",
        ],
        answer: 2,
        explanation:
          "共享动画要求两端节点已布局；列表还没滚回可见位置时启动，只能先隐藏再硬切。",
      },
      {
        q: "快速切换筛选标签导致内容动画来回跳，最合理的修复是？",
        options: [
          "禁用标签点击直到动画结束",
          "把动画时长改成两秒",
          "每次点击都叠加一个新动画",
          "以最新目标状态为准，取消旧过渡，并给内容稳定的 contentKey",
        ],
        answer: 3,
        explanation:
          "状态驱动应只保留最新目标，旧过渡被取消；稳定 key 避免把同一内容误判为新内容而重播。",
      },
      {
        q: "要满足「移除动画」设置，改造方向应是？",
        options: [
          "让导航、状态恢复与滚动位置不依赖动画回调，动画关闭时直接切换",
          "把动画时长改为 1 毫秒",
          "检测到设置后禁止进入详情页",
          "只在设置里隐藏动画开关",
        ],
        answer: 0,
        explanation:
          "动画只能影响过程，不能承载业务结果；返回与状态恢复应在动画之外完成，关闭动画时同样正确。",
      },
    ],
  },
  "compose-test-clock": {
    title: "场景：结算页动画测试在 CI 上偶发失败",
    scenario:
      "结算页展开优惠面板的动画时长 400ms，测试用 Thread.sleep(500) 后断言面板高度；本地稳定，CI 上约十分之一失败。页面还有无限骨架屏，等待空闲时常超时；优惠计算通过真实网络请求返回，偶尔还会拿到不同的金额。团队打算把 sleep 调到 1500ms，并给断言加一个范围容忍。",
    questions: [
      {
        q: "CI 偶发失败最可能的组合原因是？",
        options: [
          "断言使用了中文字符串",
          "测试代码行数太多",
          "真实睡眠、无限动画与真实网络共同引入了不可控时间",
          "CI 机器的屏幕太小",
        ],
        answer: 2,
        explanation:
          "三者分别破坏等待确定性、空闲判定与数据确定性；调大睡眠只会降低频率，不会消除不确定性。",
      },
      {
        q: "针对 CI 不稳定，最合理的改造方案是？",
        options: [
          "删除所有动画断言",
          "只在本地运行该测试",
          "把 sleep 调到 1500ms",
          "用 mainClock 控制动画时间，注入假数据与测试调度器，骨架屏替换为静态内容",
        ],
        answer: 3,
        explanation:
          "时钟、数据与调度器都受控后，测试才可复现；无限动画替换为静态内容能从根上解决空闲超时。",
      },
      {
        q: "如何验证改造后的测试足够稳定？",
        options: [
          "重复运行统计失败率，设置合理超时，并断言最终状态与关键中间态",
          "把超时调到十分钟",
          "只断言节点存在，不断言内容",
          "跑一次通过即可",
        ],
        answer: 0,
        explanation:
          "重复运行能暴露低概率竞态，超时用于快速失败，最终状态与中间态结合才能兼顾稳定性与覆盖。",
      },
    ],
  },
  "compose-test-semantics": {
    title: "场景：语义测试全绿，读屏却读不出优惠",
    scenario:
      "结算页的语义测试全部通过：按钮能找到、能点击、文本能断言。上线后视障用户反馈，读屏只会读「提交订单」，听不到优惠金额与过期时间。优惠行由多个 Text 组成，父容器设置了 mergeDescendants；测试用 testTag 定位到父节点，只断言了按钮存在与可点击，没有检查合并后的朗读文本。",
    questions: [
      {
        q: "测试全绿但读屏缺失信息，根本原因是？",
        options: [
          "没有申请通知权限",
          "测试设备没有安装 TalkBack",
          "测试只验证节点存在与动作，没有验证合并后的语义文本",
          "优惠金额的颜色太浅",
        ],
        answer: 2,
        explanation:
          "语义测试的断言范围决定了它能发现什么；只断言按钮存在，就不会发现描述被合并吞掉或缺少语境。",
      },
      {
        q: "最合理的修复方向是？",
        options: [
          "给父容器写一段很长的 contentDescription",
          "把优惠信息改成图片",
          "删掉 mergeDescendants，让所有文本都可聚焦",
          "按信息层次拆分合并边界，补齐描述、标题与状态，并让按钮独立聚焦",
        ],
        answer: 3,
        explanation:
          "既不能整体合并吞掉细节，也不能全部拆散增加滑动负担；按展示与操作分层，才能兼顾朗读与操作。",
      },
      {
        q: "验证修复是否有效，最可靠的方法是？",
        options: [
          "打印语义树审查朗读内容，并在真机上用 TalkBack 走完整流程",
          "把字体调大观察布局",
          "统计按钮点击次数",
          "只看测试是否通过",
        ],
        answer: 0,
        explanation:
          "语义树能确认暴露了什么，真机读屏能确认实际朗读是否连贯、顺序是否合理，两者缺一不可。",
      },
    ],
  },
  "compose-accessibility-traversal": {
    title: "场景：银行账单页的朗读顺序错乱",
    scenario:
      "账单页用绝对定位叠放趋势图与摘要卡，读屏先读底部按钮再读顶部标题；每张账单卡整体合并，卡内的「查看详情」无法单独聚焦；打开筛选弹窗后焦点仍在背景，倒计时每秒播报一次。团队打算给所有节点设置 traversalIndex，把顺序强行重排成视觉顺序。",
    questions: [
      {
        q: "朗读顺序错乱的主要原因是？",
        options: [
          "没有使用深色模式",
          "手机性能不足",
          "布局与语义结构不一致、卡片过度合并、弹窗焦点未管理、liveRegion 滥用",
          "字体太小",
        ],
        answer: 2,
        explanation:
          "遍历顺序来自结构与分组，卡片合并吞掉操作，弹窗与动态播报是独立问题；需要分别修复。",
      },
      {
        q: "对 traversalIndex 方案最准确的评价是？",
        options: [
          "会让读屏停止工作",
          "只影响键盘，不影响读屏",
          "能解决所有顺序问题",
          "只能在同级内重排，无法跨容器；应先修布局与分组",
        ],
        answer: 3,
        explanation:
          "索引作用域有限，用它对抗整体布局会失效；先让结构合理，再用索引修正局部，才是可持续做法。",
      },
      {
        q: "验证账单页无障碍体验，最重要的动作是？",
        options: [
          "用 TalkBack 从顶部滑到底部，覆盖滚动、弹窗与动态更新，并用键盘复核焦点",
          "只检查颜色对比度",
          "统计页面加载时间",
          "只跑语义存在性测试",
        ],
        answer: 0,
        explanation:
          "遍历问题只能在真实朗读路径中暴露；滚动复用、弹窗焦点与高频播报都需要专门走查。",
      },
    ],
  },
  "compose-accessibility-actions": {
    title: "场景：地图手势读屏用户完全用不了",
    scenario:
      "地图支持双指旋转、双指缩放与长按选点，全部用 pointerInput 实现，没有任何语义。读屏用户只能听到「地图」两个字，无法缩放或选点；自绘的比例尺用 clearAndSetSemantics 清空了子树，连单位也读不出；禁用状态的定位按钮只把颜色调淡，读屏仍提示可点击。",
    questions: [
      {
        q: "读屏无法操作地图的根本原因是？",
        options: [
          "设备没有陀螺仪",
          "地图渲染太慢",
          "手势只实现为指针事件，没有暴露语义动作与状态",
          "没有申请定位权限",
        ],
        answer: 2,
        explanation:
          "读屏通过语义动作操作界面，pointerInput 不进入语义树；没有动作，双击与开关控制都无从触发。",
      },
      {
        q: "最合理的改造组合是？",
        options: [
          "给地图加一段超长 contentDescription",
          "把地图做成静态图片",
          "删除所有手势，只保留按钮",
          "用 customActions 提供缩放、旋转、选点等离散动作，补齐角色与状态，禁用改用真实禁用语义",
        ],
        answer: 3,
        explanation:
          "离散动作复用原有逻辑，状态与角色让结果可被朗读；禁用必须同步到语义，否则用户会反复尝试。",
      },
      {
        q: "如何确认改造覆盖了真实使用路径？",
        options: [
          "用 performSemanticsAction 验证动作，再在真机上用 TalkBack 双击与开关控制复核",
          "只检查代码里有没有 customActions",
          "只看崩溃率",
          "只调用 performSemanticsAction",
        ],
        answer: 0,
        explanation:
          "测试能验证动作注册与结果，真机读屏能验证可聚焦、朗读与反馈；两条路径都通过才算完整。",
      },
    ],
  },
};
