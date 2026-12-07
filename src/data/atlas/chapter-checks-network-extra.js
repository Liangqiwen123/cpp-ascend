// Native Atlas · 网络与协议 · 章节集成检查扩展
// 为原有 16 个网络专题各补 2 道集成题；chapter 取该专题非 sub h 标题的 0 基下标。
// 集成题强调跨知识点组合：协议机制 + 时序 + 失败模式，不复用原有检查的提问角度。

export const NETWORK_CHAPTER_CHECKS_EXTRA = {
  "tcp-ip": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "服务端在流量突增时，部分客户端建立连接耗时出现约 1 秒、3 秒的阶梯，最后以 connect 超时失败；抓包里只有客户端反复重发的 SYN，看不到 SYN-ACK。最合理的解释是什么？",
      options: [
        "服务端半连接队列已满且未开启 syncookies，SYN 被静默丢弃，客户端只能按退避间隔重传直到超时",
        "拥塞窗口在慢启动阶段被 RTO 打回一个 MSS，所以 SYN 根本发不出去",
        "服务端证书链不完整，TLS 握手在 TCP 建连之前就已经失败",
        "客户端 Nagle 算法把 SYN 攒在缓冲区里，等待延迟 ACK 才发送",
      ],
      answer: 0,
      explanation:
        "SYN 丢失时内核按 1 秒、3 秒、7 秒退避重传，抓包看到的阶梯正是这个节奏；服务端半连接队列满又未开启 syncookies 时会静默丢弃新 SYN。证书与 TLS 发生在建连之后，Nagle 也只作用于已建立连接上的数据段。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "自研实时音视频用 UDP 传输，弱网时团队把 socket 接收缓冲区从 256KB 调到 4MB，端到端延迟反而从 80ms 涨到 600ms，丢包统计也不再可信。最合理的解释是什么？",
      options: [
        "接收缓冲区变大触发了 TCP 慢启动，UDP 流量被内核误当成 TCP 处理",
        "UDP 校验和会随缓冲区增大而失效，坏包因此被静默丢弃",
        "UDP 没有拥塞控制，放大缓冲只会让排队时间更长，应用层必须自己做带宽估计与发送速率控制",
        "接收缓冲区只影响发送速率，不可能改变端到端延迟",
      ],
      answer: 2,
      explanation:
        "UDP 只提供端口与校验和，不负责可靠、有序与拥塞控制。缓冲区过大会形成 bufferbloat，让已经过载的链路继续排队；正确做法是应用层估计带宽、做 pacing 与 FEC，并按 RTT 和丢包调整码率，而不是靠加大缓冲吸收。",
    },
  ],

  "http-quic": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "某 App 把四十多个接口全部复用到一条 h2 连接上，并给每个请求携带内容各不相同的自定义签名头。上线后服务端内存上涨，弱网下首屏也更慢。最需要检查的是什么？",
      options: [
        "HPACK 动态表被大量唯一头部持续填充，连接级内存放大，压缩收益也随之下降",
        "h2 会为每条流重新执行一次 TLS 握手，握手次数随请求数线性增长",
        "h2 的流控窗口默认无限大，服务端会一次性把全部响应推给客户端",
        "h2 不支持请求头压缩，唯一头部只能按明文重复发送",
      ],
      answer: 0,
      explanation:
        "HPACK 的动态表是连接级共享状态，按 FIFO 缓存出现过的头部；大量唯一头部会挤掉可复用条目、撑大表并失去压缩收益。Authorization 等敏感头应标记为不索引，服务端还要限制表大小。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "海外业务上线 h3 后，部分企业网与运营商用户的首屏反而变慢，日志显示 QUIC 建连要等到超时才回退 h2。最合理的改进是什么？",
      options: [
        "提高 h3 的超时阈值，让客户端多等一会，总能等到 UDP 打通",
        "关闭 h2 连接，强制所有用户使用 h3，避免协议回退带来的额外耗时",
        "把域名解析也改成 UDP 查询，用更少的握手抵消 h3 的失败",
        "按域名与运营商实测成功率启用 h3，并保留一个超时周期内完成的 h2 回退与 Alt-Svc 缓存",
      ],
      answer: 3,
      explanation:
        "h3 跑在 UDP 443 上，部分网络会限速或阻断；强制 h3 或拉长等待都会把一次失败放大成整屏空白。应按域名与运营商实测成功率启用，在 Alt-Svc 或 HTTPS 记录声明端点，并把回退控制在一次超时预算内。",
    },
  ],

  "tls-security": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "升级 TLS 1.3 后，某地运营商用户出现握手失败，客户端日志显示 ClientHello 发出后连接被重置，强制回退 TLS 1.2 就恢复。最可能的原因与处置是什么？",
      options: [
        "服务端证书是 RSA 证书，而 TLS 1.3 删除了对 RSA 证书的支持，必须换证书",
        "客户端时钟偏差让 TLS 1.3 的会话票据提前过期，校时即可",
        "中间设备不认识 TLS 1.3 的 ClientHello 或加密扩展而直接阻断，应保留 TLS 1.2 回退并按运营商灰度验证",
        "TLS 1.3 不再发送 SNI，服务端找不到对应证书，只能关闭虚拟主机",
      ],
      answer: 2,
      explanation:
        "TLS 1.3 删掉的是 RSA 密钥交换、CBC 与重协商，RSA 签名证书仍然可用；它的扩展更多且部分被加密，老旧中间盒可能直接阻断。工程上要保留降级路径，按网络与地区灰度，并用抓包区分是协商失败还是被重置。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "服务端把叶子证书从 A 换成 B，签发链上的中间 CA 也换了，但叶子公钥保持不变。旧版本 App 锁的是 SPKI，并内置了当前与备份两个 pin。最可能的结果是什么？",
      options: [
        "整张证书的 DER 变了，所有旧版本会立刻 pin 失败",
        "SPKI 摘要未变，pin 仍能通过；但客户端必须能构建到新中间 CA 的完整链，否则链校验仍会失败",
        "pin 通过后就不再校验证书链，因此中间 CA 变化没有任何影响",
        "只有 Android 7 以下会失败，因为新系统默认不信任用户安装的 CA",
      ],
      answer: 1,
      explanation:
        "SPKI pin 只覆盖公钥信息，换证复用密钥时摘要不变；但 pin 不能替代链校验，服务端必须下发新的中间证书，主机名、有效期与 EKU 也仍要满足。两个 pin 只是给轮换留出窗口，不是绕过链校验的理由。",
    },
  ],

  "dns-cdn": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "把 CDN 域名从厂商 A 切到厂商 B，提前一天把 TTL 从 3600 秒改成 60 秒，但切换后仍有部分用户持续访问旧节点近半小时。最可能的原因是什么？",
      options: [
        "权威服务器没有真正生效，改 TTL 本身没有任何作用",
        "递归缓存会按新 TTL 过期，但客户端进程内的地址缓存与已建立的长连接仍指向旧节点",
        "厂商 B 的边缘节点没有部署证书，客户端因此回退到旧节点",
        "用户设备的 DNS 查询被迫走 TCP，导致缓存时间被系统延长",
      ],
      answer: 1,
      explanation:
        "TTL 只约束递归与共享缓存的保存时长，管不到客户端进程内缓存、连接池以及 h2 长连接。要快速切流，需要多 IP 重试、主动淘汰旧连接、HTTPDNS 或换域名，而不是只调小 TTL。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "首屏优化里只做了 DNS 预解析，实测 TTFB 只下降约 20ms，弱网下仍要两秒才出现内容。下一步最该补的是什么？",
      options: [
        "每次请求前都重新解析一次域名，保证拿到的地址一定是最新的",
        "把所有静态域名合并成一个，减少解析次数就能省下主要耗时",
        "关闭连接池，避免复用到已经过期的空闲连接",
        "在空闲时预建连并完成 TLS 握手，让首屏请求直接复用连接，同时控制预热并发与触发时机",
      ],
      answer: 3,
      explanation:
        "DNS 只是时间线的第一段，后面还有 TCP 与 TLS；只预解析等于只省掉几十毫秒。预连接能把握手成本前移，但要避开蜂窝网络与后台，限制并发并配合网络切换后的连接池失效。",
    },
  ],

  "okhttp-retrofit": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "团队通过 newBuilder 为图片与 API 分别派生 OkHttpClient，并设置不同的连接超时，想借此隔离两类业务。关于连接池与线程池，正确判断是什么？",
      options: [
        "newBuilder 派生会复制一套新的连接池，两个 client 之间无法复用连接",
        "只要 scheme 与 host 相同，任意两个 client 都一定能复用同一条连接",
        "派生 client 共享连接池与 Dispatcher，只有 Address 中的 DNS、TLS 配置等不同时才会阻止具体连接复用",
        "派生 client 共享连接池，但各自拥有独立线程池，因此互不影响",
      ],
      answer: 2,
      explanation:
        "newBuilder 复制字段但共享连接池、Dispatcher 与缓存；连接复用看 Address 是否相等，scheme、host、port、代理、DNS 与 TLS 配置任一不同都会新建连接。为不同业务派生变体是合理的，但不能靠它绕开单例原则。",
    },
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 6,
      q: "在应用拦截器里把请求 URL 的 host 从 api.example.com 改写成 edge.example.com，然后继续 proceed。关于连接复用与证书校验，正确的是什么？",
      options: [
        "仍会复用原 host 的连接，因为应用拦截器在连接池之后才执行",
        "Address 已变化，会按新 host 重新建连并做 TLS 校验；后续若发生重定向或重试，网络拦截器还可能多次执行",
        "改写 URL 只影响 Host 头，SNI 仍是旧域名，证书校验一定失败",
        "应用拦截器拿不到真实响应，所以改写之后无法判断请求是否成功",
      ],
      answer: 1,
      explanation:
        "应用拦截器位于 RetryAndFollowUp 与 Connect 之前，改了 URL 就等于换了 Address，SNI 与 Host 也会用新域名。应用拦截器每个逻辑 Call 只执行一次，而网络拦截器包裹每次真实往返，重定向与重试会让它重复执行。",
    },
  ],

  "weak-network": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "监听网络切换后立刻调用 connectionPool.evictAll()，但在途请求仍然报 SocketTimeout，切网后的第一批请求也偶发失败。最合理的补法是什么？",
      options: [
        "清空闲连接还不够，要取消在途 Call，让可重试请求按幂等策略重建，并等网络进入 validated 状态再发新请求",
        "evictAll 会把 TLS 会话一并清掉，应该改成只清 DNS 缓存",
        "在途请求失败是因为 callTimeout 太短，把它设为 0 就能避免",
        "应该禁止连接池复用，每次请求都新建连接，彻底绕开旧连接",
      ],
      answer: 0,
      explanation:
        "evictAll 只处理空闲连接，已经在途的请求仍绑在旧 socket 上；切网后还应取消它们并按幂等性重试。新请求要等 NET_CAPABILITY_VALIDATED，避免连到强制门户或尚未可用的网络，同时保留连接池而不是因噎废食。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "大文件下载到 90% 时切网，客户端按上次 offset 继续发 Range，但服务端在此期间发布了新版本文件，最终文件校验失败。正确的协议层做法是什么？",
      options: [
        "只要 Range 返回 206 就继续拼接，文件版本变化交给业务层兜底",
        "Range 请求带 If-Range 与 ETag 或 Last-Modified，资源变化时服务端返回 200 全量，客户端丢弃旧分片重下并做整体摘要校验",
        "切网后必须从零开始，Range 在移动网络下不可靠，不应使用",
        "用 Content-Length 判断续传是否成功，不需要 ETag 或摘要",
      ],
      answer: 1,
      explanation:
        "If-Range 让服务端在资源变化时返回 200 而不是部分内容，客户端必须识别并重置分片；Content-Range 与本地记录要一致，416 也要重置。完成后用整体摘要校验并原子替换，才能避免拼出坏文件。",
    },
  ],

  "webview-hybrid": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "H5 通过拦截 prompt 实现 JSBridge，高频上报时日志显示回调丢失、顺序错乱，页面还会短暂卡顿。最合理的改造是什么？",
      options: [
        "把 prompt 换成 console.log，通道更稳定，也不会阻塞页面",
        "增加 prompt 的调用次数，用重试弥补消息丢失",
        "把所有回调改成同步等待，保证消息按调用顺序返回",
        "改成带请求 id、回调表与超时的异步协议，批量合并消息并限制频率，通道只负责搬运",
      ],
      answer: 3,
      explanation:
        "prompt 与自定义 scheme 都是串行且阻塞的载体，高频调用会丢消息并卡住 WebView 线程。桥的关键是协议：请求 id、回调注册、超时与错误码、来源校验，再把通道与业务解耦并做批量与限流。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "App 启动时 new 了一个 WebView 放进缓存池，但活动页首次 loadUrl 仍要 800ms 才首绘，原生 OkHttp 的连接预热也没有帮助。最可能的原因是什么？",
      options: [
        "new WebView 只创建壳，Chromium 初始化与渲染进程在首次加载时才拉起，而且 WebView 使用独立网络栈与连接池",
        "WebView 复用 OkHttp 的连接池，预热没生效是因为两边证书不同",
        "缓存池中的 WebView 会阻止 Chromium 初始化，必须每次新建",
        "首绘慢一定是 H5 的 JS 执行，与 WebView 初始化无关",
      ],
      answer: 0,
      explanation:
        "WebView 的内核初始化是惰性的，首次加载还要走自己的 DNS、连接与 TLS，和 OkHttp 互不复用。预创建只能省掉壳的创建成本，要真正预热需要提前加载空白页或复用已初始化的 WebView，并配合离线包与资源预取。",
    },
  ],

  "network-troubleshooting": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "某接口 P95 突然从 300ms 涨到 2s，时间分解里 DNS、TCP、TLS 三段都接近 0，TTFB 占了 1.8s。最合理的判断是什么？",
      options: [
        "客户端 DNS 解析失败，只是日志没有打出来",
        "请求复用了连接，慢在服务端处理或网关排队，应查服务端 trace 与队列，而不是继续优化握手",
        "需要立刻缩短 connectTimeout，让失败更快暴露",
        "证书链不完整，TLS 握手被推迟到 TTFB 阶段才完成",
      ],
      answer: 1,
      explanation:
        "前三段为零说明连接已复用，没有新建握手；TTFB 覆盖请求发出到首字节返回，主要指向服务端处理、排队或上游依赖。此时优化 DNS 与 TLS 是打空目标，应该拿 traceid 对照服务端耗时与网关队列。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "线上整体平均耗时没有变化，但某运营商用户的 P95 翻倍、失败率升高，其他运营商正常。下一步最合理的动作是什么？",
      options: [
        "全量回滚最近版本，因为平均耗时没变就说明不是代码问题",
        "先把所有用户的超时时间调大，压住失败率再慢慢排查",
        "按运营商切片看 DNS、建连与 TLS 分段，核对 CDN 调度与节点可达性，再决定是否切流",
        "关闭 P95 监控，只看平均值，避免被小样本误导",
      ],
      answer: 2,
      explanation:
        "均值会被大量快速成功的请求稀释，分运营商的长尾才暴露局部故障。应先确认是解析、建连还是节点可达性问题，再针对性切流或调整调度；全量回滚与统一放宽超时都会掩盖问题并扩大影响面。",
    },
  ],

  "http-cache": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "接口响应设置为 Cache-Control: no-cache 并带 ETag。地铁断网时用户打开页面，缓存里其实有上次的响应，界面却直接报错。最合理的解释与改法是什么？",
      options: [
        "no-cache 禁止任何存储，断网必然没有缓存；应改成 no-store",
        "no-cache 允许存储但每次使用前必须校验，断网时校验失败；应显式设计 stale-if-error 或本地持久化兜底",
        "ETag 在断网时会自动失效，与 no-cache 无关，只能换缓存库",
        "断网时 OkHttp 会主动删除磁盘缓存，应关闭缓存功能",
      ],
      answer: 1,
      explanation:
        "no-cache 与 no-store 常被混用：前者允许落盘，只要求复用前校验；后者才禁止存储。断网时无法完成条件请求，需要 stale-if-error、本地持久化兜底，或把关键数据放进本地数据库，而不是把 no-cache 改成 no-store。",
    },
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 6,
      q: "客户端自己实现缓存：收到 304 后只把旧 body 拿来用，却没有用新响应头更新 Date 与 Age。连续多次 304 之后会出现什么？",
      options: [
        "304 没有 body，所以缓存必须删除旧条目，否则会重复命中",
        "不更新头部只会影响 ETag，不会影响新鲜期计算",
        "304 会自动重置 max-age，客户端无需做任何处理",
        "新鲜期计算越来越偏，可能把早已过期的响应一直当成新鲜，应该合并 304 的新头部并重算 Age",
      ],
      answer: 3,
      explanation:
        "304 只返回头部，但其中的 Date、Age、Cache-Control 与 ETag 是更新缓存元数据的依据；只复用旧 body 会让新鲜期停在旧值，Age 也不再增长。正确做法是把新头部合并进缓存条目，重新计算新鲜期后再决定下次是否校验。",
    },
  ],

  "tls-pinning": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "同一个 HTTPS 域名，App 内 WebView 能正常打开，OkHttp 请求却报证书校验失败；抓包显示服务端下发了完整证书链。最可能的原因是什么？",
      options: [
        "WebView 与 OkHttp 使用不同的信任配置：OkHttp 可能自定义了 TrustManager 或 CertificatePinner，WebView 走系统信任或自己的 SSL 错误处理",
        "WebView 会自动忽略所有证书错误，所以它一定能打开",
        "OkHttp 不支持 TLS 1.3，因此无法完成握手",
        "服务端只对 WebView 的 User-Agent 下发了正确证书",
      ],
      answer: 0,
      explanation:
        "WebView 与 OkHttp 是两套校验路径：前者用 Chromium 的信任与 onReceivedSslError，后者用 Network Security Config、TrustManager 与 CertificatePinner。抓包看到完整链只说明链没问题，pin 不匹配、自定义信任锚或主机名校验差异都会让 OkHttp 单独失败。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "证书轮换时运维误把旧 pin 从配置里删除，大量旧版本 App 立即无法连接。要在保证安全的前提下避免这类事故，最合理的机制是什么？",
      options: [
        "pin 失败时静默回退到系统信任，先保住可用性",
        "pin 集合由签名配置下发并支持灰度，至少保留当前与备份两个 pin，轮换期服务端同时提供新旧链，失败保持硬失败并上报",
        "只在 debug 构建启用 pin，release 构建关闭，避免线上事故",
        "把 pin 写死在代码里，只能通过发版修改，从而避免误操作",
      ],
      answer: 1,
      explanation:
        "pin 的安全价值来自硬失败，静默回退等于没有锁；写死代码又会让轮换只能等发版。可行机制是把 pin 集合做成受签名保护的远程配置，保留备份 pin，轮换期双链并行，灰度发布并用失败指标快速回滚。",
    },
  ],

  "quic-migration": [
    {
      kind: "integration",
      chapter: 0,
      keyPoint: 5,
      q: "QUIC 服务端部署在四层负载均衡后面，客户端切网后 CID 没变，但新地址上的包被转发到另一台实例，连接随即断开。最可能的原因是什么？",
      options: [
        "QUIC 的 CID 只在握手阶段有效，切网后必须重新生成",
        "客户端没有重新做 TLS 握手，所以服务端拒绝新地址",
        "负载均衡按四元组哈希选择后端，没有按 CID 路由，新地址被分到不持有连接状态的实例",
        "新路径的 MTU 变小，导致所有 QUIC 包被链路丢弃",
      ],
      answer: 2,
      explanation:
        "QUIC 把连接身份从四元组解耦到 CID，但前提是负载均衡能按 CID 把包送到持有状态的实例；按四元组哈希会让迁移退化成重连。CID 还要定期轮换并做长度填充，避免被链路观察者关联。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "客户端恢复 h3 会话后，在切网瞬间把旧路径上未确认的 0-RTT 大请求直接发到新路径，结果请求被丢弃或长时间重试。最合理的解释是什么？",
      options: [
        "0-RTT 数据不能从旧路径搬到新路径继续发送，新路径要先完成路径验证，服务端在地址未验证前还受放大限制，应验证通过后按预算重发",
        "0-RTT 只能用于 POST，GET 不支持 early data",
        "切网后服务端会永久禁用该 CID，只能换一条新连接",
        "0-RTT 数据没有加密，任何中间设备都能修改后转发",
      ],
      answer: 0,
      explanation:
        "early data 绑定在恢复会话的参数上，迁移后不能把旧路径未确认的数据直接搬过去；新路径还要先做 PATH_CHALLENGE 验证，服务端在地址未验证前受放大因子限制。重放防护也不能依赖四元组，去重键要由客户端生成且跨路径稳定。",
    },
  ],

  "dns-httpdns": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "为了绕过 DNS，开发把请求 URL 直接写成 IP 地址并在 Header 里补了 Host。结果部分服务端返回 404，TLS 也偶发证书错误。最可能的原因是什么？",
      options: [
        "IP 直连时 SNI 仍是 IP，服务端无法按域名选择证书与虚拟主机；应改用自定义 Dns，让 URL 保留域名作为 SNI 与 Host",
        "Host 头会被 OkHttp 自动删除，所以一定返回 404",
        "HTTPS 不允许使用 IP 地址建连，必须改用 HTTP",
        "证书错误是因为没有开启 HTTP/2，与 SNI 无关",
      ],
      answer: 0,
      explanation:
        "OkHttp 的 Dns 只负责把主机名映射成地址，SNI 与 Host 仍取自 URL 的主机名；手工把 URL 写成 IP 会让 SNI 变成 IP，服务端无法匹配证书与虚拟主机。正确做法是实现自定义 Dns 接入 HTTPDNS，并保留系统解析兜底。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "HTTPDNS 在 TTL 到期后刷新到了新一批 IP，但流量监控显示旧节点仍在承接大部分请求，持续了十几分钟。最可能的原因是什么？",
      options: [
        "新 IP 没有写进 DNS 缓存，客户端因此不知道要切换",
        "连接池里的旧连接仍按原 Address 复用，刷新解析不会主动替换已建连接；应在新旧 IP 并存期主动淘汰旧连接",
        "TTL 到期后 OkHttp 会自动关闭所有连接，所以一定是服务端统计延迟",
        "HTTPDNS 返回的 IP 必须与 SNI 一致，否则请求会直接失败",
      ],
      answer: 1,
      explanation:
        "解析结果只影响下一次建连，连接池中的旧连接只要还健康就会被继续复用。切流时要让新旧 IP 并存一段时间，主动 evict 旧连接或等待其自然淘汰，并观察每条连接的起始时间与对端节点，而不是只看解析日志。",
    },
  ],

  "okhttp-interceptors": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "团队把统一鉴权拦截器注册成 networkInterceptor，为每个请求加 Authorization。一次请求被 302 重定向到合作方域名后，合作方在日志里看到了我们的凭证。原因与修法是什么？",
      options: [
        "网络拦截器在每次真实往返前执行，重定向生成的新请求也会被加头；应放到应用拦截器，让 OkHttp 在跨域重定向时移除 Authorization",
        "应用拦截器每次重定向都会重新执行，所以必须改成网络拦截器",
        "302 不允许跨域，OkHttp 会自动丢弃响应，凭证不可能泄漏",
        "只要使用 HTTPS，重定向就不会携带任何请求头",
      ],
      answer: 0,
      explanation:
        "网络拦截器位于 RetryAndFollowUp 之后，重定向的每一次真实请求都会经过它；应用拦截器只处理一次逻辑调用，OkHttp 在跨域重定向时会移除 Authorization 与 Cookie。鉴权这类与逻辑调用绑定的逻辑应放在应用层。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "网络拦截器里对响应 body 解压后，直接构造新的 ResponseBody 返回，却没有改头部。部分接口开始报 JSON 解析不完整。最可能的原因是什么？",
      options: [
        "拦截器不能修改响应 body，任何修改都会抛异常",
        "解压必须放在应用拦截器，网络拦截器看不到压缩后的字节",
        "JSON 解析失败一定是因为字符集不是 UTF-8",
        "只替换了 body，却没有同步修正 Content-Length 与 Content-Encoding，框架按旧长度读取或再次解压",
      ],
      answer: 3,
      explanation:
        "ResponseBody 与头部是一套契约：换了字节就要更新 Content-Length、Content-Type 并移除 Content-Encoding，否则上层会按旧元数据截断或二次解压。读取原始流要用 peekBody 或完整缓冲，且所有分支都要关闭 body 才能归还连接。",
    },
  ],

  "retrofit-serialization": [
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 5,
      q: "同一个 Kotlin data class 有一个带默认值的非空字段。服务端漏发该字段时，Gson 解析得到 null，换成 kotlinx.serialization 后得到默认值。原因是什么？",
      options: [
        "Gson 不支持 Kotlin，所有字段都会被解析成 null",
        "kotlinx.serialization 会把缺失字段统一填成空字符串",
        "Gson 用 Unsafe 绕开构造器，默认值不会执行；kotlinx.serialization 走生成的序列化器与构造器，缺字段时使用默认值",
        "两者行为其实一样，只是日志打印方式不同",
      ],
      answer: 2,
      explanation:
        "Gson 通过反射与 Unsafe 直接写字段，不执行构造器与默认值，Kotlin 的非空声明在运行期也没有约束；kotlinx.serialization 在编译期生成序列化器，构造器与默认值都会生效，没有默认值的必填字段缺失则直接抛异常。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "统一异常映射里，先读取 response.errorBody() 打日志，再把同一个 Response 交给业务层解析错误信息，结果业务层拿到空字符串。最合理的修法是什么？",
      options: [
        "errorBody 是一次性流，读一次就没了；应在读取后缓存字符串，或只在统一层解析并传递结构化错误",
        "errorBody 需要连续调用两次 string() 才能拿到完整内容",
        "应该先关闭 Response，再读取 errorBody",
        "错误体为空一定是因为服务端没有返回 Content-Type",
      ],
      answer: 0,
      explanation:
        "errorBody 与普通 body 一样只能消费一次，读完还必须关闭才能归还连接。跨层传递时应缓存解析后的字符串或错误对象；返回 Response 时非 2xx 不抛异常，返回实体时则抛 HttpException 且拿不到原始错误体。",
    },
  ],

  "network-retry-idempotency": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "两个相同的下单请求几乎同时到达，分别来自客户端重试与网关重放，都带了同一个幂等键。服务端采用先查再写的实现，结果还是创建了两笔订单。最合理的修法是？",
      options: [
        "把幂等键改成每次请求随机生成，避免两个请求互相冲突",
        "用幂等键的唯一索引先原子写入，后到者捕获冲突后返回第一次的结果，而不是先查后写",
        "在客户端加锁，保证同一秒内只发出一个请求",
        "把下单接口改成 GET，利用 HTTP 的幂等语义",
      ],
      answer: 1,
      explanation:
        "先查再写存在检查与写入之间的竞态，两个请求可以同时查到未处理。正确做法是用唯一索引或 insert-if-absent 先原子插入，保存第一次的响应并按幂等键返回；键要在逻辑操作开始时生成并持久化，且与请求内容绑定。",
    },
    {
      kind: "integration",
      chapter: 2,
      keyPoint: 6,
      q: "服务端在故障期返回 429 并带 Retry-After: 30，客户端已有指数退避与抖动，但重试总量仍然把网关打满。最该补的控制是什么？",
      options: [
        "忽略 Retry-After，统一按一秒重试，保证尽快恢复",
        "去掉抖动，让所有客户端在同一时刻重试，便于服务端扩容",
        "只对 4xx 重试，因为 429 属于客户端错误",
        "尊重 Retry-After，并把重试次数、总时长与全局配额纳入预算，超预算直接失败或降级",
      ],
      answer: 3,
      explanation:
        "429 是明确的限流信号，Retry-After 给出了服务端期望的等待时间；但单请求退避不够，还要有次数与总时长上限、全局重试配额，避免恢复期被叠加流量二次打垮。4xx 中的 429 是少数值得重试的例外。",
    },
  ],

  "traffic-optimization": [
    {
      kind: "integration",
      chapter: 1,
      keyPoint: 5,
      q: "接口响应是 JSON，团队把服务端 brotli 级别从 5 调到 11，带宽账单略降，但 P95 TTFB 明显变差，服务端 CPU 被打满。最合理的判断是什么？",
      options: [
        "压缩级别越高体积越小，TTFB 变差只是网络抖动，应继续调高",
        "更高级别压缩更耗 CPU 且需要更多缓冲，收益递减；应在 CDN 或预压缩阶段做，并按内容类型与网络选择级别",
        "brotli 只对图片有效，JSON 应该改用 gzip 级别 11",
        "应彻底关闭压缩，因为压缩一定会增加延迟",
      ],
      answer: 1,
      explanation:
        "压缩是在 CPU 与字节之间换收益，级别越高边际收益越小、编码时间越长，动态内容还会推迟首字节。静态资源适合预压缩，动态响应可交给 CDN 或选较低级别；已压缩的图片视频不应再压。",
    },
    {
      kind: "integration",
      chapter: 3,
      keyPoint: 6,
      q: "图片统一从 JPEG 换成 AVIF 后，WiFi 用户首屏更快，但低端机用户首屏 P95 反而变差，流量也略有上升。最合理的下一步是什么？",
      options: [
        "继续全量推广 AVIF，因为它的压缩率最高，其他问题都会被网络升级解决",
        "改回全量 JPEG，不再做任何图片格式优化",
        "按设备解码能力与网络分桶下发格式，保留 JPEG 或 WebP 回退，并用分桶 P95、流量与失败率灰度验证",
        "把图片全部转成 Base64 内联，减少请求数就能抵消解码开销",
      ],
      answer: 2,
      explanation:
        "AVIF 体积更小但解码更耗 CPU，低端机上可能把省下的传输时间还给解码与渲染；统一格式等于用一个平均值掩盖设备差异。应按设备能力与网络分桶，保留回退路径，用分桶 P95、流量、电量与失败率判断收益。",
    },
  ],
};
