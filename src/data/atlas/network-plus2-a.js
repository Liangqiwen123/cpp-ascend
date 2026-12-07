// Native Atlas · 网络域（domainId: network）· 模块「协议与安全」· 第二批扩容 A
// 六个专题：TCP 拥塞控制、TCP keepalive、HTTP/2 流、HTTP/3 与 QUIC、TLS 1.3 握手、证书链。
// 与 network.js、network-plus.js 共用 schema：sections 只用 p / h / code / table / callout 五种块。
// 代码片段为示意，全部使用普通字符串书写，避免模板字面量。

export const NETWORK_PLUS2_A_TOPICS = [
  {
    id: "tcp-congestion",
    domainId: "network",
    module: "协议与安全",
    title: "TCP 拥塞控制：窗口增长、丢包判定与 BBR 的取舍",
    subtitle: "从 CUBIC 的三次方曲线到 BBR 的带宽估计，把吞吐抖动还原成窗口与队列的博弈。",
    minutes: 44,
    difficulty: 3,
    tags: ["TCP", "CUBIC", "BBR", "cwnd", "bufferbloat", "重传"],
    keyPoints: [
      "实际发送量取 min(cwnd, 接收窗口) 再减去在途字节；cwnd 只是上限，不代表链路被压满。",
      "CUBIC 的窗口是时间的函数，丢包后乘 0.7；移动链路的随机误码会被它当成拥塞信号。",
      "BBR 用交付带宽与最小 RTT 的乘积定窗口，靠 pacing 发送，代价是 ProbeRTT 周期性下凹与公平性争议。",
      "丢包判定已从三个重复 ACK 演进到基于时间的 RACK-TLP，但 RTO 仍是代价最大的一条路径。",
      "判断抖动要同时看 cwnd、ssthresh、RTT 与重传；只看吞吐会把 app-limited 误判成拥塞。",
    ],
    sections: [
      {
        type: "p",
        text: "同一条链路，下载速度却在 2MB/s 与 200KB/s 之间来回跳，原因常常不在信号，而在发送方的拥塞窗口。吞吐的粗略上限是窗口除以往返时间：20Mbps、RTT 60ms 的链路上要让管道吃满，需要在途约 150KB 数据，而慢启动的初始窗口在 RFC 6928 之后也只有 10 个 MSS，约 14KB。窗口从 14KB 涨到 150KB 至少要四个往返，短请求往往在斜坡上就结束了，用户感知到的「带宽没跑满」大多不是链路问题，而是窗口还没长起来。这也解释了连接池的价值：省下的不只是一个握手，还有一段已经长好的窗口。拥塞控制算法决定这条斜坡的形状，也决定遇到丢包时砍多深；客户端改不了算法，但可以判断一次抖动是链路真的拥塞，还是被算法误判。下面把 CUBIC 与 BBR 的判据摊开，再映射到可以直接读取的内核计数上。",
      },
      {
        type: "h",
        text: "窗口、BDP 与 app-limited",
      },
      {
        type: "p",
        text: "发送方真正能发多少，取拥塞窗口与接收窗口的较小值，再减去已发出未确认的字节。cwnd 由算法维护，rwnd 由接收方剩余缓冲决定，Linux 的接收缓冲会自动调节，但应用读得慢时窗口一样会缩；移动端的瓶颈常常在后者，盲目调大内核发送缓冲只会把数据堆进队列，换来更长的排队延迟而不是更高的吞吐。慢启动每收到一个 ACK 就把 cwnd 加一个 MSS，效果是每个 RTT 翻倍，直到触到 ssthresh；之后进入拥塞避免，每个 RTT 约加一个 MSS。这里有个容易被忽略的状态：app-limited。应用写不满窗口时，在途字节小于 cwnd，链路没有被压满，窗口也不会继续涨；此时看到的 cwnd 是一个上限，不是正在使用的能力。把 app-limited 误读成拥塞，优化方向就会完全跑偏，比如去调大初始窗口，而真正的问题在上传分片太小，或者写线程被别的任务挡住。验证的办法是把一次请求按可预测的节奏写出，观察在途字节是否被填满；如果填满了速度仍然不涨，再去怀疑丢包与减窗。",
      },
      {
        type: "code",
        title: "按目标速率写出，避免一次灌满发送队列",
        language: "kotlin",
        code: "// 16KB 一块、按目标速率写出：把突发摊平，减少队列溢出与尾丢包\nfun writePaced(out: OutputStream, bytes: ByteArray, targetBps: Long) {\n    val chunk = 16 * 1024\n    val startNs = System.nanoTime()\n    var written = 0\n    while (written < bytes.size) {\n        val end = minOf(written + chunk, bytes.size)\n        out.write(bytes, written, end - written)\n        out.flush()\n        written = end\n        // 按已发字节数算出「应到时刻」，超前就等，落后就追\n        val dueNs = written * 1_000_000_000L / targetBps\n        val aheadNs = dueNs - (System.nanoTime() - startNs)\n        if (aheadNs > 2_000_000L) Thread.sleep(aheadNs / 1_000_000L)\n    }\n}\n\nval socket = Socket().apply {\n    tcpNoDelay = true\n    sendBufferSize = 256 * 1024\n    connect(InetSocketAddress(host, 443), 10_000)\n}\nsocket.use { writePaced(it.getOutputStream(), payload, targetBps = 2_000_000L) }",
      },
      {
        type: "h",
        text: "CUBIC：把 ACK 计数换成时间",
      },
      {
        type: "p",
        text: "CUBIC 的窗口是时间的函数：W(t) 等于 C 乘以 t 减 K 的三次方，再加 W_max，其中 C 取 0.4，K 是从减窗点回到 W_max 所需的时间。丢包时窗口乘 0.7 而不是 Reno 的 0.5，恢复更温和。用时间而不是 ACK 计数做自变量，解决的是 RTT 公平性：Reno 每个 RTT 只加一个 MSS，RTT 越大的流单位时间涨得越慢，在同一瓶颈上与低 RTT 流竞争必然吃亏；CUBIC 的曲线与 RTT 解耦，近距离与跨洋流能拿到接近的份额。它还保留了 Reno 友好区域：当三次方曲线低于 Reno 的 AIMD 增长线时按 Reno 的方式涨，避免小窗口阶段过于激进。代价是把丢包当作拥塞的唯一信号。移动链路上的无线误码、切换瞬间的突发丢包、上行调度抖动，都会被翻译成「拥塞」，窗口乘 0.7，吞吐台阶式下跌，而链路其实还有余量。曲线形状还解释了另一个现象：接近上次的 W_max 时增长明显变慢，算法在试探那堵墙还在不在。",
      },
      {
        type: "table",
        headers: ["算法", "拥塞信号", "减窗方式", "强项", "代价"],
        rows: [
          ["Reno", "丢包", "乘 0.5", "实现简单，公平性基准", "高 RTT 涨得慢，短流吃亏"],
          ["CUBIC", "丢包", "乘 0.7", "长肥管道吞吐高，Linux 默认", "随机丢包误判，深队列下排队"],
          ["BBR", "交付带宽与最小 RTT", "不按丢包减窗", "深缓冲下高吞吐低延迟", "公平性争议，ProbeRTT 周期下凹"],
          ["DCTCP", "ECN 标记比例", "按标记比例收缩", "数据中心低队列", "需要全链路支持 ECN"],
          ["Vegas", "RTT 相对最小值的变化", "按排队延迟收缩", "小缓冲下延迟低", "对测量噪声敏感，易被反向流量干扰"],
        ],
      },
      {
        type: "h",
        text: "BBR：估计管道，而不是猜",
      },
      {
        type: "p",
        text: "BBR 不再把丢包当信号，而是持续估计两个量：交付带宽 BtlBw 与最小往返 RTprop，两者的乘积就是这条路径的 BDP，窗口围绕它设定，发送交给 pacing 按估计带宽均匀撒包，而不是一次灌一个窗口。启动阶段以约 2.9 的增益指数探测，直到带宽不再增长；Drain 把启动期堆出的队列排空；稳态在 ProbeBW 里交替使用 1.25 与 0.75 的 pacing 增益，前者试探更高带宽，后者放掉队列；每隔约十秒进入 ProbeRTT，把在途压到几个包，重新测最小 RTT，否则排队延迟会被当成路径固有延迟，窗口越估越大。这套机制在深缓冲链路上能同时拿到高吞吐与低排队，代价也很明确：ProbeRTT 期间吞吐周期性下凹，短流落在窗口里就很难看；与 CUBIC 共享瓶颈时存在抢占倾向；丢包率高的链路上它并不主动退让，后续版本才把丢包与 ECN 纳入模型。要判断哪种算法更合适，不能只看平均吞吐，而要看吞吐的下凹幅度、RTT 的分布与重传的时间分布；这些量都能从内核计数里读出来，接下来把它们对上具体字段。",
      },
      {
        type: "h",
        text: "观测：把抖动拆成可读的数字",
      },
      {
        type: "code",
        title: "在设备上读取窗口、RTT 与重传",
        language: "bash",
        code: "# 单条连接：cwnd、ssthresh、RTT、重传与未发送字节\nadb shell \"ss -tin dst 203.0.113.10:443\"\n#   cwnd:10 ssthresh:7 rtt:48.2/12.5 retrans:0/3 notsent:4096\n#   retrans 的分母是总发送段数，分子是当前重传次数\n\n# 全局重传计数：第二行 Tcp: 的数值按表头顺序排列，OutSegs 与 RetransSegs 相邻\nadb shell \"grep -A1 '^Tcp:' /proc/net/snmp\"\n\n# 当前算法与 pacing 增益，部分内核版本才有\nadb shell \"cat /proc/sys/net/ipv4/tcp_congestion_control\"\nadb shell \"sysctl net.ipv4.tcp_pacing_ss_ratio net.ipv4.tcp_pacing_ca_ratio\"\n\n# 抓包确认重传是零散分布还是集中在切换瞬间\nadb shell \"tcpdump -i any -s 96 -c 200 'tcp port 443 and tcp[tcpflags] & tcp-ack != 0'\"",
      },
      {
        type: "callout",
        tone: "warn",
        title: "别把重传率直接当成拥塞程度",
        text: "移动链路上 1% 的无线误码就能让 CUBIC 把窗口乘 0.7，而链路其实还有余量；反过来，深缓冲链路上丢包很少，排队延迟却已经几百毫秒。判断拥塞要看 cwnd 与 RTT 的联合走势：窗口在涨、RTT 也在涨，是队列在积累；窗口被砍、RTT 回落，才是真的撞上了容量。只看重传率，会把无线质量问题误诊成带宽不足；只看平均吞吐，又会把 ProbeRTT 的周期下凹当成链路不稳。两者都要放到时间轴上，与切换、调度、服务端限速的事件对齐，才有结论。排障时先固定一个变量：同一台设备、同一个服务器、同一段 payload，重复三次取分布，再换网络类型做对照，否则很难把随机抖动与算法行为分开。",
      },
    ],
    interview: [
      {
        q: "初始窗口只有 10 个 MSS，为什么很多请求的耗时像被这条斜坡决定了？",
        level: "高频",
        a: "因为短请求在窗口长起来之前就结束了。20Mbps、60ms 的链路上管道容量约 150KB，初始窗口只有 14KB，慢启动每个 RTT 翻倍，要四个往返才能填满；再叠加 DNS、TCP、TLS 的往返，用户感知的首字节时间基本由往返次数决定，而不是峰值带宽。优化方向是减少往返：连接复用、会话恢复、换用 QUIC，而不是继续堆带宽。",
      },
      {
        q: "CUBIC 的 RTT 公平性来自哪里？它真的对所有流公平吗？",
        level: "高频",
        a: "它把窗口写成时间的函数，而不是每个 RTT 加一个 MSS，因此高 RTT 流的窗口增速不再被 ACK 频率拖慢，与低 RTT 流在同一瓶颈上能拿到接近的份额。但这种公平只是相对 Reno 的改进：ACK 时钟仍受 RTT 影响，与 BBR 竞争时份额取决于队列与丢包模式，实际部署中仍会出现一条流压住另一条的情况。",
      },
      {
        q: "快速重传与 RTO 超时的代价差在哪里？",
        level: "进阶",
        a: "三个重复 ACK 触发快速重传，窗口按算法的减窗系数收缩，连接继续发送，停顿通常只有一个 RTT 量级；RTO 超时则把 cwnd 打回一个 MSS、ssthresh 减半，并按指数退避重试，可能停顿数秒。空闲超过一个 RTO 后窗口还需要重新验证，这就是切后台再回来第一屏特别慢的协议层原因之一。",
      },
      {
        q: "BBR 的 ProbeRTT 为什么必须存在，代价是什么？",
        level: "进阶",
        a: "BDP 估计的分母是路径最小 RTT。链路上长期有排队时，测到的最小 RTT 会被抬高，窗口随之估大，队列越堆越深；ProbeRTT 每隔约十秒把在途压到几个包，重新测一次真实最小值。代价是这段窗口里吞吐明显下凹，对时延敏感的短流不友好，也让它在共享瓶颈上的表现与丢包驱动的算法差异很大。",
      },
      {
        q: "线上视频卡顿，怎么判断是拥塞控制还是服务端限速？",
        level: "系统",
        a: "先看 cwnd 与 pacing rate 的走势：窗口持续上涨而吞吐不动，瓶颈就不在发送端；再看接收窗口是否被打满、重传是否集中在某个时间点。服务端限速通常表现为发送速率长时间贴着某个常数，且客户端 cwnd 远高于实际在途字节；拥塞则伴随 RTT 抬升或窗口被砍。把两端日志对齐到同一时间轴，基本能一次分清。",
      },
      {
        q: "如果让你为自研实时传输选拥塞控制，会怎么权衡？",
        level: "系统",
        a: "先判断链路丢包的性质：无线误码为主就偏向 BBR 这类不把丢包当唯一信号的算法；需要与既有流量公平共存就留在 CUBIC。再看实现位置：内核态成熟但升级慢，用户态灵活但要自己做 pacing 与重传。最后是运维，必须有可回退的开关、按网络类型分桶的指标，以及在弱网下降级到更保守策略的通道。",
      },
    ],
    quiz: [
      {
        q: "20Mbps、RTT 60ms 的链路上，BDP 大约是多少？",
        options: ["约 15KB", "约 150KB", "约 1.5MB", "约 12KB"],
        answer: 1,
        explanation:
          "20Mbps 约等于 2.5MB/s，乘以 0.06 秒约 150KB；初始窗口 14KB 只有它的十分之一，短请求来不及把管道填满。",
      },
      {
        q: "CUBIC 把丢包后的窗口乘 0.7 而不是 0.5，主要影响是？",
        options: [
          "恢复更快，但持续丢包时退让更慢",
          "不再需要 ssthresh",
          "RTT 估计更准确",
          "慢启动阶段被跳过",
        ],
        answer: 0,
        explanation:
          "减窗更温和，单次丢包后的恢复更快，但对持续拥塞的退让也更慢，容易在深队列链路上维持较高排队。",
      },
      {
        q: "cwnd 很高但发送速率上不去，最可能是哪种状态？",
        options: [
          "app-limited，应用没有把窗口填满",
          "接收窗口为 0",
          "链路发生拥塞",
          "ssthresh 被清零",
        ],
        answer: 0,
        explanation:
          "cwnd 只是上限，应用写得慢时在途字节小于窗口，链路没有被压满；此时调窗口没有意义，要查的是写线程与分片大小。",
      },
    ],
  },
  {
    id: "tcp-keepalive",
    domainId: "network",
    module: "协议与安全",
    title: "TCP keepalive 与长连接保活：两小时探测挡不住五分钟的 NAT",
    subtitle: "内核探测、NAT 老化、半开连接与 Doze：四层超时的赛跑决定一条连接的死活。",
    minutes: 40,
    difficulty: 2,
    tags: ["keepalive", "NAT", "半开连接", "心跳", "Doze", "OkHttp pingInterval"],
    keyPoints: [
      "内核 keepalive 默认空闲 7200 秒才发第一个探测，之后每 75 秒一次、共 9 次，合计两小时以上才判定对端失联。",
      "运营商 NAT 的映射老化常在 5 到 30 分钟量级，比内核探测短一个数量级，保活只能交给应用层心跳。",
      "中间设备回收表项时不发 FIN 或 RST，形成半开连接：写成功、读失败，失败要等重传超时才暴露。",
      "心跳间隔要小于链路最短超时并加抖动，连续多次失败才重建，重连用指数退避，前后台策略要分开。",
      "Doze 与后台限制会把心跳压缩进维护窗口，保活方案必须接受「后台不承诺准时」这一前提。",
    ],
    sections: [
      {
        type: "p",
        text: "一条 IM 长连接，用户切到后台十分钟再回来，第一条消息必定失败一次，第二条才成功；服务端日志里没有任何断开记录，客户端也没收到 FIN。这类问题几乎都出在四层超时的赛跑上：应用读超时、NAT 与防火墙的空闲老化、内核 keepalive、服务端 idle 超时，谁先到期，谁就按自己的方式结束连接，而多数时候它不会通知另一端。TCP keepalive 常被当成保活手段，但它默认要空闲两小时后才发第一个探测，比运营商 NAT 的映射寿命长一个数量级。真正决定长连接能不能活下来的，是应用层心跳的形状，以及客户端对半开连接的处理方式。判断方向也很简单：如果失败总是发生在空闲之后的第一条请求上，重试一次就能成功，先把嫌疑放在中间设备的空闲回收，而不是业务逻辑。",
      },
      {
        type: "h",
        text: "内核探测的真实时间线",
      },
      {
        type: "p",
        text: "Linux 的三组参数决定探测节奏：空闲 7200 秒后发第一个探测，之后每 75 秒一次，共 9 次，全部无响应才判定对端不可达，总计超过两小时。探测是一个只带 ACK 标志的空段，没有任何载荷，对端内核自动回应，应用完全感知不到。它只能证明对端的内核栈还在，不能证明目标进程还能处理请求，更不能携带业务语义。要用它，应用必须先打开 SO_KEEPALIVE，否则参数调得再对也不会发探测。另一条相关路径是 TCP_USER_TIMEOUT：它限制「已发送但未确认的数据」可以等多久，超时后连接直接报错，比 keepalive 更适合「发出去了但没回应」的场景；Android 的 Java 层没有对应 API，只能通过 JNI 或自定义 SocketFactory 设置。查证时用 ss -tno 看已建立连接上的计时器，形如 timer:(keepalive,118min,0)，那个分钟数就是距离第一次探测的剩余时间，比背参数更直观。最后要记住：探测包确实能刷新 NAT 表项，但等第一个探测发出时，表项通常早就被回收了。",
      },
      {
        type: "code",
        title: "确认设备上的探测节奏与计时器",
        language: "bash",
        code: "# 默认：7200s 空闲后才探测，间隔 75s，共 9 次\nadb shell \"cat /proc/sys/net/ipv4/tcp_keepalive_time /proc/sys/net/ipv4/tcp_keepalive_intvl /proc/sys/net/ipv4/tcp_keepalive_probes\"\n\n# 已建立连接上的 keepalive 计时器：timer:(keepalive,118min,0) 表示还要等 118 分钟\nadb shell \"ss -tno state established\"\n\n# 只在实验机上改快，用来验证判断；线上依赖它会增加无效流量\nadb shell \"su 0 sh -c 'echo 60 > /proc/sys/net/ipv4/tcp_keepalive_time'\"\n\n# 长连接空闲时的实际存活情况：看 ESTABLISHED 数量是否随时间塌陷\nadb shell \"watch -n 30 \\\"ss -tan state established | wc -l\\\"\"",
      },
      {
        type: "h",
        text: "NAT、CGNAT 与静默回收",
      },
      {
        type: "p",
        text: "运营商的 NAT 表项有寿命：UDP 常在 30 到 180 秒，TCP 已建立连接通常在 5 到 30 分钟，不同运营商差别很大，CGNAT 还会在端口耗尽时提前清理。回收表项时设备不会发 RST 或 FIN，两端的内核都以为连接还在，于是形成半开连接。半开连接的典型表现是写成功、读失败：write 只是把数据放进内核发送缓冲就返回，数据真正发出后没有 ACK，要等重传超时才暴露问题，这段时间可能是几十秒。服务端也可能先关：Nginx 的 keepalive_timeout 默认 75 秒，客户端连接池里空闲更久的连接被复用时，第一次写就会撞上对端的 FIN，表现是偶发的 broken pipe。Wi-Fi 与蜂窝切换更彻底，源地址变了，四元组失效，无论心跳多勤都救不回来，只能重建。",
      },
      {
        type: "table",
        headers: ["层", "典型超时", "维护方", "到期后的表现"],
        rows: [
          ["应用读超时", "10 到 30 秒", "客户端代码", "抛出 SocketTimeoutException"],
          ["HTTP/2 PING", "间隔 20 到 30 秒", "客户端库", "判定失效后关闭连接并重建"],
          ["NAT 映射", "UDP 30 到 180 秒，TCP 5 到 30 分钟", "运营商设备", "静默丢包，形成半开连接"],
          ["内核 keepalive", "7200 秒加 75 乘 9", "内核", "两小时后才返回超时"],
          ["服务端 idle", "60 到 75 秒", "服务端", "发 FIN，复用该连接的写失败"],
        ],
      },
      {
        type: "h",
        text: "心跳、后台与电量",
      },
      {
        type: "p",
        text: "心跳间隔要小于链路上最短的那个超时，比较保守的取值是 30 到 60 秒，并叠加一成到两成的抖动，避免整批客户端在同一秒醒来造成尖峰。心跳最好带业务语义：服务端收到后真的走一遍轻量查询再回包，这样「能收到 PONG」才等价于「进程活着」，而不是「内核还在」。判定死亡不能靠一次失败，连续两到三次超时才重建连接，重连用指数退避并把上限压在几分钟，否则弱网下会变成持续的无效重连。多通道应用应把心跳合并到一条控制连接，或者按连接分组错峰。OkHttp 的 pingInterval 只对 HTTP/2 生效，它发的是 PING 帧，超时后关闭连接，下一次请求自然重建；HTTP/1.1 与 WebSocket 需要自己在应用层做。",
      },
      {
        type: "code",
        title: "PING 帧与带抖动的业务心跳",
        language: "kotlin",
        code: "// HTTP/2 由库代发 PING 帧；h1 与 WebSocket 必须自己做\nval client = OkHttpClient.Builder()\n    .pingInterval(30, TimeUnit.SECONDS)\n    .retryOnConnectionFailure(true)\n    .build()\n\n// 业务心跳：抖动避免同时唤醒，失败后退避，连续失败才重建\nsuspend fun heartbeatLoop(send: suspend () -> Boolean) {\n    var backoffMs = 0L\n    while (currentCoroutineContext().isActive) {\n        val ok = runCatching { send() }.getOrDefault(false)\n        if (ok) {\n            backoffMs = 0L\n            delay(30_000L + Random.nextLong(0L, 6_000L))\n        } else {\n            backoffMs = if (backoffMs == 0L) 2_000L else (backoffMs * 2).coerceAtMost(300_000L)\n            delay(backoffMs)\n        }\n    }\n}",
      },
      {
        type: "p",
        text: "Doze 会把后台网络访问压缩到维护窗口里，App Standby 还会按使用频率给应用分桶，桶越冷，能联网的窗口越少。这意味着后台心跳的间隔不再由代码决定，而是由系统调度决定，任何「后台每 30 秒一次」的设计在 Doze 下都会失真。后台保活应当优先交给系统通道：高优先级的推送可以短暂唤醒，普通推送跟随维护窗口；需要确定性执行的任务用 WorkManager 声明约束，而不是自己拉起前台服务常驻。电量也要算清楚：无线从空闲进入连接状态后有一段几秒到十几秒的尾时间，心跳越频繁，设备停留在高功耗状态的时间越长，耗电与频率不是线性关系。要验证后台策略，可以先用 adb shell dumpsys deviceidle force-idle 把设备推进 Doze，再观察心跳与消息到达的时间戳，比在真机上等半小时更可控。可观测的指标是每小时唤醒次数、无线开启总时长、心跳失败率与重连次数，而不是「心跳有没有在发」。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "TCP keepalive 不是心跳",
        text: "默认两小时才探测、不携带业务语义、无法确认服务端进程存活，探测间隔又远大于 NAT 老化时间。它可以作为兜底，用来回收彻底失联的连接，但不能承担保活职责；把 tcp_keepalive_time 调到几十秒，会给设备上所有 TCP 连接增加无效流量，代价比一条应用层心跳高得多。",
      },
    ],
    interview: [
      {
        q: "为什么 tcp_keepalive_time 默认是 7200 秒，而移动端连接常常五分钟就断？",
        level: "高频",
        a: "默认值是面向服务器与有线网络的保守选择，避免为大量空闲连接制造无谓流量；移动端的断连来自运营商 NAT 或防火墙的空闲老化，它们在 5 到 30 分钟就回收表项，而且不发 FIN 或 RST。两个超时不在一个数量级上，所以内核探测等不到发出时机，连接早已在半开状态。",
      },
      {
        q: "心跳间隔应该怎么定？为什么一定要加抖动？",
        level: "高频",
        a: "先测出链路上最短的空闲超时，再取其一半左右，常见落在 30 到 60 秒；有服务端 idle 超时时要同时满足两边。加抖动是为了避免整批客户端在同一个时间点醒来，造成连接与唤醒的尖峰，尤其在大版本发布后同时启动的场景。间隔不是越小越好，越频繁的唤醒会拉长无线高功耗状态的驻留时间。",
      },
      {
        q: "半开连接下，为什么写能成功而读会失败？",
        level: "进阶",
        a: "write 只是把数据复制进内核发送缓冲就返回，此时并没有确认对端是否还在；数据发出后没有 ACK，内核按 RTO 重传，直到超过重试上限才把错误返回给应用，读操作则可能一直阻塞到超时。要缩短这段窗口，可以设置 TCP_USER_TIMEOUT 限制未确认数据的等待时间，或在应用层用心跳的往返结果判断。",
      },
      {
        q: "OkHttp 的 pingInterval 能解决什么，不能解决什么？",
        level: "进阶",
        a: "它对 HTTP/2 连接定期发送 PING 帧，如果对端在给定时间内没有回应就关闭连接，下一次请求自然重建，能有效发现半开连接。它只对 h2 生效，不影响 HTTP/1.1 与 WebSocket；它也不能替代业务幂等、重连退避与服务端侧的超时对齐，更不能保证后台在 Doze 下仍按间隔执行。",
      },
      {
        q: "设计一个跨前台与后台的长连接保活方案，你会怎么分层？",
        level: "系统",
        a: "前台按 30 秒左右心跳并保持连接，切后台后停止高频心跳，改由系统推送唤醒；需要确定性任务时用 WorkManager 声明网络约束，接受 Doze 下的延迟。重连统一走指数退避加抖动，并由连接管理器集中持有，避免各业务各自建连。指标上分别看前台心跳失败率、后台唤醒次数与消息到达延迟，而不是只看连接是否存活。",
      },
      {
        q: "线上反馈「消息偶尔延迟几分钟」，如何证明是 NAT 回收而不是服务端问题？",
        level: "系统",
        a: "先对齐时间轴：服务端是否记录了该连接的 FIN，若没有而连接仍显示 ESTABLISHED，基本可判定为半开；再看客户端心跳是否在该时段没有回应，抓包确认心跳发出后无应答。换网络、换运营商做对照，或在测试机上把 NAT 超时调到分钟级复现。若服务端日志显示消息已下发而客户端未收到，则要把排查方向转到推送通道与客户端唤醒。",
      },
    ],
    quiz: [
      {
        q: "Linux 默认参数下，从连接空闲到判定对端不可达大约需要多久？",
        options: ["约 75 秒", "约 5 分钟", "约 30 分钟", "两小时以上"],
        answer: 3,
        explanation:
          "7200 秒后才发第一个探测，之后 75 秒一次共 9 次，合计超过两小时；这也是它不能承担移动端保活的原因。",
      },
      {
        q: "服务端 idle 超时 60 秒，客户端连接池复用了空闲 90 秒的连接，最可能发生什么？",
        options: [
          "第一次写撞上对端已发的 FIN，出现 broken pipe 或连接重置",
          "连接被 NAT 自动续期",
          "心跳会把连接救活",
          "请求被自动重放到新连接",
        ],
        answer: 0,
        explanation:
          "服务端已经关闭并发出 FIN，客户端内核收到后连接进入半关闭；复用该连接写入会立即失败，需要重试或在使用前做健康检查。",
      },
      {
        q: "给心跳加随机抖动的主要目的是？",
        options: [
          "避免大量客户端在同一时刻唤醒形成尖峰",
          "提高心跳的加密强度",
          "降低单次心跳的耗电",
          "绕过 NAT 的端口限制",
        ],
        answer: 0,
        explanation:
          "抖动把唤醒打散，降低同时重连与同时唤醒造成的服务端与无线侧压力；它不改变单次心跳的成本，也不影响 NAT 行为。",
      },
    ],
  },
  {
    id: "http2-stream",
    domainId: "network",
    module: "协议与安全",
    title: "HTTP/2 流：多路复用、流控与连接级队头阻塞",
    subtitle: "一条连接上的并发不是免费的：流 ID、两级窗口、SETTINGS 与 GOAWAY 共同决定吞吐。",
    minutes: 42,
    difficulty: 3,
    tags: ["HTTP/2", "多路复用", "流控", "HPACK", "GOAWAY", "队头阻塞"],
    keyPoints: [
      "一条连接上并行多条流，帧交错发送，请求级的排队消失了，但 TCP 字节流的队头阻塞仍在。",
      "流控分连接与流两级，初始窗口都是 65535 字节；只发 SETTINGS 不够，消费后必须补 WINDOW_UPDATE。",
      "SETTINGS_MAX_CONCURRENT_STREAMS 限制并发流数，超出部分在客户端排队，表现为连接空闲而请求在等。",
      "HPACK 的动态表是连接级状态，连接绑定、代理隔离与头部大小协商都由此而来。",
      "GOAWAY 之后 last-stream-id 以上的流可以安全重试，REFUSED_STREAM 也表示未被处理，幂等性决定能不能重放。",
    ],
    sections: [
      {
        type: "p",
        text: "HTTP/1.1 时代，一个域名开六条连接，每条各跑一个请求，队头阻塞停在应用层：前一个响应没回来，后面的请求就发不出去。HTTP/2 把这件事挪进了协议内部：一条连接上可以同时存在多条流，帧按流交错发送，一个慢响应不再挡住后面的请求。收益是实打实的，省掉重复握手，复用同一份拥塞窗口，头部压缩后还能再省一层。代价是共享：所有流共用一条 TCP 连接，共享它的窗口、它的丢包、它的 GOAWAY。移动端常见的「并发六个请求很快、第七个开始排队」「一次丢包所有请求一起卡」，都是共享带来的副作用。理解 HTTP/2 的关键不是记住帧类型，而是分清哪些状态属于连接、哪些属于流：连接级的参数一旦谈崩，所有流一起失败；流级的错误则可以被单独取消，不影响邻居。",
      },
      {
        type: "h",
        text: "帧、流与状态机",
      },
      {
        type: "p",
        text: "每个帧有一个 9 字节的头部：24 位长度、8 位类型、8 位标志、31 位流标识符。流标识符由客户端发奇数、服务端发偶数，0 号流专用于连接级控制。常用的帧不多：HEADERS 与 CONTINUATION 承载头部，DATA 承载正文，SETTINGS 协商参数，WINDOW_UPDATE 补窗口，RST_STREAM 终止单条流，GOAWAY 关闭连接，PING 探测对端。流有明确的状态机，从 idle 到 open，再到 half-closed 与 closed；END_STREAM 表示本方向不再发数据，RST_STREAM 表示异常终止。这里要区分两类错误：流级错误只影响一条流，连接级错误会让整条连接不可用。前者可以用 REFUSED_STREAM 表示「我没处理，你可以重试」，后者只能等连接重建。这也是为什么排障时要先问一句「是一条请求失败，还是整屏都失败」，答案直接决定下一步该看流还是看连接。",
      },
      {
        type: "h",
        text: "两级流控与窗口饥饿",
      },
      {
        type: "p",
        text: "HTTP/2 的流控是两级的：连接一个窗口，每条流一个窗口，初始值都是 65535 字节。SETTINGS 里的 INITIAL_WINDOW_SIZE 只改流窗口，连接窗口必须靠 WINDOW_UPDATE 调整，这一点经常被写错。接收方每消费一段数据就要补一个 WINDOW_UPDATE，否则发送方发到窗口上限就会停下。客户端最常见的错误是没有读 body 就丢弃响应，接收缓冲一直被占用，窗口补不回去，服务端停发，同一条连接上后面的请求也跟着变慢——看起来像网络卡住，其实是自己的消费速度问题。OkHttp 会把连接级窗口调大，但流窗口仍受协商值限制，遇到大响应加慢消费的组合，依然可能撞上窗口。正确做法是及时读取或关闭响应体，需要边下边处理时用流式读取，而不是先攒在内存里。",
      },
      {
        type: "table",
        headers: ["现象", "帧层原因", "处理方向"],
        rows: [
          ["请求排队但不发帧", "并发流达到 SETTINGS 上限", "提高服务端上限，或降低客户端并发"],
          ["连接空闲但响应很慢", "流控窗口为 0，接收方没补窗口", "及时消费 body，检查响应体是否被丢弃"],
          ["单条请求失败，其余正常", "收到 RST_STREAM", "只重试该流，确认是否被主动取消"],
          ["整条连接报错", "GOAWAY 或连接级错误", "重建连接，按幂等性决定是否重试"],
          ["所有流同时卡顿并伴随重传", "TCP 丢包造成连接级队头阻塞", "换 h3，或拆分连接降低单点依赖"],
        ],
      },
      {
        type: "h",
        text: "HPACK 与连接级状态",
      },
      {
        type: "p",
        text: "HTTP/2 的头部压缩用 HPACK，原理是静态表加动态表：静态表固定 61 项常见头，动态表在连接内逐条累积，后续请求用索引引用，头部越重复压缩比越高。动态表是连接级状态，这让 HTTP/2 无法像 HTTP/1.1 那样随时切换连接，代理也必须为每条客户端连接维护独立的表。表大小由 SETTINGS_HEADER_TABLE_SIZE 协商，调小会降低压缩率，调大会增加内存。有状态压缩还带来一类侧信道风险：攻击者通过观察密文长度推断动态表内容，所以敏感信息不应放在可被攻击者影响的自定义头里。另一个实践问题是 Cookie 膨胀，多个大 Cookie 会把头部推到几 KB，压缩后的收益被抵消，还会挤占流控窗口。头部的体积不算进正文流控，但它占用帧长度与连接带宽，超大头部同样会让首字节变慢。",
      },
      {
        type: "h",
        text: "连接管理：并发、GOAWAY 与重试",
      },
      {
        type: "p",
        text: "服务端通过 SETTINGS_MAX_CONCURRENT_STREAMS 声明并发上限，客户端库在此基础上再做一层排队。OkHttp 的 Dispatcher 默认 maxRequestsPerHost 是 5，往往比协议允许的并发更早成为瓶颈：连接明明能跑二十条流，客户端只放出去五条。服务端滚动发布时会发 GOAWAY 并带上 last-stream-id，编号大于它的流没有被处理，可以安全地在新连接上重试；小于等于它的流可能已经执行，重试必须考虑幂等。REFUSED_STREAM 同理，它明确表示未处理。把这些规则和连接池的健康检查配合起来，才能做到发布期间不掉请求。可观测的指标是每连接同时在飞的流数、连接复用率、排队时间与 GOAWAY 频率，单看 QPS 看不出问题，因为排队与复用都发生在请求完成之前。抓包时可以用 nghttp 的详细输出核对 SETTINGS 与 GOAWAY 的实际取值，确认客户端与服务端对并发上限的理解是否一致。",
      },
      {
        type: "code",
        title: "看清排队发生在哪一层",
        language: "kotlin",
        code: "// 并发上限分两层：Dispatcher 的排队与 h2 的最大并发流\nval dispatcher = Dispatcher().apply {\n    maxRequests = 64        // 进程内总并发\n    maxRequestsPerHost = 8  // 单 host 在飞数量，默认 5，常比协议上限更早成为瓶颈\n}\n\nval client = OkHttpClient.Builder()\n    .dispatcher(dispatcher)\n    .connectionPool(ConnectionPool(4, 5, TimeUnit.MINUTES))\n    .build()\n\nval enqueuedAt = System.nanoTime()\nclient.newCall(request).enqueue(object : Callback {\n    override fun onResponse(call: Call, response: Response) {\n        response.use { r ->\n            val waitedMs = (System.nanoTime() - enqueuedAt) / 1_000_000\n            // h2 下这段耗时包含排队、流控等待与网络时间，不能一律算作 RTT\n            Log.d(\"net\", r.protocol + \" \" + waitedMs + \"ms \" + call.request().url)\n            r.body?.string()\n        }\n    }\n\n    override fun onFailure(call: Call, e: IOException) {\n        Log.w(\"net\", \"failed: \" + e.message)\n    }\n})",
      },
      {
        type: "callout",
        tone: "danger",
        title: "多路复用会放大故障，而不是消除故障",
        text: "所有请求共用一条 TCP 连接，就意味着共用它的重传、它的拥塞窗口、它的 GOAWAY。弱网下一次丢包能让整屏请求一起卡住，服务端一次优雅关闭能让所有在飞请求同时失败。把关键请求分散到不同域名或不同连接、给足幂等与重试、对 h2 的连接状态做健康检查，比单纯调大并发数更有用。",
      },
    ],
    interview: [
      {
        q: "HTTP/2 消除了哪种队头阻塞，又没有消除哪种？",
        level: "高频",
        a: "它消除了应用层的请求级队头阻塞：多条流交错发送，慢响应不再堵住后面的请求。但底层仍是 TCP 字节流，一个包丢失会让后续所有字节在内核里等待重传，同连接上的所有流一起停住，这就是传输层队头阻塞。要绕开它只能换传输，例如基于 UDP 的 QUIC。",
      },
      {
        q: "流控窗口为 0 时会发生什么？为什么「不读响应体」会影响同连接的其他请求？",
        level: "高频",
        a: "发送方在窗口用尽后必须停发，直到收到 WINDOW_UPDATE。接收方只有在应用消费数据后才会补窗口，所以不读 body 会让该流窗口长期为 0，同连接上的连接级窗口也会被拖住，其他流跟着变慢。表现为连接没断、CPU 不高，但请求迟迟不返回。",
      },
      {
        q: "为什么 HPACK 必须是有状态的？代价是什么？",
        level: "进阶",
        a: "动态表让重复头部只需一个索引，压缩率远高于每次重传完整头部；状态必须按连接维护，因此连接不能随意迁移，代理要为每条连接保留独立表，内存随连接数增长。有状态压缩还会带来长度侧信道与头部膨胀问题，敏感头与超大 Cookie 都要单独处理。",
      },
      {
        q: "收到 GOAWAY 之后，哪些请求可以安全重试？",
        level: "进阶",
        a: "流编号大于 last-stream-id 的请求服务端明确没有处理，可以安全重试；编号小于等于它的请求可能已经开始执行，只能按幂等性决定。收到 REFUSED_STREAM 也表示未处理，可立即重试。重试时要换新连接，并注意不要在服务端仍在排空时继续压入新流。",
      },
      {
        q: "线上 h2 的 P99 抖动明显高于 h1，可能的原因有哪些？",
        level: "系统",
        a: "先看连接复用率与单连接并发流数：一条连接扛了过多请求，任何一次丢包都会放大成全站抖动。再看流控是否饥饿、服务端是否频繁发 GOAWAY、客户端 Dispatcher 是否在排队。还要排除服务端单实例的连接数上限与负载均衡的长连接倾斜，这些在 h1 时代被多条连接摊平，在 h2 下会集中暴露。",
      },
      {
        q: "移动端应该给一个域名开几条 h2 连接？",
        level: "系统",
        a: "通常一条就够，握手与拥塞窗口的复用价值最大；但在弱网或对延迟极敏感的场景，可以按业务拆成两条，用小规模多连接换取丢包隔离。拆得越多，握手与慢启动的代价越高，服务端连接数也越难控。更好的方向是评估 h3，让丢包只影响单条流，而不是靠堆连接解决。",
      },
    ],
    quiz: [
      {
        q: "HTTP/2 中客户端发起的流标识符是？",
        options: ["偶数", "奇数", "任意整数", "固定为 0"],
        answer: 1,
        explanation:
          "客户端使用奇数流 ID，服务端使用偶数，0 号流保留给连接级控制帧，这样两端不会抢用同一个编号。",
      },
      {
        q: "只调整 SETTINGS 的 INITIAL_WINDOW_SIZE，会改变哪个窗口？",
        options: ["仅流窗口", "仅连接窗口", "两者同时改变", "都不改变，只影响优先级"],
        answer: 0,
        explanation:
          "该参数只作用于每条流的初始窗口，连接级窗口必须通过 WINDOW_UPDATE 单独扩大，这是实现里最常见的误解之一。",
      },
      {
        q: "服务端发 GOAWAY 且 last-stream-id 为 100，客户端有一条编号 120 的流未完成，正确处理是？",
        options: [
          "在新连接上安全重试",
          "视为已执行，不能重试",
          "立即断开且不重试",
          "等待服务端主动重发",
        ],
        answer: 0,
        explanation:
          "编号大于 last-stream-id 的流服务端没有处理，可以安全重试；编号小于等于它的流可能已执行，需按幂等性判断。",
      },
    ],
  },
  {
    id: "http3-quic",
    domainId: "network",
    module: "协议与安全",
    title: "HTTP/3 与 QUIC：把可靠性搬进用户态的代价",
    subtitle: "1-RTT 建连、连接迁移与流级重传，换来的是 UDP 封锁、CPU 开销与 0-RTT 的重放风险。",
    minutes: 44,
    difficulty: 3,
    tags: ["HTTP/3", "QUIC", "0-RTT", "QPACK", "Alt-Svc", "连接迁移"],
    keyPoints: [
      "QUIC 把 TLS 1.3 嵌进传输握手，首次 1-RTT、恢复 0-RTT，省掉 TCP 与 TLS 的串行往返。",
      "每个流独立排序与重传，一个包丢失只阻塞它所属的流，不再阻塞整条连接。",
      "连接由 Connection ID 标识而非四元组，切网后可迁移，但新路径必须重新验证并重建拥塞状态。",
      "QPACK 把动态表更新放到单向流上，避免全局阻塞，代价是头部解码依赖乱序到达。",
      "部署的真正门槛是 UDP 443 被封锁或限速，客户端必须有快速回退与失败记忆，否则首屏会多等数秒。",
    ],
    sections: [
      {
        type: "p",
        text: "在移动端，HTTP/3 的卖点从来不是「更快」这一句口号，而是三件具体的事：建连少一个往返、切换网络不断流、丢一个包不至于让整屏请求一起卡。它的代价同样具体：用户态协议栈拿不到内核与网卡的卸载能力，CPU 更高；UDP 在部分企业网与运营商网络里被封锁或限速；加密之后抓包几乎看不到内容，排障要靠 qlog 与服务端指标。所以引入 h3 不是一次协议升级，而是一次容量与可观测性的再平衡：要能承受一部分用户回退到 h2，要能区分「h3 变慢」与「h3 根本连不上」，还要能在灰度里随时关掉。一个常见的误判是把 h3 的收益全算在建连上：对已经复用连接的长连接业务，省下的握手本来就不多，真正的提升来自弱网下的丢包隔离与切网不断流；反过来，对大量短请求、又恰好落在高 RTT 链路上的场景，一个往返就是几百毫秒。所以评估的第一步不是看协议版本，而是数清楚一次会话里有几次建连、几次切网。",
      },
      {
        type: "h",
        text: "握手：把两层合成一层",
      },
      {
        type: "p",
        text: "TCP 加 TLS 1.3 的首次建连需要两个往返：先三次握手，再在连接上跑 TLS；如果 TLS 1.2，还要再多一个。QUIC 把加密握手直接放进传输握手，第一个 Initial 包里就带 ClientHello，服务端一个来回即可完成密钥协商并开始发送应用数据，首次 1-RTT。恢复会话时用预共享密钥，客户端可以在握手中继续之前就带 0-RTT 数据。Initial 包用固定盐派生的密钥保护，让中间设备仍能读取少量头部信息；服务端可以用 Retry 包携带令牌，要求客户端证明地址可达，同时把放大倍数控制在三倍以内。0-RTT 不是免费的：它复用的早期密钥可以被重放，服务端必须靠一次性票据或时间窗做去重，而且只能用于幂等操作。传输参数也通过 TLS 扩展交换，包括初始流控窗口、最大并发流数、最大 UDP 载荷与空闲超时，ALPN 则固定协商为 h3，任何一项对不上都会回退。",
      },
      {
        type: "code",
        title: "确认服务端是否真的在提供 h3",
        language: "bash",
        code: "# Alt-Svc 是 h3 的主要发现方式，ma 是缓存时长（秒）\ncurl -sI https://api.example.com/health | grep -i alt-svc\n#   alt-svc: h3=\":443\"; ma=86400\n\n# 需要带 HTTP/3 支持的 curl；输出的 3 表示真的走了 h3\ncurl -s -o /dev/null -w '%{http_version} %{time_appconnect} %{time_starttransfer}\\n' --http3 https://api.example.com/health\n\n# 用 UDP 抓包确认握手与包号空间，加密内容不可读\nadb shell \"tcpdump -i any -n -s 80 'udp port 443'\"\n\n# 关掉 UDP 做回退验证：首屏时间不应超过 h2 基线太多\nadb shell \"su 0 iptables -A OUTPUT -p udp --dport 443 -j DROP\"",
      },
      {
        type: "h",
        text: "流、丢包与队头阻塞的真实边界",
      },
      {
        type: "p",
        text: "QUIC 的流是独立的字节序列，每个流有自己的偏移与重传，一个包丢了只会卡住它携带的那些流，其他流继续推进。为了做到这一点，QUIC 用包号而不是字节偏移来确认，ACK 帧可以精确指出收到哪些包，重传的是帧而不是原始包；丢包检测靠包号与时间，超时用 PTO。但「没有队头阻塞」是有边界的：连接级流控仍然让所有流共享一个窗口，接收方不消费就会全局变慢；QPACK 的动态表更新走单向流，若某条流的头部引用了尚未到达的动态表项，它仍要等；单条流内部当然保持有序。换句话说，h3 把阻塞从「整条连接」缩小到「单条流」，没有消灭阻塞。拥塞控制也依然存在，只是从内核搬到了用户态，算法与参数都要重新调，用户态实现拿不到内核的 pacing 与聚合优化，突发更容易打满队列。另外，QUIC 为不同加密层级维护独立的包号空间，握手包与数据包各自编号，ACK 只能在同一空间内确认；对无法识别的 Connection ID，服务端可以回一个无状态重置包，让客户端尽快放弃这条连接。",
      },
      {
        type: "table",
        headers: ["对比项", "HTTP/2 over TCP", "HTTP/3 over QUIC"],
        rows: [
          ["首次建连", "TCP 握手加 TLS，约 2 个往返", "传输与加密合并，约 1 个往返"],
          ["会话恢复", "TLS 票据，仍需 1 个往返", "可 0-RTT 发送数据，但有重放风险"],
          ["丢包影响", "整条连接的所有流一起等", "只阻塞相关流"],
          ["连接标识", "四元组，切网即断", "Connection ID，可迁移"],
          ["CPU 成本", "内核与网卡卸载", "用户态加解密，开销更高"],
          ["可观测性", "抓包工具成熟", "内容加密，依赖 qlog 与服务端"],
        ],
      },
      {
        type: "h",
        text: "迁移、回退与运维",
      },
      {
        type: "p",
        text: "连接迁移靠 Connection ID：客户端换网后源地址变了，只要仍用同一个 CID，服务端就能把包归到原连接。但迁移不是无损的：新路径要做 PATH_CHALLENGE 验证，要重新做路径 MTU 发现，还要把拥塞窗口按新路径的容量重建，否则旧窗口会在更窄的链路上制造突发丢包。这套机制也解释了为什么切网瞬间常有几百毫秒的速率下滑。部署侧更麻烦的是回退：企业网与部分运营商直接丢弃 UDP 443，客户端看到的是「包发出去了但没有任何回应」，只能靠超时判断，若没有失败记忆，每次冷启动都要重新等一遍。成熟实现会维护一个坏 QUIC 名单并指数退避，同时优先用 Alt-Svc 或 HTTPS 类型的 DNS 记录发现端点，且只在确认可用后才提升 h3 流量占比。运维上还要盯两类指标：一类是协议本身的，比如 0-RTT 接受率、迁移次数、PTO 次数；另一类是业务侧的，比如首字节时间的分位数与失败原因分布。把 h3 的比例从百分之五提到百分之五十，如果没有按网络类型分开看，很容易把「某运营商 UDP 限速」误判成「服务端变慢」。",
      },
      {
        type: "code",
        title: "在客户端打开 QUIC 并保留回退",
        language: "kotlin",
        code: "// Cronet 的 QUIC 需要显式开启；h3 是否生效仍取决于服务端 Alt-Svc\nval engine = CronetEngine.Builder(context)\n    .enableQuic(true)\n    .addQuicHint(\"api.example.com\", 443, 443)\n    .enableHttp2(true)\n    .build()\n\nval request = engine.newUrlRequestBuilder(\n    \"https://api.example.com/feed\",\n    object : UrlRequest.Callback() {\n        override fun onSucceeded(request: UrlRequest, info: UrlResponseInfo) {\n            // 真正协商到的协议在这里，不要在配置里假设\n            Log.d(\"net\", info.negotiatedProtocol + \" \" + info.httpStatusCode)\n        }\n\n        override fun onFailed(request: UrlRequest, info: UrlResponseInfo?, error: UrlRequestException) {\n            // UDP 被封时通常表现为超时，需要快速回退而不是无限重试\n            Log.w(\"net\", \"h3 attempt failed: \" + error.message)\n        }\n    },\n    executor,\n).build()\nrequest.start()",
      },
      {
        type: "callout",
        tone: "warn",
        title: "0-RTT 不是免费的首包",
        text: "早期数据可以被重放，服务端必须做去重；它只能用于幂等请求，且在多机房部署时票据要共享，否则恢复率会掉。很多团队最终选择关掉 0-RTT，用稳定的 1-RTT 换可预测性。评估时把「省下的一个往返」与「重放防护的复杂度、被拒后的重试成本」放在一起算，而不是只看握手时间。",
      },
    ],
    interview: [
      {
        q: "HTTP/3 为什么能把首次建连压到一个往返？",
        level: "高频",
        a: "因为它把传输握手与 TLS 1.3 合并：客户端第一个 Initial 包里就带 ClientHello 与密钥共享，服务端在同一个往返内完成参数协商、证书与 Finished，随后即可发送应用数据。TCP 加 TLS 是串行的两层握手，先建立可靠字节流，再在流上协商加密，天然多一个往返。",
      },
      {
        q: "QUIC 真的没有队头阻塞了吗？",
        level: "高频",
        a: "流级没有：一个包丢失只阻塞它承载的流，其他流继续。但连接级流控、QPACK 动态表依赖以及单流内部的有序性仍然存在，接收方不消费数据同样会让全局变慢。准确说法是把阻塞范围从整条连接缩小到单条流。",
      },
      {
        q: "连接迁移为什么需要路径验证？",
        level: "进阶",
        a: "新地址可能是伪造的，直接按新地址大量发送会被用于放大攻击；同时新路径的容量、MTU 与 RTT 都未知。路径验证让客户端证明自己确实能收到该地址的包，验证通过后才迁移状态，并重置拥塞窗口、重新做 MTU 发现，避免用旧路径的窗口压垮新路径。",
      },
      {
        q: "0-RTT 的风险与限制分别是什么？",
        level: "进阶",
        a: "风险是可重放：攻击者可以复制早期数据重复发送，服务端必须用一次性票据或时间窗去重。限制是只能承载幂等请求，且受服务端声明的最大早期数据量约束；票据在多实例间不共享时恢复率会下降，跨机房部署还要考虑票据密钥的同步成本。",
      },
      {
        q: "如何判断线上 h3 灰度是否值得继续？",
        level: "系统",
        a: "按网络类型与地域分桶，对比首字节时间、请求成功率、回退率、CPU 与耗电，以及与 h2 基线的差值。特别要看回退路径的表现：UDP 被封锁的用户是否在超时后快速落到 h2。若 h3 只在弱网有小幅收益，而回退与运维成本很高，就应该缩小范围而不是全量。",
      },
      {
        q: "h3 的可观测性该怎么补？",
        level: "系统",
        a: "客户端记录协商结果、握手耗时、0-RTT 是否被接受、回退原因与连接迁移次数；服务端按协议版本拆分指标，并对丢包与 PTO 做统计。必要时在灰度环境开启 qlog 采集包级事件，生产环境谨慎处理密钥日志，避免把用户流量暴露在日志系统里。",
      },
    ],
    quiz: [
      {
        q: "QUIC 首次建连相比 TCP 加 TLS 1.3，省掉的是？",
        options: [
          "一次传输层与加密层的串行往返",
          "证书校验",
          "拥塞控制",
          "DNS 解析",
        ],
        answer: 0,
        explanation:
          "两者被合并进同一个往返，客户端第一个包就携带 TLS 的 ClientHello，因此省下的是串行的那一层握手，而不是校验或拥塞控制。",
      },
      {
        q: "连接迁移后必须重新做的一件事是？",
        options: [
          "重建拥塞窗口并重新做路径 MTU 发现",
          "重新申请证书",
          "更换 Connection ID 为固定值",
          "回退到 TCP",
        ],
        answer: 0,
        explanation:
          "旧窗口是对旧路径的估计，新路径容量未知，直接沿用会造成突发丢包；路径验证与 MTU 发现也必须在新路径上重做。",
      },
      {
        q: "企业网丢弃 UDP 443 时，客户端的典型表现是？",
        options: [
          "包发出后没有回应，只能靠超时判断并回退",
          "立即收到 ICMP 不可达并秒回退",
          "自动切换到 TCP 上的 QUIC",
          "TLS 握手失败并报证书错误",
        ],
        answer: 0,
        explanation:
          "静默丢弃不会产生任何响应，客户端只能等超时；这也是为什么需要失败记忆与快速回退，否则每次冷启动都要重新等一遍。",
      },
    ],
  },
  {
    id: "tls-handshake",
    domainId: "network",
    module: "协议与安全",
    title: "TLS 1.3 握手：一次往返里发生了什么",
    subtitle: "key_share、HelloRetryRequest 与 PSK 恢复：把加密协商拆成可验证的几步。",
    minutes: 42,
    difficulty: 3,
    tags: ["TLS 1.3", "握手", "HKDF", "0-RTT", "会话恢复", "SNI"],
    keyPoints: [
      "TLS 1.3 把密钥交换与身份认证压进一个往返：ClientHello 带 key_share，服务端一个 flight 就能完成并开始发数据。",
      "密钥由 HKDF 分层派生（early、handshake、master），每层都绑定握手转录哈希，任何字段被改都会在 Finished 处暴露。",
      "HelloRetryRequest 表示客户端猜错了群，代价是多一个往返，且只能发生一次，服务端用它伪装成 ServerHello。",
      "会话恢复靠 PSK 票据，省掉证书与密钥交换；0-RTT 复用早期密钥，因此可以被重放，只能承载幂等请求。",
      "移动端握手慢往往不是算法慢，而是 DNS、TCP、证书链传输与签名算法的组合；测量要落在 secureConnect 区间。",
    ],
    sections: [
      {
        type: "p",
        text: "一次 HTTPS 请求的时间可以拆成四段：DNS、TCP、TLS、首字节。TLS 1.3 把中间那段压到一个往返，理论上比 1.2 少一半，但真机上的握手仍然经常超过三百毫秒。原因往往不在加密算法本身，而在链路上：跨地域的 RTT 决定了下限，证书链的体积决定了多传几个包，RSA 签名比 ECDSA 多花时间，会话恢复没命中就退化成全握手。把这些因素分开，才知道该优化哪里。握手还有一个特点：它的失败模式很少给出直接原因，客户端拿到的往往只是一句 handshake_failure 或握手超时，真正的分歧藏在参数协商与证书链里。还有一个容易被忽略的事实：TLS 1.3 的支持面由系统 TLS 库决定，而不是应用代码，Android 10 之后才默认启用，旧设备上即使库版本够，也可能因为系统策略停在 1.2。",
      },
      {
        type: "h",
        text: "一个往返里的五条消息",
      },
      {
        type: "p",
        text: "TLS 1.3 的完整握手只有两个 flight。客户端发 ClientHello，里面带协议版本、随机数、SNI、ALPN、支持的曲线与签名算法，以及最重要的 key_share——它已经算好了自己的临时公钥。服务端回 ServerHello 选定曲线与套件，随后在同一个 flight 里发 EncryptedExtensions、Certificate、CertificateVerify 与 Finished，客户端校验后发自己的 Finished，握手结束，应用数据立刻可以发送。密钥不是一步到位的，而是用 HKDF 分层派生：early secret 来自 PSK 或全零，handshake secret 混入 ECDHE 的结果，master secret 再混入转录哈希。每一层的 Finished 都在校验转录哈希，所以中间人哪怕只改一个扩展，握手也会在最后一刻失败。CertificateVerify 用证书私钥对转录哈希签名，客户端用证书公钥验证，这一步同时证明了「持有私钥」与「参与的就是这次握手」；服务端在握手中还会发送兼容用的 ChangeCipherSpec，只为照顾中间设备，协议本身已不再使用它。",
      },
      {
        type: "h",
        text: "HelloRetryRequest 与参数协商",
      },
      {
        type: "p",
        text: "ClientHello 里的 key_share 是猜测：客户端只能带有限几组公钥，通常优先 X25519。如果服务端只接受另一条曲线，它会回一个 HelloRetryRequest，让客户端换一组 key_share 重发 ClientHello，握手因此多出一个往返。这个包的外观是 ServerHello，但随机数是固定常量，客户端据此识别。协议限制一次握手只能有一次 HRR，服务端还可以在 HRR 里附带 cookie，要求客户端证明地址可达，抵御放大攻击。比 HRR 更糟的是签名算法不匹配：客户端只声明了 RSA-PSS，服务端只有 RSA PKCS1 的证书，协商直接失败，没有任何补救。这类问题的排查只能靠抓握手包或服务端日志看实际协商结果。曲线与套件的支持面还随系统 TLS 库版本变化，同一份客户端代码在不同机型上可能给出完全不同的 ClientHello，这就是「只有某批设备连不上」的常见来源，也是灰度时最该按机型与系统版本分桶的原因。",
      },
      {
        type: "table",
        headers: ["现象", "所在层", "典型原因"],
        rows: [
          ["secureConnect 超过 300ms", "TLS", "证书链过大、RSA 签名、跨地域 RTT"],
          ["handshake_failure", "参数协商", "曲线或套件不匹配、旧 TLS 库"],
          ["握手成功但多一个往返", "参数协商", "key_share 群不被接受，触发 HRR"],
          ["恢复率明显偏低", "会话", "票据未下发、未缓存、多实例不共享密钥"],
          ["首个请求慢、复用后正常", "连接", "每次都全握手，连接池没有真正复用"],
          ["握手很快但首字节很慢", "应用", "握手后还要等服务端处理或传大头部"],
        ],
      },
      {
        type: "h",
        text: "会话恢复、0-RTT 与测量",
      },
      {
        type: "p",
        text: "全握手要传证书、做签名校验，成本不小，所以真实流量里大部分连接走恢复：服务端在握手后发 NewSessionTicket，客户端下次在 ClientHello 里带上 PSK 标识，双方用票据派生的密钥直接进入应用数据。恢复有纯 PSK 与 PSK 加 ECDHE 两种模式，前者没有前向保密，后者更常见但要多算一次密钥交换。票据有生命周期，服务端多实例部署时必须共享票据密钥，否则用户每次落到新实例都会退化成全握手，指标上表现为握手耗时呈双峰。0-RTT 更激进：客户端在第一个包里就带应用数据，代价是这段数据可被重放，服务端必须去重，业务也只能放幂等请求。恢复失败通常是静默的，客户端不会报错，只是慢了一点，所以必须靠打点发现。恢复命中率、握手耗时分布、HRR 比例与套件分布，是四个最值得长期盯住的指标；它们不需要抓包，也不会泄露用户内容，却足以解释大部分握手相关的线上问题。",
      },
      {
        type: "code",
        title: "把握手耗时从总耗时里拆出来",
        language: "kotlin",
        code: "// 只测 TLS 区间：secureConnectStart 到 secureConnectEnd\nval client = OkHttpClient.Builder()\n    .eventListener(object : EventListener() {\n        private var tlsStartNs = 0L\n\n        override fun secureConnectStart(call: Call) {\n            tlsStartNs = System.nanoTime()\n        }\n\n        override fun secureConnectEnd(call: Call, handshake: Handshake?) {\n            val costMs = (System.nanoTime() - tlsStartNs) / 1_000_000\n            // 恢复命中时 tlsVersion 相同但耗时会明显更低，可与全握手区分\n            Log.d(\"tls\", \"handshake \" + costMs + \"ms \" + handshake?.tlsVersion + \" \" + handshake?.cipherSuite)\n        }\n    })\n    .connectionSpecs(listOf(ConnectionSpec.MODERN_TLS))\n    .build()\n\n// 对比实验：连续两次请求，第二次应命中连接复用或会话恢复\nrepeat(2) { index ->\n    val started = System.nanoTime()\n    client.newCall(Request.Builder().url(\"https://api.example.com/ping\").build()).execute().use { }\n    Log.d(\"tls\", \"call \" + index + \" total \" + (System.nanoTime() - started) / 1_000_000 + \"ms\")\n}",
      },
      {
        type: "p",
        text: "握手还和证书链耦合。Certificate 消息要传整条链，链越长、证书越大，占用的字节越多，在高 RTT 链路上多几个包就是几十毫秒；证书压缩可以把这部分压下来，但需要两端都支持。OCSP stapling 让服务端把吊销状态随证书一起下发，省掉客户端单独查询；不 stapling 时，移动端多数实现干脆跳过在线检查，等于把风险留给短有效期。TLS 1.3 之后 SNI 仍然明文可见，中间设备据此做分流或审查，想藏住目标域名要靠 ECH。真机上测握手，最好按网络类型与是否恢复分组，取分位数而不是平均值，否则一次缓存命中就能把结论带偏。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "TLS 1.3 不等于更快",
        text: "省下的往返可能被 HRR、证书链传输、票据不共享带来的全握手吃掉。上线前先测恢复命中率与握手耗时分布，再看是否真的少了一个 RTT；如果服务端是多实例且票据密钥不共享，用户感知到的可能比 TLS 1.2 还慢。先把恢复命中率修到合理区间，再谈协议版本带来的收益，顺序反了就会得到「升级后没变化」的结论。",
      },
    ],
    interview: [
      {
        q: "TLS 1.3 为什么只需要一个往返？",
        level: "高频",
        a: "客户端在 ClientHello 里就带上 key_share，服务端拿到公钥后可以立即算出共享密钥，并在同一个 flight 里发完证书、签名与 Finished，客户端验证后发 Finished 即可开始发数据。TLS 1.2 需要先协商套件、再由服务端发 ServerKeyExchange，客户端拿到参数后才能算密钥，因此多一个往返。",
      },
      {
        q: "Finished 校验失败说明什么？",
        level: "高频",
        a: "说明双方的转录哈希不一致：要么中间人修改了握手报文，要么某一端实现有 bug，要么扩展协商结果与预期不同。由于密钥派生链的每一层都绑定转录哈希，任何一处偏差都会在 Finished 处集中暴露，这也是它比逐条校验更可靠的原因。",
      },
      {
        q: "HelloRetryRequest 在什么情况下发生，代价是什么？",
        level: "进阶",
        a: "客户端在 key_share 里给出的曲线不被服务端接受时触发，客户端要按服务端指定的群重新生成公钥并重发 ClientHello，因此多一个往返。协议限制一次握手只能有一次，服务端还可以附带 cookie 做地址验证；如果客户端压根没提供 key_share，HRR 也是唯一的补救方式，但这对首屏时间很不友好。",
      },
      {
        q: "会话恢复与 0-RTT 的区别是什么？",
        level: "进阶",
        a: "恢复仍然完成一次完整握手，只是用票据里的 PSK 替代了证书与签名校验，客户端要等服务端回应后才能发数据；0-RTT 则在收到回应之前就发送应用数据，用的是从 PSK 派生的早期密钥。前者没有重放问题，后者可被重放，只能用于幂等请求，服务端还要做去重。",
      },
      {
        q: "真机上握手慢，如何分层定位？",
        level: "系统",
        a: "先按 DNS、TCP、TLS 分段打点，确认慢在 TLS 区间；再看该区间是否走了恢复、有没有 HRR、证书链多大、签名算法是什么。跨地域与弱网要分开统计，比较同一设备在 Wi-Fi 与蜂窝下的差异。最后核对服务端是否多实例、票据密钥是否共享，很多「握手慢」其实是恢复从未命中。",
      },
      {
        q: "多机房部署时，如何保证会话恢复率？",
        level: "系统",
        a: "要么让票据密钥在所有实例间共享并定期轮换，要么把 TLS 终止集中在入口层，让客户端始终命中同一组票据密钥。共享密钥意味着任一实例泄露都会影响全局，所以要配合轮换与缩短票据生命周期。0-RTT 还要额外解决跨机房的防重放，通常需要共享的一次性票据记录。",
      },
    ],
    quiz: [
      {
        q: "TLS 1.3 的 ClientHello 中，让握手能压到一个往返的关键字段是？",
        options: ["key_share", "session_id", "compression_methods", "renegotiation_info"],
        answer: 0,
        explanation:
          "key_share 让客户端提前给出临时公钥，服务端无需再等一轮就能算出共享密钥并完成整个 flight。",
      },
      {
        q: "握手过程中出现 HelloRetryRequest，最可能的直接后果是？",
        options: [
          "多一个往返，握手耗时增加",
          "证书校验被跳过",
          "连接必须重新建立 TCP",
          "加密套件降级到 TLS 1.2",
        ],
        answer: 0,
        explanation:
          "客户端要按服务端指定的群重新生成 key_share 并重发 ClientHello，因此多一个往返；连接与 TLS 版本都不变。",
      },
      {
        q: "0-RTT 数据可以被重放，服务端最需要的防护是？",
        options: [
          "对早期数据做一次性票据或时间窗去重",
          "禁用会话恢复",
          "禁止所有 GET 请求",
          "把证书换成 RSA",
        ],
        answer: 0,
        explanation:
          "重放防护只能靠服务端记录与校验，通常是一次性票据或时间窗；协议本身不提供去重，业务还要保证早期数据只承载幂等操作。",
      },
    ],
  },
  {
    id: "cert-chain",
    domainId: "network",
    module: "协议与安全",
    title: "证书链：构建、过期与信任锚的边界",
    subtitle: "缺一张中间证书、错一次顺序、换一次根，同一份代码就会在不同设备上给出不同结果。",
    minutes: 40,
    difficulty: 3,
    tags: ["证书链", "中间证书", "信任锚", "OCSP", "证书透明度", "根轮换"],
    keyPoints: [
      "链校验是从叶子到信任锚的路径构建：服务端必须下发中间证书，根证书不进包，只在客户端本地。",
      "Android 不做 AIA 追取，缺中间证书就是硬失败；桌面浏览器会补链，这解释了「电脑能开、手机不能」。",
      "有效期、基本约束、密钥用途与名称约束逐项校验，任何一项不满足都表现为同一种握手失败。",
      "吊销检查在移动端基本是软失败：OCSP 与 CRL 常被跳过，真正的兜底是短有效期与持续监控。",
      "根轮换与交叉签名是多年期工程：旧设备信任的根一旦过期，只能换链或放弃旧版本。",
    ],
    sections: [
      {
        type: "p",
        text: "证书链本质上是一串签名声明：叶子证书说「这个公钥属于这个域名」，中间证书说「我担保这把公钥」，根证书则什么都不用说，因为它在客户端的信任库里。校验就是沿着签名一路走到某个本地信任的锚点。这条路径上任何一环出问题，客户端给出的错误都长得差不多，往往只有一句 handshake_failed 或 unable to verify。要修，先把五类原因分开：链不完整、顺序错误、根不受信、过期、主机名不匹配。它们分别对应不同的责任方，混在一起排查只会来回试。更麻烦的是错误信息经常被上层吞掉：OkHttp 抛出的是 SSLHandshakeException，真正的原因在 cause 里，而业务日志往往只打了 message 的第一行。把 cause 链完整打出来，是排查这类问题的第一步。",
      },
      {
        type: "h",
        text: "链是如何被构建的",
      },
      {
        type: "p",
        text: "构建从叶子开始：拿 issuer 字段去找能提供对应 subject 的证书，用它的公钥验证签名，再检查它是否允许签发——basicConstraints 必须是 CA 为真，keyUsage 必须包含签发证书的用途，pathLenConstraint 限制它下面还能挂几层。逐级向上，直到某张证书的 issuer 命中本地信任库里的锚点，路径才算闭合。服务端应当下发叶子和全部中间证书，唯独不能发根：根在客户端手里，发了也只是多占几百字节。顺序也有讲究，虽然多数实现会自己重排，但一些老实现不容忍乱序，移动端尤其如此。Android 不会主动去 AIA 扩展里下载缺失的中间证书，桌面浏览器会，于是就有了「电脑能打开、手机打不开」的经典现象。链的体积也值得注意：叶子加两张中间证书通常两到四 KB，在 60ms 的链路上多传几个包就是几十毫秒，能精简就不要堆冗余证书。命令行复核最省事：先用 s_client 打出整条链，再用 verify 指定信任库复现客户端行为，能把「缺链」与「错序」直接分开。",
      },
      {
        type: "h",
        text: "主机名、通配符与 SAN",
      },
      {
        type: "p",
        text: "现代证书把域名放在 SAN 扩展里，CN 只作为兼容字段保留；两者同时存在时，校验只看 SAN，改 CN 不会生效。通配符只匹配一个标签：星号形式的证书覆盖 a.example.com，不覆盖 a.b.example.com，也不覆盖裸域名 example.com。IP 地址必须放在 IP 类型的 SAN 里，写进 DNS 类型不会匹配。大小写与末尾的点在规范化后应当等价，但不同实现的处理并不完全一致，自动化签发时最好避免这类边界。最危险的做法是遇到错误直接放行：把所有证书都信任，等于把 TLS 降级成明文，中间人可以完整读取与篡改流量，而且这种代码一旦上线，几乎不会有人再回头检查。多 SAN 证书还要注意匹配的是完整列表，漏掉一个域名就只影响那一个入口，灰度时按域名分桶最容易发现。国际化域名在证书里是 punycode 形式，客户端输入的 Unicode 必须先规范化再比对。",
      },
      {
        type: "table",
        headers: ["失败现象", "根因", "验证命令"],
        rows: [
          ["unable to get local issuer", "缺中间证书，链不闭合", "openssl s_client -showcerts 数链长"],
          ["certificate expired", "叶子或中间证书过期", "openssl x509 -noout -dates -enddate"],
          ["hostname mismatch", "SAN 不含所访问域名", "openssl x509 -noout -text 看 SAN"],
          ["self signed in chain", "服务端误发了自签或根", "检查链尾是否与本地锚一致"],
          ["unable to verify first cert", "顺序错误或锚不受信", "openssl verify -CAfile 复现"],
        ],
      },
      {
        type: "h",
        text: "吊销、透明度与软失败",
      },
      {
        type: "p",
        text: "吊销是这套体系里最松的一环。CRL 体积大、更新慢，OCSP 要额外请求且泄露访问意图，可用性也不稳定，所以实际部署普遍走软失败：查不到就当作有效。服务端可以把 OCSP 响应随证书一起下发，这叫 stapling，省掉客户端的一次外连；再进一步声明必须携带，否则拒绝连接，才能真正把吊销变成硬约束。移动端更依赖短有效期：把证书寿命压到几百天，即使吊销失效，暴露窗口也可控。证书透明度提供了另一层保险，签发记录公开可查，误签发能被及时发现，但客户端是否强制校验 SCT 取决于平台与浏览器，应用侧应把 CT 监控当作运维手段而不是运行时防线。stapling 也有代价：响应需要定期刷新，过期或缺失时若声明了必须携带，连接会被直接拒绝，因此刷新失败必须告警，而不是静默降级。",
      },
      {
        type: "h",
        text: "根轮换与旧设备",
      },
      {
        type: "p",
        text: "根证书的寿命以十年计，换根却必须提前几年布局。老设备只信任旧根，新根要让它被接受，通常靠交叉签名：让旧根给新根签一张证书，串成一条旧设备能走通的链。知名案例是 DST Root CA X3 在 2021 年到期，为了让仍只信任旧根的设备继续工作，签发方把交叉签名保留在链上，结果一部分对过期更严格的客户端直接失败，运维只能在「兼容老设备」与「通过新客户端」之间选一条链。工程上的做法是准备双链，按客户端能力返回不同的中间证书，并用遥测数据盯住旧版本占比，设定明确的下限日期。自签根做 pinning 也是同类问题：控制力更强，但轮换成本全在自己身上。判断能否安全下线旧链，靠的不是猜测，而是按版本、机型与地域统计的握手失败率，以及发布前在实验机上用旧系统镜像做的验证。",
      },
      {
        type: "code",
        title: "自己走一遍路径校验，把失败原因显式化",
        language: "kotlin",
        code: "// 用系统信任锚加 PKIX 规则校验，便于定位是缺链、过期还是锚不受信\nval factory = CertificateFactory.getInstance(\"X.509\")\nval path = factory.generateCertPath(listOf(leaf, intermediate))\n\nval params = PKIXParameters(setOf(trustAnchor)).apply {\n    // 移动端普遍是软失败，这里显式关闭，避免误以为做过在线吊销检查\n    isRevocationEnabled = false\n    // 默认会检查有效期、基本约束与密钥用途\n    date = Date()\n}\n\nval validator = CertPathValidator.getInstance(\"PKIX\")\nval result = validator.validate(path, params) as PKIXCertPathValidatorResult\nLog.d(\"cert\", \"trusted by \" + result.trustAnchor.subjectDN)\n\n// 主机名校验要单独做，PKIX 只管链，不管域名\nval hostnameOk = HostnameVerifier { _, session ->\n    HttpsURLConnection.getDefaultHostnameVerifier().verify(host, session)\n}.verify(host, session)",
      },
      {
        type: "callout",
        tone: "danger",
        title: "不要在客户端关掉链校验",
        text: "把 TrustManager 换成全部信任，或在 WebView 的错误回调里直接继续加载，等于让中间人拿到明文。正确的修法是补中间证书、修正链顺序、更新信任库或做 pinning，并加上到期与链变化的监控；如果确实需要兼容自签环境，也应只对调试构建生效，且用独立的网络配置隔离。",
      },
    ],
    interview: [
      {
        q: "为什么服务端要下发中间证书，却不能下发根证书？",
        level: "高频",
        a: "中间证书是把叶子接到根的必需环节，客户端本地通常没有它，所以必须由服务端提供。根证书已经在客户端的信任库里，再发一遍既浪费握手字节，也没有任何校验价值；反过来，如果客户端不信任某个根，服务端发它也不会让校验通过。",
      },
      {
        q: "「电脑能打开、手机打不开」最常见的原因是什么？",
        level: "高频",
        a: "服务端漏发中间证书。桌面浏览器会依据 AIA 扩展去下载缺失的中间证书，Android 默认不做这件事，链不闭合就直接失败。另一种情况是两端信任库不同，例如手机是旧版本、缺少新根。排查时先数链长，再看链尾是否命中本机信任锚。",
      },
      {
        q: "通配符证书的匹配规则是什么？",
        level: "进阶",
        a: "星号只匹配一个标签，且只能出现在最左侧：星号形式的证书匹配 a.example.com，不匹配 a.b.example.com，也不匹配裸的 example.com。SAN 优先于 CN，多个 SAN 之间是并列关系。把通配符用在大范围子域上会放大私钥泄露的影响面，通常只在受控的子域层级使用。",
      },
      {
        q: "为什么说移动端的吊销检查基本不可靠？",
        level: "进阶",
        a: "在线查询 CRL 或 OCSP 会引入额外延迟、隐私泄露与可用性依赖，平台普遍选择软失败：查询失败就放行。于是真正起作用的是短有效期与签发侧的监控，而不是运行时查询。要更强保证，只能靠服务端 stapling 加必须携带的声明，或自己做 pinning。",
      },
      {
        q: "根证书即将过期，迁移方案怎么设计？",
        level: "系统",
        a: "先统计仍只信任旧根的设备占比，再准备交叉签名让新根被旧锚接受，服务端按客户端能力返回不同链。切换期并行提供两条链并监控失败率，设定旧版本的下限日期，必要时推动应用升级或降低功能。整个过程要按年规划，不能等到过期前一周才动。",
      },
      {
        q: "如何建立证书到期的防护体系？",
        level: "系统",
        a: "先做资产清单，把所有对外域名、证书与链上中间证书都纳入；再做到期告警，至少提前三十天与七天各一次，并覆盖中间证书；续期要自动化，签发后先在灰度环境验证链与主机名，再切流量。最后监控链变化与握手失败率的突增，避免「证书换了但链少了一张」这类事故。",
      },
    ],
    quiz: [
      {
        q: "客户端校验证书链时，链的终点是什么？",
        options: [
          "本地信任库中的根证书",
          "服务端下发的根证书",
          "叶子证书",
          "任意一张中间证书",
        ],
        answer: 0,
        explanation:
          "路径必须终止于本地信任锚，服务端下发的根不参与建立信任，只可能作为普通证书被校验。",
      },
      {
        q: "证书 SAN 为星号形式的 example.com，能否匹配 a.b.example.com？",
        options: [
          "不能，通配符只匹配一个标签",
          "能，星号匹配任意层级",
          "能，但需要 CN 同时匹配",
          "取决于 TLS 版本",
        ],
        answer: 0,
        explanation:
          "通配符只匹配最左侧的一个标签，多级子域需要单独的 SAN 条目或另一张证书。",
      },
      {
        q: "Android 上缺中间证书时的典型结果是？",
        options: [
          "链构建失败，握手报 unable to get local issuer",
          "自动从 AIA 下载补齐",
          "降级到 TLS 1.2 后成功",
          "忽略中间证书直接信任叶子",
        ],
        answer: 0,
        explanation:
          "Android 默认不做 AIA 追取，链无法闭合就直接失败；桌面浏览器会补链，所以同一份配置在两端表现不同。",
      },
    ],
  },
];

