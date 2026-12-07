// Native Atlas · Android 客户端工程（domainId: android-app）· 平台能力进阶
// 六个专题：通知渠道、前台服务类型、定位权限、传感器批处理、音频焦点闪避、媒体会话。
// 写法与 android-app.js、android-app-plus.js 一致：先讲系统机制，再讲取舍与失败模式，最后给可观测性与面试追问。
// 代码片段为示意，省略 import 与部分样板代码；全部使用普通字符串书写，避免模板字面量。

export const ANDROID_APP_PLUS2_E_TOPICS = [
  {
    id: "notification-channels",
    domainId: "android-app",
    module: "平台能力",
    title: "通知渠道：重要性定型、分组语义与可达性边界",
    subtitle: "渠道是应用与用户之间的打扰契约，创建即定型，之后只能被用户改写。",
    minutes: 38,
    difficulty: 2,
    tags: ["NotificationChannel", "IMPORTANCE", "渠道组", "POST_NOTIFICATIONS", "气泡"],
    keyPoints: [
      "渠道的重要性、声音、震动与亮屏行为在首次创建时定型，之后只有名称与描述可更新",
      "用户对渠道的修改优先级最高，应用读到的就是改后的值，代码无法覆盖",
      "渠道组只影响设置页归组，通知折叠由 setGroup 与 summary 决定，两者不是一回事",
      "会话渠道与气泡需要 shortcut 与 channel 双重配置，用户偏好会二次否决",
      "权限、渠道静音、勿扰、前台状态与限流共同决定可达性，notify 成功不等于用户看到",
    ],
    sections: [
      {
        type: "p",
        text: "通知的展示是 system_server 代理的一次 UI 操作：应用把标题、内容、图标与跳转意图交给系统，SystemUI 决定怎么排版、何时打扰。Android 8.0 把重要性、声音、震动这些行为从单条通知上移到了渠道，由用户长期掌控；Android 13 又把通知权限变成运行时权限。于是「我发了通知」和「用户收到通知」之间隔着渠道、权限、勿扰、前台状态与频率限制五道关。把通知当成需要用户授权的产品能力，而不是一次 API 调用，设计时就会先决定打扰等级与渠道数量，而不是在每个页面随手发一条。渠道还是系统设置页里唯一能被用户长期编辑的对象，它的命名与描述本身就是产品文案的一部分：叫「订单状态」用户知道该不该开，叫「推送通道二」只会被整条关掉。这条链路上任何一层没对齐，用户看到的结果都是同一句「没收到」。",
      },
      {
        type: "h",
        text: "渠道在创建时定型",
      },
      {
        type: "p",
        text: "渠道的 importance 决定声音、震动、横幅、锁屏与角标的上限。渠道创建后再用更高的 importance 调用 createNotificationChannel 不会生效，只有名称与描述会被更新；setSound、enableVibration、setShowBadge 同理只在首次创建时生效。这意味着把 LOW 改成 HIGH 只能新建渠道 id，而新建渠道会在设置页多出一项，用户会看到两个语义相近的开关。正确做法是上线前把渠道规划成稳定的产品契约：交易、社交、系统、后台任务各一条，而不是每个页面一条。渠道 id 要写进常量并纳入版本管理，改名等于新建，老渠道会变成无人维护的僵尸项。声音要显式绑定 AudioAttributes，否则会跟随铃声或媒体音量，出现通知声从扬声器外放的投诉；震动与亮灯也应在首次创建时一次配好，避免后期反复试探。如果业务确实需要从静默升级为响铃，正确路径是新增一条渠道并在应用内引导用户开启，而不是指望系统放行；系统只会把创建时的建议值交给用户，不会替应用做第二次推荐。",
      },
      {
        type: "code",
        title: "创建渠道组与渠道，并在发送前检查双重闸门",
        language: "kotlin",
        code: "private const val CHANNEL_ORDERS = \"orders_v2\"\n\nprivate fun ensureChannel(context: Context) {\n    val manager = context.getSystemService(NotificationManager::class.java)\n    manager.createNotificationChannelGroup(\n        NotificationChannelGroup(\"trade\", \"交易与订单\"),\n    )\n    val channel = NotificationChannel(\n        CHANNEL_ORDERS,\n        \"订单状态\",\n        NotificationManager.IMPORTANCE_DEFAULT,\n    ).apply {\n        group = \"trade\"\n        description = \"支付、发货与签收提醒\"\n        setShowBadge(true)\n        enableVibration(true)\n        setSound(\n            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION),\n            AudioAttributes.Builder()\n                .setUsage(AudioAttributes.USAGE_NOTIFICATION)\n                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)\n                .build(),\n        )\n    }\n    manager.createNotificationChannel(channel)\n}\n\nprivate fun canPost(context: Context, channelId: String): Boolean {\n    val manager = context.getSystemService(NotificationManager::class.java)\n    val channel = manager.getNotificationChannel(channelId) ?: return false\n    return manager.areNotificationsEnabled() &&\n        channel.importance != NotificationManager.IMPORTANCE_NONE\n}",
      },
      {
        type: "p",
        text: "重要性等级不是线性音量。HIGH 才有横幅与浮层，DEFAULT 有声音但不浮层，LOW 无声音只进抽屉，MIN 折叠且不打扰，NONE 等于用户关闭。订单类通知用 DEFAULT 通常就够，滥用 HIGH 会让用户整条关掉。setOnlyAlertOnce 让同一 id 的更新只在首次响铃，适合进度类通知；setSilent 在部分版本等价于低优先级，不要用它伪装重要通知。渠道被用户改成静音后 importance 会变成 NONE 或 LOW，应用读到的就是改后的值，应据此停止发送或降级到应用内提醒，而不是继续发。渠道还会影响气泡、直答与角标这些入口是否存在，配置前先想清楚这条渠道要不要承载交互，而不是事后补样式。同一条渠道内的不同通知可以各自 setSilent 与 setOnlyAlertOnce，但声音与震动通道仍是渠道级别，单条设置只能更安静、不能更吵。",
      },
      {
        type: "h",
        text: "渠道组、通知分组与会话",
      },
      {
        type: "table",
        headers: ["概念", "作用域", "用户可见结果"],
        rows: [
          ["渠道 channel", "单条打扰配置", "设置页一行，独立开关与声音"],
          ["渠道组 channelGroup", "设置页归组", "折叠展示，不改变打扰行为"],
          ["通知分组 setGroup", "通知抽屉内折叠", "同 key 的通知堆叠，summary 做头部"],
          ["会话渠道 conversation", "对话类通知", "可进入气泡与对话分区"],
          ["气泡 bubble", "快捷入口", "需用户允许，受权限与前台状态约束"],
        ],
      },
      {
        type: "p",
        text: "渠道组只是设置页的目录，不会把组内渠道合并打扰，也不影响通知抽屉里的折叠。真正决定折叠的是 setGroup 与 setGroupSummary：同一 group key 的子通知会堆在一起，summary 负责标题与摘要；缺了 summary，系统可能自动生成一个样式不可控的头；summary 的文案要能概括组内最新状态，否则用户展开前只能看到一条没有信息量的标题，子通知过多还会被系统截断。会话渠道要用 setConversationId 绑定 shortcut id，系统据此识别为对话，才允许进入气泡与对话分区。气泡还要求 shortcut 声明 long-lived 与 person，用户未允许时 setBubbleMetadata 不报错但不展示。直答需要 RemoteInput 加 action，回复后必须用 MessagingStyle 追加一条消息，否则用户看不到自己发的内容。这些样式都受渠道能力约束：渠道被静音后，气泡与直答入口会一起消失。",
      },
      {
        type: "h",
        text: "可达性边界与失败模式",
      },
      {
        type: "callout",
        tone: "warn",
        title: "notify 不报错不等于送达",
        text: "权限被拒、渠道被关、勿扰生效或触发限流时，notify 大多静默失败。业务侧把 notify 当送达凭证，订单状态就会永远不推进。发送前检查 areNotificationsEnabled 与渠道 importance，并把结果上报成可观测指标。",
      },
      {
        type: "p",
        text: "可达性要按层排查。第一层是权限：Android 13 的 POST_NOTIFICATIONS 被拒后普通通知不展示，但前台服务通知仍会出现在任务管理器。第二层是渠道：用户可以把某条渠道静音，应用读到 IMPORTANCE_NONE 就应停止发送或改走应用内提醒。第三层是勿扰与前台状态：应用在前台时系统通常不弹横幅，只更新界面；勿扰会压掉声音与横幅，但通知仍进抽屉。第四层是频率：NotificationManagerService 对每个应用限流，短时间大量通知会被丢弃或合并，阈值随版本变化，不能写死。线上观测要把未发送、被权限拦截、被渠道拦截、被系统丢弃分开计数，否则到达率下降时无法定位到具体一层。还有一层容易漏掉的是应用内开关：服务端做了频控、客户端仍按旧逻辑计数，两端判断不一致，用户就会收到重复提醒或完全收不到。把最终是否发送的决策收敛到一处，并记录拒绝原因，比在每一层各写一份判断更可靠。",
      },
      {
        type: "list",
        items: [
          "通知不展示：先查 POST_NOTIFICATIONS，再查渠道 importance 是否为 NONE",
          "没有声音：确认渠道声音未被用户改动，AudioAttributes 的 usage 是否正确",
          "点击打开旧页面：检查 PendingIntent 的 requestCode 与 FLAG_UPDATE_CURRENT",
          "通知不折叠：确认 summary 设置了 setGroupSummary 且 group key 一致",
          "气泡不出现：确认会话渠道绑定 shortcut，且用户允许气泡、应用在前台",
        ],
      },
    ],
    interview: [
      {
        q: "渠道创建后 importance 不能调高，历史上配置错了怎么补救？",
        a: "只能新建一个渠道 id，把新通知发到新渠道，同时在设置页把旧渠道改名标注为旧版并停止使用。迁移期两条渠道并存，用开关与灰度控制切换比例，观察到达率与卸载率。不要反复删除重建来试探，系统会保留被删渠道的设置，用户也会看到一堆重复条目。渠道规划应该在上线前一次做对，而不是靠发版修补。",
        level: "高频",
      },
      {
        q: "用户反馈没收到通知，你会怎么分层排查？",
        a: "先看权限是否授予、渠道是否被静音，再看发送时应用是否在前台、是否处于勿扰，最后看是否触发系统限流或被业务开关拦住。每一层都有可读状态，可以写进诊断页或日志。只回一句服务器已发送无法定位问题，必须能区分未发送、被权限拦、被渠道拦与被系统丢弃。",
        level: "高频",
      },
      {
        q: "setGroup 与渠道组都能把通知归到一起，区别是什么？",
        a: "渠道组是设置页的目录，只影响用户看到的分组结构，不改变打扰行为；setGroup 是通知抽屉里的折叠，同一个 key 的子通知堆叠显示，summary 负责组头。两者可以配合但不能互相替代：渠道组里的两条渠道，通知不会因为同组而自动折叠；同一 group key 的通知，也不会因为在不同渠道而合并打扰策略。",
        level: "进阶",
      },
      {
        q: "会话渠道与气泡需要满足哪些条件？",
        a: "需要为对话创建 shortcut 并在渠道上 setConversationId，通知使用 MessagingStyle，且渠道 importance 不能被设为 NONE。气泡还要求 shortcut 声明 long-lived 与 person，用户首次使用时要允许气泡，应用处于前台或有豁免。任一条件不满足，setBubbleMetadata 都不会报错，但气泡不会出现，所以要逐项验证而不是只看代码有没有调用。",
        level: "进阶",
      },
      {
        q: "NotificationManagerService 如何限制通知频率与打扰？",
        a: "系统按包统计通知速率，短时间超量会被丢弃或合并，具体阈值随版本调整；同时结合渠道重要性、勿扰、应用是否前台与用户最近交互决定是否响铃。长时间未使用的渠道还会被降级提示。应用侧能做的是合并更新、使用 setOnlyAlertOnce、合理分组，而不是尝试绕过限制。观测到达率时要把系统丢弃与应用未发送分开统计。",
        level: "系统",
      },
      {
        q: "渠道设置持久化在哪里？删除重建为什么不能重置用户选择？",
        a: "渠道记录由 NotificationManagerService 持久化到系统分区的策略文件，删除只是打上标记，同名渠道重建时会沿用旧记录与用户设置。这是有意设计：否则应用只要删掉渠道再建一次，就能绕过用户设置的静音与重要性。因此把删渠道当成重置手段不仅无效，还会在设置页留下痕迹，正确做法是新建 id 并引导用户重新选择。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "渠道已存在且被用户设为静音，应用再次用更高 importance 创建同名渠道，结果是？",
        options: [
          "重要性被提升到新值",
          "重要性保持不变，只有名称与描述可能更新",
          "渠道被删除后重建",
          "抛出 IllegalStateException",
        ],
        answer: 1,
        explanation: "渠道行为由用户掌控，创建后不能调高重要性；需要新行为只能新建渠道 id。",
      },
      {
        q: "渠道组 NotificationChannelGroup 的实际作用是？",
        options: [
          "把组内通知在抽屉里折叠成一组",
          "统一组内渠道的重要性",
          "在设置页把渠道归到同一个目录下展示",
          "自动为组内通知生成 summary",
        ],
        answer: 2,
        explanation: "渠道组只影响设置页结构，折叠由 setGroup 与 summary 决定，打扰策略仍按渠道独立生效。",
      },
      {
        q: "发送前检查发现目标渠道 importance 为 NONE，正确做法是？",
        options: [
          "照常发送，系统会恢复默认重要性",
          "改用另一条渠道绕过用户的关闭",
          "停止发送并降级到应用内提醒，同时提供设置入口",
          "把通知改成前台服务通知强制展示",
        ],
        answer: 2,
        explanation: "NONE 表示用户主动关闭了该渠道，继续发送只会静默失败；应尊重选择并给出可恢复的降级路径。",
      },
    ],
  },
  {
    id: "foreground-service-types",
    domainId: "android-app",
    module: "平台能力",
    title: "前台服务类型：类型声明、前置条件与时限",
    subtitle: "前台服务是「用户知情的前台运行」，类型决定它能做什么、能活多久。",
    minutes: 42,
    difficulty: 3,
    tags: ["foregroundServiceType", "startForeground", "dataSync", "shortService", "后台启动限制"],
    keyPoints: [
      "Android 14 起 manifest 必须声明 foregroundServiceType，运行时类型只能是已声明集合的子集",
      "每个类型都有前置条件，权限或可见状态缺失时 startForeground 直接抛异常",
      "Android 12 起后台启动前台服务受限制，只有用户可见操作、高优先级消息等豁免场景可启动",
      "shortService 约三分钟，dataSync 在 Android 15 有六小时每二十四小时的累计上限",
      "前台服务仍会被 LMK 与厂商省电策略终止，长任务优先 WorkManager 或用户触发",
    ],
    sections: [
      {
        type: "p",
        text: "前台服务不是后台任务的万能通行证，而是应用把「我正在为用户做事」明示出来，换取一段不被随意回收的运行时间。Android 14 把类型从可选变成强制：manifest 声明、运行时匹配、前置条件检查，三层任何一层不满足都会在启动时抛异常。Android 15 又给 dataSync 与 mediaProcessing 加了累计时限，超时回调里不主动停止就会崩。理解类型、权限与时限这三件事，才能判断一个后台任务到底该用前台服务、WorkManager，还是等用户主动触发。很多团队把「以前能用」当成设计依据，结果每次 targetSdk 升级都要重写一遍后台逻辑。类型、权限、时限三者是乘法关系：类型对但权限缺，启动失败；权限齐但类型越界，同样失败；都满足但超过时限，仍然会被停。",
      },
      {
        type: "h",
        text: "类型是能力声明，不是标签",
      },
      {
        type: "p",
        text: "foregroundServiceType 是位掩码，可以同时声明多个类型，但 startForeground 传入的类型必须是 manifest 的子集，否则抛 IllegalArgumentException；Android 14 起完全不声明会抛 MissingForegroundServiceTypeException。类型决定三件事：需要哪些运行时权限、能否在后台启动、是否受时限约束。location 需要定位权限，camera 需要 CAMERA 且应用可见，microphone 需要 RECORD_AUDIO，connectedDevice 按设备类型需要蓝牙或 USB 权限，mediaProjection 要先拿到用户授权。类型选错通常不会立刻报错，而是在用户撤销权限或系统校验时崩溃，所以类型必须和实际行为严格对应，不能用 specialUse 给所有场景兜底。声明多个类型时，系统按调用的类型分别校验；同一个服务在不同流程里用不同类型，等于在不同时间申请不同能力，代码上要显式分支，不能共用一个常量。",
      },
      {
        type: "table",
        headers: ["类型", "前置条件", "典型用途", "主要限制"],
        rows: [
          ["location", "定位权限，后台时另需后台定位", "导航、运动轨迹", "后台启动受限"],
          ["camera", "CAMERA 且应用可见", "行车记录、扫码", "不可从后台启动"],
          ["microphone", "RECORD_AUDIO", "录音、语音通话", "后台麦克风受静音策略影响"],
          ["dataSync", "无特殊权限", "上传、周期同步", "Android 15 累计六小时每二十四小时"],
          ["mediaPlayback", "无特殊权限", "音乐、播客", "暂停后应降级或停止"],
          ["shortService", "无特殊权限", "一次性短任务", "约三分钟，不可续期"],
        ],
      },
      {
        type: "code",
        title: "按声明类型启动前台服务并处理超时回调",
        language: "kotlin",
        code: "class UploadService : Service() {\n\n    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)\n\n    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {\n        val type = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC\n        ServiceCompat.startForeground(\n            this,\n            NOTIFICATION_ID,\n            buildProgressNotification(),\n            type,\n        )\n        scope.launch {\n            runCatching { uploader.upload() }\n            stopForeground(STOP_FOREGROUND_REMOVE)\n            stopSelf(startId)\n        }\n        return START_NOT_STICKY\n    }\n\n    override fun onTimeout(startId: Int, fgsType: Int) {\n        // 累计时限耗尽后系统回调，必须主动停止，否则抛异常\n        stopForeground(STOP_FOREGROUND_REMOVE)\n        stopSelf(startId)\n    }\n\n    override fun onDestroy() {\n        scope.cancel()\n        super.onDestroy()\n    }\n}",
      },
      {
        type: "p",
        text: "startForeground 必须在服务创建后的很短时间内调用，超时会被判定为 ANR 或直接杀进程；正确位置是 onCreate 末尾或 onStartCommand 最前面，先让服务合法，再做网络与磁盘初始化。通知要提供停止动作，用户点停止必须真正 stopSelf，而不是只 cancel 通知。Android 14 还要求声明用途，Google Play 会审核 FOREGROUND_SERVICE 权限与类型是否匹配，滥用 specialUse 可能被拒。同一个通知 id 重复调用是更新而不是新建，用不同 id 会产生多条常驻通知，属于骚扰。ServiceCompat.startForeground 会按版本做兼容，应优先使用，而不是直接调 Service.startForeground。前台服务通知默认不可滑动清除，用户可以在任务管理器里停止整个应用，所以通知文案要写清楚正在做什么、大概还要多久；Android 13 起用户还能从通知抽屉进入活跃应用列表直接停止前台服务，应用必须响应这种停止，而不是过几秒又把它拉起来。",
      },
      {
        type: "h",
        text: "后台启动限制与豁免",
      },
      {
        type: "p",
        text: "Android 12 起，从后台启动前台服务会抛 ForegroundServiceStartNotAllowedException。允许的来源包括应用可见、用户最近交互（通知 action、快捷方式、小组件）、高优先级 FCM、精确闹钟、部分开机广播与设备管理员豁免。高优先级 FCM 是最常用的通道，但每个应用有配额，滥用会被降级成普通消息，反而失去豁免。开机广播只放行少数与设备连接、远程消息相关的类型，dataSync、camera、mediaPlayback、microphone 从开机启动会被拒绝。最稳的启动来源始终是用户可见操作：用户点了「开始导出」，应用就有充分理由进入前台。设计后台任务时先问「用户此刻是否知道它在跑」，答案是否定就不要用前台服务。另一个常见误区是把前台服务当保活手段：从后台定时拉起、互相唤醒、在通知里藏入口，这些做法在 Android 12 以上会直接被拒，应用商店审核也会判定为滥用。判断标准不是「能不能启动」，而是「用户是否预期它现在运行」。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别把长任务塞进 shortService",
        text: "shortService 约三分钟且不能续期，超时后系统回调 onTimeout 并要求停止。用它做上传或模型下载，弱网下几乎必然失败。长任务应改用 WorkManager 的加急任务或用户可见的 dataSync 前台服务，并提供进度与取消入口。",
      },
      {
        type: "h",
        text: "时限、超时回调与迁移",
      },
      {
        type: "p",
        text: "Android 15 给 dataSync 与 mediaProcessing 设了六小时每二十四小时的累计上限，从服务进入前台开始计时，多次启动会累加；耗尽后系统在主线程调用 onTimeout，应用必须停止，否则抛 ForegroundServiceDidNotStopInTimeException。mediaProcessing 适合转码、导出，超时后应把剩余工作转成 WorkManager 任务并保留断点；dataSync 适合小时级同步，不适合常驻推送或长连接。前台服务也不是免死金牌：LMK 仍按 adj 回收，厂商省电策略可能直接冻结进程，Doze 下网络同样受限，所以服务内部要处理失败重试与断点续传，而不是假设一直在线。迁移到 WorkManager 时要注意加急任务的配额：每个应用同时只能有一个加急任务在跑，配额按天刷新，把整批上传都改成加急等于一次用完。合理做法是前台服务只处理用户当下等待的那一批，其余分片交给普通任务，失败后按指数退避重试。",
      },
      {
        type: "list",
        items: [
          "启动即崩：核对 manifest 类型声明与 startForeground 传入类型是否一致",
          "SecurityException：检查类型对应的运行时权限是否已授予",
          "后台启动被拒：确认触发来源是否属于豁免场景",
          "通知不消失：确认 stopForeground 与 stopSelf 成对调用",
          "Android 15 被杀：检查 onTimeout 是否实现并真正停止服务",
        ],
      },
    ],
    interview: [
      {
        q: "为什么 Android 14 要强制声明前台服务类型？",
        a: "类型让系统知道服务在用什么敏感能力，从而检查对应权限、限制后台启动并施加时限，也让用户和应用商店能判断用途是否合理。声明与运行时匹配是两层校验，缺失或越界都会抛异常。对开发者来说，类型把「后台任务」拆成了有明确边界的场景，避免一个服务什么都干。",
        level: "高频",
      },
      {
        q: "startForeground 的调用时机为什么重要？晚调用会怎样？",
        a: "系统给服务一个很短的窗口完成前台化，超时会认为应用在滥用后台，触发 ANR 或直接杀进程。正确做法是在 onStartCommand 最前面调用，先让服务合法，再做耗时初始化。Android 14 还要求类型与权限校验通过，否则调用本身就抛异常，所以类型与权限要在启动前就确认。",
        level: "高频",
      },
      {
        q: "从开机广播启动前台服务有哪些限制？替代方案是什么？",
        a: "开机广播只允许启动少数类型，dataSync、camera、mediaPlayback、microphone 等会被拒绝，而且用户长期未打开应用时限制更严。替代方案是把非紧急工作交给 WorkManager，用加急任务处理时效性高的同步，或者等用户下次打开应用时再启动前台服务。不要用隐藏的常驻服务对抗限制。",
        level: "进阶",
      },
      {
        q: "dataSync 前台服务与 WorkManager 如何选择？",
        a: "需要用户实时看到进度、可取消、且在前台完成的任务适合 dataSync，例如手动上传大文件；可以延后、允许系统调度、需要断点与重试的任务适合 WorkManager 或加急任务。dataSync 有时限且占用前台服务配额，WorkManager 有配额与延迟。常见组合是前台服务做当前批次，剩余工作转 WorkManager 续跑。",
        level: "进阶",
      },
      {
        q: "onTimeout 在哪个线程回调？超时后系统做了什么？",
        a: "onTimeout 在主线程回调，参数带 startId 与类型。系统在累计时限耗尽后给应用一次停止机会，若不在限定时间内 stopSelf，会抛 ForegroundServiceDidNotStopInTimeException 并终止进程。回调里不能做耗时清理，应立刻停止前台状态、保存断点，把后续工作交给 WorkManager。",
        level: "系统",
      },
      {
        q: "前台服务的进程优先级很高，为什么仍会被杀？",
        a: "前台服务只把 adj 提到较高档，并不等于不可回收。LMK 在内存极端紧张时仍会杀，厂商省电策略可能冻结后台网络与唤醒，Doze 也会限制网络。用户主动在设置里停止、系统更新、电量极低都会终止服务。所以前台服务内部必须有失败重试、断点与状态恢复，不能把「在前台」当成「一定完成」。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "manifest 只声明了 dataSync，运行时用 mediaPlayback 调用 startForeground，结果是？",
        options: [
          "自动降级为 dataSync",
          "抛出 IllegalArgumentException",
          "正常启动但没有通知",
          "只在 Android 13 上抛异常",
        ],
        answer: 1,
        explanation: "运行时类型必须是 manifest 已声明集合的子集，越界直接抛异常。",
      },
      {
        q: "声明了 camera 类型但用户未授予 CAMERA 权限，startForeground 会？",
        options: [
          "正常启动，只是无法打开相机",
          "抛出 SecurityException",
          "通知不显示但服务继续",
          "系统自动弹出权限申请",
        ],
        answer: 1,
        explanation: "类型的前置权限缺失时启动即失败，必须在启动前检查并引导用户授权。",
      },
      {
        q: "Android 15 上 dataSync 服务的累计时限耗尽后，正确反应是？",
        options: [
          "什么都不用做，系统会自动停止",
          "在 onTimeout 中停止服务并保存断点",
          "重新 startForeground 续期",
          "把类型改成 shortService 继续跑",
        ],
        answer: 1,
        explanation: "系统给一次停止机会，不主动停止会抛异常；剩余工作应转交 WorkManager 续跑。",
      },
    ],
  },
  {
    id: "location-permissions",
    domainId: "android-app",
    module: "平台能力",
    title: "定位权限：精度降级、后台授权与失效路径",
    subtitle: "位置权限是一条会被系统收回的阶梯，不是一次性开关。",
    minutes: 40,
    difficulty: 3,
    tags: ["ACCESS_FINE_LOCATION", "ACCESS_BACKGROUND_LOCATION", "大致位置", "权限自动重置", "地理围栏"],
    keyPoints: [
      "精确与大致是用户可选的精度档，应用必须按授权结果与返回的 accuracy 降级",
      "后台定位是独立权限，Android 11 起必须先前台授权再引导用户到设置选择始终允许",
      "持续后台取点需要 location 类型的前台服务，仅有后台定位权限并不够",
      "后台场景优先地理围栏与被动定位，主动请求要设间隔、最小位移与最大缓存年龄",
      "权限会被系统自动重置，位置新鲜度按 elapsedRealtime 判断而不是墙上时钟",
    ],
    sections: [
      {
        type: "p",
        text: "定位是三层结构：权限决定能不能拿，provider 决定系统用什么方式拿，请求参数决定拿得多准、多频繁。用户可以在系统弹窗里只给大致位置，也可以在设置里随时撤销，系统还会自动重置长期不用的权限。因此代码里任何「已经授权过」的缓存都不可靠。把定位当成一次订阅而不是一次查询，每次进入场景前检查权限与开关，离开时注销，才能同时守住隐私与电量这两条底线。定位能力的强弱不是由代码里请求的精度决定的，而是由用户和系统共同决定的结果。",
      },
      {
        type: "h",
        text: "权限阶梯与精度降级",
      },
      {
        type: "p",
        text: "ACCESS_COARSE_LOCATION 给出大致位置，系统会对坐标做范围模糊，精度通常在公里级；ACCESS_FINE_LOCATION 才允许精确坐标。Android 12 起用户可以在弹窗里只授予大致位置，应用不能假设请求了精确就一定能拿到。检查权限时要同时判断两个权限的授予状态，并读取结果里的 accuracy：半径过大时不要直接用于「附近门店」这类业务判断，可以展示范围或提示用户开启精确位置。请求定位前用 LocationSettingsRequest 检查系统定位开关与模式，开关关闭时 requestLocationUpdates 不报错但不会回调，表现为一直转圈。权限被撤销后已注册的回调会收到失败，必须处理而不是静默重试。降级不是失败，而是这条能力本来的形态：只拿到大致位置时，把「距离三百米」改成「在附近」往往比伪造成精确坐标更可信。即便是精确档，室内与高楼区也可能只有几十米精度，不要把返回坐标当成绝对可靠的事实。",
      },
      {
        type: "code",
        title: "检查权限、引导后台授权并按精度选择请求参数",
        language: "kotlin",
        code: "private fun hasLocation(context: Context): Boolean {\n    val fine = ContextCompat.checkSelfPermission(\n        context, Manifest.permission.ACCESS_FINE_LOCATION,\n    ) == PackageManager.PERMISSION_GRANTED\n    val coarse = ContextCompat.checkSelfPermission(\n        context, Manifest.permission.ACCESS_COARSE_LOCATION,\n    ) == PackageManager.PERMISSION_GRANTED\n    return fine || coarse\n}\n\nprivate fun openAppSettings(activity: Activity) {\n    val intent = Intent(\n        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,\n        Uri.fromParts(\"package\", activity.packageName, null),\n    )\n    activity.startActivity(intent)\n}\n\nprivate fun startUpdates(client: FusedLocationProviderClient, precise: Boolean) {\n    val priority = if (precise) Priority.PRIORITY_HIGH_ACCURACY\n    else Priority.PRIORITY_BALANCED_POWER_ACCURACY\n    val request = LocationRequest.Builder(priority, 30_000L)\n        .setMinUpdateDistanceMeters(if (precise) 20f else 200f)\n        .setMaxUpdateAgeMillis(60_000L)\n        .build()\n    client.requestLocationUpdates(request, callback, Looper.getMainLooper())\n}",
      },
      {
        type: "table",
        headers: ["权限组合", "可得精度", "典型场景"],
        rows: [
          ["仅大致位置", "公里级，系统模糊", "城市推荐、天气、时区"],
          ["精确位置", "米级，室外较好", "导航、打车、签到"],
          ["精确加后台", "息屏仍可持续", "运动轨迹、家长守护"],
          ["仅后台无前台", "实际不可用", "会被系统拒绝或停更"],
        ],
      },
      {
        type: "p",
        text: "后台定位是最容易被低估的一层。Android 10 起 ACCESS_BACKGROUND_LOCATION 独立存在，Android 11 起系统要求先前台授权，再单独引导用户到设置页选择「始终允许」，应用不能在一次弹窗里同时申请。即便拿到后台权限，持续取点仍需要 location 类型的前台服务，否则退到后台后更新会被限流甚至停止。Android 12 起「仅本次允许」成为默认选项之一，用户下次启动时权限会回到询问状态。跨端设计时要对齐这套心智：iOS 的「使用期间」与「始终」语义相近，但授权路径与降级表现不同，文案不能直接照搬。审核侧，Google Play 要求后台定位有明确的用户收益说明与演示视频，滥用会被下架。",
      },
      {
        type: "h",
        text: "后台定位与前台服务",
      },
      {
        type: "p",
        text: "location 类型的前台服务需要定位权限，Android 14 起还要求 manifest 声明类型且用途匹配；用户在应用不可见时撤销定位权限，服务必须降级并停止取点，否则会崩。前台服务通知要说清楚「正在记录轨迹」并给停止入口。后台定位被拒时不要反复弹权限窗，系统在多次拒绝后不再展示，正确做法是解释收益、提供设置入口，同时保留「仅使用期间」的完整体验。长期低功耗感知进出某片区域，地理围栏比主动轮询更合适：由系统在进出围栏时唤醒应用，应用不必常驻。但围栏依赖精度与半径，城市高楼区会误触发，半径要结合场景放大，并用停留时间做二次过滤。被动定位只在其他应用取点时顺带投递，适合维护位置缓存，不适合主动导航。测试这三条路径时要把「仅本次允许」也覆盖进去：用户下次冷启动会重新看到授权弹窗，如果代码假设权限一直在，就会在首屏静默失败。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别把 lastLocation 当实时位置",
        text: "getLastLocation 返回的是缓存，可能是几分钟甚至几小时前的点。用它之前先比较时间戳与精度，过期就重新请求，否则会出现「打开地图定位漂到上一个城市」这类看起来像灵异事件的客诉。",
      },
      {
        type: "h",
        text: "失效路径：自动重置、模拟位置与新鲜度",
      },
      {
        type: "p",
        text: "Android 11 起系统会自动重置长期未使用应用的运行时权限，定位首当其冲；被重置后 checkSelfPermission 返回拒绝，应用要在进入场景时重新申请，而不是相信上次的授权。模拟位置会影响结果，签到与风控类业务可以检查 isFromMockProvider 或 Location 的 mock 标记，但不要把它当安全边界，root 设备仍可绕过。位置新鲜度用 elapsedRealtimeNanos 判断，比墙上时钟可靠，因为用户改时间或时区不会影响它。电量方面，高精度、短间隔、后台是三重放大，导航类应用一小时耗电可超过一成半，普通业务应优先 BALANCED 并把间隔放到三十秒以上。埋点要记录权限档位、provider、accuracy 与耗时，才能解释「定位慢」「定位不准」这两类完全不同的客诉。还有一个容易被忽略的细节：定位开关被用户关掉后，已经注册的请求不会报错，只是不再产生结果，所以恢复前台时要重新检查设置，而不是等回调自己回来。",
      },
      {
        type: "list",
        items: [
          "一直转圈：检查系统定位开关与 LocationSettingsRequest 的结果",
          "只有大致位置：检查是否只授予 COARSE，或用户选择了大致位置",
          "后台不更新：确认后台定位权限与 location 前台服务是否同时具备",
          "位置跳变：过滤 accuracy 过大与时间过期的结果",
          "突然无权限：考虑系统自动重置与用户撤销，重新申请并解释用途",
        ],
      },
    ],
    interview: [
      {
        q: "用户只给了大致位置，产品却要求精确坐标，怎么办？",
        a: "不能伪造，也不该反复弹窗。正确做法是按精度降级功能，用范围或距离区间表达结果，同时在需要精确位置的入口解释收益并提供设置跳转。系统已经通过模糊化保护了用户选择，应用绕过去既不道德也会被审核拒绝。产品侧要提前设计好降级形态，而不是等上线后被客诉推着改。",
        level: "高频",
      },
      {
        q: "Android 11 起后台定位权限怎么申请？",
        a: "先申请前台定位并让用户实际使用一次，再引导用户进入应用设置选择「始终允许」，不能在同一个弹窗里同时请求。拿到之后还需要 location 类型的前台服务才能持续取点。申请前要说明具体收益，审核时提供演示视频。用户拒绝后应保留使用期间的体验，而不是让功能整体不可用。",
        level: "高频",
      },
      {
        q: "地理围栏、主动请求与被动定位分别适合什么场景？",
        a: "地理围栏适合低频的进出事件，由系统唤醒应用，功耗低但有延迟与误触发；主动请求适合用户正在看地图或导航，需要连续高精度；被动定位只在别的应用取点时顺带拿到位置，适合维护缓存，不能保证时效。三者常常组合使用：围栏触发后短时开主动请求，其余时间靠缓存。",
        level: "进阶",
      },
      {
        q: "定位功能的电量优化有哪些抓手？",
        a: "先降优先级，能用 BALANCED 就不用 HIGH_ACCURACY；再拉长间隔与最小位移，避免静止时反复回调；然后用 setMaxUpdateAgeMillis 复用缓存，页面不可见就注销；最后考虑围栏与被动定位替代常驻订阅。批处理与硬件融合由系统负责，应用能做的是少请求、请求得聪明。上线前用电池历史做基线对比。",
        level: "进阶",
      },
      {
        q: "系统如何实现「大致位置」的模糊化？",
        a: "模糊化发生在位置提供者与权限校验层，应用拿到的是被系统处理过的坐标与更大的 accuracy，而不是原始点。不同版本与不同 provider 的模糊半径不同，应用不能假设固定值。判断可用性要看 accuracy 与权限档位，而不是坐标小数位数。试图通过多次采样求平均还原精确位置，属于绕过用户选择，不应实现。",
        level: "系统",
      },
      {
        q: "权限自动重置对后台定位服务有什么影响？",
        a: "长期未使用的应用会被重置运行时权限，定位与后台定位都可能被收回。正在运行的前台服务如果失去定位权限，必须停止取点并降级，否则会抛异常。应用下次启动时要重新检查并申请，不能依赖本地缓存的授权状态。这也是为什么授权检查要放在每次使用前，而不是只在首次引导时做一次。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "用户只授予大致位置，应用仍以 HIGH_ACCURACY 请求更新，结果是？",
        options: [
          "抛出 SecurityException",
          "仍返回模糊结果，需要按 accuracy 降级",
          "系统自动弹出精确位置申请",
          "requestLocationUpdates 返回 null",
        ],
        answer: 1,
        explanation: "权限档位限制了可得精度，请求参数无法突破；应用应按 accuracy 与授权状态降级展示。",
      },
      {
        q: "已有后台定位权限，息屏后位置更新停止，最可能的原因是？",
        options: [
          "缺少 location 类型的前台服务",
          "缺少 INTERNET 权限",
          "设备没有 GPS 芯片",
          "没有申请 FOREGROUND_SERVICE 权限",
        ],
        answer: 0,
        explanation: "后台持续取点需要 location 前台服务，仅有后台权限不足以维持更新。",
      },
      {
        q: "需要长期低功耗感知用户进出园区，优先选择？",
        options: [
          "高频 GPS 轮询",
          "地理围栏加停留时间过滤",
          "每秒一次的被动定位",
          "后台线程 while 循环读取缓存",
        ],
        answer: 1,
        explanation: "围栏由系统在事件发生时唤醒应用，功耗最低；配合停留时间可降低误触发。",
      },
    ],
  },
  {
    id: "sensor-batching",
    domainId: "android-app",
    module: "平台能力",
    title: "传感器批处理：采样率、FIFO 与唤醒预算",
    subtitle: "传感器采样是按功耗计费的订阅，批处理是唯一稳定的折扣。",
    minutes: 36,
    difficulty: 3,
    tags: ["SensorManager", "maxReportLatencyUs", "FIFO", "wake-up", "旋转矢量"],
    keyPoints: [
      "采样周期只是请求上限，实际速率由传感器能力、系统节流与 Doze 共同决定",
      "maxReportLatencyUs 让硬件 FIFO 攒批上报，降低唤醒次数但引入延迟并受容量限制",
      "wake-up 传感器能在应用处理器休眠时唤醒系统，非 wake-up 只在唤醒时投递",
      "坐标系固定于设备自然方向，屏幕旋转不改变轴向，方向计算要用旋转矢量",
      "高频采样必须绑定生命周期注销，并处理精度漂移、flush 时机与 FIFO 溢出",
    ],
    sections: [
      {
        type: "p",
        text: "手机里的加速度计、陀螺仪与磁力计以微安级待机、毫安级工作的方式存在，采样率每提高一档，总线中断与功耗就上一个台阶。SensorManager 暴露的采样周期只是「我想要多快」，系统与 HAL 会按传感器能力、省电策略以及其他应用的请求合并出一个实际速率。批处理让传感器把多次采样攒在硬件 FIFO 里，等攒满或到达延迟上限再一次性上报，把几十次唤醒压缩成一次。理解请求参数、FIFO 容量与唤醒语义，才能让计步、手势与 AR 这类功能既灵敏又不烧电，也才能解释为什么同一个应用在不同机型上的表现差出一个量级。传感器开发的大部分 bug 不是算错了公式，而是对「系统会怎么调度」缺少预期。",
      },
      {
        type: "h",
        text: "采样参数与真实速率",
      },
      {
        type: "p",
        text: "registerListener 的 samplingPeriodUs 是期望间隔，实际速率由 sensor.getMinDelay 与系统调度决定；传 SENSOR_DELAY_GAME 只是常量，不代表硬件一定给二十毫秒。maxReportLatencyUs 是允许的最大上报延迟：零表示不批处理、立即上报；大于零时事件可以先存在硬件 FIFO，攒到延迟上限或 FIFO 满再批量交付。批处理能显著减少应用处理器唤醒，但会引入最多一个延迟上限的时延，做手势识别时不要把延迟设得比手势窗口还大。FIFO 容量有限，超出后旧事件会被丢弃，flush 可以强制把缓存事件吐出并收到 onFlushCompleted 回调，适合在页面暂停前取回最后一段数据。判断批处理是否生效，可以看 onSensorChanged 里连续事件的时间戳是否成簇到达；如果仍然一条一条均匀到达，说明硬件不支持批处理或请求被系统降级了，这时要么接受更高功耗，要么把逻辑改成低频轮询。",
      },
      {
        type: "code",
        title: "注册带批处理的计步传感器并在销毁时注销",
        language: "kotlin",
        code: "class StepSensor(context: Context) : SensorEventListener {\n\n    private val manager = context.getSystemService(SensorManager::class.java)\n    private val sensor = manager.getDefaultSensor(Sensor.TYPE_STEP_COUNTER)\n\n    fun start() {\n        // 1 秒采样，最多攒 10 秒再上报，减少息屏期间的唤醒次数\n        manager.registerListener(this, sensor, 1_000_000, 10_000_000)\n    }\n\n    fun stop() {\n        manager.unregisterListener(this)\n    }\n\n    override fun onSensorChanged(event: SensorEvent) {\n        // 批处理生效时多个事件会在同一次回调里连续到达，时间戳成簇\n        steps = event.values[0].toInt()\n    }\n\n    override fun onAccuracyChanged(sensor: Sensor, accuracy: Int) = Unit\n}",
      },
      {
        type: "table",
        headers: ["传感器", "类型", "典型频率", "功耗量级", "备注"],
        rows: [
          ["加速度计", "硬件，可非唤醒", "50 至 200 赫兹", "低", "计步、抬腕、姿态"],
          ["陀螺仪", "硬件", "100 至 400 赫兹", "中", "手势、AR，零偏会漂移"],
          ["磁力计", "硬件", "10 至 100 赫兹", "低", "方向，易受金属干扰"],
          ["旋转矢量", "虚拟，融合输出", "50 至 200 赫兹", "中", "已融合，方向类优先"],
          ["计步器", "硬件，事件式", "按步触发", "极低", "常驻统计，适合长期开启"],
        ],
      },
      {
        type: "p",
        text: "FIFO 是否够用要看传感器本身的能力：getFifoMaxEventCount 给出最大可缓存事件数，getFifoReservedEventCount 是系统为常驻监听预留的部分，应用可用的往往小于两者之差。按「频率乘延迟」估算所需容量，例如两百赫兹攒十秒需要两千个事件，超过容量就会被截断，表现为延迟上限还没到事件就丢了。flush 是同步请求，回调在传感器线程触发，页面切走前调用可以把最后一段数据补齐，但不要在 onPause 里做耗时处理。多个页面同时监听同一传感器时，系统会把请求合并成更快的那个速率，批处理参数也按更严格者生效，所以一个后台页面开着高频监听，会拖累整个应用的电量表现。",
      },
      {
        type: "h",
        text: "唤醒与非唤醒",
      },
      {
        type: "p",
        text: "wake-up 传感器带有唤醒标志，事件到达时能把应用处理器从挂起状态唤醒；非 wake-up 传感器的事件只在处理器已经醒着时投递，息屏后可能一直压到下次唤醒。计步、跌倒检测这类需要息屏工作的场景必须选 wake-up 版本，否则会出现锁屏后不计步。反过来，屏幕方向、游戏手柄这类只在前台使用的传感器应避免 wake-up，否则每次采样都唤醒处理器，耗电成倍。注册时可以用 getDefaultSensor 的 wakeUp 参数选择，也可以用 isWakeUpSensor 校验拿到的实例。Doze 下非 wake-up 传感器会被进一步限制，后台长时间监听本身也不被鼓励，Android 9 起后台传感器受限，只有前台服务或可见界面才有稳定投递。判断一个功能该不该常驻，先看它是否真的需要息屏数据，而不是先写监听再补限制。同一型号的传感器可能同时提供 wake-up 与非 wake-up 两个实例，注册前打印类型与标志，避免拿到非预期版本。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "onPause 里忘了 unregister",
        text: "传感器监听持有 Activity 或 View 的引用，页面销毁后继续采样会同时泄漏内存和电量，日志里还看不出来。把注册与注销放进 onResume 与 onPause，或包进 repeatOnLifecycle，并用 try 与 finally 保证异常路径也会注销。",
      },
      {
        type: "h",
        text: "坐标系、精度与融合",
      },
      {
        type: "p",
        text: "传感器坐标系以设备自然方向为基准：x 向右、y 向上、z 朝屏幕外，屏幕旋转不会改变轴向，所以横屏时重力分量落在 x 而不是 y，自己按屏幕方向换算很容易出错。方向类需求优先用 TYPE_ROTATION_VECTOR，它由加速度计、陀螺仪与磁力计融合，输出四元数，比欧拉角稳定且没有万向锁；需要欧拉角时用 getRotationMatrixFromVector 再 getOrientation。磁力计容易受金属与电流干扰，accuracy 会从高掉到低，导航类应用应提示用户做八字校准。陀螺仪有零偏，长时间积分会漂移，必须靠融合算法校正，这也是不要自己手写姿态解算的原因。高频采样还会挤占总线并抬高 CPU，能降频就降频，能用批处理就用批处理，能在页面不可见时停就停。精度状态也要监听，磁力计 accuracy 掉到低时提示校准，比在结果里悄悄用错误方向更负责。",
      },
      {
        type: "list",
        items: [
          "息屏后不计步：确认使用 wake-up 传感器并检查后台运行限制",
          "数据延迟大：检查 maxReportLatencyUs 是否超过业务窗口",
          "事件成批到达但总量偏少：检查 FIFO 容量是否溢出",
          "横屏方向错乱：不要按屏幕方向换算，改用旋转矢量",
          "耗电异常：检查 onPause 之后是否仍有高频监听在运行",
        ],
      },
    ],
    interview: [
      {
        q: "采样周期与实际回调频率为什么经常不一致？",
        a: "samplingPeriodUs 只是请求，系统会把同一传感器的多个监听合并，按最快请求与省电策略决定实际速率，HAL 还可能按固定档位取整。传感器不支持高频时只会给到 minDelay 允许的上限。判断实际频率要看时间戳差值的统计，而不是相信常量。需要稳定节奏时用时间戳做积分或插值，不要假设固定间隔。",
        level: "高频",
      },
      {
        q: "批处理如何省电，代价是什么？",
        a: "传感器把采样结果先写进硬件 FIFO，处理器不必每次采样都醒来，而是攒到延迟上限或 FIFO 满时批量处理，唤醒次数下降一个量级。代价是数据延迟增加、FIFO 容量有限会丢事件、对实时手势不友好。设置时要按业务窗口决定延迟，实时交互期间可以关闭批处理，后台统计再打开。",
        level: "高频",
      },
      {
        q: "wake-up 与非 wake-up 传感器怎么选？",
        a: "需要息屏持续工作、事件本身重要的用 wake-up，例如计步、跌倒检测；只在前台使用、频率高的用非 wake-up，例如方向、游戏输入。选错 wake-up 会让息屏功能失效，选错非 wake-up 会频繁唤醒、显著耗电。还要考虑系统对后台传感器的限制，常驻监听通常需要前台服务。",
        level: "进阶",
      },
      {
        q: "旋转矢量比欧拉角好在哪里？",
        a: "旋转矢量以四元数表达姿态，没有万向锁，插值与融合更稳定，且已经融合了加速度计、陀螺仪与磁力计，短期精度与长期稳定性都更好。欧拉角直观但有奇异点，连续旋转时会出现跳变。需要展示角度时再从旋转矢量换算，不要反过来用欧拉角驱动姿态计算。",
        level: "进阶",
      },
      {
        q: "SensorService 如何合并多个应用的请求？",
        a: "系统按传感器维护活跃连接，取最快请求作为实际采样率，并把批处理参数按最严格者合并，再把事件分发给各监听者。FIFO 由系统统一分配，预留部分给常驻监听，应用可用的容量受限。因此同一设备上其他应用的高频请求会影响你的实际频率与功耗，定位耗电问题时要看全局而不只是自己的代码。",
        level: "系统",
      },
      {
        q: "Doze 与后台限制对传感器有什么影响？",
        a: "Doze 会推迟非 wake-up 传感器的投递并限制网络与唤醒，后台应用的传感器监听在 Android 9 起也受限。需要持续采集时必须用前台服务并声明合适类型，同时接受系统仍可能降频。不要用隐藏线程或定时器对抗限制，那只会让功耗更高。测试要在真机息屏、省电模式下验证，模拟器行为不可信。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "maxReportLatencyUs 设为零时，传感器行为是？",
        options: [
          "尽量攒批后统一上报",
          "不批处理，每次采样立即上报",
          "关闭传感器",
          "把采样率提高到最大",
        ],
        answer: 1,
        explanation: "零表示禁用批处理，事件产生即上报；大于零才会进入 FIFO 攒批。",
      },
      {
        q: "计步功能在息屏后停止工作，最可能的原因是？",
        options: [
          "使用了非 wake-up 传感器",
          "采样率设置过高",
          "缺少网络权限",
          "FIFO 容量太大",
        ],
        answer: 0,
        explanation: "非 wake-up 传感器只在处理器醒着时投递，息屏后事件会被压住，需要 wake-up 版本。",
      },
      {
        q: "调用 SensorManager.flush 的作用是？",
        options: [
          "清空 FIFO 并丢弃未上报的数据",
          "强制把缓存事件上报，并在完成后回调 onFlushCompleted",
          "提高该传感器的采样率",
          "触发传感器重新校准",
        ],
        answer: 1,
        explanation: "flush 让硬件把 FIFO 中尚未上报的事件立即交付，适合页面暂停前补齐最后一段数据。",
      },
    ],
  },
  {
    id: "audio-focus-ducking",
    domainId: "android-app",
    module: "平台能力",
    title: "音频焦点与闪避：协作式的「谁该小声」",
    subtitle: "焦点不是静音开关，而是一套需要双方遵守的协作协议。",
    minutes: 38,
    difficulty: 3,
    tags: ["AudioFocusRequest", "DUCK", "AudioAttributes", "闪避", "音频状态机"],
    keyPoints: [
      "请求焦点必须携带 AudioAttributes 与用途，用途决定对方是暂停还是闪避",
      "LOSS_TRANSIENT_CAN_DUCK 期望降低音量继续播放，setWillPauseWhenDucked 可改成暂停",
      "焦点丢失后要立即让路并保留请求，GAIN 恢复时重新确认状态而不是假设自动续播",
      "通话与语音助手用 GAIN_TRANSIENT 独占，媒体此时应暂停而不是闪避",
      "Android 12 起焦点切换带淡入淡出，延迟获得焦点要处理回调时序",
    ],
    sections: [
      {
        type: "p",
        text: "音频焦点是应用之间协商「谁现在该出声」的机制，不是系统强制静音。请求方声明用途与持续时间，持有方收到丢失通知后决定暂停、降音量还是延迟让路。系统只负责转发与少量强制处理，真正遵守协议的是应用自己。于是出现两类典型 bug：一类是抢了焦点却从不放弃，另一类是丢了焦点还在播。理解获得与丢失的语义、闪避的边界以及延迟获得的时序，才能做出「导航播报时音乐自动变小、播完恢复」这种用户不会注意到的体验。这套协议在车机、蓝牙耳机与多设备切换时更明显，用户对声音无故中断的容忍度极低。",
      },
      {
        type: "h",
        text: "焦点请求：用途决定让路方式",
      },
      {
        type: "p",
        text: "AudioFocusRequest 由 AudioAttributes、持续时间与是否接受延迟组成。AUDIOFOCUS_GAIN 是长期独占，适合有声书与通话；AUDIOFOCUS_GAIN_TRANSIENT 是短时独占，适合语音助手、录音；AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK 允许对方闪避继续播放，适合导航播报与短提示音。请求时必须传 AudioAttributes，usage 决定系统把它归为媒体、语音通信还是通知，进而决定音量通道与是否触发闪避。setWillPauseWhenDucked 表示「我不闪避，我暂停」，系统会把 CAN_DUCK 按暂停处理，适合播客这类不能降音量的内容。setAcceptsDelayedFocusGain 允许在通话等场景排队，requestAudioFocus 返回延迟结果，随后通过回调拿到焦点。用途声明得越准确，系统的仲裁与用户的听感就越符合预期。",
      },
      {
        type: "code",
        title: "构建焦点请求并处理四种回调",
        language: "kotlin",
        code: "private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->\n    when (change) {\n        AudioManager.AUDIOFOCUS_LOSS -> player.pause()\n        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> player.pause()\n        AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK -> player.setVolume(0.2f)\n        AudioManager.AUDIOFOCUS_GAIN -> {\n            player.setVolume(1f)\n            if (!player.isPlaying) player.play()\n        }\n    }\n}\n\nprivate val focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)\n    .setAudioAttributes(\n        AudioAttributes.Builder()\n            .setUsage(AudioAttributes.USAGE_MEDIA)\n            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)\n            .build(),\n    )\n    .setWillPauseWhenDucked(false)\n    .setAcceptsDelayedFocusGain(true)\n    .setOnAudioFocusChangeListener(focusListener)\n    .build()\n\nprivate fun startPlayback(manager: AudioManager) {\n    val result = manager.requestAudioFocus(focusRequest)\n    if (result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED) player.play()\n}\n\nprivate fun stopPlayback(manager: AudioManager) {\n    manager.abandonAudioFocusRequest(focusRequest)\n}",
      },
      {
        type: "p",
        text: "拿到焦点后要把请求对象保存下来，暂停或退出时调用 abandonAudioFocusRequest，否则其他应用会一直以为你在播。Android 8 起 requestAudioFocus 必须传 AudioFocusRequest，旧重载已废弃。多个播放器实例共用焦点时，用一个统一的 FocusController 管理，避免互相放弃。延迟获得焦点时要区分「已获得」与「排队中」，排队期间不要开始播放，否则会与通话重叠。还应注意焦点与音量是两件事：闪避应该改播放器音量或增益，而不是改系统音量，否则用户会看到音量条被莫名拖动。AudioAttributes 的 usage 还决定音量键控制哪条音量流：USAGE_MEDIA 跟随媒体音量，USAGE_VOICE_COMMUNICATION 跟随通话音量并被系统做回声消除。把提示音错标成语音通信，用户按音量键会发现没有变化；语音播报类应用应使用 USAGE_ASSISTANCE_NAVIGATION_GUIDANCE，系统据此在导航场景做更合适的闪避与混音。",
      },
      {
        type: "h",
        text: "闪避、通话与系统策略",
      },
      {
        type: "p",
        text: "请求焦点失败不是异常，而是需要降级的正常分支。返回失败时不要强行播放，可以提示用户、改用静音播放或稍后重试；返回延迟时按排队处理。还要注意音频输出设备的变化：蓝牙切换、有线耳机插拔都会重建音频通道，播放器要跟随路由变化而不丢状态。这部分由系统音频策略处理，应用只需在回调里更新界面与音量，并在设备变化后重新确认焦点是否仍然有效。把请求结果、路由与播放状态放在一处观察，能省掉大量真机上的偶发问题。",
      },
      {
        type: "p",
        text: "CAN_DUCK 的语义是「你可以继续，但请小声」。实现上有两种：自己把音量降到两成左右，或让系统按暂停处理。不要在收到闪避后暂停又立刻恢复，那会产生卡顿。通话、VoIP 与语音助手通常请求 GAIN_TRANSIENT 独占，媒体收到 LOSS_TRANSIENT 应暂停，而不是闪避。系统在焦点切换时会做短暂淡出，应用再叠加一次长淡出会显得迟钝，自己实现时把时长控制在几十毫秒量级。部分厂商会在通知音、快门声时强制闪避，这类行为不可控，测试要在真机上覆盖。焦点丢失期间不要提前放弃请求，否则恢复时拿不到 GAIN；正确顺序是暂停、保留请求、等 GAIN 再恢复。另一个边界是录音：录音期间系统可能把媒体静音并切换音频模式，应用要监听模式变化，在录音结束后按策略恢复，而不能只依赖焦点回调。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "焦点不是权限，别人可以不遵守",
        text: "音频焦点是协作协议，劣质应用可以无视丢失通知继续播放。应用能做的只有正确请求与释放、在丢失时让路，并依赖系统对通话等场景的强制处理，不能把它当安全边界。",
      },
      {
        type: "h",
        text: "状态机与可观测性",
      },
      {
        type: "p",
        text: "把播放器状态收敛成空闲、准备、播放、因焦点暂停、闪避中几个状态，焦点回调只做状态迁移，真正的播放控制由状态驱动。耳机拔出会发 ACTION_AUDIO_BECOMING_NOISY，必须暂停，否则会外放；来电由系统接管音频模式，VoIP 应用要自己监听模式变化。Media3 的播放器在设置音频属性并开启焦点处理后会自动管理大部分流程，自定义播放器则要自己实现。线上埋点记录请求结果、丢失类型、闪避时长与恢复成功率，才能定位「播着播着没声」的客诉。测试要覆盖导航播报、来电、耳机拔出、其他应用抢焦点四条路径，并在多厂商设备上确认闪避后的音量仍然可闻。恢复策略要区分原因：用户主动暂停不应自动续播，焦点丢失与耳机拔出可以在条件满足时恢复，通话结束则看场景与用户预期。",
      },
      {
        type: "list",
        items: [
          "播着播着没声：检查是否收到丢失后未恢复，或未重新请求焦点",
          "导航播报时音乐停了：确认请求方用的是独占而非允许闪避",
          "退出后其他应用没声音：检查是否漏了放弃焦点",
          "闪避太生硬：自己实现短淡出，不要一次性压到最低",
          "外放尴尬：监听耳机拔出广播并暂停",
        ],
      },
    ],
    interview: [
      {
        q: "GAIN、GAIN_TRANSIENT 与 MAY_DUCK 分别什么时候用？",
        a: "GAIN 用于长期独占，例如有声书或通话；GAIN_TRANSIENT 用于短时独占，对方应暂停，例如语音助手与录音；MAY_DUCK 用于允许对方继续小声播放的短提示，例如导航播报。选错会让体验变差：该闪避的用了独占，音乐会频繁中断；该暂停的用了闪避，播报会被音乐盖住。",
        level: "高频",
      },
      {
        q: "收到 LOSS_TRANSIENT_CAN_DUCK 应该怎么处理？",
        a: "如果内容适合降低音量，就把播放器音量降到两成左右继续播放，并在 GAIN 时恢复；如果不适合，就在构建请求时设置 setWillPauseWhenDucked，让系统按暂停处理。不要忽略通知也不要直接停止服务。降音量要改播放器增益而不是系统音量，避免影响用户的其他声音设置。",
        level: "高频",
      },
      {
        q: "setWillPauseWhenDucked 的语义是什么？",
        a: "它告诉系统「本应用遇到允许闪避的请求时选择暂停而不是降低音量」，系统据此把 CAN_DUCK 按暂停语义处理，对方也会得到更明确的让路结果。适合播客、有声书这类降音量就听不清的内容。它不改变请求本身的持续时间，也不保证对方一定使用 MAY_DUCK。",
        level: "进阶",
      },
      {
        q: "延迟获得焦点的时序有哪些坑？",
        a: "开启接受延迟后，requestAudioFocus 可能返回延迟而不是授予，此时不能开始播放，要等回调拿到 GAIN 再启动。排队期间用户可能已经退出页面，回调到达时要检查播放器是否仍然有效，否则会恢复一个已销毁的实例。还要处理用户手动暂停与延迟授予的竞争，避免自动续播。",
        level: "进阶",
      },
      {
        q: "AudioService 如何仲裁多个应用的焦点请求？",
        a: "系统按音频用途维护焦点栈，新请求会按持续时间与类型把当前持有者推入丢失状态，独占请求让持有者暂停，允许闪避的请求只通知对方降低音量。通话等场景由系统直接接管音频模式，优先级高于普通应用。延迟请求进入队列，等当前占用结束后再授予。应用无法查询完整栈，只能按回调调整自身状态。",
        level: "系统",
      },
      {
        q: "为什么通话时媒体应用必须暂停而不是闪避？",
        a: "通话占用通信音频通道，系统会把媒体音量压低或静音，但应用如果继续解码播放，会在通话结束后突然出声，也会浪费电量。通话属于短时独占场景，正确的协议行为是暂停并保留状态，通话结束后由用户或策略决定是否恢复。VoIP 应用还要自己处理音频模式切换与回声消除。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "语音通话场景应请求哪种音频焦点？",
        options: [
          "AUDIOFOCUS_GAIN",
          "AUDIOFOCUS_GAIN_TRANSIENT",
          "AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK",
          "不请求，直接播放",
        ],
        answer: 1,
        explanation: "通话需要对方暂停而不是小声继续，短时独占最符合语义；长期独占会阻止用户使用其他媒体。",
      },
      {
        q: "退出播放界面时遗漏 abandonAudioFocusRequest，后果是？",
        options: [
          "应用立即崩溃",
          "其他应用可能一直认为焦点被占用，无法正常播放",
          "系统自动恢复默认音量",
          "通知栏消失",
        ],
        answer: 1,
        explanation: "焦点是协作状态，不释放会让其他应用收到错误的占用信号，表现为对方一直不播或音量异常。",
      },
      {
        q: "耳机被拔出时，媒体应用首先应该？",
        options: [
          "提高音量让用户听清",
          "继续播放，等待系统处理",
          "暂停播放并记录中断原因",
          "释放媒体会话",
        ],
        answer: 2,
        explanation: "拔出耳机后继续播放会直接外放，应监听 ACTION_AUDIO_BECOMING_NOISY 并暂停。",
      },
    ],
  },
  {
    id: "media-session",
    domainId: "android-app",
    module: "平台能力",
    title: "MediaSession：播放状态如何变成系统控件",
    subtitle: "会话是播放器与系统媒体入口之间的契约，不是一块界面。",
    minutes: 40,
    difficulty: 3,
    tags: ["MediaSession", "PlaybackState", "MediaController", "MediaStyle", "Media3"],
    keyPoints: [
      "MediaSession 把播放状态、元数据、可用动作与队列暴露给系统，系统据此渲染控件",
      "PlaybackState 的 state 与 actions 必须同步更新，否则按钮灰掉或点击无效",
      "通知、锁屏、蓝牙与耳机按键通过 session token 回到应用，token 要与播放器实例一致",
      "Android 13 起系统媒体控件从 PlaybackState 派生，后台播放仍需 mediaPlayback 前台服务",
      "焦点丢失、耳机拔出与通话打断要汇入同一个播放状态机，否则显示与声音不一致",
    ],
    sections: [
      {
        type: "p",
        text: "MediaSession 是应用向系统声明「我正在播什么、能做什么」的接口。系统界面的媒体控件、锁屏、蓝牙设备与耳机按键都通过它读取状态、回传操作，而不是直接绑定你的 Activity。会话的核心是状态、元数据与回调三件套，系统只渲染它读得懂的部分。很多「通知栏按钮点了没反应」「锁屏显示上一首」的问题，根因都是状态没有随播放器更新。把会话当成一份需要持续维护的契约，而不是创建一次就完事，才能让所有系统入口保持一致，也才能让车机与耳机这些外部设备正确显示。系统媒体面板还会跨设备同步，手机上暂停后，手表与车机通常要在几秒内反映出来，这依赖状态发布的及时性。",
      },
      {
        type: "h",
        text: "会话契约：状态、元数据与动作",
      },
      {
        type: "p",
        text: "PlaybackState 里的 state 表示当前是播放、暂停、缓冲还是错误，actions 表示此刻允许哪些操作，position 与 speed 用于进度条。两者必须同步更新：只改 state 不改 actions，暂停时播放按钮仍是灰的；只改 actions 不改 state，系统会显示正在播放但实际没声。元数据要提供标题、艺术家、时长与封面，缺封面时部分设备会显示默认图。会话还要 setSessionActivity 指向点击通知要打开的页面，用 PendingIntent 且带不可变标志。Callback 收到播放、暂停、跳转、切歌后转给播放器，不要在里面做耗时操作。会话的 flags 要声明处理媒体按键与传输控制，否则耳机按键不会路由过来。动作列表不是越多越好，当前不可用的动作要移除，系统才不会显示一个点了没反应的按钮。元数据里的时长要来自真实媒体而不是估算值，否则进度条会跳；播放速度也要随状态发布，倍速播放时系统进度与字幕才能对齐。",
      },
      {
        type: "code",
        title: "创建会话，同步状态与元数据",
        language: "kotlin",
        code: "class PlaybackSession(context: Context, private val player: Player) {\n\n    private val session = MediaSession(context, \"audio\").apply {\n        setCallback(object : MediaSession.Callback() {\n            override fun onPlay() = player.play()\n            override fun onPause() = player.pause()\n            override fun onSeekTo(pos: Long) = player.seekTo(pos)\n            override fun onStop() = player.stop()\n        })\n        setSessionActivity(openPlayerIntent(context))\n        setFlags(\n            MediaSession.FLAG_HANDLES_MEDIA_BUTTONS or\n                MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS,\n        )\n    }\n\n    fun publish() {\n        val actions = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or\n            PlaybackState.ACTION_SEEK_TO or PlaybackState.ACTION_STOP\n        session.setPlaybackState(\n            PlaybackState.Builder()\n                .setActions(actions)\n                .setState(\n                    if (player.isPlaying) PlaybackState.STATE_PLAYING\n                    else PlaybackState.STATE_PAUSED,\n                    player.position,\n                    1f,\n                )\n                .build(),\n        )\n        session.setMetadata(\n            MediaMetadata.Builder()\n                .putString(MediaMetadata.METADATA_KEY_TITLE, player.title)\n                .putString(MediaMetadata.METADATA_KEY_ARTIST, player.artist)\n                .build(),\n        )\n    }\n\n    fun release() = session.release()\n}",
      },
      {
        type: "p",
        text: "通知本身要用 MediaStyle 并设置会话 token，否则系统无法把通知与会话关联，Android 13 的媒体控件也不会正确接管。通知里的 action 要与 PlaybackState 的 actions 一致，系统可能只展示其中三个，重要操作放在内容点击与前两个 action 上。token 在会话创建后获取，会话重建后 token 会变，通知必须重新绑定，否则出现「通知还在但按钮失效」。进度更新不要每帧发布，用半秒或一秒节流，否则 Binder 调用会成为明显的开销。",
      },
      {
        type: "table",
        headers: ["系统入口", "读取的字段", "失败表现"],
        rows: [
          ["通知媒体控件", "PlaybackState 的状态与动作", "按钮灰掉或缺失"],
          ["锁屏", "元数据与会话跳转意图", "封面空白、点击无反应"],
          ["蓝牙与耳机", "会话回调与媒体按键标志", "按键无响应或路由到旧会话"],
          ["系统媒体中心", "队列与动作集合", "显示上一首、无法切歌"],
        ],
      },
      {
        type: "h",
        text: "后台播放与前台服务",
      },
      {
        type: "p",
        text: "后台继续播放必须有 mediaPlayback 类型的前台服务，服务里持有播放器与会话，通知由服务发布。Android 13 起系统媒体控件从 PlaybackState 派生，应用不再需要自建媒体通知，但前台服务通知仍然需要，两者可以合并，用媒体样式通知作为前台服务通知。服务被系统回收后，会话与通知一起消失，媒体按键接收器可用于在无会话时重启服务。Android 14 要求 mediaPlayback 类型声明与用途匹配，暂停后长时间不播放应降级为普通服务或停止，避免占用前台服务配额。Android 15 对转码导出另有类型与时限，不要与播放混用同一个服务。播放列表、倍速、随机这些状态也要经会话暴露，否则车机与手表只能看到最基础的播放暂停。前台服务与播放器的生命周期要一致：服务停止时释放会话，播放器销毁时移除通知，否则会留下一个点不开的媒体卡片，用户只能强制停止应用。媒体通知的渠道重要性用低档即可，它需要常驻展示而不是响铃打扰。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "通知不更新比崩溃更常见",
        text: "播放器状态变了却没有发布，系统控件会停留在旧状态。把发布收敛到播放器状态流的唯一出口，用收集驱动，而不是在十几个回调里各写一遍。这样即使新增一个状态来源，也不会漏掉通知与锁屏。",
      },
      {
        type: "h",
        text: "焦点、耳机与统一状态机",
      },
      {
        type: "p",
        text: "播放状态机要同时接收三类外部事件：音频焦点变化、耳机拔出广播、来电或语音助手打断。它们都应该映射成「暂停并记录原因」，恢复时再按原因决定是否自动续播。焦点丢失时不要把状态改成错误，系统会显示异常；用暂停并保留动作列表。蓝牙断开后部分设备会重复发送媒体按键，处理时要去重，否则播放与暂停会抖动。进度同步要考虑播放器时钟与系统时钟的偏差，跳转后用播放器回报的位置校正。线上埋点记录状态、动作集合与焦点状态，才能解释「显示在播但没声音」这类只在特定设备上出现的问题。自动恢复前要重新检查耳机连接与焦点，否则可能在扬声器上突然出声。",
      },
      {
        type: "list",
        items: [
          "按钮灰掉：检查 PlaybackState 的动作集合是否包含该操作",
          "锁屏点击无反应：确认会话跳转意图的 PendingIntent 可打开",
          "通知与播放状态不一致：把发布收敛到状态流唯一出口",
          "耳机按键无效：检查会话标志与媒体按键接收器注册",
          "后台被停：确认 mediaPlayback 前台服务与通知仍然有效",
        ],
      },
    ],
    interview: [
      {
        q: "MediaSession 的三件套是什么？为什么状态与动作要同步？",
        a: "状态、元数据与回调。状态告诉系统现在能否播放、进度在哪，动作告诉系统允许哪些操作，元数据决定显示什么。只更新其一会让控件显示与实际能力不一致，用户看到可点的按钮却没有反应。同步更新还能避免系统缓存旧状态导致的锁屏残留。",
        level: "高频",
      },
      {
        q: "后台播放需要哪些组件配合？",
        a: "mediaPlayback 类型的前台服务、持续有效的媒体通知、以及与前两者绑定的会话。服务被回收时会话失效，通知要随之移除，媒体按键接收器负责在需要时重启服务。Android 13 起系统控件从会话状态派生，但前台服务通知依然不可省略。",
        level: "高频",
      },
      {
        q: "Media3 与平台 MediaSession 的差异在哪里？",
        a: "Media3 的会话与播放器绑定，PlaybackState 与元数据由播放器状态自动派生，减少手工同步；平台接口需要自己维护状态与动作。Media3 还统一了通知、前台服务与控制器，跨版本行为更一致。自定义播放器用平台接口时，要把发布逻辑收敛到一处，否则很容易漏更新。",
        level: "进阶",
      },
      {
        q: "耳机拔出与焦点丢失如何统一处理？",
        a: "两者都归约为「暂停并记录原因」，由状态机决定是否在条件恢复后自动续播。耳机拔出必须立即暂停避免外放，焦点丢失则按类型决定暂停或闪避。不要把两者分别写在广播接收器与回调里各自改状态，否则会出现重复暂停或状态互相覆盖。",
        level: "进阶",
      },
      {
        q: "系统媒体控件如何从会话读取并渲染按钮？",
        a: "系统读取 PlaybackState 的状态与动作集合，结合元数据生成播放暂停、上一首下一首与进度控件，Android 13 起还会根据动作推导推荐内容。动作集合缺失时按钮不显示，状态与动作矛盾时按钮可能灰掉。系统只展示它支持的子集，应用无法强制显示全部动作。",
        level: "系统",
      },
      {
        q: "多个会话同时存在时，系统如何选择展示哪个？",
        a: "系统按最近活跃、是否正在播放以及音频焦点状态排序，通常优先展示正在播放且持有焦点的会话，其余折叠或隐藏。应用无法直接指定全局顺序，只能通过正确发布状态让自己被识别为活跃。会话泄漏会让旧实例继续参与排序，表现为媒体面板出现已经退出的应用。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "PlaybackState 的 actions 未包含 ACTION_SEEK_TO 时，系统控件会？",
        options: [
          "仍然显示进度条并可拖动",
          "不显示或禁用跳转按钮",
          "自动补上该动作",
          "导致应用崩溃",
        ],
        answer: 1,
        explanation: "系统只渲染动作集合中声明可用的操作，缺失时按钮不显示或不可点。",
      },
      {
        q: "通知按钮失效但播放正常，最可能的原因是？",
        options: [
          "会话重建后 token 变化，通知未重新绑定",
          "播放器解码失败",
          "缺少网络权限",
          "通知渠道被删除",
        ],
        answer: 0,
        explanation: "会话 token 随实例变化，通知必须重新设置 token，否则系统仍指向旧会话。",
      },
      {
        q: "Android 13 起后台继续播放，仍然必须的是？",
        options: [
          "自建媒体通知",
          "mediaPlayback 前台服务与有效通知",
          "POST_NOTIFICATIONS 权限才能播放",
          "常驻广播接收器",
        ],
        answer: 1,
        explanation: "系统控件由会话派生，但后台运行仍依赖 mediaPlayback 前台服务与通知。",
      },
    ],
  },
];

