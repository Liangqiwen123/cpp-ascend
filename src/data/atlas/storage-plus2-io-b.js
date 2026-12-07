// Native Atlas · IO 与文件 · 进阶 6 章（第 2 辑 · B）
// 叙述约定：先讲机制，再讲代价，最后给失败形态与测量手段。
// 与同批 A 辑的分工：A 写内核 IO 路径与文件系统语义，本辑只写 Android 存储 API
// 与容器格式的深水区，不重复 page cache、mmap、原子写与分区存储的基础结论。
// 结构约定：每个主题 5 个 keyPoints、12 个 section（4 个 h 标题）、6 个面试问、
// 3 道选择题；检查项 7 个（5 个知识点加 2 个综合），chapter 指向该主题第几个 h（0 基）。

export const STORAGE_PLUS2_IO_B_TOPICS = [
  {
    id: "io-saf",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "SAF 授权账本：配额、树遍历与失效对账",
    subtitle: "URI 是能力凭据，不是路径；凭据要记账，也要对账。",
    minutes: 42,
    difficulty: 3,
    tags: ["SAF", "persistable-uri", "DocumentsContract", "virtual-document", "uri-grant"],
    keyPoints: [
      "持久授权按 URI 计数，单应用上限 128 条，超限抛 SecurityException 而不是淘汰旧记录",
      "树授权一条覆盖整棵子树，逐个选文件才会快速吃满配额，批量场景应引导用户选目录",
      "DocumentFile 每读一个子项都是一次跨进程 query，列目录应改成一页一次投影查询",
      "能力要按 COLUMN_FLAGS 逐项判断，虚文档没有本地字节，打开可能触发网络下载",
      "授权会因清数据、换包名、换机恢复或提供商回收而失效，启动时必须与系统列表对账",
    ],
    sections: [
      {
        type: "h",
        text: "授权是凭据，按条记账",
      },
      {
        type: "p",
        text: "SAF 交给调用方的不是一条文件路径，而是一条 content:// URI 加上系统服务里的一条授权记录：哪个包、对哪个 URI、可读还是可写、由谁授予、什么时候会被回收。ACTION_OPEN_DOCUMENT 默认只在当前任务内有效，进程被杀或任务结束就消失；要跨重启，Intent 必须带 FLAG_GRANT_PERSISTABLE_URI_PERMISSION，并在结果回调里对每个 URI 调用 takePersistableUriPermission。两步缺任何一步，下次启动打开同一个 URI 都会得到 SecurityException，而不是没有权限这种更好懂的错误。授权存在系统侧而不是应用沙箱里，清数据、卸载重装都会让记录消失，而应用数据库里的 URI 字符串还在，于是形成列表有记录、点开就崩的经典错位。更麻烦的是这类失效往往集中在发版之后，看起来像新版本引入的回归，实际是旧授权在新包身份下整体作废。排查时先看包名与签名是否变过，再看系统的持久授权列表里还剩几条，比逐条点开文件快得多，也能避免把系统行为误判成自己的缺陷。",
      },
      {
        type: "p",
        text: "计数单位常被误解：授予一棵树只占一条，逐个选文件则一条一个。批量导入一千张图时让用户选目录，配额消耗是一；循环调 ACTION_OPEN_DOCUMENT，几十次就逼近上限，第一百二十九次直接抛异常。释放时读与写两个 flag 要一起传，只传一个会留下另一半权限，之后写操作仍然成功，排查时极难想到。更隐蔽的是授权与包身份绑定：改 applicationId 做渠道、换签名重装、把数据迁移到新包名，系统侧记录都对不上，本地存下的 URI 全部作废。备份恢复同样不搬授权，换机后必须让用户重新选目录，而不是静默失败；这条路径在测试里几乎不会被覆盖，却是客诉的高发区。工程上把这套规则收进一个授权仓库：申请、记账、淘汰、对账各一个入口，业务层只能通过它拿 URI，避免各处散落的 take 调用各自为政。",
      },
      {
        type: "table",
        headers: ["入口", "授权对象", "能否持久化", "配额与陷阱"],
        rows: [
          ["ACTION_OPEN_DOCUMENT", "单个文档", "能，需带 flag", "每个文件一条，多选很快吃满"],
          ["ACTION_OPEN_DOCUMENT_TREE", "整棵子树", "能", "一条覆盖全部，批量场景最优"],
          ["ACTION_CREATE_DOCUMENT", "新建文档", "能", "同名文件会被提供商自动改名"],
          ["ACTION_GET_CONTENT", "临时副本", "不能", "拿到的 URI 重启即失效"],
          ["多选模式", "每个 URI 各一条", "能", "超过 128 个直接抛异常"],
        ],
      },
      {
        type: "h",
        text: "一次目录遍历有多少次 IPC",
      },
      {
        type: "p",
        text: "DocumentFile 把树包装成 File 的样子，代价却完全不同：listFiles 先查一次子项列表，再为每个 child 发一次 query 拿名称、大小、MIME 与 flags。一个两千项的目录就是两千零一次 Binder 往返，每次结果都要塞进 CursorWindow，默认窗口只有 2MB，列一多还得分批取，取不完游标会回退重查。替代是用 buildChildDocumentsUriUsingTree 拼出 children URI，一次 query 投影出需要的列，本地组装；页大小按屏幕能显示的数量取，滚到底再取下一页。列目录的语义应该是一次查询，而不是一次深度优先遍历，后者的复杂度是子项数乘以往返成本，目录越深越接近不可用。游标取到窗口边界时还会发生一次隐式重查，日志里看到的 query 次数往往比代码里的循环次数更多；真实需要递归统计大小时，应该只统计当前层并给出明确的进度上限。这类查询也没有事务保证，遍历期间目录变化会让结果集少项或多项，展示时按 document_id 去重即可，不要为此重试整层。",
      },
      {
        type: "code",
        title: "一页一次查询，document_id 才是主键",
        language: "kotlin",
        code: 'val tree = Uri.parse(savedTreeUri)\nval rootId = DocumentsContract.getTreeDocumentId(tree)\nval children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, rootId)\n\nval projection = arrayOf(\n    DocumentsContract.Document.COLUMN_DOCUMENT_ID,\n    DocumentsContract.Document.COLUMN_DISPLAY_NAME,\n    DocumentsContract.Document.COLUMN_MIME_TYPE,\n    DocumentsContract.Document.COLUMN_SIZE,\n    DocumentsContract.Document.COLUMN_FLAGS,\n)\n\nresolver.query(children, projection, null, null, null)?.use { cursor ->\n    while (cursor.moveToNext()) {\n        val id = cursor.getString(0)\n        val flags = cursor.getInt(4)\n        // store the document_id, build the URI on demand\n        val docUri = DocumentsContract.buildDocumentUriUsingTree(tree, id)\n        val canRename = flags and DocumentsContract.Document.FLAG_SUPPORTS_RENAME != 0\n    }\n}',
      },
      {
        type: "h",
        text: "失效分类与启动对账",
      },
      {
        type: "p",
        text: "失败要分三类：SecurityException 说明授权没了，应该引导重选；FileNotFoundException 说明文档被删、被移走或云盘离线，应该刷新列表；IllegalArgumentException 多半是 URI 与这棵树不匹配，是拼 URI 的代码错了。三类都弹请重新授权，真正的缺陷就永远藏在客诉里。启动时做一次对账：枚举 persistedUriPermissions，与本地表求交集，缺的条目标记失效而不是删除，让用户看到需要重新选择，而不是列表突然变空。对账结果同时上报，才能发现某个渠道包在升级后大面积掉授权；连续出现 SecurityException 时停止自动重试，转成一次显式的重新选择，并把提供商包名与 authority 带进日志。用户侧文案也要区分：授权失效说重新选择，文档不存在说刷新，参数错误则不该出现在用户面前，它是缺陷信号而不是业务分支。对账还要幂等，重复执行不能把用户刚恢复的记录再次标灰，否则重新选择会看起来毫无效果。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要在拿到结果的瞬间假设已经持久化",
        text: "takePersistableUriPermission 本身也会抛异常，配额满、flag 没带、URI 属于别的用户都会失败。它必须紧跟在结果回调里执行，并把失败当成业务分支上报，而不是包一层空 catch 当作成功。",
      },
      {
        type: "h",
        text: "虚文档、容量与测量",
      },
      {
        type: "p",
        text: "云盘与压缩包提供的是虚文档：条目有名字有大小，但没有本地字节，openFileDescriptor 可能触发一次网络下载，几十秒都有可能，必须放后台并支持取消，否则用户以为应用卡死。能力也不能假设，flags 里没有 SUPPORTS_WRITE 就不该给编辑入口，没有 SUPPORTS_RENAME 就别画重命名按钮。测量上按提供商聚合三件事：一次 query 的耗时、单次遍历的 IPC 次数、失败类型分布；连续出现异常时先看是不是同一家提供商崩了，而不是先怀疑自己的代码。容量规划也要按 128 条估算，一次批量导入如果会新增几十条授权，就该在设计阶段改成选目录，而不是等线上撞墙再回滚。最后给授权条数做一条监控曲线，它比打开失败率更早预示配额问题，因为失败往往发生在配额用满之后很久才被用户触发。",
      },
    ],
    interview: [
      {
        q: "ACTION_GET_CONTENT 返回的 URI 为什么不能持久化？",
        a: "它的语义是「给我一份内容副本」，Intent 里本来就不带可持久化的授权 flag，调用 takePersistableUriPermission 会直接失败。设计上它面向一次性使用，比如选一张图上传。要长期访问必须换成 ACTION_OPEN_DOCUMENT 或 ACTION_OPEN_DOCUMENT_TREE，并在拿到结果时立刻持久化。",
        level: "高频",
      },
      {
        q: "128 条上限在工程上怎么设计才不撞？",
        a: "让用户选目录而不是反复选文件，树授权一条覆盖整棵子树。业务上按场景分组，每组只保留少量根 URI，其余用 document_id 定位。授权表做 LRU，淘汰时调用 releasePersistableUriPermission，读与写两个 flag 一起传。启动时用 persistedUriPermissions 与本地表对账，把已被系统回收的条目清掉。",
        level: "高频",
      },
      {
        q: "DocumentFile 遍历为什么慢，替代方案是什么？",
        a: "listFiles 拿到子项列表后，每个 child 还要再 query 一次拿元数据，N 个文件就是 N 加一次 Binder 往返，每次都要序列化 CursorWindow。替代是用 buildChildDocumentsUriUsingTree 一次查回所有需要的列，再本地组装。必须递归时按页查询并缓存 document_id，避免重复打开同一层。",
        level: "进阶",
      },
      {
        q: "重命名之后，缓存的 URI 为什么会失效？",
        a: "renameDocument 返回新的 document_id，URI 由树与 document_id 拼成，旧 id 自然指向不存在的文档。正确做法是把 document_id 作为本地主键，URI 在展示时现拼，改名成功后立刻用返回值更新。若列表里存的是完整 URI，改名后会出现能显示名称、点开却 FileNotFoundException 的怪状。",
        level: "进阶",
      },
      {
        q: "设计一个跨重启可用的「最近文件」，要考虑什么？",
        a: "每条记录存树 URI、document_id、显示名、MIME、大小与最近访问时间，不存绝对路径。启动时校验树 URI 是否仍在持久授权列表里，不在就标灰并提示重选。点开时用 document_id 现拼 URI，分别捕获 SecurityException 与 FileNotFoundException。列表长度受 128 条配额约束，超过要 LRU。",
        level: "系统",
      },
      {
        q: "换机恢复备份后「最近文件」整片失效，怎么处理和预防？",
        a: "授权记录存在系统侧而不是应用数据里，备份不会带走，所以恢复后必须重新引导选择。预防上把授权状态与业务数据解耦：列表照常展示元数据，打开时再校验授权，失败进入重新关联目录的流程，按文件名与大小做一次匹配，把新 document_id 写回旧记录，用户不必逐条重选。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "授予一棵目录树的持久权限，在配额里占几条？",
        options: [
          "按树里文件数计算",
          "一条，覆盖整棵子树",
          "两条，读与写各一条",
          "按目录层级计算",
        ],
        answer: 1,
        explanation: "树 URI 是一条授权记录，覆盖它下面的所有文档，包括之后新建的。逐个文件授权才会快速吃满 128 条上限。",
      },
      {
        q: "用 children URI 一次查询，相比 DocumentFile.listFiles 省掉的是什么？",
        options: [
          "省掉每个子项各一次跨进程 query",
          "省掉读取文件内容的 IO",
          "省掉权限申请",
          "省掉缩略图解码",
        ],
        answer: 0,
        explanation: "两者都要走一次列表查询，差别在于 DocumentFile 还会为每个子项再查一次元数据。省下的是 Binder 往返次数，不是文件内容读取。",
      },
      {
        q: "打开一个云盘条目时卡住数十秒，最可能的原因是？",
        options: [
          "document_id 拼错了",
          "openFileDescriptor 触发了网络下载",
          "CursorWindow 太小",
          "树 URI 被系统回收",
        ],
        answer: 1,
        explanation: "虚文档没有本地字节，打开文件描述符会触发提供商拉取内容。这类操作必须放后台并支持取消，不能放在主线程。",
      },
    ],
  },
  {
    id: "io-mediastore",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "MediaStore 索引表：批量写入、可见性与卷",
    subtitle: "集合是索引不是目录，插进去的每一行都要自己收尾。",
    minutes: 40,
    difficulty: 3,
    tags: ["MediaStore", "bulkInsert", "IS_PENDING", "MediaProvider", "trash"],
    keyPoints: [
      "集合由 MIME 与 RELATIVE_PATH 共同决定，MIME 写错会让记录落进 Files，相册不可见",
      "bulkInsert 不保证事务，失败要按返回的 URI 逐条 delete，否则留下零字节占位行",
      "IS_PENDING 加 DATE_EXPIRES 配合，进程被杀后系统才能回收没有转正的行",
      "分页要把 limit 与 sort 下推并加唯一 ID 次序键，只按时间排序会重复或漏项",
      "Android 11 起改删他人媒体要走 createWriteRequest 或 createTrashRequest，直接写会抛可恢复异常",
    ],
    sections: [
      {
        type: "h",
        text: "一条记录落到哪张表",
      },
      {
        type: "p",
        text: "MediaStore 是建立在 SQLite 上的内容提供商，Images、Video、Audio、Downloads、Files 各自一张表，外面再套一层 FUSE 视图给别的应用看。一条记录进哪个集合，由 MIME 与 RELATIVE_PATH 共同决定：往 Pictures 插一条 application/octet-stream，它会进 Files，相册里永远不出现；反过来往 Download 插 image/jpeg，反而能在 Images 里找到。文件名冲突时提供商会自动加后缀，最终名字要按返回的 URI 反查，不能拿自己传进去的名字当结果。路径只是建议，非法的相对路径会被拒绝，越界写入直接抛异常；插入时给的 SIZE 也只是提示，真实大小以写入后的统计为准，拿它做进度条会跳变。同一个文件重复插两次是两条独立记录，提供商不会替你去重，去重只能靠自己生成的标记。扫描器与提供商是两套逻辑，扫描器只负责发现文件，集合归属仍由提供商按列决定，两者不一致时以 query 结果为准，不要拿文件系统里看到的目录去推断集合。",
      },
      {
        type: "p",
        text: "卷也要显式给，external_primary 之外还有 SD 卡卷与云端卷，id 只在卷内唯一，拼错卷会打开另一个文件，而文件名看起来完全一样。写 DATE_TAKEN 要用毫秒，写成秒照片会排到 1970 年；DATE_ADDED 是入库时间，两者相差几年很正常，展示按拍摄时间、增量同步按入库时间。Android 10 起 DATA 列不再是契约，路径只用于日志和调试，真正的读写都要回到 URI 与文件描述符。IS_TRASHED 与 DATE_TRASHED 让删除变成可撤销，系统大约三十天后清空回收站；想立刻释放空间要再调一次彻底删除。OWNER_PACKAGE_NAME 标识创建者，它决定了后续能不能直接改，也是排查为什么改不了这张图的第一手信息。DATE_TAKEN 里的时区信息往往缺失，跨时区旅行拍的照片会整体偏移几小时，按天分组时看起来像另一天。这个问题没有完美解，展示时按设备时区、同步时按 UTC，并把选用的规则写进接口文档，否则同一个用户在两个城市会看到两套排序。",
      },
      {
        type: "table",
        headers: ["集合", "典型路径", "MIME 示例", "说明"],
        rows: [
          ["Images", "Pictures、DCIM", "image/jpeg", "相册按 DATE_TAKEN 排序"],
          ["Video", "Movies、DCIM", "video/mp4", "缩略图由提供商生成"],
          ["Audio", "Music、Ringtones", "audio/mpeg", "铃声是独立集合"],
          ["Downloads", "Download", "任意", "文档类走这里"],
          ["Files", "任意", "任意", "不参与媒体扫描"],
        ],
      },
      {
        type: "h",
        text: "批量写入与失败补偿",
      },
      {
        type: "p",
        text: "单条写入三步：insert 一行 IS_PENDING 为 1 的占位，openOutputStream 写字节，update 把标记清零。批量就是 bulkInsert 一次插 N 行再逐条写内容，但 API 不承诺事务，有的实现中途失败会留下前几行，所以必须自己记成功列表并按 URI 逐条删。values 里每行的列集合要一致，缺列会被填默认值，之后的 update 可能把已有值覆盖成空；批量大小控制在每批五十到一百行，Binder 事务有上限，失败影响面也小。转正前不要发扫描广播，扫描器会按记录状态决定是否收录，抢在前面只会做无用功。进程被杀时 IS_PENDING 行会留在库里，DATE_EXPIRES 让系统在超时后自动清理，取当前时间加一天比较稳妥。回滚本身也可能失败，删除要放在 finally 里并单独打点，别让清理时的异常盖掉原始错误，否则日志里只剩下删除失败，真正的原因反而丢了。",
      },
      {
        type: "code",
        title: "占位、写内容、转正，失败逐条回滚",
        language: "kotlin",
        code: 'val collection = MediaStore.Images.Media\n    .getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY)\nval values = ContentValues().apply {\n    put(MediaStore.MediaColumns.DISPLAY_NAME, name)\n    put(MediaStore.MediaColumns.MIME_TYPE, "image/jpeg")\n    put(MediaStore.MediaColumns.RELATIVE_PATH, "Pictures/Import")\n    put(MediaStore.MediaColumns.IS_PENDING, 1)\n}\nval uri = resolver.insert(collection, values)\n    ?: throw IOException("insert failed")\ntry {\n    resolver.openOutputStream(uri)?.use { out -> out.write(bytes) }\n        ?: throw IOException("openOutputStream failed")\n    val done = ContentValues().apply {\n        put(MediaStore.MediaColumns.IS_PENDING, 0)\n    }\n    resolver.update(uri, done, null, null)\n} catch (e: Exception) {\n    runCatching { resolver.delete(uri, null, null) }\n    throw e\n}',
      },
      {
        type: "h",
        text: "查询下推与索引可见性",
      },
      {
        type: "p",
        text: "query 的 Bundle 支持 limit、offset 与排序下推，但提供商是否支持要看版本，旧实现会忽略参数并返回全量，所以要用返回行数做防御。排序必须稳定：只按 DATE_ADDED 降序时，同一秒入库的几行顺序不定，翻页会重复或漏，加 ID 做次级键，或者用上一页最后的 ID 做游标。selection 里别用函数包列，索引会失效；投影只取需要的列，缩略图走 loadThumbnail 而不是自己解原图，后者成本高一个数量级。ContentObserver 在一次导入里能触发几百次回调，合并成一次延迟刷新，界面才不会抖；观察者按 URI 前缀注册，比监听整个集合便宜。写入成功与索引可见之间存在时间差，刚 close 就查可能为空，判断成功的依据是流关闭无异常，再用返回的 URI 查一次。分页参数被旧提供商忽略时，本地要截断到 pageSize，否则一次返回几千行会直接把列表拖慢，排序键还会在执行层被悄悄丢掉。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "写完查不到不等于失败",
        text: "写入成功与索引可见之间存在时间差，刚 close 就 query 可能返回空。判断成功的依据是输出流关闭无异常，再用返回的 URI 查一次并做短重试，不要重新插一条，那会得到两条记录。",
      },
      {
        type: "h",
        text: "他人媒体与回收站",
      },
      {
        type: "p",
        text: "Android 11 起修改别人创建的媒体要走 createWriteRequest，删除走 createTrashRequest 或 createDeleteRequest，拿到的 PendingIntent 交给用户确认，直接 update 会抛 RecoverableSecurityException。单次请求的 URI 数量有上限，文档写的是两千条，超了要分批；requestLegacyExternalStorage 只在目标版本为 29 时有效，升级后不能当兜底。观测上按集合记录插入成功率、占位行残留数与查询 p95，才能区分是写坏了还是查慢了；残留数告警往往比失败率更早，因为它统计的是已经写坏、还没来得及被发现的数据。批量操作要有幂等键，用户重复点确认不能产生两批删除请求，否则第二批会对着已经不存在的行报错。诊断顺序上先看记录状态再看文件，先看卷再看路径，最后才怀疑 MIME，绝大多数问题在前两步就能定位。请求被用户拒绝是正常分支而不是异常，不要把取消和失败混进同一个埋点，否则失败率会长期虚高，真正的写入问题反而被淹没。",
      },
    ],
    interview: [
      {
        q: "插入成功、相册却看不到，可能有哪些原因？",
        a: "先看 MIME 与 RELATIVE_PATH：MIME 不是 image 开头会落到 Files，目录不在扫描范围也不会被收录。再看 IS_PENDING 是否忘了清零，为 1 时只有自己可见。最后是索引可见性延迟，刚写完立刻查可能为空，用返回的 URI 查或短重试即可，不要重复插入。",
        level: "高频",
      },
      {
        q: "bulkInsert 是不是一个事务？为什么失败要逐条删？",
        a: "API 没有承诺事务性，不同实现不同，有的逐行插入并在中途失败时保留已成功的行。所以要么自己包一层补偿，要么失败时按返回的 URI 列表逐条删除。想强一致只能用单条插入加自己的状态机，代价是 IPC 次数变多。",
        level: "高频",
      },
      {
        q: "分页为什么会重复或漏项，怎么修？",
        a: "排序键不唯一时，同一秒入库的多行在两次查询里顺序可能不同，offset 就会错位；翻页期间有新行插入时，整页还会整体位移。修法是加唯一次级键，或者改成游标式分页，记住上一页最后一条的 ID 与时间，从它之后继续取。",
        level: "进阶",
      },
      {
        q: "DATE_TAKEN 与 DATE_ADDED 有什么区别，各用在什么时候？",
        a: "DATE_TAKEN 是拍摄时间，由 EXIF 或相机写入，单位毫秒，决定相册排序；DATE_ADDED 是记录入库时间，由提供商维护。导入老照片时两者可能相差几年，展示按拍摄时间更符合预期，增量同步按入库时间更可靠。写 DATE_TAKEN 用毫秒，写成秒会显示成 1970 年。",
        level: "进阶",
      },
      {
        q: "设计一个三百张照片的导入流程，要求可续传、不产生脏数据。",
        a: "为每张图生成客户端唯一标记，写进一个可检索列或文件名，插入前先查重。分批 bulkInsert 加逐条写内容，每批成功后记录进度，失败按 URI 回滚本批。IS_PENDING 加 DATE_EXPIRES 兜底进程被杀，启动时清理超时占位行。最后用稳定排序分页校验总数并抽样比对哈希。",
        level: "系统",
      },
      {
        q: "线上出现一批零字节图片，怎么定位并修复存量？",
        a: "先看这些行的 IS_PENDING 是否为 1、SIZE 是否为 0、创建时间是否集中在某次发版。再对照日志确认 openOutputStream 是否抛过异常而删除逻辑没执行。修复分两步：新代码在失败分支逐条删除并上报；存量按 SIZE 为 0 且 IS_PENDING 为 1 筛出，确认后删除记录与文件，不要直接删路径。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "往 Pictures 目录插入一条 MIME 为 application/octet-stream 的记录，最可能的结果是？",
        options: [
          "进 Images 集合，相册可见",
          "插入失败并抛 IllegalArgumentException",
          "进 Files 集合，相册不可见",
          "被自动改名为 .jpg 后进 Images",
        ],
        answer: 2,
        explanation: "集合归属由 MIME 与路径共同决定，非媒体 MIME 会落到 Files。相册只查 Images，自然看不到。",
      },
      {
        q: "关于 bulkInsert 的语义，正确的是？",
        options: [
          "保证全部成功或全部失败",
          "不保证事务性，失败可能留下部分行",
          "只能插入一行",
          "插入后自动写入文件内容",
        ],
        answer: 1,
        explanation: "它只负责建记录，内容还要自己写；事务性也没有承诺。失败后要按返回的 URI 清理已成功的行。",
      },
      {
        q: "按 DATE_ADDED 降序分页出现重复项，最有效的修法是？",
        options: [
          "把 offset 改成页码乘以每页大小",
          "增大每页数量",
          "改用游标式分页并加 ID 作为次级排序键",
          "关闭 ContentObserver",
        ],
        answer: 2,
        explanation: "重复源于排序不唯一与新行插入导致的位移。加唯一次级键、用上一页最后的 ID 做游标，能同时解决两个问题。",
      },
    ],
  },
  {
    id: "io-exif",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "EXIF 结构解剖：IFD 偏移、类型与重写",
    subtitle: "元数据是别人写进你文件里的结构，先当攻击面，再当信息。",
    minutes: 44,
    difficulty: 3,
    tags: ["EXIF", "APP1", "IFD", "TIFF", "Orientation"],
    keyPoints: [
      "APP1 内是一个完整 TIFF 结构，所有偏移以 TIFF 头为基址，不是文件头也不是段长之后",
      "IFD 条目由 tag、type、count 组成，单元大小乘 count 超过四字节才存偏移，否则内联",
      "同一 tag 的类型可能是 SHORT 也可能是 LONG，读取要按单元大小提升后再做范围检查",
      "改元数据要重建 APP1 并搬移后续段，只有值长度不变时原地写才安全",
      "Orientation 与像素旋转只能生效一次，像素转正后必须把标签置 1，否则会被再转一次",
    ],
    sections: [
      {
        type: "h",
        text: "两层容器与一个基址",
      },
      {
        type: "p",
        text: "JPEG 是一串 marker 段，每段以 FF 加类型字节开头，长度字段把自身两字节也算进去，所以段的边界要按长度跳而不是按内容找。EXIF 藏在 APP1 里，前六字节是 Exif 加两个零，之后是一个完整的 TIFF 文件：字节序标记 II 或 MM、魔数 42、以及 IFD0 的相对偏移。关键是相对二字：TIFF 内部所有偏移都从 TIFF 头第一个字节算起，不是从文件头，也不是从段长字段之后。差一个基址，读出来全是乱码，而且不会抛任何异常，于是错误一路带到业务层，表现为有元数据但值不对。图片经过多次转码时，APP0 的 JFIF 段与 APP1 的 EXIF 段可以同时存在，解析要按 marker 遍历，不能假设第一段就是 EXIF。同一个文件里出现两个 APP1 时，通常以第一个为准，但压缩工具可能把旧的那个留在前面，稳妥做法是取第一个能通过结构校验的段。段长字段本身也可能被伪造，读取前先确认它没有超出文件范围，否则按长度跳会跳到文件外，再被当成越界样本丢掉。",
      },
      {
        type: "p",
        text: "IFD 是两字节条目数、若干条 12 字节条目、四字节的下一 IFD 偏移。条目是 tag、type、count、value 四段，type 决定单元大小，count 乘单元大小不超过四字节时值直接内联，超过才存偏移。0x8769 指向 Exif 子 IFD，0x8825 指向 GPS IFD，IFD1 里用 0x0201 与 0x0202 定位缩略图；这些指针允许指向任何地方，包括它自己。所以按声明读与按边界读必须同时做：只按声明读会漏掉越界样本，只按边界读会把合法的大 count 误判成损坏。类型也要校验，同一个 tag 有的厂商写 SHORT 有的写 LONG，按错误宽度读会拿到错位的值，而不是报错。读取顺序上先定位 IFD0，再按需进入子 IFD，别一上来就把整棵 IFD 树展开，缩略图通常只有几十 KB，没必要为了一个方向标签去碰它。内联与偏移的边界只在四字节上，五字节的 SHORT 数组必须走偏移，判断错一位整条 tag 就废了。",
      },
      {
        type: "table",
        headers: ["类型", "单元大小", "常见 tag", "说明"],
        rows: [
          ["BYTE", "1", "0x0002 等", "常被当成无符号字节"],
          ["ASCII", "1", "Make、Model、DateTime", "以零结尾，长度含零"],
          ["SHORT", "2", "Orientation", "最常被厂商误写成 LONG"],
          ["LONG", "4", "IFD 指针、PixelXDimension", "偏移量也是 LONG"],
          ["RATIONAL", "8", "GPS 经纬度", "两个 LONG，分母可能为零"],
          ["UNDEFINED", "1", "Exif 版本、MakerNote", "不解释字节，只透传"],
        ],
      },
      {
        type: "h",
        text: "重写、擦除与边界",
      },
      {
        type: "p",
        text: "原地改只在值长度不变时成立。把 Make 从八个字符改成二十个，APP1 装不下，必须重建：读出要保留的段，写新的 APP1，原样拷贝后续段，更新段长，最后替换文件。ExifInterface 的做法是写临时文件再替换，它保留像素但不保证保留 XMP、ICC 与厂商私有段，所以写完要比对段列表与像素哈希，而不是只看保存返回值。擦除要成组：GPS 全家、设备型号与序列号、拍摄时间、IFD1 缩略图，只删经纬度而留缩略图等于没删，因为缩略图本身就是一张完整的画面。更彻底的做法是重新编码像素并丢弃全部元数据，代价是画质与文件大小会变，适合匿名分享而不是原图备份。写入前还要确认目标 URI 可写、剩余空间足够，重建 APP1 需要额外的临时空间，空间不足时失败会留下半截文件。如果只是想去掉方向标签，直接把 Orientation 置 1 比重建省事，但前提是像素确实已经转正。",
      },
      {
        type: "code",
        title: "有边界的 IFD 读取：偏移用 64 位算，条目设上限",
        language: "kotlin",
        code: 'fun orientationOf(buf: ByteBuffer, tiffStart: Int): Int {\n    if (tiffStart + 8 > buf.limit()) return 1\n    val little = buf.getShort(tiffStart).toInt() == 0x4949\n    buf.order(if (little) ByteOrder.LITTLE_ENDIAN else ByteOrder.BIG_ENDIAN)\n    if (buf.getShort(tiffStart + 2).toInt() != 42) return 1\n\n    val ifd = tiffStart.toLong() + buf.getInt(tiffStart + 4)\n    if (ifd + 2 > buf.limit()) return 1\n    val count = buf.getShort(ifd.toInt()).toInt() and 0xFFFF\n    if (count > 512) return 1\n\n    for (i in 0 until count) {\n        val at = (ifd + 2 + i * 12L).toInt()\n        if (at + 12 > buf.limit()) return 1\n        val tag = buf.getShort(at).toInt() and 0xFFFF\n        if (tag != 0x0112) continue\n        val type = buf.getShort(at + 2).toInt() and 0xFFFF\n        if (type != 3) return 1\n        return buf.getShort(at + 8).toInt() and 0xFFFF\n    }\n    return 1\n}',
      },
      {
        type: "h",
        text: "方向只能生效一次",
      },
      {
        type: "p",
        text: "Orientation 有八种取值，1 正常、2 水平镜像、3 旋转 180 度、4 垂直镜像、5 转置、6 顺时针 90 度、7 反转置、8 逆时针 90 度。显示端会自动按它旋转，所以如果你已经把像素转正，必须把标签置 1，否则会被再转一次。镜像的四种取值最常被漏掉，只处理 3、6、8 会让自拍左右颠倒，而用户往往只会说照片不对，不会说镜像错了。缩略图有独立的 Orientation，主图与缩略图不一致时，列表与详情会显示成两个方向，用户会以为是缓存错乱，其实是同一份元数据里写了两套事实。批量处理时要按 EXIF 里的方向逐张算变换矩阵，别用文件名或拍摄设备猜，同一台设备横拍竖拍的方向值并不相同。旋转本身有代价，大图旋转会多一次全尺寸拷贝，批量导入时应该在解码降采样之后再做。方向值也可能被写成字符串类型，读之前先看 type，别直接按数值取。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别用字节替换改 EXIF",
        text: "有人用字节替换改 GPS 字符串，长度一变，后面所有 IFD 偏移整体错位，文件还能打开，元数据却成了随机值。EXIF 是带偏移的结构，任何修改都要重算，不能当文本处理。",
      },
      {
        type: "h",
        text: "敌意样本与兼容",
      },
      {
        type: "p",
        text: "自研解析器要假设输入是敌意的：count 写成 0xFFFFFFFF 会按类型大小申请巨大缓冲，offset 指向自身会造成无限递归，offset 加长度溢出会绕过边界检查。防护固定几条：段长上限、条目数上限、递归深度不超过四层、每次读值用 64 位算偏移加长度并确认落在段内。任何一条不满足就整段丢弃，不要尝试修复；修复逻辑本身就是新的攻击面。兼容问题多半来自类型：同一个 tag 有的厂商写 SHORT 有的写 LONG，GPS 的 rational 分母可能为零，跨设备导入时标签顺序也会变。解析失败要能区分没有 EXIF 与 EXIF 损坏，前者是正常情况，后者要上报并保留样本，否则永远不知道该兼容谁。线上的崩溃如果发生在解析阶段，先看堆栈里有没有递归，再看是不是读了未映射的区间。样本库要覆盖正常、缺段、截断与恶意四类，每次改解析器都跑一遍，回归才靠得住。",
      },
    ],
    interview: [
      {
        q: "APP1 段里的偏移以什么为基址？为什么这一点最容易错？",
        a: "以 TIFF 头的第一个字节为基址，不是 JPEG 文件头，也不是段长字段之后。TIFF 头起点在 Exif 标记与两个零之后。写解析器时如果把文件偏移直接当 TIFF 偏移用，小文件可能碰巧能读，大文件全是乱码，而且没有任何异常提示。",
        level: "高频",
      },
      {
        q: "为什么改一个很短的标签也可能要重写整个文件？",
        a: "APP1 段有一个两字节长度，段内偏移又都相对 TIFF 头。值变长会撑大 APP1，段长要改，后续所有段整体后移；值变短会留下空洞，可能让偏移错位。稳妥做法是重建 APP1 再原样拷贝其余段，最后替换文件。只有长度完全不变时，原地写值字段才安全。",
        level: "高频",
      },
      {
        q: "Orientation 的八种取值分别是什么意思，处理时要注意什么？",
        a: "1 正常，2 水平镜像，3 旋转 180 度，4 垂直镜像，5 转置，6 顺时针 90 度，7 反转置，8 逆时针 90 度。显示端会按它自动旋转，所以像素转正后必须把标签置 1，否则会被再转一次。镜像的四种最容易被漏掉，只处理 3、6、8 会让自拍左右颠倒。",
        level: "进阶",
      },
      {
        q: "恶意 EXIF 有哪几类典型手法，防护怎么写？",
        a: "一是 count 与类型大小相乘造成超大分配，二是 offset 自指或互相指向造成递归，三是 offset 加长度整数溢出绕过边界检查，四是用嵌套 IFD 消耗栈。防护是给段长、条目数、递归深度设上限，所有偏移用 64 位运算并确认落在段内，读值前校验类型是否合法。任一项失败就丢弃整段元数据。",
        level: "进阶",
      },
      {
        q: "设计一个上传前的隐私擦除流程，要覆盖哪些步骤？",
        a: "先读元数据判断是否含 GPS 与设备信息，再决定擦除还是整图重编码。擦除要成组：GPS 全家、设备型号与序列号、拍摄时间、缩略图。接着按 Orientation 旋转像素并置 1，最后重新编码去掉 XMP 与未知段。上传前再打开一次验证关键标签为空，并记录擦除前后的哈希与标签数量。",
        level: "系统",
      },
      {
        q: "线上图片方向错乱，怎么判断问题在元数据还是解码端？",
        a: "先取原图看 Orientation 与像素实际朝向，再用系统相册打开同一张做对照。系统正常、应用异常，多半是解码后没按标签旋转，或者旋转后又保留了标签；系统也异常，说明标签与像素本身矛盾，是写入端的问题。用固定样本跑解码前后与上传后三个版本，比对标签与像素即可定位。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "EXIF 段内所有偏移的基址是？",
        options: [
          "JPEG 文件第一个字节",
          "APP1 段长度字段之后",
          "TIFF 头的第一个字节",
          "像素数据的起始位置",
        ],
        answer: 2,
        explanation: "EXIF 里嵌的是一个 TIFF 结构，偏移相对 TIFF 头计算。把文件偏移当 TIFF 偏移用，读出来就是乱码。",
      },
      {
        q: "一个 SHORT 类型的 tag，count 为 3，值存在哪里？",
        options: [
          "内联在条目的值字段里",
          "存在条目指向的偏移处",
          "紧跟在条目之后",
          "不存在，必须丢弃",
        ],
        answer: 1,
        explanation: "SHORT 每单元两字节，三个共六字节，超过四字节的内联空间，所以要存偏移，值放在 TIFF 内该偏移处。",
      },
      {
        q: "只删除 GPS 经纬度标签，仍可能通过哪一项还原拍摄地点？",
        options: [
          "PixelXDimension",
          "IFD1 里的缩略图",
          "Orientation",
          "DateTimeOriginal",
        ],
        answer: 1,
        explanation: "缩略图是独立的图像数据，可能保留原始画面与其中的地标。擦除要连缩略图与 XMP 一起处理，或直接重编码。",
      },
    ],
  },
  {
    id: "io-image-decode",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "ImageDecoder 账本：降采样、HDR 与硬件位图",
    subtitle: "解码不是一次函数调用，而是一份要归还的内存与硬件配额。",
    minutes: 43,
    difficulty: 3,
    tags: ["ImageDecoder", "BitmapFactory", "HDR", "ColorSpace", "hardware-bitmap"],
    keyPoints: [
      "降采样必须在解码前完成，解码后再缩放等于先付了全尺寸像素的峰值内存",
      "像素内存在 native 堆，Java 堆看不出来，预算要按峰值而不是最终 Bitmap 大小算",
      "硬件 Bitmap 位于图形内存，不可读像素也不可修改，只适合直接上屏",
      "HDR 与广色域要 RGBA_F16 与目标 ColorSpace，否则高光截断或颜色偏移",
      "动图按帧缓存并自带动画线程，离开窗口要 stop，ImageDecoder 用完要 close",
    ],
    sections: [
      {
        type: "h",
        text: "两条路径与一次分配",
      },
      {
        type: "p",
        text: "BitmapFactory 与 ImageDecoder 都能出 Bitmap，差别在控制点。前者用 inJustDecodeBounds 量尺寸、inSampleSize 降采样、inPreferredConfig 选格式；后者用 Source 包装 ByteBuffer、File、URI 或资源，在 onHeaderDecoded 里设 targetSize、allocator、colorSpace 与 memoryPolicy。ImageDecoder 能解动图、HDR 与增量数据，代价是内部持有的原生资源更多，用完必须 close。选哪条路不取决于新旧，而取决于你需要帧序列、HDR，还是只要一张能上屏的缩略图；为了省事全用后者，往往换来更高的峰值。两条路径都能在解码前拿到尺寸，差别只是回调形式，先量后解的纪律不能丢。真正决定成败的是目标尺寸算得准不准，而不是用了哪个 API。两条路径的差别不在功能清单，而在谁承担峰值：工厂路径把控制权交给你，解码器路径把便利交给你，代价都记在内存曲线上。纪律只有一条，先确定目标像素，再让任何一条路径去解，尺寸算错时选哪条都是错的。很多线上问题不是选错接口，而是把尺寸算成了屏幕宽度，忽略了像素密度与图片自身的比例。",
      },
      {
        type: "p",
        text: "像素内存在 native 堆，Java 堆的统计看不出来。一张 4000 乘 3000 的 ARGB_8888 是 48MB，RGBA_F16 翻倍到 96MB，列表里同时留十张就是几百兆。getByteCount 只算最终大小，峰值还要加解码器的临时缓冲，通常是一到两倍。缓存预算要按峰值算，缩略图与原图分开记账，同一张图的多个尺寸合并成一份预算，否则同一份内容会被重复计费，命中率统计也会失真，看起来省了内存其实没有。OOM 发生时先看 native 曲线，再看 Java 堆，方向错了会白查很久。这笔账还有一个容易忽略的乘数：同一屏可见的图不止一张，滑动预取又会多留几张，峰值是单张乘并发再加临时缓冲。预算要按这个乘积做，缓存条数只是它的一个投影。算不清时宁可少缓存，也不要靠调大堆上限硬扛，后者只是把崩溃推迟到内存更小的机型上。",
      },
      {
        type: "table",
        headers: ["配置", "每像素", "可读像素", "典型用途"],
        rows: [
          ["ARGB_8888", "4 字节", "是", "通用，质量优先"],
          ["RGB_565", "2 字节", "是", "不透明大图，省一半"],
          ["RGBA_F16", "8 字节", "是", "HDR、广色域"],
          ["HARDWARE", "显存", "否", "只上屏的列表图"],
          ["ALPHA_8", "1 字节", "仅透明度", "遮罩"],
        ],
      },
      {
        type: "h",
        text: "降采样与色彩",
      },
      {
        type: "p",
        text: "目标尺寸按显示尺寸乘设备像素比再留一点余量，不要按原图比例。ImageDecoder 的 setTargetSize 可以给任意宽高，内部保持比例取整；BitmapFactory 的 inSampleSize 只能取 2 的幂，同样的目标后者可能多解一倍。先解码再 createScaledBitmap 是最差的顺序：全尺寸内存已经付过，还多一次拷贝。HDR 与广色域是另一条账：位深不够时高光直接截断，不设目标 ColorSpace 时广色域会被当 sRGB 渲染，红色溢出。显示端不支持 HDR 时要 tone map 到 SDR，否则画面要么发灰，要么亮部一片死白。缩略图尺寸不要低于实际显示，降采样过头会让文字与细线糊成一片。色彩这件事的麻烦在于它不报错：位深不够就是丢高光，色域不对就是偏色，用户只会说不像原图。判断依据是解码器给出的信息与目标色彩空间，不是后缀名，也不是文件大小。显示链路每一段都要支持，缺一段就退回八位。同一张图在不同设备上显示不同，往往不是解码差异，而是显示端把广色域裁成了 sRGB。",
      },
      {
        type: "code",
        title: "在 header 回调里定尺寸与分配器",
        language: "kotlin",
        code: 'val source = ImageDecoder.createSource(file)\ntry {\n    val bitmap = ImageDecoder.decodeBitmap(source) { decoder, info, _ ->\n        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE\n        decoder.memoryPolicy = ImageDecoder.MEMORY_POLICY_LOW_RAM\n        val scale = minOf(\n            targetWidth.toFloat() / info.size.width,\n            targetHeight.toFloat() / info.size.height,\n        )\n        decoder.setTargetSize(\n            (info.size.width * scale).toInt().coerceAtLeast(1),\n            (info.size.height * scale).toInt().coerceAtLeast(1),\n        )\n    }\n} finally {\n    source.close()\n}',
      },
      {
        type: "h",
        text: "生命周期与资源归还",
      },
      {
        type: "p",
        text: "AnimatedImageDrawable 自己持有帧缓存与动画线程，start 之后一直跑，页面不可见要 stop，否则后台仍在解码刷新，电量和温度都会上去。硬件 Bitmap 不用 recycle，但持有它就占着显存，列表池要设上限。ImageDecoder 是 Closeable，循环解多张图时忘记 close，泄漏的是原生句柄，Java 堆上看不出来，只有 native 内存曲线会缓慢上爬。动图的帧延迟可能被写成 0，解码线程会满负荷，循环次数也要显式设，别依赖文件里的默认值。页面销毁时把 Drawable 的 callback 也清掉，否则动画线程会持有已经不可见的 View。生命周期的问题通常不在解码，而在持有：页面已经不可见，动画还在跑；列表已经复用，旧图还被引用；解码器已经不用，句柄还开着。这三类泄漏都不会立刻崩，只会在长时间使用后表现出来。把释放写成结构性的，而不是靠记得。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "量尺寸也是 IO",
        text: "inJustDecodeBounds 与 header 回调都要读文件头，慢卡或网络上仍是几十毫秒。放进列表绑定的主线程，滚动就会掉帧。尺寸信息应该跟缩略图一起缓存，而不是每次绑定都问一遍文件。",
      },
      {
        type: "h",
        text: "失败分类与预算",
      },
      {
        type: "p",
        text: "DecodeException 表示格式不识别或数据截断，OOM 表示尺寸或并发超预算，IllegalStateException 常见于已关闭的解码器或错误线程，SecurityException 是 URI 授权问题。网络图要先落盘再解码，流式解码失败无法重试。解码放后台线程，但 onHeaderDecoded 在调用线程执行，别在回调里做 IO。监控记录解码耗时、峰值内存与失败类型，按机型与图源分桶，才能看出是某类图的问题还是所有图都慢；只报一个总失败率，等于什么都没说。超时也要设，畸形文件可能让解码器长时间占着 CPU，看起来像卡死。失败分类的价值在于它直接指向下一步动作：格式问题换解码器，内存问题降尺寸，线程问题改调度，授权问题重选文件。四类混在一起报，等于没有信息。监控要能按类别切开，才能看出是哪一类在涨，而不是只看到一个总数在动。",
      },
    ],
    interview: [
      {
        q: "inSampleSize 与 setTargetSize 有什么本质区别？",
        a: "inSampleSize 是整数倍降采样，只能取 2 的幂，实现上按块合并像素；setTargetSize 可以给任意宽高，由编解码器做缩放与取整。前者省内存更彻底，后者更贴近目标尺寸。两者都必须在解码前设置，解码后再缩放等于先分配了全尺寸像素。",
        level: "高频",
      },
      {
        q: "硬件 Bitmap 有什么限制，什么场景不该用？",
        a: "像素在图形内存里，不能读像素、不能改、不能用于编码输出，部分绘制操作也不支持。它适合只上屏的列表与背景图，省 Java 堆与拷贝。需要滤镜、取色、裁剪后编码时不要用，否则会触发隐式的软件拷贝，反而更慢。持有它就占着显存，池要设上限。",
        level: "高频",
      },
      {
        q: "动图解码的内存与生命周期怎么管？",
        a: "AnimatedImageDrawable 会缓存已解码帧并自己起动画线程，帧数与尺寸决定内存。页面不可见时 stop，离开窗口时释放引用，别让它在后台继续跑。循环播放要设次数，无限循环在待机时也耗电。自己解帧时复用 Bitmap 并限制缓存帧数，别把整段动图一次解完。",
        level: "进阶",
      },
      {
        q: "HDR 图为什么在普通 ImageView 上偏色或过曝？",
        a: "HDR 需要更高位深与正确的传输函数，ARGB_8888 只有 8 位，高光被截断；广色域图被当作 sRGB 解释时颜色会偏移。解码时要按需选 RGBA_F16 与目标 ColorSpace，显示端不支持就 tone map 到 SDR。只改后缀不会改变结果，关键看解码器读到的信息与目标色彩空间。",
        level: "进阶",
      },
      {
        q: "图片列表出现 OOM，按什么顺序排查？",
        a: "先算单张峰值：目标像素乘每像素字节再乘临时缓冲，与并发数相乘看是否超预算。再看是否解码后才缩放、是否缓存了原图、滑动时是否并发解码过多。然后看硬件 Bitmap 是否被误用于需要读像素的场景，触发隐式拷贝。最后看 native 内存与句柄，确认解码器都 close 了。",
        level: "系统",
      },
      {
        q: "设计一个图片列表的解码与缓存预算，怎么写？",
        a: "按屏幕尺寸与密度算单张缩略图目标像素，乘每像素字节得到单张预算，再乘同时可见数量得到并发预算。缓存分内存与磁盘两层，内存按最大字节数而非条数限制，命中后校验尺寸。解码前统一降采样，动图单独限帧。监控记录解码耗时、峰值内存与失败分类，按机型分桶。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一张 4000 乘 3000 的图片，按 ARGB_8888 解码，像素内存约为？",
        options: ["12MB", "24MB", "48MB", "96MB"],
        answer: 2,
        explanation: "4000 乘 3000 等于一千二百万像素，每像素 4 字节，约 48MB。RGBA_F16 是每像素 8 字节，正好翻倍。",
      },
      {
        q: "关于硬件 Bitmap，正确的是？",
        options: [
          "可以读像素做滤镜",
          "像素在图形内存，不可读也不可改",
          "比软件 Bitmap 占更多 Java 堆",
          "可以在任何线程直接编码成 JPEG",
        ],
        answer: 1,
        explanation: "硬件 Bitmap 的像素不在可访问的内存里，读取会触发拷贝或直接失败。它适合只上屏，不适合处理。",
      },
      {
        q: "要降到目标尺寸，正确的顺序是？",
        options: [
          "先全尺寸解码，再 createScaledBitmap",
          "解码前设置 inSampleSize 或 targetSize",
          "先编码成 PNG 再缩小",
          "先放进 ImageView 让它自动缩放",
        ],
        answer: 1,
        explanation: "只有在解码前降采样，才能避免分配全尺寸像素。解码后再缩放，峰值内存已经付过了。",
      },
    ],
  },
  {
    id: "io-zip",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "ZIP 容器：中央目录、炸弹与 APK 的对齐",
    subtitle: "解压是执行别人写的索引，先设边界，再谈内容。",
    minutes: 42,
    difficulty: 3,
    tags: ["ZIP", "EOCD", "ZipSlip", "APK", "zip64"],
    keyPoints: [
      "ZIP 从尾部 EOCD 定位中央目录，条目元数据以中央目录为准，local header 可能与它不一致",
      "解压要同时限条目数、单条与总解压量、压缩比，边写边累计而不是只信声明",
      "路径必须规范化后校验前缀，否则目录穿越能把文件写到目标目录之外",
      "ZipOutputStream 用 STORED 必须先写 size 与 CRC，ZipInputStream 遇到数据描述符时大小未知",
      "APK 的 v2 与 v3 签名覆盖整份文件，签名后改任何字节都会失效，未压缩 .so 还要页对齐",
    ],
    sections: [
      {
        type: "h",
        text: "三段结构与两个头",
      },
      {
        type: "p",
        text: "ZIP 从尾部往前读：先找 EOCD，签名是 0x06054b50，它记录中央目录的偏移与条目数，EOCD 后面可能跟着最长 65535 字节的注释，所以定位要从文件尾倒着扫。中央目录里每个条目有名字、压缩方法、CRC、压缩与原始大小、以及 local header 的偏移。真正被解压器使用的元数据来自中央目录，local header 只是流式读取时的入口，两者可以被构造成不一致，这是大多数解压出别的东西类漏洞的根源。中央目录的偏移与大小也都是自报的，读取前要先确认它们落在文件之内，否则一个改过的偏移就能让你读到另一个文件的字节。读取顺序也有讲究：先定位末尾，再读中央目录，最后才按需跳到某条数据。顺序反过来，会让每个条目都重新扫一遍尾部，几万条目时差距非常明显。还有一个常被忽略的点：中央目录里的偏移可以指向任意位置，包括另一条目的数据区，校验时要确认它落在文件之内，而不是落在别人的数据上。",
      },
      {
        type: "p",
        text: "条目数超过 65535 或大小超过 4GB 要用 ZIP64，多出 ZIP64 EOCD 与 locator 两个结构，旧解析器按经典布局读偏移就会全错。名字编码由通用标志位第 11 位决定，置位是 UTF-8，不置位按 CP437 解释，中文名乱码多半出在这里。压缩方法 0 是存储、8 是 deflate，其余方法 Android 的解压器不一定支持。目录条目以斜杠结尾，没有内容的条目也可能带数据，读取时要按名字与类型判断，而不是按大小猜。加密标志位如果被置上，标准库通常直接报错，不要自己尝试解密。还有一个常被忽略的字段是外部属性，它记录 Unix 权限与符号链接标记。按它恢复权限会引入安全风险，默认应该忽略，只保留普通文件与目录。时间戳同样不可信，恢复后可能让增量备份判断出错，必要时统一改成解压时刻。",
      },
      {
        type: "table",
        headers: ["结构", "签名", "作用", "陷阱"],
        rows: [
          ["local header", "0x04034b50", "顺序读取的入口", "名字与大小可与中央目录不符"],
          ["中央目录", "0x02014b50", "权威元数据", "条目多时索引本身占内存"],
          ["EOCD", "0x06054b50", "定位中央目录", "注释可变长，要从尾部倒扫"],
          ["ZIP64 EOCD", "0x06064b50", "突破 4GB 与 65535 限制", "旧解析器直接读错偏移"],
          ["数据描述符", "0x08074b50", "流式写入时补 CRC 与大小", "顺序读时大小未知"],
        ],
      },
      {
        type: "h",
        text: "解压的安全边界",
      },
      {
        type: "p",
        text: "解压前先算三笔账：条目数上限、单条与总解压量上限、压缩比上限。只信中央目录里声明的原始大小不够，声明可以撒谎，要边写边累计并在超限时中止。路径要做规范化校验，entry.name 里出现上位目录、绝对路径或反斜杠一律拒绝，否则就是 ZipSlip。目标目录要先 canonical 化再比较前缀，符号链接在部分文件系统上能绕过前缀判断。嵌套压缩包要限制层数，否则几十 KB 的文件能解出几个 GB，磁盘和内存一起被打满。解压过程要有超时与取消，用户退出页面时不能留下一个还在写盘的后台任务。限流的位置也要对：在写盘之前判断，而不是写完再删。前者只浪费一次读，后者已经把磁盘打满，清理还要再花时间。压缩比的上限不要设得太紧，正常文本的压缩比也能到十倍以上，按二三十倍设才有意义。",
      },
      {
        type: "code",
        title: "边解边算，路径与总量都卡住",
        language: "kotlin",
        code: 'val root = dest.canonicalFile\nval buffer = ByteArray(8 * 1024)\nvar total = 0L\nZipInputStream(source).use { zin ->\n    while (true) {\n        val entry = zin.nextEntry ?: break\n        val target = File(root, entry.name).canonicalFile\n        if (!target.path.startsWith(root.path + File.separator)) {\n            throw IOException("zip slip: " + entry.name)\n        }\n        if (entry.isDirectory) {\n            target.mkdirs()\n            continue\n        }\n        var written = 0L\n        FileOutputStream(target).use { out ->\n            while (true) {\n                val n = zin.read(buffer)\n                if (n < 0) break\n                written += n\n                total += n\n                if (written > MAX_ENTRY || total > MAX_TOTAL) {\n                    throw IOException("size limit exceeded")\n                }\n                out.write(buffer, 0, n)\n            }\n        }\n    }\n}',
      },
      {
        type: "h",
        text: "写包与 APK",
      },
      {
        type: "p",
        text: "ZipOutputStream 默认 DEFLATED，用 STORED 必须先设置 size 与 CRC，否则写出来的包解压会报错，因为头部字段在写入时就固定了，事后补不上。Android 的 APK 就是 ZIP，但多了签名块：v2 与 v3 签名覆盖条目内容、中央目录与 EOCD，签名后改任何一个字节都会验签失败，所以先签名再替换文件这种流程一定不可行。未压缩的 .so 需要页对齐，extractNativeLibs 为 false 时对齐不满足会直接加载失败；改包必须重签，重签后还要重新对齐。对齐不只是性能问题，页大小变化时它直接决定应用能不能装上。签名与对齐之外，压缩级别也影响安装体积与启动速度：存储型条目多了包会变大，压缩过头又会让首次读取变慢，这是一个需要实测的折中。对已经压缩过的资源再压缩几乎没有收益，直接存储反而更快。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "先解压再校验，顺序反了",
        text: "把文件全部解到磁盘再算哈希、再判断类型，等于先把攻击面放进来。正确顺序是先读中央目录做结构校验与体积预算，再解到临时目录，校验通过后才移入正式目录。",
      },
      {
        type: "h",
        text: "测量与失败形态",
      },
      {
        type: "p",
        text: "失败要分：ZipException 多半是结构损坏或方法不支持，EOFException 是截断，验签失败是篡改。测量上记录条目数、压缩比分布、解压吞吐与峰值内存；Android 的 ZipFile 会把中央目录映射进内存，条目特别多的包光索引就占不少，一个几万条目的包可能在解压前就把内存吃掉一截。写包时先写临时文件再原子替换，失败时删临时文件，别让半个包留在缓存里被下次启动当成有效缓存。上报时带上条目数与压缩比区间，比只报一个异常类型有用得多。如果解压发生在启动路径上，还要把这段耗时算进冷启动预算，别让一个后台任务把首屏拖慢。清理策略也要有：解压失败留下的临时目录，要在下次启动时按时间清掉，否则磁盘会慢慢被失败样本占满。",
      },
    ],
    interview: [
      {
        q: "为什么说中央目录才是权威，local header 不是？",
        a: "local header 是为了顺序解压而存在，字段不全，遇到数据描述符时大小与 CRC 还是零。中央目录包含完整元数据与偏移，所有解压器都先读它。两者可以被人为构造成不一致，只信 local header 就会被诱导解出不同内容，这是绕过扫描的常见手法。",
        level: "高频",
      },
      {
        q: "ZipInputStream 与 ZipFile 该怎么选？",
        a: "ZipInputStream 顺序读，内存占用小，适合流式解压，但只能在遍历中取条目，遇到数据描述符时拿不到准确大小，也不能随机读。ZipFile 先读中央目录，可以按名字取任意条目、拿到准确大小，代价是索引要占内存。要校验、要随机访问、要限总量，用 ZipFile 更稳。",
        level: "高频",
      },
      {
        q: "ZipSlip 的原理是什么，防护的关键点在哪？",
        a: "条目名是攻击者可控的字符串，写成带上级目录的相对路径或绝对路径，解压时拼出来的目标就落到目标目录之外。防护是把目标路径 canonical 化，再确认它以规范化后的目标根目录加分隔符开头，同时对名字里的反斜杠与绝对路径直接拒绝。只做字符串包含判断不够。",
        level: "进阶",
      },
      {
        q: "为什么 APK 签名后不能再改包内文件？",
        a: "v2 与 v3 签名对条目内容、中央目录与 EOCD 整体做摘要，签名块插在文件数据与中央目录之间。签名后改任何字节，摘要都对不上，安装时直接报签名不一致。v1 是逐条目摘要，改一个条目只影响它自己，所以新包必须用 v2 以上。改包只能重签，且要重新对齐。",
        level: "进阶",
      },
      {
        q: "设计一个用户上传 ZIP 的处理服务，边界怎么定？",
        a: "先读中央目录，限制条目数与声明总大小，拒绝加密条目与不支持的压缩方法。解压时按压缩比与累计字节双重限流，超限立即中止并清理临时目录。路径逐条规范化校验，目录深度也设上限。解完再做类型与内容校验，通过后原子移入正式目录。整个过程有超时，失败要能区分是恶意还是文件损坏。",
        level: "系统",
      },
      {
        q: "线上解压偶发失败，怎么定位是包的问题还是代码的问题？",
        a: "先留原始包，用系统工具或另一套解压器复现：都能解说明代码路径有问题，都失败说明包结构有问题。再对照中央目录与 local header 的名字、大小、方法是否一致，看是否用了 ZIP64 或数据描述符。最后看失败时的累计字节与条目序号，判断是限流误伤还是真的超限。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "定位 ZIP 中央目录所依赖的结构是？",
        options: ["文件头的 local header", "末尾的 EOCD", "第一个条目的数据", "压缩算法内的索引"],
        answer: 1,
        explanation: "EOCD 记录中央目录的偏移与条目数，从文件尾倒扫才能找到它，因为后面可能跟着可变长的注释。",
      },
      {
        q: "ZipOutputStream 写 STORED 条目时，必须先设置什么？",
        options: ["文件名编码", "size 与 CRC", "注释", "压缩级别"],
        answer: 1,
        explanation: "存储模式不压缩，写出时就要把大小与校验和写进头部，否则头部字段是零，解压时会报错。",
      },
      {
        q: "解压时只校验条目名里是否包含两个点，为什么不够？",
        options: [
          "因为文件名可能很长",
          "因为绝对路径与符号链接也能逃出目标目录",
          "因为 ZIP 不支持目录",
          "因为中央目录可能被压缩",
        ],
        answer: 1,
        explanation: "绝对路径、反斜杠与符号链接都可能绕过简单字符串判断。可靠做法是规范化后比较前缀，并拒绝可疑路径。",
      },
    ],
  },
  {
    id: "io-serialization",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "序列化契约：varint、字段号与兼容矩阵",
    subtitle: "格式一旦发布就是协议，字节顺序和字段号都不能回头改。",
    minutes: 41,
    difficulty: 3,
    tags: ["序列化", "varint", "protobuf", "Parcel", "兼容性"],
    keyPoints: [
      "持久化不要用 Parcel，它的格式不保证跨版本稳定，只适合进程间一次性传递",
      "整数用 varint 压小值，负数必须先 zigzag，否则固定占满十字节",
      "解析端要限移位次数与长度上限，恶意输入能用一个声明长度打爆内存",
      "字段号一旦发布不能复用，删除要保留编号并标记，未知字段要原样保留",
      "兼容性要双向验证并固定 golden bytes，只测新读旧会漏掉写回丢字段的问题",
    ],
    sections: [
      {
        type: "h",
        text: "先说清楚不用什么",
      },
      {
        type: "p",
        text: "Android 上持久化有三条常见错路：Parcel 格式不保证跨版本稳定，只该用于进程间一次性传递；Serializable 依赖反射与 serialVersionUID，默认值由类结构算出，改一个字段就可能读不回来，还有反序列化 gadget 风险；把 JSON 当二进制用，体积和解析成本都高。选型应该按访问模式定：要随机访问用 FlatBuffers，要跨语言与演进用 Proto，要人眼可读用 JSON，要极致体积就自己写定长或 varint 编码。格式没有绝对好坏，只有契约是否守得住。很多团队换格式时只比较体积，忽略了迁移成本与两端发布的时间差，结果换来一个更难维护的中间态。选型评审时除了体积，还要问三件事：谁负责写、谁负责读、读不懂时能不能跳过未知字段，答案决定了迁移能不能平滑。格式转换期要能双读，不能只写新格式。",
      },
      {
        type: "p",
        text: "自己写二进制，第一件事是定契约：端序、长度前缀、版本号、校验和。整数用 varint 把小的正数压成一到两字节，负数要先 zigzag 再 varint，否则会固定占满十字节。字符串与字节数组必须带长度且设上限，读取端在分配前校验剩余字节，防止一个声明长度就把内存打爆。字段顺序也要写进契约，不能依赖反射拿到的顺序，那个顺序在不同编译器与混淆配置下并不稳定。同理，哈希值与序列化结果也不该作为业务主键，格式化一变它们就变。契约要写成文档并配测试，否则只有第一个写代码的人知道它长什么样。文档里至少要写清楚字段顺序、类型宽度、是否允许为空，以及新增字段时的默认值。这些内容看起来琐碎，却是跨端联调时唯一能对齐的东西。",
      },
      {
        type: "table",
        headers: ["格式", "体积", "随机访问", "演进", "典型场景"],
        rows: [
          ["手写二进制", "最小", "可设计成可", "全靠自己守", "高频小对象、缓存"],
          ["Protobuf", "小", "否", "字段号天然支持", "跨端接口、落盘"],
          ["FlatBuffers", "中", "是", "字段号支持", "大表、零解析读取"],
          ["JSON", "大", "否", "宽松但易漂移", "调试、配置"],
          ["Parcel", "中", "否", "不保证", "仅 Binder 传参"],
        ],
      },
      {
        type: "h",
        text: "varint 与边界",
      },
      {
        type: "p",
        text: "varint 每字节低七位是数据，最高位表示还有后续，32 位整数最多五字节、64 位最多十字节。解析必须限制移位次数，否则恶意输入可以让你移出有效位。zigzag 把有符号整数映射成无符号：左移一位，符号位放到最低位，这样负一小变成一，而不是十字节的 FF。写入端与读取端要用同一套规则，跨语言实现时最容易在这里对不上，尤其是 64 位与 32 位混用、或者一边用有符号一边用无符号解释的时候。联调时先对齐字节，再对齐语义，顺序反了会浪费很多时间。长度前缀本身也可能是负数，读出来先判负再判上限。解码器还要留一条快速失败路径：剩余字节不够时立刻抛错，不要读到一半才发现数据没了。把错误信息带上偏移量，排查时能直接定位到第几个字段。",
      },
      {
        type: "code",
        title: "读取端自己守边界，不信任声明",
        language: "kotlin",
        code: 'fun readVarint(input: InputStream): Int {\n    var result = 0\n    var shift = 0\n    while (shift < 32) {\n        val b = input.read()\n        if (b < 0) throw EOFException("truncated varint")\n        result = result or ((b and 0x7F) shl shift)\n        if (b and 0x80 == 0) return result\n        shift += 7\n    }\n    throw IOException("varint too long")\n}\n\nfun zigzag(n: Int): Int = (n shl 1) xor (n shr 31)\n\nfun readPayload(input: InputStream, remaining: Int): ByteArray {\n    val len = readVarint(input)\n    if (len < 0 || len > remaining || len > MAX_FIELD) {\n        throw IOException("bad length")\n    }\n    return ByteArray(len).also { input.readNBytes(it, 0, len) }\n}',
      },
      {
        type: "h",
        text: "演进规则",
      },
      {
        type: "p",
        text: "字段号一旦发布就不能复用，删除字段要保留编号并标记，否则老数据里的旧字段会被新含义解读，这是最隐蔽的一类数据损坏。新增字段必须有默认值，读取端遇到未知字段要保留而不是丢弃，写回时才不会抹掉新版本写入的数据。枚举新增值要能让老客户端降级处理，可空与 oneof 的语义差异要在契约里写清楚。Kotlin 的 data class 默认值只在构造时生效，反序列化框架不一定用它，缺字段可能直接抛异常，也可能悄悄给零值。两种行为都要在测试里固定下来，不能靠框架文档猜。默认值与缺失值在业务上往往含义不同，前者表示用户显式选择，后者表示从未设置。迁移脚本要按字段号而不是字段名工作，名字可以被重构，编号不能。给旧数据做一次全量回放，比在灰度里抽样可靠。序列化结果最好还能被人读出来，即使是二进制，也应该有一个调试用的文本视图。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "字段号是契约，不是注释",
        text: "把字段号当成随手可改的序号，是兼容性事故最常见的起点。编号一旦随版本发布就冻结，删除只做保留标记，新增只能追加，这条规则要写进代码评审清单。",
      },
      {
        type: "h",
        text: "兼容矩阵与验证",
      },
      {
        type: "p",
        text: "兼容性要双向测：新版本读旧数据、旧版本读新数据，两个方向都要断言字段值与未知字段的保留。用 golden bytes 固定字节级输出，任何格式改动都会让测试失败，而不是等到线上。再加一层 fuzz，随机截断与随机改字节，确认解析器只会抛受控异常而不是崩溃或长时间占用 CPU。版本协商放在头部或外层信封里，比在每个字段里塞版本号干净，也更容易在灰度时按版本放量，出问题按版本回滚读取路径。最后把格式版本与应用版本解耦，否则一次发版就会让所有历史数据同时变旧。测试数据要长期保留，不能随着样本清理一起丢掉，否则半年后就没人能复现老格式。灰度时按格式版本而不是按用户分桶，问题定位会快很多。",
      },
    ],
    interview: [
      {
        q: "为什么 Parcel 不能用来做持久化？",
        a: "Parcel 的设计目标是进程间一次性传递，格式随系统版本与厂商实现变化，字段顺序、对齐与内部表示都没有稳定承诺。把 Parcel 字节存到文件里，升级系统后可能读不出来。持久化要用有显式 schema 与版本策略的格式，比如 Proto 或自己定义的定长结构。",
        level: "高频",
      },
      {
        q: "varint 与 zigzag 各自解决什么问题？",
        a: "varint 用变长编码把小的整数压到一到两字节，解决定长编码浪费空间的问题；zigzag 把有符号整数映射成无符号，让绝对值小的负数也只用少量字节。负数不 zigzag 直接 varint，会按补码写成接近最大值的形式，固定占满十字节。",
        level: "高频",
      },
      {
        q: "为什么字段号不能复用？",
        a: "字段号是二进制里的键。复用旧编号意味着老数据里那个编号的值会被新字段按新类型解释，得到看似合法其实错误的数据，而且不会报错。删除字段要保留编号并标记，新增只能用从未用过的号，这条规则比类型兼容更优先。",
        level: "进阶",
      },
      {
        q: "新增字段后，旧版本客户端写回数据为什么会丢字段？",
        a: "旧版本的解析器不认识新字段，如果实现是读成对象再整体写回，未识别的字段就被丢弃了。要保留未知字段并在写回时原样输出，或者改成只做增量更新。这类问题在新读旧测试里看不出来，必须测旧读新再写回。",
        level: "进阶",
      },
      {
        q: "设计一个本地缓存的二进制格式，要考虑哪些点？",
        a: "定端序与版本头，长度前缀加校验和，字段号与类型写进契约，读取端对所有长度与数量设上限。预留扩展位，未知字段保留。写入用临时文件加原子替换，读失败要能降级到重建而不是崩溃。最后用 golden bytes 与 fuzz 固定行为。",
        level: "系统",
      },
      {
        q: "线上出现「升级后历史数据读不出」，怎么排查与止血？",
        a: "先确认失败是解析异常还是字段值错误：前者看版本头与长度校验，后者看字段号是否被复用或类型被改。用出问题的样本在旧版本与新版本上各跑一次，比对解析结果。止血可以按版本回滚读取路径，或者写迁移器跳过坏字段。事后补双向兼容测试与 golden bytes。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "用 Parcel 把对象写进文件长期保存，主要风险是？",
        options: [
          "文件会变得很大",
          "格式不保证跨版本稳定，升级后可能读不出",
          "Parcel 不能写字符串",
          "写入速度太慢",
        ],
        answer: 1,
        explanation: "Parcel 是进程间一次性传递的格式，内部表示随版本与厂商变化，没有持久化的稳定性承诺。",
      },
      {
        q: "负一整数的 varint 编码，如果不做 zigzag，通常会占多少字节？",
        options: ["1 字节", "2 字节", "5 字节", "10 字节"],
        answer: 3,
        explanation: "负数的补码接近全一，按七位一组要十组才能表示完，所以固定占满十字节。zigzag 后负一变成一，只占一字节。",
      },
      {
        q: "要验证序列化格式的向后兼容，最少要测哪个方向？",
        options: [
          "只用新版本读新数据",
          "只用旧版本读旧数据",
          "新读旧与旧读新，并检查未知字段保留",
          "只测文件大小",
        ],
        answer: 2,
        explanation: "只测一个方向发现不了写回丢字段的问题。旧读新再写回，才能验证未知字段是否被保留。",
      },
    ],
  },
];

