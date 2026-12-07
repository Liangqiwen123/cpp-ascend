// Native Atlas · Android Framework 章节检查（A 部分）
// 约定：每个主题恰好 5 个检查项，keyPoint 为 0..4；
// chapter 是主题 sections 中第 n 个 h 标题的 0 基下标，用来把检查挂到对应章节。

export const FRAMEWORK_CHAPTER_CHECKS_A = {
  "android-boot": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "设备处于解锁状态，boot.img 被改写但没有重新生成并签名 vbmeta。上电后最可能发生什么？",
      options: [
        "bootloader 直接拒绝启动，停在 fastboot",
        "kernel 因 dm-verity 校验失败 panic，dmesg 停在挂载阶段",
        "显示橙色警告后继续启动，dm-verity 可能降级，依赖完整性的能力受限",
        "init 加载 SELinux policy 失败，卡在开机动画",
      ],
      answer: 2,
      explanation:
        "AVB 的哈希与签名放在 vbmeta 里，解锁状态下校验失败只告警不阻断；代价是 dm-verity 降级或关闭，支付类等依赖完整性的能力随后不可用。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "一个服务在 init.rc 里声明为 class main，但它要读 /data 下的目录。开机日志里该服务的 exit 行反复出现，整机启动被拖慢几十秒。最准确的判断是？",
      code: "adb shell getprop init.svc.example-worker\nadb logcat -b all -d | grep -E 'init: .*restart|Service .* exited'",
      options: [
        "init 对非 oneshot 服务会反复拉起，服务在 /data 可写前退出即形成 restart 风暴，应改为 post-fs-data 之后启动",
        "init 只会重启 oneshot 服务，该服务属于配置错误但不会循环",
        "属性服务写失败导致服务被杀，改 ro. 开头的属性即可",
        "Zygote 预加载失败，init 连带重启所有 class main 服务",
      ],
      answer: 0,
      explanation:
        "init 只在服务退出后按 class 与 onrestart 规则决定是否重启，post-fs-data 之前 /data 尚不可用，重启就变成循环，getprop init.svc.<name> 会显示 restarting。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "Zygote 预加载阶段遇到 NoClassDefFoundError。系统接下来的行为是什么？",
      options: [
        "跳过缺失的类，继续完成预加载并启动",
        "降级为解释执行，仅降低启动速度",
        "记录警告，由 AMS 在首次启动应用时重试加载",
        "直接 abort，设备进入 boot loop",
      ],
      answer: 3,
      explanation:
        "预加载失败意味着 Zygote 的堆与类状态已不可信，继续 fork 会把缺陷复制给所有应用，因此只 abort 不降级。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "SystemServer 把 WMS 放在 startOtherServices，而不是 bootstrap 批。这一顺序约束来自什么？",
      options: [
        "WMS 初始化必须等用户解锁，只能放在最后",
        "WMS 由 SystemUI 启动，system_server 只负责占位",
        "WMS 的启动耗时最长，放在后面可以与其他服务并行",
        "WMS 必须等 PMS 完成包扫描、DMS 提供显示信息，且必须在第一个 Activity 启动前就绪",
      ],
      answer: 3,
      explanation:
        "bootstrap 批是 AMS、PMS、DMS 这类地基；WMS 依赖包状态与显示状态，又必须先于 Activity 首帧，只能排在 other 批。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "设备停在开机动画，sys.boot_completed 为 0，init.svc.zygote 显示 restarting。最有效的下一步是？",
      code: "adb logcat -b events -v time | grep 'boot_progress'\nadb shell getprop init.svc.zygote\nadb shell getprop sys.boot_completed",
      options: [
        "重刷 system.img，用干净系统排除应用问题",
        "清 data 分区后重启，观察是否恢复",
        "按 boot_progress 时间轴确认最后一个完成阶段，再结合 zygote 的 exit 与重启记录定位",
        "抓 SystemUI 的 trace，先看桌面为什么没画出来",
      ],
      answer: 2,
      explanation:
        "boot_progress 事件给出各阶段完成点，缺哪一段问题就在它之前；zygote 处于 restarting 说明故障在 fork system_server 或更早，而不是桌面绘制。",
    },
  ],

  "zygote-systemserver": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "AMS 要让 Zygote 起一个应用进程，为什么走 /dev/socket/zygote 而不是给自己的 binder 服务？",
      options: [
        "binder 不支持传递 uid 与 gid",
        "socket 比 binder 拷贝次数更少",
        "Zygote 运行在 init 的进程里，无法注册 binder 服务",
        "Zygote 必须保持单线程，binder 服务端天然需要线程池，fork 后可能继承别人持有的锁",
      ],
      answer: 3,
      explanation:
        "fork 只复制调用线程，父进程其他线程持有的 malloc 与 ART 锁在子进程里永远不释放；socket 的单线程事件循环把风险降到最低，代价是自己编码请求、身份靠 SELinux 约束。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "在 preloaded-classes 里再追加 2000 个很少被应用使用的类，最可能的结果是？",
      options: [
        "每个应用的冷启动都明显变快",
        "整机常驻内存立即翻倍",
        "dex2oat 不再需要，系统改为全解释执行",
        "开机时间增加，而共享页收益递减，因为冷门类很少被命中",
      ],
      answer: 3,
      explanation:
        "预加载是拿开机时间换冷启动与写时复制共享，冷门类付出固定的开机成本却几乎不被应用到；这部分成本无法并行化。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "logcat 里 AMS、PMS、WMS 都打印了启动完成，桌面却迟迟不出现。按 boot phase 机制，最可能卡在哪里？",
      options: [
        "SurfaceFlinger 没有启动，应用无法申请 Surface",
        "Zygote 没有 fork 出 system_server",
        "AMS 的 systemReady 在等 WMS 与 PMS 状态，或某个 systemReady 里的同步 binder 调用没有返回",
        "kernel 没有挂载 /data，服务都在等 IO",
      ],
      answer: 2,
      explanation:
        "服务构造完成与 phase 推进是两件事，AMS 要在自己的 systemReady 里拉起 Home；任何 systemReady 中的同步等待都会卡住整条 phase 链。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "USAP 进程池把 fork 提前到应用启动之前，它带来的新运维问题是？",
      options: [
        "池中空闲进程容易与真实应用进程混淆，且池进程继承的环境可能与当前系统状态不一致",
        "USAP 会让 binder 事务突破 1 MB 上限",
        "USAP 取消了 specialize 阶段的 SELinux 域切换",
        "USAP 要求 Zygote 改成多线程事件循环",
      ],
      answer: 0,
      explanation:
        "省掉 fork 只是把固定开销前移，池中进程仍占内存、仍要按内存压力回收；观测时要区分空闲池进程与真正在跑的应用，否则会误判进程数。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "用户反馈「系统自己重启」，但 /data/anr 里没有 Watchdog 记录。最合理的解释是？",
      code: "adb logcat -b crash -d | grep -iE 'WATCHDOG|system_server'\nadb shell getprop ro.boot.bootreason",
      options: [
        "Watchdog 默认关闭，只有 userdebug 版本才启用",
        "Watchdog 只检查注册过的 monitor，普通 binder 阻塞、子线程死循环或 native 卡死不一定会触发",
        "Watchdog 只杀应用进程，不会碰 system_server",
        "Watchdog 记录写在内核 pstore，不在 /data/anr",
      ],
      answer: 1,
      explanation:
        "HandlerChecker 只覆盖 AMS、PMS、WMS 等注册过的对象，没触发不等于没阻塞；这类软重启还要看 bootreason 与 pstore 才能区分 kernel panic 与 init 重启。",
    },
  ],

  "ams-process": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Android 10 把 Activity 与 Task 的职责拆给 ATMS 之后，AMS 与 ATMS 的关系是？",
      options: [
        "两者是独立进程，各自维护一份进程记录",
        "ATMS 只做输入分发，进程仍由 AMS 全权管理",
        "两者同在 system_server，ATMS 管 Activity、Task 与显示区域，AMS 管进程、Service、广播、Provider 与 uid，共享 ProcessRecord 与 adj 计算",
        "AMS 被废弃，所有能力迁到 ATMS",
      ],
      answer: 2,
      explanation:
        "拆分的是接口不是状态：进程记录、组件账本与优先级计算仍是一份，ATMS 做容器与启动决策，AMS 做进程与广播的账本。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "am_proc_start 已经打印，但目标 Activity 迟迟不出现。按 startProcess 的流程，此时最可能卡在哪一段？",
      options: [
        "Intent 还没被 ATMS 解析",
        "fork 尚未返回，Zygote 还在预加载",
        "SurfaceFlinger 还没合成首帧",
        "attachApplication 之后的 bindApplication：Application.onCreate 或 ContentProvider 安装没有完成",
      ],
      answer: 3,
      explanation:
        "进程 fork 出来只完成了一半，AMS 要等 attachApplication 再下发 bindApplication，Provider 安装与 Application.onCreate 都在这条路径上串行执行。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "dumpsys activity processes 里同一个进程 curAdj=0、setAdj=900。这组数字说明什么？",
      code: "adb shell dumpsys activity processes | grep -E 'curAdj|setAdj|setProcState'\nadb shell cat /proc/<pid>/oom_score_adj",
      options: [
        "进程已经死亡，两个值只是残留",
        "计算值已更新但下发值没跟上，可能 setOomScoreAdj 失败或被后续计算覆盖，要对照 /proc 里的真实值",
        "进程是 persistent，900 才是它的正常档位",
        "两个字段含义相同，差异只是采样时间",
      ],
      answer: 1,
      explanation:
        "curAdj 是本次计算结果，setAdj 是上次真正写进内核的值；写失败不会回滚计算，所以 AMS 的记录与 /proc/<pid>/oom_score_adj 可能短暂不一致。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "两个应用互相 bindService，能否靠这条链把彼此抬到前台档？",
      options: [
        "不能无条件提升：只有调用方本身足够重要、且不超过 maxAdj 才生效，系统看的是绑定链源头",
        "能，只要 bind 成功就至少是可见档",
        "能，bind 的提升没有上限",
        "不能，bind 关系完全不参与 adj 计算",
      ],
      answer: 0,
      explanation:
        "绑定提升要同时满足「调用方重要」与 maxAdj 截断，否则一条互绑链可以把任意进程抬到前台；这也是双进程互拉失效的原因。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "关于进程死亡后的清理，下列说法正确的是？",
      options: [
        "AMS 只依赖 binder 死亡通知，没有收尸路径",
        "所有被杀进程都会被 AMS 自动重启，包括普通应用",
        "AMS 通过 binder 死亡通知与主动 kill、收尸两条路径感知，普通进程不会自动复活，persistent 进程才会被重新拉起",
        "进程死亡时 ActivityRecord 会走 finish 并把 result 回给调用者",
      ],
      answer: 2,
      explanation:
        "handleAppDiedLocked 抹掉组件记录、注销 Provider、清理广播，带 persistent 标志的进程才重启；finish 流程不回 result，这也是保活只能绕道推送与前台服务的原因。",
    },
  ],

  "process-priority-oom": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于 oom_score_adj 的语义与写入方，正确的是？",
      options: [
        "值越小越先被回收，应用可以自己设为 -1000 保活",
        "值越大越先被回收，负值只留给系统进程，应用通过组件状态间接影响它",
        "只有内核 OOM killer 会读写这个值，用户态无法干预",
        "取值范围是 0 到 100，超过 100 会被内核截断",
      ],
      answer: 1,
      explanation:
        "内核按这个值排序回收，-1000 几乎不可杀且需要相应权限；Android 把决策收到用户态，由 AMS 计算后通过 setOomScoreAdj 写入 /proc/<pid>/oom_score_adj。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一个进程既有 resumed 的 Activity，又被一个前台服务 bind。它的 adj 由什么决定？",
      options: [
        "取最有利的组件状态，resumed Activity 对应前台档",
        "把各组件的 adj 相加，越多的组件越优先",
        "取最低的组件状态，避免进程被过度提升",
        "由 bind 它的服务端进程决定",
      ],
      answer: 0,
      explanation:
        "档位是组件状态的聚合而不是多套 API，规则是取最有利者；maxAdj 与「只有足够重要的调用方才能提供提升」负责防止无限叠加。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "新内核上 lmkd 改读 /proc/pressure/memory。some 与 full 分别表示什么？",
      code: "adb shell cat /proc/pressure/memory\nadb shell getprop | grep -E 'ro.lmk|ro.config.low_ram'",
      options: [
        "some 是空闲页数量，full 是缓存页数量",
        "some 是 swap 使用率，full 是 zram 压缩率",
        "两者都是 minfree 的分级阈值，只是采样窗口不同",
        "some 表示有任务因内存停顿，full 表示所有任务都停顿",
      ],
      answer: 3,
      explanation:
        "PSI 衡量的是「卡不卡」而不是「剩多少」，能避开内存看似充足但已在频繁直接回收的误判；触发后 lmkd 仍按 adj 选人，同档再比 RSS 与最近活跃时间。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "缓存进程被 freezer 冻结之后，下列判断正确的是？",
      options: [
        "冻结等于保活，进程不会再被回收",
        "冻结会把进程提升到前台服务档",
        "冻结后进程仍属缓存档，内存压力上来时照样被回收，只是不再占用 CPU",
        "冻结只对 64 位进程生效，32 位进程会被直接杀死",
      ],
      answer: 2,
      explanation:
        "冻结解决的是空转抢 CPU 的问题，不改变 adj；另外 Android 12 起的 phantom process 限制管的是应用 fork 出的子进程，与 LMK 是两套机制。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "1 像素 Activity、无声音频这类保活手段，为什么长期看反而更差？",
      options: [
        "系统能从组件状态与唤醒频率识别这类模式，把应用降进更冷的 App Standby 分桶，连带正常后台任务一起受限",
        "这些手段会直接触发 native crash",
        "这些手段会让应用无法申请通知权限",
        "系统会强制把应用切换到前台服务，只增加耗电而不影响其他任务",
      ],
      answer: 0,
      explanation:
        "保活是在和掌握全部组件状态与唤醒记录的调度器博弈；更现实的做法是把必须及时的工作交给前台服务，其余交给 JobScheduler 或 WorkManager 并接受批处理延迟。",
    },
  ],

  "binder-ipc": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "「Binder 只有一次拷贝」的准确含义是？",
      options: [
        "往返一次调用总共只拷贝一次",
        "发送方用户态到内核页一次，接收方从自己的映射直接读；往返仍是两次内核中转",
        "数据完全不经过内核，直接写进对端用户态",
        "每次 transact 在发送方和接收方各拷贝一次，共两次",
      ],
      answer: 1,
      explanation:
        "驱动 copy_from_user 把数据放进内核页，再挂到目标进程 mmap 的缓冲区上；相比 socket 省掉接收方那次拷贝，但单程仍要经过内核。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "压测时偶发 TransactionTooLargeException，但单个 Parcel 只有 200 KB。最可能的原因？",
      code: "adb shell cat /proc/<pid>/maps | grep binder",
      options: [
        "200 KB 已经超过单次事务上限",
        "binder 驱动把每个 Parcel 复制了两份，实际占用 400 KB",
        "只有 oneway 调用会触发这个异常",
        "1 MB 是进程级映射预算，并发事务共享这块区域，多个大 Parcel 同时在飞就会一起超限",
      ],
      answer: 3,
      explanation:
        "阈值不是「单次 1 MB」，而是整块映射减去头部与偏移开销；大对象应改走 fd 加 ashmem 或 memfd，而不是继续塞 Parcel。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "服务已经 addService 成功，客户端 checkService 却返回 null。最可能的原因是？",
      options: [
        "binder 驱动崩溃，所有句柄失效",
        "客户端没有 INJECT_EVENTS 权限",
        "SELinux 的 service_manager find 规则拒绝了查询，或服务注册在另一个 servicemanager（hwservicemanager 与 vndservicemanager）",
        "handle 0 不是 servicemanager，而是应用自己",
      ],
      answer: 2,
      explanation:
        "handle 0 固定是 context manager，名字到句柄的映射由它维护；注册成功但查不到通常是 find 被拒或句柄空间被 Treble 拆开，而不是 binder 本身坏了。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "服务端 AIDL 默认最多 15 个工作线程，加上主线程共 16 个。A 同步调用 B、B 又同步回调 A 的接口，并发压力下最典型的问题是什么？",
      options: [
        "双方 binder 线程被占满后互相等待，形成跨进程死锁；应改 oneway 或异步回调打破等待环",
        "线程池会自动扩容到 32 个，不会出问题",
        "binder 驱动会检测到环并返回失败码",
        "只会表现为调用变慢，不会死锁",
      ],
      answer: 0,
      explanation:
        "驱动按需创建线程、超过上限就排队，同步调用链把两端线程都占住就谁也推进不了；oneway 不等待返回，但缓冲区满时同样会失败，不能当可靠队列。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "已经 linkToDeath 注册了死亡通知，调用时仍收到 DeadObjectException。原因是？",
      code: "binder.linkToDeath(recipient, 0);\nif (!binder.isBinderAlive()) {\n    // 注册与对端死亡存在竞态，重试或直接失败\n}",
      options: [
        "linkToDeath 必须在 binder 线程调用才生效",
        "注册与对端死亡之间存在竞态，通知不保证在使用代理前到达，每次跨进程调用仍要捕获 DeadObjectException",
        "DeadObjectException 只会在服务端抛业务异常时出现",
        "死亡通知只对系统服务生效，普通服务无效",
      ],
      answer: 1,
      explanation:
        "正确写法是先 linkToDeath 再检查 isBinderAlive 并重试，同时保留调用侧兜底；重连成功后要重新注册，旧 recipient 不会迁移到新代理。",
    },
  ],

  "ams-activity": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Android 10 拆分后，ATMS 与 AMS 仍然共享的是什么？",
      options: [
        "同一份 ProcessRecord 与 adj 计算，两者都在 system_server 内",
        "各自独立的进程记录，通过 binder 同步",
        "同一个 binder 线程池，因此不会互相阻塞",
        "同一份 PackageManagerService 的包扫描结果，但进程记录不共享",
      ],
      answer: 0,
      explanation:
        "拆的是接口而不是状态：ATMS 做 Activity、Task 与显示区域的决策，AMS 保留进程、Service、广播、Provider 与 uid 管理，优先级计算仍是一套。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "为什么把初始化放在 ContentProvider 里能保证「进程一启动就执行」，而 Application.onCreate 里的静态变量在 provider 中可能还是 null？",
      options: [
        "ContentProvider 运行在独立进程，启动更早",
        "Application 被系统延迟到第一个 Activity 才创建",
        "bindApplication 里 installContentProviders 与 provider 的 onCreate 早于 Application.onCreate",
        "provider 在 Zygote 预加载阶段就完成初始化",
      ],
      answer: 2,
      explanation:
        "顺序是 ClassLoader 与 Instrumentation、makeApplication、Application.onCreate，而 provider 的安装与 onCreate 在 Application.onCreate 之前；代价是 provider 拖慢每次进程启动，异常直接变成进程崩溃。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "onResume 已经执行完，用户看到的仍是白屏。按 ClientTransaction 与首帧链路，最可能缺的是哪一步？",
      options: [
        "addView 之后 relayout 未完成，或 Surface 还没有 queueBuffer 提交首帧",
        "Activity.onCreate 没有执行",
        "Application 没有创建，上下文为空",
        "Intent 没有被 ATMS 解析",
      ],
      answer: 0,
      explanation:
        "handleResumeActivity 之后才 addView，ViewRootImpl 要走 relayout 申请 Surface、再经 Choreographer traversal 绘制并 queueBuffer，系统才会移除启动窗口。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "同一个 Activity 用不同 data 启动两次，声明了 singleTask 却没有复用。机制上的解释是？",
      options: [
        "singleTask 不支持带 data 的 Intent",
        "必须同时声明 singleInstance 才会复用",
        "只有带 FLAG_ACTIVITY_NEW_TASK 才可能复用，与 data 无关",
        "复用判定与 component、data、flag 都相关，不同 data 可能生成不同的 ActivityRecord，看起来像 singleTask 失效",
      ],
      answer: 3,
      explanation:
        "判断依据是 dumpsys 里任务的 affinity 与 ActivityRecord 的 Intent 是否一致，而不是只看 launchMode 声明。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "输入 ANR 触发，但 traces 里主线程栈看起来正常。下一步最应该看什么？",
      code: "adb shell ls /data/anr\nadb shell dumpsys input | grep -E -A 6 'FocusedWindow|PendingEvent'",
      options: [
        "直接加大 input dispatch timeout，绕过问题",
        "binder 线程与 RenderThread 是否卡在 Surface 分配或对端调用，以及当时的 CPU 与 IO 状态",
        "把 UI 改成全部在子线程绘制",
        "关闭硬件加速，排除 GPU 因素",
      ],
      answer: 1,
      explanation:
        "ANR 的判定在 system_server（输入 5 秒未完成分发），但根因常在应用侧被间接拖住：主线程可能只是等 Surface 或 binder，单看 Java 栈会误判。",
    },
  ],

  "activity-task-stack": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "「同一个 Activity 类只能存在一个实例」这句话错在哪里？",
      options: [
        "Activity 类在运行时会被复制成多个 Class 对象",
        "只有 singleInstance 允许一个类有多个实例",
        "系统按类名哈希，最多允许 4 个实例",
        "一个类可以对应多个 ActivityRecord，分属不同 Task、进程甚至用户；单例是复用规则的结果",
      ],
      answer: 3,
      explanation:
        "容器树是 RootWindowContainer、DisplayContent、Task、ActivityRecord 的层级，记录才是实例；Task 既是返回栈单位也是最近任务单位。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "FLAG_ACTIVITY_CLEAR_TOP 与 FLAG_ACTIVITY_SINGLE_TOP 同时使用，目标 Activity 是 standard。结果是什么？",
      options: [
        "总是销毁重建目标实例",
        "抛 IllegalArgumentException",
        "复用栈中已有实例并回调 onNewIntent，因为 SINGLE_TOP 让它不必重建",
        "清空整个 Task 后新建一个实例",
      ],
      answer: 2,
      explanation:
        "CLEAR_TOP 默认销毁目标及其之上的记录，叠加 SINGLE_TOP 后改为复用并回调 onNewIntent；不带 SINGLE_TOP 时才是重建。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "manifest 里把 taskAffinity 改成了自定义字符串，但启动后仍落在原 task。最可能的原因？",
      options: [
        "启动时没带 FLAG_ACTIVITY_NEW_TASK，也没有声明 allowTaskReparenting",
        "taskAffinity 只能由系统赋值，应用改不了",
        "必须同时声明 singleInstance",
        "必须把 Activity 放到独立进程",
      ],
      answer: 0,
      explanation:
        "affinity 只在 NEW_TASK 或 allowTaskReparenting 场景参与找 task 与搬 task；从通知与桌面启动通常自带 NEW_TASK，才会看到 affinity 生效。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "在 singleTask 页面之间用 startActivityForResult，经常拿不到结果。机制上的原因是？",
      options: [
        "singleTask 页面不能作为 result 的接收方",
        "result 只能跨进程传递",
        "CLEAR_TOP 清掉的中间记录被直接销毁，resultTo 链断裂，调用者收到取消或什么都收不到",
        "必须在 onActivityResult 里手动调用 setResult",
      ],
      answer: 2,
      explanation:
        "finish 会把 result 回给 resultTo 指向的调用者，而被 CLEAR_TOP 清掉的记录没有这个机会；需要可靠回传时应改用与生命周期绑定的 ActivityResultRegistry。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "分屏下两个 Activity 都报告 RESUMED，但只有一个能接收输入。判断依据是什么？",
      code: "adb shell dumpsys activity activities | grep -E 'mResumedActivity|visible='",
      options: [
        "两个都能接收，只是事件按 z-order 轮流分发",
        "焦点在显示区级别唯一，只有 top-resumed 的窗口持有焦点并接收事件，另一个可见但不可交互",
        "输入由应用自己决定发给哪个 Activity",
        "只有处于 PAUSED 的窗口才能接收输入",
      ],
      answer: 1,
      explanation:
        "Android 10 的 multi-resume 让分屏两个页面都能处于 RESUMED，但焦点仍只有一个；把「可见」当成「可交互」是多窗口适配最常见的误判。",
    },
  ],

  "component-launch": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "startActivity 已经返回，页面却还没创建。原因是？",
      code: "adb shell am start -W -n com.example/.MainActivity\nadb shell dumpsys activity activities | grep -E 'ResumedActivity|mLastPaused'",
      options: [
        "前半段同步 binder 到 ATMS 只拿到决策结果，后半段 ATMS 用 oneway 把 ClientTransaction 发给应用，onCreate 还没执行",
        "startActivity 内部有一个异步线程池，创建被排队",
        "ATMS 要等首帧绘制完成才返回",
        "startActivity 必须等目标进程 resume 才返回结果码",
      ],
      answer: 0,
      explanation:
        "方向反转是关键：调用方同步等 ATMS 的解析结果，ATMS 反向 oneway 投递事务后立即返回；能抛出的异常都发生在同步那一段。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "冷启动时 startSpecificActivity 发现目标进程不存在，接下来发生什么？",
      options: [
        "直接丢弃请求，等用户再点一次",
        "请求被 startProcessAsync 挂起，进程 attach 并完成 bindApplication 后才继续 realStartActivityLocked",
        "先把 ClientTransaction 发过去，进程起来再补",
        "由 Launcher 先启动进程，ATMS 只做记录",
      ],
      answer: 1,
      explanation:
        "冷启动耗时主要花在 fork、specialize、Application 初始化与 Provider 安装上，这些都在目标进程里串行发生，ATMS 只是把启动挂起等它可用。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "ClientTransaction 里的 LaunchActivityItem 与 ResumeActivityItem 由谁按序执行？",
      options: [
        "system_server 的 ActivityThread",
        "binder 线程池直接执行，无需切线程",
        "Choreographer 的 vsync 回调",
        "应用主线程的 TransactionExecutor",
      ],
      answer: 3,
      explanation:
        "scheduleTransaction 最终落成一条发往主线程 H 的消息，主线程忙时事务就排队，这正是「点击有响应但页面迟迟不出现」的常见形态。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "targetSdk 31 的应用没有自定义启动页，冷启动仍会看到系统生成的闪屏。它的退出时机由什么决定？",
      options: [
        "固定显示 1 秒后自动消失",
        "Application.onCreate 结束时立即移除",
        "等窗口绘制与首帧提交的信号，可用 setOnExitAnimationListener 控制退出动画",
        "由 Launcher 的启动动画结束时间决定",
      ],
      answer: 2,
      explanation:
        "Android 12 起 starting window 统一为 SplashScreen，移除要等「窗口已绘制」信号；移除早了露白底，移除晚了用户多盯几百毫秒。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "startActivityForResult 的结果「永远不回来」，机制上可能的原因是？",
      options: [
        "调用者实例被 launchMode 清掉或进程死亡，resultTo 链找不到目标；且 result 投递本身是 oneway",
        "resultCode 必须是 RESULT_OK 才会投递",
        "必须使用 Fragment 才能收到结果",
        "系统只允许 3 个并发的 forResult 请求",
      ],
      answer: 0,
      explanation:
        "ATMS 沿 resultTo 找到调用者后用 scheduleSendResult 回投，调用者不在了就无处投递；AndroidX 的 ActivityResultRegistry 用生命周期注册规避这类丢失。",
    },
  ],

  "wms-surface-input": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "「WMS 持有应用的 Surface」这句话为什么不对？",
      options: [
        "WMS 只管 View 树，不参与窗口管理",
        "WMS 决定层级、位置、可见性与输入区域，Surface 由应用在 relayout 后拿到并绘制，两边靠 WindowToken 与 WindowState 对齐",
        "Surface 由 SurfaceFlinger 直接交给应用，WMS 不参与",
        "应用直接向 SurfaceFlinger 注册图层，无需 WMS",
      ],
      answer: 1,
      explanation:
        "窗口是权限与策略的载体，Surface 是像素的载体，View 只是内容生产者；三者由 ViewRootImpl 串起来，又分别由 WMS、SurfaceFlinger 与应用进程负责。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "ViewRootImpl.setView 之后，requestLayout 到真正拿到 Surface 之间发生了什么？",
      options: [
        "立刻 measure、layout 并创建 Surface",
        "直接 queueBuffer，由 SF 反推窗口尺寸",
        "只打上 traversal 标记，等下一个 vsync 的 Choreographer 回调里 measure、layout，再同步 relayoutWindow 申请 Surface",
        "等待 WMS 主动推送 Surface，应用不做请求",
      ],
      answer: 2,
      explanation:
        "relayout 是同步 binder 调用，WMS 在 system_server 里算最终 frame 并返回 Surface；WMS 忙时应用主线程就卡在这一次调用上，表现为掉帧但 CPU 不高。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "滑动过程中弹出悬浮窗，应用收到 ACTION_CANCEL 而不是 ACTION_UP。原因是什么？",
      options: [
        "InputDispatcher 在窗口被移除或不可见时先发 cancel 再重新找目标，避免事件串到新窗口",
        "应用没有在 onTouchEvent 返回 true",
        "触摸区域被裁切，事件落到了下层",
        "系统手势区域拦截了这次滑动",
      ],
      answer: 0,
      explanation:
        "焦点保持机制会在目标变化时 cancel 旧的事件流；触摸区域被裁切是另一类问题，表现为事件落到别的窗口，而不是 cancel。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "要给播放器做圆角与缩放动画，选 TextureView 而不是 SurfaceView 的机制原因是？",
      options: [
        "TextureView 更省内存，SurfaceView 多一次拷贝",
        "SurfaceView 不能播放视频",
        "TextureView 不需要硬件加速",
        "TextureView 的内容合成进应用窗口 buffer，能跟随 View 的 transform 与裁切；SurfaceView 是独立图层，变换与圆角受层级限制",
      ],
      answer: 3,
      explanation:
        "独立图层省内存但有层级与裁切限制，TextureView 多一次拷贝与延迟换来与 View 体系一致的变换能力。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "dumpsys window 显示窗口 isVisible=true、mHasSurface=true、frame 正常，用户仍说黑屏。下一步最有效的是？",
      code: "adb shell dumpsys window windows | grep -E 'mHasSurface|isVisible|mFrame'\nadb shell dumpsys SurfaceFlinger --list | grep com.example.app",
      options: [
        "重装应用，排除数据损坏",
        "用 screencap 与图层 dump 对照，区分「内容没画」与「画了没合成」",
        "直接改主题的 windowBackground",
        "清应用缓存后重启",
      ],
      answer: 1,
      explanation:
        "窗口存在、Surface 存在但黑屏，说明问题在 buffer 内容或合成；screencap 与图层 dump 对照能快速分层，而不是继续在布局代码里找。",
    },
  ],

  "wms-window": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "刚 removeView 的窗口在 dumpsys 里还能看到。这是泄漏吗？",
      options: [
        "一定是泄漏，说明 removeView 没生效",
        "是 WMS 的 bug，重启可恢复",
        "只有系统窗口才会延迟删除，应用窗口不会",
        "不一定：removeView 先移入 mDyingViews，等下一帧确认 Surface 释放后才真正删除，应在稳定态判断",
      ],
      answer: 3,
      explanation:
        "进程侧 WindowManagerGlobal 维护 mViews、mRoots、mParams 与 mDyingViews 四组数组，延迟删除是设计而非泄漏；Activity 销毁后窗口仍在才是真的没 remove。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Activity 销毁后，它名下的子窗口为什么通常也会一起消失？",
      options: [
        "子窗口由 Activity 的 View 树持有，View 销毁时窗口自动 remove",
        "WMS 定时清理没有父窗口的 WindowState",
        "SurfaceFlinger 在图层失去父节点时回收窗口",
        "子窗口挂在 Activity 的 WindowToken 上，token 被移除时 WMS 会级联摘掉名下所有窗口",
      ],
      answer: 3,
      explanation:
        "token 是显示区域的经营权，也是级联清理的锚点；如果窗口用了 application context 或系统窗口类型，就没有挂在这个 token 上，Activity 退出后仍会残留。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "用 TYPE_APPLICATION_OVERLAY 加悬浮窗，用户没有在设置里授权。addWindow 返回什么？",
      code: "if (!Settings.canDrawOverlays(context)) {\n    // 引导到 ACTION_MANAGE_OVERLAY_PERMISSION\n}",
      options: [
        "ADD_PERMISSION_DENIED，因为 SYSTEM_ALERT_WINDOW 的 appop 没有授予",
        "ADD_BAD_APP_TOKEN，因为 token 类型不匹配",
        "添加成功但窗口不可见",
        "静默失败，没有返回值",
      ],
      answer: 0,
      explanation:
        "addWindow 逐项校验 type、权限、token、display 与 session，overlay 走 appop 通道；权限通过后仍可能被企业策略或后台限制拒绝，那类拒绝不一定抛异常。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "在动画的每一帧里修改 LayoutParams，代价是什么？",
      code: "adb shell dumpsys gfxinfo com.example.app framestats | head -30\nadb shell atrace -t 3 -b 8192 view wm",
      options: [
        "没有额外代价，属性变化只影响绘制",
        "会触发一次 GC",
        "每帧触发一次同步 relayout，WMS 忙时应用主线程卡在 binder 上，表现为掉帧但 CPU 不高",
        "只会增加内存占用，不影响帧率",
      ],
      answer: 2,
      explanation:
        "relayout 只在首帧、参数变化或尺寸可能变化时发生，普通动画帧只更新 buffer 与 transform；把参数变化塞进动画等于每帧一次跨进程同步调用。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "判断「谁盖住了谁」，正确的方式是什么？",
      options: [
        "比较窗口的创建时间，后创建的在上",
        "看 DisplayArea 树里 type 决定的基准层与父子、兄弟顺序，layer 只是结果",
        "比较 window size，大的在上",
        "看进程的 adj，adj 低的在上",
      ],
      answer: 1,
      explanation:
        "type 决定基准层，同父节点下再按 mSubLayer 与添加顺序排序；Android 12 之后转场还会通过 reparent 临时改写父子关系，所以「被盖住」可能是父节点换了而不是 layer 算错。",
    },
  ],

  "wms-surface-control": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "应用退出后 SurfaceFlinger 里仍有残留图层。排查起点应该是什么？",
      options: [
        "看 SurfaceControl 由谁创建：WMS 创建的归 WMS，应用自己 new 的 child 归应用；Surface.release 不等于图层释放",
        "看 Surface 是否调用了 release，release 后图层必然消失",
        "看应用是否触发了 GC",
        "看 binder 线程数是否超限",
      ],
      answer: 0,
      explanation:
        "Surface 是生产者句柄，SurfaceControl 是图层遥控器，三者的引用计数各自独立；图层残留要顺着创建者与 release 路径查，而不是看 Surface 有没有释放。",
    },
    {
      chapter: 3,
      keyPoint: 1,
      q: "转场时把一个子图层挂到动画容器下，却只改了 parent 没有同步 position，画面会闪一下。机制原因是什么？",
      options: [
        "位置完全不变，position 是绝对坐标",
        "transaction 会被 SF 拒绝",
        "子图层会自动居中",
        "绝对位置按新父的变换链重新计算，视觉上跳一下；同一次 transaction 里改 parent、position 与 alpha 可把跳变藏进动画首帧",
      ],
      answer: 3,
      explanation:
        "position 在父坐标系里解释，crop 在图层自身坐标系里解释；只改 parent 等于换了坐标系却没换坐标，转场动画必须同批提交。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "先 setAlpha 再 queueBuffer，为什么有时看起来没生效？",
      options: [
        "alpha 只对系统窗口生效",
        "两次调用落在不同的 transaction 批次，SF 按 apply 顺序执行而不是按代码顺序；应把相关修改放进同一个 transaction",
        "queueBuffer 会覆盖 alpha 设置",
        "必须调用 commit 才能设置 alpha",
      ],
      answer: 1,
      explanation:
        "Transaction 是写时复制状态机，apply 后在下一次 vsync 随合成生效；BLASTBufferQueue 合并 buffer 与 transaction 后，跨批次的调用顺序才决定最终状态。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "BLAST 相对传统 BufferQueueLayer 的关键变化是什么？",
      options: [
        "取消 vsync，改为应用自己控制上屏时机",
        "去掉 acquire fence，合成不再等待 GPU",
        "只保留一个 pending buffer，由 setBuffer 显式写入并与几何同批生效，减少一次 IPC 与一帧等待",
        "把合成搬到应用进程，SF 只做展示",
      ],
      answer: 2,
      explanation:
        "BufferStateLayer 让 buffer 与属性变更同帧，同步事务才成为可能；代价是调试路径变长，dumpsys 要同时看 BLASTBufferQueue 与 layer 两侧。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "dumpsys SurfaceFlinger --layers 显示 layer 存在、父子与 transform 正常，但画面停住不动。最可能是哪一层的问题？",
      code: "adb shell dumpsys SurfaceFlinger --layers | grep -E 'Layer|parent|buffer'\nadb shell dumpsys SurfaceFlinger --latency 'com.example/com.example.MainActivity#0'",
      options: [
        "layer 层：SurfaceControl 创建失败",
        "buffer 层：生产者没 queue、buffer 被 abandon 或 acquire fence 未 signal",
        "事务层：apply 被后来的 transaction 覆盖",
        "显示层：display 被关闭",
      ],
      answer: 1,
      explanation:
        "取证顺序是 layer 是否存在、父子与 transform、再到 buffer 与 fence；多数黑屏或停帧是 buffer 没来，而不是合成失败。",
    },
  ],

  "wms-insets-multiwindow": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "为什么不能把 getInsets(statusBars).top 缓存成一个固定 padding？",
      options: [
        "insets 的可见性与大小随系统栏、IME、刘海与手势区变化，getInsets 返回的是当前可见部分，常驻值要用 getInsetsIgnoringVisibility 的语义区分",
        "insets 的坐标系是屏幕而不是窗口",
        "只有 IME 会让 insets 变化",
        "getInsets 只能调用一次",
      ],
      answer: 0,
      explanation:
        "getInsets、getInsetsIgnoringVisibility 与 isVisible 三者语义不同，混用就会出现键盘收起后留白或手势导航下多让一块；insets 的坐标系是窗口，分屏两半的值可能不同。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "在 WindowInsetsAnimation 的 onProgress 里调用 requestLayout，会发生什么？",
      options: [
        "没有影响，动画回调里本来就应该重新布局",
        "会抛 IllegalStateException",
        "动画期间反复测量布局导致掉帧；应只改 translation 或 padding，动画结束后再落一次最终布局",
        "会取消系统的 inset 动画",
      ],
      answer: 2,
      explanation:
        "onProgress 跑在帧回调里，不能做耗时操作也不能触发 requestLayout；另外最后一帧不等于最终 insets，结束后仍要按真实值布局一次。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "分屏下用 Display.getSize 计算布局为什么容易错？",
      code: "adb shell dumpsys window displays | grep -E 'Display:|mDisplayFrames'\nadb shell wm size",
      options: [
        "它返回的是窗口尺寸，但不含 insets",
        "它返回物理屏尺寸，而应用实际可用的是窗口尺寸；应该用 getCurrentWindowMetrics 的 bounds 与 insets",
        "它只能在主线程调用",
        "它返回的是 dp 而不是 px",
      ],
      answer: 1,
      explanation:
        "多窗口把屏幕尺寸拆成窗口尺寸，DisplayMetrics 描述物理屏，WindowMetrics 才是当前窗口边界；多显示器与折叠态下差异更大。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "声明了 android:configChanges 为 orientation 与 screenSize，但在 onConfigurationChanged 里什么都不做。后果是什么？",
      options: [
        "系统仍会销毁重建，声明无效",
        "应用会直接崩溃",
        "旋转被系统禁用",
        "资源已按新配置切换，但布局仍按旧尺寸计算，出现错位；应重新读取 WindowMetrics 或更新布局参数",
      ],
      answer: 3,
      explanation:
        "configChanges 只是把重建责任交回应用，不改变资源已经切换的事实；分屏拖动分割线会连续触发尺寸变化，重活应延后到拖动结束。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "转屏后第一帧出现明显的偏移或闪一下，随后才恢复正常。机制上的解释是？",
      options: [
        "GPU 驱动在转屏时丢了第一帧",
        "insets 变化触发 requestLayout 与配置变化触发重建交错，重建后的第一帧可能仍用旧 insets；布局时应重新读取当前 insets 而不是沿用缓存",
        "主题的 windowBackground 在转屏时被重置",
        "WMS 在转屏时必须丢弃第一个 transaction",
      ],
      answer: 1,
      explanation:
        "insets、焦点与配置三者不同步就会出现留白、错位与点不动；定位时用 dumpsys 对照当前 frame、insets 与 configuration，再核对应用收到的回调顺序。",
    },
  ],
};
