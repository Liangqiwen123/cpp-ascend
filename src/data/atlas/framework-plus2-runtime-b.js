// Native Atlas · Android Framework · 模块「运行时与安全」· 第二批 B
// 六个进阶专题：SELinux 策略流水线、AVB 与 dm-verity、Keystore2/KeyMint、
// Gatekeeper 与合成密码、seccomp-bpf、vold 与 FUSE。
// 与 framework.js 同一套 schema：sections 只用 p / h / code / callout / table / list 六种块。
// 代码与正文均使用普通字符串，不使用模板字面量。

export const FRAMEWORK_PLUS2_RUNTIME_B_TOPICS = [
  {
    id: "runtime-selinux",
    domainId: "framework",
    module: "运行时与安全",
    moduleOrder: 15,
    title: "SELinux 策略流水线：从 .te 到 avc 的三段翻译",
    subtitle: "编译期拦错误、打标签定身份、运行期查表拒绝；avc 只是最后一步的回执。",
    minutes: 48,
    difficulty: 3,
    tags: ["SELinux", "sepolicy", "neverallow", "avc", "file_contexts"],
    keyPoints: [
      "策略由 system 与 vendor 两套来源合并，类型与属性在编译期展开；neverallow 只在这一步生效，运行期不会产生任何拒绝日志。",
      "标签由 file_contexts 的正则按具体性排序决定，restorecon 会在启动流程与恢复备份后重打；进程域则由 seapp_contexts 按 user、seinfo 与 level 匹配，两张表各管一段。",
      "avc 的 scontext、tcontext、tclass 与 perm 是策略回归的断言输入；先在标签层排除漂移，再决定补 allow，permissive 只用于取证。",
      "属性让一条 allow 覆盖一整类域，新增服务应挂到既有属性上；复制整段规则会让策略随版本膨胀。",
      "改策略必须整包重编并处理 neverallow 冲突，单独 push 一条 allow 只是绕过编译期检查，进不了正式镜像。",
    ],
    sections: [
      {
        type: "p",
        text: "把 SELinux 当成一个开关是最常见的误解。它是一套在编译期生成的策略：源文件里的类型、属性、allow 与 neverallow 先被合并与展开，做一致性检查，最后压成二进制策略装进 system 与 vendor 分区。运行期内核只做查表：进程带着域，对象带着标签，每次访问用域、类型、类别与权限去问策略，命中就放行，不命中就拒绝并记一条 avc。所以「为什么被拒绝」的答案通常不在设备上，而在生成这张表的输入里；反过来，改了源文件却不重编、不重启，设备上的策略一个字节都不会变。这一节按编译、标签、运行期三段拆开，把一条 avc 追回到具体的一行策略。三段之间还有一条反馈回路：运行期抓到的 avc 与测试失败，最终都要回到同一份源文件；谁能改、改完谁验证、结果存在哪，决定了这套机制能不能长期维护。",
      },
      {
        type: "h",
        text: "编译期：类型、属性与 neverallow",
      },
      {
        type: "p",
        text: "策略源文件按模块组织：platform 侧定义系统域与核心类型，vendor 侧只能引用公开的类型与属性。编译时先做宏展开，再把所有源文件合成一个二进制策略，这一步会展开属性、合并同名类型，并执行 neverallow 断言。neverallow 的意义是证明某些 allow 不可能存在：它不产生运行期规则，只在编译时比对最终规则集，一旦有人加了违反断言的 allow，构建直接失败。这也解释了为什么在设备上临时加一条 allow 看起来能跑通，却永远进不了正式版本——编译期那道门根本没被经过。属性是这一层的复用单位，一条 allow 可以覆盖挂到同一属性上的一整类域；代价是展开后规则数量膨胀，neverallow 的匹配面也一起变大，所以属性要按语义划分，不能按方便堆叠。",
      },
      {
        type: "code",
        title: "定位规则来源并重编策略",
        language: "bash",
        code:
          "# 找到规则定义在哪个 .te，以及它引用了哪些类型\n" +
          "grep -rn 'allow untrusted_app' system/sepolicy/private vendor/ | head\n" +
          "grep -rn 'typeattribute untrusted_app' system/sepolicy/private | head\n" +
          "\n" +
          "# 编译整包策略；neverallow 失败会在这里直接中断\n" +
          "m selinux_policy\n" +
          "checkfc file_contexts.bin /system/bin/example-daemon\n" +
          "\n" +
          "# 设备侧：确认装载的是 enforce 还是 permissive\n" +
          "adb shell getprop ro.boot.selinux\n" +
          "adb shell dmesg | grep -i 'selinux: policydb'",
      },
      {
        type: "table",
        headers: ["失败形态", "发生阶段", "典型信号"],
        rows: [
          ["缺一条 allow", "运行期查表", "avc denied 带 scontext 与 tclass"],
          ["违反 neverallow", "编译期合并", "neverallow check failed，构建中断"],
          ["类型或属性未定义", "编译期合并", "unknown type，构建中断"],
          ["路径未命中标签", "开机 restorecon", "ls -Z 显示默认类型，restorecon 报错"],
          ["域切换被拒", "运行期 exec", "进程停在 init 域，transition 被拒"],
        ],
      },
      {
        type: "h",
        text: "标签：file_contexts 与 seapp_contexts",
      },
      {
        type: "p",
        text: "策略只定义谁能访问什么，决定谁是谁的是另外两张表。文件对象的标签来自 file_contexts：开机时 init 与 restorecon 按路径正则匹配，给 /data 下的目录、/dev 下的节点打上类型；同一路径可能命中多条正则，最终结果取决于匹配器的具体性排序，所以不要读文件猜标签，直接用 ls -Z 或 restorecon -Rn 看落地值。备份恢复与策略更新是标签漂移的高发场景：备份工具未必保留扩展属性，恢复后的文件可能带着默认类型，策略换了之后旧标签也可能不再匹配，两种都需要一次 restorecon 才能回到预期。进程域来自 seapp_contexts：zygote fork 出应用进程后，按 userId、seinfo 与 level 匹配一条记录，决定它进 untrusted_app 还是 isolated_app。两条路径的交点在应用数据目录：目录带着 app_data_file 类型，而它的 MLS 类别与用户绑定，跨用户读取会在类型与类别两个维度同时被拒。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "permissive 不是修复",
        text: "把域设成 permissive 只让内核把拒绝改成记录，策略本身没有任何变化；切回 enforcing 后同样的访问立刻重新失败。取证时可以用它确认是不是 SELinux 拦的，但结论必须落回一条具体 allow 或一次标签修正。把 permissive 打进正式镜像更危险：依赖 SELinux 的隔离同时失效，而测试环境往往看不出来。",
      },
      {
        type: "h",
        text: "运行期：avc 的读法与修复顺序",
      },
      {
        type: "p",
        text: "一条 avc 把上下文交代得很清楚：scontext 是发起访问的域，tcontext 是目标对象的类型，tclass 说明对象类别，perm 列出被拒的操作。修复顺序应当是：先用 ls -Z 确认 tcontext 是否符合预期，标签错了就修 file_contexts 或跑 restorecon，而不是加 allow；标签正确再判断这次访问是不是设计上就不该发生，是则回到源文件补 allow 并挂到合适的属性上；最后整包重编、刷入、重启，确认 neverallow 与运行期同时通过。跳过第二步直接加 allow，最常见的后果是把一次越权尝试固化成了系统能力。",
      },
      {
        type: "p",
        text: "厂商定制里还有一类更难的问题：system 与 vendor 的策略版本不匹配。vendor 只能引用 platform 公开的类型与属性，公开面收缩后，旧 vendor 镜像里的 allow 可能指向已经不存在的类型，表现是开机早期某个 HAL 域起不来。这类问题不能靠放宽 platform 解决，只能让 vendor 改用公开属性，或者在接口层补一个明确的类型。策略本身就是接口的一部分，改它和改 AIDL 一样需要兼容性评估。把公开面当成 API 来评审，给新增属性加注释与负责人，能避免一次系统升级让整批设备起不来。策略评审和代码评审一样，需要看差异、看测试、看回滚方案。",
      },
      {
        type: "p",
        text: "策略的可测试性常被忽略。neverallow 只保证不变量，不保证功能；真正的回归要靠一组针对具体域的测试：给目标域写一个最小可执行程序，验证它能访问白名单内的路径、不能访问白名单外的路径，再把结果接进流水线。设备侧可以用策略分析工具检查规则集差异，用 dmesg 抓启动阶段的 avc，把新增的拒绝当成失败。没有这层测试，策略改动只能靠人工点功能，回归成本会随规则数量线性上升，最后没人敢动策略。另一条经验是把域当成服务边界，而不是文件边界。一个服务一个域，域之间的交互用明确的 binder 或 socket 类型表达，而不是让所有服务共享 system_server 的域。这样 avc 才会指向具体的服务，neverallow 也才有明确的断言对象。域划得太粗，任何一条 allow 都会扩散到整类进程；划得太细，规则数量和维护成本又会失控，折中点是按信任等级与数据敏感度分组。",
      },
    ],
    interview: [
      {
        q: "neverallow 和 allow 的关系是什么？为什么它只在编译期起作用？",
        level: "高频",
        a: "allow 是运行期规则，会被编进二进制策略；neverallow 是编译期的断言，作用对象是「最终规则集」，不产生任何可执行规则。它的价值在于把安全不变量写成可自动验证的约束：比如「untrusted_app 永远不能写 system_data_file」，只要有人加了违反它的 allow，构建就失败。运行期没有 neverallow，因为内核只认逐条的允许与拒绝，没有「禁止存在某条规则」这种语义。这也意味着绕过编译流程、直接往设备 push 规则，等于跳过了整套不变量检查。",
      },
      {
        q: "同一个路径在 file_contexts 里匹配到多条规则，实际标签由什么决定？",
        level: "高频",
        a: "由匹配器的具体性排序决定，而不是文件里的书写顺序那么简单；正则越长、字面前缀越具体的条目越可能胜出。不同版本的 libselinux 实现在细节上可能有差异，所以工程上不要靠阅读规则推断结果，直接用 ls -Z、restorecon -Rn 或 matchpathcon 一类的工具看落地标签。如果标签与预期不符，先确认是不是有更具体的规则覆盖了它，再决定改规则还是改路径。标签问题的修复成本远低于加 allow，因为加 allow 会把错误身份固化进策略。",
      },
      {
        q: "一条 avc denied 摆在面前，你的处理顺序是什么？",
        level: "进阶",
        a: "先读全四个字段：scontext 确认发起方域，tcontext 确认目标类型，tclass 与 perm 确认操作。然后用 ls -Z 核对目标对象的实际标签，标签不对就修 file_contexts 或 restorecon；标签对，再判断这次访问是不是设计允许的，若不允许则改代码而不是改策略；若确实需要，则回到源文件补 allow，优先挂到既有属性上。最后整包重编、刷入、重启，确认 neverallow 与运行期都通过。跳过标签核对直接加 allow，是这类问题最常见的错误修法。",
      },
      {
        q: "为什么 vendor 分区不能随意引用 platform 的类型？",
        level: "进阶",
        a: "因为 system 与 vendor 可以独立升级，platform 的类型集合会随版本变化。如果 vendor 策略直接引用 platform 的私有类型，一次 system 升级就可能让 vendor 的规则指向不存在的类型，表现为开机早期某个 HAL 域起不来。所以 Treble 之后把可引用的类型与属性收敛成一个公开面，vendor 只能使用这些稳定符号，双方通过属性与明确的接口类型交互。这个约束让两边可以独立演进，代价是新增能力时要先扩公开面，不能就地改私有类型。",
      },
      {
        q: "如果让你把一个自定义系统服务限制成只允许 system_app 访问，策略上要做什么？",
        level: "系统",
        a: "先给服务进程定义独立的域，给它的 socket 或 binder 节点定义独立的类型，而不是复用已有的通用类型。然后写 allow 让目标域访问该类型，写 neverallow 明确禁止 untrusted_app 一类的域访问它，把域挂到合适的属性上以便复用。接着补 seapp_contexts 或 init 的 seclabel，确保进程真的进入这个域，最后整包重编并验证 avc 为空。只加一条 allow 而不定义类型，会让限制落在错误的对象上，后续也无法用 neverallow 守住边界。",
      },
      {
        q: "线上一批设备开机后 HAL 服务反复重启，avc 指向一个 vendor 类型，platform 里查不到定义，怎么定位？",
        level: "系统",
        a: "先确认这不是标签问题：ls -Z 看服务二进制与它要访问的节点，确认类型确实来自 vendor 策略。然后对比 system 与 vendor 的策略版本，检查 vendor 引用的符号是否还在 platform 的公开面里。常见原因是只升级了 system 侧、vendor 镜像还是旧的，或者公开面收缩时漏掉了某个属性。定位手段是编译期的 neverallow 与符号检查、以及设备上的 dmesg 中策略加载记录。修复要让 vendor 改用仍在公开面的符号，或在接口层补一个明确类型，而不是放宽 platform 的私有面。",
      },
    ],
    quiz: [
      {
        q: "neverallow 在哪个阶段生效？",
        options: [
          "运行期内核查表时",
          "开机时 init 加载策略时",
          "编译期合并策略、检查最终规则集时",
          "应用第一次发起访问时",
        ],
        answer: 2,
        explanation:
          "neverallow 是编译期断言，只比对最终规则集，不产生运行期规则；运行期只有 allow 与拒绝，没有「禁止某条规则存在」的语义。",
      },
      {
        q: "进程进入 untrusted_app 还是 isolated_app，由哪张表决定？",
        options: ["seapp_contexts", "file_contexts", "property_contexts", "init.rc"],
        answer: 0,
        explanation:
          "seapp_contexts 按 user、seinfo 与 level 为应用进程选择域；file_contexts 决定文件标签，property_contexts 决定属性标签。",
      },
      {
        q: "同一路径在 file_contexts 里可能命中多条规则，最可靠的确认方式是？",
        options: [
          "读源文件按书写顺序推断",
          "重启设备后观察现象",
          "把该路径改到别的目录",
          "用 ls -Z 或 restorecon -Rn 看实际落地标签",
        ],
        answer: 3,
        explanation:
          "permissive 只改变处置方式，不改变策略内容；访问成功说明原本存在拒绝，根因可能是缺 allow 或标签错误，需要进一步区分。",
      },
    ],
  },
  {
    id: "runtime-avb",
    domainId: "framework",
    module: "运行时与安全",
    moduleOrder: 16,
    title: "AVB 2.0 与 dm-verity：从 vbmeta 到块层的证据链",
    subtitle: "描述符把分区摘要绑进签名，回滚索引抵抗降级，verity 把校验搬到每一次读块。",
    minutes: 46,
    difficulty: 3,
    tags: ["AVB", "vbmeta", "dm-verity", "rollback index", "avbtool"],
    keyPoints: [
      "vbmeta 用 hashtree 或 hash 描述符表达分区摘要，签名只覆盖 vbmeta；链式分区靠 chain 描述符接上下一级信任根。",
      "rollback index 与设备保存的熔断值比较，旧镜像即使签名有效也可能被拒绝启动，它防的是降级而不是篡改。",
      "dm-verity 在块层按页校验，失败返回 EIO，典型表现是读文件报错，而不是开机失败。",
      "解锁改变的是校验失败后的处置策略，不会让签名变得有效；橙色警告对应的就是这种降级状态。",
      "改分区后必须按顺序重算 hashtree、重签 vbmeta；只刷镜像不更新描述符，会得到「刷得进、开不了机」。",
    ],
    sections: [
      {
        type: "p",
        text: "AVB 2.0 要回答的问题很窄：这台设备现在启动的每一个字节，是不是发布者签过的那一份。它用一张 vbmeta 把答案组织成链：vbmeta 里放各个分区的描述符，描述符里是分区摘要或哈希树的根与盐，vbmeta 自己再被一把密钥签名。bootloader 只需验证 vbmeta 的签名，再按描述符逐个核对分区，就把信任从信任根推到 system 与 vendor。这条链的价值在于可组合：分区可以独立更新，只要描述符与签名一起更新；代价是任何一次「只改了镜像忘了改 vbmeta」都会让链断在一个明确的位置。理解 AVB 的关键不是记住字段名，而是分清签名、摘要与运行时校验各自发生在哪一层。下文按描述符、回滚与块层校验三段展开，每一段都给出可复现的检查点，方便在发布前自证。",
      },
      {
        type: "h",
        text: "vbmeta 与 descriptor",
      },
      {
        type: "p",
        text: "vbmeta 镜像由头部、认证数据与描述符组成。hashtree 描述符用于 dm-verity 分区，记录根摘要、盐、块大小与树的位置；hash 描述符用于不需要块层校验的分区，直接记录整块摘要；chain 描述符把另一个分区的 vbmeta 公钥与回滚位置接进来，形成链式信任。生成工具是 avbtool，它按分区内容算出描述符，序列化进 vbmeta 并签名。设备侧 bootloader 从 cmdline 拿到 vbmeta 的位置，验证签名后用描述符核对目标分区；核对失败就拒绝启动或落到 recovery。描述符的数量有上限，分区越多 vbmeta 越大，启动早期读取与验证它的成本也越高，这是把校验集中在一处必须付的代价。",
      },
      {
        type: "code",
        title: "生成 hashtree、组 vbmeta 并自检",
        language: "bash",
        code:
          "# 为 system 生成 hashtree，并把描述符带进 vbmeta\n" +
          "avbtool add_hashtree_footer --image system.img \\\n" +
          "  --partition_size 3221225472 --partition_name system \\\n" +
          "  --hash_algorithm sha256 --salt deadbeef --rollback_index 12\n" +
          "\n" +
          "avbtool make_vbmeta_image --output vbmeta.img --algorithm SHA256_RSA4096 \\\n" +
          "  --key avb_key.pem --include_descriptors_from_image system.img \\\n" +
          "  --chain_partition vendor:1:avb_vendor_key.bin\n" +
          "\n" +
          "# 发布前自检：签名有效，且描述符与镜像一致\n" +
          "avbtool verify_image --image vbmeta.img --key avb_key.pem\n" +
          "avbtool info_image --image vbmeta.img",
      },
      {
        type: "table",
        headers: ["描述符", "覆盖对象", "失败时的现象"],
        rows: [
          ["hashtree", "dm-verity 分区", "读块返回 EIO，服务报 IO 错误"],
          ["hash", "普通只读分区", "启动时摘要不符，拒绝启动"],
          ["chain", "下一级 vbmeta", "链式校验失败，落到 recovery"],
          ["无描述符", "不参与校验的分区", "不在链上，改动不会被发现"],
        ],
      },
      {
        type: "h",
        text: "rollback index 与解锁状态",
      },
      {
        type: "p",
        text: "rollback index 是防降级的计数器：每个受保护分区在 vbmeta 里有一个期望值，设备在防篡改存储里保存见过的最大值，bootloader 只在期望值不小于存储值时放行。它与签名正交——旧镜像的签名完全有效，但版本低于熔断值，仍然不能启动。这条机制让「签名泄露后刷回有漏洞的旧版本」变得困难，也让一次误操作变得致命：回滚位置写错，可能让一批设备在下次 OTA 时集体拒绝启动。解锁状态改变的不是签名有效性，而是失败后的处置：锁定设备拒绝启动，解锁设备给出橙色警告后继续，verity 也可能进入不校验模式。所以「解锁后能开机」不代表镜像合法，只代表设备选择了容忍。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "解锁不等于绕过签名",
        text: "fastboot flashing unlock 只是把处置策略从拒绝改成警告，签名校验仍然执行，结果仍会写进启动状态。真正让校验消失的是关闭 verity 或刷入未签名的 vbmeta，两者都会让运行时完整性保护同时失效。只在解锁设备上验证，很容易漏掉锁定设备上「刷得进、开不了机」的组合。",
      },
      {
        type: "h",
        text: "dm-verity 与运行期取证",
      },
      {
        type: "p",
        text: "dm-verity 把哈希树放进块设备，每个 4K 页读取时校验，失败返回 EIO。它与 AVB 的分工是：AVB 在启动时确认「这棵树的根是签过的那一个」，verity 在运行期确认「这一页属于这棵树」。因此 verity 失败的表现往往不是开机失败，而是某个服务读文件报 IO 错误、数据库打不开、OTA 校验不通过。取证时先看 ro.boot.veritymode 是 enforcing 还是 disabled，再看 dmesg 里是否有 verity 的块号与期望摘要，最后才怀疑文件系统本身。若根因是分区被改而 vbmeta 没重签，正确的修法是重算 hashtree 并重签 vbmeta，而不是关掉 verity。",
      },
      {
        type: "p",
        text: "工程上最常见的三个坑：只重签 boot 却改了 system，描述符仍指向旧摘要；分区扩容后没有重新生成 hashtree，树覆盖不到新增的块；在 userdebug 上关掉 verity 做验证，发版前忘了恢复，导致锁定设备起不来。把这三件事写进发布检查单，比故障后翻日志便宜得多。还有一条容易被忽略：vbmeta 本身也可能被链式覆盖。多级链上只要有一级的公钥被替换，下游所有校验都会按新密钥进行，所以密钥轮换必须从链根开始规划。把每一级的签名权限分开，避免一把钥匙能同时签 system 与 vendor，是这条链能长期维护的前提。链上的每个产物都应当可复现：同一份镜像、同一把密钥、同一组回滚值，换一台机器也应得到相同结果。这也是把生成步骤脚本化、而不是手工敲命令的理由。评审时对照产物与脚本，比对照口头描述可靠得多。",
      },
      {
        type: "p",
        text: "把 AVB 接进发布流水线时，最容易出错的是「谁负责生成描述符」。如果镜像由一条流水线产出、vbmeta 由另一条组装，两边对分区大小与内容的理解很容易漂移；正确做法是以最终镜像为唯一输入，在同一作业里生成 hashtree、组装 vbmeta 并签名，产物一起归档。校验环节要覆盖描述符数量、分区名、盐与回滚值，而不是只看签名是否通过。发布后再用设备的启动状态与 dmesg 抽样，能尽早发现「本地通过、整机失败」的差异。回滚策略也要在发布前想清楚：升级失败时是回退到上一版，还是留在当前版本重试。回退意味着要把回滚值维持在不会熔断的水平，或者在设计上允许同一回滚值对应多个版本。很多团队在第一次 OTA 失败后才发现，自己既不能降级也不能原地重试，只能整包重刷。把失败后的路径写进流程，比事后补救便宜，也更不容易在压力下做出错误决定。",
      },
    ],
    interview: [
      {
        q: "vbmeta 的签名到底覆盖了什么？为什么这样就够了？",
        level: "高频",
        a: "签名覆盖的是 vbmeta 自身的内容，包括头部、描述符集合与公钥元数据。描述符里已经写死了每个目标分区的摘要或哈希树根，因此验证 vbmeta 的签名，再按描述符核对分区，就等价于验证了整条链上的镜像。这个设计把「签名次数」压到一次，分区数量变化只影响描述符而不影响密钥管理。代价是描述符必须与镜像严格同步：镜像变了而描述符没变，链就断在分区核对那一步。",
      },
      {
        q: "改了 system 分区却只重签 boot.img，设备会怎样？",
        level: "高频",
        a: "boot 的签名仍然是有效的，但 vbmeta 里 system 的描述符还是旧的根摘要，按描述符核对时会失败。锁定设备会拒绝启动或落到 recovery，解锁设备会给出警告后继续，verity 在运行期读到被改的块时返回 EIO。问题的本质不是签名算法，而是描述符与镜像失去了对应关系。正确顺序是重新生成 hashtree、重新组 vbmeta、再签 vbmeta，boot 只有在内容真的变化时才需要重签。",
      },
      {
        q: "rollback index 防的是什么？它和签名是什么关系？",
        level: "进阶",
        a: "它防的是降级：攻击者拿到一份签名有效但存在已知漏洞的旧镜像，刷回去再利用漏洞。签名无法区分「旧但合法」和「新且合法」，所以需要一个单调计数器，把设备见过的最高版本记在防篡改存储里，bootloader 拒绝低于它的镜像。两者正交：签名回答「是不是发布者签的」，回滚索引回答「是不是足够新」。工程上要小心回滚位置与值的分配，写错会让整批设备在升级时被自己的熔断值挡住。",
      },
      {
        q: "dm-verity 校验失败，为什么常常不是开机失败？",
        level: "进阶",
        a: "因为 verity 的校验发生在运行期读块时，而不是启动时一次性扫全盘。启动阶段只验证哈希树的根，根对了就挂载；之后每次缺页读块才逐页校验，失败返回 EIO。于是故障表现为某个服务读文件失败、数据库损坏、OTA 包校验不过，但系统本身已经起来了。定位时要看 veritymode、dmesg 里的块号与摘要，以及具体是哪个文件落在被改的块上。把 verity 关掉能让系统起来，但那是掩盖问题。",
      },
      {
        q: "OTA 之后设备落到 recovery，怎么区分是 AVB 失败还是文件系统或 verity 的问题？",
        level: "系统",
        a: "先看启动阶段的日志与 recovery 的提示：AVB 失败通常带有明确的校验错误与分区名，说明签名或描述符不匹配；verity 的根校验失败也会在启动阶段报出来，但块级失败要等到运行期。再用 avbtool 在本地对 OTA 产物做一次 verify_image 与 info_image，确认描述符与镜像一致。若 AVB 通过而系统仍在运行期报 EIO，问题在分区内容或文件系统，不在签名链。最后核对回滚索引与设备熔断值，排除降级被拒。",
      },
      {
        q: "要设计一条支持 system 与 vendor 独立升级的 AVB 链，关键决策有哪些？",
        level: "系统",
        a: "第一是链的拓扑：用 chain 描述符把 vendor 的 vbmeta 公钥与回滚位置接进主 vbmeta，让两边可以各自签名、各自升级。第二是回滚位置的分配，每个可独立升级的分区要有独立的计数器，避免一方升级抬高另一方的门槛。第三是密钥与签名流程的隔离，vendor 密钥不应能签 system。第四是发布检查，描述符、镜像、回滚值必须同批生成。最后是回退策略：升级失败时如何回到上一版而不触发熔断，需要提前设计，而不是出事再改。",
      },
    ],
    quiz: [
      {
        q: "hashtree 描述符里不会出现下面哪一项？",
        options: ["哈希树的根摘要", "盐与块大小", "分区名与树的位置", "APK 的签名证书"],
        answer: 3,
        explanation:
          "hashtree 描述符描述的是块层校验所需的根、盐、块大小与位置；APK 证书属于应用签名体系，与 AVB 无关。",
      },
      {
        q: "旧镜像签名有效但 rollback index 低于设备熔断值，锁定设备会？",
        options: ["正常启动", "自动升级到最新版", "拒绝启动，防止降级", "只给警告后继续"],
        answer: 2,
        explanation:
          "回滚索引与签名正交，低于熔断值时即使签名有效也会被拒绝；警告后继续是解锁设备的处置方式。",
      },
      {
        q: "verity 校验失败在应用侧最可能表现为什么？",
        options: ["读文件返回 IO 错误", "开机直接进入 fastboot", "应用被卸载", "屏幕刷新率下降"],
        answer: 0,
        explanation:
          "verity 在块层校验，失败返回 EIO，表现为读文件或数据库操作报错；它不会直接把设备送进 fastboot，也不影响刷新率。",
      },
    ],
  },
  {
    id: "runtime-keystore",
    domainId: "framework",
    module: "运行时与安全",
    moduleOrder: 17,
    title: "Keystore2 与 KeyMint：密钥为什么不能离开安全世界",
    subtitle: "keyblob 只是密文句柄，操作在 TEE 内执行，attestation 才是可验证的身份。",
    minutes: 50,
    difficulty: 3,
    tags: ["Keystore2", "KeyMint", "keyblob", "attestation", "StrongBox"],
    keyPoints: [
      "应用只持有 keyblob 句柄，密钥材料由 KeyMint 在 TEE 或 StrongBox 内保存，framework 与 keystore2 都不接触明文。",
      "keyblob 用设备绑定密钥加密，换机或恢复出厂后无法解开，所以密钥不是可备份、可迁移的数据。",
      "每次使用都是一次 operation：begin 拿句柄、update 可多次、finish 结束；认证绑定的密钥还要带上有效的 auth token。",
      "attestation 把密钥属性写进证书扩展并逐级签名，验证方要校验链、challenge 与安全级别，而不是只看证书存在。",
      "密钥是否可用由创建参数决定：要求用户认证、绑定生物识别录入、锁屏后失效，都是策略而不是运行时权限。",
    ],
    sections: [
      {
        type: "p",
        text: "Android 的密钥体系有一条清晰的边界：应用进程永远不持有原始密钥。它拿到的是一个 keyblob，本质上是安全世界用设备绑定密钥加密后的密文，只有在 TEE 或 StrongBox 里才能解开。所有加密、解密、签名操作都以「操作会话」的形式在安全世界执行，应用只负责传明文与参数。这条边界带来两个直接后果：密钥无法被复制到另一台设备，备份与换机不能迁移它；密钥的使用受策略约束，是否需要用户认证、是否允许在锁屏下使用，都由创建时的参数决定。理解 Keystore 不是记住 API，而是分清三层的职责：framework 的 KeyStore 门面、keystore2 这个 binder 服务与数据库，以及 KeyMint HAL 后面的安全硬件。下文沿着调用路径、keyblob 与 attestation 三段展开，重点解释哪些性质由硬件保证，哪些只是框架约定。",
      },
      {
        type: "h",
        text: "三层结构与调用路径",
      },
      {
        type: "p",
        text: "应用调用 KeyStore 或 KeyGenerator，请求经 binder 到 keystore2；keystore2 负责命名空间、访问控制、密钥元数据与数据库，真正的密钥材料交给 KeyMint。KeyMint 是 HAL 接口，实现在 TEE 或 StrongBox 里，它持有设备绑定的密钥加密密钥，负责生成、导入、使用与证明。这个分层解释了为什么「删除应用数据」不等于「销毁密钥」：元数据在 keystore2 的数据库里，密钥材料在安全世界，两者的清理路径不同。也解释了为什么同一把别名在不同应用里互不可见：keystore2 按 uid 划分命名空间，别名只在所属命名空间内解析。厂商可以替换 KeyMint 后端，但 keystore2 的语义与访问控制相对稳定，应用不应依赖具体实现的细节。",
      },
      {
        type: "table",
        headers: ["层", "职责", "失败信号"],
        rows: [
          ["framework 的 KeyStore", "参数校验、别名解析、返回句柄", "参数错误，抛 IllegalArgumentException"],
          ["keystore2", "命名空间、访问控制、元数据与数据库", "PERMISSION_DENIED 或 KEY_NOT_FOUND"],
          ["KeyMint HAL", "生成、导入、使用与证明", "HAL 返回错误码，操作被拒"],
          ["TEE 或 StrongBox", "密钥材料与密码学运算", "硬件不可用，密钥永久失效"],
        ],
      },
      {
        type: "code",
        title: "创建一把要求强生物识别、可证明的签名密钥",
        language: "java",
        code:
          "KeyGenParameterSpec spec = new KeyGenParameterSpec.Builder(\n" +
          "        \"payment-key\",\n" +
          "        KeyProperties.PURPOSE_SIGN | KeyProperties.PURPOSE_VERIFY)\n" +
          "    .setAlgorithmParameterSpec(new ECGenParameterSpec(\"secp256r1\"))\n" +
          "    .setDigests(KeyProperties.DIGEST_SHA256)\n" +
          "    .setUserAuthenticationRequired(true)\n" +
          "    .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)\n" +
          "    .setInvalidatedByBiometricEnrollment(true)\n" +
          "    .setAttestationChallenge(challenge)\n" +
          "    .build();\n" +
          "KeyGenerator generator = KeyGenerator.getInstance(\n" +
          "        KeyProperties.KEY_ALGORITHM_EC, \"AndroidKeyStore\");\n" +
          "generator.init(spec);\n" +
          "generator.generateKey();",
      },
      {
        type: "h",
        text: "keyblob 与操作生命周期",
      },
      {
        type: "p",
        text: "keyblob 里除了密文，还带着密钥属性与完整性校验值；安全世界解开它时会核对属性有没有被篡改，所以改 keyblob 的任何一个字节都只会得到「密钥不可用」。操作生命周期是另一条容易忽略的约束：begin 返回操作句柄，update 可以多次，finish 结束并释放；认证绑定的密钥在 begin 时必须带上 auth token，token 里的 challenge 要与本次请求一致。把这三步拆到不同线程，或在中途让进程被杀，都会留下悬空句柄，直到超时被回收。工程上的建议是把一次加密压缩在尽量短的临界区里，避免在 update 与 finish 之间做网络或 IO。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "备份恢复后密钥为什么用不了",
        text: "keyblob 由设备绑定的密钥加密，换机或恢复出厂后那把密钥已经不存在，密文无法解开。备份工具即使把文件复制过去，也只能得到一堆无法使用的字节。正确做法是把密钥视为不可迁移的凭证：换机时重新生成，用旧设备解密后用新密钥重新加密，或者使用可迁移的对称密钥方案并接受更低的保护等级。",
      },
      {
        type: "h",
        text: "attestation 与锁屏策略",
      },
      {
        type: "p",
        text: "attestation 让密钥能自证：生成时可以带一个 challenge，KeyMint 会把密钥属性、安全级别、系统版本写进证书扩展，并用厂商密钥逐级签名到根。验证方要做的不是看证书存在，而是校验链、核对 challenge、确认安全级别与所需属性。锁屏策略则决定密钥什么时候可用：要求用户认证的密钥，锁屏后需要一次认证；绑定生物识别的密钥，在录入新指纹后会被永久失效。两者结合，才能让「锁屏即不可用」成为可验证的性质，而不是一句承诺。",
      },
      {
        type: "p",
        text: "常见误区有两个：把 attestation 当成设备完整性证明，实际上它只证明密钥生成在某个安全级别；把认证要求当成绝对安全，忽略 root 或 Hook 可以在认证之后劫持进程。密钥保护解决的是密钥不被导出，不解决使用密钥的进程被控制。涉及支付或身份的场景，还要叠加服务端风控与交易内容校验，并把关键操作放在认证后的短窗口内完成。最后是并发与配额。安全世界的运算资源有限，大量并发的签名请求会排队，表现为偶发的超时而不是明确的错误。应用侧要做限流与重试，服务端要能识别重复请求；把密钥操作当成稀缺资源来设计，比在超时后盲目重试更有效。",
      },
      {
        type: "p",
        text: "密钥的生命周期管理常被低估：创建时要决定用途、算法、认证要求与是否可 attest，使用时要限制并发操作与超时，销毁时要确认没有遗留的 keyblob 引用。应用卸载时 keystore2 会清理该 uid 命名空间下的密钥，但服务端保存的公钥不会随之消失；轮换密钥时，旧密钥要保留一段时间用于验签，直到所有历史签名都过期。把这些写成状态机，比在代码里散落条件判断更可靠。另一个实践是把密钥操作与业务事务解耦。签名通常需要用户认证，认证窗口很短，如果把网络请求、数据库写入都放在窗口内，失败率会很高。更好的顺序是先完成认证与签名，拿到结果后再做网络与持久化；失败时重试签名，而不是重试整个事务。这样既缩短了持有密钥的时间，也让失败路径更清晰，排查时能一眼看出是认证问题还是业务问题。",
      },
    ],
    interview: [
      {
        q: "应用拿到的 keyblob 里到底是什么？为什么它不能直接用来解密？",
        level: "高频",
        a: "keyblob 是安全世界输出的密文容器，里面包含被设备绑定密钥加密的密钥材料，以及明文可见的属性与完整性校验值。应用可以做的是把它原样存回去、在后续请求里再次引用，但它没有那把设备绑定密钥，也没有办法在安全世界之外执行运算。用它直接解密只会得到乱码。这条设计的目的是让密钥「可用而不可见」：应用能发起操作，却无法导出密钥，也无法在另一台设备上恢复它。",
      },
      {
        q: "为什么说 Keystore 的密钥不能备份？备份恢复后会发生什么？",
        level: "高频",
        a: "密钥材料被设备绑定的密钥加密，而这把绑定密钥通常不可导出，与设备的硬件根绑定。换机、恢复出厂或重新烧写安全分区后，绑定密钥变了，旧 keyblob 就再也解不开。备份工具复制的是密文，恢复后 keystore2 仍能查到别名与元数据，但每次使用都会失败。正确做法是把密钥当凭证而不是数据：换机时重新生成，用旧设备完成一次解密或签名迁移，或者改用可迁移方案并接受保护等级下降。",
      },
      {
        q: "认证绑定的密钥在 begin 时为什么需要 auth token？token 里有什么？",
        level: "进阶",
        a: "认证绑定意味着「使用密钥」这个动作必须有一次刚刚发生的用户认证作为前提，否则拿到进程控制权的人可以无限次调用。auth token 由 Gatekeeper 一类组件在验证成功后签发，里面带 challenge、用户标识、时间戳与一个由设备密钥计算的 MAC。KeyMint 在 begin 时校验 challenge 是否匹配本次请求、时间戳是否在窗口内、MAC 是否正确，三者都对才允许操作。challenge 与时效一起挡住了重放，MAC 挡住了设备外伪造。",
      },
      {
        q: "attestation 证书链应该怎么验证？只检查证书存在有什么问题？",
        level: "进阶",
        a: "要验证四件事：证书链能否走到可信根、challenge 是否与本次请求一致、证书里的安全级别是否符合要求、密钥属性是否包含预期用途与来源。只检查证书存在，等于接受任何一把自签或旧证书，攻击者可以用一台被攻破的设备生成一张看起来正常的证书。challenge 的作用是把证书与本次会话绑定，防止拿旧证书冒充。验证逻辑应放在服务端，并且对根证书做固定，而不是信任设备上报的任意链。",
      },
      {
        q: "锁屏之后后台签名失败，报未认证，你会怎么设计？",
        level: "系统",
        a: "先确认这是设计要求而不是缺陷：密钥被设为使用前必须认证，锁屏后确实不可用。设计上应该把需要签名的操作安排在认证后的短窗口内，或者在需要时主动触发一次认证，而不是延长认证有效期或关闭认证要求。对于必须在后台完成的操作，应改用不要求认证、但权限更窄的密钥，并配合服务端风控。把认证窗口无限延长，等价于取消这条保护，只是让失败延后发生。",
      },
      {
        q: "如果要在应用里实现「换机后仍能解密历史数据」，你会怎么设计密钥体系？",
        level: "系统",
        a: "Keystore 的硬件密钥不可迁移，所以不能把它当作数据加密的唯一根。可行方案是双层：用一把可迁移的对称数据密钥加密历史数据，再用 Keystore 里的硬件密钥保护这把数据密钥；换机时通过旧设备的授权导出数据密钥，用新设备的硬件密钥重新包裹。导出环节要有用户认证与服务端审批，并限制次数。另一种方案是把数据密钥托管在服务端，用硬件密钥做本地二次保护。两种方案都要接受一个事实：可迁移性越强，单点泄露的后果越大。",
      },
    ],
    quiz: [
      {
        q: "真正持有密钥材料的是哪一层？",
        options: [
          "KeyMint 之后的 TEE 或 StrongBox",
          "应用进程的堆内存",
          "keystore2 的数据库文件",
          "framework 的 Binder 缓存",
        ],
        answer: 0,
        explanation:
          "keystore2 只保存元数据与 keyblob，密钥材料在安全世界；应用与 framework 都只接触句柄与密文。",
      },
      {
        q: "keyblob 被改了一个字节，最可能的结果是？",
        options: [
          "密钥自动迁移到新设备",
          "keystore2 自动修复密文",
          "应用获得更高权限",
          "完整性校验失败，密钥不可用",
        ],
        answer: 3,
        explanation:
          "keyblob 带完整性校验，安全世界解开时会核对属性与校验值；篡改只会让密钥不可用，不会自动修复或提权。",
      },
      {
        q: "录入新指纹后原有签名密钥失效，是因为创建时设置了？",
        options: [
          "setUserAuthenticationRequired(false)",
          "setRandomizedEncryptionRequired(false)",
          "setInvalidatedByBiometricEnrollment(true)",
          "setKeySize(2048)",
        ],
        answer: 2,
        explanation:
          "该参数让密钥在生物识别模板变化后永久失效，防止新录入的指纹接管旧密钥；其余参数与失效语义无关。",
      },
    ],
  },
  {
    id: "runtime-gatekeeper",
    domainId: "framework",
    module: "运行时与安全",
    moduleOrder: 18,
    title: "Gatekeeper 与合成密码：锁屏密码如何变成可验证的凭证",
    subtitle: "HAL 只存验证值与失败计数，auth token 由设备密钥签名，vold 用合成密码解开 CE。",
    minutes: 45,
    difficulty: 3,
    tags: ["Gatekeeper", "合成密码", "auth token", "FBE", "锁屏"],
    keyPoints: [
      "Gatekeeper 在安全世界保存密码验证值与失败计数，验证通过后签发带 challenge、用户与时间戳的 auth token。",
      "失败计数落在防回滚存储，重启不清零；HAL 用递增延迟把在线爆破的成本抬到不可行。",
      "合成密码由锁屏密码派生，vold 用它解开用户 CE 密钥；改密码只重包裹合成密码，不重加密全部数据。",
      "auth token 由 Keystore 消费以授权认证绑定密钥，token 有时效且绑定 challenge，重放无效。",
      "忘记密码后清除锁屏等于销毁 CE 密钥，数据无法恢复；声称保留数据的解锁都在绕过安全模型。",
    ],
    sections: [
      {
        type: "p",
        text: "锁屏密码在系统里不是一把钥匙，而是一条链：Gatekeeper 在安全世界验证它，验证通过后签发一枚 auth token；Keystore 消费这枚 token 来授权受保护的密钥；vold 用由密码派生的合成密码解开用户的数据密钥。三段各管一件事，任何一段断开，用户体验都是「密码对了但解不开」。理解这条链，才能解释几个反直觉的现象：忘记密码后清除锁屏并不能恢复数据，因为 CE 密钥已经随合成密码一起丢失；改密码很快，因为只需要重新包裹合成密码，而不是重新加密整个数据分区；连续输错会被退避，因为失败计数存在防回滚的存储里，重启也不清零。下文按 HAL 存储、合成密码与 token 协作三段展开，每一段都指出最容易误判的故障形态。",
      },
      {
        type: "h",
        text: "Gatekeeper 的存储与节流",
      },
      {
        type: "p",
        text: "Gatekeeper 是一个 HAL，实现在 TEE 里，对外暴露 enroll、verify、delete 等方法。enroll 时它把密码用一个只存在于安全世界的密钥处理成验证值，连同随机的 password handle 存进防回滚存储；verify 时用同样的方式重算并比对，成功则签发 token，失败则把计数加一。计数不是普通整数：它需要在重启、刷机、回滚后仍然单调，所以落在 RPMB 一类的位置。超过阈值后，HAL 按失败次数做指数退避，让在线爆破的尝试成本随时间上升。这条设计的目标不是「猜不中」，而是「猜得足够慢」，让攻击者无法在合理时间内覆盖密码空间。",
      },
      {
        type: "code",
        title: "查看锁屏与加密状态",
        language: "bash",
        code:
          "# 验证当前锁屏密码，观察返回码而不是只看界面\n" +
          "adb shell locksettings verify\n" +
          "adb shell locksettings get-disabled\n" +
          "\n" +
          "# 加密与挂载状态：确认 CE 是否已解锁\n" +
          "adb shell getprop ro.crypto.state\n" +
          "adb shell dumpsys mount | grep -iE 'emulated|unlocked'\n" +
          "\n" +
          "# 锁屏失败、节流与 Gatekeeper 的日志\n" +
          "adb logcat -b all -d | grep -iE 'gatekeeper|lockout|throttle'",
      },
      {
        type: "table",
        headers: ["状态", "存放位置", "重启之后"],
        rows: [
          ["密码验证值", "Gatekeeper 的防回滚存储", "保留"],
          ["失败计数", "同上，单调递增", "保留，不清零"],
          ["auth token", "内核 keyring 或进程间传递", "失效，需要重新认证"],
          ["合成密码外层", "用户数据分区的元数据", "保留，随密码更新"],
        ],
      },
      {
        type: "h",
        text: "合成密码与 CE 解锁",
      },
      {
        type: "p",
        text: "合成密码是一个随机值，用户数据密钥由它派生。合成密码本身被两层包裹：外层用从锁屏密码派生的密钥加密，内层与 Gatekeeper 的验证结果绑定。解锁时，vold 先请 Gatekeeper 验证密码并拿到 token，再用 token 与密码一起解开合成密码，最后用它解开用户的 CE 密钥、挂载 CE 存储。改密码时只需要用新密码重新包裹同一个合成密码，数据密钥不变，所以改密码是秒级的；忘记密码时合成密码解不开，数据密钥就永远拿不到，清除锁屏只能重建一个空的数据分区。这也是为什么清除锁屏在安全模型里等价于销毁数据，而不是绕过密码。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "清锁屏不是解密",
        text: "恢复出厂或清除锁屏会重新生成合成密码与数据密钥，旧的 CE 数据再也无法解开。任何声称能保留数据解锁的工具，要么利用了备份或调试接口，要么在骗人。企业设备可以在设计阶段启用托管，把合成密码的一份副本交给服务端，这是需要提前决定的能力，不是事后补的开关。",
      },
      {
        type: "h",
        text: "auth token 与 Keystore 的协作",
      },
      {
        type: "p",
        text: "auth token 里带着 challenge、用户标识、时间戳与一个由 Gatekeeper 密钥计算的 MAC。Keystore 收到 begin 请求时会把 token 交给 KeyMint 校验：challenge 必须匹配本次操作，时间戳必须在有效窗口内，MAC 必须正确。这三个条件让 token 不能被重放、不能跨操作使用、不能在设备外伪造。工程上常见的失败是 token 过期：应用在后台等太久才发起签名，窗口已经过去，表现为偶发的未认证异常。修法不是延长超时，而是在需要时重新触发认证，并把签名操作放在认证之后尽快执行。",
      },
      {
        type: "p",
        text: "排障时把三类问题分开：密码错，Gatekeeper 返回失败并计数；HAL 不可用，验证直接报错且计数不变；token 过期或被拒，密码是对的但 Keystore 拒绝。三者的日志位置不同，用户看到的现象却都像密码不对。先确认是哪一类，再谈修复，能省掉大量无效尝试。最后是恢复路径的设计。企业设备可以托管合成密码，个人设备通常只能清除数据；两条路径的用户预期完全不同，产品文案与客服流程必须提前对齐。把忘记密码会发生什么写进首次设置页，比事后解释更能减少纠纷。",
      },
      {
        type: "p",
        text: "锁屏相关的可观测性要在三个位置布点：Gatekeeper 的失败计数与 HAL 返回码、vold 的密钥状态、Keystore 的认证失败原因。只采集其中一个，会把「密码错」和「密钥没解开」混为一谈。线上指标建议按用户分桶统计失败率与解锁耗时，异常升高往往先出现在某个厂商的 HAL 实现上，而不是框架层。灰度时把锁屏流程纳入冒烟，比只测应用启动更能提前发现问题。还有一个容易忽略的边界：多用户与工作资料。每个用户有独立的合成密码与 CE 密钥，切换用户相当于一次新的解锁流程；删除用户会销毁它的密钥，但不影响其他用户。企业场景还会叠加设备策略，比如强制密码复杂度、限制失败次数、禁用生物识别。这些策略最终都要落到 Gatekeeper 的 enroll 与 verify 参数上，而不是停留在框架层的开关。把这三类问题的判定写成排查清单，值班同学就不必从零推理；清单也要随版本更新，否则会把过时经验当成结论。锁屏是用户每天都会经过的路径，任何一点不确定性都会被放大成不信任。宁可多写一条判据，也不要让用户反复试密码。",
      },
    ],
    interview: [
      {
        q: "锁屏密码在系统里是怎么被验证的？为什么系统不需要保存明文？",
        level: "高频",
        a: "enroll 时 Gatekeeper 在安全世界里对密码做带随机盐的处理，得到验证值并保存，同时保存一个随机的 password handle。verify 时用同样的过程重算并比对，全程明文只在可信执行环境里短暂存在，framework 与 vold 都拿不到。这样即使数据分区被完整读走，攻击者也只有验证值，不能反推密码，更不能直接用它解密数据。密码的强度与盐、迭代参数共同决定了离线爆破的成本。",
      },
      {
        q: "连续输错密码，为什么等待时间会越来越长？这个状态存在哪里？",
        level: "高频",
        a: "失败计数保存在 Gatekeeper 自己的防回滚存储里，通常是 RPMB 一类只能单调递增的位置，重启或刷写普通分区都清不掉。每次失败计数加一，超过阈值后 HAL 按次数做指数退避，让下一次尝试要等更久。目标是把在线爆破的成本抬到不可行，而不是让密码变得不可猜。工程上要区分「用户忘了密码」与「被暴力尝试」，前者的恢复路径是清除数据，后者应该触发更严格的策略甚至设备锁定。",
      },
      {
        q: "合成密码解决什么问题？为什么改密码几乎瞬间完成？",
        level: "进阶",
        a: "如果直接用密码派生数据密钥，改密码就必须用旧密钥解密、再用新密钥重新加密整个数据分区，代价不可接受。合成密码引入一层间接：数据密钥由随机合成密码派生，合成密码再用密码派生的密钥包裹。改密码只更换外层包裹，数据密钥与文件内容都不动，所以是秒级的。这层间接也让不同认证方式（密码、图案、生物识别）可以共享同一个数据密钥，而各自维护自己的外层。",
      },
      {
        q: "auth token 怎么防止被截获后重放？",
        level: "进阶",
        a: "token 里带 challenge、时间戳与 MAC。challenge 由本次请求生成，KeyMint 会核对它是否与当前操作一致；时间戳限制 token 的有效窗口；MAC 用只存在于安全世界的 Gatekeeper 密钥计算，设备外无法伪造。三者叠加，截获的 token 既不能用于另一笔操作，也不能在窗口外使用，还不能在另一台设备上重算。工程上仍要注意窗口长度：太长会扩大重放面，太短会让正常操作频繁失败。",
      },
      {
        q: "用户忘记锁屏密码，有没有办法在不丢数据的前提下恢复？",
        level: "系统",
        a: "在默认的 FBE 模型下没有后门：合成密码由密码与 Gatekeeper 的结果共同保护，密码忘了就解不开，清除锁屏只能重建空的数据分区。可行的例外都要在设计阶段引入：企业设备可以把合成密码托管给服务端，或者使用可恢复的密钥托管方案；个人设备如果开启了云备份，恢复的是备份内容而不是原分区。把「能恢复」当成默认能力，等于在系统里留一个不依赖密码的解密路径，这与锁屏的安全目标直接冲突。",
      },
      {
        q: "设计一条锁屏、生物识别与 Keystore 的认证链，边界应该划在哪里？",
        level: "系统",
        a: "锁屏密码是根凭证，负责解锁合成密码与签发 auth token；生物识别是便捷通道，成功时授权一次受保护的密钥操作，但不改变数据密钥。Keystore 只认 token 与密钥策略，不关心用户是输密码还是按指纹，因此边界在「谁签发 token、token 能授权什么」。设计上要让高价值操作强制走密码或强生物识别，允许低价值操作使用较弱的认证；同时限制 token 的有效窗口与使用次数。把生物识别当成密码的完全替代，会让「换指纹即接管」成为现实风险。",
      },
    ],
    quiz: [
      {
        q: "Gatekeeper 的失败计数为什么重启后仍然有效？",
        options: [
          "因为它写在应用沙盒里",
          "因为系统每次开机重新计数",
          "因为它保存在防回滚存储中",
          "因为 Keystore 会同步计数",
        ],
        answer: 2,
        explanation:
          "计数落在防回滚的单调存储里，重启与普通刷写都清不掉；写在沙盒或内存里都能被绕过。",
      },
      {
        q: "改锁屏密码很快，根本原因是？",
        options: [
          "只重新包裹合成密码，数据密钥不变",
          "系统只改了界面上的提示",
          "文件系统被整体重写",
          "Gatekeeper 删除了旧密码",
        ],
        answer: 0,
        explanation:
          "数据密钥由合成密码派生，改密码只更换外层包裹，不触碰文件内容，因此是秒级操作。",
      },
      {
        q: "auth token 里的 challenge 主要用来？",
        options: [
          "压缩 token 体积",
          "加密传输内容",
          "标识设备型号",
          "把 token 绑定到本次操作，防重放",
        ],
        answer: 3,
        explanation:
          "challenge 由本次请求生成并由 KeyMint 核对，使截获的 token 无法用于另一笔操作；它与时效、MAC 一起构成防重放。",
      },
    ],
  },
  {
    id: "runtime-seccomp",
    domainId: "framework",
    module: "运行时与安全",
    moduleOrder: 19,
    title: "seccomp-bpf：给应用进程的第二道系统调用闸门",
    subtitle: "BPF 按架构与 syscall 号放行，TSYNC 保证线程一致，命中默认动作就是信号或终止。",
    minutes: 47,
    difficulty: 3,
    tags: ["seccomp", "BPF", "SIGSYS", "TSYNC", "Zygote"],
    keyPoints: [
      "seccomp 在 syscall 入口执行 BPF，只能读架构、syscall 号与参数值，不能解引用指针，因此做不了路径级判断。",
      "Android 在 zygote 里按 targetSdk 与架构装载不同策略，fork 后线程共享过滤器，TSYNC 负责同步到已有线程。",
      "策略是白名单：未列出的 syscall 命中默认动作，默认动作可能是 TRAP 或 KILL，不能假设一定有可读错误码。",
      "seccomp 与 SELinux 互补：前者限制能发起哪些 syscall，后者限制 syscall 能访问哪些对象，两者都不替代能力检查。",
      "排查 seccomp 杀进程要看 SIGSYS 与 audit 日志里的 syscall 号，而不是只盯 Java 栈。",
    ],
    sections: [
      {
        type: "p",
        text: "SELinux 管的是进程能访问哪些对象，seccomp 管的是进程能发起哪些系统调用。后者更靠近内核入口：过滤器是一段 BPF 程序，内核在每次 syscall 进入时执行它，根据返回值决定放行、返回错误还是终止进程。Android 从 8.0 起给应用进程装上这层过滤器，目的是缩小攻击面——即使攻击者拿到了进程控制权，能用的 syscall 也被限制在一个很窄的白名单里。这层机制的边界很明确：BPF 只能读 syscall 号、参数的值与架构，不能解引用指针，因此它做不了路径级或内容级判断；它也不是沙箱的唯一一层，能力检查、SELinux 与命名空间仍在各自的位置上。下文先讲过滤器能看到什么，再讲装载时机与架构差异，最后给出 SIGSYS 的取证顺序。",
      },
      {
        type: "h",
        text: "过滤器能看到什么",
      },
      {
        type: "p",
        text: "经典 BPF 程序作用在 seccomp_data 结构上，可见字段只有架构、指令指针、syscall 号与六个参数寄存器的值。参数的值可以比较，但不能当指针解引用：过滤器无法知道某个指针指向的路径字符串是什么。这决定了策略的粒度是「允许 openat 这个调用」，而不是「允许打开某个目录下的文件」。返回值表达处置方式：ALLOW 放行，ERRNO 让调用返回指定错误码，TRAP 发 SIGSYS，KILL_PROCESS 直接终止整个进程。Android 的策略以白名单为主，未列出的 syscall 命中默认动作；默认动作随版本与架构不同，可能是 TRAP 也可能是 KILL，所以不能假设被拦一定会有可读的错误码。",
      },
      {
        type: "code",
        title: "一个最小过滤器与它的装载方式",
        language: "cpp",
        code:
          "struct sock_filter filter[] = {\n" +
          "  BPF_STMT(BPF_LD | BPF_W | BPF_ABS,\n" +
          "           offsetof(struct seccomp_data, nr)),\n" +
          "  BPF_JUMP(BPF_JMP | BPF_JEQ | BPF_K, __NR_read, 0, 1),\n" +
          "  BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ALLOW),\n" +
          "  BPF_STMT(BPF_RET | BPF_K, SECCOMP_RET_ERRNO | EPERM),\n" +
          "};\n" +
          "\n" +
          "struct sock_fprog prog = {\n" +
          "  .len = (unsigned short)(sizeof(filter) / sizeof(filter[0])),\n" +
          "  .filter = filter,\n" +
          "};\n" +
          "\n" +
          "prctl(PR_SET_NO_NEW_PRIVS, 1, 0, 0, 0);\n" +
          "syscall(__NR_seccomp, SECCOMP_SET_MODE_FILTER,\n" +
          "        SECCOMP_FILTER_FLAG_TSYNC, &prog);",
      },
      {
        type: "table",
        headers: ["返回动作", "内核行为", "应用可见结果"],
        rows: [
          ["SECCOMP_RET_ALLOW", "放行", "调用正常执行"],
          ["SECCOMP_RET_ERRNO", "不执行，返回错误码", "errno 被置为指定值"],
          ["SECCOMP_RET_TRAP", "发 SIGSYS 信号", "进程收到信号，通常崩溃"],
          ["SECCOMP_RET_KILL_PROCESS", "直接终止", "无栈无错误码，只剩退出记录"],
        ],
      },
      {
        type: "h",
        text: "装载时机与架构差异",
      },
      {
        type: "p",
        text: "过滤器在 zygote 里装载，fork 之后被子进程继承。装载时机在 specialize 之后、进入 managed code 之前，策略按 targetSdk 与架构选择：64 位进程用一套，32 位兼容进程用另一套，两套的 syscall 号并不通用。TSYNC 标志保证过滤器同步到进程的所有线程；不带 TSYNC 的装载只作用于调用线程，多线程进程里会留下没被过滤的线程，这是自定义 native 服务最容易踩的坑。策略更新同样受版本约束：新版本新增的 syscall 如果只在新的策略文件里放行，旧版本系统上的同一份代码就会在第一次调用时被杀，所以 native 库要做能力探测，而不是假设系统一定放行。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "为什么是白名单而不是黑名单",
        text: "黑名单只能拦住已知的危险调用，任何新增或冷门的 syscall 都默认放行，攻击面随内核版本增长。白名单反过来：默认拒绝，需要的能力逐条列出。代价是兼容性——运行时、JIT、图形驱动都可能用到不常见的 syscall，漏掉一条就表现为随机崩溃。所以策略维护要把崩溃当成信号，补齐后回归，而不是把默认动作改成放行。",
      },
      {
        type: "h",
        text: "与其他层的分工和取证",
      },
      {
        type: "p",
        text: "seccomp 与 SELinux 互补但不重叠：前者限制能不能发起某个 syscall，后者限制这个 syscall 能不能访问某个对象。一个进程可以允许 openat 却被 SELinux 拒绝打开特定路径；也可以被 seccomp 直接杀掉，根本走不到 SELinux 检查。能力与命名空间又在另一层：它们决定进程有没有权限、看到什么视图。排障时先确定进程是怎么死的：如果是 SIGSYS，看 dmesg 或 audit 里的 syscall 号与架构；如果是 EPERM，多半是 SELinux 或能力检查；如果是普通崩溃，才回到代码。",
      },
      {
        type: "p",
        text: "自定义 native 服务的常见错误是照抄应用的策略，把 JIT 或调试相关的 syscall 一起关掉，结果在低端机上偶发崩溃；另一个错误是在 64 位策略里放行了某个调用，忘了 32 位兼容进程用的是另一份文件。验证方式是分别在 64 位与 32 位进程里跑同一套用例，并抓一次 dmesg 确认没有 SIGSYS 记录。策略与代码要一起版本化，回滚时同步回滚，否则会出现「代码回退了、策略还在拦」的组合。最后是策略的所有权。seccomp 策略通常由系统团队维护，但真正的调用集合来自应用与运行时；没有跨团队的变更通知，策略迟早会与代码脱节。把策略变更纳入发布说明，并给应用团队一个查询当前白名单的入口，能显著降低协作成本。",
      },
      {
        type: "p",
        text: "策略的可维护性取决于谁能改、怎么验证。把策略文件放进与代码同一个仓库，用同一套流水线跑 32 位与 64 位用例，能让「代码用了新 syscall、策略没放」在合并前暴露。运行时再加一层兜底：在调试构建里把默认动作设为记录而非终止，收集真实调用集合，稳定后再收紧。生产构建不要保留记录模式，否则等于没有过滤，只是把风险藏了起来。另一个细节是崩溃归因。SIGSYS 的 tombstone 里通常能看到信号与寄存器，但不一定直接给出 syscall 号；dmesg 的 audit 行更可靠。把这两处日志接进崩溃平台，并给 seccomp 相关的崩溃单独打标签，能避免把它误判成普通的 native 崩溃。长期看，这类崩溃的数量应该随策略稳定而趋近于零，持续出现说明某个依赖在演进，需要重新评估白名单。策略收紧的节奏应当与运行时版本对齐，避免一次系统升级同时改变白名单与调用集合；变更记录里写清原因，比只写改了哪一行更有价值。",
      },
    ],
    interview: [
      {
        q: "seccomp 和 SELinux 到底各管什么？为什么不能只留一个？",
        level: "高频",
        a: "seccomp 决定进程能不能发起某个 syscall，SELinux 决定这个 syscall 能不能访问某个对象。只知道 syscall 名，无法判断访问的是哪个文件；只知道对象类型，无法阻止进程调用危险但参数合法的接口。两者组合才能表达「这个进程只能用这些调用，并且只能碰这些对象」。能力检查与命名空间再补上「有没有权限」和「看到什么视图」。去掉任何一层，都会在攻击面上留一个明显的缺口。",
      },
      {
        q: "为什么 seccomp 不能按文件路径过滤？",
        level: "高频",
        a: "BPF 只能读 seccomp_data 里的寄存器值，指针只是一个数字，过滤器没有能力把它解引用成内核里的路径字符串。要按路径判断，只能把策略放到更上层，比如 SELinux 的文件标签或 LSM 钩子。这也是为什么 seccomp 的粒度天然是 syscall 级的：它能拦住 openat，却不能区分打开的是哪个文件。理解这一点，就不会试图用 seccomp 实现「禁止访问某个目录」这类需求。",
      },
      {
        q: "TSYNC 解决什么问题？不加会有什么后果？",
        level: "进阶",
        a: "seccomp 过滤器是线程级的，装载时默认只作用于调用它的那个线程。多线程进程里，其他已经存在的线程不会被过滤，攻击者只要在那些线程上发起 syscall 就能绕过。TSYNC 让内核把同一个过滤器同步到进程内所有线程，装载要么全部成功、要么失败。代价是装载时如果有线程无法同步，整个调用会失败，所以要在进程还没有大量线程时尽早装载。自定义 native 服务如果只在主线程装过滤器，剩下的工作线程就是缺口。",
      },
      {
        q: "Android 的 seccomp 策略为什么要按 targetSdk 与架构分开？",
        level: "进阶",
        a: "不同 targetSdk 的应用依赖的运行时行为不同，新版本可能收紧允许的 syscall 集合；32 位与 64 位的 syscall 号、调用约定也不同，无法共用一份表。分开策略让系统可以在不破坏旧应用的前提下逐步收紧，也让兼容层有明确的边界。代价是维护成本：新增一个 syscall 要同时更新多份策略并回归两种架构。工程上把策略文件和代码放在同一个版本库里，能减少「代码用了、策略没放」的错配。",
      },
      {
        q: "线上出现 SIGSYS 崩溃，你会怎么定位？",
        level: "系统",
        a: "先确认信号来源：dmesg 或 audit 里通常会有 seccomp 记录，包含 syscall 号、架构与进程名；没有的话，用 tombstone 里的信号信息与调用栈交叉验证。拿到 syscall 号后查它属于哪个库、在什么路径上被调用，再判断是策略漏放还是代码用了不该用的接口。修复有两条路：补策略并回归，或改代码避开该调用。补策略要同时覆盖 32 位与 64 位，并在旧版本系统上验证，因为策略随版本不同。",
      },
      {
        q: "要给一个自定义 native 服务加 seccomp，你会怎么设计策略与回归？",
        level: "系统",
        a: "先跑一遍完整用例，用 strace 或审计模式收集真实使用到的 syscall 集合，而不是凭经验列白名单。然后按最小集生成策略，默认动作选 ERRNO 或 TRAP 以便早期发现，稳定后再考虑更严格的处置。回归要覆盖启动、稳态、异常路径与 32 位兼容进程，并在不同内核版本上跑，因为新内核可能引入新的调用。最后把策略纳入版本管理与发布检查，确保升级、回滚时策略与二进制同步。",
      },
    ],
    quiz: [
      {
        q: "seccomp 过滤器能直接判断下面哪一项？",
        options: [
          "被打开文件的路径字符串",
          "调用进程的 SELinux 域",
          "目标文件的 inode 号",
          "syscall 号与参数寄存器的值",
        ],
        answer: 3,
        explanation:
          "BPF 只能读 seccomp_data 里的架构、syscall 号与参数值，不能解引用指针，也读不到 SELinux 域或 inode。",
      },
      {
        q: "多线程进程装载过滤器时没有加 TSYNC，后果是？",
        options: [
          "所有线程都被过滤",
          "只有调用线程被过滤，其他线程可绕过",
          "内核拒绝装载",
          "过滤器自动复制到子进程",
        ],
        answer: 1,
        explanation:
          "过滤器默认是线程级的，TSYNC 才会同步到进程内所有线程；不加就留下未过滤的线程，形成绕过路径。",
      },
      {
        q: "进程被 seccomp 拦截并收到 SIGSYS，说明？",
        options: [
          "SELinux 拒绝了文件访问",
          "应用发生了 Java 空指针",
          "某个 syscall 命中了非放行的返回动作",
          "内核内存不足",
        ],
        answer: 2,
        explanation:
          "SIGSYS 来自 SECCOMP_RET_TRAP 一类的处置；SELinux 拒绝通常表现为 EACCES 或 EPERM，而不是这个信号。",
      },
    ],
  },
  {
    id: "runtime-vold",
    domainId: "framework",
    module: "运行时与安全",
    moduleOrder: 20,
    title: "vold 与 FUSE：一块 userdata 如何被切成多个视图",
    subtitle: "卷状态机、挂载命名空间与 FBE 密钥，共同决定应用看到哪个目录、能读到谁的文件。",
    minutes: 52,
    difficulty: 3,
    tags: ["vold", "FUSE", "FBE", "挂载命名空间", "存储卷"],
    keyPoints: [
      "vold 是 native 守护进程，管理卷的创建、挂载、卸载、密钥与文件系统检查，StorageManagerService 只是它的 binder 客户端。",
      "每个应用进程在 zygote 里拿到独立的挂载命名空间，共享存储的可见性按 userId 与权限裁剪。",
      "FBE 把数据分成 DE 与 CE，CE 密钥在用户解锁后才可用；解锁前读 CE 目录失败不是权限问题。",
      "共享存储的读写经过 MediaProvider 的 FUSE 层，scoped storage 的可见性由 FUSE 与媒体权限共同决定。",
      "卷相关故障先看 vold 日志里的卷状态机与 fsck 结果，再看框架侧 VolumeInfo，两者不一致时以 vold 为准。",
    ],
    sections: [
      {
        type: "p",
        text: "应用看到的存储是几个目录，内核看到的是一组挂载点，中间隔着 vold。vold 是 native 守护进程，监听内核的 uevent 与框架下发的命令，负责卷的创建、挂载、卸载、密钥状态与文件系统检查；StorageManagerService 只是它的 binder 客户端，把用户与应用的请求翻译成 vold 命令，再把卷状态回传给框架。这条分工解释了很多现象：为什么 adb 能看到 /data/media 下的文件而应用看不到，为什么解锁前后同一个路径的可读性不同，为什么 OTA 之后第一次开机会多出一段文件系统检查的时间。理解 vold 的核心是三件事：卷的状态机、每个进程的挂载命名空间，以及 FBE 的密钥状态。下文按状态机、命名空间与取证顺序展开，重点解释同一路径在不同进程里为何有不同的可见性。",
      },
      {
        type: "h",
        text: "卷状态机与密钥",
      },
      {
        type: "p",
        text: "一个卷从出现到可用要经过一串状态：物理介质被内核识别后，vold 创建卷对象；随后按类型决定是否加密、是否可挂载；挂载成功后卷进入 mounted，框架才能对外暴露 VolumeInfo。卸载不是瞬间的，要先经过 ejecting 让应用释放句柄，再 unmount，最后可能进入 removed。密钥是另一个维度：FBE 把数据分成 DE 与 CE 两部分，DE 在开机时用设备密钥解开，CE 要等用户解锁后用合成密码解开。所以「卷已挂载」不等于「CE 可用」，应用在解锁前读 CE 目录会失败，这不是权限问题，而是密钥还没就位。较新版本还会用 checkpoint 快照把 OTA 期间的写入暂存起来，重启时合并，合并失败会让存储停在只读或需要 fsck 的状态。",
      },
      {
        type: "code",
        title: "查看卷状态与 vold 日志",
        language: "bash",
        code:
          "# 卷列表与磁盘\n" +
          "adb shell sm list-volumes all\n" +
          "adb shell sm list-disks\n" +
          "\n" +
          "# vold 的日志与文件系统检查结果\n" +
          "adb logcat -b all -d | grep -iE 'vold|fsck'\n" +
          "adb shell dmesg | grep -iE 'f2fs|ext4|vold'\n" +
          "\n" +
          "# 解锁前后各看一次，确认 CE 是否可用\n" +
          "adb shell dumpsys mount | grep -iE 'emulated|unlocked|state'",
      },
      {
        type: "table",
        headers: ["卷状态", "含义", "典型触发"],
        rows: [
          ["unmounted", "已识别但未挂载", "刚插入介质或刚创建卷"],
          ["mounting", "正在挂载或等待密钥", "解锁流程中，CE 尚未就绪"],
          ["mounted", "可读写并已上报框架", "挂载与密钥都成功"],
          ["ejecting", "等待应用释放句柄", "用户拔出或切换用户"],
          ["removed", "卷已移除", "介质拔出或用户删除"],
        ],
      },
      {
        type: "h",
        text: "命名空间与 FUSE",
      },
      {
        type: "p",
        text: "共享存储不是一块所有人都能读的磁盘，而是一组按进程裁剪的视图。每个应用进程在 zygote 里拿到独立的挂载命名空间，vold 与 init 按 userId 和权限决定哪些挂载点可见；/storage/emulated/0 这样的路径在不同进程里可能指向不同的绑定挂载。Android 11 之后，共享存储的读写进一步收口到 MediaProvider 的 FUSE 层：应用的文件操作先经过 FUSE，再由 MediaProvider 以自己的身份落到真实文件系统。scoped storage 的可见性因此由两件事共同决定：FUSE 层的路径与权限判断，以及应用被授予的媒体权限。只改目录权限而不经过 FUSE，是很多「在 adb 里能读、在应用里读不到」问题的根源。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "adb 能看到不等于应用能看到",
        text: "adb shell 跑在 shell 用户下，它的命名空间与挂载视图和应用进程不同，权限也不一样。用 run-as 或直接在应用进程里验证，才能得到真实结果。反过来，应用里能读也不代表文件对其他应用可见：FUSE 会按调用方身份裁剪结果。",
      },
      {
        type: "h",
        text: "取证顺序",
      },
      {
        type: "p",
        text: "卷相关故障先看 vold：logcat 里搜 vold 与 fsck，确认卷状态机停在哪一步、文件系统检查是否失败；再看内核日志里有没有 IO 错误或介质掉线；最后才看框架侧的 VolumeInfo 与 StorageManager 调用。两者不一致时以 vold 为准，因为框架只是消费者。空间类问题还要区分卷满与配额满：前者看 df，后者看应用自己的缓存与系统配额，两者的报错文本经常一样。OTA 之后第一次开机变慢，多数是 fsck 或 checkpoint 合并在跑，属于预期成本，不要误判成卡死。",
      },
      {
        type: "p",
        text: "一个常被忽略的细节是卸载顺序：应用还持有文件句柄时，vold 的 unmount 会失败并重试，框架侧可能已经把卷标记为不可用，用户看到的是存储突然消失。正确做法是应用在收到存储状态变化时主动关闭句柄，系统在 ejecting 阶段给足时间，而不是靠重试硬拆。这类问题在拔卡、切换用户与 OTA 重启时最容易复现。最后是用户可见的状态。卷在挂载、卸载、检查中的每一种状态，最终都会变成设置页里的一句话或一个不可用的按钮；把内部状态映射成清晰的用户提示，和修好挂载同样重要。状态机与文案一起评审，能避免存储正常而界面说不可用这类低级问题。",
      },
      {
        type: "p",
        text: "外置存储是另一条容易出问题的路径：卷的 UUID、挂载点与权限会随插拔变化，应用不能假设路径固定。正确的做法是通过 StorageManager 或 MediaStore 拿到当前可用的卷与目录，监听状态变化，在卷被移除前关闭句柄。系统侧还要处理同一介质在不同用户下的视图差异，以及卷在格式化前后的类型变化。把路径当作稳定标识，是这类故障最常见的根因。空间治理也要分层：卷级容量、用户配额、应用缓存是三个不同的问题。卷满会让所有写入失败，配额满只影响某个应用，缓存超限则该由应用自己清理。排查时先看 df 与 vold 的卷状态，再看应用的实际占用，最后才怀疑文件系统损坏。把这三层混在一起，容易把一次缓存膨胀误判成存储故障，做了很多无效的底层检查。把内部状态与用户提示对齐，是存储体验里最容易被低估的一环；状态机改动时同步更新文案与埋点，才能让问题在用户抱怨之前被发现。",
      },
    ],
    interview: [
      {
        q: "vold 和 StorageManagerService 是什么关系？出问题先看谁？",
        level: "高频",
        a: "vold 是 native 守护进程，直接与内核、文件系统、密钥打交道，真正执行卷的创建、挂载、卸载与 fsck；StorageManagerService 是框架侧的 binder 服务，把应用与用户的请求翻译成 vold 命令，并把状态包装成 VolumeInfo 暴露给上层。两者是客户端与执行者的关系，所以故障时先看 vold 的日志与卷状态机，再看框架上报的状态。框架显示卷可用而 vold 说挂载失败时，以 vold 为准，因为状态源头在它那里。",
      },
      {
        q: "为什么用户解锁前，应用读不到自己的数据目录？",
        level: "高频",
        a: "因为用户数据是 FBE 加密的，CE 部分只有在解锁后用合成密码解开的密钥才能读。解锁前 CE 卷没有密钥，读目录会得到权限拒绝或文件不存在的错误，看起来像权限问题，实际是密钥还没就位。DE 部分在开机时就解开了，所以系统服务可以在解锁前工作。应用不应在 direct boot 阶段访问 CE 数据，需要的话用 device-protected storage，并把敏感数据放到 CE 侧。",
      },
      {
        q: "挂载命名空间解决了什么问题？",
        level: "进阶",
        a: "它让不同进程看到不同的挂载视图，而不是共享一张全局挂载表。应用进程可以只看到自己用户下的存储路径，看不到其他用户的目录，也看不到系统内部的挂载点；vold 可以在不重启的情况下为某个用户重新组织视图。这层隔离比单纯的目录权限更强，因为它连路径是否存在都能隐藏。代价是排障更复杂：在 adb 里存在的路径，在应用进程里可能根本不存在，必须用应用的身份去看。",
      },
      {
        q: "FUSE 在共享存储里扮演什么角色？为什么不直接给应用目录权限？",
        level: "进阶",
        a: "共享存储要让多个应用读写同一块空间，又不能互相越权，单靠目录权限无法表达「这个应用只能看自己的媒体」。FUSE 把文件操作转成用户态请求，由 MediaProvider 按调用方身份、路径与媒体权限逐次判断，再以它自己的权限落到真实文件系统。这样权限模型可以随版本演进，而不必改动内核或文件系统。代价是每次 IO 多一次用户态往返，所以大文件读写与大量小文件遍历会更贵。",
      },
      {
        q: "OTA 后第一次开机特别慢，怎么判断是不是 vold 在做事？",
        level: "系统",
        a: "看 logcat 里 vold 与 fsck 的时间戳，以及内核日志里的文件系统检查与 checkpoint 合并记录；如果慢发生在 data 挂载之前，基本可以锁定在 fsck 或快照合并。再看 CPU 与 IO 是否有持续占用，排除 dex2oat 一类的并行任务。确认是预期成本后，优化方向是减少需要检查的数据量、调整快照策略，而不是把它当成卡死。若 fsck 反复失败，要看是文件系统损坏还是存储介质问题。",
      },
      {
        q: "设计一个支持多用户与外置存储的应用，存储边界怎么划？",
        level: "系统",
        a: "私有数据放 CE 侧的应用目录，按 userId 隔离，解锁后才访问；需要跨用户或跨设备共享的内容走 MediaStore 或 SAF，让系统做权限判断；外置存储按卷与 UUID 管理，不能假设路径固定；direct boot 阶段只碰 device-protected 目录。还要处理卷的插拔与状态变化：监听存储状态、及时关闭句柄、在卷不可用时降级。最后要接受一个事实：路径在不同用户、不同命名空间下不一样，任何写死的绝对路径都会在某个场景失效。",
      },
    ],
    quiz: [
      {
        q: "应用在解锁前读 CE 目录失败，最准确的原因是？",
        options: [
          "CE 密钥尚未就位",
          "应用没有申请存储权限",
          "文件的 SELinux 标签错误",
          "MediaProvider 没有启动",
        ],
        answer: 0,
        explanation:
          "CE 数据要等用户解锁后用合成密码解开密钥才可读；这不是权限或标签问题，解锁后同一路径通常就能访问。",
      },
      {
        q: "卷处于 ejecting 状态时，系统主要在等什么？",
        options: [
          "等待内核识别介质",
          "等待用户输入密码",
          "等待 OTA 下载完成",
          "等待应用释放文件句柄",
        ],
        answer: 3,
        explanation:
          "ejecting 是卸载前的过渡态，给应用时间关闭句柄；硬拆会让持有句柄的进程出错，甚至留下损坏的文件。",
      },
      {
        q: "在 adb 里能读某个路径、应用里读不到，最可能因为？",
        options: [
          "设备的 CPU 架构不同",
          "应用的 versionCode 太低",
          "挂载命名空间与调用方权限不同",
          "文件系统是只读的",
        ],
        answer: 2,
        explanation:
          "adb 的 shell 用户与应用进程处在不同的命名空间与权限上下文，看到的挂载视图不同；要按应用身份验证。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_RUNTIME_B_CHECKS = {
  "runtime-selinux": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "neverallow 在什么阶段起作用？",
      options: [
        "运行期每次访问时",
        "编译期合并策略并检查最终规则集时",
        "开机时 init 加载策略时",
        "应用安装时",
      ],
      answer: 1,
      explanation:
        "neverallow 只在编译期比对规则集，不产生运行期规则，因此设备上不会看到它，也不能靠运行期日志判断它是否生效。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "给新建的 /data/vendor 子目录指定类型，应该改哪张表？",
      options: ["file_contexts", "seapp_contexts", "property_contexts", "init.rc"],
      answer: 0,
      explanation:
        "文件路径到类型的映射写在 file_contexts；seapp_contexts 决定进程域，property_contexts 决定属性标签。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "OTA 或备份恢复后，应用私有目录的标签变回默认类型，访问被拒，最先应该查什么？",
      options: [
        "应用的 targetSdk 是否过低",
        "设备的屏幕密度是否变化",
        "file_contexts 是否覆盖该路径，以及 restorecon 是否执行",
        "APK 使用的签名方案",
      ],
      answer: 2,
      explanation:
        "这是标签漂移：备份工具未必保留扩展属性，恢复后需要 restorecon 重打；先查规则是否覆盖该路径、再查重打时机。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "把 avc 变成策略回归的信号，最合理的做法是？",
      options: [
        "启动后抓 dmesg 与基线比对，新增拒绝即判失败",
        "只在发版前人工点一遍功能",
        "把所有域设为 permissive 以减少报错",
        "关闭审计日志",
      ],
      answer: 0,
      explanation:
        "策略改动需要可重复的断言：把启动阶段的 avc 与基线比对，新增拒绝就是回归；人工点功能与关闭日志都会漏掉问题。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "把域临时设为 permissive 后访问通过，最准确的结论是？",
      options: [
        "策略已经修好，可以长期保留",
        "标签一定错了",
        "该访问本来被策略拒绝，permissive 只是跳过检查",
        "内核没有加载策略",
      ],
      answer: 2,
      explanation:
        "permissive 只把拒绝改成记录，不改变策略；访问通过说明原本存在拒绝，根因可能是缺 allow 或标签错误。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "OTA 后某个 vendor HAL 起不来，avc 指向一个 platform 侧已不存在的类型，最可能的原因是？",
      options: [
        "vendor 镜像引用了已收缩的公开类型",
        "设备的 CPU 架构不支持",
        "HAL 的进程优先级太低",
        "应用的 targetSdk 太低",
      ],
      answer: 0,
      explanation:
        "system 与 vendor 独立升级时，vendor 策略可能仍引用已被移除的类型；这是版本不匹配，需要改 vendor 或补公开接口类型。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "新增一个只允许 system_app 访问的系统服务，最合理的做法是？",
      options: [
        "复用 system_server 的域并加一条 allow",
        "定义独立域与类型，补 allow、neverallow 并整包重编",
        "把服务设为 permissive 后上线",
        "只改 file_contexts 的路径正则",
      ],
      answer: 1,
      explanation:
        "独立域与类型才能让 neverallow 守住边界；复用宽域、permissive 或只改标签都无法表达「只允许 system_app」。",
    },
  ],
  "runtime-avb": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "vbmeta 的签名实际覆盖什么？",
      options: [
        "所有分区镜像的完整内容",
        "vbmeta 自身及其中描述符所引用的摘要",
        "boot.img 的 kernel 与 ramdisk",
        "设备的锁状态",
      ],
      answer: 1,
      explanation:
        "签名覆盖 vbmeta 自身，描述符里的摘要把目标分区绑定进来；分区内容本身不被直接签名，靠描述符间接覆盖。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "hashtree 描述符里不会出现下面哪一项？",
      options: ["根摘要", "盐与块大小", "分区名", "APK 签名证书"],
      answer: 3,
      explanation:
        "hashtree 描述符只描述块层校验所需的根、盐、块大小与位置；APK 证书属于应用签名体系。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "旧镜像签名有效但 rollback index 低于设备熔断值，锁定设备会？",
      options: ["正常启动", "拒绝启动以防止降级", "自动升级到最新版", "只给警告后继续"],
      answer: 1,
      explanation:
        "回滚索引与签名正交，低于熔断值时即使签名有效也会被拒绝；警告后继续是解锁设备的处置方式。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "解锁设备后，AVB 校验的行为是？",
      options: [
        "完全跳过签名校验",
        "只校验 boot 分区",
        "把校验交给应用",
        "仍执行校验，失败时改为警告并继续",
      ],
      answer: 3,
      explanation:
        "解锁改变的是失败后的处置策略，校验本身仍然执行；跳过校验需要显式关闭 verity 或刷入未签名镜像。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "verity 校验失败在应用侧通常表现为什么？",
      options: ["开机进入 fastboot", "应用被静默卸载", "读文件返回 IO 错误", "屏幕刷新率下降"],
      answer: 2,
      explanation:
        "verity 在块层按页校验，失败返回 EIO，表现为读文件或数据库操作报错，而不是直接进入 fastboot。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "system 分区扩容后只重新生成了镜像，没有重算 hashtree，最可能发生什么？",
      options: [
        "启动时签名校验失败",
        "树覆盖不到新增块，读末尾返回 EIO",
        "回滚索引自动递增",
        "vbmeta 自动扩容",
      ],
      answer: 1,
      explanation:
        "哈希树按旧的分区范围生成，新增块不在树里；启动时根仍然有效，但读到新增区域会校验失败。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "发布前确认描述符与镜像一致，最直接的手段是？",
      options: [
        "用 avbtool 的 verify_image 与 info_image 对照",
        "只跑一次 fastboot flash",
        "清空 data 分区",
        "关闭 verity 后启动",
      ],
      answer: 0,
      explanation:
        "verify_image 校验签名，info_image 展开描述符，两者对照能发现摘要、分区名与回滚值的不一致。",
    },
  ],
  "runtime-keystore": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "真正持有密钥材料的是哪一层？",
      options: [
        "应用进程的堆内存",
        "keystore2 的数据库",
        "KeyMint 之后的 TEE 或 StrongBox",
        "Binder 驱动的缓冲区",
      ],
      answer: 2,
      explanation:
        "keystore2 只保存元数据与 keyblob，密钥材料在安全世界；应用与框架都只接触句柄与密文。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "应用卸载后，服务端保存的对应公钥会怎样？",
      options: [
        "仍然存在，公钥本身不是秘密",
        "随 keyblob 一起被删除",
        "被自动迁移到新设备",
        "变成对称密钥",
      ],
      answer: 0,
      explanation:
        "keystore2 会清理该 uid 命名空间下的密钥，但公钥可以留在服务端；它不是秘密，也不受设备绑定影响。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "keyblob 被改动一个字节，最可能的结果是？",
      options: ["密钥自动修复", "应用获得更高权限", "完整性校验失败，密钥不可用", "密钥迁移到新设备"],
      answer: 2,
      explanation:
        "keyblob 带属性与完整性校验，安全世界解开时会核对；篡改只会让密钥不可用，不会修复或提权。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "begin 之后进程被杀、没有 finish，残留的操作句柄会？",
      options: ["永久占用安全世界资源", "自动完成加密", "导致设备重启", "在超时后被回收"],
      answer: 3,
      explanation:
        "操作有生命周期与超时，未 finish 的句柄最终会被回收；这也意味着临界区应尽量短。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "attestation 里的 challenge 主要用来？",
      options: ["压缩证书体积", "加密密钥材料", "标识设备型号", "把证书绑定到本次请求，防重放"],
      answer: 3,
      explanation:
        "challenge 由本次请求生成并由 KeyMint 写入证书，验证方核对它是否一致，从而挡住旧证书重放。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "换机恢复后旧密钥无法解密，最合理的处理是？",
      options: [
        "把 keyblob 复制到新设备重试",
        "关闭密钥的认证要求",
        "重新生成密钥，用旧设备解密后用新密钥重加密",
        "把密钥改成可导出",
      ],
      answer: 2,
      explanation:
        "设备绑定密钥不可迁移，只能通过一次受控的重新加密完成迁移；复制 keyblob、关闭认证或导出密钥都会破坏保护。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "锁屏后后台签名偶发未认证异常，设计上应该？",
      options: [
        "把认证有效期延长到一天",
        "关闭认证要求",
        "改用明文存储密钥",
        "在需要时触发认证并缩短操作窗口",
      ],
      answer: 3,
      explanation:
        "正确做法是把签名安排在认证后的短窗口内，需要时重新认证；延长有效期或关闭认证等于取消保护。",
    },
  ],
  "runtime-gatekeeper": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Gatekeeper 在安全世界保存什么？",
      options: [
        "明文密码与用户名",
        "密码验证值、password handle 与失败计数",
        "CE 数据密钥",
        "应用签名证书",
      ],
      answer: 1,
      explanation:
        "Gatekeeper 保存的是带盐的验证值与失败计数，不保存明文密码；数据密钥由 vold 用合成密码解开。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "失败计数为什么重启后仍然有效？",
      options: [
        "因为它保存在应用沙盒里",
        "因为系统每次开机重新计数",
        "因为它保存在防回滚存储中",
        "因为 Keystore 会同步计数",
      ],
      answer: 2,
      explanation:
        "计数落在防回滚的单调存储里，重启与普通刷写都清不掉；沙盒或内存里的计数可以被绕过。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "改锁屏密码很快，根本原因是？",
      options: [
        "只重新包裹合成密码，数据密钥不变",
        "系统只改了界面上的提示",
        "文件系统被整体重写",
        "Gatekeeper 删除了旧密码",
      ],
      answer: 0,
      explanation:
        "数据密钥由合成密码派生，改密码只更新外层包裹，不触碰文件内容，因此是秒级操作。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "恢复出厂设置后，旧的 CE 数据会？",
      options: [
        "自动解密",
        "无法解密，因为合成密码与数据密钥已重建",
        "被自动备份到云端",
        "转为 DE 数据继续可用",
      ],
      answer: 1,
      explanation:
        "恢复出厂会重建合成密码与数据密钥，旧 CE 数据的密钥不再存在；这是安全模型的设计结果。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "auth token 的防重放依赖什么？",
      options: ["token 的长度", "设备的 IMEI", "challenge、时间戳与 MAC 的联合校验", "应用的包名"],
      answer: 2,
      explanation:
        "challenge 绑定本次操作，时间戳限制窗口，MAC 防止设备外伪造；三者缺一都会留下重放空间。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "OTA 后锁屏验证总是失败但密码确认正确，最先应该查什么？",
      options: [
        "应用缓存",
        "屏幕刷新率",
        "电池电量",
        "Gatekeeper HAL 是否正常启动、密钥状态是否完整",
      ],
      answer: 3,
      explanation:
        "密码正确却验证失败，常见原因是 HAL 未就绪或验证数据损坏；应用缓存与硬件状态都无法解释。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "应用在后台等很久才签名，偶发未认证异常，最合理的修复是？",
      options: [
        "延长认证有效期",
        "在需要时重新认证并把签名放在窗口内",
        "关闭认证要求",
        "把 token 写入日志后复用",
      ],
      answer: 1,
      explanation:
        "异常来自 token 过期；应按需重新认证并缩短等待，而不是延长或关闭认证。",
    },
  ],
  "runtime-seccomp": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "seccomp 过滤器能直接判断下面哪一项？",
      options: [
        "被打开文件的路径字符串",
        "syscall 号与参数寄存器的值",
        "调用进程的 SELinux 域",
        "目标文件的 inode 号",
      ],
      answer: 1,
      explanation:
        "BPF 只能读 seccomp_data 里的架构、syscall 号与参数值，不能解引用指针，也读不到域或 inode。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "多线程进程装载过滤器时没有加 TSYNC，后果是？",
      options: [
        "只有调用线程被过滤，其他线程可绕过",
        "所有线程都被过滤",
        "内核拒绝装载",
        "过滤器自动复制到所有线程",
      ],
      answer: 0,
      explanation:
        "过滤器默认是线程级的，TSYNC 才会同步到进程内所有线程；不加就留下未过滤的线程。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "策略以白名单为主，意味着？",
      options: [
        "所有 syscall 都放行",
        "只对 64 位进程生效",
        "只拦截已知的危险调用",
        "未列出的 syscall 命中默认动作",
      ],
      answer: 3,
      explanation:
        "白名单是默认拒绝，需要的能力逐条列出；黑名单才是只拦已知危险调用。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "同一份代码在 32 位兼容进程必崩、64 位正常，最可能的原因是？",
      options: [
        "内核版本太旧",
        "32 位策略与 64 位不同，缺少对应 syscall",
        "应用没有权限",
        "SELinux 未启用",
      ],
      answer: 1,
      explanation:
        "两种架构使用不同的 syscall 号与策略文件，32 位缺条目就会在第一次调用时被杀；与权限、SELinux 开关无关。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "seccomp 与 SELinux 的分工是？",
      options: [
        "两者完全等价",
        "seccomp 管对象访问，SELinux 管 syscall",
        "seccomp 管 syscall，SELinux 管对象访问",
        "seccomp 替代能力检查",
      ],
      answer: 2,
      explanation:
        "seccomp 决定能不能发起某个 syscall，SELinux 决定该调用能访问哪个对象；两者互补，不替代能力检查。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "进程收到 SIGSYS 被杀，第一步应该做什么？",
      options: [
        "看 dmesg 或 audit 里的 syscall 号与架构",
        "直接回滚应用版本",
        "关闭 SELinux",
        "重装系统",
      ],
      answer: 0,
      explanation:
        "SIGSYS 指向 seccomp 的处置，syscall 号与架构是定位白名单缺口的直接证据；回滚与关 SELinux 都不解决根因。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "native 库在新系统上崩溃、旧系统正常，最可能的原因是？",
      options: [
        "策略随版本收紧，新系统不再放行该调用",
        "CPU 架构发生变化",
        "屏幕密度变化",
        "应用签名过期",
      ],
      answer: 0,
      explanation:
        "seccomp 策略按 targetSdk 与版本演进，新系统可能移除某条放行；这属于兼容性问题，需要能力探测或改代码。",
    },
  ],
  "runtime-vold": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "vold 与 StorageManagerService 的关系是？",
      options: [
        "vold 是框架服务，StorageManagerService 是 HAL",
        "两者互不通信",
        "StorageManagerService 直接操作内核",
        "vold 是 native 守护进程，StorageManagerService 是它的 binder 客户端",
      ],
      answer: 3,
      explanation:
        "vold 负责真正的卷操作，StorageManagerService 把请求翻译成 vold 命令并回传状态，是客户端与执行者的关系。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "卷处于 ejecting 状态时，系统主要在等什么？",
      options: [
        "等待内核识别介质",
        "等待用户输入密码",
        "等待 OTA 下载完成",
        "等待应用释放文件句柄",
      ],
      answer: 3,
      explanation:
        "ejecting 是卸载前的过渡态，给应用时间关闭句柄；硬拆会让持有句柄的进程出错。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "解锁前应用读 CE 目录失败，最准确的原因是？",
      options: ["应用没有存储权限", "文件标签错误", "CE 密钥尚未就位", "MediaProvider 未启动"],
      answer: 2,
      explanation:
        "CE 数据要等解锁后用合成密码解开密钥才可读；这是密钥状态问题，不是权限或标签问题。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "共享存储里一个文件对应用是否可见，最终由什么决定？",
      options: [
        "目录的 777 权限",
        "APK 的 versionCode",
        "CPU 架构",
        "FUSE 层的路径与权限判断",
      ],
      answer: 3,
      explanation:
        "共享存储的访问经 MediaProvider 的 FUSE 层，按调用方身份与媒体权限裁剪；单纯改目录权限不生效。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "同一个路径在 adb 里能读、在应用里读不到，最可能因为？",
      options: [
        "命名空间与调用方权限不同",
        "文件系统被挂成只读",
        "设备没有解锁",
        "应用 targetSdk 太低",
      ],
      answer: 0,
      explanation:
        "adb 的 shell 用户与应用进程处在不同的挂载命名空间与权限上下文；要按应用身份验证。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "卷卡在 mounting 状态且用户已完成解锁，最先应该查什么？",
      options: [
        "应用的内存占用",
        "vold 日志里的挂载与密钥错误",
        "屏幕亮度",
        "蓝牙连接状态",
      ],
      answer: 1,
      explanation:
        "解锁后仍停在 mounting，说明密钥或挂载本身失败；vold 日志会给出具体阶段与错误码。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "OTA 后存储变为只读、df 结果异常，最可能的原因是？",
      options: [
        "checkpoint 合并或 fsck 失败",
        "应用缓存太大",
        "屏幕密度变化",
        "USB 调试未开启",
      ],
      answer: 0,
      explanation:
        "较新版本用 checkpoint 快照暂存 OTA 期间的写入，合并失败或文件系统检查不通过会让存储停在只读状态。",
    },
  ],
};

