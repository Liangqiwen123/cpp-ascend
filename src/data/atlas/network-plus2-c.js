// Native Atlas · 网络域 · 客户端网络工程（Plus 2 / C）
// 6 个进阶专题：连接池、拦截器链、Retrofit Converter、gRPC、WebSocket 与 SSE。
// 每个专题按「机制 → 失效位置 → 可测量指标 → 工程取舍」组织，代码只做机制佐证。
// 全部使用普通字符串书写，不使用模板字面量与插值。

export const NETWORK_PLUS2_C_TOPICS = [
  {
    id: "okhttp-connection-pool",
    domainId: "network",
    module: "客户端网络工程",
    title: "连接池：复用、驱逐与池饥饿的真实代价",
    subtitle: "池里存的不是连接，是可以被再次命中的路由。",
    minutes: 43,
    difficulty: 3,
    tags: ["OkHttp", "连接池", "keep-alive", "HTTP/2", "连接复用"],
    keyPoints: [
      "连接池按 Address 分组，scheme、host、port、代理与 TLS 配置任一不同都算另一条路由，URL 相同不代表能复用。",
      "空闲连接默认保留 5 个、5 分钟，Dispatcher 的 maxRequests 与 maxRequestsPerHost 才是在途并发上限。",
      "复用前会做 socket 存活检查，但 NAT 超时与服务端 keep-alive 回收仍会留下半开连接，首个请求可能先失败一次。",
      "HTTP/2 下一条连接承载多条流，maxRequestsPerHost 变成逻辑并发；连接合并需要证书覆盖、IP 相同且服务端支持 h2。",
      "池饥饿通常不是池太小，而是响应体未关闭、拦截器阻塞或嵌套请求占满线程，调大池只会掩盖泄漏。",
    ],
    sections: [
      {
        type: "p",
        text: "连接复用的收益不在建立连接的那一行代码，而在它省掉的两次往返：TCP 三次握手与 TLS 握手。移动网络下这两次往返可能占掉一次请求的一半时间，因此 OkHttp 把连接放进池里，按路由缓存，等待下一个请求命中。但池不是越大越好，它缓存的是「可被再次使用的路由」，而不是「越多越快的连接」。不理解键是什么、什么时候驱逐、复用在什么条件下失效，调参就只是猜测：把空闲连接从 5 调到 50，可能只让文件描述符数量翻倍，复用率一点没变。更麻烦的是，池的状态不直接暴露给业务代码，问题往往以「偶发超时」「熄屏后第一屏慢」的形式出现，让人误以为是服务端或运营商的问题。要把它变成可诊断的对象，至少要能回答三个问题：当前有多少条空闲连接、命中复用与新建各占多少、每条连接对应哪条路由。这些数字不需要展示给用户，但必须能在排障时被拿出来对照。",
      },
      {
        type: "h",
        text: "池的键是路由，不是 URL",
      },
      {
        type: "p",
        text: "ConnectionPool 的内部是若干条 RealConnection，查找时按 Address 比较：scheme、host、port、代理类型与地址，以及 TLS 配置（证书锁、自定义 SSLSocketFactory、hostnameVerifier）都参与判定。同一个 URL 走直连与走代理是两条路由，同一个 host 换一个 OkHttpClient 实例也各自持有独立的池，彼此不共享。DNS 解析结果变化不会自动迁移已有连接，旧连接仍指向旧 IP，直到被驱逐或对端关闭。HTTP/2 的连接合并更严格：只有证书覆盖目标 host、解析到相同 IP 且服务端支持 h2 时才允许复用同一条连接，否则仍要新建。把池理解成「以路由为键的缓存」，就能解释为什么改 URL 参数不会增加复用，而换域名、换客户端或换 TLS 配置一定会。缓存键还包含代理认证与连接规格，因此「同一个域名」在 Wi-Fi 与蜂窝下也可能落到两条不同的路由上。连接合并的收益在跨域场景最明显，但前提是证书与 IP 同时满足，缺一不可。",
      },
      {
        type: "h",
        text: "复用判定与驱逐：5 个与 5 分钟只是默认值",
      },
      {
        type: "p",
        text: "默认构造的 ConnectionPool 最多保留 5 个空闲连接，每个空闲 5 分钟后被清理线程回收；这两个数字是经验值，不是协议要求。真正影响并发的是 Dispatcher 的 maxRequests 与 maxRequestsPerHost：前者限制全局在途请求，后者限制同一 host 的在途请求。HTTP/1.1 下后者同时受连接数约束，HTTP/2 下则变成逻辑流上限，因为一条连接可以承载多条流。复用前 OkHttp 会检查 socket 是否关闭、输入流是否耗尽，并在必要时做一次探测读取判断连接是否仍可用；但探测不是万能的，NAT 表项过期、服务端 keep-alive 超时、中间设备静默丢包都会留下「看起来还活着」的半开连接。驱逐因此有两套机制：按空闲时间与数量的被动清理，以及按可用性判定的主动剔除，两者都不能保证下一次写入一定成功。",
      },
      {
        type: "code",
        title: "显式配置池，并用 EventListener 观察获取与释放",
        code: 'class PoolMetrics : EventListener() {\n    private val acquired = AtomicInteger()\n    private val released = AtomicInteger()\n\n    override fun connectionAcquired(call: Call, connection: Connection) {\n        acquired.incrementAndGet()\n    }\n\n    override fun connectionReleased(call: Call, connection: Connection) {\n        released.incrementAndGet()\n    }\n\n    fun snapshot(): String =\n        "acquired=" + acquired.get() + ", released=" + released.get()\n}\n\nval pool = ConnectionPool(5, 5, TimeUnit.MINUTES)\nval client = OkHttpClient.Builder()\n    .connectionPool(pool)\n    .retryOnConnectionFailure(true)\n    .eventListenerFactory { PoolMetrics() }\n    .build()\n\n// 网络切换或熄屏恢复后旧连接多半已失效，主动清理可避免第一个请求先失败一次\nfun onNetworkChanged(pool: ConnectionPool) {\n    pool.evictAll()\n}',
        language: "kotlin",
      },
      {
        type: "h",
        text: "死连接、重试与一次多余的失败",
      },
      {
        type: "p",
        text: "最常见的线上现象是：熄屏十分钟后第一次请求失败，重试立刻成功。原因通常是池里的连接已经被 NAT 或服务端回收，客户端直到写入或读取时才发现。OkHttp 的 retryOnConnectionFailure 会在这种情况下换一条连接重试，对幂等请求几乎无感；但对已经写出 body 的 POST，重试是否安全取决于服务端是否幂等，客户端不能替它决定。另一个误区是用 pingInterval 治所有问题：它只对 HTTP/2 与 WebSocket 这类长连接有效，HTTP/1.1 的空闲连接不会因为它保活。网络切换时主动清理空闲连接是更直接的做法，代价是下一次请求要重新握手；若切换频繁，还应把清理做成防抖，避免每次信号抖动都把池打空。重试成功会掩盖问题，监控上要把这类「第二次才成功」的请求单独计数。",
      },
      {
        type: "table",
        headers: ["参数", "默认值", "实际作用", "误配后的症状"],
        rows: [
          ["maxIdleConnections", "5", "池中最多保留的空闲连接数", "调大后 fd 上升，复用率不变"],
          ["keepAliveDuration", "5 分钟", "空闲连接的最长保留时间", "过短导致频繁握手，过长留下死连接"],
          ["maxRequests", "64", "全局在途请求上限", "偏小导致排队，偏大掩盖下游瓶颈"],
          ["maxRequestsPerHost", "5", "单 host 在途请求或 h2 流上限", "慢接口占满配额，其他接口排队"],
          ["pingInterval", "0", "h2 与 WebSocket 的保活探测间隔", "过短耗电，过长发现不了静默断链"],
          ["retryOnConnectionFailure", "true", "连接失败时换连接重试", "关闭后首个请求更容易直接失败"],
        ],
      },
      {
        type: "h",
        text: "HTTP/2 让池变小，也让饥饿更隐蔽",
      },
      {
        type: "p",
        text: "HTTP/2 普及后，一个 host 通常只需要一条连接，池里的条目数下降，但单条连接承载的流变多，任何一条流阻塞读线程都会影响其他流。此时「池饥饿」的表现不再是连接数打满，而是 Dispatcher 的线程被占满或 maxRequestsPerHost 被慢请求占住。响应体没有关闭是最常见的泄漏：连接回不到池里，调用方却以为请求已经结束；拦截器里做同步磁盘写、等锁、发嵌套请求，则会让线程一直不释放。排查时先看 EventListener 的连接获取与释放是否配对，再看 Dispatcher 的排队长度，最后才怀疑池容量。把池调大只能推迟症状，泄漏仍在。若连接获取与释放长期不相等，说明某条分支没有关闭 body，应该去查代码而不是继续加容量。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "调大池不是 fd 泄漏的解药",
        text: "文件描述符耗尽的根因通常是 ResponseBody 没关、拦截器阻塞或嵌套请求占住线程；在这些问题修好之前调大 maxIdleConnections，只会让泄漏更快撞上系统上限。先让获取与释放成对，再谈容量。",
      },
    ],
    interview: [
      {
        q: "连接池按什么键复用连接？为什么同一个 URL 也可能无法复用？",
        a: "按 Address 复用，包含 scheme、host、port、代理与 TLS 配置。URL 只是请求地址，实际路由还取决于代理设置、DNS 结果、证书锁与 SSLSocketFactory；任一不同就是另一条路由。同一个 host 换一个 OkHttpClient 也会换一个池，两个客户端之间不共享连接。HTTP/2 合并还要求证书覆盖目标 host、IP 相同且服务端支持 h2。",
        level: "高频",
      },
      {
        q: "maxIdleConnections 与 maxRequestsPerHost 分别控制什么？调参时应看哪些指标？",
        a: "前者是池中空闲连接的数量上限，影响资源占用与复用机会；后者是同一 host 的在途请求上限，HTTP/1.1 下受连接数约束，HTTP/2 下是逻辑流上限。调参前应看复用率、新建连接数、Dispatcher 排队长度、连接获取与释放是否配对、以及 fd 数量。只增大空闲连接数而不看复用率，通常只是让空闲资源变多。",
        level: "高频",
      },
      {
        q: "熄屏后第一个请求偶发失败、重试即成功，原因是什么？如何降低影响？",
        a: "池里的连接已被 NAT 或服务端回收，客户端在写入或读取时才发现，属于半开连接。OkHttp 的 retryOnConnectionFailure 会换连接重试，但只对安全的请求可靠；写请求要靠幂等键保证。降低影响的办法包括：网络切换或熄屏恢复时主动清理空闲连接、对长连接使用 pingInterval、把首个请求放在可重试的幂等路径上，并监控「首次失败、第二次成功」的比例。",
        level: "进阶",
      },
      {
        q: "HTTP/2 下「池饥饿」为什么更难发现？",
        a: "因为连接数看起来很少、池也没满，饥饿发生在流或线程层面：一条连接上的慢流占住 maxRequestsPerHost 配额，或者拦截器阻塞占住 Dispatcher 线程，后续请求只能排队。传统看连接数与 fd 的监控发现不了。要补上看单 host 在途请求数、排队时长、连接获取到释放的持有时间，以及每条连接的流数量。",
        level: "进阶",
      },
      {
        q: "如何判断连接池配置是否合理？",
        a: "先定义目标：复用率、建连耗时占比、fd 上限、弱网首屏。再用 EventListener 采集新建与复用次数、连接持有时间、DNS 与 TLS 耗时，按网络类型分桶。若复用率低而连接数高，先查路由键与客户端实例是否过多；若复用率高但首屏慢，查 DNS、TLS 与队头阻塞；若 fd 逼近上限，查 body 是否关闭。配置只是最后一步，不是第一步。",
        level: "系统",
      },
      {
        q: "多进程或多 OkHttpClient 实例对连接池有什么影响？",
        a: "每个进程、每个 OkHttpClient 都有独立的池与线程池，连接无法跨实例共享。多实例会让握手次数、内存与 fd 成倍增加，还会让 maxRequests 的限制各自生效，整体并发不可控。常见错误是在每个 Repository 里 new 一个客户端。应把客户端收敛为单例，按传输需求（超时、证书锁、代理）分少数几个实例，并让它们共享 Dispatcher 与 ConnectionPool。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "两个 OkHttpClient 实例访问同一个 host，连接能否互相复用？",
        options: [
          "可以，连接池是进程级全局的",
          "可以，只要 TLS 配置相同",
          "不能，每个客户端持有独立的 ConnectionPool",
          "只有 HTTP/2 下可以",
        ],
        answer: 2,
        explanation:
          "连接池属于客户端实例，除非显式共享同一个 ConnectionPool 对象，否则两个客户端各自建池；这也是「每个 Repository 一个客户端」会导致握手与 fd 翻倍的原因。",
      },
      {
        q: "ConnectionPool 默认的空闲连接策略是？",
        options: [
          "最多 5 个空闲连接，空闲 5 分钟后回收",
          "最多 64 个空闲连接，空闲 1 分钟后回收",
          "不限制数量，直到进程退出",
          "每个 host 最多 5 条，永不过期",
        ],
        answer: 0,
        explanation:
          "默认是 5 个空闲连接、5 分钟空闲时间；64 是 Dispatcher 的 maxRequests 默认值，不要与池参数混淆。",
      },
      {
        q: "HTTP/2 连接上某个大响应的读取很慢，最可能影响什么？",
        options: [
          "只影响该请求，其他流不受影响",
          "会占用读线程与流控窗口，拖慢同连接上的其他流",
          "会自动新建一条连接分流",
          "只会增加 DNS 查询次数",
        ],
        answer: 1,
        explanation:
          "h2 的多路复用共享一条 TCP 连接与读线程，慢消费会占住流控窗口并阻塞读取，其他流只能等待；这也是「一条连接打天下」需要配合超时与并发上限的原因。",
      },
    ],
  },
  {
    id: "okhttp-interceptor",
    domainId: "network",
    module: "客户端网络工程",
    title: "拦截器进阶：取消、重入与责任边界",
    subtitle: "链上的每一行同步代码，都在占用一条真实连接。",
    minutes: 40,
    difficulty: 3,
    tags: ["OkHttp", "拦截器", "取消传播", "嵌套请求", "可观测性"],
    keyPoints: [
      "proceed 是一次性契约，同一个 Chain 重复调用会抛异常；重试只能新建 Call 或交给上层重新发起。",
      "短路响应必须自带 Content-Type 与长度并关闭原 body，否则下游解析失败或连接无法归还。",
      "拦截器里发嵌套同步请求会占住外层线程与连接，在并发闸门占满时形成自锁。",
      "cancel 以 IOException 穿透整条链，catch 之后必须先判断 isCanceled，不能把取消改写成可重试错误。",
      "职责要分层：应用层记业务、网络层记字节、EventListener 记时间分解，重复埋点只会让数据互相矛盾。",
    ],
    sections: [
      {
        type: "p",
        text: "拦截器的 API 只有一行 proceed，但它把整条请求生命周期暴露给了业务代码：连接、重试、缓存、压缩都在这条链上。位置放对只是入门，真正难的是并发与生命周期：谁在占线程、取消如何传播、嵌套调用会不会自锁、短路响应是否合法。线上与拦截器相关的事故，很少是「注解写错」，多是「在链上做了不该做的同步等待」。把拦截器当成一段运行在 OkHttp 线程上的中间件，而不是一个可以随便加逻辑的钩子，才能看清它的成本。它既不是「一定会执行一次」，也不是「失败后还能再来一次」的地方。把这段中间件想成一条有状态的流水线，每个决定都会影响后面的重试与缓存。这条规则没有例外，只有代价不同。这就是边界。",
      },
      {
        type: "h",
        text: "proceed 的一次性契约与重试的位置",
      },
      {
        type: "p",
        text: "每个 Chain 代表一次前进，proceed 只能调用一次：OkHttp 在链内部记录调用次数，重复调用会抛 IllegalStateException。这也是「在拦截器里 try 两次」行不通的原因。需要重试时，正确做法是新建 Request 并重新发起 Call，或者把重试交给应用层的仓库；网络拦截器更不能重试，因为 OkHttp 自身会因连接失败、401、重定向、REFUSED_STREAM 多次进入它，叠加后请求量会成倍放大。判断某段逻辑该不该放在链上，先问它是否幂等、是否需要看到中间响应、失败后是否允许再次发送。三个问题里有一个答不上来，就不该把它塞进拦截器。短路同样是一次性契约的一部分：不 proceed 就直接返回，后续拦截器不会执行，响应必须自带完整的头与 body，否则下游会拿到一个「成功但无法解析」的响应。短路与重试看似相反，其实都在问同一个问题：这一次调用是否还应该继续往前走。",
      },
      {
        type: "h",
        text: "取消如何穿透链，以及必须清理什么",
      },
      {
        type: "p",
        text: "Call.cancel 会关闭 socket，把正在阻塞的读写变成 IOException，异常沿责任链向上抛。很多代码在 catch IOException 后统一转成「网络异常」并重试，结果把用户已经取消的请求又发了一遍，页面退出后仍在耗流量。正确做法是先判断 call.isCanceled，是取消就原样抛出或直接返回，不做重试、不弹提示。取消还要求清理：finally 里释放自己创建的缓冲、临时文件、计时器与 tag，避免线程复用时把上一次调用的上下文带给下一次。协程取消与 Call 取消要打通：withContext 被取消时调用 call.cancel，否则协程已经结束、请求还在跑。取消不是失败，监控上应与网络错误分开统计，否则成功率会被退出页面的正常行为污染。取消的传播方向与异常一致，从最内层向外，任何一层都不该把它改写成别的类型。",
      },
      {
        type: "code",
        title: "在 finally 里收尾，并用独立客户端切断重入",
        code: 'class TimingInterceptor(\n    private val metrics: Metrics,\n) : Interceptor {\n    override fun intercept(chain: Interceptor.Chain): Response {\n        val call = chain.call()\n        val started = SystemClock.elapsedRealtime()\n        try {\n            return chain.proceed(chain.request())\n        } catch (e: IOException) {\n            // 取消也会以 IOException 出现，不要吞掉，也不要当成可重试错误\n            if (call.isCanceled()) metrics.canceled(chain.request())\n            throw e\n        } finally {\n            val cost = SystemClock.elapsedRealtime() - started\n            metrics.latency(chain.request(), cost)\n        }\n    }\n}\n\n// 令牌刷新走独立客户端，避免与外层请求争抢同一个连接池与并发闸门\nfun refreshClient(base: OkHttpClient): OkHttpClient =\n    base.newBuilder()\n        .connectionPool(ConnectionPool(2, 30, TimeUnit.SECONDS))\n        .build()',
        language: "kotlin",
      },
      {
        type: "h",
        text: "嵌套请求与死锁：谁在等谁",
      },
      {
        type: "p",
        text: "在拦截器里同步发起另一个请求是最危险的重入：外层请求占着一个 Dispatcher 线程与一条连接，内层请求又要向同一个客户端申请线程与连接；当 maxRequests 或 maxRequestsPerHost 已满时，内层排队等外层释放，外层等内层返回，形成自锁。刷新令牌是最常见的触发点，其次是统一签名、灰度配置拉取。解法不是把超时调短，而是让内层走独立客户端（独立池与线程池），或者改成异步并在外层挂起等待，绝不能在同一个客户端上同步嵌套。若必须共享，至少给内层设置更小的并发配额与明确的 deadline，并保证外层不会无限等待。自锁的现场通常是线程全部处于 WAITING，堆栈里能看到同一个 OkHttpClient 的 Dispatcher。死锁发生时 CPU 往往不高，监控上表现为「线程都在、请求不动」。",
      },
      {
        type: "table",
        headers: ["关注点", "建议位置", "原因", "失败症状"],
        rows: [
          ["业务结果与重试次数", "应用拦截器", "每个逻辑 Call 只执行一次", "与网络层计数对不上"],
          ["真实字节与协议版本", "网络拦截器", "每次真实往返都能看到", "缓存命中时没有数据"],
          ["DNS、连接、TLS、TTFB", "EventListener", "框架已给出时间分解", "手工计时出现负值"],
          ["请求与响应日志", "peekBody 限长", "不破坏原流、不撑爆内存", "大响应 OOM 或解析失败"],
          ["令牌刷新", "独立客户端或异步", "避免线程与连接重入", "高并发时线程全部 WAITING"],
          ["短路 mock", "应用拦截器", "不建立真实连接", "响应头缺失导致解析失败"],
        ],
      },
      {
        type: "h",
        text: "观测与资源：别在链上做重活",
      },
      {
        type: "p",
        text: "日志拦截器是最典型的「看似无害」：把整个响应读成字符串打 logcat，大 JSON 会直接 OOM，读流还会破坏后续解析；用 peekBody 只看前几 KB 才安全，且要限制字符集与长度。耗时统计要用单调时钟，System.currentTimeMillis 会被用户改时间与 NTP 校正影响，出现负值。埋点应分工：应用拦截器记业务结果与重试次数，网络拦截器记真实字节与协议版本，EventListener 记 DNS、连接、TLS、TTFB 的时间分解；三处都记一遍只会让数据互相矛盾。最后，任何磁盘写、锁等待、主线程同步都不该出现在拦截器里，它们占的是连接资源，不是「后台线程」。观测的价值在于能回答「慢在哪一段」，而不是堆更多数字。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "用同一个客户端在拦截器里刷新令牌",
        text: "外层请求已经占住一个 Dispatcher 名额，内层刷新又要同一个客户端的名额；并发一高，所有线程都在等对方释放，表现为整页请求同时卡死而不是单个失败。刷新必须走独立客户端或完全异步，并给刷新本身设 deadline 与单飞锁。",
      },
    ],
    interview: [
      {
        q: "为什么同一个 Chain 不能调用两次 proceed？需要重试时应该怎么做？",
        a: "Chain 内部记录前进次数，重复调用会抛 IllegalStateException，因为一次 Chain 对应一次确定的拦截器序列与连接上下文。重试应新建 Request 并重新发起 Call，让整条链重新走一遍；或者把重试收敛到应用层仓库，由它决定退避、幂等与次数上限。网络拦截器尤其不能重试，否则会与 OkHttp 内置的连接失败、401、重定向重试叠加。",
        level: "高频",
      },
      {
        q: "短路返回一个自己构造的 Response，需要注意哪些细节？",
        a: "必须补齐 Content-Type、Content-Length 与合理的状态码，body 要可重复读取；如果原本已经拿到真实响应，要先关闭它的 body 再替换，否则连接无法归还。短路后不会建立真实连接，所以不要把需要网络副作用的逻辑放在这里。mock 与离线缓存的响应最好与真实响应同构，避免下游解析分支走不到。",
        level: "高频",
      },
      {
        q: "拦截器里的嵌套请求为什么会死锁？如何避免？",
        a: "外层请求占住 Dispatcher 线程或连接配额，内层请求向同一个客户端申请同类资源；配额满时内层排队，外层等内层返回，双方互等。避免方式是让内层使用独立客户端（独立连接池与线程池），或改成异步并在外层挂起等待，同时给内层设置 deadline 与更小的并发上限。仅调大 maxRequests 只是把死锁推迟到更高并发。",
        level: "进阶",
      },
      {
        q: "Call.cancel 之后，拦截器里会发生什么？catch 到 IOException 时应该怎么处理？",
        a: "cancel 会关闭 socket，阻塞中的读写抛出 IOException，异常沿链向上传播，调用方看到的是取消而不是业务失败。catch 后应先判断 call.isCanceled：是取消就原样抛出或直接结束，不重试、不弹错误提示；不是取消才按网络错误处理。finally 里要清理本次调用创建的缓冲、文件、计时器与 tag，避免线程复用时上下文串味。",
        level: "进阶",
      },
      {
        q: "如何设计一套不互相打架的网络可观测性？",
        a: "按层分工：应用拦截器记录逻辑调用（接口、业务码、重试次数、最终结果），网络拦截器记录每次真实往返（协议、字节、状态码），EventListener 记录时间分解（DNS、连接、TLS、TTFB、body）。三者用同一个 call 标识关联，异步上报并采样，敏感字段脱敏。不要在三处重复计算同一个指标，也不要用墙上时钟做耗时，否则会出现负值与无法对齐的时间线。",
        level: "系统",
      },
      {
        q: "拦截器里做同步磁盘写或等锁，会带来什么系统性影响？",
        a: "拦截器运行在调用线程或 Dispatcher 线程上，阻塞会直接减少可用并发，让其他请求排队；在连接已建立时还会占住连接，降低复用率。高并发下表现为吞吐下降、超时增多，但 CPU 与网络都不一定高，很难从常规监控看出。应当把重活移到专用线程池并异步化，拦截器只做轻量的上下文传递与统计。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "在应用拦截器里对同一个 Chain 连续调用两次 proceed，会怎样？",
        options: [
          "第二次请求会复用第一次的连接",
          "抛 IllegalStateException，因为 Chain 只能前进一次",
          "第二次调用被静默忽略",
          "自动切换到网络拦截器",
        ],
        answer: 1,
        explanation:
          "Chain 内部记录调用次数，重复 proceed 会抛异常；重试必须新建 Call，让整条链重新开始，而不是在原 Chain 上再走一次。",
      },
      {
        q: "应用拦截器短路返回 200，但没设置 Content-Type 与长度，最可能的后果是？",
        options: [
          "OkHttp 自动补齐头部",
          "下游按 JSON 解析时失败，或读到空 body",
          "请求被自动重发",
          "连接池被清空",
        ],
        answer: 1,
        explanation:
          "短路响应完全由调用方构造，框架不会补头；缺少 Content-Type 会让转换器选错分支，缺少长度或 body 为空会让解析失败。mock 响应要与真实响应同构。",
      },
      {
        q: "用户离开页面触发 cancel，拦截器 catch 到 IOException 后重试一次，会发生什么？",
        options: [
          "请求被正确取消，不会发出",
          "已取消的请求被重新发出，页面退出后仍耗流量",
          "重试会被 OkHttp 自动阻止",
          "只会影响缓存命中率",
        ],
        answer: 1,
        explanation:
          "取消以 IOException 表现，若不判断 isCanceled 就重试，等于把用户取消的操作重新执行；应先判断取消状态并原样抛出，取消也不该计入失败率。",
      },
    ],
  },
  {
    id: "retrofit-converter",
    domainId: "network",
    module: "客户端网络工程",
    title: "Retrofit Converter：类型、顺序与流式边界",
    subtitle: "Converter 决定字节如何变成对象，也决定错误如何被看见。",
    minutes: 42,
    difficulty: 3,
    tags: ["Retrofit", "Converter", "CallAdapter", "ResponseBody", "MockWebServer"],
    keyPoints: [
      "Converter.Factory 按注册顺序与「目标类型 + 媒体类型」匹配，先返回非 null 者胜出，顺序就是行为。",
      "请求体为 null 时 Retrofit 跳过转换；@Body、@Part、@Field 走不同路径，multipart 需要 RequestBody 与正确的 Content-Type。",
      "suspend 由 CallAdapter 转成 Continuation，协程取消会 cancel Call；返回 ResponseBody 时 Retrofit 不解析，所有权归调用方。",
      "直接返回实体时非 2xx 抛 HttpException，errorBody 只能读一次且可能不是 JSON，必须先限长再尝试解析。",
      "宽松解析会把契约破坏变成静默错误；契约测试要覆盖缺字段、未知字段、204 与错误 Content-Type。",
    ],
    sections: [
      {
        type: "p",
        text: "Retrofit 只做两件事：把接口方法解析成请求模板，把响应交给 Converter。真正决定字段能否对上、错误能否被看见的，是 Converter 与 CallAdapter。多数人把它当配置项，直到线上出现「服务端返回 200 但页面空数据」「错误提示变成解析异常」才发现它是契约层。Converter 的匹配规则、null 的跳过、流式 body 的所有权，都会改变调用方看到的东西。它不负责重试、缓存与连接，只负责字节与对象之间的那一跳；但这一跳错了，上层所有逻辑都建立在错的数据上。返回类型不是装饰，它决定了错误在哪个阶段以什么形式出现。这一层没有小事，只有早晚。把这一层当成 API 契约的一部分来设计，而不是构建脚本里的一行 addConverterFactory。一个接口的返回类型、媒体类型与错误体处理方式，实际上共同定义了客户端能看见的世界；这些选择在联调期最容易被忽略，却会在服务端改版时集中爆发。",
      },
      {
        type: "h",
        text: "匹配规则：类型、媒体类型与注册顺序",
      },
      {
        type: "p",
        text: "Converter.Factory 按注册顺序遍历，先问类型能否处理，再看 Content-Type 或媒体类型。第一个返回非 null 的工厂胜出，所以顺序就是行为：同时注册两个 JSON 工厂时，先注册的接管所有 JSON，后注册的永远不生效。内置工厂在列表末尾兜底，ResponseBody 直接透传，String 按字符集解码，Scalar 处理基本类型。匹配发生在调用时而不是构建时，ServiceMethod 缓存之后会复用同一个转换器，因此 Content-Type 不对只会在运行时炸。泛型也参与匹配：List<Feed> 与 Feed 是不同类型，工厂必须正确读取参数化类型，否则会退化成 Map 或原始类型。判断顺序是否生效，最直接的办法是打日志看哪个工厂返回了转换器，而不是猜。媒体类型不是字符串相等这么简单，带 charset 或 vendor 前缀的 application/vnd.api+json 可能落到兜底工厂；必要时在工厂里自己做前缀匹配。顺序即契约。",
      },
      {
        type: "h",
        text: "请求方向：null、Part 与自定义工厂",
      },
      {
        type: "p",
        text: "@Body 为 null 时 Retrofit 直接跳过转换，发出一个没有 body 的请求，服务端可能报 400；需要「显式空对象」时要包一层。@FormUrlEncoded 与 @Multipart 走不同路径，@Part 需要 RequestBody，不能直接传数据类；multipart 的 boundary、Content-Length 与流式上传要由 RequestBody 负责。自定义工厂适合统一包一层信封、加密或压缩，但要注意请求体可能被写多次，重试与重定向时并不罕见，工厂必须保证可重复读。写请求的 Content-Type 要显式设置，否则服务端按默认类型解析会失败。表单字段与 JSON body 不能混用；@Field 只适用于 x-www-form-urlencoded，传复杂对象会被 toString。上传大文件时不要先读进 ByteArray，用自定义 RequestBody 边读边写，并实现 contentLength 以便服务端与 OkHttp 预估进度。multipart 的每个 part 也要带自己的类型，否则服务端拿到的是一段无类型字节。",
      },
      {
        type: "code",
        title: "注册顺序与三种返回声明",
        code: 'val json = Json { ignoreUnknownKeys = false }\n\nval retrofit = Retrofit.Builder()\n    .baseUrl("https://api.example.com/")\n    .client(client)\n    // 先注册的工厂先匹配；信封工厂只处理 Envelope，其余交给 JSON 工厂\n    .addConverterFactory(EnvelopeConverterFactory())\n    .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))\n    .build()\n\ninterface FeedApi {\n    @GET("feed")\n    suspend fun feed(): Feed\n\n    @GET("feed")\n    suspend fun raw(): ResponseBody\n\n    @POST("events")\n    suspend fun send(@Body body: EventBody?): Response<Unit>\n}\n\n// 返回 ResponseBody 时不解析，调用方必须在 use 块里读完并关闭',
        language: "kotlin",
      },
      {
        type: "h",
        text: "响应方向：suspend、CallAdapter 与流式读取",
      },
      {
        type: "p",
        text: "suspend 支持由内置 CallAdapter 实现，它把回调桥接成 Continuation；协程取消时会 cancel 对应的 Call，因此不需要额外保存引用。返回 Response<T> 不会因非 2xx 抛异常，调用方要自己判断状态码；返回实体时非 2xx 抛 HttpException，错误内容在 response.errorBody 里。返回 ResponseBody 时 Retrofit 完全不做解析，body 的所有权归调用方，必须关闭并限制读取长度，否则连接无法归还。流式下载应直接读 source，避免一次性读进内存；错误体解析失败时，至少保留状态码与前若干字节，否则排查只能看到解析异常。204 与 205 没有 body，声明成非空实体会在解析阶段失败。解析线程通常是 OkHttp 的读线程，大响应会占住 Dispatcher；如果接口返回分页数据，优先让服务端分页而不是在客户端切分。响应体的字符集也不要假设 UTF-8，Content-Type 里没有 charset 时才使用默认值。",
      },
      {
        type: "table",
        headers: ["方法声明", "转换行为", "谁负责关闭", "常见坑"],
        rows: [
          ["suspend fun(): Feed", "按 200 解析实体", "框架", "非 2xx 抛 HttpException，拿不到错误体"],
          ["suspend fun(): Response<Feed>", "总是返回包装对象", "框架", "忘记判断 isSuccessful"],
          ["suspend fun(): ResponseBody", "不解析，直接透传", "调用方", "不关闭导致连接泄漏，大文件 OOM"],
          ["suspend fun(): Unit", "丢弃响应体", "框架", "服务端返回错误结构时看不到原因"],
          ["@Body body: EventBody?", "null 时跳过转换", "框架", "发出无 body 请求，服务端报 400"],
          ["@Part part: RequestBody", "按 multipart 编码", "调用方构造", "Content-Type 或 boundary 不对"],
        ],
      },
      {
        type: "h",
        text: "演进与测试：把契约变成用例",
      },
      {
        type: "p",
        text: "宽松解析能让服务端改字段时客户端不崩，但会把契约破坏变成静默错误：字段缺失落到默认值、枚举落到未知分支、金额精度丢失，用户看到的是空列表或零价格，而不是异常。合理的做法是 debug 严格、线上容忍但记录未知字段与默认值比例，超过阈值就当成契约变更处理。契约测试用 MockWebServer 覆盖真实踩过的响应：缺字段、未知字段、204、HTML 错误页、截断的 JSON、超长错误体、gzip 与错误字符集。测试不必追求覆盖率，先把线上样本固化成用例。改 Converter 顺序或升级序列化库等于改契约，要像接口变更一样评审与回归。线上还应记录「解析耗时」与「响应体大小」的分布，异常大的 body 往往意味着接口用错了环境或返回了错误页。这些指标最好按接口维度拆分，否则总量会掩盖单接口的退化。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "两个 JSON 工厂同时注册",
        text: "先注册的工厂会静默接管所有 JSON，后注册的配置（例如严格模式、命名策略）完全不生效。表现是「明明改了序列化配置却没变化」。注册顺序要写进注释与测试，升级库时先确认工厂列表没有重复。测试里可以断言工厂列表的长度与顺序，避免后续迭代无意中插队。",
      },
    ],
    interview: [
      {
        q: "Retrofit 如何选择 Converter？为什么注册顺序会影响行为？",
        a: "Retrofit 持有工厂列表，按顺序调用 requestBodyConverter 或 responseBodyConverter，第一个返回非 null 的工厂胜出。因此顺序决定谁先匹配：两个 JSON 工厂并存时，先注册者接管所有 JSON，后者的配置不生效。类型与媒体类型都参与匹配，内置工厂在末尾兜底。升级或新增工厂时要检查列表，避免重复接管。",
        level: "高频",
      },
      {
        q: "@Body 为 null 时会发生什么？为什么这是个隐蔽的坑？",
        a: "Retrofit 会跳过转换，请求没有 body，但仍按原方法发出；服务端可能返回 400，也可能把空 body 当成空对象处理，行为取决于服务端。隐蔽之处在于客户端不报错，日志里只看到一次「成功发出」的请求。需要表达空对象时应显式包一层或传空 JSON，而不是依赖 null。",
        level: "高频",
      },
      {
        q: "返回实体、Response<T> 与 ResponseBody 三种声明，错误处理有什么不同？",
        a: "返回实体时非 2xx 抛 HttpException，错误体在异常里，但原始错误内容需要额外读取；返回 Response<T> 不抛异常，调用方判断 isSuccessful 并自行读 errorBody；返回 ResponseBody 完全不做解析，状态码、关闭与限长都由调用方负责。选择取决于是否需要读错误体、是否需要流式处理，以及是否希望异常统一向上抛。",
        level: "进阶",
      },
      {
        q: "errorBody 为什么不能直接反复读取？应该怎么处理？",
        a: "errorBody 是一次性的流，读一次就耗尽，且不关闭会让连接无法归还。应先把内容读成有限长度的字符串，再尝试按 JSON 解析；解析失败就降级成带状态码与前若干字节的通用错误。还要考虑错误体可能是 HTML、纯文本或空，不能假设一定是业务错误结构。",
        level: "进阶",
      },
      {
        q: "如何设计一套既能容忍服务端演进、又不会掩盖契约破坏的解析策略？",
        a: "分环境与分指标：debug 严格，未知字段与缺字段直接失败；线上允许未知字段，但对落到默认值的字段、未知枚举、解析失败分别打点，超过阈值告警。关键字段（金额、状态、ID）不允许默认值兜底。灰度期对比新旧版本的字段分布，契约测试固化真实响应样本。容忍是为了可用性，不是为了静默。",
        level: "系统",
      },
      {
        q: "自定义 Converter 工厂时，最容易忽略的线程与资源问题是什么？",
        a: "转换发生在 OkHttp 的读线程或调用线程上，重解析、解密大 body 会占住 Dispatcher，拖慢其他请求；请求体若不可重复读，重试与重定向会失败；响应体若不关闭，连接无法归还。工厂还应避免持有可变全局状态，保证同一个转换器可被并发复用。耗时操作要评估是否值得放在这一层。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "同时注册 GsonConverterFactory 与 kotlinx 的 JSON 工厂，且 Gson 在前，结果是什么？",
        options: [
          "两者按字段类型分工",
          "Gson 接管所有 JSON，后注册的配置不生效",
          "后注册的覆盖先注册的",
          "构建时直接抛异常",
        ],
        answer: 1,
        explanation:
          "工厂按注册顺序匹配，第一个能处理的胜出；Gson 在前就会接管全部 JSON，后面的工厂没有机会。顺序是行为的一部分。",
      },
      {
        q: "接口声明 suspend fun send(@Body body: EventBody?)，调用时传 null，会发生什么？",
        options: [
          "抛 NullPointerException",
          "跳过转换，发出没有 body 的请求",
          "自动序列化成空对象",
          "请求被取消",
        ],
        answer: 1,
        explanation:
          "Retrofit 对 null body 直接跳过转换，请求仍然发出但没有内容；服务端行为不确定，因此需要显式空对象时要包一层。",
      },
      {
        q: "返回 ResponseBody 的接口，最大的资源风险是什么？",
        options: [
          "框架会自动解析导致 OOM",
          "调用方忘记关闭流，连接无法归还并可能泄漏 fd",
          "无法获取状态码",
          "不能与 suspend 一起使用",
        ],
        answer: 1,
        explanation:
          "ResponseBody 的所有权归调用方，Retrofit 不解析也不关闭；不关闭会让连接回不到池里，长期表现为 fd 上涨。大文件还应流式读取。",
      },
    ],
  },
  {
    id: "grpc",
    domainId: "network",
    module: "客户端网络工程",
    title: "gRPC：把方法调用压进 HTTP/2 帧",
    subtitle: "状态在 trailer 里，超时在 deadline 里，背压在流控里。",
    minutes: 45,
    difficulty: 3,
    tags: ["gRPC", "HTTP/2", "protobuf", "Deadline", "流式"],
    keyPoints: [
      "gRPC 把方法路径、消息帧与状态都放在 HTTP/2 上，业务状态在 trailer 的 grpc-status，非 0 即失败。",
      "deadline 会随调用传播并在到期时 cancel 流；没有 deadline 的调用在弱网下会长期占住连接与线程。",
      "channel 承载连接、名称解析与流控，应该复用；stub 很轻可以重建，Metadata 要按调用附加而不是改全局。",
      "流式调用受 HTTP/2 流控与应用消费速度双重背压，消费过慢会阻塞同一条连接上的其他流。",
      "Android 上要选对 transport、控制消息大小与 keepalive，并避开主线程阻塞与无界的消息缓存。",
    ],
    sections: [
      {
        type: "p",
        text: "移动端选 gRPC 通常不是为了「更先进」，而是为了三件事：接口由 schema 生成、消息更小、原生支持流式。代价同样明确：抓包与调试更麻烦，中间代理必须支持端到端 HTTP/2，代码生成与包体也会增加。gRPC 不是独立协议，它把方法路径、消息帧与状态都放在 HTTP/2 上；理解这一点，才能解释为什么 h2 不可用时它要降级、为什么业务失败时 HTTP 状态码仍是 200、为什么一条 channel 上的慢流会影响其他调用。把这些机制想清楚，再谈「要不要上 gRPC」，比对比基准数字更有意义。协议本身只规定语义与帧格式，具体实现由库决定，因此不同 transport 的行为差异也要纳入设计。schema 的兼容规则也要提前约定：字段号一旦发布就不能复用，删除字段要保留编号。",
      },
      {
        type: "h",
        text: "一帧消息：长度前缀、protobuf 与 trailer",
      },
      {
        type: "p",
        text: "每个 gRPC 消息前有 5 个字节：1 字节压缩标志加 4 字节大端长度，接收方按长度切帧，再交给 protobuf 解码。请求走 HTTP/2 的 HEADERS 与 DATA，方法路径形如 /package.Service/Method，超时放在 grpc-timeout 头里。响应的业务状态不在 HTTP 状态码上，而在 trailer 的 grpc-status 与 grpc-message 里：HTTP 200 只说明传输成功，grpc-status 非 0 仍然是失败。常见状态码包括 3 参数错误、4 超时、8 资源耗尽、13 内部错误、14 不可用，客户端应按码决定重试、提示还是上报，而不是统一当成网络异常。默认单条消息上限是 4MiB，超过会以 RESOURCE_EXHAUSTED 失败，这个限制同时存在于客户端与服务端。压缩标志通常为 0 或 1，压缩算法由 grpc-encoding 头声明；metadata 是键值对，二进制值用 -bin 后缀。收到未知压缩算法时应以 UNIMPLEMENTED 失败，而不是猜一个算法继续解。gRPC 的 HEADERS 帧同时承载方法、超时与自定义 metadata，帧过大一样会触发对端拒绝。",
      },
      {
        type: "h",
        text: "deadline、取消与重试",
      },
      {
        type: "p",
        text: "deadline 是一个绝对时间点，随请求通过 grpc-timeout 传播到服务端；到期后客户端会 cancel 这条流，调用以 DEADLINE_EXCEEDED 结束，服务端也应停止计算。没有 deadline 的调用在弱网或服务端卡住时会一直占着流与线程，重连后旧流还可能悬挂，最终表现为 channel 可用但请求不断堆积。每次调用都应设置 deadline，长流则用「空闲超时」而不是总时长。取消通过 Context 传播，协程取消时要 cancel 对应的 ClientCall，否则后台仍在收消息。重试要区分状态码：只有 UNAVAILABLE、RESOURCE_EXHAUSTED 等可重试码才退避重试，且必须配合幂等键与重试预算；对冲请求只适用于幂等读，写请求会造成重复副作用。deadline 的余量要按接口分级：读接口可以短，上传接口要给足；同一页面里的多个调用可以共享一个总预算，避免串行等待把总时长翻倍。重试预算与超时预算要一起算，否则一次页面加载可能因为多层重试变成十几秒。",
      },
      {
        type: "code",
        title: "复用 channel，按调用设置 deadline 与 Metadata",
        code: 'private val channel: ManagedChannel = ManagedChannelBuilder\n    .forAddress("api.example.com", 443)\n    .useTransportSecurity()\n    .keepAliveTime(30, TimeUnit.SECONDS)\n    .build()\n\nsuspend fun loadFeed(token: String): Feed = withContext(Dispatchers.IO) {\n    val headers = Metadata().apply { put(AuthKeys.TOKEN, token) }\n    val stub = FeedServiceGrpc.newBlockingStub(channel)\n        .withDeadlineAfter(3, TimeUnit.SECONDS)\n        .withInterceptors(MetadataUtils.newAttachHeadersInterceptor(headers))\n    try {\n        stub.loadFeed(FeedRequest.newBuilder().setPage(0).build())\n    } catch (e: StatusRuntimeException) {\n        when (e.status.code) {\n            Status.Code.DEADLINE_EXCEEDED -> throw RpcTimeout(e)\n            Status.Code.UNAVAILABLE -> throw RpcOffline(e)\n            else -> throw RpcFailed(e.status.code, e.trailers)\n        }\n    }\n}',
        language: "kotlin",
      },
      {
        type: "h",
        text: "流式：四种模式与背压",
      },
      {
        type: "p",
        text: "gRPC 有四种模式：一元、服务端流、客户端流与双向流。流式并不等于「无限推送」，它仍受 HTTP/2 的流控窗口约束：接收方不读，窗口不释放，发送方最终会停住；如果应用在 onNext 里做重活，读线程被占住，同一条连接上的其他流也会被拖慢。因此消费要快、要能丢弃或合并，缓存要有上限，取消要能传导到生产端。服务端流适合订阅与增量同步，客户端流适合上传，双向流适合聊天与协作，但双向流的状态机最复杂，断线恢复要自己做序号与续传。流式调用的超时、重试与幂等语义也与一元调用不同，不能直接套用同一套策略。流中途失败时已消费的数据不会回滚，客户端要能标记未完成区间；onCompleted 只表示服务端正常结束，不代表业务成功，仍要检查 trailer。窗口大小可以在 channel 上调整，但调大只是把内存压力从流控转移到应用缓冲区。",
      },
      {
        type: "table",
        headers: ["模式", "请求", "响应", "典型场景", "主要风险"],
        rows: [
          ["一元", "一条消息", "一条消息", "查询、下单", "deadline 缺失导致悬挂"],
          ["服务端流", "一条消息", "多条消息", "订阅、增量同步", "消费慢拖住连接"],
          ["客户端流", "多条消息", "一条消息", "大文件、批量上报", "半途失败难回滚"],
          ["双向流", "多条消息", "多条消息", "聊天、协同编辑", "状态机与续传复杂"],
        ],
      },
      {
        type: "h",
        text: "Android 工程化：通道、TLS 与包体",
      },
      {
        type: "p",
        text: "channel 应该按服务复用，它持有连接、名称解析器与流控状态；每次调用新建 channel 等于每次重新握手，还会让连接数与内存翻倍。stub 只是 channel 的轻量包装，可以按调用重建，但不要把它缓存成带用户凭证的全局单例。传输层可选 grpc-okhttp 或 cronet，前者兼容性好，后者在弱网与 h3 上有优势；TLS 要校验证书与主机名，需要 pinning 时在 channel 的 SSLSocketFactory 上做，而不是在应用层另写一套。包体方面，protobuf lite 能显著减小方法数与体积，R8 要保留生成类；消息大小、重试预算、keepalive 与后台限制都要显式配置，避免 Doze 期间被系统切断后无限重连。多进程或插件场景下，channel 不能跨进程共享；每个进程要独立初始化，并限制总连接数。错误码映射要统一到业务异常体系，页面才能区分「稍后重试」与「不可恢复」。这一步不能省。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "没有 deadline 的流式调用",
        text: "切网或服务端重启后，旧流既没有数据也没有错误，客户端以为还在连接，实际早已悬挂；新调用又不断建立，channel 上的流越积越多。流式调用必须有空闲超时与取消路径，并在 onError 后显式重建流，而不是等 GC 或下次启动。",
      },
    ],
    interview: [
      {
        q: "gRPC 的业务状态放在哪里？HTTP 200 为什么可能仍然是失败？",
        a: "业务状态在响应 trailer 的 grpc-status 与 grpc-message 里；HTTP 状态码只表示传输层是否完成。服务端可以返回 HTTP 200 但 grpc-status 为 13 或 4，客户端必须解析 trailer 才能知道调用失败。这也是抓包时不能只看 HTTP 状态的原因。",
        level: "高频",
      },
      {
        q: "deadline 与超时有什么区别？为什么流式调用要用空闲超时？",
        a: "deadline 是绝对时间点，随调用传播，到期会 cancel 整条流；普通超时往往只约束单次读写。流式调用可能持续很久，设置总时长会在正常长连接上误杀，因此应约束「多久没有收到消息」而不是总时长。无论哪种，都必须有取消路径，否则弱网下会悬挂。",
        level: "高频",
      },
      {
        q: "channel 与 stub 的生命周期应该如何管理？",
        a: "channel 持有连接、名称解析与流控状态，应按服务复用并在进程内共享；stub 是轻量包装，可以按调用创建，但不该把带用户凭证的 stub 缓存成全局单例。每次调用新建 channel 会导致重复握手、连接数上涨与流控失效。Metadata 应按调用附加，避免修改全局拦截器。",
        level: "进阶",
      },
      {
        q: "流式调用中的背压来自哪里？消费过慢会发生什么？",
        a: "背压来自 HTTP/2 的流控窗口与应用消费速度：接收方不读，窗口不释放，发送方最终停住；如果在 onNext 里阻塞，读线程被占住，同一条连接上的其他流也会受影响。应快速消费、限制缓存、必要时丢弃或合并，并让取消能传导到生产端。",
        level: "进阶",
      },
      {
        q: "Android 上使用 gRPC 需要重点评估哪些工程问题？",
        a: "传输层选择（okhttp 或 cronet）、TLS 与 pinning、channel 复用、keepalive 与 Doze、protobuf lite 与 R8 保留规则、消息大小上限、重试预算与错误码映射。还要考虑包体增量、冷启动时的 channel 初始化，以及后台被切断后的重连策略。每一项都会影响耗电、成功率与包体。",
        level: "系统",
      },
      {
        q: "如何为 gRPC 设计可观测性？",
        a: "按调用记录方法名、grpc-status、耗时、请求与响应字节数、重试次数与 deadline 余量；按 channel 记录连接状态、活跃流数与流控阻塞时间。状态码要按业务维度拆分，不能只看 HTTP 成功率。日志里保留 trace id 与关键 Metadata（脱敏），并区分客户端取消与服务端失败。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "抓包看到 HTTP 200，但客户端抛了 gRPC 异常。最可能的原因是什么？",
        options: [
          "HTTP 头解析失败",
          "响应 trailer 里的 grpc-status 非 0，业务层失败",
          "TLS 握手失败",
          "连接被重定向",
        ],
        answer: 1,
        explanation:
          "gRPC 的业务状态在 trailer 的 grpc-status，HTTP 200 只表示传输完成；服务端返回参数错误或内部错误时，HTTP 仍是 200。",
      },
      {
        q: "一次服务端流调用没有设置 deadline，切网后最可能发生什么？",
        options: [
          "自动以 UNAVAILABLE 失败并重建",
          "流悬挂，既不收数据也不报错，占用连接与资源",
          "channel 自动切换传输层",
          "protobuf 解码失败",
        ],
        answer: 1,
        explanation:
          "没有 deadline 就没有到期取消，切网后旧流可能长期悬挂；需要空闲超时与显式取消，并在 onError 后重建流。",
      },
      {
        q: "服务端返回一条 6MiB 的消息，客户端默认配置下会怎样？",
        options: [
          "正常接收，没有上限",
          "以 RESOURCE_EXHAUSTED 失败，因为默认单条消息上限是 4MiB",
          "自动分片成两条消息",
          "降级为 HTTP/1.1 重试",
        ],
        answer: 1,
        explanation:
          "gRPC 默认单条消息上限为 4MiB，超出会以资源耗尽失败；可以调大上限，但更合理的是分页或分片，避免内存与流控问题。",
      },
    ],
  },
  {
    id: "websocket",
    domainId: "network",
    module: "客户端网络工程",
    title: "WebSocket：帧、背压与重连语义",
    subtitle: "连接断了不是异常，是协议里必须设计的一种状态。",
    minutes: 41,
    difficulty: 3,
    tags: ["WebSocket", "OkHttp", "背压", "重连", "心跳"],
    keyPoints: [
      "握手是 HTTP Upgrade，之后按帧传输；客户端帧必须 mask，控制帧不可分片且载荷不超过 125 字节。",
      "OkHttp 的 send 只是入队，队列满会返回 false；忽略返回值等于静默丢消息。",
      "onFailure 之后连接不可复用，重连要用指数退避加抖动，并用序号或消息 ID 处理窗口内重复与丢失。",
      "ping/pong 只能证明链路可写，NAT 超时与 Doze 造成的静默断链要靠应用层心跳与超时发现。",
      "一条连接承载多业务时要自建多路复用与订阅管理，慢消费者会拖垮整条连接。",
    ],
    sections: [
      {
        type: "p",
        text: "WebSocket 解决的是一条连接上的双向、低延迟消息，而不是「可靠的消息投递」。握手之后，它只保证帧按序到达，不保证消息不丢、不重、不因断线而中断；鉴权、订阅、心跳、重连、去重都要应用层自己设计。很多团队把它当成「长连接版 HTTP」，上线后才发现切后台、切网络、服务端重启都会让连接静默失效，而客户端既没有重连也没有补消息。把 WebSocket 看成一条有状态的会话，而不是一次请求，才能把生命周期与可靠性补全。它的优势也在这里：一旦连接建立，双向发送的额外开销只有一个很小的帧头。它适合聊天、行情、协作光标这类高频小消息，不适合大文件与需要缓存语义的请求。消息的「已送达」与「已读」是两个状态，协议都不提供，必须由业务确认。协议也不为业务错误码负责，关闭码与业务码要分开。",
      },
      {
        type: "h",
        text: "握手与帧：协议保证的与不保证的",
      },
      {
        type: "p",
        text: "握手是一个 HTTP 请求：客户端带 Upgrade: websocket、Sec-WebSocket-Key 与版本号，服务端返回 101 后连接切换为帧协议。客户端发出的每一帧都必须 mask，服务端不得 mask；控制帧只有 close、ping、pong 三种，载荷不超过 125 字节且不能分片，数据帧可以分片但重组由实现负责。文本帧要求合法 UTF-8，二进制帧没有编码约束。close 帧带关闭码，1000 表示正常、1001 表示离开、1006 表示没有收到关闭帧的异常断开；收到 close 后仍要回一个 close，再关闭 TCP。permessage-deflate 能省流量，但会增加 CPU 与内存，低端机要评估；代理与网关对 Upgrade 的支持也要提前验证。握手请求也可以带 Cookie 与自定义头，但浏览器环境的 WebSocket API 不允许自定义头，这是移动端与服务端鉴权方案要分开考虑的原因。扩展协商在握手头里完成，服务端不接受就退回无压缩。握手阶段就要校验 Origin 与鉴权，否则连接建立后再拒绝会浪费一次往返。",
      },
      {
        type: "h",
        text: "生命周期：四个回调与关闭码",
      },
      {
        type: "p",
        text: "OkHttp 的 WebSocketListener 有 onOpen、onMessage、onClosing、onClosed 与 onFailure。onClosing 表示收到对端 close，仍可发送剩余消息；onClosed 表示双方关闭完成；onFailure 表示没有完成关闭握手，连接已经不可用，之后的 send 会返回 false。很多代码只在 onFailure 里打日志，不重建连接，用户看到的是「消息发不出去但界面正常」。关闭码要记录：1000 与 1001 属于正常退出，1006 多为网络或服务端异常，1011 表示服务端内部错误。重连前要判断是否应该重连（例如鉴权失败 4001 就不该无限重试），并把重连状态暴露给 UI。关闭码 1002 表示协议错误，1009 表示消息过大，1012 表示服务重启；这些码比异常字符串更适合做告警维度。重连成功后不要立刻重放全部本地队列，先对齐服务端游标再补。关闭握手完成前不要释放本地会话状态。记住这一点。",
      },
      {
        type: "code",
        title: "监听生命周期，检查 send 返回值，退避重连",
        code: 'class FeedSocket(\n    private val client: OkHttpClient,\n    private val url: String,\n    private val onText: (String) -> Unit,\n) : WebSocketListener() {\n    private var socket: WebSocket? = null\n    private var attempt = 0\n\n    fun connect() {\n        val request = Request.Builder().url(url).build()\n        socket = client.newWebSocket(request, this)\n    }\n\n    override fun onOpen(webSocket: WebSocket, response: Response) {\n        attempt = 0\n    }\n\n    override fun onMessage(webSocket: WebSocket, text: String) {\n        onText(text)\n    }\n\n    override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {\n        socket = null\n        // 失败后连接不可复用；交给调度器按退避重连，不能阻塞读线程\n        val delay = nextDelay(attempt++)\n        scheduleReconnect(delay)\n    }\n\n    fun send(text: String): Boolean = socket?.send(text) == true\n\n    private fun nextDelay(n: Int): Long {\n        val base = minOf(30_000L, 500L shl n)\n        return base / 2 + Random.nextLong(base / 2 + 1)\n    }\n}',
        language: "kotlin",
      },
      {
        type: "h",
        text: "背压与可靠性：消息去哪了",
      },
      {
        type: "p",
        text: "OkHttp 的 send 把消息放进一个有界队列后立即返回，队列满时返回 false；它不会阻塞，也不会替你重试。忽略返回值，消息就在内存里被丢掉，日志里什么也看不到。队列本身也有内存上限，发送速度长期高于网络吞吐时，占用会持续上涨。onMessage 运行在读取线程上，在里面写数据库、等主线程、做复杂解析，会推迟 ping/pong 的响应，服务端可能因此判定超时并断开。可靠性要自己补：每条消息带序号或 ID，客户端确认收到并去重，断线后用最后序号或 resume token 续传；服务端保留窗口，超出窗口就要求全量同步。这样得到的是至少一次语义，重复由业务幂等消化。文本与二进制不要混用同一套解析；二进制要约定字节序与版本号，否则升级时会读到错误的长度。",
      },
      {
        type: "table",
        headers: ["事件", "连接是否可用", "还能 send 吗", "正确处理"],
        rows: [
          ["onOpen", "可用", "可以", "重置退避计数，发送订阅"],
          ["onMessage", "可用", "可以", "快速入队，重活转交线程池"],
          ["onClosing", "即将关闭", "可以发剩余消息", "回 close，准备重连"],
          ["onClosed", "已关闭", "不可以", "按关闭码决定是否重连"],
          ["onFailure", "不可用", "不可以", "退避重连，上报原因"],
        ],
      },
      {
        type: "h",
        text: "工程化：多路复用、鉴权与后台",
      },
      {
        type: "p",
        text: "一个功能一条连接最省事，但连接数、心跳与重连成本会随功能线性增长，服务端也会先撞上连接上限。更常见的做法是一条连接承载多业务，用订阅 ID 与消息类型路由，并在应用层做每类消息的流控；慢消费者只影响自己的订阅，而不是整条连接。鉴权可以在握手时用 Header 带令牌，也可以在首帧发送；令牌过期后需要重新握手，不能只换内存里的字符串。Android 后台会限制网络与定时器，Doze 下心跳可能被推迟，因此要接受「后台可能断」并在回前台时主动重连与补消息。重连要有上限与抖动，避免服务端重启时所有客户端在同一秒回来。连接数、重连次数、消息延迟与队列深度是最少的一组指标，缺一个都很难判断问题出在客户端还是服务端。前台恢复时先探测再订阅，避免在弱网下同时发起握手与补拉。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "在 onMessage 里同步写数据库",
        text: "读取线程被数据库写入占住，ping/pong 无法及时回应，服务端会按超时断开；断开后客户端重连，又把积压消息重放一遍，形成「越忙越断」的循环。onMessage 只做解析与入队，持久化交给有界队列与独立线程。",
      },
    ],
    interview: [
      {
        q: "WebSocket 握手完成后，协议还保证哪些语义？哪些必须自己做？",
        a: "协议保证帧的边界与顺序、控制帧与关闭握手，以及文本帧的 UTF-8 合法性；不保证消息不丢、不重、不中断，也不提供鉴权、订阅、心跳与重连。应用层要自己实现消息 ID、确认、去重、续传、心跳与退避重连。把 WebSocket 当会话而不是请求，才能补齐这些。",
        level: "高频",
      },
      {
        q: "为什么客户端帧必须 mask？控制帧有哪些限制？",
        a: "mask 是为了防止中间代理缓存污染，客户端必须对载荷做掩码，服务端不得掩码。控制帧只有 close、ping、pong，载荷不超过 125 字节且不能分片；收到 ping 要尽快回 pong。违反这些规则，对端会以协议错误关闭连接。",
        level: "高频",
      },
      {
        q: "onFailure 与 onClosed 有什么区别？各自应该做什么？",
        a: "onClosed 表示双方完成了关闭握手，连接正常结束；onFailure 表示没有完成关闭握手，连接已不可用，通常伴随异常或 1006。两者之后都不能再 send，但处理不同：onClosed 按关闭码决定是否重连，onFailure 要记录原因、退避重连，并区分网络失败与鉴权失败等不可重试情况。",
        level: "进阶",
      },
      {
        q: "send 返回 false 意味着什么？为什么不能忽略？",
        a: "表示消息没有进入发送队列，通常因为队列已满或连接已关闭；忽略它就等于静默丢消息。调用方应把 false 当作背压信号：暂停生产、丢弃低优先级消息、或断开重连，并记录指标。发送队列本身也有内存上限，长期入队快于出队会导致内存上涨。",
        level: "进阶",
      },
      {
        q: "如何设计断线重连与消息补全，做到不丢不重？",
        a: "每条消息带单调递增序号或业务 ID，客户端记录最后收到的序号；重连后带 resume token 或最后序号请求补发，服务端保留有限窗口，超出窗口则要求全量同步。客户端按 ID 去重，业务写入保持幂等。重连使用指数退避加抖动，并区分不可重试的关闭码。这样得到至少一次语义，重复由业务消化。",
        level: "系统",
      },
      {
        q: "一条连接承载多个业务时，如何避免慢消费者拖垮全局？",
        a: "在应用层按订阅 ID 分流，每类订阅有独立的有界队列与丢弃策略；慢消费者只影响自己的队列，必要时暂停该订阅而不是整条连接。还要限制单条消息大小、总缓冲与并发解析数，并把队列深度、丢弃数与端到端延迟做成指标。协议层没有多路复用，这一层必须自己补。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "客户端发送未 mask 的帧，服务端通常会怎样？",
        options: [
          "正常接收",
          "以协议错误关闭连接",
          "自动补上 mask",
          "降级为文本消息",
        ],
        answer: 1,
        explanation:
          "客户端帧必须 mask，服务端收到未掩码帧会按协议错误关闭连接；这是握手后最容易踩的协议规则之一。",
      },
      {
        q: "OkHttp 的 WebSocket.send 返回 false 表示什么？",
        options: [
          "消息已发出但服务端未确认",
          "消息没有进入发送队列，通常因为队列满或连接已关闭",
          "连接需要重新握手",
          "消息被压缩失败",
        ],
        answer: 1,
        explanation:
          "send 只是入队，false 表示入队失败；忽略它就会静默丢消息。应把 false 当作背压信号，暂停生产或降级。",
      },
      {
        q: "onFailure 回调之后，当前 WebSocket 实例还能继续使用吗？",
        options: [
          "可以，只要重新调用 send",
          "可以，等待自动重连即可",
          "不能，连接已不可用，需要新建连接",
          "只有在 1000 关闭码下可以",
        ],
        answer: 2,
        explanation:
          "onFailure 表示没有完成关闭握手，连接已不可用；必须新建 WebSocket 并重新握手，不能复用旧实例。",
      },
    ],
  },
  {
    id: "sse",
    domainId: "network",
    module: "客户端网络工程",
    title: "SSE：一条只读长响应的解析与续传",
    subtitle: "事件流没有魔法，只有空行、行缓冲和 Last-Event-ID。",
    minutes: 39,
    difficulty: 2,
    tags: ["SSE", "EventSource", "流式解析", "断点续传", "HTTP/2"],
    keyPoints: [
      "SSE 是 text/event-stream 长响应，事件以空行分隔，data 可多行，id 用于 Last-Event-ID 续传。",
      "解析必须按字节增量处理 UTF-8 边界与 CRLF，按行缓冲，不能假设一次 read 等于一个完整事件。",
      "重连由客户端负责，retry 只是建议间隔；续传要带 Last-Event-ID，服务端必须保留可回放窗口。",
      "代理缓冲、压缩与中间层超时会破坏实时性，需要禁用缓冲并发送注释形式的心跳。",
      "SSE 只有服务器到客户端，适合通知与行情；需要双向交互时应选 WebSocket 或普通请求。",
    ],
    sections: [
      {
        type: "p",
        text: "SSE 是「服务器持续往一个 HTTP 响应里写文本」的协议，媒体类型是 text/event-stream。它没有握手升级，也没有二进制帧，浏览器与 OkHttp 都能按普通流读取；代价是单向、只支持文本，并且连接数受浏览器或客户端的并发限制。它最适合通知、行情、进度与日志这类服务器到客户端的推送，不适合聊天输入、协同编辑这类双向高频交互。SSE 的简单是真实的：一个 GET 请求、一段按行解析的文本、一个重连策略，就能跑起来；但简单也意味着丢包、重连、去重、缓冲都要自己补。把它当成「可续传的日志流」而不是「消息队列」，设计会清晰很多。它也不是「更简单的 WebSocket」，两者解决的问题不同。选择之前先问：上行是否频繁、是否需要二进制、代理是否可控。",
      },
      {
        type: "h",
        text: "协议：四个字段与空行分隔",
      },
      {
        type: "p",
        text: "事件流由行组成，字段只有四个：event 指定事件类型，data 是负载，id 是事件标识，retry 是重连间隔的建议值。data 可以出现多行，分发时用换行拼接；一行以冒号开头是注释，常被用作心跳；空行表示一个事件结束，此时才真正分发。字段名区分大小写，未知字段忽略，值前面的一个空格会被去掉。默认事件类型是 message，没有 data 的事件不会分发。客户端重连时应带 Last-Event-ID 请求头，值就是最近一次收到的 id；服务端据此决定从哪一条之后继续。规范还规定，收到 204 应停止重连，收到其他非 2xx 则按失败处理；这些细节决定了断线后的行为是否可预期。字段值可以包含空格与中文，但不要包含裸换行；需要换行时拆成多个 data 行。注释行不会触发事件，但会让连接保持活跃。",
      },
      {
        type: "h",
        text: "增量解析：为什么 split 会丢事件",
      },
      {
        type: "p",
        text: "网络读取返回的是字节块，块边界与事件边界没有任何关系：一个事件可能被拆成三次 read，一个 UTF-8 汉字也可能被拆在两个块里。正确做法是维护一个字节或字符缓冲区，按行扫描，遇到换行才解析字段，遇到空行才分发；跨块的半行留在缓冲区，等下一块补齐。直接把每次 read 的字符串按双换行 split，会在边界处丢掉半个事件，或者把多字节字符解成乱码。缓冲区要有上限，避免服务端只发一半事件导致内存无限增长；超限就断开重连。还要处理 CRLF 与单独 CR，某些代理会改写行尾。最后，读取必须用长超时或零超时，默认的十秒读超时会把安静的事件流直接判死。解析器要能区分「连接空闲」与「连接死亡」，这需要心跳与超时共同判断。缓冲区的大小应能容纳最长的一行，而不是最长的事件。",
      },
      {
        type: "code",
        title: "用 OkHttp 的 SSE 支持，保留 Last-Event-ID",
        code: 'val request = Request.Builder()\n    .url("https://api.example.com/events")\n    .header("Accept", "text/event-stream")\n    .header("Last-Event-ID", lastId)\n    .build()\n\nval source = EventSources.createFactory(client)\n    .newEventSource(request, object : EventSourceListener() {\n        override fun onEvent(\n            eventSource: EventSource,\n            id: String?,\n            type: String?,\n            data: String,\n        ) {\n            // id 可能为空，空时沿用上一个，避免续传点丢失\n            lastId = id ?: lastId\n            render(type, data)\n        }\n\n        override fun onFailure(\n            eventSource: EventSource,\n            t: Throwable?,\n            response: Response?,\n        ) {\n            // 重连由调度器负责，不能阻塞读线程\n            scheduleReconnect(lastId)\n        }\n    })',
        language: "kotlin",
      },
      {
        type: "h",
        text: "重连与续传：至少一次，不是刚好一次",
      },
      {
        type: "p",
        text: "SSE 的重连是客户端行为：连接断开后按 retry 建议值或自己的退避策略重新发起请求，并带上 Last-Event-ID。服务端必须保留一段可回放的事件窗口，窗口内按 id 补发，超出窗口则要求客户端全量刷新。补发会带来重复，客户端要按 id 去重；如果 id 不连续，说明中间有缺口，应触发一次全量同步而不是继续增量。重连要有抖动，否则服务端重启时所有客户端同一秒回来。鉴权失败、404、204 属于不应重试的情况，要显式停止；网络错误与 5xx 才退避重试。还要注意，事件 id 应由服务端生成且单调，客户端不要自己造，否则续传点会对不上。服务端窗口大小要按事件速率与最长断线时间估算，而不是拍一个数字。重连退避的上限要与服务端恢复时间匹配，太短会反复打满。",
      },
      {
        type: "table",
        headers: ["维度", "SSE", "WebSocket", "长轮询"],
        rows: [
          ["方向", "服务器到客户端", "双向", "客户端发起，服务器响应"],
          ["协议", "普通 HTTP 长响应", "HTTP Upgrade 后帧协议", "反复 HTTP 请求"],
          ["重连", "客户端负责，可带 Last-Event-ID", "需自行实现", "天然按请求重试"],
          ["二进制", "不支持，需 Base64", "支持", "支持"],
          ["代理兼容", "较好，但怕缓冲", "需支持 Upgrade", "最好"],
          ["典型场景", "通知、行情、进度", "聊天、协作", "低频状态查询"],
        ],
      },
      {
        type: "h",
        text: "工程化：缓冲、心跳与后台",
      },
      {
        type: "p",
        text: "SSE 最常见的线上问题是「服务端发了，客户端几十秒后才收到」：反向代理、CDN 与压缩层会把小块响应攒起来再发，事件流因此变成批量到达。解决要在响应头禁用缓冲（例如 X-Accel-Buffering: no）、避免对事件流做压缩，并让服务端每隔十几秒发一行注释心跳，既保活又能让中间层尽快 flush。客户端的读超时要大于心跳间隔，否则安静期会被误判为断线；但也不能无限大，否则真正的断链要很久才发现。HTTP/2 下每个 SSE 是一条流，受并发流上限约束，不要为每个小组件各开一条。Android 后台会冻结定时器与网络，回前台后应主动检查连接并补拉，而不是等心跳超时。连接状态应该暴露给 UI，让用户知道是「暂无更新」还是「连接已断」。代理与客户端之间任何一层超时，都会让长连接提前结束。先算清楚再上线。",
      },
      {
        type: "callout",
        tone: "danger",
        title: "用默认读超时读事件流",
        text: "OkHttp 默认 readTimeout 是十秒，事件流安静十秒就会被判超时并断开，表现为「每隔十秒重连一次」。应把读超时设为 0 或明显大于心跳间隔，并用应用层心跳与总时长上限防止真正的悬挂。",
      },
    ],
    interview: [
      {
        q: "SSE 的事件如何分帧？data 多行时如何拼接？",
        a: "事件流按行解析，空行表示一个事件结束并触发分发；data 字段可重复出现，分发时用换行拼接；event 指定类型，id 作为续传标识，retry 给出重连建议。冒号开头是注释，常作心跳。字段名区分大小写，未知字段忽略。没有 data 的事件不会分发。",
        level: "高频",
      },
      {
        q: "为什么不能把每次 read 到的内容直接按双换行 split？",
        a: "read 的块边界与事件边界无关，一个事件可能跨多个块，一个多字节字符也可能被拆开；直接 split 会丢半个事件或产生乱码。应维护缓冲区与行扫描器，跨块保留半行，遇到空行才分发，并限制缓冲区大小。还要处理 CRLF 与单独 CR。",
        level: "高频",
      },
      {
        q: "SSE 的断线续传是怎么工作的？服务端需要做什么？",
        a: "客户端重连时带 Last-Event-ID 请求头，值为最近收到的事件 id；服务端据此从该 id 之后补发。服务端必须保留有限的可回放窗口，超出窗口就要求客户端全量刷新。客户端按 id 去重并检测缺口。id 要由服务端生成且单调，重连要有抖动，204 与鉴权失败不应重试。",
        level: "进阶",
      },
      {
        q: "为什么事件流会被代理「攒着发」？如何避免？",
        a: "反向代理与压缩层为了效率会缓冲响应，直到缓冲区满或连接关闭才下发，事件流因此变成批量到达。应在响应头禁用缓冲（如 X-Accel-Buffering: no）、避免压缩，并定期发送注释心跳促使中间层 flush。客户端读超时要大于心跳间隔。",
        level: "进阶",
      },
      {
        q: "SSE 与 WebSocket 应该如何取舍？",
        a: "SSE 是单向、文本、基于普通 HTTP，重连与续传语义清晰，适合通知、行情、进度；WebSocket 是双向、支持二进制，适合聊天与协作，但重连、心跳、多路复用都要自己做。若只需要服务器推送，SSE 的运维与代理兼容性更好；若要客户端高频上行，选 WebSocket。",
        level: "系统",
      },
      {
        q: "移动端使用 SSE 需要额外考虑哪些生命周期问题？",
        a: "后台会冻结定时器与网络，连接可能静默断开；回前台要主动探测并补拉。读超时、心跳间隔与重连退避要一起设计，避免十秒断一次。还要考虑 HTTP/2 并发流上限、Doze 与省电策略，以及多页面共用一条流而不是每个组件各开一条。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "事件流中 data 出现两行，随后一个空行，客户端应分发什么？",
        options: [
          "只分发第一行",
          "两行用换行拼接后作为一个事件分发",
          "拆成两个独立事件",
          "丢弃该事件",
        ],
        answer: 1,
        explanation:
          "同一事件内多行 data 会用换行拼接，空行才触发分发；拆成两个事件会改变语义。",
      },
      {
        q: "客户端重连 SSE 时，续传位置依靠什么传递？",
        options: [
          "Cookie",
          "Last-Event-ID 请求头",
          "User-Agent",
          "Range 头",
        ],
        answer: 1,
        explanation:
          "客户端把最近收到的事件 id 放进 Last-Event-ID 请求头，服务端据此从该 id 之后补发；Range 用于字节范围，不适用于事件续传。",
      },
      {
        q: "事件流每十五秒才收到一批事件，最可能的原因是什么？",
        options: [
          "服务端每十五秒才产生事件",
          "中间代理或压缩层缓冲了响应，没有及时 flush",
          "客户端解析太慢",
          "SSE 协议本身有十五秒延迟",
        ],
        answer: 1,
        explanation:
          "代理与压缩层会攒响应，事件流因此批量到达；应禁用缓冲并发送注释心跳促使 flush，客户端读超时也要大于心跳间隔。",
      },
    ],
  },
];

