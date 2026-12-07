// Native Atlas · Android 客户端工程（domainId: android-app）· 质量与体验扩容（H 组）
// 六个专题：无障碍焦点、自适应列表-详情、Espresso 同步、截图测试、Keystore 加密、网络安全配置。
// 每章 7 个检查：前 5 个对应 keyPoints，后 2 个为综合检查（keyPoint 5/6）。
// 代码为示意，全部使用普通字符串书写，避免模板字面量。

export const ANDROID_APP_PLUS2_H_TOPICS = [
  {
    id: "accessibility-focus",
    domainId: "android-app",
    module: "质量与体验",
    title: "无障碍焦点与语义树：让 TalkBack 读到正确的顺序",
    subtitle: "屏幕阅读器遍历的不是 View 树，而是你补全的语义树。",
    minutes: 40,
    difficulty: 3,
    tags: ["无障碍", "TalkBack", "语义树", "焦点管理", "AccessibilityChecks"],
    keyPoints: [
      "TalkBack 遍历的是 AccessibilityNodeInfo 语义树，节点顺序由可见性、importantForAccessibility 与遍历规则决定，而不是布局文件顺序",
      "可交互节点必须同时暴露角色、名称、状态与操作；装饰性容器应标记为 noHideDescendants 或 clearAndSetSemantics 合并，避免读出噪音",
      "读屏焦点与输入焦点是两套状态：前者由无障碍服务维护，后者由 requestFocus 或 focusRequester 驱动，弹窗关闭后要显式恢复",
      "动态内容用 liveRegion 或 announceForAccessibility 播报，页面切换后把焦点落到新标题，避免焦点停在被移除的节点上",
      "可访问性验收要覆盖 48dp 触控目标、对比度、字体缩放与 TalkBack 实机走查，并用 Espresso AccessibilityChecks 兜住回归",
    ],
    sections: [
      {
        type: "p",
        text: "很多团队把无障碍当成给图片补 contentDescription 的填空题，结果 TalkBack 仍然把商品页读成一片噪音。原因在于屏幕阅读器看到的不是 View 树，而是 ViewRootImpl 通过 AccessibilityInteractionController 翻译出来的 AccessibilityNodeInfo 语义树：节点是否出现、叫什么名字、扮演什么角色、支持哪些动作，全部由这棵树决定。布局文件里的先后顺序、RecyclerView 的复用位置、Compose 的组合层级，都不会自动等于朗读顺序。把语义树当成另一个产品界面来设计，先决定用户应该按什么顺序听到什么，再回到代码里补节点与焦点，问题才会收敛。否则每修一个 contentDescription，只是给噪音换了个说法。",
      },
      {
        type: "h",
        text: "语义树不是 View 树的复印件",
      },
      {
        type: "p",
        text: "一个 View 是否进入语义树，取决于可见性、importantForAccessibility 与父节点的合并策略。importantForAccessibility 设为 no 会隐藏当前节点但保留子节点，noHideDescendants 则把整棵子树一起摘掉；默认的 auto 会让不可点击的容器退出，而把子节点暴露出来。自定义 View 如果只重写 onDraw，系统只能拿到类名和边界，读屏会念出一个没有意义的控件名，因此要在 onInitializeAccessibilityNodeInfo 里补 text、contentDescription、className、可点击与可选中状态以及自定义动作。需要强调的是，contentDescription 是替代文本而不是补充说明：当旁边已经有可读文本时，再给容器加一段描述，用户就会听到两遍。装饰性图片应把 contentDescription 置空并标记 importantForAccessibility=no，让语义树里根本不出现它。自定义 ViewGroup 如果拦截了子节点的语义，要通过 AccessibilityDelegate 或 includeForAccessibility 明确边界，否则父容器会吞掉子按钮。合并容器与子节点的顺序也要在真机上确认，XML 里的先后并不等于语义树的先后。把信息层级写进设计稿，开发实现时才有依据，而不是事后逐屏补标签；层级清楚之后，描述只是补缺口，而不是主结构。",
      },
      {
        type: "code",
        title: "XML 里先做减法：装饰图退出语义树，标题成为朗读锚点",
        language: "xml",
        code: '<LinearLayout\n    xmlns:android="http://schemas.android.com/apk/res/android"\n    android:layout_width="match_parent"\n    android:layout_height="wrap_content"\n    android:orientation="horizontal">\n\n    <ImageView\n        android:id="@+id/cover"\n        android:layout_width="72dp"\n        android:layout_height="72dp"\n        android:contentDescription="@null"\n        android:importantForAccessibility="no" />\n\n    <LinearLayout\n        android:layout_width="0dp"\n        android:layout_height="wrap_content"\n        android:layout_weight="1"\n        android:orientation="vertical">\n\n        <TextView\n            android:id="@+id/title"\n            android:layout_width="match_parent"\n            android:layout_height="wrap_content"\n            android:accessibilityHeading="true"\n            android:textAppearance="?attr/textAppearanceTitleMedium" />\n\n        <TextView\n            android:id="@+id/price"\n            android:layout_width="match_parent"\n            android:layout_height="wrap_content" />\n    </LinearLayout>\n\n    <Button\n        android:id="@+id/buy"\n        android:layout_width="wrap_content"\n        android:layout_height="48dp"\n        android:text="@string/buy" />\n</LinearLayout>',
      },
      {
        type: "h",
        text: "合并、角色与状态",
      },
      {
        type: "table",
        headers: ["场景", "应暴露的语义", "常见错误"],
        rows: [
          ["图标按钮", "role=Button 与动作名", "只写「图标」或复用图片文件名"],
          ["自定义开关", "role=Switch 与开/关状态", "只报「可点击」，不报当前状态"],
          ["可点击列表项", "mergeDescendants 合并标题与价格", "每个子文本都独立可聚焦"],
          ["装饰图片或分割线", "从语义树移除", "contentDescription 写成「图片」"],
          ["动态错误提示", "liveRegion 或主动播报", "只弹 Toast，读屏完全感知不到"],
        ],
      },
      {
        type: "p",
        text: "Compose 把语义树的构建前移到 Modifier 层：semantics 块里的 contentDescription、role、stateDescription、heading 会直接变成节点属性，mergeDescendants=true 会把子节点的文本合并到父节点并让子节点不再单独可聚焦，适合一个可点击的列表项；clearAndSetSemantics 则先清空再写入，适合自定义开关这类需要完全接管朗读内容的控件。合并不是越多越好：把整张卡片合并成一个节点，用户就无法单独操作卡片里的收藏按钮；反过来每个 Text 都独立可聚焦，一个五字段的表单要划五次才能读完。判断标准是用户是否需要单独对某个元素执行动作，需要就保留独立节点，不需要就合并成一句完整的话。角色同样重要，一个用 Box 加 clickable 拼出来的按钮，如果不声明 role=Button，读屏只会说「可点击」，用户不知道它是什么。",
      },
      {
        type: "h",
        text: "焦点顺序与焦点恢复",
      },
      {
        type: "p",
        text: "无障碍焦点与输入焦点是两套状态。输入焦点由 requestFocus 与 focusRequester 驱动，影响键盘和 D-pad；无障碍焦点由 TalkBack 维护，落在 AccessibilityNodeInfo 上，requestFocus 并不会自动把它搬过去。页面跳转后，如果旧节点被移除，焦点通常退回窗口根节点或第一个可聚焦元素，用户会突然从页面中部跳回顶部。正确做法是：跳转前记录触发节点，新页面稳定后把焦点送到标题或首个内容节点，并用 paneTitle 或 announceForAccessibility 播报页面名称。View 体系可用 AccessibilityTraversalAfter 与 AccessibilityTraversalBefore 调整朗读顺序，Compose 用 semantics 的 traversalIndex 调整读屏顺序；focusProperties 与 android:nextFocusForward 服务的是键盘与 D-pad 的焦点图，不能拿来当无障碍顺序。弹窗关闭时优先恢复到触发按钮，触发按钮已不存在时才回退到标题。如果页面里有 WebView 或自绘地图，还要确认它们是否暴露了可遍历的虚拟节点，否则读屏会直接跳过整块内容。底部导航切换 tab 时，除了迁移焦点，还要更新选中状态与页面标题，让用户知道自己到了哪里。对重复进入的列表页，还要在返回时恢复滚动位置，让视觉焦点与读屏焦点落在同一条目。这些细节不会出现在 Lint 报告里，只能靠实机走查发现。把每次走查的录屏存档，回归时能快速对比。",
      },
      {
        type: "h",
        text: "验收：实机走查与自动化",
      },
      {
        type: "p",
        text: "无障碍验收不能只看 Lint。Accessibility Scanner 能发现触控目标小于 48dp、对比度不足、缺少标签；TalkBack 实机走查能发现语义顺序、重复朗读和焦点陷阱；Switch Access 能验证仅用开关设备能否完成主流程。自动化方面，Espresso 的 AccessibilityChecks 会在每次交互后检查节点名称、触控目标与可操作性，Compose 测试可以用语义断言验证 contentDescription 与 role。字体放大到 200%、显示大小调到最大、开启色彩校正，是三个成本很低但很容易暴露截断与重叠的配置。把这些检查放进 CI 的冒烟用例，比发版前临时找人体验更可靠。",
      },
      {
        type: "list",
        items: [
          "图标按钮被读成 image_view_12：补动作名，或 clearAndSetSemantics 后重写语义",
          "列表项被读五遍：父容器 mergeDescendants，子节点不再单独暴露",
          "关闭弹窗后焦点跳回顶部：记录触发节点，dismiss 后恢复无障碍焦点",
          "字体放大后按钮文字截断：高度用 wrap_content，字号用 sp，禁止固定高度",
          "自动化只覆盖主流程：把 AccessibilityChecks 与三种窗口尺寸纳入 CI",
        ],
      },
    ],
    interview: [
      {
        q: "TalkBack 的焦点顺序由什么决定？为什么布局顺序不等于朗读顺序？",
        a: "读屏消费的是 AccessibilityNodeInfo 语义树，树由 ViewRootImpl 结合可见性、importantForAccessibility、合并策略与遍历属性生成。布局声明顺序只是生成输入之一，不可见节点会被剔除，合并会把多个子节点压成一个，AccessibilityTraversalAfter 还会改写顺序。因此要以语义树的实际输出为准，用 TalkBack 走查而不是盯着 XML 推断。",
        level: "高频",
      },
      {
        q: "contentDescription 应该怎么写？什么时候必须置空？",
        a: "它描述的是元素对用户的作用，而不是它长什么样。图标按钮写动作名，例如「收藏」；可点击卡片写整句结果，例如「打开订单 1024」。当相邻文本已经表达了同样信息，或者图片纯装饰时，应置空并让节点退出语义树，否则会重复朗读。不要把文件名、控件类型或「图片」当作描述。",
        level: "高频",
      },
      {
        q: "Compose 的 mergeDescendants 与 clearAndSetSemantics 有什么区别？",
        a: "mergeDescendants 把子节点语义合并到父节点，子节点不再单独可聚焦，适合一个整体可点击的列表项；clearAndSetSemantics 先清空当前节点已有的语义，再写入新的语义，适合完全自绘、需要接管朗读内容的控件。前者做加法，后者做替换。选择时看用户是否需要单独操作子元素，需要就保留独立节点，不需要才合并。",
        level: "进阶",
      },
      {
        q: "页面跳转后如何正确迁移无障碍焦点？为什么 requestFocus 不一定有效？",
        a: "requestFocus 改变的是输入焦点，TalkBack 维护的是无障碍焦点，两者目标不同。正确做法是记录触发节点，在新页面稳定后对标题或首个内容节点执行 ACTION_ACCESSIBILITY_FOCUS，并用 paneTitle 或 announceForAccessibility 播报页面名称。触发节点已被移除时，回退到标题而不是窗口根节点。还要避免在触摸探索关闭时强行抢焦点，影响键盘用户。",
        level: "进阶",
      },
      {
        q: "AccessibilityNodeInfo 是怎么从 View 树生成的？importantForAccessibility 在哪个环节生效？",
        a: "ViewRootImpl 的 AccessibilityInteractionController 在无障碍服务请求节点时，从根 View 向下遍历，调用 View.onInitializeAccessibilityNodeInfo 填充节点，再根据 importantForAccessibility、可见性与父节点裁剪决定是否加入树。no 会移除整棵子树，noHideDescendants 只移除当前节点。自定义 View 必须在该回调里补齐角色、文本、状态与动作，否则默认节点只有类名和边界。",
        level: "系统",
      },
      {
        q: "自定义 View 只重写 onDraw 会缺失什么？应该补哪些信息？",
        a: "只重写 onDraw 时，系统只能推断类名、边界和可点击性，读屏会念出无意义的控件名，也不知道当前状态与可用操作。需要在 onInitializeAccessibilityNodeInfo 里设置 className、contentDescription 或 text、checkable/checked、enabled、actions，并在状态变化时调用 sendAccessibilityEvent。若控件内部还有子区域，应通过 ExploreByTouchHelper 暴露虚拟节点，而不是把整块当成一个黑盒。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "纯装饰性的分割线，最合适的语义处理是？",
        options: [
          "contentDescription 写「分割线」",
          "importantForAccessibility 设为 no，让它不进入语义树",
          "设为可点击，方便用户聚焦",
          "把颜色写进 contentDescription",
        ],
        answer: 1,
        explanation: "装饰元素不承载信息，进入语义树只会增加噪音；置空描述并从语义树移除才是正确做法。",
      },
      {
        q: "一个可点击的列表项包含标题、价格与箭头，希望读屏一次读完并整体可点。应使用？",
        options: [
          "每个子 Text 都设 focusable=true",
          "父节点 semantics(mergeDescendants=true)，点击语义放在父节点",
          "父节点 clearAndSetSemantics，删除所有子节点",
          "把三个文本拼成一个字符串再显示",
        ],
        answer: 1,
        explanation: "合并后父节点成为一个可聚焦的整体，子节点不再单独朗读；点击语义必须与合并后的节点在同一层。",
      },
      {
        q: "弹窗关闭后 TalkBack 焦点跳回页面顶部，最可能的原因是？",
        options: [
          "弹窗没有设置 contentDescription",
          "触发节点被移除或未显式恢复，焦点回退到窗口根节点",
          "页面标题字号太小",
          "TalkBack 只聚焦可点击控件",
        ],
        answer: 1,
        explanation: "无障碍焦点不会随输入焦点自动恢复；触发节点还在就恢复它，不在就聚焦标题并播报。",
      },
    ],
  },
  {
    id: "adaptive-listdetail",
    domainId: "android-app",
    module: "质量与体验",
    title: "自适应列表-详情：断点、选中态与返回栈",
    subtitle: "窗口类别决定导航形态，选中项决定状态归属。",
    minutes: 42,
    difficulty: 3,
    tags: ["自适应布局", "WindowSizeClass", "列表-详情", "折叠屏", "返回栈"],
    keyPoints: [
      "自适应布局的输入是当前窗口的 WindowSizeClass 与 WindowMetrics，不是设备型号；断点变化要在运行时响应而非只在启动时读一次",
      "列表选中项属于导航状态，应放进返回栈或 SavedStateHandle，并保存稳定 id 而不是下标，折叠、旋转、分屏后仍能还原",
      "双栏下详情与列表是兄弟目的地，返回键语义要显式定义：先清空选中还是直接退出，必须与视觉变化一致",
      "SlidingPaneLayout、Activity Embedding 与官方列表-详情脚手架在生命周期、返回栈和转场上的代价不同，不能混用",
      "验证要覆盖折叠态、分屏、桌面窗口缩放与字体放大，不能只截手机与平板两张图",
    ],
    sections: [
      {
        type: "p",
        text: "把手机布局拉宽成平板布局，是最常见的伪适配。真正的列表-详情要回答三个问题：多宽的窗口算双栏，选中项归谁管理，返回键在双栏下意味着什么。Material 3 的 WindowSizeClass 把宽度分成 Compact、Medium、Expanded 三档，600dp 与 840dp 是常用断点，但它只是输入，不是结论：邮箱类应用在 Medium 就可能双栏，表单类应用要到 Expanded 才值得分栏。断点应该由内容决定，而不是由设备型号决定。更关键的是，窗口宽度在分屏、折叠屏展开、桌面窗口拖拽时会在运行时变化，布局必须能连续响应，而不是在启动时读一次屏幕宽度就写死。",
      },
      {
        type: "h",
        text: "断点来自窗口，不是设备",
      },
      {
        type: "p",
        text: "WindowSizeClass 描述的是当前窗口的可用尺寸，不是物理屏幕。分屏时应用只拿到自己那一半，折叠屏展开时宽度会跨过断点，桌面模式可以随意拖拽窗口，这些都不会触发设备旋转，却会改变布局。AndroidX WindowManager 通过 WindowMetrics 与 WindowInfoTracker 提供这些信息，Compose 侧用 currentWindowAdaptiveInfo 读取，Views 侧用 WindowMetricsCalculator。要避免两个常见错误：一是在 Application 启动时缓存 resources.configuration.screenWidthDp，它不会随窗口变化；二是用 smallestScreenWidthDp 做运行时判断，它是资源限定符，多窗口下并不跟随当前宽度。断点变化应该驱动状态而不是重建页面，否则用户正在输入的草稿会被打断。读取窗口信息时还要注意生命周期，Composable 应在重组中读取，View 应在配置回调或 WindowInfoTracker 的回调里更新，而不是在 onResume 里读一次就缓存。WindowMetrics 给的是当前边界，包含系统栏与铰链占用的空间，不能直接拿物理分辨率推算。断点配置最好集中在一个对象里，让布局、测试与埋点使用同一份定义，避免三处各写一个数字。数字一旦分散，改断点就会漏掉某个页面。",
      },
      {
        type: "code",
        title: "由窗口类别推导布局，选中 id 由外部持有",
        language: "kotlin",
        code: '@Composable\nfun MailScreen(\n    selectedId: String?,\n    onSelect: (String) -> Unit,\n) {\n    val sizeClass = currentWindowAdaptiveInfo().windowSizeClass\n    val twoPane = sizeClass.isWidthAtLeastBreakpoint(\n        WindowSizeClass.WIDTH_DP_MEDIUM_LOWER_BOUND,\n    )\n\n    if (twoPane && selectedId != null) {\n        Row(Modifier.fillMaxSize()) {\n            MessageList(Modifier.weight(0.9f), selectedId, onSelect)\n            MessageDetail(Modifier.weight(1.4f), selectedId)\n        }\n    } else {\n        MessageList(Modifier.fillMaxSize(), selectedId, onSelect)\n    }\n}',
      },
      {
        type: "h",
        text: "选中项属于导航状态",
      },
      {
        type: "table",
        headers: ["方案", "返回栈", "生命周期代价", "适用场景"],
        rows: [
          ["条件 Composable", "自管选中，不进系统栈", "两栏共享一个 ViewModel", "新 Compose 页面，逻辑简单"],
          ["NavHost 双目的地", "详情自然入栈", "双栏需避免重复 navigate", "单栏为主，偶尔分栏"],
          ["ListDetailPaneScaffold", "pane navigator 管理", "官方封装，需要适配占位态", "新项目，要求自适应完善"],
          ["SlidingPaneLayout", "两 Fragment 常驻", "右侧可能仍处于 RESUMED", "Views 存量页面"],
          ["Activity Embedding", "两个 Activity 并排", "生命周期独立，不能共享 ViewModel", "多 Activity 架构的大改造"],
        ],
      },
      {
        type: "p",
        text: "单栏时，点击列表项是一次导航，详情进入返回栈；双栏时，点击只是改变右侧内容，不应该把详情压入返回栈，否则用户按返回会看到重复的详情。两种形态共享同一个选中 id，这个 id 必须提升到两种布局之上，通常放在 ViewModel 的 SavedStateHandle 里，而不是 remember 或普通字段。存 id 而不是下标，因为列表会刷新、排序会变化，下标会指向另一条数据。窗口从单栏变为双栏时，不要重新导航：布局根据 id 直接渲染详情；从双栏变回单栏时，如果当前有选中项，应该把详情作为单栏的当前页面显示，而不是回到列表让用户重新点一次。这个状态投影的思路，能让旋转、折叠、分屏共用一条恢复路径。",
      },
      {
        type: "h",
        text: "返回键与生命周期",
      },
      {
        type: "p",
        text: "双栏下的返回键必须有一条明确规则。常见选择是：有选中项时先清空选中，让右侧回到占位态；没有选中项时才退出页面。这样返回的粒度与视觉变化一致，也不会出现按一次返回、右侧内容没了但页面还在的困惑。如果详情本身还有二级页面，规则要叠加：先退二级，再清选中，最后退出。使用 NavHost 时，详情是目的地，返回会 pop；使用列表-详情脚手架时，选中态由 pane navigator 管理，返回行为要显式接到 navigator 上。生命周期方面，SlidingPaneLayout 里的两个 Fragment 都会 attach，右侧即使被遮住也可能处于 RESUMED，统计与自动播放要按可见性判断；Activity Embedding 把两个页面拆成两个 Activity，生命周期独立，不能共享 ViewModel，跨页状态要走结果或数据层。转场也要跟着形态走：单栏进入详情用页面转场，双栏切换选中项用淡入或高亮，避免整页滑入造成空间关系错乱。返回手势的预测动画要与最终布局一致，否则用户会看到详情先滑走再出现列表。测试时可以录屏比对转场，确认没有闪白或重复创建。双栏的占位态也要设计，空选中时右侧不能是一块纯白，最好给出选择提示与键盘可达的默认项。占位态与详情态共享同一容器，切换时不会重建整个页面。",
      },
      {
        type: "h",
        text: "测试矩阵与失败模式",
      },
      {
        type: "p",
        text: "自适应布局的回归不能只截手机和平板两张图。至少要覆盖：Compact 竖屏、Medium 分屏、Expanded 横屏、折叠态展开前后、桌面窗口从窄拖到宽、字体放大 200% 后的双栏，以及进程死亡恢复后的选中态。可调整尺寸的模拟器可以直接拖拽窗口，比反复改分辨率更接近真实。自动化上，用 WindowSizeClass 的纯函数单测覆盖断点映射，用截图测试覆盖三种形态的首屏，用 Espresso 验证旋转后选中项仍在、返回键行为一致。最后别忘了用不保留活动跑一次恢复，很多选中态丢失只在进程重建时出现。",
      },
      {
        type: "list",
        items: [
          "展开折叠屏后详情消失：选中 id 存在 remember 里，布局切换后被重置",
          "双栏按返回直接退出：没有把清空选中接到返回分发上",
          "分屏压到 600dp 以下右侧被挤扁：断点只判断一次，没有响应窗口变化",
          "字体放大后标题截断：断点只看宽度，没有把可用高度与字号纳入判断",
          "Activity Embedding 统计重复：两个 Activity 生命周期独立，曝光要按可见性去重",
        ],
      },
    ],
    interview: [
      {
        q: "WindowSizeClass 与设备类型是什么关系？为什么不能用屏幕宽度硬编码断点？",
        a: "WindowSizeClass 是当前窗口的可用尺寸，分屏、折叠、桌面窗口都会改变它，与设备是不是平板没有必然关系。用物理屏幕宽度或设备型号硬编码，会在分屏和展开态判断错误；用 smallestScreenWidthDp 也不可靠，它是资源限定符，不跟随当前窗口。正确做法是监听 WindowMetrics 或 WindowInfoTracker，在运行时响应。",
        level: "高频",
      },
      {
        q: "双栏下的返回键应该怎么处理？两种模型如何取舍？",
        a: "共识是先清空选中让右侧回到占位态，再退出页面；如果详情有二级页面，则先退二级。用 NavHost 时详情是目的地，back 会 pop，需要避免双栏下重复 navigate；用 pane navigator 时选中态由它管理，要把返回显式接过去。取舍标准是返回的视觉粒度是否一致，而不是哪种 API 更顺手。",
        level: "高频",
      },
      {
        q: "折叠屏展开时，如何保证选中项与详情不丢？",
        a: "把选中 id 提升到两种布局之上，存进 ViewModel 的 SavedStateHandle，存稳定 id 而不是列表下标。展开时不要重放 navigate，而是根据 id 直接渲染双栏；收起时把同一 id 投影成单栏的详情页。这样旋转、分屏、进程重建共享同一条恢复路径，也不会产生重复的返回栈记录。",
        level: "进阶",
      },
      {
        q: "SlidingPaneLayout 与 Activity Embedding 的生命周期差异是什么？",
        a: "SlidingPaneLayout 在同一个 Activity 里放两个 Fragment，两者都会 attach，被遮住的一侧也可能处于 RESUMED，曝光与播放要按可见性判断。Activity Embedding 把两个页面拆成两个 Activity，生命周期独立，不能共享 Activity 级 ViewModel，跨页状态要走结果回调或数据层。前者改动小但状态耦合，后者隔离好但改造成本高。",
        level: "进阶",
      },
      {
        q: "配置变更时 WindowSizeClass 是在哪里重新计算的？",
        a: "系统在配置变更时更新 Configuration 与 WindowMetrics，Activity 可能重建，WindowManager 依据新的窗口边界重新计算尺寸类别；Compose 在窗口信息变化时触发重组，currentWindowAdaptiveInfo 会重新读取，而不是沿用启动时的值。它不是一次性快照，所以不能缓存到 Application。重建与否取决于是否声明 configChanges，但即使不重建，也要重新读取窗口信息并刷新布局。",
        level: "系统",
      },
      {
        q: "折叠姿态事件如何驱动布局，而不是轮询宽度？",
        a: "WindowInfoTracker.windowLayoutInfo 会以 Flow 形式给出 displayFeatures 与 foldingFeature，应用据此判断是折叠态、展开态还是桌面模式，再决定分隔条位置与双栏策略。轮询宽度既耗电又会在转场中读到中间值。还要注意折叠态下应用可能跨两个物理屏幕，铰链区域不能放可点击内容，布局要用 posture 而不是仅看宽度。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "判断当前是否应显示双栏，最可靠的输入是？",
        options: [
          "设备型号是否为平板",
          "当前窗口的 WindowSizeClass 与可用尺寸",
          "屏幕的物理宽度",
          "smallestScreenWidthDp 资源值",
        ],
        answer: 1,
        explanation: "分屏、折叠与桌面窗口都会改变可用宽度，只有当前窗口尺寸能反映真实布局空间。",
      },
      {
        q: "双栏布局的选中项应存在哪里，才能在折叠展开与进程重建后都恢复？",
        options: [
          "Composable 的 remember 变量",
          "Activity 的普通字段",
          "ViewModel 的 SavedStateHandle 中保存稳定 id",
          "RecyclerView 的滚动位置",
        ],
        answer: 2,
        explanation: "remember 与普通字段都随进程消失，滚动位置也不等于选中项；SavedStateHandle 能跨重建保存小状态。",
      },
      {
        q: "双栏下已有选中项时按返回键，符合视觉粒度的行为是？",
        options: [
          "直接退出页面",
          "先清空选中，让右侧回到占位态，再按一次退出",
          "自动打开列表第一项",
          "把详情压入返回栈",
        ],
        answer: 1,
        explanation: "返回应先撤销最近一次可见变化；把详情压栈会造成重复详情，直接退出则让用户失去上下文。",
      },
    ],
  },
  {
    id: "espresso-idling",
    domainId: "android-app",
    module: "质量与体验",
    title: "Espresso 同步与 IdlingResource：把等待变成确定状态",
    subtitle: "测试不是等得久一点，而是知道什么时候真的可以断言。",
    minutes: 38,
    difficulty: 3,
    tags: ["Espresso", "IdlingResource", "异步同步", "Compose 测试", "Flaky"],
    keyPoints: [
      "Espresso 的同步条件是主线程消息队列空闲且所有已注册 IdlingResource 为 idle，两者缺一不可",
      "IdlingResource 的 isIdleNow 必须幂等、无阻塞并最终返回 true；回调只在状态翻转时触发一次，begin 与 end 要成对",
      "网络、数据库与图片加载应通过 fake、内存实现或同步包装隔离，不能靠 Thread.sleep 换取稳定",
      "注册与注销必须成对且在测试生命周期内完成，单例资源要在用例之间重置，避免跨测试污染",
      "Compose 测试用 waitUntil 与主时钟推进，协程注入 TestDispatcher；真实 delay 不应进入断言路径",
    ],
    sections: [
      {
        type: "p",
        text: "Espresso 的卖点是不用 sleep，但很多人写出的用例仍然靠 Thread.sleep 稳住，因为它只同步它看得见的东西。每次 onView 执行前，Espresso 会等主线程消息队列空闲，并轮询所有已注册的 IdlingResource；网络回调、数据库线程、图片解码、WorkManager 都不在这个范围内。于是测试在快的机器上过、在 CI 上挂，开发者把等待时间从一秒加到三秒，flaky 只是变得更贵。正确的做法是把每个异步边界显式建模：谁开始、谁结束、结束时如何通知，然后让 Espresso 等到这个状态，而不是等到一个拍脑袋的时长。",
      },
      {
        type: "h",
        text: "Espresso 到底在等什么",
      },
      {
        type: "p",
        text: "Espresso 的同步由两部分组成：UiController 把主线程跑到空闲，IdlingResourceRegistry 确认所有资源都 idle。主线程空闲只代表当前没有待处理消息，不代表后台线程的任务完成；如果后台完成后要 post 回主线程更新 UI，那么空闲与数据到达之间有一个窗口。IdlingResource 暴露 getName、isIdleNow 与 registerIdleTransitionCallback，Espresso 在主线程上轮询 isIdleNow，资源从忙变闲时通过 callback 通知。默认的 master timeout 是 60 秒，idling resource timeout 是 26 秒，超时异常会列出仍未 idle 的资源名，这是定位卡点的第一手信息。理解这套模型后，就能判断一个等待应该做成资源、用规则推进时钟，还是根本不该出现在 UI 测试里。主线程空闲的判定还受 Choreographer 影响：如果动画持续投递帧，消息队列可能一直不空，测试会表现为等待而不是失败。等待时间应该由状态驱动，而不是由经验值驱动，这样新增链路时不需要重新调参。资源命名要能定位到具体请求，例如带上接口路径或任务 id，超时日志才有可读性。只写 network 会让排查退回猜谜，尤其是多个请求并发时。注册资源前先确认测试进程与目标进程一致，跨进程场景需要额外的同步手段。这些约束写进测试规范，比事后追查 flaky 更省力。",
      },
      {
        type: "code",
        title: "计数型 IdlingResource：begin/end 成对，归零只通知一次",
        language: "kotlin",
        code: 'class RequestIdlingResource(\n    private val name: String,\n) : IdlingResource {\n    private val active = AtomicInteger(0)\n\n    @Volatile\n    private var callback: IdlingResource.ResourceCallback? = null\n\n    override fun getName(): String = name\n\n    override fun isIdleNow(): Boolean = active.get() == 0\n\n    override fun registerIdleTransitionCallback(\n        resourceCallback: IdlingResource.ResourceCallback?,\n    ) {\n        callback = resourceCallback\n    }\n\n    fun begin() {\n        active.incrementAndGet()\n    }\n\n    fun end() {\n        val left = active.decrementAndGet()\n        check(left >= 0) { "end() called more often than begin()" }\n        if (left == 0) callback?.onTransitionToIdle()\n    }\n}',
      },
      {
        type: "h",
        text: "把异步边界做成资源",
      },
      {
        type: "table",
        headers: ["异步源", "推荐同步方式", "容易踩的坑"],
        rows: [
          ["OkHttp 回调", "包装 Callback，begin/end 放 finally", "重试与重定向会多次回调"],
          ["协程 suspend", "注入 TestDispatcher，runTest 推进", "真实 delay 不会被自动跳过"],
          ["冷 Flow", "Turbine 或收集到确定状态", "没有收集者时永远不会发射"],
          ["WorkManager", "TestDriver 与 WorkInfoFuture", "真实调度受系统约束，时间不可控"],
          ["图片加载", "同步 fake ImageLoader", "占位图会让断言假通过"],
          ["Compose 动画", "mainClock.advanceTimeBy", "无限动画让 waitForIdle 永不返回"],
        ],
      },
      {
        type: "p",
        text: "一个可靠的 IdlingResource 通常是一个计数器：请求开始时加一，结束时减一，计数为零即 idle。它必须是线程安全的，因为 begin 与 end 可能发生在 OkHttp 线程或协程调度器上，而 isIdleNow 在主线程被调用；用 AtomicInteger 比 synchronized 更简单，也不会在 isIdleNow 里阻塞。回调只在计数从一降到零的那一次触发，重复触发会让 Espresso 的等待状态错乱。注册与注销要成对：在 @Before 注册、@After 注销，或者用 IdlingResourceRule 包住；如果资源是单例，测试之间必须重置计数，否则上一个用例漏掉的 end 会让下一个用例永远等不到 idle。更稳的做法是每个测试注入自己的 fake 仓库，让资源跟着测试实例走，而不是挂在 Application 上。",
      },
      {
        type: "h",
        text: "回调、超时与线程安全",
      },
      {
        type: "p",
        text: "isIdleNow 必须满足三个条件：幂等、无阻塞、最终会返回 true。它会被高频调用，如果在里面查数据库、等锁、发网络请求，主线程会被拖住，甚至与持有锁的后台线程互相等待。回调可能从任意线程触发，实现里只做状态翻转与通知，不要直接碰 View。计数型资源要防止减到负数：end 多于 begin 通常意味着回调被重复调用，或者请求在 begin 之前就失败了，用 try/finally 包住可以避免大部分泄漏。超时发生时，先看异常里的资源名，再看该资源的 begin 与 end 是否成对；把两者的调用栈打日志，比盲目调大超时更有效。对于等待某个 View 出现这类条件，优先用 Espresso 的 ViewAssertion 或 Compose 的 waitUntil，不必为此造一个资源。如果资源依赖多个并行请求，计数要覆盖全部请求，任何一个漏减都会让整体永远不 idle；可以在测试结束时断言计数为零。回调注册晚于任务开始也会漏掉通知，注册应放在 begin 之前。失败信息里带上资源名与计数，能让 CI 日志直接指向漏减的那条链路。对可以被取消的任务，取消路径也要走 finally，否则测试通过只是因为恰好在取消前完成了断言。资源本身不要持有 Activity 或 View 的强引用，测试结束后要能干净回收。这些细节决定了资源是帮忙还是制造新的不稳定。",
      },
      {
        type: "h",
        text: "比 sleep 更好的替代",
      },
      {
        type: "p",
        text: "sleep 的问题不只是慢，而是它假设了一个固定时长，掩盖了竞态：机器快时白等，机器慢时仍然挂。替代方案按优先级排列：能用同步 fake 就不用异步；能注入 TestDispatcher 就不跑真实协程；必须跨进程或跨线程时，用 IdlingResource 或轮询条件；只有动画这类由时钟驱动的行为，才用测试时钟推进。网络层用 MockWebServer 固定响应，图片层用同步 fake，数据库用内存 Room 并在事务完成后回调。UI 测试只保留一条真实链路做冒烟，其余都在更低的层次覆盖。这样 flaky 率会显著下降，失败信息也能指向具体资源，而不是一句元素找不到。",
      },
      {
        type: "list",
        items: [
          "isIdleNow 里查数据库：主线程轮询被拖慢，严重时与后台线程互锁",
          "只在成功回调里 end：异常与取消路径漏减，测试随机超时",
          "单例资源不重置：上一个用例的计数带到下一个用例",
          "用 sleep 等图片：机器快时白等，机器慢时仍然失败",
          "Compose 里用真实 delay：虚拟时钟不推进，waitUntil 永远等不到",
        ],
      },
    ],
    interview: [
      {
        q: "Espresso 的同步条件是什么？为什么网络请求不会被自动等待？",
        a: "Espresso 等主线程消息队列空闲，并等所有注册的 IdlingResource 为 idle。网络请求跑在 OkHttp 自己的线程池，完成后通过回调 post 到主线程；这段跨线程时间不在 Espresso 的观测范围内，所以主线程空闲不代表数据已到。必须用 IdlingResource、同步 fake 或轮询条件把这段时间显式暴露出来。",
        level: "高频",
      },
      {
        q: "CountingIdlingResource 的 begin 与 end 应该放在哪？漏掉 end 会怎样？",
        a: "begin 放在任务提交前，end 放在所有完成路径的 finally 里，包括成功、失败、取消与重试。漏掉 end 会让计数永远大于零，Espresso 等到 idling resource timeout 后抛异常，失败信息里会列出资源名。重复 end 则可能让计数提前归零或变成负数，造成假通过，所以实现里要防下溢并在归零时只通知一次。",
        level: "高频",
      },
      {
        q: "协程与 Flow 的测试如何避免真实 delay？",
        a: "把调度器作为依赖注入，测试时换成 TestDispatcher，用 runTest 与 advanceUntilIdle 推进虚拟时间；delay 会立即跳过而不是真等。Flow 用 Turbine 之类的工具收集到确定状态，冷流必须有收集者才会发射。不要在主线程上 runBlocking 等真实网络，也不要把 delay 改成 Thread.sleep，那只是把异步问题换成阻塞问题。",
        level: "进阶",
      },
      {
        q: "WorkManager 与图片加载库分别怎么同步？",
        a: "WorkManager 用 WorkManagerTestInitHelper 初始化测试环境，通过 TestDriver 或 WorkInfoFuture 等待任务进入期望状态，不要等真实调度窗口。图片加载用同步 fake 替换 ImageLoader，在测试中立即返回固定 Drawable；如果必须用真实库，注册一个包围请求生命周期的 IdlingResource，并确保占位图不会让断言提前通过。",
        level: "进阶",
      },
      {
        q: "Espresso 在主线程上如何轮询 IdlingResource？超时异常怎么定位？",
        a: "Espresso 在执行动作与断言前，通过 IdlingResourceRegistry 检查所有资源，UiController 在主线程循环检查消息队列与资源状态，资源回调会把控制权交回。超时时抛出 IdlingResourceTimeoutException，消息里包含仍未 idle 的资源名与等待时长。定位时先看资源名，再检查 begin/end 配对、isIdleNow 是否可能永远为 false，以及回调是否被正确注册。",
        level: "系统",
      },
      {
        q: "为什么 isIdleNow 必须幂等且非阻塞？回调的线程模型是什么？",
        a: "isIdleNow 会被 Espresso 高频轮询，任何阻塞都会直接拖住主线程，甚至与后台线程形成锁等待；不幂等则会让同一次状态在不同调用中给出不同答案。回调通过 registerIdleTransitionCallback 注册，可能在后台线程触发，Espresso 内部会把它转成主线程的唤醒，所以实现里只做原子状态翻转与通知，不要直接操作 View 或做 IO。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Espresso 执行下一次 onView 前，必须同时满足的条件是？",
        options: [
          "主线程消息队列空闲且所有 IdlingResource 为 idle",
          "所有网络请求完成",
          "屏幕完成一次绘制",
          "进程中没有后台线程",
        ],
        answer: 0,
        explanation: "Espresso 只观测主线程队列与注册资源，网络与绘制不在默认同步范围内。",
      },
      {
        q: "IdlingResource 的 isIdleNow 实现必须满足？",
        options: [
          "每次调用都发起一次查询",
          "幂等、非阻塞、最终返回 true",
          "只在主线程调用一次",
          "永远返回 false 直到测试结束",
        ],
        answer: 1,
        explanation: "它会被高频轮询，阻塞会拖住主线程，不幂等会让等待状态错乱。",
      },
      {
        q: "协程里使用 delay 的 ViewModel，在 Compose 测试中最稳妥的处理是？",
        options: [
          "真实等待一秒",
          "注入 TestDispatcher，用 runTest 推进虚拟时间",
          "把 delay 改成 Thread.sleep",
          "关闭 TestDispatcher",
        ],
        answer: 1,
        explanation: "虚拟时间让 delay 立即完成，测试不依赖真实时长，也不会引入新的阻塞。",
      },
    ],
  },
  {
    id: "screenshot-testing",
    domainId: "android-app",
    module: "质量与体验",
    title: "截图测试：把视觉回归变成可审阅的差异",
    subtitle: "Golden 图不是真理，但它能把看起来不对变成可定位的失败。",
    minutes: 36,
    difficulty: 2,
    tags: ["截图测试", "Paparazzi", "Golden", "视觉回归", "Roborazzi"],
    keyPoints: [
      "截图测试断言渲染结果，必须固定 API 级别、字体缩放、语言、主题、时区与动态数据",
      "JVM 渲染方案（Paparazzi 与 Roborazzi）快且稳定，但必须验证资源、主题与真实设备的一致性",
      "Golden 图入库并按像素或感知阈值比较，失败产物要保留 diff 供审阅，更新要有显式审批",
      "动态内容用固定 fake 数据与固定时钟注入，异步图片先同步加载或替换为占位，避免非确定性",
      "截图测试覆盖布局与视觉回归，不能替代行为断言、无障碍检查与真机性能验证",
    ],
    sections: [
      {
        type: "p",
        text: "截图测试最容易被误解成给页面拍照，然后让 CI 比对两张图。真正难的不是截图，而是让每次渲染的输入完全相同：设备密度、字体、语言、时区、主题、动态数据、动画进度，任何一项漂移都会变成红叉。一个稳定的截图测试，应该像纯函数一样可复现：给定固定状态与固定配置，输出固定像素。它擅长发现布局塌陷、间距错误、颜色与深色模式回归，也能把设计评审里的看起来不对变成可定位的差异；但它不知道按钮点击后有没有发请求，所以不能替代行为断言。把边界想清楚，截图测试才是资产而不是负担。",
      },
      {
        type: "h",
        text: "固定输入：设备配置也是夹具",
      },
      {
        type: "p",
        text: "Paparazzi 在 JVM 上用 layoutlib 渲染，不需要设备，但设备配置必须显式给全：屏幕尺寸、密度、字体缩放、语言、夜间模式、软键盘与导航栏。Roborazzi 走 Robolectric 的原生图形，资源解析更接近真实，但同样要固定这些输入。除此之外，时间与随机数也要注入：把 Clock 作为参数，列表顺序固定，图片用固定 Drawable 或占位资源。动画要关掉或推进到确定帧，否则截到的是转场中间态。一个常见错误是只固定了主题，却在测试之间共享了可变单例，前一个用例改了语言或登录态，后一个用例的截图就变了。如果组件依赖真实字体文件，要把字体随测试资源打包，不能假设 CI 机器装了同款字体；语言与布局方向也要在测试配置里显式设置。设备配置建议集中在一个测试夹具里，所有截图共用，避免每个用例各写一套。测试数据也要版本化，fixtures 改动时同步审阅基准图，否则数据与图片会一起漂移。截图入口最好与真实页面共用同一个状态注入点，避免测试专用分支。只有这样，截图通过才能代表线上渲染路径也通过。对 Compose 还要固定预览所用的 API 级别，不同版本的控件默认样式会改变间距。",
      },
      {
        type: "code",
        title: "Paparazzi：把设备配置与数据一起固定",
        language: "kotlin",
        code: '@get:Rule\nval paparazzi = Paparazzi(\n    deviceConfig = DeviceConfig.PIXEL_5.copy(\n        fontScale = 1.0f,\n        screenHeight = 2340,\n    ),\n    theme = "Theme.Atlas",\n    renderingMode = SessionParams.RenderingMode.SHRINK,\n)\n\n@Test\nfun checkout_summary_compact() {\n    paparazzi.snapshot {\n        AtlasTheme {\n            CheckoutSummary(\n                state = CheckoutFixtures.paid,\n                onPay = {},\n            )\n        }\n    }\n}',
      },
      {
        type: "h",
        text: "JVM 渲染与真机渲染的边界",
      },
      {
        type: "table",
        headers: ["方案", "运行位置", "优势", "局限"],
        rows: [
          ["Paparazzi", "JVM 与 layoutlib", "毫秒级，无需设备", "字体、阴影与自定义绘制和真机有差"],
          ["Roborazzi", "JVM 与 Robolectric 原生图形", "能跑真实资源与部分 Canvas", "仍受 GPU 与厂商实现影响"],
          ["AGP 预览截图", "Gradle 预览渲染", "复用 Compose Preview", "与工具链版本绑定较紧"],
          ["真机截图", "设备或云真机", "最接近用户所见", "慢、贵、受设备状态影响"],
        ],
      },
      {
        type: "p",
        text: "layoutlib 的字体度量、阴影、渐变、RenderEffect 与自定义 OpenGL 绘制和真机并不完全一致，Robolectric 的原生图形能覆盖更多 Canvas 行为，但仍然没有真实 GPU 与厂商定制。判断标准是测试目的：组件间距、文字换行、深色模式配色，JVM 渲染足够；相机预览、视频、地图、复杂模糊与硬件合成，必须上真机或云真机。不要把 JVM 截图的通过当成视觉完全正确，也不要把所有页面都搬到真机，那会让反馈周期从秒级变成分钟级。分层策略是：组件与关键页面用 JVM 截图，系统交互与硬件相关页面用真机截图，二者共享同一套 fixtures。对 Compose 还要注意预览与运行时的一致性：预览参数、主题包装与状态注入要和真实页面共用同一套入口，否则截图通过但线上仍然错位。真机截图则要固定系统版本与显示设置，并在同一台设备上重跑，排除厂商主题干扰。JVM 截图适合在提交前快速反馈，真机截图适合在合并前做最终确认，两者职责不同。如果两边的差异无法收敛，优先相信真机，并把差异记录成已知限制。不要为了让 JVM 截图通过而改真实布局。把差异样例附在测试说明里，后来的人才知道边界在哪。",
      },
      {
        type: "h",
        text: "Golden 与差异审阅",
      },
      {
        type: "p",
        text: "Golden 图要进版本库，失败时保留 expected、actual 与 diff 三张图，评审者先看 diff 再决定是修代码还是更新基准。更新必须有显式动作：本地执行 record 任务，确认差异符合预期，再在 PR 里提交并说明原因；CI 不应在失败时自动覆盖。阈值要按内容区分：文字与布局用零容忍或极小阈值，阴影与抗锯齿可以用感知阈值，但阈值不能大到掩盖真实错位。图片多了以后要考虑 Git LFS 与目录分层，按组件、页面、主题组织，避免一次改动产生上百张无法审阅的 diff。",
      },
      {
        type: "h",
        text: "CI 与评审落地",
      },
      {
        type: "p",
        text: "CI 上要固定 JDK、AGP、Gradle、字体与渲染模式，Linux 与 macOS 的字体栈不同，阴影与文字换行都可能差一两个像素。可以按环境维护 golden，但更推荐统一到容器镜像，让本地与 CI 使用同一套渲染依赖。截图任务要能并行、可重试，失败产物上传为构建工件；评审流程把截图 diff 当成代码 diff 一样对待，指定 owner 审批。最后把无障碍检查、行为断言与截图测试放在同一条流水线上：截图保证看起来对，行为测试保证逻辑对，无障碍检查保证所有人都能用。",
      },
      {
        type: "list",
        items: [
          "本地通过 CI 偏移：字体栈或渲染模式不一致，先统一环境再调阈值",
          "头像偶尔空白：异步图片未固定，用同步 fake 或固定占位",
          "深色模式只在夜间失败：主题解析依赖系统时间，固定 uiMode",
          "整页截图 diff 太多：拆成组件级截图，只对高风险页面保留整页 golden",
          "CI 失败自动覆盖 golden：基准被悄悄改掉，视觉回归彻底失效",
        ],
      },
    ],
    interview: [
      {
        q: "截图测试为什么容易 flaky？列出三个主要输入源。",
        a: "第一是渲染环境：字体、密度、API 级别、阴影与 GPU 实现；第二是数据与时间：随机数、当前时间、网络图片、列表顺序；第三是状态与动画：主题、语言、登录态、转场进度与共享单例。稳定的测试要把这三类输入全部固定，做不到就先缩小截图范围，而不是把阈值调大。",
        level: "高频",
      },
      {
        q: "Paparazzi 与 Roborazzi 的差异是什么？如何选择？",
        a: "Paparazzi 直接用 layoutlib 在 JVM 渲染，速度快、启动轻，适合组件与布局回归；Roborazzi 基于 Robolectric 的原生图形，能跑更真实的资源解析与部分 Canvas 行为，适合需要 Robolectric 环境的项目。两者都不能完全替代真机，涉及相机、视频、地图与复杂硬件合成时仍要真机验证。选择取决于现有测试栈与所需保真度。",
        level: "高频",
      },
      {
        q: "Golden 图的更新流程怎么设计，才不会被随意覆盖？",
        a: "基准图进版本库，更新只能由显式的 record 任务触发；失败时保留三张对比图并上传为工件；PR 必须展示 diff 并由 owner 审批；CI 只验证不写入。可以给关键页面加更严格的阈值，给阴影类加感知阈值。这样每次基准变化都有记录，回滚也能找到对应的代码改动。",
        level: "进阶",
      },
      {
        q: "字体、时区与动态内容分别怎么处理？",
        a: "字体要固定 fontScale 并使用随包字体，避免依赖系统字体；时区与语言在测试启动时显式设置，不要读设备默认值；动态内容通过依赖注入提供固定 Clock、固定随机种子与固定 fixtures，网络图片用本地 Drawable 或占位。对确实无法固定的区域，可以遮盖或在截图前替换为稳定占位，而不是放任差异。",
        level: "进阶",
      },
      {
        q: "layoutlib 渲染与真机 Skia 与 HWUI 渲染的差异在哪？",
        a: "layoutlib 在 JVM 上模拟 Android 的测量、布局与绘制，字体度量、阴影、渐变、模糊与部分 RenderNode 行为是近似实现；真机走 Skia 与 HWUI，受 GPU、厂商驱动与硬件加速策略影响。Robolectric 的原生图形更接近 Skia，但仍不覆盖真实合成与相机等硬件路径。因此 JVM 截图适合结构性问题，像素级最终确认仍要看真机。",
        level: "系统",
      },
      {
        q: "截图 diff 的阈值与感知哈希应该如何取舍？",
        a: "阈值是允许的像素差异比例，适合抗锯齿与阴影这类不可避免的微小噪声；感知哈希把图像压缩成指纹，适合快速判断整体是否相似，但对局部文字错位不敏感。布局与文字用低阈值加局部区域比对，装饰性区域才用感知阈值。无论哪种，都要保留 diff 图并人工审阅，阈值不能成为忽略回归的借口。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "截图测试反复出现一两个像素的差异，最不可能的原因是？",
        options: [
          "字体渲染与抗锯齿差异",
          "系统时间或随机数据未固定",
          "语言与时区未固定",
          "业务逻辑的分支覆盖率不足",
        ],
        answer: 3,
        explanation: "覆盖率影响的是行为是否被测试，不会直接改变同一状态的渲染像素。",
      },
      {
        q: "关于 Paparazzi 与 Roborazzi，描述准确的是？",
        options: [
          "两者都必须连接真机",
          "Paparazzi 基于 layoutlib，Roborazzi 基于 Robolectric 原生图形",
          "两者都不需要 Android 资源",
          "Roborazzi 只能测试 Compose",
        ],
        answer: 1,
        explanation: "两者都跑在 JVM，但渲染路径不同；选择取决于保真度与现有测试栈。",
      },
      {
        q: "结算页包含实时汇率，截图测试应如何处理？",
        options: [
          "每次运行前刷新汇率",
          "注入固定汇率 fixture 与固定时钟，必要时用稳定占位",
          "删除汇率展示",
          "只在凌晨运行截图任务",
        ],
        answer: 1,
        explanation: "动态数据必须变成固定输入，否则同一份代码每天都会产生不同基准。",
      },
    ],
  },
  {
    id: "keystore-crypto",
    domainId: "android-app",
    module: "质量与体验",
    title: "Keystore 与本地加密：密钥不进内存，IV 不复用",
    subtitle: "加密的难点不是调 API，而是密钥生命周期与失效路径。",
    minutes: 43,
    difficulty: 3,
    tags: ["Keystore", "AES-GCM", "StrongBox", "密钥轮换", "生物识别"],
    keyPoints: [
      "Keystore 中的私钥与对称密钥不可导出，运算在 TEE 或 StrongBox 内完成，应用只拿到别名与结果",
      "AES-GCM 每次加密必须生成随机 IV 并随密文一起保存，IV 复用会直接摧毁机密性与完整性",
      "setUserAuthenticationRequired 把密钥绑定到锁屏或生物识别，enrollment 变化会让密钥永久失效，必须设计降级",
      "密钥别名要版本化，算法升级用新别名重加密旧数据，不要原地修改现有密钥参数",
      "AEAD 只保机密性与完整性，防回滚与防替换还要靠版本号、AAD 与服务端校验",
    ],
    sections: [
      {
        type: "p",
        text: "本地加密最常见的误区，是把用了 Keystore 当成安全结论。Keystore 解决的是密钥材料不进入应用内存、运算在受保护环境完成；它不解决 IV 复用、密钥失效、备份迁移与运行时被 Hook。一个看似完整的实现，可能在用户新增指纹后让旧数据永久打不开，也可能因为 GCM 的 IV 固定为全零而失去机密性。设计时要先写清楚威胁模型：防的是设备丢失后的离线读取，还是拥有应用权限的恶意程序；前者靠硬件密钥与认证绑定，后者必须靠服务端授权与完整性校验。",
      },
      {
        type: "h",
        text: "密钥在哪：TEE、StrongBox 与软件兜底",
      },
      {
        type: "p",
        text: "AndroidKeyStore 是一个 KeyStore provider，密钥由系统守护进程与 Keymaster 或 KeyMint HAL 协作管理。TEE 方案把密钥材料放在 TrustZone 安全世界，普通 Android 无法直接读取；StrongBox 走独立安全芯片，抗物理攻击更强，但密钥槽有限、运算更慢，适合少量高价值密钥。没有安全硬件的设备会回退到软件实现，密钥仍然不可导出，但隔离强度下降。生成密钥时用 KeyGenParameterSpec 指定用途、块模式、填充与密钥长度，GCM 必须关闭填充并要求系统生成随机 IV；需要硬件保证时申请 StrongBox，并在不支持时优雅回退，而不是直接崩溃。StrongBox 的可用性要在运行时探测，不能写死在构建配置里；密钥生成失败时要回退到 TEE 或软件实现，并记录安全级别。认证强度也要区分生物识别与设备凭据，不同强度对应不同的密钥授权。密钥生成参数一旦确定就难以更改，设计时要预留算法与长度的升级空间。别把密钥别名散落在多个类里，集中管理才能在轮换时一次改完。对关键密钥可以增加 attestation 校验，确认它确实来自可信硬件。但 attestation 结果要与服务端策略结合，不能只在本机判断。",
      },
      {
        type: "code",
        title: "AES-GCM：随机 IV 随密文保存，解密时再取回",
        language: "kotlin",
        code: 'private const val KEY_ALIAS = "note_aes_v1"\nprivate const val TRANSFORMATION = "AES/GCM/NoPadding"\nprivate const val TAG_BITS = 128\n\nfun getOrCreateKey(): SecretKey {\n    val keyStore = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }\n    (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)\n        ?.let { return it.secretKey }\n\n    val generator = KeyGenerator.getInstance(\n        KeyProperties.KEY_ALGORITHM_AES,\n        "AndroidKeyStore",\n    )\n    val spec = KeyGenParameterSpec.Builder(\n        KEY_ALIAS,\n        KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,\n    )\n        .setBlockModes(KeyProperties.BLOCK_MODE_GCM)\n        .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)\n        .setKeySize(256)\n        .setRandomizedEncryptionRequired(true)\n        .build()\n    generator.init(spec)\n    return generator.generateKey()\n}\n\nfun encrypt(plain: ByteArray): Pair<ByteArray, ByteArray> {\n    val cipher = Cipher.getInstance(TRANSFORMATION)\n    cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())\n    return cipher.iv to cipher.doFinal(plain)\n}\n\nfun decrypt(iv: ByteArray, cipherText: ByteArray): ByteArray {\n    val cipher = Cipher.getInstance(TRANSFORMATION)\n    cipher.init(\n        Cipher.DECRYPT_MODE,\n        getOrCreateKey(),\n        GCMParameterSpec(TAG_BITS, iv),\n    )\n    return cipher.doFinal(cipherText)\n}',
      },
      {
        type: "h",
        text: "IV、AAD 与版本化",
      },
      {
        type: "table",
        headers: ["保护级别", "密钥材料位置", "能力与限制", "适用场景"],
        rows: [
          ["StrongBox", "独立安全芯片", "抗物理侧信道，密钥槽少且运算慢", "少量高价值密钥"],
          ["TEE", "TrustZone 安全世界", "隔离普通 Android，仍依赖厂商实现", "大多数本地加密"],
          ["软件 Keystore", "应用沙箱内的软件实现", "无硬件隔离，密钥仍不可明文导出", "无安全硬件的低端机"],
        ],
      },
      {
        type: "p",
        text: "GCM 是 AEAD，同一个密钥下 IV 绝不能重复。96 位随机 IV 在消息量很大时会逼近碰撞边界，高并发写入场景应使用计数器或定期轮换密钥。IV 不是秘密，可以和密文一起存，但必须逐条保存，不能全局复用。AAD 用来绑定上下文，例如用户 id、文件路径、数据版本，解密时 AAD 不一致会直接认证失败，这能阻止把密文从一条记录搬到另一条记录。存储格式建议是版本号、IV 长度、IV、密文与认证标签，读取时先校验版本再解密；版本号同时服务于密钥轮换，旧数据用旧别名解，新数据用新别名写。",
      },
      {
        type: "h",
        text: "认证绑定与失效路径",
      },
      {
        type: "p",
        text: "setUserAuthenticationRequired 把密钥绑定到设备解锁或生物识别。开启后，锁屏被移除、指纹或人脸重新录入、设备恢复出厂设置，都可能让密钥永久失效，表现为 KeyPermanentlyInvalidatedException。这不是异常，而是安全属性：系统无法判断新录入的生物特征是不是同一个人。设计上必须留降级路径，例如用账号密码重新解包一把会话密钥，或者从服务端重新拉取并加密本地数据。BiometricPrompt 的 CryptoObject 把认证与具体加解密操作绑定，能防止认证通过后被别的操作复用；只做 UI 层的生物识别弹窗而不绑定 CryptoObject，认证就只是门禁，不是密码学保证。认证绑定密钥的失效要能区分是用户主动移除锁屏还是系统升级导致，UI 文案与降级策略不同，不能一律提示重新登录。降级流程要有速率限制与风控，避免攻击者通过反复失败触发降级。如果业务允许设备凭据代替生物识别，要在密钥生成时就把授权类型写清楚。认证有效期也不要设置得过长，否则一次解锁会在很长时间内都可解密。对高敏感操作，最好每次都用 CryptoObject 重新认证。这些策略要写进威胁模型，而不是散落在产品文案里。",
      },
      {
        type: "h",
        text: "威胁模型与验证",
      },
      {
        type: "p",
        text: "Keystore 能防的是密钥被应用沙箱外的进程读走、设备丢失后的离线解密；它防不住拥有应用身份的运行时被注入或 Hook，因为攻击者可以调用你的解密函数。因此高价值数据仍要服务端鉴权、完整性校验与防重放，不能把本地加密当成最终防线。测试要覆盖：密钥首次生成、认证失效后的降级、StrongBox 不存在时的回退、备份恢复到新设备、多用户与工作资料、以及密钥轮换后的旧数据读取。日志里只记录密钥别名、安全级别与错误类型，不要打印明文、密钥或完整密文。",
      },
      {
        type: "list",
        items: [
          "新增指纹后旧数据打不开：认证绑定密钥失效，走重新认证或重建密钥的降级路径",
          "换机恢复后全是乱码：Keystore 密钥不随备份迁移，恢复后要重新登录并重新加密",
          "IV 固定为全零：GCM 失去语义安全，必须改为每次随机生成并随密文保存",
          "删除旧别名后旧数据无法解密：轮换要保留旧密钥直到迁移完成",
          "只弹生物识别不绑 CryptoObject：认证通过后密钥可被其他操作复用",
        ],
      },
    ],
    interview: [
      {
        q: "Keystore 密钥为什么不能导出？TEE 与 StrongBox 各保护什么？",
        a: "密钥在生成时就留在安全环境，应用只持有别名，加解密请求通过 Binder 交给 Keymaster 或 KeyMint 执行，因此明文密钥不会进入应用内存。TEE 用 TrustZone 隔离普通系统，能抵抗应用层与部分内核攻击；StrongBox 用独立安全芯片，增加抗物理与侧信道能力，但速度慢、槽位少。两者都不防拥有应用身份的运行时 Hook。",
        level: "高频",
      },
      {
        q: "AES-GCM 的 IV 为什么不能复用？复用后攻击者能做什么？",
        a: "GCM 的安全性依赖同一密钥下 nonce 唯一。复用 IV 会让两条消息的密钥流相同，攻击者可以异或得到明文关系；更严重的是，认证密钥的相关信息会泄露，攻击者可以伪造通过校验的密文。因此 IV 必须每次随机生成并随密文保存，高消息量场景要考虑计数器或轮换密钥。",
        level: "高频",
      },
      {
        q: "生物识别绑定密钥在什么情况下失效？如何设计降级？",
        a: "锁屏被移除、指纹或人脸重新录入、设备恢复出厂设置、密钥被系统判定需要重新认证时，都可能让密钥永久失效。降级路径要提前设计：用账号密码或服务端 token 解包另一把会话密钥，重新拉取数据并加密；绝不静默删除用户数据。还要在 UI 上解释为什么需要重新登录，而不是抛一个无法理解的解密错误。",
        level: "进阶",
      },
      {
        q: "如何做密钥轮换与旧数据迁移？",
        a: "新算法或新参数使用新别名，数据格式带版本号；写入走新密钥，读取按版本选择旧密钥解密后立即用新密钥重写。旧密钥要保留到迁移完成，迁移要可断点续跑、幂等，并在后台分批执行。不要原地修改现有密钥参数，那会让旧数据无法解密；也不要在迁移未完成时删除旧别名。",
        level: "进阶",
      },
      {
        q: "AndroidKeyStore 的密钥生成与运算在系统里怎么走？Keymaster 与 KeyMint 的角色是什么？",
        a: "应用通过 AndroidKeyStore provider 发起生成或加解密请求，keystore2 守护进程校验调用者身份与密钥授权，再把操作转给 Keymaster 或 KeyMint HAL，由 TEE 或 StrongBox 执行。密钥材料始终在安全环境，结果通过 Binder 返回。KeyMint 是新版接口，支持更多认证与 attestation 能力；应用侧仍通过标准 JCA 接口使用。",
        level: "系统",
      },
      {
        q: "备份恢复、多用户与设备迁移时，Keystore 数据会怎样？",
        a: "Keystore 密钥不进入普通应用备份，换机或恢复出厂后原密钥不存在，旧密文无法解密，必须重新登录并从服务端拉取，或用新密钥重新加密。多用户与工作资料有独立的 Keystore 命名空间，同一别名在不同用户下是不同密钥。设计上要把密钥视为设备本地、不可迁移的状态，恢复流程必须显式处理解密失败。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Android Keystore 中的密钥，应用进程能拿到的是？",
        options: [
          "明文密钥字节",
          "密钥别名与运算结果，密钥材料不可导出",
          "可以导出到文件备份",
          "可以跨设备自动同步",
        ],
        answer: 1,
        explanation: "密钥留在 TEE、StrongBox 或软件 Keystore 中，应用只能通过别名发起运算。",
      },
      {
        q: "AES-GCM 加密时复用同一个 IV，最直接的后果是？",
        options: [
          "密文变长",
          "泄露明文关系并可能被伪造",
          "密钥自动轮换",
          "只影响性能",
        ],
        answer: 1,
        explanation: "nonce 复用破坏 GCM 的机密性与认证安全，必须每次生成随机 IV 并随密文保存。",
      },
      {
        q: "用户换机后从备份恢复应用数据，最可能遇到什么？",
        options: [
          "Keystore 密钥随备份迁移，无需处理",
          "密钥不随备份迁移，旧密文无法解密，需要重新登录并重新加密",
          "只要开启 allowBackup 就能解密",
          "备份会自动生成相同密钥",
        ],
        answer: 1,
        explanation: "Keystore 密钥是设备本地的，不进入应用备份；恢复流程要把解密失败当成正常路径处理。",
      },
    ],
  },
  {
    id: "network-security-config",
    domainId: "android-app",
    module: "质量与体验",
    title: "Network Security Config：明文、信任锚与 Pin 的契约",
    subtitle: "网络安全配置不是开关，而是一组按域名生效的信任决策。",
    minutes: 38,
    difficulty: 2,
    tags: ["NetworkSecurityConfig", "证书固定", "cleartext", "信任锚", "WebView"],
    keyPoints: [
      "NSC 按 domain-config 最长匹配生效，base-config 只提供兜底；cleartext 默认随 targetSdk 收紧",
      "自定义 trust-anchors 是替换而不是追加系统根，漏配会让公共 CA 站点全部握手失败",
      "证书 pinning 用 pin-set 且必须配置备份 pin 与 expiration，换证与轮换要有发布计划",
      "debug-overrides 只对 debuggable 构建生效，不能把它当作生产环境的信任兜底",
      "WebView 不遵循 OkHttp 的 NSC 行为，pinning 失败要可观测并区分网络错误与信任错误",
    ],
    sections: [
      {
        type: "p",
        text: "网络安全配置常被当成两行开关：禁止明文、加个 pin。真正的事故往往来自匹配规则与信任锚的细节：domain-config 写错子域，base-config 把系统根替换掉，pin 没有备份，debug-overrides 被当成生产兜底。NSC 是一份按域名生效的信任契约，它决定应用愿意和谁握手、能不能走明文、证书链要满足什么条件。把它写进代码评审与发布检查，比在事故后加白名单更便宜。评审时把这条链路画成图：客户端信任什么、服务端出示什么、换证时谁先动，图能对上，配置才不会漏。安全与可用性要在同一张图上权衡。",
      },
      {
        type: "h",
        text: "配置模型与匹配规则",
      },
      {
        type: "p",
        text: "NSC 由 base-config、若干 domain-config 与 debug-overrides 组成。base-config 是所有未单独声明域名的兜底，domain-config 按域名最长匹配生效，includeSubdomains 决定是否覆盖子域；多个配置同时匹配时，更具体的域名优先。cleartextTrafficPermitted 在 targetSdk 28 之后默认是 false，但显式声明仍然重要，因为库与 WebView 的行为可能不同。配置文件通过清单的 android:networkSecurityConfig 引用，debug 变体可以覆盖同名资源做抓包，但 release 必须使用生产配置。匹配规则要在评审时逐条核对，尤其是二级域名与通配写法。合并清单时要检查是否有库注入了额外的 networkSecurityConfig 覆盖，多个库的配置可能互相覆盖。base-config 只写 system 是最安全的默认值，任何放宽都应有对应域名与到期时间。如果应用使用了自定义 OkHttpClient 与自签证书，要确认它没有绕过平台 TrustManager，否则 NSC 的约束形同虚设。评审清单至少包括：哪些域名允许明文、每个域名的信任锚、pin 的主备与有效期、debug 配置是否隔离。把清单做成模板，新域名接入时逐项填写。",
      },
      {
        type: "code",
        title: "base 禁明文，特定域名加 pin 与私有 CA",
        language: "xml",
        code: '<network-security-config>\n    <base-config cleartextTrafficPermitted="false">\n        <trust-anchors>\n            <certificates src="system" />\n        </trust-anchors>\n    </base-config>\n\n    <domain-config cleartextTrafficPermitted="false">\n        <domain includeSubdomains="true">api.atlaspay.com</domain>\n        <pin-set expiration="2027-06-30">\n            <pin digest="SHA-256">3q2+7w3Fk9pQz1sV8mN4xR6tY0aB2cD5eF7gH9jK1lM=</pin>\n            <pin digest="SHA-256">kIM2r5c0k9mS7vX1pQ4wZ8nT3jL6hF2dR9aB4cE7gU0=</pin>\n        </pin-set>\n        <trust-anchors>\n            <certificates src="system" />\n            <certificates src="@raw/private_ca" />\n        </trust-anchors>\n    </domain-config>\n\n    <debug-overrides>\n        <trust-anchors>\n            <certificates src="user" />\n        </trust-anchors>\n    </debug-overrides>\n</network-security-config>',
      },
      {
        type: "h",
        text: "信任锚是替换，不是追加",
      },
      {
        type: "table",
        headers: ["配置项", "作用域", "常见误用"],
        rows: [
          ["base-config", "所有未单独声明的域名", "以为它会覆盖 domain-config"],
          ["domain-config", "最长匹配的域名", "漏写 includeSubdomains 或写成通配"],
          ["trust-anchors", "该配置内替换默认信任集", "只写私有 CA，系统根全部失效"],
          ["pin-set", "该域名的证书链", "不设备份 pin，换证当天全量断网"],
          ["debug-overrides", "仅 debuggable 构建", "把它当成生产信任兜底"],
        ],
      },
      {
        type: "p",
        text: "trust-anchors 在一个配置内定义的是该范围的完整信任集合，不是追加。只写私有 CA，系统根就全部失效，公共站点会立刻握手失败；只写 system，私有测试环境又连不上。正确做法是按需同时列出 system 与 raw 资源中的私有 CA。生产环境信任 user 证书是危险的：用户安装的 CA 可以被用来中间人抓包，Android 7 之后默认不信任 user CA 正是这个原因。pin-set 则是在信任链校验通过之后再加一层：证书链必须可信，且链上至少一个公钥的 SPKI 哈希命中 pin。pin 的是公钥不是证书文件，续期时只要密钥不变，旧 pin 仍然有效。pin 的哈希是证书公钥信息的 SHA-256，base64 编码后写入；轮换时新旧 pin 要同时存在一段时间，不能等切完证书再补。备份 pin 最好来自下一把密钥而不是同一张证书的重复哈希，否则轮换时仍然没有退路。pinning 失败的错误要能被区分出来，否则用户只看到网络异常，客服与研发都无法判断是证书问题。发布前用旧版本客户端模拟新证书，验证备份 pin 确实生效，而不是只在新版本上自测。如果备份 pin 没有被任何真实证书验证过，它很可能只是心理安慰。",
      },
      {
        type: "h",
        text: "Pin 轮换与可观测",
      },
      {
        type: "p",
        text: "pinning 的可用性风险高于大多数安全配置，因为一旦 pin 不匹配，所有请求都会失败，且无法靠服务端配置热修复。发布计划必须满足：主 pin 对应当前证书，备份 pin 对应下一把密钥，expiration 晚于计划轮换时间；换证前先发布带新 pin 的版本，等旧版本占比降到可接受范围再切证书。监控要区分网络错误、证书链错误与 pin 校验失败，分别上报域名、证书指纹与 app 版本，但不要记录完整证书。应急时不能靠关闭校验或信任 user CA 兜底，只能回滚证书或加速发版。预案要提前演练，不要等事故发生才找开关。演练要覆盖新旧证书并存、备份 pin 生效与回滚三条路径。否则真出事时，团队会在压力下做出放宽信任的错误决定。",
      },
      {
        type: "h",
        text: "WebView 与第三方 SDK",
      },
      {
        type: "p",
        text: "WebView 使用自己的网络栈与证书处理，NSC 的 cleartext 策略会影响它，但 pin-set 不保证覆盖 WebView 内部的请求，必须单独验证。WebViewClient.onReceivedSslError 里调用 proceed 会直接绕过证书错误，这是常见的安全漏洞。第三方 SDK 可能自带 TrustManager 或 pinning，接入后要分别测试原生接口、WebView 与 SDK 请求。要记住：pinning 防的是被错误 CA 签发的证书，不防服务端被攻破，也不能替代接口鉴权与签名。对 WebView 还要限制 mixed content 与 file 访问，第三方页面不能默认获得应用信任；SDK 的网络配置要纳入依赖评审。如果 SDK 无法满足 pinning 要求，应在架构上隔离其域名与凭据，避免它拿到主站 token。最后把 NSC 与证书轮换写进 runbook，明确谁在什么时候发版、谁监控、失败时如何回滚。监控面板要同时看成功率与失败类型，证书错误突然上升通常意味着证书或信任配置变更。错误上报要采样并脱敏，证书指纹可以用于定位，但不能把完整链暴露给分析平台。",
      },
      {
        type: "list",
        items: [
          "换证后旧版本全部握手失败：备份 pin 未覆盖新链，或 expiration 早于轮换时间",
          "公共站点无法访问：domain-config 只写了私有 CA，系统根被替换掉",
          "生产环境抓包成功：debug-overrides 或 user CA 被带进了 release",
          "WebView 绕过证书错误：onReceivedSslError 里调用了 proceed",
          "监控只有网络错误：没有区分证书链失败与 pin 失败，定位慢半拍",
        ],
      },
    ],
    interview: [
      {
        q: "多个 domain-config 同时匹配一个域名时，哪一条生效？base-config 什么时候用？",
        a: "按最长匹配，最具体的域名配置优先；includeSubdomains 只影响是否覆盖子域，不改变具体性排序。base-config 只用于没有被任何 domain-config 命中的域名，是兜底而不是默认覆盖。评审时要检查是否有更具体的配置意外接管，以及子域是否被包含，否则很容易出现测试环境能连、生产环境走错配置的情况。",
        level: "高频",
      },
      {
        q: "trust-anchors 同时写 system 与 user 会发生什么？为什么生产不能信任 user？",
        a: "该配置会信任系统根与用户安装的 CA 的并集。生产环境信任 user CA 意味着用户或恶意软件安装的证书可以签发目标域名证书，攻击者配合代理即可解密流量。Android 7 之后默认不信任 user CA 就是为了降低这个风险。抓包需求应该只放在 debug 变体的 debug-overrides 里，release 不允许出现 user。",
        level: "高频",
      },
      {
        q: "证书 pinning 如何做轮换，才能不把用户锁死？",
        a: "至少配置主 pin 与备份 pin，备份 pin 对应下一把密钥；expiration 要晚于计划轮换时间；换证前先发布带新 pin 的版本，等旧版本占比足够低再切证书。pin 的是 SPKI 而不是证书文件，密钥不变时续期不会失效。还要监控 pin 失败率，准备回滚证书的预案，而不是关闭校验。",
        level: "进阶",
      },
      {
        q: "debug-overrides 的边界是什么？release 构建如何验证 NSC？",
        a: "debug-overrides 只在 android:debuggable 为 true 时生效，release 构建会完全忽略它，因此不能把它当作生产信任兜底。验证 release 要直接构建 release 变体，用测试证书或 MockWebServer 检查信任锚、明文策略与 pin 行为；同时用 NetworkSecurityPolicy.isCleartextTrafficPermitted 做断言，避免只测 debug 变体造成假通过。",
        level: "进阶",
      },
      {
        q: "NSC 在 Android 里由谁解析并注入 TLS 栈？",
        a: "系统在安装或加载应用时解析清单引用的 XML，生成 NetworkSecurityConfig，并由 framework 的 TrustManager 与 SSLContext 在建立连接时应用。HttpsURLConnection 与 OkHttp 默认走平台 TrustManager，因此会遵守 NSC；如果应用自定义 TrustManager 或使用自带 TLS 栈，就可能绕过。解析结果按域名匹配，包含信任锚、明文策略与 pin 集合。",
        level: "系统",
      },
      {
        q: "WebView 与原生网络栈在 NSC 与 pinning 上的差异是什么？",
        a: "WebView 内部是 Chromium 网络栈，证书校验与信任决策由它自己处理。NSC 的明文策略会影响 WebView 的加载，但 pin-set 不保证覆盖 WebView 请求，必须单独验证。onReceivedSslError 默认应取消，调用 proceed 等于绕过校验。第三方 SDK 也可能自带 TrustManager，接入后要分别测试原生、WebView 与 SDK 三条链路。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "多个 domain-config 同时匹配 api.atlaspay.com 时，生效的是？",
        options: [
          "文件中第一个匹配项",
          "最长匹配的域名配置",
          "base-config 总是优先",
          "随机选择一条",
        ],
        answer: 1,
        explanation: "NSC 按域名具体性匹配，越具体的 domain-config 优先级越高。",
      },
      {
        q: "在 domain-config 中把 trust-anchors 写成仅 private_ca，结果会？",
        options: [
          "系统根与私有 CA 都信任",
          "只信任私有 CA，公共站点握手失败",
          "自动追加系统根",
          "只影响 WebView",
        ],
        answer: 1,
        explanation: "trust-anchors 是替换而非追加，漏写 system 会让公共 CA 签发的证书不再被信任。",
      },
      {
        q: "启用 pinning 后换证当天大量用户断网，最可能缺少的是？",
        options: [
          "没有设置 cleartext",
          "没有配置备份 pin 与足够的 expiration",
          "没有开启 debug-overrides",
          "没有使用用户 CA",
        ],
        answer: 1,
        explanation: "缺少备份 pin 时，新证书链不在旧版本的 pin 集合里，所有请求都会失败。",
      },
    ],
  },
];

