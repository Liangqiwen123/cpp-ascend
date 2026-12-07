// Native Atlas · Android 客户端工程（domainId: android-app）· 质量与体验 · 进阶扩容
// 六个专题：启动窗口、Macrobenchmark、内存抖动、native 堆、掉帧归因、ANR 轨迹。
// 写法与 android-app-plus.js 一致：先讲系统机制，再讲度量与取舍，最后给失败模式与面试追问。
// 代码为示意，省略 import 与部分样板；全部使用普通字符串，避免模板字面量。

export const ANDROID_APP_PLUS2_G_TOPICS = [
  {
    id: "startup-window",
    domainId: "android-app",
    module: "质量与体验",
    title: "冷启动窗口、SplashScreen 与首帧时间线",
    subtitle: "用户看到的第一个画面是系统代绘的启动窗口，不是你的 Activity。",
    minutes: 40,
    difficulty: 3,
    tags: ["启动优化", "SplashScreen", "StartingWindow", "首帧", "Baseline Profile"],
    keyPoints: [
      "启动窗口由 system_server 用应用主题资源创建并显示，绘制不经过应用主线程",
      "Android 12 起 SplashScreen 统一图标、背景与退出动画，条件只能延长不能提前结束",
      "冷启动、温启动、热启动的耗时结构不同，必须分桶按分布统计",
      "首帧、Fully Drawn 与可交互是三个时间点，reportFullyDrawn 只标记内容可用",
      "缩短启动窗口停留的唯一方向是让首帧更早提交，主题与图标只改变观感",
    ],
    sections: [
      {
        type: "h",
        text: "启动窗口由系统进程代绘",
      },
      {
        type: "p",
        text: "冷启动时应用进程还不存在，system_server 在启动 Activity 之前先向 WMS 申请一块启动窗口。窗口的 Surface 由系统创建，View 层级来自应用主题的 windowBackground；Android 12 之后，这套机制统一到 SplashScreen。关键点是这块窗口的绘制不经过应用主线程：即使 Application.onCreate 正在做磁盘扫描，启动窗口依然按时显示，用户看到的是图标与背景色长时间停留，而不是白屏。应用的第一批绘制提交后，WMS 才用真实窗口替换它；交接瞬间如果首帧尚未就绪，就会出现背景闪烁或短暂黑屏。理解了这条链路，就能明白为什么在主线程里加日志看不到启动窗口的耗时，它根本不在应用进程里执行。排查启动问题时，先分清这段等待发生在系统侧还是应用侧，才能选对工具：系统侧看 WMS 与 SurfaceFlinger 的时间线，应用侧看主线程与 RenderThread 的 trace。把责任边界划清，比笼统地说启动慢更有价值。尤其在多进程应用里，首屏内容可能在另一个进程加载，启动窗口与内容就绪的时间线要分开看。",
      },
      {
        type: "p",
        text: "SplashScreen API 把图标、背景与退出动画收进系统统一管理。windowSplashScreenBackground 决定底色，windowSplashScreenAnimatedIcon 决定图标，postSplashScreenTheme 指定退出后切换的主题；compat 库在低版本用自定义主题模拟同一套行为，因此低版本上的表现会略有差异。启动窗口不是可以手动 dismiss 的对话框，setKeepOnScreenCondition 只能延长它的停留，不能让它提前消失；反过来，把条件写成永远为真，就会得到一块永不退场的启动画面。想缩短这段时间，唯一的办法是让首帧更早提交，而不是换一张更小的图标。另一个常见误区是把启动页做成普通 Activity：它同样要走进程创建与首帧，只会让总时长更长，还会在返回栈里留下需要清理的节点。系统启动窗口不占应用生命周期，自定义启动页却会真实参与启动链路，两者不能混为一谈。如果必须做品牌动画，优先用系统启动窗口的退出动画，而不是再加一层页面。",
      },
      {
        type: "h",
        text: "冷启动、温启动与热启动",
      },
      {
        type: "table",
        headers: ["类型", "进程", "Activity", "主要耗时", "优化重点"],
        rows: [
          ["冷启动", "需新建", "需新建", "进程 fork、Application、ContentProvider、首帧", "初始化分级、类加载、首屏布局"],
          ["温启动", "已存在", "需重建", "Activity 创建、状态恢复、首屏数据", "恢复路径、首屏依赖"],
          ["热启动", "已存在", "已存在", "onRestart 到 onResume、重绘", "后台数据刷新策略"],
          ["被杀恢复", "已被回收", "从保存状态重建", "进程重建、Bundle 恢复、首帧", "状态体积、恢复时机"],
        ],
      },
      {
        type: "p",
        text: "三种启动的耗时结构完全不同，混在一起统计会让热启动拉低均值，掩盖冷启动的长尾。线上至少要按类型分桶，分别看 P50 与 P90；冷启动还要区分首次安装与日常冷启动，前者没有 baseline profile，也没有磁盘缓存，往往比后者慢一倍以上。am start -W 输出的 TotalTime 包含系统调度与窗口交接，适合快速对比，但不拆分阶段；要拆阶段就看 Perfetto 的 launch 时间线，或用 Macrobenchmark 的 StartupTimingMetric 取分布。只看平均值会让一次幸运的调度掩盖真实的尾部体验，启动性能必须按分布验收。分桶之后还要固定采样口径：是否包含进程创建、是否等待首帧、是否在飞行模式下，口径不同会让两版数据无法相减。报告里同时给出样本量与分位点，样本太少时宁可不下结论。对冷启动而言，首次安装与二次启动应该分开报，否则 profile 的收益会被缓存掩盖。",
      },
      {
        type: "code",
        title: "用 SplashScreen 条件延后，并在内容就绪时上报",
        language: "kotlin",
        code: "class MainActivity : ComponentActivity() {\n    override fun onCreate(savedInstanceState: Bundle?) {\n        val splash = installSplashScreen()\n        super.onCreate(savedInstanceState)\n        val app = application as ShopApp\n        splash.setKeepOnScreenCondition { !app.homeReady }\n        setContentView(R.layout.activity_main)\n\n        lifecycleScope.launch {\n            app.homeReadyFlow.first { it }\n            reportFullyDrawn()\n        }\n    }\n}",
      },
      {
        type: "h",
        text: "首帧、Fully Drawn 与可交互",
      },
      {
        type: "p",
        text: "onResume 返回不代表用户已经看到画面。主线程完成遍历后把 DisplayList 交给 RenderThread，RenderThread 提交 GPU，SurfaceFlinger 在下一次 vsync 合成，这一帧才算上屏。reportFullyDrawn 表示内容已经可用，通常晚于首帧，适合内容型首页；它的时间会进入 logcat 与 Macrobenchmark 的 timeToFullDisplay。不要为了报表好看提前调用：调用之后无法撤回，后续内容再闪入，用户仍然会感知到。首帧回答的是界面出现了吗，Fully Drawn 回答的是界面有内容了吗，两者对应不同的优化手段，不能互相替代。线上更常见的是首帧达标而 Fully Drawn 很晚：用户已经进入页面，却看到骨架屏或空白列表，这类问题要从数据链路与绑定时机查，而不是继续压布局。把两个指标画在同一条时间线上，才能量出空窗期到底有多长，也才能判断该优化渲染还是优化数据。可交互时间还要再往后看，主线程是否空闲决定了点击能否立刻响应。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "启动窗口不是白屏的根因",
        text: "主题背景与图标只是遮罩。首帧提交前主线程做的每一件事，都会直接变成启动窗口的停留时间；换主题、换图标只改变观感，不改变耗时。",
      },
      {
        type: "p",
        text: "优化顺序应该按收益排序。先把 ContentProvider 与 Application 里的初始化分成启动必需、首屏之后、空闲三档，用 App Startup 或懒加载收敛依赖，避免为了一个统计 SDK 把整个网络栈拉起来；再把首屏布局压平，避免在 onCreate 里同步读数据库或解析大 JSON；最后才处理类加载与 dex。baseline profile 能降低首次安装后的解释执行比例，但要通过 Macrobenchmark 在低端机上验证，不能只看编译产物是否存在。启动阶段任何一次磁盘 IO 或 Binder 往返，都可能在 P90 上放大成几百毫秒。把初始化做成可观测的：每个任务记录开始与结束，超过预算就在灰度环境报警，避免某个 SDK 悄悄把启动路径拖长。依赖收敛之后，再考虑把非首屏页面做成动态加载，减少启动期类与资源的扫描范围。启动优化是持续治理，不是一次性清理。每次新增依赖都要问一句：它必须在首帧之前初始化吗。",
      },
      {
        type: "list",
        items: [
          "启动窗口停留过久：检查 Application 与首屏是否在做同步 IO",
          "首帧后闪白：确认启动主题背景与首屏背景一致，避免交接时换色",
          "热启动也慢：看 onRestart 是否重复拉取全量数据",
          "低端机冷启动退化：确认 baseline profile 是否随版本正确打包",
          "Fully Drawn 偏早：确认调用点在首屏数据绑定之后，而不是 setContentView 之后",
        ],
      },
    ],
    interview: [
      {
        q: "冷启动优化应该从哪里下手？",
        a: "先测量再动手。按冷启动、温启动、热启动分桶，用 Perfetto 或 Macrobenchmark 拿到阶段耗时，确认瓶颈在进程创建、初始化、布局还是首帧渲染。然后按收益排序：把 Application 与 ContentProvider 的初始化分级懒加载，压平首屏布局，去掉首屏同步 IO，再用 baseline profile 降低解释执行比例。每改一项都用同一设备、同一构建类型复测分布，避免把噪声当收益。",
        level: "高频",
      },
      {
        q: "为什么主线程很忙时启动窗口还在，但用户点不动？",
        a: "启动窗口由 system_server 持有并绘制，不依赖应用主线程，所以主线程阻塞时它仍能显示。但输入事件要派发给应用窗口，应用主线程没有处理完上一批事件，input dispatcher 会等待，超过 5 秒就触发输入 ANR。用户感知是画面停在启动图标上，同时任何点击都没有反馈。这类问题的根因通常不是启动窗口，而是首帧前的长时间阻塞。",
        level: "高频",
      },
      {
        q: "reportFullyDrawn 与首帧、可交互之间是什么关系？",
        a: "首帧是窗口第一次成功合成的时间；Fully Drawn 是应用声明内容已经可用的时间，通常晚于首帧；可交互更晚，取决于主线程是否空闲、数据是否绑定完成。reportFullyDrawn 只是打点，不会改变界面状态，也不会让内容提前出现。把打点提前可以让报表变好看，但用户看到的内容没有变化，属于自欺欺人的指标优化。",
        level: "进阶",
      },
      {
        q: "baseline profile 为什么能改善冷启动，限制在哪里？",
        a: "profile 记录了核心路径上的热点方法，ART 在安装或后台编译时按它做 AOT，减少首次运行的解析与 JIT 开销。限制有三点：profile 只覆盖采集脚本走过的路径，未覆盖的页面没有收益；它不会加速磁盘 IO、布局或 Binder 调用；包体与编译时间会增加。验证时要成对比较 None 与 Partial，并确认 profile 真的进了 APK。",
        level: "进阶",
      },
      {
        q: "system_server 是如何添加和移除启动窗口的？",
        a: "ActivityStarter 在启动流程中判断是否需要显示启动窗口，需要时由 WMS 的 StartingSurfaceController 创建 Surface 与启动视图，并把窗口挂到即将启动的 Activity 的 token 上。应用进程完成第一批绘制后，WMS 在窗口交接阶段移除启动窗口，让真实窗口显示。启动窗口与应用窗口共享同一个窗口 token，所以它不会被当成独立任务，也不会出现在最近任务里。",
        level: "系统",
      },
      {
        q: "首次安装与日常冷启动的差异来自哪里，如何分别优化？",
        a: "首次安装没有 baseline profile，代码主要靠解释执行与 JIT，dex 也未经过充分优化；同时没有磁盘缓存，首屏数据要全量拉取。日常冷启动已有编译产物与缓存，瓶颈更可能在数据刷新与布局。优化上，首次安装靠 profile 与减少启动路径的类加载，日常冷启动靠缓存与初始化分级。报表必须分桶，否则两类样本混在一起会得出错误结论。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "冷启动时用户最先看到的启动画面由谁产生？",
        options: [
          "应用主线程在 onCreate 中 inflate 并绘制",
          "system_server 使用应用主题资源创建并显示启动窗口",
          "SurfaceFlinger 直接合成应用的第一帧",
          "Zygote 在 fork 前预加载的静态图片",
        ],
        answer: 1,
        explanation: "启动窗口由 system_server 创建和绘制，不经过应用主线程，所以主线程阻塞时它仍会停留。",
      },
      {
        q: "要让 Android 12 以上的启动画面停留到首屏数据就绪，正确做法是？",
        options: [
          "在 onCreate 中调用 Thread.sleep 等待数据",
          "用 setKeepOnScreenCondition 返回未就绪条件，数据就绪后条件转为假",
          "把 windowBackground 设为透明，让系统自动等待",
          "启动一个独立的 SplashActivity，数据就绪后再 finish",
        ],
        answer: 1,
        explanation: "setKeepOnScreenCondition 只能延长启动画面，不能提前结束；条件转为假后系统才会移除启动窗口。",
      },
      {
        q: "am start -W 输出的 TotalTime 最准确的描述是？",
        options: [
          "仅统计应用 onCreate 的执行时间",
          "从启动请求到窗口首帧可见的系统侧总时长，包含调度与交接",
          "等同于 reportFullyDrawn 记录的时间",
          "只统计 RenderThread 的 GPU 提交时间",
        ],
        answer: 1,
        explanation: "TotalTime 覆盖系统调度到窗口显示的整个过程，适合快速对比，但不拆分应用内部的阶段。",
      },
    ],
  },
  {
    id: "macrobenchmark",
    domainId: "android-app",
    module: "质量与体验",
    title: "Macrobenchmark 与基线 Profile 的度量闭环",
    subtitle: "在真实设备上测整机行为，用编译模式把噪声变成信号。",
    minutes: 42,
    difficulty: 3,
    tags: ["Macrobenchmark", "CompilationMode", "BaselineProfile", "启动测试"],
    keyPoints: [
      "Macrobenchmark 走端到端路径，测进程启动、滚动与动画等用户可感行为",
      "CompilationMode 决定被测包是否预编译，不同模式的数据不可直接比较",
      "measureRepeated 用 setupBlock 重置状态，迭代次数不足时分布指标不可信",
      "Baseline Profile 由采集脚本生成并随 APK 分发，让 ART 提前做 AOT",
      "基准必须固定设备、温度与刷新率，阈值用相对回归而不是绝对毫秒",
    ],
    sections: [
      {
        type: "h",
        text: "端到端度量位于哪一层",
      },
      {
        type: "p",
        text: "Microbenchmark 在进程内循环调用一段代码，测的是 CPU 与内存访问；Macrobenchmark 通过 Instrumentation 启动目标应用，用 UiAutomation 注入手势，再从 Perfetto trace 里解析启动与帧指标。它关心的是进程创建、系统调度、渲染管线与编译状态共同作用后的结果，因此能回答这次改动让冷启动慢了八十毫秒吗，而微基准回答不了。代价是噪声大、运行慢、强依赖设备状态，所以它更像一条需要固定环境的流水线，而不是随手可跑的单元测试。把两种基准混用，就会得到看起来精确、实际无法归因的数字。选择哪一种基准，取决于问题层级：怀疑算法与数据结构用微基准，怀疑启动、滚动与整机交互用宏基准。宏基准的测量单位是用户动作，而不是函数调用次数，这也是它更接近真实体验的原因。两者都替代不了线上分布，最终仍要用灰度数据校验。先把问题分层，再选工具，比追求更精确的数字更重要。",
      },
      {
        type: "p",
        text: "measureRepeated 的语义是：每一轮先执行 setupBlock 重置状态，例如回到桌面并杀掉目标进程；再执行 measureBlock 做被测动作；框架在两端打 trace 标记，按迭代聚合成分布。迭代次数默认是 5，样本这么少时 P90 没有统计意义，正式对比建议至少 10 轮。报告里必须写清设备型号、系统版本、编译模式与屏幕刷新率，否则数字无法复现。同一份代码在充电、降频或后台同步时跑出的结果，可能比代码改动本身带来的差异还大。因此基准任务要像实验一样记录环境：设备温度、电量、后台进程与系统版本，任何一项变化都足以让结论失效。团队最好由一台专用设备承担回归，避免开发机状态漂移；结果文件与 trace 一并归档，方便事后复核。没有环境记录的基准数字只能当参考，不能当证据。",
      },
      {
        type: "h",
        text: "编译模式决定你测的是哪条路径",
      },
      {
        type: "table",
        headers: ["CompilationMode", "被测状态", "适用问题", "注意"],
        rows: [
          ["None", "清空编译产物，接近首次安装", "验证 profile 带来的真实收益", "波动最大，需要更多轮次"],
          ["Partial", "使用 baseline profile 与预热", "日常冷启动的近似", "确认 profile 已打包"],
          ["Full", "全量 AOT 编译", "上限与回归基线", "不代表用户首日体验"],
          ["Default", "沿用设备当前状态", "快速冒烟", "不可跨设备比较"],
        ],
      },
      {
        type: "p",
        text: "同一个应用在 None 与 Full 下可能相差一倍以上，把两种模式的数据放进同一张图比较，是基准报告里最常见的错误。合理的做法是固定一种模式做版本回归，另用 None 与 Partial 的差值衡量 baseline profile 的覆盖率。框架会在测量前重新安装并触发编译，结果对象里的 compilationMode 字段应与预期一致；如果字段对不上，说明配置没有生效，这时的数字再漂亮也没有意义。比较版本时还要确认被测包来自同一构建类型，debug 包与 release 包的优化级别完全不同。还有一个容易忽略的变量是安装方式：通过 adb 安装与通过应用商店安装，编译与 profile 的落地时机可能不同。对比时统一安装方式，必要时每轮重装；同一版本两次结果差异明显时，先查环境与安装，再怀疑代码。基准的可重复性比单次绝对值更重要。",
      },
      {
        type: "code",
        title: "用 Partial 模式测冷启动并重置进程",
        language: "kotlin",
        code: "@RunWith(AndroidJUnit4::class)\nclass ColdStartBenchmark {\n    @get:Rule\n    val benchmarkRule = MacrobenchmarkRule()\n\n    @Test\n    fun coldStartWithBaselineProfile() = benchmarkRule.measureRepeated(\n        packageName = \"com.hanlin.shop\",\n        metrics = listOf(StartupTimingMetric()),\n        compilationMode = CompilationMode.Partial(),\n        startupMode = StartupMode.COLD,\n        iterations = 10,\n        setupBlock = {\n            pressHome()\n            killProcess()\n        },\n    ) {\n        startActivityAndWait()\n    }\n}",
      },
      {
        type: "h",
        text: "Baseline Profile 的生成与验证",
      },
      {
        type: "p",
        text: "BaselineProfileRule 在设备上跑一段覆盖核心路径的脚本，收集热点方法写入 baseline-prof.txt，构建时随 APK 分发；ART 在安装或后台编译时按 profile 做 AOT，减少首次运行的解释与 JIT 开销。生成脚本要覆盖冷启动、首页滚动、详情页往返，而不是只把应用启动一次。profile 过大没有额外收益，规则文件需要稳定的合并与去重流程，否则每次生成都会产生大量无意义差异。对包含动态功能模块的应用，还要确认每个模块的 profile 都被收集，而不是只覆盖 base 模块。采集脚本本身也要版本化：页面改版后旧脚本可能点不到入口，profile 覆盖率会悄悄下降。把脚本放进 CI，每次发版前重跑并比对覆盖率，才能保证 profile 与代码同步；覆盖率下降不一定会报错，但收益会先消失。对低频路径不必强求，优先保证启动与主流程。",
      },
      {
        type: "p",
        text: "验证时必须成对比较：同一台设备、同一份代码，分别以 None 与 Partial 跑 Macrobenchmark，看 timeToInitialDisplay 的 P50 与 P90 是否同时下降。只看平均值，容易把一次幸运的调度当成收益。还要确认 profile 真的进了 APK，可以解包检查 assets/dexopt/baseline.prof，并确认 Play 的合并任务没有把它裁掉。如果 Partial 相比 None 没有明显改善，通常不是 profile 无效，而是启动路径上的瓶颈根本不在解释执行，例如磁盘 IO 或布局层级。这时继续堆 profile 规则只会增加包体，应该转去查主线程阻塞与布局层级。另一种可能是设备已经因为之前的安装完成过编译，导致 None 模式没有真正清空产物；确认框架的清理日志，比反复跑更有用。把 profile 收益拆成启动与滚动两个场景分别看，避免一个场景的平均掩盖另一个场景的退化。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "把基准放进固定设备农场",
        text: "用同一型号、同一系统版本、关闭自动亮度与省电模式的设备，跑前静置降温；阈值用相对回归，例如 P90 退化超过百分之十报警，不要用绝对毫秒数跨设备比较。",
      },
      {
        type: "list",
        items: [
          "迭代次数少于十轮，P90 与 P99 不可信",
          "setupBlock 没有真正杀掉进程，测成了温启动",
          "比较两个版本时混用 None 与 Partial",
          "在模拟器上测启动，磁盘与调度完全失真",
          "忘记固定刷新率，帧指标随屏幕模式漂移",
        ],
      },
    ],
    interview: [
      {
        q: "Macrobenchmark 结果波动很大，怎么让结论可信？",
        a: "先固定环境：同一台设备、同一系统版本、关闭省电与自动亮度、跑前降温，并确认后台没有同步任务。再提高迭代次数到十轮以上，报告 P50 与 P90 而不是平均值。对比实验只改一个变量，编译模式、构建类型与启动模式必须一致。最后用 Perfetto 抽查一轮 trace，确认测量边界正确，排除 setup 没生效导致的温启动样本。",
        level: "高频",
      },
      {
        q: "CompilationMode 应该怎么选？",
        a: "版本回归固定用 Partial 或 Default，保证每次测量的是同一条日常路径；评估 profile 收益时成对跑 None 与 Partial，看解释执行被消除多少；Full 只用于确定上限，不能代表用户首日体验。无论选哪种，都要核对结果里的 compilationMode 字段，确认框架真的按配置重新编译了包。",
        level: "高频",
      },
      {
        q: "Baseline Profile 的原理是什么，有哪些局限？",
        a: "它记录核心路径上的热点方法，ART 在安装或空闲编译时按这份列表做 AOT，减少首次运行的解析与 JIT。局限是只覆盖脚本走过的路径，未覆盖的页面没有收益；无法加速磁盘、网络、布局等非代码因素；会增加包体与安装期编译成本。它也不是永久有效，应用更新后需要重新生成并验证。",
        level: "进阶",
      },
      {
        q: "timeToInitialDisplay 与 timeToFullDisplay 有什么区别？",
        a: "前者是首帧可见的时间，后者是应用调用 reportFullyDrawn 的时间，代表内容可用。前者衡量窗口与首帧，后者衡量数据绑定与内容就绪，两者之间的差值就是用户盯着空壳界面的时间。优化时两者都要看：只优化首帧可能让空列表更早出现，只优化 Fully Drawn 而不动首帧则启动窗口停留依旧。",
        level: "进阶",
      },
      {
        q: "Macrobenchmark 是怎样拿到启动与帧数据的？",
        a: "测试 APK 通过 Instrumentation 启动，框架在测量前后写入 trace 标记，并用 UiAutomation 执行回到桌面、点击、滑动等操作。测量结束后，框架解析 Perfetto trace，把标记之间的时间段换算成启动或帧指标。整个过程不依赖应用内部埋点，所以能测未改动的包，也能测竞品；但也因此无法直接告诉你哪一行代码慢，需要结合 trace 里的线程与 slice 继续下钻。",
        level: "系统",
      },
      {
        q: "为什么基准测试包通常要求 profileable 或 debuggable？",
        a: "读取 Perfetto 的完整 trace、抓取堆与分配信息、触发强制编译，都需要系统授予更高权限。profileable 构建允许性能分析但保留 release 的优化级别，是基准的首选；debuggable 会关闭部分优化、插入调试检查，测出的数字偏慢。用 debuggable 包得出的启动时间不能代表线上，最多用于功能验证。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Macrobenchmark 与 Microbenchmark 的核心区别是？",
        options: [
          "前者只测 Java，后者只测 native",
          "前者走端到端进程路径，后者在进程内循环调用单段代码",
          "前者不需要真机，后者必须用真机",
          "前者只能测启动，后者只能测内存",
        ],
        answer: 1,
        explanation: "Macrobenchmark 通过 Instrumentation 启动真实应用并解析 trace，覆盖进程、调度与渲染；微基准只测进程内的一段代码。",
      },
      {
        q: "要评估 baseline profile 对冷启动的真实收益，应该对比哪两种模式？",
        options: [
          "Default 与 Full",
          "None 与 Partial",
          "Partial 与 Full",
          "任意两种，只要迭代次数相同",
        ],
        answer: 1,
        explanation: "None 接近首次安装，Partial 使用 profile；两者之差才是 profile 带来的收益，Full 会掩盖差距。",
      },
      {
        q: "measureRepeated 中 setupBlock 的作用是？",
        options: [
          "记录测量结果的日志",
          "每轮测量前重置被测状态，例如回桌面并杀进程",
          "指定被测应用的包名",
          "在测量结束后清理缓存",
        ],
        answer: 1,
        explanation: "setupBlock 在每轮 measureBlock 之前执行，用来保证每轮从同一状态开始；漏掉杀进程就会把冷启动测成热启动（Activity 仍在）或温启动（Activity 已销毁）。",
      },
    ],
  },
  {
    id: "memory-churn",
    domainId: "android-app",
    module: "质量与体验",
    title: "内存抖动、分配速率与 GC 卡顿",
    subtitle: "不是内存不够，而是分配太快，让 GC 在错误的时机插进帧里。",
    minutes: 38,
    difficulty: 3,
    tags: ["内存抖动", "GC", "分配优化", "Memory Profiler"],
    keyPoints: [
      "抖动是单位时间分配量过高，堆不一定大，表现为频繁 GC 与掉帧",
      "ART 用 TLAB 加速分配，年轻代回收的暂停频率由分配速率决定",
      "onDraw 与 onBindViewHolder 里的临时对象会把分配直接绑到帧预算上",
      "定位抖动靠 allocation profiling 与 GC 日志，而不是只看堆曲线",
      "对象池只在稳定热点上使用，滥用会把性能问题变成正确性问题",
    ],
    sections: [
      {
        type: "h",
        text: "抖动与泄漏是两种病",
      },
      {
        type: "p",
        text: "内存抖动与内存泄漏是两种病。泄漏是可达对象无法释放，堆基线持续抬升，最终 OOM；抖动是短命对象产生得太快，堆大小稳定，但 GC 频繁插入，表现为掉帧、点击延迟与发热，而不是崩溃。两者在 Profiler 曲线上都可能呈锯齿，区别在基线是否上移。衡量抖动要用分配速率与 GC 频率，例如每秒多少 MB、每秒几次 young GC；衡量泄漏要看同场景长时间运行后的 PSS 与 Java 堆是否单调增长。把两者混为一谈，就会用错工具：查抖动要 allocation profiling，查泄漏要 heap dump。还有一个中间态：抖动叠加缓存增长，堆在缓慢抬升的同时 GC 也很频繁。这时要同时看分配速率与基线斜率，先确定主因，再决定是优化分配还是查引用链。指标上建议同时记录 GC 次数、暂停总时长与 P95 帧时长，三者同步恶化才说明抖动已经影响体验。",
      },
      {
        type: "p",
        text: "ART 的分配快路径是 TLAB：每个线程从堆上领一块缓冲区，指针碰撞即可完成分配，只有 TLAB 用完时才需要加锁向堆申请。年轻代区域被填满会触发 young GC，存活对象被复制到新区域并按年龄晋升。默认的 Concurrent Copying 收集器下，young GC 仍包含 stop-the-world 阶段，暂停时间与存活对象数量相关。分配越快，GC 越频繁，主线程的帧预算就被切得越碎；大对象与大数组走 large object space，回收行为与普通对象不同。理解了这条路径，就能解释为什么堆不大但很卡：问题从来不是容量，而是分配速率。这也解释了为什么加大堆内存有时反而更卡：更大的年轻代会让单次回收更久，暂停的绝对值上升。调堆参数只能改变回收节奏，不能消除分配来源，真正的解法仍然是减少每帧的临时对象。对低端机，年轻代更小，回收更频繁，同一段代码的抖动会更明显。",
      },
      {
        type: "h",
        text: "把分配放回帧预算",
      },
      {
        type: "p",
        text: "一帧 16.6ms，120Hz 下只有 8.3ms，主线程要完成输入、动画、measure、layout 与 draw。任何在 onDraw 中 new 出来的对象，都会把分配直接绑到帧预算上。常见热点包括字符串拼接、自动装箱、迭代器、lambda 捕获、SimpleDateFormat、每次调用都 Pattern.compile 的正则、临时 Rect 与 Color 对象，以及 Kotlin 集合操作产生的中间集合。把创建移到初始化阶段、改用原始类型数组、复用可变对象，通常比任何渲染技巧都更有效。注意复用的边界：只复用无状态或可完全重置的对象，避免把上一帧的数据带进下一帧。判断一个对象能否复用，看它是否能在每次使用前被完整重置；Paint 这类带内部状态的类尤其要小心，颜色、shader、stroke 都要显式覆盖，否则会继承上一次的设置。复用带来的收益是分配次数下降，代价是可读性与状态管理成本上升，要在热点上谨慎权衡。",
      },
      {
        type: "code",
        title: "在自定义 View 中复用画笔与矩形",
        language: "kotlin",
        code: "class SparklineView @JvmOverloads constructor(\n    context: Context,\n    attrs: AttributeSet? = null,\n) : View(context, attrs) {\n    private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG)\n    private val barRect = RectF()\n    private var values: FloatArray = FloatArray(0)\n\n    fun submit(next: FloatArray) {\n        values = next\n        invalidate()\n    }\n\n    override fun onDraw(canvas: Canvas) {\n        barPaint.color = Color.CYAN\n        val slot = width.toFloat() / values.size.coerceAtLeast(1)\n        values.forEachIndexed { index, value ->\n            barRect.set(index * slot, height - value, (index + 1) * slot, height.toFloat())\n            canvas.drawRect(barRect, barPaint)\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "列表滚动是抖动的重灾区。onBindViewHolder 里格式化时间、拼接标题、创建点击 listener、解析低分辨率缩略图，都会随滚动频率放大；Compose 里在 composition 中构造不稳定对象，也会让重组变成分配源。把 Formatter 与 StringBuilder 缓存在 ViewHolder 中，用 payload 做局部刷新减少绑定次数，用 DiffUtil 降低整表重绑；Compose 侧用 remember 缓存昂贵对象，但不要 remember 大图或大列表，否则抖动会变成内存上涨。判断标准很简单：同一段滚动，如果 GC 次数随滚动速度线性上升，分配就在绑定或绘制路径上。另一个信号是滚动停止后 GC 频率立刻回落，说明分配与滚动绑定；如果停止后仍持续回收，可能是后台任务或缓存淘汰在制造垃圾。两种情况的修复方向不同，先用时间段对照把二者分开，再决定改绑定还是改后台策略。对图片列表，还要排除解码线程频繁创建临时 Bitmap 的可能。",
      },
      {
        type: "h",
        text: "度量与工具",
      },
      {
        type: "table",
        headers: ["工具", "能看到什么", "局限"],
        rows: [
          ["Memory Profiler", "分配记录、堆转储、对象引用链", "采样有开销，短命对象可能漏记"],
          ["Perfetto heapprofd", "Java 与 native 分配的调用栈", "需要 profileable 或 debuggable 构建"],
          ["GC 日志", "回收原因、暂停时间、释放字节", "只有汇总，缺少调用点"],
          ["JankStats", "帧超时与界面状态", "不直接给出分配归因"],
          ["dumpsys meminfo", "进程内存构成与 PSS", "粒度粗，适合看趋势"],
        ],
      },
      {
        type: "p",
        text: "读 GC 日志先看 cause：Alloc 表示分配驱动，Background 表示后台并发回收，Explicit 表示有人调用了 System.gc()。再看 pause 时间与 freed 字节：如果 young GC 每秒多次、每次暂停几毫秒，抖动已经在偷帧；如果 freed 很少而堆持续上涨，问题更可能是泄漏。allocation profiling 用采样模式跑三十秒真实交互，按调用栈聚合，分别看分配字节最多和分配次数最多的热点：前者常是大数组与字符串，后者常是小对象与装箱。两个视角结合，才能既找到大头也找到高频。采样时尽量只跑目标交互，避免把启动、登录等其他路径混进来；采集时间太短会漏掉低频大分配，太长则让调用栈聚合失去焦点。把 trace 与代码版本一起归档，才能在下一次回归时对比同一热点是否真的消失。对跨进程场景，还要确认分配发生在应用进程而不是系统服务。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "对象池不是默认答案",
        text: "池化会增加生命周期复杂度，字段残留、并发复用与忘记重置都会把性能问题变成正确性问题。只在构造昂贵、热点稳定的对象上使用，并给池加上清晰的重置契约。",
      },
      {
        type: "p",
        text: "修复顺序应该是先去掉每帧分配，再减少绑定次数，最后才考虑对象池与 native 内存。验证时用同一设备、同一段脚本，比较 GC 次数、P95 帧时长与 CPU 时间，而不是只看内存曲线。若堆在稳定区间但 GC 频繁，说明问题在分配速率；若堆呈阶梯上升，转去查泄漏。两种结论对应完全不同的修复路径，先分清再动手。回归至少覆盖列表快速滑动、页面往返与低端机三个场景，因为抖动是否出现，往往取决于滚动速度与设备性能，而不是功能是否正确。把 GC 次数与帧时长画在同一张图上，能直观看到两者是否同步恶化。",
      },
    ],
    interview: [
      {
        q: "如何在线上或本地确认一次卡顿是内存抖动引起的？",
        a: "先看 GC 日志：如果 young GC 频率随交互明显上升、每次暂停几毫秒，且堆大小稳定，就符合抖动特征。再用 allocation profiling 跑同一段交互，按调用栈聚合分配量与分配次数，找到与滚动或绘制绑定的热点。最后做对照实验：去掉热点分配后，GC 次数与 P95 帧时长应同时下降。只看内存曲线无法区分抖动与泄漏，必须结合 GC 频率与基线趋势。",
        level: "高频",
      },
      {
        q: "onDraw 与 onBindViewHolder 的优化清单有哪些？",
        a: "onDraw 里复用 Paint、Rect、Path 与 Shader，避免字符串拼接和自动装箱，不在绘制中解析资源或读配置；把与尺寸无关的计算移到 onSizeChanged。onBindViewHolder 里缓存 Formatter 与 StringBuilder，复用 listener 或使用带 position 的共享 listener，用 payload 做局部刷新，图片加载交给专有线程与缓存。两处的共同原则是：一帧内不产生新的临时对象。",
        level: "高频",
      },
      {
        q: "什么情况下应该使用对象池？",
        a: "对象构造昂贵、生命周期短、复用频率高，且对象状态可以被完全重置时，池才有意义，例如编解码缓冲区、复杂 Path 或大数组。使用时要定义 acquire 与 release 契约，release 时清空字段，避免并发复用同一实例。对于普通小对象，池的查找与同步开销可能比分配更高，GC 反而更擅长处理短命对象。",
        level: "进阶",
      },
      {
        q: "allocation profiling 的采样方式会带来哪些偏差？",
        a: "采样按分配字节数或次数抽样，短命小对象可能被漏掉，长生命周期对象会被重复计入；采样本身有开销，会改变时序，让原本就紧张的帧更容易超时。因此它适合找相对热点，不适合精确计量。定位时结合 GC 日志的总分配量与暂停次数做交叉验证，重要结论再用关闭采样的短程 trace 复核。",
        level: "进阶",
      },
      {
        q: "ART 的 young GC 为什么会暂停主线程？",
        a: "默认的 Concurrent Copying 收集器在年轻代回收时需要停止应用线程，完成根扫描与对象复制，再恢复运行；并发阶段主要处理老年代标记与压缩。暂停时间与存活对象数量、根集合大小相关，分配越快，年轻代填满得越快，暂停就越频繁。大对象直接进入 large object space，不参与年轻代复制，但仍会触发回收与堆调整。",
        level: "系统",
      },
      {
        q: "大对象与大数组的分配有什么特殊之处？",
        a: "超过阈值的大对象通常直接分配到 large object space，避免在年轻代之间反复复制；这减少了复制成本，但回收粒度更粗，频繁创建大数组仍会造成明显的堆抖动。Bitmap 的像素在 Android 8 之后计入 native 内存，Java 堆只保留元数据，因此大图问题常常表现为 native 增长而不是 Java 堆增长。分析时要同时看两份账本。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "内存抖动最典型的表现是？",
        options: [
          "堆基线持续抬升并最终 OOM",
          "堆大小稳定但 GC 频繁，伴随掉帧与发热",
          "应用启动时直接崩溃",
          "Java 堆持续下降，native 堆上涨",
        ],
        answer: 1,
        explanation: "抖动是分配速率过高导致的频繁回收，堆容量未必增长；泄漏才表现为基线单调抬升。",
      },
      {
        q: "在 onDraw 中每次创建 Paint 对象，最直接的后果是？",
        options: [
          "Paint 会被系统自动缓存，没有影响",
          "增加每帧分配，提升 GC 频率并可能造成掉帧",
          "导致 Canvas 立即失效",
          "触发 StrictMode 的网络检测",
        ],
        answer: 1,
        explanation: "onDraw 每帧执行，临时对象会把分配绑到帧预算上；Paint 应作为成员复用。",
      },
      {
        q: "读 GC 日志时，判断抖动还是泄漏最先看什么？",
        options: [
          "只看堆的最大值",
          "回收原因、暂停频率与释放字节，以及堆基线是否持续上升",
          "只看 CPU 占用率",
          "只看应用是否为 debuggable",
        ],
        answer: 1,
        explanation: "频繁回收且释放量正常多为抖动；释放很少且基线抬升则更像泄漏。",
      },
    ],
  },
  {
    id: "native-heap",
    domainId: "android-app",
    module: "质量与体验",
    title: "Native 堆、JNI 引用与跨语言内存",
    subtitle: "Java 堆的账本之外，还有一份由 malloc 与 mmap 记账的内存。",
    minutes: 40,
    difficulty: 3,
    tags: ["Native 内存", "JNI", "heapprofd", "DirectByteBuffer"],
    keyPoints: [
      "进程内存由 Java 堆、native 堆、code、stack、graphics 与文件映射共同组成",
      "JNI 局部引用随方法返回释放，全局引用必须手动删除，否则对象无法回收",
      "Bitmap 像素与 DirectByteBuffer 的内存在 native 侧分配，Java 对象只是壳",
      "NativeAllocationRegistry 把 native 指针的生命周期挂到 Java 对象上",
      "排查 native 泄漏靠 heapprofd 或 malloc_debug 的调用栈，而不是 Java 堆转储",
    ],
    sections: [
      {
        type: "h",
        text: "两份账本：Java 堆与 native 堆",
      },
      {
        type: "p",
        text: "dumpsys meminfo 把进程内存拆成多行：Java Heap、Native Heap、Code、Stack、Graphics、Private Other 与 System。Java 对象在 ART 堆，native 分配走 libc 的 malloc 与 mmap，Bitmap 像素从 Android 8 起也记在 native 侧。RSS 包含共享库与文件页，同一份代码在两个进程里会被重复计入；PSS 按比例分摊共享页，更适合比较版本。native 泄漏不会触发 Java OOM，它先推高 PSS，最终让进程被 LMK 杀掉，或者让 malloc 返回空指针导致 abort。排查内存问题前，先确认涨的是哪一本账。比较两个版本时，固定使用同一采集命令与同一使用时长，记录分项而不是只看 Total；如果只有 Graphics 涨，先查图片与 Surface，如果只有 Native 涨，再查 malloc 与 JNI。把账本拆开，排查范围会小很多。内存指标本身会波动，短时间内的尖峰未必代表泄漏。如果增长只在特定页面出现，先把该页面的 native 分配路径单独打点，再决定是否值得上 heapprofd 长跑。",
      },
      {
        type: "p",
        text: "JNI 引用分三层。局部引用在 native 方法调用期间有效，方法返回后由虚拟机统一释放，但在循环里不断创建而不 DeleteLocalRef，会撑爆局部引用表，抛出 local reference table overflow；全局引用跨调用存活，必须显式 DeleteGlobalRef，否则它引用的 Java 对象永远不可回收；弱全局引用不阻止回收，使用前要用 IsSameObject 判空。GetStringUTFChars 这类调用还要配对 ReleaseStringUTFChars，否则泄漏的是 native 缓冲区。引用问题在 Java 堆转储里往往只表现为若干对象被 native 根持有，看不出是谁创建的。排查引用问题时，可以在 native 侧对关键路径加引用计数日志，或在测试包里定期打印引用表大小；如果引用表随操作次数单调增长，基本可以确认只增不删。修复后要跑长稳，因为引用泄漏的复现周期往往比一次点击长得多。局部引用表溢出通常会直接崩溃，反而比缓慢泄漏更容易发现。",
      },
      {
        type: "h",
        text: "谁在 native 侧分配",
      },
      {
        type: "table",
        headers: ["来源", "分配方式", "释放责任", "观测位置"],
        rows: [
          ["Bitmap 像素", "native 分配，Android 8 起", "GC 回收 Java 壳时释放", "Graphics 与 Native Heap"],
          ["DirectByteBuffer", "allocateDirect", "Cleaner 在对象不可达后释放", "Native Heap"],
          ["JNI 全局引用", "NewGlobalRef", "手动 DeleteGlobalRef", "引用表与 Java 堆"],
          ["native 对象", "malloc 或 new", "手动 free 或 delete", "heapprofd 调用栈"],
          ["文件映射", "mmap", "munmap 并关闭 fd", "PSS 映射区"],
        ],
      },
      {
        type: "p",
        text: "Bitmap 的像素在 Android 8 之后放在 native heap，Java 堆只保留元数据，这解释了为什么大图页面 Java 堆很平稳、PSS 却在涨。DirectByteBuffer 的释放依赖 Cleaner，而 Cleaner 要等对象不可达并且 GC 发生；如果 Java 堆压力不足，GC 可能很久不触发，direct buffer 就会在 native 侧堆积。NativeAllocationRegistry 把 native 指针的生命周期挂到 Java 对象上，对象不可达后由 Cleaner 调用注册的释放函数，适合把 C++ 对象绑定到 Java 生命周期，但它同样不保证释放时机。把释放寄托在 GC 上，就必须接受延迟与峰值。因此对峰值敏感的场景，应该提供显式释放接口，并在页面销毁或业务结束时立即调用，而不是等 GC 兜底。把资源生命周期与页面生命周期对齐，比调 GC 参数更可靠。对共享的 native 资源，还要确认引用计数，避免一个页面释放后另一个页面仍在使用。",
      },
      {
        type: "code",
        title: "用命令行抓 native 堆的账本（可调试构建）",
        language: "shell",
        code: "adb shell dumpsys meminfo com.hanlin.shop | sed -n '/Native Heap/,+6p'\nadb shell am dumpheap -n com.hanlin.shop /data/local/tmp/native.hprof\nadb pull /data/local/tmp/native.hprof",
      },
      {
        type: "h",
        text: "定位 native 泄漏",
      },
      {
        type: "p",
        text: "Perfetto 的 heapprofd 以采样方式记录 native 分配的调用栈，需要 profileable 或 debuggable 构建；它能看到 malloc 的调用点与累计字节，适合回答是谁在涨。libc 的 malloc_debug 可以记录每一次分配，开销更大，适合短程复现。Java 堆转储看不到 native 指针本身，只能看到持有 direct buffer 或 native handle 的 Java 对象；HPROF 里的 native size 也只是估算。两条工具链要结合：先用 meminfo 确认 native 增长，再用 heapprofd 找调用栈，最后回到代码核对释放路径。采样频率与时长要匹配问题：缓慢泄漏跑十分钟以上，短程尖峰只需要几十秒。抓取时尽量复现同一操作序列，否则调用栈聚合会被无关路径稀释。看到 top 调用栈后，还要确认它对应的是分配点而不是释放点，避免把正常缓存当成泄漏。对多线程分配，按线程拆分视图往往能直接定位到责任线程。",
      },
      {
        type: "p",
        text: "典型泄漏有几种固定形态：JNI 全局引用缓存在 map 里只增不删；native 对象只在 finalize 里释放，而 finalize 早已不保证及时执行；线程 attach 到 JVM 后不 detach，连带 JNIEnv 与 TLS 一起泄漏；callback 注册到系统服务后没有反注册；Surface、EGLContext 与 MediaCodec 忘记 release。还有一类是容量问题而非泄漏，例如图片缓存没有上限、日志缓冲区无限增长。区分方法是看增长是否与操作次数线性相关，以及停止操作后是否回落。容量问题可以通过上限与淘汰策略解决，泄漏则必须切断引用。两者都会让 PSS 上涨，但容量问题在压力解除后可能回落，泄漏不会。给缓存设置字节上限而不是条目上限，能避免单条大对象把预算吃光。日志与埋点缓冲同样要有上限，否则它们会成为最隐蔽的泄漏源。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "System.gc 不是释放开关",
        text: "GC 只保证 Java 对象被回收，Cleaner 与 finalize 的执行时机由运行时决定。主动触发既不可靠，也会让主线程与 GC 线程争抢 CPU。",
      },
      {
        type: "p",
        text: "验证 native 修复要用长稳场景：相机预览、地图渲染、视频解码各跑三十分钟，每五分钟记录一次 Native Heap 与 PSS，观察斜率而不是单点。回归阈值可以设为同场景下增长不超过基线百分之十，并同时确认没有新的崩溃与耗时回退。若 native 增长伴随 fd 数量上涨，优先查文件与 socket 未关闭；若只在特定机型出现，查厂商 allocator 与图形驱动的差异。修复后仍要保留监控，native 泄漏的复现周期通常以小时计。监控上建议记录 Native Heap 的日增长与 fd 数量，两者同时上涨时优先查资源未关闭；只涨 native 而 fd 稳定，更像 malloc 或 Bitmap。把长稳测试纳入发版流程，比事后追查便宜得多。把机型、系统版本与使用时长一起记录，才能判断增长是线性泄漏还是版本差异。",
      },
    ],
    interview: [
      {
        q: "Java 堆很平稳但 PSS 持续上涨，应该怎么查？",
        a: "先看 dumpsys meminfo 的分项，确认涨的是 Native Heap、Graphics 还是 Code；再用同一场景做前后对比，看增长斜率是否与操作次数相关。确认 native 增长后，用 heapprofd 采样调用栈，找到累计字节最大的分配点；同时排查 direct buffer、Bitmap、JNI 全局引用与未释放的 Surface。Java 堆转储只能辅助看谁持有 native handle，不能直接给出 native 调用栈。",
        level: "高频",
      },
      {
        q: "JNI 的局部引用与全局引用分别什么时候释放？",
        a: "局部引用在 native 方法返回时由虚拟机统一释放，也可以在循环中主动 DeleteLocalRef 控制峰值；全局引用必须显式 DeleteGlobalRef，否则它引用的对象一直可达。弱全局引用不阻止回收，但使用前要判空。局部引用表容量有限，在遍历大数组时逐条创建而不释放，会直接触发 local reference table overflow。",
        level: "高频",
      },
      {
        q: "NativeAllocationRegistry 解决什么问题，边界在哪里？",
        a: "它把一块 native 内存的释放函数注册到 Java 对象上，对象不可达后由 Cleaner 调用释放函数，避免必须手写 finalize。边界是释放时机不确定：只要 GC 没发生，native 内存就不会归还；在 native 内存吃紧而 Java 堆宽松时，可能先于 GC 触发问题。对峰值敏感的场景仍应提供显式 close，并让调用方及时释放。",
        level: "进阶",
      },
      {
        q: "DirectByteBuffer 什么时候真正释放？",
        a: "它的 Cleaner 在 buffer 对象不可达并且 GC 执行后才会释放 native 内存。Java 堆压力不足时 GC 可能延迟，导致 native 侧堆积；显式调用 cleaner 属于未公开 API，不应依赖。更稳的做法是控制 direct buffer 的数量与大小，用池化复用少量大 buffer，并在页面退出时主动断开引用。",
        level: "进阶",
      },
      {
        q: "dumpsys meminfo 里哪些字段最能说明问题？",
        a: "Java Heap 看对象总量，Native Heap 看 malloc 与 Bitmap 像素，Graphics 看图形缓冲区，Code 看 dex 与 so 的映射，Stack 看线程栈。PSS Total 适合比较版本，RSS 容易受共享库影响。排查泄漏时看分项的增长斜率，排查峰值时看 Graphics 与 Native 的瞬时值。单看 Total 无法判断该往哪条路径查。",
        level: "系统",
      },
      {
        q: "heapprofd 与 malloc_debug 各适合什么场景？",
        a: "heapprofd 是采样分析器，开销较低，能长时间跑并给出调用栈聚合，适合定位持续增长的来源；malloc_debug 记录每一次分配与释放，开销大但信息完整，适合短程复现与验证某条路径是否配对释放。两者都需要可分析构建，线上包通常拿不到，所以发布前要在 profileable 包上做长稳测试。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "Android 8 起 Bitmap 的像素内存主要记在哪本账上？",
        options: [
          "Java 堆，随 Bitmap 对象一起回收",
          "native 堆，Java 对象只保留元数据",
          "code 区，随 so 加载",
          "栈内存，随线程释放",
        ],
        answer: 1,
        explanation: "Android 8 起像素分配在 native 侧，因此大图页面常表现为 Native Heap 与 Graphics 增长，而 Java 堆平稳。",
      },
      {
        q: "JNI 全局引用忘记 DeleteGlobalRef，最直接的后果是？",
        options: [
          "局部引用表立刻溢出",
          "被引用的 Java 对象无法回收，形成泄漏",
          "native 线程自动 detach",
          "虚拟机在下次 GC 时自动清理全局引用",
        ],
        answer: 1,
        explanation: "全局引用是 GC 根，必须手动删除；局部引用才会在方法返回时自动释放。",
      },
      {
        q: "heapprofd 最适合回答哪类问题？",
        options: [
          "哪个 Java 对象持有最多的引用",
          "哪条 native 调用栈累计分配了最多字节",
          "某个 Activity 为什么被销毁",
          "某帧的 vsync 时间戳",
        ],
        answer: 1,
        explanation: "heapprofd 采样 native 分配并聚合调用栈；Java 对象引用链要看堆转储。",
      },
    ],
  },
  {
    id: "android-frame-jank",
    domainId: "android-app",
    module: "质量与体验",
    title: "帧生命周期、Choreographer 与掉帧归因",
    subtitle: "掉帧不是一个数字，而是生产端、渲染端与合成端三段预算的失败。",
    minutes: 41,
    difficulty: 3,
    tags: ["掉帧", "Choreographer", "RenderThread", "JankStats", "Perfetto"],
    keyPoints: [
      "一帧从 vsync 到上屏经过主线程 doFrame、RenderThread 绘制与 SurfaceFlinger 合成",
      "Choreographer 按 vsync 节奏回调，doFrame 超时会让下一帧错过提交窗口",
      "RenderThread 的 shader 编译与纹理上传可能成为主线程看不见的瓶颈",
      "FrameMetrics 与 JankStats 给出帧时长，Perfetto 的帧时间线定位到具体阶段",
      "修复优先减少主线程工作与过度绘制，再考虑线程拆分与渲染管线调整",
    ],
    sections: [
      {
        type: "h",
        text: "一帧的三段预算",
      },
      {
        type: "p",
        text: "HWUI 的渲染管线分三段。主线程处理输入、动画、measure、layout，并把绘制命令记录成 DisplayList；sync 阶段把 DisplayList 交给 RenderThread；RenderThread 处理属性动画、上传纹理、向 GPU 提交绘制命令；SurfaceFlinger 在下一个 vsync 把各层合成上屏。任何一段超过预算，这一帧就错过提交窗口，表现为掉帧或卡顿。60Hz 的预算是 16.6ms，120Hz 只有 8.3ms，可变刷新率下预算还会随当前刷新率变化。讨论掉帧时必须先说明屏幕处于哪种刷新率，否则毫秒数没有可比性。同一段代码在 60Hz 与 120Hz 下的帧预算差一倍，优化优先级也会变：60Hz 下勉强及格的布局，在 120Hz 下会稳定掉帧。测之前先确认屏幕当前刷新率与系统是否开启自适应，再谈毫秒。预算不是固定值，系统负载高时可用时间还会被压缩。",
      },
      {
        type: "p",
        text: "Choreographer 按 vsync 节奏回调，doFrame 依次执行输入、动画与遍历三个阶段。postFrameCallback 的语义是下一个 vsync 尝试执行，而不是下一帧一定执行；如果 doFrame 本身耗时 20ms，下一个 vsync 已经过去，应用只能等再下一个，形成掉一帧。主线程的耗时会被完整计入帧预算，因此布局层级、绑定逻辑、同步 IO 与锁等待都会直接反映在帧时长上。把工作挪到子线程只能减少主线程占用，最终仍要回到 vsync 前完成渲染。这也是为什么单纯把耗时逻辑放到协程里，不能保证帧率提升：如果 RenderThread 与 GPU 的工作没有减少，截止时间仍然会错过。拆线程只解决主线程占用，不解决整条流水线的总时长。对输入延迟敏感的页面，输入回调里只做状态更新，复杂手势识别放到遍历之后或后台线程。",
      },
      {
        type: "h",
        text: "主线程之外：RenderThread 与 GPU",
      },
      {
        type: "table",
        headers: ["症状", "可能阶段", "证据"],
        rows: [
          ["主线程 doFrame 超时", "布局、绑定、同步 IO", "Perfetto 主线程 slice"],
          ["RenderThread 耗时长", "shader 编译、纹理上传", "RenderThread slice 与 GPU 频率"],
          ["GPU 时间长", "过度绘制、复杂特效", "GPU 计数器与过度绘制调试"],
          ["合成排队", "图层过多、SurfaceFlinger 繁忙", "SurfaceFlinger 时间线"],
          ["周期性卡顿", "GC、后台任务、温度", "GC 日志与调度 trace"],
        ],
      },
      {
        type: "p",
        text: "RenderThread 有一批隐藏成本：第一次绘制时的 shader 编译、Bitmap 上传纹理、矢量图解析、saveLayer 触发的离屏渲染。这些操作在主线程看不到，却会让 GPU 提交延后，所以主线程空闲也可能掉帧。用 dumpsys gfxinfo 的 framestats 可以看到每帧的 IntendedVsync、HandleInputStart、PerformTraversalsStart、DrawStart、SyncStart、IssueDrawCommandsStart 等时间点，从而判断时间花在遍历、同步还是提交。JankStats 则在运行时上报 jank 帧与界面状态，适合线上观察。framestats 的列很多，先看 DrawStart 到 SyncStart 的间隔判断主线程记录耗时，再看 SyncStart 到 IssueDrawCommandsStart 判断 RenderThread 排队。JankStats 的 states 可以绑定页面状态，例如是否在滚动，便于把卡顿归因到具体交互。采样本身有开销，线上应降频开启。",
      },
      {
        type: "code",
        title: "用 JankStats 在运行时记录卡顿帧",
        language: "kotlin",
        code: "class MainActivity : AppCompatActivity() {\n    private lateinit var jankStats: JankStats\n\n    override fun onCreate(savedInstanceState: Bundle?) {\n        super.onCreate(savedInstanceState)\n        jankStats = JankStats.createAndTrack(window) { frameData ->\n            if (frameData.isJank) {\n                val durationMs = frameData.frameDurationUiNanos / 1_000_000\n                Log.w(\"Jank\", \"dropped frame: \" + durationMs + \" ms\")\n            }\n        }\n    }\n\n    override fun onResume() {\n        super.onResume()\n        jankStats.isTrackingEnabled = true\n    }\n\n    override fun onPause() {\n        jankStats.isTrackingEnabled = false\n        super.onPause()\n    }\n}",
      },
      {
        type: "h",
        text: "归因与验证",
      },
      {
        type: "p",
        text: "归因顺序是先确认口径，再定位阶段。先用 gfxinfo 或 FrameMetrics 确认确实存在 jank，而不是统计口径差异；再抓十秒 Perfetto，看主线程与 RenderThread 的 slice 是否顶到 vsync；最后对照代码。Frame Timeline 会给出每帧的 expected 与 actual，并标注 App Deadline Missed 或 SurfaceFlinger Deadline Missed，能直接区分是应用没画完还是合成端没跟上。不要只盯平均帧率，卡顿是尾部事件，要看 P95、P99 与连续掉帧的段长。连续掉帧比孤立掉帧更伤体验：一次 100ms 的卡顿会让动画明显顿住，而均匀分布的轻微超时用户几乎察觉不到。因此指标里要同时看 jank 比例与最长连续 jank 段，后者更接近主观感受。对滚动场景，还要区分快速滑动与缓慢拖拽，两者触发的路径不同。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "挪到子线程不等于不卡",
        text: "把计算放到后台线程只减少主线程占用，GPU 与合成端仍有硬截止时间。只要这一帧没在 vsync 前完成提交，下一帧就会顶掉它。拆线程能降低主线程占用，但不会增加 vsync 的宽容度。",
      },
      {
        type: "p",
        text: "优化手段按代价排序：先压平布局层级、去掉重复的 requestLayout 与无效重绘；再清理 onDraw 中的分配与 saveLayer、透明度叠加；静态复杂内容可以用硬件层缓存，但要控制显存；shader 可以预编译或预热，纹理按需压缩与降采样。列表滚动卡顿优先看 onBindViewHolder 与图片解码线程，Compose 页面看重组范围与不稳定参数。不要用降低动画质量来掩盖布局问题，那只是把成本转移给观感。如果布局本身很复杂，先做层级裁剪与复用，再谈渲染优化；如果只有某个特效卡，优先降采样与缓存，而不是全局调低渲染分辨率。每项优化都要有 trace 证据，避免凭感觉改渲染参数。硬件层会占用显存，列表项上滥用反而会引发新的内存压力。对列表项，优先用轻量阴影与裁剪，避免整项离屏；优化前后保留同一段 trace，才能确认瓶颈真的从 RenderThread 移走。",
      },
      {
        type: "p",
        text: "验证要控制变量：同一设备、同一刷新率、同一段手势脚本，改动前后各跑五次取中位数，比较 jank 帧占比、P99 帧时长与 GPU 时间。若只有首屏卡，回到启动与首帧链路；若滑动才卡，查绑定、图片与过度绘制；若周期性卡，查 GC 与后台任务；若只有特定页面卡，先用 Perfetto 对比该页面的图层数量与 RenderThread 耗时。把结论写进监控看板，才能防止下一次改动把问题带回来。回归脚本要覆盖快速滑动、页面切换与低端机，单次冷启动的帧率不能代表滚动体验。把 jank 指标接入版本看板，设置相对阈值，才能在上线前发现退化。对偶发卡顿，延长采集时间比增加采样频率更有效。若资源允许，可以用一台持续集成设备每天跑一轮基准，记录 jank 段长度的趋势。",
      },
    ],
    interview: [
      {
        q: "线上反馈滑动掉帧，你的排查步骤是什么？",
        a: "先确认设备与刷新率，排除省电模式和低电量降频；再用 gfxinfo 或 JankStats 确认 jank 比例与发生位置。接着抓 Perfetto，按帧看主线程、RenderThread 与 SurfaceFlinger 的耗时，判断是 App Deadline Missed 还是合成端问题。定位到阶段后回到代码：主线程查布局与绑定，RenderThread 查 shader 与纹理，GPU 查过度绘制。最后用同一段脚本复测分布。",
        level: "高频",
      },
      {
        q: "为什么主线程看起来不忙，画面仍然卡？",
        a: "因为一帧不只由主线程完成。RenderThread 可能在编译 shader、上传纹理或执行 saveLayer 的离屏渲染，GPU 可能被过度绘制拖慢，SurfaceFlinger 也可能因为图层过多排队。主线程只负责记录绘制命令，提交与合成在别的线程和进程。看 trace 时要同时看这三段的时间线，而不是只盯 doFrame。",
        level: "高频",
      },
      {
        q: "FrameMetrics 与 JankStats 分别适合什么场景？",
        a: "FrameMetrics 提供单帧各阶段的纳秒时间戳，适合本地深挖某一帧的时间构成；JankStats 提供运行时的 jank 判定与界面状态，适合线上或长稳测试中统计卡顿比例，并能关联页面状态。前者精度高但采样需要主动开启，后者开销低但只有聚合判断。两者都需要结合 trace 才能定位到代码。",
        level: "进阶",
      },
      {
        q: "过度绘制与 saveLayer 的成本来自哪里？",
        a: "过度绘制让同一像素被多次写入，增加 GPU 的填充率压力，在低端机上尤其明显；saveLayer 会分配离屏缓冲区，把绘制拆成额外的 render pass，还要在最后合成回来，显存与带宽都会增加。半透明叠加、圆角裁剪与复杂阴影常触发 saveLayer。优化方式是减少不必要的背景、用裁剪代替离屏、把静态效果烘焙进纹理。",
        level: "进阶",
      },
      {
        q: "Choreographer、vsync 与 RenderThread 是如何协作的？",
        a: "SurfaceFlinger 在每个 vsync 唤醒应用，Choreographer 收到信号后调度 doFrame，主线程完成输入、动画与遍历并同步给 RenderThread；RenderThread 执行绘制命令并提交给 GPU；SurfaceFlinger 在下一个 vsync 合成。应用这一帧必须在截止时间前完成提交，否则合成端只能使用上一帧。这个流水线决定了主线程、RenderThread 与 GPU 任何一段超时都会表现为掉帧。",
        level: "系统",
      },
      {
        q: "可变刷新率对帧预算有什么影响？",
        a: "高刷新率把每帧预算压得更短，120Hz 只有 8.3ms，原本在 60Hz 下勉强及格的帧会直接超时；可变刷新率还会让预算随场景变化，同一段代码在 60Hz 与 120Hz 下的表现不同。系统可能根据内容降频，但应用不能假设总有更长的预算。验证时要在目标刷新率下测，并关注刷新率切换瞬间是否出现卡顿。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "主线程 doFrame 超过一帧预算后，最可能发生什么？",
        options: [
          "系统自动提高 CPU 频率，帧准时上屏",
          "这一帧错过 vsync 提交，只能等下一个 vsync，表现为掉帧",
          "RenderThread 会接管主线程的布局工作",
          "SurfaceFlinger 会延长 vsync 周期等待应用",
        ],
        answer: 1,
        explanation: "vsync 是硬截止时间，应用没提交就只能等下一次机会，合成端继续显示旧帧。",
      },
      {
        q: "主线程空闲但 RenderThread 耗时很长，可能的原因是？",
        options: [
          "布局层级过深",
          "shader 编译或纹理上传",
          "SharedPreferences 同步写盘",
          "广播接收器执行超时",
        ],
        answer: 1,
        explanation: "shader 编译与纹理上传发生在 RenderThread，主线程看不到；布局与写盘则属于主线程问题。",
      },
      {
        q: "Perfetto 的 Frame Timeline 主要帮助判断什么？",
        options: [
          "应用的内存分配速率",
          "每一帧是应用侧还是合成侧错过截止时间",
          "ANR 的超时类型",
          "baseline profile 的覆盖率",
        ],
        answer: 1,
        explanation: "Frame Timeline 标注 App Deadline Missed 与 SurfaceFlinger Deadline Missed，能快速区分责任端。",
      },
    ],
  },
  {
    id: "anr-trace",
    domainId: "android-app",
    module: "质量与体验",
    title: "ANR 类型、traces 与主线程栈读法",
    subtitle: "ANR 是系统等不到响应，不是应用抛出的异常。",
    minutes: 39,
    difficulty: 3,
    tags: ["ANR", "traces", "主线程", "StrictMode"],
    keyPoints: [
      "输入、服务、广播与 ContentProvider 各有独立的超时阈值与判定方",
      "ANR 发生时系统抓取全进程线程栈，主线程栈是定位阻塞的第一现场",
      "nativePollOnce 表示主线程空闲，不能直接当作阻塞证据",
      "锁竞争、Binder 调用与磁盘 IO 是主线程阻塞的三大来源",
      "治理靠监控 ANR 率与退出原因，再用 StrictMode 与 trace 复现",
    ],
    sections: [
      {
        type: "h",
        text: "ANR 的四种触发面",
      },
      {
        type: "p",
        text: "ANR 是系统等不到应用响应时做出的判定，不是应用主动抛出的异常。输入事件由 InputDispatcher 计时，前台窗口五秒内没有处理完就触发输入 ANR；前台服务二十秒、后台服务两百秒；前台广播十秒、后台广播六十秒；ContentProvider 发布十秒。判定发生在 system_server，应用进程只是被采集现场。应用在前台时用户会看到无响应对话框，在后台时通常只记录日志与 dropbox，不弹框。这也是为什么后台 ANR 容易被忽略，却在应用退出统计里大量出现。不同组件的判定方也不同：输入看 InputDispatcher，服务与广播看 ActiveServices 与 BroadcastQueue，Provider 看 AMS 的发布流程。排查前先确认类型，才能知道该看哪一段时间线与哪个组件的状态。同一进程可能同时命中多种类型，报告里要按主因归类。同一份文件里往往同时存在应用栈与系统栈，先看 reason 行给出的组件，再看对应的线程。",
      },
      {
        type: "p",
        text: "触发之后，AMS 会向应用进程发送信号，要求挂起并转储线程栈，同时收集 CPU 使用、锁信息与各线程状态，写入 /data/anr 下的文件，并投递到 dropbox 的 data_app_anr 标签。应用不会立刻被杀，用户可以等待或关闭；系统也可能在多次无响应后清理进程。排查时要区分是应用主线程真的卡住，还是系统侧繁忙导致派发延迟。前者看应用栈，后者看 system_server 与 SurfaceFlinger 的负载。还有一种情况是应用在 ANR 采集时已经恢复，trace 里看不到阻塞，只剩空闲栈；这时要结合 CPU 使用、连续多次采样与用户操作路径判断，不能因为栈是空的就结案。系统侧的输入队列积压也会让应用看起来无响应。",
      },
      {
        type: "h",
        text: "traces 与主线程栈",
      },
      {
        type: "table",
        headers: ["类型", "超时", "判定方", "常见原因"],
        rows: [
          ["输入事件", "5 秒", "InputDispatcher", "主线程阻塞、锁竞争"],
          ["前台服务", "20 秒", "ActiveServices", "onCreate 同步耗时"],
          ["后台服务", "200 秒", "ActiveServices", "后台任务未及时结束"],
          ["前台广播", "10 秒", "BroadcastQueue", "onReceive 做重活"],
          ["后台广播", "60 秒", "BroadcastQueue", "批量任务串行执行"],
          ["ContentProvider", "10 秒", "AMS", "publish 时初始化过重"],
        ],
      },
      {
        type: "p",
        text: "trace 文件开头是进程号、命令与时间，随后是 DALVIK THREADS 段，每个线程给出名字、优先级、tid、状态与调用栈，末尾附持有与等待的锁。主线程栈要结合状态读：nativePollOnce 表示消息队列空闲，主线程正在等下一个消息，这时 ANR 可能来自输入派发延迟或采样时机；Waiting to lock 表示等锁，要找到持锁线程；Binder: transaction 表示正在等系统服务返回；monitor contention 则说明 Java 监视器竞争。单个栈是快照，最好对比连续多次 ANR 的同一位置。读栈时先看线程状态再看调用栈：Runnable 可能正在跑长任务，Blocked 在等监视器，Waiting 在等条件或 Binder 返回。状态与栈结合，才能判断是 CPU 忙、锁等待还是 IO 阻塞。trace 末尾的锁表能还原谁持有、谁等待。如果主线程栈每次都在同一行，基本可以锁定热点。",
      },
      {
        type: "code",
        title: "取最近一次 ANR 与 dropbox 记录",
        language: "shell",
        code: "adb shell dumpsys activity lastanr\nadb shell dumpsys dropbox --print data_app_anr > anr.txt\nadb shell dumpsys activity exit-info com.hanlin.shop | head -40\nadb bugreport bugreport.zip",
      },
      {
        type: "h",
        text: "定位与治理",
      },
      {
        type: "p",
        text: "读 ANR 报告的顺序是：先看 reason 行确认类型与超时组件，再看主线程栈与 CPU 使用率，然后看持锁关系与其他线程是否在跑长任务。主线程在 nativePollOnce 而 CPU 不高，可能是系统侧派发慢或 trace 采样时应用已经恢复；主线程在 Binder 调用，要查对端服务是否卡住；主线程在等待锁，要顺着 held by 找到持锁线程。后台 ANR 没有对话框，但 dropbox 里仍有记录，监控要覆盖这一部分。还要注意 trace 的时间戳与进程启动时间：如果 ANR 发生在进程刚启动时，栈里可能混有大量类加载与初始化帧，不能按稳态代码去解读。把 trace 与当时的前台页面、网络状态对齐，结论会更可靠。多进程应用要确认抓的是出问题的进程。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "StrictMode 是探测器，不是修复",
        text: "StrictMode 能在主线程读写磁盘或网络时打日志、上报堆栈，但它不会阻止 ANR，也不应该在生产环境开启 penaltyDeath。它的价值是提前暴露违规调用，修复仍要回到线程与 IO 设计。",
      },
      {
        type: "p",
        text: "常见根因集中在几处：SharedPreferences 的 commit 同步写盘、主线程解析大 JSON、数据库查询没有索引、跨线程锁顺序不一致、频繁调用慢的 Binder 服务、广播接收器里做网络请求、以及 WebView 初始化。治理方式是把这些工作移到后台线程，用 apply 替代 commit，给数据库加索引与分页，缩小锁粒度，广播里只做入队。对无法避免的启动期初始化，用异步与超时兜底，避免无限等待。对第三方 SDK 的初始化，可以用 IdleHandler 或后台线程延后，不要在主线程同步等待回调；对必须同步的 Binder 调用，设置超时并准备降级路径。锁的设计上，避免在持锁期间做 IO 或调用外部服务。广播接收器只做入队，真正的处理交给 WorkManager 或前台服务。",
      },
      {
        type: "p",
        text: "监控上要同时看 ANR 率、ANR 类型分布与退出原因。Android 11 起可以从 ApplicationExitInfo 读到 REASON_ANR，配合 Play 的 vitals 能看到版本级趋势；自建监控可以在 ANR 发生时上报最近的关键路径埋点，但不要在主线程做重活。复现时用 StrictMode 加严检测，配合低端机与弱网环境跑长稳脚本。修复后验证 ANR 率与 P99 启动、滑动指标一起看，避免把阻塞挪到别处又引发新的卡顿。ANR 治理的终点不是把某一条栈改掉，而是让主线程在任何一个五秒窗口内都有响应；这要求对初始化、IO、锁与 IPC 建立长期的约束与检查。把约束写进代码评审清单，比事后看 trace 更有效。当 ANR 率下降但崩溃率上升时，要检查是否用超时掩盖了真实阻塞。",
      },
    ],
    interview: [
      {
        q: "拿到一份 ANR trace，你的阅读顺序是什么？",
        a: "先看 reason 与超时组件，确认是输入、服务、广播还是 Provider；再看主线程状态与调用栈，判断是等锁、等 Binder、做 IO 还是空闲；然后看 CPU 使用率与持锁线程，顺着 held by 找到真正的阻塞点；最后对比其他线程与多次 trace，排除采样时机造成的误判。只有把组件、栈与系统负载三件事对上，结论才可靠。",
        level: "高频",
      },
      {
        q: "主线程栈显示 nativePollOnce，说明什么？",
        a: "说明主线程在消息队列上等待下一个消息，属于空闲状态，不是阻塞在业务代码里。此时 ANR 可能来自输入派发延迟、系统侧繁忙、trace 采样时应用已经恢复，或者主线程之外的因素。不能因为看到 nativePollOnce 就断定应用无辜，也不能据此认定是系统问题，要结合 reason、CPU 与多次采样判断。",
        level: "高频",
      },
      {
        q: "后台 ANR 为什么没有弹窗，怎么发现？",
        a: "无响应对话框只对前台可见应用展示，后台进程的 ANR 通常只记录到 logcat、/data/anr 与 dropbox 的 data_app_anr。它可以被 ApplicationExitInfo 的 REASON_ANR 捕获，也会进入 Play 的 vitals。自建监控应主动读取退出原因或在关键路径埋点，否则这部分问题会长期隐身。",
        level: "进阶",
      },
      {
        q: "StrictMode 能替代 ANR 监控吗？",
        a: "不能。StrictMode 只在检测到主线程磁盘、网络等违规操作时打日志或上报，覆盖范围有限，也不包含锁竞争与 Binder 阻塞；它不会阻止 ANR，更不能替代线上的 ANR 率与栈采集。它的正确用法是在测试与灰度环境提前暴露问题，生产环境只保留轻量的日志策略。",
        level: "进阶",
      },
      {
        q: "system_server 是如何判定输入 ANR 的？",
        a: "InputDispatcher 在把输入事件派发给应用窗口时启动超时计时，若应用在五秒内没有完成该事件的处理并回报，就通知 AMS 触发 ANR。AMS 收集应用栈、CPU 与锁信息，写入 traces 并弹出对话框。判定发生在系统进程，因此应用侧的耗时、窗口焦点状态与输入队列积压都会影响结果。",
        level: "系统",
      },
      {
        q: "trace 里的 suspend all histogram 与锁信息有什么用？",
        a: "suspend all histogram 记录虚拟机挂起所有线程所花的时间，能反映 GC 或调试器导致的暂停；锁信息列出每个线程持有与等待的监视器，能还原死锁或长临界区。两者结合主线程栈，可以区分是应用代码阻塞、GC 暂停还是系统调用等待。只看主线程栈容易漏掉持锁线程，必须顺着锁关系继续追。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "输入事件 ANR 的超时阈值通常是？",
        options: ["1 秒", "5 秒", "10 秒", "20 秒"],
        answer: 1,
        explanation: "InputDispatcher 对前台输入事件通常使用 5 秒超时，服务与广播的阈值另有一套。",
      },
      {
        q: "trace 中主线程停在 nativePollOnce，最合理的解读是？",
        options: [
          "主线程正在执行耗时计算",
          "主线程空闲等待消息，需结合 reason 与其他线程判断",
          "主线程发生了死锁",
          "应用一定没有责任",
        ],
        answer: 1,
        explanation: "nativePollOnce 表示消息队列空闲，不能单独作为阻塞证据，也可能是采样时机或系统侧派发问题。",
      },
      {
        q: "后台广播的 ANR 超时通常是？",
        options: ["5 秒", "10 秒", "60 秒", "200 秒"],
        answer: 2,
        explanation: "前台广播 10 秒、后台广播 60 秒；前台服务 20 秒、后台服务 200 秒，阈值按组件与前后台区分。",
      },
    ],
  },
];

