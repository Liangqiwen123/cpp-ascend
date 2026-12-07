// Native Atlas · Android Framework 深挖（启动与进程 / IPC 与组件）
// 与 framework.js 同一套 schema：sections 只用 p / h / code / callout / table / list 六种块。
// 这一组主题聚焦「一次 fork、一次 adj 计算、一次 Activity 启动」内部的因果链，
// 只描述稳定架构与版本差异，不绑定具体行号。

export const FRAMEWORK_BOOT_AMS_TOPICS = [
  {
    id: "zygote-systemserver",
    domainId: "framework",
    module: "启动与进程",
    title: "init、Zygote 与 SystemServer：一次 fork 交出的整个世界",
    subtitle: "socket 契约、预加载的取舍、system_server 的三批服务与 Watchdog 的判据。",
    minutes: 48,
    difficulty: 3,
    tags: ["Zygote", "init.rc", "system_server", "USAP", "Watchdog"],
    keyPoints: [
      "Zygote 由 init 托管，监听 socket 的 fd 由 init 创建后继承；AMS 通过这条本地 socket 传参请求 fork，而不是走 binder。",
      "预加载用开机时间换应用冷启动与共享页，代价是每次开机的固定支出且无法并行化；预加载失败直接 abort，不做降级。",
      "system_server 按 bootstrap、core、other 三批启动服务，再由 boot phase 推进就绪状态，顺序由依赖决定而非风格。",
      "USAP 与 child zygote 把 fork 之后的一部分工作前移，缩短应用启动延迟，同时让进程池的生命周期成为新的观测对象。",
      "Watchdog 只检查注册过的 monitor，超时打印全系统栈并杀掉 system_server；它不覆盖普通 binder 阻塞，不能当万能探针。",
    ],
    sections: [
      {
        type: "p",
        text: "开机链上真正决定「系统能不能用」的，是 init、Zygote、system_server 这三级之间的两次交接：init 把 socket 与进程托管交给 Zygote，Zygote 用一次 fork 把 system_server 交出去，system_server 再把 AMS、PMS、WMS 这些服务装配成可用的系统。这条链上有两个容易被忽略的事实：Zygote 不是被 binder 调用的，它靠一条本地 socket 接收 fork 请求；system_server 也不是「服务构造完就绪」，它要按依赖分三批起服务、再走完 boot phase 才允许桌面出现。把这两个事实串起来，才能解释为什么预加载慢会拖长每一次冷启动、为什么某个 systemReady 里的同步调用会让开机停在动画上。下面按交接顺序拆：socket 契约、预加载的取舍、三批服务与 boot phase，最后是 Watchdog 与取证手段。",
      },
      {
        type: "h",
        text: "init 与 Zygote：socket 就是那份契约",
      },
      {
        type: "p",
        text: "init 解析 init.rc 时创建 /dev/socket/zygote，把 fd 传给 app_process 启动的 Zygote；Zygote 继承这个 fd 后进入 runSelectLoop，单线程 accept、读参数、fork、把 pid 写回。参数不是随便传的：uid、gid、附加 gid、runtime flags、targetSdk、seinfo、nice name、rlimit 都在这一条消息里，子进程 specialize 时按这些值切换身份与 SELinux 域。为什么不用 binder？因为 binder 服务端天然需要线程池，而 Zygote 必须在 fork 前后保持单线程：fork 只复制调用线程，若父进程里别的线程正持有 malloc 或 ART 的锁，子进程会永远等不到释放。socket 的单线程事件循环把这个风险压到最低，代价是要自己定义请求与响应的编码，而且没有 binder 驱动那种天然的 uid 校验——调用方身份靠 SELinux 的 zygote 域规则约束。system_server 侧的客户端封装在 ZygoteProcess 里，对上层只暴露「按参数起一个进程并返回 pid」这一个动作。",
      },
      {
        type: "table",
        headers: ["交接点", "执行者", "关键动作", "失败表现"],
        rows: [
          ["init → Zygote", "init / app_process", "建 socket、传 fd、拉起 zygote 服务", "zygote 反复 restart，卡开机动画"],
          ["预加载", "ZygoteInit", "加载类、资源、原生库", "类缺失直接 abort，进入 boot loop"],
          ["fork system_server", "Zygote", "specialize 成 uid 1000 与 system_server 域", "system_server 起不来，整机软重启"],
          ["三批服务", "SystemServer", "bootstrap / core / other", "某服务 unavailable，功能缺失"],
          ["boot phase", "SystemServiceManager", "分发 onBootPhase 回调", "桌面不出现、开机广播不发"],
          ["Watchdog", "system_server 内部线程", "检查 monitor、超时杀进程", "整机软重启，用户看到 boot loop"],
        ],
      },
      {
        type: "p",
        text: "预加载是拿开机时间换应用冷启动：preloadClasses 按 /system/etc/preloaded-classes 逐类加载，preloadResources 把常用 drawable、颜色与主题装进 Resources，preloadSharedLibraries 提前映射 libandroid_runtime、libhwui 这类原生库。fork 之后这些页以写时复制共享，只读就只占一份物理内存，被写才复制，所以「多加载一点」的边际收益会迅速衰减。代价有两层：一是每次开机的固定支出，且无法并行化，boot_progress_preload 在低端机上经常占到开机时间的十分之一；二是预加载失败不是降级而是 abort，因为 Zygote 的堆与类状态已经不可信，继续 fork 只会把错误扩散到所有应用。因此「在 Zygote 里顺手预热业务代码」是个危险想法：省下的初始化时间，可能换来不可复现的死锁或一次全局崩溃。",
      },
      {
        type: "code",
        title: "init.rc 里的 Zygote：socket 由 init 建，fd 交给子进程",
        language: "bash",
        code: `# 主 zygote：--start-system-server 让它在预加载后立刻 fork 出 system_server
service zygote /system/bin/app_process64 -Xzygote /system/bin --zygote --start-system-server
    class main
    socket zygote stream 660 root system
    user root
    group root readproc reserved_disk
    onrestart restart audioserver
    onrestart restart cameraserver

# 32 位兼容 zygote 走第二条 socket，客户端按 ABI 选择目标
service zygote_secondary /system/bin/app_process32 -Xzygote /system/bin --zygote --socket-name=zygote_secondary
    class main
    socket zygote_secondary stream 660 root system
    user root
    group root readproc`,
      },
      {
        type: "h",
        text: "system_server：三批服务与一条 phase 链",
      },
      {
        type: "p",
        text: "SystemServer.run() 先 prepareMainLooper、建 SystemServiceManager，再按三批起服务。bootstrap 批是系统能不能站起来的地基：ActivityManagerService 与 ActivityTaskManagerService 建立进程与组件账本，PackageManagerService 完成包扫描与权限初始化，PowerManagerService、DisplayManagerService 提供电源与显示前提。core 批放电池、使用统计、WebView 更新这类不直接参与窗口的服务。other 批才是 WindowManagerService、InputManagerService 与大量子系统，它们依赖前面的包状态与显示状态。顺序不是风格问题：PMS 的包与权限必须先于任何组件解析，WMS 的窗口层级必须先于第一帧，所以它们只能排在能被依赖的位置。把服务塞进错误批次，常见后果不是崩溃，而是「启动时拿不到某个服务」的空指针或空回调。",
      },
      {
        type: "p",
        text: "服务起完不等于系统就绪。SystemServiceManager 用 boot phase 分发回调：PHASE_SYSTEM_SERVICES_READY 表示核心服务可用，PHASE_ACTIVITY_MANAGER_READY 表示 AMS 可以开始处理组件启动，PHASE_BOOT_COMPLETED 才对应开机完成。AMS 在自己的 systemReady 里拉起 Home，SystemUI 与桌面在这一刻才真正开始画；随后 boot_completed 置 1，init 里依赖该属性的服务才被放行。这条链解释了一个常见现象：logcat 里服务一个个「启动成功」，桌面却还没出现——因为「服务构造完成」与「可以接收组件请求」是两件事。也解释了为什么在 systemReady 里做同步 binder 调用特别危险：它卡住的是整条 phase 链，而不只是某一个服务。phase 推进的另一半在属性里：哪些服务要等 boot_completed 之后才启动，由 init.rc 中 on property 的声明决定；属性区是共享内存，写入方只有 init 与有权限的系统进程，普通应用改不动，这也是很多「改属性不生效」的真正原因。",
      },
      {
        type: "p",
        text: "还有一个常被忽略的设计：system_server 是由 Zygote fork 出来的，而不是 init 直接 exec。好处是直接复用预加载的 framework 类、资源与已映射的原生库，省掉一次完整的运行时初始化，也让 system_server 与普通应用共享同一套 ART 与 Binder 环境；坏处是耦合——Zygote 崩溃或被重启时，system_server 与所有应用进程会一起消失，用户看到的就是软重启。init 里的 onrestart 只能补救那些由它直接托管的服务，比如 audioserver、cameraserver，应用进程不在它的托管范围内。理解这层父子关系，才能解释为什么「Zygote 里少一个类」会变成「整机重启」，也才能明白系统为什么要把 Zygote 的可变状态压到最低：它承载的不只是自己，而是整台设备上所有 Java 进程的起点。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "Watchdog 只证明它监控的那几把锁",
        text: "Watchdog 默认每 60 秒跑一轮，对注册过的 monitor（AMS 主线程、PMS、WMS、PowerManagerService 等）做 HandlerChecker 检查；超时就把全系统线程栈写进 /data/anr，然后杀掉 system_server。它一死，所有应用的 binder 代理同时失效，init 重启 zygote，用户看到的是开机动画重播。所以「系统自己重启」先找 Watchdog 的阻塞栈，看是停在 binder 调用、monitor 等待还是 IO 上。但要注意它只覆盖注册过的对象：普通 binder 阻塞、子线程死循环、native 卡死都不一定触发，别把它当成万能探针。",
      },
      {
        type: "h",
        text: "怎么读一次失败的开机",
      },
      {
        type: "p",
        text: "判断一次开机失败属于哪一级，靠的是时间轴而不是猜。events buffer 里的 boot_progress_* 事件给出各阶段完成点，缺哪一段就说明卡在哪一段之前；init.svc.zygote 是 running 还是 restarting 决定问题在 Zygote 还是在它之后；sys.boot_completed 为 0 且桌面已出现，说明是完成信号没发，而不是系统没起来。boot loop 还要看 ro.boot.bootreason 与 pstore、last_kmsg：kernel panic 与 init 反复重启的取证位置完全不同。另一个便宜的证据是 pid：zygote 作为 init 的第一个子进程，pid 长期稳定，而 system_server 每重启一次就换一个新 pid，pid 变大本身就是「重启过」的痕迹。最麻烦的是「服务起来了但功能不可用」，这时要看 dumpsys 里对应服务的状态与 binder 是否可查，而不是继续盯开机日志。",
      },
      {
        type: "code",
        title: "把开机的四个问题分别问出来",
        language: "bash",
        code: `# 各阶段完成点：缺哪一段，问题就落在这一段之前
adb logcat -b events -v time | grep -E "boot_progress|sf_stop_bootanim"

# Zygote 是否在重启循环，system_server 是否被 Watchdog 杀过
adb shell getprop init.svc.zygote
adb logcat -b crash -d | grep -iE "WATCHDOG|system_server"

# 最近一次异常重启的原因，以及内核留下的现场
adb shell getprop ro.boot.bootreason
adb shell ls /sys/fs/pstore /data/tombstones 2>/dev/null

# 服务是否注册成功：名字在列表里但状态异常，比「没起来」更难查
adb shell dumpsys -l | head -30
adb shell service list | grep -i activity`,
      },
      {
        type: "p",
        text: "优化开机要从「哪一段慢」出发，而不是从「哪个服务可以砍」出发。Zygote 段看预加载类数量与 dex2oat 状态，system_server 段看服务初始化里的同步 binder 与包扫描，phase 段看有没有服务在 onBootPhase 里做重活。收益最大的动作通常是延后非关键服务、减少开机 dex2oat、把同步等待改成事件驱动；反直觉的是，并行启动服务往往帮不上忙，因为瓶颈经常是同一把锁或同一个 binder 线程池。还要分清「首次开机」与「日常重启」：首次开机多出 dex2oat 与数据初始化，日常重启才暴露 restart 风暴与属性依赖。最后别忘了区分 boot_completed 与「用户看到可交互桌面」：两者之间还隔着 SystemUI、Launcher 首帧与一次可能很慢的冷启动。",
      },
    ],
    interview: [
      {
        q: "Zygote 为什么用本地 socket 接收 fork 请求，而不是注册成 binder 服务？",
        level: "高频",
        a: "核心约束是单线程。fork 只复制调用线程，如果 Zygote 内部有 binder 线程池，其它线程可能在 fork 瞬间持有 malloc 锁、ART 内部锁或 Java 堆锁，子进程复制到这些状态后永远等不到释放。socket 事件循环让 Zygote 始终只有一个线程在跑，fork 前后不需要和其它线程协调。其次是启动时序：Zygote 起来时 servicemanager 与 SELinux 规则未必就绪，用 socket 不依赖服务发现。代价是没有 binder 驱动自带的 uid 校验，调用方身份要靠 SELinux 的 zygote 域规则来约束，协议参数也要自己维护兼容性。",
      },
      {
        q: "预加载类的边界该怎么定？多加载一些不是更快吗？",
        level: "高频",
        a: "预加载的收益来自两处：把类加载、校验、静态初始化的成本从每次应用启动提前到开机一次；fork 之后这些页被所有应用以写时复制共享，降低整机 RSS。但它同时是每次开机的固定支出，而且完全串行，无法靠多核摊掉。多加载一个冷门类，开机就多花时间，静态初始化还可能带来常驻内存；如果它在应用启动路径上根本用不到，这份付出永远收不回来。合理的做法是用启动 profile 与类加载统计筛出真正高频的类，按开机预算定列表，并在改动分包或混淆策略后重新评估。",
      },
      {
        q: "system_server 把服务分成 bootstrap、core、other 三批，如果顺序错了会怎样？",
        level: "进阶",
        a: "最常见的不是崩溃，而是空指针与空回调：某个服务在构造时去 getService 拿一个还没注册的服务，拿到 null 后静默失败，功能在开机后表现为「开关无效」或「状态永远不更新」。更隐蔽的是死锁：两个服务在各自的初始化里互相等待对方的回调，单看每个服务的日志都正常，整机却停在开机动画。批次的意义是让强耦合的核心先成型，再让依赖它们的子系统接入；PMS 的包扫描必须先于组件解析，WMS 的窗口层级必须先于第一帧。排查时不要只看异常，要看 boot phase 卡在哪一档、哪个服务的 onBootPhase 没有返回。",
      },
      {
        q: "Watchdog 是怎么判断 system_server 卡死的？它的盲区在哪？",
        level: "进阶",
        a: "Watchdog 是一个独立线程，周期性对注册过的 monitor 投递一个任务到对应线程的消息队列，再等它被处理；超时说明那个线程的 Looper 被长时间占用。默认超时是 60 秒，超时后它把全系统线程栈、CPU 信息与关键状态写进 /data/anr，然后杀掉 system_server，由 init 重启 zygote。盲区有三类：没有注册成 monitor 的线程，比如普通 binder 线程池里的阻塞；native 层的死锁或死循环；以及「慢但没超过阈值」的抖动。所以它给出的是「某个受监控线程卡了」的结论，不是「系统哪里坏了」的结论，后者还要结合栈和 trace 判断。",
      },
      {
        q: "USAP 进程池和 child zygote 解决了什么问题，又带来什么新风险？",
        level: "系统",
        a: "传统路径上，每次冷启动都要在 Zygote 里完成 fork、specialize、加载 Application 这一整段，fork 本身和 specialize 的固定开销会直接计入启动延迟。USAP 预先 fork 出一批空白进程挂在池子里，AMS 需要时让其中一个 specialize 成目标应用，省掉 fork 这一步。child zygote 则把「应用专用 zygote」拆出来，让隔离进程或特定场景不必和主 zygote 共享全部状态。新风险在于池子的生命周期管理：预 fork 的进程会占内存，池子大小与回收策略要和内存压力联动；池中进程继承的环境如果和当前系统状态不一致，specialize 后可能出现难以复现的异常。观测时要区分「池中空闲进程」与「真正的应用进程」，否则会误判进程数。",
      },
      {
        q: "如果设备停在开机动画，给你十分钟，你怎么定位到具体一级？",
        level: "系统",
        a: "先确认它是「卡住」还是「循环」：看 init.svc.zygote 是 running 还是 restarting，看 logcat 是否在重复同一段。然后拉 events buffer 的 boot_progress 时间轴，找到最后一个完成点，问题就落在它之后的阶段。如果 Zygote 在 restarting，看 crash buffer 与 tombstone，多半是预加载或 fork 失败；如果 system_server 在反复启动，看它的启动日志停在哪一批服务，以及是否有 Watchdog 记录；如果两者都正常但桌面不出，查 WMS 与 SystemUI。最后用 ro.boot.bootreason 与 pstore 排除内核侧原因。十分钟内不必求根因，先把范围收敛到一级，再决定要不要抓完整 trace。",
      },
    ],
    quiz: [
      {
        q: "Zygote 保持单线程的最主要原因是？",
        options: [
          "单线程能让 Java 代码跑得更快",
          "fork 只复制调用线程，多线程状态下子进程可能继承永远无法释放的锁",
          "Android 的 SELinux 不允许 Zygote 创建线程",
          "socket 协议本身不支持并发连接",
        ],
        answer: 1,
        explanation:
          "fork 之后子进程只剩调用线程，其它线程持有的锁状态却被复制过去。多线程进程 fork 后继续跑复杂逻辑，很容易在子进程里死等一把没有持有者的锁。Zygote 用单线程事件循环规避这个风险，代价是请求处理完全串行。",
      },
      {
        q: "system_server 的 boot phase 中，PHASE_ACTIVITY_MANAGER_READY 大致意味着什么？",
        options: [
          "内核已经完成驱动初始化",
          "所有第三方应用都已启动完毕",
          "AMS 已具备处理组件启动的条件，可以开始拉起 Home 等流程",
          "设备已经进入 Doze 模式",
        ],
        answer: 2,
        explanation:
          "boot phase 是服务就绪的分档信号。PHASE_ACTIVITY_MANAGER_READY 表示 AMS 侧的关键依赖已经就位，可以接受组件启动请求；桌面真正出现还要等 Home 启动与首帧，boot_completed 更晚。",
      },
      {
        q: "预加载过程中某个类加载失败，Zygote 的典型行为是？",
        options: [
          "跳过该类，继续启动",
          "记录警告，等应用启动时再加载",
          "直接 abort，因为 Zygote 状态已不可信",
          "自动重启 init 并重试一次",
        ],
        answer: 2,
        explanation:
          "预加载失败意味着 Zygote 的类与堆状态不完整，继续 fork 会把错误扩散到所有应用。系统选择快速失败，由 init 重启 zygote，表现通常是开机动画反复播放。",
      },
    ],
  },
  {
    id: "ams-process",
    domainId: "framework",
    module: "启动与进程",
    title: "AMS 与 ATMS：进程从名字到 pid 的那一段",
    subtitle: "startProcess 的两次跨进程、ProcessRecord 的状态机、adj 计算与进程死亡的清理。",
    minutes: 50,
    difficulty: 3,
    tags: ["AMS", "ATMS", "ProcessRecord", "adj", "attachApplication"],
    keyPoints: [
      "Android 10 起 AMS 把 Activity 与 Task 的职责拆给 ATMS，自己保留进程、服务、广播、Provider 与 uid 管理，两者共享进程记录与 adj 计算。",
      "startProcess 先按 processName 加 uid 查表复用已有进程，未命中才通过 socket 请求 Zygote fork，fork 完还要等 attachApplication 才算可用。",
      "adj 是一组字段而不是一个：curAdj 是计算结果，setAdj 是已下发值，setProcState 是进程状态，三者共同决定回收顺序。",
      "adj 由组件状态聚合而来，前台 Activity、前台服务、绑定关系、广播接收都会抬高优先级，缓存进程在压力下最先被回收。",
      "进程死亡由 binder 死亡通知与父进程收尸双路径感知，AMS 负责抹掉组件记录并按需重启 persistent 进程，普通应用不会自动复活。",
    ],
    sections: [
      {
        type: "p",
        text: "应用进程不是应用自己创建的，这句话是理解 AMS 的起点。从点击图标到 ActivityThread.main 执行，中间隔着方向相反的三次跨进程：应用或 ATMS 同步调用 AMS 要求「给我一个进程」，AMS 通过 socket 请求 Zygote fork，子进程起来后又反向 attachApplication 回来报到。AMS 在这条链上是记账人：用 ProcessRecord 记录每个进程的身份、组件与优先级，用 adj 把「这个进程现在有多重要」翻译成内核能懂的 oom_score_adj，再用死亡通知把记录清干净。Android 10 把 Activity 与 Task 的职责拆给 ATMS 之后，AMS 更像进程与广播的账本，但两者共享同一份进程记录与同一套优先级计算，拆的是接口而不是状态。",
      },
      {
        type: "h",
        text: "startProcess：两次去、一次回",
      },
      {
        type: "p",
        text: "入口通常是 startProcessLocked。第一步查 mProcessNames，键是 processName 与 uid 的组合：同名不同 uid（多用户、work profile、隔离进程）是两个进程，绝不能复用。命中且 pid 有效就直接返回，这就是进程复用——Application 不会重建、静态状态保留，也是很多「杀掉再进还在」现象的来源。未命中才创建 ProcessRecord，把 ApplicationInfo、隔离标志、组件初始状态填进去，再调 ProcessList.startProcessLocked 走 Zygote socket。子进程 fork 出来后先跑 ActivityThread.main，建立 Looper 与 ApplicationThread，然后 attachApplication(pid, appThread)；AMS 在 attachApplicationLocked 里做最后校验，确认 pid 在 mPidsSelfLocked 里、uid 与记录匹配，再 bindApplication 把 ApplicationInfo、Provider 列表、instrumentation 等信息送过去。handleBindApplication 执行 Application.onCreate 与 ContentProvider 安装，之后才轮到第一个 Activity 的 launch。",
      },
      {
        type: "table",
        headers: ["字段", "含义", "排查时的用途"],
        rows: [
          ["processName + uid", "进程身份，mProcessNames 的键", "区分同名不同用户与隔离进程"],
          ["pid", "内核 pid，0 表示尚未起来", "与 /proc、lmkd、tombstone 对齐"],
          ["curAdj / setAdj", "计算值 / 已下发值", "不一致说明下发失败或被覆盖"],
          ["setProcState", "当前进程状态", "判断是否已被降为缓存进程"],
          ["activities / services", "组件账本", "解释 adj 为何被抬高"],
          ["lastActivityTime", "最近活跃时间", "缓存进程回收顺序的参考"],
        ],
      },
      {
        type: "p",
        text: "adj 不是一个字段，而是一组：curAdj 是这次计算的结果，setAdj 是上次真正写进内核的值，curRawAdj 保留未受 maxAdj 截断的原始值，setProcState 记录进程状态。计算入口在 OomAdjuster，Android 9 起从 AMS 主体里拆出，高版本又进一步拆成分步的计算函数。规则是「取最有利的组件状态」：有 resumed 的 Activity 就是 TOP，有可见但未 resume 的 Activity 是 VISIBLE，跑着前台服务是 FOREGROUND_SERVICE，被前台进程 bind 可获得 BOUND 系列提升，正在处理广播是 RECEIVER，什么都没有就是 CACHED。maxAdj 给进程设上限，防止它靠绑定关系无限提升；被系统标记为 bad 的进程还会被限制重启。计算完通过 Process.setOomScoreAdj 写 /proc/<pid>/oom_score_adj，写失败不会让计算回滚，于是 AMS 眼里的 adj 与内核里的值可能短暂不一致，排查时两边都要看。还有一套并行的编号容易混淆：PROCESS_STATE_* 描述进程状态，RunningAppProcessInfo.IMPORTANCE_* 描述对用户的重要程度，dumpsys 里这几套编号会同时出现，混用会把「状态」当成「adj」。",
      },
      {
        type: "p",
        text: "adj 计算里有两个容易踩的坑。第一个是绑定提升的叠加：A bind B、B 又 bind C，如果没有任何截断，一条链上的进程可以互相把对方抬到前台档，所以 maxAdj 与「只有前台进程才能提供提升」这两条规则必须同时存在。第二个是抖动：Activity 在 pause 与 resume 之间来回、服务被反复 bind 与 unbind，都会让 adj 在几十毫秒内跳变，如果每次都立刻写内核，lmkd 可能刚好在低点做出错误的回收决定。AMS 的做法是合并计算、与上次结果比较后再下发，必要时延迟一小段时间。理解这一点，看到 adj 忽高忽低就不会急着当成系统 bug，而会先问「是哪次组件状态变化触发的重算」。",
      },
      {
        type: "code",
        title: "把进程的身份、adj 与死因分别读出来",
        language: "bash",
        code: `# 每个进程的 adj、状态与组件账本
adb shell dumpsys activity processes | grep -E "ProcessRecord|oom adj|curAdj|setAdj"

# 事件流：进程启动、死亡与 AMS 主动 kill 的 reason 都在这里
adb logcat -b events -v time | grep -E "am_proc_start|am_proc_died|am_kill"

# 内核侧的值与命令行，用来和 AMS 的记录对照
adb shell cat /proc/<pid>/oom_score_adj
adb shell cat /proc/<pid>/cmdline`,
      },
      {
        type: "h",
        text: "死亡、清理与重启",
      },
      {
        type: "p",
        text: "进程死亡有两条感知路径：一是应用进程里 ApplicationThread 的 binder 对象注册了死亡通知，二是 AMS 自己 kill 或收尸时得到状态。handleAppDiedLocked 做的是把这个进程名下的一切抹掉：ActivityRecord 走 finish 流程但不回 result，Service 走 bringDownServiceLocked 并安排重启策略，ContentProvider 注销，广播队列清理，最后从 mProcessNames 与 mPidsSelfLocked 移除。带 persistent 标志的进程会被重新拉起，普通进程不会——这是「应用被杀后不会自己复活」的机制保证，也是保活方案只能绕道推送、JobScheduler 与前台服务的原因。连续崩溃还会被记进 error state，后续启动可能被降级或拒绝，避免一个坏应用把系统拖进重启循环。",
      },
      {
        type: "p",
        text: "force-stop 与 kill 的区别值得单独记：kill 只是杀进程，组件记录还在，用户再点图标是冷启动；force-stop 会把包标记为 stopped，隐式广播、JobScheduler、账户同步都不再唤醒它，直到用户显式启动或收到定向广播。排查「为什么进程又被拉起来」时，先看 am_proc_start 事件的 reason，再看是谁持有它的 ServiceConnection 或 Provider。开机早期 AMS 还会把部分启动请求挂起：进程未就绪、用户未解锁、direct boot 阶段都会让请求排队，表现为「点了没反应，几秒后才起来」。这类延迟通常不是应用慢，而是系统在等某个前置条件，把它当成应用性能问题会查错方向。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "进程复用省下的时间，会以状态残留的形式还回来",
        text: "复用同名进程省掉 fork 与 Application 初始化，但把上一次的静态状态、线程与缓存一起留下来。定位「第一次正常、第二次异常」的问题时，先确认是不是同一进程在跑：dumpsys 里的 pid 没变，就说明 Application 没重建，静态单例、未注销的 listener、没关闭的数据库连接都可能带着旧状态。反过来，主动杀进程能强制回到干净状态，但用户要再付一次冷启动成本，线上不要用杀进程掩盖状态泄漏，那只是把问题推给下一次启动。",
      },
      {
        type: "h",
        text: "怎么定位一次进程异常",
      },
      {
        type: "p",
        text: "把「进程异常」拆成三个问题，排查会快很多：它是没起来、起来后被杀、还是起来了但不可用。没起来看 am_proc_start 与 bindApplication 之间的间隔，超过预期就是 Application 初始化或 Provider 安装慢；被杀看 am_kill 的 reason 与当时的 adj，如果 reason 是 low memory 而 adj 又是 900 以上，说明它本来就在回收序列里；不可用则要看进程是否 attach、binder 是否可查、Application 是否在 onCreate 里抛了被吞掉的异常。崩溃与被杀的事件标签不同，先分清再谈优化，否则会把一次 native crash 当成系统杀进程，浪费大量时间。",
      },
      {
        type: "code",
        title: "验证「进程是否真的复用了」",
        language: "bash",
        code: `# 记录 pid，退出再进，pid 不变说明 Application 没有重建
adb shell pidof com.example.app

# 看进程的启动原因与宿主组件
adb shell dumpsys activity processes | grep -A 3 "com.example.app"

# 强制停止与普通 kill 的差别：前者会置 stopped 标记
adb shell am force-stop com.example.app
adb shell am kill com.example.app`,
      },
      {
        type: "p",
        text: "把 AMS 看成账本，很多现象就有了统一解释：进程数超限时先降级缓存进程，adj 相同的进程按最近活跃时间与 RSS 排序，组件被移除后要重算 adj，进程死亡后要清理所有引用它的记录。真正难的不是背常量，而是判断这一刻该看哪个字段：启动慢看 am_proc_start 到 bindApplication 的间隔，被杀看 am_kill 的 reason 与 adj，状态异常看 setAdj 与 /proc 是否一致。还有一层容易忽略的是 uid 与进程名的关系：同一个 uid 下的多个进程共享权限与存储，但 adj 各自独立，work profile 与共享 uid 的场景下，进程数与优先级的账要比单用户复杂得多；同一个应用的主进程与以冒号开头的私有进程也各自计算 adj，主进程被杀不代表私有进程会一起退出。这也是为什么线上排查进程问题，第一件事是拿 bugreport 而不是问用户「你做了什么」：时间轴与事件流比回忆可靠，而进程的 pid、adj 与组件账本正好都在这份报告里。",
      },
    ],
    interview: [
      {
        q: "AMS 启动一个应用进程要经历哪几次跨进程？为什么 fork 不能由 AMS 自己做？",
        level: "高频",
        a: "三次方向不同的跨进程：调用方（ATMS 或应用）同步 binder 到 AMS 请求进程；AMS 通过本地 socket 把 uid、gid、runtime flags、seinfo 等参数写给 Zygote，Zygote fork 后把 pid 写回；子进程跑起 ActivityThread 后再用 binder 调 attachApplication 回来报到。fork 必须由 Zygote 做，因为只有它持有预加载后的类、资源与原生库映射，AMS 自己 fork 出来的进程没有这些共享页，等于每次冷启动都从零初始化运行时。另一个原因是权限：fork 与 specialize 涉及 uid、capability、SELinux 域的切换，这套逻辑集中在 Zygote 里，AMS 只负责传参。",
      },
      {
        q: "curAdj、setAdj 为什么要分开存？只看一个会误判什么？",
        level: "高频",
        a: "curAdj 是这一轮计算出来的目标值，setAdj 是上一轮真正写进内核的值。分开存的原因是写入可能失败、也可能被别的路径覆盖：比如 lmkd 或 native 进程直接改了 /proc 里的值，或者进程在两次计算之间状态又变了。只看 curAdj 会以为限制已经生效，实际内核里还是旧值；只看 setAdj 又会把「还没重算」误当成「算出来就是这个」。排查优先级问题时，正确的做法是把两者与 /proc/<pid>/oom_score_adj 三方对齐，再看 setProcState 判断它处于哪个状态，三者一致才说明账是平的。",
      },
      {
        q: "Android 10 把 ATMS 从 AMS 拆出来，解决了什么，边界又在哪里？",
        level: "进阶",
        a: "拆分的直接动因是职责过重与锁竞争：AMS 同时管进程、服务、广播与 Activity/Task，任何一处长耗时都会拖住整把锁。ATMS 接管 Activity、Task、窗口容器的组织与启动流程，AMS 保留进程、Service、Broadcast、ContentProvider 与 uid 管理，两者通过明确的接口互相调用。边界并不干净：启动 Activity 需要进程，进程的 adj 又依赖 Activity 状态，所以 ATMS 会持有 ProcessRecord 并回调 AMS 的 OomAdjuster。这也是排查时容易迷路的原因——同一个现象可能要从 ATMS 的栈查到 AMS 的进程表，两个 dumpsys 都要看。",
      },
      {
        q: "进程被杀后 AMS 具体清理了什么？为什么普通应用不会自动重启？",
        level: "进阶",
        a: "清理是按组件类型逐项做的：ActivityRecord 被 finish 但不回 result，Service 走 bringDown 并按 restart 策略决定是否重拉，ContentProvider 注销并释放，广播队列里属于它的条目被移除，最后从 mProcessNames、mPidsSelfLocked 与各种反向索引里删除记录。普通应用不自动重启是设计选择：如果任何进程死了都拉起，一个崩溃循环的应用会把整机拖垮。只有声明 persistent 的系统应用会被重新拉起，且仍有次数与退避限制。所以「保活」在框架层面没有入口，能做的只是让自己的组件状态更值得被保留，或者用系统认可的调度机制延后工作。",
      },
      {
        q: "线上反馈「应用进程反复被杀」，你的取证顺序是什么？",
        level: "系统",
        a: "先分清是系统杀还是自己崩：am_proc_died 与 am_kill 的 reason 能区分 low memory、ANR、crash 与 force-stop，tombstone 与 FATAL EXCEPTION 则是另一条线。然后看被杀时的 adj 与 setProcState：如果长期停在 900 以上，说明它本来就没有前台组件，属于正常的缓存回收；如果 adj 很低却仍被杀，要怀疑内存超限、fd 泄漏或 native 内存暴涨。接着看进程的 RSS/PSS 曲线与 procstats，确认是缓慢增长还是一次性尖峰。最后回到组件：是否有前台服务被系统降级、是否在后台被限制启动、是否被厂商的省电策略额外处理。整个顺序的核心是先定性再定量，不要一上来就抓 heap dump。",
      },
      {
        q: "如果让你设计一套进程优先级方案，怎么避免误杀前台应用？",
        level: "系统",
        a: "关键是把「用户此刻能感知到什么」作为最高权重，而不是让应用自己声明重要性。前台有 resumed 或可见 Activity 的进程应该拿到最高档，正在播放音频、导航、通话这类用户明确感知的场景单独成档，避免和普通后台服务混在一起。其次要有上限与防抖：绑定关系能提升优先级，但必须有 maxAdj 截断，否则一个应用可以靠互相 bind 把自己抬到不该有的位置；adj 变化要合并与延迟生效，避免抖动导致频繁写内核。最后是回收的可解释性：每次 kill 都记录 adj、RSS、reason 与最近活跃时间，出问题时能复盘是哪条规则生效，而不是只看到「被杀了」。",
      },
    ],
    quiz: [
      {
        q: "mProcessNames 的键为什么是 processName 加 uid，而不是只用进程名？",
        options: [
          "为了兼容 32 位与 64 位 ABI",
          "同一个进程名可能属于不同 uid，多用户与隔离进程必须区分",
          "进程名长度不固定，需要 uid 做哈希",
          "binder 驱动要求键里包含 uid",
        ],
        answer: 1,
        explanation:
          "多用户、work profile、共享 uid 与隔离进程都可能出现同名进程。只用进程名会把不同 uid 的进程误判成同一个，复用后权限与数据目录全部错位，因此键必须是进程名与 uid 的组合。",
      },
      {
        q: "下面哪种情况最可能让一个本来缓存的应用 adj 被抬高？",
        options: [
          "它的 Activity 已经 finish 且没有服务",
          "它被一个前台进程 bindService 且绑定仍然有效",
          "它被 force-stop 了",
          "它的进程被 lmkd 标记为可回收",
        ],
        answer: 1,
        explanation:
          "被前台进程绑定会让服务端进程获得 BOUND 系列的提升，从而排到缓存进程之前。finish 后无组件、被 force-stop、被标记可回收都只会让它更靠后。",
      },
      {
        q: "force-stop 与 am kill 的关键差别是？",
        options: [
          "force-stop 只是杀进程，kill 会清数据",
          "两者完全等价，只是命令名不同",
          "force-stop 会把包标记为 stopped，隐式唤醒不再生效",
          "kill 会重启进程，force-stop 不会",
        ],
        answer: 2,
        explanation:
          "am kill 只杀进程，组件记录与包状态不变；force-stop 额外把包置为 stopped，隐式广播、JobScheduler、账户同步都不会再把它拉起来，直到用户显式启动或收到定向广播。",
      },
    ],
  },
  {
    id: "process-priority-oom",
    domainId: "framework",
    module: "启动与进程",
    title: "优先级与回收：oom_score_adj、LMK 与保活的边界",
    subtitle: "一个 -1000 到 1000 的数字，如何决定谁先被系统收走。",
    minutes: 47,
    difficulty: 3,
    tags: ["oom_score_adj", "lmkd", "PSI", "冻结", "保活"],
    keyPoints: [
      "oom_score_adj 是内核与用户态共用的优先级语言：值越大越先被回收，负值只留给系统进程，应用无法自行设置。",
      "前台、可见、前台服务、普通服务、缓存不是五套 API，而是组件状态聚合后的五个档位，绑定关系只能在限额内提供提升。",
      "LMK 在用户态提前杀进程，是为了避免内核 OOM 触发时的整机抖动；新内核上用 PSI 衡量内存压力，比固定 minfree 更贴近真实卡顿。",
      "冻结把缓存进程停在不占 CPU 的状态，但它仍是缓存，内存压力上来时照样被回收，不能当作保活手段。",
      "保活的边界由系统调度与厂商策略共同决定，能做的只有让组件状态更值得保留、把非紧急工作交给系统认可的调度器。",
    ],
    sections: [
      {
        type: "p",
        text: "内存是整机共享的资源，Android 从不在框架层提供「别杀我」的接口，只提供「表达我有多重要」的机制：应用通过组件状态间接影响 adj，系统用 lmkd 在压力上升时按 adj 选人。理解这条链路的关键，是把「应用以为的算法」和「系统实际的算法」分开：应用能控制的是有没有前台 Activity、有没有前台服务、有没有被绑定；系统决定的是这些状态折算成哪个数字、在什么压力下开始回收。中间还夹着冻结、Doze、App Standby 与厂商省电策略，每一层都可能让「我以为我活着」变成「其实早被收走」。还有一个隐含前提：所有档位都以进程仍在内存里为前提，而被冻结的进程既不消费 CPU，也不保证能及时响应任何回调。下面按数字语义、档位、回收机制、应用信号与保活边界依次展开。",
      },
      {
        type: "h",
        text: "oom_score_adj：一个数字承载的语义",
      },
      {
        type: "p",
        text: "内核用 oom_score_adj 决定 OOM 时先杀谁，取值范围是 -1000 到 1000，越大越先被杀，-1000 表示几乎不可杀。Android 沿用这个接口，但把决策权收到用户态：AMS 根据组件状态算出 adj，通过 Process.setOomScoreAdj 写进 /proc/<pid>/oom_score_adj；负值需要相应权限，所以只有系统进程能拿到。为什么不干脆让内核 OOM killer 处理？因为内核触发 OOM 时，整机已经在换页与直接回收里抖动了很久，用户感知是「卡死然后某个应用消失」。lmkd 在空闲内存跌破阈值时提前介入，按 adj 从高到低杀，能在卡顿扩散之前把内存拿回来。这也解释了为什么「内存还剩不少却被杀」是正常现象：阈值看的是可用内存与压力趋势，不是绝对的剩余量。",
      },
      {
        type: "table",
        headers: ["adj 区间", "典型进程", "回收倾向"],
        rows: [
          ["-900 至 -700", "system_server、persistent 应用、persistent 服务", "几乎不回收"],
          ["0", "前台：有 resumed 的 Activity", "最后才考虑"],
          ["100", "可见：被对话框遮住但仍可见的 Activity", "内存极低时才动"],
          ["200 至 300", "可感知：前台服务、备份、正在播放", "压力大时先降级"],
          ["500", "普通 Service 常驻", "中等压力下可回收"],
          ["700", "前一个应用，快速切回场景", "为切换体验保留"],
          ["900 至 999", "缓存与空进程", "最先回收"],
        ],
      },
      {
        type: "p",
        text: "档位不是五套 API，而是组件状态的聚合结果。前台看的是有没有 resumed 的 Activity 且窗口可见；可见看的是有 Activity 但仍被上层遮挡；前台服务看的是 startForeground 之后是否有合法通知与类型；普通服务看的是还有人 bind 或 start；缓存则是没有任何活跃组件。绑定关系能提升优先级，但只在「调用方本身足够重要」且不超过 maxAdj 的前提下生效，否则一个应用可以靠互相 bind 把自己抬到前台档。这也是「双进程互相拉起」这类老方案失效的原因：系统看的是整条绑定链的源头，而不是你声明了什么。判断一个进程实际处于哪档，最可靠的办法是看 dumpsys 里的 setProcState 与 setAdj，而不是猜。",
      },
      {
        type: "h",
        text: "LMK 与 PSI：从固定阈值到压力信号",
      },
      {
        type: "p",
        text: "lmkd 是 init 拉起的守护进程，AMS 通过 socket 把进程的 adj 变化同步给它，它自己周期性读取内存状态并决定是否动手。早期做法是比较 /proc/vmstat 里的空闲页与 minfree 分级阈值，低内存设备还会用 use_minfree_levels 做更激进的判断；新内核普遍支持 PSI，lmkd 转而读 /proc/pressure/memory 里的 some 与 full 均值，some 表示有任务因内存而停顿，full 表示所有任务都停顿。PSI 的好处是它衡量的是「卡不卡」而不是「剩多少」，能避开「内存看着够但已经在频繁直接回收」的误判。触发之后选谁：先按 adj 从高到低，同档再参考 RSS 与最近活跃时间，必要时先对缓存进程做 process_madvise 回收页，再决定是否真的杀。",
      },
      {
        type: "code",
        title: "读压力、读阈值、读谁被杀了",
        language: "bash",
        code: `# some 表示部分任务因内存停顿，full 表示全部任务停顿，avg10 越大压力越高
adb shell cat /proc/pressure/memory

# lmkd 的策略来自这些属性，不同厂商会覆盖默认值
adb shell getprop | grep -E "ro.lmk|ro.config.low_ram"

# 谁被冻结、谁被标记为缓存
adb shell dumpsys activity processes | grep -E "frozen|cached"

# 被杀记录：reason 与当时的 adj 是关键
adb logcat -b main -d | grep -iE "lmkd|Kill '"`,
      },
      {
        type: "p",
        text: "冻结是另一条线。缓存进程被放进 cgroup 的 freezer 后不再获得 CPU，既不抢前台资源，也不会因为空转被误判为活跃；Android 11 引入这套机制，后续版本逐步扩大默认启用范围。冻结不等于安全：它的 adj 仍然是缓存档，内存压力上来时照样第一个被回收，只是回收前不需要处理它的 CPU 占用。另一条容易忽略的规则是 phantom process：Android 12 起，应用 fork 出的子进程数量超过上限会被系统直接杀掉，很多「native 守护进程莫名消失」其实撞的是这条限制，而不是 LMK。把这三件事分开看——LMK 杀应用进程、freezer 停缓存进程、phantom killer 管子进程——排查时就不会把不同机制混成同一个「被杀」；它们的日志标签、触发条件与可观测信号都不一样，混着看只会得出「系统乱杀」的结论。",
      },
      {
        type: "h",
        text: "内存压力下的应用信号",
      },
      {
        type: "p",
        text: "系统在回收之前会给应用一些信号：onTrimMemory 按压力分档，前台运行时是 RUNNING_MODERATE、RUNNING_LOW、RUNNING_CRITICAL，退到后台后是 UI_HIDDEN，再往后是 BACKGROUND、MODERATE、COMPLETE；onLowMemory 则是更粗粒度的「赶紧放」。这些回调都不保证在进程被杀之前到达，尤其是被 LMK 直接杀掉的缓存进程，可能一个回调都没有。正确用法是把它们当「可以做得更好的机会」：清图片缓存、释放可重建的索引、把未落盘的小数据写下去，而不是在里面做耗时操作或申请更多内存。在后台被冻结的进程，回调可能要被解冻后才补上，中间隔了多久并不确定。注册方式也有区别：Activity 与 Service 会自动收到回调，其它对象必须显式 registerComponentCallbacks，忘记反注册就是一处泄漏。把 onTrimMemory 当成「还能撑多久」的计时器，是很多内存问题被放大的原因。",
      },
      {
        type: "code",
        title: "主动模拟压力，验证释放逻辑是否真的生效",
        language: "bash",
        code: `# 手动投递 trim 级别，观察缓存是否真的被释放（仅调试包）
adb shell am send-trim-memory com.example.app RUNNING_CRITICAL
adb shell am send-trim-memory com.example.app COMPLETE

# 一段时间内的存活与内存曲线，比单次 meminfo 更能说明问题
adb shell dumpsys procstats --hours 3
adb shell dumpsys meminfo com.example.app`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "保活是在和调度器博弈，而调度器掌握着全部信息",
        text: "把进程常驻的手段——双进程互拉、1 像素 Activity、无声音频、循环闹钟——系统都能从组件状态与唤醒频率里识别出来，识别之后不是杀得更狠，而是把应用降进更冷的 App Standby 分桶，连带正常的后台任务一起被限制。更现实的做法是把「必须及时」和「可以延后」分开：前者用前台服务并给出用户能理解的通知，后者交给 JobScheduler、WorkManager 或厂商推送，并接受批处理带来的延迟。保活的收益通常远小于它带来的耗电、通知骚扰与被系统重点照顾的代价。",
      },
      {
        type: "p",
        text: "真正要回答的问题不是「怎么不被杀」，而是「被杀之后怎么恢复得又快又对」。冷启动路径要能在没有静态状态的前提下重建界面，未完成的工作要能在下一次启动时从持久化状态续上，推送到达时要能在进程不存在的情况下独立完成展示。做到这三点，进程是否常驻就只是一个成本问题，而不是正确性问题。反过来，如果一个功能只有在进程一直活着时才能工作，它在低端机、在用户手动清理后、在系统升级后都会以「偶现 bug」的形式暴露，而这类问题在开发机上几乎不会出现，只能靠线上的事件流与崩溃记录反推。",
      },
    ],
    interview: [
      {
        q: "oom_score_adj 的取值范围与语义是什么？为什么系统进程能拿到负值？",
        level: "高频",
        a: "范围是 -1000 到 1000，值越大越先被内核的 OOM 逻辑选中，-1000 相当于「几乎不杀」。写这个文件需要权限，普通应用只能在自己的进程上做有限调整，系统进程由 AMS 直接写入负值，用来保护 system_server、persistent 应用与正在提供关键服务的进程。负值不是「永不回收」的承诺，而是把被选中的概率压到极低；如果内存真的耗尽，内核仍可能杀掉任何进程。Android 之所以不把最终决策完全交给内核，是因为内核触发 OOM 时整机已经严重抖动，用户感知比「少一个后台应用」糟糕得多。",
      },
      {
        q: "前台、可见、服务、缓存这几档是怎么判定的？前台服务为什么不等于安全？",
        level: "高频",
        a: "判定依据是组件状态而不是应用声明：有 resumed 且窗口可见的 Activity 是前台档，有 Activity 但被上层遮挡是可见档，调用过 startForeground 并持有合法通知与类型的是前台服务档，只剩绑定或没有活跃组件就落到服务档与缓存档。前台服务不等于安全，因为它是「用户知道你在跑」而不是「用户正在看着你」，系统仍会在内存紧张时把它降级回收，Android 12 之后还限制从后台启动前台服务，Android 14 又要求声明具体类型与权限。真正稳的是「用户此刻正在交互」，其余都是概率问题。",
      },
      {
        q: "LMK 为什么放在用户态做，而不是直接用内核的 OOM killer？",
        level: "进阶",
        a: "内核 OOM killer 是被动的：等到它触发时，系统已经在直接回收与换页上挣扎了很久，表现为整机卡顿后再杀进程，用户体验最差。用户态 lmkd 可以在空闲内存跌破阈值或 PSI 压力升高时提前介入，按 adj 选择最不重要的进程，杀一个就够，不必等到全局耗尽。它还能结合进程的 RSS、最近活跃时间与冻结状态做更细的选择，并支持先做页回收再决定是否杀。代价是它依赖 AMS 同步过来的 adj，如果同步滞后或属性配置不当，可能出现「该杀没杀」或「杀过头」，所以阈值与策略都以 ro.lmk 开头的属性形式暴露给厂商调优。",
      },
      {
        q: "PSI 相比 minfree 阈值，解决了什么误判？",
        level: "进阶",
        a: "minfree 看的是「还剩多少空闲页」，但空闲页少不等于卡：页缓存可以随时回收，只要回收速度跟得上分配速度，系统仍然流畅。反过来，空闲页看起来够，也可能因为大量匿名页需要换出而让任务频繁停顿。PSI 直接统计任务因内存而停等的时间比例，some 反映有多少工作被拖慢，full 反映是否所有任务都停住，更接近用户感知的「卡」。所以新内核上 lmkd 更愿意用 PSI 的均值与阈值来判断，minfree 退化成低内存设备的兜底。理解这个差别，就不会把「可用内存还有 800 MB 却被杀」当成 bug。",
      },
      {
        q: "缓存进程被冻结之后，哪些常见假设会失效？",
        level: "系统",
        a: "冻结的进程不获得 CPU，所以任何依赖「后台线程会继续跑」的假设都不成立：定时器不会按时触发，Handler 上的延迟消息会被推迟，socket 读写可能停在半路，正在写的文件可能只写了一半。它仍然占着内存与 fd，所以也不是「被回收了」，只是「被暂停」。更麻烦的是解冻时机：进程可能在一次广播或一次绑定后突然恢复，此时它持有的旧连接、旧 token 与旧时间戳都可能已经过期，代码要能识别并重建。设计后台任务时，把「进程随时可能被冻结或杀死」当成默认前提，比事后补兼容要省力得多。",
      },
      {
        q: "业务要求「消息必须及时到达」，你会怎么在保活边界内设计？",
        level: "系统",
        a: "先把「及时」量化：是秒级、分钟级还是小时级，不同量级对应完全不同的机制。秒级只能用系统级推送通道，进程不在也要能由推送 SDK 唤起并完成展示；分钟级可以用前台服务，但必须给出用户能理解的通知与停止入口，并遵守前台服务类型限制；小时级交给 WorkManager 或 JobScheduler，接受批处理与充电、空闲等约束。无论哪一档，都要保证进程不在时功能仍然正确：状态从持久化存储恢复，重复投递要幂等，展示不依赖内存里的单例。最后要接受一个事实：在极端省电模式或用户手动强制停止之后，任何方案都可能不生效，产品文案与降级路径要为此留出空间。",
      },
    ],
    quiz: [
      {
        q: "关于 oom_score_adj，下面哪句正确？",
        options: [
          "值越小越先被回收",
          "取值范围是 0 到 1000，应用可自行设置任意值",
          "值越大越先被回收，负值用于保护系统关键进程",
          "它只影响 Java 堆的回收顺序",
        ],
        answer: 2,
        explanation:
          "内核按 adj 从大到小选择牺牲者，-1000 表示几乎不杀。写入需要权限，因此负值只出现在系统进程上；它与 Java 堆 GC 无关，决定的是进程级回收顺序。",
      },
      {
        q: "一个应用只持有一个前台服务、界面已经退到后台，它最可能处于哪一档？",
        options: [
          "前台档，因为有前台服务",
          "可见档，因为服务还在跑",
          "前台服务档，排在缓存之前但低于可见与前台",
          "缓存档，因为界面不可见",
        ],
        answer: 2,
        explanation:
          "前台服务是独立档位，比普通服务和缓存靠前，但仍低于有可见或前台 Activity 的进程。它保证「用户知道你在跑」，不保证「用户正在用你」，内存紧张时仍会被回收。",
      },
      {
        q: "PSI 的 full 均值升高，最直接说明什么？",
        options: [
          "磁盘空间不足",
          "所有任务都因内存而停顿，系统整体已经卡住",
          "CPU 频率被限制",
          "某个应用发生了 ANR",
        ],
        answer: 1,
        explanation:
          "PSI 统计任务因资源而停等的时间比例，full 表示所有可运行任务都被阻塞。内存的 full 升高意味着回收已经跟不上分配，整机进入明显卡顿，比单看剩余内存更能反映真实压力。",
      },
    ],
  },
  {
    id: "activity-task-stack",
    domainId: "framework",
    module: "IPC 与组件",
    title: "Task 与返回栈：launchMode、affinity 与一次 finish 的去向",
    subtitle: "ATMS 的容器树、复用规则、返回栈清理与多窗口下的生命周期。",
    minutes: 51,
    difficulty: 3,
    tags: ["ATMS", "ActivityRecord", "launchMode", "taskAffinity", "多窗口"],
    keyPoints: [
      "ATMS 持有 RootWindowContainer，DisplayContent 之下是 Task 与 ActivityRecord；Task 同时是返回栈单位与 recents 单位。",
      "launchMode 只是复用策略的一半，真正生效取决于 Intent flags、taskAffinity 与目标进程状态的组合。",
      "taskAffinity 默认取包名，只有在 NEW_TASK 或 allowTaskReparenting 场景下才参与「找 task」与「搬 task」。",
      "返回栈是 Task 内的 ActivityRecord 列表，finish 与 CLEAR_TOP 的差别在于被清掉的记录是否回 result、是否走 onNewIntent。",
      "多窗口与分屏让 onPause 不再等于不可见，配置变化处理不当会重建界面，清理则依赖 ActivityRecord 的状态机与 recents 的持久化。",
    ],
    sections: [
      {
        type: "p",
        text: "「Task 是返回栈的单位，也是最近任务列表的单位」这句话能把 launchMode、taskAffinity、多窗口串成一条线。用户按下返回，实际发生的是 ATMS 在某个 Task 的 ActivityRecord 列表里做一次出栈；用户从最近任务滑掉一个卡片，销毁的是整个 Task 及其名下所有 ActivityRecord。很多「返回键行为不对」「新页面跑到了奇怪的 task 里」「分屏后界面重建」的问题，本质都是对这两个「单位」的理解有偏差。这一节按容器树、复用规则、返回栈与清理、多窗口四条线展开，重点讲清楚每条规则在什么条件下才生效，而不是罗列 flag 的含义。",
      },
      {
        type: "h",
        text: "容器树：从 RootWindowContainer 到 ActivityRecord",
      },
      {
        type: "p",
        text: "ATMS 持有一棵窗口容器树：RootWindowContainer 之下是 DisplayContent，再往下是 Task，Android 13 起 Task 内还可以有 TaskFragment 做分组，叶子是 ActivityRecord。ActivityRecord 记录 intent、launchedFromUid、resultTo、进程名与状态；状态机大致是 INITIALIZING、RESUMED、PAUSING、PAUSED、STOPPING、STOPPED、FINISHING、DESTROYING、DESTROYED，每一次状态变化都对应一次跨进程回调。Task 记录 taskId、affinity、根 intent、bounds 与所属 display，它既是返回栈，也是 recents 里的一张卡片。理解这棵树的意义在于：同一个 Activity 类可以有多个 ActivityRecord 实例，它们分属不同 Task、不同进程，甚至不同用户；「单例」是复用规则的结果，不是类的属性。Task 还能跨 display 移动，投屏、分屏切换与自由窗口都会触发 reparent，这也是「同一个页面出现在意料之外的窗口」的常见来源。",
      },
      {
        type: "table",
        headers: ["launchMode", "复用条件", "是否新建 task", "典型误用"],
        rows: [
          ["standard", "不复用，每次新建实例", "否，除非带 NEW_TASK", "以为能当单例"],
          ["singleTop", "栈顶已是同类且 intent 匹配", "否", "不处理 onNewIntent"],
          ["singleTask", "task 内已有该类，清空其上", "按 affinity 找或建", "以为全局唯一"],
          ["singleInstance", "全局唯一，独占一个 task", "是", "与 forResult 组合使用"],
        ],
      },
      {
        type: "p",
        text: "复用判定比表面复杂。singleTop 要求目标已经在栈顶且 launchMode 或 flag 允许复用，复用时不新建实例，而是回调 onNewIntent，且必须自己 setIntent 才能拿到新数据；singleTask 会在所属 task 内查找，找到就清空它之上的记录并回调 onNewIntent，找不到才新建；singleInstance 的 task 里只能有它一个，任何从它启动的页面都会落到别的 task。flags 会覆盖 manifest：FLAG_ACTIVITY_SINGLE_TOP 相当于临时的 singleTop，FLAG_ACTIVITY_CLEAR_TOP 会销毁目标之上的实例，若同时带 SINGLE_TOP 且目标是 standard，则复用并回调 onNewIntent，否则重建。最容易被忽略的是 MULTIPLE_TASK 与 NEW_DOCUMENT：它们让同一个 Activity 可以存在多个 task 里，用于文档类多开场景，但也会让返回栈变得难以预测。",
      },
      {
        type: "p",
        text: "taskAffinity 决定「去哪个 task」，默认取包名，可以在 manifest 里改成任意字符串，设成空串表示不参与 affinity 匹配。它只在两种情况下生效：Intent 带 FLAG_ACTIVITY_NEW_TASK，或者目标声明了 allowTaskReparenting 且当前 task 的 affinity 匹配。所以「我改了 taskAffinity 但没生效」几乎总是因为启动时没带 NEW_TASK，或者任务被复用到了已有 task。反过来，从通知、桌面快捷方式、其他应用启动时通常自动带 NEW_TASK，此时 affinity 才会真正参与决策：系统先找 affinity 匹配且可复用的 task，找不到才新建。多窗口与分屏还引入了 launch area 与 launch root task 的概念，同一个 affinity 可能被约束到特定显示区域，这一层在不同版本上的行为差异较大，排查时以 dumpsys 里的实际归属为准。",
      },
      {
        type: "code",
        title: "用 am 复现复用行为，再看它落在哪个 task",
        language: "bash",
        code: `# -W 等待启动完成；-S 先 force-stop，用来对比冷启动与复用
adb shell am start -W -n com.example/.MainActivity

# 带 flag 启动：NEW_TASK 才会引入 task 概念
adb shell am start -W -f 0x10000000 -n com.example/.DetailActivity
# CLEAR_TOP，常与 SINGLE_TOP 组合，决定是复用还是重建
adb shell am start -W -f 0x24000000 -n com.example/.MainActivity

# 看 task 与 ActivityRecord 的真实归属、affinity 与可见性
adb shell dumpsys activity activities | grep -E "Task\\{|ActivityRecord\\{|affinity|visible"`,
      },
      {
        type: "h",
        text: "返回栈、finish 与清理",
      },
      {
        type: "p",
        text: "返回栈是 Task 内 ActivityRecord 的有序列表。按返回键时，ATMS 找到当前 task 的栈顶记录，让它 finish，然后恢复下一个可见记录；如果栈空了，task 被移到后面，桌面回来。finish 与 CLEAR_TOP 的差别在于「被清掉的记录有没有机会回 result」：普通 finish 会把 result 回给 resultTo 指向的调用者，而 CLEAR_TOP 清掉的中间记录通常直接销毁，它们的调用者收到的是取消或根本收不到。这也解释了为什么在 singleTask 页面之间用 startActivityForResult 经常拿不到结果——中间实例被清掉了。finishAffinity 清的是同一 affinity 下的所有记录，FLAG_ACTIVITY_CLEAR_TASK 则是先把 task 清空再启动，常用于「退出登录后回到首页」这类场景。Android 13 起预测性返回把手势交给 OnBackInvokedDispatcher，onBackPressed 逐步退场，迁移时要注意：自定义返回逻辑如果仍写在 onBackPressed，在启用预测性返回的机型上可能收不到回调；回退动画则与 finishAfterTransition 相关，和单纯的 finish 不是一回事。",
      },
      {
        type: "p",
        text: "清理发生在记录离开栈之后。ActivityRecord 进入 DESTROYED 后从 Task 移除，Task 空了就标记为可移除；RecentTasks 仍保留一条记录供最近任务展示，TaskPersister 把 task 与截图落盘到 /data/system_ce/<userId> 下的 recents 与 snapshots 目录，重启后据此恢复。进程侧的清理由 ActivityThread 完成：handleDestroyActivity 走 performDestroyActivity，回调 onDestroy、清理窗口与 Fragment，进程内 Activity 计数归零后进程变为缓存。ActivityRecord 泄漏的典型形态是静态集合持有、未注销的监听器、以及跨进程回调里捕获了 Activity；它们不会立刻崩溃，而是让一个已经 finish 的页面继续占着窗口 token 与 bitmap。recents 的清理与内存压力相关，系统会按配置裁掉过老的截图与条目，但不会主动帮应用修好「卡片还在、页面起不来」的状态，所以退出登录或切换账号时要主动把不再需要的 task 移出最近任务。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "onPause 不再等于「用户看不见」",
        text: "分屏、画中画与自由窗口普及之后，「可见」与「获得焦点」被拆成了两个维度：一个 Activity 可以 visible 但不是 focused，也可以 paused 但仍然完整地显示在屏幕上。用 onPause 去停播放、停定位、停动画，在分屏场景下会让用户正在看的页面突然静止；反过来，用 onResume 去假设自己一定在最上层，也会在画中画里出错。Android 10 起可以用 onTopResumedActivityChanged 判断自己是否是最上层的 resumed 页面，用 isVisible 与配置变化回调判断显示状态。把「可见」「可交互」「有焦点」当成三件事分别处理，是多窗口适配的第一步。",
      },
      {
        type: "h",
        text: "多窗口、分屏与 Activity 嵌入",
      },
      {
        type: "p",
        text: "多窗口改变的不只是布局，还有 Task 的组织方式：分屏下两个 task 并排，各自有自己的 bounds 与可见区域；自由窗口可以同时存在多个 task；画中画则是把某个 task 缩成小窗口，让它处于「可见但不占前台」的特殊状态。Activity 是否可调整大小由 resizeableActivity 与 resizeMode 决定，声明为不可调整的应用在分屏里可能被强制缩放或直接退出分屏。配置变化是另一个高频坑：屏幕尺寸、方向、密度变化如果没有在 configChanges 里声明，系统会重建 Activity，重建本身没错，但重建时如果依赖了未保存的临时状态，用户就会看到「切分屏后页面回到初始态」。更现代的做法是用 ActivityEmbedding 与 Jetpack WindowManager：前者用 SplitPairRule 把两个 Activity 并排显示在同一个 task 里，后者提供窗口信息与尺寸计算，让布局适配从「猜屏幕」变成「读窗口」。",
      },
      {
        type: "code",
        title: "读清楚 task 的归属、可见性与窗口信息",
        language: "bash",
        code: `# 当前 resumed / paused 的记录，以及每个 task 的可见性
adb shell dumpsys activity activities | grep -E "mResumedActivity|mLastPausedActivity|visible="

# 最近任务的持久化条目与截图，用来排查「卡片还在但打不开」
adb shell dumpsys activity recents | head -40
adb shell ls /data/system_ce/0/recent_images 2>/dev/null

# 分屏/自由窗口的开关在不同版本位置不同，先看有哪些子命令
adb shell cmd activity help | grep -i -E "task|split|windowing"`,
      },
      {
        type: "p",
        text: "排查 task 问题，先问三个问题：这条记录落在哪个 display 与哪个 task、这个 task 的 affinity 与根 intent 是什么、复用的是 ActivityRecord 还是整个进程。第一问决定它和谁一起被切走，第二问决定下次启动会不会进同一个栈，第三问决定状态是否残留。很多「返回键回到奇怪的页面」其实是 task 被 reparent 或 launch root 约束到了别的区域，而不是返回逻辑写错；很多「最近任务里有两个相同卡片」则是 MULTIPLE_TASK 或 documentLaunchMode 的副作用。把这些信息从 dumpsys 里读出来，比在代码里加日志更快，也更接近系统真实的视角；尤其是在多窗口与嵌入场景下，肉眼看到的窗口边界和框架里的 task 归属经常不是一回事。",
      },
    ],
    interview: [
      {
        q: "四种 launchMode 的实际差别是什么？singleTask 最常被误解在哪？",
        level: "高频",
        a: "standard 每次启动都新建实例；singleTop 只在目标位于栈顶时复用并回调 onNewIntent；singleTask 会在所属 task 内查找已有实例，找到就清空其上并复用，找不到才新建；singleInstance 独占一个 task 且全局只有一个实例。最常见的误解是把 singleTask 当成「全局单例」，其实它只在同一个 task 内保证唯一，不同 affinity 或不同 task 里仍可能存在多个实例。另一个误解是以为复用一定回调 onNewIntent，实际上带 CLEAR_TOP 但不带 SINGLE_TOP 时会销毁重建，回调的是 onCreate。判断真实行为要看启动时的 flag 组合，而不是只看 manifest。",
      },
      {
        q: "为什么改了 taskAffinity，启动后还是进了原来的 task？",
        level: "高频",
        a: "taskAffinity 只在「需要决定去哪个 task」的时候才参与，而最常见的启动路径根本不带 FLAG_ACTIVITY_NEW_TASK，此时 Activity 直接压进调用者所在的 task，affinity 被忽略。第二种情况是带了 NEW_TASK，但系统找到了一个 affinity 匹配且允许复用的已有 task，于是复用了它而不是新建。第三种是 allowTaskReparenting 与 launch root 之类的约束把归属改写了。排查方法是看 dumpsys 里目标 ActivityRecord 所属 task 的 affinity 与根 intent，再对照启动时的 flag；不要只看 manifest 里的声明，声明只是「倾向」，不是「命令」。",
      },
      {
        q: "从详情页按返回回到列表，中间发生了什么？result 在什么情况下会丢？",
        level: "进阶",
        a: "ATMS 找到当前 task 的栈顶记录并让它 finish，ActivityThread 收到事务后走 pause、stop、destroy，把 result 通过 resultTo 链回给调用者，再恢复下一个可见记录。result 丢失通常有三种原因：调用者本身已经被系统回收，回来时是新进程、新实例，resultTo 链断了；中间记录被 CLEAR_TOP 或 singleTask 清掉，调用者已经不存在；以及调用者在 onResume 之前就 finish，result 无处投递。要避免这些情况，结果的传递不应该依赖「调用者一定还活着」，而应该落到可持久化的状态里，或者在 onSaveInstanceState 之外单独设计恢复路径。",
      },
      {
        q: "分屏之后，onPause 与 onResume 的语义发生了什么变化？",
        level: "进阶",
        a: "分屏让「可见」与「获得焦点」分离：两个 Activity 可以同时可见，但只有一个处于 resumed 并接收输入，另一个通常是 paused 但仍然完整显示。于是 onPause 不再意味着用户看不到你，用它停掉动画或视频会让正在看的页面静止；而 onResume 也不保证你一定在最上层，画中画场景下更是如此。Android 10 起可以用 onTopResumedActivityChanged 判断自己是否是最上层的 resumed 页面，用 isVisible 与 onMultiWindowModeChanged 判断显示状态。正确的做法是把「可见」「可交互」「有焦点」当成三件事，分别决定渲染、输入与资源占用。",
      },
      {
        q: "最近任务里出现两个相同的卡片，或者卡片点开是空白，你怎么排查？",
        level: "系统",
        a: "先看 task 的根 intent 与 affinity：如果两次启动的根 intent 不同（比如 extra 不同却都当成了新文档），系统会认为是两个不同的 task，常见于 documentLaunchMode 与 MULTIPLE_TASK 的组合。再看 RecentTasks 与 TaskPersister 的落盘记录，卡片还在但点开空白，往往是进程与 ActivityRecord 都被回收，只剩下持久化的元数据与截图，恢复时根 Activity 重建失败。还要确认是不是不同用户或不同 display 下的同名 task，多用户场景下 recents 是按用户隔离的。最后检查是否被 reparent 到了别的 task，导致「同一个页面」在两个卡片里各有一份记录。",
      },
      {
        q: "如果让你为一个支持分屏与嵌入的应用设计页面栈，你会怎么约束 launchMode 与 taskAffinity？",
        level: "系统",
        a: "先把页面分成「入口」「流程内页」「可并排的详情」三类：入口保持默认 affinity、standard 或 singleTop，保证从桌面进入的行为可预测；流程内页避免 singleTask，因为它会清空中间状态，导致返回路径断裂；可并排的详情用 ActivityEmbedding 的 SplitPairRule 放在同一个 task 里，而不是靠两个 task 并排，这样返回与状态恢复都更自然。taskAffinity 只在确实需要独立栈的场景（比如文档多开）才改，并且必须配合 NEW_TASK 与明确的根 intent 区分。最后要为配置变化做好准备：声明必要的 configChanges，或者确保重建路径能从 saved state 恢复，而不是假设自己不会被重建。",
      },
    ],
    quiz: [
      {
        q: "singleTask 与 singleInstance 的关键差别是？",
        options: [
          "没有差别，只是命名不同",
          "singleTask 在所属 task 内唯一，singleInstance 全局唯一且独占一个 task",
          "singleTask 只能用于 Launcher Activity",
          "singleInstance 支持多个实例共存",
        ],
        answer: 1,
        explanation:
          "singleTask 的唯一性范围是它所属的 task，不同 affinity 的 task 里仍可能有同类实例；singleInstance 则独占一个 task 且全局只有一个实例，从它启动的页面会落到别的 task。",
      },
      {
        q: "FLAG_ACTIVITY_CLEAR_TOP 单独使用时，目标 Activity 的典型结果是？",
        options: [
          "一定复用并回调 onNewIntent",
          "一定新建实例",
          "默认销毁目标之上的实例，目标本身通常被销毁后重建",
          "把整个 task 移到后台",
        ],
        answer: 2,
        explanation:
          "CLEAR_TOP 会清掉目标之上的记录；目标自身在没有 SINGLE_TOP 且 launchMode 为 standard 时会被销毁重建，因此回调的是 onCreate 而不是 onNewIntent。要复用需同时带 SINGLE_TOP 或声明 singleTop。",
      },
      {
        q: "分屏场景下，判断「我是否在最上层可交互」最合适的信号是？",
        options: [
          "onResume 是否被调用过",
          "onPause 是否被调用过",
          "onTopResumedActivityChanged 与窗口焦点状态",
          "进程的 adj 是否小于 200",
        ],
        answer: 2,
        explanation:
          "分屏让可见与焦点分离，onResume 不能证明自己在最上层，onPause 也不代表不可见。Android 10 起提供 onTopResumedActivityChanged 来表达「是否是最上层 resumed 页面」，配合焦点与可见性判断更准确。",
      },
    ],
  },
  {
    id: "component-launch",
    domainId: "framework",
    module: "IPC 与组件",
    title: "Activity 启动全链路：两次跨进程、一次事务与首帧",
    subtitle: "从 Context.startActivity 到 WindowManager.addView，中间谁在等谁。",
    minutes: 53,
    difficulty: 3,
    tags: ["ActivityStarter", "ClientTransaction", "ActivityThread", "SplashScreen", "首帧"],
    keyPoints: [
      "startActivity 前半段是同步 binder 到 ATMS，后半段是 ATMS 反向 oneway 调用应用的 IApplicationThread，方向反转是关键。",
      "目标进程不存在时启动请求先被挂起，AMS 起进程、bindApplication 完成后才继续 realStartActivity，冷启动的延迟主要在这里。",
      "ClientTransaction 把 launch 与 resume 打包成一次事务投递，ActivityThread 的 TransactionExecutor 按序执行。",
      "starting window 是首帧之前的占位，Android 12 起统一为 SplashScreen，targetSdk 31 以上由系统生成，退出时机影响白屏感知。",
      "result 沿 resultTo 链回投，调用者进程死亡或实例被清理都会导致丢失，现代做法是用 ActivityResultRegistry 绑定生命周期。",
    ],
    sections: [
      {
        type: "p",
        text: "一次 startActivity 有两段方向完全相反的路。前半段是同步 binder：调用方把 intent、options 交给 ATMS，ATMS 做完权限、解析、task 选择后返回一个结果码，异常也在这一步抛给调用方；后半段是反向 oneway：ATMS 把「创建并 resume 这个 Activity」打包成事务，发给目标进程的 IApplicationThread，然后自己返回，真正的 onCreate 发生在目标进程的 binder 线程把消息转交给主线程之后。理解这个反转，才能解释为什么 startActivity 返回成功不代表页面已经出现、为什么主线程忙的时候点击会「没反应」、为什么冷启动的耗时分布在两个完全不同的进程里。下面按解析与决策、起进程、投递事务、首帧与 result 的顺序展开。这条链路的每一段都有自己的失败形态，分开看才不会被困在一个笼统的「启动慢」里。",
      },
      {
        type: "h",
        text: "第一段：从 Context 到 ATMS",
      },
      {
        type: "p",
        text: "ContextImpl.startActivity 先把 intent 补上包名与用户信息，交给 Instrumentation.execStartActivity；Instrumentation 会先过一遍 ActivityMonitor，再通过 ActivityTaskManager.getService() 拿到 ATMS 的代理，发起同步调用。ATMS 侧由 ActivityStarter 接管：它把这次请求收敛成一个 Request 对象，用 PMS 解析出目标 ActivityInfo，检查导出属性、权限、用户状态与后台启动限制，再由 LaunchParamsController 计算窗口尺寸与位置。这一步的失败是同步的：ActivityNotFoundException、SecurityException、后台启动被拒，都会在调用方线程抛出来，所以 try-catch 能捕获到。反过来说，能抛出来的错误都发生在这一段，之后的事情调用方就无从感知了。",
      },
      {
        type: "p",
        text: "解析通过后是 task 选择。ActivityStarter 根据 launchMode、Intent flags 与 taskAffinity 决定是复用已有 task、清空其上、还是新建一个；它还要处理 launch root task、分屏区域与「从哪个 display 启动」这些约束。选定之后调用 RootWindowContainer 恢复目标 task 的栈顶：如果目标就是当前 resumed 的记录，可能只需要一次 resume；如果目标之上还有记录，要先让它们 pause 甚至 stop。这一段的设计目标是「让栈状态先正确」，真正的 Activity 创建被推迟到后面，因为此时还不知道目标进程是否还活着。把「决策」与「执行」分开，是理解 ATMS 代码结构的关键。",
      },
      {
        type: "h",
        text: "第二段：起进程与投递事务",
      },
      {
        type: "p",
        text: "ActivityTaskSupervisor.startSpecificActivity 做一次分叉：查目标进程的 ProcessRecord，如果存在且它的 IApplicationThread 可用，直接走 realStartActivityLocked；否则调用 startProcessAsync，把这次启动挂起，等进程起来再继续。冷启动的耗时主要花在后者：fork、specialize、Application 初始化、ContentProvider 安装，每一步都在目标进程里串行发生。进程 attach 回来时，AMS 的 attachApplicationLocked 会先 bindApplication，把 ApplicationInfo、provider、instrumentation 送过去；handleBindApplication 执行完 Application.onCreate 与 provider 安装，ATMS 才被通知「进程可用了」，此时原先挂起的启动请求才继续，走 realStartActivityLocked。",
      },
      {
        type: "p",
        text: "realStartActivityLocked 不直接调用应用的方法，而是组一个 ClientTransaction：里面按顺序放 LaunchActivityItem 与 ResumeActivityItem，附带 ActivityInfo、状态、pending results 等。事务通过 IApplicationThread.scheduleTransaction 以 oneway 方式发到目标进程，ATMS 侧不等结果就返回，这也是为什么系统进程不会被应用的慢启动拖住。应用侧由 ActivityThread 的 TransactionExecutor 取出事务，在主线程依次执行 handleLaunchActivity 与 handleResumeActivity，中间穿插 newActivity、attach、onCreate、onStart、onResume。scheduleTransaction 在应用侧最终落成一条发往主线程 H 的消息，主线程忙时事务就排队，这正是「点击有响应但页面迟迟不出现」的常见形态。事务机制是 Android 9 之后的重构，早期版本是直接调 scheduleLaunchActivity，行为相近但可组合性差很多。",
      },
      {
        type: "code",
        title: "用 -W 看一次启动落在哪个阶段",
        language: "bash",
        code: `# -W 等到首帧才返回，输出 LaunchState 与三个时间
adb shell am start -W -n com.example/.MainActivity

# 冷启动会看到进程启动事件，热启动不会
adb logcat -b events -v time | grep -E "am_proc_start|am_activity_launch_time|wm_boot"

# 事务与绘制的对应关系在 trace 里：launching、activityStart、doFrame
adb shell atrace -t 5 -b 8192 gfx view wm am`,
      },
      {
        type: "table",
        headers: ["阶段", "跨进程方向", "关键类", "耗时来源"],
        rows: [
          ["解析与决策", "应用 → ATMS（同步）", "Instrumentation、ActivityStarter", "PMS 解析、权限与后台限制"],
          ["起进程", "ATMS → AMS → Zygote", "ProcessList、ZygoteProcess", "fork、Application 初始化、Provider"],
          ["投递事务", "ATMS → 应用（oneway）", "ClientTransaction、ActivityThread", "主线程排队、inflate、onCreate"],
          ["首帧", "应用 → WMS 与 SF", "ViewRootImpl、Choreographer", "measure、layout、draw、合成"],
        ],
      },
      {
        type: "h",
        text: "starting window：首帧之前的占位",
      },
      {
        type: "p",
        text: "从「决定启动」到「第一帧上屏」之间有几百毫秒的空窗，系统用 starting window 填住它：窗口由 WMS 以 TYPE_APPLICATION_STARTING 添加，内容是主题的 windowBackground，或者上一次退出时留下的截图。Android 12 起这套机制统一成 SplashScreen：系统用应用图标、windowSplashScreenBackground、windowSplashScreenAnimatedIcon 生成启动画面，targetSdk 31 以上的应用即使用户没有自定义也会有一个默认闪屏，开发者可以通过 SplashScreen.setOnExitAnimationListener 控制退出动画，用 postSplashScreenTheme 指定闪屏之后真正的主题。占位窗口的移除要等一个「窗口已绘制」的信号，如果应用迟迟不提交首帧，它就会一直留在屏幕上，用户看到的就是图标停在那里。移除早了会露出白底，移除晚了会让用户多盯几百毫秒，这个时机由系统与应用共同决定。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "白屏与黑屏不是同一类问题",
        text: "冷启动白屏通常是 starting window 已经移除、但应用首帧还没提交；黑屏则多半是窗口背景为黑、Surface 尚未有内容，或者 Activity 设置了半透明主题却没有任何可见内容。看 am_activity_launch_time 与第一帧的时间差，再对照 Choreographer 的掉帧，就能区分「启动慢」与「画得慢」。不要一上来就怪主题：windowBackground 为 null、windowIsTranslucent 为 true、以及启动页 Activity 自己又套了一层布局，都会让系统没有合适的占位可画，表现却各不相同。",
      },
      {
        type: "p",
        text: "首帧的完成点不是一个回调，而是一串事件：ViewRootImpl 发起 measure、layout、draw，RenderThread 把 DisplayList 提交给 SurfaceFlinger，SurfaceFlinger 在下一个 vsync 合成上屏，应用侧通过 reportDrawFinished 或 FrameMetrics 才能知道「真的画完了」。系统把这一串的终点近似成 Activity 的「完全显示」，但用户感知的是内容可用，所以 Android 还提供了 reportFullyDrawn，让应用在数据加载完成后主动标记一个更晚的终点。做启动优化时，如果只盯 onCreate 到 onResume，很容易得出「已经很快」的结论，而用户看到的仍然是几秒空白。",
      },
      {
        type: "p",
        text: "最后是 result、超时与收尾。startActivityForResult 把调用关系记在 ActivityRecord.resultTo 上，被启动者 finish 时，ATMS 沿这条链找到调用者，把 resultCode 与 data 通过 IApplicationThread.scheduleSendResult 回投，应用侧在 handleSendResult 里回调 onActivityResult。RESULT_CANCELED 是默认值，setResult 必须在 finish 之前调用；如果调用者进程已经死亡，或者调用者实例被 launchMode 清掉，result 就无处投递，表现为「结果永远不回来」。投递本身是 oneway，ATMS 不等待应用处理完，所以「已发送」与「已收到」之间还隔着一段主线程排队时间。AndroidX Activity 1.2 起，ActivityResultRegistry 把注册与生命周期绑定，registerForActivityResult 在 STARTED 之前重新注册、在 DESTROYED 时反注册，避免了「回调打到已销毁的 Activity」这类问题；平台侧 Android 11 也引入了 ActivityResultItem，让结果可以跨进程传递。onActivityResult 则在这一轮演进中逐步退场。链路上还有一组容易被忽略的超时：ATMS 等上一个 Activity pause 时若超时，会打 warning 后继续，表现为旧页面还在动、新页面已经盖上；resume 阶段的超时同理。这些日志标记了「某一段比预期慢」，比总耗时更有指向性。",
      },
      {
        type: "code",
        title: "启动失败与首帧延迟分别看哪里",
        language: "bash",
        code: `# 同步阶段抛出的异常会直接打印在调用方进程
adb logcat -b main -d | grep -E "ActivityNotFound|SecurityException|Background activity"

# 首帧延迟：FrameMetrics 与 gfxinfo 比总耗时更能定位绘制问题
adb shell dumpsys gfxinfo com.example.app framestats | head -40

# 确认是不是每次都冷启动：LaunchState 会给出 COLD/WARM/HOT
adb shell am start -W -n com.example/.MainActivity | grep -E "LaunchState|TotalTime"`,
      },
      {
        type: "p",
        text: "把一次启动拆成「解析、起进程、投递、首帧」四段之后，优化就有了坐标：解析慢查 intent 与 provider，起进程慢查 Application 初始化与 ContentProvider，投递慢查主线程排队与 inflate，首帧慢查布局层级与 GPU。线上用 ActivityMetricsLogger 的 launch type 区分冷、温、热，别把热启动的一百毫秒当成冷启动预算；用 FrameMetrics 区分「Activity 起来了但没画完」。最后记住方向：ATMS 是发起方，应用进程是执行方，所有生命周期回调都由应用进程的消息队列驱动，系统只能决定「什么时候把事务发过去」，不能替应用把主线程让出来。另一类失败来自后台启动限制：应用在后台启动 Activity 会被拒绝，调用方收到异常或静默失败，用户看到的是点击无反应，这类问题要看 ATMS 的拒绝原因，而不是盯着启动耗时。",
      },
    ],
    interview: [
      {
        q: "从 startActivity 到 onCreate，中间经历了哪些跨进程？为什么说方向反转了？",
        level: "高频",
        a: "前半段是应用同步 binder 调用 ATMS：Instrumentation 经 ActivityTaskManager 代理把请求送过去，ATMS 侧由 ActivityStarter 解析 intent、检查权限、选定 task，然后返回结果码。后半段方向反过来：ATMS 组一个 ClientTransaction，通过 IApplicationThread.scheduleTransaction 以 oneway 方式发给目标进程，自己立即返回；应用侧由 ActivityThread 的 TransactionExecutor 在主线程执行 launch 与 resume。反转的意义在于解耦：系统进程不会被应用的慢启动阻塞，应用也只能在收到事务后按自己的消息队列节奏执行。所以 startActivity 返回成功只代表「请求被接受」，不代表页面已经创建或可见。",
      },
      {
        q: "冷启动时目标进程不存在，ATMS 是怎么把流程接上的？",
        level: "高频",
        a: "startSpecificActivity 发现没有可用的 ProcessRecord 或 IApplicationThread 为 null 时，不会直接失败，而是调用 startProcessAsync 并保留这次启动请求。AMS 通过 socket 让 Zygote fork 出进程，子进程 attach 回来时走 attachApplicationLocked，先 bindApplication 把 ApplicationInfo、provider 列表送过去，handleBindApplication 里完成 makeApplication、ContentProvider 安装与 Application.onCreate。等这一切结束，ATMS 收到「进程可用」的通知，才继续 realStartActivityLocked，把 launch 事务发过去。这条设计保证了「进程初始化」与「Activity 创建」严格有序，也意味着冷启动的时间有相当一部分花在应用自己的 Application 与 Provider 上。",
      },
      {
        q: "starting window 是什么？Android 12 的 SplashScreen 改变了什么？",
        level: "进阶",
        a: "starting window 是系统在应用首帧之前显示的一个占位窗口，类型是 TYPE_APPLICATION_STARTING，内容取自主题的 windowBackground 或上次的截图，目的是避免用户盯着黑屏或桌面。Android 12 起这套机制被统一成 SplashScreen：系统根据应用图标与 windowSplashScreen 系列属性生成启动画面，targetSdk 31 以上的应用即使不自定义也会有默认闪屏，退出时机由首帧决定，应用可以通过 setOnExitAnimationListener 接管退场动画。变化的核心是「统一」与「可控」：以前各厂商与各应用各画各的，现在系统保证一致的观感，同时把主题切换的时机明确到 postSplashScreenTheme。",
      },
      {
        q: "用户反馈「点开应用先白屏两秒」，你怎么归因？",
        level: "进阶",
        a: "先区分白屏出现在 starting window 之前还是之后：如果启动画面根本没出现就白，说明主题没有可画的背景，或者窗口被设置成透明；如果启动画面消失后才白，说明首帧还没提交，问题在应用侧。用 am start -W 的 TotalTime 与 FrameMetrics 的首帧时间对比，可以判断是「Activity 创建慢」还是「绘制慢」。再往下拆：冷启动看 Application 与 ContentProvider，温启动看主线程排队与布局 inflate，热启动看数据加载。不要只看 onCreate 的耗时，那只是链路中间的一小段。",
      },
      {
        q: "ActivityMetricsLogger 的 launch type 有什么用？为什么不能只看 TotalTime？",
        level: "系统",
        a: "launch type 区分冷、温、热：冷启动包含进程创建与 Application 初始化，温启动复用了进程但 Activity 是新建的，热启动则是复用已有实例。三者的预算完全不同，把热启动的一百毫秒当成冷启动目标，会得出「已经达标」的错误结论；反过来，用冷启动的标准要求热启动，又会把优化做到没有收益的地方。TotalTime 只是一个总和，无法说明时间花在解析、起进程还是绘制上，必须结合阶段埋点与 trace 才能定位。线上统计时按 launch type 分组看分位数，比看平均值有意义得多。",
      },
      {
        q: "如果让你为启动链路设计线上可观测性，你会采哪些点？",
        level: "系统",
        a: "至少要有四个时间点：调用 startActivity 的时刻、ATMS 接受请求的时刻、目标进程 attach 完成的时刻、首帧提交的时刻；再补一个「内容可用」的业务埋点，用来对齐用户感知。冷启动还要单独标记进程是否新建、Application 初始化耗时、ContentProvider 数量与耗时。采集时注意不要把主线程 IO 加进去，埋点本身要轻，必要时用 atrace 的 tag 做采样而不是全量。最后要有归因维度：机型、系统版本、launch type、是否首次安装、是否低内存，否则一堆平均值无法指导优化。",
      },
    ],
    quiz: [
      {
        q: "startActivity 返回成功，能说明什么？",
        options: [
          "目标 Activity 的 onCreate 已经执行",
          "首帧已经上屏",
          "ATMS 已接受请求并完成决策，后续创建是异步的",
          "目标进程一定已经存在",
        ],
        answer: 2,
        explanation:
          "前半段同步调用只覆盖解析、权限与 task 决策；Activity 的创建由 ATMS 反向 oneway 投递事务，在目标进程主线程执行。返回成功不代表页面已创建，更不代表可见。",
      },
      {
        q: "冷启动时，Application.onCreate 与 Activity.onCreate 的先后关系是？",
        options: [
          "Activity.onCreate 先，Application.onCreate 后",
          "两者并行",
          "Application.onCreate 先，Provider 安装完成后才创建 Activity",
          "取决于 launchMode",
        ],
        answer: 2,
        explanation:
          "进程 attach 后先 bindApplication，执行 makeApplication、ContentProvider 安装与 Application.onCreate，完成之后 ATMS 才继续投递 launch 事务。这也是冷启动时间里 Application 与 Provider 占比高的原因。",
      },
      {
        q: "关于 result 回传，下面哪句正确？",
        options: [
          "result 一定能送达，因为 ATMS 会重试",
          "调用者进程死亡或实例被清理时 result 可能丢失",
          "setResult 可以在 finish 之后调用",
          "result 只能通过 onActivityResult 接收",
        ],
        answer: 1,
        explanation:
          "result 沿 resultTo 链回投，依赖调用者的 ActivityRecord 与进程仍然存在。进程死亡、实例被 CLEAR_TOP 清掉、或调用者已 finish，都会让 result 无处投递；setResult 必须在 finish 之前，接收方式也可以是 ActivityResultRegistry。",
      },
    ],
  },
];
