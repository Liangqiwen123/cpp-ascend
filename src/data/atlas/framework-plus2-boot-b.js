// Native Atlas · Android Framework 深挖（启动与进程 · B 组）
// 六个进阶专题：第一阶段挂载、vendor_boot、APEX、ueventd、logd、bootstat。
// 与 framework-boot-ams.js 的 Zygote/SystemServer 视角互补，聚焦「内核交棒之后、桌面出现之前」。
// 代码片段只用于示意取证命令，全部使用普通字符串书写，不含模板字面量。

export const FRAMEWORK_PLUS2_BOOT_B_TOPICS = [
  {
    id: "boot-first-stage-mount",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 15,
    title: "第一阶段挂载：ramdisk 里的 init 如何交出 /system",
    subtitle: "fstab、dm-verity、动态分区与 /data 的推迟，决定了第二阶段能看到什么。",
    minutes: 50,
    difficulty: 3,
    tags: ["first stage init", "fstab", "dm-verity", "AVB", "动态分区"],
    keyPoints: [
      "第一阶段 init 从 ramdisk 启动，建基础目录、按 fstab 挂系统分区、建立 dm-verity，再把控制权交给 /system/bin/init。",
      "fstab 的 wait、slotselect、avb、logical 分别决定设备可见性、槽位后缀、启动校验与逻辑分区映射，缺一个就会在 kmsg 里留下挂载失败。",
      "AVB 在 bootloader 验签名与分区摘要，dm-verity 在运行中按块验哈希树；两者失败表现不同，取证入口也不同。",
      "动态分区把 system、vendor、product 变成 super 里的 dm-linear 映射，GSI 再通过 avb_keys 追加公钥，分区大小与槽位元数据必须一起回滚。",
      "/data 推迟到第二阶段，因为 FBE 与 metadata 加密依赖 keymaster 与 vold；第一阶段提前挂载只能得到一个不可读目录。",
    ],
    sections: [
      {
        type: "p",
        text: "开机链上最容易被略过的一段，是第一阶段 init。它跑在 ramdisk 里，此时 /data 还没有挂载，属性服务、logd、ueventd 都还没有进入正轨，能用的只有一个刚被内核解压出来的最小根文件系统。它要做的事并不复杂：建立 /dev、/proc、/sys 这些基础目录，按 fstab 把 /system、/vendor、/product、/system_ext 挂到该在的位置，建立 dm-verity 的映射，然后把控制权交给 /system/bin/init。复杂的是顺序与失败语义：哪一项必须等 uevent，哪一项必须等逻辑分区映射，哪一项失败应当重启而不是继续，全部写在 fstab 的 flag 与 fs_mgr 的策略里。理解这一层，才能解释为什么有些设备在开机动画之前就停了，也才能看懂 init 的 kmsg 里那些没有 logcat 前缀的错误。init 还会在这一阶段完成 SELinux 策略加载、kmsg 日志初始化与属性区的最早准备，所以第一阶段的错误既有文件系统错误，也有策略与权限错误；两类错误的排查入口相同，都是 kmsg，但修复方式完全不同。",
      },
      {
        type: "h",
        text: "ramdisk 里的 init 只做三件事",
      },
      {
        type: "p",
        text: "以 system 为例，fstab 里的一行通常写成 erofs、只读、wait、slotselect、avb 这样的组合。wait 不是等一会儿，而是等对应的 uevent 到达，超时就让这条挂载失败；slotselect 让同一份 fstab 同时适配 A/B 两个槽位，挂载时自动补上 _a 或 _b；avb 要求 fs_mgr 在挂载前读取 vbmeta，核对分区摘要与公钥；logical 则表示目标不在物理分区上，而是 super 里的一段 dm-linear，必须先建映射再挂载。把这些 flag 当注释看，就会在换分区表或改 super 布局时踩坑：分区名对了、大小也对，缺一个 logical 标记，挂载仍然失败，而且错误往往只出现在 kmsg 里。fstab 还可能来自 ramdisk、vendor 或 odm，同名文件谁生效取决于 first stage 的搜索顺序，改错位置是另一类常见事故。搜索顺序通常是 ramdisk 优先、vendor 其次，odm 只覆盖差异；同名 fstab 放在错误目录时，看起来改生效了，实际读到的仍是旧文件。另一个细节是 fstab 的 wait 与 check 组合：check 会在挂载前跑 fsck，erofs 这类只读文件系统通常不需要，ext4 的 /data 才需要，混用会拖慢启动。",
      },
      {
        type: "code",
        title: "fstab 的四个关键 flag 与第一阶段的取证入口",
        language: "bash",
        code: "# fstab 行格式：src mnt type mnt_flags fs_mgr_flags\n# system 位于 super 内时，logical 与 slotselect 缺一不可\nsystem /system erofs ro wait,slotselect,avb=vbmeta_system,avb_keys=/avb/q-gsi.avbpubkey\n\n# 第一阶段结束后，确认挂载结果与 dm 映射\nadb shell cat /proc/mounts\nadb shell dmctl table system\nadb shell lpdump\n\n# 卡在挂载时，kmsg 比 logcat 更早\nadb shell dmesg | grep -iE 'fs_mgr|verity|mount'",
      },
      {
        type: "h",
        text: "AVB 与 dm-verity 不是同一道检查",
      },
      {
        type: "p",
        text: "AVB 是启动时的完整性证明：bootloader 读取 vbmeta，用内置公钥验证签名，再核对 boot、vendor_boot、dtbo、system 等分区的摘要。它回答的是「这个分区是不是厂商签过的那一份」，失败通常直接停在 bootloader 或重启。dm-verity 是运行时的块级校验：它把哈希树挂在 dm 设备上，每次读 4K 块都验证一次，回答的是「这个块有没有在运行中被改过」。两者可以同时开启，也可以只开其中一个；veritymode 为 enforcing 时读坏块会返回 IO 错误，配置了 restart_on_corruption 的设备会直接重启。把两者混为一谈，就会出现「签名没问题为什么还重启」的困惑。还有一个细节：哈希树本身也在分区末尾，fstab 的 hashtree 参数与 AVB 的 hashtree descriptor 必须一致，改分区大小却忘了更新 vbmeta，常见表现是读某个文件报 EIO，而不是 bootloader 拒绝启动。verity 的失败还分「读元数据失败」与「读数据块失败」：前者常在 mount 阶段就报错，后者要等具体文件被访问才暴露。配置 restart_on_corruption 时，后者会表现为开机后某个功能触发重启，日志里只有一条 EIO，容易被误判成应用崩溃。",
      },
      {
        type: "table",
        headers: ["检查", "验证对象", "发生时机", "失败表现"],
        rows: [
          ["AVB", "vbmeta 签名与分区摘要", "bootloader 启动内核前", "拒绝启动或回到 bootloader"],
          ["dm-verity", "每个 4K 块的哈希树", "运行中每次读块", "EIO，配置后直接重启"],
          ["fstab flag", "挂载参数与设备可见性", "第一阶段挂载时", "挂载失败，停在 init"],
          ["SELinux 标签", "节点与文件的访问控制", "创建或 restorecon 时", "avc denied，路径在但打不开"],
        ],
      },
      {
        type: "h",
        text: "动态分区与 GSI：分区表不再是唯一真相",
      },
      {
        type: "p",
        text: "Android 10 之后，system、vendor、product 往往不再是独立的物理分区，而是 super 分区里的逻辑分区。fs_mgr 先读 super 的元数据，按槽位与分区名建 dm-linear 映射，再把这些映射当成普通块设备挂载。lpdump 能看到每个逻辑分区的起止与组；改分区大小要用 fastbootd 的 resize 逻辑分区，而不是 fdisk。GSI 则是在这套机制上再加一层：system 镜像来自通用系统，vbmeta 里通过 avb_keys 追加 GSI 的公钥，让设备既能启动厂商系统也能启动 GSI。调试 GSI 启动失败时，先确认 vbmeta 的 chain 是否包含对应 key，再确认 system 的逻辑分区是否被正确映射。动态分区的另一个后果是「分区表」不再是唯一真相：同一份 super 元数据在两个槽位之间可以不同，回滚时要用 lpdump 对比两个槽位的分组与 extents，比反复刷 system 更快定位。如果只回滚 system 镜像而没回滚 metadata，fs_mgr 可能按新布局去读旧镜像，错误往往出现在 dm-linear 建立阶段。",
      },
      {
        type: "h",
        text: "/data 为什么必须晚一点",
      },
      {
        type: "p",
        text: "第一阶段不挂 /data，不是遗漏而是设计。现代设备默认文件级加密，/data 的 CE 存储要等用户凭据与 keymaster 就绪才能解密；metadata 加密还多一层 dm-default-key，密钥同样来自 keymaster。提前挂载只能拿到一个不可读的目录，甚至因为密钥未就绪而让 vold 进入错误状态。所以 /data 的挂载被推迟到第二阶段：vold 启动、keymaster 可用、init 触发 post-fs-data 之后才进行。设备没有锁屏密码时，CE 与 DE 都会自动解锁；有密码时，CE 要等第一次解锁。这解释了为什么某些应用在开机后、解锁前读不到自己的数据，也解释了 direct boot 为什么必须单独声明。理解这条边界，才能在开机阶段做正确的降级，而不是把「读不到数据」当成存储坏了。direct boot 应用只能访问 DE，把登录态、数据库放在 CE 里就必然在解锁前失败；vold 会在解锁后触发 CE 的挂载与迁移，所以「开机完成」与「用户数据可用」是两个时间点。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "第一阶段的日志只在 kmsg 里",
        text: "此时 logd 尚未启动，init 的挂载错误只会写进内核日志与串口。设备卡在开机动画之前时，先 adb shell dmesg 或读 pstore，不要等 logcat；如果 adb 也起不来，串口与 last_kmsg 是仅剩的入口。没有现场时不要急着改 fstab 或关闭 verity，那会把可复现的失败变成不可解释的偶发问题。",
      },
    ],
    interview: [
      {
        q: "第一阶段 init 为什么不能把 /data 一起挂上？",
        level: "高频",
        a: "因为 /data 的可用性依赖密钥，而不是依赖块设备。现代设备默认 FBE，CE 存储要等用户凭据与 keymaster 才能解密；metadata 加密还要先建立 dm-default-key。第一阶段没有 vold、没有 keystore 的完整服务，提前挂载只能拿到不可读的目录，甚至让 vold 在后续启动时进入错误状态。因此 /data 被留到第二阶段，等 vold、keymaster 就绪、init 触发 post-fs-data 之后再挂。direct boot 应用之所以要单独声明，就是因为它们在 CE 可用之前就得运行。",
      },
      {
        q: "AVB 校验通过，为什么运行中还会因为 dm-verity 重启？",
        level: "高频",
        a: "AVB 验的是「启动那一刻分区摘要是否等于 vbmeta 里签过的那份」，它保证镜像来源可信；dm-verity 验的是「运行中每次读到的 4K 块是否与哈希树一致」，它保证块没有被改坏。两者保护的对象与时机不同。system 镜像重新打包、分区扩容、或存储介质出现坏块，都可能让 AVB 通过而 verity 读块失败。veritymode 为 enforcing 且配置 restart_on_corruption 时，读坏块会直接触发重启，日志里是 dm-verity 的校验错误，不是 bootloader 的签名错误。",
      },
      {
        q: "fstab 里的 logical 标记具体改变了什么？",
        level: "进阶",
        a: "它告诉 fs_mgr：这个分区的块设备不是 /dev/block/by-name 下的物理分区，而是 super 里的一段逻辑分区。fs_mgr 会先读 super 元数据，按槽位与分区名找到 extents，建立 dm-linear 映射，再用映射出来的 /dev/dm-N 去挂载。没有这个标记，fs_mgr 会把分区名当物理设备找，找不到就失败；即使名字碰巧存在，也可能挂到错误的分区上。动态分区设备上，logical 与 slotselect 通常一起出现，因为两个槽位的 super 元数据各有一份。",
      },
      {
        q: "设备启动时 system 挂载报 EIO，但 bootloader 没有拒绝启动，排查顺序是什么？",
        level: "进阶",
        a: "先看 dmesg 里 dm-verity 的报错位置，确认是读哈希树失败还是读数据块失败；再用 dmctl table system 看映射参数里的 hashtree 起点、块大小与 root digest，和 vbmeta 里的 hashtree descriptor 对照。接着确认 system 镜像是否在打包后被改过、分区大小是否变化、vbmeta 是否随之重签。若 verity 参数一致但仍然 EIO，要怀疑存储介质或分区表本身。顺序上先证伪 verity 参数，再怀疑硬件；反过来先刷机，往往只是把现场破坏掉。",
      },
      {
        q: "GSI 启动失败时，为什么先查 vbmeta 的 chain 而不是 system 镜像？",
        level: "系统",
        a: "GSI 的 system 镜像由通用系统签名，设备厂商的 vbmeta 里必须通过 avb_keys 或 chain partition 追加对应公钥，bootloader 才愿意把它当作可信的 system。chain 不包含这把 key 时，镜像本身再完整也会被拒绝，表现可能只是启动回退，而不是明确的签名错误。先看 vbmeta 的 chain 与 rollback index，能快速区分「镜像不被信任」与「镜像内容有问题」；确认 chain 正确后，再查逻辑分区映射与 system 内容，排查范围会小很多。",
      },
      {
        q: "如果要给一台设备加一个只在开机第一阶段使用的分区，需要改哪些地方？",
        level: "系统",
        a: "至少四层要一起改：分区表与 super 布局里给它留位置，fstab 里加一条带正确 flag 的记录，SELinux 里给它文件类型与访问规则，AVB 里把它纳入 vbmeta 的签名或 chain。只加 fstab 不建分区，会在第一阶段挂载失败；建了分区不加 AVB，可能被 bootloader 拒绝或落在校验之外；加了 AVB 不补 SELinux，第二阶段仍打不开。改完要用 lpdump、dmctl、dmesg 三处验证，并确认 A/B 两个槽位的元数据一致。",
      },
    ],
    quiz: [
      {
        q: "第一阶段 init 完成后，控制权交给谁？",
        options: [
          "由 init 直接启动 SystemServer",
          "/system/bin/init 进入第二阶段，解析 init.rc",
          "由 bootloader 跳转到 Zygote",
          "由 vold 接管并挂载 /data",
        ],
        answer: 1,
        explanation: "第一阶段只做最小挂载与校验，随后执行 /system/bin/init 进入第二阶段，属性服务、init.rc 与服务启动都在那里发生。",
      },
      {
        q: "fstab 中 system 条目缺少 logical 标记，最可能的结果是？",
        options: [
          "仍然挂载成功，只是变成只读",
          "fs_mgr 找不到对应的物理分区，挂载失败",
          "自动创建 dm-linear 映射",
          "只会影响 OTA，不影响开机",
        ],
        answer: 1,
        explanation: "logical 是告诉 fs_mgr 目标在 super 内、需要先建 dm-linear 映射；缺少它就会按物理分区查找，通常直接失败。",
      },
      {
        q: "运行中读 system 文件返回 EIO，且 bootloader 校验通过，优先怀疑？",
        options: [
          "vbmeta 签名被篡改",
          "dm-verity 哈希树与镜像不一致或存储块损坏",
          "SELinux 拒绝访问",
          "fstab 缺少 wait",
        ],
        answer: 1,
        explanation: "AVB 已通过说明启动时摘要可信；运行中 EIO 更可能是 verity 读块校验失败，应查 dmesg 与 dmctl 的哈希树参数。",
      },
    ],
  },
  {
    id: "boot-vendor-boot",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 16,
    title: "vendor_boot 与 GKI：厂商代码到底放在哪个分区",
    subtitle: "boot 头、vendor ramdisk、DTBO 与 bootconfig 共同决定内核起来时能看到什么。",
    minutes: 48,
    difficulty: 3,
    tags: ["vendor_boot", "GKI", "bootconfig", "DTBO", "vendor_dlkm"],
    keyPoints: [
      "GKI 把通用内核与通用 ramdisk 放进 boot，把厂商 ramdisk、DTB 与厂商 bootconfig 放进 vendor_boot，二者在内存里拼接成内核看到的 initramfs。",
      "boot v3 去掉加载地址与 dtb 字段，boot v4 增加签名段；vendor_boot v4 增加 ramdisk table 与 bootconfig，头版本不匹配会在解析阶段失败。",
      "vendor ramdisk 里的模块要在第一阶段加载，vendor_dlkm 要等 super 挂载后才可用，放错位置会让驱动 probe 一直 defer。",
      "bootconfig 承载 androidboot.*，键缺失时 init 与 HAL 往往静默使用默认值，表现为功能不对但没有任何异常。",
      "DTBO 由 bootloader 在启动内核前叠加到基 DTB，索引或 overlay 不匹配时节点直接缺失，驱动不会报编译错误。",
    ],
    sections: [
      {
        type: "p",
        text: "Android 11 引入 GKI 之后，内核与厂商代码被拆到不同分区：boot 里放通用内核与通用 ramdisk，vendor_boot 里放厂商 ramdisk、DTB 与厂商 bootconfig，另有一部分可加载模块放在 vendor_dlkm。这样做的目的是让通用内核可以独立升级，同时把必须与硬件匹配的模块留在厂商手里。拆分带来的直接后果是启动链多了一次「拼接」：bootloader 把 vendor ramdisk 与通用 ramdisk 按顺序放进内存，内核看到的是一个 initramfs；如果顺序、对齐或头版本有一处不对，内核可能在解压阶段就失败，根本走不到 init。理解 vendor_boot，关键不是记住字段，而是理解「谁在什么时候需要哪个文件」：第一阶段 init 需要存储与显示的最小驱动，HAL 需要厂商模块，而 system 里的库要等 /system 挂上才可用。GKI 的边界由 KMI 定义：内核导出符号的稳定集合决定了厂商模块能调用什么。模块若用了不在 KMI 里的符号，编译能过，加载时会报 unknown symbol；这类错误与 vendor_boot 的打包无关，却经常被混为一谈。KMI 之外，GKI 还约束了模块的签名与加载方式：未签名的模块在 user 构建上会被拒绝，调试时要先确认构建类型。",
      },
      {
        type: "h",
        text: "为什么把 boot 拆成两个分区",
      },
      {
        type: "p",
        text: "boot 与 vendor_boot 的头版本决定了镜像布局。boot v3 去掉了 kernel_addr、ramdisk_addr 这些加载地址，也去掉了 dtb 字段，页面大小固定 4096，加载由 bootloader 按 ELF 或固定偏移完成；boot v4 在其后增加 signature 段，用来存放启动签名。vendor_boot v3 保留 kernel_addr、ramdisk_addr、tags_addr 与 dtb_addr，因为厂商可能需要把 DTB 放到指定物理地址；vendor_boot v4 增加 vendor ramdisk table 与 bootconfig，允许一个镜像里放多段 ramdisk，每段带类型与 board_id，由 bootloader 按硬件选择。把 v4 的镜像烧到只认 v3 的 bootloader 上，最常见的错误是 magic 对、版本不认，或者 ramdisk 偏移算错，表现为内核起来但找不到 init。打包时不要手写头，用 mkbootimg 与 unpack_bootimg 对齐字段，再用 avbtool 重新签 vbmeta。v3 还固定了 header 大小与页大小，v4 的 boot 镜像固定 4096 页，vendor_boot 仍按头部声明的 page_size 对齐；两者混用时，ramdisk 的起始偏移会算错，表现可能是解压出一段乱码，或者内核只看到通用 ramdisk。mkbootimg 的 --header_version 与 --pagesize 必须和 bootloader 的能力一致，不能只看编译是否通过。头里还有 os_version 与 security patch level，bootloader 可能据此拒绝过旧的镜像；版本字段不对时，失败甚至早于 ramdisk 解析。",
      },
      {
        type: "code",
        title: "拆开 vendor_boot，核对头版本与真实生效的配置",
        language: "bash",
        code: "# 拆包后先看 header_version、ramdisk 段与 bootconfig\nunpack_bootimg --boot_img vendor_boot.img --out vendor_boot_out\nls vendor_boot_out\ncat vendor_boot_out/bootconfig\n\n# 设备上确认内核真正看到的配置与模块\nadb shell cat /proc/bootconfig\nadb shell lsmod\nadb shell cat /proc/device-tree/model\n\n# 只改 vendor_boot 也要同步重签 vbmeta 链\nfastboot flash vendor_boot vendor_boot.img\nfastboot flash vbmeta vbmeta.img",
      },
      {
        type: "h",
        text: "vendor ramdisk：几段、谁选择、何时加载",
      },
      {
        type: "p",
        text: "vendor ramdisk 里放的是第一阶段就要用的东西：存储控制器的内核模块、显示与触摸的最小驱动、以及某些平台的 early mount 脚本。它们必须在 /system 挂载之前完成 probe，否则 first stage 连分区都看不到。vendor_boot v4 的 ramdisk table 把 platform、recovery、dlkm 三类分开，bootloader 在正常启动时通常只加载 platform，在 recovery 时再加 recovery 段，dlkm 段则可能被跳过、留给 vendor_dlkm。这个选择逻辑由 bootloader 实现，不同平台并不完全一致，所以「镜像里有模块」不等于「模块会被加载」。验证时用 dmesg 看模块初始化顺序，用 lsmod 看实际加载的模块，再对照 ramdisk 表里的类型，才能判断是打包漏了还是选择逻辑没走到。ramdisk 表项里的 board_id 是一组由厂商定义的整数，bootloader 用它匹配当前板型；同一个 vendor_boot 可以带多套 platform fragment，分别面向不同内存或屏幕配置。匹配失败时 bootloader 不会报「找不到」，而是回退到不带 fragment 的启动，于是 init 能看到通用 ramdisk，却看不到厂商的 early mount 脚本。如果一个模块同时出现在 vendor_boot 与 vendor_dlkm，加载顺序还可能导致重复 init，日志里会出现 already loaded。",
      },
      {
        type: "table",
        headers: ["镜像或分区", "主要内容", "谁使用", "常见失败"],
        rows: [
          ["boot", "GKI 内核、通用 ramdisk、签名段", "所有设备", "内核与模块 vermagic 不匹配"],
          ["vendor_boot", "厂商 ramdisk、DTB、bootconfig", "bootloader 与第一阶段 init", "头版本或 ramdisk 表不匹配"],
          ["vendor_dlkm", "后置加载的厂商模块", "HAL 与第二阶段服务", "挂载晚于 probe，设备一直 defer"],
          ["dtbo", "设备树 overlay", "bootloader 启动内核前", "节点缺失，驱动静默不 probe"],
        ],
      },
      {
        type: "h",
        text: "bootconfig：androidboot.* 的新家",
      },
      {
        type: "p",
        text: "bootconfig 是 v4 引入的另一块内容。传统上 androidboot.* 通过内核 cmdline 传递，长度受 cmdline 缓冲区限制，键多了会被截断；bootconfig 把键值放到通用 ramdisk 之后、带一个 trailer，内核解析后暴露在 /proc/bootconfig。它同样承载 androidboot.*，但容量与结构更宽松，厂商还可以追加自己的 vendor_bootconfig。键缺失时，init 与 HAL 通常不会报错，而是使用默认值：比如 androidboot.selinux 缺失会退回默认策略，androidboot.hardware 缺失会让 init 找不到正确的 fstab 与 ueventd.rc。这类问题表现为「功能不对但没有任何异常」，排查时要先看 /proc/bootconfig 里到底有什么，而不是只 grep cmdline。bootconfig 的键值不经过 cmdline 的 1024 字节限制，但也不是无限：它跟通用 ramdisk 一起放在内存里，太大同样会挤占启动空间。厂商自定义键通常以 androidboot.vendor. 开头，init 只把部分键导出为属性，没被导出的键只能从 /proc/bootconfig 读，不能指望 getprop 看到。bootconfig 还支持 overlay 与追加，bootloader 可以在不重打包的情况下改少量键，排查时要区分「镜像里的值」与「运行时追加的值」。",
      },
      {
        type: "h",
        text: "DTBO 与 vendor_dlkm：错位的代价",
      },
      {
        type: "p",
        text: "DTBO 是另一条容易混淆的链。基 DTB 描述板级硬件，DTBO 在其上叠加节点，bootloader 在启动内核前按 androidboot.dtbo_idx 选择要应用的 overlay。overlay 不匹配不会编译报错，只会在运行时表现为某个节点缺失或属性值不对，驱动 probe 失败后设备功能静默消失。调试时先看 /proc/device-tree 里目标节点是否存在，再看 bootloader 日志里实际应用的 dtbo 索引，最后才怀疑驱动。vendor_dlkm 则是模块的「后置仓库」：它挂在 /vendor_dlkm，等 super 与逻辑分区就绪后才能加载，因此放在这里的模块不能参与 first stage。放错位置的典型症状是开机早期某个设备一直返回 -EPROBE_DEFER，等系统起来后模块才加载，功能恢复但已经错过了初始化窗口。这类模块的加载还受 modules.load 与 modprobe 配置约束，依赖顺序写错时，即使位置对了也会失败。需要更早加载的模块只能放 vendor_boot 的 dlkm fragment，或直接编进内核。DTBO 则完全在 bootloader 阶段生效，内核起来后不会再应用，改 dtbo 必须重新打包并重启，不能在运行时补。DTBO 的 overlay 是按节点路径合并的，删节点要显式 status = disabled，光删属性不会让节点消失。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "改 vendor_boot 不会绕过 AVB",
        text: "vendor_boot 同样在 vbmeta 的签名或 chain 覆盖范围内。重新打包后不重签 vbmeta，设备会直接拒绝启动；只改 dtbo 或 boot 也一样。每次改完都要用 avbtool 核对 descriptor 与 chain，再验证两个槽位。",
      },
    ],
    interview: [
      {
        q: "GKI 之后，boot 与 vendor_boot 各自解决什么问题？",
        level: "高频",
        a: "boot 承载通用内核与通用 ramdisk，让同一份内核可以跨设备复用、独立升级，减少厂商长期维护内核分支的成本；vendor_boot 承载必须与硬件匹配的厂商 ramdisk、DTB 与 bootconfig，让厂商在不改通用内核的前提下提供板级支持。两者在启动时被 bootloader 拼成一个 initramfs，内核只看得到拼接后的结果。这样拆的代价是版本与对齐要求更严格，收益是内核与厂商代码可以按不同节奏更新。",
      },
      {
        q: "boot header v3 与 v4 的关键区别是什么？",
        level: "高频",
        a: "v3 去掉了 v0 到 v2 里的加载地址与 dtb 字段，页面大小固定 4096，bootloader 不再需要按物理地址摆放内核与 ramdisk；v4 在 v3 基础上增加 signature 段，用来存放启动签名，并配合 bootconfig。vendor_boot 的 v3 保留地址字段与 DTB，v4 再增加 ramdisk table 与 bootconfig。头版本不是纯格式问题，bootloader、mkbootimg、avbtool 三者的版本要一起对齐，否则会出现 magic 正确但解析失败的情况。",
      },
      {
        q: "vendor_boot 里明明有模块，为什么开机时没有加载？",
        level: "进阶",
        a: "先看 ramdisk table 里的类型。normal boot 通常只加载 platform 段，recovery 才加 recovery 段，dlkm 段可能被跳过、留给 vendor_dlkm 或 system_dlkm。其次看 bootloader 是否按 board_id 选中了这段 ramdisk，不同平台的匹配逻辑不同。最后看模块本身：vermagic 与内核不匹配、依赖模块没先加载、SELinux 不允许 insmod，都会让加载失败。用 lsmod 看结果、dmesg 看 insmod 报错、unpack_bootimg 看表项，三处一对就能定位。",
      },
      {
        q: "androidboot.hardware 丢失会怎样？为什么很难发现？",
        level: "进阶",
        a: "init 用 androidboot.hardware 拼出 fstab.<hardware> 与 ueventd.<hardware>.rc 的文件名，也用它决定部分 early mount 行为。键丢失时 init 不会崩溃，而是回退到默认值或找不到匹配文件，表现可能是某个分区没挂上、某个设备节点权限不对，甚至只是某块硬件功能缺失。因为每一步都有默认路径，日志里通常没有醒目的错误，所以很难发现。排查时先 cat /proc/bootconfig 与 /proc/cmdline，确认键到底在不在，再对照 init 的搜索路径。",
      },
      {
        q: "DTBO 应用错误时，为什么驱动往往没有明显报错？",
        level: "系统",
        a: "因为 overlay 不匹配通常不会让内核拒绝启动，只是让目标节点或属性不存在。驱动按 compatible 匹配设备树，匹配不到就直接不 probe，或者 probe 后拿到默认值，日志级别往往只是 debug。设备功能因此静默消失，用户看到的是「某个器件不能用」，而不是崩溃。排查要先把 /proc/device-tree 里相关节点打印出来，再对照 bootloader 实际应用的 dtbo 索引与 overlay 内容，确认是节点没叠加还是属性值不对，最后才看驱动代码。",
      },
      {
        q: "如果要把一个第一阶段必须加载的模块放进 vendor_boot，打包与验证各要注意什么？",
        level: "系统",
        a: "打包时确认头版本支持 ramdisk table，把模块放进 platform 类型的 fragment，补上正确的 modules.load 与依赖顺序，并用 mkbootimg 生成 vendor_boot 后重签 vbmeta。验证时先 unpack_bootimg 确认表项与类型，再在设备上看 dmesg 的模块加载顺序、lsmod 的结果、以及 first stage 是否能找到目标分区。还要验证 recovery 与正常启动两条路径，避免 platform fragment 被错误地只放进其中一条。",
      },
    ],
    quiz: [
      {
        q: "GKI 设备上，通用 ramdisk 通常位于哪个分区？",
        options: ["vendor_boot", "boot", "vendor_dlkm", "dtbo"],
        answer: 1,
        explanation: "boot 承载 GKI 内核与通用 ramdisk，vendor_boot 承载厂商 ramdisk、DTB 与厂商 bootconfig。",
      },
      {
        q: "把 boot v4 镜像烧到只支持 v3 的 bootloader，最可能的结果是？",
        options: [
          "自动降级为 v3 启动",
          "头版本不被识别，或段偏移解析错误，内核找不到 init",
          "只丢失签名，仍能正常启动",
          "bootloader 会自动重签镜像",
        ],
        answer: 1,
        explanation: "头版本决定字段与段布局，bootloader 不认 v4 时无法正确解析 kernel、ramdisk 与签名段，通常停在启动早期。",
      },
      {
        q: "vendor_boot 的 ramdisk table 中，platform 类型 fragment 的用途是？",
        options: [
          "只在 recovery 启动时加载",
          "包含平台相关的基础内容，正常启动也应加载",
          "存放用户数据",
          "存放 OTA 差分数据",
        ],
        answer: 1,
        explanation: "platform fragment 承载平台启动所需的基础模块与脚本；recovery 类型只在 recovery 路径加载，dlkm 类型则可能留给后置分区。",
      },
    ],
  },
  {
    id: "boot-apex-update",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 17,
    title: "APEX 与 apexd：系统组件在开机时完成挂载与激活",
    subtitle: "把 libc 放进可更新的容器之后，开机顺序多了一层 loop 设备与链接器命名空间。",
    minutes: 46,
    difficulty: 3,
    tags: ["APEX", "apexd", "dm-verity", "Mainline", "回滚"],
    keyPoints: [
      "APEX 是带 ext4 镜像的容器，apexd 通过 loop 设备与 dm-verity 把它挂到 /apex/<name>，再把库暴露给链接器命名空间。",
      "bootstrap APEX 在 early-init 由 apexd-bootstrap 激活，因为紧随其后的 ueventd、servicemanager 与第二阶段 init 依赖其中的 libc、libdl。",
      "更新包放在 /data/apex/active，回滚副本在 /data/apex/backup；/data 不可用时只能使用 /system/apex 的预装版本。",
      "APEX 的版本要与 VINTF、linker 配置、framework 期望的 ABI 对齐，独立更新后最常见的故障是 dlopen 找不到符号。",
      "激活失败不能让系统停在半挂载状态，apexd 维护状态与回滚路径，取证入口是 apex-info-list、apexd 日志与 /proc/mounts。",
    ],
    sections: [
      {
        type: "p",
        text: "APEX 是 Android Pony EXpress 的缩写，本质是一个带 ext4 镜像的容器，用来承载可以独立更新的系统组件：libc、libdl、ART 运行时、媒体编解码器、部分 framework 库。它和普通 APK 的差别不在打包格式，而在生效方式：APEX 不是被 PackageManager 解析成应用，而是由 apexd 在开机时通过 loop 设备与 dm-verity 挂载到 /apex/<name>，再把其中的库暴露给链接器命名空间。这样系统可以在不重新刷整机的情况下更新底层库，同时仍然用 verity 保证镜像没有被篡改。代价是启动链多了一段：在 /system 挂载之后、大多数服务启动之前，apexd 必须完成激活，否则依赖这些库的进程连动态链接都过不了。APEX 的更新粒度也不同于 APK：一个 APEX 往往同时服务多个进程，更新它等于替换一批进程共同依赖的底层库，所以激活时必须考虑正在运行的进程是否会拿到不一致的库版本。它也不是简单的压缩包：镜像内部有固定的目录布局，bin、lib、lib64、etc 各就各位，apexd 按布局生成链接，布局错了不会在打包时报错。APEX 还支持在同一个包里放多个架构的库，apexd 按设备的 ABI 选择对应目录，选错不会报错，只会在加载时找不到。",
      },
      {
        type: "h",
        text: "APEX 是一个被挂载的镜像",
      },
      {
        type: "p",
        text: "APEX 的镜像里有一份 manifest，声明包名、版本、提供哪些库与可执行文件；apexd 读取 manifest 后决定挂载点与链接器配置。挂载不是简单 mount：它要为镜像建 loop 设备，按 manifest 里的 hashtree 建立 dm-verity 映射，再把只读的 dm 设备挂到 /apex/<name>，最后通过 linker 的 namespace 配置把库路径加进去。应用进程看到的 /apex 是只读的，不能在里面写文件；需要可写数据的组件要用 /data/misc/apexdata/<name>。这也解释了为什么「把 so 推进 /apex 再重启」通常没用：verity 会拒绝修改，激活流程也会按 manifest 重新挂载，手工改动只在当次 mount namespace 里有效。manifest 里还会声明 requireNativeLibs 与 provideNativeLibs，apexd 据此生成 linker namespace 的 allowlist；如果某个库没有声明，即使文件在镜像里，其他进程也不一定能链接到。挂载点的名字带版本后缀，/apex/<name> 是一个稳定的 bind mount，实际镜像在 /apex/<name>@<version>，这样升级时可以并行准备新版本。manifest 里的 version 与 payload 的 build id 要一致，apexd 会交叉校验；不一致时镜像看起来合法，激活却会被拒绝。",
      },
      {
        type: "code",
        title: "确认 APEX 的激活状态与挂载来源",
        language: "bash",
        code: "# 当前激活的包、版本与路径\nadb shell apex-info-list\nadb shell ls -l /apex\nadb shell cat /proc/mounts | grep apex\n\n# 激活失败时，apexd 的日志比 SystemServer 更直接\nadb logcat -b all -s apexd\nadb shell dmesg | grep -i apex\nadb shell df -h /data",
      },
      {
        type: "h",
        text: "两段激活：bootstrap 与常规 apexd",
      },
      {
        type: "p",
        text: "激活分两段。第一段是 apexd-bootstrap，由 init 在 early-init 里执行，专门挂载提供 libc、libdl 这类基础库的 bootstrap APEX；因为紧接着要启动的 ueventd、servicemanager 以及第二阶段 init 本身就依赖它们，不能等 /data。第二段是常规 apexd：等 /data 挂载、logd 起来、persist 属性加载完成后，init 重启 apexd，让它扫描 /system/apex 与 /data/apex/active，激活其余 APEX，并把 apexd.status 置为 activated。init.rc 里用 wait_for_prop 等这个状态，很多服务也把它作为启动前提。两段的边界不是版本差异，而是依赖顺序：越早需要的库，越要在没有 /data 的情况下可用。两段之间还有一个容易被忽略的细节：apexd 在第一次启动时可能已经在 bootstrap 命名空间里留下挂载，常规阶段要进入 default mount namespace 再重新扫描，否则会看到两套不一致的 /apex 视图。init 用 enter_default_mount_ns 做这个切换，apexd.status 只有在 default 命名空间里完成激活后才可信。如果 bootstrap 阶段的挂载残留到 default 命名空间，后续进程可能链接到旧库，表现为版本号对但行为不对。bootstrap 阶段的 APEX 集合是编译期固定的，运行时不能追加，否则会破坏「最小可用」的前提。",
      },
      {
        type: "table",
        headers: ["阶段", "触发点", "挂载范围", "依赖"],
        rows: [
          ["apexd-bootstrap", "early-init", "提供 libc、libdl 的 bootstrap APEX", "通用 ramdisk 与 /system"],
          ["apexd", "post-fs-data 后重启", "其余预装与 /data 中的 APEX", "/data、logd、persist 属性"],
          ["snapshotde", "apexd.status 就绪后", "APEX 数据的快照与恢复", "DE 存储与回滚目录"],
          ["回滚", "激活失败或显式回滚", "backup 或 /system 预装版本", "vbmeta 与 manifest 约束"],
        ],
      },
      {
        type: "h",
        text: "更新、回滚与失败的边界",
      },
      {
        type: "p",
        text: "更新包由 update_engine 或安装器写到 /data/apex/active，旧版本备份在 /data/apex/backup；下次开机时 apexd 优先激活 active 里的版本，失败则回退到 backup 或 /system/apex 的预装版本。回滚不是「删掉新文件」这么简单：apexd 要维护激活状态、链接器配置与依赖服务的重启，必要时还要清理 decompressed 缓存与 ota_reserved 空间。压缩 APEX 还会在开机时解压到 /data/apex/decompressed，占用额外空间与时间。排查更新失败时，先看 /data 是否够用、loop 设备是否耗尽，再看 logd 里 apexd 的校验错误；如果只在某次 OTA 后出现，优先怀疑 vbmeta 链或 manifest 里的版本约束，而不是库本身。update_engine 写入的是完整 APEX 或压缩 APEX，校验在写入后、激活前各做一次；如果 /data 在写入过程中掉电，active 里可能留下半个文件，apexd 会在下次开机时按大小与哈希拒绝它。backup 目录保存的是上一个可用版本，回滚时要保证 backup 没有被同一次更新覆盖，否则只能退回 /system。回滚是否可用还取决于 rollback 分区与 vbmeta 的 rollback index，index 只增不减，刷旧版本可能被 bootloader 拒绝。",
      },
      {
        type: "h",
        text: "版本耦合与现场取证",
      },
      {
        type: "p",
        text: "APEX 与 VINTF、SystemServer 的版本期望是耦合的。一个 APEX 可以独立更新，但它提供的库要满足框架侧声明的符号与 ABI；跨版本混搭时，最常见的是 dlopen 找不到符号，或者 JNI 注册时方法签名对不上。这类问题在编译期发现不了，因为 APEX 与 framework 是分开构建的。排查时用 apex-info-list 看每个包的版本与激活状态，用 ldd 或 linker 的调试开关看实际加载路径，再对照 /linkerconfig 里的 namespace。不要直接把 /apex 当成普通目录替换文件：只读挂载、verity 与激活状态三者叠加，手工修改几乎一定会被下一次开机覆盖，甚至让设备进入 fallback。VINTF 检查的是 APEX 提供的 HAL 与 framework 期望的 manifest 是否兼容，linker 检查的是符号与命名空间，两者层次不同。把这三层分开，能避免把「没挂上」误判成「ABI 不兼容」：先看激活状态，再看命名空间，最后才是符号版本。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把 /apex 当普通目录改",
        text: "它是只读的 dm-verity 挂载，写操作会被拒绝；即使临时 remount 成功，下一次开机 apexd 也会按 manifest 重新挂载。要验证改动，应该重新构建并签名 APEX，走完整的激活流程。",
      },
    ],
    interview: [
      {
        q: "APEX 和 APK 的生效方式有什么本质区别？",
        level: "高频",
        a: "APK 由 PackageManager 解析、安装到 /data/app，运行时通过 ART 加载 dex 与资源；APEX 由 apexd 在开机时挂载成只读镜像，里面的库通过 linker namespace 暴露给进程。APK 的更新单位是应用，APEX 的更新单位是系统组件，后者可以替换 libc 这类底层库。APEX 的挂载发生在大多数服务启动之前，因此它必须用 verity 保证完整性，也必须处理激活失败与回滚；APK 则更多依赖签名与包管理器的安装事务。",
      },
      {
        q: "为什么 bootstrap APEX 必须在 early-init 激活？",
        level: "高频",
        a: "因为紧随其后的 ueventd、servicemanager 以及第二阶段 init 本身就链接 libc、libdl，这些库如果还在未挂载的 APEX 里，进程根本无法启动。early-init 阶段 /data 还没挂载，所以只能使用 /system/apex 里的预装 bootstrap 版本。apexd-bootstrap 用 exec_start 同步执行，保证 libs 在后续命令之前可用；常规 apexd 则等 /data 就绪后再激活其余包。",
      },
      {
        q: "APEX 更新后系统回滚，为什么还可能报符号缺失？",
        level: "进阶",
        a: "回滚只保证 APEX 镜像回到旧版本，不保证所有配套状态一起回滚。linker 配置、依赖服务、framework 侧期望的 ABI、以及 /data 里缓存的 dex 或 oat 都可能残留新版本的状态。如果回滚后仍报符号缺失，要确认 linker namespace 指向的是旧路径、依赖服务是否重启、以及 vbmeta 与 manifest 的版本约束是否一致。必要时要清理缓存或让 apexd 重新激活，而不是继续替换库文件。",
      },
      {
        q: "APEX 激活失败时，为什么不能简单删除 /data/apex/active 里的文件？",
        level: "进阶",
        a: "因为激活状态、回滚副本与依赖服务是联动的。直接删除 active 里的文件，可能让 apexd 在下次开机时找不到可用版本，回退到 /system 的旧版本后又与已更新的 framework 不匹配；更糟的是留下不完整的 decompressed 缓存或 ota_reserved 空间。正确做法是通过 apexd 的回滚流程回到 backup 或预装版本，确认状态与链接器配置都恢复，再清理无用文件。",
      },
      {
        q: "压缩 APEX 在开机时多做了什么，代价是什么？",
        level: "系统",
        a: "压缩 APEX 以压缩格式存放，开机时 apexd 要先解压到 /data/apex/decompressed，再走 loop 与 verity 的挂载流程。收益是系统分区占用更小，代价是首次激活多了一次解压的 CPU 与 IO，且 /data 需要有足够空间；如果解压中断或空间不足，激活会失败并可能触发回滚。排查时要同时看 /data 剩余空间、解压目录的完整性以及 apexd 的日志。",
      },
      {
        q: "如何判断一个 APEX 问题是镜像损坏还是版本不匹配？",
        level: "系统",
        a: "先看失败发生在哪一步：verity 校验失败、loop 建立失败、mount 失败，指向镜像或存储问题；挂载成功但 dlopen 找不到符号、JNI 注册失败，指向版本或 ABI 不匹配。前者在 dmesg 与 apexd 日志里有明确的校验错误，后者通常只在具体进程的运行时日志里出现。再用 apex-info-list 确认激活的版本，用 ldd 看实际加载路径，两者一对就能区分。",
      },
    ],
    quiz: [
      {
        q: "APEX 镜像最终挂载到哪个目录？",
        options: ["/data/app", "/apex/<name>", "/system/apex", "/vendor/apex"],
        answer: 1,
        explanation: "预装文件在 /system/apex，更新文件在 /data/apex/active，激活后统一挂载到 /apex/<name>。",
      },
      {
        q: "apexd-bootstrap 的主要职责是？",
        options: [
          "扫描所有用户安装的应用",
          "在 early-init 激活提供 libc、libdl 等基础库的 APEX",
          "挂载 /data 并解密用户数据",
          "启动 SystemServer",
        ],
        answer: 1,
        explanation: "bootstrap 阶段 /data 尚不可用，只能激活 /system 里提供关键基础库的 APEX，供后续 init 与服务链接。",
      },
      {
        q: "APEX 激活失败后，系统通常优先回退到哪里？",
        options: [
          "/data/apex/active 里的另一个版本",
          "/data/apex/backup 或 /system/apex 的预装版本",
          "/cache/apex",
          "直接进入 recovery",
        ],
        answer: 1,
        explanation: "apexd 维护 backup 与预装版本作为回退路径；active 里的新版本激活失败时不会继续使用它。",
      },
    ],
  },
  {
    id: "boot-ueventd",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 18,
    title: "ueventd：/dev 节点、固件加载与冷启动扫描",
    subtitle: "内核只发事件，节点、权限、属主与固件都要靠用户态补上。",
    minutes: 44,
    difficulty: 3,
    tags: ["ueventd", "cold boot", "ueventd.rc", "firmware", "SELinux"],
    keyPoints: [
      "内核只发 uevent，ueventd 在 early-init 启动后先做 cold boot 扫描 /sys，再监听 netlink 处理热插拔。",
      "ueventd.rc 按 subsystem 与 devname 匹配，决定节点目录、权限、属主与符号链接；规则顺序与 import 顺序都会影响结果。",
      "冷启动有超时，超时后 ueventd 会进入事件循环，部分节点可能稍后由热插拔补上，表现为首次开机失败、重启后正常。",
      "固件加载走 /sys/class/firmware 的 loading 与 data 文件，ueventd 按 firmware_directories 查找；缺失时 probe 返回 -ENOENT。",
      "SELinux 标签由 ueventd 在创建节点时恢复，标签错会表现为 avc denied，节点存在但应用打不开。",
    ],
    sections: [
      {
        type: "p",
        text: "内核发现一个设备时，只会在 sysfs 里留下 kobject，并通过 netlink 发一条 uevent；它不会替用户态设置好属主与访问策略。把 uevent 变成可用节点的是 ueventd：它在 early-init 阶段由 init 拉起，先做一次 cold boot，扫描 /sys 下所有设备的 uevent 文件并写入 add，让内核把已存在设备的通知重放一遍；随后进入事件循环，监听 netlink 处理热插拔。没有这一步，驱动 probe 成功也没用，因为用户态打不开 /dev 下的节点。ueventd 因此处在一个很尴尬的位置：它比大多数服务都早，日志只能进 kmsg；它做的事又很细，规则错一个字符，表现就是某个设备时好时坏。ueventd 的进程模型也值得注意：它通常是 init fork 出来的独立进程，拥有自己的 SELinux 域，因此它创建节点、读固件、写 sysfs 都要受策略约束；策略缺一条，规则写得再对也会失败。ueventd 还会为块设备建立 by-name 与 by-path 符号链接，fstab 与 vold 都依赖这些稳定路径。",
      },
      {
        type: "h",
        text: "从内核 uevent 到可用的 /dev 节点",
      },
      {
        type: "p",
        text: "ueventd.rc 的规则按 subsystem 与 devname 匹配，决定节点放在哪个目录、权限是多少、属主是谁、要不要建符号链接。例如 graphics 子系统把 devname 为 uevent_devpath 的节点放进 /dev/graphics，drm 子系统放进 /dev/dri，input 子系统放进 /dev/input。规则可以 import 其他文件，system、vendor、odm 各有一份，加载顺序决定了同名规则谁后生效；权限规则是覆盖式的，后面的规则可以改前面的结果，符号链接则是累加式的。写规则时最容易犯的错是把 /sys 属性规则与 /dev 节点规则混在一起：前者用 node 名与 attr，后者用 devname 与 mode、uid、gid，格式不同，写错不会报错，只会静默不生效。规则里的 devname 可以带通配符，也可以引用 uevent 里的属性；同名节点被多条规则匹配时，目录以最后一条为准，权限也是最后一条为准，只有 symlink 是全部保留。把通用规则放在 system、板级差异放在 vendor、产品差异放在 odm，是避免互相覆盖的常见分层。规则的匹配对象是 uevent 里的键值，而不是节点创建后的路径；节点被改名或移动后，规则不会自动跟着变。",
      },
      {
        type: "code",
        title: "节点、权限与标签一起看",
        language: "bash",
        code: "# 节点是否存在、权限与 SELinux 标签是否正确\nadb shell ls -lZ /dev/input\nadb shell ls -lZ /dev/dri\n\n# ueventd 的 cold boot 与固件加载记录都在 kmsg\nadb shell dmesg | grep -iE 'ueventd|coldboot|firmware'\nadb shell getprop init.svc.ueventd\n\n# 规则分布在 system、vendor、odm 三处\nadb shell cat /vendor/ueventd.rc\nadb shell cat /odm/ueventd.rc",
      },
      {
        type: "h",
        text: "规则顺序与冷启动超时",
      },
      {
        type: "p",
        text: "冷启动的时序比规则更容易出问题。ueventd 扫 /sys 时，部分设备可能还没被驱动创建，cold boot 结束后这些设备才通过热插拔补上；如果某个服务在 cold boot 完成前就打开节点，会拿到 ENOENT，而等它重试时节点又出现了，表现为「第一次开机失败、重启后正常」。ueventd 有超时机制，cold boot 不会无限等下去，超时后仍会进入事件循环，所以「ueventd 起来了」不等于「所有节点都齐了」。排查这类问题时，先看 dmesg 里 ueventd 的 cold boot 记录与超时告警，再看目标节点的时间戳，最后才怀疑驱动 probe 顺序。cold boot 的耗时与设备数量、驱动 probe 顺序直接相关，低端机上几百毫秒很常见；如果某个驱动在 probe 里同步等待固件，cold boot 会被拉长，进而让后续服务更晚看到节点。把固件加载改成异步、或把非关键驱动延后，往往比调大超时更有效。cold boot 会遍历整个 sysfs，设备数量多时这本身就是一笔固定开销；如果规则依赖的属性在扫描时还没就绪，节点可能要等热插拔补上。",
      },
      {
        type: "table",
        headers: ["规则字段", "作用", "写错的表现"],
        rows: [
          ["subsystem 与 devname", "匹配设备类型与节点名", "规则不命中，节点用默认权限"],
          ["dirname", "指定节点所在目录", "节点被建到别处，按预期路径打开失败"],
          ["mode、uid、gid", "设置权限与属主", "权限过宽或应用打不开"],
          ["symlink", "为节点建立别名", "旧路径失效，兼容层报错"],
          ["firmware_directories", "固件搜索路径与顺序", "固件找不到，probe 返回 ENOENT"],
        ],
      },
      {
        type: "h",
        text: "固件加载：找不到文件时发生了什么",
      },
      {
        type: "p",
        text: "固件加载是 ueventd 的另一项职责。驱动调用 request_firmware 时，内核在 /sys/class/firmware 下创建 loading 与 data 文件，并发出带 FIRMWARE 键的 uevent；ueventd 收到后按 firmware_directories 里的路径查找文件，把内容写进 data，再把 loading 置 0。找不到固件时，驱动通常返回 -ENOENT 并让 probe 失败，设备表现为「节点存在但功能不可用」，而不是内核崩溃。firmware_directories 默认包含 /etc/firmware、/odm/firmware、/vendor/firmware 与 /firmware/image，厂商可以追加，但顺序很重要：同名文件先命中谁，取决于目录顺序。固件缺失或权限不对时，dmesg 里会有 request_firmware 的失败记录，顺着这条记录查目录与 SELinux 标签，比反复重刷固件有效。firmware_directories 的顺序是「先命中先用」，所以同名固件放在 /vendor/firmware 还是 /odm/firmware 会改变实际加载的版本；OTA 只更新其中一个目录时，容易出现「文件换了但行为没换」。固件文件本身的 SELinux 标签也要对，否则 ueventd 读不到，错误仍然是 -ENOENT。firmware_class 的加载有超时，驱动等不到时可能重试；重试次数过多会拖慢 probe，表现为开机时间变长。",
      },
      {
        type: "h",
        text: "SELinux 标签：节点在，为什么还是打不开",
      },
      {
        type: "p",
        text: "SELinux 标签是节点「存在但打不开」的常见原因。ueventd 创建节点后会按 file_contexts 恢复标签，标签错了，节点权限看起来正常，应用仍然收到 EACCES 或 avc denied。排查时用 ls -lZ 看节点的 context，用 ps -Z 看进程的域，再对照 avc 日志里的 scontext 与 tcontext；不要直接 setenforce 0，那只会把问题藏起来。另一个常见现象是节点被建到了错误目录：规则里的 dirname 写错，节点仍然会被创建，只是路径不对，应用按预期路径打开就失败。遇到「设备明明在，就是打不开」，先确认路径、权限、标签三件事，再去看驱动。节点标签由 file_contexts 决定，而 file_contexts 的匹配按路径从具体到通用；如果 vendor 给 /dev/input/* 加了更具体的规则，system 的通用规则就会被覆盖。排查标签问题时，先看 ls -lZ 的实际值，再用 matchpathcon 看策略期望值，两者不一致就说明规则或 restorecon 有问题。标签错误有时来自打包：文件系统镜像里的 file_contexts 与设备上的策略版本不一致，restorecon 会按旧规则打标签。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "节点存在不等于可用",
        text: "路径、权限、SELinux 标签、固件状态是四个独立条件。只看到 /dev 下有节点就认定硬件正常，会漏掉标签错误与固件缺失，这两类问题都不会让内核报错。节点时间戳还能反推 cold boot 是否在设备创建前结束。",
      },
    ],
    interview: [
      {
        q: "ueventd 在开机早期到底做了什么？",
        level: "高频",
        a: "init 在 early-init 拉起 ueventd 后，它先做 cold boot：遍历 /sys 下每个设备的 uevent 文件，写入 add，让内核为已经存在的设备重放通知。然后进入事件循环，监听 netlink 的 KOBJECT_UEVENT，按 ueventd.rc 的规则创建 /dev 节点、设置权限与属主、建立符号链接，并在需要时加载固件。它还负责在创建节点后恢复 SELinux 标签。cold boot 有超时，超时后仍会进入事件循环，所以节点可能出现得比 ueventd 启动更晚。",
      },
      {
        q: "ueventd.rc 的规则顺序为什么重要？",
        level: "高频",
        a: "因为权限规则是覆盖式的，同一个节点可能被 system、vendor、odm 的多条规则依次处理，后处理的会覆盖前面的 mode、uid、gid；符号链接则是累加的，多条规则可以给同一节点建多个别名。import 的顺序决定这些文件谁先谁后，规则写在不同文件里时，最终结果取决于加载顺序。写规则时要把最通用的放前面、最特殊的放后面，并且避免在多个文件里对同一节点写互相矛盾的权限。",
      },
      {
        q: "cold boot 超时会带来什么后果？",
        level: "进阶",
        a: "超时后 ueventd 不再等待，直接进入事件循环。此时那些在扫描时还没被驱动创建、又在超时前没有发出热插拔通知的设备，节点就会缺失；等驱动稍后 probe 并发出 uevent，节点才会补上。表现是首次开机某个设备不可用、重启后正常，或者服务在开机早期打开节点失败、稍后重试成功。排查要看 dmesg 里的 cold boot 超时记录与节点时间戳，不能只凭「ueventd 在运行」判断一切就绪。",
      },
      {
        q: "驱动 probe 返回 -ENOENT，和 ueventd 有什么关系？",
        level: "进阶",
        a: "很可能是 request_firmware 找不到固件。内核在 /sys/class/firmware 下建立 loading 与 data，发出带 FIRMWARE 键的 uevent，ueventd 按 firmware_directories 查找并写入；找不到时把错误回传给驱动，驱动通常返回 -ENOENT 并让 probe 失败。此时设备节点可能仍然存在，但功能不可用。要看 dmesg 里 request_firmware 的失败记录、确认目录顺序与文件权限、再检查 SELinux 是否允许 ueventd 读取该文件。",
      },
      {
        q: "节点权限是 0666，应用仍然 avc denied，为什么？",
        level: "系统",
        a: "因为 SELinux 在传统权限之后再做一次检查。节点权限只决定 discretionary access，SELinux 还要看源域、目标类型与 tclass。ueventd 创建节点后按 file_contexts 恢复标签，如果规则把节点打成了错误类型，或者进程域没有对应 allow，就会拒绝。用 ls -lZ 看节点 context、ps -Z 看进程域、再读 avc 日志里的 scontext 与 tcontext，才能判断是标签错还是策略缺。不要用 setenforce 0 验证，那会掩盖真正的问题。",
      },
      {
        q: "如果要为一个新设备添加节点规则，最少要验证哪些点？",
        level: "系统",
        a: "先确认规则能命中：subsystem 与 devname 是否与实际 uevent 一致，dirname 是否指向预期目录。再确认权限与属主符合访问方预期，符号链接不会与既有路径冲突。然后看 SELinux 标签是否被正确恢复，应用域是否有访问权限。最后验证 cold boot 与热插拔两条路径：重启后节点是否自动出现，插拔设备后是否重新创建。只验证其中一条，很容易在另一种场景下复发。",
      },
    ],
    quiz: [
      {
        q: "ueventd 的 cold boot 做什么？",
        options: [
          "重启所有内核线程",
          "扫描 /sys 的 uevent 文件，让内核重放已存在设备的事件",
          "加载所有应用",
          "挂载 /data 并解密",
        ],
        answer: 1,
        explanation: "cold boot 通过向 /sys 下的 uevent 写入 add，让内核为启动时已存在的设备补发通知，ueventd 再据此建节点。",
      },
      {
        q: "同一条 ueventd.rc 规则里，mode、uid、gid 的作用是？",
        options: [
          "决定驱动是否 probe",
          "设置节点的权限与属主",
          "决定固件搜索路径",
          "决定 SELinux 域转换",
        ],
        answer: 1,
        explanation: "mode、uid、gid 控制 /dev 节点的传统权限与属主；SELinux 标签由 file_contexts 与 restorecon 决定。",
      },
      {
        q: "驱动 request_firmware 失败时，最常见的表现是？",
        options: [
          "内核立即 panic",
          "probe 返回 -ENOENT，设备节点可能在但功能不可用",
          "文件系统变为只读",
          "ueventd 退出",
        ],
        answer: 1,
        explanation: "固件缺失通常让 probe 失败并返回错误，内核不会因此崩溃；设备功能缺失比系统崩溃更常见。",
      },
    ],
  },
  {
    id: "boot-logd",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 19,
    title: "logd：开机日志的缓冲、限流与取证边界",
    subtitle: "socket 写入、环形缓冲、chatty 折叠与 logcat 读取，共同决定你还能看到多少现场。",
    minutes: 42,
    difficulty: 3,
    tags: ["logd", "logcat", "环形缓冲", "chatty", "boot_progress"],
    keyPoints: [
      "logd 由 init 在开机早期拉起，写端通过 /dev/socket/logdw 写入，logcat 通过 logdr 读取，日志默认只存在内存环形缓冲里。",
      "main、system、crash、events、kernel 等缓冲彼此独立，容量由 persist.logd.size 与各缓冲覆盖值决定，一个写爆不会挤掉另一个。",
      "同一 tag 重复过多会触发 chatty 折叠，只保留首尾与计数，看起来像日志缺了一段。",
      "events 缓冲里的 boot_progress_* 是开机阶段的时间戳，和 main 的文本日志不是一条流，排查启动要显式指定 -b events。",
      "logd 启动前的内核消息只在 dmesg 或 pstore 里；需要跨重启保留时要额外开启 logpersist。",
    ],
    sections: [
      {
        type: "p",
        text: "logd 是开机后最早一批常驻服务之一，由 init 在 init 触发阶段拉起，早于大多数系统服务，目的就是让后续进程的日志有地方可写。应用调用 Log.d 时，liblog 把一条带 level、tag、pid、tid、时间戳的记录写进 /dev/socket/logdw；logd 从 socket 读出后放进对应 id 的环形缓冲，logcat 再通过 /dev/socket/logdr 把缓冲读走。默认情况下这些日志只存在内存里，重启即消失；需要跨重启保留时要额外开启 logpersist。理解这条路径，才能解释为什么「日志丢了」有时是写端限流、有时是缓冲被覆盖、有时是根本没开对应 buffer。logd 与内核 log 的关系也常被误解：内核 printk 先写自己的环形缓冲，logd 通过 /dev/kmsg 读取后才进入 kernel 缓冲，因此 logcat -b kernel 看到的是 logd 启动之后的镜像，不是内核缓冲的全部。logd 的 socket 权限也决定了谁能写，普通应用只能通过 liblog 间接写，不能直接伪造系统日志。logd 还会给每条日志分配序列号，logcat 用它做断点续读；缓冲回绕后序列号仍递增，不会重复。写端在 socket 满时的行为也因版本而异，不能假设日志一定按调用顺序完整到达。",
      },
      {
        type: "h",
        text: "一条日志的路径：从 socket 到环形缓冲",
      },
      {
        type: "p",
        text: "缓冲不是一块大水池，而是按 id 分开的多个环形队列：main 放普通应用与系统日志，system 放 system_server 等系统进程，crash 放崩溃，events 放二进制事件，kernel 放内核消息，stats 放统计。每个缓冲有独立容量，默认 256K，可由 persist.logd.size 与各缓冲的覆盖属性调整，运行期也能用 logcat -b all -G 改。分开的好处是一个刷屏的 tag 不会把 crash 挤掉；坏处是排查时容易只看 main，漏掉 events 里的 boot_progress 或 crash 里的 tombstone 线索。logcat -g 能看到每个缓冲的大小与已用，logcat -S 能看统计，先确认数据在不在，再谈分析。缓冲的容量可以在运行期调整，但调整会重建缓冲并丢掉旧内容；排查刚复现的问题时不要随手 -G，否则现场就没了。security 缓冲与 stats 缓冲还有额外的访问控制，普通 shell 未必能读全，看到「缓冲为空」先确认权限与 SELinux 域。events 缓冲的条目是二进制结构，同一 tag 的 payload 由 EventLog 的 proto 定义，跨版本解析要匹配对应的 proto。",
      },
      {
        type: "code",
        title: "先确认缓冲里有没有数据，再看时间线",
        language: "bash",
        code: "# 缓冲是否还在、是否被写满\nadb logcat -b all -g\nadb logcat -b all -S\n\n# 开机时间线在 events，不在 main\nadb logcat -b events -v time | grep -E 'boot_progress|sf_stop_bootanim'\n\n# 崩溃与内核现场\nadb logcat -b crash -d\nadb shell dmesg | grep -iE 'logd|chatty'",
      },
      {
        type: "h",
        text: "chatty 与丢日志：看起来像日志坏了",
      },
      {
        type: "p",
        text: "chatty 是 logd 的限流机制。同一个 tag 在短时间内重复太多，logd 会把中间的行折叠掉，只保留首行、末行与一条「expired N lines」的计数。它的本意是防止死循环把缓冲刷爆，副作用是关键时刻的日志看起来缺了一段。判断是不是 chatty 造成的，搜 expired 关键字即可；要拿到完整序列，可以临时提高该 tag 的日志级别、缩小复现窗口，或者用 events 缓冲里结构化的事件代替文本。另一个丢日志的来源是写入端：logd 的 socket 是数据报，缓冲区满时写端可能直接失败，liblog 会静默丢弃，不会阻塞调用方。高频率打日志的模块因此要自己限流，而不是指望 logd 兜底。chatty 的计数是 per-tag 的，不同 tag 之间不会互相影响；同一 tag 的不同进程也可能被合并统计，所以看到 expired 时，先确认是哪个 pid 在刷。对于必须完整保留的审计类日志，应该走 events 或 security 缓冲，而不是依赖 main 的文本。限流本身也是信号：短时间大量重复通常意味着某段逻辑在空转或重试。chatty 只折叠文本日志，events 的结构化事件不受它影响；死循环场景下改用 events 往往能保留完整计数。",
      },
      {
        type: "table",
        headers: ["缓冲", "内容", "谁写入", "排查用途"],
        rows: [
          ["main", "应用与多数系统文本日志", "liblog 写端", "业务异常与调用链"],
          ["system", "system_server 等系统进程", "系统进程", "服务启动与异常"],
          ["crash", "崩溃与 tombstone 摘要", "crash_dump、tombstoned", "native 崩溃现场"],
          ["events", "二进制事件与 boot_progress", "EventLog", "开机阶段时间线"],
          ["kernel", "内核 printk 与驱动日志", "logd 读 /dev/kmsg", "驱动 probe 与 early boot"],
        ],
      },
      {
        type: "h",
        text: "开机取证：为什么 logcat 里没有前几秒",
      },
      {
        type: "p",
        text: "logd 启动之前的内核消息不在 logd 里。内核从启动开始就把 printk 写进自己的环形缓冲，logd 起来后才通过 /dev/kmsg 把新消息读进 kernel 缓冲；更早的部分只能用 dmesg 或 pstore 取。所以设备卡在 init 第一阶段时，logcat 里什么都没有是正常的，应该看 dmesg、串口或 last_kmsg。反过来，logd 起来之后，用户态与内核消息都会进各自的缓冲，时间线可以用 -v time 或 -v monotonic 对齐。做开机分析时，把 events 里的 boot_progress、kernel 里的驱动 probe、main 里的服务启动放在同一条时间轴上，才能看出是谁在等谁。boot_progress 的起点是 init 的 start，终点通常是 enable_screen 或 boot_completed，中间还有 preload、system_run、pms、ams 等事件；不同 Android 版本的事件集合略有差异，跨版本比较前先确认两端都有同名事件。事件缺失往往意味着该阶段没有打点，而不是没有发生。boot_progress 的时间戳与 logcat 的 monotonic 时间可以换算，但要注意不同 buffer 的时基与设备休眠。",
      },
      {
        type: "h",
        text: "持久化：默认不落盘，别假设日志一定在",
      },
      {
        type: "p",
        text: "持久化日志是另一个开关。logpersist 服务会把指定缓冲周期性写到 /data/misc/logd，重启后还能取到上一轮的日志；它默认关闭，因为持续写入会影响 IO 与寿命。开启方式因版本而异，常见的是设置 persist.logd.logpersistd=logcatd 并启动 logpersist 服务。即使开了持久化，也不能保证覆盖到最早的开机阶段：logd 还没起来时没有用户态日志，/data 还没挂载时也写不进去。真正需要跨重启取证时，pstore、tombstone、dropbox 与 bootstat 的时间线要一起看，单靠 logcat 会漏掉最关键的前几秒。logpersist 的写入是周期性的，默认间隔下崩溃前最后几秒仍可能丢；对稳定性问题，dropbox 与 tombstone 往往比 logpersist 更完整。开启持久化还会带来隐私与合规问题，user 构建上通常默认关闭，调试构建也要明确开关与保留周期。logpersist 的保留周期与文件数量有限，长时间运行会覆盖最旧的文件；取证要在复现后尽快拉取。取证时把 logcat -b all -d 的输出与 dmesg 一起保存，避免只留下单个缓冲的片段。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "默认不落盘，重启即失",
        text: "logd 的缓冲在内存里，重启、崩溃、watchdog 重启都会清空。需要保留现场时，要么及时 adb pull 出 logcat -b all -d，要么提前开启 logpersist，并确保 /data 有足够空间。",
      },
    ],
    interview: [
      {
        q: "应用打一条 Log.d，到 logcat 看到它，中间经过哪些环节？",
        level: "高频",
        a: "liblog 把日志按 logger_entry 的格式封装，带上 level、tag、pid、tid 与时间戳，写进 /dev/socket/logdw；logd 的写端线程从 socket 读出，按 log id 放进对应环形缓冲，并维护序列号；logcat 通过 /dev/socket/logdr 连接，指定要读的缓冲与起始位置，logd 把条目回传，logcat 再格式化输出。整个过程没有落盘，缓冲满了就覆盖最旧的条目，所以看到的是窗口而不是全量。",
      },
      {
        q: "为什么 main 缓冲满了，crash 里的崩溃日志还在？",
        level: "高频",
        a: "因为 logd 按 log id 维护多个独立缓冲，每个有自己的容量与读写指针。main 被刷爆只会覆盖 main 的旧条目，不会影响 crash、events 或 kernel。这正是分缓冲的意义：高频日志与关键现场隔离。反过来说，排查时只看 main 会漏掉 crash 与 events 里的信息；要判断某个缓冲是否被覆盖，用 logcat -g 看已用空间，用 logcat -S 看统计。",
      },
      {
        q: "日志里出现 chatty 与 expired 计数，说明什么？",
        level: "进阶",
        a: "说明同一个 tag 在短时间内重复过多，logd 为了保住缓冲把中间的行折叠了。它不是日志损坏，也不是 logd 崩溃，而是主动限流。要恢复完整序列，可以降低该 tag 的日志频率、缩小复现窗口、临时提高日志级别，或者改用 events 里的结构化事件。排查死循环类问题时，chatty 往往本身就是线索：它说明某段代码在极短时间内重复执行。",
      },
      {
        q: "设备卡在开机动画，logcat 里没有任何日志，怎么查？",
        level: "进阶",
        a: "先判断 logd 是否已经起来。如果卡在 init 第一阶段或 /system 挂载，logd 还没启动，logcat 自然是空的，此时要看 dmesg、串口或 pstore。如果 logd 已经起来但 logcat 没输出，检查是否只读了 main 而问题在 events 或 crash，或者写端被限流。用 getprop init.svc.logd 看服务状态，用 logcat -b all -g 看缓冲，再结合 boot_progress 的时间点判断卡在哪一段。",
      },
      {
        q: "logpersist 能保证跨重启拿到完整开机日志吗？",
        level: "系统",
        a: "不能。logpersist 只是把缓冲周期性写到 /data/misc/logd，前提是 logd 已经启动、/data 已经挂载且可写；开机最早的那几秒既没有 logd 也没有可写的 /data，仍然拿不到。它能覆盖的是 logd 启动之后、重启之前的窗口，而且写入有延迟，崩溃瞬间的最后几条可能还没落盘。要覆盖更早阶段，得靠 pstore、串口与 bootloader 日志。",
      },
      {
        q: "如果让你设计一个开机问题的取证方案，会怎样组合这些日志源？",
        level: "系统",
        a: "先按阶段分层：bootloader 与 kernel 早期看串口、pstore、dmesg；init 第一阶段看 kmsg；logd 起来后看 main、system、events、crash；system_server 与桌面看 events 的 boot_progress 与 main 的服务日志；跨重启看 logpersist、dropbox、tombstone 与 bootstat。每层都有覆盖不到的边界，组合起来才能形成完整时间线。最后用 bootstat 的相对秒数把各层对齐，避免不同来源的时钟差异。",
      },
    ],
    quiz: [
      {
        q: "logd 默认把日志存在哪里？",
        options: ["/data/log", "内存环形缓冲", "/cache/log", "直接写串口"],
        answer: 1,
        explanation: "默认只存在内存的多个环形缓冲里，重启即失；跨重启保留需要额外开启 logpersist。",
      },
      {
        q: "boot_progress 事件应该从哪个缓冲读？",
        options: ["main", "events", "crash", "kernel"],
        answer: 1,
        explanation: "boot_progress_* 是 EventLog 写入 events 缓冲的结构化事件，不在 main 的文本日志里。",
      },
      {
        q: "logcat 里出现 chatty 与 expired 计数，最合理的解释是？",
        options: [
          "日志被加密",
          "同 tag 重复过多，logd 折叠了中间行",
          "缓冲已满，logd 退出",
          "SELinux 拒绝了写端",
        ],
        answer: 1,
        explanation: "chatty 是 logd 的限流机制，重复日志被折叠成首尾与计数，不是日志损坏。",
      },
    ],
  },
  {
    id: "boot-bootstat",
    domainId: "framework",
    module: "启动与进程",
    moduleOrder: 20,
    title: "bootstat：把开机时间拆成可比较的指标",
    subtitle: "uptime 采样、boot_progress 事件与持久化记录，让两次开机终于能放在一张表上比较。",
    minutes: 45,
    difficulty: 3,
    tags: ["bootstat", "boot_progress", "ro.boottime", "开机优化", "Tron"],
    keyPoints: [
      "bootstat 记录的是事件发生时的 uptime 秒数，不是墙钟时间；跨设备比较必须使用同一套事件定义。",
      "ro.boottime.* 由 init 在服务首次进入 running 时写入，单位是纳秒，后续重启不会覆盖。",
      "boot_progress_* 由 init、Zygote、system_server 分别打点，events 缓冲才是它们的来源。",
      "bootstat.rc 用 sys.logbootcomplete 区分硬重启与软重启，软重启后不会污染下一次统计。",
      "单次开机时间没有意义，要看同一机型、同一版本、多次开机的分位数与阶段间增量。",
    ],
    sections: [
      {
        type: "p",
        text: "bootstat 是一个很小的命令行工具，却在开机分析里扮演记账员的角色：它把「某个事件发生在开机后的第几秒」持久化下来，并在开机完成时把整组事件写进 EventLog，供上层聚合。它记录的是 uptime，不是墙钟时间，因此跨设备比较时不会受时区与对时影响；但也意味着软重启、休眠恢复这类不重置 uptime 的场景会污染数据，bootstat 用 sys.logbootcomplete 这个属性把软重启排除掉。理解它的记录方式，才能区分「开机真的变慢了」与「统计口径变了」。bootstat 的名字容易让人以为它只记开机总时长，实际上它记的是一组命名事件：boot_complete、boot_reason、post_decrypt_time_elapsed 等，每个事件一条记录，分析时可以只看其中一段。它由 init 在特定 trigger 下调用，不依赖 SystemServer，所以即使在开机早期也能记录。bootstat 的写入是追加式的，多次开机形成历史；读取时按时间排序，才能看出趋势而不是单点。它也不依赖 logd，日志系统没起来时仍能留下记录。",
      },
      {
        type: "h",
        text: "时间从哪来：uptime 与 ro.boottime",
      },
      {
        type: "p",
        text: "时间有两个来源。第一是 init 维护的 ro.boottime.*：每个服务进入 running 时，init 把 boot_clock 的纳秒值写进 ro.boottime.<service>，只写第一次，后续重启不会覆盖；init 自己还有 ro.boottime.init、ro.boottime.init.first_stage、ro.boottime.init.selinux、ro.boottime.init.cold_boot_wait 等分段。第二是各进程打出的 boot_progress 事件：init 的 start、Zygote 的 preload、system_server 的 pms 与 ams、SurfaceFlinger 的 stop_bootanim，都带自己的 uptime 时间戳，写进 events 缓冲。前者适合看服务级里程碑，后者适合看阶段间的增量，两者单位不同，不能直接相加。ro.boottime 的值是 boot_clock 的纳秒计数，读取时要按纳秒换算，不能当成毫秒；不同服务的时间差可以直接相减，但和 boot_progress 的秒数之间要换算并确认起点。init 的 first_stage、selinux、cold_boot_wait 这些分段能进一步把 init 内部拆开，定位是策略加载慢还是设备等待慢。属性的写入发生在服务第一次 running，若服务从未启动，对应键就缺失，这本身就是一条线索。这些分段属性只在首次开机时写入，进程重启不会刷新，因此更适合定位「这一次开机」而非长期趋势；读取时还要注意属性值可能带前导空格或单位后缀，脚本先清洗再计算。",
      },
      {
        type: "code",
        title: "三处数据源：属性、事件、持久化记录",
        language: "bash",
        code: "# 服务级里程碑：纳秒，只记录第一次 running\nadb shell getprop | grep ro.boottime\n\n# 阶段级事件：uptime 秒，必须指定 events 缓冲\nadb logcat -b events -v time | grep boot_progress\n\n# 持久化的历史记录与本次开机原因\nadb shell bootstat -p\nadb shell getprop ro.boot.bootreason\nadb shell ls /data/misc/bootstat",
      },
      {
        type: "h",
        text: "bootstat.rc 的触发链",
      },
      {
        type: "p",
        text: "bootstat.rc 把触发条件写得很清楚：on boot 把 sys.logbootcomplete 置 1；zygote 进入 stopping 时置 0，表示这是一次软重启；sys.boot_completed=1 且 logbootcomplete=1 时，依次记录 boot_complete、boot_reason 与 time_since_factory_reset，最后用 -l 把事件写进 EventLog。记录落在 /data/misc/bootstat，所以第一次开机、/data 还没解密时不会有历史；boot_reason 来自 ro.boot.bootreason，能区分 cold、hard、watchdog、kernel_panic 等原因。看一次开机是否「正常」，boot_reason 往往比耗时更有信息量。bootstat.rc 还区分了 post_decrypt_time_elapsed 这类事件：它在 /data 可写、bootanim 正在运行时记录，用来衡量解密到进入主阶段的耗时。目录的权限与 SELinux 标签由 init 设置，普通应用不能写入；如果目录不存在或不可写，bootstat 会静默失败，统计就缺了一段。time_since_factory_reset 则把恢复出厂设置的时间纳入，用于判断设备是否刚重置。bootstat 在记录前会检查 sys.logbootcomplete，软重启或 userspace reboot 不会写入，避免污染历史。",
      },
      {
        type: "table",
        headers: ["数据源", "单位", "覆盖范围", "适合回答"],
        rows: [
          ["ro.boottime.<service>", "纳秒", "服务首次 running", "哪个服务起得晚"],
          ["boot_progress_*", "uptime 秒", "init 到桌面各阶段", "阶段之间慢在哪"],
          ["bootstat -p", "uptime 秒", "持久化的关键事件", "多次开机的分布"],
          ["boot_reason", "字符串", "本次开机原因", "是否异常重启"],
        ],
      },
      {
        type: "h",
        text: "boot_progress：阶段之间的增量",
      },
      {
        type: "p",
        text: "读数据的方式有三种。设备上 bootstat -p 打印已持久化的事件与相对秒数；logcat -b events 能看本次开机的 boot_progress 序列；getprop 能读 ro.boottime.* 的纳秒值。做对比时，建议把同一机型、同一版本、同一使用阶段的多次开机放在一起，看中位数与 90 分位，而不是只看一次。事件之间的增量比总时长更有诊断价值：如果 boot_progress_pms_start 到 pms_ready 变长，问题在包扫描；如果 enable_screen 到 boot_complete 变长，问题在桌面与 SystemUI 的首帧。首次开机多出 dexopt 与数据初始化，日常重启才暴露服务重启风暴，两者要分开统计。boot_progress 的事件由不同进程写入，时间戳来自各自的时钟，但都基于 CLOCK_BOOTTIME，因此可以放在同一时间轴上。分析时先算相邻事件的差值，再看差值在多次开机中的分布；单看某个事件的绝对秒数，容易被前面阶段的波动带着走。如果两个事件之间没有打点，不要假设它耗时为 0，可能只是缺少观测。events 里的 boot_progress 还带 pid 与 tag，能区分是 init、zygote 还是 system_server 打的点。",
      },
      {
        type: "h",
        text: "怎么做可比较的开机优化",
      },
      {
        type: "p",
        text: "优化开机时，最容易犯的错是拿单次数据下结论。正确做法是先固定测量口径：从 bootloader 还是从 kernel 开始，到 boot_completed 还是到首帧；再把时间轴拆成 bootloader、kernel、init first stage、second stage、zygote、system_server、桌面七段，逐段找增量。改动一次只动一个变量，连续采多次，确认分布整体左移而不是某次抖动。还要注意 A/B 与 OTA 的影响：更新后的第一次开机包含 dexopt 与快照合并，不能和稳定态直接比。最后把 bootstat 的记录与 Perfetto、dmesg 对齐，才能确认优化真的作用在目标阶段，而不是把耗时挪到了别处。分段之后还要区分「串行等待」与「并行工作」：某段变长可能是它自己在等 IO，也可能是前一段留下的队列没消化完。把 CPU、IO、binder 的 trace 与 boot_progress 对齐，才能判断增量是真实的计算变多，还是等待被推迟。优化报告里要同时给出阶段增量与总时长，避免把耗时挪走当成消失，并尽量在 user 构建上复测。如果只有总时长变化而所有阶段增量都不变，先怀疑测量口径或事件缺失，而不是硬件整体变慢。报告的结论要能复现，至少记录机型、构建指纹与采样次数，否则换一台设备就对不上。最后，任何优化都要在 user 构建上复测，debug 构建的日志与校验会显著改变绝对值。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "平均值会骗人",
        text: "开机时间分布通常有长尾，平均值被少数慢启动拉高，掩盖大多数开机的真实体验。至少看中位数与 90 分位，并把首次开机与稳定态分开，否则很容易把一次性工作当成回归。",
      },
    ],
    interview: [
      {
        q: "bootstat 记录的时间为什么用 uptime，而不是墙钟？",
        level: "高频",
        a: "因为开机分析关心的是「从内核启动到某个事件过了多久」，uptime 不受时区、对时与 RTC 漂移影响，跨设备可以直接比较相对量。墙钟在开机早期可能还没校准，RTC 也可能不准，用它会引入额外噪声。代价是软重启与休眠不会重置 uptime，所以 bootstat 用 sys.logbootcomplete 把软重启排除，避免把上一轮的时间算进这一轮。",
      },
      {
        q: "ro.boottime.* 的单位是什么，什么时候写入？",
        level: "高频",
        a: "单位是纳秒，值是 init 在服务首次进入 running 时读取的 boot_clock 时间，只写第一次，后续重启不会覆盖。init 自己还有 init、first_stage、selinux、cold_boot_wait 等分段属性。它适合看服务级里程碑，比如 zygote、servicemanager 谁起得晚，但不适合直接和 boot_progress 的秒数相加，两者单位与起点不同。",
      },
      {
        q: "sys.logbootcomplete 解决了什么问题？",
        level: "进阶",
        a: "它区分硬重启与软重启。软重启（例如 adb shell stop 再 start）不会重置 /proc/uptime，如果不加区分，bootstat 会把上一轮的时间当成新一次开机，统计结果失真。bootstat.rc 在 on boot 时把它置 1，在 zygote 进入 stopping 时置 0，只有硬重启后的 boot_completed 才会触发记录，这样统计口径才一致。",
      },
      {
        q: "boot_progress_pms_start 到 pms_ready 变长，说明什么？",
        level: "进阶",
        a: "说明 PackageManagerService 的包扫描阶段变慢。常见原因包括首次开机或 OTA 后的 dexopt、应用数量增加、/data 扫描 IO 变慢、某个包解析异常导致重试。它只覆盖 PMS 这一段，不代表整机都慢；如果总时长增加但这一段没变，要把增量放到别的阶段找。分析时结合 main 里 PMS 的日志与 dmesg 的 IO 情况，才能定位是解析、扫描还是 dexopt。",
      },
      {
        q: "OTA 后第一次开机比稳定态慢很多，应该怎么统计？",
        level: "系统",
        a: "第一次开机包含 dexopt、快照合并、数据迁移等一次性工作，不能和稳定态混在一起算平均值。应该把首次开机单独列为一组，稳定态另列一组，分别看分布；比较优化效果时只用稳定态，比较 OTA 成本时才看首次。否则一次 OTA 就会把平均值拉高，掩盖真正的回归，也容易把一次性工作误判为性能问题。",
      },
      {
        q: "如果总开机时间下降了，但用户觉得更慢，可能是什么原因？",
        level: "系统",
        a: "因为 boot_completed 不等于用户可交互。总时长可能把耗时从桌面首帧挪到了别处，或者提前发了 boot_completed 但 Launcher 与 SystemUI 还没画完。要看 enable_screen 到首帧、boot_completed 到桌面可点的增量，而不是只看一个总时间。另一个可能是统计口径变了，例如某段事件不再打点，导致总时长看起来下降。用 bootstat、boot_progress 与 Perfetto 对齐，才能确认用户体验真的改善。",
      },
    ],
    quiz: [
      {
        q: "bootstat 记录事件时使用的时间基准是？",
        options: ["墙钟时间", "系统 uptime", "RTC 时间", "CPU 周期数"],
        answer: 1,
        explanation: "bootstat 记录事件发生时的 uptime 秒数，避免时区、对时与 RTC 漂移带来的噪声。",
      },
      {
        q: "ro.boottime.<service> 的值有什么特点？",
        options: [
          "毫秒单位，每次重启都更新",
          "纳秒单位，只在服务首次进入 running 时写入",
          "秒单位，开机完成后统一写入",
          "由应用进程自己写入",
        ],
        answer: 1,
        explanation: "init 在服务首次 running 时写入 boot_clock 的纳秒值，属性只写一次，后续重启不覆盖。",
      },
      {
        q: "比较两次开机时间时，最可靠的做法是？",
        options: [
          "各取一次开机时间直接比较",
          "同机型、同版本多次开机，比较中位数、分位数与阶段增量",
          "只看 boot_completed 的绝对值",
          "把首次开机与稳定态混在一起取平均",
        ],
        answer: 1,
        explanation: "单次数据受环境影响大，首次开机与稳定态的可比性也不同；多次采样看分布与阶段增量才可靠。",
      },
    ],
  },
];

