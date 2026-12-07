// Native Atlas · Kotlin / KMP / 跨端工程（进阶篇 C）
// 口径与 kotlin-cross.js、kotlin-cross-plus.js 一致：机制解释 + 生命周期与所有权 + 失败模式 + 工程判断。
// 6 个章节：Ktor 引擎、SQLDelight 驱动、DataStore、Navigation、ViewModel、Resources。
// 每章 5 条 keyPoint 检查 + 2 条综合检查，keyPoint 0..6 各一条；capstone 为跨章场景题。

export const KOTLIN_PLUS2_C_TOPICS = [
  {
    id: "kmp-ktor-engine",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "Ktor 引擎层：连接所有权、流式 body 与关闭语义",
    subtitle: "可替换引擎的代价，是把连接的生命周期交回给你。",
    minutes: 42,
    difficulty: 3,
    tags: ["ktor", "engine", "connection-pool", "streaming", "http2"],
    keyPoints: [
      "引擎持有连接池、DNS 缓存与 TLS 会话，用工厂创建时随客户端关闭，传实例时由调用方收尾",
      "共享引擎共享的是连接与握手成本，代价是隔离性消失，引擎级配置无法按客户端区分",
      "响应 body 是一次性通道，二次读取要么在边界缓冲，要么装 DoubleReceive 缓存",
      "流式请求体不可重放，重试与自动重定向都可能让它发出一个空 body",
      "引擎层能看到连接复用、协议版本与握手耗时，插件层只看逻辑请求，两层要分开埋点",
    ],
    sections: [
      {
        type: "p",
        text: "Ktor 把客户端拆成两层：HttpClient 负责插件管线，engine 负责 DNS、建连、TLS 与读写。业务代码几乎只碰 HttpClient，工程问题却大多从 engine 冒出来——连接池属于谁、什么时候关闭、响应体能不能读两次、流式上传失败后能不能重试。这些差异在单测里被 MockEngine 抹平，上线后却在弱网、企业代理与大文件上传时集中显形。这一章把引擎当一等公民看：SPI 的契约形状、连接的所有权、body 的流式语义，以及关闭时的连锁反应。之所以值得单独讲，是因为 KMP 项目通常在同一天里既跑 Android 的 OkHttp、又跑 iOS 的 Darwin，两套引擎的默认值并不一致，任何「应该没问题」的假设最后都要用显式配置兜住。",
      },
      { type: "h", text: "引擎 SPI：一次 execute 要交出什么" },
      {
        type: "p",
        text: "HttpClientEngine 的契约窄得惊人：execute 收一个 HttpRequestData，交一个 HttpResponseData。请求侧包含 URL、方法、头、OutgoingContent 与 attributes；响应侧要返回状态码、协议版本、响应头、请求时间与一个 ByteReadChannel。DNS、建连、TLS、写 body、读响应头、把 socket 异常翻译成 IOException，全在这一个方法背后。HttpClientEngineFactory 只是把配置块变成实例的工厂，所以「换引擎」换掉的是这一整段行为。自定义引擎的动机通常有三个：接管本地代理做抓包、在测试里注入可控时序（慢响应头、连接超时）、给不支持的平台补一个最小实现。最容易漏的是取消：协程被取消时要关闭底层连接并把 CancellationException 原样抛出，否则连接泄漏会表现成「请求已经超时，socket 还挂着」。requestTime 与响应到达时间的差值是引擎层耗时，埋点时要与插件层的总耗时分开记，否则永远分不清慢在握手还是慢在业务。",
      },
      {
        type: "code",
        title: "共享引擎、二次读取与一次性上传通道",
        language: "kotlin",
        code:
          "val sharedEngine = CIO.create {\n" +
          "    endpoint {\n" +
          "        connectTimeout = 3_000\n" +
          "        maxConnectionsCount = 64\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "val api = HttpClient(sharedEngine) {\n" +
          "    install(ContentNegotiation) { json(Json { ignoreUnknownKeys = true }) }\n" +
          "}\n" +
          "val media = HttpClient(sharedEngine) { expectSuccess = true }\n" +
          "\n" +
          "val raw: String = api.get(\"https://api.example.com/users\").bodyAsText()\n" +
          "// 同一个响应再读一次会抛 DoubleReceiveException\n" +
          "\n" +
          "val channel = media.get(\"https://cdn.example.com/clip.bin\").bodyAsChannel()\n" +
          "while (!channel.isClosedForRead) {\n" +
          "    val packet = channel.readRemaining(8_192)   // 分片读，避免整包进内存\n" +
          "    digest.update(packet.readByteArray())\n" +
          "}\n" +
          "\n" +
          "val oneShot: ByteReadChannel = ByteReadChannel(payload)\n" +
          "api.post(\"https://api.example.com/upload\") {\n" +
          "    setBody(ReadChannelContent { oneShot })\n" +
          "}\n" +
          "// oneShot 已被消费，重试必须重新打开数据源",
      },
      { type: "h", text: "连接所有权：谁建池、谁关池" },
      {
        type: "p",
        text: "引擎是连接池、DNS 缓存与 TLS 会话的持有者，客户端只是管线。用工厂创建时，客户端接管引擎生命周期，close 会一并关闭；把已经建好的引擎实例传进去，客户端默认不负责关闭，这给了共享的可能，也留下「进程退出时连接还在」的尾巴。共享的收益可以量化：OkHttp 默认保留 5 个空闲连接、keep-alive 五分钟，每个客户端各建一个引擎，等于把 TCP 与 TLS 握手成本乘以客户端数量；HTTP/2 下同一连接还能承载并发流，池的意义从复用连接变成复用会话。代价是隔离性消失：一个客户端把池打满，另一个客户端的请求会排队；引擎级配置（代理、证书固定、协议白名单）也无法按客户端区分。所以边界应按传输策略划分，而不是按业务模块：同一套代理与证书策略的请求共用一个引擎，需要不同 TLS 策略的支付域名单独建。关闭顺序也要定：先关客户端取消在途请求，再关引擎释放连接，反过来只会在日志里刷 ClientEngineClosedException，把一次关闭时序问题伪装成一堆网络故障。",
      },
      {
        type: "table",
        headers: ["创建方式", "引擎所有权", "连接池", "适用场景"],
        rows: [
          ["HttpClient(工厂)", "客户端接管，close 时关闭", "每个客户端一份", "单一传输策略的应用"],
          ["HttpClient(引擎实例)", "调用方负责关闭", "多客户端共享", "多套管线共享连接与 TLS 会话"],
          ["HttpClient(MockEngine)", "客户端接管", "无真实连接", "共享层协议与错误映射测试"],
          ["每次请求新建客户端", "各自持有", "反复建池", "反模式：握手与内存双输"],
        ],
      },
      { type: "h", text: "body 的流式契约：一次性、不可重放" },
      {
        type: "p",
        text: "OutgoingContent 的形态决定了 body 能否重放：ByteArrayContent 把字节放在内存里，可以再发一次；ReadChannelContent 与 WriteChannelContent 包装的是通道，读一次就空；NoContent 没有 body，但方法仍可能是 POST。Ktor 不会替你判断能不能重试，它只负责把 body 写出去，「重试是否安全」取决于 body 类型与业务幂等性。响应侧同理：ByteReadChannel 是一次性消费，bodyAsText 读完再读会抛 DoubleReceiveException，因为通道已经关闭。要在多处读取只有两条路：在边界一次性 body<ByteArray>() 缓冲，或者装 DoubleReceive 把内容缓存到内存或磁盘。缓冲的代价是内存，把 200MB 的下载响应缓冲进堆，等于把流式的意义抹掉，所以大响应永远走 bodyAsChannel 自己处理。上传侧的坑更集中：通道剩余字节数未知时请求会退化成 chunked，部分网关与对象存储直接拒绝 chunked 上传，必须在请求头里显式给出长度，或先把内容落到临时文件再整体发送；连接中断时通道已经消费了一段，复用旧通道重试只会发出空 body，正确做法是重新打开数据源。自动重定向是另一种隐形重放：POST 收到 301 或 302 时多数引擎会把方法改成 GET 并丢掉 body，跨域重定向还会剥掉 Authorization 头，鉴权失败看起来像 token 过期。支付与上传这类不能重放的请求，应当关掉自动重定向，用状态码自己判断。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "二次读取不是「再看一眼」",
        text: "响应体是通道不是字符串。日志插件、响应校验器、鉴权重放在里面顺手调用 bodyAsText，消费掉的是调用方的 body；要观测就装 DoubleReceive，或者约定只在边界读一次。",
      },
      { type: "h", text: "观测与关闭：引擎层能看到什么" },
      {
        type: "p",
        text: "观测点必须分两层。插件层看到的是逻辑请求：URL、头、状态码、重试次数、序列化耗时；引擎层看到的是物理连接：是否复用、协议版本、DNS 与 TLS 各花了多久、首字节何时到达。排查「iOS 比 Android 慢一倍」时，插件层的总耗时只告诉你慢在请求，引擎层的数据才能区分是 DNS、握手还是服务端排队。OkHttp 用 EventListener 拿连接获取与握手事件，Darwin 引擎能取到 URLSession 的任务指标（域名解析、建连、TLS、首字节），CIO 只能自己埋点。关闭是另一条容易踩的线：客户端 close 之后在途请求以取消结束，日志里会出现成片的 CancellationException，看起来像 bug 其实是正常收尾；反过来忘记关闭，引擎线程会常驻，Android 上表现为进程无法进入空状态，iOS 上表现为内存不释放。工程上把客户端收在应用级容器里，生命周期与进程对齐，测试用 MockEngine 或自建引擎替换，避免每个用例都建真实连接池。上线前把引擎类型、协议版本与连接复用率做成启动埋点，线上网络问题的第一轮定位几乎都从这里开始，比翻业务代码快得多。",
      },
    ],
    interview: [
      {
        q: "HttpClient(engineFactory) 与 HttpClient(engine) 在生命周期上有什么区别？",
        a: "用工厂创建时，客户端接管引擎，close 会一并关闭引擎，适合一个应用一套传输策略的常规写法。传引擎实例时，客户端默认不负责关闭，调用方要自己在合适的时机关，否则连接池与线程会一直挂着；换来的能力是多个客户端共享同一个引擎，连接池、DNS 缓存与 TLS 会话只有一份。共享时要避免在请求链路里关闭引擎，否则其他客户端会立刻收到 ClientEngineClosedException，把一次真实的网络失败盖掉。实践上把引擎放在应用级容器里，客户端按管线划分，关闭顺序是先客户端后引擎。",
        level: "高频",
      },
      {
        q: "响应体为什么只能读一次？需要读两次时怎么办？",
        a: "响应体是 ByteReadChannel，底层是一次性的字节流：读完即关闭，再读会抛 DoubleReceiveException。这是流式设计的必然结果，否则要么把整个响应当成字符串驻留内存，要么得支持随机访问。需要多处读取时有两个办法：在边界用 body<ByteArray>() 一次性缓冲，之后从内存读；或者装 DoubleReceive 插件，由它把内容缓存到内存或磁盘，其他消费者读缓存。前者简单但吃内存，后者可控但有 IO 成本。大响应不应缓冲，应该只读一次并在读的过程中完成处理。",
        level: "高频",
      },
      {
        q: "流式上传失败后为什么不能直接重试？设计一个可重试的上传方案。",
        a: "流式 body 包装的是一个只能消费一次的通道，失败时可能已经写出一部分字节，重试复用旧通道只会发出空 body，服务端收到一个不完整或空的请求。可重试的方案要么在协议层做分片：每片单独校验、单独重试，最后合并；要么用支持断点续传的接口（分片上传、tus 一类），用偏移量续传。请求体本身要可重建，重试时重新打开数据源而不是复用通道。再叠加幂等键，避免服务端把重试当成两次创建。若接口只支持一次性 PUT，最稳的做法是先落临时文件，用 ByteArrayContent 发送，并在请求头里给出准确长度。",
        level: "进阶",
      },
      {
        q: "多个客户端共享一个引擎有什么收益与风险？",
        a: "收益是连接复用、握手成本摊薄、内存占用下降，HTTP/2 下还能共享同一条连接上的并发流。风险有三：一是隔离性消失，一个客户端把连接池占满，另一个客户端的请求会排队等待；二是引擎级配置全局生效，代理、证书固定、协议版本无法按客户端区分，安全策略不同的域名不能混在一起；三是关闭耦合，引擎一关所有客户端都不可用，关闭顺序错了会互相报错。判断标准是传输策略是否一致：一致就共享，不一致就分开建。共享之后要监控池的使用率与等待时间，否则问题会以「偶发超时」的形式出现。",
        level: "进阶",
      },
      {
        q: "线上 iOS 网络比 Android 慢一倍，怎么用引擎层数据定位？",
        a: "先把总耗时拆成 DNS、建连、TLS、首字节与传输五段，两端用各自的引擎指标采集：Android 侧用 OkHttp 的 EventListener，iOS 侧用 URLSession 的任务指标。如果慢在 DNS，看是否走了不同的解析器或代理；如果慢在 TLS，看是否多了一次完整握手、是否命中了会话复用；如果慢在首字节，问题多半在服务端或接入层，与客户端引擎无关。再看连接复用率与协议版本，iOS 上 ATS 与代理策略可能强制走不同的链路。最后用同一网络、同一接口做对照实验，排除机型与运营商因素。",
        level: "系统",
      },
      {
        q: "设计 KMP 网络层时，引擎与客户端的边界怎么划？",
        a: "按传输策略划引擎，按业务管线划客户端：一个应用通常一到两个引擎（普通域、固定证书域），每个引擎上挂若干客户端，分别装配序列化、鉴权、重试与日志。业务层只依赖按领域划分的接口，不接触 HttpClient，错误已在边界映射成领域类型。观测分两层埋点：客户端层记录逻辑请求与业务结果，引擎层记录连接指标，两边用同一个请求 id 串联。关闭统一在应用容器里做，先客户端后引擎。测试用 MockEngine 覆盖协议与错误路径，真机再补弱网与证书场景，这样升级 Ktor 版本时改动面可控。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "把一个已经创建好的引擎实例传给 HttpClient，关闭这个客户端时引擎会怎样？",
        options: [
          "引擎一起关闭，连接池释放",
          "引擎保持打开，需要调用方自己关闭",
          "引擎立即关闭并抛出异常",
          "取决于是否安装了 HttpTimeout 插件",
        ],
        answer: 1,
        explanation: "传实例时客户端不接管引擎的生命周期，关闭客户端只取消在途请求与管线；引擎要由创建方关闭，这也是共享引擎的前提。",
      },
      {
        q: "对一个使用 ReadChannelContent 上传的 POST 开启自动重试，最可能的后果是？",
        options: [
          "第二次发送完整的同一份文件",
          "第二次发送空 body 或半截内容",
          "请求被自动改成 GET",
          "客户端在编译期报错",
        ],
        answer: 1,
        explanation: "通道只能消费一次，重试时旧通道已耗尽，服务端收到空 body 或不完整内容；流式上传要可重试必须能重新打开数据源或走分片协议。",
      },
      {
        q: "DoubleReceive 插件解决的是什么问题？",
        options: [
          "把响应体缓存起来供多次读取",
          "提升连接复用率",
          "自动压缩请求体",
          "在失败时自动重试请求",
        ],
        answer: 0,
        explanation: "它把响应内容缓存到内存或磁盘，让日志、校验与业务代码都能读到 body，代价是内存或 IO 开销。",
      },
    ],
  },
  {
    id: "kmp-sqldelight-driver",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "SQLDelight 驱动层：单写者、通知与迁移执行",
    subtitle: "编译期保证了 SQL 的形状，运行期保证的是并发与顺序。",
    minutes: 44,
    difficulty: 3,
    tags: ["sqldelight", "sqlite", "driver", "wal", "transaction"],
    keyPoints: [
      "SqlDriver 只有查询、执行、事务、监听、关闭五个方法，平台差异全部藏在实现里",
      "同一时刻只有一个写者，事务里发挂起调用等于把写锁交给网络与磁盘",
      "嵌套事务没有保存点，内层回滚会连外层已写入的数据一起回滚",
      "表变更通知在提交后合并发出，跨驱动实例与跨进程的写不会触发它",
      "迁移是运行期按版本顺序执行的一段代码，必须在旧库副本上验证过才能发布",
    ],
    sections: [
      {
        type: "p",
        text: "SQLDelight 的编译期保证只覆盖 SQL 的形状：列名、类型、参数个数。真正让数据层在线上出问题的是运行期的并发与顺序——谁先写、写多久、写完通知谁、升级时按什么顺序改表，这些都在驱动层。驱动的接口面窄得可以背下来：查询、执行、事务、监听、关闭。平台差异不在签名里，在实现里：连接怎么管、锁怎么加、通知什么时候发、忙等超时到了怎么办。把驱动当成透明的 SQLite 封装，就会在第一个长事务或第一次跨线程写上撞墙；而这些问题在开发机的小数据集上几乎不会出现，只会在线上高并发或升级用户身上出现。",
      },
      { type: "h", text: "驱动接口：五个方法背后的三套实现" },
      {
        type: "p",
        text: "生成的代码只依赖 SqlDriver 这一层，所以换平台驱动不需要改业务。实现差异集中在三处。AndroidSqliteDriver 走 SupportSQLiteOpenHelper，连接由系统 SQLiteDatabase 管理，WAL 与忙等策略受框架控制，能直接复用 Room 时代的数据库文件；NativeSqliteDriver 直接调系统 sqlite3，日志模式、线程模式、忙等超时、外键开关都要在 DatabaseConfiguration 里显式配置，漏一项就是一个默认值带来的行为差异；JdbcSqliteDriver 走 JDBC，连接行为取决于 URL 参数，内存库还必须保住唯一连接，否则最后一个连接关闭时库就没了。还有一个接口演进值得知道：开启异步生成后，查询返回的不再是值而是 QueryResult，调用点要 await，Web 端的 worker 驱动正是靠它把结果跨线程搬回来。驱动的关闭也有顺序：先移除监听、再结束事务、最后关连接，反过来会收到「连接已关闭」这类二次错误，把真实原因埋在噪音里。",
      },
      {
        type: "code",
        title: "驱动配置、专用写调度器与短事务",
        language: "kotlin",
        code:
          "val driver = NativeSqliteDriver(\n" +
          "    DatabaseConfiguration(\n" +
          "        name = \"app.db\",\n" +
          "        version = AppDatabase.Schema.version,\n" +
          "        journalMode = JournalMode.WAL,\n" +
          "        threadingMode = DatabaseConfiguration.THREADING_MODE_SERIALIZED,\n" +
          "        busyTimeout = 5_000,\n" +
          "        foreignKeyConstraints = true,\n" +
          "    ),\n" +
          "    AppDatabase.Schema,\n" +
          ")\n" +
          "\n" +
          "val writes = Dispatchers.IO.limitedParallelism(1)\n" +
          "val readers = Dispatchers.IO.limitedParallelism(4)\n" +
          "\n" +
          "suspend fun transfer(from: String, to: String, amount: Long) =\n" +
          "    withContext(writes) {\n" +
          "        db.transaction {\n" +
          "            db.accountQueries.debit(amount, from)\n" +
          "            db.accountQueries.credit(amount, to)\n" +
          "        }\n" +
          "    }\n" +
          "\n" +
          "fun observe(id: String): Flow<Account?> =\n" +
          "    db.accountQueries.selectById(id)\n" +
          "        .asFlow()\n" +
          "        .mapToOneOrNull(readers)",
      },
      { type: "h", text: "单写者：事务边界就是锁边界" },
      {
        type: "p",
        text: "SQLite 的并发模型很硬：同一时刻只允许一个写事务，WAL 模式下读可以并发、读写互不阻塞。这推出三条纪律。第一，事务必须短：把网络请求、文件 IO、日志上报放进事务，等于让写锁等在 IO 上，其他写全部排队，表现是随机超时或 SQLITE_BUSY。第二，事务必须显式切线程：生成的 API 是同步阻塞的，在主线程执行会直接卡帧，在协程里不切 IO 也只是把阻塞藏在别的调度器上，照样占着线程不释放。第三，写要串行化到同一个驱动实例：Android 上 SupportSQLite 自己会加锁，iOS 的序列化模式也是单连接，但为了「并行」建多个驱动实例指向同一文件，只会撞上跨连接的写锁竞争，忙等超时一到就抛异常。稳妥的做法是给写操作一个专用调度器（limitedParallelism(1)）或一条 Channel 队列，所有写经过同一条路径，读走另一条；这样锁不会互相踩，排队长度也可观测。事务里禁止调用 suspend 函数这条规则要写进评审清单，因为它不会报错，只会让线上偶发超时变得无法复现。",
      },
      {
        type: "table",
        headers: ["并发模式", "连接", "写并发", "典型失败"],
        rows: [
          ["Android + WAL", "框架连接池，多读一写", "框架加锁串行", "长事务导致卡顿与超时"],
          ["Native SERIALIZED", "单连接", "全部串行", "事务里做 IO，所有访问一起等"],
          ["Native MULTITHREADED", "连接池", "多写竞争", "SQLITE_BUSY 偶发抛出"],
          ["多驱动实例同一文件", "多连接", "跨连接竞争", "忙等超时，极端情况损坏风险"],
        ],
      },
      { type: "h", text: "嵌套事务与通知：提交点才是可见点" },
      {
        type: "p",
        text: "嵌套事务是最容易误判的语义：SQLDelight 没有保存点，内层 transaction 默认加入外层，内层抛异常会让整个事务回滚，内层主动回滚同样会带走外层已经写入的数据。需要「局部失败不影响整体」时，正确做法是把可能失败的部分改成先校验再写，或者拆成两个独立事务用补偿逻辑收尾，而不是指望嵌套事务当 savepoint。noEnclosing 参数可以强制要求当前没有外层事务，适合加在仓储方法上做防御：一旦被上层整体包进事务就直接抛错，把设计问题暴露在测试而不是线上。通知的时机同样关键：表变更通知在事务提交后合并发出，回滚不发通知，所以观察式查询在事务中间读不到未提交的数据，这是特性不是缺陷。但通知依赖同一个驱动实例，跨实例或跨进程的写不会触发，另一个进程改了库、界面不刷新是预期行为，需要自己加轮询或进程间通知。asFlow 的收集者收到通知后会重新执行查询，表很大而查询没有索引时，一次通知就是一次全表扫描，写入频繁时能把 CPU 打满。",
      },
      { type: "h", text: "迁移与验证：把运行期风险前移到测试" },
      {
        type: "p",
        text: "迁移是两个世界的交界：schema 在编译期被校验，迁移却在运行期按版本顺序执行，中间隔着用户手里的旧库。SQLDelight 的做法是每个版本一个迁移文件，运行时从当前版本逐级执行到目标版本，构建插件能校验迁移链是否覆盖所有版本，但校验不了数据本身。所以发布前必须做两件事：在真实旧版本数据库的副本上跑一遍迁移，确认耗时与结果；对迁移后的表做一次关键查询，确认索引与约束还在。大表加索引或改列类型可能耗时数秒，放在启动路径上会让用户以为应用卡死，正确做法是后台迁移加功能开关，迁移完成前禁用相关入口。降级方案也要提前想：迁移失败时是回滚到备份空库重新同步，还是保留旧库并禁用新功能，两条路的用户影响完全不同。最后是版本号纪律：schema 版本只能加不能减，回滚发布时如果代码版本低于数据库版本，驱动会因为数据库版本过高直接抛错，这种事故只能靠发布流程避免。测试上用内存驱动跑完整条迁移链，再在真机上补一条从上一版本升级的用例，两条都过再合并。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "事务不是 try/catch 的作用域",
        text: "嵌套事务不提供保存点，内层回滚会带走外层已写入的数据。需要局部失败语义就拆成独立事务或用补偿，不要用嵌套 transaction 当异常隔离。",
      },
    ],
    interview: [
      {
        q: "SqlDriver 的接口面有多窄？平台实现的主要差异在哪？",
        a: "核心就是按标识符执行查询、执行写语句、开启事务、增删监听、关闭这几组方法，生成的代码只依赖它，所以换驱动不用改业务。差异在实现：Android 走 SupportSQLiteOpenHelper，连接与 WAL 由框架管；Native 直连 sqlite3，日志模式、线程模式、忙等超时要显式配置；JDBC 走连接池，内存库要保住唯一连接。这些差异不会在编译期暴露，只在多线程写、长事务、进程重启时显形，所以配置要写死在代码里而不是依赖默认值。",
        level: "高频",
      },
      {
        q: "为什么事务必须短，并且要切到 IO 线程？",
        a: "SQLite 是单写者模型，事务持有写锁期间其他写会阻塞或失败，事务越长锁竞争与超时概率越高；事务里再发挂起调用会把锁持有时间拉长到不可控。驱动 API 本身是阻塞的，在主线程执行直接卡 UI，在协程里也要 withContext 切到 IO 或专用写调度器。正确做法是把一组写操作收敛成一个短事务，事务内只做数据库操作，网络、计算与日志放到事务外；写操作串行到同一个驱动实例，避免跨连接的锁竞争。",
        level: "高频",
      },
      {
        q: "嵌套事务的语义是什么？noEnclosing 解决什么问题？",
        a: "内层事务默认加入外层，共享同一个底层事务，没有保存点：内层抛异常或主动回滚都会让整个事务回滚，外层已写入的数据一起丢失。noEnclosing 为 true 时要求当前没有外层事务，被上层整体包进事务就直接抛错，用来保护那些必须独立提交的仓储方法。需要真正的局部失败语义，应该拆成独立事务并用补偿逻辑处理，而不是把希望寄托在嵌套事务上。",
        level: "进阶",
      },
      {
        q: "观察式查询靠什么拿到更新？什么情况下会收不到？",
        a: "写操作提交后，驱动按表名发出变更通知，Query 的 asFlow 订阅相关表，收到通知后重新执行查询并发射新结果。收不到的情况有三类：写和读用了不同的驱动实例；写在另一个进程里完成；事务回滚（本来就不该通知）。另外通知是冷流的触发源，没有收集者就不会查询，收集者所在作用域取消后停止。热点表上多个收集者会各自执行查询，需要合并订阅或改用共享流。",
        level: "进阶",
      },
      {
        q: "设计一个共享数据层，写路径怎么做到既并发安全又可观测？",
        a: "把驱动收在一个仓储实现里，所有写经过一条串行通道：可以是 limitedParallelism(1) 的调度器，也可以是一条 Channel 加单个消费者。每次写是一个短事务，事务里只做数据库操作；写前校验、写后通知都在事务外。队列长度、单次事务耗时、失败率做成指标，超过阈值就告警。读走独立调度器与只读连接，避免被写阻塞。这样既满足 SQLite 的单写者模型，又能在出问题时看到是排队、锁等待还是某条语句本身慢。",
        level: "系统",
      },
      {
        q: "数据库迁移失败或升级崩溃，线上怎么兜底？",
        a: "先区分迁移失败与文件损坏：迁移失败通常启动即抛且可复现，损坏表现为随机 IO 错误。兜底策略是备份、重建、上报：迁移前备份数据库文件，失败时回滚到备份并用空库加服务端同步恢复；损坏时删除文件重建，把本地未同步数据标脏。所有异常上报版本号与迁移步骤，否则无法定位是哪一版引入的。长期方案是缩短迁移链、每次发布前在旧库副本上跑迁移测试、把高风险迁移改成后台执行并配功能开关。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在外层事务里再开一个 transaction，内层主动 rollback，结果是？",
        options: [
          "只回滚内层写入，外层保留",
          "整个事务一起回滚，外层已写入的数据也丢失",
          "内层回滚被忽略，全部提交",
          "编译期报错，不允许嵌套",
        ],
        answer: 1,
        explanation: "嵌套事务共享同一个底层事务且没有保存点，内层回滚会把整个事务标记为回滚，外层数据一起丢失。",
      },
      {
        q: "表变更通知在什么时机发出？",
        options: ["每条语句执行后立即发出", "事务提交后合并发出", "查询被收集时发出", "数据库关闭时发出"],
        answer: 1,
        explanation: "通知在事务提交后统一发出，回滚不发通知，所以观察式查询看不到未提交的中间状态。",
      },
      {
        q: "多个驱动实例指向同一个数据库文件，最可能的结果是？",
        options: [
          "读写性能线性提升",
          "跨连接写锁竞争，出现忙等超时",
          "自动合并为一个连接",
          "SQLDelight 在编译期拒绝这种配置",
        ],
        answer: 1,
        explanation: "SQLite 的单写者模型是文件级的，多连接只会增加锁竞争与忙等超时，极端情况下还有损坏风险。",
      },
    ],
  },
  {
    id: "kmp-datastore",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "DataStore 写路径：原子替换、单实例与损坏恢复",
    subtitle: "它保证的是「不出现半个文件」，不是「不丢数据」。",
    minutes: 38,
    difficulty: 2,
    tags: ["datastore", "preferences", "proto", "corruption", "migration"],
    keyPoints: [
      "每次写入都重写整个文件，靠临时文件加原子替换保证不出现半个状态",
      "同一文件在同一进程只能有一个实例，重复创建会直接抛异常",
      "updateData 的变换可能被重跑，必须纯、快、可重入，且相等时能跳过写入",
      "读取失败与文件损坏是两件事：前者抛 IOException，后者交给 corruptionHandler",
      "单进程假设是硬约束，多进程并发写会静默丢更新",
    ],
    sections: [
      {
        type: "p",
        text: "DataStore 在 KMP 里的角色很明确：替代 SharedPreferences 与各种手写配置文件，提供一套带协程与 Flow 的小型持久化。它的 API 只有读、写、迁移三件事，容易上手，也容易误用——最常见的误用是把它当数据库。理解它的文件模型之后，很多决策会自然清晰：为什么写入会随文件变大而变慢、为什么同一个文件只能有一个实例、为什么损坏要靠 handler 而不是异常重试、为什么多进程场景它直接不适用。这一章按写入路径、单实例约束、失败模式、加密与观测四条线展开，最后给出一套可以落地的选型与兜底顺序。",
      },
      { type: "h", text: "文件模型：一次写入等于一次全量重写" },
      {
        type: "p",
        text: "DataStore 的模型比想象中简单：一个文件、一个序列化器、一把进程内的锁。Preferences 把键值对序列化成 protobuf，Proto DataStore 把你的消息序列化，每次 updateData 都把整个状态写一遍。写入路径是「写临时文件、刷盘、原子替换」，所以崩溃时要么看到旧文件、要么看到新文件，不会看到半个 JSON。这带来两个直接后果：写入成本与文件大小成正比，几十 KB 的配置没问题，几 MB 的 base64 图片会让每次改一个开关都重写整份数据；读取是懒的，第一次 collect 才读盘，之后走内存缓存，只有本进程的写会更新缓存。也因此它不适合当数据库：没有部分更新、没有查询、没有跨文件事务。选型可以按数据形态分：小配置与偏好用 Preferences，结构化但整体读写的用 Proto，需要查询、分页、关联的用 Room，大文件放文件系统、DataStore 里只存路径。这条边界不划清，就会出现「把聊天记录塞进 DataStore」这类设计，然后在第一次全量重写时付出代价。如果确实需要频繁写，先检查是不是把本该留在内存的临时状态也落了盘，这类问题换存储解决不了。",
      },
      {
        type: "code",
        title: "工厂、迁移、原子更新与容错读取",
        language: "kotlin",
        code:
          "val darkKey = booleanPreferencesKey(\"dark_mode\")\n" +
          "\n" +
          "object SchemaMarker : DataMigration<Preferences> {\n" +
          "    override suspend fun shouldMigrate(current: Preferences) =\n" +
          "        current[darkKey] == null\n" +
          "\n" +
          "    override suspend fun migrate(current: Preferences) =\n" +
          "        current.toMutablePreferences().apply { this[darkKey] = false }\n" +
          "\n" +
          "    override suspend fun cleanUp() = Unit\n" +
          "}\n" +
          "\n" +
          "val store = PreferenceDataStoreFactory.createWithPath(\n" +
          "    corruptionHandler = ReplaceFileCorruptionHandler { emptyPreferences() },\n" +
          "    migrations = listOf(SchemaMarker),\n" +
          "    scope = CoroutineScope(Dispatchers.IO + SupervisorJob()),\n" +
          "    produceFile = { baseDir / \"settings.preferences_pb\" },\n" +
          ")\n" +
          "\n" +
          "suspend fun setDark(enabled: Boolean) {\n" +
          "    store.updateData { prefs ->\n" +
          "        prefs.toMutablePreferences().apply { this[darkKey] = enabled }\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "val dark: Flow<Boolean> = store.data\n" +
          "    .catch { emit(emptyPreferences()) }\n" +
          "    .map { it[darkKey] ?: false }\n" +
          "    .distinctUntilChanged()",
      },
      { type: "h", text: "单实例与并发：一把锁关不住两个进程" },
      {
        type: "p",
        text: "DataStore 在进程内维护一张活跃文件表，同一个文件第二次创建会抛 IllegalStateException 并提示存在多个实例。这不是 bug 而是保护：两个实例各缓存一份状态，A 写完 B 不知道，下一次 B 写就把 A 的更新覆盖。所以 Android 上用属性委托或单例容器持有，KMP 里用依赖注入的 singleton 作用域，测试里每个用例用独立临时文件。多进程是另一回事：文件锁只在进程内有效，两个进程同时 updateData 会各自读到旧值再写回，后写的赢，先写的那次更新静默消失。DataStore 明确不支持多进程，需要跨进程共享配置时，要么把写收敛到一个进程再通过 Binder 或 socket 转发，要么换支持多进程的存储。updateData 的变换函数也要当心：它可能因为并发或重试被多次执行，里面不能有副作用（打点、发请求、改外部变量），否则一次保存会上报两次；变换运行在 DataStore 自己的调度器上，做重活会拖慢其他写。还有一点：变换返回与旧值相等的新对象时 DataStore 会跳过写入，所以自定义类型要正确实现 equals，否则每次 update 都触发一次磁盘写。",
      },
      {
        type: "table",
        headers: ["存储", "写入粒度", "查询能力", "多进程", "适用"],
        rows: [
          ["Preferences DataStore", "整文件重写", "无", "不支持", "开关、偏好、小配置"],
          ["Proto DataStore", "整文件重写", "内存里自己筛", "不支持", "结构化配置、类型安全"],
          ["Room", "行级", "SQL", "有限支持", "列表、关联、分页"],
          ["文件加路径登记", "追加或覆盖", "自己实现", "看实现", "大对象、缓存、导出文件"],
        ],
      },
      { type: "h", text: "失败模式：IOException、损坏与版本" },
      {
        type: "p",
        text: "读取链路有三类失败，处理方式完全不同。第一类是 IO 异常：磁盘满、权限、文件被删，data 流会抛 IOException，收集方必须 catch 并给出降级值，否则界面永远停在加载态。第二类是内容损坏：序列化失败或字节被截断，序列化器抛 CorruptionException，DataStore 用 corruptionHandler 决定怎么恢复，常见做法是替换成空配置并上报，让用户重新设置而不是每次启动都崩。第三类是版本不兼容：Proto 字段类型改了但旧数据还在，这类最隐蔽，因为反序列化可能成功而语义错了，防护手段是字段只增不改、废弃字段用 reserved 占住编号、新增字段给默认值。迁移是另一条线：从旧存储迁过来要在首次读取前完成，迁移逻辑必须幂等，运行到一半被杀掉下次还能继续；迁移失败要能回退，不能出现旧数据删了、新数据没写进去。工程上把迁移做成一次性任务并记录完成标记，比依赖文件是否存在判断更可靠。测试覆盖三类：正常读写、损坏文件、从旧版本迁移，用临时目录跑，不要碰真实用户目录。另外，损坏恢复后要确认下一次写入覆盖的是坏文件本身，而不是另建了一个新路径。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "「原子」不等于「安全」",
        text: "原子替换只保证不出现半个文件；它不保证不丢更新、不保证加密、也不保证跨进程一致。这三件事都得自己补，缺一件就会在某个机型或某个版本上集中爆发。",
      },
      { type: "h", text: "加密、性能与观测" },
      {
        type: "p",
        text: "DataStore 落盘是明文，包含 token、用户标识这类敏感字段时必须自己加一层：常见做法是在 Serializer 里用平台加密（Android 的 Keystore、iOS 的 Keychain 派生密钥）做 AES-GCM，密文连同 nonce 一起写进文件；密钥放 Keychain 或 Keystore，不要硬编码，也不要把密钥存进同一个 DataStore。加密的代价是每次读写都要解密整个文件，文件越大越慢，所以敏感数据尽量拆成独立的小文件。性能上关注三个指标：首次读取耗时（冷启动读盘加反序列化）、单次写入耗时（与文件大小成正比）、写入频率（快速连点会放大 IO）。优化手段不是换库，而是减少写：高频变化的临时状态留在内存，只在关键节点落盘；大对象挪出 DataStore；短时间内的多次更新合并。观测上至少记录三件事：当前文件大小、读写失败次数、corruptionHandler 触发次数，这三个指标能覆盖大部分线上问题。最后一条：不要在主线程等第一次读取，冷启动时的几十毫秒在低端机上会被放大成明显白屏。",
      },
    ],
    interview: [
      {
        q: "DataStore 的写入路径是什么？为什么崩溃不会留下半个文件？",
        a: "updateData 先在内存里算出新状态，序列化后写入同目录的临时文件，刷盘后原子替换目标文件。替换是文件系统层面的原子操作，所以进程在任何时刻被杀，磁盘上要么是完整的旧文件、要么是完整的新文件，不存在写到一半的中间态。代价是每次写都要重写整份数据，写入成本与文件大小成正比，大文件会明显变慢。这也是它不适合存大对象的原因。",
        level: "高频",
      },
      {
        q: "为什么同一个文件不能创建多个 DataStore 实例？",
        a: "每个实例在内存里维护自己的状态缓存，并且只感知自己发起的写。两个实例指向同一文件时，A 写入后 B 的缓存还是旧值，B 下一次 updateData 会基于旧值算出新状态并整文件覆盖，A 的更新就此丢失。所以库在进程内维护活跃文件表，第二次创建直接抛异常。正确做法是单例持有；测试里为每个用例生成独立文件，避免共享状态。",
        level: "高频",
      },
      {
        q: "updateData 的变换函数为什么要保持纯粹？",
        a: "变换可能因为并发或内部重试被执行多次，如果里面有打点、网络请求、修改外部变量这类副作用，一次业务保存会被放大成多次。它运行在 DataStore 的调度器上，做重计算会拖慢其他写入。另一个细节是相等性：变换返回与旧值相等的新对象时库会跳过写盘，所以自定义类型必须正确实现 equals，否则每次 update 都会触发一次真实写入。把变换做成纯函数、只做赋值与轻量校验，是最稳的写法。",
        level: "进阶",
      },
      {
        q: "读取时 IOException 与 CorruptionException 分别该怎么处理？",
        a: "IOException 是环境问题（磁盘、权限、文件被删），data 流会把它抛给收集方，收集方要 catch 并给降级值，不能让界面卡在加载态。CorruptionException 是内容问题（序列化失败、字节被截断），由 corruptionHandler 决定恢复策略，常见是替换成空配置并上报，让用户重新设置。前者可重试，后者重试没有意义。两类都要有埋点，否则无法区分是设备问题还是数据问题。",
        level: "进阶",
      },
      {
        q: "需要跨进程共享配置时，DataStore 为什么不能用？替代方案是什么？",
        a: "它的并发控制是进程内的一把锁加内存缓存，文件锁不跨进程，两个进程各自读到旧值再写回，后写的覆盖先写的，更新静默丢失；活跃文件表的检查也只在单进程内有效。替代方案是把写收敛到一个进程（例如主进程提供 Binder 接口，其他进程通过它读写），或者换支持多进程的存储（Room 配合同步机制、系统级的 Settings 或 ContentProvider）。如果只是读多写少，也可以让其他进程只读、写统一走主进程。",
        level: "系统",
      },
      {
        q: "设计一个设置中心，你会怎么安排 DataStore 的文件与迁移？",
        a: "按敏感性与变更频率拆文件：账号与 token 单独一个加密文件，界面偏好一个明文文件，缓存类的路径登记另放。每个文件单例持有，作用域与进程对齐。迁移写成幂等的一次性任务，带完成标记，失败可回退，并在首次读取前执行完。类型上用 Proto 而不是把 JSON 塞进字符串，字段只增不改、废弃字段 reserved。观测三项：文件大小、读写失败次数、损坏恢复次数。发布前用临时目录跑三类测试：正常读写、损坏文件、旧版本迁移，确保升级用户不会在启动时崩。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "应用在 updateData 执行到一半时被系统杀死，重新启动后最可能看到什么？",
        options: [
          "文件被写成半截，反序列化抛异常",
          "要么是完整的旧文件，要么是完整的新文件",
          "文件被自动删除，恢复到默认配置",
          "DataStore 拒绝启动并要求清空数据",
        ],
        answer: 1,
        explanation: "写入走临时文件加原子替换，进程被杀时目标文件仍是完整的旧版本或新版本，不会出现半个文件。",
      },
      {
        q: "在同一个进程里对同一路径第二次创建 DataStore，会发生什么？",
        options: [
          "两个实例共享缓存，正常工作",
          "抛 IllegalStateException，提示存在多个实例",
          "后创建的实例自动接管",
          "只在写入时抛异常",
        ],
        answer: 1,
        explanation: "库在进程内检查活跃文件，重复创建直接失败，避免两个缓存互相覆盖造成丢更新。",
      },
      {
        q: "文件内容被截断导致反序列化失败，正确的处理入口是？",
        options: [
          "catch IOException 后重试读取",
          "交给 corruptionHandler 决定恢复策略",
          "直接删除应用数据",
          "等下一次写入时自动修复",
        ],
        answer: 1,
        explanation: "损坏会抛 CorruptionException，由 corruptionHandler 恢复（例如替换成空配置并上报），重试读取没有意义。",
      },
    ],
  },
  {
    id: "kmp-navigation",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "跨端导航：返回栈、参数边界与两端的返回语义",
    subtitle: "返回栈是唯一真相，界面只是它的投影。",
    minutes: 42,
    difficulty: 3,
    tags: ["navigation", "compose-multiplatform", "back-stack", "deeplink", "restoration"],
    keyPoints: [
      "返回栈是唯一真相，导航必须发生在副作用里，不能在组合中直接调用",
      "类型安全路由把参数变成构造器参数，但能过边界的类型受 NavType 映射限制",
      "每个返回栈条目是 ViewModelStoreOwner 与 SavedStateRegistryOwner，出栈即清作用域",
      "saveState 与 restoreState 让多 tab 各自保留栈，但栈只活在内存里，进程死亡就没了",
      "两端的返回语义不同：Android 有系统返回与预测性返回，iOS 是边缘手势加导航控制器",
    ],
    sections: [
      {
        type: "p",
        text: "导航库的核心是一个返回栈：navigate 压入条目，pop 弹出条目，界面只是栈顶条目的投影。这个模型解释了大部分「导航 bug」的成因——在组合期间调用 navigate 会在每次重组时重复压栈；在协程里导航但没确认当前条目还在栈顶，会推出两个页面；把导航当成事件发进 Channel，配置变更后收集者重建，事件已经丢了。跨端之后还多一层：同一套栈要同时满足 Android 的系统返回、iOS 的边缘手势、以及两套完全不同的状态恢复契约。这一章按栈模型、参数边界、条目作用域与恢复语义四条线展开，重点放在「同一个决策在两端为什么表现不同」。",
      },
      { type: "h", text: "返回栈模型：状态机而不是页面列表" },
      {
        type: "p",
        text: "把返回栈当成状态机，很多设计问题会自然收敛。栈里存的是路由加参数，不是页面实例；当前显示哪个页面由栈顶决定，页面之间的数据传递通过参数或结果通道，而不是互相持有引用。导航动作要放在副作用里：LaunchedEffect 响应一次性事件，或者把意图建模成状态、由界面观察后触发。多栈是另一个维度：底部导航的每个 tab 可以各自持有一个 NavController，切换时 saveState、切回来 restoreState，用户看到的还是原来的层级；如果所有 tab 共用一个栈，返回时会退到上一个 tab 的页面，体验是错的。栈深度也要有上限：从通知连续点进详情页会让栈无限增长，launchSingleTop 与 popUpTo 必须显式配置，默认值不会替你考虑重复入口。还有一点容易忽略：出栈时被移除条目的状态会被清掉，如果业务要求「返回后仍保留筛选条件」，要么把条件放进路由参数，要么把它提升到更高层的作用域。",
      },
      {
        type: "code",
        title: "类型安全路由、单顶压栈与 tab 状态保留",
        language: "kotlin",
        code:
          "@Serializable\n" +
          "data class Feed(val tab: String = \"home\")\n" +
          "\n" +
          "@Serializable\n" +
          "data class Detail(val id: String)\n" +
          "\n" +
          "NavHost(navController, startDestination = Feed()) {\n" +
          "    composable<Feed> { entry ->\n" +
          "        FeedScreen(\n" +
          "            tab = entry.toRoute<Feed>().tab,\n" +
          "            onOpen = { id ->\n" +
          "                navController.navigate(Detail(id)) {\n" +
          "                    launchSingleTop = true\n" +
          "                }\n" +
          "            },\n" +
          "        )\n" +
          "    }\n" +
          "    composable<Detail> { entry ->\n" +
          "        DetailScreen(id = entry.toRoute<Detail>().id)\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "// 切换 tab：清到起始页并保存当前栈\n" +
          "navController.navigate(Feed(tab = next)) {\n" +
          "    popUpTo(navController.graph.findStartDestination().id) { saveState = true }\n" +
          "    launchSingleTop = true\n" +
          "    restoreState = true\n" +
          "}",
      },
      { type: "h", text: "类型安全路由：参数如何过边界" },
      {
        type: "p",
        text: "类型安全路由把「字符串路径加手写参数解析」换成了「可序列化类加构造器参数」：navigate 时直接传对象，取参时 toRoute，参数名写错在编译期就会暴露。代价是它把序列化契约引入了导航层：路由类必须可序列化，字段类型必须能映射到 NavType，而映射表是有限的——基本类型、字符串、枚举，以及元素为这些类型的列表可以，自定义类型要么实现 NavType 并注册，要么退化成字符串再解析。可空与默认值也要小心：默认值不会写进 URL，恢复时依赖构造器的默认值；一旦默认值改了，旧栈恢复出来的参数会变，这类问题只在进程死亡恢复时出现。深层链接是同一套映射的另一端：URI 模板里的占位符要与字段同名同类型，含斜杠或中文的 id 必须走 query 或先编码，否则解析会在第一个斜杠处断掉。参数里不要塞大对象：路由会被序列化进 SavedState，一个大列表会让状态包膨胀，Android 上还会撞上 Binder 事务大小限制；正确做法是只传 id，数据由目标页自己拉。最后，转场动画与栈操作要一起考虑：popUpTo 带 inclusive 会连目标页一起弹出，配合动画时容易出现「页面闪一下再消失」，条件要写清楚。",
      },
      {
        type: "table",
        headers: ["方案", "返回栈", "状态恢复", "平台手势", "适用"],
        rows: [
          ["Navigation CMP", "官方栈，条目级作用域", "内存栈加 rememberSaveable", "Android 系统返回，iOS 需接入", "与 Jetpack 生态一致的项目"],
          ["Decompose", "组件树即栈", "可持久化", "各平台自行实现", "需要严格生命周期与一致行为"],
          ["Voyager", "Screen 栈", "部分支持", "自行实现", "小项目快速起步"],
          ["手写 sealed 状态机", "自己维护", "自己实现", "自己实现", "页面少、规则简单"],
        ],
      },
      { type: "h", text: "条目作用域、结果回传与手势" },
      {
        type: "p",
        text: "条目作用域是导航库最有价值的隐式契约：composable 里拿到的 NavBackStackEntry 同时是 ViewModelStoreOwner、SavedStateRegistryOwner 与 LifecycleOwner，viewModel() 默认挂在这个条目上，出栈即清理。理解这一点能避开两类错误：把共享 ViewModel 挂在条目上，返回后状态丢了；把应该随页面销毁的 ViewModel 挂到根容器上，页面退出后协程还在跑。结果回传的正确姿势是写前一个条目的 savedStateHandle，再在前一个条目里观察它的 StateFlow；直接持有回调 lambda 在进程死亡后必然失效，而 savedStateHandle 至少能在同一个栈内传递。生命周期也要按条目看：只有栈顶条目处于 RESUMED，被覆盖的条目降到 STARTED，入栈时前一个页面不该继续做重活，比如持续定位或轮询。手势是两端差异最大的部分：Android 的系统返回与预测性返回要求在手势进行时就给出目标页预览，库支持就接上；iOS 的边缘滑动要跟导航控制器或自定义手势协调，否则会出现「滑动返回了但栈没变」或者「栈弹了但页面没动」的错位。测试上 Navigation 提供 TestNavHostController，可以在不启动界面的情况下断言当前路由与栈深度，这是回归测试里性价比最高的一层。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "导航是副作用，不是组合的一部分",
        text: "在 composable 函数体里直接 navigate，会在每次重组时重复执行。放进 LaunchedEffect，或以状态驱动、只在状态变化时压一次栈，才能保证一次意图对应一次入栈。",
      },
      { type: "h", text: "状态恢复与两端的返回语义" },
      {
        type: "p",
        text: "状态恢复分三层：内存中的返回栈、rememberSaveable 保存的界面状态、持久化的业务状态。返回栈与 rememberSaveable 在配置变更（旋转、深色切换）时由框架恢复，进程被杀后只有写进 SavedStateRegistry 的部分能回来；iOS 没有系统级的进程死亡恢复契约，ComposeUIViewController 重建时内存状态全部丢失，所以关键业务状态必须落到持久层，不能依赖 rememberSaveable。Android 上还要注意包大小：把列表、位图、大 JSON 塞进 savedStateHandle，会在后台被回收时触发 TransactionTooLargeException，正确做法是只存 id 与轻量标记。两端的返回语义要在产品层面对齐：Android 用户习惯系统返回键与手势，iOS 用户习惯左上角返回与边缘滑动，跨端共用界面时，返回按钮位置、手势触发区域、以及「根页面返回是否退出应用」的规则都要分别定义。深层链接的入口也不同：Android 走 Intent 与 App Links，iOS 走 Universal Links，导航库只负责把 URI 映射到路由，分发与冷启动时的栈构造要自己写。把导航图当契约评审，路由名、参数、返回行为写进设计文档，比在代码里散落 navigate 调用更容易发现「返回后到底回到哪里」这类问题。",
      },
    ],
    interview: [
      {
        q: "为什么不能在 composable 函数体里直接调用 navigate？",
        a: "组合函数会在状态变化时反复执行，函数体里的 navigate 会把「重新组合」变成「重复压栈」，用户按一次返回发现还在同一页，或者栈里堆了十几个相同条目。导航本质是副作用，应该放进 LaunchedEffect 并只响应一次事件，或者把意图建模成状态、观察状态变化后触发。还要避免导航后立即更新同一份状态导致再次触发，必要时在导航后清掉事件标记。",
        level: "高频",
      },
      {
        q: "返回栈条目上的 ViewModel 什么时候被清理？",
        a: "条目是 ViewModelStoreOwner，viewModel() 默认挂在该条目上；条目出栈或被移除时，它的 ViewModelStore 被清空，ViewModel 的 onCleared 被调用，viewModelScope 里的协程随之取消。被另一个页面覆盖不会触发清理，条目仍在栈里。把 ViewModel 挂到根容器或单例上时，onCleared 可能永远不调用，协程只能随进程结束，这是页面退出后请求还在跑的常见原因。",
        level: "高频",
      },
      {
        q: "类型安全路由对参数类型有什么限制？",
        a: "路由类要可序列化，字段类型要能映射到 NavType：基本类型、字符串、枚举、以及元素为这些类型的列表可以直接用；自定义类型要么实现 NavType 并注册，要么退化成字符串在目标页解析。默认值不写进 URL，恢复时依赖构造器默认值，改默认值会让旧栈恢复出的参数变化。含斜杠、中文或空格的参数要编码或走 query。大对象不要放路由，会被序列化进 SavedState，既有大小限制也拖慢导航。",
        level: "进阶",
      },
      {
        q: "多 tab 应用怎么让每个 tab 保留自己的返回栈？",
        a: "每个 tab 一个 NavController，切换 tab 时用 popUpTo 起始页加 saveState 保存当前栈，目标 tab 用 restoreState 恢复；launchSingleTop 避免重复压栈。共用一个 NavController 会让返回行为跨 tab 串味，用户从 A tab 进入详情再切到 B tab，返回时会回到 A 的详情。还需要定义「再次点击当前 tab」的行为（回到 tab 根页）与「系统返回在根 tab」的行为（退出应用或回到默认 tab），这些都要显式实现。",
        level: "进阶",
      },
      {
        q: "跨端应用的返回手势与系统返回，怎么做到行为一致？",
        a: "先定义语义：返回是弹栈，栈底返回是退出页面还是切到默认 tab。Android 接系统返回与预测性返回，手势进行时就要有目标页预览，避免松手才跳转；iOS 接边缘滑动，通常与导航控制器或自定义手势协调，注意手势与横向滚动组件的冲突。两端都要处理「根页面返回」的分支，并且保证手势取消时栈不变。测试上覆盖三个场景：普通页面返回、栈底返回、手势中途取消，用 TestNavHostController 断言栈深度。",
        level: "系统",
      },
      {
        q: "进程被杀后恢复页面，导航层要保证什么？",
        a: "返回栈本身存在内存里，进程死亡后需要从保存的状态重建：Android 上框架会恢复 rememberSaveable 与 SavedStateRegistry 的内容，栈的恢复依赖导航库把栈写进保存状态；iOS 没有这套契约，重建时栈回到起始页。所以关键状态要分两类处理：可重建的数据用 id 重新拉取，用户输入类状态落持久层或 savedStateHandle。恢复后还要防止重复执行副作用（例如启动时自动跳转），用一个「已恢复」标记或幂等判断。测试要覆盖冷启动直达深链、恢复后返回、以及恢复失败时的兜底页。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在 composable 函数体里直接调用 navigate 的典型后果是？",
        options: [
          "编译失败",
          "每次重组都压入一个新条目",
          "返回栈被自动清空",
          "导航被延迟到下一帧",
        ],
        answer: 1,
        explanation: "组合会随状态变化重复执行，函数体里的导航调用没有「只执行一次」的保证，结果是重复压栈。",
      },
      {
        q: "页面出栈后，挂在 NavBackStackEntry 上的 ViewModel 会怎样？",
        options: [
          "继续存活直到进程结束",
          "随条目一起被清理，onCleared 被调用",
          "被移动到上一个条目",
          "只在配置变更时清理",
        ],
        answer: 1,
        explanation: "条目是 ViewModelStoreOwner，出栈时其 ViewModelStore 清空，ViewModel 被清理、协程被取消。",
      },
      {
        q: "iOS 上应用被系统杀掉后重新打开，返回栈与 rememberSaveable 的状态通常是？",
        options: [
          "与 Android 一样完整恢复",
          "由 iCloud 自动恢复",
          "丢失，回到起始页",
          "只恢复栈深度，不恢复页面内容",
        ],
        answer: 2,
        explanation: "iOS 没有系统级的进程死亡恢复契约，ComposeUIViewController 重建时内存状态丢失，关键状态要持久化。",
      },
    ],
  },
  {
    id: "kmp-viewmodel",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "跨端 ViewModel：作用域、SavedStateHandle 与生命周期收集",
    subtitle: "同一个 ViewModel 类，在两端的清理时机并不一样。",
    minutes: 40,
    difficulty: 3,
    tags: ["viewmodel", "lifecycle", "savedstate", "compose-multiplatform", "state"],
    keyPoints: [
      "ViewModel 的寿命由 ViewModelStoreOwner 决定，条目、根容器与单例是三种完全不同的作用域",
      "viewModelScope 默认跑在主调度器上，取消发生在 onCleared，而不是页面不可见时",
      "SavedStateHandle 只能装能进 Bundle 的值，iOS 还没有进程死亡恢复这层契约",
      "工厂与 CreationExtras 决定依赖从哪来，也决定 SavedStateHandle 能不能被创建",
      "收集状态要跟生命周期走，后台继续收集会把电量与流量一起烧掉",
    ],
    sections: [
      {
        type: "p",
        text: "ViewModel 在跨端项目里被当成「页面状态的标准容器」，但它本身只是一个带 onCleared 的普通对象：没有魔法，也没有自动的生命周期感知。它的寿命完全由 ViewModelStoreOwner 决定，而 owner 是谁、什么时候清空，两端并不一致。更麻烦的是，很多团队把平台侧的假设带了进来——以为旋转屏幕状态一定还在、以为 SavedStateHandle 一定能在进程死亡后恢复、以为 onCleared 等于页面不可见。这三条在 Android 上部分成立，在 iOS 上基本都不成立。这一章从作用域、状态保存、工厂与收集四个角度拆开讲，目标是让「状态该放哪」成为一个可以推理的决策，而不是靠试。",
      },
      { type: "h", text: "作用域：谁持有 ViewModel，谁决定它何时死" },
      {
        type: "p",
        text: "在 Compose 里调用 viewModel() 时，它会向上找最近的 ViewModelStoreOwner：导航库把每个返回栈条目注册成 owner，所以页面级 ViewModel 随出栈清理；没有导航时如果没人提供 owner，viewModel() 会直接抛异常，这是 CMP 项目第一次跑起来最常见的崩溃之一。三种作用域的语义差别很大：条目级适合页面状态，出栈即清；根容器级适合跨页面共享的会话状态，进程活着它就在；单例级其实是把 ViewModel 当普通对象用，onCleared 永远不会被调用，协程只能随进程结束。选错作用域的症状很典型：把购物车挂在条目上，返回后数量归零；把上传任务挂在条目上，切页就取消；把页面状态挂在根容器上，退出登录后还留着上一个用户的数据。工程上按「状态的生命周期」而不是「类的归属」来选作用域，并且只在模块边界暴露状态与意图，不让 UI 直接改 ViewModel 的内部可变字段。还有一个细节：viewModel() 的 key 默认是类名，同一个 owner 下取同一个类会拿到同一个实例，需要多个实例时必须显式传 key，否则两个列表页会共用一个 ViewModel。另外，viewModel() 只能在 Composable 或 ViewModelProvider 的上下文里调用，在普通工具函数里拿不到 owner；跨层传递状态要用参数或事件，而不是在工具类里偷偷取 ViewModel。",
      },
      {
        type: "code",
        title: "带 SavedStateHandle 的 ViewModel 与工厂",
        language: "kotlin",
        code:
          "class DetailViewModel(\n" +
          "    private val repo: DetailRepo,\n" +
          "    handle: SavedStateHandle,\n" +
          ") : ViewModel() {\n" +
          "    private val id: String = checkNotNull(handle[\"detail_id\"])\n" +
          "    private val _state = MutableStateFlow<DetailState>(DetailState.Loading)\n" +
          "    val state: StateFlow<DetailState> = _state.asStateFlow()\n" +
          "\n" +
          "    init {\n" +
          "        viewModelScope.launch {\n" +
          "            _state.value = runCatching { repo.load(id) }\n" +
          "                .fold(\n" +
          "                    onSuccess = { DetailState.Ready(it) },\n" +
          "                    onFailure = { DetailState.Failed(it.message) },\n" +
          "                )\n" +
          "        }\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "val detailFactory = viewModelFactory {\n" +
          "    initializer {\n" +
          "        DetailViewModel(\n" +
          "            repo = appGraph.detailRepo,\n" +
          "            handle = createSavedStateHandle(),\n" +
          "        )\n" +
          "    }\n" +
          "}",
      },
      { type: "h", text: "SavedStateHandle：能装什么，装不下什么" },
      {
        type: "p",
        text: "SavedStateHandle 是一张键值表，值最终要进 SavedStateRegistry，在 Android 上落到 Bundle，所以能装的类型被 Bundle 限制：基本类型、字符串、可序列化或 Parcelable、以及这些类型的数组与列表。装不下的东西——大对象、位图、复杂嵌套结构——要么序列化成字符串（注意大小），要么只存 id 由页面重新拉取。跨端还有一层差异：Android 有系统级的进程死亡恢复，SavedStateHandle 的内容会被写进系统保存的状态；iOS 没有这套契约，rememberSaveable 与 SavedStateHandle 都只在内存里，ComposeUIViewController 重建就没了。所以「用 SavedStateHandle 恢复表单」在 Android 上成立，在 iOS 上不成立，真要跨端一致就得把草稿落到 DataStore 或文件。getStateFlow 适合把 handle 里的值暴露成流，配合界面观察变化；直接 get 只在初始化时读一次，后续写入不会触发重组。还有一个容易被忽略的点：handle 的 key 是字符串，拼错不会报错，只会拿到 null，建议收敛成常量或用类型安全的包装。测试时可以直接用 SavedStateHandle(mapOf(\"detail_id\" to \"42\")) 构造，不必真的走一遍系统恢复。",
      },
      {
        type: "table",
        headers: ["状态持有者", "存活范围", "进程死亡", "适合"],
        rows: [
          ["remember", "组合生命周期", "丢失", "展开、滚动位置等纯 UI 状态"],
          ["rememberSaveable", "组合加配置变更", "Android 可恢复，iOS 丢失", "输入框、选中项等轻量状态"],
          ["ViewModel", "owner 生命周期", "丢失，除非配合 SavedStateHandle", "页面业务状态、请求编排"],
          ["单例或仓库", "进程", "丢失", "跨页面共享、缓存、会话"],
        ],
      },
      { type: "h", text: "工厂、依赖与测试" },
      {
        type: "p",
        text: "ViewModel 的构造依赖不是凭空来的：viewModel() 需要一个工厂，默认工厂只能创建无参构造的类，带仓库、带 SavedStateHandle 的类必须显式提供。viewModelFactory 加 initializer 是最轻的写法，initializer 块里能拿到 CreationExtras，createSavedStateHandle() 正是靠 extras 里的 SavedStateRegistryOwner 与 ViewModelStoreOwner 才能工作；这也意味着如果 owner 没提供 SavedStateRegistry，createSavedStateHandle 会直接抛异常，而不是返回空 handle。跨端项目里依赖注入通常用 Koin 或手写容器：Koin 的 koinViewModel 走自己的工厂，与 viewModelFactory 混用时注意不要重复创建；手写容器则把工厂定义在模块边界，UI 层只声明需要哪个 ViewModel，不关心它怎么被构造。测试的关键是调度器：viewModelScope 默认用 Dispatchers.Main.immediate，单元测试里不替换主调度器就会抛「Main dispatcher 未初始化」，正确做法是 setMain(StandardTestDispatcher()) 并用 advanceUntilIdle 推进。测试 SavedStateHandle 相关逻辑时直接构造 handle，测试工厂时断言依赖被正确注入，两层分开写比端到端跑一遍界面快得多。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "onCleared 不是「页面不可见」",
        text: "它只在 owner 清空时调用：出栈、退出登录销毁容器、进程结束。切到后台或被另一个页面覆盖都不会触发，别把「暂停轮询」写在 onCleared 里。",
      },
      { type: "h", text: "生命周期收集与常见泄漏" },
      {
        type: "p",
        text: "状态从 ViewModel 流到界面的最后一段最容易出问题。collectAsState 会在组合期间持续收集，页面进入后台、甚至被覆盖后仍在收，位置更新、轮询、大列表刷新都会继续消耗资源；collectAsStateWithLifecycle 把收集限制在 STARTED 以上，页面不可见时自动停止，回到前台再恢复，跨端项目里应该默认使用后者。事件类的东西（弹提示、导航、弹窗）不适合用 StateFlow 表达，因为状态会重放：旋转屏幕后上一次的导航事件会再触发一次；常见做法是用 Channel 的 receiveAsFlow，或者用一个带 id 的一次性事件队列，界面消费后标记已处理。泄漏主要来自三个方向：ViewModel 持有 Composable 的 lambda，lambda 又捕获了组合局部变量；ViewModel 持有平台上下文（Android 的 Activity、iOS 的 UIViewController）；viewModelScope 里启动的协程持有大对象且没有超时。前两个靠评审与静态检查，第三个靠给请求加超时与取消。最后是跨端差异：Android 上 ViewModel 随配置变更保留，iOS 上 ComposeUIViewController 重建时若 owner 也重建，ViewModel 会被清掉，所以不要假设旋转后状态一定还在，关键状态该持久化就持久化。如果同一份状态被两个 owner 共享，还要想清楚生命周期更短的那个先销毁时会发生什么：要么把作用域提升，要么在销毁时把状态落盘，否则下一次进入页面读到的可能是过期数据。",
      },
    ],
    interview: [
      {
        q: "ViewModel 的寿命由什么决定？三种作用域分别适合什么？",
        a: "由持有它的 ViewModelStoreOwner 决定：owner 的 ViewModelStore 清空时，ViewModel 的 onCleared 被调用。条目级（导航返回栈）适合页面状态，出栈即清；根容器级适合跨页面共享的会话状态，进程活着就在；单例级等于把它当普通对象，onCleared 不会调用，协程随进程结束。选错的表现是状态过早丢失或永远不释放。判断标准是「这份状态应该活多久」，而不是这个类属于哪个页面。",
        level: "高频",
      },
      {
        q: "SavedStateHandle 能存什么？跨端时有什么坑？",
        a: "它能存的值最终要进 Bundle：基本类型、字符串、可序列化或 Parcelable、以及它们的数组与列表。大对象、位图、复杂结构装不下，只能存 id 或序列化后的有限字符串。跨端坑在于恢复契约：Android 有系统级进程死亡恢复，handle 的内容会被保存；iOS 没有，handle 只在内存里，重建即丢。所以依赖它恢复的表单在 iOS 上会失效，需要跨端一致时应该把草稿落到 DataStore。另外 key 拼错不会报错，只会拿到 null。",
        level: "高频",
      },
      {
        q: "viewModelFactory 与 CreationExtras 各自解决什么问题？",
        a: "默认工厂只能创建无参构造的类，带依赖的 ViewModel 必须显式提供工厂；viewModelFactory 提供 initializer 语法，把构造逻辑写成 lambda。CreationExtras 是工厂能拿到的上下文，包含 ViewModelStoreOwner、SavedStateRegistryOwner 等，createSavedStateHandle 依赖它来创建 handle。没有提供 SavedStateRegistry 的 owner 会让 createSavedStateHandle 抛异常。跨端项目里 DI 框架会接管工厂，混用时要注意作用域与重复创建。",
        level: "进阶",
      },
      {
        q: "collectAsState 与 collectAsStateWithLifecycle 的区别是什么？",
        a: "前者在组合期间一直收集，页面不可见时仍然活跃；后者只在生命周期至少 STARTED 时收集，进入后台自动停止，回到前台恢复。对位置、轮询、日志这类持续消耗的资源，后者能显著降低后台开销，也能避免界面不可见时的状态更新引发无谓重组。代价是恢复时需要重新拉一次数据，要保证上游可重复订阅。跨端项目里应默认使用带生命周期的版本。",
        level: "进阶",
      },
      {
        q: "一次性事件为什么不能用 StateFlow 发？该怎么设计？",
        a: "StateFlow 是状态，会重放当前值：旋转屏幕或重新订阅时，上一次的事件会被再消费一次，表现为重复弹窗或重复导航。事件应该是一次性的：用 Channel 的 receiveAsFlow，消费一次即消失；或者用带自增 id 的事件队列，界面记录已处理的最大 id。事件还要处理「没有收集者」的情况，Channel 的缓冲策略与丢失语义要提前定义。状态与事件分开建模，是避免「旋转后重新支付」这类事故的关键。",
        level: "系统",
      },
      {
        q: "跨端 ViewModel 泄漏怎么排查与预防？",
        a: "先看引用链：ViewModel 是否持有 Composable 的 lambda、平台上下文、或回调里捕获了 View；这些引用会让页面与 Activity/UIViewController 无法释放。排查手段是转储堆看 ViewModel 的引用方，或在 onCleared 打点确认页面退出后是否触发。预防靠三件事：ViewModel 只依赖接口与纯数据，不持有平台类型；跨层通信用 Flow 而不是回调；协程加超时与作用域约束。iOS 上还要注意 owner 的重建时机，避免 ViewModel 被意外清掉或长期滞留。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "CMP 项目里第一次调用 viewModel() 就抛异常，最可能的原因是？",
        options: [
          "没有安装 Koin",
          "向上找不到 ViewModelStoreOwner",
          "ViewModel 缺少无参构造",
          "没有开启混淆",
        ],
        answer: 1,
        explanation: "viewModel() 需要最近的 ViewModelStoreOwner，没有导航或根容器提供 owner 时会直接失败；这与 DI 框架无关。",
      },
      {
        q: "onCleared 会在什么时候被调用？",
        options: [
          "页面进入后台时",
          "页面被另一个页面覆盖时",
          "owner 清空、ViewModel 被销毁时",
          "每次重组时",
        ],
        answer: 2,
        explanation: "只有 owner 的 ViewModelStore 被清空时才调用，例如出栈、销毁容器；后台与覆盖都不会触发。",
      },
      {
        q: "用 StateFlow 发「弹一次提示」这类事件，旋转屏幕后可能出现什么问题？",
        options: [
          "事件丢失，提示不再出现",
          "事件被重放，提示弹两次",
          "编译期报错",
          "内存泄漏",
        ],
        answer: 1,
        explanation: "StateFlow 会向新订阅者重放当前值，重新组合后事件被再次消费；一次性事件应用 Channel 或带 id 的队列。",
      },
    ],
  },
  {
    id: "kmp-resources",
    domainId: "kotlin-cross",
    module: "跨端工程",
    title: "Compose 资源共享层：Res 类、资源环境与多模块边界",
    subtitle: "生成的 Res 是 API，不是路径别名。",
    minutes: 37,
    difficulty: 2,
    tags: ["compose-resources", "multiplatform", "preview", "modularization", "bundle"],
    keyPoints: [
      "Res 类按模块生成，默认 internal，跨模块引用要显式打开公开并固定包名",
      "组合期用 stringResource，非组合期用挂起的 getString，两条路径的缓存与线程语义不同",
      "ResourceEnvironment 是资源读取的接缝，测试、预览与自定义目录都靠它注入",
      "字符串、图片、字节与字体的缓存粒度不同，大资源仍要自己按目标尺寸解码",
      "iOS 通过 NSBundle 查找资源，动态框架与静态链接的查找根不同，多模块时最容易断链",
    ],
    sections: [
      {
        type: "p",
        text: "Compose Multiplatform 的资源系统把「资源定位」变成了编译期常量：构建期扫描目录、生成 Res 访问器，运行期按平台打包。它解决了 Android res 与 iOS bundle 各写一套的老问题，但也带来新的边界——Res 是一个按模块生成的类，可见性、包名与打包路径都会影响它能不能被别的模块用到。多数团队踩的坑不是「资源读不出来」，而是「library 里的图 app 用不了」「预览里一片空白」「iOS 上某张图缺失」，这些都不是语法问题，而是模块与打包契约的问题。这一章从生成规则、读取路径、资源环境与打包查找四条线展开，把 Res 当成公开 API 来对待。",
      },
      { type: "h", text: "Res 类的生成规则：可见性、包名与模块" },
      {
        type: "p",
        text: "资源在 composeResources 目录里声明，构建期为每个模块生成一个 Res 类；类名固定，包名可配，默认与被生成的模块同包且是 internal。internal 在单模块应用里没问题，一旦资源声明在 library、消费方在 app，就编译不过，因为 Res 对另一个模块不可见。解决办法是打开 publicResClass 并显式指定 packageOfResClass，让 Res 成为公开 API；这也意味着资源改名等于公开 API 改名，要按语义化版本对待。多模块项目还要处理「哪些模块需要生成 Res」：没有任何资源的模块如果也生成，会出现空 Res 类甚至包名冲突，把 generateResClass 配成 never 或只在需要的模块开启更省心。自定义目录适合把资源挪到团队约定的路径，但一旦挪动，构建脚本与 CI 的资源清单都要跟着改，收益主要是与既有工程结构对齐。最后一个细节是命名：目录里的文件名会变成属性名，大小写、连字符、数字开头的处理规则由插件决定，不规范会在生成阶段报错，最好在提交前统一成小写下划线。把这些规则写进模块模板，比事后解释「为什么 library 里的图 app 用不了」便宜得多。",
      },
      {
        type: "code",
        title: "组合期与非组合期读取，以及字节与图片",
        language: "kotlin",
        code:
          "@Composable\n" +
          "fun ShareSheet(userName: String) {\n" +
          "    val title = stringResource(Res.string.share_title)\n" +
          "    val body = stringResource(Res.string.share_body, userName)\n" +
          "    val logo = painterResource(Res.drawable.brand_logo)\n" +
          "\n" +
          "    Column {\n" +
          "        Image(painter = logo, contentDescription = null)\n" +
          "        Text(title)\n" +
          "        Text(body)\n" +
          "    }\n" +
          "}\n" +
          "\n" +
          "// 非组合期：挂起读取，需要一个可用的资源环境\n" +
          "suspend fun shareText(userName: String): String =\n" +
          "    getString(Res.string.share_body, userName)\n" +
          "\n" +
          "// 字节：每次调用都会真读，别放在列表项里反复执行\n" +
          "suspend fun loadAgreement(): ByteArray = Res.readBytes(\"files/agreement.html\")\n" +
          "\n" +
          "val brandFont = Font(Res.font.brand_bold, FontWeight.Bold)",
      },
      { type: "h", text: "读取路径：组合期、挂起与非组合" },
      {
        type: "p",
        text: "同一份字符串有三条读取路径，语义不同。组合期用 stringResource，它在 composition 里读当前资源环境，并在 Locale 变化时触发重组，返回普通 String，适合直接渲染。非组合期（ViewModel、仓库、通知文案）用挂起的 getString，它需要一个 ResourceEnvironment，Android 上从 Context 拿，iOS 上从 bundle 拿，跨端代码通常通过注入拿到；这条路径没有重组，读到的是调用那一刻的语言，切语言后已生成的文案不会自己变。字节与文件用 Res.readBytes 或 getUri，都是挂起函数，前者把内容读进内存，后者给一个平台 URI 供播放器或图片库使用。图片走 painterResource，字体走 Font(Res.font.x)，它们的解码与加载由各自的资源类型处理，缓存粒度也不同：字符串按 Locale 缓存，图片按资源与尺寸缓存，字节每次调用都会真读。这意味着在列表里对同一张大图反复 readBytes 会把 IO 打满，正确做法是用 painterResource 让图片管线接管，或者自己加一层缓存。线程上也要注意：挂起的读取不要在组合里用 rememberCoroutineScope 随手 launch，重组会重复触发，应该用 produceState，或者让 ViewModel 提前读好再暴露状态。",
      },
      {
        type: "table",
        headers: ["读取方式", "上下文", "挂起", "缓存", "典型用途"],
        rows: [
          ["stringResource", "Composable", "否", "按 Locale", "界面文案"],
          ["getString", "任意", "是", "按 Locale", "ViewModel、通知、日志"],
          ["Res.readBytes", "任意", "是", "无", "配置、协议文本、小二进制"],
          ["painterResource", "Composable", "解码在平台侧", "按资源", "图片与图标"],
          ["Font(Res.font.x)", "Composable", "异步加载", "按字体", "自定义字体"],
        ],
      },
      { type: "h", text: "ResourceEnvironment：测试、预览与自定义读取" },
      {
        type: "p",
        text: "ResourceEnvironment 是资源读取的接缝：它负责把资源标识解析成 URI、把字节读出来、把字符串查出来。默认实现按平台走文件系统或 AssetManager，测试与预览可以替换成从 classpath 或内存读的实现，这样预览不会因为拿不到 assets 而白屏。CMP 通过 LocalResourceEnvironment 暴露当前环境，自定义时要在根节点提供；它同时影响字符串、图片与字节读取，替换后要保证三类资源都能被解析，否则会出现「文案有了、图片裂了」。自定义目录与自定义环境经常一起用：资源放在非常规路径时默认环境找不到，必须在环境里把路径映射过去。测试上的价值更大：共享层的格式化逻辑（占位符、数组、复数）可以在普通单元测试里用挂起的 getString 验证，不必启动界面；但要记得提供环境，否则会抛资源找不到。预览是另一条线：Android Studio 的预览进程没有真实 assets，官方通过预览专用的环境注入解决，自己封装了资源读取的库要跟着适配，否则设计评审时永远看不到真实文案。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "internal 的 Res 是一条模块边界",
        text: "资源声明在 library 时，不打开公开可见就等于把资源锁在模块内。编译期报错算幸运，怕的是把资源复制一份到 app，最后两份文案各自演化。",
      },
      { type: "h", text: "打包、查找与失效兜底" },
      {
        type: "p",
        text: "打包是资源系统最不跨端的一部分：Android 把资源放进 assets 的 composeResources 目录，桌面打进 jar，iOS 放进 app 或框架的 bundle。查找根也随之不同：iOS 上默认从主 bundle 找，资源如果随动态框架分发，就要在框架的 bundle 里找，静态链接时又回到主 bundle；这条差异在多模块、多 target 的项目里最容易断链，表现是 Android 正常、iOS 某张图空白。绕过办法是自定义环境把查找逻辑改成显式指定 bundle，或者在构建期把资源统一收拢到主 bundle。字体还有一层：iOS 的自定义字体要在 Info.plist 注册，或由资源系统在运行时加载，漏了注册会静默回退到系统字体，界面对齐全乱。失效兜底应该分类型：缺图用占位图，缺文案用 key 而不是崩溃，缺字体回退系统字体并上报。上线前的检查可以做两步：构建期比对资源清单与各平台产物，运行期在首屏做一次关键资源自检，把失败项上报。最后提醒一句：资源名与内容要一起进版本管理，删资源前先全局搜索引用，生成的 Res 让这件事变得可查，但动态拼接的地方查不到，那些地方要单独列清单。",
      },
    ],
    interview: [
      {
        q: "为什么 library 模块里声明的资源，app 模块引用不到？",
        a: "资源插件为每个模块生成一个 Res 类，默认可见性是 internal，只在该模块内可见；app 引用 library 的资源时编译器看不到那个类。解决方式是打开 publicResClass，并用 packageOfResClass 指定一个稳定的公开包名，让 Res 成为真正的跨模块 API。随之而来的约束是资源改名等于 API 改名，要按兼容性管理。另一种错误做法是把资源复制一份到 app，短期能跑，长期两份文案会各自演化。",
        level: "高频",
      },
      {
        q: "stringResource 与 getString 的差异是什么？",
        a: "stringResource 只能在 Composable 里调用，它读组合中的资源环境，Locale 变化会触发重组，返回普通字符串。getString 是挂起函数，可在 ViewModel、仓库等任意位置调用，但需要显式提供 ResourceEnvironment，读到的是调用时刻的语言，切语言后已生成的字符串不会自动更新。共享层的格式化逻辑用 getString，界面文案用 stringResource；混用会导致「设置里切了语言但部分文案没变」。",
        level: "高频",
      },
      {
        q: "ResourceEnvironment 解决了什么问题？",
        a: "它把资源读取从平台实现里抽出来：解析 URI、读字节、查字符串都经过它。默认实现按平台走文件系统或 AssetManager，替换实现就能让测试与预览从 classpath 或内存读资源，也能让非常规目录的资源被正确映射。它还统一了字符串、图片与字节三类读取，替换时要保证三类都能解析。对库作者来说，这是让资源逻辑可测试、可预览的关键接缝。",
        level: "进阶",
      },
      {
        q: "多模块项目的资源打包容易在哪些地方断链？",
        a: "三处最常见：library 的 Res 不可见或包名冲突，导致编译失败；各平台打包脚本漏配目录，导致运行期资源缺失；iOS 上查找根不对，动态框架里的资源不在主 bundle，静态链接时又在主 bundle。前两处靠构建期清单比对，第三处靠自定义环境显式指定 bundle，或把资源统一收拢到主 bundle。字体还要额外处理 Info.plist 注册，漏了会静默回退。",
        level: "进阶",
      },
      {
        q: "设计一套资源缺失的预防与兜底机制。",
        a: "分三层：构建期由脚本产出资源清单，与各平台产物比对，缺项直接卡住发布；启动期做关键资源自检，把失败的资源 id 上报，首屏用占位图与默认文案兜底；运行期读取失败不崩溃，缺图占位、缺文案显示 key、缺字体回退系统字体，同时上报。再配合命名规范与删除前的全局搜索，避免「删了图但代码里还有动态拼接的引用」。三层里构建期最便宜，运行期最贵，投入应该反过来分配。",
        level: "系统",
      },
      {
        q: "图片与字体的跨端资源要怎么控制内存与一致性？",
        a: "图片的关键是解码尺寸：按目标控件大小解码，原图直接解码在低端机上很容易 OOM；painterResource 的解码交给平台，缓存粒度也由平台决定，所以同一张图两端的内存表现可能不同，要分平台看峰值。大图或网络图用支持多平台的图片库统一接管解码与缓存。字体的关键是字重齐全与注册：自定义字体要显式声明所有字重，iOS 还要在 Info.plist 注册，否则会静默回退到系统字体导致排版错位。两端都要在真机上验证首屏与列表滚动时的内存曲线。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在 library 模块声明的资源，app 模块编译时提示找不到 Res，最直接的原因是？",
        options: [
          "资源目录名写错",
          "Res 默认是 internal，未对其它模块公开",
          "没有配置 iOS target",
          "缺少 ContentNegotiation 依赖",
        ],
        answer: 1,
        explanation: "每个模块生成自己的 Res，默认 internal；跨模块使用要打开公开可见并固定包名。",
      },
      {
        q: "在 ViewModel 里读取一个字符串资源，正确的方式是？",
        options: [
          "直接调用 stringResource",
          "用反射读 strings.xml",
          "调用挂起的 getString 并提供资源环境",
          "在 init 块里调用 painterResource",
        ],
        answer: 2,
        explanation: "stringResource 只能在 Composable 里用；非组合期要用挂起的 getString，并保证资源环境可用。",
      },
      {
        q: "Android 显示正常、iOS 上某张图空白，最可能的原因是？",
        options: [
          "图片格式在 iOS 上不支持",
          "资源打包或 bundle 查找路径不一致",
          "iOS 不支持 painterResource",
          "资源名大小写在 iOS 上被改写",
        ],
        answer: 1,
        explanation: "两端打包目录与查找根不同，动态框架与静态链接的 bundle 也不同，断链时只在运行时表现为空白。",
      },
    ],
  },
];

export const KOTLIN_PLUS2_C_CHECKS = {
  // ===== kmp-ktor-engine =====
  "kmp-ktor-engine": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "业务模块把同一个 CIO 引擎实例传给了两个 HttpClient，随后其中一个客户端被关闭。另一个客户端还能正常发请求吗？",
      options: [
        "不能，引擎会随第一个客户端一起关闭",
        "能，引擎由创建方持有，关闭客户端不影响引擎",
        "能，但必须重新安装一次插件",
        "不能，关闭时会把引擎标记为不可用",
      ],
      answer: 1,
      explanation: "传引擎实例时客户端不接管其生命周期，关闭客户端只影响它自己的管线；引擎要由创建方在应用退出时统一关闭。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "两个客户端共享一个引擎，A 发起大量并发下载后，B 的接口请求延迟明显上升。最准确的原因是？",
      options: [
        "共享连接池被占满，B 的请求在等待连接",
        "两个客户端的序列化插件互相覆盖",
        "A 的请求清空了 DNS 缓存",
        "B 的请求被自动重定向到 A 的域名",
      ],
      answer: 0,
      explanation: "共享引擎就是共享连接池与连接上限，A 占满后 B 只能排队；下载类流量应单独建引擎，并监控池的使用率。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "日志插件在响应阶段调用 bodyAsText 打印内容，业务代码随后再读同一个响应体，会看到什么？",
      options: [
        "正常返回完整 JSON",
        "抛 DoubleReceiveException",
        "返回空字符串但不报错",
        "触发一次自动重发",
      ],
      answer: 1,
      explanation: "响应体是只能消费一次的通道，日志读走后通道关闭，再读会抛异常；要同时满足日志与业务，应装 DoubleReceive 或约定只在边界读一次。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "上传请求用 ReadChannelContent 包装一次性通道，服务端返回 307 且客户端自动跟随。服务端最可能收到什么？",
      options: [
        "完整文件两次",
        "第二次请求的 body 为空或不完整",
        "一个 413 错误",
        "请求被自动改成 PUT",
      ],
      answer: 1,
      explanation: "307 要求保持方法与 body 重发，但通道已被消费，第二次只能发空 body 或剩余片段；这类请求应关闭自动重定向，自己判断状态码。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "要判断 iOS 上某个接口慢在 TLS 握手还是服务端首字节，应该看哪一层的数据？",
      options: [
        "插件层的请求总耗时",
        "引擎层的连接、解析与首字节指标",
        "业务日志里打印的请求参数",
        "崩溃上报里的堆栈",
      ],
      answer: 1,
      explanation: "插件层只知道整体慢；DNS、建连、TLS、首字节这些分段数据只有引擎层能提供，两端要用各自的引擎指标采集。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      q: "详情页需要解析接口返回的 JSON、上报原始 body 用于排查，同时把大文件流式落到磁盘。最合理的客户端设计是？",
      options: [
        "所有响应统一 bodyAsText，缓存同一份字符串复用",
        "小响应在边界一次性缓冲，大文件走 bodyAsChannel 流式处理，不装全局 DoubleReceive",
        "给所有请求装 DoubleReceive，缓存放内存",
        "关闭 expectSuccess，让非 2xx 也走正常解析",
      ],
      answer: 1,
      explanation: "小响应缓冲一次成本可控，大响应必须流式；全局 DoubleReceive 会把大响应也缓存进内存或磁盘，反而放大内存与 IO。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      q: "应用退出时先关闭引擎、再关闭客户端，日志里出现大量 ClientEngineClosedException。正确的处理是？",
      options: [
        "先关客户端取消在途请求，再关引擎，顺序反了才会出现该异常",
        "只关引擎即可，客户端不需要关闭",
        "两个同时关闭，异常可以忽略",
        "先关引擎能更快释放连接，异常属于正常现象",
      ],
      answer: 0,
      explanation: "引擎关闭后客户端再发请求或收尾就会命中已关闭的引擎；正确顺序是先客户端后引擎，让在途请求以取消结束。",
    },
  ],

  // ===== kmp-sqldelight-driver =====
  "kmp-sqldelight-driver": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "Android 与 iOS 共用同一份 .sq 与生成代码，但两端数据库行为出现差异。最先应该核对什么？",
      options: [
        "两端 .sq 文件是否完全一致",
        "各自驱动的连接、线程模式、日志模式与忙等超时配置",
        "生成代码的包名是否相同",
        "Kotlin 编译器版本是否一致",
      ],
      answer: 1,
      explanation: "SQL 与类型由同一份 .sq 保证，行为差异来自驱动实现与配置；线程模式、WAL、busyTimeout、外键开关都要两端对齐。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "一个事务里先写订单、再调用远程接口确认库存，高峰期出现大量写超时。最可能的原因是？",
      options: [
        "事务内做了网络等待，写锁被长时间持有",
        "订单表缺少主键",
        "SQLDelight 不支持事务",
        "读操作把写锁抢走了",
      ],
      answer: 0,
      explanation: "单写者模型下写锁是全局的，事务里等网络会让所有写排队；远程校验应移到事务外，事务内只做本地写。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "仓储方法内部开了一个 transaction，调用方又在 transaction 里调用它。内层抛异常后，外层已写入的数据会？",
      options: [
        "保留，只有内层写入被回滚",
        "一起回滚，因为嵌套事务没有保存点",
        "被提交但标记为脏数据",
        "触发编译期错误",
      ],
      answer: 1,
      explanation: "内层默认加入外层并共享同一个底层事务，异常会让整个事务回滚；需要局部失败语义应拆成独立事务或先校验。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "写入成功，但界面上的观察式查询没有刷新。最先应该排查什么？",
      options: [
        "是否有另一个进程同时写了数据库",
        "写和读是否使用同一个驱动实例、事务是否真的提交",
        "查询是否使用了 SELECT 语句",
        "数据库文件是否被压缩过",
      ],
      answer: 1,
      explanation: "通知由驱动在提交后发出，跨实例或回滚都不会通知；先确认读写同实例且事务已提交，再查监听是否被移除。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "发布前对迁移的验证，哪一项最容易被跳过却最致命？",
      options: [
        "在空库上跑一遍建表",
        "在真实旧版本数据库副本上跑迁移，检查数据与耗时",
        "检查 SQL 关键字是否大写",
        "统计 .sq 文件的数量",
      ],
      answer: 1,
      explanation: "空库建表永远成功，只有旧库副本能暴露迁移缺失、顺序错误与耗时问题；开发机删库重建的习惯会让这些问题直到线上才出现。",
    },
    {
      chapter: 1,
      keyPoint: 5,
      q: "写操作偶发 SQLITE_BUSY，日志显示多个协程同时写。最合理的改造是？",
      options: [
        "把所有写包进更大的事务，减少提交次数",
        "用单并发的写调度器或 Channel 串行化写，缩短事务并设置忙等超时",
        "给每个协程各建一个驱动实例提高并行",
        "关闭 WAL 以减少锁",
      ],
      answer: 1,
      explanation: "单写者模型下并行写只会增加竞争；串行化写、缩短事务、设置合理 busyTimeout 才对症，多驱动实例会放大问题。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      q: "回滚发布时，线上代码版本低于用户设备上的数据库版本，应用启动即崩。正确的兜底是？",
      options: [
        "捕获异常后继续用旧代码读新库",
        "迁移前备份，失败时回滚到备份并用空库加服务端同步恢复，同时上报版本",
        "把数据库版本号直接改小",
        "让用户手动清除应用数据",
      ],
      answer: 1,
      explanation: "版本高于代码时必须走备份与重建路径，不能强行用旧代码读新库；schema 版本只能加不能减，回滚发布要靠流程避免。",
    },
  ],

  // ===== kmp-datastore =====
  "kmp-datastore": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "设置项每次修改都会触发一次完整写盘，随着配置项增多，保存变得卡顿。最可能的原因是？",
      options: [
        "DataStore 把整份配置重写成新文件，成本随文件大小增长",
        "每次写入都重建数据库索引",
        "写操作被放到了主线程",
        "文件系统不支持原子替换",
      ],
      answer: 0,
      explanation: "每次 updateData 都序列化并重写整个文件，配置越大越慢；应拆文件、避免大对象，并合并高频更新。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "两个模块各自创建了指向同一路径的 DataStore，运行时报了多个实例的异常。正确的修法是？",
      options: [
        "捕获异常后继续使用第二个实例",
        "收敛为单例，通过依赖注入共享同一个实例",
        "给第二个实例换一个文件名",
        "关闭 corruptionHandler",
      ],
      answer: 1,
      explanation: "库在进程内检查活跃文件，重复创建直接失败；两个实例会互相覆盖缓存，正确做法是单例共享，测试用独立临时文件。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "updateData 的变换里调用了埋点上报，结果一次保存上报了两次。原因是？",
      options: [
        "变换可能因并发或内部重试被执行多次",
        "埋点 SDK 被重复初始化",
        "DataStore 每次读取都会触发变换",
        "写入被原子替换了两次",
      ],
      answer: 0,
      explanation: "变换函数可能被重复执行，必须保持纯粹；副作用应放在 updateData 成功返回之后，而不是放进变换里。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "用户反馈设置偶尔恢复默认，日志里出现 CorruptionException。正确的处理方式是？",
      options: [
        "重试读取直到成功",
        "由 corruptionHandler 恢复成空配置并上报，同时保留问题文件供分析",
        "直接删除应用数据",
        "把文件改成只读",
      ],
      answer: 1,
      explanation: "损坏是内容问题，重试没有意义；handler 负责恢复可用状态，问题文件与触发次数要上报，便于定位是写入中断还是版本不兼容。",
    },
    {
      chapter: 1,
      keyPoint: 4,
      q: "需要让主进程与推送进程共享登录态，直接用 DataStore 会有什么问题？",
      options: [
        "文件锁与缓存只在进程内有效，并发写会静默丢更新",
        "两个进程会看到不同的文件路径",
        "DataStore 会自动加密，另一进程读不了",
        "推送进程无法访问文件系统",
      ],
      answer: 0,
      explanation: "DataStore 的并发控制是进程内的，多进程各读各写、后写覆盖先写；应把写收敛到一个进程转发，或换支持多进程的存储。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      q: "从 SharedPreferences 迁到 DataStore，最稳的迁移方式是？",
      options: [
        "首次启动时删掉旧文件，用默认值重建",
        "幂等迁移加完成标记，失败可回退，并在临时目录覆盖损坏与旧版本两类测试",
        "每次启动都读旧文件覆盖新文件",
        "在 UI 线程同步迁移，保证顺序",
      ],
      answer: 1,
      explanation: "迁移必须幂等、可续跑、可回退；删旧文件会丢数据，每次覆盖会抵消新写入，主线程迁移会卡启动。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      q: "设置里包含 token，需要落盘加密，同时不能拖慢冷启动。最合理的方案是？",
      options: [
        "全量配置放进一个加密文件，读写都整文件解密",
        "敏感字段单独小文件加密，密钥放 Keystore 或 Keychain，非敏感配置保持明文",
        "用 Base64 编码代替加密",
        "关闭原子替换以提升写入速度",
      ],
      answer: 1,
      explanation: "加密成本与文件大小成正比，拆小文件能把解密控制在必要范围；Base64 不是加密，关掉原子替换会引入半个文件的风险。",
    },
  ],

  // ===== kmp-navigation =====
  "kmp-navigation": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "详情页在组合函数体里根据状态直接调用 navigate，旋转屏幕后返回栈出现多个重复条目。原因是？",
      options: [
        "组合因状态变化重新执行，函数体里的导航被重复触发",
        "导航库不支持横屏",
        "旋转屏幕会清空返回栈",
        "ViewModel 被重建导致重复导航",
      ],
      answer: 0,
      explanation: "导航必须作为副作用只执行一次，放进 LaunchedEffect 或由状态变化驱动，才能避免重组时重复压栈。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "类型安全路由里把自定义的 Money 类型直接作为参数，最可能的结果是？",
      options: [
        "自动序列化成字符串，正常工作",
        "编译期或运行期失败，需要实现 NavType 或改成字符串",
        "只在 iOS 上失败",
        "参数被静默丢弃",
      ],
      answer: 1,
      explanation: "路由参数必须映射到 NavType，自定义类型要显式实现并注册，否则无法编码进路由；退化方案是传字符串在目标页解析。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "页面出栈后，页面内 viewModel() 创建的实例与它的协程会怎样？",
      options: [
        "继续运行，直到进程结束",
        "随条目清理，onCleared 被调用、协程被取消",
        "被移动到新的栈顶条目",
        "只在内存不足时清理",
      ],
      answer: 1,
      explanation: "条目是 ViewModelStoreOwner，出栈时它的 store 被清空，ViewModel 清理并取消 viewModelScope。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "底部导航用 saveState 与 restoreState 保留每个 tab 的栈，切换后滚动位置与层级都还在。应用被系统杀掉后重开，这些状态会？",
      options: [
        "完整恢复",
        "丢失，栈与 rememberSaveable 都是内存状态",
        "只恢复栈深度，不恢复页面",
        "由导航库写入磁盘后恢复",
      ],
      answer: 1,
      explanation: "saveState 保留的是内存中的栈；进程死亡后只有被 SavedStateRegistry 保存的部分能回来，iOS 上连这层也没有。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "Android 接入预测性返回后，用户手势进行中看到目标页预览，松手却回到原页面。最可能的原因是？",
      options: [
        "导航在手势开始时就提交了",
        "没有为目标页提供预览，或手势取消时栈被错误修改",
        "预测性返回不支持 Compose",
        "返回栈被清空",
      ],
      answer: 1,
      explanation: "预测性返回要求手势过程中展示目标页、取消时保持栈不变，只有在确认返回时才提交；预览与提交时机要分开处理。",
    },
    {
      chapter: 1,
      keyPoint: 5,
      q: "从通知深链直接打开详情页，处理后返回应该回到列表而不是退出应用。合理的设计是？",
      options: [
        "深链入口直接 replace 到详情页，不构造父栈",
        "深链入口构造列表加详情的栈，或用 popUpTo 建立父页面后再入详情",
        "在详情页监听返回键并手动启动列表",
        "禁止从通知进入详情页",
      ],
      answer: 1,
      explanation: "深链要自己构造合理的栈，否则返回会退出；可以用 popUpTo 建立父页面，或按入口类型合成栈，再用 launchSingleTop 去重。",
    },
    {
      chapter: 2,
      keyPoint: 6,
      q: "多 tab 应用里，用户在 A tab 打开详情后切到 B tab，再按系统返回，却回到了 A 的详情页。最可能的原因是？",
      options: [
        "两个 tab 共用了一个 NavController",
        "详情页没有配置转场动画",
        "返回栈深度超过上限",
        "iOS 的边缘手势冲突",
      ],
      answer: 0,
      explanation: "共用 NavController 时返回栈是全局的，跨 tab 的返回会串味；每个 tab 独立栈并配合 saveState 与 restoreState 才能隔离。",
    },
  ],

  // ===== kmp-viewmodel =====
  "kmp-viewmodel": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "把购物车 ViewModel 挂在导航条目上，用户从购物车进入商品详情再返回，数量归零。根本原因是？",
      options: [
        "条目级作用域随出栈销毁，ViewModel 被清理",
        "购物车数据没有持久化",
        "Compose 重组清空了状态",
        "viewModelScope 被提前取消",
      ],
      answer: 0,
      explanation: "条目级作用域随出栈销毁；跨页面共享的会话状态应提升到根容器或仓库，而不是挂在页面条目上。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "页面被另一个页面覆盖但仍在栈里时，viewModelScope 里的轮询会怎样？",
      options: [
        "自动暂停，因为 onCleared 被调用",
        "继续运行，onCleared 只在 owner 清空时触发",
        "被取消并在返回后重建",
        "抛出生命周期异常",
      ],
      answer: 1,
      explanation: "覆盖不会清理 owner，协程继续跑；要随可见性暂停，应使用生命周期感知的收集或显式控制，而不是依赖 onCleared。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "把整个用户对象列表塞进 SavedStateHandle，在 Android 后台被回收后恢复时最可能出现什么？",
      options: [
        "正常恢复，DataStore 会帮忙落盘",
        "触发 TransactionTooLargeException 或恢复失败",
        "自动压缩后恢复",
        "只在 iOS 上失败",
      ],
      answer: 1,
      explanation: "handle 的内容最终进 Bundle，大对象会撞上 Binder 事务大小限制；应只存 id 与轻量标记，数据由页面重新拉取。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "用 viewModelFactory 的 initializer 创建带 SavedStateHandle 的 ViewModel，运行时报找不到 SavedStateRegistry。原因是？",
      options: [
        "initializer 不能创建带参 ViewModel",
        "当前 owner 没有提供 SavedStateRegistry，createSavedStateHandle 无法工作",
        "忘记安装 Navigation",
        "SavedStateHandle 只能由系统注入",
      ],
      answer: 1,
      explanation: "createSavedStateHandle 依赖 CreationExtras 里的 SavedStateRegistryOwner 与 ViewModelStoreOwner，owner 不提供就会失败。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "列表页用 collectAsState 收集位置流，用户切到后台后仍在持续定位与重组。正确的修法是？",
      options: [
        "改用 collectAsStateWithLifecycle，让收集跟随生命周期",
        "把流改成 StateFlow",
        "在 onCleared 里取消定位",
        "降低定位频率",
      ],
      answer: 0,
      explanation: "collectAsState 在组合期间一直收集；带生命周期的版本在低于 STARTED 时停止，回到前台恢复，能显著降低后台开销。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      q: "表单页需要在进程死亡后恢复草稿，同时要求 iOS 行为一致。最合理的方案是？",
      options: [
        "依赖 SavedStateHandle，两端都能恢复",
        "草稿写入 DataStore 或文件，两端一致；SavedStateHandle 只放轻量状态",
        "用 rememberSaveable，iOS 也能恢复",
        "只在 Android 上恢复，iOS 直接丢弃",
      ],
      answer: 1,
      explanation: "iOS 没有进程死亡恢复契约，handle 与 rememberSaveable 都只在内存；要跨端一致必须把草稿持久化。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      q: "页面退出后 ViewModel 仍持有 Activity 上下文与一个捕获了组合局部变量的 lambda。最可能的后果是？",
      options: [
        "只有内存泄漏，不影响功能",
        "页面与 Activity 无法释放，严重时 OOM，回调还可能在已销毁的界面上执行",
        "编译期直接报错",
        "协程自动取消",
      ],
      answer: 1,
      explanation: "平台上下文与捕获组合变量的 lambda 会把页面生命周期拖进 ViewModel，退出后既泄漏又可能触发失效回调；应只依赖接口与纯数据。",
    },
  ],

  // ===== kmp-resources =====
  "kmp-resources": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "设计系统库里的 drawable 需要在 app 模块直接引用，编译时报找不到 Res。正确的处理是？",
      options: [
        "打开 publicResClass 并固定 packageOfResClass",
        "把资源复制一份到 app 模块",
        "关闭 generateResClass",
        "改用字符串路径在运行时读取",
      ],
      answer: 0,
      explanation: "Res 默认 internal，跨模块使用要公开并固定包名；复制资源会导致两份内容各自演化。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "通知栏文案需要在 Repository 里生成，正确的读取方式是？",
      options: [
        "调用 stringResource",
        "调用挂起的 getString 并提供资源环境",
        "用 painterResource 取字符串",
        "直接读 strings.xml 文件",
      ],
      answer: 1,
      explanation: "stringResource 只能在 Composable 里用；非组合期要用挂起的 getString，并保证资源环境可用。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "在测试里想验证共享层的占位符与复数格式，但拿不到真实 assets，最合适的做法是？",
      options: [
        "启动真实设备跑 UI 测试",
        "提供自定义 ResourceEnvironment，从 classpath 或内存读资源",
        "跳过格式化测试",
        "把字符串硬编码进测试",
      ],
      answer: 1,
      explanation: "ResourceEnvironment 是读取接缝，替换实现即可在没有 assets 的环境里跑格式化测试，也能用于预览。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "列表项里对同一张大图反复调用 Res.readBytes，最可能的结果是？",
      options: [
        "命中缓存，开销可忽略",
        "每次都真实读取与分配，IO 与内存双双上升",
        "自动转成 painterResource",
        "被编译器优化成一次读取",
      ],
      answer: 1,
      explanation: "readBytes 没有缓存，每次调用都读；图片应走 painterResource 让图片管线接管解码与缓存，或自己做缓存。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "资源随动态框架分发，Android 正常而 iOS 上图标空白。最可能的原因是？",
      options: [
        "iOS 不支持 PNG 格式",
        "查找根是主 bundle，资源实际在框架 bundle 里",
        "资源名大小写在 iOS 上被改写",
        "painterResource 在 iOS 上不可用",
      ],
      answer: 1,
      explanation: "iOS 默认从主 bundle 查找，动态框架里的资源需要显式指定 bundle，或用自定义环境把查找逻辑改对。",
    },
    {
      chapter: 2,
      keyPoint: 5,
      q: "多模块项目里，两个 library 配置了同一个 packageOfResClass，构建时出现类冲突。正确的修法是？",
      options: [
        "让每个模块使用不同的包名，或只在需要的模块生成 Res",
        "关闭所有模块的资源生成",
        "把资源全部合并到一个模块",
        "改用 internal 可见性",
      ],
      answer: 0,
      explanation: "Res 类名固定，包名相同就会冲突；按模块分配独立包名，或对无资源模块关闭生成，是可持续的做法。",
    },
    {
      chapter: 3,
      keyPoint: 6,
      q: "为避免上线后资源缺失，最有效的组合是？",
      options: [
        "只在启动时做一次自检",
        "构建期比对资源清单与各平台产物，运行期首屏自检并上报，缺失时占位兜底",
        "依赖编译器检查所有资源是否存在",
        "每次发布前人工点一遍主要页面",
      ],
      answer: 1,
      explanation: "编译器只校验引用，不校验产物；构建期清单比对把问题前移，运行期自检与占位兜底覆盖漏网，三层配合才稳。",
    },
  ],
};