export const ANDROID_APP_PLUS2_E_CHECKS = {
  "notification-channels": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "渠道已按 LOW 创建并上线，产品要求改为响铃。以下哪种做法能真正生效？",
      options: [
        "下次启动时用 IMPORTANCE_HIGH 重新调用 createNotificationChannel",
        "新建一个渠道 id 把通知发过去，并在应用内引导用户开启",
        "删除旧渠道后用同一个 id 重建，再设为 HIGH",
        "在每条通知上调用 setPriority 提升优先级",
      ],
      answer: 1,
      explanation:
        "创建后重要性不可上调，删除重建会沿用旧记录，单条 priority 在 Android 8 以上被渠道覆盖；只有新渠道 id 才能带来新的默认行为。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "用户在系统设置里把「订单状态」渠道改为静音，应用侧最可靠的感知方式是？",
      options: [
        "无法感知，只能等用户反馈",
        "读取该渠道的 importance 是否为 NONE，并在回到前台时刷新",
        "捕获 notify 抛出的异常",
        "检查 areNotificationsEnabled 的返回值",
      ],
      answer: 1,
      explanation:
        "渠道静音会反映为 importance 降为 NONE 或更低，读取渠道配置即可判断；总开关只反映应用级权限，无法区分具体渠道。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "渠道组与通知分组最容易混淆的地方是？",
      options: [
        "渠道组会把组内通知折叠，通知分组只改设置页",
        "两者都只影响设置页，与抽屉无关",
        "渠道组只影响设置页目录，抽屉折叠由 setGroup 与 summary 决定",
        "通知分组会自动创建对应的渠道组",
      ],
      answer: 2,
      explanation:
        "渠道组是设置页的目录结构，不改变打扰与折叠；抽屉里的堆叠由 group key 与 summary 控制，两者作用域完全不同。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "会话通知要显示为气泡，以下哪项不是必要条件？",
      options: [
        "渠道绑定会话 shortcut",
        "通知使用 MessagingStyle",
        "用户允许该应用使用气泡",
        "渠道重要性必须是 HIGH",
      ],
      answer: 3,
      explanation:
        "气泡取决于会话配置、用户允许与前台或豁免状态，不需要 HIGH；HIGH 只影响横幅与声音，反而可能打扰用户。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "以下关于通知可达性的判断，正确的是？",
      options: [
        "notify 返回成功即代表用户已经看到",
        "权限被拒时 notify 通常静默失败，发送前必须检查状态",
        "勿扰模式会阻止通知进入抽屉",
        "应用在前台时系统一定会弹横幅",
      ],
      answer: 1,
      explanation:
        "系统在权限、渠道或限流拦截时大多不抛异常，只能靠发送前检查与结果埋点区分；勿扰压声音不拦抽屉，前台通常也不弹横幅。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "接手一个渠道混乱的 App：营销、订单、IM 全在同一条 DEFAULT 渠道，且重要性被用户改过。最稳妥的重构方案是？",
      options: [
        "删除所有旧渠道，用新 id 重建一套干净的",
        "按打扰等级拆成多条新渠道，灰度切换，旧渠道改名标注并保留",
        "把所有渠道统一改成 HIGH 保证触达",
        "只在发版时新增渠道，不迁移历史通知",
      ],
      answer: 1,
      explanation:
        "删除重建不会重置用户设置还会留下痕迹，统一 HIGH 会引发更多关闭；拆渠道并灰度迁移才能既修正语义又尊重既有选择。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "灰度后通知到达率从 92% 掉到 71%，下一步最有价值的动作是？",
      options: [
        "立即把 importance 全部调高",
        "按权限状态、渠道 importance、系统版本与机型切片，区分拦截层",
        "提高发送频率补偿丢失",
        "把普通通知改成前台服务通知",
      ],
      answer: 1,
      explanation:
        "到达率下降可能来自权限、渠道、勿扰、限流或业务开关，只有分层切片才能定位到具体一层；调高重要性会进一步伤害留存。",
    },
  ],
  "foreground-service-types": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "manifest 只声明了 dataSync，运行时用 mediaPlayback 调用 startForeground，结果是？",
      options: [
        "自动降级为 dataSync",
        "抛出 IllegalArgumentException",
        "服务启动但通知不显示",
        "仅在 Android 13 上抛异常",
      ],
      answer: 1,
      explanation:
        "运行时类型必须是 manifest 已声明集合的子集，越界会立即失败；正确做法是声明需要的类型并按流程分支使用。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "声明了 camera 类型但用户未授予 CAMERA，startForeground 会？",
      options: [
        "正常启动，打开相机时才失败",
        "抛出 SecurityException",
        "通知被静默丢弃但服务继续",
        "系统自动申请权限后继续",
      ],
      answer: 1,
      explanation:
        "类型对应的前置权限缺失时启动即抛异常，必须在启动前检查并按版本与用户可见状态决定是否进入前台。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "应用在后台且无任何豁免，调用 startForegroundService 后立刻 startForeground，最可能的结果是？",
      options: [
        "正常进入前台",
        "抛出 ForegroundServiceStartNotAllowedException",
        "服务被降级为普通服务",
        "通知延迟展示但服务正常",
      ],
      answer: 1,
      explanation:
        "Android 12 起后台启动前台服务受限，只有用户可见操作、高优先级消息等豁免场景才能启动。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "Android 15 上 dataSync 服务的累计时限耗尽，系统会？",
      options: [
        "直接杀进程且没有回调",
        "回调 onTimeout，应用需主动停止，否则抛异常",
        "自动转成 WorkManager 任务",
        "把类型降级为 shortService",
      ],
      answer: 1,
      explanation:
        "系统给一次主动停止的机会，超时不停止会抛 ForegroundServiceDidNotStopInTimeException；剩余工作应交由 WorkManager 续跑。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "shortService 最适合以下哪个任务？",
      options: [
        "夜间批量上传照片",
        "三分钟内完成的一次性计算或导出",
        "长时间后台定位",
        "音乐播放",
      ],
      answer: 1,
      explanation:
        "shortService 约三分钟且不能续期，只适合短任务；长任务应改用 WorkManager 或用户可见的持续前台服务。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "行车记录 App 需要息屏持续录像并在空闲时上传片段，最合理的拆分是？",
      options: [
        "全部放进一个 camera 类型的常驻前台服务",
        "录像由用户操作启动的 camera 前台服务承担，上传交给 WorkManager 断点任务",
        "全部放进 shortService，超时后重启",
        "用开机广播启动 dataSync 服务同时完成两件事",
      ],
      answer: 1,
      explanation:
        "camera 不能在后台启动，录像必须在用户可见场景下进入前台；上传可延后且有断点需求，交给 WorkManager 更稳。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "灰度发现 Android 14 设备启动前台服务即崩，最有效的定位手段是？",
      options: [
        "只看总崩溃率是否下降",
        "按系统版本、FGS 类型与权限授予状态切片，核对 manifest 与运行时类型",
        "关闭前台服务改用后台线程",
        "提高服务所在线程的优先级",
      ],
      answer: 1,
      explanation:
        "这类崩溃几乎都来自类型未声明、类型越界或前置权限缺失，按版本与类型切片并对照 manifest 能最快收敛。",
    },
  ],
  "location-permissions": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "用户只授予大致位置，应用仍请求高精度更新，最准确的结果是？",
      options: [
        "抛出 SecurityException",
        "仍返回模糊坐标，accuracy 明显偏大，应按精度降级",
        "系统自动升级为精确授权",
        "回调永远不触发",
      ],
      answer: 1,
      explanation:
        "授权档位限制可得精度，请求参数无法突破；应用应按 accuracy 与授权状态选择展示方式。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Android 11 起申请后台定位的正确流程是？",
      options: [
        "首次启动时与前台定位一起弹窗申请",
        "先前台授权并使用一次，再引导用户到设置选择始终允许",
        "只需在 manifest 中声明即可获得",
        "启动 location 前台服务后自动获得",
      ],
      answer: 1,
      explanation:
        "后台定位必须单独引导，系统不允许与前台权限同窗申请；前台服务也不等于后台权限。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "已有后台定位权限，锁屏后位置更新停止，最可能缺少什么？",
      options: [
        "location 类型的前台服务",
        "INTERNET 权限",
        "FOREGROUND_SERVICE 权限",
        "精确闹钟权限",
      ],
      answer: 0,
      explanation:
        "后台持续取点需要 location 前台服务，否则退到后台后更新会被限流或停止。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "需要长期、低功耗地感知用户进出园区，最合适的是？",
      options: [
        "每秒一次的高精度请求",
        "地理围栏加停留时间过滤",
        "被动定位持续轮询",
        "后台线程定时读取 lastLocation",
      ],
      answer: 1,
      explanation:
        "围栏由系统在事件发生时唤醒应用，功耗最低；停留时间过滤能降低高楼区的误触发。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "应用几个月未使用后用户再次打开，定位直接不可用，最可能是？",
      options: [
        "传感器损坏",
        "系统自动重置了运行时权限，需要重新申请",
        "定位芯片被其他应用长期占用",
        "后台定位权限到期",
      ],
      answer: 1,
      explanation:
        "Android 11 起系统会重置长期未使用应用的权限，授权必须在每次使用前重新检查。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "跑步 App 锁屏后轨迹断断续续，同时被投诉耗电，综合方案是？",
      options: [
        "提高采样频率并保持高精度",
        "location 前台服务配合按运动状态调整优先级与位移阈值，并支持断点补点",
        "改用被动定位获取轨迹",
        "只在亮屏时记录，其余时间丢弃",
      ],
      answer: 1,
      explanation:
        "前台服务保证后台持续，按状态调参控制功耗，补点解决短时中断；只提高精度会同时恶化电量与客诉。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "客诉「打开地图定位漂到上一个城市」，优先检查？",
      options: [
        "服务器 IP 定位是否开启",
        "是否直接使用了过期的 lastLocation 缓存",
        "用户是否授予通知权限",
        "是否开启蓝牙扫描",
      ],
      answer: 1,
      explanation:
        "缓存位置可能停留在上一次地点，使用前要比较时间戳与精度，过期就重新请求。",
    },
  ],
  "sensor-batching": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "samplingPeriodUs 与实际回调频率的关系是？",
      options: [
        "完全一致，设置多少就是多少",
        "只是请求上限，实际受传感器能力、请求合并与系统调度影响",
        "系统固定为 50 赫兹",
        "只在息屏时不同",
      ],
      answer: 1,
      explanation:
        "请求间隔只是期望值，系统按最快请求与省电策略决定实际速率，HAL 还可能按档位取整。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "maxReportLatencyUs 增大后，最直接的变化是？",
      options: [
        "采样精度提高",
        "唤醒次数下降，但数据延迟增加且受 FIFO 容量限制",
        "功耗必然上升",
        "传感器被系统关闭",
      ],
      answer: 1,
      explanation:
        "批处理把多次采样攒在硬件 FIFO 中统一上报，减少唤醒，代价是延迟与容量约束。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "计步在息屏后停止，最可能的原因是？",
      options: [
        "使用了非 wake-up 传感器",
        "采样率设得太低",
        "缺少网络权限",
        "FIFO 容量过大",
      ],
      answer: 0,
      explanation:
        "非唤醒传感器只在处理器醒着时投递，息屏后事件被压到下次唤醒，需要 wake-up 版本。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "横屏时按屏幕方向自行换算重力分量，会出现什么问题？",
      options: [
        "传感器停止工作",
        "坐标轴与预期不一致，姿态判断出错",
        "采样率被系统降低",
        "FIFO 一定溢出",
      ],
      answer: 1,
      explanation:
        "传感器坐标系固定于设备自然方向，屏幕旋转不改变轴向，应使用旋转矩阵或旋转矢量换算。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "页面销毁后仍持续收到传感器回调并伴随耗电，根因通常是？",
      options: [
        "忘记注销监听",
        "传感器硬件故障",
        "采样率设置过低",
        "缺少前台服务",
      ],
      answer: 0,
      explanation:
        "监听持有页面引用且持续采样，必须在 onPause 或生命周期结束时注销，异常路径也要保证执行。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "健身 App 要同时满足息屏计步、手势灵敏与低功耗，合理组合是？",
      options: [
        "前台一直开着 200 赫兹的加速度计",
        "计步用 wake-up 传感器常驻，手势用批处理并随生命周期注销",
        "全部改用 GPS 推算步数",
        "只在亮屏时对加速度积分",
      ],
      answer: 1,
      explanation:
        "计步需要息屏可用所以选唤醒传感器，手势需要低延迟所以批处理要克制，二者都必须在不可见时注销。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "开启批处理后手势识别变迟钝，最合理的调整是？",
      options: [
        "继续加大延迟换省电",
        "把手势期间的 maxReportLatencyUs 降到手势窗口以内，或临时关闭批处理",
        "把采样周期拉长到一秒",
        "改用磁力计判断手势",
      ],
      answer: 1,
      explanation:
        "批处理延迟不能超过业务窗口；实时交互期间应降低延迟或关闭批处理，后台统计时再打开。",
    },
  ],
  "audio-focus-ducking": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "语音通话场景应请求哪种音频焦点？",
      options: [
        "AUDIOFOCUS_GAIN",
        "AUDIOFOCUS_GAIN_TRANSIENT",
        "AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK",
        "不请求，直接播放",
      ],
      answer: 1,
      explanation:
        "通话需要对方暂停而不是小声继续，短时独占最符合语义；允许闪避会让媒体盖住通话。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "收到 LOSS_TRANSIENT_CAN_DUCK 后，符合协议的做法是？",
      options: [
        "立即停止播放并释放焦点",
        "降低音量继续播放，或在请求时声明改为暂停",
        "忽略通知保持原音量",
        "重新请求焦点抢占",
      ],
      answer: 1,
      explanation:
        "允许闪避意味着可以继续，只是要小声；不适合降音量的内容可用 setWillPauseWhenDucked 声明暂停。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "媒体应用收到 LOSS 后的正确顺序是？",
      options: [
        "立刻放弃焦点，等系统恢复",
        "暂停或降音量但保留请求，收到 GAIN 再恢复",
        "继续播放等用户手动暂停",
        "重启前台服务",
      ],
      answer: 1,
      explanation:
        "提前放弃请求会导致恢复时拿不到 GAIN；应让路但保留请求，在获得焦点后按状态决定是否续播。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "setWillPauseWhenDucked(true) 的语义是？",
      options: [
        "永远闪避，不暂停",
        "遇到允许闪避的请求时按暂停处理",
        "拒绝其他应用请求焦点",
        "自动放弃焦点",
      ],
      answer: 1,
      explanation:
        "它把 CAN_DUCK 映射为暂停语义，适合播客、有声书这类降低音量就听不清的内容。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "开启延迟获得焦点后，requestAudioFocus 可能返回？",
      options: [
        "GRANTED，之后不会再变化",
        "DELAYED，之后通过回调拿到 GAIN",
        "FAILED，且不可重试",
        "直接抛异常",
      ],
      answer: 1,
      explanation:
        "接受延迟后请求会排队，返回延迟结果，真正的焦点在回调里到达；排队期间不能开始播放。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "播客 App 在导航播报结束后没有恢复播放，最可能的根因是？",
      options: [
        "焦点请求对象没有保存，无法判断或重新请求",
        "音量键被系统禁用",
        "缺少通知权限",
        "采样率配置错误",
      ],
      answer: 0,
      explanation:
        "不保存请求对象就无法在 GAIN 或用户操作后恢复，也无法正确放弃；焦点请求应作为播放器状态的一部分管理。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "通话结束后音乐在外放且未恢复，合理的修复是？",
      options: [
        "统一焦点与耳机拔出的状态机，恢复前检查连接与焦点",
        "强制把音量调到最大",
        "关闭音频焦点功能",
        "改用通知音通道播放",
      ],
      answer: 0,
      explanation:
        "外放来自路由变化未被处理，恢复又取决于焦点；两类事件应汇入同一状态机，并在恢复前确认输出设备。",
    },
  ],
  "media-session": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "PlaybackState 的 state 与 actions 不同步，最典型的表现是？",
      options: [
        "应用立即崩溃",
        "系统控件按钮灰掉或状态显示错误",
        "音频焦点丢失",
        "通知渠道被关闭",
      ],
      answer: 1,
      explanation:
        "系统按 state 渲染状态、按 actions 决定可用操作，两者矛盾时按钮会灰掉或缺失。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "要让系统媒体控件接管通知，通知必须？",
      options: [
        "设置 setGroup 分组",
        "使用媒体样式并绑定会话 token",
        "设置 setOnlyAlertOnce",
        "使用 HIGH 重要性渠道",
      ],
      answer: 1,
      explanation:
        "媒体样式通知携带会话 token，系统才能把通知、锁屏与媒体面板关联到同一个会话。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "通知按钮失效但播放正常，最常见的原因是？",
      options: [
        "会话重建后 token 变化，通知未重新绑定",
        "播放器解码失败",
        "缺少网络权限",
        "通知渠道被用户删除",
      ],
      answer: 0,
      explanation:
        "token 随会话实例变化，重建后必须重新设置；否则通知仍指向已经释放的旧会话。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "Android 13 起后台继续播放，仍然必须的是？",
      options: [
        "自建媒体通知",
        "mediaPlayback 前台服务与有效通知",
        "POST_NOTIFICATIONS 权限",
        "常驻广播接收器",
      ],
      answer: 1,
      explanation:
        "系统控件可由会话派生，但后台运行仍依赖 mediaPlayback 前台服务与其通知。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "耳机被拔出时，媒体应用首先应该？",
      options: [
        "提高音量让用户听清",
        "暂停并记录中断原因",
        "继续播放等系统处理",
        "立刻释放会话",
      ],
      answer: 1,
      explanation:
        "拔出耳机后继续播放会直接外放，应监听广播并暂停，把原因交给状态机决定是否恢复。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      kind: "integration",
      q: "锁屏显示上一首且封面空白，最合理的修复是？",
      options: [
        "每次播放只更新通知",
        "统一发布状态、动作与元数据，并对进度节流",
        "每次播放重建会话",
        "关闭锁屏媒体控件",
      ],
      answer: 1,
      explanation:
        "锁屏读取的是会话的元数据与状态，任何一个入口漏更新都会显示旧内容；统一发布出口才能保证一致。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      kind: "integration",
      q: "蓝牙与车机按键偶尔路由到已退出的旧会话，根因通常是？",
      options: [
        "旧会话未释放，token 仍被系统持有",
        "蓝牙版本过低",
        "缺少麦克风权限",
        "通知渠道配置错误",
      ],
      answer: 0,
      explanation:
        "会话未释放会继续参与媒体按键与面板排序，退出时必须 release 并移除通知。",
    },
  ],
};

