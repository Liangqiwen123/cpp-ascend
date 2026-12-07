// Native Atlas · Android Framework · 章节集成检查扩展
// 为原有 48 个 Framework 专题各补 2 道集成题，共 96 题。
// chapter 取该专题非 sub 的 h 标题的 0 基下标，keyPoint 固定为 5 与 6。
// 集成题强调机制、时序与失败模式的组合，不复用原有检查的提问角度。

export const FRAMEWORK_CHAPTER_CHECKS_EXTRA = {
  "android-boot": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "锁定设备上只重刷了 system.img，没有重新生成并签名 vbmeta。设备能过 bootloader，却在上电后反复重启、停在开机画面。最符合机制的判断是？",
      options: [
        "bootloader 校验 boot.img 失败，锁定状态下直接停在 fastboot",
        "init 在 first stage 用 vbmeta 里的 root hash 建立 dm-verity，读取 system 时逐块校验失败，I/O 报错后超时重启",
        "Zygote 预加载时读不到 framework.jar，抛异常后 abort",
        "PMS 扫描时发现 system 分区签名不一致，拒绝挂载 data",
      ],
      answer: 1,
      explanation:
        "AVB 把 system 的 root hash 放进 vbmeta，真正的逐块校验发生在 init first stage 建立的 dm-verity 上；bootloader 只校验自己直接加载的镜像，所以故障点被推到了挂载阶段。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "OTA 后首次开机，boot_progress 时间轴显示 zygote 预加载与 system_server 构造都正常，但 pms_scan_start 到 pms_ready 之间多出 40 秒，桌面因此晚出现。最合理的解释是？",
      options: [
        "预加载列表变长，preload 阶段被整体拉长",
        "内核驱动 probe 变慢，dmesg 里能看到超时记录",
        "OTA 让已安装包的 oat 失效，PMS 在扫描阶段重新校验与编译，把 pms_ready 推后",
        "SurfaceFlinger 合成能力下降，首帧提交被推迟",
      ],
      answer: 2,
      explanation:
        "boot_progress 已经把慢的段落圈定在 PMS 扫描；OTA 后 dex 与 oat 不匹配会触发重新编译，这段成本落在 pms_ready 之前，与 Zygote 预加载无关。",
    },
  ],

  "zygote-systemserver": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "服务 A 在 onBootPhase(PHASE_SYSTEM_SERVICES_READY) 里同步调用服务 B 的接口，而 B 要到 PHASE_BOOT_COMPLETED 才建立所需缓存。开机停在这两个阶段之间。最准确的解释是？",
      options: [
        "同一 phase 的回调按注册顺序对所有服务串行广播，A 在 B 尚未处理更晚 phase 时调用它，只能拿到未就绪状态或阻塞，phase 链因此停住",
        "所有服务同时收到同一 phase，B 一定已经就绪，问题在别处",
        "phase 只对 SystemUI 生效，system_server 内部不受影响",
        "A 的调用会被 Watchdog 捕获，Watchdog 只重启 B",
      ],
      answer: 0,
      explanation:
        "boot phase 是同一阶段对所有已注册服务依次广播，A 在自己的回调里依赖 B 更晚阶段才建立的状态，等于把顺序倒置；主线程被占住后后续 phase 无法推进。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "某厂商服务在 onBootPhase(PHASE_BOOT_COMPLETED) 里抛出 RuntimeException，logcat 只有一行 Failed to boot service，随后开机动画重播。最准确的解释是？",
      options: [
        "异常被吞掉，该服务不再收到后续 phase 回调，其他服务正常",
        "startBootPhase 捕获后重新抛出，system_server 退出，init 重启 zygote，整机软重启",
        "Watchdog 检测到异常并只重启该服务进程",
        "init 只重启该服务所在的 class，其他进程不受影响",
      ],
      answer: 1,
      explanation:
        "startBootPhase 对每个服务的回调包了 try，但捕获后仍会 rethrow；system_server 退出会带走 zygote，init 按服务声明重启 zygote，于是表现为软重启而不是单点降级。",
    },
  ],

  "ams-process": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用 A 的 :worker 进程当前处于 cached，A 又在这个进程里启动一个前台服务并调用 startForeground。关于进程创建，正确的是？",
      options: [
        "会新建进程，前台服务必须独占一个进程",
        "会先杀掉旧进程再新建，保证状态干净",
        "不会新建：startProcess 先按进程名与 uid 命中已有记录，之后只重算 adj 与进程状态",
        "只有 persistent 应用才会复用已有进程",
      ],
      answer: 2,
      explanation:
        "进程身份是 uid 加进程名，组件变化只改变组件记录与 adj；startProcess 只有在查表未命中时才通过本地 socket 请求 Zygote fork。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用进程被 SIGKILL 后，客户端先收到 binder 死亡通知，随后 AMS 才打印 am_proc_died。为什么清理要以 AMS 的 handleAppDied 为准？",
      options: [
        "客户端死亡通知只保证调用方知道对端不可用，进程记录与组件状态的权威在 AMS，由它统一清理并决定是否重启",
        "客户端通知会直接删除 AMS 里的进程记录，所以两者完全等价",
        "死亡通知只对 persistent 进程有效，普通应用只能等 AMS",
        "AMS 的清理只是日志，实际状态由应用自己上报",
      ],
      answer: 0,
      explanation:
        "死亡通知是给调用方的失败信号，不承担系统侧状态维护；组件记录、provider、服务重启策略都归 AMS，由它在一个一致的时间点收口。",
    },
  ],

  "process-priority-oom": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用切到后台后，UI 进程仍有最近任务里的 ActivityRecord，而 :push 进程的服务已 stop、没有其他组件。两者都落在缓存区间时，谁先被 LMK 选中？",
      options: [
        "UI 进程先被杀，因为 Activity 已经 stop",
        "两者 adj 相同，按进程创建时间先后",
        "无组件的 :push 落在 empty 档，adj 高于仍有 ActivityRecord 的缓存进程，先被回收",
        "由应用调用 onTrimMemory 的顺序决定",
      ],
      answer: 2,
      explanation:
        "adj 是组件状态聚合的结果，empty 档高于 cached 档；绑定、前台服务等关系消失后，进程会掉到更靠前被回收的位置。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "应用在 onTrimMemory(TRIM_MEMORY_COMPLETE) 里立刻释放大图，仍在同一秒被 lmkd 杀掉，而且没有 onLowMemory 回调。最准确的解释是？",
      options: [
        "lmkd 按内存水位与 adj 直接选择并 kill 进程，回调只是尽力通知，不构成先通知后回收的保证",
        "应用没有在 manifest 注册 lowmemory 权限，回调被系统忽略",
        "TRIM_MEMORY_COMPLETE 只发给前台进程，后台进程收不到",
        "被杀说明 onTrimMemory 抛了异常，进程进入崩溃流程",
      ],
      answer: 0,
      explanation:
        "回调是让应用提前让出内存的协作信号，回收决策在 lmkd 与内核侧；把资源释放依赖在这个回调上，等于假设系统一定会等应用。",
    },
  ],

  "init-rc-service": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "某服务声明为 oneshot，处理完一次任务后退出。此时客户端 connect 到它由 init 创建的 socket，会发生什么？",
      options: [
        "connect 直接失败，因为服务进程已经退出",
        "connect 成功，因为监听 fd 仍在 init 手里；但没有人 accept，请求排在 backlog 里直到超时",
        "init 会关闭 socket，客户端立即收到 ECONNREFUSED",
        "init 会为每个连接 fork 一个新的服务实例",
      ],
      answer: 1,
      explanation:
        "socket 由 init 创建并长期持有，oneshot 只表示退出后不再拉起；监听还在，所以 connect 能成功，但没有进程 accept，请求只能等在队列里。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "某服务在 on boot 里启动，启动时要读一个由 class late_start 服务写入的属性；大量设备上它循环重启，改成 sleep 30 仍偶发。最合理的修法是？",
      options: [
        "把服务改成 oneshot，避免循环重启",
        "把该服务提前到 class core，靠顺序保证属性已写入",
        "把属性改成 ro. 前缀，保证启动时一定存在",
        "用 on property:vendor.example.ready=1 触发启动，把依赖关系交给属性事件表达",
      ],
      answer: 3,
      explanation:
        "属性 trigger 把时序关系显式化，sleep 与 class 先后都只是概率；ro. 前缀只影响可写性，并不能让值提前就绪。",
    },
  ],

  "systemserver-watchdog": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "Watchdog 判定超时后只杀掉 system_server，用户最终看到的却是整机软重启。机制上的原因是？",
      options: [
        "system_server 是 zygote 的子进程，它退出后 zygote 随之退出，init 按声明重启 zygote，应用进程全部被清理",
        "Watchdog 同时向 init 发送 reboot 命令",
        "应用检测到 system_server 死亡后自行退出",
        "内核在 system_server 退出时触发 panic",
      ],
      answer: 0,
      explanation:
        "zygote 与 system_server 是父子关系，system_server 死亡会让 zygote 结束，init 再把 zygote 拉起来；所以单进程崩溃被放大成一次软重启。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "一次软重启后，dropbox 里的 system_server_watchdog 记录显示主线程栈停在 BinderProxy.transact，事务发往一个普通应用进程。最合理的根因判断是？",
      options: [
        "Watchdog 误判，应在量产机上关闭",
        "该应用主线程被长任务占住，system_server 的同步调用无法返回，主线程被拖过 Watchdog 阈值",
        "应用进程已被 LMK 杀死，所以一定是内核问题",
        "system_server 内存不足，与 binder 无关",
      ],
      answer: 1,
      explanation:
        "system_server 反向调用应用（provider、service、IApplicationThread）也是同步 binder；应用主线程不返回，system_server 主线程就一起被拖住，栈上看到的就是这次 transact。",
    },
  ],

  "process-fork-exec": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "有人提议把应用进程的创建改成 fork 之后 exec app_process，与 Zygote 现在的做法相比，会失去什么？",
      options: [
        "每次启动都要重新初始化 ART 与预加载类，冷启动变慢，也失去跨进程共享的只读页",
        "无法再为目标进程设置 uid",
        "无法继承任何文件描述符",
        "不能再使用 binder 进行跨进程通信",
      ],
      answer: 0,
      explanation:
        "fork 不 exec 的全部意义就是复用 zygote 已经初始化的运行时与预加载页；exec 换掉地址空间，这些成果全部作废，只剩 pid 与部分 fd 还能沿用。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "从 Zygote fork 出的应用进程，PSS 在启动后持续上升，而 Zygote 自身的共享页没有减少。最准确的解释是？",
      options: [
        "Zygote 的页被整体复制了一份，共享已经消失",
        "COW 在写入时才复制，应用运行中逐步触碰预加载页，私有脏页增加，共享页仍按比例计入各进程 PSS",
        "PSS 上升说明内存泄漏，必须立刻 dump hprof",
        "fork 后父子共享同一份页表，写入会直接改到父进程",
      ],
      answer: 1,
      explanation:
        "COW 的复制发生在写时，PSS 把共享页按共享进程数摊分；运行期触碰越多私有页越多，这是共享机制的正常成本，不等于泄漏。",
    },
  ],

  "app-zygote-usap": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "开机后短时间内连续冷启动多个应用，USAP 池被迅速用空，后续启动出现明显的延迟尖峰。最准确的解释是？",
      options: [
        "池空后应用启动直接失败，用户看到闪退",
        "池满会触发 lmkd 杀掉缓存应用腾出位置",
        "每个 USAP 进程可以被多个应用重复 specialize",
        "池空后 zygote 回退到普通 fork，页表与 fd 复制成本重新出现；补充池进程也需要时间",
      ],
      answer: 3,
      explanation:
        "USAP 的收益是把 fork 的固定成本前移，池被用掉后只能现场 fork 或等待补充；延迟尖峰正是这部分成本又回到了启动路径上。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "设备上同时存在 usap32 与 usap64 两个池。一个 32 位应用冷启动时，系统会怎么用这两个池？",
      options: [
        "64 位 USAP 可以直接 specialize 成 32 位进程",
        "系统会重启 zygote 来切换 ABI 再启动应用",
        "ABI 不匹配不能复用，请求落到对应的池，命中失败则回退普通 fork",
        "usap32 只是统计项，实际并不参与启动",
      ],
      answer: 2,
      explanation:
        "USAP 的价值来自继承对应 zygote 的地址空间与 ABI，池按 ABI 分开；跨池命中没有意义，只能等匹配的池或退回普通 fork。",
    },
  ],

  "binder-ipc": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "把 AIDL 方法里的 500 KB byte[] 从 in 改成 inout 后，压测开始偶发 TransactionTooLargeException。最准确的解释是？",
      options: [
        "inout 要在返回时把服务端修改后的数组再写回，请求与回复各自占用事务预算，双向叠加后更容易超限",
        "inout 会把数组复制两份进同一个 Parcel，体积翻倍但仍只占一个缓冲区",
        "改成 in 后服务端拿不到数据，所以自然不会失败",
        "TransactionTooLargeException 只与数组元素类型有关",
      ],
      answer: 0,
      explanation:
        "inout 是双向序列化，请求与回复分别消耗各自方向的 binder 预算；大数组应改为 fd 或共享内存，或者只传 in。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "客户端在 binderDied 回调里直接重试原来的代理对象，仍然收到 DeadObjectException。最合理的修正是？",
      options: [
        "binderDied 只回调一次，重试前必须重启整个应用进程",
        "服务端重启后 handle 不变，失败一定是权限问题",
        "先调用 flushPendingCommands 清理未完成事务即可",
        "原代理持有的 handle 已经失效，必须重新从 ServiceManager 取新代理，并在新代理上重新注册死亡通知",
      ],
      answer: 3,
      explanation:
        "死亡通知只是告知旧连接不可用；服务重启会得到新的 binder 节点与句柄，旧代理不会自动复活，重连后还要重新挂死亡监听。",
    },
  ],

  "ams-activity": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "ATMS 日志显示 ActivityRecord 已经是 RESUMED，但应用侧 onResume 尚未执行，dumpsys 里也显示 RESUMED。最准确的解释是？",
      options: [
        "ATMS 的状态记录有误，实际并没有 resume",
        "系统侧先推进记录状态，再由 oneway 事务驱动应用侧生命周期；主线程被占时两侧会短暂不一致",
        "应用进程已经死亡，正在等待重启",
        "ClientTransaction 被 binder 丢弃，只能手动重发",
      ],
      answer: 1,
      explanation:
        "生命周期由系统侧状态机与客户端事务执行共同完成，二者不在同一时刻；判断卡点要看应用主线程栈与事务队列，而不是只看 dumpsys 的状态字段。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "系统在后台回收进程后用户返回，Activity 重建并恢复了输入框内容，但 ViewModel 里的列表是空的。最准确的解释是？",
      options: [
        "ViewModel 只活在进程内，saved state 走 Bundle 持久化；跨进程死亡要恢复数据只能靠 SavedStateHandle 或磁盘",
        "ViewModel 会自动序列化进 Bundle，为空说明序列化失败",
        "系统会保留 ViewModel 直到用户主动退出应用",
        "onSaveInstanceState 会保存 ViewModel 的所有字段",
      ],
      answer: 0,
      explanation:
        "ViewModel 的生命周期止于进程，Bundle 只保存开发者显式写入的轻量状态；需要跨进程恢复的业务数据必须落到 SavedStateHandle 或持久化存储。",
    },
  ],

  "activity-task-stack": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用 A 启动应用 B 的一个 Activity，该 Activity 声明 allowTaskReparenting 为 true；随后用户从桌面启动 B。这个 Activity 会落到哪个 task？",
      options: [
        "永远留在 A 的 task 里，reparenting 只影响动画",
        "立刻新建一个独立的 task",
        "被销毁，并由 B 重新创建一份",
        "迁回 B 的 affinity 对应的 task，因为 reparenting 在 B 的 task 进入前台时触发",
      ],
      answer: 3,
      explanation:
        "reparenting 改变的是 ActivityRecord 归属的 task；当 affinity 匹配的 task 回到前台时，这条记录会被搬过去，返回栈语义也随之改变。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "用户从最近任务划掉应用后再点图标进入，界面看起来还是上次的页面，但日志显示 Activity 是新建的，进程没有变化。最准确的解释是？",
      options: [
        "进程被杀，系统用快照启动了一个新进程",
        "Activity 被冻结后解冻，并没有重建",
        "划掉 recents 移除了 task 与 ActivityRecord，进程作为缓存保留；再次启动重建 Activity，页面靠 saved state 恢复",
        "应用自己调用了 recreate，与 recents 无关",
      ],
      answer: 2,
      explanation:
        "移除 task 销毁的是窗口与记录，不是进程；重建时 Bundle 里保存的实例状态让页面看起来连续，但对象与 View 都是新的。",
    },
  ],

  "component-launch": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "startActivity 在应用主线程同步调用，ATMS 处理时又要反向调用应用的 IApplicationThread，为什么不会互相等死？",
      options: [
        "ATMS 在自己的 binder 线程池里同步等待应用返回",
        "startActivity 本身是 oneway 调用，应用发完就返回",
        "反向调用是 oneway，ATMS 投递事务后不等待应用执行完成",
        "应用主线程会主动让出 CPU 给 ATMS 处理",
      ],
      answer: 2,
      explanation:
        "第一段是同步 binder 拿结果，第二段方向反转且用 oneway 投递；如果第二段也是同步，主线程等 ATMS、ATMS 等主线程就会立刻死锁。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "冷启动时目标进程已经存在但仍处于 attach 过程中，此时又有一个启动请求进来。AMS 通常怎么处理？",
      options: [
        "把新的启动挂起，等 attachApplication 之后与先前的请求一起 realStart，不会重复起进程",
        "再起一个同名进程分担新请求",
        "直接丢弃第二个请求",
        "立刻返回 RESULT_CANCELED 给调用方",
      ],
      answer: 0,
      explanation:
        "进程启动与 attach 是一次性的，启动请求在进程就绪前排入等待；attachApplication 回来后按记录继续 realStart，重复起进程只会造成状态分裂。",
    },
  ],

  "binder-thread-pool": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "服务端把全部 AIDL 方法都改成 post 到主线程执行，并在 binder 线程里同步等待执行结果。并发请求上来后会发生什么？",
      options: [
        "binder 线程把任务投到主线程后同步等待，主线程串行处理，吞吐降到单线程且容易被长任务拖死",
        "主线程会自动扩容 binder 线程池来分担",
        "binder 驱动会把请求转到新的工作线程执行",
        "主线程执行 binder 不受线程池限制，性能更好",
      ],
      answer: 0,
      explanation:
        "binder 线程的价值是并行处理请求；把执行搬回主线程再同步等待，等于把线程池的并发全部收敛到一条主线程，长任务还会连带拖住所有请求。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "某进程 binder 线程数已达上限，线程栈都停在 futex 等待，所有接口一起变慢而没有单个接口特别慢。取证时最有效的判断是？",
      options: [
        "直接把 max_threads 调大，问题自然消失",
        "线程多说明 CPU 不足，换更高主频即可",
        "只能重启进程，线程池问题无法取证",
        "看每个线程等待的对象与 perfetto 的事务时序，若都等同一把进程内锁则是内部串行化，而不是线程池不够",
      ],
      answer: 3,
      explanation:
        "线程池打满只是症状，栈上的等待对象才说明原因；若多个线程等同一把进程内锁，扩线程只会增加排队者，必须缩短持锁区间。",
    },
  ],

  "aidl-oneway": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "oneway 接口在服务端做权限校验失败时，调用方最终会看到什么？",
      options: [
        "抛出 SecurityException，因为 binder 驱动在入队时就会检查",
        "只看到方法正常返回，失败无法回传，因为 oneway 没有 reply",
        "调用方本地检查权限并抛出异常",
        "系统弹出权限申请对话框",
      ],
      answer: 1,
      explanation:
        "权限校验发生在服务端代码里，oneway 没有 reply 通道，异常与失败都传不回来；需要可靠结果的操作必须用同步调用或额外的确认协议。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "两个不同客户端同时向同一服务发送 oneway 更新，服务端处理顺序与各自客户端的调用顺序都不一致。原因是？",
      options: [
        "binder 保证全局 FIFO，不一致说明服务端内部有并发处理",
        "oneway 完全不保证任何顺序，包括同一客户端",
        "保序只针对同一节点同一发送线程；不同客户端各自入队，到达顺序由调度决定",
        "需要给 FLAG_ONEWAY 设置优先级位",
      ],
      answer: 2,
      explanation:
        "驱动只维护每个节点每条发送线程的队列顺序；跨客户端没有全局顺序，跨线程也没有。需要确定顺序时应由服务端做版本号或序列化比较。",
    },
  ],

  "atms-result": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "同一个 Activity 里注册两个 launcher，用它们启动同一个目标 Activity，两个结果会不会串？",
      options: [
        "registry 用 key 区分请求，每次 launch 对应独立记录与 requestCode，结果按 key 回到对应回调",
        "必须手动指定不同的 requestCode 才能区分",
        "系统按调用先后顺序匹配结果",
        "一定会串，只能给每个请求加随机数",
      ],
      answer: 0,
      explanation:
        "registry 把 key 映射成稳定的请求标识并保存 pending 记录；并发请求各占一条记录，回传时按标识派发，不依赖调用顺序。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "A 用 forResult 启动 B，B 又用 forResult 启动 C；用户从 C 返回，A 收到的是什么？",
      options: [
        "C 的结果直接透传给 A",
        "系统把 B 与 C 的结果合并后交给 A",
        "A 会先后收到两次结果",
        "各段独立：C 的结果回 B，B 决定自己的 setResult 再回 A，链式不会自动透传",
      ],
      answer: 3,
      explanation:
        "resultTo 只指向直接调用者；每一跳都要自己 setResult 才会继续向上回传，中间层不设置就是 RESULT_CANCELED。",
    },
  ],

  "activity-embedding": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "被嵌入的 secondary Activity 在另一侧 Activity 获得焦点后仍报告 RESUMED。它什么时候会收到 onPause？",
      options: [
        "失去焦点就立即 onPause",
        "只要仍在同一 task 且可见就可能保持 RESUMED，失去焦点不等于 onPause，只有不可见或进入后台才回调",
        "嵌入状态下永远不会 onPause",
        "与单窗口下完全一致，焦点变化必然触发",
      ],
      answer: 1,
      explanation:
        "嵌入改变的是容器与可见性判断；焦点在显示区级别唯一，但生命周期跟着可见性与 task 状态走，不能再用单窗口的焦点等于前台来推断。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "被嵌入的 Activity 声明了 configChanges 处理尺寸变化，但拖动分隔条后内容被裁切。最合理的修法是？",
      options: [
        "把 resizeableActivity 设为 false",
        "改用 singleTask 启动",
        "在 onConfigurationChanged 里按新容器尺寸重新布局，或去掉 configChanges 交给系统重建",
        "关闭硬件加速",
      ],
      answer: 2,
      explanation:
        "configChanges 只是把重建责任交回应用，资源已按新配置切换而布局没更新就会出现裁切；要么自己响应，要么让系统重建。",
    },
  ],

  "wms-surface-input": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "点击无响应，dumpsys input 显示 touched window 是正确的，但应用主线程 trace 停在 relayoutWindow。最准确的解释是？",
      options: [
        "窗口不可见，输入事件被系统直接丢弃",
        "InputDispatcher 的焦点为空，事件没有目标",
        "触摸区域被 SystemUI 的窗口吞掉",
        "主线程被 relayout 的同步 binder 占住，输入事件在 InputChannel 里排队，超过 5 秒即输入 ANR",
      ],
      answer: 3,
      explanation:
        "输入命中没问题，卡在应用消费侧；relayout 是同步 IPC，system_server 忙时主线程会长时间停在里面，事件只能堆积到 ANR。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "SurfaceView 放在自己的窗口里，触摸事件如何到达它的回调？",
      options: [
        "独立图层会自动吞掉所有触摸，应用收不到",
        "输入按窗口与 touchable region 命中，SurfaceView 作为窗口内的 View 正常参与；跨窗口时受 Z 序限制",
        "SurfaceView 无法接收触摸，必须换成 TextureView",
        "需要给 Surface 单独注册 InputChannel",
      ],
      answer: 1,
      explanation:
        "独立的是图层与合成路径，输入仍然以窗口为单位命中，再交给窗口内的 View 树；跨窗口的遮挡与层级才会影响谁能拿到触摸。",
    },
  ],

  "wms-window": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "窗口尺寸从 200x200 改为 400x400，relayout 返回了一只新的 Surface。旧的那只由谁负责释放？",
      options: [
        "永远复用同一只 Surface，不会出现新的",
        "旧 Surface 由 WMS 自动释放，应用无需处理",
        "尺寸变化时 relayout 可能返回新 Surface，应用必须释放旧的，否则 buffer 会泄漏",
        "relayout 不返回 Surface，只有 addWindow 才返回",
      ],
      answer: 2,
      explanation:
        "relayout 的返回值里带着新 Surface 与尺寸标志；旧的生产者句柄必须由应用 release，WMS 只管系统侧的 WindowState 与图层。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "两个 TYPE_APPLICATION_OVERLAY 窗口发生重叠，点击落在谁身上？",
      options: [
        "按进程创建时间先后决定",
        "按 type 决定的基准层与同层内添加顺序，最上层的可触摸窗口获得；焦点另由 focusable 与 token 决定",
        "按包名字典序决定",
        "由系统随机分配，应用无法预期",
      ],
      answer: 1,
      explanation:
        "z-order 是 type 基准层加树上的相对位置，命中则按上层到下层的可触摸区域判断；能拿到触摸与能拿到焦点是两套规则。",
    },
  ],

  "wms-surface-control": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用对已经 release 的 Surface 继续执行 draw，会发生什么？",
      options: [
        "系统会自动重建一只可用的 Surface",
        "提交被拒绝或落到 abandoned 状态，BLAST 侧丢弃 buffer，画面停在最后一帧",
        "进程立即崩溃并生成 tombstone",
        "SurfaceFlinger 继续播放旧 buffer，没有任何影响",
      ],
      answer: 1,
      explanation:
        "Surface 只是生产者的句柄，release 之后它与图层、BufferQueue 的连接已被拆开；再写入不会生效，也不会自动恢复，必须重新走 relayout 申请。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "BLAST 的 sync 事务与普通 transaction 的关键差别，为什么它能减少一帧等待？",
      options: [
        "sync 事务跳过 SurfaceFlinger 直接送显示",
        "sync 事务只在 GPU 合成路径生效",
        "sync 事务取消了 acquire fence",
        "sync 事务把 buffer 提交与几何变更绑定，并在 SF 应用后回执，应用可据此安排下一帧，避免多等一个 vsync",
      ],
      answer: 3,
      explanation:
        "普通事务是单向投递，应用无法知道何时生效；sync 事务带回执，把 buffer 与属性放进同一批，应用能据此决定下一帧的节奏。",
    },
  ],

  "wms-insets-multiwindow": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "用户快速切换输入法，把 WindowInsetsAnimation 打断，onProgress 没有走到 1。怎样保证最终布局正确？",
      options: [
        "onProgress 一定会走到 1，无需额外处理",
        "用 postDelayed 固定延时补一次布局",
        "在 onEnd 里以当前 insets 为准再落一次最终布局，不能假定 onProgress 一定到 1",
        "直接关闭系统动画，避免打断",
      ],
      answer: 2,
      explanation:
        "动画可能被新的 inset 变化或输入法切换中断，progress 的终值不保证；最终状态要以回调结束时的 insets 为准重新布局。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "分屏下 Configuration.screenWidthDp 与 WindowMetrics 给出的宽度不一致，布局该以哪个为准？",
      options: [
        "必须用 DisplayMetrics，其它都不可靠",
        "screenWidthDp 已是应用窗口的维度，但边界与 insets 仍要读 WindowMetrics，两者用途不同",
        "两者永远一致，不一致说明系统有 bug",
        "只能用 Resources.getDisplayMetrics",
      ],
      answer: 1,
      explanation:
        "screenWidthDp 在多窗口下按窗口计算，适合资源限定符；实际像素边界、insets 与最大最小尺寸要读 WindowMetrics，混用才会错位。",
    },
  ],

  "wms-relayout": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "只改 translationX 不会触发 relayout，改 LayoutParams.width 会。为什么动画优先用 translation？",
      options: [
        "translation 也会触发 relayout，只是更快",
        "两者都触发 relayout，只是时机不同",
        "translation 会触发 measure 但不触发 relayout",
        "translation 在绘制与合成阶段应用，不改变窗口 frame，不需要同步 relayout；改 LayoutParams 要走 IPC 并可能重建 Surface",
      ],
      answer: 3,
      explanation:
        "relayout 只在首帧、参数或尺寸可能变化时发生；translation 属于绘制阶段的变换，省掉了同步 IPC 与可能的 Surface 重建。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "白屏与输入 ANR 同时出现，应用主线程栈停在 relayoutWindow。如何判断是不是 system_server 侧的问题？",
      options: [
        "直接重启应用就能确认",
        "一定是应用绘制慢，与系统无关",
        "看 WMS 全局锁的持有者与 system_server 主线程栈，若锁被长任务占住则是系统侧，应用只是等待者",
        "看 GPU 使用率即可",
      ],
      answer: 2,
      explanation:
        "relayout 在应用侧是同步等待，在系统侧要拿 WMS 锁；两端栈指向同一把锁时，优化应用没有意义，必须找到 system_server 里持锁的长任务。",
    },
  ],

  "wms-token-permission": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "Activity 销毁后，代码仍持有它的 View 并调用 updateViewLayout，会发生什么？",
      options: [
        "系统自动把窗口迁移到新的 Activity",
        "没有任何影响，只打印一条警告日志",
        "token 已随记录移除，调用会抛出异常（BadToken 或 View not attached），正确做法是在销毁前 removeView",
        "系统会自动重建一个同名窗口",
      ],
      answer: 2,
      explanation:
        "窗口的生命周期绑在 token 上，token 失效后名下窗口被一起摘掉；继续操作已移除的 View 会失败，靠 try-catch 掩盖只会留下泄漏。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "工作资料用户里应用已获得 SYSTEM_ALERT_WINDOW 授权，切到主用户后 overlay 不显示。原因是？",
      options: [
        "appop 是全局一份，切换用户不会影响",
        "appop 按用户存储，主用户需要单独授予；窗口归属还受用户与显示限制",
        "必须重启设备才能让 overlay 生效",
        "overlay 只允许系统应用使用，三方应用永远不行",
      ],
      answer: 1,
      explanation:
        "运行时权限与 appops 都按用户维度保存，工作资料的授予不会漫游到主用户；多用户场景还要确认窗口添加在哪个显示与用户上。",
    },
  ],

  "displaymanager": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "窗口被移到 displayId=2 的外接屏后，density 与配置从哪里来？",
      options: [
        "统一沿用主屏的 DisplayMetrics",
        "必须 root 才能获取外接屏参数",
        "每个逻辑显示有自己的 DisplayInfo（尺寸、density、rotation），窗口的 Configuration 按所在显示更新",
        "density 是全局固定值，不随显示变化",
      ],
      answer: 2,
      explanation:
        "显示是逻辑对象，尺寸、密度与旋转都挂在 DisplayInfo 上；窗口进入新显示后配置会按该显示重算，不能拿主屏参数硬套。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "折叠屏展开与折叠时，应用应如何正确响应？",
      options: [
        "只有 density 会变化，重新读一次资源即可",
        "尺寸固定不变，无需处理",
        "必须重启应用才能适配",
        "Configuration 与 WindowMetrics 会变化，可能触发重建或 onConfigurationChanged；应按当前窗口重新计算，而不是缓存展开态尺寸",
      ],
      answer: 3,
      explanation:
        "折叠改变的是可用窗口尺寸与配置，系统会走配置变化路径；缓存某一种形态的尺寸，在另一种形态下必然错位。",
    },
  ],

  "window-transition": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "Shell 动画作用在 leash 上，应用在转场过程中修改自己的窗口属性会怎样？",
      options: [
        "应用修改的是自己窗口的图层属性，Shell 在 leash 上的变换继续生效，两者叠加可能跳变；应避免在转场中改布局",
        "应用修改会直接取消整个转场",
        "leash 会同步应用的修改，不会叠加",
        "Shell 会忽略 leash，动画立即结束",
      ],
      answer: 0,
      explanation:
        "leash 是系统侧动画的临时父节点，应用改的是自己的图层；两套变换同时作用时结果叠加，布局变化还会拉长首帧、拖慢转场。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "转场卡在 PLAYING，屏幕是黑的，但应用侧已经报告完成绘制。最该查什么？",
      options: [
        "GPU 使用率是否打满",
        "输入队列是否堵塞",
        "直接杀掉 SystemUI 重试一次",
        "Shell 的 Transitions 日志与参与者是否都 finish、leash 是否被回收；黑屏多为 start transaction 已 apply 而 finish 未提交",
      ],
      answer: 3,
      explanation:
        "转场三段是收集、播放、结束，任何一段没回调都会停在中间态；应用已绘制说明内容在，黑的是系统侧还没把 leash 交回或提交最终状态。",
    },
  ],

  "pms-install-sign": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "安装会话 commit 之后，installd 在 dexopt 阶段失败。接下来会发生什么？",
      options: [
        "PMS 汇总错误码并回滚包记录与目录，不会留下半个应用",
        "保留半装状态，等下次开机继续 dexopt",
        "只删掉 APK，保留已经建好的数据目录",
        "把应用标记为 broken 并永久禁止启动",
      ],
      answer: 0,
      explanation:
        "安装以 session 为中心，提交后的每一步失败都要回滚到一致状态；包记录、uid 与目录是一组，留下半套比失败更危险。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "用 v3 lineage 完成密钥轮换后，只支持 v1 与 v2 的老设备做覆盖安装会怎样？",
      options: [
        "老设备会自动回退到 v1 校验，安装成功",
        "lineage 在签名块里，老平台不解析它，覆盖安装失败；需要评估 minSdk 或继续保留旧密钥签名",
        "老设备能装上，但运行时会因为证书不匹配崩溃",
        "v2 能兼容读取 lineage，所以老设备不受影响",
      ],
      answer: 1,
      explanation:
        "密钥轮换的可信链由 v3 表达，只认 v1/v2 的平台看到的就是新旧证书不一致；轮换前必须确认最低支持版本，否则老用户无法升级。",
    },
  ],

  "pms-package-scan": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "OTA 后，packages.xml 里记录的某个 system 应用在新 system 分区已经不存在。PMS 开机时会怎样？",
      options: [
        "保持原记录不变，直到用户手动卸载",
        "直接开机失败，停在 logo",
        "对账时把缺失的包标记为 uninstalled 并清理其数据与 uid 记录，或按降级处理",
        "自动从网络重新下载该应用",
      ],
      answer: 2,
      explanation:
        "PMS 启动要读账本、扫分区、再与已安装状态对账；分区里消失的包必须被清掉，否则 uid、数据目录与权限记录会一直悬空。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "两个应用声明同一个 sharedUserId，第二个应用额外请求了一个权限。安装完成后权限状态是什么？",
      options: [
        "共享 uid 的权限取并集，两个包的权限都授予该 uid；前提是签名一致",
        "只有第一个包的权限生效，第二个被忽略",
        "权限按包独立存储，sharedUserId 只共享数据",
        "需要在运行时重新申请全部权限",
      ],
      answer: 0,
      explanation:
        "sharedUserId 把多个包合并成一个 uid，权限按 uid 取并集、数据共享；签名不一致时整组安装失败，不会出现半个共享身份。",
    },
  ],

  "pms-permissions": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "用户在设置里撤销某危险权限，应用进程通常会怎样？",
      options: [
        "进程继续运行，只是相关调用开始失败",
        "系统杀掉该 uid 的进程，再次使用时重新申请；正在运行的服务被终止",
        "应用会收到 onPermissionRevoked 回调并自行处理",
        "需要重启设备才真正生效",
      ],
      answer: 1,
      explanation:
        "撤销权限会改变进程的能力边界，系统选择杀掉进程让状态重新收敛；依赖旧能力的后台任务与服务会一并终止。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "用户对相机选择一次性授权，应用退到后台一段时间再回来，权限还在吗？",
      options: [
        "一直保留到用户手动撤销",
        "只在下次开机时统一撤销",
        "离开前台一段时间后自动撤销，进程被杀，回来需要重新请求",
        "由应用自己决定何时失效",
      ],
      answer: 2,
      explanation:
        "一次性授权由 appops 的前台模式控制，应用离开前台后会被撤销并结束进程；回来时必须重新走请求流程，不能假定授权仍然有效。",
    },
  ],

  "app-data-multiuser": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "directBootAware 的 provider 在用户解锁前访问 CE 目录里的文件，会怎样？",
      options: [
        "系统自动解密后返回内容",
        "访问失败或被拒绝，解锁前只能读 DE；组件应改用 device-protected storage",
        "会一直阻塞到用户解锁为止",
        "可以只读方式访问，写入才失败",
      ],
      answer: 1,
      explanation:
        "CE 的密钥由锁屏凭证派生，解锁前根本没有可用密钥；directBootAware 只保证组件能跑，不代表它能读 CE 数据。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "主用户已经授予 CAMERA，工作资料用户 10 里同一个应用请求相机，会怎样？",
      options: [
        "直接继承主用户的授予",
        "必须重新安装应用才能生效",
        "由设备策略自动继承，无需用户操作",
        "权限按用户存储，用户 10 需要单独授予；uid 不同，主用户的授予不生效",
      ],
      answer: 3,
      explanation:
        "多用户下同一包在不同用户里是不同 uid、不同数据目录，运行时权限也按用户保存；跨用户的授予不会自动漫游。",
    },
  ],

  "pms-scan-order": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "APEX 更新后，依赖其中共享库的应用启动时报找不到符号。最符合机制的判断是？",
      options: [
        "APEX 只影响系统应用，三方应用不会受影响",
        "应用必须重新安装才能链接新库",
        "只能重启设备，没有别的原因",
        "共享库随 APEX 更新，旧 oat 或已加载进程与新版本不匹配；重新校验与编译后才会恢复",
      ],
      answer: 3,
      explanation:
        "APEX 在 PMS 扫描前挂载并替换共享库，版本一变，旧的编译产物与已加载映射都可能失配；系统重启后会按新库重新校验。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "OTA 把 system 分区里的应用升到比 data/app 里的 updated system app 更高版本，最终谁生效？",
      options: [
        "版本比较取高者；system 更高时会清掉 updated 标记并使用 system 包",
        "data 侧仍是 updated system app，总是 data 优先",
        "总是 system 优先，直接忽略 data",
        "两个版本冲突会让设备开机失败",
      ],
      answer: 0,
      explanation:
        "包名归属由签名与 longVersionCode 共同决定；data 覆盖 system 的前提是版本更高，system 反超后覆盖关系自然失效。",
    },
  ],

  "apk-signature-v4": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "增量安装的 APK 中某一页数据被篡改，什么时候会被发现？",
      options: [
        "安装时一次性全量校验，立刻失败",
        "只有 v1 签名会校验，v4 不校验数据",
        "缺页时内核用 Merkle 树验证该页，不匹配返回 EIO，读取失败并可回滚",
        "永远不会发现，直到用户手动扫描",
      ],
      answer: 2,
      explanation:
        "v4 把 Merkle 树放在 idsig 里，配合 fs-verity 在读取时逐页校验；增量安装正是靠这条路保证未下载完的内容也可信。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "同时带 v1 与 v2 签名的 APK 装到只支持 v1 的旧平台，会怎样？",
      options: [
        "安装失败，因为平台不认识 v2 签名块",
        "旧平台忽略签名块，按 v1 逐文件校验；v2 块存在但不影响 v1 的结果",
        "旧平台优先使用 v2，跳过 v1",
        "v1 会被自动剥离，只剩 v2",
      ],
      answer: 1,
      explanation:
        "签名块是平台按支持的最高方案解析的附加结构，旧平台看不到它，只用 v1 的逐文件摘要；这也是只带 v1 的包能被追加条目仍通过的原因。",
    },
  ],

  "split-apk": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "feature 模块在运行时下载并安装完成，已经在运行的进程能立刻使用模块里的类吗？",
      options: [
        "能，安装完成就对所有 ClassLoader 可见",
        "不能，已加载的 ClassLoader 不会自动看到新 split，需要重建 ClassLoader 或重启进程",
        "能，只要调用 SplitCompat.install 就会自动 reload",
        "必须重启设备才能生效",
      ],
      answer: 1,
      explanation:
        "split 的类通过 base 的 ClassLoader 按路径查找，安装后路径集合才更新；已创建的 ClassLoader 不会自动刷新，运行中的进程只能重建或重启。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "安装时漏掉了 xxhdpi 的 config split，应用启动后会怎样？",
      options: [
        "一定在启动时崩溃",
        "系统会自动从分发平台补齐缺失的 split",
        "安装阶段就会失败，不会装上去",
        "资源解析回退到 base 或其他密度，可能模糊但不会崩溃；ABI split 缺失才会直接崩",
      ],
      answer: 3,
      explanation:
        "config split 提供的是资源覆盖，缺失时按资源匹配规则回退；ABI split 缺失则找不到对应 so，加载阶段就会失败。",
    },
  ],

  "incremental-install": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "增量安装同时装了 base 与几个 split，某个 split 还没下完时用户就点开应用，会怎样？",
      options: [
        "系统自动跳过未就绪的 split",
        "应用立刻崩溃并弹出错误对话框",
        "安装器直接回退成全量安装",
        "读取该 split 的页会阻塞，直到数据到达或超时；关键 split 必须在启动前就绪",
      ],
      answer: 3,
      explanation:
        "IncFs 把缺失的页变成阻塞读取，安装器要保证启动路径依赖的 split 已完成；否则首启会表现为 IO 停顿甚至 EIO。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "增量安装后应用打不开，logcat 里出现 IncFs 相关的 EIO。最有效的排查方向是？",
      options: [
        "提高 GPU 频率，先排除渲染问题",
        "清掉应用缓存后重试",
        "看 /data/incremental 的挂载状态、fs-verity 是否启用与 idsig 是否匹配",
        "直接重装，不需要取证",
      ],
      answer: 2,
      explanation:
        "EIO 说明缺页校验或挂载数据不一致；先确认挂载与 verity 状态，再对照 idsig，才能区分下载损坏与会话回滚。",
    },
  ],

  "choreographer-render": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "主线程在 doFrame 里做了耗时 IO，很晚才提交，SurfaceFlinger 错过截止时间。FrameTimeline 会把这一帧归因给谁？",
      options: [
        "SurfaceFlinger 侧，因为它没合成完",
        "应用侧 AppDeadlineMissed，因为 traversal 没在 app 相位完成，合成只能用旧 buffer",
        "显示 HAL 侧，因为上屏晚了",
        "无法归因，只能看平均帧率",
      ],
      answer: 1,
      explanation:
        "app 与 sf 的相位错开就是为了让应用先交帧；应用晚交导致合成错过自己的 deadline，责任段在应用，而不是合成器。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "所有应用一起卡，SurfaceFlinger 的 deadline missed 为 0，但 present fence 时间明显变晚。归因是？",
      options: [
        "应用绘制慢，需要优化首帧",
        "显示 HAL 或驱动呈现延迟，合成按时完成但上屏晚",
        "GPU 合成慢，应减少图层",
        "内存不足导致换页",
      ],
      answer: 1,
      explanation:
        "SF 按时完成说明合成链路没问题，present fence 变晚把责任指向显示侧；这类问题应用侧优化没有收益，要看 HAL 与屏体。",
    },
  ],

  "surfaceflinger-buffer": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "应用 queueBuffer 之后又直接修改这块 buffer 的内容，会发生什么？",
      options: [
        "内容已经交给 SF，继续写会与合成竞争，必须等 release fence 或重新 dequeue 才能改",
        "没有影响，SF 会先复制一份再合成",
        "SF 会自动丢弃这一帧，等下一帧",
        "修改会自动同步到显示，效果更实时",
      ],
      answer: 0,
      explanation:
        "queue 之后所有权转移到消费端，生产端再写就是数据竞争；正确做法是等 dequeue 拿到新的可写槽位，或用 fence 明确同步点。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "120Hz 设备上，应用只按 60fps 提交 buffer，SurfaceFlinger 的行为是？",
      options: [
        "强制把屏幕刷新率降到 60Hz",
        "重复提交同一 buffer，造成画面撕裂",
        "每个 vsync 仍会合成，缺新 buffer 时复用上一帧；刷新率是否下降由帧率投票与 HWC 决定",
        "直接报错并丢弃图层",
      ],
      answer: 2,
      explanation:
        "合成的节奏由 vsync 驱动，没有新 buffer 就复用上一帧；是否切到更低刷新率是策略与硬件能力的结果，不是合成器单方面决定。",
    },
  ],

  "input-system": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "输入法弹出后，点击输入框外的按钮，第一次点击只收起了键盘。为什么？",
      options: [
        "按钮本身不可点击，第二次才恢复",
        "输入法窗口消费了这次外部触摸，用于关闭自己，事件不会传给下层",
        "触摸事件被系统直接丢弃",
        "必须先调用 requestFocus 才能点击",
      ],
      answer: 1,
      explanation:
        "输入法是独立窗口，外部触摸先命中它；关闭键盘的动作会消费这次事件，用户要再点一次才会落到应用窗口。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "应用进程被杀时，InputDispatcher 正在派发的事件会怎样？",
      options: [
        "自动重新发给新进程，保证不丢",
        "触发输入 ANR 后重试一次",
        "留在队列里等新进程 attach",
        "连接断开，未完成事件被清理，不会重发给新进程",
      ],
      answer: 3,
      explanation:
        "InputChannel 随进程消失而断开，dispatcher 清理连接与等待队列；新进程是新的窗口与连接，旧事件没有可投递的目标。",
    },
  ],

  "frame-jank": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "FrameTimeline 报 AppDeadlineMissed，但 doFrame 本身并不长。最可能的原因是？",
      options: [
        "GPU 提交慢，应该减少纹理",
        "显示 HAL 没按时呈现",
        "内存不足导致换页",
        "帧的起始被前一帧或输入占用推迟，实际可用窗口变短；应看同帧的 input 回调与消息队列",
      ],
      answer: 3,
      explanation:
        "截止时间是从帧开始算的，前面的回调与消息会压缩后面的预算；只看 doFrame 的耗时会把「开始得晚」误判成「执行得慢」。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "View 层级很深，measure 与 layout 都很短，但 draw 的录制阶段很久。优化方向是？",
      options: [
        "提高 GPU 频率，让提交更快",
        "减少 RenderNode 数量与 overdraw，录制阶段的 DisplayList 构建受层级影响",
        "减少线程数，降低调度开销",
        "关闭硬件加速，改用软件绘制",
      ],
      answer: 1,
      explanation:
        "录制发生在 UI 线程，层级越深、无效绘制越多，DisplayList 构建越久；这段开销与 GPU 无关，优化要从视图结构与重绘范围入手。",
    },
  ],

  "hwui-renderthread": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "属性动画直接改 RenderNode 属性（RenderNodeAnimator），为什么比每帧改 View 属性更省？",
      options: [
        "动画在 RenderThread 侧直接更新 RenderNode，不经过主线程的 measure 与 layout，减少主线程负载与跨线程同步",
        "因为它完全跳过了 GPU 提交",
        "因为它自动减少了图层数量",
        "因为它使用了硬件 vsync 中断",
      ],
      answer: 0,
      explanation:
        "RenderNodeAnimator 把逐帧更新放到渲染侧，主线程不必每帧重新录制；省下的是主线程工作量与同步次数，不是 GPU 成本。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "主线程完全空闲，RenderThread 却卡在 dequeueBuffer。这说明什么？",
      options: [
        "主线程被长任务占住了，只是采样没抓到",
        "生产端拿不到空闲 buffer，消费端（SurfaceFlinger 或显示）没及时 release，问题在合成或显示侧",
        "GPU 驱动已经崩溃",
        "Java 堆内存不足",
      ],
      answer: 1,
      explanation:
        "dequeue 等的是空闲槽位，槽位由消费端释放；此时主线程再快也没用，应去看 SF 的合成与 present fence。",
    },
  ],

  "vsync-doframe": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "在 CALLBACK_TRAVERSAL 里 post 一个 Runnable 到主线程消息队列，它会在本帧执行吗？",
      options: [
        "一定在本帧 commit 之前执行",
        "一定会推迟到下一帧执行",
        "不一定，它排在消息队列里，可能在 commit 之后或下一帧执行；只有 traversal 内的同步代码才占本帧预算",
        "会直接抛异常，回调里不允许 post",
      ],
      answer: 2,
      explanation:
        "post 出去的任务不参与本帧回调序列，执行时机由消息队列决定；把它当成「本帧收尾」是常见的时序错误。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "120Hz 设备上，应用在 app 相位结束后又过了 4ms 才提交，会怎样？",
      options: [
        "一定正常显示，因为合成会等应用",
        "可能赶不上 sf 相位，表现为 sf jank 或下一帧才上屏；此时整帧预算只有 8.3ms",
        "系统会自动把刷新率提到 240Hz 来补偿",
        "SurfaceFlinger 会一直等到应用提交为止",
      ],
      answer: 1,
      explanation:
        "高刷下帧预算缩短，app 与 sf 的相位差是固定的；应用晚交就会被推到下一个合成周期，责任在应用侧但表现成合成掉帧。",
    },
  ],

  "input-anr": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "当前没有焦点窗口时，按键事件会去哪里？",
      options: [
        "广播给所有可见窗口",
        "先存起来，等焦点恢复后补发",
        "直接触发输入 ANR",
        "走 fallback 规则：音量键等交给系统，媒体键给媒体会话，普通按键可能被丢弃",
      ],
      answer: 3,
      explanation:
        "没有焦点并不等于无人处理，系统有一组 fallback 目标；哪些键能被兜底取决于按键语义，不是所有事件都会补发。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "连续快速点击时，一次慢处理会让输入 ANR 的 5 秒从哪开始计算？",
      options: [
        "从最早未完成的事件发出时开始，后续事件按队列累积，慢处理会把预算耗尽",
        "从最后一次点击的时刻开始",
        "从窗口获得焦点的时刻开始",
        "从应用 onTouchEvent 返回的时刻开始",
      ],
      answer: 0,
      explanation:
        "超时盯的是最早那个还没 finish 的事件；后续事件不会重置计时，所以积压会把窗口越推越紧。",
    },
  ],

  "display-pipeline": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "应用调用 setFrameRate 后系统仍稳定在 60Hz，为什么？",
      options: [
        "setFrameRate 已废弃，调用没有效果",
        "需要系统签名，三方应用无法影响刷新率",
        "帧率是投票，最终由系统策略与 HWC 能力决定；系统 UI、视频等来源可能压过应用的请求",
        "必须重启设备才会应用",
      ],
      answer: 2,
      explanation:
        "应用表达的是意愿而不是命令，策略层会综合多个投票与硬件模式；能否切到目标帧率取决于 HWC 支持的模式集合。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "切到 HDR 模式后画面偏灰。最该查什么？",
      options: [
        "GPU 驱动版本是否过旧",
        "应用主题里的颜色定义",
        "屏幕亮度设置是否过低",
        "dataspace 与 HDR 元数据是否随 buffer 正确设置，以及显示模式是否真的切换",
      ],
      answer: 3,
      explanation:
        "同一模式也可能用不同像素解释，dataspace 决定色彩如何被解释；模式没切或元数据缺失，都会让 HDR 内容按 SDR 显示成灰。",
    },
  ],

  "art-gc-native-crash": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "tombstone 显示 SIGSEGV 在 libfoo.so，Java 栈看起来正常。如何定位？",
      options: [
        "只看 Java 栈就够了，native 栈没有意义",
        "用未剥离的 so 与匹配的 build-id 符号化，结合 abort message 检查 JNI 局部引用与线程 attach",
        "直接升级 ART 版本，通常能规避",
        "关闭 JIT，观察崩溃是否消失",
      ],
      answer: 1,
      explanation:
        "Java 栈正常不代表 JNI 边界没问题；符号化后的 native 栈与局部引用、线程 attach 状态结合，才能区分是库内 bug 还是调用方式错误。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "动态加载插件 dex 后，第一次调用很慢，第二次明显变快。原因是？",
      options: [
        "首次走解释执行与 JIT 编译，热点稳定后才进 code cache；profile 与 dex2oat 不覆盖动态加载的 dex",
        "类加载器会缓存实例，第二次直接读缓存对象",
        "首次调用触发了 GC",
        "首次调用走了 binder",
      ],
      answer: 0,
      explanation:
        "动态 dex 没有预编译产物，只能现场解释并等热点触发 JIT；这也是插件首次进入页面普遍比原生页面慢的机制原因。",
    },
  ],

  "art-classloading-jit": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "插件通过自己的 AssetManager 加载资源，为什么 getIdentifier 仍然找不到？",
      options: [
        "资源 id 冲突必然导致进程崩溃",
        "必须反射调用 Resources 的私有方法才能读",
        "需要把插件路径 addAssetPath 到 AssetManager 并处理资源 id 冲突；类加载成功不代表资源可见",
        "必须重启应用才能生效",
      ],
      answer: 2,
      explanation:
        "资源和类是两套加载路径，AssetManager 不包含插件路径时，Resources 里就没有这些条目；id 冲突还要重映射才能正确解析。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "插件里的 so 用 System.loadLibrary 找不到。原因是？",
      options: [
        "需要 root 权限才能加载插件 so",
        "so 必须放在 /system/lib 下",
        "native 库按 ClassLoader 与 namespace 隔离，要用插件的 ClassLoader 加载并配置 nativeLibraryDir",
        "只能把 so 静态链接进宿主",
      ],
      answer: 2,
      explanation:
        "native 库的查找基于调用方 ClassLoader 的库目录与 namespace，宿主的 loadLibrary 看不到插件目录；必须用插件自身的加载路径。",
    },
  ],

  "hal-treble-selinux": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "设备 OTA 后开机提示 VINTF 不兼容并拒绝启动。最符合机制的判断是？",
      options: [
        "compatibility matrix 里 required 的 HAL 在 vendor manifest 中缺失，开机时的兼容性校验失败",
        "只是警告，可以忽略后继续使用",
        "应用 targetSdk 太低导致的兼容问题",
        "清掉 data 分区就能恢复",
      ],
      answer: 0,
      explanation:
        "manifest 描述提供了什么，matrix 描述要求什么，required 项缺失会直接阻断开机；optional 项缺失才只是功能降级。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "新增的 vendor 服务启动即退出，dmesg 里没有 avc denied，getprop 显示服务状态为 exited。应该先查什么？",
      options: [
        "一定是内存不足被 lmkd 杀掉",
        "先看 init.rc 的 service 定义、可执行文件与服务名的标签、seclabel 指定的域，再看 exit status；没有 avc 往往是域或标签配置问题",
        "只能重新刷机",
        "关闭 SELinux 再启动试试",
      ],
      answer: 1,
      explanation:
        "服务起不来有两条主线：进程自己退出与策略拦住。没有 avc 不代表策略没问题，域未定义、标签错、依赖属性缺失都会让它在更早的地方失败。",
    },
  ],

  "framework-security": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "系统服务把调用方传入的路径直接 open，只校验了调用方持有某个权限。为什么这还不够？",
      options: [
        "权限已经足够，路径不需要额外校验",
        "只要 SELinux 放行就没有问题",
        "必须要求调用方是系统应用才安全",
        "还要按调用方 uid 校验路径归属与 SELinux 域，否则可能越权读其他应用的数据（路径穿越、符号链接）",
      ],
      answer: 3,
      explanation:
        "权限描述的是「能做什么」，不描述「能对谁做」；路径由调用方控制时必须补上归属校验，否则特权服务会被当成任意文件的代理。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "exported 的 Activity 直接把 Intent 里的 file URI 交给播放器打开，主要风险是？",
      options: [
        "没有风险，exported 本身就是显式入口",
        "只要把 exported 设为 false 就一定安全",
        "未校验来源与 URI 授权，可能被诱导读取本应用无权访问的文件；应校验调用方并对 URI 做 grant 检查",
        "只影响性能，不影响安全",
      ],
      answer: 2,
      explanation:
        "导出的组件接收的是不可信输入，URI 是其中最容易携带越权意图的参数；授权与来源校验必须在打开前完成，而不是交给下游组件。",
    },
  ],

  "art-heap-gc": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "分配一个 1 MB 的数组，会走 TLAB 吗？",
      options: [
        "一定走 TLAB，与普通对象完全一样",
        "一定分配失败并抛 OOM",
        "会分配到 native 堆",
        "大对象直接进 large object space，绕过 TLAB，分配与回收成本都不同",
      ],
      answer: 3,
      explanation:
        "大对象放不进线程本地缓冲，走单独的空间；它们的回收粒度更粗，频繁分配大数组会显著改变 GC 行为。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "应用修改了从 image space 里读到的预加载对象状态，会发生什么？",
      options: [
        "image space 是只读映射，写入会触发 COW 或异常；预加载对象应视为共享只读，不应改其状态",
        "会直接改到 zygote，影响所有应用",
        "系统会自动复制到 app heap，没有任何代价",
        "一定会立刻崩溃并生成 tombstone",
      ],
      answer: 0,
      explanation:
        "image 与 zygote 空间承载跨进程共享的只读数据，写入要么触发复制、要么被拒绝；改共享对象的字段是典型的隐性内存增长来源。",
    },
  ],

  "art-jit-codecache": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "带 baseline profile 的 APK 首次启动就接近 AOT 的速度，原因是什么？",
      options: [
        "预加载了应用的全部类",
        "JIT 本来就比 AOT 快，所以首次启动快",
        "安装时按 profile 做了 speed-profile 编译，热点方法已有机器码，首次启动少走解释执行",
        "关闭了类校验，省掉了验证时间",
      ],
      answer: 2,
      explanation:
        "baseline profile 把热点列表随包分发，安装时就能按它编译，而不是等运行期 JIT 慢慢收敛；这解决的是首次启动，不是长期运行。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "code cache 不能无限增大，机制上的原因是？",
      options: [
        "内核有硬性上限，超过就崩溃",
        "它是进程内映射，过大会挤占应用内存并增加映射与回收开销，满时还会停止编译或回收代码",
        "超过上限会触发 SELinux 拒绝",
        "与内存无关，只受 CPU 核数限制",
      ],
      answer: 1,
      explanation:
        "code cache 是进程地址空间的一部分，容量是性能与内存的折中；到顶后编译停止甚至回收，表现就是越跑越慢而不是报错。",
    },
  ],

  "selinux-domain": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "avc denied 里只有 file 类的规则缺失，dir 类的拒绝没有出现。为什么访问仍然失败？",
      options: [
        "只要 file 允许就足够，dir 不需要权限",
        "SELinux 按 class 与权限逐项放行，读文件同时需要 file read 与 dir search 等多条规则，缺一即失败",
        "permissive 模式下也会同样失败",
        "dir 的权限由 DAC 决定，与 SELinux 无关",
      ],
      answer: 1,
      explanation:
        "类型强制是按 class 与 permission 逐项匹配的，打开路径上的每一级目录都要 search；只补 file 规则，路径解析仍会停在目录上。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "同一个 APK 从 data/app 移到 system/priv-app 预装，代码没改，原本能读的某些文件开始被拒。最符合机制的解释是？",
      options: [
        "预装会分配新的 uid，导致原来的数据目录不可读",
        "SELinux 只对 data/app 下安装的应用生效",
        "seapp_contexts 会结合 isPrivApp、seinfo 与 targetSdk 选择域，预装后域从 untrusted_app 切到 priv_app，allow 集合不同",
        "文件标签随安装位置改变，但进程域保持不变",
      ],
      answer: 2,
      explanation:
        "域不是写死在应用里的，而是由 seapp_contexts 按安装形态与签名信息匹配出来的；换了域就等于换了一套 allow 规则，能访问的范围自然变化。",
    },
  ],

  "parcel-security": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "在 Parcel 里写一个 FileDescriptor 再跨进程传递，实际发生了什么？",
      options: [
        "文件内容被完整序列化进 Parcel",
        "传 fd 一定会超过 1 MB 限制",
        "binder 传递 fd 会复制引用到目标进程，目标可 dup 使用；发送方关闭自己的副本不影响接收方",
        "只支持 socket 类型的 fd",
      ],
      answer: 2,
      explanation:
        "fd 在 binder 里是特殊对象，驱动把它复制到目标进程的 fd 表；传的是句柄不是内容，所以大文件才适合走 fd 而不是字节数组。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "Binder.getCallingUid 返回 1010234，如何正确用于权限判断？",
      options: [
        "uid 就是 appId，直接与目标应用比较即可",
        "需要改用 getCallingPid，uid 不可信",
        "多用户下 uid 相同，无法用于判断",
        "uid 等于 userId 乘 100000 加 appId，应按解析出的用户与 appId 校验权限，不能只比 appId",
      ],
      answer: 3,
      explanation:
        "多用户与工作资料会让同一个应用拥有多个 uid；只比较 appId 会把不同用户当成同一个身份，必须同时解析 userId。",
    },
  ],
};