export const NETWORK_PLUS2_A_CHECKS = {
  "tcp-congestion": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "慢启动阶段窗口的增长方式与终止条件是？",
      options: [
        "每个 RTT 翻倍，直到 ssthresh 或丢包",
        "每个 RTT 加一个 MSS，直到 ssthresh",
        "固定为 10 个 MSS 不变",
        "按时间的三次方增长，直到丢包",
      ],
      answer: 0,
      explanation:
        "慢启动每收到一个 ACK 加一个 MSS，等价于每个 RTT 翻倍；触到 ssthresh 后转入拥塞避免，改成每 RTT 约加一个 MSS。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "CUBIC 用时间而不是 ACK 计数做自变量，主要解决的是？",
      options: [
        "不同 RTT 的流在同一瓶颈上的份额差异",
        "握手阶段的往返次数",
        "接收窗口的自动调节",
        "重传超时的计算精度",
      ],
      answer: 0,
      explanation:
        "Reno 每个 RTT 只加一个 MSS，高 RTT 流单位时间涨得慢；CUBIC 把窗口写成时间的函数，让近距离与跨洋流能拿到接近的份额。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "BBR 估计 BDP 时使用的两个量是？",
      options: [
        "交付带宽与最小 RTT",
        "丢包率与 RTO",
        "cwnd 与 ssthresh",
        "接收窗口与 MSS",
      ],
      answer: 0,
      explanation:
        "BtlBw 是观测到的最大交付速率，RTprop 是路径最小往返，两者相乘得到 BDP，窗口与 pacing rate 都围绕它设定。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "RTO 超时相比快速重传，代价更大的直接原因是？",
      options: [
        "窗口被打回一个 MSS，还可能进入指数退避",
        "必须重新建立 TCP 连接",
        "会清空接收方的缓冲",
        "会触发一次 TLS 重协商",
      ],
      answer: 0,
      explanation:
        "快速重传只按减窗系数收缩并继续发送；RTO 会把 cwnd 打回一个 MSS、ssthresh 减半，并按指数退避重试，停顿可达数秒。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "要证明一次吞吐抖动来自丢包而非 app-limited，最有说服力的证据组合是？",
      options: [
        "cwnd、RTT 与重传计数放在同一时间轴对齐",
        "只看整段下载的平均速率",
        "连接数与服务器数量",
        "设备温度与电量曲线",
      ],
      answer: 0,
      explanation:
        "丢包会同时留下窗口收缩、重传增加与 RTT 变化的痕迹；app-limited 只有「窗口未用满」这一个特征，两者对照时间轴即可分开。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "某应用在 4G 上码率频繁下跌，Wi-Fi 正常；抓包显示丢包集中在切网瞬间，随后窗口被砍半。最合理的判断是？",
      options: [
        "无线误码被 CUBIC 当成拥塞，减窗导致码率下探",
        "服务端限速策略被触发",
        "DNS 解析超时导致重连",
        "TLS 握手在切网时失败",
      ],
      answer: 0,
      explanation:
        "丢包与切网事件对齐、窗口随后被砍，符合「非拥塞丢包被当作拥塞信号」的特征；服务端限速不会伴随窗口收缩。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "要在不更换拥塞算法的前提下减少突发丢包，最直接的手段是？",
      options: [
        "在应用层按目标速率 pacing 写出",
        "把 socket 发送缓冲调到最大",
        "关闭 TCP_NODELAY 让数据攒批",
        "把 MTU 手工改小",
      ],
      answer: 0,
      explanation:
        "pacing 把一次性突发摊平，降低队列瞬时溢出与尾丢包；调大缓冲只会把突发堆进队列，关掉 NODELAY 会引入延迟。",
    },
  ],
  "tcp-keepalive": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "只打开 SO_KEEPALIVE 而不改任何参数，第一个探测会在什么时候发出？",
      options: ["连接空闲两小时后", "建立连接后立即", "每秒一次", "由服务端在握手中决定"],
      answer: 0,
      explanation:
        "探测由空闲计时器触发，默认 7200 秒后才发第一个；打开选项只是允许探测，并不改变节奏，这也解释了两小时的总时长从哪来。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "中间设备回收 NAT 表项时，通常不会做的事是？",
      options: [
        "向两端发送 FIN 或 RST",
        "丢弃后续到达的报文",
        "释放该映射占用的端口",
        "把端口复用于其他连接",
      ],
      answer: 0,
      explanation:
        "回收是静默的，两端都收不到任何通知，于是形成半开连接；后续报文被丢弃，写操作仍可能成功。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "半开连接下 write 能成功返回，直接原因是？",
      options: [
        "数据只写入内核发送缓冲就返回了",
        "对端内核仍会回 ACK",
        "NAT 设备代为确认了数据",
        "TCP 会先缓存数据再自动重发",
      ],
      answer: 0,
      explanation:
        "write 只负责把数据放进发送缓冲；数据发出后没有 ACK，要等重传超时才把错误返回应用，所以表现为写成功、读失败。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "心跳间隔的取值依据是？",
      options: [
        "小于链路最短空闲超时，并叠加抖动",
        "越大越省电，取一小时即可",
        "固定 1 秒，最快发现断连",
        "与内核 keepalive 默认值保持一致",
      ],
      answer: 0,
      explanation:
        "间隔必须小于 NAT 与服务端 idle 中最短的那个，并加抖动打散唤醒；固定 1 秒会显著增加无线唤醒与耗电。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "进入 Doze 后，后台心跳的实际间隔由什么决定？",
      options: [
        "系统的维护窗口调度",
        "应用里写死的固定间隔",
        "内核 keepalive 参数",
        "DNS 记录的缓存时间",
      ],
      answer: 0,
      explanation:
        "Doze 会把后台网络压缩进维护窗口，代码里的间隔不再生效；保活方案必须接受后台不承诺准时这一前提。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "一批设备夜间出现长连接集体失效，白天正常，服务端没有断开记录。最符合的解释是？",
      options: [
        "夜间空闲变长，路径上的 NAT 设备先回收了映射",
        "服务端证书在夜间过期",
        "客户端在夜间被禁止使用 TLS",
        "DNS 在夜间停止解析",
      ],
      answer: 0,
      explanation:
        "空闲时间变长后中间设备的映射先到期，两端都收不到通知；这类故障与使用时段强相关，白天频繁流量会持续刷新映射。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "多个业务通道都要保活时，最省电且可控的做法是？",
      options: [
        "合并到一条控制连接并错峰发送心跳",
        "每个业务各自建连并独立心跳",
        "把所有心跳间隔都设成 1 秒",
        "关闭心跳，完全依赖系统推送",
      ],
      answer: 0,
      explanation:
        "合并与错峰能减少唤醒次数与无线高功耗驻留时间；各自心跳会让唤醒次数随业务线性增长，耗电难以控制。",
    },
  ],
  "http2-stream": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "HTTP/2 的帧头长度是多少字节？",
      options: ["9 字节", "5 字节", "16 字节", "长度可变"],
      answer: 0,
      explanation:
        "帧头固定 9 字节：24 位长度、8 位类型、8 位标志与 31 位流标识符，定长头部让解析不必回溯。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "SETTINGS 帧在 HTTP/2 里的作用是？",
      options: [
        "协商连接级参数，接收方需要回 SETTINGS ACK",
        "承载响应体数据",
        "终止单条流",
        "重传丢失的帧",
      ],
      answer: 0,
      explanation:
        "SETTINGS 声明头部表大小、初始窗口、最大并发流等参数，收到后必须回 ACK，否则发送方会认为协商尚未完成。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "客户端不读响应体，会对同连接的其他请求造成什么影响？",
      options: [
        "流控窗口补不回去，其他请求一起变慢",
        "连接会立即被 RST_STREAM 关闭",
        "服务端会立刻发送 GOAWAY",
        "TLS 会话会失效并重协商",
      ],
      answer: 0,
      explanation:
        "接收方消费数据后才补 WINDOW_UPDATE；不读 body 会让流窗口与连接窗口同时被占住，发送方停发，邻居一起被拖慢。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "HPACK 的动态表属于哪一级状态？",
      options: ["连接级", "流级", "请求级", "TLS 会话级"],
      answer: 0,
      explanation:
        "动态表在整条连接上累积并被后续请求引用，因此连接不能随意切换，代理也必须为每条连接维护独立的表。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "收到 GOAWAY 且 last-stream-id 为 100，编号 120 的流应如何处理？",
      options: [
        "服务端未处理，可换新连接安全重试",
        "可能已执行，不能重试",
        "等待服务端主动重发该流",
        "必须重新进行 TLS 握手",
      ],
      answer: 0,
      explanation:
        "编号大于 last-stream-id 的流明确未被处理，可以安全重试；小于等于它的流可能已执行，只能按幂等性判断。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "灰度 h2 后 P99 上升，连接数很少但每条连接的并发流很高，最可能的解释是？",
      options: [
        "单连接丢包被放大成整屏请求同时抖动",
        "DNS 解析变慢导致首包延迟",
        "证书链变长增加了握手时间",
        "HPACK 动态表被服务端禁用",
      ],
      answer: 0,
      explanation:
        "所有流共用一条 TCP 连接，一次丢包的全部流一起等待重传；h1 时代多条连接会把这种抖动摊开。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "服务端发布期间发送 GOAWAY，客户端最稳妥的处理是？",
      options: [
        "把 last-stream-id 以上的流换新连接重试",
        "把所有流都重试一遍，包括已执行的",
        "忽略 GOAWAY 继续往旧连接发流",
        "断开连接并提示用户手动重试",
      ],
      answer: 0,
      explanation:
        "只有明确未处理的流可以安全重放；全部重试会重复执行已完成的写操作，忽略 GOAWAY 会被服务端拒绝。",
    },
  ],
  "http3-quic": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "QUIC 把首次建连压到 1-RTT，关键做法是？",
      options: [
        "把传输握手与 TLS 握手合并",
        "依赖预共享密钥跳过所有校验",
        "UDP 本身不需要握手",
        "用连接迁移省掉握手",
      ],
      answer: 0,
      explanation:
        "第一个 Initial 包就携带 ClientHello 与密钥共享，服务端一个往返即可完成协商并发送应用数据；UDP 本身无连接，不会自动省出往返。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "QUIC 中一个包丢失，会影响哪些流？",
      options: [
        "它承载的那些流",
        "整条连接上的所有流",
        "只有握手流",
        "不影响任何流，只是重传变慢",
      ],
      answer: 0,
      explanation:
        "每个流独立排序与重传，丢失只阻塞该包携带的流；这正是它相对 TCP 队头阻塞的核心改进。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "QPACK 把动态表更新放在哪里传输？",
      options: ["专用的单向流", "HEADERS 帧里", "SETTINGS 帧里", "DATA 帧里"],
      answer: 0,
      explanation:
        "动态表更新走单向流，不占用请求流，避免像 HPACK 那样因为一次头部丢失阻塞整条连接；代价是解码可能等待更新到达。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "QUIC 用 Connection ID 而不是四元组标识连接，直接好处是？",
      options: [
        "客户端换网后连接仍可延续",
        "加密强度更高",
        "握手少一个往返",
        "不再需要拥塞控制",
      ],
      answer: 0,
      explanation:
        "四元组一变连接就断，而 CID 让服务端在源地址变化后仍能找到原连接状态，这是连接迁移成立的前提。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "企业网静默丢弃 UDP 443 时，客户端看到的现象是？",
      options: [
        "没有任何响应，只能超时后回退",
        "立即收到 ICMP 不可达",
        "TLS 报证书错误",
        "立刻收到 TCP RST",
      ],
      answer: 0,
      explanation:
        "静默丢弃不产生任何反馈，客户端只能等超时；因此需要失败记忆与快速回退，否则每次冷启动都要重新等一遍。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "开启 h3 后部分用户首屏变慢、失败率上升，最可能的原因是？",
      options: [
        "这些用户的网络封锁 UDP，客户端在超时后才回退",
        "服务端证书过期",
        "服务端拥塞控制失效",
        "QPACK 动态表过大",
      ],
      answer: 0,
      explanation:
        "UDP 被封锁时握手包没有任何回应，客户端要等到超时才落到 h2；没有失败记忆就会每次都重复这段等待。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "评估 h3 灰度收益时，最该分桶观察的指标组合是？",
      options: [
        "按网络类型与地域分的首字节时间与回退率",
        "全站总 QPS 与服务器数量",
        "证书数量与到期时间",
        "连接池大小与线程数",
      ],
      answer: 0,
      explanation:
        "h3 的收益与代价都随网络环境变化，混在一起会互相抵消；按网络类型与地域分桶才能看清是收益还是回退成本。",
    },
  ],
  "tls-handshake": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "TLS 1.3 的服务端 flight 中不包含哪条消息？",
      options: ["ClientKeyExchange", "EncryptedExtensions", "CertificateVerify", "Finished"],
      answer: 0,
      explanation:
        "TLS 1.3 取消了单独的密钥交换消息，公钥随 ClientHello 的 key_share 发送；服务端 flight 由 ServerHello、EncryptedExtensions、Certificate、CertificateVerify 与 Finished 组成。",
    },
    {
      chapter: 0,
      keyPoint: 1,
      q: "Finished 校验失败说明什么？",
      options: [
        "双方计算的转录哈希不一致",
        "证书已经过期",
        "ALPN 协商失败",
        "TCP 发生了重传",
      ],
      answer: 0,
      explanation:
        "密钥派生每层都绑定转录哈希，任何字段被修改或实现不一致都会在 Finished 处集中暴露，这正是它能证明握手完整性的原因。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "HelloRetryRequest 的随机数字段是什么？",
      options: [
        "一个固定常量，客户端据此识别 HRR",
        "每次随机生成的一次性值",
        "直接复用客户端的随机数",
        "等于会话 ID 的哈希",
      ],
      answer: 0,
      explanation:
        "HRR 复用 ServerHello 的结构，靠固定随机数与真正的 ServerHello 区分；协议限制一次握手只能出现一次 HRR。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "0-RTT 的核心风险是什么？",
      options: [
        "早期数据可以被重放",
        "密钥长度不足以抵抗暴力破解",
        "无法使用前向保密",
        "握手会退化成两个往返",
      ],
      answer: 0,
      explanation:
        "早期数据用 PSK 派生的密钥保护，攻击者可以复制重发；服务端必须做去重，业务也只能把幂等请求放进 0-RTT。",
    },
    {
      chapter: 2,
      keyPoint: 4,
      q: "测量 TLS 握手耗时，应该看哪个区间？",
      options: [
        "secureConnectStart 到 secureConnectEnd",
        "callStart 到 callEnd",
        "DNS 解析开始到结束",
        "首字节到下载完成",
      ],
      answer: 0,
      explanation:
        "这个区间只覆盖 TLS 协商，不含 DNS、TCP 与传输时间；用整体耗时会把网络波动算进握手，结论容易失真。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "灰度后少量机型握手失败、其余机型正常，最该先查什么？",
      options: [
        "这些机型的系统 TLS 库版本与支持的曲线、套件",
        "CDN 节点数量是否足够",
        "服务端 CPU 使用率",
        "证书链的字节数",
      ],
      answer: 0,
      explanation:
        "TLS 支持面由系统库决定，旧机型可能不支持某些曲线或签名算法，导致参数协商直接失败；这与服务端负载无关。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "多实例部署后会话恢复率明显偏低，最可能的原因是？",
      options: [
        "票据密钥各实例独立，用户落到新实例就退化为全握手",
        "证书链少了一张中间证书",
        "ALPN 没有配置",
        "客户端禁用了 TLS 1.3",
      ],
      answer: 0,
      explanation:
        "恢复依赖票据能被同一密钥解开；实例间不共享密钥时，请求一旦被负载均衡到别处就只能重新全握手，表现是握手耗时双峰。",
    },
  ],
  "cert-chain": [
    {
      chapter: 0,
      keyPoint: 0,
      q: "服务端在 TLS 握手中应当发送哪些证书？",
      options: [
        "叶子证书与全部中间证书",
        "叶子证书与根证书",
        "仅叶子证书",
        "根证书与 CRL 列表",
      ],
      answer: 0,
      explanation:
        "客户端本地已有根，不需要也不应该接收；叶子必须靠中间证书接到某个本地信任锚，缺一张链就不闭合。",
    },
    {
      chapter: 1,
      keyPoint: 1,
      q: "路径校验中 basicConstraints 扩展的作用是？",
      options: [
        "标明该证书能否签发下级证书",
        "指定证书的有效期",
        "列出证书覆盖的域名",
        "给出吊销查询地址",
      ],
      answer: 0,
      explanation:
        "CA 为真且 keyUsage 含签发用途的证书才能作为中间证书；pathLenConstraint 还限制它下面能挂几层，缺这一项会把叶子误当签发者。",
    },
    {
      chapter: 1,
      keyPoint: 2,
      q: "通配符证书中的星号能匹配几个标签？",
      options: ["一个", "任意多个", "两个", "由 CA 的策略决定"],
      answer: 0,
      explanation:
        "星号只匹配最左侧的一个标签，多级子域需要单独的 SAN 条目；这条规则与签发策略无关，是校验时的硬性匹配。",
    },
    {
      chapter: 2,
      keyPoint: 3,
      q: "移动端的吊销检查通常是什么形态？",
      options: [
        "软失败，查询不到就按有效处理",
        "硬失败，查询不到就拒绝连接",
        "每条连接强制发起 OCSP 请求",
        "依赖每小时刷新的全量 CRL",
      ],
      answer: 0,
      explanation:
        "在线查询带来延迟、隐私与可用性成本，平台普遍选择软失败；真正的兜底是短有效期、stapling 与持续监控。",
    },
    {
      chapter: 3,
      keyPoint: 4,
      q: "交叉签名的主要作用是？",
      options: [
        "让只信任旧根的老设备接受新根证书",
        "缩短证书有效期",
        "加密 SNI 字段",
        "替代证书透明度日志",
      ],
      answer: 0,
      explanation:
        "旧根给新根签一张证书，串成老设备能走通的链；它是根轮换期兼容旧客户端的标准手段，与吊销、CT 无关。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "更换证书后老设备大面积失败、新设备正常，最可能的原因是？",
      options: [
        "新链不再被老设备的信任锚覆盖，缺少交叉签名",
        "服务端 CPU 不足导致握手超时",
        "客户端 DNS 缓存没有刷新",
        "ALPN 协议列表被清空",
      ],
      answer: 0,
      explanation:
        "老设备只信任旧根，新链若没有交叉签名就无法闭合；新设备信任新根，所以同一份配置表现出明显的版本差异。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "要判断旧链能否安全下线，最可靠的依据是？",
      options: [
        "按版本与机型统计的握手失败率，加上旧系统镜像的实测",
        "主观判断用户都已经升级",
        "证书的剩余有效期",
        "CDN 节点数量与带宽",
      ],
      answer: 0,
      explanation:
        "下线旧链的风险只体现在仍依赖它的客户端上，必须按版本与机型量化；实验机上的旧系统验证能补上遥测覆盖不到的长尾。",
    },
  ],
};