export const KOTLIN_PLUS2_C_CAPSTONES = {
  "kmp-ktor-engine": {
    title: "场景：短视频 App 的共享网络层",
    scenario:
      "一款短视频应用的共享层用 Ktor 承载三类流量：业务接口、图片 CDN 与视频上传。Android 用 OkHttp 引擎，iOS 用 Darwin，CDN 域名启用了证书固定。灰度版本出现三个问题：上传成功率下降，服务端偶尔收到空文件；iOS 首帧接口比 Android 平均慢 600 毫秒；登出后仍有旧账号的请求在跑，日志里成片的 CancellationException。团队先回滚了 Ktor 版本，问题没有消失。",
    questions: [
      {
        q: "上传偶发空文件，最应该先检查哪条链路？",
        options: [
          "服务端存储配额是否已满",
          "流式 body 是否在重试或重定向后复用了已经消费的通道",
          "证书固定是否过期",
          "客户端是否禁用了 chunked 编码",
        ],
        answer: 1,
        explanation:
          "一次性通道被重试或 307 重放后只能发出空 body，这是空文件最典型的来源；应先确认上传接口关闭了自动重定向，并改成可重建的数据源。",
      },
      {
        q: "定位 iOS 首帧慢，下一步最有效的是？",
        options: [
          "把 iOS 引擎换成 CIO",
          "统一加大超时时间",
          "对比两端 DNS、建连、TLS 与首字节的分段数据",
          "关闭 HTTP/2 观察变化",
        ],
        answer: 2,
        explanation:
          "只有引擎层的分段数据能区分慢在解析、握手还是服务端；换引擎或加大超时只会掩盖问题，无法定位。",
      },
      {
        q: "登出后旧请求仍在跑，最合理的改造是？",
        options: [
          "应用级容器持有客户端，登出时取消会话作用域并关闭客户端",
          "每次请求新建一个客户端",
          "在拦截器里丢弃旧响应",
          "关闭日志插件减少干扰",
        ],
        answer: 0,
        explanation:
          "请求的生命周期要跟会话作用域绑定，登出时取消作用域并关闭客户端；新建客户端会丢连接池，丢弃响应并不能停止已发出的请求。",
      },
    ],
  },
  "kmp-sqldelight-driver": {
    title: "场景：记账应用的写入一致性",
    scenario:
      "一款记账应用把数据层迁到 SQLDelight，Android 与 iOS 共用 schema 与迁移文件。灰度后出现三类反馈：高峰期偶发写入失败并提示数据库忙；一笔转账在中途失败后，转出方扣了钱、转入方没有加钱；升级用户小比例启动即崩，日志显示数据库版本高于代码。排查发现事务里还调用了远程风控接口，并且为了提升并发，两个模块各自创建了驱动实例。",
    questions: [
      {
        q: "转账不一致的根因是？",
        options: [
          "缺少外键约束",
          "事务里等远程接口造成长事务，嵌套事务回滚又带走了外层写入",
          "没有开启 WAL",
          "账户表缺少索引",
        ],
        answer: 1,
        explanation:
          "长事务把写锁拖住，内层失败回滚共享事务，转出与转入失去原子性；远程校验应移出事务，嵌套改为独立事务或先校验。",
      },
      {
        q: "写入失败与忙等超时，优先做哪项改造？",
        options: [
          "增加驱动实例数量",
          "关闭 WAL 减少锁",
          "把写串行化到单并发调度器，缩短事务并设置 busyTimeout",
          "改成内存数据库",
        ],
        answer: 2,
        explanation:
          "单写者模型下并行写只会放大竞争；串行化写、缩短事务、设置合理的忙等超时才是对症做法。",
      },
      {
        q: "版本高于代码导致的启动崩溃，发布流程上怎么防？",
        options: [
          "捕获异常后继续用旧代码读新库",
          "schema 版本只加不减，回滚前确认兼容，迁移前备份并准备重建路径",
          "把数据库版本号改小",
          "让用户清除应用数据",
        ],
        answer: 1,
        explanation:
          "版本必须单调递增，回滚发布要评估数据库兼容性；备份与重建是最后的兜底，不能靠吞异常或改小版本号。",
      },
    ],
  },
  "kmp-datastore": {
    title: "场景：设置中心的四类线上问题",
    scenario:
      "一款出海应用的设置中心用 Preferences DataStore 保存语言、主题、通知开关与登录 token，文件约 300KB。灰度后出现四类反馈：部分用户设置偶发恢复默认；切换语言后部分页面文案不变；主进程与推送进程同时写导致登录态丢失；冷启动偶发白屏。团队打算把 token 继续放进同一个文件，并用 Base64 处理后再落盘。",
    questions: [
      {
        q: "设置偶发恢复默认，最可能的原因是？",
        options: [
          "文件损坏后 corruptionHandler 把它替换成了空配置",
          "用户手动清理了缓存",
          "多进程写导致后写覆盖先写",
          "自定义类型没有实现 equals",
        ],
        answer: 0,
        explanation:
          "损坏触发 handler 会用空配置覆盖，表现就是恢复默认；要保留问题文件并上报触发次数，确认是写入中断还是版本不兼容。",
      },
      {
        q: "登录态丢失的直接原因是？",
        options: [
          "token 自然过期",
          "多进程并发写互相覆盖，后写者基于旧值整文件重写",
          "缺少从旧存储的迁移",
          "没有做加密",
        ],
        answer: 1,
        explanation:
          "DataStore 的锁只在进程内，两个进程各读旧值再写回，先写的那次更新消失；应把写收敛到一个进程，或换支持多进程的存储。",
      },
      {
        q: "对「token 放同一文件并用 Base64」的评价是？",
        options: [
          "可以接受，Base64 已经足够安全",
          "Base64 不是加密，应拆成独立小文件，用 Keystore 或 Keychain 派生密钥加密",
          "应该改用 MD5 处理后再存",
          "应该明文保存但限制文件权限",
        ],
        answer: 1,
        explanation:
          "Base64 只是编码；加密成本与文件大小成正比，敏感字段单独小文件、密钥交给平台密钥库，才既可读又可控。",
      },
    ],
  },
  "kmp-navigation": {
    title: "场景：电商应用迁移后的导航错位",
    scenario:
      "一款电商应用从 Android 单端迁到 Compose Multiplatform，导航统一用 Navigation CMP 的类型安全路由。测试发现四个问题：从推送进入订单详情后按返回直接退出应用；旋转屏幕后详情页重复弹出评价弹窗；iOS 边缘滑动返回时页面动了但返回栈没变；底部五个 tab 互相切换后，返回会串到另一个 tab 的详情页。",
    questions: [
      {
        q: "推送进入详情后返回退出应用，正确的修法是？",
        options: [
          "在详情页拦截返回键并手动打开首页",
          "深链入口构造首页加详情的栈，或用 popUpTo 建立父页面",
          "禁止从推送进入详情页",
          "把 startDestination 改成详情页",
        ],
        answer: 1,
        explanation:
          "深链要自己合成合理的栈，返回才有父页面可回；拦截返回键只是掩盖问题，改起始页会让冷启动落在错误页面。",
      },
      {
        q: "旋转屏幕后重复弹出评价弹窗，根因是？",
        options: [
          "评价事件用 StateFlow 表达，重新订阅时被重放",
          "ViewModel 被重建",
          "返回栈被重复压入",
          "转场动画没有执行完",
        ],
        answer: 0,
        explanation:
          "StateFlow 会向新的收集者重放当前值，旋转后事件被再消费一次；一次性事件应用 Channel 或带 id 的队列。",
      },
      {
        q: "tab 之间返回串栈，最可能的原因是？",
        options: [
          "没有配置转场动画",
          "返回栈深度超过上限",
          "五个 tab 共用了一个 NavController",
          "没有使用 launchSingleTop",
        ],
        answer: 2,
        explanation:
          "共用控制器时返回栈是全局的，跨 tab 的返回自然串味；每个 tab 独立栈并配合 saveState 与 restoreState 才能隔离。",
      },
    ],
  },
  "kmp-viewmodel": {
    title: "场景：社交应用的页面状态与上传任务",
    scenario:
      "一款社交应用的共享层用 ViewModel 管理页面状态与上传任务。迁到 CMP 后出现四个问题：进入详情页偶发崩溃，日志显示找不到 ViewModelStoreOwner；退出页面后上传任务仍在跑，完成后还弹出提示；旋转屏幕后提示重复弹出；iOS 从后台回来页面状态被重置。代码里 ViewModel 还持有 Activity 上下文用于弹 toast。",
    questions: [
      {
        q: "找不到 ViewModelStoreOwner 的崩溃，正确修法是？",
        options: [
          "在根节点提供 ViewModelStoreOwner，或把页面放进 NavHost",
          "给 ViewModel 加一个无参构造",
          "换一个依赖注入框架",
          "关闭代码混淆",
        ],
        answer: 0,
        explanation:
          "viewModel() 需要最近的 owner，导航条目与根容器都能提供；构造参数与 DI 框架都不是这个异常的原因。",
      },
      {
        q: "退出页面后上传仍在跑，最可能的原因是？",
        options: [
          "协程没有指定调度器",
          "上传任务挂在更高作用域的 ViewModel 上，onCleared 不会触发",
          "网络库自己重试了请求",
          "没有给上传加超时",
        ],
        answer: 1,
        explanation:
          "作用域决定清理时机；挂在根容器或单例上的任务不随页面出栈取消，需要显式取消或交给可控制的作用域。",
      },
      {
        q: "重复提示与 iOS 状态重置，分别对应哪两个问题？",
        options: [
          "事件用 StateFlow 重放；iOS 没有进程级恢复契约",
          "没有用 Channel；ViewModel 没有实现 equals",
          "生命周期太短；没有加超时",
          "没有替换主调度器；没有安装 Koin",
        ],
        answer: 0,
        explanation:
          "一次性事件用 StateFlow 会重放，改用 Channel；iOS 的 rememberSaveable 与 handle 只在内存，关键状态要持久化。",
      },
    ],
  },
  "kmp-resources": {
    title: "场景：设计系统组件库的资源边界",
    scenario:
      "一个设计系统拆成 tokens、icons、components 三个模块，资源集中放在 components 的 composeResources 目录，app 通过 components 引用。构建后出现四个问题：app 编译报 Res 不可见；Android Studio 预览里文案空白；iOS 上图标全部缺失但字体正常；icons 与 components 里各有一个同名图标，链接时报类冲突。",
    questions: [
      {
        q: "app 引不到 Res，正确的修法是？",
        options: [
          "打开 publicResClass 并固定 packageOfResClass",
          "把资源复制一份到 app 模块",
          "关闭 generateResClass",
          "改成运行时反射读取",
        ],
        answer: 0,
        explanation:
          "默认 internal 只在本模块可见；公开 Res 并固定包名才是可持续的跨模块 API，复制资源会埋下两份内容不一致的隐患。",
      },
      {
        q: "预览里文案空白，最可能的原因是？",
        options: [
          "预览不支持 Compose",
          "预览进程没有真实 assets，需要提供预览用的 ResourceEnvironment",
          "字符串太长被截断",
          "缺少主题配置",
        ],
        answer: 1,
        explanation:
          "预览环境与运行时资源来源不同，缺 assets 就查不到资源；用自定义 ResourceEnvironment 从 classpath 或内存读取即可。",
      },
      {
        q: "iOS 图标缺失但字体正常，最合理的判断是？",
        options: [
          "图标格式在 iOS 上不支持",
          "资源名的大小写被改写",
          "图标随框架分发，查找根不是主 bundle",
          "painterResource 在 iOS 上不可用",
        ],
        answer: 2,
        explanation:
          "字体走系统注册或另一条加载路径，图标缺失更像 bundle 查找根不对；自定义环境显式指定 bundle，或把资源收拢到主 bundle。",
      },
    ],
  },
};
