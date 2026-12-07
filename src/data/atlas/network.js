// Native Atlas · 网络域
// 主题覆盖传输层机制、HTTP 协议演进、TLS 与 DNS 基础设施、客户端网络工程与线上排障。
// 每个主题都按「机制 → 移动端失效模式 → 可测量指标 → 排障动作」组织，面向面试与生产复盘。

export const NETWORK_TOPICS = [
  {
    id: "tcp-ip",
    domainId: "network",
    module: "协议与安全",
    title: "TCP 状态机与拥塞控制",
    subtitle: "从三次握手到 TIME_WAIT，把每一次卡顿还原成协议行为。",
    minutes: 42,
    difficulty: 3,
    tags: ["TCP", "拥塞控制", "Nagle", "TIME_WAIT", "UDP"],
    keyPoints: [
      "11 个状态里最常被误读的是 CLOSE_WAIT：它表示对端已关闭、本端应用还没 close。",
      "慢启动按 RTT 指数增长，拥塞避免近似线性；随机丢包被误判为拥塞会让移动端吞吐骤降。",
      "Nagle 与延迟 ACK 叠加会制造约 40ms 的延迟台阶，小包请求应显式关闭 Nagle。",
      "TCP keepalive 默认两小时才探测，挡不住运营商 NAT 的分钟级老化，长连接必须做应用层心跳。",
      "UDP 不保证顺序、不重传、没有拥塞控制，QUIC 在它之上把这些能力重新实现了一遍。",
    ],
    sections: [
      {
        type: "p",
        text: "移动端几乎所有的「网络慢」最终都会落到几个可观测的量上：建连花了几个 RTT、拥塞窗口涨到多大、有多少字节被重传、连接在哪个状态停留过久。TCP 不是一根管道，而是一台带反馈回路的有限状态机：发送方根据 ACK 调整在途字节数，接收方根据接收窗口与延迟确认决定何时回包，内核在超时与重复 ACK 之间切换重传策略。把这些机制想清楚，再去读抓包和 /proc 里的计数器，故障就会从玄学变成一组可以逐项排除的假设。RTT 是这一切的分母，移动网络常在 30 到 100 毫秒之间波动，同样的算法在 4G 与 5G 上的表现完全不同，所以任何超时与阈值都应该按网络类型分桶，而不是一个值打天下。",
      },
      {
        type: "h",
        text: "握手交换的不是问候，而是序列号与能力",
      },
      {
        type: "p",
        text: "三次握手真正交换的是初始序列号与双方的能力选项：MSS、窗口缩放、SACK、时间戳、是否支持 TFO。ISN 随机化是为了让攻击者无法猜出序列号后注入数据；SYN 丢失时客户端按 1s、3s、7s 退避重传，这段等待在弱网下会直接变成用户可感知的卡顿。服务端把尚未完成的连接放进半连接队列，队列满且未开启 syncookies 时会静默丢弃 SYN——用户看到的就是「偶尔连不上，重试一次又好了」。握手本身还决定了后续所有数字：MSS 决定单段大小，窗口缩放因子决定最大接收窗口，时间戳决定能否做更精确的 RTT 测量与 PAWS 判重。握手阶段还能顺带看出路径质量：SYN 与 SYN-ACK 的时间差约等于一个 RTT，客户端重传次数直接反映上行丢包率。",
      },
      {
        type: "table",
        headers: ["状态", "触发条件", "在移动端的典型含义"],
        rows: [
          ["ESTABLISHED", "三次握手完成", "连接池里被复用的就是它，长时间无流量会被 NAT 悄悄回收"],
          ["FIN_WAIT_1 / 2", "本端已发 FIN，等待对端 FIN", "主动关闭方；卡在 2 说明对端迟迟不关，要等 tcp_fin_timeout 才回收"],
          ["CLOSE_WAIT", "对端已发 FIN，等待本端 close", "应用没关 socket，fd 与内存一起泄漏，客户端最常见的连接问题"],
          ["LAST_ACK", "本端发完 FIN，等待最后 ACK", "通常一闪而过；停住说明对端不回 ACK 或中间设备丢包"],
          ["TIME_WAIT", "主动关闭方等待 2MSL（Linux 固定 60s）", "服务端短连接多时占端口与内存；客户端出现说明短连接过于频繁"],
          ["CLOSING", "双方同时发 FIN", "罕见，双向关闭交错，各自收到 ACK 后消散"],
        ],
      },
      {
        type: "p",
        text: "关闭比建立更容易出错。主动关闭方发 FIN 进入 FIN_WAIT_1，收到 ACK 后进入 FIN_WAIT_2；被动关闭方收到 FIN 进入 CLOSE_WAIT，此时内核已经告诉应用「对端不会再发数据」，但 socket 仍然占用 fd，必须由应用调用 close 才会发出自己的 FIN。线上看到 CLOSE_WAIT 堆积，几乎一定是代码路径漏了关闭：ResponseBody 没关、InputStream 没关、异常分支提前 return。TIME_WAIT 只出现在主动关闭方，Linux 固定等待 60 秒，目的是让最后那个 ACK 有机会重发，并让旧连接的重复报文在网络中消亡，不至于污染同四元组的新连接。另一种常见误判是把 FIN_WAIT_2 当成泄漏，其实它只表示本端关了、对端还没关，内核会在 tcp_fin_timeout 到期后回收。",
      },
      {
        type: "h",
        text: "拥塞控制：cwnd 的每次涨落都有代价",
      },
      {
        type: "p",
        text: "拥塞控制的核心是 cwnd 与 ssthresh。慢启动阶段每收到一个 ACK 就把 cwnd 加一个 MSS，效果是每个 RTT 翻倍；到达 ssthresh 后进入拥塞避免，每个 RTT 约加一个 MSS，呈线性增长。收到三个重复 ACK 触发快速重传并进入快速恢复，RTO 超时则把 cwnd 打回一个 MSS、ssthresh 减半，代价是数秒的吞吐塌陷。Linux 与 Android 默认 CUBIC，以丢包为主要信号；BBR 改为估计带宽与最小 RTT，在随机丢包链路上吞吐更稳，但公平性与队列延迟仍有争议。移动网络最怕的是非拥塞丢包：无线误码被当成拥塞，窗口被砍半，用户看到的是视频突然降码率、下载忽快忽慢。另外，空闲超过一个 RTO 后 cwnd 需要重新验证，这就是「切后台再回来，第一屏特别慢」的协议层原因之一。还要分清接收窗口与拥塞窗口：前者由对端缓冲决定，后者由网络决定，实际在途字节数取两者较小值；移动端带宽剧烈抖动时，瓶颈经常落在接收缓冲而不是拥塞窗口上，盲目调大内核缓冲区反而会增加排队延迟。",
      },
      {
        type: "code",
        title: "在 socket 上把三个开关设对",
        code: `val socket = Socket().apply {
    tcpNoDelay = true          // 关掉 Nagle：请求-响应型小包必须开
    keepAlive = true           // 只影响两小时后的探测，保活 NAT 别指望它
    soTimeout = 15_000         // 读超时，避免 read 永久阻塞
    receiveBufferSize = 256 * 1024
}
// 连接超时与读超时是两个独立参数，都要设
socket.connect(InetSocketAddress(host, 443), 10_000)
socket.use {
    it.getOutputStream().write(payload)
    it.getInputStream().read(buffer)
}`,
        language: "kotlin",
      },
      {
        type: "p",
        text: "Nagle 算法要求同一连接上存在未确认的小包时，新的小包先攒着，本意是减少 41 字节的 ACK 洪水；延迟 ACK 则要求接收方等 40ms 或收到第二个段再回 ACK。两者叠加会产生经典的 40ms 台阶：客户端 write 一个小包后等 ACK，服务端等 40ms 才 ACK，客户端的第二个小包又被 Nagle 挡住。HTTP 头部与 body 分两次 write、或者请求-响应型 RPC 最容易踩到，表现是「每个请求都稳定多出几十毫秒」。OkHttp 建连后会把 TCP_NODELAY 打开，自研 socket 或 protobuf 长连接必须自己设。至于 keepalive，Linux 默认 7200 秒才发第一个探测，而运营商 NAT 的 TCP 老化常在 5 分钟量级，指望它保活不现实，长连接要靠应用层心跳或 HTTP/2 PING。顺带一提，Linux 的延迟确认还有「至少每两个满段确认一次」的规则，所以大流量下几乎看不到 40ms 台阶，只有小包交互才会被放大。",
      },
      {
        type: "code",
        title: "在设备上观察真实状态与重传",
        code: `# /proc/net/tcp 第 4 列是十六进制状态码
# 01=ESTABLISHED 06=TIME_WAIT 08=CLOSE_WAIT 0A=LISTEN
adb shell "awk 'NR>1 {c[\\$4]++} END {for (s in c) print s, c[s]}' /proc/net/tcp"

# 拥塞控制算法与收发缓冲区
adb shell cat /proc/sys/net/ipv4/tcp_congestion_control   # cubic / bbr
adb shell cat /proc/sys/net/ipv4/tcp_rmem /proc/sys/net/ipv4/tcp_wmem

# 抓包需要 root 或 userdebug 版本
adb shell "tcpdump -i any -s 0 -w /sdcard/tcp.pcap 'tcp port 443'"
adb pull /sdcard/tcp.pcap
# Wireshark: tcp.analysis.retransmission / tcp.analysis.zero_window`,
        language: "bash",
      },
      {
        type: "h",
        text: "UDP：把复杂性交回给应用",
      },
      {
        type: "p",
        text: "UDP 只保留端口与校验和，不保证顺序、不重传、没有拥塞控制，但保留报文边界，也不需要握手。它适合丢了就丢了的场景：DNS 查询、实时音视频、游戏状态同步。要在 UDP 上做可靠传输，序列号、ACK、重传缓冲、拥塞控制、路径 MTU 发现、防放大、加密全都要自己补，这正是 QUIC 的工作量，所以业务自研可靠 UDP 通常不划算。移动端用 UDP 还要注意三件事：部分运营商对 UDP 限速甚至阻断；NAT 映射超时比 TCP 更短，常见 30 秒到几分钟；单包超过路径 MTU 会被分片，而分片丢一片就等于整包重传。设计时应把应用层包控制在 1200 字节以内，路径 MTU 发现依赖 ICMP，而不少网络会过滤 ICMP，这正是「小包正常、大包卡死」的常见来源。如果业务确实需要低延迟的可靠传输，优先在 QUIC 之上做，而不是从头实现一套。",
      },
      {
        type: "list",
        items: [
          "CLOSE_WAIT 堆积：先查 ResponseBody、InputStream、Cursor 是否在所有分支都被关闭",
          "P95 耗时卡在 40ms 的整数倍：优先怀疑 Nagle 与延迟 ACK 叠加",
          "长连接约 5 分钟必断：对齐 NAT 老化与应用层心跳，不要依赖 TCP keepalive",
          "切网后全部请求失败：四元组已失效，应当重建连接池而不是重试旧连接",
          "重传率高但 RTT 正常：多半是链路误码或 MTU 黑洞，去 pcap 里看重传与大包",
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "tcp_tw_recycle 不要再开",
        text: "它依赖 per-host 的 PAWS 时间戳判断新旧包，NAT 之后大量客户端共享同一个源 IP，时间戳稍有不齐就会被判成旧包丢弃，表现为「部分用户随机连不上」。该参数已在 Linux 4.12 移除。要缓解 TIME_WAIT，用连接池、扩大端口范围、调大 tcp_max_tw_buckets，而不是动时间戳。",
      },
    ],
    interview: [
      {
        q: "TIME_WAIT 为什么必须等 2MSL？服务端 TIME_WAIT 太多怎么处理？",
        a: "两个原因：一是主动关闭方最后发出的 ACK 可能丢失，对端会重发 FIN，本端需要还在这个状态才能再回一次 ACK；二是让这条四元组上的旧重复报文在网络中自然消亡，否则新连接可能收到上一条连接的陈旧数据。Linux 把持续时间固定为 60 秒，tcp_fin_timeout 只影响 FIN_WAIT_2，不改变 TIME_WAIT。工程上不要动时间戳相关的参数，正确做法是减少短连接：用连接池与 keep-alive、把 QPS 高的服务改成 HTTP/2 或长连接、扩大本地端口范围、必要时调大 tcp_max_tw_buckets 兜底，并在监控上区分「服务端主动关闭」和「客户端主动关闭」两种来源。",
        level: "高频",
      },
      {
        q: "Nagle 和延迟 ACK 为什么会互相伤害？怎么验证？",
        a: "发送端有未确认的小包时 Nagle 会把后续小包攒住，而接收端的延迟 ACK 要等 40ms 或第二个段才回确认。写-写-读模式下，第一次写触发发送，第二次写被 Nagle 挡住，接收端又在等第二个段，双方一起等到 40ms 定时器超时。验证方式是抓包看「小包发出」与「ACK 返回」之间的固定间隔，或者把两次写合并成一次 writev 后对比 P95 是否下降。修复很简单：小包请求设 TCP_NODELAY，或者把头部与 body 合并成一次写；代价是 ACK 数量上升，在超高吞吐场景要权衡。",
        level: "高频",
      },
      {
        q: "慢启动在移动网络为什么会「重启」？这对首屏有什么影响？",
        a: "连接空闲超过一个 RTO 后，发送方无法确认当前网络还能承受多大的在途数据，RFC 7661 要求对 cwnd 做验证，通常会退回到初始窗口附近重新爬升。移动端还有额外的放大因素：App 从后台回到前台时无线链路处于 idle，第一个包要等 RRC 重建，通常多出几百毫秒到两秒；NAT 也可能已经回收了映射。所以首屏的关键不是「加大并发」，而是尽早建立连接、减少关键路径上的请求数、把可并行的资源合并，并在冷启动时对首个请求使用更宽松的超时。",
        level: "进阶",
      },
      {
        q: "CUBIC 与 BBR 的差异是什么？移动端应该选哪个？",
        a: "CUBIC 以丢包为主要拥塞信号，窗口按三次函数增长，随机丢包会被当成拥塞而误降速；BBR 则周期性地估计瓶颈带宽与最小 RTT，用二者构造发送速率，在有一定随机丢包的链路上吞吐更稳定。代价是 BBR 对浅缓冲队列不友好，多流公平性和队列延迟存在争议，v2 才引入了对公平性的修正。移动端客户端无法选择内核算法，只能通过服务端、CDN 或 QUIC（自带 BBR 类控制器）间接改善；如果自己做服务端，建议在跨运营商长肥管道上灰度 BBR，并用 P95 与重传率同时观察，而不是只看平均吞吐。",
        level: "进阶",
      },
      {
        q: "客户端拿不到 cwnd，你怎么在线上度量传输层问题？",
        a: "客户端只能测时间与结果，所以要把时间分解成 DNS、TCP 建连、TLS 握手、TTFB、body 传输五段，再叠加协议版本、是否复用连接、网络类型、运营商这些维度。传输层的异常会呈现出可识别的形状：建连时间稳定偏高说明 RTT 或 SYN 重传，TTFB 正常但 body 阶段抖动说明丢包或窗口受限，body 阶段出现长时间停顿后突然加速是典型的重传恢复。服务端可以用 ss -ti 看到 cwnd、rtt、retrans，两端用同一个 traceid 对齐，才能判断是链路问题还是服务端问题。",
        level: "系统",
      },
      {
        q: "如果必须在 UDP 上做可靠传输，需要补哪些能力？",
        a: "至少要有包序号与选择性 ACK、发送缓冲与按序重组、超时重传与快速重传、拥塞控制、流量控制、路径 MTU 发现、连接标识与迁移，以及加密和握手。还要实现防放大：服务端在验证客户端地址之前，回包不能超过请求的三倍，否则会被拿来做反射攻击。此外要考虑 NAT 重绑定、ECN、以及中间盒对 UDP 的限速。这套东西就是 QUIC 的全部工作量，任何一项缺失都会在生产环境以诡异的方式暴露，所以除非有极强的定制需求，直接采用 QUIC 比自研更划算。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "一台手机上出现大量 CLOSE_WAIT，最合理的解释是？",
        options: [
          "本端已发 FIN，正在等待对端关闭",
          "网络丢包导致 ACK 无法送达",
          "对端已经关闭连接，本端应用没有调用 close",
          "本地端口耗尽，无法完成握手",
        ],
        answer: 2,
        explanation:
          "CLOSE_WAIT 是被动关闭方收到 FIN 后、等待本端应用 close 的状态。堆积说明应用持有 socket 不放，通常是没有关闭流或 ResponseBody；本端主动关闭会进入 FIN_WAIT 系列，端口耗尽则表现为 connect 失败而非 CLOSE_WAIT。",
      },
      {
        q: "Linux 上一条主动关闭的 TCP 连接在 TIME_WAIT 停留多久？",
        options: [
          "固定 60 秒，不受 tcp_fin_timeout 影响",
          "由 RTT 动态计算，通常几百毫秒",
          "由 SO_LINGER 设置决定",
          "由 tcp_fin_timeout 决定，默认 60 秒",
        ],
        answer: 0,
        explanation:
          "Linux 用常量 TCP_TIMEWAIT_LEN 把 TIME_WAIT 固定为 60 秒，设计上覆盖 2MSL。tcp_fin_timeout 控制的是 FIN_WAIT_2 的存活时间，SO_LINGER 影响 close 的行为，都不会改变 TIME_WAIT 的持续时间。",
      },
      {
        q: "关于 Nagle 与延迟 ACK 的相互作用，哪项描述正确？",
        options: [
          "关闭 Nagle 后延迟 ACK 也会自动消失",
          "延迟 ACK 只在接收窗口满时触发",
          "Nagle 只影响大包，小包不受影响",
          "两者叠加最坏会引入约 40ms 的固定延迟，请求-响应型小包应关闭 Nagle",
        ],
        answer: 3,
        explanation:
          "接收端的延迟 ACK 最长等 40ms，发送端的 Nagle 又在等未确认小包的 ACK，两个定时器串起来就形成 40ms 级台阶。关闭 Nagle 只能消除发送端的等待，接收端仍可能延迟确认，但典型的小包往返已经不会再被叠加放大。",
      },
    ],
  },
  {
    id: "http-quic",
    domainId: "network",
    module: "协议与安全",
    title: "HTTP/2 与 HTTP/3：队头阻塞的四次搬家",
    subtitle: "协议每演进一代，都在回答同一个问题：怎样让一条链路上的请求互不拖累。",
    minutes: 40,
    difficulty: 3,
    tags: ["HTTP/2", "HTTP/3", "QUIC", "HPACK", "队头阻塞"],
    keyPoints: [
      "HTTP/1.1 的队头阻塞在应用层，6 条并发连接只是绕过，代价是握手与拥塞窗口成倍重复。",
      "HTTP/2 用二进制帧和流把请求复用到一条 TCP 连接上，但丢包仍会让所有流一起等待。",
      "HPACK 的静态表、动态表与 Huffman 编码把重复头部压到几字节，动态表也是内存与侧信道的风险源。",
      "HTTP/3 把可靠传输下沉到 QUIC，丢包只影响单条流，连接 ID 让切网后仍可迁移。",
      "0-RTT 省一个 RTT，但数据可被重放，只应承载幂等且无副作用的请求。",
    ],
    sections: [
      {
        type: "p",
        text: "HTTP/1.1 的 keep-alive 解决了「每个请求一次握手」，却没有解决「一条连接同一时刻只能有一个请求在飞」。pipelining 理论上可以排队发送，但响应必须按序返回，前面一个慢请求会把后面全部堵住，浏览器索性关掉它，改成每个域名 6 条并发连接。代价在移动端被放大：6 条连接意味着 6 次 DNS、6 次 TCP、6 次 TLS，以及 6 个各自从慢启动开始的拥塞窗口，首屏抢带宽时互相踩踏，弱网下还会彼此触发重传。这就是应用层队头阻塞的真实成本。更隐蔽的是无线状态：每新建一条连接都可能把射频从 idle 拉回 connected，6 条连接意味着 6 次这样的抖动，延迟与电量一起付账。所以 h1 时代的很多优化手段，本质上都是在绕着这条限制走：域名分片是为了多几条连接，雪碧图与内联是为了少发几个请求。",
      },
      {
        type: "h",
        text: "HTTP/2：把一条连接切成很多条流",
      },
      {
        type: "p",
        text: "HTTP/2 引入二进制分帧层：HEADERS、DATA、SETTINGS、WINDOW_UPDATE、RST_STREAM、GOAWAY、PING 各司其职，每个请求是一条 stream，stream id 的奇偶区分发起方。流控是两级的：连接级与流级各自维护窗口，初始 65535 字节，接收方通过 WINDOW_UPDATE 追加。优先级方案从依赖树改成 RFC 9218 的 urgency 与 incremental，服务端推送因收益不明已被主流浏览器移除。多路复用让并发的边际成本大幅下降，也让「按域名拆 CDN 以绕过 6 连接限制」这类老优化失去了意义。实际调优时值得关注 SETTINGS 里的几个参数：INITIAL_WINDOW_SIZE 决定每条流的起始窗口，MAX_CONCURRENT_STREAMS 限制并发流数，MAX_FRAME_SIZE 影响大响应的分片粒度。服务端把初始窗口设得太小，会让高 RTT 链路上的吞吐被窗口卡死，这也是很多 h2 接口在小文件上很快、大文件上却慢的原因。",
      },
      {
        type: "code",
        title: "确认协商结果，而不是相信配置",
        code: `# 看 ALPN 最终谈成了什么
curl -sI --http2 https://api.example.com/health | head -1
openssl s_client -connect api.example.com:443 \\
  -servername api.example.com -alpn h2 </dev/null 2>/dev/null | grep ALPN

# 用 nghttp 观察流、窗口与 SETTINGS
nghttp -nv https://api.example.com/health | grep -E 'stream|WINDOW|SETTINGS'`,
        language: "bash",
      },
      {
        type: "p",
        text: "HPACK 用三件工具压缩头部：61 项静态表覆盖最常见的名字与值，动态表按 FIFO 缓存本连接出现过的字段，Huffman 编码压缩字面量。效果是重复请求的头部常常只剩几个字节，但动态表是连接级共享状态：攻击者若能注入可控头部并观察压缩后的长度，就能做类似 BREACH 的推断；大量唯一头部还能把表撑爆，形成内存放大。所以 Authorization、Cookie 这类字段要标记为 never indexed，服务端也要用 SETTINGS_HEADER_TABLE_SIZE 限制对端可用的表大小。实现细节上有两点常被忽略：HTTP/2 要求头部名字全小写，伪头部（:method、:path、:status）必须排在普通头部之前；编码分「静态表命中」「动态表命中」「带索引字面量」「永不索引字面量」四类，压缩效果与安全性都由这个选择决定。对客户端来说，动态表命中率高的场景收益最大，而每次新建连接都要重新积累，所以连接复用对 h2 的头部开销同样关键。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "多路复用不是免费午餐",
        text: "一条 TCP 连接上的所有流共享同一个拥塞窗口与重传队列。丢一个包，内核缓冲区中它之后的字节都不能交付，所有流一起等重传——这是 HTTP/2 依然存在的传输层队头阻塞。弱网下 2% 的丢包就可能让 h2 单连接的吞吐低于 h1 的 6 条连接，这正是 HTTP/3 把可靠性下沉到 QUIC 的直接动机。",
      },
      {
        type: "h",
        text: "HTTP/3：把可靠性搬进用户态",
      },
      {
        type: "p",
        text: "QUIC 在 UDP 之上实现了流级别的可靠传输：每条 stream 独立编号、独立重传，丢包只阻塞那一条流；握手把 TLS 1.3 嵌进去，新建 1-RTT、恢复 0-RTT；连接用 connection id 标识而不是四元组，WiFi 切到蜂窝时可以迁移而不是重建。代价同样实际：部分运营商与企业网络对 UDP 443 限速甚至阻断，客户端必须保留 h2 回退；用户态逐包处理让 CPU 成本高于内核 TCP，低端机上更明显；中间盒对 QUIC 的可见性差，排障工具链也更薄。QUIC 的包号单调递增且不重用，配合 ACK 帧可以做更精确的 RTT 采样与丢包检测；拥塞控制与恢复逻辑在用户态，升级算法不必换内核，但每一行实现都要自己承担正确性。加密覆盖了几乎所有头部字段，中间盒只能看到极少信息，这既是隐私收益，也是企业网络里 QUIC 常被直接封掉的原因。还要注意阻塞边界的细微差别：QUIC 的重传以包为单位，但单条流内仍然有序，所以「流内队头阻塞」依然存在，只是不再跨流传染。",
      },
      {
        type: "p",
        text: "0-RTT 的诱惑与风险都很大：客户端用上一次的 PSK 直接附带 early data，省掉一个 RTT，但这些数据可能被攻击者截获后重放，且不具备完整的前向保密。工程共识是只让幂等且无副作用的请求走 0-RTT，服务端用一次性 token 或时间窗做防重放。发现 h3 依赖 Alt-Svc 响应头或 HTTPS 类型的 DNS 记录，客户端拿到之后下一次连接才会尝试，所以首次访问仍然是 h2，这也是「灰度开了 h3 但指标没变」的常见原因。另外，0-RTT 的数据可能在握手完成前就到达服务端，反重放窗口与时钟偏差都要在服务端处理，客户端无法单方面保证安全。",
      },
      {
        type: "code",
        title: "用 EventListener 观察协议与复用",
        code: `val client = OkHttpClient.Builder()
    // 顺序即偏好；h2 不可用时自动降级到 h1.1
    .protocols(listOf(Protocol.HTTP_2, Protocol.HTTP_1_1))
    .eventListener(object : EventListener() {
        override fun connectionAcquired(call: Call, connection: Connection) {
            val p = connection.protocol()          // h2 / http/1.1
            val reused = connection.route().socketAddress
            // 这里同时能拿到握手信息：TLS 版本、加密套件、证书链
        }
        override fun responseHeadersStart(call: Call) {
            // 记录 TTFB，与 dns/connect/secureConnect 的时间戳相减得到分段耗时
        }
    })
    .build()`,
        language: "kotlin",
      },
      {
        type: "table",
        headers: ["维度", "HTTP/1.1", "HTTP/2", "HTTP/3"],
        rows: [
          ["传输层", "TCP", "TCP", "QUIC（UDP）"],
          ["多路复用", "无，pipelining 事实废弃", "流级复用", "流级复用"],
          ["头部压缩", "无", "HPACK", "QPACK"],
          ["丢包影响", "当前请求与后续排队", "所有流一起等待", "仅受影响的流"],
          ["新建连接", "TCP 1 RTT + TLS 1~2 RTT", "同左", "1 RTT，TLS 1.3 内嵌"],
          ["连接迁移", "不支持", "不支持", "支持，靠 connection id"],
        ],
      },
      {
        type: "p",
        text: "Android 上的落地和很多人想的不一样：OkHttp 至今没有正式支持 HTTP/3，真正跑 QUIC 的是 Cronet（Chromium 网络栈）以及 WebView 与 Chrome 自身。这意味着同一个 App 里可能存在两套协议栈和两套连接池。是否启用 h3 不该由版本号决定，而应看分域名、分运营商的实测成功率与 TTFB：h3 在 UDP 受限网络上的失败表现为建连超时，若没有快速回退，反而比 h2 更慢。另一个现实约束是灰度：Cronet 的 QUIC 行为受 Alt-Svc 缓存、DNS 的 HTTPS 记录与本地网络策略共同影响，同一个用户在 WiFi 与蜂窝下可能协商出不同结果，统计时必须按网络类型分组。如果确定要上，优先从 CDN 静态资源或视频域名开始灰度，不要一开始就压在主接口上。",
      },
      {
        type: "list",
        items: [
          "用 ALPN 的实际结果确认协商到 h2 还是 h3，不要靠配置推断",
          "h3 失败必须能在一个超时周期内回退 h2，否则首屏比不用更慢",
          "同一域名不要维护多套连接池，注意 Cronet 与 OkHttp 的边界",
          "弱网下先看丢包对流的影响，而不是一味提高并发数",
          "确认 CDN 边缘真的开了 QUIC，否则 Alt-Svc 只是空头支票",
        ],
      },
      {
        type: "p",
        text: "度量上至少要区分「连接建立」与「请求往返」：复用时没有 DNS、TCP、TLS，TTFB 才是主指标；新建连接则要看协议协商结果、TLS 版本、是否命中会话恢复。再往下拆，h2 的 GOAWAY 与 RST_STREAM 错误码、h3 的连接关闭原因、单条流被阻塞的时长，都是能直接指向根因的信号。把这些按网络类型和协议版本切片，才能回答「升级 h3 到底有没有用」这个问题。还要看分母：如果九成请求都复用了连接，握手优化对整体 TTFB 的影响上限只有一成，此时更值得投入的是服务端处理时间与 CDN 命中率。指标还要能回溯到具体连接：把 traceid 与连接标识打进日志，才能在 pcap、代理时间线和埋点之间对齐同一次请求。",
      },
    ],
    interview: [
      {
        q: "HTTP/2 已经多路复用了，为什么还会有队头阻塞？",
        a: "HTTP/2 解决的是应用层排队：多个请求的帧可以交错发送，慢响应不会阻塞后面的请求。但底层仍是一条 TCP 字节流，内核必须按序交付，任何一个段丢失，它之后的所有字节都要等重传，所有流一起停住。也就是说 h2 把队头阻塞从「请求级」下移到了「传输级」。HTTP/3 把每条流的有序性下沉到 QUIC，丢包只影响那一条流，才真正消除了跨流阻塞。理解这个区别，才能解释为什么弱网下 h2 不一定比 h1 快。",
        level: "高频",
      },
      {
        q: "HPACK 的动态表解决什么问题？为什么敏感头不能进去？",
        a: "动态表把本连接出现过的头部字段缓存成索引，后续请求只发一个整数索引，配合静态表和 Huffman 编码，重复头部可以从几十字节压到两三字节。代价是它成为连接级的共享状态：如果攻击者能注入一段可控内容并观察压缩后的长度，就有可能逐字节推断出同一连接里的秘密，这就是 BREACH 类攻击的思路；同时大量唯一头部会把表撑大，造成内存放大。因此 Authorization、Cookie 要用 never indexed 的编码，服务端也应限制 HEADER_TABLE_SIZE，并在代理层剥离不可信头部。",
        level: "高频",
      },
      {
        q: "0-RTT 的风险是什么？哪些请求可以走 0-RTT？",
        a: "0-RTT 用上一次会话的 PSK 直接加密 early data，客户端不必等握手完成就能发请求，代价有三个：数据可能被攻击者录下后重放，因为服务端没有新鲜的随机数参与；early data 只受 PSK 保护，不能提供完整的前向保密；它基于旧连接的状态，可能与服务端当前状态不一致。所以只应让幂等、无副作用且不涉及敏感信息的请求走 0-RTT，例如 GET 静态资源；服务端还要用一次性 token、时间窗或 nonce 去重。支付、下单、修改类请求一律等 1-RTT 完成。",
        level: "进阶",
      },
      {
        q: "HTTP/3 为什么选 UDP？运营商对 UDP 不友好怎么办？",
        a: "选 UDP 是为了绕开内核 TCP 的僵化：QUIC 在用户态实现，可以更快迭代拥塞控制、流级重传与连接迁移，也不必受 TCP 队头阻塞的约束；同时 UDP 没有握手，QUIC 自己用 TLS 1.3 完成握手和加密。代价是中间盒对 UDP 的处理远不如 TCP 成熟：部分网络限速、阻断或对其做 QoS 降级，NAT 映射也更短。工程上要做的是保留 h2 作为回退、用 Alt-Svc 渐进发现、在失败时快速放弃而不是反复重试，并按网络和运营商统计 h3 的成功率，把「是否启用」做成数据驱动的开关。",
        level: "进阶",
      },
      {
        q: "线上 h2 出现大量 GOAWAY 或 RST_STREAM，你怎么定位？",
        a: "先分清两者语义：GOAWAY 是连接级关闭，常见于服务端优雅重启、连接存活过久超过 max requests 或并发流上限、以及负载均衡摘除节点；RST_STREAM 是单流取消，可能是客户端主动取消（超时、页面退出）、服务端拒绝（REFUSED_STREAM 表示未处理，可以安全重试）或流控违规。OkHttp 对 REFUSED_STREAM 这类明确未处理的错误会自动重试，对 CANCEL 不会。定位时把错误码、连接年龄、同连接上的请求数、服务端发布时间对齐，再决定是调大连接寿命、加连接预热，还是修客户端的取消逻辑。",
        level: "系统",
      },
      {
        q: "怎么判断一个 App 该不该上 HTTP/3？",
        a: "不看版本号，看数据。先按域名和运营商统计 h3 的建连成功率、TTFB 分位数、失败后回退的比例，再和同条件下的 h2 对比；同时关注弱网场景（高丢包、高 RTT）是否真的改善，因为那是 h3 的主要收益区。还要评估成本：引入 Cronet 会带来包体积、协议栈双份维护、抓包与排障工具的变化。合理的路径是小流量灰度、按网络类型开关、保留一键回退，等 h3 的成功率稳定高于 h2 且 TTFB 有可解释的下降，再扩大比例。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "HTTP/2 的队头阻塞根源在哪里？",
        options: [
          "HPACK 压缩表的锁竞争",
          "TCP 字节流必须按序交付，丢包会阻塞其后所有数据",
          "浏览器对每个域名只允许 6 条连接",
          "服务端只能单线程处理请求",
        ],
        answer: 1,
        explanation:
          "h2 的帧可以交错，但底层是一条 TCP 字节流，内核按序交付，任何一段丢失都会让其后的所有流等待重传。6 连接限制是 h1 时代的问题，HPACK 也不引入跨流阻塞。",
      },
      {
        q: "QPACK 相对 HPACK 的关键改动是什么？",
        options: [
          "取消 Huffman 编码以降低 CPU",
          "用静态表完全替代动态表",
          "把动态表的插入与确认显式化，使乱序交付时不必无限阻塞",
          "强制不压缩 Cookie 与 Authorization",
        ],
        answer: 2,
        explanation:
          "QUIC 的流是乱序交付的，如果动态表更新像 HPACK 那样隐式依赖顺序，后来的流可能引用还没到达的表项。QPACK 用独立的编码器流显式传递插入指令，并用 blocked streams 上限控制等待，从而在乱序下仍能正确解码。",
      },
      {
        q: "下面哪类请求最适合走 0-RTT？",
        options: [
          "获取公开静态资源的幂等 GET",
          "支付下单的 POST",
          "修改密码的 PUT",
          "上传用户隐私照片",
        ],
        answer: 0,
        explanation:
          "0-RTT 的 early data 可被重放且不具备完整前向保密，只适合幂等、无副作用、非敏感的请求。支付、改密、上传都可能因重放造成实际损失，必须等完整握手完成。",
      },
    ],
  },
  {
    id: "tls-security",
    domainId: "network",
    module: "协议与安全",
    title: "TLS 1.3 与证书体系",
    subtitle: "加密只解决「别人看不懂」，证书与配置才决定「对面是谁」。",
    minutes: 38,
    difficulty: 3,
    tags: ["TLS 1.3", "证书链", "SNI", "证书锁定", "网络安全配置"],
    keyPoints: [
      "TLS 1.3 把完整握手压到 1-RTT、恢复可到 0-RTT，同时删掉了 RSA 密钥交换、CBC 和重协商。",
      "证书校验 = 链式签名 + 有效期 + 主机名（SAN）+ 用途（EKU），少任何一项都可能被中间人利用。",
      "SNI 在 ClientHello 里明文传输，它决定服务端出示哪张证书，也是域名泄露与封锁的入口。",
      "证书锁定应锁 SPKI 并至少保留一个备份 pin，再设置过期时间，否则一次换证就能让旧版本全线失败。",
      "Android 7 起用户安装的 CA 默认不被 App 信任，这挡住了部分中间人，也让抓包必须改配置或 root。",
    ],
    sections: [
      {
        type: "p",
        text: "移动端的 TLS 问题通常走两个极端：要么在首屏时间线上悄悄占掉一两个 RTT，要么在某个版本发布后让全部用户同时无法登录。前者是性能问题，后者几乎总是证书与信任配置的问题。TLS 保证的是「传输内容别人看不懂」，而「对面是谁」完全依赖证书链、主机名与信任锚的校验。把这两件事分开看，很多「HTTPS 偶发失败」就能迅速收敛到具体环节：是握手协商失败，是链不完整，还是主机名对不上。这三类错误在客户端表现相似，处置方式却完全不同，所以第一步永远是把错误码和发生阶段记录下来，而不是先去改超时。",
      },
      {
        type: "h",
        text: "TLS 1.3 省掉的不只是一个 RTT",
      },
      {
        type: "p",
        text: "TLS 1.3 的完整握手只有一个往返：ClientHello 带上 key_share、supported_versions、SNI、ALPN 与签名算法列表；服务端回 ServerHello 与自己的 key_share，随后把 EncryptedExtensions、Certificate、CertificateVerify、Finished 全部放进加密通道，客户端验证后回 Finished。整个过程中客户端只等一个往返，之后立刻可以发送应用数据，这也是 TLS 1.3 在高 RTT 移动网络上的主要收益。中间那一段从明文变成密文，既保护了证书身份，也让按证书字段做策略的中间盒失效。密钥由 HKDF 逐层派生，早期数据用 PSK 派生的密钥，因此不具备完整的前向保密。被删掉的东西同样重要：RSA 密钥交换、CBC 模式、压缩、重协商全部移除，攻击面明显缩小，代价是极老的客户端与服务端无法再互操作，中间盒若仍按明文证书字段做策略也会失效。0-RTT 虽然快，但它的密钥只由 PSK 派生，录下流量的人拿到 PSK 就能解开，因此只适合幂等请求。",
      },
      {
        type: "table",
        headers: ["维度", "TLS 1.2", "TLS 1.3"],
        rows: [
          ["完整握手", "2-RTT", "1-RTT，恢复可 0-RTT"],
          ["密钥交换", "RSA 或 (EC)DHE", "仅 (EC)DHE，前向保密"],
          ["对称算法", "CBC、GCM、ChaCha20", "仅 AEAD（GCM、ChaCha20-Poly1305）"],
          ["证书可见性", "部分明文", "ServerHello 之后全部加密"],
          ["重协商", "支持", "移除，改用 KeyUpdate"],
          ["会话恢复", "Session ID / Ticket", "PSK + Ticket，支持早期数据"],
        ],
      },
      {
        type: "code",
        title: "用 openssl 复现一次真实握手",
        code: `# 指定 SNI 与 ALPN，强制 TLS 1.3，并打印证书关键字段
echo | openssl s_client -connect api.example.com:443 \\
  -servername api.example.com -alpn h2 -tls1_3 2>/dev/null \\
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName

# 看协商结果：协议版本、加密套件、是否命中会话恢复
echo | openssl s_client -connect api.example.com:443 \\
  -servername api.example.com 2>/dev/null | grep -E 'Protocol|Cipher|Reused'`,
        language: "bash",
      },
      {
        type: "h",
        text: "证书链：少一张中间证书就少一批用户",
      },
      {
        type: "p",
        text: "证书校验是一条链：叶子证书由中间 CA 签发，中间 CA 由根 CA 签发，根证书在系统信任库里。服务端必须把中间证书一起下发。只发叶子时，桌面浏览器可能靠 AIA 扩展自动补齐，Android 的 PKIX 构建器却不会去取，结果是「Chrome 能打开、App 报证书错误」，而且往往只影响部分机型或部分网络。主机名校验看 SAN 而不是 CN，通配符只匹配一级标签，`*.example.com` 匹配不了 `a.b.example.com`；扩展密钥用法必须是 serverAuth。吊销状态在移动端基本不查，OCSP 会带来额外请求与隐私问题，所以证书锁定成了重要的补充手段。链构建还依赖系统时间与中间证书的有效期，一次中间 CA 过期就足以让所有经过它的证书同时失效，这类故障在监控上应表现为「同一签发者的站点成片失败」。",
      },
      {
        type: "list",
        items: [
          "先用 openssl 确认服务端是否下发完整链，而不是只看浏览器地址栏；中间证书过期同样会让整条链失效",
          "确认证书 SAN 覆盖实际请求域名，注意通配符只有一级",
          "确认系统时间准确，时钟偏差会让「未生效」或「已过期」直接报错",
          "确认 pin 里至少有一个未过期的新证书或中间 CA 公钥",
          "确认 release 构建没有信任 user CA、没有 trust-all 的 TrustManager、也没有把 debug 配置带进正式包，三者任意一条都会让锁定失去意义",
        ],
      },
      {
        type: "h",
        text: "SNI、ALPN 与证书锁定",
      },
      {
        type: "p",
        text: "SNI 在 ClientHello 里明文传输，服务端据此选择证书与后端，虚拟主机和 CDN 都依赖它；它同时泄露了用户访问的域名，并可被用来按域名阻断。ECH 把 SNI 用 DNS 取回的公钥加密后传输，能挡住被动观察，但需要 DNS 侧配合，且目标 IP 依然可见。ALPN 在同一轮握手里协商 h2 或 http/1.1，协商失败会静默降级，这也是「协议升级没生效」的常见原因。证书锁定有三种落点：OkHttp 的 CertificatePinner、网络安全配置里的 pin-set、以及自写 TrustManager，最后一种最容易写出「信任一切」的事故。锁定的对象应该是公钥的 SPKI 摘要而不是整张证书，这样换证但复用密钥时不会中断。锁定位置也要选对：锁叶子证书的灵活性最差，锁中间 CA 的覆盖范围最广但风险集中，多数团队选择叶子加中间 CA 各一个 pin，再配一个下一期公钥。如果中间 CA 是公共 CA，锁它的风险与收益都要重新评估，因为它签发的范围远大于你的站点。",
      },
      {
        type: "code",
        title: "给 OkHttp 加上可轮换的锁定",
        code: `val pinner = CertificatePinner.Builder()
    // 锁 SPKI 的 SHA-256，不是整张证书的 DER
    .add("api.example.com", "sha256/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
    // 备份 pin：轮换期间新旧两张都能通过，避免一次换证全员掉线
    .add("api.example.com", "sha256/BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=")
    .build()

val client = OkHttpClient.Builder()
    .certificatePinner(pinner)
    .connectionSpecs(listOf(ConnectionSpec.RESTRICTED_TLS))   // 只保留现代套件
    .eventListener(object : EventListener() {
        override fun secureConnectEnd(call: Call, handshake: Handshake?) {
            handshake?.let {
                val version = it.tlsVersion        // TLSv1.3
                val suite = it.cipherSuite
                val leaf = it.peerCertificates.firstOrNull()
            }
        }
    })
    .build()`,
        language: "kotlin",
      },
      {
        type: "callout",
        tone: "danger",
        title: "proceed 一次，HTTPS 就白做了",
        text: "WebView 的 onReceivedSslError 里调用 handler.proceed() 等于接受任意证书错误，中间人只需要一张自签证书就能读走全部内容。正确做法是 cancel 并上报，同时把 pin 的过期时间纳入发版检查：pin 过期不会让构建失败，只会在某天让线上安静地全量失败。把 pin 的到期时间写进发布检查单，并让监控能在到期前一周报警，成本远低于一次全量事故。证书到期日与 pin 到期日放在同一个日历里管理，是最容易坚持的做法。",
      },
      {
        type: "p",
        text: "Android 的网络安全配置把上述策略变成声明式：base-config 控制默认的明文与信任锚，domain-config 可以按域名细化，debug-overrides 只在 debuggable 构建里生效，pin-set 支持设置过期时间。三个容易踩的默认值：API 28 起明文默认禁止；API 24 起用户安装的 CA 默认不被 App 信任；WebView 遵循同一份配置，但 H5 里的混合内容还需要单独处理。发布前用 aapt 或反编译确认最终合并的配置，比读源码可靠，因为构建变体与库清单都可能覆盖它。还有一个细节：自定义 WebViewClient 时若重写 onReceivedClientCertRequest 或使用自签证书，务必确认没有绕过默认的信任链校验，双向认证场景尤其容易写出「只校验了有没有证书」的逻辑。配置合并的顺序也要留意：manifest 的 usesCleartextTraffic、库自带的 networkSecurityConfig、以及构建变体的覆盖，最终只有一个生效，冲突时以优先级高者为准却不会有任何提示。",
      },
      {
        type: "p",
        text: "度量上把 secureConnectStart 到 secureConnectEnd 单独打点，与 DNS、TCP 建连分开，再记录协商到的 TLS 版本、加密套件、是否命中会话恢复。换证是高风险操作：新旧证书要有重叠期，pinning 要提前一个版本埋入新 pin，灰度按版本与地区分批，服务端准备好双证书。证书过期监控放在网关与服务端做，不要依赖客户端硬编码日期；同时给 pin 失败单独设一个告警指标，它涨起来通常意味着证书或代理出了问题，而不是用户网络差。会话恢复率也值得单列：它掉下来往往说明客户端在频繁重建连接，或者服务端与会话票据的密钥轮换过于激进。",
      },
    ],
    interview: [
      {
        q: "TLS 1.3 为什么删掉 RSA 密钥交换？",
        a: "RSA 密钥交换把预主密钥用服务端公钥加密后传过去，一旦服务端私钥泄露，攻击者可以解密此前录下的全部流量，没有前向保密。TLS 1.3 只保留 (EC)DHE，每次握手生成临时密钥对，会话密钥与长期私钥解耦；身份认证改由 CertificateVerify 里的签名完成。顺带删掉 CBC、RC4、压缩和重协商，是因为它们各自有明确的攻击历史（填充预言、压缩侧信道、重协商漏洞），保留它们只会扩大攻击面。代价是握手计算量略增，以及必须正确处理中间盒对旧版本的兼容。",
        level: "高频",
      },
      {
        q: "客户端校验证书时少做一步会发生什么？",
        a: "只验签名不验主机名，任何一张受信任 CA 签发的证书都能冒充目标站点；不验有效期，过期或被回滚的证书仍然可用；不校验 EKU，就可能接受只应用于其他用途的证书；信任 user CA，则装一个代理根证书就能解密全部流量。正确顺序是先按信任锚构建并验证链，再检查有效期与吊销状态，最后用 SAN 匹配主机名。Android 的默认实现已经做了这些，问题往往出在自写 TrustManager、自定义 HostnameVerifier 或 debug 配置泄漏到 release。",
        level: "高频",
      },
      {
        q: "证书锁定应该锁什么？怎么避免把自己锁死？",
        a: "锁 SPKI 的 SHA-256，而不是整张证书：前者在换证但复用密钥时仍然有效，后者只要证书一换就失效。至少要放两个 pin，一个是当前证书链上的公钥（叶子或中间 CA），另一个是下一套即将启用的公钥，这样轮换期新旧都能通过。还要设置 expiration 并纳入发版节奏，让旧版本在 pin 失效前自然淘汰。上线前用真实证书验证，监控 pin 失败率并配置告警；不要锁根证书，因为根的公钥和有效期都不在你的控制范围内。",
        level: "进阶",
      },
      {
        q: "SNI 为什么重要？ECH 解决了什么，又没解决什么？",
        a: "SNI 决定服务端出示哪张证书、路由到哪个后端，同一 IP 上的多域名与 CDN 都靠它工作。它在 ClientHello 里明文传输，所以被动观察者能知道你访问了哪个域名，审查系统也能据此阻断。ECH 把真实 SNI 用 DNS 发布的公钥加密后放进 outer SNI，只有持有私钥的服务端能解开，从而隐藏域名。它没解决的是：目标 IP 仍然可见，流量特征仍然可分析，而且需要 DNS 侧正确发布 HTTPS 记录、客户端与服务端同时支持，落地成本高、覆盖率有限。",
        level: "进阶",
      },
      {
        q: "App 里既要支持抓包调试，又不能削弱线上安全，怎么做？",
        a: "用构建变体隔离：debug 的网络安全配置通过 debug-overrides 信任 user CA，release 保持只信任系统 CA；pinning 在 debug 变体里关闭或换成测试 pin，绝不能靠运行时开关。代理配置也只在 debug 生效，且不要把它写进 release 的 manifest。团队层面把「抓包配置」当成测试基础设施维护，纳入代码审查，定期用 release 包验证一次 pin 是否仍然有效，避免某次依赖升级悄悄改了信任锚。",
        level: "系统",
      },
      {
        q: "线上突然大面积 handshake failed，你的排查顺序是什么？",
        a: "先看分布：集中在某个 App 版本、某个系统版本、某个运营商还是全量，这决定了是客户端配置还是服务端证书。然后验证服务端：用 openssl 检查证书链是否完整、SAN 是否覆盖、是否刚换过证书或中间 CA，确认 TLS 版本与套件没有被安全策略误伤。接着查客户端：pin 是否过期、是否有人改了 Network Security Config、系统时间是否异常。最后看中间链路：企业代理、CDN 边缘、以及是否有人在链路上做了 TLS 拦截。历史上最典型的一次是根证书交叉签名到期，表现为老设备全挂而新设备正常，这类问题只能靠「按系统版本切片」快速识别。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "不带 PSK 的 TLS 1.3 完整握手需要几个 RTT？",
        options: ["0", "1", "2", "3"],
        answer: 1,
        explanation:
          "TLS 1.3 把 ServerHello 之后的所有握手消息合并进一个飞行往返，客户端收到后即可发出加密请求，因此是 1-RTT。0-RTT 只用于会话恢复的早期数据，2-RTT 是 TLS 1.2 的完整握手。",
      },
      {
        q: "OkHttp 的 CertificatePinner 默认校验的对象是？",
        options: [
          "整张证书 DER 编码的 SHA-256",
          "证书链根证书的指纹",
          "域名与证书 CN 的哈希",
          "公钥 SubjectPublicKeyInfo 的 SHA-256",
        ],
        answer: 3,
        explanation:
          "pin 的语义是「我信任这把公钥」，因此计算的是 SPKI 的摘要。这样在证书续期但密钥复用时 pin 依然有效；锁整张证书会导致每次换证都必须发版。",
      },
      {
        q: "Android 7.0 起，应用默认信任哪些 CA？",
        options: [
          "系统预置 CA 与用户安装的 CA",
          "仅系统预置 CA，用户 CA 需要显式配置",
          "仅用户安装的 CA",
          "由服务端证书的 CA 决定",
        ],
        answer: 1,
        explanation:
          "从 API 24 开始，应用的默认信任锚只包含系统 CA；用户通过设置安装的 CA 不再自动被信任。抓包需要在网络安全配置里声明信任 user 证书，或把证书装进系统分区。",
      },
    ],
  },
  {
    id: "dns-cdn",
    domainId: "network",
    module: "协议与安全",
    title: "DNS 解析与 CDN 调度",
    subtitle: "一次解析决定了你连到哪台机器，也决定了后面所有的延迟。",
    minutes: 34,
    difficulty: 2,
    tags: ["DNS", "HTTPDNS", "CDN", "Anycast", "缓存"],
    keyPoints: [
      "解析链路上每一跳都在缓存，TTL 只约束缓存时长，不约束客户端进程内的地址缓存。",
      "LocalDNS 的出口 IP 常常不代表用户位置，CDN 按它调度会把用户分到错误的边缘节点。",
      "HTTPDNS 绕过 LocalDNS 劫持，却丢失了 ECS 信息，需要服务端按真实客户端 IP 兜底调度。",
      "Anycast 让同一 IP 在多地宣告，能吸收攻击并缩短 RTT，但路由变化可能打断长连接。",
      "弱网缓存要分层：HTML 协商缓存、静态资源 immutable、接口 stale-while-revalidate。",
    ],
    sections: [
      {
        type: "p",
        text: "DNS 是首屏时间线上第一个可能出问题的环节，也是最少被监控的环节。移动端冷启动解析一个域名通常要 20 到 120 毫秒，遇到 LocalDNS 递归慢或丢包会到秒级；更麻烦的是解析结果可能被劫持、被污染，或者返回一个离用户很远的节点。用户感知到的只是「有时打得开、有时打不开」，而日志里只有一句 UnknownHostException，既没有解析耗时也没有返回的地址，排查几乎无从下手。把解析链路和调度机制拆开看，这类问题才有解释。客户端能做的其实不少：启动时并发预解析关键域名、复用已有连接跳过解析、对解析失败做一次带超时的重试，都能把这几十毫秒省下来或藏起来。",
      },
      {
        type: "h",
        text: "递归与权威：一次解析经过谁",
      },
      {
        type: "p",
        text: "客户端只和递归解析器打交道：它把域名交给 LocalDNS 或公共 DNS，递归服务器负责从根、顶级域一路问到权威服务器，这个过程是迭代的——每一级只告诉你「下一步去问谁」。答案沿途被各级缓存，TTL 递减；查不到时也会缓存否定结果，时长由 SOA 记录决定。CNAME 会让查询链变长，每多一层就多一次查询与一份延迟，而且 CNAME 不能与 A、MX 等其他记录共存于同一个名字。TTL 设得太长，故障切换慢；设得太短，解析量和首包延迟都上升，这是一个需要按业务重要性权衡的参数。根服务器全球只有十几组，靠 Anycast 铺出上千个实例，所以正常情况下从根问到权威的总延迟在一百毫秒量级，明显偏高时先怀疑某一级超时重试，而不是链路慢。",
      },
      {
        type: "code",
        title: "把解析过程完整走一遍",
        code: `# 从根开始逐级迭代，看清每一跳的延迟
dig +trace api.example.com

# 指定递归服务器，对比不同出口的调度结果
dig @223.5.5.5 api.example.com +short
dig @8.8.8.8 api.example.com +short

# 查看 HTTPS 记录：h3 与 alpn 的发现入口
dig api.example.com HTTPS +short

# 只测解析耗时
curl -o /dev/null -s -w 'dns=%{time_namelookup}\\n' https://api.example.com/health`,
        language: "bash",
      },
      {
        type: "p",
        text: "移动端还有几件 PC 上不常见的事。设备可能同时连着 WiFi 与蜂窝，两套网络各有自己的 DNS 与路由，Android 从 10 开始支持按网络解析；Android 9 引入的 Private DNS 会把查询升级成 DoT，运营商再也看不到明文查询，但也让基于 DNS 的劫持检测失效，客户端只能靠比对多来源解析结果来判断异常。连上强制门户的 WiFi 时，所有请求会被 302 到登录页，客户端若不做校验会把登录页当成业务响应缓存下来。IPv6 普及后，AAAA 记录指向的地址在某些网络不可达，Happy Eyeballs 会用约 250 毫秒的延迟并发尝试 IPv4，避免用户干等。这些机制叠在一起，意味着同一个域名在不同网络、不同时刻可能解析出完全不同的结果，测试时只在一个 WiFi 下验证是远远不够的。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "TTL 调短不等于切流立刻生效",
        text: "改小 TTL 只影响递归缓存，客户端进程内的地址缓存、已建立的连接池、以及 HTTP/2 的长连接都不会因此失效。真正要快速切流，得靠多 IP 重试、连接层主动重建、以及 HTTPDNS 的主动刷新；把 TTL 从 600 改成 30 只是必要条件之一。真正可控的是让客户端支持多 IP 并发与失败切换，这样即使拿到旧地址，也能在一个连接超时内纠正。",
      },
      {
        type: "h",
        text: "HTTPDNS：绕过 LocalDNS 的代价",
      },
      {
        type: "p",
        text: "HTTPDNS 用一条 HTTPS 请求向自家服务换取 IP 列表，客户端拿到后直接连 IP，HTTP 的 Host 头与 TLS 的 SNI 仍然使用域名，所以证书校验不受影响。它解决了三件事：LocalDNS 劫持与错误 NXDOMAIN、跨网调度、以及解析结果可观测。代价也同样明确：丢掉了 LocalDNS 的出口位置信息，CDN 无法判断用户真实位置，需要服务端按客户端 IP 或 ECS 兜底；多了一次网络请求，启动路径变长；HTTPDNS 服务本身成了新的单点，必须有本地缓存与 LocalDNS 降级。只上线 HTTPDNS 而不改调度策略，经常出现「解析准了但节点更远了」的反效果。所以 HTTPDNS 必须和调度系统一起改：服务端拿到真实客户端 IP 后重新选节点，或者让客户端把粗略位置一并上报。",
      },
      {
        type: "p",
        text: "CDN 的调度手段不止一种：DNS 层面用 CNAME 把域名交给 CDN 的 GSLB，按递归出口 IP 或 ECS 返回不同节点；HTTP 层面用 302 做二次调度，把用户导向更合适的边缘；网络层面用 Anycast，让同一 IP 在多地宣告，由 BGP 选最近入口。Anycast 的好处是抗攻击与低延迟，坏处是路由可能抖动：一条 TCP 连接的四元组被送到另一台设备，通常直接 RST，所以长连接与 Anycast 要谨慎搭配。调度精度与稳定性永远在互相拉扯，宁可让少量用户连远一点，也不要让路由频繁变化。实际部署里常见组合是「DNS 做粗调度 + 302 做细调度 + Anycast 做入口」，每一层都保留降级路径。",
      },
      {
        type: "table",
        headers: ["缓存层级", "谁在缓存", "是否严格遵循 TTL", "失效方式"],
        rows: [
          ["App 进程内", "自定义 Dns、HTTPDNS SDK", "看实现，通常自己设过期", "重启进程或主动清空"],
          ["系统解析器", "libc / libcore 地址缓存", "不保证，可能长于记录 TTL", "进程重启或系统策略"],
          ["递归解析器", "运营商或公共 DNS", "遵循 TTL，并缓存否定结果", "TTL 到期"],
          ["权威服务器", "域名持有者的 NS", "TTL 的源头", "改记录并等旧 TTL 过期"],
        ],
      },
      {
        type: "code",
        title: "在 OkHttp 上接 HTTPDNS 并保留降级",
        code: `class HttpDnsClient(
    private val api: HttpDnsApi,
    private val fallback: Dns = Dns.SYSTEM,
) : Dns {
    private data class Entry(val ips: List<InetAddress>, val expireAt: Long)
    private val cache = ConcurrentHashMap<String, Entry>()

    override fun lookup(hostname: String): List<InetAddress> {
        val now = SystemClock.elapsedRealtime()
        cache[hostname]?.takeIf { it.expireAt > now }?.let { return it.ips }
        return try {
            val ips = api.resolve(hostname).map(InetAddress::getByName)
            if (ips.isEmpty()) fallback.lookup(hostname)
            else ips.also { cache[hostname] = Entry(it, now + 60_000) }
        } catch (e: IOException) {
            // HTTPDNS 抖动时必须降级，否则一次接口故障等于全站不可用
            fallback.lookup(hostname)
        }
    }
}`,
        language: "kotlin",
      },
      {
        type: "h",
        text: "弱网下的缓存策略",
      },
      {
        type: "p",
        text: "缓存要先分清资源类型。HTML 入口用 no-cache 加 ETag，保证每次校验但命中时只回 304，省掉 body；带内容哈希的 JS、CSS、图片用一年期的 immutable，靠文件名换版本；接口数据用短 max-age 配合 stale-while-revalidate，先返回旧数据再后台刷新，弱网下用户至少能看到内容。stale-if-error 让 CDN 在回源失败时继续供旧副本，是故障期间最有效的兜底之一。OkHttp 侧要处理 onlyIfCached 未命中返回 504 的情况，并区分 cacheResponse 与 networkResponse，否则「离线可读」很容易变成白屏。缓存还要有容量与淘汰策略：磁盘缓存无限增长会拖慢启动，过期的离线包占着空间却永远不被读到，都是常见的隐性成本。度量解析质量则需要三样东西：解析耗时、解析结果的分布、以及解析结果与实际连接 IP 的对应关系。把这三项按运营商、地域、网络类型切片，异常会非常明显：某个运营商突然全部解析到同一个 IP，通常是劫持；某地解析结果长期指向远端节点，通常是 ECS 缺失或 GSLB 配置错误。客户端还要记录「解析成功但连接失败」的比例，它往往指向 DNS 污染或返回了不可达的地址；这个比例在某个运营商突然升高时，优先怀疑解析被改写而不是节点故障。",
      },
      {
        type: "list",
        items: [
          "先在客户端区分「解析失败」与「连接失败」，两者的处置完全不同",
          "对比 HTTPDNS 与 LocalDNS 的返回，确认不是单侧异常",
          "检查递归出口与 CDN 节点归属，验证调度是否符合预期",
          "IPv6 环境单独验证，排除 AAAA 黑洞导致的长时间等待",
          "确认缓存层级与 TTL，避免用「改 DNS」期待立即生效",
        ],
      },
    ],
    interview: [
      {
        q: "递归解析和迭代解析有什么区别？",
        a: "客户端对递归解析器提出的是递归请求：你负责给我最终答案，中间过程我不管。递归解析器对根、顶级域、权威服务器发起的是迭代请求：每一级只返回下一步该问谁，由递归器自己继续追。缓存主要发生在递归器这一层，TTL 决定它能复用多久；否定答案也会被缓存，时长由 SOA 的最小值决定。理解这个分工，就能解释为什么「权威改了记录但用户没生效」——中间层还在用旧缓存。",
        level: "高频",
      },
      {
        q: "用了 HTTPDNS，为什么还要保留 LocalDNS 降级？",
        a: "HTTPDNS 是一条额外的 HTTPS 请求，它可能超时、被限流、被所在网络阻断，首次启动时也没有本地缓存可读；如果此时没有降级，等于把 DNS 这个基础设施换成了一个更强的单点。降级还能覆盖 HTTPDNS 返回的 IP 全部不可达的情况：要么换 IP 重试，要么回退系统解析。工程上一般做成三级：内存缓存、本地持久化缓存、HTTPDNS、LocalDNS，逐级兜底，并为每一级记录命中率与失败原因。",
        level: "高频",
      },
      {
        q: "CDN 为什么会把用户调度到很远的节点？",
        a: "因为调度依据通常是递归解析器的出口 IP，而不是用户的真实位置。用户配了 8.8.8.8、或用运营商的集中 NAT 出口时，CDN 看到的是一台中心城市机房的地址，于是把用户指到那个机房的节点。另外，GSLB 的 IP 库可能过期，或者根本没启用 EDNS Client Subnet。解决办法是让递归器把用户子网通过 ECS 传下来，或者用 HTTPDNS 让服务端直接看到客户端 IP 做调度；再不行就用 302 二次调度，在 HTTP 层纠正一次。",
        level: "进阶",
      },
      {
        q: "TTL 应该怎么设？",
        a: "按「变更频率 × 故障切换要求」来定。稳定不变的服务可以设 300 到 3600 秒，减少解析量与首包延迟；需要快速切流的域名设 30 到 60 秒，但要接受解析量上升。计划内的迁移要提前把 TTL 降下来，等旧值过期后再切，切完再调回去，否则切换瞬间仍有大量客户端拿着旧地址。还要记住 TTL 管不到客户端进程缓存与已建连接，真正的高可用要靠多 IP、健康检查与客户端重试配合。",
        level: "进阶",
      },
      {
        q: "线上出现「部分用户解析到错误 IP」，你怎么定位？",
        a: "先在客户端把出口 IP、解析结果、实际连接 IP、以及服务端返回的节点标识一起上报，这三者一对就能看出问题出在哪一段：解析结果就错了，是 DNS 层；解析对但连到了别处，是调度或代理；连接 IP 对但响应异常，是节点本身。然后按运营商、地域、网络类型切片，必要时用 dig 指定不同递归服务器复现。如果只有 HTTPDNS 正常、LocalDNS 异常，基本可以判定劫持；如果两者都指向远端节点，则是 GSLB 或 ECS 配置问题。",
        level: "系统",
      },
      {
        q: "Anycast 在移动端有哪些坑？",
        a: "Anycast 靠 BGP 把同一地址宣告到多个 POP，正常情况下用户会被路由到最近的一个，但路由是动态的：POP 故障、链路抖动、运营商策略调整都可能让同一四元组的后续包落到另一台设备，那台设备没有连接状态，只能回 RST。所以它对长连接不友好，对 TCP 短连接也可能表现为「偶发重置」。另外它不保证同一用户稳定命中同一 POP，缓存命中率会受影响。缓解办法是应用层重连、把长连接放到 unicast 域名、以及用 QUIC 的连接迁移能力。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "同一个名字下，CNAME 记录能与 A 记录共存吗？",
        options: [
          "可以，A 记录优先",
          "只有 AAAA 可以共存",
          "不能，CNAME 必须独占该名字（DNSSEC 记录除外）",
          "取决于 TTL 是否相同",
        ],
        answer: 2,
        explanation:
          "CNAME 表示「这个名字是另一个名字的别名」，若再挂 A 记录会产生语义冲突，因此标准规定同一 owner name 下不能有其他数据（DNSSEC 相关记录例外）。需要多地址时应该用多条 A/AAAA，而不是 CNAME 加 A。",
      },
      {
        q: "HTTPDNS 相对 LocalDNS 最大的调度短板是？",
        options: [
          "丢失了递归出口/ECS 位置信息，需要服务端按真实客户端 IP 兜底",
          "不支持 IPv6",
          "无法返回多个 IP",
          "必须使用 TCP 查询",
        ],
        answer: 0,
        explanation:
          "LocalDNS 虽然可能失真，但至少携带了出口位置；HTTPDNS 直接面向客户端，调度系统拿不到用户子网，只能靠服务端观察到的客户端 IP 或额外上报来补。这正是「解析准了但节点更远」的根因。",
      },
      {
        q: "把域名的 TTL 从 600 秒改成 30 秒后，改记录多久对全部用户生效？",
        options: [
          "30 秒内",
          "最迟 60 秒",
          "立即生效",
          "不一定，还受递归缓存、客户端地址缓存与连接复用的影响",
        ],
        answer: 3,
        explanation:
          "TTL 只约束递归解析器的缓存时长，旧值仍可能在客户端进程内被缓存，已建立的连接也不会因为解析变化而重建。要快速切流必须同时处理多 IP 重试、连接重建与客户端缓存刷新。",
      },
    ],
  },
  {
    id: "okhttp-retrofit",
    domainId: "network",
    module: "客户端网络工程",
    title: "OkHttp 与 Retrofit",
    subtitle: "把一次请求拆成可插拔的五层，才知道该在哪一层修问题。",
    minutes: 40,
    difficulty: 3,
    tags: ["OkHttp", "Retrofit", "拦截器", "连接池", "协程"],
    keyPoints: [
      "OkHttpClient 必须单例：连接池、线程池、缓存都挂在它身上，每次 new 等于每次重建一套。",
      "应用拦截器每个 Call 执行一次，网络拦截器每次真实网络往返执行一次，重定向与重试会让后者多跑几遍。",
      "连接复用按 Address 匹配（scheme、host、port、代理、TLS 配置），HTTP/2 下一条连接可承载多条流。",
      "Dispatcher 的 maxRequests 与 maxRequestsPerHost 是并发闸门，不是性能上限。",
      "Retrofit 的 suspend 函数由动态代理与 CallAdapter 转成 Call，取消会向下传播到 socket。",
    ],
    sections: [
      {
        type: "p",
        text: "一次 OkHttp 调用会依次穿过 Dispatcher、RealCall、五层内置拦截器、连接池和网络栈。理解这条链路的价值在于：报错信息、耗时与重试行为都能映射到具体一层。RetryAndFollowUpInterceptor 负责重试与重定向，BridgeInterceptor 补齐 Host、User-Agent、gzip，CacheInterceptor 处理缓存与 304，ConnectInterceptor 从池里取连接，CallServerInterceptor 写请求、读响应。Retrofit 只在最外层生成 Call，并不改变这条链路，所以「Retrofit 很慢」这种判断通常找错了对象。把一次调用的耗时按这五层拆开，你会发现绝大多数「接口慢」最终落在 DNS、连接复用失败或服务端 TTFB 上，而不是框架本身。这也是为什么排查顺序应该是先看连接是否复用、再看服务端 TTFB，最后才去翻拦截器。",
      },
      {
        type: "h",
        text: "连接池：复用的是地址，不是域名",
      },
      {
        type: "p",
        text: "ConnectionPool 默认保留 5 条空闲连接、存活 5 分钟，复用的判定条件是 Address 相等：scheme、host、port、代理、DNS、TLS 配置都要一致。HTTP/2 下一条连接可以并发承载多条流，池里往往只剩一两条，这也是「并发很高但连接数很少」的正常现象。连接能否归还取决于响应体是否被完全关闭：只读了一半就丢弃 ResponseBody，连接会被标记为不可复用，最终表现为连接数上涨与 fd 泄漏。另一类问题是 stale connection：服务端或 NAT 已经关闭了空闲连接，客户端却仍从池里取出复用，写入时直接收到 RST，日志里就是 unexpected end of stream。池的清理是惰性的，空闲连接在每次借出与归还时才会检查健康度，所以「池里有一条连接」并不等于它一定能用。池大小与存活时间应该和服务端的 keepalive 对齐，盲目调大只会让更多连接在两侧的超时边界上反复失效。",
      },
      {
        type: "p",
        text: "Dispatcher 管两件事：最多 64 个并发请求、每个 host 最多 5 个。它把异步请求放进 readyQueue，能跑时才移到 runningAsyncCalls；同步 execute 则直接占用调用线程。这个闸门的意义是保护服务端与客户端资源，不是吞吐上限，图片列表把 perHost 提到 8 到 10 往往能提升首屏，但弱网下会加剧拥塞。Retrofit 的 suspend 函数最终仍然跑在 OkHttp 的线程池上，所以不要再在外面套一层 withContext(Dispatchers.IO)，那只会在阻塞式 execute 时才必要。同步与异步的计数是分开的，混用两种调用方式时，实际并发可能超过你以为的上限，压测时尤其容易把服务端打到限流。把 perHost 调到 20 以上通常不会更快，只是把排队从客户端搬到了服务端。它约束的是同时在途的请求数，而不是每秒请求数，所以调参前先看 readyQueue 的等待时间。",
      },
      {
        type: "code",
        title: "单例客户端与分层拦截器",
        code: `object Http {
    val client: OkHttpClient = OkHttpClient.Builder()
        .connectionPool(ConnectionPool(8, 5, TimeUnit.MINUTES))
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .callTimeout(30, TimeUnit.SECONDS)          // 兜住 DNS、重定向与重试
        .retryOnConnectionFailure(true)
        .addInterceptor(AuthInterceptor())           // 应用层：每 Call 一次
        .addNetworkInterceptor(TimingInterceptor())  // 网络层：每次往返一次
        .build()
}`,
        language: "kotlin",
      },
      {
        type: "h",
        text: "拦截器链的顺序就是语义",
      },
      {
        type: "p",
        text: "内置顺序是固定的：自定义应用拦截器 → RetryAndFollowUp → Bridge → Cache → Connect → 自定义网络拦截器 → CallServer。应用拦截器看到的是一个逻辑调用，拿不到重定向的中间响应，但可以先短路、可以重试、可以统一改错误；网络拦截器看到的是每次真实往返，能看到 301、307、真实的 Host 与 Content-Encoding，适合抓包与压缩调试。把鉴权放应用层、把日志放网络层是常见组合。需要注意两点：在拦截器里读取 response.body 之后，后面的代码就拿不到流了，必须自己缓冲或用 peekBody；修改请求头要在 chain.proceed 之前完成，改响应头则要在拿到响应之后重建 Response。还有一个容易忽略的点：BridgeInterceptor 会自动补上 Accept-Encoding: gzip 并透明解压，所以你在应用层看到的 body 已经不是线上传输的字节数，估算流量要回到网络层。这也意味着网络层看到的耗时包含压缩与解压，和用户感知更接近。",
      },
      {
        type: "callout",
        tone: "warn",
        title: "日志拦截器不要把线上打爆",
        text: "把 body 全量打进 logcat 既可能泄露 token 与手机号，也会因为大响应造成内存抖动。限制大小、脱敏、只在 debug 生效，并且优先在网络拦截器里看真实字节，而不是在应用拦截器里看已经被 gzip 解压过的内容。",
      },
      {
        type: "h",
        text: "Retrofit：动态代理与协程",
      },
      {
        type: "p",
        text: "Retrofit 在运行时用 Proxy.newProxyInstance 生成接口实现，首次调用时把方法上的注解解析成 ServiceMethod 并缓存，之后每次调用只是组装 Request 并发出去。返回类型由 CallAdapter 决定：Call、suspend、Flow 各有适配器；请求与响应体的序列化由 Converter 完成。suspend 版本的底层是 suspendCancellableCoroutine：发起时挂起，回调里 resume，协程取消时调用 call.cancel()，OkHttp 关闭 socket 与流，下游收到 IOException。理解这一点就能解释两个常见现象：取消后仍会看到一条 cancelled 的请求日志；以及为什么用 runCatching 包 suspend 调用时，CancellationException 不应该被当成业务错误吞掉。Converter 的选择发生在 ServiceMethod 构建期，所以一个接口的序列化行为在首次调用后就固定了，改注解必须重启进程或换接口，热修复里改 Retrofit 接口基本无效。",
      },
      {
        type: "code",
        title: "处理错误体与空响应体",
        code: `interface OrderApi {
    @GET("v1/orders/{id}")
    suspend fun order(@Path("id") id: String): Response<OrderDto>
}

suspend fun loadOrder(id: String): OrderDto {
    val res = api.order(id)
    if (!res.isSuccessful) {
        // errorBody 只能读一次，读完即关闭；不要在这里再读 response.body
        throw ApiException(res.code(), res.errorBody()?.string())
    }
    return res.body() ?: throw ApiException(204, "empty body")
}`,
        language: "kotlin",
      },
      {
        type: "table",
        headers: ["维度", "应用拦截器", "网络拦截器"],
        rows: [
          ["调用次数", "每个 Call 一次", "每次网络往返一次（含重定向、重试）"],
          ["可见响应", "只看到最终响应", "能看到 301/307 等中间响应与真实头部"],
          ["能否短路", "可以，直接返回构造的响应", "连接已建立，短路意义不大"],
          ["典型用途", "鉴权、统一错误、业务埋点", "抓包、压缩、缓存调试、耗时分解"],
          ["注意事项", "读 body 需自行缓冲", "被缓存的请求不会经过它"],
          ["执行线程", "调用方线程或 Dispatcher 池", "OkHttp 的 IO 线程"],
        ],
      },
      {
        type: "p",
        text: "缓存是另一个容易被忽略的层。CacheInterceptor 只在请求方法可缓存、响应头允许缓存时才写入磁盘，DiskLruCache 按 URL 与 Vary 建立键；命中且新鲜时直接返回，过期则带 If-None-Match 去校验，304 时复用本地 body。onlyIfCached 未命中不会发网络请求，而是返回 504，业务侧必须把 504 当成「无缓存」而不是「服务端错误」。还要记得清缓存要有策略：登录切换账号、灰度回滚、缓存结构变更时，都应该主动清空，否则用户会长期看到旧数据。磁盘缓存默认并不存在，需要在构建客户端时显式传入 Cache 目录，否则所有 Cache-Control 都只是在内存里空转，离线场景会直接失效。排查缓存问题时，先确认 Cache 目录真的存在。若响应头是 no-store，写缓存会静默失败，这类问题只能靠日志确认。缓存键由 URL 与 Vary 指定的头共同决定，User-Agent 或 Accept-Language 一变，命中率就会掉。",
      },
      {
        type: "list",
        items: [
          "OkHttpClient 单例，多个实例意味着多套连接池、线程池与缓存",
          "所有 ResponseBody 与 InputStream 都要在 finally 或 use 中关闭，否则连接无法归还，最终表现为 fd 耗尽",
          "POST 默认不重试，要重试就先设计幂等键，而不是打开 retryOnConnectionFailure 了事；后者只对连接层失败生效",
          "按 host 调并发上限，图片域名与接口域名可以用不同客户端",
          "拦截器顺序一旦定下就写进文档，鉴权与日志的位置互换会改变语义；重试逻辑放进拦截器时，要确认它不会对非幂等请求生效",
        ],
      },
    ],
    interview: [
      {
        q: "应用拦截器和网络拦截器的区别是什么？",
        a: "应用拦截器位于重试与重定向之外，每个逻辑 Call 只执行一次，看到的是最终的请求与响应，可以先短路、可以统一改错误；网络拦截器位于连接建立之后，每次真实网络往返都会执行，因此重定向、认证重试、连接失败重试都会让它多跑几遍，也能看到 301/307 这类中间响应与真实的 Host、Content-Encoding。做鉴权、业务埋点用应用层；做抓包、压缩、耗时分解用网络层。注意网络拦截器不会经过缓存命中的请求，所以「所有请求都埋点」只能放在应用层。",
        level: "高频",
      },
      {
        q: "为什么 OkHttpClient 一定要单例？多实例的代价是什么？",
        a: "每个 OkHttpClient 实例都拥有自己的连接池、Dispatcher 线程池、缓存与 DNS 解析器。多实例意味着连接无法复用、每次都要重新握手、线程数随实例增长、磁盘缓存互相覆盖，TLS 会话也无法共享。更隐蔽的代价是资源无法统一治理：你没法在一个地方调超时、加拦截器、清缓存。正确做法是用一个基础客户端，通过 newBuilder() 派生少量变体（不同超时或拦截器），变体之间仍然共享连接池。",
        level: "高频",
      },
      {
        q: "Retrofit 的 suspend 函数是怎么实现的？取消如何生效？",
        a: "动态代理生成接口实现，遇到 suspend 方法时由 KotlinExtensions 里的适配器接管：它调用 call.enqueue，把结果通过 suspendCancellableCoroutine 的 continuation 恢复，从而把回调式 API 变成挂起函数。取消时 invokeOnCancellation 会触发 call.cancel()，OkHttp 关闭 socket 与流，挂起点抛出 CancellationException 或 IOException。由此可以推出两个实践：不要用 runCatching 无差别捕获，否则会把取消当成失败；取消之后连接通常不可复用，所以频繁取消会明显降低连接复用率。",
        level: "进阶",
      },
      {
        q: "连接复用了还会失败，可能是什么原因？",
        a: "最常见的是 stale connection：服务端或中间的 NAT 已经关闭了空闲连接，客户端连接池还认为它健康，取出来写请求时收到 RST 或直接读到 EOF，日志表现为 unexpected end of stream 或 broken pipe。OkHttp 对幂等请求会自动换一条连接重试一次，非幂等请求则可能直接失败。修复方向是让两端的空闲超时对齐，服务端优雅关闭而不是直接 RST，客户端适当缩短连接池存活时间，或者升级到 HTTP/2 用 PING 维持。另外代理、TLS 会话票据失效、以及服务端滚动发布也会造成类似现象。",
        level: "进阶",
      },
      {
        q: "maxRequestsPerHost 该怎么调？",
        a: "默认 5 是保守值，适合接口调用，不一定适合图片或资源下载。调大能提升首屏吞吐，但会加剧弱网拥塞、增加内存与电量开销，而且 HTTP/2 下同一条连接的多路复用本身就能并发，不需要靠提高连接数。合理做法是按域名与网络类型分别设置：WiFi 下图片可以到 8 到 10，蜂窝下降到 4 到 6，接口保持 2 到 4；同时用 EventListener 观察排队时间，如果请求大量时间花在 readyQueue 里，说明闸门过紧，反之则说明瓶颈在服务端或带宽。",
        level: "系统",
      },
      {
        q: "如何在不改业务代码的前提下加统一网络监控？",
        a: "用应用拦截器做业务维度埋点（接口名、状态码、业务错误码、是否命中缓存），用 EventListener 做时间分解（DNS、连接、TLS、TTFB、body），两者用同一个 call 标识关联。上报时带上协议版本、是否复用连接、重试次数、网络类型与运营商，采样率按接口重要性区分。注意脱敏：URL 的 query、请求头里的 token、响应体都不应原样上报。最后把指标做成 P95 与失败率，而不是平均值，否则偶发的 3 秒请求会被均值掩盖。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "OkHttp 默认的 maxRequestsPerHost 是多少？",
        options: ["5", "10", "64", "不限制"],
        answer: 0,
        explanation:
          "Dispatcher 默认 maxRequests 为 64、maxRequestsPerHost 为 5。前者限制进程内总并发，后者限制单个 host 的并发，两者都可以通过 Dispatcher 调整。",
      },
      {
        q: "一次被 302 重定向的调用中，网络拦截器会执行几次？",
        options: ["1 次", "2 次", "取决于是否命中缓存", "不会执行"],
        answer: 1,
        explanation:
          "网络拦截器包裹的是每一次真实的网络往返。请求先收到 302，RetryAndFollowUpInterceptor 会在其外层发起第二次请求，因此网络拦截器执行两次；应用拦截器仍然只有一次。",
      },
      {
        q: "请求设置了 onlyIfCached，但缓存未命中，OkHttp 会返回什么？",
        options: ["抛出 IOException", "返回 200 与空 body", "返回 504", "自动回退到网络请求"],
        answer: 2,
        explanation:
          "onlyIfCached 表示只允许使用缓存，未命中时构造一个 504 Unsatisfiable Request 的合成响应，不会发起网络请求。业务侧应把它识别为「无可用缓存」并走离线逻辑。",
      },
    ],
  },
  {
    id: "weak-network",
    domainId: "network",
    module: "客户端网络工程",
    title: "弱网、切换与离线优先",
    subtitle: "移动网络不是慢一点的 WiFi，它会断、会换 IP、会静默丢包。",
    minutes: 44,
    difficulty: 3,
    tags: ["弱网", "重试", "幂等", "断点续传", "离线优先"],
    keyPoints: [
      "切网会改变源 IP，TCP 四元组失效，所有长连接必然中断，这是协议事实而不是 Bug。",
      "弱网判定要组合信号：RTT、丢包、带宽估计、建连耗时，只看信号强度会误判。",
      "重试只对幂等请求安全，非幂等请求必须带幂等键并让服务端去重。",
      "超时要分层：connect、read、write 各自兜底，再用 callTimeout 限制整个调用的上限。",
      "断点续传依赖 Range 与 If-Range，离线优先靠本地库、同步队列与 WorkManager。",
    ],
    sections: [
      {
        type: "p",
        text: "移动网络有三件事和桌面完全不同。第一是无线状态机：射频从 idle 回到 connected 要几百毫秒到两秒，期间发出的包会排队；传输结束后还有一个尾巴时间才释放，频繁的小请求会把这条尾巴一直拉长，电量与延迟一起上升。第二是 NAT：运营商给设备的映射通常几分钟就老化，长连接会在一段时间没有流量后被静默丢弃。第三是地址变化：WiFi 与蜂窝切换、甚至同一网络重连，源 IP 都会变，四元组不再匹配。所有弱网设计本质上都是在对付这三点。把这三者当成设计输入，很多「玄学抖动」就能被解释：首包慢是 RRC 重建，长连接静默失效是 NAT 老化，切网后全部报错是四元组变了。这些解释不需要看代码，只需要看时间线和网络类型。把网络切换当成一等事件处理，比在每次请求里盲目加重试更有效。",
      },
      {
        type: "h",
        text: "网络切换：先感知，再重建",
      },
      {
        type: "p",
        text: "ConnectivityManager 的 registerDefaultNetworkCallback 会给出 onAvailable、onLost 与 onCapabilitiesChanged 三类回调。判断「能不能发请求」不能只看有没有网络，而要看 NET_CAPABILITY_VALIDATED，否则连着没有外网的 WiFi 时，请求只会拿到强制门户的 302。Android 10 起支持按网络解析 DNS，可以用 Network.getSocketFactory 把连接绑定到指定网络，避免默认网络切换造成串流。切网发生时，正确动作是取消在途请求、清空连接池、重建客户端，而不是让旧连接继续超时重试。还要注意回调线程：onAvailable 不一定在主线程，更新 UI 或重建客户端都要切回合适的调度器，否则会出现只在部分机型复现的竞态，尤其是回调里直接重建 OkHttpClient 的写法。",
      },
      {
        type: "code",
        title: "监听网络变化并让连接池失效",
        code: `private fun observe(context: Context, onSwitch: () -> Unit) {
    val cm = context.getSystemService(ConnectivityManager::class.java)
    cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = onSwitch()
        override fun onLost(network: Network) = onSwitch()
        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
            val validated = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
            val wifi = caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
            // validated = false 时不要把业务请求发出去，只会拿到门户页
            if (!validated) return
            if (wifi) { /* 可按网络类型切换超时与并发策略 */ }
        }
    })
}
// 切网后：cancel 在途 Call、connectionPool.evictAll()、必要时重建客户端`,
        language: "kotlin",
      },
      {
        type: "h",
        text: "探测、超时与重试",
      },
      {
        type: "p",
        text: "弱网没有统一定义，只能用多个信号组合判断。被动信号来自 EventListener：连接耗时、TTFB、失败率、超时率的滑动分位数；主动信号可以发一个极小的 HEAD 或 1x1 图片请求测 RTT；系统 API 里的 linkDownstreamBandwidthKbps 粒度很粗，经常返回 0 或未知，只能当参考。判定之后要能分级：正常、弱网、离线，不同级别使用不同的超时、并发与图片质量。超时本身要分层，connect 覆盖 TCP 与 TLS，read 覆盖单次读，callTimeout 覆盖 DNS、重定向与重试的总时长；callTimeout 设成 0 表示不限，但线上几乎不该这么做。超时值也不该照抄，应该用自己业务的 P99 建连时间乘以一个安全系数，再按网络类型分档，否则 WiFi 下够用的值到了蜂窝上就是大面积超时。超时太短会把可恢复的慢请求变成失败，太长则让用户对着 loading 干等，取一个折中值比追求极值更实际。",
      },
      {
        type: "p",
        text: "重试的规则比次数重要。只对幂等请求重试：GET、HEAD、PUT、DELETE；POST 要重试就必须带幂等键，由服务端保证同一键只执行一次。可重试的错误也有限：连接超时、读写超时、408、429、502、503、504，以及明确表示未处理的协议错误；400、401、403、404 重试没有意义，反而放大了故障。退避要指数增长并加抖动，避免所有客户端在同一时刻重试形成脉冲。还要设重试预算与熔断：连续失败达到阈值就切到离线模式，等下一次网络变化再恢复。重试还要考虑请求体能否重放：流式上传的 body 只能读一次，重试前必须能重新构造，否则第二次请求发出去的是空内容。次数与超时要一起算，用户可感知的总时长是超时、退避与重试之和，这个预算要在设计阶段就定下来。",
      },
      {
        type: "code",
        title: "带抖动的退避与幂等键",
        code: `suspend fun <T> retryIo(times: Int = 3, block: suspend () -> T): T {
    var attempt = 0
    while (true) {
        try {
            return block()
        } catch (e: IOException) {
            if (++attempt >= times) throw e
            val base = 300L * (1L shl (attempt - 1))    // 300 / 600 / 1200
            delay(base / 2 + Random.nextLong(base))     // 半程固定 + 随机抖动
        }
    }
}

val request = Request.Builder()
    .url(url)
    .header("Idempotency-Key", UUID.randomUUID().toString())  // 服务端按 key 去重
    .post(body)
    .build()`,
        language: "kotlin",
      },
      {
        type: "h",
        text: "断点续传与离线优先",
      },
      {
        type: "p",
        text: "断点续传依赖服务端支持 Range：响应头带 Accept-Ranges: bytes，客户端发 Range: bytes=start-，服务端返回 206 与 Content-Range。为了确认文件没变，要用 If-Range 带上 ETag 或 Last-Modified；如果服务端发现资源已更新，会返回 200 与完整内容，客户端必须丢弃旧分片重新开始，否则拼出来的文件是坏的。416 表示范围越界，通常意味着本地记录的长度超过了文件，直接重置即可。下载完成后校验整体摘要，写入用 RandomAccessFile 定位，长任务放 WorkManager 或前台服务，避免进程被杀后从头再来。分片并发数也要按网络类型调整，蜂窝下 4 个分片已经足够，再多只会互相抢带宽。服务端不支持 Range 时不要假装支持，客户端应先探测 Accept-Ranges，再决定是否启用续传 UI，否则用户会看到一个永远停在 99% 的进度条。续传状态最好持久化，重启后能接着下，而不是从零开始。",
      },
      {
        type: "table",
        headers: ["场景", "connectTimeout", "readTimeout", "callTimeout", "重试策略"],
        rows: [
          ["首屏接口（WiFi）", "10s", "15s", "30s", "1 次，仅幂等"],
          ["弱网图片", "5s", "10s", "20s", "2 次，仅 GET"],
          ["大文件上传", "15s", "60s", "0（不限）", "分片 + 续传"],
          ["长连接心跳", "—", "—", "—", "4~5 分钟 PING"],
          ["离线同步", "10s", "30s", "60s", "WorkManager 退避"],
        ],
      },
      {
        type: "callout",
        tone: "warn",
        title: "重试不是免费的",
        text: "弱网下每一次重试都在加剧拥塞、消耗电量，并可能把一次局部故障放大成全站雪崩。设总重试预算、只重试幂等请求、用抖动打散时间，再配一个「连续失败即降级到离线」的熔断，比无限重试更可靠。判断标准是「用户是否还能看到内容」，而不是「请求最终是否成功」。",
      },
      {
        type: "p",
        text: "离线优先的架构把本地数据库当作单一事实源：界面只读本地，网络只负责同步。写操作先落一张 outbox 表并标记 pending，由同步器按依赖顺序发送，成功后更新状态，失败则记录原因并退避重试。冲突解决要提前定规则：服务端版本号优先、字段级合并、还是最后写入者胜出，不同业务答案不同，但必须显式定义。冷启动先渲染缓存再后台刷新，是弱网下体验提升最明显的一招，代价是要处理「旧数据看起来像新数据」的误导，通常用时间戳或刷新态提示来缓解。同步器的并发度也要控制：一次把所有 pending 全发出去，在弱网下只会让它们一起超时，按依赖分批、限制在途数量更稳。上线前做一次「飞行模式开合 + 进程被杀」的演练，很多同步问题只在那种时序下暴露。",
      },
      {
        type: "list",
        items: [
          "区分「无网络」「有网络但未验证」「有网络且已验证」，三者动作不同，未验证时发请求只会拿到门户页",
          "切网后清空连接池，并取消所有在途请求，避免无效等待",
          "POST 重试必须带幂等键，服务端要有去重表与过期策略",
          "断点续传校验 ETag 与整体摘要，资源变化时果断重下，不要试图在旧分片后面接着写",
          "同步队列要可观测：积压条数、最老条目年龄、失败原因分布，以及每条记录的重试次数，否则队列会静默腐烂",
        ],
      },
    ],
    interview: [
      {
        q: "切网后为什么所有请求都失败？",
        a: "TCP 连接由四元组标识：源 IP、源端口、目的 IP、目的端口。切网后源 IP 变了，服务端与 NAT 都无法把旧连接上的包匹配回来，继续发送只会收到 RST 或超时。这不是服务端抖动，也不是客户端 Bug，而是 TCP 本身没有连接迁移能力。正确处置是监听网络变化，取消在途请求、清空连接池、重建连接，把「切换」当成一次显式事件处理；如果业务对连续性要求高，可以考虑 QUIC，它用 connection id 而不依赖四元组，能在地址变化后迁移连接。",
        level: "高频",
      },
      {
        q: "你怎么判断当前处于弱网？",
        a: "组合多个信号，而不是看单一指标。被动侧看 EventListener 的连接耗时、TTFB、超时率与失败率的滑动分位数；主动侧可以发一个极小的探测请求测 RTT 与丢包；系统侧参考 NetworkCapabilities 的带宽估计与传输类型，但它粒度粗、经常为 0，只能辅助。判定结果要分级（正常、弱网、离线），并允许按网络类型使用不同基线，因为 WiFi 与蜂窝的正常值本来就不同。最后要把判定结果与业务动作绑定：弱网降图片质量、延长超时、减少并发，离线切缓存，而不是只上报一个标签。",
        level: "高频",
      },
      {
        q: "非幂等请求怎么安全重试？",
        a: "客户端为每次业务操作生成一个幂等键（UUID 或业务单号），放在请求头里随请求发送；服务端在唯一索引或去重表里记录这个键与处理结果。重复请求到达时，如果键已存在且已完成，直接返回上次的结果；如果仍在处理中，返回 409 或让客户端轮询。键要有作用域与过期时间，避免无限增长。客户端在超时后不要立刻换新键重发，而应先用同一个键查询结果，确认未执行后再重试，否则仍然可能重复下单。",
        level: "进阶",
      },
      {
        q: "指数退避为什么要加 jitter？",
        a: "如果所有客户端在同一时刻失败，又按同样的指数曲线重试，它们会在同一时刻再次涌向服务端，形成周期性的脉冲，把一次短暂故障拖成持续过载。jitter 把这些重试时间打散到不同时刻，显著降低峰值。常见做法是「半程固定 + 随机」或全抖动，前者保证有基本退避，后者分散效果更好。jitter 不能替代重试预算与熔断：如果服务端持续不可用，再好的退避也只是把失败拉长，应该尽快降级。",
        level: "进阶",
      },
      {
        q: "断点续传怎么保证文件一致性？",
        a: "服务端提供 ETag 或 Last-Modified，客户端续传时用 If-Range 带上它：资源未变则返回 206 与请求范围，资源已变则返回 200 与完整内容，客户端必须丢弃旧分片重下。收到 206 后要校验 Content-Range 的起止与本地记录一致，避免偏移错位；收到 416 说明范围越界，直接重置。下载完成后用整体摘要或服务端提供的哈希校验，再原子重命名替换目标文件。并发分片下载时，每个分片写自己的临时文件，全部完成后再合并，避免中途失败污染主文件。",
        level: "系统",
      },
      {
        q: "离线优先的同步队列怎么设计？",
        a: "本地库是单一事实源，写操作与业务数据在同一个事务里落库，同时写入 outbox 表，记录操作类型、负载、依赖、状态与重试次数。同步器按依赖顺序取出 pending 条目发送，成功标记 done，失败记录原因并按退避重试，超过上限转为 failed 等待人工或下次启动处理。用 WorkManager 承载，设置网络约束与唯一任务名，保证进程被杀后还能继续，也避免重复调度。冲突要有明确策略，并记录解决过程以便追溯。可观测性至少包括积压条数、最老条目年龄、失败原因分布，否则队列会静默腐烂。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "服务端返回 206 表示什么？",
        options: [
          "请求成功但内容为空",
          "范围请求成功，返回的是部分内容",
          "资源已被永久移动",
          "需要客户端重试",
        ],
        answer: 1,
        explanation:
          "206 Partial Content 是对 Range 请求的成功响应，配合 Content-Range 指明返回的字节区间。断点续传必须校验这个区间与本地记录一致，否则拼出来的文件会错位。",
      },
      {
        q: "重试退避中加入 jitter 的主要目的是？",
        options: [
          "减少服务端的计算量",
          "让重试次数更少",
          "打散重试时间，避免大量客户端同步重试形成脉冲",
          "保证请求最终一定成功",
        ],
        answer: 2,
        explanation:
          "失败往往是同时发生的，如果退避曲线一致，重试也会同时发生。jitter 把重试时间随机化，削平峰值；它不改变总尝试次数，也不保证成功。",
      },
      {
        q: "关于 callTimeout 与 readTimeout，哪项正确？",
        options: [
          "callTimeout 覆盖整个调用（含 DNS、重定向、重试），readTimeout 只约束单次读",
          "两者等价，设置其中一个即可",
          "readTimeout 覆盖整个调用，callTimeout 只约束连接",
          "callTimeout 只对同步请求生效",
        ],
        answer: 0,
        explanation:
          "readTimeout 是 socket 单次读的上限，callTimeout 是整个 Call 的墙钟上限，包含 DNS、连接、TLS、重定向与重试。callTimeout 设为 0 表示不限时，线上通常应设一个总上限兜底。",
      },
    ],
  },
  {
    id: "webview-hybrid",
    domainId: "network",
    module: "客户端网络工程",
    title: "WebView 与 Hybrid 容器",
    subtitle: "WebView 不是浏览器，它是一条你能干预、也必须干预的加载管线。",
    minutes: 36,
    difficulty: 2,
    tags: ["WebView", "JSBridge", "离线包", "Cookie", "CORS"],
    keyPoints: [
      "WebView 的加载链路包含 Chromium 初始化、独立网络栈、解析与渲染，冷启动成本常在数百毫秒。",
      "shouldInterceptRequest 在子线程被调用，可以接管资源加载，是离线包与本地缓存的核心钩子。",
      "JSBridge 的每种实现都有安全边界，addJavascriptInterface 必须限定 API 17+ 并校验来源。",
      "原生与 WebView 是两套 Cookie 存储，需要显式同步，SameSite 还会决定跨站请求是否携带。",
      "离线包要签名校验、原子切换与回滚，否则一个坏包就能让整个入口白屏。",
    ],
    sections: [
      {
        type: "p",
        text: "很多 App 里最复杂的页面跑在 WebView 里：运营活动、帮助中心、跨端复用的交易流程。它带来的不只是渲染能力，还有一整套独立于原生网络栈的加载管线、版本碎片和攻击面。WebView 在 Android 5 之后由 Google Play 独立更新，同一份代码在不同设备上可能跑在相差数年的 Chromium 内核上，这正是「我这边好的，用户那边白屏」的常见来源。理解这条管线，才能知道哪些环节可以干预、哪些必须避开。版本差异带来的不只是 API 行为，还有缓存实现、TLS 支持与新特性的默认开关，所以线上问题经常按内核版本聚集，而不是按 App 版本。更现实的是内存：一个实例常驻几十 MB，页面开多了就会触发低内存回收，渲染进程崩溃后如果不重建实例，后续加载会连续失败。",
      },
      {
        type: "h",
        text: "一条 H5 的加载链路",
      },
      {
        type: "p",
        text: "new WebView 只是创建了壳，真正的 Chromium 初始化是惰性的，首次加载时才会拉起渲染进程，冷启动经常要一百到三百毫秒。之后才是 loadUrl、DNS、连接、TLS、HTML 解析、子资源加载、布局与首绘。WebView 有自己的一套网络栈与连接池，和 OkHttp 互不复用，所以「原生已经预热过连接」并不能帮到 H5。onPageStarted 与 onPageFinished 也不等于首屏可见：前者是导航开始，后者是主文档加载结束，异步渲染的页面此时可能还是白的。这带来两个直接后果：原生预热过的连接帮不到 H5，H5 的首屏必须单独度量。判断首屏要用 postVisualStateCallback 或前端上报的 performance 标记，再和容器侧的导航时间对齐；缓存也要单独看，WebView 的 HTTP 缓存与 OkHttp 的 Cache 是两套，清理策略不能互相假设。",
      },
      {
        type: "p",
        text: "可以干预的位置有四个。shouldInterceptRequest 在子线程拦截每个资源请求，返回 WebResourceResponse 就能接管加载，离线包与本地缓存都挂在这里；WebViewAssetLoader 把本地目录映射成 https://appassets.androidplatform.net，避免 file:// 带来的同源与权限问题；shouldOverrideUrlLoading 负责路由与白名单，必须在主线程快速返回；onReceivedError 要区分主文档与子资源，只有主文档失败才应该展示错误页。还有一个容易被忽略的回调 onRenderProcessGone：渲染进程崩溃后必须销毁重建 WebView，继续使用旧实例只会连环崩溃。它同时要求 WebView 与 Activity 生命周期解耦：页面销毁时移除 client、停止加载、清空回调；复用池里的实例更要小心，别把上一个页面的 Cookie 与 JS 上下文带过来。AssetLoader 还能把离线包目录映射成一个路径前缀，配合「当前版本」指针就能做到无感更新。拦截返回的内容要显式设置 MIME 类型、编码与状态码，否则脚本会因为编码不对而静默失败。",
      },
      {
        type: "code",
        title: "用 AssetLoader 提供本地资源",
        code: `val loader = WebViewAssetLoader.Builder()
    .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
    .addPathHandler("/offline/", WebViewAssetLoader.InternalStoragePathHandler(context, offlineDir))
    .build()

webView.webViewClient = object : WebViewClient() {
    override fun shouldInterceptRequest(
        view: WebView,
        request: WebResourceRequest,
    ): WebResourceResponse? = loader.shouldInterceptRequest(request.url)  // 子线程调用
}
webView.loadUrl("https://appassets.androidplatform.net/assets/index.html")`,
        language: "kotlin",
      },
      {
        type: "h",
        text: "JSBridge：协议比通道更重要",
      },
      {
        type: "p",
        text: "桥的本质是一套请求-响应协议：方法名、参数、回调标识、超时与错误码，通道只是载体。设计时要解决四件事：调用方向（原生到 JS 用 evaluateJavascript，JS 到原生用注入对象或消息端口）、线程（JS 回调发生在 WebView 的线程，切 UI 要 post）、生命周期（回调持有 Activity 会泄漏，页面销毁要清理挂起请求）、以及来源校验（只校验方法名等于没校验，必须看当前页面的 origin）。协议层最好统一成 JSON，带版本号，方便 H5 与原生独立发版。通道之上还要有工程约束：每次调用带超时与取消，H5 页面销毁后原生不再持有其回调；协议里加 ready 事件，让 H5 知道桥已注入完成；参数按不可信数据处理，做类型、长度与白名单校验，并对并发调用数设上限。",
      },
      {
        type: "table",
        headers: ["方案", "同步性", "安全边界", "适用场景"],
        rows: [
          ["addJavascriptInterface", "同步返回", "API 17+ 需 @JavascriptInterface，仍需校验来源", "少量稳定接口、老项目"],
          ["URL scheme / iframe", "异步", "任意页面都能触发，必须校验 origin", "兼容性优先"],
          ["prompt / console", "异步", "语义被滥用，难调试，易被注入", "仅历史兼容"],
          ["WebMessagePort", "异步双向", "受 origin 约束，API 23+", "新项目首选"],
          ["evaluateJavascript", "异步回调", "参数需 JSON 序列化，避免字符串拼接注入", "原生主动调用 JS"],
        ],
      },
      {
        type: "callout",
        tone: "danger",
        title: "addJavascriptInterface 的边界",
        text: "API 16 及以下，注入对象的方法可以被反射调用，等同于把 Runtime.exec 交给页面；API 17 起只有标注 @JavascriptInterface 的方法可见，但仍然要校验调用来源，并且绝不暴露 loadUrl、exec、readFile 这类通用能力。桥只暴露业务语义，不暴露系统能力。返回值同样是不可信数据，页面可以构造任意 JSON，原生解析时要按 schema 校验而不是直接强转。",
      },
      {
        type: "h",
        text: "Cookie、CORS 与离线包",
      },
      {
        type: "p",
        text: "CookieManager 是 Chromium 的存储，和 OkHttp 的 CookieJar 完全独立。原生登录成功后要把 session 同步进 WebView，注意 domain、path、Secure、HttpOnly 四个属性，setCookie 之后调用 flush 落盘，否则进程被杀就丢。反过来，H5 里设置的 Cookie 也要能回到原生请求，否则两套会话会对不上。SameSite 从 Chromium 80 起默认 Lax，跨站 POST 不再携带 Cookie，很多「H5 支付回调丢登录态」都是这个原因，需要显式设置 SameSite=None 并配合 Secure。更稳妥的做法是登录态由原生持有，H5 通过桥换取短期票据，而不是把长期 token 写进 Cookie；这样即使 Cookie 被读取，损失也可控。同步时注意 domain 的前导点与 path 匹配规则，写错一个字符就会静默不生效。",
      },
      {
        type: "p",
        text: "CORS 在 WebView 里同样生效：H5 发 XHR 受同源策略约束，跨域要预检，Access-Control-Allow-Origin 不能与 credentials 同时用星号。自定义 scheme 不参与 CORS，但任意页面都能构造跳转，所以 shouldOverrideUrlLoading 必须做白名单。不要用 setAllowUniversalAccessFromFileURLs 或 setAllowFileAccessFromFileURLs 绕过限制，那等于把本地文件系统暴露给任意页面。安全基线还包括关闭 file 访问、拒绝混合内容、以及在 onReceivedSslError 里绝不 proceed。预检结果会被缓存，Access-Control-Max-Age 设得太短会让每个请求都多一次 OPTIONS 往返，弱网下非常明显；自定义 header 会触发预检，能放进 body 的信息不要都塞进 header。客户端能做的是减少请求数与预检次数，真正的跨域仍要服务端配合，而不是绕过同源策略。",
      },
      {
        type: "code",
        title: "离线包的原子切换",
        code: `fun install(zip: File, version: String): Boolean {
    val stage = File(root, "stage-" + version).apply { mkdirs() }
    if (!unzip(zip, stage)) return false
    if (!verifySignature(stage)) return false        // 先验签，再启用
    val target = File(root, "v-" + version)
    if (!stage.renameTo(target)) return false        // 同分区 rename 原子生效
    prefs.edit().putString("active", target.path).apply()
    return true                                      // 失败保留旧版本，天然回滚
}`,
        language: "kotlin",
      },
      {
        type: "p",
        text: "性能上，冷启动到首绘是主指标，可以拆成 WebView 初始化、HTML TTFB、子资源、JS 执行四段，用 postVisualStateCallback 标记真正可见的时刻，再和前端 performance.timing 对齐。常见优化是预创建 WebView 池、离线包预置首屏资源、接口数据预取、以及把关键 CSS 内联。度量还要看白屏率与 JSBridge 往返耗时，前者反映资源与内核问题，后者反映协议设计是否过重。常见优化还有预创建 WebView 池、离线包预置首屏资源、接口数据预取与关键 CSS 内联；池的大小要在内存与启动速度之间取舍，池太大反而拖慢冷启动。这些指标应该在同一张看板上呈现，否则优化只能靠感觉；内核版本分布建议每季度复测一次，它能解释很多「只在新机型上出现」的问题。渲染进程崩溃要能感知并重建，否则用户只会看到一块灰色区域；白屏率、崩溃率、桥的往返耗时建议各自设阈值告警。",
      },
    ],
    interview: [
      {
        q: "shouldInterceptRequest 在哪个线程执行？能做什么、不能做什么？",
        a: "它在 WebView 的子线程（IO 线程）执行，不在主线程，所以不能直接更新 UI，也不能做长时间阻塞，否则会拖慢整个资源加载。它可以返回 WebResourceResponse 来接管任意资源，包括主文档、JS、CSS、图片，返回 null 表示交回默认加载。典型用途是离线包、本地缓存、资源替换与请求改写。注意它会被高频调用，内部要做缓存与快速失败；另外它拿不到请求体，POST 的表单内容无法在这里读取。",
        level: "高频",
      },
      {
        q: "JSBridge 有哪几种实现？怎么选？",
        a: "addJavascriptInterface 最简单，调用是同步的，但历史上漏洞最多，只能配合 @JavascriptInterface 与严格的来源校验使用；URL scheme 或 iframe 跳转是异步的，兼容性好，但任意页面都能触发，必须校验 origin；prompt/console 劫持兼容老版本，语义差、难调试，只应作为历史包袱保留；WebMessagePort 是官方推荐的现代方案，异步双向、受 origin 约束，但要求 API 23 以上。新项目建议消息端口加一层统一协议（方法、参数、回调 id、超时），把通道与业务解耦。通道只是载体，真正决定可维护性的是协议层：统一的方法名、参数结构、错误码与超时约定，能让 H5 与原生各自迭代而互不阻塞。",
        level: "高频",
      },
      {
        q: "WebView 的 Cookie 和原生请求的 Cookie 为什么不一致？",
        a: "因为它们是两套完全独立的存储：WebView 用 Chromium 的 cookie store，原生用 OkHttp 的 CookieJar，彼此不会自动同步。需要显式把登录态写进 CookieManager，并补齐 domain、path、Secure、HttpOnly；写完调用 flush，避免进程被杀后丢失。反向也要把 H5 设置的 Cookie 同步回原生。除此之外，SameSite 会影响跨站请求是否携带 Cookie，Chromium 80 起默认 Lax，跨站 POST 需要显式设置 None 并加 Secure。",
        level: "进阶",
      },
      {
        q: "离线包怎么做才能不白屏？",
        a: "下载到临时目录、解压、验签，确认入口文件存在后再原子切换：同分区 rename，然后更新一个指向当前版本的指针，旧版本保留用于回滚。启动时先校验指针指向的目录完整，失败就回退到内置包或线上地址。还要做灰度与版本号管理，避免坏包一次推到全量。离线包只适合静态资源，接口数据仍要走网络与缓存；HTML 入口要设置合理的缓存策略，否则更新后用户仍看到旧页面。",
        level: "进阶",
      },
      {
        q: "WebView 的安全红线有哪些？",
        a: "SSL 错误绝不 proceed；关闭 file 访问与 universal access from file URLs；addJavascriptInterface 只暴露白名单方法并校验 origin；shouldOverrideUrlLoading 做 scheme 与域名白名单，防止恶意页面拉起任意 deeplink；拒绝混合内容；不要把 token 放进 URL；及时更新 WebView（Play 商店独立更新）。如果加载的是第三方页面，最好放到独立进程并限制其权限，把攻击面隔离开。把这些条目写进上线检查单，比事后补漏洞便宜得多。",
        level: "系统",
      },
      {
        q: "H5 首屏慢，怎么判断是前端还是容器的问题？",
        a: "先把时间线拆开：WebView 初始化、DNS/连接/TLS、HTML TTFB、子资源、JS 执行、首绘。容器侧用 postVisualStateCallback 与资源拦截日志打点，前端侧用 performance.timing 与 PerformanceObserver，两边用同一个 navigationStart 对齐。如果 HTML TTFB 就很高，问题在服务端或网络；如果 TTFB 正常但首绘很晚，多半是子资源或 JS；如果连 init 都很慢，是 WebView 冷启动与进程创建。再对比离线包与线上、以及不同内核版本，就能定位到具体环节。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "WebViewAssetLoader 默认把本地资源映射到哪个源？",
        options: [
          "file:///android_asset/",
          "http://localhost",
          "content://com.android.webview",
          "https://appassets.androidplatform.net",
        ],
        answer: 3,
        explanation:
          "它使用 https://appassets.androidplatform.net 这个虚拟域名提供本地文件，从而获得正常的同源策略与安全上下文，避免 file:// 带来的跨域与权限问题。",
      },
      {
        q: "跨域请求同时带 credentials 时，服务端返回 Access-Control-Allow-Origin: * 会怎样？",
        options: [
          "正常通过",
          "浏览器拒绝该响应，因为通配符不能与凭证共存",
          "自动降级为匿名请求",
          "只在 GET 时失败",
        ],
        answer: 1,
        explanation:
          "带凭证的跨域请求要求服务端回具体的 Origin，不能用星号。这是规范强制的限制，否则任意站点都能读取带用户身份的响应。",
      },
      {
        q: "在 onReceivedSslError 里调用 handler.proceed() 的后果是？",
        options: [
          "只忽略本次证书错误，后续仍会校验",
          "自动校验证书链但跳过主机名",
          "接受任意证书错误，HTTPS 的认证能力被完全绕过",
          "只影响 WebView，不影响原生请求",
        ],
        answer: 2,
        explanation:
          "proceed 表示无视这次 SSL 错误继续加载，攻击者用自签证书即可实施中间人。正确做法是 cancel 并上报，绝不能在生产代码里放行。",
      },
    ],
  },
  {
    id: "network-troubleshooting",
    domainId: "network",
    module: "客户端网络工程",
    title: "网络故障定位",
    subtitle: "先分解时间，再怀疑协议；先复现路径，再改代码。",
    minutes: 36,
    difficulty: 3,
    tags: ["抓包", "Charles", "Network Inspector", "TTFB", "排障"],
    keyPoints: [
      "一次请求的总耗时可以拆成 DNS、TCP、TLS、TTFB、body 五段，先量化再定位。",
      "HTTPS 抓包需要代理加受信 CA；Android 7 起还要网络安全配置或 root。",
      "证书锁定会让代理抓包直接失败，这不是 Bug 而是设计，调试要用 debug 变体。",
      "偶发失败优先怀疑连接复用、DNS 抖动与网络切换，而不是服务端。",
      "线上要有分网络类型、分运营商、分版本的 P95 与失败率，否则只能靠猜。",
    ],
    sections: [
      {
        type: "p",
        text: "排障最怕的是「先改代码再看」。正确的顺序是：确认影响范围（全量、某版本、某机型、某网络、某地域），把一次失败请求的时间线拆开，定位到具体层级，再复现、修复、加监控。范围决定了方向：全量失败先看证书与 DNS，单机型先看内核与 TLS 实现，单运营商先看链路与调度。没有范围判断就动手，改十次也可能一次都没打中。范围判断本身也有方法：先按失败率排序而不是按反馈数量，再按版本、系统、运营商、地域交叉，通常两三个维度就能把范围缩到很小。如果全量失败且只在某个时间点之后，优先查变更；如果只有部分用户且长期存在，优先查环境与链路。",
      },
      {
        type: "h",
        text: "抓包的三种姿势",
      },
      {
        type: "p",
        text: "设备侧 tcpdump 最完整，能看到重传、窗口与分片，但需要 root 或 userdebug 版本；PCAPdroid 用 VPNService 在免 root 的情况下抓包，适合复现用户现场；代理工具（Charles、mitmproxy、Fiddler）能看 HTTP 明文与 TLS 解密后的内容，但看不到 TCP 层细节，且必须让设备信任代理 CA。三条路径并不等价：代理看不到重传，tcpdump 看不到解密后的 body。选择哪一种，取决于你要回答的是「协议层出了什么问题」还是「业务数据对不对」。代理还有两个限制：它只看到 HTTP 语义，看不到 SYN 重传与窗口变化；Encrypted ClientHello 也让按域名分流更难。只想确认请求有没有发出去，设备侧 pcap 更直接；想知道服务端返回了什么，代理更省事。",
      },
      {
        type: "code",
        title: "设备抓包与分段计时",
        code: `# 设备侧抓包（需要 root 或 userdebug）
adb shell "tcpdump -i any -s 0 -w /sdcard/n.pcap 'host api.example.com and port 443'"
adb pull /sdcard/n.pcap

# 分段计时：一次看清慢在哪一段
curl -o /dev/null -s -w \\
  'dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\\n' \\
  https://api.example.com/health

# 确认代理是否生效
adb shell settings get global http_proxy`,
        language: "bash",
      },
      {
        type: "h",
        text: "时间分解与指标",
      },
      {
        type: "p",
        text: "总耗时等于 DNS、TCP 建连、TLS 握手、TTFB、body 传输之和，复用时前三段为零。健康基线大致是 DNS 几十毫秒、TCP 一个 RTT、TLS 一到两个 RTT、TTFB 取决于业务。OkHttp 的 EventListener 能精确拿到每个阶段的时间戳，把它们相减就是分段耗时；curl 的 time_namelookup、time_connect、time_appconnect、time_starttransfer 是同一套语义，适合在服务端或电脑上快速验证。只看 total 永远无法定位，因为「三秒」可能是 DNS 超时，也可能是服务端慢查询。复用时前三段为零这一点很关键：如果你看到 TTFB 只有几十毫秒，却把目标定在减少 TLS 握手，那就是打空了。判断是否复用可以看 connectionAcquired 与 route，也可以看 handshake 是否为 null；还要把冷启动与热启动分开统计，否则任何优化都会被稀释。",
      },
      {
        type: "p",
        text: "偶发问题有固定的嫌疑名单。连接复用失败最常见：服务端 keepalive 比客户端连接池短，空闲连接被对端关闭后再被取出，写请求时收到 RST，日志是 unexpected end of stream。DNS 轮询到坏 IP、IPv6 AAAA 黑洞、MTU 不匹配导致大包被丢、系统时间偏差导致证书校验失败、企业代理或 VPN 改写流量、Doze 限制后台网络，都会呈现「偶发、难复现」的特征。判断方法是按网络类型、时间、版本切片，看失败是否聚集在某个条件下。还有一个高发但容易忽略的点：服务端滚动发布。旧实例关闭时如果直接 RST 而不是优雅关闭，客户端池里的连接会成批失效，表现为发布后几分钟错误率上升，客户端只能用重试掩盖，根因要回到服务端的优雅下线与连接排空。另一类聚集在「刚打开 App 的前几秒」，那通常是 WebView 或播放器初始化抢占了带宽，而不是接口本身慢。",
      },
      {
        type: "code",
        title: "用 EventListener 记录完整时间线",
        code: `class TimingListener : EventListener() {
    private val marks = mutableMapOf<String, Long>()
    private fun mark(key: String) { marks[key] = System.nanoTime() }

    override fun dnsStart(call: Call, domainName: String) = mark("dns")
    override fun connectStart(call: Call, address: InetSocketAddress, proxy: Proxy) = mark("tcp")
    override fun secureConnectStart(call: Call) = mark("tls")
    override fun responseHeadersStart(call: Call) = mark("ttfb")
    override fun callEnd(call: Call) {
        // 上报 dns/tcp/tls/ttfb 各段耗时，并附上 protocol 与是否复用连接
    }
}`,
        language: "kotlin",
      },
      {
        type: "h",
        text: "工具与线上监控",
      },
      {
        type: "p",
        text: "Android Studio 的 Network Inspector 能看到连接级时间线与字节数，要求应用可调试；明文请求能直接看内容，HTTPS 的 body 则依赖网络栈的支持程度，很多时候仍要回到代理或应用内拦截器。Wireshark 适合看 TCP 层：过滤 tcp.analysis.retransmission 与 zero_window，能立刻判断是丢包还是接收端卡住。Chrome 的 net-export 适合分析 WebView 与 Cronet。设备侧还可以用 dumpsys connectivity 看当前网络与信号，用 dumpsys netstats 看流量归属。这些工具各自只覆盖一段：Inspector 看连接时间线，Wireshark 看传输层，服务端 APM 看处理耗时，缺哪一段都会得出片面结论。工具的选择标准应该是「它能排除哪个假设」，而不是「它看起来更专业」。线上不要抓包，代价是隐私、体积与性能；正确做法是采样埋点，按用户取百分之一到五，记录时间分解与错误类型，聚合后看趋势。真需要复现时，用远程配置打开详细日志，并明确告知与授权。把「线上可观测」与「现场可调试」当成两套能力。",
      },
      {
        type: "table",
        headers: ["症状", "最可能层级", "首选的证据"],
        rows: [
          ["立刻失败，UnknownHostException", "DNS", "dig 结果、HTTPDNS 日志"],
          ["connect 超时，TTFB 为空", "TCP / 防火墙", "SYN 重传、端口连通性"],
          ["握手失败或证书错误", "TLS", "openssl s_client、证书链"],
          ["401 / 403", "鉴权", "请求头与 token 有效期"],
          ["502 / 504", "网关或后端", "服务端日志、traceid"],
          ["TTFB 高但传输快", "服务端处理", "APM、慢查询"],
          ["传输慢或中断", "丢包 / MTU / NAT", "pcap 重传、分片"],
          ["偶发 RST，连接被重置", "连接复用 / 网关", "服务端 keepalive、pcap"],
          ["只在后台失败", "Doze / 后台限制", "dumpsys deviceidle、日志"],
        ],
      },
      {
        type: "p",
        text: "一个真实的定位过程通常长这样：某版本首屏偶发三秒，按版本切片发现集中在 Android 9 的某运营商；curl 显示 TTFB 正常但 connect 接近三秒；pcap 里 SYN 重传两次后成功。结论不是服务端慢，而是首选地址不可达，客户端又没有及时切换。修复可以是缩短单地址连接超时、并行尝试备用地址、或让服务端在 DNS 层去掉不可达记录。整个过程的关键不是工具多高级，而是每一步都产生了可证伪的证据。所谓可证伪，就是每一步都提出一个假设，并用一个能推翻它的证据去验证：「服务端慢」可以被直连内网推翻，「DNS 慢」可以被 time_namelookup 推翻。修复后回到同一口径复测，确认 connect 时间回到一个 RTT 附近，而不是「感觉快了」。同时把这次定位过程沉淀成看板、告警与 runbook，否则下一个人遇到同类问题时仍然要从零开始。",
      },
      {
        type: "callout",
        tone: "tip",
        title: "先证明，再修复",
        text: "没有时间分解与抓包的「优化」都是猜测。改动前后要用同一口径对比：同版本灰度、同网络类型、同时间段，看 P95 与失败率而不是均值，因为均值会被大量快速成功的请求稀释。否则你无法区分是代码生效了，还是那天的网络本来就好。",
      },
      {
        type: "list",
        items: [
          "先定范围：版本、机型、系统、运营商、地域，五个维度至少切一个",
          "再拆时间：DNS、TCP、TLS、TTFB、body，确认慢在哪一段",
          "区分首次请求与复用请求，两者的时间线含义完全不同",
          "检查代理与 VPN 是否改写流量，企业环境尤其常见",
          "复现时记录完整 traceid，同时抓客户端与服务端两侧证据",
          "修复后补监控指标，否则同类问题下次仍然只能靠用户反馈",
          "把结论写进 runbook：症状、证据、处置三步，并标注每条结论的适用范围，减少重复排查",
        ],
      },
    ],
    interview: [
      {
        q: "HTTPS 抓包怎么配？为什么装了证书还是抓不到？",
        a: "需要让设备走代理，并把代理的根证书装进信任库。Android 7 起应用默认只信任系统 CA，用户安装的证书对大部分 App 不生效，需要在网络安全配置里声明信任 user 证书（仅 debug），或者把证书装进系统分区（需要 root）。如果仍然抓不到，常见原因有三个：应用做了证书锁定，直接拒绝代理证书；使用了双向认证，客户端证书无法伪造；以及 WebView 或某些网络库不走系统代理。此时只能改用 tcpdump 看协议层，或在 debug 包里临时关闭 pinning。",
        level: "高频",
      },
      {
        q: "用户反馈偶发请求失败，你怎么查？",
        a: "先看分布：失败率按版本、系统、网络类型、运营商切片，找出聚集条件；再看错误类型：DNS 失败、连接超时、TLS 失败、HTTP 状态码、读超时，每一类对应完全不同的方向。然后判断是否与切网、冷启动、连接复用相关，这三者是偶发问题的高发区。必要时用 traceid 对齐服务端日志，确认请求是否到达、处理了多久。最后才是复现：构造同样的网络条件与操作路径，用抓包与应用内日志验证假设。",
        level: "高频",
      },
      {
        q: "首包慢（TTFB 高）可能是哪些原因？",
        a: "先确认 TTFB 的定义：从请求发出到收到第一个响应字节，包含服务端处理与网络往返。可能的原因包括服务端慢查询或锁等待、网关排队、CDN 回源、请求体过大导致上行慢、TCP 慢启动窗口太小、以及代理转发。定位方法是分段：curl 测 time_starttransfer，对比内网直连与走 CDN 的差异，再看服务端 APM 的耗时分解。如果 TTFB 高但 body 传输很快，基本可以排除带宽问题；如果 TTFB 与 RTT 同步升高，则更像链路问题。",
        level: "进阶",
      },
      {
        q: "OkHttp 报 unexpected end of stream 是什么原因？",
        a: "它表示客户端在读响应时对端已经关闭了连接，通常是复用了服务端或 NAT 已经回收的空闲连接：客户端把请求写出去，对端早已 FIN，内核回 RST 或直接 EOF。OkHttp 对幂等请求会自动换连接重试一次，所以用户可能只感知到偶发的延迟升高；非幂等请求则可能直接失败。修复方向是让服务端 keepalive 大于客户端连接池存活时间、服务端优雅关闭而不是 RST、客户端缩短池存活时间，或者升级 HTTP/2 用 PING 维持连接。",
        level: "进阶",
      },
      {
        q: "怎么设计一套客户端网络监控？",
        a: "统一入口埋点：应用拦截器记录业务维度（接口、状态码、错误码、是否命中缓存），EventListener 记录时间分解（DNS、连接、TLS、TTFB、body），两者用同一个 call 标识关联。维度上带协议版本、是否复用连接、重试次数、网络类型、运营商、App 版本与系统版本。上报要采样、要聚合，避免把每个请求都打成一条日志。指标看 P50/P95/P99 与失败率，按维度切片，并设告警。最后是合规：URL 参数、请求头、响应体都要脱敏，不能把用户数据带进监控系统。",
        level: "系统",
      },
      {
        q: "如何证明一次网络优化真的有效？",
        a: "用同一口径做前后对比：同版本灰度、同网络类型、同时间段，比较 P95 与失败率，而不是均值；均值会被少数极快请求拉低，掩盖长尾。要排除同期发生的服务端发布、CDN 变更与运营商故障，最好保留一个对照组。样本量要足够，弱网场景的样本往往很少，需要延长观察窗口或主动注入弱网。最后保留回滚开关，并明确「有效」的判定标准是用户可感知的指标，而不是某个内部计时器变小了。",
        level: "系统",
      },
    ],
    quiz: [
      {
        q: "curl 的 time_appconnect 表示什么？",
        options: [
          "TLS 握手完成的时间（包含之前的 TCP 连接）",
          "DNS 解析完成的时间",
          "TCP 连接建立完成的时间",
          "收到第一个响应字节的时间",
        ],
        answer: 0,
        explanation:
          "time_appconnect 是从请求开始到 TLS（或应用层协议）握手完成的累计时间，包含 DNS 与 TCP。用它与 time_connect 相减即可得到 TLS 握手本身耗时。",
      },
      {
        q: "Android 7 起，应用默认不信任哪类证书？",
        options: [
          "系统预置的根证书",
          "所有 SHA-1 签名的证书",
          "过期但仍在有效期内的证书",
          "用户通过设置安装的 CA 证书",
        ],
        answer: 3,
        explanation:
          "从 API 24 开始，默认信任锚只包含系统 CA，用户安装的 CA 不再自动生效。这是抓包失败最常见的原因，也是中间人防护的一部分。",
      },
      {
        q: "代理已配置、CA 已安装，仍然看不到 HTTPS 明文，最可能的原因是？",
        options: [
          "DNS 被污染",
          "应用启用了证书锁定或双向认证",
          "HTTP/2 不支持抓包",
          "响应使用了 gzip",
        ],
        answer: 1,
        explanation:
          "证书锁定会拒绝代理出示的证书，双向认证则要求客户端证书，代理都无法伪造。gzip 与 HTTP/2 都不影响代理解密，DNS 污染会导致连不上而不是看不到明文。",
      },
    ],
  },
];