export const ANDROID_APP_PLUS2_H_CHECKS = {
  "accessibility-focus": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "TalkBack 遍历页面时，节点顺序与朗读内容的直接来源是？",
      options: [
        "布局文件中 View 的声明顺序",
        "AccessibilityNodeInfo 组成的语义树",
        "Compose 的组合槽位顺序",
        "RecyclerView 的 Adapter 数据顺序",
      ],
      answer: 1,
      explanation:
        "系统在 ViewRootImpl 把 View 树翻译成语义树，读屏只消费语义树；布局、组合与数据顺序都不必然等于遍历顺序。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "商品图只是装饰，旁边的标题已经说明了内容。最合适的语义处理是？",
      options: [
        "给图片加「商品图」的 contentDescription",
        "contentDescription 置空并 importantForAccessibility=no",
        "把图片设为可点击，让用户能聚焦",
        "给图片加长描述，覆盖标题信息",
      ],
      answer: 1,
      explanation:
        "装饰元素不承载信息，应从语义树移除；重复描述只会让读屏多念一遍噪音。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "一个可点击的列表项由标题、价格、箭头三个 Text 组成，希望读屏一次读完并整体可点。应使用？",
      options: [
        "每个 Text 都设 focusable=true",
        "父节点 semantics(mergeDescendants=true)，点击语义放在父节点",
        "父节点 clearAndSetSemantics，删除所有子节点",
        "把三个 Text 合并成一个字符串再显示",
      ],
      answer: 1,
      explanation:
        "合并后父节点成为单一可聚焦整体，子节点不再单独朗读；点击语义必须与合并节点在同一层。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "从列表进入详情后，TalkBack 焦点落在屏幕顶部的返回按钮，而不是标题。最可能的原因是？",
      options: [
        "详情页没有设置 contentDescription",
        "旧焦点节点被移除后没有显式迁移，焦点回退到窗口根节点",
        "标题的字体太小，无法被聚焦",
        "TalkBack 只会聚焦可点击控件",
      ],
      answer: 1,
      explanation:
        "无障碍焦点不会随输入焦点自动恢复；旧节点消失后焦点回退，需要在新页面稳定后主动迁移。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "要在 CI 中自动发现缺少标签、触控目标过小与不可操作节点，最直接的手段是？",
      options: [
        "开启 Espresso AccessibilityChecks 并跑主流程",
        "对每个页面做像素级截图对比",
        "用 monkey 随机点击十分钟",
        "在 release 包中打开 StrictMode",
      ],
      answer: 0,
      explanation:
        "AccessibilityChecks 会在交互后检查名称、触控目标与可操作性，能把无障碍回归纳入自动化流水线。",
    },
    {
      chapter: 3,
      keyPoint: 5,
      kind: "integration",
      q: "规格弹窗关闭后焦点跳回页面顶部，触发按钮仍在。要同时保证朗读连贯与焦点落点正确，最合理的修复是？",
      options: [
        "dismiss 后 requestFocus 到根布局，再播报页面标题",
        "记录触发按钮，dismiss 后对其执行 ACTION_ACCESSIBILITY_FOCUS，并让弹窗标题使用 paneTitle",
        "给弹窗根节点加 contentDescription，描述全部规格",
        "关闭弹窗时禁用 TalkBack，避免焦点跳动",
      ],
      answer: 1,
      explanation:
        "输入焦点与无障碍焦点是两套状态；恢复要针对触发节点，paneTitle 负责让用户知道发生了页面或弹窗切换。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      kind: "integration",
      q: "自定义开关用 Box 加 clickable 实现，读屏只念「可点击」。要补齐角色、状态与操作，正确的组合是？",
      options: [
        "role=Switch、stateDescription 报开/关、onClickLabel 说明动作，并合并内部文本",
        "只加 contentDescription「开关」",
        "clearAndSetSemantics 清空后不做任何补充",
        "importantForAccessibility=no，让父容器代替朗读",
      ],
      answer: 0,
      explanation:
        "读屏需要知道它是什么、现在什么状态、点击会发生什么；三者缺一，用户就只能靠猜。",
    },
  ],

  "adaptive-listdetail": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "判断当前是否应该显示双栏，最可靠的输入是？",
      options: [
        "设备型号是否为平板",
        "当前窗口的 WindowSizeClass 与可用尺寸",
        "屏幕的物理宽度",
        "smallestScreenWidthDp 资源值",
      ],
      answer: 1,
      explanation:
        "分屏、折叠与桌面窗口都会改变可用宽度，只有当前窗口尺寸能反映真实布局空间。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "双栏布局的选中项应存在哪里，才能在折叠展开与进程重建后都恢复？",
      options: [
        "Composable 的 remember 变量",
        "Activity 的普通字段",
        "ViewModel 的 SavedStateHandle 中保存稳定 id",
        "RecyclerView 的滚动位置",
      ],
      answer: 2,
      explanation:
        "remember 与普通字段都随进程消失，滚动位置也不等于选中项；SavedStateHandle 能跨重建保存小状态。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "双栏下已有选中项时按返回键，符合视觉粒度的行为是？",
      options: [
        "直接退出页面",
        "先清空选中，让右侧回到占位态，再按一次退出",
        "自动打开列表第一项",
        "把详情压入返回栈",
      ],
      answer: 1,
      explanation:
        "返回应先撤销最近一次可见变化；把详情压栈会造成重复详情，直接退出则让用户失去上下文。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "SlidingPaneLayout 中右侧详情被遮住时，关于其 Fragment 生命周期，正确的是？",
      options: [
        "一定处于 STARTED 以下",
        "可能仍处于 RESUMED，需按可见性判断统计与播放",
        "View 已被销毁，只剩实例",
        "与左侧共享 ViewModelStore 但不同实例",
      ],
      answer: 1,
      explanation:
        "两个 Fragment 都在同一 Activity 中 attach，被遮住不等于停止；曝光与自动播放必须按实际可见性去重。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "验证自适应布局时，最不值得放进测试矩阵的是？",
      options: [
        "折叠态展开前后",
        "分屏窗口压到 600dp",
        "字体放大 200% 后的双栏",
        "只在旗舰手机竖屏截一张图",
      ],
      answer: 3,
      explanation:
        "单设备单姿态无法覆盖窗口变化、折叠与字体缩放，最容易漏掉真实的自适应失败。",
    },
    {
      chapter: 3,
      keyPoint: 5,
      kind: "integration",
      q: "单栏详情页打开时用户把折叠屏展开，最合理的状态迁移是？",
      options: [
        "重建 Activity 并重新从列表 navigate 到详情，保证栈正确",
        "保留选中 id，布局切换为双栏并直接渲染详情，不新增返回栈记录",
        "清空选中，回到列表，让用户重新选择",
        "把详情页复制一份放到右侧，左侧保留旧列表",
      ],
      answer: 1,
      explanation:
        "布局是状态的投影，展开只改变呈现方式；重放导航会制造重复详情，清空选中则丢失用户上下文。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      kind: "integration",
      q: "团队把列表与详情拆成两个 Activity 做 Activity Embedding，希望共享选中状态。正确的做法是？",
      options: [
        "用 Activity 级 ViewModel 直接共享，因为并排显示在同一个任务里",
        "通过结果回调或数据层同步选中 id，两个 Activity 各自持有自己的状态",
        "把选中 id 写进静态单例，进程死亡后仍可靠",
        "让两个 Activity 共用同一个 ViewModelStore，系统会自动合并",
      ],
      answer: 1,
      explanation:
        "两个 Activity 的 ViewModelStore 独立，不能共享；跨页状态要走结果回调或数据层，并考虑进程重建。",
    },
  ],

  "espresso-idling": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Espresso 在执行下一次 onView 之前，必须同时满足的条件是？",
      options: [
        "主线程消息队列空闲且所有 IdlingResource 为 idle",
        "所有网络请求完成",
        "屏幕完成一次绘制",
        "进程中没有后台线程",
      ],
      answer: 0,
      explanation:
        "Espresso 只观测主线程队列与已注册资源，网络与绘制不在默认同步范围内。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "IdlingResource 的 isIdleNow 实现，必须满足？",
      options: [
        "每次调用都发起一次查询",
        "幂等、非阻塞、最终返回 true",
        "只在主线程调用一次",
        "永远返回 false 直到测试结束",
      ],
      answer: 1,
      explanation:
        "它会被高频轮询，阻塞会拖住主线程，不幂等会让等待状态错乱，最终必须能变为 idle。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "OkHttp 请求完成后才更新 UI，测试需要在断言前等待。最合适的做法是？",
      options: [
        "Thread.sleep(2000)",
        "包装 Callback，在 begin/end 中维护计数并注册 IdlingResource",
        "把请求改成同步并放在主线程",
        "断言前连续调用两次 onView",
      ],
      answer: 1,
      explanation:
        "把跨线程的请求生命周期显式暴露给 Espresso，测试等到状态而不是等到固定时长。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "关于 IdlingResource 的注册与注销，正确的是？",
      options: [
        "全局注册一次，测试之间不用管",
        "在 @Before/@After 成对注册注销，单例资源要在用例间重置计数",
        "只在失败时注销",
        "由生产代码在 Application 中注册",
      ],
      answer: 1,
      explanation:
        "残留资源会污染后续用例；生产代码不应携带测试钩子，资源应跟着测试生命周期走。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "协程里使用 delay(1000) 的 ViewModel，在 Compose 测试中最稳妥的处理是？",
      options: [
        "真实等待一秒",
        "注入 TestDispatcher，用 runTest 推进虚拟时间",
        "把 delay 改成 Thread.sleep",
        "关闭 TestDispatcher",
      ],
      answer: 1,
      explanation:
        "虚拟时间让 delay 立即完成，测试不依赖真实时长，也不会引入新的阻塞。",
    },
    {
      chapter: 3,
      keyPoint: 5,
      kind: "integration",
      q: "计数型 IdlingResource 偶尔在 CI 超时，日志显示 end 被调用了两次。最可能的原因与修复是？",
      options: [
        "begin 太少；把 begin 移到主线程",
        "回调重试或异常路径导致重复 end；用 try/finally 保证成对，并在计数归零时只通知一次",
        "Espresso 版本太旧；升级到最新即可",
        "isIdleNow 返回太快；在方法里加 sleep",
      ],
      answer: 1,
      explanation:
        "重复通知会让等待状态错乱，异常路径漏减则永远等不到 idle；成对与单次通知是计数型资源的基本约束。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      kind: "integration",
      q: "结算页同时依赖 OkHttp、Room 与图片加载。要让 UI 测试稳定，最合理的组合是？",
      options: [
        "三条链路都加 Thread.sleep，按最长耗时等待",
        "网络用 MockWebServer 与包装回调，数据库用内存 Room 并同步等待事务，图片用同步 fake，只在必要处注册 IdlingResource",
        "把三条链路都改成 WorkManager 后台任务",
        "只在真机上跑，模拟器不跑结算页",
      ],
      answer: 1,
      explanation:
        "越靠近底层越应该用同步 fake 消除不确定性，UI 层只保留必要的资源等待与一条真实链路冒烟。",
    },
  ],

  "screenshot-testing": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "截图测试反复出现一两个像素的差异，最不可能的原因是？",
      options: [
        "字体渲染与抗锯齿差异",
        "系统时间或随机数据未固定",
        "语言与时区未固定",
        "业务逻辑的分支覆盖率不足",
      ],
      answer: 3,
      explanation:
        "覆盖率影响行为是否被测试，不会直接改变同一状态的渲染像素。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "关于 Paparazzi 与 Roborazzi，描述准确的是？",
      options: [
        "两者都必须连接真机",
        "Paparazzi 基于 layoutlib，Roborazzi 基于 Robolectric 原生图形",
        "两者都不需要 Android 资源",
        "Roborazzi 只能测试 Compose",
      ],
      answer: 1,
      explanation:
        "两者都跑在 JVM，但渲染路径不同；选择取决于保真度与现有测试栈。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "Golden 图更新的合理流程是？",
      options: [
        "CI 失败就自动覆盖",
        "开发者本地执行 record，审阅 diff 后在 PR 中提交并说明原因",
        "删除旧图让测试重新生成",
        "把阈值调到无限大",
      ],
      answer: 1,
      explanation:
        "基准变化必须可审阅、可追溯；CI 只验证不写入，避免视觉回归被悄悄绕过。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "页面包含当前时间与服务端头像，截图测试应？",
      options: [
        "每次运行前清空缓存",
        "注入固定时钟与固定图片 fake，必要时用稳定占位",
        "等网络加载完再截图",
        "关闭时间显示",
      ],
      answer: 1,
      explanation:
        "动态内容必须变成固定输入，否则同一份代码每天都会产生不同基准。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "截图测试最不适合替代的是？",
      options: [
        "布局回归",
        "深色模式视觉检查",
        "点击后的业务行为断言",
        "字体放大后的截断检查",
      ],
      answer: 2,
      explanation:
        "截图只证明渲染结果，不证明交互后的状态与请求；行为断言仍需独立测试。",
    },
    {
      chapter: 3,
      keyPoint: 5,
      kind: "integration",
      q: "同一组件在本地通过、在 CI 上持续出现轻微偏移。要定位并消除差异，最合理的顺序是？",
      options: [
        "先调大阈值，再观察一周",
        "固定 JDK、AGP、字体与渲染模式，比较本地与 CI 的渲染环境，必要时按环境生成 golden 并记录差异来源",
        "把截图测试从 CI 移除，只保留本地",
        "改为真机截图，忽略 JVM 渲染",
      ],
      answer: 1,
      explanation:
        "偏移通常来自渲染环境而非代码；先把环境变量收敛，再决定是统一镜像还是分环境维护基准。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      kind: "integration",
      q: "团队要覆盖加载、空、错误、成功四种状态，同时控制维护成本。最合适的策略是？",
      options: [
        "每个状态截整页大图，越多越好",
        "用固定 fixtures 对组件与关键页面分状态截图，配合行为断言与无障碍检查，只对高风险页面做整页 golden",
        "只截成功态，其他状态靠人工",
        "用 monkey 随机操作后截图",
      ],
      answer: 1,
      explanation:
        "组件级截图成本低、定位准，整页 golden 留给高风险流程；截图之外仍需行为与无障碍检查补位。",
    },
  ],

  "keystore-crypto": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Android Keystore 中的密钥，应用进程能拿到的是？",
      options: [
        "明文密钥字节",
        "密钥别名与运算结果，密钥材料不可导出",
        "可以导出到文件备份",
        "可以跨设备自动同步",
      ],
      answer: 1,
      explanation:
        "密钥留在 TEE、StrongBox 或软件 Keystore 中，应用只能通过别名发起运算。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "AES-GCM 加密时复用同一个 IV，最直接的后果是？",
      options: [
        "密文变长",
        "泄露明文关系并可能被伪造",
        "密钥自动轮换",
        "只影响性能",
      ],
      answer: 1,
      explanation:
        "nonce 复用破坏 GCM 的机密性与认证安全，必须每次生成随机 IV 并随密文保存。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "密钥只允许生物识别认证、未允许设备凭据，用户新增指纹后最可能发生？",
      options: [
        "密钥自动迁移",
        "密钥永久失效，需要重新认证或重建",
        "密钥强度下降",
        "没有任何影响",
      ],
      answer: 1,
      explanation:
        "生物识别 enrollment 变化会让认证绑定密钥失效，这是安全属性，必须设计降级路径。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "升级加密算法时，正确的密钥轮换方式是？",
      options: [
        "原地修改现有密钥参数",
        "新建别名并用新密钥重加密，旧密钥保留到迁移完成",
        "删除旧密钥再生成",
        "把密钥导出后重新导入",
      ],
      answer: 1,
      explanation:
        "密钥不可导出且旧数据仍在，必须用新别名重加密并保留旧密钥直到迁移结束。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "Keystore 能提供的安全保证是？",
      options: [
        "防止拥有应用权限的运行时被 Hook",
        "密钥材料不进入应用内存，运算在安全环境完成",
        "替代服务端鉴权",
        "防止设备被 root",
      ],
      answer: 1,
      explanation:
        "Keystore 保护密钥材料与运算，不防同身份运行时攻击，也不能替代服务端授权。",
    },
    {
      chapter: 3,
      keyPoint: 5,
      kind: "integration",
      q: "笔记应用要支持生物识别解锁，同时允许用户关闭锁屏。最合理的设计是？",
      options: [
        "所有笔记密钥都绑定生物识别，关闭锁屏即丢弃数据",
        "内容密钥用 Keystore 保护，生物识别只解包一把会话密钥；认证失效时回退到账号密码重新解包，并保留可恢复路径",
        "把密钥硬编码在 native 库中，避免失效",
        "关闭锁屏时把密钥导出到 SharedPreferences",
      ],
      answer: 1,
      explanation:
        "认证绑定应放在会话密钥层，内容密钥保持可恢复；失效时用账号体系降级，而不是让数据永久丢失。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      kind: "integration",
      q: "用户换机后从备份恢复应用数据，最可能遇到什么，如何设计？",
      options: [
        "Keystore 密钥随备份迁移，无需处理",
        "Keystore 密钥不随备份迁移，恢复后的密文无法解密；应要求重新登录并从服务端拉取或重新加密",
        "只要开启 allowBackup 就能解密",
        "备份会自动重新生成相同密钥",
      ],
      answer: 1,
      explanation:
        "密钥是设备本地状态，恢复后旧密文不可解；要把重新登录与重新加密当成正常恢复路径。",
    },
  ],

  "network-security-config": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "多个 domain-config 同时匹配一个域名时，生效的是？",
      options: [
        "文件中第一个匹配项",
        "最长匹配的域名配置",
        "base-config 总是优先",
        "随机选择一条",
      ],
      answer: 1,
      explanation:
        "NSC 按域名具体性匹配，越具体的 domain-config 优先级越高。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "在 domain-config 中把 trust-anchors 写成仅 private_ca，结果会？",
      options: [
        "系统根与私有 CA 都信任",
        "只信任私有 CA，公共站点握手失败",
        "自动追加系统根",
        "只影响 WebView",
      ],
      answer: 1,
      explanation:
        "trust-anchors 是替换而非追加，漏写 system 会让公共 CA 签发的证书不再被信任。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "启用证书 pinning 后，换证当天大量用户断网。最可能缺少的是？",
      options: [
        "没有设置 cleartext",
        "没有配置备份 pin 与足够的 expiration",
        "没有开启 debug-overrides",
        "没有使用用户 CA",
      ],
      answer: 1,
      explanation:
        "缺少备份 pin 时，新证书链不在旧版本的 pin 集合里，所有请求都会失败。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "debug-overrides 的作用范围是？",
      options: [
        "所有构建",
        "仅 debuggable 构建",
        "仅 release 构建",
        "仅 WebView",
      ],
      answer: 1,
      explanation:
        "它只在 android:debuggable 为 true 时生效，release 会忽略，不能当作生产兜底。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "关于 WebView 与 NSC，描述准确的是？",
      options: [
        "WebView 完全复用 OkHttp 的 pinning",
        "WebView 的信任链由自身处理，NSC 的 pin 不保证覆盖，需要单独验证",
        "WebView 不受任何网络安全配置影响",
        "WebView 只能访问 http",
      ],
      answer: 1,
      explanation:
        "WebView 使用自己的网络栈，明文策略会受影响，但 pin 行为必须单独验证。",
    },
    {
      chapter: 3,
      keyPoint: 5,
      kind: "integration",
      q: "金融应用要求对 api.bank.com 做 pinning，同时保留系统 CA 校验与私有 CA 测试能力。最合理的配置是？",
      options: [
        "只写两个 pin，不写 trust-anchors",
        "domain-config 中同时声明 system 与私有 CA 的 trust-anchors，pin-set 配置主 pin、备份 pin 与 expiration",
        "把 base-config 的 cleartext 设为 true，方便抓包",
        "只在 debug-overrides 中加 pin",
      ],
      answer: 1,
      explanation:
        "信任锚要覆盖系统根与测试私有 CA，pin 要有备份与有效期；明文与 debug 配置不能进入生产。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      kind: "integration",
      q: "接入第三方 SDK 后，部分用户出现 SSLHandshakeException，而原生接口正常。最合理的排查顺序是？",
      options: [
        "先关闭 pinning，确认是否恢复；再核对 SDK 使用的网络栈、信任锚与证书链，分别用 release 构建验证",
        "直接把用户 CA 加进生产信任集",
        "把所有域名改成 cleartext",
        "认为是用户网络问题，不处理",
      ],
      answer: 0,
      explanation:
        "先隔离变量确认是否 pin 导致，再分别检查 SDK 的网络栈与信任配置；不能用放宽信任来掩盖问题。",
    },
  ],
};

