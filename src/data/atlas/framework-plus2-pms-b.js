// Native Atlas · Android Framework · 模块「PMS 与安装」· 第二批 B
// 六个进阶专题：v4 签名与 fs-verity、split 依赖图、增量安装缺页、
// APEX 激活、多用户数据账本、备份恢复校验链。
// 与 framework.js 同一套 schema：sections 只用 p / h / code / callout / table / list 六种块。
// 代码与正文均使用普通字符串，不使用模板字面量。

export const FRAMEWORK_PLUS2_PMS_B_TOPICS = [
  {
    id: "pms-apk-signature-v4",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 15,
    title: "APK 签名 v4 与 fs-verity：把验签推进到每一次缺页",
    subtitle: "idsig 不是第二份证书，而是把 Merkle 树交给内核，让读取与校验变成同一件事。",
    minutes: 52,
    difficulty: 3,
    tags: ["APK Signature Scheme v4", "idsig", "fs-verity", "Merkle 树", "IncFs"],
    keyPoints: [
      "v4 与 v2/v3 共用同一张证书与签名身份，idsig 只承载 Merkle 树、树参数与根签名，不构成新的信任根。",
      "Merkle 树按固定块大小分层，根哈希覆盖文件长度、块大小与 salt；任何重打包、zip 对齐或截断都会让树与文件对不上。",
      "fs-verity 把树根装进内核，缺页时按块校验，读文件与验签合并成一条路径，校验失败以 EIO 而不是安装错误呈现。",
      "增量安装依赖 idsig 做块级证明；idsig 缺失或版本不匹配时系统回退全量安装，而不是放行未校验的块。",
      "工程上 APK 与 idsig 必须同源、同版、同渠道归档；换签、二次对齐与 CDN 覆盖都会制造「包能装、增量必失败」的分裂状态。",
    ],
    sections: [
      {
        type: "p",
        text: "签名 v4 常被当成「第四代证书」，但它没有引入新的证书，也没有改变系统判断「这个包是谁」的方式。它做的是把 v2 已经算过的整包摘要，进一步组织成一棵可切分的 Merkle 树，写进与 APK 同名的 .idsig 文件。这样安装器不必等整个包下载完才能确认完整性，内核也可以在每次缺页时只验证一个块。理解 v4 的关键不是记住字段，而是分清「身份」与「证明」：身份仍由 v2/v3 的证书与 lineage 决定，idsig 只是把证明搬到读取路径上。把这两层混在一起，就会在换签、重打包和 CDN 转码时做出错误判断，也会把普通安装成功误当成块级校验已经就绪。",
      },
      {
        type: "h",
        text: "v4 在信任链里的位置",
      },
      {
        type: "p",
        text: "v2 把除签名块外的整个 APK 摘要写进 APK Signing Block，安装时一次校验；v3 在该块里加入 proof-of-rotation，用 lineage 把新旧密钥连起来；v4 则把 Merkle 树的根、树参数与签名放进旁路文件。平台仍然先验 v2/v3 决定这个包能不能覆盖安装、能不能继承权限，再用 idsig 支撑块级读取。idsig 不参与「是否信任这个开发者」的判断，它只回答「这一块字节是否属于那个已经签名的文件」。因此 idsig 丢失不会让一个合法 APK 变成非法包，但会让依赖块校验的增量路径失效。这也意味着验签工具报出的「v4 不可用」通常不是证书问题，而是旁路文件缺失或与包不同源。",
      },
      {
        type: "p",
        text: "Merkle 树按固定块大小切分文件，叶子节点是块的加盐摘要，逐层两两合并直到根；根哈希再与文件长度、块大小、salt 等参数一起被签名。验证某个块时，只需要该块的叶哈希到根的路径，而不是整棵树。这个结构让「只下载了一部分」仍然可以安全启动：每个块都能独立证明自己属于根，伪造一个块必须同时伪造整条路径。代价是树参数必须与文件严格一致，任何重打包、zipalign、截断或渠道转码都会让树根对不上，表现为 idsig 与 APK 不匹配。块大小选得越小，随机读的定位越细，但树的层数与存储开销也越高，发布工具通常按固定页大小取折中值。",
      },
      {
        type: "code",
        title: "生成 v4 旁路文件并核对同源性",
        language: "bash",
        code:
          "# 生成 v4 旁路文件，并打印实际启用的签名方案\n" +
          "apksigner sign --ks release.jks --v4-signing-enabled true app-release.apk\n" +
          "apksigner verify --verbose --print-certs app-release.apk\n" +
          "ls -l app-release.apk app-release.apk.idsig\n" +
          "\n" +
          "# 用 idsig 反向校验 APK；不匹配时增量安装会回退全量\n" +
          "apksigner verify --v4-signature-file app-release.apk.idsig app-release.apk\n" +
          "\n" +
          "# 设备侧确认包的签名与 codePath\n" +
          "adb shell dumpsys package com.acme.reader | grep -i -E \"signature|codePath\"",
      },
      {
        type: "h",
        text: "fs-verity：把根装进内核",
      },
      {
        type: "p",
        text: "fs-verity 是内核提供的一种只读完整性机制：启用时把 Merkle 树根注册给文件，之后每次从磁盘读页都由内核按块校验，失败返回 EIO。它与 dm-verity 的层次不同，dm-verity 保护块设备，fs-verity 保护单个文件；前者在挂载时建立，后者可以按文件启用。Android 11 之后，v4 的树可以被 fs-verity 或 IncFs 使用：前者把根固定在文件上，后者在缺页时向用户态要块。无论哪条路径，校验都发生在数据进入 page cache 之前，应用拿不到未经验证的字节，因此失败看起来不像安装失败，而像一次普通的读盘错误。另一个常见误区是把 fs-verity 当成加密，它只保证完整性，不保证机密性；文件内容仍然可以被读取，只是不能被悄悄篡改。启用 verity 后文件不能再原地变化，任何更新都必须重新建树，这也是增量包与系统镜像都强调只读的原因。",
      },
      {
        type: "table",
        headers: ["层次", "载体", "校验时机", "失败表现"],
        rows: [
          ["v2 整包摘要", "APK Signing Block", "安装或覆盖时", "解析失败或签名不匹配"],
          ["v3 轮换 lineage", "APK Signing Block", "安装时比较身份", "覆盖安装被拒"],
          ["v4 Merkle 树", "同名 .idsig 文件", "增量读取或建树时", "回退全量或读块失败"],
          ["fs-verity 根", "内核与文件元数据", "每次缺页", "EIO 或数据不可读"],
        ],
      },
      {
        type: "h",
        text: "增量安装里的 idsig",
      },
      {
        type: "p",
        text: "增量安装把 APK 挂载成 IncFs，安装阶段只写元数据与块映射，真正的数据在首启后继续拉取。应用读到尚未到达的块时，内核发出缺页请求，用户态 downloader 按块填充，IncFs 用 idsig 里的 Merkle 路径证明这块内容属于已签名文件。校验通过的块进入 page cache，失败则不会交给应用。这样「边下边用」与「读取时验签」被合成一条路径，代价是首启性能取决于网络与预取策略，而不是磁盘。对启动路径上的 dex、so 与首屏资源来说，缺页延迟会直接叠加到冷启动时间，预取顺序因此比总下载速度更影响体感。",
      },
      {
        type: "p",
        text: "工程上最容易出错的是产物管理，而不是算法。签名、zipalign、渠道重签与 idsig 生成必须固定顺序：先对齐再签名，签完不要再改 APK；idsig 与 APK 一起上传、一起缓存、一起回滚。CDN 的自动压缩、图片化转码或分片合并都会改变字节，使 v2 与 v4 同时失效。灰度时把「增量回退率」和「首启 EIO 率」分开监控，前者指向 idsig 缺失或会话被取消，后者指向块校验或存储损坏。只要两者混在一起看，就会把分发问题误判成应用崩溃。回退也不是无损的：用户会重新下载完整包，首启时间与流量都会上升，灰度结论必须把回退成本算进去。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "idsig 是旁路证明，不是备份",
        text: "删除 idsig 不会破坏 APK 的 v2/v3 签名，普通安装仍然成功；但它会让增量安装与 fs-verity 建树失去依据。不要把 idsig 当成可随时再生的缓存：重新生成时必须使用与当前 APK 完全一致的块大小、salt 与签名密钥，否则新树与旧包对不上。最稳妥的做法是把它与 APK 视为同一个不可分割的发布产物，并在发布系统里用内容摘要而不是文件名做配对校验。只要发布链路允许两者分别更新，就迟早会出现同一版本号下「包是新的、树是旧的」的组合，发布系统应把两者绑定为一个不可拆分的制品。",
      },
    ],
    interview: [
      {
        q: "v4 与 v2/v3 是什么关系？它为什么不构成新的信任根？",
        level: "高频",
        a: "v2 保护整包摘要，v3 在 v2 之上加入密钥轮换 lineage，二者共同决定系统是否信任这个包、能否覆盖安装。v4 把同一份文件内容组织成 Merkle 树，连同根签名写进 .idsig，服务的是读取时的块级校验。证书与身份仍来自 v2/v3，idsig 只证明某个块属于那个已签名文件，所以它不是新的信任根，也不能单独让一个包获得安装资格。",
      },
      {
        q: "Merkle 树如何定位被篡改的块？为什么不需要整棵树？",
        level: "高频",
        a: "每个叶节点是固定大小块的加盐摘要，内部节点由子节点两两合并而来，根被签名。验证第 N 块时，只需要该块的叶哈希以及从它到根的兄弟路径，逐层重算就能判断根是否一致。路径长度是对数级，因此不必下载整棵树；伪造一个块必须同时伪造整条路径，成本等同于推翻根签名。",
      },
      {
        q: "为什么 fs-verity 校验失败表现为 EIO，而不是安装失败？",
        level: "进阶",
        a: "fs-verity 在安装完成后才把树根注册给文件，校验发生在每次读页时，失败点在文件 IO 而不是 PackageManager。此时包记录、进程与组件都已经就绪，应用读到损坏块时收到 EIO 或短读，看起来像存储故障。排查要区分安装期错误码与运行期内核错误，前者查签名与 idsig，后者查 verity 状态、文件是否被原地修改以及内核日志。",
      },
      {
        q: "增量安装读到尚未下载的块时，完整路径是什么？",
        level: "进阶",
        a: "应用发起读，IncFs 发现块不在本地，向内核报告缺页并阻塞该读；用户态 downloader 收到请求后按块拉取，把数据与 idsig 中的 Merkle 路径交给 IncFs 校验；校验通过则块进入 page cache 并唤醒读，失败则返回错误且不暴露数据。整个过程对应用表现为一次较慢的读，只有超时或校验失败才会变成异常。",
      },
      {
        q: "线上增量安装大面积回退全量，你会按什么顺序排查？",
        level: "系统",
        a: "先确认是「没有走增量」还是「走了但失败」：看安装会话日志、idsig 是否随包下发、CDN 是否改写了字节。再抽样跑 apksigner verify --v4-signature-file，确认树与 APK 同源；然后核对打包顺序，排除签名后又 zipalign 或渠道重签。最后才看设备侧空间、IncFs 是否可用与网络中断。把回退率按渠道、机型、CDN 节点分组，通常能直接定位到某一批产物。",
      },
      {
        q: "Play App Signing 场景下，本地 v4 校验通过但线上增量失败，原因可能是什么？",
        level: "系统",
        a: "商店会用分发密钥重签，并可能重新对齐或剥离某些签名方案，本地用上传密钥生成的 idsig 与最终下发 APK 不再对应。需要拿实际下发的 APK 与 idsig 重新校验，确认 v4 是否保留、树参数是否被重算。若商店不支持 v4 或未下发 idsig，增量能力自然失效，这不是应用代码问题，而是分发链路的能力差异。",
      },
    ],
    quiz: [
      {
        q: "v4 的 idsig 文件里最核心的内容是什么？",
        options: [
          "一张新的开发者证书",
          "Merkle 树、树参数与根签名",
          "完整的 APK 副本",
          "运行时权限清单",
        ],
        answer: 1,
        explanation:
          "idsig 承载 Merkle 树、块大小与文件长度等参数以及根签名，用来做块级证明。它不携带新证书，也不是 APK 副本，更与权限清单无关。",
      },
      {
        q: "下面哪种操作最可能让已有 idsig 与 APK 失配？",
        options: [
          "把 APK 复制到另一个目录",
          "签名之后再次执行 zipalign",
          "修改应用的 versionName",
          "在设备上清除应用缓存",
        ],
        answer: 1,
        explanation:
          "idsig 绑定的是最终字节序列与对齐方式，签名后再对齐会改变文件内容与块边界，使树根失效。复制文件、改 versionName 后重新构建、清缓存都不会让已生成的 idsig 与包失配。",
      },
      {
        q: "fs-verity 校验失败时，应用最可能观察到什么？",
        options: [
          "安装阶段返回签名错误",
          "读取文件时得到 EIO",
          "应用被自动卸载",
          "权限被重置为拒绝",
        ],
        answer: 1,
        explanation:
          "fs-verity 在读取路径上校验，失败以 EIO 呈现；安装阶段早已完成，不会回头报签名错误，也不会触发卸载或权限重置。",
      },
    ],
  },
  {
    id: "pms-split-apk",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 16,
    title: "Split APK 的依赖图：base、config 与 feature 如何合成一次安装",
    subtitle: "split 不是把包切小，而是把一套资源表、一组依赖与一次原子提交拆成多个文件。",
    minutes: 48,
    difficulty: 3,
    tags: ["split APK", "App Bundle", "uses-split", "AssetManager", "PackageInstaller"],
    keyPoints: [
      "base 是唯一持有 applicationId、versionCode 与完整 manifest 的单元，config 与 feature split 通过 splitName 挂到同一个 PackageSetting。",
      "所有 split 在一次会话里原子提交，签名、版本与包名任一不一致就整组失败，不会留下可启动的残包。",
      "uses-split 把 feature 之间的依赖显式化，依赖必须先装且版本对齐；config split 由设备维度决定，不参与业务依赖。",
      "AssetManager 在运行时合并各 split 的资源表，资源 ID 在编译期固定；按路径反射或写死 so 路径的代码会在拆分后失效。",
      "缺块、签名不一致与版本错配是三类主因；取证看 pm path 的多行输出、会话错误码与资源查找失败的具体名称。",
    ],
    sections: [
      {
        type: "p",
        text: "Split APK 常被理解成「把安装包压小」，但它的本质是把一个应用拆成多个可独立传输、又必须一起生效的安装单元。base 带 manifest、dex 与默认资源，config split 只带某一组 ABI、密度或语言的资源，feature split 则可以把业务模块的代码与资源单独下发。系统在安装时把它们合并成同一个包，在运行时把多张资源表拼成一套视图。于是「装了什么」不再是一个文件，而是这台设备上的一组 split 组合；同一版本在不同机型上可能是不同的文件集合，崩溃栈里的路径也随之不同。同一 versionCode 在 arm64 与 armeabi-v7a 设备上可能装到不同文件，因此回归测试与崩溃复现都必须带上实际 split 列表，而不能只按版本号抽样。",
      },
      {
        type: "h",
        text: "base、config 与 feature 的边界",
      },
      {
        type: "p",
        text: "base 是唯一带完整 manifest 的单元，applicationId、versionCode、签名与组件声明都在这里，它的 manifest 没有 split 属性。config split 的 manifest 带 split 名，例如 config.arm64_v8a、config.xxhdpi、config.zh，内容主要是该维度的资源与 native 库。feature split 同样有 split 名，但它可以包含代码、资源和自己的组件，通常对应一个可按需下载的业务模块。三者的包名必须一致，versionCode 必须对齐，签名必须同源，base 的版本号就是整组的上限；PMS 以 base 为锚点建立 PackageSetting，其余 split 作为附属文件记录，而不是三个独立应用。feature split 还能声明自己的权限、组件与 uses-split，PMS 在合并 manifest 时会一并解析；任何跨 split 的组件引用都要在 base 或依赖方可见，否则安装成功但启动时找不到类。",
      },
      {
        type: "p",
        text: "运行时并不是把多个 APK 挂成多个进程，而是由 AssetManager 把各 split 的资源表合并成一套索引。资源 ID 在编译期分配，代码里的 R 常量不变，所以按 ID 访问通常透明；但按资源名反射、按绝对路径读 assets、或者把 so 固定到某个 lib 目录的代码，会在拆分后找不到目标。Android 10 之后还有 isolated splits，把按需模块放进独立目录并以隔离方式加载，进一步打破「所有文件都在 base 的 codePath 下」这一假设。判断一段代码是否安全，标准是它是否依赖「安装目录只有一个」这个事实。R.id 数值稳定由打包工具保证，手改 split、混用两次构建的产物或替换 resources.arsc，都会让 ID 与资源表错位，这类问题往往只在部分机型上出现。",
      },
      {
        type: "code",
        title: "用一次会话提交 base 与所有 split",
        language: "java",
        code:
          'private static final String ACTION_INSTALL_DONE = "com.acme.reader.INSTALL_DONE";\n' +
          'PackageInstaller installer = context.getPackageManager().getPackageInstaller();\n' +
          'PackageInstaller.SessionParams params =\n' +
          '        new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);\n' +
          'params.setAppPackageName("com.acme.reader");\n' +
          'int sessionId = installer.createSession(params);\n' +
          'try (PackageInstaller.Session session = installer.openSession(sessionId)) {\n' +
          '    for (String apkPath : apkPaths) {\n' +
          '        File apk = new File(apkPath);\n' +
          '        try (InputStream in = new FileInputStream(apk);\n' +
          '             OutputStream out = session.openWrite(apk.getName(), 0, apk.length())) {\n' +
          '            byte[] buffer = new byte[8192];\n' +
          '            int read;\n' +
          '            while ((read = in.read(buffer)) != -1) {\n' +
          '                out.write(buffer, 0, read);\n' +
          '            }\n' +
          '        }\n' +
          '    }\n' +
          '    Intent done = new Intent(ACTION_INSTALL_DONE).setPackage(context.getPackageName());\n' +
          '    PendingIntent pending = PendingIntent.getBroadcast(\n' +
          '            context, 0, done, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);\n' +
          '    session.commit(pending.getIntentSender());\n' +
          '}',
      },
      {
        type: "h",
        text: "一次会话的原子性",
      },
      {
        type: "p",
        text: "安装 split 必须走 PackageInstaller 的会话：先 createSession 声明包名、版本与安装模式，再对每个 split 调用 openWrite 写入，最后 commit。系统在一次事务里校验所有 split 的签名、包名与版本，全部一致才落盘；任何一块签名不同，整组失败，不会留下半个应用。这也是 install-multiple 的工作方式。原子性带来一个硬约束：不能先装 base 再补 config，安装器要么收齐所有必需 split，要么拒绝。PMS 以 base 的包名合并，config split 在内部是同一个 PackageSetting 的附属文件列表。会话还有超时与回滚：写入中进程被杀、空间不足或校验失败，系统会清理临时目录，不留下可启动的残包。会话日志会记录 commit 前后的校验结果与失败 split 名，侧载工具报错时优先看这里；用户侧的「安装失败」提示通常已经丢掉了具体是哪一块不合法。",
      },
      {
        type: "table",
        headers: ["类型", "主要内容", "是否必需", "缺失时的表现"],
        rows: [
          ["base", "manifest、dex、默认资源", "必需", "整组无法安装"],
          ["config", "ABI、密度、语言资源", "按设备", "资源错乱或 so 加载失败"],
          ["feature", "业务代码与资源", "按产品", "对应入口不可用"],
          ["isolated", "隔离目录中的按需模块", "按产品", "模块加载失败或找不到类"],
        ],
      },
      {
        type: "h",
        text: "依赖与按需下发",
      },
      {
        type: "p",
        text: "uses-split 让一个 feature 显式依赖另一个 feature，PMS 在安装时据此检查依赖是否满足、版本是否对齐。config split 不参与这套业务依赖，它由设备维度在安装时自动选择，应用不应该假设某个密度或 ABI 的 split 一定存在。按需 feature 通常由 Play Core 之类的分发库在运行时请求，下载完成后再交给 PackageInstaller 安装；base 必须先装好，否则新 split 没有可挂靠的 PackageSetting。依赖关系形成一张有向图，环或缺失节点都会让安装器拒绝，而不是在运行时才报错。依赖图里出现环、缺少被依赖的 feature、或 base 版本高于 feature 声明的版本，安装器都会判为无效；这些错误在下载阶段看不出来，只有 commit 时才暴露。",
      },
      {
        type: "p",
        text: "排查 split 问题要先确认安装形态：pm path 输出几行、每行对应哪个 split；dumpsys package 里看 splits 列表、codePath 与 versionCode；资源找不到时，看失败的是 ID 还是名称，前者多半是 split 未装，后者可能是反射或路径假设。签名不一致会在会话阶段直接失败，错误码指向 INSTALL_FAILED_INVALID_APK 或 UPDATE_INCOMPATIBLE；版本错配则常在覆盖安装时暴露。用 adb shell pm path 与 dumpsys package 对照，能快速区分「少装了哪块」与「代码路径写错」；前者补装 split，后者改代码，二者的修复动作不能互换，这也是发布包里要保留 split 清单并随版本一起长期归档的原因。不要用「卸载重装 base」来修缺 config，重装 base 不会自动带回按需模块，反而可能清掉已下载的 feature。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "缺一块不是降级，是安装失败",
        text: "base 能单独启动的旧观念来自 universal APK 时代。拆分之后，base 的 manifest 可能引用 config split 里的资源，feature 也可能被启动入口直接依赖；缺一块时系统不会「尽量运行」，而是安装失败或运行时抛 Resources.NotFoundException、ClassNotFoundException。把缺失当成可降级状态，会让应用在错误路径上继续初始化，最终以更难定位的崩溃收场。正确的兜底是提前判断 split 是否可用，把入口降级为「功能未下载」，而不是让类加载或资源查找在启动路径上抛异常；这也是回归必须记录实际安装列表的原因。",
      },
    ],
    interview: [
      {
        q: "base、config split 与 feature split 的职责分别是什么？",
        level: "高频",
        a: "base 持有 applicationId、versionCode、完整 manifest、主 dex 与默认资源，是整组安装的锚点。config split 按 ABI、屏幕密度、语言切分资源与 native 库，由设备在安装时选择。feature split 承载可按需下发的业务代码与资源，可以有自己的组件，但必须与 base 同包名、同版本、同签名，并通过 uses-split 声明依赖。",
      },
      {
        q: "为什么 split 安装必须走一次会话，不能逐个安装？",
        level: "高频",
        a: "PMS 要把多个 APK 合并成同一个 PackageSetting，签名、版本与包名必须一起校验；逐个安装会让系统在中途看到不完整的包，无法判断剩余 split 是否还会到来。会话把写入与提交分开，commit 时一次性校验并落盘，失败则整体回滚。这也保证了不会出现「base 已可用、config 缺失」的半安装状态。",
      },
      {
        q: "资源 ID 不变，为什么拆分后仍会出现资源找不到？",
        level: "进阶",
        a: "资源 ID 在编译期分配，按 ID 访问通常透明；但按名称反射、按绝对路径读 assets、或假设所有资源都在 base 的 AssetManager 里，就会在 config 或 feature 未安装时失败。isolated splits 还会改变文件位置。排查时看异常是 ID 还是名称，前者查 split 是否安装，后者查代码是否绕过了资源表。",
      },
      {
        q: "uses-split 与 config split 的选择逻辑有什么不同？",
        level: "进阶",
        a: "uses-split 是业务依赖，声明一个 feature 需要另一个 feature，PMS 在安装时检查依赖是否存在、版本是否匹配，缺失就拒绝。config split 由设备维度决定，安装器按 ABI、密度、语言自动挑选，应用不能把它当业务依赖，也不能假设某个 config 一定存在。把两者混用，会让按需模块在部分机型上永远装不上。",
      },
      {
        q: "线上出现部分机型启动即崩，怀疑 split 组合不对，怎么取证？",
        level: "系统",
        a: "先拿崩溃设备的 pm path 输出与 dumpsys package 的 splits 列表，确认实际装了哪些 split；再对照该机型应有的 ABI 与密度，看是否缺 config。资源异常看具体资源名与 ID，类加载异常看 feature 是否未安装。最后查会话日志，确认是分发时漏发、按需下载失败，还是安装时被签名或版本校验拒绝。不要只看崩溃栈，它通常只暴露最后一个缺失点。",
      },
      {
        q: "按需 feature 下载成功但启动失败，可能卡在哪几层？",
        level: "系统",
        a: "先确认 split 是否真的 commit 成功，下载完成不等于安装完成；再看 uses-split 依赖是否满足、版本是否与 base 对齐；然后看类加载与资源合并，isolated split 需要正确的 context 与 SplitCompat；最后看组件声明，feature 的 Activity 或 Service 必须在合并后的 manifest 里可见。任何一层缺失都会表现成启动失败，但修复手段完全不同。",
      },
    ],
    quiz: [
      {
        q: "哪一个 split 持有 applicationId 与完整 manifest？",
        options: ["base", "config.arm64_v8a", "feature.pay", "isolated 模块"],
        answer: 0,
        explanation:
          "base 是整组安装的锚点，持有 applicationId、versionCode 与完整 manifest；config、feature 与 isolated split 都通过 splitName 挂到它下面。",
      },
      {
        q: "覆盖安装时某个 split 的签名与 base 不一致，最可能的结果是？",
        options: [
          "只跳过该 split，其余照常安装",
          "整组安装失败",
          "系统自动用 base 的签名重签",
          "该 split 被标记为待更新",
        ],
        answer: 1,
        explanation:
          "PMS 在一次会话里统一校验所有 split 的签名，任一块不一致就整组失败，不会留下部分安装，也不会自动重签。",
      },
      {
        q: "下面哪种代码在拆分后最容易失效？",
        options: [
          "通过 R.id 访问资源",
          "按资源名称反射查找",
          "使用 AssetManager 打开 assets",
          "通过 Context 获取包信息",
        ],
        answer: 1,
        explanation:
          "按名称反射依赖资源表的具体组织方式，split 未安装或合并顺序变化时容易找不到；按 ID 访问由编译期常量保证，通常透明。",
      },
    ],
  },
  {
    id: "pms-incremental-install",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 17,
    title: "增量安装的缺页路径：IncFs、readahead 与首启体验",
    subtitle: "安装结束不等于文件就位；第一次读某个块时，内核才决定是命中、等待还是失败。",
    minutes: 50,
    difficulty: 3,
    tags: ["Incremental FS", "IncFs", "v4 idsig", "缺页", "readahead"],
    keyPoints: [
      "增量安装把 APK 以 IncFs 挂载，安装阶段只写元数据与块映射，数据在首启后继续按需拉取。",
      "每次缺页由内核向上请求块，用户态 downloader 填充；块内容用 v4 Merkle 树证明，校验失败不会交给应用。",
      "安装会话在 commit 后仍要保持，提前关闭或取消会让未完成块永久缺失，应用表现为启动卡住或崩溃。",
      "缺页延迟直接叠加到冷启动，readahead 与预取顺序决定首屏时间；随机读多的场景收益最小。",
      "失败模式是 idsig 缺失、块校验失败、空间不足与网络中断；系统会回退全量，回退不是无损的。",
    ],
    sections: [
      {
        type: "p",
        text: "增量安装要解决的问题不是「怎样把 APK 装得更快」，而是「怎样让用户不必等整个包下载完就能开始用」。系统把 APK 挂载成 IncFs，安装阶段只写入块映射与元数据，真正的字节留在远端；应用启动后读到哪个块，才去拉哪个块。这样首启时间与下载时间部分重叠，代价是读取路径多了一次缺页与等待。理解增量安装，关键是接受一个事实：安装成功只代表文件系统视图建立好了，不代表所有数据都在本地；后续每一次读都可能触发网络请求与完整性校验，这也是为什么增量安装的验收指标必须包含首屏时间，而不能只看安装耗时。",
      },
      {
        type: "h",
        text: "IncFs 的读路径",
      },
      {
        type: "p",
        text: "IncFs 是一个按块组织的只读文件系统：每个文件有一张块映射表，记录哪些块已就绪、哪些块还在远端。应用发起 read 时，如果目标块不在本地，内核不会返回短读，而是挂起这次读并向用户态发出缺页请求；下载器按块拉取，把数据写入 IncFs 的预留区域，再唤醒等待的读。整个过程对应用表现为一次较慢的读，只有超时或校验失败才会变成异常。块映射与文件长度让系统知道「还缺多少」，因此可以精确显示进度，也可以在会话取消时判断哪些块必须丢弃。块映射还会记录优先级，启动路径上的块可以被提前标记，下载器据此调整拉取顺序。",
      },
      {
        type: "p",
        text: "数据进入 IncFs 之前必须过完整性校验。v4 的 Merkle 树按块给出证明，IncFs 用块索引与路径验证这块内容确实属于已签名文件；没有 idsig 或树参数不匹配时，校验无法完成，系统只能回退全量。校验通过的块进入 page cache，后续读直接命中；校验失败的块不会写入，也不会交给应用。这里的关键是「证明与数据一起到达」：只下载块而不下载证明，等于把未验证的字节放进启动路径；只下载证明而不下载块，则读仍然会阻塞；树与数据分开传输时，任何一半缺失都只能回退。",
      },
      {
        type: "code",
        title: "触发增量安装并观察缺页",
        language: "bash",
        code:
          "# --incremental 需要 APK 旁边有同源的 .idsig\n" +
          "adb install --incremental app-release.apk\n" +
          "adb shell getprop ro.incremental.install.enabled\n" +
          "adb shell dumpsys package com.acme.reader | grep -E \"codePath|versionCode\"\n" +
          "\n" +
          "# 过滤 IncFs 与增量安装日志，观察缺页与回退\n" +
          "adb logcat -v time | grep -i -E \"incfs|incremental\"\n" +
          "\n" +
          "# 首启前预编译，减少 dex 侧缺页与解释执行叠加\n" +
          "adb shell cmd package compile -m speed-profile -f com.acme.reader",
      },
      {
        type: "h",
        text: "会话与首启",
      },
      {
        type: "p",
        text: "增量安装的会话在 commit 之后并没有结束：PMS 已经接受了包，但数据仍在后台拉取，会话要继续持有下载器与块映射。提前关闭会话、取消通知或强制停止安装器，都会让未完成的块停在「缺失」状态，应用下次读到时只能等待或失败。部分实现会在会话失效后把文件标记为不可用，用户看到的是「应用已安装但打不开」。因此增量安装的完成状态要分两层：包记录已提交，以及所有必需块已就绪；前者可以启动，后者才代表离线可用。把会话生命周期与包生命周期分开，是设计增量安装器的第一条原则。",
      },
      {
        type: "p",
        text: "首启体验取决于预取顺序，而不是总带宽。启动路径上的 dex、native 库、首屏资源与字体是连续读还是随机读，会直接决定缺页次数；readahead 把相邻块一次拉进来，能减少往返，但对随机分布的大资源帮助有限。系统与商店通常会在安装后预取启动必需的块，应用也可以把首屏依赖收敛到较少的文件里。若首启还要做 dex2oat 或解压大资源，缺页延迟会与编译时间叠加，表现为「进度条走完了但桌面卡住」。把重 IO 挪到首启之后，往往比提高下载速度更有效。预取策略要按版本、机型与网络类型调整，不能一套参数走天下。",
      },
      {
        type: "table",
        headers: ["阶段", "系统动作", "应用可见结果", "常见失败"],
        rows: [
          ["commit", "写入包记录与块映射", "安装完成，可启动", "会话提前结束"],
          ["首次读", "缺页并请求远端块", "读被挂起，首屏变慢", "网络超时或块缺失"],
          ["块校验", "Merkle 路径验证", "校验通过才返回数据", "idsig 不匹配"],
          ["后续读", "命中 page cache", "与本地文件无异", "缓存被回收后再次缺页"],
        ],
      },
      {
        type: "h",
        text: "失败与回退",
      },
      {
        type: "p",
        text: "增量安装失败时，系统通常回退到全量下载，而不是让应用带着缺口运行。触发回退的条件包括 idsig 缺失、块校验失败、存储空间不足、网络长时间不可用以及设备不支持 IncFs。回退对用户是透明的，但成本真实存在：已经下载的块可能作废，流量与时间重新计算，首启还要再等一次完整安装。更隐蔽的是「部分块已缓存但树对不上」，系统无法复用旧块，只能整包重来。灰度时要把回退率与回退后的首启成功率一起看，否则会把「能装但很慢」误判成稳定。监控上把回退原因做成枚举，区分分发、网络、空间与设备能力，比只看总回退率更能定位；优化顺序通常是先保证 idsig 与 APK 同源，再减少启动路径上的随机读，最后才调大预取窗口。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "增量的收益是等待时间，不是安装时间",
        text: "增量安装把下载与首启重叠，安装阶段看起来很快，但文件并没有全部就位。把「安装耗时」当作唯一指标，会得出「增量更快」的错误结论；真正该看的是从点击安装到首屏可交互的时间，以及首启期间的缺页等待与 ANR 率。对离线场景、弱网场景与首次冷启动，增量甚至可能比全量更慢。把安装耗时与首屏时间分开建指标，才能判断这次优化到底改善了哪一段。",
      },
    ],
    interview: [
      {
        q: "增量安装中，应用读到一个尚未下载的块会发生什么？",
        level: "高频",
        a: "IncFs 发现块不在本地，挂起这次读并向用户态发出缺页请求；下载器按块拉取数据与 Merkle 证明，校验通过后写入并唤醒读，失败则不返回数据。应用看到的是这次 read 变慢，只有超时或校验失败才变成异常。块就绪后进入 page cache，后续读与本地文件一致。",
      },
      {
        q: "为什么增量安装强依赖 v4 idsig？",
        level: "高频",
        a: "增量路径在数据尚未完整时就允许应用读取，必须在块级别证明「这块属于已签名文件」。v2/v3 只提供整包摘要，无法在只拿到一个块时验证；v4 的 Merkle 树给出块到根的路径，IncFs 才能边读边验。没有 idsig 就只能等全量下载后整包校验，增量失去意义。",
      },
      {
        q: "commit 之后关闭安装会话，为什么可能导致应用打不开？",
        level: "进阶",
        a: "commit 只提交包记录与块映射，数据仍在后台拉取。会话负责持有下载器、进度与未完成块的状态；提前关闭会让缺失块无人填充，应用读到这些块时只能等待或失败。部分实现会把文件标记为不可用，表现为已安装但启动崩溃。正确做法是让会话在数据就绪前保持存活，并把「包已提交」与「数据已就绪」分开建模。",
      },
      {
        q: "readahead 对首启一定有帮助吗？",
        level: "进阶",
        a: "不一定。readahead 把相邻块预取进来，适合顺序读的 dex、so 与大资源；如果启动路径是随机读，或者预取窗口过大挤占带宽，收益会下降甚至变负。它还可能与用户真正需要的块竞争，导致首屏关键块更晚到达。有效做法是先测启动路径的块访问序列，再决定预取范围，而不是统一调大窗口。",
      },
      {
        q: "线上增量安装回退率突然升高，怎么定位？",
        level: "系统",
        a: "先按渠道、机型与网络分组，确认是全局回退还是局部；再查 idsig 是否随包下发、是否与 APK 同源，CDN 是否改写了字节。然后看设备能力与存储空间，排除 IncFs 不可用与空间不足。最后看会话日志中的回退原因，区分校验失败、网络超时与用户取消。把回退原因做成枚举指标，比只看一个总回退率更能定位。",
      },
      {
        q: "首启卡顿但安装很快，怀疑缺页，如何验证并优化？",
        level: "系统",
        a: "用 Perfetto 或 atrace 看首启期间的块 IO 与阻塞点，确认是否在等远端块；对比预取开启与关闭的冷启动分布，而不是平均值。优化方向是减少启动路径的随机读、把首屏资源收敛、提前预取关键块，并把 dex 编译与大解压挪到首启之后。若缺页集中在少数几个大文件，可以考虑在安装后主动预取这些文件的前若干块。",
      },
    ],
    quiz: [
      {
        q: "增量安装中负责块级完整性证明的是？",
        options: ["v2 整包摘要", "v4 Merkle 树", "v3 lineage", "ZIP 中央目录"],
        answer: 1,
        explanation:
          "v4 的 Merkle 树提供块到根的证明，IncFs 才能在只拿到部分数据时验证。v2 只有整包摘要，v3 解决密钥轮换，ZIP 目录不提供密码学证明。",
      },
      {
        q: "安装会话在 commit 后立即被关闭，最可能的后果是？",
        options: [
          "已下载块自动补全",
          "未完成块无人填充，应用读取失败",
          "系统自动转为全量安装",
          "包记录被回滚",
        ],
        answer: 1,
        explanation:
          "commit 只提交包记录与映射，数据仍依赖会话继续拉取。关闭会话会让缺失块停在未完成状态，应用读到时报错；系统不保证自动补全或回滚。",
      },
      {
        q: "下面哪种场景最适合用增量安装？",
        options: [
          "离线设备首次安装大型游戏",
          "弱网下希望尽快进入首屏的资讯应用",
          "需要保证随时可离线启动的工具",
          "存储空间不足且无法清理的设备",
        ],
        answer: 1,
        explanation:
          "增量安装用「边下边用」换取更早的首屏，适合网络可用、首屏依赖相对集中的场景。离线、强一致离线启动与空间不足都不是它的优势场景。",
      },
    ],
  },
  {
    id: "pms-apex",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 18,
    title: "APEX 的挂载与激活：系统组件如何随框架一起升级",
    subtitle: "APEX 是带签名的只读镜像，先被 apexd 挂载、再被激活，最后才进入 linker 的搜索路径。",
    minutes: 54,
    difficulty: 3,
    tags: ["APEX", "apexd", "linker namespace", "staged install", "回滚"],
    keyPoints: [
      "APEX 是携带文件系统镜像与签名的容器，承载共享库、JNI 与系统组件，更新节奏跟随系统而不是普通应用。",
      "apexd 在开机早期扫描 /apex 与 /data/apex，校验签名与版本后挂载，激活前依赖它的库不可见。",
      "更新走 staged 会话，新版本先落盘再由重启或激活切换；失败可回滚到上一版。",
      "每个 APEX 有独立 linker namespace，native 库搜索路径由 APEX 提供，不能按 /system/lib 的旧路径假设。",
      "失败模式是签名或版本不匹配、空间不足与激活失败；后者可能让开机停在动画，取证看 apexd 与 init 日志。",
    ],
    sections: [
      {
        type: "p",
        text: "APEX 看起来像「系统应用的另一种打包格式」，但它解决的问题更底层：让共享库、JNI 与部分系统组件脱离 system 分区，随框架版本一起升级，而不必整机 OTA。一个 APEX 是一个带签名的只读镜像，里面有自己的 manifest、文件系统与库；系统在开机早期把它挂载到 /apex 下，再通过 linker 暴露给依赖方。普通应用装的是代码与资源，APEX 装的是「系统运行时的一部分」，因此它的安装、激活与回滚都和 APK 不同。它既不是普通 APK，也不是内核模块，而是用户态系统组件的一种可更新封装，理解它的关键是「挂载、激活、链接」三个先后阶段，任何一步失败都会以不同的启动错误出现，因此排障时不能把三者混为一谈。",
      },
      {
        type: "h",
        text: "容器与挂载",
      },
      {
        type: "p",
        text: "APEX 文件本身是一个带签名的容器，内部包含 apex_manifest.json、payload 镜像与签名信息。manifest 声明包名、版本、提供者与依赖；payload 是一个只读文件系统，挂载后能看到 lib、bin、etc 与 JNI 库。预装的 APEX 放在 /system/apex，升级后的版本放在 /data/apex，apexd 在开机时扫描这两处，校验签名、版本与依赖，再决定挂载哪一份。挂载不是简单 loop，而是结合 dm-verity 或 fs-verity 的只读视图，确保镜像在运行期不被篡改。payload 里的文件在挂载后呈现为只读目录，APEX 自身不负责解压到 /data，因此升级不会产生一份可写的副本；需要持久化的状态仍由各服务自己管理，镜像本身只负责提供只读的代码与配置。",
      },
      {
        type: "p",
        text: "apexd 的启动早于大多数系统服务，因为 linker 与 runtime 本身可能就来自 APEX。它先建立挂载点与命名空间，再按依赖顺序激活；激活完成后设置 apex.all.ready，依赖 APEX 库的进程才能安全启动。预装版本是兜底，data 分区的新版本是升级目标；两者版本冲突时，apexd 按签名与版本策略选择，而不是简单「新的赢」。如果新版本激活失败，系统需要回退到上一版，否则下一次开机仍然会卡在同一处。apexd 还要处理依赖顺序：一个 APEX 可能依赖另一个 APEX 提供的库，激活必须按拓扑顺序进行，否则先激活的模块会在链接时失败，日志里通常只留下一个模糊的符号缺失。",
      },
      {
        type: "code",
        title: "确认 APEX 状态与激活结果",
        language: "bash",
        code:
          "# 列出 APEX 形态的包与系统就绪标志\n" +
          "adb shell pm list packages --apex-only\n" +
          "adb shell getprop apex.all.ready\n" +
          "\n" +
          "# 查看已挂载的 APEX 与某个运行时的版本\n" +
          "adb shell ls -l /apex\n" +
          "adb shell dumpsys package com.android.runtime | grep -E \"codePath|versionName\"\n" +
          "\n" +
          "# 开机阶段过滤 apexd 与 init 的日志\n" +
          "adb logcat -b all -s apexd apexd-bootstrap init",
      },
      {
        type: "h",
        text: "激活与回滚",
      },
      {
        type: "p",
        text: "APEX 的更新不是「覆盖文件」，而是 staged：新版本先写入 data 分区的暂存位置，等下一次重启或显式激活时再切换。切换发生在开机早期，系统还没有启动依赖它的服务，因此失败可以被隔离在激活阶段。激活成功后，/apex 下的挂载点指向新版本；失败则保留旧版本，并把失败原因写入日志。回滚依赖上一版仍然可用，因此系统不会在激活成功前删除旧镜像；这也意味着升级需要额外的空间，空间不足会直接让 staged 会话失败。staged 会话把「写入」与「生效」分开，写入失败只影响本次升级，生效失败才触发回滚；这种两阶段设计让系统有机会在重启前做完整性检查，也把「升级失败」限制在一次重启之内。",
      },
      {
        type: "table",
        headers: ["状态", "位置", "可见性", "失败后果"],
        rows: [
          ["预装", "/system/apex", "激活后可挂载", "系统镜像损坏"],
          ["已更新", "/data/apex/active", "激活后替代预装", "回退到预装版本"],
          ["暂存", "/data/apex/staged", "重启前不可见", "升级不生效"],
          ["激活失败", "日志与回滚状态", "依赖方启动失败", "开机卡住或服务降级"],
        ],
      },
      {
        type: "h",
        text: "linker 与依赖",
      },
      {
        type: "p",
        text: "APEX 提供的 native 库不会直接进入全局搜索路径，而是通过 linker namespace 暴露。每个 APEX 有自己的库目录，依赖方在 android_link_namespaces 配置里声明可见性；没有声明的库，即使文件存在也找不到。这样做的目的是隔离：不同 APEX 可以提供同名库而互不干扰，系统也能精确控制谁能链接谁。namespace 不是简单的路径白名单，它还决定库的可见性与符号解析顺序；同一个 so 名在不同 namespace 里可以指向不同版本，避免全局污染，也让 APEX 可以独立升级。对应用而言，这意味着「把 so 放到 /system/lib 就能被加载」的旧经验不再成立，JNI 库要么随 APK 打包，要么由公开的 NDK 接口提供。",
      },
      {
        type: "p",
        text: "排查 APEX 相关问题要同时看三层：挂载状态、激活状态与链接状态。挂载成功但未激活，/apex 下可能只有占位；激活成功但 namespace 没配置，dlopen 仍然失败；两者都正常但版本不匹配，运行时会以符号缺失或 ABI 不兼容暴露。日志上先看 apexd 的扫描与激活记录，再看 init 的 mount 与 linker 配置，最后才看应用侧的 UnsatisfiedLinkError。把「库存在」当成「库可用」，是这类问题最常见的误判。取证顺序是挂载、激活、链接：先确认 /apex 下有没有目标目录，再看 apex.all.ready 与激活日志，最后看 linker 配置与 dlopen 错误；跳过任何一层都会误判，尤其是把 mount 成功当成激活完成，或把激活成功当成链接可用。这是排查 APEX 问题的基本顺序，先确认版本与激活状态，再决定回滚还是重试。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要手工删 /data/apex 来修开机",
        text: "APEX 的激活与回滚依赖 /data/apex 下的 active、staged 与备份状态。手工删除会让系统失去可回退版本，下一次开机可能直接停在更早的阶段，甚至需要刷机。正确路径是进入 recovery 或使用 adb 侧加载，禁用可疑模块并保留现场日志；如果必须清理，也应通过系统的回滚机制，而不是直接 rm。把现场日志、active 与 staged 状态一起保留，才能判断是回滚失败还是依赖未满足；如果设备还能进 adb，先导出 /apex 的挂载列表与 apexd 的完整日志，再决定是否进入 recovery。",
      },
    ],
    interview: [
      {
        q: "APEX 与普通系统应用的根本区别是什么？",
        level: "高频",
        a: "普通系统应用是安装在分区里的 APK，提供组件与资源；APEX 是带签名的只读文件系统镜像，提供共享库、JNI、bin 与系统运行时组件，由 apexd 在开机早期挂载并激活。APEX 的更新跟随系统版本与 staged 会话，可以回滚；普通应用走 PackageManager 的安装流程。两者都可能出现在设置里，但生命周期与依赖方式不同。",
      },
      {
        q: "apex.all.ready 为 false 时，依赖 APEX 的应用会发生什么？",
        level: "高频",
        a: "依赖 APEX 共享库的进程在链接或 dlopen 时找不到符号，表现为启动失败、UnsatisfiedLinkError 或服务起不来。系统服务通常会在该标志为 true 后才启动关键路径，但第三方应用若直接依赖某个 APEX 提供的库，仍可能在开机早期遇到不可用。该标志是「激活完成」的信号，不是「挂载完成」。",
      },
      {
        q: "staged 更新与直接覆盖相比，好处在哪里？",
        level: "进阶",
        a: "staged 先把新版本写到暂存区，等重启或显式激活时再切换，切换发生在依赖服务启动之前，失败可以被隔离并回滚到旧版本。直接覆盖会在运行期改变 /apex 视图，已映射的库与正在运行的进程无法安全替换，失败也没有干净的退路。staged 的代价是需要额外空间，并且要等一次重启才生效。",
      },
      {
        q: "为什么 APEX 里的 so 不能靠 /system/lib 的路径找到？",
        level: "进阶",
        a: "APEX 的库通过 linker namespace 暴露，每个 namespace 有自己的搜索路径与可见性规则；只有配置中声明可见的依赖方才能链接。文件系统上能看到 /apex/.../lib，不代表动态链接器会去那里找。这样设计是为了隔离不同 APEX 的同名库，并控制依赖边界。应用应使用 NDK 公开接口或自带 so，而不是假设系统库路径。",
      },
      {
        q: "OTA 后开机卡在动画，怀疑 APEX 激活失败，怎么定位？",
        level: "系统",
        a: "先抓开机阶段的 apexd 与 init 日志，看扫描、校验、挂载与激活停在哪一步；再确认是签名、版本、依赖还是空间问题。检查 /data/apex 的 staged 与 active 状态，确认是否有可回退版本。不要先删 data 分区或手工改 /apex；优先用 recovery 或 adb 侧加载禁用可疑模块，保留日志与镜像后再决定回滚或重刷。",
      },
      {
        q: "APEX 升级后应用出现符号缺失，但库文件明明存在，原因可能是什么？",
        level: "系统",
        a: "可能是 namespace 可见性没有配置、依赖的 APEX 未激活、版本与头文件不匹配，或者应用链接的是旧 ABI。文件存在只说明挂载成功，不代表 linker 能找到、能加载。排查时看 dlopen 的完整错误、linker 的 namespace 配置与 APEX 激活状态，再核对该库的版本与导出符号。应用侧最终应回到公开 NDK 接口，避免依赖内部 APEX 库。",
      },
    ],
    quiz: [
      {
        q: "APEX 在开机早期由谁负责扫描、校验与挂载？",
        options: ["installd", "apexd", "Zygote", "SurfaceFlinger"],
        answer: 1,
        explanation:
          "apexd 在开机早期处理 /system/apex 与 /data/apex 的扫描、签名校验、挂载与激活；installd 管应用数据，Zygote 与 SurfaceFlinger 不参与 APEX 挂载。",
      },
      {
        q: "APEX 的 staged 更新通常什么时候生效？",
        options: [
          "写入完成后立即生效",
          "下一次重启或显式激活时",
          "应用下次启动时",
          "用户解锁后立即生效",
        ],
        answer: 1,
        explanation:
          "staged 先把新版本放入暂存区，等重启或显式激活时切换；写入完成只代表会话成功，不代表当前运行的系统已经使用新版本。",
      },
      {
        q: "APEX 提供的 native 库通过什么机制对依赖方可见？",
        options: [
          "全局 /system/lib 搜索路径",
          "linker namespace 配置",
          "CLASSPATH 环境变量",
          "SELinux 布尔值",
        ],
        answer: 1,
        explanation:
          "APEX 的库通过 linker namespace 暴露，依赖方必须在配置中声明可见性；文件存在不等于动态链接器会搜索到，全局路径与 CLASSPATH 都不适用。",
      },
    ],
  },
  {
    id: "pms-multiuser-data",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 19,
    title: "多用户的数据账本：uid、CE/DE 与跨用户边界",
    subtitle: "用户不是桌面上的一个名字，而是一组 uid、一把 CE 密钥与一份独立的包状态。",
    minutes: 50,
    difficulty: 3,
    tags: ["多用户", "uid", "CE/DE", "UserManager", "数据隔离"],
    keyPoints: [
      "用户是内核级隔离：uid 由 userId 与 appId 组合，包全局唯一，用户状态局部保存。",
      "同一应用在不同用户下 uid 不同、数据目录不同、CE 密钥不同，路径与权限判断必须以进程所属用户为准。",
      "创建用户时 PMS 按策略安装包，删除用户清 /data/user 目录，共享存储要单独清理。",
      "跨用户访问只能走 ContentProvider、MediaStore 或显式授权，绝对路径在另一个用户下不可达。",
      "失败模式是目录属主不匹配、CE 未解锁与缓存路径失效；取证先看 userId 与 uid，再看目录与密钥状态。",
    ],
    sections: [
      {
        type: "p",
        text: "多用户常被当成「桌面上多几个头像」，但它首先是内核层面的隔离：每个用户有独立的 uid 空间、独立的 CE 密钥、独立的共享存储视图。包本身是全局的，装一次所有用户都能看到记录；用户状态是局部的，装没装、可不可见、是否停止，都按用户分别保存。应用进程运行在某个用户下，它能看到哪些数据、能访问哪些路径，由进程的 uid 与所属 userId 决定，而不是由代码里写死的绝对路径决定。把「包」与「用户状态」分开，是理解多用户问题的起点。很多「应用明明装了却打不开」「数据突然清空」的故障，根因都不是包损坏，而是进程落在了另一个用户或另一把密钥下。这是多用户设计与单用户设计最大的不同，也是排查时必须先问「进程属于哪个用户」的原因。",
      },
      {
        type: "h",
        text: "uid 与目录",
      },
      {
        type: "p",
        text: "uid 由 userId 与 appId 组合而成：uid 等于 userId 乘 100000 加 appId。appId 在包级别分配、跨用户复用，userId 区分用户，所以同一个应用在主用户与工作资料下 appId 相同、uid 不同。数据目录也随之分开：/data/user/0 与 /data/user/10 下各有一份同名目录，属主分别是对应的 uid。PMS 保存的 PackageUserState 记录 installed、hidden、stopped、enabled 等状态，包记录本身只有一份。这个设计让「同一个应用的两份数据」在内核看来是两个主体，文件权限、SELinux 与配额都能分别控制。于是同一个应用的两份实例在内核看来互不相干，跨用户读写既不能靠同一个文件描述符，也不能靠相对路径碰运气。uid 一旦确定，进程就不能再切换用户；切换用户意味着换一个进程上下文，旧的连接与缓存都不能继续使用。",
      },
      {
        type: "p",
        text: "CE 与 DE 也在用户维度上再切一层。CE 密钥由用户锁屏凭证派生，用户解锁后才可用；DE 密钥在开机时可用，不依赖解锁。每个用户都有自己的 CE 与 DE 目录：主用户是 /data/user/0 与 /data/user_de/0，工作资料是 /data/user/10 与 /data/user_de/10。工作资料的 CE 密钥与主用户不同，即使同一个应用、同一个 appId，也读不到对方的 CE 数据。声明了 directBootAware 的组件可以在解锁前运行，但它只能访问 DE；把账号 token 放进 DE，会让锁屏前就能读到，安全性反而下降。判断一份数据「属于谁」，要同时看 userId 与 CE/DE，而不是只看包名。同一个包名在 /data/user/0 与 /data/user/10 下是两份完全独立的数据，锁屏状态也各自独立。",
      },
      {
        type: "code",
        title: "确认用户、uid 与数据目录的对应关系",
        language: "bash",
        code:
          "# 用户列表与当前用户\n" +
          "adb shell pm list users\n" +
          "adb shell am get-current-user\n" +
          "\n" +
          "# 包的 uid 与数据目录（注意 userId 与 uid 不是一回事）\n" +
          "adb shell dumpsys package com.acme.reader | grep -E \"userId=|dataDir=\"\n" +
          "adb shell ls -ld /data/user/0/com.acme.reader /data/user/10/com.acme.reader\n" +
          "\n" +
          "# 用户状态与运行中的用户进程\n" +
          "adb shell dumpsys user | grep -E \"UserInfo|State\"\n" +
          "adb shell ps -A -o USER,PID,NAME | grep com.acme.reader",
      },
      {
        type: "h",
        text: "创建、切换与删除",
      },
      {
        type: "p",
        text: "创建用户时，系统不只建一个目录，还要决定哪些包对这个用户可见。PMS 按策略把已安装的包标记为 installed 或 hidden，工作资料可以选择只装一部分；新用户的 CE 密钥在首次解锁时生成，DE 目录在创建时就可用。切换用户会切换 CE 密钥与存储挂载，后台进程可能被杀，缓存的路径与文件描述符随之失效。删除用户会清掉 /data/user 与 /data/user_de 下该用户的所有应用数据，但共享存储中的照片、下载等媒体要单独清理，否则会留下没有属主的文件，还会让存储统计与配额对不上。删除用户是不可逆操作，执行前要确认该用户下的账号、媒体与工作资料都已经迁移或备份。",
      },
      {
        type: "table",
        headers: ["对象", "作用域", "是否跨用户共享", "删除用户时"],
        rows: [
          ["包记录与 APK", "全局", "共享", "保留"],
          ["PackageUserState", "按用户", "不共享", "删除"],
          ["CE 数据目录", "按用户", "不共享", "删除"],
          ["DE 数据目录", "按用户", "不共享", "删除"],
          ["共享存储媒体", "按用户视图", "底层共享", "需单独清理"],
        ],
      },
      {
        type: "h",
        text: "跨用户与失败",
      },
      {
        type: "p",
        text: "跨用户访问不能靠路径。应用即使有存储权限，也只能看到自己用户下的共享存储视图；另一个用户的 /data/user/10 对它既不可读也不可列举。需要共享数据时，走 ContentProvider 并授予 URI 权限，或者用 MediaStore 让系统代管媒体，工作资料场景还要经过 DevicePolicyManager 的策略与 Intent 过滤。直接拼接绝对路径的代码在主用户上可能正常，在工作资料里必然失败，因为 uid 与挂载视图都不同。判断一个路径属于哪个用户，先看进程的 userId，再看路径前缀，不能凭应用自己的包名推断。尤其在多进程应用里，同一个包的不同进程可能运行在不同用户下，路径检查必须回到进程的 uid。",
      },
      {
        type: "p",
        text: "失败模式通常分三类。目录属主不匹配：旧包卸载不彻底，新包复用了同一路径，installd 发现 uid 不对就拒绝复用，应用表现为无法写文件。CE 未解锁：开机后、解锁前读 CE 目录得到空或错误，directBootAware 组件如果去读 CE 就会失败。缓存路径失效：用户切换或删除后，应用缓存了旧路径或旧文件描述符，继续读写得到 ENOENT 或 EACCES。排查时先确认进程的 userId 与 uid，再用 ls -ln 看目录属主与标签，最后才看应用的文件操作；dumpsys user 与 dumpsys activity providers 能补上用户状态与 Provider 可见性。若目录属主与 uid 都正确，再怀疑 SELinux 标签与挂载命名空间，不要一上来就清应用数据。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "工作资料不是「同一个应用多开」",
        text: "工作资料是独立用户，有自己的 uid、CE 密钥与数据目录，不是同一个进程里的第二个账号。应用在工作资料里启动时读到的是工作资料的数据，主用户的缓存、数据库与文件句柄都不可复用。把工作资料当成多开，会让登录态、数据库与文件路径互相污染；正确做法是以 userId 为维度隔离缓存与状态，跨资料通信走显式授权，缓存与登录态也要按 userId 分开保存，避免切换资料后读到上一份状态。",
      },
    ],
    interview: [
      {
        q: "多用户下 uid 是怎么计算的？为什么同一个应用会有不同 uid？",
        level: "高频",
        a: "uid 等于 userId 乘 100000 加 appId。appId 在包级别分配、跨用户复用，userId 区分用户，所以同一个应用在主用户与工作资料下 appId 相同、uid 不同。这样内核可以把两份数据当成不同主体，分别做文件权限、SELinux 与配额控制。看到 dumpsys package 里的 userId 与 uid 对不上时，先确认查询的是哪个用户。",
      },
      {
        q: "CE 与 DE 在多用户下如何划分？什么样的数据应放 DE？",
        level: "高频",
        a: "每个用户都有自己的 CE 与 DE 目录，CE 密钥由该用户的锁屏凭证派生，解锁后才可用；DE 密钥开机即可用。应该放 DE 的是锁屏前必须工作的最小状态：闹钟、设备标识、锁屏配置、Direct Boot 组件所需数据。账号 token、聊天记录、照片等敏感数据应留在 CE，否则解锁前就能被读到，失去加密意义。",
      },
      {
        q: "创建与删除用户时，PMS 分别做了什么？",
        level: "进阶",
        a: "创建用户时，PMS 为新用户建立 PackageUserState，并按策略把已安装的包标记为 installed 或 hidden；工作资料可以只装一部分。DE 目录立即可用，CE 密钥在首次解锁时生成。删除用户时，系统清理该用户的 /data/user 与 /data/user_de 数据，但共享存储中的媒体要单独清理，包记录与 APK 作为全局对象保留。",
      },
      {
        q: "为什么跨用户不能直接用绝对路径读文件？",
        level: "进阶",
        a: "每个用户有独立的 uid 与存储挂载视图，另一个用户的 /data/user/10 对当前进程不可读、不可列举；共享存储也只是按用户呈现的视图，不是同一份可互相访问的目录。跨用户共享必须走 ContentProvider 的 URI 授权、MediaStore 或 DevicePolicyManager 允许的通道。绝对路径在主用户上可能碰巧可用，在工作资料里必然失败。",
      },
      {
        q: "应用在工作资料里读写失败，怀疑目录属主不对，怎么排查？",
        level: "系统",
        a: "先确认进程的 userId 与 uid，再看目标目录的属主与 SELinux 标签，用 ls -ln 而不是 ls -l 避免名字解析干扰。若属主是旧包的 uid，说明卸载不彻底或安装复用了路径，installd 会拒绝复用。再看 CE 是否已解锁、用户是否被删除或停止。最后查 logcat 中 installd 与 avc denied，确认是权限、标签还是路径问题。",
      },
      {
        q: "用户切换后应用崩溃，提示文件不存在，可能是什么原因？",
        level: "系统",
        a: "应用可能缓存了旧用户的绝对路径、文件描述符或数据库连接。切换用户会切换 CE 密钥与挂载视图，旧路径在新用户下不存在或不可读。还可能是后台进程被系统杀掉后，重启时用了过期的用户上下文。修复方向是以 userId 为维度重建路径与连接，监听用户切换广播，避免跨用户复用缓存。",
      },
    ],
    quiz: [
      {
        q: "同一应用在主用户与工作资料下的 uid 关系是？",
        options: [
          "完全相同，因为 appId 相同",
          "uid 相同但数据目录不同",
          "uid 不同，由 userId 与 appId 组合而成",
          "工作资料使用随机 uid，无法计算",
        ],
        answer: 2,
        explanation:
          "uid 等于 userId 乘 100000 加 appId，appId 跨用户复用，userId 区分用户，因此同一应用在不同用户下 uid 不同，这正是隔离的基础。",
      },
      {
        q: "删除用户时，下面哪项不会随用户一起被清理？",
        options: [
          "该用户的 CE 数据目录",
          "该用户的 PackageUserState",
          "全局的包记录与 APK",
          "该用户的 DE 数据目录",
        ],
        answer: 2,
        explanation:
          "包记录与 APK 是全局对象，删除用户只清该用户的 PackageUserState 与数据目录；共享存储媒体还需要单独清理。",
      },
      {
        q: "跨用户共享文件最可靠的方式是？",
        options: [
          "直接读取对方的 /data/user 路径",
          "通过 ContentProvider 授予 URI 权限",
          "把文件复制到 /sdcard 根目录",
          "让两个用户共用同一个 uid",
        ],
        answer: 1,
        explanation:
          "跨用户访问受 uid 与挂载视图限制，ContentProvider 的 URI 授权是受控通道；直接路径不可达，共用 uid 会破坏隔离，复制到共享根目录也不解决权限问题。",
      },
    ],
  },
  {
    id: "pms-backup-restore",
    domainId: "framework",
    module: "PMS 与安装",
    moduleOrder: 20,
    title: "备份与恢复：从 BackupAgent 到恢复会话的校验链",
    subtitle: "备份不是拷贝目录，恢复也不是解压；两者都要过传输、配额、签名与版本四道关。",
    minutes: 46,
    difficulty: 3,
    tags: ["Auto Backup", "BackupAgent", "bmgr", "dataExtractionRules", "恢复"],
    keyPoints: [
      "备份由 transport 驱动，full backup 打包应用数据，key-value backup 走 BackupAgent，二者配额与排除规则不同。",
      "默认配额 25 MB，cache 与 no_backup 目录被排除，大文件应走文件同步而不是备份通道。",
      "恢复要过签名与版本校验，restoreAnyVersion 才允许降级；恢复后运行时权限与 appops 不保证原样回来。",
      "Android 12 起 dataExtractionRules 取代 fullBackupContent 的云备份与设备迁移配置，D2D 是另一条通道。",
      "失败模式是签名不一致、配额超限、CE 未解锁与 schema 不匹配；取证看 bmgr、transport 与应用首次启动日志。",
    ],
    sections: [
      {
        type: "p",
        text: "备份最容易被误解成「把 /data/data 打个包」，恢复则是「解压回去」。真实链路要复杂得多：系统通过 transport 向应用或 BackupAgent 收集数据，按配额与规则筛选后存到云端或另一台设备；恢复时再把数据交给应用，同时校验签名、版本与用户状态。应用看到的不是文件系统，而是一组由框架调度的回调与数据流。把备份当成文件拷贝，就会忽略配额、排除规则、加密状态与版本兼容，最终在「备份成功但恢复后崩溃」上反复踩坑。把备份当成产品能力而不是调试开关，是设计时的第一个决定，也是恢复演练能够覆盖真实故障、而不是只走通一次成功路径的前提。",
      },
      {
        type: "h",
        text: "三条通道",
      },
      {
        type: "p",
        text: "Android 的备份至少有三条通道：Auto Backup 由系统按规则打包应用数据，通过 transport 上传，默认配额通常是 25 MB；key-value backup 走 BackupAgent 的 onBackup 与 onRestore，适合小而关键的状态；设备到设备迁移（D2D）走另一套传输，可以在换机时直接搬运数据。三条通道的开关与规则不同：allowBackup 决定是否允许备份，fullBackupContent 或 Android 12 之后的 dataExtractionRules 决定包含与排除哪些文件，D2D 还受厂商与系统版本影响。三条通道可以同时存在，但同一份数据不应依赖其中任意一条一定能成功，关键状态最好有可重建的兜底路径。",
      },
      {
        type: "p",
        text: "配额与排除规则是设计备份内容时最容易忽略的部分。cache、no_backup 与代码缓存默认不进备份；数据库、SharedPreferences、files 下的普通文件可以进，但大文件会迅速吃满配额。key-value backup 由 BackupAgent 自己决定写什么，适合保存版本号、账号标识与少量配置；full backup 则按规则打包目录，适合整体迁移。无论哪条通道，备份都发生在应用可能正在运行的时刻，写文件要先落盘并保持一致，否则备份到的可能是半个数据库。配额统计以备份数据集为单位，超出后系统可能直接失败而不是截断，具体行为随 transport 不同而不同。",
      },
      {
        type: "code",
        title: "查看备份通道、触发备份与确认数据集",
        language: "bash",
        code:
          "# 备份开关与当前 transport\n" +
          "adb shell bmgr enabled\n" +
          "adb shell bmgr list transports\n" +
          "adb shell dumpsys backup | grep -E \"Current transport|Pending|Enabled\"\n" +
          "\n" +
          "# 触发一次备份；不同 ROM 对参数与权限的限制可能不同\n" +
          "adb shell bmgr backupnow com.acme.reader\n" +
          "adb logcat -s BackupManagerService BackupTransportService\n" +
          "\n" +
          "# 恢复前先确认数据集存在\n" +
          "adb shell bmgr list sets",
      },
      {
        type: "h",
        text: "恢复的校验链",
      },
      {
        type: "p",
        text: "恢复不是无条件解包。系统会核对包的签名与已装版本：签名不一致直接拒绝，versionCode 回退只有在 restoreAnyVersion 为 true 时才允许。恢复的数据还要与当前用户、CE 状态匹配：锁屏前 CE 不可用，恢复 CE 数据通常要等用户解锁；工作资料的恢复走独立通道，不能把主用户的数据直接灌进去。即使数据成功写入，运行时权限与 appops 也不保证原样回来，应用首次启动必须重新检查，而不是假设「备份过就等于授权过」。恢复会话本身还有超时与取消，transport 断开会留下部分写入；因此应用要在恢复完成后做一次完整性检查，而不是边收边改生产数据。",
      },
      {
        type: "table",
        headers: ["通道", "触发方式", "主要内容", "主要限制"],
        rows: [
          ["Auto Backup", "系统定期或手动", "按规则打包应用数据", "配额与排除规则"],
          ["key-value", "BackupAgent 回调", "少量键值与配置", "需自行保证一致性"],
          ["D2D 迁移", "换机流程", "应用数据与部分 APK", "厂商与版本支持不同"],
          ["adb 调试", "bmgr 命令", "测试与取证", "非用户日常路径"],
        ],
      },
      {
        type: "h",
        text: "失败与兼容",
      },
      {
        type: "p",
        text: "失败模式集中在四类。签名不一致：恢复包来自另一个签名的应用，系统直接拒绝，常见于换了发布密钥或用了不同渠道包。配额超限：备份被截断或直接失败，应用却以为数据已经上传。CE 未解锁：恢复发生在锁屏前，CE 数据不可写，表现为恢复不完整或延迟。schema 不匹配：旧数据遇到新版本代码，数据库迁移失败或字段缺失，应用启动即崩溃。排查时先看 bmgr 与 transport 日志，再看 dumpsys backup 的当前通道与待处理项，最后才看应用首次启动的异常。签名、配额、CE 与 schema 四类问题在日志里往往只表现为一句失败，必须结合数据集、版本与用户状态对照，才能判断是哪一层拒绝。不要只凭应用崩溃栈就断定数据损坏，很多情况下数据是完整的，只是版本或权限不匹配。",
      },
      {
        type: "p",
        text: "兼容性设计要把「恢复」当成一次不可信输入。数据库与 SharedPreferences 都带版本号，恢复后先做迁移与校验；关键文件加校验和，缺失或损坏时回退到默认值；恢复流程要可重入，失败后能重新走首次启动，而不是卡在半初始化状态。测试时不要只在同一台设备上点一次「备份再恢复」，要覆盖跨版本、跨签名、配额不足与锁屏前恢复。真正可靠的备份策略，往往还要给大文件准备独立的同步通道，而不是把一切都塞进 25 MB 的配额里。上线前至少做一次跨版本与跨签名的恢复演练，确认失败时能回到首次启动，而不是陷入崩溃循环。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "备份成功不等于可恢复",
        text: "备份只证明数据被 transport 收走，不证明数据完整、版本兼容或权限仍在。恢复失败可能发生在签名、版本、CE 状态与 schema 任何一层，而且往往在应用首次启动时才暴露。把「备份成功率」当成唯一指标，会掩盖恢复侧的问题；至少要同时监控恢复成功率、恢复后首启崩溃率与数据校验失败率，三者中任何一项恶化都说明备份能力不可用；恢复演练还要保留失败样本，便于复盘。备份指标要按版本、机型与 transport 分组，否则整体成功率会掩盖某一类设备上的系统性失败。",
      },
    ],
    interview: [
      {
        q: "Auto Backup、key-value backup 与 D2D 有什么区别？",
        level: "高频",
        a: "Auto Backup 由系统按规则打包应用数据并通过 transport 上传，配额与排除规则由配置决定；key-value backup 走 BackupAgent 的 onBackup 与 onRestore，由应用决定存什么，适合少量关键状态；D2D 是设备到设备的迁移通道，可以在换机时直接搬运数据与部分 APK，受厂商与系统版本影响。三者的开关、配额与恢复时机都不同。",
      },
      {
        q: "恢复时系统会校验哪些条件？为什么签名不一致会直接失败？",
        level: "高频",
        a: "系统会校验包签名与版本：签名不一致说明恢复数据来自另一个应用身份，直接拒绝以防数据注入；versionCode 回退只有在 restoreAnyVersion 允许时才放行。还会检查用户与 CE 状态，锁屏前不能恢复 CE 数据。签名是应用身份与数据归属的绑定，绕过它就等于允许任意应用读取他人的备份。",
      },
      {
        q: "为什么恢复后运行时权限可能不回来？应用应如何处理？",
        level: "进阶",
        a: "备份保存的是应用数据，不是系统的权限授予状态；运行时权限、appops 与角色由 PMS 与 AppOps 按设备、用户单独记账，恢复不会自动迁移。应用首次启动必须重新 checkSelfPermission，并在缺失时走请求或降级路径，不能假设「备份过就等于授权过」。把权限状态写进备份并直接信任，会带来安全与兼容问题。",
      },
      {
        q: "dataExtractionRules 解决了什么问题？",
        level: "进阶",
        a: "Android 12 起用 dataExtractionRules 统一描述云备份与设备迁移的包含、排除规则，取代过去分散的 fullBackupContent 配置。它让应用可以针对不同传输通道分别声明哪些文件可备份、哪些只允许 D2D、哪些完全排除，减少「云备份带了不该带的数据」或「换机时该带的数据没带」的问题。旧版本仍要兼容 fullBackupContent。",
      },
      {
        q: "用户反馈换机后应用启动崩溃，怀疑恢复数据不完整，怎么查？",
        level: "系统",
        a: "先确认恢复是否真的完成：看 bmgr 与 transport 日志、数据集是否存在、应用数据目录的大小与关键文件。再对比备份时的 versionCode 与当前版本，确认是否跨版本恢复、是否允许降级。然后看首次启动异常：数据库 schema、SharedPreferences 类型、缺失文件都可能触发崩溃。必要时在恢复后先跑校验与迁移，再放开业务逻辑，并保留旧数据的回退路径。",
      },
      {
        q: "备份配额只有 25 MB，大文件应该怎么处理？",
        level: "系统",
        a: "不要把大文件塞进 Auto Backup。图片、视频、导出文件应走独立的云同步或文件传输通道，备份只保留索引、配置与可重建的元数据。确实需要备份的大对象可以分片、压缩或按需上传，但要有校验与断点续传。恢复时先恢复索引，再按需拉取内容，避免首启被大文件阻塞。配额是硬限制，绕过它通常意味着备份被截断。",
      },
    ],
    quiz: [
      {
        q: "Auto Backup 的默认配额通常是？",
        options: ["5 MB", "25 MB", "100 MB", "无上限"],
        answer: 1,
        explanation:
          "Auto Backup 的默认配额通常是 25 MB，cache 与 no_backup 目录默认排除。不同传输与厂商可能有差异，但把大文件塞进备份通道通常会失败或被截断。",
      },
      {
        q: "恢复时签名不一致，系统通常会？",
        options: [
          "自动用当前签名重签数据",
          "拒绝恢复",
          "只恢复部分文件",
          "提示用户手动确认后继续",
        ],
        answer: 1,
        explanation:
          "签名绑定应用身份与数据归属，签名不一致时系统拒绝恢复，防止把其他应用的数据注入当前应用。系统不会自动重签，也不会只恢复一部分。",
      },
      {
        q: "下面哪项最应该在恢复后重新检查，而不是假设已恢复？",
        options: [
          "应用的 versionName",
          "运行时权限与 appops 状态",
          "设备的屏幕密度",
          "APK 的 zip 对齐",
        ],
        answer: 1,
        explanation:
          "备份保存应用数据，不保存系统的权限授予状态；运行时权限与 appops 由系统按设备与用户单独记账，恢复后必须重新检查并走请求或降级路径。",
      },
    ],
  },
];

