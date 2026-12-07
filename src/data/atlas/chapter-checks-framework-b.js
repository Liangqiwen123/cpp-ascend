// Native Atlas · Framework 章节自测（B）
// 覆盖安装与包管理、渲染与输入、ART 运行时、HAL 与安全边界四组主题。
// 每个主题 5 题，chapter 是该主题内 h 标题的 0 基下标，keyPoint 对应主题 keyPoints 的下标。

export const FRAMEWORK_CHAPTER_CHECKS_B = {
  "pms-install-sign": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一次安装失败在 installd 创建数据目录这一步。关于这条链路上的职责划分，哪项正确？",
      options: [
        "installd 只负责 dexopt，数据目录与 uid 由 PMS 直接写入 /data",
        "PMS 收口解析、签名校验与包记录，installd 代理目录、uid 与 dexopt；失败由 PMS 汇总成错误码并回滚包记录",
        "PackageInstaller 持有最终决定权，PMS 只负责转发安装请求",
        "失败时 packages.xml 已提交，只能靠手动删除记录修复",
      ],
      answer: 1,
      explanation:
        "PMS 是包状态的收口点，但目录与 uid 由 installd 代理，解析、签名与账本提交在 PMS 侧完成。失败按事务回滚并返回 INSTALL_FAILED_* 错误码，dexopt 的中间产物可能残留。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "staged install 与 incremental install 都把安装拆成准备与提交两阶段。下列哪项区分是正确的？",
      code: "adb shell pm install-create -r -S 10485760\n# 返回 Success: created install session [42]\nadb shell pm install-write -S 10485760 42 base app.apk\nadb shell pm install-commit 42",
      options: [
        "staged 依赖 v4 签名与 fs-verity，incremental 只是把 dexopt 延后",
        "incremental 用 v4 签名与 fs-verity 支持边下边装，staged 先把 APK 落盘、等空闲再完成替换，两者都要求安装器与分发端配合",
        "两者都只能由 adb install 触发，应用商店无法使用",
        "两者都不产生 session，因此不需要回滚",
      ],
      answer: 1,
      explanation:
        "incremental 依赖 v4 签名与 fs-verity 才能按需拉取缺失块，staged 只是把落盘与替换分开。两者的准备阶段都需要安装器与分发端配合，普通 adb install 只走最基础的一次性会话。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "关于 APK 签名方案 v1 到 v4 的覆盖范围，哪项正确？",
      code: "apksigner verify --print-certs --verbose app.apk",
      options: [
        "v1 对整个 APK 文件做哈希，v2 只签 ZIP 条目",
        "v3 用 fs-verity 做块级校验，因此不再需要证书链",
        "v4 是 JAR 签名的别名，只用于 Android 11 之前的设备",
        "v2 在 APK 末尾插入签名块并对整文件校验，v3 在其上增加 proof-of-rotation 的密钥轮换，v4 用 Merkle 树配合 fs-verity",
      ],
      answer: 3,
      explanation:
        "v1 只保护 ZIP 条目，v2 才覆盖整个文件，v3 加入密钥轮换的 lineage，v4 面向增量安装做块级校验。签名是应用身份，不是文件校验和。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "某应用更换签名密钥后直接覆盖安装，返回 INSTALL_FAILED_UPDATE_INCOMPATIBLE。下列哪种处理能在保留用户数据的前提下完成升级？",
      options: [
        "adb install -d 降级安装",
        "pm clear 后重装",
        "新包同时携带由旧密钥签名的 lineage，走 v3 密钥轮换，系统验证链后才允许覆盖",
        "把包名改成新名字再安装",
      ],
      answer: 2,
      explanation:
        "覆盖安装比较的是签名身份，清数据、改包名与降级都无法绕过。只有带 lineage 的 v3 轮换能让系统确认新密钥获得旧密钥授权，从而保留数据完成升级。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "把带 privileged 权限声明的应用放进 /system/priv-app 后设备反复重启，logcat 里 PMS 抛异常。最可能的原因是什么？",
      options: [
        "privapp-permissions 白名单未包含该权限，PMS 在开机扫描时拒绝该应用并抛异常",
        "应用没有声明 directBootAware",
        "应用 targetSdk 高于系统版本",
        "APK 没有使用 v4 签名",
      ],
      answer: 0,
      explanation:
        "privileged 权限必须由 /system/etc/permissions 或 /vendor/etc/permissions 的白名单显式授予。缺失时 PMS 在开机扫描阶段直接拒绝该应用，严重时会让 system_server 重启。",
    },
  ],
  "pms-package-scan": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "开机扫描时同一个包名同时出现在 system 与 data/app，签名相同且 data 侧 versionCode 更高。按分区扫描与合并规则，结果是什么？",
      code: "adb shell dumpsys package com.example.app | grep -E 'userId=|codePath|versionName|flags='",
      options: [
        "system 包先占住包名，data 包被忽略",
        "两个包都保留，由用户选择启动哪个",
        "签名相同但路径不同，直接判为冲突并跳过两个包",
        "data/app 的升级包覆盖 system 包，并标记为 updated system app",
      ],
      answer: 3,
      explanation:
        "扫描顺序让 system 包先占住包名与 uid，同签名的 data 升级包随后覆盖，并在 flags 里标记为 updated system app。不同签名的同名包才会被判为冲突。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "PackageParser2 解析出的 ParsedPackage 不包含下列哪一项？",
      options: [
        "sharedUserId 与 uses-sdk 范围",
        "split 的继承关系与 overlay 目标",
        "运行时授予状态与 appops 模式",
        "组件的 intent-filter 与权限声明",
      ],
      answer: 2,
      explanation:
        "解析层只描述 APK 的静态结构，包括 split、overlay、uses-sdk 与权限声明。运行时授予状态与 appops 由 Settings 与 PermissionManager 维护，不在 ParsedPackage 里。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "packages.xml 的写入采用临时文件、fsync、rename 并保留备份。这样做的直接保证是什么？",
      code: "adb shell ls -l /data/system/packages.xml /data/system/packages.list",
      options: [
        "写入失败时不会留下半个 XML，重启后要么读到新版本要么读到旧版本",
        "并发写入的多个进程可以同时修改同一个文件",
        "签名校验失败时可以回滚已安装的 APK",
        "packages.list 与 packages.xml 永远强一致",
      ],
      answer: 0,
      explanation:
        "rename 是原子的，断电后只会看到完整的新版本或旧版本，备份用于主文件损坏时回退。但账本与磁盘目录仍可能逻辑不一致，需要启动后对账。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "两个应用声明同一个 sharedUserId 但签名不同，安装第二个时会发生什么？",
      options: [
        "安装成功，运行时各自用不同的 uid",
        "安装成功，但数据目录被合并到第一个应用下",
        "安装失败，因为 sharedUser 的成员必须使用同一证书",
        "安装成功，权限取交集",
      ],
      answer: 2,
      explanation:
        "sharedUser 的成员必须使用同一证书，否则安装直接失败。即使安装成功，权限取并集、数据互读也意味着安全边界被合并，Android 10 之后已不推荐新应用使用。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "同一个包在用户 0 与工作资料用户 10 下同时安装。关于 uid 与数据目录，哪项正确？",
      options: [
        "uid 相同，数据目录相同，靠 SELinux 区分",
        "appId 与 uid 都不同，包记录也是两份独立的",
        "uid 不同但共享 /data/data 下的同一目录",
        "appId 相同、uid 不同（userId*100000+appId），数据目录分别在 /data/user/0 与 /data/user/10 下",
      ],
      answer: 3,
      explanation:
        "uid 由 userId 乘 100000 加 appId 得到，所以 appId 相同而 uid 不同。PMS 只保存一份包记录加两份 PackageUserState，installed、hidden、stopped 都按用户区分。",
    },
  ],
  "pms-permissions": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "某权限声明为 protectionLevel=signature|privileged。对普通应用（非系统分区、签名不同）而言，正确判断是什么？",
      options: [
        "只要在 manifest 里 uses-permission 就会在安装时授予",
        "基础级别 signature 已经拒绝，privileged 标志只对系统分区应用有意义，两者都不满足就得不到",
        "privileged 标志会让所有应用自动获得该权限",
        "signatureOrSystem 已弃用，所以该声明等价于 normal",
      ],
      answer: 1,
      explanation:
        "protectionLevel 是基础级别与标志位的位掩码，signature 要求同签名，privileged 还要求应用在系统分区并通过白名单。两个条件都不满足时，声明了 uses-permission 也拿不到。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "shouldShowRequestPermissionRationale 返回 false，最稳妥的推断是什么？",
      code: 'if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {\n    requestPermissions(new String[] {Manifest.permission.CAMERA}, REQ_CAMERA);\n}',
      options: [
        "用户一定勾选了「不再询问」",
        "权限已被授予",
        "可能从未请求过，也可能已被永久拒绝，需要自己记录是否请求过来区分",
        "系统版本低于 Android 6",
      ],
      answer: 2,
      explanation:
        "false 既可能是首次请求，也可能是被永久拒绝，系统无法替你区分。只能靠应用自己记录「是否请求过」，据此决定是继续请求还是引导用户去设置页。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "相机预览黑屏但没有任何 SecurityException，dumpsys package 显示 CAMERA 已授予。下一步最该查什么？",
      code: "adb shell cmd appops get com.example.app CAMERA\nadb shell dumpsys package com.example.app | grep -A 20 'runtime permissions'",
      options: [
        "应用的 targetSdk 是否低于 23",
        "APK 是否使用 v2 签名",
        "设备是否处于 touch mode",
        "cmd appops get 的 CAMERA 模式，服务侧可能在权限之外被 appops 拒绝",
      ],
      answer: 3,
      explanation:
        "appops 按操作建模，权限通过后仍可能被 foreground、ignore 或 deny 拦下，服务侧往往表现为空结果或黑屏而不是抛异常。权限与 appops 都正常时，才去怀疑服务实现或 SELinux。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "Android 13 按媒体类型拆分存储读权限后，老用户升级出现「旧权限还在、新权限没有」。最符合机制的解释是什么？",
      options: [
        "split permission 只在全新安装时迁移，升级路径不会迁移",
        "平台按 targetSdk 与拆分规则把旧授予状态迁移到新权限；targetSdk 很低时可能仍按旧模型判定，导致新权限检查失败",
        "拆分后所有旧权限自动失效，必须重新申请全部权限",
        "权限拆分只影响 appops，不影响 checkSelfPermission",
      ],
      answer: 1,
      explanation:
        "split permission 在升级路径上把旧权限的授予状态迁移到新权限，全新安装不继承旧状态。targetSdk 过低时新旧模型错位，就会出现旧权限有、新权限没有的现象。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "应用把 targetSdk 从 30 提到 34 后，原本可用的后台定位在部分设备上开始失败。排查时最应同时确认哪组信息？",
      options: [
        "APK 签名方案与 zipalign",
        "是否启用 Direct Boot 与 DE 目录大小",
        "设备版本、targetSdk、权限声明与 appops 模式",
        "是否有 v4 增量签名",
      ],
      answer: 2,
      explanation:
        "权限判定同时受设备版本、targetSdk、清单声明与 appops 模式影响，四者缺一不可。只看其中一项，会把平台行为变化误判成代码回归。",
    },
  ],
  "app-data-multiuser": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "installd 执行 createAppData 失败时，PMS 与应用侧分别能看到什么？",
      options: [
        "应用直接收到 IOException 与完整内核栈，PMS 无感知",
        "PMS 只拿到错误码，具体原因要看 installd 日志与 dmesg 的 avc denied",
        "installd 会把失败重试三次，应用不会感知",
        "失败会被静默忽略，直到应用首次写文件才暴露",
      ],
      answer: 1,
      explanation:
        "system_server 只通过 IInstalld 拿到错误码，具体原因分散在 installd 日志、vold 与内核日志里。常见根因是磁盘满、配额超限、目录属主不对、SELinux 拒绝或 CE 未解锁。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "关于 FBE 下 DE 与 CE 的密钥与目录，哪项正确？",
      code: "adb shell du -sh /data/user/0/com.example.app 2>/dev/null\nadb shell du -sh /data/user_de/0/com.example.app 2>/dev/null",
      options: [
        "DE 密钥由锁屏 PIN 直接派生，解锁后才可用",
        "DE 与 CE 是两个独立分区，容量固定",
        "修改锁屏密码必须重新加密整个 /data",
        "CE 密钥由锁屏凭证派生，解锁后才装入 keyring；DE 在开机后即可用，目录分别是 /data/user_de 与 /data/user",
      ],
      answer: 3,
      explanation:
        "CE 密钥由锁屏凭证解开并装入内核 keyring，DE 在设备启动后即可用。两者是同一文件系统上按密钥区分的目录视图，不是两个分区，改密码只需重新封装而不必重加密整盘。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "工作资料（userId 10）里启动的 Service 读取 context.dataDir，实际落在哪个目录，为什么？",
      options: [
        "/data/user/0/包名，因为 dataDir 是全局路径",
        "/data/user_de/10/包名，因为 Service 默认在 DE 下运行",
        "/data/user/10/包名，进程 uid 为 10*100000+appId，PMS 按用户给出对应目录",
        "/data/data/包名，系统用 bind mount 区分",
      ],
      answer: 2,
      explanation:
        "进程 uid 决定它能访问哪份数据，工作资料里的 uid 是 10 乘 100000 加 appId。PMS 按用户返回对应的 dataDir，所以同一应用在两个用户下是不同 uid、不同目录。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "adb uninstall -k 之后重装同签名应用，数据回来了。这段数据经历的是什么？",
      options: [
        "PMS 删除了包记录与 APK，但保留 /data/user 下的包目录，重装时 installd 发现目录属主匹配就复用",
        "PMS 保留了包记录，所以重装只是覆盖 APK",
        "数据被自动备份到云端，重装时恢复",
        "clear data 也会保留同样的目录内容",
      ],
      answer: 0,
      explanation:
        "keep data 卸载只删包记录与 APK，目录仍在；重装时 installd 校验属主匹配后复用而不是重建。clear data 相反，保留包但清空目录内容并重置运行时权限。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "关于 Auto Backup 与恢复，哪项正确？",
      options: [
        "配额默认 100 MB，且一定会恢复运行时权限",
        "恢复后 appops 与权限原样保留，不需要重新检查",
        "只要 allowBackup=true，跨签名恢复也会成功",
        "配额通常 25 MB，cache 与 no_backup 目录默认排除，恢复要通过签名与版本检查",
      ],
      answer: 3,
      explanation:
        "Auto Backup 的配额通常 25 MB，cache 与 no_backup 默认排除，恢复还要过签名与版本检查。恢复后的权限与 appops 不一定原样回来，业务要在首次启动时重新检查。",
    },
  ],
  "choreographer-render": [
    {
      chapter: 0,
      keyPoint: 1,
      q: "Choreographer 在一个 doFrame 里按固定顺序执行回调。下列顺序正确的是？",
      options: [
        "INPUT → ANIMATION → INSETS_ANIMATION → TRAVERSAL → COMMIT",
        "TRAVERSAL → INPUT → ANIMATION → COMMIT",
        "ANIMATION → INPUT → COMMIT → TRAVERSAL",
        "INPUT → TRAVERSAL → ANIMATION → COMMIT",
      ],
      answer: 0,
      explanation:
        "输入可能改变动画状态，动画改变属性，布局必须在绘制提交前定稿。顺序打乱会让同一帧读到过期状态，表现为「点了之后过一会才动」。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "主线程火焰图显示 doFrame 只有 3 ms，但动画仍周期性掉帧。最应该补充观察什么？",
      options: [
        "应用签名与 targetSdk",
        "packages.xml 中的 uid 分配",
        "RenderThread 的 DrawFrame、纹理上传与 shader 编译，以及 GPU 完成时间",
        "SELinux 是否 enforcing",
      ],
      answer: 2,
      explanation:
        "录制 DisplayList 只是主线程的工作，GPU 提交、纹理上传与 shader 编译发生在 RenderThread。主线程与渲染线程的耗时必须分开看，否则会漏掉渲染侧的瓶颈。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "某滑动页面平均帧率满 60，但触摸到画面变化明显滞后。最可能的机制解释是什么？",
      code: "adb shell dumpsys gfxinfo com.example.app framestats | sed -n '/---PROFILEDATA---/,/---PROFILEDATA---/p' | head -40",
      options: [
        "应用没有开启硬件加速",
        "三缓冲让生产端不必等上一帧显示完，队列里积压的 buffer 增加了端到端延迟",
        "Choreographer 回调顺序错误",
        "SurfaceFlinger 回退到 GPU 合成",
      ],
      answer: 1,
      explanation:
        "三缓冲吸收抖动的同时让队列里多积压一帧，帧率可能仍是满的，但触摸到显示的链路变长。判断是否该加缓冲要看 dequeue 等待比例，而不是平均帧率。",
    },
    {
      chapter: 1,
      keyPoint: 0,
      q: "所有图层在同一时间段一起卡顿，应用侧 doFrame 与 DrawFrame 都正常。最可能的责任段是？",
      options: [
        "应用主线程的布局",
        "RenderThread 的 shader 编译",
        "应用的 binder 调用",
        "SurfaceFlinger 合成或显示 HAL，需要看 SF deadline missed 与 present fence",
      ],
      answer: 3,
      explanation:
        "多图层同时错过截止时间指向合成或显示侧，而不是某一个应用的绘制。应查 SurfaceFlinger 的 CPU/GPU deadline missed、回退 GPU 合成的比例与 present fence 延迟。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "FrameTimeline 报出 SurfaceFlingerGpuDeadlineMissed，正确的解读是什么？",
      options: [
        "应用没在 vsync 前提交，问题在 UI 线程",
        "合成器回退到 GPU 合成且没在截止时间前完成，通常与图层数、特效或格式不支持直通有关",
        "显示面板或驱动没按时呈现",
        "应用的主线程被 binder 阻塞",
      ],
      answer: 1,
      explanation:
        "该类型表示 GPU 合成路径超时，常见于 client composition 回退后图层过多或特效过重。应用未提交是 AppDeadlineMissed，面板或驱动迟到则是 DisplayHAL。",
    },
  ],
  "surfaceflinger-buffer": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "应用同时修改窗口位置、大小与 buffer，若这些变更不在同一个 Transaction 里提交，最直接的后果是什么？",
      options: [
        "合成器会拒绝该帧",
        "buffer 会被永久泄漏",
        "同一帧里可能出现新位置配旧内容的撕裂或中间态",
        "应用进程会被 SurfaceFlinger 杀死",
      ],
      answer: 2,
      explanation:
        "事务化的意义是让位置、大小、buffer 与圆角在同一帧原子生效。分开提交会让合成器 latch 到中间状态，动画期间应尽量合并事务。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于 BufferQueue 的槽位状态与 fence，哪项正确？",
      code: "adb shell dumpsys SurfaceFlinger --list | head -30",
      options: [
        "queueBuffer 时携带的 acquire fence 表示 GPU 写完这块 buffer 时 fence 才会 signal",
        "dequeueBuffer 返回时 buffer 已经可以被 HWC 直接扫描",
        "release fence 由生产者 signal，表示可以重新 dequeue",
        "队列满时 dequeueBuffer 立即返回错误而不是等待",
      ],
      answer: 0,
      explanation:
        "生产者 queue 时附带 acquire fence，消费者必须等 fence signal 才能安全读取。release fence 由消费者在合成或显示完成后归还时 signal，槽位才回到 FREE。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "增加一个带圆角和半透明的悬浮窗后，原本流畅的列表开始掉帧。最符合机制的归因是什么？",
      code: "adb shell dumpsys SurfaceFlinger | grep -E 'Composition|HWC|Client' | head -20",
      options: [
        "悬浮窗让应用主线程的 measure 变慢",
        "gralloc 分配失败导致 buffer 变少",
        "vsync 周期从 16.6 ms 变成 8.3 ms",
        "HWC 无法直通该图层的格式或混合模式，相关图层回退 client composition，RenderEngine 增加带宽与 GPU 开销",
      ],
      answer: 3,
      explanation:
        "圆角与半透明混合可能超出 HWC 直通能力，图层被标记为 client composition 后由 GPU 画进中间 buffer。带宽与功耗上升，图层多时很容易错过 vsync。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "DispSync 生成 VSYNC-app 与 VSYNC-sf 两路相位错开的事件，这样设计的原因是什么？",
      options: [
        "让应用先完成绘制，合成再接手，避免两者争抢同一段时间",
        "让应用与合成使用同一个时间点，减少时钟偏差",
        "把 120 Hz 降为 60 Hz 以省电",
        "让 SurfaceFlinger 直接控制应用的主线程",
      ],
      answer: 0,
      explanation:
        "相位差让应用在自己的截止时间前画完，合成在 VSYNC-sf 接手。两路完全重合时，应用与合成会争抢同一段时间，掉帧会明显增加。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "应用压缩了单帧 GPU 耗时，但 present fence 的时刻没有变化，此时再把 buffer 数量从 2 增到 3，最可能的结果是什么？",
      options: [
        "present fence 提前，触摸到画面更跟手",
        "只增加队列积压与端到端延迟，帧率不会因此变好",
        "HWC 会因此强制回退到 GPU 合成",
        "dequeue 等待比例下降，说明瓶颈在生产端",
      ],
      answer: 1,
      explanation:
        "present fence 不变说明瓶颈在合成或显示，加缓冲只是把抖动藏进队列并拉长延迟。判断该不该加缓冲要看 dequeue 等待比例，而不是平均帧率。",
    },
  ],
  "input-system": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "getevent 能看到触摸事件，但应用完全收不到。按输入流水线，最可能出问题的阶段是？",
      code: "adb shell getevent -lt /dev/input/event2",
      options: [
        "InputReader 的采样与校准",
        "内核 evdev 驱动",
        "命中与派发：input window 列表、焦点窗口或 InputChannel",
        "应用的 onTouchEvent 返回值",
      ],
      answer: 2,
      explanation:
        "getevent 有事件说明驱动与 InputReader 采集正常，问题落在窗口命中、焦点分配或 InputChannel 这一侧。此时应先看 dumpsys input 的 FocusedWindow 与 PendingEvent。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "一个全屏但透明的 overlay 窗口设置 touch modal 后，下层窗口的按钮点击失效。正确的解释是什么？",
      options: [
        "overlay 会拦截所有按键事件，但不影响触摸",
        "touch modal 窗口会吞掉区域外的触摸，命中按 Z 序从上到下，第一个可触摸窗口获胜",
        "透明窗口不参与命中，问题一定在下层窗口的 clickable",
        "输入系统只把触摸发给焦点窗口",
      ],
      answer: 1,
      explanation:
        "命中按 Z 序从上到下取第一个包含触点且可触摸的窗口，touch modal 会连区域外的触摸一起吞掉。透明 overlay 仍然参与命中，这常被误判成下层控件失效。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "TV 应用用遥控器时第一个按钮有焦点，用户触摸屏幕后焦点框消失、遥控器也点不动。这是什么现象？",
      options: [
        "输入设备被禁用",
        "WindowManager 把窗口标记为 not focusable",
        "touch mode：触摸不可获焦点的区域后系统清空焦点，直到方向键等非触摸输入才退出",
        "InputDispatcher 丢弃了按键事件",
      ],
      answer: 2,
      explanation:
        "触摸不可获焦点的区域会让系统进入 touch mode 并清空焦点，方向键等非触摸输入才退出。TV、车机与多输入设备适配必须把这条状态机考虑进去。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "输入 ANR 的判定依据是什么？",
      code: "adb shell dumpsys input | grep -E -A 8 'PendingEvent|FocusedWindow'\nadb shell ls /data/anr/",
      options: [
        "应用主线程执行超过 5 秒的 CPU 计算",
        "应用发生未捕获异常",
        "WindowManager 检测到窗口不可见",
        "InputDispatcher 发出事件后约 5 秒内没收到应用的 finish 回执",
      ],
      answer: 3,
      explanation:
        "dispatcher 等的是应用回 finish 回执，而不是主线程是否在算。主线程阻塞只是可能原因之一，窗口切换或 binder 对端卡住同样会让回执迟到。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "普通三方应用尝试通过反射调用 InputManager.injectInputEvent 注入点击，最可能的结果是什么？",
      options: [
        "注入成功，但事件 source 被标记为虚拟",
        "因缺少 INJECT_EVENTS（签名级权限）而被拒绝，隐藏 API 与 SELinux 也会拦住",
        "只要开启无障碍服务就一定能注入",
        "注入成功，但不会触发 ANR 计时",
      ],
      answer: 1,
      explanation:
        "INJECT_EVENTS 是签名级权限，普通应用拿不到，反射隐藏 API 还会被元反射与 SELinux 拦截。注入只是换了一个生产者，仍要经过命中、权限与超时。",
    },
  ],
  "frame-jank": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "在 120 Hz 且开启可变刷新率的设备上，用固定 16.6 ms 作为掉帧阈值会怎样？",
      options: [
        "阈值过松，会漏掉 8.3 ms 预算下的长帧",
        "阈值过严，会把正常帧误判为卡顿",
        "没有影响，vsync 周期始终是 16.6 ms",
        "只影响 GPU 合成，不影响应用帧",
      ],
      answer: 0,
      explanation:
        "120 Hz 的帧预算约 8.3 ms，用 16.6 ms 作阈值会漏掉已经错过截止时间的长帧。VRR 下预算本身还会随刷新率与内容变化，固定阈值必然失真。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Choreographer 的 doFrame 里，CALLBACK_INPUT 中的耗时逻辑几乎占满整个帧预算，最直接的后果是什么？",
      options: [
        "动画、布局与提交被顺延到下一帧，表现为点击后过一会才动",
        "输入事件会被 InputDispatcher 丢弃",
        "RenderThread 会接管输入处理",
        "SurfaceFlinger 会提前合成这一帧",
      ],
      answer: 0,
      explanation:
        "所有回调在同一个 doFrame 里串行执行，前一段超时会挤占后一段。输入里的重活会推迟动画与 traversal，用户感知为「点了之后过一会才动」。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "首次进入页面时卡顿，trace 显示主线程 measure/layout 很短，但 DrawFrame 很长。最可能的原因是什么？",
      code: 'window.addOnFrameMetricsAvailableListener((w, m, dropCount) -> {\n    long total = m.getMetric(FrameMetrics.TOTAL_DURATION);\n    long draw = m.getMetric(FrameMetrics.DRAW_DURATION);\n    if (total > 24000000L) Log.w("Frame", "total=" + total + " draw=" + draw);\n}, new Handler(Looper.getMainLooper()));',
      options: [
        "View 树层级过深",
        "shader 编译与大纹理上传集中在首帧，开销落在 RenderThread 与 GPU 侧",
        "binder 调用阻塞主线程",
        "SurfaceFlinger 图层过多",
      ],
      answer: 1,
      explanation:
        "首帧常把 shader 编译与大纹理上传挤在一起，这些开销落在 RenderThread 与 GPU 侧，不会出现在主线程火焰图里。把初始化提前或用占位内容错峰更有效。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "关于 FrameTimeline 的 jank 分类，哪项正确？",
      options: [
        "AppDeadlineMissed 表示 SurfaceFlinger 合成超时",
        "SurfaceFlingerCpuDeadlineMissed 与 SurfaceFlingerGpuDeadlineMissed 都归因于应用主线程",
        "jank 类型在 Android 11 之前就已完整提供",
        "DisplayHAL 表示显示侧没按时呈现，应用侧优化无效",
      ],
      answer: 3,
      explanation:
        "FrameTimeline 把一份截止时间分给应用、合成与显示三段，DisplayHAL 属于显示侧，应用侧再优化也无效。该能力在 Android 11 之后才逐步成为标准时间轴，旧版本只能靠 gfxinfo 手工对齐。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "线上帧率监控只上报平均 FPS，最致命的问题是什么？",
      options: [
        "采样成本太高",
        "偶发长帧被平均值抹平，而用户对长帧的感知是非线性的",
        "平均 FPS 无法跨设备比较",
        "平均 FPS 只能反映 GPU 性能",
      ],
      answer: 1,
      explanation:
        "一秒钟两次 100 ms 卡顿平均下来仍可能接近 60 帧，但体验已经很差。应改报长帧比例与 P95/P99，并带上场景、机型与刷新率，数据才有归因价值。",
    },
  ],
  "art-gc-native-crash": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于 ART 的类加载、编译与崩溃诊断，哪项正确？",
      options: [
        "三者互不影响，可以分别优化",
        "GC 只在应用主动调用 System.gc 时发生",
        "类加载触发验证与编译，编译产物影响启动与内存，GC 在 safepoint 暂停线程，崩溃符号化依赖未剥离的 so 与 build-id",
        "tombstone 由 ART 虚拟机直接写入 /data/anr",
      ],
      answer: 2,
      explanation:
        "ART 同时负责 dex 执行、堆管理与崩溃现场，三者通过 safepoint、profile 与符号文件相互牵连。把运行时、内存与崩溃三条线分开看再合起来，才不会被日志牵着走。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "插件化框架要让宿主的类替换插件里的同名类，通常会怎么做？",
      options: [
        "把插件 dex 放在 PathClassLoader 的 dex 列表末尾，靠双亲委派自动生效",
        "自定义 ClassLoader 覆盖 findClass 或调整查找顺序，让宿主类先于插件被找到",
        "修改 BootClassLoader 的父加载器",
        "把两个类放在不同进程即可共享类型",
      ],
      answer: 1,
      explanation:
        "双亲委派先查已加载与父加载器，子加载器的同名片不会生效。插件框架通过覆盖 findClass 或调整 dex 顺序改变查找顺序，代价是隔离边界更难推理。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "关于 dex2oat 的 compiler filter，哪项正确？",
      code: "adb shell cmd package compile -m speed-profile -f com.example.app\nadb shell dumpsys package dexopt | grep -A 5 com.example.app",
      options: [
        "speed 只编译启动路径，speed-profile 全量编译",
        "quicken 会生成完整 oat 并跳过 JIT",
        "filter 只影响安装时长，不影响首启",
        "verify 只做校验不编译，speed-profile 按 profile 编译热点，speed 全量编译",
      ],
      answer: 3,
      explanation:
        "filter 直接决定安装时长、包体与首启表现，verify 只校验、speed-profile 只编译 profile 热点、speed 全量编译。未覆盖路径由 JIT 与解释器兜底，debug 包默认关闭部分优化。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "ART 默认的并发复制 GC，哪项描述正确？",
      options: [
        "堆按 region 划分，存活对象被复制到新 region，引用靠 read barrier 修正，大部分工作与 mutator 并发",
        "GC 全程 STW，暂停时间与堆大小成正比",
        "新生代用标记清除，老年代用复制",
        "GC 暂停时间就是用户感知的卡顿时间",
      ],
      answer: 0,
      explanation:
        "并发复制把堆分成 region，存活对象复制到新 region 并通过 read barrier 修正引用。暂停常在毫秒级，是否致卡要看它是否正好落在 vsync 截止前。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "tombstone 里 backtrace 只有一串地址，abort message 为 local reference table overflow。正确的处理顺序是什么？",
      code: "llvm-readelf -n libexample.so | grep -A 1 'Build ID'\nllvm-symbolizer --obj=libexample.so --functions=linkage 0x1a2b4",
      options: [
        "先怀疑 unwind 坏了，改用 frame pointer 重新编译",
        "abort message 已指明 JNI 局部引用溢出，先检查循环里是否漏了 DeleteLocalRef，再用未剥离 so 与匹配 build-id 符号化",
        "直接给设备刷 userdebug 包重试",
        "把 CheckJNI 关掉以规避崩溃",
      ],
      answer: 1,
      explanation:
        "SIGABRT 的 abort message 往往比 backtrace 更有信息量，局部引用表默认 512 个，循环里创建 jstring 不释放就会溢出。符号化再对 build-id 与 ABI，最后才怀疑 unwind。",
    },
  ],
  "art-classloading-jit": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于 dex、vdex 与 oat 的关系，哪项正确？",
      code: "adb shell ls -l /data/app/~~*/com.example.app-*/oat/arm64/",
      options: [
        "vdex 保存编译后的 quick code，oat 保存 dex 副本",
        "vdex 保存 dex 副本与校验信息，oat 是含 quick code 的 ELF 容器；三者版本必须匹配，OTA 后旧 oat 失效",
        "oat 是 ZIP 容器，与 APK 一起签名",
        "只要 oat 文件存在，运行时一定走编译代码",
      ],
      answer: 1,
      explanation:
        "vdex 让后续启动不必重新验证 dex，oat 是带 quick code 的 ELF 容器。OTA、应用更新或 profile 变化都会让旧产物因校验和不匹配而失效，系统在后台重编。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "应用里出现 ClassCastException：两个对象来自同一个类名却无法强转。最快的确认方法是什么？",
      options: [
        "打印两个对象的 ClassLoader 与 CodeSource，确认类是否被加载了两份",
        "检查 APK 是否 zipalign",
        "检查 SELinux 是否 enforcing",
        "清应用数据后重试",
      ],
      answer: 0,
      explanation:
        "同名类被两个 ClassLoader 各加载一份时，类型在运行时看来并不相同，instanceof 与强转都会失败。打印 ClassLoader 与来源即可确认是哪条隔离边界造成的。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "关于 dex2oat 的 compiler filter 与运行时 JIT 的协作，哪项正确？",
      code: "adb shell cmd package compile -m speed-profile -f com.example.app\nadb shell dumpsys package dexopt | grep -A 5 com.example.app",
      options: [
        "speed-profile 按 profile 编译热点，未覆盖路径由 JIT 与解释器兜底",
        "speed 只编译启动路径，其余全部交给 JIT",
        "verify 会生成完整 oat，因此首启最快",
        "JIT 的编译结果不会写回 profile，后台 dex2oat 无法利用",
      ],
      answer: 0,
      explanation:
        "filter 从 verify 到 speed 逐级加深，speed-profile 用 profile 热点决定编译范围，未覆盖路径落回 JIT 与解释器。JIT 会把 profile 写回磁盘，供后台 dex2oat 继续做 speed-profile 编译。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "判断 GC 是否是掉帧元凶，最可靠的证据是什么？",
      options: [
        "GC 次数是否超过每分钟 10 次",
        "Java 堆占用是否超过 50%",
        "是否使用了 Concurrent Copying",
        "GC 暂停时间与帧时间线是否重合，以及分配速率是否过高",
      ],
      answer: 3,
      explanation:
        "暂停只有正好落在 vsync 截止前才会掉帧，因此要把暂停时刻与帧时间线对齐。还要区分单次暂停与并发阶段的 CPU 抢占，后者不在暂停时间里却会拉长实际执行。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "关于 JVMTI 与 tombstone 的分工，哪项正确？",
      options: [
        "JVMTI 可在线上正式包长期常驻，替代 tombstone",
        "tombstone 能直接给出 Java 行号，不需要 mapping",
        "JVMTI 只对 debuggable 或可调试进程开放，观察 Java 世界；tombstone 记录 native 现场，跨 JNI 边界要两边一起看",
        "JVMTI 能还原 native 栈的 build-id",
      ],
      answer: 2,
      explanation:
        "JVMTI 适合定位「谁加载了这个类」「哪个方法在反复编译」，但线上包默认不能用。tombstone 记录寄存器、backtrace、maps 与 abort message，跨 JNI 边界的问题两边都要看。",
    },
  ],
  "hal-treble-selinux": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Treble 之后 vendor 进程直接链接 system 私有库，OTA 后出现符号找不到。最符合机制的解释是什么？",
      options: [
        "vendor 分区不能包含任何 .so",
        "VNDK 与 LLNDK 只固定了允许厂商依赖的库集合，私有库不在稳定接口内，跨版本升级会失效",
        "system 分区升级会删除所有 vendor 库",
        "只要签名一致就能跨版本链接",
      ],
      answer: 1,
      explanation:
        "VNDK 与 LLNDK 的作用是把厂商可依赖的 framework 库固定下来，私有库不在稳定接口内。跨版本复用 vendor.img 时最容易在这里失败，表现为「库在但符号找不到」。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "设备能正常开机，但 lshal 里看不到新版本要求的相机 HAL 实例。最符合 VINTF 机制的解释是什么？",
      code: "adb shell lshal | grep -i camera\nadb shell checkvintf 2>/dev/null || true",
      options: [
        "compatibility matrix 只约束 kernel，不约束 HAL",
        "manifest 由应用在运行时注册，开机时一定为空",
        "只要 system 与 vendor 签名一致，HAL 就会自动出现",
        "该 HAL 在 compatibility matrix 里是 optional，缺失不阻止开机，只是相关功能静默降级",
      ],
      answer: 3,
      explanation:
        "matrix 里 optional 的 HAL 缺失不会阻止开机，但相关功能会静默降级；required 缺失才会让 OTA 或开机失败。读 matrix 时必须区分 required 与 optional。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "关于 HIDL 与 AIDL HAL 的差异，哪项正确？",
      options: [
        "HIDL 用 hwbinder 与 hwservicemanager，AIDL HAL 复用 binder 与 servicemanager，并用 @VintfStability 标记稳定接口",
        "AIDL HAL 使用 hwbinder，因此 lshal 看不到",
        "HIDL 的 passthrough 模式一定会创建独立进程",
        "AIDL HAL 不需要版本管理，可以随意删改方法",
      ],
      answer: 0,
      explanation:
        "HIDL 使用独立的 hwbinder 与 hwservicemanager，AIDL HAL 回到 binder 生态并用 frozen API 管理版本。passthrough 把实现编进调用方进程，只有 binderized 才有独立进程。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "新增的 HAL 服务报 avc denied，日志显示源域访问目标类型被拒。正确的修复顺序是什么？",
      code: "adb shell getenforce\nadb shell dmesg | grep 'avc: denied' | tail -20\nadb shell ls -Z /dev/example_dev",
      options: [
        "直接用 audit2allow 生成规则并合入，越快越好",
        "先用 ls -Z 与 restorecon 确认设备节点、可执行文件与服务名的标签是否正确，再决定修标签还是补最小 allow",
        "把设备切成 permissive 上线",
        "给 vendor 域加 system 文件的读权限",
      ],
      answer: 1,
      explanation:
        "大量 avc denied 的根因是标签错误：节点被 ueventd 打成默认类型、可执行文件缺 vendor_file_type、服务名与 service_contexts 不匹配。直接跑 audit2allow 容易放宽过多权限。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "关于应用沙箱的三层边界，哪项正确？",
      options: [
        "uid 隔离数据，SELinux 域限制可访问的文件与 binder 服务，seccomp 过滤系统调用；system_server 同样受域约束",
        "只要有 signature 权限，应用就能直接访问 HAL 的 binder 节点",
        "SELinux 只约束应用，不约束 system_server",
        "privapp 白名单只影响运行时权限弹窗",
      ],
      answer: 0,
      explanation:
        "uid、SELinux 域与 seccomp 叠加才是完整沙箱，单独依赖任何一层都不足以限制已被攻破的进程。system_server 也受自己的域约束，访问 vendor 服务要过 service_manager find。",
    },
  ],
  "framework-security": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "应用已获得 CAMERA 运行时权限，但调用仍失败且没有 SecurityException。按安全边界的分层，最该先查什么？",
      options: [
        "APK 是否 v2 签名",
        "包名是否与证书一致",
        "appops 的 CAMERA 模式与 SELinux 域是否放行",
        "设备是否处于 touch mode",
      ],
      answer: 2,
      explanation:
        "appops 拒绝常常表现为空结果或服务侧静默失败，不会抛 SecurityException。权限授予只覆盖其中一层，SELinux 域与 service_manager 规则也要一并确认。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "系统服务在 readDeviceState 前调用 Binder.clearCallingIdentity，完成后 restore。这样做的目的是什么？",
      code: 'int uid = Binder.getCallingUid();\nif (mContext.checkCallingPermission(Manifest.permission.READ_PRIVILEGED_PHONE_STATE)\n        != PackageManager.PERMISSION_GRANTED) {\n    throw new SecurityException("caller " + uid);\n}\nlong token = Binder.clearCallingIdentity();\ntry {\n    return readDeviceState();\n} finally {\n    Binder.restoreCallingIdentity(token);\n}',
      options: [
        "提升调用方权限，使其绕过权限检查",
        "让特权操作以服务自身身份执行，避免后续权限判断沿用调用方 uid；调用方校验必须在 clear 之前完成",
        "把调用方 uid 写入 Parcel 供审计",
        "防止 binder 线程池耗尽",
      ],
      answer: 1,
      explanation:
        "clearCallingIdentity 把后续特权访问切到服务自身身份，restore 再恢复。对调用方的 uid 与权限校验必须在 clear 之前完成，否则等于用自己的身份放行了调用方。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "自定义 Parcelable 的 CREATOR 里直接 readInt 当长度再 new byte[len]，主要风险是什么？",
      options: [
        "Binder 会自动纠正长度，没有风险",
        "只会导致 TransactionTooLargeException",
        "Parcel 自带类型信息，读取方无需校验",
        "恶意 Parcel 可写入负数或超大长度，导致越界或内存耗尽；应限制上限并校验剩余可读字节",
      ],
      answer: 3,
      explanation:
        "Parcel 不自描述，长度与类型都要读取方自己校验，恶意值可能是负数或超大值。安全做法是限制上限、校验剩余字节，并在完整解析通过后再执行副作用。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "targetSdk 31 之后，PendingIntent 使用哪组配置最安全？",
      options: [
        "FLAG_MUTABLE 加空 Intent，由接收方填充",
        "FLAG_IMMUTABLE 并显式指定 component",
        "FLAG_UPDATE_CURRENT 加隐式 action",
        "不设置 flag，系统默认不可变",
      ],
      answer: 1,
      explanation:
        "可变 PendingIntent 加空 Intent 会让接收方填入自己的 component，从而借用创建者身份执行操作。应优先 FLAG_IMMUTABLE 并显式指定 component，避免权限被转交。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "WebView 加载第三方页面并暴露 addJavascriptInterface 对象，最核心的风险是什么？",
      options: [
        "页面里的任意 JS 都能调用该对象的方法，等于把原生能力开放给不可信脚本",
        "WebView 会阻止所有 JS 执行",
        "只有 https 页面能调用桥对象",
        "桥对象只在主线程可用，因此安全",
      ],
      answer: 0,
      explanation:
        "addJavascriptInterface 暴露的方法对页面里的任意 JS 可见，页面来源不可信时等于开放原生能力。应最小化接口、校验 origin 与参数，并收紧文件与 scheme 访问。",
    },
  ],
};
