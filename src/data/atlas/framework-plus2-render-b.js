// Native Atlas · Android Framework 领域 · 渲染与输入 进阶专题 B
// 六个专题：帧时间线、掉帧归因、VSYNC 相位、Surface 生命周期、HWC 合成、显示模式。
// 与 framework-plus2-wms-b.js 同一写法：先讲机制与数据结构，再讲失效模式与取舍，最后给可观测性。
// 代码为示意，省略 import 与样板；全部使用普通字符串，不使用模板字面量。

export const FRAMEWORK_PLUS2_RENDER_B_TOPICS = [
  {
    id: "render-frame-timeline",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 15,
    title: "FrameTimeline：把一帧拆成期望与实际的对照表",
    subtitle: "vsyncId 如何把应用、SurfaceFlinger 与显示串成一条可对账的时间线。",
    minutes: 48,
    difficulty: 3,
    tags: ["FrameTimeline", "vsyncId", "Perfetto", "jankType", "帧 deadline"],
    keyPoints: [
      "FrameTimeline 为每个 Surface 帧同时记录 expected 与 actual 两条时间轴，两侧靠同一个 vsyncId 关联。",
      "应用侧从 Choreographer 拿到 vsyncId，经 BufferQueue 的 FrameTimelineInfo 传到 SF，SF 用它落成 SurfaceFrame。",
      "expectedPresentTime 由 SF 按刷新周期、显示延迟与 frameInterval 推算，是判断是否超时的唯一基准。",
      "jankType 是位掩码，区分应用超时、SF 的 CPU/GPU 超时、显示 HAL 与 BufferStuffing，先分类再谈优化。",
      "取证首选 Perfetto 的 frame_timeline 表与 dumpsys SurfaceFlinger --timestats，二者都能给出逐帧 token 与原因。",
    ],
    sections: [
      {
        type: "p",
        text: "线上反馈列表滑动偶发停顿，团队先加了一个每帧打点的监控，看到 doFrame 大多在 6 毫秒以内，于是把矛头指向 GPU。直到把系统侧的 FrameTimeline 拉出来，才发现同一批帧在 SF 里的 actual 比 expected 晚了整整两拍：应用确实画得快，但交得太晚，赶不上当拍的合成。这类误判非常典型，因为应用侧只能看到自己那一段，看不到帧在系统里的落点。监控本身也会骗人：打点放在 doFrame 末尾，只覆盖主线程，RenderThread 与合成完全在视野之外。真正要回答的是三个问题：这帧原本该在哪个 vsync 上屏、实际在哪个 vsync 上屏、多出来的时间被谁拿走。三个问题分别对应 expected、actual 与 jankType，缺一个都只能得到模糊结论。更合理的做法是把探针同时放在 RenderThread 的 DrawFrame 与 queueBuffer 上，让应用侧至少能看到帧交出去的时刻。两个探针一对照，就能判断时间是花在绘制还是花在等待，而不是笼统地归因于应用很快。",
      },
      {
        type: "h",
        text: "一个 token 串起两条时间轴",
      },
      {
        type: "p",
        text: "关联两条时间轴的键是 vsyncId，它单调递增，在一次刷新周期内唯一。Choreographer 在 onVsync 回调里拿到它，随 FrameTimelineInfo 写进 BufferQueue 的槽位，queueBuffer 时传给 SF；SF 出队读出，建立 SurfaceFrame，并在真正上屏时补上实测值。SurfaceFrame 里 expectedPresentTime 表示这帧最晚应该在哪个 vsync 上屏，actualPresentTime 是它实际上的那个 vsync。两者相等即 on time，actual 更晚就是一次 jank。差值以 vsync 周期计，60Hz 下一拍 16.6 毫秒，120Hz 下只有 8.3 毫秒，所以同样的晚两拍在高刷屏上后果更严重。这个 id 还把帧率和时间绑在一起：同一段 8 毫秒的绘制，在 60Hz 下有余量，在 120Hz 下已经吃掉整拍预算，讨论耗时必须先说清目标刷新率。这也解释了为什么同一份代码在 60Hz 设备上流畅、在 120Hz 设备上卡顿：不是代码变慢，而是每拍的预算变短了，原本被平均掉的耗时被放大成超时。",
      },
      {
        type: "p",
        text: "expected 不是固定加一个周期。SF 依据当前刷新周期、显示链路延迟、应用声明的 frameInterval 以及 buffer 是否及时到达来推算，可变刷新率下这个值会随帧率变化，甚至在同一段滑动里前后不一致。应用侧的起点是 Choreographer 的 frameTimeNanos，doFrame 内部再按输入、动画、遍历、绘制切开。两侧时钟都取自 CLOCK_MONOTONIC，才能直接相减；用墙上时钟对照会得到看似随机的偏差，这也是很多自制监控与系统数据对不上的原因。换句话说，expected 是系统对这一刻的承诺，而不是应用自己的期望值。把两边起点对齐后，剩下的差异才是真正要解释的部分。SF 的推算还会参考历史帧的到达情况，连续迟到会把预期往后推，形成短暂的自我修正，这也是卡顿往往成串出现而不是均匀分布的原因之一。",
      },
      {
        type: "code",
        title: "打开逐帧统计并抓一段可对齐的 trace",
        language: "shell",
        code: "# 打开 timestats，复现后导出逐帧统计\nadb shell dumpsys SurfaceFlinger --timestats -enable\nadb shell dumpsys SurfaceFlinger --timestats -dump\n\n# 抓一段包含调度、图形与窗口的 trace\nadb shell perfetto -o /data/misc/perfetto-traces/frames.pftrace -t 12s sched freq idle am wm gfx view hal\nadb pull /data/misc/perfetto-traces/frames.pftrace .\n\n# 应用侧的逐帧时间戳，可与 trace 对照\nadb shell dumpsys gfxinfo com.example.app framestats > framestats.txt",
      },
      {
        type: "h",
        text: "vsyncId 在链路里的四个落点",
      },
      {
        type: "p",
        text: "第一个落点是 Choreographer：FrameDisplayEventReceiver 在 onVsync 回调里把 id 交给 doFrame。第二个是 ViewRootImpl：performTraversals 把它写进同步与提交参数，随 RenderNode 进入 RenderThread。第三个是 BufferQueue：queueBuffer 时 FrameTimelineInfo 随 buffer 入队，SF 出队时读出。第四个是 SF 的 Scheduler：SurfaceFrame 用它匹配 ExpectedDisplayFrameStart 记录，再补上 Actual。任何一处丢失 vsyncId，Perfetto 里就会出现只有 expected 没有 actual 的断链。还有一类隐蔽的丢失发生在进程重启后：旧序列还在队列里，新进程从另一个起点开始，两段无关记录会被按 id 拼在一起，看起来像一帧跨了很久。修复方式不是加日志，而是让帧走标准路径，或在自定义路径里显式透传。四段里最容易被忽略的是 ViewRootImpl 到 RenderThread 这一段，自定义渲染或 TextureView 常常在这里丢掉 vsyncId，断链也就从这里开始。",
      },
      {
        type: "table",
        headers: ["字段", "归属", "含义", "读法"],
        rows: [
          ["vsyncId", "应用与 SF", "帧的关联键", "跨进程对账的唯一依据"],
          ["expectedPresentTime", "SF 推算", "应在哪个 vsync 上屏", "deadline 基准"],
          ["actualPresentTime", "SF 实测", "实际在哪个 vsync 上屏", "晚于 expected 即 jank"],
          ["frameInterval", "应用声明", "期望的帧间隔", "随目标帧率变化"],
          ["jankType", "SF 判定", "责任分类位掩码", "先分类再优化"],
          ["presentType", "SF 判定", "OnTime、Late、Early、Dropped", "早到也要关注"],
        ],
      },
      {
        type: "p",
        text: "断链本身也是证据。应用自己 new 出来的 Surface，或绕过 BLAST 直接写 BufferQueue 的路径，常常不带 FrameTimelineInfo，SF 只能按到达时间估算，jankType 多为 Unknown 或 PredictionError。看到大量 Unknown，先怀疑帧没有走标准路径，而不是设备有问题。另一类断链是 vsyncId 被复用：应用在同一个 vsync 内提交两帧，第二帧会覆盖第一帧的记录，表现为明明丢了帧却看不到 jank。第三种是自定义渲染线程只把 buffer 交出去、没有把 FrameTimelineInfo 一并传递，系统侧记录存在而应用侧对不上。把断链比例当成长期指标，比每次出事再手工拼时间轴省力得多。按图层的 Surface 名分组后，能快速看出是哪一类内容在丢，比只看总量更有指向性，也更容易定位到具体页面的渲染路径。分组之后再做版本对比，就能判断是自家改动还是系统行为。",
      },
      {
        type: "h",
        text: "归因：先把位掩码读对",
      },
      {
        type: "p",
        text: "jankType 是位掩码，一次 jank 可能同时置多位。AppDeadlineMissed 表示应用没在 deadline 前 queueBuffer；SurfaceFlingerCpuDeadlineMissed 与 GpuDeadlineMissed 表示合成侧来不及；DisplayHAL 表示 composer 或显示链路超时；PredictionError 表示 vsync 预测偏差；BufferStuffing 表示应用排队帧过多，SF 只能丢弃。读的顺序是先排除 DisplayHAL 这类系统性因素，再看应用与合成，否则会把设备问题误判成代码问题。位掩码还解释了为什么同一帧在不同版本上分类不同：判定逻辑本身在演进，跨版本对比要先对齐版本与刷新率。如果应用位与 SF 位同时出现，先修应用，因为交得晚会让 SF 没有足够的合成窗口。只有 SF 位时才去查合成负载。BufferStuffing 的处理又相反：先降低提交频率，再谈绘制优化。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "总帧数不是卡顿指标",
        text: "timestats 里的总帧数只说明过去一段时间上了多少帧，迟到帧与丢弃帧要分别看 jank 计数与类型分布。只看平均帧率会把偶发但严重的掉帧摊平，用户感知的卡顿往往来自连续两三帧迟到，而不是平均值下降一档。",
      },
    ],
    interview: [
      {
        q: "FrameTimeline 里的 expected 与 actual 分别由谁产生？",
        level: "高频",
        a: "expected 由 SurfaceFlinger 的 Scheduler 在收到 buffer 后按刷新周期、显示延迟与应用声明的 frameInterval 推算，表示这帧最晚应该在哪个 vsync 上屏；actual 是 SF 在真正上屏时补上的实测值。两者都以 vsyncId 为键，所以能跨进程对齐。差值以 vsync 周期计，而不是毫秒，读的时候要换算成当前刷新率下的时间。",
      },
      {
        q: "为什么很多帧的 jankType 是 Unknown？",
        level: "高频",
        a: "Unknown 通常意味着这条链路没有提供足够信息，最常见的是帧没走标准路径：自建 Surface、绕过 BLAST 直接写 BufferQueue、或没有携带 FrameTimelineInfo。SF 只能按到达时间估算，无法判断是应用晚了还是合成晚了。先确认帧的生产路径，再谈归因，否则会把工具盲区当成结论。",
      },
      {
        q: "一个 32 毫秒的帧，怎么判断是应用还是合成的问题？",
        level: "进阶",
        a: "先看 jankType：AppDeadlineMissed 指向应用没在 deadline 前交 buffer，SurfaceFlingerCpuDeadlineMissed 或 GpuDeadlineMissed 指向合成。再用 trace 验证：应用侧看 doFrame 与 DrawFrame 是否超预算，SF 侧看 composite 与 present 是否拖后。两边都正常时，检查是不是 BufferStuffing 导致的排队，而不是单帧耗时问题。",
      },
      {
        q: "三缓冲如何影响 expected 与实际的差距？",
        level: "进阶",
        a: "三缓冲让应用可以在 SF 还没消费上一帧时继续生产，dequeueBuffer 不必等待，于是应用侧看起来很快。代价是在途帧变多，actual 可能比 expected 晚一到两拍，用户感知为操作延迟而不是掉帧。FrameTimeline 上表现为连续 late 但应用各段都不超时，这时要减少在途帧或让 SF 更快消费。",
      },
      {
        q: "Perfetto 里只有 expected 没有 actual，说明什么？",
        level: "系统",
        a: "说明这帧的 actual 记录没有落下来，常见原因有三类：应用没有携带 vsyncId、SF 侧的 SurfaceFrame 没有被正确关联、或帧在真正上屏前就被丢弃。结合 presentType 与 SF 的丢弃计数可以区分。若是自建 Surface 导致的，补上 FrameTimelineInfo 就能恢复，而不是去改渲染逻辑。",
      },
      {
        q: "如何用 FrameTimeline 证明一次优化确实有效？",
        level: "系统",
        a: "固定设备、固定刷新率、固定场景，对比优化前后同一路径下的 jank 比例与 jankType 分布，而不是只看平均帧耗时。优化主线程应该让 AppDeadlineMissed 下降，优化合成应该让 SF 相关位下降，两者不能互相替代。样本要覆盖冷启动、滑动与页面切换，否则容易只优化了最容易复现的那一段。",
      },
    ],
    quiz: [
      {
        q: "FrameTimeline 中关联应用侧与系统侧记录的键是？",
        options: ["进程号", "vsyncId", "Surface 的宽高", "buffer 的 slot 下标"],
        answer: 1,
        explanation:
          "vsyncId 随 FrameTimelineInfo 从应用传到 SF，两侧都用它建记录，因此能跨进程对齐同一帧。",
      },
      {
        q: "actualPresentTime 晚于 expectedPresentTime 表示？",
        options: ["这帧提前上屏", "这帧迟到，构成一次 jank", "这帧被丢弃", "时钟源不一致"],
        answer: 1,
        explanation:
          "expected 是应上屏的 vsync，actual 是实际上屏的 vsync，晚到即迟到，差值以 vsync 周期计。",
      },
      {
        q: "大量帧的 jankType 为 Unknown，最该先查的是？",
        options: ["GPU 频率", "帧是否走了标准生产路径并携带 FrameTimelineInfo", "屏幕亮度", "应用的内存占用"],
        answer: 1,
        explanation:
          "Unknown 多来自信息缺失。自建 Surface 或绕过 BLAST 的路径不带 vsyncId，SF 无法判定责任方。",
      },
    ],
  },
  {
    id: "render-jank-attribution",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 16,
    title: "掉帧归因：从 doFrame 到 presentFence 的六段证据链",
    subtitle: "主线程、RenderThread、GPU、BufferQueue、合成与显示，逐段排除而不是猜。",
    minutes: 50,
    difficulty: 3,
    tags: ["掉帧", "gfxinfo", "atrace", "RenderThread", "presentFence"],
    keyPoints: [
      "一帧要经过主线程、RenderThread、GPU、BufferQueue、SF 合成、显示六段，归因就是把耗时钉到具体一段。",
      "dumpsys gfxinfo framestats 给出每帧各阶段时间戳，相邻两列相减就能得到分段耗时。",
      "atrace 的 slice 名称是稳定锚点：doFrame、DrawFrame、syncFrameState、dequeueBuffer、composite。",
      "dequeueBuffer 长时间阻塞通常不是应用画得慢，而是 SF 没及时释放 buffer，在途帧被填满。",
      "结论必须能被两条独立证据同时支持，例如 trace 与 gfxinfo 指向同一段，否则只是相关性。",
    ],
    sections: [
      {
        type: "p",
        text: "掉帧归因的难点不在采集数据，而在把数据映射到唯一一段。一帧从 Choreographer 回调开始，要经过主线程的测量布局绘制、RenderThread 的同步与命令录制、GPU 执行、BufferQueue 交接、SF 合成，最后由显示链路扫出。任何一段超时都表现为掉帧，但修复手段完全不同：主线程慢要减层级，GPU 慢要降填充率，合成慢要减图层。有效的方法是先建立六段模型，再用两类独立证据把范围缩到一段，而不是从最熟悉的代码开始改。经验表明，先写结论再找证据的排查，八成会绕回原点。更实用的顺序是先在 gfxinfo 里找异常段，再用 trace 验证，最后才去读代码；反过来做，很容易被最熟悉的模块吸引，得出片面结论。归因报告里最好写明采样场景、设备、刷新率与样本量，否则结论无法复现。",
      },
      {
        type: "h",
        text: "六段流水线与各自的预算",
      },
      {
        type: "p",
        text: "主线程段负责输入、动画与 View 树遍历，doFrame 的 slice 长度就是它的耗时；RenderThread 段把 RenderNode 同步成 GPU 状态并录制绘制命令，对应 DrawFrame；GPU 段执行命令并在 presentFence 上给出完成信号；BufferQueue 段是交接，dequeue 等空槽、queue 交 buffer；合成段在 SF；显示段在 HWC 与面板。六段串行，理论上限就是一帧预算，60Hz 下 16.6 毫秒，120Hz 下 8.3 毫秒。每段都留有余量才是健康状态，某一段长期贴着上限，遇到调度抖动或温度降频时就一定掉帧。判断余量要看分位值，平均值会掩盖偶发的长尾。预算的分配也不是均分的：主线程通常占大头，RenderThread 与 GPU 各占三到四成，合成与显示只留一两毫秒。超过预算的那一段，还要看它从哪一帧开始变长，突变通常对应代码或环境变化，渐变则更像资源逐渐紧张。",
      },
      {
        type: "p",
        text: "背压只出现在 BufferQueue 段。三缓冲意味着最多三个 buffer 在途，应用画得再快，dequeueBuffer 也会因为无槽可用而阻塞。这时主线程或 RenderThread 的栈停在 dequeue 上，看起来像卡顿，实际是 SF 消费不过来。反过来，如果 SF 一直在等 buffer，那是应用生产不足。两个方向靠 dequeue 与 queue 的阻塞时长就能分开，不需要看业务代码。还有一种中间态：应用偶发超时导致 SF 空转，帧率掉下去之后 dequeue 反而不再阻塞，这种间歇性表现要用时间轴上的连续性来区分，单看平均值会得到自相矛盾的结论。判断依据是阻塞发生的位置：dequeue 阻塞说明槽位满，queue 之后的等待说明消费端还没取走。如果两者都不阻塞而帧率仍然低，问题多半在 Choreographer 之前的调度环节，或者帧根本没被请求。分位值比平均值更能反映用户遇到的卡顿，P95 与 P99 才是该盯的指标，平均值只适合看趋势。",
      },
      {
        type: "table",
        headers: ["段", "典型证据", "常见根因", "容易误判成"],
        rows: [
          ["主线程", "doFrame slice 变长", "层级过深、主线程 IO、锁竞争", "GPU 慢"],
          ["RenderThread", "DrawFrame 变长", "图层过多、着色器编译、纹理上传", "主线程卡"],
          ["GPU", "presentFence 完成晚", "过度绘制、大纹理、复杂特效", "合成慢"],
          ["BufferQueue", "dequeueBuffer 阻塞", "SF 消费慢、在途帧已满", "应用画得慢"],
          ["合成", "composite slice 变长", "图层数超 plane、GPU 回退", "应用掉帧"],
          ["显示", "HWC present 或 fence 晚", "模式切换、面板时序", "软件问题"],
        ],
      },
      {
        type: "h",
        text: "读 gfxinfo 的每帧时间戳",
      },
      {
        type: "p",
        text: "framestats 输出 CSV，一行一帧，列是各阶段时间戳。IntendedVsync 到 Vsync 的差反映调度延迟，DrawStart 到 SyncQueued 是主线程绘制，SyncQueued 到 IssueDrawCommandsStart 是 RenderThread 同步，SwapBuffers 到 FrameCompleted 覆盖 GPU 与交接。把相邻两列相减就得到分段毫秒数，比看总分有用得多。它只覆盖最近若干帧，复现前要 reset，否则看到的是上一次运行的残留。单位是纳秒，不同版本列数会增减，按表头取列而不是按下标硬编码，否则升级系统后整段数据都会错位。同一场景至少采三次，排除单次采样被后台任务污染的可能；三次都指向同一段，才有资格下结论。Flags 与耗时结合，还能区分这帧是没画完，还是画了但没赶上。",
      },
      {
        type: "code",
        title: "采集三类证据：逐帧统计、队列延迟与 trace",
        language: "shell",
        code: "# 重置后复现，导出逐帧 CSV\nadb shell dumpsys gfxinfo com.example.app reset\nadb shell dumpsys gfxinfo com.example.app framestats > framestats.txt\n\n# BufferQueue 的入队与上屏时间，用来判断是否被消费端拖住\nadb shell dumpsys SurfaceFlinger --latency \"SurfaceView[com.example/.MainActivity]#0\"\n\n# 抓 trace，覆盖调度、图形与合成\nadb shell perfetto -o /data/misc/perfetto-traces/jank.pftrace -t 10s sched freq gfx view wm hal",
      },
      {
        type: "p",
        text: "判读时先看 Flags，它标记这帧是否被判定为 jank、是否触发布局或绘制失效，比耗时更能说明这帧为什么被记录进来。如果 Flags 显示这帧只是被动画驱动但内容没变，优化方向是减少无效重绘，而不是压缩绘制耗时。再看各段耗时是否连续多帧超标：单帧尖峰通常来自 GC 或调度抖动，连续超标才是结构性问题。把这两类样本分开统计，能避免优化了偶然而漏掉必然。样本量要够，至少覆盖冷启动、滑动与页面切换三类场景，单一场景的数据很容易只反映最容易复现的那一段。把 jank 帧按原因分组，比按时间排序更有用，因为同一原因往往连续出现，分组后能看出主导因素。短窗口里的尖峰要结合发生频率判断，偶发一次可以忽略，几分钟内反复出现才值得展开 trace。",
      },
      {
        type: "h",
        text: "用 trace 把范围缩到一段",
      },
      {
        type: "p",
        text: "atrace 的 slice 名称是稳定锚点：Choreographer#doFrame、performTraversals、DrawFrame、syncFrameState、dequeueBuffer、queueBuffer、composite。先看这帧的 doFrame 有没有超预算，再看 DrawFrame，再看 dequeue 的等待。三段都正常但帧还是晚，就去 SF 侧看 composite 与 present。Perfetto 把应用与 surfaceflinger 放在同一条时间轴上，省掉手工对齐时钟的麻烦。一个常见反例是 GPU 完成晚：绘制命令提交很快，DrawFrame 看起来正常，但 presentFence 在下一个 vsync 之后才 signaled，只盯 CPU 会得出应用很快的错误结论。遇到这种反例，要同时看 GPU 队列深度与频率，而不是继续在应用侧加日志。trace 的价值是把因果摆在同一行上，而不是提供更多数字。记录时把所有时间戳统一到 CLOCK_MONOTONIC，跨工具对照才不会错位，也能避免时区与夏令时带来的假差异。如果 trace 里连 slice 都没有，先确认 atrace 分类是否开启，而不是怀疑代码没跑。",
      },
      {
        type: "callout",
        tone: "info",
        title: "归因顺序从下往上",
        text: "先确认显示模式与刷新率没有刚切换，再看 SF 是否发生 GPU 回退，再看 BufferQueue 是否堆积，最后才进应用。顺序反了会把模式切换导致的黑帧记到业务代码头上，也会把合成侧的 GPU 回退当成应用过度绘制。",
      },
    ],
    interview: [
      {
        q: "dequeueBuffer 阻塞很久，说明应用画得慢吗？",
        level: "高频",
        a: "不一定，甚至常常相反。dequeue 阻塞表示没有空闲槽位，也就是在途 buffer 已满，通常是 SF 消费慢或显示链路慢。应用画得慢会表现为 queueBuffer 之后长时间空等，而不是 dequeue 阻塞。把两者混为一谈会导致优化方向完全相反：该让 SF 更快消费，却去压缩应用绘制时间。",
      },
      {
        q: "gfxinfo 的 framestats 里哪几列最值得先看？",
        level: "高频",
        a: "先看 Flags 判断这帧为什么被记录，再用 IntendedVsync 与 Vsync 看调度延迟，用 DrawStart 到 SyncQueued 看主线程，用 SyncQueued 到 IssueDrawCommandsStart 看 RenderThread 同步，用 SwapBuffers 到 FrameCompleted 看 GPU 与交接。相邻列相减得到分段耗时，比总分更能定位。列数随版本变化，按表头取。",
      },
      {
        q: "trace 显示 doFrame 正常、DrawFrame 正常，但帧仍迟到，可能是什么？",
        level: "进阶",
        a: "大概率在应用之外：SF 合成超时、HWC 的 present 延迟、显示模式刚切换、或 presentFence 晚到。也可能是 BufferQueue 在 queueBuffer 之后才阻塞，说明 SF 没及时取走。此时应把应用与 surfaceflinger 放在同一时间轴上看 composite 与 present，而不是继续在应用侧加日志。",
      },
      {
        q: "过度绘制会体现在哪一段？",
        level: "进阶",
        a: "体现在 GPU 段：命令录制可能不长，但 GPU 执行时间随填充率上升，presentFence 完成变晚，FrameCompleted 与 SwapBuffers 的间隔拉大。主线程与 RenderThread 看起来都正常，容易被误判为合成问题。用开发者选项的过度绘制调试或 GPU 计数器可以验证，优化手段是减少重叠图层与半透明大面积绘制。",
      },
      {
        q: "为什么要求两条独立证据？",
        level: "系统",
        a: "单条证据只能给出相关性。比如 trace 里 doFrame 长，可能只是这一帧恰好赶上 GC，换一帧就消失；gfxinfo 里某列大，也可能被其他阶段摊平。两条来源不同、采集机制不同的证据同时指向同一段，才排除掉采样偏差与偶然因素。工程上这比追求更细的火焰图更有效。",
      },
      {
        q: "线上没有 trace 权限时，怎么做出可信的归因？",
        level: "系统",
        a: "用应用内可采集的信号做粗分：Choreographer 的帧回调间隔、FrameMetrics 的各阶段聚合、以及 FrameTimeline 的 jankType 分布。三者结合能把问题分到应用、合成、显示三类，再针对性要日志。关键是提前埋点并统一时钟源，事后补采往往拿不到同一帧的对照数据。",
      },
    ],
    quiz: [
      {
        q: "三缓冲下应用画得很快，仍可能出现哪种阻塞？",
        options: ["queueBuffer 永远不返回", "dequeueBuffer 等不到空槽", "Choreographer 不再回调", "presentFence 立刻 signaled"],
        answer: 1,
        explanation: "在途 buffer 已满时没有空槽可出队，dequeue 会阻塞，说明消费端慢而不是生产端慢。",
      },
      {
        q: "SwapBuffers 到 FrameCompleted 间隔很大，最可能指向？",
        options: ["主线程布局", "GPU 执行或交接延迟", "输入分发", "Binder 线程池耗尽"],
        answer: 1,
        explanation: "这一段覆盖 GPU 完成与 buffer 交接，间隔大说明 GPU 侧或队列侧慢，而非主线程遍历。",
      },
      {
        q: "归因时先排除系统性因素，正确的第一顺位是？",
        options: ["业务代码的锁", "显示模式与刷新率是否刚切换", "图片解码库版本", "日志级别"],
        answer: 1,
        explanation: "模式切换会造成整段黑帧与周期变化，先排除它才能避免把系统行为记成应用问题。",
      },
    ],
  },
  {
    id: "render-vsync-phase",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 17,
    title: "VSYNC 相位：app 与 sf 两条脉冲为什么要错开",
    subtitle: "DispSync 模型、相位偏移与一帧延迟的来源，以及为什么调相位会改手感。",
    minutes: 46,
    difficulty: 3,
    tags: ["VSYNC", "DispSync", "相位偏移", "Choreographer", "帧率"],
    keyPoints: [
      "硬件只有一个 vsync，SF 用 DispSync 把它虚拟成 app 与 sf 两条带相位偏移的脉冲，避免生产与合成抢同一时刻。",
      "app 脉冲唤醒 Choreographer 开始生产，sf 脉冲驱动合成与上屏，错开的几毫秒是留给合成的窗口。",
      "一帧从采样到上屏至少跨一个 vsync，三缓冲让应用能提前一拍生产，代价是输入到显示的延迟增加。",
      "相位偏移不是越大越好：太小合成来不及时整帧迟到，太大则触摸到显示的延迟变长。",
      "帧率切换会改变 vsync 周期，偏移按周期比例折算，固定的纳秒偏移在 120Hz 下含义完全不同。",
    ],
    sections: [
      {
        type: "p",
        text: "同一台设备，换一个 ROM 或改一个系统参数，滑动的手感就可能明显不同：有的版本跟手，有的版本总觉得慢半拍。差别往往不在应用，而在 VSYNC 的相位安排。硬件每秒只产生固定数量的 vsync，SF 把它虚拟成两条带偏移的脉冲，一条叫 app，一条叫 sf。应用在 app 脉冲后开始生产，合成在 sf 脉冲后开始工作，两者错开几毫秒，合成的窗口才存在。理解这两条脉冲，才能解释为什么同一份代码在不同刷新率、不同调参的机器上表现不一致。参数调得好不好，用户第一下就能感觉出来，这也是同一款芯片在不同厂商手里手感差别很大的原因。",
      },
      {
        type: "h",
        text: "一个硬件脉冲，两条虚拟时间线",
      },
      {
        type: "p",
        text: "DispSync 是 SF 里的软件锁相环，它跟踪硬件 vsync 的到达时刻，建立一个可预测的周期模型，再按需派生出多条事件流。app 流唤醒 Choreographer，sf 流驱动合成。两条流共享同一个周期，但相位不同：app 通常在前，sf 在后，偏移量由系统按显示链路延迟与历史掉帧情况调整。这样安排的原因是流水线：应用写完 buffer 需要时间，合成读 buffer 也需要时间，如果两条流同时触发，合成拿到的永远是上一帧。应用看到的每一拍并不是硬件脉冲本身，而是 SF 提前算好的预测值；相位决定两条流谁先谁后，预测误差决定这一拍准不准，两者要分开看。模型收敛需要几帧，所以刚开机或刚切模式时抖动更明显，应用无法读取内部状态，只能通过迟到模式反推。偏移量通常以纳秒为单位配置，但真正有意义的是它占周期的比例，而不是绝对值。",
      },
      {
        type: "p",
        text: "偏移量不是常数，它随刷新率与设备调参变化。60Hz 下几十微秒的偏差可以忽略，120Hz 下同样的绝对偏差占周期比例翻倍，可能直接把合成挤出窗口。偏移太小，应用刚交完 buffer 合成脉冲就到了，SF 只能等下一拍；偏移太大，触摸到显示的端到端延迟变长，用户觉得拖影。厂商通常把偏移写进显示配置，不同面板、不同刷新率各有一套，跨机型对比绝对值意义不大。应用能观察到的是迟到模式，而不是偏移本身，固定间隔的锯齿往往就是相位与提交节奏对不上。偏移与面板的扫描方向也有关系，横屏时同一套参数可能表现不同，测试要覆盖两种方向。",
      },
      {
        type: "code",
        title: "用 Choreographer 观察实际帧间隔（只适合粗看）",
        language: "java",
        code: "// 帧回调的 frameTimeNanos 是这一拍的 vsync 时间，差值能看出跳拍\nfinal Choreographer choreographer = Choreographer.getInstance();\nchoreographer.postFrameCallback(new Choreographer.FrameCallback() {\n    private long lastFrameTimeNanos = 0L;\n\n    @Override\n    public void doFrame(long frameTimeNanos) {\n        if (lastFrameTimeNanos != 0L) {\n            long delta = frameTimeNanos - lastFrameTimeNanos;\n            long period = 16666666L;\n            long skipped = delta / period - 1;\n            if (skipped > 0) {\n                Log.w(\"VsyncProbe\", \"skipped \" + skipped + \" vsync, delta=\" + delta);\n            }\n        }\n        lastFrameTimeNanos = frameTimeNanos;\n        choreographer.postFrameCallback(this);\n    }\n});",
      },
      {
        type: "h",
        text: "一帧延迟从哪里来",
      },
      {
        type: "p",
        text: "一次触摸到画面变化，至少要跨过一个 vsync：输入在某个时刻被采样，应用在下一个 app 脉冲处理，绘制完成后 queueBuffer，SF 在随后的 sf 脉冲合成，面板在再下一个 vsync 扫描上屏。理想情况下这是两拍，60Hz 约 33 毫秒；三缓冲与排队会让它变成三拍甚至四拍。所谓跟手，本质是把这条链上的拍数压到最少，而不是把某一帧画得更快。这条链上任何一拍被拉长，用户感知到的都是同一种迟钝，所以不要只优化绘制。输入采样的时刻还受面板扫描方向影响，横竖屏切换后同一次触摸的起点可能差一拍，把链路的拍数标出来更有意义。如果输入到回调之间已经隔了一拍，再怎么优化绘制也只能追回一半，先看起点比先看终点有用。",
      },
      {
        type: "p",
        text: "三缓冲在这里扮演缓冲池的角色：应用可以在 SF 还没消费时继续生产，避免因等待而空转，代价是在途帧变多、延迟变大。BufferStuffing 就是这种状态的极端表现，应用持续超前提交，SF 只能丢弃或延长排队时间。判断当前处于几拍，可以看 FrameTimeline 里 actual 相对 expected 的稳定偏移：固定晚一拍通常是流水线设计，忽早忽晚才是异常。三缓冲并非总是三个槽都在用，系统会按场景动态调整，低延迟模式甚至只留两个，这也解释了为什么有些设备在游戏模式下更跟手，但重载时更容易掉帧。判断当前策略，可以看 BufferQueue 的容量与 dequeue 的等待时间，观察等待时间的变化比读配置更能反映真实策略。在途帧的数量可以间接观察：dequeue 的等待时间变长，说明槽位开始紧张，延迟也会随之上升。",
      },
      {
        type: "table",
        headers: ["阶段", "驱动脉冲", "典型耗时", "对延迟的贡献"],
        rows: [
          ["输入采样", "硬件扫描", "1 到 4 毫秒", "触摸到回调的起点"],
          ["应用生产", "app vsync", "3 到 10 毫秒", "能否赶上当拍"],
          ["队列交接", "无", "小于 1 毫秒", "buffer 入队"],
          ["合成", "sf vsync", "2 到 5 毫秒", "必须在窗口内完成"],
          ["上屏", "下一个 vsync", "8 到 16 毫秒", "面板扫描"],
        ],
      },
      {
        type: "h",
        text: "改相位会改什么",
      },
      {
        type: "p",
        text: "相位调整影响的是 deadline 余量，而不是绝对性能。把 app 脉冲提前，应用多出一点时间完成绘制，但合成窗口被压缩；把 sf 脉冲提前，合成更从容，应用却更容易迟到。系统通常在启动与模式切换时重新校准，应用侧无法直接设置。能间接影响的是帧率与提交节奏：请求更高的帧率会让周期变短，原本够用的余量可能不够；请求固定的 frameRate 能让 SF 的预测更准，减少相位抖动。应用还能做的是避免同一帧提交两次 buffer，那会让预测更不稳定；必须改帧率时，尽量安排在静止画面或转场，改完后的前几帧不要计入统计，它们反映的是重收敛而不是真实水平。这类调整不会改变平均帧率，却会改变卡顿的分布，验证时要看分位值而不是均值。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "相位不是性能开关",
        text: "调相位只能改变时间在流水线各段之间的分配，不能减少总工作量。把它当成性能优化开关，通常会换来另一种形态的掉帧：这边不迟到了，那边开始排队。",
      },
    ],
    interview: [
      {
        q: "为什么 app 与 sf 的 vsync 要错开？",
        level: "高频",
        a: "因为两条流水线共享同一个硬件节拍。应用写完 buffer 需要时间，合成读 buffer 也需要时间，如果同时触发，合成拿到的永远是上一帧，帧率会被腰斩。错开几毫秒让应用先生产、合成后消费，流水线才能填满。偏移量由系统按显示链路与负载调整，不是一个固定常数。",
      },
      {
        q: "DispSync 的作用是什么？",
        level: "高频",
        a: "DispSync 是 SF 里的软件锁相环，跟踪硬件 vsync 建立周期模型，并派生出 app 与 sf 两条带相位的事件流。它让系统不必为每条流单独等待硬件中断，也能在硬件信号抖动时给出稳定的预测。偏移与周期都来自这个模型，所以调参与刷新率变化都会影响它。",
      },
      {
        q: "一帧从触摸到上屏，理想情况要几拍？",
        level: "进阶",
        a: "至少两拍。输入在某个时刻采样，应用在下一拍处理并提交，合成在随后的 sf 拍完成，面板在再下一拍扫描。60Hz 下约 33 毫秒，120Hz 下约 16 毫秒。三缓冲、排队与合成延迟会把拍数推到三到四拍，这就是高刷设备仍然感觉不够跟手的原因。",
      },
      {
        q: "相位偏移过大或过小分别有什么后果？",
        level: "进阶",
        a: "过小意味着合成脉冲紧跟应用脉冲，应用稍有波动就赶不上，整帧迟到；过大意味着应用提交后要等更久才合成，端到端延迟变长，滑动出现拖影感。系统在两者之间取折中，厂商调参的差异也体现在这里。判断依据是迟到的规律性与用户感知，而不是单看某一帧。",
      },
      {
        q: "为什么高刷新率下同一个纳秒偏移更危险？",
        level: "系统",
        a: "因为偏移占周期的比例变大。120Hz 的周期是 8.3 毫秒，原本在 16.6 毫秒周期里只占很小一部分的偏移，此时可能占到一成以上，足以把合成挤出窗口。系统通常按周期比例折算偏移，但应用自己的 deadline 计算如果写死 16.6 毫秒，就会在高刷下系统性超时。",
      },
      {
        q: "帧率切换后前几帧容易 jank，怎么解释？",
        level: "系统",
        a: "模式或帧率变化后，DispSync 的周期模型要重新收敛，SF 对下一拍的预测会短暂失准，FrameTimeline 上表现为 PredictionError 与迟到。这属于系统重收敛，不是应用代码突然变慢。应用能做的是在配置变化时重建渲染节奏，避免继续用旧周期算 deadline，同时接受切换后的短暂抖动。",
      },
    ],
    quiz: [
      {
        q: "app 与 sf 两条 vsync 错开的主要目的是？",
        options: ["提高屏幕亮度", "给应用生产与合成各自留出窗口", "减少内存占用", "让触摸采样更密集"],
        answer: 1,
        explanation: "两条流共享周期但相位不同，应用先生产、合成后消费，流水线才能连续。",
      },
      {
        q: "120Hz 下每帧的时间预算约为？",
        options: ["33.3 毫秒", "16.6 毫秒", "8.3 毫秒", "4.1 毫秒"],
        answer: 2,
        explanation: "周期等于 1 除以刷新率，120Hz 对应约 8.3 毫秒，写死 16.6 毫秒会系统性超时。",
      },
      {
        q: "三缓冲带来的主要代价是？",
        options: ["帧率上限降低", "输入到显示的延迟增加", "无法使用 GPU", "颜色精度下降"],
        answer: 1,
        explanation: "多一个在途 buffer 让应用不必等待，但在途帧变多，端到端延迟随之上升。",
      },
    ],
  },
  {
    id: "render-surface-lifecycle",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 18,
    title: "Surface 生命周期：谁创建、谁持有、谁负责释放",
    subtitle: "SurfaceControl、BufferQueue 与事务，一次销毁要跨过几层引用。",
    minutes: 47,
    difficulty: 3,
    tags: ["Surface", "SurfaceControl", "BufferQueue", "Transaction", "SurfaceView"],
    keyPoints: [
      "Surface 是生产者句柄，背后是 BufferQueue 与 SurfaceControl，三者的生命周期并不同步。",
      "SurfaceView 的 created 与 changed 回调由 WMS 和 SF 驱动，回调触发不代表 buffer 已经就绪。",
      "销毁要走 Transaction：remove 或 reparent 到 null，事务被应用后图层才真正消失。",
      "release 之后再 dequeue 得到 NO_INIT，queue 得到 STALE，这两个返回码是生命周期错乱的直接证据。",
      "SurfaceTexture 的 onSurfaceTextureDestroyed 返回 true 表示交给框架释放，返回 false 就必须自己调用 release。",
    ],
    sections: [
      {
        type: "p",
        text: "SurfaceView 黑屏、花屏、上一帧残留，这类问题的根因往往不是绘制，而是生命周期。Surface 不是一块内存，而是一个生产者句柄：它连着 BufferQueue，BufferQueue 连着 SurfaceControl，SurfaceControl 才是 SF 里的图层。三者由不同的人创建、在不同时机失效，任何一方提前释放或延后销毁，画面就会出问题。把这三个对象的生命周期分开看，是排查这类问题的第一步。更常见的是三方时序错位：Surface 已经 release，图层还挂在 SF 上；或者图层删了，BufferQueue 里还有未消费的 buffer，应用继续写入无人读取的队列，最终阻塞在 dequeue。判断哪一方先退出，是解决这类问题的核心。",
      },
      {
        type: "h",
        text: "三个对象，三条生命周期",
      },
      {
        type: "p",
        text: "Surface 面向生产者，提供 dequeue、queue、release；BufferQueue 是槽位与同步的集合，生产者与消费者各持一端；SurfaceControl 是 SF 侧图层的句柄，负责层级、裁剪、变换与父子关系。应用 new 一个 Surface 时，三者一起建立；但释放顺序没有强制约束，常见错误是先 release Surface 再删图层，或反过来只删图层不 release。三者的引用关系是单向的：Surface 持有生产端，BufferQueue 由 SurfaceControl 关联到图层，释放顺序因此有讲究：先停生产，再断连接，最后删图层。反过来做，中间会留下一个仍在等待数据的队列，SF 侧却已经没有消费者，这个中间态就是花屏与上一帧残留的来源。把三者的创建与销毁日志按时间排序，能直接看出谁先退出。",
      },
      {
        type: "p",
        text: "SurfaceView 的回调由 WMS 与 SF 共同驱动。surfaceCreated 表示窗口侧已经有一个可用的 Surface，但宽高可能仍是 0；surfaceChanged 才带尺寸；surfaceDestroyed 表示这一轮要结束了，但已入队的 buffer 可能还在合成。旋转、分屏、折叠展开都会触发一轮销毁与重建，回调之间的顺序在同一进程内是确定的，跨进程的图层销毁却可能更晚。回调之间的时间差正是坑所在：created 之后立刻按固定尺寸配置，遇到 0 宽高就会失败；destroyed 之后继续写，会拿到 NO_INIT。旋转时这一轮销毁与下一轮创建可能交错，旧 Surface 的写入必须在新一轮开始前彻底停止。判断是否停干净，可以看队列的 dequeue 是否还在被调用；回调里只做配置与停启，不做耗时操作，否则会错过下一轮创建的时机。回调顺序在同一进程内固定，但跨进程的图层销毁可能晚于回调，这一点常被忽略。",
      },
      {
        type: "code",
        title: "SurfaceView 回调里最容易踩的三个坑",
        language: "java",
        code: "final class PreviewCallback implements SurfaceHolder.Callback {\n    private Surface surface;\n\n    @Override\n    public void surfaceCreated(SurfaceHolder holder) {\n        surface = holder.getSurface();\n        // 此时 Surface 可用，但宽高可能仍是 0，不能直接开预览\n    }\n\n    @Override\n    public void surfaceChanged(SurfaceHolder holder, int format, int width, int height) {\n        if (surface == null || width == 0 || height == 0) return;\n        startPreview(surface, width, height); // 尺寸确定后再配置输出\n    }\n\n    @Override\n    public void surfaceDestroyed(SurfaceHolder holder) {\n        stopPreview();\n        surface = null; // 只清引用，真正的释放由框架随窗口完成\n    }\n}",
      },
      {
        type: "h",
        text: "销毁为什么要走事务",
      },
      {
        type: "p",
        text: "图层的增删改都通过 Transaction 提交，SF 在 vsync 时一次性应用。remove 只是把图层标记为待删，真正释放要等事务应用且所有引用退出；reparent 到 null 也是常见做法，先把图层从父节点摘下来，再等 buffer 排空。事务是原子的，这一点很重要：同时设置 buffer、位置与层级，能避免中间态被合成到屏幕上。分批提交则会让中间态暴露，表现为闪一下或错位一帧。事务的原子性还意味着顺序：同一个事务里先 setBuffer 再 show，图层出现时就有内容；拆成两个事务，观众会看到一帧空白。提交时机也重要，太晚提交会错过这一拍的合成，画面整体延后一拍。把提交放在绘制完成之后、vsync 之前，是常见的正确位置；事务提交后不要立刻假设图层已删，等一帧或等到回调再做资源回收。如果事务一直不提交，dump 里的图层会停在旧状态，看起来像改动没有生效。",
      },
      {
        type: "p",
        text: "BLAST 把事务的一部分搬到了应用侧：应用通过 SurfaceControl 提交 buffer 与属性，SF 只负责应用与合成。这让 buffer 的交接更直接，但也要求应用更严格地管理事务：忘记提交，画面就不更新；重复提交同一个 buffer，会得到 STALE。很多改了没生效的问题，最后都落在事务没有 commit 或 commit 到了错误的 SurfaceControl 上。BLAST 之后，应用侧与合成之间多了一层 fence 同步，buffer 的可用性由它保证；忘记带 fence 或提前关闭 fd，会让合成读到未写完的内容，表现为撕裂或花屏。这类问题不会报错，只能靠工具看。如果必须跨线程使用，把 Surface 的引用限制在渲染线程，并用 fence 同步。事务应用之前，图层状态对合成不可见，这一点可以用来做无闪烁的切换。",
      },
      {
        type: "table",
        headers: ["状态", "持有者", "允许的操作", "做错的后果"],
        rows: [
          ["created", "应用与 WMS", "配置尺寸、启动输出", "尺寸为 0 时启动，画面拉伸"],
          ["changed", "应用", "重建管线、换分辨率", "沿用旧尺寸，裁剪或黑边"],
          ["destroyed", "框架", "停止写入、清引用", "继续写入，buffer 无人消费"],
          ["released", "无", "不得再操作", "NO_INIT 或直接抛异常"],
          ["图层待删", "SF", "等待事务应用", "重复删除或泄漏图层"],
        ],
      },
      {
        type: "h",
        text: "用返回码定位生命周期错乱",
      },
      {
        type: "p",
        text: "BufferQueue 的返回码很诚实。dequeue 返回 NO_INIT，说明队列已经断开或从未连接；queue 返回 STALE，说明这个 buffer 不属于当前这一代；release 之后再操作，通常直接抛 IllegalStateException。把这些返回码打进日志，比在回调里打进来了有用得多。另一种信号是尺寸：setBufferSize 之后 buffer 的宽高与 Surface 的期望不一致，合成时会拉伸或裁剪，表现为画面变形而不是报错。取证时看 SF 的图层列表与 BufferQueue 的活跃 buffer 计数，再对照应用侧的销毁日志与返回码，基本能判断是谁先退出。用 SurfaceTexture 的场景还要看 onSurfaceTextureDestroyed 的返回值：true 交给框架释放，false 就必须自己 release。另一个信号是 buffer 数量：dumpsys 里 dequeued 与 queued 长期不归零，说明有 buffer 卡在某一端。配合图层的可见性与应用的写入日志，能判断是生产端停了还是消费端没取；线上可以用轻量埋点记录返回码分布，异常比例上升时再拉详细日志。状态总比日志诚实，先看状态再看日志，能少走很多弯路。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要在回调之间缓存 Surface",
        text: "把 Surface 存进单例或静态变量，是生命周期问题最常见的来源。Surface 属于某一轮窗口，下一轮就是另一个对象；缓存旧对象不会立刻报错，只会在某次旋转后突然黑屏。",
      },
    ],
    interview: [
      {
        q: "Surface、BufferQueue 与 SurfaceControl 的关系是什么？",
        level: "高频",
        a: "Surface 是面向生产者的句柄，封装 dequeue、queue、release；BufferQueue 是槽位与同步的集合，连接生产者与消费者；SurfaceControl 是 SF 侧图层的句柄，决定层级、裁剪与变换。三者一起建立，但释放时机不同步，任何一方提前退出都会让另外两方处于悬空状态。",
      },
      {
        q: "surfaceCreated 之后就能立刻开始渲染吗？",
        level: "高频",
        a: "不能。created 只表示窗口侧有了可用的 Surface，宽高可能还是 0，格式也可能未定。正确做法是在 changed 里拿到有效尺寸后再配置渲染管线，并在 destroyed 里停止写入。直接按 created 时的状态启动，常见结果是首帧被拉伸或黑屏。",
      },
      {
        q: "为什么删除图层要经过 Transaction？",
        level: "进阶",
        a: "事务保证原子性，SF 在一个 vsync 上一次性应用所有变更，避免中间态被合成。remove 只是标记，真正释放要等事务应用且引用退出；直接操作图层会让合成看到半完成的画面，表现为闪烁或错位。BLAST 之后，事务的一部分由应用侧提交，这个约束更强。",
      },
      {
        q: "queueBuffer 返回 STALE 说明什么？",
        level: "进阶",
        a: "说明这个 buffer 不属于当前这一代队列，通常发生在 Surface 已经 release 或队列已经重建之后，应用还在用旧 buffer。它是生命周期错乱的直接证据，比日志里的时间顺序更可靠。修复方式是随窗口创建与销毁成对管理，不在回调之间缓存句柄。",
      },
      {
        q: "SurfaceTexture 的 onSurfaceTextureDestroyed 返回值有什么含义？",
        level: "系统",
        a: "返回 true 表示应用不再需要这个纹理对应的 Surface，框架会负责释放；返回 false 表示应用还要继续使用，必须自己调用 release，否则队列会一直挂着。返回 false 却不释放，是 BufferQueue 泄漏的常见原因，表现为 buffer 数量增长与画面不更新。",
      },
      {
        q: "如何证明一次黑屏是生命周期问题而不是绘制问题？",
        level: "系统",
        a: "先看 SF 的图层列表：图层是否存在、是否有活跃 buffer、尺寸是否为零。图层在但 buffer 为零，说明生产者停了；图层不在而应用还在写，说明写进了没有消费者的队列。再看应用的销毁日志与返回码，NO_INIT 或 STALE 基本可以定案。绘制问题不会让图层消失。",
      },
    ],
    quiz: [
      {
        q: "surfaceCreated 回调之后，最稳妥的做法是？",
        options: ["立即按固定尺寸启动渲染", "等 surfaceChanged 拿到有效尺寸后再启动", "直接调用 release", "把 Surface 存入静态变量"],
        answer: 1,
        explanation: "created 时宽高可能为 0，changed 才带有效尺寸，按尺寸配置管线才能避免拉伸与黑屏。",
      },
      {
        q: "dequeueBuffer 返回 NO_INIT 通常表示？",
        options: ["buffer 内容为空", "队列已断开或从未连接", "GPU 忙", "屏幕已关闭"],
        answer: 1,
        explanation: "NO_INIT 表示队列不可用，常见于 Surface 已释放或尚未建立连接，与内容是否为空无关。",
      },
      {
        q: "事务机制保证的是？",
        options: ["所有变更原子应用", "帧率恒定", "GPU 不参与合成", "输入不丢事件"],
        answer: 0,
        explanation: "同一个事务里的变更在同一个 vsync 一起生效，避免合成看到中间态。",
      },
    ],
  },
  {
    id: "render-hardware-composer",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 19,
    title: "HWC 合成：什么时候 GPU 必须下场",
    subtitle: "validate 与 present 两步、overlay 与 client 合成，以及一次回退的真实代价。",
    minutes: 49,
    difficulty: 3,
    tags: ["HWC", "Composer HAL", "overlay", "GPU 合成", "client target"],
    keyPoints: [
      "HWC 是 composer HAL，SF 通过 validateDisplay 询问每个图层的合成方式，再由 presentDisplay 提交。",
      "DEVICE 合成走显示控制器 overlay，CLIENT 合成要 GPU 先画到 client target，功耗差一个量级。",
      "回退到 CLIENT 的常见原因是图层数超过 plane 数、缩放或格式不支持、alpha 混合复杂、受保护内容。",
      "validate 返回的 changed composition types 才是 SF 必须接受的现实，不能假设自己想要的合成方式。",
      "取证看 SF 的合成类型统计与 Perfetto 的 HWC 计数，GPU 回退会让 GPU 频率与功耗同时抬升。",
    ],
    sections: [
      {
        type: "p",
        text: "视频通话半小时后手机发烫、帧率下降，排查发现 GPU 占用居高不下，但画面并不复杂。原因可能只是图层组合不适合 overlay：多了一层半透明遮罩，HWC 就把整个显示退回 GPU 合成，填充率翻了几倍。HWC 的决策不是尽量用 GPU 或尽量用 overlay，而是一次带约束的分配：plane 数量、缩放能力、像素格式、混合模式共同决定哪些图层能交给显示控制器。理解这套分配规则，才能解释为什么画面不复杂却很费电。更准确地说，HWC 的决策是全局的：一个图层被推回 GPU，往往连带其他图层一起进入 client target，因为 GPU 合成后只剩一张图给显示控制器。判断是否回退，不要只看帧率，先看合成类型与 GPU 频率。这类问题的排查顺序是固定的：先看合成方式，再看图层结构，最后才怀疑 GPU 性能不足。如果半透明遮罩是静态的，直接画进视频层就能避免整屏回退。",
      },
      {
        type: "h",
        text: "validate 与 present：一次合成的两步",
      },
      {
        type: "p",
        text: "SF 每帧先为每个图层设置 buffer 与属性，然后调用 validateDisplay。HWC 在 validate 阶段检查硬件能力，返回每个图层建议的合成方式，以及它自己改不了的图层列表。SF 读取 changed composition types，把不支持的图层改成 client 合成，再调用 acceptDisplayChanges 确认，最后 presentDisplay 提交并取回 release fence。两步分离的意义在于：SF 可以在真正提交前知道代价，而不是提交后才发现回退。validate 还可能返回 display requests，例如要求先清屏或调整 client target 格式，这些要与 changed types 一起处理。把 validate 的耗时也纳入观察，某些设备在图层复杂时它本身就会变慢，表现为每帧多出几毫秒。",
      },
      {
        type: "p",
        text: "合成方式有几种：DEVICE 由显示控制器直接扫描图层，CLIENT 由 GPU 先画到 client target，SOLID_COLOR 用纯色填充，CURSOR 走硬件光标，SIDEBAND 用于视频等特殊通路。DEVICE 的代价几乎为零，CLIENT 要额外的渲染与带宽。一个全屏 1080p 的 client target，每帧读写就是十几兆字节，叠加多层半透明还会更多，这就是回退之后功耗陡增的原因。client target 本身也占一个 plane，所以全 GPU 合成时硬件并非不参与，而是只负责扫描这一张。如果格式与显示不一致，还会多一次颜色转换，带宽再上一层，这也是 HDR 场景更容易发热的原因。合成类型不是永久标签，同一图层在不同帧可能切换，统计要看一段时间内的比例。如果比例随时间上升，先怀疑图层数量或透明度在变化。统计合成类型时，要把 client target 的格式与分辨率一起记下来，否则比例相同功耗也可能不同。",
      },
      {
        type: "code",
        title: "SF 侧一次 validate 与 present 的骨架（示意）",
        language: "cpp",
        code: "// 伪代码：图层先按期望设置，再由 validate 修正合成方式\nfor (auto& layer : layers) {\n    layer.setBuffer(buffer);\n    layer.setCompositionType(Composition::Device);\n}\n\nstd::vector<ChangedLayer> changed;\nif (display.validate(&changed) != Error::None) {\n    // validate 失败通常意味着图层参数越界，先把可疑图层降级\n    for (auto& layer : layers) layer.setCompositionType(Composition::Client);\n    display.validate(&changed);\n}\n\nfor (const auto& item : changed) {\n    layers[item.layer].setCompositionType(item.type);\n}\ndisplay.acceptChanges();\ndisplay.present(&releaseFences);",
      },
      {
        type: "h",
        text: "什么把图层推回 GPU",
      },
      {
        type: "p",
        text: "最常见的原因是 plane 不够。显示控制器通常只有四到八个 plane，图层一多，优先级低的就被推回 GPU。其次是缩放与格式：某些 plane 只支持整数倍缩放，或只支持特定的 YUV 格式，应用用 RGBA 纹理做视频渲染就会失去 overlay 资格。再次是混合：跨图层的 alpha 混合、圆角、阴影、颜色变换都可能要求 GPU 先合成。受保护内容与 HDR 也有各自的通路限制。缩放限制常被忽略：硬件可能只支持到 4 倍缩小或 2 倍放大，超出就回退，旋转同理。应用能控制的是图层结构：合并装饰、减少半透明叠加、避免不必要的离屏渲染，比逐项调参更有效。缩放与旋转的限制还和具体控制器有关，同一颗芯片配不同面板，能力表也可能不同，确认限制最可靠的办法是做一次加减图层的对照实验。",
      },
      {
        type: "p",
        text: "代价可以估算：client 合成一帧的带宽约等于像素数乘以每像素字节数再乘以读写次数，1080p 下轻松超过一百兆字节每秒，4K 再翻四倍。这也是为什么同样一帧，overlay 模式下 GPU 几乎空闲，回退后频率立刻抬升。估算还要加上写回：GPU 渲染到 client target 是一次写，显示控制器读取是一次读，若中间还有合成层，读写次数继续累加。调优的方向不是禁止回退，而是减少触发条件：合并图层、避免不必要的半透明覆盖、让视频走支持的格式。把带宽账算清楚，就能在设计评审阶段判断某个视觉效果是否值得，而不是上线后再加降级开关。带宽与功耗通常同向变化，算清一边就能推断另一边。对着功耗曲线找拐点，比单看一帧的合成方式更容易发现回退。",
      },
      {
        type: "table",
        headers: ["场景", "典型合成方式", "触发原因", "主要代价"],
        rows: [
          ["单层视频全屏", "DEVICE", "格式与 plane 都满足", "几乎为零"],
          ["视频加半透明弹幕", "CLIENT", "跨层混合无法硬件完成", "全屏带宽与 GPU 占用"],
          ["多层圆角卡片", "CLIENT", "圆角需要着色处理", "填充率上升"],
          ["系统光标", "CURSOR", "光标专用 plane", "可忽略"],
          ["受保护视频", "DEVICE 或 SIDEBAND", "安全通路", "需硬件支持"],
        ],
      },
      {
        type: "h",
        text: "取证与调优",
      },
      {
        type: "p",
        text: "先看 SF 的合成统计：每个显示在稳定场景下的 DEVICE 与 CLIENT 计数比例，能直接反映回退是否常态。再看 Perfetto 里 HWC 的 validate 与 present 时序，以及 GPU 频率与带宽计数器。如果 CLIENT 比例高但 GPU 占用不高，可能是偶尔的回退被平均掉了；如果两者都高，基本可以确认是合成引起的。对比开关硬件叠加前后的功耗，是最有说服力的证据。回归时要固定场景与亮度，避免温度与自动亮度干扰对比。dump 里还能看到每个显示的 present fence 与合成耗时，和 CLIENT 比例一起看，能区分合成慢与显示慢。两次测量之间只改一个变量，结论才站得住。先算再改，能省一轮返工。如果回退只发生在某个页面，优先查那个页面的图层树。记录回退发生的页面与时间，比记一个总数有用。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "GPU 合成不等于卡",
        text: "回退到 GPU 合成通常不会直接掉帧，它先表现为功耗与发热，再由降频间接影响帧率。只看帧率会漏掉这类问题，必须同时看 GPU 频率与合成方式。",
      },
    ],
    interview: [
      {
        q: "validateDisplay 与 presentDisplay 分别做什么？",
        level: "高频",
        a: "validate 让 HWC 检查当前图层组合能否由硬件合成，返回建议的合成方式与改不动的图层；present 提交最终配置并返回 release fence。两步分开是为了让 SF 在提交前知道代价并调整，避免提交后才发现大面积回退。",
      },
      {
        q: "DEVICE 与 CLIENT 合成的本质区别是什么？",
        level: "高频",
        a: "DEVICE 由显示控制器直接读取图层并扫描，几乎不占 GPU；CLIENT 需要 GPU 先把多个图层画到一个 client target，再由显示控制器扫描这一张。后者多了一次全屏渲染与读写，功耗和带宽都高一个量级，图层越多、越透明，代价越大。",
      },
      {
        q: "哪些情况会让图层失去 overlay 资格？",
        level: "进阶",
        a: "常见有四类：plane 数量不足、缩放或旋转超出硬件能力、像素格式不被支持、混合模式需要 GPU 处理。受保护内容与 HDR 还受安全通路限制。排查时逐项排除，通常减少一个图层或改一种格式就能恢复硬件合成。",
      },
      {
        q: "为什么 validate 返回的 changed composition types 必须接受？",
        level: "进阶",
        a: "它是 HWC 对当前硬件能力的最终答复。SF 可以调整图层参数后再次 validate，但不能假设自己期望的合成方式一定可行。忽略这个返回值，要么提交失败，要么画面缺失，最终还是要回退。正确做法是读取、修正、accept，再 present。",
      },
      {
        q: "如何证明发热是 GPU 合成导致的？",
        level: "系统",
        a: "对比同一场景下 CLIENT 与 DEVICE 的比例、GPU 频率、带宽计数器与整机功耗。关闭触发回退的图层（例如去掉半透明遮罩）后如果 GPU 频率显著下降、温度上升变慢，就可以定案。单看帧率不够，因为回退往往先影响功耗，再通过降频影响帧率。",
      },
      {
        q: "为了视觉效果的圆角与阴影，值得增加图层吗？",
        level: "系统",
        a: "要看场景。静态装饰可以画进背景纹理，避免单独成层；动态内容上的圆角与阴影如果导致整屏回退，代价可能是几百毫瓦。设计阶段就应知道合成成本，优先用一张预渲染的图或裁剪代替多层叠加，而不是上线后靠降级开关补救。",
      },
    ],
    quiz: [
      {
        q: "HWC 在哪个阶段告知 SF 图层无法硬件合成？",
        options: ["createLayer", "validateDisplay", "presentDisplay", "getReleaseFences"],
        answer: 1,
        explanation: "validate 阶段返回 changed composition types，SF 据此把不支持的图层改为 client 合成。",
      },
      {
        q: "client 合成的主要代价是？",
        options: ["额外的全屏 GPU 渲染与带宽", "输入延迟", "音频不同步", "存储读写"],
        answer: 0,
        explanation: "GPU 先把多个图层画到 client target，多了一次全屏渲染与读写，功耗随图层数和透明度上升。",
      },
      {
        q: "plane 数量不足会导致？",
        options: ["图层被推回 GPU 合成", "屏幕刷新率翻倍", "输入事件丢失", "Surface 无法创建"],
        answer: 0,
        explanation: "显示控制器可用的 overlay 通道有限，超出部分只能由 GPU 先合成到 client target。",
      },
    ],
  },
  {
    id: "render-display-modes",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 20,
    title: "显示模式：刷新率切换如何改写一帧预算",
    subtitle: "Display.Mode、setFrameRate 与 DisplayModeDirector，以及非无缝切换的代价。",
    minutes: 45,
    difficulty: 3,
    tags: ["Display.Mode", "刷新率", "setFrameRate", "DisplayModeDirector", "VRR"],
    keyPoints: [
      "一个物理显示有多组 Display.Mode，每组是分辨率与刷新率的组合，切换可能触发 modeset。",
      "无缝切换要求分辨率与时序兼容，否则会黑屏几十到几百毫秒，动画中切模式必然可见。",
      "Surface.setFrameRate 只是表达意图，最终由 DisplayModeDirector 汇总应用、设置与功耗的投票决定。",
      "帧率与 vsync 周期绑定，120Hz 下每帧 8.3 毫秒，原本 16 毫秒内完成的绘制会突然掉帧。",
      "取证看 dumpsys display 的 mActiveModeId 与各 Mode 的 alternativeRefreshRates，再对照 FrameTimeline 周期。",
    ],
    sections: [
      {
        type: "p",
        text: "视频应用进入全屏播放后突然掉帧，日志显示刷新率从 120Hz 切到了 60Hz，但应用仍按 120Hz 的预算安排渲染，于是每帧都超时。这类问题的根源是把刷新率当成常量。显示模式是可以切换的，切换由系统、应用意图与功耗策略共同决定，切换本身还有代价。理解 Display.Mode 与切换链路，才能写出不依赖固定帧率的渲染逻辑。更麻烦的是，切换可能由系统主动发起：发热降频、省电模式、息屏恢复都会改模式，应用只能从配置变化或帧周期变化中察觉。把周期做成可查询的状态，比在多个模块里各读一次更可靠。把周期与模式 ID 一起打点，日志才能和系统状态对上。这类打点要和系统侧的模式切换时间对齐，否则会以为是应用变慢。",
      },
      {
        type: "h",
        text: "Display.Mode 是什么",
      },
      {
        type: "p",
        text: "一个物理显示支持多组模式，每组由 modeId、分辨率与刷新率标识，还可能带一组 alternativeRefreshRates，表示同一分辨率下可无缝切换的帧率集合。应用通过 DisplayManager 或 Display 查询当前模式与支持列表，系统则在模式之间切换。分辨率变化通常要重建整个显示管线，刷新率变化在支持 VRR 的设备上可以做到无缝，前提是时序参数兼容。模式列表不是固定的，外接显示、投屏、折叠屏展开都会改变可用集合，依赖某个 modeId 长期存在的代码迟早会出问题。缓存模式列表要带失效时间，配置变化时主动刷新。模式查询要放在配置变化的回调里，而不是只在启动时做一次。模式列表变化时，缓存要立即失效，否则会用旧列表做判断。",
      },
      {
        type: "p",
        text: "无缝与非无缝的差别在代价。无缝切换只改时序，画面不黑，延迟在几帧以内；非无缝切换要重新配置显示控制器与面板，可能出现几十到几百毫秒的黑屏，期间合成的帧全部丢弃。动画、视频起播、相机预览这些对连续性敏感的场景，如果触发非无缝切换，用户会看到明显的闪烁。系统因此倾向于在合适的时机切换，而不是一有请求就切。黑屏时间与面板、分辨率差、时序差都有关，厂商通常只给一个范围，不能假设它很短。切换的时机应该由内容状态决定，而不是由请求发出决定。非无缝切换应尽量安排在转场，而不是内容开始播放的瞬间。切换期间不要重建整个页面，只重建与分辨率相关的部分。切换黑屏期间，输入事件仍会排队，恢复后可能出现一次集中处理。",
      },
      {
        type: "code",
        title: "查询当前模式并表达帧率意图",
        language: "java",
        code: "Display display = getDisplay();\nDisplay.Mode mode = display.getMode();\nLog.i(\"DisplayMode\", \"id=\" + mode.getModeId()\n        + \" size=\" + mode.getPhysicalWidth() + \"x\" + mode.getPhysicalHeight()\n        + \" rate=\" + mode.getRefreshRate());\n\nfor (Display.Mode candidate : display.getSupportedModes()) {\n    Log.i(\"DisplayMode\", \"supported=\" + candidate.getModeId()\n            + \" rate=\" + candidate.getRefreshRate());\n}\n\n// 只是意图，是否切换由系统按功耗与策略决定\nsurface.setFrameRate(90f, Surface.FRAME_RATE_COMPATIBILITY_FIXED_SOURCE);",
      },
      {
        type: "h",
        text: "setFrameRate 到模式切换的链路",
      },
      {
        type: "p",
        text: "应用调用 Surface.setFrameRate 只是表达意图，带上帧率值与兼容性策略。请求进入 SF 与 WMS，由 DisplayModeDirector 汇总：应用投票、设置里的峰值与最低帧率、功耗与温度策略、以及当前是否处于触摸或视频场景，最后选出一个模式。多数情况下系统会尽量满足应用，但在发热或省电时可能拒绝。应用不该假设请求一定生效，而应按实际帧率调整渲染预算。投票机制意味着应用之间会互相影响，多窗口下每个窗口都有投票权，全屏应用不一定能拿到想要的模式。请求带上兼容性策略，比只给一个数字更能表达意图。请求失败时记录原因码，比猜测系统策略更有效。",
      },
      {
        type: "p",
        text: "兼容性策略决定系统如何对待非整数倍关系。FIXED_SOURCE 表示内容严格按这个帧率生产，系统应尽量匹配；如果内容可以自适应，则用另一档策略让系统自由选择。选错策略会导致两种问题：该切的没切，画面抖动；不该切的切了，模式频繁跳变。视频类内容通常有明确的帧率，游戏则更适合让系统按负载决定。策略选错还会影响功耗：内容只有 24 帧却请求 120Hz，系统会按高刷运行，白耗电；反过来，游戏请求高刷但系统因温度拒绝，帧率就会来回跳。选择策略前先想清楚内容是固定帧率还是自适应，这比调参数更重要。如果内容帧率不是模式刷新率的整数分之一，系统可能取整，画面会出现规律性抖动。",
      },
      {
        type: "table",
        headers: ["切换类型", "触发条件", "典型代价", "可观察信号"],
        rows: [
          ["同分辨率改刷新率", "VRR 支持且时序兼容", "几帧内完成", "FrameTimeline 周期变化"],
          ["改分辨率", "分辨率或时序不兼容", "黑屏数十到数百毫秒", "图层重建、帧中断"],
          ["息屏后恢复", "电源状态变化", "首帧延迟", "唤醒后的第一帧迟到"],
          ["应用请求固定帧率", "setFrameRate 生效", "可能触发模式切换", "dumpsys display 的 modeId 变化"],
        ],
      },
      {
        type: "h",
        text: "切换的代价与取证",
      },
      {
        type: "p",
        text: "切换发生后，最先受影响的是预测。SF 用历史 vsync 预测下一拍，模式一变，周期与相位都变了，预测会短暂失准，FrameTimeline 上表现为连续的 PredictionError 与迟到。这也是为什么模式切换后的前几帧经常被判定为 jank，却找不到应用侧的原因。应用能做的是在收到配置变化时重建渲染节奏，而不是继续用旧周期计算 deadline。取证时对照三处：dumpsys display 的 mActiveModeId、FrameTimeline 的周期、应用日志里的请求与实际帧率，三者对齐才能判断是应用算错还是系统没切。切换前后各留几帧缓冲，避免把过渡帧当成稳定状态分析。若恢复时间明显超过预期，先查应用是否在配置变化时重建了整个渲染管线。把每次切换的时间、前后模式与恢复耗时记录下来，复盘时才有依据。",
      },
      {
        type: "callout",
        tone: "info",
        title: "不要把刷新率写死",
        text: "把 16.6 毫秒当成常数，是高刷时代最常见的错误。按实际 vsync 周期计算预算，或在每帧读取当前刷新率，代码才能在 60、90、120、144Hz 的设备上都成立。",
      },
    ],
    interview: [
      {
        q: "Display.Mode 里都包含哪些信息？",
        level: "高频",
        a: "modeId、物理分辨率、刷新率，以及可选的 alternativeRefreshRates，表示同一分辨率下能无缝切换的帧率集合。应用可以查询支持列表与当前模式，但选择权在系统。分辨率变化通常要重建管线，刷新率变化在 VRR 设备上可以无缝完成。",
      },
      {
        q: "setFrameRate 之后系统一定会切到该帧率吗？",
        level: "高频",
        a: "不一定。它只是应用表达意图，DisplayModeDirector 会汇总应用投票、设置里的峰值与最低帧率、功耗与温度策略后再决定。发热或省电场景下可能拒绝，非整数倍关系也可能被取整。应用应按实际生效的周期调整预算，而不是假设请求成功。",
      },
      {
        q: "无缝切换与非无缝切换的差别在哪？",
        level: "进阶",
        a: "无缝切换只改时序，分辨率不变且参数兼容，画面不黑；非无缝切换要重新配置显示控制器与面板，出现几十到几百毫秒黑屏，期间帧被丢弃。对连续性敏感的场景要避免触发非无缝切换，或把切换安排在转场与停顿处。",
      },
      {
        q: "为什么高刷设备上原本够用的绘制会突然掉帧？",
        level: "进阶",
        a: "因为预算从 16.6 毫秒缩到 8.3 毫秒，而绘制耗时不会自动减半。主线程、RenderThread 与 GPU 的分段耗时按旧预算设计，切到高刷后每一段都可能超标。正确做法是按当前 vsync 周期分配预算，并为每段留出余量。",
      },
      {
        q: "模式切换后的前几帧 jank 该如何归因？",
        level: "系统",
        a: "先看 FrameTimeline 是否以 PredictionError 为主，再看时间点是否与 modeId 变化重合。切换后周期与相位都变了，SF 的预测需要重收敛，前几帧迟到属于系统行为。若应用在配置变化后仍用旧周期计算，jank 会持续更久，那部分才是应用要修的。",
      },
      {
        q: "如何验证应用没有依赖固定刷新率？",
        level: "系统",
        a: "在 60、90、120Hz 三种模式下跑同一场景，检查每帧预算是否随周期变化、是否出现按旧周期计算导致的系统性超时。再人为触发模式切换，观察切换后的恢复时间。日志里打印实际周期与请求帧率，能快速发现写死的常数。",
      },
    ],
    quiz: [
      {
        q: "一个 Display.Mode 至少包含？",
        options: ["分辨率与刷新率", "亮度与色温", "触摸采样率", "音频采样率"],
        answer: 0,
        explanation: "模式由分辨率与刷新率标识，还可能带同分辨率下可无缝切换的帧率集合。",
      },
      {
        q: "非无缝模式切换的典型代价是？",
        options: ["黑屏数十到数百毫秒", "永久降低分辨率", "输入事件丢失", "GPU 驱动崩溃"],
        answer: 0,
        explanation: "重新配置显示控制器与面板期间画面中断，合成帧被丢弃，表现为闪烁或黑屏。",
      },
      {
        q: "决定最终采用哪个显示模式的是？",
        options: ["应用单方面请求", "DisplayModeDirector 汇总多方投票", "GPU 驱动", "SurfaceFlinger 的队列长度"],
        answer: 1,
        explanation: "应用只是投票方之一，系统还考虑设置、功耗、温度与场景，最终由 DisplayModeDirector 决定。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_RENDER_B_CHECKS = {
  "render-frame-timeline": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "FrameTimeline 中 expectedPresentTime 的含义是？",
      options: [
        "应用自己期望的绘制耗时",
        "SF 推算的、这帧最晚应该上屏的 vsync",
        "上屏完成后的实测时刻",
        "下一帧的开始时间",
      ],
      answer: 1,
      explanation:
        "expected 由 SF 按刷新周期、显示延迟与 frameInterval 推算，是 deadline 的基准；actual 才是实际上屏的 vsync。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "vsyncId 从应用传到 SF 的载体是？",
      options: [
        "Binder 的 transaction code",
        "随 buffer 入队的 FrameTimelineInfo",
        "SurfaceControl 的图层名",
        "共享内存里的固定偏移",
      ],
      answer: 1,
      explanation:
        "queueBuffer 时 FrameTimelineInfo 随 buffer 一起入队，SF 出队时读出并建立 SurfaceFrame，这是跨进程对账的关键。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "expected 的推算会参考以下哪一项？",
      options: [
        "应用进程的堆大小",
        "当前刷新周期与显示链路延迟",
        "设备的存储读写速度",
        "输入事件的按键码",
      ],
      answer: 1,
      explanation:
        "expected 与刷新周期、链路延迟、frameInterval 和 buffer 到达时间有关，堆大小与存储速度不参与推算。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "jankType 中 AppDeadlineMissed 表示？",
      options: [
        "显示 HAL 超时",
        "应用没有在 deadline 前完成 queueBuffer",
        "SF 的 GPU 合成超时",
        "vsync 预测出现偏差",
      ],
      answer: 1,
      explanation:
        "这一位指向应用生产端迟到；SF 的 CPU 与 GPU 超时、显示 HAL、预测偏差各有独立的位。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "取证时优先使用的两个工具是？",
      options: [
        "dumpsys SurfaceFlinger --timestats 与 Perfetto 的 frame_timeline",
        "adb logcat 与 dumpsys meminfo",
        "dumpsys battery 与 top",
        "systrace 的 disk 与 network 分类",
      ],
      answer: 0,
      explanation:
        "timestats 给出逐帧统计，Perfetto 的 frame_timeline 给出 token 级的期望与实际对照，两者互补。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "Perfetto 里大量帧只有 expected 没有 actual，最先应该怀疑？",
      options: [
        "GPU 频率太低",
        "帧没有走标准生产路径，未携带 FrameTimelineInfo",
        "屏幕亮度异常",
        "输入事件被丢弃",
      ],
      answer: 1,
      explanation:
        "actual 缺失通常说明关联键没传到位。自建 Surface 或绕过 BLAST 的路径不带 vsyncId，SF 只能估算。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "优化后 jank 比例下降但 AppDeadlineMissed 占比不变，说明？",
      options: [
        "优化主要作用在合成或显示侧",
        "优化完全没有效果",
        "采样设备不兼容",
        "应用已经不再迟到",
      ],
      answer: 0,
      explanation:
        "jank 总量下降而应用迟到占比不变，说明减少的是 SF 或显示侧的问题；要判断应用侧是否改善，得看该位的绝对数量。",
    },
  ],
  "render-jank-attribution": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "六段流水线中，负责把 RenderNode 同步成 GPU 状态的是？",
      options: ["主线程的 performTraversals", "RenderThread 的 DrawFrame", "SF 的 composite", "HWC 的 present"],
      answer: 1,
      explanation:
        "RenderThread 在 DrawFrame 中同步 RenderNode 并录制绘制命令，主线程只负责遍历与构建。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "framestats 中 DrawStart 到 SyncQueued 这一段反映？",
      options: ["GPU 执行时间", "主线程绘制耗时", "合成耗时", "输入采样延迟"],
      answer: 1,
      explanation:
        "这一段覆盖主线程的绘制与提交准备，GPU 执行要看 SwapBuffers 到 FrameCompleted。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "dequeueBuffer 长时间阻塞通常说明？",
      options: [
        "应用绘制太慢",
        "在途 buffer 已满，消费端没及时释放",
        "GPU 驱动崩溃",
        "输入队列为空",
      ],
      answer: 1,
      explanation:
        "没有空槽才会阻塞，指向 SF 消费慢或在途帧过多；应用画得慢表现为 queue 之后长时间空等。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "trace 里 doFrame 与 DrawFrame 都正常但帧仍迟到，应先查？",
      options: ["应用的锁竞争", "SF 的 composite 与 present", "图片解码线程", "Binder 线程池"],
      answer: 1,
      explanation:
        "应用侧两段都正常时，迟到多半发生在合成或显示；继续在应用侧加日志会偏离方向。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "归因时要求两条独立证据，主要目的是？",
      options: [
        "让报告更长",
        "排除采样偏差与偶然因素",
        "绕过权限限制",
        "减少日志量",
      ],
      answer: 1,
      explanation:
        "单一来源可能只是相关性，两条采集机制不同的证据同时指向同一段，结论才站得住。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "三缓冲下应用每帧都很快，但用户觉得操作延迟大，最可能是？",
      options: [
        "GPU 频率过低",
        "在途帧过多，actual 稳定晚一到两拍",
        "输入采样率不足",
        "屏幕分辨率太高",
      ],
      answer: 1,
      explanation:
        "应用不阻塞但帧在队列里排队，FrameTimeline 上表现为稳定的晚拍，属于延迟而不是掉帧。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "把 jank 帧按原因分组比按时间排序更有用，原因是？",
      options: [
        "同一原因往往连续出现，便于定位与验证",
        "时间排序会丢失数据",
        "分组能自动修复问题",
        "系统只支持分组统计",
      ],
      answer: 0,
      explanation:
        "连续同因的帧指向同一段流水线，分组后能看出主导原因，验证优化也更直接。",
    },
  ],
  "render-vsync-phase": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "DispSync 在 SF 中的角色是？",
      options: [
        "把 GPU 命令翻译成显示指令",
        "跟踪硬件 vsync 并派生带相位的事件流",
        "管理应用进程的生命周期",
        "分配输入通道",
      ],
      answer: 1,
      explanation:
        "DispSync 是软件锁相环，建立周期模型并派生出 app 与 sf 两条事件流，偏移也由它管理。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "app 与 sf 两条 vsync 错开的核心目的是？",
      options: [
        "让屏幕更亮",
        "给应用生产与合成各自留出时间窗口",
        "降低内存带宽",
        "提高触摸采样率",
      ],
      answer: 1,
      explanation:
        "两条流共享周期但相位不同，应用先写完 buffer，合成再读取，流水线才能填满。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "60Hz 下从触摸到上屏的理想延迟约为？",
      options: ["8 毫秒", "16 毫秒", "33 毫秒", "66 毫秒"],
      answer: 2,
      explanation:
        "至少跨两拍，每拍 16.6 毫秒，合计约 33 毫秒；三缓冲与排队会把延迟继续推高。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "相位偏移过小的直接后果是？",
      options: [
        "合成窗口不足，应用稍有波动就整帧迟到",
        "输入事件被丢弃",
        "屏幕刷新率下降",
        "GPU 无法使用",
      ],
      answer: 0,
      explanation:
        "偏移太小意味着合成脉冲紧跟应用脉冲，应用稍微超时，SF 就只能等下一拍。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "帧率切换后前几帧出现 jank，最合理的解释是？",
      options: [
        "应用代码突然变慢",
        "周期与相位变化导致 SF 预测短暂失准",
        "GPU 驱动损坏",
        "输入法抢占焦点",
      ],
      answer: 1,
      explanation:
        "模式或帧率变化后 DispSync 需要重新收敛，PredictionError 上升，属于系统重收敛过程。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "120Hz 设备上按 16.6 毫秒计算 deadline，会出现？",
      options: [
        "帧率翻倍",
        "系统性超时，因为真实预算只有 8.3 毫秒",
        "触摸更跟手",
        "GPU 自动降频",
      ],
      answer: 1,
      explanation:
        "每拍只有 8.3 毫秒，按 16.6 毫秒安排会让每一帧都越过 deadline。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "FrameTimeline 上以 PredictionError 为主且迟到随机，优先怀疑？",
      options: [
        "应用布局层级过深",
        "系统负载突变或相位调参问题",
        "图片格式不兼容",
        "输入设备故障",
      ],
      answer: 1,
      explanation:
        "预测误差来自 SF 对 vsync 的预测失准，通常与负载突变、调参或模式切换有关，而不是应用某段耗时。",
    },
  ],
  "render-surface-lifecycle": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Surface、BufferQueue 与 SurfaceControl 的关系是？",
      options: [
        "三者是同一个对象的不同名字",
        "Surface 是生产者句柄，BufferQueue 是槽位，SurfaceControl 是图层句柄",
        "SurfaceControl 由应用进程独占",
        "BufferQueue 只存在于应用进程",
      ],
      answer: 1,
      explanation:
        "三者一起建立但生命周期不同：Surface 面向生产，BufferQueue 连接生产与消费，SurfaceControl 代表 SF 侧图层。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "surfaceCreated 回调之后立即按固定尺寸启动渲染，风险是？",
      options: [
        "Surface 会被系统回收",
        "宽高可能仍为 0，导致管线配置失败或画面拉伸",
        "输入通道会被关闭",
        "GPU 驱动会重启",
      ],
      answer: 1,
      explanation:
        "created 只表示窗口侧有可用 Surface，尺寸要到 changed 才确定，按 0 尺寸配置会出问题。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Transaction 机制保证的是？",
      options: [
        "变更在同一个 vsync 原子应用",
        "帧率恒定",
        "buffer 永不丢弃",
        "输入事件按序分发",
      ],
      answer: 0,
      explanation:
        "事务把图层的增删改打包，在同一个 vsync 一起生效，避免合成看到中间态。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "queueBuffer 返回 STALE 说明？",
      options: [
        "buffer 内容为空",
        "buffer 不属于当前这一代队列",
        "GPU 正在忙",
        "显示已关闭",
      ],
      answer: 1,
      explanation:
        "STALE 表示 buffer 已过期，通常发生在 Surface 释放或队列重建之后仍在使用旧 buffer。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "判断黑屏是生命周期问题而非绘制问题，最直接的证据是？",
      options: [
        "应用日志里有异常堆栈",
        "SF 图层不存在，或图层在但没有活跃 buffer",
        "CPU 占用升高",
        "屏幕亮度变化",
      ],
      answer: 1,
      explanation:
        "图层与 buffer 的状态直接反映生产与消费是否还在，绘制问题不会让图层消失。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "把 Surface 缓存进静态变量，最可能的后果是？",
      options: [
        "内存占用立刻翻倍",
        "旋转或重建后仍写旧 Surface，黑屏或 NO_INIT",
        "帧率稳定提升",
        "输入延迟降低",
      ],
      answer: 1,
      explanation:
        "每一轮窗口都是新的 Surface，缓存旧对象不会立刻报错，但在下一次重建后失效。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "surfaceDestroyed 之后应用仍在写队列，最可能看到什么？",
      options: [
        "写入成功且画面正常",
        "queue 返回 STALE 或错误，buffer 堆积无人消费",
        "系统自动重建窗口",
        "GPU 频率下降",
      ],
      answer: 1,
      explanation:
        "销毁后队列进入不可用状态，继续写会拿到错误返回码，未消费的 buffer 也会滞留。",
    },
  ],
  "render-hardware-composer": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "HWC 的 validateDisplay 阶段主要做什么？",
      options: [
        "把图层画到 client target",
        "检查图层组合能否硬件合成并返回建议的合成方式",
        "提交最终配置并取回 fence",
        "创建应用进程",
      ],
      answer: 1,
      explanation:
        "validate 是协商阶段，返回 changed composition types 与 display requests，present 才是提交。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "CLIENT 合成相比 DEVICE 合成的主要差别是？",
      options: [
        "不需要显示控制器参与",
        "GPU 先把图层画到 client target，多一次全屏渲染与带宽",
        "颜色精度更低",
        "只能用于静态画面",
      ],
      answer: 1,
      explanation:
        "DEVICE 由显示控制器直接扫描图层，CLIENT 需要 GPU 先合成一张图，功耗与带宽更高。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "图层被推回 GPU 合成最常见的原因是？",
      options: [
        "图层数量超过可用 plane 数",
        "应用没有申请权限",
        "屏幕尺寸太小",
        "帧率太低",
      ],
      answer: 0,
      explanation:
        "plane 数量有限，超出的图层只能由 GPU 先合成，格式与缩放限制也会触发回退。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "SF 对 validate 返回的 changed composition types 应该？",
      options: [
        "忽略并坚持原方案",
        "据此修正图层合成方式后再 accept 与 present",
        "直接重启 SurfaceFlinger",
        "把它当作错误码上报",
      ],
      answer: 1,
      explanation:
        "这是硬件能力的最终答复，SF 必须修正并确认，否则提交会失败或画面缺失。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "判断是否发生 GPU 回退，最有效的组合是？",
      options: [
        "帧率与内存占用",
        "合成类型比例、GPU 频率与带宽计数器",
        "屏幕亮度与音量",
        "应用启动耗时",
      ],
      answer: 1,
      explanation:
        "回退首先表现为 GPU 频率与带宽上升，配合 CLIENT 比例才能与偶发回退区分。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "1080p 全屏 client target 每帧的读写量大致在什么量级？",
      options: ["几十千字节", "几兆字节", "十几兆字节甚至更多", "几百字节"],
      answer: 2,
      explanation:
        "像素数乘以每像素字节数与读写次数，1080p 下单帧就是十几兆字节量级，叠加多层更高。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "视频通话发热但帧率尚可，最应该先查？",
      options: [
        "CLIENT 合成比例与半透明图层",
        "音频采样率",
        "Wi-Fi 信号强度",
        "应用主题颜色",
      ],
      answer: 0,
      explanation:
        "回退先推高功耗再通过降频影响帧率，半透明叠加是最常见的触发条件之一。",
    },
  ],
  "render-display-modes": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一个 Display.Mode 至少包含哪些信息？",
      options: [
        "分辨率与刷新率",
        "亮度与色温",
        "触摸采样率与压感",
        "音频声道数",
      ],
      answer: 0,
      explanation:
        "模式由分辨率与刷新率标识，还可能带同分辨率下的 alternativeRefreshRates。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "无缝切换与非无缝切换的关键差别是？",
      options: [
        "是否需要应用重启",
        "是否改变分辨率与时序，导致黑屏与帧丢弃",
        "是否消耗流量",
        "是否影响音频",
      ],
      answer: 1,
      explanation:
        "无缝切换只改时序，画面不黑；非无缝切换要重配显示管线，出现明显黑屏。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Surface.setFrameRate 的作用是？",
      options: [
        "强制系统立即切换模式",
        "表达帧率意图，最终由系统综合决定",
        "直接修改面板时序",
        "关闭垂直同步",
      ],
      answer: 1,
      explanation:
        "请求进入 DisplayModeDirector 汇总，功耗、温度与其他应用的投票都会影响结果。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "120Hz 下每帧的时间预算是？",
      options: ["16.6 毫秒", "11.1 毫秒", "8.3 毫秒", "4.1 毫秒"],
      answer: 2,
      explanation:
        "周期等于 1 除以刷新率，120Hz 约 8.3 毫秒，写死 60Hz 的预算会系统性超时。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "确认当前生效模式，应查看？",
      options: [
        "dumpsys display 的 mActiveModeId 与模式参数",
        "dumpsys battery",
        "dumpsys meminfo",
        "logcat 的 GC 日志",
      ],
      answer: 0,
      explanation:
        "dumpsys display 给出活动模式与支持列表，再与 FrameTimeline 的周期对照即可。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用请求 120Hz 但系统停在 60Hz，合理的处理是？",
      options: [
        "认为系统有 bug 并上报",
        "按实际周期调整预算，并记录请求未生效",
        "反复重试请求直到生效",
        "降低分辨率强制切换",
      ],
      answer: 1,
      explanation:
        "功耗与温度策略可能拒绝请求，应用应按实际生效的周期安排渲染，而不是假设请求成功。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "模式切换后持续多帧 jank，且应用日志显示仍按旧周期计算，说明？",
      options: [
        "系统切换失败",
        "应用没有在配置变化后重建渲染节奏",
        "GPU 驱动异常",
        "输入通道断开",
      ],
      answer: 1,
      explanation:
        "切换后的短暂抖动属于重收敛，但持续超时说明应用仍在用旧周期，需要按新周期重算。",
    },
  ],
};