export const FRAMEWORK_PLUS2_BOOT_B_CHECKS = {
  "boot-first-stage-mount": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "第一阶段 init 从 ramdisk 启动后，下列哪项不属于它的职责？",
      options: [
        "建立 /dev、/proc、/sys 等基础目录",
        "按 fstab 挂载 system、vendor、product",
        "启动 SystemServer 并注册系统服务",
        "建立 dm-verity 映射后交给 /system/bin/init",
      ],
      answer: 2,
      explanation:
        "SystemServer 由 Zygote fork 后在第二阶段启动；第一阶段只做最小挂载与校验，然后把控制权交给 /system/bin/init。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "fstab 中 system 位于 super 内，但条目缺少 logical 标记，最可能的结果是？",
      options: [
        "仍然挂载成功，只是变成只读",
        "fs_mgr 按物理分区查找失败，挂载在 kmsg 中报错",
        "自动创建 dm-linear 映射并继续启动",
        "只影响 OTA，不影响本次开机",
      ],
      answer: 1,
      explanation:
        "logical 告诉 fs_mgr 目标在 super 内、需要先建 dm-linear 映射；缺少它就会按物理设备查找，通常直接挂载失败。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "bootloader 的 AVB 校验通过，但运行中读 system 文件返回 EIO，优先怀疑什么？",
      options: [
        "vbmeta 签名在启动后被篡改",
        "dm-verity 哈希树与镜像不一致，或存储块损坏",
        "SELinux 拒绝了该文件的读取",
        "fstab 缺少 slotselect",
      ],
      answer: 1,
      explanation:
        "AVB 只证明启动时摘要可信；运行中 EIO 更可能是 verity 按块校验失败，应查 dmesg 与 dmctl 的哈希树参数。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "super 内的 system 扩容后回滚旧槽位，出现镜像与分区大小不匹配，先查什么？",
      options: [
        "重新刷写 boot 分区",
        "回滚时 super 元数据是否与镜像一起回滚",
        "关闭 dm-verity 后重启",
        "清空 /data 再开机",
      ],
      answer: 1,
      explanation:
        "动态分区的逻辑分区由 super 元数据描述，镜像回滚但元数据没回滚时，大小与 extents 会对不上，必须先核对槽位元数据。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "为什么第一阶段 init 不挂载 /data？",
      options: [
        "因为 /data 还没有格式化",
        "FBE 与 metadata 加密依赖 keymaster 与 vold，提前挂载只能得到不可读目录",
        "/data 容量太大，第一阶段没有足够内存",
        "init 没有编译 ext4 驱动",
      ],
      answer: 1,
      explanation:
        "/data 的可用性依赖密钥与 vold，第一阶段这些条件都不具备；提前挂载会失败或让 vold 进入错误状态。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "设备 AVB 通过，但 system 挂载时报 verity 错误，dmctl 能看到映射。最合理的排查顺序是？",
      options: [
        "先重签 vbmeta，再刷 system",
        "先看 dmesg 的 dm-verity 错误与 dmctl 哈希树参数，再核对 system 镜像与 vbmeta 的 hashtree",
        "先关闭 verity，确认能否开机",
        "先清空 cache 与 dalvik",
      ],
      answer: 1,
      explanation:
        "映射存在说明逻辑设备已建立，错误在块校验或参数不一致；先从 verity 参数与镜像摘要入手，能区分参数错、镜像错还是存储坏。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "设备有锁屏密码，开机后未解锁时某个 direct boot 应用读 CE 数据失败。最准确的解释是？",
      options: [
        "/data 分区根本没有挂载",
        "CE 存储要等用户凭据，未解锁前不可用，应用应使用 DE 或声明 directBootAware",
        "vold 没有启动，所有存储都不可用",
        "keymaster 损坏，设备无法解密",
      ],
      answer: 1,
      explanation:
        "未解锁时 DE 可用、CE 不可用；direct boot 应用只能访问 DE，或把必要数据放到 directBootAware 的存储中。",
    },
  ],
  "boot-vendor-boot": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "GKI 拆分后，通用内核与通用 ramdisk 通常位于哪个分区？",
      options: ["vendor_boot", "boot", "vendor_dlkm", "dtbo"],
      answer: 1,
      explanation:
        "boot 承载 GKI 内核与通用 ramdisk，vendor_boot 承载厂商 ramdisk、DTB 与厂商 bootconfig，vendor_dlkm 放后置模块。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "把 boot v4 镜像烧到只支持 v3 的 bootloader，最可能的结果是？",
      options: [
        "bootloader 自动降级为 v3 启动",
        "头版本不被识别，或段偏移解析错误，内核找不到 init",
        "只丢失签名，仍能正常启动",
        "bootloader 会自动重签镜像",
      ],
      answer: 1,
      explanation:
        "头版本决定字段与段布局，bootloader 不认 v4 时无法正确解析 kernel、ramdisk 与签名段，通常停在启动早期。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "vendor_boot 的 ramdisk table 里，platform 类型 fragment 的用途是？",
      options: [
        "只在 recovery 启动时加载",
        "包含平台启动所需的基础内容，正常启动也应加载",
        "存放用户数据与 OTA 包",
        "只在解锁 bootloader 后加载",
      ],
      answer: 1,
      explanation:
        "platform fragment 承载平台相关的基础模块与脚本；recovery 类型只在 recovery 路径加载，dlkm 类型可能留给后置分区。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "androidboot.hardware 缺失时，最直接的影响是？",
      options: [
        "内核立即 panic",
        "init 找不到匹配的 fstab 与 ueventd.rc，回退默认或启动失败",
        "设备无法充电",
        "dm-verity 自动关闭",
      ],
      answer: 1,
      explanation:
        "init 用该键拼出 fstab.<hardware> 与 ueventd.<hardware>.rc 的文件名；缺失时不会崩溃，但可能挂载失败或使用错误规则。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "DTBO 应用了错误槽位，最典型的表现是？",
      options: [
        "编译阶段直接报错",
        "设备树节点缺失或属性不对，驱动静默不 probe",
        "内核版本号不匹配",
        "vbmeta 拒绝启动",
      ],
      answer: 1,
      explanation:
        "overlay 不匹配通常不会让内核拒绝启动，只会让目标节点或属性缺失，驱动按 compatible 匹配不到就静默不 probe。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "OTA 只更新了 vendor_boot，设备卡在内核启动之后、init 之前。先查什么？",
      options: [
        "清空 /data 后重启",
        "vendor_boot 头版本与 ramdisk 表是否匹配 bootloader，vbmeta 链是否重签",
        "重新刷写 GSI",
        "关闭 dm-verity 后开机",
      ],
      answer: 1,
      explanation:
        "内核已起来说明 boot 基本正常，卡在 init 前通常与 vendor ramdisk 的解析、拼接或签名有关，先核对头版本、表项与 vbmeta。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "某厂商配置在 /proc/bootconfig 里看不到，但 cmdline 有同名参数，最可能的原因是？",
      options: [
        "bootconfig 没有被打进 vendor_boot，或 bootloader 没有把它传给内核",
        "内核完全不支持 bootconfig",
        "属性服务没有启动",
        "SELinux 拒绝了 /proc/bootconfig",
      ],
      answer: 0,
      explanation:
        "bootconfig 要由打包工具放进 vendor_boot、再由 bootloader 放到通用 ramdisk 之后；任一步缺失，内核就看不到这些键。",
    },
  ],
  "boot-apex-update": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "APEX 与普通 APK 在生效方式上的关键差别是？",
      options: [
        "APK 不能签名，APEX 必须签名",
        "APEX 由 apexd 挂载为只读镜像并通过链接器命名空间暴露库",
        "APEX 只能预装在 system 分区，不能更新",
        "APEX 会被解压到 /data/app 后由 ART 加载",
      ],
      answer: 1,
      explanation:
        "APEX 不是由 PackageManager 安装的应用，而是 apexd 在开机时通过 loop 与 verity 挂载的只读镜像，库通过 linker namespace 暴露。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "bootstrap APEX 为什么必须在 early-init 激活？",
      options: [
        "为了节省开机内存",
        "后续 ueventd、servicemanager 与第二阶段 init 依赖其中的 libc、libdl，不能等 /data",
        "因为 verity 只在 early-init 可用",
        "为了防止 OTA 包被篡改",
      ],
      answer: 1,
      explanation:
        "这些基础库是后续进程动态链接的前提，而 early-init 阶段 /data 还不可用，只能使用 /system 里的预装 bootstrap 版本。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "APEX 更新包与回滚副本通常分别放在哪里？",
      options: [
        "/system/apex 与 /vendor/apex",
        "/data/apex/active 与 /data/apex/backup",
        "/apex 与 /data/app",
        "/mnt/apex 与 /cache",
      ],
      answer: 1,
      explanation:
        "更新包由 update_engine 或安装器写入 /data/apex/active，旧版本备份在 /data/apex/backup；失败时可回退到 backup 或 /system/apex。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "APEX 独立更新后，某进程 dlopen 找不到符号，最可能的原因是？",
      options: [
        "内核模块缺失",
        "APEX 提供的库与 framework 期望的 ABI 或版本不匹配",
        "SELinux 拒绝了 dlopen",
        "loop 设备数量不足",
      ],
      answer: 1,
      explanation:
        "APEX 与 framework 分开构建，版本混搭时库的符号或 ABI 可能与框架期望不一致，表现为 dlopen 失败或 JNI 注册失败。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "apexd 激活失败时，最先看哪组证据？",
      options: [
        "apex-info-list、logcat -s apexd 与 dmesg",
        "只看 SystemServer 的启动日志",
        "只看 Launcher 是否出现",
        "只看电池电量",
      ],
      answer: 0,
      explanation:
        "apex-info-list 给出激活状态与版本，apexd 日志与 dmesg 给出校验、loop、mount 的具体失败原因，是最直接的入口。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "开机卡在 wait_for_prop apexd.status activated，最合理的判断是？",
      options: [
        "/data 不可用导致 apexd 无法扫描，或某个 APEX 校验、挂载失败",
        "内核根本没有启动",
        "Zygote 预加载失败",
        "SurfaceFlinger 没有启动",
      ],
      answer: 0,
      explanation:
        "该属性由常规 apexd 在扫描并激活 /data 与 /system 的 APEX 后置位；卡住说明激活未完成，常见原因是 /data、verity 或空间问题。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "OTA 后第一次开机回滚到旧 APEX，但框架仍报新版本符号缺失，先查什么？",
      options: [
        "直接删除 /data/apex 下的所有文件",
        "回滚是否同时恢复 linker 配置与依赖服务，vbmeta 与 manifest 约束是否一致",
        "重新刷写 boot 分区",
        "清空 cache 分区",
      ],
      answer: 1,
      explanation:
        "回滚只换镜像不够，linker namespace、依赖服务与缓存可能仍是新状态；要确认这些配套状态一起恢复，符号才会对上。",
    },
  ],
  "boot-ueventd": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "关于 ueventd 的职责，哪项描述正确？",
      options: [
        "只把 uevent 转发给驱动，不参与节点创建",
        "按 ueventd.rc 创建节点、设置权限与属主、建立符号链接，并处理固件加载",
        "只负责加载内核模块",
        "只负责设置 SELinux 策略",
      ],
      answer: 1,
      explanation:
        "ueventd 把内核 uevent 变成可用的 /dev 节点，负责路径、权限、属主、符号链接、固件加载与标签恢复。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "两条规则先后设置同一节点的权限，最终结果通常是？",
      options: [
        "先匹配的规则永远优先",
        "后处理的规则覆盖权限，符号链接则累加",
        "随机选择一条",
        "只有第一条规则生效",
      ],
      answer: 1,
      explanation:
        "权限规则是覆盖式的，import 顺序决定谁后处理；符号链接是多条规则累加，不会互相覆盖。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "cold boot 超时后，最可能的现象是？",
      options: [
        "内核立即崩溃",
        "ueventd 进入事件循环，部分节点稍后由热插拔补上",
        "所有设备节点永久丢失",
        "设备无法进入 recovery",
      ],
      answer: 1,
      explanation:
        "超时不会让 ueventd 停止工作，它只是不再等 cold boot；扫描时没出现的设备，可能在驱动 probe 后通过热插拔补上。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "驱动 request_firmware 找不到固件时，通常会发生什么？",
      options: [
        "内核 panic",
        "probe 返回 -ENOENT，设备节点可能在但功能不可用",
        "内核自动重试直到成功",
        "文件系统变为只读",
      ],
      answer: 1,
      explanation:
        "固件缺失会让 probe 失败并返回错误，设备功能缺失比系统崩溃更常见；dmesg 里会有 request_firmware 的失败记录。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "节点存在、权限是 0666，应用仍收到 avc denied，先查什么？",
      options: [
        "重新刷写 boot 分区",
        "ls -lZ 的节点标签、ps -Z 的进程域，以及 avc 里的 scontext 与 tcontext",
        "直接 setenforce 0",
        "修改 fstab 的挂载参数",
      ],
      answer: 1,
      explanation:
        "SELinux 在传统权限之后检查；标签错或策略缺都会拒绝，先核对源域、目标类型与 tclass，再决定修标签还是补规则。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "某设备节点路径与预期不符，但权限看起来正常，最可能的原因是？",
      options: [
        "驱动没有 probe",
        "ueventd.rc 的 dirname 或 devname 规则写错",
        "内核版本太低",
        "SELinux 拒绝了创建",
      ],
      answer: 1,
      explanation:
        "节点被创建说明 ueventd 已处理该事件，路径不对通常是 dirname 或匹配字段写错；权限正常只是说明 mode、uid、gid 生效。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "冷启动后触摸节点缺失，dmesg 显示触摸驱动 probe 成功，优先查什么？",
      options: [
        "触摸 IC 是否损坏",
        "ueventd 是否扫到该设备、规则是否匹配、cold boot 是否超时",
        "电池电压是否正常",
        "屏幕分辨率是否配置正确",
      ],
      answer: 1,
      explanation:
        "驱动 probe 成功说明内核侧基本正常，问题更可能在 ueventd 的扫描、规则匹配或 cold boot 时序，而不是硬件本身。",
    },
  ],
  "boot-logd": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "应用调用 Log.d 后，日志到 logcat 的路径是？",
      options: [
        "直接写入 /data/log",
        "liblog 写 /dev/socket/logdw，logd 放入缓冲，logcat 从 logdr 读取",
        "通过内核 printk 转发",
        "通过 syslog 守护进程落盘",
      ],
      answer: 1,
      explanation:
        "写端通过 logdw 数据报进入 logd，logd 按 log id 放入环形缓冲，logcat 通过 logdr 连接读取。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "main 缓冲被高频日志写满时，crash 缓冲通常会怎样？",
      options: [
        "一起被清空",
        "保持独立容量，通常不受影响",
        "自动扩容到与 main 相同",
        "logd 会退出并重启",
      ],
      answer: 1,
      explanation:
        "各 log id 有独立缓冲与读写指针，一个缓冲被覆盖不会挤掉另一个；这正是分缓冲的意义。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "日志里出现 chatty 与 expired N lines，说明什么？",
      options: [
        "日志被加密",
        "同 tag 重复过多，logd 折叠了中间行",
        "缓冲已满，logd 已退出",
        "SELinux 拒绝了写端",
      ],
      answer: 1,
      explanation:
        "chatty 是 logd 的限流机制，重复日志被折叠成首尾与计数，不是日志损坏，也不代表 logd 停止工作。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "开机阶段时间线应该从哪个缓冲读？",
      options: ["main", "events", "crash", "kernel"],
      answer: 1,
      explanation:
        "boot_progress_* 是 EventLog 写入 events 缓冲的结构化事件，带 uptime 时间戳，不在 main 的文本日志里。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "logd 启动之前的内核消息在哪里？",
      options: ["logcat main", "dmesg 或 pstore", "events 缓冲", "crash 缓冲"],
      answer: 1,
      explanation:
        "logd 起来后才通过 /dev/kmsg 把内核消息读入 kernel 缓冲；更早的部分只能从 dmesg、串口或 pstore 取。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "logcat -g 显示 main 已用接近上限、events 很少，最合理的动作是？",
      options: [
        "清空 events 缓冲",
        "调大 main 或降低高频 tag 的日志量，而不是只重启 logd",
        "关闭 SELinux",
        "直接重刷系统",
      ],
      answer: 1,
      explanation:
        "main 容量不足会覆盖旧日志，调大缓冲或降低写入量才能保住现场；重启 logd 会直接丢失内存中的日志。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "复现死循环时关键日志缺了一段，但能看到 expired，优先怎么处理？",
      options: [
        "认定 logd 损坏并重刷",
        "降低该 tag 的重复量，或改用 events 的结构化事件，再复现",
        "关闭 chatty 限流并保持高频输出",
        "提高 CPU 频率",
      ],
      answer: 1,
      explanation:
        "expired 说明日志被限流折叠；降低重复量或改用结构化事件能绕开折叠，同时保留死循环的关键信息。",
    },
  ],
  "boot-bootstat": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "bootstat 记录事件时使用的时间基准是？",
      options: ["墙钟时间", "系统 uptime", "RTC 时间", "CPU 周期数"],
      answer: 1,
      explanation:
        "bootstat 记录事件发生时的 uptime 秒数，避免时区、对时与 RTC 漂移的噪声，跨设备比较更稳定。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "ro.boottime.<service> 的值有什么特点？",
      options: [
        "毫秒单位，每次重启都更新",
        "纳秒单位，只在服务首次进入 running 时写入",
        "秒单位，开机完成后统一写入",
        "由应用进程自己写入",
      ],
      answer: 1,
      explanation:
        "init 在服务首次 running 时写入 boot_clock 的纳秒值，属性只写一次，后续重启不会覆盖。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "sys.logbootcomplete 的作用是？",
      options: [
        "控制 logd 是否启动",
        "区分硬重启与软重启，避免软重启污染 bootstat 统计",
        "控制开机动画是否播放",
        "控制 dm-verity 是否启用",
      ],
      answer: 1,
      explanation:
        "软重启不会重置 uptime；该属性在 on boot 置 1、zygote stopping 时置 0，只有硬重启后的 boot_completed 才记录。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "boot_progress_pms_start 到 pms_ready 明显变长，说明？",
      options: [
        "内核启动变慢",
        "包扫描阶段变慢",
        "桌面首帧变慢",
        "bootloader 校验变慢",
      ],
      answer: 1,
      explanation:
        "这两个事件之间覆盖 PackageManagerService 的扫描与初始化，增量变大说明问题在该阶段，而不是内核或桌面。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "比较两次开机时间时，最可靠的做法是？",
      options: [
        "各取一次开机时间直接比较",
        "同机型、同版本多次开机，比较中位数、分位数与阶段增量",
        "只看 boot_completed 的绝对值",
        "把首次开机与稳定态混在一起取平均",
      ],
      answer: 1,
      explanation:
        "单次数据受环境影响大，首次开机与稳定态的可比性也不同；多次采样看分布与阶段增量才可靠。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "OTA 后第一次开机比平时慢 20 秒，最合理的解释是？",
      options: [
        "硬件已经损坏",
        "首次开机包含 dexopt、快照合并等一次性工作，应与稳定态分开统计",
        "bootstat 记录坏了",
        "内核不支持该设备",
      ],
      answer: 1,
      explanation:
        "OTA 后的首次开机有额外的一次性工作，不能与稳定态直接比较；要单独分组，避免把一次性成本当成性能回归。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "某优化后总开机时长下降，但 enable_screen 到 boot_complete 变长，说明？",
      options: [
        "优化完全无效",
        "耗时被挪到桌面首帧阶段，需要确认用户体验是否真的改善",
        "统计一定出错",
        "内核发生了回滚",
      ],
      answer: 1,
      explanation:
        "总时长下降不代表每一段都变快；如果桌面首帧阶段变长，用户可能仍然觉得慢，要结合首帧与可交互时间判断。",
    },
  ],
};