export const NETWORK_PLUS2_C_CHECKS = {
  // ===== network: okhttp-connection-pool =====
  "okhttp-connection-pool": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "同一个域名，先以直连方式请求，随后配置了 HTTP 代理再请求。连接池会怎样处理这两次请求？",
      options: [
        "复用同一条连接，因为 host 与端口都没变",
        "视为两条不同的路由，代理参与 Address 判定，不能复用",
        "只有 HTTP/2 下才会复用",
        "清空整个连接池后重建",
      ],
      answer: 1,
      explanation:
        "连接池以 Address 为键，代理类型与地址是键的一部分；直连与代理是两条路由，即使 URL 完全相同也不能共享连接。这也是切换代理后首屏变慢的常见原因。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "maxRequestsPerHost 在 HTTP/1.1 与 HTTP/2 下的准确含义分别是什么？",
      options: [
        "都表示最多建立几条 TCP 连接",
        "都表示每秒最多发几个请求",
        "HTTP/1.1 下约束同 host 的在途请求并受连接数限制，HTTP/2 下是逻辑流上限",
        "HTTP/1.1 下不生效，只在 HTTP/2 下生效",
      ],
      answer: 2,
      explanation:
        "这个值限制的是同一 host 的在途请求数。HTTP/1.1 每条连接同时只能跑一个请求，所以它间接限制连接数；HTTP/2 一条连接可承载多条流，它直接变成流级别的并发上限。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "熄屏十分钟后第一个请求报连接重置，自动重试后成功。最合理的解释是？",
      options: [
        "DNS 缓存过期，第一次解析失败",
        "池中连接已被 NAT 或服务端回收，复用时才发现是半开连接",
        "TLS 会话票据过期，必须重新握手",
        "服务端限流，第一次请求被拒绝",
      ],
      answer: 1,
      explanation:
        "空闲连接的对端可能已经消失，客户端在写入或读取时才检测到，于是首个请求失败；换连接重试即可成功。这类现象要单独计数，否则会被重试掩盖。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "HTTP/2 连接合并（coalescing）需要同时满足哪些条件？",
      options: [
        "同一端口、同一路径、同一请求方法",
        "证书覆盖目标 host、解析到相同 IP、服务端支持 h2",
        "只要使用同一个 OkHttpClient 即可",
        "只要两个域名属于同一家公司即可",
      ],
      answer: 1,
      explanation:
        "合并意味着用一条已建立的连接承载另一个 host 的请求，因此证书必须覆盖目标 host、IP 必须相同、服务端必须支持 h2；缺一项就只能新建连接。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "线上 fd 持续上涨，EventListener 显示 connectionAcquired 远多于 connectionReleased。最先应该查什么？",
      options: [
        "把 maxIdleConnections 调大",
        "检查 ResponseBody 是否在所有分支都被关闭",
        "把 pingInterval 调到 1 秒",
        "增加 Dispatcher 的 maxRequests",
      ],
      answer: 1,
      explanation:
        "获取与释放不配对说明连接没有归还，最常见原因是响应体没有关闭或异常分支漏了 close；调池、调心跳、加并发都只会让泄漏更快撞上上限。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "首页同时发 20 个请求，其中 4 个慢接口一直不返回。连接数没有打满，但其余请求开始排队，Dispatcher 队列持续增长。最合理的处置是？",
      options: [
        "无脑把连接池空闲上限调到 100",
        "给慢接口单独设置 callTimeout 与更小的并发配额，避免占满同 host 的在途名额与线程",
        "关闭 retryOnConnectionFailure 以减少连接占用",
        "把所有请求改成串行，彻底消除排队",
      ],
      answer: 1,
      explanation:
        "瓶颈在在途请求配额与线程，而不是空闲连接数；慢接口应独立超时、限并发，必要时拆到单独客户端。调大池与串行化都不能让快请求及时拿到资源。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "团队把连接池空闲上限从 5 调到 100 后，fd 峰值更高、首屏更慢，复用率却没有提升。最可能的原因与验证方式是？",
      options: [
        "池太小，应继续调大；看连接总数是否下降",
        "存在未关闭的响应体或过多客户端实例；对比 acquired/released 配对与新建连接占比",
        "DNS 解析太慢；只看解析耗时即可",
        "服务端限流；只需看 429 比例",
      ],
      answer: 1,
      explanation:
        "空闲上限只决定保留多少，不决定能否复用。复用率不升而 fd 上升，通常说明连接没有归还或客户端实例过多；应看获取释放配对、新建连接占比与实例数量。",
    },
  ],

  // ===== network: okhttp-interceptor =====
  "okhttp-interceptor": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "在拦截器里捕获超时后，对同一个 Chain 再调用一次 proceed 想重试，会发生什么？",
      options: [
        "第二次会复用第一次的连接，成功返回",
        "抛 IllegalStateException，Chain 只能前进一次",
        "第二次调用被忽略，返回第一次的响应",
        "只有网络拦截器允许这样做",
      ],
      answer: 1,
      explanation:
        "Chain 记录前进次数，重复 proceed 会抛异常。重试必须新建 Request 并重新发起 Call，让整条链与新连接上下文重新开始。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "应用拦截器直接短路返回一个 200 响应，但既没设 Content-Type 也没设长度。最可能的结果是？",
      options: [
        "OkHttp 自动根据请求头补齐",
        "下游转换器选错分支或读到空 body，解析失败",
        "客户端会自动改为真实请求",
        "连接池会因此清空",
      ],
      answer: 1,
      explanation:
        "短路响应完全由拦截器构造，框架不会补头；缺少媒体类型会让转换器无法匹配，body 为空或不可重复读也会让解析失败。mock 响应必须与真实响应同构。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "用户退出页面触发 cancel，拦截器 catch 到 IOException 后按网络错误重试一次。后果是什么？",
      options: [
        "请求被正确取消，不会发出",
        "已取消的请求被重新发出，页面退出后仍消耗流量",
        "OkHttp 会自动阻止这次重试",
        "只会影响缓存命中率",
      ],
      answer: 1,
      explanation:
        "取消以 IOException 表现，若不判断 isCanceled 就重试，等于把用户取消的操作重新执行；应先判断取消状态并原样抛出，取消也不应计入失败率。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "鉴权拦截器在收到 401 后用同一个 OkHttpClient 同步请求刷新令牌，高并发时整页请求卡死。根因是？",
      options: [
        "令牌接口太慢，与客户端无关",
        "外层请求占住 Dispatcher 名额，内层刷新又申请同一客户端的名额，配额满时互相等待",
        "HTTP/2 不允许嵌套请求",
        "拦截器不能修改请求头",
      ],
      answer: 1,
      explanation:
        "这是典型的连接与线程重入死锁：外层等内层返回，内层等外层释放配额。解法是让刷新走独立客户端或完全异步，而不是继续调大并发上限。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "耗时统计用 System.currentTimeMillis 记录，线上出现负值。最合理的修法是？",
      options: [
        "改用 SystemClock.elapsedRealtime 或 nanoTime 这类单调时钟",
        "把负值过滤掉即可",
        "改成在主线程统计",
        "把时间单位从毫秒改成秒",
      ],
      answer: 0,
      explanation:
        "墙上时钟会被用户改时间、时区与 NTP 校正影响，产生负值；耗时必须用单调时钟。过滤负值只会掩盖时钟问题，不解决数据不可信。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "大促压测时所有请求在几秒内一起卡住，线程堆栈显示大量 WAITING，CPU 与网络都不高。最应该先检查什么？",
      options: [
        "服务端是否限流",
        "拦截器里是否存在向同一客户端发起的同步嵌套请求",
        "DNS 是否解析失败",
        "TLS 证书是否即将过期",
      ],
      answer: 1,
      explanation:
        "线程全部 WAITING 且资源不忙，是互等的典型特征；同一个客户端上的同步嵌套请求会占满 Dispatcher 与连接配额。限流、DNS、证书都会表现为失败或延迟，而不是整齐的等待。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "应用层统计到 1000 次调用，网络层统计到 1300 次，且耗时分布里出现负值。最合理的解释是？",
      options: [
        "网络层拦截器被重复注册了两次",
        "重定向与重试让网络层多计，负值来自墙上时钟回拨",
        "应用层漏记了 300 次缓存命中",
        "连接复用导致计数丢失",
      ],
      answer: 1,
      explanation:
        "应用拦截器每个逻辑 Call 一次，网络拦截器每次真实往返一次，重定向与重试会造成后者更多；负值则是墙上时钟被校正。两处数据要用 call 标识关联，而不是直接相加。",
    },
  ],

  // ===== network: retrofit-converter =====
  "retrofit-converter": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "两个 JSON Converter 工厂同时注册，团队发现后注册的严格模式没有生效。原因是什么？",
      options: [
        "Retrofit 只允许一个 JSON 工厂，第二个被忽略",
        "工厂按注册顺序匹配，先注册者接管所有 JSON，后注册者没有机会",
        "严格模式只能在 OkHttp 层设置",
        "需要在每个接口上单独声明工厂",
      ],
      answer: 1,
      explanation:
        "Converter.Factory 按注册顺序遍历，第一个能处理目标类型与媒体类型的工厂胜出；后注册的工厂永远不会被问到。要么只注册一个，要么让先注册者只处理自己的类型。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "@Body 参数为 null 时，Retrofit 的行为是？",
      options: [
        "抛 NullPointerException",
        "跳过转换，发出没有 body 的请求",
        "自动序列化为空对象",
        "把请求方法改成 GET",
      ],
      answer: 1,
      explanation:
        "Retrofit 对 null body 跳过转换，请求仍按原方法发出但内容为空；服务端可能报 400 或按空对象处理。需要空对象语义时应显式传入空结构。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "接口返回 ResponseBody 时，谁负责关闭流？",
      options: [
        "Retrofit 在转换完成后自动关闭",
        "OkHttp 的连接池自动回收，不需要关闭",
        "调用方，Retrofit 不做解析也不关闭",
        "只有发生异常时才需要关闭",
      ],
      answer: 2,
      explanation:
        "返回 ResponseBody 表示把原始流交给调用方，Retrofit 不解析也不关闭；不关闭会让连接无法归还，长期表现为 fd 上涨。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "接口直接返回实体，服务端返回 500 且错误体是 HTML。客户端最可能看到什么？",
      options: [
        "HttpException，且错误体需要从异常或响应里另行读取",
        "一个字段为空的实体对象",
        "自动重试直到成功",
        "204 空响应",
      ],
      answer: 0,
      explanation:
        "非 2xx 会抛 HttpException；错误体不是 JSON 时按业务结构解析会再失败，所以应先限长读取再尝试解析，失败就降级成带状态码的通用错误。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "线上开启 ignoreUnknownKeys 并给所有字段默认值，最隐蔽的代价是？",
      options: [
        "解析速度变慢",
        "契约破坏被静默吞掉，用户看到空列表或零价格而不是报错",
        "Retrofit 无法再使用 suspend",
        "HTTP 状态码失效",
      ],
      answer: 1,
      explanation:
        "宽松解析能让客户端不崩，但会把缺字段、改名、类型变化变成默认值；关键字段被兜底后，错误不会以异常形式暴露，只会以脏数据形式出现。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "网关超时后返回 200，但 Content-Type 是 text/html，body 是错误页。声明为 JSON 实体的接口会怎样？最合理的处理是？",
      options: [
        "正常解析成实体；无需处理",
        "转换器按 JSON 解析失败抛异常；应先校验 Content-Type，失败时降级为带状态码的通用错误并上报",
        "OkHttp 会自动重试直到拿到 JSON",
        "Retrofit 会自动把 HTML 转成字符串",
      ],
      answer: 1,
      explanation:
        "媒体类型与声明不匹配时，JSON 转换器仍会尝试解析并失败；应在转换前后校验 Content-Type，把非预期响应降级为可诊断的错误，而不是让解析异常盖住真实状态。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "升级某个 SDK 后，多个接口同时开始报解析异常，但服务端未发版。最应该先查什么？",
      options: [
        "服务端是否限流",
        "依赖里是否新增了 Converter 工厂并插到了列表前面",
        "用户网络类型是否变化",
        "TLS 证书是否过期",
      ],
      answer: 1,
      explanation:
        "SDK 可能自带并注册了 Converter 工厂，插队后接管了原本属于业务工厂的 JSON；先打印工厂列表与顺序，再用 MockWebServer 回归真实响应，能快速定位。",
    },
  ],

  // ===== network: grpc =====
  grpc: [
    {
      chapter: 0,
      keyPoint: 0,
      q: "抓包显示 HTTP 200，但调用抛了 StatusRuntimeException。最准确的解释是？",
      options: [
        "HTTP 头解析失败",
        "trailer 里的 grpc-status 非 0，业务层失败但传输成功",
        "TLS 握手失败",
        "响应被代理截断",
      ],
      answer: 1,
      explanation:
        "gRPC 的业务状态在 trailer 的 grpc-status，HTTP 200 只表示传输完成；服务端返回参数错误或内部错误时，HTTP 状态仍是 200。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "调用设置了 withDeadlineAfter，截止时间到达时客户端会做什么？",
      options: [
        "只记录一条超时日志，流继续等待",
        "cancel 这条流并以 DEADLINE_EXCEEDED 结束，服务端也应停止处理",
        "自动把请求改成 HTTP/1.1 重发",
        "清空 channel 上的所有流",
      ],
      answer: 1,
      explanation:
        "deadline 到期会取消整条流，调用以 DEADLINE_EXCEEDED 返回；服务端通过 grpc-timeout 也感知到期限。只记日志不取消会让流悬挂。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "每次请求都新建 ManagedChannel，最直接的代价是什么？",
      options: [
        "protobuf 无法编码",
        "重复建连与握手、连接数与内存上涨，流控与复用失效",
        "grpc-status 不再返回",
        "Metadata 无法附加",
      ],
      answer: 1,
      explanation:
        "channel 持有连接、名称解析与流控状态，应按服务复用；每次新建等于每次重新握手，还会让并发与资源不可控。stub 才是可以按调用重建的轻量对象。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "服务端流式接口的 onNext 里执行了耗时两百毫秒的数据库写入，最可能发生什么？",
      options: [
        "完全无影响，gRPC 会自动分流",
        "读线程被占住、流控窗口不释放，同连接上的其他流被拖慢甚至超时",
        "protobuf 解码失败",
        "deadline 自动延长",
      ],
      answer: 1,
      explanation:
        "流式消费在读取线程上执行，阻塞会阻止窗口释放并拖慢同连接的其他流；重活应转交有界队列或独立线程池。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "服务端返回一条 6MiB 的消息，客户端默认配置下会怎样？",
      options: [
        "正常接收，gRPC 没有大小限制",
        "以 RESOURCE_EXHAUSTED 失败，因为默认单条消息上限是 4MiB",
        "自动切成两条消息",
        "降级为 HTTP/1.1",
      ],
      answer: 1,
      explanation:
        "默认单条消息上限为 4MiB，超出会以资源耗尽失败；可以调大上限，但更合理的是分页或分片，避免内存与流控压力。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "聊天 App 的双向流在切网后既不收消息也不报错，页面仍显示在线，新建的流却越来越多。最可能缺少什么？",
      options: [
        "缺少 protobuf 压缩",
        "缺少空闲超时与取消路径，旧流悬挂后没有重建",
        "缺少 HTTP/1.1 回退",
        "缺少 Metadata 签名",
      ],
      answer: 1,
      explanation:
        "切网后旧流可能已经失效但不会立刻报错，没有空闲超时就不会被清理；应设置空闲超时、在 onError 后显式重建，并限制同时在途的流数量。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "弹幕流把所有 onNext 消息先塞进一个无界列表再批量渲染，几分钟后 OOM。最合理的改造是？",
      options: [
        "把单条消息上限从 4MiB 调到 40MiB",
        "用有界缓冲加丢弃或合并策略，并让消费速度参与流控",
        "关闭 TLS 以减少内存",
        "把双向流改成一元调用",
      ],
      answer: 1,
      explanation:
        "无界缓冲会把网络速率转成内存压力；应有界、可丢弃或合并，并让慢消费通过流控反压到服务端。调大消息上限只会让峰值更高。",
    },
  ],

  // ===== network: websocket =====
  websocket: [
    {
      chapter: 0,
      keyPoint: 0,
      q: "客户端发出的数据帧没有做 mask，服务端最可能如何反应？",
      options: [
        "正常接收，mask 只是可选优化",
        "以协议错误关闭连接",
        "自动补上 mask 后继续",
        "把消息丢弃但保持连接",
      ],
      answer: 1,
      explanation:
        "客户端帧必须 mask，这是协议要求；服务端收到未掩码帧会按协议错误关闭连接，通常伴随 1002。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "onFailure 触发后，业务代码继续调用同一个 WebSocket 实例的 send，会发生什么？",
      options: [
        "消息会缓存到重连后发送",
        "send 返回 false，连接已不可用",
        "自动触发一次 onOpen",
        "消息被转发到备用连接",
      ],
      answer: 1,
      explanation:
        "onFailure 表示连接已不可用，send 只会失败并返回 false；必须新建 WebSocket 重新握手，不能复用旧实例。",
    },
    {
      chapter: 1,
      keyPoint: 3,
      q: "连接以 1006 关闭且没有收到 close 帧，最可能说明什么？",
      options: [
        "双方正常协商关闭",
        "链路静默断开，可能是 NAT 超时、网络切换或进程被杀",
        "服务端返回了业务错误",
        "消息压缩失败",
      ],
      answer: 1,
      explanation:
        "1006 表示没有完成关闭握手的异常断开，常见于静默断链；这类情况要靠应用层心跳与超时发现，并按退避重连。",
    },
    {
      chapter: 2,
      keyPoint: 1,
      q: "send 返回 false 时，最合理的处理是什么？",
      options: [
        "忽略，OkHttp 会自动重发",
        "把 false 当作背压信号，暂停生产或降级，并记录指标",
        "立即在主线程重试直到成功",
        "关闭连接池",
      ],
      answer: 1,
      explanation:
        "false 表示没有进入发送队列，通常是队列满或连接关闭；忽略会静默丢消息。应暂停生产、丢弃低优先级消息或重连，并记录丢弃量。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "四个业务共用一个 WebSocket，其中一个业务的消费很慢，最可能发生什么？",
      options: [
        "只影响该业务，其他业务不受影响",
        "读线程与发送队列被占住，ping/pong 延迟，整条连接可能被断开",
        "OkHttp 会自动为慢业务新建连接",
        "消息会自动压缩以腾出空间",
      ],
      answer: 1,
      explanation:
        "WebSocket 没有应用层多路复用，慢消费者会占住读取或发送资源，拖累整条连接；应按订阅分流、限制队列，必要时只暂停该订阅。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "服务端重启后，几十万客户端在同一秒重连，网关被打满，随后又一起失败。最有效的改进是？",
      options: [
        "把重连间隔固定为 1 秒，尽快恢复",
        "指数退避加随机抖动，并配合服务端下发的重试建议与限流",
        "关闭心跳以减少请求",
        "让客户端改成长轮询",
      ],
      answer: 1,
      explanation:
        "固定间隔会让失败客户端同步重试，形成尖峰；指数退避加抖动把重连摊开，服务端建议与限流避免再次打满。关心跳会掩盖断链。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "聊天、行情、通知、客服四个功能各自建立 WebSocket，服务端连接数逼近上限。最优改造方向是？",
      options: [
        "让每个功能多建几条连接做冗余",
        "收敛为一条连接，按订阅 ID 与消息类型路由，并为每类订阅做独立流控",
        "把所有功能改成 HTTP 轮询",
        "把心跳间隔调到 1 秒",
      ],
      answer: 1,
      explanation:
        "功能级连接会线性放大连接数与心跳成本；收敛为一条连接并做应用层多路复用与分流，才能控制资源，同时避免慢消费者拖垮全局。",
    },
  ],

  // ===== network: sse =====
  sse: [
    {
      chapter: 0,
      keyPoint: 0,
      q: "一个事件里出现两行 data 与一个空行，客户端分发的内容是什么？",
      options: [
        "只分发第一行 data",
        "两行 data 用换行拼接，作为一个事件分发",
        "拆成两个事件分别分发",
        "空行表示丢弃该事件",
      ],
      answer: 1,
      explanation:
        "同一事件内的多行 data 会以换行拼接，空行才触发分发；拆成两个事件会改变业务语义。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "一次 read 只读到某个事件的前半行，最正确的处理是？",
      options: [
        "立即按双换行 split 并分发",
        "把半行留在缓冲区，等下一次 read 补齐后再解析",
        "丢弃该块，等待下一次完整事件",
        "把半行当成完整事件分发",
      ],
      answer: 1,
      explanation:
        "块边界与事件边界无关，跨块的半行必须缓存；直接 split 会丢半个事件或产生乱码。缓冲区还要设上限，防止无限增长。",
    },
    {
      chapter: 2,
      keyPoint: 2,
      q: "SSE 重连时，续传位置依靠什么传递？",
      options: [
        "Cookie",
        "Last-Event-ID 请求头",
        "User-Agent",
        "Range 头",
      ],
      answer: 1,
      explanation:
        "客户端把最近收到的事件 id 放进 Last-Event-ID 请求头，服务端据此从该 id 之后补发；Range 用于字节范围，不适用于事件续传。",
    },
    {
      chapter: 3,
      keyPoint: 3,
      q: "事件流每十五秒才批量到达一次，最可能的原因是什么？",
      options: [
        "服务端每十五秒才产生事件",
        "代理或压缩层缓冲了响应，没有及时 flush",
        "客户端解析太慢",
        "SSE 协议规定十五秒批量发送",
      ],
      answer: 1,
      explanation:
        "反向代理与压缩层会攒响应，事件流因此批量到达；应禁用缓冲并发送注释心跳促使 flush，客户端读超时也要大于心跳间隔。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "业务需要客户端高频上行输入、服务端高频下行，应该选什么？",
      options: [
        "SSE，因为它是长连接",
        "WebSocket，因为它支持双向帧",
        "短轮询，因为实现最简单",
        "SSE 加普通 POST，两个通道互不影响",
      ],
      answer: 1,
      explanation:
        "SSE 只有服务器到客户端，上行只能另发请求，高频双向会放大延迟与连接数；WebSocket 才是双向帧协议。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "切网重连后，行情列表出现了几条重复事件，另有几秒的数据缺失。最合理的修复是？",
      options: [
        "每次重连都全量刷新，不再使用 Last-Event-ID",
        "带 Last-Event-ID 续传，按事件 id 去重，并检测 id 缺口触发全量同步",
        "把 retry 调成 0 立即重连",
        "关闭事件 id，改为按时间戳排序",
      ],
      answer: 1,
      explanation:
        "补发会重复，断线会缺口；id 去重解决重复，缺口检测触发全量同步解决缺失。全量刷新成本高，retry 0 会放大重连风暴。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "客户端每十五秒重连一次，日志显示读超时，但服务端每十秒都发心跳。最可能的原因与修法是？",
      options: [
        "心跳太频繁；把心跳改成每分钟一次",
        "客户端读超时小于心跳间隔；把读超时设为 0 或明显大于心跳，并确认心跳真的被 flush",
        "服务端没有返回 Last-Event-ID；加上即可",
        "SSE 不支持心跳；改用 WebSocket",
      ],
      answer: 1,
      explanation:
        "读超时短于心跳间隔时，安静期会被误判为断线；读超时应设为 0 或大于心跳间隔，同时确认代理没有缓冲心跳。",
    },
  ],
};

