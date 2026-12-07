// Native Atlas · Android Framework 进阶主题（PMS 与安装 · A 部分）
// 与 framework.js 共用同一套 schema：sections 只用 p / h / code / callout / table / list。
// 每个主题 12 个内容块、4 个 h 章节，检查项按章节下标挂载，保证每章至少一项。

export const FRAMEWORK_PLUS2_PMS_A_TOPICS = [
  {
    id: "pms-settings-xml",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 9,
    title: "packages.xml 与 Settings：包状态的持久化账本",
    subtitle: "重启后权限、uid 与组件状态还能还原，靠的不是 APK，而是 /data/system 下这几份账本。",
    minutes: 45,
    difficulty: 3,
    tags: ["PackageManagerService", "packages.xml", "Settings", "packages.list", "状态持久化"],
    keyPoints: [
      "packages.xml 记录包元数据、签名、uid、共享 uid、安装来源与授予的权限 flags，用户维度状态另有文件。",
      "Settings 在 mPackages 锁下改内存，落盘由专用 HandlerThread 串行执行，先写备份再 rename 原子替换。",
      "packages.list 是 uid 到包名的原生映射，installd、ActivityManager 与 native 代码直接读它，必须与 XML 同步。",
      "删掉 packages.xml 不是重置包管理器：运行时权限、组件禁用、stopped 与 uid 归属都会丢，重建还可能重排 uid。",
      "取证看 dumpsys package 的分用户输出、账本文件时间戳与 system_server 日志，先备份再谈恢复。",
    ],
    sections: [
      {
        type: "p",
        text: "安装一个应用，系统真正记住的不只是那个 APK：包名、签名摘要、分配的 uid、共享 uid 归属、授予过的权限、组件是否被禁用、用户是否点过强行停止，都要在重启后还原。这些状态大多落在 /data/system 下的几份 XML 与文本文件里，由 PackageManagerService 内部的 Settings 统一读写。它既是内存索引的落盘副本，也是跨进程、跨重启、跨用户的唯一事实来源。很多「重启后权限没了」「应用明明装了却显示未安装」「清了下文件开机变慢」的现场，根因都在账本的写入时机或完整性上。理解账本结构，才能判断哪些操作是原子的、哪些会丢、哪些看似修复实则在扩大破坏面。它还与 installd、ActivityManager 和 native 侧的 uid 映射共享同一份事实，任何一处不同步都会表现成权限或数据归属异常。账本一旦与 APK 实际内容脱节，最稳妥的恢复永远是重新安装并重新授权，而不是手工编辑 XML。账本的设计目标不是可读性，而是让一次安装的结果在下次开机时能被无歧义地复原；字段之间的约束比字段本身更重要，约束被破坏时，单看某一行往往看不出问题。",
      },
      {
        type: "h",
        text: "账本里记了什么",
      },
      {
        type: "p",
        text: "packages.xml 的根是 packages 节点，每个 package 子节点带 name、codePath、nativeLibraryPath、version、sharedUserId、installer 等属性；其下记录签名证书、授予的权限与 flags、签名密钥轮换的 keyset，以及这个包来自哪个分区。共享 uid 单独成 shared-user 节点，记录 userId 与成员列表。用户维度的内容不在这里：stopped、组件启用与禁用、隐藏状态写在 users 目录下的 package-restrictions.xml，运行时权限在 Android 11 之后写到 runtime-permissions.xml。另有一份 packages.list 是纯文本的 uid 到包名映射，installd、ActivityManager 与 native 代码直接读它，格式包含包名、uid、调试标志、数据目录与 ABI。这几份文件各有读者，任何一个落后于内存状态，都会出现 Java 层认为已授权、native 层仍按旧 uid 处理的分裂。签名相关的 keyset 与 proper-signing-keyset 记录密钥轮换的信任链，安装来源则决定后续能否被同源包覆盖，这两项一旦写错，升级与权限继承都会跟着错。",
      },
      {
        type: "h",
        text: "写入时机与原子性",
      },
      {
        type: "p",
        text: "Settings 的修改都在 mPackages 锁下改内存，再把 dirty 标记交给专用 HandlerThread 串行落盘，避免安装高峰期每个包都同步写盘。真正写的时候先序列化到临时或备份文件，fsync 后再 rename 覆盖正式文件；rename 在同一文件系统内是原子的，所以断电最多丢最后一次未刷的修改，不会留下半个 XML。开机完成、安装返回结果、用户切换这类必须持久的节点走同步写入，普通权限变更可以合并延迟。写完 packages.xml 还要写 packages.list，二者不在同一个事务里，极端情况下会出现 XML 已更新而 list 仍旧的窗口，重启时以 XML 为准重新生成 list。这也是为什么「装完立刻拔电」有时表现为应用存在但 native 侧不认。锁的粒度也决定了并发行为：解析可以并行，提交必须串行，安装高峰期写队列会变长，但不会写出互相覆盖的字节。写队列一旦积压，最近的权限变更可能在落盘前遇到重启，表现成用户刚点过的授权又退回未授权。",
      },
      {
        type: "code",
        title: "查看账本文件、包状态与写入日志",
        language: "bash",
        code: "# 账本文件与最近写入时间（需要 root 或 userdebug）\nadb shell ls -l /data/system/packages.xml /data/system/packages.list\nadb shell ls -l /data/system/users/0/package-restrictions.xml\nadb shell ls -l /data/system/users/0/runtime-permissions.xml\n\n# 某个包在账本里的关键字段\nadb shell dumpsys package com.demo.app | grep -E 'versionCode|userId|codePath|installerPackageName'\n\n# 写入与解析失败的记录\nadb logcat -d -b system | grep -iE 'PackageManager|Settings' | tail -40",
      },
      {
        type: "h",
        text: "损坏、回滚与重建",
      },
      {
        type: "p",
        text: "开机读取时如果 packages.xml 解析失败，PMS 会保留现场并以 packages-backup.xml 恢复；备份也不可用时只能退回全量扫描重建。重建听起来干净，实际上只恢复 APK 能推导出的信息：签名、组件、targetSdk 都能重算，但运行时权限授予、组件禁用、stopped、安装来源与部分 uid 归属都回不来。更麻烦的是 uid 可能重新分配，而 /data/data 下目录的属主仍是旧 uid，installd 校验失败后应用会表现为无法读写自己的数据。因此删 packages.xml 不是重置包管理器，而是一次不可逆的状态丢失。真遇到损坏，正确顺序是停机、备份整个 /data/system、再尝试用备份文件恢复，最后才考虑重建。备份文件本身也可能与正式文件同样损坏，因为两者只差一个写入版本；恢复前先比对结构、大小与关键节点，确认拿到的是完整副本。",
      },
      {
        type: "table",
        headers: ["文件", "主要内容", "丢失后的表现"],
        rows: [
          ["packages.xml", "包元数据、签名、权限与 uid", "授权与来源丢失，重建可能重排 uid"],
          ["packages.list", "uid 与包名的原生映射", "installd 与 native 认不出应用，数据目录归属异常"],
          ["package-restrictions.xml", "每用户 stopped、组件启用状态", "被禁组件复活，或应用显示未安装"],
          ["runtime-permissions.xml", "运行时权限授予与 flags", "用户授权全部清零，体验回退"],
          ["appops.xml", "op 模式与特殊访问", "隐私开关与特殊权限回到默认"],
        ],
      },
      {
        type: "h",
        text: "多用户与取证",
      },
      {
        type: "p",
        text: "多用户设备上，同一包在每个用户下有独立状态：是否安装、是否 stopped、组件启用集合、权限授予都不同，dumpsys package 会按 User 分段打印。取证时先确认看的是哪个用户，再用 pm list packages --user 10 验证可见性，避免把「工作资料里没装」误判成系统故障。比对文件时间戳能区分写入中断与逻辑错误：packages.xml 的 mtime 落后于最后一次安装，说明落盘没走完；mtime 很新但状态仍旧，说明写的是另一份文件或读路径没刷新。最后看 system_server 日志，Settings 在解析或写入失败时会留下明确记录，比在应用层猜要快得多。如果只有个别用户异常，优先查该用户目录下的 restrictions 与 runtime 文件，而不是动主账本，避免把局部问题扩散成全局状态丢失。把关键字段与时间戳一起记录下来，复盘时才能还原当时的顺序。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要把手删账本当重置",
        text: "删除 packages.xml、packages.list 或整个 /data/system，会让设备看起来像恢复出厂，代价是全部运行时授权、组件状态与 uid 归属一起消失，且可能留下属主错误的数据目录。任何以删账本为第一步的排障，都应该先停下，改为备份、比对与恢复。",
      },
    ],
    interview: [
      {
        q: "packages.xml 与 packages.list 各自负责什么？",
        level: "高频",
        a: "packages.xml 是包管理器的主账本，记录包元数据、签名、uid、共享 uid、安装来源与权限 flags；packages.list 是给 native 与 installd 用的纯文本映射，每行把包名对到一个 uid 和数据目录。Java 侧改完 XML 后会重新生成 list，两者不一致时 native 会按旧 uid 处理，表现为数据目录归属或权限异常。",
      },
      {
        q: "为什么写 packages.xml 要先写备份再 rename？",
        level: "高频",
        a: "rename 在同一文件系统内是原子操作，先写临时或备份文件并 fsync，再整体替换，能保证断电时要么是旧文件、要么是新文件，不会出现被截断的 XML。若直接覆盖正式文件，写到一半掉电就会留下无法解析的半份内容，开机只能走恢复或全量重建。",
      },
      {
        q: "删掉 packages.xml 重启，设备会变成什么样？",
        level: "进阶",
        a: "包会被重新扫描，签名与组件能恢复，但运行时权限、组件禁用、stopped、安装来源都会丢失，uid 还可能重排。重排后 /data/data 目录的属主与新的 uid 不匹配，installd 校验失败，应用会读不到自己的数据。这不是安全的「重置」，而是不可逆的状态破坏。",
      },
      {
        q: "运行时权限为什么不放在 packages.xml 里？",
        level: "进阶",
        a: "运行时权限是按用户维度的，且变更是高频、可延迟合并的；把它放进主账本会让每次授权都触发整份 XML 重写，并且多用户切换时难以隔离。Android 11 起单独放在 users 目录的 runtime-permissions.xml，按用户读写，主账本只保留安装期就能确定的权限与 flags。",
      },
      {
        q: "安装成功后立刻断电，重启可能看到什么？",
        level: "系统",
        a: "如果 packages.xml 已原子替换而 packages.list 还没重写，重启时 PMS 会以 XML 为准重建 list，通常能自愈；如果 XML 也停在备份阶段，则表现为应用不存在或版本回退。极端情况下 Java 侧能看到包，但 native 与 installd 仍按旧映射工作，出现数据目录无法访问。",
      },
      {
        q: "多用户下「某用户看不到应用」，排查顺序是什么？",
        level: "系统",
        a: "先用 pm list packages --user 该用户确认包是否被标记安装，再看该用户目录下的 package-restrictions.xml，随后检查 dumpsys package 中该 User 分段的 installed 与 stopped，最后才看 APK 是否在共享分区。不要先清数据或重装，那会丢掉其他用户的状态并掩盖真正原因。",
      },
    ],
    quiz: [
      {
        q: "下列哪项不在 packages.xml 中持久化？",
        options: [
          "包的 codePath 与版本号",
          "签名证书与签名密钥集",
          "某个用户的运行时权限授予",
          "共享 uid 的成员关系",
        ],
        answer: 2,
        explanation:
          "运行时权限按用户存放在 runtime-permissions.xml，主账本记录的是安装期可确定的信息、签名、uid 与权限 flags。",
      },
      {
        q: "Settings 采用「先备份文件、再 rename」的主要目的是？",
        options: [
          "减少 XML 体积",
          "保证断电时不会留下半份无法解析的文件",
          "绕过 SELinux 对 /data 的限制",
          "让多用户共享同一份状态",
        ],
        answer: 1,
        explanation:
          "rename 在同一文件系统内是原子的，配合 fsync 能保证旧文件或新文件二者之一完整存在，避免截断损坏。",
      },
      {
        q: "删除 packages.xml 后重启，最不可能出现的是？",
        options: [
          "用户此前授予的运行时权限丢失",
          "组件禁用状态与 stopped 标记丢失",
          "系统自动把旧授权完整恢复给用户",
          "uid 重排导致数据目录属主异常",
        ],
        answer: 2,
        explanation:
          "重建只能从 APK 推导信息，用户授权属于运行时状态，无法自动恢复；uid 重排与数据目录属主错误是常见后果。",
      },
    ],
  },
  {
    id: "pms-package-freezer",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 10,
    title: "Package Freezer：把缓存进程真正按停",
    subtitle: "cgroup freezer 让进程既不运行也不被杀，代价是 binder、广播与心跳全部进入暂停态。",
    minutes: 47,
    difficulty: 3,
    tags: ["PackageFreezer", "cgroup v2", "CachedAppOptimizer", "冻结", "后台限制"],
    keyPoints: [
      "冻结把整个线程组放进 cgroup freezer，进程不执行也不释放内存，解冻后从原指令继续。",
      "缓存进程的冻结由 CachedAppOptimizer 按 adj 与 debounce 策略执行，开关是 global 设置 cached_apps_freezer。",
      "freezePackage 按包冻结其全部进程，PMS 只记录冻结集合，实际动作经 AMS 与进程管理完成。",
      "同步 binder 调用打到冻结进程会阻塞或快速失败，广播、Job、Alarm 与 provider 查询都被推迟。",
      "典型症状是进程存活但不响应、心跳断、推送延迟；取证看 frozen 状态、cgroup.freeze 与策略设置。",
    ],
    sections: [
      {
        type: "p",
        text: "应用在后台被系统冻住时，进程还在，内存还占着，CPU 却一条指令都不执行；再切回前台，它从被中断的那条指令继续跑。这不是杀进程，也不是挂起线程，而是 cgroup v2 freezer 对整个线程组的暂停。Android 从 11 开始把缓存进程冻结作为省电手段，并给 binder 加了可冻结路径，让系统在冻结期间仍能安全地拒绝或排队跨进程调用。冻结的收益是省 CPU 与电量，代价是应用的一切定时、心跳与推送都进入暂停态。线上常见的「应用还活着但不响应」「服务端显示离线」「闹钟晚了十分钟」，很多都能追到冻结与解冻的时机上。理解冻结的边界，才能判断一个后台任务该用 Job、前台服务还是根本不该常驻。判断是否该冻结，关键看进程有没有活跃交互与可见性，而不是看它是不是自己希望常驻。冻结也不是永久的：进程重新获得可见性或被显式解冻后，会在毫秒级恢复，用户通常感知不到中断，但正在等待结果的调用方可能已经超时。",
      },
      {
        type: "h",
        text: "冻结不是杀进程",
      },
      {
        type: "p",
        text: "杀进程会释放内存与 fd，重启要重新走 Application 创建、类加载与网络握手；冻结保留全部状态，只把任务挂起，解冻几乎没有成本，这就是它适合缓存进程的原因。冻结的粒度是进程，不是包：一个包可能有多个进程，PMS 的 freezePackage 会把它们全部冻结，并在内部记账，避免重复冻结或漏解冻。冻结中的进程不响应任何调度，包括 binder 线程、广播、ContentProvider 查询与 Alarm 回调。系统必须保证自己不向冻结进程发起同步调用，否则调用方会卡住；应用侧如果直接 binder 到被冻结的第三方应用，也可能把主线程拖到 ANR。因此冻结不是单纯的省电开关，而是一份系统与应用之间的隐含契约：没有活跃交互，才允许暂停。PMS 的冻结集合按包名维护，冻结与解冻必须成对，否则会留下永远醒不来的进程，这类泄漏往往要到长跑测试或第二天才暴露。",
      },
      {
        type: "h",
        text: "cgroup v2 与冻结路径",
      },
      {
        type: "p",
        text: "实现上，每个应用进程被放进 /sys/fs/cgroup 下按 uid 与 pid 命名的层级，向 cgroup.freeze 写 1 即冻结，写 0 即解冻。内核会把该 cgroup 内所有任务转入可中断睡眠，调度器不再选中它们，CPU 占用归零，RSS 不变。写 1 不是瞬间生效：处于不可中断 IO 的线程要等系统调用返回，冻结完成有延迟，所以观察时要等一小段时间再看状态。binder 驱动另有一条可冻结路径，冻结时把节点标记为 frozen，新的同步事务会被排队或快速失败，而不是无限阻塞发送方；没走这条路径的调用仍然可能卡住。解冻同样有 debounce，系统不希望进程在前后台边界反复抖动，短时间内多次切换会被合并。不同内核版本的 cgroup 布局可能不同，路径不能硬编码，排查时以进程实际所属的 cgroup 文件为准。",
      },
      {
        type: "code",
        title: "冻结、解冻与查看 cgroup 状态",
        language: "bash",
        code: "# 显式冻结与解冻一个包（需要 shell 权限）\nadb shell am freeze com.demo.app\nadb shell am unfreeze com.demo.app\n\n# 缓存进程冻结策略与当前状态\nadb shell settings get global cached_apps_freezer\nadb shell dumpsys activity settings | grep -i freezer\nadb shell dumpsys activity processes | grep -i -A2 com.demo.app\n\n# 直接看 cgroup 开关，需要 root\nadb shell cat /sys/fs/cgroup/uid_10123/pid_4321/cgroup.freeze",
      },
      {
        type: "h",
        text: "谁在冻结：策略与显式调用",
      },
      {
        type: "p",
        text: "最常见的冻结来自 CachedAppOptimizer：它跟踪进程的 adj，进程进入缓存状态并稳定一段时间后冻结，重新变成可见或前台时解冻。策略由 global 设置 cached_apps_freezer 控制，取值 enabled、disabled 或 default，default 让厂商配置决定；部分设备还要求内核开启 freezer 支持，否则能力直接不可用。第二类来源是显式的 freezePackage，shell 的 am freeze、测试框架与少数系统组件会用它做确定性的暂停，PMS 负责记录冻结集合并调用 AMS 完成实际动作。第三类是应用通过 WorkManager 或 JobScheduler 表达的「稍后再跑」，那是调度而不是冻结，不要把两者混为一谈。厂商还可能对特定包做白名单，避免冻结即时通讯或车机关键服务，这类差异只能通过现场 dump 确认。显式冻结通常带超时或配对的解冻调用，测试结束必须清理，否则后续用例会看到莫名其妙的超时与空结果。",
      },
      {
        type: "h",
        text: "副作用与排查",
      },
      {
        type: "p",
        text: "冻结期间，应用的 Handler 定时、协程调度、Alarm、Job 与网络心跳全部停摆；服务端看到的是连接还在但长时间没有数据，通常判定为离线。FCM 的高优先级消息会临时解冻进程投递，普通优先级则可能等到下次解冻才处理。ContentProvider 的跨进程查询如果打到冻结进程，调用方会等待，直到解冻、失败或超时，表现可能是另一个应用 ANR。解冻瞬间还可能有一次请求洪峰：积压的心跳、补拉与重连同时发起，把刚恢复的进程再次拖慢。排查时先确认进程是否处于 frozen 状态，再看 cgroup.freeze 的值，最后对照 cached_apps_freezer 与厂商白名单。若问题是「该跑的任务没跑」，优先检查是不是被冻结，而不是先怀疑 Doze 或省电模式。如果只有某几个厂商机型出现，优先对比内核配置与厂商白名单，而不是急着改应用的重连逻辑。还要注意，冻结不改变 oom_score_adj，内存压力大时冻结进程仍可能被杀，冻结与低内存回收是两条并行的路径。",
      },
      {
        type: "table",
        headers: ["进程状态", "CPU", "内存", "定时与推送", "恢复成本"],
        rows: [
          ["前台或可见", "正常调度", "常驻", "正常", "无"],
          ["缓存未冻结", "受限制", "常驻", "受限", "无"],
          ["冻结", "零", "常驻", "全部暂停", "极低"],
          ["已被杀", "零", "释放", "丢失", "冷启动"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "别把冻结当保活或省电开关",
        text: "用 am freeze 做「省电」或「防后台」会直接破坏推送、闹钟与同步，而且冻结不是稳定 API，随时可能因策略或权限变化失效。需要延后执行就用 WorkManager 或 JobScheduler 表达约束，需要常驻就申请前台服务并承担通知成本。冻结只应由系统按 adj 决定，应用侧要做的，是在任何时刻被暂停都能正确恢复。",
      },
    ],
    interview: [
      {
        q: "冻结与杀进程的本质区别是什么？",
        level: "高频",
        a: "冻结保留进程的内存、fd 与全部运行时状态，只是让线程组停止被调度，解冻后从原指令继续；杀进程会释放资源，重启要重新初始化。冻结的成本低，适合缓存进程；但它不释放内存，也不适用于需要立即回收资源的场景。",
      },
      {
        q: "为什么同步 binder 调用打到冻结进程会出问题？",
        level: "进阶",
        a: "冻结进程的 binder 线程同样不运行，未走可冻结路径的同步事务会让发送方一直等待，直到解冻或超时，主线程调用就会 ANR。Android 给 binder 增加了可冻结节点，冻结时新事务排队或快速失败，但系统仍要避免向冻结进程发起关键同步调用。",
      },
      {
        q: "cached_apps_freezer 取值为 default 时意味着什么？",
        level: "进阶",
        a: "default 表示由设备配置决定是否启用，而不是关闭。厂商可以根据硬件与产品定位选择开启或关闭，部分设备还依赖内核 freezer 支持。排查时不能只看这个设置，还要看实际进程状态与厂商白名单。",
      },
      {
        q: "应用被冻结时，推送与闹钟会怎样？",
        level: "高频",
        a: "普通优先级的推送与闹钟会被推迟到解冻后，高优先级 FCM 可能触发临时解冻投递。服务端看到连接还在但没有数据，容易判定离线。解冻后积压的任务同时执行，还可能形成一次请求洪峰。",
      },
      {
        q: "如何确认一个进程正在被冻结？",
        level: "系统",
        a: "先看 dumpsys activity processes 中该进程的状态与 frozen 标记，再读对应 cgroup 的 cgroup.freeze 是否为 1，最后对照 settings get global cached_apps_freezer 与厂商配置。只看进程存活或 CPU 为 0 不够，阻塞在 IO 的进程也会短暂不消耗 CPU。",
      },
      {
        q: "设计后台同步时，怎样降低冻结带来的影响？",
        level: "系统",
        a: "把周期性工作交给 WorkManager 或 JobScheduler，用约束表达网络与充电条件，让系统在合适窗口统一调度；需要实时性的场景申请前台服务并明确告知用户。应用每次恢复时重新建立连接并做幂等补拉，避免依赖长期心跳，也不要试图用常驻进程对抗冻结。",
      },
    ],
    quiz: [
      {
        q: "冻结一个应用进程后，下列哪项仍然成立？",
        options: [
          "进程的内存被释放",
          "进程的 fd 与运行时状态被保留",
          "进程会重新执行 Application 初始化",
          "进程的 uid 被回收",
        ],
        answer: 1,
        explanation:
          "冻结只是停止调度，内存、fd 与状态都保留，解冻后继续执行；释放内存与重新初始化是杀进程后的行为。",
      },
      {
        q: "向 cgroup.freeze 写入 1 后，进程没有立刻停止，最可能的原因是？",
        options: [
          "内核不支持 cgroup v2",
          "仍有线程处于不可中断 IO，冻结需要等待其返回",
          "SELinux 阻止了写操作",
          "应用持有前台服务",
        ],
        answer: 1,
        explanation:
          "冻结要等所有任务进入可中断状态，处于不可中断 IO 的线程会推迟冻结完成，因此需要等待后再观察。",
      },
      {
        q: "应用在夜间没有执行同步任务，进程仍存活，最合理的怀疑是？",
        options: [
          "应用被冻结，定时与 Job 被推迟",
          "设备的网络被永久关闭",
          "应用被卸载但残留进程",
          "WorkManager 的数据库损坏",
        ],
        answer: 0,
        explanation:
          "冻结会让定时、Job 与心跳全部暂停，进程却仍在，这与被杀的现场明显不同。应先确认 frozen 状态再排查调度配置。",
      },
    ],
  },
  {
    id: "pms-shared-uid",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 11,
    title: "sharedUserId：共享 uid 的便利与不可逆代价",
    subtitle: "同一个 uid 就是同一个内核身份：数据、权限与 binder 归因全部合并，拆分只能靠卸载。",
    minutes: 49,
    difficulty: 3,
    tags: ["sharedUserId", "uid 隔离", "签名校验", "binder 归因", "数据隔离"],
    keyPoints: [
      "sharedUserId 让多个包共享一个 Linux uid，权限检查、文件属主与 binder 身份都按 uid 合并。",
      "组内成员必须同签名；加入或移除 sharedUserId 会改变 uid，升级失败，只能卸载重装。",
      "数据目录仍按包名创建，但同 uid 让 DAC 放行彼此的文件，隔离边界从包退化为组。",
      "binder 归因只剩 uid，getCallingUid 分不清组内包，需要调用包名、归属标签或签名校验补足。",
      "该属性自 API 29 起弃用；替代方案是 signature 权限加 provider、AIDL 鉴权与独立服务。",
    ],
    sections: [
      {
        type: "p",
        text: "两个 APK 可以声明同一个 sharedUserId，安装后它们拿到同一个 Linux uid，从此在内核眼里就是同一个身份。文件权限、binder 调用、权限检查、进程归属全部按 uid 算，包边界只剩 PackageManager 的记账。这套机制在系统应用与套件类产品里用得很多，因为它让多个 APK 共享数据与权限，而不必暴露 ContentProvider。代价同样彻底：组内任一应用被攻破，等于全组被攻破；权限授予无法按包隔离；调用方身份只剩一个 uid，服务端再也分不清是谁在调用。API 29 起它被标记弃用，新应用不应再引入。理解它的合并范围，才能判断存量项目该修哪里、以及为什么拆分 sharedUserId 几乎等于重装。共享 uid 不是无法拆分，而是拆分的成本必须在立项时就被看见。在系统签名应用之间，它还常被用来共享一个数据目录与一套权限，但这类用法正被更细的权限与 provider 取代。它并不等同于共享进程，也不自动共享 Application 实例。",
      },
      {
        type: "h",
        text: "一个 uid 意味着什么",
      },
      {
        type: "p",
        text: "Android 给每个应用分配 10000 以上的 uid，uid 是 SELinux、文件属主、binder 与权限系统的共同主键。声明 sharedUserId 后，PackageManager 在扫描时把多个包归入同一个 shared-user 节点，分配一个 uid，并在 packages.list 里为每个包名重复这个 uid。运行时 ps 看到的是同一个 uid 下多个进程，dumpsys package 里各包的 userId 相同。系统对 uid 的信任是整体的：checkPermission 按 uid 解析，只要组内有一个包被授予某权限，内核与框架层就认为这个 uid 拥有它。数据目录仍按包名创建，但目录属主是共享 uid，DAC 检查放行同 uid 的访问，于是 A 包能直接读 B 包的私有目录，不需要任何 ContentProvider。这层可见性不受分区存储影响，因为它在文件属主层，而不是在路径授权层。这也是为什么同一个 uid 下看到的崩溃堆栈，可能来自你并不熟悉的另一个包。uid 还决定 SELinux 域与 /proc 里的属主字段，安全策略无法按包区分，跨包排障时看到的进程身份只有一个数字。",
      },
      {
        type: "h",
        text: "权限、数据与进程的合并",
      },
      {
        type: "p",
        text: "合并带来三件事。第一是权限放大：组内任一包申请到危险权限，全组可用；某个包被用户撤销，另一个包仍可能让 uid 保留能力，具体取决于检查路径。第二是数据互通：私有目录、SharedPreferences、数据库文件在 DAC 层互相可见，备份与恢复也按 uid 打包。第三是进程选择：同 uid 的组件可以配置相同的 process 名跑在同一个进程里，共享类加载器与静态状态，但资源与 Application 仍归属首个创建的包，容易出棘手的类冲突与资源错配。这三件事在单应用时是便利，在多应用时就是攻击面。安全审计里，共享 uid 组应按一个应用来评估，而不是逐个 APK 评估，否则会低估横向移动的风险。更隐蔽的是生命周期耦合：组内某个包被停用或降级，另一个包的组件可能因为共享 uid 被连带清理。这类问题在单包卸载测试里完全看不出来，必须整组回归。",
      },
      {
        type: "code",
        title: "确认包的实际 uid 与同 uid 成员",
        language: "bash",
        code: "# 包记录里的 userId 与安装来源（需要 root 读 packages.list）\nadb shell dumpsys package com.demo.app | grep -E 'userId|codePath|installerPackageName'\nadb shell grep 10123 /data/system/packages.list\n\n# 同 uid 下还跑着哪些进程与目录\nadb shell ps -A -o USER,UID,PID,NAME | grep u0_a123\nadb shell ls -ln /data/data | grep 10123",
      },
      {
        type: "h",
        text: "签名一致与升级约束",
      },
      {
        type: "p",
        text: "签名是加入组的门票：所有成员必须用同一组证书签名，安装时 PMS 校验签名集合，不一致直接拒绝。加入或移除 sharedUserId 都会改变 uid，系统把这种变化视为不可原地升级，返回 UID_CHANGED 一类失败，只能卸载后重装；卸载会连同数据一起删掉，除非先自行迁移。组内成员还不能随意单独更换签名，某些平台版本也会对 targetSdk 差异做额外校验。这也解释了为什么「给老应用加一个 sharedUserId 方便共享数据」在实践中几乎不可行：存量用户升级路径直接断掉，灰度也救不回来。真要合并，只能在新包名上做，再用一次性迁移把数据搬过去，并接受一段时间的双份存储。如果成员分布在不同系统分区，签名校验还要跨分区比对，OTA 后成员缺失会让整组进入不一致状态，恢复时要按整组重装，而不是只补缺失的 APK。",
      },
      {
        type: "table",
        headers: ["维度", "独立 uid", "共享 uid"],
        rows: [
          ["数据目录", "仅本包可读", "同组按 DAC 互读"],
          ["权限授予", "按包隔离", "按 uid 合并生效"],
          ["binder 归因", "uid 基本等于包", "只能定位到组"],
          ["升级与卸载", "各自独立", "组内成员互相牵制"],
          ["攻击面", "单个应用", "整组一起失守"],
        ],
      },
      {
        type: "h",
        text: "归因、风险与退场",
      },
      {
        type: "p",
        text: "共享 uid 最容易被忽视的后果是归因丢失。服务端组件拿到 Binder.getCallingUid 后，只能知道调用来自这个 uid，无法知道是组内哪个包；如果组件导出且没有额外校验，组内任意应用都能冒充另一个。补足手段是 getCallingPackage（仅对部分调用有效）、attributionTag、checkSignatures 或让每个调用方带独立签名令牌。风险还包括：一个包的崩溃会拖垮同进程的伙伴；一个包的权限被用户收紧会影响全组；漏洞扫描把整组算作一个攻击面。退场方案通常是 signature 权限加 ContentProvider、AIDL 加签名校验、或把共享逻辑下沉到独立服务。迁移顺序是新建独立 uid 的包、双写数据、切流、最后卸载旧包，任何一步都不能靠改 manifest 完成。观察存量设备时，可以先用包管理器的 uid 映射统计每个 uid 下的包数量，再决定迁移优先级。统计时要把系统预置成员与 data 安装成员分开看，两者的升级路径不同。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "拆分 sharedUserId 不是改一行 manifest",
        text: "去掉 sharedUserId 会改变 uid，系统按不可原地升级处理，老用户只能卸载重装，数据随卸载删除。上线前就要决定是否共享 uid；一旦发布，退场必须按新包名迁移、双写、切流、再卸载的完整流程走，不能指望一次灰度就能安全拆开。发布前用 dumpsys 与 packages.list 双重确认 uid，比事后补救便宜得多。",
      },
    ],
    interview: [
      {
        q: "共享 uid 后，权限检查为什么会在组内放大？",
        level: "高频",
        a: "权限检查最终落到 uid，而不是包。组内任一包被授予某权限，框架与内核都认为这个 uid 拥有它，其他成员可以直接使用；数据目录的 DAC 检查也按 uid 放行。因此共享 uid 的权限与数据边界应按整组评估。",
      },
      {
        q: "为什么给已安装应用加上 sharedUserId 会安装失败？",
        level: "高频",
        a: "sharedUserId 决定了 uid，新增或移除都会改变 uid。系统把 uid 变化视为不可原地升级，返回 UID_CHANGED 一类错误，避免旧数据被新 uid 访问。唯一路径是卸载后重装，并自行迁移数据。",
      },
      {
        q: "共享 uid 的数据目录会合并成一个吗？",
        level: "进阶",
        a: "不会，目录仍按包名创建，路径不变。变化在属主：多个目录属于同一个 uid，DAC 允许同 uid 进程互相读写，所以隔离边界从包退化成了组。备份与恢复也按 uid 处理，进一步模糊了包边界。",
      },
      {
        q: "getCallingUid 无法区分组内应用，工程上怎么补？",
        level: "进阶",
        a: "可以结合 getCallingPackage、attributionTag、checkSignatures 或自定义签名令牌做二次校验；导出组件还应在服务端校验调用方包名与证书摘要。只依赖 uid 的鉴权在共享 uid 场景下等同于把组内所有应用都当成同一个调用者。",
      },
      {
        q: "为什么说共享 uid 组应按一个应用做安全审计？",
        level: "系统",
        a: "组内数据互通、权限共享、进程可能同驻，任一成员被攻破都能横向访问其他成员的数据与能力。逐个 APK 评估会低估风险。审计时应把整组当作一个信任域，检查导出组件、签名校验、日志泄露与降级路径。",
      },
      {
        q: "存量项目要拆掉 sharedUserId，迁移顺序怎么设计？",
        level: "系统",
        a: "先发布独立 uid 的新包，通过 provider 或文件导入做双写与数据迁移，再切流到新包，观察一段时间后卸载旧包。迁移期间两套包并存，必须处理并发写与冲突，且不能修改旧包的 sharedUserId，否则老用户无法升级。",
      },
    ],
    quiz: [
      {
        q: "两个包共享 uid 后，下列哪项描述正确？",
        options: [
          "它们的数据目录被合并成同一个路径",
          "它们的权限检查按 uid 生效，组内授权互相可见",
          "它们必须运行在同一个进程里",
          "它们可以分别使用不同证书签名",
        ],
        answer: 1,
        explanation:
          "共享 uid 的核心是权限与文件属主按 uid 合并；目录仍按包名创建，进程是否同驻由 process 配置决定，签名必须一致。",
      },
      {
        q: "给线上应用新增 sharedUserId 后安装失败，最可能的原因是？",
        options: [
          "新包的 targetSdk 太低",
          "uid 发生变化，系统按不可原地升级拒绝",
          "设备没有开启未知来源",
          "签名方案不是 v4",
        ],
        answer: 1,
        explanation:
          "sharedUserId 改变 uid，系统返回 UID_CHANGED 一类失败，只能卸载重装；这与 targetSdk、安装来源和签名方案无关。",
      },
      {
        q: "服务端只校验 Binder.getCallingUid 时，共享 uid 组的主要风险是？",
        options: [
          "无法区分组内是哪个应用发起的调用",
          "uid 会被客户端任意伪造",
          "binder 调用不再经过 SELinux",
          "调用会被自动降权为普通应用",
        ],
        answer: 0,
        explanation:
          "uid 不能伪造，但在共享 uid 下它只代表整组，组内任意成员都能通过校验，因此需要包名、归属标签或签名令牌补足归因。",
      },
    ],
  },
  {
    id: "pms-role-manager",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 12,
    title: "RoleManager：角色是权限的打包与唯一持有",
    subtitle: "默认短信、桌面与浏览器不是一堆散权限，而是带资格校验与唯一性的角色。",
    minutes: 44,
    difficulty: 3,
    tags: ["RoleManager", "默认应用", "RoleBehavior", "权限打包", "多用户"],
    keyPoints: [
      "角色是权限加默认身份的命名集合，授予角色等于一次性授予打包权限并成为该类默认应用。",
      "角色可用性由设备配置决定，申请者还必须满足 RoleBehavior 的资格要求，否则请求被拒。",
      "授予必须经用户确认，createRequestRoleIntent 拉起系统界面；应用不能静默自授。",
      "持有关系按用户持久化在 roles.xml，卸载、禁用或资格失效会触发回收并撤销打包权限。",
      "排障看 dumpsys role 与旧 Settings.Secure 默认值；不要用 pm grant 拼出一个假角色。",
    ],
    sections: [
      {
        type: "p",
        text: "默认短信、默认桌面、默认浏览器、默认助手，这些位置过去靠 Settings.Secure 里的字符串与一堆散权限维持，厂商各自实现，用户换个应用就漏授一个权限。Android 10 引入 RoleManager，把「一类默认应用」抽象成角色：一个名字、一组打包权限、一份资格要求、一个唯一持有者。应用不再逐个申请权限再引导用户去设置页，而是请求角色，由系统 UI 统一确认。角色既是权限的聚合，也是默认身份的声明，还承担了从旧设置迁移的职责。理解角色，才能解释为什么「权限都给了，默认应用还是没生效」，以及为什么有些机型上某个角色根本不可用。角色还让系统能在卸载、禁用、资格失效时自动回收权限，避免悬挂授权。角色把默认应用的竞争从设置页搬到了系统 UI，也把权限回收变成了原子操作。角色也不是一成不变的：平台版本升级会新增角色、调整打包权限，厂商还会裁剪不可用的条目。",
      },
      {
        type: "h",
        text: "角色与权限的关系",
      },
      {
        type: "p",
        text: "角色在系统侧由 RoleBehavior 定义：需要哪些权限、要求持有者具备哪些组件、是否允许并列、以及旧默认值存在哪个 Settings 键。授予角色时，系统一次性授予打包的权限，并把这些授予标记为来自角色；移除角色时，对应权限一并回收，避免出现「角色没了但权限还在」的悬挂状态。因此角色不是权限的别名，而是带生命周期与唯一性的权限集合。应用侧用 isRoleHeld 判断，不要用 checkSelfPermission 推断：后者为真可能只是历史授予，角色可能已经被别的应用拿走。反过来，checkSelfPermission 为假时也不一定要自己申请，很多角色权限只能由角色授予，直接 requestPermissions 会被系统拒绝。把角色状态与权限状态分开建模，才能写出在换机与厂商定制下都稳定的判断。角色的授予记录与权限记录分开存放，排障时两边都要看。判断角色是否被系统接管，可以看权限 flags 里是否带 role 来源，而不是只看 grant 结果。",
      },
      {
        type: "h",
        text: "资格校验与请求流程",
      },
      {
        type: "p",
        text: "角色可用性由设备配置决定：没有短信硬件的设备上短信角色不可用，没有配置浏览器处理的设备上浏览器角色也可能不可用，isRoleAvailable 返回 false 时请求没有意义。可用角色还要求申请者满足资格：短信角色要求声明接收 SMS_DELIVER 的广播与处理 ACTION_SENDTO 的入口，桌面角色要求有 HOME 的 intent-filter，助手角色要求处理 ASSIST 动作。资格不满足时，请求会被系统 UI 直接拒绝，日志里能看到 qualifier 不匹配的原因。授予必须经过用户确认：createRequestRoleIntent 拉起系统角色界面，用户在界面上选择持有者，应用不能静默自授。系统应用与设备策略控制器走特权接口，需要 MANAGE_ROLE_HOLDERS 之类的签名权限，普通应用拿不到，也不应该试图绕过。请求结果要按 resultCode 分支处理，用户取消与系统拒绝的恢复路径不同，不能都当成失败重试。",
      },
      {
        type: "code",
        title: "请求角色并处理结果",
        language: "java",
        code: "RoleManager roleManager = context.getSystemService(RoleManager.class);\nif (roleManager.isRoleAvailable(RoleManager.ROLE_SMS)\n        && !roleManager.isRoleHeld(RoleManager.ROLE_SMS)) {\n    Intent intent = roleManager.createRequestRoleIntent(RoleManager.ROLE_SMS);\n    activity.startActivityForResult(intent, REQ_SMS_ROLE);\n}",
      },
      {
        type: "h",
        text: "持有者的持久化与迁移",
      },
      {
        type: "p",
        text: "持有关系由 RoleManagerService 持久化，写入系统目录下的 roles.xml 并保留备份，按用户隔离；工作资料里的角色与主用户互不影响。卸载、禁用、资格失效都会触发回收：包被卸载时 PackageMonitor 通知角色服务，持有者被移除，权限随之撤销，系统再提示用户选择新的默认应用。从旧版本升级时，角色服务会读取 Settings.Secure 里的旧默认值做一次性迁移，把历史持有者转成角色持有者；迁移不完整时会出现「默认应用显示已设置，但角色为空」的错位。多用户与克隆应用场景下，角色按用户和包实例分别记录，不要假设主用户的默认短信应用在工作资料里也生效，也不要假设同一角色在所有用户下都可用。roles.xml 与备份文件同样采用先写后替换的方式，掉电后最坏丢最后一次角色变更。",
      },
      {
        type: "table",
        headers: ["对象", "定义者", "是否唯一", "失效条件"],
        rows: [
          ["权限", "平台或应用 manifest", "否", "撤销、策略固定"],
          ["角色", "系统 RoleBehavior", "多数唯一", "卸载、资格失效、被替换"],
          ["旧默认值", "Settings.Secure", "每键一个", "被角色迁移覆盖"],
        ],
      },
      {
        type: "h",
        text: "排障与设计取舍",
      },
      {
        type: "p",
        text: "排障第一步是确认角色层面的状态，而不是先看权限：dumpsys role 会列出每个角色的可用性、持有者与请求记录；settings get secure sms_default_application 这类旧键只反映兼容层，可能已经与角色不一致。若角色为空但旧键有值，说明迁移或写入没有完成；若角色有持有者但功能不生效，继续查权限是否被单独撤销、组件是否被禁用、以及该角色在当前用户下是否可用。设计上，应用应把角色当作可失去的状态：每次回到前台重新检查，失去时降级而不是崩溃；不要缓存「我是默认应用」的结论。测试要覆盖拒绝授予、授予后被其他应用抢走、卸载重装、多用户切换，以及厂商裁剪角色这几种情况。如果只有某个用户异常，先确认该用户是否被限制安装或角色服务是否初始化完成。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "pm grant 拼不出角色",
        text: "用 pm grant 给应用补上短信权限，不会让它成为默认短信应用，也不会让它收到 SMS_DELIVER；角色是身份加权限的整体，缺了身份，权限只会在错误的地方生效。反过来，移除角色后残留的权限也可能让检测脚本误判。判断默认身份只看 isRoleHeld 与系统 UI 的实际选择。把角色检查放在每次入口，而不是只在启动时做一次，才能覆盖被抢走与权限回收的时机。",
      },
    ],
    interview: [
      {
        q: "角色与权限的本质区别是什么？",
        level: "高频",
        a: "权限回答「能不能做某个操作」，角色回答「是不是这类默认应用」。角色打包一组权限并绑定唯一持有者，授予与回收有生命周期，还要求申请者满足组件资格。权限可以单独授予，角色不行。",
      },
      {
        q: "为什么不能用 checkSelfPermission 代替 isRoleHeld？",
        level: "高频",
        a: "权限可能来自历史授予、其他路径或残留状态，为真不代表当前持有角色；角色被别的应用拿走时，权限也可能尚未完全回收。反过来，角色权限只能由角色授予，直接申请会被拒绝。判断默认身份必须看角色状态。",
      },
      {
        q: "角色授予为什么必须经过用户确认？",
        level: "进阶",
        a: "角色决定默认短信、桌面等敏感身份，静默自授等于让应用自己决定系统默认行为，会被恶意应用利用。系统用角色请求界面让用户显式选择，应用只能发起请求；特权接口留给系统组件与 DPC，并要求签名级权限。",
      },
      {
        q: "持有者被卸载后，角色与权限会怎样？",
        level: "进阶",
        a: "PackageMonitor 发现卸载后，角色服务移除持有者，打包权限一并撤销，系统提示用户重新选择。旧 Settings 键可能仍保留历史值，所以会出现「设置里还显示某应用，但角色已空」的短暂错位，排障要看 dumpsys role。",
      },
      {
        q: "dumpsys role 显示角色为空，但 Settings.Secure 里旧默认值还在，说明什么？",
        level: "系统",
        a: "说明兼容层与角色层不一致，常见于升级迁移未完成、写入失败或厂商改造。功能判断应以角色为准，旧键只用于迁移与兼容；修复要触发一次角色重新授予或迁移，而不是继续改旧键。",
      },
      {
        q: "多用户或工作资料下使用角色要注意什么？",
        level: "系统",
        a: "角色按用户隔离，主用户持有的角色不会自动在工作资料生效，克隆应用也各有实例。请求与检查都要带当前用户上下文，测试要覆盖用户切换、工作资料删除与跨用户默认值不一致的情况。",
      },
    ],
    quiz: [
      {
        q: "应用已经拥有短信相关权限，但仍不是默认短信应用。最可能的原因是？",
        options: [
          "权限被系统自动回收了",
          "它没有持有 ROLE_SMS 角色",
          "设备的 targetSdk 太低",
          "SMS_DELIVER 广播被静态注册禁用",
        ],
        answer: 1,
        explanation:
          "默认短信身份由角色持有决定，权限齐全不代表角色在手；应检查 isRoleHeld 与 dumpsys role，而不是继续补权限。",
      },
      {
        q: "isRoleAvailable 返回 false 时，正确的处理是？",
        options: [
          "仍然调用 createRequestRoleIntent 尝试",
          "用 pm grant 补齐权限",
          "认为设备不支持该角色，降级或隐藏入口",
          "重启设备后再试",
        ],
        answer: 2,
        explanation:
          "角色在当前设备配置下不可用，请求没有意义。应隐藏或降级相关功能，而不是反复请求或绕过角色直接授权。",
      },
      {
        q: "卸载角色持有者后，系统通常会做什么？",
        options: [
          "保留角色但清空权限",
          "移除持有者、回收角色权限并提示重新选择",
          "自动把角色交给任意已安装应用",
          "把角色转成普通运行时权限",
        ],
        answer: 1,
        explanation:
          "角色服务会移除持有者并回收由角色授予的权限，避免悬挂授权；不会自动指定新持有者，需要用户重新选择。",
      },
    ],
  },
  {
    id: "pms-appops",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 13,
    title: "AppOps：权限之外的第二道运行时闸门",
    subtitle: "checkSelfPermission 通过不等于能用：AppOps 按 op、uid、包与归属标签再判一次。",
    minutes: 46,
    difficulty: 3,
    tags: ["AppOpsManager", "op 模式", "隐私开关", "attributionTag", "appops.xml"],
    keyPoints: [
      "op 以操作码、uid、包名、归属标签与用户为键，模式有 allowed、ignored、errored、default 与 foreground。",
      "default 由平台策略解析：危险权限看授权，特殊访问看用户开关，未配置时可能回落到忽略。",
      "noteOp 查询并记录使用，startOp 与 finishOp 包住长操作，checkOpNoThrow 只查询不记账。",
      "ignored 常表现为静默失败，errored 才抛 SecurityException；代理调用要用 noteProxyOp 保留来源。",
      "appops.xml 按用户延迟落盘；排障用 appops get 与 dumpsys appops，改完要 reset。",
    ],
    sections: [
      {
        type: "p",
        text: "checkSelfPermission 返回 GRANTED，相机预览却是黑屏；定位权限都在，getLastKnownLocation 一直返回 null。这类现场不是权限没给，而是 AppOps 把操作拦下了。Android 在权限之外还有一层按操作的开关：相机、麦克风、定位、悬浮窗、后台启动、读取短信等都对应一个 op，系统按 uid、包名、归属标签与用户逐个判定。隐私开关、一次性权限、特殊访问、企业策略最终都落到 op 模式上。权限回答「这个应用有没有资格」，op 回答「这一次操作现在允不允许」。把两者混为一谈，就会在排障时反复检查权限页，却始终看不到真正的原因。这层判定发生在框架与系统服务里，很多 API 在拿到数据前就静默返回，日志里也不一定有异常，所以症状常常是「功能不工作」而不是「崩溃」。因此排障的第一步不是加日志，而是把 op 的当前模式与判定路径打印出来。",
      },
      {
        type: "h",
        text: "权限与 op 的分工",
      },
      {
        type: "p",
        text: "权限是安装期与运行期的静态资格：manifest 声明、签名校验、用户授权，结果相对稳定。op 是动态开关：用户可以在隐私面板临时关掉相机，系统可以因为后台限制把定位降级，企业策略可以禁止麦克风，而权限状态完全不变。危险权限背后通常有一个同名 op，其默认模式由权限授予状态推导；特殊访问则反过来，op 是唯一事实，权限只是个名字。判定时先看权限，再看 op：没有权限直接拒绝；有权限但 op 为 ignore，调用通常静默失败；op 为 error 才抛 SecurityException。这个差异决定了同一个 API 在不同模式下表现完全不同，也决定了排障必须同时看两套状态。理解这一点，就不会把「权限已授予」当成「功能一定可用」。还有一类 op 只用于限制，不对应任何权限，比如后台弹窗与自启动；这类能力没有权限可申请，只能引导用户去特殊访问页开启。特殊访问页展示的开关，本质上就是在改这些 op，而不是改权限。",
      },
      {
        type: "h",
        text: "模式与判定顺序",
      },
      {
        type: "p",
        text: "op 的键是操作码、uid、包名、归属标签与用户的组合，模式有 allowed、ignored、errored、default 与 foreground。default 不是「允许」，而是交给平台策略解析：危险权限看授权，特殊访问看用户开关，未配置时可能回落到忽略。foreground 用于「仅使用时允许」，进程不在前台时按忽略处理，这就是后台读定位拿不到数据的原因。API 上，checkOpNoThrow 只查询，noteOp 查询并记录一次使用，startOp 与 finishOp 包住一段长操作，代理场景用 noteProxyOp 保留原始调用方。只查询不记录会让隐私面板看不到使用记录，只记录不检查则可能放过被禁止的操作，两者要配对使用。模式是四元组上的稀疏记录，没有记录就落到 default；因此同一应用在不同用户、不同归属标签下可能得到不同结果，测试不能只覆盖主用户。没有显式记录的 op 永远走 default，这也是新装应用行为与老应用不同的原因之一。",
      },
      {
        type: "code",
        title: "在操作前检查 op 并处理非允许结果",
        language: "java",
        code: "AppOpsManager ops = context.getSystemService(AppOpsManager.class);\nint mode = ops.noteOp(AppOpsManager.OPSTR_CAMERA, Process.myUid(), context.getPackageName());\nif (mode != AppOpsManager.MODE_ALLOWED) {\n    // 静默失败不可取，应降级并给出可解释的提示\n    return;\n}",
      },
      {
        type: "h",
        text: "归因标签与代理调用",
      },
      {
        type: "p",
        text: "归属标签用于区分同一个应用内不同来源的调用：主界面、后台服务、SDK 各自建 Context 时带上 tag，op 记录与隐私提示就能精确到来源。没有标签时，只能记到包，用户看到的是整个应用在用相机。代理调用更微妙：媒体选择器、下载服务替调用方访问文件或网络时，如果只记自己的 uid，审计链就断了；noteProxyOp 会同时记录代理方与被代理方，让权限与审计都能回溯。设计 SDK 时应在初始化时要求调用方传入 attributionTag，而不是所有能力都挂在宿主包上。代理方还要注意顺序：先确认自己有代理资格，再确认被代理方有权限，最后记录双方 op，任何一步缺失都会让审计链断裂。",
      },
      {
        type: "table",
        headers: ["模式", "含义", "典型表现", "常见来源"],
        rows: [
          ["allowed", "明确允许", "正常返回", "用户或策略"],
          ["default", "交给策略解析", "随权限与开关变化", "初始状态"],
          ["ignored", "静默忽略", "空数据、黑帧", "隐私开关、后台限制"],
          ["errored", "明确拒绝", "抛 SecurityException", "企业策略"],
          ["foreground", "仅前台允许", "后台调用失败", "仅使用时授权"],
        ],
      },
      {
        type: "h",
        text: "落盘、排障与设计",
      },
      {
        type: "p",
        text: "op 模式由 AppOpsService 管理，变更延迟批量写入按用户隔离的 appops.xml，异常重启可能丢掉尚未落盘的那部分修改，所以「刚设完就重启」不一定能复现。排障用 appops get 看某个包的全部 op，用 appops set 临时改一个模式做对照，用 dumpsys appops 看按 uid 聚合的结果；改完记得 reset，否则现场会被自己污染。线上问题优先怀疑三个来源：隐私开关、一次性权限过期、厂商省电策略改写的后台 op。设计上不要把 op 当权限用，也不要在没有权限时靠 op 绕过；正确姿势是权限申请到位，再在每次操作前用 noteOp 检查并处理非 allowed 的返回值，把静默失败转成可解释的降级。把结论写进排障手册，比每次重新猜一遍更省时间。版本差异也要考虑：旧版本没有 foreground 模式时，仅使用时授权会退化成允许或忽略，升级后行为可能突然变化。最后，任何 set 操作都要限定用户与包，避免把整机策略改掉。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "op 不是权限的后门",
        text: "用 appops set 强行放行一个没有权限的操作，只会在更深层被 SELinux、服务端校验或权限检查拦住，而且会污染现场、掩盖真正原因。op 的职责是收窄权限，不是扩大权限。排障时可以用它做对照实验，但修复必须回到权限申请、用户引导与降级逻辑上。把 op 模式写进崩溃日志与埋点，才能在用户报障时快速区分权限问题与策略问题。",
      },
    ],
    interview: [
      {
        q: "权限与 AppOps 的分工是什么？",
        level: "高频",
        a: "权限是静态资格，回答应用有没有资格使用某项能力；op 是动态开关，回答这一次操作当前允不允许。危险权限背后的 op 默认由授权状态推导，特殊访问与隐私开关则直接改 op。排障必须同时看两者，只查权限会漏掉静默失败。",
      },
      {
        q: "default 模式是允许还是拒绝？",
        level: "高频",
        a: "都不是，default 表示把判定交给平台策略。危险权限看运行时授权，特殊访问看用户开关，未配置时可能回落到忽略。把 default 当成允许，会让应用在权限被撤销或后台限制生效时出现无法解释的失败。",
      },
      {
        q: "checkOpNoThrow 与 noteOp 的区别是什么？",
        level: "进阶",
        a: "checkOpNoThrow 只查询模式，不记录使用；noteOp 查询并记一次使用，供隐私面板与审计使用。只查不记会让用户看不到实际调用，只记不查则可能放过被禁止的操作。长操作还要用 startOp 与 finishOp 成对包住。",
      },
      {
        q: "为什么权限已授予，相机仍可能黑屏？",
        level: "进阶",
        a: "相机 op 被隐私开关或后台策略设为 ignored 时，调用不会抛异常，而是返回空帧或黑屏；如果是 errored 才会抛 SecurityException。应先看 appops get 的相机模式，再确认应用是否在前台，而不是反复检查权限页。",
      },
      {
        q: "代理调用为什么需要 noteProxyOp？",
        level: "系统",
        a: "代理方替调用方执行操作时，只记录代理方 uid 会丢失真实来源，审计与权限回溯都会断。noteProxyOp 同时记录代理与被代理双方，既保留调用链，也能让隐私提示归到正确的应用。",
      },
      {
        q: "线上定位间歇失败，如何用 AppOps 定位？",
        level: "系统",
        a: "先 appops get 看定位 op 的模式与最近使用时间，再对照应用前后台状态与一次性权限是否过期，最后用 dumpsys appops 看是否有厂商策略改写。临时 set 成 allow 做对照后必须 reset，避免把现场改成另一种状态。",
      },
    ],
    quiz: [
      {
        q: "应用权限齐全但相机返回黑帧，最可能的原因是？",
        options: [
          "相机 op 被设为 ignored",
          "相机 op 被设为 errored",
          "应用没有声明 CAMERA 权限",
          "设备没有相机硬件",
        ],
        answer: 0,
        explanation:
          "ignored 表现为静默失败，常见于隐私开关或后台限制；errored 会抛异常，缺权限也会被拒绝，都与黑帧的静默表现不同。",
      },
      {
        q: "下列哪项是 op 的 default 模式的正确理解？",
        options: [
          "等同于 allowed",
          "等同于 ignored",
          "交给平台策略按权限与开关解析",
          "只在开机时生效",
        ],
        answer: 2,
        explanation:
          "default 不是具体判定，而是交由策略解析；结果可能是允许、忽略或报错，取决于权限状态与特殊访问开关。",
      },
      {
        q: "记录一次长时定位操作，正确的 API 组合是？",
        options: [
          "只调用 checkOpNoThrow",
          "startOp 开始、finishOp 结束",
          "只调用 noteOp 一次",
          "直接读 Settings.Secure",
        ],
        answer: 1,
        explanation:
          "长操作要用 startOp 与 finishOp 成对包住，才能正确记录持续时间与使用状态；只查或只记一次都无法反映真实使用。",
      },
    ],
  },
  {
    id: "pms-permission-protection",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 14,
    title: "protectionLevel：签名、特权与白名单的三层门",
    subtitle: "自定义权限写成 signature 就安全了吗？privileged 还要过 privapp 白名单。",
    minutes: 50,
    difficulty: 3,
    tags: ["protectionLevel", "signature 权限", "priv-app", "白名单", "自定义权限"],
    keyPoints: [
      "基础级别 normal、dangerous、signature 互斥，privileged、system、appop、role 等是并列标志位。",
      "signature 要求同证书，signatureOrSystem 是历史写法，新代码应改用 signature|privileged。",
      "privileged 只对系统镜像的 priv-app 生效，还必须在 etc/permissions 白名单里，缺一条就可能开机失败。",
      "signature 与 privileged 在扫描时计算，dangerous 落盘到 runtime-permissions.xml，system_fixed 不可撤销。",
      "自定义权限先定信任边界再选级别，跨应用共享优先 signature 权限加显式调用方校验。",
    ],
    sections: [
      {
        type: "p",
        text: "自定义权限写在 manifest 里只要一行，但这一行决定了谁能拿到它、什么时候授予、失败时是装不上还是开机循环。protectionLevel 由基础级别与若干标志位按位或组成：normal、dangerous、signature 三选一，再叠加 privileged、system、appop、role、development 等修饰。基础级别决定授予方式，标志位决定额外门槛。最常见的误判是把 signature 当成绝对安全，却忘了同签名的应用本来就能互相访问；另一个极端是给系统应用加 privileged 却漏了白名单，结果 user 版本直接起不来。把级别、标志与检查路径拆开看，才能在设计自定义权限时不留下暗门。权限设计的成本在后期，早期多花半小时评审，能省掉一次量产事故。级别写错通常不会在编译期暴露，而是在安装、开机或跨应用调用时才显现，所以它值得在设计评审阶段单独过一遍。它也不是一次性配置：权限模型随平台版本演进，旧写法在新版本可能被拒绝或降级。",
      },
      {
        type: "h",
        text: "基础级别与标志位",
      },
      {
        type: "p",
        text: "normal 在安装时自动授予，适合无风险的能力声明；dangerous 走运行时授权，按权限组弹窗，用户可以随时撤销；signature 只授予与声明方同证书的应用，是跨应用私有接口最常用的保护。标志位里，privileged 表示只有系统镜像的 priv-app 才能获得，system 表示只要是系统镜像应用即可，development 面向 debuggable 包，appop 表示最终放行还要看对应 op，role 表示由角色授予，installer 与 verifier 面向安装器与校验器。signatureOrSystem 是历史写法，等价于 signature 与系统应用的并集，新代码应改用 signature|privileged 明确表达意图。基础级别互斥，写成两个基础级别不会叠加，只会让解析结果不可预期。标志位还会影响系统组件的可见性：带 privileged 的权限在 dumpsys 里会显示授予来源，缺白名单时则出现在违规日志中，而不是简单地少一行。轮换签名时，所有依赖 signature 权限的伙伴必须同步升级，否则整条链路断掉。",
      },
      {
        type: "h",
        text: "privileged 与 allowlist",
      },
      {
        type: "p",
        text: "privileged 是权限体系里最容易踩坑的一层。应用必须放在 priv-app 目录，且该权限必须出现在对应分区的 etc/permissions 白名单里，两条同时满足才授予。白名单文件由系统镜像提供，格式是 permissions 根节点下按包名列出允许的权限；漏一条，安装扫描阶段就会记录违规。控制属性 ro.control_privapp_permissions 决定处理方式：enforce 直接抛异常，表现为 system_server 崩溃与开机循环；log 只记录不阻断，常用于开发；disable 完全关闭检查，只应出现在调试镜像。user 版本默认 enforce，所以「在我机器上能跑」的 priv-app 换到量产镜像就会炸。修复不是关检查，而是把缺的权限补进白名单，并确认该权限确实有必要授予。白名单按分区叠加，同一个包可以在 system 与 product 各有一条，权限取并集；维护时要保证每个权限只有一个权威来源，下线时同步删除，避免遗留条目在下一个版本继续放行。扫描顺序上，白名单在包解析之后生效，所以日志里先出现包再出现违规是正常的。",
      },
      {
        type: "code",
        title: "检查白名单、控制属性与授予结果",
        language: "bash",
        code: "# 白名单与控制属性（需要 root）\nadb shell getprop ro.control_privapp_permissions\nadb shell ls /system/etc/permissions | grep privapp\nadb shell grep -A4 com.demo.sys /system/etc/permissions/privapp-permissions-demo.xml\n\n# 安装期权限与运行时权限\nadb shell dumpsys package com.demo.sys | grep -A20 'install permissions'\nadb shell dumpsys package com.demo.sys | grep -A10 'runtime permissions'",
      },
      {
        type: "h",
        text: "授予、存储与检查",
      },
      {
        type: "p",
        text: "授予结果分两条路：signature、privileged 这类在扫描时计算，不落盘；dangerous 在用户确认后写入 users 目录下的 runtime-permissions.xml，并带 flags 区分来源。system_fixed 与 policy_fixed 表示由系统镜像或设备策略固定，应用与设置页都撤不掉，只有特权调用或换镜像能改。检查时先看调用 uid 是否是 root 或 system，再按组件、包、uid 逐级判定；跨包调用要显式用 checkCallingPermission，不要用 checkCallingOrSelfPermission 给自己的进程开后门。自定义权限还要注意 exported 与 permission 的配合：只设 permission 不设 exported，组件仍可能被同 uid 的应用直接访问，签名相同并不自动获得这种入口。检查时还要注意 pid 与 uid 的区别：uid 相同不代表同一进程，跨进程调用仍应校验包名与签名，不能因为同 uid 就默认可信。",
      },
      {
        type: "table",
        headers: ["级别或标志", "授予对象", "时机", "典型失败"],
        rows: [
          ["normal", "所有安装者", "安装时", "无门槛，等于公开"],
          ["dangerous", "用户确认", "运行时", "用户拒绝或撤销"],
          ["signature", "同证书应用", "扫描时", "签名不一致"],
          ["privileged", "priv-app 且在白名单", "扫描时", "白名单缺失导致开机失败"],
          ["system", "系统镜像应用", "扫描时", "安装在 data 分区"],
          ["development", "debuggable 包", "扫描时", "release 包不生效"],
        ],
      },
      {
        type: "h",
        text: "设计自定义权限",
      },
      {
        type: "p",
        text: "设计顺序应该是先定信任边界，再选级别。只给自己的几个应用用，选 signature；要给系统镜像里的伙伴用，选 signature|privileged 并准备好白名单；要给第三方用且风险可控，才考虑 dangerous，并接受用户随时撤销。权限名用反域名加模块名，避免与平台权限撞名；声明方与使用方要约定签名与版本，轮换密钥时同步更新。不要把 normal 当成省事的默认值，它等于对所有安装者开放。跨应用共享数据优先用 signature 权限保护 provider，并在服务端再做一次调用方校验；权限是门，校验是锁，两者都要有。最后补测试：无权限调用、有权限调用、权限被撤销后调用、以及 priv-app 缺白名单时的启动行为。把权限与组件的最小暴露写进 checklist，比事后审计更有效。文档要写清权限的信任模型、授予路径与撤销后的降级行为，否则接入方会把 signature 权限当成普通权限反复申请。评审时把权限清单与调用点一起看，能发现声明了却从未校验的无效权限。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "白名单缺失不是配置问题，是启动问题",
        text: "在 enforce 模式下，priv-app 申请了未列入白名单的 privileged 权限，会在扫描阶段抛异常，system_server 起不来，表现为开机循环。此时改应用、清数据都无效，只能补白名单或换镜像。上线前用 user 版本验证 priv-app，是唯一可靠的检查方式。把白名单当成代码的一部分做评审与 diff，比在量产机上排查开机循环便宜得多。",
      },
    ],
    interview: [
      {
        q: "protectionLevel 的基础级别与标志位是什么关系？",
        level: "高频",
        a: "normal、dangerous、signature 是互斥的基础级别，决定授予方式；privileged、system、appop、role 等是并列的标志位，用按位或叠加额外门槛。写成两个基础级别不会叠加，只会让解析结果不可预期。标志位还会影响系统组件的可见性：带 privileged 的权限在 dumpsys 里会显示授予来源，缺白名单时则出现在违规日志中，而不是简单地少一行。轮换签名时，所有依赖 signature 权限的伙伴必须同步升级，否则整条链路断掉。",
      },
      {
        q: "privileged 权限要满足哪两个条件？",
        level: "高频",
        a: "应用必须安装在 priv-app 目录，且该权限必须出现在对应分区的 etc/permissions 白名单文件里。两条缺一不可。只放目录不加白名单，在 enforce 模式下会触发扫描异常，而不是悄悄少授一个权限。",
      },
      {
        q: "signature 权限为什么不是绝对安全？",
        level: "进阶",
        a: "signature 只保证调用方与声明方同证书，同签名的应用本来就能互相访问，一旦某个同签名应用被攻破，权限就会被滥用。它保护的是跨信任域的边界，而不是单个应用内部；共享数据还应加调用方校验与最小暴露。",
      },
      {
        q: "runtime-permissions.xml 与扫描期权限有什么区别？",
        level: "进阶",
        a: "signature 与 privileged 在扫描时按签名与白名单计算，不落盘；dangerous 需要用户确认，授予状态写入按用户存放的 runtime-permissions.xml，并带 flags 记录来源。system_fixed 与 policy_fixed 由系统或策略固定，普通撤销无效。",
      },
      {
        q: "priv-app 加了一个新权限，user 版本开机循环，如何定位？",
        level: "系统",
        a: "先看 logcat 中 privapp 权限违规的包名与权限名，再确认 ro.control_privapp_permissions 是否为 enforce，最后对照对应分区的 privapp-permissions 白名单。修复是把缺失权限补进白名单并确认必要性，而不是把控制属性改成 log 或 disable。",
      },
      {
        q: "给第三方开放能力的自定义权限，应该怎么设计？",
        level: "系统",
        a: "先定信任边界：只给可信合作方就用 signature，通过证书分发控制范围；面向不特定第三方且风险可控才用 dangerous，并承担可撤销与弹窗成本。组件同时设置 exported 与 permission，服务端再校验调用方，避免只靠一层门。",
      },
    ],
    quiz: [
      {
        q: "关于 protectionLevel 的组合，下列哪项正确？",
        options: [
          "normal 与 dangerous 可以叠加，先自动授予再弹窗",
          "基础级别互斥，标志位按位或叠加",
          "signature 可以与 normal 叠加成混合级别",
          "privileged 是基础级别之一",
        ],
        answer: 1,
        explanation:
          "基础级别三选一，不能叠加；privileged、system 等是标志位，用按位或与基础级别组合，表达额外门槛。",
      },
      {
        q: "priv-app 声明了 privileged 权限却漏加白名单，enforce 模式下会发生什么？",
        options: [
          "权限被静默跳过，应用正常运行",
          "扫描阶段抛异常，system_server 起不来",
          "系统自动把该应用降级为普通应用",
          "权限被转成运行时权限，弹窗询问用户",
        ],
        answer: 1,
        explanation:
          "enforce 模式把白名单违规视为致命错误，扫描阶段抛异常导致开机循环；log 模式才只记录不阻断。",
      },
      {
        q: "自定义权限只给本公司几个应用使用，最合适的级别是？",
        options: [
          "normal",
          "dangerous",
          "signature",
          "development",
        ],
        answer: 2,
        explanation:
          "signature 只授予同证书应用，正好匹配同一信任域内的私有接口；normal 对所有人开放，dangerous 需要用户授权且可被撤销。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_PMS_A_CHECKS = {
  "pms-settings-xml": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "下列哪类状态不属于 packages.xml 的职责范围？",
      options: [
        "包的 codePath 与版本号",
        "签名证书与签名密钥集",
        "某个用户对运行时权限的授予",
        "共享 uid 的成员关系",
      ],
      answer: 2,
      explanation:
        "运行时权限按用户存放在 runtime-permissions.xml，主账本记录安装期可确定的信息、签名、uid 与权限 flags。把两者混在一起会让多用户隔离与高频授权写入都变复杂。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "Settings 先写备份文件、fsync 后再 rename，主要目的是？",
      options: [
        "压缩 XML 体积",
        "断电时不会留下半份无法解析的文件",
        "让多个用户共享同一份状态",
        "绕过 SELinux 对 /data 的写限制",
      ],
      answer: 1,
      explanation:
        "rename 在同一文件系统内是原子的，配合 fsync 能保证旧文件或新文件二者之一完整存在，避免截断损坏。体积、多用户与 SELinux 都不是这个顺序要解决的问题。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "删除 packages.xml 后重启，最不可能出现的是？",
      options: [
        "用户此前授予的运行时权限丢失",
        "组件禁用状态与 stopped 标记丢失",
        "系统自动把旧授权完整恢复给用户",
        "uid 重排导致数据目录属主异常",
      ],
      answer: 2,
      explanation:
        "重建只能从 APK 推导信息，用户授权属于运行时状态，无法自动恢复；uid 重排与数据目录属主错误是常见后果。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "packages.xml 已更新而 packages.list 仍旧，最直接的后果是？",
      options: [
        "应用被系统自动卸载",
        "native 与 installd 按旧 uid 映射，数据目录可能认不出",
        "设备无法进入系统",
        "APK 签名立刻失效",
      ],
      answer: 1,
      explanation:
        "packages.list 是 uid 到包名的原生映射，installd 与 native 代码直接读它。Java 侧已更新而 list 落后时，两侧对 uid 的认知不一致，表现为数据目录归属或权限异常。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "工作资料里看不到某应用，主用户正常，第一步应该做什么？",
      options: [
        "重装主用户里的应用",
        "用 pm list packages --user 10 确认该用户的安装状态",
        "删除 packages.xml 让系统重建",
        "清空主用户数据",
      ],
      answer: 1,
      explanation:
        "多用户下安装状态按用户独立，先确认目标用户是否真的安装了该包，再看该用户的 package-restrictions.xml。删账本或清数据都会扩大破坏面。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "整包 OTA 后大量应用权限被清空，部分应用无法读写自己的数据目录，日志显示包设置被重建。最合理的判断是？",
      options: [
        "用户集体手动撤销了权限",
        "packages.xml 损坏后全量重建，授权与 uid 归属一起丢失",
        "签名方案升级导致权限失效",
        "应用 targetSdk 太低",
      ],
      answer: 1,
      explanation:
        "多应用同时丢授权、伴随数据目录访问异常与重建日志，是账本损坏后重建的典型组合。重建无法恢复运行时授权，uid 还可能重排，导致目录属主与新 uid 不匹配。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用安装成功后立刻断电，重启后 Java 层能看到包，但 native 服务按旧映射找不到 uid。最可能的原因是？",
      options: [
        "APK 被系统删除",
        "packages.xml 已写入而 packages.list 尚未同步",
        "签名校验失败",
        "SELinux 阻止了安装",
      ],
      answer: 1,
      explanation:
        "两份文件不在同一个事务里，安装返回后立刻断电可能只完成 XML 的原子替换。重启会以 XML 为准重建 list，通常能自愈；未自愈时表现为 Java 与 native 对 uid 的认知分裂。",
    },
  ],
  "pms-package-freezer": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "冻结与杀进程的关键区别是？",
      options: [
        "冻结会释放进程占用的内存",
        "冻结保留内存与运行时状态，只暂停调度",
        "冻结会让应用重新执行初始化",
        "冻结会回收并重新分配 uid",
      ],
      answer: 1,
      explanation:
        "冻结把线程组挂起，内存、fd 与状态都保留，解冻后从原指令继续；释放资源与重新初始化是杀进程后的行为。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "向 cgroup.freeze 写入 1 后进程没有立即停止，最可能的原因是？",
      options: [
        "内核完全不支持 cgroup",
        "仍有线程处于不可中断 IO，冻结需要等待其返回",
        "SELinux 拒绝了写操作",
        "应用持有前台服务",
      ],
      answer: 1,
      explanation:
        "冻结要等所有任务进入可中断状态，处于不可中断 IO 的线程会推迟冻结完成，因此需要等待后再观察 cgroup 与进程状态。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "cached_apps_freezer 取值为 default 表示什么？",
      options: [
        "永久关闭缓存进程冻结",
        "由设备配置决定是否启用",
        "只冻结系统应用",
        "只在充电时冻结",
      ],
      answer: 1,
      explanation:
        "default 不是关闭，而是把启用与否交给设备配置与厂商策略；部分设备还依赖内核 freezer 支持。排查要结合进程实际状态，而不是只看这一项设置。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "第三方应用同步调用被冻结应用的 ContentProvider，最可能发生什么？",
      options: [
        "立即返回空结果",
        "调用方阻塞，直到解冻、失败或超时",
        "冻结进程被自动唤醒处理请求",
        "系统自动解冻全部缓存应用",
      ],
      answer: 1,
      explanation:
        "冻结进程的 binder 线程不运行，未走可冻结路径的同步事务会让发送方等待，主线程调用就可能 ANR。可冻结路径下也可能排队或快速失败，但不是立即返回空。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "应用夜间心跳中断，进程仍然存在，服务端判定离线，最合理的怀疑是？",
      options: [
        "应用进程被冻结",
        "应用被卸载但残留进程",
        "设备的网络被永久关闭",
        "应用的 uid 被回收",
      ],
      answer: 0,
      explanation:
        "冻结会暂停心跳、定时与网络写入，进程却仍存活，这与被杀的现场明显不同。应先看 frozen 状态与 cgroup.freeze，再排查调度与网络。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "应用需要每两小时同步一次，但设备夜间频繁冻结缓存进程，最合适的改造是？",
      options: [
        "改为常驻前台服务并一直显示通知",
        "用 WorkManager 表达周期任务与约束，恢复时做幂等补拉",
        "把心跳频率提高到每秒一次",
        "申请忽略电池优化并关闭所有后台限制",
      ],
      answer: 1,
      explanation:
        "周期任务应交给系统调度器表达约束，并在每次恢复时幂等补拉，避免依赖常驻与高频心跳；常驻前台服务成本高，也不是所有场景都合理。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "应用解冻后出现请求洪峰、接口连续超时，最可能的原因是？",
      options: [
        "冻结期间积压的心跳、补拉与重连同时发起",
        "应用被重新安装导致缓存失效",
        "uid 在解冻时被重新分配",
        "签名校验在解冻时重新执行",
      ],
      answer: 0,
      explanation:
        "冻结期间所有定时与网络任务停摆，解冻瞬间积压任务一起执行，形成请求洪峰。恢复逻辑应做抖动与合并，而不是把所有任务同时放出去。",
    },
  ],
  "pms-shared-uid": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "共享 uid 后，系统主要按什么判定权限与文件访问？",
      options: [
        "包名",
        "uid",
        "签名",
        "targetSdk",
      ],
      answer: 1,
      explanation:
        "内核与框架的权限检查最终落到 uid，文件属主也是 uid。包名只用于 PackageManager 记账，签名决定能否加入组，targetSdk 不改变身份。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "共享 uid 组内 A 包获得危险权限，B 包未申请，B 能否使用该能力？",
      options: [
        "不能，权限严格按包隔离",
        "能，权限检查按 uid 生效",
        "只有 B 在前台时能",
        "需要 B 重新签名后才能",
      ],
      answer: 1,
      explanation:
        "权限检查按 uid 解析，组内任一包被授予，整个 uid 都被认为拥有该权限，其他成员可以直接使用。这是共享 uid 最主要的权限放大效应。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "给已安装应用新增 sharedUserId 会发生什么？",
      options: [
        "系统自动迁移数据目录",
        "uid 变化导致安装被拒，只能卸载重装",
        "只影响下次开机，不影响本次安装",
        "两个包的数据目录自动合并",
      ],
      answer: 1,
      explanation:
        "sharedUserId 决定 uid，新增或移除都会改变 uid，系统按不可原地升级拒绝。数据不会自动迁移，卸载还会删除数据，必须自行设计迁移。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "共享 uid 后，两个包的数据目录会怎样？",
      options: [
        "合并成同一个路径",
        "仍按包名创建，但同 uid 可互相读写",
        "被清空后重新创建",
        "自动变成只读目录",
      ],
      answer: 1,
      explanation:
        "目录名仍按包名，变化在属主：多个目录属于同一个 uid，DAC 允许同 uid 进程互相访问，隔离边界从包退化为组。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "服务端只校验 Binder.getCallingUid 时，共享 uid 组的主要风险是？",
      options: [
        "无法区分组内是哪个应用发起的调用",
        "uid 可以被客户端任意伪造",
        "binder 调用不再经过 SELinux",
        "调用会被自动降权为普通应用",
      ],
      answer: 0,
      explanation:
        "uid 不能伪造，但在共享 uid 下它只代表整组，组内任意成员都能通过校验。需要包名、归属标签、签名令牌或 checkSignatures 补足归因。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "共享 uid 组内某应用导出组件只校验 uid，组内另一应用借此越权。最合理的修复是？",
      options: [
        "关闭导出，并加 signature 权限与调用方包名、签名校验",
        "提高 targetSdk 版本",
        "关闭 SELinux 后重启",
        "把两个包改成不同进程",
      ],
      answer: 0,
      explanation:
        "共享 uid 下 uid 校验等于没有区分度，必须把组件收回到签名权限之后，并校验调用方包名与证书；改 targetSdk、SELinux 或进程名都不能解决归因缺失。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "同 uid 的两个包配置相同 process 名后出现类冲突与资源错配，根本原因是？",
      options: [
        "它们共享进程与类加载器，资源归属首个创建的包",
        "系统禁止同 uid 的两个包同进程",
        "两个包的签名不一致",
        "uid 在启动时被重新分配",
      ],
      answer: 0,
      explanation:
        "同 uid 加相同 process 名会让组件跑在同一进程，共享类加载器与静态状态，资源与 Application 仍归属首个创建的包，于是出现类冲突与资源错配。",
    },
  ],
  "pms-role-manager": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "角色的本质是什么？",
      options: [
        "一条可以在设置页开关的运行时权限",
        "权限集合加默认身份与唯一持有者",
        "Settings.Secure 里的一个字符串",
        "一种 APK 签名方案",
      ],
      answer: 1,
      explanation:
        "角色把一组权限与一类默认应用身份打包，并绑定唯一持有者，授予与回收有生命周期；它比单条权限多了身份与资格校验。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "isRoleAvailable 返回 false 时，正确处理是？",
      options: [
        "仍然调用 createRequestRoleIntent 尝试",
        "认为设备不支持该角色，降级或隐藏入口",
        "用 pm grant 补齐权限绕过角色",
        "重启设备后重复请求",
      ],
      answer: 1,
      explanation:
        "角色可用性由设备配置决定，不可用时请求没有意义。应隐藏或降级相关功能，而不是绕过角色直接授权。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "角色授予为什么必须经过用户确认？",
      options: [
        "角色涉及默认应用身份，不能由应用静默自授",
        "权限数量太多，系统无法自动处理",
        "系统性能限制导致无法自动授予",
        "签名校验必须由用户触发",
      ],
      answer: 0,
      explanation:
        "角色决定默认短信、桌面等敏感身份，静默自授会被恶意应用利用。系统用角色界面让用户显式选择，应用只能发起请求。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "角色持有者被卸载后，系统通常会做什么？",
      options: [
        "保留角色但清空权限",
        "移除持有者、回收角色权限并提示重新选择",
        "自动把角色交给任意已安装应用",
        "把角色降级成普通运行时权限",
      ],
      answer: 1,
      explanation:
        "角色服务通过 PackageMonitor 感知卸载，移除持有者并回收由角色授予的权限，避免悬挂授权；不会自动指定新持有者。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "dumpsys role 显示角色为空，但 Settings.Secure 里旧默认值还在，说明什么？",
      options: [
        "角色服务工作正常",
        "兼容层与角色层不一致，迁移或写入未完成",
        "权限已经全部授予",
        "设备完全不支持角色",
      ],
      answer: 1,
      explanation:
        "旧键只服务迁移与兼容，可能落后于角色状态。功能判断应以角色为准，修复要触发一次角色重新授予或迁移，而不是继续改旧键。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "应用短信权限齐全，但默认短信仍不生效，最该检查什么？",
      options: [
        "是否持有 ROLE_SMS，以及资格组件是否齐全",
        "是否使用了 v4 签名方案",
        "SELinux 是否被关闭",
        "应用缓存是否被清理",
      ],
      answer: 0,
      explanation:
        "默认身份由角色决定，权限齐全不代表角色在手；资格组件缺失也会让请求被拒。应先看 isRoleHeld 与 dumpsys role。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "请求 ROLE_SMS 被系统界面直接拒绝，最可能的原因是？",
      options: [
        "缺少 SMS_DELIVER 广播或 ACTION_SENDTO 入口，qualifier 不满足",
        "用户在界面上点错了按钮",
        "设备当前没有网络连接",
        "应用没有在 manifest 里声明短信权限",
      ],
      answer: 0,
      explanation:
        "角色请求会校验申请者资格，短信角色要求声明接收 SMS_DELIVER 的广播与处理 ACTION_SENDTO 的入口；不满足时系统直接拒绝，而不是等用户确认。",
    },
  ],
  "pms-appops": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "权限与 AppOps 的分工是？",
      options: [
        "权限管本次操作，op 管应用资格",
        "权限管应用资格，op 管本次操作是否允许",
        "两者完全等价，可以互相替代",
        "op 只对系统应用生效",
      ],
      answer: 1,
      explanation:
        "权限是静态资格，op 是动态开关。危险权限背后的 op 默认由授权推导，特殊访问与隐私开关则直接改 op。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "op 的 default 模式意味着什么？",
      options: [
        "等同于允许",
        "等同于忽略",
        "交给平台策略按权限与开关解析",
        "只在开机时生效一次",
      ],
      answer: 2,
      explanation:
        "default 不是具体判定，而是交由策略解析，结果可能是允许、忽略或报错，取决于权限状态与特殊访问开关。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "checkOpNoThrow 与 noteOp 的区别是？",
      options: [
        "前者会记录一次使用",
        "后者查询并记录一次使用",
        "两者都只查询不记录",
        "前者只能由系统应用调用",
      ],
      answer: 1,
      explanation:
        "checkOpNoThrow 只查询模式，noteOp 查询并记录使用，供隐私面板与审计。长操作还要用 startOp 与 finishOp 成对包住。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "op 模式为 ignored 时，应用最可能看到什么？",
      options: [
        "抛出 SecurityException",
        "静默失败，返回空数据或黑帧",
        "进程被系统杀死",
        "权限被自动撤销",
      ],
      answer: 1,
      explanation:
        "ignored 是静默忽略，API 往往返回空结果、黑帧或失败而不抛异常；errored 才抛 SecurityException。这个差异是排障时最容易误判的地方。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "排查 op 相关问题时，正确的工具与顺序是？",
      options: [
        "先清应用数据再观察",
        "appops get 看模式，set 做对照实验，结束后 reset",
        "直接修改 packages.xml",
        "重刷系统镜像",
      ],
      answer: 1,
      explanation:
        "先用 appops get 与 dumpsys appops 确认模式，再用 set 做单点对照，最后必须 reset 还原，避免污染现场。清数据与改账本都会扩大破坏面。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "相机权限已授予，但预览黑屏，系统隐私开关被关闭。最合理的解释与修复是？",
      options: [
        "相机 op 为 ignored，应提示用户打开隐私开关并降级",
        "相机权限被撤销，应重新申请权限",
        "摄像头硬件损坏，应提示重启设备",
        "APK 签名不一致，应重新安装",
      ],
      answer: 0,
      explanation:
        "隐私开关改的是相机 op，权限页仍然显示已授予。op 为 ignored 时调用静默返回黑帧，应先解释开关再降级，而不是循环申请权限。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "前台定位正常、后台定位一直失败，最可能的原因是？",
      options: [
        "定位 op 为 foreground，后台按忽略处理",
        "应用只申请了前台定位权限",
        "GPS 硬件在后台被关闭",
        "网络定位服务未开启",
      ],
      answer: 0,
      explanation:
        "foreground 模式只在进程处于前台时允许，后台调用按忽略处理，表现为拿不到坐标。它与是否声明后台定位权限是两套独立的状态。",
    },
  ],
  "pms-permission-protection": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "protectionLevel 的基础级别与标志位是什么关系？",
      options: [
        "normal 与 dangerous 可以叠加，先自动授予再弹窗",
        "基础级别互斥，标志位按位或叠加",
        "signature 可以与 normal 叠加成混合级别",
        "privileged 属于基础级别之一",
      ],
      answer: 1,
      explanation:
        "normal、dangerous、signature 三选一，不能叠加；privileged、system 等是标志位，用按位或与基础级别组合，表达额外门槛。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "授予 privileged 权限需要满足什么？",
      options: [
        "只要把应用放在 priv-app 目录",
        "应用在 priv-app 目录，且权限在 etc/permissions 白名单中",
        "只要与平台同签名",
        "只要用户在设置页确认一次",
      ],
      answer: 1,
      explanation:
        "目录与白名单两条缺一不可。只放目录不加白名单，在 enforce 模式下会触发扫描异常，而不是悄悄少授一个权限。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "enforce 模式下 priv-app 申请了未列入白名单的 privileged 权限，会发生什么？",
      options: [
        "权限被静默跳过，应用正常运行",
        "扫描阶段抛异常，system_server 起不来",
        "系统自动把应用降级为普通应用",
        "权限被转成运行时权限并弹窗",
      ],
      answer: 1,
      explanation:
        "enforce 把白名单违规视为致命错误，扫描阶段抛异常导致开机循环；log 模式才只记录不阻断。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "system_fixed 权限的特点是？",
      options: [
        "用户可以随时在设置页撤销",
        "应用与设置页都撤不掉，需要特权调用或换镜像",
        "只在每次开机时重新授予",
        "等同于 normal 级别",
      ],
      answer: 1,
      explanation:
        "system_fixed 与 policy_fixed 表示由系统镜像或设备策略固定，普通撤销无效。它们与危险权限的普通授予状态不同，排障时要看 flags。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "只给本公司几个应用使用的自定义权限，最合适的级别是？",
      options: [
        "normal",
        "dangerous",
        "signature",
        "development",
      ],
      answer: 2,
      explanation:
        "signature 只授予同证书应用，匹配同一信任域内的私有接口；normal 对所有人开放，dangerous 需要用户授权且可被撤销。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 5,
      q: "priv-app 新增权限后 user 版本开机循环，日志出现 privapp 违规。正确的修复是？",
      options: [
        "把 ro.control_privapp_permissions 改成 log",
        "在对应分区 etc/permissions 补齐白名单，并确认每项权限必要",
        "清空 /data 后重启",
        "把应用从 priv-app 卸载",
      ],
      answer: 1,
      explanation:
        "根因是白名单缺失，补白名单并确认权限必要性才是修复。改控制属性会关闭对全部 priv-app 的校验，掩盖其他越权并留下安全缺口。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "signatureOrSystem 的等价写法是？",
      options: [
        "normal|privileged",
        "signature|privileged 或 signature|system",
        "dangerous|system",
        "signature|development",
      ],
      answer: 1,
      explanation:
        "signatureOrSystem 表示同签名或系统镜像应用均可获得，新代码应拆成 signature 与 system 或 privileged 的明确组合，避免语义含糊。",
    },
  ],
};

