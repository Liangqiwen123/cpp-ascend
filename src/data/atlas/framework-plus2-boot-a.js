// Native Atlas · Android Framework（domainId: framework）· 模块「启动与进程」· 第二批扩容 A
// 六个专题：属性服务、servicemanager、system_server 服务注册、Watchdog 超时、进程冻结、Zygote socket。
// 与 framework.js、framework-plus-a.js 共用 schema：sections 只用 p / h / code / callout / table 六种块。
// 代码片段为示意，全部使用普通字符串书写，避免模板字面量。

export const FRAMEWORK_PLUS2_BOOT_A_TOPICS = [
  {
    id: "boot-property-service",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 9,
    title: "属性服务：一块共享内存如何决定开机与降级",
    subtitle: "读无系统调用、写只有一条 socket，以及 ro.、persist. 与 init 控制面的三种语义。",
    minutes: 44,
    difficulty: 3,
    tags: ["属性服务", "property_service", "SELinux", "init.rc", "boot_completed"],
    keyPoints: [
      "属性区是 init 早期 mmap 的共享内存，读取只在本地 trie 里查，不产生系统调用与 binder 事务。",
      "写入要经过 /dev/socket/property_service，init 先校验长度、SELinux 标签与调用者域，再更新内存并递增 serial。",
      "ro. 只允许写一次，persist. 同步落到 /data/property，其余前缀只在内存中；前缀决定重启后的结果。",
      "属性 trigger 在 init 的事件队列里串行执行，一次重量级启动会推迟后面所有依赖属性的动作。",
      "init.svc.、sys.boot_completed 与 ctl. 是 init 自己维护的控制面，与业务属性共用同一块内存。",
    ],
    sections: [
      {
        type: "p",
        text: "属性是 Android 上最便宜的跨进程状态：读不经过系统调用，写只有一条 socket。便宜到让人忘了它同时是开机时序的一部分——init 的 trigger 挂在属性上，服务的启停、开机完成判定、甚至 adb 的调试开关，都由这块共享内存里的键值驱动。理解属性服务要回答三个问题：这次读读的是哪份内存，这次写为什么被拒绝，写完之后谁会因此被唤醒。答案分别落在属性区布局、SELinux 的属性标签、以及 init 的 trigger 链表上。把三者混在一起，就会得到「setprop 成功了但没人响应」「改了属性重启又变回去」这类看似矛盾的现象。属性同时还是最常用的降级开关：关闭一个功能、切换渲染后端、跳过某段初始化，常常只是把一个键从 1 改成 0，所以它的语义必须比普通配置更稳定。",
      },
      {
        type: "h",
        text: "一块共享内存，一次带校验的写",
      },
      {
        type: "p",
        text: "属性区由 init 在开机早期创建并映射成只读，所有进程读属性时只在本地内存里查一棵 trie，既没有 binder 也没有系统调用，所以它适合被高频读取，比如每个组件启动时查一次调试开关。写路径完全不同：客户端把名字与值通过 /dev/socket/property_service 发给 init，init 先做长度与字符校验，名字上限 32 字节、值上限 92 字节，超长会被截断而不是报错；再按 property_contexts 找到属性标签，检查调用者域是否有 set 权限；最后才更新 trie 并递增 serial。整个过程是同步的：setprop 返回时值已经可见，但由它触发的 trigger 可能才刚开始执行。这也是为什么把属性当消息队列用会出问题——它只有当前值，没有事件历史。写入还要经过 socket 本身的访问控制：调用方要能连上 property_service，并具备对应标签的 set 权限，任一不满足都会在 avc 里留下记录。",
      },
      {
        type: "code",
        title: "读、写与被拒时的取证",
        language: "bash",
        code: "# 读当前值，并确认它属于哪个前缀\nadb shell getprop ro.build.type\nadb shell getprop persist.sample.mode\n\n# 服务状态与开机完成信号由 init 维护\nadb shell getprop init.svc.zygote\nadb shell getprop sys.boot_completed\n\n# 写调试键：被拒时先看 avc，而不是反复重试\nadb shell setprop debug.sample.flag 1\nadb shell dmesg | grep -i 'avc.*property'\n\n# 观察某个键的变化，确认是谁在开机后又把它改回去\nadb shell watchprops persist.sample.mode",
      },
      {
        type: "h",
        text: "ro.、persist. 与内存态",
      },
      {
        type: "p",
        text: "前缀决定生命周期，而不是命名习惯。ro. 的属性只允许写一次，第二次写入会失败，它承载编译期与开机早期确定的事实：ro.build.type、ro.debuggable、ro.secure，adb 的 root 能力与 SELinux 的默认模式都从这些键推导。persist. 在写入时同步落到 /data/property 下的同名文件，开机时由 init 在挂载 /data 之后读回，所以它跨重启存在，但恢复出厂设置后会消失；它适合放用户可见的持久设置，不适合放每次都该重算的状态。其余前缀只活在内存里，重启即回到默认值。还有一类键由 init 自己维护：init.svc. 是服务状态，sys.boot_completed 是开机完成信号，ctl.start 与 ctl.stop 是控制入口，误写会直接干扰开机判定。一个常见的误解是 persist 属性一定能在最早阶段读到：/data 尚未挂载或尚未解密时，init 只能给出编译默认值，早期服务依赖它会读到空。",
      },
      {
        type: "table",
        headers: ["前缀", "写权限", "持久化", "典型用途"],
        rows: [
          ["ro.", "仅开机早期一次", "由 build.prop 等提供", "构建类型、调试开关、硬件能力"],
          ["persist.", "有 set_prop 权限的域", "落盘到 /data/property", "用户设置、校准参数"],
          ["sys.", "系统域，部分只读", "无", "boot_completed、设备状态"],
          ["init.svc.", "init 自己写", "无", "服务是否 running"],
          ["ctl.", "有权限的域可写", "无", "start、stop、restart 服务"],
          ["debug.", "shell 与系统域", "无", "临时调试开关"],
        ],
      },
      {
        type: "p",
        text: "属性 trigger 的语义是「值变成某个精确值时执行一组命令」。写在 init.rc 里的 on property:sys.boot_completed=1，会在该键被写为 1 的瞬间进入 init 的事件队列。队列是串行的：前一个 trigger 里的 start 与 exec 没跑完，后面的 trigger 只能等。这解释了两个现象：开机尾段一个重量级服务在 trigger 里同步启动，会把后面所有依赖属性的服务一起推迟；setprop 之后立刻 getprop 能看到新值，但服务还没起来，因为写入与执行是两件事。trigger 也不做重复触发——同一个值反复写入，serial 会变、可见状态却不变，想要每次都执行只能写入一个新值或改用 ctl 命令。",
      },
      {
        type: "h",
        text: "被拒绝的写与开机代价",
      },
      {
        type: "p",
        text: "最常见的失败不是属性不存在，而是写被拒。property_contexts 把属性名映射到标签，set_prop 规则按「源域到目标标签」授权，缺规则时 setprop 失败并留下 avc denied，但很多调用方把返回值忽略了，表现成「设置了但没生效」。第二类失败是名字拼错：属性没有命名空间校验，写一个不存在的键不会报错，只会多出一条永远没人读的记录。第三类是被 init 的 trigger 覆盖：开机脚本稍后又把同一个键写回默认值，看起来像重启后设置丢失。取证顺序是先确认当前值与 serial，再看 avc，再看 rc 里是否有同名写入，最后才怀疑调用代码。还有一类是域变了：应用被迁移到新的 sepolicy 域后，原本能读的属性突然读不到，而代码一行没改。",
      },
      {
        type: "p",
        text: "属性对开机时间的伤害往往不是单次写入，而是写入引发的连锁。init 每处理一次属性变化都要遍历 trigger 链表，命中的命令可能 start 一个 native 服务、exec 一个脚本、或 set 另一个属性；后者又会产生新的变化，形成一条串行的链。开机尾段如果有几十个属性在同一时间被写，init 的事件队列就成了瓶颈，而它跑在单线程上，无法靠多核摊掉。优化方向是减少开机窗口内的属性写入、把批量设置合并成一次、把「等某个属性」改成一次性的 trigger，而不是在每个调用点加 sleep。要量化影响，用 boot_progress 的时间戳差配合 init 的日志，看哪一段被属性相关动作占住。如果无法改代码，至少把同一次开机里的属性写入合并，能明显减少 init 的遍历与 trigger 匹配次数。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "属性不是配置中心，也不是事件总线",
        text: "它没有历史、没有事务、没有长度余量，值超过 92 字节会被静默截断。把大 JSON 塞进属性、用属性做跨进程消息、或者在高频路径上反复 setprop，都会以开机变慢、trigger 丢事件或数值被截断的形式还回来。需要结构化配置就用文件或 SettingsProvider，需要事件就用 binder 回调或广播，属性只留给「小、稳定、需要全局可见」的开关。",
      },
    ],
    interview: [
      {
        q: "为什么读属性不需要系统调用，写却必须经过 init？",
        level: "高频",
        a: "属性区在开机早期就被映射进每个进程的地址空间，读只是在本地 trie 上做一次查找，没有锁也没有 IPC，因此可以被高频调用。写必须由唯一的写入者串行化：init 持有属性区，负责长度校验、SELinux 标签校验、更新内存与递增 serial，并通过 socket 与 trigger 通知相关方。如果允许任意进程直接写共享内存，权限检查与一致性都无从保证。",
      },
      {
        q: "ro. 和 persist. 的本质区别是什么？",
        level: "高频",
        a: "ro. 是一次性语义，只在开机早期允许写一次，之后只读，用来表达构建与硬件事实。persist. 是可持久化语义，写入时同步落到 /data/property 下的文件，重启后由 init 读回，适合用户设置与校准值。两者都不适合存临时状态：前者写不进去，后者会让过期状态跨重启存活。",
      },
      {
        q: "setprop 返回成功，但依赖它的服务没有启动，可能是什么原因？",
        level: "进阶",
        a: "先确认 trigger 是否存在且匹配精确值，on property 只匹配等号后的完整值，写成前缀或通配都不会命中。再看 init 的事件队列是否被前一个重量级 trigger 占住，启动是排队而不是抢占。还要确认是否被后续写入覆盖，以及服务本身是否因为依赖未就绪而退出，后者会让 trigger 生效但服务仍然不可用。",
      },
      {
        q: "属性值超过 92 字节会发生什么？为什么这个限制危险？",
        level: "进阶",
        a: "写入会被截断到上限，setprop 仍可能成功，调用方拿到的是被截断的值。危险在于它是静默的：解析方可能得到一个语法不完整的 JSON 或一个被截断的路径，错误出现在很远的地方。规避方式是把结构化数据放到文件或 SettingsProvider，属性只存短小的枚举与开关，并在写入前自己检查长度。",
      },
      {
        q: "如何判断一次开机变慢是属性引起的？",
        level: "系统",
        a: "先看 boot_progress 的时间轴，找出耗时抬升的阶段；再看该阶段内 init 的日志与 trigger 命中的命令，确认是否有大量属性写入或重量级 start；然后用 watchprops 或属性 serial 的变化频率估计写入密度。要证明因果，可以在测试机上临时把可疑 trigger 改成 oneshot 或延后，比较开机时间，而不是直接在生产配置上删服务。",
      },
      {
        q: "如果让你设计一套设备配置下发，会用属性吗？",
        level: "系统",
        a: "只用属性做最终的短小开关，比如功能是否启用、当前档位；配置本体放文件或数据库，由具备权限的服务读取并校验，再把结果折叠成一个属性供全局读取。这样既保留了属性的低读取成本，又避免了长度限制与缺少事务的问题。写入侧要统一入口、做校验与回滚，不能让多个模块各自 setprop 同一组键。",
      },
    ],
    quiz: [
      {
        q: "属性读取之所以廉价，根本原因是？",
        options: [
          "属性区被映射进进程地址空间，读只是本地内存查找",
          "init 为每个进程缓存了全部属性",
          "binder 驱动对属性读取做了加速",
          "属性数量很少，查找可以忽略",
        ],
        answer: 0,
        explanation:
          "属性区由 init 创建后映射到各进程，读取不产生 IPC 或系统调用；写入才需要经过 property_service 做校验与串行化。",
      },
      {
        q: "persist. 前缀的属性在什么时机被读回内存？",
        options: [
          "每次 getprop 时从磁盘读取",
          "由 bootloader 传给内核",
          "开机挂载 /data 之后由 init 读取",
          "应用第一次访问 SettingsProvider 时",
        ],
        answer: 2,
        explanation:
          "persist 属性保存在 /data/property 下，init 在 /data 可用后把它们读入属性区，所以能跨重启存在。",
      },
      {
        q: "同一个属性被连续写入相同的值，init 的行为是？",
        options: [
          "每次都重新执行一遍 trigger",
          "拒绝第二次写入并报错",
          "把写入排队到下次开机",
          "值未变化，不重复触发对应 trigger",
        ],
        answer: 3,
        explanation:
          "trigger 匹配的是值的变化，写入相同值不会产生新的可见变化；需要每次都执行应改用 ctl 命令或写入不同的值。",
      },
    ],
  },
  {
    id: "boot-servicemanager",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 10,
    title: "servicemanager：binder 电话簿的注册、查找与权限",
    subtitle: "名字只有 128 字节，注册与查找各过一次 SELinux，服务死亡通知也从这里发出。",
    minutes: 46,
    difficulty: 3,
    tags: ["servicemanager", "ServiceManager", "SELinux", "hwservicemanager", "lazy service"],
    keyPoints: [
      "servicemanager 是 init 拉起的独立进程，作为 binder 的 context manager，句柄固定为 0。",
      "服务名最长 128 字节且全局唯一，重复注册默认失败；allowIsolated 与 dumpPriority 是注册期的可见性策略。",
      "注册受 service_manager add 规则约束，查找受 find 规则约束，缺规则分别表现为注册异常与查找返回 null。",
      "客户端缓存的是 binder 代理而不是服务对象，服务重启后旧代理失效，必须重新查找。",
      "hwservicemanager 管 HIDL，servicemanager 管 AIDL 与系统服务；lazy service 把进程启动推迟到第一次查找。",
    ],
    sections: [
      {
        type: "p",
        text: "servicemanager 是 binder 世界里唯一一个「先有名字，后有对象」的地方。进程之间要互相调用，必须先在这里把字符串换成 handle：注册方 addService，查找方 getService，拿到的是指向远端对象的代理，而不是对象本身。它本身也是由 init 托管的进程，只是它的 binder 句柄固定为 0，所有进程在第一次使用 binder 时都会先和它说话。这条设计带来两个后果：服务名成了系统级的命名空间，重名与越权必须在注册时挡住；查找是一次真正的跨进程调用，服务没注册、权限不够、servicemanager 还没起来，表现都是拿到 null。它还是系统里少数「进程很小、责任很大」的组件：代码量不大，却处在所有跨进程发现的关键路径上，稳定性直接等于框架的可用性；它不参与业务，却决定业务之间能不能互相找到。",
      },
      {
        type: "h",
        text: "一次查找走过的三段",
      },
      {
        type: "p",
        text: "客户端调用 ServiceManager.getService 时，第一段是拿到 servicemanager 的代理：它通过 ProcessState 的 context object 拿到句柄 0，这一段通常在进程第一次使用 binder 时完成并缓存。第二段是向 servicemanager 发 getService 事务，传服务名，对方在表里查找，命中就把 binder 节点转成 handle 返回。第三段是把 handle 包装成本地代理，如果是 AIDL 接口，还会做描述符校验，不匹配时 asInterface 返回 null 而不是一个坏代理。三段里任何一段失败，上层看到的都是 null，但原因完全不同：第一段是 binder 驱动或对方没起来，第二段是名字没注册或 SELinux 拒绝，第三段是接口版本对不上。还有第四种失败常被忽略：调用发生在 servicemanager 刚重启、目标服务尚未重新注册的窗口里，此时名字表是空的，返回 null 是正确行为，重试才有意义。",
      },
      {
        type: "code",
        title: "查找、校验与死亡通知",
        language: "java",
        code: "IBinder binder = ServiceManager.getService(Context.ACTIVITY_SERVICE);\nif (binder == null) {\n    // 名字未注册、find 被拒，或 servicemanager 尚未就绪\n    throw new IllegalStateException(\"activity service unavailable\");\n}\nIActivityManager am = IActivityManager.Stub.asInterface(binder);\nif (am == null) {\n    // 描述符不匹配：接口版本与设备实现不一致\n    throw new IllegalStateException(\"activity interface mismatch\");\n}\ntry {\n    binder.linkToDeath(() -> cached = null, 0);\n} catch (RemoteException e) {\n    cached = null;\n}",
      },
      {
        type: "h",
        text: "名字、权限与可见性",
      },
      {
        type: "p",
        text: "服务名是一个最长 128 字节的字符串，全局唯一。addService 在名字已存在时默认失败，异常会直接抛回注册方；只有 eng 或 userdebug 构建在特定路径上允许覆盖，这解释了很多「本机可以、用户机不行」的差异。注册时可以声明两个策略：allowIsolated 决定 isolated 进程能否查到该服务，dumpPriority 决定它在 dumpsys 里的排序，后者只是可读性，不是权限。真正的权限在 SELinux：service_manager 的 add 规则控制谁能注册，find 规则控制谁能查找，两者按服务名对应的标签授权。缺 add 时注册方收到异常并在 dmesg 留下 avc；缺 find 时查找方拿到 null，日志里同样有 avc。注册方还受一重限制：它必须真的持有那个 binder 节点，拿别人的代理去 addService 只会把代理转发成新名字，调用时仍然回到原服务，这类别名服务会让权限模型变得难以推理。",
      },
      {
        type: "table",
        headers: ["现象", "最可能的原因", "确认方式"],
        rows: [
          ["getService 返回 null", "名字未注册，或 find 被拒", "service list 与 dmesg 里的 avc"],
          ["addService 抛异常", "同名已存在，或缺 add 权限", "异常信息与 service list"],
          ["dumpsys 里没有该服务", "未实现 dump，或 dumpPriority 太靠后", "dumpsys -l 与具体输出"],
          ["isolated 进程查不到", "注册时 allowIsolated 为 false", "注册参数与进程 uid"],
          ["接口转换返回 null", "描述符不匹配或版本不一致", "asInterface 返回值与接口版本"],
        ],
      },
      {
        type: "p",
        text: "还有一层容易混淆：HIDL 时代的 hwservicemanager 与这里的 servicemanager 是两个进程、两套命名空间。前者管 hardware/interfaces 下的 HIDL 服务，后者管 AIDL 与系统 Java 服务，二者互不查询。Android 之后大量 HAL 迁到 AIDL，边界变得模糊，但进程仍然分开。lazy service 是另一个变化：注册时声明自己是 lazy，servicemanager 只记住调用入口，真正的服务进程按需启动，第一次查找会把进程拉起来并等待它就绪。它降低了常驻内存，代价是首次调用多出几百毫秒，且启动失败会以查找超时的形式出现。lazy 服务的注册信息里还包含一个启动入口，servicemanager 只能在收到查找时调用它；对调用方来说，lazy 与「服务没起来」在日志上几乎一样，区别是前者会在超时前触发一次进程启动，后者连进程都不会出现。",
      },
      {
        type: "h",
        text: "死亡、缓存与重启",
      },
      {
        type: "p",
        text: "ServiceManager 在客户端进程里有一层缓存：同一个名字第二次查找会直接命中本地缓存，不再跨进程。缓存省掉了事务，却也不校验远端是否还活着。服务进程崩溃后，旧代理的所有调用都会抛 DeadObjectException，但缓存里仍然是那个死代理，直到有人清掉它。正确做法是拿到代理后 linkToDeath，在死亡回调里清缓存并重新查找；只在启动时查一次、之后一直用，是系统代码里最常见的隐性故障。另一个细节是 handle 复用：binder 驱动会复用已释放的 handle，长期不清理的旧代理可能在重启后指向一个完全不同的服务，表现为方法能调、语义全错。因此缓存键最好带上服务身份或版本，至少在死亡回调里做一次一致性校验，而不是无条件复用旧代理。",
      },
      {
        type: "p",
        text: "servicemanager 自身挂掉是更严重的事件。它是 init 托管的 native 服务，崩溃后 init 会尝试重启，但所有进程里缓存的句柄 0 已经失效，binder 名字解析整体不可用；多数版本在这种情况下只能靠重启框架甚至整机恢复。所以它被设计得极小：没有业务逻辑、没有大的动态分配、只做名字表与权限检查。排查这类问题时，先看 init.svc.servicemanager 的状态与 dmesg，再看 system_server 是否在同一时间重启；两者同时异常，基本可以判定是名字解析层出了问题，而不是某个具体服务。如果必须在不重启的前提下恢复，只能依赖事先建立好的备用通道，这也是为什么核心服务清单要尽量短。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要长期缓存 IBinder 而不处理死亡",
        text: "缓存代理能省一次跨进程查找，但服务重启、进程被杀、handle 复用都会让旧代理变成陷阱。正确姿势是缓存、linkToDeath、重新查找三件套；对系统服务尤其如此，因为它们的生命周期比应用长得多，而一次失效往往要等到某个冷门功能被点击时才暴露。",
      },
    ],
    interview: [
      {
        q: "getService 返回 null 时，怎么区分是没注册、没权限还是没就绪？",
        level: "高频",
        a: "先看 service list 里有没有这个名字，没有就是没注册或注册失败；有名字但查找仍返回 null，去 dmesg 找 avc，确认 find 规则；两者都正常，考虑 servicemanager 或目标进程处于启动早期，尤其是开机阶段。还要排除 asInterface 返回 null 的情况，那是描述符不匹配，而不是查找失败。",
      },
      {
        q: "为什么服务名要限制在 128 字节并且全局唯一？",
        level: "高频",
        a: "名字是跨进程约定的标识，必须有稳定的上限才能在协议与内核缓冲区里安全传递；全局唯一保证任何进程按名字查到的对象是确定的，避免同名服务互相覆盖导致行为漂移。唯一性也把冲突提前到注册期，而不是让调用方在运行时随机命中两个实现之一。",
      },
      {
        q: "ServiceManager 的客户端缓存会带来什么问题？",
        level: "进阶",
        a: "缓存不校验远端存活，服务重启后旧代理仍在缓存里，调用会抛 DeadObjectException，甚至因 handle 复用而指向别的服务。解决方式是在缓存命中后仍保留死亡监听，死亡时清空缓存并重新查找；对短生命周期或可能重启的服务，宁可不缓存。",
      },
      {
        q: "hwservicemanager 与 servicemanager 的分工是什么？",
        level: "进阶",
        a: "hwservicemanager 负责 HIDL 服务的注册与查找，servicemanager 负责 AIDL 与系统 Java 服务，两者是不同进程、不同命名空间，不能互相查询。HAL 迁到 AIDL 之后，部分硬件服务出现在 servicemanager 里，但底层的 HIDL 服务仍由 hwservicemanager 管理。",
      },
      {
        q: "servicemanager 崩溃后，系统会怎样？",
        level: "系统",
        a: "所有按名字进行的查找都会失败，已持有 handle 的进程仍能继续调用一段时间，但新的注册与查找全部不可用。它由 init 托管，重启后句柄 0 的语义恢复，可旧进程缓存的代理已经失效。由于它处在所有跨进程发现的关键路径上，实际表现通常是 system_server 异常、随后整机重启，所以它被刻意做得极小。",
      },
      {
        q: "如果让你为一个新系统服务设计注册策略，会考虑哪些点？",
        level: "系统",
        a: "先确定它是否需要跨进程可见，只在进程内共享就用 LocalServices；需要跨进程再决定名字、是否允许 isolated 访问、dump 的优先级。SELinux 侧同时补 add 与 find 规则，并给调用方最小集合。注册时机放在 onStart，就绪检查放 onBootPhase，避免出现名字在、服务没准备好的窗口。最后给它加 dump 与死亡监听，方便排障。",
      },
    ],
    quiz: [
      {
        q: "servicemanager 在 binder 体系中的特殊之处是？",
        options: [
          "它是唯一使用共享内存的进程",
          "它的 binder 句柄固定为 0，充当 context manager",
          "它只能被 system_server 访问",
          "它不参与 SELinux 检查",
        ],
        answer: 1,
        explanation:
          "句柄 0 是 binder 约定的 context manager，所有进程在需要按名字查找服务时都先与它通信。",
      },
      {
        q: "注册服务时缺少 service_manager add 权限，表现是？",
        options: [
          "addService 抛异常，并在 dmesg 留下 avc",
          "注册成功但查找不到",
          "服务自动降级为 isolated 可见",
          "servicemanager 直接崩溃",
        ],
        answer: 0,
        explanation:
          "add 规则在注册时检查，缺规则会让 addService 失败并记录 avc；find 规则才影响查找结果。",
      },
      {
        q: "服务进程重启后，客户端缓存的旧代理会怎样？",
        options: [
          "自动指向新进程",
          "变成 null 但调用不报错",
          "调用抛 DeadObjectException，需要重新查找",
          "被 binder 驱动自动替换",
        ],
        answer: 2,
        explanation:
          "代理绑定的是旧的 binder 节点，服务重启后节点失效；必须靠死亡通知清理缓存并重新 getService。",
      },
    ],
  },
  {
    id: "boot-systemserver-services",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 11,
    title: "system_server 内部的服务注册：三条时间线与两层可见性",
    subtitle: "构造、onStart、onBootPhase 各管一段，binder 名字与 LocalServices 是两张不同的表。",
    minutes: 48,
    difficulty: 3,
    tags: ["SystemService", "publishBinderService", "LocalServices", "boot phase", "ServiceManager"],
    keyPoints: [
      "构造、onStart、onBootPhase 是三条时间线：只有 onStart 里注册 binder 名字，其他进程才可能查到该服务。",
      "publishBinderService 把对象包成 binder 并 addService；LocalServices 只在同进程可见，不经过 servicemanager。",
      "getSystemService 在应用侧还有一层静态工厂缓存，服务注册之前调用过并缓存 null 的进程不会自动重试。",
      "同名服务重复注册在 user 构建上失败，在 eng 或 userdebug 上可能被覆盖，制造出环境相关的两套行为。",
      "注册完成不等于就绪：依赖未就绪时方法应抛出明确异常，而不是返回 null 让调用方猜。",
    ],
    sections: [
      {
        type: "p",
        text: "system_server 里有上百个服务，但「服务」这个词在这里有三层含义：一个实现 SystemService 接口、参与生命周期回调的 Java 对象；一个注册到 servicemanager、其他进程能用名字找到的 binder；一个只在 system_server 进程内可见、用 LocalServices 取用的单例。三者经常同时存在，却不是同一件事。混淆它们，就会写出「构造完就去查别人」「注册了却查不到」「本机正常用户机崩溃」这类问题。这一节按三条时间线拆开：构造与 onStart、binder 注册与可见性、boot phase 与就绪，最后落在覆盖注册与重启后的代理失效上，并给出可执行的排障顺序。之所以要分清，是因为三者的失败模式完全不同：对象没建好是崩溃，名字没注册是查不到，依赖没就绪是用起来出错，这在厂商定制里尤其常见。",
      },
      {
        type: "h",
        text: "构造、onStart 与 onBootPhase",
      },
      {
        type: "p",
        text: "SystemServiceManager.startService 用反射构造服务对象，构造器里只应该做不依赖别人的初始化：拿 Context、建 Handler、准备数据结构。onStart 是注册阶段，publishBinderService 把对象包成 binder 并 addService，其他进程从这一刻起才可能查到名字。onBootPhase 是就绪阶段，服务在这里才允许跨服务调用，因为前面的服务可能还没走完 onStart。三条时间线对应三种失败：构造里做重活拖慢整批服务，onStart 里同步调用别人可能死锁，onBootPhase 里还在注册会让依赖方在更早的阶段查不到。判断一段代码该放哪，只需问：这段逻辑需要别人已经就绪吗？还有一个隐含约束：onStart 与 onBootPhase 都跑在 system_server 主线程上，任何一段慢都会推迟后面所有服务，而不只是自己；构造阶段抛出异常则会让整个 system_server 启动失败，所以构造里不要做可能失败的外部依赖。",
      },
      {
        type: "code",
        title: "一个服务的三段生命周期",
        language: "java",
        code: "public class SampleService extends SystemService {\n    private final IBinder mBinder = new SampleBinder();\n\n    public SampleService(Context context) {\n        super(context);\n        // 构造阶段：只准备自己，不查别的服务\n    }\n\n    @Override\n    public void onStart() {\n        // 注册阶段：从这一刻起，其他进程才可能按名字找到它\n        publishBinderService(Context.SAMPLE_SERVICE, mBinder, false, 100);\n        LocalServices.addService(SampleInternal.class, new SampleInternal());\n    }\n\n    @Override\n    public void onBootPhase(int phase) {\n        if (phase == SystemService.PHASE_SYSTEM_SERVICES_READY) {\n            // 就绪阶段：此时才允许跨服务调用\n            mReady = true;\n        }\n    }\n}",
      },
      {
        type: "h",
        text: "注册之后的可见性",
      },
      {
        type: "p",
        text: "publishBinderService 内部做两件事：把对象包成 binder 节点，然后 addService。名字进的是 servicemanager 的全局表，所以它天然跨进程可见；是否允许 isolated 进程查到由 allowIsolated 决定，dumpPriority 只影响 dumpsys 的排序。业务方常用的 getSystemService 走另一条路：它查的是 SystemServiceRegistry 里的静态工厂，第一次调用时通过 ServiceManager 拿代理并缓存，之后直接用缓存。这意味着「服务已经 publish」与「getSystemService 能拿到」之间还隔着一层应用侧缓存；如果应用在服务注册之前调用过并缓存了 null，后面不会自动重试。框架代码在开机早期因此要用 checkService 轮询，而不是直接 getService。checkService 只查名字、不做接口转换，适合在轮询里判断服务是否出现；一旦拿到结果，仍要走 asInterface 与权限检查。",
      },
      {
        type: "table",
        headers: ["阶段", "能做什么", "典型错误"],
        rows: [
          ["构造", "建对象、拿 Context", "查其他服务、读文件、发 binder"],
          ["onStart", "注册 binder、加 LocalServices", "做耗时初始化"],
          ["onBootPhase", "跨服务调用、注册回调", "重复 publish 同名服务"],
          ["boot 完成后", "处理用户请求", "假设所有服务都已就绪"],
        ],
      },
      {
        type: "p",
        text: "LocalServices 是进程内的服务表，键是 Class 对象，值是实现；它不经过 binder，不检查权限，也不出现在 service list 里。system_server 内部大量用它共享不需要跨进程的能力，比如内部策略对象。它的生命周期与进程绑定，system_server 重启后全部重建。用错它的典型场景是：应用进程想用它拿系统内部对象，结果拿到 null，因为它根本不在同一个进程。反过来，把本该进程内共享的对象注册成 binder，会凭空多出序列化与权限成本，还会让其他进程有机会调用本不该暴露的接口。判断标准很简单：调用方与被调用方是否永远在同一个进程；只要有可能跨进程，就应该走 binder 并补上权限。",
      },
      {
        type: "h",
        text: "覆盖注册、重启与排障",
      },
      {
        type: "p",
        text: "同名服务重复注册在 user 构建上会直接抛异常，在 eng 或 userdebug 上历史上允许覆盖，这让「开发机正常、用户机崩溃」成为一类经典问题。覆盖注册还会让已经拿到旧代理的进程继续调用旧实现，而新查找的进程拿到新实现，同一台设备上出现两套行为。排查时先确认构建类型，再用 service list 看名字是否只有一个，最后对比 dumpsys 输出是否来自预期实现。另一个高频问题是 system_server 重启：重启后所有服务对象重建，binder handle 全部变化，应用里缓存的代理会失效；系统组件靠 linkToDeath 清理，应用侧依赖 getSystemService 的缓存失效机制，但自己存了 IBinder 就必须自己处理。更麻烦的是局部失效：一部分代理被死亡回调清掉，另一部分还留在成员变量里，故障表现因此看起来随机。",
      },
      {
        type: "p",
        text: "服务注册了却不可用，还有一种隐蔽形态：binder 已注册，但服务内部依赖还没就绪，方法调用返回空结果或抛 IllegalStateException。这类问题在开机早期最密集，因为注册与就绪之间有一个窗口。设计上应该让方法自己检查依赖状态并给出明确异常，而不是返回 null 让调用方猜；调用方则应该在 boot 完成之后再发起依赖较强的请求。用 dumpsys 看服务内部状态、用 service call 直接打一次事务，比反复读日志更快区分没注册与注册了但没就绪。日志里表现为一连串空指针或 IllegalStateException，时间点集中在开机后几秒；对开机流程而言，这个窗口越短越好，把依赖初始化并行化、把非关键依赖改成懒加载，都是缩短窗口的手段。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "注册完成不等于可以服务",
        text: "publishBinderService 只是把名字放进了电话簿，服务内部的依赖可能还没准备好。把重初始化放在 onBootPhase，把可失败的操作做成显式错误，比在 onStart 里赌别人已经起来可靠得多；同理，调用方也要区分「查不到」与「查到了但不能用」，这两类问题的修法完全不同。把就绪状态做成可查询的，比让调用方反复试错更省事。",
      },
    ],
    interview: [
      {
        q: "SystemService 的 onStart 与 onBootPhase 各自适合做什么？",
        level: "高频",
        a: "onStart 只做注册：publishBinderService、LocalServices、注册广播接收者，保证名字与入口就位。onBootPhase 做依赖初始化：此时其他核心服务已经注册，可以安全地 getService 并建立回调。把重活放 onStart 会拖慢整批启动，把注册放 onBootPhase 则会让依赖方在更早阶段查不到。",
      },
      {
        q: "LocalServices 与 ServiceManager 的区别是什么？",
        level: "高频",
        a: "LocalServices 是进程内的类型表，键为 Class，值是实现，不经过 binder，没有权限检查，也不会出现在 service list 里；ServiceManager 是跨进程的名字表，返回 binder 代理，受 SELinux 约束。前者适合 system_server 内部共享对象，后者适合对外暴露接口。",
      },
      {
        q: "为什么应用在开机早期 getSystemService 可能拿到 null？",
        level: "进阶",
        a: "服务可能还没走到 onStart 注册，也可能应用侧已经缓存过一次失败结果。getSystemService 的缓存不区分「还没注册」与「不存在」，所以早期调用之后不会自动重试。框架内部用 checkService 轮询来规避，应用侧则应该在 boot 完成后再调用，或自己处理空结果。",
      },
      {
        q: "覆盖注册会带来哪些难以复现的问题？",
        level: "进阶",
        a: "同一个名字可能对应两个实现，旧代理继续指向旧对象，新查找拿到新对象；两套行为在同一台设备上并存，日志看起来都正常。它在 eng 或 userdebug 上被允许，在 user 上失败，所以问题只在特定构建暴露。排查时要先确认构建类型，再看 service list 与 dumpsys 输出来自哪个实现。",
      },
      {
        q: "如何设计一个「注册了但依赖未就绪」的服务？",
        level: "系统",
        a: "服务内部维护明确的状态机，方法在状态不满足时抛出带原因的异常，而不是返回 null 或空集合；对可排队的请求做缓存并在就绪后重放；对外暴露一个就绪查询接口，让调用方能区分「不存在」与「暂不可用」。启动阶段尽量把依赖初始化前移到 onBootPhase，缩短这个窗口。",
      },
      {
        q: "system_server 重启后，为什么有些功能会长时间异常？",
        level: "系统",
        a: "重启后所有服务对象与 binder handle 都会变化，持有旧代理的进程如果没监听死亡，就会持续调用失效节点；还有进程缓存了「服务不存在」的结论，不会重新查询。系统组件通常有死亡回调与重试，第三方或厂商代码未必有。表现是部分功能异常、部分正常，重启应用后恢复。",
      },
    ],
    quiz: [
      {
        q: "一个 SystemService 想让其他进程按名字找到自己，应该在哪个回调里注册？",
        options: ["构造器", "onBootPhase", "onBootComplete", "onStart"],
        answer: 3,
        explanation:
          "onStart 是注册阶段，publishBinderService 在这里把名字放进 servicemanager；构造阶段太早，onBootPhase 又太晚。",
      },
      {
        q: "LocalServices 的特点是？",
        options: [
          "跨进程可见，受 SELinux 约束",
          "仅同进程可见，按键类型取用，不经过 binder",
          "会自动同步到 servicemanager",
          "只能由应用进程使用",
        ],
        answer: 1,
        explanation:
          "LocalServices 是进程内的类型表，没有 IPC 与权限检查，因此只适合同一进程内共享对象。",
      },
      {
        q: "服务已经 publish，但另一个进程 getService 仍返回 null，最不可能的原因是？",
        options: [
          "服务的 dumpPriority 设置得太低",
          "调用方缺少 find 权限",
          "服务在调用之后才注册",
          "接口描述符不匹配",
        ],
        answer: 0,
        explanation:
          "dumpPriority 只影响 dumpsys 的排序，不影响查找结果；其余三项都会让查找或接口转换失败。",
      },
    ],
  },
  {
    id: "boot-watchdog-timeout",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 12,
    title: "Watchdog 超时之后：一次 system_server 自杀的证据链",
    subtitle: "HandlerChecker 的投递判据、traces 与 dropbox 的落点，以及它证明不了的那部分。",
    minutes: 50,
    difficulty: 3,
    tags: ["Watchdog", "HandlerChecker", "traces", "dropbox", "system_server"],
    keyPoints: [
      "Watchdog 周期性向注册过的 Handler 投递检查任务，用任务是否被取走判断目标线程是否还在处理消息。",
      "默认 30 秒检查间隔、60 秒超时预算；调试器连接时只记录不杀，读日志前先确认这些开关。",
      "超时后先 dump 全系统栈到 /data/anr 与 dropbox，再杀掉自己；真正的重启由 init 重新拉起 zygote 完成。",
      "它只覆盖注册过的 monitor，普通 binder 线程、native 死锁与未跨过两轮的慢阻塞都不在判据内。",
      "读记录的顺序是从阻塞线程栈顶找等待对象，再沿着调用链找锁持有者，而不是先看谁杀了 system_server。",
    ],
    sections: [
      {
        type: "p",
        text: "Watchdog 是 system_server 里的一条独立线程，职责只有一个：确认那些必须一直转的线程还在转。它的判据很朴素——定期往目标线程的消息队列里投一个任务，如果在预算内没有被取走，就认为目标卡住了。确认卡住之后，它做的事情也很朴素：把全系统线程栈写下来，然后杀掉 system_server。真正难的不是它怎么判断，而是判断完之后留下的证据怎么读：一次 watchdog 记录里通常同时有 AMS 主线程、binder 线程、锁持有者和被等待进程的栈，谁是真凶要靠调用链推，而不是看谁排在前面。它也是系统里最容易被误解的组件之一：看起来在监控一切，实际上只盯几把锁。它给出的结论很粗暴，但取证信息足够定位到具体锁与调用栈，前提是你会读。下面按判据、超时动作、盲区三段拆，最后给一次完整的取证顺序。",
      },
      {
        type: "h",
        text: "判据：投递与取走",
      },
      {
        type: "p",
        text: "Watchdog 内部维护一组 HandlerChecker，每个 checker 绑定一个 Handler 与一个名字。每轮检查开始时，checker 把一个空任务 post 到目标队列并记录时间；如果下一轮开始时任务还没被执行，说明目标线程的 Looper 在这段时间里没有处理消息。默认检查间隔是 30 秒，超时预算是 60 秒，也就是连续两轮都没动静才判定。这个设计不需要采样也不需要 hook，代价是粒度粗：一个 40 秒的阻塞不会被发现，一个刚好跨过两轮边界的阻塞可能被误判为更长。device idle 与调试器连接会改变预算：调试器连着时只记录不杀，所以「复现不了重启」有时只是因为调试器没关。checker 还会记录等待次数与最大等待时间，日志里的这些数字是判断偶发慢还是稳定卡死的依据；如果 system_server 在检查窗口内被杀，dropbox 里可能只有半份 traces，读的时候注意时间戳。",
      },
      {
        type: "code",
        title: "四处取证：记录、崩溃缓冲、traces 与 pid",
        language: "bash",
        code: "# 最近一次 watchdog 记录：谁被阻塞、阻塞在哪\nadb shell dumpsys dropbox --print system_server_watchdog | head -120\n\n# 崩溃缓冲区里的杀进程记录，通常带 Blocked in handler on\nadb logcat -b crash -d | grep -B5 -A30 'WATCHDOG KILLING'\n\n# traces 落盘位置，按时间排序找最新一份\nadb shell ls -lt /data/anr | head\n\n# 确认 system_server 是否真的重启过：pid 变化是直接证据\nadb shell pidof system_server\nadb shell getprop sys.boot_completed",
      },
      {
        type: "h",
        text: "超时之后：dump、dropbox 与自杀",
      },
      {
        type: "p",
        text: "判定超时后，Watchdog 先把 Java 线程栈、native 栈、锁信息与部分系统状态写进 /data/anr 下的 traces 文件，同时投递到 dropbox 的 system_server_watchdog 条目。然后打印一行 WATCHDOG KILLING SYSTEM PROCESS，带上被阻塞的 handler 名字，最后杀掉自己所在的进程。system_server 死掉后，init 发现 zygote 的子进程消失，按 zygote 的 restart 策略重启整个框架：zygote 重启、system_server 重建、所有应用进程消失。用户看到的是开机动画重播，而 logcat 里可能只有短短几行。理解这一点很重要：watchdog 不是让系统恢复，它只是把不可恢复的卡死变成一次可控的重启。重启后 system_server 的初始化会重新走一遍，若卡死是确定性的，就会形成固定周期的 boot loop，这正是「每三分钟重启一次」的来源。",
      },
      {
        type: "table",
        headers: ["证据", "位置", "能回答什么"],
        rows: [
          ["Blocked in handler on X", "crash buffer", "哪个受监控线程卡住"],
          ["线程栈与锁", "/data/anr/traces", "卡在哪个调用、等哪把锁"],
          ["dropbox 条目", "system_server_watchdog", "历史发生次数与时间点"],
          ["pid 变化", "pidof system_server", "是否真的重启过"],
          ["boot_progress", "events buffer", "重启后开机走到哪一步"],
        ],
      },
      {
        type: "p",
        text: "读栈的顺序应该从阻塞线程的栈顶往下看：栈顶是它正在等的调用，通常是 binder transaction、monitor enter 或 native 的 futex；再找它等的是谁——binder 调用要看 reply 来自哪个进程，锁要看持有者线程的栈。watchdog 的 dump 包含所有线程，所以经常能看到 A 等 B、B 等 C、C 等 A 的环，这时根因不在单点上，而在环里最不该做同步调用的那一段。另一个常见形态是主线程在等一个应用进程的 binder 回包，而那个应用自己卡在主线程，watchdog 只看到 system_server 侧在等，真正的死锁在应用里。在 traces 里，native 栈与 Java 栈要对照看，前者能暴露 binder 驱动里的等待。如果栈里出现大量线程都在等同一把锁，持有者往往不在 system_server 里，而在一个被同步调用的应用进程里。",
      },
      {
        type: "h",
        text: "盲区与排障边界",
      },
      {
        type: "p",
        text: "watchdog 只覆盖注册过的 monitor：AMS、PMS、WMS、PowerManagerService 等主线程 Handler 在列，普通 binder 线程、子线程池、native 线程不在列。所以它能证明的只是某个受监控线程的 Looper 停了，不能证明系统哪里坏了。三类盲区最常见：主线程被 40 秒的操作拖慢但没跨过两轮；native 死锁导致 Java 线程看起来正常；binder 线程池被占满，主线程其实还能跑，但所有跨进程调用都在排队。后者在 traces 里表现为大量 binder 线程停在 transaction 上，而 watchdog 可能根本不触发。还有一类是假活：Looper 在转，但每个消息都处理很久，任务能被取走却迟迟不完成，watchdog 也不会报。",
      },
      {
        type: "p",
        text: "排障时不要先怀疑 watchdog 太敏感，也不要试图调大超时。超时只是症状，调大只会让卡死持续更久。正确顺序是：确认是否真的重启（pid 与 boot_progress）、拿到最新 traces、定位阻塞线程与等待对象、判断是对端进程问题还是本进程锁问题、最后才决定修哪一段。如果现场已经丢了，用 dropbox 的历史条目统计频率，用 perfetto 抓下一次的 sched 与 binder 数据，比反复重启设备有效。对自定义系统服务，注册一个 monitor 能让下一次卡死有据可查，但注册得越多，覆盖越大，误杀面也越大。记录里没有异常栈不代表没问题，watchdog 是定时器，不是调试器。另外，超时记录里的 CPU 负载能帮助区分「忙」与「等」：忙是计算密集，等是锁或 IO，两者的修法不同；对量产设备，建议把 watchdog 历史与开机次数一起上报，能区分偶发与批量。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "watchdog 不是 ANR 探针",
        text: "ANR 针对的是应用主线程与输入、广播、服务的响应超时，判据与处置都不同；watchdog 针对的是 system_server 内部受监控线程。把两者混为一谈，会在错误的进程里找根因。看到 WATCHDOG KILLING 就翻 system_server 的 traces，看到 ANR 就翻应用自己的 traces。两者的取证文件都在 /data/anr，但内容与判据不同，别拿错。",
      },
    ],
    interview: [
      {
        q: "Watchdog 如何判断一个线程卡住了？",
        level: "高频",
        a: "它向目标 Handler 的队列投递一个空任务并记录时间，下一轮检查时如果任务还没被执行，就认为目标线程在这段时间内没有处理消息。默认 30 秒一轮、60 秒超时，连续两轮没动静才判定。它不采样调用栈，也不知道线程在做什么，只依据「消息有没有被消费」。",
      },
      {
        q: "Watchdog 超时后做了什么？",
        level: "高频",
        a: "先 dump Java 线程栈、native 栈、锁与系统状态到 /data/anr，同时投递到 dropbox；然后打印带 handler 名字的 WATCHDOG KILLING 日志，最后杀掉自己。system_server 退出后由 init 重启 zygote 与整个框架，所有应用进程一起消失。",
      },
      {
        q: "为什么调大 Watchdog 超时通常不是正确答案？",
        level: "进阶",
        a: "超时是症状，说明某个受监控线程长时间不处理消息。调大只会让卡死持续时间更长，用户感知到的无响应从 60 秒变成更久，而且根因仍在。正确方向是修掉同步阻塞、缩短锁持有时间、把跨进程调用移出主线程；只有在确认是慢而正常的初始化时，才考虑超时参数。",
      },
      {
        q: "watchdog 的 traces 里线程很多，应该怎么读？",
        level: "进阶",
        a: "先定位日志里点名的 handler 对应线程，看它的栈顶在等什么；再顺着等待对象找持有者或对端，必要时沿着 binder 调用看目标进程。若是环状等待，重点找环里哪一段是不该出现的同步调用。不要从第一个线程往下读，也不要把栈里出现次数最多的方法当成根因。",
      },
      {
        q: "watchdog 有哪些覆盖不到的情况？",
        level: "系统",
        a: "未注册成 monitor 的线程、native 死锁、binder 线程池耗尽，以及慢但没有跨过两轮的阻塞。它只回答「某个受监控 Looper 停了」，不回答「系统哪里坏了」。所以要用 ANR traces、binder 统计、perfetto 与 dumpsys 补充，而不是把所有卡顿都归给它。",
      },
      {
        q: "如果让你为厂商定制服务加监控，会怎么做？",
        level: "系统",
        a: "把关键线程注册成 monitor，并给一个可读的名字，保证日志里能直接定位；同时在服务内部记录阶段耗时与锁等待，作为 traces 之外的补充。监控不是越多越好，注册的 monitor 越多，误杀面越大；要保证被监控线程确实是「停住就等于系统不可用」的那一类。",
      },
    ],
    quiz: [
      {
        q: "HandlerChecker 判断目标线程卡住的依据是？",
        options: [
          "定期采样线程的 CPU 占用",
          "线程的优先级被降低",
          "投递的任务在超时预算内没有被取走",
          "binder 调用返回了错误码",
        ],
        answer: 2,
        explanation:
          "它只看消息队列是否还在被消费，不采样、不 hook；任务没被取走说明 Looper 长时间没有处理消息。",
      },
      {
        q: "调试器连接时，Watchdog 的典型行为是？",
        options: [
          "照常杀进程",
          "把超时时间减半",
          "停止所有检查",
          "记录超时但不杀进程",
        ],
        answer: 3,
        explanation:
          "调试场景下杀进程会破坏现场，Watchdog 只记录并跳过杀进程，所以连着调试器时可能复现不了重启。",
      },
      {
        q: "system_server 被 Watchdog 杀掉后，谁会把它重新拉起来？",
        options: [
          "应用进程通过 binder 重连触发",
          "init 按 zygote 的重启策略重建框架",
          "kernel 直接重启 system_server",
          "servicemanager 负责重启",
        ],
        answer: 1,
        explanation:
          "system_server 是 zygote 的子进程，它退出后 init 重启 zygote，再由 zygote 重新 fork 出 system_server。",
      },
    ],
  },
  {
    id: "boot-process-freezer",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 13,
    title: "进程冻结：把缓存进程挂起，而不是杀掉",
    subtitle: "cgroup v2 的挂起语义、binder 解冻的时机成本，以及冻结与 LMK 之间的分工。",
    minutes: 46,
    difficulty: 3,
    tags: ["freezer", "cgroup v2", "CachedAppOptimizer", "LMK", "binder"],
    keyPoints: [
      "freezer 用 cgroup v2 的 cgroup.freeze 挂起整个进程组，写 1 停止调度、写 0 恢复，内存与 fd 全部保留。",
      "冻结不是 SIGSTOP：进程收不到信号、无法感知，恢复后从被挂起的指令继续执行。",
      "只有 cached 且无前台组件、无前台服务、无唤醒锁的进程才进入候选，进入后还有 debounce 窗口。",
      "对冻结进程的同步 binder 调用会阻塞到解冻，AMS 在派发组件启动前必须先解冻，否则就是一次超时。",
      "冻结不替代回收：内存压力下 LMK 仍按 adj 选择牺牲者，冻结进程同样在列。",
    ],
    sections: [
      {
        type: "p",
        text: "冻结是介于「让它跑」与「杀掉它」之间的第三种状态。缓存进程占着内存却不干活，杀掉能立刻回收内存，但下次启动要重新付出冷启动成本；冻结则把它挂起，内存保留、CPU 归零，需要时再解冻。Android 从 11 开始在支持 cgroup v2 的设备上用 freezer 实现这件事，AMS 侧由 CachedAppOptimizer 驱动。它带来的收益是内存与启动速度的折中，带来的新问题是解冻不是免费的：一次点击可能先触发解冻、调度、缺页，再进入真正的业务逻辑。理解冻结要抓住三点：谁有资格被冻、冻住之后 binder 怎么处理、以及冻结与 LMK 的优先级关系。它既不是保活，也不是杀进程，而是一种可控的中间态。",
      },
      {
        type: "h",
        text: "cgroup v2 的挂起语义",
      },
      {
        type: "p",
        text: "freezer 的实现是 cgroup v2 的 cgroup.freeze 文件：向某个 cgroup 写 1，内核停止调度这个 cgroup 里的所有任务；写 0 恢复。它不是 SIGSTOP：进程收不到信号，也无法感知自己被冻住，恢复后从被挂起的指令继续执行。AMS 为每个进程维护一个 cgroup，路径大致是 /sys/fs/cgroup/uid_<uid>/pid_<pid>，冻结与解冻就是往这个文件写值。因为挂起发生在内核调度层，冻结期间进程不消耗 CPU、不产生 wakeup，但它的内存、文件描述符、binder 节点全部保留。这也意味着冻结不能替代回收：内存压力大时，冻结的进程仍然是 LMK 的候选，只是它被杀时不会先被唤醒。文件写入是异步生效的：写完 1 之后，任务可能还要跑一小段才真正停下，所以读状态时要留出窗口。",
      },
      {
        type: "code",
        title: "确认冻结状态与策略参数",
        language: "bash",
        code: "# 看某个进程是否被冻结：1 表示已挂起，0 表示运行\nadb shell cat /sys/fs/cgroup/uid_10123/pid_4567/cgroup.freeze\n\n# AMS 侧的冻结状态与统计\nadb shell dumpsys activity processes | grep -i -A3 frozen\n\n# 当前的冻结策略参数：debounce、超时与豁免\nadb shell dumpsys activity settings | grep -i freeze\n\n# 内核是否支持 freezer\nadb shell cat /sys/fs/cgroup/cgroup.controllers",
      },
      {
        type: "h",
        text: "谁被冻结，谁不能",
      },
      {
        type: "p",
        text: "候选池是 cached 进程，也就是 adj 落在缓存区间、没有前台组件、没有前台服务、没有持有唤醒锁的进程。AMS 在进程进入 cached 后不会立刻冻，而是等一个 debounce 窗口，避免刚退到后台又被拉起的进程被反复冻结解冻。冻结前还要检查是否有 pending 的广播、是否有正在处理的 service 启动请求；有的话推迟，否则会把一次正常调用冻成超时。以下几类通常不会被冻：持有 audio focus 的、正在播放媒体的、有活跃 provider 的、被明确豁免的。这些豁免不是永久白名单，而是按状态动态判断，所以同一个进程在一天里可能被冻很多次。冻结与解冻的决策都在 system_server 侧，进程自己无法拒绝，也无法在冻结前做清理，因此不能依赖 finalize 或 onTrimMemory 保存关键状态。",
      },
      {
        type: "table",
        headers: ["状态", "是否冻结", "原因"],
        rows: [
          ["前台或可见", "否", "有用户可见组件"],
          ["前台服务", "否", "用户可感知的后台工作"],
          ["cached 且稳定", "是", "无组件、无唤醒锁"],
          ["cached 但有 pending 广播", "推迟", "冻住会让广播超时"],
          ["正被 binder 调用", "先解冻", "同步调用需要目标线程"],
        ],
      },
      {
        type: "p",
        text: "binder 与冻结的交互是最容易出问题的地方。对一个已冻结的进程发起同步 binder 调用，调用方会一直阻塞，直到目标被解冻并处理完；如果没人解冻，调用方最终超时。AMS 在派发组件启动、发送广播、绑定服务之前，会先对该进程发起解冻，因此正常路径不会把调用打到冻结进程上。但有两类路径会漏：一是 native 侧直接拿 handle 调用，绕过了 AMS 的解冻判断；二是调用方持有的是一个已经过期或被复用的 handle。表现都是偶发几十秒超时，而日志里没有异常，只有 binder 的超时统计。排查时要把调用时间点与目标进程的 freezer 状态对齐。如果目标在冻结前正好持有一把文件锁，调用方可能一直等到解冻才拿到锁，这类阻塞在 traces 里表现为 futex 等待。",
      },
      {
        type: "h",
        text: "取舍与验证",
      },
      {
        type: "p",
        text: "冻结的核心取舍是「用一次解冻成本换一段内存占用时间」。收益体现在 cached 进程的 RSS 与 CPU 上：冻结后这些进程不再参与调度，后台耗电与 CPU 争抢都会下降。成本体现在首次访问的延迟上：解冻要恢复调度、可能触发缺页、还要重新走一遍 binder 事务，几十毫秒是常态，冷数据甚至更久。因此冻结策略必须与设备内存档位匹配：内存大的设备可以多留缓存进程、少杀多冻；内存小的设备冻结收益有限，因为很快还是要杀。判断策略是否合适，不能只看冻了多少个，要看解冻多少次、每次多久、有多少次解冻后立刻又被冻回去。另一个变量是厂商的省电策略：有的会在 Doze 期间更激进地冻结，导致闹钟与同步延后。",
      },
      {
        type: "p",
        text: "验证冻结改动要用可对比的指标：固定场景下 cached 进程数量与总 RSS、应用冷启动的 90 分位、解冻次数与解冻耗时分布、以及后台待机的电流。只测平均值会被少数长尾掩盖；只看内存会被「冻着不杀」误导，因为冻结省的是 CPU 与调度，不是物理页。灰度时还要注意内核与 cgroup 配置差异：容器化环境、旧内核、被改过 cgroup 挂载的机型上，freezer 可能不可用，AMS 会退化成不冻结，功能表现正常但收益消失，这类静默降级只能靠启动日志里的能力探测确认。报告里要把冻结能力是否可用单独列出，否则不同机型的数据不可比。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "冻结不是保活",
        text: "冻结只保证进程不被调度，不保证它不被杀。内存压力上来时，LMK 仍然按 adj 选择牺牲者，冻结进程同样在列。把冻结当成让后台常驻的手段，最终会得到「进程还在、状态却过期」的更难查的问题；真正的保活要靠前台服务与用户可见的正当理由；冻结只解决「不干活还占 CPU」这一件事。",
      },
    ],
    interview: [
      {
        q: "freezer 与 SIGSTOP 的区别是什么？",
        level: "高频",
        a: "SIGSTOP 是进程级信号，进程可以被跟踪器观察到状态变化；freezer 是 cgroup 级的调度暂停，进程收不到任何信号，也无法感知自己被冻住，恢复后从原指令继续。freezer 作用于整个 cgroup，天然覆盖多线程，不需要逐个线程处理。",
      },
      {
        q: "哪些进程会被选为冻结候选？",
        level: "高频",
        a: "adj 落在缓存区间、没有前台或可见组件、没有前台服务、没有持有唤醒锁、没有 pending 广播或 service 启动请求的进程。进入 cached 后还要经过 debounce 窗口，避免抖动。具体阈值与豁免名单随版本和厂商配置变化，读策略要看 dumpsys activity settings。",
      },
      {
        q: "对冻结进程发起同步 binder 调用会发生什么？",
        level: "进阶",
        a: "调用方会阻塞，直到目标被解冻并处理完请求；如果没有人解冻，调用方最终超时。AMS 在派发组件启动前会主动解冻，所以正常路径不会出现；native 直接调用或持有失效 handle 时可能绕过这一层，表现为偶发的长超时。",
      },
      {
        q: "冻结能替代 LMK 吗？",
        level: "进阶",
        a: "不能。冻结只停止调度，物理内存仍然被占用；内存压力上升时 LMK 仍按 adj 回收，冻结进程一样会被杀。冻结优化的是 CPU 与调度，回收优化的是内存，两者是分工而不是替代。把冻结当作省内存手段，会在压力场景下失望。",
      },
      {
        q: "如何判断冻结策略是否伤害了用户体验？",
        level: "系统",
        a: "看解冻次数、解冻耗时分布、以及解冻后短时间内是否又被冻回去；再看用户路径上的首次响应延迟，比如从相机返回相册、从通知进入应用。冻结本身不是问题，频繁冻融与长解冻才是。把这些指标与应用冷启动的 90 分位放在一起看，才能区分是冻结造成还是应用自身慢。",
      },
      {
        q: "厂商定制里改动冻结策略要注意什么？",
        level: "系统",
        a: "先确认内核与 cgroup 版本支持，否则策略会静默失效；再确认豁免名单覆盖了自家的常驻服务与车机、TV 等特殊形态；最后用灰度验证功耗与延迟，而不是只看内存。改动 debounce 与超时要保守，过短会造成冻融抖动，过长则失去省电收益。",
      },
    ],
    quiz: [
      {
        q: "向 cgroup.freeze 写入 1 的效果是？",
        options: [
          "停止调度该 cgroup 内的任务，内存与状态保留",
          "向组内所有进程发送 SIGSTOP",
          "立刻回收组内进程的内存",
          "把进程优先级降到最低",
        ],
        answer: 0,
        explanation:
          "freezer 是调度层挂起，不发送信号，也不回收内存；恢复时写 0，进程从原指令继续。",
      },
      {
        q: "冻结与 LMK 的关系是？",
        options: [
          "冻结后就不会被 LMK 选中",
          "冻结只停止调度，内存压力下仍会被 LMK 回收",
          "LMK 只回收冻结进程",
          "两者互不影响",
        ],
        answer: 1,
        explanation:
          "冻结省的是 CPU 与调度，不释放物理页；LMK 仍按 adj 选择牺牲者，冻结进程同样在候选里。",
      },
      {
        q: "一次点击触发对已冻结进程的同步 binder 调用，正常情况下会？",
        options: [
          "立即返回空结果",
          "调用被丢弃",
          "目标进程被重启",
          "先解冻目标再完成调用，首次响应变慢",
        ],
        answer: 3,
        explanation:
          "同步调用需要目标线程处理，必须先解冻；解冻、调度与缺页会让首次响应多出几十毫秒。",
      },
    ],
  },
  {
    id: "boot-zygote-socket",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 14,
    title: "Zygote 的 socket 协议：一次 fork 请求里传了什么",
    subtitle: "参数数组、SCM_RIGHTS 传的 fd、pipe 回执，以及常见失败在日志里的样子。",
    minutes: 52,
    difficulty: 3,
    tags: ["Zygote", "socket", "forkAndSpecialize", "SCM_RIGHTS", "startProcess"],
    keyPoints: [
      "监听 socket 由 init 创建并常驻，zygote 重启后继承同一个 fd；客户端按 ABI 选择主 zygote 或 secondary。",
      "请求是结构化参数数组：uid、gid、runtime flags、targetSdk、seinfo、nice name、rlimit 与 fd 列表，顺序由两端共同维护。",
      "fd 通过 SCM_RIGHTS 附带发送，不序列化进消息体；子进程用一条 pipe 写回执，父进程读不到就按超时处理。",
      "请求处理是单线程串行的，一次慢 specialize 会让队列里所有 fork 一起变慢，而不只影响一个应用。",
      "失败取证先看 zygote 是否 restarting、socket 是否还在、SELinux 是否拒绝，再看子进程 exit code 与 tombstone。",
    ],
    sections: [
      {
        type: "p",
        text: "zygote 的 socket 是整条启动链上最窄的一扇门：所有应用进程、所有 isolated 进程、system_server 自己，都要通过它换一次 fork。门很窄是有意为之——zygote 必须保持单线程，fork 才不会复制到别的线程持有的锁。于是请求被设计成一条结构化的消息：一段参数数组，加上一组通过 SCM_RIGHTS 传进来的 fd；子进程 fork 出来后在两件事里二选一，要么 specialize 成功并通过 pipe 回报，要么失败退出。system_server 侧等这个回报，等不到就超时。理解这条协议，才能读懂 Timed out waiting for zygote、Zygote failed to write 这类日志，也才能解释为什么一次慢 specialize 会让一批应用同时启动失败。它还是理解「应用进程为什么不是应用自己创建的」最直接的一层；它的稳定性直接决定冷启动成功率。",
      },
      {
        type: "h",
        text: "socket 的归属与选择",
      },
      {
        type: "p",
        text: "监听 socket 由 init 在解析 rc 时创建，路径是 /dev/socket/zygote，属主 root、属组 system、权限 660。zygote 进程通过继承拿到 fd，自己不做 bind；这意味着 zygote 崩溃重启后，新进程继承的是同一个监听 fd，端口与 backlog 都不会丢，客户端在重启窗口里的连接会排队而不是被拒绝。主 zygote 服务 64 位应用，zygote_secondary 服务 32 位应用，客户端按目标 ABI 选择 socket；WebView 与 isolated 进程还有各自的 child zygote，用不同的 socket 名与更严格的 seccomp 策略。选择逻辑在 ZygoteProcess 里，它维护每个 socket 的连接状态，连不上就重试，重试失败才把异常抛给 startProcess。socket 的 backlog 在 init 创建时确定，队列满之后新的 connect 会被拒绝或阻塞，这也是 zygote 卡住时客户端看到连接错误的原因之一。",
      },
      {
        type: "code",
        title: "socket、状态与失败日志",
        language: "bash",
        code: "# socket 的属主、权限与 SELinux 标签\nadb shell ls -lZ /dev/socket/zygote /dev/socket/zygote_secondary\n\n# zygote 是否在重启循环\nadb shell getprop init.svc.zygote\nadb shell getprop init.svc.zygote_secondary\n\n# fork 请求相关的失败日志\nadb logcat -b all -d | grep -E 'Timed out waiting for zygote|failed to write|Zygote'\n\n# 父子关系：system_server 的父进程应当是 zygote\nadb shell ps -A -o PID,PPID,NAME | grep -E 'zygote|system_server'",
      },
      {
        type: "h",
        text: "请求与回执",
      },
      {
        type: "p",
        text: "请求体是一个参数数组：先写 uid、gid、附加 gid 数组，再写 runtime flags、targetSdk、seinfo、nice name、rlimit 与挂载命名空间开关，最后写要关闭的 fd 与要保留的 fd 数量。字符串与整数用不同的类型标记区分，顺序由两端共同维护，任何一边改了顺序或增删字段，另一边就会解析错位，这类错误通常表现为子进程以奇怪的 uid 运行或直接 abort。fd 不是序列化进消息体的，而是通过 SCM_RIGHTS 附带在发送调用上，接收方用 recvmsg 取出；system_server 用它传入一条 pipe 的写端，子进程 specialize 成功后往 pipe 写一个成功标记。所以回执不是 socket 的回包，而是这条 pipe 上的一次写；父进程读不到，就只能按超时处理。参数里还有一项容易被忽略：是否要新建 mount namespace，它决定子进程看到的是宿主还是隔离的挂载视图，配错会让应用读到错误的 /data 视图。",
      },
      {
        type: "table",
        headers: ["日志或现象", "含义", "下一步"],
        rows: [
          ["Timed out waiting for zygote", "pipe 上没有回执，子进程没走完 specialize", "看 zygote 栈与子进程 exit"],
          ["Zygote failed to write", "子进程或 zygote 写 pipe 失败", "看 fd 是否被提前关闭"],
          ["Connection refused", "socket 不存在或权限不对", "ls -lZ 与 avc"],
          ["子进程 uid 异常", "参数数组解析错位", "核对两端协议版本"],
          ["fork 慢但成功", "specialize 或预加载耗时", "抓 zygote 的 CPU 与栈"],
        ],
      },
      {
        type: "p",
        text: "协议里最容易被忽略的是 fd 的所有权。父进程把 pipe 写端传下去之后，如果自己没关掉写端，读端永远等不到 EOF；如果子进程在 specialize 之前就关掉了写端，父进程会立刻读到 EOF 并认为失败。这类 bug 不会崩溃，只会让启动成功率随并发变化。另一个细节是 zygote 的单线程：accept、读参数、fork、specialize 全在同一个循环里，任何一步慢都会让后面的请求排队。所以「某个应用启动慢」和「所有应用启动慢」在 zygote 这一层是同一种现象，区别只是排队长度。close-on-exec 标志也要处理：传下去的 fd 如果不该被 exec 继承，必须在 fork 后显式关闭，否则会泄漏到 native 进程里。",
      },
      {
        type: "h",
        text: "排队、超时与取证",
      },
      {
        type: "p",
        text: "zygote 的串行性决定了它是最容易形成头阻塞的地方。一次慢 specialize，比如加载一个巨大的 Application、初始化 native 库、或者被 SELinux 拒绝后反复重试，会让队列里所有请求一起变慢；system_server 侧的等待是有超时的，超时后 startProcess 失败，应用启动直接报错。批量冷启动、开机后第一波应用拉起、以及某个应用反复崩溃重启，都会在这条队列上叠加。判断是不是 zygote 的问题看两点：fork 的耗时分布是否整体抬升，以及 zygote 进程的 CPU 是否长期打满。如果只有单个应用慢，问题在它的 specialize；如果所有应用一起慢，问题在队列或 zygote 本身。USAP 池的存在让一部分 fork 不再经过这条队列，但池子空时仍要回到 zygote，所以它只是削峰，不是消除。这类头阻塞在开机后第一波推送拉起时最明显。",
      },
      {
        type: "p",
        text: "取证的顺序是：先确认 zygote 是否在 restarting，排除崩溃循环；再看 socket 是否还在、权限与标签是否被改动；然后用 logcat 找 Timed out 与 failed to write 的成对出现；最后抓 zygote 的 native 栈与 CPU，确认它卡在 accept、读参数还是 specialize。不要在 zygote 里加日志重编译来查问题，那会改变时序，量产机上也做不到。能用的手段是 perfetto 的 sched 与 binder 数据源、/proc 下的 stack、以及 system_server 侧的 startProcess 耗时统计。对自定义 ROM，给 zygote 加一个请求进入与离开的原子计数并暴露到属性里，是成本最低的观测点。如果 zygote 被杀，socket 仍然在，但 backlog 里的连接会被丢弃，客户端需要重连；这也是重启后第一批启动容易失败的原因。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要在 zygote 里做业务初始化",
        text: "zygote 是单线程的 fork 源头，任何阻塞都会放大成所有应用的启动延迟；任何状态污染都会被所有子进程继承。预热业务代码、连数据库、拉配置都不该放在这里。要优化冷启动，用启动 profile 与预加载列表，而不是在 zygote 里加逻辑。协议兼容性同样是风险：system_server 与 zygote 必须同版本，否则参数错位会以最难查的方式出现；改协议前先想清楚两端如何灰度。",
      },
    ],
    interview: [
      {
        q: "为什么 zygote 的 socket 由 init 创建，而不是自己 bind？",
        level: "高频",
        a: "fd 常驻在 init 手里，zygote 重启后继承同一个监听 socket，端口与 backlog 不丢，客户端连接在重启窗口里排队而不是被拒绝；权限位与 SELinux 标签也由 init 统一设置。zygote 只负责 accept，不做 bind。",
      },
      {
        q: "一次 fork 请求里都传了哪些信息？",
        level: "高频",
        a: "一组参数：uid、gid、附加 gid、runtime flags、targetSdk、seinfo、nice name、rlimit、挂载命名空间开关，以及要关闭与要保留的 fd 数量；fd 本身通过 SCM_RIGHTS 附带发送，不序列化进消息体。参数顺序与类型由 zygote 与 system_server 两端共同维护。",
      },
      {
        q: "为什么回执要走 pipe，而不是 socket 回包？",
        level: "进阶",
        a: "监听 socket 是单线程串行处理的，如果用同一条连接回包，父进程在读回包时无法区分它对应哪一次请求，也容易和下一个请求粘在一起。pipe 为每次 fork 单独建立，生命周期只覆盖一次 specialize，父进程读到写端关闭或成功标记就能判断结果，语义更简单。",
      },
      {
        q: "Timed out waiting for zygote 通常意味着什么？",
        level: "进阶",
        a: "父进程在超时时间内没有从 pipe 读到回执，说明子进程没有走完 specialize，或者 zygote 根本没处理到这次请求。可能是 specialize 太慢、被 SELinux 拒绝后卡住、pipe fd 被提前关闭，或 zygote 正在重启。要结合 zygote 状态、native 栈与子进程 exit code 一起判断。",
      },
      {
        q: "为什么一次慢 specialize 会影响一批应用？",
        level: "系统",
        a: "zygote 用单线程事件循环处理所有 fork 请求，accept、读参数、fork、specialize 串行执行；一次慢 specialize 会让队列里所有请求一起等待。system_server 侧每次 startProcess 都有超时，排队超过预算的请求直接失败。表现是批量冷启动失败或变慢，而不是单个应用的问题。",
      },
      {
        q: "如果让你优化冷启动，会动 Zygote 的哪一部分？",
        level: "系统",
        a: "优先减少 specialize 阶段的工作：用启动 profile 指导 dex2oat、精简预加载类与资源、避免在 zygote 里做业务初始化。其次是用 USAP 池把 fork 与 specialize 的一部分前移，缩短关键路径。协议本身不宜频繁改动，它的兼容性成本很高，收益却有限。",
      },
    ],
    quiz: [
      {
        q: "zygote 的监听 socket 由谁创建？",
        options: ["zygote 自己 bind", "system_server 创建", "init 创建并由 zygote 继承", "kernel 在启动时创建"],
        answer: 2,
        explanation:
          "init 按 rc 声明建好 socket 并长期持有，zygote 继承 fd 后 accept；重启后仍是同一个监听 socket。",
      },
      {
        q: "fork 请求中的 fd 是如何传给 zygote 的？",
        options: [
          "通过 SCM_RIGHTS 附带在发送调用上",
          "序列化进参数数组",
          "写到共享内存",
          "由 init 转交",
        ],
        answer: 0,
        explanation:
          "fd 不能序列化，必须通过辅助数据传递；zygote 用 recvmsg 取出，再交给子进程使用。",
      },
      {
        q: "父进程迟迟读不到 pipe 回执，最直接的含义是？",
        options: [
          "属性服务未启动",
          "子进程没有完成 specialize 或回执通道被破坏",
          "binder 驱动版本不匹配",
          "SELinux 处于宽容模式",
        ],
        answer: 1,
        explanation:
          "回执是子进程 specialize 成功的信号；读不到说明它没走完，或 fd 所有权有问题导致管道提前关闭。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_BOOT_A_CHECKS = {
  "boot-property-service": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "属性读取不需要系统调用，根本原因是？",
      options: [
        "init 为每个进程维护了一份属性副本",
        "属性区被映射进进程地址空间，读是本地内存查找",
        "binder 驱动缓存了所有属性读取",
        "属性数量少，查找成本可以忽略",
      ],
      answer: 1,
      explanation:
        "属性区在开机早期映射到各进程，读取只在本地 trie 上查找，不产生 IPC；写入才需要经过 property_service。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "属性值超过 92 字节时，property_service 的典型行为是？",
      options: [
        "拒绝写入并返回错误",
        "自动拆分到多个键",
        "截断到上限，写入仍可能成功",
        "触发一次 SELinux 拒绝",
      ],
      answer: 2,
      explanation:
        "值有固定上限，超出部分被截断而不是报错，所以结构化数据放进属性会在解析端产生难以定位的错误。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "persist. 前缀的属性在什么时机被读回属性区？",
      options: [
        "开机挂载 /data 之后由 init 读取",
        "每次 getprop 时从磁盘读取",
        "由 bootloader 传给内核",
        "应用首次访问 SettingsProvider 时",
      ],
      answer: 0,
      explanation:
        "persist 属性保存在 /data/property，init 在 /data 可用后读回，因此能跨重启存在。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "向同一个属性连续写入相同的值，init 会？",
      options: [
        "每次都重新执行对应的 trigger",
        "拒绝第二次写入并报错",
        "把写入合并到下次开机",
        "认为值未变化，不重复触发",
      ],
      answer: 3,
      explanation:
        "trigger 由值的变化驱动，写入相同值不会产生新的可见变化，需要每次都执行时应改用 ctl 命令。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "setprop 返回成功但功能没生效，最应该先查什么？",
      options: [
        "重新安装系统镜像",
        "dmesg 里的 avc 与 init.rc 中是否有同名写入",
        "把属性名改短",
        "重启后立刻再写一次",
      ],
      answer: 1,
      explanation:
        "写失败常被忽略返回值，而写入后又被 rc 覆盖也很常见；先看 avc 与同名写入，再看调用代码。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "某设备开机尾段整体变慢，日志显示一个 on property 触发的 trigger 里同步启动了一个重量级 native 服务。最合理的判断是？",
      options: [
        "属性区内存不足，需要扩容",
        "zygote 预加载失败导致重启",
        "该 trigger 占住 init 的事件队列，后续依赖属性的动作被串行推迟",
        "内核调度器把 init 降到了后台",
      ],
      answer: 2,
      explanation:
        "init 的 trigger 在单线程事件队列里串行执行，重量级 start 会让后续属性相关动作一起排队。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "团队把一个较大的 JSON 配置写进 persist 属性，灰度后出现解析失败与配置丢失。最可能的原因是？",
      options: [
        "persist 属性不支持字符串",
        "属性写入会触发整机重启",
        "SELinux 禁止读取 persist 属性",
        "值超过上限被截断，且高频重写让可见状态反复变化",
      ],
      answer: 3,
      explanation:
        "属性值有长度上限且没有事务，超长会被静默截断；结构化配置应放文件或 SettingsProvider。",
    },
  ],
  "boot-servicemanager": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "servicemanager 的 binder 句柄固定为 0，这意味着？",
      options: [
        "它不能接收普通事务",
        "它是 binder 约定的 context manager，名字查找都先找它",
        "它的权限高于其他服务",
        "它只能被 init 调用",
      ],
      answer: 1,
      explanation:
        "句柄 0 是 context manager 的约定位置，进程第一次使用 binder 时会先与它建立联系，再按名字换 handle。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "addService 使用一个已存在的服务名，在 user 构建上通常？",
      options: [
        "静默覆盖旧服务",
        "自动改名后注册",
        "等待旧服务退出后重试",
        "注册失败并抛异常",
      ],
      answer: 3,
      explanation:
        "名字全局唯一，重复注册默认失败；只有特定构建类型在特定路径上允许覆盖，这正是环境差异的常见来源。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "调用 getService 时缺少 service_manager find 权限，表现是？",
      options: [
        "返回 null，并在 dmesg 留下 avc",
        "返回一个权限受限的代理",
        "抛 SecurityException 并终止进程",
        "自动回退到同名的 HIDL 服务",
      ],
      answer: 0,
      explanation:
        "find 规则在查找时检查，缺规则时 servicemanager 返回空结果，调用方看到 null，证据在 avc 日志里。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "hwservicemanager 与 servicemanager 的关系是？",
      options: [
        "同一个进程的两个线程",
        "后者是前者的备份",
        "前者管 HIDL 服务，后者管 AIDL 与系统服务，互不查询",
        "两者共享同一份服务名表",
      ],
      answer: 2,
      explanation:
        "它们是两个进程、两套命名空间，分别服务 HIDL 与 AIDL；HAL 迁移后边界模糊，但进程仍分开。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "客户端缓存了 IBinder 后服务进程重启，旧代理会？",
      options: [
        "自动指向新进程",
        "调用抛 DeadObjectException，需要重新查找",
        "变成 null 但调用不报错",
        "被 binder 驱动自动替换",
      ],
      answer: 1,
      explanation:
        "代理绑定旧节点，节点随进程消失；要靠死亡通知清缓存并重新 getService。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "开机早期某系统组件 getService 得到 null，但 service list 里已有该名字。下一步最该做什么？",
      options: [
        "把调用改成死循环重试",
        "直接重启设备",
        "把服务名换成更短的字符串",
        "查 dmesg 的 avc 与接口描述符，区分权限拒绝与版本不匹配",
      ],
      answer: 3,
      explanation:
        "名字在表里却查不到，要么 find 被拒导致返回 null，要么 asInterface 因描述符不匹配返回 null，两者的证据不同。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "servicemanager 进程异常退出后，系统最可能的表现是？",
      options: [
        "所有 binder 调用立即全部失败",
        "应用进程被批量杀死但系统服务正常",
        "只有新查找失败，已持有的 handle 仍可继续通信一段时间",
        "属性服务接管名字解析",
      ],
      answer: 2,
      explanation:
        "名字解析依赖 servicemanager，新查找会失败；已建立的 handle 仍指向原节点，直到节点或进程失效。",
    },
  ],
  "boot-systemserver-services": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一个 SystemService 想让其他进程按名字找到自己，应该在哪个回调里注册？",
      options: ["构造器", "onBootPhase", "onStart", "boot 完成广播之后"],
      answer: 2,
      explanation:
        "onStart 是注册阶段，publishBinderService 在这里把名字放进 servicemanager；构造太早，onBootPhase 又太晚。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "LocalServices 与 ServiceManager 的关键区别是？",
      options: [
        "前者跨进程可见，后者仅同进程",
        "前者仅同进程可见，按键类型取用，不经过 binder",
        "两者都受 SELinux 的 find 规则约束",
        "前者只能注册系统服务，后者可以注册应用服务",
      ],
      answer: 1,
      explanation:
        "LocalServices 是进程内的类型表，没有 IPC 与权限检查；ServiceManager 才是跨进程的名字表。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "服务已经 publish，另一个进程 getSystemService 仍拿到 null，最不可能的原因是？",
      options: [
        "服务的 dumpPriority 设得太低",
        "调用方缺少 find 权限",
        "调用发生在服务注册之前，应用侧缓存了失败结果",
        "接口描述符不匹配",
      ],
      answer: 0,
      explanation:
        "dumpPriority 只影响 dumpsys 排序，不影响查找与接口转换；其余三项都会导致拿不到可用代理。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "注册服务时 allowIsolated 为 false，影响的是？",
      options: [
        "所有应用都查不到该服务",
        "服务不能被 dump",
        "服务无法响应 oneway 调用",
        "isolated 进程查不到该服务",
      ],
      answer: 3,
      explanation:
        "allowIsolated 控制 isolated 进程是否在可见范围内，普通应用不受这一项影响。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "system_server 重启后，应用自己成员变量里存的 IBinder 会？",
      options: [
        "自动指向新服务",
        "静默变成 null",
        "调用抛 DeadObjectException，需要重新获取",
        "被 binder 驱动迁移到新节点",
      ],
      answer: 2,
      explanation:
        "旧代理绑定旧节点，节点随进程消失；应用自己缓存的代理必须自己监听死亡并重新获取。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "新增服务在 onBootPhase 的较晚阶段才 publish，结果设置应用在开机早期查询总是拿到 null。最合理的修复是？",
      options: [
        "把注册提前到 onStart，把依赖初始化留在 onBootPhase",
        "让设置应用循环重试直到拿到为止",
        "把服务改成 lazy service",
        "降低服务的 dumpPriority",
      ],
      answer: 0,
      explanation:
        "注册与就绪应分开：onStart 负责让名字可见，onBootPhase 负责依赖就绪，这样早期查询至少能拿到代理。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "同一版本在开发机正常、用户机出现两套行为，日志显示同名服务有两个实现。最可能的原因是？",
      options: [
        "用户机的 binder 驱动版本不同",
        "userdebug 允许覆盖注册，掩盖了重名冲突",
        "服务的 onStart 没有被调用",
        "LocalServices 在用户机上不可用",
      ],
      answer: 1,
      explanation:
        "eng 或 userdebug 上允许同名覆盖，开发机因此看不出冲突；user 构建会直接失败或只保留一个实现。",
    },
  ],
  "boot-watchdog-timeout": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "HandlerChecker 判断目标线程卡住的依据是？",
      options: [
        "定期采样线程的 CPU 占用",
        "线程优先级被降低",
        "binder 调用返回错误码",
        "投递的任务在超时预算内没有被取走",
      ],
      answer: 3,
      explanation:
        "它只看消息队列是否还在被消费，不采样也不 hook；任务没被取走说明 Looper 长时间没有处理消息。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "调试器连接时，Watchdog 的典型行为是？",
      options: ["照常杀进程", "记录超时但不杀进程", "把超时减半", "停止所有检查"],
      answer: 1,
      explanation:
        "调试场景下杀进程会破坏现场，Watchdog 只记录并跳过杀进程，所以连着调试器时可能复现不了重启。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "Watchdog 判定超时后的动作顺序是？",
      options: [
        "先 dump 栈与 dropbox，再杀自己",
        "先杀进程，再写 traces",
        "先重启 zygote，再写日志",
        "先通知应用，再等待其退出",
      ],
      answer: 0,
      explanation:
        "先把现场写到 /data/anr 与 dropbox，再打印 WATCHDOG KILLING 并杀自己；重启是 init 之后的动作。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "下列哪一类线程不在 Watchdog 的判据内？",
      options: [
        "AMS 主线程的 Handler",
        "PMS 主线程的 Handler",
        "普通 binder 线程池里的阻塞",
        "WMS 主线程的 Handler",
      ],
      answer: 2,
      explanation:
        "Watchdog 只检查注册过的 monitor，普通 binder 线程、子线程与 native 线程都不在列表里。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "读 watchdog traces 时，第一步应该？",
      options: [
        "从第一个线程开始顺序读完",
        "统计出现次数最多的方法名",
        "先看哪个进程占用 CPU 最高",
        "找到日志点名的阻塞线程，看它栈顶在等什么",
      ],
      answer: 3,
      explanation:
        "日志已经点名了被阻塞的 handler，先看它的等待对象，再顺调用链找持有者或对端，效率最高。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "traces 显示 system_server 主线程停在一次同步 binder 调用上，而目标应用的主线程也在等一把锁。最准确的判断是？",
      options: [
        "根因在应用侧，system_server 只是等待链的一环",
        "Watchdog 误判，主线程其实没有卡",
        "需要调大 watchdog 超时",
        "应该把该 binder 调用改成 oneway 来掩盖",
      ],
      answer: 0,
      explanation:
        "system_server 在等对端回包，对端卡在锁上，真正需要修的是应用侧的锁持有；改 oneway 只会改变症状。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "设备每隔约三分钟重启一次，crash buffer 里有 WATCHDOG KILLING。最该做的第一件事是？",
      options: [
        "把 watchdog 超时调到十分钟",
        "抓取并分析最新 traces，定位阻塞线程与等待对象",
        "关闭 watchdog 以恢复可用性",
        "直接更换 system_server 的系统镜像",
      ],
      answer: 1,
      explanation:
        "固定周期说明卡死是确定性的，先读现场找阻塞点；调大或关闭超时只会让不可用时间变长。",
    },
  ],
  "boot-process-freezer": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "向 cgroup.freeze 写入 1 的效果是？",
      options: [
        "向组内所有进程发送 SIGSTOP",
        "立刻回收组内进程的内存",
        "停止调度该 cgroup 内的任务，内存与状态保留",
        "把进程优先级降到最低",
      ],
      answer: 2,
      explanation:
        "freezer 是调度层挂起，不发送信号，也不回收内存；恢复时写 0，进程从原指令继续。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "冻结与 LMK 的关系是？",
      options: [
        "冻结后就不会被 LMK 选中",
        "LMK 只回收冻结进程",
        "两者互不影响",
        "冻结只停止调度，内存压力下仍会被 LMK 回收",
      ],
      answer: 3,
      explanation:
        "冻结省的是 CPU 与调度，不释放物理页；LMK 仍按 adj 选择牺牲者，冻结进程同样在候选里。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "下列哪类进程通常不会进入冻结候选？",
      options: [
        "刚退到后台且无组件的 cached 进程",
        "持有 audio focus 正在播放的进程",
        "没有唤醒锁的缓存进程",
        "长时间未被访问的空进程",
      ],
      answer: 1,
      explanation:
        "持有 audio focus 或正在播放媒体的进程会被豁免，冻结会让用户可感知的播放中断。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "对已冻结进程发起同步 binder 调用，正常情况下会？",
      options: [
        "先解冻目标再完成调用，首次响应变慢",
        "立即返回空结果",
        "调用被丢弃",
        "目标进程被重启",
      ],
      answer: 0,
      explanation:
        "同步调用需要目标线程处理，必须先解冻；解冻、调度与缺页会让首次响应多出几十毫秒。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "冻结带来的主要成本是？",
      options: [
        "物理内存占用翻倍",
        "binder 驱动需要重启",
        "解冻时的调度与缺页开销，抬高首次响应延迟",
        "进程需要重新执行 dex2oat",
      ],
      answer: 2,
      explanation:
        "冻结期间内存仍在，解冻要恢复调度并可能触发缺页，成本体现在首次访问的延迟而不是内存。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "从相机返回相册时首次加载明显变慢，相册进程此前长时间在后台。最可能的原因是？",
      options: [
        "相册的 dex2oat 被取消",
        "相机占用了相册的 binder 句柄",
        "LMK 把相册的缓存删除了",
        "相册进程被冻结，首次访问触发解冻与缺页",
      ],
      answer: 3,
      explanation:
        "后台稳定的相册进程是典型的缓存候选，会被冻结；返回时先解冻再加载，表现为首次响应变慢。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "要验证新冻结策略是否真的有效，最合理的指标组合是？",
      options: [
        "只统计被冻结的进程数量",
        "cached 进程数与总 RSS、冷启动 90 分位、解冻次数与耗时、待机电流",
        "只看平均帧率",
        "只看 dumpsys 里的策略参数",
      ],
      answer: 1,
      explanation:
        "冻结的收益在 CPU 与调度，成本在首次响应；必须同时看内存、延迟、解冻行为与功耗，才能判断利弊。",
    },
  ],
  "boot-zygote-socket": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "zygote 的监听 socket 由谁创建？",
      options: ["init 创建并由 zygote 继承", "zygote 自己 bind", "system_server 创建", "kernel 在启动时创建"],
      answer: 0,
      explanation:
        "init 按 rc 声明建好 socket 并长期持有，zygote 继承 fd 后 accept；重启后仍是同一个监听 socket。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "fork 请求中的 fd 是如何传给 zygote 的？",
      options: [
        "序列化进参数数组",
        "写到共享内存",
        "通过 SCM_RIGHTS 附带在发送调用上",
        "由 init 转交",
      ],
      answer: 2,
      explanation:
        "fd 不能序列化，必须通过辅助数据传递；zygote 用 recvmsg 取出，再交给子进程使用。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "父进程迟迟读不到 pipe 回执，最直接的含义是？",
      options: [
        "属性服务未启动",
        "子进程没有完成 specialize，或回执通道被破坏",
        "binder 驱动版本不匹配",
        "SELinux 处于宽容模式",
      ],
      answer: 1,
      explanation:
        "回执是子进程 specialize 成功的信号；读不到说明它没走完，或 fd 所有权有问题导致管道提前关闭。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "zygote 处理 fork 请求的并发模型是？",
      options: [
        "每个请求一个线程",
        "由 binder 线程池调度",
        "由 kernel 并行 fork",
        "单线程串行，一个请求处理完再处理下一个",
      ],
      answer: 3,
      explanation:
        "zygote 必须保持单线程以避免 fork 复制到别的线程持有的锁，所以请求在事件循环里串行处理。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "出现 Timed out waiting for zygote 时，最先应该确认什么？",
      options: [
        "zygote 是否在 restarting，以及是否卡在 specialize",
        "设备的屏幕刷新率",
        "应用的 targetSdk",
        "服务的 dumpPriority",
      ],
      answer: 0,
      explanation:
        "先排除 zygote 崩溃循环与 specialize 卡死，再看回执管道与 SELinux；这两类覆盖了大多数超时。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "一批应用在开机后同时启动失败，zygote 进程活着但 CPU 长期打满。最合理的判断是？",
      options: [
        "每个应用各自发生了 ANR",
        "某个请求的 specialize 很慢，队列头阻塞拖垮了后续所有 fork",
        "binder 驱动拒绝服务",
        "servicemanager 挂掉导致查找失败",
      ],
      answer: 1,
      explanation:
        "zygote 单线程处理请求，一个慢 specialize 会让队列整体变慢，表现为批量启动超时。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "修改预加载列表后冷启动变慢，要验证是不是 zygote 侧的原因，最该对比什么？",
      options: [
        "应用的布局层级数量",
        "开机动画的帧率",
        "fork 到 attachApplication 的耗时分布，以及 zygote 的 CPU 与 native 栈",
        "service list 的长度",
      ],
      answer: 2,
      explanation:
        "预加载影响的是 fork 与 specialize 的耗时，只有对比这段分布并看 zygote 的栈与 CPU，才能确认因果。",
    },
  ],
};

