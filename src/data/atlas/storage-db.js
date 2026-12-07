// Native Atlas · 域 41—48：IO、存储与数据库
// 叙述约定：先讲机制，再讲代价，最后给失败形态与测量手段。

export const STORAGE_DB_TOPICS = [
  {
    id: "linux-io-pagecache",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "文件描述符、page cache 与一次 read 的真实路径",
    subtitle: "write 返回不等于落盘，read 命中不等于读过磁盘。",
    minutes: 40,
    difficulty: 3,
    tags: ["fd", "page-cache", "mmap", "O_DIRECT", "fsync"],
    keyPoints: [
      "fd 是进程 fd 表的下标，指向系统级 struct file；fork 与 dup 共享偏移，独立 open 各自独立",
      "buffered write 只把数据拷进 page cache 并标脏，落盘由回写线程异步完成",
      "mmap 与 read/write 共用同一份 page cache，差异在拷贝次数与缺页路径",
      "O_DIRECT 绕过缓存换取零拷贝，代价是对齐约束与失去预读",
      "fsync 的保证只覆盖文件，目录项的持久化要单独 fsync 目录",
    ],
    sections: [
      {
        type: "p",
        text: "文件描述符不是文件本身，它只是进程 fd 表里的一个下标。下标指向系统级的 open file description（内核里的 struct file），后者持有偏移量、打开标志与引用计数，再往下才指向 inode 与 dentry。fork 之后父子共享同一个 struct file，所以共享偏移；两次独立 open 得到两个 struct file，偏移各自独立。日志类程序如果多线程共用一个 fd 又用 lseek 加 write，就会写出互相覆盖的字节；pread 与 pwrite 显式带偏移、不碰共享游标，才是并发写的正确姿势。close 只是把引用计数减一，真正的释放发生在最后一个引用消失时；dup 出来的两个 fd 同样共享偏移，在 /proc/self/fd 里能看到它们指向同一个表项。",
      },
      {
        type: "p",
        text: "一次 read 在内核里走的路比多数人想象的长。系统调用进入 vfs_read，按 fd 找到 struct file，转给 file->f_op->read_iter；ext4 与 f2fs 都走 generic_file_read_iter，它先在 inode->i_mapping 的 xarray 里按页号找页。命中就直接 copy_to_user 返回，全程不碰块设备；未命中则分配页并触发预读，把当前页与后面一整段窗口一起提交给块层。预读窗口会随顺序访问自适应增长，所以顺序扫描通常越读越快。顺序读的第二、第三次 read 往往只是内存拷贝，而 4KB 随机读几乎每次都要等一次完整的 IO 往返。这个差别在手机上表现为：同一份数据换一种访问顺序，耗时能差一个数量级。",
      },
      {
        type: "code",
        title: "共享偏移与显式偏移",
        language: "c",
        code: `int fd = open("/data/local/tmp/append.log", O_RDWR | O_CREAT, 0600);

// fork 后父子共享同一个 struct file，lseek 的结果互相可见
off_t end = lseek(fd, 0, SEEK_END);
if (fork() == 0) {
    // 子进程用 write 会从父进程当前的 offset 继续写
    write(fd, "child\\n", 6);
    _exit(0);
}

// 想各写各的，用 pwrite 显式带偏移，不触碰共享游标
pwrite(fd, "parent\\n", 7, 4096);`,
      },
      {
        type: "p",
        text: "page cache 的账记在 inode 上，而不是进程上。一个文件页被缓存后，页框同时挂在 inode 的 address_space 里；多个进程读同一文件共享同一份页，所以它既是缓存，也是进程间事实上的共享内存。脏页由内核 flusher 线程按 dirty_background_ratio 在后台回写，脏页比例超过 dirty_ratio 时 write 会被拉住做前台回写，这就是写入突然从微秒级掉到毫秒级的原因。内存紧张时内核优先回收干净的 file-backed 页，脏页必须先回写才能回收，所以大量脏页会让后续内存分配一起变慢。Android 的 f2fs 还有自己的 checkpoint 机制，把脏页、元数据与 fsync 语义绑在一起，这是同一段代码在 f2fs 与 ext4 上延迟表现不同的原因之一。",
      },
      {
        type: "p",
        text: "write 的语义是整条链上最容易被误读的一环。buffered write 先把用户数据拷进 page cache、标脏，然后返回成功；此刻数据既不在磁盘上，也不在 journal 里。更麻烦的是延迟分配：块可能到回写时才真正分配，于是 ENOSPC 完全可能在 write 返回成功之后、fsync 时才爆出来。所以「写完就断电」与「写完 fsync 再断电」是两个不同的可靠性等级，中间隔着的正是那次回写。要求持久化的地方，必须把 fsync 当成写入协议的一部分，而不是收尾动作；每写一条就 fsync 的吞吐会比批量提交低两个数量级，日志类系统因此普遍采用追加一批、提交一次的结构。",
      },
      {
        type: "table",
        headers: ["方式", "数据拷贝", "page cache", "对齐要求", "典型场景"],
        rows: [
          ["read/write", "2 次（内核与用户之间）", "参与", "无", "常规文件读写、流式处理"],
          ["mmap", "0 次（缺页后直接访问）", "参与", "页对齐", "大文件随机访问、只读资源"],
          ["O_DIRECT", "0 次（DMA 直达用户缓冲）", "绕过", "逻辑块对齐，常为 4KB", "自建缓冲池的数据库、日志"],
          ["sendfile/splice", "0 次 CPU 拷贝", "参与", "无", "静态文件服务、大文件转发"],
        ],
      },
      {
        type: "p",
        text: "mmap 把文件区间映射进用户地址空间，第一次访问触发缺页，filemap_fault 把 page cache 的页装进页表，之后读写就是普通的内存访问。它省掉一次内核到用户的拷贝，也省掉系统调用，适合大文件随机访问与只读资源。代价有三个：缺页开销不可控且会打断流水线；MAP_SHARED 的写要 msync 才谈得上回写，时机不直观；文件被 truncate 后访问越界页会直接收到 SIGBUS，这个错误没有返回值可以接，只能靠信号处理或事先保证文件不被截断。MAP_PRIVATE 走写时复制，改的是匿名页，永远不会回到文件，这一点常被误用成「改了内存文件就变了」。",
      },
      {
        type: "p",
        text: "O_DIRECT 让块层把用户缓冲区直接作为 DMA 目标，绕过 page cache，因此地址、长度、偏移都要按逻辑块对齐，否则返回 EINVAL；很多设备实际要求 4KB 对齐。它省掉一次拷贝，却失去预读与缓存聚合，小随机写往往比 buffered 更慢，适合自己有 buffer pool 与调度策略的系统而不是普通应用。sendfile 与 splice 走另一条路：数据留在内核的页里，只传描述符，支持 scatter-gather DMA 时连 CPU 拷贝都省掉，这是静态文件服务与大文件转发的标准做法。更进一步的 io_uring 把提交与完成放进共享环，继续砍系统调用，但 Android 的内核版本与 SELinux 策略并不总是放行。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "fsync 管不到目录项",
        text: "新建文件后只 fsync 文件本身是不够的：内容落了盘，目录项还可能在内存里，掉电后你会得到一个内容完好、名字却消失的文件。正确顺序是写临时文件、fsync 文件、rename、再 fsync 目录。Android 的 Java 层没有直接 fsync 目录的 API，这就是 AtomicFile 与部分配置写入在极端掉电下仍有窗口的原因。",
      },
      {
        type: "h",
        text: "顺序与随机的差距来自介质",
      },
      {
        type: "p",
        text: "顺序与随机的差距来自介质，而不是 API。机械盘一次寻道约十毫秒，SATA SSD 的 4KB 随机读约几十到一百微秒，UFS 更好但仍是顺序带宽的百分之一量级。所以把随机小 IO 合并成顺序大 IO 几乎总是划算的：日志式追加、批量提交、预分配文件，本质都是在把随机变成顺序。测量时不要只看吞吐，要看 IOPS、队列深度与延迟分布，因为移动端的瓶颈经常是尾延迟而不是平均值；P99 与 P50 差十倍时，用户感知到的是 P99，而报表上写的是平均值。",
      },
      {
        type: "code",
        title: "把一次读拆开看",
        language: "bash",
        code: `# 看实际走了哪些系统调用、各花多久
strace -f -T -e trace=openat,read,pread64,mmap,msync,fsync ./reader

# 顺序读与 4K 随机读的差距
fio --filename=/data/local/tmp/blob --size=256m --bs=4k --rw=randread --iodepth=32 --direct=1 --runtime=10
fio --filename=/data/local/tmp/blob --size=256m --bs=1m --rw=read --iodepth=8 --direct=1 --runtime=10

# 脏页与回写压力
grep -E "Dirty|Writeback:" /proc/meminfo`,
      },
      {
        type: "p",
        text: "把这几个选择串成一条决策链：小于一页、频繁随机改的数据走 buffered write 加显式 fsync；只读的大资源走 mmap；只追加的日志走 buffered 追加加批量 fdatasync；只有自己实现了对齐缓冲池与 IO 调度，才轮到 O_DIRECT。选错的典型症状很直接：小文件随机写用了 O_DIRECT，吞吐反而下降；把 mmap 当成持久化手段，进程退出后文件内容根本没变；在循环里逐条 fsync，写入速度掉到每秒几十条。判断标准不是 API 先不先进，而是访问模式是否匹配它的假设。",
      },
      {
        type: "p",
        text: "Android 上真正让人觉得 IO 慢的场景，多半不是磁盘本身，而是主线程做了同步读写、或者 fsync 落在滑动与点击的关键路径上。StrictMode 能抓到主线程的 read 与 write，但抓不到在子线程里同步等 fsync 的情况，那要靠 Perfetto 看线程状态与阻塞栈。把 fsync 从每次写改成批量提交、把随机小写合并成追加、把首屏不需要的读取推迟，这三件事的收益通常比换硬件大得多。另外，f2fs 在低空间时的垃圾回收会显著拖慢写入，磁盘将满时的性能不能当作常态指标；同样，刚开机时的存储加密与 dex 优化也会抢占 IO，冷启动第一屏的测量结果要单独看。",
      },
    ],
    interview: [
      {
        q: "write 返回成功，数据就一定写到磁盘了吗？",
        a: "不一定。buffered write 只是把用户缓冲拷进 page cache 并标脏，返回时数据还在内存里，回写由 flusher 线程异步完成。要保证落盘必须调用 fsync 或 fdatasync，而且之后还要考虑存储设备自身的写缓存，严格场景需要带 FUA 的写或显式 flush。更隐蔽的是延迟分配：块可能到回写时才分配，ENOSPC 会在 fsync 阶段才暴露，而不是在 write 阶段。所以「写完就断电」与「写完 fsync 再断电」属于两个不同的可靠性等级。",
        level: "高频",
      },
      {
        q: "mmap 和 read/write 应该怎么选？",
        a: "mmap 省掉一次内核到用户的拷贝，适合大文件随机访问与只读资源，缺页由内核按需装载，代码也更简洁。代价是缺页开销不可控，文件被 truncate 后访问越界页会直接收到 SIGBUS，没法用返回值处理，而且 MAP_SHARED 的修改要 msync 才谈得上持久化。read/write 的语义更线性、错误可捕获，配合预读在顺序读上并不慢。真正决定性能的是访问模式是否顺序、是否命中缓存，而不是这两个 API 谁更高级。",
        level: "高频",
      },
      {
        q: "fsync 与 fdatasync 的差别在哪里？",
        a: "fdatasync 只保证文件数据以及之后能正确读回数据所必需的元数据，主要是文件大小；fsync 还要把 mtime、ctime 这类元数据一起落盘。只改内容不改大小的场景下，fdatasync 能少一次元数据日志提交，在 ext4 上差别明显，在 f2fs 上则取决于 checkpoint 策略。选哪个取决于你能否接受「内容正确、时间戳可能是旧的」。数据库的 WAL 提交通常用 fdatasync，正是因为它只关心数据与长度。",
        level: "进阶",
      },
      {
        q: "O_DIRECT 为什么要求对齐，不对齐会发生什么？",
        a: "O_DIRECT 让块层把用户缓冲区直接作为 DMA 目标，内核必须保证一次传输在页与缓存行上的一致性，因此要求地址、长度与文件偏移落在逻辑块边界上，不满足就返回 EINVAL。常见要求是 512 字节偏移对齐、长度按逻辑块取整，很多设备实际按 4KB 校验。除了对齐，O_DIRECT 还会失去 page cache 与预读，小随机写往往比 buffered 更慢。它适合自己有缓冲池和调度策略的系统，而不是普通应用的文件写入。",
        level: "进阶",
      },
      {
        q: "描述一次 4KB 随机读从应用到设备的完整路径。",
        a: "read 进入内核后经系统调用表到 vfs_read，按 fd 找到 struct file，调用 f_op->read_iter；generic_file_read_iter 在 address_space 的 xarray 里查页号，未命中则分配页并触发 readpage 或预读，构造 bio 提交给块层。块层调度器合并排序后交给 UFS 驱动，驱动把命令写进门铃寄存器；设备完成 DMA 后发中断，块层回调结束 bio，页被标记为最新；最后 copy_to_user 把 4KB 拷回用户缓冲并返回。整条路径上有一次可能的阻塞与唤醒、一次 DMA、一次中断，以及预读可能带来的额外读放大。",
        level: "系统",
      },
      {
        q: "线上反馈列表滑动卡顿，怀疑是 IO，你怎么定位？",
        a: "先打开 StrictMode 的 detectDiskReads 与 detectDiskWrites，确认主线程上是否真有同步 IO；再用 Perfetto 抓五秒 trace，看主线程与 RenderThread 的阻塞栈是否落在 read、fsync 或 open 上。确认是 IO 之后要区分对象：小配置文件首读、图片解码、数据库查询的路径完全不同，优化手段也不同。接着用 iostat 判断设备是否已经饱和，用 /proc/meminfo 的 Dirty 与 Writeback 判断是不是回写风暴。最后才谈优化：把 fsync 移出关键路径、把随机小写改成追加、或者干脆预加载。没有测量就说 IO 慢，基本等于没定位。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "父进程 open 一个文件后 fork，父进程先 read 4 字节，子进程紧接着 read 4 字节，子进程读到的是？",
        options: ["文件最前面的 4 字节", "第 5 到第 8 字节", "取决于文件系统类型", "取决于是否以 O_APPEND 打开"],
        answer: 1,
        explanation:
          "fork 复制的是 fd 表，表项指向同一个 struct file，偏移量保存在 struct file 里，因此父子共享游标。只有各自独立 open 才会得到两个 struct file，从而各自从 0 开始。",
      },
      {
        q: "一次 buffered write 返回了期望的字节数，此时的数据状态是？",
        options: ["已写入磁盘并持久化", "在 page cache 中，磁盘块可能尚未分配", "已写入 journal，等待提交", "已通过 DMA 直达设备"],
        answer: 1,
        explanation:
          "buffered write 只完成用户空间到 page cache 的拷贝并标脏。延迟分配意味着块可能到回写时才分配，所以 ENOSPC 会在 fsync 阶段才出现。",
      },
      {
        q: "MAP_SHARED 映射的文件被另一个进程 truncate 到更小，访问已被截掉的页会怎样？",
        options: ["读到全零", "返回 EIO 错误码", "进程收到 SIGBUS 信号", "内核自动重新映射剩余部分"],
        answer: 2,
        explanation:
          "越界页在页表中仍然有效，但底层文件页已不存在，缺页处理失败会向进程发送 SIGBUS。这是 mmap 特有的失败形态，无法通过检查返回值捕获。",
      },
    ],
  },
  {
    id: "android-storage",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "从 /data/data 到 MediaStore：Android 存储的分层与权限",
    subtitle: "分区存储不是换一条路径，而是重画了应用与文件系统的边界。",
    minutes: 38,
    difficulty: 3,
    tags: ["ScopedStorage", "MediaStore", "SAF", "FUSE", "FileProvider"],
    keyPoints: [
      "内部存储随卸载删除且受文件级加密保护，外部私有目录无需权限但可能消失",
      "Android 10 默认开启分区存储，Android 11 强制生效并用 FUSE 拦截共享目录",
      "写新媒体要先插入 IS_PENDING=1 的占位记录，写完再转正",
      "SAF 返回 content:// URI，跨重启使用必须持久化授权",
      "file:// 外发在 targetSdk 24 之后直接抛 FileUriExposedException",
    ],
    sections: [
      {
        type: "p",
        text: "Android 的存储先按「谁拥有这份数据」分层，而不是按路径分层。内部存储 /data/data/<包名> 在多用户设备上实际是 /data/user/0/<包名> 的软链，下面有 files、cache、code_cache 与 no_backup 四个约定目录，随卸载清理、受文件级加密保护，是所有私有数据的默认位置。外部私有目录 /storage/emulated/0/Android/data/<包名> 不需要任何权限，但它在用户卸载、SD 卡移除或系统清理时都可能消失，而且 MediaStore 不会索引它。共享目录 Pictures、DCIM、Download 属于用户的文件，应用只是参与者，不是所有者。把这三个层次混为一谈，是绝大多数存储 bug 的起点。",
      },
      {
        type: "p",
        text: "分区存储的时间线必须和 targetSdk 一起记。API 29 默认开启 scoped storage，但可以用 requestLegacyExternalStorage 临时退出；API 30 强制生效，requestLegacy 被忽略，preserveLegacyExternalStorage 只对升级安装生效；API 33 把 READ_EXTERNAL_STORAGE 拆成 READ_MEDIA_IMAGES、READ_MEDIA_VIDEO、READ_MEDIA_AUDIO；API 34 又加了「仅选择部分照片」的 READ_MEDIA_VISUAL_USER_SELECTED。修改别的应用创建的媒体文件需要额外写入授权，系统会给一次确认弹窗。Android 12 起应用可以直接往 Download 集合写文件并指定 RELATIVE_PATH，不需要任何存储权限，这进一步削弱了特殊权限的必要性。每提升一次 targetSdk 就改一次行为，所以存储问题永远要连着 targetSdk、设备版本与安装方式一起看。",
      },
      {
        type: "code",
        title: "用 IS_PENDING 占位，避免半成品进相册",
        language: "kotlin",
        code: `val values = ContentValues().apply {
    put(MediaStore.Images.Media.DISPLAY_NAME, "shot_001.jpg")
    put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg")
    put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/Atlas")
    put(MediaStore.Images.Media.IS_PENDING, 1)      // 扫描器先不收录
}
val resolver = context.contentResolver
val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values)
    ?: return
try {
    resolver.openOutputStream(uri)?.use { out ->
        bitmap.compress(Bitmap.CompressFormat.JPEG, 92, out)
    }
    values.clear()
    values.put(MediaStore.Images.Media.IS_PENDING, 0) // 写完才转正
    resolver.update(uri, values, null, null)
} catch (e: IOException) {
    resolver.delete(uri, null, null)
}`,
      },
      {
        type: "p",
        text: "Android 11 起 /sdcard 由 FUSE 守护进程接管：VFS 收到 open、read、write 后先转给用户态的 MediaProvider，由它按分区存储规则判定路径归属与权限，再落到真实文件系统。代价是每次文件操作多一次用户态往返与一次 binder 调用，小文件随机读的延迟明显上升；系统用 passthrough 模式让部分操作直接落到下层，并复用页缓存缓解，但直接拿路径访问共享存储已经不再等于直接访问块设备。这也解释了为什么同一段拷贝代码在 Android 10 与 11 上测出来的结果差很多，而同一台设备读写应用私有目录却几乎不变。",
      },
      {
        type: "p",
        text: "MediaStore 是媒体集合的索引，不是文件系统。写一张新图片的正确流程是：先插入一条 IS_PENDING=1 的记录拿到 uri，再往这个 uri 写流，写完把 IS_PENDING 置 0 让扫描器正式收录，中途失败就删掉记录。这样相册里不会出现半张图，也不需要手动触发扫描。RELATIVE_PATH 从 API 29 起可用，DATA 列已废弃，不要再拼绝对路径；查询要用 Bundle 的分页参数，别把几万条记录一次拉进 CursorWindow。还要注意媒体库有延迟，刚写完立刻查可能查不到，这是索引异步更新的正常现象，不是写入失败。",
      },
      {
        type: "p",
        text: "跨应用分享文件要走 FileProvider：在 manifest 里声明 provider 与 file_paths，用 getUriForFile 生成 content:// URI，再配 FLAG_GRANT_READ_URI_PERMISSION。直接传 file:// 在 targetSdk 24 之后会抛 FileUriExposedException，因为接收方拿到的路径可能指向你的私有目录，系统不允许用这种方式绕过沙箱。authority 要全局唯一，路径映射要尽量窄，别把整个 files 目录暴露出去。分享大文件时还要注意授权只在这次 Intent 的生命周期内有效，接收方拖到第二天再读就会失败。",
      },
      {
        type: "p",
        text: "还有一类容易忽略的边界是直接启动。设备刚开机、用户还没解锁时，凭据加密存储不可用，只有设备加密存储可读。闹钟、电话这类要在解锁前工作的应用，得把最小状态放进 createDeviceProtectedStorageContext 的目录，其余数据等解锁后再迁移过去。把数据库或配置全放在凭据加密区，又想在开机广播里读，拿到的必然是 IOException。这个坑在真机上很难复现，因为开发时设备几乎总是已解锁状态。",
      },
      {
        type: "p",
        text: "MediaStore 只覆盖图片、视频、音频与下载，而且只能拿到系统认可的媒体列。用户手里的 PDF、压缩包、工程文件不在它的模型里，这时要用 SAF：ACTION_OPEN_DOCUMENT 让用户挑一个文件，应用拿到 content:// URI 与一次性读权限。URI 授权默认只到进程结束，想跨重启继续用必须 takePersistableUriPermission，并处理用户撤销授权后抛出的 SecurityException。它的优点是权限模型干净：用户选了什么，你就只能访问什么，不需要任何存储权限，也不存在越权扫描整张卡的可能。DocumentFile 用起来顺手，但每次调用 listFiles、getName、length 都是一次 ContentResolver 往返，递归遍历一个目录会放大成几百次 IPC，在慢设备上能卡出秒级延迟；能直接拿 DocumentsContract 的 documentId 就用它，批量查询用 query 一次取多个列。",
      },
      {
        type: "code",
        title: "SAF：持久化授权并按需映射",
        language: "kotlin",
        code: `val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
    addCategory(Intent.CATEGORY_OPENABLE)
    type = "application/pdf"
    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or
        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
}

// 回调里立刻持久化，否则进程重启后 uri 就失效了
context.contentResolver.takePersistableUriPermission(
    uri, Intent.FLAG_GRANT_READ_URI_PERMISSION
)

// 需要随机访问时映射区间，不要把整份文件读进内存
context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
    val channel = FileInputStream(pfd.fileDescriptor).channel
    val buffer = channel.map(FileChannel.MapMode.READ_ONLY, 0, pfd.statSize)
    parseHeader(buffer)   // 只碰需要的字节
}`,
      },
      {
        type: "table",
        headers: ["位置", "获取方式", "运行时权限", "卸载后", "备份", "可见范围"],
        rows: [
          ["内部私有", "getFilesDir() 等", "无", "删除", "默认包含", "仅本应用"],
          ["外部私有", "getExternalFilesDir()", "无", "删除", "可关闭", "仅本应用"],
          ["共享媒体", "MediaStore", "READ_MEDIA_*", "保留", "视设置", "所有应用可读"],
          ["用户文档", "SAF 选择器", "无（用户授权）", "保留", "视提供方", "被授权的应用"],
        ],
      },
      {
        type: "p",
        text: "权限层面，WRITE_EXTERNAL_STORAGE 在 API 30 之后对共享存储基本失效，READ_EXTERNAL_STORAGE 只对媒体读取还有残留意义；MANAGE_EXTERNAL_STORAGE 是特殊权限，要走设置页引导，应用商店对它有类目要求。Android 13 的细粒度媒体权限应该按功能申请：只换头像就别要视频权限。被拒绝后要区分「这次拒绝」与「永久拒绝」，后者只能引导用户去设置页，反复弹窗只会被系统记成骚扰。请求时机也要挑，进入相册页再要图片权限，比冷启动时一次性要五个权限的通过率高得多。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "requestLegacyExternalStorage 有明确的到期日",
        text: "它只在 targetSdk 为 29 时生效，一旦 targetSdk 提到 30 就彻底失效，而应用商店每年都要求提升 targetSdk。把所有路径依赖压在这个开关上，等于给自己定了一个具体的失效日期。正确做法是把文件访问按「自己的数据、共享媒体、用户选中的文件」三类重写，而不是等开关失效再救火。",
      },
      {
        type: "p",
        text: "迁移的实践顺序是：先盘点所有拼接路径的代码点，按上面三类归位；自己数据搬到 getExternalFilesDir 或内部存储，共享媒体改走 MediaStore，任意文件改走 SAF。已有文件要搬迁并去重，用长度、修改时间与内容摘要做幂等判断，再用一个迁移版本号记录进度，避免每次启动重复扫描。迁移期间要给用户可感知的进度与失败重试，而不是在启动时静默搬几个 GB。搬迁完成后旧目录要清理，否则用户会看到两份数据，卸载后空间也回收不掉。",
      },
      {
        type: "p",
        text: "空间与清理同样要按契约来。StatFs 只能看到文件系统的可用块，StorageManager.getAllocatableBytes 会把可回收的缓存算进去，两者结论可能差很多。getCacheDir 的内容随时可能被系统删掉，不能当持久存储；大文件下载先写 .part，校验长度与摘要后再 rename，才能避免用户拿到一个半截文件。系统在低空间时会主动清缓存并回调 onLowMemory，应用应该把清理做成可重入的，而不是只在设置页提供一个「清除缓存」按钮。写入前最好预留安全余量，把可用空间判断做成「预计大小乘以一点二」，否则并发写几个文件就会在中途撞上 ENOSPC，留下无法回滚的半成品。",
      },
    ],
    interview: [
      {
        q: "分区存储到底改变了什么？为什么不能再用绝对路径写共享目录？",
        a: "它把共享存储从「一个所有人可写的目录树」改成了「由 MediaProvider 仲裁的集合」。应用不再直接拥有 /sdcard 下任意路径的写权限，只能通过 MediaStore 插入记录、或通过 SAF 拿到用户授权的 URI。Android 11 起 FUSE 在每个文件操作上做归属判定，即使你能拼出一条路径，open 也会被拒。根本原因是路径模型无法表达授权来源，而 URI 模型可以。",
        level: "高频",
      },
      {
        q: "MediaStore 的 IS_PENDING 解决了什么问题？",
        a: "它把「记录可见」与「内容就绪」拆成两步。插入时 IS_PENDING=1，记录对第三方应用不可见，你可以慢慢写流；写完置 0，记录才正式出现在相册里。没有它就会出现半张图、半个视频被扫描到，用户点开是损坏文件。它同时让失败清理变简单：写流异常就 delete 这条记录，不会留下孤儿文件。",
        level: "高频",
      },
      {
        q: "SAF 的 URI 为什么需要 takePersistableUriPermission？",
        a: "选择器给的授权默认绑定在这次任务或进程上，进程一死就失效，重启后再用同一个 URI 会抛 SecurityException。takePersistableUriPermission 把这个授权登记到系统，让应用在重启后仍然能访问，最多可持有数百个。它换来的责任是必须处理用户撤销授权与文件被删除的情况，不能假设 URI 永久有效。",
        level: "进阶",
      },
      {
        q: "为什么 Android 11 的共享存储 IO 变慢了？",
        a: "共享目录的访问从内核态的 sdcardfs 换成了用户态的 FUSE，每次 open、read、getattr 都要经过 MediaProvider 做路径与权限判定，小文件与随机读的往返成本明显上升。系统用 passthrough 模式让部分操作直接落到下层文件系统，并复用页缓存，所以大文件顺序读写的影响较小。测量时如果发现元数据操作占比高，基本就是这个原因。",
        level: "进阶",
      },
      {
        q: "如何把老应用的存储代码迁移到分区存储？",
        a: "先按数据归属分三类：应用私有的迁到内部存储或外部私有目录；属于用户媒体的改走 MediaStore，并补上 IS_PENDING 流程；任意文档改走 SAF。然后把所有拼路径的调用点替换成对应的抽象，旧文件做一次幂等搬迁并用版本号记录进度。最后按 targetSdk 30 以上做回归，重点测卸载重装、SD 卡移除、权限被撤销这三种边界。",
        level: "系统",
      },
      {
        q: "MANAGE_EXTERNAL_STORAGE 该不该用？",
        a: "绝大多数应用不该用。它要求用户在系统设置里单独授权，应用商店对申请类目有严格限制，通常只给文件管理器、备份、杀毒这类核心功能。普通应用完全可以用 MediaStore 加 SAF 覆盖需求，且体验更好。如果确实需要，也要做降级路径：没有这个权限时功能仍然可用，只是范围受限，而不是直接崩溃或空白页。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在 API 30 的设备上，应用想把自己生成的图片放进系统相册，正确做法是？",
        options: [
          "拼接 /sdcard/DCIM 路径直接写文件",
          "通过 MediaStore 插入记录并写入返回的 uri",
          "申请 MANAGE_EXTERNAL_STORAGE 后写文件",
          "写入 getExternalFilesDir 后手动通知相册",
        ],
        answer: 1,
        explanation:
          "分区存储下共享目录不能靠路径直写，必须经由 MediaStore 的记录与 uri；getExternalFilesDir 属于应用私有，不会进相册。MANAGE_EXTERNAL_STORAGE 是特殊权限，普通应用不应申请。",
      },
      {
        q: "关于外部私有目录 getExternalFilesDir，下列说法正确的是？",
        options: [
          "需要 WRITE_EXTERNAL_STORAGE 权限",
          "内容会被 MediaStore 索引",
          "随应用卸载删除，且存储可能被移除",
          "一定位于内部存储，不可被用户访问",
        ],
        answer: 2,
        explanation:
          "API 19 起访问应用自己的外部目录不需要权限，但它位于可移除的共享存储上，卸载时一并删除，且不会被 MediaStore 索引。",
      },
      {
        q: "把 content:// URI 通过 Intent 发给其他应用后，对方读取失败，最可能的原因是？",
        options: [
          "URI 必须转成 file:// 才能跨应用传递",
          "没有为该 URI 授予读权限标志",
          "接收方缺少 READ_EXTERNAL_STORAGE",
          "ContentProvider 必须先调用 notifyChange",
        ],
        answer: 1,
        explanation:
          "跨应用传递 content URI 需要 FLAG_GRANT_READ_URI_PERMISSION，接收方才能临时获得访问权。转成 file:// 在 targetSdk 24 之后会直接抛 FileUriExposedException。",
      },
    ],
  },
  {
    id: "file-safety-serialization",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "原子写、校验与序列化：让文件在掉电后仍然可读",
    subtitle: "rename 是原子的，但你写进去的字节不是。",
    minutes: 35,
    difficulty: 2,
    tags: ["atomic-write", "fsync", "checksum", "protobuf", "schema-evolution"],
    keyPoints: [
      "原子写等于临时文件加 fsync 加 rename，再补一次目录同步",
      "rename 只在同一文件系统内原子，跨分区会退化成复制加删除",
      "读的时候必须能判断完整性：魔数、版本、长度与尾部校验缺一不可",
      "JSON 没有类型契约，兼容性靠忽略未知字段与显式默认值约定",
      "Protobuf 的字段号就是契约，删字段必须 reserved，不能留给后人复用",
    ],
    sections: [
      {
        type: "p",
        text: "任何一次 write 都可能只完成一部分：进程被杀、磁盘写满、电源被拔。文件系统保证的是每个已提交块的完整性，而不是你的数据结构。所以持久化的第一原则是：先写一份不完整的副本，确认完整后再让它替换正式文件；第二原则是：读取时必须能判断这份数据是否完整，而不是假设它一定完整；第三条才是格式与性能。把顺序倒过来，就会得到格式很先进、数据却经常坏的系统。线上很多事故不是逻辑错，而是升级过程被杀，配置文件只写了一半。开发期用模拟器几乎遇不到这类问题，于是它只在线上低端机上发作，复现率低、日志也少。",
      },
      {
        type: "p",
        text: "原子写的标准四步是：写临时文件、fsync 临时文件、rename 到目标、fsync 目录。临时文件必须与目标同目录，否则 rename 会跨文件系统，退化成复制加删除，原子性直接消失。第三步依赖 POSIX 的 rename 语义：同一文件系统内它只改目录项，不会出现既不是旧的也不是新的中间态。第四步最容易被漏掉，目录本身也是文件，rename 改的是目录内容，不 fsync 目录就可能出现内容在、名字没了。Android 的 AtomicFile 用 .new 与 .bak 两个文件把这条路径封装了起来。",
      },
      {
        type: "code",
        title: "两阶段写入与 AtomicFile",
        language: "kotlin",
        code: `fun writeAtomically(target: File, bytes: ByteArray) {
    val tmp = File.createTempFile(target.name, ".tmp", target.parentFile)
    FileOutputStream(tmp).use { out ->
        out.write(bytes)
        out.fd.sync()              // 先把数据落盘
    }
    check(tmp.renameTo(target)) { "rename failed" }
}

// 或者直接用 AtomicFile：内置 .new 与 .bak 两阶段
val atomic = AtomicFile(File(dir, "profile.json"))
val out = atomic.startWrite()
try {
    out.write(bytes)
    out.fd.sync()
    atomic.finishWrite(out)        // 旧文件转 .bak，新文件转正
} catch (e: IOException) {
    atomic.failWrite(out)          // 删除半成品，保留旧文件
    throw e
}`,
      },
      {
        type: "p",
        text: "fsync 的代价决定了协议怎么设计。一次 fsync 在 UFS 上约零点几到几毫秒，低端 eMMC 可能十毫秒以上，每写一条就同步会让吞吐掉两个数量级。工程做法只有两类：批量提交，攒一批再一次 fsync；或者追加日志，先写记录再加一次 fsync，后台异步合并成主文件。SharedPreferences 与 DataStore 都选择了整文件重写加原子替换，所以它们适合几百 KB 以内的配置，不适合高频写入。另一个常被忽略的点是 fsync 的边界：它只保证这一个文件，不保证同目录其它文件的写入顺序，涉及多个文件的一致性需要额外的协议。选型时先算一次写入的字节数与频率，再决定用哪种协议。",
      },
      {
        type: "p",
        text: "读的时候要能区分完整与损坏，否则原子写只解决了一半问题。惯用的文件头是魔数、格式版本、负载长度，再在尾部放内容校验：写完数据才写校验和，这样任何截断都能被长度或校验发现。CRC32 足以发现随机位翻转，SHA-256 用于防篡改与跨端一致性校验，代价是计算量。发现损坏时不要尝试原地修复，直接回退到 .bak 或上一份快照，并上报一次事件；A/B 双份交替写能把最后一次写损坏的损失压到一次操作。相比之下，坏块与静默损坏更难防，定期读回并校验比只写不读可靠得多。",
      },
      {
        type: "table",
        headers: ["格式", "schema", "体积", "解析成本", "演进友好度", "典型用途"],
        rows: [
          ["JSON", "无，靠约定", "大", "中，需全量解析", "中，依赖忽略未知字段", "配置、接口、调试友好"],
          ["Protobuf", "有，字段号即契约", "小", "低，顺序扫描", "高，新增字段安全", "网络协议、结构化持久化"],
          ["FlatBuffers", "有", "中", "近零，按偏移直接访问", "中，改结构需重建", "mmap 资源包、游戏配置"],
          ["MessagePack", "无", "较小", "低", "中", "日志、轻量 RPC"],
        ],
      },
      {
        type: "p",
        text: "JSON 的问题不在语法，而在它没有类型契约。数字统一按双精度处理，超过 2 的 53 次方的整数跨语言时会静默丢精度；时间如果存本地时间字符串，换时区就错；null 与缺省值在不同库里语义不同；未知字段的默认行为也不一致。kotlinx.serialization 必须显式打开 ignoreUnknownKeys，否则服务端加一个字段，老客户端就会解析失败。这些都不是理论问题，是灰度发布时最常见的崩溃来源。",
      },
      {
        type: "code",
        title: "把兼容策略写进序列化配置",
        language: "kotlin",
        code: `@Serializable
data class Profile(
    val id: Long,
    @SerialName("display_name") val name: String,
    val avatar: String? = null,
    val schemaVersion: Int = 2,
)

val json = Json {
    ignoreUnknownKeys = true    // 服务端加字段不会炸
    encodeDefaults = true       // 默认值显式写出，便于排查
    explicitNulls = false
}

val text = json.encodeToString(Profile(1L, "Ada"))
val back = json.decodeFromString<Profile>(text)`,
      },
      {
        type: "p",
        text: "Protobuf 的契约是字段号，不是字段名。改名是安全的，改号等于换了一个字段；删除字段必须 reserved 号与名字，防止后来者复用，否则旧数据会被按新语义解析出错误值。proto3 的标量默认值不参与序列化，所以字段缺失与字段等于零值不可区分，需要区分时用 optional 或 oneof 包一层。向后兼容是新代码读旧数据，缺字段取默认；向前兼容是旧代码读新数据，靠跳过未知字段。两种兼容都要求你永远不改变已有字段的含义与类型。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "版本号要写进数据本身",
        text: "只在代码里记版本是不够的：老数据没有版本号，你无法判断它到底是 v1，还是损坏的 v2。每条记录或每个文件都应该自带 schemaVersion，读取时先看版本再决定用哪个解析器。版本号一旦发布就不能回收，删除旧解析器要等到确认没有存量数据。",
      },
      {
        type: "p",
        text: "写入协议要和数据规模匹配。几百 KB 的配置适合整文件重写加原子替换，实现简单、读取时一次解析；几十 MB 的数据就必须改成追加日志或分块存储，否则改一个字段就要重写整份。分块之后还要维护一个索引块，记录各段偏移与校验，索引块本身又成了新的原子写对象。这就是成熟系统最后都会长成一个微型存储引擎的原因：数据分块、索引单独提交、校验覆盖两级。自己实现时先把这三层想清楚，再挑序列化格式。",
      },
      {
        type: "p",
        text: "FlatBuffers 把解析从读取时移到了写入时：数据在 buffer 里的布局就是最终布局，读取只是按偏移取值，不需要构造对象树，因此可以直接 mmap 一个几百 MB 的资源包而不占堆。代价是构建必须倒序、可读性差、局部修改几乎等于重建，调试时看到的是一堆偏移量。它适合只读、大体积、对加载时间敏感的场景，不适合频繁变更的配置。把它当成更快的 JSON 是误解，它换的是「解析成本转移到写入端」。选它之前先确认读取次数远大于写入次数，否则构建成本会盖过收益。",
      },
      {
        type: "p",
        text: "工程上的兼容框架可以归纳成三条：写永远写最新版，读支持最近两三个大版本；升级逻辑写成 v1 到 v2 到 v3 的纯函数链，每一步单独测试；破坏性变更新建字段而不是复用旧字段，旧字段保留到确认无存量数据为止。上线前用真实的旧版本样本做回归，比在代码里推理可靠得多。还有一条经验：不要在同一个版本里既改结构又改语义，出问题时无法二分定位。",
      },
      {
        type: "p",
        text: "Android 的文件级加密已经覆盖了 /data 的静态数据，应用层加密主要防的是 root、备份导出与云同步泄漏。AES-GCM 的 IV 绝不能复用，每次随机 12 字节并随密文一起存；认证失败要当作篡改处理，而不是重试解密。密钥放 Android Keystore，不要硬编码在 so 或 BuildConfig 里；需要用户解锁才能使用的密钥，要设置 setUserAuthenticationRequired。加密之后仍然要做校验，两者解决的是不同问题。",
      },
    ],
    interview: [
      {
        q: "为什么原子写需要临时文件加重命名，直接覆盖写不行吗？",
        a: "直接覆盖写的过程中，文件长度会被截断再增长，任何时刻断电都可能留下一个既不是旧内容也不是新内容的状态，而且旧数据已经被破坏，无法回退。临时文件加 rename 把「写」和「切换」分开：写阶段完全不影响正式文件，切换阶段只有一次目录项替换。rename 在同一文件系统内是原子的，读者要么看到旧文件，要么看到新文件。这就是为什么所有可靠的配置存储都采用这个模式。",
        level: "高频",
      },
      {
        q: "fsync 之后为什么还要 fsync 目录？",
        a: "fsync 文件保证的是文件数据与 inode 元数据，新建文件的目录项属于父目录的内容，不在这个范围内。如果只 fsync 文件，掉电后可能出现内容完整但目录项丢失的情况，也就是文件凭空消失。fsync 目录会把目录的元数据与项写下去，rename 才真正可见。Android 的 Java 层没有直接 fsync 目录的 API，所以严格意义上仍有窗口，这也是 AtomicFile 之外还要业务层兜底的原因。",
        level: "进阶",
      },
      {
        q: "JSON 在跨版本兼容上最容易踩什么坑？",
        a: "三件事：未知字段、默认值、数字精度。未知字段需要显式忽略，否则新增字段会让老客户端崩；默认值在反序列化时可能覆盖掉业务上有意义的「未设置」状态；超过 2 的 53 次方的整数在双精度下会丢精度，跨语言传递 ID 时尤其危险。时间字段存 epoch 毫秒或带时区的 ISO8601，别存本地时间字符串。把这些约定写进序列化配置与单测，而不是靠 code review 记。",
        level: "高频",
      },
      {
        q: "Protobuf 删除一个字段的正确做法是什么？",
        a: "先确认没有线上数据还在用这个字段，然后把字段号与字段名都 reserved 掉，再删除代码里的引用。reserved 能防止后来者复用这个号，否则旧数据里的值会被新字段按不同语义解析，产生难以察觉的错误。如果你想保留语义又不想传值，可以改名并标记 deprecated，但字段号依然不能复用。这套规则的本质是：字段号是永久的命名空间，不能回收。",
        level: "进阶",
      },
      {
        q: "如何设计一套能长期演进的本地存储格式？",
        a: "文件头放魔数、格式版本与长度，尾部放校验；数据自带 schemaVersion，读取时先看版本再选解析器；升级写成串联的纯函数，每一步都有单测与旧样本；写永远写最新版，读兼容最近两三个大版本；破坏性变更新建字段，旧字段保留到确认无存量。再加一条运维约束：损坏时回退到备份并上报，而不是尝试修复。这套结构能让格式演进从「不敢动」变成「可以灰度」。",
        level: "系统",
      },
      {
        q: "应用层加密在已经有文件级加密的 Android 上还有意义吗？",
        a: "有，但目标不同。文件级加密防的是设备丢失后被离线读取，只要系统解锁了，进程就能读到明文。应用层加密防的是 root 后直接翻目录、备份被导出、以及云同步链路上的泄漏，密钥放在 Keystore 里还能绑定用户认证。代价是你会失去按文件随机读的能力，只能整段解密。所以通常只加密小体积的敏感数据，而不是整个数据库。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "下面哪种写入顺序能在掉电后保证要么是旧文件、要么是新文件？",
        options: [
          "直接打开目标文件，truncate 后写入，最后 close",
          "写临时文件、fsync、rename 覆盖目标",
          "写目标文件、fsync，失败时删除重写",
          "先写目标文件的后半段，再写前半段",
        ],
        answer: 1,
        explanation:
          "先写临时文件不影响正式文件，rename 在同一文件系统内原子替换目录项，因此读者只会看到完整的旧版或完整的新版。直接 truncate 写入会留下被破坏的中间态。",
      },
      {
        q: "把校验和放在文件尾部而不是头部，主要好处是？",
        options: [
          "读取时可以顺序预读，性能更好",
          "能发现写入被截断的情况",
          "可以减少文件头部的空间占用",
          "CRC32 在尾部计算更快",
        ],
        answer: 1,
        explanation:
          "校验和最后写入，意味着只有数据完整写完它才会存在。文件被截断时尾部缺失，读端立刻能判定不完整；若校验在头部，头写成功但数据没写完的情况无法区分。",
      },
      {
        q: "Protobuf 中把一个已发布字段删除后，最危险的做法是？",
        options: [
          "把字段标记为 deprecated 但保留",
          "把字段号与名字加入 reserved",
          "删除字段并把字段号留给新字段复用",
          "保留字段定义但停止写入",
        ],
        answer: 2,
        explanation:
          "复用字段号会让旧数据里的值被新字段按不同语义解析，产生静默错误。正确做法是 reserved 掉字段号与名字，永久不再使用。",
      },
    ],
  },
  {
    id: "sqlite-architecture",
    domainId: "storage-db",
    module: "数据库与查询",
    title: "SQLite 内部：page、B-Tree、WAL 与查询计划",
    subtitle: "一个 4KB 的页，决定了你所有查询的代价。",
    minutes: 42,
    difficulty: 3,
    tags: ["B-Tree", "WAL", "page", "EXPLAIN", "VACUUM"],
    keyPoints: [
      "整个库被切成固定大小的页，B-Tree 的每个节点就是一个页",
      "表以 rowid 为键聚簇，二级索引的叶子存 rowid，查非覆盖列要回表",
      "rollback journal 与 WAL 是两种提交协议，WAL 读写不互斥但只有一个写者",
      "EXPLAIN QUERY PLAN 里 SCAN 与 SEARCH 的差别就是有没有走索引",
      "VACUUM 重建整库，需要约两倍空间，不能当日常维护",
    ],
    sections: [
      {
        type: "p",
        text: "SQLite 是一个库，不是一个服务进程，所以它的分层直接暴露在你的调用栈里。最上面是 prepared statement 接口，prepare 把 SQL 文本交给 tokenizer 与 parser 生成语法树，再由 code generator 生成 VDBE 字节码；VDBE 是一台寄存器虚拟机，每条指令操作一个 cursor。cursor 下面是 B-Tree，负责在页之间导航；B-Tree 下面是 Pager，负责页缓存、日志与事务；最下面是 VFS，unix 实现最终调用 read、write 与 fsync。理解这条链，才能解释为什么一次查询会同时受索引、页缓存与提交策略影响，也才能判断一次变慢到底发生在编译期、检索期还是提交期。",
      },
      {
        type: "p",
        text: "连接层有一个常被忽略的事实：同一个连接内的页缓存共享，跨连接不共享。SQLite 用 pcache 按页号缓存页，容量由 cache_size 控制；多个连接打开同一个库时各自维护缓存，WAL 模式下靠共享内存索引保证读到一致的帧。所以多开连接对写路径没有收益，只会增加锁竞争与缓存冗余；连接池真正服务的是读多写少的场景。理解了这点，就不会用开连接数去解决写入慢的问题。",
      },
      {
        type: "p",
        text: "整个数据库被切成固定大小的页，默认 4096 字节。第一页开头 100 字节是文件头：魔数、页大小、读写版本、页数、freelist 头。每个 B-Tree 页有自己的头，第一个字节是页类型，随后是 cell 数量与 cell 指针数组；指针从页尾向前增长，cell 内容从页头向后增长，两者相遇就触发分裂。一条记录超过页容量时会溢出到 overflow 页链，这也是单行存大 blob 会让读放大的原因：读一行可能要追好几页。页大小在库创建时就固定，之后不能改；4KB 与设备扇区和文件系统块对齐，随机读一次正好一个页，选 8KB 反而会让小记录查询多读一倍数据，选择要看记录大小与访问模式。",
      },
      {
        type: "table",
        headers: ["页类型字节", "含义", "存什么"],
        rows: [
          ["0x0D", "表叶子页", "rowid 加完整记录，数据只在这一层"],
          ["0x05", "表内部页", "子页指针与分隔用的最大 rowid"],
          ["0x0A", "索引叶子页", "索引键加 rowid"],
          ["0x02", "索引内部页", "子页指针与分隔键"],
        ],
      },
      {
        type: "p",
        text: "普通表是一棵以 rowid 为键的 B-Tree，行数据只存在叶子页，所以它天然是聚簇的；INTEGER PRIMARY KEY 就是 rowid 的别名，不额外建索引。二级索引是另一棵树，叶子存索引列加 rowid，查询非覆盖列时必须拿 rowid 回表，再走一次从根到叶的下降。这就是回表的物理含义，也是覆盖索引能显著提速的原因：把查询需要的列都放进索引，就完全不用碰表。一次命中一千行的索引查询，可能意味着一千次回表，反而不如一次顺序扫描。优化器据此在走索引与全表扫之间做成本比较，但成本模型基于页访问次数的估算，不是真实 IO，这也是估算会失准的根源。",
      },
      {
        type: "p",
        text: "rollback 模式下，写之前先把原始页复制到 journal，改主库，提交时删除 journal，崩溃后用它回滚。WAL 模式下，改动追加到 wal 文件，提交只是写一条 commit 帧，读者按自己的 snapshot 读主库加 WAL，checkpoint 再把 WAL 合并回主库。WAL 的收益是读写不互相阻塞，代价是需要共享内存索引，所以不能放在网络文件系统上；checkpoint 需要等待没有旧读者，长事务会让 WAL 无限增长。Android 上 Room 默认就是 WAL。checkpoint 分 PASSIVE、FULL、RESTART、TRUNCATE 四档，自动 checkpoint 在 WAL 超过一千页时触发，但仍然受旧读者限制。",
      },
      {
        type: "code",
        title: "用命令行拆开一个库",
        language: "bash",
        code: `# 页大小、页数与空闲页
sqlite3 app.db "PRAGMA page_size; PRAGMA page_count; PRAGMA freelist_count;"

# 每张表的根页与建表语句
sqlite3 app.db "SELECT name, rootpage, sql FROM sqlite_schema;"

# 直接看第一页的文件头
xxd -l 100 app.db

# WAL 模式下的 checkpoint 状态
sqlite3 app.db "PRAGMA wal_checkpoint(PASSIVE);"`,
      },
      {
        type: "p",
        text: "EXPLAIN QUERY PLAN 的输出只有几种关键词：SCAN 表示全表或全索引扫描，SEARCH 表示用索引定位，USE TEMP B-TREE 表示要额外排序或去重，COVERING INDEX 表示不用回表。行数估算来自 sqlite_stat1，只有跑过 ANALYZE 才会更新，所以「明明有索引却全表扫」很多时候是统计信息过期。复合索引遵循最左前缀，范围条件之后的列不能再用于定位，只能用于覆盖。看计划时要按缩进读层级，外层驱动内层，顺序决定了循环次数。如果内层是 SCAN，循环次数会被放大成外层行数乘以全表大小，这类计划在数据量上来后会突然变慢，而且慢得没有先兆，因为它之前一直很快。",
      },
      {
        type: "p",
        text: "常见的索引失效模式有：列上套函数，比如把时间戳包进 date 函数；隐式类型转换，TEXT 列拿整数比较；前导通配的 LIKE；用 OR 连接不同列；复合索引跳过最左列；以及选择性极低的列，比如状态位。还有一种隐蔽的是排序方向不一致，索引只能用于过滤、不能用于排序，于是多了一次临时 B-Tree。每加一个索引，都应该用真实 SQL 跑一次计划对比。还有一类更隐蔽的失效来自参数绑定：把整数列和字符串参数比较，类型亲和性会做转换，索引同样用不上。",
      },
      {
        type: "code",
        title: "让索引同时吃掉过滤与排序",
        language: "sql",
        code: `-- 复合索引：等值列在前，范围与排序列在后
CREATE INDEX idx_msg_conv_time
    ON messages(conversation_id, created_at DESC);

EXPLAIN QUERY PLAN
SELECT id, body FROM messages
WHERE conversation_id = 42 AND created_at > 1700000000
ORDER BY created_at DESC LIMIT 50;
-- SEARCH messages USING COVERING INDEX idx_msg_conv_time

-- 统计信息过期时先 ANALYZE，再对比计划
ANALYZE messages;`,
      },
      {
        type: "callout",
        tone: "warn",
        title: "索引不是越多越好",
        text: "每个索引都是一棵额外的 B-Tree：插入要维护、更新要写多份、空间接近翻倍，planner 还可能在多个候选里选错。判断标准只有一个：EXPLAIN QUERY PLAN 里目标查询是否从 SCAN 变成 SEARCH、是否 COVERING。没有这个变化，索引就是纯成本。",
      },
      {
        type: "p",
        text: "DELETE 只把页放进 freelist，文件不会变小；频繁增删会让页分布稀疏，顺序扫描变慢。VACUUM 重建整个库，回收空间并重排页，但需要约两倍磁盘、会长时间持锁，而且会改变没有 INTEGER PRIMARY KEY 的表的 rowid。auto_vacuum 设为 INCREMENTAL 可以把回收摊到平时，用 incremental_vacuum 分次执行。生产环境里更常见的做法是控制单库大小、按时间分表，而不是定期跑 VACUUM。如果确实要跑，挑充电、空闲、界面不在前台的时机，并先确认剩余空间够用。",
      },
      {
        type: "p",
        text: "Android 上还有几个具体约束。Room 默认开启 WAL，SQLiteDatabase 用连接池支撑多读一写；CursorWindow 默认 2MB，一次查太多列或太多行会抛 CursorWindowAllocationException，分页是必须的。synchronous 在 WAL 下常用 NORMAL，掉电可能丢最后一个事务，但不会损坏数据库；FULL 每次提交都 fsync，写入延迟翻几倍。这些 pragma 要在打开连接时设置，查询时再改是无效的。另外要注意数据库文件与 WAL 的大小会随空闲页累积，卸载重装并不会清理它们，低端机上这一步经常是存储告警的来源。",
      },
      {
        type: "p",
        text: "测量顺序是先看计划、再看真实耗时。用 SQLiteStatement 包住循环可以测单条语句的稳态成本；page_count 乘 page_size 看库是否膨胀；adb shell dumpsys dbinfo 能看到每个库的页数、缓存命中与 WAL 大小。多数「SQLite 慢」的案例最后都落在缺索引、N+1 查询或主线程访问上，而不是引擎本身。把这些指标做成启动时的埋点，比线上出问题再猜要便宜得多。还要区分稳态与首次查询：连接建立、WAL 恢复与页缓存预热都会算进第一条语句，拿它当性能基线会得出错误结论。",
      },
    ],
    interview: [
      {
        q: "为什么说 SQLite 的表是聚簇索引？",
        a: "因为表本身就是一棵以 rowid 为键的 B-Tree，完整行数据存放在叶子页里，而不是单独放在一个堆上再由索引指向它。按 rowid 查询时，一次从根到叶的下降就能拿到整行。INTEGER PRIMARY KEY 直接复用 rowid，所以它天然聚簇且不额外占索引空间；而 TEXT 主键需要额外建唯一索引，查询要回表。这个结构决定了主键选择直接影响写入布局与顺序扫描性能。",
        level: "高频",
      },
      {
        q: "WAL 模式解决了什么问题，又引入了什么代价？",
        a: "它把提交变成对 WAL 文件的一次追加，读事务继续读自己的快照，因此读写不互相阻塞，写入的延迟也更稳定。代价有三点：需要共享内存索引支撑读端定位，所以不能放在网络文件系统上；同一时刻只允许一个写者；checkpoint 需要等旧读者退出，长事务会让 WAL 持续增长并拖慢后续读。Android 上表现为数据库目录越来越大、读越来越慢。",
        level: "高频",
      },
      {
        q: "EXPLAIN QUERY PLAN 里看到 SCAN 就一定要加索引吗？",
        a: "不一定。小表全扫可能比走索引更快，因为索引要多一次 B-Tree 下降加回表；查询返回比例很高时，顺序扫描的局部性更好。真正该关注的是行数估算与返回行数的比例，以及是否出现 USE TEMP B-TREE 这种额外排序。判断依据是实测耗时与扫描行数，而不是关键词本身。加索引前先用真实数据量跑一遍。",
        level: "进阶",
      },
      {
        q: "什么情况下覆盖索引能带来数量级的提升？",
        a: "当查询需要回表的行数很多、而索引列恰好覆盖了所有投影列与过滤列时。回表意味着每行一次从根到叶的下降加一次页访问，一千行就是一千次随机读；覆盖索引把这些访问压成一次索引区间扫描。典型场景是列表页只查 id 与标题，而索引建在过滤列加标题上。代价是索引变宽、写入变慢，所以要按查询建，而不是按表建。",
        level: "进阶",
      },
      {
        q: "VACUUM 为什么不能频繁执行？",
        a: "它要重建整个数据库：先创建一个新库，把数据逐页搬过去，再替换原文件，因此需要接近两倍磁盘空间，期间还会长时间持写锁。它同时会重排 rowid，如果代码里把 rowid 当稳定标识使用，会出现引用失效。对移动端来说，一次 VACUUM 可能意味着几秒钟的卡顿与一次完整的写放大。更稳的做法是控制单库大小、用增量 vacuum 分摊，或者按时间分库。",
        level: "系统",
      },
      {
        q: "一个查询在测试机上很快，线上却慢，你会查什么？",
        a: "先看数据量差异：测试库几千行、线上几百万行，planner 的选择可能完全不同。再看统计信息是否过期，线上很少跑 ANALYZE。然后看实际执行计划是否与预期一致，索引有没有因为类型转换或函数包裹失效。最后看并发与 IO：WAL 是否膨胀、是否与写入争抢、是否在低空间触发 f2fs 回收。把这四项按顺序排除，基本能定位到具体原因。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在 SQLite 中，普通表的二级索引叶子节点存储的内容是？",
        options: ["完整行数据", "索引列的值加对应 rowid", "指向表页的物理地址", "索引列的值加主键字符串"],
        answer: 1,
        explanation:
          "二级索引的键是索引列加 rowid，叶子只存这两部分。查询其它列时必须用 rowid 回表，这也是覆盖索引能省掉一次 B-Tree 下降的原因。",
      },
      {
        q: "关于 WAL 模式，下列说法正确的是？",
        options: [
          "写事务会阻塞所有读事务",
          "读事务会阻塞写事务",
          "允许多个读者与一个写者并发",
          "WAL 文件可以放在网络共享目录上",
        ],
        answer: 2,
        explanation:
          "WAL 下读走快照、写追加日志，读写互不阻塞，但同一时刻只允许一个写者。读端依赖共享内存索引定位帧，因此不能放在网络文件系统上。",
      },
      {
        q: "执行 DELETE 删除大量行后，数据库文件大小通常？",
        options: [
          "立即缩小到删除前的水平",
          "基本不变，页进入 freelist 供复用",
          "缩小一半",
          "变大，因为要记录删除日志",
        ],
        answer: 1,
        explanation:
          "删除只是把页标记为空闲并挂到 freelist，文件不会自动收缩。要回收空间需要 VACUUM 或开启增量 vacuum，前者重建整库、代价很高。",
      },
    ],
  },
  {
    id: "room-migration",
    domainId: "storage-db",
    module: "数据库与查询",
    title: "Room 的编译期契约与迁移工程",
    subtitle: "schema 是数据库的 API，迁移是不能回滚的发布。",
    minutes: 40,
    difficulty: 2,
    tags: ["Room", "Migration", "KSP", "schema", "MigrationTestHelper"],
    keyPoints: [
      "Room 用注解处理器在编译期解析 SQL 并与实体列比对，错误提前到构建阶段",
      "schema JSON 是迁移的基准，必须随代码提交进版本库",
      "identityHash 不匹配时 Room 直接拒绝打开，这是保护而不是 bug",
      "SQLite 的 ALTER TABLE 能力有限，改类型与加约束要走重建表",
      "每个历史版本都要用 MigrationTestHelper 实测，而不是只测上一版",
    ],
    sections: [
      {
        type: "p",
        text: "Room 不是运行时反射框架，而是注解处理器。KSP 读实体、DAO 与查询注解，生成表信息、DAO 实现与数据库实现类；SQL 在编译期就被解析，并与实体列逐一比对。列名写错、返回类型不匹配、缺类型转换器，都会在构建时报错，而不是等到线上某个查询返回空 Cursor。这个设计把数据库契约提前到了编译期，代价是构建变慢，以及生成代码出错时报错信息不够友好。排查问题时先看生成的实现类，往往比读注解更快定位。升级依赖后也要重新检查生成的 SQL，分页与关系查询的实现细节会随版本变化。",
      },
      {
        type: "p",
        text: "schema 导出是迁移体系的基准。配置好导出目录后，每次编译会生成一个以版本号命名的 JSON，里面是建表语句、索引、外键以及 identityHash。这个目录必须提交到版本库：它既是 code review 的对象，也是迁移测试的输入，还是自动迁移做结构比对的依据。没有它，后续任何一次迁移都只能靠猜，测试也无法验证从旧版本升上来之后结构是否正确。团队里如果有人把它加进忽略列表，等于把迁移能力关掉了。导出文件的每次 diff 就是一份结构变更记录，评审时能直接看到加了哪个索引、改了哪个默认值。",
      },
      {
        type: "code",
        title: "导出 schema 并让测试读到它",
        language: "kotlin",
        code: `// app/build.gradle.kts
ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
    arg("room.generateKotlin", "true")
}

android {
    sourceSets.getByName("androidTest")
        .assets.srcDir("$projectDir/schemas")
}`,
      },
      {
        type: "p",
        text: "打开数据库时，Room 会读 master 表里的 identityHash 与编译期生成的值比对，不一致就抛 IllegalStateException。它防的是两类错误：改了实体却没升版本，以及手写 SQL 建的表与实体对不上。看到这个异常不要立刻切到破坏性迁移，那只是把用户数据删掉换一个安静。先确认版本号、schema 文件与迁移列表是否一致，再决定是补一个迁移还是回滚这次发布。线上遇到它，说明已经有一批用户的库打不开了，优先级要按崩溃处理。排查时先看最近一次发布有没有同时改实体与版本号，再看是否有代码绕过 Room 直接执行了建表语句。",
      },
      {
        type: "table",
        headers: ["变更类型", "可用 DDL", "注意"],
        rows: [
          ["加列", "ALTER TABLE ADD COLUMN", "NOT NULL 列必须带 DEFAULT"],
          ["加索引", "CREATE INDEX", "大表上会长时间持锁"],
          ["改列类型", "无，需重建表", "建新表、拷数据、删旧表、改名"],
          ["删列", "DROP COLUMN（3.35 起）", "系统 SQLite 版本不可控，通常重建"],
          ["加外键或约束", "无，需重建表", "重建期间注意外键开关时机"],
        ],
      },
      {
        type: "p",
        text: "手写迁移最容易踩的是 SQLite 的 DDL 限制：不能改列类型，不能加约束，删列要 3.35 以后，而 Android 的系统 SQLite 版本随系统走，不能假设。所以改类型或加约束的标准动作是重建表：建一张新结构的表、用 INSERT SELECT 把数据搬过去、删旧表、把新表改名成旧名，最后补建索引与触发器。整个过程必须放在一个事务里，否则中途失败会留下半个库。重建大表时还要考虑内存与日志增长，必要时分批搬运。分批要按主键区间切，每批单独提交，否则一次大事务会把日志撑爆，失败后也回滚不掉。",
      },
      {
        type: "code",
        title: "用重建表的方式加约束",
        language: "kotlin",
        code: `val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL(
            "CREATE TABLE users_new (" +
                "id INTEGER PRIMARY KEY NOT NULL, " +
                "name TEXT NOT NULL, " +
                "created_at INTEGER NOT NULL DEFAULT 0)"
        )
        db.execSQL(
            "INSERT INTO users_new (id, name) " +
                "SELECT id, name FROM users"
        )
        db.execSQL("DROP TABLE users")
        db.execSQL("ALTER TABLE users_new RENAME TO users")
        db.execSQL(
            "CREATE INDEX index_users_created_at ON users(created_at)"
        )
    }
}`,
      },
      {
        type: "p",
        text: "自动迁移能处理加表、加列、加索引这类可推导的变更，声明起止版本就够了。改列名、删列必须提供规格，用注解显式声明重命名或删除，否则编译期就会报错。它生成的仍然是基于 schema 比对的 SQL，所以 schema 文件必须齐全；一旦历史 schema 丢失，自动迁移就无从推导，只能退化成手写。自动迁移适合结构简单、变更可预测的项目，一旦涉及数据搬迁或语义变化，还是手写更可控。判断标准很简单：变更是否需要读旧值再算出新值，需要就不能靠自动推导。",
      },
      {
        type: "p",
        text: "关系映射要小心性能。一对多关系在底层是两次查询：先查父表，再用 IN 查子表，然后按 id 组装，并不是 JOIN；父表一千行、子表十万行时两次查询都还好，但如果对每个父对象单独查一次，就退化成 N+1。嵌入对象是列前缀展开，没有额外查询；多对多需要连接表。涉及多次查询的组合要用事务包住，保证读到同一个快照，否则组装时数据已经变了。关系查询还有隐藏成本：子表数据量大时 IN 列表会很长，SQLite 对参数个数有上限，要分批查询。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "破坏性迁移是删库，不是降级",
        text: "它的语义是结构对不上就把库删了重建，用户的本地数据随之消失。它适合纯缓存的库，绝不能出现在存用户内容的库上。如果确实需要兜底，应该只对降级方向开启破坏性重建，并在删除前做一次可恢复的导出。",
      },
      {
        type: "p",
        text: "迁移测试不是可选项。测试工具用 schema 文件建出旧版本的库，插入代表性数据，再跑迁移并校验新结构。要覆盖每一个历史版本，而不是只测上一个版本，因为用户可能从两年前安装的版本直接升上来。测试里还要断言数据仍在、新列有默认值、索引存在，否则迁移不报错但数据丢了这类问题不会被发现。把这些用例放进持续集成，迁移代码才敢改。测试还要覆盖失败路径：故意让迁移抛异常，验证备份能恢复，数据库没有被留在半迁移状态。",
      },
      {
        type: "code",
        title: "从版本 1 实测到版本 2",
        language: "kotlin",
        code: `@get:Rule
val helper = MigrationTestHelper(
    instrumentation,
    AppDatabase::class.java,
    listOf(AppDatabase.Schema),
    FrameworkSQLiteOpenHelperFactory()
)

@Test
fun migrate1To2_keepsRows() {
    helper.createDatabase(DB_NAME, 1).use { db ->
        db.execSQL("INSERT INTO users (id, name) VALUES (1, 'Ada')")
    }
    helper.runMigrationsAndValidate(DB_NAME, 2, true, MIGRATION_1_2)
        .use { db ->
            db.query("SELECT name FROM users WHERE id = 1").use { c ->
                assertTrue(c.moveToFirst())
                assertEquals("Ada", c.getString(0))
            }
        }
}`,
      },
      {
        type: "p",
        text: "上线策略上，迁移在用户设备上只有一次机会，失败就是永久打不开库。稳妥的做法是：迁移前把库文件复制到缓存目录作为备份；迁移放在事务里；失败时给出可恢复路径，比如重建空库并从服务端同步；灰度观察崩溃率与首次打开耗时。备份文件要带时间戳并限制份数，否则低端机上备份本身就会把存储吃满。大表迁移要预先估算耗时，必要时按主键分批，避免阻塞太久被系统杀掉进程。首次启动的迁移耗时最好埋点上报，它直接决定老用户升级后的第一印象。",
      },
      {
        type: "p",
        text: "还有两个工程约束。Room 不支持多进程并发访问，需要跨进程失效通知服务来同步缓存，否则两个进程各说各话，用户会看到数据回退。加密用 SQLCipher 的工厂替换默认实现，注意加密库的迁移测试也必须用同一个工厂，否则测试通过、线上却打不开。这两点都属于设计时定、后期改代价极大的决策，应该在项目初期就写进架构约束。一旦上线后再换加密方案，就要面对存量数据的重加密与迁移窗口。",
      },
    ],
    interview: [
      {
        q: "Room 在编译期到底校验了什么？",
        a: "它把查询注解里的 SQL 解析成语法树，再与实体定义推导出的列名、类型、可空性和返回类型逐一比对。列名拼错、类型不匹配、查询用了未声明的表、返回对象缺少无参构造或映射构造函数，都会在构建期报错。它同时也校验索引与外键声明是否与查询一致。这套校验让大量运行时错误提前暴露，但校验不了语义正确性，比如条件写错逻辑。",
        level: "高频",
      },
      {
        q: "为什么 schema 文件必须进版本库？",
        a: "它是迁移测试的输入、自动迁移的比对基准，也是 code review 时唯一能看清结构差异的东西。测试工具需要旧版本的 schema 才能建出对应的库；自动迁移需要比对新旧结构才能推导 SQL。一旦丢失，历史版本的库就无法在测试中重现，迁移只能靠人肉推理。它生成成本极低，丢失成本极高。",
        level: "高频",
      },
      {
        q: "identityHash 不匹配意味着什么？该怎么处理？",
        a: "它意味着编译期生成的结构快照与数据库里记录的不一致：可能是改了实体没升版本，也可能是手写了建表语句而没同步实体。正确做法是核对版本号与迁移链，确认结构差异后补一个迁移，而不是删除重建。线上出现它，说明已经有一批用户的库打不开，要按数据风险处理，先止血再修复。",
        level: "进阶",
      },
      {
        q: "SQLite 不支持修改列类型，Room 迁移时怎么办？",
        a: "只能重建表：建新结构的表、把数据按需转换后拷过去、删旧表、把新表改名、重建索引。这几步必须在一个事务里完成，否则中途失败会留下不完整的库。重建大表还要评估耗时与日志增长，必要时分批搬运。自动迁移能处理一部分可推导的场景，但涉及数据转换时手写更安全。",
        level: "进阶",
      },
      {
        q: "如何为跨多个版本的升级设计迁移测试？",
        a: "为每一个历史版本建一个用例：从该版本的 schema 建库、插入该版本的代表性数据、一次跑到最新版本、校验结构与数据。只测相邻版本会漏掉跳跃升级的路径，而真实用户经常跳过好几个版本。用例要断言数据、默认值、索引与外键，而不只是不抛异常。把用例跑在持续集成里，任何迁移改动都会被立刻验证。",
        level: "系统",
      },
      {
        q: "Room 在多进程场景下有什么限制？",
        a: "它假设同一时刻只有一个进程在写，缓存与失效通知都是进程内的，因此两个进程各自持有一份数据视图，会互相看不到对方的更新。需要用跨进程失效通知服务把变更广播出去，或者把数据库访问收敛到单一进程。加密、迁移与连接池的假设都建立在单进程模型上，多进程改造不是加个标志就能解决的。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "给已有数据的表新增一个 NOT NULL 列，迁移 SQL 必须包含什么？",
        options: ["DEFAULT 子句", "UNIQUE 约束", "COLLATE 子句", "WITHOUT ROWID"],
        answer: 0,
        explanation:
          "已有行在被加上列时需要立刻得到一个非空值，没有 DEFAULT 就无法满足 NOT NULL 约束，SQLite 会直接报错。",
      },
      {
        q: "关于破坏性迁移，正确的理解是？",
        options: [
          "它会把旧库结构升级并保留数据",
          "它删除并重建数据库，用户数据丢失",
          "它只影响索引，不影响表数据",
          "它等同于回滚到上一个版本",
        ],
        answer: 1,
        explanation:
          "破坏性迁移在结构不匹配时直接删除数据库文件并重建，所有本地数据消失。它只适合可重建的缓存类数据。",
      },
      {
        q: "Room 的关系查询（一对多）底层通常执行几次 SQL？",
        options: ["一次 JOIN", "两次：父表一次、子表一次 IN 查询", "每个父对象一次", "零次，全在内存完成"],
        answer: 1,
        explanation:
          "Room 先查父表，再用 IN 条件批量查子表，最后在内存组装，避免 N+1。但若手动在循环里查子表，就会退化成 N+1。",
      },
    ],
  },
  {
    id: "transactions-index",
    domainId: "storage-db",
    module: "数据库与查询",
    title: "事务、隔离与索引：把 ACID 落到页和锁上",
    subtitle: "SQLite 没有 READ COMMITTED，只有快照与串行。",
    minutes: 42,
    difficulty: 3,
    tags: ["ACID", "WAL", "MVCC", "index", "EXPLAIN"],
    keyPoints: [
      "回滚日志模式用锁实现串行化，WAL 模式用快照实现多版本并发",
      "默认的 DEFERRED 事务在提交时才升级锁，冲突暴露得最晚",
      "长读事务会阻止 checkpoint，让 WAL 无限增长",
      "复合索引按最左前缀匹配，范围条件之后的列只能用于覆盖",
      "慢查询先看 SCAN 与 SEARCH，再数回表次数，最后才看硬件",
    ],
    sections: [
      {
        type: "p",
        text: "ACID 落到 SQLite 上就是四件具体的事：原子性靠日志或 WAL 的提交记录，一致性靠约束与事务边界，隔离性靠锁或快照，持久性靠 fsync。四个字母里最容易被配置悄悄关掉的是持久性：synchronous 设为 OFF 时，提交只是写进操作系统缓存，掉电就没了，而代码看起来一切正常。WAL 模式下至少用 NORMAL，只在 checkpoint 时同步；要保证每个事务都不丢，才需要 FULL。选择之前先问清楚，丢最后一个事务对业务意味着什么，答案不同，配置就该不同，而这件事必须在设计阶段定下来。日志类数据可以接受，支付类数据不能接受，这个判断必须在设计阶段做完。",
      },
      {
        type: "p",
        text: "开始事务有三种方式。默认的 DEFERRED 不立刻拿锁，第一次读拿共享锁、第一次写升级为保留锁，提交时升排他锁；升级可能因为别人也在升级而失败，返回忙错误。所以读-改-写的事务应该用 IMMEDIATE，把冲突提前到事务开头，而不是拖到提交时才发现。EXCLUSIVE 直接独占，会阻塞所有读写，一般只在维护时用。维护窗口里也要评估阻塞时长，长事务会直接卡住前台请求。Android 的事务封装用的是同一套语义，只是把失败重试藏了起来。",
      },
      {
        type: "table",
        headers: ["事务类型", "加锁时机", "适用场景", "失败形态"],
        rows: [
          ["DEFERRED", "首次读写才加锁", "只读或单条写", "提交时可能拿不到锁"],
          ["IMMEDIATE", "事务开始即拿写锁", "读改写、计数器", "开头等待，可预期"],
          ["EXCLUSIVE", "立即独占", "维护、批量重建", "阻塞全部读写"],
        ],
      },
      {
        type: "p",
        text: "WAL 文件是一串帧，每帧带页号与校验，读端通过共享内存里的索引找到自己快照对应的帧。写者只追加、不改主库，所以读者永远读不到半个事务；多个读者可以同时持不同快照。代价是同一时刻只有一个写者，第二个写者会拿到忙错误，只能靠超时重试等待。这也是为什么多开几个线程写 SQLite 并不能提速，只会把等待时间拉长、把锁竞争放大。写者排队时，持有旧快照的读者越多，checkpoint 越难推进，最终形成恶性循环。",
      },
      {
        type: "p",
        text: "一个开了很久的读事务会钉住快照，checkpoint 无法推进，wal 文件只增不减，所有读都要在更长的帧链里查找，于是越读越慢。这类问题在监控上表现为数据库文件持续变大，而请求量并没有增长。Android 上表现为数据库目录持续膨胀、查询延迟缓慢上升，重启后又恢复正常。所以读事务要短、游标要及时关闭，尤其不要在事务里做网络请求或等用户输入。判断方法很直接：看 wal 文件大小与 checkpoint 的返回，如果一直推进不了，多半是有长读者。另一种可能是自动 checkpoint 被关掉了，只能靠手动触发。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "别在事务里做 IO",
        text: "事务持锁期间所有写都被阻塞，主线程等待就会 ANR。把网络请求、图片解码、文件读写全部挪到事务外，事务里只做数据库操作，并且尽量短。经验值是单个事务控制在几十毫秒内，超过就要考虑分批提交。",
      },
      {
        type: "p",
        text: "索引是一棵独立的 B-Tree，键是索引列加 rowid，叶子存 rowid。查询时先在索引树定位，拿到 rowid 再回表，每次回表都是一次从根到叶的下降。所以索引命中一千行可能意味着一千次回表，此时全表扫描反而更快；优化器的成本模型会做这个比较，但它依赖统计信息，估算失准时就会选错。覆盖索引把需要的列都放进索引，才能把回表次数降到零。代价是索引变宽、页数变多、写入更慢，所以它是为特定查询定制的，不是通用优化。",
      },
      {
        type: "p",
        text: "复合索引按最左前缀匹配：a、b、c 三列的索引能支持 a、a 加 b、a 加 b 加 c 的等值查询，也能支持 a 上的范围；单独按 b 查就用不上。范围条件之后的列不能再用于定位，只能用于覆盖或排序。所以建索引的顺序通常是等值列在前、范围列在中、排序列在后。排序方向也要与索引一致，否则会多一次临时 B-Tree。如果业务需要双向排序，就要建两条方向不同的索引，或者接受排序开销。",
      },
      {
        type: "code",
        title: "让索引真正被用上",
        language: "sql",
        code: `-- 反例：函数包裹列，索引失效
SELECT * FROM orders WHERE strftime('%Y', created_at) = '2024';

-- 正例：改成范围条件，索引可用
SELECT * FROM orders
WHERE created_at >= 1704067200 AND created_at < 1735689600;

-- 复合索引：等值 -> 范围 -> 排序
CREATE INDEX idx_orders_user_time ON orders(user_id, created_at DESC);

-- 大偏移分页会退化成扫描，改用游标
SELECT id, amount FROM orders
WHERE user_id = ? AND id < ?
ORDER BY id DESC LIMIT 20;`,
      },
      {
        type: "p",
        text: "除了函数包裹，还有几类高频失效：隐式类型转换，用字符串去比较整数列；前导通配的 LIKE；用 OR 连接不同列；复合索引跳过最左列；对可空列做否定条件；以及统计信息过期。判断方法只有一个：看执行计划里是 SCAN 还是 SEARCH，以及有没有出现临时 B-Tree。凭感觉加索引，十次有八次是在增加写入成本而没有换来读收益。统计信息也要定期更新，批量导入之后尤其如此，否则优化器会按旧分布做决策。",
      },
      {
        type: "p",
        text: "分页与关联查询是两个固定失分点。LIMIT OFFSET 在大偏移时是线性成本，翻到第一万条要扫过前一万条；游标分页用上一页最后一个 id 作为条件，每次都是索引区间扫描，代价恒定。N+1 更常见：先查列表，再对每一行查关联，一千行就是一千零一次查询，每次都有解析、下降与游标开销。改成一次关联或一次 IN 批量查询，通常能快一个数量级。游标分页还要处理插入导致的漂移，用唯一且单调的键最稳。",
      },
      {
        type: "code",
        title: "把一组写操作放进同一个事务",
        language: "kotlin",
        code: `suspend fun transfer(fromId: Long, toId: Long, amount: Long) {
    db.withTransaction {
        val balance = accountDao.balanceOf(fromId)
        require(balance >= amount) { "insufficient balance" }
        accountDao.addBalance(fromId, -amount)
        accountDao.addBalance(toId, amount)
        ledgerDao.insert(LedgerEntry(fromId, toId, amount, now()))
    }
}`,
      },
      {
        type: "p",
        text: "测量顺序是计划、单条耗时、并发表现。用 EXPLAIN QUERY PLAN 确认索引是否被选中；用预编译语句包住循环测稳态成本；用页数乘页大小看库是否膨胀；用系统提供的数据库信息命令看缓存命中与 WAL 大小。优化优先级是：加对索引、消除 N+1、减少回表、缩短事务，最后才考虑换存储结构或引入加密。这两件事往往要重写全库，收益却不一定落在读路径上。顺序反了，往往会花很大代价换来很小的收益。先量化再优化，是这一节唯一需要背下来的方法论。",
      },
      {
        type: "p",
        text: "事务与索引的多数问题都源于默认配置看起来能跑。默认的延迟事务、默认的锁等待、默认的同步级别，在空库与低并发下都不会暴露，一到真实数据量就开始抖动。把隔离级别、锁等待策略与提交方式当成接口的一部分写进设计文档，比线上出问题再调参有效得多。真正难的不是写对一条 SQL，而是让它在数据量涨十倍之后仍然对。所以每次上新查询，都该顺手看一眼执行计划。",
      },
    ],
    interview: [
      {
        q: "SQLite 的隔离级别到底是什么？",
        a: "回滚日志模式下，写事务通过排他锁实现串行化，读事务在写提交前被阻塞，等价于可串行化。WAL 模式下读事务看到的是开始时刻的快照，写者追加新帧，读者不会看到未提交数据，等价于快照隔离。它没有读已提交这一档，也不支持读未提交。所以讨论隔离级别时，先确认用的是哪种日志模式。",
        level: "高频",
      },
      {
        q: "为什么读-改-写要用立即事务？",
        a: "延迟事务在第一次写的时候才尝试升级锁，如果此时另一个连接已经持有写锁，升级就会失败，之前读到的数据也随之作废，只能整个事务重来。立即事务在开始时就拿写锁，把等待放到事务入口，冲突早暴露、重试成本低。对计数器、余额、库存这类场景，这个差别直接决定高并发下是偶发失败还是稳定排队。",
        level: "高频",
      },
      {
        q: "索引为什么会失效？举三个真实场景。",
        a: "一是列上套了函数，优化器无法把条件映射到索引键；二是隐式类型转换，用字符串参数比较整数列，亲和性转换让索引不可用；三是复合索引跳过最左列，只按第二列过滤。另外前导通配的 LIKE、OR 连接不同列、统计信息过期也都会导致全扫。验证方式统一是看执行计划里的 SCAN 与 SEARCH。",
        level: "进阶",
      },
      {
        q: "覆盖索引为什么能快一个数量级？",
        a: "普通索引查询每命中一行都要拿 rowid 回表，再走一次从根到叶的下降，命中一千行就是一千次随机页访问。覆盖索引把查询需要的列全部放进索引，扫描过程中就能取到值，完全不碰表。收益大小取决于回表行数与缓存命中率：行数多、表页不在缓存时提升最明显；只查一行时几乎没差别。代价是索引变宽、写入变慢。",
        level: "进阶",
      },
      {
        q: "大偏移分页为什么慢，怎么改？",
        a: "LIMIT OFFSET 需要先扫描并丢弃前 offset 行，成本随偏移线性增长，翻到很后面时还要回表。改成游标分页：用上一页最后一条的排序键作为下一頁的起点条件，每次都是索引区间扫描加固定行数返回，成本恒定。前提是排序键唯一或加上唯一列做兜底，否则会漏行或重复。",
        level: "系统",
      },
      {
        q: "线上突然出现大量数据库忙错误，你怎么排查？",
        a: "先看是不是有长事务或长读占着快照，导致写者拿不到锁、checkpoint 也推不动。再看连接数是否暴涨，多个写者互相等待会把超时打满。然后检查是否在事务里做了网络或文件 IO，把持锁时间拉长。最后看 WAL 大小与磁盘空间，低空间下的回收会显著拖慢提交。处理顺序是先止血（缩短事务、限制并发写），再改结构。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "WAL 模式下，一个长时间未提交的读事务会导致什么？",
        options: [
          "写事务被立即回滚",
          "checkpoint 无法推进，WAL 文件持续增长",
          "数据库自动切换到回滚日志模式",
          "读事务看到其他事务的未提交数据",
        ],
        answer: 1,
        explanation:
          "读事务持有旧快照，checkpoint 必须保留它所需的帧，因此无法把 WAL 合并回主库。WAL 持续增长会拖慢所有读，这是长事务最典型的代价。",
      },
      {
        q: "对 (user_id, created_at) 建了复合索引，下列哪个查询用不上它？",
        options: [
          "WHERE user_id = 1",
          "WHERE user_id = 1 AND created_at > 100",
          "WHERE created_at > 100",
          "WHERE user_id = 1 ORDER BY created_at",
        ],
        answer: 2,
        explanation:
          "复合索引按最左前缀生效，只用第二列过滤时无法定位索引区间。其余三个都能利用 user_id 这一最左列，第二、四个还能顺带利用排序列。",
      },
      {
        q: "把 synchronous 设为 OFF 的主要风险是？",
        options: [
          "查询结果可能不正确",
          "掉电后可能丢失最近提交的事务",
          "索引会失效",
          "数据库文件会立即损坏",
        ],
        answer: 1,
        explanation:
          "关闭同步后提交只写到操作系统缓存，掉电会丢失尚未回写的事务。它通常不会导致库结构损坏，但会破坏持久性承诺。",
      },
    ],
  },
  {
    id: "kv-datastore",
    domainId: "storage-db",
    module: "数据库与查询",
    title: "SharedPreferences、MMKV 与 DataStore：键值存储的选型",
    subtitle: "小配置的存储方案，决定了冷启动的第一秒。",
    minutes: 34,
    difficulty: 2,
    tags: ["SharedPreferences", "MMKV", "DataStore", "mmap", "migration"],
    keyPoints: [
      "SharedPreferences 首次访问会把整个 XML 解析进内存，文件越大启动越慢",
      "异步提交会把写盘任务排进队列，生命周期回调可能等它，形成卡顿与 ANR",
      "MMKV 用 mmap 加 protobuf 做增量写，快但崩溃时可能丢最后一批",
      "DataStore 用协程串行化与原子替换，写入是全量重写，适合小配置",
      "多进程只有 MMKV 提供了受支持的方案，另两者的多进程模式都不可依赖",
    ],
    sections: [
      {
        type: "p",
        text: "SharedPreferences 的实现比它的名字朴素得多。第一次访问某个文件时，系统会把整个 XML 解析成键值对放进一个 Map，此后所有读都是内存操作，所以读极快。代价是这次解析发生在调用线程上，如果文件有几百 KB，冷启动时在主线程做这件事就是几十到上百毫秒。写的时候，提交会改内存并投递一个写盘任务到单线程队列，同步提交则直接写并返回成功与否。所以它的问题从来不是读慢，而是首次加载与写入放大。同样的代码在老设备上差得更多，因为闪存随机写与 XML 解析都更慢。",
      },
      {
        type: "p",
        text: "异步提交的隐藏成本在生命周期回调里。提交之后如果进程很快进入后台，系统会等待队列里的写任务落盘，这段时间就挂在主线程上，是经典的卡顿与 ANR 来源。更糟的是每次提交都可能重写整个 XML，写入量与键的数量成正比，而不是与改动的字节数成正比。很多应用在启动时连续提交十几个开关，等于把整个文件写了十几遍。把多个改动合并成一次提交，是这件事上最便宜的优化。如果一定要在启动时写，至少放到首帧之后。",
      },
      {
        type: "code",
        title: "MMKV 的基本用法",
        language: "kotlin",
        code: `val kv = MMKV.mmkvWithID("settings", MMKV.MULTI_PROCESS_MODE)

kv.encode("theme", "dark")
kv.encode("font_scale", 1.15f)
kv.encode("last_sync", System.currentTimeMillis())

val theme = kv.decodeString("theme", "light")
val scale = kv.decodeFloat("font_scale", 1.0f)

// 迁移或排查时全量导出
val all: Map<String, Any?> = kv.all()`,
      },
      {
        type: "p",
        text: "MMKV 把文件映射进进程地址空间，写操作变成改内存加追加增量，由内核负责回写，因此单次写入是纳秒到微秒级，比 XML 方案快两个数量级。它用 protobuf 编码，支持常见类型与集合，也支持多进程模式，靠文件锁与校验保证跨进程一致。代价是崩溃时最后一批写可能没落盘，文件损坏时默认丢弃全部数据。它适合高频、小体积、对最后一条不敏感的场景，比如开关、最近一次的选择、本地计数器。反过来说，涉及金额、进度、草稿这类不能丢的数据，不该交给它。",
      },
      {
        type: "table",
        headers: ["方案", "写入方式", "多进程", "首次加载", "类型安全", "适合"],
        rows: [
          ["SharedPreferences", "全量 XML 重写", "不支持", "全量解析进内存", "弱", "存量小配置"],
          ["MMKV", "mmap 追加增量", "支持", "按需映射，几乎无感", "中，靠 API", "高频写、多进程"],
          ["DataStore", "临时文件加原子替换", "不支持", "首次读异步解析", "强（Proto）", "新项目配置"],
        ],
      },
      {
        type: "p",
        text: "DataStore 是官方推荐的替代方案，分偏好型与原型两种。它基于协程与 Flow，读是冷流，写由内部串行化，更新接口是原子的读改写，天然避免并发覆盖。底层用临时文件加原子替换，所以每次写都是全量重写整个文件，这一点和 SharedPreferences 一样，只是它把这个动作放到了 IO 线程并且保证顺序。它适合几十 KB 到一百 KB 的配置，不适合列表与缓存，也不适合需要多进程共享的状态。",
      },
      {
        type: "code",
        title: "带损坏兜底的 DataStore 读写",
        language: "kotlin",
        code: `val Context.settings: DataStore<Settings> by dataStore(
    fileName = "settings.pb",
    serializer = SettingsSerializer,
    corruptionHandler = ReplaceFileCorruptionHandler { Settings.Default }
)

suspend fun setTheme(theme: String) {
    context.settings.updateData { it.copy(theme = theme) }
}

val theme: Flow<String> = context.settings.data
    .catch { emit(Settings.Default) }
    .map { it.theme }`,
      },
      {
        type: "p",
        text: "全量重写决定了它的规模上限。配置 1MB 时，改一个布尔值也要写 1MB，低端机上还要加上 fsync 与 rename 的开销，写入延迟会到几十毫秒。更麻烦的是频繁写会让闪存磨损与垃圾回收加剧。经验阈值是一百 KB 以内；超过就该考虑 Room、分片文件，或者把大块只读数据从配置里拆出去。很多团队把它当数据库用，最后都栽在这一点上，改一个开关卡半秒。更稳的结构是按变更频率拆分文件：常改的单独一个，不常改的另一个。",
      },
      {
        type: "p",
        text: "并发模型是三者最大的差异。SharedPreferences 在进程内线程安全，跨进程只是每次读重新加载文件，既慢又不保证一致，多进程模式早已废弃。DataStore 在进程内用协程串行化，跨进程完全不支持，两个进程会互相覆盖。MMKV 用文件锁加校验支持多进程，但写冲突时仍然是最后写入者获胜。选型前先回答一个问题：有几个进程需要读写这份配置？答案如果是两个以上，可选项其实只剩一个。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "不要把 DataStore 当数据库",
        text: "它没有查询、没有索引、没有部分更新，写入是全量替换。存令牌、主题、开关这类小配置没问题；存消息列表、缓存索引、离线数据，就会变成每次启动都解析一个大文件，启动时间随数据量线性增长。真正的分界线不是数据量，而是是否需要部分更新，以及是否需要多进程共享。真正的分界线不是数据量，而是是否需要部分更新。",
      },
      {
        type: "p",
        text: "迁移要当成一次数据工程来做。从偏好设置迁到 DataStore 有官方迁移器，它会在首次读取时执行，把旧键值搬过去；迁到 MMKV 则要自己遍历全部键并写入，再标记完成。无论哪种，都要幂等、要版本号、要在失败时保留旧文件，否则一次异常就会让用户丢掉全部设置。迁移完成后不要立刻删旧文件，留一个版本周期用于回滚。如果新版本被回滚，旧代码必须还能读懂旧文件，否则用户设置会全部重置。",
      },
      {
        type: "p",
        text: "选型可以简化为四个问题：数据多大、写多频繁、几个进程、需不需要类型安全。小于一百 KB、单进程、要 Flow 与类型安全，选 DataStore 的原型模式；高频写且要多进程，选 MMKV；老代码存量、读多写少，SharedPreferences 可以留着，但不要再加新键；需要查询与关联，直接用 Room。所有方案都要处理磁盘满与文件损坏的降级，不能假设写入一定成功。磁盘满时提交会静默失败，只有检查返回值的那条路径才有机会补救。",
      },
      {
        type: "p",
        text: "冷启动测量要看首次读取的耗时，而不是平均值。用系统跟踪工具看主线程上第一次读取配置的时长，用严格模式抓主线程磁盘读，再把配置加载从启动路径里挪出去或改成异步。另一个常被忽略的点是文件数量：十几个小的偏好文件各自解析一次，加起来就是几十毫秒。合并文件、减少键数量，往往比换一个更快的库更有效。反向指标也很明显：启动阶段出现多次首次读取，说明配置被拆得太碎。",
      },
      {
        type: "p",
        text: "这类存储没有银弹，只有匹配。把它当成一个带持久化的内存字典来理解，就能推出所有限制：全量读写不适合大数据，进程内缓存不适合多进程，同步接口不适合主线程。设计时先写清楚数据规模、访问频率、进程模型与失败容忍度，再选方案，比先选库再补丁要省事得多。同一个团队在不同模块选不同方案，是正常而不是混乱。",
      },
    ],
    interview: [
      {
        q: "SharedPreferences 为什么会造成启动卡顿？",
        a: "首次获取实例时会把整个 XML 同步解析成 Map，这个动作发生在调用线程上，文件越大耗时越长。如果它出现在启动路径或首帧渲染前，就会直接体现为白屏或掉帧。后续的读取是纯内存的，所以慢的总是第一次。优化手段是把加载异步化、合并文件、减少键数量，而不是换一个更快的解析器。",
        level: "高频",
      },
      {
        q: "apply 与 commit 的区别，为什么 apply 也可能卡主线程？",
        a: "commit 同步写盘并返回布尔结果，apply 只改内存并把写盘任务投递给后台队列后立即返回。表面上 apply 不阻塞，但队列里的任务必须在某些生命周期节点前完成，系统会等待它们，主线程因此被挂住。大量连续的 apply 会堆积任务，每一条还可能触发整文件重写。所以 apply 的正确用法是合并写、避免在主线程频繁调用。",
        level: "高频",
      },
      {
        q: "MMKV 为什么比 SharedPreferences 快？代价是什么？",
        a: "它用内存映射把文件直接映射进地址空间，写入是改内存加追加增量，没有解析与整文件重写的开销，也没有 XML 的序列化成本。代价是放弃了一部分持久性：崩溃时最后一批写可能丢失；文件损坏时默认丢弃全部数据；而且它把内存占用交给了映射，文件太大会增加驻留压力。换来的性能提升在读多写多的场景最明显。",
        level: "进阶",
      },
      {
        q: "DataStore 的写入为什么是全量的，这带来什么限制？",
        a: "它用临时文件加原子替换来保证一致性，替换的对象是整个文件，所以每次更新都要把完整内容写一遍。文件小的时候这不是问题，反而换来了简单与可靠；文件到几百 KB 以上时，单次写入的延迟与闪存磨损都会变得明显。因此它适合配置类数据，不适合列表、缓存与需要部分更新的状态，后者应该用数据库。",
        level: "进阶",
      },
      {
        q: "多进程共享配置该怎么选？",
        a: "首选 MMKV 的多进程模式，它用文件锁与校验处理并发写，代价是最后写入者获胜，没有事务语义。SharedPreferences 的多进程模式只是每次读重新加载文件，既慢又不保证一致，不要使用。DataStore 明确不支持多进程。如果数据重要到不能接受最后写入者获胜，就不该用键值存储，应该收敛到单进程或改用带事务的数据库。",
        level: "系统",
      },
      {
        q: "如何把存量配置安全迁移到新方案？",
        a: "三步：读旧、写新、标记完成。迁移要幂等，失败可重试，旧文件保留一个版本周期用于回滚；版本号要写进新存储，避免重复迁移；迁移过程中不能删旧数据，直到新数据校验通过。还要考虑降级安装：用户装了新版本又退回旧版本时，旧代码读不到新格式，必须能回退到旧文件而不是崩溃。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "SharedPreferences 的 apply 返回后，数据的状态是？",
        options: [
          "已写入磁盘并持久化",
          "已更新内存，写盘任务已排队",
          "仅写入 journal，尚未生效",
          "已同步写入，但可能被缓存覆盖",
        ],
        answer: 1,
        explanation:
          "apply 只保证内存中的值已更新，并把写盘任务投递给后台队列。进程被杀时最后一次写可能丢失，commit 才同步落盘并返回结果。",
      },
      {
        q: "下列哪种场景最适合 MMKV 而不是 DataStore？",
        options: [
          "需要按条件查询大量记录",
          "需要类型安全的 Proto 结构",
          "多个进程都要读写同一份开关配置",
          "配置需要 Flow 响应式读取",
        ],
        answer: 2,
        explanation:
          "MMKV 是三者中唯一支持多进程的方案。查询大量记录应该用数据库，类型安全与 Flow 是 DataStore 的强项。",
      },
      {
        q: "DataStore 每次更新都全量重写文件，直接后果是？",
        options: [
          "读取时会读到半个文件",
          "写入延迟与文件大小成正比",
          "无法保证原子性",
          "必须手动加锁",
        ],
        answer: 1,
        explanation:
          "原子替换保证不会读到半个文件，但替换的是整个文件，所以写入成本随文件大小增长。这就是它不适合大对象的原因。",
      },
    ],
  },
  {
    id: "media-bitmap",
    domainId: "storage-db",
    module: "IO 与文件",
    title: "Bitmap 内存、图片缓存与音视频零拷贝",
    subtitle: "一张 4000×3000 的照片，解码出来就是 48MB。",
    minutes: 42,
    difficulty: 3,
    tags: ["Bitmap", "LruCache", "Glide", "ExoPlayer", "MediaCodec"],
    keyPoints: [
      "解码内存等于宽乘高乘每像素字节，与压缩文件大小无关",
      "先用只读边界量尺寸，再按二的幂降采样，是唯一有效的解码前优化",
      "Android 8.0 起像素在 native 堆，图片 OOM 要看进程内存而不是 Java 堆",
      "Glide 的位图池与三级缓存解决的是分配抖动，不只是省内存",
      "MediaCodec 输出到表面才能避免 GPU 回读，这是零拷贝的核心",
    ],
    sections: [
      {
        type: "p",
        text: "图片内存的第一笔账与压缩文件大小无关。ARGB_8888 每像素四字节，一张 4000 乘 3000 的照片解码后接近 48MB；而它在磁盘上的 JPEG 可能只有 2MB，膨胀二十多倍。Android 8.0 起像素分配在 native 堆，OOM 的形态从 Java 堆溢出变成进程整体内存超限，堆转储里反而看不到那块内存。所以排查图片 OOM 要看进程内存与图形内存，只盯 Java 堆会得出错误结论。这也是图片问题常在低内存设备上集中爆发、而在开发机上完全看不到的原因。",
      },
      {
        type: "table",
        headers: ["配置", "每像素", "4000×3000 占用", "适用"],
        rows: [
          ["ARGB_8888", "4 字节", "约 48MB", "默认，质量最好"],
          ["RGB_565", "2 字节", "约 24MB", "无透明通道，省一半"],
          ["ALPHA_8", "1 字节", "约 12MB", "仅遮罩，不带颜色"],
          ["HARDWARE", "显存", "不占 Java 堆", "只读展示，不能读像素"],
        ],
      },
      {
        type: "p",
        text: "采样是唯一能在解码前把内存降下来的手段。先把只读边界的开关打开，此时解码器只读文件头，返回原始宽高而不分配像素；按目标显示尺寸算出采样率，再真正解码。采样率按二的幂向下取整，因为解码器内部按整数倍降采样，传三会被当成二。目标尺寸要按控件实际大小算，而不是屏幕尺寸；列表里的缩略图按原图尺寸解码，是最常见的浪费，也是最容易修的浪费。量尺寸的成本只是一次文件头读取，收益却可能是一个数量级的内存。",
      },
      {
        type: "code",
        title: "先量尺寸再解码",
        language: "kotlin",
        code: `fun decodeSampled(res: Resources, id: Int, reqW: Int, reqH: Int): Bitmap {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeResource(res, id, bounds)

    var sample = 1
    while (bounds.outWidth / (sample * 2) >= reqW &&
           bounds.outHeight / (sample * 2) >= reqH) {
        sample *= 2
    }

    val opts = BitmapFactory.Options().apply {
        inSampleSize = sample
        inPreferredConfig = Bitmap.Config.ARGB_8888
    }
    return BitmapFactory.decodeResource(res, id, opts)
}`,
      },
      {
        type: "p",
        text: "复用比缓存更省钱。解码器可以接受一个可写的旧位图作为复用目标，直接往它的像素内存里写，避免一次分配加一次回收；早期版本要求尺寸与采样率完全一致，8.0 之后允许更大的缓冲。缓存要按字节数而不是条目数计算容量，通常取可用内存的八分之一，并用位图的实际字节数作为尺寸。磁盘缓存解决的是重启后的二次加载，注意它的日志与原子写，别在写一半时被杀进程。缓存的淘汰策略要与业务生命周期对齐，页面退出就释放大图。",
      },
      {
        type: "p",
        text: "图片库的选择取决于生命周期与管线。Glide 有成熟的请求生命周期绑定、位图池与变换链，体积大但行为稳定；Coil 基于协程与 OkHttp，接口更贴近 Kotlin，支持动图与视频帧，内存占用更低。两者都有一个共同的坑：传入应用级上下文就失去了生命周期感知，页面销毁后请求还在跑，回调里更新已销毁的视图。列表快速滑动时还要主动取消过期请求，否则解码任务会堆积，滑动越滑越卡。取消过期请求不是可选项，它是列表流畅度的前提。",
      },
      {
        type: "p",
        text: "超大图不能整张解码。区域解码器允许按矩形解一块，配合手势只解当前视口，内存与图片总尺寸解耦；瓦片方案进一步把图切成固定大小的块，按需加载。列表场景要限制并发解码数，通常等于 CPU 核心数，超过只会让线程互相抢缓存。图片从网络到显示要经过下载、解码、变换、上传纹理四步，每一步都可能成为瓶颈，优化前先确认是哪一步慢。用时间线把四步拆开，才知道该换库还是该改尺寸。",
      },
      {
        type: "p",
        text: "音视频管线的结构与图片类似，只是多了时间轴。解封装器把容器拆成音视频轨道，解码器把压缩帧解成原始帧，视频送表面合成、音频送音频轨播放；需要输出文件时再经过编码器与封装器。整条链上每一段都有缓冲区，能省的只有解码输出直接进 GPU 这一环。把帧取回 CPU 再送回去，是移动端最典型的性能错误，更是所有零拷贝讨论的核心，值得在评审时反复强调。这条链路里，CPU 拷贝次数就是帧率的直接成本。",
      },
      {
        type: "code",
        title: "播放器：直接输出到表面并正确释放",
        language: "kotlin",
        code: `val player = ExoPlayer.Builder(context)
    .setLoadControl(
        DefaultLoadControl.Builder()
            .setBufferDurationsMs(30_000, 60_000, 1_000, 2_000)
            .build()
    )
    .build()

player.setMediaItem(MediaItem.fromUri(uri))
player.setVideoSurfaceView(surfaceView)   // 交给合成器，不回读像素
player.prepare()
player.play()

// 页面销毁必须释放：解码器是全局稀缺资源
override fun onStop() { player.release() }`,
      },
      {
        type: "p",
        text: "零拷贝的关键是让数据留在显存里。相机预览用纹理而不是字节数组回调；解码器配置输出表面，解码帧直接进 GPU；编码器配置输入表面，渲染完直接送编码。反过来，读像素、格式转换、逐帧上传都会把数据拉回 CPU，一次 1080p 的色彩空间转换在 CPU 上是几毫秒到十几毫秒，而三十帧的预算只有三十三毫秒。用着色器做转换，或者干脆让系统合成器处理，都是更稳的选择。判断标准很简单：像素有没有离开过显存。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要在渲染线程做格式转换",
        text: "一次 1080p 的 YUV 到 RGB 转换在 CPU 上要几毫秒，叠加滤镜与缩放很容易吃掉整帧预算。把转换放进着色器，或者让解码器直接输出到表面交给合成器，是唯一稳定的做法。同理，渲染线程上任何内存分配都应该被消灭。",
      },
      {
        type: "p",
        text: "播放器的资源管理经常被忽略。解码器是全局稀缺资源，同时存在的实例数有上限，页面退出不释放会让其他应用无法播放，也会让自己的下一次播放失败。缓冲策略要在启动速度与卡顿率之间取舍：短视频可以短缓冲换起播速度，长视频要更长缓冲抗抖动。错误处理要区分解码错误与网络错误，前者重试没有意义，后者可以退避重试。把错误分类做对，用户看到的失败提示才有意义。",
      },
      {
        type: "p",
        text: "测量要分层。进程内存看图形内存与 native 堆，图片泄漏的典型信号是图形内存只增不减；帧率与卡顿看渲染线程与解码线程的时间线；解码器实例数看媒体服务。三个维度对应三类优化：内存、调度与资源泄漏，混在一起看就会互相干扰。把图片加载耗时、缓存命中率、解码耗时做成埋点，才能在用户投诉之前发现问题。仅凭肉眼觉得卡，通常定位不到具体环节，也验证不了优化是否真的有效。没有基线的优化，通常只是换了一种卡法。",
      },
      {
        type: "p",
        text: "一条经验：图片与音视频的性能问题，九成出在尺寸与生命周期上，而不是算法。按显示尺寸解码、及时取消请求、页面销毁释放解码器，这三件事做到，剩下的优化才有意义。顺序反过来，往往是在优化一个不存在的瓶颈。把所有图片都按原图处理，再厉害的缓存也救不回来；把解码器当普通对象随手创建，再好的播放器也会在后台把资源耗尽。这两件事都不需要高深技巧，只需要在评审时被认真对待。",
      },
    ],
    interview: [
      {
        q: "一张 4000×3000 的图片，加载到 ImageView 里到底占多少内存？",
        a: "取决于解码配置，而不是文件大小。ARGB_8888 每像素四字节，约 48MB；RGB_565 减半到 24MB。如果控件只有 400 像素宽，用采样把宽高各降一个数量级，内存会降到几百 KB。所以正确的回答是先问显示尺寸与配置，再算字节数，最后说明采样能把量级压下来。只说文件大小会被认为没做过图片优化。",
        level: "高频",
      },
      {
        q: "inJustDecodeBounds 为什么能避免 OOM？",
        a: "它让解码器只解析文件头，把宽高与格式写进选项对象，不分配像素内存。有了尺寸才能算出合适的采样率，避免先按原图分配再缩放。这是解码前唯一能拿到尺寸的官方途径。忘记用它、直接解码再缩放，等于先付一次全额内存再扔掉，峰值内存没有任何改善。",
        level: "高频",
      },
      {
        q: "Android 8.0 之后图片 OOM 为什么更难定位？",
        a: "像素从 Java 堆搬到了 native 堆，由系统统一记账，Java 堆转储里看不到这部分占用，堆分析工具给出的结论会偏小。OOM 的判定也变成进程整体内存超限，而不是某一次 Java 分配失败。所以要结合进程内存、图形内存与 native 堆一起看，必要时用原生内存分析工具。只盯 Java 堆会误判为没有泄漏。",
        level: "进阶",
      },
      {
        q: "Glide 的三级缓存分别解决什么问题？",
        a: "活动资源缓存持有正在被显示的位图，避免同一张图在相邻列表项之间重复解码；内存缓存按字节数做 LRU，服务刚滚出屏幕的图；磁盘缓存服务进程重启后的二次加载。再叠加位图池复用像素内存，减少频繁分配与回收带来的抖动。三级缓存不是简单的三层 Map，它们的失效与生命周期绑定，这正是自己写容易漏掉的部分。",
        level: "进阶",
      },
      {
        q: "如何做到视频解码到显示的零拷贝？",
        a: "让解码器的输出目标是一个表面，解码后的帧直接写到图形缓冲区，由合成器叠加到屏幕上，CPU 完全不接触像素。渲染端用纹理做变换与滤镜，避免读回。只有需要截图、人脸分析这类必须访问像素的场景才回读，而且要限制频率与分辨率。把帧取回内存再做转换，是最常见的性能陷阱。",
        level: "系统",
      },
      {
        q: "列表滑动时图片加载应该注意什么？",
        a: "三件事：按控件尺寸解码、绑定生命周期、滑动时暂停或取消请求。不复用视图时要在绑定前清空旧请求，否则会出现图片错位；快速滑动时并发解码会抢满 CPU 与内存带宽，反而更卡。限制并发数、使用占位图与渐显，能显著改善体感。最后要用真实低端机测，高端机上这些问题往往被性能掩盖。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一张 2000×1000 的图片以 ARGB_8888 解码，占用的像素内存约为？",
        options: ["2MB", "4MB", "8MB", "16MB"],
        answer: 2,
        explanation:
          "2000 乘 1000 等于两百万像素，每像素四字节，合计八百万字节，约 8MB。压缩文件大小与这个数字无关。",
      },
      {
        q: "inSampleSize 设为 3 时，实际生效的降采样倍率通常是？",
        options: ["3", "2", "4", "1"],
        answer: 1,
        explanation:
          "解码器按二的幂处理采样率，非二的幂会被向下取整到最近的二的幂，所以 3 实际按 2 执行。想要精确尺寸应在解码后再缩放。",
      },
      {
        q: "MediaCodec 配置输出表面（Surface）的主要收益是？",
        options: [
          "提高解码分辨率上限",
          "避免把解码帧回读到 CPU",
          "减少音频延迟",
          "自动完成色彩空间转换并写回内存",
        ],
        answer: 1,
        explanation:
          "输出到表面时，解码帧直接进入图形缓冲区交给合成器，CPU 不参与像素搬运。这正是零拷贝管线的关键一步。",
      },
    ],
  },
];