export const STORAGE_PLUS2_IO_B_CHECKS = {
  "io-saf": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "第 129 次调用 takePersistableUriPermission 时，系统会怎样？",
      options: [
        "静默淘汰最久未用的那一条",
        "抛 SecurityException，旧记录保持不变",
        "自动合并成一条树授权",
        "返回 false，不抛异常",
      ],
      answer: 1,
      explanation: "上限是硬限制，超限直接抛异常，不会替调用方做淘汰。所以应用必须自己记账并在写入前按 LRU 释放。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "用户通过 ACTION_OPEN_DOCUMENT_TREE 选了一个包含两千个文件的目录，持久授权占几条？",
      options: ["一条", "两千条", "按子目录数计算", "读与写各一条"],
      answer: 0,
      explanation: "树授权是一条记录，覆盖整棵子树以及之后新建的文档。逐个选文件才会按个数消耗配额。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "用 DocumentFile 遍历一个两千项的目录特别慢，主要成本在哪？",
      options: [
        "每个子项都要再发一次跨进程 query 取元数据",
        "DocumentFile 会把所有文件内容读进内存",
        "每次 listFiles 都要重新申请权限",
        "文件系统本身不支持大目录",
      ],
      answer: 0,
      explanation: "listFiles 先取子项列表，再为每个 child 查一次元数据，成本是 N 加一次 Binder 往返。改用 children URI 一次投影查询即可。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "打开一个之前能正常访问的 URI 抛 FileNotFoundException，最先怀疑什么？",
      options: [
        "持久授权被系统回收",
        "文档被删除、移动，或云盘侧离线",
        "CursorWindow 太小",
        "应用的 targetSdk 太低",
      ],
      answer: 1,
      explanation: "FileNotFoundException 指向文档本身不可用；授权失效通常表现为 SecurityException。两者要分开处理，否则会把缺陷当成权限问题。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "打开云盘目录下的一个条目，主线程卡住几十秒，最可能的原因是？",
      options: [
        "openFileDescriptor 触发了网络下载",
        "树 URI 的授权过期了",
        "提供商不支持缩略图",
        "document_id 长度超过限制",
      ],
      answer: 0,
      explanation: "虚文档没有本地字节，打开文件描述符会触发提供商拉取内容。这类访问必须放后台并支持取消。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "改渠道换了 applicationId 后，老用户的「最近文件」全部打不开，最合理的处置是？",
      options: [
        "引导重新选择目录，并按文件名与大小把旧记录关联到新 document_id",
        "把授权表清空，让用户自己重新找文件",
        "把 targetSdk 降回旧版本",
        "改用 ACTION_GET_CONTENT 重新拿 URI",
      ],
      answer: 0,
      explanation: "授权记录绑定包名，换包名后旧记录必然失效。重选加匹配能保留业务数据，也避免让用户逐条重选。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "批量导入一千张图片时配额被吃满，最直接的结构性修法是？",
      options: [
        "改成让用户选一个目录，用一条树授权覆盖整棵子树",
        "把每次导入拆成更多次小批量",
        "在导入前关闭持久化，导入后再恢复",
        "把 URI 存进数据库不去申请授权",
      ],
      answer: 0,
      explanation: "配额按 URI 计数，树授权只占一条。拆小批量、关闭持久化都不解决根本问题，后者还会让 URI 重启即失效。",
    },
  ],

  "io-mediastore": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "往 Pictures 目录插入一条 MIME 为 application/octet-stream 的记录，结果最可能是？",
      options: [
        "进 Files 集合，相册看不到",
        "进 Images 集合，相册可见",
        "插入失败并抛异常",
        "被自动改名为 .jpg 后进 Images",
      ],
      answer: 0,
      explanation: "集合归属由 MIME 与相对路径共同决定，非媒体 MIME 落到 Files，而相册只查 Images。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "DATE_TAKEN 写成秒而不是毫秒，相册里会怎样？",
      options: [
        "照片排到 1970 年附近",
        "照片不显示",
        "插入直接失败",
        "排序不受影响",
      ],
      answer: 0,
      explanation: "DATE_TAKEN 的单位是毫秒，写成秒相当于把时间缩小一千倍，排序会落到 1970 年附近。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "调用 bulkInsert 插了五十行，写内容时第三行失败，最正确的收尾是？",
      options: [
        "按返回的 URI 逐条删除本次插入的所有行",
        "只删除第三行，其余保留",
        "什么都不做，让系统清理",
        "重新 bulkInsert 一遍覆盖",
      ],
      answer: 0,
      explanation: "bulkInsert 不保证事务，已插入的行会留下。必须按返回的 URI 逐条删除，否则相册出现零字节条目。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "只按 DATE_ADDED 降序翻页出现重复项，根本原因是？",
      options: [
        "排序键不唯一，新行插入还会造成整页位移",
        "每页数量太小",
        "ContentObserver 没有注册",
        "Binder 事务超过上限",
      ],
      answer: 0,
      explanation: "同一秒入库的行顺序不定，offset 会错位；翻页期间新行插入会让整页后移。要加唯一次级键或改游标分页。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "直接 update 一条别的应用创建的媒体记录，最可能抛什么？",
      options: [
        "RecoverableSecurityException",
        "OutOfMemoryError",
        "IllegalStateException",
        "ZipException",
      ],
      answer: 0,
      explanation: "Android 11 起改他人媒体需要用户确认，直接写会抛可恢复异常，应改用 createWriteRequest 并处理返回的 PendingIntent。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "写入刚刚 close，立刻按集合 query 却查不到这条记录，最合理的判断是？",
      options: [
        "写入成功但索引尚未可见，用返回的 URI 查或短重试",
        "写入失败，应重新插入一条",
        "需要重建整个媒体库",
        "必须关闭 IS_PENDING 才能看到文件内容",
      ],
      answer: 0,
      explanation: "写入与索引可见之间存在时间差。重插会产生重复记录，正确做法是按返回 URI 校验并短重试。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "要一次删除用户选中的三千张照片，正确的做法是？",
      options: [
        "按上限分批调用 createTrashRequest，用户确认后逐批执行",
        "一次 createDeleteRequest 传三千个 URI",
        "循环逐条 delete，不需要用户确认",
        "直接删除文件路径",
      ],
      answer: 0,
      explanation: "单次请求的 URI 数量有上限，文档写的是两千条，超了要分批。逐条 delete 会反复弹确认，直接删路径会让索引与文件不一致。",
    },
  ],

  "io-exif": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "解析 EXIF 时把 JPEG 文件偏移直接当作 TIFF 偏移使用，结果会怎样？",
      options: [
        "小文件可能碰巧能读，大文件读出乱码且不报错",
        "一定抛异常，容易发现",
        "图片无法打开",
        "会自动纠正基址",
      ],
      answer: 0,
      explanation: "TIFF 内所有偏移相对 TIFF 头，差一个基址不会报错，只是读到错误位置。小文件因为偏移接近而可能碰巧正确。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一个 tag 的 type 是 LONG，count 是 2，值存在哪里？",
      options: [
        "条目指向的偏移处，因为八字节超过内联空间",
        "内联在四字节值字段里",
        "紧跟在 IFD 之后",
        "固定存在文件末尾",
      ],
      answer: 0,
      explanation: "LONG 每单元四字节，两个共八字节，超过四字节的内联空间，所以要存偏移，值在 TIFF 内该偏移处。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把 Make 标签从八个字符改成二十个字符，为什么必须重写文件？",
      options: [
        "APP1 段变长，段长与后续段偏移都要重算",
        "ExifInterface 不支持长字符串",
        "JPEG 不允许修改 APP1",
        "像素数据会被压缩",
      ],
      answer: 0,
      explanation: "APP1 有长度字段，段内偏移又相对 TIFF 头。值变长会撑大段，后续段要整体后移，只能重建再替换。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "已经按 Orientation 把像素转正，却仍显示为横躺，最可能漏了什么？",
      options: [
        "把 Orientation 标签置为 1",
        "重新计算 CRC",
        "删除 IFD1",
        "把色彩空间改成 sRGB",
      ],
      answer: 0,
      explanation: "显示端还会按残留标签再转一次。像素转正后必须把标签置 1，否则会被二次旋转。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "解析器遇到 count 为 0xFFFFFFFF 的条目，正确的处理是？",
      options: [
        "先校验条目数与段边界，超限就整段丢弃",
        "按声明长度分配缓冲再读",
        "截断到四字节继续解析",
        "把 count 当成零跳过",
      ],
      answer: 0,
      explanation: "按声明分配会被一个字段打爆内存。所有长度都要用 64 位算并确认落在段内，超限直接判为不可用。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "只删了 GPS 经纬度标签，为什么仍可能被还原出拍摄地点？",
      options: [
        "IFD1 里的缩略图可能保留了原始画面",
        "Orientation 标签里编码了坐标",
        "PixelXDimension 能反推位置",
        "DateTimeOriginal 带时区偏移",
      ],
      answer: 0,
      explanation: "缩略图是独立图像数据，可能含地标。擦除要连缩略图、XMP 与设备信息一起处理，或者直接重编码。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "自研 EXIF 解析在个别样本上卡死或栈溢出，最可能的原因是？",
      options: [
        "IFD 偏移自指造成递归，且没有深度限制",
        "JPEG 的段数太多",
        "字节序标记写反了",
        "缩略图尺寸过大",
      ],
      answer: 0,
      explanation: "指针可以指向自身或互相指向，没有深度与次数限制就会无限递归。解析要限深度、限条目数，并做偏移边界校验。",
    },
  ],

  "io-image-decode": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一张 4000 乘 3000 的图片按 RGBA_F16 解码，像素内存约为？",
      options: ["48MB", "96MB", "24MB", "12MB"],
      answer: 1,
      explanation: "一千二百万像素乘每像素八字节，约 96MB。ARGB_8888 是四字节，正好一半。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "关于硬件 Bitmap，正确的是？",
      options: [
        "像素在图形内存，不可读也不可修改",
        "比软件 Bitmap 更占 Java 堆",
        "可以在任意线程编码成 JPEG",
        "必须手动 recycle 才能释放显存",
      ],
      answer: 0,
      explanation: "硬件 Bitmap 的像素不可访问，读取会触发拷贝或失败。它适合只上屏，不需要 recycle，但持有即占显存。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "要显示 200 像素宽的缩略图，最省内存的顺序是？",
      options: [
        "解码前用 inSampleSize 或 setTargetSize 降到目标附近",
        "先全尺寸解码再 createScaledBitmap",
        "先解码成 PNG 再缩放",
        "交给 ImageView 自动缩放",
      ],
      answer: 0,
      explanation: "只有解码前降采样才能避免分配全尺寸像素。解码后再缩放，峰值内存已经付过。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "列表页已经滑走，动图仍在耗电，最可能漏了什么？",
      options: [
        "没有调用 AnimatedImageDrawable.stop",
        "没有设置 repeatCount",
        "没有用 RGB_565",
        "没有关闭硬件加速",
      ],
      answer: 0,
      explanation: "AnimatedImageDrawable 自带动画线程与帧缓存，页面不可见时必须 stop，否则会持续解码与刷新。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "解码抛 DecodeException，通常说明什么？",
      options: [
        "源数据不是可识别格式或被截断",
        "内存不够",
        "解码器已关闭",
        "URI 授权失效",
      ],
      answer: 0,
      explanation: "DecodeException 指向源数据本身。OOM 是内存，IllegalStateException 常与已关闭的解码器有关，SecurityException 才是授权。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "图片列表 OOM，第一步最该算的是什么？",
      options: [
        "单张峰值内存乘并发解码数，与可用预算比较",
        "磁盘缓存的总大小",
        "每张图的文件字节数",
        "Bitmap 对象的个数",
      ],
      answer: 0,
      explanation: "OOM 来自峰值而不是文件大小或对象数。先算目标像素乘每像素字节、加临时缓冲，再乘并发量。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "HDR 照片在应用里高光一片死白，最合理的修法是？",
      options: [
        "用 RGBA_F16 解码并设置目标 ColorSpace，显示端不支持时做 tone map",
        "把图片转成 RGB_565 减小体积",
        "提高 ImageView 的对比度",
        "关闭硬件加速",
      ],
      answer: 0,
      explanation: "8 位容器装不下 HDR 高光，需要更高位深与正确色彩空间；显示端不支持时先映射到 SDR，否则要么死白要么发灰。",
    },
  ],

  "io-zip": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "解压时应该以哪份元数据为准？",
      options: [
        "中央目录，local header 可能与它不一致",
        "local header，因为它离数据最近",
        "两者取平均",
        "EOCD 里的条目名字段",
      ],
      answer: 0,
      explanation: "中央目录是权威索引，local header 只是顺序读取的入口。两者可被构造成不一致，只信前者才能避免被诱导。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "包内条目数超过 65535，需要依赖什么结构？",
      options: ["ZIP64 EOCD 与 locator", "数据描述符", "额外的 local header", "压缩方法 8"],
      answer: 0,
      explanation: "经典 EOCD 的条目数字段只有两字节，超过 65535 或超过 4GB 要用 ZIP64 扩展结构。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "防 ZipSlip 最可靠的做法是？",
      options: [
        "把目标路径规范化后，确认它在目标根目录之下",
        "检查条目名是否包含两个点",
        "只允许解压 .txt 文件",
        "解压后删除所有子目录",
      ],
      answer: 0,
      explanation: "绝对路径、反斜杠与符号链接都能绕过字符串检查。规范化后比较前缀，并对可疑名字直接拒绝。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "用 ZipOutputStream 写 STORED 条目却忘了设 size 与 CRC，结果会？",
      options: [
        "包能写出来，但解压时报错",
        "自动退化成 DEFLATED",
        "写入时立即抛异常",
        "CRC 会在关闭流时自动补上",
      ],
      answer: 0,
      explanation: "存储模式不压缩，头部字段在写入时就固定了。事后无法回填，产出的包解压会校验失败。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "APK 签名后替换其中一个资源文件，安装时会发生什么？",
      options: [
        "v2 或 v3 验签失败，安装被拒",
        "安装成功但资源不生效",
        "只有 v1 签名会失败",
        "系统自动重新签名",
      ],
      answer: 0,
      explanation: "v2 与 v3 对条目内容、中央目录与 EOCD 整体做摘要，签名后改任何字节都会失配。改包只能重签并对齐。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "一个几十 KB 的压缩包解出几 GB，最有效的防护组合是？",
      options: [
        "限制条目数、累计解压量与压缩比，边写边判断",
        "只检查包的文件大小",
        "只检查中央目录声明的原始大小",
        "解压完成后再统计磁盘占用",
      ],
      answer: 0,
      explanation: "声明的大小可以撒谎，必须在写入过程中累计并中止。包体大小与事后统计都拦不住炸弹。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "用 ZipInputStream 顺序读时，某些条目拿不到准确大小，原因是？",
      options: [
        "条目用了数据描述符，大小写在数据之后",
        "条目的名字不是 UTF-8",
        "压缩方法是 deflate",
        "中央目录被加密",
      ],
      answer: 0,
      explanation: "流式写入会把 CRC 与大小放在数据之后的数据描述符里，local header 中相应字段为零，顺序读自然拿不到。",
    },
  ],

  "io-serialization": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把 Parcel 字节写进文件长期保存，最主要的风险是？",
      options: [
        "格式不保证跨版本稳定，升级后可能读不出",
        "Parcel 不能写集合类型",
        "文件体积一定比 JSON 大",
        "写入必须发生在主线程",
      ],
      answer: 0,
      explanation: "Parcel 面向进程间一次性传递，内部表示随版本变化。持久化要用有显式 schema 与版本策略的格式。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "负一整数的 varint 编码，如果不做 zigzag，会占多少字节？",
      options: ["1 字节", "2 字节", "5 字节", "10 字节"],
      answer: 3,
      explanation: "负数补码接近全一，按七位分组要十组。zigzag 后负一变成一，只占一字节。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "解析 varint 时为什么要限制移位次数？",
      options: [
        "恶意输入可用超长编码耗尽 CPU 或移出有效位",
        "因为 Kotlin 不支持位移",
        "为了兼容 JSON",
        "因为字节序会变",
      ],
      answer: 0,
      explanation: "不限制的话，一段全是一的高位字节能让循环持续很久，或把数据移出整数宽度。要在超过上限时抛受控异常。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "复用了一个已删除字段的编号，最可能的后果是？",
      options: [
        "老数据里的旧值被按新类型解读，且不报错",
        "编译直接失败",
        "解析器一定抛异常",
        "文件无法写入",
      ],
      answer: 0,
      explanation: "字段号是二进制里的键，复用会让旧数据被错误解释，产生看似合法却错误的结果。删除只能保留编号。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "验证兼容性最少要覆盖哪组测试？",
      options: [
        "新读旧、旧读新，并检查未知字段保留",
        "只测新版本读新数据",
        "只测文件大小变化",
        "只测 JSON 输出",
      ],
      answer: 0,
      explanation: "单向测试发现不了写回丢字段的问题。双向加未知字段保留断言，才算验证了演进契约。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "新版本加了字段，旧客户端读取后原样保存，新字段消失。修法是？",
      options: [
        "保留未知字段并在写回时原样输出",
        "让新字段也带默认值",
        "关闭所有字段校验",
        "把格式换成 JSON",
      ],
      answer: 0,
      explanation: "旧解析器不认识新字段，如果整体读成对象再写回就会丢掉。保留未知字段原样透传，或者改成增量更新。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "解析器因为一个四字节长度字段就申请了几百 MB，正确的修法是？",
      options: [
        "在分配前用剩余字节数与字段上限双重校验",
        "把长度字段改成八字节",
        "先分配再捕获 OOM",
        "关闭校验和检查",
      ],
      answer: 0,
      explanation: "声明长度不可信。分配前要确认不超过剩余可读字节与业务上限，超限直接抛受控异常，避免被一个字段打爆内存。",
    },
  ],
};