export const ANDROID_APP_PLUS2_H_CAPSTONES = {
  "accessibility-focus": {
    title: "场景：商品详情页的读屏走查",
    scenario:
      "大促前做无障碍走查，商品详情页被 TalkBack 读成三段互相重复的内容：封面图先念出文件名，标题与价格各念一遍；点进规格弹窗后关闭，焦点又跳回页面顶部的返回按钮。页面里还有一个自绘的收藏开关，读屏只说「可点击」。研发已经给所有图片补了 contentDescription，但问题没有减少，反而多了一段「商品图」的噪音，标题也仍然无法作为页面锚点。",
    questions: [
      {
        q: "封面图与标题重复朗读，最可能的根因是？",
        options: [
          "图片 contentDescription 与标题重复，且没有从语义树移除",
          "标题没有设置 accessibilityHeading",
          "TalkBack 缓存了上一次的朗读结果",
          "价格没有合并到父容器",
        ],
        answer: 0,
        explanation:
          "装饰图不应进入语义树；重复描述与标题叠加，读屏自然念两遍，补更多描述只会加重问题。",
      },
      {
        q: "规格弹窗关闭后焦点跳回顶部，正确的修复是？",
        options: [
          "dismiss 后 requestFocus 到根布局",
          "记录触发节点并恢复无障碍焦点，触发节点不存在时聚焦标题并播报",
          "给弹窗加 contentDescription",
          "禁用弹窗动画",
        ],
        answer: 1,
        explanation:
          "输入焦点不等于无障碍焦点；恢复要针对触发节点，节点已移除才回退到标题。",
      },
      {
        q: "自绘收藏开关要让读屏正确播报角色、状态和动作，应补什么？",
        options: [
          "只加 contentDescription「收藏」",
          "role=Switch、stateDescription 报开/关、onClickLabel 说明动作",
          "clearAndSetSemantics 清空后不做补充",
          "importantForAccessibility=no",
        ],
        answer: 1,
        explanation:
          "读屏需要知道控件是什么、当前什么状态、点击后发生什么；只给名称无法让用户判断是否已收藏。",
      },
    ],
  },

  "adaptive-listdetail": {
    title: "场景：邮件客户端的平板与折叠屏适配",
    scenario:
      "邮件客户端从手机单栏扩展到平板双栏。灰度后发现：折叠屏展开时右侧详情消失，用户要重新点一次；双栏下按返回直接退出应用，用户以为会回到列表；分屏把窗口压到 600dp 以下时，右侧内容被挤成一条细缝；字体放大到 200% 后，双栏标题全部截断。代码里选中项存在 remember 中，双栏与单栏各自维护一套导航，断点在启动时读取一次后不再更新。",
    questions: [
      {
        q: "折叠屏展开后详情消失，根因是？",
        options: [
          "选中项存在 remember，布局切换后被重置",
          "WindowSizeClass 没有更新",
          "详情页没有 ViewModel",
          "返回栈被系统清空",
        ],
        answer: 0,
        explanation:
          "选中项必须提升到布局之上并存入 SavedStateHandle；remember 在布局切换时无法承载跨形态状态。",
      },
      {
        q: "双栏下按返回直接退出，合理修复是？",
        options: [
          "拦截返回，先清空选中让右侧回到占位态，再退出",
          "把详情压入返回栈",
          "禁用返回键",
          "每次返回都重建 Activity",
        ],
        answer: 0,
        explanation:
          "返回粒度应与视觉变化一致；先撤销选中，再退出页面，避免用户失去上下文。",
      },
      {
        q: "字体放大后双栏截断，最合适的验证与修复组合是？",
        options: [
          "固定字体大小，禁止用户调整",
          "用 sp 与自适应高度，断点同时考虑字体缩放，并在 200% 下截图回归",
          "只测默认字体，其他交人工",
          "直接把双栏改成单栏",
        ],
        answer: 1,
        explanation:
          "字号与可用高度都会影响双栏是否成立；布局要自适应，测试矩阵要包含放大字号。",
      },
    ],
  },

  "espresso-idling": {
    title: "场景：结算页的随机超时",
    scenario:
      "结算页的 Espresso 用例在本地稳定通过，在 CI 上大约三成超时。用例在点击提交订单后立刻断言成功页，中间有 OkHttp 下单、Room 写订单、图片加载三个异步链路。研发最初的修复是把等待从一秒加到三秒，失败率降到两成；后来又加了一个全局 IdlingResource，但它的 isIdleNow 里查询数据库，CI 开始出现主线程卡死。日志里还能看到 end 被调用了两次，而资源是挂在 Application 上的单例。",
    questions: [
      {
        q: "点击后立刻断言导致超时，最直接的修复是？",
        options: [
          "把断言改成 sleep 五秒",
          "为三条异步链路建立可观测的 idle 状态，或改用同步 fake，让 Espresso 等到状态而不是时长",
          "增加用例重试次数",
          "关闭页面动画",
        ],
        answer: 1,
        explanation:
          "sleep 只是把不确定性换成固定等待；Espresso 需要知道任务何时结束，而不是等一个猜出来的时长。",
      },
      {
        q: "全局资源在 isIdleNow 里查数据库导致卡死，原因是？",
        options: [
          "查询太慢",
          "isIdleNow 在主线程高频调用，阻塞会拖住轮询，甚至与后台线程互锁",
          "数据库没有索引",
          "IdlingResource 不支持 Room",
        ],
        answer: 1,
        explanation:
          "isIdleNow 必须非阻塞且幂等；把 IO 放进去会直接卡住 Espresso 的主线程检查。",
      },
      {
        q: "end 被调用两次，最合理的修复是？",
        options: [
          "删除所有 begin",
          "用 try/finally 保证成对，计数归零只通知一次，并在测试间重置资源",
          "把 end 改成空实现",
          "继续调大超时时间",
        ],
        answer: 1,
        explanation:
          "重复 end 会让计数提前归零或下溢，造成假通过或错乱；成对与单次通知是计数型资源的基本要求。",
      },
    ],
  },

  "screenshot-testing": {
    title: "场景：设计系统组件的截图回归",
    scenario:
      "设计系统升级后，团队为按钮、输入框、卡片和结算页加了截图测试。第一周 CI 频繁失败：同一份代码在本地与 CI 的阴影差两个像素；卡片里的头像偶尔空白；深色模式截图在夜间构建时才失败。有人提议把阈值调到百分之五，并让失败的 golden 自动覆盖。另一个问题是结算页包含实时汇率，截图每次都不一样，评审时无法判断差异是真实回归还是数据抖动。",
    questions: [
      {
        q: "本地与 CI 阴影差两个像素，最合理的处理是？",
        options: [
          "调大阈值到百分之五",
          "固定渲染环境（JDK、AGP、字体、渲染模式），比较差异来源，必要时按环境维护 golden",
          "删除阴影效果",
          "全部改为真机截图",
        ],
        answer: 1,
        explanation:
          "先收敛环境变量，再决定统一镜像还是分环境基准；直接调阈值会掩盖真实回归。",
      },
      {
        q: "卡片头像偶尔空白，根因通常是？",
        options: [
          "图片异步加载未固定",
          "卡片圆角绘制错误",
          "字体缺失",
          "深色模式颜色反转",
        ],
        answer: 0,
        explanation:
          "异步图片是典型的非确定输入，应使用同步 fake 或固定占位资源。",
      },
      {
        q: "实时汇率导致截图不稳定，正确做法是？",
        options: [
          "注入固定汇率 fixture 与固定时钟，对动态区域用稳定占位",
          "每次截图前刷新汇率",
          "删除汇率展示",
          "只在凌晨运行截图任务",
        ],
        answer: 0,
        explanation:
          "截图测试要求可复现输入；把动态数据替换为固定 fixture，才能让差异只反映代码变化。",
      },
    ],
  },

  "keystore-crypto": {
    title: "场景：笔记应用的本地加密与换机",
    scenario:
      "笔记应用把正文加密后写入数据库，密钥放在 Android Keystore，并开启生物识别解锁。灰度后发现三类问题：部分用户在新增指纹后无法解密旧笔记；换机恢复备份后所有笔记变成乱码；一位安全研究员指出，代码在 GCM 加密时把 IV 固定为全零，理由是方便解密。此外，密钥别名只有一个，算法参数升级时研发直接删除了旧别名，导致旧数据永久打不开。",
    questions: [
      {
        q: "新增指纹后旧笔记无法解密，最可能的原因是？",
        options: [
          "密钥设置了认证绑定，生物识别 enrollment 变化导致失效",
          "数据库文件损坏",
          "IV 被复用",
          "备份没有开启",
        ],
        answer: 0,
        explanation:
          "认证绑定密钥会因锁屏或生物特征变化而失效，这是安全属性，需要降级路径而不是当作偶发异常。",
      },
      {
        q: "换机恢复后乱码，正确设计是？",
        options: [
          "依赖 Keystore 密钥随备份迁移",
          "识别密钥不可迁移，恢复后要求重新登录并从服务端拉取或用新密钥重加密",
          "把密钥写进备份文件",
          "关闭本地加密",
        ],
        answer: 1,
        explanation:
          "Keystore 密钥不进入备份，换机后旧密文不可解；恢复流程要把重新登录与重新加密当成正常路径。",
      },
      {
        q: "固定全零 IV 与删除旧别名，分别会造成什么？",
        options: [
          "只影响性能；只影响启动速度",
          "IV 复用破坏 GCM 安全性；删除旧别名使旧数据永久无法解密",
          "都没有影响，只要密钥还在",
          "只影响多用户场景",
        ],
        answer: 1,
        explanation:
          "nonce 复用会泄露明文关系并允许伪造；删除旧密钥则让按旧别名加密的数据失去解密能力。",
      },
    ],
  },

  "network-security-config": {
    title: "场景：银行 App 的换证事故",
    scenario:
      "银行 App 对 api.bank.com 启用了 NSC pinning，主 pin 与备份 pin 都指向旧证书链。证书到期前团队换了新证书，但没有发布带新 pin 的版本。换证当天，旧版本用户大面积出现 SSLHandshakeException，客服收到大量投诉。应急时有人提议在生产配置里信任用户 CA，并把 cleartext 打开以便抓包；同时发现 WebView 里的活动页仍能打开，但原生接口全部失败。",
    questions: [
      {
        q: "换证后旧版本大面积失败，根因是？",
        options: [
          "没有配置备份 pin 或备份 pin 未覆盖新链，且 expiration 与轮换计划不匹配",
          "没有开启 cleartext",
          "没有使用用户 CA",
          "WebView 没有配置 pin",
        ],
        answer: 0,
        explanation:
          "备份 pin 必须覆盖下一把密钥，且要等旧版本退场后再切证书；否则新旧链无法同时通过校验。",
      },
      {
        q: "应急方案中，哪一项绝对不能做？",
        options: [
          "回滚服务端证书",
          "发布带新 pin 的版本",
          "在生产信任用户 CA 并开启 cleartext",
          "增加错误监控",
        ],
        answer: 2,
        explanation:
          "信任用户 CA 与开启明文会把中间人攻击面直接放大，属于用安全换可用性的错误兜底。",
      },
      {
        q: "为什么 WebView 能打开而原生接口失败？",
        options: [
          "WebView 使用自己的网络栈与信任处理，NSC 的 pin 不保证覆盖",
          "WebView 不受 TLS 影响",
          "原生接口没有网络权限",
          "WebView 自动绕过证书校验",
        ],
        answer: 0,
        explanation:
          "WebView 的证书处理独立于 OkHttp 与平台 TLS，必须单独验证 pin 与 SSL 错误处理。",
      },
    ],
  },
};