export const NETWORK_PLUS2_C_CAPSTONES = {
  "okhttp-connection-pool": {
    title: "场景：熄屏回来第一屏总是慢半拍",
    scenario:
      "资讯 App 的首页在熄屏十分钟后重新打开，总要先转一秒再恢复，客服收到的描述是「网络不好」。日志显示首个 feed 请求报连接重置，自动重试后成功；同一时段图片请求正常，服务端 P99 也没有抖动。进一步观察发现，首页由四个 Repository 各自 new 了一个 OkHttpClient，每个客户端都持有自己的连接池与线程池；弱网下连接获取次数远高于释放次数，fd 缓慢上涨，而池的空闲上限只有默认的 5。团队有人主张把池调到 100，有人主张关掉重试以免暴露失败，产品则要求「回来就能看到内容」。",
    questions: [
      {
        q: "「熄屏后首个请求失败、重试成功」最直接的根因是什么？",
        options: [
          "DNS 解析在熄屏期间失效，需要重新查询",
          "池中的空闲连接已被 NAT 或服务端回收，复用时才发现是半开连接",
          "服务端在夜间限流，首个请求被拒绝",
          "TLS 证书过期，握手被拒绝",
        ],
        answer: 1,
        explanation:
          "熄屏期间连接空闲，NAT 表项或服务端 keep-alive 先过期，客户端仍持有连接，直到读写时才发现；换连接重试成功正符合这一模式。DNS 与证书问题不会因重试立即恢复。",
      },
      {
        q: "针对四个客户端实例与 fd 上涨，最合理的改造是？",
        options: [
          "把每个客户端的连接池上限都调到 100，用容量换稳定",
          "收敛为共享的单例客户端与连接池，补齐响应体关闭，并在网络切换时清理空闲连接",
          "关闭 retryOnConnectionFailure，让失败直接暴露",
          "把首页请求全部改成串行，减少并发",
        ],
        answer: 1,
        explanation:
          "多实例让池、线程与握手成本成倍增加，泄漏又让 fd 上涨；应先收敛实例、保证 body 关闭，再处理网络切换后的死连接。调容量与关重试都只是转移症状。",
      },
      {
        q: "要证明改造有效，最合适的一组指标是？",
        options: [
          "只看服务端 QPS 是否上升",
          "复用率、新建连接占比、acquired/released 配对、熄屏后首屏 P95 与 fd 峰值",
          "只看安装包体积变化",
          "统计用户点击次数是否增加",
        ],
        answer: 1,
        explanation:
          "复用率与新建占比说明连接是否真的被复用，获取释放配对说明是否仍在泄漏，首屏 P95 与 fd 峰值说明体验与资源是否同时改善；QPS 与包体都无法定位这条链路。",
      },
    ],
  },
  "okhttp-interceptor": {
    title: "场景：大促零点，全站请求一起停住",
    scenario:
      "大促零点，支付与商详页突然同时卡死，用户看到的是转圈而不是报错。压测复现时 CPU 与网络都不高，线程堆栈里大量 OkHttp Dispatcher 线程处于 WAITING；同一时刻日志里挤满了完整响应体，单个 JSON 有 2MB 以上。代码评审发现鉴权拦截器在 401 后用一个静态 OkHttpClient 同步刷新令牌，而日志拦截器把 body 读成字符串后既没关闭也没限长；另有部分请求在用户退出后仍然成功上报，取消状态被统一转成了「网络异常」。团队准备先扩容机器，产品要求当天给出修复方案。",
    questions: [
      {
        q: "线程大量 WAITING、CPU 与网络都不高，最可能的原因是什么？",
        options: [
          "服务端线程池耗尽，客户端只能等待",
          "拦截器内用同一个客户端同步刷新令牌，外层与内层互相等待配额释放",
          "DNS 解析被阻塞，所有请求卡在解析阶段",
          "TLS 握手排队，连接池容量不足",
        ],
        answer: 1,
        explanation:
          "CPU 与网络都空闲、线程整齐等待，是客户端内部互等的特征；同一客户端的同步嵌套会让内外层争抢 Dispatcher 与连接配额。服务端、DNS、TLS 问题通常伴随失败率或某一阶段耗时上升。",
      },
      {
        q: "在不改变业务接口的前提下，最合理的修复组合是？",
        options: [
          "把 maxRequests 调到 512，并关闭日志",
          "刷新令牌改用独立客户端并单飞，日志改用 peekBody 限长，取消路径先判断 isCanceled 再决定是否重试",
          "把所有请求改成串行，避免并发冲突",
          "去掉鉴权拦截器，让服务端返回 401 后由页面处理",
        ],
        answer: 1,
        explanation:
          "三个问题分别对应重入、资源与取消语义，要分别修：独立客户端切断互等，单飞避免重复刷新，peekBody 限长防止 OOM，取消判断阻止已取消请求复活。扩容与串行化都解决不了根因。",
      },
      {
        q: "如何验证这次修复既解决了卡死又没有引入新问题？",
        options: [
          "只看接口成功率是否回到 99%",
          "对比 Dispatcher 等待时长、令牌刷新次数、取消后仍发出的请求数、日志体积与首屏 P95",
          "统计代码行数变化",
          "观察服务端 CPU 是否下降",
        ],
        answer: 1,
        explanation:
          "成功率会掩盖等待与重复请求；等待时长证明互等消失，刷新次数证明单飞生效，取消后请求数证明语义正确，日志体积与首屏证明资源与体验改善。",
      },
    ],
  },
  "retrofit-converter": {
    title: "场景：价格显示为零，却没有任何报错",
    scenario:
      "商品详情页改版后，部分用户看到价格是 0 元，加购按钮仍然可用。服务端把价格字段从数字改成了字符串，客户端为了兼容历史版本早已开启 ignoreUnknownKeys、给所有字段默认值，并把金额声明成 Double；网关超时时偶发返回 200 的 HTML 错误页，接口声明为 JSON 实体，解析异常被统一 catch 成「数据为空」。图片接口改为 204 后，非空返回类型开始偶发失败。团队准备回滚服务端字段，但其他调用方已经按新格式接入，只能客户端先修。",
    questions: [
      {
        q: "价格变成 0 且没有异常，最直接的原因是什么？",
        options: [
          "服务端把价格改成了字符串，宽松解析与默认值把类型不匹配吞掉了",
          "OkHttp 缓存了旧价格",
          "Double 无法表示金额，必然变成 0",
          "Retrofit 不支持数字类型",
        ],
        answer: 0,
        explanation:
          "类型变化本应导致解析失败，但宽松配置与默认值把失败降级成默认值，错误因此以脏数据形式出现。金额用 Double 本身也有精度问题，但不是变成 0 的直接原因。",
      },
      {
        q: "要在兼容服务端演进的同时让契约破坏可见，最合理的组合是？",
        options: [
          "关闭所有宽松选项，任何未知字段都崩溃",
          "关键字段严格解析并拒绝默认值，错误体限长读取，按 Content-Type 分支处理，契约测试覆盖类型变化与 204",
          "把价格改成 String 后继续用默认值兜底",
          "把所有接口返回值改成 ResponseBody，由页面自行解析",
        ],
        answer: 1,
        explanation:
          "关键字段不能静默兜底，媒体类型与状态码要先校验，错误体不能假设是 JSON；契约测试把这次真实响应固化成用例。全严格或全透传都会把成本转嫁给别处。",
      },
      {
        q: "如何验证修复后既不再展示错误价格，也没有把正常请求误杀？",
        options: [
          "只看崩溃率是否下降",
          "对比默认值触发比例、解析失败率、价格空值率与灰度组下单转化",
          "统计接口平均耗时",
          "观察服务端 QPS",
        ],
        answer: 1,
        explanation:
          "默认值比例说明还有多少契约破坏被吞掉，解析失败率说明严格化的副作用，价格空值与转化说明业务是否真的恢复；崩溃率与 QPS 都看不到脏数据。",
      },
    ],
  },
  grpc: {
    title: "场景：直播间切网后，弹幕越积越多",
    scenario:
      "直播 App 的弹幕与礼物走 gRPC 双向流。用户从 Wi-Fi 走进电梯再切回 5G 后，页面仍显示「已连接」，但弹幕停了；退出重进又能恢复，于是用户反复切换页面，服务端看到同一账号同时存在多条流。代码里每个直播间仓库各自 new 一个 ManagedChannel，流调用没有 deadline 也没有空闲超时，onNext 先把消息塞进无界列表再由 UI 批量取；压测十分钟后堆内存持续上涨，偶发 OOM。产品要求「切网自动恢复、弹幕不能重复也不能无限堆积」。",
    questions: [
      {
        q: "切网后旧流悬挂、服务端流数量增多的直接原因是？",
        options: [
          "protobuf 版本不兼容",
          "旧流没有空闲超时与取消路径，切网后既不报错也不结束，新页面又不断建流",
          "服务端没有开启 TLS",
          "Metadata 太小",
        ],
        answer: 1,
        explanation:
          "切网不会立刻让旧流报错，没有超时就不会被清理；页面重建又创建新流，服务端便看到同一账号多条流。应设置空闲超时、在生命周期结束时 cancel，并限制并发流数。",
      },
      {
        q: "针对 channel 泛滥与内存上涨，最合理的组合改造是？",
        options: [
          "每个请求新建 channel，确保隔离",
          "按服务复用 channel，流设置空闲超时与取消，消息用有界缓冲并允许合并或丢弃",
          "把双向流改成一元轮询，彻底不用流",
          "把单条消息上限调到 64MiB",
        ],
        answer: 1,
        explanation:
          "channel 复用解决连接与流控失控，空闲超时与取消解决悬挂，有界缓冲解决内存；轮询牺牲实时性，调大消息上限会加重内存问题。",
      },
      {
        q: "如何验证切网恢复与弹幕积压都被真正解决？",
        options: [
          "只看页面是否显示「已连接」",
          "对比活跃流数、channel 数、消息端到端延迟 P95、内存峰值与重复消息率",
          "统计代码中 gRPC 的调用次数",
          "观察服务端 CPU 是否下降",
        ],
        answer: 1,
        explanation:
          "「已连接」只是 UI 状态；活跃流与 channel 数说明资源是否受控，延迟与内存说明积压，重复率说明续传语义是否正确。",
      },
    ],
  },
  websocket: {
    title: "场景：回前台后，消息重复又缺失",
    scenario:
      "聊天 App 在切后台十分钟后回到前台，会话里出现大段重复消息，中间又缺了几条；部分发送显示成功，对方却没收到。日志显示连接以 1006 关闭，客户端立即重连且没有带任何序号；发送端在 send 返回 false 时只打了一行 debug 日志。晚高峰服务端重启，所有客户端按固定 1 秒间隔重连，网关连接数瞬间打满，随后又集体失败。产品要求「消息不重不漏、切后台回来能续上」，同时不能把服务端打垮。",
    questions: [
      {
        q: "消息重复与缺失同时出现，最可能的根因是？",
        options: [
          "WebSocket 帧乱序",
          "重连后没有序号或续传令牌，客户端既不补拉也不去重",
          "TLS 会话恢复失败",
          "服务端没有启用压缩",
        ],
        answer: 1,
        explanation:
          "WebSocket 只保证帧有序，不保证会话级不丢不重；断线窗口内未确认的消息会丢，重连后重复下发又会重。需要序号、确认、续传与去重共同解决。",
      },
      {
        q: "要同时解决重复、缺失与 send 失败，最合理的组合是？",
        options: [
          "把重连间隔固定为 1 秒，尽快补消息",
          "消息带序号并确认，重连带最后序号或 resume token，send 返回 false 时入有界重试队列或降级",
          "把所有消息改成二进制以提升速度",
          "关闭心跳，减少断线概率",
        ],
        answer: 1,
        explanation:
          "序号与确认提供可续传的边界，resume token 让服务端知道从哪里补，客户端按 ID 去重；send false 必须显式处理，否则消息静默丢失。",
      },
      {
        q: "如何验证这次改造没有把服务端打垮，同时消息语义正确？",
        options: [
          "只看页面是否能收到新消息",
          "对比重复率、缺失率、send false 次数、重连时间分布与网关峰值连接数",
          "统计客户端代码行数",
          "观察服务端 CPU 是否下降",
        ],
        answer: 1,
        explanation:
          "重复率与缺失率验证语义，send false 次数验证背压是否被处理，重连分布与峰值连接数验证没有形成同步风暴。",
      },
    ],
  },
  sse: {
    title: "场景：行情延迟三十秒，还每十五秒断一次",
    scenario:
      "股票行情 App 用 SSE 推送自选股报价，服务端每产生一笔就写一个事件，并每十秒发一行注释心跳。上线后发现页面价格总是延迟二三十秒才跳，抓包显示事件其实成批到达；客户端日志里每隔约十五秒出现一次读超时并重连，重连后同一批报价又出现一遍，中间还缺了几笔。客户端用的是默认 OkHttp 读超时，重连时没有带 Last-Event-ID，页面也没有区分「暂无更新」与「连接已断」。运维说网关开启了 gzip 与响应缓冲，研发则在讨论要不要换成 WebSocket。",
    questions: [
      {
        q: "价格延迟二三十秒且事件成批到达，最可能的原因是什么？",
        options: [
          "服务端每三十秒才产生一次报价",
          "网关的响应缓冲与压缩把小块数据攒起来，直到缓冲区满才下发",
          "客户端解析太慢，积压了事件",
          "SSE 协议本身不支持实时推送",
        ],
        answer: 1,
        explanation:
          "代理与压缩层会缓冲响应，心跳若也被攒住就无法促使 flush；事件于是成批到达。应禁用缓冲、避免压缩，并让心跳真正写出。",
      },
      {
        q: "每隔约十五秒重连一次，最直接的原因是？",
        options: [
          "服务端主动断开",
          "客户端读超时短于心跳间隔，安静期被误判为断线",
          "Last-Event-ID 缺失",
          "gzip 解压失败",
        ],
        answer: 1,
        explanation:
          "默认读超时十秒，而心跳十秒才一次，稍有抖动就超时；加上代理缓冲，心跳可能更晚到达。应把读超时设为 0 或明显大于心跳间隔并确认心跳被 flush。",
      },
      {
        q: "要同时解决重复、缺失与延迟，最合理的组合是？",
        options: [
          "关闭 gzip、禁用代理缓冲、心跳保活、读超时放宽，并带 Last-Event-ID 续传与按 id 去重",
          "改成短轮询，彻底不用长连接",
          "每次重连都全量拉取，忽略 Last-Event-ID",
          "把 retry 设为 0，断线立即重连",
        ],
        answer: 0,
        explanation:
          "延迟来自缓冲与压缩，断线来自读超时，重复与缺失来自无续传；四项要一起修。轮询牺牲实时性，全量刷新成本高，retry 0 会放大风暴。",
      },
    ],
  },
};