export const NETWORK_PLUS2_A_CAPSTONES = {
  "tcp-congestion": {
    title: "场景：4G 上的码率过山车",
    scenario:
      "短视频应用在 4G 上播放同一路 1080p 流，码率每隔十几秒掉一档，切到 Wi-Fi 后完全稳定。服务端监控显示发送速率平稳，CDN 节点没有抖动；客户端抓包显示丢包集中在基站切换与电梯口，重传之后窗口被砍，随后慢慢爬升。团队把拥塞算法换成 BBR，码率波动变小，但同小区其他业务的投诉上升，运维要求在两周内给出结论。",
    questions: [
      {
        q: "要判断这是「真拥塞」还是「误判」，最该先对齐的证据是？",
        options: [
          "丢包发生时 RTT 是否同时抬升，以及窗口与重传的时间关系",
          "CDN 节点的数量与分布",
          "手机的屏幕刷新率",
          "TLS 版本是否为 1.3",
        ],
        answer: 0,
        explanation:
          "排队造成的拥塞会同时抬高 RTT；无线误码造成的丢包往往 RTT 平稳。把丢包、RTT 与窗口变化对齐，才能区分两者。",
      },
      {
        q: "换成 BBR 后同小区投诉上升，最可能的原因是？",
        options: [
          "BBR 在共享瓶颈上更具抢占性，挤压了其他流",
          "BBR 关闭了重传机制",
          "BBR 不支持 TLS 加密",
          "BBR 会强制降低 MTU",
        ],
        answer: 0,
        explanation:
          "BBR 不以丢包作为退让信号，共享瓶颈时可能占据更大份额；这正是它在自有链路表现好、在公共网络引发争议的原因。",
      },
      {
        q: "在两周内交付，最稳妥的落地方案是？",
        options: [
          "按网络类型灰度，保留算法回退开关并监控公平性与失败率",
          "全量切换并删除旧算法配置",
          "只在前台切换，后台保持 CUBIC",
          "把初始窗口调到 100 个 MSS",
        ],
        answer: 0,
        explanation:
          "算法切换的风险在于共享链路，必须可回退、可分桶观察；调大初始窗口只会加重突发，不能解决误判。",
      },
    ],
  },
  "tcp-keepalive": {
    title: "场景：消息延迟与首条必失败",
    scenario:
      "IM 应用在部分安卓机型上出现「切后台十分钟再回来，第一条消息必失败」，重试后正常；服务端日志里没有断开记录，也没有收到 FIN。另有用户反馈消息偶尔延迟几分钟才到达，但最终都能收到。运维怀疑是服务端推送问题，客户端团队怀疑是网络库 bug，双方各执一词，需要在一周内定位并给出改造方案。",
    questions: [
      {
        q: "「第一条必失败、重试即成功」最符合哪种机制？",
        options: [
          "空闲连接被中间设备静默回收，客户端复用了半开连接",
          "服务端主动拒绝新连接",
          "TLS 会话票据过期",
          "DNS 缓存指向了错误地址",
        ],
        answer: 0,
        explanation:
          "半开连接在复用时第一次写会失败，重试新建连接即成功；服务端没有 FIN 记录正说明断开发生在中间设备上。",
      },
      {
        q: "要减少这类失败，最直接的改造是？",
        options: [
          "把心跳间隔压到链路最短超时以内，并在使用前做连接健康检查",
          "把 tcp_keepalive_time 调到 60 秒",
          "关闭连接池，每次请求新建连接",
          "把读超时从 15 秒调到 60 秒",
        ],
        answer: 0,
        explanation:
          "心跳维持映射、健康检查避免复用死连接，两者配合才能覆盖「空闲后被回收」的窗口；调 keepalive 只影响所有 TCP 连接且时机太晚。",
      },
      {
        q: "针对「消息延迟几分钟」的后台场景，验证方案应该是？",
        options: [
          "用 deviceidle 强制进入 Doze，记录心跳与消息到达时间戳",
          "在实验室连续点击应用一百次",
          "只在 Wi-Fi 下测试一天",
          "把心跳间隔改成 1 秒后观察耗电",
        ],
        answer: 0,
        explanation:
          "后台延迟多半来自系统对网络的调度，必须复现 Doze 与待机状态；只在前台或 Wi-Fi 下测试无法覆盖真实条件。",
      },
    ],
  },
  "http2-stream": {
    title: "场景：h2 灰度后 P99 翻倍",
    scenario:
      "客户端把域名切到支持 HTTP/2 的接入层后，平均耗时下降，但 P99 从 800ms 涨到 1.6s。监控显示连接数比 h1 时代少了七成，每条连接上的并发流数很高；服务端没有报错，GOAWAY 次数正常。弱网用户反馈「整屏一起转圈」，而单接口压测时一切正常，团队需要在不停服的前提下判断是否回滚。",
    questions: [
      {
        q: "P99 上升而平均值下降，最符合哪种解释？",
        options: [
          "多路复用把单连接丢包放大成整屏请求同时等待",
          "服务端 CPU 不足导致所有请求变慢",
          "DNS 解析在部分地域失败",
          "证书链变长增加了握手时间",
        ],
        answer: 0,
        explanation:
          "连接数骤降、并发流数升高，说明请求集中到少数 TCP 连接；一次丢包会让全部流一起等重传，尾部延迟被放大而均值仍受益于连接复用。",
      },
      {
        q: "在不回滚 h2 的前提下，最合理的缓解手段是？",
        options: [
          "把关键请求分散到多个域名或连接，并给足幂等重试",
          "把 DISPATCHER 的并发上限调到无限",
          "关闭 HPACK 压缩以简化实现",
          "把服务端的最大并发流数设成 1",
        ],
        answer: 0,
        explanation:
          "拆分连接与域名能隔离丢包影响，重试保证失败可恢复；调大并发只会让更多请求挤在同一条连接上。",
      },
      {
        q: "验证缓解是否有效，最该看的指标是？",
        options: [
          "弱网下 P99 与「同连接同时在飞流数」的分布",
          "全站 QPS 的峰值",
          "服务端连接数的绝对值",
          "TLS 握手耗时的均值",
        ],
        answer: 0,
        explanation:
          "问题出在弱网的尾部延迟与连接集中度，必须按网络质量分桶看 P99；QPS 与连接数总量都无法反映单连接压力。",
      },
    ],
  },
  "http3-quic": {
    title: "场景：h3 灰度让首屏变慢",
    scenario:
      "团队在客户端开启 QUIC 并把 h3 流量占比提到三成，结果整体首屏时间反而变差，部分用户出现五秒以上的白屏。服务端 h3 错误率很低，握手耗时也符合预期；进一步按网络拆分发现，问题集中在两家企业网络与一个北方运营商的用户，关闭 h3 后立即恢复。产品要求给出是否继续推进的判断。",
    questions: [
      {
        q: "最可能的根因是？",
        options: [
          "这些网络的 UDP 443 被丢弃或限速，客户端等超时才回退",
          "服务端 QUIC 实现的拥塞控制有 bug",
          "证书在 h3 下不被信任",
          "QPACK 动态表过大导致内存溢出",
        ],
        answer: 0,
        explanation:
          "按网络拆分后集中出现、关闭 h3 即恢复，符合 UDP 被拦截的特征；服务端错误率低说明请求根本没到达。",
      },
      {
        q: "客户端侧最该补的能力是？",
        options: [
          "失败记忆与快速回退，避免每次冷启动都重新等超时",
          "把 0-RTT 强制用于所有请求",
          "把 QUIC 的连接超时调大到 30 秒",
          "关闭 h2 以强制使用 h3",
        ],
        answer: 0,
        explanation:
          "对坏网络要记住并降级，否则每次启动都重复付出超时代价；调大超时只会让白屏更久，关闭 h2 则断绝退路。",
      },
      {
        q: "给产品的推进建议，最合理的是？",
        options: [
          "按网络与地域灰度，先覆盖 UDP 友好的场景，同时补齐回退指标",
          "全量开启，靠服务端扩容解决",
          "彻底放弃 h3，回滚到 h2",
          "只在 Wi-Fi 下开启并长期维持",
        ],
        answer: 0,
        explanation:
          "h3 的收益依赖网络环境，分桶灰度能拿到收益同时控制风险；一刀切全量或彻底放弃都忽略了收益的分布。",
      },
    ],
  },
  "tls-handshake": {
    title: "场景：换证书后握手变慢",
    scenario:
      "服务端把证书从 RSA 2048 换成 ECDSA，并把链从两张中间证书精简到一张，预期握手更快。上线后监控显示握手耗时的中位数下降，但 P90 反而升高，部分安卓机型出现握手失败。团队同时把 TLS 最低版本提到 1.3，并在四个机房各部署了一套终止服务。需要判断问题出在证书、协议版本还是会话恢复。",
    questions: [
      {
        q: "P90 升高而中位数下降，最该先怀疑什么？",
        options: [
          "会话恢复率下降，部分请求退化为全握手",
          "ECDSA 签名比 RSA 慢",
          "证书链变短导致校验失败",
          "TLS 1.3 比 1.2 多一个往返",
        ],
        answer: 0,
        explanation:
          "中位数受益于更短的链与更快的签名，而尾部被未命中恢复的全握手拉高；四机房各自终止时，票据密钥不共享正是常见原因。",
      },
      {
        q: "部分安卓机型握手失败，最可能的原因是？",
        options: [
          "这些机型的系统 TLS 库不支持所选曲线或签名算法",
          "服务端证书链顺序错误",
          "客户端的 DNS 被污染",
          "服务端没有开启 OCSP stapling",
        ],
        answer: 0,
        explanation:
          "换 ECDSA 后，旧机型的 TLS 库可能不支持对应曲线或签名算法，协商阶段就失败；链顺序问题会影响所有机型，而不是少数。",
      },
      {
        q: "要同时稳住尾部延迟与兼容性，最合理的动作是？",
        options: [
          "让票据密钥跨机房共享，并按客户端能力提供双算法证书",
          "把 TLS 最低版本降回 1.2 并回滚证书",
          "把所有机房的终止服务合并成一台",
          "对失败机型关闭证书校验",
        ],
        answer: 0,
        explanation:
          "共享票据恢复命中率，双算法证书覆盖新旧机型；回滚能恢复兼容但放弃收益，关闭校验则直接破坏安全。",
      },
    ],
  },
  "cert-chain": {
    title: "场景：换证书后老设备全挂",
    scenario:
      "运维在周五晚上更换了对外域名的证书，新证书由新的中间 CA 签发。周六开始，大量安卓 7 及更早版本的设备无法连接，iOS 与新安卓正常，桌面浏览器也正常。客服压力很大，而回滚需要重新走签发流程。日志里客户端只报 handshake failed，服务端 TLS 日志显示部分连接在证书阶段结束。",
    questions: [
      {
        q: "最可能的根因是？",
        options: [
          "新链的根不在老设备的信任库中，且没有交叉签名",
          "新证书的主机名写错了",
          "服务端没有开启 TLS 1.3",
          "中间证书太多导致握手超时",
        ],
        answer: 0,
        explanation:
          "老设备只信任旧根，新链无法闭合就会在证书阶段失败；桌面与新设备信任新根，所以表现正常。主机名错误会影响所有客户端。",
      },
      {
        q: "要在最短时间内恢复，最可行的做法是？",
        options: [
          "换回被旧根覆盖的链，或提供带交叉签名的双链",
          "让老设备用户手动安装根证书",
          "关闭服务端的证书校验",
          "把所有流量切到 HTTP",
        ],
        answer: 0,
        explanation:
          "双链或回退到旧根覆盖的链能立刻恢复兼容；要求用户装根证书不现实，关闭校验或降级 HTTP 会带来安全问题。",
      },
      {
        q: "为了避免同类事故，最该补的机制是？",
        options: [
          "上线前用旧系统镜像验证，并按版本统计握手失败率与到期时间",
          "把证书有效期延长到三年",
          "只在工作日发布证书变更",
          "禁用所有中间证书",
        ],
        answer: 0,
        explanation:
          "兼容性问题只能靠覆盖旧版本的真实设备验证与分版本遥测发现；延长有效期与限制发布时间都不能消除信任链差异。",
      },
    ],
  },
};