export const ANDROID_APP_PLUS2_E_CAPSTONES = {
  "notification-channels": {
    title: "场景：大促前夜的通知到达率断崖",
    scenario:
      "电商 App 在双十一前把订单、物流、营销三类提醒合并成一条 HIGH 渠道，并顺手删除了原来的三条旧渠道。灰度后运营发现推送到达率从 92% 掉到 71%，客诉集中在「物流到了没提醒」。排查发现 Android 13 用户里约三成拒绝了通知权限，部分用户把合并后的渠道手动静音；营销消息在短时间内高频发送，部分设备上连订单通知也不再展示。团队打算把重要性全部调到 HIGH，并用新的渠道 id 重建来重置用户设置。",
    questions: [
      {
        q: "关于到达率下降的根因，最完整的判断是？",
        options: [
          "服务器发送失败，与客户端无关",
          "权限拒绝、渠道被静音、限流与前台状态叠加，且营销与订单混在同一渠道放大了影响",
          "只是通知图标不合规导致系统丢弃",
          "用户已经批量卸载了应用",
        ],
        answer: 1,
        explanation:
          "多个拦截层同时存在，混渠道让营销的负面体验直接压到订单通知上；只看单一层会得出错误结论。",
      },
      {
        q: "要拆开订单与营销的通知，最稳妥的迁移方案是？",
        options: [
          "删除合并渠道，用同一个 id 重建三条新渠道",
          "按打扰等级新建三条渠道，灰度切换，旧渠道改名标注并保留一段时间",
          "三条业务都放到一条 HIGH 渠道，用不同声音区分",
          "让服务端按用户权限决定是否发送，客户端完全不改",
        ],
        answer: 1,
        explanation:
          "删除重建不会重置用户选择还会留下痕迹；分渠道灰度迁移既修正语义，又给用户与运营留出观察窗口。",
      },
      {
        q: "验证这次改造是否有效，最有价值的做法是？",
        options: [
          "只看总到达率曲线是否回升",
          "按权限状态、渠道 importance、系统版本分层埋点，并做灰度对照与漏斗分析",
          "让客服统计客诉数量",
          "把 importance 调到最高后观察一天",
        ],
        answer: 1,
        explanation:
          "分层漏斗能把权限、渠道与限流的影响拆开，灰度对照能排除大盘波动；只看总量无法判断改造是否真正生效。",
      },
    ],
  },
  "foreground-service-types": {
    title: "场景：行车记录的息屏录像与片段上传",
    scenario:
      "行车记录仪 App 需要在车辆行驶时息屏持续录像，碰撞后把前后各三十秒的片段上传。Android 14 灰度包在部分机型上启动即崩，日志显示前台服务类型校验失败；Android 15 上又有用户反馈长途行驶后上传中断，通知消失但片段没有传完。代码里用一个常驻服务同时承担录像与上传，manifest 只声明了 dataSync。",
    questions: [
      {
        q: "Android 14 启动即崩的最可能原因是？",
        options: [
          "没有申请存储权限",
          "manifest 只声明 dataSync，运行时代码用 camera 启动前台服务，类型越界",
          "通知渠道被用户删除",
          "设备不支持摄像头",
        ],
        answer: 1,
        explanation:
          "类型必须在 manifest 声明且运行时使用其子集，越过声明集合会直接抛异常。",
      },
      {
        q: "长途行驶后上传中断，最合理的改造是？",
        options: [
          "把上传也放进 camera 前台服务一起跑",
          "录像用 camera 前台服务按需启动，上传拆分片交给 WorkManager，必要时用限时的 dataSync",
          "把上传改成 shortService 并循环重启",
          "关闭上传，等用户手动触发",
        ],
        answer: 1,
        explanation:
          "camera 适合用户可见的录像，上传可拆片并断点续传，交给 WorkManager 能避开前台服务的累计时限。",
      },
      {
        q: "上线前的验证矩阵应优先覆盖？",
        options: [
          "只在高配机型上跑一天",
          "系统版本、权限拒绝、息屏时长与 onTimeout 回调的组合",
          "只验证 Android 13 设备",
          "只在模拟器上验证启动流程",
        ],
        answer: 1,
        explanation:
          "类型校验、权限与时限都随版本变化，只有组合覆盖才能发现灰度机型上的差异。",
      },
    ],
  },
  "location-permissions": {
    title: "场景：跑步轨迹在锁屏后断裂",
    scenario:
      "跑步 App 上线轨迹记录后，客诉集中在两类：锁屏一段时间后轨迹变成直线，以及后台耗电排行靠前。日志显示应用只在页面可见时请求更新，锁屏后没有前台服务；部分用户的定位权限被系统自动重置，重新打开时直接落到未授权分支。团队考虑把请求间隔调到一秒并常开高精度来保证轨迹完整。",
    questions: [
      {
        q: "锁屏后轨迹断裂的直接原因是？",
        options: [
          "GPS 芯片在息屏后自动关闭",
          "缺少 location 前台服务，后台更新被限流或停止",
          "用户关闭了蓝牙",
          "没有申请相机权限",
        ],
        answer: 1,
        explanation:
          "后台持续取点依赖 location 前台服务，仅靠页面可见时的请求无法在息屏后延续。",
      },
      {
        q: "兼顾轨迹完整与功耗的方案是？",
        options: [
          "一秒一次高精度常驻",
          "location 前台服务配合按运动状态调整优先级、位移阈值与批处理，并支持断点补点",
          "改用被动定位获取轨迹",
          "只在亮屏时记录，其余时间丢弃",
        ],
        answer: 1,
        explanation:
          "前台服务保证持续，按状态调参控制功耗，补点解决短时中断；只提高精度会同时恶化电量与客诉。",
      },
      {
        q: "针对权限被自动重置的客诉，最有效的产品与技术组合是？",
        options: [
          "首启时缓存授权结果，后续不再检查",
          "每次进入记录场景重查权限与定位开关，缺失时解释收益并给设置入口，同时保留降级体验",
          "强制要求始终允许，否则不允许使用",
          "把定位改成后台静默请求",
        ],
        answer: 1,
        explanation:
          "自动重置意味着授权必须每次重查；解释与降级能减少流失，静默请求既无效也不合规。",
      },
    ],
  },
  "sensor-batching": {
    title: "场景：计步在息屏后停摆，手势又太迟钝",
    scenario:
      "健身 App 用加速度计做计步与抬腕手势。灰度反馈三类问题：锁屏后步数不再增长，亮屏后一次性跳一大截；抬腕手势要等一两秒才响应；部分用户反馈后台耗电明显。代码在页面 onResume 注册了二百赫兹的加速度计，并用十秒的批处理延迟同时驱动计步与手势，页面销毁时没有注销。",
    questions: [
      {
        q: "锁屏后不计步、亮屏后跳变，最可能的原因是？",
        options: [
          "使用了非唤醒传感器，事件被压到下次唤醒才投递",
          "计步算法积分错误",
          "FIFO 容量太小",
          "缺少前台服务权限",
        ],
        answer: 0,
        explanation:
          "非唤醒传感器在息屏时不投递，事件堆积到下次唤醒，于是表现为停摆后一次性跳变。",
      },
      {
        q: "要同时改善手势延迟与耗电，合理的调整是？",
        options: [
          "继续加大批处理延迟",
          "计步改用唤醒传感器，手势期间降低批处理延迟或临时关闭，并按生命周期注销",
          "把采样率提高到一千赫兹",
          "改用 GPS 计算步数",
        ],
        answer: 1,
        explanation:
          "计步需要息屏可用，手势需要低延迟，两者对批处理的要求相反，必须按场景分开配置。",
      },
      {
        q: "验证批处理与唤醒配置是否生效，最可靠的手段是？",
        options: [
          "只在模拟器上看日志",
          "真机息屏长跑，统计回调时间戳分布、步数与电量基线",
          "单元测试断言注册参数",
          "让用户自行反馈",
        ],
        answer: 1,
        explanation:
          "模拟器与单测无法复现息屏调度，只有真机长跑才能看到事件成簇、唤醒次数与电量差异。",
      },
    ],
  },
  "audio-focus-ducking": {
    title: "场景：导航播报之后，播客再也不出声",
    scenario:
      "播客 App 接入导航播报后出现三类问题：导航说完，播客停在暂停状态不再恢复；接完电话，声音从扬声器外放且音量异常；用户退出播放页后，其他应用长时间没有声音。代码在每次播放时新建一个焦点请求，收到丢失就暂停，但从未保存请求对象，也没有处理耳机拔出与音频模式变化。",
    questions: [
      {
        q: "导航结束后不恢复，根因是？",
        options: [
          "焦点请求未保存，无法在 GAIN 或用户操作后正确恢复",
          "播客文件损坏",
          "缺少通知权限",
          "采样率配置错误",
        ],
        answer: 0,
        explanation:
          "焦点请求是恢复与放弃的凭据，不保存就无法判断当前状态，也无法在合适时机重新请求。",
      },
      {
        q: "通话后外放与音量异常，合理的修复是？",
        options: [
          "把音量固定到最大",
          "监听耳机拔出与音频模式变化，统一到播放状态机，恢复前检查路由与焦点",
          "关闭音频焦点功能",
          "改用通知音通道播放",
        ],
        answer: 1,
        explanation:
          "外放来自输出路由变化未被处理，音量异常来自状态未复位；两者都要经过同一个状态机收敛。",
      },
      {
        q: "要验证焦点协议是否被正确遵守，测试应覆盖？",
        options: [
          "只测前台播放",
          "导航播报、来电、耳机插拔、其他应用抢焦点四条路径，并覆盖多厂商设备",
          "只测蓝牙耳机",
          "只跑单元测试",
        ],
        answer: 1,
        explanation:
          "焦点问题几乎都出现在打断与恢复的交叉路径上，且不同厂商的闪避音量与策略存在差异。",
      },
    ],
  },
  "media-session": {
    title: "场景：锁屏控件停在上一首",
    scenario:
      "音乐 App 升级到 targetSdk 34 后，客诉集中在三处：通知栏的下一首按钮点了没反应；锁屏封面一直是上一首的图；切到后台几分钟后播放被系统停止，通知却还挂着。代码在每次播放时创建新会话，但通知只设置了一次 token；元数据只在页面切换时更新；后台播放没有声明前台服务类型。",
    questions: [
      {
        q: "按钮失效与封面不更新，最可能的组合原因是？",
        options: [
          "会话重建后 token 未重新绑定，元数据也未随播放更新",
          "音频解码失败",
          "通知渠道重要性太低",
          "缺少存储权限",
        ],
        answer: 0,
        explanation:
          "通知仍指向旧会话所以按钮无效，锁屏读取的是会话元数据所以显示旧封面，两个症状指向同一类同步问题。",
      },
      {
        q: "后台播放被停止、通知残留，正确的改造是？",
        options: [
          "把播放放到普通后台服务",
          "使用 mediaPlayback 前台服务持有会话与通知，服务停止时同步释放会话并移除通知",
          "只在亮屏时播放",
          "用广播接收器定时重启播放",
        ],
        answer: 1,
        explanation:
          "后台播放需要 mediaPlayback 前台服务，生命周期与通知必须一致，否则会留下无法操作的媒体卡片。",
      },
      {
        q: "要保证系统入口一致，最关键的工程约束是？",
        options: [
          "所有状态变更都通过唯一的发布出口同步到会话",
          "每个回调里各自更新通知",
          "只在页面可见时发布状态",
          "把进度更新频率提高到每帧",
        ],
        answer: 0,
        explanation:
          "状态来源越多越需要一个统一出口，否则通知、锁屏与媒体面板会各自停留在不同版本的状态上。",
      },
    ],
  },
};