export const FRAMEWORK_PLUS2_RENDER_B_CAPSTONES = {
  "render-frame-timeline": {
    title: "场景：信息流里那个自建 Surface 的播放器",
    scenario:
      "短视频应用在信息流滑动时出现周期性停顿，每五六秒一次，持续两帧左右。应用侧监控显示 doFrame 稳定在 10 毫秒以内，团队一度认为是 GPU 瓶颈。FrameTimeline 显示 jankType 约一半是 AppDeadlineMissed，另一半是 Unknown；列表里内嵌了一个自建 Surface 的播放器，播放器通过自定义渲染线程直接向 BufferQueue 提交 buffer。",
    questions: [
      {
        q: "约一半帧的 jankType 是 Unknown，最可能说明什么？",
        options: [
          "设备 GPU 出现硬件异常",
          "播放器路径没有携带 FrameTimelineInfo，SF 无法判定责任",
          "监控采样率设置得太低",
          "屏幕刷新率在两种模式间抖动",
        ],
        answer: 1,
        explanation:
          "Unknown 多来自关联信息缺失。自建 Surface 与自定义渲染线程若不透传 vsyncId，SF 只能按到达时间估算。",
      },
      {
        q: "要确认停顿是否由播放器引起，最直接的做法是？",
        options: [
          "关闭播放器后再滑动，对比 jank 分布与断链比例",
          "把 GPU 频率锁到最高",
          "更换图片加载库",
          "把堆内存调大",
        ],
        answer: 0,
        explanation:
          "控制变量对比是因果证据。若移除播放器后 Unknown 与迟到同时下降，就能把范围锁到这条路径。",
      },
      {
        q: "合理的修复组合是？",
        options: [
          "继续优化播放器的着色器",
          "让播放器走标准 Surface 路径并透传 FrameTimelineInfo，同时按 vsync 节流提交",
          "把播放器降到 30 帧",
          "全局禁用硬件加速",
        ],
        answer: 1,
        explanation:
          "先让帧可被系统识别，再控制提交节奏。只优化着色器不会解决断链，也无法解释周期性停顿。",
      },
    ],
  },
  "render-jank-attribution": {
    title: "场景：dequeue 阻塞背后的视频图层",
    scenario:
      "电商列表在快速滑动时偶发卡顿，gfxinfo 显示 framestats 里 dequeueBuffer 的等待占了单帧一半以上，主线程 trace 停在 dequeueBuffer；同时 SF 侧看到商品视频图层频繁回退到 GPU 合成。应用已经做了图片预加载，主线程其余耗时正常。",
    questions: [
      {
        q: "dequeueBuffer 长时间阻塞说明？",
        options: [
          "应用绘制太慢，生产不足",
          "在途 buffer 已满，消费端没有及时释放",
          "GPU 驱动崩溃",
          "输入事件被丢弃",
        ],
        answer: 1,
        explanation:
          "没有空槽才会阻塞。应用生产慢会表现为 queue 之后长时间空等，两者方向相反。",
      },
      {
        q: "视频图层回退到 GPU 合成，最可能的影响是？",
        options: [
          "合成耗时上升，buffer 释放变慢，反过来加剧 dequeue 阻塞",
          "屏幕分辨率自动降低",
          "应用内存占用翻倍",
          "直接触发输入 ANR",
        ],
        answer: 0,
        explanation:
          "合成一侧变慢会让在途帧堆积，生产端最终阻塞在 dequeue，这是跨进程的背压。",
      },
      {
        q: "优先修复的方向是？",
        options: [
          "减少触发回退的叠加层，并调整在途帧策略",
          "继续加大图片缓存",
          "提高渲染线程优先级",
          "把屏幕固定到 60Hz",
        ],
        answer: 0,
        explanation:
          "根因在合成侧的回退，先让图层结构可硬件合成，再谈应用侧微调；优先级与缓存都改不了背压。",
      },
    ],
  },
  "render-vsync-phase": {
    title: "场景：升级后更跟手，但游戏掉帧变多",
    scenario:
      "某性能机型在系统升级后滑动更跟手，但游戏场景掉帧率上升。FrameTimeline 显示迟到呈固定间隔，PredictionError 占比明显升高，应用各段耗时与升级前基本一致。厂商确认调整了 vsync 相位与调度参数。",
    questions: [
      {
        q: "固定间隔的迟到最可能指向？",
        options: [
          "偶发的 GC",
          "相位与提交节奏不匹配，每隔若干帧撞上一次",
          "内存不足",
          "网络抖动",
        ],
        answer: 1,
        explanation:
          "固定间隔说明是周期性错位，而不是随机耗时波动；GC 造成的尖峰通常没有稳定周期。",
      },
      {
        q: "PredictionError 占比升高说明？",
        options: [
          "应用某一帧超时",
          "SF 对 vsync 的预测失准，周期模型未收敛",
          "屏幕硬件损坏",
          "输入采样异常",
        ],
        answer: 1,
        explanation:
          "预测误差是系统侧指标，指向 DispSync 模型与相位调参，而不是应用的某段耗时。",
      },
      {
        q: "验证是否为相位问题，最有效的实验是？",
        options: [
          "固定刷新率与场景，对比不同系统版本的迟到分布",
          "更换手机外壳",
          "清理应用缓存",
          "关闭所有动画",
        ],
        answer: 0,
        explanation:
          "控制设备、刷新率与场景后只改系统版本，迟到分布的变化才能归因到相位与调度。",
      },
    ],
  },
  "render-surface-lifecycle": {
    title: "场景：旋转后偶发黑屏的相机页",
    scenario:
      "相机应用在旋转后偶发黑屏，重进页面恢复。日志显示 surfaceDestroyed 之后仍有渲染线程在向 Surface 写入，queue 返回 STALE；SF 中该图层仍然存在但没有活跃 buffer。代码里 Surface 被缓存到一个单例，供多个页面复用。",
    questions: [
      {
        q: "旋转后黑屏的场景里，queue 返回 STALE 说明这个 buffer 怎么了？",
        options: [
          "已过期，属于旧一代队列",
          "buffer 内容为空",
          "GPU 正在忙",
          "内存不足",
        ],
        answer: 0,
        explanation:
          "STALE 表示这次写入针对的是已失效的队列代际，常见于 Surface 释放后继续使用旧句柄。",
      },
      {
        q: "图层存在但没有活跃 buffer，说明什么？",
        options: [
          "生产者已经停止写入，消费端还在等",
          "消费者已经退出",
          "显示控制器关闭",
          "输入通道断开",
        ],
        answer: 0,
        explanation:
          "图层是消费侧的实体，它还在但 buffer 为空，说明生产端先停了，画面停在最后一帧或黑屏。",
      },
      {
        q: "正确的修复方式是？",
        options: [
          "提高渲染线程优先级",
          "去掉单例缓存，Surface 随窗口成对创建与释放，并确保旧写入先停止",
          "在写入失败时不停重试",
          "改用软件渲染",
        ],
        answer: 1,
        explanation:
          "根因是生命周期被拉长到窗口之外。成对管理并停止旧写入，才能消除 STALE 与残留图层。",
      },
    ],
  },
  "render-hardware-composer": {
    title: "场景：半小时后开始发热的视频会议",
    scenario:
      "视频会议应用在半小时后发热降频，帧率从 60 降到 45。SF 统计显示 CLIENT 合成比例从 10% 升到 80%，GPU 频率维持高位；界面上视频层上方有一层半透明渐变遮罩，会随通话时长改变透明度。",
    questions: [
      {
        q: "CLIENT 比例升高的直接原因最可能是？",
        options: [
          "半透明遮罩导致跨层混合无法由硬件完成",
          "网络带宽下降",
          "音频采样率变化",
          "应用内存不足",
        ],
        answer: 0,
        explanation:
          "跨层 alpha 混合常常要求 GPU 先合成，遮罩透明度变化还会让合成方式在不同帧之间跳变。",
      },
      {
        q: "为什么帧率不是最先下降的？",
        options: [
          "回退先增加功耗与发热，降频之后才影响帧率",
          "GPU 不参与合成",
          "帧率与合成方式无关",
          "系统强制锁定 60 帧",
        ],
        answer: 0,
        explanation:
          "GPU 合成通常仍能按时完成，代价体现在功耗与温度，温度上来后才通过降频影响帧率。",
      },
      {
        q: "修复与验证的组合是？",
        options: [
          "把渐变画进视频层或去掉实时半透明，并回归验证 CLIENT 比例与功耗",
          "直接降低输出分辨率",
          "关闭摄像头",
          "限制单次通话时长",
        ],
        answer: 0,
        explanation:
          "先消除触发回退的图层结构，再用合成比例与功耗验证；降分辨率只是绕开问题。",
      },
    ],
  },
  "render-display-modes": {
    title: "场景：全屏播放后刷新率掉了",
    scenario:
      "视频应用全屏播放后掉帧，日志显示刷新率从 120Hz 切到 60Hz，但渲染预算仍按 8.3 毫秒安排；应用调用 setFrameRate 请求 120，系统未接受。切换瞬间还有约 200 毫秒黑屏。",
    questions: [
      {
        q: "掉帧的直接原因是？",
        options: [
          "预算按 120Hz 计算，但实际周期只有 60Hz，导致每帧都超时",
          "视频解码失败",
          "网络缓冲不足",
          "音频与画面不同步",
        ],
        answer: 0,
        explanation:
          "预算与实际周期不一致，绘制在 60Hz 的 16.6 毫秒里本可完成，却按 8.3 毫秒判定超时。",
      },
      {
        q: "setFrameRate 请求未被接受，说明？",
        options: [
          "系统综合功耗、温度与策略后拒绝了请求",
          "API 在当前版本不存在",
          "应用缺少网络权限",
          "屏幕不支持 120Hz",
        ],
        answer: 0,
        explanation:
          "请求只是投票之一，DisplayModeDirector 会按整机状态决定，应用必须按实际生效周期运行。",
      },
      {
        q: "合理的改进方案是？",
        options: [
          "按实际 vsync 周期计算预算，把切换安排在起播之后并接受短暂重收敛",
          "在代码里写死 60Hz",
          "反复重试 setFrameRate 直到生效",
          "禁止应用进入全屏",
        ],
        answer: 0,
        explanation:
          "预算跟随实际周期，切换避开起播瞬间；写死或重试都不能解决模式由系统决定这一事实。",
      },
    ],
  },
};
