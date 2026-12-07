// Native Atlas · Android Framework · 渲染与输入 进阶专题 A
// 六个专题：BLAST 事务化上屏、BufferQueue 状态机、Gralloc 图形内存、HDR 与广色域、三重缓冲、GPU 剖析。
// 与 framework-render-runtime.js、framework-plus-b.js 同一套 schema：sections 只用 p / h / code / callout / table 五种块。
// 写法：先给状态与数据流，再给失效模式与取舍，最后给可观测性与验证手段。
// 全部使用普通字符串，不使用模板字面量。

export const FRAMEWORK_PLUS2_RENDER_A_TOPICS = [
  {
    id: "render-blast",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 9,
    title: "BLAST 与事务化上屏：一帧 buffer 如何与窗口状态同生共死",
    subtitle: "buffer 的排队不再孤立发生，它和位置、裁剪、透明度一起进入同一个 SurfaceControl 事务。",
    minutes: 47,
    difficulty: 3,
    tags: ["BLASTBufferQueue", "SurfaceControl", "Transaction", "SurfaceView", "帧同步", "winscope"],
    keyPoints: [
      "BLAST 把 BufferQueue 的所有权移到应用侧，queueBuffer 时顺带生成一个携带 setBuffer 的 SurfaceControl 事务。",
      "buffer 与位置、裁剪、alpha 在同一个事务里提交，合成器要么全部看到、要么全不看到，消除画面与几何错一拍。",
      "SurfaceView 改用 BLAST 队列后与宿主窗口共享帧时间线，滚动时内容与边框同步移动。",
      "事务完成回调把这一帧何时真正上屏变成可观测事件，帧统计不再靠估算。",
      "典型故障是事务与 buffer 分离提交、Surface 提前释放、回调丢失；winscope 里看事务与 buffer 的配对最快。",
    ],
    sections: [
      {
        type: "p",
        text: "列表快速滚动时，SurfaceView 里的视频画面总比边框晚半拍，停下来的一瞬间又会突然对齐；分屏拖动时，视频位置已经跟手，内容却还停在上一帧。这类位置与内容不同步在 BLAST 之前很常见，因为 buffer 的排队和窗口几何的修改走的是两条独立通道：应用把 buffer 交给 BufferQueue，又把位置、裁剪、透明度写进 SurfaceControl 事务，两条通道到达 SurfaceFlinger 的先后没有保证。BLAST 把这两条通道合并成一条，让一帧的像素与这一帧的窗口状态绑定在一起生效。它不是某个新 API，而是 Android 12 起应用窗口与 SurfaceView 默认使用的提交架构，理解它才能解释很多看似玄学的画面滞后。",
      },
      {
        type: "h",
        text: "两条通道为什么会错拍",
      },
      {
        type: "p",
        text: "旧模型里，SurfaceFlinger 为每个窗口创建 BufferQueue，应用通过生产者接口入队，合成器按自己的节奏消费；与此同时，应用的 SurfaceControl 事务通过另一条 Binder 路径修改图层的几何与属性。queueBuffer 与事务 apply 是两个独立的同步点，中间隔着调度、锁与进程切换。于是完全可能出现新 buffer 已经就位、新的位置还没应用，滚动中的 SurfaceView 就会看起来内容滞后；反过来也会出现位置先到、内容后到，表现为闪一下旧画面。更麻烦的是，两条通道各自都可能被合并或延迟，问题只在特定时序下复现，截图和日志都很难抓到。BLAST 的设计动机不是提速，而是把这两个同步点合并成一个原子操作，让复现条件消失，而不是被掩盖。",
      },
      {
        type: "p",
        text: "BLASTBufferQueue 把队列的所有权搬到应用进程：它内部持有一个 BufferQueue，生产端仍然是应用的 Surface，消费端与事务组装也在应用进程完成。buffer 入队后由 BLAST 取出，随一个携带 setBuffer 的 SurfaceControl 事务交给 SurfaceFlinger 的图层；这次入队会与之前累积的几何、裁剪、alpha、颜色空间修改合并，再一次性提交。SurfaceFlinger 应用事务时把 buffer 挂到图层，buffer 与图层状态同批生效。因为事务本身可合并、可批量，连续多帧的修改还能压成一个事务，减少跨进程次数。代价是事务有大小上限，且必须保证提交顺序与 buffer 顺序一致，否则会出现事务引用了还没入队的 buffer。事务的合并还带来一个隐含约束：同一图层的修改必须按顺序提交，乱序会让旧状态覆盖新状态。",
      },
      {
        type: "code",
        title: "观察图层、队列与事务的时间线",
        language: "shell",
        code: "# 列出图层，确认 SurfaceView 的 layer 名与所属进程\nadb shell dumpsys SurfaceFlinger --list | grep -i surface\n\n# 看每层的 buffer 状态、composition type 与当前帧号\nadb shell dumpsys SurfaceFlinger | grep -i layer\n\n# 抓 gfx 与调度，回看事务应用与 buffer 入队的先后\nadb shell perfetto -o /data/misc/perfetto-traces/blast.pftrace -t 8s gfx view sched\nadb pull /data/misc/perfetto-traces/blast.pftrace\n\n# 分段帧耗时，确认上屏是否晚了一拍\nadb shell dumpsys gfxinfo com.demo.app framestats",
      },
      {
        type: "table",
        headers: ["阶段", "执行者", "关键动作", "异常表现"],
        rows: [
          ["dequeueBuffer", "应用", "从队列取一个空闲 slot", "无空闲槽位，渲染线程阻塞"],
          ["queueBuffer", "应用与 BLAST", "入队并生成带 setBuffer 的事务", "事务未提交，画面不更新"],
          ["apply transaction", "SurfaceFlinger", "合并几何与 buffer，原子生效", "位置与内容错拍"],
          ["present", "HWC 与显示", "按 present fence 上屏", "上屏晚一帧，体感粘滞"],
        ],
      },
      {
        type: "h",
        text: "SurfaceView 为什么最敏感",
      },
      {
        type: "p",
        text: "SurfaceView 的内容在独立图层上，过去它有自己的队列与独立的事务节奏，宿主 View 滚动时只能靠同一帧的调度尽量对齐，任何抖动都会放大成内容追着边框跑。改用 BLAST 队列后，SurfaceView 的 buffer 与宿主窗口的几何在同一事务批次里提交，滚动、缩放、挖孔避让都能同步生效。TextureView 走的是另一条路径，它把内容画进宿主 View 的 RenderNode，天然同步，但多一次纹理拷贝与合成。选择哪一种，取决于是否需要独立图层、是否要避免额外拷贝，以及是否接受 SurfaceView 的生命周期限制。BLAST 并没有消除 SurfaceView 与宿主窗口之间的生命周期耦合，只是把帧的提交对齐了。另一个容易忽略的点是 SurfaceView 的层级、裁剪与圆角仍由窗口系统决定，BLAST 只保证 buffer 与这些属性同批提交，并不保证图层一定在宿主之上；用 setZOrderOnTop 改变层级时，仍要重新检查事务顺序。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "事务不是免费的",
        text: "每帧一个事务意味着一次跨进程提交与一次合并；把每个属性修改都单独 apply，会把省下的开销又还回去。正确做法是攒到一帧一次提交，并避免在事务里塞入超大裁剪或整棵图层树。事务还有大小上限，超限会直接失败，表现为某次修改静默丢失。",
      },
      {
        type: "h",
        text: "失效模式与取证",
      },
      {
        type: "p",
        text: "第一类是 Surface 生命周期竞态：应用在 surfaceDestroyed 之后仍然 queueBuffer，BLAST 找不到有效的消费者，buffer 被丢弃或报 abandoned。第二类是事务与 buffer 分离：自定义渲染代码绕过 BLAST 直接操作 SurfaceControl，几何更新与 buffer 更新又回到两条通道。第三类是回调丢失：依赖事务完成回调做帧统计或节流的逻辑，在事务被合并或取消时收不到通知，统计出现空洞。取证时先看 winscope 里图层的 buffer 与 transaction 是否成对，再看 SurfaceFlinger 的 trace 中 apply 与 acquire 的先后，最后才回到应用代码检查 Surface 的持有周期。日志里常见的 abandoned、Failed to queue buffer 都指向这条链，但同一个报错可能来自生命周期，也可能来自事务失败，必须结合 winscope 的图层状态判断。不要把 queueBuffer 返回成功当成上屏成功，它只证明 buffer 进了队列。",
      },
      {
        type: "p",
        text: "工程上的约束可以总结成几条：Surface 只在 surfaceCreated 到 surfaceDestroyed 之间使用；每帧的修改攒进一个事务，随 buffer 一起提交；不要在事务里引用已经 release 的 buffer；对 HDR、颜色空间、模糊等属性，尽量与 buffer 同批设置。验证时不要只看截图，要用帧时间线与 winscope 确认这一帧的像素和这一帧的几何在同一事务序号上。多屏与折叠形态下，事务里还要带上正确的 display 与相对坐标，否则 buffer 与几何会在错误的屏幕上配对。这些约束看起来琐碎，但每一条都对应一类线上问题：闪旧帧、位置漂移、黑屏与录屏缺帧。做到这一点，滚动中的视频、分屏拖动与挖孔避让才会真正同步。",
      },
    ],
    interview: [
      {
        q: "BLAST 解决了旧渲染路径的什么问题？",
        level: "高频",
        a: "旧路径里 buffer 入队与 SurfaceControl 几何修改是两条独立通道，到达合成器的顺序没有保证，于是滚动或拖动时出现内容与位置错拍。BLAST 把 BufferQueue 的所有权移到应用侧，在 queueBuffer 时生成携带 setBuffer 的事务，把几何、裁剪、alpha 与 buffer 合并成一次原子提交。它不改变 GPU 绘制本身，改变的是提交的原子性。",
      },
      {
        q: "BLASTBufferQueue 的所有权为什么放在应用进程？",
        level: "高频",
        a: "放在应用侧才能让入队与事务在同一进程内组装，减少一条跨进程往返，并让应用在 queueBuffer 的当下就决定这一帧携带哪些窗口状态。消费端仍由 SurfaceFlinger 持有，buffer 的 acquire 发生在事务应用时。所有权移动带来的是更紧的耦合：应用必须严格管理 Surface 生命周期，否则会直接撞上 abandoned。",
      },
      {
        q: "SurfaceView 使用 BLAST 队列后，滚动同步为什么改善？",
        level: "进阶",
        a: "SurfaceView 的内容在独立图层上，过去它的事务节奏与宿主窗口分离，滚动时只能尽量同帧。BLAST 让它的 buffer 与宿主窗口的几何进入同一事务批次，滚动、缩放、挖孔避让同时生效。TextureView 是通过把内容画进宿主 RenderNode 获得同步，代价是多一次纹理拷贝与合成。",
      },
      {
        q: "queueBuffer 成功但画面没有更新，排查顺序是什么？",
        level: "进阶",
        a: "先确认事务是否真的 apply，以及事务里的 setBuffer 是否指向刚入队的那个 buffer；再看 SurfaceFlinger 侧是否在 apply 时完成了 acquire；然后看图层是否可见、是否被裁剪或 alpha 为 0；最后看 present fence 是否推进。只看到 queueBuffer 返回成功不足以证明上屏，buffer 可能停在队列里等一个没提交的事务。",
      },
      {
        q: "事务完成回调能用来做什么，不能做什么？",
        level: "系统",
        a: "它能告诉你这一帧的事务何时被合成器应用，适合做帧统计、节流与延迟归因。它不能保证像素已经被人眼看到，因为回调发生在事务提交之后，显示扫描还受 vsync 与面板影响；也不能替代 present fence。把它当成应用侧提交完成的信号，而不是上屏完成的信号。",
      },
      {
        q: "如果让你为自绘引擎接入 BLAST，你会怎么设计提交路径？",
        level: "系统",
        a: "每帧只组装一个事务：buffer、位置、裁剪、alpha、颜色空间一次提交；渲染线程完成 GPU 工作后交 acquire fence，由同一线程或专用提交线程 queueBuffer；Surface 生命周期与渲染线程绑定，销毁后拒绝新帧；用事务完成回调做在途帧计数，超过阈值就丢帧而不是无限排队。最后用 winscope 验证事务序号与 buffer 序号一一对应。",
      },
    ],
    quiz: [
      {
        q: "BLAST 相比旧模型，最核心的变化是？",
        options: [
          "buffer 与窗口几何在同一个 SurfaceControl 事务中提交",
          "取消了 BufferQueue，改用共享内存",
          "把 GPU 合成改为 CPU 合成",
          "让应用直接调用 HWC 接口",
        ],
        answer: 0,
        explanation: "BLAST 的原子性来自把 setBuffer 与几何、alpha 合并进同一个事务；队列仍然存在，合成路径也没有被替换。",
      },
      {
        q: "SurfaceView 使用 BLAST 队列后，滚动同步改善的直接原因是？",
        options: [
          "内容 buffer 与宿主窗口几何同批提交",
          "视频解码速度提高",
          "图层数量自动减少",
          "GPU 频率被锁定在最高档",
        ],
        answer: 0,
        explanation: "同步改善来自提交的原子性，而不是解码或频率；解码再快，只要事务与 buffer 分属两条通道，仍会错拍。",
      },
      {
        q: "surfaceDestroyed 之后继续 queueBuffer，最可能发生什么？",
        options: [
          "系统自动把 buffer 转交给新的 Surface",
          "buffer 被丢弃或报 abandoned",
          "自动重建 Surface 并继续渲染",
          "降级为 CPU 绘制",
        ],
        answer: 1,
        explanation: "Surface 销毁后消费者已断开，入队找不到有效队列，只能丢弃或报 abandoned；继续调用还会放大日志与功耗。",
      },
    ],
  },
  {
    id: "render-bufferqueue",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 10,
    title: "BufferQueue 状态机：一次往返里的四个状态与两对栅栏",
    subtitle: "黑屏、卡顿与花屏，最后都能归到某个 slot 停在错误的状态上。",
    minutes: 46,
    difficulty: 3,
    tags: ["BufferQueue", "slot", "fence", "dequeueBuffer", "acquireBuffer", "Surface"],
    keyPoints: [
      "每个 slot 在 FREE、DEQUEUED、QUEUED、ACQUIRED 四态间流转，任何一方不归还，链条就停在原地。",
      "dequeue 拿到的栅栏来自上一轮消费者的释放，queue 时交出的是 GPU 写完的栅栏，方向不能反。",
      "队列深度由最大出队数与最大持有点数共同约束，默认三槽是流畅度、延迟与内存的折中。",
      "生产端只在没有空闲 slot 时阻塞；消费端不释放，生产者再快也只能等。",
      "异步模式用丢帧代替背压，适合相机与视频，代价是帧不可复现。",
    ],
    sections: [
      {
        type: "p",
        text: "日志里出现 dequeueBuffer timed out，画面停在最后一帧，或者相机预览每隔几秒黑一下又恢复；这些现象很少是 GPU 画不出来，更多是某个 slot 停在 DEQUEUED 或 ACQUIRED 没人归还。BufferQueue 是一个只有四个状态、两条栅栏的有限状态机，看起来简单，但生产端与消费端分属不同进程、不同时钟，任何一方提前退出或忘记释放，都会让整条链停摆。BufferQueue 的名字容易让人以为它只是一个数组，实际上它同时承担同步、生命周期与内存复用三件事，由生产端、消费端与分配器三方共享，任何一方的假设变化都会改变行为。理解它的状态迁移，比记住某个报错更有用。它既是同步点，也是内存复用的账本，还是 Surface 生命周期的边界；把状态机画出来，很多争论会立刻收敛。把队列当成需要定期体检的组件，而不是出事才翻的黑盒。",
      },
      {
        type: "h",
        text: "四态迁移与两对栅栏",
      },
      {
        type: "p",
        text: "每个 slot 在 FREE、DEQUEUED、QUEUED、ACQUIRED 之间流转。生产端 dequeueBuffer 把 FREE 变成 DEQUEUED，同时拿到一个栅栏，这个栅栏来自上一轮消费者的释放，表示你可以写了；渲染完成后 queueBuffer 把 DEQUEUED 变成 QUEUED，并交出一个 acquire 栅栏，表示 GPU 写完了、消费端可以读。消费端 acquireBuffer 把 QUEUED 变成 ACQUIRED 并拿到同一个栅栏，读完 releaseBuffer 把 ACQUIRED 变回 FREE 并交回 release 栅栏。两条栅栏的方向一旦搞反，就会出现读到半张图、花屏或 GPU 等待空转。栅栏不是锁，它只表示某个 GPU 工作完成的时刻；等待栅栏不会让 CPU 自旋，而是把等待交给驱动与调度器。调试时栅栏的 signaled 状态比时间戳更可靠，因为时间戳会受不同时钟域影响；如果一条路径既不等待也不传递栅栏，短期可能正常，压力上来才暴露。",
      },
      {
        type: "table",
        headers: ["操作", "调用方", "slot 迁移", "栅栏语义"],
        rows: [
          ["dequeueBuffer", "生产端", "FREE 到 DEQUEUED", "返回上一轮释放栅栏，写前等待"],
          ["queueBuffer", "生产端", "DEQUEUED 到 QUEUED", "交出 acquire 栅栏，读完才可复用"],
          ["acquireBuffer", "消费端", "QUEUED 到 ACQUIRED", "拿到 acquire 栅栏，读前等待"],
          ["releaseBuffer", "消费端", "ACQUIRED 到 FREE", "交回 release 栅栏，写前等待"],
        ],
      },
      {
        type: "p",
        text: "队列深度由最大出队数与最大持有点数共同约束，默认三块是现代 Android 的常见折中：一块在显示、一块在排队、一块可写。生产端只有在没有空闲 slot 时才真正阻塞；如果消费端一直不释放，生产端再快也只能等，表现出来就是主线程或渲染线程卡在 dequeue。反过来，如果生产端画得太慢，消费端会重复显示旧帧，帧率统计可能仍然满帧，但内容已经停了。深度不是越多越好：每多一块就多一份内存与一份潜在延迟，游戏与手写往往主动压到两块；消费端能力也限制深度，合成器同时能持有的 buffer 数有限。判断卡顿在哪一侧，不能只看帧率，要看队列深度与各 slot 的停留时间。",
      },
      {
        type: "code",
        title: "查看队列深度、slot 状态与入队时间",
        language: "shell",
        code: "# 看目标图层的队列深度与各 slot 状态\nadb shell dumpsys SurfaceFlinger | grep -i bufferqueue\n\n# 帧时间戳，区分生产慢与消费慢\nadb shell dumpsys SurfaceFlinger --latency\n\n# 抓 gfx 与调度，定位 dequeue 与 release\nadb shell perfetto -o /data/misc/perfetto-traces/bq.pftrace -t 6s gfx sched\n\n# 应用侧确认没有在 Surface 销毁后继续绘制\nadb logcat -s BufferQueue:V Surface:V",
      },
      {
        type: "h",
        text: "阻塞、丢帧与 abandoned",
      },
      {
        type: "p",
        text: "阻塞与丢帧是两种不同的策略。默认的同步模式下，队列满时生产端等待，等待超过阈值就报 dequeueBuffer timed out；异步模式则允许覆盖最旧的排队帧，用丢帧换低延迟，相机与视频播放常用。异步的代价是帧不可复现：同一段操作录两次，丢的帧可能不同，测试很难稳定复现。还有第三种情况是 abandoned：消费端断开连接后，生产端的 dequeue 与 queue 都会返回错误，Surface 已经失效，继续调用只会不断报错。把这三类分开，才能判断是该加超时、该改策略，还是该修生命周期。异步模式并不意味着可以无限写入，队列仍然有上限，只是满时的处理方式不同；abandoned 之后重建 Surface 要走完整的创建流程，不能复用旧句柄。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "releaseBuffer 不是可选项",
        text: "消费端读完一帧必须释放，否则对应 slot 永远停在 ACQUIRED。很多越用越卡、最后黑屏的问题，追下去都是某条异常路径提前返回，跳过了释放。把释放放进 finally 或 RAII，比事后加超时兜底更可靠。",
      },
      {
        type: "h",
        text: "从槽位账本定位黑屏与卡顿",
      },
      {
        type: "p",
        text: "先确认是生产端不产帧，还是消费端不释放。dumpsys SurfaceFlinger 会给出每个图层的队列深度、当前帧号与丢帧计数；如果排队数一直为零，生产端没交帧；如果持有数长期不归零，消费端卡住。再用帧时间戳看间隔，判断是稳定的 vsync 节奏还是忽长忽短。Perfetto 的 gfx 类别能把 dequeue、queue、acquire、release 与合成对齐，确认阻塞发生在哪一侧。最后才回到应用代码，检查 Surface 的创建与销毁顺序、编解码器的输出释放、以及异常分支是否漏了释放。如果队列深度与丢帧计数都正常却仍然黑屏，问题可能在上游的 buffer 内容或格式，而不是队列本身，把队列当成黑盒只会让你在错误的方向上加日志。",
      },
      {
        type: "p",
        text: "应用侧能做的事其实有限但关键：用 lockCanvas 后必须 unlockCanvasAndPost，异常也要保证成对；编解码器输出到 Surface 时及时释放输出缓冲；SurfaceView 销毁后停止所有绘制线程；不要在 UI 线程上同步等待栅栏。对自建队列的场景，把队列深度、丢帧策略与超时显式配置，不要依赖默认值。对 SurfaceView，onSurfaceDestroyed 返回后不要再触碰 Surface；对编解码器，输出缓冲的释放要与渲染完成对齐。验证时同时看帧是否在动与 slot 是否回收，只测帧率会漏掉队列泄漏。队列问题通常不是队列本身造成的，而是使用者的生命周期管理造成的，把关键约束做成断言，比线上排查便宜得多。",
      },
    ],
    interview: [
      {
        q: "描述一次 buffer 从生产到消费的完整迁移。",
        level: "高频",
        a: "生产端 dequeue 取一个 FREE slot，迁移到 DEQUEUED，并拿到上一轮的释放栅栏；写入完成后 queue 迁移到 QUEUED，交出 acquire 栅栏；消费端 acquire 迁移到 ACQUIRED，等待栅栏后读取；读完 release 迁回 FREE，并交回释放栅栏供生产端下一轮等待。四个状态首尾相接，任何一步缺失都会让 slot 卡住。",
      },
      {
        q: "dequeue 返回的栅栏和 queue 交出的栅栏分别保护什么？",
        level: "高频",
        a: "dequeue 返回的是上一轮消费者交回的释放栅栏，保护生产端不会在消费者还没读完时覆盖像素；queue 交出的是 GPU 写完的 acquire 栅栏，保护消费者不会读到半张图。两个方向对应两种危险：写覆盖读，以及读未写完。栅栏用反不会立刻崩溃，通常以花屏、撕裂或偶发黑帧的形式出现。",
      },
      {
        q: "队列深度由什么决定，为什么默认常见三块？",
        level: "进阶",
        a: "深度由最大出队数与最大持有点数共同约束，还要受分配器与消费端能力限制。三块让显示、排队、可写各占一块，生产端在等 vsync 时仍有 buffer 可写，能吸收一次调度抖动；两块更省内存与延迟，但更容易错过 vsync；四块更抗抖动，却可能多排一帧。默认值是折中，不是最优。",
      },
      {
        q: "异步模式适合什么场景，代价是什么？",
        level: "进阶",
        a: "异步模式在队列满时覆盖最旧的排队帧，而不是让生产端阻塞，适合相机预览、视频播放这类源端节奏固定、宁可丢帧也不能背压的场景。代价是丢帧不可复现，测试难以稳定复现，且画面可能出现时间上的跳跃。对交互式应用，背压通常比静默丢帧更容易定位问题。",
      },
      {
        q: "dequeueBuffer timed out 的常见根因有哪些？",
        level: "系统",
        a: "常见根因分三类：消费端持有 slot 不释放，例如合成器卡住或某条异常路径漏了 release；生产端自己持有过多 slot，例如同时开多个渲染目标；Surface 已销毁或消费者断开，队列进入 abandoned。先看各 slot 状态与持有者，再看 Surface 生命周期，最后才怀疑 GPU 或驱动。超时只是症状，不是根因。",
      },
      {
        q: "如何证明一次卡顿不是 BufferQueue 造成的？",
        level: "系统",
        a: "看队列深度是否长期为零或长期满、slot 是否频繁在 DEQUEUED 与 ACQUIRED 之间滞留、dequeue 与 queue 的耗时是否占满帧预算。如果生产端按时交帧、消费端按时释放、dequeue 没有等待，那么卡顿在绘制或合成，不在队列。把队列时间线与应用的 doFrame、合成的 present 对齐，就能把责任分清。",
      },
    ],
    quiz: [
      {
        q: "slot 从 QUEUED 迁移到 ACQUIRED 由谁完成？",
        options: [
          "生产端的 queueBuffer",
          "消费端的 acquireBuffer",
          "Gralloc 分配器",
          "HWC 的 presentDisplay",
        ],
        answer: 1,
        explanation: "queueBuffer 只负责把 DEQUEUED 变成 QUEUED；真正取走并占用 slot 的是消费端的 acquireBuffer。",
      },
      {
        q: "生产端长期阻塞在 dequeue，最直接的原因是？",
        options: [
          "没有空闲 slot 可供写入",
          "GPU 频率太低",
          "屏幕刷新率太高",
          "应用没有网络权限",
        ],
        answer: 0,
        explanation: "dequeue 需要 FREE slot；所有 slot 都在排队或被消费端持有时，生产端只能等待，与 GPU 频率和刷新率没有直接关系。",
      },
      {
        q: "消费端读完一帧却忘记 releaseBuffer，后果是？",
        options: [
          "队列自动扩容，没有影响",
          "对应 slot 停在 ACQUIRED，最终拖住生产端",
          "系统自动丢弃该 slot 并重建",
          "帧率会自动提高",
        ],
        answer: 1,
        explanation: "释放是 slot 回到 FREE 的唯一路径；漏掉一次就少一个可用槽位，累积后生产端必然阻塞。",
      },
    ],
  },
  {
    id: "render-gralloc",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 11,
    title: "Gralloc 与图形内存：fd、stride、usage 决定一块 buffer 的命运",
    subtitle: "分配器只给你一个 handle，真正的代价藏在对齐、缓存属性与跨进程映射里。",
    minutes: 48,
    difficulty: 3,
    tags: ["Gralloc", "GraphicBuffer", "AHardwareBuffer", "dma-buf", "stride", "usage"],
    keyPoints: [
      "Gralloc 分配 dma-buf 并返回 handle，fd 可跨进程传递，像素数据从不走 Binder。",
      "stride 是按 GPU 与显示对齐后的行跨距，通常大于 width，按 width 逐行拷贝必然错位。",
      "usage 位决定内存域与访问路径，缺硬件位会退化成 CPU 读写或 GPU 回读。",
      "YUV 多平面各有 offset 与 stride，平面顺序或格式不匹配会出现绿屏与花屏。",
      "protected buffer 不可映射到普通进程，录屏与截图只能得到黑帧。",
    ],
    sections: [
      {
        type: "p",
        text: "一张 1080p 的 ARGB 图，按 width 逐行拷贝到 GraphicBuffer，第二行开始就整体错位；相机预览在某些机型上偏绿，换个格式又变成紫边；录屏时 protected 内容永远是黑块。这些问题都落在分配器与它的 handle 上。Gralloc 不生产像素，它只负责按格式、用途与对齐要求分配一块可跨进程共享的图形内存，并把描述这块内存的元数据打包成 handle。真正决定一块 buffer 能不能被 GPU 采样、能不能被显示控制器叠加、能不能被 CPU 映射的，是 format 与 usage 的组合，而不是宽高。更隐蔽的是，分配成功不代表布局正确：同一段代码在 A 机型正常、B 机型斜切，往往只是两台的 stride 对齐不同。更常见的是分配看起来成功、实际布局不对，这类问题只能靠元数据校验发现。",
      },
      {
        type: "h",
        text: "handle 里的五个关键字段",
      },
      {
        type: "p",
        text: "handle 里最容易被忽略的是 stride。它是按 GPU 与显示对齐后的行跨距，单位是像素，通常大于等于 width；按 width 计算偏移、按 width 逐行拷贝，都会从第二行开始错位。format 决定每像素字节数与通道顺序，usage 决定这块内存落在哪个内存域、能否被 CPU 映射、能否被保护。宽高之外还有 plane 数量与每个 plane 的 offset，YUV 格式尤其依赖这些字段；Y 与 UV 可能不在同一段连续内存里，plane 的顺序也因格式而异。handle 里还可能带厂商自定义的 metadata，字段含义跨设备并不一致，不能假设某一家的布局是通用标准。如果设备厂商在 handle 里加了私有字段，跨进程解析必须使用同一套头文件。GraphicBuffer 与 AHardwareBuffer 都是这套元数据的封装，跨进程时传的是 fd 与描述，不是像素本身。理解这一点，就能解释为什么同一张图在不同设备上表现不同：对齐规则与内存布局由设备和 GPU 决定。",
      },
      {
        type: "table",
        headers: ["字段", "含义", "配错的典型症状"],
        rows: [
          ["stride", "对齐后的行跨距，单位像素", "逐行拷贝错位、画面斜切"],
          ["format", "像素格式与通道顺序", "偏色、绿屏、紫边"],
          ["usage", "内存域与访问路径", "CPU 回读、合成回落、帧率骤降"],
          ["plane offset", "各平面起始偏移", "YUV 花屏、只显示半张脸"],
          ["size 与 fd", "映射长度与共享句柄", "越界写、映射失败、fd 泄漏"],
        ],
      },
      {
        type: "p",
        text: "usage 是一组位标志，描述这块 buffer 将被谁、以什么方式访问：GPU 采样、GPU 渲染目标、显示控制器叠加、相机写入、CPU 读写、视频编码。分配器据此选择内存类型与缓存属性，例如 CPU 频繁读写的 buffer 可能分配非缓存内存，GPU 采样的纹理则要求特定的 tile 布局。少写一个硬件位，系统可能仍能工作，但会走 CPU 拷贝或 GPU 回读的慢路径，帧率掉得莫名其妙；多写一个不需要的位，又可能让分配器拒绝或浪费内存。protected 位则把 buffer 放进受保护内存，普通进程无法映射，录屏与截图只能得到黑帧。反过来，usage 也不是越多越保险：申请了用不到的硬件位，可能让分配器选择更贵的内存类型，或者让合成器误判这层可以走 overlay，实际格式却不支持。分配器对某些组合会直接返回不支持，而不是静默回退，日志里能看到明确的错误码。",
      },
      {
        type: "code",
        title: "按用途分配并检查真实 stride",
        language: "cpp",
        code: "AHardwareBuffer_Desc desc = {};\ndesc.width = 1080;\ndesc.height = 2400;\ndesc.layers = 1;\ndesc.format = AHARDWAREBUFFER_FORMAT_R8G8B8A8_UNORM;\ndesc.usage = AHARDWAREBUFFER_USAGE_GPU_SAMPLED_IMAGE |\n             AHARDWAREBUFFER_USAGE_COMPOSER_OVERLAY |\n             AHARDWAREBUFFER_USAGE_CPU_WRITE_OFTEN;\n\nAHardwareBuffer* buffer = nullptr;\nint err = AHardwareBuffer_allocate(&desc, &buffer);\nif (err != 0) return err;\n\nAHardwareBuffer_Desc out = {};\nAHardwareBuffer_describe(buffer, &out);\n// out.stride 才是行跨距，不要用 out.width 代替\n\nvoid* pixels = nullptr;\nAHardwareBuffer_lock(buffer, AHARDWAREBUFFER_USAGE_CPU_WRITE_OFTEN, -1, nullptr, &pixels);\nAHardwareBuffer_unlock(buffer, nullptr);\nAHardwareBuffer_release(buffer);",
      },
      {
        type: "callout",
        tone: "warn",
        title: "stride 不等于 width",
        text: "几乎所有拷贝后图像斜切的问题都源于把 width 当 stride。行首地址要用 stride 乘行号，而不是 width 乘行号；plane 之间还要加上 offset。写之前用 describe 拿到真实 stride，比假设一个对齐值可靠。",
      },
      {
        type: "h",
        text: "分配、映射与保护",
      },
      {
        type: "p",
        text: "分配发生在生产者 dequeue 且没有空闲 slot 时，由 Gralloc HAL 完成；成功后 fd 通过 Binder 传给需要访问的进程，GPU 侧用 EGLImage 或 VkImage 导入，CPU 侧用 mmap 映射。映射不是免费的：大图映射会占用虚拟地址空间，频繁映射与解映射会带来 TLB 抖动；lock 期间如果 GPU 正在读同一块内存，还需要栅栏或隐式同步。protected buffer 的映射会直接失败，这是设计行为，不是权限缺陷。分配失败通常表现为 allocate 返回错误、logcat 里出现分配器的拒绝记录，严重时是 fd 耗尽或内存碎片。定位时先确认失败发生在分配、导入还是映射，这三者的修法完全不同。另一类失败是映射长度不够：按 width 乘高度算出的长度小于 stride 乘高度，最后一行或最后一个 plane 会越界，表现为花屏或进程崩溃。有些设备对映射长度有页对齐要求，长度不足会直接 mmap 失败。",
      },
      {
        type: "h",
        text: "定位与工程约束",
      },
      {
        type: "p",
        text: "定位顺序建议从元数据开始：先确认 format、stride、usage 与实际使用方式一致，再看分配是否成功、映射长度是否等于 stride 乘高度加 offset，最后看 dma-buf 总量与进程 fd 数。dumpsys meminfo 的 graphics 一栏能看出图形内存的趋势，内核的 dma-buf 信息能看到每块 buffer 的大小与进程归属。若是偏色，先比对 format 与 plane 顺序；若是错位，先比对 stride；若是黑块，先查 protected 与 usage。把这三类症状分开，能避免在错误的层次上改代码。如果 graphics 数值随页面切换阶梯上升而不回落，多半是缓存或池化策略；如果线性上涨，优先查泄漏。如果怀疑泄漏，连续抓三次 meminfo 比单次快照更有说服力。",
      },
      {
        type: "p",
        text: "工程上的习惯：按显示尺寸解码，不要先解原图再缩；复用 GraphicBuffer 或 AHardwareBuffer，避免每帧分配；AHardwareBuffer 用完必须 release，否则 fd 与内存都会泄漏；需要 CPU 读写的 buffer 不要同时要求 GPU 专用布局；跨进程传递时只传 handle，不要试图序列化像素。验证时用真实设备与真实分辨率，模拟器上的 stride 与格式往往不能代表量产机，尤其是折叠屏与外接显示。还要注意线程安全：同一块 GraphicBuffer 被两个线程同时 lock 会得到未定义结果，需要应用层加锁或各自持有。最后，分配器的能力因设备而异，不能假设某个 usage 组合在所有机型都能成功。把这些检查写成分配封装，比在每个调用点重复判断更可靠。",
      },
    ],
    interview: [
      {
        q: "为什么 GraphicBuffer 跨进程传递时不拷贝像素？",
        level: "高频",
        a: "分配器创建的是 dma-buf，handle 里带 fd、stride、format、usage 与尺寸，fd 可以通过 Binder 传递并被另一个进程映射或导入 GPU。像素留在同一块物理内存里，多个进程看到的是同一份内容。拷贝整块像素会带来数十毫秒的延迟与大量带宽，跨进程共享图形内存的意义就在于避免这次拷贝。",
      },
      {
        q: "stride 和 width 的区别是什么，为什么容易出错？",
        level: "高频",
        a: "width 是逻辑宽度，stride 是 GPU 与显示对齐后的物理行跨距，通常更大。按 width 计算行首会逐行累积偏移，画面越往下越斜。很多 API 同时暴露两者，开发者只看 width 就会踩坑。正确做法是用 describe 或 handle 里的 stride 计算偏移，并按 plane offset 处理多平面格式。",
      },
      {
        q: "usage 位缺失会导致什么性能问题？",
        level: "进阶",
        a: "缺少 GPU 采样或渲染位，系统可能仍能完成任务，但会退回 CPU 拷贝或 GPU 回读；缺少硬件合成位，图层可能无法走 overlay，被迫 GPU 合成；缺少 CPU 写位，lock 会失败或触发格式转换。这些回退通常不报错，只表现为帧率下降与功耗上升，因此分配时的 usage 要与真实使用方式严格一致。",
      },
      {
        q: "YUV 花屏通常从哪里查？",
        level: "进阶",
        a: "先确认 format 与 plane 数量、plane 顺序、每个 plane 的 offset 与 stride 是否与生产者写入时一致；再确认采样时用的色彩空间与范围；最后看分辨率是否为奇数，导致色度平面按二取一后尺寸不匹配。花屏与偏色是两类问题：花屏多是布局错，偏色多是格式或色彩空间错。",
      },
      {
        q: "protected buffer 为什么录屏是黑的？",
        level: "系统",
        a: "受保护内存由硬件安全通道解密与显示，普通进程没有映射权限，GPU 也不能把它采样到普通纹理。录屏与截图走的是普通进程的合成或读取路径，只能得到黑帧。这不是权限没申请，而是内容保护的设计目标。要验证播放是否正常，只能看显示输出或受保护的合成路径。",
      },
      {
        q: "图形内存持续上涨，你会怎么定位？",
        level: "系统",
        a: "先看 dumpsys meminfo 的 graphics 与进程 fd 数，判断是 GL 纹理、GraphicBuffer 还是匿名内存；再看 dma-buf 总量与归属进程；然后检查是否有每帧新建 Bitmap、未 release 的 AHardwareBuffer、未关闭的 ImageReader 或 Surface。最后用分配栈或分配计数确认热点。只盯 Java 堆会漏掉大部分图形内存。",
      },
    ],
    quiz: [
      {
        q: "Gralloc handle 跨进程传递的核心内容是？",
        options: [
          "整块像素数组",
          "fd 与描述内存布局的元数据",
          "Bitmap 对象的序列化结果",
          "GPU 的 shader 二进制",
        ],
        answer: 1,
        explanation: "跨进程传的是可共享的 fd 与 stride、format、usage 等描述，像素留在同一块 dma-buf 中，不做序列化拷贝。",
      },
      {
        q: "按 width 逐行拷贝导致画面斜切，正确应使用？",
        options: [
          "height",
          "stride",
          "format",
          "usage",
        ],
        answer: 1,
        explanation: "行首偏移必须用对齐后的 stride 计算，width 只是逻辑宽度；两者在多数设备上不相等。",
      },
      {
        q: "protected buffer 在普通进程中最典型的表现是？",
        options: [
          "可以正常读取",
          "映射失败或只能得到黑帧",
          "自动解密为 RGBA",
          "被转换成 YUV",
        ],
        answer: 1,
        explanation: "受保护内存不允许普通进程映射，录屏与截图拿到黑帧是设计行为，不是权限或编码器故障。",
      },
    ],
  },
  {
    id: "render-hdr-color",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 12,
    title: "HDR 与广色域上屏：从解码输出到合成器的颜色谈判",
    subtitle: "像素格式、传输函数与色调映射任何一环不匹配，画面不是发灰就是过曝。",
    minutes: 50,
    difficulty: 3,
    tags: ["HDR", "广色域", "ColorSpace", "tone mapping", "HWC", "SurfaceFlinger"],
    keyPoints: [
      "颜色管线分三段：应用输出像素与元数据、合成器做转换与色调映射、显示端按面板能力呈现，三段必须协商一致。",
      "sRGB、Display P3、BT.2020 是色域容器，PQ、HLG、sRGB 是传输函数，换色域不换传输就会偏色。",
      "10bit 只解决量化精度，HDR 还需要高动态传输函数、元数据与显示端支持，缺一项就会回落或裁剪。",
      "GPU 合成用 RenderEngine 做颜色转换，DEVICE 合成依赖 HWC 对格式与元数据的支持，两条路径的映射位置不同。",
      "发灰、过曝、暗部死黑、偏色分别指向传输函数、色调映射、范围与色域，不要用同一个开关治所有症状。",
    ],
    sections: [
      {
        type: "p",
        text: "同一部 HDR 电影，在 A 手机上高光通透，在 B 手机上整体发灰，在 C 手机上人脸偏绿；截一张图发到社交软件，画面又变得过曝。团队先怀疑片源，换了几个文件表现一致；又怀疑解码器，软解硬解都一样。问题往往不在某一个组件，而在颜色管线的三段没有对齐：应用交出的像素格式与元数据、合成器选择的转换路径、显示端的面板能力，任何一段按自己的假设解释颜色，最终画面就会偏离。HDR 不是把亮度拉高，而是一套关于绝对亮度、色域与传输函数的约定。颜色管理也不是某一个 API 的开关，而是链上多个角色的协商；任何一段沉默地按默认值处理，最终画面都会替它背锅。",
      },
      {
        type: "h",
        text: "三段颜色管线",
      },
      {
        type: "p",
        text: "第一段在应用与解码器：输出什么像素格式、什么传输函数、什么色域、是否带 HDR 元数据。第二段在合成器：client 合成由 GPU 把多层画进 client target，转换与色调映射在 RenderEngine 里完成；device 合成把层直接交给显示控制器，转换依赖 HWC 与面板能力。第三段在显示端：面板的峰值亮度、支持的 HDR 类型与色域决定最终能呈现多少。三段都按同一份约定工作，画面才正确；任何一段把 HDR 当 SDR 处理，就会发灰，任何一段重复做色调映射，就会过曝或暗部死黑。协商结果还会随内容变化：同一应用里 SDR 页面与 HDR 视频可能走不同的合成路径，切换时如果状态没有重置，就会出现一帧颜色突变。",
      },
      {
        type: "table",
        headers: ["环节", "关键参数", "配错的症状"],
        rows: [
          ["应用输出", "像素格式、传输函数、色域、范围", "发灰、偏色、暗部死黑"],
          ["HDR 元数据", "最大内容亮度、平均亮度、母版信息", "高光映射错误、亮度跳变"],
          ["合成器", "client 或 device、转换与色调映射", "二次映射、过曝"],
          ["显示端", "HDR 类型、峰值亮度、面板色域", "高光裁剪、颜色过饱和"],
          ["截图与录屏", "HDR 到 SDR 的转换策略", "截图发灰或过曝"],
        ],
      },
      {
        type: "p",
        text: "10bit 常被当成 HDR 的代名词，其实它只提高量化精度，减少渐变处的色带。真正的 HDR 还需要高动态的传输函数（PQ 或 HLG）、BT.2020 级别的色域、以及描述内容亮度的元数据；显示端还要声明支持对应的 HDR 类型。只把 surface 改成 10bit、传输函数仍是 sRGB，得到的只是更细腻的 SDR。反过来，8bit 加 PQ 也能承载 HDR 信号，但暗部与渐变容易出现色带。位深、传输函数、色域、元数据是四个独立维度，不能用一个开关概括。另一个常见误区是只看容器不看负载：文件里的 HDR 标志、编码器的 profile、解码器的输出格式可能不一致，以解码器实际输出的颜色标准为准，比相信文件名可靠。",
      },
      {
        type: "h",
        text: "格式、传输函数与元数据",
      },
      {
        type: "p",
        text: "色域回答能表示哪些颜色，传输函数回答亮度如何编码，两者经常被混为一谈。sRGB 与 Display P3 主要差在色域，BT.2020 为 HDR 提供了更大的容器；PQ 按绝对亮度编码，HLG 更接近传统伽马的向后兼容思路。HDR10 使用静态元数据描述最大内容亮度与平均亮度，Dolby Vision 使用动态元数据逐场景调整。应用侧要显式声明颜色空间与 HDR 模式，而不是假设系统会猜对；声明之后，合成器才能决定是直接透传、转换到面板色域，还是做一次色调映射。元数据不是装饰：最大内容亮度与平均亮度会影响映射曲线，母版亮度决定白点如何对齐；元数据丢失后，系统只能用保守默认值，画面会偏暗或偏灰。",
      },
      {
        type: "code",
        title: "检查解码输出与显示端的 HDR 能力",
        language: "java",
        code: "Window window = getWindow();\nwindow.setColorMode(ActivityInfo.COLOR_MODE_HDR);\n\nMediaFormat format = codec.getOutputFormat();\nint standard = format.getInteger(MediaFormat.KEY_COLOR_STANDARD);\nint transfer = format.getInteger(MediaFormat.KEY_COLOR_TRANSFER);\nint range = format.getInteger(MediaFormat.KEY_COLOR_RANGE);\nLog.d(TAG, \"standard=\" + standard + \" transfer=\" + transfer + \" range=\" + range);\n\nDisplay.HdrCapabilities caps = getDisplay().getHdrCapabilities();\nfor (int type : caps.getSupportedHdrTypes()) {\n    Log.d(TAG, \"hdr type=\" + type);\n}",
      },
      {
        type: "callout",
        tone: "warn",
        title: "HDR 不是把亮度拉高",
        text: "PQ 编码的是绝对亮度，把它当 sRGB 伽马解释会整体发灰；反过来把 SDR 硬拉到 HDR 会让高光过曝。色调映射应该在链路的最后一步做一次，前面各段只负责携带正确的元数据。重复映射比不映射更难查，因为每一段看起来都做了正确的事。",
      },
      {
        type: "h",
        text: "定位与验证",
      },
      {
        type: "p",
        text: "症状可以反推环节：整体发灰，多半是 HDR 被当 SDR 解码或缺少色调映射；高光一片死白，多半是 SDR 被当 HDR 或做了两次映射；暗部糊成黑块，先查 limited 与 full range 是否配错；颜色偏绿或偏紫，先查 YUV 格式与色域声明；渐变出现色带，先查位深与压缩。截图与录屏是另一条路径，系统会把 HDR 转到 SDR，转换策略不同，截图与屏幕不一致并不一定是显示错误。投屏与录屏又各有一条路径：投屏可能由接收端声明能力，录屏可能固定输出 SDR；同一内容在四条路径上表现不同是正常的，关键是每条路径都只映射一次。把症状与路径列成表逐项排除，比反复换片源高效。",
      },
      {
        type: "p",
        text: "验证要覆盖两端：在支持 HDR 的面板上确认峰值亮度与元数据生效，在 SDR 面板上确认色调映射没有把画面压死；同一段素材分别走 client 与 device 合成，比较颜色是否一致；用 dumpsys display 看 HDR 能力，用 dumpsys SurfaceFlinger 看层的颜色空间与合成路径；截图、录屏、投屏各验一次，因为它们各自有独立的转换。只在一台旗舰机上看好，无法证明管线正确。工程上的约束同样具体：只在源确实是 HDR 时申请 HDR 模式，不要把 SDR 内容硬升；显式声明颜色空间与范围，不要依赖默认；避免应用层与合成器各做一次色调映射；对 HDR 缩略图与分享图，先转 SDR 再编码。测试矩阵至少覆盖 HDR 面板、SDR 面板、截图与投屏四条路径；做到这些，HDR 才不会变成只在评测机上天亮、在用户手里发灰的功能。",
      },
    ],
    interview: [
      {
        q: "HDR 视频整体发灰，最常见的原因是什么？",
        level: "高频",
        a: "最常见是传输函数用错：内容按 PQ 或 HLG 编码，却被当成 sRGB 伽马解释，亮度被压回窄范围，画面就发灰。其次是元数据在解码或转码时丢失，合成器不知道这是 HDR，按 SDR 处理。还有一种是对 SDR 面板缺少色调映射，直接裁剪或线性压缩。先确认解码输出的颜色标准与传输函数，再确认合成路径有没有做映射。",
      },
      {
        q: "10bit 与 HDR 是什么关系？",
        level: "高频",
        a: "10bit 是位深，决定量化精度与渐变是否出 banding；HDR 是动态范围与颜色体积的约定，需要高动态传输函数、更大的色域、元数据与显示端支持。10bit 的 SDR 仍然是 SDR，8bit 的 PQ 也能承载 HDR 但容易出现色带。两者是独立维度，不能用位深判断是不是 HDR。",
      },
      {
        q: "色调映射应该在哪一层做，为什么强调只做一次？",
        level: "进阶",
        a: "理想位置是链路的最后一步：显示端或合成器根据面板能力，把内容亮度映射到可呈现范围。应用层只负责携带正确的传输函数、色域与元数据。如果应用先映射一次、合成器又映射一次，高光会被压两次，暗部也会被抬两次，画面发灰或过曝，而且每一段单独看都像是正确的。",
      },
      {
        q: "广色域内容显示在 sRGB surface 上会怎样？",
        level: "进阶",
        a: "如果颜色空间声明正确，系统会把广色域转换到 sRGB，超出色域的颜色被裁剪或映射，观感会变淡但不一定出错。如果声明缺失，系统按 sRGB 解释 P3 数据，颜色会过饱和、肤色偏红或偏绿。关键不是 surface 支持多广，而是数据与声明是否一致、转换是否发生。",
      },
      {
        q: "如何判断一条管线是否存在二次色调映射？",
        level: "系统",
        a: "用带高光与暗部阶梯的测试图，分别关闭应用侧映射、只保留系统映射，比较灰阶与高光是否变化；再看图层声明的颜色空间与合成路径，确认应用输出的是原始 HDR 还是已经映射过的 SDR。若关闭应用映射后画面反而更正常，说明之前发生了重复映射。最后用示波器或像素采样验证亮度曲线。",
      },
      {
        q: "截图与屏幕看到的不一致，如何解释？",
        level: "系统",
        a: "截图和录屏通常会把 HDR 转到 SDR，转换策略与屏幕的实时呈现不同：可能使用不同的色调映射曲线、不同的峰值亮度假设，甚至不同的色域目标。所以截图发灰或过曝不一定是显示错误。验证时要分别检查屏幕呈现与截图路径，确认转换只发生一次，并对比同一测试图在两条路径上的亮度与颜色。",
      },
    ],
    quiz: [
      {
        q: "HDR 画面整体发灰，优先怀疑？",
        options: [
          "传输函数被当成 SDR 解释，或缺少色调映射",
          "GPU 频率太低",
          "屏幕面板损坏",
          "存储读取太慢",
        ],
        answer: 0,
        explanation: "发灰是亮度被压回窄范围的典型表现，指向传输函数与色调映射；频率、面板与存储不会造成整体灰。",
      },
      {
        q: "10bit 位深的主要作用是？",
        options: [
          "减少渐变处的色带，但不是 HDR 的充分条件",
          "自动把 SDR 变成 HDR",
          "直接提高面板峰值亮度",
          "替代 HDR 元数据",
        ],
        answer: 0,
        explanation: "位深只影响量化精度；HDR 还需要高动态传输函数、色域、元数据与显示端支持。",
      },
      {
        q: "广色域内容未声明颜色空间，最可能？",
        options: [
          "颜色过饱和或偏色",
          "系统自动校正，没有影响",
          "只影响亮度，不影响颜色",
          "帧率自动提高",
        ],
        answer: 0,
        explanation: "声明缺失时系统按默认色域解释数据，广色域像素会被误读，表现为过饱和或肤色偏移。",
      },
    ],
  },
  {
    id: "render-triple-buffer",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 13,
    title: "三重缓冲与帧节奏：多一块 buffer 为什么会让操作更粘手",
    subtitle: "缓冲深度是延迟与抗抖动的交换，不是越大越流畅。",
    minutes: 45,
    difficulty: 3,
    tags: ["triple buffering", "BufferQueue", "vsync", "latency", "frame pacing", "Choreographer"],
    keyPoints: [
      "缓冲数就是流水线深度：双缓冲只有显示中与排队中两块，生产端没有可写槽位。",
      "三缓冲让生产端在等 vsync 时仍有 buffer 可写，用最多一帧的延迟换掉一次掉帧。",
      "队列满时生产端阻塞或按异步策略丢帧，表现是帧率够但操作慢半拍。",
      "延迟敏感场景要压流水线：云游戏、手写、VR 更怕一帧延迟，而不是偶发掉帧。",
      "量化方法是把排队时长与合成时长分开，用帧时间线与 buffer 时间戳对齐。",
    ],
    sections: [
      {
        type: "p",
        text: "云游戏手柄按下去，画面要过一会儿才动；手写笔的笔迹总比笔尖慢一点；滑动列表时帧率很稳，却总觉得粘手。这些抱怨常常出现在帧率并不低的设备上，原因不是掉帧，而是流水线里多排了一帧。缓冲数量决定了生产端能提前跑多远，也决定了输入到显示的固有延迟。三缓冲不是更流畅的同义词，它是一次明确的交换：用最多一帧的延迟，换掉一次可能发生的掉帧。这个结论在 90Hz 与 120Hz 上同样成立，只是每帧预算更短。更反直觉的是，缓冲越多，帧率可能越稳，但用户觉得越不跟手；厂商在游戏模式下常主动把队列压到两块，就是为了把这一帧抢回来。",
      },
      {
        type: "h",
        text: "双缓冲为什么会卡",
      },
      {
        type: "p",
        text: "显示控制器按 vsync 扫描，正在读的那块 buffer 不能同时被写。双缓冲只有两块：一块在显示，一块在排队。应用想在下一个 vsync 前画新帧时，如果排队那块还没被读走，就没有可写的槽位，只能等；等到下一轮，vsync 已经过去，这一帧就错过了。三缓冲多出第三块，应用在等 vsync 时仍有一块可写，画完可以排队，显示端读完当前帧后立刻切到下一块。代价是队列里可能同时存在显示中与已排队的帧，应用再画的一帧要排到更后面，输入到显示的路径变长。如果生产端在等 vsync 期间没有新帧可画，第三块也会空着，所以三缓冲只在生产端持续有活干时才有意义；换句话说，它买的是吞吐的连续性，不是单帧的速度。",
      },
      {
        type: "table",
        headers: ["缓冲数", "生产端可写", "典型延迟", "抗抖动", "内存与带宽"],
        rows: [
          ["2", "仅一块轮换", "最低", "差，易错过 vsync", "最小"],
          ["3", "通常有一块", "多约一帧", "好", "中等"],
          ["4", "更充裕", "再多一帧", "最好", "更大，易堆积"],
        ],
      },
      {
        type: "p",
        text: "队列满时，生产端的行为取决于模式：同步模式阻塞等待，异步模式覆盖最旧的排队帧。前者会把压力传回应用，表现为 dequeue 卡住；后者用丢帧维持低延迟，适合相机与视频。无论哪种，只要生产端长期跑在消费端前面，队列就会一直满，延迟稳定地多出一到两帧。判断是不是缓冲深度的问题，不能只看帧率，要把 queueBuffer 的时间戳与 present 的时间戳对齐，算出每一帧在队列里待了多久。这个排队时长与合成时长是两笔账，优化前者要改流水线，优化后者要改绘制或合成。反过来，如果应用每帧都要 30 毫秒，三缓冲也救不了 60 帧，只会让三块 buffer 轮流排队，延迟更高；先让单帧进入预算，再谈深度。",
      },
      {
        type: "code",
        title: "用 FrameMetrics 拆开一帧的各段耗时",
        language: "java",
        code: "// 用 FrameMetrics 观察一帧从输入到上屏的各段耗时\nwindow.addOnFrameMetricsAvailableListener((w, metrics, dropped) -> {\n    long input = metrics.getMetric(FrameMetrics.INPUT_HANDLING_DURATION);\n    long animation = metrics.getMetric(FrameMetrics.ANIMATION_DURATION);\n    long layout = metrics.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION);\n    long draw = metrics.getMetric(FrameMetrics.DRAW_DURATION);\n    long sync = metrics.getMetric(FrameMetrics.SYNC_DURATION);\n    long command = metrics.getMetric(FrameMetrics.COMMAND_DURATION);\n    long total = metrics.getMetric(FrameMetrics.TOTAL_DURATION);\n    Log.d(TAG, \"input=\" + input + \" anim=\" + animation + \" layout=\" + layout\n        + \" draw=\" + draw + \" sync=\" + sync + \" cmd=\" + command + \" total=\" + total);\n}, handler);",
      },
      {
        type: "callout",
        tone: "warn",
        title: "三缓冲不是银弹",
        text: "加缓冲能吸收抖动，但不会让慢的帧变快：每帧仍然要花那么多时间，只是排队更从容。对输入延迟敏感的场景，正确方向是减少每帧工作量、把渲染与输入对齐到同一个 vsync、必要时主动降低流水线深度，而不是继续加 buffer。",
      },
      {
        type: "h",
        text: "按场景选深度",
      },
      {
        type: "p",
        text: "视频播放与相机预览偏好异步与较深队列，因为源端节奏固定，丢一帧比整体延迟更可接受；游戏与手写偏好较浅队列，甚至主动关闭预排队，让输入尽快上屏；普通列表介于两者之间，系统默认的三缓冲通常已经够用。应用能直接控制的入口不多，但可以通过减少每帧工作量、避免在 draw 里做重活、把动画与滚动放到同一个帧回调里，间接降低队列堆积的概率。对自绘引擎，队列深度与交换间隔是必须显式设计的参数，不能沿用系统默认。对视频类应用，还要区分渲染帧率与源帧率：源是 24 帧时，强行按 60 帧排队只会增加无意义的延迟；按内容节奏而不是屏幕节奏排队，往往比调深度更有效。",
      },
      {
        type: "h",
        text: "量化排队与合成",
      },
      {
        type: "p",
        text: "量化方法：固定一段操作，记录输入事件时间、queueBuffer 时间、present 时间与显示刷新时刻，分别算出应用处理时长、排队时长、合成与显示时长。如果排队时长稳定地接近一个 vsync，说明流水线深度在起作用；如果排队时长波动很大，说明生产端节奏不稳，先查卡顿而不是改缓冲。Perfetto 的帧时间线与 winscope 的 buffer 时间戳能直接给出这些区间，--latency 则适合快速看趋势。注意不同工具的时钟域，直接相减会得到荒谬的负值。测量时把一次交互切成多段，比只记录一个端到端数字更容易定位；如果排队时长占比高，优先压深度，如果合成占比高，优先查 HWC 与带宽。",
      },
      {
        type: "p",
        text: "最后是取舍：多一块 buffer 不会让画面更清楚，也不会让 GPU 更快，它只是把等待换成排队。当用户抱怨跟手性时，先确认是不是缓冲深度与帧节奏的问题，再决定是压流水线还是优化单帧。把延迟拆成可测量的几段，比笼统地说优化渲染更有用。对折叠屏与高刷屏，还要按实际刷新率重算每帧预算，不能沿用 60Hz 的经验。一帧预算从 16.6 毫秒缩到 8.3 毫秒甚至更短，同样的排队深度带来的相对延迟更大，这就是为什么 120Hz 设备上三缓冲的粘滞感更明显。对 90Hz 与 120Hz，系统还可能按内容动态切换刷新率，排队深度的效果随刷新率变化，测试要覆盖实际档位。",
      },
    ],
    interview: [
      {
        q: "双缓冲在 vsync 下为什么容易掉帧？",
        level: "高频",
        a: "显示控制器正在读一块，另一块在排队，生产端没有第三块可写。如果应用在下一个 vsync 前想画新帧，而排队那块还没被读走，就只能等；等到有槽位时 vsync 已过，这一帧被推迟。掉帧不是绘制慢，而是没有可写的 buffer。三缓冲正是为这个等待准备的第三块。",
      },
      {
        q: "三缓冲带来的延迟具体加在哪里？",
        level: "高频",
        a: "加在排队深度上：应用画完的帧可能前面还有一帧在等显示，输入到上屏因此多出最多一个 vsync 的等待。它不是每帧都多一帧，而是最坏情况下多一帧，平均取决于生产端与消费端的相位。对 60Hz 屏幕，这就是约 16 毫秒的体感差异。",
      },
      {
        q: "异步模式与同步模式在队列满时的行为差异？",
        level: "进阶",
        a: "同步模式让生产端阻塞，背压传回应用，dequeue 可能超时；异步模式覆盖最旧的排队帧，用丢帧保持低延迟。前者适合交互式应用，因为问题会暴露；后者适合相机与视频，因为源端不能停。选择哪一种，取决于你更怕延迟还是更怕不可复现的丢帧。",
      },
      {
        q: "为什么自绘引擎要显式设计队列深度？",
        level: "进阶",
        a: "系统默认值是面向通用场景的折中，自绘引擎的帧节奏、输入采样与显示后端都不同。深度过浅会频繁错过 vsync，过深会引入额外延迟并放大 buffer 内存。引擎需要根据目标帧率、输入采样率与可接受的延迟，显式设置交换间隔与队列深度，并用实际测量验证，而不是沿用默认。",
      },
      {
        q: "如何测量输入到上屏的延迟？",
        level: "系统",
        a: "可以用高速相机拍下按键与屏幕变化，数帧数；也可以在应用内记录输入事件时间与 queueBuffer 时间，再与 present 时间戳对齐。硬件相机的精度受拍摄帧率限制，软件时间戳受时钟域影响，两者要交叉验证。分段测量比一个总数更有用，因为你能看出延迟在输入、绘制、排队还是合成。",
      },
      {
        q: "什么情况下应该主动降低缓冲数？",
        level: "系统",
        a: "当场景对跟手性极度敏感，且单帧工作量已经足够稳定时，例如手写、云游戏、VR 或相机取景。降低缓冲能减少排队，但会牺牲抗抖动，所以要配合帧率锁定、减少每帧工作与更严格的调度。降之前先确认掉帧不是绘制本身造成的，否则只是把延迟换成卡顿。",
      },
    ],
    quiz: [
      {
        q: "双缓冲在 vsync 前没有可写槽位的直接原因是？",
        options: [
          "一块在显示、一块在排队，没有第三块",
          "GPU 频率太低",
          "应用没有渲染权限",
          "屏幕刷新率过高",
        ],
        answer: 0,
        explanation: "双缓冲只有两个槽位，显示与排队各占一块时生产端无 buffer 可写，只能等消费端释放。",
      },
      {
        q: "三缓冲换来的主要收益是？",
        options: [
          "更高分辨率",
          "更强的抗抖动能力",
          "更低的固有延迟",
          "更少的内存占用",
        ],
        answer: 1,
        explanation: "第三块 buffer 让生产端在等 vsync 时仍可写，吸收一次调度抖动；代价是延迟与内存增加。",
      },
      {
        q: "帧率稳定但操作粘滞，最该测什么？",
        options: [
          "平均帧率",
          "输入到上屏的分段延迟与排队时长",
          "电池容量",
          "APK 体积",
        ],
        answer: 1,
        explanation: "帧率稳定说明没有明显掉帧，粘滞来自流水线排队；要测输入、绘制、排队与合成的分段耗时。",
      },
    ],
  },
  {
    id: "render-gpu-profile",
    domainId: "framework",
    module: "渲染与输入",
    moduleOrder: 14,
    title: "GPU 性能剖析：把 GPU 慢拆成填充率、带宽与管线停顿",
    subtitle: "帧时间只能告诉你慢了，计数器才能告诉你慢在哪一级。",
    minutes: 52,
    difficulty: 3,
    tags: ["GPU profiling", "Perfetto", "framestats", "overdraw", "bandwidth", "shader"],
    keyPoints: [
      "先分 CPU 提交与 GPU 执行：录制、上传、驱动调用属于 CPU 侧，填充、带宽、占用属于 GPU 侧。",
      "framestats 的 SwapBuffers 到 FrameCompleted 包含合成与排队，不能当成纯 GPU 时间。",
      "Perfetto 的 GPU 计数器在支持的数据源上给出频率、占用与带宽；厂商工具才能进一步给到停顿原因与管线阶段。",
      "首帧抖动多来自 shader 编译与管线创建，稳定态掉帧多来自过度绘制、纹理带宽与分辨率。",
      "固定场景、固定分辨率、关闭动态分辨率后再做对比，否则测到的只是噪声。",
    ],
    sections: [
      {
        type: "p",
        text: "开发者选项里的 GPU 渲染模式分析显示一片红色，于是团队开始换渲染库、换 shader、换分辨率，折腾一周后帧率没变。问题往往出在把帧慢直接等同于 GPU 慢：那条柱状图混合了 CPU 的录制、同步、提交与 GPU 的执行，红色只说明这一段总时长超了预算，不说明是谁超的。GPU 性能剖析的第一步不是打开某个工具，而是把 CPU 提交与 GPU 执行分开，再决定往哪一层深挖。否则工具越用越多，结论却越来越模糊。另一个常见误区是把系统卡顿也算到应用头上：合成、输入与调度都会占用帧预算，应用只能控制自己那一段。先把责任边界划清，再谈优化。把 CPU 侧与 GPU 侧的证据分开记录，比一个总耗时更有诊断价值。",
      },
      {
        type: "h",
        text: "CPU 提交与 GPU 执行是两笔账",
      },
      {
        type: "p",
        text: "HWUI 在 UI 线程录制 DisplayList，在渲染线程同步、上传纹理、发 GPU 命令，GPU 异步执行，最后通过栅栏通知完成。framestats 里的 DrawStart、SyncStart、IssueDrawCommandsStart、SwapBuffers、FrameCompleted 覆盖了这条链，但 SwapBuffers 到 FrameCompleted 之间还包含合成与排队，不能当成纯 GPU 时间。真正要回答的是：这段时间里 GPU 是在算、在等带宽、还是在等 CPU 提交下一批命令。只有把两笔账分开，优化才不会打空。一个简单的判据是看 CPU 侧是否已经空闲：CPU 空闲而帧仍慢，才轮到 GPU 侧的证据。如果 Trace 里 UI 线程与渲染线程都空着，而帧仍未完成，基本可以把嫌疑转到 GPU 或合成侧；反之，如果 CPU 侧一直满，先别急着测 GPU。",
      },
      {
        type: "table",
        headers: ["指标", "来源", "说明", "常见误判"],
        rows: [
          ["帧总时长", "framestats 与 gfxinfo", "含录制、同步、提交、合成", "当成纯 GPU 时间"],
          ["GPU 占用", "Perfetto 的 GPU 计数器", "执行单元忙碌比例", "占用高就一定是瓶颈"],
          ["频率与带宽", "Perfetto 与厂商工具", "降频与带宽饱和", "忽略温度与功耗墙"],
          ["过度绘制", "开发者选项与工具", "同一像素被写多次", "只看层数不看面积"],
          ["shader 编译", "trace 与日志", "首帧与切页抖动", "当成稳定态问题"],
        ],
      },
      {
        type: "p",
        text: "GPU 侧的瓶颈可以粗略分成三类：填充率、带宽与管线停顿。填充率不够，表现为高分辨率或大面积半透明时掉帧；带宽不够，表现为纹理采样多、分辨率高、多 pass 时掉帧，tile-based GPU 上尤其明显；管线停顿则来自 shader 分支、依赖纹理读取、渲染目标切换与同步等待。三类问题的优化手段不同：填充率要减面积与混合，带宽要压纹理与 pass，停顿要改 shader 与状态切换。用同一个降分辨率去套所有问题，往往只能缓解其中一类，甚至把瓶颈转移到别处。对过度绘制，除了看层数，还要看覆盖面积：一层全屏半透明的代价可能高于十层小图标；开发者选项的显示过度绘制只能定性，真正定量要靠工具或逐层关闭做对比。",
      },
      {
        type: "code",
        title: "采集帧分段与 GPU 计数器",
        language: "shell",
        code: "# 打开 HWUI 的绘制统计，先确认掉帧发生在哪一段\nadb shell setprop debug.hwui.profile true\nadb shell setprop debug.hwui.profile.maxframes 200\n\n# 每帧的分段耗时\nadb shell dumpsys gfxinfo com.demo.app framestats\n\n# 抓 GPU 计数器、频率与调度\nadb shell perfetto -o /data/misc/perfetto-traces/gpu.pftrace -t 10s gfx gpu freq sched\nadb pull /data/misc/perfetto-traces/gpu.pftrace\n\n# 关闭统计，避免长期开销\nadb shell setprop debug.hwui.profile false",
      },
      {
        type: "callout",
        tone: "warn",
        title: "占用 100% 不等于瓶颈",
        text: "GPU 占用高只说明执行单元忙，可能是有效工作，也可能是在等内存。反过来，占用不高也可能因为栅栏等待或提交不足而掉帧。把占用与帧时长、带宽、频率一起看，才能判断是算力、带宽还是同步问题。",
      },
      {
        type: "h",
        text: "做一次可复现的对比实验",
      },
      {
        type: "p",
        text: "先固定变量：同一台设备、同一段场景、同一分辨率、关闭动态分辨率与可变刷新率、预热 shader、清后台。然后只改一个因素，例如把某张纹理从 4K 降到显示尺寸，或把一层半透明改成不透明，记录帧时长分布而不是平均值。平均值会掩盖长尾，用户感知的是第 95 与第 99 百分位。每轮实验都保留 Perfetto trace 与 gfxinfo，确认改动真的作用在预期的阶段，而不是被别的瓶颈掩盖。温度也会改变结论，长跑前后要记录频率。第 95 百分位比平均值更能代表卡顿，因为用户记住的是那几次明显的停顿；样本量要足够，至少覆盖几十次交互。如果分布是双峰，说明存在两种不同的执行路径，要分开分析。",
      },
      {
        type: "h",
        text: "工具选择与实验纪律",
      },
      {
        type: "p",
        text: "工具链上，Perfetto 适合看系统级时间线与 GPU 计数器，Android GPU Inspector、Arm Streamline、Snapdragon Profiler 能给出更细的管线阶段与停顿原因，RenderDoc 适合抓单帧的 draw call 与资源。工具越细，越要注意采样开销与代表性：抓帧会改变时序，长时间采集会发热降频。把工具输出与用户场景对齐，比追求更细的计数器更重要。对线上问题，先靠 framestats 与日志缩小范围，再决定是否值得抓一次重工具。如果厂商工具与 Perfetto 的结论冲突，优先相信能解释帧时长分布的那个，并回到单变量实验验证；工具之间的口径差异很常见，别把时间花在争论数字上。",
      },
      {
        type: "p",
        text: "优化顺序建议：先减工作量（少画、少混合、少 pass），再减数据量（纹理压缩、按需分辨率），然后才是 shader 与管线细节；每一步都用同一组指标验证，避免改了很多却不知道哪个有效。最后记住，GPU 剖析的目标不是把占用打满或打空，而是在目标帧率下留出稳定的余量。对中低端机，留余量比冲峰值更有价值，因为温度与降频会把峰值吃掉。对低端机，减少一层离屏渲染或一张大纹理，往往比调 shader 更快见效；对旗舰机，瓶颈可能转移到带宽与分辨率，优化策略要随设备分层。同一款应用在不同档位设备上应该有不同的一档画质，而不是一套参数硬扛。线上采样要注意开销与隐私，不要长期打开高开销的 GPU 计数器。",
      },
    ],
    interview: [
      {
        q: "为什么要先区分 CPU 提交与 GPU 执行？",
        level: "高频",
        a: "两者的优化手段完全不同：CPU 侧是录制、同步、上传与驱动调用，GPU 侧是填充、带宽与占用。如果不区分，看到帧慢就去降分辨率或换 shader，可能只是在错误的方向上折腾。framestats 能给出分段，但 SwapBuffers 之后还混有合成与排队，必须结合 Perfetto 的线程与 GPU 计数器才能定责。",
      },
      {
        q: "framestats 里哪一段不能当成 GPU 时间？",
        level: "高频",
        a: "SwapBuffers 到 FrameCompleted 之间不能。这段包含合成器处理、buffer 排队与显示提交，GPU 可能已经画完，也可能还在等。纯 GPU 执行要看 GPU 计数器与完成栅栏，或者用厂商工具的管线阶段。把这段直接当 GPU 时间，会把合成与排队问题误判成算力不足。",
      },
      {
        q: "填充率、带宽与管线停顿分别有什么症状？",
        level: "进阶",
        a: "填充率不足在高分辨率、大面积半透明或复杂混合时掉帧；带宽不足在纹理采样多、多 pass、高分辨率时掉帧，tile-based GPU 上更明显；管线停顿来自 shader 分支、依赖纹理读取、渲染目标切换与同步，表现为占用不高但帧慢。三者的实验手段不同：减面积、压纹理、改 shader 与状态。",
      },
      {
        q: "为什么 GPU 占用 100% 仍不能断定是算力瓶颈？",
        level: "进阶",
        a: "占用只说明执行单元忙，忙碌可能来自有效计算，也可能来自等待内存或重复的无效工作。若带宽饱和，增加算力没用；若过度绘制严重，减 shader 复杂度也没用。要把占用与帧时长、带宽、频率、温度一起看，并用单变量实验确认改动是否真的改变了目标指标。",
      },
      {
        q: "首帧卡顿与稳定态卡顿的根因有什么不同？",
        level: "系统",
        a: "首帧卡顿多来自 shader 编译、管线创建、纹理首次上传与资源解码，属于一次性成本；稳定态卡顿多来自填充率、带宽、过度绘制与提交节奏，属于持续成本。两者的优化手段不同：前者靠预热、缓存与异步编译，后者靠减工作量与压带宽。把首帧问题当稳定态优化，通常收效甚微。",
      },
      {
        q: "你会如何设计一次可信的 GPU 对比实验？",
        level: "系统",
        a: "固定设备、场景、分辨率、刷新率与温度起点，关闭动态分辨率与可变刷新率，预热 shader，清后台；一次只改一个变量，记录帧时长分布的第 95 与第 99 百分位，而不是平均值；同时保留 trace 与计数器，确认改动作用在预期阶段；重复多轮并交换顺序，排除温度与调度漂移。最后用同一套指标复测，避免只挑好看的样本。",
      },
    ],
    quiz: [
      {
        q: "SwapBuffers 到 FrameCompleted 可以直接当成 GPU 时间吗？",
        options: [
          "可以，这就是纯 GPU 执行",
          "不可以，还包含合成与排队",
          "只在 Vulkan 下可以",
          "只在 60Hz 下可以",
        ],
        answer: 1,
        explanation: "这段覆盖合成器处理与 buffer 排队，GPU 可能早已完成；纯 GPU 时间要看计数器与完成栅栏。",
      },
      {
        q: "framestats 中 SyncStart 到 IssueDrawCommandsStart 变长，优先怀疑？",
        options: [
          "GPU 算力不足",
          "同步或资源准备被拖住",
          "屏幕损坏",
          "输入法抢占焦点",
        ],
        answer: 1,
        explanation: "这段覆盖同步树、上传资源与准备绘制，变长通常说明主线程被占或资源准备慢，而不是 GPU 算力。",
      },
      {
        q: "首帧抖动最常见的原因？",
        options: [
          "shader 编译与管线创建",
          "电池老化",
          "网络延迟",
          "存储碎片",
        ],
        answer: 0,
        explanation: "首帧要编译 shader、创建管线并首次上传资源，这些一次性成本是首帧抖动的主要来源。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_RENDER_A_CHECKS = {
  "render-blast": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "BLAST 相比旧模型，最核心的变化是？",
      options: [
        "buffer 与窗口几何在同一个 SurfaceControl 事务中提交",
        "取消了 BufferQueue，改用共享内存",
        "把 GPU 合成改为 CPU 合成",
        "让应用直接调用 HWC 接口",
      ],
      answer: 0,
      explanation:
        "BLAST 的原子性来自把 setBuffer 与几何、alpha 合并进同一个事务；队列仍然存在，合成路径也没有被替换。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "BLASTBufferQueue 的队列所有权在谁手上？",
      options: [
        "SurfaceFlinger",
        "应用进程",
        "HWC",
        "Gralloc 分配器",
      ],
      answer: 1,
      explanation:
        "BLASTBufferQueue 在应用侧持有 BufferQueue，消费端仍由 SurfaceFlinger 持有；所有权移动让入队与事务能在同进程组装。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "SurfaceView 使用 BLAST 队列后，滚动同步改善的直接原因是？",
      options: [
        "内容 buffer 与宿主窗口几何同批提交",
        "视频解码速度提高",
        "图层数量自动减少",
        "GPU 频率被锁定在最高档",
      ],
      answer: 0,
      explanation:
        "同步改善来自提交的原子性，而不是解码或频率；只要事务与 buffer 分属两条通道，解码再快也会错拍。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "queueBuffer 返回成功后画面仍未更新，最该先查什么？",
      options: [
        "事务是否真正 apply，且 setBuffer 指向刚入队的 buffer",
        "屏幕亮度是否足够",
        "应用签名是否匹配",
        "进程内存是否超过阈值",
      ],
      answer: 0,
      explanation:
        "queueBuffer 成功只证明 buffer 进了队列；画面更新还要求携带 setBuffer 的事务被合成器应用，二者必须配对。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "surfaceDestroyed 之后继续 queueBuffer，最可能发生什么？",
      options: [
        "系统自动把 buffer 转交给新的 Surface",
        "buffer 被丢弃或报 abandoned",
        "自动重建 Surface 并继续渲染",
        "降级为 CPU 绘制",
      ],
      answer: 1,
      explanation:
        "Surface 销毁后消费者已断开，入队找不到有效队列，只能丢弃或报 abandoned；继续调用还会放大日志与功耗。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "自绘代码绕过 BLAST，一边 queueBuffer 一边单独改 SurfaceControl，最可能？",
      options: [
        "跨进程次数更少，性能更好",
        "位置与内容重新错拍，回到两条通道的老问题",
        "自动获得事务完成回调",
        "队列深度自动增加",
      ],
      answer: 1,
      explanation:
        "BLAST 的价值就是合并提交；绕过它分别提交 buffer 与几何，等于主动放弃原子性，错拍会重新出现。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "线上偶发闪一帧旧画面，最有效的取证组合是？",
      options: [
        "连续截图对比像素",
        "winscope 看事务与 buffer 是否成对，配合 SurfaceFlinger trace 看 apply 与 acquire 顺序",
        "只统计崩溃率",
        "检查 APK 体积变化",
      ],
      answer: 1,
      explanation:
        "闪旧帧是提交顺序问题，只有把事务序号与 buffer 序号对齐才能定位；截图与崩溃率都抓不到这类时序问题。",
    },
  ],
  "render-bufferqueue": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "slot 从 QUEUED 迁移到 ACQUIRED 由谁完成？",
      options: [
        "生产端的 queueBuffer",
        "消费端的 acquireBuffer",
        "Gralloc 分配器",
        "HWC 的 presentDisplay",
      ],
      answer: 1,
      explanation:
        "queueBuffer 把 DEQUEUED 变成 QUEUED；真正取走并占用 slot 的是消费端的 acquireBuffer。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "dequeueBuffer 返回的栅栏语义是？",
      options: [
        "本轮写入已经完成",
        "上一轮消费者已释放，写之前需要等待",
        "显示控制器已经开始扫描",
        "GPU 已经完成合成",
      ],
      answer: 1,
      explanation:
        "dequeue 返回的是释放栅栏，保护生产端不在消费者读完前覆盖像素；写完的证明是 queue 时交出的 acquire 栅栏。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "生产端真正阻塞在 dequeue 的条件是？",
      options: [
        "没有空闲 slot 可写",
        "GPU 频率过低",
        "屏幕刷新率过高",
        "应用没有网络权限",
      ],
      answer: 0,
      explanation:
        "dequeue 需要 FREE slot；所有 slot 都在排队或被消费端持有时只能等待，与 GPU 频率和刷新率没有直接关系。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "消费端长期不释放 buffer，后果是？",
      options: [
        "队列自动扩容，没有影响",
        "对应 slot 停在 ACQUIRED，最终拖住生产端",
        "系统自动重建该 slot",
        "帧率会自动提高",
      ],
      answer: 1,
      explanation:
        "释放是 slot 回到 FREE 的唯一路径；漏掉一次就少一个可用槽位，累积后生产端必然阻塞。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "异步模式在队列满时的策略是？",
      options: [
        "让生产端无限阻塞",
        "覆盖最旧的排队帧，用丢帧换低延迟",
        "自动扩大队列深度",
        "提升屏幕刷新率",
      ],
      answer: 1,
      explanation:
        "异步模式不背压，而是丢弃最旧的排队帧；代价是丢帧不可复现，适合相机与视频这类源端不能停的场景。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "相机预览周期黑屏，dumpsys 显示某 slot 长期停在 ACQUIRED，优先怀疑？",
      options: [
        "相机传感器故障",
        "消费端未及时释放，或栅栏一直未完成",
        "屏幕刷新率太低",
        "应用没有存储权限",
      ],
      answer: 1,
      explanation:
        "ACQUIRED 不归零说明消费端占着 slot；先查释放路径与栅栏，再查 Surface 生命周期，不要先换硬件。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要证明卡顿发生在生产端还是消费端，最直接的证据是？",
      options: [
        "平均帧率",
        "队列深度、各 slot 状态与入队出队时间戳",
        "电池温度",
        "APK 体积",
      ],
      answer: 1,
      explanation:
        "队列账本能区分不产帧与不释放；平均帧率会把两侧的问题混在一起，无法定责。",
    },
  ],
  "render-gralloc": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Gralloc handle 跨进程传递的核心内容是？",
      options: [
        "整块像素数组",
        "fd 与描述内存布局的元数据",
        "Bitmap 对象的序列化结果",
        "GPU 的 shader 二进制",
      ],
      answer: 1,
      explanation:
        "跨进程传的是可共享的 fd 与 stride、format、usage 等描述，像素留在同一块 dma-buf 中，不做序列化拷贝。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "按 width 逐行拷贝导致画面斜切，正确应使用？",
      options: [
        "height",
        "stride",
        "format",
        "usage",
      ],
      answer: 1,
      explanation:
        "行首偏移必须用对齐后的 stride 计算，width 只是逻辑宽度；两者在多数设备上不相等。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "缺少硬件相关 usage 位可能导致？",
      options: [
        "GPU 自动超频",
        "退化为 CPU 拷贝、GPU 回读或合成回落",
        "自动提高分辨率",
        "免除运行时权限",
      ],
      answer: 1,
      explanation:
        "usage 决定访问路径，缺硬件位往往不报错，只表现为慢路径与功耗上升；分配时的位要与真实用途一致。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "YUV 格式出现花屏，优先检查？",
      options: [
        "plane 数量、顺序与各 plane 的 offset 和 stride",
        "屏幕亮度",
        "应用签名",
        "网络带宽",
      ],
      answer: 0,
      explanation:
        "YUV 的平面布局与偏移最容易配错；花屏多是布局错，偏色则更多是格式或色彩空间错。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "protected buffer 在普通进程中最典型的表现是？",
      options: [
        "可以正常读取",
        "映射失败或只能得到黑帧",
        "自动解密为 RGBA",
        "被转换成 YUV",
      ],
      answer: 1,
      explanation:
        "受保护内存不允许普通进程映射，录屏与截图拿到黑帧是设计行为，不是权限或编码器故障。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "某机型预览偏绿，换机型正常，最合理的排查顺序是？",
      options: [
        "先改 UI 颜色",
        "先比对 format 与 plane 顺序，再校验 stride 与 usage",
        "先申请相机权限",
        "先把 GPU 频率锁到最高",
      ],
      answer: 1,
      explanation:
        "偏绿指向格式或平面布局，错位才指向 stride；按元数据逐项比对，比盲目改代码有效。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "图形内存持续上涨且进程 fd 增多，优先怀疑？",
      options: [
        "纹理复用太多",
        "AHardwareBuffer 或 GraphicBuffer 未 release",
        "屏幕分辨率太高",
        "输入法占用内存",
      ],
      answer: 1,
      explanation:
        "fd 与 graphics 同时上涨，常见于分配后未释放；复用纹理不会导致 fd 单调增加。",
    },
  ],
  "render-hdr-color": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "三段颜色管线中，合成器这一段的主要职责是？",
      options: [
        "决定应用输出什么像素格式",
        "做颜色转换与色调映射，把内容送到显示端",
        "直接提高面板峰值亮度",
        "负责解码压缩码流",
      ],
      answer: 1,
      explanation:
        "合成器承接应用输出并向显示端呈现，负责 client 或 device 路径上的转换与映射；解码与面板亮度不在这一段。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "色域与传输函数的区别是？",
      options: [
        "色域决定能表示哪些颜色，传输函数决定亮度如何编码",
        "两者是同一个概念",
        "色域决定亮度，传输函数决定分辨率",
        "传输函数只影响帧率",
      ],
      answer: 0,
      explanation:
        "色域是颜色体积的边界，传输函数是亮度与编码值的映射；只换色域不换传输，颜色与亮度都会错。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "只把 Surface 改成 10bit，能否得到 HDR？",
      options: [
        "能，位深就是 HDR",
        "不能，还需要高动态传输函数、元数据与显示端支持",
        "只要 GPU 支持就能",
        "只要屏幕足够大就能",
      ],
      answer: 1,
      explanation:
        "10bit 只提高量化精度；HDR 还依赖 PQ 或 HLG、BT.2020 级色域、元数据与面板能力。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "色调映射应该做几次、在哪里做？",
      options: [
        "每一层各做一次",
        "在链路末端做一次，按目标显示能力映射",
        "解码时连续做两次",
        "完全不需要",
      ],
      answer: 1,
      explanation:
        "映射应发生在最后一步；重复映射会压两次高光、抬两次暗部，且每段单独看都正确，最难排查。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "HDR 画面整体发灰，优先怀疑？",
      options: [
        "传输函数被当 SDR 解释，或缺少色调映射",
        "GPU 频率过低",
        "存储读取慢",
        "触摸采样率低",
      ],
      answer: 0,
      explanation:
        "发灰说明亮度被压回窄范围，指向传输函数与映射；频率、存储与触摸不会改变整体亮度分布。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "HDR 片源在 SDR 面板上播放，正确行为是？",
      options: [
        "直接裁剪高光，保留中间调",
        "由系统做一次 HDR 到 SDR 的色调映射",
        "拒绝播放并提示不支持",
        "把面板亮度强制拉到最高",
      ],
      answer: 1,
      explanation:
        "SDR 面板需要一次目标明确的色调映射；直接裁剪会丢失高光细节，拒绝播放与拉满亮度都不是通用方案。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "截图比屏幕暗且发灰，最合理的验证是？",
      options: [
        "直接认定显示子系统损坏",
        "对比截图路径的 HDR 到 SDR 转换策略与屏幕呈现，确认是否重复映射",
        "只看 GPU 占用率",
        "更换数据线",
      ],
      answer: 1,
      explanation:
        "截图与屏幕是两条转换路径，策略不同就会不一致；要分别验证映射次数与目标色域，而不是先换硬件。",
    },
  ],
  "render-triple-buffer": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "双缓冲在 vsync 前没有可写槽位的直接原因是？",
      options: [
        "一块在显示、一块在排队，没有第三块",
        "GPU 频率太低",
        "应用没有渲染权限",
        "屏幕刷新率过高",
      ],
      answer: 0,
      explanation:
        "双缓冲只有两个槽位，显示与排队各占一块时生产端无 buffer 可写，只能等消费端释放。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "三缓冲换来的主要收益是？",
      options: [
        "更高分辨率",
        "更强的抗抖动能力",
        "更低的固有延迟",
        "更少的内存占用",
      ],
      answer: 1,
      explanation:
        "第三块 buffer 让生产端在等 vsync 时仍可写，吸收一次调度抖动；代价是延迟与内存增加。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "队列长期满时，输入到显示的延迟通常？",
      options: [
        "降低",
        "稳定地多出一到两帧",
        "完全不变",
        "降为零",
      ],
      answer: 1,
      explanation:
        "生产端长期跑在消费端前面，队列一直满，延迟稳定增加；帧率可能仍满，但跟手性变差。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "异步模式在队列满时的策略是？",
      options: [
        "阻塞生产端",
        "覆盖最旧的排队帧",
        "自动扩大队列",
        "提升刷新率",
      ],
      answer: 1,
      explanation:
        "异步模式用丢帧保持低延迟，适合相机与视频；交互式应用更常用同步背压来暴露问题。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "输入延迟敏感的场景，更合理的做法是？",
      options: [
        "继续加深队列吸收抖动",
        "压浅流水线，同时减少单帧工作量",
        "提高渲染分辨率",
        "增加全屏半透明层",
      ],
      answer: 1,
      explanation:
        "深队列会增加固有延迟；跟手性优先时要压深度，并保证单帧能稳定进入预算，避免用掉帧换延迟。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "帧率稳定但操作粘滞，最该测什么？",
      options: [
        "平均帧率",
        "输入到上屏的分段延迟与排队时长",
        "电池容量",
        "APK 体积",
      ],
      answer: 1,
      explanation:
        "帧率稳定说明没有明显掉帧，粘滞来自流水线排队；要测输入、绘制、排队与合成的分段耗时。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "把缓冲数从 3 降到 2 后偶发掉帧但更跟手，说明？",
      options: [
        "延迟与抗抖动之间存在交换，需要按场景取舍",
        "缓冲越少一定越好",
        "GPU 性能突然提升",
        "屏幕刷新率自动提高",
      ],
      answer: 0,
      explanation:
        "降深度减少了排队延迟，也减少了吸收抖动的余量；这是取舍而不是单向优化。",
    },
  ],
  "render-gpu-profile": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SwapBuffers 到 FrameCompleted 可以直接当成 GPU 时间吗？",
      options: [
        "可以，这就是纯 GPU 执行",
        "不可以，还包含合成与排队",
        "只在 Vulkan 下可以",
        "只在 60Hz 下可以",
      ],
      answer: 1,
      explanation:
        "这段覆盖合成器处理与 buffer 排队，GPU 可能早已完成；纯 GPU 时间要看计数器与完成栅栏。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "framestats 中 SyncStart 到 IssueDrawCommandsStart 变长，优先怀疑？",
      options: [
        "GPU 算力不足",
        "同步或资源准备被拖住",
        "屏幕损坏",
        "输入法抢占焦点",
      ],
      answer: 1,
      explanation:
        "这段覆盖同步树、上传资源与准备绘制，变长通常说明主线程被占或资源准备慢，而不是 GPU 算力。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "判断是否带宽瓶颈，最有用的组合是？",
      options: [
        "只看平均帧率",
        "GPU 计数器，配合分辨率、纹理与 pass 数的单变量对比",
        "只看 CPU 占用",
        "只看 Java 堆大小",
      ],
      answer: 1,
      explanation:
        "带宽要看频率、占用与纹理负载；只有做单变量对比，才能确认改动是否真的改变了目标指标。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "首帧抖动最常见的原因是？",
      options: [
        "shader 编译与管线创建",
        "电池老化",
        "网络延迟",
        "存储碎片",
      ],
      answer: 0,
      explanation:
        "首帧要编译 shader、创建管线并首次上传资源，这些一次性成本是首帧抖动的主要来源。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "GPU 占用 100% 说明什么？",
      options: [
        "一定是算力瓶颈",
        "执行单元忙，但仍需结合帧时长与带宽判断",
        "GPU 已经损坏",
        "应用没有任何绘制",
      ],
      answer: 1,
      explanation:
        "占用高可能是有效计算，也可能在等内存；要结合帧时长、带宽与频率，才能判断瓶颈类型。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "中端机掉帧、旗舰机正常，最合理的下一步是？",
      options: [
        "直接替换渲染库",
        "固定场景对比 GPU 计数器与帧分段，定位差异阶段",
        "提高屏幕亮度",
        "增加 buffer 数量",
      ],
      answer: 1,
      explanation:
        "机型差异要先定位到具体阶段，再决定优化方向；换库与加 buffer 都是未经证据的猜测。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "做了纹理压缩后帧率没有变化，最可能？",
      options: [
        "瓶颈不在带宽，可能在填充率或提交阶段",
        "纹理压缩一定无效",
        "设备不支持纹理",
        "应用没有重启",
      ],
      answer: 0,
      explanation:
        "压缩只降低带宽压力；若帧率不变，说明瓶颈在别处，应回到分段数据重新定位。",
    },
  ],
};