// 每个专题 7 个检查：5 个知识点检查覆盖 keyPoints 0—4 与三个章节，
// 2 个综合检查（kind: integration，keyPoint 5 与 6）要求跨章节组合判断。
export const FRAMEWORK_PLUS2_PMS_B_CHECKS = {
  "pms-apk-signature-v4": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "v4 的 idsig 所依赖的证书与身份来自哪里？",
      options: [
        "idsig 内部自带的一张新证书",
        "v2 或 v3 签名中的证书与签名身份",
        "设备首次启动时生成的密钥",
        "应用商店下发的安装令牌",
      ],
      answer: 1,
      explanation:
        "idsig 只承载 Merkle 树、树参数与根签名，证书与身份仍由 v2/v3 决定。它不引入新证书，也不依赖设备密钥或商店令牌。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "签名完成后又对 APK 执行一次 zipalign，最可能发生什么？",
      options: [
        "v2 仍然有效，idsig 自动适配",
        "文件字节与块边界改变，idsig 与 APK 失配",
        "只会影响 v1，不影响 v4",
        "系统会自动重新生成 idsig",
      ],
      answer: 1,
      explanation:
        "idsig 绑定最终字节序列与块边界，签名后再对齐会改变文件内容，使树根与 APK 对不上。系统不会自动重算，普通安装可能仍成功，但增量路径会失效。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "fs-verity 的块校验发生在什么时候？",
      options: [
        "APK 下载完成之前",
        "每次从文件读取页面时",
        "应用主动调用 verify 时",
        "OTA 包解压完成后",
      ],
      answer: 1,
      explanation:
        "fs-verity 在内核读页路径上按块校验，失败返回 EIO；它不依赖应用主动调用，也不是下载或解压阶段的一次性检查。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "增量安装时发现 idsig 缺失，系统通常会？",
      options: [
        "放行未校验的块，继续增量",
        "回退到全量安装",
        "只用第一个块做校验",
        "在设备上重新生成 idsig",
      ],
      answer: 1,
      explanation:
        "没有 idsig 就无法做块级证明，系统不会放行未校验数据，也不能在设备上凭空重建与 APK 匹配的树；通常回退全量安装。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "线上增量安装回退率突然升高，第一步最合理的是？",
      options: [
        "先清空应用数据，排除本地损坏",
        "确认 idsig 是否随包下发、是否与 APK 同源",
        "先关闭 v4 签名重新发版",
        "先提高 versionCode 覆盖安装",
      ],
      answer: 1,
      explanation:
        "回退首先指向产物或分发问题：idsig 缺失、版本错位、CDN 改写字节。先核对同源性，再查设备与网络，避免把分发问题误判成应用故障。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "CDN 对 APK 做 gzip 转码，且打包脚本在签名后又执行 zipalign，最可能的结果是？",
      options: [
        "只影响 v4，v2 仍然通过",
        "只影响 v2，v4 仍然通过",
        "v2 与 v4 都可能失效",
        "两者都不受影响，因为证书没有变化",
      ],
      answer: 2,
      explanation:
        "v2 保护除签名块外的整包字节，v4 绑定最终文件的块边界；转码与二次对齐都会改变字节，二者都可能失效。证书不变并不能挽救摘要不匹配。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "Play App Signing 下本地验签通过，但线上增量安装失败，最应先做什么？",
      options: [
        "直接关闭增量分发",
        "拿商店实际下发的 APK 与 idsig 重新校验",
        "把上传密钥打进客户端",
        "只提升 versionCode 后重发",
      ],
      answer: 1,
      explanation:
        "商店会用分发密钥重签，本地基于上传密钥生成的 idsig 可能与最终包不一致。必须用实际下发产物重新校验，确认 v4 是否保留、树参数是否被重算。",
    },
  ],
  "pms-split-apk": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "在 split 安装中，applicationId 与完整 manifest 由谁持有？",
      options: ["base", "config.arm64_v8a", "feature.pay", "任意一个 split"],
      answer: 0,
      explanation:
        "base 是整组的锚点，持有 applicationId、versionCode 与完整 manifest；config 与 feature split 通过 splitName 挂到同一个 PackageSetting。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "提交一组 split 时，下面哪项不一致不会导致整组失败？",
      options: [
        "签名",
        "包名",
        "versionCode",
        "各 split 的文件名",
      ],
      answer: 3,
      explanation:
        "PMS 校验签名、包名与版本，任何一项不一致都会整组失败；文件名只是写入时的标识，不参与包身份校验。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "会话在 commit 之前被中断，通常会怎样？",
      options: [
        "已写入的 split 保留，形成部分安装",
        "临时目录被清理，整组不生效",
        "系统自动补装缺失 split",
        "base 被标记为可启动",
      ],
      answer: 1,
      explanation:
        "提交前中断不会落盘为可用安装，系统会清理临时目录；split 的原子性正是为了避免留下可启动的残包。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "资源 ID 没变但运行时找不到资源，最可能的原因是？",
      options: [
        "R 常量在拆分后被重新编号",
        "对应 config 或 feature split 未安装，或代码按名称反射",
        "AssetManager 不支持多 split",
        "资源 ID 必须随 split 重新编译",
      ],
      answer: 1,
      explanation:
        "资源 ID 在编译期固定，按 ID 访问通常透明；缺失 split 或按名称反射、按路径读取才会在运行时找不到。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "部分机型启动时 so 加载失败，最应先确认什么？",
      options: [
        "设备的屏幕密度是否被修改",
        "该机型对应的 ABI split 是否实际安装",
        "应用的 versionName 是否为空",
        "是否开启了硬件加速",
      ],
      answer: 1,
      explanation:
        "native 库按 ABI 分 split，设备只会拿到匹配的那一份；先确认实际安装的 split 组合，再查 so 路径与加载代码。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "按需 feature 下载完成但启动时报 ClassNotFoundException，最可能卡在哪一层？",
      options: [
        "下载完成但 split 尚未 commit，或依赖未满足",
        "资源 ID 被重新分配",
        "base 的签名发生变化",
        "设备的屏幕密度不匹配",
      ],
      answer: 0,
      explanation:
        "下载完成不等于安装完成，feature 需要经过会话 commit 才进入包；uses-split 依赖未满足或版本不齐也会让类不可见。资源 ID 与密度不会导致类找不到。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "同一版本在两类机型上 split 组合不同，回归测试最合理的做法是？",
      options: [
        "只测 base，config 由系统保证",
        "按 ABI 与密度组合分别安装并记录实际 split 列表",
        "只测功能最全的机型",
        "把所有 config 都打进 base 再测",
      ],
      answer: 1,
      explanation:
        "split 组合随设备维度变化，回归要覆盖实际组合并记录 pm path 与 splits 列表；只测 base 或只测功能最全的机型会漏掉缺块问题。",
    },
  ],
  "pms-incremental-install": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "增量安装 commit 成功后，APK 的所有数据块是什么状态？",
      options: [
        "全部已下载并校验",
        "块映射已建立，但部分块仍在远端",
        "只保留了 manifest 与 dex",
        "全部被压缩进 idsig",
      ],
      answer: 1,
      explanation:
        "commit 提交的是包记录与块映射，数据仍按需拉取；idsig 只存 Merkle 树与签名，不存 APK 数据块。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "应用读到一个尚未就绪的块时，由谁把数据填进 IncFs？",
      options: [
        "应用主线程直接下载",
        "用户态 downloader 按缺页请求拉取",
        "内核网络栈自动完成",
        "PackageManager 从 APK 副本复制",
      ],
      answer: 1,
      explanation:
        "内核挂起读并发出缺页请求，用户态 downloader 拉取数据与 Merkle 证明，校验通过后写入并唤醒读；应用主线程不应承担下载。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "IncFs 判断一个块是否属于已签名文件，依据是什么？",
      options: [
        "ZIP 中央目录的顺序",
        "v4 Merkle 树中该块到根的路径",
        "v2 签名块的总长度",
        "应用进程的 uid",
      ],
      answer: 1,
      explanation:
        "v4 的 Merkle 树为每个块提供到根的证明，IncFs 用路径重算根并与签名比对；ZIP 顺序、v2 长度与 uid 都不提供块级证明。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "安装会话在 commit 后立即被关闭，最可能发生什么？",
      options: [
        "系统自动回滚包记录",
        "未完成块无人填充，应用读取失败",
        "所有块立即变为已就绪",
        "idsig 被删除",
      ],
      answer: 1,
      explanation:
        "commit 后仍需要会话继续拉取数据；关闭会话会让缺失块停在未完成状态，应用读到时等待或失败，系统不保证自动补全。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "首启卡顿但安装很快，最应该优先观察什么？",
      options: [
        "安装阶段的 CPU 占用",
        "首启期间的缺页等待与块 IO 阻塞",
        "APK 的 zip 对齐",
        "桌面图标的加载顺序",
      ],
      answer: 1,
      explanation:
        "增量安装把成本从安装阶段推到首启，缺页等待与块 IO 阻塞才是卡顿来源；安装期 CPU 与 zip 对齐不能解释首启停顿。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "用户增量安装后立刻开飞行模式再启动，最可能的结果是？",
      options: [
        "所有块已就绪，正常启动",
        "未拉取的块无法补齐，启动阻塞或失败",
        "系统自动切换为全量安装",
        "应用被自动卸载",
      ],
      answer: 1,
      explanation:
        "增量安装仍依赖网络补齐缺失块；飞行模式会阻断 downloader，未就绪块让读阻塞或失败，系统不会在离线时自动变出数据。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "某渠道增量回退率明显高于其他渠道，最先排查什么？",
      options: [
        "该渠道用户的屏幕密度",
        "该渠道分发的 APK 与 idsig 是否同源、是否被转码",
        "应用的 targetSdk",
        "设备的 CPU 架构",
      ],
      answer: 1,
      explanation:
        "渠道差异通常来自产物或 CDN：idsig 漏发、缓存旧 idsig、转码改字节都会让块校验失败。屏幕密度与 targetSdk 不会只影响一个渠道。",
    },
  ],
  "pms-apex": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "APEX 主要向系统提供什么？",
      options: [
        "应用图标与桌面布局",
        "共享库、JNI 与部分系统运行时组件",
        "用户数据与媒体文件",
        "网络配置与 APN 列表",
      ],
      answer: 1,
      explanation:
        "APEX 承载共享库、JNI、bin 与系统运行时组件，随框架升级；应用资源、用户数据与网络配置不属于它的职责。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "apexd 扫描并挂载 APEX 发生在什么时候？",
      options: [
        "用户解锁之后",
        "开机早期、多数系统服务启动之前",
        "第一次调用相关 API 时",
        "应用安装完成之后",
      ],
      answer: 1,
      explanation:
        "APEX 可能提供 linker 与 runtime 本身，必须在大批系统服务启动前完成挂载与激活，因此发生在开机早期，而不是解锁后或按需触发。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "APEX 的 staged 更新通常在什么时候生效？",
      options: [
        "写入暂存区后立即生效",
        "下一次重启或显式激活时",
        "应用下次启动时",
        "用户切换时",
      ],
      answer: 1,
      explanation:
        "staged 先把新版本写入暂存区，等重启或显式激活时切换；写入成功不等于当前系统已经使用新版本。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "apex.all.ready 仍为 false 时，依赖 APEX 库的进程最可能？",
      options: [
        "自动改用预装版本",
        "链接或加载库失败",
        "被提升为系统权限",
        "进入 SELinux permissive",
      ],
      answer: 1,
      explanation:
        "该标志表示激活完成，未完成时依赖方可能找不到库或符号，表现为启动失败、UnsatisfiedLinkError；它不会自动切换版本或改变 SELinux 模式。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "APEX 里的 native 库通过什么机制对依赖方可见？",
      options: [
        "全局 /system/lib 搜索路径",
        "linker namespace 配置",
        "CLASSPATH 环境变量",
        "SELinux 布尔值",
      ],
      answer: 1,
      explanation:
        "APEX 库通过 linker namespace 暴露，依赖方必须在配置中声明可见性；文件存在不代表动态链接器会搜索到。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "OTA 后开机停在动画，怀疑 APEX 激活失败，最合理的动作是？",
      options: [
        "直接删除 /data/apex 下所有文件",
        "抓取 apexd 与 init 日志，确认激活阶段并保留可回退版本",
        "清空用户数据后重试",
        "关闭 SELinux 再启动",
      ],
      answer: 1,
      explanation:
        "先定位是签名、版本、依赖还是空间问题，并保留 active 与 staged 状态；直接删除会破坏回滚，清数据与关闭 SELinux 都不能解决激活失败。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "APEX 升级后应用报符号缺失，但库文件在 /apex 下可见，最可能的原因是？",
      options: [
        "namespace 未声明可见或依赖 APEX 未激活",
        "APK 的 versionCode 太低",
        "设备的屏幕密度变化",
        "应用的启动模式不是 singleTop",
      ],
      answer: 0,
      explanation:
        "文件可见只说明挂载成功；能否链接还取决于 namespace 可见性、依赖是否激活与版本是否匹配。versionCode、密度与启动模式都不决定动态链接。",
    },
  ],
  "pms-multiuser-data": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "多用户下 uid 的计算方式是？",
      options: [
        "userId 乘 100000 加 appId",
        "appId 乘 100000 加 userId",
        "包名的哈希值",
        "每次开机随机分配",
      ],
      answer: 0,
      explanation:
        "uid 等于 userId 乘 100000 加 appId，appId 跨用户复用，userId 区分用户。这样同一应用在不同用户下 uid 不同，内核可以分别做权限与配额控制。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "同一应用在主用户与工作资料下的数据目录关系是？",
      options: [
        "完全相同，共享同一份文件",
        "uid 不同、目录不同，CE 密钥也不同",
        "目录不同但 uid 相同",
        "只有 DE 目录不同，CE 共享",
      ],
      answer: 1,
      explanation:
        "不同用户对应不同 userId 与 uid，数据目录分别在 /data/user/0 与 /data/user/10 下，CE 密钥也各自独立；共享目录或相同 uid 都会破坏隔离。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "创建新用户时，PMS 的主要动作是？",
      options: [
        "复制主用户的所有应用数据",
        "为新用户建立 PackageUserState，并按策略标记包可见性",
        "重新扫描并重装所有 APK",
        "把所有应用设为 hidden",
      ],
      answer: 1,
      explanation:
        "PMS 为新用户建立按用户的包状态，并按策略决定哪些包 installed 或 hidden；包记录与 APK 是全局的，不需要重新扫描或复制数据。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "删除用户后，下面哪项仍然保留？",
      options: [
        "该用户的 CE 数据目录",
        "该用户的 DE 数据目录",
        "全局包记录与 APK",
        "该用户的 PackageUserState",
      ],
      answer: 2,
      explanation:
        "删除用户清理该用户的 CE/DE 数据与 PackageUserState，但包记录与 APK 是全局对象，仍然保留；共享存储媒体还需要单独清理。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "跨用户共享数据最可靠的通道是？",
      options: [
        "直接读对方的 /data/user 路径",
        "通过 ContentProvider 授予 URI 权限",
        "把文件复制到 /sdcard 根目录",
        "让两个用户共用同一个 uid",
      ],
      answer: 1,
      explanation:
        "跨用户访问受 uid 与挂载视图限制，ContentProvider 的 URI 授权是受控通道；绝对路径不可达，共用 uid 会破坏隔离。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "工作资料里的应用读取主用户文件失败，最准确的解释是？",
      options: [
        "存储权限没有授予",
        "工作资料是独立用户，路径与 uid 都不同，属于设计隔离",
        "SELinux 进入了宽容模式",
        "应用的 targetSdk 太低",
      ],
      answer: 1,
      explanation:
        "工作资料是独立用户，有独立 uid、CE 密钥与数据目录；即使授予存储权限，也只能看到自己用户下的视图。这是设计隔离，不是权限遗漏。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "用户切换后应用启动报文件不存在，最可能的原因是？",
      options: [
        "APK 被系统删除",
        "缓存了旧用户的绝对路径或文件描述符",
        "屏幕密度发生变化",
        "应用签名失效",
      ],
      answer: 1,
      explanation:
        "切换用户会切换 CE 密钥与挂载视图，旧路径在新用户下不存在或不可读；应用若缓存绝对路径、数据库连接或文件句柄，就会在切换后报 ENOENT。",
    },
  ],
  "pms-backup-restore": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Auto Backup 与 key-value backup 的主要区别是？",
      options: [
        "前者按规则打包数据，后者由 BackupAgent 决定存什么",
        "前者只备份 APK，后者只备份数据库",
        "前者不需要 transport，后者需要",
        "两者完全等价，只是名字不同",
      ],
      answer: 0,
      explanation:
        "Auto Backup 由系统按配置规则打包应用数据，key-value backup 走 BackupAgent 回调由应用决定内容；两者都依赖 transport，但配额与粒度不同。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于 Auto Backup 的配额与排除规则，下面哪句正确？",
      options: [
        "所有文件都会备份，没有配额",
        "默认配额约 25 MB，cache 与 no_backup 默认排除",
        "只有数据库会备份，SharedPreferences 不备份",
        "配额只限制 APK，不限制应用数据",
      ],
      answer: 1,
      explanation:
        "默认配额通常为 25 MB，cache 与 no_backup 目录默认不进备份；数据库、SharedPreferences 与普通文件都可能被包含，大文件容易超限。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "恢复时签名不一致，系统通常会？",
      options: [
        "自动用当前签名重签数据",
        "拒绝恢复",
        "只恢复部分文件",
        "提示用户确认后继续",
      ],
      answer: 1,
      explanation:
        "签名绑定应用身份与数据归属，签名不一致时系统拒绝恢复，防止其他应用的数据被注入；系统不会自动重签或只恢复一部分。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "恢复完成后，下面哪项最不保证原样回来？",
      options: [
        "数据库文件",
        "SharedPreferences",
        "运行时权限与 appops 状态",
        "files 目录下的普通文件",
      ],
      answer: 2,
      explanation:
        "备份保存应用数据，不保存系统的权限授予状态；运行时权限与 appops 由系统按设备、用户单独记账，恢复后必须重新检查。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "用户反馈恢复后启动崩溃，第一步最合理的是？",
      options: [
        "直接清空应用数据",
        "查 bmgr 与 transport 日志，确认恢复是否完成及数据集状态",
        "关闭应用的备份开关",
        "重新安装一个更高版本",
      ],
      answer: 1,
      explanation:
        "先确认恢复是否真的完成、数据集是否存在、是否跨版本或跨签名，再看应用异常；直接清数据会把可诊断的问题变成不可恢复。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "备份显示成功，但换机恢复后数据库迁移失败，最可能的原因是？",
      options: [
        "备份时的 schema 与当前版本不兼容，且恢复后没有先做迁移校验",
        "设备的屏幕密度不同",
        "APK 的 zip 没有对齐",
        "用户没有授予存储权限",
      ],
      answer: 0,
      explanation:
        "备份成功只代表数据被收走，不代表版本兼容。跨版本恢复时 schema 可能变化，应用需要先迁移与校验，失败则回退首次启动，而不是直接读旧库。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "应用有几 GB 的导出文件需要随用户迁移，最合理的方案是？",
      options: [
        "全部塞进 Auto Backup 的 25 MB 配额",
        "备份只保留索引与元数据，大文件走独立同步通道",
        "把文件改名后放进 cache 目录",
        "关闭 allowBackup 让系统自动迁移",
      ],
      answer: 1,
      explanation:
        "Auto Backup 配额有限，大文件会失败或被截断；索引与元数据可备份，内容走独立的云同步或文件传输，并有校验与断点续传。",
    },
  ],
};