export const FRAMEWORK_PLUS2_BOOT_A_CAPSTONES = {
  "boot-property-service": {
    title: "场景：OTA 之后开机慢了四十秒",
    scenario:
      "一次 OTA 后，中低端机型开机时间从 28 秒涨到 70 秒，且集中在开机尾段。日志显示新增了若干 on property trigger，其中一个在 sys.boot_completed 置 1 后同步启动一个重量级 native 服务，另一个在 persist 属性变化时执行脚本。同时灰度反馈部分用户的个性化配置在重启后丢失，抓到的属性值比预期短了一截。团队已经尝试把服务改成 oneshot，开机时间略降但仍然超标。",
    questions: [
      {
        q: "要把「开机变慢」收敛到具体环节，最有效的证据组合是？",
        options: [
          "应用冷启动耗时排行",
          "boot_progress 时间轴、init 日志中 trigger 的命中顺序、以及该服务的启动耗时",
          "内核编译配置与 CPU 频率",
          "属性区的内存占用总量",
        ],
        answer: 1,
        explanation:
          "开机尾段的延迟要看各阶段完成点与 init 串行执行了哪些命令，才能判断是 trigger 排队还是服务自身慢。",
      },
      {
        q: "在不删功能的前提下，最合理的改造方向是？",
        options: [
          "把属性值上限调大以容纳更多配置",
          "给 init 增加线程池并行执行 trigger",
          "把重量级启动移出 trigger，改为事件驱动或延后到 boot 完成后按需启动",
          "把所有 trigger 改成同一个属性",
        ],
        answer: 2,
        explanation:
          "init 的串行模型不应被绕过，正确做法是减少开机窗口内的同步重活，把非关键启动移出关键路径。",
      },
      {
        q: "验证这次修复，最可靠的指标组合是？",
        options: [
          "单次开机时间与主观感受",
          "属性写入次数越少越好",
          "只看 persist 文件是否生成",
          "多轮重启的开机时间 90 分位、trigger 命中顺序、以及配置读取的完整性",
        ],
        answer: 3,
        explanation:
          "开机时间波动大，必须看分布；同时要验证配置没有因截断或时序变化而丢失，避免修好速度坏了功能。",
      },
    ],
  },
  "boot-servicemanager": {
    title: "场景：新服务在用户机上查不到",
    scenario:
      "团队新增了一个系统服务，开发机上一切正常，用户机灰度时上层模块频繁报空指针。日志显示 getService 返回 null，但 service list 里能看到该名字；同一版本在 userdebug 设备上无法复现。该服务由 system_server 注册，允许 isolated 进程访问，上层有一个 isolated 进程也会查询它。另有反馈称，某次系统服务重启后，已经运行数小时的应用开始出现语义错乱的调用。",
    questions: [
      {
        q: "开发机能复现、用户机不能，最应该先核对什么？",
        options: [
          "构建类型差异导致的覆盖注册，以及 find 规则是否覆盖所有调用方域",
          "设备的 CPU 架构",
          "应用是否开启硬件加速",
          "属性区大小是否一致",
        ],
        answer: 0,
        explanation:
          "userdebug 允许覆盖注册，容易掩盖重名；find 规则按域授权，用户机上的调用方域可能不在允许列表里。",
      },
      {
        q: "isolated 进程查不到服务，最可能漏掉了哪一环？",
        options: [
          "服务名超过 128 字节",
          "注册时 allowIsolated 为 false",
          "没有调用 linkToDeath",
          "dumpsys 优先级太低",
        ],
        answer: 1,
        explanation:
          "isolated 进程默认不在可见范围内，注册时必须显式允许，否则查找直接返回 null。",
      },
      {
        q: "针对「运行数小时后语义错乱」，最合理的验证与修复是？",
        options: [
          "把服务改成 lazy 以降低内存",
          "增加 getService 的调用次数",
          "把接口改成 oneway",
          "复现服务重启，检查旧代理是否仍被缓存，并补上死亡监听与重新查找",
        ],
        answer: 3,
        explanation:
          "旧代理在服务重启或 handle 复用后会指向错误对象；只有死亡监听加重新查找能保证语义正确。",
      },
    ],
  },
  "boot-systemserver-services": {
    title: "场景：灰度后设置页偶发空指针",
    scenario:
      "团队在 system_server 里新增了一个策略服务，开发机与实验室设备一切正常。灰度到用户机后，设置应用在冷启动的前几秒偶发空指针，日志显示 getSystemService 返回 null，而 service list 里能看到该服务名。该服务在 onStart 里注册 binder，但依赖初始化放在较晚的 boot phase；设置应用则在 Application 创建时就查询并缓存了结果。另有少量设备出现同一服务名的两套行为，重启后消失。",
    questions: [
      {
        q: "设置应用拿到 null 的最可能原因，应该优先验证哪一条？",
        options: [
          "服务的 dumpPriority 太低",
          "binder 驱动版本不兼容",
          "服务注册时机晚于应用查询，且应用侧缓存了失败结果",
          "LocalServices 表被清空",
        ],
        answer: 2,
        explanation:
          "名字在表里说明注册已经发生，但应用查询可能更早；getSystemService 的缓存不会自动重试，于是 null 被长期保留。",
      },
      {
        q: "在不改变服务依赖关系的前提下，最合理的改造是？",
        options: [
          "注册提前到 onStart，依赖初始化仍在 boot phase，应用改为 boot 完成后再查询",
          "把依赖初始化也搬到构造器",
          "让设置应用在死循环里重试",
          "把服务改成 lazy service 并减少 dump",
        ],
        answer: 0,
        explanation:
          "把「名字可见」与「依赖就绪」分开，同时让调用方在正确时机查询，既不牺牲启动顺序也不引入空指针。",
      },
      {
        q: "验证修复是否彻底，最有说服力的做法是？",
        options: [
          "只在开发机上手动点开设置页",
          "多轮冷启动统计查询失败率，并确认服务在 boot 完成时内部状态已就绪",
          "统计 service list 的输出行数",
          "确认 onStart 被调用过一次",
        ],
        answer: 1,
        explanation:
          "问题出在时序窗口，必须用多轮冷启动覆盖不同调度；同时验证服务内部状态，避免名字在而依赖未就绪。",
      },
    ],
  },
  "boot-watchdog-timeout": {
    title: "场景：每三分钟一次的开机循环",
    scenario:
      "一批设备在升级后出现周期性重启，间隔大约三分钟。crash buffer 里每次都有 WATCHDOG KILLING SYSTEM PROCESS，点名 AMS 主线程；/data/anr 里的 traces 显示主线程停在一次同步 binder 调用上，目标是一个厂商应用进程，而该应用的主线程停在一把文件锁上。团队尝试把 watchdog 超时调大，重启间隔变长但问题依旧；关闭 watchdog 后设备不重启了，但开机后长时间无响应。",
    questions: [
      {
        q: "要把根因收敛到具体一段代码，最有效的证据组合是？",
        options: [
          "重启间隔的精确秒数",
          "设备的电池温度曲线",
          "service list 中的服务数量",
          "traces 中阻塞线程的栈、目标应用主线程的锁持有者、以及两者开始等待的时间差",
        ],
        answer: 3,
        explanation:
          "这是一条跨进程等待链，必须同时看两端栈与时间关系，才能判断谁先卡住、谁只是等待。",
      },
      {
        q: "「调大超时」与「关闭 watchdog」这两个方案的问题分别是？",
        options: [
          "前者会让 CPU 占用翻倍，后者会丢失日志",
          "两者都会导致 SELinux 拒绝",
          "都只改变症状：前者延长不可用时间，后者让卡死无法恢复",
          "两者都会让 zygote 无法启动",
        ],
        answer: 2,
        explanation:
          "watchdog 的作用是把不可恢复的卡死转成可控重启；调大或关闭都不解决阻塞，只会改变故障形态。",
      },
      {
        q: "验证修复时，最该持续观察的指标是？",
        options: [
          "连续多轮开机的 watchdog 次数、主线程最长阻塞时长与目标应用的锁等待",
          "开机动画的帧率",
          "属性写入次数",
          "应用安装数量",
        ],
        answer: 0,
        explanation:
          "修复针对的是阻塞链，只有持续观察重启次数与阻塞时长才能确认根因消失，而不是被超时参数掩盖。",
      },
    ],
  },
  "boot-process-freezer": {
    title: "场景：相机返回相册的第一帧特别慢",
    scenario:
      "相册应用在相机拍完照返回时，首次显示缩略图列表要等一秒以上，第二次进入则很快。日志显示相册进程在后台停留数分钟后被标记为 cached，期间没有前台服务与唤醒锁；系统开启了基于 cgroup v2 的冻结。团队尝试把相册的 adj 调高，首次进入变快，但后台内存与耗电明显上升。另有用户反馈，从通知点进相册偶尔会卡住十几秒。",
    questions: [
      {
        q: "要确认「慢在解冻」而不是「慢在加载」，最直接的证据是？",
        options: [
          "相册的 APK 大小",
          "调用时间点与相册进程 cgroup.freeze 状态、解冻耗时的对齐",
          "相册的布局层级数量",
          "设备的屏幕分辨率",
        ],
        answer: 1,
        explanation:
          "先证明进程在访问时处于冻结状态，并测出解冻耗时，才能把首次延迟归因到 freezer，而不是图片解码。",
      },
      {
        q: "在不显著增加后台耗电的前提下，最合理的优化方向是？",
        options: [
          "永久把相册的 adj 调到前台级别",
          "关闭整机 freezer",
          "把相册改成前台服务常驻",
          "在相机返回前预解冻相册，或让相册在可见前保留一个短豁免窗口",
        ],
        answer: 3,
        explanation:
          "定向预解冻或短豁免能覆盖用户路径，避免全局保活带来的耗电；关闭 freezer 则放弃全部收益。",
      },
      {
        q: "验证优化是否有效且没有副作用，最该看什么？",
        options: [
          "相册的冷启动次数",
          "冻结进程的总数是否下降",
          "首次显示时长的 90 分位、解冻次数、后台待机电流与 cached 进程内存",
          "系统动画是否流畅",
        ],
        answer: 2,
        explanation:
          "优化目标是用户路径延迟，同时必须确认没有用全局保活换取速度，因此要一起看功耗与内存。",
      },
    ],
  },
  "boot-zygote-socket": {
    title: "场景：开机后第一波应用批量启动超时",
    scenario:
      "设备开机后，桌面与预装应用在同一时间被拉起，logcat 出现多条 Timed out waiting for zygote，部分应用直接闪退。zygote 进程没有重启，init.svc.zygote 一直是 running，但它的 CPU 占用在开机后一分钟内接近满载。团队最近调整过预加载类列表，并新增了一个在 specialize 阶段初始化的 native 库。单机手动逐个启动应用时一切正常。",
    questions: [
      {
        q: "要把问题定位到 zygote 队列而不是单个应用，最有效的证据是？",
        options: [
          "fork 到 attachApplication 的耗时分布整体抬升，且 zygote CPU 长期满载",
          "每个闪退应用自己的崩溃栈",
          "桌面图标的加载顺序",
          "设备的可用内存总量",
        ],
        answer: 0,
        explanation:
          "单应用问题只会影响自己的启动；整体耗时抬升加上 zygote 满载，指向串行队列的头阻塞。",
      },
      {
        q: "针对新增的 native 库初始化，最合理的处理方式是？",
        options: [
          "把 zygote 改成多线程处理请求",
          "加大 system_server 的 startProcess 超时",
          "把初始化移出 specialize 关键路径，改为首次使用时加载或延后到应用侧",
          "关闭预加载以抵消影响",
        ],
        answer: 2,
        explanation:
          "zygote 的单线程模型不能改，正确方向是缩短关键路径上的工作；调大超时只会掩盖问题。",
      },
      {
        q: "验证修复时，最该持续观察的组合是？",
        options: [
          "单次手动启动的耗时",
          "开机后批量启动的成功率、fork 耗时的 90 分位、zygote 的 CPU 与超时日志数量",
          "预加载类的总数",
          "service list 的长度",
        ],
        answer: 1,
        explanation:
          "问题只在并发拉起时暴露，必须用批量场景与分布指标验证，单次手动启动无法复现队列压力。",
      },
    ],
  },
};
