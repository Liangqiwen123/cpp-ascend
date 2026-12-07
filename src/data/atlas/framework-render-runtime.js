// Native Atlas · Android Framework 深挖主题（渲染、输入、ART 与安全）
// 与 framework.js 共用同一套 schema：sections 只用 p / h / code / callout / table / list。
// 每个主题按「机制 → 失败模式 → 可测信号 → 版本差异」组织，避免把结论写成口号。

export const FRAMEWORK_RENDER_RUNTIME_TOPICS = [
  {
    id: "surfaceflinger-buffer",
    domainId: "framework",
    module: "渲染与输入",
    title: "SurfaceFlinger 与 BufferQueue：一块图形缓冲的完整生命周期",
    subtitle: "从 gralloc 分配、dequeue 到 HWC 呈现，合成器如何用 fence 与事务守住每一帧。",
    minutes: 50,
    difficulty: 3,
    tags: ["SurfaceFlinger", "BufferQueue", "gralloc", "HWC", "triple buffering"],
    keyPoints: [
      "SurfaceFlinger 的核心职责是管理图形缓冲的所有权与呈现时机，Layer 是账本，BufferQueue 是队列，HWC 是最终执行者。",
      "BufferQueue 的槽位在 FREE、DEQUEUED、QUEUED、ACQUIRED 之间迁移，dequeue 等待与 present fence 延迟是两类不同的卡顿。",
      "gralloc 依据 usage flag、格式与 modifier 分配缓冲，HWC 只要有一项能力不匹配就会把图层退回 GPU 合成。",
      "DispSync 把硬件 vsync 拆成相位错开的两路，合成与应用各自按自己的截止时间工作，高刷下帧预算不再是 16.6 ms。",
      "三缓冲用端到端延迟换平滑，判断是否该加缓冲要看 dequeue 等待比例，而不是看平均帧率。",
    ],
    sections: [
      {
        type: "p",
        text: "SurfaceFlinger 常被描述成「把画面合成到一起的进程」，这个说法漏掉了它真正的职责：管住每一块图形缓冲的所有权与时间。应用只能往自己租到的 buffer 里画，画完必须交还；合成器决定这一帧用哪一块、什么时候 latch、什么时候还给生产者。Layer 是这场交易的账本，BufferQueue 是队列，gralloc 是内存的来源，HWC 是最终把图层叠到屏幕上的执行者。把这四者的关系理顺，「黑屏一帧」「绿边」「滑动发涩」「游戏掉帧」就能落到不同的证据上，而不是笼统地归因于「渲染慢」。合成器不是画布，它不关心画面内容，只关心哪块 buffer 在什么时间、以什么层级和格式出现。下面沿着一条 buffer 的生命周期走：分配、入队、合成、呈现、回收，每一站都说明它可能在哪里停住，以及停住时系统留下什么痕迹。",
      },
      {
        type: "h",
        text: "Layer、事务与 buffer 的所有权",
      },
      {
        type: "p",
        text: "SurfaceFlinger 维护的是一棵 Layer 树：每个窗口、每个 SurfaceView、每个光标都是 Layer，带有 Z 序、裁剪、变换、透明度与 dataspace。应用不能直接改这棵树，只能通过 SurfaceControl.Transaction 提交属性变更，SurfaceFlinger 在 vsync 到来时把一批事务原子地 apply，再 latch 到这一帧的合成状态。事务化的意义在于一致性：位置、大小、buffer 与圆角必须同时生效，否则同一帧里会出现「新位置配旧内容」的撕裂。Android 11 之后 BLAST 把这条路径进一步统一，应用侧通过 BLASTBufferQueue 把 buffer 与事务一起交给系统，减少了一次跨进程的尺寸协商。Layer 还持有「当前帧」与「待呈现帧」，旧 buffer 在 release fence 信号之前不能复用，这就是队列里同时存在多块状态不同 buffer 的原因。事务的提交频率也会影响合成：每帧都改 Layer 属性会让 validate 反复重算，动画期间应尽量合并事务，把静态属性与逐帧变化的属性分开。Layer 的创建与销毁本身也要走事务，窗口动画期间频繁增删图层，会让合成器不断重建层级与资源。",
      },
      {
        type: "p",
        text: "BufferQueue 是一个有界队列，槽位在 FREE、DEQUEUED、QUEUED、ACQUIRED 之间迁移。生产者 dequeueBuffer 拿到一块可写的槽位，queueBuffer 时附带 acquire fence，表示「GPU 写完这块 buffer 时 fence 会 signal」；消费者 acquireBuffer 拿到它，合成或显示完成后用 release fence 归还。队列满时 dequeue 会等待，等待的不是锁而是条件变量与 fence；队列空时消费者也会等。所谓三缓冲，就是允许三个槽位同时存在：一块在被显示、一块在队列里等合成、一块在生产者的手里。它吸收的是生产与消费之间的相位抖动，代价是端到端延迟增加。判断该不该加缓冲，看 dequeue 的等待时间与丢帧类型，而不是看表面上的帧率。",
      },
      {
        type: "code",
        title: "查看图层、合成方式与旧版呈现时间线",
        language: "bash",
        code: `# 当前有哪些 Layer，名字里通常带包名与窗口标识
adb shell dumpsys SurfaceFlinger --list | head -30

# 合成方式、HWC 图层数与 client composition 的比例
adb shell dumpsys SurfaceFlinger | grep -E "Composition|HWC|Client|GPU" | head -20

# 旧版本可用的呈现时间线；新版本优先用 Perfetto 的 FrameTimeline
adb shell dumpsys SurfaceFlinger --latency com.example.app/com.example.app.MainActivity`,
      },
      {
        type: "h",
        text: "gralloc：buffer 的物理形状",
      },
      {
        type: "p",
        text: "buffer 不是一块裸内存，而是由 gralloc 分配、带格式与使用标志的图形缓冲。生产者申请时声明用途：GPU 采样、GPU 渲染目标、硬件合成、CPU 读写、视频解码输出，分配器据此选择内存类型、对齐、tile 模式与压缩格式。消费者通常是 HWC，它再声明自己的用法，二者交集决定这块 buffer 能否被直接叠加。格式不只是 RGBA 的排列，还包括色域、传输函数、位深与是否 HDR；dataspace 不匹配会让画面偏色或被迫走 GPU 转换。带保护的视频 buffer 还会被打上 secure 标志，普通合成路径读不到内容，只能走受保护的显示通道。很多「同一张图在相机预览正常、在播放器偏色」的问题，根因是 dataspace 与格式协商，而不是解码器。排查偏色时，先把 buffer 的 format、dataspace 与 HWC 的输入能力列出来，再看中间是否经过 GPU 转换，通常比直接怀疑相机或解码器更快。如果只有某一层偏色，优先怀疑该层的 dataspace 或 color transform，而不是整条显示管线。",
      },
      {
        type: "p",
        text: "gralloc 的实现在 Treble 之后被收进 vendor：从 gralloc HAL 到 gralloc mapper，接口几经变化，但「分配者声明用途、消费者校验能力」这条契约没变。HWC 会检查每个图层的 format、modifier、缩放比例与混合模式，只要有一项不支持，就把该图层标记为 client composition，回退到 GPU 用 RenderEngine 画进一个中间 buffer。回退本身不是错误，但它把像素从各图层搬到 GPU 再写回，带宽与功耗都会上升，图层多时很容易错过 vsync。于是「为什么多了个悬浮窗就掉帧」有了具体解释：不是悬浮窗本身重，而是它让原本可以硬叠加的图层组合失去了 HWC 的直通能力。优化合成成本，先看图层数与格式，再谈 GPU 性能。",
      },
      {
        type: "table",
        headers: ["对象", "拥有者", "关键状态", "观察点"],
        rows: [
          ["Layer", "SurfaceFlinger", "Z 序、裁剪、变换、可见性", "dumpsys SurfaceFlinger 的图层列表"],
          ["BufferSlot", "BufferQueue", "FREE / DEQUEUED / QUEUED / ACQUIRED", "trace 里的 dequeue、queue、acquire"],
          ["GraphicBuffer", "gralloc", "格式、usage、stride、modifier", "分配失败日志与 HWC 能力"],
          ["Fence", "生产者 / 消费者 / 显示", "acquire、release、present", "trace 中的 fence 等待"],
        ],
      },
      {
        type: "h",
        text: "vsync、合成决策与呈现",
      },
      {
        type: "p",
        text: "SurfaceFlinger 的节奏由 vsync 驱动。显示驱动上报硬件 vsync 后，vsync 分发组件（早期常称 DispSync，新版本内部有重构）按配置的相位生成两路事件：一路给合成，一路通过 DisplayEventReceiver 给应用。相位差的存在是为了让应用先画完，合成再接手；如果两路完全重合，应用和合成会争同一段时间。刷新率变化时，vsync 周期与相位都会重新计算，固定按 16.6 ms 估算帧预算在高刷设备上必然失真。合成线程在每个 vsync 醒来后做三件事：latch 新事务、向 HWC 发起 validate、根据返回的合成类型决定哪些图层走 device、哪些走 client。validate 不是纯查询，它可能触发 HWC 内部的资源重配，因此频繁改变图层属性会让合成路径变得不稳定。",
      },
      {
        type: "p",
        text: "HWC 的 present 返回一个 present fence，表示「这块最终画面什么时候真正出现在面板上」。从 queueBuffer 到 present fence signal 之间，可能隔着应用 GPU 完成、合成、显示控制器扫描三段等待。任何一段的 fence 延迟都会体现在用户感知的「跟手性」上，而不是帧率上：帧率可能仍是满的，但触摸到画面的时间变长了。三缓冲在这里的作用是让生产端不必等上一帧被显示完，代价是队列里可能积压两帧。对游戏、手写、云游戏这类场景，减少缓冲与压缩单帧 GPU 时间是同一件事的两面；对视频播放，适当增加缓冲反而能吸收解码抖动。判断标准不是「缓冲越多越流畅」，而是「延迟预算内能否稳定出帧」。present fence 还能反过来验证优化是否生效：如果应用侧缩短了帧时间，但 fence 的时刻没变，说明瓶颈已经转移到合成或显示。",
      },
      {
        type: "code",
        title: "抓取包含合成与 fence 的系统 trace",
        language: "bash",
        code: `# 抓 8 秒 trace，覆盖图形、调度、频率与显示事件
adb shell perfetto -o /data/misc/perfetto-traces/sf.pftrace -t 8s gfx view sched freq binder_driver

# 拉回后在 Perfetto UI 里看 SurfaceFlinger 的 composite 切片、
# HWC present fence 与应用的 dequeueBuffer 等待
adb pull /data/misc/perfetto-traces/sf.pftrace`,
      },
      {
        type: "p",
        text: "实际排查时，先分清「没有新帧」与「有新帧但没显示」。前者看应用是否在等 dequeue、是否被主线程阻塞、是否根本没有 queueBuffer；后者看 SurfaceFlinger 是否 latch 了事务、HWC 是否把图层标成 client、present fence 是否延迟。dumpsys SurfaceFlinger 能看到图层数量与合成统计，Perfetto 能把 dequeue、queue、acquire、present 串到同一条时间轴，两者对照才不会把「合成慢」误判成「应用慢」。另一个常见误判是只看平均帧率：偶发的长帧会被平均值抹平，而用户恰恰对那几帧最敏感。统计要按 vsync 序号对齐，并记录刷新率与屏幕状态，否则跨设备、跨场景的数字不可比。dumpsys 给的是某一刻的快照，trace 给的是时间段，两者不能互相替代。",
      },
      {
        type: "list",
        items: [
          "dequeue 长时间等待：生产端被上一次 GPU 提交或主线程阻塞拖住，先看 RenderThread 与 fence。",
          "queue 成功但屏幕没变：检查 Layer 可见性、alpha、裁剪与事务是否真的被 apply。",
          "HWC 回退 client：图层数、格式、缩放与混合模式超出直通能力，优先减少图层与特效。",
          "present fence 延迟：显示驱动或面板侧问题，应用侧优化无效，换设备或换模式验证。",
          "周期性重复帧：缓冲数量与消费节奏不匹配，结合 FrameTimeline 判断是供给还是呈现。",
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "三缓冲不是免费的",
        text: "多一块 buffer 让生产不必等消费，但也让触摸到显示多了一帧左右的延迟。游戏、手写、云桌面这类对跟手性敏感的场景，应该先压缩单帧时间，再考虑缓冲数量；把抖动藏进队列，用户会以「操作发涩」的形式感知到。反过来，缓冲很少仍掉帧，说明瓶颈在生产端，继续加缓冲只会更糟。",
      },
    ],
    interview: [
      {
        q: "BufferQueue 的 dequeue、queue、acquire、release 各自解决什么问题？",
        level: "高频",
        a: "dequeue 从空闲槽位里取一块可写 buffer，队列没有空位时生产者会等待，这是背压的起点。queue 把画好的 buffer 连同 acquire fence 交回队列，表示 GPU 写完时 fence 会 signal。acquire 由消费者取走，合成或显示必须等 acquire fence；release 则在消费完成后归还槽位。四步的核心是所有权转移与 fence 同步，任何一步的等待都会以 dequeue 阻塞或 present 延迟的形式出现。",
      },
      {
        q: "三缓冲为什么能减少掉帧？代价是什么？",
        level: "高频",
        a: "当 SurfaceFlinger 或 GPU 偶尔慢一拍时，生产者还能往第三块 buffer 里画，不必立刻停下来等 dequeue，短时抖动被队列吸收，不会直接变成丢帧。代价是端到端延迟增加，触摸到屏幕变化可能晚一到两帧，高刷设备上更明显。缓冲数量本质是在平滑与跟手之间做取舍，不是越多越好。判断依据是 trace 里 dequeue 等待的比例，而不是帧率数字。",
      },
      {
        q: "HWC 什么时候会把图层退回 GPU 合成？",
        level: "进阶",
        a: "HWC 在 validate 阶段检查每个图层的格式、modifier、缩放、旋转、混合模式、图层数量与显示能力，任何一项超出直通支持就会把该层标记为 client composition。需要圆角、模糊、阴影或非标准混合时，也常因硬件叠加无法表达而回退。带保护的视频与 HDR 内容还有额外的格式与安全通道约束。回退后由 RenderEngine 用 GPU 画进中间 buffer，带宽、功耗与延迟都会上升，图层多时最容易错过 vsync。",
      },
      {
        q: "gralloc 的 usage flag 与 dataspace 为什么会引发偏色或黑屏？",
        level: "进阶",
        a: "usage flag 描述这块 buffer 要被谁、以什么方式访问，分配器据此选择内存布局、tile 模式与压缩；如果生产者按 GPU 渲染目标分配，消费者却想直接扫描输出，能力不匹配就只能回退或失败。dataspace 描述色彩空间与传输函数，HWC 与显示管线按它做转换，标错会让画面偏色、过暗或过曝。受保护内容还会带 secure 标志，普通合成路径读不到像素，表现可能是黑屏而不是报错。排查时要把格式、modifier、dataspace 与 HWC 能力一起对照。",
      },
      {
        q: "如何判断一次掉帧是应用、SurfaceFlinger 还是显示的问题？",
        level: "系统",
        a: "先把 trace 里的 Choreographer#doFrame、DrawFrame、SF composite 与 present fence 对齐到同一个 vsync id。doFrame 或 DrawFrame 长，说明生产端没按时交；两者正常而 composite 晚，查图层数与 HWC 回退；composite 正常而 present fence 晚，问题在显示驱动或面板。再用 dumpsys SurfaceFlinger 看合成统计、用 gfxinfo 看应用侧长帧，三者指向同一段才下结论。缺任何一份数据，结论都只能算猜测。",
      },
      {
        q: "设计一个视频播放器加悬浮控件的场景，如何避免合成路径退化？",
        level: "系统",
        a: "先控制图层数量与格式：视频层用 HWC 支持的格式与 dataspace，控件尽量合并到同一窗口，避免每个小控件一个 Layer。其次避免让视频层参与圆角、模糊或复杂混合，这些会迫使 GPU 离屏合成。再次给视频层设置正确的 secure 与 HDR 标志，防止因格式不匹配回退。最后用 trace 验证 validate 的合成类型与 present fence，按真实设备调，而不是按旗舰机假设。",
      },
    ],
    quiz: [
      {
        q: "dequeueBuffer 在什么情况下会阻塞？",
        options: [
          "队列里没有 FREE 槽位，生产者必须等消费者归还",
          "SurfaceFlinger 没有收到 vsync",
          "HWC 正在执行 present",
          "应用主线程正在执行 measure",
        ],
        answer: 0,
        explanation:
          "dequeue 需要一块可写的空闲槽位，所有槽位都在 QUEUED 或 ACQUIRED 时只能等待。vsync、present 与 measure 会影响节奏，但不是 dequeue 阻塞的直接条件。",
      },
      {
        q: "present fence 信号表示什么？",
        options: [
          "应用的 GPU 已经写完这块 buffer",
          "最终合成画面已经真正出现在面板上",
          "BufferQueue 里出现了一个空槽位",
          "HWC 完成了 validate 阶段",
        ],
        answer: 1,
        explanation:
          "present fence 由 HWC 的 present 返回，表示最终画面被显示控制器呈现的时刻。acquire fence 才对应生产者的 GPU 写完，release fence 对应消费者归还 buffer。",
      },
      {
        q: "关于三缓冲，下面哪句正确？",
        options: [
          "它让端到端延迟变小",
          "它能保证 HWC 永远走硬件合成",
          "它用额外的延迟换取对短时抖动的吸收",
          "它让 dequeueBuffer 永远不会阻塞",
        ],
        answer: 2,
        explanation:
          "三缓冲让生产端在消费端偶尔慢一拍时继续出帧，平滑性提升，但队列里可能积压，触摸到显示的延迟增加。它不改变 HWC 的合成能力，也不能消除所有 dequeue 等待。",
      },
    ],
  },
  {
    id: "input-system",
    domainId: "framework",
    module: "渲染与输入",
    title: "输入系统：从 evdev 到 InputChannel 的分发与超时",
    subtitle: "InputReader 的采样、InputDispatcher 的队列与焦点、ANR 的 5 秒窗口如何共同决定一次点击。",
    minutes: 48,
    difficulty: 3,
    tags: ["InputManagerService", "InputReader", "InputDispatcher", "InputChannel", "ANR"],
    keyPoints: [
      "输入是一条带背压的流水线：InputReader 采集、InputDispatcher 命中与派发、InputChannel 传输、应用主线程消费，任何一段阻塞都会改变结果。",
      "事件发给哪个窗口由 WMS 维护的 input window 列表决定，焦点窗口与触摸命中是两套规则，touch modal 会吞掉区域外触摸。",
      "InputChannel 是一对 socketpair，dispatcher 发出事件后会等应用回 finish，超时未回执即判定输入 ANR。",
      "touch mode 决定触摸设备上焦点是否存在，它解释了「触摸后焦点框消失」与「遥控器点不动」的差异。",
      "注入事件不是普通 API：INJECT_EVENTS 是签名级权限，注入路径同样受命中、权限与超时约束。",
    ],
    sections: [
      {
        type: "p",
        text: "输入系统的核心不是「把触摸坐标发给应用」，而是在正确的时间把事件交给正确的窗口，并且在应用不接招时给出可解释的失败。设备节点、InputReader、InputDispatcher、WMS 的窗口信息、应用主线程，这五段各自有队列与超时；任何一段的阻塞都会以「点不动」「滑不动」「ANR」的形式冒出来，但根因完全不同。把输入当成一条带背压的流水线，而不是一次函数调用，才能解释为什么同一个点击在不同窗口、不同前台状态下表现不一致。下面按采集、命中、派发、消费、超时五段拆开，每段给出可观察的信号与常见的误判。判断责任方时，先看事件有没有目标，再看目标有没有回执，最后才看回执为什么迟到。",
      },
      {
        type: "h",
        text: "从 evdev 到事件对象",
      },
      {
        type: "p",
        text: "InputReader 通过 EventHub 用 epoll 监听 /dev/input 下的字符设备，读到的是一串 evdev 事件：type、code、value 与内核时间戳。它先按设备能力做分类，键盘、触摸屏、鼠标、手柄、手写笔各有自己的 mapper；触摸屏还要读 ABS_MT 系列多点协议，把原始触点组装成带 pointer id 的轨迹。原始事件会经过校准、量程映射、去抖与掌压抑制，再被合成为 KeyEvent、MotionEvent。这个阶段决定了「采样点」与「上报点」不是一回事：硬件可能 240 Hz 采样，系统会在短时间窗内批量上报，应用收到的点数是两者折中的结果。时间戳统一使用内核的单调时钟，和 SystemClock.uptimeMillis 同源，所以端到端延迟可以直接相减，但要注意批处理带来的偏移。采样率与上报节奏不一致时，手势的速度估计会出现偏差，这也是同一手势在不同刷新率设备上手感不同的原因之一。如果 getevent 能看到事件而应用完全收不到，问题通常在命中或通道，而不是采样。",
      },
      {
        type: "p",
        text: "设备能力还会影响事件语义。触摸屏没有悬停时，Move 事件只在按下后产生；带悬停的手写笔会先来 HOVER_MOVE，再在落笔时切到 TOUCH；鼠标有独立的按键与滚轮，触摸板则把相对位移翻译成指针移动。键盘的 key layout 由 .kl 文件描述，一个物理扫描码可能映射成多个功能；输入法、快捷键与系统手势又会消费掉一部分按键。InputReader 还会处理「设备被禁用」「设备热插拔」「屏幕旋转后的坐标变换」，这些状态变化会以设备重置或 cancel 事件的形式传到应用，处理不当就会出现「旋转后触摸偏移」或「手势卡在半截」。这也是为什么模拟点击与真实手指在边界条件下行为不同。",
      },
      {
        type: "code",
        title: "看原始事件、设备能力与焦点状态",
        language: "bash",
        code: `# 看原始事件：type/code/value 与内核时间戳，确认硬件是否真的在上报
adb shell getevent -lt /dev/input/event2

# 设备列表、当前焦点窗口与未完成事件
adb shell dumpsys input | grep -E -A 8 "Input Devices|FocusedWindow|PendingEvent"

# 模拟一次点击（需要 shell 权限；普通应用无法直接注入）
adb shell input tap 540 1200`,
      },
      {
        type: "h",
        text: "焦点、touch mode 与窗口命中",
      },
      {
        type: "p",
        text: "InputDispatcher 不自己决定「谁该收到事件」，它消费 WMS 维护的 input window 列表：每个窗口有 frame、touchable region、是否可获焦点、是否 touch modal、属于哪个 display。命中顺序按 Z 序从上到下，第一个包含触点且可触摸的窗口获胜；如果窗口是 touch modal，区域外的触摸也会被它吞掉。焦点窗口则是另一套规则：可获焦点的窗口里 Z 序最高的那个，按键、轨迹球与部分无障碍事件都发给它。焦点变化不是瞬间完成的，WMS 会在窗口切换时安排一个过渡，InputDispatcher 收到新的焦点信息后才会改派；这段窗口期里的事件可能落到旧窗口，表现为「刚打开新页面时按键还作用在旧页面」。窗口的可见性与 alpha 也会参与命中，不可见窗口一般不会成为输入目标，但透明 overlay 仍可能抢走触摸。",
      },
      {
        type: "p",
        text: "touch mode 是 Android 为「触摸设备没有指针」设计的状态：用户触摸了不可获焦点的区域后，系统进入 touch mode，焦点被清空，View 的 selected 与 pressed 状态按触摸语义处理；一旦用方向键或键盘操作，又退出 touch mode 并恢复焦点。它解释了为什么「用遥控器时第一个按钮有焦点、用触摸后焦点框消失」，也解释了为什么某些 View 在触摸后不再响应按键。焦点与 touch mode 都由 WMS 与 ViewRootImpl 协同维护，应用侧只能通过 requestFocus、clearFocus 与 focusable 属性影响，不能直接改系统状态。做 TV、车机与多输入设备适配时，必须把这条状态机考虑进去，否则会出现「遥控器点不动」但触摸正常的怪现象。Android 10 起，手势导航通过 exclusion rect 与应用协商屏幕边缘区域，应用可以把关键控件排除在系统手势之外。",
      },
      {
        type: "table",
        headers: ["阶段", "所在位置", "队列与超时", "典型信号"],
        rows: [
          ["采集", "InputReader 线程", "evdev 读取，短时间窗批量", "getevent 有事件，应用没收到"],
          ["命中", "InputDispatcher 与 WMS", "input window 列表", "FocusedWindow 为空或错误"],
          ["派发", "InputChannel socketpair", "等待应用 finish 回执", "PendingEvent 长时间不消失"],
          ["消费", "应用主线程 Looper", "主线程消息队列", "traces 停在 binder、IO 或锁"],
          ["超时", "InputDispatcher", "约 5 秒", "ANR: Input dispatching timed out"],
        ],
      },
      {
        type: "h",
        text: "InputChannel、ANR 与事件注入",
      },
      {
        type: "p",
        text: "命中之后，InputDispatcher 把事件写入与该窗口关联的 InputChannel：一对 socketpair，一端在 system_server，一端在应用进程。应用侧的 InputEventReceiver 在主线程 Looper 上读出事件，分发给 ViewRootImpl，再沿 View 树走到具体的 View。这不是「发出去就完事」：dispatcher 会等应用回一个 finish 信号，确认这一批事件处理完，才继续发下一批。应用主线程被阻塞时，finish 回不来，dispatcher 的等待队列越来越长，超过阈值就判定输入 ANR。阈值通常是 5 秒，但不同事件类型与系统版本会有差异；关键不是记住数字，而是理解「ANR 是 dispatcher 等不到回执」，而不是「应用一定崩溃了」。如果 traces 显示主线程停在某个 binder 调用上，还要继续查对端服务是否卡住，因为 dispatcher 等的是应用回执，而应用可能正在等别人。此时看 traces 只能看到「在等」，还要顺着 binder 对端继续查，否则容易停在错误的进程。",
      },
      {
        type: "p",
        text: "事件注入是另一条路径。adb shell input、无障碍服务、测试框架都通过 InputManager.injectInputEvent 把事件送进 dispatcher，注入的事件同样要经过命中、派发与超时，只是来源标记不同。普通应用没有 INJECT_EVENTS 权限，试图用反射或隐藏 API 注入，在 SELinux 与签名校验面前通常只会失败；系统应用也要受组件导出与权限约束。注入事件的 uid、pid 与 deviceId 会被记录，用于审计与权限判定。做自动化测试时，注入点击与真实触摸的差异主要在时间戳、压力值与 source，某些依赖真实触摸的手势识别会因此表现不同。不要把注入当成绕过输入系统的捷径，它只是换了一个生产者。",
      },
      {
        type: "code",
        title: "ANR 现场与设备能力",
        language: "bash",
        code: `# 输入超时现场：焦点窗口、未完成事件与主线程栈
adb shell dumpsys input | grep -E -A 12 "PendingEvent|FocusedWindow"
adb shell ls /data/anr/ && adb shell cat /data/anr/traces.txt | head -80

# 查看输入设备的 source 与能力，确认手柄或手写笔是否被识别
adb shell dumpsys input | sed -n '/Input Devices/,/Input Reader State/p' | head -60`,
      },
      {
        type: "p",
        text: "线上「点击没反应」的反馈，先分清是「事件没到窗口」还是「到了但没处理」。没到窗口，看焦点窗口、touchable region、是否有 overlay 遮挡、屏幕是否处于熄屏或锁屏；到了没处理，看主线程栈、是否有同步 binder、是否在等锁、是否被 debugger 或 StrictMode 拖住。dumpsys input 的 PendingEvent 是分水岭：它长时间存在，说明应用没回 finish；它为空但用户仍觉得没反应，则更可能是视觉反馈缺失或点击区域与预期不符。再加一层：如果只有某个控件不响应，问题在 View 的 clickable、enabled 或父 View 拦截；如果整屏不响应，才往输入系统与主线程查。另外，别忽略「触摸被系统手势消费」：屏幕边缘的滑动可能先被导航手势拿走，应用收到的是 cancel 而不是 move。排查时把「事件序列」打出来，比只看最后一个坐标更有用：缺了 DOWN 或提前来了 CANCEL，往往说明窗口在过程中被移除。",
      },
      {
        type: "list",
        items: [
          "焦点窗口为空：检查窗口是否可获焦点、是否被透明 overlay 抢走、是否处于 touch mode。",
          "PendingEvent 堆积：主线程被 binder、IO、锁或长动画阻塞，先抓 traces 再谈优化。",
          "事件被 cancel：窗口移除、旋转或弹窗导致焦点切换，检查是否在 onPause 里做了重活。",
          "坐标偏移：旋转、缩放、刘海或挖孔裁切与 touchable region 不一致，用 getLocationOnScreen 对照。",
          "注入无效：缺少 INJECT_EVENTS 或被 SELinux 拒绝，先看 logcat 的 avc 与权限错误。",
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "ANR 不是「主线程慢」的同义词",
        text: "输入 ANR 的判定是 dispatcher 在阈值内没收到 finish 回执，可能是主线程阻塞，也可能是窗口切换、binder 对端卡住，甚至 debugger 暂停。只盯着主线程火焰图，会漏掉「应用在等系统服务」这一类。先把 PendingEvent、焦点窗口与 traces 三样对齐，再决定是改应用还是查系统。",
      },
    ],
    interview: [
      {
        q: "输入事件从设备到 onTouchEvent 经过了哪些线程？",
        level: "高频",
        a: "InputReader 线程从 evdev 读取原始事件，做分类、校准、多点组装与批量上报。InputDispatcher 线程按 WMS 的窗口信息命中目标，把事件写入 InputChannel。应用进程的主线程通过 Looper 上的 InputEventReceiver 读出事件，经 ViewRootImpl 分发给 View 树。至少有三段线程与一次 socketpair 传输，主线程被阻塞时 dispatcher 等不到 finish，超时后触发输入 ANR。",
      },
      {
        q: "InputDispatcher 如何决定事件发给哪个窗口？",
        level: "高频",
        a: "它消费 WMS 维护的 input window 列表，按 Z 序从上到下找第一个包含触点且可触摸的窗口。窗口的 touchable region、是否 touch modal、是否可见、属于哪个 display 都会参与判断。按键等非触摸事件走焦点窗口规则，而不是触点命中。焦点窗口变化由 WMS 推动，dispatcher 在收到新的窗口信息后才改派。",
      },
      {
        q: "touch mode 是什么，为什么触摸后焦点会消失？",
        level: "进阶",
        a: "touch mode 表示用户正在用触摸而不是方向键操作设备。触摸到不可获焦点的区域后，系统进入 touch mode 并清空焦点，View 的选中与按压状态改用触摸语义。这样做的目的是避免触摸时出现无意义的焦点框，也避免按键事件被误发给某个隐藏的焦点。一旦用户按方向键或键盘，系统退出 touch mode 并恢复焦点。它是一套系统级状态机，应用只能间接影响。",
      },
      {
        q: "输入 ANR 的判定条件是什么？有哪些常见误判？",
        level: "进阶",
        a: "dispatcher 发出事件后等待应用回 finish 回执，超过阈值（通常约 5 秒）就判定输入分发超时。常见误判是把它等同于「主线程代码慢」：窗口切换、同步 binder、debugger 暂停、甚至系统服务卡住都会让回执迟到。还要区分「事件没到窗口」与「到了没处理」，前者看焦点与命中，后者才看主线程栈。只有把 PendingEvent 与 traces 对齐，才能确定责任方。",
      },
      {
        q: "如何排查「只有某个页面点不动」？",
        level: "系统",
        a: "先确认是整个屏幕还是单个控件：只有控件不响应，查 clickable、enabled、父 View 的 onInterceptTouchEvent 与透明遮挡。整页不响应，查焦点窗口、touchable region、是否有 overlay 或对话框，以及该页面是否在主线程做了同步 IO。用 dumpsys input 看 PendingEvent 是否堆积，用 traces 看主线程停在何处。若事件能到但无视觉反馈，检查点击态与动画是否被禁用，而不是继续怀疑输入系统。",
      },
      {
        q: "事件注入与真实触摸有什么差异，自动化测试要注意什么？",
        level: "系统",
        a: "注入事件由 InputManager.injectInputEvent 进入 dispatcher，来源标记、时间戳与压力值都与真实设备不同，某些手势识别会因此表现不一致。注入需要 INJECT_EVENTS 权限，普通应用无法直接使用，测试框架通常借助 shell 或 instrument 权限。注入同样受命中、焦点与超时约束，不会绕过窗口系统。做自动化时应尽量用真实坐标与时间间隔，并对结果做容错，不要把注入失败当成功能失败。",
      },
    ],
    quiz: [
      {
        q: "InputChannel 的底层通信机制是什么？",
        options: [
          "一对 socketpair",
          "共享内存加信号量",
          "Binder 驱动直接回调",
          "管道加 epoll",
        ],
        answer: 0,
        explanation:
          "InputChannel 在创建时基于 socketpair，两端分别位于 system_server 与应用进程。事件写入后由应用侧的 InputEventReceiver 读出，finish 回执也走这条通道。",
      },
      {
        q: "dumpsys input 里 PendingEvent 长时间存在，最可能说明什么？",
        options: [
          "设备驱动没有上报事件",
          "应用没有回 finish 回执",
          "HWC 合成超时",
          "窗口没有申请焦点",
        ],
        answer: 1,
        explanation:
          "PendingEvent 表示 dispatcher 已发出、仍在等待应用完成的事件。它长期存在说明应用主线程没有处理完并回执，继续查 traces 里的主线程栈。驱动问题会表现为根本没有事件。",
      },
      {
        q: "关于 touch mode，下面哪句正确？",
        options: [
          "它会让所有窗口都失去触摸能力",
          "它由应用通过 setTouchMode 直接开启",
          "它表示用户用触摸操作，系统会清空焦点",
          "它只在有物理键盘时生效",
        ],
        answer: 2,
        explanation:
          "touch mode 是系统根据输入方式维护的状态，触摸不可获焦点区域后进入并清空焦点，使用方向键或键盘后退出。应用不能直接设置它，它也不影响触摸命中本身。",
      },
    ],
  },
  {
    id: "frame-jank",
    domainId: "framework",
    module: "渲染与输入",
    title: "掉帧归因：Choreographer、HWUI 与 FrameTimeline 的证据链",
    subtitle: "把「卡了一下」拆成应用、RenderThread、合成与显示四段可测量的时间。",
    minutes: 50,
    difficulty: 3,
    tags: ["Choreographer", "RenderThread", "HWUI", "FrameTimeline", "Perfetto"],
    keyPoints: [
      "一帧的预算等于 vsync 周期，60 Hz 约 16.6 ms，120 Hz 约 8.3 ms，可变刷新率下还会变化，不能写死阈值。",
      "Choreographer 按 input、animation、insets animation、traversal、commit 的顺序执行回调，前一段超时会挤占后一段。",
      "HWUI 把绘制命令录进 RenderNode，RenderThread 负责 GPU 提交，主线程与渲染线程的耗时必须分开看。",
      "FrameTimeline 把一帧的截止时间分给应用、SurfaceFlinger 与显示，jank 类型比「平均帧率」更能说明责任方。",
      "线上监控应看长帧比例与 P95/P99，而不是平均值；采样要带场景、机型与刷新率，否则数字不可比。",
    ],
    sections: [
      {
        type: "p",
        text: "「卡了一下」是最难复现也最容易被误诊的一类问题：用户说的是感受，日志给的是时间，中间隔着应用主线程、RenderThread、SurfaceFlinger 与显示四段流水线。要把它变成可讨论的工程问题，必须把「卡」翻译成「哪一帧、错过了谁的截止时间、当时哪段在等」。Choreographer 给出帧的起点，HWUI 给出应用侧的工作分解，FrameTimeline 给出系统侧的截止时间归属，Perfetto 把三者放到同一条时间轴。缺任何一块，结论都只能靠猜。下面按「一帧怎么开始、应用怎么画、系统怎么判、工具怎么证」四步展开。为了让结论可复现，下文提到的每个信号都尽量落到具体的 trace 切片或系统字段上，而不是停留在「感觉慢了」。测量之前先统一时间基：应用侧用 frameTimeNanos，系统侧用 vsync id，两者不要混用墙钟。另一个常见错误是拿应用帧的开始时间直接对比合成帧的结束时间，忽略了它们属于不同的 vsync 周期。",
      },
      {
        type: "h",
        text: "Choreographer 与帧预算",
      },
      {
        type: "p",
        text: "Choreographer 是应用侧的帧调度器。它通过 DisplayEventReceiver 订阅 vsync，收到后在一个 doFrame 里按 input、animation、insets animation、traversal、commit 的顺序执行回调。这个顺序把「输入改变状态、动画改变属性、布局测量、绘制提交」串成一条因果链；任何一段超时，后面的段就被挤到下一帧。frameTimeNanos 是这一帧的 vsync 时间，不是回调实际执行的时刻，所以用它算帧间隔比用 System.nanoTime 更稳。帧预算等于 vsync 周期：60 Hz 约 16.6 ms，120 Hz 约 8.3 ms，可变刷新率下还会变。把 16.6 写死成阈值，在高刷设备上会系统性低估卡顿。另外，doFrame 的耗时统计要把回调里主动 post 的任务算进去，否则会把业务自己塞进同一帧的工作漏掉。Choreographer 的回调是串行的，若在 doFrame 里做了超过预算的事，后续帧会被连续推迟，形成一段可见的卡顿而不是单帧抖动。",
      },
      {
        type: "p",
        text: "Choreographer 只负责「什么时候开始」，不负责「画多久」。真正决定这一帧能否按时交出去的是主线程与 RenderThread 的工作量：measure 与 layout 的复杂度、View 树深度、无效重绘、纹理上传、shader 编译、GPU 的实际执行时间。主线程上的同步 binder、IO、锁等待会直接吃掉预算；RenderThread 上的 GPU 提交与纹理操作则可能让帧在 swapBuffers 处排队。两者都不出现在对方的火焰图里，所以「主线程很快但就是卡」并不矛盾。分析时要同时看 UI 线程与 RenderThread 的切片，并把 GPU 完成时间与 vsync 对齐。如果主线程与 RenderThread 都不长，却仍然错过截止时间，就要怀疑 vsync 相位、合成排队或显示侧的 present 延迟，而不是继续在应用代码里找。",
      },
      {
        type: "code",
        title: "用 FrameMetrics 采集每帧的分解耗时",
        language: "java",
        code: `window.addOnFrameMetricsAvailableListener((w, metrics, dropCount) -> {
    long totalNs = metrics.getMetric(FrameMetrics.TOTAL_DURATION);
    long drawNs = metrics.getMetric(FrameMetrics.DRAW_DURATION);
    long syncNs = metrics.getMetric(FrameMetrics.SYNC_DURATION);
    long swapNs = metrics.getMetric(FrameMetrics.SWAP_BUFFERS_DURATION);
    if (totalNs > 24_000_000L) {
        Log.w("FrameStats", "total=" + totalNs / 1e6
                + " draw=" + drawNs / 1e6
                + " sync=" + syncNs / 1e6
                + " swap=" + swapNs / 1e6);
    }
}, new Handler(Looper.getMainLooper()));`,
      },
      {
        type: "h",
        text: "HWUI 的绘制流水线",
      },
      {
        type: "p",
        text: "硬件加速开启后，View.draw 并不是立刻调 GPU，而是把绘制命令录进 RenderNode，形成一棵 DisplayList 树。UI 线程在 syncAndDrawFrame 时把这棵树同步给 RenderThread，后者用独立的 EGL 上下文做真正的绘制、上传纹理、编译 shader，最后 swapBuffers 把结果交给 BLASTBufferQueue。这样拆分让 UI 线程被短暂阻塞时，已经录制的属性动画仍能由 RenderNodeAnimator 在 RenderThread 上继续推进。代价是诊断变复杂：GPU 侧的开销不在主线程，纹理与 shader 的首次使用又常常发生在最不该发生的时刻。首次进入页面时的卡顿，很多不是布局慢，而是 shader 编译与大纹理上传挤在首帧。把耗时的初始化提前到页面进入前，或者用占位内容错峰，往往比微调绘制代码更有效。RenderThread 从 Android 5.0 引入硬件加速绘制起就是独立线程；如果同一段绘制代码在 A 机型正常、B 机型卡顿，优先比较 GPU 与 HWC 能力，而不是先改代码。纹理格式与采样方式也会影响 GPU 成本，半透明大图与高分辨率阴影在低端机上尤其昂贵。",
      },
      {
        type: "p",
        text: "RenderNode 的复用与失效也影响帧率。每次 invalidate 会标记需要重绘的节点，HWUI 只重新录制受影响的分支；如果整个根节点被标记，整棵树都要重录。过度绘制不会直接让 UI 线程变慢，但会增加 GPU 的填充率压力，在低端机上表现为 RenderThread 的 DrawFrame 变长。圆角、阴影、模糊与混合模式会触发额外的离屏渲染或高级混合，HWC 往往无法直通，合成成本随之上升。优化的顺序应该是：先减少无效重绘与层级，再处理过度绘制与特效，最后才考虑换渲染后端。",
      },
      {
        type: "table",
        headers: ["归因", "时间轴特征", "关键指标", "常见原因"],
        rows: [
          ["应用主线程", "doFrame 超时，traversal 拉长", "Draw、Measure、Layout 时长", "层级深、同步 IO、锁、binder"],
          ["RenderThread 与 GPU", "主线程空闲但 DrawFrame 长", "GPU 完成时间、shader 编译", "过度绘制、大纹理、复杂混合"],
          ["SurfaceFlinger", "多图层同时错过", "SF CPU 与 GPU deadline", "图层多、回退 client 合成"],
          ["显示", "固定节奏的顿挫", "present fence 延迟", "面板或驱动、VRR 切换"],
        ],
      },
      {
        type: "h",
        text: "jank 分类与证据链",
      },
      {
        type: "p",
        text: "FrameTimeline 把一帧拆成应用、SurfaceFlinger 与显示三段，并给每段一个截止时间。应用没在 vsync 前提交，记为 AppDeadlineMissed；合成线程没算完，记为 SurfaceFlingerCpuDeadlineMissed；GPU 合成超时，记为 SurfaceFlingerGpuDeadlineMissed；显示侧没按时呈现，记为 DisplayHAL。这个分类的价值在于把「谁的锅」变成可验证的字段，而不是靠猜。Android 11 之后 FrameTimeline 逐步成为系统级的标准时间轴，Perfetto 可以直接按 vsync id 把应用帧与合成帧关联起来。旧版本只有 gfxinfo 与 SurfaceFlinger 的时间线，精度和字段都有限，跨版本对比时要先确认口径。同一个 jank 在不同版本可能被归到相邻类型，做长期趋势时要把分类口径固定下来，否则会把统计变化当成回归。FrameTimeline 的字段在不同厂商 ROM 上可能有裁剪，拿不到时退回 gfxinfo 与 trace 手工对齐，不要假设字段一定存在。",
      },
      {
        type: "p",
        text: "看 trace 要有目的：先定位长帧，再看长帧里哪一段最长，最后看那一段在等什么。应用侧重点看 Choreographer#doFrame、measure 与 layout、DrawFrame、syncFrame、dequeueBuffer；系统侧看 composite、HWC present 与 fence。若 doFrame 很长而 DrawFrame 正常，问题在 UI 线程；若 doFrame 正常但 DrawFrame 很长，问题在 GPU 或纹理；若两者都正常而帧仍然晚，问题在合成或显示。这个「两段对照」的方法能快速排除大部分误判。还要注意 trace 的采样开销与缓冲区大小，抓太久会让环形缓冲覆盖关键片段，抓太短又可能错过偶发长帧。抓取时把应用进程与 SurfaceFlinger 都包含进来，并打开 atrace 的 gfx、view、wm 分类，缺一类就可能看不到关键切片。如果 trace 里看不到 Choreographer#doFrame，先确认应用进程被包含、atrace 分类开启，再怀疑版本差异。",
      },
      {
        type: "code",
        title: "抓帧统计与系统时间线",
        language: "bash",
        code: `# 每帧的 intended vsync、完成时间与 jank 标记（字段随版本变化）
adb shell dumpsys gfxinfo com.example.app framestats | sed -n '/---PROFILEDATA---/,/---PROFILEDATA---/p' | head -30

# 抓取包含帧时间线的 trace，建议同时开 sched 与 freq 以排除限频
adb shell perfetto -o /data/misc/perfetto-traces/jank.pftrace -t 10s gfx view wm sched freq binder_driver
adb pull /data/misc/perfetto-traces/jank.pftrace`,
      },
      {
        type: "p",
        text: "线上监控不能只报平均帧率。平均值会把偶发长帧抹平，而用户对长帧的感知是非线性的：一秒钟里出现两次 100 ms 的卡顿，平均帧率可能仍然接近 60，但体验已经很差。更可用的指标是长帧比例、P95 与 P99 帧时长、每千帧的 jank 数，以及按页面与场景拆分的分布。采样本身也有成本，FrameMetrics 的回调频率高，长时间开启会带来额外开销；线上应该按场景短时采样，并做聚合后再上报。把「哪个页面、什么操作、什么机型、什么刷新率」一起带上，数据才有归因价值。如果只能上报一个指标，选长帧率而不是平均帧率；它更接近用户真正感知到的那部分体验。上报时把样本量与置信区间一起带上，避免几十帧的小样本得出夸张结论。线上采样还要避开启动与卸载阶段，否则会把一次性初始化成本混进日常帧率。",
      },
      {
        type: "list",
        items: [
          "先看长帧发生在进入页面、滑动、点击还是空闲，场景决定了可疑的代码路径。",
          "对照 UI 线程与 RenderThread：谁长查谁，两个都短就查合成与显示。",
          "检查 GPU 频率与 CPU 调度，限频会把「代码没变」的版本拖成卡顿。",
          "确认刷新率与 VRR 状态，固定 16.6 ms 的阈值会误判高刷设备。",
          "用 FrameTimeline 的 jank 类型交叉验证，避免把合成问题算到应用头上。",
        ],
      },
      {
        type: "callout",
        tone: "tip",
        title: "先问「哪一帧」，再问「为什么」",
        text: "没有 vsync id 的卡顿描述几乎无法验证。抓到长帧后，先记下它的 vsync id、场景与机型，再去看这一帧的 doFrame、DrawFrame 与 present。三者对齐之后，结论才可复现；否则优化很容易变成「改了点什么，好像好了一点」。",
      },
    ],
    interview: [
      {
        q: "Choreographer 的回调顺序是什么？为什么必须是这个顺序？",
        level: "高频",
        a: "顺序是 input、animation、insets animation、traversal、commit。输入可能改变滚动位置或动画状态，动画会修改属性值，traversal 必须基于最新状态做 measure、layout 与 draw，最后 commit 把结果交出去。顺序颠倒会出现「输入处理晚于绘制」或「动画状态丢一拍」。所有回调同步跑在同一个 doFrame 里，任何一个阶段超时都会挤占后面的阶段。",
      },
      {
        q: "FrameMetrics 里的几段耗时分别说明什么？",
        level: "高频",
        a: "DRAW_DURATION 覆盖 onDraw 与 DisplayList 录制，SYNC_DURATION 是把 RenderNode 同步给 RenderThread 的时间，COMMAND_EXECUTION_DURATION 是 RenderThread 执行绘制命令的时间，SWAP_BUFFERS_DURATION 是把 buffer 交出去的时间，TOTAL_DURATION 是整帧。若 DRAW 长，查布局与绘制代码；若 SYNC 或 COMMAND 长，查纹理、shader 与 GPU 负载；若 SWAP 长，查 BufferQueue 与合成背压。分段看比只看总时长更容易定位。",
      },
      {
        q: "RenderThread 解决了什么问题，又带来了什么诊断难点？",
        level: "进阶",
        a: "UI 线程既要处理输入、生命周期与布局，又要提交绘制，任何阻塞都会让动画停摆。RenderThread 把 GPU 提交拆到独立线程，UI 线程只负责录制 DisplayList，已录制的属性动画可由 RenderNodeAnimator 继续推进。代价是状态同步复杂，GPU 侧开销不再计入主线程，只看主线程火焰图会漏掉纹理上传、shader 编译与真实的 GPU 执行。诊断时必须同时看两个线程与 GPU 完成时间。",
      },
      {
        q: "为什么平均帧率会骗人？应该看什么指标？",
        level: "进阶",
        a: "平均值会把偶发长帧抹平，一秒钟两次 100 ms 的卡顿在平均帧率上可能只表现为轻微下降，但用户感知非常明显。更有意义的是长帧比例、P95 与 P99 帧时长、每千帧 jank 数，以及按场景拆分的分布。还要记录刷新率与屏幕状态，否则 60 Hz 与 120 Hz 的数字不可比。线上采样要短时、按场景开启，避免监控本身成为开销。",
      },
      {
        q: "设计一套线上掉帧监控，你会怎么分层？",
        level: "系统",
        a: "第一层用 FrameMetrics 或 FrameTimeline 采集每帧的总时长与分段耗时，按页面与操作聚合成长帧率与分位数。第二层在灰度包上按需开启 Perfetto 或 systrace，抓取长帧前后的主线程、RenderThread、合成与调度信息。第三层把机型、刷新率、系统版本、内存压力作为维度，避免把设备差异误判成代码回归。上报要做采样与聚合，控制体积与隐私。最后用同一套 vsync 口径对齐端与端，确保结论可复现。",
      },
      {
        q: "高刷与可变刷新率设备上，帧率优化要注意什么？",
        level: "系统",
        a: "帧预算从 16.6 ms 缩到 8.3 ms，原本「刚好 16 ms」的逻辑会直接掉帧，不能把 16 ms 当常量写进判断。VRR 下帧间隔并不稳定，用固定阈值统计 jank 会误报，应以 FrameTimeline 的截止时间为准。优化时优先削掉长尾帧，而不是把平均耗时压到极限，因为用户感知的是最慢的那几帧。还要验证应用是否真的跑在目标刷新率上，有时系统会把应用限制在 60 Hz。",
      },
    ],
    quiz: [
      {
        q: "Choreographer 在同一个 doFrame 中，哪个回调最先执行？",
        options: [
          "CALLBACK_TRAVERSAL",
          "CALLBACK_ANIMATION",
          "CALLBACK_INPUT",
          "CALLBACK_COMMIT",
        ],
        answer: 2,
        explanation:
          "顺序是 INPUT、ANIMATION、INSETS_ANIMATION、TRAVERSAL、COMMIT。输入先到，动画与布局才能基于最新的触摸状态计算；commit 最后，把这一帧交出去。",
      },
      {
        q: "应用主线程空闲但动画仍然卡顿，最应该先看哪里？",
        options: [
          "PackageManager 的扫描日志",
          "RenderThread 的绘制与 GPU 提交",
          "Activity 的生命周期回调",
          "Binder 线程池大小",
        ],
        answer: 1,
        explanation:
          "主线程只负责录制 DisplayList，真正的绘制与 GPU 提交在 RenderThread。主线程空闲而画面卡，瓶颈通常在 RenderThread、GPU 或合成侧，应看 DrawFrame 时长、shader 编译与图层合成方式。",
      },
      {
        q: "FrameTimeline 中的 AppDeadlineMissed 说明什么？",
        options: [
          "显示驱动没有按时呈现",
          "应用没有在 vsync 截止前提交这一帧",
          "HWC 回退到了 GPU 合成",
          "BufferQueue 没有空闲槽位",
        ],
        answer: 1,
        explanation:
          "AppDeadlineMissed 表示应用侧没能在该帧的截止时间前完成并提交。SurfaceFlinger 的 CPU 或 GPU 超时、DisplayHAL 延迟各有独立的类型，不能混为一谈。",
      },
    ],
  },
  {
    id: "art-classloading-jit",
    domainId: "framework",
    module: "运行时与安全",
    title: "ART 运行时：dex 到 oat、类加载与 JIT 的协作",
    subtitle: "一个类从 APK 里的字节码变成可执行代码，中间经过谁、留下什么产物。",
    minutes: 52,
    difficulty: 3,
    tags: ["ART", "dex2oat", "ClassLoader", "JIT", "JVMTI"],
    keyPoints: [
      "dex 是字节码与元数据，vdex 保存 dex 副本与校验信息，oat 是带 quick code 的 ELF 容器，三层产物版本必须匹配。",
      "PathClassLoader 加载已安装 APK，DexClassLoader 支持动态路径，双亲委派决定查找顺序，也决定了插件化为何要打破它。",
      "dex2oat 的 compiler filter 从 verify 到 speed 逐级加深，speed-profile 按 profile 编译热点，未覆盖路径由 JIT 与解释器兜底。",
      "JIT 把热点方法编进 code cache 并写回 profile，GC 与编译线程争抢 CPU，暂停是否致卡要看它与帧时间线是否重合。",
      "JVMTI 只对可调试进程开放，native crash 走 debuggerd 与 tombstone，符号化依赖未剥离的 so 与匹配的 build-id。",
    ],
    sections: [
      {
        type: "p",
        text: "ART 把 Java 字节码变成可执行代码的过程，不是一个瞬间，而是一串可以被观察、也可以被破坏的状态：dex 里的字节码、vdex 里的校验结果、oat 里的编译代码、运行时 profile 里的热点、JIT code cache 里的临时产物。类加载器决定「去哪找类」，编译器决定「找完之后编不编」，GC 决定「什么时候停下来」。理解这三者的协作，才能解释为什么同一个 APK 在安装后第一次启动、后台 dexopt 之后、以及系统 OTA 之后表现不同。下面沿着「产物、加载、编译、诊断」四条线展开，重点放在可验证的机制与常见误判。先建立「产物在哪、谁在编译、运行时在等什么」这三个问题，再去谈优化，顺序反过来很容易把编译问题当成代码问题。还有一个容易忽略的维度是存储：oat 与 vdex 占用的空间会影响低存储设备的 dexopt 策略，进而反过来影响启动。",
      },
      {
        type: "h",
        text: "dex、vdex 与 oat：三层产物",
      },
      {
        type: "p",
        text: "APK 里的 classes.dex 是 Dalvik 字节码与元数据，方法体是寄存器式指令，常量池、类型与注解都在里面。multidex 把类拆到多个 dex，主 dex 要覆盖启动必需类，否则会在启动路径上抛 ClassNotFoundException 或 NoClassDefFoundError。安装时 PackageManagerService 触发 dexopt，dex2oat 读取 dex，做校验与方法编译，产出 vdex 与 oat。vdex 保存 dex 的副本与校验信息，让后续启动不必重新验证；oat 是一个 ELF 容器，里面是编译后的 quick code、方法元数据与指向 vdex 的引用。vdex 从 Android 8 起成为标准产物，之前的版本更多依赖 oat 与 dex 自身的校验。ART 加载类时先映射 oat，再按需从 vdex 取字节码解释执行或走 JIT。三层产物的版本必须匹配，OTA 或应用更新会让旧的 oat 失效，系统在后台重新编译，这解释了「更新后头几天特别卡」。查看产物时不要只看文件是否存在，还要看它是否与当前 dex 校验和、ART 版本匹配；存在但失效的 oat 比没有更迷惑人。如果设备存储紧张，系统可能推迟或跳过 dexopt，表现是「编译状态显示已编译，但运行仍在解释」，要看当时的存储与电量策略。",
      },
      {
        type: "p",
        text: "编译产物不是永久有效。应用的 profile 会随使用变化，dex2oat 可能在空闲或充电时按新 profile 重编；系统 OTA 会更换 boot image 与 ART 版本，旧的 oat 因校验和不匹配被丢弃；多用户、卸载重装、清数据都会重建。pm compile 可以手动触发，cmd package compile 是较新的入口，两者在不同版本上行为略有差异。调试时看到「昨天还快，今天变慢」，先查编译状态与 profile，而不是先怀疑代码。另一个常见现象是 debug 包默认关闭部分优化，用 debug 包测启动会低估线上表现；反过来，强制 speed 编译又会掩盖真实的首启成本。如果同一个包在不同用户下表现不同，先确认每个用户的 profile 与编译状态是独立的，别拿一个用户的 warm 状态去解释另一个用户的 cold 启动。",
      },
      {
        type: "code",
        title: "查看编译状态并手动触发按 profile 编译",
        language: "bash",
        code: `# 查看某个包的编译状态与产物路径（字段随版本变化）
adb shell dumpsys package dexopt | grep -A 5 com.example.app

# 手动按 profile 编译，验证「编译后是否变快」
adb shell cmd package compile -m speed-profile -f com.example.app

# 查看 oat 与 vdex 文件及架构目录
adb shell ls -l /data/app/~~*/com.example.app-*/oat/arm64/`,
      },
      {
        type: "h",
        text: "ClassLoader 与双亲委派",
      },
      {
        type: "p",
        text: "Android 的类加载从 BootClassLoader 开始，它负责 framework 的核心类；应用进程由 zygote fork 后创建 PathClassLoader，父加载器指向 BootClassLoader，dex 列表来自已安装的 APK。动态加载用 DexClassLoader 或 InMemoryDexClassLoader，可以指向任意可读路径或内存中的 dex。标准流程是「已加载、父加载器、自己找」：先查已加载的类，再委托父加载器，最后由 findClass 在自己的 dex 列表里搜索。双亲委派保证核心类不被应用的同名类替换，也保证同一个类在同一个加载器里只有一份。但 Android 的实现允许自定义 ClassLoader 覆盖 findClass，插件化框架正是借此改变查找顺序，做出类隔离与替换。判断一个类到底由谁加载，不要只看包名或 APK 路径，直接打印 ClassLoader 与 CodeSource 更可靠；同一个类名在两套加载器里完全可能是两个类型。targetSdk 34 起，动态加载的 dex 文件必须标记为只读，边下载边加载的旧做法需要改造。动态加载还要考虑 SELinux 与文件权限，路径不可读时抛出的往往不是类找不到，而是打开 dex 失败。",
      },
      {
        type: "p",
        text: "类加载的失败模式比想象中多。ClassNotFoundException 表示加载器没找到这个类，常见于 dex 缺失、混淆改名、插件未安装；NoClassDefFoundError 表示类曾经能找到但初始化失败，或者链接阶段出错；VerifyError 表示字节码没通过校验，常见于被篡改的 dex 或版本不匹配；ClassCastException 与 instanceof 失败则可能是同一个类被两个 ClassLoader 各加载了一份。排查时先打印对象的 ClassLoader 与类的来源，再确认 dex 列表与父子关系。热修复与插件化最容易踩的坑是「类在父加载器里已存在」，子加载器的同名片永远不会生效；理解委派顺序，才能设计出可预测的替换策略。修复类加载问题时，优先调整 dex 顺序与加载器边界，而不是用反射强行构造对象；后者会把问题推迟到更难复现的运行时。",
      },
      {
        type: "table",
        headers: ["ClassLoader", "加载来源", "父加载器", "典型用途"],
        rows: [
          ["BootClassLoader", "framework 核心库", "无", "系统类、预加载类"],
          ["PathClassLoader", "已安装 APK 的 dex", "BootClassLoader", "普通应用进程"],
          ["DexClassLoader", "任意路径的 dex 或 jar", "可指定", "插件、动态功能"],
          ["InMemoryDexClassLoader", "内存中的 dex", "可指定", "加壳、动态下发"],
        ],
      },
      {
        type: "h",
        text: "JIT、AOT 与 GC 的相互影响",
      },
      {
        type: "p",
        text: "dex2oat 的 compiler filter 决定编译深度：verify 只校验，quicken 做轻量指令重写，speed-profile 按 profile 编译热点，speed 全量编译。全量编译启动快但安装慢、占空间；按 profile 编译平衡了安装与首启，未覆盖的路径由 JIT 与解释器兜底。JIT 在运行时统计方法调用与循环热度，超过阈值就把方法编译进 code cache，同时把 profile 写回磁盘，供后台 dex2oat 使用。JIT 编译本身要抢 CPU，code cache 满时还会触发回收与回退解释器，表现为「用久了变慢」或「某个页面突然卡」。Baseline Profile 与 Cloud Profile 试图把常用路径提前编译，减少首次执行时的解释开销。profile 的质量取决于真实使用路径，测试脚本刷出来的热点会把编译预算花在用户根本不走的代码上，这一点在灰度包里尤其明显。如果 profile 长期不更新，speed-profile 的收益会退化，后台 dexopt 也可能因为电量与温度条件不满足而迟迟不跑。",
      },
      {
        type: "p",
        text: "GC 与编译不是两条平行线。ART 的并发复制 GC 在 region 之间搬运对象，靠 read barrier 保证 mutator 读到新地址；GC 线程与 JIT 编译线程都会抢 CPU，也都要在 safepoint 与 mutator 协作。一次 GC 的暂停可能只有几毫秒，但如果它正好落在 vsync 之前，就会实打实地掉一帧；反过来，后台 GC 再频繁，用户也可能无感。判断 GC 是否是元凶，要看 GC 日志的暂停时间、发生时刻与帧时间线是否重合，而不是只看 GC 次数。堆增长、对象分配速率与内存压力共同决定 GC 频率，减少临时对象往往比调 GC 参数更有效。如果 GC 日志显示暂停并不长，却仍与长帧重合，要检查是不是分配速率过高导致 GC 频繁打断分配线程，而不是单次暂停。还要区分 GC 暂停与 GC 并发阶段的 CPU 抢占，后者不会出现在暂停时间里，却会拉长应用线程的实际执行。",
      },
      {
        type: "code",
        title: "从 tombstone 还原 native 调用栈",
        language: "bash",
        code: `# tombstone 里的地址要配未剥离的 so 与匹配的 build-id 才能还原
adb root && adb pull /data/tombstones/tombstone_00
llvm-readelf -n libexample.so | grep -A 1 "Build ID"
llvm-symbolizer --obj=libexample.so --functions=linkage 0x1a2b4 0x1a2f0

# 整段 logcat 栈也可以交给 ndk-stack，但要保证 -sym 指向正确 ABI
adb logcat -b crash | ndk-stack -sym out/lib/arm64-v8a`,
      },
      {
        type: "p",
        text: "JVMTI 是 ART 暴露的调试与探针接口，可以挂 agent 做方法追踪、分配采样、线程与锁分析，但只对 debuggable 或可调试的进程开放，线上包默认不能用。它适合定位「谁在什么时候加载了这个类」「哪个方法在反复编译」，不适合长期常驻。native crash 的诊断则是另一条链：debuggerd 在信号发生后抓取寄存器、backtrace、maps 与 abort message，写入 tombstone；符号化需要未剥离的 .so、正确的 ABI 与匹配的 build-id。JVMTI 看到的是 Java 世界，tombstone 看到的是 native 世界，两者通过 JNI 边界关联，跨边界的问题往往要两边一起看。",
      },
      {
        type: "list",
        items: [
          "ClassNotFoundException：先查 dex 是否在加载器的列表里，再查类名与混淆映射。",
          "NoClassDefFoundError：多为静态初始化失败或链接错误，看 cause 与首次加载日志。",
          "VerifyError：dex 被篡改或版本不匹配，校验失败不会因为重试而消失。",
          "ClassCastException：同名类被两个 ClassLoader 加载，打印 loader 与来源即可确认。",
          "tombstone 只有地址：先对 build-id 与 ABI，再用未剥离的 so 符号化。",
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "符号文件要与包一起归档",
        text: "线上崩溃的地址只有在对应 build-id 的未剥离 so 上才能还原。发版时把符号与 mapping 一起归档，比出事之后重新构建可靠得多。看到「栈里只有地址」先怀疑符号，不要先怀疑 unwind 坏了。",
      },
    ],
    interview: [
      {
        q: "dex、vdex 与 oat 三者是什么关系？",
        level: "高频",
        a: "dex 是 APK 里的字节码与元数据，是类加载的原始输入。vdex 保存 dex 的副本与校验信息，避免每次启动重新验证，也保留了解释执行所需的字节码。oat 是 ELF 容器，装着编译后的 quick code、方法元数据与对 vdex 的引用。三者版本必须匹配，应用更新或 OTA 会让旧产物失效，系统在后台重新生成。",
      },
      {
        q: "双亲委派在 Android 上如何体现？插件化为什么要打破它？",
        level: "高频",
        a: "ClassLoader 加载类时先查已加载，再委托父加载器，最后由自己的 findClass 在 dex 列表里搜索。PathClassLoader 的父加载器是 BootClassLoader，所以 framework 类不会被应用的同名类替换。插件化需要让宿主或插件优先加载自己的类，于是通过自定义 ClassLoader 覆盖 findClass、调整 dex 顺序来改变委派结果。打破委派会带来类冲突与版本不一致，必须用隔离与显式版本管理兜底。",
      },
      {
        q: "speed 与 speed-profile 应该怎么选？",
        level: "进阶",
        a: "speed 在安装时全量 AOT，启动快但安装慢、占空间大，适合系统应用或对首启极敏感的场景。speed-profile 只编译 profile 覆盖的热点，安装快、包体小，未覆盖路径由 JIT 与解释器兜底，首启可能略慢。多数应用商店包使用 speed-profile，再配合 Baseline Profile 覆盖关键路径。选择时要看安装时长、存储占用、首启与日常流畅度四个指标，而不是只看启动耗时。",
      },
      {
        q: "JIT 与 AOT 如何协作？profile 在其中扮演什么角色？",
        level: "进阶",
        a: "AOT 在安装或空闲时把字节码编译成机器码，JIT 在运行时把新出现的热点方法编译进 code cache。JIT 同时把方法调用与类加载信息写回 profile，后台 dex2oat 读取 profile 做 speed-profile 编译，把热点固化到 oat。这样首启不必全量编译，常用路径又能逐步优化。profile 失效或丢失会让编译退回保守模式，表现为启动变慢。",
      },
      {
        q: "线上反馈「用久了变慢」，如何判断是不是 ART 的问题？",
        level: "系统",
        a: "先看编译状态与 profile 是否正常，排除 oat 失效、后台 dexopt 未完成或 code cache 回退解释器。再看 GC 日志的暂停时间与频率，确认是否与长帧重合，而不是只看 GC 次数。还要排除内存压力、后台任务与限频，很多「用久了变慢」其实是系统负载或热降频。最后用 Perfetto 对齐应用线程、RenderThread 与 GC 线程，确认瓶颈在运行时还是业务代码。",
      },
      {
        q: "native crash 符号化失败时，你会按什么顺序排查？",
        level: "系统",
        a: "先确认拿到的是完整 tombstone，包含 signal、fault address、backtrace 与 maps。再对 build-id，确保设备上的 so 与归档的符号是同一次构建；然后确认 ABI 目录没有拿错。若 so 被 strip，只能用导出符号与反汇编推断，精度很差，所以发版必须归档未剥离的符号。最后用 llvm-symbolizer 与 addr2line 交叉验证行号，避免内联导致的错位。",
      },
    ],
    quiz: [
      {
        q: "vdex 文件的主要作用是什么？",
        options: [
          "保存编译后的机器码与重定位信息",
          "保存 dex 副本与校验信息，避免重复验证",
          "保存应用的签名证书",
          "保存运行时的 JIT profile",
        ],
        answer: 1,
        explanation:
          "vdex 保存 dex 的副本与校验元数据，让 ART 启动时不必重新验证；机器码在 oat 里，profile 在独立文件中。三者职责不同，版本必须匹配。",
      },
      {
        q: "同一个类被两个不同的 ClassLoader 各加载一次，最可能的结果是？",
        options: [
          "两个类自动合并为一个",
          "JVM 会抛出 VerifyError",
          "强转与 instanceof 可能失败，因为它们是两个不同的类型",
          "ART 会自动回收其中一个",
        ],
        answer: 2,
        explanation:
          "类身份由「类名加加载它的 ClassLoader」共同决定，两个加载器各加载一份就是两个不同的类型，跨类型强转会抛 ClassCastException。这不是字节码校验错误。",
      },
      {
        q: "speed-profile 编译模式会编译哪些方法？",
        options: [
          "所有方法",
          "只编译 profile 覆盖的热点方法",
          "只编译构造方法与静态初始化",
          "完全不编译，只做校验",
        ],
        answer: 1,
        explanation:
          "speed-profile 依据 profile 选择热点方法做 AOT，未覆盖的路径由 JIT 与解释器执行。全量编译是 speed 模式，verify 只校验不编译。",
      },
    ],
  },
  {
    id: "framework-security",
    domainId: "framework",
    module: "运行时与安全",
    title: "Framework 安全边界：身份、Parcel 与组件的信任链",
    subtitle: "Binder 调用里的 uid 是谁、Parcel 里的长度可不可信、exported 组件到底暴露了什么。",
    minutes: 50,
    difficulty: 3,
    tags: ["SELinux", "Binder", "Parcel", "PendingIntent", "WebView"],
    keyPoints: [
      "权限、uid、SELinux 与 seccomp 是叠加关系，只查 PermissionManager 的授予状态会漏掉 appops 与域的拒绝。",
      "Binder.getCallingUid 是内核保证的调用方身份，特权操作前后要用 clearCallingIdentity 与 restoreCallingIdentity 切换身份。",
      "Parcel 不自描述，长度、类型与剩余字节都要校验；自定义 Parcelable 直接按 readInt 分配数组是典型的攻击面。",
      "exported 只是入口，真正的边界靠 permission、Intent 校验与调用方身份；PendingIntent 的可变性会把权限转交给接收方。",
      "WebView 的风险在页面来源与 JSBridge 权限是否对齐，客户端完整性检测只能提高门槛，不能替代服务端授权。",
    ],
    sections: [
      {
        type: "p",
        text: "Framework 的安全问题很少是「某个 API 有洞」，更多是「身份、数据与暴露面三者没有对齐」：调用方到底是谁、传进来的数据可不可信、这个组件是否应该被外部拉起。权限与 SELinux 管的是「谁能做什么」，Binder 身份管的是「这次调用代表谁」，Parcel 校验管的是「数据在跨进程后是否仍然自洽」，PendingIntent 与 exported 管的是「权限是否被无意转交」。把这四条分开看，再在具体漏洞里合起来，才能解释为什么「加了权限校验还是被绕过」。下面按身份、数据、暴露面、运行时篡改四块展开，每块给出可验证的检查点。安全设计的目标不是「没有漏洞」，而是让每个边界都能被验证、被拒绝、被审计。很多漏洞的修复并不复杂，难的是先证明「这个边界确实存在」，再决定在哪一层拦住它。",
      },
      {
        type: "h",
        text: "权限、uid 与 SELinux 的叠加",
      },
      {
        type: "p",
        text: "Android 的权限分 normal、dangerous、signature 与 privileged 等级，安装时授予、运行时请求、appops 再叠加一层用户可见的开关。uid 是沙箱的根：每个应用一个 uid，数据目录、进程与 binder 身份都绑在它上面；sharedUserId 让多个包共享 uid，代价是它们之间不再有隔离，新版本已不推荐。SELinux 在 uid 之上再加域约束：untrusted_app 能访问的文件与 binder 服务是白名单式的，越权会产生 avc denied；seccomp 再过滤危险系统调用。三层都通过，调用才算合法。只看 PermissionManager 的 grant 状态，会漏掉 appops 与 SELinux 的拒绝。系统服务的权限检查要区分「调用方」与「自己」。Binder.getCallingUid 返回的是发起这次 binder 调用的进程 uid，不是当前进程；在服务内部做特权操作前，通常要先校验调用方，再用 clearCallingIdentity 切到自己的身份去访问受保护资源，完成后 restoreCallingIdentity，否则后续的权限判断会沿用到错误的身份。只校验包名而不校验 uid 是危险的，因为包名可以伪装，uid 由内核保证。对多用户与工作资料，同一个包在不同用户下有不同 uid，检查时要带上 userId。隔离进程没有自己的权限，只能通过绑定服务交互，不能假设它有网络或文件访问能力。权限检查还要注意「代理调用」：应用通过系统服务间接访问资源时，服务必须把原始调用方的身份传下去，而不是用服务自己的身份放行。",
      },
      {
        type: "code",
        title: "校验调用方，再切换身份执行特权操作",
        language: "java",
        code: `int uid = Binder.getCallingUid();
if (uid != Process.SYSTEM_UID
        && mContext.checkCallingPermission(Manifest.permission.READ_PRIVILEGED_PHONE_STATE)
        != PackageManager.PERMISSION_GRANTED) {
    throw new SecurityException("caller " + uid + " denied");
}
long token = Binder.clearCallingIdentity();
try {
    return readDeviceState();
} finally {
    Binder.restoreCallingIdentity(token);
}`,
      },
      {
        type: "h",
        text: "Parcel 与序列化的信任边界",
      },
      {
        type: "p",
        text: "Parcel 是 Binder 的序列化格式，它不自描述：写入方按约定写 int、string、bundle，读取方必须按同样的顺序读，长度与类型都要自己校验。一个被恶意构造的 Parcel 可以把长度写成负数或超大值，诱导读取方越界；readString 与 readByteArray 在实现里会做边界检查，但自定义 Parcelable 的 CREATOR 常常直接 readInt 当长度再 new byte[len]，这就是典型的拒绝服务甚至内存破坏面。正确做法是限制最大长度、校验剩余可读字节、对 enum 与索引做范围检查，并在 Binder 边界拒绝不合法的值。Binder 事务还有约 1 MB 的共享缓冲区限制，超限会抛 TransactionTooLargeException，这既是稳定性问题，也是被滥用的攻击面。解析 Parcel 时还要防止整数溢出，长度乘以元素大小可能绕过单字段的上限检查。",
      },
      {
        type: "p",
        text: "Parcelable 的写入与读取必须严格对称，版本演进时尤其危险：新版本加了字段，旧版本读的时候少读一个，后面的数据全部错位。用 Bundle 传递时，classloader 的设置也会影响反序列化，跨进程收到的自定义 Parcelable 需要正确的 ClassLoader 才能还原。更隐蔽的是「读一半就抛异常」：如果读取方在解析前就执行了副作用（写文件、启动服务），异常发生后状态已经改变。安全做法是先把数据完整解析到局部变量，校验通过后再提交副作用。对来自外部的 Intent extras、Bundle 与 Binder 参数，一律按不可信输入处理，不要因为「是本应用发的」就跳过校验。",
      },
      {
        type: "table",
        headers: ["边界", "攻击面", "校验点", "常见错误"],
        rows: [
          ["Binder 调用", "伪造调用方、越权", "uid、pid、permission、appops", "只查包名，不查 uid"],
          ["Parcel 与 Bundle", "超长、错位、类加载", "长度上限、类型、ClassLoader", "直接按 readInt 分配数组"],
          ["exported 组件", "外部拉起、Intent 重定向", "exported、permission、Intent 校验", "默认导出且无权限"],
          ["PendingIntent", "权限转交、可变 Intent", "FLAG_IMMUTABLE、显式 component", "FLAG_MUTABLE 加空 Intent"],
        ],
      },
      {
        type: "h",
        text: "exported 组件、PendingIntent 与 WebView",
      },
      {
        type: "p",
        text: "exported 决定组件能否被其他应用拉起。targetSdk 31 起，带 intent-filter 的组件必须显式声明 android:exported，否则安装失败；这减少了「忘记写就默认导出」的意外。但 exported 为 true 只是入口，真正的边界要靠 permission、Intent 校验与调用方身份。常见的 Intent 重定向是：A 把外部传入的 Intent 原样 startActivity，攻击者借此拉起未导出的组件或携带权限的页面。修复方式是校验 component、action、data 与 extras，不要转发未经检查的 Intent。PendingIntent 则是「把权限借给别人」的典型：FLAG_MUTABLE 加上空 Intent，接收方可以填入自己的 component，从而以创建者的身份执行操作。targetSdk 31 起必须显式指定可变性，优先用 FLAG_IMMUTABLE 并显式指定 component。Android 14 又进一步收紧了隐式 Intent 启动内部组件与可变 PendingIntent 的用法。对 deep link 与外部 Intent，除了校验 scheme 与 host，还要确认目标组件是否真的应该暴露给这个来源。",
      },
      {
        type: "p",
        text: "WebView 的风险集中在「JS 与原生之间的桥」。addJavascriptInterface 暴露的对象会被页面里的任意 JS 调用，如果页面可被第三方内容加载，等于把原生能力开放给不可信脚本。安全做法是只暴露最小接口、校验调用来源（origin 与 URL）、对方法参数做白名单与类型检查，并避免在桥里执行文件、命令或反射。shouldOverrideUrlLoading 要校验 scheme 与 host，防止自定义 scheme 被用来拉起任意组件；setAllowFileAccess、setJavaScriptEnabled 等开关要按内容来源收紧。JSBridge 的协议要有版本与签名，回调要防重放。WebView 的漏洞往往不在 WebView 本身，而在「页面来源」与「桥的权限」没有对齐。",
      },
      {
        type: "p",
        text: "除了组件与数据边界，运行时篡改是另一条线：攻击者拿到设备后，可以通过 Xposed、Frida、ptrace 或替换 so 改变运行时行为，绕过应用内的权限校验与风控。防御不是「检测到 root 就退出」这么简单，因为检测本身可以被绕过；更可靠的是把关键判断放到可信执行环境或服务端，并对本地结果做完整性校验。签名校验、Play Integrity、SELinux enforcing、dm-verity 各自覆盖一段，但不能互相替代。应用内做 Hook 检测时，要避免只查几个固定路径与类名，那是最容易被针对性绕过的做法；同时要接受「客户端不可信」这个前提，把真正的授权决策留在服务端。检测方案要有降级路径，不能因为一次误判就把正常用户锁在门外。",
      },
      {
        type: "p",
        text: "系统侧的注入风险还包括输入注入、无障碍服务滥用与 overlays。INJECT_EVENTS 是签名级权限，普通应用拿不到；无障碍服务可以观察与模拟输入，必须由用户显式开启，应用应校验其来源与必要性。悬浮窗可以遮挡界面做点击劫持，Android 对 overlay 的 Z 序与可见性有约束，但用户授予的「显示在其他应用上层」仍是风险入口。WebView 的 JS 注入、deep link 的参数注入、动态加载 dex 的代码注入，本质都是「不可信数据进入了可信执行路径」。防御的通用原则是：在边界处校验、最小权限、默认拒绝、把敏感操作放到不可被本地篡改的一侧。客户端能做的只是提高攻击成本，真正的授权与风控必须在服务端闭环。",
      },
      {
        type: "code",
        title: "现场检查导出组件与 SELinux 状态",
        language: "bash",
        code: `# 看某个包的 exported 组件与权限（不同版本输出格式略有差异）
adb shell dumpsys package com.example.app | grep -E -A 3 "exported=true"

# 当前 SELinux 状态与拒绝记录
adb shell getenforce
adb shell dmesg | grep "avc: denied" | tail -10

# 用 am 启动一个 exported 组件，验证是否真的可被外部拉起
adb shell am start -n com.example.app/.ExportedActivity`,
      },
      {
        type: "list",
        items: [
          "Binder 入参：校验 uid、userId、权限与参数范围，特权操作前后切换身份。",
          "Parcel 与 Bundle：限制长度、校验类型与剩余字节，解析完成后再执行副作用。",
          "exported：显式声明、加权限、校验 Intent，不转发未经检查的 Intent。",
          "PendingIntent：优先 FLAG_IMMUTABLE，显式 component，避免空 Intent。",
          "WebView：限制页面来源、最小化 JSBridge、校验 scheme 与 host。",
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要用包名当身份",
        text: "包名可以被任意应用声明，uid 才是内核保证的身份。只校验 callingPackage 而不校验 callingUid，等于把门禁交给来访者自报姓名。多用户场景还要带上 userId，否则会把工作资料里的同名包当成主人。",
      },
    ],
    interview: [
      {
        q: "Binder 调用中如何确认调用方身份？",
        level: "高频",
        a: "用 Binder.getCallingUid 取内核记录的调用方 uid，再用 checkCallingPermission 或 checkCallingOrSelfPermission 校验权限，必要时结合 userId 区分多用户。包名只能作为辅助信息，不能作为唯一身份，因为包名可以伪装，uid 由内核保证。若服务内部要执行特权操作，先校验调用方，再 clearCallingIdentity 切到自身身份，完成后 restoreCallingIdentity。这样既不会把调用方的权限带入特权路径，也不会在异常时泄漏身份状态。",
      },
      {
        q: "exported 与 permission 是什么关系？",
        level: "高频",
        a: "exported 决定组件能否被其他应用拉起，permission 决定拉起者需要什么权限，两者是入口与门槛的关系。exported 为 true 且没有 permission 保护，任何应用都能调用；exported 为 false 时只有同 uid 或系统特权可以访问。targetSdk 31 起，带 intent-filter 的组件必须显式声明 exported，减少了默认导出的意外。真正的安全还要校验 Intent 内容与调用方身份，不能只靠一个布尔值。",
      },
      {
        q: "PendingIntent 的可变性为什么危险？",
        level: "进阶",
        a: "PendingIntent 让接收方以创建者的身份执行操作，FLAG_MUTABLE 允许接收方修改其中的 Intent。如果原 Intent 没有显式 component 或 action 校验，攻击者可以填入自己的组件，借创建者的权限启动页面或服务。targetSdk 31 起必须显式指定可变性，优先使用 FLAG_IMMUTABLE。即使必须可变，也要显式指定 component、限制 action，并对 extras 做校验。",
      },
      {
        q: "自定义 Parcelable 要注意哪些校验？",
        level: "进阶",
        a: "写入与读取必须严格对称，字段顺序、类型与可选值都要一致。读取长度前要限制上限并校验剩余可读字节，不能直接按 readInt 分配数组。枚举与索引要做范围检查，Bundle 与自定义类型要设置正确的 ClassLoader。解析应先完成再提交副作用，避免异常时状态已改变。对来自外部的 Parcel 一律按不可信输入处理。",
      },
      {
        q: "设计一个对外提供能力的系统服务，如何做权限与数据校验？",
        level: "系统",
        a: "先定义最小权限，能用 signature 就不用 dangerous，能给 userId 粒度就不做全局开放。入口处校验 callingUid、userId、permission 与 appops，必要时校验调用方是否在前台。参数层面限制大小、类型与范围，拒绝畸形 Parcel 与超长 Bundle。特权操作前后切换身份，异常路径也要 restore。最后用 SELinux 域与 service_manager 规则收口，并用测试覆盖越权与畸形输入。",
      },
      {
        q: "WebView 的 JSBridge 应该怎么设计才安全？",
        level: "系统",
        a: "只暴露必要的方法，按 origin 与 URL 做白名单，拒绝任意第三方页面调用。方法参数要做类型与范围校验，桥内不执行文件、命令或反射，也不把敏感 token 直接暴露给 JS。协议要有版本与签名，回调要防重放与跨页面泄漏。shouldOverrideUrlLoading 校验 scheme 与 host，关闭不必要的文件访问。最后接受「页面内容不可全信」，把真正的授权决策放在服务端。",
      },
    ],
    quiz: [
      {
        q: "只校验 callingPackage 而不校验 callingUid，主要风险是什么？",
        options: [
          "包名可以被其他应用声明，身份可被伪装",
          "会导致 Binder 事务超过 1 MB",
          "会让 SELinux 进入 permissive",
          "会阻止应用申请 dangerous 权限",
        ],
        answer: 0,
        explanation:
          "包名不是内核保证的身份，应用可以声明同名包或伪造参数。uid 由内核在 binder 调用时记录，才是可靠的调用方标识。多用户场景还要结合 userId。",
      },
      {
        q: "FLAG_MUTABLE 的 PendingIntent 配合未指定 component 的 Intent，最危险的是什么？",
        options: [
          "接收方可以替换 Intent 的目标，借创建者身份执行操作",
          "会导致 PendingIntent 无法被序列化",
          "会让通知无法显示",
          "会自动提升接收方的 uid",
        ],
        answer: 0,
        explanation:
          "可变 PendingIntent 允许接收方修改其中的 Intent，若没有显式 component 与 action 约束，攻击者可填入自己的组件，以创建者的权限启动。应优先使用 FLAG_IMMUTABLE 并显式指定目标。",
      },
      {
        q: "clearCallingIdentity 的作用是什么？",
        options: [
          "清除调用方的 SELinux 域",
          "在服务内部暂时以自身身份执行，避免沿用调用方身份",
          "把 Binder 调用转为异步",
          "重置 Binder 线程池",
        ],
        answer: 1,
        explanation:
          "clearCallingIdentity 让后续的权限检查以当前进程自身身份进行，常用于服务在完成调用方校验后访问受保护资源。必须配对 restoreCallingIdentity，否则身份状态会泄漏到后续调用。",
      },
    ],
  },
];
