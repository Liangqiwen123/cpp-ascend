// Native Atlas · Android Framework 主题
// 与课程数据（LESSONS）不同，这里描述的是「机制地图」：每个主题 10-14 个内容块，
// 配合面试追问与自测题，用于系统级岗位的复习与自查。
// 约定：sections 只使用 p / h / code / callout / table / list 六种块。

export const FRAMEWORK_TOPICS = [
  {
    id: "android-boot",
    domainId: "framework",
    module: "启动与 IPC",
    title: "从按下电源到 Launcher：Android 启动链的六级交接",
    subtitle: "bootloader、kernel、init、Zygote、system_server 各自交出控制权的确切位置。",
    minutes: 44,
    difficulty: 3,
    tags: ["bootloader", "init.rc", "Zygote", "system_server", "boot_progress"],
    keyPoints: [
      "启动是一条信任链：Boot ROM 信任 bootloader，bootloader 用 AVB 校验 boot/vbmeta，逐级把执行权交给更受限的环境。",
      "init 是用户态 1 号进程，first stage 挂载与 SELinux、second stage 解析 init.rc 并按 trigger 推进服务启动。",
      "Zygote 预加载数千个 framework 类与资源，fork 后靠写时复制让所有应用进程共享只读页。",
      "system_server 按 bootstrap、core、other 三批启动服务，全部 systemReady 之后才由 AMS 拉起 Launcher。",
      "启动异常先看 boot_progress 事件时间轴与 init 的 restart 记录，再判断是某一阶段慢还是某个服务在重启风暴里。",
    ],
    sections: [
      {
        type: "p",
        text: "按下电源键之后发生的并不是「Android 启动了」，而是一连串地址空间与权限的交接：每一级代码都在更可信、但能力更受限的环境里，验证、加载并跳转到下一级。把这条链接起来，才能解释为什么一个写错的 init.rc 会让设备停在上电画面，而 Zygote 预加载时的一个 NoClassDefFoundError 会把设备直接送进 boot loop。这条链上任何一级的失败，都会以不同形态出现在用户面前：卡 logo、黑屏、循环重启，或者系统起来了但某个服务永远 unavailable。熟悉每一级的交接点，才能把「开机有问题」翻译成可验证的假设。下文按交接顺序展开，每一级都交代它的输入、输出与最常见的失败形态，最后给出可复现的取证命令。从固件到桌面，每一级都留下了自己的时间戳与错误码，关键是知道去哪一级取、取到之后怎么读。",
      },
      {
        type: "h",
        text: "上电后的信任链与内核交接",
      },
      {
        type: "p",
        text: "SoC 上电后先执行固化在 Boot ROM 里的代码，它只信任 bootloader 的公钥摘要。bootloader（高通平台通常是 ABL）初始化 DRAM、读取分区表，再按 AVB 校验 vbmeta、boot、dtbo、system 等镜像；vbmeta 里存着各分区的哈希与签名，形成一条从信任根到 system 的链。锁定状态下校验失败会拒绝启动或落到 recovery，解锁状态则给出橙色警告后继续。随后它把 kernel、ramdisk 与 cmdline 装进内存并跳转，控制权交给 Linux。kernel 阶段完成调度器、内存管理、驱动 probe 与文件系统挂载，最后 exec /system/bin/init。这一段的信息不在 logcat 里：dmesg 与 last_kmsg 记录驱动与挂载，bootloader 的问题只能靠串口、fastboot 与 AVB 日志取证。cmdline 里的 androidboot.* 参数决定分区挂载与 verity 模式，刷机脚本写错一个参数就可能在 init 阶段卡住。如果 bootloader 处于解锁状态，vbmeta 的校验结果会以橙色状态上报，系统仍可启动，但 dm-verity 可能降级、部分安全能力被限制；这也是很多定制机「能开机但支付类应用拒绝运行」的根源。",
      },
      {
        type: "table",
        headers: ["阶段", "执行环境", "关键动作", "典型失败表现"],
        rows: [
          ["Boot ROM", "SoC 内部 ROM", "校验并加载 bootloader", "硬件故障、签名摘要不匹配"],
          ["Bootloader", "ABL / LK", "AVB 校验、加载 boot.img", "红字警告、卡在 fastboot"],
          ["Kernel", "Linux", "初始化驱动、挂载、启动 init", "panic、dmesg 停在某个驱动"],
          ["init first stage", "用户态 PID 1", "挂载 /dev /proc /sys、加载 SELinux", "卡在开机画面、avc 报错"],
          ["init second stage", "用户态 PID 1", "解析 init.rc、启动服务", "服务反复 restart、启动极慢"],
          ["Zygote", "app_process", "预加载类与资源、监听 socket", "预加载崩溃、boot loop"],
          ["system_server", "Zygote 子进程", "启动系统服务、systemReady", "Watchdog 杀进程、软重启"],
          ["Launcher", "应用进程", "首帧绘制完成", "黑屏、桌面反复重启"],
        ],
      },
      {
        type: "h",
        text: "init：用户态的调度中枢",
      },
      {
        type: "p",
        text: "init 是用户态 1 号进程，分两个阶段跑。first stage 在极简环境里挂载 /dev、/proc、/sys，建立 dm-verity，加载 SELinux policy 并切到 enforcing；second stage 才解析 init.rc，启动属性服务与 ueventd，按 trigger 顺序推进 early-init、init、late-init。属性服务是一块所有进程可读的共享内存键值区，写入方只有 init，ro. 前缀只读、persist. 前缀落盘，on property:... 让服务依赖「某个条件成立」而不是硬编码 sleep。这套机制看起来朴素，却决定了系统能否在加密、解锁、多用户这些状态变化时按正确顺序拉起服务。init 还负责在服务退出时记录 exit status 与 signal，onrestart 只重启被允许重启的服务；oneshot 服务退出后不再拉起，但 init 仍保留其状态供 getprop 查询。属性写入是单向的，应用无权修改 ro. 开头的键，这也是很多「改属性不生效」问题的根源。",
      },
      {
        type: "code",
        title: "init.zygote64_32.rc 与属性触发器",
        language: "bash",
        code: `# Zygote 是一个由 init 托管的服务，socket 由 init 创建后传给子进程
service zygote /system/bin/app_process64 -Xzygote /system/bin --zygote --start-system-server
    class main
    socket zygote stream 660 root system
    user root
    group root readproc reserved_disk
    onrestart restart audioserver
    onrestart restart cameraserver
    writepid /dev/cpuset/foreground/tasks

# 等启动完成后再拉起对首帧不关键的服务，避免和 Launcher 抢 CPU
on property:sys.boot_completed=1
    start vendor.example-daemon

# 服务退出后是否自动重启，由 oneshot / onrestart / class 共同决定
service example-worker /system/bin/example-worker
    class late_start
    user system
    group system
    oneshot`,
      },
      {
        type: "p",
        text: "trigger 把启动拆成可组合的阶段：on post-fs-data 在 /data 可写后触发，适合建目录、修权限、恢复运行时状态；on boot 在多数服务就绪后触发。服务可以声明 class、oneshot、seclabel 与 onrestart，init 负责按 class 批量启动，并在进程退出时决定是否拉起。最常见的启动事故是 restart 风暴：一个依赖 /data 的服务在 post-fs-data 之前启动，会不断 exit 再 restart，logcat 里同一行反复出现，整机启动被拖慢几十秒。更隐蔽的是「串行等待」：A 服务在 on boot 里同步等 B 服务的 socket，而 B 又依赖 C 的属性，任何一环变慢都会线性放大成开机时间。更麻烦的是依赖环：A 等 B 的属性、B 等 C 的 socket、C 又要等 A 启动完成，init 不会报环，只会表现为开机卡在某一行日志之后。",
      },
      {
        type: "h",
        text: "Zygote：fork 之前先把世界准备好",
      },
      {
        type: "p",
        text: "Zygote 由 init 启动，入口是 app_process，--zygote 参数让它进入 ZygoteInit。它先 preloadClasses 读取 /system/etc/preloaded-classes 里的数千个 framework 类，再 preloadResources 加载常用资源与主题，preloadSharedLibraries 加载 libandroid_runtime、libhwui 等原生库。fork 之后这些页以写时复制的方式被所有应用进程共享：只读就只占一份物理内存，被写才复制。这是 Android 用启动时间和常驻内存换应用冷启动速度的核心交易，也是「预加载越多越好」这个直觉的错误之处：多预加载一个很少使用的类，付出的是每次开机的时间与一份可能永远不被共享的页。预加载失败不是降级，而是直接 abort，因为 Zygote 的状态已经不可信。预加载还会触发一次 GC 与类校验，boot_progress_preload 的耗时在低端机上经常占到整个启动的十分之一，这部分成本无法靠并行化摊掉。预加载列表与 dex 布局相关，改动分包后要重新评估，否则会出现「类在但没预加载」的隐性回退。",
      },
      {
        type: "p",
        text: "Zygote 在 /dev/socket/zygote 上监听，收到 AMS 传来的 uid、gid、runtime flags、targetSdk 等参数后调用 forkAndSpecialize：fork 出子进程，再设置 uid/gid、补充 capabilities、切换到目标 SELinux 域，最后反射调用 ActivityThread.main。它必须保持单线程：fork 只复制调用线程，如果父进程里其他线程正持有 malloc 锁或 ART 内部锁，子进程会永远等不到释放。因此 Zygote 的 runSelectLoop 是单线程事件循环，任何可能阻塞或创建线程的逻辑都被排除在预加载路径之外。理解这一点，也就理解了为什么「在 Zygote 里预热业务代码」是一个危险的想法：省下的初始化时间，可能换来不可复现的死锁。specialize 之后子进程会关闭继承来的 socket、重置 signal handler、清空多余的 cpuset 继承状态，只保留应用真正需要的环境，避免把 system_server 的句柄泄漏给第三方应用。fork 之后、specialize 之前的窗口期极其敏感，任何异常都只能以 _exit 结束，不能走 Java 异常栈。",
      },
      {
        type: "code",
        title: "把启动阶段的时间轴拉出来",
        language: "bash",
        code: `# events buffer 里是二进制事件，文本化后按时间排序能看到各阶段完成点
adb logcat -b events -v time | grep -E "boot_progress|sf_stop_bootanim|wm_boot_animation_done"

# init 与内核侧的异常：权限拒绝、服务重启、挂载失败
adb shell dmesg | grep -iE "avc: denied|init:|dm-verity"
adb logcat -b all -d | grep -iE "Zygote|SystemServer"

# 启动是否真的完成，以及关键服务的状态
adb shell getprop sys.boot_completed
adb shell getprop | grep "init.svc."`,
      },
      {
        type: "p",
        text: "system_server 同样是 Zygote fork 出来的进程，入口是 SystemServer.run()，它先准备主线程 Looper 与 SystemServiceManager，再按依赖分三批启动服务。startBootstrapServices 里有 ActivityManagerService、PowerManagerService、PackageManagerService、DisplayManagerService 这些彼此强耦合的核心；startCoreServices 放 BatteryService、UsageStatsService 等；startOtherServices 里才是 WindowManagerService、InputManagerService 与大量子系统。全部启动完后逐个调用 systemReady，再由 ActivityManagerService 拉起 SystemUI 与 Launcher。顺序不是风格问题：PMS 不在 AMS 之前，包扫描与权限判定就无从谈起；WMS 不在 Activity 启动之前，第一帧就没有地方可画。systemReady 也不是一次广播：AMS 的 systemReady 要等 WMS 与 PMS 的关键状态就绪，再启动 Home；PMS 的 systemReady 又要处理已安装包与权限的最终一致性。任何一个 systemReady 里的同步等待，都会推迟桌面出现的时间。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "system_server 卡死不是普通 crash",
        text: "Watchdog 每 60 秒检查一次关键线程的 monitor，发现阻塞就打印全系统线程栈并杀掉 system_server。它一死，所有应用与系统服务的 binder 连接同时失效，init 又会重启 zygote，设备表现为软重启：开机动画重播，用户感知就是 boot loop。所以看到「系统自己重启」先找 Watchdog 的阻塞栈，而不是先怀疑某个应用；如果阻塞发生在启动早期，还要看是不是某个 systemReady 里的同步调用等一个永远不会就绪的服务。判断依据是栈里是否停在 binder 调用、monitor 等待或 IO 上。另外，Watchdog 只检查注册过的 monitor，普通 binder 阻塞不一定触发，别把它当成万能探针。",
      },
    ],
    interview: [
      {
        q: "Zygote 为什么要预加载几千个类？预加载的边界怎么定？",
        level: "高频",
        a: "预加载的收益有两个：一是把类加载、校验、静态初始化的成本从每次应用启动提前到开机一次；二是 fork 之后这些页可被所有应用以写时复制共享，降低整机 RSS。边界不是「越多越好」，而是按启动耗时预算与真实使用频率筛：preloaded-classes 历史上由预加载分析工具统计类加载耗时生成，之后长期靠人工维护与版本迭代。多加载一个冷门类，开机就多花时间，还可能因为静态初始化触发额外常驻内存。真正决定体验的是「应用启动时需要的 framework 类是否已在映射里」，而不是列表长度。",
      },
      {
        q: "fork 之后子进程为什么不能直接用父进程的锁？",
        level: "高频",
        a: "fork 只复制调用线程，其他线程在子进程里直接消失，但它们持有的 mutex、条件变量、引用计数状态被原样复制。子进程若去拿同一把锁，就可能永远等一个不存在的持有者释放，表现为 fork 后立刻卡死。所以 Zygote 刻意保持单线程，并在 fork 后只做参数整理、权限切换这类不依赖共享锁的工作；应用进程 fork 出来到进入 managed code 之前，也只调用 async-signal-safe 的操作。工程上的结论是：多线程进程可以做 fork + exec，但不要做 fork 之后继续跑复杂逻辑。",
      },
      {
        q: "system_server 挂了，为什么不是「重启一个进程」这么简单？",
        level: "进阶",
        a: "system_server 持有几乎全部系统服务的 binder 节点与运行时状态，包括 AMS 的进程记录、WMS 的窗口层级、PMS 的包状态。它一死，所有应用手里的代理同时变成死对象，应用与系统服务之间的连接全部失效，而这些应用进程还活着、持有 uid 与数据目录。与其逐个修复，不如让 zygote 一起重启，把整个世界回到一致状态，代价是用户看到一次软重启。Watchdog 选择杀 system_server 而不是尝试恢复，也是同一个逻辑：状态已经不可信，快速失败比带病运行更安全。",
      },
      {
        q: "AVB 校验失败时，设备还能起来吗？",
        level: "进阶",
        a: "取决于设备锁定状态与 vbmeta 里的标志。锁定设备校验失败会拒绝启动，或落到 recovery 并提示系统损坏；解锁设备允许继续，但会显示橙色警告，并且 dm-verity 可能进入不校验或降级模式。运行时的 system/vendor 分区由 dm-verity 在块层做哈希树校验，被篡改的块会返回 EIO，而不是静默读到脏数据。做系统定制时，改分区后必须重新签名 vbmeta 或关闭校验，否则表现是「开机后某个服务读文件失败」，而不是明显的启动失败。",
      },
      {
        q: "如果让你把冷启动时间压 20%，你会先量什么？",
        level: "系统",
        a: "先把 boot_progress 事件按阶段切开：bootloader、kernel、init、zygote preload、system_server 启动、Launcher 首帧，确认瓶颈落在哪一段，再决定手段。kernel 段看驱动 probe 与挂载重试，init 段看 restart 风暴与串行依赖，zygote 段看预加载类数量与 dex2oat 状态，system_server 段看服务初始化里的同步 binder 调用与包扫描。收益最大的往往是「把非关键服务延后」和「减少开机时的 dex2oat」，而不是微调某个循环。注意区分 boot_completed 与「用户真的看到桌面」，两者之间还隔着 SystemUI 与 Launcher 的首帧。",
      },
      {
        q: "init.rc 里新增一个服务，怎么保证它一定在 /data 可写之后启动？",
        level: "系统",
        a: "把启动条件写成 on post-fs-data 之后 start，或者给服务声明 class late_start，让它在 late-init 阶段随 class 一起启动；不要用 sleep 猜时间。服务本身要声明 user/group、seclabel 与 oneshot 语义，并确认 SELinux 域允许它访问目标路径，否则会以 avc denied 的形式反复退出。验证方式是 getprop init.svc.<name> 看它是 running 还是 restarting，以及 logcat 里是否有 init 的 restart 记录。若服务依赖加密存储，还要区分 CE 与 DE 存储，在用户解锁后再启动。",
      },
    ],
    quiz: [
      {
        q: "Zygote 预加载类之后 fork 应用进程，最主要的收益是什么？",
        options: [
          "把 dex 提前编译成机器码",
          "减小 APK 体积",
          "让应用进程共享已加载的只读页，降低内存与启动成本",
          "让应用绕过 SELinux 检查",
        ],
        answer: 2,
        explanation:
          "fork 之后父子进程共享物理页，只有写入才复制。预加载把类加载与静态初始化提前到开机，应用启动时直接命中已映射的页；dex 编译是 dex2oat 的职责，与 fork 共享无关。",
      },
      {
        q: "init 的 first stage 最可能做下面哪件事？",
        options: [
          "挂载 /dev、/proc、/sys 并加载 SELinux policy",
          "预加载 framework 类",
          "启动 system_server",
          "启动 Launcher",
        ],
        answer: 0,
        explanation:
          "first stage 在极简环境里建立基本文件系统、加载 SELinux policy 并切到 enforcing，然后才进入 second stage 解析 init.rc。预加载类属于 Zygote，Launcher 与 system_server 都在更后面。",
      },
      {
        q: "system_server 被 Watchdog 杀掉后，用户最可能看到什么？",
        options: [
          "直接进入 fastboot",
          "只有当前应用闪退",
          "通知栏消失但其他正常",
          "设备软重启，重新播放开机动画",
        ],
        answer: 3,
        explanation:
          "system_server 死亡会让所有系统服务的 binder 连接失效，init 重启 zygote，整机回到启动流程。它不会只影响单个应用，也不会进入 fastboot；fastboot 是 bootloader 的模式。",
      },
    ],
  },
  {
    id: "binder-ipc",
    domainId: "framework",
    module: "启动与 IPC",
    title: "Binder：一次拷贝、1 MB 预算与 16 个线程",
    subtitle: "从 ioctl 到 AIDL 代理，把跨进程调用拆成驱动、句柄与线程池三件事。",
    minutes: 46,
    difficulty: 3,
    tags: ["binder", "AIDL", "ServiceManager", "oneway", "linkToDeath"],
    keyPoints: [
      "Binder 的核心优势是一次拷贝：数据从发送方用户态进入内核页，再被接收方直接映射读取，同时内核天然掌握双方 uid/pid。",
      "每个进程只有 1 MB 的 binder 映射区，事务、偏移与并发调用共享这笔预算，因此大对象必须走 fd、ashmem 或文件。",
      "handle 0 固定是 servicemanager，服务注册与查找是「名字到句柄」的映射，能否找到还取决于 SELinux 的 service_manager 规则。",
      "AIDL 生成 Proxy 与 Stub，in/out/inout 决定拷贝方向；oneway 不等待返回，但不是可靠队列，缓冲区满时仍会失败。",
      "死亡通知只能降低「对端已死」的感知延迟，注册竞态与 DeadObjectException 必须由调用方自己兜住。",
    ],
    sections: [
      {
        type: "p",
        text: "进程间通信的选择从来不是「哪个 API 顺手」，而是拷贝次数、身份可信度与生命周期管理的组合。Android 把这三件事压进一个字符设备：/dev/binder，应用层看到的 AIDL 接口、ServiceManager.getService、linkToDeath，最终都落到一次 ioctl(BINDER_WRITE_READ) 上。理解驱动做了什么，才能判断什么时候该换共享内存，什么时候该怀疑线程池而不是怀疑 binder 本身。反过来，如果只记住「binder 快、socket 慢」，遇到 TransactionTooLargeException 或线程池耗尽时就只能猜。下面按一次调用的路径拆开：驱动、句柄空间、AIDL 与线程、死亡通知，最后给出可复现的取证手段。还有一个常被忽略的维度是调用频率：控制面适合 binder，数据面高频传输应该让 binder 只做信令，把正文放进共享内存。如果目标进程的 binder 线程全部繁忙，事务会在驱动里排队，客户端主线程就停在 ioctl 上，这就是「binder 卡死」最常见的形态。",
      },
      {
        type: "h",
        text: "一次 transact 在内核里走了什么",
      },
      {
        type: "p",
        text: "客户端拿到的代理是 BpBinder，内部只有一个目标节点的 handle。transact 时 IPCThreadState 把 Parcel 写进线程私有的发送缓冲，用 BINDER_WRITE_READ 把「写请求 + 读回复」打包成一次 ioctl。驱动 copy_from_user 把数据从客户端用户态拷进内核页，再把这页挂到目标进程 mmap 出来的 binder 缓冲区上；目标线程被唤醒后直接从自己的映射里读，不再发生第二次拷贝。相比 socket 的内核缓冲加接收方拷贝，binder 省掉一次拷贝，也省掉一个中转守护进程。代价是数据必须经过驱动、单次事务大小受限，并且所有调用都要在 binder 协议里表达；一旦协议不匹配，错误会以 BR_FAILED_REPLY 或 DeadObjectException 的形式出现，而不是普通的读写失败。回复路径同样只发生一次拷贝：目标把结果写回内核页，驱动再把它挂回发起方的缓冲区。所以「一次拷贝」指的是单程，往返仍是两次内核中转，只是省掉了用户态与内核态之间的第二次复制。binder 驱动还会记录每个事务的目标节点与线程，debugfs 里的 stats 能看到失败与排队情况。",
      },
      {
        type: "p",
        text: "每个进程通过 mmap 把 1 MB 的内核页映射进用户态，这块区域同时承载「别人发给我的事务」和「我要发出去的事务」。因此 TransactionTooLargeException 的阈值不是「单次调用 1 MB」，而是整个进程共享 1 MB 再减去头部与偏移的开销（常见说法是 1 MB 减 8 KB，实际随内核与驱动版本略有差异）。大对象不要塞 Parcel：用文件描述符传 ashmem 或 memfd，或者把数据落到文件只传路径。binder 支持在事务里传 fd，驱动会在目标进程复制出新的 fd，这是传共享内存句柄的标准做法，也是相机、音视频链路绕开 1 MB 限制的方式。注意 fd 只是句柄，真正的生命周期由引用计数决定，任何一方提前 close 都会让另一方拿到失效的映射。判断是否超限不能只看 Parcel 的字段大小：binder 会为每个对象写 flat_binder_object 与偏移表，嵌套深、对象多的图比同样字节数的 byte[] 更贵。",
      },
      {
        type: "h",
        text: "ServiceManager 与句柄空间",
      },
      {
        type: "p",
        text: "handle 0 固定是 context manager，也就是 servicemanager 进程。服务启动时通过 ServiceManager.addService 把名字与 BpBinder 注册进去，客户端用 getService 或 checkService 拿到代理，前者找不到会抛异常，后者返回 null，这个差别在重连逻辑里很关键。AIDL 时代多了一层 android.os.IServiceManager，但语义没变：名字到 handle 的映射由 servicemanager 维护，访问控制由 SELinux 的 service_manager find 规则决定。于是「服务注册了但拿不到」通常不是 binder 坏了，而是 SELinux 拒绝了 find，或者服务根本没在 init.rc 里起来。系统里还并存 hwservicemanager 与 vndservicemanager，分别服务 HIDL 硬件抽象层与 vendor 进程，这是 Treble 之后句柄空间被拆开的直接结果。注册同名服务时后注册者会覆盖前者，system_server 重启后大量服务重新注册，客户端手里的旧 handle 不会自动指向新节点，因此重连必须重新 getService，而不是复用旧代理。",
      },
      {
        type: "h",
        text: "AIDL：代理、桩与线程池",
      },
      {
        type: "p",
        text: "aidl 文件编译后生成 Proxy 与 Stub：Proxy 把参数写进 Parcel、调用 transact(code)，Stub 在 onTransact 里按 code 分发并调用实现。in/out/inout 决定参数是单向写入、回写还是双向，直接决定一次调用的拷贝量与失败语义；大数组用 out 会在返回时再拷一次，能用 in 就不要写 inout。服务端默认最多 15 个工作线程，加上主线程共 16 个，驱动按需创建：收到事务且没有空闲线程时才 spawn，超过上限就排队。同步调用链 A→B→A 在双方线程都被占满时会死锁；oneway 虽然不等待返回，但缓冲区满时同样会失败或被阻塞，不能当可靠消息队列用。更隐蔽的是线程归属：AIDL 实现默认跑在 binder 线程池，@MainThread 只是注解，不会自动切线程，忘记 post 到主线程就会在错误线程碰 UI。AIDL 还会生成接口描述符校验，版本不匹配时 transact 直接失败，而不是把错误参数传进实现。如果服务端实现里再同步调用另一个服务，调用栈会跨进程叠加，延迟与死锁风险都会上升，这也是系统服务大量使用 oneway 与异步回调的原因。",
      },
      {
        type: "code",
        title: "AIDL 客户端：连接、死亡通知与失败兜底",
        language: "kotlin",
        code: `// IRemoteService.aidl
// interface IRemoteService { int ping(int value); }

class RemoteClient(private val context: Context) {
    private var service: IRemoteService? = null
    private val retry = Handler(Looper.getMainLooper())

    private val death = IBinder.DeathRecipient {
        service = null
        // 不在 binder 线程里做重连：线程池可能已被占满，交给主线程退避重试
        retry.postDelayed({ bind() }, 500)
    }

    fun bind() {
        val intent = Intent("com.example.REMOTE").setPackage("com.example.service")
        context.bindService(intent, object : ServiceConnection {
            override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
                val b = binder ?: return
                try {
                    // 先注册死亡通知，再检查存活，避免「注册前刚好死掉」的竞态
                    b.linkToDeath(death, 0)
                } catch (e: RemoteException) {
                    return
                }
                service = IRemoteService.Stub.asInterface(b)
            }

            override fun onServiceDisconnected(name: ComponentName?) {
                service = null
            }
        }, Context.BIND_AUTO_CREATE)
    }

    fun ping(v: Int): Int? = try {
        service?.ping(v)
    } catch (e: DeadObjectException) {
        service = null
        null
    } catch (e: RemoteException) {
        // 服务端抛出的业务异常也会以 RemoteException 形式回来
        null
    }
}`,
      },
      {
        type: "h",
        text: "死亡通知、重连与真实故障",
      },
      {
        type: "p",
        text: "死亡通知解决的是「对端进程没了，我的代理变成僵尸」：linkToDeath 把 BinderDeathRecipient 注册到驱动，目标进程退出时驱动发出 BR_DEAD_BINDER，客户端在 binder 线程回调 binderDied。它有三个现实限制：注册与对端死亡之间存在竞态，正确写法是先 linkToDeath 再检查 isBinderAlive 并重试；死亡通知不保证在你使用代理之前到达，所以每次跨进程调用仍要捕获 DeadObjectException；它只告诉你进程死了，不告诉你它为什么死。系统服务（相机、媒体、电话）的重连逻辑基本都是「linkToDeath、失败重试、指数退避」三件套，而不是指望通知本身把状态修好。还有一个容易犯的错：在 binderDied 里立刻同步调用 binder 重连，如果线程池已经被同类回调占满，重连会一直排队。另外，死亡通知在进程正常退出与被杀时都会触发，无法区分二者，业务上不要用它判断「用户主动退出」，它只适合做资源清理与重连触发。重连成功后要重新注册死亡通知，旧 recipient 不会自动迁移到新代理。",
      },
      {
        type: "table",
        headers: ["机制", "数据拷贝", "身份与生命周期", "适用场景"],
        rows: [
          ["Binder", "1 次（内核中转）", "内核持有 uid/pid，支持死亡通知", "系统服务、控制面调用"],
          ["Unix socket", "2 次", "SO_PEERCRED 自查，生命周期自己做", "数据流、native 守护进程"],
          ["共享内存（ashmem/memfd）", "0 次（映射后直接读写）", "无内建生命周期，需 fd 传递与同步", "大 buffer、音视频帧"],
          ["文件/管道", "多次", "依赖文件权限与锁", "日志、离线交换"],
          ["Binder（oneway）", "1 次（无回复）", "内核投递，不等待完成", "事件通知、状态广播"],
        ],
      },
      {
        type: "code",
        title: "定位跨进程调用的真实开销",
        language: "bash",
        code: `# 确认服务是否注册、进程是否还活着
adb shell service list | grep -i media
adb shell pidof com.example.service

# 跟踪一次 IPC（需要 debuggable 或 root）
adb shell am trace-ipc start --dump-file /data/local/tmp/ipc.trace
# ... 复现一次操作 ...
adb shell am trace-ipc stop

# 看某进程的 binder 映射大小与 binder 线程数量（root）
adb shell cat /proc/<pid>/maps | grep binder
adb shell ls /sys/kernel/debug/binder/proc/ 2>/dev/null | head`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "1 MB 是进程级预算，不是单次调用额度",
        text: "并发事务共享同一块 binder 映射区，一个大 Parcel 会把同进程其他调用一起拖下水，表现为「平时没事，压测时偶发 TransactionTooLargeException」。看到这个异常，先算这个进程同时有多少 binder 事务在飞、最大的那个有多大，再决定拆分、改 fd 还是换共享内存。另外要区分「事务太大」与「对象太多」：Parcel 里每个 Parcelable 都有头部与偏移开销，塞一万个小对象同样可能把预算撑爆。还要注意 binder 事务是按进程记账的，fd 泄漏、Parcel 未及时回收都会让可用预算长期偏低。",
      },
    ],
    interview: [
      {
        q: "Binder 为什么通常比 socket 快？",
        level: "高频",
        a: "关键在拷贝次数与路径长度：socket 要把数据从发送方用户态拷进内核、再从内核拷到接收方用户态，而 binder 只用驱动做一次 copy_from_user，接收方直接读自己映射的页。另一个差异是寻址：socket 需要协议、连接管理与端口约定，binder 用 handle 直接定位节点，服务发现交给 servicemanager。还有一个常被忽略的点是线程模型：binder 事务直接唤醒目标进程的 binder 线程，不需要额外守护进程转发。当然，binder 的协议开销、1 MB 限制与内核锁竞争也是真实成本，所以大数据量传输仍然应该走共享内存。",
      },
      {
        q: "1 MB 的限制具体限制的是什么？怎么绕过？",
        level: "高频",
        a: "限制来自每个进程 mmap 的 binder 缓冲区大小：内核为进程映射 1 MB，所有进出事务、偏移表、对象引用都从这块区域分配，所以并发大事务会互相挤占。单次事务超过剩余空间时，驱动返回失败，Java 层抛出 TransactionTooLargeException。绕过的原则是「不要用 binder 搬大数据」：传 ashmem/memfd 的 fd，让目标进程自己映射；传文件路径加偏移；把一次大调用拆成带序号的分片。相机预览、音频 track、大图片跨进程共享都采用 fd 方案，binder 只负责控制信令。",
      },
      {
        q: "oneway 调用能保证消息不丢、顺序正确吗？",
        level: "进阶",
        a: "oneway 只保证「不等待回复」，不保证可靠投递。驱动把它当作异步事务排队，调用方立即返回；如果目标缓冲区满，事务会失败，libbinder 可能阻塞等待或直接返回错误，取决于调用路径与版本。顺序上，同一线程发往同一节点的 oneway 事务通常按入队顺序处理，但跨线程、跨节点没有全局顺序。因此 oneway 适合「高频但可丢」的信号，例如传感器事件、UI 刷新通知；涉及状态变更的调用必须用同步事务并处理 RemoteException，或者自己做序号与重传。",
      },
      {
        q: "linkToDeath 注册成功就一定能收到死亡回调吗？",
        level: "进阶",
        a: "不能。注册与对端退出之间天然存在竞态：如果对端在 linkToDeath 之前已经死亡，linkToDeath 会抛 DeadObjectException；如果刚注册完对端就死，通知会异步到达，期间代理已经不可用。正确做法是注册后立刻检查 isBinderAlive，并在每次调用时捕获 DeadObjectException，把「通知」当作加速感知的手段而不是唯一状态源。另外回调运行在 binder 线程，不能在里面做重连或阻塞操作，否则会占死线程池。",
      },
      {
        q: "设计一个高频跨进程日志通道，怎么避免 binder 成为瓶颈？",
        level: "系统",
        a: "控制面与数据面分开：binder 只传「buffer 就绪」这类小信令，日志正文写进 ashmem 环形缓冲，通过 fd 传递让消费端直接映射读取。生产者用无锁或单生产者单消费者队列写入，配合序号与丢弃策略，避免写满时阻塞业务线程；消费端按序号消费，落后太多就跳读并标记丢失。若必须用 binder，至少把 oneway 与批量合并结合起来，降低每秒事务数，并监控 binder 线程池占用。最后要有背压与采样策略，否则再快的通道也会被日志量淹没。",
      },
      {
        q: "服务端 binder 线程池被打满，通常是什么原因？怎么排查？",
        level: "系统",
        a: "常见原因是在 binder 线程里做长耗时操作：同步 IO、等锁、调用另一个同步服务、处理大 Parcel，导致 16 个线程全被占住，新事务只能排队。表现是客户端大面积超时或 ANR，而服务端 CPU 不一定高。排查时先抓服务端线程栈，看 binder 线程卡在哪个调用；再看是否形成 A→B→A 的同步环；最后用 trace 确认事务量是否突增。修复方向是把长任务丢到自有工作队列、对下游调用加超时、拆分粗粒度接口，并避免在 binder 线程里做重试与退避。",
      },
    ],
    quiz: [
      {
        q: "TransactionTooLargeException 的根因更准确的说法是？",
        options: [
          "进程的 binder 映射区被并发事务共同占满，单次事务无法再分配空间",
          "AIDL 接口方法参数超过 10 个",
          "服务端 binder 线程数不足",
          "单次 Parcel 超过 1 MB",
        ],
        answer: 0,
        explanation:
          "1 MB 是进程级 mmap 区域，所有进出事务与偏移共享。单次事务看起来不大，但并发或常驻的大事务会把预算耗尽；线程数不足导致的是排队与超时，不是这个异常。",
      },
      {
        q: "handle 0 在 binder 中代表什么？",
        options: [
          "system_server",
          "一个无效句柄",
          "当前进程自己",
          "servicemanager（context manager）",
        ],
        answer: 3,
        explanation:
          "handle 0 固定指向 context manager，即 servicemanager。所有服务注册与查找都先经过它，因此 SELinux 的 service_manager find 规则决定了客户端能否拿到目标服务。",
      },
      {
        q: "关于 oneway 调用，下面哪句是对的？",
        options: [
          "它保证消息一定送达且顺序全局一致",
          "它不等待返回，缓冲区满时仍可能失败或被阻塞",
          "它会自动把大数据拆成多个事务",
          "它只能用于系统应用",
        ],
        answer: 1,
        explanation:
          "oneway 的语义是异步、无回复，不是可靠队列。它不会自动分片，也不保证跨线程的全局顺序；缓冲区满时同样会失败。",
      },
    ],
  },
  {
    id: "ams-activity",
    domainId: "framework",
    module: "启动与 IPC",
    title: "AMS 与 ActivityThread：一次 startActivity 的完整往返",
    subtitle: "从进程 fork、bindApplication 到 ClientTransaction，最后落到 WindowManager。",
    minutes: 45,
    difficulty: 3,
    tags: ["AMS", "ATMS", "ActivityThread", "任务栈", "launchMode"],
    keyPoints: [
      "AMS 管进程、uid、oom 与广播，ATMS 管 Activity、Task 与显示区域，二者都在 system_server 里但职责已拆分。",
      "应用进程由 Zygote fork，入口是 ActivityThread.main；attachApplication 之后先 bindApplication，ContentProvider 早于 Application.onCreate。",
      "Activity 启动由 ClientTransaction 驱动：LaunchActivityItem 与 ResumeActivityItem 在应用主线程执行，onResume 之后才 addView 触发首帧。",
      "任务栈由 Task 与 ActivityRecord 描述，launchMode、taskAffinity 与 Intent flag 共同决定复用、清栈与新任务。",
      "多数「启动白屏/黑屏」不是 Activity 没创建，而是窗口没完成 relayout 或首帧没提交；ANR 则要看主线程是否被输入分发或同步 binder 卡住。",
    ],
    sections: [
      {
        type: "p",
        text: "startActivity 看起来只是一行调用，实际跨越两个进程、数次 binder 往返和一次完整的窗口创建。system_server 侧负责「决定启动什么、在哪个任务里启动」，应用进程侧负责「把 Activity 创建出来并画出第一帧」。这条往返里任何一段变慢或失败，用户看到的现象都不同：没反应、白屏、黑屏、闪退，或者界面出来了但点不动。把「谁在等谁」画清楚，才能区分是调度问题、生命周期问题还是窗口问题，而不是把所有启动异常都归咎于「手机卡」。先看生命周期与窗口，再谈优化，顺序反了会把时间浪费在无关的火焰图上。这三类现象对应三段不同的证据：生命周期看 dumpsys activity，窗口看 dumpsys window，耗时看 am_activity_launch_time 与 gfxinfo，先分清层次再看代码。",
      },
      {
        type: "h",
        text: "进程不是被「启动」，而是被 fork 出来",
      },
      {
        type: "p",
        text: "ATMS 解析 Intent 之后发现目标进程不存在，调用 ProcessList.startProcessLocked：组装 uid、gid、nice 值、runtime flags、targetSdk 等参数，通过 ZygoteProcess 往 /dev/socket/zygote 写一串以空格分隔的 argv。Zygote fork 出子进程，子进程在 RuntimeInit 里重定向标准输出、安装默认异常处理器，然后反射调用 ActivityThread.main。真正的「应用初始化」发生在 main 之后：attach 把 IApplicationThread 代理交给 AMS，AMS 再回调 bindApplication，把 ApplicationInfo、provider 列表、进程级配置一次性下发。如果目标进程已经存在，则跳过 fork，直接 attach 并复用，这也是多进程应用里「为什么我的 Application 只初始化了一次」的原因——它本来就是同一个进程。ProcessList 还会按组件类型设置 oom_adj 与进程组，前台、可见、服务、缓存进程的回收优先级不同；如果目标进程正处于 cached 状态，系统可能先杀它再 fork，表现为启动比预期慢。",
      },
      {
        type: "p",
        text: "bindApplication 的顺序值得记住：先创建 LoadedApk 与 ClassLoader，再建 Instrumentation，然后 makeApplication 并回调 Application.onCreate；而 ContentProvider 的 installContentProviders 与 onCreate 发生在 Application.onCreate 之前。这解释了一个常见困惑：为什么 Application 里的静态变量在 ContentProvider 中还是 null——因为 provider 先跑。也解释了为什么跨进程初始化逻辑放在 provider 里能保证「进程一启动就执行」，而放在 Application 里可能被厂商的启动优化延迟。代价是 provider 会拖慢每一次进程启动，且它的异常会直接变成进程崩溃，所以只应该放真正必须最早的逻辑。因此进程启动耗时的优化，往往从 provider 与 Application 的初始化清单开始，而不是从 Activity 布局开始。bindApplication 还会下发 Configuration、兼容性信息与调试标记；如果应用声明了 debuggable 或 profileable，系统会在这里打开对应开关，这也是 debug 包的启动耗时不能直接代表线上表现的原因。",
      },
      {
        type: "h",
        text: "Activity 启动：从 ClientTransaction 到第一帧",
      },
      {
        type: "p",
        text: "ATMS 在 system_server 侧创建 ActivityRecord 与 Task，把启动参数封进 ClientTransaction，里面通常包含 LaunchActivityItem 与 ResumeActivityItem，通过 IApplicationThread.scheduleTransaction 发回应用进程。应用主线程的 TransactionExecutor 依次执行这些 item：performLaunchActivity 负责 attach、创建 Application 上下文、调用 onCreate/onStart，handleResumeActivity 调用 onResume，随后 WindowManagerImpl.addView 把 DecorView 交给 ViewRootImpl，setView 触发第一次 requestLayout，经 Choreographer 的 traversal 回调走 measure/layout/draw，并向 WMS 申请 Surface。到 surface 首次 queueBuffer，启动窗口才被移除。所以「onResume 打完日志」并不等于用户看到了界面，中间还隔着一次窗口 relayout 与一次合成。同一进程内启动时，这条链少了 fork 与 attachApplication，但 relayout 与首帧一步不少。如果 Activity 声明了独立进程，ATMS 会先为它创建新进程，再走一遍 attachApplication；跨进程启动的延迟通常比同进程高一个数量级，首帧也会更晚。",
      },
      {
        type: "code",
        title: "应用进程入口与启动事务的落点",
        language: "java",
        code: `// 应用进程入口（省略参数处理与异常兜底）
public static void main(String[] args) {
    Looper.prepareMainLooper();
    ActivityThread thread = new ActivityThread();
    // attach 内部通过 IActivityManager.attachApplication 把 IApplicationThread 交给 system_server
    thread.attach(false, startSeq);
    Looper.loop();
}

// system_server 侧：ATMS 把启动请求打包成 ClientTransaction
// realStartActivityLocked -> app.getThread().scheduleTransaction(clientTransaction)
//   其中包含 LaunchActivityItem（performLaunchActivity）与 ResumeActivityItem
//
// 应用侧 TransactionExecutor 依次执行：
//   handleLaunchActivity -> performLaunchActivity -> Activity.onCreate / onStart
//   handleResumeActivity  -> Activity.onResume -> wm.addView(decorView)
//   ViewRootImpl.setView  -> requestLayout -> Choreographer -> performTraversals`,
      },
      {
        type: "p",
        text: "任务与栈由 Task、ActivityRecord 和 Intent 的 flag 共同描述。standard 每次新建实例压入当前任务；singleTop 只在栈顶复用；singleTask 会在目标 taskAffinity 的任务里复用并清掉其上的实例；singleInstance 独占一个任务。FLAG_ACTIVITY_NEW_TASK 寻找或创建任务，CLEAR_TOP 清栈，FLAG_ACTIVITY_SINGLE_TOP 与 launchMode 叠加时以更严格者为准。Android 10 之后后台启动 Activity 受到严格限制，Android 14 又收紧了 PendingIntent 的隐式启动，很多「通知点不开」的问题其实是 BAL 被拦，而不是 Intent 写错。排查这类问题时，先看 logcat 里有没有 background activity launch 的拒绝记录，再去怀疑任务栈配置。另外，launchMode 的复用判断发生在 ATMS 解析阶段，和 component、data、flag 都相关；同一个 Activity 用不同 data 启动，可能被判定为不同的 ActivityRecord，看起来像「singleTask 失效」。判断依据是 dumpsys activity 里任务的 taskAffinity 与 ActivityRecord 的 Intent 是否一致，而不是只看 launchMode 声明。",
      },
      {
        type: "table",
        headers: ["launchMode", "复用规则", "任务栈行为", "onNewIntent", "典型场景"],
        rows: [
          ["standard", "从不复用，每次新建", "压入调用方所在任务", "不回调", "详情页、内容页"],
          ["singleTop", "仅栈顶实例复用", "仍在原任务", "栈顶复用时回调", "通知点击、搜索框"],
          ["singleTask", "任务内唯一，清掉其上实例", "切换到目标 affinity 的任务", "复用时回调", "首页、扫码入口"],
          ["singleInstance", "全系统唯一，独占任务", "单独任务，不允许其他 Activity 进入", "复用时回调", "来电界面、独立播放器"],
        ],
      },
      {
        type: "h",
        text: "生命周期、状态保存与失败模式",
      },
      {
        type: "p",
        text: "配置变更（旋转、语言、字体缩放）默认销毁重建 Activity；声明 android:configChanges 可以拦截部分变更，但只是把「重建」换成「自己处理」，并不减少复杂度。Android P 起 onSaveInstanceState 被移到 onStop 之后调用，因此它不再适合保存「必须赶在 onPause 前落盘」的状态，好处是切换更流畅。进程被后台杀死后重建，系统只保证恢复 View 层级状态与 Bundle，静态变量、单例、未持久化的数据都会消失，这也是「回来之后页面空白」的最常见原因。Bundle 还受 binder 事务大小限制，塞大对象会直接抛 TransactionTooLargeException，正确做法是只存 id 与轻量状态，重内容从数据库或文件恢复。另外，多进程应用里每个进程都有自己的 Application，静态单例不跨进程共享，跨进程状态必须靠数据库、文件或 binder 传递。View 状态也有前提：只有带 id 的 View 才会自动保存，动态创建的 View 需要手动处理；RecyclerView 的滚动位置若不通过 LayoutManager 的 state 保存，重建后会回到顶部。onTrimMemory 与 onLowMemory 是内存压力信号，但回调时机依赖系统策略，不能当作精确的预算。",
      },
      {
        type: "p",
        text: "ANR 的判定发生在 system_server：输入事件 5 秒内没有完成分发、前台广播 10 秒（后台 60 秒）没有处理完、服务启动 20 秒没有完成，都会触发。真正的根因通常在应用主线程：同步 binder 调用等待服务端、主线程做磁盘 IO、锁竞争、WebView 初始化。trace 文件在 /data/anr 下，抓的是 ANR 时刻所有线程栈，要结合「主线程卡在哪一行」与「当时在等哪个 binder 对端」一起看，而不是只看主线程。如果主线程停在 native 方法，还要看是 GC、文件系统还是 Surface 分配，单看 Java 栈会得出错误结论。ANR 日志里的 CPU 使用率与主线程栈同样重要，CPU 满载与 IO 等待指向完全不同的修复方向。排查顺序应是主线程状态、CPU 与 IO、最后才是 binder 对端。如果 traces 里主线程正常，还要看 binder 线程与 RenderThread：有时是 Surface 分配卡在 GPU 驱动，主线程只是被间接拖住。",
      },
      {
        type: "code",
        title: "复现与取证：启动耗时、任务栈、ANR",
        language: "bash",
        code: `# -W 等待启动完成，输出 ThisTime / TotalTime / WaitTime
adb shell am start -W -n com.example.app/.MainActivity

# 看当前任务栈与 ActivityRecord 状态
adb shell dumpsys activity activities | grep -E "Task|Hist|ResumedActivity"

# 启动相关事件（am_ 前缀）与 ANR 记录
adb logcat -b events -v time | grep -E "am_activity_launch_time|am_anr|am_proc_start"
adb shell ls /data/anr 2>/dev/null

# 直接看某个进程的 Activity 与进程记录
adb shell dumpsys activity processes | grep -A 5 com.example.app`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "startActivity 返回不代表界面已经可见",
        text: "am start -W 的 TotalTime 覆盖到首帧提交，但普通 startActivity 只是把请求交给 system_server 就返回。真正的「可见」需要等 relayout 完成、Surface 有 buffer、SurfaceFlinger 完成一次合成。做启动优化时如果只测 startActivity 的耗时，很容易把窗口与首帧的成本漏掉，最后得到「代码已经很快但用户仍觉得慢」的结论。占位与内容不一致，反而会让用户觉得更慢。首帧时间也应以 SurfaceFlinger 的 present 时间为准，而不是应用自己打点。这也是为什么启动优化经常要先统一启动窗口的视觉，再做内容的首帧，否则测出来的数字和用户感知对不上。",
      },
    ],
    interview: [
      {
        q: "AMS 与 ATMS 为什么要拆开？",
        level: "高频",
        a: "AMT 历史上是一个巨大的类，同时管进程、oom adj、广播、ContentProvider、Activity 与任务栈，锁竞争和职责耦合都很严重。Android 10 把 Activity 与任务栈相关的能力拆到 ActivityTaskManagerService，AMT 保留进程与组件调度，二者通过 LocalService 互相调用。拆分后 Activity 启动路径的锁粒度更细，也让 WindowManager 与 ATMS 的协作边界更清晰。面试里能说清「AMS 管进程与 uid，ATMS 管 Activity 与 Task」以及它们同处 system_server，基本就够了。",
      },
      {
        q: "应用进程启动时，ContentProvider 和 Application.onCreate 谁先执行？为什么？",
        level: "高频",
        a: "ContentProvider 先。bindApplication 里先 installContentProviders，逐个调用 provider 的 onCreate，然后才 makeApplication 并回调 Application.onCreate。这样设计是为了让 provider 在任何人访问之前完成注册，也保证了跨进程 provider 的初始化先于业务代码。副作用是 provider 里的代码会拖慢进程启动，且此时 Application 的成员还没初始化；把重逻辑塞进 provider 是常见的启动性能陷阱。",
      },
      {
        q: "singleTask 和 singleInstance 的区别是什么？",
        level: "进阶",
        a: "两者都保证实例唯一，但任务栈语义不同。singleTask 的 Activity 待在以 taskAffinity 命名的任务里，同任务可以有其它 Activity 压在上面，再次启动时会清掉其上的实例。singleInstance 的 Activity 独占一个任务，系统不允许其他 Activity 进入该任务，后续启动会落到别的任务。它还会影响返回栈与最近任务列表的表现，除非有明确的多窗口或独立任务需求，一般不建议使用。",
      },
      {
        q: "为什么 onSaveInstanceState 在 Android P 之后放到 onStop 之后？",
        level: "进阶",
        a: "P 之前它在 onPause 之后、onStop 之前调用，意味着应用在还有可见性时就要做状态序列化，拖慢了切换到下一个 Activity 的速度。P 把它移到 onStop 之后，让 onPause/onStop 更快返回，改善切换流畅度。代价是某些「在 onPause 里保存、在 onStop 后仍要读」的旧代码会拿到过期状态，需要改成在 onStop 或更晚保存。对开发者而言，它仍然只适合保存轻量 UI 状态，不适合持久化业务数据。",
      },
      {
        q: "从点击图标到首帧，这条链路上最可能出问题的三个点是什么？",
        level: "系统",
        a: "第一是进程创建与 bindApplication：ContentProvider 初始化、 dex2oat 未完成、Application.onCreate 里的同步初始化都会拉长这段时间。第二是 Activity 创建与窗口 relayout：布局层级过深、主题导致启动窗口与真实界面不一致、View 构造里做 IO。第三是首帧绘制与合成：RenderThread 上的 shader 编译、大图解码、SurfaceFlinger 排队。定位时要按 boot_progress、am_activity_launch_time、gfxinfo 三段分别量，而不是笼统地说「启动慢」。",
      },
      {
        q: "应用在后台被杀死后重建，哪些状态一定丢失？怎么设计恢复？",
        level: "系统",
        a: "静态变量、单例、内存缓存、未写入磁盘的数据库事务都会丢失，系统只保证 View 层级状态和 onSaveInstanceState 写入的 Bundle（且受 binder 事务大小限制）。设计上要把「界面瞬时状态」放 Bundle 或 SavedStateHandle，把「业务状态」持久化到数据库或文件，并用 ViewModel 在配置变更时存活。恢复时还要考虑进程被杀时用户可能已经离开该页面，避免重建后强行把用户拉回旧界面。",
      },
    ],
    quiz: [
      {
        q: "应用进程被创建后，下面哪个回调最早执行？",
        options: [
          "Application.onCreate",
          "ContentProvider.onCreate",
          "Activity.onCreate",
          "Activity.onResume",
        ],
        answer: 1,
        explanation:
          "bindApplication 先安装 ContentProvider 并回调其 onCreate，再创建 Application 并回调 onCreate，最后才通过 ClientTransaction 启动 Activity。因此 provider 里访问 Application 成员常常拿到未初始化值。",
      },
      {
        q: "singleTask 启动一个已存在的 Activity 时，系统会怎么做？",
        options: [
          "总是新建一个任务",
          "直接拒绝启动",
          "在栈顶新建一个实例",
          "复用已有实例并清掉它上面的 Activity，然后回调 onNewIntent",
        ],
        answer: 3,
        explanation:
          "singleTask 保证任务内唯一：找到目标实例后清除其上的 Activity，把 Intent 通过 onNewIntent 送达，并触发 onRestart/onStart/onResume。新建实例是 standard 的行为。",
      },
      {
        q: "「Activity 已创建但屏幕黑屏」最应该先查什么？",
        options: [
          "是否使用了 Room 数据库",
          "应用是否申请了 CAMERA 权限",
          "窗口是否完成 relayout 并拿到可用 Surface，首帧是否提交",
          "是否设置了 launcher 图标",
        ],
        answer: 2,
        explanation:
          "Activity 创建只代表生命周期跑到了 onResume，界面可见还依赖 addView、relayout、Surface 分配与首帧绘制。黑屏优先查窗口与 Surface 状态，再看绘制是否被异常打断。",
      },
    ],
  },
  {
    id: "wms-surface-input",
    domainId: "framework",
    module: "启动与 IPC",
    title: "WMS、Surface 与 Input：窗口为什么能看、能点",
    subtitle: "窗口不是 View，Surface 不是画布，输入也不是「直接发给应用」。",
    minutes: 43,
    difficulty: 3,
    tags: ["WindowManager", "Surface", "InputDispatcher", "SurfaceView", "ANR"],
    keyPoints: [
      "WMS 决定窗口的层级、位置、可见性与输入区域，真正持有 Surface 的是应用进程，二者通过 WindowToken 与 WindowState 对齐。",
      "ViewRootImpl.setView 之后，requestLayout 触发 traversal，经 relayoutWindow 向 WMS 申请 Surface，再由 HWUI 把绘制结果提交给 BufferQueue。",
      "输入事件由 InputReader 采集、InputDispatcher 按窗口的 touchable region 与焦点派发，经 InputChannel 到应用主线程，超过 5 秒未完成即 ANR。",
      "SurfaceView 拥有独立图层，TextureView 把内容合成进应用自己的 buffer，前者省内存但有层级限制，后者灵活但多一次拷贝与延迟。",
      "黑屏、WindowLeaked、点击无响应分别对应 Surface/relayout、窗口移除、输入区域与主线程阻塞，要用 dumpsys window 与 dumpsys input 分层定位。",
    ],
    sections: [
      {
        type: "p",
        text: "很多人把 WindowManager 当成「显示 View 的工具」，但它真正管理的是 Surface 的层级、位置与输入区域。View 只是应用进程里的一棵对象树，WMS 看不到这棵树，只看到窗口：一个带 token、有 Z 序、有 touchable region 的矩形。把「窗口」「Surface」「View」这三个概念分开，窗口相关的黑屏、错位、点不动才能各归其位。更进一步说，窗口是权限与策略的载体，Surface 是像素的载体，View 只是内容的生产者，三者由 ViewRootImpl 串起来，又分别由 WMS、SurfaceFlinger 与应用进程负责。把这三层的责任边界记住，排查时就不会一上来就怀疑 SurfaceFlinger，也不会把生命周期问题当成窗口问题。窗口问题的排查顺序也应该是先生命周期、再窗口、最后合成，而不是从最底层开始猜。还有一个常被忽略的角色是 InsetsController 与系统栏：状态栏、导航栏、刘海区域由系统窗口与应用窗口共同协商，窗口坐标算错时，触摸命中也会跟着偏。",
      },
      {
        type: "h",
        text: "窗口、token 与 Surface 的归属",
      },
      {
        type: "p",
        text: "每个窗口在 WMS 里对应一个 WindowState，同一类窗口共享 WindowToken。Activity 的窗口 token 来自 ActivityRecord，所以「没有有效 token 就不能 addView」是系统窗口与普通窗口的分界线。addWindow 时 WMS 校验 type 与权限：TYPE_APPLICATION_OVERLAY 需要 SYSTEM_ALERT_WINDOW 且用户授权，TYPE_SYSTEM_ALERT 之类的老类型在 Android 8 之后对普通应用关闭。窗口的 Z 序、是否可获得焦点、是否触摸模态，都由 LayoutParams 与 WMS 的策略共同决定。token 失效通常发生在 Activity 已经 destroy 之后，这时再 addView 会抛 BadTokenException，而不是静默失败。token 还承担生命周期绑定：Activity 的 token 失效时，WMS 会连带移除它名下的所有子窗口，所以「Activity 退了但悬浮窗还在」通常是因为悬浮窗用了 application context 或系统窗口类型，而不是 token 泄漏。系统窗口的数量与类型还受厂商策略限制，滥用 overlay 会被系统或安全软件拦截。",
      },
      {
        type: "p",
        text: "应用侧从 WindowManagerImpl.addView 开始，创建 ViewRootImpl 并 setView。setView 里 requestLayout 只是给 ViewRootImpl 打上「需要 traversal」的标记，真正的遍历发生在下一个 vsync：Choreographer 的 CALLBACK_TRAVERSAL 里执行 performTraversals，先 measure/layout，再通过 IWindowSession.relayout 把窗口参数与期望尺寸交给 WMS。WMS.relayoutWindow 计算最终 frame、处理 inset 与裁切，创建或更新 SurfaceControl，并把 Surface 返回给应用。应用随后用 HWUI 把 DisplayList 画进这块 buffer，queueBuffer 之后 SurfaceFlinger 才能合成。因此「View 画完了」与「屏幕上出现了」之间还隔着一次 relayout 与一次合成，任何一步失败都会表现为黑屏或旧帧。relayout 是同步 binder 调用，WMS 在 system_server 里计算布局；如果 WMS 正忙（大量窗口更新、动画、转屏），应用的主线程会卡在 relayout 上，表现为「滑动掉帧但 CPU 不高」。这也是为什么窗口动画期间要尽量避免频繁改布局：每一次 relayout 都是一次跨进程同步调用。SurfaceControl 的层级由 WMS 组织，应用只能改自己窗口内的内容，不能直接调整与其他应用的 Z 序。",
      },
      {
        type: "code",
        title: "一个不抢焦点但仍可触摸的悬浮窗",
        language: "java",
        code: `// 需要 SYSTEM_ALERT_WINDOW 权限，并且用户在设置里授予
WindowManager.LayoutParams lp = new WindowManager.LayoutParams(
        WindowManager.LayoutParams.MATCH_PARENT,
        WindowManager.LayoutParams.WRAP_CONTENT,
        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        // NOT_FOCUSABLE：不抢输入法焦点，也不接收按键；
        // 但没有 NOT_TOUCHABLE，所以触摸仍然会派发到这个窗口
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
        PixelFormat.TRANSLUCENT);

lp.gravity = Gravity.TOP | Gravity.START;
lp.y = statusBarHeight;
windowManager.addView(overlayView, lp);

// 若同时加上 FLAG_NOT_TOUCHABLE，窗口就只剩显示能力，点击会穿透到下层
// 若使用 TYPE_APPLICATION_OVERLAY 之外的类型，addView 会直接抛 BadTokenException`,
      },
      {
        type: "h",
        text: "输入：从 /dev/input 到 onTouchEvent",
      },
      {
        type: "p",
        text: "InputReader 线程通过 EventHub 用 epoll 监听 /dev/input 下的设备节点，把原始 evdev 事件翻译成 KeyEvent、MotionEvent，并按设备能力做分类与校准。InputDispatcher 拿到事件后并不「广播」，而是查 WMS 维护的 input window 列表：谁有焦点、谁在触点范围内、Z 序谁更高、是否 touch modal。命中之后，事件经 InputChannel（socketpair）送到应用进程，由 ViewRootImpl 的 WindowInputEventReceiver 在主线程 Looper 上读取并 dispatch，最终走到 DecorView 与具体的 View。所以「点击没反应」既可能是窗口没被命中，也可能是命中了但主线程没空处理。InputDispatcher 还会做焦点保持：窗口被移除或不可见时会先发 cancel 再重新找目标，应用可能收到 ACTION_CANCEL 而不是 ACTION_UP，这就是「滑动中弹窗导致手势中断」的机制。如果触摸区域被裁切，事件会落到下层窗口，表现是「点到了但响应的是别的界面」。",
      },
      {
        type: "p",
        text: "这条链路有几个容易忽略的细节。事件会按 vsync 批量投递与合并，move 事件在高频采样下会被压缩，所以 onTouchEvent 收到的点不一定等于硬件采样点。InputDispatcher 发出事件后会等应用回 finish 信号，5 秒内没等到就判定输入 ANR，并 dump 出「当前焦点窗口 + 未完成事件」；这也是为什么主线程里一次同步 binder 调用就能让整屏点不动。触摸模态窗口（FLAG_NOT_TOUCH_MODAL 未设置）会吞掉窗口外的点击，悬浮窗「点外面没反应」通常就是它。系统手势区域还会通过 exclusion rect 与应用协商，导航栏附近的滑动经常先被系统消费。输入事件的 timestamps 来自内核，与应用侧 SystemTime.uptimeMillis 同源，做端到端延迟分析时可以直接相减，但要注意 vsync 对齐带来的批量偏移。这也是同一个手势在不同设备上采样点数量不同的原因。如果应用在 onTouchEvent 里做耗时操作，后续事件会排队，滑动会表现为「越滑越落后」。",
      },
      {
        type: "table",
        headers: ["方案", "Surface 归属", "优势", "限制"],
        rows: [
          ["SurfaceView", "独立图层，由 SurfaceFlinger 单独合成", "省内存、适合视频/相机预览", "层级与裁切受限，变换与圆角处理麻烦"],
          ["TextureView", "应用窗口的 buffer，经 SurfaceTexture 合成", "支持动画、变换、圆角", "多一次拷贝，内存与延迟更高，需要硬件加速"],
          ["GLSurfaceView", "独立 Surface + 自有 GL 线程", "渲染循环可控，适合 OpenGL", "与 View 体系交互弱，生命周期要自己管"],
          ["VideoView / MediaCodec", "应用窗口 buffer 或独立图层", "解码器直接输出，兼容性好", "受 View 绘制链路影响，HDR/DRM 支持有限"],
        ],
      },
      {
        type: "h",
        text: "把窗口问题定位到具体一层",
      },
      {
        type: "p",
        text: "「黑屏」至少有三种：Activity 没走到 onResume（生命周期问题）、走到了但 relayout 失败或 Surface 尺寸为 0（窗口问题）、Surface 有内容但合成没跟上（SurfaceFlinger 或 GPU 问题）。「点不动」也分三种：窗口不可触摸（FLAG_NOT_TOUCHABLE 或 touchable region 为空）、窗口没有焦点导致按键不到、主线程被阻塞导致输入超时。「WindowLeaked」则是 Activity 已销毁但窗口没 remove，dumpsys window 里能看到残留的 WindowState 与它的 token。先判断属于哪一层，再决定看生命周期、窗口 dump 还是 traces，而不是把 dumpsys 全量贴出来碰运气。窗口层级 dump 还能看出 Z 序与父子关系，对「被盖住」类问题尤其有效；如果连图层都不存在，再多的布局分析也没有意义。排查顺序建议从「窗口是否存在」到「是否有 Surface」再到「是否收到输入」，逐层排除，而不是并行怀疑所有层。WindowLeaked 的日志会带上 Activity 与窗口 token，顺着 token 能找到未 remove 的 addView 调用点。如果 dumpsys window 显示窗口可见、frame 正常、Surface 也存在，但用户仍说黑屏，就要怀疑 buffer 全是透明或内容没画：用 screencap 与图层 dump 对照，能快速区分「没画」与「没合成」。",
      },
      {
        type: "list",
        items: [
          "dumpsys window 看 mHasSurface、isVisible 与 frame，确认窗口是否真的创建并完成布局",
          "dumpsys input 看 FocusedWindow 与 PendingEvent，确认事件有没有目标、卡在谁那里",
          "dumpsys SurfaceFlinger --list 确认图层存在，排除「有窗口但没有 Surface」",
          "gfxinfo 看首帧与掉帧，区分是应用绘制慢还是合成慢",
          "traces 与 ANR 日志看主线程是否被 binder、IO 或锁阻塞，避免误判为窗口问题",
          "screencap 与图层 dump 对照，区分「内容没画」与「画了没合成」两种黑屏",
        ],
      },
      {
        type: "code",
        title: "分层取证：窗口、输入与图层",
        language: "bash",
        code: `# 窗口状态：是否有 Surface、是否可见、frame 与 touchable region
adb shell dumpsys window windows | grep -E "Window #|mHasSurface|isVisible|mFrame|touchable"

# 当前焦点窗口与输入派发状态
adb shell dumpsys input | grep -E -A 6 "FocusedWindow|PendingEvent"

# SurfaceFlinger 里的图层，确认应用的 Surface 是否真的存在
adb shell dumpsys SurfaceFlinger --list | grep com.example.app

# 屏幕尺寸与密度，排查「布局按错的尺寸算」
adb shell wm size; adb shell wm density`,
      },
      {
        type: "callout",
        tone: "tip",
        title: "requestLayout 不是立刻重绘",
        text: "它只是把 ViewRootImpl 标记为「需要 traversal」，真正的 measure/layout/draw 要等下一个 vsync 的 Choreographer 回调。在 traversal 过程中再次 requestLayout 会被安排到下一帧，invalidate 则只重绘不重新测量。理解这一点，才不会在 onDraw 里改布局然后困惑「为什么没生效」，也不会把「改了属性要等一帧」误判成卡顿。同理，invalidate 只影响绘制，不会触发重新测量，改 LayoutParams 必须走 requestLayout，两者混用是很多「布局不更新」问题的来源。理解 Choreographer 的调度，才能解释为什么同一段布局代码在不同负载下耗时差很多。",
      },
    ],
    interview: [
      {
        q: "Window、View、Surface 三者的关系是什么？",
        level: "高频",
        a: "View 是应用进程里的 UI 对象，组成一棵树；Window 是 WMS 管理的一个层级单位，对应 WindowState 与 WindowToken，描述位置、Z 序、焦点与输入区域；Surface 是真正承载像素的缓冲区，由应用进程持有并通过 BufferQueue 提交给 SurfaceFlinger。ViewRootImpl 把三者串起来：它把 DecorView 挂到窗口上，向 WMS 申请 Surface，再把 View 树的绘制结果画进 Surface。所以「窗口」是管理概念，「Surface」是内存概念，「View」是视图概念。",
      },
      {
        q: "为什么 addView 会抛 BadTokenException？",
        level: "高频",
        a: "WMS 要求每个窗口挂在一个有效的 WindowToken 上，token 代表「这块屏幕区域归谁管理」。Activity 的窗口 token 来自 ActivityRecord，Dialog 与 PopupWindow 必须使用所属 Activity 的 token；如果在 Activity 尚未 attach 或已经 destroy 之后添加，token 无效或已失效，就会抛 BadTokenException。系统窗口（如 TYPE_APPLICATION_OVERLAY）走另一套校验，需要权限而不是 Activity token。常见修复是等 onResume 之后再 show，或在 dismiss 时确保主线程与生命周期状态一致。",
      },
      {
        q: "FLAG_NOT_FOCUSABLE 和 FLAG_NOT_TOUCHABLE 有什么区别？",
        level: "进阶",
        a: "NOT_FOCUSABLE 让窗口不参与焦点竞争：不接收按键、不弹输入法、不影响下层窗口的焦点，但触摸仍然可以命中它。NOT_TOUCHABLE 则把窗口从输入目标里摘掉，触摸会穿透到下层窗口。悬浮球、歌词窗通常用 NOT_FOCUSABLE 保留点击；纯展示的 overlay 才叠加 NOT_TOUCHABLE。两者都不改变窗口的可见性与 Z 序，只影响输入策略。",
      },
      {
        q: "输入事件从硬件到 onTouchEvent 经过了哪些线程？",
        level: "进阶",
        a: "InputReader 线程从 evdev 读事件并做分类、校准、批处理；InputDispatcher 线程按窗口信息决定目标并写入 InputChannel；应用进程的主线程通过 Looper 上的 InputEventReceiver 读出事件，再经 ViewRootImpl 分发给 View 树。也就是说至少有三次线程切换与一次 socketpair 传输。主线程被阻塞时，InputDispatcher 等不到 finish 回执，5 秒后触发输入 ANR。这也是「为什么主线程不能做耗时操作」在系统层面的直接体现。",
      },
      {
        q: "SurfaceView 为什么会有「黑边」或「层级错乱」？",
        level: "系统",
        a: "SurfaceView 的内容在独立图层上，默认位于应用窗口之下，通过窗口上的透明洞露出，因此它的位置由 WMS 与 SurfaceFlinger 单独计算，不随 View 的变换矩阵走。做平移、缩放、圆角或放在 RecyclerView 里滚动时，洞与图层容易不同步，表现为黑边、错位或盖住其他 View。setZOrderOnTop 可以把图层提到窗口之上，但又会盖住所有 UI。需要复杂变换时改用 TextureView，代价是内存与一帧左右的延迟。",
      },
      {
        q: "线上反馈「页面白屏两秒才出现内容」，你怎么排查？",
        level: "系统",
        a: "先区分启动窗口与真实内容：如果启动窗口正常显示、内容晚到，问题在应用初始化或首帧绘制；如果连启动窗口都没有，问题在窗口创建或 Activity 启动。用 dumpsys window 看窗口是否 hasSurface、frame 是否合理，用 gfxinfo 看首帧的 measure/layout/draw 耗时，用 Perfetto 看主线程与 RenderThread 的阻塞点。常见原因是主题背景与真实背景不一致、首屏在 onCreate 里同步读网络/数据库、或者布局层级过深导致 measure 超时。修复方向是减少首帧工作量与统一启动窗口视觉，而不是简单加一个 loading。",
      },
    ],
    quiz: [
      {
        q: "下面哪个标记会让窗口仍然可以接收触摸，但不参与焦点与输入法？",
        options: [
          "FLAG_LAYOUT_NO_LIMITS",
          "FLAG_SECURE",
          "FLAG_NOT_TOUCHABLE",
          "FLAG_NOT_FOCUSABLE",
        ],
        answer: 3,
        explanation:
          "NOT_FOCUSABLE 只退出焦点竞争，触摸仍可命中；NOT_TOUCHABLE 才会让事件穿透。LAYOUT_NO_LIMITS 影响布局边界，SECURE 阻止截屏与最近任务预览。",
      },
      {
        q: "输入 ANR 的直接判定条件是什么？",
        options: [
          "InputDispatcher 发出事件后 5 秒内没有收到应用的完成回执",
          "View 树深度超过 20 层",
          "Surface 尺寸为 0",
          "应用 CPU 占用超过 80%",
        ],
        answer: 0,
        explanation:
          "InputDispatcher 会等待应用 finish 当前事件，超时（通常 5 秒）就判定输入分发超时并 dump 状态。CPU 高、层级深、Surface 为 0 都可能是诱因，但不是判定条件本身。",
      },
      {
        q: "关于 SurfaceView，下面哪句是正确的？",
        options: [
          "它只能用于播放音频",
          "它的内容绘制在应用窗口的同一个 buffer 里",
          "它拥有独立图层，变换与裁切不随 View 树自动同步",
          "它不需要 SurfaceFlinger 参与合成",
        ],
        answer: 2,
        explanation:
          "SurfaceView 使用独立 Surface 与图层，由 SurfaceFlinger 单独合成，默认位于窗口下方并通过透明洞露出，所以变换、圆角、滚动时容易出现不同步。绘制进应用窗口 buffer 的是 TextureView。",
      },
    ],
  },
  {
    id: "choreographer-render",
    domainId: "framework",
    module: "渲染与系统",
    title: "一帧的旅程：VSYNC、Choreographer、RenderThread 与合成",
    subtitle: "16.6 ms 不是一个数字，而是四段流水线共享的截止时间。",
    minutes: 48,
    difficulty: 3,
    tags: ["VSYNC", "Choreographer", "RenderThread", "SurfaceFlinger", "BufferQueue"],
    keyPoints: [
      "一帧要经过应用主线程、RenderThread、SurfaceFlinger 合成与显示扫描四段，任何一段超过 vsync 周期都会掉帧。",
      "DispSync 生成相位错开的多路 vsync，Choreographer 按 input、animation、traversal、commit 的顺序在应用 vsync 上执行回调。",
      "UI 线程只负责把绘制指令录进 RenderNode，真正的 GPU 提交在 RenderThread，属性动画可由 RenderNodeAnimator 直接驱动。",
      "BufferQueue 用 dequeue/queue/acquire/release 管理生产者与消费者，三缓冲用延迟换平滑，buffer 数量决定抖动被吸收的程度。",
      "掉帧归因要看 FrameTimeline 的 deadline 分类，而不是只看「应用画得慢」；合成、GPU、显示 HAL 都可能错过截止时间。",
    ],
    sections: [
      {
        type: "p",
        text: "一帧的生命周期可以拆成四段：应用在主线程处理输入与动画、把绘制指令录进 DisplayList；RenderThread 把 DisplayList 提交给 GPU；SurfaceFlinger 在 vsync 到来时合成所有图层；显示控制器把最终 buffer 扫描到屏幕。任何一段超过一个 vsync 周期，就会丢一帧，用户看到的是抖动而不是「慢」。Android 的帧调度围绕 VSYNC 建立：Choreographer 把输入、动画、遍历、提交按固定顺序排在同一个 vsync 回调里，SurfaceFlinger 则用另一路偏移过的 vsync 做合成。理解这两路 vsync 的关系，才能解释「应用明明在 16 ms 内画完，为什么还是掉帧」。把这条链路画成图，每一段都能对应到工具：主线程看 trace 里的 doFrame，RenderThread 看 DrawFrame，合成看 SurfaceFlinger，呈现看 present fence。四段流水线共享同一个截止时间，任何一段的抖动都会沿着链路传递。",
      },
      {
        type: "h",
        text: "VSYNC、帧预算与 Choreographer",
      },
      {
        type: "p",
        text: "SurfaceFlinger 用 DispSync 模型管理 vsync：硬件 vsync 到来时，它按配置的相位偏移生成 VSYNC-sf 与 VSYNC-app 两类事件，前者驱动合成，后者通过 DisplayEventReceiver 送给应用。偏移的意义是让应用在合成之前完成这一帧的绘制，而不是和合成抢同一个时间点。60 Hz 下周期是 16.6 ms，120 Hz 下是 8.3 ms，高刷设备还会叠加可变刷新率，帧预算随刷新率与内容动态变化。所以「一帧 16 ms」只是最常见的情况，不是常量；把预算写死成 16 ms 的优化判断，在 120 Hz 设备上会系统性误判。可变刷新率设备上 vsync 周期本身会变，FrameTimeline 的 deadline 比任何固定值都更可靠。相位偏移是设备厂商调优的结果，不是应用可以随意假设的常量。",
      },
      {
        type: "p",
        text: "Choreographer 收到 vsync 后按固定顺序执行回调：CALLBACK_INPUT 先处理输入，CALLBACK_ANIMATION 推进动画，CALLBACK_INSETS_ANIMATION 处理系统栏动画，CALLBACK_TRAVERSAL 做 measure/layout/draw，最后 CALLBACK_COMMIT 提交。这个顺序不能乱：输入可能改变动画状态，动画又可能改变布局，布局必须在绘制之前定稿。所有回调在同一个 doFrame 里同步执行，前一个回调超时，后面的回调就被顺延，表现为「动画卡一下、滑动也卡一下」。Choreographer 只能告诉你帧什么时候开始，不能替你决定每段工作花多久，所以掉帧分析最终还是要回到各段的具体耗时。如果 CALLBACK_INPUT 里做了重活，动画阶段就会被推迟，用户感知为「点了之后过一会才动」。这也是为什么把耗时逻辑塞进 postFrameCallback 的同一帧里，会同时影响动画与滑动。",
      },
      {
        type: "code",
        title: "用 FrameCallback 观察帧间隔（只适合粗粒度监控）",
        language: "kotlin",
        code: `class FrameMonitor : Choreographer.FrameCallback {
    private val choreographer = Choreographer.getInstance()
    private var lastFrameNs = 0L
    private val vsyncMs = 16.6667

    fun start() { choreographer.postFrameCallback(this) }
    fun stop() { choreographer.removeFrameCallback(this) }

    override fun doFrame(frameTimeNanos: Long) {
        if (lastFrameNs != 0L) {
            val deltaMs = (frameTimeNanos - lastFrameNs) / 1_000_000.0
            // 超过 1.5 个 vsync 周期才记为可疑，避免把正常的抖动当掉帧
            if (deltaMs > vsyncMs * 1.5) {
                Log.w("FrameMonitor", "long frame: " + deltaMs + " ms")
            }
        }
        lastFrameNs = frameTimeNanos
        choreographer.postFrameCallback(this)
    }
}`,
      },
      {
        type: "p",
        text: "UI 线程并不直接调 OpenGL。硬件加速开启后，Canvas 的绘制命令被录进 RenderNode，形成一棵 DisplayList 树；syncAndDrawFrame 把这棵树同步给 RenderThread，后者拥有独立的 EGL 上下文，负责真正的 GPU 绘制与 swapBuffers。这样拆分的好处是：UI 线程被阻塞时，已经录好的动画仍可由 RenderThread 继续推进，RenderNodeAnimator 就是为此设计的。代价是状态同步复杂：任何影响布局的改动仍要回到 UI 线程，而纹理上传、shader 编译这些 GPU 侧开销不会出现在 UI 线程的耗时里。因此评估一帧的 GPU 成本，要看 RenderThread 的切片与 GPU 计数器，而不是 UI 线程的火焰图。线程拆分带来的另一个副作用是调试更难，两个线程的栈必须一起看。RenderThread 的耗时同样影响帧率，但因为不在主线程，很多 APM 工具默认采集不到，需要显式埋点。",
      },
      {
        type: "p",
        text: "绘制结果进入 BufferQueue：应用是生产者，dequeueBuffer 拿一块空闲 buffer，画完 queueBuffer 交还；SurfaceFlinger 作为消费者 acquireBuffer 取走，合成完 releaseBuffer 归还。三缓冲的含义是队列里最多允许 3 块 buffer 轮转，应用可以在 SurfaceFlinger 还没消费完上一帧时继续生产下一帧。它吸收的是短时抖动，代价是端到端延迟增加：从触摸到屏幕变化可能晚一到两帧。缓冲区数量不足会频繁触发 dequeue 等待，表现为周期性卡顿；数量过多则会让人误以为「很流畅」，实际操作跟手性已经变差。当 SurfaceFlinger 长时间不消费，dequeueBuffer 会阻塞，trace 上表现为应用线程等在 fence 上。buffer 数量的调整通常由 SurfaceFlinger 与窗口系统决定，应用能影响的空间有限。",
      },
      {
        type: "h",
        text: "SurfaceFlinger 合成与掉帧归因",
      },
      {
        type: "p",
        text: "SurfaceFlinger 维护一棵图层树，应用的每个窗口、每个 SurfaceView 都是其中的 Layer。应用通过 SurfaceControl.Transaction 提交位置、大小、透明度、Z 序等属性，SurfaceFlinger 在 vsync 到来时一次性 apply 并 latch，保证同一帧内看到一致的图层状态。合成优先交给 HWC 做硬件叠加，图层过多、格式不支持或需要特效时才回退到 GPU 合成（client composition），后者更耗电也更容易错过截止时间。合成完成后通过 present fence 告诉显示控制器「这块 buffer 可以扫了」，fence 延迟直接决定用户看到的时刻。如果图层需要圆角、模糊或混合模式，HWC 往往无法直接叠加，回退到 GPU 的概率大幅上升。合成模式可以在 dumpsys SurfaceFlinger 的 HWC 统计里看到。图层数量与混合模式是合成成本的主要来源，减少过度绘制往往比换 GPU 更有效。",
      },
      {
        type: "table",
        headers: ["归因", "典型现象", "关键证据", "常见原因"],
        rows: [
          ["应用主线程", "滑动、点击响应同时变慢", "gfxinfo 的 Draw/Prepare 时长", "布局过深、IO、锁、同步 binder、WebView 初始化"],
          ["RenderThread / GPU", "动画卡但主线程空闲", "DrawFrame 时长、GPU 频率", "shader 编译、过度绘制、大纹理上传、复杂混合"],
          ["SurfaceFlinger", "所有图层一起卡", "SF CPU/GPU deadline missed", "图层过多、事务过重、回退 GPU 合成"],
          ["Buffer 供给", "偶发重复帧、抖动", "dequeueBuffer 等待、buffer 数", "生产者慢、缓冲不足"],
          ["显示 HAL", "固定节奏的顿挫", "present fence 延迟", "面板/驱动、VRR 切换"],
        ],
      },
      {
        type: "list",
        items: [
          "AppDeadlineMissed：应用没在 vsync 截止前提交，问题在 UI 线程或 RenderThread",
          "SurfaceFlingerCpuDeadlineMissed：合成线程没算完，通常是图层太多或事务过重",
          "SurfaceFlingerGpuDeadlineMissed：GPU 合成超时，常见于回退 client composition",
          "DisplayHAL：显示驱动或面板没按时呈现，应用侧再优化也无效",
        ],
      },
      {
        type: "p",
        text: "定位掉帧要拿三样东西对齐：帧的时间线、线程的耗时、系统的负载。gfxinfo framestats 给出每帧的 intended vsync、提交时间与 jank 标记；Perfetto 的 FrameTimeline 把应用、SurfaceFlinger 与显示 HAL 放在同一条时间轴上，能直接看出是谁错过了 deadline；systrace 的 gfx、view、sched 分类则补上 CPU 调度与频率信息。只看「这一帧画了 20 ms」没有意义，要看它本该在哪个 vsync 前完成、实际晚到了多久、期间 CPU 是否被限频。把这三份数据按时间轴对齐，才能判断是应用错过了自己的 deadline，还是系统没来得及合成。如果三份数据对不上，优先相信 FrameTimeline，它是系统按同一时钟打的点。另外，trace 里要同时打开 sched 与 freq，否则会把限频导致的慢误判成代码慢。同时，采样频率要足够高，否则短帧会被平均掉。对齐三份数据时以 vsync 序号为键，比按墙钟时间对齐更稳，也更不容易被时钟漂移误导。如果 trace 里看不到应用线程，先确认 atrace 分类与进程过滤是否覆盖目标进程。",
      },
      {
        type: "code",
        title: "抓帧数据与系统 trace",
        language: "bash",
        code: `# 每帧的详细统计：intended vsync、完成时间、jank 类型
adb shell dumpsys gfxinfo com.example.app framestats | sed -n '/---PROFILEDATA---/,/---PROFILEDATA---/p' | head -40

# 单窗口的呈现时间线（部分版本仍可用）
adb shell dumpsys SurfaceFlinger --latency com.example.app/com.example.app.MainActivity

# 抓 10 秒系统 trace，覆盖调度、频率、图形、窗口与 binder
adb shell perfetto -o /data/misc/perfetto-traces/frame.pftrace -t 10s sched freq gfx view wm binder_driver
adb pull /data/misc/perfetto-traces/frame.pftrace`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "三缓冲用延迟换平滑",
        text: "多一块 buffer 能让应用在 SurfaceFlinger 忙碌时继续出帧，代价是输入到显示的链路多了一帧延迟。游戏、手写、云桌面这类对跟手性敏感的场景，应该主动限制 buffer 数量并压缩每帧工作量，而不是靠加缓冲把抖动藏起来。反过来，如果 buffer 数已经很小仍然掉帧，说明瓶颈在生产端，加缓冲只会让延迟更糟。判断该不该加缓冲，看 trace 里 dequeue 等待的比例，而不是凭感觉。在低端机上，三缓冲还可能与 GPU 带宽冲突，表现为越加缓冲越卡，这时要回到减少每帧像素量。",
      },
    ],
    interview: [
      {
        q: "VSYNC 到来后，Choreographer 的回调顺序是什么？为什么是这个顺序？",
        level: "高频",
        a: "顺序是 input、animation、insets animation、traversal、commit。输入可能改变动画状态或滚动位置，动画会改变属性值，遍历要把这些变化反映到 measure/layout/draw，最后 commit 把这一帧的渲染结果提交出去。顺序颠倒会导致「输入处理晚于绘制」或「动画状态在这一帧丢一拍」。所有回调同步跑在同一个 doFrame 里，所以任何一个阶段超时都会挤占后面的阶段，这也是为什么主线程上的一个小 IO 能同时表现为动画卡顿和滑动不跟手。",
      },
      {
        q: "为什么需要 RenderThread，它解决了什么问题？",
        level: "高频",
        a: "UI 线程既要处理输入、生命周期、布局，又要提交绘制，任何阻塞都会让动画停摆。RenderThread 把 GPU 提交拆到独立线程，UI 线程只负责录制 DisplayList，已录制的属性动画可以由 RenderNodeAnimator 在 RenderThread 上继续推进。这样 UI 线程短暂繁忙时，动画仍然平滑。代价是线程间状态同步更复杂，且 GPU 侧的开销（纹理上传、shader 编译）不再计入 UI 线程耗时，只看主线程火焰图会漏掉真正的瓶颈。",
      },
      {
        q: "掉帧一定是应用画得慢吗？",
        level: "进阶",
        a: "不一定。FrameTimeline 把一帧的截止时间分给应用、SurfaceFlinger 与显示 HAL，任何一段 missed 都会表现为掉帧。应用侧可能是 UI 线程或 RenderThread 超时；SurfaceFlinger 可能因为图层过多回退 GPU 合成而错过 CPU/GPU deadline；显示 HAL 可能因为面板或 VRR 切换而延迟呈现。判断方法是看 jank 类型与时间线，而不是只看应用的 Draw 时长。把所有掉帧都归因于「代码写得慢」，会漏掉合成与显示层的系统性问题。",
      },
      {
        q: "三缓冲的收益与代价分别是什么？",
        level: "进阶",
        a: "收益是吸收短时抖动：当 SurfaceFlinger 或 GPU 偶尔慢一拍时，应用可以继续往第三块 buffer 里画，不必立刻停下来等 dequeue，从而避免卡顿被放大。代价是端到端延迟增加，触摸到显示可能晚一到两帧；在 120 Hz 上这个延迟更明显。是否值得取决于场景：视频播放可以接受更大缓冲，游戏与手写则倾向于更小缓冲加更短的单帧耗时。调缓冲数量本质是在「平滑」与「跟手」之间做取舍，而不是单纯越多越好。",
      },
      {
        q: "如何判断一次卡顿是应用、SurfaceFlinger 还是显示的问题？",
        level: "系统",
        a: "先用 Perfetto 抓包含 gfx、view、wm、sched 与 freq 的 trace，打开 FrameTimeline，看这一帧的 deadline 归属：应用侧标红就看主线程与 RenderThread 的切片，合成侧标红就看 SurfaceFlinger 的图层数与 GPU 合成情况，DisplayHAL 标红则基本只能从驱动与面板侧查。再用 gfxinfo framestats 交叉验证应用的 intended vsync 与实际提交时间，用 dumpsys SurfaceFlinger 看合成模式与图层数量。三份数据指向同一段，结论才可靠。",
      },
      {
        q: "高刷设备上做帧率优化，要注意什么？",
        level: "系统",
        a: "帧预算从 16.6 ms 缩到 8.3 ms，原本「刚好 16 ms」的逻辑会直接掉帧，所以不能把 16 ms 当常量写进判断。还要处理可变刷新率：系统会根据内容在 60/90/120 Hz 之间切换，帧间隔并不稳定，用固定阈值统计 jank 会误报。测量时以 FrameTimeline 的 deadline 为准，并记录刷新率与屏幕状态；优化时优先削掉长尾帧，而不是把平均耗时压到极限，因为用户感知的是最慢的那几帧。",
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
          "顺序是 INPUT、ANIMATION、INSETS_ANIMATION、TRAVERSAL、COMMIT。输入先到，才能让动画与布局基于最新的触摸状态计算；commit 最后，把这一帧的结果交出去。",
      },
      {
        q: "三缓冲最直接的代价是什么？",
        options: [
          "显存占用翻倍导致 OOM",
          "端到端延迟增加，操作跟手性变差",
          "无法使用硬件合成",
          "Choreographer 回调次数减少",
        ],
        answer: 1,
        explanation:
          "多一块 buffer 让生产不必等待消费，平滑性提升，但输入到显示的链路多了一帧左右的延迟。它不会让回调次数变少，也不直接导致 OOM 或禁用 HWC。",
      },
      {
        q: "应用主线程空闲但动画仍然卡顿，最应该先看哪里？",
        options: [
          "PackageManager 的扫描日志",
          "Binder 线程池大小",
          "Activity 的生命周期回调",
          "RenderThread 的绘制与 GPU 提交",
        ],
        answer: 3,
        explanation:
          "主线程只负责录制 DisplayList，真正的绘制与 GPU 提交在 RenderThread。主线程空闲而画面卡，说明瓶颈在 RenderThread、GPU 或合成侧，应看 DrawFrame 时长、shader 编译与图层合成方式。",
      },
    ],
  },
  {
    id: "pms-install-sign",
    domainId: "framework",
    module: "渲染与系统",
    title: "PackageManager：安装、签名与多用户的边界",
    subtitle: "一个 APK 从被写入到可启动，中间经过哪些校验与状态提交。",
    minutes: 47,
    difficulty: 3,
    tags: ["PackageManager", "APK 签名", "增量安装", "权限", "多用户"],
    keyPoints: [
      "PMS 是整机包状态的唯一权威：扫描、解析、签名校验、uid 分配、权限与多用户可见性都在这里收口。",
      "安装以 session 为中心，commit 之后依次做解析、签名校验、目录创建、dexopt 与包记录提交，失败要回滚。",
      "v1 只覆盖 ZIP 条目，v2 覆盖整个文件，v3 支持密钥轮换，v4 面向增量安装与 fs-verity。",
      "签名不一致无法通过清数据或改包名绕过，只能卸载重装或使用带 lineage 的密钥轮换。",
      "权限按用户存储，privileged 权限需要 privapp 白名单；多用户与 Direct Boot 把数据目录切成 DE 与 CE 两部分。",
    ],
    sections: [
      {
        type: "p",
        text: "PackageManagerService 常被误解为「装 APK 的模块」，它实际是整机包状态的唯一权威：扫描分区、解析 manifest、校验签名、分配 uid、维护权限与多用户可见性、决定组件能否被解析到。安装只是它最显眼的一条路径，更多工作发生在开机扫描与查询时。一次安装要跨 PackageInstaller、system_server、installd、dex2oat 与文件系统：会话把 APK 写进 staging 目录，PMS 校验签名与 manifest，installd 创建数据目录并做 dexopt，最后 PMS 提交 packages.xml 并广播。任何一个环节失败，都会以 INSTALL_FAILED_* 的形式返回，而不是简单的「装不上」。理解这条链路，才能从错误码反推是哪一步拒绝了你。装机渠道、企业 MDM 与系统预置应用最终都要落到这条链上，所以「为什么这个包能装、那个不能」的答案通常藏在 PMS 的校验顺序里。",
      },
      {
        type: "h",
        text: "一次安装到底发生了什么",
      },
      {
        type: "p",
        text: "现代安装以 session 为中心：PackageInstaller.createSession 先声明包名、安装原因、是否多用户、是否 staged，然后 openWrite 写入 APK 分片，最后 commit。commit 之后 InstallInstalling 阶段调用 PMS.installPackageLI，依次做 APK 解析（PackageParser2）、签名校验（ApkSignatureVerifier）、manifest 与 targetSdk 检查、共享 uid 与权限校验、原生库 ABI 检查，然后由 installd 创建 /data/app/~~xxx 目录、解压 native lib、分配 uid，再触发 dexopt，最后写入 packages.xml 与 packages.list。完成后发送 PACKAGE_ADDED 广播并通知 Launcher 刷新。整个过程是事务性的：失败会回滚目录与包记录，但 dexopt 的中间产物可能残留，需要下次安装覆盖。如果进程在 commit 中途死亡，PMS 会在下次开机扫描时清理 staging 目录与未完成的 session；这也是「装到一半重启后桌面多出一个灰图标」的常见来源。",
      },
      {
        type: "p",
        text: "staged install 允许系统在后台先把 APK 落盘，等设备空闲再完成替换，常用于 A/B 升级与大型游戏；incremental install 更进一步，用 v4 签名与 fs-verity 让应用在下载完成前就能启动，按需从网络拉取缺失的块。两者都把「安装」从一次同步操作拆成准备与提交两阶段，代价是包状态更复杂：PMS 要记录 session 与已挂载的增量包，卸载时要清理未完成的会话。调试这类问题时，pm install-create / install-write / install-commit 的分步命令比一键 adb install 更能暴露失败发生在哪一步，也能看到每个阶段的返回码。staged 与 incremental 都要求安装器与分发端配合，普通 adb install 只走最基础的一次性会话，不要用它去验证这两条路径。",
      },
      {
        type: "h",
        text: "签名：谁有权更新这个包",
      },
      {
        type: "p",
        text: "签名方案决定了「谁有权更新这个包」。v1 是 JAR 签名，只覆盖 ZIP 条目，攻击者可以增删未签名的条目或利用 ZIP 解析差异；v2 在 APK 末尾插入签名块，对整个文件做哈希，天然防篡改；v3 增加密钥轮换，用 proof-of-rotation 把新旧密钥连成链；v4 面向增量安装，把 Merkle 树与 fs-verity 结合。Android 7 之后优先校验 v2+，v1 只在旧包或降级场景使用。签名不一致会导致 INSTALL_FAILED_UPDATE_INCOMPATIBLE，而且清数据、改包名都无法绕过，因为校验的是证书而不是包内容。换句话说，签名是应用身份，不是文件校验和。还有一个常被忽略的点：APK 的 ZIP 对齐与压缩方式会影响安装体积与加载速度，zipalign 与 uncompressed native libs 的选择是在「安装后占用」和「启动速度」之间做取舍。签名还决定 sharedUserId 的兼容性：共享 uid 的应用必须使用同一证书，否则安装时直接失败。",
      },
      {
        type: "table",
        headers: ["方案", "覆盖范围", "引入版本", "作用与局限"],
        rows: [
          ["v1（JAR）", "每个 ZIP 条目", "Android 1.0", "兼容旧系统，只保护条目内容，ZIP 元数据裸奔，可被增删条目或解析差异绕过"],
          ["v2", "整个 APK 文件", "Android 7.0", "签名块位于 APK 末尾，安装时整文件校验，防篡改"],
          ["v3", "整个 APK + 密钥 lineage", "Android 9", "lineage 证明旧钥授权新钥，系统沿链验证后才允许覆盖"],
          ["v4", "文件 Merkle 树 + fs-verity", "Android 11", "按块建 Merkle 树，边下边装，按需校验缺失块"],
        ],
      },
      {
        type: "p",
        text: "密钥轮换是 v3 的核心：新 APK 用新密钥签名，同时携带旧密钥签名的 lineage，系统验证 lineage 后才允许覆盖安装。没有 lineage 的「换签名」在系统看来就是另一个应用，只能卸载重装并丢数据。做企业分发或应用商店时，lineage 要妥善保存，一旦丢失，后续所有升级都会卡在签名校验。targetSdk 过低也会被安装器拒绝：Android 14 起 targetSdk 低于 23 的包无法安装，这是平台用安装门槛推动安全基线升级的例子。签名校验发生在安装时，也发生在开机扫描时，所以系统分区里的预置应用签名不匹配同样会导致开机失败。如果设备上已安装的是 v1 签名包，而新包只带 v3，系统仍能通过 v1 兼容路径校验，但轮换能力要等升级到 v2+ 之后才生效。",
      },
      {
        type: "p",
        text: "权限分为 normal、dangerous、signature、privileged 等：normal 安装即授予，dangerous 需要运行时申请，signature 只给同签名应用，privileged 只给系统分区里的应用且要在 privapp-permissions 白名单里声明，否则开机时 PMS 会直接拒绝该应用。Android 11 之后还引入 roles，把「默认浏览器」「默认短信」这类能力从权限提升为角色，由 RoleManager 统一管理。权限状态按用户存储，运行时撤销会杀掉应用进程，所以权限回调与进程死亡要一起处理。把权限当成全局开关，是多用户设备上最常见的错误假设。运行时权限的授予状态记录在 packages.xml 与 runtime-permissions.xml 中，刷机或恢复备份时如果只恢复 APK 不恢复这些文件，用户会看到「权限被重置」。运行时权限的「仅本次允许」在进程重启后会失效，业务要处理权限被回收后的降级路径。",
      },
      {
        type: "p",
        text: "多用户让同一台设备拥有多份应用状态：每个用户有独立的 /data/user/<userId>，包记录里保存 installed 与 hidden 状态，安装可以只对某个用户可见（installExistingPackageAsUser）。工作资料（work profile）通过 DevicePolicyManager 管理，应用与数据与个人空间隔离。Direct Boot 又把存储分成 DE 与 CE：开机后、解锁前只有 DE 可用，声明 directBootAware 的组件可以在这个阶段运行，其余组件要等 ACTION_LOCKED_BOOT_COMPLETED 之后。不理解这套划分，就会把「开机后收不到广播」误判成系统 bug。卸载某个用户的应用并不删除包本身，只有所有用户都卸载后 PMS 才移除包记录与数据目录，这也是「明明卸载了但存储没释放」的原因之一。",
      },
      {
        type: "code",
        title: "分步安装、增量安装与签名校验",
        language: "bash",
        code: `# 分步安装：定位失败发生在创建、写入还是提交阶段
SIZE=$(wc -c < app.apk)
adb shell pm install-create -r -S $SIZE | tee /tmp/session.txt
SESSION=$(grep -o '[0-9]*' /tmp/session.txt | tail -1)
adb shell pm install-write -S $SIZE $SESSION base app.apk
adb shell pm install-commit $SESSION

# 增量安装需要设备与包支持 v4，且安装器允许
adb install --incremental app.apk

# 看证书链、签名方案与是否通过校验
apksigner verify --print-certs --verbose app.apk`,
      },
      {
        type: "p",
        text: "应用有时需要在运行时确认「自己没有被二次打包」，例如做完整性校验或防盗版。正确做法是读 PackageManager 的签名信息并比对证书摘要，而不是读 APK 文件的哈希：文件哈希会随压缩方式与对齐变化，而证书摘要跟签名身份绑定。Android 9 之后用 GET_SIGNING_CERTIFICATES 拿到 SigningInfo，再取 apkContentsSigners；更老的版本只有 GET_SIGNATURES。如果要支持密钥轮换，还要比较 signingCertificateHistory，而不是只比当前证书。下面的代码演示了最小实现，注意它只证明「签名是这个」，不能证明「代码没被改」，后者需要额外的完整性方案。注意 compareSignatures 在系统内部会把证书链与 lineage 一起比较，自己写校验时不要只比第一张证书，否则轮换后会误判。",
      },
      {
        type: "code",
        title: "比对签名摘要（Kotlin）",
        language: "kotlin",
        code: `fun hasExpectedSignature(context: Context, expectedSha256: String): Boolean {
    val pm = context.packageManager
    val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNING_CERTIFICATES)
    } else {
        @Suppress("DEPRECATION")
        pm.getPackageInfo(context.packageName, PackageManager.GET_SIGNATURES)
    }
    val signers = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        info.signingInfo?.apkContentsSigners ?: return false
    } else {
        @Suppress("DEPRECATION")
        info.signatures ?: return false
    }
    return signers.any { sig ->
        val digest = MessageDigest.getInstance("SHA-256").digest(sig.toByteArray())
        digest.joinToString("") { b -> "%02x".format(b.toInt() and 0xff) } == expectedSha256
    }
}`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "INSTALL_FAILED_UPDATE_INCOMPATIBLE 不是清数据能解决的",
        text: "它表示新包的签名与已安装版本不一致，系统拒绝覆盖。清数据、改 versionCode、改包名都无效，因为校验的是签名证书。可行路径只有两条：卸载旧包再装（丢数据），或让新包使用带 lineage 的 v3 轮换签名。做多渠道包时尤其容易踩：不同渠道用了不同签名，却共用同一个包名。排查时先 apksigner verify 对比证书摘要，再决定是换签名还是换包名。",
      },
    ],
    interview: [
      {
        q: "为什么 v2 签名比 v1 更安全？",
        level: "高频",
        a: "v1 是 JAR 签名，只对 ZIP 里的每个条目做摘要，ZIP 元数据与条目集合本身不受保护，攻击者可以增删未签名文件、利用解析差异让校验看到的和运行时装到的不是同一份内容。v2 在 APK 末尾的签名块里对整个文件（除签名块本身）做哈希，任何字节改动都会导致校验失败，因此能防「加壳」「插桩」这类二次打包。v2 之后系统优先按 v2 校验，v1 只作为兼容回退。v3 在此基础上增加密钥轮换，v4 面向增量安装。",
      },
      {
        q: "密钥轮换是怎么工作的？为什么需要 lineage？",
        level: "高频",
        a: "轮换时新 APK 用新密钥签名，同时在 v3 签名块里携带一条 lineage：旧密钥签名证明「旧密钥授权了这次轮换」，新密钥签名证明当前包确实由新密钥签出。系统沿 lineage 验证到设备上已安装版本的证书，才允许覆盖安装。没有 lineage，系统只看到「签名变了」，按安全策略拒绝更新。lineage 一旦丢失就无法补发，所以要在安全的地方长期保存，并由多人备份。它解决的是「密钥可能泄露但要平滑换钥」的现实问题。",
      },
      {
        q: "增量安装的原理是什么？它适合所有应用吗？",
        level: "进阶",
        a: "增量安装把 APK 内容按块建 Merkle 树，用 v4 签名绑定，安装时只写入本地已有的块，其余块在应用启动后按需从分发端拉取，配合 fs-verity 保证读到的块未被篡改。它适合体积大、启动路径不需要全量资源的应用，比如大型游戏；对小包收益有限，还会引入网络依赖与首启慢的问题。调试时要区分「安装成功」与「资源完整」：前者只代表元数据与部分块就位，后者要等按需拉取完成。",
      },
      {
        q: "为什么 privileged 权限需要 privapp-permissions 白名单？",
        level: "进阶",
        a: "系统分区里的应用拥有很高信任，但仍然不应该无条件获得所有 signature|privileged 权限，否则一个预置应用的漏洞就能拿到通话、定位等敏感能力。privapp-permissions 白名单把「哪个包可以拿哪些 privileged 权限」显式写出来，开机扫描时 PMS 校验，越权就拒绝该应用甚至阻止开机。这份文件随系统镜像走，不能由应用自己声明，因此把授权决定留在了 ROM 侧。它也解释了为什么把应用 push 到 /system/priv-app 之后仍然拿不到权限。",
      },
      {
        q: "多用户设备上，「应用已安装」这句话为什么不准确？",
        level: "系统",
        a: "包状态是全局的，但可见性与数据是按用户的：同一个包可以在用户 0 安装、在用户 10 隐藏，每个用户有独立的 /data/user/<userId> 与运行时权限状态。PMS 的包记录里保存 installed、hidden、stopped 等按用户的状态，查询时要带 userId。工作资料与 Direct Boot 又叠加了 DE/CE 存储划分，解锁前只有 directBootAware 组件可运行。所以讨论安装问题时必须先问「哪个用户、什么解锁状态」，否则结论会互相矛盾。",
      },
      {
        q: "一个 APK 安装失败，给你错误码和时间点，你怎么定位？",
        level: "系统",
        a: "先把错误码映射到阶段：INSTALL_PARSE_FAILED_* 在解析与 manifest 校验，INSTALL_FAILED_UPDATE_INCOMPATIBLE 在签名比对，INSTALL_FAILED_INSUFFICIENT_STORAGE 在目录创建或 dexopt，INSTALL_FAILED_DEXOPT 在编译。然后看 logcat 里 PackageManager、installd、dex2oat 三个 tag 的时间顺序，确认是 PMS 拒绝还是 installd 执行失败。必要时用 pm install-create / write / commit 分步复现，并对比 apksigner verify 的结果。最后确认用户、存储与 targetSdk 这些前置条件，避免把环境问题当成包问题。",
      },
    ],
    quiz: [
      {
        q: "下面哪种签名方案覆盖整个 APK 文件，能防止增删 ZIP 条目？",
        options: [
          "v2",
          "仅 v4",
          "调试签名",
          "v1（JAR 签名）",
        ],
        answer: 0,
        explanation:
          "v1 只对 ZIP 条目做摘要，条目集合与元数据不受保护；v2 对整个文件做哈希并放在签名块里，任何字节改动都会校验失败。v4 面向增量安装，不能替代 v2 的整包校验。",
      },
      {
        q: "覆盖安装时提示 INSTALL_FAILED_UPDATE_INCOMPATIBLE，最可能的原因是？",
        options: [
          "设备存储空间不足",
          "versionCode 太低",
          "新包签名证书与已安装版本不一致",
          "targetSdk 太高",
        ],
        answer: 2,
        explanation:
          "这个错误码专门表示签名不匹配。versionCode 过低会报 VERSION_DOWNGRADE，空间不足会报 INSUFFICIENT_STORAGE。签名不匹配只能卸载重装或使用带 lineage 的密钥轮换。",
      },
      {
        q: "关于 Direct Boot，下面哪句正确？",
        options: [
          "Direct Boot 只影响系统应用",
          "解锁前所有应用都可以正常启动",
          "解锁前只有 CE 存储可用",
          "解锁前只有 DE 存储可用，directBootAware 组件可运行",
        ],
        answer: 3,
        explanation:
          "Direct Boot 把存储分为设备加密（DE）与凭据加密（CE）。开机后、用户解锁前只有 DE 可用，声明 directBootAware 的组件才能运行；其余组件要等用户解锁后的广播。",
      },
    ],
  },
  {
    id: "art-gc-native-crash",
    domainId: "framework",
    module: "渲染与系统",
    title: "ART、GC 与 Native Crash：从 dex 到 tombstone",
    subtitle: "类怎么被加载、对象怎么被回收、崩溃现场怎么被还原。",
    minutes: 49,
    difficulty: 3,
    tags: ["ART", "ClassLoader", "GC", "tombstone", "符号化"],
    keyPoints: [
      "ART 同时负责 dex 执行、堆管理与崩溃诊断；类加载、编译、GC 三者通过 safepoint 与 profile 相互影响。",
      "PathClassLoader 加载应用 dex，DexClassLoader 支持动态加载；双亲委派与 ClassLoader 链决定了类冲突与替换行为。",
      "dex2oat 提供全量 AOT、speed-profile 与 verify 等模式，JIT 用 profile 记录热点，Baseline/Cloud Profile 试图减少首次启动的解释执行。",
      "ART 默认 GC 是并发复制，按 region 管理堆，暂停短但有读屏障与内存开销；判断泄漏要找 GC root 路径而不是只看堆大小。",
      "Native crash 由 debuggerd 写 tombstone，符号化依赖未剥离的 .so 与 build-id；JNI 局部引用溢出与未 attach 线程是高频崩溃源。",
    ],
    sections: [
      {
        type: "p",
        text: "ART 同时承担三件事：把 dex 变成可执行代码、管理 Java 堆、在崩溃时给出可诊断的现场。这三件事彼此耦合：类加载触发验证与编译，编译产物影响启动与内存，GC 又会在任意 safepoint 暂停线程，崩溃时的符号化依赖未剥离的 .so 与 build-id。很多「玄学卡顿」其实是 GC 或 JIT 编译线程在抢 CPU，很多「native crash 无法定位」其实是符号文件没归档。把运行时、内存与崩溃三条线分开看，再在对的地方合起来，才不会被日志牵着走。下面按「类怎么被加载、对象怎么被回收、崩溃现场怎么被还原」三条线展开，每条线都给出可复现的证据与常见的误判。运行时的问题很少只有一个原因，更多是编译模式、内存压力与线程调度叠在一起。",
      },
      {
        type: "h",
        text: "类加载、dex2oat 与 JIT",
      },
      {
        type: "p",
        text: "类加载从 BootClassLoader 开始，它加载 framework 的核心类；应用类由 PathClassLoader 从 APK 的 dex 加载；动态加载用 DexClassLoader 或 InMemoryDexClassLoader。双亲委派保证同一个类不会被重复定义，但 Android 的 ClassLoader 链在查找顺序上有自己的实现细节，插件化与热修复正是利用这一点做类替换。类在首次使用时经历加载、链接（验证、准备、解析）、初始化，静态初始化块在初始化阶段执行。ClassNotFoundException 往往不是类不存在，而是 ClassLoader 找错了 dex、插件未安装、或者混淆后类名变了。排查时先打印 ClassLoader 与 dex 路径，再确认类是否在正确的 dex 里。热修复与插件化还会遇到「类已加载但版本不对」的问题：同一个类名在不同 ClassLoader 里可以共存，跨 ClassLoader 强转会抛 ClassCastException，这类错误看起来像类型系统故障，实际是隔离边界问题。还有一个常见坑是「同一个类被两个 ClassLoader 加载」，instanceof 与强转都会失败，日志里却只看到 ClassCastException。判断方法很简单：打印两个对象的 ClassLoader，不同则说明类被加载了两份。类加载还会触发 verify，失败时抛 VerifyError，常见于字节码被篡改或 dex 版本不匹配。",
      },
      {
        type: "p",
        text: "安装或首次启动时，dex2oat 把 dex 编译成 oat：speed 模式全量 AOT，speed-profile 只编译 profile 里的热点，verify 只做校验不编译。不同 filter 的选择直接影响安装时长、包体与首启表现，是 ROM 与商店都会调的参数。运行时 ART 还会用 JIT 编译热点方法，profile 记录方法调用与类加载，定期写回 /data/misc/profiles，供后台 dex2oat 做 speed-profile 编译。Baseline Profile 把常用路径提前编译，Cloud Profile 让应用商店下发聚合过的热点，二者都试图减少「首次启动靠解释器」的时间。代价是编译产物占空间、后台编译抢 CPU，所以系统会在空闲与充电时做 dexopt。调试版本默认关闭部分优化，用 debug 包测启动性能往往会低估线上表现。还要注意 dexopt 的产物与运行时状态绑定：系统 OTA、应用更新、甚至 profile 失效都会让编译结果回到解释执行，所以「第一次安装慢、后来变快」是正常现象，而「一直很慢」才需要查编译是否被禁用。",
      },
      {
        type: "code",
        title: "JNI 中缓存 jclass 与正确 attach 线程（C++）",
        language: "cpp",
        code: `static JavaVM* gVm = nullptr;
static jclass gBridgeClass = nullptr;
static jmethodID gOnEvent = nullptr;

jint JNI_OnLoad(JavaVM* vm, void*) {
    gVm = vm;
    JNIEnv* env = nullptr;
    if (vm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) != JNI_OK) return -1;
    jclass local = env->FindClass("com/example/NativeBridge");
    if (!local) return -1;
    // 全局引用必须在合适时机 DeleteGlobalRef，否则卸载类加载器时无法释放
    gBridgeClass = static_cast<jclass>(env->NewGlobalRef(local));
    env->DeleteLocalRef(local);
    gOnEvent = env->GetStaticMethodID(gBridgeClass, "onEvent", "(ILjava/lang/String;)V");
    return JNI_VERSION_1_6;
}

void emit(int code, const char* msg) {
    JNIEnv* env = nullptr;
    bool attached = false;
    if (gVm->GetEnv(reinterpret_cast<void**>(&env), JNI_VERSION_1_6) == JNI_EDETACHED) {
        if (gVm->AttachCurrentThread(&env, nullptr) != JNI_OK) return;
        attached = true;
    }
    jstring text = env->NewStringUTF(msg);
    env->CallStaticVoidMethod(gBridgeClass, gOnEvent, code, text);
    env->DeleteLocalRef(text);
    if (attached) gVm->DetachCurrentThread();
}`,
      },
      {
        type: "h",
        text: "GC：并发复制、region 与暂停",
      },
      {
        type: "p",
        text: "ART 的默认 GC 是并发复制（Concurrent Copying）：堆按 region 划分，新生代用 bump pointer 分配，存活对象被复制到新 region，引用通过 read barrier 修正。它的大部分工作与 mutator 并发，暂停时间通常在毫秒级，但会带来额外的内存与 CPU 开销。分代（Generational CC）把新生代与老年代分开，短命对象在小范围内回收；大对象走 Large Object Space，避免复制成本。GC 的触发与堆增长策略、后台任务、内存压力有关，OOM 之前通常伴随频繁 GC 与主线程停顿。看到「内存不高却 OOM」，要想到虚拟地址空间、native 堆或 fd 限制，而不只是 Java 堆。GC 日志里的 pause 时间不等于用户感知的卡顿：如果暂停发生在后台线程或渲染间隙，用户可能完全无感；反过来，一次短暂停如果正好落在 vsync 之前，也会造成掉帧。GC 的耗时还要分「暂停」与「并发」两部分，只看总时长同样会误判。分代回收的 young GC 通常更频繁但更短，老年代回收次数少但更重，两者要分开统计才有意义。如果对象在 native 层被全局引用持有，Java 侧看不到这条 root，泄漏会表现为 native 内存持续增长。",
      },
      {
        type: "p",
        text: "GC roots 包括线程栈上的引用、静态字段、JNI 全局引用、类加载器、正在使用的 Monitor 等。判断泄漏就是找「本该断开的 root 路径」：静态集合、未注销的 listener、非静态内部类持有 Activity、线程池里的长任务。GC 日志与 dumpsys meminfo 能看到堆增长与 GC 次数，但定位具体对象要靠 heap dump 与 MAT/Perfetto 的 heap profiler。注意 Java 堆只是进程内存的一部分，native 堆、bitmap、code cache、线程栈都可能才是增长的主因。做内存优化时先分清是哪一类内存在涨，再决定是改代码、调缓存还是换数据结构。heap dump 要在低内存复现时抓，否则对象可能已经被回收；抓取本身会让进程暂停，线上要谨慎使用，并优先用采样式 profiler。",
      },
      {
        type: "h",
        text: "Native Crash 与符号化",
      },
      {
        type: "p",
        text: "native crash 由 debuggerd 接管：进程收到 SIGSEGV、SIGABRT 或 SIGILL 后，debuggerd 抓取 tombstone，记录 signal、fault address、寄存器、backtrace、内存映射与 abort message，写入 /data/tombstones。backtrace 的可靠性取决于 unwind 信息：有 .eh_frame 或 frame pointer 时更完整，省略 frame pointer 与内联会让栈变短。符号化需要未剥离的 .so 与对应 build-id，llvm-symbolizer 读取 debug 信息把地址翻译成文件行号。很多「栈里只有地址」不是 tombstone 坏了，而是发版时把符号一起 strip 掉了，或者用错了 ABI 目录的 .so。tombstone 还会记录 abort message 与 fd 表，SIGABRT 往往能直接看到 assert 或 JNI 检查失败的原文，这比 backtrace 更有信息量。tombstone 的 pid/tid 与 maps 能定位崩溃线程与加载模块，先看 maps 里有没有可疑的注入库。如果是 SIGSEGV 且 fault address 接近 0，优先怀疑空指针或野指针；地址看起来正常却仍然崩溃，则要查越界写破坏了相邻对象。",
      },
      {
        type: "table",
        headers: ["类型", "触发条件", "证据位置", "定位手段"],
        rows: [
          ["Java 异常", "未捕获的 RuntimeException 或 Error", "logcat FATAL EXCEPTION + 堆栈", "堆栈 + 混淆映射表 + 版本对照"],
          ["ANR", "主线程 5 秒未完成输入分发或广播", "/data/anr/traces", "主线程栈 + CPU 使用率 + binder 对端"],
          ["Native crash", "SIGSEGV / SIGABRT / SIGILL，含 JNI 检查失败", "/data/tombstones", "tombstone 的 abort message + 符号化"],
          ["OOM", "Java 堆、native 堆或虚拟地址空间耗尽", "logcat + meminfo", "heap dump / smaps / VmPeak"],
          ["Watchdog", "system_server 关键线程阻塞", "logcat Watchdog", "全系统线程栈"],
        ],
      },
      {
        type: "p",
        text: "JNI 崩溃有几种高发模式：局部引用表溢出（默认 512 个，循环里创建 jstring 不 DeleteLocalRef）、在未 attach 的线程调 JNI、FindClass 在非 Java 线程用错 ClassLoader、全局引用泄漏、以及 GetStringUTFChars 后忘记 Release。abort message 里常见的 JNI ERROR (app bug): local reference table overflow 就是第一类。另一个隐蔽问题是跨线程使用 JNIEnv：JNIEnv 是线程私有的，必须通过 JavaVM AttachCurrentThread 获取，不能缓存复用。这些错误在测试环境往往偶发，因为触发依赖线程与循环次数。排查这类问题，abort message 比 backtrace 更直接：它会写明是局部引用溢出、JNIEnv 用错线程还是 CheckJNI 发现的对象类型错误。打开 CheckJNI（debuggable 包默认开启）能让很多隐性问题在测试期就暴露。线上抓不到的话，可以在灰度包上开 CheckJNI 复现。这也是 ART 调试里最常见的盲区。",
      },
      {
        type: "code",
        title: "从 tombstone 还原调用栈",
        language: "bash",
        code: `# 拉取 tombstone（user 版本通常需要 root 或从 dropbox 取）
adb root && adb pull /data/tombstones/tombstone_00

# 找到崩溃 so 的 build-id，确认符号文件与设备上的版本一致
llvm-readelf -n libexample.so | grep -A1 "Build ID"

# 用未剥离的符号库还原函数与行号
llvm-symbolizer --obj=libexample.so --functions=linkage 0x1a2b4 0x1a2f0

# 也可以整段栈交给 ndk-stack 处理
adb logcat -b crash | ndk-stack -sym out/lib/arm64-v8a`,
      },
      {
        type: "callout",
        tone: "danger",
        title: "符号化失败的三种常见原因",
        text: "一是 so 被 strip，只剩导出符号；二是 ABI 目录拿错，把 arm64 的地址喂给 armeabi-v7a 的符号；三是 build-id 不匹配，设备上的包与归档的符号不是同一次构建。排查时先对 build-id，再对 ABI，最后才怀疑地址偏移。上线前把带符号的 so 按版本归档，比出事之后重新构建更可靠。另外，tombstone 默认只保留最近若干个，线上问题要及时从 dropbox 或日志平台捞取，否则会被新崩溃覆盖。",
      },
    ],
    interview: [
      {
        q: "PathClassLoader 与 DexClassLoader 有什么区别？",
        level: "高频",
        a: "两者都继承 BaseDexClassLoader，区别在 dex 的来源与用途：PathClassLoader 加载应用已安装的 APK 与系统路径，通常是进程启动时由 zygote 创建；DexClassLoader 可以从任意路径加载 dex/jar，用于插件化、热修复或动态功能。双亲委派让它们先查父加载器，避免核心类被替换，但实现上仍有「自己先找」的变体，所以插件化需要处理类冲突与资源冲突。真正决定一个类能否被找到的，是它所在 dex 是否在该 ClassLoader 的 dex 列表里。",
      },
      {
        q: "speed 与 speed-profile 编译模式怎么选？",
        level: "高频",
        a: "speed 在安装时全量 AOT，启动快但安装慢、占空间大，适合系统应用或对首启极敏感的场景；speed-profile 只编译 profile 覆盖的热点，安装快、包体小，未覆盖的路径回落到 JIT 与解释器，首启可能略慢。多数应用商店包使用 speed-profile，再配合 Baseline Profile 把关键路径提前覆盖。选择时要看「安装时长、存储占用、首启与日常流畅度」四个指标，而不是只看启动耗时。后台 dexopt 还会在空闲时补编译，所以首次安装后的表现会随时间变化。",
      },
      {
        q: "ART 的并发复制 GC 为什么能做到短暂停？",
        level: "进阶",
        a: "它把堆按 region 划分，GC 与 mutator 并发执行复制，靠 read barrier 保证 mutator 读到的是转发后的新地址，只在根扫描与部分阶段短暂停顿。复制式回收避免碎片，分配用 bump pointer 很快。代价是需要额外的转发空间与读屏障开销，且并发线程会抢 CPU。分代与 LOS 进一步降低复制量。理解这些机制，才能解释为什么「GC 次数不多但卡顿」：可能是读屏障、后台编译或内存带宽，而不是 GC 暂停本身。",
      },
      {
        q: "tombstone 里有地址但没有函数名，怎么办？",
        level: "进阶",
        a: "先把地址与设备上的 so 对齐：确认 ABI、确认 build-id 与构建产物一致，再用未剥离的 so 做 llvm-symbolizer 或 ndk-stack。若 so 已被 strip，只能靠导出符号与反汇编推断，精度很差，所以发版时必须归档符号。若地址看起来离谱，检查是否把运行时绝对地址当成了 ELF 虚拟地址，以及栈是否被覆盖导致 unwind 失败。最后用 addr2line 交叉验证行号，避免内联导致的错位。",
      },
      {
        q: "如何判断一次 OOM 是 Java 堆、native 堆还是虚拟内存？",
        level: "系统",
        a: "先看 logcat 的 OOM 信息与 dumpsys meminfo：Java 堆接近上限且有频繁 GC，说明是对象分配问题；native 堆大但 Java 堆正常，要查 bitmap、解码器、JNI 分配；虚拟地址空间耗尽则常见于大量线程栈、mmap 或 fd 泄漏。再看 /proc/<pid>/smaps 与 status 的 VmPeak、VmSize、Threads 计数。三类 OOM 的修复方向完全不同：调缓存、释放 native 资源、还是减少线程与映射。混为一谈会做出无效优化。",
      },
      {
        q: "线上 native crash 率突然升高，但代码没改，可能是什么原因？",
        level: "系统",
        a: "先排除「代码没改」的假设：依赖库、NDK 版本、编译器优化、so 打包方式、甚至系统 OTA 都可能改变行为。检查是否有新机型或新系统版本进入、是否换了 ABI 分包、是否开启了新的渲染或相机路径。对比 tombstone 的 signal 与 fault address 分布，看是否集中在同一 so 或同一偏移；再看 build-id 是否与符号归档一致，避免把符号化错误当成新崩溃。最后核对发版流水线，确认没有把 debug 符号或不同优化级别的 so 混进包里。",
      },
    ],
    quiz: [
      {
        q: "JNI 局部引用表的默认容量大约是多少？",
        options: [
          "128",
          "512",
          "8192",
          "16",
        ],
        answer: 1,
        explanation:
          "ART 的 JNI 局部引用表默认约 512 个，循环里创建 jstring、jobject 而不 DeleteLocalRef 很容易溢出，abort message 会明确写 local reference table overflow。",
      },
      {
        q: "tombstone 里的 backtrace 只有地址，最可能的原因是？",
        options: [
          "so 被 strip 或符号文件与设备版本不一致",
          "没有开启 SELinux",
          "应用没有申请 READ_LOGS",
          "设备没有 root",
        ],
        answer: 0,
        explanation:
          "backtrace 的地址需要未剥离的符号与匹配的 build-id 才能翻译成函数名。strip、ABI 拿错或构建不一致都会导致只有地址。root 与 SELinux 影响的是能否取到 tombstone，不影响符号化。",
      },
      {
        q: "关于 speed-profile 编译，下面哪句正确？",
        options: [
          "它只适用于系统应用",
          "它在安装时编译所有方法",
          "它只编译 profile 覆盖的热点，其余走 JIT 与解释器",
          "它完全不生成 oat 文件",
        ],
        answer: 2,
        explanation:
          "speed-profile 依据 profile 选择热点方法做 AOT，未覆盖的路径由 JIT 与解释器兜底。全量编译是 speed 模式，verify 才是不编译只校验。",
      },
    ],
  },
  {
    id: "hal-treble-selinux",
    domainId: "framework",
    module: "渲染与系统",
    title: "HAL、Treble 与 SELinux：系统与厂商的边界",
    subtitle: "为什么 system.img 能单独升级，以及 avc denied 到底在拒绝谁。",
    minutes: 48,
    difficulty: 3,
    tags: ["Treble", "HAL", "HIDL", "SELinux", "VINTF"],
    keyPoints: [
      "Treble 把 system 与 vendor 拆成可独立升级的两个世界，用稳定接口与 VINTF 兼容性矩阵约束彼此。",
      "HAL 从 HIDL 演进到 AIDL：前者用 hwbinder 与 hwservicemanager，后者复用 binder 生态并支持稳定版本化。",
      "VINTF 的 manifest 描述「提供了什么」，compatibility matrix 描述「要求什么」，OTA 与开机都会校验二者是否匹配。",
      "init.rc 负责拉起 HAL 服务并指定 SELinux 域，file_contexts、service_contexts、property_contexts 决定标签，neverallow 在编译期兜底。",
      "应用沙箱由 uid、SELinux 域与 seccomp 共同构成；privileged 权限还要 privapp 白名单，系统服务的权限边界靠 service_manager 规则收口。",
    ],
    sections: [
      {
        type: "p",
        text: "Treble 之前，system 与 vendor 是一起编译、一起升级的一整块：framework 直接链接厂商的 HAL 实现，接口一变就要整包重刷。Android 8.0 引入 Treble，把厂商实现放进 vendor 分区，用稳定接口与版本化描述把两边隔开，system.img 才能独立升级，GSI 也才有存在的基础。这条边界不是抽象的架构图，而是由 VINTF 清单、SELinux 标签、init.rc 服务定义与 binder 服务注册共同落实的。理解它，才能解释「为什么 HAL 明明在跑，framework 却找不到」「为什么加了一个 allow 还是 avc denied」这类问题。这条边界既是升级契约也是安全契约：system 不能依赖 vendor 的私有实现，vendor 也不能随意访问 system 的数据。下面从分区与 VINTF、接口演进、init 与 SELinux、权限边界四个角度拆开。",
      },
      {
        type: "h",
        text: "分区、VNDK 与 VINTF",
      },
      {
        type: "p",
        text: "Treble 之后，system 分区放 framework 与系统应用，vendor 分区放厂商 HAL、固件与内核模块，product 与 odm 进一步细分可定制内容。VNDK 把「厂商可以依赖的 framework 库」固定下来，LLNDK 固定更底层的 libc、liblog 等接口，避免 vendor 直接依赖随时会变的私有库。APEX 又把部分系统组件模块化，让它们能随 Mainline 更新而不必整体升级 system。分区的意义不只是文件摆放，而是升级单元与责任边界：system 由 Google/ROM 团队维护，vendor 由芯片与 OEM 维护，二者的交集必须被显式描述。分区边界也决定了调试路径：vendor 进程的 tombstone、dmesg 与 system 侧不总是同一套采集方式，排查时要先确认进程属于哪个分区。VNDK 的版本与 vendor 的 api_level 绑定，跨版本复用 vendor.img 时最容易在这里出问题，表现为「库在但符号找不到」。APEX 的更新粒度更细，但其中的库仍受 linker namespace 与 VINTF 约束，不能随意越界访问 vendor 的私有接口。",
      },
      {
        type: "p",
        text: "VINTF 用两份 XML 描述这个交集：manifest 声明「我提供了哪些 HAL、哪些版本、跑在哪个进程」，compatibility matrix 声明「我要求 vendor 提供哪些 HAL、最低版本是多少」。system 的 matrix 与 vendor 的 manifest 要在 OTA 与开机时校验，kernel 还有独立的 kernel compatibility matrix。校验不通过时，轻则某个 HAL 不可用，重则开机失败。checkvintf 与 lshal 是最直接的工具：前者比对矩阵，后者列出当前注册的 HAL 实例。很多「升级后相机打不开」的问题，本质是 vendor 的 manifest 没有声明新版本要求的接口。matrix 里每一项都有可选与必选之分，optional 的 HAL 缺失不会阻止开机，但相关功能会静默降级，这类问题比开不了机更难查。读 matrix 时要区分 required 与 optional，前者缺失会让 OTA 直接失败，后者只是功能降级。VINTF 还约束 kernel 与 framework 的兼容性，kernel 版本过低时即使 HAL 齐全也可能无法开机。manifest 由 init 在开机时汇总，动态注册的 HAL 会出现在 lshal 里，但不会自动补进静态清单。",
      },
      {
        type: "h",
        text: "HIDL 与 AIDL HAL",
      },
      {
        type: "p",
        text: "HIDL 是 Treble 的第一代接口描述语言：用 .hal 文件定义包与版本，hidl-gen 生成代理与桩，传输走 hwbinder，注册到 hwservicemanager，支持 passthrough 与 binderized 两种模式。它解决了「接口稳定」的问题，但引入了一套独立的类型系统、独立的传输与独立的工具链，和 Android 的 AIDL 生态割裂。Android 11 起引入 AIDL HAL，复用 binder 与 servicemanager，用 @VintfStability 标记稳定接口，版本管理交给 AIDL 的 frozen API。新 HAL 基本以 AIDL 为主，HIDL 进入维护状态，但存量设备还会长期共存。HIDL 的 passthrough 模式把实现编译进调用方进程，binderized 才走跨进程，两者在调试时的表现完全不同：前者没有独立进程，后者才能用 lshal 看到实例。AIDL HAL 的稳定化要求接口只能做向后兼容的演进，删除或改签名需要升版本并保留旧接口。选型时不要只看「新」，要看设备生命周期：存量 HIDL 继续维护，新接口优先 AIDL，混用时注册与权限要分别配置。",
      },
      {
        type: "table",
        headers: ["维度", "HIDL", "AIDL HAL", "影响"],
        rows: [
          ["传输", "hwbinder", "binder（与系统服务一致）", "决定注册方式与权限配置"],
          ["服务注册", "hwservicemanager", "servicemanager", "影响 lshal 与 service list 的可见性"],
          ["接口描述", ".hal + hidl-gen", ".aidl + @VintfStability", "决定工具链与代码生成方式"],
          ["版本管理", "包版本 + hash", "frozen API + 版本号", "影响升级兼容与接口演进"],
          ["现状", "维护模式，存量设备使用", "新 HAL 默认选择", "影响新项目的技术选型"],
        ],
      },
      {
        type: "h",
        text: "init.rc、SELinux 与权限边界",
      },
      {
        type: "p",
        text: "HAL 进程由 init 拉起：init.rc 里的 service 声明可执行文件、class、user/group 与 seclabel，init 按 class 与 trigger 启动它，并在退出时按 oneshot 语义决定是否重启。SELinux 决定「谁能访问谁」：file_contexts 给设备节点与可执行文件打标签，service_contexts 给 binder 服务名打标签，property_contexts 给属性打标签，type enforcement 规则描述域与类型之间的允许操作。neverallow 规则在编译期检查策略是否被放宽到危险程度，user 构建上违反 neverallow 会直接编译失败。init 的 seclabel 只是「请求进入哪个域」，真正的域转换还要看 type_transition 与 allow 规则是否允许。服务名、进程名与 SELinux 域三者不一致，是 HAL 起不来时最常见的组合问题。调 HAL 起不来时，先看 init 的 service 状态与 dmesg，再看 avc，最后才怀疑接口实现。",
      },
      {
        type: "code",
        title: "一个 HAL 服务的策略、标签与启动项",
        language: "bash",
        code: `# hal_example.te：域、服务类型、设备类型与最小允许集
type hal_example_default, domain;
type hal_example_service, service_manager_type;
hal_attribute(hal_example)
type hal_example_device, dev_type;
type hal_example_exec, exec_type, vendor_file_type, file_type;

init_daemon_domain(hal_example_default)
hal_server_domain(hal_example_default, hal_example)

allow hal_example_default hal_example_device:chr_file rw_file_perms;
allow hal_example_default hal_example_service:service_manager { add find };

# file_contexts：给节点与可执行文件打标签
/dev/example_dev                                  u:object_r:hal_example_device:s0
/vendor/bin/hw/android.hardware.example-service   u:object_r:hal_example_exec:s0

# service_contexts：给 binder 服务名打标签
android.hardware.example.IExample/default         u:object_r:hal_example_service:s0

# init.rc：拉起服务并绑定域
service vendor.example-hal /vendor/bin/hw/android.hardware.example-service
    class hal
    user system
    group system
    seclabel u:r:hal_example_default:s0`,
      },
      {
        type: "p",
        text: "运行时最常见的失败是 avc denied：dmesg 或 logcat 里会写明源域、目标类型、目标类别与所需权限，例如 scontext、tcontext、tclass 与 permissive 值。修复方式不是简单加一条 allow，而是先判断标签是否打错：设备节点是不是被 ueventd 的规则打成了别的类型，服务是不是注册到了错误的域。audit2allow 可以生成候选规则，但它只根据拒绝日志反推，容易放宽过多权限，只能作为开发参考。user 构建上不要用 permissive 域上线，也不要用 setenforce 0 掩盖问题。如果必须在调试时放宽，也要限定到具体域与具体类型，并在提交前删掉。如果拒绝来自 vendor 域访问 system 文件，优先考虑把接口移到 HAL，而不是给 vendor 加读权限。策略调试的目标是「最小可用」，不是「没有拒绝」；每加一条 allow 都要能说清它对应哪个合法访问。读 avc 日志时还要注意 permissive=1 的行，它们不会真正阻止访问，但说明策略缺规则。",
      },
      {
        type: "p",
        text: "应用侧的边界由三层组成：uid 把应用数据隔离，SELinux 的 untrusted_app 域限制它能访问的文件与 binder 服务，seccomp 过滤危险系统调用。组件能否被外部拉起由 android:exported 与 intent-filter 决定，权限则由 normal/dangerous/signature/privileged 分级，系统应用还要 privapp-permissions 白名单。system_server 持有大量高权限，但它也不是无限制的：它同样受 SELinux 域约束，访问 vendor 服务要经过 service_manager find 检查。把敏感逻辑放进普通应用进程，指望「系统会给权限」，是权限模型上最常见的误解。exported 的组件即使有权限保护，也要考虑 intent 伪造与 PendingIntent 可变性的问题。三者叠加才是完整的沙箱，单独依赖 uid 或 SELinux 都不足以限制一个已经被攻破的进程。权限边界的核心问题是「谁在什么上下文里代表谁」，混淆这一点，再多的 allow 也只是在扩大攻击面。应用进程即使拿到 signature 权限，也只能调用 framework 暴露的接口，不能直接访问 HAL 的 binder 节点。",
      },
      {
        type: "code",
        title: "现场排查：策略、HAL 与 VINTF",
        language: "bash",
        code: `# 确认 SELinux 是否 enforcing，以及最近的拒绝记录
adb shell getenforce
adb shell dmesg | grep "avc: denied" | tail -20

# 列出已注册的 HAL 实例，确认目标服务是否真的起来了
adb shell lshal | grep -i example
adb shell service list | grep -i example

# 查看 VINTF 清单与兼容性（部分设备提供 checkvintf）
adb shell checkvintf 2>/dev/null || true
adb shell getprop | grep -E "ro.vendor.api_level|ro.product.first_api_level"`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "加 allow 之前先确认标签",
        text: "大量 avc denied 的根因是标签错误：设备节点被 ueventd 打成了默认类型、HAL 可执行文件没有 vendor_file_type、binder 服务名与 service_contexts 不匹配。直接加 allow 会让策略越来越宽，最终触发 neverallow 或掩盖真正的越权。正确顺序是先用 ls -Z 与 restorecon 确认标签，再决定是修标签还是补规则。标签对了，规则才有意义，否则只是把错误固化。如果同一拒绝在 permissive 与 enforcing 下表现不同，先确认是不是 neverallow 被绕过，而不是策略已经正确。把每一次拒绝都追到具体的访问路径，策略才会收敛，而不是越补越宽。",
      },
    ],
    interview: [
      {
        q: "Treble 要解决的核心问题是什么？",
        level: "高频",
        a: "核心是把「系统框架」与「厂商实现」解耦，让 system 分区可以独立升级而不必重新适配整套 HAL。做法是稳定接口加版本化描述：HAL 通过 HIDL/AIDL 暴露固定接口，vendor 与 system 各自携带 manifest 与 compatibility matrix，升级时校验二者是否兼容。配套的还有 VNDK/LLNDK 限制厂商依赖、SELinux 划定访问边界、GSI 提供可替换的 system 镜像。没有 Treble，一次 Android 大版本升级往往意味着整包重做，厂商跟进周期以季度计。",
      },
      {
        q: "manifest 与 compatibility matrix 有什么区别？",
        level: "高频",
        a: "manifest 描述「我提供了什么」：哪些 HAL、什么版本、在哪个进程、对应的接口是哪个。compatibility matrix 描述「我要求什么」：framework 需要 vendor 至少提供哪些 HAL、版本下限是多少、哪些是可选的。OTA 与开机时会把 system 的 matrix 与 vendor 的 manifest 对比，也会把 vendor 的 matrix 与 system 的 manifest 对比，两边都匹配才允许继续。kernel 还有单独的 matrix。升级后 HAL 不可用，先看这两份文件是否有一边没更新。",
      },
      {
        q: "avc denied 出现了，应该按什么顺序排查？",
        level: "进阶",
        a: "先读完整日志：scontext 是源域，tcontext 是目标类型，tclass 是对象类别，permissive 表示是否处于宽容模式。再用 ls -Z、ps -Z 确认标签是否与预期一致，排除 ueventd 或 restorecon 打错标签的情况。然后判断是「应该允许但规则缺失」还是「本来就不该访问」，前者补最小 allow，后者修调用方。audit2allow 只能给候选，不能直接上线。最后在 user 构建与 neverallow 下验证，确保没有放宽到危险程度。",
      },
      {
        q: "HIDL 与 AIDL HAL 的主要差异是什么？",
        level: "进阶",
        a: "HIDL 有独立的 .hal 描述、hidl-gen 工具链、hwbinder 传输与 hwservicemanager 注册，类型系统与 Java/AIDL 不同；AIDL HAL 复用 binder 与 servicemanager，用 @VintfStability 标记稳定接口，版本管理走 frozen API。AIDL 的优点是生态统一、工具链熟悉、与系统服务一致，缺点是稳定化约束需要严格遵守。HIDL 仍在存量设备上运行，新 HAL 基本转向 AIDL。两者会长期共存，调试时要先确认目标服务用的是哪套注册机制。",
      },
      {
        q: "为什么 privileged 应用还需要 privapp-permissions 白名单？",
        level: "系统",
        a: "放在 /system/priv-app 只代表「有资格申请」，不代表「自动获得」。privapp-permissions 明确列出每个预置包可以拿哪些 signature|privileged 权限，开机扫描时 PMS 校验，超出白名单会拒绝该应用甚至阻止开机。这样即使预置应用被替换或提权，也不能静默获得通话、定位等能力。它把授权决定留在 ROM 侧，而不是应用 manifest 里。调试时看到「push 到 priv-app 还是没权限」，先查白名单与包名是否一致。",
      },
      {
        q: "system_server 权限很大，它的边界在哪里？",
        level: "系统",
        a: "system_server 运行在 system_server 域，仍然受 SELinux 约束：访问 vendor 服务要通过 service_manager find，读写文件要匹配 type enforcement，越权同样会产生 avc denied。它的高权限来自 uid 与域的组合，而不是「没有边界」。应用通过 binder 调用它时，AMS/PMS 还会做 uid、permission、appops 与 exported 检查。所以设计系统服务时要把「谁可以调用」写进权限与 SELinux 规则，而不是假设调用方一定是可信的。",
      },
    ],
    quiz: [
      {
        q: "VINTF 的 compatibility matrix 描述的是什么？",
        options: [
          "SELinux 的 allow 规则集合",
          "APK 的签名证书链",
          "设备提供了哪些 HAL 与版本",
          "某一侧要求对方提供哪些 HAL 与最低版本",
        ],
        answer: 3,
        explanation:
          "manifest 描述「我提供什么」，compatibility matrix 描述「我要求什么」。二者在 OTA 与开机时交叉校验，不匹配会导致 HAL 不可用或开机失败。",
      },
      {
        q: "AIDL HAL 默认注册到哪个服务管理器？",
        options: [
          "zygote",
          "hwservicemanager",
          "servicemanager",
          "vndservicemanager",
        ],
        answer: 2,
        explanation:
          "AIDL HAL 复用系统 binder 生态，注册到 servicemanager；HIDL 使用 hwbinder 与 hwservicemanager。vndservicemanager 服务的是 vendor 进程的独立句柄空间。",
      },
      {
        q: "关于 neverallow，下面哪句正确？",
        options: [
          "它是运行时的拒绝日志",
          "它在编译期检查策略是否被放宽到危险程度",
          "它只对 userdebug 构建生效",
          "它可以用 setenforce 0 绕过",
        ],
        answer: 1,
        explanation:
          "neverallow 是编译期断言，违反时构建失败，用来防止策略被无意放宽。avc denied 才是运行时拒绝；setenforce 影响的是 enforcing 状态，不能绕过 neverallow。",
      },
    ],
  },
];