export const ANDROID_APP_PLUS2_G_CHECKS = {
  "startup-window": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "冷启动时应用进程尚未创建，用户看到的启动画面由谁绘制？",
      options: [
        "应用主线程在 onCreate 中 inflate 启动主题并绘制",
        "system_server 使用应用主题资源创建启动窗口并显示",
        "SurfaceFlinger 直接读取应用的第一帧",
        "bootanimation 进程为每个应用绘制图标",
      ],
      answer: 1,
      explanation:
        "启动窗口由系统进程创建，绘制不经过应用主线程；因此主线程阻塞时它仍会停留，直到应用首帧提交后才被替换。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Application.onCreate 中同步读取一个 20MB 文件，启动窗口会怎样？",
      options: [
        "立刻消失并露出白屏",
        "继续显示，直到应用首帧提交，用户等待时间变长",
        "系统检测到主线程阻塞后自动跳过启动窗口",
        "抛出 ANR，进程立即被杀死",
      ],
      answer: 1,
      explanation:
        "启动窗口不依赖应用主线程；阻塞只会推迟首帧，超过输入超时还可能引发 ANR，但系统不会自动跳过启动窗口。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "进程仍在，Activity 实例也未销毁，用户从最近任务回到原页面。这属于哪种启动？",
      options: ["冷启动", "温启动", "热启动", "进程恢复启动"],
      answer: 2,
      explanation:
        "进程与 Activity 都存活，只走 onRestart 到 onResume，属于热启动；Activity 需重建才是温启动。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "reportFullyDrawn 的语义是什么？",
      options: [
        "窗口首帧提交的时间",
        "应用声明内容已经可用，通常晚于首帧",
        "Activity 执行到 onResume 的时间",
        "启动窗口被移除的时间",
      ],
      answer: 1,
      explanation:
        "它标记内容可用，而不是首帧；调用点应在首屏数据绑定之后，提前调用只会让指标失真。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要缩短启动窗口的停留时间，最有效的做法是？",
      options: [
        "换一张更小的启动图标",
        "把 windowBackground 改成纯色",
        "减少首帧提交前主线程的工作",
        "关闭启动窗口的退出动画",
      ],
      answer: 2,
      explanation:
        "启动窗口只是在等待应用首帧；主题与图标只改变观感，首帧越早提交，停留越短。",
    },
    {
      chapter: 0,
      keyPoint: 5,
      kind: "integration",
      q: "团队把 setKeepOnScreenCondition 设为始终为真，同时在 Application 中同步初始化三个 SDK。用户最可能看到什么？",
      options: [
        "启动画面一直停留，首帧与可交互时间都被推迟",
        "启动画面提前消失，因为系统检测到主线程阻塞",
        "初始化自动转到后台线程，用户不受影响",
        "启动窗口被替换成 ANR 对话框，但页面仍可点击",
      ],
      answer: 0,
      explanation:
        "条件始终为真让启动窗口不退出，主线程阻塞又让首帧更晚；两者叠加会放大等待，甚至触发输入 ANR。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "am start -W 的 TotalTime 明显下降，但用户仍反馈进入首页后很久不能操作。最合理的解释是？",
      options: [
        "首帧提前了，但数据绑定与主线程空闲更晚，可交互时间没有改善",
        "TotalTime 只统计 GPU 提交，不能反映真实情况",
        "启动窗口被禁用，用户看到的是白屏",
        "reportFullyDrawn 调用太晚，系统会回滚首帧",
      ],
      answer: 0,
      explanation:
        "TotalTime 只到首帧可见；Fully Drawn 与可交互在其后，需要分别度量并看空窗期长度。",
    },
  ],
  "macrobenchmark": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Macrobenchmark 与 Microbenchmark 的核心差别是？",
      options: [
        "前者只测 native，后者只测 Java",
        "前者启动真实应用并从系统 trace 取端到端指标，后者在进程内循环调用",
        "前者不需要设备，后者必须用真机",
        "前者只能测帧率，后者只能测启动",
      ],
      answer: 1,
      explanation:
        "宏基准通过 Instrumentation 与 Perfetto 测整机路径，微基准只测进程内的一段代码，二者的问题层级不同。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "同一版本分别用 CompilationMode.None 与 Full 测冷启动，结果相差一倍。正确结论是？",
      options: [
        "代码在 Full 下确实快一倍，应直接写进发布说明",
        "两种模式测的是不同编译状态，不能相减当作优化收益",
        "None 更接近用户，所以 Full 的数据无效",
        "说明 baseline profile 没有生效",
      ],
      answer: 1,
      explanation:
        "None 接近首次安装，Full 是预编译上限；比较收益必须固定模式，或用 None 与 Partial 成对对照。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "measureRepeated 的 setupBlock 只调用 pressHome 而没有杀进程，测得的最可能是？",
      options: ["冷启动", "热启动", "首次安装启动", "进程恢复启动"],
      answer: 1,
      explanation:
        "进程与 Activity 都还在，回到桌面再拉起走的是 onRestart，属于热启动；要测冷启动必须在 setup 中杀进程。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "Baseline Profile 影响启动的主要机制是？",
      options: [
        "把首屏布局预渲染成图片",
        "记录热点方法，让 ART 在安装或空闲时提前做 AOT",
        "让所有 dex 改为解释执行",
        "在启动时提高 CPU 频率",
      ],
      answer: 1,
      explanation:
        "profile 提供热点方法列表，ART 据此提前编译，减少首次运行的解释与 JIT 开销。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "验证 baseline profile 收益的正确对照是？",
      options: [
        "同一设备、同一代码，None 与 Partial 各跑 10 轮比较分布",
        "同一设备，Partial 与 Full 比较",
        "两台不同设备分别跑 None 与 Partial",
        "只跑一次 Partial，与历史平均值比较",
      ],
      answer: 0,
      explanation:
        "只有同设备、同代码、足够轮次的 None 与 Partial 对照，才能把 profile 的收益从环境差异里分离出来。",
    },
    {
      chapter: 0,
      keyPoint: 5,
      kind: "integration",
      q: "团队只跑 5 轮 Macrobenchmark，看到 P90 下降 8% 就宣布优化成功。主要风险是？",
      options: [
        "样本太少，P90 不稳定，差异可能来自噪声",
        "Macrobenchmark 不支持 P90 指标",
        "5 轮会让设备过热，数据必然偏慢",
        "没有使用 Full 模式，结果一定错误",
      ],
      answer: 0,
      explanation:
        "5 轮样本不足以支撑分位点结论；设备温度、后台任务与调度都会让差异超过 8%，需要更多轮次与固定环境。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "确认 baseline profile 已存在，但 Partial 相对 None 几乎没有提升。最可能的原因是？",
      options: [
        "启动瓶颈在磁盘 IO 或布局，而不在解释执行",
        "profile 只能加速滚动，不能加速启动",
        "None 模式其实也会加载 profile",
        "ART 不支持 baseline profile",
      ],
      answer: 0,
      explanation:
        "profile 只减少代码编译开销；如果耗时在 IO、布局或初始化，收益自然接近于零，应该换方向排查。",
    },
  ],
  "memory-churn": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "内存抖动与内存泄漏最关键的区别是？",
      options: [
        "抖动会 OOM，泄漏不会",
        "抖动是分配速率高、堆稳定但 GC 频繁；泄漏是对象无法释放、基线抬升",
        "抖动只发生在 native，泄漏只发生在 Java",
        "两者没有区别，只是叫法不同",
      ],
      answer: 1,
      explanation:
        "抖动看分配速率与 GC 频率，泄漏看基线斜率；前者用 allocation profiling，后者用 heap dump。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "ART 中 young GC 的触发频率主要由什么决定？",
      options: [
        "应用安装时间",
        "分配速率与年轻代填充速度",
        "屏幕刷新率",
        "dex 文件的大小",
      ],
      answer: 1,
      explanation:
        "分配越快，年轻代越快填满，回收越频繁；屏幕刷新率影响帧预算，但不直接决定 GC 频率。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "在 onDraw 中每次创建 RectF，最可能造成的后果是？",
      options: [
        "触发布局重新测量",
        "每帧分配增加，GC 更频繁并可能掉帧",
        "Canvas 立即失效",
        "直接触发 ANR",
      ],
      answer: 1,
      explanation:
        "onDraw 每帧执行，临时对象会把分配绑到帧预算上；应在成员变量中复用并重置。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "使用 allocation profiler 时，为什么还要结合 GC 日志？",
      options: [
        "采样会漏掉部分短命对象，GC 日志提供总量与频率做交叉验证",
        "GC 日志能给出完整的调用栈",
        "采样只能观察 native 分配",
        "两者完全独立，没有结合的必要",
      ],
      answer: 0,
      explanation:
        "采样有偏差与开销，GC 日志的频率与释放量可以校验采样结论，避免把偶然热点当成主因。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "GC 日志显示每秒多次 young GC，每次暂停 4ms，释放字节正常，堆大小稳定。最可能是？",
      options: ["内存泄漏", "内存抖动", "大对象缓存命中", "正常的后台回收"],
      answer: 1,
      explanation:
        "堆稳定而回收频繁，是分配驱动的抖动；泄漏会表现为释放很少且基线持续抬升。",
    },
    {
      chapter: 0,
      keyPoint: 5,
      kind: "integration",
      q: "列表快速滑动时 P95 帧时长上升，GC 每秒从 1 次升到 8 次，堆大小稳定。最合理的结论是？",
      options: [
        "发生了内存泄漏，应立即抓 heap dump",
        "绑定或绘制路径在持续分配，抖动导致掉帧",
        "GPU 频率下降，与内存无关",
        "需要增大 Java 堆上限",
      ],
      answer: 1,
      explanation:
        "GC 随滑动上升而堆稳定，符合分配抖动的特征；应去 onBindViewHolder 与 onDraw 找临时对象。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "把 onBindViewHolder 里的对象全部改成对象池后，内存反而上涨且偶发显示上一条内容。最可能的原因是？",
      options: [
        "池化对象没有重置字段，且池无上限导致存活对象增多",
        "DiffUtil 失去作用",
        "GC 被对象池禁用",
        "对象池只能用于 native 对象",
      ],
      answer: 0,
      explanation:
        "池化必须提供重置契约并限制容量；残留字段会造成串位，无上限的池会把短命对象变成长期存活。",
    },
  ],
  "native-heap": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Java 堆平稳但 PSS 持续上涨，首先应该看什么？",
      options: [
        "dumpsys meminfo 的 Native Heap、Graphics 与 Code 分项",
        "只看 Java Heap 的峰值",
        "电池使用统计",
        "网络请求流量",
      ],
      answer: 0,
      explanation:
        "PSS 由多本账组成，先确认涨的是 native、图形还是代码映射，才能选对后续工具。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "native 循环中创建局部引用却不调用 DeleteLocalRef，最可能发生什么？",
      options: [
        "局部引用表溢出并崩溃",
        "全局引用被自动清理",
        "Java 堆立刻 OOM",
        "线程自动 detach",
      ],
      answer: 0,
      explanation:
        "局部引用在方法返回时才统一释放，循环中不手动删除会撑爆引用表，触发 local reference table overflow。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Android 8 起，Bitmap 的像素内存主要记在哪本账上？",
      options: ["Java Heap", "Native Heap", "Code", "Stack"],
      answer: 1,
      explanation:
        "像素分配在 native 侧，Java 对象只保留元数据；大图页面常表现为 Native Heap 与 Graphics 增长。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "NativeAllocationRegistry 的作用是？",
      options: [
        "把 native 指针的释放挂到 Java 对象的生命周期上",
        "把 Java 对象复制到 native 堆",
        "替代所有 JNI 全局引用",
        "自动压缩 Bitmap 像素",
      ],
      answer: 0,
      explanation:
        "对象不可达后由 Cleaner 调用注册的释放函数，但它不保证释放时机，峰值敏感场景仍需显式释放。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "要定位持续数小时的 native 内存增长，最合适的工具是？",
      options: [
        "Java heap dump",
        "heapprofd 采样 native 分配调用栈",
        "Layout Inspector",
        "Choreographer 帧回调",
      ],
      answer: 1,
      explanation:
        "Java 堆转储看不到 native 分配栈；heapprofd 以较低开销采样调用栈，适合长跑定位增长来源。",
    },
    {
      chapter: 0,
      keyPoint: 5,
      kind: "integration",
      q: "某页面反复进出后 Java 堆稳定，Native Heap 与 fd 数量同时上涨。优先怀疑什么？",
      options: [
        "图片缓存没有上限",
        "资源未关闭，例如 Surface、文件或 socket",
        "字符串拼接过多",
        "布局层级过深",
      ],
      answer: 1,
      explanation:
        "native 与 fd 同步上涨，更像资源句柄未释放；单纯缓存增长通常只推高 native，不会持续增加 fd。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "大量使用 DirectByteBuffer 后 native 峰值很高，但 Java 堆迟迟不触发 GC。最合理的解释是？",
      options: [
        "direct buffer 的内存在 Java 堆，GC 一定及时回收",
        "Cleaner 依赖 GC 触发，Java 堆压力不足时 native 释放被延迟",
        "DirectByteBuffer 不受任何回收机制管理",
        "系统会自动把 direct buffer 移到磁盘",
      ],
      answer: 1,
      explanation:
        "Cleaner 要等对象不可达且 GC 执行才释放 native 内存；Java 堆宽松时可能延迟，需要显式释放或控制数量。",
    },
  ],
  "android-frame-jank": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一帧从 vsync 到上屏，正确的阶段顺序是？",
      options: [
        "主线程遍历、RenderThread 提交、SurfaceFlinger 合成",
        "SurfaceFlinger 合成、主线程遍历、RenderThread 提交",
        "RenderThread 遍历、主线程提交、GPU 合成",
        "GPU 合成、主线程遍历、等待 vsync",
      ],
      answer: 0,
      explanation:
        "主线程记录 DisplayList，RenderThread 提交 GPU，SurfaceFlinger 在下一个 vsync 合成；任一段超时都会掉帧。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Choreographer 的 postFrameCallback 语义是？",
      options: [
        "下一帧一定执行",
        "下一个 vsync 尝试执行，错过则顺延",
        "立即在当前帧执行",
        "只在刷新率变化时执行",
      ],
      answer: 1,
      explanation:
        "回调挂在 vsync 上，doFrame 若超时，下一帧只能等再下一个 vsync，形成掉帧。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "主线程空闲但 RenderThread 占用很高，可能的原因是？",
      options: [
        "数据库查询未加索引",
        "shader 编译或纹理上传",
        "广播接收器超时",
        "SharedPreferences 同步写盘",
      ],
      answer: 1,
      explanation:
        "shader 编译、纹理上传与离屏渲染发生在 RenderThread，主线程看不到，却会推迟 GPU 提交。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "Frame Timeline 中标记 App Deadline Missed 表示？",
      options: [
        "应用没在截止时间前完成这一帧的提交",
        "SurfaceFlinger 合成失败",
        "GPU 驱动崩溃",
        "输入事件被丢弃",
      ],
      answer: 0,
      explanation:
        "该标记说明责任在应用侧；若标记为 SurfaceFlinger Deadline Missed，则要查合成端。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "评估掉帧体验时，为什么不能只看平均帧率？",
      options: [
        "平均帧率无法计算",
        "卡顿是尾部事件，平均值会掩盖 P99 与连续掉帧",
        "平均帧率只统计 GPU",
        "系统不提供平均帧率",
      ],
      answer: 1,
      explanation:
        "一次长卡顿对平均值影响很小，对体感影响很大；要看 P95、P99 与最长连续 jank 段。",
    },
    {
      chapter: 0,
      keyPoint: 5,
      kind: "integration",
      q: "主线程 doFrame 只有 6ms，但整帧仍然超时。最应该继续看什么？",
      options: [
        "RenderThread 的 shader、纹理与 GPU 提交耗时",
        "应用是否缺少存储权限",
        "Activity 的 launchMode",
        "SharedPreferences 文件大小",
      ],
      answer: 0,
      explanation:
        "主线程只占一段预算，整帧超时要去 RenderThread、GPU 与合成端找证据，而不是继续压主线程。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "首屏卡、滑动才卡、周期性卡三类现象，排查顺序最合理的是？",
      options: [
        "都先抓 Perfetto，再分别看启动链路、绑定与图片、GC 与后台任务",
        "都先加大 Java 堆内存",
        "都先换高端机验证",
        "都先关闭页面动画",
      ],
      answer: 0,
      explanation:
        "先按场景缩小阶段：首屏看启动与首帧，滑动看绑定与过度绘制，周期性看 GC 与后台任务，再用 trace 验证。",
    },
  ],
  "anr-trace": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "输入事件 ANR 的判定方与超时阈值是？",
      options: [
        "应用主线程，10 秒",
        "InputDispatcher，5 秒",
        "AMS，20 秒",
        "SurfaceFlinger，5 秒",
      ],
      answer: 1,
      explanation:
        "InputDispatcher 对前台输入通常使用 5 秒超时；服务、广播与 Provider 的判定方与阈值各不相同。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "后台广播与前台服务的 ANR 超时分别是？",
      options: ["10 秒与 20 秒", "60 秒与 20 秒", "5 秒与 200 秒", "60 秒与 200 秒"],
      answer: 1,
      explanation:
        "前台广播 10 秒、后台广播 60 秒；前台服务 20 秒、后台服务 200 秒，按组件与前后台区分。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "trace 中主线程停在 nativePollOnce，说明什么？",
      options: [
        "主线程正在执行长计算",
        "主线程空闲等待消息，需要结合 reason 与多次采样判断",
        "一定发生了死锁",
        "应用一定没有责任",
      ],
      answer: 1,
      explanation:
        "这是消息队列空闲的状态，不能单独当作阻塞证据；也可能是采样时应用已恢复或系统派发延迟。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "主线程栈显示 Waiting to lock，下一步应该做什么？",
      options: [
        "认定是 GC 导致",
        "找到持有该锁的线程，看它在执行什么",
        "立即重启进程",
        "增大 Java 堆上限",
      ],
      answer: 1,
      explanation:
        "锁等待只是结果，必须顺着 held by 找到持锁线程；持锁线程可能在做 IO、Binder 调用或长计算。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "StrictMode 在 ANR 治理中的正确定位是？",
      options: [
        "在生产环境开启 penaltyDeath 防止 ANR",
        "在测试或灰度中暴露主线程磁盘与网络调用，不能替代 ANR 监控",
        "自动把主线程 IO 移到后台线程",
        "可以替代 traces 采集",
      ],
      answer: 1,
      explanation:
        "StrictMode 是探测器，只覆盖部分违规操作，不会阻止 ANR，也不包含锁竞争与 Binder 阻塞。",
    },
    {
      chapter: 0,
      keyPoint: 5,
      kind: "integration",
      q: "用户点击按钮后无响应，trace 显示主线程在 SharedPreferences.commit 上等待磁盘。最合理的修复是？",
      options: [
        "改用 apply，并把必要的持久化移到后台线程",
        "增大磁盘缓存",
        "把按钮改成不可点击",
        "关闭 StrictMode",
      ],
      answer: 0,
      explanation:
        "commit 同步写盘会阻塞主线程；apply 异步提交，关键持久化放后台，才能从根上消除这个阻塞点。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "后台 ANR 没有弹窗，团队只靠用户反馈排查。最应该补上的监控是？",
      options: [
        "读取 ApplicationExitInfo 的 REASON_ANR 与 dropbox 的 data_app_anr",
        "只统计崩溃率",
        "只统计启动耗时",
        "只在前台弹出提示",
      ],
      answer: 0,
      explanation:
        "后台 ANR 只落日志与 dropbox；退出原因与 dropbox 能覆盖这部分，自建监控还应按类型分桶统计。",
    },
  ],
};

