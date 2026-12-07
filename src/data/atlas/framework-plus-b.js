// Native Atlas · Android Framework 扩充主题（B 部分）
// 与 framework.js 共用同一套 schema：sections 只用 p / h / code / callout / table / list。
// 每个主题 12 个内容块、4 个 h 章节，检查项按章节下标挂载，保证每章至少一项。

export const FRAMEWORK_PLUS_B_TOPICS = [
  {
    id: "pms-scan-order",
    domainId: "framework",
    module: "PMS 与安装",
    title: "扫描顺序即优先级：分区、overlay 与 APEX 的仲裁",
    subtitle: "同一个包名出现在三个分区时，谁生效不是随机，而是扫描队列与标志位算出来的。",
    minutes: 46,
    difficulty: 3,
    tags: ["PackageManagerService", "扫描顺序", "updated system app", "overlay", "APEX"],
    keyPoints: [
      "扫描队列按 system、vendor、product、system_ext、odm、oem、data 排列，data 最后，升级包才能覆盖系统包。",
      "包名归属由签名与版本共同决定：同签名高版本覆盖，不同签名冲突；版本比较用 longVersionCode，major 参与高位。",
      "overlay 不新增包名，按 targetPackage 与 priority 叠加资源，同优先级时启用与扫描顺序决定谁生效。",
      "APEX 在 PMS 扫描之前挂载，提供共享库与 JNI；扫描看到的 /apex 内容取决于挂载与激活是否完成。",
      "顺序错误的症状是版本回退或资源被旧包覆盖，取证靠 dumpsys package 的 codePath、pm path 与扫描日志。",
    ],
    sections: [
      {
        type: "p",
        text: "PMS 的开机扫描经常被理解成「遍历目录、读 manifest」，但真正决定结果的是队列：先扫哪个分区、同一包名谁先占位、后到的包凭什么覆盖先到的。Android 用一套固定的分区顺序加标志位回答这些问题，所以同一组 APK 在不同队列下会得到不同结果。反过来，当设备出现应用版本回退、资源被旧主题覆盖、系统包被 data 包顶掉时，根因往往不是 APK 坏了，而是扫描顺序或标志位与预期不符。扫描还是并行的：解析可以多线程，提交必须串行，否则包名与 uid 的归属会变成竞态。这条链上任何一步的日志都留在系统侧，应用层拿不到错误码，只能从包记录与运行表现反推。下面按队列、包名仲裁、overlay 与 APEX、取证四段展开，每一段都给出可观察的字段与命令。理解这套顺序，才能把升级没生效从猜测变成对照。扫描发生在任何应用启动之前，它的耗时直接计入开机时间，所以顺序与并行策略同时也是启动优化的一部分。Android 10 之后 APEX 与 overlayable 又给覆盖关系加了两层，顺序问题变得更隐蔽。",
      },
      {
        type: "h",
        text: "队列与标志位：谁先被扫描",
      },
      {
        type: "p",
        text: "队列的骨架是 system、vendor、product、system_ext、odm、oem，最后才是 data/app。前六个来自只读分区，代表出厂内容；data 放用户安装与升级包。顺序的语义是先占位、后覆盖：system 的包先拿到包名与默认 uid，data 里的同签名高版本再作为 updated system app 覆盖它，但 codePath 仍指向 data，卸载更新后回落到 system 版本。每个分区带一组 SCAN_AS_ 标志，SCAN_AS_SYSTEM 决定它是否算系统应用，SCAN_AS_PRIVILEGED 决定能否申请 privileged 权限，SCAN_AS_VENDOR 影响共享库与 VINTF 的可见性。标志位不是注释，它直接进入 PackageSetting 与 uid 分配，也决定 privapp 白名单是否对它生效。解析阶段可以并行，因为读 manifest、签名与资源是只读工作；提交阶段必须在同一把锁下按确定顺序进行，否则同一个包名在两个分区出现时，谁赢取决于线程调度。并行度也不是越高越好，IO 饱和后加线程只会让开机更慢。标志位还会影响该包能否被其他包通过 uses-library 引用，以及它在 dumpsys 里被归为系统还是用户安装。分区的挂载顺序由 fstab 与 init 决定，分区没挂上时扫描会直接跳过整段内容。",
      },
      {
        type: "h",
        text: "包名仲裁：签名、版本与 updated system app",
      },
      {
        type: "p",
        text: "同一个包名在两个分区出现时，PMS 先比签名再比版本。签名集合一致才允许覆盖，版本更高才允许替换；比较用 longVersionCode，versionCodeMajor 参与高位，所以 versionCode 相同但 major 更大也算升级。签名不一致时不是旧的赢，而是冲突：扫描阶段记录冲突并跳过其中一个，安装阶段直接失败，日志里会留下跳过原因。降级默认被拒绝，只有 debuggable 包配合 adb install -d 才能绕过，这个开关不该出现在生产流程里。updated system app 还有一个容易忽略的副作用：它仍被视为系统应用，能保留系统权限与 privileged 白名单，但代码来自 data，所以卸载更新会回到出厂版本。判断一个包到底跑的哪份代码，看 dumpsys package 的 codePath 与 versionCode，不要看设置里显示的版本号，那可能来自 Launcher 缓存或商店的展示逻辑。",
      },
      {
        type: "code",
        title: "确认实际加载的包、路径与 overlay 状态",
        language: "bash",
        code: "# 包记录、代码路径与版本\nadb shell dumpsys package com.demo.app | grep -E 'codePath|versionCode|flags'\n\n# 同一个包在系统里注册了几个 path\nadb shell pm path com.demo.app\n\n# 分区里的 APK 与启用中的 overlay\nadb shell cmd package list packages -f | grep com.demo.app\nadb shell cmd overlay list | grep -i demo\n\n# APEX 是否就绪，PMS 扫描时 /apex 是否已挂载\nadb shell getprop apex.all.ready\nadb shell ls /apex",
      },
      {
        type: "h",
        text: "overlay 与 APEX：后置的两层覆盖",
      },
      {
        type: "p",
        text: "overlay 是第二层覆盖：它不新增包名，而是带 targetPackage 与 priority，把资源叠加到目标包上。扫描时 overlay 作为普通 APK 被解析，但生效要看 enable 状态与优先级；同优先级时，先启用或先扫描的那个赢，所以两个主题包都装了、效果却随机并不神秘。资源映射由 idmap 在启用时生成，目标包的资源表一变，旧的 idmap 就可能失效，需要重新生成，这也是主题在系统升级后突然花屏的原因。新版本用 overlayable 声明目标包里允许被覆盖的资源集合，越界覆盖会被拒绝，这把主题能改什么从约定变成了策略。APEX 则是更早的一层：它在 PMS 扫描之前由 apexd 挂载并激活，向系统提供共享库、JNI 与部分 framework 组件。扫描看到的 /apex 内容取决于挂载是否完成，apex.all.ready 为 false 时，依赖 APEX 共享库的包可能解析失败或运行时报找不到符号。overlay 与 APEX 都不改变包名唯一这条规则，但它们改变了同一个包最终看到什么，所以顺序问题经常表现成资源或符号层面的怪现象。",
      },
      {
        type: "table",
        headers: ["来源", "生效条件", "失败表现"],
        rows: [
          ["system / product / vendor", "只读分区，先占位", "分区未挂载则整段包缺失"],
          ["data/app 升级包", "同签名且 longVersionCode 更高", "签名冲突被跳过，或降级被拒"],
          ["overlay APK", "targetPackage 匹配且已启用", "同优先级下效果不稳定"],
          ["APEX", "apexd 挂载并激活完成", "共享库缺失、解析或链接失败"],
        ],
      },
      {
        type: "h",
        text: "顺序出错的取证",
      },
      {
        type: "p",
        text: "顺序出错的症状很分裂：有时是更新装了但版本没变，有时是系统应用被 data 包顶掉后权限丢了，还有时是主题只生效了一半。取证顺序是固定的：先用 dumpsys package 看 codePath、versionCode 与 flags，确认实际加载的是哪份代码；再用 pm path 看这个包注册了几个 APK；然后 cmd overlay list 确认 overlay 的启用状态与优先级，disabled 的条目先 enable 再观察；最后看 logcat 里 PackageManager 的扫描日志，确认有没有冲突、跳过的记录。如果是 OTA 后出现，优先对比 OTA 前后的包列表与分区内容，而不是清 data。清 data 会把运行时权限、账号与用户数据一起抹掉，把一个可定位的顺序问题变成不可逆的现场破坏。还有一个低成本手段：在 userdebug 包上用 adb install 指定 -d 复现，再观察扫描日志的顺序与跳过原因。Perfetto 抓 sched 与 binder_driver，能看扫描阶段是否被 IO 或锁拖住。trace 里如果扫描线程长时间等锁，优先看 Settings 的提交阶段。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "顺序是语义，不是启动优化",
        text: "把 data 放到最后、把 overlay 延后启用，都不是为了快，而是为了让谁覆盖谁有确定答案。为了缩短开机而打乱分区顺序、或者把 overlay 提前到系统包之前，会让覆盖关系变成实现细节，OTA 与恢复出厂设置时才集中爆发。遇到版本错乱，先对照队列与标志位，再怀疑 APK；顺序问题没有错误码，只有不一致的包记录。",
      },
    ],
    interview: [
      {
        q: "PMS 扫描为什么把 data/app 放在最后？",
        level: "高频",
        a: "先系统后 data，保证同签名高版本能覆盖系统包：system 先占住包名与默认 uid，data 里的升级包作为 updated system app 覆盖代码路径，卸载更新时再回落到 system。若 data 先扫，系统包会反过来覆盖用户更新，升级等于失效。顺序还决定 overlay 与共享库的可见性，以及 privileged 标志的归属。",
      },
      {
        q: "同包名、同签名、版本一高一低，谁生效？签名不同呢？",
        level: "高频",
        a: "同签名时 longVersionCode 更高的生效，data 覆盖 system，versionCodeMajor 参与高位比较。签名不同则是冲突：扫描阶段会跳过其中一个并记录，安装阶段直接失败并报签名不一致。签名冲突不能靠清数据解决，只能卸载旧包或让新包使用原密钥。",
      },
      {
        q: "两个 overlay 的 priority 相同且都启用，结果为什么不稳定？",
        level: "进阶",
        a: "同优先级没有明确的仲裁键，实际生效取决于启用顺序与扫描顺序，重启或重新启用后可能变化。让结果确定的方法是显式设置不同 priority，或只启用一个；overlayable 还能限制目标包里哪些资源可被覆盖。排查时用 cmd overlay list 看启用状态，用 dumpsys package 确认目标包的资源路径，并注意 idmap 是否随目标包更新失效。",
      },
      {
        q: "APEX 为什么必须在 PMS 扫描前完成挂载？",
        level: "进阶",
        a: "APEX 提供共享库、JNI 与部分 framework 组件，PackageParser 解析 uses-library 与 native 依赖时要能看到它们。apexd 先挂载 /apex 并激活，apex.all.ready 为 true 后才算就绪；未就绪时解析可能失败，或者运行时 dlopen 找不到符号。APEX 随 Mainline 独立更新，但版本与 VINTF 仍要与系统侧对齐。",
      },
      {
        q: "OTA 后应用版本回退，你会怎么定位？",
        level: "系统",
        a: "先对比 OTA 前后的 packages.xml、分区里的 APK 版本与 codePath，看是否 system 分区版本高于 data 残留；再查扫描日志有没有重复包或签名冲突；确认 OTA 是否清了 data/app，以及 updated system app 标志是否还在。若只有个别应用回退，优先看该应用是否被预置进新 system 分区，而不是先怀疑用户数据损坏。",
      },
      {
        q: "多分区产品如何保证扫描结果可复现？",
        level: "系统",
        a: "固定分区顺序与 SCAN_AS_ 标志，解析并行但提交串行，overlay 显式设置 priority，APEX 就绪后再开始扫描。把这些约束写进开机自检与快照测试：同一组 APK 在 CI 上跑一遍，比较包名、codePath、versionCode 与 uid 是否一致。顺序一旦变成隐式约定，跨项目复用时就一定会出问题。",
      },
    ],
    quiz: [
      {
        q: "data/app 里的包要覆盖 system 里的同名包，必须满足什么？",
        options: [
          "同签名且 longVersionCode 更高",
          "只要 versionCode 更高即可",
          "只要安装时间更晚即可",
          "必须同为 privileged 应用",
        ],
        answer: 0,
        explanation:
          "覆盖要求签名集合一致且版本更高，版本比较使用 longVersionCode，major 参与高位。安装时间与 privileged 标志都不决定覆盖关系。",
      },
      {
        q: "两个 overlay 的 priority 相同且都启用时，什么决定生效结果？",
        options: [
          "APK 体积更大的一方",
          "启用与扫描顺序，结果可能不稳定",
          "targetSdk 更高的一方",
          "签名更新的一方",
        ],
        answer: 1,
        explanation:
          "同优先级没有确定仲裁键，实际生效取决于启用与扫描顺序。要稳定就显式设置不同 priority，或只保留一个启用。",
      },
      {
        q: "apex.all.ready 为 false 时，最可能的影响是什么？",
        options: [
          "所有应用都无法安装",
          "依赖 APEX 共享库的包解析或链接失败",
          "SELinux 自动切到 permissive",
          "电池统计停止工作",
        ],
        answer: 1,
        explanation:
          "APEX 提供共享库与 JNI，未就绪时依赖它的包可能解析失败或运行时找不到符号。它不影响全局安装开关，也不会改变 SELinux 模式。",
      },
    ],
  },
  {
    id: "apk-signature-v4",
    domainId: "framework",
    module: "PMS 与安装",
    title: "APK 签名 v2/v3/v4：从整包摘要到 fs-verity 的 idsig",
    subtitle: "v2 保护整包，v3 支持密钥轮换，v4 把摘要树搬进单独文件供增量安装校验。",
    minutes: 48,
    difficulty: 3,
    tags: ["APK Signature Scheme", "v2 签名", "v3 密钥轮换", "v4 idsig", "fs-verity"],
    keyPoints: [
      "v1 逐文件摘要，v2 起整包摘要进 Signing Block，任何字节改动都会破坏校验。",
      "v3 的 proof-of-rotation 用 lineage 连接新旧密钥，换密钥后仍可覆盖升级。",
      "v4 把 Merkle 树与签名放到 .apk.idsig，供 fs-verity 与增量安装在读取时校验。",
      "平台按支持的最高方案校验，v1 只为旧版本兼容；签名不一致的升级直接失败。",
      "失败码集中在 NO_CERTIFICATES 与 UPDATE_INCOMPATIBLE，取证靠 apksigner verify 与 dumpsys package 的签名摘要。",
    ],
    sections: [
      {
        type: "p",
        text: "签名不是安装时校验一次的形式，而是整个 Android 更新模型的信任根：系统靠它判断这个包是不是原来那个开发者发的，从而决定能否覆盖安装、能否继承权限、能否加入 sharedUserId。v1 用 JAR 签名的逐文件摘要，v2 起改为整包摘要放进 APK Signing Block，v3 增加密钥轮换，v4 把 Merkle 树搬到旁路文件。四代方案不是替代关系，而是按平台能力取最高的兼容矩阵。理解每一代保护的范围，才能解释为什么改了 zip 注释就装不上、为什么换签名后老用户无法升级、为什么增量安装要求额外的 idsig。签名同时还是权限与数据的身份：sharedUserId、signature 权限、已授予的运行时权限都按这个摘要记账。下面按 v1 与 v2、v3、v4、失败取证四段展开，每一段都给出可复现的命令与判断依据。四代方案共享同一套证书语义：摘要一致、签名可验证、身份可追溯，差异只在保护范围与轮换能力。",
      },
      {
        type: "h",
        text: "v1 的逐文件摘要与 v2 的整包保护",
      },
      {
        type: "p",
        text: "v1 是 JAR 签名：MANIFEST.MF 记录每个条目的摘要，CERT.SF 再对清单签名，校验时逐文件比对。它的弱点在保护的是文件内容，不是 zip 结构：攻击者可以替换 zip 目录、插入额外条目，而逐文件摘要仍然通过，Janus 一类问题就出在这里。v2 把整个 APK（除签名块本身）的摘要写进 APK Signing Block，签名块位于中央目录之前，任何字节改动，包括压缩方式、目录顺序、注释，都会让摘要不匹配。校验从逐文件变成整包一次，代价是 v2 之前的平台读不懂这个块，只能回退到 v1。因此一个兼容包通常同时带 v1 与 v2 签名，新平台用 v2，旧平台用 v1。这也解释了为什么手工改包再重签往往能装上，而只改一个字节不重签一定失败：签名保护的是字节，不是「文件列表看起来一样」。v2 的签名块还携带摘要算法与签名算法列表，平台会选择自己支持的最强组合，而不是盲目信任第一个。v2 从 Android 7.0 开始成为默认方案，之前的平台只能依赖 v1。v2 校验失败时错误往往指向摘要不匹配，而不是证书本身过期。",
      },
      {
        type: "h",
        text: "v3 密钥轮换：lineage 怎么接上",
      },
      {
        type: "p",
        text: "v3 在 v2 的基础上加入 proof-of-rotation：签名块里携带一条 lineage，记录新旧密钥与签名，证明新密钥确实由旧密钥授权。这样应用可以在升级中更换签名密钥，而不触发签名不一致的安装失败。lineage 由 apksigner rotate 生成，签名时通过 --lineage 传入；没有 lineage 的换密钥仍然会被旧版本拒绝。v3 与 v2 可以同时存在：新平台按 v3 校验并接受轮换，旧平台只看到 v2 与 v1，仍要求原密钥。这也意味着轮换有代价，旧设备上的升级路径会断，需要评估存量系统版本。轮换还会影响 sharedUserId 组与 signature 权限：组内成员必须一起换，否则整组安装失败。签名方案的选择还会影响安装耗时，整包校验比逐文件快，但大包仍然要读完整个文件。lineage 本身也是被签名的数据，攻击者不能伪造一条从旧密钥到自己的链，除非旧密钥已经泄露。",
      },
      {
        type: "code",
        title: "验签、生成 lineage 与确认设备上的签名",
        language: "bash",
        code: "# 打印证书摘要与启用的签名方案\napksigner verify --verbose --print-certs app-release.apk\n\n# 生成密钥轮换 lineage，再用它签名并开启 v4\napksigner rotate --out lineage.bin --old-signer --ks old.jks --new-signer --ks new.jks\napksigner sign --ks new.jks --lineage lineage.bin --v4-signing-enabled true app-release.apk\n\n# 设备上确认包的签名与版本\nadb shell dumpsys package com.demo.app | grep -i -A2 signature",
      },
      {
        type: "h",
        text: "v4 与 idsig：把校验推到读取时",
      },
      {
        type: "p",
        text: "v4 不再把签名放进 APK，而是生成同名 .apk.idsig：文件里包含 Merkle 树的根、树参数与签名，安装时一起提交。它的用途是边读边验：增量安装把 APK 挂载成 IncFs 文件，内核在缺页时读取某个块，用 Merkle 树证明这块属于已签名文件，从而不必等整个 APK 下载完。v4 不是安装的硬性要求，普通安装只验 v2/v3 也能完成；但增量安装与 fs-verity 场景需要 idsig 与文件内容严格对应。idsig 丢失或与 APK 不匹配时，安装器会拒绝增量模式或回退到全量。它带来一个新的运维问题：分发渠道必须同时保留 .apk 与 .apk.idsig，否则同一个包在线下能装、在线上升级失败。idsig 也不适合手工拼接，树参数、块大小或文件长度任何一项错了，校验只会给出难以理解的失败，最后仍然回到全量安装。运维上要把 idsig 与 APK 一起归档，缺一个就会让增量分发失效。分发系统要在上传时同时生成并保存 idsig，事后补生成容易与 APK 版本错位。",
      },
      {
        type: "table",
        headers: ["方案", "保护范围", "最低平台", "典型失败"],
        rows: [
          ["v1", "逐文件内容摘要", "Android 1.0", "zip 结构被改仍通过，Janus 类问题"],
          ["v2", "整包摘要与签名块", "Android 7.0", "任何字节改动都会校验失败"],
          ["v3", "v2 加密钥轮换 lineage", "Android 9", "换密钥未带 lineage 时升级被拒"],
          ["v4", "Merkle 树与 idsig", "Android 11", "idsig 缺失，增量安装回退或失败"],
        ],
      },
      {
        type: "h",
        text: "验签失败的取证",
      },
      {
        type: "p",
        text: "验签失败的错误码很有限，但原因可以分层。INSTALL_PARSE_FAILED_NO_CERTIFICATES 表示找不到可用签名或签名块损坏；INSTALL_FAILED_INVALID_APK 往往是 APK 结构或摘要不匹配；INSTALL_FAILED_UPDATE_INCOMPATIBLE 是覆盖安装时签名与已装版本不一致。取证先跑 apksigner verify --verbose --print-certs，看它认出了哪几代方案、证书摘要是什么；再用 dumpsys package 看设备上已装版本的签名摘要与 versionCode；最后对照发版流水线，确认签名用的是 release keystore 而不是 debug keystore。Play App Signing 场景下，上传密钥与分发密钥不是同一把，本地 verify 通过不代表商店重签后仍一致，必须拿实际下发的 APK 再验一次。还要注意签名方案会影响安装速度：v2/v3 整包校验比逐文件快，但大包仍然要读完整文件。如果 verify 报出的方案与预期不符，先检查打包脚本是否显式关闭了某一代，再检查渠道是否重签。把验签结果与发版记录一起存档，才能快速定位是哪一次构建引入的差异。Perfetto 抓 sched 与 disk，能看验签与安装阶段的 CPU 与 IO 分布。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "换签名不是换一个 keystore 文件",
        text: "签名绑定的是包的身份：sharedUserId 组、signature 权限、已授予的运行时权限、应用数据都按这个身份记账。换签名后，老用户无法覆盖升级，只能卸载重装；系统应用还会因为签名不在白名单里失去 privileged 权限。轮换要用 v3 lineage 提前规划，并确认存量设备的最低版本支持，否则新包能装、老设备升不上去。",
      },
    ],
    interview: [
      {
        q: "v1 与 v2 的本质区别是什么？为什么 v2 能防住 Janus？",
        level: "高频",
        a: "v1 对每个文件条目做摘要，保护内容但不保护 zip 结构；攻击者可以改中央目录或插入条目，逐文件校验仍通过。v2 把除签名块外整个 APK 的摘要写进签名块，校验的是字节序列而不是文件列表，改动任何结构都会失败。Janus 利用的正是 v1 只认文件内容这一点，v2 之后该路径被封死。",
      },
      {
        q: "v3 的 lineage 解决什么问题？没有 lineage 直接换密钥会怎样？",
        level: "高频",
        a: "lineage 用旧密钥签名新密钥，形成可验证的轮换链，让新平台接受新密钥的覆盖安装。没有 lineage 时，系统只看到签名摘要变化，按签名不一致拒绝升级。lineage 只在支持 v3 的平台上生效，旧平台仍要求原密钥，所以轮换要考虑存量设备，并让 sharedUserId 组内成员同步轮换。",
      },
      {
        q: "v4 的 idsig 里有什么？为什么增量安装需要它？",
        level: "进阶",
        a: "idsig 包含 Merkle 树根、树参数与签名，覆盖 APK 的每个数据块。增量安装把 APK 挂载成 IncFs，读取时按块触发缺页，内核用 Merkle 树证明该块属于已签名文件，从而实现边下边验。没有 idsig 就只能等文件完整再校验，增量模式失去意义。",
      },
      {
        q: "一个包同时带 v1/v2/v3 签名，平台怎么选？",
        level: "进阶",
        a: "平台按自己支持的最高方案校验：Android 9 及以上优先 v3，Android 7 到 8 用 v2，更早只能用 v1。签名块里的多套签名是给不同平台看的，不是要求全部通过。校验通过后，系统记录的是该方案对应的证书摘要，后续升级按这个身份比较。",
      },
      {
        q: "线上出现 INSTALL_FAILED_UPDATE_INCOMPATIBLE，怎么定位？",
        level: "系统",
        a: "先比较已装包与待装包的签名摘要，确认是不是换了密钥或走了不同的签名流水线；再比较 versionCode 与包名，排除降级或改包名。Play App Signing 下还要区分上传密钥与分发密钥，本地验签通过不代表商店重签后一致。定位清楚前不要引导用户卸载，卸载会丢数据，且无法回滚。",
      },
      {
        q: "Play App Signing 下本地验签与线上分发不一致，怎么排查？",
        level: "系统",
        a: "本地验签用的是上传密钥签出的包，分发时商店会用分发密钥重签并可能剥离 v1。要拿商店下发的 APK 做 verify，对比证书摘要与 v2/v3 方案；再看是否启用了 v4 与增量分发，idsig 是否随包提供。若是内部测试轨道，还要确认测试包与生产包用的是不是同一套签名。",
      },
    ],
    quiz: [
      {
        q: "v2 签名保护的范围是什么？",
        options: [
          "仅 AndroidManifest.xml",
          "仅每个文件的内容",
          "整个 APK 除签名块外的字节序列",
          "仅 dex 文件",
        ],
        answer: 2,
        explanation:
          "v2 对除签名块外的整个 APK 计算摘要，压缩方式、目录顺序与注释变化都会失败。逐文件内容是 v1 的保护范围。",
      },
      {
        q: "密钥轮换依赖哪一代签名方案？",
        options: ["v1", "v2", "v3", "v4"],
        answer: 2,
        explanation:
          "v3 引入 proof-of-rotation 与 lineage，把新旧密钥连接起来。v2 只保护整包，v4 面向读取时校验，v1 不具备轮换语义。",
      },
      {
        q: "增量安装用来按块校验的旁路文件是哪个？",
        options: [".apk.idsig", ".apk.sig", "lineage.bin", "primary.prof"],
        answer: 0,
        explanation:
          "v4 把 Merkle 树与签名写进 .apk.idsig，IncFs 在缺页时用它证明数据块属于已签名文件。lineage 用于密钥轮换，profile 属于运行时编译。",
      },
    ],
  },
  {
    id: "split-apk",
    domainId: "framework",
    module: "PMS 与安装",
    title: "Split APK：一个应用，多个安装单元",
    subtitle: "base 与 config split 分开打包、一起校验，缺一块就装不上或跑不起来。",
    minutes: 44,
    difficulty: 3,
    tags: ["split APK", "App Bundle", "config split", "uses-split", "PackageInstaller"],
    keyPoints: [
      "split 是同一 applicationId 下的多个 APK，base 持有 manifest 与代码，config split 按 ABI、密度、语言拆资源。",
      "安装会话一次性提交所有 split，PMS 以 base 的包名合并，任何一块签名不一致都会整体失败。",
      "split 之间有依赖：uses-split 声明依赖，feature split 可以按需下载，但 base 必须先装。",
      "资源与代码跨 split 寻址，旧版本要靠 SplitCompat 或 createContextForSplit 才能加载。",
      "失败模式是缺 base、缺 config 与签名不一致，取证看 pm path 的多行输出与安装会话错误。",
    ],
    sections: [
      {
        type: "p",
        text: "Split APK 把过去一个巨大的 universal APK 拆成 base 加若干 config split：base 带 manifest、dex 与默认资源，config split 只带某一组 ABI、密度或语言的资源。这样商店只下发设备真正需要的那几块，安装体积和下载体积都下降，代价是安装不再是拷贝一个文件，而是一次会话提交一组文件。PMS 要把它们合并成同一个包，签名、版本与依赖必须全部对齐，任何一块缺失都会让应用装不上或运行时找不到资源。拆分还改变了测试与灰度：同一版本在不同设备上可能是不同的 split 组合，崩溃栈里的资源路径也因此不同。理解 split，关键是理解三件事：拆的边界、提交的原子性、以及运行时如何跨 split 寻址。下面按 base 与 config、安装会话、依赖与按需 feature、缺块取证四段展开。对开发者来说，split 让安装包不再是一个可随意拷贝的文件，调试与灰度都要按设备维度思考。split 从 Android 5.0 起被系统支持，App Bundle 只是把它变成默认分发形态。",
      },
      {
        type: "h",
        text: "base 与 config：拆的是什么",
      },
      {
        type: "p",
        text: "base APK 是唯一带完整 manifest 的单元，applicationId、versionCode、签名与组件声明都在这里；它的 manifest 里没有 split 属性。config split 的 manifest 带 split 名，例如 config.arm64_v8a、config.xxhdpi、config.zh，内容主要是该维度的资源与 native 库。打包工具按 ABI、屏幕密度、语言生成这些 split，资源 ID 在编译期分配，运行时由 AssetManager 把多个 split 的资源表合并成一套视图，所以代码里拿到的 R 常量不变。native 库则按 ABI 分目录，设备只会拿到匹配的那一份。拆分的边界不是任意的：如果代码里用反射按路径找资源，或者把 so 从一个固定路径加载，跨 split 后路径假设就会失效。判断一个包是不是 split 形态，看 pm path 输出几行，而不是看设置里的应用信息；前者是安装事实，后者可能被商店或 Launcher 改写。资源 ID 的稳定性依赖打包时的分配策略，手工改 split 或混用不同次构建的产物，容易出现 ID 错位。打包流水线要固定 AAPT2 与 bundletool 的版本。多 ABI 设备只会拿主 ABI 与一个 32 位兼容 ABI，不会把全部 so 都装进去。",
      },
      {
        type: "h",
        text: "安装会话：一起提交，一起校验",
      },
      {
        type: "p",
        text: "安装 split 要走 PackageInstaller 的会话：先 createSession 声明包名、版本与签名，再对每个 split openWrite 写入，最后 commit。系统在一次事务里校验所有 split 的签名、包名与版本，全部一致才落盘；任何一块签名不同，整组失败，不会留下半个应用。这也是 install-multiple 的工作方式。原子性带来一个约束：不能先装 base 再补 config，安装器要么收齐所有必需 split，要么拒绝。PMS 以 base 的包名为准合并，config split 在内部是同一个 PackageSetting 的附属文件列表。会话还有超时与回滚：写入过程中进程被杀或空间不足，系统会清理临时目录，不留下可启动的残缺安装。对用户来说，失败就是一次普通的安装失败，但对排障来说，必须去看会话日志而不是应用日志，因为应用根本没有机会启动。会话还可以声明安装原因与来源，商店与系统据此做限流与审计，侧载则缺少这层上下文。Perfetto 抓 sched 与 binder_driver，能看会话写入与 PMS 校验的耗时。",
      },
      {
        type: "code",
        title: "提交多个 split 与确认安装形态",
        language: "bash",
        code: "# 一次提交 base 与设备需要的 config split\nadb install-multiple base.apk split_config.arm64_v8a.apk split_config.zh.apk\n\n# 从 App Bundle 生成并按设备安装\nbundletool build-apks --bundle=app.aab --output=app.apks\nbundletool install-apks --apks=app.apks\n\n# 已安装包注册了哪些 APK\nadb shell pm path com.demo.app",
      },
      {
        type: "h",
        text: "依赖与按需 feature",
      },
      {
        type: "p",
        text: "除了 config split，还有 feature split：它带独立的代码与资源，manifest 里用 isFeatureSplit 标记，并通过 uses-split 声明依赖 base 或其他 feature。Play 的按需分发把 feature 拆成 install-time、fast-follow 与 on-demand 三类：install-time 随 base 一起装，fast-follow 在安装后尽快补，on-demand 要等应用显式请求。按需意味着应用必须在模块缺失时也能启动，代码里要用 SplitInstallManager 查询与请求，再用 SplitCompat 或 createContextForSplit 加载模块的资源与类。旧系统上 SplitCompat 负责把 split 挂到应用的 ClassLoader 与 AssetManager 上，否则会出现类找不到或资源 ID 无效。按需 feature 的失败模式不是安装失败，而是功能入口点进去崩溃，所以降级路径必须和下载路径一起设计，入口最好先查状态再展示，不要把请求下载和打开界面写成一个同步动作。模块之间的资源隔离也要注意，feature 里定义的资源 ID 不能与 base 冲突，否则合并时会覆盖。构建时可以用 stable IDs 固定资源分配，减少跨 split 的错位风险。",
      },
      {
        type: "table",
        headers: ["类型", "内容", "缺失后果"],
        rows: [
          ["base", "manifest、dex、默认资源", "直接无法安装或启动"],
          ["config split", "ABI、密度、语言资源", "资源回退或 so 加载失败"],
          ["install-time feature", "随包下发的模块", "缺少入口或类，功能不可用"],
          ["on-demand feature", "按需下载的模块", "需降级或提示下载，不能假定存在"],
        ],
      },
      {
        type: "h",
        text: "缺块与签名不一致的取证",
      },
      {
        type: "p",
        text: "缺块的症状通常是「装上了但一打开就崩」或「界面文字正常、图片全空」。取证先看 pm path 输出几行：只有一行说明装的是单 APK，多行才是 split 形态；再对比设备 ABI、密度与已装 split 是否匹配。dumpsys package 里能看到 splits 列表与 codePath，安装器日志里则记录每个 split 的校验结果。签名不一致的表现更直接：install-multiple 在 commit 阶段失败，错误指向签名而不是文件缺失。若是从 App Bundle 出包，检查 bundletool 的 device spec 是否与目标设备一致，避免生成了错误的 ABI 或密度组合。最后不要用 universal APK 覆盖已装的 split 应用来验证问题，签名相同也会改变安装形态，反而掩盖缺块；复现的正确姿势是按设备 spec 重新生成 split 并重装。如果只有某类设备出问题，先按 ABI 与密度分组统计，而不是把问题归因于某个厂商的 ROM。同一版本在不同渠道可能生成不同的 split 组合，灰度时要按渠道核对设备实际安装的列表。复现时记录设备 spec 与安装来源，才能和线上对齐。对比安装前后的 pm path 与 dumpsys splits，比反复重装更快定位缺了哪一块。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "universal APK 不是 split 的替代品",
        text: "universal APK 把所有 config 打进一个文件，体积大、下载慢，但适合本地调试与第三方商店兜底。它可以和 split 应用互相覆盖，因为签名与包名相同，所以用它验证「是不是缺 split」并不可靠：装上之后一切正常，只能说明 universal 包含了全部资源。要复现缺块，应该在 split 形态下按设备 spec 重新生成并安装，并对比安装前后的 pm path 行数。",
      },
    ],
    interview: [
      {
        q: "base APK 与 config split 的职责分别是什么？",
        level: "高频",
        a: "base 持有完整 manifest、applicationId、versionCode、签名、dex 与默认资源，是唯一能独立描述应用的单元。config split 只带某一维度的资源或 native 库，manifest 里标了 split 名，不能独立安装。运行时 AssetManager 把多个 split 的资源表合并，代码里的 R 常量保持一致，所以业务代码通常感知不到 split 的存在。",
      },
      {
        q: "为什么多个 split 必须一次性提交？",
        level: "高频",
        a: "PMS 要在同一次事务里校验所有 split 的包名、版本与签名，全部通过才落盘，避免出现「base 装了但 config 没装」的半成品。原子性也防止攻击者用合法 base 搭配篡改的 split。会话在 commit 前只是临时文件，失败或超时会整体回滚。",
      },
      {
        q: "uses-split 与按需 feature 的关系是什么？",
        level: "进阶",
        a: "uses-split 在 manifest 里声明当前模块依赖哪个 split，安装器据此判断依赖是否满足；按需 feature 则把模块交付时机交给应用或商店。install-time 模块随 base 安装，on-demand 模块要显式请求。依赖关系保证加载顺序，但应用仍要在模块缺失时提供降级路径，不能假定请求一定成功。",
      },
      {
        q: "SplitCompat 与 createContextForSplit 分别解决什么问题？",
        level: "进阶",
        a: "SplitCompat 让旧系统上的应用把已下载的 split 挂到 ClassLoader 与 AssetManager，使模块里的类与资源可用；createContextForSplit 为某个 split 创建带正确资源路径的 Context，适合模块化 UI。前者是兼容层，后者是资源隔离手段。新系统上安装时已经合并，很多场景不需要额外处理，但按需下载的模块仍要主动加载。",
      },
      {
        q: "用户反馈应用一打开就崩，pm path 只有一行，但线上包是 App Bundle。怎么判断？",
        level: "系统",
        a: "先确认设备上装的是不是 split 形态：pm path 只有一行说明安装的是单 APK，可能来自第三方商店、侧载或 universal 包。再对比版本号与安装来源，确认它是否绕过了商店的 split 下发。若是侧载，缺 config 会导致资源或 so 加载失败；若是 universal，则不应缺块。判断顺序是先形态、再来源、最后看崩溃栈里的资源或库路径。",
      },
      {
        q: "设计按需 feature 时，如何保证首启不受影响？",
        level: "系统",
        a: "把非核心能力放进 on-demand 模块，base 只保留启动必需代码；入口处先查询模块是否已装，未装则展示下载而不是直接跳转；下载失败要有重试与降级。监控要区分「模块未装」「下载失败」「加载失败」三类，否则所有问题都会表现成同一个崩溃。测试矩阵要覆盖模块已装、未装、下载中与安装后进程被杀四种状态。",
      },
    ],
    quiz: [
      {
        q: "下面哪一项只存在于 base APK 中？",
        options: [
          "完整 manifest 与 applicationId",
          "某一密度的图片资源",
          "某一 ABI 的 native 库",
          "某一语言的字符串",
        ],
        answer: 0,
        explanation:
          "base 持有完整 manifest、包名、版本与签名，config split 只带单一维度的资源或 native 库，不能独立描述应用。",
      },
      {
        q: "设备缺少匹配的 config split 时，最可能发生什么？",
        options: [
          "应用自动从商店补装",
          "资源回退或 native 库加载失败",
          "安装直接回滚",
          "签名校验被跳过",
        ],
        answer: 1,
        explanation:
          "缺 config split 时应用可能仍能启动，但对应资源或 so 找不到，表现为空白图、崩溃或缺库。自动补装不是系统行为，安装回滚发生在提交阶段。",
      },
      {
        q: "按需 feature 能正常加载的前提是什么？",
        options: [
          "base 已安装且依赖声明满足",
          "feature 使用独立 applicationId",
          "feature 单独签名",
          "feature 不包含任何资源",
        ],
        answer: 0,
        explanation:
          "feature split 与 base 同包名、同签名，通过 uses-split 声明依赖，base 必须先装。独立包名或独立签名会变成另一个应用，不是 split。",
      },
    ],
  },
  {
    id: "incremental-install",
    domainId: "framework",
    module: "PMS 与安装",
    title: "增量安装：先挂载，再按页读取",
    subtitle: "IncFs 让安装与首启重叠，代价是 v4 签名、缺页与一个不能提前结束的会话。",
    minutes: 45,
    difficulty: 3,
    tags: ["Incremental FS", "IncFs", "v4 idsig", "流式安装", "PackageInstaller"],
    keyPoints: [
      "增量安装把 APK 写进 /data/incremental 并用 IncFs 挂载，安装完成不等于所有字节已经落盘。",
      "读取未就绪的块会触发缺页，安装器通过 commit 与 fs-verity 保证内容可信、可回滚。",
      "v4 idsig 是前提：Merkle 树让内核在缺页时验证该页属于已签名文件。",
      "会话由 PackageInstaller 管理，进程被杀或设备重启会让未完成会话回滚，空间不足会回退全量。",
      "失败模式是装完打不开、首启 IO 抖动，取证看 logcat 的 Incremental 与 /data/incremental 的挂载状态。",
    ],
    sections: [
      {
        type: "p",
        text: "常规安装要先等 APK 完整落盘，再启动应用；增量安装把这个顺序反过来：APK 以 IncFs 文件系统挂载，安装器一边写、应用一边读，首启不必等整包下载完。它的收益在「安装即用」的场景最明显，比如试玩、云游戏启动器与大型应用的首装。代价是整条链路多了三个前提：内核支持 IncFs、APK 带 v4 的 idsig、会话在读取期间不能被提前结束。任何一条不满足，系统会回退到全量安装，用户看到的是「同样点安装，有时很快有时很慢」。增量安装还改变了对安装成功的定义：commit 只代表元数据与挂载就绪，不代表所有字节都在本地，断网后能否启动取决于缺块是否已被预取。理解它，关键是理解挂载、缺页与提交三个动作的先后关系，以及每一步失败时系统回退到哪条路径。它还要求分发侧支持按块传输，传统的整包 CDN 无法发挥优势，这也是它多用于商店渠道的原因。IncFs 从 Android 11 开始进入主线，旧设备只能走全量。",
      },
      {
        type: "h",
        text: "IncFs：把安装变成一次挂载",
      },
      {
        type: "p",
        text: "IncFs 是一个只读的增量文件系统：安装器在 /data/incremental 下为每个会话建目录，把 APK 的元数据与已下载的块写进去，然后挂载成看起来完整的文件。应用打开 APK 时不会立刻失败，读到未下载的块会阻塞，直到安装器把这一块补上。这让「文件存在」与「文件完整」解耦：目录项与长度在挂载时就确定，内容按需填充。挂载点按会话隔离，卸载或回滚时整目录清理，不会污染其他应用。IncFs 还记录每个块的来源与状态，安装器据此判断哪些块已就绪、哪些还在传输，并按读取顺序做预取。正因为文件系统层面已经承诺了长度与路径，应用不需要改代码就能读，但也无法区分「读得慢」与「读不到」，这也是首启抖动容易被误判成应用问题的原因。预取策略通常是顺序加关键文件优先，安装器会根据读取历史调整，但应用无法直接控制。同一个会话的块顺序不保证，安装器会优先补齐应用启动要读的元数据。",
      },
      {
        type: "h",
        text: "读路径：缺页与 fs-verity",
      },
      {
        type: "p",
        text: "当应用读取一个尚未就绪的块，内核触发缺页，把读请求挂起并通知安装器；安装器从网络或本地源取回该块、写入后唤醒等待者。这个过程中应用线程处于不可中断的等待，主线程若直接读 APK 里的资源，就会表现为启动卡顿。为了防止边下边被篡改，每个块都要能被验证：v4 的 idsig 提供 Merkle 树，叶子是数据块的摘要，根由签名保护；fs-verity 用这棵树在缺页时校验块内容，校验失败返回 EIO 而不是脏数据。idsig 与 APK 必须严格对应，树参数、块大小或文件长度任何一项不匹配，校验都会失败。也正因为有这层校验，增量安装不能对已挂载的文件做原地修改，更新只能走新的会话；校验失败的块不会被跳过，读取方只能收到错误。",
      },
      {
        type: "code",
        title: "触发增量安装并观察会话状态",
        language: "bash",
        code: "# 让 adb 走增量模式；设备与包不满足条件时会回退\nadb install --incremental app.apk\n\n# 会话目录与已挂载的增量文件（通常需要 root）\nadb shell ls -l /data/incremental\n\n# 安装与首启期间的增量日志\nadb logcat | grep -i incremental\n\n# 确认最终加载的 codePath 与安装标志\nadb shell dumpsys package com.demo.app | grep -E 'codePath|flags'",
      },
      {
        type: "h",
        text: "会话与回退：什么时候变成全量",
      },
      {
        type: "p",
        text: "增量安装仍然走 PackageInstaller 会话：createSession 时声明需要增量，写入阶段把块交给 IncFs，commit 之后会话进入已提交状态，应用才能启动。commit 之前如果进程被杀、设备重启或空间不足，系统会 abandon 会话并清理挂载，下一次安装从头开始。空间不足是最常见的回退原因：增量模式要预留峰值空间，预留失败就直接转全量，用户感知是「这次装得特别慢」。设备重启还会让未完成的会话失效，因为挂载与内存状态都不在了。另一个容易被忽略的点是卸载：增量安装的应用卸载时要同时清理 /data/incremental 下的目录，否则残留会占用空间，且下一次安装可能复用旧会话状态。会话日志里通常会写明回退原因，排障时应先看它是主动选择全量，还是增量失败后的兜底。回退到全量并不一定是错误，设备不支持或空间不足时，它反而是更稳的兜底。",
      },
      {
        type: "table",
        headers: ["阶段", "关键动作", "失败后果"],
        rows: [
          ["创建会话", "声明增量、预留空间", "预留失败则回退全量"],
          ["写入与挂载", "IncFs 建目录、按块写入", "进程被杀则会话作废"],
          ["commit", "标记完成、允许启动", "未 commit 前启动会被拒绝"],
          ["读取", "缺页、取块、fs-verity 校验", "校验失败返回 EIO，应用崩溃"],
        ],
      },
      {
        type: "h",
        text: "首启抖动与失败的取证",
      },
      {
        type: "p",
        text: "增量安装的首启抖动有很明确的形态：冷启动时间随网络与磁盘波动，Profiler 里看不到应用自己的长任务，主线程却停在文件读取上。取证先看 logcat 里 Incremental 相关日志，确认会话是否真的走了增量、有没有回退；再用 dumpsys package 看 codePath 是否指向增量目录；有条件的话看 /data/incremental 的挂载与块状态。Perfetto 抓 sched、freq 与 disk，能看到缺页等待与取块 IO 的重叠。判断是不是增量导致，做一个对照实验：同一设备用普通安装再启动一次，若抖动消失，基本可以确认。优化方向不在应用代码，而在预取关键资源、减少首屏对 APK 内大文件的依赖，或对首启场景关闭增量；如果包体很小，增量带来的收益本来就不足以抵消缺页成本。对首屏就要解压大量资源的应用，增量反而会把 CPU 与 IO 峰值叠在一起。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "首启卡顿不一定是应用代码",
        text: "增量安装把「下载」藏进了「读取」，主线程读一个未就绪的块就会停在那里等网络。此时 CPU profiler 看不到热点，trace 里只有一段等待，很容易被误判成磁盘慢或系统卡。先确认安装形态，再做普通安装的对照实验，最后才决定要不要改应用的资源加载策略。把缺页当成业务耗时去优化，只会白改一轮。",
      },
    ],
    interview: [
      {
        q: "增量安装与普通安装在流程上最大的区别是什么？",
        level: "高频",
        a: "普通安装要求 APK 完整落盘后才算完成；增量安装先把文件挂载出来，内容按块补齐，应用可以在 commit 后立即启动，读取未就绪的块时阻塞等待。它把安装时间与首启时间重叠，代价是依赖 IncFs、v4 idsig 与会话生命周期，任何一环不满足就回退全量。",
      },
      {
        q: "为什么增量安装需要 v4 的 idsig？",
        level: "高频",
        a: "因为文件在读取时还不完整，传统的整包校验无法在缺页时判断某一块是否可信。idsig 提供 Merkle 树，内核可以只验证当前块到根的路径，配合 fs-verity 在缺页时拒绝被篡改的块。没有 idsig 就只能等文件完整再校验，增量模式失去意义。",
      },
      {
        q: "缺页发生时，应用线程与安装器各自在做什么？",
        level: "进阶",
        a: "应用线程在内核里等待该块就绪，处于不可中断的睡眠；安装器收到通知后从数据源取块、写入 IncFs，并让 fs-verity 校验，通过后唤醒等待者。若校验失败，读取返回 EIO，应用可能直接崩溃。这个等待发生在文件系统层，应用侧的协程或线程池无法把它变成异步。",
      },
      {
        q: "会话在 commit 之前失败，系统会怎么处理？",
        level: "进阶",
        a: "系统 abandon 会话，卸载 IncFs 挂载并清理 /data/incremental 下的目录，不留下可启动的残缺应用。设备重启也会让未提交的会话失效。若失败原因是空间预留不足，安装器通常会回退到全量安装，而不是直接报错，所以用户看到的是耗时变化而不是失败提示。",
      },
      {
        q: "如何判断首启卡顿是不是增量安装造成的？",
        level: "系统",
        a: "先确认安装形态：logcat 里的 Incremental 日志、dumpsys package 的 codePath、/data/incremental 的挂载状态。再做对照实验，同一设备改用普通安装启动一次，若卡顿消失即可确认。Perfetto 抓 disk 与 sched，能看到缺页等待与取块 IO 的关系；CPU profiler 没有热点也是一个旁证。",
      },
      {
        q: "哪些场景不适合用增量安装？",
        level: "系统",
        a: "对首启时延极敏感、且首屏就要读大量 APK 内资源的应用，缺页等待会直接放大启动时间；存储紧张或网络不稳定的设备，预留失败与回退会让体验更差；需要离线可用的场景也不适合，因为首次启动依赖数据源。是否启用要看包体、首屏资源分布与分发渠道，而不是默认打开。",
      },
    ],
    quiz: [
      {
        q: "增量安装的 APK 内容主要放在哪里？",
        options: [
          "/data/incremental",
          "/data/app",
          "/data/local/tmp",
          "/system/priv-app",
        ],
        answer: 0,
        explanation:
          "IncFs 在 /data/incremental 下按会话建目录并挂载，应用从挂载点读取。data/app 是普通安装的代码路径，system 分区与临时目录都不用于增量会话。",
      },
      {
        q: "缺页时验证数据块可信，依赖的是什么？",
        options: [
          "v4 idsig 的 Merkle 树与 fs-verity",
          "v1 的 MANIFEST.MF",
          "SELinux 域切换",
          "dex2oat 的校验和",
        ],
        answer: 0,
        explanation:
          "idsig 提供 Merkle 树，fs-verity 在缺页时按块校验，失败返回 EIO。v1 只覆盖逐文件摘要，无法支持按块读取；SELinux 与 dexopt 都不负责内容完整性。",
      },
      {
        q: "会话尚未 commit 时设备重启，最可能的结果是什么？",
        options: [
          "会话自动完成",
          "会话作废并被清理，需要重新安装",
          "自动转成普通安装并保留已下载块",
          "挂载继续存在，应用可以启动",
        ],
        answer: 1,
        explanation:
          "未提交的会话在重启后失效，系统清理挂载与目录。应用只有在 commit 之后才被允许启动，已下载的块不会自动转成普通安装。",
      },
    ],
  },
  {
    id: "hwui-renderthread",
    domainId: "framework",
    module: "渲染与输入",
    title: "HWUI 与 RenderThread：主线程只录命令，GPU 在另一条线程上跑",
    subtitle: "DisplayList 从 UI 线程同步到渲染线程，GPU 提交与 fence 都在 RenderThread 上等。",
    minutes: 50,
    difficulty: 3,
    tags: ["HWUI", "RenderThread", "DisplayList", "RenderNode", "Skia"],
    keyPoints: [
      "UI 线程把绘制录成 RenderNode 与 DisplayList，不直接碰 GPU；RenderThread 负责同步、上传与绘制。",
      "一帧的跨线程握手是 DrawFrameTask：UI 线程提交任务，并在同步阶段等渲染线程读完树。",
      "同步阶段会短暂回到 UI 线程执行 barrier，主线程被别的工作占住时，RenderThread 也只能等。",
      "Skia 的 GL 与 Vulkan 后端改变提交路径，不改变录制、同步、绘制三段结构。",
      "失败模式是主线程不忙却掉帧：查 RenderThread 的 dequeue、上传与 GPU fence，而不是只看 doFrame。",
    ],
    sections: [
      {
        type: "p",
        text: "HWUI 是 Android 的硬件加速渲染管线，它把画界面拆成两条线程：UI 线程只负责把 View 树录成 DisplayList，也就是 RenderNode 树，RenderThread 负责同步这份结果、上传纹理、发 GPU 命令并处理 fence。这样做是因为 GPU 提交与驱动调用又慢又不可预测，放在主线程会直接吃掉输入与动画的预算。代价是跨线程同步：UI 线程改树时必须保证渲染线程不在读，渲染线程画的时候也不能让树被改。于是每帧都有一次提交任务、同步状态、异步绘制的握手，任何一段被拖住都会反映成掉帧。实际排查中最容易误判的是主线程不忙：doFrame 看起来正常，帧却晚了一拍，问题往往在同步或渲染线程。下面按录制、同步、GPU 提交、归因四段展开，每段都给出可观察的切片与字段。HWUI 的开关与后端选择由系统属性与设备配置决定，应用层能影响的主要是绘制内容与资源使用方式。在低端机上，RenderThread 的绘制线程还会与合成线程争抢 CPU，帧预算比高端机更紧张。RenderThread 从 Android 7.0 引入，Skia 后端在 Android 12 之后成为主流。渲染线程的优先级通常高于普通后台线程，但它仍然要和合成线程分享同一个 CPU。",
      },
      {
        type: "h",
        text: "录制与回放：两条线程的分工",
      },
      {
        type: "p",
        text: "UI 线程的 draw 阶段遍历 View 树，调用各 View 的 onDraw，把 Canvas 操作记录到 RenderNode 的 DisplayList 里；它不执行真正的 GPU 绘制，只生成一份可回放的命令流。属性动画、透明度、位移这些变化也写进 RenderNode 的属性，渲染线程读取时一并应用。录制的成本主要是遍历与命令分配，所以 View 层级越深、每帧重建的 DisplayList 越多，主线程越容易超时。RenderThread 拿到树之后做三件事：同步属性与资源、把需要上传的 Bitmap 或图层传到 GPU、按顺序执行绘制命令。它持有 GPU 上下文，所有 GL 与 Vulkan 调用都在这里发生。两条线程的分工不是绝对的：纹理上传、字体渲染与部分 shader 编译仍可能触发主线程等待，具体取决于管线与驱动。RenderNode 的数量与层级也影响同步成本，过度使用 layer、alpha 与裁剪会生成额外的离屏渲染。每帧重建 DisplayList 同样会推高录制成本。",
      },
      {
        type: "h",
        text: "DrawFrameTask 与同步屏障",
      },
      {
        type: "p",
        text: "每帧 UI 线程构造一个 DrawFrameTask，把根 RenderNode 与绘制参数交给 RenderThread，然后进入同步等待。同步阶段渲染线程需要读 RenderNode 树，而 UI 线程可能正在改这棵树，所以两边用一把树锁与栅栏协调：UI 线程在提交后等待同步完成，渲染线程在同步时若发现树被占用，会请求 UI 线程执行排队的 barrier。这个设计意味着主线程在 sync 期间不能做别的事，渲染线程也可能因为主线程忙于其它消息而空等。常见的卡顿不是 draw 本身慢，而是主线程在 sync 前被一个长消息、IO 或锁挡住，渲染线程拿不到一致的树，只能等下一帧。Trace 里表现为 DrawFrame 的同步段变长，而 doFrame 的 traversal 看起来正常。判断时要看两条线程的时间线，而不是只看主线程的单条栈。同步等待不是死锁：渲染线程会在下一帧重试，但如果主线程持续被占，掉帧就会连续发生。如果主线程在同步前刚执行完一次 GC 或磁盘写，渲染线程的等待会直接转化为掉帧。",
      },
      {
        type: "code",
        title: "查看帧时间线与渲染线程切片",
        language: "bash",
        code: "# 每帧的各个阶段时间戳，单位纳秒\nadb shell dumpsys gfxinfo com.demo.app framestats\n\n# 抓 gfx、view、调度与频率，回看 DrawFrame 与 RenderThread\nadb shell perfetto -o /data/misc/perfetto-traces/hwui.pftrace -t 8s gfx view sched freq\nadb pull /data/misc/perfetto-traces/hwui.pftrace\n\n# 强制打开 HWUI 的绘制统计\nadb shell setprop debug.hwui.profile true",
      },
      {
        type: "h",
        text: "Skia 后端与 GPU 提交",
      },
      {
        type: "p",
        text: "Skia 是 HWUI 的绘图后端，早期走 OpenGL，后来加入 Vulkan。后端改变的是命令如何提交、纹理如何布局、fence 如何同步，不改变录制、同步、绘制三段结构。GL 路径下，纹理上传与 draw 调用在 RenderThread 的 GL 上下文里执行，驱动可能在 SwapBuffers 或 flush 时阻塞；Vulkan 路径下，命令缓冲与信号量取代了隐式的 GL 状态机，管线缓存与内存分配的抖动会更直接地反映在帧时间上。具体走哪条路径由设备与系统属性决定，开发者能做的不是选后端，而是避免让每帧都创建新纹理、编译新 shader、或触发一次大的 Bitmap 上传。判断后端与上传开销，可以看 trace 里的上传切片与 GPU completion，再结合 gfxinfo 的帧统计。另一个信号是 dequeue 等待：它说明生产端在等 SurfaceFlinger 归还 buffer，而不是 GPU 算不过来。上传与 shader 编译的抖动通常集中在首帧与页面切换，预热与资源复用比提高 GPU 频率更有效。在低端机上，减少一层离屏渲染往往比换后端更直接。",
      },
      {
        type: "table",
        headers: ["阶段", "执行者", "典型阻塞信号"],
        rows: [
          ["录制 DisplayList", "UI 线程", "traversal 长、View 层级深"],
          ["同步树与资源", "RenderThread 与 UI 协作", "DrawFrame 同步段长、等锁"],
          ["纹理上传与绘制", "RenderThread", "upload 切片长、GPU 队列满"],
          ["呈现与 fence", "SurfaceFlinger 与 HWC", "dequeue 等待、present fence 晚"],
        ],
      },
      {
        type: "h",
        text: "掉帧归因：谁在等谁",
      },
      {
        type: "p",
        text: "归因的第一步是把主线程慢与渲染线程慢分开。dumpsys gfxinfo 的 framestats 给出每帧的 IntendedVsync、DrawStart、SyncQueued、SyncStart、IssueDrawCommandsStart、SwapBuffers 与 FrameCompleted，能看出时间花在录制、同步还是提交。Perfetto 的 gfx 类别能看到 Choreographer#doFrame、DrawFrame、RenderThread 的 upload 与 dequeue 切片，配合 sched 看线程是否被抢占。若 SyncStart 到 IssueDrawCommandsStart 很长，问题多在同步或资源准备；若 SwapBuffers 之后很久才 FrameCompleted，问题在 GPU 或合成侧。不要只盯着 doFrame 的平均值，偶发长帧才是用户感知的来源。另一个常见误判是把渲染线程的 dequeue 等待算成应用绘制慢，实际上它可能在等 SurfaceFlinger 归还 buffer，优化应用代码不会有任何效果。framestats 是环形缓冲，抓之前先 reset，才能把一次交互的帧与其它时间段的噪声分开。把长帧与具体交互对齐后，再决定是优化布局、减少上传，还是调整缓冲策略。把帧按交互分段统计，比看整段 trace 的平均值更容易找到抖动来源。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "主线程只录命令，不等于不干活",
        text: "录制 DisplayList 仍然是主线程工作：遍历、测量、布局、构建命令都算在帧预算里。把渲染已经交给 RenderThread 当成主线程可以随便加逻辑，会让同步阶段越来越长，最终整帧超时。优化顺序是先减主线程工作，再减上传与 shader 编译，最后才看 GPU 性能。顺序反了，会把主线程的问题误判成 GPU 不足。",
      },
    ],
    interview: [
      {
        q: "HWUI 为什么要把渲染拆到 RenderThread？",
        level: "高频",
        a: "GPU 提交、纹理上传与驱动调用耗时不可预测，放在 UI 线程会直接占用输入、动画与 traversal 的预算。RenderThread 持有 GPU 上下文，把这些工作移出主线程，主线程只负责录制 DisplayList 与提交任务。代价是需要跨线程同步：树锁、barrier 与任务队列都不能省，否则会出现半更新的树或撕裂。",
      },
      {
        q: "DrawFrameTask 的同步阶段发生了什么？",
        level: "高频",
        a: "UI 线程提交任务后等待同步完成；RenderThread 取到任务，读取根 RenderNode 与属性，必要时上传资源。如果 UI 线程正在改树，渲染线程会请求它先执行排队的 barrier，保证读到一致的快照。同步完成后 UI 线程可以继续处理消息，真正的 GPU 绘制在渲染线程异步进行。同步段变长通常意味着主线程被别的消息占住，而不是绘制慢。",
      },
      {
        q: "Skia 的 GL 与 Vulkan 后端差异会影响什么？",
        level: "进阶",
        a: "两者改变的是命令提交、纹理布局与 fence 同步方式，不改变录制、同步、绘制的三段结构。GL 依赖隐式状态机，驱动可能在 flush 或 SwapBuffers 时阻塞；Vulkan 用命令缓冲与信号量，管线缓存与内存分配的抖动更直接地体现在帧时间上。应用侧能做的主要是减少每帧新建纹理、shader 编译与大图上传。",
      },
      {
        q: "为什么纹理上传会卡在主线程？",
        level: "进阶",
        a: "Bitmap 上传通常发生在同步阶段或渲染线程，但上传需要 GPU 上下文与纹理资源，若此时驱动繁忙或纹理格式需要转换，UI 线程可能被同步等待拖住。大图、每帧新 Bitmap、未压缩格式与频繁的 resize 都会放大成本。优化方式是复用纹理、按显示尺寸解码、避免在滚动中创建新 Bitmap。",
      },
      {
        q: "主线程不忙但帧率不稳，你会怎么查？",
        level: "系统",
        a: "用 framestats 把每帧拆成录制、同步、提交、完成四段，确认长的是哪一段；再用 Perfetto 对齐 Choreographer#doFrame、DrawFrame、RenderThread 与 SurfaceFlinger 的切片。若同步段长，看主线程是否被 binder 或 IO 占住；若提交后完成晚，看 GPU 与 HWC；若 dequeue 等待长，看 buffer 是否被合成侧占着。三者指向不同责任方，不能用一个平均帧率概括。",
      },
      {
        q: "一个复杂列表的渲染，你会按什么顺序优化？",
        level: "系统",
        a: "先减主线程工作：减少无效 invalidate、降低层级、复用 ViewHolder、避免 onDraw 里分配对象。再减 GPU 侧成本：复用纹理、避免过度绘制、减少半透明与离屏层。最后看同步与 buffer：确认没有每帧重建 DisplayList、没有大图上传、没有 dequeue 等待。每一步都用 framestats 与 trace 验证，而不是凭感觉改。",
      },
    ],
    quiz: [
      {
        q: "HWUI 中 UI 线程的主要职责是什么？",
        options: [
          "执行所有 GPU 绘制命令",
          "把 View 树录制为 DisplayList 并提交任务",
          "直接调用 HWC 合成图层",
          "管理 BufferQueue 的槽位",
        ],
        answer: 1,
        explanation:
          "UI 线程负责遍历、测量、布局与录制 DisplayList，然后提交 DrawFrameTask。GPU 命令由 RenderThread 执行，HWC 与 BufferQueue 属于 SurfaceFlinger 侧。",
      },
      {
        q: "framestats 里 SyncStart 到 IssueDrawCommandsStart 很长，最可能说明什么？",
        options: [
          "GPU 算力不足",
          "同步或资源准备阶段被拖住",
          "屏幕刷新率太低",
          "应用没有开启硬件加速",
        ],
        answer: 1,
        explanation:
          "这段覆盖同步树、上传资源与准备绘制的阶段，变长通常说明主线程被占住或资源准备慢。GPU 不足更多体现在提交后到 FrameCompleted 的延迟。",
      },
      {
        q: "RenderThread 出现长时间 dequeue 等待，通常意味着什么？",
        options: [
          "主线程在 measure 中死循环",
          "BufferQueue 没有空闲槽位，生产端在等消费端归还",
          "Skia 没有启用 Vulkan",
          "DisplayList 录制失败",
        ],
        answer: 1,
        explanation:
          "dequeue 需要空闲 buffer，所有槽位都被占用时生产者只能等待，通常是 SurfaceFlinger 或 HWC 还没释放上一帧。它不代表主线程的计算量。",
      },
    ],
  },
  {
    id: "vsync-doframe",
    domainId: "framework",
    module: "渲染与输入",
    title: "vsync 与 doFrame：一帧的五个回调与两次截止时间",
    subtitle: "Choreographer 按 vsync 排回调，输入、动画、traversal 与 commit 各有自己的预算。",
    minutes: 47,
    difficulty: 3,
    tags: ["Choreographer", "vsync", "doFrame", "FrameTimeline", "jank"],
    keyPoints: [
      "Choreographer 通过 DisplayEventReceiver 接收 vsync，按 input、animation、insets、traversal、commit 顺序执行回调。",
      "五个回调共享同一帧预算，前一阶段超时不会顺延，只会把后面的阶段推过截止时间。",
      "vsync 分 app 与 sf 两路相位，应用晚交的帧在合成侧表现为 missed frame，而不一定算应用掉帧。",
      "postFrameCallback 的时间戳是 vsync 时间，不是执行时间，用它算延迟才不会重复计数。",
      "失败模式是 doFrame 很长但每段都不长：回调堆积、同步屏障与输入消费慢都会拖过预算。",
    ],
    sections: [
      {
        type: "p",
        text: "Choreographer 是应用侧与 vsync 对齐的入口：它从 DisplayEventReceiver 拿到 vsync 时间戳，在一帧内按固定顺序执行输入、动画、insets 动画、traversal 与 commit 五类回调。所有回调共享同一个帧预算，预算的长度由刷新率决定，60Hz 是 16.6 毫秒，120Hz 只有 8.3 毫秒。因此掉帧不是某一帧画得慢这么简单，而是某个阶段把后面的阶段挤出了截止时间。更麻烦的是，应用的 vsync 与合成的 vsync 有相位差，应用按时交帧，合成侧仍可能因为图层或 HWC 没赶上而丢帧。理解这条时间线，才能把用户说的卡翻译成具体的回调与切片。下面按 vsync 来源、五个回调、相位与 FrameTimeline、长帧拆解四段展开。doFrame 的耗时统计要按 vsync id 聚合，同一个 id 下的回调才属于同一帧，跨帧平均会掩盖长帧。统计窗口至少覆盖一次完整交互，才有意义。",
      },
      {
        type: "h",
        text: "vsync 从驱动到 Choreographer",
      },
      {
        type: "p",
        text: "显示驱动在每个刷新周期产生 vsync，SurfaceFlinger 收到后通过 DispSync 一类组件生成两路相位错开的信号：一路给合成，一路通过 DisplayEventReceiver 发给应用。相位差是为了让应用先完成绘制，合成再接手，否则两边会争同一段时间。应用侧的 FrameDisplayEventReceiver 收到信号后把 vsync 时间戳投递到 Choreographer，由它在下一轮消息中执行 doFrame。时间戳来自硬件，不是回调执行的时刻，所以即使主线程晚了几毫秒才开始处理，doFrame 拿到的仍是原来的 vsync 时间。这个区别很重要：用执行时间算延迟会把排队时间重复计入，用 vsync 时间才能还原真实的帧间隔。刷新率切换时，周期与相位都会重算，按固定 16.6 毫秒估算预算在高刷设备上一定失真。DisplayEventReceiver 的注册与 vsync 请求也有成本，频繁开关会带来额外的相位抖动。应用无法直接改 vsync 周期，只能通过窗口的帧率偏好间接影响模式选择。系统在屏幕熄灭或静止时会降低 vsync 频率，应用收到的时间戳间隔也随之变化。",
      },
      {
        type: "h",
        text: "五个回调与共享预算",
      },
      {
        type: "p",
        text: "doFrame 内部按顺序执行五类回调：CALLBACK_INPUT 处理输入事件，CALLBACK_ANIMATION 推进动画，CALLBACK_INSETS_ANIMATION 处理窗口 insets 动画，CALLBACK_TRAVERSAL 执行 measure、layout、draw，CALLBACK_COMMIT 在帧末提交。顺序不是随意的：输入要先被消费，动画才能基于最新状态推进；traversal 必须在动画之后，才能把这一帧的属性变化画出来；commit 放在最后，用于统计与收尾。五者共享同一帧预算，前一个慢了，后面的可用时间就变少，系统不会把截止时间整体后移。这就是为什么一段看似很短的动画回调也会导致掉帧：它挤掉的是 traversal 的时间。回调还可以通过 postFrameCallback 安排在下一帧执行，若回调内部又 post 一次，就形成每帧一次的自驱动循环，必须确保它足够轻。如果 traversal 超时，系统不会把这一帧拆成两帧，而是直接跳过下一个 vsync，表现为一次明显的卡顿。回调内部的异常也会让后续阶段直接跳过。如果一个回调里 post 了下一帧的任务，要确认它不会在每帧都重复创建对象或请求布局。",
      },
      {
        type: "code",
        title: "读取每帧的阶段时间与抓取时间线",
        language: "bash",
        code: "# 每帧的 vsync、各阶段开始与完成时间\nadb shell dumpsys gfxinfo com.demo.app framestats\n\n# 连续抓取，观察 jank 是否集中在特定交互\nadb shell dumpsys gfxinfo com.demo.app reset\n\n# Perfetto 对齐 Choreographer、RenderThread 与合成\nadb shell perfetto -o /data/misc/perfetto-traces/frame.pftrace -t 8s gfx view sched freq\nadb pull /data/misc/perfetto-traces/frame.pftrace",
      },
      {
        type: "h",
        text: "相位、偏移与 FrameTimeline",
      },
      {
        type: "p",
        text: "应用的 vsync 与合成的 vsync 不是同一条线：应用在 app 相位开始绘制，合成在 sf 相位读取 buffer 并 present。如果应用没在合成读取前交帧，这一帧就会被跳过，用户看到的是旧内容多停留一个周期。FrameTimeline 把这两条线画在同一张图上，标出应用的期望提交时间与合成的实际呈现时间，从而区分 app jank 与 sf jank。前者是应用没按时交，后者是合成或显示没赶上。两类问题的责任方完全不同：app jank 要查主线程与渲染线程，sf jank 要查图层数、HWC 回退与显示驱动。判断时还要看刷新率：同样的绝对耗时，在 120Hz 上已经超预算，在 60Hz 上可能仍然合格。用固定的毫秒阈值做监控，跨设备比较时会得出错误结论。可变刷新率下，系统可能根据内容调整周期，监控要记录实际周期，而不是假设固定值。监控里记录 refreshRate 与 jankType，才能区分策略降频与真正的应用掉帧。FrameTimeline 从 Android 12 开始提供，之前只能靠 FrameMetrics 自己拼时间线。",
      },
      {
        type: "table",
        headers: ["回调", "典型工作", "超时的表现"],
        rows: [
          ["CALLBACK_INPUT", "分发并消费输入事件", "点击延迟、输入 ANR 前兆"],
          ["CALLBACK_ANIMATION", "推进属性动画与转场", "动画掉帧、traversal 被挤压"],
          ["CALLBACK_INSETS_ANIMATION", "窗口 insets 动画", "键盘与手势区域跳动"],
          ["CALLBACK_TRAVERSAL", "measure、layout、draw", "整帧超时、跳过 vsync"],
          ["CALLBACK_COMMIT", "帧末提交与统计", "统计偏差，通常不是主因"],
        ],
      },
      {
        type: "h",
        text: "doFrame 长帧的拆解",
      },
      {
        type: "p",
        text: "看到 doFrame 很长，第一步是把它拆成五段，而不是笼统地说主线程卡。framestats 给出 HandleInputStart、AnimationStart、PerformTraversalsStart、DrawStart、SyncQueued 等时间点，能直接算出每段耗时。若输入段长，查 InputEventReceiver 的消费与触摸回调；若动画段长，查动画数量与属性更新；若 traversal 长，查 View 层级、requestLayout 与 onDraw 的分配；若 SyncQueued 之后长，问题已经转到渲染线程。还有一种形态是每段都不长，但回调数量多、每帧都排队，累计超过预算，这时要做的是减少无效回调，而不是优化单个函数。另一种常见原因是同步屏障或主线程消息队列被长任务占住，doFrame 本身还没开始就已经晚了。trace 里还要看 Choreographer 的回调数量与消息队列，长帧常常是多个小任务叠加的结果。若长帧集中在页面切换，优先查动画与布局；集中在滚动，优先查绑定与图片解码。若 trace 里 doFrame 之前有很长一段空闲，说明消息队列才是瓶颈。这时优先查主线程消息与同步屏障。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "vsync 不是定时器",
        text: "把 vsync 当成每 16 毫秒触发一次的定时器，会在高刷设备与可变刷新率场景下全部算错。真正决定截止时间的是当前显示模式、app 与 sf 的相位差，以及合成侧的准备时间。做帧率监控时要记录刷新率与 vsync id，按帧而不是按秒统计；否则平均值会把偶发长帧抹平，恰好漏掉用户最敏感的那几帧。",
      },
    ],
    interview: [
      {
        q: "Choreographer 的五个回调为什么是这个顺序？",
        level: "高频",
        a: "输入要先消费，动画才能基于最新状态推进；traversal 要在动画之后，才能把属性变化画出来；commit 放在最后做提交与统计。五者共享一帧预算，前一阶段超时会直接压缩后面的时间，而不是把截止时间顺延。理解顺序才能判断一段慢代码影响的是哪一帧的哪一段。",
      },
      {
        q: "应用按时交了帧，为什么用户还是觉得卡？",
        level: "高频",
        a: "可能卡在合成侧：应用在 app 相位交了帧，但 SurfaceFlinger 在 sf 相位没来得及合成或 present，用户看到的是旧帧多停留一个周期。也可能是 buffer 排队导致延迟累积，帧率满但跟手性差。要用 FrameTimeline 区分 app jank 与 sf jank，不能只看应用侧的 doFrame。",
      },
      {
        q: "postFrameCallback 的时间戳为什么不能用执行时间代替？",
        level: "进阶",
        a: "时间戳来自 vsync，表示这一帧本应开始的时间；执行时间受消息队列、锁与调度影响，可能晚几毫秒甚至一整帧。用执行时间算帧间隔，会把排队时间重复计入，得出偏大的延迟。要用 vsync 时间与 frameTimeNanos 计算，才能和 FrameTimeline 对齐。",
      },
      {
        q: "高刷设备上，帧预算怎么算？",
        level: "进阶",
        a: "预算等于当前刷新周期的长度，60Hz 约 16.6 毫秒，90Hz 约 11.1 毫秒，120Hz 约 8.3 毫秒，还要扣掉 app 与 sf 的相位差与合成准备时间。可变刷新率下周期还会变化，不能写死常量。监控要按 vsync id 与刷新率分组统计，否则跨模式的数据不可比。",
      },
      {
        q: "doFrame 很长但每段都不长，可能是什么原因？",
        level: "系统",
        a: "常见是回调数量过多或每帧重复排队：每个小动画、每个 postFrameCallback 都占一点时间，累计超过预算。也可能是主线程消息队列被长任务占住，doFrame 开始得晚。还有同步屏障与锁竞争，让各段之间出现空隙。要用 trace 看回调次数与间隙，而不是只看单段耗时。",
      },
      {
        q: "如何设计一个可信的掉帧监控？",
        level: "系统",
        a: "按帧采集 FrameTimeline 或 FrameMetrics，记录 vsync id、刷新率、app 与 sf 的耗时，区分 app jank、sf jank 与 dropped frame。不要只上报平均帧率，要保留分位数与长帧分布；不要跨刷新率混算。采样要有上限，避免监控本身影响性能。最后把 jank 与具体交互、页面、设备型号关联，才能定位到可优化的代码。",
      },
    ],
    quiz: [
      {
        q: "Choreographer 的五个回调中，负责 measure、layout、draw 的是哪一个？",
        options: [
          "CALLBACK_INPUT",
          "CALLBACK_ANIMATION",
          "CALLBACK_TRAVERSAL",
          "CALLBACK_COMMIT",
        ],
        answer: 2,
        explanation:
          "CALLBACK_TRAVERSAL 执行 View 树的测量、布局与绘制。输入、动画与 commit 各有自己的阶段，顺序固定且共享同一帧预算。",
      },
      {
        q: "应用在 app 相位按时交帧，但合成没赶上，这属于什么？",
        options: [
          "app jank",
          "sf jank",
          "输入 ANR",
          "GC 停顿",
        ],
        answer: 1,
        explanation:
          "应用按时提交、合成或显示侧没赶上，属于 sf jank。app jank 是应用自己没在截止时间前完成绘制。两者在 FrameTimeline 上可以区分。",
      },
      {
        q: "关于 vsync 时间戳，下面哪句正确？",
        options: [
          "它就是 doFrame 实际开始执行的时刻",
          "它来自硬件，表示这一帧本应开始的时间",
          "它等于上一帧的完成时间",
          "它只在 60Hz 设备上有效",
        ],
        answer: 1,
        explanation:
          "vsync 时间戳由显示硬件产生，表示帧的起点；doFrame 可能因消息队列与调度晚开始。用执行时间代替会重复计入排队延迟。",
      },
    ],
  },
  {
    id: "input-anr",
    domainId: "framework",
    module: "渲染与输入",
    title: "输入 ANR：5 秒窗口里，事件卡在哪一段",
    subtitle: "InputReader 读设备、InputDispatcher 找窗口、应用主线程消费，任何一段停住都会触发同一句 ANR。",
    minutes: 49,
    difficulty: 3,
    tags: ["InputDispatcher", "InputReader", "input ANR", "InputChannel", "dumpsys input"],
    keyPoints: [
      "InputReader 用 epoll 读 evdev，按设备能力加工事件；InputDispatcher 按焦点与命中测试找目标窗口。",
      "事件通过 InputChannel 的 socket 送到应用，应用在 InputEventReceiver 里消费，主线程忙时事件堆在通道里。",
      "输入 ANR 的超时是 5 秒，判据是事件发出后未在窗口内处理完，不是主线程 5 秒没响应所有事情。",
      "dumpsys input 能看到 dispatcher 的等待队列与连接状态，/data/anr 的 trace 能看到主线程栈。",
      "失败模式是有焦点窗口但点击无响应：先看 ANR reason 的等待对象，再区分主线程阻塞与区域不可命中。",
    ],
    sections: [
      {
        type: "p",
        text: "输入事件从触摸屏到应用要经过三段：InputReader 读设备、InputDispatcher 找窗口、应用主线程消费。任何一段停住超过 5 秒，系统就会判定输入分发超时，弹出 ANR 对话框。这个超时不是主线程无响应 5 秒的泛化描述，而是从 dispatcher 把事件发到某个连接开始计时，直到应用回调 finishInputEvent 为止。因此同一次卡顿，可能表现为点击无反应、滑动丢帧，也可能只在按键事件上触发 ANR。输入还是唯一直接受用户感知驱动的系统服务，延迟比吞吐更重要，队列里多等一帧，用户就会觉得不跟手。理解这三段的分工与计时点，才能把有焦点但点不动的投诉拆成可验证的假设。下面按 Reader 与 Dispatcher、5 秒计时、取证、误判四段展开。输入延迟还受显示延迟影响，触摸到画面变化的端到端时间包括采样、分发、绘制、合成与呈现。Android 10 起手势导航改变了边缘触摸的归属，输入链路又多了一层系统手势判断。端到端延迟的每一段都可能被优化，但只有先定位到具体一段，改动才不会互相抵消。",
      },
      {
        type: "h",
        text: "InputReader 与 InputDispatcher 的分工",
      },
      {
        type: "p",
        text: "InputReader 跑在 system_server 的独立线程，用 epoll 监听 /dev/input 下的设备节点，按设备能力把原始事件加工成带坐标、压力、时间戳的 NotifyMotionArgs 或 NotifyKeyArgs。它不做窗口命中，只负责把事件规范化并按顺序交给 InputDispatcher。Dispatcher 维护焦点窗口、触摸目标与手势状态，按 Z 序与可触摸区域做命中测试，再把事件写进对应窗口的 InputChannel。窗口的连接在窗口添加时建立，焦点变化、窗口移除与 ANR 都会改变连接状态。Reader 与 Dispatcher 之间还有一个队列，设备事件爆发时队列会变长，但真正决定延迟的是 Dispatcher 到应用的这一段。若 Reader 读得慢，所有应用一起卡；若只有某个应用卡，问题通常在它的连接与主线程。Reader 还会处理设备热插拔与校准，设备节点异常时所有应用的输入都会受影响。多块屏幕或外接输入设备还会引入额外的映射与坐标系转换。排查时先确认事件来自哪块屏幕。",
      },
      {
        type: "h",
        text: "5 秒是怎么算出来的",
      },
      {
        type: "p",
        text: "应用侧收到的是 socket 上的事件，InputEventReceiver 在创建它的线程上派发，通常就是主线程。应用处理完必须调用 finishInputEvent，dispatcher 才认为这一批事件完成。计时从事件入队开始，到收到 finish 为止；如果应用在处理前还有一堆消息，事件就排在队列里，5 秒很快被耗尽。dispatcher 的等待队列里能看到 pending 事件与目标连接，ANR reason 会写清楚在等哪个窗口、哪个事件。按键事件还有重复与长按语义，超时判定与触摸不完全一样，但核心都是等 finish。输入 ANR 的 trace 往往显示主线程停在 binder、IO 或锁上，而不是停在输入回调本身，这正是它容易被误判的原因。同一个应用在冷启动、GC 或网络回调期间最容易触发这类 ANR。应用可以在 InputEventReceiver 里做批处理，但批得越久，单次处理的延迟越高。dispatcher 在等待期间会记录事件年龄，超时后把现场写入 ANR 报告，包含目标窗口与未完成的事件。ANR 报告里的 subject 会写明等待的窗口与事件类型，先读 subject 再看栈。subject 与栈不一致时以 subject 为准。",
      },
      {
        type: "code",
        title: "读取输入状态、焦点窗口与 ANR 现场",
        language: "bash",
        code: "# Reader 与 Dispatcher 的状态、等待队列与连接\nadb shell dumpsys input | head -120\n\n# 当前焦点窗口，确认事件应该发给谁\nadb shell dumpsys window | grep -E 'mCurrentFocus|mFocusedApp'\n\n# ANR trace 与 Perfetto 的 input 切片\nadb shell ls -l /data/anr\nadb shell perfetto -o /data/misc/perfetto-traces/input.pftrace -t 6s input sched freq",
      },
      {
        type: "h",
        text: "取证：dumpsys input 与 ANR trace",
      },
      {
        type: "p",
        text: "取证先看 dumpsys input：Input Reader State 里有设备与最近事件，Input Dispatcher State 里有焦点、触摸目标、等待队列与各连接的 status。再看 dumpsys window 的 mCurrentFocus 与 mFocusedApp，确认事件到底发给了谁。ANR 发生后，/data/anr 下的 trace 给出主线程栈，配合 logcat 里的 ANR in 与 reason，可以还原等待对象。Perfetto 的 input 类别能看到 dispatchOnce 与连接上的事件流转，和 sched 对齐后能判断是应用没消费还是 dispatcher 没发。若 trace 里主线程停在 binder 调用，要继续看对端是谁，而不是直接认定 binder 慢。ANR reason 里的 waiting to send 与 waiting for window 是两种不同状态，前者是应用没处理完，后者是窗口连接本身有问题。如果 dumpsys input 显示连接正常但事件迟迟不完成，重点看应用主线程与它的 binder 对端。如果 Reader 的时间戳与事件到达时间差距很大，问题在设备或驱动，不在应用。",
      },
      {
        type: "table",
        headers: ["阶段", "典型卡点", "证据"],
        rows: [
          ["InputReader", "设备节点阻塞、事件加工慢", "Reader 的最近事件时间戳"],
          ["InputDispatcher", "命中测试、焦点切换、连接无响应", "dumpsys input 的等待队列"],
          ["InputChannel", "socket 满、应用未读", "连接 status 与 pending 数"],
          ["应用主线程", "binder、IO、锁、长任务", "/data/anr 的主线程栈"],
        ],
      },
      {
        type: "h",
        text: "误判：不是所有无响应都是主线程卡死",
      },
      {
        type: "p",
        text: "不是所有无响应都是主线程卡死。窗口可能因为 FLAG_NOT_TOUCHABLE、透明区域、被更高 Z 序的 overlay 挡住而不接收触摸，用户看到的是点了没反应，但 dispatcher 根本没把事件发给它。多指手势、分屏与手势导航还会改变命中区域，边缘滑动可能被系统手势截走。另一种情况是应用收到了事件但业务逻辑忽略，比如点击落在不可见 View 上。判断方法是把 dumpsys input 的目标窗口、dumpsys window 的触摸区域与应用的点击日志对照，而不是只看主线程栈。若 dispatcher 队列为空、应用也没有输入回调，问题就在命中测试或窗口属性，不在主线程。若 dumpsys input 的目标窗口与预期一致，再检查 View 树的点击区域与层级。最后还要排除屏幕损坏或触摸固件问题，这类情况在 Reader 侧就能看到异常。系统手势与无障碍服务也会拦截事件，排查时要确认没有辅助功能或悬浮窗在消费触摸。最后用一次简单的点击测试确认端到端链路，避免把业务逻辑问题算成输入问题。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "主线程栈在等 binder，不等于 binder 慢",
        text: "输入 ANR 的 trace 里，主线程经常停在一次同步 binder 调用上。这只说明它在等对端，不能说明 binder 本身是瓶颈。要继续看对端进程是否在 GC、是否被调度饿死、是否在等同一把锁。把 binder 当替罪羊，会漏掉真正的长任务；反过来，对端确实慢时，优化应用侧的输入回调也没有用。",
      },
    ],
    interview: [
      {
        q: "输入事件从设备到应用经过哪几段？",
        level: "高频",
        a: "InputReader 用 epoll 读 evdev，把原始事件加工成 NotifyMotionArgs 或 NotifyKeyArgs；InputDispatcher 按焦点、Z 序与可触摸区域做命中测试，写入目标窗口的 InputChannel；应用在主线程的 InputEventReceiver 里消费，处理完调用 finishInputEvent 通知 dispatcher。任何一段阻塞都会累积延迟。",
      },
      {
        q: "输入 ANR 的 5 秒从什么时候开始算？",
        level: "高频",
        a: "从 dispatcher 把事件交给目标连接开始，到应用回调 finishInputEvent 为止。它不是主线程整体无响应的时长，也不包括应用在队列里等待之前的时间。按键、触摸与手势的超时判定略有差异，但都以事件完成消费为终点。超时后系统会抓取现场并弹出 ANR。",
      },
      {
        q: "窗口有焦点、点击却没反应，可能有哪些原因？",
        level: "进阶",
        a: "可能是窗口不可触摸、被 overlay 覆盖、触摸区域被裁剪，或者 dispatcher 把事件发给了另一个窗口。也可能是应用收到了事件但业务逻辑没处理。先看 dumpsys input 的目标连接与 dumpsys window 的焦点和触摸区域，再看应用是否有输入回调；主线程栈只能解释其中一类。",
      },
      {
        q: "dumpsys input 里哪些字段最值得看？",
        level: "进阶",
        a: "Input Dispatcher State 里的焦点窗口、触摸目标、等待队列与各连接的 status，能看出事件发给了谁、卡在哪个连接；Input Reader State 的最近事件时间戳能判断设备侧是否正常。再配合 dumpsys window 的 mCurrentFocus 与触摸区域，可以区分分发问题与命中问题。字段很多，先看焦点与 pending 事件。",
      },
      {
        q: "主线程等 binder 导致的输入 ANR，怎么继续定位？",
        level: "系统",
        a: "从 trace 里找到 binder 调用的对端接口，再抓对端进程的 trace 与调度状态，看它是否在 GC、等锁、被低优先级饿死，或者在处理一个长任务。若是系统服务，查它的 binder 线程池是否被占满；若是应用内另一个进程，查它的主线程。只有确认对端确实慢，才谈优化调用链；否则要回到本进程找阻塞点。",
      },
      {
        q: "如何系统性降低输入延迟？",
        level: "系统",
        a: "先减主线程的长任务与同步 binder，避免在输入回调里做 IO 或等锁；再减渲染侧排队，控制 buffer 数量与帧时间；最后看窗口属性与命中区域，避免不可触摸或过度覆盖。系统侧可以调 dispatcher 的批处理与 vsync 相位，但应用能控制的主要是主线程。用 Perfetto 对齐 input、gfx 与 sched，才能确认优化是否真的缩短了端到端延迟。",
      },
    ],
    quiz: [
      {
        q: "InputDispatcher 的主要职责是什么？",
        options: [
          "从 evdev 读取原始事件",
          "按焦点与命中测试把事件分发到目标窗口",
          "执行应用的输入回调",
          "合成所有窗口的图层",
        ],
        answer: 1,
        explanation:
          "Reader 负责读设备并加工事件，Dispatcher 负责命中测试与分发，应用负责消费。图层合成属于 SurfaceFlinger。",
      },
      {
        q: "输入 ANR 的计时终点是什么？",
        options: [
          "事件写入 InputChannel 的时刻",
          "应用调用 finishInputEvent 的时刻",
          "下一帧 vsync 到来的时刻",
          "ANR 对话框弹出的时刻",
        ],
        answer: 1,
        explanation:
          "dispatcher 等的是应用完成消费的回执，即 finishInputEvent。写入通道只是开始，帧与对话框都不是计时终点。",
      },
      {
        q: "点击无反应，但主线程栈空闲，最可能是什么问题？",
        options: [
          "GC 停顿",
          "命中测试或窗口不可触摸，事件没有发给该窗口",
          "binder 线程池耗尽",
          "CPU 降频",
        ],
        answer: 1,
        explanation:
          "主线程空闲说明它没收到需要处理的事件。窗口不可触摸、被覆盖或命中区域不对，都会让 dispatcher 把事件发给别处或丢弃。",
      },
    ],
  },
  {
    id: "display-pipeline",
    domainId: "framework",
    module: "渲染与输入",
    title: "显示管线：从 DisplayMode 到 HWC 的一次模式切换",
    subtitle: "分辨率、刷新率与 dataspace 在 DisplayManager、SurfaceFlinger 与 HWC 之间如何协商。",
    minutes: 45,
    difficulty: 3,
    tags: ["DisplayManager", "DisplayMode", "HWC", "刷新率", "SurfaceFlinger"],
    keyPoints: [
      "DisplayManagerService 维护逻辑显示器与物理设备，应用看到的是 LogicalDisplay，模式来自 DisplayMode。",
      "模式切换要走 SurfaceFlinger 事务与 HWC 的 validate 与 present，切换期间可能出现一帧黑或旧模式残留。",
      "刷新率不是单一全局值：应用用 preferredRefreshRate 或 setFrameRate 表达意愿，最终由策略与 HWC 决定。",
      "分辨率与密度解耦，切分辨率不等于改 density；dataspace 与 HDR 让同一模式也有不同像素解释。",
      "失败模式是切完黑屏、帧率被钉在 60、外接屏热插拔后图层错位，取证看 dumpsys display 与 SurfaceFlinger。",
    ],
    sections: [
      {
        type: "p",
        text: "显示管线常被简化成一块屏幕加一个分辨率，但系统里它至少有三层对象：DisplayManagerService 管理的物理设备与逻辑显示器、SurfaceFlinger 管理的图层与合成、HWC 管理的显示控制器与模式。应用拿到的 Display 只是逻辑视图，真正决定像素怎么输出的是模式、dataspace 与合成路径。模式切换看似只是改一个 id，实际要走事务提交、HWC validate、present 与可能的 blank，任何一步超时都会表现成一帧黑或画面错位。刷新率更复杂：它既受应用投票影响，也受系统策略、触摸 boost 与热管理约束，最终值不一定等于请求值。理解对象模型与切换路径，才能把黑屏、锁 60、外接屏异常拆成不同层的问题。下面按对象模型、切换路径、帧率投票、取证四段展开。显示管线的每一次变更都会向下游传播，应用看到的配置、Surface 的尺寸与合成器的模式必须一致。任何一层滞后都会表现为黑屏、错位或帧率异常。",
      },
      {
        type: "h",
        text: "DisplayManager 的对象模型",
      },
      {
        type: "p",
        text: "DisplayManagerService 在 system_server 里维护 DisplayDevice、LogicalDisplay 与 DisplayAdapter。物理设备由 LocalDisplayAdapter 或外接适配器枚举，每个设备带一组 DisplayMode，包含分辨率、刷新率与模式 id；逻辑显示器把设备映射成应用可见的 Display，并附带 DisplayInfo 里的 app 宽高、密度与旋转。WindowManager 为每个逻辑显示器建 DisplayContent，窗口与层级挂在上面。应用通过 DisplayManager 或 Context.getDisplay 拿到逻辑显示器，读到的 mode 是当前生效值，不是它请求的值。分辨率与密度是解耦的：切到 1080p 只改变像素数量，density 仍由配置决定，所以界面元素不会等比缩小。HDR 与广色域再叠一层 dataspace，同一分辨率下像素的解释也可能不同。DisplayInfo 的 app 宽高由兼容模式与裁剪决定，和物理分辨率不是一回事。DisplayInfo 里的 app 宽高与真实分辨率可能不同，兼容模式会在中间做缩放，这也是画面不清晰的常见原因。逻辑显示器的数量会随投屏与虚拟显示变化，应用不应假设只有一个 Display。",
      },
      {
        type: "h",
        text: "模式切换的路径与代价",
      },
      {
        type: "p",
        text: "切换模式有两条路径：应用或系统设置 preferredDisplayModeId，或通过 DisplayManager 的用户偏好接口提交。请求进入 DisplayManagerService 后，SurfaceFlinger 收到新的配置，调用 HWC 的 validate 与 setActiveConfig，必要时先 blank 再 unblank。支持 seamless 的设备会走 setActiveConfigWithConstraints，用约束描述切换窗口，避免黑屏；不支持的设备只能接受一次可见的闪烁。切换期间图层的位置与缓冲尺寸要重算，应用可能收到配置变更并重建 Surface，处理不当会黑一帧或闪一下。外接屏的热插拔还会触发显示设备的增删与图层迁移，旧 Surface 的 buffer 需要重新分配。模式切换的代价不只是黑屏，还包括 GPU 与显示控制器的重新同步，以及应用侧的重建成本。模式切换还会触发配置变更，Activity 可能重建，Surface 的 buffer 尺寸要重新协商，处理不当会闪黑。切换前最好先确认目标模式在支持列表里，盲目设置一个不存在的 id 只会被忽略。Android 12 起提供用户偏好显示模式的接口，但最终仍受策略约束。",
      },
      {
        type: "code",
        title: "查看显示模式、刷新率与合成状态",
        language: "bash",
        code: "# 逻辑显示器的信息、模式与当前刷新率\nadb shell dumpsys display | grep -E 'mDisplayId|DisplayMode|refreshRate|mActiveMode'\n\n# SurfaceFlinger 侧的活动模式与图层\nadb shell dumpsys SurfaceFlinger | grep -E 'activeMode|Display|refresh'\n\n# 外接屏与热插拔状态\nadb shell dumpsys display | grep -i -A4 external",
      },
      {
        type: "h",
        text: "刷新率、帧率投票与策略",
      },
      {
        type: "p",
        text: "刷新率不是一个全局开关。应用可以在窗口上声明 preferredRefreshRate，或在绘制时调用 Surface.setFrameRate 表达帧率意愿；SurfaceFlinger 汇总各图层的投票，再结合触摸 boost、视频模式、系统设置与热管理决定最终模式。投票只是意愿，不是命令：没有匹配的模式、HWC 不支持无缝切换、或策略要求省电时，请求会被忽略。高刷设备通常有多个模式，系统可能在 60、90、120 之间切换，切换本身有成本，所以策略会尽量保持稳定而不是频繁跳变。应用侧能做的是让帧率意愿与内容匹配，避免在静态页面持续请求高刷，也避免在游戏里被系统降频。判断实际生效值要看 dumpsys 的 active mode，而不是看请求值或设置界面的开关。帧率投票按图层汇总，视频层、游戏层与普通 UI 的意愿可能冲突，策略要选一个折中值。系统还可能因为省电或温度限制临时锁定模式，日志里通常没有应用可见的错误。投票冲突时系统通常优先保证前台应用的体验，但也会被省电策略覆盖。",
      },
      {
        type: "table",
        headers: ["对象", "职责", "观察点"],
        rows: [
          ["DisplayDevice", "物理显示设备与模式列表", "dumpsys display 的设备段"],
          ["LogicalDisplay", "应用可见的 Display 与 DisplayInfo", "mDisplayId、app 宽高、密度"],
          ["DisplayMode", "分辨率、刷新率与模式 id", "activeMode 与支持的列表"],
          ["HWC", "显示控制器配置与 present", "合成日志与 present fence"],
          ["Dataspace", "色彩空间与传输函数", "偏色、过曝与 HDR 回退"],
        ],
      },
      {
        type: "h",
        text: "黑屏与错位的取证",
      },
      {
        type: "p",
        text: "切完模式黑屏，先分清是「没有新帧」还是「有新帧但没显示」。dumpsys display 确认 active mode 是否真的变了，dumpsys SurfaceFlinger 看图层是否还在、合成是否回退到 client。若 HWC 在 setActiveConfig 时超时，日志里会有超时或 validate 失败，表现是显示控制器没有切过去，而 framework 以为切成功了。外接屏错位多与逻辑显示器的尺寸、旋转和图层迁移有关，检查 DisplayInfo 与窗口的兼容模式。还有一种情况是应用在配置变更后没有重建 Surface，buffer 尺寸仍旧，画面被拉伸或裁切。取证时把模式、图层尺寸与应用收到的配置变更日志对齐，比反复重启设备更有效。若只有某个应用黑屏，优先怀疑它的 Surface 生命周期，而不是整条显示管线。如果只有外接屏异常，先看热插拔事件与 DisplayDevice 的状态，再检查应用的配置变更处理。显示问题往往需要连续抓取切换前后的状态，单次 dumpsys 只能看到切换后的结果。Perfetto 的 gfx 与 power 类别能把模式切换、vsync 与 present 对齐。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "高刷不是设了就有",
        text: "preferredRefreshRate 与 setFrameRate 都是投票，最终模式由 SurfaceFlinger 的策略、HWC 能力与热管理共同决定。设备可能只在触摸时升到 120Hz，静态页面回落到 60Hz。判断实际刷新率要看 dumpsys 的 active mode 与 FrameTimeline 的 vsync 周期，不要用设置界面的开关或请求值代替。请求值与实际值之间的差距，正是策略与硬件能力的可见部分。",
      },
    ],
    interview: [
      {
        q: "DisplayDevice、LogicalDisplay 与 Display 的关系是什么？",
        level: "高频",
        a: "DisplayDevice 代表物理或虚拟显示设备及其模式列表；LogicalDisplay 把设备映射成应用可见的显示单元，带 DisplayInfo 与显示状态；应用拿到的 Display 是逻辑显示器的句柄。一个逻辑显示器通常对应一个设备，但也可能镜像或虚拟化。WindowManager 为每个逻辑显示器建 DisplayContent 来承载窗口。",
      },
      {
        q: "模式切换为什么可能黑一帧？",
        level: "高频",
        a: "切换要重新配置显示控制器，非 seamless 路径需要 blank 再 unblank，期间没有有效画面；支持 seamless 的设备用 setActiveConfigWithConstraints 在垂直消隐期切换，才能避免可见闪烁。此外图层 buffer 尺寸变化、应用重建 Surface 也可能造成短暂空白。黑一帧是路径与硬件能力的结果，不一定是应用 bug。",
      },
      {
        q: "preferredRefreshRate 为什么经常不生效？",
        level: "进阶",
        a: "它只是窗口的意愿，SurfaceFlinger 要汇总所有图层投票，再受系统策略、当前模式列表、HWC 无缝切换能力与热管理约束。静态页面、省电模式或没有匹配模式时都会回落。要确认实际值，看 dumpsys 的 active mode 与 vsync 周期，而不是请求值。",
      },
      {
        q: "分辨率与密度为什么要解耦？",
        level: "进阶",
        a: "分辨率描述像素数量，密度描述 dp 与像素的换算，二者服务不同目的。切分辨率可以降低 GPU 负载或适配显示设备，但不应该让界面元素按比例缩小，所以 density 由配置单独决定。应用按 dp 布局，系统按 density 换算，分辨率变化只影响清晰度与性能，不改变布局比例。",
      },
      {
        q: "外接屏热插拔后图层错位，怎么定位？",
        level: "系统",
        a: "先看 dumpsys display 的设备与逻辑显示器是否已更新，再看新 DisplayContent 的尺寸、旋转与兼容模式。图层错位常因为旧 Surface 的 buffer 尺寸未更新，或窗口被迁移到新显示器时没有重新布局。检查应用的配置变更回调与 Surface 重建日志，确认它是否收到了新的 DisplayInfo。若只有镜像模式异常，还要看镜像源与目标的分辨率映射。",
      },
      {
        q: "如何设计一个多刷新率下的流畅性测试？",
        level: "系统",
        a: "按刷新率分组采集 FrameTimeline，记录 vsync 周期、app 与 sf 耗时、丢帧类型，不要跨模式混算。测试要覆盖静态、滚动、视频与游戏四类场景，因为策略对不同场景的升频行为不同。还要覆盖模式切换瞬间与触摸 boost 退出后的回落。最后把结果与实际 active mode 关联，避免把策略降频误判成应用性能回归。",
      },
    ],
    quiz: [
      {
        q: "应用通过 DisplayManager 拿到的 Display 对应哪一层对象？",
        options: [
          "物理显示设备",
          "逻辑显示器",
          "HWC 的显示控制器",
          "SurfaceFlinger 的 Layer",
        ],
        answer: 1,
        explanation:
          "应用看到的是 LogicalDisplay，物理设备由 DisplayDevice 表示，HWC 与 Layer 属于更底层的合成与显示控制。",
      },
      {
        q: "支持 seamless 切换的设备，模式切换通常依赖什么？",
        options: [
          "先 blank 再 unblank",
          "setActiveConfigWithConstraints 在消隐期切换",
          "重启 SurfaceFlinger",
          "强制应用重建 Activity",
        ],
        answer: 1,
        explanation:
          "seamless 路径用约束描述切换窗口，在垂直消隐期完成配置切换，避免可见黑屏。blank 与 unblank 是非 seamless 路径的兜底。",
      },
      {
        q: "preferredRefreshRate 的本质是什么？",
        options: [
          "强制设置显示模式",
          "应用表达的帧率意愿，最终由系统策略决定",
          "修改屏幕物理刷新率",
          "关闭 vsync",
        ],
        answer: 1,
        explanation:
          "它是窗口的偏好，SurfaceFlinger 汇总投票后结合策略与 HWC 能力决定实际模式。它不是命令，也不会改变硬件的物理上限。",
      },
    ],
  },
  {
    id: "art-heap-gc",
    domainId: "framework",
    module: "运行时与安全",
    title: "ART 堆与 GC：一次分配如何走到 stop-the-world",
    subtitle: "RegionSpace、TLAB、GC 原因与暂停时间，决定一次卡顿是分配太快还是堆布局不合身。",
    minutes: 52,
    difficulty: 3,
    tags: ["ART heap", "RegionSpace", "TLAB", "Concurrent Copying", "GC pause"],
    keyPoints: [
      "ART 堆按空间划分：image、zygote、main、large object 与 region space，不同空间用不同分配与回收策略。",
      "分配先走线程本地缓冲，用尽才向堆申请；TLAB 大小与对齐会放大或缩小分配开销。",
      "TLAB 用尽后进入慢路径，分配失败会触发 GC，不同 GC 原因的暂停行为不同。",
      "并发复制把标记与复制放在并发阶段，但根扫描与部分阶段仍会 stop-the-world。",
      "失败模式是抖动与 OOM：看 dumpsys meminfo 的 heap 与 Perfetto 的 GC 切片，区分泄漏、峰值与碎片。",
    ],
    sections: [
      {
        type: "p",
        text: "ART 的堆不是一个连续数组，而是按用途切成多个空间：启动镜像、zygote 共享区、应用主分配区、大对象区与不移动区。对象分配先在线程本地缓冲里做 bump pointer，空间不够才进入慢路径，慢路径可能触发一次 GC。GC 的暂停时间取决于收集器、堆布局与当时的分配速率，而不是单纯看堆有多大。很多卡顿报告说内存不高却频繁 GC，根因是分配速率太高或大对象反复创建。另一些 OOM 发生在 Java 堆看起来正常的时候，因为 native、bitmap 或虚拟地址空间先耗尽。要解释这些现象，得把空间、分配路径、GC 类型与取证分开看。堆布局还影响碎片：复制式回收能压缩，但复制本身要预留空间。下面按堆布局、TLAB、GC 类型与暂停、抖动与 OOM 四段展开。堆的增长曲线比瞬时值更有信息量，缓慢上升与阶梯上升对应不同的泄漏形态。堆的大小只是结果，分配速率与对象存活时间才决定 GC 的频率与暂停。先量速率再谈调参。",
      },
      {
        type: "h",
        text: "堆的空间布局",
      },
      {
        type: "p",
        text: "ImageSpace 存放开机镜像里的预加载类与对象，ZygoteSpace 是 fork 前创建的共享区，两者基本只读，GC 不会去搬它们。应用对象分配在 main space：64 位上是 RegionSpace，按固定大小的 region 管理，支持并发复制；32 位上是 RosAlloc 或 dlMalloc 一类分配器，回收策略不同。大对象直接进 LargeObjectSpace，避免复制成本，也避免在 region 里留下大洞。NonMovingSpace 存放不能移动的对象，供需要稳定地址的运行时结构使用。每个空间有自己的锁与分配路径，GC 要按空间类型决定扫描与复制方式。理解这一点，才能解释为什么同样大小的对象，放在 LOS 与 main space 的回收代价完全不同。堆参数可以通过 -Xmx 与 -Xms 调整，但应用侧只能用 largeHeap 申请更大的上限。空间之间的对象引用会跨越回收边界，跨空间引用多的堆，GC 的扫描成本更高。LOS 的回收需要扫描整块大对象，频繁创建大数组会把暂停推高。",
      },
      {
        type: "h",
        text: "分配路径与 TLAB",
      },
      {
        type: "p",
        text: "每个线程有一块 TLAB，分配时只需要把指针向前推，几乎不碰锁。TLAB 的大小由运行时根据线程分配速率与 GC 历史动态调整，太小会频繁进入慢路径，太大则浪费空间并拉长 GC 的扫描范围。指针推到边界后，线程走慢路径：申请新的 TLAB、或直接在共享空间分配，这一步要拿锁，也可能触发 GC。大对象绕过 TLAB 直接进 LOS，但分配本身仍要加锁与记账。分配速率高时，慢路径比例上升，GC 触发更频繁，形成「越卡越分配、越分配越卡」的循环。TLAB 还会影响缓存局部性：同一线程创建的对象在内存上连续，遍历更快。排查分配问题不能只看堆大小，要看单位时间的分配量与慢路径次数；这两项在 Perfetto 的 dalvik 切片与 GC 日志里都能找到线索。分配慢路径还会触发线程挂起与 safepoint，频繁进入慢路径会让应用整体变慢而不是只卡一帧。慢路径的锁竞争还会让多线程分配互相拖慢，形成与 CPU 数量无关的瓶颈。降低分配速率比调大堆更有效。",
      },
      {
        type: "h",
        text: "GC 类型、原因与暂停",
      },
      {
        type: "p",
        text: "ART 有几种收集器：并发复制 CC、并发标记清除 CMS 与标记清除 MS，64 位设备默认 CC。GC 类型分 sticky、partial 与 full，分别对应只回收最近分配的区域、回收部分空间与全堆回收。触发原因也分很多种：分配失败、后台内存压力、显式调用、OOM 前的最后一次尝试、以及为压缩碎片而做的全量回收。CC 把标记与复制放在并发阶段，靠读屏障保证 mutator 读到转发后的地址，但根扫描、部分复制与引用处理仍要短暂停。分代 CC 把新生代与老年代分开，短命对象在小范围回收，降低复制量。Android 14 起引入 userfaultfd GC，用缺页机制处理并发复制中的访问，进一步压缩暂停窗口。不同原因的暂停行为差异很大，不能用一个平均暂停时间概括。GC 日志里的 cause 与 pause 要成对看，只有 pause 没有 cause，无法判断是分配压力还是系统回收。如果 GC 集中在某个页面，先看该页面的图片与列表是否在循环里创建临时对象。",
      },
      {
        type: "code",
        title: "查看堆构成、抓取堆转储与 GC 切片",
        language: "bash",
        code: "# Java、Native、Code、Stack、Graphics 各自的占用\nadb shell dumpsys meminfo com.demo.app\n\n# 抓 Java 堆转储，离线用 MAT 或 Perfetto 分析\nadb shell am dumpheap com.demo.app /data/local/tmp/java.hprof\nadb pull /data/local/tmp/java.hprof\n\n# Perfetto 的 dalvik 类别能看到 GC 与编译切片\nadb shell perfetto -o /data/misc/perfetto-traces/gc.pftrace -t 10s dalvik sched freq",
      },
      {
        type: "table",
        headers: ["空间", "内容", "回收方式"],
        rows: [
          ["ImageSpace", "启动镜像与预加载类", "基本不回收"],
          ["ZygoteSpace", "fork 前创建的共享对象", "随 zygote 生命周期"],
          ["RegionSpace", "应用主分配区", "并发复制，按 region 回收"],
          ["LargeObjectSpace", "大数组与大对象", "标记清除，避免复制"],
        ],
      },
      {
        type: "h",
        text: "抖动与 OOM 的取证",
      },
      {
        type: "p",
        text: "先看 dumpsys meminfo：Java Heap 接近上限且 GC 频繁，说明是分配压力；Native Heap 或 Graphics 持续增长而 Java 堆正常，说明问题在 native 分配或 Bitmap；Code 段增长可能与 JIT 或 dexopt 有关；Stack 与线程数异常则要查线程泄漏。再看 GC 切片的时间分布：暂停是否集中在某类操作、是否与页面切换或图片加载同步。抓 heap dump 要找「本该断开却仍被引用的路径」，静态集合、未注销的监听器、非静态内部类、线程池里的长任务都是常见 root。Perfetto 的 heapprofd 可以采样式分析 native 分配，不需要暂停整个进程。OOM 还要区分是 Java 堆上限、虚拟地址空间、fd 耗尽还是线程数超限，四类问题的修复方向完全不同。heap dump 会暂停应用，线上抓取要限流并避开高峰，优先用采样 profiler 定位分配热点。如果堆转储很大，先按类聚合再看引用链，避免在细节里迷路。如果 Native Heap 与 Graphics 同步增长，优先排查 Bitmap 与解码器缓存。再对比 heap dump 里的类分布。并结合分配热点定位来源。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "Java 堆正常也可能被 OOM 杀",
        text: "Bitmap、解码器、JNI 分配与线程栈都不计入 Java 堆，但它们同样消耗进程内存。看到 Java 堆很低却被杀，先查 Native Heap、Graphics 与 VmSize，再查线程与 fd 数量。把 OOM 一律当成对象泄漏，会在错误的方向上加缓存清理，甚至让问题更糟。",
      },
    ],
    interview: [
      {
        q: "ART 的堆为什么要分这么多空间？",
        level: "高频",
        a: "不同对象的生命周期与访问模式不同：镜像与 zygote 区基本只读，可以共享且不回收；应用对象需要频繁分配与压缩，放在 RegionSpace 用复制式回收；大对象复制成本高，放 LOS 用标记清除；不能移动的对象放 NonMovingSpace。分空间让 GC 只处理需要处理的部分，降低暂停与复制量，也让 fork 共享更高效。",
      },
      {
        q: "TLAB 解决了什么问题？它太大或太小会怎样？",
        level: "高频",
        a: "TLAB 让线程在本地指针上做 bump 分配，避免每次 new 都抢堆锁，提升分配速度与缓存局部性。太小会频繁进入慢路径，增加锁竞争与 GC 触发；太大会浪费内存，并让 GC 扫描范围变大。运行时会根据分配速率动态调整大小，所以同一应用在不同阶段的 TLAB 行为可能不同。",
      },
      {
        q: "并发复制 GC 为什么还需要 stop-the-world？",
        level: "进阶",
        a: "并发阶段处理大部分标记与复制，但根扫描、部分引用处理与转发指针的建立需要一致性视图，必须在暂停中完成。读屏障保证 mutator 访问对象时能拿到转发后的地址，但屏障本身有开销。分代与 LOS 降低了复制量，userfaultfd 进一步把部分工作移到缺页处理。暂停很短，但不为零。",
      },
      {
        q: "GC 原因有哪些？为什么原因重要？",
        level: "进阶",
        a: "常见原因包括分配失败、后台内存压力、显式调用、OOM 前尝试与碎片压缩。不同原因对应不同收集器与回收范围：分配失败多为局部或 sticky，后台压力可能触发 full，OOM 前会尽量回收所有可回收空间。原因决定了暂停长度与是否影响前台，因此看 GC 日志要先看 cause，而不是只看总次数。",
      },
      {
        q: "内存不高却频繁 GC，怎么定位？",
        level: "系统",
        a: "先算分配速率：单位时间分配了多少、慢路径比例多高，再看 GC 切片是否集中在某个页面或操作。常见原因是循环里创建临时对象、字符串拼接、图片解码产生大对象、或缓存没有上限。用 Allocation Tracker 或 heapprofd 找到热点分配点，再改成复用或对象池。堆不大但分配快，同样会把 CPU 耗在 GC 上。",
      },
      {
        q: "OOM 有哪几类？分别怎么确认？",
        level: "系统",
        a: "Java 堆 OOM 看 meminfo 的 Java Heap 与 GC 频率；native OOM 看 Native Heap、Graphics 与 VmSize；虚拟地址空间耗尽常见于大量线程栈或 mmap；fd 耗尽看 /proc 下的 fd 数量与打开失败日志。线程数超限也会抛 OOM，但堆完全正常。确认类型后再谈泄漏或上限调整，否则容易把 native 问题当成 Java 泄漏。",
      },
    ],
    quiz: [
      {
        q: "64 位 ART 上，应用对象主要分配在哪个空间？",
        options: ["ImageSpace", "ZygoteSpace", "RegionSpace", "LargeObjectSpace"],
        answer: 2,
        explanation:
          "64 位设备的 main space 是 RegionSpace，按 region 管理并支持并发复制。ImageSpace 与 ZygoteSpace 存放预加载与共享对象，LOS 存大对象。",
      },
      {
        q: "TLAB 用尽后，分配会进入哪里？",
        options: [
          "直接抛 OutOfMemoryError",
          "慢路径，可能申请新 TLAB 或触发 GC",
          "自动转到 LargeObjectSpace",
          "转到 ZygoteSpace",
        ],
        answer: 1,
        explanation:
          "TLAB 边界用尽后走慢路径，申请新缓冲或在共享空间分配，必要时触发 GC。大对象本来就直接进 LOS，不是 TLAB 用尽的结果。",
      },
      {
        q: "并发复制 GC 仍然需要暂停的阶段是？",
        options: [
          "所有标记与复制阶段",
          "根扫描与需要一致性视图的阶段",
          "应用启动阶段",
          "只有 OOM 前",
        ],
        answer: 1,
        explanation:
          "并发阶段处理大部分工作，但根扫描与部分引用处理需要暂停。读屏障让 mutator 能安全访问转发后的对象，减少但不消除暂停。",
      },
    ],
  },
  {
    id: "art-jit-codecache",
    domainId: "framework",
    module: "运行时与安全",
    title: "ART JIT 与 code cache：热点代码住哪儿",
    subtitle: "解释器计数、JIT 编译、ProfileSaver 落盘，再交给 dex2oat 做 AOT，这条链决定冷启动与稳定态。",
    minutes: 50,
    difficulty: 3,
    tags: ["ART JIT", "code cache", "ProfileSaver", "speed-profile", "Baseline Profile"],
    keyPoints: [
      "ART 先解释执行并收集热点，方法调用与回边计数触发 JIT，产物放进 code cache。",
      "code cache 有上限，满了会停止编译甚至回收代码，表现为越跑越慢而不是崩溃。",
      "ProfileSaver 把热点方法写入 primary.prof，dex2oat 按 speed-profile 只编译热点。",
      "Baseline Profile 把热点列表随 APK 分发，首次安装就能拿到接近 AOT 的启动路径。",
      "失败模式是启动慢但代码没改：查 dexopt 状态、profile 是否存在、code cache 是否被回收。",
    ],
    sections: [
      {
        type: "p",
        text: "ART 执行代码有三条路径：解释器、JIT 编译后的机器码、dex2oat 提前编译的 oat。应用刚安装时大多走解释器，方法被反复调用后计数达到阈值，JIT 把它编译成机器码放进 code cache，后续调用直接跳到机器码。运行一段时间后，ProfileSaver 把热点方法写入 profile 文件，系统在空闲时用 dex2oat 按 speed-profile 做 AOT，下次启动就能直接跑 oat。这条链决定了两件事：首次启动为什么慢，以及用久了为什么有时反而变慢。前者是解释执行与 JIT 预热的成本，后者可能是 code cache 满了、profile 失效或 dexopt 被跳过。理解三者的关系，才能把启动优化做在正确的层，而不是盲目加预加载。下面按解释与 JIT、code cache、profile 与 AOT、取证四段展开。编译链的每一层都有自己的失效条件，理解它们才能解释同一版本在不同设备上启动差很多。预加载只解决类加载，不解决执行速度。JIT 从 Android 7.0 引入，和 profile 引导的 AOT 配合，改变了此前只靠安装期 AOT 的模型。启动阶段的热点往往集中在少数几个类，定位它们比整体加预加载更有效。",
      },
      {
        type: "h",
        text: "解释器、JIT 与热点判定",
      },
      {
        type: "p",
        text: "解释器逐条执行 dex 指令，同时在方法头与循环回边维护计数；计数超过阈值就标记为热点，交给 JIT 编译线程。JIT 编译发生在后台线程，编译完成后把入口替换成机器码，正在执行的方法可以走栈上替换，不必等它返回。热点判定不只看调用次数，还看循环回边与内联缓存的状态，所以一个只调用一次但内部循环很多的方法也会被编译。JIT 的产物与具体的类加载器、dex 版本绑定，类被重新加载或 dex 变化后，旧代码失效。JIT 编译本身要花时间与内存，冷启动阶段大量方法同时变热，会把 CPU 与 code cache 一起推高。调试包通常关闭部分优化或使用不同的编译过滤器，所以用 debug 包测出的启动与线上差异很大。JIT 线程本身也占 CPU，冷启动时它可能与主线程争抢同一个核心。JIT 编译的机器码与解释器共享同一套调用约定，入口替换要保证正在执行的栈帧安全。内联缓存会记录调用点的实际类型，类型越稳定，JIT 生成的分支越少、执行越快。但类型多变时，内联缓存退化成查表，JIT 收益会下降。",
      },
      {
        type: "h",
        text: "code cache 的容量与回收",
      },
      {
        type: "p",
        text: "code cache 是一块可执行内存，存放 JIT 生成的机器码、内联缓存与相关的元数据。它有容量上限，达到上限后 JIT 会停止编译新方法，或者回收一部分不常用的代码，表现为应用「越用越慢」而不是崩溃。回收不是无损的：被回收的方法要回到解释执行，再次变热还要重新编译，如果工作集大于 code cache，就会来回抖动。code cache 还受内存压力影响，系统可能主动清理，后台应用被压缩时更明显。查看 code cache 的占用要看 dumpsys meminfo 的 Code 段与 Perfetto 的 JIT 切片，而不是只看 Java 堆。优化方向是减少动态生成代码、避免无界的热点方法数量，以及让常用路径尽早进入 profile 获得 AOT。code cache 的回收还与后台优先级有关，前台应用更不容易被回收，后台应用可能被整体清理。如果应用大量使用反射与动态代理，生成的方法数会迅速膨胀，code cache 更容易见底。这时要优先减少动态生成，而不是盲目加大上限。这通常比换设备更能缓解。",
      },
      {
        type: "h",
        text: "ProfileSaver 与 speed-profile",
      },
      {
        type: "p",
        text: "ProfileSaver 在后台周期性收集 JIT 的 profile 信息，合并后写入 /data/misc/profiles/cur/0/包名/primary.prof。系统在空闲、充电等条件下运行 bg-dexopt-job，用 profman 合并 profile，再调用 dex2oat 按 speed-profile 编译热点方法。speed-profile 只编译 profile 覆盖的方法，安装快、包体小，未覆盖的路径仍然走 JIT 与解释器。Baseline Profile 把一份经过测试的热点列表随 APK 分发，安装时就写入 profile 目录，让首次启动也能命中 AOT。Cloud Profile 则由商店下发聚合后的热点。三者解决的是同一个问题：在「安装速度、包体、启动速度」之间找平衡。profile 是数据不是配置，代码重构后旧 profile 可能指向不存在的方法，效果自然消失。profile 里记录的是方法签名与热度，混淆或方法内联会改变匹配结果。profile 的合并有版本与时间窗口，过旧的样本会被丢弃，所以长期不用的应用 profile 可能已经失效。profile 目录的权限与 SELinux 标签也会影响写入，写失败时 profile 会一直为空。",
      },
      {
        type: "code",
        title: "查看 dexopt 状态、触发编译与清理 profile",
        language: "bash",
        code: "# 当前包的 dexopt 状态、原因与产物位置\nadb shell dumpsys package com.demo.app | grep -A 8 'Dexopt state'\n\n# 按 speed-profile 重新编译，或回到解释执行做对照\nadb shell cmd package compile -m speed-profile -f com.demo.app\nadb shell cmd package compile --reset com.demo.app\n\n# 空闲编译任务，通常在充电且屏幕关闭时运行\nadb shell cmd package bg-dexopt-job",
      },
      {
        type: "table",
        headers: ["产物", "位置", "触发时机"],
        rows: [
          ["JIT 代码", "code cache（可执行内存）", "方法变热、计数达阈值"],
          ["primary.prof", "/data/misc/profiles/cur/0/包名", "ProfileSaver 周期写入"],
          ["oat", "/data/app 下的 oat 目录", "安装、bg-dexopt、手动 compile"],
          ["Baseline Profile", "APK 内的 dexopt 资源", "安装时写入 profile 目录"],
          ["Cloud Profile", "商店下发的聚合 profile", "首次安装后补充热点"],
        ],
      },
      {
        type: "h",
        text: "启动慢的取证",
      },
      {
        type: "p",
        text: "启动慢但代码没改，先看 dexopt 状态：dumpsys package 的 Dexopt state 会给出当前过滤器、编译原因与是否被跳过。若显示 verify 或 quicken，说明没有做 AOT，启动只能靠解释与 JIT，慢是预期结果。再看 profile 是否存在、大小是否合理，安装器或清理工具可能删掉了它。用 cmd package compile 手动跑一次 speed-profile 做对照，如果启动明显变快，问题就在编译产物而不是代码。还要确认是不是 debug 包、是否被标记为 debuggable，这类包的编译策略与 release 不同。Perfetto 的 dalvik 切片能看到 JIT 编译与类初始化占了多少时间，避免把 dexopt 缺失误判成业务初始化重。如果手动编译后启动没有变化，说明瓶颈不在编译，应该转而看类初始化、磁盘 IO 与首屏布局。对比测试要清 profile 或重置编译状态，否则上一次的 AOT 产物会污染结果。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "debug 包别用来判断 JIT 表现",
        text: "debuggable 包通常关闭或削弱优化，dexopt 过滤器、JIT 阈值与内联策略都可能与 release 不同。用 debug 包测出的启动时间、GC 次数与 code cache 行为，不能直接外推到线上。要做编译相关对比，至少用 release 签名、非 debuggable 的包，并在同一设备、同一电量与温度下测。",
      },
    ],
    interview: [
      {
        q: "解释器、JIT 与 AOT 各自适合什么阶段？",
        level: "高频",
        a: "安装后首次运行主要靠解释器，启动快但执行慢；方法变热后 JIT 生成机器码，兼顾启动与稳定态；空闲时 dex2oat 按 profile 做 AOT，下次启动直接跑 oat，牺牲安装与存储换启动。三者是渐进关系，不是互斥选择。理解所处阶段，才能判断一次启动慢是缺 AOT、JIT 未预热，还是业务初始化本身重。",
      },
      {
        q: "code cache 满了会发生什么？",
        level: "高频",
        a: "JIT 停止编译新方法，或回收不常用的代码，被回收的方法回到解释执行。若工作集大于容量，会出现编译、回收、再编译的抖动，表现为越用越慢。它不会直接崩溃，所以容易被误判成业务逻辑变慢。看 meminfo 的 Code 段与 JIT 切片可以确认。",
      },
      {
        q: "ProfileSaver 与 speed-profile 的关系是什么？",
        level: "进阶",
        a: "ProfileSaver 负责收集并落盘热点，产出 primary.prof；speed-profile 是 dex2oat 的编译过滤器，按这份 profile 只编译热点方法。前者是数据采集，后者是消费。profile 缺失或过期，speed-profile 就退化成很少的编译，启动表现接近 verify。",
      },
      {
        q: "Baseline Profile 为什么能改善首次启动？",
        level: "进阶",
        a: "普通 profile 要等用户跑过一段时间才生成，首次安装时没有数据；Baseline Profile 把测试得到的热点列表随 APK 分发，安装时就写入 profile 目录，让首次 dexopt 就能编译关键路径。它不能覆盖所有用户路径，但能覆盖启动与首屏的主干。列表过期同样会失效，需要随版本更新。",
      },
      {
        q: "线上启动变慢，怎么判断是不是 dexopt 的问题？",
        level: "系统",
        a: "先看 dumpsys package 的 Dexopt state：过滤器、原因、是否有 profile。再用 cmd package compile 手动编译做对照，若明显变快即可确认。还要排除 debug 包、存储不足导致编译失败、以及系统在低电量下跳过 dexopt。Perfetto 看类初始化与 JIT 编译占比，能区分编译缺失与业务初始化重。",
      },
      {
        q: "如何为一个大应用设计编译与 profile 策略？",
        level: "系统",
        a: "启动路径用 Baseline Profile 覆盖，保证首装就有 AOT；日常路径靠 ProfileSaver 与 bg-dexopt 补齐；对包体敏感的场景用 speed-profile 而不是 speed。监控要分「首次安装」「升级后」「清数据后」三种状态，分别看启动与卡顿。profile 要随代码重构更新，否则会指向已删除的方法。最后用 release 包在低端机上验证，不要只看旗舰机。",
      },
    ],
    quiz: [
      {
        q: "JIT 编译后的机器码主要放在哪里？",
        options: ["Java 堆", "code cache", "oat 文件", "ZygoteSpace"],
        answer: 1,
        explanation:
          "JIT 产物放在可执行的 code cache，与 Java 堆分开。oat 是 dex2oat 的 AOT 产物，ZygoteSpace 存放 fork 前的共享对象。",
      },
      {
        q: "speed-profile 编译的依据是什么？",
        options: [
          "APK 的 versionCode",
          "profile 中记录的热点方法",
          "设备的 CPU 核心数",
          "应用的目标 SDK",
        ],
        answer: 1,
        explanation:
          "speed-profile 按 profile 覆盖的方法做 AOT，未覆盖的走 JIT 与解释器。它不按版本号、核心数或 targetSdk 选择方法。",
      },
      {
        q: "code cache 达到上限后，最可能的表现是？",
        options: [
          "应用立即崩溃",
          "JIT 停止编译或回收代码，执行变慢",
          "自动切换到 32 位",
          "SELinux 拒绝执行",
        ],
        answer: 1,
        explanation:
          "code cache 满后 JIT 会停止或回收，方法回到解释执行，表现为性能下降而不是崩溃。它不是权限或 ABI 问题。",
      },
    ],
  },
  {
    id: "selinux-domain",
    domainId: "framework",
    module: "运行时与安全",
    title: "SELinux 域：为什么 root 也会被拒绝",
    subtitle: "类型、域、属性与 seapp_contexts 共同决定进程能碰什么，root 只是其中一个维度。",
    minutes: 47,
    difficulty: 3,
    tags: ["SELinux", "untrusted_app", "seapp_contexts", "avc denied", "Treble"],
    keyPoints: [
      "SELinux 是类型强制：主体有 domain，客体有 type，allow 规则按 class 与权限逐项放行，默认拒绝。",
      "应用域由 seapp_contexts 结合 seinfo、uid 与 targetSdk 决定，untrusted_app 与 platform_app 的权限集合不同。",
      "Treble 之后 system 与 vendor 各有 policy，跨分区直读文件常被 neverallow 挡住。",
      "avc denied 只说明规则不存在，排查要区分缺规则、域错、标签错与 permissive 掩盖。",
      "失败模式是文件存在但 EACCES、服务启动即退出，取证看 dmesg 的 avc、getenforce 与文件标签。",
    ],
    sections: [
      {
        type: "p",
        text: "SELinux 不是 root 就能做任何事的另一个权限位，而是一套基于类型的强制访问控制：每个进程有域，每个文件、socket、属性有类型，规则逐项允许，默认拒绝。它叠加在 uid 之上：root 的 uid 是 0，但只要域里没有 allow，照样读不到文件。这解释了为什么 adb root 之后仍然 EACCES，也解释了为什么系统服务之间也要写规则。策略由源码里的 te 文件编译成二进制，开机时加载，enforcing 下拒绝会记录 avc denied。应用域的划分还与签名、uid、targetSdk 有关，不同域的能力集合差别很大。策略错误往往表现为服务启动即退出，而不是崩溃，日志里只有一条权限拒绝。调试的难点不在写 allow，而在判断是该允许、该修标签，还是该修调用方。下面按类型强制、应用域、Treble 分区、avc 取证四段展开，每段都给出可验证的标签与命令。域是进程的属性，不是文件的属性，同一个可执行文件在不同上下文里可以进入不同的域。策略的加载早于大多数服务启动，所以它的问题往往在开机阶段就暴露。Android 5.0 起应用进程在 enforcing 下运行，更早的版本才允许全局 permissive。",
      },
      {
        type: "h",
        text: "类型强制：domain、type 与 allow",
      },
      {
        type: "p",
        text: "SELinux 的核心对象是 type 与 attribute：type 给客体分类，attribute 把多个 type 归组，domain 是一种特殊的 type，表示进程主体。allow 规则写成 allow 源域 目标类型:类别 权限，例如允许某个域读某个类型的文件。没有匹配的 allow 就拒绝，不存在「默认允许」；permissive 域只记录不阻止，enforcing 域直接返回 EACCES。neverallow 是编译期断言，用来禁止某些组合，策略写宽了会直接编译失败，这是防止开发者图省事加 allow 的护栏。策略编译后加载到内核，运行时的拒绝会带 scontext、tcontext、tclass 与 permissive 标志。理解这三元组，才能读懂一条拒绝到底在说谁访问谁。attribute 让规则可以批量表达，但也让「为什么这个域有这个权限」变得不直观，需要沿着 attribute 展开去查。allow 的权限位按 class 区分，file、dir、chr_file、binder、property 各有自己的操作集合。写规则时要按实际访问的 class 选权限，不能用 file 的权限套 chr_file。文件标签由 file_contexts 在打包时写入，运行时新建的文件要靠 restorecon 或类型转换继承。",
      },
      {
        type: "h",
        text: "应用域是怎么选出来的",
      },
      {
        type: "p",
        text: "应用进程的域不是应用自己声明的，而是系统在 fork 与 specialize 时选出来的。mac_permissions.xml 先把签名映射成 seinfo，seapp_contexts 再按 user、seinfo、name、path 与 targetSdk 等键匹配，给出 domain 与 data 文件的级别。普通第三方应用通常落到 untrusted_app 或按 targetSdk 划分的 untrusted_app_ 变体，系统应用可能是 platform_app、system_app 或 priv_app。不同域的差别很大：untrusted_app 不能读别的应用数据，platform_app 能访问部分系统服务，priv_app 还受 privapp 权限白名单约束。隔离进程用 isolated_app，它连网络与大部分 binder 服务都访问不了。应用数据目录的标签由 seapp_contexts 的 levelFrom 决定，多用户与工作资料还会带上 category 分段。域选错时，应用可能能启动但读写自己的数据都失败，这类问题不能靠加 allow 解决。seapp_contexts 的匹配有优先级，越具体的规则越先命中，写错顺序会让应用落到错误的域。匹配键的顺序要在设备上验证。应用数据目录的标签还决定它能否被备份、被其他应用共享。",
      },
      {
        type: "h",
        text: "Treble 之后的策略分区",
      },
      {
        type: "p",
        text: "Treble 把策略也拆成两套：system 侧与 vendor 侧各自编译，通过属性与 HAL 接口交互。为了避免命名冲突，平台类型常用 plat_ 前缀，vendor 类型用 vendor_ 前缀，跨分区的直接访问会被 neverallow 挡住。vendor 进程要读 system 文件，正确做法通常不是加一条 allow，而是把数据通过 HAL 或 content provider 暴露出来。system_ext 与 product 分区又增加了新的策略边界，规则要分别归属。策略分区带来的一个现实问题是：同样的 allow 写在错误的分区里，编译能过但运行时仍然拒绝。调试跨分区访问，先确认源域属于哪个分区、目标类型属于哪个分区，再看两边的 policy 是否都包含这条规则。VINTF 管接口兼容，SELinux 管访问边界，两者解决的是不同层面的问题。分区策略的编译顺序与可见性也影响结果，vendor 侧看不到 system 的私有类型，反之亦然。策略要跟着分区边界走。跨分区调用 HAL 时，binder 服务名与接口版本也要在策略里显式允许。",
      },
      {
        type: "code",
        title: "确认模式、拒绝日志与文件标签",
        language: "bash",
        code: "# 当前是 enforcing 还是 permissive\nadb shell getenforce\n\n# 最近的 avc 拒绝，注意 scontext、tcontext 与 tclass\nadb shell dmesg | grep 'avc: denied' | tail -20\n\n# 文件与进程的标签\nadb shell ls -Z /data/local/tmp\nadb shell ps -Z | grep com.demo.app\n\n# 标签被改坏时，按 file_contexts 恢复\nadb shell restorecon -R /data/local/tmp\n\n# 包记录中的 uid 与部分版本的 seinfo\nadb shell dumpsys package com.demo.app | grep -i -E 'userId|seinfo'",
      },
      {
        type: "table",
        headers: ["现象", "可能原因", "验证方式"],
        rows: [
          ["文件存在但 EACCES", "域没有 allow，或标签不对", "dmesg 的 avc 与 ls -Z"],
          ["服务启动即退出", "seclabel 与域转换不匹配", "init 日志与 ps -Z"],
          ["permissive 下正常", "策略缺规则，被宽容模式掩盖", "getenforce 与 avc 的 permissive 值"],
          ["只有某个分区失败", "跨分区 neverallow 或缺规则", "确认源与目标所属分区"],
        ],
      },
      {
        type: "h",
        text: "avc denied 的四种成因",
      },
      {
        type: "p",
        text: "avc denied 至少对应四种成因：规则确实缺失、域选错、标签打错、以及 permissive 掩盖了问题。规则缺失最常见，但直接加 allow 之前要先确认访问是否合法；域选错时，进程可能以 platform_app 运行却期望 untrusted_app 的隔离，或反过来；标签打错多见于设备节点、可执行文件与 binder 服务名，ueventd 或打包脚本没按 file_contexts 打标签，restorecon 可以修复一部分。permissive 掩盖的表现是 enforcing 下失败、permissive 下正常，日志里 permissive=1 的行不会真正阻止访问，却暴露了策略缺口。排查顺序是读完整 avc、用 ls -Z 与 ps -Z 对标签、确认域转换、最后才决定加规则。audit2allow 只能根据拒绝反推候选规则，容易放宽过多，不能直接上线。user 构建上违反 neverallow 会编译失败，这其实是保护，不要为了过编译去删断言。修复标签后要重新触发访问再验证，缓存与已打开的 fd 可能让旧标签的影响持续存在。Perfetto 抓 sched 与 binder_driver，能看被拒绝后的重试与回退路径。如果拒绝只在某个用户或某个 targetSdk 下出现，优先怀疑域或 seapp_contexts 的匹配差异。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "setenforce 0 不是修复",
        text: "把设备切到 permissive 能让拒绝消失，但访问控制也随之消失，问题只是被藏起来。user 构建上 permissive 域与 neverallow 还会让策略失去意义。正确做法是修标签、修域或补最小 allow，并在 enforcing 下验证。临时放宽只能限定到具体域与类型，提交前必须删掉。",
      },
    ],
    interview: [
      {
        q: "SELinux 与 uid 权限是什么关系？",
        level: "高频",
        a: "uid 决定传统的 DAC 权限，SELinux 在其之上做类型强制，两者是叠加关系而不是替代。root 的 uid 是 0，但如果域里没有 allow，访问仍会被拒绝；反过来，SELinux 允许的访问也可能被 DAC 挡住。应用沙箱同时依赖 uid、SELinux 域与 seccomp，缺一不可。",
      },
      {
        q: "应用域是由什么决定的？",
        level: "高频",
        a: "mac_permissions.xml 先把签名映射成 seinfo，seapp_contexts 再按 user、seinfo、name、path 与 targetSdk 匹配出 domain 与数据目录级别。第三方应用通常是 untrusted_app 或其版本化变体，系统应用可能是 platform_app、system_app 或 priv_app。应用自己不能声明域，域选错会导致读写数据失败。",
      },
      {
        q: "avc denied 出现了，按什么顺序排查？",
        level: "进阶",
        a: "先读完整日志，确认 scontext、tcontext、tclass 与 permissive 值；再用 ls -Z 与 ps -Z 核对标签与域，排除 ueventd 或 restorecon 打错标签；然后判断访问是否合法，合法才补最小 allow，不合法就修调用方。audit2allow 只能给候选，不能直接上线。最后在 enforcing 与 neverallow 下验证。",
      },
      {
        q: "Treble 之后为什么不能随便给 vendor 加读 system 文件的权限？",
        level: "进阶",
        a: "因为 system 与 vendor 是独立升级的两个世界，直接依赖对方的私有文件会破坏升级契约，策略上用 neverallow 禁止跨分区直读。正确做法是通过 HAL、binder 接口或 content provider 暴露数据，让边界显式化。加一条 allow 可能让当前设备能用，但下一次 system 升级就会断。",
      },
      {
        q: "为什么 adb root 之后仍然会 EACCES？",
        level: "系统",
        a: "adb root 只把 shell 的 uid 提升到 0，进程仍处于 shell 或 su 的 SELinux 域，域里没有 allow 的目标照样拒绝。root 不是 SELinux 的旁路。要确认是哪种拒绝，看 dmesg 的 avc 与当前域的标签，而不是只看 uid。",
      },
      {
        q: "如何为一个新系统服务设计 SELinux 策略？",
        level: "系统",
        a: "先确定服务属于 system 还是 vendor，定义独立的域与可执行文件类型，用 init_daemon_domain 做域转换；再给 binder 服务名、设备节点与数据文件打标签，只开放必需的 allow；最后用 neverallow 约束跨分区访问，并在 user 构建上编译验证。策略要最小化，每一条 allow 都能说清对应的合法访问路径。",
      },
    ],
    quiz: [
      {
        q: "SELinux 的默认行为是什么？",
        options: [
          "默认允许，除非显式 deny",
          "默认拒绝，除非显式 allow",
          "只检查 root 进程",
          "只检查文件读权限",
        ],
        answer: 1,
        explanation:
          "类型强制是默认拒绝，只有匹配的 allow 才放行。它不区分 root 与否，也不只覆盖读权限。",
      },
      {
        q: "普通第三方应用通常运行在哪个域？",
        options: ["platform_app", "untrusted_app", "system_app", "init"],
        answer: 1,
        explanation:
          "第三方应用按签名与 targetSdk 落到 untrusted_app 或其版本化变体。platform_app、system_app 属于系统应用，init 是 1 号进程。",
      },
      {
        q: "看到 permissive=1 的 avc 行，说明什么？",
        options: [
          "访问被拒绝且进程崩溃",
          "策略缺规则，但当前处于宽容模式未真正阻止",
          "SELinux 已关闭",
          "该域拥有全部权限",
        ],
        answer: 1,
        explanation:
          "permissive=1 表示这条拒绝只记录不阻止，通常是 permissive 域或全局宽容模式。它暴露策略缺口，不能当成没有问题。",
      },
    ],
  },
  {
    id: "parcel-security",
    domainId: "framework",
    module: "运行时与安全",
    title: "Parcel 与 Binder 安全：一次跨进程调用的信任边界",
    subtitle: "长度前缀、fd 传递、classloader 与 calling uid，任何一个环节放松都会变成提权面。",
    minutes: 46,
    difficulty: 3,
    tags: ["Parcel", "Binder", "TransactionTooLargeException", "classloader", "calling uid"],
    keyPoints: [
      "Parcel 是紧凑的二进制序列化：字符串带长度前缀、对象按类型写入、fd 通过 binder 传递并复制引用。",
      "Binder 事务共享 1 MB 缓冲，超限抛 TransactionTooLargeException，大对象必须走 fd 或共享内存。",
      "反序列化会实例化调用方指定的类，readBundle 的 classloader 与 Parcelable 构造器是漏洞高发点。",
      "服务端必须用 Binder.getCallingUid 做权限校验，clearCallingIdentity 只用于代表系统执行。",
      "失败模式是 readParcelable 崩溃、fd 泄漏与越权调用，取证看 trace、binder 统计与调用方 uid。",
    ],
    sections: [
      {
        type: "p",
        text: "Parcel 是 Binder 的序列化格式，也是跨进程信任边界所在：客户端把参数写进一段连续内存，内核把这段内存映射给服务端，服务端按同样的顺序读出来。写的时候字符串带长度前缀，对象带类型标记，文件描述符通过 binder 传递并复制引用。读的时候任何长度、类型或顺序不匹配，都可能导致越界、崩溃或对象错位。这条边界上有三类典型风险：反序列化时加载攻击者指定的类、把 fd 或大对象塞进 1 MB 的事务缓冲、以及服务端不做 calling uid 校验就执行敏感操作。它们分别对应内存安全、资源耗尽与权限提升。理解 Parcel 的布局与 Binder 的调用约定，才能判断一段跨进程代码是「只是慢」还是「可以被利用」。下面按布局与 fd、1 MB 预算、反序列化、calling uid 四段展开。Android 12 起 PendingIntent 的可变性必须显式声明，跨进程信任边界进一步收紧。Parcel 不做 schema 校验，双方对字段顺序的理解必须来自同一份 AIDL 或同一版代码。",
      },
      {
        type: "h",
        text: "Parcel 的布局与 fd",
      },
      {
        type: "p",
        text: "Parcel 内部是一块可增长的字节缓冲，写入按对齐规则追加，读取靠 dataPosition 前进。writeString 先写长度再写字符数据，writeByteArray 写长度与字节，writeParcelable 写类名与内容，writeStrongBinder 写句柄。文件描述符不是普通字节：writeFileDescriptor 会把 fd 登记到 Parcel 的 fd 列表，binder 驱动在事务提交时复制引用，接收端读到一个新的 fd。这个机制让大文件与共享内存可以跨进程传递，但也带来泄漏风险：写入方关闭原 fd 不会影响接收方，接收方不关闭就会累积。Parcel 还有大小与 fd 数量限制，超过限制的写入会失败。obtain 与 recycle 是池化 API，recycle 后继续读写属于未定义行为。排查 Parcel 相关问题，先看写入与读取的类型序列是否严格对称，再看 fd 是否在 finally 里关闭。fd 的复制由驱动完成，接收端拿到的是新的描述符，关闭时机与权限都归接收进程管理。接收端在读 fd 之前要先确认数量与类型，否则可能把普通整数当成描述符。Parcel 的池化对象在 recycle 后不应再被任何线程引用，否则会出现难以复现的脏数据。",
      },
      {
        type: "h",
        text: "1 MB 预算与 TransactionTooLargeException",
      },
      {
        type: "p",
        text: "每个进程的 binder 映射区通常只有 1 MB，所有事务、偏移与并发调用共享这笔预算。一次事务的数据超过剩余空间，驱动返回失败，Java 侧抛 TransactionTooLargeException。这个异常常见于把大 Bundle、长列表或 Bitmap 直接放进 Intent 与 binder 调用，尤其是 Activity 之间传递大量数据。它不一定在写入时立刻抛出，有时在服务端读取时才失败，表现为调用方看到奇怪的远程异常。正确做法是把大对象写进文件、ashmem 或 ContentProvider，只传 URI 或 fd；图片传 fd 或直接走 Surface。oneway 调用也会占用缓冲，异步不等于不占内存。监控上可以看 binder 事务失败的日志与 dumpsys 的 binder 统计，但更重要的是在接口设计时就不把大对象放进 Parcel。大事务还会拖慢 binder 线程，接收端在反序列化时占用线程池，间接影响其它调用。拆小事务比加大缓冲更可靠。oneway 调用虽然不等回复，但同样会占用目标进程的缓冲与线程。",
      },
      {
        type: "h",
        text: "反序列化与 classloader 的信任边界",
      },
      {
        type: "p",
        text: "readParcelable 与 readBundle 需要 classloader 才能实例化对象，而 classloader 来自调用方或被调用方的上下文。如果服务端用攻击者可控的 classloader 去加载 Bundle 里的类，就可能实例化本不该加载的类，触发静态初始化或构造器副作用。历史上多次安全修复都围绕这一点：限制可反序列化的类、校验类名、避免在敏感进程里用不受信任的 classloader。Bundle 的类加载还容易出现「类找不到」的 BadParcelableException，原因是写入方与读取方的 classloader 不一致。跨进程传递自定义 Parcelable 时，双方必须共享同一个类定义与 classloader，否则读出来的类型不匹配。更稳妥的做法是用基本类型、Bundle 的受控键值或 AIDL 的稳定类型，避免把任意 Serializable 塞进 Parcel。classloader 的选择要与调用方匹配，系统进程尤其不能使用应用提供的加载器。反序列化失败通常抛 BadParcelableException，堆栈会指向读取的那一行。先确认双方类型定义一致。AIDL 的稳定类型会生成固定的序列顺序，比手写 Parcel 更不容易出错。",
      },
      {
        type: "code",
        title: "观察 binder 事务与调用方身份",
        language: "bash",
        code: "# 部分设备提供 binder 调用统计，用于看事务量与失败\nadb shell dumpsys binder_calls_stats | head -40\n\n# Perfetto 的 binder_driver 能看到事务与回复切片\nadb shell perfetto -o /data/misc/perfetto-traces/binder.pftrace -t 6s binder_driver sched\n\n# 应用崩溃时的异常栈，确认是 BadParcelable 还是事务过大\nadb logcat -b crash | grep -E 'BadParcelable|TransactionTooLarge'",
      },
      {
        type: "table",
        headers: ["风险", "触发点", "后果"],
        rows: [
          ["事务过大", "Bundle、列表、Bitmap 直接进 Parcel", "TransactionTooLargeException"],
          ["fd 泄漏", "writeFileDescriptor 后不关闭", "fd 耗尽、进程被杀"],
          ["反序列化", "readBundle 使用不可信 classloader", "加载任意类、构造器副作用"],
          ["越权调用", "只检查包名不检查 calling uid", "其他应用冒用接口"],
        ],
      },
      {
        type: "h",
        text: "calling uid 与 clearCallingIdentity",
      },
      {
        type: "p",
        text: "Binder 驱动在每次事务里记录调用方的 uid 与 pid，服务端可以用 Binder.getCallingUid 与 getCallingPid 读取。权限校验必须基于这个 uid，而不是客户端传进来的包名或 uid 参数，因为后者可以伪造。常见错误是只检查 intent 的 package 或调用方自报的身份，攻击者换个包名就能绕过。clearCallingIdentity 用于让当前线程以系统身份执行内部操作，比如访问某个受保护的文件或调用另一个服务；它改变的是后续检查看到的身份，不是权限本身。使用时要配对 restoreCallingIdentity，并放在 finally 里，否则身份会泄漏到后续调用。clearCallingIdentity 不能替代校验：在执行敏感操作前仍然要先确认原调用方有权限。pid 还会被复用，基于 pid 的缓存与授权要特别小心。审计接口时要同时看 exported、权限与调用方校验，任何一层缺失都可能被绕过。服务端还要防止调用方在事务中途死亡导致的状态不一致，必要时用 oneway 与回调解耦。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "clearCallingIdentity 不是免检通行证",
        text: "它只是临时切换身份，让系统内部调用能通过后续检查，不会让原调用方获得权限。正确顺序是先校验 calling uid 与权限，再 clear、执行、restore。把 clear 当成绕过校验的手段，等于把整个 binder 接口开放给所有应用。restore 必须放在 finally，否则线程池里的下一次调用会带着错误的身份。",
      },
    ],
    interview: [
      {
        q: "Parcel 的写入与读取为什么要严格对称？",
        level: "高频",
        a: "Parcel 不带字段名，只按写入顺序与类型标记解析。读取方按自己的顺序读，如果类型或数量不一致，就会把后面的字节解释成错误的值，轻则数据错乱，重则越界崩溃。跨版本兼容时尤其危险：新增字段必须用可选方式，不能改变已有序列。AIDL 生成的代码之所以稳定，就是因为它把顺序固定下来。",
      },
      {
        q: "TransactionTooLargeException 的根因是什么？",
        level: "高频",
        a: "binder 事务共享进程的 1 MB 映射区，单次事务或并发事务超过剩余空间就会失败。把大 Bundle、长列表、Bitmap 直接放进 Intent 或 binder 调用最常见。它可能在写入或读取时抛出，表现为远程调用异常。解决方式是把大对象放到文件、ashmem 或 ContentProvider，只传 URI 或 fd。",
      },
      {
        q: "readBundle 的 classloader 为什么是安全问题？",
        level: "进阶",
        a: "反序列化需要 classloader 来实例化 Bundle 里的 Parcelable 或 Serializable。如果使用了攻击者可控的 classloader，攻击者可以指定要加载的类，触发静态初始化、构造器副作用，甚至加载本不该出现的类。系统与应用的修复方向是限制可反序列化的类、校验来源，并避免在敏感进程里用不可信 classloader。",
      },
      {
        q: "服务端如何正确校验调用方身份？",
        level: "进阶",
        a: "用 Binder.getCallingUid 读取驱动记录的真实 uid，再结合包名、权限与 appops 判断；不要相信客户端传入的 uid 或包名参数。需要以系统身份执行内部操作时，先完成校验，再 clearCallingIdentity，执行完在 finally 里 restore。基于 pid 的缓存要小心 pid 复用，必要时同时校验 uid 与时间。",
      },
      {
        q: "fd 通过 Binder 传递时，所有权怎么算？",
        level: "系统",
        a: "写入方把 fd 登记进 Parcel，驱动在事务提交时复制引用，接收端读到的是一个新 fd。写入方关闭自己的 fd 不影响接收方，接收方必须自己关闭，否则会泄漏。发送大量 fd 还会触及 Parcel 的 fd 数量限制。跨进程传文件时，最好明确谁负责关闭，并在异常路径上也保证关闭。",
      },
      {
        q: "如何设计一个既安全又不会触发事务上限的 binder 接口？",
        level: "系统",
        a: "参数只放小对象与句柄，大内容走文件、ashmem 或 ContentProvider；用 AIDL 的稳定类型，避免 Serializable 与任意 Bundle；对入参做长度与数量校验，防止资源耗尽；服务端校验 calling uid 与权限，必要时再 clear identity。接口要版本化，新增字段保持向后兼容。最后用大包与异常路径做压力测试，确认不会触发 1 MB 上限。",
      },
    ],
    quiz: [
      {
        q: "Parcel 中字符串的存储方式是什么？",
        options: [
          "以 null 结尾的字节流",
          "长度前缀加字符数据",
          "固定 256 字节",
          "只存哈希值",
        ],
        answer: 1,
        explanation:
          "writeString 先写长度再写字符数据，读取方按长度解析。它不是 C 风格 null 结尾，也不是定长或哈希。",
      },
      {
        q: "binder 事务超过 1 MB 时最可能发生什么？",
        options: [
          "自动拆成多个事务",
          "抛 TransactionTooLargeException",
          "写入共享内存",
          "静默截断数据",
        ],
        answer: 1,
        explanation:
          "binder 不会自动拆分或截断，超过映射区剩余空间就失败并抛异常。大对象应走 fd、ashmem 或 ContentProvider。",
      },
      {
        q: "clearCallingIdentity 的正确用法是？",
        options: [
          "在任何校验之前调用以提升权限",
          "先校验调用方，再切换身份执行内部操作，最后 restore",
          "永久改变进程的 uid",
          "替代 SELinux 检查",
        ],
        answer: 1,
        explanation:
          "它临时切换线程身份，让系统内部调用通过后续检查，不改变原调用方权限。必须先校验，再 clear，最后在 finally 里 restore。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS_B_CHECKS = {
  "pms-scan-order": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "同一应用在 system 与 data/app 各有一份，签名一致。扫描结束后 dumpsys package 的 codePath 指向 data/app。最合理的解释是？",
      options: [
        "data 分区先扫描，后写覆盖了系统包",
        "data 的 longVersionCode 更高，作为 updated system app 覆盖了系统版本",
        "PMS 随机选择了一份",
        "system 分区的包被自动删除",
      ],
      answer: 1,
      explanation:
        "顺序是 system 先占位、data 后覆盖；同签名且 longVersionCode 更高的包作为 updated system app 生效，codePath 指向 data，卸载更新后回落到 system。选择不是随机的，系统包也不会被删除。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "应用把 versionCode 从 120 降到 100 后重新安装，被系统拒绝。最符合机制的原因是？",
      options: [
        "签名不匹配",
        "版本比较使用 longVersionCode，低版本默认拒绝降级",
        "targetSdk 太高",
        "缺少 v4 签名",
      ],
      answer: 1,
      explanation:
        "覆盖安装要求新版本不低于已装版本，比较使用 longVersionCode，versionCodeMajor 参与高位。降级默认被拒绝，只有 debuggable 包配合 adb install -d 才能绕过。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "两个 overlay 都启用、priority 相同，修改同一资源，重启后效果偶尔不同。最准确的判断是？",
      options: [
        "overlay 不支持覆盖同一资源",
        "同优先级缺少确定仲裁键，应显式设置不同 priority",
        "必须关闭 SELinux 才能稳定",
        "资源 ID 冲突导致编译失败",
      ],
      answer: 1,
      explanation:
        "overlay 按 targetPackage 与 priority 叠加，同优先级时生效取决于启用与扫描顺序，重启后可能变化。让结果确定的方法是显式设置不同 priority，或只启用一个。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "设备启动早期 apex.all.ready 仍为 false，PMS 扫描依赖某 APEX 共享库的应用。最可能发生什么？",
      options: [
        "应用被静默卸载",
        "解析或首次加载时报找不到库或符号",
        "系统自动进入 recovery",
        "自动回退到 32 位",
      ],
      answer: 1,
      explanation:
        "APEX 在 PMS 扫描前挂载并提供共享库与 JNI，未就绪时依赖它的包可能解析失败，或在运行时 dlopen 找不到符号。它不会导致自动卸载或 ABI 回退。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "OTA 后用户反馈应用还是旧版本，dumpsys package 显示 codePath 在 system 分区。下一步最该确认什么？",
      code: "adb shell dumpsys package com.demo.app | grep -E 'codePath|versionCode'\nadb shell pm path com.demo.app",
      options: [
        "清 data 后重试",
        "对比 data/app 是否还有同名包、其签名与 longVersionCode，以及扫描日志是否记录冲突",
        "重刷 boot.img",
        "关闭 dm-verity",
      ],
      answer: 1,
      explanation:
        "codePath 在 system 说明 data 的升级包没有生效。先确认 data/app 是否还有同名包、签名与版本是否满足覆盖条件，再看扫描日志有无冲突或跳过记录。清 data 会丢掉可恢复的现场。",
    },
  ],
  "apk-signature-v4": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "只带 v1 签名的 APK 被追加了额外 zip 条目，但原有文件内容未变。在只认 v1 的旧平台上最可能怎样？",
      options: [
        "v1 仍通过，因为逐文件摘要不覆盖 zip 结构",
        "立即失败，因为整包摘要变化",
        "平台自动升级到 v2 校验",
        "签名块被重写",
      ],
      answer: 0,
      explanation:
        "v1 对每个文件条目做摘要，不保护 zip 目录与条目集合，所以追加条目不一定破坏校验，Janus 一类问题正源于此。整包保护是 v2 才有的能力。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "应用更换签名密钥后，老用户覆盖安装失败。最合适的修复路径是？",
      options: [
        "让所有用户卸载重装",
        "用 v3 lineage 连接新旧密钥，并评估旧平台兼容",
        "关闭签名校验",
        "提高 versionCode",
      ],
      answer: 1,
      explanation:
        "v3 的 proof-of-rotation 用 lineage 把新旧密钥连起来，新平台会接受轮换后的覆盖安装。旧平台不支持 v3，仍需原密钥，所以要评估存量设备；提高版本号不能绕过签名比较。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "增量安装时，内核在缺页时验证数据块属于已签名文件，依赖的是？",
      code: "adb install --incremental app.apk",
      options: [
        "v2 整包摘要",
        "v4 idsig 的 Merkle 树与 fs-verity",
        "v1 MANIFEST.MF",
        "SELinux 域",
      ],
      answer: 1,
      explanation:
        "v4 把 Merkle 树与签名写进 .apk.idsig，IncFs 在缺页时按块校验，fs-verity 负责拒绝不匹配的内容。v1 与 v2 都需要完整文件，无法支持按块读取。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "同时带 v1/v2/v3 的包在 Android 13 上安装，校验路径是？",
      options: [
        "只验 v1",
        "只验 v2",
        "按平台支持的最高方案，v3 优先",
        "三代全部强制通过",
      ],
      answer: 2,
      explanation:
        "平台按自身支持的最高方案选择，Android 9 及以上优先 v3，Android 7 到 8 用 v2，更早用 v1。多套签名是给不同平台兼容用的，不是要求全部通过。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "安装报 INSTALL_FAILED_UPDATE_INCOMPATIBLE，最直接的下一步是？",
      options: [
        "比较已装包与待装包的签名摘要和 versionCode",
        "清应用缓存",
        "重刷 system 分区",
        "关闭 Play Protect",
      ],
      answer: 0,
      explanation:
        "该错误表示覆盖安装时签名或版本与已装版本不兼容。先对比证书摘要与 versionCode，确认是否换了密钥、走了不同签名流水线或发生降级，再决定处理方式。",
    },
  ],
  "split-apk": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "下面哪一项只存在于 base APK 中？",
      options: [
        "完整 manifest 与 applicationId",
        "某一密度的图片资源",
        "某一 ABI 的 native 库",
        "某一语言的字符串",
      ],
      answer: 0,
      explanation:
        "base 持有完整 manifest、包名、版本与签名，是唯一能独立描述应用的单元。config split 只带单一维度的资源或 native 库，不能独立安装。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "install-multiple 提交 base 与两个 config split，其中一个 split 签名不同。最可能的结果是？",
      code: "adb install-multiple base.apk split_config.arm64_v8a.apk split_config.zh.apk",
      options: [
        "只有该 split 被跳过，其余正常安装",
        "整组安装失败，不留下半个应用",
        "系统自动重签该 split",
        "自动降级为 universal APK",
      ],
      answer: 1,
      explanation:
        "安装会话在同一次事务里校验所有 split 的签名、包名与版本，任何一块不一致都会整体失败并回滚。系统不会重签，也不会自动改安装形态。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "on-demand feature 模块未安装时，应用启动最应该保证什么？",
      options: [
        "直接崩溃以便上报",
        "入口先查询状态并降级，不假定模块存在",
        "自动下载并在主线程阻塞等待",
        "重新安装 base",
      ],
      answer: 1,
      explanation:
        "按需模块可能尚未下载或安装失败，base 必须在缺失时也能启动。入口应先查询状态，未装则展示下载或降级，不能把请求下载与打开界面写成一个同步动作。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "旧系统上按需下载的 split 已落盘，但模块里的类仍找不到。最可能缺少什么？",
      options: [
        "SplitCompat 或 createContextForSplit 的加载",
        "APK 的 v4 签名",
        "APEX 共享库",
        "SELinux 的 untrusted_app 域",
      ],
      answer: 0,
      explanation:
        "旧系统不会自动把后下载的 split 挂到 ClassLoader 与 AssetManager，需要 SplitCompat 安装，或用 createContextForSplit 获取带正确资源路径的 Context。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "用户说应用一打开就崩，pm path 只有一行，但线上发布的是 App Bundle。最先确认什么？",
      code: "adb shell pm path com.demo.app",
      options: [
        "安装形态与来源，可能是侧载或 universal 包",
        "屏幕密度与 GPU 驱动",
        "SELinux 是否 enforcing",
        "电池优化白名单",
      ],
      answer: 0,
      explanation:
        "pm path 只有一行说明装的是单 APK，可能来自侧载、第三方商店或 universal 包，缺 config 会导致资源或 so 加载失败。先确认形态与来源，再按设备 spec 复现。",
    },
  ],
  "incremental-install": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "增量安装的 APK 内容主要放在哪里？",
      options: [
        "/data/incremental",
        "/data/app",
        "/data/local/tmp",
        "/system/priv-app",
      ],
      answer: 0,
      explanation:
        "IncFs 在 /data/incremental 下按会话建目录并挂载，应用从挂载点读取。data/app 是普通安装的代码路径，system 分区与临时目录都不用于增量会话。",
    },
    {
      chapter: 2,
      keyPoint: 1,
      q: "增量安装会话尚未 commit 时设备重启，最可能的结果是？",
      options: [
        "会话自动完成",
        "会话作废并被清理，需要重新安装",
        "自动转成普通安装并保留已下载块",
        "挂载继续存在，应用可以启动",
      ],
      answer: 1,
      explanation:
        "未提交的会话在重启后失效，系统清理挂载与目录。应用只有在 commit 之后才被允许启动，已下载的块不会自动转成普通安装。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "缺页时验证数据块可信，依赖的是什么？",
      options: [
        "v4 idsig 的 Merkle 树与 fs-verity",
        "v1 的 MANIFEST.MF",
        "SELinux 域切换",
        "dex2oat 的校验和",
      ],
      answer: 0,
      explanation:
        "idsig 提供 Merkle 树，fs-verity 在缺页时按块校验，失败返回 EIO。v1 只覆盖逐文件摘要，无法支持按块读取；SELinux 与 dexopt 都不负责内容完整性。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "增量安装预留峰值空间失败时，安装器通常会怎样？",
      options: [
        "回退到全量安装",
        "直接报错并让用户重试",
        "删除已安装应用",
        "把会话转成流式安装",
      ],
      answer: 0,
      explanation:
        "空间不足时增量模式无法保证缺页可取，安装器会回退到全量安装，用户感知是耗时变长而不是失败。会话日志里会记录回退原因。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "首启抖动，CPU profiler 没有热点，主线程停在文件读取上。最合理的判断是？",
      code: "adb shell dumpsys package com.demo.app | grep -E 'codePath|flags'\nadb logcat | grep -i incremental",
      options: [
        "增量安装的缺页等待，需做普通安装对照实验",
        "应用发生了内存泄漏",
        "binder 线程池被占满",
        "布局层级过深导致 measure 慢",
      ],
      answer: 0,
      explanation:
        "增量安装把下载藏进读取，主线程读到未就绪的块会阻塞等待，CPU 上没有热点。先确认安装形态，再用普通安装做对照，若抖动消失即可确认。",
    },
  ],
  "hwui-renderthread": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "HWUI 中 UI 线程的主要职责是什么？",
      options: [
        "执行所有 GPU 绘制命令",
        "把 View 树录制为 DisplayList 并提交任务",
        "直接调用 HWC 合成图层",
        "管理 BufferQueue 的槽位",
      ],
      answer: 1,
      explanation:
        "UI 线程负责遍历、测量、布局与录制 DisplayList，然后提交 DrawFrameTask。GPU 命令由 RenderThread 执行，HWC 与 BufferQueue 属于 SurfaceFlinger 侧。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "DrawFrameTask 提交后，UI 线程在同步阶段的状态是？",
      options: [
        "立即返回，完全不等待渲染线程",
        "等待渲染线程完成同步，之后 GPU 绘制异步进行",
        "自己执行 GPU 命令",
        "睡眠到下一帧 vsync",
      ],
      answer: 1,
      explanation:
        "UI 线程提交任务后进入同步等待，渲染线程读取 RenderNode 树并准备资源；同步完成后 UI 线程继续处理消息，真正的绘制在渲染线程异步进行。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "主线程在 sync 前被一次长 binder 调用占住，最可能的现象是？",
      options: [
        "渲染线程等不到一致的树，帧超时",
        "GPU 频率自动下降",
        "APK 签名校验失败",
        "输入 ANR 一定不会发生",
      ],
      answer: 0,
      explanation:
        "渲染线程需要读 RenderNode 树，主线程被占住时同步无法完成，渲染线程只能等，帧被推过截止时间。它也可能间接引发输入 ANR，但不是签名或 GPU 问题。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "Skia 从 GL 后端换到 Vulkan 后端，下面哪项不变？",
      options: [
        "录制、同步、绘制三段结构",
        "纹理上传的具体开销",
        "fence 的同步方式",
        "驱动的实现细节",
      ],
      answer: 0,
      explanation:
        "后端改变命令提交、纹理布局与 fence 机制，但不改变 UI 线程录制、跨线程同步、渲染线程绘制的三段结构。应用侧优化重点仍然是减少每帧资源创建。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "framestats 显示 SyncStart 到 IssueDrawCommandsStart 很长，优先查什么？",
      options: [
        "同步与资源准备阶段",
        "GPU 算力是否不足",
        "屏幕刷新率是否过低",
        "dexopt 是否完成",
      ],
      answer: 0,
      explanation:
        "这段覆盖同步树、上传资源与准备绘制的阶段，变长通常说明主线程被占住或资源准备慢。GPU 不足更多体现在提交后到 FrameCompleted 的延迟。",
    },
  ],
  "vsync-doframe": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Choreographer 的 vsync 信号来自哪里？",
      options: [
        "DisplayEventReceiver",
        "应用自己创建的定时器",
        "GPU 的完成中断",
        "HWC 直接回调应用进程",
      ],
      answer: 0,
      explanation:
        "Choreographer 通过 DisplayEventReceiver 接收显示子系统分发的 vsync，时间戳来自硬件。它不是定时器，也不是 GPU 或 HWC 直接回调应用。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "CALLBACK_ANIMATION 超时，最直接的影响是什么？",
      options: [
        "traversal 的可用预算被压缩",
        "输入事件被永久丢弃",
        "SurfaceFlinger 重启",
        "刷新率降到 60Hz",
      ],
      answer: 0,
      explanation:
        "五类回调共享同一帧预算，动画阶段超时会挤占后面的 traversal 时间，而不是把截止时间顺延。它不会丢事件、重启合成器或改变刷新率。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "应用在 app 相位按时交帧，但合成没赶上，这属于什么？",
      options: ["app jank", "sf jank", "输入 ANR", "GC 停顿"],
      answer: 1,
      explanation:
        "应用按时提交、合成或显示侧没赶上，属于 sf jank。app jank 是应用自己没在截止时间前完成绘制，两者在 FrameTimeline 上可以区分。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "postFrameCallback 拿到的 frameTimeNanos 表示什么？",
      options: [
        "回调实际开始执行的时刻",
        "这一帧对应的 vsync 时间",
        "上一帧的完成时间",
        "当前系统墙上时间",
      ],
      answer: 1,
      explanation:
        "时间戳来自 vsync，表示帧的起点；回调可能因消息队列与调度晚执行。用执行时间算延迟会把排队时间重复计入。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "doFrame 很长，但拆开后每个阶段都不长。最可能的原因是什么？",
      code: "adb shell dumpsys gfxinfo com.demo.app framestats",
      options: [
        "回调数量过多或消息队列被长任务占住",
        "GPU 算力不足",
        "屏幕硬件故障",
        "应用没有做 dexopt",
      ],
      answer: 0,
      explanation:
        "每段都不长但累计超预算，常见于大量小回调、重复 postFrameCallback，或 doFrame 开始前消息队列已被长任务占住。GPU 问题会体现在提交后的完成时间。",
    },
  ],
  "input-anr": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "InputDispatcher 的主要职责是什么？",
      options: [
        "从 evdev 读取原始事件",
        "按焦点与命中测试把事件分发到目标窗口",
        "执行应用的输入回调",
        "合成所有窗口的图层",
      ],
      answer: 1,
      explanation:
        "InputReader 负责读设备并加工事件，InputDispatcher 负责焦点、命中测试与分发，应用负责消费。图层合成属于 SurfaceFlinger。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "输入 ANR 的计时终点是什么？",
      options: [
        "事件写入 InputChannel 的时刻",
        "应用调用 finishInputEvent 的时刻",
        "下一帧 vsync 到来的时刻",
        "ANR 对话框弹出的时刻",
      ],
      answer: 1,
      explanation:
        "dispatcher 等的是应用完成消费的回执，即 finishInputEvent。写入通道只是开始，帧与对话框都不是计时终点。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "应用主线程消息队列积压严重时，输入事件会怎样？",
      options: [
        "事件在通道里排队，finish 延迟，5 秒窗口很快耗尽",
        "计时暂停，直到主线程空闲",
        "dispatcher 主动丢弃事件，不触发 ANR",
        "系统自动提升应用优先级",
      ],
      answer: 0,
      explanation:
        "事件通过 InputChannel 到达应用后要等主线程处理并 finish，主线程忙时事件只能排队，计时照常进行，超时即触发输入 ANR。系统不会暂停计时或自动提优先级。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "dumpsys input 里最直接能看出事件卡在哪个连接的是？",
      code: "adb shell dumpsys input | head -120",
      options: [
        "Input Dispatcher State 的等待队列与连接 status",
        "Input Reader State 的设备列表",
        "SurfaceFlinger 的图层列表",
        "电池统计的唤醒锁",
      ],
      answer: 0,
      explanation:
        "Dispatcher State 里有焦点、触摸目标、等待队列与各连接的 status，能看出事件发给了谁、卡在哪个连接。Reader State 只能说明设备侧是否正常。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "用户点击无反应，但主线程栈完全空闲，优先怀疑什么？",
      options: [
        "命中测试或窗口不可触摸，事件没有发给该窗口",
        "GC 停顿",
        "binder 线程池耗尽",
        "CPU 被降频",
      ],
      answer: 0,
      explanation:
        "主线程空闲说明它没收到需要处理的事件。窗口不可触摸、被 overlay 覆盖或命中区域不对，都会让 dispatcher 把事件发给别处或丢弃。",
    },
  ],
  "display-pipeline": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "应用通过 DisplayManager 拿到的 Display 对应哪一层对象？",
      options: [
        "物理显示设备",
        "逻辑显示器",
        "HWC 的显示控制器",
        "SurfaceFlinger 的 Layer",
      ],
      answer: 1,
      explanation:
        "应用看到的是 LogicalDisplay，物理设备由 DisplayDevice 表示，HWC 与 Layer 属于更底层的合成与显示控制。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "不支持 seamless 切换的设备，模式切换为什么可能黑一帧？",
      options: [
        "需要 blank 与 unblank 重新配置显示控制器",
        "GPU 驱动必须重启",
        "应用会被重新安装",
        "签名校验会失败",
      ],
      answer: 0,
      explanation:
        "非 seamless 路径要先把显示控制器 blank，再切模式并 unblank，期间没有有效画面。支持 seamless 的设备用带约束的切换在消隐期完成，才能避免可见闪烁。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "preferredRefreshRate 的本质是什么？",
      options: [
        "强制设置显示模式",
        "应用表达的帧率意愿，最终由系统策略决定",
        "修改屏幕物理刷新率",
        "关闭 vsync",
      ],
      answer: 1,
      explanation:
        "它是窗口的偏好，SurfaceFlinger 汇总投票后结合策略与 HWC 能力决定实际模式。它不是命令，也不会改变硬件上限。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "把显示分辨率从 1440p 切到 1080p，但 density 不变，界面元素会怎样？",
      options: [
        "布局比例基本不变，清晰度与 GPU 负载变化",
        "所有元素等比缩小",
        "自动变成平板布局",
        "字体大小翻倍",
      ],
      answer: 0,
      explanation:
        "分辨率描述像素数量，density 决定 dp 与像素的换算。只改分辨率不改变布局比例，变化的是清晰度、性能与可用像素。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "模式切换后黑屏，最先确认哪组信息？",
      code: "adb shell dumpsys display | grep -E 'mDisplayId|DisplayMode|refreshRate'\nadb shell dumpsys SurfaceFlinger | grep -E 'activeMode|Display'",
      options: [
        "active mode 是否真的变了、图层是否还在合成",
        "应用签名与 versionCode",
        "dexopt 是否完成",
        "电池温度与充电状态",
      ],
      answer: 0,
      explanation:
        "先确认显示控制器是否真的切到新模式，再看图层是否还在、合成是否回退到 client。若 active mode 没变，问题在切换请求或 HWC；若图层缺失，问题在 Surface 生命周期。",
    },
  ],
  "art-heap-gc": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "64 位 ART 上，应用对象主要分配在哪个空间？",
      options: ["ImageSpace", "ZygoteSpace", "RegionSpace", "LargeObjectSpace"],
      answer: 2,
      explanation:
        "64 位设备的 main space 是 RegionSpace，按 region 管理并支持并发复制。ImageSpace 与 ZygoteSpace 存放预加载与共享对象，LOS 存大对象。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "TLAB 用尽后，分配会进入哪里？",
      options: [
        "直接抛 OutOfMemoryError",
        "慢路径，可能申请新 TLAB 或触发 GC",
        "自动转到 LargeObjectSpace",
        "转到 ZygoteSpace",
      ],
      answer: 1,
      explanation:
        "TLAB 边界用尽后走慢路径，申请新缓冲或在共享空间分配，必要时触发 GC。大对象本来就直接进 LOS，不是 TLAB 用尽的结果。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "应用分配速率很高时，最可能发生什么？",
      options: [
        "慢路径比例上升，GC 更频繁",
        "堆会自动变大到无限",
        "TLAB 消失，全部走解释执行",
        "GC 停止触发以保护 CPU",
      ],
      answer: 0,
      explanation:
        "分配快会频繁耗尽 TLAB 并进入慢路径，慢路径的锁竞争与 GC 触发都会增加，形成越分配越卡的循环。堆有上限，GC 也不会因为分配快而停止。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "并发复制 GC 仍然需要 stop-the-world 的阶段是？",
      options: [
        "所有标记与复制阶段",
        "根扫描与需要一致性视图的阶段",
        "应用启动阶段",
        "只有 OOM 前",
      ],
      answer: 1,
      explanation:
        "并发阶段处理大部分工作，但根扫描与部分引用处理需要暂停。读屏障让 mutator 能安全访问转发后的对象，减少但不消除暂停。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "Java 堆看起来很低，应用却被 OOM 杀掉，优先查什么？",
      code: "adb shell dumpsys meminfo com.demo.app",
      options: [
        "Native、Graphics、VmSize 与线程 fd 数量",
        "只查 Java 对象泄漏",
        "只清应用缓存",
        "提高 versionCode",
      ],
      answer: 0,
      explanation:
        "Bitmap、解码器、JNI 分配与线程栈都不计入 Java 堆，却同样消耗进程内存。meminfo 的 Native Heap、Graphics、VmSize 与线程 fd 数量能区分 OOM 类型。",
    },
  ],
  "art-jit-codecache": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "JIT 编译后的机器码主要放在哪里？",
      options: ["Java 堆", "code cache", "oat 文件", "ZygoteSpace"],
      answer: 1,
      explanation:
        "JIT 产物放在可执行的 code cache，与 Java 堆分开。oat 是 dex2oat 的 AOT 产物，ZygoteSpace 存放 fork 前的共享对象。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "code cache 达到上限后，最可能的表现是？",
      options: [
        "应用立即崩溃",
        "JIT 停止编译或回收代码，执行变慢",
        "自动切换到 32 位",
        "SELinux 拒绝执行",
      ],
      answer: 1,
      explanation:
        "code cache 满后 JIT 会停止或回收，方法回到解释执行，表现为性能下降而不是崩溃。它不是权限或 ABI 问题。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "ProfileSaver 落盘的 profile 里记录的是什么？",
      options: [
        "热点方法、类加载与内联缓存信息",
        "APK 的签名摘要",
        "布局层级与 View 数量",
        "电池与网络统计",
      ],
      answer: 0,
      explanation:
        "profile 记录运行时收集的热点方法、类加载与部分内联信息，供 profman 合并、dex2oat 按 speed-profile 编译。它不包含签名、布局或电池数据。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "speed-profile 编译的依据是什么？",
      options: [
        "APK 的 versionCode",
        "profile 中记录的热点方法",
        "设备的 CPU 核心数",
        "应用的目标 SDK",
      ],
      answer: 1,
      explanation:
        "speed-profile 按 profile 覆盖的方法做 AOT，未覆盖的走 JIT 与解释器。它不按版本号、核心数或 targetSdk 选择方法。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "线上启动变慢但代码没改，第一步最该看什么？",
      code: "adb shell dumpsys package com.demo.app | grep -A 8 'Dexopt state'",
      options: [
        "Dexopt state 的过滤器、原因与 profile 是否存在",
        "GPU 型号与驱动版本",
        "屏幕刷新率",
        "网络 RTT",
      ],
      answer: 0,
      explanation:
        "先确认当前是 speed-profile、verify 还是 quicken，是否因存储或电量跳过了编译，以及 profile 是否还在。手动 compile 一次做对照，能区分编译缺失与业务初始化重。",
    },
  ],
  "selinux-domain": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "SELinux 的默认行为是什么？",
      options: [
        "默认允许，除非显式 deny",
        "默认拒绝，除非显式 allow",
        "只检查 root 进程",
        "只检查文件读权限",
      ],
      answer: 1,
      explanation:
        "类型强制是默认拒绝，只有匹配的 allow 才放行。它不区分 root 与否，也不只覆盖读权限。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "普通第三方应用通常运行在哪个域？",
      options: ["platform_app", "untrusted_app", "system_app", "init"],
      answer: 1,
      explanation:
        "第三方应用按签名与 targetSdk 落到 untrusted_app 或其版本化变体。platform_app、system_app 属于系统应用，init 是 1 号进程。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "Treble 之后，vendor 进程需要读 system 分区的私有文件，正确做法是？",
      options: [
        "通过 HAL 或 binder 接口暴露数据",
        "直接加一条 allow 读该文件",
        "把全局切到 permissive",
        "删掉 neverallow 断言",
      ],
      answer: 0,
      explanation:
        "system 与 vendor 是独立升级的两个世界，跨分区直读会破坏升级契约并被 neverallow 挡住。正确做法是把数据通过 HAL 或接口暴露，让边界显式化。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "看到 permissive=1 的 avc 行，说明什么？",
      options: [
        "访问被拒绝且进程崩溃",
        "策略缺规则，但当前处于宽容模式未真正阻止",
        "SELinux 已关闭",
        "该域拥有全部权限",
      ],
      answer: 1,
      explanation:
        "permissive=1 表示这条拒绝只记录不阻止，通常是 permissive 域或全局宽容模式。它暴露策略缺口，不能当成没有问题。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "文件存在但访问报 EACCES，avc 显示源域没有对应 allow。第一步应该做什么？",
      code: "adb shell ls -Z /data/local/tmp\nadb shell dmesg | grep 'avc: denied' | tail -20",
      options: [
        "用 ls -Z 与 ps -Z 核对标签与域，判断访问是否合法",
        "直接 setenforce 0",
        "把调用进程改成 root",
        "删除被访问的文件",
      ],
      answer: 0,
      explanation:
        "先确认是标签打错、域选错，还是规则确实缺失；只有访问合法才补最小 allow。setenforce 0 会关闭访问控制，改 root 也不绕过域检查。",
    },
  ],
  "parcel-security": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Parcel 中字符串的存储方式是什么？",
      options: [
        "以 null 结尾的字节流",
        "长度前缀加字符数据",
        "固定 256 字节",
        "只存哈希值",
      ],
      answer: 1,
      explanation:
        "writeString 先写长度再写字符数据，读取方按长度解析。它不是 C 风格 null 结尾，也不是定长或哈希。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "binder 事务超过 1 MB 时最可能发生什么？",
      options: [
        "自动拆成多个事务",
        "抛 TransactionTooLargeException",
        "写入共享内存",
        "静默截断数据",
      ],
      answer: 1,
      explanation:
        "binder 不会自动拆分或截断，超过映射区剩余空间就失败并抛异常。大对象应走 fd、ashmem 或 ContentProvider。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "要把一张大 Bitmap 传给另一个进程，最稳妥的做法是？",
      options: [
        "写文件或 ashmem，只传 fd 或 URI",
        "直接放进 Bundle",
        "放进 Intent 的 extra",
        "转成 ByteArray 数组一次性写入",
      ],
      answer: 0,
      explanation:
        "大对象会迅速耗尽 binder 的 1 MB 缓冲。把它写到文件或共享内存，只传 fd 或 URI，既避开上限也避免多次拷贝。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "readBundle 使用不可信 classloader 的主要风险是什么？",
      options: [
        "可能实例化攻击者指定的类，触发静态初始化或构造器副作用",
        "会让 Bundle 变成明文",
        "会跳过 SELinux 检查",
        "会永久增大 Java 堆",
      ],
      answer: 0,
      explanation:
        "反序列化需要 classloader 实例化 Parcelable 或 Serializable，不可信加载器会让攻击者指定类并触发初始化副作用。修复方向是限制可反序列化的类与来源。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "clearCallingIdentity 的正确用法是？",
      options: [
        "在任何校验之前调用以提升权限",
        "先校验调用方，再切换身份执行内部操作，最后 restore",
        "永久改变进程的 uid",
        "替代 SELinux 检查",
      ],
      answer: 1,
      explanation:
        "它临时切换线程身份，让系统内部调用通过后续检查，不改变原调用方权限。必须先校验，再 clear，最后在 finally 里 restore。",
    },
  ],
};
