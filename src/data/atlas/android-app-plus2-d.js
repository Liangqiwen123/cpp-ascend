// Native Atlas · Android 应用与架构 · 架构与工程扩容（D 组）
// 六个进阶专题：导航结果、Paging 3、WorkManager、Proto DataStore、构建变体、模块化与动态特性。
// 每个专题 7 道章节检查：5 道对应 keyPoint 0..4，2 道为跨知识点综合（keyPoint 5/6）。
// 代码为示意，省略 import 与部分样板；全部使用普通字符串，避免模板字面量。

export const ANDROID_APP_PLUS2_D_TOPICS = [
  {
    id: "navigation-result",
    domainId: "android-app",
    module: "架构与工程",
    title: "Navigation 类型安全路由与结果回传",
    subtitle: "把路由当成带类型的契约，把结果当成返回栈条目之间的一次性消息。",
    minutes: 40,
    difficulty: 3,
    tags: ["Navigation", "类型安全路由", "SavedStateHandle", "结果回传", "多返回栈"],
    keyPoints: [
      "类型安全路由用可序列化的路由类生成匹配与解析，参数错误在编译期暴露",
      "结果写入前一个返回栈条目的 SavedStateHandle，而不是共享 ViewModel 或全局单例",
      "结果的生存边界是目标条目：条目出栈，handle 与结果一起销毁",
      "SavedStateHandle 会随条目保存，结果必须显式消费或按事件 id 去重",
      "多返回栈与嵌套图会改变 previousBackStackEntry 的指向，跨图回传要显式设计",
    ],
    sections: [
      {
        type: "p",
        text: "Navigation 早期把路由写成字符串，参数靠拼接与手工解析。拼错键、漏掉 URL 编码、把枚举写成序号，都要到运行时才暴露。2.8 之后的类型安全路由用可序列化的路由类描述目的地，NavHost 以泛型声明，跳转直接传对象。序列化器据此生成路由模式、参数类型与默认值，调用方不再接触字符串，错误从运行时前移到编译期。迁移时不必一次性重写全部目的地：新旧路由可以共存，入口处用 toRoute 与字符串路由桥接，但桥接层要限定在一个模块内，避免两套参数校验长期并行。类型安全路由也不是免费的：每个路由类都会生成序列化器，目的地很多时要注意生成代码对包体的影响，只用于调试的路由不要带进发布包。字符串路由的优势是可以在配置或服务端下发，类型安全路由牺牲了这部分动态性；需要动态目的地时，保留一层显式的解析与校验。",
      },
      {
        type: "h",
        text: "类型安全路由把契约交给编译器",
      },
      {
        type: "p",
        text: "类型安全不等于可以随意传对象。参数最终仍要编码进 URL 或 Bundle，因此只适合 id、枚举、短字符串这类小数据；复杂类型要自定义 NavType，并明确空值与默认值的语义。可空参数必须显式声明，否则序列化器分不清缺省与空串。深层链接把外部 URL 映射到同一路由，参数校验要与内部跳转共用一份声明，不能各写一套。路由类改名等于改协议，发布前要按兼容性对待。自定义 NavType 要同时实现 parseValue 与 serializeAsValue，任何一侧不对称都会让进程恢复后的参数丢失；集合参数应显式声明元素类型，不要依赖字符串分隔符。参数默认值写在路由类主构造里，生成模式时会编码为可选查询参数，缺省与显式传默认值在语义上并不完全相同。路由参数的编码规则与 URL 查询参数一致，空格、斜杠与中文都要经过编码，自己拼字符串最容易在这里出错。",
      },
      {
        type: "code",
        title: "用路由类声明目的地并读取参数",
        language: "kotlin",
        code: '@Serializable\ndata class DetailRoute(val id: String, val tab: Int = 0)\n\nNavHost(navController, startDestination = FeedRoute) {\n    composable<FeedRoute> {\n        FeedScreen(onOpen = { id -> navController.navigate(DetailRoute(id)) })\n    }\n    composable<DetailRoute> { entry ->\n        val route = entry.toRoute<DetailRoute>()\n        DetailScreen(id = route.id, tab = route.tab)\n    }\n}',
      },
      {
        type: "p",
        text: "参数进入目的地后由 SavedStateHandle 承载，而不是塞进 ViewModel 构造函数。它随 NavBackStackEntry 保存，进程重建后仍能读回，也正好是结果回传的载体。需要区分两类数据：页面恢复所需的输入参数，以及一次性的返回结果。前者应稳定、可序列化、体积小；后者必须带消费语义。把两者混在同一个键上，就会出现旋转后重复提示、返回后仍读到旧结果的现象。SavedStateHandle 的键最好由路由类或常量集中定义，避免字符串在两处漂移；读取用 getStateFlow 还是一次性 get，取决于 UI 是否需要响应参数变化。目的地被复用时，例如 singleTop 再导航到同一路由，handle 可能保留上一次的值，需要判断这是新意图还是旧状态。不要把大对象塞进 handle，它最终仍要进入 Bundle，事务缓冲区超限时会在导航时抛异常。",
      },
      {
        type: "h",
        text: "结果回传的边界是返回栈条目",
      },
      {
        type: "table",
        headers: ["方式", "作用域", "适用场景", "主要风险"],
        rows: [
          ["共享 ViewModel", "Activity 或导航图", "同一流程内共享状态", "作用域过大，状态残留"],
          ["SavedStateHandle", "前一个返回栈条目", "B 返回 A 的一次性结果", "重复消费与恢复"],
          ["Fragment Result", "FragmentManager", "Fragment 间短程通信", "跨管理器无效"],
          ["导航参数", "目标条目", "进入页面的输入", "大对象与兼容性"],
        ],
      },
      {
        type: "p",
        text: "推荐写法是：B 页结束前把结果写进 previousBackStackEntry 的 SavedStateHandle，A 页进入 RESUMED 后读取并立即移除。结果因此与 A 的条目同生命周期，B 出栈不影响它，A 出栈则一起销毁。不要从 B 观察 A 的 handle，也不要用全局单例中转，这两条路都绕开了返回栈的生命周期。结果写入应发生在 B 页真正结束的路径上，而不是 onPause 或 onStop，否则用户切后台也会产生一次结果。A 页观察结果时要把生命周期限定在 STARTED，避免在后台消费后无法展示。多个结果并发返回时，单键覆盖会丢消息，应该用带自增序号的队列，或让每次返回只携带一个业务事件。如果结果需要跨进程或跨任务保留，应该落库并由 A 页按 id 重新查询，handle 只负责页面间的短程交付。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "结果不是事件总线",
        text: "SavedStateHandle 会随条目保存，写入后不会自动消失。配置变更或进程恢复可能让观察者再次收到同一个值。写入方要用唯一键覆盖旧值，读取方消费后立即 remove，或把结果包成带 id 的事件，由接收方按 id 去重。",
      },
      {
        type: "h",
        text: "多返回栈与恢复路径",
      },
      {
        type: "p",
        text: "开启多返回栈后，每个导航图维护自己的返回栈，previousBackStackEntry 只指向当前图内的上一个节点。跨图回传要显式约定：要么写进目标图的起始条目，要么通过宿主级状态容器转发，不能假设它一定是想象中的页面。嵌套图还会改变 ViewModel 作用域，navGraphViewModels 拿到图级 Store，页面出栈后仍存活，适合流程共享，不适合一次性结果。多返回栈的恢复也更容易出错：每个图的栈分别保存，深层链接直接落到子图时，返回键应该回到该图的起始页而不是应用首页。测试时要断言每个图的栈深度与当前目的地，不能只看屏幕上的页面。",
      },
      {
        type: "list",
        items: [
          "返回后结果重复弹出：检查是否只读不删，或把结果写进共享 ViewModel",
          "深层链接参数丢失：确认路由与 URL 模式共用同一份参数声明",
          "结果写入后读不到：确认 previousBackStackEntry 非空且写入发生在 pop 之前",
          "旋转后结果消失：确认结果写在条目 handle，而不是 B 页自己的字段",
          "跨图回传失效：检查当前图边界，previousBackStackEntry 不会跨图",
        ],
      },
    ],
    interview: [
      {
        q: "类型安全路由能保证什么，又不能保证什么？",
        a: "它保证目的地与参数的类型、名称和默认值在编译期一致，减少拼写与解析错误。它不保证参数可序列化、体积合理或跨版本兼容；路由类改名、字段删除仍会破坏旧链接与旧状态。",
        level: "高频",
      },
      {
        q: "为什么结果要写进前一个条目的 SavedStateHandle？",
        a: "返回栈条目是页面生命周期的真实边界，handle 随条目保存与销毁。写进共享 ViewModel 会把作用域放大到整个流程，写进全局单例则会跨页面残留，两者都难以随返回清理。",
        level: "高频",
      },
      {
        q: "旋转后结果被重复消费，根因是什么？",
        a: "结果写入 handle 后不会自动消失，配置变更重建观察者时会再次拿到旧值。需要消费后 remove，或给事件带唯一 id 并在接收端记录已处理的 id。",
        level: "进阶",
      },
      {
        q: "多返回栈下 previousBackStackEntry 为什么可能为空？",
        a: "每个图有独立返回栈，当前图处于起始节点时没有上一个条目。跨图回传必须写到目标图的条目或宿主级容器，不能依赖导航控制器的隐式指向。",
        level: "进阶",
      },
      {
        q: "导航参数为什么不适合放大对象？",
        a: "参数要编码进 URL 或 Bundle，走 Binder 时受事务缓冲区限制，过大直接抛异常；序列化成本也会推高页面打开耗时。大对象应传 id，由目的地从数据库或缓存读取。",
        level: "系统",
      },
      {
        q: "如何测试导航结果链路？",
        a: "用 TestNavHostController 与真实目的地构造返回栈，分别覆盖正常返回、旋转和进程恢复；断言结果值、消费标记与栈深度，而不是只断言一次弹窗。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "类型安全路由的校验主要发生在？",
        options: [
          "运行时解析 URL 时",
          "编译期与序列化器生成阶段",
          "安装时",
          "首帧渲染时",
        ],
        answer: 1,
        explanation: "路由类与 NavHost 的泛型在编译期绑定，序列化器生成模式与参数解析，错误提前暴露。",
      },
      {
        q: "B 页把结果写到 previousBackStackEntry 的 SavedStateHandle，A 页出栈后结果会？",
        options: [
          "永久保留",
          "转移到 Activity",
          "随 A 的条目销毁",
          "自动写回 B",
        ],
        answer: 2,
        explanation: "结果的生命周期绑定目标条目，条目出栈时 handle 一起清除。",
      },
      {
        q: "避免旋转后重复消费结果，最直接的做法是？",
        options: [
          "用全局单例",
          "读取后立即 remove 或按事件 id 去重",
          "把结果存进 ViewModel",
          "禁止配置变更",
        ],
        answer: 1,
        explanation: "handle 会随状态保存，只有消费标记或 remove 才能阻断重放。",
      },
    ],
  },
  {
    id: "paging3",
    domainId: "android-app",
    module: "架构与工程",
    title: "Paging 3 的失效、远程中介与加载状态",
    subtitle: "分页不是列表加页码，而是一条可失效、可重试、可观测的数据流水线。",
    minutes: 42,
    difficulty: 3,
    tags: ["Paging 3", "PagingSource", "RemoteMediator", "LoadState", "失效"],
    keyPoints: [
      "PagingSource 是唯一数据源，刷新由 invalidate 触发，load 返回 Page 或 Error",
      "RemoteMediator 协调网络与本地库，用 REFRESH、PREPEND、APPEND 决定拉取方向",
      "LoadState 按 refresh、prepend、append 三路分别暴露，UI 必须分别呈现",
      "占位符能让滚动条稳定，但要求可估总数，关闭后跳转依赖 itemKey 与 jumping 支持",
      "PagingData 是冷流，重复 collect 会重复加载，要用 cachedIn 并收敛收集点",
    ],
    sections: [
      {
        type: "p",
        text: "分页常被简化成页码加列表，真正难的是三件事：数据从哪里来、什么时候失效、界面如何知道正在加载还是已经到底。Paging 3 把这三件事拆成 PagingSource、RemoteMediator 与 LoadState。PagingSource 描述单个数据源的快照与加载；RemoteMediator 协调网络和本地数据库；LoadState 把加载过程暴露给 UI。三者职责清楚，失败模式才有地方安放。分页的目标不是把数据一次搬完，而是让任意滚动位置都能在有限时间内给出可用内容。离线优先的应用还要考虑本地缓存与网络刷新谁先返回、两者如何合并，以及用户快速滑动时是否取消过期的请求。把这些决策写进数据层，UI 只消费状态，分页行为才可测试。引入 Paging 之前先确认列表是否真的需要分页：固定几十条配置项用普通列表更简单，分页的复杂度只有在数据量、增量更新与错误恢复同时存在时才划得来。",
      },
      {
        type: "h",
        text: "PagingSource 与失效语义",
      },
      {
        type: "p",
        text: "load 接收 key 与 loadSize，返回 Page 或 Error。getRefreshKey 决定刷新后从哪个位置重新锚定，写错会导致刷新后跳回顶部或停在空白页。invalidate 不是错误，而是通知分页器当前快照已过期，下一次收集会重建 PagingSource。Room 表变更、RemoteMediator 刷新、用户下拉都可能触发它。把 invalidate 当异常处理，会在数据正常更新时错误地展示错误态。失效期间旧快照仍可读，直到新数据就绪。不同代际与不同方向的加载可能交错返回，旧请求的结果不能直接写进新列表。自定义数据源要把 key 设计成稳定游标，而不是可变的页码；删除或插入会让页码整体偏移，游标能减少重复与漏项。加载失败时保留上一次的 key，重试才能从断点继续。",
      },
      {
        type: "code",
        title: "一个按页读取本地库的 PagingSource",
        language: "kotlin",
        code: 'class MessageSource(private val dao: MessageDao) : PagingSource<Int, Message>() {\n    override suspend fun load(params: LoadParams<Int>): LoadResult<Int, Message> =\n        try {\n            val page = params.key ?: 0\n            val rows = dao.page(page, params.loadSize)\n            LoadResult.Page(\n                data = rows,\n                prevKey = if (page == 0) null else page - 1,\n                nextKey = if (rows.isEmpty()) null else page + 1,\n            )\n        } catch (error: IOException) {\n            LoadResult.Error(error)\n        }\n\n    override fun getRefreshKey(state: PagingState<Int, Message>): Int? =\n        state.anchorPosition?.let {\n            state.closestPageToPosition(it)?.prevKey?.plus(1)\n        }\n}',
      },
      {
        type: "h",
        text: "RemoteMediator 把网络写进数据库",
      },
      {
        type: "table",
        headers: ["LoadType", "触发时机", "mediator 应做什么", "常见错误"],
        rows: [
          ["REFRESH", "首次加载或失效", "拉第一页并清理旧缓存", "不清理导致重复"],
          ["PREPEND", "向顶部滚动", "拉更早数据并前插", "把新数据追加到尾部"],
          ["APPEND", "向底部滚动", "拉下一页并后插", "重复请求同一页"],
        ],
      },
      {
        type: "p",
        text: "RemoteMediator 的 load 返回 MediatorResult.Success 或 Error，并用 endOfPaginationReached 告诉分页器是否还有更多。网络请求与数据库写入要放在同一个事务边界里，先落库再由 PagingSource 读，否则会出现列表闪空或重复条目。判断是否还有更多不能只看返回数量，服务端分页协议、去重与本地已有数据都会影响结论。错误要保留可重试的上下文，不能把一次超时当成永久结束。刷新失败时应保留旧列表，让用户继续阅读缓存，而不是用错误页替换整页内容。RemoteMediator 还要处理远端删除：本地库只增不删会让已下架内容一直存在，刷新事务里要按服务端快照做标记或清理。多数据源合并时，网络与数据库的版本号要能比较，否则旧响应覆盖新缓存。initialize 适合判断是否需要远端刷新，load 负责具体方向，两者不要把逻辑混在一起。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "invalidate 不是失败",
        text: "数据表变更触发 invalidate 时，分页器会丢弃旧快照并重建 PagingSource。UI 若把 LoadState.Error 与 invalidate 混为一谈，就会在数据正常更新时弹重试。真正要处理的是 load 返回的 Error，以及重试后仍为空的情况。",
      },
      {
        type: "h",
        text: "加载状态、占位与测试",
      },
      {
        type: "p",
        text: "LoadState 分 refresh、prepend、append 三路，组合后的 mediator 状态还要再合并。只监听 refresh 会漏掉翻页失败；只监听 append 又会让首次加载没有骨架屏。推荐用 LoadStateAdapter 承担重试与加载脚注，让列表主体只负责内容。cachedIn 把 PagingData 缓存在 ViewModel 作用域，避免旋转或重复订阅触发多次加载；但它不能替代去重，数据库与网络仍需幂等。首次进入时 refresh 处于 Loading，内容区应展示骨架而不是空白，避免被误判为空列表。组合 LoadState 时要注意 mediator 与 source 的状态不是简单相加：refresh 成功但 append 失败，列表仍应展示已有内容加底部重试。错误文案要区分首屏失败、翻页失败与空数据，否则用户不知道该重试还是该下拉刷新。下拉刷新期间不要禁用整个列表，保留滚动能让用户继续阅读旧内容。",
      },
      {
        type: "p",
        text: "占位符适合总数可估且跳转频繁的列表，它让滚动条长度稳定，代价是未加载项要渲染成骨架。关闭占位符后，快速拖拽依赖 itemKey 与 jumping 支持，没有稳定 key 的列表会跳位。测试用 TestPager 与 TestPagingSource 驱动加载状态，断言顺序是 refresh 成功、append 失败、重试后恢复，而不是只断言最终条数。列表提交交给 AsyncPagingDataDiffer 在后台计算差异，主线程只做绑定。占位符的数量估算依赖服务端总数，估算偏差会让滚动条在加载过程中跳动；如果服务端不返回总数，宁可关闭占位符。测试除了状态序列，还要断言刷新后的锚点、重复 key 与空页行为，这些才是线上最常见的回归点。上线后要监控首屏加载耗时、翻页失败率与空页率，分页问题往往先在长尾设备的弱网下出现。如果列表需要支持拖动排序，分页快照与本地顺序会冲突，应把顺序作为数据的一部分，而不是渲染时临时计算。",
      },
      {
        type: "list",
        items: [
          "刷新后跳回顶部：检查 getRefreshKey 是否返回了错误的锚点",
          "翻页重复条目：确认 mediator 写入按主键去重，nextKey 没有原地打转",
          "底部一直转圈：检查 endOfPaginationReached 与空页处理",
          "旋转后重复请求：确认 PagingData 已 cachedIn 且只有一个收集点",
          "错误态无法重试：LoadStateAdapter 的 retry 没有接到加载器",
        ],
      },
    ],
    interview: [
      {
        q: "PagingSource 的 invalidate 与 load 返回 Error 有什么区别？",
        a: "invalidate 表示快照过期，分页器会重建数据源，不是失败；Error 表示本次加载失败，需要 UI 提供重试。把两者混用会让正常刷新显示错误页。",
        level: "高频",
      },
      {
        q: "RemoteMediator 为什么要求先写数据库再读？",
        a: "PagingSource 只从本地库读，先落库能保证网络结果与列表快照一致，也避免分页键在多次请求间漂移。直接改内存列表会绕过失效与去重。",
        level: "高频",
      },
      {
        q: "getRefreshKey 写错会有什么表现？",
        a: "刷新后锚点位置错误，列表可能跳回顶部、停在空白页或重复加载同一页。它应基于 anchorPosition 找到最近的页，再返回该页的 prevKey 加一。",
        level: "进阶",
      },
      {
        q: "占位符开与关各自适合什么列表？",
        a: "可估总数、需要稳定滚动条的列表适合开启；条目高度差异大、无法估总数的信息流适合关闭，并依赖稳定 itemKey 与 jumping 支持。",
        level: "进阶",
      },
      {
        q: "cachedIn 解决了什么，又没有解决什么？",
        a: "它把 PagingData 缓存在 ViewModel 作用域，避免旋转或重复订阅触发多次加载；它不负责网络去重、数据库幂等或错误重试，这些仍要在数据源层处理。",
        level: "系统",
      },
      {
        q: "如何测试分页的失败与恢复？",
        a: "用 TestPagingSource 构造指定页与异常，用 TestPager 驱动 refresh、append 失败与重试，断言 LoadState 序列和最终数据，而不是只断言列表条数。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Room 表变更导致列表自动刷新，直接触发者是？",
        options: [
          "PagingSource.load 被再次调用",
          "invalidate 使快照失效并重建数据源",
          "RemoteMediator 被销毁",
          "LoadState 变为 Error",
        ],
        answer: 1,
        explanation: "表变更让旧快照失效，分页器重建 PagingSource 并重新加载。",
      },
      {
        q: "RemoteMediator 返回 endOfPaginationReached=true 表示？",
        options: [
          "网络永久不可用",
          "该方向没有更多数据，停止加载",
          "数据库为空",
          "需要清空缓存",
        ],
        answer: 1,
        explanation: "它是方向性的结束标记，不代表整条链路失败。",
      },
      {
        q: "避免旋转后重复请求分页，关键操作是？",
        options: [
          "把 PagingData 用 cachedIn 缓存在 ViewModel",
          "禁用配置变更",
          "每次旋转清空数据库",
          "用 GlobalScope 收集",
        ],
        answer: 0,
        explanation: "cachedIn 让 PagingData 在 ViewModel 作用域内复用，避免重新订阅触发加载。",
      },
    ],
  },
  {
    id: "workmanager",
    domainId: "android-app",
    module: "架构与工程",
    title: "WorkManager 的约束、重试与唯一工作",
    subtitle: "把后台任务当成可持久化的状态机，而不是延迟执行的定时器。",
    minutes: 38,
    difficulty: 3,
    tags: ["WorkManager", "约束", "重试退避", "唯一工作", "加急工作"],
    keyPoints: [
      "WorkRequest 持久化在数据库，进程死亡或重启后由系统重新调度，约束满足才执行",
      "唯一工作用 ExistingWorkPolicy 决定替换、保留或追加，链式工作共享父子关系",
      "Result.retry 配合指数退避，约束长期不满足时任务会停在入队状态而非失败",
      "加急工作使用独立配额，配额耗尽会降级为普通调度，不能假设立即运行",
      "doWork 可能被重复执行，Worker 必须幂等，副作用要能按业务键去重",
    ],
    sections: [
      {
        type: "p",
        text: "WorkManager 常被当成延迟执行的定时器，但它真正提供的是持久化调度：请求写入数据库，由系统在约束满足时挑一个合适窗口执行。进程被杀、设备重启后，未完成的工作仍会恢复；被用户强制停止后，要等应用再次启动才会重新调度。代价是执行时机不可精确承诺，Doze、待机分桶、厂商省电策略都会推迟它。把它当状态机而不是定时器，才能正确设计重试、取消与幂等。WorkManager 的保证是 at-least-once，不是 exactly-once。系统只承诺任务最终会被尝试，失败后是否重试、重试多少次、副作用如何收敛，都由业务定义。把任务设计成可重入的状态机，比追求一次成功更重要；每次执行都从持久化状态恢复，而不是依赖内存里的进度。",
      },
      {
        type: "h",
        text: "调度模型与约束",
      },
      {
        type: "p",
        text: "WorkRequest 描述做什么与何时能做：Constraints 约束网络、充电、电量与空闲；初始延迟只保证不早于某个时刻；周期工作的最小间隔是十五分钟，且系统会合并窗口。链式工作用 beginWith 与 then 表达依赖，前一个成功才推进，失败或取消会沿链传播。唯一工作按名字去重，ExistingWorkPolicy 决定新请求是替换、保留还是追加，名字选错会让本应并行的任务互相覆盖。约束是 AND 关系，多个条件同时满足才会运行；把不必要的约束堆上去，会让任务在低电量设备上长期不跑。链式工作的中间节点失败后，后续节点不会执行，但已成功的节点不会回滚，跨步骤的一致性要靠业务补偿。唯一工作的名字应该带业务键，避免不同用户或不同资源的任务互相替换。对时间敏感的任务不要用周期工作对时，服务端调度加推送更可控。",
      },
      {
        type: "code",
        title: "带约束、退避与唯一名的同步任务",
        language: "kotlin",
        code: 'val constraints = Constraints.Builder()\n    .setRequiredNetworkType(NetworkType.CONNECTED)\n    .setRequiresBatteryNotLow(true)\n    .build()\n\nval sync = OneTimeWorkRequestBuilder<SyncWorker>()\n    .setConstraints(constraints)\n    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)\n    .build()\n\nWorkManager.getInstance(context).enqueueUniqueWork(\n    "profile-sync",\n    ExistingWorkPolicy.REPLACE,\n    sync,\n)',
      },
      {
        type: "p",
        text: "doWork 运行在后台线程，普通工作有约十分钟的执行窗口，超时会被停止；长任务要用前台服务或加急工作，并显式声明通知与类型。Worker 返回 Result.success、failure 或 retry。retry 触发退避，下一次尝试仍受约束与配额限制。收到停止信号后，onStopped 里不要再写共享状态；数据库写入要用事务，避免留下半成品。Worker 被停止时 onStopped 会被调用，但协程取消是协作式的，阻塞 IO 不一定立刻退出；长任务要检查 isStopped 并在安全点保存进度。前台服务要声明类型并展示通知，否则在目标版本上会被系统拒绝。超过十分钟的普通任务不要靠拆分绕过限制，应该重新设计任务边界。重试次数要在业务层限制，否则永久失败的任务会持续消耗电量。",
      },
      {
        type: "h",
        text: "重试、取消与加急",
      },
      {
        type: "table",
        headers: ["需求", "推荐机制", "不能保证的事"],
        rows: [
          ["网络恢复后同步", "网络约束 + 唯一工作", "立刻执行"],
          ["失败后稍后重试", "Result.retry + 指数退避", "固定间隔"],
          ["用户点击立即上传", "加急工作 + 前台通知", "配额一定充足"],
          ["每天清理缓存", "周期工作 + 约束", "准点触发"],
        ],
      },
      {
        type: "p",
        text: "加急工作让任务尽量立即运行，甚至绕过 Doze，但它有独立的前台服务配额；配额耗尽后请求会降级成普通调度，调用方不能假设它已经加速。周期工作不适合精确对时，需要准点应在服务端或 AlarmManager 侧解决。观察状态用 WorkInfo 流，UI 只呈现入队、运行、成功、失败与取消，不要把入队当成已执行。加急工作的配额按应用计算，用户频繁触发时很容易耗尽；调用方要能接受降级，并在 UI 上说明任务已排队。周期工作的第一次执行不一定立即发生，nextScheduleTime 只是估算；观察 WorkInfo 时要注意同一个 id 可能经历多次 ENQUEUED 与 RUNNING。观察者只应在页面可见时订阅，避免后台收集触发无意义刷新。",
      },
      {
        type: "callout",
        tone: "info",
        title: "周期工作不是 cron",
        text: "最小间隔十五分钟只是下限，系统会按电量、网络与使用频率合并窗口。需要整点触发的业务应在服务端调度，或接受最长可达数小时的漂移。把周期工作当定时器，会在验收时发现它根本没有按时跑。",
      },
      {
        type: "h",
        text: "幂等与验证",
      },
      {
        type: "p",
        text: "同一个请求可能因为进程死亡、约束变化或系统重调度而执行多次，Worker 必须按业务键幂等：先查去重表，再在事务里写入结果，重复执行只更新状态。上传要带内容哈希或幂等键，删除要可重入。失败重试不要把已完成的部分重做，断点续传需要额外状态。测试用 WorkManagerTestInitHelper 与 TestDriver 把约束与延迟变成可控条件，断言入队、运行与重试序列，再覆盖强制停止后的恢复。幂等键可以来自业务主键加版本号，写入用唯一索引或 upsert 兜底；删除操作要允许重复执行，上传要能识别已完成的文件。测试除了 TestDriver，还要在真实设备上验证强制停止、重启与省电模式，因为测试环境不会完全复现系统的调度策略。多进程应用里 Worker 运行在默认进程，不要假设主进程的内存状态可用。线上要按 Worker 类名与失败原因聚合，区分约束等待、配额不足与真实异常。",
      },
      {
        type: "list",
        items: [
          "任务一直不跑：检查约束是否长期不满足，以及是否被唯一工作替换",
          "重复上传：确认 Worker 幂等键与事务去重",
          "周期任务不准：这是设计约束，不是缺陷，改用服务端调度",
          "加急没有加速：查看配额是否耗尽并已降级",
          "取消后仍写数据：在 onStopped 后停止写入并回滚事务",
        ],
      },
    ],
    interview: [
      {
        q: "WorkManager 与 AlarmManager 的边界是什么？",
        a: "WorkManager 保证在约束满足后最终执行，不保证准点；AlarmManager 适合精确时刻提醒。需要准时用后者并处理精确闹钟权限，需要可靠重试用前者。",
        level: "高频",
      },
      {
        q: "唯一工作的 ExistingWorkPolicy 如何选？",
        a: "REPLACE 适合配置已变化、旧任务无意义的同步；KEEP 适合已有任务在跑就不要重复；APPEND 适合按顺序处理同一业务键的操作。名字是作用域，选错会互相覆盖。",
        level: "高频",
      },
      {
        q: "Worker 返回 retry 后会发生什么？",
        a: "任务回到入队状态，按退避策略延迟后再次尝试，仍要满足约束与配额。次数没有硬上限，业务要自己限制并在超过阈值后返回 failure。",
        level: "进阶",
      },
      {
        q: "加急工作为什么不能当成立即执行？",
        a: "加急使用独立配额与前台服务，配额耗尽会降级为普通调度；系统还会考虑电量与前台状态。调用方只能表达优先级，不能承诺时延。",
        level: "进阶",
      },
      {
        q: "周期工作的最短间隔与漂移来自哪里？",
        a: "最小间隔是十五分钟，系统会合并唤醒窗口并按待机分桶推迟；Doze 下更明显。它适合清理与同步，不适合对时业务。",
        level: "系统",
      },
      {
        q: "如何测试 Worker 的幂等性？",
        a: "用 TestDriver 连续执行同一请求两次，断言业务表只有一条记录；再模拟进程停止后恢复，检查断点状态没有被重复写入。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "WorkManager 请求在进程被杀后？",
        options: [
          "丢失",
          "持久化并在重启后恢复调度",
          "立即执行",
          "转为崩溃日志",
        ],
        answer: 1,
        explanation: "请求存在数据库中，系统会在条件满足时重新调度。",
      },
      {
        q: "周期工作的最小间隔是？",
        options: ["1 分钟", "5 分钟", "15 分钟", "1 小时"],
        answer: 2,
        explanation: "周期工作的最小间隔是十五分钟，且实际触发还会被窗口合并。",
      },
      {
        q: "保证同一业务键不重复执行，最直接的是？",
        options: [
          "用唯一工作名并选合适策略，同时在 Worker 内做幂等",
          "增加初始延迟",
          "关闭所有约束",
          "改用 GlobalScope",
        ],
        answer: 0,
        explanation: "唯一名解决排队去重，Worker 内幂等解决重复执行，两者缺一不可。",
      },
    ],
  },
  {
    id: "datastore-proto",
    domainId: "android-app",
    module: "架构与工程",
    title: "Proto DataStore 的原子写、迁移与损坏恢复",
    subtitle: "一个进程、一个文件、一次事务：把偏好设置当成有 schema 的数据。",
    minutes: 36,
    difficulty: 2,
    tags: ["DataStore", "Protobuf", "原子写", "数据迁移", "损坏恢复"],
    keyPoints: [
      "DataStore 要求同一文件单进程单实例，多实例会抛异常并破坏一致性",
      "updateData 在单一事务里完成读改写，转换函数必须纯且不能挂起",
      "Proto schema 靠字段号演进，删除字段只能 reserve，编号与类型不能复用",
      "corruptionHandler 决定损坏时重建默认值还是向上抛，策略要按数据重要性选",
      "SharedPreferences 迁移用 SharedPreferencesMigration，迁移完成前不能删旧文件",
    ],
    sections: [
      {
        type: "p",
        text: "SharedPreferences 的 apply 是异步落盘，跨进程没有一致性保证，类型也只有字符串与集合，复杂结构只能自己拼 JSON。Proto DataStore 把整份数据建模成 protobuf 消息，用事务读写，并把类型检查交给生成代码。它适合配置、会话、草稿索引这类小体量且需要原子更新的数据，不适合大列表与高频写入。选型先看数据规模与并发模型，再看 API 顺不顺手。DataStore 的读取是异步的，首次收集要等磁盘 IO，UI 不能假设值已经就绪；用 Flow 的初始值或加载态避免首帧闪默认主题。写入失败会以异常形式抛给调用方，不能像 apply 那样静默吞掉，这对需要确认落盘成功的场景是优势。它也不适合高频写入，例如每帧保存进度，应该先聚合再落盘。配置项超过几百 KB 时，整份反序列化的成本会超过收益，应该拆成多个文件或改用数据库。DataStore 默认在 IO 调度器上执行读写，重 CPU 的序列化仍会占用 IO 线程，必要时在 Serializer 内部切到 Default。",
      },
      {
        type: "h",
        text: "单实例与事务边界",
      },
      {
        type: "p",
        text: "DataStore 用单实例约定与内存缓存维护一致性，同一文件在同一进程只能有一个实例。用 Context 的委托属性或依赖注入容器持有单例；两个 DataStoreFactory 指向同一文件，会在创建时抛 IllegalStateException，或者让缓存各说各话。跨进程访问没有内建支持，多进程场景应改用数据库或 ContentProvider，不能靠进程内约定硬扛。单例的创建时机也要注意：在 Application 里初始化最稳，ContentProvider 或多个 SDK 各自初始化容易产生竞争。测试之间要清理临时文件，否则前一个用例的实例仍占用同一路径。DataStore 的文件格式不是公开协议，不要用其他进程或脚本直接改写，升级与迁移都应由 DataStore 自己完成。文件路径要按用户隔离，切换账号时不能复用同一份配置。DataStore 的实例不能跨 Context 复用，应该用 Application Context 创建，避免 Activity 泄漏。",
      },
      {
        type: "code",
        title: "Serializer、单例与一次原子更新",
        language: "kotlin",
        code: 'object SettingsSerializer : Serializer<Settings> {\n    override val defaultValue: Settings = Settings.getDefaultInstance()\n\n    override suspend fun readFrom(input: InputStream): Settings =\n        Settings.parseFrom(input)\n\n    override suspend fun writeTo(t: Settings, output: OutputStream) {\n        t.writeTo(output)\n    }\n}\n\nval Context.settingsStore: DataStore<Settings> by dataStore(\n    fileName = "settings.pb",\n    serializer = SettingsSerializer,\n)\n\nsuspend fun setDarkMode(context: Context, enabled: Boolean) {\n    context.settingsStore.updateData { current ->\n        current.toBuilder().setDarkMode(enabled).build()\n    }\n}',
      },
      {
        type: "h",
        text: "schema 演进与类型边界",
      },
      {
        type: "table",
        headers: ["方案", "适合的数据", "原子更新", "跨进程"],
        rows: [
          ["SharedPreferences", "少量简单键值", "无", "不可靠"],
          ["Proto DataStore", "小体量结构化配置", "有", "不支持"],
          ["Room", "列表、查询、关联", "事务", "支持多进程读取"],
          ["文件 + 锁", "大对象、媒体", "需自实现", "需自实现"],
        ],
      },
      {
        type: "p",
        text: "protobuf 的兼容性建立在字段号上：新增字段用新编号并给默认值；删除字段要把编号和名字 reserve，防止后人复用导致旧数据被错误解析；不要修改已有字段的类型。枚举新增值要保证旧客户端能处理未知值，不能假设只有已知分支。可选字段与默认值要区分「未设置」和「设置为零」，否则迁移时无法判断用户是否做过选择。schema 变更要先写迁移测试再改字段：旧版本二进制用新代码解析、新版本二进制用旧代码解析，两个方向都要覆盖。字段重命名不是改个名字那么简单，应该新增字段、双写一段时间、确认旧客户端淘汰后再删除。迁移期间新旧字段要双读，确认所有写入路径都切换后再停用旧字段。未知字段在 protobuf 解析时会保留，重新写回不会丢，但跨版本迁移不要依赖这个行为做业务逻辑。proto3 的 optional 与普通标量在默认值语义上不同，迁移时要确认生成代码版本。",
      },
      {
        type: "h",
        text: "迁移、损坏与加密",
      },
      {
        type: "callout",
        tone: "warn",
        title: "损坏恢复是有代价的选择",
        text: "ReplaceFileCorruptionHandler 会在解析失败时用默认值覆盖文件，保证应用能启动，但会静默丢掉用户数据；直接抛异常则让问题暴露，却可能造成启动崩溃。配置类数据可以重建，草稿与账本类数据应保留备份并上报，而不是一律替换。",
      },
      {
        type: "h",
        text: "验证与边界",
      },
      {
        type: "p",
        text: "从 SharedPreferences 迁移时，用 SharedPreferencesMigration 指定旧文件名与需要迁移的键，DataStore 会在首次读取时执行一次，成功后才标记完成。迁移函数要能处理旧值缺失、类型不符与部分写入；不要在迁移前删除旧文件，否则失败后无法重来。迁移完成后保留一段观察期，再清理旧文件。DataStore 本身不提供加密，敏感字段要在 Serializer 层用 Keystore 派生密钥加密，或改用 EncryptedSharedPreferences 与数据库加密方案。加密会破坏明文迁移的兼容性，升级路径要单独设计。测试用临时目录与 TestScope，覆盖首次读、并发 updateData、迁移与损坏文件四种情况，断言最终文件内容与异常类型。迁移是单向的，一旦新版本写过 pb 文件，回滚到旧版本可能读到不兼容的数据；灰度期间要保留降级开关，或让旧版本继续读 SharedPreferences。加密密钥要可恢复，密钥丢失等于数据永久不可读；密钥轮换需要版本号与双读窗口。迁移测试要跑在真实旧版本生成的文件上，手工构造的样例容易漏掉默认值与未知字段。大版本升级前先备份 pb 文件，迁移失败时能回滚；备份文件本身要加密并设置保留期限。迁移日志要记录旧键数量与新文件版本，出问题时能判断是迁移失败还是读取路径错误。对配置类数据，默认值重建要上报；对账本类数据，宁可阻断写入也不能静默覆盖。",
      },
      {
        type: "list",
        items: [
          "创建时报多实例：检查是否重复调用 DataStoreFactory 或用了两个 Context",
          "更新丢失：确认所有写都走 updateData，没有直接写文件",
          "升级后解析失败：检查字段号是否复用、类型是否被改",
          "迁移后数据为空：确认旧键名与迁移映射一致，旧文件未被提前删除",
          "启动崩溃：确认 corruptionHandler 策略与备份流程",
        ],
      },
    ],
    interview: [
      {
        q: "DataStore 为什么要求单实例？",
        a: "它用单实例约束加内存缓存保证读写一致，多实例会各自缓存并竞争写入，轻则丢更新，重则创建时直接抛异常。单例应由依赖注入容器统一持有。",
        level: "高频",
      },
      {
        q: "updateData 的 transform 为什么不能挂起？",
        a: "事务需要串行并尽快完成，挂起会把事务锁与调度器占住，还可能因重试产生重复副作用。网络与数据库操作应在事务外完成，只把最终值写回。",
        level: "高频",
      },
      {
        q: "protobuf 删除字段时为什么要 reserve？",
        a: "字段号是二进制格式的身份，复用旧编号会让新字段误读旧数据；reserve 编号与名字能在编译期阻止这种复用，保证向前兼容。",
        level: "进阶",
      },
      {
        q: "corruptionHandler 应该怎么选？",
        a: "可重建的配置用默认值覆盖并上报；不可重建的草稿与账本应保留损坏文件、走备份恢复或提示用户，不能静默清空。",
        level: "进阶",
      },
      {
        q: "DataStore 能跨进程用吗？",
        a: "不能。它没有跨进程失效通知与锁协议，多进程写会破坏缓存一致性。多进程共享数据应使用 Room、ContentProvider 或绑定服务。",
        level: "系统",
      },
      {
        q: "如何测试迁移与损坏恢复？",
        a: "在临时目录放入旧版 SharedPreferences 或损坏的 pb 文件，用 TestScope 触发首次读取，断言迁移结果、异常类型与备份文件，再重复执行验证幂等。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "两个 DataStore 实例指向同一文件，最可能？",
        options: [
          "自动合并",
          "抛异常或缓存不一致",
          "变成只读",
          "自动加密",
        ],
        answer: 1,
        explanation: "同一文件只允许一个实例，多实例会让缓存与写入竞争。",
      },
      {
        q: "updateData 的转换函数适合做？",
        options: [
          "网络请求",
          "纯内存计算并返回新值",
          "数据库查询",
          "启动 Activity",
        ],
        answer: 1,
        explanation: "事务需要短且可重放，挂起操作与副作用都不应放进去。",
      },
      {
        q: "删除 proto 字段时正确做法是？",
        options: [
          "直接删除",
          "reserve 编号与名字",
          "复用编号给新字段",
          "改字段类型",
        ],
        answer: 1,
        explanation: "字段号是兼容性身份，删除后必须保留占位，防止被复用。",
      },
    ],
  },
  {
    id: "build-variants",
    domainId: "android-app",
    module: "架构与工程",
    title: "构建变体、维度与变体 API 的工程化",
    subtitle: "变体是构建期的笛卡尔积，每一格都要有明确的产物与验证。",
    minutes: 44,
    difficulty: 2,
    tags: ["Gradle", "Product Flavor", "BuildType", "BuildConfig", "CI 发布矩阵"],
    keyPoints: [
      "变体由 buildType 与 flavor 维度组合，维度顺序影响变体名与资源优先级",
      "sourceSet 按 variant、flavor、buildType、main 叠加，同名资源后加载者覆盖",
      "BuildConfig 与 manifestPlaceholders 是构建期常量，可被反编译，不能存放密钥",
      "变体数量是各维度乘积，需用 variantFilter 或按需配置避免拖慢 CI",
      "applicationId 后缀、versionCode 与签名必须按变体显式配置，避免覆盖安装",
    ],
    sections: [
      {
        type: "p",
        text: "一个应用往往要同时产出免费版与付费版、国内包与海外包、调试包与发布包。Gradle 把这些差异建模成 buildType 与 productFlavor，二者组合成 variant。变体不是简单的开关，而是一组源集、资源、清单占位符与构建配置的集合。理解组合规则，才能解释为什么某个资源在付费包出现、某个依赖只在调试包生效。变体设计的目标是让差异可枚举、可验证，而不是用运行时分支掩盖发布差异。变体配置的第一个决策是发布物清单，而不是 Gradle 写法。先列出每个渠道需要的包名、签名、依赖、资源与隐私差异，再决定哪些用 flavor、哪些用 buildType、哪些应该运行时配置。把渠道差异全部塞进 flavor 会让变体爆炸，把差异全部推给运行时又会让测试无法覆盖真实发布物。变体命名要能直接看出渠道与用途，避免 test、beta、dev 混用。",
      },
      {
        type: "h",
        text: "维度组合与资源优先级",
      },
      {
        type: "p",
        text: "flavorDimensions 声明维度，productFlavors 把 flavor 放进维度，buildType 再与每个 flavor 组合。维度顺序决定变体名拼接与优先级，也决定 flavor 之间的覆盖关系。两个 flavor 属于同一维度时互斥，属于不同维度时叠加；缺少某个维度的 flavor 时，库模块用 missingDimensionStrategy 指定默认值，应用模块用 matchingFallbacks 处理依赖中缺失的构建类型或 flavor，否则同步阶段就会失败。维度顺序不是审美问题：它影响变体名、资源覆盖顺序与依赖匹配。新增维度前要评估变体数量与 CI 时间，通常两个维度已经足够；第三个维度往往可以用 flavor 内的配置或服务端开关替代。flavor 的命名要稳定，改名会让任务、缓存与发布脚本全部失效。flavor 的 applicationId 不要手写重复，使用统一前缀加后缀生成。",
      },
      {
        type: "code",
        title: "两个维度与调试后缀",
        language: "kotlin",
        code: 'android {\n    flavorDimensions += listOf("tier", "region")\n\n    productFlavors {\n        create("free") { dimension = "tier" }\n        create("paid") { dimension = "tier" }\n        create("cn") { dimension = "region" }\n        create("global") { dimension = "region" }\n    }\n\n    buildTypes {\n        getByName("debug") { applicationIdSuffix = ".debug" }\n        getByName("release") { isMinifyEnabled = true }\n    }\n}',
      },
      {
        type: "table",
        headers: ["变体", "维度组合", "典型用途", "注意点"],
        rows: [
          ["freeCnDebug", "tier=free, region=cn, debug", "国内调试", "后缀避免覆盖正式包"],
          ["paidGlobalRelease", "tier=paid, region=global, release", "海外付费", "签名与隐私清单"],
          ["freeGlobalRelease", "tier=free, region=global, release", "海外免费", "广告 SDK 依赖"],
        ],
      },
      {
        type: "p",
        text: "源集按 variant、buildType、flavor、main 的顺序叠加，越具体的目录优先级越高。同名资源后加载者覆盖前者，代码则按源集合并，重复类会编译失败。清单合并同理，占位符在合并后替换。把渠道差异写进 main 再用运行时判断，通常比拆源集更难维护；但拆得太碎又会让构建缓存失效，边界应按发布物而不是按文件组织。清单里的权限与组件同样按优先级合并，调试专用组件不要泄漏到 release。源集不仅能放代码与资源，也能放清单片段与 proguard 规则；调试专用权限放在 debug 源集，不要留在 main 再靠运行时判断。资源覆盖只对同名资源有效，values 目录会按文件合并而不是整目录替换，字符串 key 冲突时要显式覆盖。多模块项目里，feature 的源集优先级仍遵循同样规则，但模块边界会先决定哪些资源可见。",
      },
      {
        type: "h",
        text: "变体 API 与构建性能",
      },
      {
        type: "p",
        text: "旧版 variant API 在配置阶段创建大量任务，容易拖慢同步与配置缓存。androidComponents.onVariants 提供惰性、按变体处理的入口，适合改 applicationId、注入字段或注册产物任务。不要在 afterEvaluate 里遍历所有变体再改配置，这会让配置缓存失效，也会让新增维度时行为漂移。变体数量是维度乘积，两个维度各三个 flavor 就有九个 flavor 组合，再乘 buildType 数量；每增加一个维度，构建时间与测试矩阵都会翻倍。变体 API 里注册的任务要声明输入输出，否则增量构建与缓存无法命中。发布脚本读取变体列表时用 Provider 而不是在配置阶段求值，避免配置缓存失效。对每个变体做静态检查，例如断言 paid 不含广告依赖、global 不含国内 SDK，比等到运行时崩溃更早发现问题。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "BuildConfig 不是秘密",
        text: "BuildConfig 字段会编进 DEX，字符串常量能被反编译还原；manifestPlaceholders 也会进入最终清单。API 密钥、签名口令与商户号不能放在这里。真正的秘密应由服务端下发短期凭证，或使用 Android Keystore 加密后存储。把密钥挪进 native 库或加一层混淆只是提高门槛，不能当成安全边界。",
      },
      {
        type: "h",
        text: "发布、签名与验证",
      },
      {
        type: "p",
        text: "每个变体都要有明确的 applicationId、versionCode 与签名。调试包加后缀可以共存，但测试 deep link 与推送要同步改包名；release 的 versionCode 要按发布通道单调递增，不能依赖构建时间。签名配置从环境变量或密钥管理服务读取，不能提交到仓库。CI 不应无条件构建全部变体，维度乘积会迅速膨胀；按发布矩阵挑选目标变体，缓存 Gradle 配置与依赖，并对每个产物跑冒烟测试：包名、版本、渠道字段、隐私清单与关键资源。每个发布物还要记录可复现的构建号与依赖版本，出问题时才能定位到具体变体。签名配置不要用 debug 签名发 release，Play 的签名与应用签名密钥要分开管理。versionCode 策略要覆盖热修复与多架构拆分，不能只看版本名。CI 的产物保留要带变体名与提交号，回滚时才能找到对应包。发布后还要用真实安装包验证 deep link、推送与支付回调，这些依赖包名与签名的链路最容易在变体间错位。发布前跑一次全变体依赖报告，确认没有把调试库带进 release。渠道包的回流数据要带变体标识，否则线上问题无法归因到具体发布物。",
      },
      {
        type: "list",
        items: [
          "资源在错误变体出现：检查 sourceSet 目录名与维度顺序",
          "两个 flavor 同时存在却只生效一个：确认它们是否属于同一维度",
          "构建突然变慢：检查 afterEvaluate 遍历与变体数量",
          "安装覆盖正式包：确认 debug 的 applicationIdSuffix",
          "密钥泄漏：从 BuildConfig 移除，改由服务端或 Keystore 提供",
        ],
      },
    ],
    interview: [
      {
        q: "buildType 与 productFlavor 的区别？",
        a: "buildType 描述构建方式，如调试、发布、混淆与签名；flavor 描述产品差异，如免费、付费、地区。变体是两者组合，buildType 不参与维度选择。",
        level: "高频",
      },
      {
        q: "sourceSet 的优先级如何决定？",
        a: "越具体的源集优先级越高，variant 高于 buildType 与 flavor，高于 main；同名资源覆盖，重复类编译失败。理解顺序才能定位资源为何被替换。",
        level: "高频",
      },
      {
        q: "matchingFallbacks 解决什么问题？",
        a: "当某个维度缺少对应 flavor 时，用它指定可回退的同类实现，避免同步失败；它只影响依赖与源集匹配，不会自动生成缺失的 flavor。",
        level: "进阶",
      },
      {
        q: "为什么 BuildConfig 不能存密钥？",
        a: "它是编译期常量，会进入 DEX 并可被反编译还原；混淆只改名字不改值。密钥应放服务端或 Keystore，客户端只持有短期令牌。",
        level: "进阶",
      },
      {
        q: "变体 API 为什么要避免 afterEvaluate？",
        a: "afterEvaluate 在配置完成后遍历并修改变体，破坏配置缓存的惰性模型，新增维度时容易漏配。androidComponents 的 onVariants 才是按变体声明的入口。",
        level: "系统",
      },
      {
        q: "如何验证发布矩阵没有漏包？",
        a: "在 CI 里按变体清单生成产物，断言 applicationId、versionCode、签名、渠道字段与隐私清单，再对关键变体跑冒烟；只构建不校验等于没验证。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "变体名 freeCnDebug 中 Cn 来自？",
        options: [
          "buildType",
          "flavor 维度 region",
          "applicationId",
          "签名配置",
        ],
        answer: 1,
        explanation: "变体名按 flavor 维度与 buildType 拼接，Cn 是 region 维度的 flavor。",
      },
      {
        q: "同名资源在 main 与 paid 源集都存在，最终使用？",
        options: ["main", "paid", "随机", "编译失败"],
        answer: 1,
        explanation: "更具体的源集优先级更高，paid 会覆盖 main 的同名资源。",
      },
      {
        q: "BuildConfig 中存放 API 密钥的主要问题是？",
        options: [
          "编译慢",
          "可被反编译还原",
          "不能读取",
          "只支持 Java",
        ],
        answer: 1,
        explanation: "字符串常量进入产物，混淆无法隐藏其值。",
      },
    ],
  },
  {
    id: "modularization-dynamic",
    domainId: "android-app",
    module: "架构与工程",
    title: "模块化边界与动态特性交付",
    subtitle: "先划清依赖方向，再决定哪些代码值得按需下载。",
    minutes: 45,
    difficulty: 3,
    tags: ["模块化", "Dynamic Feature", "依赖边界", "按需交付", "SplitInstall"],
    keyPoints: [
      "依赖必须单向：feature 依赖 core，base 不能反向依赖 feature",
      "api 暴露传递依赖，implementation 隐藏实现，滥用 api 会让模块边界失效",
      "动态特性不能作为 base 的编译依赖，入口通过深层链接或服务发现解耦",
      "install-time 与 on-demand 的取舍取决于首启体验、包体与审核要求",
      "按需下载失败必须降级，安装状态要可观测、可重试、可清理",
    ],
    sections: [
      {
        type: "p",
        text: "模块化常被当成拆目录，真正决定成败的是依赖方向与可见性。拆得再细，如果 feature 之间互相引用、core 反向依赖业务，编译时间不会下降，循环依赖还会让构建图变成一团。动态特性则是在模块化之上再做交付决策：哪些代码必须随包安装，哪些可以等用户触发再下载。两者解决的是不同问题，不能互相替代。判断拆分是否值得，指标是编译时间、发布物大小与团队并行度，而不是模块数量。模块化的收益来自边界，而不是目录数量。拆模块之前先定义公开契约：哪些类型可以跨模块、哪些只能内部使用、数据层如何暴露。没有契约的拆分只是把一个大泥球切成几个小泥球，编译依赖仍然纠缠。判断一个模块是否独立，可以看它能否单独编译、单独测试、单独发布，以及移除它时 base 是否还能构建。拆分的先后顺序按变更频率与团队边界决定，不要按代码行数平均切。模块数量增加会提高构建配置成本，小团队不必追求过细粒度。",
      },
      {
        type: "h",
        text: "依赖方向与可见性",
      },
      {
        type: "p",
        text: "一个可维护的依赖图是单向的：app 依赖 feature，feature 依赖 core，core 不依赖业务。api 会暴露依赖给下游，implementation 只在本模块可见；把网络库写成 api，所有 feature 都被动继承版本。动态特性不能作为 base 的编译依赖，否则会随 base 一起安装，按需交付失去意义；base 只声明模块名，入口用深链或服务发现解耦。接口模块只放契约与数据模型，不放实现，避免依赖图再次纠缠。依赖方向可以用 Gradle 的 api 与 implementation 强制，也可以用架构测试或模块图检查兜底。feature 之间不要直接引用，需要共享的页面协议放到单独的 navigation 或 contract 模块。数据层不要反向依赖 UI，否则测试要拖起整棵界面树。约定插件统一 compileSdk、Kotlin 版本与测试依赖，避免每个模块各写一套。模块的公开 API 越少，重构成本越低；用 internal 收窄可见性，只导出必要的接口。约定插件本身也要版本化，升级时一次性影响所有模块，必须配回归。",
      },
      {
        type: "code",
        title: "声明动态特性及其依赖方向",
        language: "kotlin",
        code: '// settings.gradle.kts\ninclude(":app")\ninclude(":core:design")\ninclude(":core:data")\ninclude(":feature:feed")\ninclude(":feature:detail")\ninclude(":feature:editor")\n\n// app/build.gradle.kts\nandroid {\n    dynamicFeatures.add(":feature:editor")\n}\n\n// feature/editor/build.gradle.kts\nplugins {\n    id("com.android.dynamic-feature")\n    id("org.jetbrains.kotlin.android")\n}\n\ndependencies {\n    implementation(project(":app"))\n    implementation(project(":core:design"))\n}',
      },
      {
        type: "h",
        text: "动态特性交付",
      },
      {
        type: "table",
        headers: ["交付方式", "用户感知", "包体影响", "适用场景"],
        rows: [
          ["install-time", "随安装可用", "计入初始下载", "首启必需的核心体验"],
          ["on-demand", "触发后下载", "不计入初始包", "编辑器、扫描、增强功能"],
          ["fast-follow", "安装后自动下载", "不阻塞首启", "常用但非首屏必需"],
          ["conditional（条件）", "满足条件才安装", "随基础包", "地区或设备特性"],
        ],
      },
      {
        type: "p",
        text: "on-demand 模块通过 SplitInstallManager 请求，状态从 pending、downloading、installed 变化。用户可能拒绝移动网络下载、存储不足或进程被杀，入口必须能回到未安装状态并给出重试。下载完成后模块代码与资源才可访问，提前加载类会抛 ClassNotFoundException。首次下载体积与安装耗时要在真实网络下测量，不能只看 aab 大小。动态特性的交付配置要与 Play 控制台、内部测试轨道和 bundletool 的产物一致，不能只在本地 Gradle 里打开开关。按需模块的版本必须与 base 同包发布，混装不同版本会安装失败。用户拒绝下载、网络切换与存储不足都要有可恢复的入口，下载进度要能取消，安装完成后要刷新入口状态。下载体积要按模块统计，图片与模型等大资源应放在模块内而不是 base。按需模块的混淆规则要随模块一起打包，不能只放在 base。",
      },
      {
        type: "h",
        text: "降级、可观测与治理",
      },
      {
        type: "code",
        title: "请求按需模块并在失败时降级",
        language: "kotlin",
        code: 'val manager = SplitInstallManagerFactory.create(context)\nval request = SplitInstallRequest.newBuilder()\n    .addModule("editor")\n    .build()\n\nmanager.startInstall(request)\n    .addOnSuccessListener { sessionId ->\n        analytics.track("editor_installed", sessionId)\n    }\n    .addOnFailureListener { error ->\n        ui.showFallback(error.errorCode)\n    }',
      },
      {
        type: "callout",
        tone: "warn",
        title: "动态特性不是免费的性能优化",
        text: "拆分降低首装包体，却增加下载失败面、版本耦合与测试矩阵。首屏路径上的功能不要做成按需，否则用户第一次使用就付下载成本。只有当功能使用频率低、包体占比高、失败可降级时，拆分才值得。",
      },
      {
        type: "p",
        text: "资源与 R 类也是边界。每个模块有独立 namespace，资源名冲突在合并时暴露；给模块加资源前缀能减少碰撞。治理依赖用模块图与编译统计：检查循环、跨层引用与 api 泄漏，按模块统计编译耗时与产物大小。把检查放进 CI，新增横向依赖时直接失败。动态特性还要验证 base 不含 feature 类、各模块能独立安装，以及混淆后反射入口仍可用。模块数量增加后，资源合并与清单合并也会变慢，需要定期清理空模块。治理要可度量：统计每个模块的编译时间、产物大小、对外暴露的 api 数量与跨层依赖数量，按趋势而不是单点判断。CI 里加一条规则，新增 feature 之间的依赖直接失败；定期清理空模块与只被一个模块使用的抽象层。动态特性还要覆盖卸载后重新下载、base 升级后模块兼容、混淆后入口可用这三类回归。模块的测试要能独立运行，否则拆分只是编译期隔离，验证仍要拖全量。动态特性的安装状态要持久化，进程重启后入口仍能正确显示已安装。模块边界与动态特性都要在真实发布包上验证，而不是只在 IDE 里运行。",
      },
      {
        type: "list",
        items: [
          "feature 之间互相引用：抽公共接口到 core 或用导航事件解耦",
          "按需模块类找不到：确认安装完成再加载，入口做好未安装分支",
          "包体没降：检查 feature 是否被 base 依赖，或资源被合并进 base",
          "下载总失败：区分网络、存储与包版本，上报错误码",
          "混淆后入口失效：为反射入口保留规则并加安装后冒烟",
        ],
      },
    ],
    interview: [
      {
        q: "模块化最先要确定的是什么？",
        a: "依赖方向与可见性。先画出 app、feature、core 的单向依赖图，再决定 api 与 implementation；目录怎么分是结果，不是起点。",
        level: "高频",
      },
      {
        q: "api 与 implementation 的差别？",
        a: "api 把依赖暴露给下游编译，implementation 只在本模块可见。滥用 api 会让版本升级波及所有下游，也会掩盖真实的依赖关系。",
        level: "高频",
      },
      {
        q: "动态特性为什么不能形成对 base 的反向引用？",
        a: "base 若编译依赖 feature，feature 会被一起安装，按需交付失效；同时形成循环。正确方向是 feature 依赖 app，base 只通过入口协议或深层链接触达。",
        level: "进阶",
      },
      {
        q: "on-demand 与 install-time 如何取舍？",
        a: "首启必需、失败不可降级的功能用 install-time；低频、包体大、可降级的功能用 on-demand。还要考虑审核、地区网络与用户拒绝下载的概率。",
        level: "进阶",
      },
      {
        q: "动态特性安装失败如何设计降级？",
        a: "入口先探测模块是否已安装，未安装时展示轻量替代或引导重试；失败码分类上报，网络与存储问题可重试，包版本不匹配要提示升级。不能把失败吞掉。",
        level: "系统",
      },
      {
        q: "如何验证模块边界没有被破坏？",
        a: "用模块图检查循环与跨层引用，统计 api 泄漏与编译耗时，CI 中禁止新增横向依赖；再验证 base 不含 feature 类、各动态模块可独立安装与运行。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "base 模块编译依赖 feature 会导致？",
        options: [
          "按需交付失效并可能循环依赖",
          "编译更快",
          "包体更小",
          "自动拆分",
        ],
        answer: 0,
        explanation: "feature 会随 base 一起安装，且形成反向依赖，按需失去意义。",
      },
      {
        q: "api 与 implementation 的关键区别是？",
        options: [
          "是否暴露给下游编译",
          "是否参与混淆",
          "是否支持 Kotlin",
          "是否影响签名",
        ],
        answer: 0,
        explanation: "api 进入下游编译类路径，implementation 只在本模块可见。",
      },
      {
        q: "on-demand 模块加载类前必须？",
        options: [
          "确认安装完成",
          "清空缓存",
          "关闭混淆",
          "重启应用",
        ],
        answer: 0,
        explanation: "模块代码在安装完成前不存在，提前加载会抛类找不到。",
      },
    ],
  },
];