export const FRAMEWORK_PLUS2_RENDER_A_CAPSTONES = {
  "render-blast": {
    title: "场景：分屏拖动时视频画面追不上边框",
    scenario:
      "视频通话应用用 SurfaceView 显示远端画面。分屏拖动分隔条时，边框跟手，画面明显滞后，松手后约 200 毫秒才对齐；旋转屏幕后偶发一次旧画面闪现。日志没有崩溃，帧率统计正常。团队先在 onDraw 里加同步、又把 SurfaceView 换成 TextureView，前者无效，后者解决了滞后但内存上涨。请判断根因并给出方案。",
    questions: [
      {
        q: "要解释拖动时画面滞后，最可能的根因是？",
        options: [
          "buffer 与窗口几何分属两条通道，到达合成器的顺序不定",
          "视频解码速度太慢",
          "GPU 频率被系统限制",
          "输入法抢走了窗口焦点",
        ],
        answer: 0,
        explanation:
          "拖动只改几何、解码仍按原速，滞后来自提交不同步；解码与频率解释不了松手后突然对齐。",
      },
      {
        q: "换成 TextureView 为什么有效，但也有代价？",
        options: [
          "内容画进宿主 RenderNode，天然同帧，但多一次纹理拷贝与合成",
          "解码更快，但更耗电",
          "不使用 GPU，所以更省电",
          "自动降低分辨率以换取同步",
        ],
        answer: 0,
        explanation:
          "TextureView 把内容并入宿主绘制，消除了独立图层的提交错拍；代价是额外拷贝与合成开销。",
      },
      {
        q: "若保留 SurfaceView，正确的修复与验证是？",
        options: [
          "改用 BLAST 队列并让 buffer 与几何同事务提交，用 winscope 验证配对",
          "关闭硬件加速，全部用 CPU 绘制",
          "在拖动时 sleep 等待画面追上",
          "禁用屏幕旋转",
        ],
        answer: 0,
        explanation:
          "BLAST 让提交原子化；验证要看事务与 buffer 是否成对，而不是靠主观观察或关闭功能。",
      },
    ],
  },
  "render-bufferqueue": {
    title: "场景：相机预览周期黑屏，日志报 dequeueBuffer timed out",
    scenario:
      "相机应用预览每隔几秒黑一下，约 300 毫秒后恢复；logcat 出现 dequeueBuffer timed out 与 BufferQueue abandoned。内存正常，恢复后帧率能回到 30 帧。团队怀疑相机 HAL，但同一 HAL 在系统相机上正常。请判断队列里发生了什么，并给出修复与验证方案。",
    questions: [
      {
        q: "最可能的直接原因是？",
        options: [
          "某个 slot 停在 ACQUIRED，消费端没有及时释放",
          "相机传感器损坏",
          "屏幕刷新率太低",
          "应用没有存储权限",
        ],
        answer: 0,
        explanation:
          "黑屏后能恢复，说明硬件仍在出帧；dequeue 超时与 slot 不归零指向释放路径，而不是传感器。",
      },
      {
        q: "日志里的 abandoned 通常意味着？",
        options: [
          "消费端断开，Surface 已失效",
          "队列自动扩容",
          "GPU 被超频",
          "帧率被提升",
        ],
        answer: 0,
        explanation:
          "abandoned 表示消费者断开连接，生产端继续入队只会失败；它通常与 Surface 生命周期错误同时出现。",
      },
      {
        q: "修复后的验证方案，最有价值的是？",
        options: [
          "只看平均帧率",
          "同时看 slot 状态、释放时机与 Surface 生命周期，并反复进出页面",
          "只看进程内存",
          "只测拍照功能",
        ],
        answer: 1,
        explanation:
          "队列问题要在队列账本与生命周期上验证；只测帧率或拍照会漏掉异常路径上的泄漏。",
      },
    ],
  },
  "render-gralloc": {
    title: "场景：1080P 图片写入后斜切，录屏又是黑块",
    scenario:
      "自研滤镜把 Bitmap 写进 GraphicBuffer，再交给 GPU 采样。1080P 下图像从第二行开始整体右移，越往下越明显；换成 720P 后错位变小但没有消失。另一个页面用 protected buffer 播放版权视频，录屏时画面全黑，用户投诉截不到图。请判断两处问题所在的层次。",
    questions: [
      {
        q: "图像斜切的根因是？",
        options: [
          "用 width 而不是 stride 计算行偏移",
          "颜色空间配置错误",
          "GPU 频率不足",
          "系统内存不足",
        ],
        answer: 0,
        explanation:
          "逐行错位且越往下越明显，是行跨距用错；颜色空间与频率不会产生这种几何偏移。",
      },
      {
        q: "换成 720P 后错位变小，说明什么？",
        options: [
          "stride 与 width 的差值随宽度变化，换分辨率只是改变了差值",
          "分辨率越低，渲染越准确",
          "滤镜算法带有随机性",
          "屏幕本身存在缺陷",
        ],
        answer: 0,
        explanation:
          "对齐后的 stride 通常大于 width，且差值随设备与宽度变化；换分辨率只是减小了累积误差。",
      },
      {
        q: "录屏时 protected 内容全黑，正确解释是？",
        options: [
          "protected buffer 不可映射到普通进程，黑帧是设计行为",
          "应用没有申请存储权限",
          "视频编码器损坏",
          "设备存储空间不足",
        ],
        answer: 0,
        explanation:
          "受保护内容只走安全显示路径，录屏与截图无法读取；这属于内容保护，不是权限或编码器问题。",
      },
    ],
  },
  "render-hdr-color": {
    title: "场景：HDR 电影在部分手机上发灰，截图又过曝",
    scenario:
      "视频应用上线 HDR 片源。A 机型是 HDR 面板，高光通透；B 机型是 SDR 面板，整体发灰；C 机型人脸偏绿。用户截图分享时，画面又明显过曝。同一片源在软解与硬解下表现一致，日志没有解码错误。请判断颜色管线在哪几段失配，并给出修复与验证方案。",
    questions: [
      {
        q: "B 机型整体发灰，最可能的原因是？",
        options: [
          "HDR 内容没有做 HDR 到 SDR 的色调映射，PQ 被当 SDR 解释",
          "屏幕亮度不够高",
          "解码器完全失败",
          "网络带宽不足",
        ],
        answer: 0,
        explanation:
          "SDR 面板需要一次目标明确的映射；缺少映射时高动态内容被压回窄范围，表现为整体发灰，而不是解码失败。",
      },
      {
        q: "C 机型人脸偏绿，优先检查？",
        options: [
          "YUV 格式、平面顺序或色域声明是否匹配",
          "GPU 频率是否足够",
          "内存是否不足",
          "触摸采样率是否过低",
        ],
        answer: 0,
        explanation:
          "偏绿通常来自颜色格式或色域解释错误；频率、内存与触摸不会造成稳定的肤色偏移。",
      },
      {
        q: "截图过曝，最合理的解释是？",
        options: [
          "截图路径的 HDR 到 SDR 转换与屏幕呈现不同，可能发生了重复映射",
          "屏幕已经损坏",
          "设备存储空间不足",
          "应用签名不匹配",
        ],
        answer: 0,
        explanation:
          "截图与屏幕是两条转换路径，目标亮度与曲线可能不同；过曝指向映射策略，而不是显示硬件。",
      },
    ],
  },
  "render-triple-buffer": {
    title: "场景：云游戏帧率满格，手柄却慢半拍",
    scenario:
      "云游戏在 60Hz 手机上稳定 60 帧，但用户普遍反馈按键后画面慢半拍。测试用高速相机测得输入到画面变化约 5 帧，而本地游戏约 2 帧。应用已经开启低延迟模式，解码与渲染都不掉帧。请判断延迟来自哪里，并给出可验证的调整方案。",
    questions: [
      {
        q: "延迟最可能的来源是？",
        options: [
          "流水线深度与排队，多块 buffer 各占一个 vsync",
          "解码器损坏",
          "GPU 频率过低",
          "屏幕颜色偏差",
        ],
        answer: 0,
        explanation:
          "帧率满且不掉帧，说明单帧能进预算；多出来的延迟来自排队，而不是解码或算力。",
      },
      {
        q: "把缓冲数从 3 降到 2，预期会怎样？",
        options: [
          "延迟降低，但更容易掉帧",
          "延迟升高，帧率不变",
          "帧率一定更高",
          "没有任何影响",
        ],
        answer: 0,
        explanation:
          "减少一块 buffer 缩短了排队，但也减少了吸收抖动的余量；这是延迟与稳定性的交换。",
      },
      {
        q: "验证调整是否有效，最合理的是？",
        options: [
          "只看平均帧率",
          "用高速相机或时间戳测输入到上屏，并对比不同缓冲深度",
          "只看设备温度",
          "只看内存占用",
        ],
        answer: 1,
        explanation:
          "跟手性要测端到端延迟；平均帧率与温度都不能证明排队减少。",
      },
    ],
  },
  "render-gpu-profile": {
    title: "场景：中端机稳定 45 帧，工具显示 GPU 占用 99%",
    scenario:
      "一款 3D 游戏在中端机上稳定 45 帧，Perfetto 显示 GPU 占用 99%，频率已到上限；同一场景在旗舰机上 60 帧，GPU 占用 70%。团队先降分辨率，帧率提升到 55 帧但画面变糊；又换了一套更简单的 shader，帧率没变。请判断瓶颈类型并给出下一步实验。",
    questions: [
      {
        q: "降分辨率有效，说明瓶颈偏向？",
        options: [
          "填充率或带宽",
          "CPU 提交",
          "输入分发",
          "存储读取",
        ],
        answer: 0,
        explanation:
          "分辨率直接影响像素填充与带宽；CPU、输入与存储不会因分辨率下降而同步受益。",
      },
      {
        q: "换更简单的 shader 后帧率没变，说明？",
        options: [
          "瓶颈不在 shader 计算，或已被其它阶段掩盖",
          "shader 一定没有作用",
          "GPU 不支持该 shader",
          "应用没有重启",
        ],
        answer: 0,
        explanation:
          "若计算是瓶颈，简化 shader 应有效；无效说明限制在填充、带宽或提交，而不是指令复杂度。",
      },
      {
        q: "下一步最合理的实验是？",
        options: [
          "固定分辨率，分别测纹理与混合对帧时长的影响",
          "继续降低分辨率直到不卡",
          "直接换一台手机",
          "增加 buffer 数量",
        ],
        answer: 0,
        explanation:
          "单变量对比才能区分带宽、填充与过度绘制；继续降分辨率只是掩盖问题。",
      },
    ],
  },
};