export const FRAMEWORK_PLUS2_RUNTIME_B_CAPSTONES = {
  "runtime-selinux": {
    title: "场景：OTA 后相机 HAL 重启与一条被放大的 allow",
    scenario:
      "一次只升级 system 侧的 OTA 后，部分机型的相机 HAL 在开机早期反复重启，logcat 里 init 连续打印 restart。dmesg 显示 avc denied，scontext 是 hal_camera_default，tcontext 是 vendor_camera_data_file。排查发现公开面收缩时删掉了一个 vendor 仍在引用的属性，vendor 镜像没有同步更新；同事在调试设备上临时加了一条 allow 后功能恢复，于是准备把这条 allow 合入。",
    questions: [
      {
        q: "要确认这是标签问题还是规则问题，最先应该做什么？",
        options: [
          "查看 HAL 进程的 oom_adj",
          "统计设备的屏幕刷新率",
          "用 ls -Z 看目标节点标签是否与策略预期一致",
          "检查应用的 targetSdk",
        ],
        answer: 2,
        explanation:
          "标签决定 tcontext 是否如预期；标签正确才轮到补 allow，标签错误则应修 file_contexts 或 restorecon。",
      },
      {
        q: "最合理的修复方案是？",
        options: [
          "让 vendor 改用仍在公开面的属性，或在接口层补一个明确类型",
          "把临时 allow 合入并放宽对应的 neverallow",
          "把 hal_camera_default 设为 permissive",
          "删除 avc 日志以减少噪音",
        ],
        answer: 0,
        explanation:
          "根因是 vendor 引用了已收缩的符号，修复要在接口边界上；放宽 neverallow 或 permissive 都会破坏不变量。",
      },
      {
        q: "合入前必须完成的验证是？",
        options: [
          "只在一台调试机上打开相机",
          "只检查策略文件语法",
          "只跑应用层单元测试",
          "整包重编通过 neverallow，并在锁定设备上验证启动与相机",
        ],
        answer: 3,
        explanation:
          "neverallow 与锁定设备的启动验证分别覆盖编译期不变量与真实运行路径；单机点功能无法覆盖这两层。",
      },
    ],
  },
  "runtime-avb": {
    title: "场景：OTA 后部分设备落到 recovery",
    scenario:
      "一次包含 system 与 vendor 的 OTA 后，约百分之三的设备重启后落到 recovery，提示系统损坏，其余设备正常。产物检查发现 vendor 镜像被重新生成过，但 vbmeta 是用旧的 vendor 描述符组装的；同时回滚索引从 12 提到了 14，部分早一批设备还停在 13。现场有人建议关掉 verity 先让用户开机。",
    questions: [
      {
        q: "这批设备落到 recovery 最可能的直接原因是？",
        options: [
          "vbmeta 的 vendor 描述符与镜像不一致",
          "用户误删了应用数据",
          "屏幕密度不匹配",
          "电池电量过低",
        ],
        answer: 0,
        explanation:
          "描述符指向旧摘要，链在分区核对处断开；这与设备批次相关，正好对应 vendor 镜像的重建。",
      },
      {
        q: "关掉 verity 的后果是什么？",
        options: [
          "只影响开机速度",
          "系统会自动修复描述符",
          "只影响 32 位应用",
          "运行时完整性保护失效，锁定设备仍可能因 AVB 失败无法启动",
        ],
        answer: 3,
        explanation:
          "verity 只覆盖块层校验，AVB 的启动校验仍然存在；关闭它既掩盖问题又削弱运行时保护。",
      },
      {
        q: "发布流程应该补上什么？",
        options: [
          "增加一次人工点击确认",
          "同一作业生成镜像、hashtree 与 vbmeta，并校验回滚值与描述符",
          "把所有回滚索引都设为 0",
          "只在解锁设备上验证",
        ],
        answer: 1,
        explanation:
          "产物同源与描述符校验能消除这类漂移；回滚值清零会失去防降级能力，解锁设备也无法覆盖锁定路径。",
      },
    ],
  },
  "runtime-keystore": {
    title: "场景：换机后支付密钥失效与一次证书告警",
    scenario:
      "支付应用在换机恢复后，历史签名全部校验失败，服务端收到大量验签不通过；同时风控发现部分设备的 attestation 证书链无法验证到预期根。排查显示应用把硬件密钥当作普通数据备份恢复，服务端只检查了证书是否存在，没有核对 challenge 与安全级别。旧设备已被回收，用户无法回到旧设备完成迁移。",
    questions: [
      {
        q: "历史签名失败的根本原因是？",
        options: [
          "APK 签名证书换了",
          "服务端时间不同步",
          "网络代理拦截了请求",
          "硬件密钥不可迁移，恢复后的 keyblob 无法解开",
        ],
        answer: 3,
        explanation:
          "keyblob 由设备绑定密钥加密，换机后无法解开；这不是签名证书或网络问题。",
      },
      {
        q: "attestation 验证应该补充什么？",
        options: [
          "校验链、challenge 与安全级别",
          "只检查证书非空",
          "只检查序列号格式",
          "只检查证书有效期",
        ],
        answer: 0,
        explanation:
          "只看证书存在会接受任意自签或旧证书；链、challenge 与安全级别才能证明密钥来源与本次会话。",
      },
      {
        q: "最合理的产品方案是？",
        options: [
          "要求用户找回旧设备",
          "把密钥改成可导出",
          "设计双层密钥：可迁移的数据密钥加硬件密钥包裹，并提供受控迁移",
          "关闭服务端验签以恢复可用性",
        ],
        answer: 2,
        explanation:
          "双层结构把可迁移性与硬件保护分开，迁移走受控流程；可导出密钥或关闭验签都会摧毁安全目标。",
      },
    ],
  },
  "runtime-gatekeeper": {
    title: "场景：改密码后旧备份打不开",
    scenario:
      "用户在设置里把六位 PIN 改成新密码，随后发现应用内加密备份无法解密；同一批设备上还有用户反馈连续输错后等待时间从 30 秒涨到十几分钟。客服建议清除锁屏重试，结果用户数据全部丢失。日志显示改密码后合成密码外层已更新，但旧备份是用更早的密钥加密的。",
    questions: [
      {
        q: "改密码本身是否应该导致旧数据不可读？",
        options: [
          "不应该，改密码只重包裹合成密码，数据密钥不变",
          "应该，改密码会重新加密全部文件",
          "取决于屏幕尺寸",
          "取决于应用的版本号",
        ],
        answer: 0,
        explanation:
          "合成密码的设计目的就是让改密码只更换外层包裹；旧数据不可读说明备份用了另一套密钥。",
      },
      {
        q: "等待时间从 30 秒涨到十几分钟，机制是什么？",
        options: [
          "CPU 被降频",
          "网络延迟增大",
          "Gatekeeper 的失败计数与指数退避",
          "电池管理限制后台",
        ],
        answer: 2,
        explanation:
          "失败计数存在防回滚存储里，超过阈值后按次数退避；这与 CPU、网络、电池都无关。",
      },
      {
        q: "清除锁屏导致数据全部丢失，说明？",
        options: [
          "系统存在缺陷，本应保留数据",
          "备份功能没有开启",
          "应用缺少存储权限",
          "CE 密钥随合成密码重建，数据在设计上不可恢复",
        ],
        answer: 3,
        explanation:
          "清除锁屏会重建合成密码与数据密钥，旧 CE 数据失去密钥；这是安全模型的结果，不是偶然故障。",
      },
    ],
  },
  "runtime-seccomp": {
    title: "场景：升级后 native 库在部分机型崩溃",
    scenario:
      "一个图片处理库升级后，在 Android 12 的部分机型上崩溃，tombstone 显示 SIGSYS；同一版本在 Android 14 上正常，在 32 位兼容进程里必现。崩溃集中在一次新引入的 syscall 调用上。团队先在应用侧捕获信号掩盖了问题，随后发现低端机上的崩溃率是高端机的数倍。",
    questions: [
      {
        q: "SIGSYS 说明发生了什么？",
        options: [
          "内存越界写",
          "Java 层空指针",
          "某个 syscall 命中了非放行的 seccomp 动作",
          "SELinux 拒绝了文件访问",
        ],
        answer: 2,
        explanation:
          "SIGSYS 由 seccomp 的 TRAP 一类处置产生；内存越界与空指针走的是别的信号或异常路径。",
      },
      {
        q: "32 位必现而 64 位正常，最可能的原因是？",
        options: [
          "32 位策略与 64 位不同，缺少该 syscall",
          "CPU 主频不同",
          "屏幕密度不同",
          "应用签名不同",
        ],
        answer: 0,
        explanation:
          "两种架构使用不同的 syscall 号与策略文件，32 位缺条目就会在第一次调用时被杀。",
      },
      {
        q: "正确的修复与验证组合是？",
        options: [
          "捕获信号后忽略，避免崩溃上报",
          "按架构补齐策略并在两种进程上回归，或改代码避开该调用",
          "关闭 SELinux 后重试",
          "只在高端机上验证",
        ],
        answer: 1,
        explanation:
          "要么补策略并覆盖两种架构，要么改代码；掩盖信号与只测高端机都会让问题留到线上。",
      },
    ],
  },
  "runtime-vold": {
    title: "场景：切换用户后相册空白",
    scenario:
      "平板应用支持多用户，用户 A 拍摄的照片在切换到用户 B 后全部不可见，切回 A 又正常。部分用户报告解锁后相册短暂空白几秒再恢复；还有用户在 OTA 后第一次开机卡在存储检查阶段近两分钟。排查发现应用缓存了首次启动时的绝对路径，并假设 /storage/emulated/0 永远属于当前用户。",
    questions: [
      {
        q: "切换用户后照片不可见，根本原因是？",
        options: [
          "照片被系统删除",
          "相册应用崩溃",
          "外置卡损坏",
          "每个用户有独立的存储视图与 userId，绝对路径不通用",
        ],
        answer: 3,
        explanation:
          "多用户下挂载视图与 userId 绑定，主用户的绝对路径在另一个用户里不可达；这与文件是否存在无关。",
      },
      {
        q: "解锁后相册短暂空白，最可能的原因是？",
        options: [
          "屏幕刷新率过低",
          "CE 密钥与媒体扫描尚未完成",
          "电池电量不足",
          "蓝牙连接断开",
        ],
        answer: 1,
        explanation:
          "CE 数据在解锁后才可读，媒体库还要重新扫描；空白是密钥与扫描的时序结果，不是硬件问题。",
      },
      {
        q: "OTA 后第一次开机卡在存储检查，应该怎么处理？",
        options: [
          "确认是 fsck 或 checkpoint 合并，再判断是否异常",
          "立即强制重启",
          "直接清空数据分区",
          "关闭加密以加快启动",
        ],
        answer: 0,
        explanation:
          "首次开机做检查与合并属于预期成本；先确认阶段与耗时，再决定是否干预，清数据或关加密会扩大损失。",
      },
    ],
  },
};