export const ANDROID_APP_PLUS2_D_CHECKS = {
  "navigation-result": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "以下哪项是类型安全路由在编译期就能发现的错误？",
      options: [
        "自定义 NavType 未处理空值",
        "把 Int 参数传成 String",
        "参数过大导致 Binder 超限",
        "深层链接 URL 与路由不匹配"
      ],
      answer: 1,
      explanation: "路由类与泛型绑定后，参数类型不匹配在编译期报错；其余三项都发生在运行或解析阶段。"
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "B 页要把筛选结果回传给 A 页，结果应写入？",
      options: [
        "A 页的 ViewModel 字段",
        "B 页的 arguments",
        "Application 级单例",
        "previousBackStackEntry 的 SavedStateHandle"
      ],
      answer: 3,
      explanation: "前一个返回栈条目的 handle 与 A 页同生命周期，既能跨重建又不会泄漏到流程外。"
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "结果写入 handle 后 B 页立即出栈，结果还会存在吗？",
      options: [
        "保存在 A 的条目 handle 中",
        "随 B 的条目一起销毁",
        "转移到 NavController 全局缓存",
        "必须写入数据库才算存在"
      ],
      answer: 0,
      explanation: "结果的生存边界是目标条目 A，B 出栈不影响；A 出栈时 handle 才一起清除。"
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "旋转后同一结果再次触发提示，最可能的原因是？",
      options: [
        "路由默认值被重置",
        "FragmentFactory 未设置",
        "返回栈深度变化",
        "handle 只读未删"
      ],
      answer: 3,
      explanation: "handle 随状态保存，未消费就会在重建后再次交付，需要 remove 或事件 id 去重。"
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "多返回栈下当前图处于起始节点，previousBackStackEntry 是？",
      options: [
        "根图首页",
        "最近任务",
        "null",
        "抛出异常"
      ],
      answer: 2,
      explanation: "当前图没有上一个节点时返回 null，跨图回传不能依赖它自动指向根图。"
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "配置变更后优惠券提示重复弹出，进程恢复后旧提示仍在。组合根因是？",
      options: [
        "结果写进了共享 ViewModel",
        "结果写入 handle 后未消费，重建时再次交付",
        "路由参数不可序列化",
        "深层链接未配置"
      ],
      answer: 1,
      explanation: "既没有消费标记，又依赖会持久化的 handle，重建后自然重放；共享 ViewModel 不是这里的直接原因。"
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "嵌套图内的 B 页要把结果回传给图外 A 页，最稳妥的是？",
      options: [
        "写到目标图起始条目或宿主级容器，并统一 key",
        "直接读 previousBackStackEntry",
        "用全局单例",
        "发广播"
      ],
      answer: 0,
      explanation: "previousBackStackEntry 不跨图；必须显式约定目标条目与 key，才能让结果随正确的生命周期存活。"
    }
  ],
  paging3: [
    {
      chapter: 0,
      keyPoint: 0,
      q: "PagingSource.load 返回 LoadResult.Error 时，UI 应？",
      options: [
        "当作数据结束",
        "展示错误并提供重试",
        "清空数据库",
        "重建 Activity"
      ],
      answer: 1,
      explanation: "Error 表示本次加载失败，应保留已有数据并给重试入口，而不是伪装成到底。"
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "RemoteMediator 收到 PREPEND 时应？",
      options: [
        "拉下一页追加",
        "清空缓存",
        "拉更早数据并前插",
        "停止分页"
      ],
      answer: 2,
      explanation: "PREPEND 对应顶部方向，应该取更早的数据并插入头部，nextKey 的处理方向相反。"
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "只监听 refresh 的 LoadState 会漏掉？",
      options: [
        "首次加载",
        "数据库迁移",
        "进程死亡",
        "翻页失败与底部加载"
      ],
      answer: 3,
      explanation: "prepend 与 append 是独立状态，只观察 refresh 会看不到翻页错误和到底提示。"
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "关闭占位符后快速拖拽跳位，最该检查？",
      options: [
        "数据库索引",
        "itemKey 是否稳定、是否支持 jumping",
        "网络超时",
        "主题色"
      ],
      answer: 1,
      explanation: "没有占位符时位置恢复依赖稳定 key 与 jumping 支持，缺失就会跳动。"
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "cachedIn 的主要作用是？",
      options: [
        "加密数据库",
        "提升带宽",
        "缓存在 ViewModel 作用域避免重复加载",
        "替代 LoadState"
      ],
      answer: 2,
      explanation: "cachedIn 让 PagingData 在指定作用域复用，避免旋转或重复订阅触发多次加载。"
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "下拉刷新后列表闪空又出现重复条目，最可能的组合原因是？",
      options: [
        "LoadState 监听太多",
        "itemKey 太稳定",
        "分页尺寸太小",
        "invalidate 重建快照，但刷新前未清旧缓存且写入未按主键去重"
      ],
      answer: 3,
      explanation: "刷新事务不完整会同时造成短暂空窗与重复；去重与清理必须在同一个事务边界内。"
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "验证分页失败后能恢复，最合适的组合是？",
      options: [
        "TestPagingSource 注入异常，TestPager 驱动失败与重试，断言 LoadState 与数据",
        "只测首屏条数",
        "monkey 随机滑动",
        "只看崩溃率"
      ],
      answer: 0,
      explanation: "只有受控地注入失败并驱动重试，才能同时验证状态序列和最终数据。"
    }
  ],
  workmanager: [
    {
      chapter: 0,
      keyPoint: 0,
      q: "约束长期不满足时，任务状态通常是？",
      options: [
        "入队等待",
        "失败",
        "取消",
        "成功"
      ],
      answer: 0,
      explanation: "WorkManager 会保留请求等待约束，不会因为暂时不满足就判失败。"
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "同一同步任务配置变更后应替换旧请求，选哪个策略？",
      options: [
        "KEEP",
        "APPEND",
        "不指定",
        "REPLACE"
      ],
      answer: 3,
      explanation: "REPLACE 取消旧请求并换上新配置；KEEP 会保留旧任务，APPEND 会排队。"
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Result.retry 之后任务会？",
      options: [
        "立即重跑",
        "按退避延迟并在约束满足后重试",
        "永久失败",
        "转为周期任务"
      ],
      answer: 1,
      explanation: "retry 进入退避队列，下一次尝试仍要满足约束与配额，不是立即执行。"
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "加急工作配额耗尽会？",
      options: [
        "崩溃",
        "变成周期任务",
        "降级为普通调度",
        "清空队列"
      ],
      answer: 2,
      explanation: "加急只是优先级，配额耗尽就会回到普通调度，不能承诺时延。"
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "Worker 幂等的关键是？",
      options: [
        "只执行一次 doWork",
        "业务键去重与事务写入",
        "关闭重试",
        "使用前台服务"
      ],
      answer: 1,
      explanation: "执行次数无法完全控制，只能让重复执行产生同样结果，靠业务键与事务保证。"
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "用户点上传后任务既不执行也不报错，日志显示已入队。组合排查方向是？",
      options: [
        "数据库损坏",
        "约束未满足、唯一工作被替换、配额降级",
        "通知权限",
        "线程池大小"
      ],
      answer: 1,
      explanation: "入队但不动通常卡在约束、被同名任务替换或加急降级，先看 WorkInfo 与约束。"
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "验证强制停止后的恢复与重复执行，最合适的组合是？",
      options: [
        "只测 doWork 返回值",
        "只看崩溃率",
        "人工点一次",
        "TestDriver 驱动约束与重试，连续执行两次并断言业务表唯一"
      ],
      answer: 3,
      explanation: "受控执行两次才能暴露幂等缺口，恢复路径则验证持久化与重新调度。"
    }
  ],
  "datastore-proto": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "同一文件创建两个 DataStore 实例会？",
      options: [
        "自动共享缓存",
        "自动迁移",
        "变为只读",
        "抛异常或一致性被破坏"
      ],
      answer: 3,
      explanation: "DataStore 依赖单实例约束维护缓存一致性，多实例会冲突。"
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "updateData 的事务边界覆盖？",
      options: [
        "只写",
        "读改写整体",
        "只读",
        "网络请求"
      ],
      answer: 1,
      explanation: "读取、转换与写回在同一事务中串行完成，避免并发覆盖。"
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "proto 删除字段时应？",
      options: [
        "直接删除",
        "复用编号",
        "reserve 编号与名字",
        "改字段类型"
      ],
      answer: 2,
      explanation: "复用字段号会让旧数据被错误解析，reserve 能在编译期阻止。"
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "corruptionHandler 用默认值覆盖的代价是？",
      options: [
        "启动变慢",
        "文件变大",
        "静默丢用户数据",
        "无法迁移"
      ],
      answer: 2,
      explanation: "覆盖能保证启动，但用户数据被清空且不易察觉，重要数据要保留备份。"
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "SharedPreferences 迁移完成前应该？",
      options: [
        "删除旧文件",
        "关闭 DataStore",
        "保留旧文件以便失败重试",
        "清空数据库"
      ],
      answer: 2,
      explanation: "迁移失败需要旧文件重来，提前删除会让数据无法恢复。"
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "升级后配置解析失败且启动崩溃，最可能的组合是？",
      options: [
        "字段号复用且未配置 corruptionHandler",
        "迁移成功",
        "文件太小",
        "单例正确"
      ],
      answer: 0,
      explanation: "复用字段号破坏兼容，解析异常又直接抛出，启动就会崩。"
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "两个模块各自创建 DataStore 导致更新丢失，根因与修复是？",
      options: [
        "多实例缓存不一致，改为依赖注入单例",
        "文件太大，拆分",
        "网络慢，加缓存",
        "迁移未完成，删文件"
      ],
      answer: 0,
      explanation: "两个实例各自缓存并写同一文件，必须收敛为进程级单例。"
    }
  ],
  "build-variants": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "变体 freeCnDebug 的组成是？",
      options: [
        "两个 buildType",
        "一个维度",
        "free、cn 两个 flavor 与 debug buildType",
        "applicationId"
      ],
      answer: 2,
      explanation: "变体名按 flavor 维度与 buildType 拼接，free 与 cn 分属两个维度。"
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "main 与 paid 都有同名资源，最终使用？",
      options: [
        "main",
        "随机",
        "编译失败",
        "paid"
      ],
      answer: 3,
      explanation: "更具体的源集优先级更高，paid 覆盖 main，不会编译失败。"
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "BuildConfig 存密钥的主要风险是？",
      options: [
        "编译慢",
        "不能读取",
        "可被反编译还原",
        "只支持 Java"
      ],
      answer: 2,
      explanation: "常量进入 DEX，混淆无法隐藏字符串值，不能当秘密存储。"
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "两个维度各有三个 flavor，仅按 flavor 计算的组合数量是？",
      options: [
        "6",
        "9",
        "3",
        "12"
      ],
      answer: 1,
      explanation: "三乘三等于九，实际变体还要再乘 buildType 数量。"
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "debug 包避免覆盖正式包应配置？",
      options: [
        "versionCode 加一",
        "applicationIdSuffix",
        "minSdk 降低",
        "关闭混淆"
      ],
      answer: 1,
      explanation: "不同 applicationId 才能共存，后缀是最直接的做法。"
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "付费包出现免费版广告 SDK，且只在 release 崩溃。最可能的组合是？",
      options: [
        "依赖未按 flavor 隔离，release 混淆规则缺失",
        "versionCode 太小",
        "签名错误",
        "资源太多"
      ],
      answer: 0,
      explanation: "依赖写在 main 会进入所有变体，release 崩溃还要看混淆与反射规则。"
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要防止调试包覆盖正式包并保证 CI 只构建发布矩阵，组合措施是？",
      options: [
        "关闭混淆",
        "applicationIdSuffix，按变体清单构建并校验包名与版本",
        "只保留一个变体",
        "手写 versionCode"
      ],
      answer: 1,
      explanation: "后缀解决共存，发布矩阵与产物断言解决漏包和错包。"
    }
  ],
  "modularization-dynamic": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "base 编译依赖 feature 会导致？",
      options: [
        "编译更快",
        "包体更小",
        "自动拆分",
        "按需交付失效并可能循环依赖"
      ],
      answer: 3,
      explanation: "feature 会随 base 安装，且形成反向依赖，按需与边界同时被破坏。"
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "api 与 implementation 的关键区别是？",
      options: [
        "是否暴露给下游编译",
        "是否参与混淆",
        "是否支持 Kotlin",
        "是否影响签名"
      ],
      answer: 0,
      explanation: "api 会进入下游编译类路径，implementation 只在本模块可见。"
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "动态特性入口为什么不能用 base 的编译依赖？",
      options: [
        "会让 feature 随 base 安装",
        "会提高 minSdk",
        "会禁用 R8",
        "会破坏签名"
      ],
      answer: 0,
      explanation: "编译依赖意味着一起分发，模块就不再是按需交付。"
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "低频、大体积、失败可降级的功能应选？",
      options: [
        "install-time",
        "fast-follow",
        "conditional",
        "on-demand"
      ],
      answer: 3,
      explanation: "按需下载适合非首屏功能，失败时还能退回轻量实现。"
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "on-demand 模块加载类前必须？",
      options: [
        "清空缓存",
        "关闭混淆",
        "重启应用",
        "确认安装完成"
      ],
      answer: 3,
      explanation: "模块代码在安装完成前不存在，提前加载会抛类找不到。"
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "按需模块下载成功但打开崩溃 ClassNotFoundException，且 base 包体没降。组合根因是？",
      options: [
        "base 仍编译依赖 feature 导致随包安装，入口在安装完成前加载类",
        "资源前缀冲突",
        "签名不一致",
        "混淆规则过多"
      ],
      answer: 0,
      explanation: "包体没降说明模块已被一起安装，崩溃则说明入口加载时机早于安装完成。"
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "验证动态特性拆分生效且可降级，最合适的组合是？",
      options: [
        "只测 universal APK",
        "看 Gradle 日志",
        "bundletool 生成拆分包，验证 base 不含 feature 类、未安装时降级、安装后可用",
        "人工点一次"
      ],
      answer: 2,
      explanation: "必须用真实拆分包验证边界、安装状态与降级路径，universal 包掩盖问题。"
    }
  ]
};