export const FRAMEWORK_PLUS2_PMS_A_CAPSTONES = {
  "pms-settings-xml": {
    title: "场景：OTA 后权限与登录态一起消失",
    scenario:
      "一次整包 OTA 后，多个应用反馈需要重新授权相机与定位，部分应用打开就提示无法读写数据目录。日志显示开机时包设置解析失败并走了重建流程，packages.xml 的体积明显小于升级前，备份文件也存在但时间更早。用户还提到桌面图标顺序乱了，工作资料里的应用全部消失。请判断这次事故的破坏范围、恢复顺序，以及在下次 OTA 前应该补哪些校验。",
    questions: [
      {
        q: "最能说明事故来自账本损坏而不是单个应用问题的证据是？",
        options: [
          "多个应用同时丢失授权，且日志显示包设置重建",
          "只有一个应用启动崩溃",
          "用户自己在设置页撤销过权限",
          "桌面图标顺序发生变化",
        ],
        answer: 0,
        explanation:
          "多应用同时丢授权并伴随重建日志，指向共享的持久化账本，而不是某个应用的代码问题。图标顺序与工作资料消失是同一事故的旁证。",
      },
      {
        q: "恢复时最稳妥的顺序是？",
        options: [
          "直接删除 packages.xml 让系统重新扫描",
          "停机备份 /data/system，比对正式文件与备份，恢复完整副本后再验证",
          "让每个用户逐个重新授权",
          "清空工作资料后重新登录",
        ],
        answer: 1,
        explanation:
          "先保住现场再恢复，才能避免二次破坏。备份文件可能与正式文件同样损坏，恢复前要确认结构完整，再验证授权、组件状态与数据目录归属。",
      },
      {
        q: "为避免再次发生，最有效的预防措施是？",
        options: [
          "关闭运行时权限，全部改为安装期授予",
          "在 OTA 前后校验账本完整性与备份可读性，并纳入开机自检",
          "禁止使用多用户与工作资料",
          "提高所有应用的 targetSdk",
        ],
        answer: 1,
        explanation:
          "账本损坏的根因是写入与升级窗口，预防应放在完整性与可恢复性校验上。关闭权限或禁用多用户都是牺牲功能，不能解决问题。",
      },
    ],
  },
  "pms-package-freezer": {
    title: "场景：夜间同步连续三天没有执行",
    scenario:
      "一款阅读应用依赖每两小时一次的增量同步。用户反馈夜间锁屏后同步停了，早上打开应用才补上；服务端显示设备连接仍在但长时间没有心跳，判定为离线。进程列表里应用一直存活，CPU 占用接近零，白天一切正常。厂商说这是正常的省电行为，应用团队怀疑是自己的 Job 配置写错。请判断最可能的机制，并给出验证与改造方案。",
    questions: [
      {
        q: "最先应该收集哪组证据？",
        options: [
          "应用崩溃日志与 ANR 记录",
          "dumpsys activity 的 frozen 状态、cgroup.freeze 与 cached_apps_freezer 设置",
          "电池容量与充电次数",
          "服务端出口 IP 的归属地",
        ],
        answer: 1,
        explanation:
          "进程存活但 CPU 为零、心跳中断，符合冻结特征。进程状态、cgroup 开关与全局策略三项一起看，才能把冻结与普通调度延迟区分开。",
      },
      {
        q: "如果确认是缓存进程冻结，最合理的改造是？",
        options: [
          "把心跳频率提高到每秒一次",
          "用 WorkManager 周期任务与约束，恢复时做幂等补拉",
          "申请忽略电池优化并关闭所有后台限制",
          "改为常驻前台服务但不显示通知",
        ],
        answer: 1,
        explanation:
          "冻结是系统按 adj 的正常行为，应用应把周期工作交给调度器并在恢复时补拉。提高心跳无法对抗冻结，隐藏通知的前台服务也不合规。",
      },
      {
        q: "验证改造是否有效，应该看什么？",
        options: [
          "只看应用进程是否一直存活",
          "对比冻结时长、任务实际执行时间与补拉数据是否完整",
          "只看 CPU 占用是否为零",
          "只看用户第二天是否打开过应用",
        ],
        answer: 1,
        explanation:
          "冻结下进程本来就会存活，存活不能证明任务执行。应看任务实际执行时间与补拉完整性，确认在允许的调度窗口内数据仍然一致。",
      },
    ],
  },
  "pms-shared-uid": {
    title: "场景：套件拆分引发的升级事故",
    scenario:
      "某厂商把历史套件从共享 uid 拆成独立应用，新版本去掉 sharedUserId 并更换包名，希望通过应用商店覆盖安装完成迁移。灰度后发现老用户无法升级，部分已升级用户读不到旧数据，客服收到的错误集中在安装失败与数据目录权限。团队有人提议把 sharedUserId 加回去先救急，再慢慢迁移。请判断升级失败的原因、数据迁移的正确路径，以及加回去的风险。",
    questions: [
      {
        q: "老用户无法覆盖升级的最可能原因是？",
        options: [
          "新包 uid 变化，系统按不可原地升级拒绝",
          "新包没有使用 v2 签名",
          "设备剩余存储不足",
          "新包的 targetSdk 太高",
        ],
        answer: 0,
        explanation:
          "去掉 sharedUserId 会改变 uid，系统返回 UID_CHANGED 一类失败。换包名后更不可能覆盖安装，只能走新装与迁移路径。",
      },
      {
        q: "数据迁移的正确做法是？",
        options: [
          "让新包直接读取旧包的私有目录",
          "通过旧包导出的迁移接口或 provider 双写，切流后再卸载旧包",
          "先删除旧包数据再安装新包",
          "把旧包改成 debuggable 后复制数据",
        ],
        answer: 1,
        explanation:
          "跨 uid 不能直接读私有目录，必须由旧包提供受控的迁移出口，双写并切流后再卸载。直接删数据或改 debuggable 都会破坏现场与安全边界。",
      },
      {
        q: "把 sharedUserId 加回去救急的主要风险是？",
        options: [
          "会再次改变 uid，升级仍然失败，还会恢复共享权限与数据边界",
          "会显著降低应用启动速度",
          "会触发 SELinux 强制崩溃",
          "会让 APK 签名立即失效",
        ],
        answer: 0,
        explanation:
          "加回去同样改变 uid，无法解决升级问题，还会让已经拆开的成员重新共享权限与数据，扩大攻击面。救急应停在旧版本，而不是反复改身份。",
      },
    ],
  },
  "pms-role-manager": {
    title: "场景：默认短信应用反复被抢",
    scenario:
      "一款第三方短信应用在部分机型上无法保持默认身份：用户刚在系统界面里选中它，过一段时间默认短信又回到系统应用；另一些机型上请求角色的界面根本打不开。应用已经声明了 SMS_DELIVER 广播与 ACTION_SENDTO 入口，短信权限也都在。日志显示角色请求返回取消，但用户坚持自己点了确认。请判断问题出在角色资格、迁移兼容层还是厂商定制，并给出排查与产品降级方案。",
    questions: [
      {
        q: "角色请求返回取消，最应该先核对什么？",
        options: [
          "用户是否真的完成选择，以及请求是否在正确的用户与 Activity 上发起",
          "应用是否申请了多余的权限",
          "设备电量是否充足",
          "网络是否连接到服务器",
        ],
        answer: 0,
        explanation:
          "结果码取决于系统界面与用户操作，用户取消、界面被拦截或请求发在错误用户上都会返回取消。先确认交互链路，再怀疑权限与兼容层。",
      },
      {
        q: "权限齐全但默认身份被系统应用抢回，最可能的原因是？",
        options: [
          "角色被系统重新授予，或旧 Settings 键迁移覆盖了当前持有者",
          "应用签名在运行期损坏",
          "SIM 卡被拔出",
          "通知权限没有开启",
        ],
        answer: 0,
        explanation:
          "默认身份的真相在角色层，旧 Settings 键只服务迁移。系统重新授予或迁移覆盖都会让角色易主，应看 dumpsys role 的持有者与请求记录。",
      },
      {
        q: "机型上角色界面打不开，产品上最合理的降级是？",
        options: [
          "隐藏设置默认短信的入口，并提示设备不支持",
          "用 pm grant 强行补齐短信权限",
          "引导用户停用系统短信应用",
          "让用户反复重启直到界面出现",
        ],
        answer: 0,
        explanation:
          "角色不可用时请求没有意义，应隐藏入口并说明原因，避免用户反复尝试。pm grant 拼不出默认身份，停用系统应用也会破坏设备基本功能。",
      },
    ],
  },
  "pms-appops": {
    title: "场景：相机黑屏与定位空白",
    scenario:
      "视频会议应用在部分设备上出现两类问题：进入会议后本地预览黑屏，但远端能听到声音；共享位置时一直拿不到坐标。权限页显示相机与定位均已允许，应用也没有崩溃日志。客服发现出问题的用户大多在前一天使用过系统的隐私开关，或者在电池设置里限制了后台行为。开发同学怀疑是相机硬件兼容性与定位 SDK 的问题，准备加大量日志与重试。请判断真正的拦截点，并设计验证与用户提示。",
    questions: [
      {
        q: "最可能同时解释两个现象的机制是？",
        options: [
          "AppOps 的相机与定位 op 被设为 ignored",
          "相机与 GPS 硬件同时损坏",
          "运行时权限被系统静默撤销",
          "APK 签名与设备不匹配",
        ],
        answer: 0,
        explanation:
          "隐私开关改的是 op 而不是权限，权限页仍显示允许，调用则静默返回黑帧与空坐标。两个现象同时出现，指向共享的 op 判定层。",
      },
      {
        q: "验证时最合适的操作是？",
        options: [
          "直接改应用代码，加入更多重试",
          "appops get 查看模式，set 成 allow 做对照，复现后 reset",
          "清除应用数据后重新登录",
          "重装系统镜像",
        ],
        answer: 1,
        explanation:
          "用 get 确认模式、set 做单点对照、reset 还原现场，能快速证明或排除 op 拦截。清数据与重装会破坏现场且无法定位。",
      },
      {
        q: "产品上最合理的处理是？",
        options: [
          "把失败当成硬件问题，提示用户重启设备",
          "检测 op 模式，向用户解释隐私开关并提供跳转与降级",
          "循环申请相机与定位权限直到成功",
          "忽略失败，保持黑屏界面",
        ],
        answer: 1,
        explanation:
          "op 被关闭时申请权限没有意义，应解释原因并提供系统设置入口与音频-only 等降级路径。重启与循环申请都无法恢复被用户关闭的开关。",
      },
    ],
  },
  "pms-permission-protection": {
    title: "场景：priv-app 上线后的开机循环",
    scenario:
      "一款预置到 system/priv-app 的系统服务在 user 版本上开机循环，logcat 里反复出现该包申请 privileged 权限但未在白名单中的记录，eng 版本却一切正常。开发者尝试把 ro.control_privapp_permissions 改成 log 后能开机，于是准备把这个属性写进量产配置。该服务确实需要 WRITE_SECURE_SETTINGS 与一个自定义的 signature|privileged 权限。请判断根因、正确的修复方式，以及为什么改属性不可接受。",
    questions: [
      {
        q: "eng 正常、user 循环的直接原因是？",
        options: [
          "user 版本默认 enforce，白名单缺失被视为致命错误",
          "user 版本没有启用 SELinux",
          "eng 版本使用了不同的签名",
          "user 版本不支持 priv-app",
        ],
        answer: 0,
        explanation:
          "两个版本的控制属性默认值不同，user 默认 enforce，扫描阶段直接抛异常。eng 常见 log 模式，所以只记录不阻断，表现为一切正常。",
      },
      {
        q: "正确的修复方式是？",
        options: [
          "把控制属性改成 log 并写进量产配置",
          "在对应分区 etc/permissions 补齐白名单，并确认每项权限必要",
          "把应用从 priv-app 移到 data 分区",
          "删掉自定义的 signature|privileged 权限",
        ],
        answer: 1,
        explanation:
          "根因是白名单缺失，补白名单并审视权限必要性才是修复。移到 data 分区会失去 privileged 资格，删权限则破坏功能设计。",
      },
      {
        q: "为什么不能把控制属性改成 log？",
        options: [
          "会降低系统启动速度",
          "会关闭对全部 priv-app 的校验，掩盖其他越权并留下安全缺口",
          "会导致所有应用签名失效",
          "会禁止安装任何第三方应用",
        ],
        answer: 1,
        explanation:
          "该属性是全局开关，改成 log 会让所有 priv-app 的白名单违规只记录不阻断，越权与配置错误被隐藏。量产必须保持 enforce，用白名单解决问题。",
      },
    ],
  },
};