export const FRAMEWORK_PLUS2_PMS_B_CAPSTONES = {
  "pms-apk-signature-v4": {
    title: "场景：增量灰度的回退率与首启 EIO",
    scenario:
      "电商应用对 20% 用户开启增量安装灰度。上线两天后，该渠道的增量回退率升到 34%，部分用户首启时读到 so 直接 EIO，普通安装却完全正常。发布链路里，APK 先签名，再由另一个任务做 zipalign，idsig 由第三个任务根据构建产物生成；CDN 对 APK 开启了自动压缩，但对 .idsig 没有做同样处理。抽样发现，回退用户的 APK 与 idsig 文件名一致，但用 idsig 反向校验 APK 失败。",
    questions: [
      {
        q: "结合现象，最可能的根因是？",
        options: [
          "v2 证书过期导致所有安装失败",
          "签名后又对齐、CDN 转码，使 idsig 与最终 APK 不同源",
          "用户的设备不支持 fs-verity",
          "应用的 targetSdk 太低，无法使用增量安装",
        ],
        answer: 1,
        explanation:
          "普通安装正常说明 v2/v3 身份没问题；增量回退与首启 EIO 同时出现，指向块级证明与最终字节不一致。签名后 zipalign 与 CDN 转码都会改变字节，使 idsig 的树根与 APK 对不上。",
      },
      {
        q: "修复发布链路时，最合理的顺序是？",
        options: [
          "先关闭 v4，再让 CDN 继续压缩所有产物",
          "固定为对齐、签名、生成 idsig，并让 CDN 对 APK 与 idsig 都不做转码",
          "把 idsig 改名后重新上传，APK 保持不变",
          "只提高 versionCode，让系统重新生成 idsig",
        ],
        answer: 1,
        explanation:
          "必须先保证 APK 最终字节稳定，再生成与之一一对应的 idsig；CDN 不能改写任何一方。改文件名、提高 versionCode 或关闭 v4 都不能恢复块级校验，只是绕开问题。",
      },
      {
        q: "验证修复是否有效，最可靠的组合是？",
        options: [
          "在高配机型上肉眼观察启动十秒",
          "抽样用 idsig 反向校验 APK，并对比回退率、首启 EIO 率与首屏时间",
          "只看安装成功率是否回到 100%",
          "统计 APK 下载量是否下降",
        ],
        answer: 1,
        explanation:
          "安装成功率无法暴露块级校验问题；要同时验证产物同源性与真实用户指标。回退率下降但 EIO 仍高，说明只修了分发，块校验或存储仍有问题。",
      },
    ],
  },
  "pms-split-apk": {
    title: "场景：arm64 机型启动崩溃与只有一行的 pm path",
    scenario:
      "一款出海资讯应用改用 App Bundle 分发。新版本发布后，部分 arm64 设备启动即崩溃，日志里同时出现 Resources.NotFoundException 与 UnsatisfiedLinkError；另一些设备正常。排查时发现故障设备的 pm path 只输出一行，指向 base.apk，而正常设备输出多行。发布记录显示 base 与 config split 由两条流水线分别上传，config 任务曾经失败并重试；按需 feature 模块是在首启后下载的。",
    questions: [
      {
        q: "pm path 只有一行最能说明什么？",
        options: [
          "设备只安装了 base，config split 缺失",
          "应用使用了 isolated split",
          "APK 的签名方案是 v4",
          "base 被系统标记为 disabled",
        ],
        answer: 0,
        explanation:
          "pm path 的多行输出对应实际安装的 split；只有一行说明只有 base 落地，ABI 与资源 split 没装上，正好解释 so 与资源同时缺失。",
      },
      {
        q: "最合理的修复动作是？",
        options: [
          "让用户反复卸载重装 base",
          "把 base 与所有必需 config 作为一次会话原子提交，并修复流水线",
          "把 config split 改名后单独安装",
          "关闭按需 feature 下载",
        ],
        answer: 1,
        explanation:
          "split 必须在一次会话里提交，缺一块就整组失败；流水线要保证 base 与 config 同版本、同签名一起发布。反复重装 base 不会带回缺失的 config。",
      },
      {
        q: "回归验证应覆盖什么？",
        options: [
          "只测一台 arm64 旗舰机",
          "按 ABI 与密度组合安装，核对 pm path 与资源、so 的可用性",
          "只检查 APK 的 versionCode",
          "只测按需 feature 的下载速度",
        ],
        answer: 1,
        explanation:
          "split 组合随设备维度变化，必须在代表性 ABI 与密度组合上验证实际安装列表，并检查资源与 native 库；只测一台设备会漏掉缺 config 的路径。",
      },
    ],
  },
  "pms-incremental-install": {
    title: "场景：安装很快、首启很慢的资讯应用",
    scenario:
      "资讯应用接入增量安装后，安装耗时从 18 秒降到 4 秒，但首启的 90 分位时间从 2.1 秒升到 6.8 秒，弱网用户还出现启动 ANR。日志显示首启期间大量缺页请求集中在 dex 与首屏图片上，部分会话在安装完成后被通知栏的「清理」动作取消。离线用户打开应用时，界面停在启动图，最终弹出「应用无响应」。团队目前只监控安装成功率，没有区分回退与缺页等待。",
    questions: [
      {
        q: "首启变慢最直接的原因是？",
        options: [
          "安装阶段 CPU 占用过高",
          "启动路径上的块未预取，读被缺页与下载阻塞",
          "APK 的 versionCode 太低",
          "设备的屏幕密度过高",
        ],
        answer: 1,
        explanation:
          "增量安装把数据拉取推到首启，dex 与首屏资源的缺页会直接阻塞读；安装阶段 CPU 与 versionCode、密度都不能解释首启的块 IO 等待。",
      },
      {
        q: "要同时改善首启与离线可用性，最合理的组合是？",
        options: [
          "保持会话存活并预取启动关键块，离线场景回退全量或提前完成下载",
          "把所有块在安装阶段同步下载完，再宣称使用了增量",
          "关闭缺页校验以加快读取",
          "只提高下载带宽，不调整预取顺序",
        ],
        answer: 0,
        explanation:
          "会话存活保证缺失块能补齐，预取启动关键块降低首启等待；离线场景要么提前完成下载，要么回退全量。关闭校验会破坏完整性，单纯加带宽不解决随机缺页。",
      },
      {
        q: "监控指标应该怎样设计？",
        options: [
          "只看安装成功率",
          "区分回退率、缺页等待、首屏时间与首启 ANR 率",
          "只看 APK 下载量",
          "只看平均帧率",
        ],
        answer: 1,
        explanation:
          "增量把成本从安装转移到首启，必须同时看回退、缺页、首屏与 ANR；安装成功率无法暴露首启阻塞，平均帧率也不能定位块 IO。",
      },
    ],
  },
  "pms-apex": {
    title: "场景：OTA 后开机停在动画",
    scenario:
      "一次包含 APEX 运行时升级的 OTA 后，部分设备反复停在开机动画。日志显示 apexd 在激活阶段失败，apex.all.ready 始终为 false；data 分区剩余空间接近阈值，升级包在暂存区写入完成后曾经历一次异常断电。设备还能进入 recovery，但用户尝试通过清理 /data/apex 下的文件「重置」，导致下一次开机失败得更早。",
    questions: [
      {
        q: "最先应该做什么？",
        options: [
          "继续删除 /data/apex 下所有文件",
          "保留现场并抓取 apexd、init 日志，确认失败阶段与可回退版本",
          "清空用户数据后重试",
          "关闭 SELinux 再启动",
        ],
        answer: 1,
        explanation:
          "激活失败可能来自签名、版本、依赖或空间，必须先定位阶段并保留 active/staged 状态；删除文件会破坏回滚，清数据与关闭 SELinux 都不解决激活问题。",
      },
      {
        q: "结合空间紧张与异常断电，最可能的失败原因是？",
        options: [
          "APEX 的 versionName 太长",
          "暂存写入不完整或空间不足，激活校验未通过",
          "应用 targetSdk 太低",
          "设备的屏幕密度不匹配",
        ],
        answer: 1,
        explanation:
          "staged 更新需要额外空间并依赖完整写入；空间不足或断电会让镜像或元数据不完整，apexd 在激活前拒绝它，系统停在回退或失败状态。",
      },
      {
        q: "恢复设备最稳妥的路径是？",
        options: [
          "通过 recovery 或侧加载回滚到上一版，保留日志后再重试升级",
          "格式化 data 分区并重新刷入旧版应用",
          "把 /apex 挂载为可写后手工替换库",
          "关闭所有 APEX 的签名校验",
        ],
        answer: 0,
        explanation:
          "优先使用系统提供的回滚或 recovery 侧加载，保留可回退版本与现场日志；格式化、手工改写 /apex 或关闭校验都会扩大故障面。",
      },
    ],
  },
  "pms-multiuser-data": {
    title: "场景：工作资料里的文件与切换用户后的崩溃",
    scenario:
      "企业协作应用同时支持主用户与工作资料。灰度反馈两类问题：工作资料里打开主用户分享的文件时提示路径不存在；主用户与工作资料来回切换后，应用偶发启动崩溃，日志为 ENOENT，指向一个缓存的数据库路径。应用把当前用户 id 缓存在进程内，文件路径按 /data/user/0 拼接，跨资料分享走的是直接文件路径而非 ContentProvider。",
    questions: [
      {
        q: "工作资料里路径不存在，根本原因是？",
        options: [
          "应用没有申请存储权限",
          "工作资料是独立用户，uid 与挂载视图不同，主用户路径不可达",
          "设备的 SELinux 被关闭",
          "数据库版本太旧",
        ],
        answer: 1,
        explanation:
          "工作资料有独立 uid、CE 密钥与数据目录，主用户的 /data/user/0 路径对它不可达；这不是存储权限问题，而是用户隔离的设计结果。",
      },
      {
        q: "修复跨资料分享与切换崩溃，最合理的组合是？",
        options: [
          "继续用绝对路径，但把 /data/user/0 改成 /data/user/10",
          "通过 ContentProvider 授予 URI 权限，并按 userId 重建缓存与连接",
          "让两个用户共用同一个 uid",
          "把数据库复制到 /sdcard 根目录",
        ],
        answer: 1,
        explanation:
          "跨用户共享要走受控的 URI 授权；切换用户后旧路径与连接失效，缓存必须按 userId 隔离或重建。写死另一个用户路径、共用 uid 或放共享根目录都会破坏隔离。",
      },
      {
        q: "验证多用户修复是否完整，最有效的做法是？",
        options: [
          "只在主用户上重启应用十次",
          "在主用户、工作资料与新建用户之间切换，验证路径、登录态与 Provider 授权",
          "只检查应用的 versionName",
          "只测一次冷启动",
        ],
        answer: 1,
        explanation:
          "多用户问题只在跨用户与切换时暴露，必须覆盖主用户、工作资料与新建用户，检查路径、缓存、登录态与授权；单用户重复重启无法覆盖隔离边界。",
      },
    ],
  },
  "pms-backup-restore": {
    title: "场景：换机恢复后首次启动崩溃",
    scenario:
      "笔记应用开启了 Auto Backup，用户换机后从云端恢复。备份显示成功，但恢复后首次启动崩溃：数据库迁移报字段缺失，运行时权限也全部回到未授予状态，应用在初始化时直接抛 SecurityException。备份配置里包含了数据库与 SharedPreferences，但应用没有在恢复后做 schema 校验；大附件曾把配额撑到上限，部分导出文件实际没有被备份。",
    questions: [
      {
        q: "首次启动崩溃最可能由哪组问题共同导致？",
        options: [
          "屏幕密度变化与 APK 未对齐",
          "恢复数据 schema 不兼容，且应用假设权限已恢复",
          "设备不支持 v4 签名",
          "用户没有开启开发者选项",
        ],
        answer: 1,
        explanation:
          "备份只保存数据，不保存权限授予状态；跨版本恢复时 schema 可能变化。应用既未迁移校验，又假设权限仍在，于是迁移与安全检查同时失败。",
      },
      {
        q: "修复恢复流程时，最合理的做法是？",
        options: [
          "恢复后直接把旧数据库当新库使用",
          "把恢复内容写入临时位置，校验 schema 与完整性后再迁移，并重新检查权限",
          "关闭 allowBackup，避免再次恢复",
          "把权限状态写进备份并直接信任",
        ],
        answer: 1,
        explanation:
          "恢复数据应视为不可信输入：先落临时位置、校验与迁移、原子替换；权限必须重新检查。关闭备份是回避问题，把权限写入备份并信任会带来安全风险。",
      },
      {
        q: "验证备份能力时，最应该覆盖什么？",
        options: [
          "只在一台设备上点一次备份与恢复",
          "跨版本、跨签名、配额不足与锁屏前恢复等失败路径",
          "只测大文件上传速度",
          "只检查备份开关是否打开",
        ],
        answer: 1,
        explanation:
          "真实故障集中在版本、签名、配额与 CE 状态；只走一次成功路径无法暴露 schema 迁移、权限缺失与大文件截断。恢复演练要覆盖失败与回退。",
      },
    ],
  },
};
