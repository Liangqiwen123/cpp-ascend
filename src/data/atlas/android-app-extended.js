// Native Atlas · Android 客户端工程（domainId: android-app）· 进阶专题
// 与 android-app.js 保持同一写法：先讲系统机制，再讲取舍与失败模式，最后给可观测性与面试追问。
// 代码片段为示意，省略了 import 与部分样板代码。

export const ANDROID_APP_EXTENDED_TOPICS = [
  {
    id: "android-permissions-privacy",
    domainId: "android-app",
    module: "平台能力",
    title: "运行时权限、照片选择器与隐私边界",
    subtitle: "权限不是一次弹窗，而是系统替你向用户解释数据用途的长期契约。",
    minutes: 42,
    difficulty: 3,
    tags: ["运行时权限", "Scoped Storage", "Photo Picker", "隐私审计"],
    keyPoints: [
      "权限组只是弹窗聚合单位，运行时授予与校验都以单个权限为准",
      "shouldShowRequestPermissionRationale 为 false 既可能是首次申请，也可能是永久拒绝",
      "Android 11 起连续拒绝两次会静默失败，必须提前设计降级路径",
      "照片选择器让“读取整个相册”变成“用户选择若干文件”，是权限最小化的首选",
      "Scoped Storage 之后，应用私有目录、MediaStore、SAF 是三条清晰的写入通道",
    ],
    sections: [
      {
        type: "p",
        text: "权限模型有三层：manifest 里的 uses-permission 决定安装期可见性与商店审核口径，AppOps 记录运行时的实际门控状态，checkSelfPermission 读到的只是其中一层的快照。从 Android 6.0（API 23）开始，dangerous 权限改为运行时申请，用户授予的最小单位是单个权限，但系统把同组权限合并成一次弹窗展示，于是“权限组”长期被误解为安全边界。实际上从 Android 8.0 起，同组内已授予任一权限后再申请同组其他权限，系统会直接授予且不弹窗；到 Android 11，连续拒绝两次后第三次申请不再显示弹窗，而是立即回调失败。这两条行为说明：权限组只是文案与体验的聚合单位，真正需要逐条校验的是每个权限本身，任何“申请了 A 就等于拿到 B”的假设都会在版本升级时出事。",
      },
      {
        type: "h",
        text: "授权不是一个布尔值",
      },
      {
        type: "p",
        text: "checkSelfPermission 只返回 GRANTED 或 DENIED，而用户的真实态度至少有四种：未决定、本次允许、仅本次允许、永久拒绝。shouldShowRequestPermissionRationale 常被当成判定手段，但它在“首次申请之前”和“永久拒绝之后”都返回 false，两者无法区分。正确做法是持久化一个“是否申请过”的标记，再用 askedBefore && !rationale 推断永久拒绝；更稳的做法是不推断，直接尝试申请并观察回调，失败就进入降级 UI。Android 11 又引入了两个改变前提的机制：一次性授权会在应用离开后台后失效，长期未使用的应用权限会被自动重置。因此授权结果不能缓存到内存里长期复用，每次真正访问敏感数据前都要重新校验，且要准备好用户从设置页返回后状态已经变化的情况。",
      },
      {
        type: "code",
        title: "注册时机、永久拒绝判定与设置页兜底",
        language: "kotlin",
        code: `class ScanFragment : Fragment() {
    private val prefs by lazy { requireContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE) }

    // registerForActivityResult 必须在 STARTED 之前调用，放在属性初始化里最安全
    private val askCamera = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        prefs.edit().putBoolean(KEY_ASKED_CAMERA, true).apply()
        if (granted) openScanner() else showDenied(permanent = isPermanentlyDenied())
    }

    private fun isPermanentlyDenied(): Boolean =
        prefs.getBoolean(KEY_ASKED_CAMERA, false) &&
            !shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)

    private fun showDenied(permanent: Boolean) {
        if (permanent) {
            // 此时再调 requestPermission 不会出现任何 UI，只能引导用户去设置
            startActivity(
                Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", requireContext().packageName, null),
                )
            )
        } else {
            showRationaleThenRequest()
        }
    }
}`,
      },
      {
        type: "p",
        text: "这段代码有两个容易被忽略的细节。第一是注册时机：ActivityResultContract 必须在 STARTED 之前注册，在点击回调里临时注册会直接抛 IllegalStateException；Compose 中用 rememberLauncherForActivityResult 达到同样效果，但同样要求 launcher 在组合期创建。第二是判定顺序：先写 askedBefore，再读 rationale，避免首次申请时被误判成永久拒绝而直接跳到设置页——这是线上差评的常见来源。用户从设置页返回时不会收到权限回调，必须在 onResume 里重新校验并刷新 UI，否则会出现“已经在设置里打开，页面仍然提示无权限”的状态错位。",
      },
      {
        type: "table",
        headers: ["需求", "推荐通道", "权限代价"],
        rows: [
          ["拍摄一张照片", "CAMERA + MediaStore 插入", "仅相机权限，插入自有条目无需存储权限"],
          ["选择已有照片", "PickVisualMedia", "零权限，只授予用户选中的 URI"],
          ["保存图片到相册", "MediaStore.Images + IS_PENDING", "Android 10+ 无需 WRITE_EXTERNAL_STORAGE"],
          ["读取整个相册", "READ_MEDIA_IMAGES（33+）", "敏感权限，需商店声明理由，优先考虑选择器"],
          ["选择任意文档", "ACTION_OPEN_DOCUMENT", "无权限，持久 URI 授权适合长期引用"],
          ["读写任意路径", "MANAGE_EXTERNAL_STORAGE", "仅文件管理器等极少数品类，审核严格"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "targetSdk 33 之后，READ_EXTERNAL_STORAGE 对媒体文件不再生效",
        text: "图片、视频、音频必须迁移到 READ_MEDIA_IMAGES / VIDEO / AUDIO。Android 14 又加入“仅选择的照片”部分授权：READ_MEDIA_IMAGES 可能被拒，而 READ_MEDIA_VISUAL_USER_SELECTED 被授予。代码必须同时处理完整授权、部分授权、拒绝三种结果，否则用户选了部分照片却看到空白页。",
      },
      {
        type: "h",
        text: "分区存储把“能写哪里”变成架构问题",
      },
      {
        type: "p",
        text: "Scoped Storage 在 Android 10 引入，targetSdk 30 起强制执行，它把文件访问拆成三条通道。应用私有目录（filesDir、cacheDir、getExternalFilesDir）不需要任何权限，随卸载清除，适合缓存与草稿；MediaStore 管理共享媒体，应用插入自己创建的条目时不需要写权限，配合 IS_PENDING 标记可以实现“写完再发布”，避免相册里出现半张图；SAF 让用户主动选择文件或目录，应用拿到的是可持久化的 URI 授权，适合文档类场景。三者之外还有一条历史通道 MANAGE_EXTERNAL_STORAGE，只对文件管理器、备份、杀毒等极少数品类开放，普通应用申请会被商店驳回。真正需要警惕的是路径依赖：把绝对路径存进数据库、把 File 传给第三方 SDK，在分区存储下都会失效，正确做法是持久化 content:// URI 并配合 DocumentFile 或 ContentResolver 流式读写。",
      },
      {
        type: "p",
        text: "照片选择器是权限最小化最成功的系统能力。Android 13 内置系统级选择器，Android 11 及以上通过 Google Play 系统更新下发，应用用 PickVisualMedia 契约即可调用，完全不需要声明读媒体权限：用户只把选中的若干 URI 授权给应用，其余相册内容不可见。批量选择有上限，超过 MediaStore.getPickImagesMaxLimit() 会抛异常；选择器不可用时应回退到 ACTION_OPEN_DOCUMENT，而不是退回申请 READ_MEDIA_IMAGES。要注意授权的生命周期：选择器给出的读权限是临时的，进程重启或设备重启后可能失效，需要长期引用时必须把内容复制到私有目录，或改用 OPEN_DOCUMENT 并调用 takePersistableUriPermission——后者只对文档类 URI 有效。选择器也有边界：返回的 URI 可能指向云端媒体，openInputStream 需要网络与账号授权，耗时远高于本地文件，批量导入应放在 IO 线程并展示进度；如果业务确实需要遍历整个相册做智能分类，仍然要回到 READ_MEDIA_IMAGES 的申请流程并在商店声明用途，两者不能互相替代。",
      },
      {
        type: "code",
        title: "用系统选择器替代相册读权限",
        language: "kotlin",
        code: `// Compose 中：rememberLauncherForActivityResult 必须在组合期创建
val pickMedia = rememberLauncherForActivityResult(
    ActivityResultContracts.PickMultipleVisualMedia(maxItems = 10)
) { uris -> viewModel.attach(uris) } // 全程不申请 READ_MEDIA_IMAGES

val request = PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)

val openDocument = rememberLauncherForActivityResult(
    ActivityResultContracts.OpenDocument()
) { uri -> uri?.let(viewModel::attach) }

if (ActivityResultContracts.PickVisualMedia.isPhotoPickerAvailable(context)) {
    pickMedia.launch(request)
} else {
    // 老系统回退到 SAF，依然不申请读媒体权限
    openDocument.launch(arrayOf("image/*"))
}

// 长期使用前把内容落到私有目录，临时授权不可依赖
suspend fun copyIntoStorage(uri: Uri): File = withContext(Dispatchers.IO) {
    val target = File(context.filesDir, "avatar_\${System.currentTimeMillis()}.jpg")
    context.contentResolver.openInputStream(uri)!!.use { input ->
        target.outputStream().use { output -> input.copyTo(output) }
    }
    target
}`,
      },
      {
        type: "p",
        text: "隐私合规的重心正在从“拿到权限”转向“证明没有滥用”。Android 12 的隐私指示器会在相机、麦克风被访问时显示绿点，隐私仪表盘按天汇总哪些应用访问了位置、相机、麦克风；这些能力底层都基于 AppOps 的 startOp / finishOp 记录，也就是说系统在每次敏感 API 调用点都会留下痕迹，而不是只看权限是否授予。开发者侧可以用 AppOpsManager.OnOpNotedCallback 在进程内监听自己的敏感调用，做自检与埋点，尽早发现第三方 SDK 的越权访问；Android 11 起还可以用 attributionTag 把调用归属到具体模块，让审计数据能区分是业务代码还是某个广告库触发的。广告标识符同样在收紧：Android 13 起 targetSdk 33 的应用必须声明 AD_ID 权限才能读取，用户可以随时重置或直接删除广告 ID，删除后读到的是全零值，任何以此做归因的方案都要有兜底。",
      },
      {
        type: "p",
        text: "隐私沙盒是另一条路线：用 Topics 表达兴趣、用 Protected Audience 做端上竞价、用 Attribution Reporting 做聚合归因，把跨应用追踪下沉到系统提供的受限接口。Google 在 2025 年宣布暂停 Android 上这套计划的推进，因此在 2026 年做架构时不应把 Sandbox API 当作近期依赖；但方向仍然成立——减少稳定标识符、把计算放到端上、用聚合与差分隐私代替原始数据上报。落到工程上就是三件事：权限申请与用户当前意图对齐（点“扫码”时才申请相机，而不是启动时批量申请）、默认申请最弱的能力（先粗略定位，需要导航时再升级为精确）、每个被拒路径都有可用的降级功能。批量申请是最差实践，用户无法理解一串权限与哪个功能相关，拒绝率会显著上升。",
      },
      {
        type: "list",
        items: [
          "每个 dangerous 权限是否都能回答“拒绝后功能如何降级”",
          "是否存在把 rationale 返回值当作“已授权”判断的代码",
          "targetSdk 升级后，READ_EXTERNAL_STORAGE、后台定位、通知权限是否需要迁移",
          "第三方 SDK 通过 manifest 合并引入了哪些权限，能否用 tools:node=remove 去掉",
          "敏感能力是否有审计日志，能否在隐私仪表盘之外自证调用来源",
        ],
      },
      {
        type: "p",
        text: "失败模式高度集中。在 Application.onCreate 里批量申请权限，会在冷启动首帧弹出系统对话框，既遮挡内容又拿不到用户上下文；把权限状态缓存在单例里，遇到一次性授权到期或权限自动重置就会持续失败；忽略 Android 14 的前台服务类型要求，会在启动定位、录音、数据同步时直接抛 SecurityException；依赖 MANAGE_EXTERNAL_STORAGE 解决“文件找不到”，则会在审核阶段被拒。还有一个跨版本的坑：应用被强制停止后，通知渠道、JobScheduler 任务与部分运行时状态会被重置，但已授予的权限通常保留，测试时要覆盖这条路径。把这些检查前置到设计评审，比在灰度阶段看崩溃率便宜得多。权限策略还会随 targetSdk 每年推进而变化，升级前先跑一遍全量权限矩阵，是最低成本的对冲。",
      },
    ],
    interview: [
      {
        q: "为什么 shouldShowRequestPermissionRationale 不能单独用来判断“永久拒绝”？",
        a: "它在两种完全不同的情况下都返回 false：应用从未申请过该权限，以及用户已经选择不再询问。只看返回值无法区分二者，于是首次申请就会被误判成永久拒绝，直接把用户丢到设置页，体验极差。可行的做法是自己持久化“是否申请过”，用 askedBefore && !rationale 推断；更稳的是不推断，直接发起申请并观察回调，失败后再决定展示解释还是设置入口。还要注意 Android 11 的“连续拒绝两次后静默失败”：此时 rationale 仍然是 false，但用户并没有勾选过任何“不再询问”，逻辑上属于系统替你做了决定。最后的兜底是每次都重新 checkSelfPermission，因为授权可能被一次性策略、自动重置或工作资料策略收回。",
        level: "高频",
      },
      {
        q: "照片选择器相比申请 READ_MEDIA_IMAGES 有哪些实际收益？长期保存 URI 要注意什么？",
        a: "收益有三层：权限面从“整个相册”缩小到“用户选中的文件”，没有敏感权限就不需要商店声明理由，也就不会被权限审查拖慢发版；交互上使用系统 UI，用户熟悉且不需要应用自己实现相册浏览器；兼容性上 Android 11 及以上由 Play 系统更新下发，低版本可以回退到 SAF，全程不申请读媒体权限。代价是选择器只返回 URI，应用拿不到完整的媒体元数据与目录结构，做批量管理类功能会受限。长期保存要注意授权是临时的：进程或设备重启后可能失效，正确做法是把内容复制到应用私有目录并按需清理，或改用 ACTION_OPEN_DOCUMENT 后调用 takePersistableUriPermission。批量数量还要受 getPickImagesMaxLimit 约束，超过会直接抛异常而不是截断。",
        level: "高频",
      },
      {
        q: "分区存储下，一个需要导出报表文件的应用应该把文件写到哪里？",
        a: "先看文件是否需要被其他应用长期访问。如果是用户主动导出的文档，用 ACTION_CREATE_DOCUMENT 让用户选位置，应用只写 URI，既不需要权限也不会在卸载后留下孤儿文件；如果是应用自己产生的缓存或中间产物，写 getExternalFilesDir 或 cacheDir，无需权限但会随卸载清除，不能当作长期存储。如果要出现在系统相册或下载列表里，用 MediaStore 对应集合插入，配合 IS_PENDING 保证原子发布，Android 10 起插入自有条目不需要写权限。尽量避免 MANAGE_EXTERNAL_STORAGE，它只对文件管理等极少数品类开放。迁移旧代码时最容易出问题的是把绝对路径持久化，应该改成保存 content:// URI，并通过 ContentResolver 流式读写，否则换设备或换系统版本就会读不到文件。",
        level: "进阶",
      },
      {
        q: "设计一个“扫码登录”功能的权限流程，你会怎么安排时机与降级？",
        a: "时机上把申请绑定到用户点击“扫码登录”的瞬间，而不是进入登录页就申请，这样弹窗出现时用户能立刻理解用途。申请前先用 checkSelfPermission 判断，已授权直接打开相机；未授权时展示一屏自己的说明（为什么要相机、数据是否上传），再由用户点击触发系统弹窗，避免系统弹窗与自定义说明同时出现。被拒后区分两种情况：普通拒绝展示“再次授权”按钮，永久拒绝则展示“去设置开启”并提供手动输入验证码的替代路径。相机不可用还要考虑硬件与策略限制，例如设备被 MDM 禁用相机，此时 requestPermission 会直接失败。整个流程要保证用户从设置页返回后自动恢复，不要求重新走一遍登录。",
        level: "进阶",
      },
      {
        q: "AppOps 与运行时权限是什么关系？为什么同一个权限在不同调用点表现不同？",
        a: "运行时权限回答“这个应用有没有被授予这项能力”，AppOps 回答“这一次调用是否被允许执行”。系统在敏感 API 的调用点做 op 检查，op 的状态可以是 allowed、ignored、errored，还可能被系统策略、隐私开关或应用自身的限制临时覆盖，所以会出现权限已授予但调用仍失败的情况。AppOps 还承载了归因信息：从 Android 11 起调用可以携带 attributionTag，Android 12 的隐私指示器依据 startOp / finishOp 的时间窗口点亮绿点，隐私仪表盘则按 op 汇总。对开发者来说，AppOpsManager.OnOpNotedCallback 能在进程内观察敏感调用，是排查第三方 SDK 越权最直接的工具；它只能观察，不能绕过系统判定。",
        level: "系统",
      },
      {
        q: "Android 11 的权限自动重置与一次性授权在系统层是怎么实现的？对后台任务有什么影响？",
        a: "自动重置由系统对长期未使用的应用执行，判定依据是最后一次活跃时间与权限的最后访问时间，命中后把运行时权限恢复为未授予，效果接近用户手动撤销，但不会删除应用数据。一次性授权则在应用离开前台一段时间后由系统主动撤销，实现上依赖对进程前台状态的跟踪，因此“离开前台”的判定与多窗口、前台服务、画中画都有交互。对后台任务的影响很直接：一个每晚运行的同步任务如果依赖读通讯录或读媒体，可能在用户毫不知情时因权限被收回而失败，且失败原因不是网络。工程上的应对是把权限校验放在任务执行入口，失败时记录明确的原因并降级为“仅同步本地数据”，而不是无限重试；同时不要假设授权是永久的，任何跨天运行的逻辑都要重新检查。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "targetSdk 33 的应用要读取用户相册里的图片，最合适的做法是？",
        options: [
          "申请 READ_EXTERNAL_STORAGE，它在 33 上仍然覆盖图片",
          "申请 READ_MEDIA_IMAGES，并在启动时立即弹出授权框",
          "使用 PickVisualMedia 让用户选择具体图片，不申请读媒体权限",
          "申请 MANAGE_EXTERNAL_STORAGE，一次性解决所有文件访问",
        ],
        answer: 2,
        explanation: "照片选择器只把用户选中的 URI 授权给应用，权限面最小，也无需在商店声明敏感权限理由。READ_EXTERNAL_STORAGE 从 targetSdk 33 起对图片、视频、音频失效；MANAGE_EXTERNAL_STORAGE 仅对极少数品类开放。",
      },
      {
        q: "shouldShowRequestPermissionRationale 返回 false，可以得出什么结论？",
        options: [
          "用户一定选择了“不再询问”",
          "权限一定已经被授予",
          "可能是首次申请，也可能是永久拒绝，需要结合是否申请过判断",
          "系统不支持运行时权限",
        ],
        answer: 2,
        explanation: "该方法只在“应该向用户解释”时返回 true，首次申请前与永久拒绝后都返回 false，因此必须自己记录是否申请过，不能单独作为永久拒绝的判据。",
      },
      {
        q: "在 Android 10 及以上，应用把自己生成的图片写入 MediaStore 相册，通常需要什么权限？",
        options: [
          "WRITE_EXTERNAL_STORAGE",
          "READ_MEDIA_IMAGES",
          "不需要存储权限，插入自有条目即可",
          "MANAGE_EXTERNAL_STORAGE",
        ],
        answer: 2,
        explanation: "分区存储下，应用向 MediaStore 插入自己创建的媒体条目不需要写权限，配合 IS_PENDING 可以先写完再发布；WRITE_EXTERNAL_STORAGE 在 Android 11 起已基本失去作用。",
      },
    ],
  },
  {
    id: "android-background-work",
    domainId: "android-app",
    module: "平台能力",
    title: "后台任务：WorkManager、前台服务与省电策略",
    subtitle: "后台执行从来不是“进程活着就能干活”，而是一份不断被系统重新谈判的配额合同。",
    minutes: 45,
    difficulty: 3,
    tags: ["WorkManager", "前台服务", "Doze", "JobScheduler"],
    keyPoints: [
      "Doze 是设备级休眠，App Standby 是按使用频率分配配额，两者叠加决定任务能否执行",
      "WorkManager 保证“最终会跑”，不保证“立刻跑”，需要即时性应改用 expedited 或前台服务",
      "前台服务在 Android 12 起不能随意从后台启动，Android 14 起必须声明类型并持有对应权限",
      "Retry 不是免费的：必须在 Worker 内自限次数，否则服务端故障会变成无限重试风暴",
      "任何后台同步都要有前台补同步与可观测时延，不能把数据新鲜度押在调度器上",
    ],
    sections: [
      {
        type: "p",
        text: "后台执行能力经历了三次明显收紧：Android 6.0 引入 Doze，让设备在静止熄屏时整体休眠；Android 8.0 限制后台服务，应用退到后台约一分钟后服务被停止，同时收紧隐式广播；Android 12 起禁止从后台启动前台服务，Android 14 又要求前台服务声明类型并持有对应权限。这条演进线的方向很一致：系统不再相信应用会自觉省电，而是把“何时可以执行”的决定权收回到调度器手里。工程上的推论是，任何依赖“进程还活着所以定时器还能跑”的设计都会随版本失效，正确的抽象是声明任务的目标与约束（需要网络、需要充电、可以延迟多久），由系统决定执行时机。把需求翻译成约束之前，先问一句：这件事晚十分钟做，用户会察觉吗？答案决定了应该用 WorkManager、前台服务，还是根本不该在端上做。",
      },
      {
        type: "h",
        text: "Doze 与 App Standby 是两套独立的节流",
      },
      {
        type: "p",
        text: "Doze 是设备级状态：屏幕关闭、未充电、设备静止一段时间后进入 idle，网络访问被挂起，JobScheduler 任务与普通 Alarm 被推迟，WakeLock 被忽略，只有 setAndAllowWhileIdle 与 setExactAndAllowWhileIdle 这类显式闹钟还能穿透，但每个应用在 idle 期间大约每 9 分钟才允许一次。系统会周期性打开维护窗口（maintenance window）集中放行被推迟的任务，窗口间隔随静止时间延长而变稀疏，从一小时逐步拉长到数小时。App Standby 则是应用级：系统按最近使用频率把应用分到 active、working set、frequent、rare、restricted 五个桶，桶决定 Job 与 Alarm 的配额，长期不用的应用配额会被压到极低甚至为零。两者是乘法关系：设备进了 Doze，再活跃的应用也要等维护窗口；应用被丢进 rare 桶，设备醒着也拿不到几次执行机会。测试时不要只测一种，adb shell dumpsys deviceidle force-idle 配合 dumpsys battery unplug 可以模拟 Doze，am set-standby-bucket 可以手动把应用压到 rare。",
      },
      {
        type: "table",
        headers: ["机制", "执行保证", "典型场景", "主要代价"],
        rows: [
          ["WorkManager 一次性任务", "持久化、约束满足后执行、重启后恢复", "同步、上传、清理缓存", "调度延迟不可控"],
          ["WorkManager 周期任务", "最小间隔 15 分钟，不保证准点", "日志上报、内容预取", "频率低，受 Doze 影响明显"],
          ["Expedited work", "尽快执行，受配额限制", "发消息、用户正在等待的短任务", "配额耗尽需降级策略"],
          ["前台服务", "立即执行，进程优先级高", "导航、通话、录音、投屏", "常驻通知、类型与权限、商店审核"],
          ["AlarmManager 精确闹钟", "指定时刻触发", "闹钟、日历提醒、用药提醒", "需要精确闹钟权限，耗电且审核敏感"],
          ["FCM 高优先级消息", "由服务端唤醒设备", "即时消息、通话邀请", "依赖推送通道与用户通知授权"],
        ],
      },
      {
        type: "p",
        text: "WorkManager 的模型值得逐项拆开：WorkRequest 描述“做什么”和“什么时候允许做”，Constraints 表达网络、充电、电量、存储、空闲等前置条件，Worker 描述执行体，Result 表达结果语义（success、failure、retry）。它把任务持久化在本地数据库里，进程被杀、设备重启后仍会恢复，这是它相对自己写 Handler 或 Service 的核心价值。几个硬约束必须记住：周期任务最小间隔 15 分钟且不支持 expedited、不支持链式依赖，输入输出 Data 总量约 10KB，Worker 默认只有 10 分钟执行窗口，超时会被停止。调度语义上，一次性任务可以用 beginWith / then 串成有向图，唯一任务用 enqueueUniqueWork 配 KEEP、REPLACE、APPEND 三种策略，这是做“同一账号只跑一个同步”的标准手段。观察状态用 getWorkInfosByTagFlow，而不是自己维护一份内存标志位。",
      },
      {
        type: "code",
        title: "带退避、约束与唯一性的同步任务",
        language: "kotlin",
        code: `class SyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val cursor = inputData.getInt(KEY_CURSOR, 0)
        return try {
            val page = api.sync(cursor) // 服务端按 cursor 幂等去重
            setProgress(workDataOf(KEY_SYNCED to page.count))
            if (page.hasMore) Result.retry() else Result.success()
        } catch (e: IOException) {
            // 网络类错误值得重试，但要自己封顶，系统不会替你停
            if (runAttemptCount >= 5) Result.failure() else Result.retry()
        } catch (e: HttpException) {
            // 5xx 可重试，4xx 重试没有意义
            if (e.code() in 500..599) Result.retry() else Result.failure()
        }
    }

    companion object {
        const val KEY_CURSOR = "cursor"
        const val KEY_SYNCED = "synced"
    }
}

val request = OneTimeWorkRequestBuilder<SyncWorker>()
    .setConstraints(
        Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .setRequiresBatteryNotLow(true)
            .build()
    )
    .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
    .setInputData(workDataOf(SyncWorker.KEY_CURSOR to cursor))
    .addTag("sync")
    .build()

WorkManager.getInstance(context)
    .enqueueUniqueWork("sync-account", ExistingWorkPolicy.KEEP, request)`,
      },
      {
        type: "p",
        text: "重试是这块最容易出事故的地方。Result.retry() 会按退避策略重新排队，指数退避的上限是 5 小时，但重试次数本身没有上限——如果服务端持续 5xx，任务会一直重排，既消耗电量又在恢复瞬间形成重试风暴。正确做法是在 Worker 里用 runAttemptCount 封顶，并区分可重试错误（超时、连接失败、5xx、429 带 Retry-After）与不可重试错误（4xx、鉴权失败、数据校验失败），后者应直接 failure 并上报，而不是耗在退避队列里。约束也不是越多越好：同时要求联网、充电、电量充足，等于把执行窗口压缩到深夜充电时，用户第二天打开应用看到的仍是旧数据。业务上的正确姿势是“后台尽力同步 + 前台进入时补一次”，把约束当作省电手段而不是正确性保证。幂等同样重要：WorkManager 的语义是至少一次，任务可能因为进程死亡在成功后被重跑，所有写操作都要能安全重复执行。",
      },
      {
        type: "h",
        text: "前台服务与 expedited：花钱买即时性",
      },
      {
        type: "p",
        text: "前台服务是唯一能长期占用 CPU 与网络的常规手段，代价是必须展示不可忽略的通知，并且受越来越细的类型约束。Android 12 起，从后台启动前台服务会抛 ForegroundServiceStartNotAllowedException，例外包括高优先级 FCM 消息、精确闹钟触发的广播、用户可见的组件交互等；Android 14 起必须在 manifest 声明 foregroundServiceType 并申请对应权限，例如数据同步用 dataSync 配 FOREGROUND_SERVICE_DATA_SYNC，媒体播放用 mediaPlayback 配 FOREGROUND_SERVICE_MEDIA_PLAYBACK，且相机、麦克风、定位这类“使用中权限”不允许在后台启动对应类型。Android 15 又给 dataSync 与 mediaProcessing 加了累计 6 小时/24 小时的上限，超时后系统会回调 onTimeout 并要求停止。调用 startForegroundService 之后必须在 5 秒内调用 startForeground，否则会 ANR 或崩溃，这是线上最常见的 ForegroundServiceDidNotStartInTimeException 来源。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要在后台“顺手”起一个前台服务",
        text: "推送到达、广播接收、WorkManager 的 doWork 里直接 startForegroundService，都可能在目标版本上被系统拦截。应先用 WorkManager 的 expedited 任务表达意图，或让用户通过可见操作触发；确实需要时捕获异常并降级为通知提醒，而不是让崩溃率上升。",
      },
      {
        type: "code",
        title: "Expedited 任务：配额、降级与前台通知",
        language: "kotlin",
        code: `class SendMessageWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result = runCatching { api.send(messageId) }
        .fold(onSuccess = { Result.success() }, onFailure = { Result.failure() })

    // Android 12 以下 expedited 由前台服务实现，必须提供通知内容，否则抛异常
    override suspend fun getForegroundInfo(): ForegroundInfo =
        ForegroundInfo(NOTIFICATION_ID, buildSendingNotification())

    companion object { const val NOTIFICATION_ID = 1001 }
}

val send = OneTimeWorkRequestBuilder<SendMessageWorker>()
    .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
    .build()`,
      },
      {
        type: "p",
        text: "Expedited work 是在“WorkManager 的可靠性”和“前台服务的即时性”之间取的折中：Android 12 及以上走 expedited job，系统会尽量提前执行，但配额有限，配额耗尽时按 OutOfQuotaPolicy 决定是降级成普通任务继续排队，还是直接丢弃。发消息、上传头像这类用户正在等待的短任务适合 expedited；耗时几分钟以上的下载或转码应显式升级为前台服务，并承担通知与类型成本。还要注意 Doze 与前台服务的交互：进入 Doze 后即使有前台服务，网络也可能被切断，音频播放、导航这类场景之所以不受影响，是因为系统对特定类型与场景做了豁免，而不是前台服务本身有特权。厂商定制 ROM 的省电策略又是另一层，自启动管理、后台清理会绕过 AOSP 规则，因此线上必须能观测到“任务被排队但从未执行”的比例。",
      },
      {
        type: "p",
        text: "选型的判断顺序可以固定下来。第一，这件事能否推迟到用户下次打开应用时做？能推迟就不要后台执行，进入前台时补一次的成本最低、最可靠。第二，是否必须由服务端在特定时刻触发？是则用 FCM，让推送承担唤醒职责，端上只负责处理。第三，用户是否明确知道并期待它正在进行？是则用前台服务，配正确的类型与通知。第四，其余情况一律用 WorkManager，按需加约束与退避。AlarmManager 只保留给真正的时钟语义，例如闹钟、日历提醒、用药提醒，因为精确闹钟权限在 Android 12 起需要用户单独授予，滥用的代价是审核与用户信任。把这套顺序写进技术方案模板，可以避免每个需求都重新争论一遍。",
      },
      {
        type: "list",
        items: [
          "任务是否声明了唯一名称，重复触发时是 KEEP、REPLACE 还是 APPEND",
          "重试是否有次数上限，4xx 与 5xx 是否分开处理",
          "Worker 输入输出是否控制在 10KB 以内，大对象是否已落盘只传 id",
          "前台服务是否声明了类型与权限，startForeground 是否在 5 秒内完成",
          "是否有“排队到执行”的时延与失败原因埋点，能否区分 Doze、配额与厂商限制",
        ],
      },
      {
        type: "p",
        text: "失败模式往往不是崩溃，而是静默不执行。周期任务写成 15 分钟一次就以为能准点跑，实际在 Doze 下可能几小时才执行一次；把同步结果只写进内存，任务成功但进程已被杀，用户看到的是没同步；在 Worker 里直接操作 UI 或持有 Activity 引用，任务重启后拿到的是空对象；用 Data 传 Bitmap 或长列表，超过 10KB 直接抛异常。可观测性上至少要有三个指标：入队到开始执行的时延分布、失败原因分类、以及“约束长期不满足”的任务数量。再配合 adb shell dumpsys jobscheduler 查看系统视角的排队情况，cmd jobscheduler run -f 包名 任务 id 强制触发一次，基本能覆盖大部分线上排查。最后提醒一句：WorkManager 的数据库会在应用升级、降级、多进程场景下出现迁移与锁竞争问题，多进程应用应把 WorkManager 初始化收敛到主进程。",
      },
    ],
    interview: [
      {
        q: "WorkManager 与前台服务分别解决什么问题？什么时候必须用后者？",
        a: "WorkManager 解决的是“可延迟但必须完成”的任务：它把任务持久化，按约束与系统配额调度，进程死亡或设备重启后仍会重试，适合同步、上传、清理这类晚一点也没关系的场景。前台服务解决的是“现在就要持续运行且用户知情”的任务：它把进程优先级提到前台，配合常驻通知，适合导航、录音、通话、媒体播放。判断标准是即时性与用户可见性：用户正在等待且不能中断，就必须用前台服务；能等、只是别忘了，就用 WorkManager。两者可以组合，长任务用 WorkManager 的 setForeground 升级为前台服务，但同样要满足类型、权限与超时限制，不能把它当成绕过限制的后门。",
        level: "高频",
      },
      {
        q: "Doze 和 App Standby 有什么区别？为什么测试时两个都要覆盖？",
        a: "Doze 是设备级休眠：屏幕关闭、未充电、设备静止后进入 idle，网络与 Job 被整体挂起，只留维护窗口和少量豁免闹钟。App Standby 是应用级配额：系统按使用频率把应用分到 active 到 restricted 五个桶，桶决定它能拿到多少 Job 与 Alarm 机会。两者独立生效又相互叠加：设备醒着但应用在 rare 桶，任务照样跑不了几次；应用很活跃但设备进了 Doze，也要等维护窗口。只测其中一种会漏掉大量线上问题，比如“充电时正常、拔电后延迟数小时”，或“常用机正常、备用机一周不同步”。测试时用 dumpsys deviceidle force-idle 模拟设备休眠，用 am set-standby-bucket 把应用压到 rare，再观察任务的排队时延与最终执行情况，比看日志猜更可靠。",
        level: "高频",
      },
      {
        q: "为什么说 Result.retry() 必须有上限？你会怎么设计重试策略？",
        a: "退避策略只控制间隔，不控制次数：指数退避的间隔上限是 5 小时，但任务可以无限次重排。如果服务端持续故障，所有客户端会同时进入退避并在同一时间窗口重试，形成重试风暴，既打垮服务端也耗光用户电量。设计上先做错误分类：连接失败、超时、5xx、429 可重试，4xx、鉴权失败、数据非法不可重试。再做次数上限，比如 5 次后 failure 并上报，把恢复责任交给下次前台刷新或下一次调度。间隔上使用指数退避加抖动，避免同批次客户端同步撞车，服务端返回 Retry-After 时优先遵循。最后保证幂等，因为 WorkManager 是至少一次语义，任务可能在成功后被重跑，写操作要能安全重复。",
        level: "进阶",
      },
      {
        q: "Android 14 之后前台服务有哪些新约束？设计一个长时上传功能要注意什么？",
        a: "Android 14 要求每个前台服务在 manifest 声明 foregroundServiceType，并申请对应权限，例如 dataSync 需要 FOREGROUND_SERVICE_DATA_SYNC；类型还决定能否在后台启动，涉及相机、麦克风、定位的类型必须在前台且有使用中权限时才能启动。Android 15 又给 dataSync 与 mediaProcessing 加了 24 小时内累计 6 小时的上限，超时会回调 onTimeout。设计长时上传时，应该用 WorkManager 承载任务并声明 dataSync 类型的前台服务，在通知里展示进度与取消入口，同时处理配额耗尽与超时：暂停并保留断点，等用户下次打开应用时续传。不要假设前台服务能无限期运行，也不要在用户没有预期时弹出常驻通知，那会被视为滥用。",
        level: "进阶",
      },
      {
        q: "从系统调度角度看，一个 WorkManager 任务从入队到执行经历了什么？",
        a: "入队时 WorkManager 把 WorkSpec 写入自己的 Room 数据库，并向系统调度器注册约束监听。约束满足时，它把任务提交给 JobScheduler（或 AlarmManager 加广播的兼容路径），由 JobSchedulerService 按 uid 的 standby 桶、Doze 状态与配额决定何时真正拉起进程。执行期间 WorkManager 通过 JobService 的 engine 调用 Worker，并用 WakeLock 保证不中断；任务完成后写回状态并通知观察者。进程死亡时任务仍是 ENQUEUED，系统重启后 WorkManager 的 RescheduleReceiver 与 ForceStopRunnable 会重新对齐数据库与系统调度器。这条链路解释了为什么“约束满足”不等于“立刻执行”：中间还隔着配额、Doze 与厂商策略三层。",
        level: "系统",
      },
      {
        q: "为什么前台服务在 Doze 下也可能拿不到网络？系统依据什么做豁免？",
        a: "Doze 的网络限制作用在 uid 级别，由 NetworkPolicyManagerService 维护白名单，而不是看进程优先级。进入 idle 后，除白名单外的 uid 默认被禁止访问网络，前台服务只改变进程的 oom_adj 与调度优先级，不会自动进入网络白名单。真正的豁免来自系统对特定场景的判定：临时白名单（temp whitelist）由高优先级 FCM、精确闹钟、用户交互等事件触发，持续几十秒到几分钟；常驻白名单只给系统应用与运营商应用。所以导航、通话能持续联网，是因为它们拿到了临时白名单或属于豁免类型，而不是因为“前台服务”这个身份。理解这一点，就不会在设计里假设前台服务等于网络可用，也能解释为什么短时上传成功、长时上传在息屏后失败。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一个每 15 分钟执行一次的 WorkManager 周期任务，在设备进入 Doze 后最可能的表现是？",
        options: [
          "严格每 15 分钟执行一次，WorkManager 会唤醒设备",
          "完全不再执行，直到设备退出 Doze",
          "推迟到维护窗口批量执行，实际间隔可能长达数小时",
          "立即失败并回调 Result.failure",
        ],
        answer: 2,
        explanation: "Doze 会推迟 Job 与 Alarm，维护窗口随静止时间延长而变稀疏。周期任务的最小间隔只是下限，不代表准点执行；需要精确时刻应使用 AlarmManager 的精确闹钟。",
      },
      {
        q: "关于 expedited work 的 OutOfQuotaPolicy，下列说法正确的是？",
        options: [
          "配额耗尽时一定抛异常",
          "可以选择降级为普通任务继续排队，或直接丢弃该任务",
          "配额只对 Android 12 以下生效",
          "expedited 任务不需要处理前台通知",
        ],
        answer: 1,
        explanation: "OutOfQuotaPolicy 提供 RUN_AS_NON_EXPEDITED_WORK_REQUEST 与 DROP_WORK_REQUEST 两种语义，需要业务自己决定能否接受延后或丢弃。Android 12 以下由前台服务实现，必须提供 getForegroundInfo。",
      },
      {
        q: "下列哪种情况最适合使用前台服务而不是 WorkManager？",
        options: [
          "每天凌晨把本地日志打包上传",
          "用户点击开始后持续录制语音备忘录",
          "每周刷新一次离线词库",
          "在网络恢复后补传失败的表单",
        ],
        answer: 1,
        explanation: "录音需要立即开始、持续占用麦克风，且用户明确知情，属于前台服务配 microphone 类型的典型场景。其余三项都可延迟，交给 WorkManager 的约束与重试更省电也更可靠。",
      },
    ],
  },
  {
    id: "android-connectivity-offline",
    domainId: "android-app",
    module: "平台能力",
    title: "网络状态、离线优先与同步可靠性",
    subtitle: "网络不是布尔值，而是一条会反复断开又恢复的事件流。",
    minutes: 44,
    difficulty: 3,
    tags: ["ConnectivityManager", "离线优先", "Outbox", "幂等重试"],
    keyPoints: [
      "onAvailable 只代表有一条可用路由，能否真正上网要看 VALIDATED 能力位",
      "默认网络回调与应用实际使用的网络可能不一致，多网络场景要显式绑定",
      "离线优先的核心是单一数据源加 outbox，UI 永远只读本地",
      "幂等键必须在创建请求时生成，而不是每次重试时重新生成",
      "重试要区分可恢复错误与永久错误，并给退避加抖动避免同步雪崩",
    ],
    sections: [
      {
        type: "p",
        text: "移动网络的第一个认知转变是：连通性不是布尔值，而是一条状态流。设备可能同时连着 Wi-Fi 与蜂窝，Wi-Fi 没有外网但局域网可用，VPN 接管默认路由，强制门户还没认证，用户在飞行模式与弱信号之间反复横跳。ConnectivityManager 用 NetworkCallback 把这些变化表达成事件：onAvailable 表示一条网络的路由可用，onCapabilitiesChanged 表示能力位变化，onLost 表示这条网络消失。坑在于 onAvailable 的语义只是“路由可达”，它可能在 DNS 还没通、强制门户还没认证时就触发。要判断“能不能真的访问互联网”，必须看 NET_CAPABILITY_VALIDATED，或者更彻底地发一次真实请求作为最终裁决。把这两个概念混为一谈，就会出现“有网但请求全失败”的诡异线上问题。",
      },
      {
        type: "h",
        text: "回调语义与多网络现实",
      },
      {
        type: "p",
        text: "注册方式有两种，语义不同。registerDefaultNetworkCallback 跟踪系统为当前应用选定的默认网络，适合绝大多数业务请求；registerNetworkCallback 传入 NetworkRequest，会匹配所有满足条件的网络，适合“找一条不计费的网络下载大文件”这类需求。两者都会在你注册时立刻回调已经满足条件的网络，所以不要假设第一次回调一定发生在网络变化之后。回调运行在 ConnectivityThread 上，不是主线程，更新 UI 必须切回主线程或用 Flow 转换。还有一个容易忽视的细节：如果 NetworkRequest 里直接要求 NET_CAPABILITY_VALIDATED，onAvailable 会被推迟到验证通过之后，启动阶段可能白等几秒；更稳的写法是只要求 INTERNET，在 onCapabilitiesChanged 里读 VALIDATED，自己决定是否放行请求。",
      },
      {
        type: "code",
        title: "把连通性建模成冷流，交给下游去重",
        language: "kotlin",
        code: `class NetworkMonitor(context: Context) {
    private val cm = context.getSystemService(ConnectivityManager::class.java)

    val status: Flow<NetworkStatus> = callbackFlow {
        val request = NetworkRequest.Builder()
            .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            .build() // 刻意不要求 VALIDATED，避免 onAvailable 被推迟

        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                trySend(NetworkStatus.Connected(network, validated = false))
            }

            override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
                trySend(
                    NetworkStatus.Connected(
                        network = network,
                        validated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED),
                        metered = !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED),
                    )
                )
            }

            override fun onLost(network: Network) = trySend(NetworkStatus.Lost)
        }

        cm.registerNetworkCallback(request, callback)
        awaitClose { cm.unregisterNetworkCallback(callback) }
    }.distinctUntilChanged()
}

sealed interface NetworkStatus {
    data class Connected(val network: Network, val validated: Boolean, val metered: Boolean = false) : NetworkStatus
    data object Lost : NetworkStatus
}`,
      },
      {
        type: "table",
        headers: ["要回答的问题", "应读的信号", "常见误判"],
        rows: [
          ["当前有没有网络", "registerDefaultNetworkCallback 收到 onAvailable", "有路由不等于能访问外网"],
          ["能不能真正上网", "NET_CAPABILITY_VALIDATED", "强制门户未认证时为 false"],
          ["是不是计费网络", "NET_CAPABILITY_NOT_METERED 取反", "用户开热点时计费属性会变"],
          ["用户是否开了省流量", "getRestrictBackgroundStatus", "与 metered 是两个独立概念"],
          ["大文件该不该现在下", "UNMETERED 约束 + 前台服务", "只判断 Wi-Fi 会漏掉热点与部分漫游"],
          ["网络切换瞬间该做什么", "onLost 后紧跟 onAvailable", "把第一次失败直接报给用户"],
        ],
      },
      {
        type: "p",
        text: "多网络场景需要显式指定。系统为应用选定的默认网络不一定是你想要的那条：用户连着没有外网的 Wi-Fi，蜂窝其实可用；或者正在用 VPN，实际出口与你以为的运营商不同。要做“支付走蜂窝、下载走 Wi-Fi”这类策略，可以用 requestNetwork 申请一条满足特定传输类型的网络，再用 bindProcessToNetwork 把进程绑定过去，或用 Network.bindSocket 只绑定单个连接。绑定是进程级或连接级的，意味着你必须显式解绑，否则后续请求会一直走那条网络直到它消失。另一个现实是网络切换不是原子的：Wi-Fi 断开到蜂窝接管之间有几秒空窗，这段时间的在途请求必然失败。客户端应该把这种失败识别为“可重试的瞬时错误”，而不是弹出“网络异常”让用户重试，否则用户会在电梯里看到一连串报错。",
      },
      {
        type: "h",
        text: "离线优先不是缓存，而是数据所有权",
      },
      {
        type: "p",
        text: "离线优先的本质是把“数据的唯一可信来源”从服务端挪到本地数据库：UI 只观察 Room 或其他本地存储，网络请求的结果先落库再由数据库驱动界面。这样在线与离线走的是同一条渲染路径，不存在两套状态机。写入方向则需要 outbox 模式：用户的每次修改先在本地事务里写入业务表并追加一条待发送记录，二者在同一个事务中提交，保证不会出现“界面显示已保存但队列里没有”。同步器按顺序取出待发送记录，带上创建时生成的幂等键发给服务端，成功或收到表示“已处理”的响应后删除记录。幂等键必须与业务操作一起生成并持久化，如果每次重试都重新生成，服务端就无法识别重复请求，用户会看到重复下单或重复评论。",
      },
      {
        type: "code",
        title: "Outbox：本地事务 + 幂等键 + 批量确认",
        language: "kotlin",
        code: `@Entity(tableName = "outbox")
data class OutboxEntry(
    @PrimaryKey val id: String,
    val payload: String,
    val idempotencyKey: String, // 创建时生成并落库，重试时复用
    val attempts: Int = 0,
)

@Dao
interface OutboxDao {
    @Query("SELECT * FROM outbox ORDER BY createdAt LIMIT 20")
    suspend fun nextBatch(): List<OutboxEntry>

    @Query("DELETE FROM outbox WHERE id = :id")
    suspend fun ack(id: String)

    @Query("UPDATE outbox SET attempts = attempts + 1 WHERE id = :id")
    suspend fun markAttempt(id: String)
}

class OutboxWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        for (entry in dao.nextBatch()) {
            dao.markAttempt(entry.id)
            val response = api.send(entry.payload, entry.idempotencyKey)
            when {
                response.isSuccessful -> dao.ack(entry.id)
                response.code() == 409 -> dao.ack(entry.id) // 服务端已处理过同一幂等键
                response.code() in 500..599 -> return Result.retry()
                else -> dao.ack(entry.id) // 4xx：重试无意义，转入失败队列并上报
            }
        }
        return if (dao.nextBatch().isEmpty()) Result.success() else Result.retry()
    }
}`,
      },
      {
        type: "p",
        text: "冲突解决要在设计时定好规则，而不是出事再补。常见策略是服务端时间戳加最后写入获胜，简单但会丢更新；按字段合并能保留更多信息，但需要服务端与客户端都理解字段语义；对不可合并的实体（例如订单状态机）更适合拒绝并提示用户。删除也需要建模：本地直接删行会让同步器不知道“这条要删”，应该写墓碑记录或软删除标记，等服务端确认后再物理清除，否则会出现“删了又回来”的经典 bug。分页列表在离线时还要处理“本地有几页、服务端有几百页”的差异，通常的做法是只保证首屏与最近访问的内容可离线，其余按需拉取，并明确告诉用户当前看到的是缓存。这些规则写进接口契约，比散落在各个 Repository 里可靠得多。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "有网络不等于能上网",
        text: "机场 Wi-Fi 已连接但未认证、酒店网络需要付费、VPN 握手失败，都会让 onAvailable 正常触发而请求全部超时。判定顺序应是：有默认网络 → VALIDATED 为真 → 真实请求成功。前两步只能降低误判概率，最终裁决仍要来自一次带超时的轻量请求。",
      },
      {
        type: "p",
        text: "缓存策略决定离线体验的上限。HTTP 层可以用 ETag 与 If-None-Match 做条件请求，命中时服务端返回 304，省流量也省解析；Cache-Control 的 max-age 与 stale-while-revalidate 能表达“先用旧数据、后台再刷新”的语义，配合 OkHttp 的 Cache 目录即可落地。但 HTTP 缓存只覆盖 GET，且按 URL 维度，用户切换账号时必须隔离或清空，否则会把 A 的数据展示给 B。应用层缓存则要区分内存缓存与磁盘缓存：图片用专门的三方库管理，列表数据存 Room，配置类小数据放 DataStore。离线时还要有“数据新鲜度”的表达，比如在界面上标注“更新于 2 小时前”，而不是让用户以为看到的是实时数据。缓存失效策略应该由服务端通过响应头驱动，客户端硬编码过期时间往往在发版后才被发现已经过时。",
      },
      {
        type: "p",
        text: "流量与电量是同一枚硬币的两面。大文件下载应约束为非计费网络，并用前台服务或 WorkManager 的长任务承载；小请求则应合并，避免每输入一个字符就发一次请求。Data Saver 开启时，getRestrictBackgroundStatus 会返回 ENABLED，此时后台同步应暂停或降级为仅在充电时执行；注意它与 metered 不是一回事，用户可能连着 Wi-Fi 但依然开启省流量。弱网下超时设置要分开：连接超时短一些（5 到 10 秒）快速失败，读取超时给足（20 到 30 秒）避免误杀慢响应，整体调用超时兜底。HTTP/2 的多路复用能减少连接建立开销，但在丢包严重的链路上仍会出现队头阻塞，关键请求可以考虑走独立连接或 QUIC。重试一律加抖动，否则服务端恢复的瞬间会被所有客户端同时打满。",
      },
      {
        type: "list",
        items: [
          "是否监听了默认网络而不是轮询 getActiveNetwork",
          "离线时首屏是否来自本地，而不是空白页加 loading",
          "写操作是否走 outbox，幂等键是否在创建时生成并持久化",
          "切换账号时 HTTP 缓存与本地数据库是否隔离",
          "是否有按网络类型拆分的成功率与时延指标，能否定位到具体运营商",
        ],
      },
      {
        type: "p",
        text: "失败模式的共同点是“把网络当成可靠通道”。在 onAvailable 回调里立刻发起大量请求，网络切换时全部失败；把 401 当成可重试错误，退避队列里堆满注定失败的请求；用内存标志位记录“已同步”，进程重启后重复提交；下载任务不校验文件完整性，断点续传拼出损坏的文件；离线时删除本地数据，恢复后无法合并。可观测性上建议至少采集四个维度：按网络类型与运营商分组的请求成功率、同步队列的积压深度与最老记录年龄、重试次数分布、以及从“数据变更”到“服务端确认”的端到端时延。这些指标能区分“服务端慢”“客户端重试策略错”“用户长期离线”三种完全不同的原因，比单看崩溃率有用得多。",
      },
    ],
    interview: [
      {
        q: "onAvailable 回调触发后，为什么请求仍然可能全部失败？",
        a: "onAvailable 的语义是这条网络的路由已经可用，系统可以为它建立 socket，但它不保证链路能到达互联网。典型情况包括强制门户尚未认证、DNS 被劫持或不可用、VPN 隧道未建立完成、以及运营商侧尚未完成鉴权。判断能否真正上网要看 NET_CAPABILITY_VALIDATED，这个能力位由系统的网络验证流程设置，通过后才为真。但 VALIDATED 也不是绝对可靠，验证探针可能被劫持或延迟，所以工程上通常采用三段式：先看有没有默认网络，再看 VALIDATED，最后用一次带短超时的真实请求兜底，三者都通过才认为在线。",
        level: "高频",
      },
      {
        q: "什么是在线优先与离线优先？分别适合什么产品？",
        a: "在线优先指以服务端为唯一数据源，界面每次进入都请求网络，本地只做短期缓存，失败就展示错误页。它实现简单、数据新鲜，但弱网与离线体验差，适合强实时、数据不可本地推断的场景，例如股票行情、抢购活动。离线优先指本地数据库是唯一可信来源，网络只负责同步，UI 永远观察本地，写入先落本地再异步上行。它需要 outbox、冲突解决、迁移与清理策略，成本明显更高，但首屏快、离线可用、弱网体验稳定，适合内容阅读、笔记、任务管理、IM 这类用户会持续操作的产品。判断标准是用户在没有网络时是否仍然要完成任务，以及数据能否在端上自洽。",
        level: "高频",
      },
      {
        q: "如何设计可重试的写操作？幂等键应该放在哪里？",
        a: "写操作要先在本地事务中同时写入业务数据与 outbox 记录，保证“界面显示成功”与“待发送”是一致的。幂等键在创建这次业务操作时生成，与 outbox 记录一起持久化，之后每次重试都复用同一个键，服务端据此识别重复请求并返回第一次的结果。键的生成不要依赖随机数加时间戳的临时拼接，最好由客户端生成 UUID 或由服务端在下发业务 id 时一并给出。服务端需要把幂等键与处理结果一起存储，并设定合理的保留窗口，否则重试跨天就会失效。客户端还要处理 409 或重复响应，把它当作成功并删除 outbox 记录，而不是当成错误继续重试。",
        level: "进阶",
      },
      {
        q: "多网络环境下，如何保证支付请求走蜂窝而不是不稳定的 Wi-Fi？",
        a: "可以用 requestNetwork 申请一条满足 TRANSPORT_CELLULAR 且具备 INTERNET 能力的网络，拿到 Network 对象后用 bindProcessToNetwork 绑定进程，或用 network.bindSocket 只绑定这条连接。前者影响面大，必须成对解绑；后者更精细，适合单个关键请求。绑定前要检查该网络是否具备 VALIDATED，否则可能绑到一条没有外网的蜂窝上。还要考虑用户可能没有蜂窝数据权限或被系统策略禁止，此时应回退到默认网络并提示用户。实现上不要假设绑定一定成功，要有超时与回退路径，否则支付会卡在等待网络上。",
        level: "进阶",
      },
      {
        q: "从系统角度看，应用拿到的“默认网络”是怎么被选出来的？",
        a: "默认网络由 ConnectivityService 维护，它收集所有 NetworkAgent 上报的网络，按评分规则排序，评分综合考虑传输类型、带宽、信号质量、用户显式偏好与策略（例如计费、漫游、VPN）。系统为每个应用维护默认网络，正常情况下跟随全局默认，但应用可以通过 requestNetwork 与 bindProcessToNetwork 覆盖。网络验证由 NetworkMonitor 执行，通过后设置 VALIDATED 能力位；验证失败的网络仍可能被选为默认，于是出现“连着 Wi-Fi 却上不了网”。VPN 会以更高优先级接管默认路由，并在 capabilities 里体现，所以读到的传输类型可能与物理链路不一致。理解这条链路，才能解释为什么不同应用在同一时刻对“有没有网”的判断会不同。",
        level: "系统",
      },
      {
        q: "为什么网络恢复瞬间容易出现请求风暴？系统与客户端各能做什么？",
        a: "网络恢复时，系统会集中放行被 Doze 或断网挂起的任务，WorkManager、JobScheduler 与各应用的连接重试会在同一时间窗口触发；客户端如果采用固定间隔重试，所有用户的第 N 次重试也会对齐到同一秒。两者叠加会把刚恢复的服务端再次打垮。系统侧的手段是配额与随机化调度，客户端侧必须自己做三件事：指数退避、给退避加随机抖动、以及把同类请求合并成一个批量请求。此外要区分“网络恢复”与“服务端恢复”，前者可以立即试探，后者应遵循 Retry-After。观测上可以统计重试请求占比与恢复后一分钟内的 QPS 曲线，确认抖动是否真的生效。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "要判断设备当前是否真的可以访问互联网，最可靠的信号是？",
        options: [
          "registerDefaultNetworkCallback 收到 onAvailable",
          "NetworkCapabilities 包含 NET_CAPABILITY_VALIDATED",
          "getActiveNetwork 返回非空",
          "Wi-Fi 已连接且信号强度良好",
        ],
        answer: 1,
        explanation: "VALIDATED 表示系统对该网络的互联网连通性验证已通过。onAvailable 只说明路由可用，强制门户、DNS 故障、VPN 未就绪都可能让它为真而实际不可上网。",
      },
      {
        q: "Outbox 模式中，幂等键的正确生成时机是？",
        options: [
          "每次重试时随机生成",
          "创建业务操作并写入本地队列时生成，随记录持久化",
          "由 UI 层在点击按钮时临时拼接",
          "服务端返回成功后再补写",
        ],
        answer: 1,
        explanation: "幂等键必须与业务操作一一对应并持久化，重试时复用同一个键，服务端才能识别重复请求。每次重试重新生成等于没有幂等，会造成重复下单。",
      },
      {
        q: "用户开启了省流量模式（Data Saver），应用应如何判断？",
        options: [
          "读取 NET_CAPABILITY_NOT_METERED",
          "调用 getRestrictBackgroundStatus 判断是否为 ENABLED",
          "判断当前是否连接 Wi-Fi",
          "读取 TrafficStats 的累计流量",
        ],
        answer: 1,
        explanation: "省流量模式是用户策略，通过 ConnectivityManager.getRestrictBackgroundStatus 读取；它与网络是否计费（metered）是两个独立维度，用户可能在 Wi-Fi 下也开启省流量。",
      },
    ],
  },
  {
    id: "android-media-camera",
    domainId: "android-app",
    module: "平台能力",
    title: "相机与媒体：CameraX、Media3 与音频焦点",
    subtitle: "摄像头和扬声器都是独占资源，谁先声明生命周期，谁就少一类线上黑屏。",
    minutes: 46,
    difficulty: 3,
    tags: ["CameraX", "Media3", "AudioFocus", "MediaSession"],
    keyPoints: [
      "相机是独占硬件，必须在 Lifecycle 上绑定与解绑，onPause 释放是错的",
      "ImageAnalysis 必须消费并 close 每一帧，否则预览会静默卡死",
      "Media3 的 MediaSessionService 同时承担后台播放、通知与媒体控制三件事",
      "音频焦点要在播放前申请，丢失焦点时按 transient 与 permanent 分别处理",
      "从 Android 14 起后台播放必须声明 mediaPlayback 类型并持有对应权限",
    ],
    sections: [
      {
        type: "p",
        text: "媒体功能看起来是 UI 问题，实际是资源生命周期问题。摄像头同一时刻只能被一个客户端打开，音频输出设备只有一条活动通路，编解码器是有限的硬件实例，内存里还躺着几十兆的位图。这四类资源都不受应用单方面控制：来电会打断播放，分屏会让另一个应用抢走相机，系统可能因为热节流降低编码分辨率。因此媒体代码的第一原则不是“怎么画得好看”，而是“在什么时机申请、在什么时机释放、释放失败如何降级”。把这三件事想清楚，黑屏、没声音、后台被杀、录音被静音这些模糊问题，才会变成可定位的状态机问题。",
      },
      {
        type: "h",
        text: "CameraX：把用例绑定到生命周期",
      },
      {
        type: "p",
        text: "CameraX 用 UseCase 抽象相机能力：Preview 负责取景，ImageCapture 负责拍照，ImageAnalysis 负责逐帧分析，VideoCapture 负责录像。四个用例可以组合，但组合会争抢底层管线，所以要用 UseCaseGroup 加 ViewPort 统一视野，避免预览与拍照裁切不一致。绑定的核心是 bindToLifecycle：把 LifecycleOwner 交给 CameraX，它会在 ON_START 打开相机、ON_STOP 关闭，并在配置变更后自动重建会话。这比手动在 onResume 打开、onPause 关闭可靠得多，因为多窗口下 onPause 并不代表界面不可见，手动释放会让正在分屏使用的相机突然黑掉。切换前后摄像头、改变分辨率或旋转设备时，正确做法是解绑再重新绑定，而不是在旧的 session 上改参数。",
      },
      {
        type: "code",
        title: "预览、拍照、分析三路共存",
        language: "kotlin",
        code: `suspend fun startCamera(
    context: Context,
    lifecycleOwner: LifecycleOwner,
    previewView: PreviewView,
) {
    val provider = ProcessCameraProvider.getInstance(context).await()

    val preview = Preview.Builder().build().also {
        it.surfaceProvider = previewView.surfaceProvider
    }

    val capture = ImageCapture.Builder()
        .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
        .setTargetRotation(previewView.display.rotation)
        .build()

    val analysis = ImageAnalysis.Builder()
        // 只保留最新帧：分析慢时丢弃旧帧，而不是阻塞相机管线
        .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
        .build()
        .also { useCase ->
            useCase.setAnalyzer(cameraExecutor) { proxy ->
                try {
                    analyze(proxy) // 必须在 finally 里关闭，否则下一帧不会再来
                } finally {
                    proxy.close()
                }
            }
        }

    val group = UseCaseGroup.Builder()
        .addUseCase(preview)
        .addUseCase(capture)
        .addUseCase(analysis)
        .setViewPort(previewView.viewPort!!) // 统一三路用例的视野与裁切
        .build()

    provider.unbindAll()
    provider.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, group)
}`,
      },
      {
        type: "table",
        headers: ["场景", "首选组件", "关键注意点"],
        rows: [
          ["取景与拍照", "Preview + ImageCapture", "统一 ViewPort，旋转时更新 targetRotation"],
          ["扫码与实时分析", "ImageAnalysis + KEEP_ONLY_LATEST", "每帧必须 close，分析放在单线程执行器"],
          ["视频录制", "CameraX VideoCapture", "音视频同步、编码器能力与热节流降级"],
          ["本地或流媒体播放", "Media3 ExoPlayer", "想后台播放必须配 MediaSession"],
          ["后台音频播放", "MediaSessionService", "mediaPlayback 类型 + 前台服务权限 + 通知"],
          ["选择系统相册图片", "PickVisualMedia", "零权限，URI 授权是临时的"],
          ["保存图片到相册", "MediaStore + IS_PENDING", "写完再发布，避免半张图"],
        ],
      },
      {
        type: "p",
        text: "图像管线里最贵的一步往往不是采集，而是格式转换。ImageAnalysis 默认给出 YUV_420_888，转成 Bitmap 需要一次 CPU 拷贝与色彩空间转换，1080p 一帧就是几毫秒，30 帧每秒就能吃满一个核。能交给 GPU 的就不要用 CPU：把 ImageProxy 的 surface 交给 OpenGL 或 MediaCodec 输入，或者直接用 CameraX 的 ImageCapture 拿到已编码的 JPEG。旋转也要小心：相机传感器的方向与屏幕方向不一致，EXIF 里的 orientation 只是元数据，做识别前必须先把坐标变换算清楚，否则人脸框会横过来。图片解码优先用 ImageDecoder，它支持按目标尺寸降采样与动画，比 BitmapFactory 更省内存；大图预览用 Bitmap.Config.HARDWARE，让位图留在 GPU 显存里，代价是不可读像素。视频侧同理：Media3 的 Transformer 可以把解码、编辑与重新编码串成一条管线，但转码是算力密集操作，必须放在前台服务里并监听温度，否则长时间录制会触发降频甚至被系统终止。编码器应优先选硬件实现，初始化失败时回退软件，并对 HDR 内容单独确认 10bit 支持；MediaCodec 的异步模式能减少线程切换，但错误处理更复杂，厂商兼容问题要靠能力查询提前规避。预览与分析的分辨率也要和 ViewPort 匹配，选了过大的分析尺寸只会让每帧转换更慢，识别精度却未必提升，扫码这类场景用 720p 往往比 1080p 更快也更稳。",
      },
      {
        type: "h",
        text: "播放、音频焦点与后台存活",
      },
      {
        type: "p",
        text: "Media3 把播放器、媒体会话与后台服务拆成三层：ExoPlayer 负责解码与渲染，MediaSession 对外暴露可控的播放状态与元数据，MediaSessionService 把会话托管到前台服务，从而在应用退到后台后继续播放。只有播放器没有会话，通知栏与蓝牙耳机就控制不了播放；只有会话没有服务，进程一退后台就会被回收。三者组合后，系统媒体控制、锁屏、耳机线控、Android Auto 才能自动接上。音频焦点是另一条独立链路：播放前用 AudioAttributes 声明用途并请求焦点，获得后才开始出声；来电等短暂打断会触发 transient loss，此时应暂停并在恢复时继续，而 permanent loss 意味着另一个播放器接管，必须停止并放弃焦点。把 handleAudioFocus 交给 ExoPlayer 可以省掉大部分样板代码，但“暂停后要不要恢复”仍需要业务决定。",
      },
      {
        type: "code",
        title: "MediaSessionService：后台播放的最小闭环",
        language: "kotlin",
        code: `class PlaybackService : MediaSessionService() {
    private var session: MediaSession? = null

    override fun onCreate() {
        super.onCreate()
        val player = ExoPlayer.Builder(this)
            .setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build(),
                /* handleAudioFocus = */ true,
            )
            .setHandleAudioBecomingNoisy(true) // 拔耳机自动暂停
            .build()

        session = MediaSession.Builder(this, player).build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo) = session

    override fun onTaskRemoved(rootIntent: Intent?) {
        val player = session?.player
        // 用户从最近任务划掉时，只有在确实没在播的情况下才停服务
        if (player == null || !player.playWhenReady || player.mediaItemCount == 0) stopSelf()
    }

    override fun onDestroy() {
        session?.run { player.release(); release() }
        session = null
        super.onDestroy()
    }
}

// manifest 需要：foregroundServiceType="mediaPlayback"
// 以及 FOREGROUND_SERVICE_MEDIA_PLAYBACK 权限（Android 14+）`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "相机不是“用完再说”，音频不是“播了就行”",
        text: "多窗口下失去焦点的页面仍可能可见，在 onPause 里解绑相机会让分屏用户的取景黑掉；播放结束不释放播放器，音频焦点会一直被占用，其他应用的声音会被压低。释放动作要绑定到 onStop 或 onDestroy，并在释放后把引用置空，避免重复释放与泄漏。",
      },
      {
        type: "p",
        text: "后台播放的合规成本在上升。Android 14 起，targetSdk 34 的应用必须为媒体播放的前台服务声明 mediaPlayback 类型并申请 FOREGROUND_SERVICE_MEDIA_PLAYBACK，否则启动即崩溃；Android 15 又要求应用在请求音频焦点时处于前台或拥有前台服务，避免后台应用偷偷抢占声音。播放恢复（playback resumption）是另一个体验细节：用户从蓝牙耳机或系统媒体控制点播放时，应用可能已被杀，此时需要系统能够重建会话并恢复到上次的媒体与进度，Media3 通过保存会话令牌与最近播放项支持这条路径。Android 13 起系统媒体控制直接由 MediaSession 的状态驱动，自定义通知不再能替代它，所以元数据、播放状态、可执行命令都要如实上报，否则会出现“有声音但控制条是灰的”。",
      },
      {
        type: "p",
        text: "媒体权限与文件访问要和运行时权限的隐私模型对齐。拍照要 CAMERA，录像还要 RECORD_AUDIO，读取用户已有的照片用照片选择器而不是 READ_MEDIA_IMAGES，保存自己生成的内容走 MediaStore 且不需要存储权限。播放本地音频是否需要 READ_MEDIA_AUDIO 取决于来源：用户通过选择器或 SAF 选中的文件不需要，遍历整个音频库才需要。相册类应用还要处理 Android 14 的部分照片授权，用户只给了选中项时，列表里不应展示未授权文件，也不要用空占位假装加载失败。所有这些都指向同一个原则：优先让用户显式选择，而不是申请一个覆盖全部内容的权限。",
      },
      {
        type: "p",
        text: "失败模式与性能问题通常成对出现。预览掉帧往往不是相机慢，而是 ImageAnalysis 在相机线程上做了重活，或者没有 close 导致帧堆积；录制文件无法播放，多半是音视频时间戳没对齐或 muxer 没正确 stop；播放器初始化失败，可能是编码格式不被硬件支持，需要回退到软件解码或降低分辨率；热节流会让长时间录像自动降帧，应该监听温度状态并提示用户。内存方面，相机相关的崩溃经常来自位图：一张 4000×3000 的 ARGB_8888 图就是 48MB，连拍几张就会 OOM。解决方式是按目标尺寸解码、及时回收、避免在 RecyclerView 里持有大图。这些都不是 API 用错，而是资源账没算清。",
      },
      {
        type: "list",
        items: [
          "相机是否绑定到 Lifecycle，切换页面与分屏时是否正确解绑",
          "ImageAnalysis 是否在 finally 中 close，分析是否远离主线程",
          "播放器是否在 onDestroy 释放，音频焦点是否成对申请与放弃",
          "后台播放是否声明 mediaPlayback 类型与前台服务权限",
          "大图是否按目标尺寸解码，是否使用了硬件位图或采样",
        ],
      },
      {
        type: "p",
        text: "选型上可以按“谁拥有会话”来分。只需要在页面内播放短视频，直接在 Composable 或 Fragment 里持有 ExoPlayer 并绑定生命周期即可，不必上 MediaSessionService；需要锁屏控制、耳机线控、后台继续播放，就必须走 MediaSessionService 这条完整链路。相机侧同理：只拍一张照片用 ImageCapture 就够，需要实时滤镜或识别才引入 ImageAnalysis，且优先考虑把处理放到 GPU 或原生层。任何时候都不要在 Application 里持有摄像头或播放器实例，那会让资源在进程生命周期内无法释放。把资源所有权收敛到页面级组件，是媒体代码最容易执行也最有效的架构约束。把释放写在所有权持有者的 onDestroy 里，比任何检查清单都可靠，也让内存曲线的抖动更容易解释。",
      },
    ],
    interview: [
      {
        q: "CameraX 为什么要绑定 Lifecycle，而不是在 onResume 里打开相机？",
        a: "相机是独占硬件，打开后其他应用无法使用，系统也会持续耗电，所以必须在界面真正可见且活跃时持有、离开时释放。手动在 onResume 打开、onPause 释放看似合理，但多窗口与多恢复模式下 onPause 并不等于不可见，用户分屏看着取景时相机会被释放，表现为黑屏。bindToLifecycle 把打开与关闭对齐到 ON_START 与 ON_STOP，能覆盖配置变更、页面返回、应用退后台等路径，并在重建后自动恢复会话。它还负责在切换摄像头或改变用例组合时安全地重建管线，减少手动状态管理的竞态。代价是把控制权交给了框架，特殊场景需要用 Camera2 interop 或 ProcessCameraProvider 手动解绑来处理。",
        level: "高频",
      },
      {
        q: "ImageAnalysis 的背压策略有哪些？为什么必须调用 close？",
        a: "常见策略是 KEEP_ONLY_LATEST 与 KEEP_LATEST，前者只保留最新一帧，分析慢时直接丢弃中间帧，后者在队列里保留若干帧。默认策略如果不丢弃，分析速度跟不上采集速度时队列会不断增长，最终阻塞相机管线，表现为预览卡住甚至 ANR。无论哪种策略，每拿到一个 ImageProxy 都必须 close，因为它持有的是相机管线的缓冲区，不释放就不会有新的帧进来。正确写法是在 try/finally 中处理并关闭，异常路径也不能漏。分析本身要放在专门的单线程执行器上，避免占用相机线程；如果处理确实很重，应该降低分析分辨率，而不是加大队列。",
        level: "高频",
      },
      {
        q: "只用一个 ExoPlayer 在页面里播放，和用 MediaSessionService 有什么区别？",
        a: "页面内播放的播放器生命周期跟随页面，退到后台或页面销毁就停止，适合短视频、商品预览这类不需要后台继续的场景，实现简单、没有前台服务与通知的负担。MediaSessionService 把播放托管到前台服务，配合 MediaSession 对外暴露状态与命令，能实现锁屏控制、蓝牙耳机按键、系统媒体控制、Android Auto 接管，以及从最近任务划掉后仍继续播放。代价是要声明 mediaPlayback 类型与前台服务权限、维护通知、处理音频焦点与会话恢复。判断标准是用户是否期望离开应用后声音继续；只要答案是肯定的，就必须走服务这条链路，否则一定会在锁屏或耳机场景被投诉。",
        level: "进阶",
      },
      {
        q: "音频焦点丢失时应该怎么处理？transient 与 permanent 的差别是什么？",
        a: "播放前用 AudioAttributes 声明用途并请求焦点，得到授权后再开始出声，这样系统才能协调多个应用。丢失焦点分两类：transient 表示短暂打断，例如来电、导航播报，正确反应是暂停并在重新获得焦点后恢复播放；permanent 表示另一个应用接管了播放，例如用户打开了音乐 App，此时应停止播放并放弃焦点，是否恢复由用户决定。还有 transient can duck 的情况，系统允许你降低音量继续播放，适合导航提示这类场景。实现上可以让 ExoPlayer 处理焦点，但恢复策略要自己定，比如被导航打断后是否自动继续。忘记放弃焦点会导致其他应用的声音一直被压低，这是很常见的体验缺陷。",
        level: "进阶",
      },
      {
        q: "从系统角度看，摄像头从打开到出图经过了哪些层？为什么切换相机需要上百毫秒？",
        a: "应用通过 CameraX 或 Camera2 向 cameraserver 申请打开设备，cameraserver 校验权限与占用状态后，通过 HAL 调用厂商的相机实现，HAL 再配置 ISP、传感器与 DMA 通道。预览帧由传感器采集，经 ISP 处理后写入 GraphicBuffer，通过 BufferQueue 交给 SurfaceFlinger 合成，或直接交给应用的 Surface。整个过程涉及硬件上电、时钟稳定、3A（自动曝光、对焦、白平衡）收敛，物理上就需要时间，所以切换相机或改变分辨率会有明显延迟。应用层能优化的是复用会话、减少解绑重绑、提前预热，但不能消除硬件收敛时间。理解这条链路，就不会把“切相机慢”当成框架 bug，也不会在每次旋转时都重建整条管线。",
        level: "系统",
      },
      {
        q: "Android 14/15 对后台媒体播放增加了哪些限制？设计播放器时如何应对？",
        a: "Android 14 要求前台服务声明类型，媒体播放必须使用 mediaPlayback 并申请 FOREGROUND_SERVICE_MEDIA_PLAYBACK，未声明时启动服务会抛异常；使用 MediaSessionService 时框架会代为启动前台服务，但仍需在 manifest 正确配置。Android 15 进一步要求请求音频焦点时应用处于前台或拥有前台服务，防止后台应用抢占声音。此外系统对长时间运行的前台服务有配额与超时约束，滥用会被限制。设计上应把播放状态与会话状态解耦：只有真正在播放时才保持前台服务，暂停超过一定时间就降级为普通服务或停止；同时如实上报播放状态与元数据，让系统媒体控制能正确显示。测试要覆盖锁屏、蓝牙切换、来电打断、从最近任务划掉等路径。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "使用 ImageAnalysis 时，忘记调用 ImageProxy.close() 会导致什么？",
        options: [
          "只是内存轻微增长，不影响功能",
          "相机管线拿不到新缓冲区，预览与分析逐渐停止",
          "系统会自动回收，只是日志里有警告",
          "下一次 bindToLifecycle 会抛异常",
        ],
        answer: 1,
        explanation: "ImageProxy 持有相机管线的缓冲区，不关闭就不会归还，缓冲区耗尽后新帧无法进入，表现为预览卡死。必须在 try/finally 中关闭，异常路径同样要覆盖。",
      },
      {
        q: "要在应用退到后台后继续播放音乐，并支持锁屏控制，最少需要哪些组件？",
        options: [
          "一个 ExoPlayer 实例即可",
          "ExoPlayer + 自定义通知",
          "ExoPlayer + MediaSession + MediaSessionService",
          "ExoPlayer + WorkManager 定时任务",
        ],
        answer: 2,
        explanation: "后台存活需要前台服务，MediaSessionService 提供该能力；锁屏与系统媒体控制依赖 MediaSession 暴露状态与命令。只有播放器或自定义通知都无法被系统媒体控制接管。",
      },
      {
        q: "播放中用户拔掉耳机，规范的行为是？",
        options: [
          "继续通过扬声器外放",
          "自动暂停播放",
          "降低音量继续播放",
          "抛出异常并崩溃",
        ],
        answer: 1,
        explanation: "耳机拔出属于 audio becoming noisy，应暂停播放，避免突然外放打扰他人。ExoPlayer 可通过 setHandleAudioBecomingNoisy(true) 自动处理。",
      },
    ],
  },
  {
    id: "android-large-screens",
    domainId: "android-app",
    module: "质量与体验",
    title: "大屏、折叠屏与自适应布局",
    subtitle: "窗口尺寸是运行时变量，设备型号只是一个概率分布。",
    minutes: 43,
    difficulty: 2,
    tags: ["WindowSizeClass", "折叠屏", "多窗口", "自适应布局"],
    keyPoints: [
      "按窗口可用宽度做决策，而不是按设备类型或 smallestScreenWidthDp 做判断",
      "Material 3 在 compact、medium、expanded 之外已扩展到 large 与 extra-large",
      "折叠屏的关键信号是 FoldingFeature 的 state、orientation 与 occluding 边界",
      "Android 16 起大屏会忽略方向锁定与不可调整大小，硬编码竖屏将直接失效",
      "自适应不是两套布局，而是同一份状态在更大画布上的重新排布",
    ],
    sections: [
      {
        type: "p",
        text: "大屏适配最常见的错误，是把它当成“把手机界面放大”。真正变化的是窗口形态：同一台平板可以竖屏、横屏、分屏占一半、浮窗拖到任意大小，折叠屏展开后还可能被铰链分成两块物理区域。这些状态都无法在编译期确定，只能在运行时根据窗口尺寸与显示特征做决策。因此自适应布局的第一原则是：所有布局判断都读窗口，而不是读设备。用 smallestScreenWidthDp 或 Build.MODEL 判断“是不是平板”，在分屏、自由窗口、桌面模式下会立刻失效，因为这些场景里设备没变，窗口却变了。把窗口宽度、高度、铰链位置当作输入，把栏数、导航形态、内容密度当作输出，才是可持续的模型。",
      },
      {
        type: "h",
        text: "WindowSizeClass：把无限尺寸离散成可测试的档位",
      },
      {
        type: "p",
        text: "WindowSizeClass 把连续变化的窗口尺寸划分为有限档位，让布局决策可以被穷举、被测试。Material 3 的宽度分类是：小于 600dp 为 compact，600 到 839dp 为 medium，840 到 1199dp 为 expanded；Android 15 起又补充了 1200 到 1599dp 的 large 与 1600dp 以上的 extra-large，用于桌面窗口与外接显示器。高度方向同样有 compact、medium、expanded 三档，用来决定是否可以把工具栏折叠、是否需要滚动容器。读取方式上，Compose 用 currentWindowAdaptiveInfo() 获取 WindowAdaptiveInfo，传统 View 用 WindowMetricsCalculator.computeCurrentWindowMetrics() 拿 bounds 再扣除 insets。关键细节是必须使用“可用窗口”而不是屏幕物理尺寸，否则分屏下会按整块屏幕计算，布局直接溢出。",
      },
      {
        type: "code",
        title: "用自适应信息驱动列表-详情布局",
        language: "kotlin",
        code: `@OptIn(ExperimentalMaterial3AdaptiveApi::class)
@Composable
fun InboxScreen(items: List<Mail>) {
    val adaptiveInfo = currentWindowAdaptiveInfo()
    val widthClass = adaptiveInfo.windowSizeClass.windowWidthSizeClass

    if (widthClass == WindowWidthSizeClass.COMPACT) {
        // 单栏：列表与详情通过返回栈切换
        MailNavHost(items)
    } else {
        // 双栏：列表常驻，详情在右侧；折叠屏与分屏下由 scaffoldDirective 自动处理
        val navigator = rememberListDetailPaneScaffoldNavigator<MailId>()
        val scope = rememberCoroutineScope()
        ListDetailPaneScaffold(
            directive = navigator.scaffoldDirective,
            value = navigator.scaffoldValue,
            listPane = {
                MailList(items) { id ->
                    scope.launch { navigator.navigateToDetail(id) }
                }
            },
            detailPane = {
                navigator.currentDestination?.contentKey?.let { MailDetail(it) }
            },
        )
    }
}`,
      },
      {
        type: "table",
        headers: ["宽度档位", "区间", "典型窗口", "布局策略"],
        rows: [
          ["compact", "小于 600dp", "手机竖屏、分屏窄侧", "单栏 + 底部导航，详情走返回栈"],
          ["medium", "600–839dp", "手机横屏、小折叠展开", "列表常驻 + 详情，或导航轨替代底栏"],
          ["expanded", "840–1199dp", "平板竖屏、桌面浮窗", "双栏 + NavigationRail，工具栏展开"],
          ["large", "1200–1599dp", "平板横屏、桌面窗口", "双栏或三栏，增加支撑面板"],
          ["extra-large", "1600dp 以上", "外接显示器、桌面模式", "多栏 + 快捷键 + 更高信息密度"],
        ],
      },
      {
        type: "p",
        text: "折叠屏带来的不只是更大的宽度，还有物理分隔。Jetpack WindowManager 通过 WindowInfoTracker 暴露 WindowLayoutInfo，其中的 FoldingFeature 描述铰链或折痕：state 区分 FLAT 与 HALF_OPENED，orientation 区分水平与垂直，isSeparating 表示这条折痕是否真的把窗口切成两块不可跨越的区域，bounds 给出它在窗口坐标系里的位置。半折叠且水平时是典型的“桌面模式”，上半屏适合预览、下半屏适合控制；垂直分隔时适合左右双栏，并让内容避开折痕。要点是不要用“屏幕宽度除以二”来估算分栏位置，必须读 bounds，因为不同机型的铰链宽度与偏移都不同，估算的结果经常把按钮压在折痕上。",
      },
      {
        type: "code",
        title: "读取折叠状态并选择姿态布局",
        language: "kotlin",
        code: `val layoutInfo by WindowInfoTracker.getOrCreate(context)
    .windowLayoutInfo(activity)
    .collectAsStateWithLifecycle(initialValue = null)

val folding = layoutInfo?.displayFeatures
    ?.filterIsInstance<FoldingFeature>()
    ?.firstOrNull()

when {
    folding?.state == FoldingFeature.State.HALF_OPENED &&
        folding.orientation == FoldingFeature.Orientation.HORIZONTAL -> {
        TabletopLayout() // 上半屏预览，下半屏控制
    }

    folding?.isSeparating == true &&
        folding.orientation == FoldingFeature.Orientation.VERTICAL -> {
        TwoPaneLayout(hingeBounds = folding.bounds) // 左右分栏并避让折痕
    }

    else -> DefaultLayout()
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "Android 16 起，大屏会忽略方向与尺寸限制",
        text: "targetSdk 36 的应用在最小宽度 600dp 以上的设备上，系统会忽略 android:screenOrientation、resizeableActivity=false 与宽高比限制，应用会被拉伸或分屏。任何依赖“锁死竖屏”来保证布局正确的页面，都必须改成真正自适应的实现；manifest 里的兼容性开关只能作为过渡。",
      },
      {
        type: "p",
        text: "多窗口与自由窗口把“同时可见”变成常态。Android 10 起支持多恢复，多个 Activity 可以同时处于 RESUMED，因此 onPause 不能再被当作“用户离开了”；Android 12 起分屏与自由窗口在手机上更普遍，桌面模式还允许窗口任意拖动与缩放。应用需要声明 resizeableActivity 为 true，并保证在任意宽高比下都不出现内容被裁切、按钮不可点、视频变形。窗口尺寸变化会触发配置变更，默认会重建 Activity，这本身是正确的：新的尺寸类需要重新计算布局。用 android:configChanges 强行拦截 screenSize 只是把重建成本转成了手动布局成本，一旦漏掉某个资源限定符就会显示错误。正确的做法是让 ViewModel 持有状态、用 rememberSaveable 保存界面状态，让重建变得廉价。",
      },
      {
        type: "p",
        text: "系统栏与挖孔是另一层几何约束。Android 15 起 targetSdk 35 强制 edge-to-edge，内容默认绘制到系统栏后面，必须通过 WindowInsets 主动避让；大屏设备上还可能出现摄像头挖孔、圆角与任务栏。Compose 中用 WindowInsets.safeDrawing 或 Scaffold 的 contentWindowInsets，View 体系用 WindowInsetsCompat 与 fitsSystemWindows 的替代方案。折叠屏的铰链、平板的挖孔、桌面的任务栏，本质上是同一种问题：可用区域是一个带洞的矩形。把安全区域当作布局输入，而不是到处加 padding，才能在设备形态变化时保持正确。键盘弹出也是同理，物理键盘与软键盘的切换会改变可用高度，横屏平板上软键盘可能占据大半屏幕，需要滚动容器而不是固定高度。",
      },
      {
        type: "p",
        text: "大屏体验的加分项往往不在布局本身。外接键盘时要支持 Tab 焦点遍历、Enter 确认、快捷键（Ctrl+C 这类系统级除外，应用内可用 KeyEvent 或 Modifier.onKeyEvent 处理）；鼠标悬停要给出 hover 反馈，拖拽要支持跨窗口；手写笔要区分手指与笔，压感与悬停可用于绘图应用。相机应用在桌面模式与折叠屏上要处理预览方向，否则会出现画面旋转 90 度。多任务场景下还要考虑“应用连续性”：用户在手机上开始编辑，换到平板后希望继续，这类能力依赖系统级的 handoff 机制与云端草稿，端上至少要保证状态能及时落盘并可从远端恢复。这些细节不影响功能可用，但直接影响商店的大屏质量评估与用户留存。",
      },
      {
        type: "p",
        text: "测试大屏不能只靠一台平板。可调整大小的模拟器可以任意拖动窗口，是最接近真实自由窗口的环境；adb shell wm size 与 wm density 能快速切换分辨率与密度，验证资源限定符与图片缩放；折叠屏模拟器可以切换折叠状态与铰链角度。截图测试应该覆盖至少三个宽度档位与两种高度，把同一份状态在 compact 与 expanded 下的渲染结果都固化为基线，这样布局回归会在 CI 阶段暴露，而不是等用户在平板上截图投诉。还要覆盖进程死亡后的恢复：大屏用户更可能长时间停留，后台被回收的概率更高，恢复后如果列表与详情同时丢失，体验会比手机上更糟。还有一类隐性成本是输入法：横屏大屏上软键盘可能占据三分之一高度，WindowInsets.ime 要和导航栏、任务栏一起处理，否则输入框会被遮住。自由窗口还允许用户把窗口拖到极窄，布局要设置最小可用宽度，内容应能降级为单栏而不是被压成一条线。",
      },
      {
        type: "list",
        items: [
          "是否所有布局判断都基于窗口尺寸而非设备型号",
          "分屏与自由窗口下是否有内容被裁切、按钮不可点",
          "折叠屏是否读取 FoldingFeature，而不是估算分栏位置",
          "系统栏、挖孔、任务栏是否通过 insets 避让",
          "截图测试是否覆盖 compact、medium、expanded 三档宽度",
        ],
      },
      {
        type: "p",
        text: "失败模式可以归成三类。第一类是硬编码尺寸：固定 360dp 宽的卡片、写死 16:9 的视频容器、假设屏幕足够高而不用滚动，在大屏或分屏下立刻露馅。第二类是状态与布局耦合：把“是否双栏”存进 ViewModel，旋转后状态与窗口不一致，出现双栏布局配单栏数据。第三类是重建处理不当：用 configChanges 拦截屏幕变化，结果资源没有重新加载，图片模糊、字号错位。修法分别是：用 ConstraintLayout 或自适应栅格替代固定宽度、把布局决策留在组合或视图层由窗口尺寸派生、接受重建并用 ViewModel 与 rememberSaveable 保住状态。三类问题都不难修，难的是在没有大屏设备时意识到它们存在。",
      },
      {
        type: "p",
        text: "优先级上，先做“不坏”，再做“更好”。不坏意味着任何窗口尺寸下都能完成核心任务：内容可滚动、按钮可点击、文字不截断、相机不变形；更好意味着利用额外空间提升效率：列表与详情并排、工具栏常驻、支持键盘与拖拽。大多数应用做到第一步就能消除商店的大屏警告与大部分差评，第二步再按用户分布投入。判断投入产出比时看两个数：大屏用户的占比与他们的留存差异。如果平板用户的次日留存明显更高，那么为他们做双栏与键盘支持就是高回报；如果占比极低，先把不可用问题修掉即可。",
      },
    ],
    interview: [
      {
        q: "为什么不应该用 smallestScreenWidthDp 判断是否为平板？",
        a: "smallestScreenWidthDp 描述的是设备物理屏幕的最小宽度，在整个应用生命周期内基本不变，它回答的是“这是什么设备”，而不是“当前窗口有多大”。分屏、自由窗口、桌面模式、折叠屏展开都会改变可用窗口，但设备属性不变，于是按它做的判断会给出错误布局：平板上分屏只占一半宽度，却仍然渲染双栏，结果两栏都被压扁。正确做法是读取当前窗口的 WindowSizeClass，它在每次尺寸变化时重新计算，能准确反映可用空间。资源限定符 sw600dp 仍然适合做资源选择（例如加载更大的图），但布局结构决策应该基于窗口，而不是基于资源桶。",
        level: "高频",
      },
      {
        q: "折叠屏适配中，FoldingFeature 的哪些属性最关键？各解决什么问题？",
        a: "state 区分完全平铺与半折叠，半折叠且水平时通常对应桌面模式，适合上下分区；orientation 给出折痕方向，决定是左右分栏还是上下分区；isSeparating 表示这条特征是否真的把窗口切成互不可跨越的两块，只有为真时才应该把内容分到两侧；bounds 给出折痕在窗口坐标中的矩形，用来精确避让，而不是按一半估算。occlusionType 则说明折痕区域是否物理遮挡内容，全遮挡时必须留空。把这些属性组合起来，才能覆盖书本模式、桌面模式、双屏设备与普通平板四种形态。只判断“是不是折叠屏”没有意义，因为折叠屏展开后与平板没有区别。",
        level: "高频",
      },
      {
        q: "多窗口下 onPause 为什么不能作为“用户离开”的信号？应该如何替代？",
        a: "Android 7 引入多窗口后，失去焦点的窗口仍然可见；Android 10 的多恢复更进一步，多个 Activity 可以同时处于 RESUMED。此时 onPause 只表示“不再拥有输入焦点”，用户可能正一边看视频一边记笔记。用 onPause 暂停视频、释放相机、停止动画，会让分屏用户看到黑屏或静止画面。替代方案是按用途选择生命周期：可见性相关用 onStart/onStop，交互相关用 onResume/onPause，整个应用前后台用 ProcessLifecycleOwner。相机尤其要注意，CameraX 绑定 Lifecycle 后会在 ON_STOP 才释放，正好匹配多窗口语义。如果确实需要在失去焦点时降低功耗，也应该做降级而不是完全停止。",
        level: "进阶",
      },
      {
        q: "如何设计一套同时服务手机、平板与折叠屏的布局架构？",
        a: "核心是让布局由状态派生，而不是复制多套界面。先定义窗口尺寸类与姿态作为输入，再定义每种输入下的窗格数量与导航形态，最后让同一批 Composable 或 Fragment 填充到不同窗格中。列表与详情的选中项要作为状态保存，这样从单栏切到双栏时详情不会丢，从双栏切回单栏时也能正确定位。导航组件要支持同一目的地被多个窗格复用，避免返回栈与窗格状态互相污染。折叠屏额外读取 FoldingFeature 调整分区，但不要为折叠屏单独写一套 UI。测试上按尺寸类做截图基线，保证每种输入都有确定输出；这套结构里设备只是输入的一种取值，新增形态不需要新增分支。",
        level: "进阶",
      },
      {
        q: "Android 16 对大屏应用做了什么改变？系统层面的动机是什么？",
        a: "targetSdk 36 的应用在最小宽度 600dp 以上的设备上，系统会忽略方向锁定、resizeableActivity=false 与宽高比限制，应用会被强制拉伸、分屏或自由窗口化。动机是打破“手机应用在大屏上只是个放大的竖条”的生态现状：用户买了平板却只能看到两侧黑边，多任务能力被应用自身限制。系统层面这属于兼容性策略调整，通过窗口管理器的尺寸约束与兼容模式覆盖实现，应用无法在运行时拒绝。影响是所有依赖固定方向的页面都必须真正自适应，视频全屏、相机取景、游戏这类特殊场景需要用新的 API 表达意图。对开发者而言，这是一次强制升级，越早按窗口尺寸重构，迁移成本越低。",
        level: "系统",
      },
      {
        q: "窗口尺寸变化从系统到应用经历了什么？为什么有时会看到一帧错误布局？",
        a: "用户拖动窗口或旋转设备时，WindowManagerService 先计算新的窗口框架与配置，更新 DisplayArea 层级，然后向应用发送配置变更。应用进程收到后重建 Activity 或触发 Compose 的配置观察者，重新测量布局，再把新的缓冲区提交给 SurfaceFlinger 合成。这条链路里，窗口尺寸的更新与内容的重绘不是原子的：系统可能先用新尺寸拉伸旧缓冲区（表现为短暂模糊或拉伸），等应用提交新帧后才恢复正常。如果应用在 onConfigurationChanged 里做了耗时操作，这个过渡帧会更长。理解这一点，就不会把过渡期的视觉异常当成布局 bug，也能解释为什么应该避免在配置变更时做重活，而应让重建尽快完成。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "应用在平板分屏模式下只占屏幕一半宽度，此时布局应该依据什么判断？",
        options: [
          "设备的 smallestScreenWidthDp",
          "当前窗口的 WindowSizeClass",
          "屏幕物理分辨率",
          "是否连接了外接键盘",
        ],
        answer: 1,
        explanation: "分屏改变的是窗口尺寸而不是设备属性，按设备判断会错误地渲染双栏。WindowSizeClass 随窗口变化重新计算，是布局决策的正确输入。",
      },
      {
        q: "折叠屏处于半折叠且折痕水平时，最典型的适配方式是？",
        options: [
          "把界面整体缩小以避开折痕",
          "上下分区：上半屏预览或内容，下半屏控制区",
          "强制横屏以利用更宽的窗口",
          "忽略折痕，按普通平板布局处理",
        ],
        answer: 1,
        explanation: "水平折痕加 HALF_OPENED 是桌面模式，自然的分区是上下两半。关键是用 FoldingFeature 的 bounds 精确避让，而不是按屏幕一半估算。",
      },
      {
        q: "targetSdk 36 的应用在最小宽度 600dp 以上的设备上，下列哪项会失效？",
        options: [
          "android:screenOrientation 的方向锁定",
          "WindowSizeClass 的计算",
          "WindowInsets 的读取",
          "MediaSession 的后台播放",
        ],
        answer: 0,
        explanation: "Android 16 起，大屏设备会忽略方向、可调整大小与宽高比限制，强制应用适配窗口。WindowSizeClass 与 insets 不受影响，反而是适配的主要工具。",
      },
    ],
  },
  {
    id: "android-accessibility",
    domainId: "android-app",
    module: "质量与体验",
    title: "无障碍：语义树、焦点顺序与可测试性",
    subtitle: "屏幕阅读器看到的不是你的界面，而是你暴露出去的那棵语义树。",
    minutes: 40,
    difficulty: 2,
    tags: ["TalkBack", "Semantics", "焦点顺序", "无障碍测试"],
    keyPoints: [
      "无障碍不是给控件补 contentDescription，而是构建一棵可操作、可朗读的语义树",
      "文本已经表达含义时不要再加 contentDescription，否则会重复或覆盖朗读",
      "自绘控件必须暴露角色、状态与可执行动作，否则读屏用户无法操作",
      "触控目标至少 48dp，视觉尺寸可以更小，但可点区域不能缩水",
      "无障碍检查可以进 CI，触控目标、对比度、缺失描述都能自动拦截",
    ],
    sections: [
      {
        type: "p",
        text: "无障碍的底层模型是一棵语义树：每个可交互或有意义的节点向 AccessibilityService 暴露角色、文本、状态与动作，TalkBack 遍历这棵树，把节点朗读出来，并把双击、滑动等手势翻译成节点动作。这意味着用户感知到的界面与你写的布局代码不是一回事：一个用 Canvas 画出来的评分控件，如果没有向语义树注册任何节点，在 TalkBack 里就是一片空白；一个用 Row 拼出来的“按钮”，如果没有 role 与点击语义，读屏用户听到的只是一段文字。因此无障碍工作的核心不是“加标签”，而是检查每一个用户可见、可操作的元素是否在语义树里有正确的对应物，以及这棵树的遍历顺序是否符合视觉与逻辑顺序。",
      },
      {
        type: "h",
        text: "语义：合并、角色与状态",
      },
      {
        type: "p",
        text: "Compose 默认会为 Text、Button、Checkbox 等组件生成语义，问题通常出在自定义组合与图片上。一个由图标加文字组成的列表项，如果每个子元素都有语义，TalkBack 会把它们拆成多个焦点，滑动多次才能读完一条；正确做法是在父容器上使用 semantics(mergeDescendants = true)，把子节点合并成一个可朗读的整体，再用 clearAndSetSemantics 屏蔽纯装饰的子元素。角色（role）决定读屏如何播报“按钮”“开关”“标签页”，状态（stateDescription）决定它能否读出“已选中”“3 星，共 5 星”。自绘控件还必须注册动作：只有点击手势而没有语义动作时，读屏用户双击不会触发任何事，因为 TalkBack 调用的是节点上的 ACTION_CLICK，而不是你的 pointerInput。",
      },
      {
        type: "code",
        title: "自绘评分控件：角色、状态、动作都要暴露",
        language: "kotlin",
        code: `@Composable
fun RatingBar(
    rating: Int,
    onRatingChange: (Int) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .minimumInteractiveComponentSize() // 保证 48dp 触控目标
            .semantics(mergeDescendants = true) {
                contentDescription = "评分"
                stateDescription = "\$rating 星，共 5 星"
                progressBarRangeInfo = ProgressBarRangeInfo(
                    current = rating.toFloat(),
                    range = 1f..5f,
                    steps = 4,
                )
                // 读屏的“增大/减小”手势会走到这里
                setProgress { target ->
                    onRatingChange(target.roundToInt().coerceIn(1, 5)); true
                }
                customActions = (1..5).map { value ->
                    CustomAccessibilityAction("设为 \$value 星") {
                        onRatingChange(value); true
                    }
                }
            },
    ) {
        repeat(5) { index ->
            Icon(
                imageVector = if (index < rating) Icons.Filled.Star else Icons.Outlined.Star,
                contentDescription = null, // 装饰元素，语义已由父节点承担
                modifier = Modifier.clearAndSetSemantics { },
            )
        }
    }
}`,
      },
      {
        type: "table",
        headers: ["常见缺陷", "读屏用户的实际感受", "修复方式"],
        rows: [
          ["图片只有装饰作用却写了描述", "每个图标都被朗读，页面冗长", "contentDescription = null"],
          ["文本按钮又补了 contentDescription", "朗读重复或语义被覆盖", "删除多余描述，保留文本"],
          ["自绘开关不暴露状态", "听不出当前是开还是关", "stateDescription + toggleable 语义"],
          ["只有滑动/长按手势", "完全无法完成操作", "customActions 或提供可见按钮"],
          ["触控区域只有 24dp", "点不中，反复误触", "minimumInteractiveComponentSize 或扩大 padding"],
          ["灰字对比度不足", "低视力用户看不清", "正文对比度至少 4.5:1"],
        ],
      },
      {
        type: "p",
        text: "焦点顺序是第二大问题。TalkBack 的遍历顺序默认跟随语义树的布局顺序，而不是视觉上的阅读顺序；用绝对定位、负 margin、或者把元素画在父容器之外，都可能让朗读顺序变得莫名其妙。Compose 1.6 起可以用 semantics 里的 traversalIndex 调整同一层级内的顺序，用 isTraversalGroup 把一组元素当成一个遍历单元；传统 View 则通过 ViewCompat.setAccessibilityDelegate 与 AccessibilityNodeInfoCompat 控制。要注意区分输入焦点与无障碍焦点：前者服务于键盘与遥控器，由 focusRequester 与 focusProperties 决定，后者服务于读屏，由语义树决定。两者不要求完全一致，但用户的预期是一致的，键盘 Tab 的顺序与读屏滑动的顺序最好保持相同，否则同一份界面会出现两套导航逻辑。",
      },
      {
        type: "p",
        text: "可点击区域与视觉尺寸应该解耦。Material 建议触控目标不小于 48×48dp，而图标本身往往只有 24dp；正确做法是让可点击容器扩大到 48dp，图标保持视觉尺寸。Compose 的 minimumInteractiveComponentSize 会自动撑开 Material 组件的可交互区域，自定义组件则需要自己保证。常见错误是给图标加 padding 但把 clickable 放在内层，结果视觉变大了、可点区域没变。另一个易错点是把多个操作塞进一个小区域：列表项右侧同时有收藏、分享、更多三个图标，每个都只有 32dp，读屏与手指都很难准确命中。这种情况下应该减少同屏操作，或把次要操作收进溢出菜单。",
      },
      {
        type: "code",
        title: "把无障碍检查放进测试与 CI",
        language: "kotlin",
        code: `@get:Rule
val composeRule = createComposeRule()

@Test
fun rating_exposesStateAndActions() {
    // 触控目标、对比度、缺失描述等问题会在断言前直接失败
    composeRule.enableAccessibilityChecks()

    composeRule.setContent {
        RatingBar(rating = 3, onRatingChange = {})
    }

    composeRule.onNodeWithContentDescription("评分")
        .assertExists()
        .assert(
            SemanticsMatcher.expectValue(
                SemanticsProperties.StateDescription,
                "3 星，共 5 星",
            )
        )
        .performSemanticsAction(SemanticsActions.SetProgress) { set ->
            set(5f) // 模拟读屏的“增大”手势
        }
}`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "contentDescription 不是必填项",
        text: "纯装饰图片应显式设为 null，否则会被朗读成噪音；文本已经表达含义的按钮再加描述，会让读屏重复朗读或覆盖原文。真正必须暴露的是“这个元素是什么、当前什么状态、能执行什么动作”，描述只是其中一种载体。",
      },
      {
        type: "p",
        text: "视觉层面还有三组参数需要覆盖。字号用 sp，让系统字体缩放生效；用户把字体调到 1.3 倍甚至 2 倍时，固定高度的容器会把文字裁掉，应改用自适应高度与可滚动容器，长文本避免写死 maxLines。对比度按 WCAG 的标准，正文至少 4.5:1，大号文字至少 3:1，深色模式与动态取色都会改变实际对比度，必须实测而不是凭感觉。动画方面，系统提供“移除动画”开关，ValueAnimator.areAnimatorsEnabled() 可以读到当前状态，无限循环的装饰动画应在这时停止，避免前庭功能敏感的用户不适。这三项的共同点是：它们都由用户设置驱动，应用只能响应，不能假设默认值。",
      },
      {
        type: "p",
        text: "除游戏外的界面里，读屏用户完成任务的路径通常是“滑动找到目标、听清描述、双击执行、等待反馈”。这条路径上有三个容易断掉的环节。第一是反馈：提交表单后只改变颜色或弹出一个无焦点的 Toast，读屏用户不知道发生了什么，应该用 liveRegion 播报或用可聚焦的错误提示。第二是加载：全屏 loading 遮罩如果没有语义，读屏用户会以为界面卡死，应暴露“正在加载”的状态并在完成后播报。第三是对话框：自定义弹窗如果没有正确限制焦点，滑动会跑到背景内容上，读屏用户会在两个界面之间迷失。这三处修起来都不难，但它们决定了一个应用是“能勉强用”还是“真的可用”。",
      },
      {
        type: "p",
        text: "测试与工具链可以分三层。开发期用 Accessibility Scanner 在真机上扫描，它会标出触控目标过小、对比度不足、缺少描述等问题；Espresso 的 AccessibilityChecks 与 Compose 的 enableAccessibilityChecks 把同类检查搬进仪器测试，能在 CI 里拦截回归；Compose 的语义断言则用来验证业务语义是否正确，例如状态描述、动作是否可执行。再往上一层是人工验证：打开 TalkBack 实际走一遍核心流程，用 Switch Access 验证纯焦点操作，把字体调到最大、打开“移除动画”再跑一遍。自动化能覆盖规则，人工才能发现“朗读顺序奇怪”“提示语有歧义”这类只有真实使用才会暴露的问题。",
      },
      {
        type: "list",
        items: [
          "每个可交互元素是否有角色、状态与至少一个动作",
          "装饰性图片是否显式设为 null，是否存在重复朗读",
          "触控目标是否达到 48dp，视觉尺寸与可点区域是否解耦",
          "字体放大到 1.3 倍后是否出现裁切或重叠",
          "核心流程能否只用 TalkBack 完成，焦点是否会逃出对话框",
        ],
      },
      {
        type: "p",
        text: "失败模式往往不是“完全不能用”，而是“勉强能用但体验很差”。列表项被拆成五个焦点，用户要滑五次才能听完一条；图标按钮只朗读“按钮”，不知道是收藏还是分享；错误提示只改边框颜色，读屏毫无感知；自定义下拉选择器只能点击不能滑动选择，读屏用户被迫一个个点开。这些问题的共同根源是把无障碍当成上线前的补丁，而不是组件设计的一部分。可行的流程是把语义写进组件契约：每个公共组件在文档里说明自己的角色、状态与动作，新组件评审时检查这三项，测试里对关键组件做语义断言。这样无障碍不会随迭代退化，也不会在每次改版后重新补一遍。",
      },
      {
        type: "p",
        text: "从投入产出看，无障碍的收益不止于少数用户。字体缩放、对比度、触控目标这些改动同时改善了强光下的可读性、老年用户的操作准确率与单手使用体验；语义树做得好的界面，自动化测试也更容易写，因为可测试性与可访问性共享同一套“元素可被识别、可被操作”的基础。法规层面，欧盟的 European Accessibility Act 已在 2025 年进入适用期，面向消费者的数字服务被要求满足无障碍标准，国内也有信息无障碍相关的规范与评测。把它当作质量维度而不是公益项目，才会在排期里获得真实资源。",
      },
    ],
    interview: [
      {
        q: "contentDescription 应该怎么写？什么时候不该写？",
        a: "描述应该表达元素的用途或结果，而不是外观，例如“删除这条评论”而不是“垃圾桶图标”；同一个界面里不要出现多个完全相同的描述，否则读屏用户无法区分。纯装饰性的图片、已经由父节点合并朗读的子元素、文本本身已经说明含义的按钮，都应该显式设为 null 或清除语义，避免重复朗读与噪音。对于状态类控件，描述之外还要提供 stateDescription，让用户知道“已选中”“已静音”。最后要注意语言与上下文：描述应随界面语言本地化，且不要包含“按钮”“图片”这类角色词，角色由 role 表达，重复描述会让朗读变得啰嗦。",
        level: "高频",
      },
      {
        q: "自绘控件要满足什么条件，读屏用户才能正常操作？",
        a: "至少需要四件事：一个能被聚焦的语义节点、明确的角色、可读的状态、以及可执行的动作。角色告诉读屏这是按钮、开关还是进度条；状态说明当前值，例如“3 星，共 5 星”或“已开启”；动作让双击、滑动之类的手势有对应的语义实现，而不是依赖原始的触摸事件。如果控件支持连续调节，还应提供 setProgress 或 customActions，覆盖读屏的“增大/减小”手势。视觉上还要保证触控目标足够大，否则低视力用户同样点不中。最后用 TalkBack 实际走一遍，确认朗读顺序与操作结果符合预期，因为语义配置正确但顺序混乱依然不可用。",
        level: "高频",
      },
      {
        q: "如何保证焦点顺序与视觉顺序一致？Compose 与 View 各有什么手段？",
        a: "默认情况下语义树的顺序由布局顺序决定，所以最直接的做法是让组合顺序与阅读顺序一致，避免用绝对定位把元素画到别处。需要微调时，Compose 1.6 起可以在 semantics 中设置 traversalIndex 调整同层顺序，用 isTraversalGroup 把一组内容作为整体参与遍历；传统 View 通过 AccessibilityDelegateCompat 重写 onInitializeAccessibilityNodeInfo，或调整 View 的添加顺序与 importantForAccessibility。键盘焦点与读屏焦点是两套机制，前者用 focusRequester 与 focusProperties，后者看语义树，但两者顺序不一致会让同一界面出现两套导航逻辑，应该对齐。对话框与弹窗要确认焦点被限制在窗口内，否则滑动会跑到背景内容。",
        level: "进阶",
      },
      {
        q: "触控目标 48dp 的要求与视觉设计冲突时怎么处理？",
        a: "48dp 约束的是可交互区域，不是图标的绘制尺寸，两者可以解耦：图标保持 24dp，外层容器通过 padding 或 minimumInteractiveComponentSize 扩大到 48dp，点击事件挂在外层。真正的冲突通常来自信息密度：一行里放四五个操作，每个都保证 48dp 会挤不下。这时应该做减法，把次要操作收进溢出菜单或长按菜单，而不是压缩触控区域。还要检查点击区域是否被父容器裁剪，或者被相邻元素的可点区域覆盖，这类问题在真机上表现为“点了没反应”，用 Layout Inspector 看边界最直接。列表项整行可点时，内部的独立按钮要避免事件冲突，通常需要让按钮消费点击并阻止冒泡。",
        level: "进阶",
      },
      {
        q: "TalkBack 从触摸到朗读，系统里发生了什么？",
        a: "TalkBack 是一个 AccessibilityService，它在系统里注册后，由 AccessibilityManagerService 把焦点窗口的 AccessibilityNodeInfo 树推送过来。用户触摸屏幕时，触摸事件先经过无障碍层的触摸探索逻辑，TalkBack 根据坐标在节点树里做命中测试，找到对应节点后读取其文本、角色、状态，交给语音引擎合成朗读，同时通过无障碍焦点高亮框反馈位置。节点的信息来自应用进程：View 体系通过 onInitializeAccessibilityNodeInfo 生成，Compose 通过语义树映射，最终由 AccessibilityInteractionClient 在应用与系统之间传输。这也解释了为什么自绘内容必须主动注册语义：系统只能看到应用暴露的节点，画在 Canvas 上的像素对它不存在。",
        level: "系统",
      },
      {
        q: "为什么无障碍问题很难在自动化测试中完全覆盖？工程上如何取舍？",
        a: "自动化能检查的是可判定的规则：触控目标尺寸、对比度、是否有描述、语义属性是否符合预期，这些用 Accessibility Test Framework 就能扫描。但“朗读是否有意义”“顺序是否符合直觉”“提示语是否有歧义”依赖上下文与语言理解，机器无法判断。工程上的取舍是分层：把可判定的规则全部放进 CI，用 Compose 语义断言锁住关键组件的角色与状态，防止回归；把语义质量交给设计评审与人工走查，至少覆盖登录、搜索、下单这类核心流程。再配合灰度阶段的用户反馈与商店的无障碍标签，形成一个可持续的闭环。追求 100% 自动化既不现实，也会把团队精力从真正的问题上移开。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一个纯装饰性的背景插图，contentDescription 应该怎么设置？",
        options: [
          "写一段详细的画面描述",
          "设为 null，让它不进入语义树",
          "设为图片的文件名",
          "设为所在页面的标题",
        ],
        answer: 1,
        explanation: "装饰性图片不承载信息，写入描述只会增加朗读噪音。设为 null 或清除语义，让读屏跳过它。",
      },
      {
        q: "自绘的开关控件在 TalkBack 下无法切换，最可能缺少什么？",
        options: [
          "更大的图标",
          "语义节点上的状态与切换动作",
          "更快的动画",
          "更深的背景色",
        ],
        answer: 1,
        explanation: "TalkBack 通过语义动作触发交互，若只实现了 pointerInput 而没有 toggleable 或自定义动作，双击不会产生任何效果。同时还需要 stateDescription 播报当前开关状态。",
      },
      {
        q: "关于触控目标尺寸，正确的理解是？",
        options: [
          "图标必须画到 48dp",
          "可交互区域至少 48dp，视觉尺寸可以更小",
          "只要视觉上够大就不需要额外处理",
          "48dp 只适用于按钮，不适用于列表项",
        ],
        answer: 1,
        explanation: "约束针对可点击区域而非绘制尺寸：图标可以保持 24dp，通过外层容器扩大命中范围。列表项整行可点时同样要保证行高足够。",
      },
    ],
  },
  {
    id: "android-testing",
    domainId: "android-app",
    module: "质量与体验",
    title: "测试策略：单测、Compose 测试与 CI 稳定性",
    subtitle: "测试不是覆盖率的数字游戏，而是用可接受的成本买确定的反馈。",
    minutes: 45,
    difficulty: 3,
    tags: ["JUnit", "Compose Test", "Hilt Test", "截图测试"],
    keyPoints: [
      "测试分层依据是反馈速度与保真度的取舍，不是“越多越好”",
      "状态型 Fake 比 Mock 更能表达时序，也更接近真实实现",
      "ViewModel 测试应是纯 JVM 测试，依赖注入而非 Robolectric",
      "截图测试的前提是确定性：时间、字体、动画、网络都必须可控",
      "Flaky 测试要隔离并修根因，加重试只会把问题藏起来",
    ],
    sections: [
      {
        type: "p",
        text: "测试策略的本质是购买反馈：写得越多越安全，但维护成本、执行时间与误报会同步上升。因此分层不是教条，而是按“反馈速度与保真度”的权衡做选择。纯 JVM 单测毫秒级完成，能覆盖状态机、错误映射、业务规则，但它不知道 Android 框架的行为；仪器测试在真机或模拟器上跑，保真度最高，但一次执行要几秒到几十秒，且更容易受环境影响；截图测试介于两者之间，用布局渲染验证视觉回归。成熟的团队通常让 PR 流水线跑大量单测与截图测试，把仪器测试留给核心链路的冒烟与夜间回归，而不是把所有验证都压在一条最慢的链路上。",
      },
      {
        type: "h",
        text: "分层：从毫秒到分钟",
      },
      {
        type: "p",
        text: "JVM 单测是第一层。ViewModel、UseCase、Repository 的映射逻辑都可以脱离 Android 框架测试，前提是它们不持有 Context、不直接读资源、不依赖主线程调度器。协程用 kotlinx-coroutines-test 的 runTest 配 StandardTestDispatcher，通过 MainDispatcherRule 替换 Dispatchers.Main，虚拟时间让 delay 瞬间跳过；Flow 用 Turbine 的 test 块逐个消费事件，断言顺序而不只是终态。第二层是 Robolectric，它在 JVM 上模拟 Android 框架，适合验证依赖资源、SQLite、SharedPreferences 的逻辑，但要注意它模拟的是行为而非真实系统，版本差异与厂商定制覆盖不到。第三层才是仪器测试，负责验证“点击之后界面确实变了”这类跨层行为。",
      },
      {
        type: "code",
        title: "纯 JVM 的 ViewModel 测试：可控调度器 + 状态型 Fake",
        language: "kotlin",
        code: `class MainDispatcherRule(
    private val dispatcher: TestDispatcher = StandardTestDispatcher(),
) : TestWatcher() {
    override fun starting(description: Description) = Dispatchers.setMain(dispatcher)
    override fun finished(description: Description) = Dispatchers.resetMain()
}

class FeedViewModelTest {
    private val repo = FakeFeedRepository() // 可编排：先失败后成功、延迟返回
    private val viewModel = FeedViewModel(repo)

    @get:Rule
    val mainDispatcherRule = MainDispatcherRule()

    @Test
    fun refresh_keepsOldContentWhileLoading() = runTest {
        repo.seed(listOf(Article("1")))
        viewModel.state.test {
            assertEquals(UiState.Loading, awaitItem())

            viewModel.refresh()
            assertEquals(UiState.Loading, awaitItem())
            assertEquals(UiState.Content(listOf(Article("1"))), awaitItem())

            cancelAndIgnoreRemainingEvents()
        }
    }
}`,
      },
      {
        type: "table",
        headers: ["层级", "代表工具", "单次耗时", "最适合验证"],
        rows: [
          ["JVM 单测", "JUnit + coroutines-test + Turbine", "毫秒", "状态机、UseCase、错误映射"],
          ["Robolectric", "Robolectric + Shadow", "百毫秒", "依赖资源与 SQLite 的逻辑"],
          ["Compose 测试", "compose-ui-test", "秒级", "交互、语义、导航、无障碍"],
          ["Espresso", "espresso-core", "秒级", "View 体系端到端流程"],
          ["截图测试", "Paparazzi、Roborazzi", "百毫秒到秒", "视觉回归、多尺寸与深色模式"],
          ["端到端", "UI Automator", "十秒级", "跨应用、系统权限与通知"],
        ],
      },
      {
        type: "p",
        text: "Fake 与 Mock 的选择经常被讨论错方向。Mock 擅长验证交互，例如“是否调用了支付接口一次”，但它对时序与状态的表达能力很弱，一旦被测代码多调用一次或被重构，测试就会碎。Fake 是一个可工作的简化实现，内部维护状态，可以精确表达“第一次超时、第二次成功”“返回空列表再返回两条”，测试读起来像业务场景而不是调用记录。经验法则是：Repository、数据源、时间源用 Fake；需要验证“某个副作用被触发”的边界用 Mock；数据类、框架类不要 Mock。判断标准是测试失败时你希望看到什么信息——是“少调用了一次”还是“界面显示了错误文案”，后者通常更有价值。",
      },
      {
        type: "h",
        text: "Compose 测试与 Hilt 注入",
      },
      {
        type: "p",
        text: "Compose 测试的核心是语义树，而不是视图树。onNodeWithText、onNodeWithTag、onNodeWithContentDescription 都是在语义树上查找，因此给关键节点加 testTag 是最稳的定位方式，文本会随文案与语言变化。createComposeRule 不启动 Activity，适合纯组合测试；createAndroidComposeRule 提供 Activity 环境，适合需要 Context、导航或权限的场景。测试规则会自动等待组合与协程空闲，但动画、无限循环的进度条、网络请求会让它一直“不空闲”，此时要用 mainClock.advanceTimeBy 手动推进，或把动画在测试环境关掉。涉及 Hilt 时，用 @HiltAndroidTest 加自定义 runner，通过 @UninstallModules 与 @BindValue 替换依赖，Compose 部分则用承载 @AndroidEntryPoint 的测试 Activity。",
      },
      {
        type: "code",
        title: "Hilt 注入 + Compose 语义断言",
        language: "kotlin",
        code: `@HiltAndroidTest
class CheckoutScreenTest {
    @get:Rule(order = 0)
    val hiltRule = HiltAndroidRule(this)

    @get:Rule(order = 1)
    val composeRule = createAndroidComposeRule<HiltTestActivity>()

    @BindValue
    @JvmField
    val payments: Payments = FakePayments(decline = true) // 替换真实实现

    @Test
    fun declinedPayment_showsRetryEntry() {
        composeRule.setContent { CheckoutScreen() }

        composeRule.onNodeWithText("支付").performClick()
        composeRule.onNodeWithText("支付失败，请重试").assertIsDisplayed()
        composeRule.onNodeWithTag("retry").assertIsEnabled()
    }
}`,
      },
      {
        type: "p",
        text: "截图测试解决的是“逻辑对但界面坏了”这一类回归。它的价值在于把间距、裁切、主题色、字号这些难以断言的属性固化成基线图片，改动导致的像素差异会在 CI 中直接暴露。代价是确定性：字体渲染、系统版本、语言、时区、动画进度、网络图片都会让截图抖动。可行的做法是固定 locale 与字体缩放、注入固定时钟、禁用动画、把网络图片替换成占位图，并在测试里使用固定尺寸的设备配置。基线更新必须有明确流程，通常是单独提交并附上截图差异，否则很容易出现“跑一次更新一次”的橡皮图章。Paparazzi 在 JVM 上用布局渲染，速度快；Roborazzi 借助 Robolectric 支持更多真实行为；Compose 的预览截图测试插件则在 Gradle 层提供类似能力，适合以 Compose 为主的项目。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "重试只会掩盖 flaky",
        text: "给失败用例自动重试三次，通过率会好看，但缺陷仍在，只是被藏进了概率里。正确做法是标记并隔离：记录失败率、保留现场（截图、日志、视频），定位根因后修掉。连续两周零失败的用例才允许移出隔离区。",
      },
      {
        type: "p",
        text: "Flaky 的根因高度集中。时间相关：依赖真实时钟或 delay，解决方案是注入 Clock 与虚拟时间。动画相关：无限动画让测试框架永远等不到空闲，解决方案是关闭动画或手动推进时钟。网络相关：测试里访问真实接口，解决方案是 Fake 或 MockWebServer。顺序相关：用例之间共享静态状态或数据库，解决方案是每个用例独立初始化，必要时用 Test Orchestrator 隔离进程。并发相关：多个协程竞争同一状态，解决方案是收敛到单一调度器并显式等待。设备相关：动画缩放、字体大小、深色模式被前一个用例改动，解决方案是在测试前用 adb 或测试规则重置系统设置。逐条排查，比盲目加重试有效得多。",
      },
      {
        type: "p",
        text: "CI 的组织方式决定了反馈是否及时。建议分三级：提交级流水线只跑受影响的单测与 lint，控制在几分钟内；合并级增加截图测试与核心 Compose 测试；夜间跑完整的仪器测试矩阵，覆盖多个 API 版本与屏幕尺寸。仪器测试用 Gradle Managed Devices 在无头环境跑，选 ATD 镜像可以显著降低启动时间；用 numShards 分片并行，但要保证分片之间没有共享状态。缓存要覆盖 Gradle 依赖与构建缓存，否则每次冷启动的下载时间会超过测试本身。覆盖率可以作为趋势指标，但不能作为门禁的唯一标准：一个覆盖率 90% 但全是 getter 断言的模块，实际保护力可能不如覆盖率 60% 但覆盖了所有错误分支的模块。测试耗时也要持续监控：单个测试类超过一分钟，通常说明它在做不该做的事，应拆分或上移。截图基线建议放在独立模块，避免主模块的构建缓存被频繁击穿；Compose 项目可以按 feature 拆分 UI 测试模块，借助 Gradle 并行缩短墙钟时间。",
      },
      {
        type: "list",
        items: [
          "ViewModel 测试是否完全脱离 Android 框架与真实网络",
          "Fake 是否能表达失败、重试、空数据等时序场景",
          "关键节点是否有稳定的 testTag，而不是依赖文案",
          "截图测试是否固定了语言、字号、动画与网络图片",
          "flaky 用例是否有隔离区与失败率统计，而不是自动重试",
        ],
      },
      {
        type: "p",
        text: "失败模式往往不是“没写测试”，而是“写了但不维护”。断言实现细节的测试会在重构时成批失败，团队于是习惯性删除；只测 happy path 的测试给了虚假的安全感，一到异常分支就漏；把仪器测试当单测写，跑一次要十分钟，最后没人愿意在本地执行；用 Mock 验证每一个调用，重构一次要改几十个测试。修法是把测试写在行为边界上：给定输入与依赖状态，断言用户可观察的输出。这样重构内部实现不会破坏测试，而真正的行为变化一定会被捕获。测试代码也是代码，需要命名、分层与复用，否则它会先于生产代码腐烂。",
      },
      {
        type: "p",
        text: "衡量测试是否健康，可以看四个指标：单测执行总时长、PR 流水线的通过率、flaky 用例占比、以及从提交到拿到反馈的时长。前两个反映维护成本，第三个反映可信度，第四个直接决定开发者是否愿意在本地跑测试。如果单测要跑五分钟，团队一定会跳过；如果 flaky 占比超过 5%，红灯就会被无视，测试的约束力随之消失。把这些指标放进团队看板，比追求覆盖率数字更能改善质量。",
      },
    ],
    interview: [
      {
        q: "为什么 ViewModel 测试不应该依赖 Robolectric？",
        a: "ViewModel 的职责是持有界面状态并编排业务逻辑，它不该知道 Android 框架的存在。依赖 Robolectric 通常意味着 ViewModel 直接读了资源、持有了 Context 或用了框架的调度器，这些都是分层被打破的信号。纯 JVM 测试用 runTest 加虚拟时间，毫秒级完成，也不受 Robolectric 版本与 SDK 模拟差异影响。要做到这一点，需要把字符串换成资源 id 或领域错误类型，把时间与随机数通过构造参数注入，把 Dispatchers.Main 用测试规则替换。只有真正依赖框架行为的部分，例如 Room 的 SQL 或 DataStore 的序列化，才交给 Robolectric 或仪器测试。",
        level: "高频",
      },
      {
        q: "Fake 与 Mock 分别适合什么场景？为什么推荐 Fake 作为默认？",
        a: "Fake 是可工作的简化实现，内部维护状态，能表达“第一次失败第二次成功”“数据逐渐到达”这类时序，测试读起来像业务场景；Mock 记录调用并验证交互，适合确认某个副作用确实发生，例如支付接口只被调用一次。推荐 Fake 作为默认，是因为它把测试与实现细节解耦：只要接口语义不变，重构内部实现不会让测试失败。Mock 的代价是脆，任何调用顺序或次数的变化都会让它红，久而久之团队会为了绿灯而改断言。实践上可以对 Repository、数据源、时间源用 Fake，对跨进程或难以构造的边界用 Mock，并且避免 Mock 数据类与框架类，那些用真实对象更简单也更可靠。",
        level: "高频",
      },
      {
        q: "Compose 测试中，测试一直超时或卡住，通常是什么原因？",
        a: "最常见的原因是界面一直处于“不空闲”状态：无限循环的动画、持续发射的 Flow、未完成的协程、或者用 LaunchedEffect 发起的真实网络请求。Compose 测试规则会等待组合与协程空闲，只要有持续工作就无法进入稳定状态。解决办法是让测试环境可控：动画用测试时钟手动推进或直接关闭，网络与数据源替换成 Fake，长任务改成按需触发。另一种情况是主线程被阻塞，例如在组合里做了同步 IO，导致测试无法推进帧。排查时可以先注释掉可疑的 LaunchedEffect，确认是否仍在等待；再用 mainClock.autoAdvance 与 advanceTimeBy 观察状态变化。",
        level: "进阶",
      },
      {
        q: "截图测试如何做到稳定？基线更新应该遵循什么流程？",
        a: "稳定性来自消除所有不确定输入：固定设备尺寸与密度、固定 locale 与字体缩放、固定时区与时钟、禁用动画、把网络图片与动态内容替换成占位、避免随机数与自增 id。渲染引擎的差异也要考虑，同一份布局在不同 SDK 版本上可能有像素级差别，所以基线要与运行环境绑定。基线更新必须有评审：先看差异图，确认变化符合预期，再单独提交并说明原因；如果允许“跑一次自动更新”，基线就会逐渐失去意义。还要设置合理的容差，抗锯齿造成的微小差异不应导致失败，但结构性位移必须拦截。截图测试适合覆盖静态页面与关键状态，不适合覆盖交互动画。",
        level: "进阶",
      },
      {
        q: "Hilt 在测试中是如何替换依赖的？@BindValue 与 @UninstallModules 有什么区别？",
        a: "Hilt 测试通过 @HiltAndroidTest 生成测试专用的组件，配合自定义 runner 使用 HiltTestApplication 作为 Application。@UninstallModules 移除生产模块，让你用 @InstallIn(TestComponent::class) 的测试模块提供替身；@BindValue 更轻量，直接把测试类里的字段绑定到依赖图中，适合单个依赖的替换，例如把 Payments 换成 FakePayments。两者都要求注入发生在 super.onCreate 之前，所以规则顺序很重要：HiltAndroidRule 必须先于启动 Activity 的规则执行。需要注意测试组件的作用域与生产不同，单例在测试之间不共享，这既是隔离也是坑——如果被测代码依赖跨测试的缓存，行为会与线上不一致。",
        level: "系统",
      },
      {
        q: "为什么仪器测试在 CI 上又慢又不稳定？系统层面有哪些优化空间？",
        a: "仪器测试要为每个测试安装应用、启动进程、初始化框架，冷启动成本高；模拟器还要启动完整系统镜像，在无硬件加速的环境里更慢。不稳定的来源包括系统动画、后台同步、内存压力导致的进程被杀、以及测试之间的状态残留。优化手段分几层：用 ATD 等精简镜像减少启动时间，用 Gradle Managed Devices 在 CI 中统一管理设备生命周期，用分片并行缩短墙钟时间，用 Test Orchestrator 让每个用例在独立进程中运行以消除状态污染，用关闭动画与固定系统设置减少随机性。更深一层是减少仪器测试数量，把能在 JVM 验证的逻辑上移，只保留真正需要真实框架的用例。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "下列哪种测试最适合验证“失败后展示重试按钮”这一行为？",
        options: [
          "对 ViewModel 的纯 JVM 单测，配合 Fake 返回失败",
          "在真机上手动点击验证",
          "对 Repository 的 Mock 调用次数断言",
          "对数据库的迁移测试",
        ],
        answer: 0,
        explanation: "这是状态到 UI 的映射逻辑，用 Fake 制造失败、断言 ViewModel 输出的状态最直接也最快。真机手测无法回归，Mock 调用次数不验证界面行为。",
      },
      {
        q: "Compose 测试中，给节点加 testTag 的主要好处是？",
        options: [
          "提升渲染性能",
          "让查找不依赖会变化的文案与语言",
          "自动生成无障碍描述",
          "减少 APK 体积",
        ],
        answer: 1,
        explanation: "语义树查找常按文本进行，文案一改测试就碎。testTag 提供稳定的定位标识，与显示内容解耦。",
      },
      {
        q: "面对一个偶发失败的仪器测试，最合理的处理是？",
        options: [
          "配置自动重试三次，通过即可",
          "直接删除该用例",
          "隔离并记录失败率，定位根因后修复",
          "把断言改宽松，让它总是通过",
        ],
        answer: 2,
        explanation: "重试、删除、放宽断言都会掩盖真实缺陷。正确做法是隔离、保留现场、分析根因（时间、动画、网络、顺序、并发），修复后再移出隔离区。",
      },
    ],
  },
  {
    id: "android-security",
    domainId: "android-app",
    module: "质量与体验",
    title: "安全：Keystore、传输加固与攻击面收敛",
    subtitle: "客户端永远不可信，安全的目标是让攻击成本高于收益，而不是追求绝对安全。",
    minutes: 47,
    difficulty: 3,
    tags: ["Keystore", "Network Security Config", "WebView", "Play Integrity"],
    keyPoints: [
      "密钥应生成在 Keystore 中且不可导出，加密只做运算，不搬运明文密钥",
      "AES-GCM 的 IV 必须每次随机且随密文保存，复用 IV 等于泄露明文",
      "证书固定要配至少一个备用 pin 并设置过期时间，否则轮换即全量故障",
      "WebView 的默认加固是关文件访问、禁混合内容、域名白名单、SSL 错误直接取消",
      "完整性检测只能提高攻击成本，真正的授权判断必须放在服务端",
    ],
    sections: [
      {
        type: "p",
        text: "做移动安全先要接受一个前提：客户端不可信。APK 可以被反编译、重打包、注入 Hook，运行时可以被调试、内存可以被 dump，用户的设备可能已 root。因此客户端的一切校验都只是“提高攻击成本”，不能作为授权依据；真正的权限判断、风控决策、金额校验必须在服务端完成。在这个前提下，端上要做的是三件事：把该保护的密钥保护住、把该加密的传输加密住、把攻击面收敛到最小。三者里最容易做错的是第一件——很多团队把密钥硬编码进代码或 BuildConfig，再用它加密本地数据，等于把锁和钥匙一起交给攻击者。",
      },
      {
        type: "h",
        text: "密钥：只生成，不导出",
      },
      {
        type: "p",
        text: "Android Keystore 提供的核心保证是密钥材料不出安全硬件：密钥在 TEE 或 StrongBox 中生成与使用，应用进程只能拿到一个句柄，加密运算在硬件内完成。这意味着即使攻击者拿到 root 权限，也无法直接把密钥读走，只能在你授权的条件下调用它。用 KeyGenParameterSpec 生成 AES-256-GCM 密钥时，要显式要求随机 IV（setRandomizedEncryptionRequired）、指定用途与分组模式，并考虑是否绑定用户认证——setUserAuthenticationRequired 配合 setUserAuthenticationParameters 可以要求每次使用密钥前验证生物特征或锁屏密码，适合支付、密钥库这类高敏感场景。StrongBox 在 Android 9 起可用，安全等级更高但速度慢、可用性因设备而异，必须捕获 StrongBoxUnavailableException 并回退到 TEE。Jetpack 的 security-crypto 库（EncryptedSharedPreferences、EncryptedFile）已被官方标记为弃用，新项目应基于 Keystore 自行封装，或使用 Tink 这类维护中的密码库。",
      },
      {
        type: "code",
        title: "Keystore 中的 AES-GCM：IV 与密文一起存",
        language: "kotlin",
        code: `object Crypto {
    private const val ALIAS = "master_key"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_BYTES = 12

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.let { return it.secretKey }

        val spec = KeyGenParameterSpec.Builder(
            ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true) // 禁止调用方自行指定 IV
            .build()

        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            .apply { init(spec) }
            .generateKey()
    }

    fun encrypt(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return cipher.iv + cipher.doFinal(plain) // IV 与密文一起持久化
    }

    fun decrypt(payload: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
            Cipher.DECRYPT_MODE,
            key(),
            GCMParameterSpec(128, payload, 0, IV_BYTES),
        )
        return cipher.doFinal(payload, IV_BYTES, payload.size - IV_BYTES)
    }
}`,
      },
      {
        type: "table",
        headers: ["威胁", "端上控制", "仍然存在的缺口"],
        rows: [
          ["设备丢失后被读数据", "Keystore 密钥 + 文件加密", "解锁状态下内存中的明文仍可被读"],
          ["中间人抓包", "TLS + 禁用明文流量", "用户安装恶意 CA 或企业代理"],
          ["伪造证书", "证书固定 + 备用 pin", "pin 轮换失败会导致全量不可用"],
          ["WebView 注入", "关闭 JS 桥、域名白名单", "受信域名内的 XSS 仍可能触发桥接"],
          ["重打包与改包", "Play Integrity + 服务端校验", "可被绕过，只能提高成本"],
          ["日志与截图泄露", "发布包剥离日志、FLAG_SECURE", "第三方 SDK 自行上报难以完全控制"],
        ],
      },
      {
        type: "p",
        text: "传输层加固首先是把明文流量关掉。targetSdk 28 起 cleartextTrafficPermitted 默认为 false，但很多项目为了兼容旧接口显式打开了它，等于给降级攻击留了口子。Network Security Config 可以按域名细化策略：基础配置禁用明文、只信任系统证书；特定域名开启证书固定，声明一组 SHA-256 的 SPKI pin，并设置过期时间。固定证书的价值是防止恶意 CA 签发伪造证书，代价是运维风险：一旦服务端换证书而客户端没有对应的备用 pin，所有旧版本会立刻无法连接。因此必须至少配置一个备用 pin（通常是下一张证书或中间 CA），并给 pin-set 设置合理的 expiration，让应用在证书轮换窗口自动回退到系统信任链。调试构建可以通过 debug-overrides 放宽限制，但绝不能在发布包中保留。",
      },
      {
        type: "code",
        title: "Network Security Config：禁明文、配固定、留调试口",
        language: "xml",
        code: `<network-security-config>
    <base-config cleartextTrafficPermitted="false">
        <trust-anchors>
            <certificates src="system" />
        </trust-anchors>
    </base-config>

    <domain-config>
        <domain includeSubdomains="true">api.example.com</domain>
        <pin-set expiration="2027-06-01">
            <pin digest="SHA-256">当前证书 SPKI 的 base64</pin>
            <pin digest="SHA-256">备用证书 SPKI 的 base64</pin>
        </pin-set>
    </domain-config>

    <debug-overrides>
        <trust-anchors>
            <certificates src="user" />
        </trust-anchors>
    </debug-overrides>
</network-security-config>`,
      },
      {
        type: "p",
        text: "WebView 是端上最大的攻击面之一，因为它同时具备执行脚本、访问网络、读取本地文件的能力。加固的原则是最小能力：不需要脚本就关掉 JavaScript；确实需要原生桥接时，只暴露必要方法并用 @JavascriptInterface 标注，且确保加载的页面来自受信域名，因为桥接方法对页面里的任何脚本都可见，一个 XSS 就能调用你的原生能力。文件访问要显式关闭 allowFileAccess 与 allowContentAccess，混合内容设为 NEVER_ALLOW，SSL 错误一律 handler.cancel() 而不是 proceed——很多历史漏洞都源于“为了兼容让用户忽略证书错误”。跳转要在 shouldOverrideUrlLoading 里做协议与域名白名单，拦截 intent://、file:// 这类 scheme，防止外部页面唤应用内组件。加载不可信内容时，把 WebView 放到独立进程，崩溃与内存泄漏也不会拖垮主进程。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "完整性检测不是授权",
        text: "Play Integrity 能告诉你设备是否通过系统完整性校验、应用是否来自 Play、请求是否被篡改，但这些结论必须由服务端验证后再决定是否放行。把判断写在客户端，攻击者改一个返回值就绕过了。它适合做风控信号与分级限流，不适合当唯一门禁。",
      },
      {
        type: "p",
        text: "组件与进程边界也需要收敛。targetSdk 31 起，所有带 intent-filter 的组件必须显式声明 android:exported，这是强制你回答“谁能调我”的问题；不需要外部访问的 Activity、Service、Receiver 一律设为 false，需要暴露的用自定义签名权限保护，或校验调用方包名与签名。PendingIntent 从 Android 12 起必须指定可变性，绝大多数场景应该用 FLAG_IMMUTABLE，只有确实需要由系统填充字段时才用 MUTABLE，并限制目标包名。点击劫持可以通过 android:filterTouchesWhenObscured 与检查 MotionEvent 的遮挡标志来防护，敏感操作还应校验窗口是否被覆盖。这些改动成本很低，却能消掉一整类“任意应用拉起我的页面并传入恶意参数”的问题。",
      },
      {
        type: "p",
        text: "本地存储的分级要清楚：令牌、密钥、隐私数据属于最高敏感级，必须加密且尽量短命；用户偏好、缓存属于低敏感级，可以明文但要防止被备份带走。android:allowBackup 默认开启，会把应用数据同步到云端或迁移到新设备，敏感数据应通过 dataExtractionRules 排除，或直接关闭备份。生物识别解锁不要把“验证成功”当成授权结果，正确做法是用 CryptoObject 把密钥使用与认证绑定，认证成功后才能解密，否则攻击者 Hook 一下回调就能绕过。截屏保护用 FLAG_SECURE，作用于本应用窗口，能阻止截图与最近任务缩略图，但对用另一台设备拍照无能为力，因此敏感信息还应做遮罩与延时展示。",
      },
      {
        type: "p",
        text: "日志是最容易被忽视的泄露渠道。很多团队以为发布包会自动去掉 Log，实际上 R8 默认不会删除日志调用，除非配置 assumenosideeffects 或使用自带发布策略的日志库。OkHttp 的日志拦截器如果只在 debug 生效还算安全，一旦误配到 release，请求头里的 token 会完整打进日志。崩溃上报同样要脱敏：异常信息里可能带 URL 参数、用户 id、手机号，上报前要统一过滤。第三方 SDK 是另一个盲区，广告与分析库可能自行采集设备标识，接入前应审查其隐私清单，并在隐私政策里如实披露。发布构建还要确认 debuggable 为 false、WebView 调试关闭、测试后门与 mock 开关全部移除。",
      },
      {
        type: "list",
        items: [
          "是否存在硬编码密钥、BuildConfig 中的 secret、明文 token 落盘",
          "AES-GCM 的 IV 是否随机且随密文保存，是否存在 ECB 或固定 IV",
          "发布包是否禁用明文流量，证书固定是否配了备用 pin 与过期时间",
          "WebView 是否关闭文件访问、限制域名、SSL 错误一律取消",
          "exported 组件、PendingIntent 可变性、敏感窗口的 FLAG_SECURE 是否收敛",
        ],
      },
      {
        type: "p",
        text: "失败模式往往来自“为了跑通而放宽”。为了兼容一个老接口打开明文流量，结果所有域名都可被降级；为了调试方便把用户证书加进信任链，发布包忘了移除；为了快速上线在 WebView 里开启 file:// 访问并暴露桥接，等于把本地文件读取能力交给任意页面；为了省事把 token 存进 SharedPreferences 并依赖 allowBackup 迁移，换机时令牌被带到新设备。这些决定在当下都“只是一个小开关”，但它们共同构成了攻击面。安全评审的价值就在于把这些开关摆到台面上，让每个放宽都有明确的期限与补偿措施。",
      },
      {
        type: "p",
        text: "最后是取舍。安全措施都有成本：证书固定增加运维风险，强生物识别绑定降低可用性，完整性检测带来误判与客服成本，加密与校验增加耗电。合理的做法是按数据敏感度分层：普通内容不做额外保护，账号相关做传输加固与令牌短命，资金与隐私相关才上硬件密钥、生物识别绑定与服务端风控。同时保留降级路径，例如强完整性校验失败时降级为只读或人工审核，而不是直接封号。安全的目标不是让应用无法被攻破，而是让攻击的成本、时间与可追溯性都变得不划算。",
      },
    ],
    interview: [
      {
        q: "Android Keystore 能防住什么？又不能防住什么？",
        a: "Keystore 的核心价值是密钥材料不可导出：密钥在 TEE 或 StrongBox 中生成与使用，应用只能通过句柄请求加解密，即使设备被 root，攻击者也无法直接把密钥读出来。它还能把密钥使用与用户认证绑定，要求每次运算前验证生物特征或锁屏密码，并能在生物特征变更时让密钥失效。但它防不住应用自身逻辑被 Hook：如果攻击者能调用你的解密函数，就能拿到明文；也防不住解锁状态下的内存 dump 与界面截屏。因此 Keystore 解决的是“密钥保管”，不是“数据不被使用”，真正的防护还要配合代码混淆、完整性检测与服务端风控。",
        level: "高频",
      },
      {
        q: "为什么 AES-GCM 的 IV 不能复用？实际代码里应该怎么存？",
        a: "GCM 是流式认证加密，安全性依赖同一密钥下 IV 的唯一性。一旦两条消息使用相同密钥与 IV，攻击者可以通过异或恢复出明文，甚至伪造认证标签，后果比“泄露一条消息”严重得多。正确做法是让系统生成随机 IV（setRandomizedEncryptionRequired），加密后把 IV 与密文拼接或按固定长度前缀一起存储，解密时先读取 IV 再初始化 Cipher。IV 不需要保密，但必须完整保存且不能被重用；如果自己生成，要使用 SecureRandom 并保证 12 字节长度。绝对不要在代码里写死 IV，也不要用计数器以外的可预测值。",
        level: "高频",
      },
      {
        q: "证书固定有什么风险？如何设计才不会因为换证书导致全量故障？",
        a: "固定证书把服务端身份绑死在某张证书或某个公钥上，一旦服务端轮换证书而客户端没有对应 pin，所有旧版本会立刻无法连接，且无法通过发版快速修复，这是最典型的高危运维事故。设计上至少要做三件事：配置备用 pin，覆盖下一张证书或签发它的中间 CA；给 pin-set 设置 expiration，到期后自动回退到系统信任链，避免旧版本永久锁死；在服务端保留回滚窗口，证书轮换前先确认线上版本的 pin 覆盖情况。还可以按域名分级，只对核心 API 做固定，静态资源与第三方域名交给系统信任链。发布前用测试包验证新证书能被旧版本接受，是必须的流程。",
        level: "进阶",
      },
      {
        q: "WebView 的常见加固项有哪些？为什么 JavaScript 桥接最危险？",
        a: "基础加固包括：不需要脚本时关闭 JavaScript；关闭文件与内容访问；混合内容设为禁止；SSL 错误一律取消而不是让用户忽略；跳转做协议与域名白名单；开启 Safe Browsing；对不可信内容使用独立进程。桥接之所以最危险，是因为 addJavascriptInterface 暴露的方法对页面里的任何脚本都可见，包括通过 XSS 注入的脚本，攻击者可以借此调用原生能力读取文件、获取令牌、发起请求。缓解方式是只暴露最小方法集、校验调用来源、对参数做严格校验，并确保加载的页面全部来自受信域名。即便如此，一旦受信域名出现 XSS，桥接仍是直达原生的通道，所以高敏感能力不应通过 WebView 暴露。",
        level: "进阶",
      },
      {
        q: "Play Integrity 的判定结果应该怎么用？为什么不能在客户端做最终判断？",
        a: "Play Integrity 返回的是一组 verdict，描述设备完整性、应用来源与请求完整性，它的结论由 Google 的服务器签发，客户端拿到的是一个加密令牌。正确的用法是把令牌连同请求一起发给自己的服务端，由服务端向 Google 验证后再决定放行级别。原因很直接：客户端可以被 Hook，改一个布尔值就能绕过本地判断；令牌本身也可能被重放到其他请求，因此要校验 requestHash 与 nonce 的一次性。实践上不建议做成“通过/不通过”的二元门禁，而是分级：强完整性放行全部功能，基本完整性限制敏感操作，失败则降级为只读或人工审核，避免误伤使用定制系统或企业设备的正常用户。",
        level: "系统",
      },
      {
        q: "从系统角度看，应用沙箱提供了哪些隔离？为什么还需要额外的加密？",
        a: "Android 沙箱主要由三层构成：Linux 的 uid/gid 隔离让每个应用只能访问自己的文件与受限的系统资源；SELinux 的强制访问控制把进程域与文件类型绑定，即使 root 之外的越权也会被拒绝；签名与权限模型控制组件能否被外部调用。这些隔离保证应用之间不能随意读写数据，但同一个 uid 内的代码共享全部权限，一旦应用本身被注入或设备被 root，沙箱内的数据就对攻击者透明。额外加密解决的是“数据离开沙箱边界后仍然安全”的问题：备份文件、可移动存储、云同步、以及设备丢失后的物理访问。配合 Keystore 把密钥锁在硬件里，才能做到“拿到文件也解不开”。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "使用 AES-GCM 加密本地数据时，IV 应该如何处理？",
        options: [
          "全局固定一个 IV，节省存储空间",
          "每次加密随机生成，并与密文一起保存",
          "由服务端统一下发并复用",
          "不需要 IV，GCM 会自动处理",
        ],
        answer: 1,
        explanation: "GCM 要求同一密钥下 IV 唯一，复用会导致明文泄露与认证伪造。应让系统生成随机 IV，随密文保存，解密时读回使用。",
      },
      {
        q: "关于证书固定，下列做法最稳妥的是？",
        options: [
          "只固定当前一张叶子证书",
          "固定多张证书并设置 expiration，保留回退到系统信任链的能力",
          "对所有域名统一固定，简化配置",
          "在 debug 构建中关闭固定即可",
        ],
        answer: 1,
        explanation: "单张固定会在证书轮换时导致全量不可用。多 pin 加过期时间可以在轮换窗口自动回退，兼顾安全与可用性。",
      },
      {
        q: "WebView 中处理 onReceivedSslError 的正确方式是？",
        options: [
          "调用 handler.proceed() 让用户继续访问",
          "弹窗询问用户是否继续",
          "调用 handler.cancel()，拒绝加载",
          "忽略回调，交给系统处理",
        ],
        answer: 2,
        explanation: "SSL 错误意味着证书链不可信，继续访问会暴露中间人攻击风险，应直接取消。历史漏洞多源于让用户选择继续。",
      },
    ],
  },
];