export const ANDROID_APP_PLUS2_G_CAPSTONES = {
  "startup-window": {
    title: "场景：大促首页的启动窗口与空窗期",
    scenario:
      "大促版本首页冷启动 P90 从 1.8 秒涨到 3.4 秒。用户反馈启动图标停留很久，进入首页后先看到背景色，随后整页闪一下才出现内容。埋点显示 reportFullyDrawn 在 1.2 秒就被调用，但运营配置接口在 2.5 秒才返回。团队先把启动主题背景换成品牌大图，又加了一个自定义启动 Activity，P90 反而涨到 3.6 秒，低端机上还出现了点击无响应。",
    questions: [
      {
        q: "结合启动窗口与首帧链路，这次退化的根因组合最可能是？",
        options: [
          "启动窗口被系统禁用，首页只能等数据返回后才绘制",
          "首帧被初始化与布局拖慢，Fully Drawn 又提前上报，自定义启动 Activity 额外增加一次创建与首帧",
          "运营接口太慢，导致启动窗口无法被移除",
          "品牌大图太大，SurfaceFlinger 直接丢弃了应用首帧",
        ],
        answer: 1,
        explanation:
          "启动窗口只是在等首帧；初始化与布局拖慢首帧，提前调用 Fully Drawn 掩盖空窗，自定义启动页又增加一段真实启动链路。",
      },
      {
        q: "下一步优化顺序最合理的是？",
        options: [
          "先删掉自定义启动 Activity，再把初始化分级、首屏用缓存兜底，最后才调整启动主题",
          "先把启动主题换成纯色，再增加启动动画时长掩盖白屏",
          "先让运营接口同步返回，再考虑布局优化",
          "先把 reportFullyDrawn 改到 0.5 秒，让报表先达标",
        ],
        answer: 0,
        explanation:
          "先去掉额外链路与首帧前工作，再用缓存让首屏更早有内容；主题只影响观感，不能解决耗时。",
      },
      {
        q: "要验证这次优化在真实用户身上有效，最合理的方案是？",
        options: [
          "在高配机上跑一次冷启动，TotalTime 下降即上线",
          "按启动类型分桶看冷启动 P90，同时度量 timeToFullDisplay 与可交互时间，覆盖首次安装、低端机与弱网",
          "只看平均启动时间，样本越多越好",
          "只对比启动窗口的图标加载耗时",
        ],
        answer: 1,
        explanation:
          "启动是分布问题，且首帧与内容可用是两个阶段；必须覆盖首次安装、低端机与弱网，才能证明空窗期真的缩短。",
      },
    ],
  },
  "macrobenchmark": {
    title: "场景：一次不可复现的启动优化",
    scenario:
      "团队引入 Macrobenchmark 评估启动优化。A 版用 Full 编译、B 版用 Partial，各跑 5 轮，B 版冷启动 P50 快 15%，于是直接上线。线上启动指标没有变化，部分低端机反而变慢。复盘发现测试机一直插着电、后台还开着同步任务，B 版的 baseline profile 也没有打进 APK，报告里只有平均值没有分位点。",
    questions: [
      {
        q: "这份基准结论不可信的首要原因是？",
        options: [
          "Macrobenchmark 不能测冷启动",
          "两版编译模式不同、轮次太少，且环境未固定，差异无法归因到代码",
          "测试机插电会让应用自动跳过初始化",
          "没有使用模拟器，数据一定不准",
        ],
        answer: 1,
        explanation:
          "编译模式、样本量与设备状态同时变化，15% 的差异可能来自任何一项；必须先控制变量再比较。",
      },
      {
        q: "正确的对照实验应该怎样设计？",
        options: [
          "同一设备、同一构建类型，固定编译模式各跑 10 轮以上，必要时成对比较 None 与 Partial",
          "两台设备分别跑 A 版与 B 版，取各自最好成绩",
          "只跑 B 版，与上一季度的历史平均值比较",
          "把两版都改成 Full，再各跑 3 轮",
        ],
        answer: 0,
        explanation:
          "控制设备、构建与编译模式，提高轮次并看分布，才能把代码改动的影响从环境噪声中分离。",
      },
      {
        q: "上线前还应该补做哪项验证？",
        options: [
          "确认 profile 进入 APK，在低端机上复测，并用线上分桶数据校验收益",
          "只把报告里的平均值改成 P90",
          "把测试机换成最高配的旗舰机再跑一次",
          "关闭所有后台任务后只保留一次测量",
        ],
        answer: 0,
        explanation:
          "profile 是否打包、低端机表现与线上分布共同决定优化是否成立；单机单次结果不足以支撑上线决策。",
      },
    ],
  },
  "memory-churn": {
    title: "场景：礼物动画的 GC 风暴",
    scenario:
      "直播礼物动画页面堆稳定在 180MB，但动画期间 GC 每秒 6 到 9 次，P95 帧时长 28ms，低端机明显发热。allocation profiler 显示 onDraw 与 onBindViewHolder 附近有大量 RectF、字符串与 lambda。团队先把图片缓存减半，没有改善；又给动画对象加了对象池，结果偶发礼物图标串位，内存还涨了 20MB。",
    questions: [
      {
        q: "结合堆大小与 GC 频率，问题的性质最可能是？",
        options: [
          "内存泄漏，应该立即抓 heap dump",
          "分配速率过高导致的抖动，热点在绘制与绑定路径",
          "图片缓存太大，应该继续减小",
          "native 内存泄漏，应该抓 heapprofd",
        ],
        answer: 1,
        explanation:
          "堆稳定而 GC 随动画频繁触发，符合抖动特征；减缓存不会降低分配速率，所以无效。",
      },
      {
        q: "为什么减少图片缓存没有改善卡顿？",
        options: [
          "缓存减少后图片解码更频繁，但 GC 频率与缓存大小无关",
          "抖动由每帧临时对象驱动，缓存容量只影响常驻内存，不改变分配速率",
          "图片缓存位于 native，GC 看不到",
          "减少缓存会让 CPU 降频",
        ],
        answer: 1,
        explanation:
          "缓存影响的是常驻内存与命中率；每帧创建的 RectF、字符串与 lambda 才是 GC 频率的来源。",
      },
      {
        q: "对象池化后出现图标串位与内存上涨，说明什么？",
        options: [
          "池化对象没有重置字段，且池没有容量上限，短命对象变成了长期存活",
          "DiffUtil 与对象池不兼容",
          "GC 被对象池关闭了",
          "礼物动画必须使用 native 内存",
        ],
        answer: 0,
        explanation:
          "池化需要重置契约与容量上限；残留字段造成串位，无上限的池把临时对象留在堆里，内存自然上涨。",
      },
    ],
  },
  "native-heap": {
    title: "场景：地图页面的 PSS 长跑",
    scenario:
      "地图页面反复进出三十分钟后，PSS 上涨 220MB，Java 堆稳定在 90MB，Native Heap 与 fd 数量同步上涨。页面使用大量瓦片 Bitmap、一个 JNI 缓存与 MediaCodec 预览。Java 堆转储只看到若干对象持有 native handle，看不出具体分配点。团队尝试调用 System.gc()，PSS 只短暂回落又继续上涨。",
    questions: [
      {
        q: "下一步最有效的定位动作是？",
        options: [
          "先看 meminfo 分项确认 native 与 fd 的增长，再用 heapprofd 采样调用栈并检查资源释放",
          "抓一次 Java heap dump，按对象数量排序",
          "把图片缓存全部关掉，观察是否还涨",
          "提高进程优先级，避免被 LMK 回收",
        ],
        answer: 0,
        explanation:
          "Java 堆稳定而 native 与 fd 同涨，说明问题在 native 资源；分项确认后用 heapprofd 找分配栈，再核对释放路径。",
      },
      {
        q: "最可能的根因是？",
        options: [
          "字符串拼接产生大量临时对象",
          "Surface、MediaCodec 或文件句柄未释放，或 JNI 全局引用只增不删",
          "布局层级过深导致过度绘制",
          "广播接收器执行超时",
        ],
        answer: 1,
        explanation:
          "native 与 fd 同步增长是资源句柄泄漏的典型信号；JNI 全局引用会让 Java 对象与 native 资源一起滞留。",
      },
      {
        q: "修复后的回归验证应该怎么做？",
        options: [
          "在同一页面反复进出三十分钟，记录 Native Heap 与 fd 的斜率，并用 profileable 包复测",
          "只跑一次冷启动，确认 PSS 没有明显上涨",
          "调用 System.gc() 后看 PSS 是否回落",
          "只在高端机上验证，低端机差异不大",
        ],
        answer: 0,
        explanation:
          "native 泄漏的周期以小时计，必须用长稳斜率与 fd 数量验证；System.gc 既不可靠，也不能证明释放路径正确。",
      },
    ],
  },
  "android-frame-jank": {
    title: "场景：高刷信息流的尾部卡顿",
    scenario:
      "信息流在 120Hz 设备上滑动，平均帧率 118，但 P99 达到 33ms，每隔几秒明显卡一下。Perfetto 显示主线程 doFrame 约 5ms，RenderThread 偶尔到 14ms，Frame Timeline 标记 App Deadline Missed。列表项带圆角阴影与半透明遮罩，图片解码在滑动时同步触发。团队先降低了动画时长，体感没有改善。",
    questions: [
      {
        q: "平均帧率很高但体感卡，最合理的解释是？",
        options: [
          "平均帧率统计错误，应该直接看 CPU 占用",
          "卡顿集中在尾部，P99 与连续掉帧才决定体感，平均值把它们稀释了",
          "120Hz 设备不需要关心掉帧",
          "RenderThread 的耗时不会影响体感",
        ],
        answer: 1,
        explanation:
          "平均值掩盖长尾；一次 33ms 的卡顿足以让滑动顿住，必须看 P99 与连续 jank 段。",
      },
      {
        q: "主线程仅 5ms 而 RenderThread 偶尔 14ms，最可能的方向是？",
        options: [
          "圆角阴影与半透明遮罩触发 saveLayer 离屏渲染，叠加纹理上传",
          "数据库查询未加索引",
          "SharedPreferences 同步写盘",
          "广播接收器执行超时",
        ],
        answer: 0,
        explanation:
          "阴影与半透明常触发离屏层，增加 RenderThread 与 GPU 负担；主线程看起来空闲，整帧仍然超时。",
      },
      {
        q: "优化与验证的组合，最合理的是？",
        options: [
          "去掉不必要的 saveLayer 与阴影、预解码图片，固定刷新率与手势脚本复测 P99 与连续 jank 段",
          "继续缩短动画时长，直到平均帧率更高",
          "把列表改成每次只显示一屏，减少渲染量",
          "在 60Hz 设备上验证通过即可上线",
        ],
        answer: 0,
        explanation:
          "先消除离屏与解码的硬成本，再在目标刷新率下用同一脚本看尾部指标；降低动画时长只是掩盖问题。",
      },
    ],
  },
  "anr-trace": {
    title: "场景：两份互相矛盾的 ANR 栈",
    scenario:
      "客服反馈点击商品卡片后无响应，版本 ANR 率 0.4%。第一份 trace 显示主线程停在 nativePollOnce，第二份显示主线程在 Binder transaction 上等待 system_server。代码里广播接收器在 onReceive 中同步请求网络并写数据库，后台 ANR 数量不少但没有弹窗，团队此前只监控了崩溃率。",
    questions: [
      {
        q: "两份栈看似矛盾，最合理的解读是？",
        options: [
          "第一份一定是伪造的，应该只看第二份",
          "ANR 是快照，nativePollOnce 可能来自采样时机或系统派发延迟，需要结合 reason、CPU 与多次采样判断",
          "nativePollOnce 说明应用主线程空闲，因此应用没有责任",
          "Binder transaction 说明系统服务崩溃了",
        ],
        answer: 1,
        explanation:
          "单次栈是快照，空闲栈与阻塞栈可能来自不同时刻或不同进程；必须结合 reason、CPU 与多次采样还原时间线。",
      },
      {
        q: "结合代码，最可能的根因是？",
        options: [
          "广播接收器里同步网络与数据库操作，阻塞主线程并放大 Binder 等待",
          "启动窗口图标太大",
          "RenderThread 的 shader 编译",
          "Java 堆太小导致频繁 GC",
        ],
        answer: 0,
        explanation:
          "onReceive 默认在主线程执行，同步网络与写库会直接占用主线程；随后的 Binder 等待只是表象。",
      },
      {
        q: "治理与监控的组合，最合理的是？",
        options: [
          "广播只入队交给 WorkManager，补上 REASON_ANR 与 dropbox 监控，按 ANR 类型分桶并覆盖后台场景",
          "把广播接收器改成前台服务，继续在里面做网络请求",
          "只在用户反馈时抓 trace，平时不监控",
          "把 ANR 率目标设为 0，忽略后台 ANR",
        ],
        answer: 0,
        explanation:
          "先把重活移出主线程，再让监控覆盖前台与后台 ANR；后台 ANR 没有弹窗，只靠用户反馈必然漏报。",
      },
    ],
  },
};