export const STORAGE_PLUS2_IO_B_CAPSTONES = {
  "io-saf": {
    title: "场景：换渠道与换机之后的一千个「最近文件」",
    scenario:
      "文档协作应用用 SAF 让用户选目录，本地只存 URI 与 document_id。一次渠道适配改了 applicationId，又有大量用户换机后从备份恢复。上线后「最近文件」整片打不开，部分用户重新选目录仍然失败，日志里混着 SecurityException、FileNotFoundException 与 IllegalArgumentException。授权表从未做过对账，配额也从未统计。",
    questions: [
      {
        q: "改 applicationId 后旧授权全部失效，根本原因是？",
        options: [
          "授权记录绑定包名，包名变化后系统侧记录对不上",
          "URI 字符串被改写了",
          "document_id 在升级时被重置",
          "文件系统权限位被清空",
        ],
        answer: 0,
        explanation: "持久授权按包名与 URI 记账，换包名等于换了一个主体，旧记录不再匹配，只能重新授予。",
      },
      {
        q: "启动时的授权对账，最合理的做法是？",
        options: [
          "枚举系统持久授权列表，与本地表求交集，缺的标记失效而不是删除",
          "把所有记录清空，让用户重新添加",
          "直接信任本地表，失败时再报错",
          "每次启动都重新弹一次目录选择",
        ],
        answer: 0,
        explanation: "求交集并标记失效，既能让界面及时反映真实状态，又保留业务元数据供重新关联。清空或每次弹窗都会伤害体验。",
      },
      {
        q: "用户重选目录后仍然打不开旧记录，最可能漏了什么？",
        options: [
          "没有按新树重建 document_id 与 URI 的映射",
          "没有重新申请存储权限",
          "没有清空应用缓存",
          "没有升级 targetSdk",
        ],
        answer: 0,
        explanation: "旧记录里存的是旧树的 document_id，换了根就要重新遍历匹配并写回新的 document_id，否则拼出的 URI 仍然无效。",
      },
    ],
  },

  "io-mediastore": {
    title: "场景：一次导入留下三千条零字节照片",
    scenario:
      "相册应用支持从相机与网络批量导入，实现方式是 bulkInsert 五十行再逐条写内容。某次发版后用户反馈相册里出现大量空白缩略图，后台统计到零字节记录三千余条，同时列表分页出现重复项。排查发现失败分支只打了日志，没有清理已插入的占位行，查询也只按 DATE_ADDED 排序。",
    questions: [
      {
        q: "零字节记录的根因是？",
        options: [
          "占位行已插入，但内容写入失败后没有按 URI 删除",
          "插入时 MIME 写错，落进了 Files",
          "DATE_TAKEN 写成了秒",
          "没有开启 WAL",
        ],
        answer: 0,
        explanation: "bulkInsert 不保证事务，失败后已插入的行会留下。必须在失败分支按返回的 URI 逐条删除。",
      },
      {
        q: "分页重复项与零字节记录是同一类问题吗？",
        options: [
          "不是，分页重复源于排序不唯一与新行插入造成的位移",
          "是，都由 IS_PENDING 没清零导致",
          "是，都由 Binder 事务超限导致",
          "不是，分页重复源于 MIME 写错",
        ],
        answer: 0,
        explanation: "两者都是收尾与一致性问题，但机制不同。分页要加唯一次级键或改成游标分页。",
      },
      {
        q: "修复存量脏数据时，最稳妥的顺序是？",
        options: [
          "先按 SIZE 为零且 IS_PENDING 为一筛出，确认后删记录再删文件",
          "直接按文件路径删除所有空文件",
          "清空媒体库让系统重建",
          "只改代码，存量等系统自动清理",
        ],
        answer: 0,
        explanation: "先筛后删能控制影响面，先删记录再删文件可避免索引与文件长期不一致。按路径删会让两者再次分叉。",
      },
    ],
  },

  "io-exif": {
    title: "场景：上传之后方向错乱与隐私投诉",
    scenario:
      "社区应用在上传前会压缩图片，压缩逻辑自己读取像素并重编码，但没有处理 Orientation。上线后部分照片横竖颠倒，另一批用户投诉图片仍带有拍摄地点。安全团队复查发现，擦除只删了经纬度两个标签，缩略图与设备型号仍然保留，且解析器对接入的第三方图片偶发卡死。",
    questions: [
      {
        q: "像素已经转正却仍然颠倒，最可能的原因是？",
        options: [
          "重编码后保留了原来的 Orientation 标签，显示端又转了一次",
          "缩略图的尺寸不对",
          "EXIF 的字节序被改成了大端",
          "JPEG 的量化表丢失",
        ],
        answer: 0,
        explanation: "显示端按标签旋转，像素与标签都转等于转两次。转正后必须把 Orientation 置 1。",
      },
      {
        q: "仍有拍摄地点泄露，最该补查的是？",
        options: [
          "IFD1 缩略图与 XMP 里是否残留坐标或可识别地标",
          "PixelXDimension 是否被改写",
          "CRC 是否重新计算",
          "文件扩展名是否被改",
        ],
        answer: 0,
        explanation: "缩略图是独立图像，XMP 也可能带位置。擦除要成组覆盖，或者直接重编码丢弃全部元数据。",
      },
      {
        q: "第三方图片让解析器卡死，最有效的加固是？",
        options: [
          "限制条目数与递归深度，所有偏移用 64 位做边界校验",
          "把解析放到主线程以便观察",
          "只接受 JPEG，拒绝其他格式",
          "解析前先算文件哈希",
        ],
        answer: 0,
        explanation: "自指偏移与超大 count 是典型手法。限深度、限条目、64 位边界校验能同时挡住递归与越界。",
      },
    ],
  },

  "io-image-decode": {
    title: "场景：信息流列表的 OOM 与发白的 HDR",
    scenario:
      "信息流一次显示三张图，实现是先用 BitmapFactory 解全尺寸，再按 View 宽度缩放，内存缓存按条数限制为五十条。低端机上滑两屏就 OOM；另一批用户反馈 HDR 照片在详情页高光一片死白，普通照片正常。团队还发现滑走之后动图仍在后台播放，电量和温度都异常。",
    questions: [
      {
        q: "OOM 的直接原因是？",
        options: [
          "先解全尺寸再缩放，且缓存按条数而不是按字节限制",
          "图片文件太大，磁盘带宽不够",
          "没有使用硬件 Bitmap",
          "列表复用的 ViewHolder 太少",
        ],
        answer: 0,
        explanation: "全尺寸解码让峰值翻几倍，按条数缓存又让总内存不可控。应在解码前降采样，并按字节设上限。",
      },
      {
        q: "HDR 高光死白，最合理的处理是？",
        options: [
          "用 RGBA_F16 解码并设置目标色彩空间，显示端不支持时做 tone map",
          "统一转成 RGB_565 省内存",
          "把图片亮度整体调低",
          "关闭硬件加速",
        ],
        answer: 0,
        explanation: "8 位容器装不下 HDR 高光，需要更高位深与正确色彩空间；不支持时要映射到 SDR，而不是硬压亮度。",
      },
      {
        q: "动图在滑走后继续耗电，最直接的修法是？",
        options: [
          "在页面不可见时调用 stop，并在解绑时释放引用",
          "把动图全部转成静态首帧",
          "降低动图的分辨率",
          "把动图放进硬件 Bitmap",
        ],
        answer: 0,
        explanation: "AnimatedImageDrawable 自带动画线程，必须显式 stop。转静态或降分辨率都没有解决生命周期问题。",
      },
    ],
  },

  "io-zip": {
    title: "场景：用户上传的压缩包打满了磁盘",
    scenario:
      "工具应用支持用户上传 ZIP 并解压到私有目录。某天监控告警磁盘占满，日志显示一个四十 KB 的包解出了数 GB 内容，路径里还出现了指向上级目录的条目。另有一批包在解压时报结构错误，原因是打包端用 STORED 却没写大小与校验和。团队需要在保留功能的前提下，补上解压的边界与失败处理。",
    questions: [
      {
        q: "四十 KB 解出数 GB，说明缺少哪道防护？",
        options: [
          "累计解压量与压缩比上限，且要边写边判断",
          "条目名编码校验",
          "中央目录签名校验",
          "磁盘剩余空间检查",
        ],
        answer: 0,
        explanation: "声明大小可以撒谎，必须在写入过程中累计并中止。只看包体大小或事后统计都拦不住压缩炸弹。",
      },
      {
        q: "路径指向上级目录的条目，正确处理是？",
        options: [
          "规范化后校验前缀，不在目标根之下就拒绝整个包",
          "把条目名里的两个点替换成下划线后继续",
          "跳过该条目，其余照常解压",
          "解压到系统临时目录再移动",
        ],
        answer: 0,
        explanation: "替换字符会留下语义不明的文件，跳过则掩盖攻击。规范化后校验前缀并整体拒绝，行为才可预期。",
      },
      {
        q: "打包端 STORED 未写大小与 CRC，解压端最该做的是？",
        options: [
          "按流式读取并在结构错误时给出明确失败，不用半成品替换目标",
          "忽略 CRC 直接解出内容",
          "把压缩方法改成 deflate 继续",
          "重试三次",
        ],
        answer: 0,
        explanation: "头部字段错误无法在解压端修复。明确失败并清理临时目录，避免把损坏内容当成有效结果。",
      },
    ],
  },

  "io-serialization": {
    title: "场景：协议升级后历史缓存读不出来",
    scenario:
      "客户端把用户草稿以自定义二进制格式写进本地缓存，头部只有版本号没有长度校验。一次版本把两个字段的类型从短整型改成整型，并复用了一个已删除字段的编号。灰度后部分用户草稿打不开，另一些打开后内容错位。团队还发现含大量负数的草稿文件明显偏大。",
    questions: [
      {
        q: "复用已删除字段编号，会导致什么？",
        options: [
          "旧数据里的该编号被按新类型解读，产生错位且不报错",
          "解析器必然抛异常，容易发现",
          "文件无法写入",
          "版本号自动递增",
        ],
        answer: 0,
        explanation: "字段号是二进制键，复用等于让旧值换一种解释。这类错误往往不抛异常，只表现为内容错位。",
      },
      {
        q: "草稿文件因负数偏大，最有效的修法是？",
        options: [
          "对有符号整数先 zigzag 再 varint",
          "改成定长八字节",
          "把负数取绝对值后单独存符号",
          "改用文本格式",
        ],
        answer: 0,
        explanation: "zigzag 把绝对值小的负数映射成小的无符号数，再 varint 就能压到一到两字节，避免固定十字节。",
      },
      {
        q: "要防止这类升级事故再次发生，最该补的是？",
        options: [
          "双向兼容测试加 golden bytes，并对读取长度设上限",
          "每次升级清空所有本地缓存",
          "把格式换成 JSON",
          "只在最新系统上测试",
        ],
        answer: 0,
        explanation: "双向测试能发现新旧互读的问题，golden bytes 锁住字节级契约，长度上限则防住恶意或损坏输入。",
      },
    ],
  },
};