export const ANDROID_APP_PLUS2_D_CAPSTONES = {
  "navigation-result": {
    title: "场景：结算流程的结果回传与进程恢复",
    scenario:
      "电商结算从购物车进入地址选择，再进入优惠券页。灰度反馈三类问题：选完地址返回购物车，地址偶尔不更新；旋转屏幕后优惠券提示弹两次；进程被回收再回来，结算页仍显示上一单的优惠文案。代码里地址结果写进了共享 ViewModel，优惠券结果写进 previousBackStackEntry 的 handle 但从未移除，结算页的文案读的是全局单例，导航图还开启了多返回栈。",
    questions: [
      {
        q: "定位：选完地址返回购物车偶尔不更新，最可能的原因是？",
        options: [
          "地址结果写进了 B 页自己的 ViewModel",
          "地址结果写进共享 ViewModel，但购物车读的是另一个实例或作用域",
          "返回栈被清空",
          "handle 容量不足",
        ],
        answer: 1,
        explanation: "共享 ViewModel 只有在同一作用域才是同一个实例，作用域错位时写入与读取落在不同对象上。",
      },
      {
        q: "取舍：要让优惠券结果只生效一次且能扛住进程恢复，最合理的方案是？",
        options: [
          "全局单例加时间戳",
          "把结果包成带事件 id 的消息写入目标 handle，消费后 remove，并把已处理 id 存入 SavedStateHandle",
          "禁止旋转",
          "每次返回都重新请求地址",
        ],
        answer: 1,
        explanation: "事件 id 与消费标记同时解决重放与恢复，handle 又保证结果跟随目标条目。",
      },
      {
        q: "验证：如何确认结果链路在三条路径下都正确？",
        options: [
          "用 TestNavHostController 覆盖正常返回、旋转与进程恢复，断言结果值、消费标记与栈深度",
          "只测正常返回的弹窗次数",
          "用 monkey 随机点击",
          "只看崩溃率",
        ],
        answer: 0,
        explanation: "结果问题往往只在重建路径暴露，必须同时断言值、消费状态与返回栈。",
      },
    ],
  },
  paging3: {
    title: "场景：信息流刷新后的重复与锚点漂移",
    scenario:
      "社区信息流接入 Paging 3 后，灰度出现三类问题：下拉刷新后列表先闪空再出现重复条目；快速滑到底部时偶尔连续请求同一页；旋转屏幕后首屏重新加载并跳回顶部。代码里 RemoteMediator 在 REFRESH 时没有清理旧缓存，网络结果直接拼进内存列表；PagingSource 的 nextKey 用页码自增，但服务端在数据插入后会整体后移；PagingData 没有 cachedIn，页面每次重组都重新收集。",
    questions: [
      {
        q: "定位：刷新闪空并出现重复条目，最可能的组合原因是？",
        options: [
          "invalidate 重建快照、旧缓存未清理、写入未按主键去重",
          "LoadState 三态没合并",
          "itemKey 太稳定",
          "占位符开启",
        ],
        answer: 0,
        explanation: "刷新事务不完整会先清空可见数据，未去重则让旧页与新页同时存在。",
      },
      {
        q: "取舍：要同时保证刷新一致性与翻页不重复，最合理的方案是？",
        options: [
          "关闭分页，每次全量加载",
          "以本地库为唯一读源，刷新事务内清旧写新，按主键 upsert，nextKey 用服务端游标，PagingData cachedIn",
          "继续用页码自增",
          "只在 UI 层去重",
        ],
        answer: 1,
        explanation: "本地库唯一读源加事务写入保证一致性，服务端游标避免数据插入后的页漂移。",
      },
      {
        q: "验证：如何验证刷新与翻页在弱网下仍正确？",
        options: [
          "只测 Wi-Fi 首屏",
          "只看内存占用",
          "人工滑动",
          "注入延迟与失败，覆盖 refresh、append 失败重试、旋转恢复，断言数据无重复且锚点稳定",
        ],
        answer: 3,
        explanation: "弱网与重建才是分页状态的试金石，需同时断言去重、重试与锚点。",
      },
    ],
  },
  workmanager: {
    title: "场景：离线同步的链式失败与重复下载",
    scenario:
      "内容 App 的离线同步由 WorkManager 承担：文章、评论与图片三个 Worker 通过链式工作串联。灰度反馈：Wi-Fi 恢复后同步偶尔不跑；同一篇文章被重复下载三次；用户点立即同步没有反应，日志显示请求已入队。代码里三个任务共用唯一工作名，策略是 REPLACE；上传 Worker 没有幂等键；加急请求在配额耗尽后没有降级提示。",
    questions: [
      {
        q: "定位：同步偶尔不跑，且链式任务在 Wi-Fi 恢复后没有推进，最可能的原因是？",
        options: [
          "前一个 Worker 返回 failure 或唯一工作被 REPLACE 覆盖，链在中间断开",
          "数据库太小",
          "通知权限缺失",
          "线程池只有单线程",
        ],
        answer: 0,
        explanation: "链的推进依赖前序成功，同名 REPLACE 又可能把整条链换掉。",
      },
      {
        q: "取舍：要保证重复下载不产生重复数据，同时保留重试，最合理的方案是？",
        options: [
          "关闭重试，避免重复",
          "每个业务键独立唯一工作名，Worker 内按文章 id upsert，失败 retry 但限制次数",
          "只用内存缓存",
          "每次清空数据库",
        ],
        answer: 1,
        explanation: "唯一名控制排队，upsert 保证重复执行结果一致，次数上限防止无限重试。",
      },
      {
        q: "验证：如何验证同步在弱网与进程被杀后仍正确？",
        options: [
          "只测一次成功",
          "只看日志",
          "TestDriver 覆盖约束、失败重试、强制停止恢复，断言文章版本与数量",
          "人工开关 Wi-Fi",
        ],
        answer: 2,
        explanation: "受控驱动约束与停止恢复，才能同时验证调度、幂等和链式依赖。",
      },
    ],
  },
  "datastore-proto": {
    title: "场景：设置同步与升级解析崩溃",
    scenario:
      "阅读 App 用 Proto DataStore 保存阅读偏好、字号与最近书架。灰度反馈：设置页改字号后，阅读页有时不生效；升级版本后部分用户启动即崩溃，日志是 protobuf 解析失败；从旧版 SharedPreferences 迁移后，主题选择被重置。代码里设置页与阅读页各自通过 Context 扩展创建了 DataStore；删除旧字段时把编号直接复用给了新字段；迁移函数在成功后立刻删除了旧文件。",
    questions: [
      {
        q: "定位：字号修改有时不生效，最可能的原因是？",
        options: [
          "两个模块各自创建 DataStore 实例，缓存不一致",
          "字体文件缺失",
          "主题色错误",
          "数据库索引",
        ],
        answer: 0,
        explanation: "两个实例各自缓存同一文件，写入与读取落在不同缓存上。",
      },
      {
        q: "取舍：要保证升级兼容并避免启动崩溃，最合理的组合是？",
        options: [
          "每次升级清空数据",
          "关闭 protobuf",
          "只用内存缓存",
          "字段号只增不复用、删除字段 reserve、配置 corruptionHandler 并保留损坏备份",
        ],
        answer: 3,
        explanation: "字段号兼容是根因，损坏处理与备份则保证坏数据不会直接打断启动。",
      },
      {
        q: "验证：如何验证迁移与兼容性？",
        options: [
          "只在新安装测",
          "人工点设置",
          "用旧版本数据文件与损坏 pb 跑迁移测试，覆盖首次读、并发更新与回滚",
          "只看崩溃率",
        ],
        answer: 2,
        explanation: "迁移与损坏只会在旧数据上出现，必须用真实文件与并发场景回归。",
      },
    ],
  },
  "build-variants": {
    title: "场景：多变体发布后的错包与覆盖安装",
    scenario:
      "工具 App 有 free、paid 两个档位与 cn、global 两个地区，共四个发布变体。灰度反馈：付费包出现免费版广告；海外包启动崩溃，堆栈指向只有国内包才有的 SDK；CI 每次构建八个变体，耗时翻倍；测试同学安装调试包后覆盖了正式包数据。代码里广告依赖写在 main，海外崩溃来自未配置 matchingFallbacks，调试包没有 applicationIdSuffix，CI 使用 assemble 全量构建。",
    questions: [
      {
        q: "定位：付费包出现广告且海外包崩溃，最可能的组合原因是？",
        options: [
          "依赖未按 flavor 隔离，缺失维度没有回退实现",
          "签名不一致",
          "versionCode 太大",
          "资源未压缩",
        ],
        answer: 0,
        explanation: "main 里的依赖进入所有变体，缺失维度又没有回退，两个问题各自命中一类变体。",
      },
      {
        q: "取舍：要减少 CI 构建时间又不漏发布物，最合理的方案是？",
        options: [
          "删除所有变体",
          "只构建 debug",
          "按发布矩阵筛选目标变体，保留每个变体的冒烟校验",
          "关闭缓存",
        ],
        answer: 2,
        explanation: "按发布矩阵裁剪构建量，再用产物校验保证没有漏包。",
      },
      {
        q: "验证：如何验证变体隔离与安装安全？",
        options: [
          "只测 freeDebug",
          "看 Gradle 日志",
          "人工安装",
          "断言每个产物的包名、依赖、渠道字段与隐私清单，并验证 debug 后缀不覆盖正式包",
        ],
        answer: 3,
        explanation: "变体问题必须落到产物断言，日志与单变体测试都覆盖不到组合差异。",
      },
    ],
  },
  "modularization-dynamic": {
    title: "场景：动态特性白屏与未下降的包体",
    scenario:
      "视频 App 把剪辑器拆成动态特性，首装包体下降，但灰度出现三类问题：首次打开剪辑器白屏，日志是 ClassNotFoundException；base 包体没有明显下降；弱网下下载失败后入口一直转圈。代码里 app 仍以 implementation 依赖剪辑器模块，入口在启动时就加载了剪辑器类；下载失败没有回调降级；CI 只验证 universal APK。",
    questions: [
      {
        q: "定位：首开白屏且 base 包体未降，最可能的组合原因是？",
        options: [
          "base 仍编译依赖 feature，模块随包安装；入口在安装完成前加载类",
          "资源前缀冲突",
          "签名不一致",
          "混淆规则过多",
        ],
        answer: 0,
        explanation: "编译依赖让模块失去按需属性，入口提前加载则在未安装时直接失败。",
      },
      {
        q: "取舍：要保证弱网可用且首装包体可控，最合理的方案是？",
        options: [
          "改为 install-time",
          "删除剪辑器",
          "关闭混淆",
          "剪辑器保持 on-demand，入口先探测安装状态，失败展示轻量替代并允许重试，base 不依赖 feature",
        ],
        answer: 3,
        explanation: "保持按需与单向依赖，才有包体收益；探测与降级则保证弱网可用。",
      },
      {
        q: "验证：如何验证拆分、安装与降级三条路径？",
        options: [
          "只测 universal APK",
          "用 bundletool 生成拆分包，覆盖未安装、下载失败、安装成功与混淆后入口",
          "只看包体",
          "人工安装",
        ],
        answer: 1,
        explanation: "真实拆分包才能暴露安装状态与类加载问题，universal 包会掩盖拆分失败。",
      },
    ],
  },
};
