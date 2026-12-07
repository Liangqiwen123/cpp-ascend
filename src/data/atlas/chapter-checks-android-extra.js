// Native Atlas · Android 应用与架构 · 章节集成检查扩展
// 为原有 32 个 Android 专题各补 2 道集成题；chapter 取该专题非 sub h 标题的 0 基下标。
// 集成题强调跨知识点组合：机制 + 时序 + 失败模式，不复用原有检查的提问角度。

export const ANDROID_CHAPTER_CHECKS_EXTRA = {
  "android-lifecycle": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Fragment 用 viewLifecycleOwner.lifecycleScope 配合 repeatOnLifecycle(STARTED) 收集 ViewModel 的 StateFlow。旋转屏幕后 View 被销毁重建，而 ViewModel 保留，界面会怎样？",
      options: [
        "旧收集随 onDestroyView 取消，新 View 重建后重新订阅，StateFlow 立即回放当前值，界面恢复到最新状态",
        "收集在 View 销毁后继续运行，新 View 与旧 View 同时收到更新",
        "ViewModel 随 Fragment 的 View 一起重建，StateFlow 被重置为初始值",
        "repeatOnLifecycle 只在首次订阅生效，旋转后不会再次收集，界面保持空白",
      ],
      answer: 0,
      explanation:
        "viewLifecycleOwner 的作用域止于 onDestroyView；View 重建后 repeatOnLifecycle 会重新启动收集，StateFlow 向新订阅者回放当前值，状态来自 ViewModel 而不是 View。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用的主页面 launchMode 为 singleTask。用户正停留在同一任务栈的商品详情页时点击通知，通知的 Intent 指向主页面。接下来会发生什么？",
      options: [
        "系统新建一个主页面实例压在详情页之上，详情页保持不变",
        "系统找到主页面实例并 clear top，详情页被销毁，主页面在 onNewIntent 中收到通知携带的参数",
        "系统只把主页面移到栈顶，详情页与其状态原样保留",
        "系统抛出 IllegalStateException，因为 singleTask 不允许从通知再次启动",
      ],
      answer: 1,
      explanation:
        "singleTask 命中 taskAffinity 对应任务栈中的实例后 clear top 并回调 onNewIntent；详情页及其未保存状态会一起销毁，因此通知参数要在 onNewIntent 中重新解析并重建导航目标。",
    },
  ],

  "view-system": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "自定义 ViewGroup 在 onMeasure 中对子 View 调用 measure(UNSPECIFIED, UNSPECIFIED)，再按子 View 的测量结果设置自身高度。父容器下发的 spec 是 EXACTLY 500。这样写的主要问题是什么？",
      options: [
        "子 View 会收到 AT_MOST 500，因此不可能超出父容器",
        "measure 传入 UNSPECIFIED 会直接抛 IllegalArgumentException",
        "绕过了父容器的 EXACTLY 约束，子 View 按无限约束测量后可能溢出 500，最终被裁切或布局越界",
        "父容器会把自身的 EXACTLY 改成 AT_MOST，测量结果仍然一致",
      ],
      answer: 2,
      explanation:
        "MeasureSpec 是父容器下发的约束，子 View 必须用 getChildMeasureSpec 组合父 spec 与自身 LayoutParams；直接传 UNSPECIFIED 等于放弃约束，父的 EXACTLY 不会保护内部子 View。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "给根布局注册 OnGlobalLayoutListener，在回调里根据当前宽度调整某个子 View 的高度并调用 requestLayout。观察日志发现该回调连续触发多次。最合理的解释与修法是？",
      options: [
        "requestLayout 会重新走 measure 与 layout，布局完成再次回调，应在调整后移除监听或用标志位与 doOnPreDraw 判重",
        "OnGlobalLayoutListener 每次绘制都会触发，与 requestLayout 无关，只能改用 invalidate",
        "回调多次是因为 DecorView 尚未 attach，等 onResume 之后自然只触发一次",
        "requestLayout 只重绘不重测量，因此回调次数与布局无关，可以忽略",
      ],
      answer: 0,
      explanation:
        "布局变化会再次分发全局布局回调；在回调里改尺寸并 requestLayout 会形成回路。需要一次性调整就移除监听或加判重，绘制前测量可用 doOnPreDraw。",
    },
  ],

  "recyclerview-performance": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "RecyclerView 开启预取后快速下滑，再立刻回滚。部分刚离开屏幕的条目仍然执行了 onBindViewHolder。结合缓存层级，最合理的解释是？",
      options: [
        "预取只对 mCachedViews 生效，一旦开启预取就不会再触发 bind",
        "只要开启预取，所有条目都会走 Scrap 缓存，因此 bind 次数应为零",
        "Prefetch 在子线程执行 bind，所以主线程看到的 bind 次数会翻倍",
        "预取只提前 bind 即将进入屏幕的条目；回滚时若超出 mCachedViews 容量，ViewHolder 已进入 Pool，必须重新 bind",
      ],
      answer: 3,
      explanation:
        "预取由 GapWorker 在主线程滚动时提前 bind 即将出现的条目；mCachedViews 按 position 命中且默认容量只有 2，超出后进入 Pool，回滚命中 Pool 就要重新绑定。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "对 8000 条数据用 DiffUtil 在后台线程算出差量，主线程只调用 submitList，但每次刷新仍明显掉帧。最可能的原因是？",
      options: [
        "DiffUtil 在后台计算时仍持有主线程锁，submitList 只是等待它完成",
        "差量在主线程逐条分发并触发布局与条目动画，差异越大成本越高；应减少刷新频率并用 payload 收敛更新范围",
        "submitList 会重新 inflate 所有条目，与差量大小无关",
        "RecyclerView 只要收到新列表就会重新 bind 全部条目，无法避免",
      ],
      answer: 1,
      explanation:
        "后台算出 DiffResult 只解决了比较成本，dispatchUpdatesTo 仍在主线程执行通知、布局与动画；高频刷新要合并、用 payload 只更新局部，并控制动画开销。",
    },
  ],

  "compose-state": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "屏幕级 composable 里先读取 scrollState.value，再用 derivedStateOf 计算是否显示回到顶部按钮。列表滚动时屏幕级 composable 仍持续重组。原因是？",
      options: [
        "derivedStateOf 每次滚动都会强制重组，所以与读取位置无关",
        "scrollState.value 不是快照状态，Compose 无法追踪它的变化",
        "读取发生在屏幕级作用域，快照系统已把该作用域登记为观察者；derivedStateOf 只缓存计算结果，不能改变读取位置",
        "只有 remember 包裹的值才会被追踪，derivedStateOf 必须配合 rememberSaveable",
      ],
      answer: 2,
      explanation:
        "重组范围由状态读取发生的作用域决定；把读取下沉到按钮所在的叶子 composable，或用 lambda 延迟到绘制阶段读取，才能真正缩小重组范围。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "页面在 composable 中用 LaunchedEffect(Unit) 直接发起网络请求，并把结果写进 ViewModel。旋转屏幕后请求又发了一次。最合理的修法是？",
      options: [
        "把 LaunchedEffect 的 key 改成 remember 的随机值，保证只执行一次",
        "改用 DisposableEffect，让请求在 onDispose 中执行",
        "把请求包进 remember，组合重建时就不会再执行",
        "把请求放进 ViewModel 并用 StateFlow 暴露状态，UI 只负责收集，避免组合重建触发重复请求",
      ],
      answer: 3,
      explanation:
        "配置变更会重建组合，LaunchedEffect(Unit) 会随新的组合再次启动；请求属于业务动作，应下沉到 ViewModel 等跨配置变更的作用域，UI 只订阅状态。",
    },
  ],

  "architecture-mvvm-mvi": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "MVI 页面把「提交成功」的 Snackbar 文案放进 UiState，旋转屏幕后提示又弹了一次。正确的建模方式是？",
      options: [
        "把提示文案放进 SavedStateHandle，让旋转后仍能恢复并再次弹出",
        "UiState 只保留可重建的页面状态，一次性提示用 Channel 或 replay 为 0 的事件流表达",
        "给 Snackbar 设置更长的显示时长，盖住重复弹出的观感",
        "在 Activity 的 onSaveInstanceState 中清空 UiState",
      ],
      answer: 1,
      explanation:
        "StateFlow 会向新订阅者回放当前值，一次性事件放进状态就会在重建后重放；事件通道与状态应分开建模，消费即消失。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "ViewModel 直接调用 Repository，并在每个回调里 try/catch 后弹 Toast；UseCase 只是把 Repository 方法原样转发。架构上最需要调整的是什么？",
      options: [
        "把 Toast 换成 Snackbar，错误处理位置不变",
        "让 Repository 直接持有 Context 并弹提示，减少一层转发",
        "把用户意图、校验与错误建模收口到 UseCase，并让 ViewModel 只暴露可渲染状态，而不是在表现层散落错误处理",
        "删除 UseCase，让 ViewModel 直接依赖更多 Repository，减少间接层",
      ],
      answer: 2,
      explanation:
        "纯透传的 UseCase 没有边界价值；真正的问题是业务规则与错误语义散落在 ViewModel。应按用户意图组织 UseCase，把结果与错误变成状态，表现层只负责渲染。",
    },
  ],

  "coroutines-flow": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "协程链从 flow 里 emit 数据，经 map 转换后用 catch 记录日志，再 flowOn(Dispatchers.IO)，随后在 collect 中抛出一个业务异常。catch 能处理它吗？",
      options: [
        "不能，catch 只捕获它上游的异常；collect 中的异常要另行处理，且任何捕获都不能吞掉 CancellationException",
        "能，catch 位于链尾之前，会捕获整条链包括 collect 的异常",
        "能，flowOn 会把下游异常重新路由回 catch",
        "不能，因为 catch 只能捕获 IOException，业务异常会被直接忽略",
      ],
      answer: 0,
      explanation:
        "异常只沿下游传播，catch 只看到它上游的失败；收集端的异常要在收集处处理，并显式重抛 CancellationException 以保持取消语义。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "ViewModel 用 stateIn(viewModelScope, WhileSubscribed(5000), 初始值) 暴露状态，上游是每 30 秒轮询一次的 Flow。旋转屏幕时最可能发生什么？",
      options: [
        "订阅者归零会立即取消上游，旋转后重新订阅并马上发起一次新轮询",
        "stateIn 会把上游切换到 IO 线程，旋转后收集发生在后台线程",
        "WhileSubscribed 只对 StateFlow 生效，对普通 Flow 没有作用",
        "5 秒宽限期内旧订阅已取消但上游未停止，新订阅接入后直接复用当前值，不会立刻重新轮询",
      ],
      answer: 3,
      explanation:
        "WhileSubscribed 的宽限期用于覆盖旋转与短暂切后台；订阅者归零后计时，期间重新订阅可复用缓存值，避免配置变更引发重复请求。",
    },
  ],

  "jetpack-data": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Room 的 @Transaction 方法里连续写两张表，UI 用 Flow 观察其中一张表的查询。事务执行期间 Flow 会发射中间状态吗？",
      options: [
        "会，每次写表都会立即通知查询重新执行",
        "会，但只在主线程写入时通知，后台线程不通知",
        "不会，失效通知在事务提交后统一触发，UI 只看到提交后的结果",
        "不会，Flow 查询在事务期间被完全取消，需要手动重启",
      ],
      answer: 2,
      explanation:
        "InvalidationTracker 把事务内的写合并到提交后通知，观察者看不到未提交的中间态；这也是把多表写入放进同一事务的原因之一。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "同步按钮每次点击都 enqueue 一个新的 OneTimeWorkRequest，网络恢复时用户连点三次。结果与正确做法是？",
      options: [
        "WorkManager 会自动按 Worker 类名去重，只会执行一次",
        "会排队执行三次重复同步；应使用 unique work 配合 KEEP 或 REPLACE，并在 Worker 内保证幂等",
        "后两次会覆盖第一次的输入，因此最多执行一次",
        "必须改用 PeriodicWorkRequest，否则无法去重",
      ],
      answer: 1,
      explanation:
        "普通 enqueue 每次都是独立任务，会重复执行；用 enqueueUniqueWork 加 ExistingWorkPolicy 约束同一业务，并让服务端操作幂等。",
    },
  ],

  "android-performance-anr": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "用 am start -W 的 TotalTime 作为启动优化目标，数值从 800ms 降到 500ms，但用户仍反馈打开后要等两秒才能操作。遗漏了什么？",
      options: [
        "TotalTime 统计的是温启动，冷启动必须改用 dumpsys meminfo",
        "TotalTime 包含 reportFullyDrawn，因此指标本身没有遗漏，只是用户感知不可信",
        "启动优化只需要看 CPU 占用，时间指标没有参考价值",
        "TotalTime 只统计到首帧显示，用户可用时间要看 reportFullyDrawn，两者之间的内容加载与初始化没有进入指标",
      ],
      answer: 3,
      explanation:
        "Displayed 与 TotalTime 描述首帧，首帧之后可能仍在加载数据；必须同时采集 reportFullyDrawn，并把启动切成进程创建、Application、Activity 与首帧四段定位。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "团队只在 Application.onCreate 中删减初始化，冷启动仍然很慢。Perfetto 显示 ContentProvider 阶段固定耗时 300ms。这说明什么？",
      options: [
        "ContentProvider 在 Application.onCreate 之前初始化，必须连同 provider 与 App Startup 一起治理，否则删 onCreate 无法覆盖这段成本",
        "ContentProvider 在首帧之后才初始化，与冷启动无关",
        "Perfetto 的 provider 阶段统计的是磁盘 IO，只能通过减少 APK 体积解决",
        "只要把 provider 改成 lazy 加载，系统就不会在启动时初始化任何 provider",
      ],
      answer: 0,
      explanation:
        "系统在 Application.onCreate 之前安装并初始化 provider，第三方 SDK 常借此自动初始化；应合并与延迟 Initializer，或删除不必要的 provider。",
    },
  ],

  "android-permissions-privacy": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "targetSdk 34 的应用请求 READ_MEDIA_IMAGES，用户在弹窗中选择「仅选择的照片」，系统授予 READ_MEDIA_VISUAL_USER_SELECTED。应用只检查 READ_MEDIA_IMAGES 会怎样？",
      options: [
        "系统会同时授予 READ_MEDIA_IMAGES，因此检查结果一定是已授权",
        "会把部分授权误判为完整授权，读取未选中的图片时失败或显示空白；必须区分完整、部分与拒绝三种结果",
        "部分授权不会产生任何回调，应用只能等下次启动再检查",
        "READ_MEDIA_VISUAL_USER_SELECTED 只影响 Android 13，对 14 没有意义",
      ],
      answer: 1,
      explanation:
        "Android 14 引入部分照片授权，READ_MEDIA_IMAGES 可能被拒而用户选择权限被授予；代码要按实际可读的 URI 渲染，并为重新选择提供入口。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用让用户通过 SAF 选择一个文档，并希望在重启后继续读取同一文件。正确做法是？",
      options: [
        "保存文件的绝对路径，重启后用 File 直接打开",
        "把 URI 存进 Bundle，系统会在进程重启后自动恢复授权",
        "保存返回的 content URI 并调用 takePersistableUriPermission 获取持久授权，或把内容复制到应用私有目录",
        "把文件复制到 MediaStore，之后无需任何权限即可按原路径访问",
      ],
      answer: 2,
      explanation:
        "SAF 的临时授权在进程结束后失效，必须显式持久化 URI 权限；对不可长期依赖的外部文件，复制到私有目录更稳。",
    },
  ],

  "android-background-work": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "夜间同步用 PeriodicWorkRequest 设置 15 分钟周期与联网约束。设备熄屏静止后，任务直到清晨才执行。最准确的解释是？",
      options: [
        "Doze 会延后任务到维护窗口，联网约束满足不代表立即执行；需要即时性应改用 expedited 任务或前台服务",
        "15 分钟是最小周期，实际一定每 15 分钟执行一次，延迟说明约束写错了",
        "WorkManager 在熄屏后会停止工作，必须持有唤醒锁才能恢复",
        "App Standby 只影响前台应用，与后台任务无关",
      ],
      answer: 0,
      explanation:
        "Doze 与 App Standby 叠加限制后台执行，WorkManager 只保证最终执行；数据新鲜度要由前台补同步与可观测时延兜底。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "推送到达后，应用在回调里直接 startForegroundService 做一次短时数据同步，targetSdk 34。最稳妥的替代方案是？",
      options: [
        "把 startForegroundService 改成 bindService，后台启动限制就不存在了",
        "在推送回调里直接 new Thread 执行同步，绕过前台服务限制",
        "把 targetSdk 降到 33，后台启动限制就完全消失",
        "改用 WorkManager 的 expedited 任务表达即时同步，或先发通知由用户触发，确需前台服务时声明 dataSync 类型并处理启动限制",
      ],
      answer: 3,
      explanation:
        "Android 12 起后台启动前台服务受限，14 起还强制类型与权限；推送到达不等于用户可见操作，应使用 expedited 或用户触发路径。",
    },
  ],

  "android-connectivity-offline": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "NetworkCallback 的 onCapabilitiesChanged 报告当前网络具备 VALIDATED，但应用的请求仍然全部超时。最合理的判断是？",
      options: [
        "VALIDATED 为真就保证可以上网，超时一定是服务端故障",
        "VALIDATED 只在 Wi-Fi 下有效，蜂窝网络必须改看 onAvailable",
        "VALIDATED 只是系统探测结果，强制门户、DNS 劫持或代理仍可能让真实请求失败；最终应以一次带超时的轻量请求裁决",
        "onCapabilitiesChanged 不会在主线程回调，因此状态一定过期",
      ],
      answer: 2,
      explanation:
        "能力位降低误判但不能替代真实请求；机场 Wi-Fi 未认证等场景会先通过系统探测再失败，判定要分层并保留最后一次成功时间。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "离线优先的写队列把业务数据写入与 outbox 记录放在两个独立事务中提交。进程在两次提交之间被杀，会发生什么？",
      options: [
        "两个事务都会回滚，数据保持一致，不会出现只写一半的情况",
        "业务数据已写入但 outbox 缺失，这次修改永远不会被同步；应把业务写入与 outbox 放在同一事务",
        "outbox 会通过 Room 的失效通知自动补写，不需要同一事务",
        "进程被杀后 WorkManager 会重放两次提交，最终自动修复",
      ],
      answer: 1,
      explanation:
        "单一可信源要求业务表与 outbox 原子提交；拆成两个事务会留下无法补偿的窗口，重试也无法知道该同步什么。",
    },
  ],

  "android-media-camera": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "ImageAnalysis 的 Analyzer 每帧都调用了 image.close()，但分析耗时 200ms，预览仍越来越卡。最可能的原因与修法是？",
      options: [
        "close 调用太早，系统会重新投递同一帧，造成重复分析",
        "Analyzer 默认在子线程执行，卡顿与它无关，应该检查预览的分辨率",
        "必须把 ImageAnalysis 绑定到 Fragment 而不是 LifecycleOwner，否则不会回收",
        "分析速度低于出帧速度导致管线积压，应使用 STRATEGY_KEEP_ONLY_LATEST 并限制并发，把重活移出分析线程",
      ],
      answer: 3,
      explanation:
        "close 只释放缓冲，不解决消费速度；KEEP_ONLY_LATEST 会丢弃旧帧，避免队列越积越长，耗时处理应异步化。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用用 Media3 的 MediaSessionService 在后台播放音乐，耳机被拔出后音乐仍从扬声器继续。缺少的关键处理是？",
      options: [
        "动态注册 ACTION_AUDIO_BECOMING_NOISY 并在收到时暂停，路由变化不会通过音频焦点回调告知",
        "重新请求 AUDIOFOCUS_GAIN，焦点恢复后系统会自动暂停",
        "把播放器切换到 MODE_STREAM，系统会自动处理耳机拔出",
        "把前台服务类型改成 mediaPlayback，耳机拔出就会自动暂停",
      ],
      answer: 0,
      explanation:
        "焦点与路由是两条独立通道；耳机拔出触发 becoming noisy 广播，需要应用主动暂停，MediaSessionService 只负责后台存活与控制。",
    },
  ],

  "android-large-screens": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "同一页面在 compact 下单栏、expanded 下双栏，两套布局各自持有独立的 LazyListState 与 ViewModel。用户拖动分屏改变宽度后，选中项与滚动位置都错乱。根因是？",
      options: [
        "WindowSizeClass 在分屏下不可用，只能改用 smallestScreenWidthDp",
        "两套布局各自维护状态，宽度切换时没有共享同一份数据与保存状态；应共用状态并对列表状态做保存与恢复",
        "LazyListState 不支持双栏，必须换成 ScrollView",
        "分屏会重启进程，任何状态都无法保留",
      ],
      answer: 1,
      explanation:
        "自适应是同一份状态在更大画布上的重新排布；把布局与状态绑定会让宽度变化变成状态重建，应按窗口宽度重排并共享数据层。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "expanded 下用双栏展示列表与详情，用户按返回键本应回到列表，却直接退出了应用。最可能的原因与修法是？",
      options: [
        "返回键在双栏下被系统拦截，必须重写 onBackPressed 才能生效",
        "WindowSizeClass 变化会清空返回栈，需要在 onConfigurationChanged 中重建",
        "双栏共用同一个返回栈，详情页出栈后栈已空；应为列表与详情建立嵌套导航图并显式处理返回",
        "双栏布局必须使用两个 Activity，否则返回栈无法工作",
      ],
      answer: 2,
      explanation:
        "布局并排不改变导航语义，仍要定义列表与详情的层级；用嵌套图或两级目的地表达返回路径，才能在单栏与双栏下行为一致。",
    },
  ],

  "android-accessibility": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "列表项用 ConstraintLayout 把标题视觉上放到右侧、副标题放左侧，TalkBack 的朗读顺序却与视觉相反。最合适的处理是？",
      options: [
        "语义树默认按视图添加顺序遍历，应调整布局或节点顺序并显式设置遍历顺序，让朗读与视觉一致",
        "给整个列表项设置一个更长的 contentDescription，覆盖子节点朗读",
        "把 importantForAccessibility 设为 no，读屏会按坐标自动排序",
        "只要使用 ConstraintLayout，TalkBack 就会按约束顺序朗读，无需处理",
      ],
      answer: 0,
      explanation:
        "读屏遍历的是语义树而不是屏幕坐标；视觉重排后要同步语义顺序，否则用户听到的层级与看到的不一致。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "用户把系统字体放大到 200% 后，设置页的标题被裁切、按钮文字溢出。最合理的修复方向是？",
      options: [
        "把 sp 全部改成 dp，字体就不会再随系统设置变化",
        "在 manifest 中关闭字体缩放，保证布局不变",
        "给文本设置 ellipsize，裁切问题就算解决",
        "避免写死高度与固定行数，使用可伸缩布局与 sp 文本，并在放大字体后验证换行与滚动",
      ],
      answer: 3,
      explanation:
        "字体缩放是无障碍的基本能力，布局要能随内容伸缩；dp 化或关闭缩放只是让问题对用户隐藏，ellipsize 也会丢失信息。",
    },
  ],

  "android-testing": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Repository 的 Fake 用 delay(1000) 模拟超时，ViewModel 测试用 runTest 却真的等了约一秒。最可能的原因与修法是？",
      options: [
        "runTest 默认不处理 delay，任何 delay 都会真实等待",
        "Fake 不应该使用 delay，测试中只能使用 Thread.sleep",
        "Fake 内部切到了真实调度器或使用了阻塞等待，delay 不会被虚拟时间推进；应注入 TestDispatcher 并让测试统一使用它",
        "必须改用 Robolectric，runTest 无法测试协程",
      ],
      answer: 2,
      explanation:
        "runTest 用虚拟时间跳过 delay，前提是协程运行在测试调度器上；一旦 Fake 内部写死 Dispatchers.IO 或用阻塞调用，虚拟时间就失效。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "Compose 界面测试中，Hilt 注入的 ViewModel 在启动时发起异步请求，断言时列表仍为空。最稳妥的做法是？",
      options: [
        "在断言前调用 Thread.sleep(2000)，保证请求完成",
        "注入 TestDispatcher 并用 waitUntil 或 advanceUntilIdle 等待状态稳定，避免用固定 sleep",
        "关闭 Hilt，改成在测试中直接 new ViewModel，问题就会消失",
        "把异步请求改成同步阻塞，测试就能稳定通过",
      ],
      answer: 1,
      explanation:
        "Compose 测试要与协程调度器同步；固定 sleep 既慢又不稳定，注入测试调度器并由测试推进时间才能确定性地等待 UI。",
    },
  ],

  "android-security": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用把 Keystore 密钥设置为 setUserAuthenticationRequired(true)，随后在锁屏状态下的后台任务中解密失败。最准确的解释是？",
      options: [
        "Keystore 密钥在设备重启后一定失效，必须重新生成",
        "后台线程不能访问 Keystore，必须切到主线程解密",
        "setUserAuthenticationRequired 只影响加密，不影响解密",
        "密钥使用需要用户认证，设备未解锁时无法完成解密；应为后台场景设计不带认证要求的密钥或等解锁后再处理",
      ],
      answer: 3,
      explanation:
        "认证绑定是密钥的使用条件，不是一次性开关；后台任务与锁屏状态必须纳入密钥设计，否则会在最需要时失败。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "应用配置了主 pin 与备用 pin，但服务端因紧急事件改用了两张 pin 都未覆盖的新证书。客户端会发生什么？",
      options: [
        "新证书未被任何 pin 覆盖，客户端全量连接失败；应提前发布包含新 pin 的版本并监控固定失败率",
        "备用 pin 会自动匹配任意新证书，轮换不会产生影响",
        "只要设置了两个 pin，系统就会在失败时自动跳过固定校验",
        "证书轮换只会影响新安装的用户，老用户不受影响",
      ],
      answer: 0,
      explanation:
        "pin 绑定具体公钥，未覆盖的证书会直接失配；固定策略必须有轮换窗口、灰度与失败率监控，否则一次紧急换证会放大成全量故障。",
    },
  ],

  "fragment-lifecycle": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Fragment 在 onViewCreated 中启动收集并把结果写进 Fragment 的成员 binding，然后被加入返回栈。再次返回该页面时界面空白。最可能的原因是？",
      options: [
        "返回栈中的 Fragment 实例被销毁，所有字段都被重置",
        "onDestroyView 取消了 viewLifecycleOwner 上的收集，返回时 View 重建但收集没有重新启动，成员 binding 仍指向旧视图",
        "Fragment 的 ViewModel 在入栈时被清理，数据源已经为空",
        "返回栈会阻止 onViewCreated 再次调用，因此不可能恢复界面",
      ],
      answer: 1,
      explanation:
        "返回栈中的实例存活但 View 被销毁，pop 回来会重新走 onCreateView 与 onViewCreated；收集必须绑定 viewLifecycleOwner 并在新 View 上重建。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "在 onSaveInstanceState 之后，异步回调里执行 commit() 添加一个 Fragment 并 addToBackStack。会发生什么？",
      options: [
        "事务会延迟到下次启动时执行，不会报错",
        "系统会自动回滚已保存的状态，然后正常执行事务",
        "抛出 IllegalStateException，因为状态已保存；应检查 isStateSaved 并收敛导航入口，commitAllowingStateLoss 只用于可丢弃的界面状态",
        "只有 commitNow 会报错，commit 永远安全",
      ],
      answer: 2,
      explanation:
        "状态保存后的事务会被 FragmentManager 拒绝；根因是把异步回调当成同步 UI 操作，应在提交前判断状态或统一导航时机。",
    },
  ],

  "activity-state-restore": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "同一页面在用户按返回键退出与旋转屏幕时，onSaveInstanceState 的调用差异及原因是？",
      options: [
        "旋转会保存并在重建后恢复；主动返回时系统认为界面不会再回来，不调用保存",
        "两种情况都会保存，只是返回时恢复被跳过",
        "主动返回会保存，旋转不会保存，因为旋转走配置变更通道",
        "只有进程被杀时才会调用，旋转与返回都不调用",
      ],
      answer: 0,
      explanation:
        "保存只针对系统认为可能重建的场景；用户主动结束界面时再保存没有意义，因此不会调用。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "配置变更时 Activity 重建但进程没有死亡，SavedStateHandle 中的值会被系统保存的旧值覆盖吗？",
      options: [
        "会，每次配置变更都会重新读取 Bundle 并覆盖内存值",
        "会，因为 SavedStateHandle 的值只存在于 Bundle 中",
        "不会，配置变更不触发进程恢复，handle 保留内存中的当前值；只有进程死亡后的重建才从保存的 Bundle 恢复",
        "不会，但配置变更会清空 handle，需要重新 set",
      ],
      answer: 2,
      explanation:
        "SavedStateHandle 同时持有内存值与恢复通道；配置变更复用同一实例，进程死亡重建才走 Bundle 恢复路径。",
    },
  ],

  "view-touch-dispatch": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "ACTION_DOWN 时子 View 的 onTouchEvent 返回 false，父容器的 onTouchEvent 返回 true。后续 ACTION_MOVE 会发给谁？",
      options: [
        "子 View；DOWN 的返回值只影响当次事件",
        "父容器；手势归属在 DOWN 时确定，子 View 不会再收到该手势的后续事件",
        "父容器与子 View 各收到一次，由系统复制事件",
        "没有任何 View 收到，系统会取消整个手势",
      ],
      answer: 1,
      explanation:
        "DOWN 阶段建立 mFirstTouchTarget，谁消费 DOWN 谁拥有后续事件；子 View 未消费则不会进入目标链。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "一个已消费 ACTION_DOWN 的 View 正在处理拖动，第二根手指按下产生 ACTION_POINTER_DOWN。该事件会发给谁？",
      options: [
        "重新从 Activity 开始分发，可能被另一个 View 接管",
        "同时发给第一根手指与第二根手指所在的两个 View",
        "仍发给当前手势的目标 View，不会重新做命中测试；需要按 pointerId 分别跟踪两根手指",
        "系统会先补发 ACTION_CANCEL，再重新分发 POINTER_DOWN",
      ],
      answer: 2,
      explanation:
        "手势归属在 DOWN 时确定，多指事件沿同一目标链下发；用 pointerId 与 actionIndex 区分手指，不能假设一个 View 只处理单指。",
    },
  ],

  "window-insets-edge-to-edge": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "edge-to-edge 下，RecyclerView 的最后一项被导航栏遮住。最合适的处理是？",
      options: [
        "给根布局设置固定高度的底部 margin，适配所有设备",
        "在 AndroidManifest 中关闭 edge-to-edge，问题自然消失",
        "把 RecyclerView 的 overScrollMode 设为 never，内容就不会被遮挡",
        "给 RecyclerView 应用 navigationBars 的 padding 并配合 clipToPadding=false，让内容可滚动到安全区之上",
      ],
      answer: 3,
      explanation:
        "insets 应按消费它的控件应用；列表需要在自身 padding 中留出导航栏空间，同时允许绘制到 padding 区域，固定 margin 无法适配手势导航与多窗口。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "页面同时设置了 adjustResize 并使用 WindowInsetsAnimationCompat 跟随输入法动画，键盘弹出时内容出现两次位移。原因是？",
      options: [
        "系统 resize 与动画回调各应用了一次位移；应关闭 adjustResize 或只按动画进度更新一次",
        "WindowInsetsAnimationCompat 只能在 edge-to-edge 关闭时使用",
        "两次位移是因为 ime inset 同时包含状态栏高度",
        "adjustResize 与动画回调互斥，同时设置会直接崩溃",
      ],
      answer: 0,
      explanation:
        "两种机制都在响应输入法，叠加就会双倍位移；选择一种并保证 insets 只被消费一次，才能得到平滑跟手的效果。",
    },
  ],

  "viewmodel-savedstate": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "同一个 Fragment 中，分别通过 viewModels() 与 activityViewModels() 获取同类型 ViewModel。两个实例的关系是？",
      options: [
        "activityViewModels 会复用 Fragment 的实例，两者是同一个对象",
        "不同 owner 对应不同 ViewModelStore，即使类型与 key 相同也是两个独立实例",
        "viewModels 会向 Activity 的 Store 注册，因此共享实例",
        "两者都会因为默认 key 相同而返回同一个实例",
      ],
      answer: 1,
      explanation:
        "实例身份由 owner 的 ViewModelStore 与 key 共同决定；作用域不同就是不同 Store，不能假设同类型只有一个实例。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "ViewModel 的构造函数直接接收 Activity 并保存为字段，用于读取字符串资源。可能带来的主要问题是？",
      options: [
        "构造函数注入 Activity 会导致编译失败，Hilt 不允许",
        "Activity 引用会在旋转后自动更新，因此没有风险",
        "ViewModel 比配置变更活得久，持有 Activity 会造成泄漏，也让它难以做纯 JVM 测试；应注入 Application 或资源提供者",
        "只要把字段声明为 nullable，就不会泄漏",
      ],
      answer: 2,
      explanation:
        "ViewModel 的作用域覆盖多次 Activity 重建，直接持有界面对象会把旧 Activity 固定在内存中；资源访问应通过 Application 或抽象提供者。",
    },
  ],

  "hilt-di": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "ViewModel 注入一个没有作用域注解的 Repository，每次页面重建都得到新实例，缓存随之丢失。要共享缓存应怎么做？",
      options: [
        "在 ViewModel 中把 Repository 声明为 lateinit，实例就会复用",
        "把 Repository 改成 object，所有依赖都会自动共享",
        "给 ViewModel 加 Singleton 注解，Repository 就会随之单例",
        "给 Repository 标注与组件匹配的作用域，例如 Singleton 或 ActivityRetainedScoped，并确认其生命周期覆盖使用方",
      ],
      answer: 3,
      explanation:
        "Hilt 的实例生命周期由作用域与所属组件决定；无作用域绑定每次注入都创建新实例，作用域必须与组件层级匹配。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "项目把每个功能都拆成独立的 Hilt 模块，启动时类加载与生成代码明显变多。较合理的治理方向是？",
      options: [
        "把所有绑定都改成 @Singleton，模块数量就不再有成本",
        "按组件边界收敛模块，合并生命周期一致的绑定，避免为每个小功能生成独立聚合与初始化路径",
        "关闭 Hilt 的编译期校验，启动时再反射查找依赖",
        "为每个模块增加 @InstallIn(ActivityComponent)，让初始化提前到启动阶段",
      ],
      answer: 1,
      explanation:
        "编译期生成避免了反射，但模块与聚合类仍有类加载与初始化成本；按组件与生命周期归并，比机械拆分更利于启动。",
    },
  ],

  "navigation-deeplink": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用声明了 https 域名的 deep link 与 autoVerify，但点击链接总是打开浏览器而不是应用。最可能的原因是？",
      options: [
        "autoVerify 只对应用内导航生效，外部链接必须使用 singleInstance",
        "Android 12 起 deep link 只能通过 App Links 打开，必须手写 Intent Filter",
        "域名未通过 App Links 校验，例如 assetlinks.json 缺失或签名指纹不匹配，链接被当作普通网页处理",
        "只要声明了 autoVerify，系统就会跳过校验直接打开应用",
      ],
      answer: 2,
      explanation:
        "App Links 依赖域名侧的 assetlinks 校验；校验失败时系统不会把该域名默认交给应用，需要检查托管文件与签名配置。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "从外部 deep link 直接进入需要登录的订单详情页，未登录时先跳登录页。怎样处理返回栈最合理？",
      options: [
        "登录页与详情页都保留，用户按返回时再退出登录",
        "登录成功后用 popUpTo 移除登录页并恢复原目标，或用条件导航让详情页成为唯一目的地，避免登录页留在栈中",
        "把登录页设为 singleTask，返回时系统会自动跳过",
        "登录成功后调用 navigateUp，系统会自动清理中间页面",
      ],
      answer: 1,
      explanation:
        "外部入口本身缺少返回栈，登录只是中间步骤；要显式定义登录页出栈与目标恢复，否则返回键会回到登录页或直接退出。",
    },
  ],

  "modularization-build": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "团队把代码拆成 60 多个细粒度模块，单模块改动后的构建反而更慢。最可能的原因是？",
      options: [
        "模块数量增加了配置阶段与任务图开销，跨模块变更也难以增量；应按变更频率与真实边界合并模块",
        "模块越多，R8 就越难优化，必须关闭 R8",
        "Gradle 只能并行编译 4 个模块，超过就不会再提速",
        "模块化只影响运行速度，不影响构建速度，变慢一定是机器问题",
      ],
      answer: 0,
      explanation:
        "模块化收益来自依赖约束与并行，但每个模块都有配置与任务开销；边界应按团队与变更频率设计，而不是越细越好。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "构建约定逻辑放在 build-logic 的 included build 中，而不是 buildSrc。主要收益是？",
      options: [
        "buildSrc 不能使用 Kotlin，必须迁移到 build-logic",
        "included build 会自动把插件发布到 Maven，buildSrc 不会",
        "两者完全等价，只是目录名称不同",
        "buildSrc 的变更会让主构建的缓存大面积失效，included build 可独立构建并被缓存复用",
      ],
      answer: 3,
      explanation:
        "buildSrc 参与主构建的计算，任何改动都可能使配置缓存失效；included build 把构建逻辑隔离成独立构建，减少无谓重算。",
    },
  ],

  "android-notifications": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "用户在系统设置中关闭了某个通知渠道，应用随后仍调用 notify 且没有异常。业务侧把这次调用记为「已提醒」会有什么问题？",
      options: [
        "渠道关闭只影响声音，通知仍会出现在通知栏",
        "渠道被关闭后通知不会展示，调用成功不代表用户看到；应以渠道状态与实际展示为准，并引导用户恢复",
        "notify 会抛异常，业务侧不可能误记为成功",
        "关闭渠道会同时撤销已发送的通知，历史记录也会消失",
      ],
      answer: 1,
      explanation:
        "通知是否展示由渠道与权限共同决定，API 调用成功不含送达语义；关键提醒要检查渠道状态并提供应用内兜底。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "下载进度通知每次都用同一个 id 调用 notify，并且每次都重新构建 Notification。用户看到通知反复播放提示音。最合适的修法是？",
      options: [
        "每次更新换一个新的通知 id，系统就不会重复提醒",
        "把渠道重要性调到最低，提示音问题就解决了",
        "关闭通知权限，改用前台服务进度条",
        "复用同一个通知 id 与 Builder 并设置 setOnlyAlertOnce，更新进度时只改内容，避免每次都触发提醒",
      ],
      answer: 3,
      explanation:
        "同一 id 更新会替换通知，但未设置 onlyAlertOnce 时每次仍可能提醒；应复用 Builder 并区分首次提醒与静默更新。",
    },
  ],

  "android-location-sensors": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "应用需要在用户进入某商圈时提醒，但不想持续占用定位。较合理的方案是？",
      options: [
        "在后台以最高优先级持续请求定位，精度最高",
        "只申请 ACCESS_COARSE_LOCATION，然后在后台持续请求 GPS",
        "使用 Geofencing API 注册围栏，由系统在进出时回调；持续 requestLocationUpdates 需要后台定位权限且更耗电",
        "用传感器监听加速度计判断位置变化，不需要任何定位权限",
      ],
      answer: 2,
      explanation:
        "围栏把持续判断交给系统，减少应用后台运行；后台定位是独立权限且受频率限制，不适合作为围栏替代。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "用 SENSOR_DELAY_GAME 注册加速度计做计步，屏幕关闭后数据明显中断。原因与修法是？",
      options: [
        "SENSOR_DELAY_GAME 的采样率太低，改成 SENSOR_DELAY_FASTEST 就能持续采集",
        "非唤醒传感器在屏幕关闭后会被暂停，采样率也只是请求上限；应改用计步传感器或唤醒传感器，并把处理放到合适的前台场景",
        "屏幕关闭会重置传感器坐标系，需要重新 remap",
        "加速度计必须在主线程注册，否则熄屏后会停止回调",
      ],
      answer: 1,
      explanation:
        "采样周期只是请求值，系统会按功耗与屏幕状态调度；普通传感器不保证熄屏持续，需要唤醒能力或专用计步传感器。",
    },
  ],

  "android-audio-focus": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "导航应用播报转向提示时请求 AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK，却在获得焦点后把音乐应用完全暂停。问题在哪？",
      options: [
        "MAY_DUCK 表示允许对方继续小声播放，应只压低音量并短暂混音，而不是要求对方暂停",
        "MAY_DUCK 表示可以永久接管音频，暂停对方是正确行为",
        "导航提示应请求 AUDIOFOCUS_LOSS，让系统自动处理",
        "焦点类型只影响音量键，不影响其他应用",
      ],
      answer: 0,
      explanation:
        "焦点类型是协作语义；MAY_DUCK 的预期是共存，用成 LOSS 会让音乐被短提示音反复打断。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "播放中的音乐在蓝牙耳机与扬声器之间切换时没有跟随路由，但音频焦点一直正常。应补充什么？",
      options: [
        "反复请求 AUDIOFOCUS_GAIN，路由变化会通过焦点回调通知",
        "把 AudioAttributes 的 usage 改成 VOICE_COMMUNICATION，系统会自动切回耳机",
        "监听 AudioDeviceCallback 或使用 MediaRouter 跟踪路由变化，焦点回调不负责设备切换",
        "只要使用前台服务，路由切换就会自动完成",
      ],
      answer: 2,
      explanation:
        "焦点描述谁该发声，路由描述声音从哪里出；两者独立，设备变化要监听路由 API，Media3 可承担部分工作但不能假设自动完成。",
    },
  ],

  "android-sharing-intents": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "FileProvider 的 paths 配置了 root-path，把整个存储根目录纳入映射。主要风险是？",
      options: [
        "root-path 只能暴露应用私有目录，因此没有风险",
        "FileProvider 会自动限制每次只授权一个文件，配置范围无关",
        "只要使用 content URI，系统就会阻止读取应用外部文件",
        "content URI 可映射到远超分享目标的敏感文件，任何拿到授权的应用都可能读取；应只开放必要子目录并校验路径",
      ],
      answer: 3,
      explanation:
        "FileProvider 的路径映射就是授权边界，范围越大可被构造的 URI 越多；最小化 path 配置并配合临时授权。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用接收 ACTION_SEND 的图片后，直接信任 Intent 里的 type 并立即解码。可能的安全问题是？",
      options: [
        "Intent 的 type 由系统强制校验，接收方无需再检查",
        "type 由发送方声明不可信，实际内容可能不符；应通过 ContentResolver 与文件头校验类型、大小后再解码",
        "只要 URI 是 content 协议，内容一定安全",
        "解码前不需要限制大小，OOM 只影响发送方",
      ],
      answer: 1,
      explanation:
        "外部输入都不可信，MIME 只是声明；校验实际类型与大小能防止解析异常、OOM 与伪装文件。",
    },
  ],

  "android-startup-optimization": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "冷启动时从点击图标到 Activity 创建之间出现一段白屏。这段耗时属于哪一部分，应该怎么治理？",
      options: [
        "属于 Activity 的 onResume 阶段，只要少写代码就能消除",
        "属于首帧绘制阶段，只能通过关闭硬件加速解决",
        "属于进程创建与启动窗口阶段，应结合启动主题与 SplashScreen API 对齐视觉，而不是只优化 onCreate",
        "白屏是模拟器现象，真机不会出现，不需要处理",
      ],
      answer: 2,
      explanation:
        "冷启动包含进程创建、Application、Activity 与首帧四段，启动窗口在 Activity 创建前就已显示；用 SplashScreen 承接视觉空窗，同时压缩前置成本。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "启动优化只采集了冷启动数据，用户从最近任务返回时仍觉得慢。指标上缺了什么？",
      options: [
        "缺少 CPU 占用率，启动时间本身没有意义",
        "缺少内存数据，返回前台慢一定是 GC 导致",
        "温启动与冷启动完全等价，不需要区分",
        "缺少温启动与热启动的测量：温启动跳过进程创建但仍有 Activity 创建，返回前台的成本需要单独采集",
      ],
      answer: 3,
      explanation:
        "三类启动的成本结构不同；只测冷启动会漏掉最频繁的返回前台路径，指标要按场景分别定义与对比。",
    },
  ],

  "android-memory-leaks": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "ViewModel 持有 Activity 的 Context 与 ViewBinding，页面销毁后 LeakCanary 报告 Activity 仍可达。泄漏链的关键是？",
      options: [
        "ViewModel 会在 onDestroy 时自动清空所有字段，因此不会泄漏",
        "ViewModelStore 随 owner 存活，ViewModel 持有 View 就会把整棵视图树与 Activity 一起固定住；应只持有 Application 与数据",
        "ViewBinding 只是接口，不会持有 View 引用",
        "只要把 Context 声明为 WeakReference，ViewModel 就一定安全",
      ],
      answer: 1,
      explanation:
        "ViewModel 的生命周期长于 View，持有界面对象会把旧页面留在内存；弱引用只是掩盖问题，正确做法是不持有视图。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "图片列表用 WeakReference 缓存 Bitmap，Java 堆看起来正常，但仍然频繁 OOM。最可能的原因是？",
      options: [
        "WeakReference 会让 Bitmap 立即被回收，OOM 一定是其他应用造成",
        "只要增加 largeHeap，native 内存也会一起变大",
        "像素数据在 native 堆，WeakReference 只影响 Java 对象可达性；解码峰值与 native 占用需要采样、复用与显式监控",
        "Bitmap 在 Android 8 之后全部回到 Java 堆，WeakReference 应该有效",
      ],
      answer: 2,
      explanation:
        "Bitmap 像素主要占 native 内存，不受 Java 堆回收策略直接管理；要控制解码尺寸、复用与缓存上限，并观察 native 占用。",
    },
  ],

  "android-baseline-profiles": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "用 Macrobenchmark 对比 Baseline Profile 收益时，CompilationMode 应如何选择？",
      options: [
        "两种场景都必须用 Full，否则数据不可比",
        "CompilationMode 只影响测试耗时，不影响启动指标",
        "必须用 None 跑所有测试，因为线上永远是解释执行",
        "用 None 模拟首次安装的解释执行，用 Partial 或默认模式使用 baseline profile，两者对比才能量化收益",
      ],
      answer: 3,
      explanation:
        "编译模式决定 ART 是否使用预编译产物；对照实验要固定其他变量，用有 profile 与无 profile 两种模式比较。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "接入 Baseline Profile 后启动变快，但 APK 体积与常驻内存都有上升。合理的解释是？",
      options: [
        "profile 让更多方法提前编译为机器码，磁盘与内存中的代码占用增加；应按收益控制覆盖范围，而不是无限扩大",
        "profile 文件本身包含所有类，体积增加与编译无关",
        "内存上升说明 profile 损坏，必须删除",
        "Baseline Profile 只影响 CPU，不会影响体积与内存",
      ],
      answer: 0,
      explanation:
        "AOT 产物需要存储与映射空间，覆盖率越高收益与成本同时增长；应基于启动与滚动路径选择热点，并持续测量。",
    },
  ],

  "android-observability": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "线上对 trace 做 1% 均匀采样，结果几乎采集不到 ANR 与慢启动案例。合理的采集策略是？",
      options: [
        "把所有采样率提高到 100%，成本问题可以忽略",
        "按信号分层采样：错误与超时全量，正常请求低采样，ANR 与关键路径单独全量采集，并保留关联 id",
        "只采集崩溃，ANR 无法通过 trace 分析",
        "采样率越低越能代表真实分布，采集不到说明问题不存在",
      ],
      answer: 1,
      explanation:
        "均匀采样会稀释低频高价值事件；按事件类型与错误状态分层，才能在成本可控的前提下保住长尾。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "JankStats 报告了卡顿帧，但团队无法判断发生在哪个页面与哪次交互。最需要补充的是？",
      options: [
        "把 JankStats 换成只看平均帧率，平均值更能定位问题",
        "增加更多埋点但不需要页面维度，卡顿都是主线程问题",
        "在 jank 回调中关联页面、交互状态与版本等维度，并把逐帧数据与 trace 关联，才能从信号走到行动",
        "关闭 JankStats，改用用户问卷收集卡顿反馈",
      ],
      answer: 2,
      explanation:
        "卡顿信号只有带上上下文才能归因；页面、交互与版本切片能和代码变更对齐，逐帧数据再与 trace 关联定位根因。",
    },
  ],
};
