// Native Atlas · 存储与数据库 / 端侧 AI 章节检查
//
// 结构约定：
//   - 每个主题恰好 5 个检查项，keyPoint 取 0..4 各一次；
//   - chapter 是该主题 sections 中非 sub 的 h 标题的 0 基下标，
//     主题没有 h 时全部取 0；
//   - 检查项聚焦机制、失败形态、代价与设备差异，而不是名词解释；
//   - code 为可选字段，只放短小、可直接对号入座的片段。

export const STORAGE_EDGE_CHAPTER_CHECKS = {
  "linux-io-pagecache": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "多线程日志器共用一个 fd，靠 lseek 到文件尾再 write 追加，压测时出现记录互相覆盖与错位。下列判断正确的是？",
      code: "int fd = open(path, O_WRONLY | O_APPEND);\nwrite(fd, buf, n);        // O_APPEND 下偏移与写入原子完成\npwrite(fd, buf, n, off);  // 或显式带偏移，不碰共享游标",
      options: [
        "fd 只是 fd 表的下标，偏移存在共享的 struct file 里，lseek 与 write 之间有竞态",
        "每次 open 都会得到独立的 struct file，所以覆盖只可能来自用户态缓冲区没有及时刷新，与内核里的游标无关",
        "fork 之后父子各持一份偏移副本，内核会按进程分别推进游标，因此并发写不会互相影响，错位只是日志格式的问题",
        "close 会立刻释放 struct file 并清零引用计数，写入失败是因为表项已被回收，重新 open 一次就能恢复",
      ],
      answer: 0,
      explanation:
        "偏移是 struct file 级的共享状态，dup、fork 与多线程共用 fd 都会共享它，lseek 加 write 又不是原子操作；应改用 pwrite 显式偏移或 O_APPEND，让定位与写入变成一次操作。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "压测中写入延迟从 0.2ms 跳到 20ms，/proc/meminfo 的 Dirty 持续贴近 dirty_ratio，块层写队列同时变长。最贴近机制的解释是？",
      code: "grep -E \"Dirty|Writeback:\" /proc/meminfo\n# 脏页占比贴近阈值，配合 iostat 的 aqu-sz 判断块层是否已饱和",
      options: [
        "page cache 命中率下降，每次 write 都要先把旧页读回内存再做覆盖，等于一次读加一次写",
        "文件系统切到了 O_DIRECT 模式，对齐检查失败后不断重试，重试时间被计入延迟",
        "脏页超过 dirty_ratio 后写者被节流并参与前台回写，回写延迟直接计入 write",
        "inode 引用计数耗尽，内核对 write 做了排队，直到引用释放才继续，表现为周期性抖动",
      ],
      answer: 2,
      explanation:
        "flusher 平时按 dirty_background_ratio 在后台回写，超过 dirty_ratio 后写者被拉住做前台回写，微秒级写入立刻变成毫秒级；调大阈值只是把尖峰推后，真正的手段是批量提交与控制写入速率。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "用 MAP_SHARED 映射一个正在被下载器按分片覆写的文件，进程偶发 SIGBUS，而且没有任何系统调用返回错误。原因是？",
      options: [
        "映射没有按 4KB 对齐，缺页时内核返回 EINVAL，于是进程收到 SIGBUS",
        "文件被 truncate 到小于映射长度，访问越界页时缺页失败，内核只能向进程发 SIGBUS",
        "MAP_SHARED 的修改没有调用 msync，内核在回写失败时强制终止进程，用信号而不是错误码通知",
        "页缓存被回收后重新读盘失败，内核以 EIO 返回，但调用方没有检查返回值所以表现为崩溃",
      ],
      answer: 1,
      explanation:
        "越界页在页表中仍然有效，但底层文件页已不存在，缺页处理失败只能发信号，这是 mmap 特有且无法用返回值捕获的失败形态；规避方式是固定文件长度、加文件锁，或改用 pread。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "自建 buffer pool，用 O_DIRECT 按 4KB 做随机写，吞吐反而低于 buffered 写入。最可能的原因是？",
      code: "void* buf = nullptr;\nposix_memalign(&buf, 4096, 4096);        // 地址对齐到逻辑块\nssize_t n = pwrite(fd, buf, 4096, 8192);  // 长度与偏移同样要对齐\nif (n < 0 && errno == EINVAL) { /* 对齐不满足 */ }",
      options: [
        "O_DIRECT 仍然经过 page cache，只是多了一次对齐校验，命中率下降才是变慢的原因",
        "O_DIRECT 只对读生效，写会被静默降级成 buffered，所以随机写的吞吐必然低于普通写入",
        "O_DIRECT 要求 1MB 对齐，4KB 的块一定失败，失败重试把平均耗时拉高了一个数量级",
        "地址、长度或偏移不满足逻辑块对齐会返回 EINVAL；即便对齐，也失去预读与写合并",
      ],
      answer: 3,
      explanation:
        "对齐失败是 EINVAL 而不是短写，必须逐次检查返回值；对齐之后仍要自建合并、队列深度与调度策略，才能补回放弃预读与缓存聚合付出的代价。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "新建配置文件后只对文件做了 fsync 就返回，掉电重启后文件内容完好，但目录里找不到这个名字。正确解释是？",
      code: "strace -f -T -e trace=openat,write,fsync,rename ./writer\n# 关键看 fsync 作用在文件描述符还是目录描述符上",
      options: [
        "rename 改的是父目录内容，目录项要单独 fsync 目录才持久，缺这一步会出现内容在、名字丢",
        "fsync 只保证 inode 的数据块，文件名由文件系统的备份日志在挂载时自动恢复，丢失属于偶发",
        "应当对文件再 fsync 一次，内核会把两次同步合并成一次目录提交，两次之后名字才可见",
        "这是 f2fs 的 checkpoint 缺陷，换到 ext4 就不会出现，和同步顺序没有关系",
      ],
      answer: 0,
      explanation:
        "新建文件的目录项属于父目录的元数据，fsync(file) 不覆盖它；可靠顺序是写临时文件、fsync、rename、再 fsync 目录。Android 的 Java 层没有 fsync 目录的 API，这正是 AtomicFile 之外仍需业务兜底的原因。",
    },
  ],

  "android-storage": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把离线数据库放在 getExternalFilesDir，部分用户拔掉 SD 卡后崩溃率明显上升。正确判断是？",
      options: [
        "该目录需要 WRITE_EXTERNAL_STORAGE，缺权限时打开会失败，补上权限即可",
        "它会被 MediaStore 索引，扫描期间文件被锁住，写操作排队直到扫描结束",
        "它无需运行时权限，但位于可移除介质，可能被移除或清理，不该承载必须存在的数据",
        "卸载后数据会保留在共享存储上，所以问题只可能来自 FUSE 的路径判定，与介质无关",
      ],
      answer: 2,
      explanation:
        "外部私有目录的代价不是权限而是可用性：介质可移除、系统可清理、而且不进入 MediaStore 索引；必须存在的私有数据应放内部存储，外部私有目录只适合可重建的缓存。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "同一段拷贝代码在 Android 10 上约 120MB/s，在 Android 11 上约 40MB/s，写应用私有目录时两者几乎一致。最可能的原因是？",
      options: [
        "Android 11 起共享目录由用户态 FUSE 接管，每次操作多一次 MediaProvider 判定与 binder 往返",
        "Android 11 要求所有文件访问必须走 SAF，路径访问会被统一重定向到选择器，因此变慢",
        "Android 11 关闭了共享目录的页缓存，读必须直达闪存，顺序读写与随机读写一起受影响",
        "Android 11 把外部存储改成只读，写入被重定向到内部存储再同步，多了一次完整拷贝",
      ],
      answer: 0,
      explanation:
        "路径访问共享存储不再等于直接访问块设备，元数据与小 IO 的往返成本明显上升；私有目录不经过这层判定，所以几乎不变，passthrough 与页缓存复用只能缓解大文件顺序读写。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "向 MediaStore 写一段 8MB 视频，用户中途取消，相册里出现一个 0 字节条目。哪种改法能同时避免半成品与孤儿记录？",
      code: "values.put(MediaStore.Video.Media.IS_PENDING, 1)\nval uri = resolver.insert(collection, values) ?: return\ntry {\n    writeTo(uri)\n    values.clear()\n    values.put(MediaStore.Video.Media.IS_PENDING, 0)\n    resolver.update(uri, values, null, null)\n} catch (e: IOException) {\n    resolver.delete(uri, null, null)\n}",
      options: [
        "先写 getExternalFilesDir，再发广播触发扫描，扫描完成后条目自然完整",
        "申请 MANAGE_EXTERNAL_STORAGE 后按绝对路径直写 DCIM，绕开记录插入这一步",
        "把 DATA 列拼成绝对路径后一次性打开输出流写入，写完让系统自己建索引",
        "插入时 IS_PENDING=1，写完置 0，失败时 delete 这条记录",
      ],
      answer: 3,
      explanation:
        "IS_PENDING 把记录可见与内容就绪拆成两步，扫描器不会收录半成品；失败路径 delete 记录可以避免孤儿条目，而 DATA 列在分区存储下早已废弃。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "用户通过 SAF 选了一个 PDF，应用把 content:// URI 存进数据库，第二天再读抛 SecurityException。正确修法是？",
      code: "resolver.takePersistableUriPermission(\n    uri, Intent.FLAG_GRANT_READ_URI_PERMISSION\n)\n// 授权仍可能被用户撤销，读取时要捕获 SecurityException",
      options: [
        "把 URI 转成 file:// 再读，绕开 content 授权检查，接收方也不需要任何权限",
        "在拿到 URI 的回调里 takePersistableUriPermission，并处理用户撤销与文件被删",
        "申请 READ_EXTERNAL_STORAGE 后直接按 URI 读取，权限覆盖 URI 授权，跨重启依然有效",
        "每次读取前重新弹一次选择器，让用户再选同一个文件，用新授权覆盖旧的失效授权",
      ],
      answer: 1,
      explanation:
        "选择器给的授权默认只到任务或进程结束，跨重启必须登记为持久授权；登记之后仍要处理撤销与文件被删，不能假设 URI 永久有效。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "把应用内文件用 file:// 通过 Intent 发给其他应用，targetSdk 26 上直接崩溃。最准确的解释与修法是？",
      code: "val uri = FileProvider.getUriForFile(ctx, \"com.example.app.files\", file)\nintent.setData(uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)",
      options: [
        "接收方缺少 READ_EXTERNAL_STORAGE，应让对方先申请权限，再接收 file:// 路径",
        "需要把文件复制到 /sdcard/Download 后再发路径，共享目录下的 file:// 是被允许的",
        "targetSdk 24 之后禁止 file:// 外发并抛 FileUriExposedException，应改用 FileProvider 的 content URI",
        "这是 StrictMode 的误报，关掉 detectFileUriExposure 即可，运行时不会真的崩溃",
      ],
      answer: 2,
      explanation:
        "系统不允许用路径把私有目录暴露给别的应用，FileProvider 把路径映射成带临时授权的 content URI；authority 必须全局唯一，路径映射要尽量窄，且授权常随这次 Intent 的生命周期失效。",
    },
  ],

  "file-safety-serialization": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "改配置时直接打开目标文件、truncate 后写入，进程在写到一半被杀，用户下次启动读到半截 JSON。哪种写协议能保证读者只看到完整的旧版或新版？",
      code: "val tmp = File.createTempFile(name, \".tmp\", target.parentFile)\nFileOutputStream(tmp).use { it.write(bytes); it.fd.sync() }\ncheck(tmp.renameTo(target))",
      options: [
        "写目标文件后立即 fsync，失败就删除重写，close 之前不会有读者看到半成品",
        "同目录写临时文件，fsync 后 rename 覆盖目标，再 fsync 目录",
        "先写文件后半段再写前半段，让损坏窗口落在不关键的区域，读者几乎不会踩到",
        "用 O_DIRECT 写入，绕过缓存就不会出现半截数据，因此不需要临时文件与重命名",
      ],
      answer: 1,
      explanation:
        "truncate 加写入会让正式文件在任意时刻处于被破坏的中间态；临时文件加 rename 把写入与切换分开，切换只有一次目录项替换，读者要么看到旧版要么看到新版。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "临时文件建在 cacheDir（/data 分区），目标文件在 /sdcard，renameTo 返回 false，兜底逻辑退化成复制加删除。后果是？",
      options: [
        "rename 依然原子，只是慢一些，因为内核会先复制再删除，失败时可以重试",
        "目标文件会先被清空，读者读到空文件，重启后由日志恢复成旧内容",
        "只是权限问题，改一下临时文件的文件模式即可，原子性不受影响",
        "跨文件系统时 rename 失去原子性，中途失败会留下半份数据",
      ],
      answer: 3,
      explanation:
        "POSIX 的 rename 原子性只在同一文件系统内成立，跨分区内核只能复制加删除；临时文件必须与目标同目录，这是原子写最容易被忽略的前置条件。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "文件格式把 CRC 放在头部而不是尾部，最直接的可靠性损失是？",
      options: [
        "无法发现写入被截断：头写成功但数据没写完时校验依然对得上",
        "读取时无法顺序预读，性能下降，因为校验必须等到文件尾才能一起计算",
        "校验值会占用页对齐空间，头部多出的字节让后续所有偏移都要重算一遍",
        "CRC32 在头部计算更慢，因为每次追加数据都要把前面的内容重新读一遍",
      ],
      answer: 0,
      explanation:
        "校验和最后写入，只有数据完整写完它才存在；放在头部时，截断文件仍然带着一个合法校验值。魔数、格式版本、负载长度加尾部校验四件套才够用。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "灰度时服务端给 JSON 新增一个字段，老客户端用 kotlinx.serialization 解析直接抛异常。根因与修法是？",
      code: "val json = Json {\n    ignoreUnknownKeys = true\n    encodeDefaults = true\n    explicitNulls = false\n}",
      options: [
        "JSON 语法不合法，应让服务端压缩后再发，压缩可以消除未知字段带来的歧义",
        "必须把 JSON 换成 Protobuf 才能兼容，文本格式天生无法忽略未知字段",
        "默认不忽略未知字段，需要显式打开 ignoreUnknownKeys，并为新字段提供默认值",
        "把字段类型统一改成 String 即可自动兼容，数字与布尔都能无损转成字符串",
      ],
      answer: 2,
      explanation:
        "JSON 没有类型契约，兼容性靠约定：忽略未知字段、显式默认值、时间用 epoch 毫秒或带时区字符串、超过 2 的 53 次方的整数用字符串传；约定要写进配置和单测。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "Protobuf 里删除一个已发布字段，并把它的字段号分配给新字段，最可能的后果是？",
      code: "message User {\n  reserved 4, 7;\n  reserved \"legacy_name\";\n}",
      options: [
        "旧数据会被新字段按不同语义解析，产生静默错误",
        "解析器会拒绝加载并直接报错，因为字段号与描述符里记录的类型不再匹配",
        "字段号复用完全安全，只要字段名不同，序列化时按名字匹配而不是按字段号",
        "这只会影响向前兼容，向后兼容不受影响，因为老代码根本不认识新字段",
      ],
      answer: 0,
      explanation:
        "字段号是永久的命名空间，复用会让老数据落到新语义上且不报错；正确做法是连号带名一起 reserved，再删除代码引用。",
    },
  ],

  "sqlite-architecture": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "某表把 500KB 的 blob 存进单行，之后按 rowid 点查这一行明显变慢，page_count 也远大于数据量估算。机制是？",
      code: "sqlite3 app.db \"PRAGMA page_size; PRAGMA page_count; PRAGMA freelist_count;\"",
      options: [
        "页大小在插入大行时被自动调大，读放大增加，库文件的体积也随之翻倍",
        "blob 会被写进索引，导致每次点查都要回表，索引树因此变得又高又宽",
        "SQLite 对大行做了行级加密，解密开销随行大小线性增长，点查因此变慢",
        "记录超过页容量会溢出到 overflow 页链，读一行要追多页",
      ],
      answer: 3,
      explanation:
        "页是固定大小的，超长记录只能拆到 overflow 页链，一次点查就变成多次页访问；这也是单行存大对象会造成读放大的原因，4KB 与扇区、文件系统块对齐并非偶然。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一条走二级索引的查询命中约 1000 行，但只取非索引列，实测比全表扫描还慢。正确解释是？",
      code: "-- 把投影列放进索引，消除回表\nCREATE INDEX idx_msg_conv_time\n    ON messages(conversation_id, created_at DESC, body);",
      options: [
        "每命中一行都要用 rowid 回表，1000 行就是 1000 次从根到叶的下降",
        "索引失效，优化器改走了全表扫描，因为统计信息里没有这张表的记录",
        "二级索引的叶子存的是完整行，读取时发生了整行拷贝，内存带宽被耗尽",
        "SQLite 对索引查询强制加写锁，回表过程与写入争抢，导致随机等待",
      ],
      answer: 0,
      explanation:
        "索引叶子只有索引列加 rowid，非覆盖列必须回表；命中行数多时随机页访问会超过一次顺序扫描，这正是覆盖索引能把开销降一个数量级的原因。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "两个线程各开一个连接向同一 WAL 库写入，吞吐没有提升，SQLITE_BUSY 反而增多。正确解释是？",
      options: [
        "WAL 允许多写者并发，忙错误来自磁盘空间不足，清理后即可恢复",
        "必须把 synchronous 设为 OFF 才能并发写，否则每个提交都要等一次 fsync",
        "WAL 下读写不互斥，但同一时刻只有一个写者，多连接只增加锁竞争与缓存冗余",
        "连接池大小不足，应把连接数调到与 CPU 核数一致，让写者真正并行起来",
      ],
      answer: 2,
      explanation:
        "WAL 的并发收益在读侧，写侧仍然是单写者串行；连接池服务的是读多写少，用开连接数去解决写入慢是方向性错误。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "某查询明明有可用索引，EXPLAIN QUERY PLAN 却显示 SCAN，且数据分布近期发生过批量导入。最先该做什么？",
      code: "EXPLAIN QUERY PLAN\nSELECT id FROM messages WHERE conversation_id = 42;\nANALYZE messages;\n-- 再跑一次计划，确认从 SCAN 变成 SEARCH",
      options: [
        "直接再加一个索引，索引越多优化器越容易选对，维护成本可以忽略",
        "先 ANALYZE 更新 sqlite_stat1，再对比执行计划，因为成本模型用的是估算值",
        "把 synchronous 调成 OFF 以提高扫描速度，扫描本身是顺序读，代价被高估了",
        "改成 WITHOUT ROWID 表，去掉 rowid 之后扫描会走覆盖索引，不再全表读",
      ],
      answer: 1,
      explanation:
        "planner 的行数估算来自 sqlite_stat1，批量导入后不更新就会选错计划；先更新统计信息再判断是否真的缺索引，能避免加一堆只增加写入成本的索引。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "低端机在启动路径上跑 VACUUM，耗时 4 秒，还出现过磁盘写满导致失败。正确判断是？",
      options: [
        "VACUUM 只回收 freelist，开销恒定，问题来自低端机闪存的随机写太慢",
        "VACUUM 可以在事务里执行，失败会自动回滚，所以不会留下不完整的库文件",
        "VACUUM 只是把 WAL 合并回主库，失败顶多影响读性能，不影响启动路径",
        "VACUUM 重建整库，需要约两倍空间并长时间持锁，还会改变部分表的 rowid",
      ],
      answer: 3,
      explanation:
        "它创建新库、逐页搬运再替换，空间与持锁时间都是整库级别；更稳的做法是控制单库大小、按时间分表，或用 auto_vacuum=INCREMENTAL 把回收摊到平时。",
    },
  ],

  "room-migration": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "DAO 里的查询把列名写成了 created_at_ms，而实体字段是 createdAt，团队希望这类错误在构建期就暴露。Room 的机制是？",
      options: [
        "运行时首次执行该查询时才抛 SQLiteException，编译期只做语法检查不做列校验",
        "KSP 在编译期解析 SQL 并与实体推导出的列逐一比对，不匹配直接构建失败",
        "只在打开数据库校验 identityHash 时才失败，检查发生在第一次查询之前",
        "由 Lint 检查字符串常量里的列名，与 Room 的注解处理器没有关系",
      ],
      answer: 1,
      explanation:
        "Room 是注解处理器而非运行时反射框架，SQL 在编译期就被解析比对；代价是构建变慢、生成代码报错信息不够友好，排查时先看生成的实现类更快。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "有团队把 room.schemaLocation 指向的 schemas 目录加进了 .gitignore。直接后果是？",
      options: [
        "数据库无法编译，因为缺少 DDL，Room 需要 schema 文件才能生成实现类",
        "只是产物变大，功能不受影响，迁移测试会退化成只校验版本号",
        "迁移测试失去旧版本结构输入，自动迁移也失去比对基准",
        "identityHash 会每次启动都变化，因为哈希的输入里包含导出文件的时间戳",
      ],
      answer: 2,
      explanation:
        "schema JSON 既是测试建旧库的输入，也是自动迁移推导 SQL 的依据；每次 diff 还相当于一份结构变更记录，丢掉它等于关掉迁移能力。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "线上报 Room cannot verify the data integrity，identityHash 不匹配，已有一批用户的库打不开。最该做的第一件事是？",
      options: [
        "核对版本号、schema 文件与迁移列表，确认结构差异后补一个迁移",
        "立刻加上 fallbackToDestructiveMigration，先让应用能启动，再慢慢补数据",
        "清空应用数据后引导用户重新登录，用服务端数据覆盖本地，最快止血",
        "把 identityHash 校验关掉，绕过检查，让 Room 直接使用现有的表结构",
      ],
      answer: 0,
      explanation:
        "identityHash 不匹配说明编译期结构与库里记录的不一致，多半是改了实体没升版本或手写 DDL；破坏性迁移等于删库，在存用户数据的库上不能当止血手段。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "要把某列从 TEXT 改成 INTEGER 并加 NOT NULL 约束，Android 上的 SQLite 不支持这种 ALTER。正确做法是？",
      code: "db.execSQL(\"CREATE TABLE users_new (id INTEGER PRIMARY KEY NOT NULL, age INTEGER NOT NULL DEFAULT 0)\")\ndb.execSQL(\"INSERT INTO users_new (id, age) SELECT id, CAST(age AS INTEGER) FROM users\")\ndb.execSQL(\"DROP TABLE users\")\ndb.execSQL(\"ALTER TABLE users_new RENAME TO users\")",
      options: [
        "直接用 ALTER TABLE ALTER COLUMN TYPE，SQLite 支持在保留数据的前提下改类型",
        "先 UPDATE 把数据转成整数，再改实体类型即可，Room 会自动同步表结构",
        "用 VACUUM 触发结构重建，重建时会按实体定义生成新表并搬迁数据",
        "在一个事务里建新表、INSERT SELECT 搬数据、DROP 旧表、RENAME 新表、重建索引",
      ],
      answer: 3,
      explanation:
        "SQLite 只能加列、加索引，改类型与加约束必须重建表；整条链要放在一个事务里，并按主键区间分批搬运，否则中途失败会留下半个库或撑爆日志。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "迁移测试只覆盖了 N-1 到 N，上线后仍有一批用户升级失败。最可能的原因是？",
      options: [
        "真实用户可能从多个版本之前直接升上来，必须为每个历史版本各建一个用例",
        "测试没有打开 WAL 模式，迁移在 WAL 下的行为与回滚日志模式不同",
        "MigrationTestHelper 只能在模拟器上运行，真机的 SQLite 版本差异没有覆盖",
        "迁移测试不需要断言数据，只要不抛异常就说明迁移脚本执行正确",
      ],
      answer: 0,
      explanation:
        "跨版本跳跃升级是常态，只测相邻版本会漏掉整条迁移链；用例还要断言数据仍在、新列有默认值、索引存在，否则不报错但数据丢了的问题发现不了。",
    },
  ],

  "transactions-index": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "同一段读代码在回滚日志模式下会被写事务阻塞，在 WAL 模式下不会。根本差别是？",
      options: [
        "WAL 模式用快照实现多版本并发，回滚日志模式用锁实现串行化",
        "WAL 模式没有事务，所以读永远不会被写阻塞，一致性靠应用层保证",
        "回滚日志模式的读会加排他锁，WAL 模式的读加共享锁，两者锁类型不同",
        "两者都依赖 READ COMMITTED 隔离级别，差别只在日志文件写在什么位置",
      ],
      answer: 0,
      explanation:
        "SQLite 没有读已提交这一档：回滚日志靠锁把读写串行化，WAL 靠快照让读者看到开始时刻的版本；讨论隔离级别前必须先确认用的是哪种日志模式。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "余额扣减用默认的 DEFERRED 事务，高并发下偶发在提交阶段才报 SQLITE_BUSY，之前读到的数据全部作废。正确改法是？",
      code: "BEGIN IMMEDIATE;\nSELECT balance FROM account WHERE id = 7;\nUPDATE account SET balance = balance - 100 WHERE id = 7;\nCOMMIT;",
      options: [
        "把 synchronous 设为 OFF，减少提交时的 fsync 开销，忙错误自然消失",
        "增加连接数，让多个写者并行，用吞吐换掉单个事务的等待时间",
        "在 SQL 里加 ORDER BY，让所有事务按相同顺序拿锁，避免交叉等待",
        "改用 BEGIN IMMEDIATE，把写锁竞争提前到事务开头",
      ],
      answer: 3,
      explanation:
        "DEFERRED 在第一次写时才升级锁，冲突暴露得最晚、重试成本最高；IMMEDIATE 把等待放到事务入口，读-改-写的失败形态从提交失败变成可预期的排队。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "某应用的 -wal 文件涨到 800MB 且不再缩小，查询延迟缓慢上升，重启后又恢复正常。最可能的原因与处理是？",
      code: "sqlite3 app.db \"PRAGMA wal_checkpoint(PASSIVE);\"\n# 返回的 busy 非 0，说明仍有旧读者挡住 checkpoint",
      options: [
        "WAL 文件损坏，应删掉 -wal 与 -shm 后重启，让库重新生成日志文件",
        "有长读事务或未关闭的游标钉住旧快照，checkpoint 无法推进",
        "自动 checkpoint 阈值过低，应把 wal_autocheckpoint 调成 0 关闭自动检查点",
        "磁盘满了导致 WAL 无法写入，清理空间后文件会自动缩小到正常大小",
      ],
      answer: 1,
      explanation:
        "checkpoint 必须保留旧读者需要的帧，长读事务会让 WAL 只增不减，所有读都要在更长的帧链里查找；所以事务里不要做网络请求或等用户输入。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "对 (user_id, created_at) 建了复合索引，下列哪条查询无法用它定位数据？",
      options: [
        "WHERE user_id = 1，只用到最左列，索引可以定位区间",
        "WHERE user_id = 1 AND created_at > 100，等值列加范围列，正好是标准用法",
        "WHERE created_at > 100，只按第二列过滤，无法定位索引区间",
        "WHERE user_id = 1 ORDER BY created_at，过滤与排序都能由索引完成",
      ],
      answer: 2,
      explanation:
        "复合索引按最左前缀匹配，只按第二列过滤时无法定位区间；范围条件之后的列也不能再用于定位，只能用于覆盖或排序。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "列表接口用 LIMIT 100 OFFSET 9900 翻到第 100 页时突然变慢十倍，改成游标分页后恢复恒定。原因是？",
      code: "SELECT id, amount FROM orders\nWHERE user_id = ? AND id < ?\nORDER BY id DESC LIMIT 20;",
      options: [
        "LIMIT 会强制使用临时 B-Tree 排序，OFFSET 越大排序越慢，成本非线性",
        "OFFSET 需要先扫描并丢弃前 offset 行，成本随偏移线性增长",
        "OFFSET 超过 1000 后 SQLite 会退化为全表扫描，并把结果物化到临时文件",
        "游标分页利用了覆盖索引，而 OFFSET 无法使用索引，只能走表扫描",
      ],
      answer: 1,
      explanation:
        "大偏移分页的成本是线性扫描加回表，翻得越深越慢；游标分页用上一页最后一个排序键做起点，每次都是索引区间扫描，代价与页深无关。",
    },
  ],

  "kv-datastore": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "冷启动时主线程首次调用 getSharedPreferences，一个 300KB 的 XML 让首帧延迟 80ms，之后读取都很快。机制是？",
      options: [
        "每次 getString 都会读一次磁盘，文件越大越慢，所以应该缩小单个键的值",
        "apply 的写盘任务阻塞了主线程，首次读取时正好在等队列排空",
        "首次访问会把整个 XML 解析成 Map，解析发生在调用线程上",
        "系统对 SharedPreferences 文件做了加密，首次读取要解密整个文件才能建 Map",
      ],
      answer: 2,
      explanation:
        "慢的总是第一次：全量解析并把键值驻留内存，此后读的是 Map；优化方向是异步化首次加载、合并文件与减少键数量，而不是换解析器。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "启动阶段连续调用 15 次 apply 写入不同开关，首帧后出现明显卡顿，甚至偶发 ANR。最准确的解释是？",
      options: [
        "apply 是同步写盘，每次调用都会阻塞主线程直到数据落盘，所以次数一多就 ANR",
        "每次提交都可能重写整个 XML，任务在单线程队列里堆积，生命周期节点会等待",
        "apply 触发了 GC，因为每次提交都要新建一个 Editor 对象，短时间分配过多",
        "MMKV 的文件锁与 SharedPreferences 冲突，两个库同时写同一个目录时互相等待",
      ],
      answer: 1,
      explanation:
        "写入量与键数量成正比而非改动字节数，连续 apply 等于把整个文件写了十几遍；合并成一次提交，或把写入挪到首帧之后，是最便宜的优化。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "某应用用 MMKV 存支付进度与草稿，崩溃后用户反馈最近一步丢失。正确判断是？",
      options: [
        "MMKV 每次写都 fsync，丢失只可能来自磁盘故障，与框架语义无关",
        "MMKV 不支持 long 类型，写入时被截断成 int，进度值溢出后看起来像丢失",
        "必须开启多进程模式才能保证持久性，单进程模式的写入只在内存里生效",
        "MMKV 不保证崩溃前最后一批写入落盘，文件损坏时还可能整体丢弃",
      ],
      answer: 3,
      explanation:
        "mmap 加增量写换来微秒级写入，代价是持久性降级；金额、进度、草稿这类数据应放在带事务与 fsync 语义的存储里，例如 SQLite。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "把 2MB 的缓存索引塞进 DataStore，改一个布尔开关要 40ms，低端机上更久。原因是？",
      options: [
        "DataStore 每次更新都全量重写文件并用临时文件原子替换，成本随体积线性增长",
        "DataStore 会对每个键单独 fsync，键越多越慢，与文件总大小关系不大",
        "DataStore 不支持布尔类型，写入时走了兼容路径，每次都要做一次类型转换",
        "DataStore 每次读都会重新解析整个文件，写慢其实是读慢，和更新流程无关",
      ],
      answer: 0,
      explanation:
        "原子替换的对象是整个文件，所以写入延迟与体积成正比；经验阈值在一百 KB 以内，超过就该用 Room，或按变更频率拆分文件。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "两个进程都要读写同一份开关配置，且业务上可以接受最后写入者获胜。选型上正确的判断是？",
      code: "val kv = MMKV.mmkvWithID(\"settings\", MMKV.MULTI_PROCESS_MODE)\nkv.encode(\"theme\", \"dark\")",
      options: [
        "SharedPreferences 的多进程模式仍然可靠，只要在读之前调用 reload 刷新缓存",
        "DataStore 支持多进程，只需额外加一把文件锁就能保证两个进程互不覆盖",
        "只有 MMKV 提供了受支持的多进程方案，用文件锁加校验，但没有事务语义",
        "任何键值存储都不支持多进程，必须改成 socket 或 ContentProvider 转发",
      ],
      answer: 2,
      explanation:
        "SharedPreferences 的跨进程只是每次读重新加载文件，既慢又不保证一致；DataStore 明确不支持多进程。若不能接受最后写入者获胜，就该收敛到单进程或换带事务的数据库。",
    },
  ],

  "media-bitmap": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一张 4000×3000 的 JPEG 只有 2MB，按 ARGB_8888 解码后却占了近 48MB。正确解释是？",
      options: [
        "解码器会先把文件解压到临时文件，占用等于文件大小的二十多倍，用完才释放",
        "解码内存等于宽乘高乘每像素字节，与压缩文件大小无关",
        "JPEG 解码会在堆里额外保留一份原始压缩数据，用于渐进式刷新与二次解码",
        "48MB 是磁盘上的缓存文件，不是内存占用，把缓存清掉就能降下来",
      ],
      answer: 1,
      explanation:
        "4000×3000×4 字节约 48MB，压缩率只影响文件体积；这也是列表缩略图按原图尺寸解码最容易造成 OOM 的原因。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "用 inJustDecodeBounds 量到 4000×3000，控件只需要 400×300，把 inSampleSize 设为 10 后实际解码尺寸仍偏大。原因是？",
      code: "val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }\nBitmapFactory.decodeFile(path, bounds)\nvar sample = 1\nwhile (bounds.outWidth / (sample * 2) >= reqW) sample *= 2",
      options: [
        "inSampleSize 必须小于 8，超过 8 会被解码器忽略，所以 10 等于没有设置",
        "inJustDecodeBounds 会重置采样率，必须在第二次解码时重新设置一遍",
        "采样只对 PNG 生效，JPEG 走的是另一条解码路径，采样率被直接丢弃",
        "解码器按二的幂处理采样率，非二的幂会被向下取整",
      ],
      answer: 3,
      explanation:
        "采样率按二的幂向下取整，非二的幂会被降级；要精确尺寸应在解码后再缩放，而量尺寸本身只读文件头，几乎不花像素内存。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "Android 8.0 之后出现图片相关 OOM，Java 堆转储看起来很正常，堆分析工具也找不到大对象。最可能的原因是？",
      options: [
        "像素分配在 native 堆，OOM 判定基于进程整体内存，堆转储里看不到这部分",
        "Bitmap 被压缩存储，Java 堆里只有一个句柄，所以堆转储看起来很小",
        "OOM 来自线程栈溢出，与图片无关，堆分析工具自然不会报大对象",
        "图片被放进了磁盘缓存，堆里本来就没有，应该去检查磁盘占用而不是内存",
      ],
      answer: 0,
      explanation:
        "8.0 起像素由系统在 native 侧统一记账，要看进程 PSS 与图形内存；只盯 Java 堆会误判为没有泄漏，这也是问题集中在低内存机型上的原因。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "列表快速滑动时频繁掉帧，已有按字节数计量的 LruCache，命中率也不低。进一步最有效的优化是？",
      options: [
        "把 LruCache 容量再调大一倍，命中率上来之后就不会再掉帧",
        "把图片格式全部换成 WebP，解码更快，CPU 时间下降自然就不卡了",
        "引入位图池复用像素内存，减少分配与回收带来的抖动",
        "把解码线程优先级提到最高，让它抢占渲染线程的 CPU 时间片",
      ],
      answer: 2,
      explanation:
        "缓存解决命中率，池解决分配抖动：反复申请与释放大块像素会触发 GC 与内存整理，Glide 的活动资源缓存加位图池正是针对这一点。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "播放器解码后把每一帧 readPixels 回 CPU 做滤镜再上传纹理，1080p 下稳定掉帧。根本原因是？",
      code: "player.setVideoSurfaceView(surfaceView)   // 解码帧直接进图形缓冲区\n// 滤镜放到 shader 里做，避免 readPixels 回读",
      options: [
        "解码器分辨率不足，应换成支持 4K 的硬解，软解在 1080p 下必然掉帧",
        "音频轨与视频轨没有对齐，合成器在等音频时钟，视频帧被反复重排",
        "缓冲策略太短，应加大缓冲区，让解码器提前准备更多帧来平滑抖动",
        "像素离开显存走了一次 CPU 往返，应让解码器输出到 Surface 并在着色器里变换",
      ],
      answer: 3,
      explanation:
        "一次 1080p 的 CPU 侧格式转换就要几毫秒，而 30fps 的整帧预算只有 33ms；零拷贝的核心判断标准就是像素有没有离开过显存。",
    },
  ],

  "ondevice-landscape": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "评审会上有人主张端侧算力更强所以推理一定更快，这个判断错在哪里？",
      options: [
        "端侧的收益来自延迟、隐私、带宽与边际成本，峰值算力一定低于数据中心",
        "端侧算力确实更强，只是内存更小，所以模型必须裁小，与收益来源无关",
        "端侧唯一的收益是省电，其他指标与云端持平，算力高低并不重要",
        "端侧与云端的算力完全相同，差别只在网络往返，谁的带宽大谁更快",
      ],
      answer: 0,
      explanation:
        "端侧换来的是无 RTT 的交互延迟、数据不出设备、省带宽与趋近于零的边际成本；把峰值算力当卖点，会在方案评审时把取舍方向带偏。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "相机预览稳定 30fps，团队把单帧模型预算按 33.3ms 来设计，实机上必然掉帧。正确的预算口径是？",
      options: [
        "33.3ms 全部给模型，其余环节与推理并行，不占用同一帧的时间预算",
        "应当按 16.7ms 设计，因为屏幕是 60Hz，帧周期要按屏幕刷新率来算",
        "整帧周期是 33.3ms，但 Sensor 出图、3A、美颜与编码已占去大半",
        "预算与帧率无关，只取决于模型大小，帧率只影响丢帧之后的观感",
      ],
      answer: 2,
      explanation:
        "帧预算是整条流水线的约束，模型只是其中一段；先把每段的毫秒数写进设计文档，再决定输入分辨率、模型宽度与量化位宽，顺序不能颠倒。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "在 LiteRT、ONNX Runtime、ExecuTorch 之间选型，最该比的指标是？",
      options: [
        "模型文件后缀与转换脚本用什么语言写，决定了导出链路的长短",
        "算子覆盖、量化表达与委托边界，以及启动开销与可观测性",
        "谁在公开榜单上的精度最高，精度是端侧选型唯一可靠的指标",
        "谁的社区 star 更多，生态活跃度决定长期维护成本，其余可以后补",
      ],
      answer: 1,
      explanation:
        "引擎差异不在能否跑通，而在算子覆盖、量化表达方式与 delegate 切图边界；这三点直接决定回退次数、精度基线与线上可观测性。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "云边级联方案只处理了完全断网，弱网下云端请求 5 秒才超时，期间 UI 一直转圈。正确做法是？",
      code: "if (local.confidence >= plan.threshold && cost < plan.budget) return local;\nif (net.Available() && cloud.Run(frame, plan.timeout).ok) return remote;\ntelemetry.Report(Fallback{plan.variant, cost.count()});\nreturn local;",
      options: [
        "把超时调成 30 秒，等云端返回，反正级联的精度一定比本地结果高",
        "弱网时直接关闭功能并提示用户，避免返回低置信结果造成误判",
        "只在 Wi-Fi 下启用级联，用网络类型判断代替超时与降级设计",
        "把预算与超时做成一等参数，三条降级路径都定义返回值与打点",
      ],
      answer: 3,
      explanation:
        "降级路径要在写代码前定清楚：上云失败到底返回本地低置信结果还是要求重试；阈值还应做成服务端可调参数，用影子流量验证覆盖率。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "团队维护了一份高端机走大模型、其余走小模型的机型白名单，新机型上市后出现整批设备变慢。更好的方案是？",
      options: [
        "把白名单扩充到覆盖所有在售机型，每季度人工维护一次即可",
        "启动时探测 SoC、内存、后端与算子覆盖，生成能力画像并从服务端换配置",
        "所有机型统一用最小模型，保证任何设备都不会变慢，体验一致",
        "按用户地理位置下发不同模型，发达地区用大模型，其余用小模型",
      ],
      answer: 1,
      explanation:
        "白名单永远滞后于机型上市，也无法表达驱动版本差异；能力探测加配置化下发能把设备差异变成数据，还要求配置本身可灰度、可回滚、可缓存。",
    },
  ],

  "model-formats": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "模型导出成功、在设备上也能加载，但输出明显不对。最该先怀疑的三处差异是？",
      options: [
        "文件后缀、压缩方式与目录权限，三者任一不匹配都会让输出整体偏移",
        "模型的训练轮数与学习率，训练不足会让导出后的数值范围发生变化",
        "设备的 CPU 频率与内存容量，算力不足时算子会被替换成近似实现",
        "算子集与属性映射、布局约定、量化表达",
      ],
      answer: 3,
      explanation:
        "格式本质上是图 IR、权重与元数据的打包，跨框架差异集中在这三处；它们都不会让加载失败，却会静默改变数值。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把 ONNX opset 从 11 升到 13 后，模型能加载、能推理，但某一层输出变了。最可能的原因与对策是？",
      code: "model = onnx.load(\"model.onnx\")\nprint([(o.domain, o.version) for o in model.opset_import])\n# 导出端与运行时固定同一 opset，升级时跑逐层基线",
      options: [
        "opset 升级只影响文件大小，输出变化一定是随机噪声，多跑几次就一致",
        "算子默认属性发生变化，例如 Softmax 的默认 axis 从 1 改成 -1",
        "opset 升级会强制重新训练权重，因为旧权重在新语义下不再收敛",
        "必须把模型转成 TFLite 才能避免这个问题，ONNX 运行时不做版本兼容",
      ],
      answer: 1,
      explanation:
        "opset 变化常常只改默认属性，不报错却改数值：Softmax 的 axis、ReduceSum 的 axes 输入化、Resize 的坐标变换模式都是典型例子。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "对 Conv+BN 做折叠后，某分支的输出与折叠前不一致。最可能违背了哪条前提？",
      options: [
        "BN 必须处于推理模式且统计量已冻结，卷积输出只能有 BN 这一个消费者",
        "卷积核必须是 1×1，3×3 的核无法与 BN 的逐通道缩放对齐",
        "必须先做 int8 量化再折叠，浮点状态下折叠会引入额外的舍入误差",
        "卷积的 padding 必须为 0，带 padding 时偏置的吸收会改变边界像素",
      ],
      answer: 0,
      explanation:
        "折叠是把 BN 的逐通道仿射吸收进卷积权重与偏置，属于纯代数变换；若 BN 还有别的消费者，或统计量仍在更新，折叠就会改变其他分支看到的数值。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "网络里有十几处 NCHW 与 NHWC 之间的转换，端侧耗时比预期高很多。正确的优化方向是？",
      options: [
        "把这些转换全部删掉，让后端自己适配，布局是后端实现细节",
        "统一改成 NCHW，因为 ONNX 默认如此，后端会自己做最优转换",
        "把布局作为图属性做全局分配，只在图边界保留一次转换",
        "把转换放到 GPU 上执行即可，GPU 带宽高，转换开销可以忽略",
      ],
      answer: 2,
      explanation:
        "一次 56×56×128 的转换就要读写整块张量，十几处叠加会吃掉 delegate 带来的收益；是否转换还要比较转换成本与目标后端在该布局下的加速比。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "端到端输出 cosine 达到 0.999，但检测框整体偏移，评审仍要求逐层对拍。理由是？",
      code: "for meta, u, v in zip(outputs, ref, new):\n    print(meta.name, cosine(u, v), abs(u - v).max())\n# 找到第一个 cosine 掉下 0.9999 的节点，再查该算子的属性映射",
      options: [
        "深层网络会平滑局部错误，端到端指标可能掩盖某一层的完全错位",
        "cosine 只能衡量幅值，不能衡量方向，所以对检测框偏移完全不敏感",
        "cosine 的计算需要浮点，设备上不支持，端侧只能用逐层对拍代替",
        "逐层对拍可以替代任务指标，只要每层都对，端到端一定正确",
      ],
      answer: 0,
      explanation:
        "某一层错位后，后续层可能把错误平滑成整体相似；验收要定位首次发散点，再回到 padding 模式、ceil_mode、axis 默认值这些属性映射上查。",
    },
  ],

  "quantization-calibration": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把 ReLU 之后的激活从非对称量化改成对称量化（zero_point 固定为 0），精度反而下降。机制是？",
      options: [
        "对称量化不支持 int8，只能用于 fp16，所以精度与延迟同时退化",
        "激活全为正，对称量化会让负半轴格点空置，有效分辨率下降",
        "对称量化的 scale 一定更大，容易在深层累加时溢出，表现为精度崩塌",
        "对称量化无法做 per-channel，只能整层共用一个 scale，误差被放大",
      ],
      answer: 1,
      explanation:
        "仿射量化里非对称能完整利用 256 个格点，适合分布偏斜的激活；对称省掉零点补偿、实现更简单，代价是分辨率浪费，所以通常只用于权重。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "为了让精度更好，把激活也改成 per-channel 量化，结果在目标 NPU 上反而变慢。原因是？",
      options: [
        "激活逐像素动态范围不同，硬件难以用一条向量指令支持逐通道 scale",
        "per-channel 会增加模型体积，体积变大导致访存变慢，与量化本身无关",
        "per-channel 会让权重被迫变成 fp32，定点路径被整体绕过，算力下降",
        "NPU 只支持 per-tensor 的权重，激活的粒度可以任意设置",
      ],
      answer: 0,
      explanation:
        "权重的通道间幅度差异大且静态，per-channel 几乎总能降误差；激活是运行期逐像素产生的，逐通道 scale 破坏向量化，通常仍用 per-tensor 加更好的校准。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "模型用验证集做校准、范围估计用 min-max，上线后逆光场景掉点严重。最可能的两条原因是？",
      options: [
        "int8 不支持逆光图像，逆光场景的动态范围超出 8 位能表达的上限",
        "校准样本太少导致权重被冻结，模型没有机会适应逆光下的分布",
        "校准集与验证集重叠导致高估，且 min-max 被离群点拉大步长",
        "逆光场景必须改用 fp32 权重，int8 的量化噪声在低照度下会被放大",
      ],
      answer: 2,
      explanation:
        "校准集必须与验证集隔离并覆盖真实分布；min-max 对离群点极敏感，一个极亮像素就能把步长拉大，常用 percentile 截断或 KL 校准换回分辨率。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "同一份 int8 模型在 CPU 与 NPU 上输出存在系统性 1 个 LSB 的偏差。最可能的原因是？",
      code: "int64_t prod = int64_t{acc} * M0;\nint64_t q = (prod + (int64_t{1} << (shift - 1))) >> shift;  // 固定舍入，跨后端一致\nreturn int8_t(std::clamp<int64_t>(q, -128, 127));",
      options: [
        "int32 累加器在 NPU 上不生效，累加被降级成 int16，溢出后整体偏移",
        "权重被重新训练过，两次导出的权重本来就不同，偏差与运行时无关",
        "两端的输入归一化参数不同，与量化无关，检查预处理即可定位",
        "两端的 requantization 舍入方式不同，例如 half-away 与 half-even",
      ],
      answer: 3,
      explanation:
        "requantization 用定点乘子加右移，累加在 int32、乘法在 int64；舍入模式不统一就会出现固定方向的偏差，表现为整网系统性偏亮或偏暗。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "量化后总体 top-1 只掉 0.3%，但夜间切片掉了 8 个点，发布评审是否可以通过？",
      options: [
        "可以，总体指标在容差内，切片掉点属于正常波动，观察一周再说",
        "可以，只要再跑一次端到端 cosine 达标，就说明局部误差被平滑掉了",
        "不可以，精度回归必须按任务切片看，总体指标会掩盖局部崩塌",
        "不可以，任何掉点都必须回到 fp32，量化方案在端侧没有实用价值",
      ],
      answer: 2,
      explanation:
        "回归要分逐层、任务切片、端到端三层；夜间、方言、小目标这类切片的崩塌往往比总体指标更能代表线上体验，容差与样本量应写进模型卡。",
    },
  ],

  "operators-kernels": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把 3×3 卷积实现成 im2col 加 GEMM 后，小通道层的性能反而下降。正确解释是？",
      code: "// 每个输出像素做 Cin*K*K 次乘加；算术强度随 Cin 上升\n// Cin 大 -> 接近算力受限；depthwise 与小通道 -> 带宽受限",
      options: [
        "GEMM 不支持 3×3 卷积，窗口重叠会让矩阵乘的 K 维无法对齐",
        "im2col 会改变数值精度，重排过程中的中间缓冲没有做对齐",
        "卷积即带数据重排的 GEMM，通道少时重排成本会盖过复用收益",
        "小通道层必须用 Winograd，乘法次数少，能弥补重排带来的开销",
      ],
      answer: 2,
      explanation:
        "通道少时 GEMM 维度退化成狭长矩阵，微内核利用率骤降，而 K² 倍的数据膨胀照付；这类层应改用隐式 GEMM 或直接卷积。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "一个 1×112×112×64 的 fp32 特征图做整层 im2col，展开后约 29MB，端侧耗时反而上升。正确做法是？",
      options: [
        "按输出 tile 分块，在块内做 on-the-fly 展开，或改用隐式 GEMM",
        "把 fp32 换成 fp64 提高精度，精度上去了，重排的误差就不再累积",
        "把 im2col 结果写入磁盘再读回，用顺序 IO 换掉内存里的随机写",
        "增加线程数即可覆盖额外内存开销，带宽会随核数线性增长",
      ],
      answer: 0,
      explanation:
        "整层 materialize 放不进 L2，9 倍膨胀的读写会吃掉 GEMM 的复用收益；分块展开让展开块留在缓存里，才谈得上收益。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "给 stride=2 的卷积层开启 Winograd 后，速度下降且 fp16 精度变差。原因是？",
      options: [
        "Winograd 会改变卷积核数量，stride=2 时核被复制成两份，计算量翻倍",
        "Winograd 需要 int8 才生效，fp16 下变换矩阵无法表示分数系数",
        "Winograd 只能用于 1×1 卷积，3×3 的 tile 缓冲放不进寄存器",
        "Winograd 只适合 stride=1 的 3×3，且变换矩阵含分数系数",
      ],
      answer: 3,
      explanation:
        "F(2,3) 把 36 次乘法降到 16 次，但换来更多加法、变换与中间缓冲；stride>1、dilation、非 3×3 都不适用，所以通常按层由 autotune 决定是否开启。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "把论文里的 NEON 微内核 tile 参数照搬到目标机型，性能出现断崖式下跌。最可能的原因是？",
      code: "int32x4_t acc0 = vdupq_n_s32(0);\nfor (int k = 0; k < KC; k += 16)\n    acc0 = vdotq_s32(acc0, vld1q_s8(act + k), vld1q_s8(w0 + k));\n// 累加器要常驻寄存器；超出寄存器预算就会 spill",
      options: [
        "NEON 不支持 int8，只能跑 fp32，所以 int8 的 tile 参数必然失效",
        "寄存器数量不够导致 spill，tile 尺寸必须按目标架构实测确定",
        "预打包会让权重精度下降，误差累积后触发慢路径，性能断崖下跌",
        "线程数设得太少，微内核没有被喂满，与 tile 尺寸没有关系",
      ],
      answer: 1,
      explanation:
        "微内核的上限由向量宽度与寄存器数量共同决定，spill 会让性能断崖式下跌；tile 参数与线程数应一起在目标机型上 autotune 并固化配置。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "MobileNet 里 depthwise 层占了 40% 的时间，却只贡献不到 5% 的 FLOPs。优化优先级应是？",
      options: [
        "它是带宽受限的，优先与后续 pointwise 融合并按 NHWC 向量化",
        "换更快的 GEMM 内核，把 depthwise 也展开成矩阵乘，复用成熟微内核",
        "降低输入分辨率到四分之一，计算量与带宽同步下降，收益最直接",
        "把 depthwise 也做 im2col 展开，让所有卷积走同一条优化路径",
      ],
      answer: 0,
      explanation:
        "算术强度接近 1–2 FLOP/byte，几乎必然带宽受限；融合省掉中间特征图往返最有效，通道不是 16 的倍数时尾部退化成标量循环，损失可能超过 20%。",
    },
  ],

  "transformer-kv-cache": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "batch=1 的 decode 每 token 约 30ms，而加速器算力远未跑满。瓶颈在哪？",
      options: [
        "采样器的随机数生成，每步都要做一次多项式采样，开销被低估",
        "线程调度开销，单 token 的计算太短，线程唤醒比计算本身更贵",
        "矩阵乘的算力不足，decode 的 FLOPs 其实与 prefill 同量级",
        "权重与 KV 要从 DRAM 搬进缓存，单步下限约等于字节数除以带宽",
      ],
      answer: 3,
      explanation:
        "decode 的矩阵乘退化成矩阵向量乘，算力用不上，时间几乎全花在搬运上；3B 参数 4bit 约 1.5GB，按 50GB/s 算单步下限就是 30ms，即 33 token/s 的天花板。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "把上下文上限从 4k 提到 32k，KV 内存与 prefill 中注意力部分的计算量分别大约怎么变？",
      options: [
        "两者都涨 8 倍，注意力的计算量与上下文长度是线性关系",
        "KV 涨 8 倍，注意力计算量涨约 64 倍",
        "KV 涨 64 倍，注意力涨 8 倍，内存是平方项而计算是线性项",
        "两者都不变，只影响 decode 的步数，长上下文只影响首 token",
      ],
      answer: 1,
      explanation:
        "KV 字节数与 token 数成正比，翻 8 倍上下文就是 8 倍内存；prefill 要做 S×S 的注意力，计算量随 S² 增长，约 64 倍。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "32 个 query head 的模型改用 8 个 KV head 的 GQA，KV 内存与质量上的预期是？",
      options: [
        "KV 降为四分之一，通常 uptrain 就能把精度损失控制在很小范围",
        "KV 降为三十二分之一，因为 query head 与 KV head 是整体共享的",
        "KV 不变，只是把多个 head 的计算合并，省的是算力而不是内存",
        "KV 降为四分之一，但必须从头重训全部权重，否则输出完全错乱",
      ],
      answer: 0,
      explanation:
        "GQA 让多个 query head 共享一组 K/V，内存按 H/H_kv 下降；注意力头冗余度较高，配合 uptrain 损失通常很小。MQA 把共享推到 1 个 KV head，省得更多但质量下降明显。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "多轮对话每次都把历史重新 prefill，首 token 延迟随轮次线性上升。最合适的结构改进是？",
      code: "const int logical = t / kBlock;\nconst int offset  = t % kBlock;\nconst int8_t* p = base + (block_table[logical] * kBlock + offset) * head_dim;",
      options: [
        "把上下文截断到 512 token，短上下文下首 token 延迟自然恒定",
        "把 decode 的 batch 调大，用批处理摊薄每轮 prefill 的固定开销",
        "用分页 KV 加前缀缓存，复用历史与系统提示的 block",
        "把模型换成更小的版本，参数量下降后 prefill 的耗时会同步下降",
      ],
      answer: 2,
      explanation:
        "分页把 KV 切成固定 block 按需分配，浪费不超过一个 block；前缀 block 可以跨轮共享（copy-on-write），首 token 延迟就只与新增文本有关。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "为了压内存，直接丢弃最老的 token 并只保留最近窗口，结果模型开始忘记开场设定的约束。更好的做法是？",
      options: [
        "把窗口调得更小，减少干扰信息，模型就不会被过期的内容影响",
        "保留 attention sink 加滑动窗口，或按累计注意力分数淘汰",
        "关闭 KV 量化以提升质量，量化噪声是遗忘开场指令的直接原因",
        "把采样温度调低，输出更确定，模型就不容易偏离最初的设定",
      ],
      answer: 1,
      explanation:
        "开场指令与系统提示往往承载关键约束，直接删最老 token 最容易踩坑；量化与淘汰都会累积误差，需要用困惑度与长文档 QA、指令遵循率分桶验证。",
    },
  ],

  "runtime-memory": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "模型权重 48MB，按峰值规划 arena 后，冷启动仍出现接近两倍权重的瞬时内存尖峰。最可能漏算了哪一块？",
      options: [
        "KV cache 随上下文增长，冷启动时已经按最大长度预分配了一整块",
        "加载阶段的解包、重排与校验临时缓冲，它与权重等大且未及时释放",
        "workspace 只在推理时存在，加载阶段不会申请，可以排除",
        "I/O 缓冲按帧分配，一帧的缓冲与权重同量级，加载时已经算进去了",
      ],
      answer: 1,
      explanation:
        "推理内存分权重、激活、workspace、KV 与 I/O 五块，但加载期的临时缓冲常被漏掉；解包与重排若不及时释放，峰值会凭空翻倍。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "arena 按 256 字节对齐规划，模型里有上千个小张量，规划出来的峰值比理论字节数多出几 MB。解释是？",
      options: [
        "arena 本身有固定的 4MB 头部，用于存放偏移表与对齐填充",
        "对齐会触发页缓存回收，内核在每次映射时重新整理页表",
        "小张量会被自动量化成更小的类型，规划时的字节数被向上取整",
        "对齐会导致内部碎片，小张量多时累积明显，要算进峰值",
      ],
      answer: 3,
      explanation:
        "对齐满足 SIMD 与 NPU DMA 要求，但每个张量向上取整的浪费会随张量数量累积；规划要按张量数量估算这部分开销，而不是只看总字节数。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "两个执行顺序都合法的 DAG，按图顺序执行的峰值比另一种顺序高 30MB。原因是？",
      code: "struct Live { size_t begin, end, bytes, offset; };\n// 区间不重叠即可复用同一偏移；峰值 = 所有活跃区间字节和的最大值",
      options: [
        "拓扑序会影响算子精度，不同的执行顺序会改变浮点累加的顺序",
        "图顺序会强制使用 fp32，另一种顺序允许 int8，因此内存不同",
        "峰值是时间轴上的最大值，先释放大张量的顺序能压低重叠区间",
        "另一种顺序减少了算子数量，算子少了，峰值自然就低",
      ],
      answer: 2,
      explanation:
        "把张量生命周期画成区间，问题就变成区间图着色；残差连接会把早期特征的生命周期拉得很长，它们才是峰值的主要贡献者。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "把推理线程数从 4 调到 8，单帧延迟反而上升，长跑后更明显。最可能的原因是？",
      options: [
        "线程数超过物理核导致上下文切换与缓存抖动，持续负载还会降频",
        "8 个线程会各自加载一份模型，权重被复制了八份，内存与带宽翻倍",
        "线程数增加会让量化失效，因为每个线程用自己的 scale 做反量化",
        "线程数超过 4 时 GPU 会被禁用，推理退回 CPU，延迟因此上升",
      ],
      answer: 0,
      explanation:
        "线程数通常取物理大核数或大核数加一，并给 GPU/NPU 驱动留出核心；超额订阅会争抢物理核，短时跑分看不出来，热降频后才暴露。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "同一进程 dumpsys meminfo 显示 RSS 800MB、PSS 300MB，系统仍在低内存时把它杀掉。正确理解是？",
      options: [
        "RSS 才是真实占用，PSS 只是估算，被杀说明内存确实超了",
        "被杀是因为 Java 堆超限，与 native 内存和共享页没有关系",
        "PSS 不包含 native 内存，所以两个数字没有可比性，应以 RSS 为准",
        "LMK 依据 PSS 与整机压力决策，共享页按比例分摊，要看峰值",
      ],
      answer: 3,
      explanation:
        "RSS 把共享库在每个进程里重复计算，PSS 按共享比例分摊，更接近系统感受到的回收压力；测试要采时间序列与峰值，而不是一次 adb 瞬时值。",
    },
  ],

  "hardware-acceleration": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "某模型 94% 的节点被 NPU 支持，端到端却比纯 CPU 慢。最可能的原因是？",
      options: [
        "剩余 6% 的节点把图切成多段，边界转换、拷贝与同步被反复支付",
        "NPU 不支持 int8，模型被整体反量化回 fp32，算力优势被抵消",
        "模型体积太大，加载超时后回退，端到端时间包含了重试的开销",
        "CPU 的频率被锁在最高档，对比时没有给 NPU 相同的频率条件",
      ],
      answer: 0,
      explanation:
        "一个 8MB 激活在两端往返一次就是 16MB 搬运，加上同步往往 1–3ms；切五段光边界就能吃掉 5–15ms，足以抵消算力优势。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "GPU delegate 首次推理 400ms，之后稳定在 12ms。正确的处理是？",
      options: [
        "首次慢是正常的，编译只发生一次，不需要在初始化阶段处理",
        "把 fp16 改成 fp32 可以消除首次开销，精度更高编译也更快",
        "shader 编译发生在首次推理，应在初始化阶段完成并缓存",
        "增加线程数可以并行编译，把首次的几百毫秒摊到多个核上",
      ],
      answer: 2,
      explanation:
        "移动 GPU 的 shader 编译可达几百毫秒，必须摊到初始化而不是首帧；纹理布局还要求 NHWC，遇到 NCHW 算子会插入转换，进一步拉高首帧成本。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "NPU 的 context binary 缓存键只用了模型哈希，驱动升级后复用旧缓存，个别机型开始出错误结果。正确做法是？",
      code: "const auto key = model_hash + \"@\" + driver_version;   // 驱动变了 key 必须变\nif (!cache.Contains(key)) cache.Put(key, CompileToContextBinary(graph));",
      options: [
        "关闭缓存，每次都重新编译，避免旧产物与新驱动不匹配",
        "缓存键要包含模型哈希与驱动、运行时版本，驱动变化时失效",
        "把 context binary 改成只读，只读文件不会被驱动重新解释",
        "改用 fp32 权重避免缓存问题，定点产物才是兼容性问题的根源",
      ],
      answer: 1,
      explanation:
        "context binary 与驱动版本强相关，旧缓存可能失效甚至算错；首次编译要数秒，所以不能简单关掉缓存，而是让键覆盖所有会影响产物的版本信息。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "NNAPI 自 Android 15 起废弃，工程上的合理策略是？",
      options: [
        "立即删除所有 NNAPI 代码路径，废弃的接口不应再出现在代码里",
        "所有设备统一改走 GPU delegate，用一套后端覆盖全部机型",
        "继续以 NNAPI 为主，等待厂商在新系统上恢复支持，减少分支",
        "NNAPI 保留为老设备路径，新设备优先走 QNN、Core ML 或 GPU",
      ],
      answer: 3,
      explanation:
        "存量设备仍有大量 Android 9–14，NNAPI 在这些系统上可用，新设备厂商已转向自有 SDK；多路径的代价是测试矩阵翻倍，要按系统版本与 SoC 分桶验证。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "同一模型在 CPU(fp32)、GPU(fp16)、NPU(int8) 上输出相差 1e-3，分类任务无感，深度估计却明显偏移。正确的验收方式是？",
      options: [
        "全后端统一用一个 cosine 阈值，阈值统一才能横向比较各后端",
        "按后端分别建精度基线，容差由任务指标反推并维护差异清单",
        "只测 CPU，其他后端以 CPU 为准强制对齐，差异大就不上线",
        "把三个后端的输出取平均，用集成的方式抵消各自的数值偏差",
      ],
      answer: 1,
      explanation:
        "fp16 累加、定点 requant 与 fp32 的数值行为本来就不同；容差要用任务指标反推，例如检测框偏移多少像素可以接受，并排查 GELU 查表这类近似实现。",
    },
  ],

  "evaluation-deployment": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "某接口均值 12ms，p99 是 210ms，用户仍抱怨卡顿。正确的解读是？",
      options: [
        "均值已经很低，抱怨来自网络抖动，与端侧推理的分布无关",
        "p99 高说明采样有误，样本量不足时 p99 本身就不稳定",
        "应当用最大值代替 p99 作为唯一指标，最大值最能代表最差体验",
        "1% 的慢请求被均值稀释，p99 才是长尾，门禁要盯 p99 与超时率",
      ],
      answer: 3,
      explanation:
        "平均值会把长尾抹平：1% 的 200ms 混进 99% 的 10ms 里，均值只涨不到 2ms，但用户每天都会遇到那 1%；报告还要给出样本量与置信区间。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "团队只报热启动 p50 为 9ms，上线后大量用户反馈第一次打开要一秒多。正确的度量口径是？",
      options: [
        "从调用 Invoke() 开始计时，之前的加载与初始化不属于推理耗时",
        "从用户点击开始，覆盖加载、初始化、编译与首次推理，冷热分开报",
        "只统计第二次及以后的启动，冷启动受系统缓存影响，不可比",
        "用平均值代替分位数，冷启动的样本少，分位数没有统计意义",
      ],
      answer: 1,
      explanation:
        "冷启动包含 mmap、delegate 初始化、context binary 或 shader 编译与首次推理的页缺失；只报热启动 p50 会系统性高估首屏体验。",
    },
    {
      chapter: 0,
      keyPoint: 2,
      q: "方案 A 瞬时功率 3W 持续 50ms，方案 B 瞬时功率 1W 持续 200ms。按端侧的评价口径，哪个更省电？",
      options: [
        "A 更省，能量约 150mJ；B 约 200mJ",
        "B 更省，因为功率更低，低功率意味着更少的发热与更长的续航",
        "两者相同，都是 150mJ，能量只看总时长不看功率",
        "无法比较，必须看 CPU 占用率，功率计读数不能直接换算能量",
      ],
      answer: 0,
      explanation:
        "功耗要用每次推理的毫焦来评价：3W×0.05s=150mJ，1W×0.2s=200mJ；再乘以每天调用次数才是对续航的真实影响，只看瞬时功率会得出相反结论。",
    },
    {
      chapter: 0,
      keyPoint: 3,
      q: "模型灰度按纯随机 1% 放量，结果低端机上的严重掉帧被整体数据稀释，没能触发回滚。正确做法是？",
      options: [
        "把放量比例提高到 10%，样本变多后问题自然会在总体指标里显现",
        "只在内测群验证即可，内测用户的机型覆盖比随机灰度更全面",
        "按机型、SoC、系统版本与地域分桶，守门指标含耗电与业务负向",
        "直接全量，出问题再回滚，灰度本身会拉长问题暴露的时间",
      ],
      answer: 2,
      explanation:
        "纯随机分桶会让低端机样本被高端机稀释；分阶段灰度每阶段至少观察一个完整业务周期，越界自动回滚，且回滚只切模型与配置、不依赖发版。",
    },
    {
      chapter: 0,
      keyPoint: 4,
      q: "端侧模型的日志里记录了原始语音转写文本，调试开关默认打开且没有任何授权提示。正确做法是？",
      options: [
        "数据最小化：日志脱敏、调试开关默认关闭且需授权，再加签名校验",
        "只在崩溃时上传完整日志，崩溃是低频事件，泄露风险可以接受",
        "把日志加密后上传到服务器，加密之后就不再属于敏感数据",
        "端侧模型本身不可信，所以无需防护，攻击者总能拿到模型文件",
      ],
      answer: 0,
      explanation:
        "隐私靠最小化与端侧闭环，原始输入只在内存停留必要时间；端侧模型是攻击者可触达的资产，还要防模型提取、对抗样本与文件篡改。",
    },
  ],
};