export const FRAMEWORK_PLUS2_BOOT_B_CAPSTONES = {
  "boot-first-stage-mount": {
    title: "场景：OTA 后卡在开机动画之前",
    scenario:
      "一次 OTA 后设备停在品牌动画之前，adb 还能连上。kmsg 显示 system 挂载失败，dmctl 里没有 system 的映射，lpdump 显示 super 里 system 的大小与镜像头声明不一致；合并分区表时，fstab 里 system 条目的 logical 标记被误删，vbmeta 却是按新镜像重新签过的。请判断问题出在信任链、分区映射还是文件系统，并给出修复与验证顺序。",
    questions: [
      {
        q: "system 挂载失败且 dmctl 无映射，最直接的原因是？",
        options: [
          "AVB 签名被篡改，bootloader 拒绝启动",
          "fstab 缺少 logical 标记，fs_mgr 没有建立 dm-linear 映射",
          "SELinux 拒绝了 mount 系统调用",
          "/data 未解密导致 system 无法挂载",
        ],
        answer: 1,
        explanation:
          "dmctl 没有 system 映射说明逻辑设备根本没建立；logical 标记缺失时 fs_mgr 会按物理分区查找，挂载在更早一步就失败。",
      },
      {
        q: "修复时最合理的动作组合是？",
        options: [
          "只补回 logical 标记，其他不动",
          "补回 logical 标记，核对 super 元数据与镜像大小，必要时 resize 并重签 vbmeta",
          "关闭 dm-verity 后直接开机",
          "清空 /data 再重新 OTA",
        ],
        answer: 1,
        explanation:
          "logical 只是入口，大小不一致还要修 super 元数据；改动分区后 vbmeta 的摘要与 hashtree 也必须同步更新，否则会换成 verity 失败。",
      },
      {
        q: "修复后如何确认真的恢复，而不是把问题推迟？",
        options: [
          "看到开机动画出现就算成功",
          "检查 /proc/mounts 的 system、dmctl 的映射、dmesg 无 verity 错误，并确认 boot_completed 与桌面首帧",
          "只对比开机总时长",
          "把 SELinux 设为 permissive 观察一天",
        ],
        answer: 1,
        explanation:
          "挂载、映射、校验三层都要通过，且系统真正走到 boot_completed 与可交互桌面，才能排除只是把失败点往后挪。",
      },
    ],
  },
  "boot-vendor-boot": {
    title: "场景：新板 bring-up 停在 init 之前",
    scenario:
      "新硬件 bring-up 时，内核已经打印启动日志，但始终看不到 init 的用户态输出。镜像用 vendor_boot v4 打包，bootloader 只支持 v3；vendor ramdisk 的 platform fragment 没有被选中，bootconfig 里也缺少 androidboot.hardware。团队已经确认内核与 DTB 能匹配，串口能看到内核解压完成。请判断问题出在镜像格式、ramdisk 选择还是配置传递。",
    questions: [
      {
        q: "内核已启动但进不了 init，最先应该核对什么？",
        options: [
          "电池电量与充电状态",
          "vendor_boot 头版本是否被 bootloader 支持，ramdisk 是否被正确拼接",
          "应用是否安装完整",
          "/data 是否已经格式化",
        ],
        answer: 1,
        explanation:
          "内核能起来说明 boot 基本正常；init 之前依赖 vendor ramdisk 的解析与拼接，头版本不匹配或段偏移错会直接停在这一步。",
      },
      {
        q: "platform fragment 没被选中，最可能的原因？",
        options: [
          "模块文件太大",
          "bootloader 按类型或 board_id 选择 fragment，打包时类型或硬件标识不匹配",
          "SELinux 拒绝了 insmod",
          "内核没有开启模块支持",
        ],
        answer: 1,
        explanation:
          "v4 的 ramdisk table 带类型与 board_id，bootloader 按硬件选择；类型标错或 board_id 不匹配时，镜像里有内容也不会被加载。",
      },
      {
        q: "验证修复是否完整，应该看哪组证据？",
        options: [
          "只看串口有没有打印 init",
          "/proc/bootconfig 的键、dmesg 的模块加载顺序、init 服务状态与第一帧",
          "只看 fastboot flash 是否成功",
          "只看 vbmeta 的签名算法",
        ],
        answer: 1,
        explanation:
          "配置、模块、init 与显示四条链都要通；只看 init 打印可能漏掉后续因配置缺失导致的功能异常。",
      },
    ],
  },
  "boot-apex-update": {
    title: "场景：Mainline 更新后卡在 apexd",
    scenario:
      "一次 Mainline 更新后设备反复停在开机动画，apexd.status 长时间不是 activated。logcat 里 apexd 报某个 APEX 的 dm-verity 校验失败，/data 剩余空间不足 1GB，dmctl 里还能看到大量 loop 设备。更新包已经写入 /data/apex/active，/system/apex 里的预装版本仍然完整。请判断是镜像损坏、空间不足还是激活顺序问题，并给出恢复路径。",
    questions: [
      {
        q: "apexd.status 卡住且 logcat 有 verity 失败，最可能的组合原因是？",
        options: [
          "内核没有启动",
          "更新后的 APEX 镜像校验失败，叠加 /data 空间与 loop 设备不足，激活无法完成",
          "Zygote 预加载失败",
          "SystemUI 崩溃",
        ],
        answer: 1,
        explanation:
          "verity 失败直接阻止挂载，空间与 loop 不足会让重试与其他 APEX 的激活也失败，三者叠加导致状态一直不就绪。",
      },
      {
        q: "最稳妥的恢复动作是？",
        options: [
          "删除 /data/apex/active 里的所有文件后重启",
          "回滚到 backup 或 /system 预装版本，清理 decompressed 与 ota_reserved 空间，再确认 vbmeta 与 manifest 约束",
          "关闭 dm-verity 后继续使用新版本",
          "清空 /data 后重新 OTA",
        ],
        answer: 1,
        explanation:
          "回滚走 apexd 的既有路径，能同时恢复版本与状态；清理空间与 loop 是让激活重新可行的前提，直接删文件会留下不一致状态。",
      },
      {
        q: "恢复后如何确认不是暂时掩盖？",
        options: [
          "看到桌面出现即可",
          "多次重启后 apex-info-list 版本稳定、apexd.status 为 activated、无 verity 错误且 /data 余量正常",
          "只看一次 logcat 没有报错",
          "把 SELinux 设为 permissive",
        ],
        answer: 1,
        explanation:
          "激活是每次开机都要走的过程，只有多次重启都稳定、版本与状态一致，才能确认回滚与空间问题都解决。",
      },
    ],
  },
  "boot-ueventd": {
    title: "场景：新硬件触摸无反应",
    scenario:
      "新项目触摸屏无反应。dmesg 显示触摸驱动 probe 成功，但 /dev/input 下没有对应的 event 节点；ueventd 日志里有一条 cold boot 超时告警，vendor 的 ueventd.rc 在 import 顺序上晚于 system，把 input 子系统的 dirname 覆盖成了 /dev。应用按 /dev/input/event* 打开设备，始终拿到 ENOENT。请判断问题在驱动、规则还是 cold boot 时序。",
    questions: [
      {
        q: "驱动 probe 成功但没有节点，最可能的原因是？",
        options: [
          "触摸 IC 损坏",
          "ueventd 的规则或 cold boot 时序导致节点没有按预期创建",
          "内核没有 input 子系统",
          "应用没有触摸权限",
        ],
        answer: 1,
        explanation:
          "probe 成功说明内核侧设备已就绪；节点缺失通常出在 ueventd 的扫描、规则匹配或目录设置，而不是驱动本身。",
      },
      {
        q: "vendor 规则把 dirname 覆盖成 /dev，最合理的修复是？",
        options: [
          "删除 vendor 的 ueventd.rc",
          "修正 input 规则的 dirname 与 import 顺序，确保节点落在 /dev/input 且权限、标签正确",
          "把应用改成从 /dev 打开设备",
          "关闭 SELinux",
        ],
        answer: 1,
        explanation:
          "覆盖本身不一定错，错在覆盖成了错误目录；修正 dirname 并理顺顺序，才能让节点路径、权限与标签同时正确。",
      },
      {
        q: "验证时除了看节点，还应该确认什么？",
        options: [
          "只看 ls /dev/input 是否有文件",
          "ls -lZ 的权限与标签、getevent 能否读到事件、冷启动与热插拔两条路径",
          "只看 dmesg 是否有 probe 日志",
          "只看应用是否崩溃",
        ],
        answer: 1,
        explanation:
          "节点存在只是第一步，权限、SELinux 标签与实际事件流都要通；冷启动与热插拔的时序不同，两条都要验证。",
      },
    ],
  },
  "boot-logd": {
    title: "场景：开机偶发失败，关键日志缺十秒",
    scenario:
      "设备偶发开机失败，复现率约百分之三。抓到的 logcat main 里，system_server 启动前后的十秒完全缺失；events 缓冲显示 boot_progress 停在 pms_ready，crash 缓冲里有一条 system_server 的 tombstone；/data 剩余空间不足，logpersist 曾报写入失败。团队里有人认为是 logd 坏了，也有人认为是 PMS 卡死。请判断该看哪些缓冲、日志为何缺失。",
    questions: [
      {
        q: "要判断卡在哪一段，最该先看哪个缓冲？",
        options: ["main", "events 与 crash", "kernel", "stats"],
        answer: 1,
        explanation:
          "events 的 boot_progress 给出阶段时间线，crash 的 tombstone 给出 system_server 的崩溃现场；main 缺失时不能只盯 main。",
      },
      {
        q: "main 里缺失十秒，最可能的解释是？",
        options: [
          "logd 被卸载了",
          "高频日志触发 chatty 折叠，或缓冲被覆盖，也可能是 logpersist 因空间不足写入失败",
          "内核禁止了 logd 写入",
          "SELinux 关闭了日志",
        ],
        answer: 1,
        explanation:
          "内存缓冲会覆盖，chatty 会折叠，持久化又依赖 /data 空间；三者都能造成「看起来缺了一段」，不一定是 logd 停止。",
      },
      {
        q: "修复与验证的组合，哪项最合理？",
        options: [
          "清空所有日志后重启",
          "清理 /data 空间、调整缓冲与限流策略，复现时同时抓 events、crash 与 pstore，确认时间线连续",
          "把 logd 改成 oneshot",
          "关闭 chatty 并无限提高日志级别",
        ],
        answer: 1,
        explanation:
          "先保证有空间可写，再让关键事件走结构化缓冲；复现时多源对齐，才能确认缺失是限流、覆盖还是持久化失败。",
      },
    ],
  },
  "boot-bootstat": {
    title: "场景：两次 OTA 后开机慢了十秒",
    scenario:
      "同一机型两次 OTA 后，开机时间从 18 秒涨到 28 秒。bootstat 显示 boot_complete 明显后移，ro.boottime.zygote 变化不大，boot_progress_pms_start 到 pms_ready 增加了 6 秒，enable_screen 到 boot_complete 只增加了 1 秒；OTA 后第一次开机比稳定态又慢 9 秒。团队已经优化过 Launcher，收益很小。请判断增量主要在哪一段，以及该如何统计与验证。",
    questions: [
      {
        q: "根据事件增量，主要变慢的阶段是？",
        options: [
          "bootloader 与内核",
          "PackageManagerService 的包扫描与初始化",
          "桌面首帧",
          "Zygote 预加载",
        ],
        answer: 1,
        explanation:
          "ro.boottime.zygote 变化不大、pms_start 到 pms_ready 增加 6 秒，增量集中在 PMS 阶段；桌面阶段只增加 1 秒。",
      },
      {
        q: "OTA 后第一次开机额外慢 9 秒，应该怎么处理？",
        options: [
          "把它算进稳定态平均值",
          "单独分组，视为 dexopt、快照合并等一次性成本，不与稳定态混算",
          "直接判定为硬件故障",
          "只看这一次的数据",
        ],
        answer: 1,
        explanation:
          "首次开机包含一次性工作，和稳定态不可比；混在一起会拉高平均值，也会掩盖真正的稳定态回归。",
      },
      {
        q: "验证优化是否有效，最可靠的指标组合是？",
        options: [
          "一次开机的总时长",
          "同机型同版本多次开机的 pms 阶段增量、总时长的中位数与 90 分位，并区分首次与稳定态",
          "只看 Launcher 的启动日志",
          "只看电池消耗",
        ],
        answer: 1,
        explanation:
          "阶段增量能定位问题，分位数能排除单次抖动，首次与稳定态分组能避免一次性成本干扰，三者组合才可靠。",
      },
    ],
  },
};
